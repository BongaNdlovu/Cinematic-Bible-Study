import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));

function createStorage(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, String(v)]));
  return {
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => { map.clear(); }
  };
}

function createFakeDom() {
  const listeners = new Map();
  const byId = new Map();
  const makeEl = (tag) => ({
    tagName: String(tag || 'DIV').toUpperCase(),
    id: '',
    className: '',
    style: { cssText: '' },
    hidden: false,
    children: [],
    parentNode: null,
    attributes: {},
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') { this.id = String(v); byId.set(this.id, this); }
    },
    getAttribute(k) { return this.attributes[k] ?? null; },
    appendChild(child) {
      if (child.id) byId.set(child.id, child);
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }
  });
  const head = makeEl('head');
  const body = makeEl('body');
  const doc = {
    readyState: 'complete',
    visibilityState: 'visible',
    head,
    body,
    documentElement: { scrollHeight: 1000 },
    createElement: makeEl,
    getElementById: (id) => byId.get(id) || null,
    addEventListener: head.addEventListener,
    removeEventListener: head.removeEventListener,
    _emit(type, ev = {}) {
      (listeners.get(type) || []).slice().forEach((fn) => fn(ev));
    }
  };
  return { doc, listeners };
}

function makeSandbox(opts = {}) {
  const winListeners = new Map();
  const localStorage = createStorage(opts.localSeed);
  const sessionStorage = createStorage(opts.sessionSeed);
  const { doc } = createFakeDom();
  const errors = [];
  let authState = {
    user: Object.prototype.hasOwnProperty.call(opts, 'user') ? opts.user : { id: 'user-a' },
    client: opts.client || null
  };
  function FakeCustomEvent(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
  const win = {
    location: new URL(opts.url || 'https://scrollsofdaniel.com/study.html'),
    history: { replaceState() {} },
    navigator: opts.navigator || {},
    localStorage,
    sessionStorage,
    document: doc,
    CustomEvent: FakeCustomEvent,
    URL,
    URLSearchParams,
    crypto: globalThis.crypto,
    innerHeight: 800,
    scrollY: 0,
    fetch: opts.fetch || (() => Promise.resolve({ ok: true, json: async () => ({}) })),
    setTimeout: (fn, ms) => {
      const h = setTimeout(fn, ms);
      if (h && typeof h.unref === 'function') h.unref();
      return h;
    },
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    Date,
    Math,
    JSON,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(ev) {
      (winListeners.get(ev.type) || []).slice().forEach((fn) => fn(ev));
      return true;
    },
    ScrollAuth: {
      getUser: () => authState.user,
      getClient: () => authState.client,
      ready: () => Promise.resolve(),
      onChange: () => {},
      isAdmin: () => false,
      isModerator: () => false
    },
    SiteErrors: {
      show: (msg) => { errors.push(msg); },
      current: () => null,
      clear: () => {},
      setPendingSource: () => {}
    },
    SiteOps: opts.siteOps || { report: () => {}, anonId: () => 'ops-anon-1' },
    BAAuthConfig: opts.authConfig || {}
  };
  if (opts.Audio) win.Audio = opts.Audio;
  win.window = win;
  win.self = win;
  const ctx = vm.createContext(win);
  for (const file of ['js/core/core.js', ...(opts.scripts || [])]) {
    vm.runInContext(readRepo(file), ctx, { filename: file });
  }
  return {
    win,
    doc,
    localStorage,
    sessionStorage,
    errors,
    setUser(u) { authState.user = u; },
    setClient(c) { authState.client = c; }
  };
}

function makeQuery(handler) {
  const state = { filters: {}, single: false };
  const chain = {
    select(cols) { state.op = 'select'; state.cols = cols; return chain; },
    eq(k, v) { state.filters[k] = v; return chain; },
    maybeSingle() { state.single = true; return Promise.resolve(handler({ ...state })); },
    insert(rows) { return Promise.resolve(handler({ op: 'insert', rows })); },
    upsert(row) { return Promise.resolve(handler({ op: 'upsert', row })); }
  };
  return chain;
}

function parseSqlQuizRows(sql) {
  const idx = sql.indexOf('insert into public.exhibit_quiz_keys');
  assert.ok(idx >= 0, 'SQL missing insert into exhibit_quiz_keys');
  const chunk = sql.slice(idx);
  const endIdx = chunk.search(/\n\s*on conflict\b/i);
  const body = endIdx >= 0 ? chunk.slice(0, endIdx) : chunk;
  const rowRe = /\((\d+),\s*(\d+),\s*(\d+),\s*'((?:''|[^'])*)',\s*'((?:''|[^'])*)'::jsonb,\s*'((?:''|[^'])*)'\)/g;
  const unquote = (s) => s.replace(/''/g, "'");
  const rows = [];
  for (const m of body.matchAll(rowRe)) {
    rows.push({
      sitting: Number(m[1]),
      qIdx: Number(m[2]),
      correctIdx: Number(m[3]),
      correctNote: unquote(m[4]),
      diagnostics: JSON.parse(unquote(m[5])),
      explanation: unquote(m[6])
    });
  }
  return rows;
}

