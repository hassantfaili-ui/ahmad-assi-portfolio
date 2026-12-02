/**
 * Where architecture jobs in Ottawa are posted, as ready made searches.
 *
 * Links rather than scraping. The big boards forbid automated reading and
 * block it, and a scraper that breaks quietly is worse than a list of tabs
 * Ahmad opens himself. Each search is built from the role words he picks, so
 * "intern architect" or "architectural technologist" is one change away.
 */

export interface SearchLink {
  name: string;
  /** One line on why this board is worth checking. */
  note: string;
  href: (query: string) => string;
}

const OTTAWA = 'Ottawa, ON';

const q = encodeURIComponent;

export const SEARCH_LINKS: SearchLink[] = [
  {
    name: 'LinkedIn Jobs',
    note: 'Most Ottawa firms post here first. Many roles have Easy Apply.',
    href: (query) =>
      `https://www.linkedin.com/jobs/search/?keywords=${q(query)}&location=${q('Ottawa, Ontario, Canada')}`,
  },
  {
    name: 'Indeed',
    note: 'The widest net, including smaller practices.',
    href: (query) => `https://ca.indeed.com/jobs?q=${q(query)}&l=${q(OTTAWA)}`,
  },
  {
    name: 'Job Bank',
    note: 'The Government of Canada board. Free, and firms with LMIA roles must post here.',
    href: (query) =>
      `https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring=${q(query)}&locationstring=${q(OTTAWA)}`,
  },
  {
    name: 'OAA employment opportunities',
    note: 'Ontario Association of Architects board. Every posting must state its pay.',
    href: () => 'https://www.oaa.on.ca/knowledge-and-resources/careers-and-opportunities/employment-opportunities',
  },
  {
    name: 'RAIC job board',
    note: 'Royal Architectural Institute of Canada. National, filter for Ottawa.',
    href: () => 'https://raic.org/professional-development/jobs/',
  },
  {
    name: 'Archinect',
    note: 'Design led practices. Filter the location to Ottawa.',
    href: () => 'https://archinect.com/jobs',
  },
  {
    name: 'Eluta',
    note: 'Pulls straight from employer career pages, so it finds roles the boards miss.',
    href: (query) => `https://www.eluta.ca/search?q=${q(query)}&l=${q('Ottawa')}`,
  },
  {
    name: 'GC Jobs (federal public service)',
    note: 'Public Services and Procurement Canada and the NCC hire architects in Ottawa.',
    href: () => 'https://www.canada.ca/en/services/jobs/opportunities/government.html',
  },
  {
    name: 'City of Ottawa careers',
    note: 'Municipal design, heritage and planning roles.',
    href: () => 'https://ottawa.ca/en/city-hall/careers',
  },
];

export const ROLE_SUGGESTIONS = [
  'architectural designer',
  'intern architect',
  'architectural technologist',
  'junior architect',
  'design architect',
];
