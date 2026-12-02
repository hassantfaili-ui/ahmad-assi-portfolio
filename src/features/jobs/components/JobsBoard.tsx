'use client';

import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { ExternalLink, Plus } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { runAction } from '@/lib/action-result';
import { cn } from '@/lib/utils';

import { setJobStatus } from '../actions';
import { STATUSES, followUpDue, statusLabel, type JobStatus } from '../form';
import { ROLE_SUGGESTIONS, SEARCH_LINKS } from '../search-links';

export interface JobRow {
  id: string;
  title: string;
  company: string;
  status: JobStatus;
  deadline: string;
  appliedAt: string;
  followUpOn: string;
  updatedAt: string;
}

type Filter = 'all' | 'due' | JobStatus;

function shortDay(day: string): string {
  if (!day) return '';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * The list of jobs, and the searches that find new ones.
 *
 * Two halves on purpose. Finding is a set of tabs Ahmad opens on the boards
 * themselves; tracking is everything he has decided is worth a look. A job
 * moves along by its stage, which changes right here without opening it.
 */
export function JobsBoard({ jobs, today }: { jobs: JobRow[]; today: string }) {
  const [role, setRole] = useState(ROLE_SUGGESTIONS[0]);
  const [filter, setFilter] = useState<Filter>('all');
  const [rows, setRows] = useState(jobs);
  /* The action revalidates this page, which hands down fresh rows carrying the
     applied date the server stamped. Adopt them when they arrive. */
  const [fromServer, setFromServer] = useState(jobs);
  if (jobs !== fromServer) {
    setFromServer(jobs);
    setRows(jobs);
  }
  const [pending, startTransition] = useTransition();
  const { push } = useToast();

  const due = rows.filter((job) => followUpDue(job, today));
  const counts = useMemo(() => {
    const result: Record<string, number> = { all: rows.length, due: due.length };
    for (const job of rows) result[job.status] = (result[job.status] ?? 0) + 1;
    return result;
  }, [rows, due.length]);

  const shown = rows.filter((job) =>
    filter === 'all' ? true : filter === 'due' ? followUpDue(job, today) : job.status === filter,
  );

  function changeStatus(id: string, status: JobStatus) {
    const before = rows;
    setRows((current) => current.map((job) => (job.id === id ? { ...job, status } : job)));
    startTransition(async () => {
      const result = await runAction(() => setJobStatus(id, status));
      if (!result.ok) {
        setRows(before);
        push(result.message ?? 'That did not save.', 'error');
      } else {
        push(`Moved to ${statusLabel(status)}.`);
      }
    });
  }

  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' },
    ...STATUSES.map((status) => ({ value: status.value as Filter, label: status.label })),
    ...(due.length ? [{ value: 'due' as Filter, label: 'Follow up due' }] : []),
  ];

  return (
    <div className="grid gap-10">
      <section aria-labelledby="find" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 id="find" className="text-lg font-semibold">
          Find jobs in Ottawa
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">
          Each link opens that board already searched for the role below. When one looks right, copy
          its posting and add it here: the screen matches it against your resume and drafts the
          letter.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label htmlFor="role" className="text-sm font-medium">
            Searching for
          </label>
          <Input
            id="role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className="w-64"
          />
          {ROLE_SUGGESTIONS.filter((suggestion) => suggestion !== role).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setRole(suggestion)}
              className="rounded-full border border-neutral-300 px-3 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
            >
              {suggestion}
            </button>
          ))}
        </div>

        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SEARCH_LINKS.map((link) => (
            <li key={link.name}>
              <a
                href={link.href(role.trim() || ROLE_SUGGESTIONS[0])}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex h-full flex-col rounded-md border border-neutral-200 p-3 hover:border-neutral-400 hover:bg-neutral-50"
              >
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {link.name}
                  <ExternalLink className="h-3.5 w-3.5 text-neutral-400 group-hover:text-neutral-700" aria-hidden />
                </span>
                <span className="mt-1 text-xs text-neutral-600">{link.note}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="applications" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="applications" className="text-lg font-semibold">
              Your applications
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              Only you see this. Nothing here appears on the website.
            </p>
          </div>
          <Button asChild>
            <Link href="/admin/jobs/new">
              <Plus className="h-4 w-4" aria-hidden />
              Add a job
            </Link>
          </Button>
        </div>

        {due.length > 0 && (
          <p role="status" className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {due.length === 1 ? 'One application is' : `${due.length} applications are`} due a follow up:{' '}
            {due.map((job, index) => (
              <span key={job.id}>
                {index > 0 && ', '}
                <Link href={`/admin/jobs/${job.id}`} className="font-medium underline underline-offset-2">
                  {job.company}
                </Link>
              </span>
            ))}
            . A short, polite email asking where things stand is normal a week after applying.
          </p>
        )}

        <div role="tablist" aria-label="Filter by stage" className="flex flex-wrap gap-1">
          {filters.map((item) => (
            <button
              key={item.value}
              role="tab"
              type="button"
              aria-selected={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm',
                filter === item.value ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100',
              )}
            >
              {item.label} <span className="opacity-60">{counts[item.value] ?? 0}</span>
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-600">
            No jobs yet. Open a board above, find a posting worth applying to, and press Add a job.
          </div>
        ) : shown.length === 0 ? (
          <p className="text-sm text-neutral-600">Nothing at this stage.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Job</th>
                  <th className="px-4 py-2 font-medium">Stage</th>
                  <th className="hidden px-4 py-2 font-medium sm:table-cell">Deadline</th>
                  <th className="hidden px-4 py-2 font-medium sm:table-cell">Applied</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((job) => (
                  <tr key={job.id} className="border-b border-neutral-100 last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/admin/jobs/${job.id}`} className="font-medium hover:underline">
                        {job.title}
                      </Link>
                      <div className="text-neutral-600">{job.company}</div>
                      {followUpDue(job, today) && (
                        <Badge variant="warning" className="mt-1">
                          Follow up due
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <label className="sr-only" htmlFor={`stage-${job.id}`}>
                        Stage for {job.title}
                      </label>
                      <select
                        id={`stage-${job.id}`}
                        value={job.status}
                        disabled={pending}
                        onChange={(event) => changeStatus(job.id, event.target.value as JobStatus)}
                        className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm"
                      >
                        {STATUSES.map((status) => (
                          <option key={status.value} value={status.value}>
                            {status.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td
                      className={cn(
                        'hidden px-4 py-3 sm:table-cell',
                        job.status === 'saved' && job.deadline && job.deadline < today && 'text-red-700',
                      )}
                    >
                      {shortDay(job.deadline)}
                    </td>
                    <td className="hidden px-4 py-3 sm:table-cell">{shortDay(job.appliedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
