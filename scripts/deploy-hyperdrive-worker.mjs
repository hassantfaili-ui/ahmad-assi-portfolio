/* A temporary, authenticated Wrangler remote preview. Never deployed to a
   public route. It reads content through the existing Hyperdrive binding;
   database credentials never leave Cloudflare. */
import { timingSafeEqual } from 'node:crypto';
import pg from 'pg';

const headers = { 'Cache-Control': 'no-store' };

const worker = {
  async fetch(request, env) {
    const actual = new TextEncoder().encode(request.headers.get('authorization') ?? '');
    const expected = new TextEncoder().encode(`Bearer ${env.DEPLOY_BRIDGE_TOKEN}`);
    if (!env.DEPLOY_BRIDGE_TOKEN || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return new Response('Unauthorized', { status: 401, headers });
    }
    const expires = Number(env.BRIDGE_EXPIRES_AT);
    if (!Number.isFinite(expires) || Date.now() > expires) {
      return new Response('Preview expired', { status: 410, headers });
    }
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST' || !['/health', '/prepare', '/snapshot'].includes(path)) {
      return new Response('Not found', { status: 404, headers });
    }

    const client = new pg.Client({ connectionString: env.HYPERDRIVE.connectionString });
    try {
      await client.connect();
      if (path === '/health') {
        const result = await client.query('SELECT count(*)::int AS projects FROM "Project"');
        return Response.json(result.rows[0], { headers });
      }
      if (path === '/prepare') {
        /* The admin Job hunt screen's own table (src/features/jobs). Created
           before anything else because the build reads every model, and a
           no-op once it exists. Delete this statement with the module. */
        await client.query(`CREATE TABLE IF NOT EXISTS "JobApplication" (
          "id" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "company" TEXT NOT NULL,
          "location" TEXT NOT NULL DEFAULT 'Ottawa, ON',
          "url" TEXT NOT NULL DEFAULT '',
          "source" TEXT NOT NULL DEFAULT '',
          "contactName" TEXT NOT NULL DEFAULT '',
          "contactEmail" TEXT NOT NULL DEFAULT '',
          "posting" TEXT NOT NULL DEFAULT '',
          "status" TEXT NOT NULL DEFAULT 'saved',
          "coverLetter" TEXT NOT NULL DEFAULT '',
          "emailSubject" TEXT NOT NULL DEFAULT '',
          "emailBody" TEXT NOT NULL DEFAULT '',
          "highlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
          "notes" TEXT NOT NULL DEFAULT '',
          "deadline" TIMESTAMP(3),
          "appliedAt" TIMESTAMP(3),
          "followUpOn" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "JobApplication_pkey" PRIMARY KEY ("id"))`);
        await client.query(`CREATE INDEX IF NOT EXISTS "JobApplication_status_updatedAt_idx"
          ON "JobApplication"("status", "updatedAt")`);
        /* The posting date of jobs the feed finds. */
        await client.query('ALTER TABLE "JobApplication" ADD COLUMN IF NOT EXISTS "postedAt" TIMESTAMP(3)');

        /* The floor plan workspace's own tables (src/features/plans), behind
           its own Access application at /plans. Standalone like the job hunt
           table, created only if missing. Delete these with the module. */
        await client.query(`CREATE TABLE IF NOT EXISTS "PlanSpace" (
          "id" TEXT NOT NULL,
          "building" TEXT NOT NULL,
          "number" TEXT NOT NULL,
          "level" TEXT NOT NULL DEFAULT 'first',
          "tracedAreaM2" DOUBLE PRECISION NOT NULL,
          "name" TEXT NOT NULL DEFAULT '',
          "use" TEXT NOT NULL DEFAULT '',
          "measuredLengthM" DOUBLE PRECISION,
          "measuredWidthM" DOUBLE PRECISION,
          "measuredAreaM2" DOUBLE PRECISION,
          "measuredBy" TEXT NOT NULL DEFAULT '',
          "measuredOn" TIMESTAMP(3),
          "notes" TEXT NOT NULL DEFAULT '',
          "updatedBy" TEXT NOT NULL DEFAULT '',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "PlanSpace_pkey" PRIMARY KEY ("id"))`);
        await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "PlanSpace_building_number_key"
          ON "PlanSpace"("building", "number")`);
        await client.query(`CREATE TABLE IF NOT EXISTS "PlanDimension" (
          "id" TEXT NOT NULL,
          "building" TEXT NOT NULL,
          "ax" DOUBLE PRECISION NOT NULL,
          "ay" DOUBLE PRECISION NOT NULL,
          "bx" DOUBLE PRECISION NOT NULL,
          "by" DOUBLE PRECISION NOT NULL,
          "tracedM" DOUBLE PRECISION NOT NULL,
          "measuredM" DOUBLE PRECISION,
          "note" TEXT NOT NULL DEFAULT '',
          "createdBy" TEXT NOT NULL DEFAULT '',
          "updatedBy" TEXT NOT NULL DEFAULT '',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "PlanDimension_pkey" PRIMARY KEY ("id"))`);
        await client.query(`CREATE INDEX IF NOT EXISTS "PlanDimension_building_idx"
          ON "PlanDimension"("building")`);
        await client.query(`CREATE TABLE IF NOT EXISTS "PlanChange" (
          "id" TEXT NOT NULL,
          "building" TEXT NOT NULL,
          "actor" TEXT NOT NULL,
          "summary" TEXT NOT NULL,
          "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "PlanChange_pkey" PRIMARY KEY ("id"))`);
        await client.query(`CREATE INDEX IF NOT EXISTS "PlanChange_building_at_idx"
          ON "PlanChange"("building", "at")`);

        /* Only the additive schema change this release needs. No arbitrary
           SQL endpoint and no content writes. A busy table causes a refusal. */
        const columns = await client.query(`SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema = current_schema()
          AND ((table_name = 'Drawing' AND column_name IN ('ratio', 'focusX', 'focusY'))
            OR (table_name = 'Project' AND column_name = 'shelved'))`);
        if (columns.rows.length === 4) return Response.json({ prepared: true }, { headers });
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout = '3s'");
        await client.query(`ALTER TABLE "Drawing"
          ADD COLUMN IF NOT EXISTS "ratio" TEXT,
          ADD COLUMN IF NOT EXISTS "focusX" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
          ADD COLUMN IF NOT EXISTS "focusY" DOUBLE PRECISION NOT NULL DEFAULT 0.5`);
        /* The admin Archives folder. Defaults to false, so every existing
           project stays exactly where it is on the site. */
        await client.query(`ALTER TABLE "Project"
          ADD COLUMN IF NOT EXISTS "shelved" BOOLEAN NOT NULL DEFAULT false`);
        await client.query('COMMIT');
        return Response.json({ prepared: true }, { headers });
      }

      const tables = JSON.parse(env.SNAPSHOT_TABLES);
      if (!Array.isArray(tables) || !tables.every((name) => /^[A-Za-z][A-Za-z0-9_]*$/.test(name))) {
        throw new Error('Invalid snapshot table list.');
      }
      /* One consistent reading, bypassing Hyperdrive's query cache inside a
         transaction. An edit cannot land halfway through a snapshot. */
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await client.query("SET LOCAL statement_timeout = '15s'");
      const data = {};
      for (const table of tables) {
        const result = await client.query(`SELECT coalesce(json_agg(t ORDER BY t.id), '[]'::json) AS rows FROM (SELECT * FROM "${table}" ORDER BY id LIMIT 10001) t`);
        if (result.rows[0].rows.length > 10000) throw new Error(`Snapshot too large: ${table}.`);
        data[table] = result.rows[0].rows;
      }
      await client.query('COMMIT');
      const body = JSON.stringify({ tables: data });
      if (new TextEncoder().encode(body).byteLength > 8 * 1024 * 1024) {
        throw new Error('Snapshot exceeds the 8 MiB deployment limit.');
      }
      return new Response(body, { headers: { ...headers, 'Content-Type': 'application/json' } });
    } catch {
      /* No connection strings or private row values in errors or logs. */
      return Response.json({ error: 'The production database operation failed. Nothing was deployed.' }, { status: 500, headers });
    } finally {
      await client.end();
    }
  },
};

export default worker;