function parseSql010Rows(sql) {
  const rowRe = /\((\d+),\s*(\d+),\s*(\d+),\s*'((?:''|[^'])*)'\)/g;
  const map = new Map();
  for (const m of sql.matchAll(rowRe)) {
    map.set(`${m[1]}:${m[2]}`, {
      sitting: Number(m[1]),
      qIdx: Number(m[2]),
      correctIdx: Number(m[3]),
      correctNote: m[4].replace(/''/g, "'")
    });
  }
  return map;
}

test('Bug #3: journey save, clearLocal, mergeConflict, and pullAndMerge sync', async () => {
  let selectHandler = () => ({ data: null, error: null });
  const client = {
    from: () => makeQuery((q) => selectHandler(q)),
    rpc: () => Promise.resolve({ data: { status: 'ok', revision: 2 }, error: null })
  };
  const sb = makeSandbox({
    client,
    localSeed: {
      baJourney: JSON.stringify({
        completedSheets: [0, 1],
        sheet: 1,
        pathSheet: 1,
        unlocked: ['assembled'],
        seenIntro: { s0: true, s1: true },
        station: { s2: 'gold', s7: 'lion' },
        cohort: 'spring'
      })
    },
    scripts: ['js/core/journey.js', 'js/features/progress-sync.js']
  });

  const afterReset = plain(sb.win.BAJourney.save({ seenIntro: {}, station: {} }));
  assert.deepEqual(afterReset.seenIntro, {});
  assert.deepEqual(afterReset.station, { s2: null, s7: null });
  sb.win.BAJourney.save({ seenIntro: { s0: true }, station: { s2: 'gold', s7: null } });
  const afterReplace = plain(sb.win.BAJourney.save({ seenIntro: { s1: true }, station: { s2: null, s7: 'bear' } }, { replace: true }));
  assert.deepEqual(afterReplace.seenIntro, { s1: true });
  assert.deepEqual(afterReplace.station, { s2: null, s7: 'bear' });

  sb.win.ProgressSync.clearLocal();
  const cleared = plain(sb.win.BAJourney.load());
  assert.deepEqual(cleared.seenIntro, {});
  assert.deepEqual(cleared.station, { s2: null, s7: null });
  assert.equal(cleared.cohort, null);

  const mergedConflict = plain(sb.win.ProgressSync.mergeConflict(
    { journey: { sheet: 1, pathSheet: 0, unlocked: ['a'], seenIntro: { s0: true }, station: { s2: null, s7: 'lion' } } },
    { journey: { sheet: 4, pathSheet: 3, unlocked: ['b'], seenIntro: { s2: true }, station: { s2: 'silver', s7: null } }, mastery: [0, 1] }
  ));
  assert.equal(mergedConflict.journey.sheet, 4);
  assert.equal(mergedConflict.journey.pathSheet, 3);
  assert.deepEqual(mergedConflict.journey.seenIntro, { s0: true, s2: true });
  assert.deepEqual(mergedConflict.journey.station, { s2: 'silver', s7: 'lion' });
  assert.deepEqual(mergedConflict.journey.unlocked, ['b', 'a']);

  sb.localStorage.setItem('baProgressAccountId', 'user-a');
  sb.win.BAJourney.save({ sheet: 1, pathSheet: 0, seenIntro: { s0: true }, station: { s2: null, s7: null } });
  selectHandler = () => ({
    data: {
      revision: 3,
      journey: { completedSheets: [0], sheet: 2, pathSheet: 1, unlocked: ['head'], seenIntro: { s1: true }, station: { s2: 'gold', s7: null } },
      mastery: [0]
    },
    error: null
  });
  await sb.win.ProgressSync.pullAndMerge();
  const postMerge = plain(sb.win.BAJourney.load());
  assert.deepEqual(postMerge.seenIntro, { s1: true, s0: true });
  assert.deepEqual(postMerge.station, { s2: 'gold', s7: null });

  sb.setUser({ id: 'user-b' });
  selectHandler = () => ({
    data: { revision: 1, journey: { completedSheets: [], sheet: 0, pathSheet: -1, unlocked: [], seenIntro: {}, station: {} }, mastery: [] },
    error: null
  });
  await sb.win.ProgressSync.pullAndMerge();
  assert.deepEqual(plain(sb.win.BAJourney.load()).seenIntro, {});
  assert.deepEqual(plain(sb.win.BAJourney.load()).station, { s2: null, s7: null });
});

