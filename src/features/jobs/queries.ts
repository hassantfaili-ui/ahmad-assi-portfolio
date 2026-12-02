import 'server-only';

import { db } from '@/lib/db';
import { mediaUrl } from '@/lib/media-url';
import { getProfile, getPublishedProjects } from '@/lib/queries';

import { dateToDay, isStatus, type JobInput } from './form';
import { SITE, absolute, type LetterLinks, type LetterProfile } from './letter';
import type { Candidate } from './match';

/** A saved job, as the screens read it. Dates are calendar days. */
export type JobRecord = JobInput & { id: string; postedAt: string; createdAt: string; updatedAt: string };

type Row = Awaited<ReturnType<typeof db.jobApplication.findMany>>[number];

function toRecord(row: Row): JobRecord {
  return {
    id: row.id,
    title: row.title,
    company: row.company,
    location: row.location,
    url: row.url,
    source: row.source,
    contactName: row.contactName,
    contactEmail: row.contactEmail,
    posting: row.posting,
    status: isStatus(row.status) ? row.status : 'saved',
    coverLetter: row.coverLetter,
    emailSubject: row.emailSubject,
    emailBody: row.emailBody,
    highlights: row.highlights,
    notes: row.notes,
    deadline: dateToDay(row.deadline),
    appliedAt: dateToDay(row.appliedAt),
    followUpOn: dateToDay(row.followUpOn),
    postedAt: dateToDay(row.postedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listJobs(): Promise<JobRecord[]> {
  const rows = await db.jobApplication.findMany({ orderBy: [{ updatedAt: 'desc' }] });
  return rows.map(toRecord);
}

export async function getJob(id: string): Promise<JobRecord | null> {
  const row = await db.jobApplication.findUnique({ where: { id } });
  return row ? toRecord(row) : null;
}

/** Everything about Ahmad an application draws on, read from the live resume. */
export interface Applicant {
  profile: LetterProfile;
  latestRole: { role: string; firm: string } | null;
  candidate: Candidate;
  links: LetterLinks;
}

export async function getApplicant(): Promise<Applicant> {
  const [bundle, projects] = await Promise.all([getProfile(), getPublishedProjects()]);
  const { profile, experience, education, facts, skillGroups, languages } = bundle;

  const skills = skillGroups.flatMap((group) => group.items.map((item) => item.name));
  const background = [
    ...experience.map((entry) => [entry.role, entry.firm, entry.location, ...entry.contributions].join(' ')),
    ...education.map((entry) => [entry.credential, entry.institution, entry.note ?? ''].join(' ')),
    ...facts.map((fact) => [fact.label, ...fact.items].join(' ')),
    ...languages.map((language) => language.text),
    profile?.credential ?? '',
    profile?.registration ?? '',
    profile?.positioning ?? '',
  ].join('\n');

  return {
    profile: {
      name: profile?.name ?? 'Ahmad Assi',
      discipline: profile?.discipline ?? 'Architectural designer',
      credential: profile?.credential ?? '',
      location: profile?.location ?? 'Ottawa, ON',
      yearsExperience: profile?.yearsExperience ?? '',
      availability: profile?.availability ?? '',
      positioning: profile?.positioning ?? '',
      email: profile?.email ?? '',
      phone: profile?.phone ?? '',
    },
    latestRole: experience[0] ? { role: experience[0].role, firm: experience[0].firm } : null,
    candidate: {
      skills,
      background,
      projects: projects.map((project) => ({
        slug: project.slug,
        title: project.title,
        category: project.category,
        year: project.year,
        location: project.location,
        buildingType: project.buildingType,
        summary: project.summary,
        role: project.role,
        status: project.status,
      })),
    },
    links: {
      site: SITE,
      resumePage: `${SITE}/resume`,
      resumePdf: profile?.cvMedia ? absolute(mediaUrl(profile.cvMedia.key)) : null,
      portfolioPdf: profile?.portfolioMedia ? absolute(mediaUrl(profile.portfolioMedia.key)) : null,
    },
  };
}
