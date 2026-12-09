/**
 * Room fills by use. Soft tints, so the black walls and the labels stay the
 * strongest thing on the plan, and each use keeps its colour from one visit to
 * the next because it is picked from the words rather than the order.
 */
const TINTS = [
  '#dbeafe',
  '#dcfce7',
  '#fef3c7',
  '#fce7f3',
  '#ede9fe',
  '#cffafe',
  '#ffedd5',
  '#e0e7ff',
  '#ecfccb',
  '#fae8ff',
  '#e7e5e4',
  '#ccfbf1',
];

export const UNASSIGNED = '#f5f5f4';
export const SELECTED = '#fecaca';
export const ACCENT = '#dc2626';

export function colourFor(use: string): string {
  const key = use.trim().toLowerCase();
  if (!key) return UNASSIGNED;
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return TINTS[hash % TINTS.length];
}
