import { describe, expect, it } from 'vitest';

import { addDays, followUpDue, pickInput, validateJob, withStatus, EMPTY_JOB } from './form';
import { draftCoverLetter, draftEmail, firstSentence, listOf, mailtoHref, undash, type LetterInput } from './letter';
import { analysePosting, termsIn, type Candidate } from './match';
import { SEARCH_LINKS } from './search-links';

const candidate: Candidate = {
  skills: ['Revit', 'Rhino', 'Enscape', 'AutoCAD', 'Adobe InDesign'],
  background: 'Architectural Designer at Studio North. Prepared construction documents and permit drawings for multi-unit residential buildings.',
  projects: [
    {
      slug: 'lincoln-beach',
      title: 'Lincoln Beach Centre',
      category: 'Cultural',
      year: 2023,
      location: 'New Orleans',
      buildingType: 'Community centre',
      summary: 'A cultural centre on a restored waterfront. Built around a public hall.',
      role: 'Design lead on massing and renderings',
      status: 'Competition',
    },
    {
      slug: 'glebe-infill',
      title: 'Glebe Infill',
      category: 'Residential',
      year: 2024,
      location: 'Ottawa',
      buildingType: 'Multi-unit residential',
      summary: 'Six units on a narrow Ottawa lot.',
      role: 'Construction documents and permit set',
      status: 'Built',
    },
  ],
};

const posting = `Architectural Designer, Ottawa.
We are a residential practice looking for a designer with 3+ years of experience producing
construction documents and permit drawings in Revit. Knowledge of the Ontario Building Code
and Passive House is an asset. Bilingual (French) preferred. Experience with Lumion renderings.`;

describe('reading a posting against the resume', () => {
  it('finds the screening terms a posting mentions', () => {
    const terms = termsIn(posting);
    expect(terms).toContain('Revit');
    expect(terms).toContain('Ontario Building Code');
    expect(terms).toContain('French');
    expect(terms).not.toContain('Rhino');
  });

  it('splits what Ahmad can claim from what his material does not show', () => {
    const result = analysePosting(posting, candidate);
    expect(result.matched).toEqual(expect.arrayContaining(['Revit', 'Construction documents', 'Permit drawings', 'Residential']));
    expect(result.gaps).toEqual(expect.arrayContaining(['Ontario Building Code', 'Passive House', 'French', 'Lumion']));
    expect(result.matched).not.toContain('Passive House');
  });

  it('ranks the project that answers the posting first', () => {
    const result = analysePosting(posting, candidate);
    expect(result.projects[0].project.slug).toBe('glebe-infill');
    expect(result.projects[0].score).toBeGreaterThan(result.projects[1].score);
  });

  it('does not read "cds" in lower case as construction documents', () => {
    expect(termsIn('we sell cds')).not.toContain('Construction documents');
    expect(termsIn('produce CDs for permit')).toContain('Construction documents');
  });
});

const letter: LetterInput = {
  profile: {
    name: 'Ahmad Assi',
    discipline: 'Architectural designer',
    credential: 'M.Arch',
    location: 'Ottawa, ON',
    yearsExperience: '4 years',
    availability: 'Available now',
    positioning: 'I care about buildings that are carefully made.',
    email: 'hello@example.com',
    phone: '613 555 0100',
  },
  job: { title: 'Architectural Designer', company: 'Studio East', location: 'Ottawa, ON', contactName: '' },
  latestRole: { role: 'Architectural Designer', firm: 'Studio North' },
  matched: ['Revit', 'Construction documents'],
  projects: [candidate.projects[1]],
  links: {
    site: 'https://ahmadassi.ca',
    resumePage: 'https://ahmadassi.ca/resume',
    resumePdf: 'https://media.ahmadassi.ca/cv.pdf',
    portfolioPdf: null,
  },
  today: new Date('2026-12-02T15:00:00Z'),
};