test('Bug #3: progress-sync settleSave aborts via accountMoved(uid) & writes conflict unlocked/seenIntro/station', async () => {
  let resolveRpc;
  const client = {
    from: () => makeQuery(() => ({ data: { revision: 1, journey: {}, mastery: [] }, error: null })),
    rpc: () => new Promise((r) => { resolveRpc = r; })
  };
  const sb = makeSandbox({
    client,
    localSeed: {
      baProgressAccountId: 'user-a',
      baJourney: JSON.stringify({ completedSheets: [0], sheet: 2, unlocked: ['stay'], seenIntro: { keep: true } })
    },
    scripts: ['js/core/journey.js', 'js/features/progress-sync.js']
  });

  const conflictPush = sb.win.ProgressSync.pushNow();
  resolveRpc({
    data: {
      status: 'conflict',
      revision: 4,
      row: { journey: { completedSheets: [0, 1], unlocked: ['cloud-item'], seenIntro: { s3: true }, station: { s2: 'bronze', s7: null } }, mastery: [0, 1] }
    },
    error: null
  });
  await conflictPush;
  const merged = plain(sb.win.BAJourney.load());
  assert.ok(merged.unlocked.includes('cloud-item'));
  assert.equal(merged.seenIntro.s3, true);
  assert.equal(merged.station.s2, 'bronze');

  sb.localStorage.setItem('baLastPushAt', '0');
  sb.sessionStorage.setItem('baLastPushAt', '0');
  const sb2 = makeSandbox({
    client,
    localSeed: {
      baProgressAccountId: 'user-a',
      baJourney: JSON.stringify({ completedSheets: [0], sheet: 2, unlocked: ['stay'], seenIntro: { keep: true } })
    },
    scripts: ['js/core/journey.js', 'js/features/progress-sync.js']
  });
  const stalePush = sb2.win.ProgressSync.pushNow();
  sb2.setUser({ id: 'user-other' });
  resolveRpc({
    data: {
      status: 'conflict',
      revision: 99,
      row: { journey: { completedSheets: [0, 1, 2], unlocked: ['leak'], seenIntro: { leak: true } }, mastery: [0, 1, 2] }
    },
    error: null
  });
  const res = await stalePush;
  assert.equal(res, null);
  assert.equal(sb2.win.BAJourney.load().seenIntro.leak, undefined);
});

