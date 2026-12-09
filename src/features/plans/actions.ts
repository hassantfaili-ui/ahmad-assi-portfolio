'use server';

import { revalidatePath } from 'next/cache';

import { getIdentity } from '@/lib/access';
import type { SaveResult } from '@/lib/action-result';
import { db } from '@/lib/db';

import { getBuilding } from './buildings';
import {
  distance,
  parseMetres,
  round,
  validateDimension,
  validateSpace,
  type DimensionInput,
  type SpaceInput,
} from './form';

/**
 * Every write the floor plan workspace performs.
 *
 * Each checks the identity itself, against the plans Access application rather
 * than the admin one: a server action is reachable by its own endpoint whatever
 * page rendered it, so the page's guard is not enough. plans.test.ts fails if
 * an exported action here stops doing so.
 *
 * Every change is written to PlanChange with the signed in email, so a
 * committee can see who changed a room and when.
 */

const DENIED = { ok: false, message: 'You are not signed in.' } as const;
const UNKNOWN = { ok: false, message: 'That plan does not exist.' } as const;

function metresOrNull(text: string): number | null {
  const value = parseMetres(text);
  return value === null || Number.isNaN(value) ? null : round(value, 3);
}

function dayOrNull(text: string): Date | null {
  return text ? new Date(`${text}T12:00:00Z`) : null;
}

async function log(building: string, actor: string, summary: string) {
  await db.planChange.create({ data: { building, actor, summary: summary.slice(0, 500) } });
}

/**
 * Save what is known about one room.
 *
 * `expectedUpdatedAt` is the version the form was opened on. If somebody else
 * saved the room since, nothing is written and the person is told, rather than
 * quietly overwriting a colleague's measurements with an older copy.
 */
export async function saveSpace(
  buildingKey: string,
  number: string,
  input: SpaceInput,
  expectedUpdatedAt: string,
): Promise<SaveResult<{ updatedAt: string }>> {
  const identity = await getIdentity('plans');
  if (!identity) return DENIED;
  if (!getBuilding(buildingKey)) return UNKNOWN;

  const errors = validateSpace(input);
  if (Object.keys(errors).length) return { ok: false, errors, message: 'A few things need fixing first.' };

  const data = {
    name: input.name.trim(),
    use: input.use.trim(),
    measuredLengthM: metresOrNull(input.measuredLength),
    measuredWidthM: metresOrNull(input.measuredWidth),
    measuredAreaM2: metresOrNull(input.measuredArea),
    measuredBy: input.measuredBy.trim(),
    measuredOn: dayOrNull(input.measuredOn),
    notes: input.notes,
    updatedBy: identity.email,
  };

  const expected = new Date(expectedUpdatedAt);
  if (Number.isNaN(expected.getTime())) return { ok: false, message: 'Reload the page and try again.' };

  const { count } = await db.planSpace.updateMany({
    where: { building: buildingKey, number, updatedAt: expected },
    data,
  });
  if (!count) {
    const current = await db.planSpace.findUnique({
      where: { building_number: { building: buildingKey, number } },
      select: { updatedBy: true },
    });
    return {
      ok: false,
      message: current
        ? `${current.updatedBy || 'Someone'} changed room ${number} while you were editing. ` +
          'Copy anything you typed, then reload to see their version.'
        : `Room ${number} is not on this plan.`,
    };
  }

  const row = await db.planSpace.findUniqueOrThrow({
    where: { building_number: { building: buildingKey, number } },
    select: { updatedAt: true },
  });
  const parts = [data.name && `named "${data.name}"`, data.use && `use ${data.use}`].filter(Boolean);
  await log(buildingKey, identity.email, `Updated room ${number}${parts.length ? `: ${parts.join(', ')}` : ''}.`);
  revalidatePath(`/plans/${buildingKey}`);
  return { ok: true, data: { updatedAt: row.updatedAt.toISOString() } };
}

/** Record a distance taped on site between two points picked on the plan. */
export async function addDimension(
  buildingKey: string,
  input: DimensionInput,
): Promise<SaveResult<{ id: string }>> {
  const identity = await getIdentity('plans');
  if (!identity) return DENIED;
  if (!getBuilding(buildingKey)) return UNKNOWN;

  const errors = validateDimension(input);
  if (Object.keys(errors).length) return { ok: false, errors, message: errors.points ?? 'A few things need fixing first.' };

  const tracedM = distance(input.ax, input.ay, input.bx, input.by);
  const row = await db.planDimension.create({
    data: {
      building: buildingKey,
      ax: round(input.ax, 3),
      ay: round(input.ay, 3),
      bx: round(input.bx, 3),
      by: round(input.by, 3),
      tracedM,
      measuredM: metresOrNull(input.measured),
      note: input.note,
      createdBy: identity.email,
      updatedBy: identity.email,
    },
    select: { id: true, measuredM: true },
  });
  await log(
    buildingKey,
    identity.email,
    `Added a dimension: ${tracedM.toFixed(2)} m on the plan` +
      (row.measuredM !== null ? `, ${row.measuredM.toFixed(2)} m measured.` : ', not measured yet.'),
  );
  revalidatePath(`/plans/${buildingKey}`);
  return { ok: true, data: { id: row.id } };
}

/** Change the taped length or note of a dimension. The two points stay put. */
export async function saveDimension(
  buildingKey: string,
  id: string,
  measured: string,
  note: string,
): Promise<SaveResult> {
  const identity = await getIdentity('plans');
  if (!identity) return DENIED;
  if (!getBuilding(buildingKey)) return UNKNOWN;

  const current = await db.planDimension.findFirst({ where: { id, building: buildingKey } });
  if (!current) return { ok: false, message: 'This dimension was deleted, perhaps by someone else.' };

  const errors = validateDimension({ ax: current.ax, ay: current.ay, bx: current.bx, by: current.by, measured, note });
  if (Object.keys(errors).length) return { ok: false, errors, message: 'A few things need fixing first.' };

  const measuredM = metresOrNull(measured);
  await db.planDimension.update({ where: { id }, data: { measuredM, note, updatedBy: identity.email } });
  await log(
    buildingKey,
    identity.email,
    `Changed a dimension (${current.tracedM.toFixed(2)} m on the plan) to ` +
      (measuredM !== null ? `${measuredM.toFixed(2)} m measured.` : 'not measured.'),
  );
  revalidatePath(`/plans/${buildingKey}`);
  return { ok: true };
}

export async function deleteDimension(buildingKey: string, id: string): Promise<SaveResult> {
  const identity = await getIdentity('plans');
  if (!identity) return DENIED;
  if (!getBuilding(buildingKey)) return UNKNOWN;

  const current = await db.planDimension.findFirst({ where: { id, building: buildingKey } });
  if (!current) return { ok: true };
  await db.planDimension.delete({ where: { id } });
  await log(buildingKey, identity.email, `Deleted a dimension (${current.tracedM.toFixed(2)} m on the plan).`);
  revalidatePath(`/plans/${buildingKey}`);
  return { ok: true };
}
