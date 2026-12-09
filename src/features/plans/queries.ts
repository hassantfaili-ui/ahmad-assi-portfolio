import 'server-only';

import { db } from '@/lib/db';

import type { Building } from './buildings';
import type { ScheduleRow } from './form';

/** A room as the screen reads it. Dates are strings so they cross to the browser. */
export interface SpaceRecord extends ScheduleRow {
  id: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DimensionRecord {
  id: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  tracedM: number;
  measuredM: number | null;
  note: string;
  createdBy: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ChangeRecord {
  id: string;
  actor: string;
  summary: string;
  at: string;
}

/**
 * Create any room the trace has and the database does not.
 *
 * Runs on every open, and costs one count once the rooms exist. skipDuplicates
 * makes two people opening a brand new plan at the same moment harmless: the
 * unique (building, number) index lets one insert win and the other skip.
 * Nothing is ever updated or removed here, so what people typed is never
 * touched by a re-trace.
 */
export async function ensureSpaces(building: Building): Promise<void> {
  const expected = building.geometry.spaces.length;
  const have = await db.planSpace.count({ where: { building: building.key } });
  if (have >= expected) return;
  await db.planSpace.createMany({
    data: building.geometry.spaces.map((space) => ({
      building: building.key,
      number: space.number,
      level: space.level,
      tracedAreaM2: space.areaM2,
    })),
    skipDuplicates: true,
  });
}

function day(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : '';
}

export async function listSpaces(building: string): Promise<SpaceRecord[]> {
  const rows = await db.planSpace.findMany({ where: { building }, orderBy: { number: 'asc' } });
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    level: row.level,
    name: row.name,
    use: row.use,
    tracedAreaM2: row.tracedAreaM2,
    measuredLengthM: row.measuredLengthM,
    measuredWidthM: row.measuredWidthM,
    measuredAreaM2: row.measuredAreaM2,
    measuredBy: row.measuredBy,
    measuredOn: day(row.measuredOn),
    notes: row.notes,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function listDimensions(building: string): Promise<DimensionRecord[]> {
  const rows = await db.planDimension.findMany({ where: { building }, orderBy: { createdAt: 'asc' } });
  return rows.map((row) => ({
    id: row.id,
    ax: row.ax,
    ay: row.ay,
    bx: row.bx,
    by: row.by,
    tracedM: row.tracedM,
    measuredM: row.measuredM,
    note: row.note,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function recentChanges(building: string, take = 30): Promise<ChangeRecord[]> {
  const rows = await db.planChange.findMany({ where: { building }, orderBy: { at: 'desc' }, take });
  return rows.map((row) => ({ id: row.id, actor: row.actor, summary: row.summary, at: row.at.toISOString() }));
}
