import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const flushMicrotasks = () => new Promise((resolve) => setImmediate(resolve));

function matchesSel(node, sel) {
  if (!node || !sel) return false;
  if (sel.includes(",")) return sel.split(",").some((part) => matchesSel(node, part.trim()));
  if (/^[a-z]+$/i.test(sel)) return node.tagName === sel.toUpperCase();
  if (sel.startsWith("#")) return node.id === sel.slice(1);
  if (sel.startsWith(".")) return node.classList && node.classList.contains(sel.slice(1));
  const attr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel);
  if (!attr) return false;
  const val = node.getAttribute ? node.getAttribute(attr[1]) : null;
  return attr[2] !== undefined ? val === attr[2] : val !== null;
}

function walkFind(root, sel, firstOnly) {
  const out = [];
  const visit = (node) => {
    for (const child of node.children || []) {
      if (matchesSel(child, sel)) {
        out.push(child);
        if (firstOnly) return true;
      }
      if (visit(child) && firstOnly) return true;
    }
    return false;
  };
  visit(root);
  return out;
}

function attachDomMethods(el, attrs, classes) {
  el.setAttribute = (k, v) => {
    attrs.set(k, String(v));
    if (k === "id") el.id = String(v);
    if (k === "class") el.className = String(v);
  };
  el.getAttribute = (k) => (attrs.has(k) ? attrs.get(k) : null);
  el.removeAttribute = (k) => { attrs.delete(k); };
  el.hasAttribute = (k) => attrs.has(k);
  el.addEventListener = (type, fn) => {
    if (!el.listeners.has(type)) el.listeners.set(type, []);
    el.listeners.get(type).push(fn);
  };
  el.removeEventListener = (type, fn) => {
    const list = el.listeners.get(type);
    if (list) el.listeners.set(type, list.filter((f) => f !== fn));
  };
  el.dispatchEvent = (evt) => {
    const e = evt || {};
    if (!e.target) e.target = el;
    if (!e.preventDefault) e.preventDefault = () => {};
    if (!e.stopPropagation) e.stopPropagation = () => {};
    (el.listeners.get(e.type) || []).forEach((fn) => fn(e));
  };
  el.appendChild = (child) => {
    if (child) { child.parentNode = el; el.children.push(child); }
    return child;
  };
  el.append = (...nodes) => { nodes.forEach((n) => el.appendChild(n)); };
  el.insertBefore = (child, ref) => {
    if (!child) return child;
    child.parentNode = el;
    const idx = ref ? el.children.indexOf(ref) : -1;
    if (idx >= 0) el.children.splice(idx, 0, child);
    else el.children.push(child);
    return child;
  };
  el.removeChild = (child) => {
    const idx = el.children.indexOf(child);
    if (idx >= 0) el.children.splice(idx, 1);
    if (child) child.parentNode = null;
    return child;
  };
  el.replaceChildren = (...nodes) => {
    el.children.forEach((c) => { if (c) c.parentNode = null; });
    el.children = [];
    nodes.forEach((n) => el.appendChild(n));
  };
  el.remove = () => { if (el.parentNode) el.parentNode.removeChild(el); };
  el.contains = (other) => {
    for (let cur = other; cur; cur = cur.parentNode) if (cur === el) return true;
    return false;
  };
  el.closest = (sel) => {
    for (let cur = el; cur; cur = cur.parentNode) if (matchesSel(cur, sel)) return cur;
    return null;
  };
  el.classList = {
    add: (...cs) => cs.forEach((c) => classes.add(c)),
    remove: (...cs) => cs.forEach((c) => classes.delete(c)),
    toggle: (c, force) => {
      const on = force === undefined ? !classes.has(c) : !!force;
      if (on) classes.add(c); else classes.delete(c);
      return on;
    },
    contains: (c) => classes.has(c)
  };
}

