import test from "node:test";
import assert from "node:assert/strict";
import { allow, decide } from "../../workers/exhibit-rate-gate/src/rate-gate.js";
import { onRequest } from "../../functions/_middleware.js";

const NOW = 1_700_000_000_000;
const GOOD_IDS = ["3f2b8c1e-7a44-4d2b-9a0e-0c1d2e3f4a5b", "a_lq9x2k1z"];

function spend(store, ip, path, n, now) {
  let last = null;
  for (let i = 0; i < n; i += 1) last = decide(store, ip, path, now);
  return last;
}

function spyGate(result = { ok: true, first: false }) {
  const calls = [];
  const gate = {
    idFromName: (name) => name,
    get: (id) => ({
      fetch: async (url, init) => {
        calls.push({ id, body: JSON.parse(init.body) });
        if (result === "throw") throw new Error("gate down");
        return Response.json(result);
      }
    })
  };
  return { gate, calls };
}

function makePassContext(headers, body = { token: "tok-1", ids: GOOD_IDS }, gateSpy = spyGate()) {
  return {
    request: new Request("https://site.test/__human-pass", {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body)
    }),
    env: {
      RATE_GATE: gateSpy.gate,
      TURNSTILE_SECRET: "ts-secret",
      HUMAN_PASS_KEY: "pass-key"
    },
    next: async () => new Response("next", { status: 200 }),
    waitUntil: () => {}
  };
}

function makeCspContext(headers, { ip = "198.51.100.1", gateResult = { ok: true, first: false }, envExtra = {} } = {}) {
  const gateSpy = gateResult === "missing" ? { gate: undefined, calls: [] } : spyGate(gateResult);
  const allHeaders = Object.assign({ "cf-connecting-ip": ip }, headers);
  const body = JSON.stringify({
    "csp-report": { "effective-directive": "script-src", "document-uri": "https://site.test/" }
  });
  return {
    ctx: {
      request: new Request("https://site.test/csp-report", {
        method: "POST",
        headers: allHeaders,
        body
      }),
      env: Object.assign({ RATE_GATE: gateSpy.gate }, envExtra),
      next: async () => new Response("next", { status: 200 }),
      waitUntil: () => {}
    },
    gateSpy
  };
}

test("rate-gate enforces dedicated 15/min human_pass bucket isolated from other paths", () => {
  const store = new Map();
  assert.equal(spend(store, "10.0.0.1", "/__human-pass", 15, NOW).ok, true);
  assert.deepEqual(decide(store, "10.0.0.1", "/__human-pass", NOW), { ok: false, first: true });
  assert.deepEqual(decide(store, "10.0.0.1", "/__human-pass", NOW), { ok: false, first: false });
  assert.equal(store.get("human_pass:10.0.0.1").n, 16);

  assert.equal(allow(store, "10.0.0.1", "/study.html", NOW), true, "page bucket stays separate");
  assert.equal(allow(store, "10.0.0.1", "/account", NOW), true, "account bucket stays separate");
  assert.equal(allow(store, "10.0.0.1", "/csp-report", NOW), true, "report bucket stays separate");
  assert.equal(allow(store, "10.0.0.2", "/__human-pass", NOW), true, "other IPs keep their own human_pass budget");

  assert.equal(allow(store, "10.0.0.1", "/__human-pass", NOW + 59_999), false);
  assert.equal(allow(store, "10.0.0.1", "/__human-pass", NOW + 60_000), true);

  decide(store, "10.0.0.3", "/__human-pass", NOW);
  assert.equal(store.has("human_pass:10.0.0.3"), true);
  decide(store, "10.0.0.4", "/assets/a.jpg", NOW + 60_000);
  assert.equal(store.has("human_pass:10.0.0.3"), false, "stale human_pass buckets are pruned");
});

