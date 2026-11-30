import * as Sentry from "@sentry/cloudflare";

const SUPABASE_URL = "https://ttlrspnfadmxkoyqvofh.supabase.co";
const SENTRY_DSN = "https://fb62126576bb04e73c1be1d851791ab8@o4512321608679424.ingest.de.sentry.io/4512321650557008";
const SUPABASE_KEY = "sb_publishable_k3fsJ1eGKIcmOxtmaZHbJw_R1qdW_ya";

const STATIC_PREFIXES = ["/assets/", "/js/", "/css/", "/vendor/", "/models/", "/bible/"];

function ipOf(request) {
  return request.headers.get("cf-connecting-ip")
    || request.headers.get("x-real-ip")
    || (request.headers.get("x-forwarded-for") || "").split(",")[0].trim()
    || "0";
}

function denied() {
  return new Response("Too Many Requests", {
    status: 429,
    headers: { "Retry-After": "60", "Cache-Control": "no-store" }
  });
}

function unavailable() {
  return new Response("Service Unavailable", {
    status: 503,
    headers: { "Retry-After": "5", "Cache-Control": "no-store" }
  });
}

/* When the gate is down, every page view would otherwise write a telemetry
   row to Supabase — an unbounded insert storm on the free tier. Rate the
   reporting itself: at most one row per minute per isolate. */
const EDGE_REPORT_GAP_MS = 60000;
let lastEdgeReportAt = 0;

function reportEdge(context, path, reason, elapsed) {
  const now = Date.now();
  if (reason === "limit_unavailable") {
    if (now - lastEdgeReportAt < EDGE_REPORT_GAP_MS) return;
    lastEdgeReportAt = now;
  }
  const key = context && context.env && context.env.HUMAN_PASS_KEY;
  const url = key
    ? SUPABASE_URL + "/rest/v1/rpc/exhibit_report_edge"
    : SUPABASE_URL + "/rest/v1/exhibit_events";
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    "Content-Type": "application/json"
  };
  if (!key) headers.Prefer = "return=minimal";
  const payload = key
    ? {
        p_page: String(path || "").slice(0, 60),
        p_reason: String(reason || "unknown").slice(0, 40),
        p_ms: typeof elapsed === "number" && Number.isFinite(elapsed) ? Math.round(elapsed) : null,
        p_key: key
      }
    : {
        event: "rate_limited",
        anon_id: "edge-rate-limit",
        page: String(path || "").slice(0, 60),
        detail: { reason: reason, ms: elapsed }
      };
  const job = fetch(url, {
    method: "POST",
    headers: headers,
    body: JSON.stringify(payload)
  }).catch(function () {});
  if (context && typeof context.waitUntil === "function") context.waitUntil(job);
}

async function allowed(context, ip, path) {
  const gate = context.env && context.env.RATE_GATE;
  const caller = String(ip || "0");
  if (!gate || typeof gate.idFromName !== "function") {
    reportEdge(context, path, "limit_unavailable");
    return "down";
  }
  const started = Date.now();
  try {
    const stub = gate.get(gate.idFromName(caller));
    const res = await stub.fetch("https://gate/check", {
      method: "POST",
      body: JSON.stringify({ ip: caller, path: path }),
      signal: AbortSignal.timeout(2000)
    });
    if (!res.ok) throw new Error("gate_http_" + res.status);
    const data = await res.json();
    if (data.ok) return "allow";
    return data.first ? "deny_first" : "deny";
  } catch (e) {
    reportEdge(context, path, "limit_unavailable", Date.now() - started);
    return "down";
  }
}

/* Compare without an early exit, so response time does not reveal how many
   leading characters of the secret a guess got right. */
