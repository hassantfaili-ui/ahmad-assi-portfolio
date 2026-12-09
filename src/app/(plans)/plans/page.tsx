import type { Metadata } from 'next';
import Link from 'next/link';

import { BUILDINGS } from '@/features/plans/buildings';
import { PlansSignedOut } from '@/features/plans/components/PlansSignedOut';
import { getIdentity } from '@/lib/access';

export const metadata: Metadata = { title: 'Floor plans' };

export default async function PlansIndex() {
  if (!(await getIdentity('plans'))) return <PlansSignedOut />;

  return (
    <div className="grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Floor plans</h1>
      <ul className="grid gap-3">
        {BUILDINGS.map((building) => (
          <li key={building.key}>
            <Link
              href={`/plans/${building.key}`}
              className="block rounded-lg border border-neutral-200 bg-white p-4 hover:border-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
            >
              <span className="font-semibold">{building.name}</span>
              <span className="mt-0.5 block text-sm text-neutral-600">
                {building.address}. {building.sheet}.
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
