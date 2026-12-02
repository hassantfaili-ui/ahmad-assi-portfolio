'use server';

import { revalidatePath } from 'next/cache';

import { getIdentity } from '@/lib/access';
import type { SaveResult } from '@/lib/action-result';
import { db } from '@/lib/db';

import { draftWithClaude, isAiConfigured, type AiDraft } from './ai';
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

  const data: { status: string; appliedAt?: Date; followUpOn?: Date } = { status };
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
