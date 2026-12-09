import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { getBuilding } from '@/features/plans/buildings';
import { PlanLayers, wallCorners } from '@/features/plans/components/PlanLayers';
import { PlanWorkspace } from '@/features/plans/components/PlanWorkspace';
import { PlansSignedOut } from '@/features/plans/components/PlansSignedOut';
import { todayInOttawa } from '@/features/plans/form';
import { ensureSpaces, listDimensions, listSpaces, recentChanges } from '@/features/plans/queries';
import { getIdentity } from '@/lib/access';

/**
 * One building's plan. Everything it does lives in src/features/plans; this
 * file only reads and hands over. See that folder's README to remove it.
 */

export async function generateMetadata({ params }: { params: Promise<{ building: string }> }): Promise<Metadata> {
  const building = getBuilding((await params).building);
  return { title: building ? building.name : 'Not found' };
}

export default async function BuildingPlanPage({ params }: { params: Promise<{ building: string }> }) {
  const identity = await getIdentity('plans');
  if (!identity) return <PlansSignedOut />;

  const building = getBuilding((await params).building);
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
