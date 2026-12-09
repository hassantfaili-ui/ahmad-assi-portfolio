import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { BUILDINGS, getBuilding } from './buildings';
import {
  distance,
  effectiveArea,
  isDay,
  mismatch,
  parseMetres,
  scheduleCsv,
  todayInOttawa,
  totalsByUse,
  validateDimension,
  validateSpace,
  type ScheduleRow,
  type SpaceInput,
} from './form';

const EMPTY_FOR_TESTS: SpaceInput = {
  name: '',
  use: '',
  measuredLength: '',
  measuredWidth: '',
  measuredArea: '',
  measuredBy: '',
  measuredOn: '',
  notes: '',
};

describe('parseMetres', () => {
  it('reads plain numbers, a comma as the decimal mark, and a trailing unit', () => {
    expect(parseMetres('7.25')).toBe(7.25);
    expect(parseMetres(' 7,10 ')).toBe(7.1);
    expect(parseMetres('42 m2')).toBe(42);
    expect(parseMetres('3.5 m')).toBe(3.5);
    expect(parseMetres('.5')).toBe(0.5);
  });

  it('tells an empty field from a wrong one', () => {
    expect(parseMetres('')).toBeNull();
    expect(parseMetres('   ')).toBeNull();
    expect(parseMetres('seven')).toBeNaN();
    expect(parseMetres('7.1.2')).toBeNaN();
    expect(parseMetres('-3')).toBeNaN();
  });
});

describe('validateSpace', () => {
  it('accepts an empty form, since a room can be saved with only a name', () => {
    expect(validateSpace(EMPTY_FOR_TESTS)).toEqual({});
  });

  it('asks for both length and width, not one of them', () => {
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredLength: '7' })).toHaveProperty('measuredWidth');
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredWidth: '7' })).toHaveProperty('measuredLength');
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredLength: '7', measuredWidth: '6.1' })).toEqual({});
  });

  it('refuses numbers that are not numbers or are implausibly large', () => {
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredArea: 'big' })).toHaveProperty('measuredArea');
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredArea: '0' })).toHaveProperty('measuredArea');
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredLength: '700', measuredWidth: '3' })).toHaveProperty('measuredLength');
  });

  it('checks the date and the length of free text', () => {
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredOn: '2026-02-30' })).toHaveProperty('measuredOn');
    expect(validateSpace({ ...EMPTY_FOR_TESTS, measuredOn: '2026-12-09' })).toEqual({});
    expect(validateSpace({ ...EMPTY_FOR_TESTS, name: 'x'.repeat(81) })).toHaveProperty('name');
  });
});

describe('validateDimension', () => {
  const ok = { ax: 1, ay: 1, bx: 8, by: 1, measured: '7.02', note: '' };

  it('accepts two distinct points on the plan and a taped length', () => {
    expect(validateDimension(ok)).toEqual({});
    expect(validateDimension({ ...ok, measured: '' })).toEqual({});
  });

  it('refuses the same point twice, points off the plan, and a bad length', () => {
    expect(validateDimension({ ...ok, bx: 1 })).toHaveProperty('points');
    expect(validateDimension({ ...ok, ax: Number.NaN })).toHaveProperty('points');
    expect(validateDimension({ ...ok, bx: 9999 })).toHaveProperty('points');
    expect(validateDimension({ ...ok, measured: 'about seven' })).toHaveProperty('measured');
  });
});

describe('areas', () => {
  const base = { tracedAreaM2: 42.5, measuredLengthM: null, measuredWidthM: null, measuredAreaM2: null };

  it('uses the trace until something is measured', () => {
    expect(effectiveArea(base)).toEqual({ m2: 42.5, source: 'traced' });
  });

  it('uses length times width, and a typed area over both', () => {
    expect(effectiveArea({ ...base, measuredLengthM: 7.1, measuredWidthM: 6 })).toEqual({ m2: 42.6, source: 'measured' });
    expect(effectiveArea({ ...base, measuredLengthM: 7.1, measuredWidthM: 6, measuredAreaM2: 39 })).toEqual({ m2: 39, source: 'measured' });
  });

  it('measures and compares dimensions to the centimetre', () => {
    expect(distance(0, 0, 3, 4)).toBe(5);
    expect(mismatch(7.02, 7.1)).toBe(0.08);
    expect(mismatch(7.02, null)).toBeNull();
  });
});

