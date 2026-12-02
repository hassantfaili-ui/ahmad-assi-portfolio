'use server';

import { revalidatePath } from 'next/cache';

import { getIdentity } from '@/lib/access';
import type { SaveResult } from '@/lib/action-result';
import { db } from '@/lib/db';

import { draftWithClaude, isAiConfigured, type AiDraft } from './ai';
import { fetchAdzuna, fetchJobBank, listingKey, sameJobKey, type FeedResult } from './feeds';
import { dayToDate, isStatus, todayInOttawa, validateJob, type JobInput, type JobStatus } from './form';
import { getApplicant } from './queries';

/**
 * Every write the Job hunt screen performs.
 *
 * Each checks the identity itself, as every action in src/lib/mutations.ts
 * does: a server action is reachable by its own endpoint, whatever layout it
 * was rendered under. None of them touch the public site, so the only page
 * regenerated is the job list.
 */

const DENIED = { ok: false, message: 'You are not signed in.' } as const;

function clean(input: JobInput) {
  return {
    title: input.title.trim(),
    company: input.company.trim(),
    location: input.location.trim(),
    url: input.url.trim(),
    source: input.source.trim(),
    contactName: input.contactName.trim(),
    contactEmail: input.contactEmail.trim(),
    posting: input.posting,
    status: input.status,
    coverLetter: input.coverLetter,
    emailSubject: input.emailSubject.trim(),
    emailBody: input.emailBody,
    highlights: input.highlights.map((slug) => slug.trim()).filter(Boolean),
    notes: input.notes,
    deadline: dayToDate(input.deadline),
    appliedAt: dayToDate(input.appliedAt),
    followUpOn: dayToDate(input.followUpOn),
  };
}

export async function createJob(input: JobInput): Promise<SaveResult<{ id: string }>> {
  if (!(await getIdentity())) return DENIED;
  const errors = validateJob(input);
  if (Object.keys(errors).length) return { ok: false, errors, message: 'A few things need fixing first.' };

  const row = await db.jobApplication.create({ data: clean(input), select: { id: true } });
  revalidatePath('/admin/jobs');
  return { ok: true, data: { id: row.id } };
}

export async function saveJob(id: string, input: JobInput): Promise<SaveResult> {
  if (!(await getIdentity())) return DENIED;
  const errors = validateJob(input);
  if (Object.keys(errors).length) return { ok: false, errors, message: 'A few things need fixing first.' };

  const { count } = await db.jobApplication.updateMany({ where: { id }, data: clean(input) });
  if (!count) return { ok: false, message: 'This job was deleted, perhaps in another tab.' };
  revalidatePath('/admin/jobs');
  revalidatePath(`/admin/jobs/${id}`);
  return { ok: true };
}

/** The one tap stage change from the list, with the same dating rules as the form. */
export async function setJobStatus(id: string, status: JobStatus): Promise<SaveResult> {
  if (!(await getIdentity())) return DENIED;
  if (!isStatus(status)) return { ok: false, message: 'Unknown stage.' };

  const row = await db.jobApplication.findUnique({ where: { id }, select: { appliedAt: true, followUpOn: true } });
  if (!row) return { ok: false, message: 'This job was deleted, perhaps in another tab.' };

  const data: { status: string; appliedAt?: Date | null; followUpOn?: Date | null } = { status };
  /* Back to the inbox is the Undo after pressing Apply by mistake, so the
     dates that press stamped go with it. */
  if (status === 'found') {
    data.appliedAt = null;
    data.followUpOn = null;
  }
  if (status === 'applied') {
    const applied = row.appliedAt ?? (dayToDate(todayInOttawa()) as Date);
    data.appliedAt = applied;
    if (!row.followUpOn) data.followUpOn = new Date(applied.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  await db.jobApplication.update({ where: { id }, data });
  revalidatePath('/admin/jobs');
  revalidatePath(`/admin/jobs/${id}`);
  return { ok: true };
}

export async function deleteJob(id: string): Promise<SaveResult> {
  if (!(await getIdentity())) return DENIED;
  await db.jobApplication.deleteMany({ where: { id } });
  revalidatePath('/admin/jobs');
  return { ok: true };
}

/**
 * A tailored draft from Claude, for the form to show. Never saved here: Ahmad
 * reads it, edits it, and saves it himself like anything else he types.
 */
export async function draftJobWithAi(input: JobInput): Promise<SaveResult<AiDraft>> {
  if (!(await getIdentity())) return DENIED;
  if (!isAiConfigured()) {
    return { ok: false, message: 'Claude drafting is not switched on. Add the ANTHROPIC_API_KEY secret to turn it on.' };
  }
  if (input.posting.trim().length < 80) {
    return { ok: false, message: 'Paste the job posting first, so the letter can answer it.' };
  }
  if (input.posting.length > 50_000) return { ok: false, message: 'The posting is too long to send.' };

  const applicant = await getApplicant();
  const result = await draftWithClaude(applicant, input, todayInOttawa());
  return result.ok ? { ok: true, data: result.draft } : { ok: false, message: result.message };
}

export interface RefreshSummary {
  added: number;
  sources: { source: string; enabled: boolean; found: number; error?: string }[];
}

/**
 * Check the job sources and keep what is new.
 *
 * New means not already in the table in any state, judged by the posting's
 * address and by its title and firm together, so a job Ahmad logged by hand,
 * applied to, or waved away never comes back as new. Old listings are cleared
 * out as described below.
 */
export async function refreshListings(): Promise<SaveResult<RefreshSummary>> {
  if (!(await getIdentity())) return DENIED;

  const results: FeedResult[] = await Promise.all([fetchJobBank(), fetchAdzuna()]);

  const existing = await db.jobApplication.findMany({ select: { url: true, title: true, company: true } });
  const seen = new Set<string>();
  for (const row of existing) {
    if (row.url) seen.add(listingKey(row.url));
    seen.add(sameJobKey(row.title, row.company));
  }

  const fresh = [];
  for (const listing of results.flatMap((result) => result.listings)) {
    const keys = [listingKey(listing.url), sameJobKey(listing.title, listing.company)];
    if (!listing.url || keys.some((key) => seen.has(key))) continue;
    keys.forEach((key) => seen.add(key));
    fresh.push({
      title: listing.title.slice(0, 200),
      company: listing.company.slice(0, 200),
      location: listing.location.slice(0, 200),
      url: listing.url.slice(0, 2000),
      source: listing.source,
      posting: listing.summary.slice(0, 50_000),
      postedAt: listing.postedAt,
      status: 'found',
    });
  }
  if (fresh.length) await db.jobApplication.createMany({ data: fresh });

  /* Found and untouched for six weeks: the job is long gone. Waved away: kept
     four months, longer than any board keeps a posting up, so it cannot be
     found again as new. */
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  await db.jobApplication.deleteMany({
    where: {
      notes: '',
      OR: [
        { status: 'found', updatedAt: { lt: daysAgo(42) } },
        { status: 'dismissed', updatedAt: { lt: daysAgo(120) } },
      ],
    },
  });

  revalidatePath('/admin/jobs');
  return {
    ok: true,
    data: {
      added: fresh.length,
      sources: results.map((result) => ({
        source: result.source,
        enabled: result.enabled,
        found: result.listings.length,
        error: result.error,
      })),
    },
  };
}
