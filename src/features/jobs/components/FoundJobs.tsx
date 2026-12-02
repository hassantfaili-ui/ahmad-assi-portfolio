'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { runAction } from '@/lib/action-result';

import { refreshListings, setJobStatus } from '../actions';
import type { JobStatus } from '../form';

export interface FoundListing {
  id: string;
  title: string;
  company: string;
  location: string;
  source: string;
  url: string;
  postedAt: string;
  summary: string;
}

interface Acted {
  id: string;
  title: string;
  company: string;
  status: JobStatus;
}

const LAST_CHECK = 'jobs:lastChecked';
const RECHECK_AFTER = 12 * 60 * 60 * 1000;

function readLastCheck(): number {
  try {
    return Number(localStorage.getItem(LAST_CHECK)) || 0;
  } catch {
    return 0;
  }
}

function writeLastCheck(time: number) {
  try {
    localStorage.setItem(LAST_CHECK, String(time));
  } catch {
    /* Private windows refuse storage. The check still ran. */
  }
}

function postedAgo(day: string, today: string): string {
  if (!day) return '';
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000);
  if (days <= 0) return 'posted today';
  if (days === 1) return 'posted yesterday';
  return `posted ${days} days ago`;
}

const DONE_LABEL: Partial<Record<JobStatus, string>> = {
  applied: 'Marked as applied',
  saved: 'Saved for later in your applications',
  dismissed: 'Hidden',
};

/**
 * Jobs the feed pulled in, waiting for a decision.
 *
 * Apply opens the posting and marks the job applied in the same press, which
 * is what Ahmad asked for: the record keeps itself. The site cannot see
 * whether he finished the form on the other side, so the press can be undone
 * for as long as the page is open.
 */
export function FoundJobs({
  listings,
  today,
  adzunaEnabled,
}: {
  listings: FoundListing[];
  today: string;
  adzunaEnabled: boolean;
}) {
  const router = useRouter();
  const { push } = useToast();
  const [checking, startChecking] = useTransition();
  const [, startActing] = useTransition();
  const [acted, setActed] = useState<Acted[]>([]);
  const [lastCheck, setLastCheck] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  const autoChecked = useRef(false);

  const check = useCallback(
    (quiet: boolean) => {
      startChecking(async () => {
        const result = await runAction(() => refreshListings());
        if (!result.ok || !result.data) {
          if (!quiet) push(result.message ?? 'The check did not finish.', 'error');
          return;
        }
        const now = Date.now();
        writeLastCheck(now);
        setLastCheck(now);
        setProblems(result.data.sources.flatMap((source) => (source.error ? [source.error] : [])));
        const { added } = result.data;
        if (added || !quiet) {
          push(added === 0 ? 'Nothing new since the last check.' : added === 1 ? 'One new job found.' : `${added} new jobs found.`, added ? 'success' : 'info');
        }
        router.refresh();
      });
    },
    [push, router],
  );

  /* Check by itself when the screen opens, at most twice a day. */
  useEffect(() => {
    if (autoChecked.current) return;
    autoChecked.current = true;
    const last = readLastCheck();
    setLastCheck(last);
    if (Date.now() - last > RECHECK_AFTER) check(true);
  }, [check]);

  function act(listing: FoundListing, status: JobStatus) {
    setActed((current) => [{ id: listing.id, title: listing.title, company: listing.company, status }, ...current]);
    startActing(async () => {
      const result = await runAction(() => setJobStatus(listing.id, status));
      if (!result.ok) {
        setActed((current) => current.filter((item) => item.id !== listing.id));
        push(result.message ?? 'That did not save.', 'error');
        return;
      }
      router.refresh();
    });
  }

  function undo(item: Acted) {
    startActing(async () => {
      const result = await runAction(() => setJobStatus(item.id, 'found'));
      if (!result.ok) {
        push(result.message ?? 'That did not undo.', 'error');
        return;
      }
      setActed((current) => current.filter((entry) => entry.id !== item.id));
      router.refresh();
    });
  }

  const actedIds = new Set(acted.map((item) => item.id));
  const shown = listings.filter((listing) => !actedIds.has(listing.id));

  return (
    <section aria-labelledby="found" className="grid gap-4 rounded-lg border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="found" className="text-lg font-semibold">
            New jobs found {shown.length > 0 && <span className="text-neutral-500">({shown.length})</span>}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-neutral-600">
            Architecture jobs around Ottawa, pulled in from{' '}
            {adzunaEnabled ? 'Job Bank and Adzuna, which gathers boards and firm websites across Canada' : 'Job Bank'}.
            Press Apply to open the posting: it is marked as applied at the same time.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {lastCheck > 0 && (
            <span className="text-xs text-neutral-500">
              Checked{' '}
              {new Date(lastCheck).toLocaleString('en-CA', {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={() => check(false)} disabled={checking}>
            <RefreshCw className={checking ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden />
            {checking ? 'Checking…' : 'Check for new jobs'}
          </Button>
        </div>
      </div>

      {!adzunaEnabled && (
        <p className="rounded-md bg-neutral-50 px-4 py-3 text-sm text-neutral-700">
          Only Job Bank is connected, and it carries few architecture jobs. A free Adzuna key adds postings from boards
          and firm websites across Canada. Instructions are in the Job hunt README.
        </p>
      )}

      {problems.map((problem) => (
        <p key={problem} role="alert" className="text-sm text-amber-800">
          {problem}
        </p>
      ))}

      {acted.length > 0 && (
        <ul className="grid gap-1">
          {acted.map((item) => (
            <li key={item.id} role="status" className="flex flex-wrap items-center gap-2 text-sm text-neutral-700">
              <span>
                {DONE_LABEL[item.status]}: <span className="font-medium">{item.title}</span>, {item.company}.
              </span>
              <button type="button" onClick={() => undo(item)} className="font-medium underline underline-offset-2">
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}

      {shown.length === 0 ? (
        <p className="text-sm text-neutral-600">
          {checking ? 'Looking…' : 'Nothing new right now. The search links above reach the boards that cannot be pulled in.'}
        </p>
      ) : (
        <ul className="grid gap-3">
          {shown.map((listing) => (
            <li key={listing.id} className="grid gap-2 rounded-md border border-neutral-200 p-4">
              <div>
                <a
                  href={listing.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                >
                  {listing.title}
                  <ExternalLink className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                </a>
                <div className="text-sm text-neutral-600">
                  {[listing.company, listing.location, postedAgo(listing.postedAt, today), `via ${listing.source}`]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              {listing.summary && <p className="line-clamp-2 text-sm text-neutral-600">{listing.summary}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm">
                  <a href={listing.url} target="_blank" rel="noopener noreferrer" onClick={() => act(listing, 'applied')}>
                    Apply
                  </a>
                </Button>
                <Button variant="outline" size="sm" onClick={() => act(listing, 'saved')}>
                  Save for later
                </Button>
                <Button variant="ghost" size="sm" onClick={() => act(listing, 'dismissed')}>
                  Not for me
                </Button>
                <Link
                  href={`/admin/jobs/${listing.id}`}
                  className="ml-auto text-xs text-neutral-600 underline underline-offset-2 hover:text-neutral-900"
                >
                  Draft a cover letter first
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
