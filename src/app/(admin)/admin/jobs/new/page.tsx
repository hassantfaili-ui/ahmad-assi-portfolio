import type { Metadata } from 'next';

import { SignedOut } from '@/components/admin/SignedOut';
import { getIdentity } from '@/lib/access';
import { isAiConfigured } from '@/features/jobs/ai';
import { JobWorkspace } from '@/features/jobs/components/JobWorkspace';
import { todayInOttawa } from '@/features/jobs/form';
import { getApplicant } from '@/features/jobs/queries';

export const metadata: Metadata = { title: 'Add a job' };

export default async function NewJobPage() {
  if (!(await getIdentity())) return <SignedOut />;

  return (
    <JobWorkspace
      id={null}
      initial={null}
      applicant={await getApplicant()}
      aiAvailable={isAiConfigured()}
      today={todayInOttawa()}
    />
  );
}
