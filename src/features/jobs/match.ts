/**
 * Reading a job posting against Ahmad's own material.
 *
 * Pure and deterministic, so it works with no AI service at all and can be
 * tested. It answers the three questions worth answering before applying: what
 * the posting asks for that he can honestly claim, what it asks for that his
 * resume does not show, and which of his projects speak most directly to it.
 */

export interface MatchProject {
  slug: string;
  title: string;
  category: string;
  year: number;
  location: string;
  buildingType: string;
  summary: string;
  role: string;
  status: string;
}

export interface Candidate {
  /** Every skill name from the resume. */
  skills: string[];
  /** Experience, education and facts flattened into one block of text. */
  background: string;
  projects: MatchProject[];
}

export interface ProjectMatch {
  project: MatchProject;
  score: number;
  /** The posting's words this project shares, for the "why" line. */
  reasons: string[];
}

export interface PostingAnalysis {
  /** Terms the posting asks for that appear in Ahmad's material. */
  matched: string[];
  /** Terms the posting asks for that his material does not show. */
  gaps: string[];
  /** Projects ranked by how much they share with the posting, best first. */
  projects: ProjectMatch[];
}

/**
 * The words architecture postings in Ottawa actually screen on.
 *
 * Each entry is the label shown to Ahmad and the patterns that count as a
 * mention. Curated rather than learned because a short list of the right terms
 * beats a long list of every noun: "Revit" matters, "team" does not.
 */
export const VOCABULARY: { label: string; patterns: RegExp[]; tool?: true; phrase?: string }[] = [
  { label: 'Revit', tool: true, patterns: [/\brevit\b/i] },
  { label: 'AutoCAD', tool: true, patterns: [/\bauto ?cad\b/i] },
  { label: 'Rhino', tool: true, patterns: [/\brhino(?:ceros)?\b/i] },
  { label: 'Grasshopper', tool: true, patterns: [/\bgrasshopper\b/i] },
  { label: 'SketchUp', tool: true, patterns: [/\bsketch ?up\b/i] },
  { label: 'Enscape', tool: true, patterns: [/\benscape\b/i] },
  { label: 'Lumion', tool: true, patterns: [/\blumion\b/i] },
  { label: 'V-Ray', tool: true, patterns: [/\bv-?ray\b/i] },
  { label: 'Twinmotion', tool: true, patterns: [/\btwinmotion\b/i] },
  { label: 'ArchiCAD', tool: true, patterns: [/\barchicad\b/i] },
  { label: 'Navisworks', tool: true, patterns: [/\bnavisworks\b/i] },
  { label: 'Bluebeam', tool: true, patterns: [/\bbluebeam\b/i] },
  { label: 'Adobe Creative Suite', tool: true, patterns: [/\badobe\b/i, /\bcreative (?:suite|cloud)\b/i] },
  { label: 'Photoshop', tool: true, patterns: [/\bphotoshop\b/i] },
  { label: 'Illustrator', tool: true, patterns: [/\billustrator\b/i] },
  { label: 'InDesign', tool: true, patterns: [/\bin ?design\b/i] },
  { label: 'BIM', tool: true, patterns: [/\bbim\b/i, /building information model/i] },
  { label: 'Construction documents', phrase: 'construction documents', patterns: [/construction (?:documents|drawings|docs)\b/i, /\bCDs?\b/] },
  { label: 'Schematic design', phrase: 'schematic design', patterns: [/schematic design/i] },
  { label: 'Design development', phrase: 'design development', patterns: [/design development/i] },
  { label: 'Permit drawings', phrase: 'permit drawings', patterns: [/\bpermit(?:s|ting)?\b/i] },
  { label: 'Contract administration', phrase: 'contract administration', patterns: [/contract administration/i, /construction administration/i] },
  { label: 'Site visits', phrase: 'site visits', patterns: [/site (?:visits?|reviews?|observations?)/i] },
  { label: 'Ontario Building Code', patterns: [/ontario building code/i, /\bobc\b/i] },
  { label: 'Accessibility (AODA)', phrase: 'accessibility (AODA)', patterns: [/\baoda\b/i, /\baccessib/i] },
  { label: 'LEED', patterns: [/\bleed\b/i] },
  { label: 'Passive House', patterns: [/passive ?house/i, /passivhaus/i] },
  { label: 'Sustainable design', phrase: 'sustainable design', patterns: [/sustainab/i, /net[- ]zero/i, /low[- ]carbon/i] },
  { label: 'Heritage', phrase: 'heritage work', patterns: [/\bheritage\b/i, /\brestoration\b/i] },
  { label: 'Residential', phrase: 'residential projects', patterns: [/\bresidential\b/i, /\bhousing\b/i, /multi[- ]?unit/i] },
  { label: 'Institutional', phrase: 'institutional projects', patterns: [/\binstitutional\b/i, /\beducation(?:al)? (?:facilit|building)/i] },
  { label: 'Commercial', phrase: 'commercial projects', patterns: [/\bcommercial\b/i, /\bretail\b/i, /\boffice\b/i] },
  { label: 'Cultural', phrase: 'cultural projects', patterns: [/\bcultural\b/i, /\bmuseum\b/i, /\blibrar(?:y|ies)\b/i] },
  { label: 'Interior design', phrase: 'interior design', patterns: [/\binterior(?:s| design)\b/i] },
  { label: 'Urban design', phrase: 'urban design', patterns: [/urban design/i, /master ?plan/i] },
  { label: 'Renderings', phrase: 'renderings', patterns: [/\brender(?:ing|ings|s)?\b/i, /visuali[sz]ation/i] },
  { label: 'Physical models', phrase: 'physical models', patterns: [/model[- ]making/i, /physical models?/i] },
  { label: 'Presentations', phrase: 'presentations', patterns: [/\bpresentations?\b/i] },
  { label: 'Client meetings', phrase: 'client meetings', patterns: [/client (?:meetings|liaison|communication)/i] },
  { label: 'Consultant coordination', phrase: 'consultant coordination', patterns: [/consultant coordination/i, /coordinat\w+ (?:with )?consultants/i] },
  { label: 'OAA', patterns: [/\boaa\b/i, /ontario association of architects/i] },
  { label: 'Intern Architect', phrase: 'Intern Architect standing', patterns: [/intern architect/i] },
  { label: 'Licensed Architect', phrase: 'a licence', patterns: [/licensed architect/i, /\blicen[cs]ed\b/i] },
  { label: 'ExAC', patterns: [/\bexac\b/i] },
  { label: 'French', patterns: [/\bfrench\b/i, /\bbilingual\b/i, /\bfrançais\b/i] },
];