test("POST /__human-pass rejects non-matching Origin with 403 before DO or Turnstile", async () => {
  const origFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    return Response.json({ success: true, action: "guest-pass", hostname: "site.test" });
  };
  try {
    const badOrigins = [
      "https://evil.example",
      "http://site.test",
      "https://site.test:8443",
      "https://site.test.evil.com",
      "null",
      ""
    ];
    for (const origin of badOrigins) {
      fetchCalls.length = 0;
      const gateSpy = spyGate();
      const res = await onRequest(makePassContext(
        { "Content-Type": "application/json", Origin: origin },
        { token: "tok-1", ids: GOOD_IDS },
        gateSpy
      ));
      assert.equal(res.status, 403, `origin=${origin}`);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      assert.equal(gateSpy.calls.length, 0, `DO must not be called for origin=${origin}`);
      assert.equal(fetchCalls.length, 0, `Turnstile must not be called for origin=${origin}`);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("POST /__human-pass rejects non-JSON Content-Type with 415 before DO or Turnstile", async () => {
  const origFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    return Response.json({ success: true, action: "guest-pass", hostname: "site.test" });
  };
  try {
    const badTypes = [
      null,
      "text/plain",
      "text/plain; charset=utf-8",
      "application/x-www-form-urlencoded",
      "multipart/form-data; boundary=abc",
      "text/plain; fake=application/json"
    ];
    for (const ct of badTypes) {
      fetchCalls.length = 0;
      const gateSpy = spyGate();
      const headers = { Origin: "https://site.test" };
      if (ct !== null) headers["Content-Type"] = ct;
      const res = await onRequest(makePassContext(headers, JSON.stringify({ token: "tok-1", ids: GOOD_IDS }), gateSpy));
      assert.equal(res.status, 415, `content-type=${ct}`);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      assert.equal(gateSpy.calls.length, 0, `DO must not be called for content-type=${ct}`);
      assert.equal(fetchCalls.length, 0, `Turnstile must not be called for content-type=${ct}`);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("POST /__human-pass accepts matching Origin and application/json with charset", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("siteverify")) {
      return Response.json({ success: true, action: "guest-pass", hostname: "site.test" });
    }
    return Response.json("2026-12-01T00:00:00+00:00");
  };
  try {
    for (const headers of [
      { Origin: "https://site.test", "Content-Type": "application/json; charset=utf-8" },
      { Origin: "https://site.test:443", "Content-Type": "Application/JSON" },
      { "Content-Type": "application/json" }
    ]) {
      const gateSpy = spyGate();
      const res = await onRequest(makePassContext(headers, { token: "tok-1", ids: GOOD_IDS }, gateSpy));
      assert.equal(res.status, 200, JSON.stringify(headers));
      assert.equal(gateSpy.calls.length, 1);
      assert.equal(gateSpy.calls[0].body.path, "/__human-pass");
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("POST /csp-report rejects invalid Content-Type with 415 and preserves 429/503", async () => {
  const origFetch = globalThis.fetch;
  const origNow = Date.now;
  let fakeNow = origNow() + 100_000;
  Date.now = () => fakeNow;
  const writes = [];
  globalThis.fetch = async (url, init) => {
    writes.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(null, { status: 201 });
  };
  try {
    for (const ct of ["text/plain", "application/x-www-form-urlencoded", "text/html; charset=json"]) {
      writes.length = 0;
      const { ctx } = makeCspContext({ "content-type": ct });
      const res = await onRequest(ctx);
      assert.equal(res.status, 415, `content-type=${ct}`);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      assert.equal(writes.length, 0, "415 must not write telemetry");
    }

    writes.length = 0;
    const { ctx: validAfter415 } = makeCspContext({ "content-type": "application/csp-report" });
    const ok = await onRequest(validAfter415);
    assert.equal(ok.status, 204);
    assert.equal(writes.length, 1, "415 must not consume the per-isolate CSP throttle slot");

    const { ctx: cappedCtx } = makeCspContext(
      { "content-type": "application/csp-report" },
      { gateResult: { ok: false, first: false } }
    );
    assert.equal((await onRequest(cappedCtx)).status, 429);

    const { ctx: downCtx } = makeCspContext(
      { "content-type": "application/csp-report" },
      { gateResult: "missing" }
    );
    assert.equal((await onRequest(downCtx)).status, 503);
  } finally {
    Date.now = origNow;
    globalThis.fetch = origFetch;
  }
});

test("POST /csp-report accepts csp-report, reports+json, and json and throttles DB writes per isolate without blinding rate-limit alerts", async () => {
  const origFetch = globalThis.fetch;
  const origNow = Date.now;
  let fakeNow = origNow() + 200_000;
  Date.now = () => fakeNow;
  const writes = [];
  globalThis.fetch = async (url, init) => {
    writes.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(null, { status: 201 });
  };
  try {
    const first = await onRequest(makeCspContext({ "content-type": "application/csp-report" }, { ip: "198.51.100.10" }).ctx);
    assert.equal(first.status, 204);
    assert.equal(first.headers.get("Cache-Control"), "no-store");
    assert.equal(writes.length, 1);
    assert.equal(writes[0].body.page, "/csp-report");

    // Distributed flood across different IPs within 10s: browsers get 204, zero extra DB writes
    for (const [idx, ct] of [
      "application/reports+json",
      "application/json",
      "application/csp-report; charset=utf-8"
    ].entries()) {
      fakeNow += 1000;
      const res = await onRequest(makeCspContext({ "content-type": ct }, { ip: `198.51.100.${20 + idx}` }).ctx);
      assert.equal(res.status, 204, ct);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
    }
    assert.equal(writes.length, 1, "distributed CSP flood within 10s must not produce extra DB writes");

    // Real rate-limit cap alert during the CSP throttle window must still write to DB
    const capRes = await onRequest({
      request: new Request("https://site.test/study", { method: "GET", headers: { "cf-connecting-ip": "203.0.113.77" } }),
      env: { RATE_GATE: spyGate({ ok: false, first: true }).gate },
      next: async () => new Response("next", { status: 200 }),
      waitUntil: () => {}
    });
    assert.equal(capRes.status, 429);
    assert.equal(writes.length, 2, "real rate-limit cap alert must not be throttled by CSP throttle");
    assert.equal(writes[1].body.detail.reason, "cap");

    // After >= 10s since last CSP DB write, another valid report writes again
    fakeNow += 10_000;
    const nextCsp = await onRequest(makeCspContext({ "content-type": "application/reports+json" }, { ip: "198.51.100.99" }).ctx);
    assert.equal(nextCsp.status, 204);
    assert.equal(writes.length, 3, "CSP report writes again once CSP_REPORT_GAP_MS elapses");
    assert.equal(writes[2].body.page, "/csp-report");
  } finally {
    Date.now = origNow;
    globalThis.fetch = origFetch;
  }
});
