import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { SignedOut } from '@/components/admin/SignedOut';
import { getIdentity } from '@/lib/access';
import { getBuilding } from '@/features/plans/buildings';
import { PlanLayers, wallCorners } from '@/features/plans/components/PlanLayers';
import { PlanWorkspace } from '@/features/plans/components/PlanWorkspace';
import { todayInOttawa } from '@/features/plans/form';
import { ensureSpaces, listDimensions, listSpaces, recentChanges } from '@/features/plans/queries';

/**
 * The Markaz floor plan: the Ahlul-Bayt Islamic School building, traced from
 * the 2000 Ottawa Hydro drawing. Everything it does lives in
 * src/features/plans; this file only reads and hands over. See that folder's
 * README to remove it.
 */

export const metadata: Metadata = { title: 'Markaz floor plan' };

export default async function MarkazPage() {
  const identity = await getIdentity();
  if (!identity) return <SignedOut />;

  const building = getBuilding('abis');
  if (!building) notFound();

  await ensureSpaces(building);
  const [spaces, dimensions, changes] = await Promise.all([
    listSpaces(building.key),
    listDimensions(building.key),
    recentChanges(building.key),
  ]);
  const { geometry } = building;

  return (
    <PlanWorkspace
      building={building.key}
      title={building.name}
      subtitle={`${building.address}. ${building.sheet}.`}
      source={building.source}
      extent={geometry.extent}
      northDeg={geometry.northDeg}
      grossM2={geometry.grossFirstM2}
      shapes={geometry.spaces.map(({ number, label, boundary }) => ({ number, label, boundary }))}
      spaces={spaces}
      dimensions={dimensions}
      changes={changes}
      corners={wallCorners(geometry)}
      email={identity.email}
      today={todayInOttawa()}
    >
      <PlanLayers geometry={geometry} />
    </PlanWorkspace>
  );
}
