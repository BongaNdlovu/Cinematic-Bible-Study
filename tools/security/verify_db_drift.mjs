import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RLS_QUERY = [
  "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity",
  "FROM pg_class c",
  "JOIN pg_namespace n ON n.oid = c.relnamespace",
  "WHERE n.nspname = 'public'",
  "  AND c.relkind IN ('r', 'p')",
  "ORDER BY c.relname;"
].join("\n");

function toBool(value) {
  if (typeof value === "boolean") return value;
  const s = String(value || "").trim().toLowerCase();
  return s === "t" || s === "true" || s === "1";
}

export function parsePsqlRows(output) {
  return String(output || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [relname, relrowsecurity, relforcerowsecurity] = line.split("|");
      return {
        relname,
        relrowsecurity: toBool(relrowsecurity),
        relforcerowsecurity: toBool(relforcerowsecurity)
      };
    });
}

export function findRlsDrift(rows) {
  return rows.filter((row) => !row.relrowsecurity);
}

async function queryViaPg(dbUrl) {
  let pg;
  try {
    pg = await import("pg");
  } catch {
    return null;
  }
  const Client = pg.Client || (pg.default && pg.default.Client);
  if (!Client) return null;
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const res = await client.query(RLS_QUERY);
    await client.query("COMMIT");
    return res.rows.map((r) => ({
      relname: r.relname,
      relrowsecurity: toBool(r.relrowsecurity),
      relforcerowsecurity: toBool(r.relforcerowsecurity)
    }));
  } finally {
    await client.end().catch(() => {});
  }
}

function queryViaPsql(dbUrl) {
  const res = spawnSync(
    "psql",
    [
      "--no-psqlrc",
      "-X",
      "-A",
      "-t",
      "-F",
      "|",
      "-v",
      "ON_ERROR_STOP=1",
      "--dbname=" + dbUrl,
      "-c",
      RLS_QUERY
    ],
    {
      encoding: "utf8",
      env: { ...process.env, PGOPTIONS: "-c default_transaction_read_only=on" },
      windowsHide: true
    }
  );
  if (res.error) {
    if (res.error.code === "ENOENT") {
      throw new Error("Neither the optional 'pg' package nor 'psql' is available on PATH. Install postgresql-client to run live DB drift checks.");
    }
    throw res.error;
  }
  if (res.status !== 0) {
    throw new Error("psql exited with status " + res.status + ": " + String(res.stderr || "").trim());
  }
  return parsePsqlRows(res.stdout);
}

function printUsage() {
  console.log([
    "verify_db_drift: read-only Postgres Row Level Security (RLS) drift check.",
    "SUPABASE_DB_URL is not set; skipping live database inspection.",
    "",
    "Usage:",
    '  SUPABASE_DB_URL="postgresql://..." node tools/security/verify_db_drift.mjs',
    "",
    "What it checks:",
    "  Queries pg_class/pg_namespace in a read-only transaction and verifies every",
    "  table in schema 'public' has relrowsecurity = true."
  ].join("\n"));
}

async function main() {
  const dbUrl = (process.env.SUPABASE_DB_URL || "").trim();
  if (!dbUrl) {
    printUsage();
    process.exit(0);
  }
  let rows = await queryViaPg(dbUrl);
  if (!rows) rows = queryViaPsql(dbUrl);
  if (!rows.length) {
    console.error("[FAIL] No tables found in schema 'public'.");
    process.exit(1);
  }
  const drift = findRlsDrift(rows);
  if (drift.length) {
    console.error("[FAIL] RLS drift detected: " + drift.length + " public table(s) have relrowsecurity = false:");
    for (const row of drift) {
      console.error("  - public." + row.relname);
    }
    process.exit(1);
  }
  console.log("[PASS] RLS verified on all " + rows.length + " public table(s) (relrowsecurity = true).");
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[ERROR] " + (err && err.message ? err.message : String(err)));
    process.exit(1);
  });
}