const STOPWORDS = new Set(
  `a about above after all also an and any are as at be been being but by can
  candidate candidates company could did do does each experience for from has
  have having he her his how i if in including into is it its job join just
  looking may more most must not of on or our out over position preferred
  required requirements responsibilities role should skills so some strong such
  team than that the their them then there these they this those through to
  under up us we well were what when where which while who will with within
  work working would you your years year ability able apply applicants opportunity
  please qualifications equal employer`.split(/\s+/),
);

/** The plain words of a text, lower case, without stopwords or short noise. */
export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-zà-ÿ][a-zà-ÿ0-9-]+/g) ?? []).filter(
    (word) => word.length > 2 && !STOPWORDS.has(word),
  );
}

/** Which vocabulary terms a text mentions, by label. */
export function termsIn(text: string): Set<string> {
  const found = new Set<string>();
  for (const term of VOCABULARY) {
    if (term.patterns.some((pattern) => pattern.test(text))) found.add(term.label);
  }
  return found;
}

function projectText(project: MatchProject): string {
  return [
    project.title,
    project.category,
    project.buildingType,
    project.summary,
    project.role,
    project.location,
    project.status,
  ].join(' ');
}

export function analysePosting(posting: string, candidate: Candidate): PostingAnalysis {
  const asked = termsIn(posting);
  const ownText = [candidate.skills.join(' '), candidate.background, ...candidate.projects.map(projectText)].join(
    '\n',
  );
  const has = termsIn(ownText);
  /* Skill names count directly too, so "Enscape" on the resume matches even if
     the vocabulary someday stops listing it. */
  const skillNames = new Map(candidate.skills.map((skill) => [skill.toLowerCase(), skill]));

  const matched: string[] = [];
  const gaps: string[] = [];
  for (const label of asked) {
    if (has.has(label) || skillNames.has(label.toLowerCase())) matched.push(label);
    else gaps.push(label);
  }
  for (const [lower, skill] of skillNames) {
    if (!matched.includes(skill) && new RegExp(`\\b${escape(lower)}\\b`, 'i').test(posting)) {
      matched.push(skill);
    }
  }

  const postingWords = new Set(tokens(posting));
  const projects = candidate.projects
    .map((project) => {
      const text = projectText(project);
      const shared = new Set(tokens(text).filter((word) => postingWords.has(word)));
      const sharedTerms = [...termsIn(text)].filter((label) => asked.has(label));
      /* A shared screening term is worth three shared words: "residential"
         in both is a stronger signal than "design" in both. */
      const score = shared.size + sharedTerms.length * 3;
      /* Plain words already covered by a named term would only repeat it. */
      const words = [...shared].filter((word) => !sharedTerms.some((label) => label.toLowerCase().includes(word)));
      return { project, score, reasons: [...sharedTerms, ...words].slice(0, 6) };
    })
    .sort((a, b) => b.score - a.score || b.project.year - a.project.year);

  return { matched, gaps, projects };
}

/** Whether a term names a piece of software, which a letter lists apart. */
export function isTool(label: string): boolean {
  return Boolean(VOCABULARY.find((term) => term.label === label)?.tool);
}

/** How a term reads mid sentence: "residential projects", not "Residential". */
export function phraseFor(label: string): string {
  return VOCABULARY.find((term) => term.label === label)?.phrase ?? label;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
