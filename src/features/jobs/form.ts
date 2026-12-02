/**
 * The shape of a job as the screen edits it, and the rules for saving one.
 *
 * Pure, shared by the form and the server action, so the message Ahmad sees
 * before pressing Save is the same one the server would give after.
 */

export const STATUSES = [
  { value: 'saved', label: 'To apply' },
  { value: 'applied', label: 'Applied' },
  { value: 'interviewing', label: 'Interviewing' },
  { value: 'offer', label: 'Offer' },
  { value: 'closed', label: 'Closed' },
] as const;

/**
 * Two more states for jobs the feed pulled in that Ahmad has not acted on yet.
 * They live in the same table so a job keeps its history from found to offer,
 * and so a listing he waved away does not come back on the next check.
 */
export const INBOX_STATUSES = [
  { value: 'found', label: 'Found, not applied' },
  { value: 'dismissed', label: 'Not for me' },
] as const;

export type TrackedStatus = (typeof STATUSES)[number]['value'];
export type JobStatus = TrackedStatus | (typeof INBOX_STATUSES)[number]['value'];

export function isStatus(value: unknown): value is JobStatus {
  return [...STATUSES, ...INBOX_STATUSES].some((status) => status.value === value);
}

/** A stage of an application, as opposed to a listing still in the inbox. */
export function isTracked(value: string): value is TrackedStatus {
  return STATUSES.some((status) => status.value === value);
}

export function statusLabel(value: string): string {
  return [...STATUSES, ...INBOX_STATUSES].find((status) => status.value === value)?.label ?? value;
}

export interface JobInput {
  title: string;
  company: string;
  location: string;
  url: string;
  source: string;
  contactName: string;
  contactEmail: string;
  posting: string;
  status: JobStatus;
  coverLetter: string;
  emailSubject: string;
  emailBody: string;
  highlights: string[];
  notes: string;
  /** Calendar days as YYYY-MM-DD, or empty. */
  deadline: string;
  appliedAt: string;
  followUpOn: string;
}

export const EMPTY_JOB: JobInput = {
  title: '',
  company: '',
  location: 'Ottawa, ON',
  url: '',
  source: '',
  contactName: '',
  contactEmail: '',
  posting: '',
  status: 'saved',
  coverLetter: '',
  emailSubject: '',
  emailBody: '',
  highlights: [],
  notes: '',
  deadline: '',
  appliedAt: '',
  followUpOn: '',
};

export type JobErrors = Partial<Record<keyof JobInput, string>>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Generous limits: a long posting is fine, a pasted book is a mistake. */
const LIMITS: Partial<Record<keyof JobInput, number>> = {
  title: 200,
  company: 200,
  location: 200,
  url: 2000,
  source: 200,
  contactName: 200,
  contactEmail: 320,
  posting: 50_000,
  coverLetter: 20_000,
  emailSubject: 300,
  emailBody: 20_000,
  notes: 20_000,
};

export function validateJob(input: JobInput): JobErrors {
  const errors: JobErrors = {};
  if (!input.title.trim()) errors.title = 'Give the job a title, as the posting names it.';
  if (!input.company.trim()) errors.company = 'Which firm or organisation is hiring?';
  if (input.url.trim() && !/^https?:\/\/\S+$/i.test(input.url.trim())) {
    errors.url = 'Paste the full address of the posting, starting with https://';
  }
  if (input.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail.trim())) {
    errors.contactEmail = 'That does not look like an email address.';
  }
  if (!isStatus(input.status)) errors.status = 'Pick one of the stages.';
  for (const field of ['deadline', 'appliedAt', 'followUpOn'] as const) {
    if (input[field] && !DAY.test(input[field])) errors[field] = 'Use the date picker.';
  }
  for (const [field, limit] of Object.entries(LIMITS) as [keyof JobInput, number][]) {
    const value = input[field];
    if (typeof value === 'string' && value.length > limit) {
      errors[field] = `This is too long to save (${value.length.toLocaleString('en-CA')} of ${limit.toLocaleString('en-CA')} characters).`;
    }
  }
  if (input.highlights.length > 12) errors.highlights = 'Put forward twelve projects at most.';
  return errors;
}

/** A calendar day stored as noon UTC, so no time zone moves it to another day. */
export function dayToDate(day: string): Date | null {
  return DAY.test(day) ? new Date(`${day}T12:00:00.000Z`) : null;
}

export function dateToDay(date: Date | string | null | undefined): string {
  if (!date) return '';
  const value = typeof date === 'string' ? new Date(date) : date;
  return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  const date = dayToDate(day);
  if (!date) return '';
  date.setUTCDate(date.getUTCDate() + days);
  return dateToDay(date);
}

/** Today in Ottawa, as YYYY-MM-DD. */
export function todayInOttawa(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
}

/**
 * What changes when a job moves to a new stage.
 *
 * Marking a job applied stamps today and sets a follow up a week out, unless
 * Ahmad has already filled those in. A week is the usual advice for a firm
 * that has not replied, and it is a date he can move.
 */
export function withStatus(input: JobInput, status: JobStatus, today: string): JobInput {
  const next = { ...input, status };
  if (status === 'applied') {
    if (!next.appliedAt) next.appliedAt = today;
    if (!next.followUpOn) next.followUpOn = addDays(next.appliedAt, 7);
  }
  return next;
}

/** True when a follow up date has arrived and the job is still waiting on a reply. */
export function followUpDue(job: { status: string; followUpOn: string }, today: string): boolean {
  return job.status === 'applied' && Boolean(job.followUpOn) && job.followUpOn <= today;
}

/** Only the editable fields of a saved job, by the keys of the empty one. */
export function pickInput(record: JobInput): JobInput {
  const picked = { ...EMPTY_JOB };
  for (const key of Object.keys(EMPTY_JOB) as (keyof JobInput)[]) {
    (picked as Record<string, unknown>)[key] = record[key];
  }
  return picked;
}