function makeEl(tag, id, byIdMap) {
  const attrs = new Map();
  const classes = new Set();
  let _id = "";
  let _className = "";
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    hidden: false, disabled: false, readOnly: false,
    value: "", textContent: "", innerHTML: "",
    dataset: {}, children: [], parentNode: null, focused: false, resetCount: 0,
    listeners: new Map(), subject: null, body: null, title: null,
    focus() { el.focused = true; },
    matches() { return false; },
    reset() {
      el.resetCount += 1;
      el.value = "";
      ["body", "subject", "title"].forEach((k) => { if (el[k]) el[k].value = ""; });
      el.children.forEach((c) => { if (c && "value" in c && (c.tagName === "INPUT" || c.tagName === "TEXTAREA")) c.value = ""; });
    },
    querySelector: (sel) => walkFind(el, sel, true)[0] || null,
    querySelectorAll: (sel) => walkFind(el, sel, false)
  };
  attachDomMethods(el, attrs, classes);
  Object.defineProperty(el, "firstChild", { get: () => el.children[0] || null });
  Object.defineProperty(el, "id", {
    get: () => _id,
    set: (v) => { _id = String(v || ""); if (_id && byIdMap) byIdMap.set(_id, el); }
  });
  Object.defineProperty(el, "className", {
    get: () => _className,
    set: (v) => {
      _className = String(v || "");
      classes.clear();
      _className.split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    }
  });
  if (id) el.id = id;
  return el;
}