test('Bug #3: progress-sync flushNow waits out PUSH_GAP_MS cooldown & clearLocal cancels', async () => {
  let pushed = 0;
  const recent = Date.now() - 5920;
  const client = {
    from: () => makeQuery(() => ({ data: null, error: null })),
    rpc: () => {
      pushed += 1;
      return Promise.resolve({ data: { status: 'ok', revision: 7 }, error: null });
    }
  };
  const sb = makeSandbox({
    client,
    localSeed: {
      baProgressAccountId: 'user-a',
      baJourney: JSON.stringify({ completedSheets: [0], sheet: 1, pathSheet: 0 }),
      baProgressOutbox: JSON.stringify({ payload: { mastery: [0] }, expectedRevision: 1 }),
      baLastPushAt: String(recent)
    },
    sessionSeed: { baLastPushAt: String(recent) },
    scripts: ['js/core/journey.js', 'js/features/progress-sync.js']
  });
  const keepAlive = setInterval(() => {}, 1000);
  let flushRes;
  try {
    flushRes = await sb.win.ProgressSync.flushNow();
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(pushed, 1);
  assert.equal(flushRes.revision, 7);

  const freshRecent = Date.now() - 200;
  sb.localStorage.setItem('baLastPushAt', String(freshRecent));
  sb.sessionStorage.setItem('baLastPushAt', String(freshRecent));
  sb.localStorage.setItem('baProgressOutbox', JSON.stringify({ payload: { mastery: [0] }, expectedRevision: 7 }));
  const cancelledPromise = sb.win.ProgressSync.flushNow();
  sb.win.ProgressSync.clearLocal();
  const cancelledRes = await cancelledPromise;
  assert.equal(cancelledRes, null);
  assert.equal(pushed, 1);
});

test('Bug #3: study-sync moved() guards after upsert & flushNow waits out PUSH_GAP_MS', async () => {
  let upsertResolver = null;
  let upsertCalls = 0;
  const client = {
    from: () => makeQuery((q) => {
      if (q.op === 'select') return { data: { notes: { '0': { body: 'initial', updatedAt: 100 } }, bookmarks: [] }, error: null };
      upsertCalls += 1;
      return new Promise((resolve, reject) => { upsertResolver = { resolve, reject }; });
    })
  };
  const sb = makeSandbox({
    client,
    localSeed: { baStudySyncAccountId: 'user-a', 'baNote-0': 'initial', baNoteTimes: '{"0":100}' },
    scripts: ['js/features/study-sync.js']
  });
  await sb.win.StudySync.pullAndMerge();

  sb.localStorage.setItem('baStudySyncOutbox', JSON.stringify({ at: Date.now() }));
  const pushErrPromise = sb.win.StudySync.pushNow();
  await new Promise((r) => setTimeout(r, 10));
  sb.setUser({ id: 'user-b' });
  upsertResolver.resolve({ error: { message: 'boom' } });
  assert.equal(await pushErrPromise, null);
  assert.equal(sb.errors.length, 0);

  sb.localStorage.setItem('baStudySyncAccountId', 'user-b');
  await sb.win.StudySync.pullAndMerge();
  sb.localStorage.setItem('baStudySyncOutbox', JSON.stringify({ at: Date.now() }));
  const pushRejPromise = sb.win.StudySync.pushNow();
  await new Promise((r) => setTimeout(r, 10));
  sb.setUser(null);
  upsertResolver.reject(new Error('network_down'));
  assert.equal(await pushRejPromise, null);
  assert.equal(sb.errors.length, 0);

  const sbWait = makeSandbox({
    client,
    localSeed: {
      baStudySyncAccountId: 'user-a',
      'baNote-0': 'initial',
      baNoteTimes: '{"0":100}',
      baStudySyncLastPushAt: String(Date.now() - 5920)
    },
    scripts: ['js/features/study-sync.js']
  });
  await sbWait.win.StudySync.pullAndMerge();
  sbWait.localStorage.setItem('baStudySyncOutbox', JSON.stringify({ at: Date.now() }));
  const beforeCalls = upsertCalls;
  const flushPromise = sbWait.win.StudySync.flushNow();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(upsertCalls, beforeCalls + 1);
  upsertResolver.resolve({ error: null });
  const flushOut = await flushPromise;
  assert.ok(flushOut && typeof flushOut === 'object');
});

test('Bugs #20, #42: consent rejection & analytics bootCards clear insights storage', () => {
  const sb = makeSandbox({
    user: null,
    localSeed: {
      sodConsent: JSON.stringify({ v: 1, analytics: false, ts: 1 }),
      baInsightsQueue: '[{"event":"x"}]',
      baInsightsAnon: 'anon-stale',
      unrelatedKey: 'keep-me'
    },
    sessionSeed: { baInsightsSession: 'sess-stale' },
    scripts: ['js/core/consent.js', 'js/features/analytics.js']
  });
  assert.equal(sb.localStorage.getItem('baInsightsQueue'), null);
  assert.equal(sb.localStorage.getItem('baInsightsAnon'), null);
  assert.equal(sb.sessionStorage.getItem('baInsightsSession'), null);
  assert.equal(sb.localStorage.getItem('unrelatedKey'), 'keep-me');

  sb.localStorage.setItem('baInsightsQueue', '[{"event":"y"}]');
  sb.localStorage.setItem('baInsightsAnon', 'anon-2');
  sb.sessionStorage.setItem('baInsightsSession', 'sess-2');
  sb.win.SODConsent.set({ analytics: false });
  assert.equal(sb.localStorage.getItem('baInsightsQueue'), null);
  assert.equal(sb.localStorage.getItem('baInsightsAnon'), null);
  assert.equal(sb.sessionStorage.getItem('baInsightsSession'), null);
});

test('Bugs #20, #42: analytics ensureOwnCode bails on error and flush keeps mid-flight items & checks consent', async () => {
  let profileUpserts = 0;
  let resolveInsert;
  const client = {
    from() {
      return {
        select() { return { eq() { return { maybeSingle: () => Promise.resolve({ data: null, error: { message: 'db_down' } }) }; } }; },
        upsert() { profileUpserts += 1; return Promise.resolve({ error: null }); },
        insert() { return new Promise((r) => { resolveInsert = r; }); }
      };
    }
  };
  const sb = makeSandbox({
    client,
    localSeed: { sodConsent: JSON.stringify({ v: 1, analytics: true, ts: 1 }), baReferredBy: 'friend-1', baProfileAsked: '1' },
    scripts: ['js/core/consent.js', 'js/features/analytics.js']
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(profileUpserts, 0);
  assert.equal(sb.localStorage.getItem('baRefCode'), null);
  assert.equal(sb.localStorage.getItem('baReferredBy'), 'friend-1');

  for (let i = 0; i < 200; i += 1) sb.win.Insights.track('ev_' + i, 0);
  const firstFlush = sb.win.Insights.flush();
  sb.win.Insights.track('mid_flight_item', 0);
  resolveInsert({ error: null });
  await firstFlush;
  const remaining = JSON.parse(sb.localStorage.getItem('baInsightsQueue'));
  assert.ok(remaining.some((item) => item.event === 'ev_10'));
  assert.ok(remaining.some((item) => item.event === 'mid_flight_item'));
  assert.equal(remaining.length, 191);

  const secondFlush = sb.win.Insights.flush();
  sb.win.SODConsent.set({ analytics: false });
  resolveInsert({ error: null });
  await secondFlush;
  assert.equal(sb.localStorage.getItem('baInsightsQueue'), null);
});

test('Bug #42: ops.js flush preserves mid-flight items across MAX_QUEUE', async () => {
  let resolveOps;
  const client = { from: () => ({ insert: () => new Promise((r) => { resolveOps = r; }) }) };
  const seeded = Array.from({ length: 20 }, (_, i) => ({
    event: 'save_failed',
    reason: 'r_' + i,
    page: '/study.html',
    ms: null,
    cause: ''
  }));
  const sb = makeSandbox({
    client,
    user: { id: 'u1' },
    sessionSeed: { baOpsQueue: JSON.stringify(seeded) },
    scripts: ['js/core/ops.js']
  });
  const opsFlush = sb.win.SiteOps.flush();
  sb.win.SiteOps.report('save_failed', 'ops_mid_flight');
  resolveOps({ error: null });
  await opsFlush;
  const opsQ = JSON.parse(sb.sessionStorage.getItem('baOpsQueue'));
  assert.ok(opsQ.some((item) => item.reason === 'r_10'));
  assert.ok(opsQ.some((item) => item.reason === 'ops_mid_flight'));
  assert.equal(opsQ.length, 11);
});

test('Bug #21: human-pass removes widgetId, catches render throw, re-checks guestIds after pending', async () => {
  const removedIds = [];
  let renderCalls = 0;
  let throwRender = true;
  let grantCalls = 0;
  let dynamicAnon = 'anon-first-1234';
  const sb = makeSandbox({
    user: null,
    authConfig: { turnstileSiteKey: 'site-key-123' },
    siteOps: { anonId: () => dynamicAnon },
    fetch: async () => {
      grantCalls += 1;
      return { ok: true, json: async () => ({ ok: true, until: new Date(Date.now() + 600000).toISOString() }) };
    },
    scripts: ['js/core/human-pass.js']
  });
  sb.win.turnstile = {
    render(_box, opts) {
      renderCalls += 1;
      if (throwRender) throw new Error('render_boom');
      const id = 'wid-' + renderCalls;
      if (renderCalls === 2) {
        dynamicAnon = 'anon-second-5678';
        setTimeout(() => opts.callback('tok-1'), 5);
      } else {
        setTimeout(() => opts.callback('tok-2'), 5);
      }
      return id;
    },
    remove(id) { removedIds.push(id); }
  };
  assert.equal(await sb.win.HumanPass.ready(), false);
  assert.equal(sb.doc.body.children.length, 0);

  throwRender = false;
  const results = await Promise.all([sb.win.HumanPass.ready(), sb.win.HumanPass.ready()]);
  assert.deepEqual(results, [true, true]);
  assert.deepEqual(removedIds, ['wid-2', 'wid-3']);
  assert.equal(grantCalls, 2);
});

test('Bug #46: ui-sound skips prime when off, mutes during warmup, lazily primes on enable', async () => {
  const createdAudio = [];
  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.muted = false;
      this.paused = true;
      this.ended = false;
      this.currentTime = 0;
      this.volume = 1;
      this.mutedAtPlay = null;
      createdAudio.push(this);
    }
    play() {
      this.mutedAtPlay = this.muted;
      return createdAudio.length % 2 === 1 ? Promise.resolve() : Promise.reject(new Error('blocked'));
    }
    pause() { this.paused = true; }
  }
  const sb = makeSandbox({ Audio: FakeAudio, localSeed: { baUiSound: 'off' }, scripts: ['js/features/ui-sound.js'] });
  sb.doc._emit('pointerdown');
  assert.equal(createdAudio.length, 0);
  sb.win.UiSound.enabled = true;
  assert.equal(createdAudio.length, 2);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(createdAudio[0].mutedAtPlay, true);
  assert.equal(createdAudio[1].mutedAtPlay, true);
  assert.equal(createdAudio[0].muted, false);
  assert.equal(createdAudio[1].muted, false);
});

test('Bugs #5, #19: _middleware.js reportEdge RPC, allowed !res.ok, and cspDirective > 2048/32768', async () => {
  const { onRequest } = await import('../../functions/_middleware.js');
  const calls = [];
  const origFetch = globalThis.fetch;
  const origNow = Date.now;
  let fakeNow = origNow();
  Date.now = () => fakeNow;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(null, { status: 204 });
  };
  try {
    const res503 = await onRequest({
      request: new Request('https://scrollsofdaniel.com/study', { method: 'POST', headers: { 'cf-connecting-ip': '1.2.3.4' } }),
      env: {
        HUMAN_PASS_KEY: 'secret-edge-key',
        RATE_GATE: { idFromName: () => 'gate-1', get: () => ({ fetch: async () => new Response('oops', { status: 500 }) }) }
      },
      waitUntil: () => {},
      next: async () => new Response('ok')
    });
    assert.equal(res503.status, 503);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith('/rest/v1/rpc/exhibit_report_edge'));
    const body1 = JSON.parse(calls[0].init.body);
    assert.equal(body1.p_page, '/study');
    assert.equal(body1.p_reason, 'limit_unavailable');
    assert.equal(body1.p_key, 'secret-edge-key');

    calls.length = 0;
    const allowGate = { idFromName: () => 'gate-allow', get: () => ({ fetch: async () => Response.json({ ok: true }) }) };
    const bigCsp = JSON.stringify({
      'csp-report': { 'blocked-uri': 'https://example.com/' + 'a'.repeat(2400), 'violated-directive': 'img-src' }
    });
    const cspRes1 = await onRequest({
      request: new Request('https://scrollsofdaniel.com/csp-report', {
        method: 'POST',
        headers: { 'content-type': 'application/csp-report' },
        body: bigCsp
      }),
      env: { HUMAN_PASS_KEY: 'secret-edge-key', RATE_GATE: allowGate },
      waitUntil: () => {},
      next: async () => new Response('ok')
    });
    assert.equal(cspRes1.status, 204);
    assert.equal(JSON.parse(calls[0].init.body).p_reason, 'img-src');

    calls.length = 0;
    fakeNow += 15000;
    const hugeCsp = '{"csp-report":{"effective-directive":"frame-ancestors","extra":"' + 'x'.repeat(35000) + '"}}';
    const cspRes2 = await onRequest({
      request: new Request('https://scrollsofdaniel.com/csp-report', {
        method: 'POST',
        headers: { 'content-type': 'application/csp-report' },
        body: hugeCsp
      }),
      env: { RATE_GATE: allowGate },
      waitUntil: () => {},
      next: async () => new Response('ok')
    });
    assert.equal(cspRes2.status, 204);
    assert.ok(calls[0].url.endsWith('/rest/v1/exhibit_events'));
    assert.equal(JSON.parse(calls[0].init.body).detail.reason, 'frame-ancestors');
  } finally {
    Date.now = origNow;
    globalThis.fetch = origFetch;
  }
});

