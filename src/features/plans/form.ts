/**
 * The rules for what people record against a plan, with no server or browser
 * dependencies so the screen can check a form before saving and the server can
 * check it again on save. Everything here is tested in plans.test.ts.
 */

/** Suggestions for the use of a room. Free text is fine too. */
export const USES = [
  'Classroom',
  'Kindergarten',
  'Science lab',
  'Art room',
  'Computer lab',
  'Library',
  'Gymnasium',
  'Prayer hall',
  'Multipurpose hall',
  'Cafeteria',
  'Kitchen',
  'Office',
  'Staff room',
  'Meeting room',
  'Reception',
  'Nurse or first aid',
  'Washroom',
  'Storage',
  'Mechanical or electrical',
  'Corridor or lobby',
  'Stairs',
  'Garage or loading',
  'Not used yet',
];

export interface SpaceInput {
  name: string;
  use: string;
  /** Typed text, so "7.1", "7,10" and "" all survive until they are checked. */
  measuredLength: string;
  measuredWidth: string;
  measuredArea: string;
  measuredBy: string;
  /** A calendar day, YYYY-MM-DD, or "". */
  measuredOn: string;
  notes: string;
}

export interface DimensionInput {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  measured: string;
  note: string;
}

export type Errors = Record<string, string>;

export const LIMITS = {
  name: 80,
  use: 60,
  by: 80,
  notes: 2000,
  /** Longest straight run in metres anyone could tape inside this building. */
  length: 300,
  /** Largest single area in square metres. */
  area: 20000,
} as const;

/**
 * A length or area as typed, in metres or square metres.
 *
 * Accepts a comma as the decimal mark, since a phone keypad in French gives
 * one, and a trailing unit ("7.10 m", "42 m2"). Returns null for an empty
 * field and NaN for anything that is not a plain positive number, so callers
 * can tell "not given" from "given wrongly".
 */
export function parseMetres(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/\s*(m²|m2|sq\.? ?m|m)\s*$/i, '')
    .replace(',', '.')
    .trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

function checkNumber(errors: Errors, key: string, text: string, max: number, unit: string) {
  const value = parseMetres(text);
  if (value === null) return;
  if (Number.isNaN(value) || value <= 0) errors[key] = `Type a number in ${unit}, such as 7.25.`;
  else if (value > max) errors[key] = `That is more than ${max} ${unit}. Check the number.`;
}

export function validateSpace(input: SpaceInput): Errors {
  const errors: Errors = {};
  if (input.name.trim().length > LIMITS.name) errors.name = `Keep the name under ${LIMITS.name} characters.`;
  if (input.use.trim().length > LIMITS.use) errors.use = `Keep the use under ${LIMITS.use} characters.`;
  if (input.measuredBy.trim().length > LIMITS.by) errors.measuredBy = 'That name is too long.';
  if (input.notes.length > LIMITS.notes) errors.notes = `Keep notes under ${LIMITS.notes} characters.`;
  checkNumber(errors, 'measuredLength', input.measuredLength, LIMITS.length, 'metres');
  checkNumber(errors, 'measuredWidth', input.measuredWidth, LIMITS.length, 'metres');
  checkNumber(errors, 'measuredArea', input.measuredArea, LIMITS.area, 'square metres');

  const length = parseMetres(input.measuredLength);
  const width = parseMetres(input.measuredWidth);
  if (!errors.measuredLength && !errors.measuredWidth && (length === null) !== (width === null)) {
    errors[length === null ? 'measuredLength' : 'measuredWidth'] =
      'Give both length and width, or leave both empty and type the area instead.';
  }
  if (input.measuredOn && !isDay(input.measuredOn)) errors.measuredOn = 'Pick a date.';
  return errors;
}