function safeEqual(a, b) {
  const x = String(a);
  const y = String(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function rateProxy(context, request) {
  const secret = context.env && context.env.RATE_GATE_SECRET;
  const header = request.headers.get("authorization") || "";
  if (!secret || !safeEqual(header, "Bearer " + secret)) {
    return new Response("Forbidden", { status: 403 });
  }
  let body = {};
  try { body = await request.json(); } catch (e) { body = {}; }
  const forwardedPath = String(body.path || "/");
  const decision = await allowed(context, String(body.ip || "0"), forwardedPath);
  if (decision === "down") return unavailable();
  if (decision === "deny_first") reportEdge(context, forwardedPath, "cap");
  if (decision === "deny" || decision === "deny_first") return denied();
  return new Response(null, { status: 204 });
}

function extensionlessUrl(url) {
  const p = url.pathname;
  if (!p.endsWith(".html")) return null;
  const target = new URL(url.toString());
  if (p === "/index.html" || p.endsWith("/index.html")) target.pathname = p.slice(0, -"index.html".length);
  else target.pathname = p.slice(0, -".html".length);
  return target;
}

const CSP_REPORT_MAX = 32768;
/* Cap CSP report DB writes per isolate so a distributed /csp-report flood
   cannot exhaust the 60/min global edge-rate-limit DB budget and blind real
   rate-limit alerts. Browsers still receive 204. */
const CSP_REPORT_GAP_MS = 10000;
let lastCspReportAt = 0;

const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const PASS_ACTION = "guest-pass";
const GUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const NO_STORE = { "Cache-Control": "no-store" };

function mediaType(request) {
  return (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
}

function isCspReportType(request) {
  const ct = mediaType(request);
  return ct.includes("csp-report") || ct.includes("reports+json") || ct.includes("json");
}

function hasMatchingOrigin(request) {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  let parsed = "";
  try { parsed = new URL(origin).origin; } catch (e) { parsed = ""; }
  return !!parsed && parsed !== "null" && parsed === new URL(request.url).origin;
}

function cleanDirective(name) {
  const directive = String(name || "unknown").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
  return directive || "unknown";
}

function cspDirective(text) {
  const full = String(text || "");
  const capped = full.slice(0, CSP_REPORT_MAX);
  if (full.length <= CSP_REPORT_MAX) {
    try {
      const parsed = JSON.parse(capped);
      const item = Array.isArray(parsed) ? parsed[0] : parsed;
      const body = item && item["csp-report"] ? item["csp-report"] : (item && item.body ? item.body : item);
      return cleanDirective(body && (body["effective-directive"] || body["violated-directive"]));
    } catch (e) {
      return "unparsed";
    }
  }
  const match = /"(?:effective-directive|violated-directive)"\s*:\s*"([^"]{1,80})"/.exec(capped);
  return match ? cleanDirective(match[1]) : "unparsed";
}

async function takeReport(context, request) {
  const decision = await allowed(context, ipOf(request), "/csp-report");
  if (decision === "deny" || decision === "deny_first") return denied();
  if (decision !== "allow") return unavailable();
  if (!isCspReportType(request)) {
    return new Response("Unsupported Media Type", { status: 415, headers: NO_STORE });
  }
  const now = Date.now();
  if (lastCspReportAt && now >= lastCspReportAt && now - lastCspReportAt < CSP_REPORT_GAP_MS) {
    return new Response(null, { status: 204, headers: NO_STORE });
  }
  lastCspReportAt = now;
  let text = "";
  try { text = await request.text(); } catch (e) { text = ""; }
  reportEdge(context, "/csp-report", cspDirective(text));
  return new Response(null, { status: 204, headers: NO_STORE });
}

function passIds(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const ids = [];
  for (const value of list) {
    const id = typeof value === "string" ? value : "";
    if (!GUEST_ID.test(id) || id === "edge-rate-limit") continue;
    if (ids.indexOf(id) >= 0) continue;
    ids.push(id);
  }
  return ids.slice(0, 2);
}

async function verifyTurnstile(secret, token, ip) {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  form.append("remoteip", ip);
  try {
    const res = await fetch(TURNSTILE_VERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function humanPass(context, request) {
  if (!hasMatchingOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: NO_STORE });
  }
  if (mediaType(request) !== "application/json") {
    return new Response("Unsupported Media Type", { status: 415, headers: NO_STORE });
  }
  const env = context.env || {};
  const secret = env.TURNSTILE_SECRET;
  const key = env.HUMAN_PASS_KEY;
  if (!secret || !key) return new Response("Not configured", { status: 503, headers: NO_STORE });
  const ip = ipOf(request);
  const decision = await allowed(context, ip, "/__human-pass");
  if (decision === "deny" || decision === "deny_first") return denied();
  if (decision !== "allow") return unavailable();
  let body = {};
  try { body = await request.json(); } catch (e) { body = {}; }
  const token = body && typeof body.token === "string" ? body.token.slice(0, 2048) : "";
  const ids = passIds(body && body.ids);
  if (!token || !ids.length) return new Response("Bad Request", { status: 400, headers: NO_STORE });
  const check = await verifyTurnstile(secret, token, ip);
  const host = new URL(request.url).hostname;
  const isHuman = !!(check && check.success === true && check.action === PASS_ACTION && check.hostname === host);
  if (!isHuman) return new Response("Forbidden", { status: 403, headers: NO_STORE });
  let grant = null;
  try {
    grant = await fetch(SUPABASE_URL + "/rest/v1/rpc/exhibit_grant_human_pass", {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_anon_ids: ids, p_key: key }),
      signal: AbortSignal.timeout(5000)
    });
  } catch (e) {
    grant = null;
  }
  if (!grant || !grant.ok) return new Response("Bad Gateway", { status: 502, headers: NO_STORE });
  let until = null;
  try { until = await grant.json(); } catch (e) {
    return new Response("Bad Gateway", { status: 502, headers: NO_STORE });
  }
  return Response.json({ ok: true, until: until }, { headers: NO_STORE });
}

