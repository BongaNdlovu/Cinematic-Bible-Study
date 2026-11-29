import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_SITE = 'https://cinematic-bible-study-daniel.pages.dev';
const SUPABASE_URL = 'https://ttlrspnfadmxkoyqvofh.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_k3fsJ1eGKIcmOxtmaZHbJw_R1qdW_ya';
export const AUTH_HEALTH = SUPABASE_URL + '/auth/v1/health';
export const DB_READ = SUPABASE_URL + '/rest/v1/rpc/exhibit_public_review_count';
const PAGES = ['/', '/study', '/account', '/reviews', '/map', '/gallery', '/privacy', '/terms'];
const PRIVATE = ['/docs/archive/2026-09-10-ARCHITECTURE.md', '/tests/unit/middleware.test.mjs', '/.git/config', '/wrangler.toml', '/server.py', '/tools/deploy-cloudflare-pages.ps1', '/functions/_middleware.js'];
const HEADERS = {
  'content-security-policy': /default-src 'self'/,
  'x-content-type-options': /^nosniff$/,
  'x-frame-options': /^DENY$/,
  'strict-transport-security': /max-age=\d+/
};
const TRIES = 2;

async function hit(url, init, fetchImpl = fetch, retryDelayMs = 2000) {
  let last = null;
  for (let i = 0; i < TRIES; i += 1) {
    try {
      const res = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...init });
      if (res.status < 500) return res;
      last = res;
    } catch (e) {
      last = e;
    }
    if (retryDelayMs > 0) await new Promise((r) => setTimeout(r, retryDelayMs));
  }
  if (last && typeof last.status === 'number') return last;
  return { status: 0, headers: new Headers(), text: async () => String(last && last.message) };
}

export async function runSmoke({
  site = process.argv[2] || process.env.SMOKE_BASE || DEFAULT_SITE,
  fetchImpl = fetch,
  retryDelayMs = 2000,
  log = console.log
} = {}) {
  const base = String(site).replace(/\/$/, '');
  const results = [];
  function record(ok, name, detail) {
    results.push({ ok, name, detail });
    log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  }

  for (const p of PAGES) {
    const res = await hit(base + p, undefined, fetchImpl, retryDelayMs);
    const body = res.status === 200 ? await res.text() : '';
    record(res.status === 200 && /<title>[^<]+<\/title>/i.test(body), `page ${p} loads`, `HTTP ${res.status}`);
  }

  const home = await hit(base + '/', undefined, fetchImpl, retryDelayMs);
  for (const [name, want] of Object.entries(HEADERS)) {
    const value = home.headers.get(name) || '';
    record(want.test(value), `header ${name}`, value ? '' : 'missing');
  }

  for (const p of PRIVATE) {
    const res = await hit(base + p, undefined, fetchImpl, retryDelayMs);
    record(res.status === 404, `private ${p} is hidden`, `HTTP ${res.status}`);
  }

  const rate = await hit(base + '/__rate', { method: 'POST', body: '{}' }, fetchImpl, retryDelayMs);
  record(rate.status === 403, 'rate proxy refuses callers without the secret', `HTTP ${rate.status}`);

  const auth = await hit(AUTH_HEALTH, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY }
  }, fetchImpl, retryDelayMs);
  record(auth.status === 200, 'sign-in service answers', `HTTP ${auth.status}`);

  const dbRead = await hit(DB_READ, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: '{}'
  }, fetchImpl, retryDelayMs);
  const dbBody = dbRead.status === 200 ? (await dbRead.text()).trim() : '';
  const isCount = /^\d+$/.test(dbBody);
  record(dbRead.status === 200 && isCount, 'database answers a read', `HTTP ${dbRead.status}`);

  const failed = results.filter((r) => !r.ok);
  log(`\nsmoke ${base}: ${results.length - failed.length}/${results.length} passed`);
  return { ok: failed.length === 0, results, failed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { ok } = await runSmoke();
  process.exit(ok ? 0 : 1);
}
