import type { Metadata } from 'next';

import { SignedOut } from '@/components/admin/SignedOut';
import { getIdentity } from '@/lib/access';
import { JobsBoard } from '@/features/jobs/components/JobsBoard';
import { FoundJobs } from '@/features/jobs/components/FoundJobs';
import { isAdzunaConfigured } from '@/features/jobs/feeds';
import { isTracked, todayInOttawa } from '@/features/jobs/form';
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

  const all = await listJobs();
  const today = todayInOttawa();
  /* Applications are what he has acted on; found listings wait above them,
     newest posting first, and the ones he waved away are not shown at all. */
  const found = all
    .filter((job) => job.status === 'found')
    .sort((a, b) => (b.postedAt || b.createdAt).localeCompare(a.postedAt || a.createdAt));
  const jobs = all.flatMap((job) => (isTracked(job.status) ? [{ ...job, status: job.status }] : []));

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
        today={today}
        inbox={
          <FoundJobs
            today={today}
            adzunaEnabled={isAdzunaConfigured()}
            listings={found.map(({ id, title, company, location, source, url, postedAt, posting }) => ({
              id,
              title,
              company,
              location,
              source,
              url,
              postedAt,
              summary: posting.slice(0, 300),
            }))}
          />
        }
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
