import { describe, expect, it } from 'vitest';

import { isArchitectureJob, isOttawaArea, listingKey, parseAdzuna, parseJobBankAtom, sameJobKey } from './feeds';

/* The shape Job Bank's feed actually returns, captured 2026-12-02. */
const ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <title><![CDATA[Job Bank]]></title>
  <entry>
    <title type="html"><![CDATA[architectural technologist]]></title>
    <link rel="alternate" type="text/html" href="https://www.jobbank.gc.ca/jobsearch/jobposting/50842029"/>
    <id>https://www.jobbank.gc.ca/jobsearch/jobSearchRSSfeed?id=3732638</id>
    <updated>2026-11-30T12:14:00Z</updated>
    <summary type="html"><![CDATA[<strong>Job number:</strong> 3732638<br /><strong>Location:</strong> Ottawa (ON)  <br /><strong>Employer:</strong> Smith &amp; Daughters Architects<br /><strong>Salary:</strong> $36.90 hourly]]></summary>
  </entry>
  <entry>
    <title type="html"><![CDATA[architect]]></title>
    <link rel="alternate" type="text/html" href="https://www.jobbank.gc.ca/jobsearch/jobposting/50838131"/>
    <updated>2026-11-29T05:33:00Z</updated>
    <summary type="html"><![CDATA[<strong>Location:</strong> Québec (QC)  <br /><strong>Employer:</strong> Atelier Nord]]></summary>
  </entry>
</feed>`;

describe('the Job Bank feed', () => {
  it('reads the title, firm, place, link and date out of each entry', () => {
    const [first, second] = parseJobBankAtom(ATOM);
    expect(first).toMatchObject({
      source: 'Job Bank',
      title: 'Architectural Technologist',
      company: 'Smith & Daughters Architects',
      location: 'Ottawa (ON)',
      url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/50842029',
    });
    expect(first.postedAt?.toISOString()).toBe('2026-11-30T12:14:00.000Z');
    expect(first.summary).toContain('Salary: $36.90 hourly');
    expect(second.location).toBe('Québec (QC)');
  });

  it('keeps only the Ottawa area', () => {
    expect(isOttawaArea('Ottawa (ON)')).toBe(true);
    expect(isOttawaArea('Gatineau (QC)')).toBe(true);
    expect(isOttawaArea('Kanata (ON)')).toBe(true);
    expect(isOttawaArea('Québec (QC)')).toBe(false);
    expect(isOttawaArea('North York (ON)')).toBe(false);
  });
});

describe('the Adzuna results', () => {
  it('reads the fields it gives and puts the salary in the summary', () => {
    const [job] = parseAdzuna({
      results: [
        {
          title: '<strong>Intern</strong> Architect',
          company: { display_name: 'Studio East' },
          location: { display_name: 'Ottawa, Ontario' },
          redirect_url: 'https://www.adzuna.ca/land/ad/123?v=abc&utm_source=x',
          created: '2026-11-28T10:00:00Z',
          description: 'Revit and permit drawings&nbsp;for residential work',
          salary_min: 55000,
          salary_max: 65000,
        },
      ],
    });
    expect(job).toMatchObject({ source: 'Adzuna', title: 'Intern Architect', company: 'Studio East', location: 'Ottawa, Ontario' });
    expect(job.summary).toBe('Salary: $55,000 to $65,000\nRevit and permit drawings for residential work');
  });

  it('copes with a result missing its fields', () => {
    expect(parseAdzuna({ results: [{}] })[0]).toMatchObject({ company: 'Employer not named', postedAt: null });
    expect(parseAdzuna({})).toEqual([]);
  });
});

describe('telling architecture jobs from the rest', () => {
  it.each([
    'Architectural Designer',
    'Intern Architect',
    'Project Architect',
    'Architectural Technologist',
    'Junior Architect, Residential',
    'BIM Coordinator',
    'Architectural Draftsperson',
    'Landscape Architect',
    'Senior Project Architect',
    'Junior/Intermediate Architect',
    'Intern, Interior Architecture & Design (Spring)',
    'Intermediate/Senior Architectural Technologist',
    'Architectural Project Manager',
  ])('keeps %s', (title) => expect(isArchitectureJob(title)).toBe(true));

  it.each([
    'Solutions Architect',
    'Senior Cloud Architect (AWS)',
    'Enterprise Architect',
    'Software Architect',
    'Data Architect',
    'Security Architect',
    'IT Architect',
    'Salesforce Technical Architect',
    'Intermediate Naval Architect',
    'OCP Networking Architect',
    'Privileged Access Management (PAM) Architect - Senior Manager',
    'Senior Principal Analog/Mixed-Signal Architect',
    'Conseiller en architecture technologique senior',
    'Conseiller en architecture de la securite de l information senior',
    "Conseiller(ère) senior en architecture d affaires et optimisation de processus",
    'Architecte TI Senior(Infrastructures et infonuagique)',
    'Nanny',
  ])('drops %s', (title) => expect(isArchitectureJob(title)).toBe(false));
});

describe('recognising a job already on the list', () => {
  it('ignores tracking on the address', () => {
    expect(listingKey('https://www.adzuna.ca/land/ad/123?v=abc&utm_source=x')).toBe(listingKey('https://adzuna.ca/land/ad/123/'));
  });

  it('matches the same job by title and firm whatever the punctuation', () => {
    expect(sameJobKey('Intern Architect', 'Studio East Inc.')).toBe(sameJobKey('intern architect', 'Studio East Inc'));
  });
});
