# Moving the site into Ahmad's Cloudflare account

The site was built inside Hassan's Cloudflare account, which also holds other
projects (Ahlulbayt Scouting). Giving Ahmad access to that account would hand
over all of them, so the site moves into a new account that is Ahmad's alone.

Cloudflare cannot move a Worker, a bucket or a KV namespace between accounts.
Everything is rebuilt in the new account, the files are copied across, and then
the domain is switched over. The live site keeps running from the old account
until the very last step.

Commands below are run from the repository root on Hassan's laptop.

---

## What moves, and what stays

| In Hassan's account today | What happens |
|---|---|
| Worker `ahmadassi` and its revalidation Durable Object | Rebuilt in Ahmad's account |
| KV `NEXT_INC_CACHE_KV` and `NEXT_TAG_CACHE_KV` | New ones in Ahmad's account (caches, nothing to copy) |
| Hyperdrive `ahmadassi-db` | New one in Ahmad's account, pointing at the same Neon database |
| R2 bucket `ahmadassi` (561 files, 0.86 GB on 2026-11-24) | Copied with `scripts/copy-r2-bucket.mjs` |
| Zone `ahmadassi.ca`, `media.ahmadassi.ca`, Image Transformations | Zone added to Ahmad's account, nameservers changed |
| Access login wall on `/admin` and `/api` | Rebuilt in Ahmad's Zero Trust |
| Worker `ahmad-assi-portfolio` and KV `ahmad-assi-portfolio-session` | The old Astro site. Not moved; delete during clean up |
| Everything `ahlulbayt-scouting` | Untouched |

The database (Neon) is a separate service and does not have to move for this.
See the last section.

---

## What it costs Ahmad

**Workers Paid, $5 USD a month. This is the only charge.** The site cannot run
on the free Workers plan. Measured on 2026-11-24: the Worker is 3.3 MiB
compressed against a free limit of 3 MiB, and one request in ten uses more than
100 ms of CPU against a free limit of 10 ms. On the free plan those requests
fail with a Cloudflare error. The paid plan includes 10 million requests and
30 million CPU milliseconds a month, plus KV, Durable Objects and Hyperdrive, far
beyond what a portfolio uses.

Everything else stays inside free allowances:

- **R2:** free up to 10 GB stored, and serving files is always free. The bucket
  is under 1 GB. Cloudflare asks for a payment method before it turns R2 on,
  but does not charge within the free tier.
- **Zero Trust (the login wall):** the Free plan covers 50 users. Cloudflare may
  ask for a payment method when you pick it; picking the Free plan costs
  nothing.
- **Image Transformations:** 5,000 unique transformations a month free. On a
  Free zone, going over makes new sizes fail rather than bill.
- **The zone:** the Free plan.

Do not add anything else that asks for money (Argo, Load Balancing, a paid zone
plan, Advanced Certificate Manager). None is needed.

Outside Cloudflare: the domain renews yearly with its registrar (CentralNic
Canada, through whichever company it was bought from), next on 2027-08-19.

---

## 1. Ahmad sets up the account

Ahmad does these personally, signed in to their own login. Nobody else should
know that password.

1. Sign up at dash.cloudflare.com with their own email.
2. **Workers & Pages → Plans:** choose **Workers Paid** and add their card.
3. **R2:** open it once and accept the payment method prompt so R2 is enabled.
4. **Manage Account → Members:** invite Hassan's Cloudflare email as
   **Super Administrator**. This account only holds Ahmad's site, so that is
   safe, and it lets Hassan do everything below from that login.
5. Send Hassan the new **Account ID** (on the account home page, right hand
   side).

When Hassan accepts, `npx wrangler whoami` on Hassan's laptop lists both accounts.
From here on, set the new account id in the shell:

```bash
export CLOUDFLARE_ACCOUNT_ID=<Ahmad's account id>
```

---

## 2. Build everything alongside the live site

None of this touches the live site. Work on a branch, so a routine publish from
`main` keeps going to the old account until the switch.

```bash
git switch -c move-to-ahmads-account
```

**KV, Hyperdrive and the account pin.** Hyperdrive wants Neon's direct
(not pooled) string. Fetch it straight into the command so it never lands on
screen:

```bash
node scripts/provision.mjs --replace "$(npx neon@latest connection-string --project-id lively-cherry-02362939 --org-id org-small-tooth-01405978 --database-name neondb --role-name neondb_owner)"
```

That creates both KV namespaces and the Hyperdrive in Ahmad's account, writes
their ids into `wrangler.jsonc`, and adds `account_id` so every later deploy
from this branch goes to Ahmad's account. It refuses to run against the old
account. Commit the change on the branch.

**The bucket.**

```bash
npx wrangler r2 bucket create ahmadassi
npx wrangler r2 bucket cors set ahmadassi --file infra/r2-cors.json
```

In the dashboard, **R2 → Manage API tokens → Create API token**: permission
**Object Read & Write**, scoped to the `ahmadassi` bucket only. Keep the access
key id and secret for the next two steps.

**Copy the files.** The source keys are the ones in `.env` today. Put both sets
in a file outside the repository, for example in `/tmp`, so they are never
pasted into a terminal history or a chat:

```bash
SOURCE_R2_ACCOUNT_ID=bf04e9ad388836f3f549f762e3e07455
SOURCE_R2_ACCESS_KEY_ID=<from .env>
SOURCE_R2_SECRET_ACCESS_KEY=<from .env>
TARGET_R2_ACCOUNT_ID=<Ahmad's account id>
TARGET_R2_ACCESS_KEY_ID=<new token>
TARGET_R2_SECRET_ACCESS_KEY=<new token>
```

