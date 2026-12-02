'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { ArrowLeft, Copy, Download, ExternalLink, Mail, Printer, Sparkles, Trash2, Wand2 } from 'lucide-react';

import { useRegisterUnsaved } from '@/components/admin/UnsavedWork';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { runAction } from '@/lib/action-result';

import { createJob, deleteJob, draftJobWithAi, saveJob } from '../actions';
import {
  EMPTY_JOB,
  STATUSES,
  followUpDue,
  isTracked,
  statusLabel,
  validateJob,
  withStatus,
  type JobErrors,
  type JobInput,
  type JobStatus,
} from '../form';
import { draftCoverLetter, draftEmail, mailtoHref, type LetterInput } from '../letter';
import { analysePosting } from '../match';
import type { Applicant } from '../queries';
import { APPLIED_THROUGH } from './QuickLog';

interface Props {
  id: string | null;
  initial: JobInput | null;
  applicant: Applicant;
  aiAvailable: boolean;
  today: string;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 rounded-lg border border-neutral-200 bg-white p-5">
      <header>
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-neutral-600">{hint}</p>}
      </header>
      {children}
    </section>
  );
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * One job, from posting to sent application.
 *
 * Read top to bottom it is the order of applying: what the job is, what it
 * asks for set against what Ahmad has, which projects to put forward, the
 * letter, the email, and where things stand. Everything is drafted here and
 * nothing is sent from here: the email opens in his own mail program, where
 * he attaches the files and presses send himself.
 */
