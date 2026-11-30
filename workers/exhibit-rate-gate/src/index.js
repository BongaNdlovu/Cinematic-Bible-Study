import * as Sentry from "@sentry/cloudflare";
import { decide } from "./rate-gate.js";

const SENTRY_DSN = "https://fb62126576bb04e73c1be1d851791ab8@o4512321608679424.ingest.de.sentry.io/4512321650557008";
const SUPABASE_URL = "https://ttlrspnfadmxkoyqvofh.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_k3fsJ1eGKIcmOxtmaZHbJw_R1qdW_ya";
const KEEP_ALIVE_RPC_PATH = "/rest/v1/rpc/exhibit_public_review_count";
const KEEP_ALIVE_TIMEOUT_MS = 5000;

function sentryOptions(env) {
  return {
    dsn: (env && env.SENTRY_DSN) || SENTRY_DSN,
    tracesSampleRate: 0.1,
    dataCollection: { userInfo: false }
  };
}

export async function keepAlive(env, fetchImpl = fetch) {
  const base = ((env && env.SUPABASE_URL) || SUPABASE_URL).replace(/\/$/, "");
  const key = (env && env.SUPABASE_PUBLISHABLE_KEY) || SUPABASE_PUBLISHABLE_KEY;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KEEP_ALIVE_TIMEOUT_MS);
  try {
    const res = await fetchImpl(base + KEEP_ALIVE_RPC_PATH, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json"
      },
      body: "{}",
      signal: controller.signal
    });
    if (res && res.body && typeof res.body.cancel === "function") {
      await res.body.cancel().catch(() => {});
    }
    return Boolean(res && res.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

class ExhibitRateGateBase {
  constructor() {
    this.store = new Map();
  }

  async fetch(request) {
    const body = await request.json();
    const ip = String(body.ip || "0");
    const path = String(body.path || "/");
    const verdict = decide(this.store, ip, path, Date.now());
    return Response.json({ ok: verdict.ok, first: verdict.first });
  }
}

export const ExhibitRateGate = Sentry.instrumentDurableObjectWithSentry(sentryOptions, ExhibitRateGateBase);

export default Sentry.withSentry(sentryOptions, {
  async fetch() {
    return new Response("exhibit rate gate");
  },
  async scheduled(event, env, ctx) {
    const task = keepAlive(env);
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    }
    await task;
  }
});