export function validateDimension(input: DimensionInput): Errors {
  const errors: Errors = {};
  const coords = [input.ax, input.ay, input.bx, input.by];
  if (!coords.every((value) => Number.isFinite(value) && value > -50 && value < 500)) {
    errors.points = 'The two points are not on the plan.';
  } else if (Math.hypot(input.bx - input.ax, input.by - input.ay) < 0.05) {
    errors.points = 'The two points are the same. Pick two different ends.';
  }
  checkNumber(errors, 'measured', input.measured, LIMITS.length, 'metres');
  if (input.note.length > LIMITS.notes) errors.note = `Keep the note under ${LIMITS.notes} characters.`;
  return errors;
}

export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/** Today in Ottawa, as YYYY-MM-DD, whatever time zone the server runs in. */
export function todayInOttawa(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export interface AreaSource {
  tracedAreaM2: number;
  measuredLengthM: number | null;
  measuredWidthM: number | null;
  measuredAreaM2: number | null;
}

/**
 * The area to use for a room, and where it came from.
 *
 * A typed area wins, because it is what someone writes for a room that is not
 * a rectangle. Then length times width. Then the trace.
 */
export function effectiveArea(space: AreaSource): { m2: number; source: 'measured' | 'traced' } {
  if (space.measuredAreaM2) return { m2: space.measuredAreaM2, source: 'measured' };
  if (space.measuredLengthM && space.measuredWidthM) {
    return { m2: round(space.measuredLengthM * space.measuredWidthM, 2), source: 'measured' };
  }
  return { m2: space.tracedAreaM2, source: 'traced' };
}

export function round(value: number, places = 2): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** Metres between two plan points, to the centimetre. */
export function distance(ax: number, ay: number, bx: number, by: number): number {
  return round(Math.hypot(bx - ax, by - ay), 2);
}

/** How far a taped length may differ from the trace before it is flagged. */
export const MISMATCH_M = 0.05;

export function mismatch(tracedM: number, measuredM: number | null): number | null {
  if (measuredM === null) return null;
  return round(measuredM - tracedM, 2);
}

export const SQFT_PER_M2 = 10.7639;

export interface ScheduleRow extends AreaSource {
  number: string;
  level: string;
  name: string;
  use: string;
  measuredBy: string;
  measuredOn: string;
  notes: string;
}

function csvCell(value: string | number): string {
  const text = String(value);
  /* A leading =, +, - or @ makes a spreadsheet run the cell as a formula, and
     these cells hold whatever anybody typed. */
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The room schedule as CSV, for a spreadsheet. */
export function scheduleCsv(rows: ScheduleRow[]): string {
  const head = [
    'Space',
    'Level',
    'Name',
    'Proposed use',
    'Area used (m2)',
    'Area used (ft2)',
    'Area source',
    'Traced area (m2)',
    'Measured length (m)',
    'Measured width (m)',
    'Measured area (m2)',
    'Measured by',
    'Measured on',
    'Notes',
  ];
  const lines = rows.map((row) => {
    const area = effectiveArea(row);
    return [
      row.number,
      row.level,
      row.name,
      row.use,
      area.m2.toFixed(1),
      Math.round(area.m2 * SQFT_PER_M2),
      area.source,
      row.tracedAreaM2.toFixed(1),
      row.measuredLengthM ?? '',
      row.measuredWidthM ?? '',
      row.measuredAreaM2 ?? '',
      row.measuredBy,
      row.measuredOn,
      row.notes,
    ]
      .map(csvCell)
      .join(',');
  });
  return [head.join(','), ...lines].join('\r\n') + '\r\n';
}

/** Total area by use, largest first. Rooms with no use are left out. */
export function totalsByUse(rows: ScheduleRow[]): { use: string; m2: number; rooms: number }[] {
  const totals = new Map<string, { use: string; m2: number; rooms: number }>();
  for (const row of rows) {
    const use = row.use.trim();
    if (!use) continue;
    const key = use.toLowerCase();
    const entry = totals.get(key) ?? { use, m2: 0, rooms: 0 };
    entry.m2 += effectiveArea(row).m2;
    entry.rooms += 1;
    totals.set(key, entry);
  }
  return [...totals.values()].map((entry) => ({ ...entry, m2: round(entry.m2, 1) })).sort((a, b) => b.m2 - a.m2);
}
