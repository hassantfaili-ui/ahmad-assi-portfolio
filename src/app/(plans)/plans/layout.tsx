import Link from 'next/link';

import { PlansSignedOut } from '@/features/plans/components/PlansSignedOut';
import { ToastProvider } from '@/components/ui/toast';
import { getIdentity } from '@/lib/access';

/**
 * The gate on the floor plan workspace, checked against the plans Access
 * application. Like the editing area's, this is defence in depth: Cloudflare
 * Access refuses the request at the edge, and this makes a missing or
 * misconfigured policy fail closed. Every page below checks again, since an RSC
 * request for a segment can render without this layout.
 */

export const dynamic = 'force-dynamic';

export default async function PlansLayout({ children }: { children: React.ReactNode }) {
  const identity = await getIdentity('plans');
  if (!identity) return <PlansSignedOut />;

  return (
    <ToastProvider>
      <div className="min-h-screen bg-neutral-50 text-neutral-900">
        <header className="border-b border-neutral-200 bg-white">
          <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-3 px-6 py-3">
            <Link href="/plans" className="font-semibold tracking-tight">
              Floor plans
            </Link>
            <span className="text-sm text-neutral-600">Signed in as {identity.email}</span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] px-6 py-6">{children}</main>
      </div>
    </ToastProvider>
  );
}