export function JobWorkspace({ id, initial, applicant, aiAvailable, today }: Props) {
  const router = useRouter();
  const { push } = useToast();
  const [job, setJob] = useState<JobInput>(initial ?? EMPTY_JOB);
  const [saved, setSaved] = useState<JobInput>(initial ?? EMPTY_JOB);
  const [errors, setErrors] = useState<JobErrors>({});
  const [saving, startSaving] = useTransition();
  const [drafting, startDrafting] = useTransition();
  const [confirm, setConfirm] = useState<null | 'delete' | 'plain' | 'ai'>(null);

  const dirty = JSON.stringify(job) !== JSON.stringify(saved);
  useRegisterUnsaved(`job:${id ?? 'new'}`, dirty);

  const analysis = useMemo(
    () => (job.posting.trim() ? analysePosting(job.posting, applicant.candidate) : null),
    [job.posting, applicant.candidate],
  );

  const projectsBySlug = useMemo(
    () => new Map(applicant.candidate.projects.map((project) => [project.slug, project])),
    [applicant.candidate.projects],
  );
  const ranked = analysis?.projects ?? applicant.candidate.projects.map((project) => ({ project, score: 0, reasons: [] }));
  const suggested = ranked.filter((match) => match.score > 0).slice(0, 3).map((match) => match.project.slug);

  function set<K extends keyof JobInput>(field: K, value: JobInput[K]) {
    setJob((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function toggleHighlight(slug: string) {
    set('highlights', job.highlights.includes(slug) ? job.highlights.filter((s) => s !== slug) : [...job.highlights, slug]);
  }

  function letterInput(): LetterInput {
    const highlights = job.highlights.length ? job.highlights : suggested;
    return {
      profile: applicant.profile,
      job: { title: job.title, company: job.company, location: job.location, contactName: job.contactName },
      latestRole: applicant.latestRole,
      matched: analysis?.matched ?? [],
      projects: highlights.map((slug) => projectsBySlug.get(slug)).filter((p) => p !== undefined),
      links: applicant.links,
    };
  }

  function plainDraft() {
    const input = letterInput();
    const email = draftEmail(input);
    setJob((current) => ({
      ...current,
      highlights: current.highlights.length ? current.highlights : suggested,
      coverLetter: draftCoverLetter(input),
      emailSubject: email.subject,
      emailBody: email.body,
    }));
    push('Drafted from your resume. Read it through and make it yours.', 'info');
  }

  function aiDraft() {
    startDrafting(async () => {
      const result = await runAction(() => draftJobWithAi(job));
      if (!result.ok || !result.data) {
        push(result.message ?? 'The draft did not come back.', 'error');
        return;
      }
      const draft = result.data;
      setJob((current) => ({
        ...current,
        coverLetter: draft.coverLetter,
        emailSubject: draft.emailSubject,
        emailBody: draft.emailBody,
        highlights: draft.highlights.length ? draft.highlights : current.highlights,
      }));
      push('Claude tailored a draft. Check every claim before sending.', 'info');
    });
  }

  function askThenDraft(kind: 'plain' | 'ai') {
    if (job.coverLetter.trim() || job.emailBody.trim()) setConfirm(kind);
    else if (kind === 'plain') plainDraft();
    else aiDraft();
  }

  function save(next: JobInput = job) {
    const found = validateJob(next);
    if (Object.keys(found).length) {
      setErrors(found);
      push('A few things need fixing first.', 'error');
      return;
    }
    startSaving(async () => {
      if (id) {
        const result = await runAction(() => saveJob(id, next));
        if (!result.ok) {
          setErrors((result.errors as JobErrors) ?? {});
          push(result.message ?? 'That did not save.', 'error');
          return;
        }
        setSaved(next);
        push('Saved.');
        router.refresh();
      } else {
        const result = await runAction(() => createJob(next));
        if (!result.ok || !result.data) {
          setErrors((result.errors as JobErrors) ?? {});
          push(result.message ?? 'That did not save.', 'error');
          return;
        }
        setSaved(next);
        push('Added to your applications.');
        router.replace(`/admin/jobs/${result.data.id}`);
      }
    });
  }

  function markStatus(status: JobStatus) {
    const next = withStatus(job, status, today);
    setJob(next);
    save(next);
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      push(`${what} copied.`, 'info');
    } catch {
      push('The browser would not copy. Select the text and copy it by hand.', 'error');
    }
  }

  function printLetter() {
    const win = window.open('', '_blank');
    if (!win) {
      push('The browser blocked the print window. Allow pop ups for this site.', 'error');
      return;
    }
    win.document.write(
      `<!doctype html><html lang="en-CA"><head><meta charset="utf-8"><title>Cover letter, ${escapeHtml(job.company)}</title>` +
        '<style>@page{margin:2.2cm}body{font:11pt/1.5 Georgia,serif;color:#111;max-width:17cm;margin:0 auto}' +
        'pre{white-space:pre-wrap;font:inherit;margin:0}</style></head>' +
        `<body><pre>${escapeHtml(job.coverLetter)}</pre></body></html>`,
    );
    win.document.close();
    win.focus();
    win.print();
  }

  const missingEmail = !job.contactEmail.trim();

  return (
    <div className="grid gap-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/jobs" className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900">
          <ArrowLeft className="h-4 w-4" aria-hidden /> All applications
        </Link>
        {followUpDue(job, today) && <Badge variant="warning">Follow up due</Badge>}
      </div>

      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          {id ? job.title || 'Untitled job' : 'Add a job'}
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          {id
            ? job.company
            : 'Paste the posting and the details. The screen reads it against your resume as you go.'}
        </p>
      </header>

      <Section title="The job">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job title" htmlFor="title" error={errors.title} required>
            <Input value={job.title} onChange={(e) => set('title', e.target.value)} placeholder="Architectural Designer" />
          </Field>
          <Field label="Firm or organisation" htmlFor="company" error={errors.company} required>
            <Input value={job.company} onChange={(e) => set('company', e.target.value)} />
          </Field>
          <Field label="Location" htmlFor="location" error={errors.location}>
            <Input value={job.location} onChange={(e) => set('location', e.target.value)} />
          </Field>
          <Field label="Link to the posting" htmlFor="url" error={errors.url}>
            <div className="flex gap-2">
              <Input
                id="url"
                value={job.url}
                onChange={(e) => set('url', e.target.value)}
                placeholder="https://"
                aria-invalid={errors.url ? true : undefined}
              />
              {/^https?:\/\//.test(job.url) && (
                <Button asChild variant="outline" size="icon">
                  <a href={job.url} target="_blank" rel="noopener noreferrer" aria-label="Open the posting">
                    <ExternalLink className="h-4 w-4" aria-hidden />
                  </a>
                </Button>
              )}
            </div>
          </Field>
          <Field label="Contact name" htmlFor="contactName" hint="Who to address the letter to, if the posting names someone.">
            <Input value={job.contactName} onChange={(e) => set('contactName', e.target.value)} />
          </Field>
          <Field label="Contact email" htmlFor="contactEmail" error={errors.contactEmail} hint="Where applications go, if by email.">
            <Input type="email" value={job.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} />
          </Field>
          <Field label="Found on, or applied through" htmlFor="source">
            <Input
              value={job.source}
              onChange={(e) => set('source', e.target.value)}
              placeholder="LinkedIn, OAA, the firm's website"
              list="applied-through-full"
            />
          </Field>
          <Field label="Apply by" htmlFor="deadline" error={errors.deadline}>
            <Input type="date" value={job.deadline} onChange={(e) => set('deadline', e.target.value)} />
          </Field>
        </div>
      </Section>

      <datalist id="applied-through-full">
        {APPLIED_THROUGH.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>

      <Section
        title="The posting"
        hint="Paste the whole job description. It is only read here, to match it against your resume and projects."
      >
        <Field label="Job description" htmlFor="posting" error={errors.posting}>
          <Textarea rows={10} value={job.posting} onChange={(e) => set('posting', e.target.value)} />
        </Field>

        {analysis && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">Asked for, and on your resume</h3>
              {analysis.matched.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {analysis.matched.map((term) => (
                    <li key={term} className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-900">
                      {term}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-neutral-600">Nothing recognised yet.</p>
              )}
            </div>
            <div>
              <h3 className="text-sm font-medium">Asked for, not shown on your resume</h3>
              {analysis.gaps.length ? (
                <>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {analysis.gaps.map((term) => (
                      <li key={term} className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs text-amber-900">
                        {term}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-neutral-600">
                    If you do have any of these, add them to your resume so every application picks them up.
                    If not, the letter leaves them out rather than claim them.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-neutral-600">No gaps found.</p>
              )}
            </div>
          </div>
        )}
      </Section>

      <Section
        title="Projects to put forward"
        hint={
          analysis
            ? 'Ranked by how much each shares with the posting. Tick the ones the letter should name.'
            : 'Paste the posting to rank these. Tick the ones the letter should name.'
        }
      >
        {errors.highlights && <p className="text-xs font-medium text-red-600">{errors.highlights}</p>}
        <ul className="grid gap-2">
          {ranked.slice(0, 8).map(({ project, score, reasons }) => (
            <li key={project.slug}>
              <label className="flex cursor-pointer gap-3 rounded-md border border-neutral-200 p-3 hover:bg-neutral-50">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={job.highlights.includes(project.slug)}
                  onChange={() => toggleHighlight(project.slug)}
                />
                <span className="grid gap-0.5">
                  <span className="text-sm font-medium">
                    {project.title}{' '}
                    <span className="font-normal text-neutral-500">
                      {project.category}, {project.year}
                    </span>
                    {suggested.includes(project.slug) && (
                      <Badge variant="secondary" className="ml-2">
                        Suggested
                      </Badge>
                    )}
                  </span>
                  {score > 0 && <span className="text-xs text-neutral-600">Shares: {reasons.join(', ')}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {suggested.length > 0 && job.highlights.join() !== suggested.join() && (
          <div>
            <Button variant="outline" size="sm" onClick={() => set('highlights', suggested)}>
              Use the suggested {suggested.length}
            </Button>
          </div>
        )}
      </Section>

      <Section
        title="Cover letter"
        hint="Start from a draft, then read it through and make it sound like you. Nothing is sent from here."
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => askThenDraft('plain')} disabled={drafting}>
            <Wand2 className="h-4 w-4" aria-hidden /> Write a plain draft
          </Button>
          <Button
            variant="outline"
            onClick={() => askThenDraft('ai')}
            disabled={!aiAvailable || drafting || job.posting.trim().length < 80}
            title={
              !aiAvailable
                ? 'Not switched on. See the module README.'
                : job.posting.trim().length < 80
                  ? 'Paste the posting first.'
                  : undefined
            }
          >
            <Sparkles className="h-4 w-4" aria-hidden /> {drafting ? 'Tailoring…' : 'Tailor with Claude'}
          </Button>
        </div>
        {!aiAvailable && (
          <p className="text-xs text-neutral-500">
            The plain draft works from your resume alone. Tailoring with Claude reads the posting too, and is off
            until an API key is added.
          </p>
        )}
        <Field label="Letter" htmlFor="coverLetter" error={errors.coverLetter}>
          <Textarea rows={18} value={job.coverLetter} onChange={(e) => set('coverLetter', e.target.value)} className="font-serif" />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => copy(job.coverLetter, 'Letter')} disabled={!job.coverLetter}>
            <Copy className="h-4 w-4" aria-hidden /> Copy
          </Button>
          <Button variant="outline" size="sm" onClick={printLetter} disabled={!job.coverLetter}>
            <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
          </Button>
        </div>
      </Section>

      <Section
        title="Send it"
        hint="Save the letter as a PDF, then open the email. Attach the letter, resume and portfolio in your mail program and send."
      >
        <div className="flex flex-wrap gap-2">
          {applicant.links.resumePdf && (
            <Button asChild variant="outline" size="sm">
              <a href={applicant.links.resumePdf} download target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4" aria-hidden /> Resume PDF
              </a>
            </Button>
          )}
          {applicant.links.portfolioPdf && (
            <Button asChild variant="outline" size="sm">
              <a href={applicant.links.portfolioPdf} download target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4" aria-hidden /> Portfolio PDF
              </a>
            </Button>
          )}
          {!applicant.links.resumePdf && (
            <p className="text-xs text-neutral-600">
              No resume PDF is uploaded yet. Add one on the Resume screen and it appears here.
            </p>
          )}
        </div>
        <Field label="Email subject" htmlFor="emailSubject" error={errors.emailSubject}>
          <Input value={job.emailSubject} onChange={(e) => set('emailSubject', e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="emailBody" error={errors.emailBody}>
          <Textarea rows={10} value={job.emailBody} onChange={(e) => set('emailBody', e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant={missingEmail ? 'outline' : 'default'}>
            <a href={mailtoHref(job.contactEmail, job.emailSubject, job.emailBody)}>
              <Mail className="h-4 w-4" aria-hidden /> Open in my email
            </a>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => copy(`${job.emailSubject}\n\n${job.emailBody}`, 'Email')}
            disabled={!job.emailBody}
          >
            <Copy className="h-4 w-4" aria-hidden /> Copy
          </Button>
          {missingEmail && (
            <span className="text-xs text-neutral-600">
              No contact email, so this opens a blank recipient. For a job board form, copy the letter into it instead.
            </span>
          )}
        </div>
      </Section>

      <Section title="Where it stands">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Stage" htmlFor="status" error={errors.status}>
            <select
              value={job.status}
              onChange={(e) => setJob((current) => withStatus(current, e.target.value as JobStatus, today))}
              className="h-9 rounded-md border border-neutral-300 bg-white px-2 text-sm"
            >
              {!isTracked(job.status) && <option value={job.status}>{statusLabel(job.status)}</option>}
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Applied on" htmlFor="appliedAt" error={errors.appliedAt}>
            <Input type="date" value={job.appliedAt} onChange={(e) => set('appliedAt', e.target.value)} />
          </Field>
          <Field label="Follow up on" htmlFor="followUpOn" error={errors.followUpOn} hint="Set a week after applying.">
            <Input type="date" value={job.followUpOn} onChange={(e) => set('followUpOn', e.target.value)} />
          </Field>
        </div>
        <Field label="Notes" htmlFor="notes" error={errors.notes} hint="Interview dates, who you spoke to, what they said.">
          <Textarea rows={4} value={job.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-neutral-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-2 px-6 py-3">
          <Button onClick={() => save()} disabled={saving || (!dirty && Boolean(id))}>
            {saving ? 'Saving…' : id ? 'Save' : 'Add to my applications'}
          </Button>
          {id && (job.status === 'saved' || job.status === 'found') && (
            <Button variant="outline" onClick={() => markStatus('applied')} disabled={saving}>
              I have applied
            </Button>
          )}
          <span className="text-sm text-neutral-500" aria-live="polite">
            {dirty ? 'Not saved yet' : id ? 'All saved' : ''}
          </span>
          {id && (
            <Button variant="ghost" className="ml-auto text-red-700" onClick={() => setConfirm('delete')}>
              <Trash2 className="h-4 w-4" aria-hidden /> Delete
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Delete ${job.title || 'this job'}?`}
        description="The posting, letter, email and notes go with it. This cannot be undone. To keep a record instead, set the stage to Closed."
        confirmLabel="Delete it for good"
        busy={saving}
        onConfirm={() =>
          startSaving(async () => {
            const result = await runAction(() => deleteJob(id!));
            if (!result.ok) {
              push(result.message ?? 'That did not delete.', 'error');
              return;
            }
            setSaved(job);
            setConfirm(null);
            push('Deleted.');
            router.push('/admin/jobs');
          })
        }
      />
      <ConfirmDialog
        open={confirm === 'plain' || confirm === 'ai'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Replace the letter and email?"
        description="The new draft writes over what is in the letter and email boxes now, including your edits."
        confirmLabel="Replace them"
        onConfirm={() => {
          const kind = confirm;
          setConfirm(null);
          if (kind === 'plain') plainDraft();
          else aiDraft();
        }}
      />
    </div>
  );
}