test('Bug #1: scrub_quiz_keys strips correct, explanation, diagnostics and emits verify_quiz_answer', async () => {
  const { scrubQuizSource, loadSheetsData } = await import('../../tools/audit/scrub_quiz_keys.mjs');
  const fixture = `window.sheetsData = [
  {
    "title": "Test Sitting",
    "quizzes": [
      {
        "q": "Question?",
        "options": ["A", "B", "C", "D"],
        "correct": 2,
        "explanation": "Full explanation.",
        "diagnostics": ["Wrong A", "Wrong B", "", "Wrong D"]
      }
    ]
  }
];`;
  const { scrubbed, quizzes, sql } = scrubQuizSource(fixture);
  const parsedScrub = loadSheetsData(scrubbed);
  assert.equal(quizzes.length, 1);
  assert.equal('correct' in parsedScrub[0].quizzes[0], false);
  assert.equal('explanation' in parsedScrub[0].quizzes[0], false);
  assert.equal('diagnostics' in parsedScrub[0].quizzes[0], false);
  assert.ok(sql.includes("exhibit_take_slot('quiz', 60, interval '1 minute')"));
  assert.ok(sql.includes("'explanation', case when v_correct then v_key.explanation else '' end"));
  assert.ok(sql.includes("'diagnostic', case when not v_correct then coalesce(v_key.diagnostics ->> p_chosen, '') else '' end"));
});

