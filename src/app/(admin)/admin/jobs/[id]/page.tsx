import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { SignedOut } from '@/components/admin/SignedOut';
import { getIdentity } from '@/lib/access';
import { isAiConfigured } from '@/features/jobs/ai';
import { JobWorkspace } from '@/features/jobs/components/JobWorkspace';
import { pickInput, todayInOttawa } from '@/features/jobs/form';
import { getApplicant, getJob } from '@/features/jobs/queries';

export const metadata: Metadata = { title: 'Job' };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getIdentity())) return <SignedOut />;

  const { id } = await params;
  const [job, applicant] = await Promise.all([getJob(id), getApplicant()]);
  if (!job) notFound();

  /* Keyed by the last save, so a refresh after saving starts the form from
     what the database now holds rather than keeping a stale copy. */
  return (
    <JobWorkspace
      key={job.updatedAt}
      id={id}
      initial={pickInput(job)}
      applicant={applicant}
      aiAvailable={isAiConfigured()}
      today={todayInOttawa()}
    />
  );
}
