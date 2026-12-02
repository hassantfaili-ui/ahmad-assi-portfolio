/**
 * Pulling architecture jobs in the Ottawa area from sources that allow it.
 *
 * Only sources built to be read by programs:
 *
 * - Job Bank publishes an official feed for any search. No key needed. It is
 *   filtered by occupation code, since its keyword search does not reach the
 *   feed: 21200 is Architects, 22210 Architectural technologists.
 * - Adzuna is a licensed job search API that gathers postings from boards and
 *   firm career pages across Canada. Free for this volume, with a key: set
 *   ADZUNA_APP_ID and ADZUNA_APP_KEY to turn it on.
 *
 * LinkedIn and Indeed forbid automated reading in their terms; RAIC, Eluta and
 * Archinect disallow it in robots.txt; the OAA board sits behind a bot wall.
 * Those stay as links on the screen. Nothing here tries to get round any of it.
 *
 * The parsing is pure and exported, so it is tested without the network.
 */

export interface Listing {
  source: 'Job Bank' | 'Adzuna';
  title: string;
  company: string;
  location: string;
  url: string;
  postedAt: Date | null;
  /** Whatever the source gives as a summary, as plain text. */
  summary: string;
}

export interface FeedResult {
  source: Listing['source'];
  /** False when the source is switched off, rather than broken. */
  enabled: boolean;
  listings: Listing[];
  error?: string;
}

/** Places close enough to Ottawa to commute to, as Job Bank writes them. */
const OTTAWA_AREA =
  /\b(ottawa|nepean|kanata|gloucester|orl[ée]ans|vanier|stittsville|barrhaven|manotick|greely|carp|richmond|gatineau|hull|aylmer|chelsea|cantley|rockland|arnprior|carleton place|kemptville|russell|embrun|almonte)\b/i;

export function isOttawaArea(location: string): boolean {
  return OTTAWA_AREA.test(location);
}

/**
 * Whether a job title is an architecture job rather than one that only shares
 * the word. Ottawa's tech and federal employers post a great many "solutions
 * architect" and "cloud architect" roles, which are nothing to do with
 * buildings.
 */
export function isArchitectureJob(title: string): boolean {
  const t = title.toLowerCase();
  if (
    /\b(software|solutions?|cloud|data|enterprise|security|network\w*|systems?|privileged|access management|it|integration|applications?|platform|salesforce|devops|infrastructure|technical|technology|digital|ai|ml|machine learning|java|\.net|aws|azure|gcp|api|database|information|business|product|cyber|sap|oracle|microsoft|servicenow|crm|erp|web|frontend|backend|full[- ]stack|identity|telecom|wireless|rf|soc|hardware|firmware|embedded|test|qa|naval|marine|analog|mixed[- ]signal|chiplet|optical|silicon|asic|fpga)\b/.test(
      t,
    )
  ) {
    return false;
  }
  /* The same, as Gatineau and federal postings write it in French. */
  if (/(technologi(?:que|es?)\b|s[ée]curit[ée]|affaires|processus|bureautique|infonuag|entreprise|int[ée]gration|g[ée]omatique|donn[ée]es|\bti\b)/.test(t)) {
    return false;
  }
  return /\b(architect|architects|architectural|architecture|intern architect|archit)\w*/.test(t) ||
    /\b(bim|revit|drafts(?:person|man|woman)|draughts\w*)\b/.test(t);
}

function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function field(summary: string, label: string): string {
  const match = summary.match(new RegExp(`${label}:\\s*([^\\n]*)`, 'i'));
  return match ? match[1].trim() : '';
}

