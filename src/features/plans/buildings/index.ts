import abis from './abis.json';

/**
 * The buildings the workspace knows, keyed by a short name that the database
 * rows carry. Each one is a traced plan: geometry that never changes here,
 * plus the rooms people record things against in the database.
 *
 * Adding a building is adding a traced JSON file, an entry below and a page
 * under src/app/(admin)/admin that renders it, as markaz/page.tsx does. The
 * rooms are created in the database from the JSON the first time it opens.
 */

export type Point = [number, number];

export interface PlanGeometry {
  /** Plan size in metres, x to the right and y down from the top left. */
  extent: [number, number];
  /** True north, in degrees clockwise from the top of the plan. */
  northDeg: number;
  grossFirstM2: number;
  grossSecondM2: number;
  walls: { level: string; rings: Point[][] }[];
  /** x, y, size: square columns, centre and side in metres. */
  columns: [number, number, number][];
  /** ax, ay, bx, by, kind: 0 for a partition or single line, 1 for a stair tread. */
  lines: [number, number, number, number, number][];
  /** x, y, radius. */
  circles: [number, number, number][];
  spaces: { number: string; level: string; areaM2: number; label: Point; boundary: Point[] }[];
}

export interface Building {
  key: string;
  name: string;
  address: string;
  sheet: string;
  source: string;
  geometry: PlanGeometry;
}

export const BUILDINGS: Building[] = [
  {
    key: 'abis',
    name: 'Ahlul-Bayt Islamic School (ABIS)',
    address: '3025 Albion Road North, Ottawa, Ontario',
    sheet: 'First floor, existing conditions',
    source:
      'Traced to scale from Ottawa Hydro drawing ST 095002-1 (Albion Service Building, first floor, ' +
      'dated 2000-05-02, 1:250). Checked against the 7.000 m column grid; about 0.1 m tolerance. ' +
      'Changes made after 2000 are not shown.',
    geometry: abis as PlanGeometry,
  },
];

export function getBuilding(key: string): Building | undefined {
  return BUILDINGS.find((building) => building.key === key);
}