async function servePage(context, request) {
  const assets = context.env && context.env.ASSETS;
  const target = request.method === "GET" ? extensionlessUrl(new URL(request.url)) : null;
  if (!target || !assets || typeof assets.fetch !== "function") return context.next();
  const res = await assets.fetch(new Request(target.toString(), request));
  if (res.status >= 300 && res.status < 400) return context.next();
  return res;
}

function isRead(request) {
  return request.method === "GET" || request.method === "HEAD";
}

async function handle(context) {
  const request = context.request;
  const path = new URL(request.url).pathname;
  if (
    path.startsWith("/docs") ||
    path.startsWith("/tools") ||
    path.startsWith("/db/") ||
    path.startsWith("/tests") ||
    path.startsWith("/backups") ||
    path.startsWith("/workers") ||
    path.startsWith("/functions") ||
    path.startsWith("/qa") ||
    path.startsWith("/originals") ||
    /* Third-party research copies and diagram-migration working files. Neither
       belongs in a release: the first is copyrighted material gathered for the
       accuracy audit, the second is build input. */
    path.startsWith("/_factcheck") ||
    path.startsWith("/_mig") ||
    path === "/README.md" ||
    path === "/ARCHITECTURE.md" ||
    path === "/SECURITY_ARCHITECTURE.md" ||
    path === "/PERFORMANCE.md" ||
    path === "/UI.md" ||
    path === "/package.json" ||
    path === "/package-lock.json" ||
    path === "/server.py" ||
    path === "/vercel.json" ||
    path === "/wrangler.toml" ||
    path === "/start_website.bat" ||
    path === "/middleware.js" ||
    path === "/__wiring_check.mjs" ||
    path.includes("auth-config.example") ||
    path.includes("auth-config.be73b1b3b81c") ||
    path.includes("auth-config.cfc4671cd63c") ||
    path.includes("auth-config.f495d043ec28") ||
    /(^|\/)\.[^/]+/.test(path)
  ) {
    return new Response("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"
      }
    });
  }
  if (path === "/csp-report" && request.method === "POST") return takeReport(context, request);
  if (request.method === "OPTIONS") return context.next();
  if (path === "/__rate" && request.method === "POST") return rateProxy(context, request);
  if (path === "/__human-pass" && request.method === "POST") return humanPass(context, request);
  if (STATIC_PREFIXES.some(function (prefix) { return path.startsWith(prefix); })) return context.next();
  const ip = ipOf(request);
  const decision = await allowed(context, ip, path);
  if (decision === "deny_first") reportEdge(context, path, "cap");
  if (decision === "deny" || decision === "deny_first") return denied();
  if (decision === "down" && !isRead(request)) return unavailable();
  return servePage(context, request);
}

const sentryPlugin = Sentry.sentryPagesPlugin(function (context) {
  const env = context && context.env;
  return {
    dsn: (env && env.SENTRY_DSN) || SENTRY_DSN,
    tracesSampleRate: 0.1,
    dataCollection: { userInfo: false }
  };
});

export async function onRequest(context) {
  return sentryPlugin(Object.assign({}, context, {
    next: function () { return handle(context); }
  }));
}