```bash
node --env-file=/tmp/r2-move.env scripts/copy-r2-bucket.mjs
node --env-file=/tmp/r2-move.env scripts/copy-r2-bucket.mjs --copy
```

The first run only reports; the second copies and then checks every file
arrived at the right size. It can be run again at any time and only copies
what is new.

**Secrets.** Five of the seven can go in now. `DATABASE_URL` is the same Neon
pooled string as today; the R2 ones are the new token.

```bash
npx wrangler secret put DATABASE_URL
npx wrangler secret put CLOUDFLARE_R2_ACCOUNT_ID
npx wrangler secret put CLOUDFLARE_R2_ACCESS_KEY_ID
npx wrangler secret put CLOUDFLARE_R2_SECRET_ACCESS_KEY
npx wrangler secret put CLOUDFLARE_R2_BUCKET
```

`wrangler secret put` needs the Worker to exist. If it says it does not, run the
first deploy below and then come back.

**First deploy to the new account.**

```bash
npm run cf:publish
```

It lands on the new account's `ahmadassi.<subdomain>.workers.dev` address only,
since the domain still points at the old account. Open that address and check
the English and French home pages and a project page. Images still load from
`media.ahmadassi.ca`, which the old bucket serves until the switch; the files
are identical.

---

## 3. Switch the domain

Expect the site to be unreachable for a short while, from the nameserver change
until the new zone shows Active, usually minutes and occasionally a few hours.
Do it at a quiet time, and ask Ahmad not to upload anything from step 1 below
until the end, since uploads in between go to the old bucket.

1. **Copy any last uploads:** run the copy script with `--copy` once more.
2. **Export the DNS records** from the old account: `ahmadassi.ca` → **DNS →
   Records → Import and Export → Export**. Keep the file.
3. **Check DNSSEC is off** in the old zone (**DNS → Settings**). Cloudflare says
   to remove it before a move; it can be turned on again afterwards.
4. **Add the domain to Ahmad's account:** **Add a domain** → `ahmadassi.ca` →
   **Free** plan. When it offers to import DNS, import the exported file, but
   delete any record for `ahmadassi.ca` itself or `media` that points at the
   Worker or bucket: those are recreated in step 7 and a leftover copy blocks
   them.
5. Cloudflare shows two nameservers for the new account. **Change the
   nameservers at the domain's registrar** to those two.
6. In the new account, `ahmadassi.ca` → **Overview → Re-check now**, until the
   zone says **Active**. The old zone then shows "Moved".
7. Once Active:
   - **Workers & Pages → ahmadassi → Settings → Domains & Routes → Add →
     Custom domain:** `ahmadassi.ca`.
   - **R2 → ahmadassi → Settings → Custom Domains → Add:** `media.ahmadassi.ca`.
   - **Images → Transformations:** enable for `ahmadassi.ca`.
8. **The login wall.** **Zero Trust**, choose a team name (it becomes
   `<team>.cloudflareaccess.com`) and the **Free** plan. Under **Settings →
   Authentication**, keep **One-time PIN**. Then **Access → Applications → Add
   → Self-hosted**:
   - domain `ahmadassi.ca`, path `admin`, and a second application with path
     `api`
   - policy **Allow**, rule **Emails**: Ahmad's and Hassan's addresses

   Copy the **Application Audience (AUD) tag** from the `/admin` application.
9. The last two secrets, then redeploy so the Worker picks them up:

```bash
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
npx wrangler secret put CF_ACCESS_AUD
npm run cf:publish
```

`CF_ACCESS_TEAM_DOMAIN` is the full host, `<team>.cloudflareaccess.com`.

10. Merge the branch into `main` and push, so every future publish goes to
    Ahmad's account.

---

## 4. Check it

- `https://ahmadassi.ca/` and `https://ahmadassi.ca/fr/` load, with images.
- A project page plays its film.
- `/admin` asks for an email code, accepts Ahmad's address, and opens.
- Save a small edit and see it on the public page.
- Upload a small image in the admin, then delete it in **Media**.
- In the old account, the `ahmadassi` Worker's request graph drops to zero.

Ask Ahmad to reload any admin tab that was open: a deploy invalidates the old
tab's save buttons.

---

## 5. Clean up the old account, a week later

Only once the new site has run cleanly for a while. In Hassan's account:

- Delete the Worker `ahmadassi`, both KV namespaces `NEXT_INC_CACHE_KV` and
  `NEXT_TAG_CACHE_KV`, and the Hyperdrive `ahmadassi-db`.
- Delete the R2 bucket `ahmadassi` (it must be emptied first), and **revoke the
  old R2 API token**. That also closes the outstanding item about rotating that
  key.
- Delete the old Astro Worker `ahmad-assi-portfolio` and its KV
  `ahmad-assi-portfolio-session`.
- Delete the Access applications for `ahmadassi.ca`.
- The zone removes itself: Cloudflare marks it Moved, then deletes it after two
  weeks.

Leave everything named `ahlulbayt-scouting` alone.

---

## The database, separately

Neon (the database) is also under Hassan's login, in the "Tejari" organisation.
It is free and not part of the Cloudflare move. To hand it over too, Ahmad
creates a free Neon account and organisation, and the project
`lively-cherry-02362939` is transferred to it from the Neon console (project
settings). The connection strings should stay the same, so Hyperdrive and
`DATABASE_URL` keep working, but confirm it straight after the transfer by
loading `/admin` and saving a small edit.
