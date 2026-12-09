# Floor plans workspace

A private, signed-in page at `/plans/<building>` where a small group can work
on a traced floor plan together:

- name each room and record its proposed use,
- type what was taped on site (length and width, or an area for rooms that are
  not rectangles), so the area updates from the measurement,
- pick two points on the plan and record the taped length between them,
  which shows beside the traced length and turns red when they differ by more
  than 5 cm,
- see the area by use, download the room schedule as CSV, and see who changed
  what.

The first building is the Ahlul-Bayt Islamic School (ABIS), 3025 Albion Road
North, traced from the Ottawa Hydro drawing of 2000. The workspace has nothing
to do with the portfolio. It shares the site's hosting, database and styling,
and nothing else.

## Who can open it

`/plans` sits behind its own Cloudflare Access application, separate from
`/admin`. People on the plans list can't reach the editor, and Ahmad's admin
sign-in doesn't open the plans. Every page and every server action checks the
sign-in again with `getIdentity('plans')`, and `plans.test.ts` fails if an
action stops doing that.

The plan maps a school's rooms and exits, so it is never linked from the public
site, it is disallowed in `robots.txt`, every page is `noindex`, and its tables
are left out of the build snapshot.

## Setting it up in production

This happens once, in the Cloudflare account that serves the site.

1. Zero Trust, Access, Applications, Add an application, Self-hosted.
   - Name: `ABIS floor plans`
   - Domain: `ahmadassi.ca`, path `plans`
   - Session duration: 24 hours
2. Add a policy, Allow, with an Include rule of Emails that lists each editor.
   Use one-time PIN as the login method, so editors need no account of their
   own. Zero Trust Free covers 50 users across all applications.
3. Copy the application's Audience (AUD) tag and set it as a secret:

   ```bash
   npx wrangler secret put CF_ACCESS_PLANS_AUD
   ```

4. Deploy as usual. The deploy's prepare step creates the `PlanSpace`,
   `PlanDimension` and `PlanChange` tables if they are missing. The first visit
   to `/plans/abis` creates one row per traced room.

To add or remove an editor later, change the policy's email list. Nothing in
the site needs to change.

## Files

| Path | What it is |
| --- | --- |
| `buildings/abis.json` | The traced geometry in metres: walls, columns, partitions, stairs, rooms |
| `buildings/index.ts` | The list of buildings and their descriptions |
| `form.ts` | Parsing, validation, effective area, totals and CSV, with no server or browser code |
| `queries.ts` | Reads, and creating rooms from the trace the first time a plan opens |
| `actions.ts` | Every write, each checking the plans sign-in and logging to `PlanChange` |
| `components/PlanLayers.tsx` | Walls and columns, rendered once on the server as SVG |
| `components/PlanWorkspace.tsx` | The plan, pan and zoom, the measuring tool, totals, schedule |
| `components/SpacePanel.tsx`, `DimensionPanel.tsx` | The two forms |
| `plans.test.ts` | Tests for the rules, the trace data and the sign-in checks |
| `src/app/(plans)/` | The routes and their own root layout |

The three Prisma models are at the end of `prisma/schema.prisma`.

## How measurements change the drawing

Room measurements change the areas, totals and schedule as soon as they are
saved. The wall lines themselves come from the trace and don't move in this
version. Taped dimensions sit on the plan beside the traced lengths, so it's
easy to see where the drawing is off. Correcting the walls is done by
re-tracing, then replacing `buildings/abis.json`. Rooms keep everything people
typed, because rooms are matched by their number and a re-trace never removes
or overwrites a row.

## Adding a building

Trace it to the same JSON shape, add it to `buildings/index.ts`, and it appears
at `/plans/<key>`. The Access application already covers every path under
`/plans`, so anyone on the list can open it. Make a separate Access application
for that path if it needs a different group.

## Removing it

Delete `src/features/plans`, `src/app/(plans)`, the three `Plan*` models in
`prisma/schema.prisma`, the plan tables in
`scripts/deploy-hyperdrive-worker.mjs` and `PRIVATE_TABLES` in
`scripts/deploy-through-hyperdrive.mjs` (with their test lines), the `plans`
scope in `src/lib/env.ts` and `src/lib/access.ts`, and `/plans` in
`src/app/robots.ts`. Then remove the Access application and the
`CF_ACCESS_PLANS_AUD` secret. The tables can be dropped by hand once nobody
needs the data.
