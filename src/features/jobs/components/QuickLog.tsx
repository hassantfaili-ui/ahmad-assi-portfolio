'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { runAction } from '@/lib/action-result';

import { createJob } from '../actions';
import { EMPTY_JOB, validateJob, withStatus, type JobErrors } from '../form';

/** The usual ways an architecture application goes in. Free text is fine too. */
export const APPLIED_THROUGH = [
  'LinkedIn',
  'Indeed',
  'Job Bank',
  'OAA job board',
  'RAIC job board',
  'Archinect',
  'The firm’s website',
  'Email',
  'In person',
  'Referral',
];

/**
 * Logging an application in a few seconds.
 *
 * Most applications go in on LinkedIn or a firm's own site, and all Ahmad
 * needs afterwards is a record: what it was, where, and how. So this asks for
 * exactly that and saves it as applied, with a follow up a week out. The full
 * screen, with the posting matched and a letter drafted, is one link away for
 * the jobs worth that effort.
 */
export function QuickLog({ today }: { today: string }) {
  const router = useRouter();
  const { push } = useToast();
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [source, setSource] = useState('');
  const [appliedAt, setAppliedAt] = useState(today);
  const [url, setUrl] = useState('');
  const [errors, setErrors] = useState<JobErrors>({});
  const [saving, startSaving] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const job = withStatus({ ...EMPTY_JOB, title, company, source, url, appliedAt }, 'applied', today);
    const found = validateJob(job);
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    startSaving(async () => {
      const result = await runAction(() => createJob(job));
      if (!result.ok) {
        setErrors((result.errors as JobErrors) ?? {});
        push(result.message ?? 'That did not save.', 'error');
        return;
      }
      push(`Saved: ${title.trim()} at ${company.trim()}.`);
      setTitle('');
      setCompany('');
      setSource('');
      setUrl('');
      setAppliedAt(today);
      setErrors({});
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-lg border border-neutral-200 bg-white p-5" noValidate>
      <header>
        <h3 className="text-base font-semibold">Add a job you applied to</h3>
        <p className="mt-0.5 text-sm text-neutral-600">
          Write down what you applied for and where. It is saved as Applied, with a reminder to follow up in a week.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What did you apply for?" htmlFor="log-title" error={errors.title} required>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Architectural Designer"
            autoComplete="off"
          />
        </Field>
        <Field label="Where? (firm or organisation)" htmlFor="log-company" error={errors.company} required>
          <Input value={company} onChange={(e) => setCompany(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="How did you apply?" htmlFor="log-source" hint="Pick one or type your own." error={errors.source}>
          <Input value={source} onChange={(e) => setSource(e.target.value)} list="applied-through" autoComplete="off" />
        </Field>
        <Field label="When?" htmlFor="log-applied" error={errors.appliedAt}>
          <Input type="date" value={appliedAt} max={today} onChange={(e) => setAppliedAt(e.target.value)} />
        </Field>
        <Field label="Link to the posting (optional)" htmlFor="log-url" error={errors.url} className="sm:col-span-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" autoComplete="off" />
        </Field>
      </div>
      <datalist id="applied-through">
        {APPLIED_THROUGH.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save to my applications'}
        </Button>
        <Link href="/admin/jobs/new" className="text-sm text-neutral-600 underline underline-offset-4 hover:text-neutral-900">
          Not applied yet? Paste the posting to get a cover letter drafted
        </Link>
      </div>
    </form>
  );
}