/** Job Bank's feed is Atom, with the employer and place inside the summary. */
export function parseJobBankAtom(xml: string): Listing[] {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  return entries.map((entry) => {
    const title = decode(entry.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '');
    const url = entry.match(/<link[^>]*href="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&') ?? '';
    const updated = entry.match(/<updated>([^<]+)<\/updated>/)?.[1];
    const summary = decode(entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? '');
    const date = updated ? new Date(updated) : null;
    return {
      source: 'Job Bank' as const,
      /* Job Bank writes titles in lower case: "architectural technologist". */
      title: title.replace(/\b\w/g, (c) => c.toUpperCase()),
      company: field(summary, 'Employer') || 'Employer not named',
      location: field(summary, 'Location').replace(/\s+/g, ' '),
      url,
      postedAt: date && !Number.isNaN(date.getTime()) ? date : null,
      summary,
    };
  });
}

interface AdzunaJob {
  title?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  redirect_url?: string;
  created?: string;
  description?: string;
  salary_min?: number;
  salary_max?: number;
}

export function parseAdzuna(json: { results?: AdzunaJob[] }): Listing[] {
  return (json.results ?? []).map((job) => {
    const date = job.created ? new Date(job.created) : null;
    const salary =
      job.salary_min && job.salary_max
        ? `Salary: $${Math.round(job.salary_min).toLocaleString('en-CA')} to $${Math.round(job.salary_max).toLocaleString('en-CA')}\n`
        : '';
    return {
      source: 'Adzuna' as const,
      title: decode(job.title ?? ''),
      company: decode(job.company?.display_name ?? '') || 'Employer not named',
      location: decode(job.location?.display_name ?? ''),
      url: job.redirect_url ?? '',
      postedAt: date && !Number.isNaN(date.getTime()) ? date : null,
      summary: salary + decode(job.description ?? ''),
    };
  });
}

/** One key per job across sources and checks: the address without its tracking. */
export function listingKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, '')}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

/** The same job posted on two boards, by its title and firm. */
export function sameJobKey(title: string, company: string): string {
  const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${squash(title)}|${squash(company)}`;
}

/* A generic name rather than anything identifying Ahmad. */
const HEADERS = { 'User-Agent': 'ahmadassi.ca job finder (personal, low volume)', Accept: '*/*' };

export async function fetchJobBank(): Promise<FeedResult> {
  const url =
    'https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?fn21=21200&fn21=22210&fprov=ON&fprov=QC&sort=D&rows=100';
  try {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return { source: 'Job Bank', enabled: true, listings: [], error: `Job Bank answered ${response.status}.` };
    const listings = parseJobBankAtom(await response.text()).filter(
      (listing) => isOttawaArea(listing.location) && isArchitectureJob(listing.title),
    );
    return { source: 'Job Bank', enabled: true, listings };
  } catch {
    return { source: 'Job Bank', enabled: true, listings: [], error: 'Job Bank did not answer in time.' };
  }
}

export function isAdzunaConfigured(): boolean {
  return Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);
}

/**
 * Searched by title only: a search of the whole posting returns every Ottawa
 * tech job that mentions "architecture" somewhere. Two searches, since one
 * title search cannot ask for either word. Two calls a check, at most twice a
 * day by itself, sits far inside the free trial's 1,500 calls a month.
 */
const ADZUNA_TITLES = ['architect', 'architectural'];

export async function fetchAdzuna(): Promise<FeedResult> {
  if (!isAdzunaConfigured()) return { source: 'Adzuna', enabled: false, listings: [] };
  const search = (title: string) =>
    new URLSearchParams({
      app_id: process.env.ADZUNA_APP_ID!,
      app_key: process.env.ADZUNA_APP_KEY!,
      results_per_page: '50',
      title_only: title,
      where: 'Ottawa, Ontario',
      distance: '50',
      max_days_old: '40',
      sort_by: 'date',
      'content-type': 'application/json',
    });
  try {
    const responses = await Promise.all(
      ADZUNA_TITLES.map((title) =>
        fetch(`https://api.adzuna.com/v1/api/jobs/ca/search/1?${search(title)}`, {
          headers: HEADERS,
          signal: AbortSignal.timeout(15_000),
        }),
      ),
    );
    const refused = responses.find((response) => response.status === 401 || response.status === 403);
    if (refused) {
      return { source: 'Adzuna', enabled: true, listings: [], error: 'Adzuna refused the key. Check ADZUNA_APP_ID and ADZUNA_APP_KEY.' };
    }
    const failed = responses.find((response) => !response.ok);
    if (failed) return { source: 'Adzuna', enabled: true, listings: [], error: `Adzuna answered ${failed.status}.` };

    const seen = new Set<string>();
    const listings: Listing[] = [];
    for (const response of responses) {
      for (const listing of parseAdzuna(await response.json())) {
        const key = listingKey(listing.url);
        if (seen.has(key) || !isOttawaArea(listing.location) || !isArchitectureJob(listing.title)) continue;
        seen.add(key);
        listings.push(listing);
      }
    }
    return { source: 'Adzuna', enabled: true, listings };
  } catch {
    return { source: 'Adzuna', enabled: true, listings: [], error: 'Adzuna did not answer in time.' };
  }
}