test('Bugs #1, #4, #5, #43: SQL migrations 001, 002, 011, 029, 030 invariants and all 55 quiz rows', async () => {
  const { loadSheetsData } = await import('../../tools/audit/scrub_quiz_keys.mjs');
  const stripComments = (s) => s.replace(/^--.*$/gm, '').trim();
  const sql001 = readRepo('db/migrations/001-reviews.sql');
  const sql002 = readRepo('db/migrations/002-progress.sql');
  const sql010 = readRepo('db/migrations/010-quiz-integrity.sql');
  const sql011 = readRepo('db/migrations/011-pending-migrations.sql');
  const sql029 = readRepo('db/migrations/029-audit-fixes-2026-11.sql');
  const sql030 = readRepo('db/migrations/030-drop-edge-rate-limit-bypass.sql');

  assert.match(sql001, /exhibit_reviews_force_pending\(\)[\s\S]*set search_path = public/i);
  assert.match(sql002, /to_regclass\('public\.exhibit_study_data'\) is not null/i);

  const map010 = parseSql010Rows(sql010);
  const map011 = parseSql010Rows(sql011);
  for (const k of ['3:4', '4:0', '10:1']) {
    assert.deepEqual(map011.get(k), map010.get(k), `011 row ${k} mismatch with 010`);
  }
  assert.ok(sql011.includes("perform public.exhibit_take_slot('quiz', 60, interval '1 minute');"));

  assert.match(stripComments(sql029), /^begin;[\s\S]+commit;$/i);
  const liveSheets = loadSheetsData(readRepo('js/content/sheets-data.js'));
  const rows029 = parseSqlQuizRows(sql029);
  assert.equal(rows029.length, 55);
  assert.equal(map010.size, 55);
  for (const r of rows029) {
    const k = `${r.sitting}:${r.qIdx}`;
    const ref010 = map010.get(k);
    assert.ok(ref010, `Missing ${k} in 010`);
    assert.equal(r.correctIdx, ref010.correctIdx, `${k} correctIdx`);
    assert.equal(r.correctNote, ref010.correctNote, `${k} correctNote`);
    const q = liveSheets[r.sitting]?.quizzes?.[r.qIdx];
    assert.ok(q, `Missing ${k} in sheets-data.js`);
    assert.equal('diagnostics' in q || 'explanation' in q || 'correct' in q, false, `${k} sheets-data.js still ships a key field`);
    assert.equal(r.diagnostics.length, q.options.length, `${k} diagnostics align with options`);
    r.diagnostics.forEach((d, i) => {
      if (i === r.correctIdx) assert.equal(d, '', `${k} correct slot must be blank`);
      else assert.match(d, /^Misconception: \S/, `${k} wrong slot ${i} needs a misconception note`);
    });
    assert.ok(r.explanation.length > 0, `${k} empty explanation`);
  }

  assert.ok(sql029.includes("perform public.exhibit_take_slot('quiz', 60, interval '1 minute');"));
  assert.ok(sql029.includes("'correct_idx', case when v_correct then v_key.correct_idx end,"));
  assert.ok(sql029.includes("'explanation', case when v_correct then v_key.explanation else '' end,"));
  assert.ok(sql029.includes("'diagnostic', case when not v_correct then coalesce(v_key.diagnostics ->> p_chosen, '') else '' end"));
  assert.equal(/exhibit_delete_my_account|site_notices/i.test(sql029), false);
  assert.match(sql029, /create index if not exists exhibit_notices_author_idx\s+on public\.exhibit_notices \(author_id\)/i);
  assert.match(sql029, /create or replace function public\.exhibit_report_edge\(/i);
  assert.match(sql029, /grant execute on function public\.exhibit_report_edge\([^)]*\) to anon;/i);
  assert.match(sql029, /revoke all on function public\.is_review_moderator\(\) from public, anon;/i);
  assert.match(sql029, /grant execute on function public\.is_review_moderator\(\) to authenticated;/i);
  assert.match(sql029, /current_setting\('exhibit\.edge_report', true\), ''\) = '1'/i);
  assert.match(sql029, /new\.event = 'rate_limited' and new\.anon_id = 'edge-rate-limit'/i);
  const rawUidUses = stripComments(sql029).replace(/\(select auth\.uid\(\)\)/gi, '');
  const policySection = rawUidUses.slice(rawUidUses.indexOf('create index if not exists exhibit_notices_author_idx'));
  assert.equal(/\bauth\.uid\(\)/i.test(policySection), false);

  assert.match(stripComments(sql030), /^begin;[\s\S]+commit;$/i);
  assert.match(sql030, /create or replace function public\.exhibit_require_human_pass\(\)/i);
  assert.match(sql030, /current_setting\('exhibit\.edge_report', true\), ''\) = '1'/i);
  assert.equal(/edge-rate-limit/i.test(stripComments(sql030)), false);
});
