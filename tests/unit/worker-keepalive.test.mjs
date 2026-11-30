import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import worker, { keepAlive } from "../../workers/exhibit-rate-gate/src/index.js";
import { BROWSER_CHECKS, parseShard, selectShard } from "../../tools/verify/run_browser_checks.mjs";
import { findRlsDrift, parsePsqlRows } from "../../tools/security/verify_db_drift.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, ...rel.split("/")), "utf8").replace(/\r\n/g, "\n");

test("worker scheduled() calls the Supabase keep-alive RPC with the publishable key", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    if (href.includes("supabase.co")) calls.push({ url: href, init });
    return new Response("42", { status: 200 });
  };
  const waited = [];
  const ctx = { waitUntil: (promise) => waited.push(promise) };
  try {
    await worker.scheduled({ cron: "*/15 * * * *", scheduledTime: Date.now() }, {}, ctx);
  } finally {
    await Promise.allSettled(waited);
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://ttlrspnfadmxkoyqvofh.supabase.co/rest/v1/rpc/exhibit_public_review_count");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.body, "{}");
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.ok(calls[0].init.headers.apikey.startsWith("sb_publishable_"));
  assert.equal(calls[0].init.headers.Authorization, "Bearer " + calls[0].init.headers.apikey);
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.ok(waited.length >= 1, "scheduled() should register keep-alive with ctx.waitUntil");
});

test("keepAlive() is best-effort and returns false on network failure without throwing", async () => {
  const ok = await keepAlive(
    { SUPABASE_URL: "https://example.supabase.co/", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" },
    async (url, init) => {
      assert.equal(url, "https://example.supabase.co/rest/v1/rpc/exhibit_public_review_count");
      assert.equal(init.headers.apikey, "sb_publishable_test");
      throw new Error("network down");
    }
  );
  assert.equal(ok, false);
});

test("wrangler.toml configures a 15-minute Cron Trigger", () => {
  const toml = read("workers/exhibit-rate-gate/wrangler.toml");
  assert.match(toml, /^\[triggers\]\s*\ncrons\s*=\s*\["\*\/15 \* \* \* \*"\]/m);
});

test("run_browser_checks.mjs --shard partitions all checks disjointly and validates bounds", () => {
  assert.equal(parseShard([]), null);
  assert.deepEqual(selectShard(BROWSER_CHECKS, null), BROWSER_CHECKS);

  const shards = [1, 2, 3].map((i) => selectShard(BROWSER_CHECKS, parseShard(["--shard=" + i + "/3"])));
  for (const s of shards) assert.ok(s.length > 0);
  const combined = shards.flat().map((c) => c.file).sort();
  const expected = BROWSER_CHECKS.map((c) => c.file).sort();
  assert.deepEqual(combined, expected);

  for (const bad of ["--shard=0/3", "--shard=4/3", "--shard=1/0", "--shard=abc"]) {
    assert.throws(() => parseShard([bad]), /Invalid --shard/);
  }
});

test("verify_db_drift.mjs detects RLS drift and exits gracefully without SUPABASE_DB_URL", () => {
  const rows = parsePsqlRows("exhibit_events|t|f\nexhibit_leaked|f|f\nexhibit_reviews|t|t\n");
  assert.equal(rows.length, 3);
  const drift = findRlsDrift(rows);
  assert.deepEqual(drift.map((r) => r.relname), ["exhibit_leaked"]);

  const env = { ...process.env };
  delete env.SUPABASE_DB_URL;
  const run = spawnSync(process.execPath, [path.join(ROOT, "tools", "security", "verify_db_drift.mjs")], {
    encoding: "utf8",
    env
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /SUPABASE_DB_URL is not set/);
  assert.match(run.stdout, /Usage:/);
});

test("security-checks.yml complies with supply-chain pinning, checkout credentials, and minimal permissions", () => {
  const text = read(".github/workflows/security-checks.yml");
  const uses = text.split("\n").filter((l) => /^\s*-?\s*uses:\s*\S+/.test(l));
  assert.ok(uses.length >= 3);
  for (const line of uses) {
    assert.match(line, /^\s*-?\s*uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}(\s|$)/, line.trim());
  }
  assert.match(text, /persist-credentials: false/);
  assert.match(text, /^permissions:\n\s+contents: read$/m);
  assert.doesNotMatch(text, /pull_request_target|workflow_run|issue_comment/);
  assert.match(text, /schedule:/);
  assert.match(text, /workflow_dispatch:/);
  assert.match(text, /npm run test:security/);
  assert.match(text, /SUPABASE_DB_URL: \$\{\{ secrets\.SUPABASE_DB_URL \}\}/);
  assert.match(text, /run: node tools\/security\/verify_db_drift\.mjs/);
  assert.match(text, /command -v psql \|\|/);
});