describe('schedule', () => {
  const row = (over: Partial<ScheduleRow>): ScheduleRow => ({
    number: '101',
    level: 'first',
    name: '',
    use: '',
    tracedAreaM2: 20,
    measuredLengthM: null,
    measuredWidthM: null,
    measuredAreaM2: null,
    measuredBy: '',
    measuredOn: '',
    notes: '',
    ...over,
  });

  it('quotes commas and quotes, and defuses cells a spreadsheet would run as formulas', () => {
    const csv = scheduleCsv([row({ name: 'Gym, north', notes: '=HYPERLINK("x")' })]);
    const line = csv.split('\r\n')[1];
    expect(line).toContain('"Gym, north"');
    expect(line).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('totals area by use, ignoring case, largest first, and leaves out rooms with no use', () => {
    const totals = totalsByUse([
      row({ number: '101', use: 'Classroom', tracedAreaM2: 60 }),
      row({ number: '102', use: 'classroom', tracedAreaM2: 55 }),
      row({ number: '103', use: 'Office', tracedAreaM2: 200 }),
      row({ number: '104', use: '', tracedAreaM2: 999 }),
    ]);
    expect(totals).toEqual([
      { use: 'Office', m2: 200, rooms: 1 },
      { use: 'Classroom', m2: 115, rooms: 2 },
    ]);
  });
});

describe('dates', () => {
  it('knows a real calendar day and today in Ottawa', () => {
    expect(isDay('2026-12-09')).toBe(true);
    expect(isDay('2026-13-01')).toBe(false);
    /* 03:00 UTC on 10 December is still 9 December in Ottawa. */
    expect(todayInOttawa(new Date('2026-12-10T03:00:00Z'))).toBe('2026-12-09');
  });
});

describe('traced buildings', () => {
  it('has unique room numbers, closed outlines and labels inside the plan', () => {
    for (const building of BUILDINGS) {
      const { geometry } = building;
      const numbers = geometry.spaces.map((space) => space.number);
      expect(new Set(numbers).size).toBe(numbers.length);
      for (const space of geometry.spaces) {
        expect(space.boundary.length).toBeGreaterThanOrEqual(3);
        expect(space.areaM2).toBeGreaterThan(0);
        const [x, y] = space.label;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(geometry.extent[0]);
        expect(y).toBeLessThanOrEqual(geometry.extent[1]);
      }
    }
  });

  it('finds buildings by key only', () => {
    expect(getBuilding('abis')?.name).toMatch(/ABIS/);
    expect(getBuilding('__proto__')).toBeUndefined();
    expect(getBuilding('')).toBeUndefined();
  });
});

describe('every write checks the plans sign in', () => {
  const source = readFileSync(join(process.cwd(), 'src', 'features', 'plans', 'actions.ts'), 'utf8');
  const actions = [...source.matchAll(/export async function (\w+)\(/g)].map((match) => match[1]);

  it('has the actions this screen calls', () => {
    expect(actions).toEqual(expect.arrayContaining(['saveSpace', 'addDimension', 'saveDimension', 'deleteDimension']));
  });

  it.each(actions)('%s verifies against the plans application and refuses without it', (name) => {
    const start = source.indexOf(`export async function ${name}(`);
    const body = source.slice(start, source.indexOf('\n}', start));
    expect(body).toMatch(/const identity = await getIdentity\('plans'\);\s*if \(!identity\) return DENIED;/);
  });
});
