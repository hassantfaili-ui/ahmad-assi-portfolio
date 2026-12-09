# Markaz floor plan

The Markaz tab in the editing area, at `/admin/markaz`. It is where Ahmad and
Hassan work on the traced floor plan of the Ahlul-Bayt Islamic School (ABIS),
3025 Albion Road North, Ottawa:

- name each room and record its proposed use,
- type what was taped on site (length and width, or an area for rooms that are
  not rectangles), so the area updates from the measurement,
- pick two points on the plan and record the taped length between them,
  which shows beside the traced length and turns red when they differ by more
  than 5 cm,
- see the area by use, download the room schedule as CSV, and see who changed
  what.

The plan is traced from the Ottawa Hydro drawing of 2000. The module has
nothing to do with the portfolio. It shares the editing area's sign in,
database and styling, and nothing else.

## Who can open it

Whoever can open `/admin`: the existing Cloudflare Access application covers
every path under it, so there is nothing to set up in Cloudflare. The page
checks the sign in itself, and every server action checks it again with
`getIdentity()`; `plans.test.ts` fails if an action stops doing that.

The plan maps a school's rooms and exits, so it is never linked from the public
site, `/admin` is disallowed in `robots.txt`, and its tables are left out of the
build snapshot.

If people who should not reach the portfolio editor ever need to edit the plan,
it needs its own address and its own Access application. The first version of
this module did that (commit f76db67) and can be brought back from there.

## Going live

Nothing beyond the usual `npm run cf:publish`. Its prepare step creates the
`PlanSpace`, `PlanDimension` and `PlanChange` tables if they are missing, and
the first visit to `/admin/markaz` creates one row per traced room.

## Files

| Path | What it is |
| --- | --- |
| `buildings/abis.json` | The traced geometry in metres: walls, columns, partitions, stairs, rooms |
| `buildings/index.ts` | The list of buildings and their descriptions |
| `form.ts` | Parsing, validation, effective area, totals and CSV, with no server or browser code |
| `queries.ts` | Reads, and creating rooms from the trace the first time a plan opens |
| `actions.ts` | Every write, each checking the sign in and logging to `PlanChange` |
| `components/PlanLayers.tsx` | Walls and columns, rendered once on the server as SVG |
| `components/PlanWorkspace.tsx` | The plan, pan and zoom, the measuring tool, totals, schedule |
| `components/SpacePanel.tsx`, `DimensionPanel.tsx` | The two forms |
| `plans.test.ts` | Tests for the rules, the trace data and the sign in checks |
| `src/app/(admin)/admin/markaz/page.tsx` | The page |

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

Trace it to the same JSON shape, add it to `buildings/index.ts`, and add a page
under `src/app/(admin)/admin` that renders it the way `markaz/page.tsx` does,
with a line in `AdminNav.tsx`. Point the `revalidatePath` in `actions.ts` at
the right page for each building.

## Removing it

Delete `src/features/plans`, `src/app/(admin)/admin/markaz`, the Markaz line in
`src/components/admin/AdminNav.tsx` (and in its test), the three `Plan*` models
in `prisma/schema.prisma`, the plan tables in
`scripts/deploy-hyperdrive-worker.mjs` and `PRIVATE_TABLES` in
`scripts/deploy-through-hyperdrive.mjs` (with their test lines). The tables can
be dropped by hand once nobody needs the data.