test("dashboard-data.js compares timestamps by Date.parse rather than ISO suffix string order", async () => {
  const queried = [];
  const client = {
    from(table) {
      const q = {
        select: () => q, not: () => q, order: () => q, lt: () => q,
        gte: (col, val) => { queried.push(`${table}.${col}>=${val}`); return q; },
        range: () => Promise.resolve({ data: [], error: null })
      };
      return q;
    },
    rpc: () => Promise.resolve({ data: null, error: null })
  };
  const ctx = {
    console, Date, Math, Number, String, Object, Array, Promise, Error, Intl, Blob, URL,
    document: { getElementById: () => null },
    ScrollAuth: { getClient: () => client, getUser: () => null, isModerator: () => true }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/pages/dashboard/dashboard-format.js"), ctx);
  vm.runInContext(read("js/pages/dashboard/dashboard-data.js"), ctx);

  const dd = ctx.window.DashboardData;
  dd.setCountFrom("2026-10-19T00:00:00.000Z");
  dd.setDays(0);
  dd.setHideMine(false);
  dd.setCache({
    events: [
      { event: "sitting_start", sitting: 0, user_id: "u1", created_at: "2026-10-19T00:00:00+00:00" },
      { event: "sitting_start", sitting: 0, user_id: "u2", created_at: "2026-10-19T01:00:00+02:00" },
      { event: "quiz_answer", sitting: 0, user_id: "u1", detail: { q: 0, correct: true, attempt: 2 }, created_at: "2026-10-20T00:00:00.500Z" },
      { event: "quiz_answer", sitting: 0, user_id: "u1", detail: { q: 0, correct: false, attempt: 2 }, created_at: "2026-10-20T00:00:01+00:00" },
      { event: "feature_use", user_id: "g1", detail: { feature: "cert_download" }, created_at: "2026-10-21T00:00:00.500Z" },
      { event: "feature_use", user_id: "g1", detail: { feature: "cert_download" }, created_at: "2026-10-21T00:00:01+00:00" }
    ],
    surveys: [{ rating: 5, created_at: "2026-10-19T00:00:00+00:00" }],
    profiles: [{ user_id: "u1", created_at: "2026-10-19T00:00:00+00:00" }],
    progress: [
      { user_id: "g1", journey: { completedSheets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, updated_at: "2026-11-01T00:00:00+00:00" },
      { user_id: "g2", journey: { completedSheets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, updated_at: "2026-11-02T00:00:00.000Z" }
    ],
    graduates: null
  });

  assert.equal(dd.events().filter((e) => e.event === "sitting_start").length, 1);
  assert.equal(dd.surveys().length, 1);
  assert.equal(dd.quizRows()[0].first_try_correct, 1);
  const grads = dd.graduateRows();
  assert.deepEqual(grads.map((g) => g.user_id), ["g2", "g1"]);
  assert.equal(grads[1].downloaded_at, "2026-10-21T00:00:00.500Z");

  await dd.loadRange("2026-10-19T00:00:00+00:00", "2026-11-01T00:00:00.000Z");
  assert.ok(queried.includes("exhibit_events.created_at>=2026-10-19T00:00:00+00:00"));
});

function makeDashEnv() {
  const byIdMap = new Map();
  const body = makeEl("body", "body", byIdMap);
  const app = makeEl("div", "insights-app", byIdMap);
  const gate = makeEl("p", "insights-gate", byIdMap);
  const grid = makeEl("div", "insights-grid", byIdMap);
  const status = makeEl("p", "insights-status", byIdMap);
  const sidPages = makeEl("div", "sid-pages", byIdMap);
  const sidFrom = makeEl("input", "sid-from", byIdMap);
  const sidTo = makeEl("input", "sid-to", byIdMap);
  makeEl("button", "sid-build", byIdMap);
  makeEl("span", "sid-status", byIdMap);
  const hideMine = makeEl("input", "insights-hide-mine", byIdMap);
  hideMine.checked = true;
  sidFrom.value = "2026-07-01";
  sidTo.value = "2026-10-01";

  const state = { mod: true, aborted: 0, holdRequests: false, pendingResolvers: [], shouldFail: false, authChangeCb: null };
  const clearedTimers = [];
  const slowTimers = [];
  class FakeAbort {
    constructor() { this.signal = { aborted: false }; }
    abort() { this.signal.aborted = true; state.aborted += 1; }
  }
  const client = {
    auth: { mfa: { getAuthenticatorAssuranceLevel: () => Promise.resolve({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }) } },
    from() {
      const q = {
        select: () => q, not: () => q, order: () => q, gte: () => q, lt: () => q, abortSignal: () => q,
        range: () => {
          if (state.shouldFail) return Promise.resolve({ data: null, error: { message: "boom" } });
          if (state.holdRequests) return new Promise((resolve) => { state.pendingResolvers.push(resolve); });
          return Promise.resolve({ data: [], error: null });
        }
      };
      return q;
    },
    rpc: () => Promise.resolve({ data: null, error: null })
  };
  const ctx = {
    console, Date, Math, Number, String, Object, Array, Promise, Error, Intl, Set, Map,
    AbortController: FakeAbort,
    setTimeout: (fn, ms) => { slowTimers.push({ fn, ms }); return slowTimers.length; },
    clearTimeout: (id) => { clearedTimers.push(id); },
    scrollTo() {},
    document: { readyState: "complete", body, getElementById: (id) => byIdMap.get(id) || null, addEventListener() {} },
    SidReport: { build: () => ({}), render: () => "<section>report</section>" },
    ScrollAuth: {
      getClient: () => client, getUser: () => (state.mod ? { id: "m1" } : null),
      isModerator: () => state.mod, ready: () => Promise.resolve(),
      onChange: (cb) => { state.authChangeCb = cb; }
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/pages/dashboard/dashboard-format.js"), ctx);
  vm.runInContext(read("js/pages/dashboard/dashboard-data.js"), ctx);
  vm.runInContext(read("js/pages/dashboard/dashboard.js"), ctx);
  return { ctx, state, body, app, gate, grid, status, sidPages, hideMine, slowTimers, clearedTimers };
}

test("dashboard.js clears report, aborts in-flight load, clears cache/DOM on !isMod(), and preserves loadFailed on hide-mine toggle", async () => {
  const { ctx, state, body, app, gate, grid, status, sidPages, hideMine, slowTimers, clearedTimers } = makeDashEnv();
  await flushMicrotasks();
  await flushMicrotasks();

  state.shouldFail = true;
  await ctx.window.InsightsDashboard.load();
  assert.match(grid.innerHTML, /insights-load-error/);
  assert.equal(status.textContent, "Load failed");

  hideMine.checked = false;
  hideMine.dispatchEvent({ type: "change" });
  assert.match(grid.innerHTML, /insights-load-error/, "toggling hide-mine preserves error display");
  assert.equal(status.textContent, "Load failed");

  state.shouldFail = false;
  await ctx.window.InsightsDashboard.load();
  await ctx.window.InsightsDashboard.buildReport();
  assert.equal(body.classList.contains("sid-open"), true);
  assert.equal(sidPages.innerHTML, "<section>report</section>");

  state.holdRequests = true;
  const inflightLoad = ctx.window.InsightsDashboard.load();
  await flushMicrotasks();
  assert.ok(slowTimers.length > 0);
  state.mod = false;
  state.authChangeCb();
  await flushMicrotasks();
  assert.equal(body.classList.contains("sid-open"), false);
  assert.equal(sidPages.innerHTML, "");
  assert.equal(state.aborted, 1);
  assert.ok(clearedTimers.length > 0);
  assert.equal(grid.innerHTML, "");
  assert.equal(status.textContent, "");
  assert.equal(ctx.window.InsightsDashboard.getCache().events.length, 0);
  assert.equal(app.hidden, true);
  assert.equal(gate.hidden, false);
  while (state.pendingResolvers.length) state.pendingResolvers.shift()({ data: [{ event: "sitting_start" }], error: null });
  await inflightLoad;
  assert.equal(grid.innerHTML, "", "stale load from before sign-out must not render");
});

test("mfa.js clears secret/code/ids on sign-out & showOffer, guards beginChallenge with gen, and checks listed.error", async () => {
  const byIdMap = new Map();
  ["account-mfa", "account-mfa-note", "account-mfa-secret", "account-mfa-form", "account-mfa-start", "account-mfa-code"].forEach((id) => {
    makeEl(id.endsWith("code") ? "input" : "div", id, byIdMap);
  });
  let user = { id: "mod-1" };
  let onChangeCb = null;
  let factorsRes = { data: { totp: [], all: [] }, error: null };
  let levelRes = { data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null };
  let resolveChallenge = null;

  const db = {
    rpc: () => Promise.resolve({ data: true, error: null }),
    auth: {
      getSession: () => Promise.resolve({ data: {} }),
      mfa: {
        getAuthenticatorAssuranceLevel: () => Promise.resolve(levelRes),
        listFactors: () => Promise.resolve(factorsRes),
        enroll: () => Promise.resolve({ data: { id: "f-new", totp: { secret: "JBSWY3DPEHPK3PXP" } }, error: null }),
        challenge: () => new Promise((r) => { resolveChallenge = r; }),
        verify: () => Promise.resolve({ data: {}, error: null })
      }
    }
  };
  const ctx = {
    console, Promise, Error,
    document: { readyState: "complete", getElementById: (id) => byIdMap.get(id) || null, addEventListener() {} },
    ScrollAuth: { getClient: () => db, getUser: () => user, onChange: (cb) => { onChangeCb = cb; }, ready: () => Promise.resolve() }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/pages/account/mfa.js"), ctx);
  await flushMicrotasks();
  await flushMicrotasks();

  byIdMap.get("account-mfa-start").dispatchEvent({ type: "click" });
  await flushMicrotasks();
  assert.match(byIdMap.get("account-mfa-secret").textContent, /JBSWY3DPEHPK3PXP/);
  byIdMap.get("account-mfa-code").value = "123456";

  user = null;
  onChangeCb();
  await flushMicrotasks();
  assert.equal(byIdMap.get("account-mfa-secret").textContent, "");
  assert.equal(byIdMap.get("account-mfa-secret").hidden, true);
  assert.equal(byIdMap.get("account-mfa-code").value, "");

  resolveChallenge({ data: { id: "ch-stale" }, error: null });
  await flushMicrotasks();
  assert.equal(byIdMap.get("account-mfa-form").hidden, true);

  user = { id: "mod-1" };
  levelRes = { data: { currentLevel: "aal1", nextLevel: "aal2" }, error: null };
  factorsRes = { data: null, error: { message: "listed error" } };
  onChangeCb();
  await flushMicrotasks();
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(byIdMap.get("account-mfa-note").textContent, "The authenticator check could not be read.");
  assert.equal(byIdMap.get("account-mfa-start").hidden, true);

  levelRes = { data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null };
  factorsRes = { data: { totp: [], all: [] }, error: null };
  onChangeCb();
  await flushMicrotasks();
  await flushMicrotasks();
  await flushMicrotasks();
  byIdMap.get("account-mfa-start").dispatchEvent({ type: "click" });
  await flushMicrotasks();
  await flushMicrotasks();
  byIdMap.get("account-mfa-code").value = "654321";
  onChangeCb();
  await flushMicrotasks();
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(byIdMap.get("account-mfa-secret").textContent, "", "showOffer clears secret");
  assert.equal(byIdMap.get("account-mfa-code").value, "", "showOffer clears code");
});

test("account.js resets busy on pageshow, calls finishReturn in saveTerms when signed in, and updates hub on saveCertName", async () => {
  const byIdMap = new Map();
  const winListeners = {};
  [
    "account-hub", "account-session", "terms-form", "account-accept", "account-signin",
    "account-signin-box", "account-signout", "account-cert-save", "account-cert-name",
    "account-settings-note", "account-hub-cards", "account-error", "account-name",
    "account-lead", "account-title", "account-settings", "account-signin-note", "account-fan"
  ].forEach((id) => makeEl(id === "account-cert-name" ? "input" : "div", id, byIdMap));
  const signinLabel = makeEl("span", "", byIdMap);
  signinLabel.setAttribute("data-label", "");
  signinLabel.textContent = "Continue with Google";
  byIdMap.get("account-signin").appendChild(signinLabel);

  let signed = false;
  let agreed = false;
  let continued = 0;
  const store = {};
  const ctx = {
    console, Date, Math, Number, String, Object, Array, Promise, JSON, URLSearchParams,
    location: { search: "?next=study.html", pathname: "/account.html", href: "https://example.test/account.html?next=study.html" },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      get length() { return Object.keys(store).length; },
      key: (i) => Object.keys(store)[i] ?? null
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, get length() { return 0; }, key: () => null },
    document: { readyState: "complete", getElementById: (id) => byIdMap.get(id) || null, querySelector: () => null, addEventListener() {} },
    addEventListener: (t, fn) => { if (!winListeners[t]) winListeners[t] = []; winListeners[t].push(fn); },
    ScrollAuth: {
      getUser: () => (signed ? { id: "u1" } : null), getClient: () => null, displayName: () => "Reader",
      isConfigured: () => false, isModerator: () => false,
      signIn: () => Promise.resolve({ data: { url: "https://accounts.google.com/auth" }, error: null }),
      ready: () => Promise.resolve(), onChange() {}
    },
    ScrollTerms: {
      hasAgreed: () => agreed, sameOriginPath: (p) => (p === "study.html" ? "/study.html" : null),
      rememberNext() {}, continueIfReady: () => { continued += 1; return true; }
    },
    BAJourney: {
      hasPendingTerms: () => agreed, acceptTerms: () => { agreed = true; return true; },
      load: () => ({ completedSheets: [0, 1] }), resumeLabel: () => "Daniel 2",
      resumeHref: () => "study.html?sheet=2", allLessonsComplete: () => false
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/pages/account/account.js"), ctx);
  await flushMicrotasks();

  byIdMap.get("terms-form").dispatchEvent({ type: "submit" });
  byIdMap.get("account-signin").dispatchEvent({ type: "click" });
  await flushMicrotasks();
  assert.equal(byIdMap.get("account-signin").disabled, true);
  assert.equal(signinLabel.textContent, "Opening sign-in…");

  winListeners.pageshow.forEach((fn) => fn({ persisted: true }));
  assert.equal(byIdMap.get("account-signin").disabled, false);
  assert.equal(signinLabel.textContent, "Continue with Google");

  signed = true;
  agreed = false;
  byIdMap.get("terms-form").dispatchEvent({ type: "submit" });
  await flushMicrotasks();
  assert.equal(continued, 1, "saveTerms calls finishReturn when already signed in");

  byIdMap.get("account-cert-name").value = "Jane Reader";
  byIdMap.get("account-cert-save").dispatchEvent({ type: "click" });
  assert.equal(store.daniel_certificate_name, "Jane Reader");
  assert.match(byIdMap.get("account-hub-cards").innerHTML, /Jane Reader/);
});

test("account.html Terms match terms.html", () => {
  const after = (lines) => lines.findIndex((s) => s.includes("acct-terms-scroll")) + 1;
  const acctLines = read("account.html").split(/\r?\n/);
  const termsLines = read("terms.html").split(/\r?\n/);
  const acct = acctLines.slice(after(acctLines), after(acctLines) + 61).map((s) => s.trim());
  const terms = termsLines.slice(after(termsLines), after(termsLines) + 61).map((s) => s.trim());
  assert.deepEqual(acct, terms);
  assert.ok(!acct.join("\n").includes("password"));
});

function makeReviewsEnv(note) {
  const byIdMap = new Map();
  const root = makeEl("section", "witnesses", byIdMap);
  const queue = makeEl("div", "witness-queue", byIdMap);
  const queueList = makeEl("div", "witness-queue-list", byIdMap);
  queue.appendChild(queueList);
  const ownReview = makeEl("div", "witness-own-review", byIdMap);
  const newCard = makeEl("div", "witness-new-card", byIdMap);
  const form = makeEl("form", "witness-form", byIdMap);
  const bodyInput = makeEl("textarea", "witness-body", byIdMap);
  const ratingInput = makeEl("input", "witness-rating", byIdMap);
  const submitBtn = makeEl("button", "witness-submit", byIdMap);
  const status = makeEl("p", "witness-status", byIdMap);
  ratingInput.value = "5";
  bodyInput.value = note;
  form.append(bodyInput, ratingInput, submitBtn);
  newCard.appendChild(form);
  root.append(queue, ownReview, newCard, status);

  const state = { surveyOk: false, inserts: 0 };
  const queueRows = [{ id: "rev-1", user_id: "u1", display_name: "Reader", body: note, rating: 5, created_at: "2026-10-20T00:00:00Z", approved: false }];
  const client = {
    rpc: () => Promise.resolve({ data: [], error: null }),
    from: () => ({
      insert: () => { state.inserts += 1; return Promise.resolve({ error: null }); },
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      select: () => ({
        eq: () => ({
          order: () => ({ limit: () => ({ maybeSingle: () => Promise.resolve({ data: queueRows[0], error: null }) }) }),
          eq: () => ({ order: () => ({ limit: () => Promise.resolve({ data: queueRows, error: null }) }) })
        })
      })
    })
  };
  const ctx = {
    console, Date, Math, Number, String, Object, Array, Promise, Error, Intl,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener() {},
    document: {
      readyState: "complete", body: makeEl("body", "body", byIdMap),
      getElementById: (id) => byIdMap.get(id) || null, querySelector: () => null,
      querySelectorAll: () => [], createElement: (tag) => makeEl(tag, "", byIdMap), addEventListener() {}
    },
    Insights: { insertSurvey: () => Promise.resolve({ ok: state.surveyOk }) },
    ScrollAuth: {
      getClient: () => client, getUser: () => ({ id: "u1", user_metadata: { given_name: "Ada" } }),
      isModerator: () => true, ready: () => Promise.resolve(), onChange() {}
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/features/review-helpers.js"), ctx);
  vm.runInContext(read("js/features/reviews.js"), ctx);
  return { byIdMap, state, queueList, newCard, form, bodyInput, submitBtn, status };
}

test("reviews.html and reviews.js keep #witness-status outside #witness-new-card, preserve surveyRetry UI, and update witness-queue-status", async () => {
  const html = read("reviews.html");
  const newCardStart = html.indexOf('id="witness-new-card"');
  const newCardEnd = html.indexOf("</div>", html.indexOf("</form>", newCardStart)) + "</div>".length;
  assert.ok(html.indexOf('id="witness-status"') > newCardEnd, "#witness-status must sit outside #witness-new-card");

  const { byIdMap, state, queueList, newCard, form, bodyInput, submitBtn, status } = makeReviewsEnv(
    "This study finally opened up Daniel 2 and Daniel 7 cleanly for our group."
  );
  await flushMicrotasks();
  await flushMicrotasks();

  form.dispatchEvent({ type: "submit" });
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(state.inserts, 1);
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, "The review saved. The survey did not send. Try again.");
  assert.equal(newCard.hidden, false, "newCard remains visible for surveyRetry");
  assert.equal(bodyInput.readOnly, true);
  assert.equal(submitBtn.textContent, "Send survey again");

  state.surveyOk = true;
  form.dispatchEvent({ type: "submit" });
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(state.inserts, 1, "surveyRetry must not re-insert review");
  assert.equal(status.textContent, "Saved. It will appear after approval.");
  assert.equal(bodyInput.readOnly, false);

  const editBtn = queueList.querySelectorAll("button").find((b) => b.textContent === "Edit");
  editBtn.dispatchEvent({ type: "click" });
  const item = editBtn.parentNode.parentNode;
  item.querySelectorAll("textarea")[0].value = "short";
  item.querySelectorAll("button").find((b) => b.textContent === "Save").dispatchEvent({ type: "click" });
  await flushMicrotasks();
  assert.ok(byIdMap.get("witness-queue-status"));
  assert.match(byIdMap.get("witness-queue-status").textContent, /40/);
  assert.equal(status.textContent, "Saved. It will appear after approval.");
});

function makeDeskEnv(idA, idB, noticeId) {
  const byIdMap = new Map();
  const body = makeEl("body", "body", byIdMap);
  const store = {};
  const state = { resolveReply: null, resolveReceipt: null };
  const client = {
    from: (t) => ({
      select() {
        const p = Promise.resolve({ data: [], error: null });
        p.order = () => ({
          limit: () => Promise.resolve({ data: t === "exhibit_notices" ? [{ id: noticeId, title: "Notice", body: "Hello", created_at: "2026-10-20T00:00:00Z" }] : [], error: null })
        });
        return p;
      },
      delete: () => ({ eq: () => Promise.resolve({ error: { message: "fail" } }) })
    }),
    rpc(name) {
      if (name === "exhibit_help_mine") {
        return Promise.resolve({
          data: [
            { id: idA, subject: "Thread A", body: "Body A", last_at: "2026-10-20T00:00:00Z", replies: 0, unread: false },
            { id: idB, subject: "Thread B", body: "Body B", last_at: "2026-10-20T00:00:00Z", replies: 0, unread: false }
          ],
          error: null
        });
      }
      if (name === "exhibit_help_thread") {
        return Promise.resolve({ data: [{ id: "m1", body: "Hi", created_at: "2026-10-20T00:00:00Z", from_operator: false }], error: null });
      }
      if (name === "exhibit_help_reply") return new Promise((r) => { state.resolveReply = r; });
      if (name === "exhibit_notice_receipt_set") return new Promise((r) => { state.resolveReceipt = r; });
      return Promise.resolve({ data: null, error: null });
    }
  };
  const ctx = {
    console, Date, Math, Number, String, Object, Array, Promise, Error, Intl, JSON,
    addEventListener() {},
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: {
      readyState: "complete", activeElement: null, body,
      getElementById: (id) => byIdMap.get(id) || null, querySelector: () => null, querySelectorAll: () => [],
      createElement(tag) {
        const el = makeEl(tag, "", byIdMap);
        if (tag === "form") {
          const origAppend = el.appendChild;
          el.appendChild = (child) => {
            origAppend(child);
            const input = child && child.children && child.children.find((c) => c.tagName === "TEXTAREA" || c.tagName === "INPUT");
            if (input && input.name) el[input.name] = input;
            return child;
          };
        }
        return el;
      },
      addEventListener() {}
    },
    ScrollAuth: { getClient: () => client, getUser: () => ({ id: "u1" }), isModerator: () => false, ready: () => Promise.resolve(), onChange() {} }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/features/desk-rows.js"), ctx);
  vm.runInContext(read("js/features/desk.js"), ctx);
  return { body, state };
}

test("desk.js resets reply drafts cleanly across threads and re-renders buttons on failure", async () => {
  const idA = "11111111-1111-4111-8111-111111111111";
  const idB = "22222222-2222-4222-8222-222222222222";
  const noticeId = "33333333-3333-4333-8333-333333333333";
  const { body, state } = makeDeskEnv(idA, idB, noticeId);
  await flushMicrotasks();
  await flushMicrotasks();

  const deskRoot = body.querySelector(".desk-root");
  const replyForm = body.querySelector(".desk-reply");
  const replyInput = replyForm.body;
  const backBtn = body.querySelectorAll("button").find((b) => b.getAttribute("data-desk") === "back");

  deskRoot.dispatchEvent({ type: "click", target: body.querySelectorAll("button").find((b) => b.getAttribute("data-id") === idA) });
  await flushMicrotasks();
  replyInput.value = "Draft A";
  deskRoot.dispatchEvent({ type: "click", target: backBtn });
  assert.equal(replyInput.value, "", "closing thread resets draft");

  deskRoot.dispatchEvent({ type: "click", target: body.querySelectorAll("button").find((b) => b.getAttribute("data-id") === idA) });
  await flushMicrotasks();
  replyInput.value = "Reply for A";
  replyForm.dispatchEvent({ type: "submit" });
  deskRoot.dispatchEvent({ type: "click", target: backBtn });
  deskRoot.dispatchEvent({ type: "click", target: body.querySelectorAll("button").find((b) => b.getAttribute("data-id") === idB) });
  await flushMicrotasks();
  replyInput.value = "Draft B";
  state.resolveReply({ error: null });
  await flushMicrotasks();
  assert.equal(replyInput.value, "Draft B", "settling reply for thread A must not wipe draft in thread B");

  const readBtn = body.querySelectorAll("button").find((b) => b.getAttribute("data-desk") === "read" && b.getAttribute("data-id") === noticeId);
  readBtn.disabled = true;
  deskRoot.dispatchEvent({ type: "click", target: readBtn });
  state.resolveReceipt({ error: { message: "fail" } });
  await flushMicrotasks();
  const refreshedReadBtn = body.querySelectorAll("button").find((b) => b.getAttribute("data-desk") === "read" && b.getAttribute("data-id") === noticeId);
  assert.equal(refreshedReadBtn.disabled, false, "failed notice state re-renders buttons after unlock");

  replyInput.value = "Stale before open";
  deskRoot.dispatchEvent({ type: "click", target: body.querySelectorAll("button").find((b) => b.getAttribute("data-id") === idA) });
  assert.equal(replyInput.value, "", "openThread resets replyForm");
});

test("onboard.js skips onKey choice interception on retry screen and non-choice buttons", async () => {
  const byIdMap = new Map();
  const body = makeEl("body", "body", byIdMap);
  const docListeners = {};
  const savedPayloads = [];
  let surveyResult = { ok: false };

  const ctx = {
    console, Date, Math, Number, String, Object, Array, Promise,
    location: { pathname: "/study.html" },
    localStorage: { getItem: () => null, setItem() {} },
    setTimeout: () => 1,
    document: {
      readyState: "complete", body,
      createElement: (tag) => makeEl(tag, "", byIdMap),
      addEventListener: (t, fn) => { docListeners[t] = fn; },
      removeEventListener: (t) => { delete docListeners[t]; }
    },
    Insights: {
      insertSurvey: (p) => { savedPayloads.push(p); return Promise.resolve(surveyResult); },
      upsertProfile: () => Promise.resolve({ ok: true }),
      track() {}
    },
    ScrollAuth: { getClient: () => null, getUser: () => null, ready: () => Promise.resolve() },
    BookOpen: { finished: Promise.resolve() }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/features/onboard.js"), ctx);
  for (let i = 0; i < 6; i += 1) await flushMicrotasks();

  const onboardRoot = byIdMap.get("onboard");
  assert.ok(onboardRoot);

  onboardRoot.dispatchEvent({ type: "click", target: onboardRoot.querySelectorAll("button")[1] });
  byIdMap.get("onboard-book").value = "Daniel";
  onboardRoot.dispatchEvent({ type: "submit", target: onboardRoot.querySelector("[data-typed]") });

  let prevented = false;
  docListeners.keydown({ key: "Enter", target: onboardRoot.querySelector("[data-back]"), preventDefault: () => { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, false, "Enter on Back button is not intercepted as a choice pick");

  onboardRoot.dispatchEvent({ type: "click", target: onboardRoot.querySelectorAll("button")[2] });
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(savedPayloads[0].responses.use, "Teaching or leading");
  const retryBtn = onboardRoot.querySelector("[data-retry]");
  assert.ok(retryBtn);

  prevented = false;
  docListeners.keydown({ key: "Enter", target: retryBtn, preventDefault: () => { prevented = true; }, stopPropagation() {} });
  assert.equal(prevented, false);

  surveyResult = { ok: true };
  onboardRoot.dispatchEvent({ type: "click", target: retryBtn });
  await flushMicrotasks();
  await flushMicrotasks();
  assert.equal(savedPayloads[1].responses.use, "Teaching or leading", "original choice preserved across retry");
});
