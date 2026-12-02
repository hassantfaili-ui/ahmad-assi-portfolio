import type { Metadata } from 'next';

import { SignedOut } from '@/components/admin/SignedOut';
import { getIdentity } from '@/lib/access';
import { JobsBoard } from '@/features/jobs/components/JobsBoard';
import { todayInOttawa } from '@/features/jobs/form';
import { listJobs } from '@/features/jobs/queries';

/**
 * The Job hunt screen. Everything it does lives in src/features/jobs; this
 * file only reads and hands over. See that folder's README to remove it.
 */

export const metadata: Metadata = { title: 'Job hunt' };

export default async function JobsPage() {
  /* Guarded here as well as in the layout, like every admin page: an RSC
     request for this segment can render without re-running the layout. */
  if (!(await getIdentity())) return <SignedOut />;

  const jobs = await listJobs();

  return (
    <div className="grid gap-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Job hunt</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">
          Find architecture jobs in Ottawa, and apply with your resume and portfolio from this site.
          Each job you add is matched against your resume, gets a drafted cover letter and email, and
          is tracked until you hear back.
        </p>
      </header>
      <JobsBoard
        today={todayInOttawa()}
        jobs={jobs.map(({ id, title, company, source, status, deadline, appliedAt, followUpOn, updatedAt }) => ({
          id,
          title,
          company,
          source,
          status,
          deadline,
          appliedAt,
          followUpOn,
          updatedAt,
        }))}
      />
    </div>
  );
}
