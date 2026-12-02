# Job hunt (admin module)

A private screen at `/admin/jobs` that helps Ahmad apply for architecture jobs
in Ottawa using the resume and portfolio already on the site. Nothing here is
shown on the public website.

## What it does

1. **Find jobs.** Ready made searches on LinkedIn, Indeed, Job Bank, the OAA
   and RAIC boards, Archinect, Eluta, GC Jobs and the City of Ottawa, for
   whichever role he types. Links only: the big boards forbid and block
   automated reading, so nothing is scraped.
2. **New jobs found.** Architecture jobs around Ottawa pulled in from Job
   Bank's official feed (no setup) and, once a key is added, Adzuna, a
   licensed job search API that gathers boards and firm websites across
   Canada. The list checks itself when the screen opens, at most twice a day,
   or on "Check for new jobs". **Apply** opens the posting and marks the job
   applied in the same press, with Undo. **Save for later** puts it in his
   applications as To apply; **Not for me** hides it for good.
   LinkedIn, Indeed, RAIC, Eluta, Archinect and the OAA forbid or block
   automated reading, so they stay as search links and are never scraped.
3. **Add a job he applied to.** A short form on the list: what he applied for,
   where, how (LinkedIn, the firm's website, email...), when, and an optional
   link. Saved straight away as Applied with a follow up a week out. For a job
   he has not applied to yet, the full screen below takes the pasted posting.
4. **Match.** The posting is read against his live resume and published
   projects as he types: what it asks for that he has, what it asks for that
   his resume does not show, and which projects fit it best.
5. **Draft.** A plain cover letter and application email written from his
   resume (always available), or a tailored one from Claude (optional, below).
   He edits either before using it.
6. **Send.** Print the letter to PDF, download the resume and portfolio PDFs,
   and open the email in his own mail program to attach them and send.
   Nothing is ever sent from the site itself.
7. **Track.** Stages (to apply, applied, interviewing, offer, closed), deadlines,
   the applied date, a follow up date a week later, and notes. The list flags
   follow ups that are due.

## Turning on Adzuna (more jobs in the feed)

Job Bank works with no setup but carries few architecture jobs. Adzuna adds
postings from boards and firm websites across Canada:

1. Sign up for a free developer account at https://developer.adzuna.com and
   create an application. It gives an app ID and an app key.
2. Add both as Worker secrets:

```bash
npx wrangler secret put ADZUNA_APP_ID
```

```bash
npx wrangler secret put ADZUNA_APP_KEY
```

Locally, add `ADZUNA_APP_ID=...` and `ADZUNA_APP_KEY=...` to `.env`. One check
is two requests (job titles containing "architect", then "architectural"),
so about 120 a month against the trial's 1,500.

Switched on 2026-12-02 on the account's "Trial Access" plan. If Adzuna ever
answers 401 or 403, the key was revoked or the trial lapsed: the screen says
so and Job Bank keeps working.

## Turning on "Tailor with Claude"

Off until an Anthropic API key is added as a Worker secret:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

Locally, add `ANTHROPIC_API_KEY=...` to `.env`. Each draft costs a few cents
(model `claude-opus-5-5`). Only the pasted posting and his published resume
and projects are sent, and only when he presses the button. Delete the secret
to turn it off again.

## Files

| Path | What |
|---|---|
| `src/features/jobs/` | Everything: matching, drafting, queries, actions, screens, tests |
| `src/app/(admin)/admin/jobs/` | Three thin route files that render the screens |
| `prisma/schema.prisma` | The `JobApplication` model, standalone (no relations) |
| `src/components/admin/AdminNav.tsx` | One line: the "Job hunt" link |
| `scripts/deploy-hyperdrive-worker.mjs` | Creates the table in production on deploy |
| `scripts/deploy-through-hyperdrive.mjs` | Keeps the table out of the build snapshot |
| `package.json` | `@anthropic-ai/sdk`, used only by `ai.ts` |

## Removing it

1. Delete `src/features/jobs/` and `src/app/(admin)/admin/jobs/`.
2. Delete the `Job hunt` line in `src/components/admin/AdminNav.tsx`.
3. Delete the `JobApplication` model from `prisma/schema.prisma`, then run
   `npx prisma generate`.
4. Delete the `CREATE TABLE IF NOT EXISTS "JobApplication"` and
   `CREATE INDEX` and `ALTER TABLE ... "postedAt"` statements in
   `scripts/deploy-hyperdrive-worker.mjs`, their three assertions in `src/lib/hyperdrive-deploy.test.ts`, and the
   `PRIVATE_TABLES` filter in `scripts/deploy-through-hyperdrive.mjs`.
5. `npm uninstall @anthropic-ai/sdk`, and delete any secrets that were set:
   `ANTHROPIC_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`
   (`npx wrangler secret delete <name>`).
6. Optionally drop the data: `DROP TABLE "JobApplication";` in the Neon console.
   Leaving the table does no harm; nothing reads it.

Run `npm run typecheck && npm run lint && npm test` and deploy as usual.
