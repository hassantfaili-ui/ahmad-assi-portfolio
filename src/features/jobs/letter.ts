/**
 * The first draft of a cover letter and an application email.
 *
 * Pure, so it is testable and works with no AI service configured. It writes
 * from the resume and the projects Ahmad has already published, which keeps
 * every claim in it one he has already made in public. The result is a
 * starting point he edits, not something sent unread.
 *
 * House style: Canadian spelling, and no dashes used as punctuation.
 */

import { isTool, phraseFor, type MatchProject } from './match';

export const SITE = 'https://ahmadassi.ca';

export interface LetterProfile {
  name: string;
  discipline: string;
  credential: string;
  location: string;
  yearsExperience: string;
  availability: string;
  positioning: string;
  email: string;
  phone: string;
}

export interface LetterJob {
  title: string;
  company: string;
  location: string;
  contactName: string;
}

export interface LetterLinks {
  site: string;
  resumePage: string;
  resumePdf: string | null;
  portfolioPdf: string | null;
}

export interface LetterInput {
  profile: LetterProfile;
  job: LetterJob;
  /** Latest role first, as on the resume. */
  latestRole: { role: string; firm: string } | null;
  matched: string[];
  projects: MatchProject[];
  links: LetterLinks;
  today?: Date;
}

/** "a, b and c". */
export function listOf(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The first sentence of a paragraph, for a one line project summary. */
export function firstSentence(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const match = clean.match(/^.+?[.!?](?=\s|$)/);
  return (match ? match[0] : clean).trim();
}

/** Dashes used as punctuation become commas, per the house style. */
export function undash(text: string): string {
  return text.replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/ - /g, ', ');
}

function salutation(contactName: string): string {
  const name = contactName.trim();
  return name ? `Dear ${name},` : 'Dear Hiring Team,';
}

function article(word: string): string {
  return /^[aeiou]/i.test(word.trim()) ? 'an' : 'a';
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Toronto' });
}

export function draftCoverLetter(input: LetterInput): string {
  const { profile, job, latestRole, matched, projects, links } = input;
  const discipline = profile.discipline.trim() || 'architectural designer';
  const company = job.company.trim() || 'your firm';
  const title = job.title.trim() || 'open';

  /* Only a real duration reads as "with 4 years of experience". The resume
     field holds whatever Ahmad typed, "Graduated 2025" say, which does not. */
  const years = /\b\d+\+?\s*(?:years?|yrs?)\b/i.test(profile.yearsExperience) ? profile.yearsExperience.trim() : '';

  const opening = [
    `I am writing to apply for the ${title} position at ${company}.`,
    `I am ${article(discipline)} ${discipline.toLowerCase()} based in ${profile.location || 'Ottawa'}` +
      (years ? ` with ${years} of experience.` : '.'),
    latestRole ? `My most recent work is ${latestRole.role}, ${latestRole.firm}.` : '',
    profile.positioning.trim(),
  ]
    .filter(Boolean)
    .join(' ');

  const paragraphs = [opening];

  const tools = matched.filter(isTool).slice(0, 6);
  const areas = matched.filter((label) => !isTool(label)).slice(0, 5).map(phraseFor);
  if (tools.length || areas.length) {
    const asks = [
      tools.length ? `Your posting asks for ${listOf(tools)}, which I use in my everyday work.` : '',
      areas.length ? `${tools.length ? 'It also calls for' : 'Your posting calls for'} ${listOf(areas)}, and the projects below show that experience.` : '',
    ];
    paragraphs.push(asks.filter(Boolean).join(' '));
  }

  if (projects.length) {
    const lines = projects.slice(0, 3).map((project) => {
      const summary = firstSentence(project.summary);
      const role = project.role ? ` My role: ${project.role.replace(/\.$/, '')}.` : '';
      return `  ${project.title} (${project.category}, ${project.year}): ${summary}${role}\n  ${links.site}/work/${project.slug}`;
    });
    paragraphs.push(
      `${projects.length === 1 ? 'One project' : 'A few projects'} in my portfolio speak most directly to this role:\n\n${lines.join('\n\n')}`,
    );
  }

  paragraphs.push(
    `My full portfolio is at ${links.site}, and my resume is attached` +
      (profile.availability ? `. ${profile.availability.replace(/\.$/, '')}.` : '.'),
  );
  paragraphs.push(
    `I would welcome the chance to talk about how I could contribute to ${company}. Thank you for your time and consideration.`,
  );

  const contact = [profile.email, profile.phone].filter(Boolean).join(' | ');
  const header = [formatDate(input.today ?? new Date()), '', job.contactName.trim() || 'Hiring Team', company, job.location]
    .filter((line, index) => index < 2 || line)
    .join('\n');

  return undash(
    [
      header,
      '',
      `Re: ${title}`,
      '',
      salutation(job.contactName),
      '',
      paragraphs.join('\n\n'),
      '',
      'Sincerely,',
      '',
      profile.name,
      [profile.credential, contact].filter(Boolean).join('\n'),
    ].join('\n'),
  ).trim();
}

export function draftEmail(input: LetterInput): { subject: string; body: string } {
  const { profile, job, links } = input;
  const title = job.title.trim() || 'Open position';
  const subject = `Application: ${title}, ${profile.name}`;

  const attachments = [
    links.resumePdf ? `Resume (PDF): ${links.resumePdf}` : `Resume: ${links.resumePage}`,
    links.portfolioPdf ? `Portfolio (PDF): ${links.portfolioPdf}` : null,
    `Website: ${links.site}`,
  ].filter(Boolean);

  const body = [
    salutation(job.contactName),
    '',
    `Please find my application for the ${title} position${job.company ? ` at ${job.company}` : ''}. ` +
      'My cover letter, resume and portfolio are attached, and the same documents are linked below in case an attachment is held back.',
    '',
    attachments.join('\n'),
    '',
    'Thank you for your consideration. I look forward to hearing from you.',
    '',
    'Best regards,',
    profile.name,
    [profile.phone, profile.email].filter(Boolean).join(' | '),
  ].join('\n');

  return { subject: undash(subject), body: undash(body) };
}

/** A mailto link with the subject and body filled in. */
export function mailtoHref(to: string, subject: string, body: string): string {
  const query = new URLSearchParams({ subject, body }).toString().replace(/\+/g, '%20');
  return `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@')}?${query}`;
}

/** A media path made absolute against the site, for links that leave the admin. */
export function absolute(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith('/') ? `${SITE}${url}` : url;
}