describe('the plain drafts', () => {
  it('writes a letter from the resume, addressed to the hiring team when nobody is named', () => {
    const text = draftCoverLetter(letter);
    expect(text).toContain('December 2, 2026');
    expect(text).toContain('Dear Hiring Team,');
    expect(text).toContain('Re: Architectural Designer');
    expect(text).toContain('position at Studio East');
    expect(text).toContain('with 4 years of experience.');
    expect(text).toContain('My most recent work is Architectural Designer, Studio North.');
    expect(text).toContain('Your posting asks for Revit, which I use in my everyday work.');
    expect(text).toContain('It also calls for construction documents');
    expect(text).toContain('https://ahmadassi.ca/work/glebe-infill');
    expect(text).toContain('Available now.');
    expect(text.trim().endsWith('hello@example.com | 613 555 0100')).toBe(true);
  });

  it('leaves out an experience field that is not a duration', () => {
    const text = draftCoverLetter({ ...letter, profile: { ...letter.profile, yearsExperience: 'Graduated 2025' } });
    expect(text).not.toContain('Graduated 2025');
    expect(text).toContain('based in Ottawa, ON.');
  });

  it('uses the contact by name when there is one', () => {
    const text = draftCoverLetter({ ...letter, job: { ...letter.job, contactName: 'Ms. Tremblay' } });
    expect(text).toContain('Dear Ms. Tremblay,');
  });

  it('never leaves a dash used as punctuation', () => {
    const text = draftCoverLetter({
      ...letter,
      profile: { ...letter.profile, positioning: 'Careful work \u2014 built to last \u2013 always.' },
    });
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(undash('one - two')).toBe('one, two');
    expect(undash('well-made')).toBe('well-made');
  });

  it('links the resume PDF in the email, falling back to the page', () => {
    expect(draftEmail(letter).body).toContain('Resume (PDF): https://media.ahmadassi.ca/cv.pdf');
    expect(draftEmail({ ...letter, links: { ...letter.links, resumePdf: null } }).body).toContain(
      'Resume: https://ahmadassi.ca/resume',
    );
    expect(draftEmail(letter).subject).toBe('Application: Architectural Designer, Ahmad Assi');
  });

  it('builds a mailto link that keeps spaces and line breaks', () => {
    const href = mailtoHref('jobs@studio.ca', 'Hello there', 'Line one\nLine two');
    expect(href).toBe('mailto:jobs@studio.ca?subject=Hello%20there&body=Line%20one%0ALine%20two');
  });

  it('joins lists and trims summaries the way a letter needs', () => {
    expect(listOf(['a'])).toBe('a');
    expect(listOf(['a', 'b', 'c'])).toBe('a, b and c');
    expect(firstSentence('Six units. On a lot.')).toBe('Six units.');
  });
});

describe('saving a job', () => {
  it('needs a title and a firm, and checks the link and email', () => {
    const errors = validateJob({ ...EMPTY_JOB, url: 'linkedin.com/x', contactEmail: 'nope' });
    expect(Object.keys(errors).sort()).toEqual(['company', 'contactEmail', 'title', 'url']);
    expect(validateJob({ ...EMPTY_JOB, title: 'Designer', company: 'Studio' })).toEqual({});
  });

  it('stamps the applied date and a follow up a week out when marked applied', () => {
    const next = withStatus({ ...EMPTY_JOB, title: 't', company: 'c' }, 'applied', '2026-12-02');
    expect(next.appliedAt).toBe('2026-12-02');
    expect(next.followUpOn).toBe('2026-12-09');
    const kept = withStatus({ ...EMPTY_JOB, appliedAt: '2026-11-20', followUpOn: '2026-12-15' }, 'applied', '2026-12-02');
    expect(kept.followUpOn).toBe('2026-12-15');
  });

  it('says a follow up is due only while still waiting', () => {
    expect(followUpDue({ status: 'applied', followUpOn: '2026-12-02' }, '2026-12-02')).toBe(true);
    expect(followUpDue({ status: 'interviewing', followUpOn: '2026-12-01' }, '2026-12-02')).toBe(false);
    expect(followUpDue({ status: 'applied', followUpOn: '' }, '2026-12-02')).toBe(false);
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('picks only the editable fields from a saved record', () => {
    const picked = pickInput({ ...EMPTY_JOB, title: 'x', id: 'abc', createdAt: 'now' } as never);
    expect(picked.title).toBe('x');
    expect('id' in picked).toBe(false);
  });
});

describe('the job board searches', () => {
  it('all go to https addresses and carry the role where the board supports it', () => {
    for (const link of SEARCH_LINKS) expect(link.href('intern architect')).toMatch(/^https:\/\//);
    const linkedIn = SEARCH_LINKS.find((link) => link.name === 'LinkedIn Jobs')!;
    expect(linkedIn.href('intern architect')).toContain('keywords=intern%20architect');
  });
});
