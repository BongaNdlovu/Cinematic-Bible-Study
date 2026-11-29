import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const noop = () => {};

function memoryStorage(seed = {}, opts = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, String(v)]));
  return {
    getItem(k) {
      if (opts.throwOnGet) throw new Error("storage blocked");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (opts.throwOnSet) throw new Error("storage blocked");
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

function makeTimerTracker() {
  const tos = new Set();
  const ivs = new Set();
  return {
    setTimeout(fn, ms, ...a) { const id = setTimeout(() => { tos.delete(id); fn(...a); }, ms); tos.add(id); return id; },
    clearTimeout(id) { tos.delete(id); clearTimeout(id); },
    setInterval(fn, ms, ...a) { const id = setInterval(fn, ms, ...a); ivs.add(id); return id; },
    clearInterval(id) { ivs.delete(id); clearInterval(id); },
    cleanup() { tos.forEach(clearTimeout); ivs.forEach(clearInterval); tos.clear(); ivs.clear(); }
  };
}

function makeClassList(el) {
  const set = new Set();
  return {
    add(...cls) { cls.forEach((c) => c && set.add(c)); el._className = [...set].join(" "); },
    remove(...cls) { cls.forEach((c) => set.delete(c)); el._className = [...set].join(" "); },
    toggle(c, force) {
      const on = force === undefined ? !set.has(c) : !!force;
      if (on) set.add(c); else set.delete(c);
      el._className = [...set].join(" ");
      return on;
    },
    contains: (c) => set.has(c),
    _sync(str) { set.clear(); String(str || "").split(/\s+/).filter(Boolean).forEach((c) => set.add(c)); }
  };
}

function attachDomTree(el, makeElFn) {
  el.appendChild = (c) => { if (!c) return c; c.parentNode = el; el.children.push(c); el.childNodes.push(c); return c; };
  el.insertBefore = (c, ref) => {
    if (!c) return c;
    c.parentNode = el;
    const i = ref ? el.childNodes.indexOf(ref) : -1;
    if (i >= 0) {
      el.childNodes.splice(i, 0, c);
      el.children.splice(Math.max(0, el.children.indexOf(ref)), 0, c);
    } else { el.childNodes.push(c); el.children.push(c); }
    return c;
  };
  el.removeChild = (c) => {
    const i = el.childNodes.indexOf(c); if (i >= 0) el.childNodes.splice(i, 1);
    const j = el.children.indexOf(c); if (j >= 0) el.children.splice(j, 1);
    if (c) c.parentNode = null;
    return c;
  };
  el.remove = () => { if (el.parentNode) el.parentNode.removeChild(el); };
  el.contains = (o) => { for (let c = o; c; c = c.parentNode) if (c === el) return true; return false; };
  Object.defineProperty(el, "innerHTML", {
    configurable: true,
    get: () => el._innerHTML,
    set(v) {
      el._innerHTML = String(v || "");
      el._idMap = {};
      el._innerHTML.replace(/<([a-z0-9-]+)\b[^>]*\bid=["']([^"']+)["']/gi, (_m, tag, id) => {
        const sub = makeElFn(tag);
        sub.id = id;
        sub.parentNode = el;
        el._idMap[id] = sub;
        el._queryMap["#" + id] = sub;
        return "";
      });
    }
  });
}

function makeEl(tag = "div") {
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    nodeType: 1, tagName: String(tag).toUpperCase(), _className: "",
    get className() { return el._className; },
    set className(v) { el._className = String(v || ""); el.classList._sync(el._className); },
    get parentElement() { return el.parentNode; },
    get firstChild() { return el.childNodes[0] || null; },
    style: { setProperty(k, v) { this[k] = String(v); }, removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] || ""; } },
    dataset: {}, children: [], childNodes: [], parentNode: null,
    hidden: false, disabled: false, tabIndex: -1, value: "", textContent: "", innerText: "", _innerHTML: "",
    scrollWidth: 0, clientWidth: 0, scrollHeight: 100, scrollLeft: 0, scrollTop: 0, offsetHeight: 40,
    setAttribute(k, v) { attrs.set(k, String(v)); if (k === "id") el.id = String(v); if (k === "class") el.className = String(v); if (k === "hidden") el.hidden = true; },
    getAttribute: (k) => (k === "class" ? el._className : (attrs.has(k) ? attrs.get(k) : null)),
    hasAttribute: (k) => attrs.has(k),
    removeAttribute(k) { attrs.delete(k); if (k === "hidden") el.hidden = false; },
    addEventListener(t, fn) { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
    removeEventListener(t, fn) { const l = listeners.get(t); const i = l ? l.indexOf(fn) : -1; if (i >= 0) l.splice(i, 1); },
    dispatchEvent(ev) {
      const e = ev && typeof ev === "object" ? ev : { type: String(ev) };
      e.target = e.target || el;
      e.preventDefault = e.preventDefault || noop;
      e.stopPropagation = e.stopPropagation || noop;
      for (const fn of (listeners.get(e.type) || []).slice()) fn(e);
      return true;
    },
    click() { el.dispatchEvent({ type: "click" }); },
    focus() {}, select() {},
    closest(sel) {
      const toks = String(sel).split(",").map((s) => s.trim()).filter(Boolean);
      for (let c = el; c; c = c.parentNode) {
        if (toks.some((t) => (t.startsWith(".") ? c.classList?.contains(t.slice(1)) : (t.startsWith("#") ? c.id === t.slice(1) : c.tagName?.toLowerCase() === t.toLowerCase())))) return c;
      }
      return null;
    },
    matches(sel) { return el.closest(sel) === el; },
    getClientRects: () => [{ left: 0, right: 100, width: 100 }],
    getBoundingClientRect: () => ({ left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 }),
    querySelector(sel) {
      if (el._queryMap?.[sel]) return el._queryMap[sel];
      if (sel.startsWith(".") && el.classList.contains(sel.slice(1))) return el;
      for (const ch of el.children) { const r = ch.querySelector?.(sel); if (r) return r; }
      return null;
    },
    querySelectorAll: () => [],
    _listeners: listeners, _queryMap: {}, _idMap: {}
  };
  el.classList = makeClassList(el);
  attachDomTree(el, makeEl);
  return el;
}

function makeDocument() {
  const docListeners = new Map();
  const body = makeEl("body");
  const documentElement = makeEl("html");
  const walkId = (node, id) => {
    if (!node) return null;
    if (node.id === id) return node;
    if (node._idMap?.[id]) return node._idMap[id];
    for (const c of node.children || []) { const h = walkId(c, id); if (h) return h; }
    return null;
  };
  return {
    readyState: "complete", hidden: false, visibilityState: "visible",
    fullscreenElement: null, activeElement: body, body, documentElement,
    head: makeEl("head"), fonts: null, _listeners: docListeners, _queryAllMap: new Map(),
    createElement: (tag) => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
    createDocumentFragment: () => makeEl("fragment"),
    getElementById: (id) => walkId(body, id),
    querySelector(sel) { return sel.startsWith("#") ? this.getElementById(sel.slice(1)) : this._queryAllMap.get(sel)?.[0] || null; },
    querySelectorAll(sel) { return this._queryAllMap.get(sel) || []; },
    addEventListener(t, fn) { if (!docListeners.has(t)) docListeners.set(t, []); docListeners.get(t).push(fn); },
    removeEventListener(t, fn) { const l = docListeners.get(t); const i = l ? l.indexOf(fn) : -1; if (i >= 0) l.splice(i, 1); },
    dispatchEvent(ev) {
      const e = ev && typeof ev === "object" ? ev : { type: String(ev) };
      e.preventDefault = e.preventDefault || noop;
      e.stopPropagation = e.stopPropagation || noop;
      for (const fn of (docListeners.get(e.type) || []).slice()) fn(e);
      return true;
    }
  };
}

function loadEsModule(rel, bindings = {}, globals = {}) {
  const raw = read(rel);
  const autoStubs = {};
  for (const m of raw.matchAll(/^\s*import\s+\{([^}]+)\}\s+from\s+['"][^'"]+['"];?/gm)) {
    for (const part of m[1].split(",")) {
      const name = (part.split(/\s+as\s+/)[1] || part).trim();
      if (name && !(name in bindings)) autoStubs[name] = noop;
    }
  }
  let code = raw.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, "");
  const exported = [];
  code = code.replace(/^\s*export\s+async\s+function\s+([A-Za-z0-9_$]+)/gm, (_, n) => { exported.push(n); return "async function " + n; });
  code = code.replace(/^\s*export\s+function\s+([A-Za-z0-9_$]+)/gm, (_, n) => { exported.push(n); return "function " + n; });
  code = code.replace(/^\s*export\s+(const|let|var)\s+([A-Za-z0-9_$]+)/gm, (_, kw, n) => { exported.push(n); return kw + " " + n; });
  const getterObj = exported.map((n) => `get ${n}() { return ${n}; }, set ${n}(v) { ${n} = v; }`).join(", ");
  const wrapped = `(function() {\n${code}\nreturn { ${getterObj} };\n})()`;
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    URL, URLSearchParams, CustomEvent: function CustomEvent(t, d) { this.type = t; this.detail = d && d.detail; },
    Promise, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON,
    ...autoStubs, ...bindings, ...globals
  };
  if (!ctx.window) ctx.window = ctx;
  vm.createContext(ctx);
  return { mod: vm.runInContext(wrapped, ctx), ctx };
}

test("Bug #1 & #7: sheets-data.js and sheets/* strip diagnostics and explanation, and Sheet 2 spotlights next-sheet-btn", () => {
  const sCtx = { window: {} };
  vm.createContext(sCtx);
  vm.runInContext(read("js/content/sheets-data.js"), sCtx);
  const sheets = sCtx.window.sheetsData;
  assert.equal(sheets.length, 11);
  assert.equal(sheets[2].guide.end.spotlight, "next-sheet-btn");
  let count = 0;
  sheets.forEach((s, si) => {
    assert.equal(s.quizzes.length, 5);
    s.quizzes.forEach((q, qi) => {
      count += 1;
      for (const k of ["correct", "diagnostics", "explanation"]) assert.equal(k in q, false, `sitting ${si}/${qi} has ${k}`);
    });
  });
  assert.equal(count, 55);

  const putCalls = [];
  const chunkCtx = { window: { StudySheets: { put: (i, data) => putCalls.push({ i, data }) } } };
  vm.createContext(chunkCtx);
  for (let i = 0; i <= 10; i++) vm.runInContext(read(`js/content/sheets/sheet-${i}.js`), chunkCtx);
  assert.equal(putCalls.length, 11);
  putCalls.forEach(({ i, data }) => {
    data.quizzes.forEach((q, qi) => {
      for (const k of ["correct", "diagnostics", "explanation"]) assert.equal(k in q, false, `sheet-${i}.js q${qi} has ${k}`);
    });
  });
  assert.equal(putCalls[2].data.guide.end.spotlight, "next-sheet-btn");
});

test("Bug #1: quiz-gate.js returns explanation and diagnostic from RPC and detects rate_limit", async () => {
  let reply = { data: { correct: true, correct_idx: 1, note: "Note!", explanation: "Server exp.", diagnostic: "" }, error: null };
  const win = {
    location: { hostname: "example.com" }, localStorage: memoryStorage(),
    ScrollAuth: { getUser: () => ({ id: "u1" }), getClient: () => ({ rpc: () => Promise.resolve(reply) }) }
  };
  const ctx = { window: win, localStorage: win.localStorage, location: win.location, Promise, Number, String };
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/pages/study/quiz-gate.js"), ctx);

  assert.deepEqual({ ...(await win.QuizGate.verify(0, 0, 1)) }, { ok: true, correct: true, correctIdx: 1, note: "Note!", explanation: "Server exp.", diagnostic: "" });
  reply = { data: { correct: false, correct_idx: null, note: "", explanation: "", diagnostic: "Wrong reason." }, error: null };
  assert.deepEqual({ ...(await win.QuizGate.verify(0, 0, 2)) }, { ok: true, correct: false, correctIdx: null, note: "", explanation: "", diagnostic: "Wrong reason." });
  reply = { data: null, error: { message: "rate_limit" } };
  assert.deepEqual({ ...(await win.QuizGate.verify(0, 0, 2)) }, { ok: false, error: "rate_limit" });
});

test("Bug #1 & #44: quiz.js consumes explanation/diagnostic without 'undefined' and guards .catch() on stale sheets", async () => {
  const doc = makeDocument();
  const card = makeEl("div"); card.id = "q-card-0";
  const opt0 = makeEl("button"); opt0.id = "q-0-opt-0";
  const opt1 = makeEl("button"); opt1.id = "q-0-opt-1";
  const fb = makeEl("div"); fb.id = "q-0-feedback";
  [opt0, opt1, fb].forEach((c) => card.appendChild(c));
  doc.body.appendChild(card);

  let rejectVerify;
  const win = { document: doc, location: { pathname: "/study.html", search: "?sheet=0" }, QuizGate: { verify: () => new Promise((_res, rej) => { rejectVerify = rej; }) } };
  const state = {
    currentSheetIndex: 0, sheetLoadTicket: 1,
    escapeStudy: (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    sheetQuizComplete: () => false, sittingVisited: { study: true, tasks: false }
  };
  const { mod: quiz } = loadEsModule("js/pages/study/quiz.js", state, {
    window: win, document: doc, location: win.location, sheetsData: [{ quizzes: [{ options: ["A", "B"] }] }]
  });

  const qData = { options: ["A", "B"] };
  quiz.paintQuizOutcome(0, 0, 0, true, qData, { note: "N", explanation: "Server <exp>", diagnostic: "" }, card);
  assert.ok(fb.innerHTML.includes("Server &lt;exp&gt;"));
  assert.equal(fb.innerHTML.includes("undefined"), false);
  quiz.paintQuizOutcome(0, 1, -1, false, qData, { note: "", explanation: "", diagnostic: "Misconception" }, card);
  assert.ok(fb.innerHTML.includes("Misconception"));
  assert.equal(fb.innerHTML.includes("undefined"), false);
  quiz.paintQuizOutcome(0, 0, 0, true, qData, { note: "" }, card);
  assert.equal(fb.innerHTML.includes("undefined"), false);

  quiz.verifiedQuiz = {};
  quiz.quizPending = {};
  quiz.handleQuizAnswer(0, 0, qData);
  assert.equal(quiz.quizPending[0], true);
  state.sheetLoadTicket = 2;
  state.currentSheetIndex = 1;
  quiz.verifiedQuiz = {};
  quiz.quizPending = { 0: true };
  opt0.disabled = true;
  fb.innerHTML = "New sheet text";
  rejectVerify(new Error("network down"));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(quiz.quizPending[0], true);
  assert.equal(opt0.disabled, true);
  assert.equal(fb.innerHTML, "New sheet text");
});

test("Bug #6, #32, #44: book-reader.js fullscreens documentElement, skips .strongs-gloss, and updates it.cols", () => {
  const src = read("js/pages/study/book-reader.js");
  assert.ok(src.includes("document.documentElement.requestFullscreen()"));
  assert.ok(src.includes("document.fullscreenElement === document.documentElement"));
  assert.equal(src.includes("s.root.requestFullscreen"), false);
  assert.ok(/CLICK_SKIP_SEL\s*=[^;]*\.strongs-gloss/.test(src));
  assert.ok(/t\.closest\('button, a, summary, \.strongs-gloss'\)/.test(src));
  assert.ok(src.includes("if (guard > 0) n = Math.max(n, (steps - 1) * spread + 1);"));

  const doc = makeDocument();
  const timers = makeTimerTracker();
  let fsRequested = null;
  let fsExited = false;
  doc.documentElement.requestFullscreen = () => {
    fsRequested = doc.documentElement; doc.fullscreenElement = doc.documentElement;
    doc.dispatchEvent({ type: "fullscreenchange" }); return Promise.resolve();
  };
  doc.exitFullscreen = () => {
    fsExited = true; doc.fullscreenElement = null;
    doc.dispatchEvent({ type: "fullscreenchange" }); return Promise.resolve();
  };
  const article = makeEl("article"); article.id = "sheet-article"; article.clientWidth = 900;
  const p = makeEl("p"); p.textContent = "Lesson text"; article.appendChild(p);
  doc.body.appendChild(article);

  const win = {
    innerWidth: 1200, innerHeight: 800, document: doc, localStorage: memoryStorage(),
    addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "", columnWidth: "400px", fontSize: "16px", lineHeight: "24px", paddingLeft: "0px", paddingRight: "0px" }),
    BookReaderHelpers: {
      clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
      classTokens: (v) => String(v || "").split(/\s+/).filter(Boolean),
      deckPx: (n, t) => (t ? Math.round((n / t) * 10) : 0) + "px"
    }
  };
  const ctx = {
    window: win, document: doc, localStorage: win.localStorage, getComputedStyle: win.getComputedStyle,
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    requestAnimationFrame: (cb) => timers.setTimeout(() => cb(Date.now()), 0), cancelAnimationFrame: timers.clearTimeout,
    CustomEvent: function (t, d) { this.type = t; this.detail = d && d.detail; },
    Map, Math, Number, String, Array, Date, parseInt, isNaN, Promise
  };
  vm.createContext(ctx);
  vm.runInContext(read("js/pages/study/book-reader-dom.js"), ctx);
  vm.runInContext(read("js/pages/study/book-reader-chrome.js"), ctx);
  vm.runInContext(src, ctx);
  try {
    assert.equal(win.BookReader.mount(article, { sheetIndex: 0, title: "T", kicker: "K" }), true);
    const findFull = (n) => (n.getAttribute?.("data-br") === "full" ? n : (n.children || []).map(findFull).find(Boolean) || null);
    const fullBtn = findFull(article);
    assert.ok(fullBtn);
    fullBtn.click();
    assert.equal(fsRequested, doc.documentElement);
    assert.equal(win.BookReader.state().immersive, true);
    fullBtn.click();
    assert.equal(fsExited, true);
    assert.equal(win.BookReader.state().immersive, false);
  } finally {
    timers.cleanup();
  }
});

test("Bug #8, #28, #34, #44: workbench.js & workbench-sittings.js capstone gate, dossier controls/sanitization, and 1 of 2 pill", () => {
  const doc = makeDocument();
  const storage = memoryStorage();
  let navigated = 0;
  const win = { document: doc, localStorage: storage, print: noop, navigateSheet: (d) => { navigated += d; }, SiteCore: { escapeHtml: (s) => String(s) } };
  const ctx = { window: win, document: doc, localStorage: storage, setTimeout, clearTimeout, Date, Number, Math, String, Array, Object, JSON };
  vm.createContext(ctx);
  for (const f of ["workbench-rubric.js", "workbench-store.js", "workbench-sittings.js", "workbench.js"]) vm.runInContext(read(`js/pages/study/${f}`), ctx);

  win.StudyWorkbench.showDossierModal({ score: "<img src=x onerror=alert(1)>", timestamp: Date.now() }, () => { navigated += 100; }, { proceedLabel: "Close dossier" });
  const dossier = doc.getElementById("dossier-modal");
  assert.ok(dossier && dossier.className.includes("z-[95]"));
  assert.equal(dossier.innerHTML.includes("<img"), false);
  assert.ok(dossier.innerHTML.includes("Score: 0/100"));
  assert.ok(dossier.innerHTML.includes('id="dossier-close-btn"'));
  assert.equal((doc._listeners.get("keydown") || []).length, 1);
  doc.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(doc.getElementById("dossier-modal"), null);
  assert.equal((doc._listeners.get("keydown") || []).length, 0);

  win.StudyWorkbench.showDossierModal({ score: 95 }, () => { navigated += 100; }, { proceedLabel: "Close dossier" });
  const dossier2 = doc.getElementById("dossier-modal");
  dossier2.dispatchEvent({ type: "click", target: dossier2 });
  assert.equal(doc.getElementById("dossier-modal"), null);
  assert.equal(navigated, 0);

  const wbSrc = read("js/pages/study/workbench.js");
  assert.ok(wbSrc.includes("modal.id = 'capstone-modal';\n    modal.className = \"fixed inset-0 z-[95]"));
  assert.ok(wbSrc.includes("submitBtn.disabled = true;"));

  const wbSittingsSrc = read("js/pages/study/workbench-sittings.js");
  assert.ok(wbSittingsSrc.includes("1 of 2 Verified"));
  assert.ok(wbSittingsSrc.includes("syncSittingStatus(container, 0, '#wb0-status'"));
  assert.ok(wbSittingsSrc.includes("syncSittingStatus(container, 1, '#wb1-status'"));
  assert.ok(wbSittingsSrc.includes("syncSittingStatus(container, 2, '#wb2-status'"));
});

test("Bug #30: scroll-place.js strips hash on sheet change and sheet-book.js only scrolls on restore === true", async () => {
  const replaced = [];
  const loc = { pathname: "/study.html", search: "?sheet=0", hash: "#part-ii" };
  const { mod: scrollPlace } = loadEsModule("js/pages/study/scroll-place.js", {
    SCROLL_KEY: "scroll_section"
  }, { location: loc, localStorage: memoryStorage(), history: { replaceState: (_s, _t, u) => replaced.push(u) } });

  scrollPlace.rememberSheetUrl(1);
  assert.deepEqual(replaced, ["/study.html?sheet=1"]);
  replaced.length = 0;
  loc.search = "?id=lion";
  loc.hash = "#part-iii";
  scrollPlace.rememberSheetUrl(1, true);
  assert.deepEqual(replaced, ["/study.html?sheet=1#part-iii"]);

  let scrolledTarget = false;
  let scrolledWindowY = null;
  const doc = makeDocument();
  doc.querySelector = (sel) => (sel === "#part-ii" ? { scrollIntoView: () => { scrolledTarget = true; } } : null);
  const { mod: sheetBook } = loadEsModule("js/pages/study/sheet-book.js", {
    readScrollPlace: () => ({ sheet: 1, top: 250 })
  }, { document: doc, location: { hash: "#part-ii" }, BookReader: { isActive: () => false }, scrollTo: (_x, y) => { scrolledWindowY = y; } });

  sheetBook.placeReader(1, false);
  assert.equal(scrolledTarget, false);
  assert.equal(scrolledWindowY, 0);
  sheetBook.placeReader(1, true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(scrolledTarget, true);
});

test("Bug #32: strongs.js adds role=button and opens TermOverlay on Enter and Space", async () => {
  const doc = makeDocument();
  const opened = [];
  const span = makeEl("span");
  span.className = "strongs-gloss";
  span.setAttribute("data-lemma", "H2235");
  span.setAttribute("tabindex", "0");
  doc._queryAllMap.set(".strongs-gloss", [span]);

  const win = {
    BAScripture: { loadStrongs: () => Promise.resolve({ H2235: { translit: "zeroim", lemma: "זֵרֹעִים" } }) },
    TermOverlay: { open: (payload, el) => opened.push({ payload, el }) }
  };
  const { mod: strongs } = loadEsModule("js/pages/study/strongs.js", { netRequest: () => Promise.resolve({ ok: false }) }, { window: win, document: doc });
  strongs.wireStrongsTooltips();
  assert.equal(span.getAttribute("role"), "button");
  span.dispatchEvent({ type: "keydown", key: "Enter" });
  span.dispatchEvent({ type: "keydown", key: " " });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(opened.length, 2);
  assert.equal(opened[0].payload.lemmaId, "H2235");
});

function setupAudioOrbHarness(timers) {
  const doc = makeDocument();
  const audioBox = makeEl("section"); audioBox.id = "lesson-audio"; audioBox.hidden = true;
  const player = makeEl("audio"); player.id = "lesson-audio-player"; player.paused = true;
  player.play = () => Promise.resolve(); player.pause = noop;
  doc.body.appendChild(audioBox);
  doc.body.appendChild(player);

  const refs = { acCreated: 0, resumeCalls: 0, rafCalls: 0, intervalCalls: 0, canvasNode: null, hostNode: null, playBtn: null, closeBtn: null, chipNode: null };
  class FakeAudioContext {
    constructor() { refs.acCreated += 1; this.state = "interrupted"; this.destination = {}; }
    addEventListener() {}
    resume() { refs.resumeCalls += 1; return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    createMediaElementSource() { return { connect() {} }; }
    createAnalyser() { return { connect() {}, frequencyBinCount: 16 }; }
  }
  const fakeCtx2d = { scale() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, createRadialGradient: () => ({ addColorStop() {} }) };
  const origCreate = doc.createElement;
  doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag === "div") {
      Object.defineProperty(el, "innerHTML", {
        configurable: true, get: () => el._innerHTML,
        set(v) {
          el._innerHTML = String(v);
          if (v.includes("audio-orb-canvas")) {
            refs.hostNode = el; refs.canvasNode = makeEl("canvas");
            refs.canvasNode.setAttribute("aria-hidden", "true"); refs.canvasNode.getContext = () => fakeCtx2d;
            refs.playBtn = makeEl("button"); refs.closeBtn = makeEl("button");
            el._queryMap = { ".audio-orb-canvas": refs.canvasNode, "[data-orb-tag]": makeEl("span"), "[data-orb-play]": refs.playBtn, "[data-orb-close]": refs.closeBtn, "[data-glyph-play]": makeEl("svg"), "[data-glyph-pause]": makeEl("svg") };
          }
        }
      });
    }
    return el;
  };
  const origAppend = audioBox.appendChild;
  audioBox.appendChild = (c) => { refs.chipNode = c; return origAppend(c); };
  const storage = memoryStorage();
  const win = { document: doc, localStorage: storage, AudioContext: FakeAudioContext, devicePixelRatio: 1 };
  const ctx = {
    window: win, document: doc, localStorage: storage, AudioContext: FakeAudioContext,
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    setInterval: (fn, ms) => { refs.intervalCalls += 1; return timers.setInterval(fn, ms); }, clearInterval: timers.clearInterval,
    requestAnimationFrame: (cb) => { refs.rafCalls += 1; return timers.setTimeout(() => cb(Date.now()), 5); }, cancelAnimationFrame: timers.clearTimeout,
    performance: { now: () => Date.now() }, Math, Array, Uint8Array, Promise
  };
  return { audioBox, player, refs, ctx };
}

test("Bug #33: audio-orb.js cancels hideTimer, resumes interrupted AudioContext, skips ticks when hidden/off, and removes canvas.tabIndex", async () => {
  const timers = makeTimerTracker();
  const { audioBox, player, refs, ctx } = setupAudioOrbHarness(timers);
  vm.createContext(ctx);
  vm.runInContext(read("js/pages/study/audio-orb.js"), ctx);
  try {
    assert.equal(refs.canvasNode.tabIndex, -1);
    assert.equal(refs.acCreated, 0);
    assert.equal(refs.rafCalls, 0);
    assert.equal(refs.intervalCalls, 0);

    player.dispatchEvent({ type: "play" });
    assert.equal(refs.acCreated, 0);
    assert.equal(refs.rafCalls, 0);

    audioBox.hidden = false; refs.hostNode.hidden = false;
    refs.closeBtn.click(); refs.chipNode.click();
    assert.equal(refs.hostNode.hidden, false);
    await new Promise((r) => setTimeout(r, 340));
    assert.equal(refs.hostNode.hidden, false);

    refs.playBtn.click();
    assert.equal(refs.acCreated, 1);
    assert.equal(refs.resumeCalls, 1);
  } finally {
    timers.cleanup();
  }
});

test("Bug #28 & #34: competency.js sanitizes import, merges workbench, preserves identity/terms, validates timeOnSheet, calls setTrack, and handles reader error", async () => {
  const doc = makeDocument();
  const storage = memoryStorage({
    baJourney: JSON.stringify({ identity: { id: "local-u" }, termsAccepted: { version: 6, userId: "local-u" }, termsByUser: { "local-u": { version: 6 } }, completedSheets: [0, 1] }),
    daniel_workbench_v1: JSON.stringify({ 0: { task1: true } })
  });
  let syncedEvents = 0; let syncNowCalls = 0;
  const win = {
    document: doc, localStorage: storage, BAJourney: { load: () => JSON.parse(storage.getItem("baJourney") || "{}") },
    ProgressSync: { syncNow: () => { syncNowCalls += 1; } }, StudyWorkbench: { isSheetComplete: () => false, showDossierModal: noop },
    dispatchEvent: (ev) => { if (ev.type === "ba-progress-synced") syncedEvents += 1; }, showToast: noop
  };
  let readerBehavior = "ok";
  class FakeFileReader {
    constructor() { this.listeners = {}; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    readAsText(file) { if (readerBehavior === "error") { this.error = new Error("disk error"); this.listeners.error?.(); } else this.listeners.load({ target: { result: file } }); }
  }
  const ctx = {
    window: win, document: doc, localStorage: storage, FileReader: FakeFileReader,
    CustomEvent: function (t) { this.type = t; }, Date, Math, Number, String, Array, Object, Set, JSON, Error, Promise,
    setInterval: () => 1, clearInterval: noop, setTimeout, clearTimeout
  };
  vm.createContext(ctx);
  vm.runInContext(read("js/pages/study/competency.js"), ctx);

  readerBehavior = "error";
  await assert.rejects(() => win.StudyCompetency.importProgress("ignored"), /disk error/);

  readerBehavior = "ok";
  await win.StudyCompetency.importProgress(JSON.stringify({
    baJourney: { identity: { id: "attacker" }, termsAccepted: { version: 1, userId: "attacker" }, termsByUser: { attacker: { version: 1 } }, completedSheets: [1, "1", 2, -5, 99, "bad"] },
    daniel_historicist_mastery: [0, "0", 3, 15], daniel_workbench_v1: { 2: { task1: true } },
    daniel_competency_telemetry_v1: { timeOnSheet: [100, 200], capstone: { completed: true, score: "<img src=x>", details: { score: "88" } } },
    daniel_placement_track_v1: "scholarly", daniel_certificate_name: "Ada\u0000  Lovelace"
  }));
  const j = JSON.parse(storage.getItem("baJourney"));
  assert.equal(j.identity.id, "local-u");
  assert.equal(j.termsAccepted.userId, "local-u");
  assert.ok(j.termsByUser["local-u"] && !j.termsByUser.attacker);
  assert.deepEqual(j.completedSheets, [0, 1, 2]);
  assert.deepEqual(JSON.parse(storage.getItem("daniel_historicist_mastery")), [0, 3]);
  assert.deepEqual(JSON.parse(storage.getItem("daniel_workbench_v1")), { 0: { task1: true }, 2: { task1: true } });
  const tel = JSON.parse(storage.getItem("daniel_competency_telemetry_v1"));
  assert.deepEqual(tel.timeOnSheet, {});
  assert.equal(tel.capstone.score, 0);
  assert.equal(tel.capstone.details.score, 88);
  assert.equal(storage.getItem("daniel_certificate_name"), "Ada Lovelace");
  assert.equal(doc.body.classList.contains("track-scholarly"), true);
  assert.equal(syncedEvents, 1);
  assert.equal(syncNowCalls, 1);
  const compSrc = read("js/pages/study/competency.js");
  assert.ok(compSrc.includes("proceedLabel: 'Close dossier'"));
  assert.ok(compSrc.includes("importProgress(file).catch(() => {})"));
});

test("Bug #35: instruments.js catches rejected BAScripture.showSheet", async () => {
  const doc = makeDocument();
  ["context-img", "context-title", "context-body", "context-source", "context-exegesis", "insight-genre", "insight-section", "insight-theme"].forEach((id) => {
    const el = makeEl("div"); el.id = id; doc.body.appendChild(el);
  });
  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.on("unhandledRejection", onUnhandled);
  try {
    const { mod: inst } = loadEsModule("js/pages/study/instruments.js", {
      SHEET_CONTEXT: [{ img: "x", title: "t", body: "b", source: "s", exegesis: "e" }],
      SHEET_INSIGHTS: [{ genre: "g", section: "s", theme: "th" }], currentSheetIndex: 0
    }, { document: doc, BAScripture: { showSheet: () => Promise.reject(new Error("fetch failed")) } });
    inst.renderSheetInstruments(0);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(unhandled, false);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("Bug #36: certificate.js guards stale issueNumber via issueGen, keeps download disabled while issuing, and handles Escape on review modal", async () => {
  const doc = makeDocument();
  const panel = makeEl("div"); panel.id = "certificate-panel"; panel.hidden = true;
  const input = makeEl("input"); input.id = "certificate-name"; input.value = "Daniel";
  const download = makeEl("button"); download.id = "certificate-download"; download.textContent = "Download PDF";
  const cancel = makeEl("button"); cancel.id = "certificate-cancel";
  const preview = makeEl("img"); preview.id = "certificate-preview";
  [input, download, cancel, preview].forEach((c) => panel.appendChild(c));
  doc.body.appendChild(panel);

  let resolveIssue; let downloaded = 0;
  const origCreate = doc.createElement;
  doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag === "canvas") {
      el.toDataURL = () => "data:image/jpeg;base64,AA==";
      el.getContext = () => ({
        createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
        fillRect: noop, strokeRect: noop, save: noop, restore: noop, translate: noop, scale: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop, closePath: noop,
        stroke: noop, fill: noop, fillText: noop, measureText: () => ({ width: 10 })
      });
    }
    return el;
  };
  const win = {
    document: doc, localStorage: memoryStorage(),
    CertificatePdf: { CANVAS_W: 100, CANVAS_H: 100, jpegBytesFromCanvas: () => new Uint8Array([1, 2]), buildPdf: () => new Uint8Array([3, 4]) },
    ScrollAuth: { getClient: () => ({ rpc: () => new Promise((res) => { resolveIssue = res; }) }), displayName: () => "Daniel" },
    SiteCore: { escapeHtml: (s) => String(s) }, Blob: function () {},
    URL: { createObjectURL: () => { downloaded += 1; return "blob:1"; }, revokeObjectURL: noop }
  };
  const ctx = { window: win, document: doc, localStorage: win.localStorage, setTimeout, clearTimeout, Date, Number, Math, String, Array, Promise };
  vm.createContext(ctx);
  vm.runInContext(read("js/pages/study/certificate.js"), ctx);

  win.StudyCertificate.open();
  assert.equal(download.disabled, false);
  download.click();
  assert.equal(download.disabled, true);
  input.value = "Daniel Updated";
  input.dispatchEvent({ type: "input" });
  assert.equal(download.disabled, true);
  cancel.click();
  assert.equal(download.textContent, "Download PDF");
  win.StudyCertificate.open();
  assert.equal(download.disabled, false);

  resolveIssue({ data: [{ serial: "SD-2026-ABCDEF01", issued_at: "2026-11-29T00:00:00Z" }], error: null });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(downloaded, 0);

  const certSrc = read("js/pages/study/certificate.js");
  assert.ok(certSrc.includes('document.addEventListener("keydown", onReviewKey)'));
  assert.ok(certSrc.includes('document.removeEventListener("keydown", onReviewKey)'));
});

test("Bug #39: sheet-glossary.js includes 'watcher' and shelf-data.js uses c. 538 B.C. on Sheet 6", () => {
  const gCtx = { window: {} }; vm.createContext(gCtx);
  vm.runInContext(read("js/content/sheet-glossary.js"), gCtx);
  const watcher = gCtx.window.GlossaryIndex.byId("watcher");
  assert.ok(watcher && watcher.term === "watcher");

  const shelfCtx = { window: {} }; vm.createContext(shelfCtx);
  vm.runInContext(read("js/content/shelf-data.js"), shelfCtx);
  assert.ok(shelfCtx.window.SHELF_DATA[6].scripture.includes("c. 538 B.C."));
  assert.equal(shelfCtx.window.SHELF_DATA[6].scripture.includes("539 B.C."), false);
});

test("Bug #44: book-open.js tracks waitForType timer and checks over before applying data-bko-type", async () => {
  const timers = makeTimerTracker();
  const doc = makeDocument();
  doc.body.appendChild(Object.assign(makeEl("div"), { id: "book-open" }));
  let resolveFont;
  doc.fonts = { load: () => new Promise((r) => { resolveFont = r; }) };

  const winListeners = {};
  const sStorage = memoryStorage({ baBookOpen: JSON.stringify({ sheet: "0", t: Date.now(), title: "Prologue" }) });
  const win = { document: doc, localStorage: memoryStorage(), sessionStorage: sStorage, innerWidth: 1200, URL, URLSearchParams, addEventListener: (t, fn) => { winListeners[t] = fn; }, removeEventListener: noop };
  const ctx = {
    window: win, document: doc, localStorage: win.localStorage, sessionStorage: sStorage, location: { search: "?sheet=0" },
    performance: { now: () => 100, getEntriesByType: () => [{ type: "navigate" }] }, Image: function () { return { decode: () => Promise.resolve() }; },
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, requestAnimationFrame: (cb) => timers.setTimeout(() => cb(Date.now()), 0),
    URL, URLSearchParams, Promise, JSON, String, Number, Date
  };
  vm.createContext(ctx);
  vm.runInContext(read("js/pages/study/book-open.js"), ctx);
  try {
    assert.equal(typeof winListeners.pagehide, "function");
    winListeners.pagehide();
    assert.equal(doc.documentElement.hasAttribute("data-bko-type"), false);
    resolveFont();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(doc.documentElement.hasAttribute("data-bko-type"), false);
  } finally {
    timers.cleanup();
  }
});

test("Bugs #7, #8, #13, #29, #31, #34, #37: study-app.js & study-guide.js fixes hold", () => {
  const appSrc = read("js/pages/study/study-app.js");
  const jCtx = { window: { location: { hostname: "127.0.0.1" } }, localStorage: memoryStorage(), location: { hostname: "127.0.0.1" } };
  vm.createContext(jCtx);
  vm.runInContext(read("js/core/journey.js"), jCtx);
  const mapMatch = appSrc.match(/export const LEGACY_ID_MAP = (\{[\s\S]*?\});/);
  assert.ok(mapMatch);
  const legacyMap = vm.runInNewContext("(" + mapMatch[1] + ")");
  for (const [asset, expectedSheet] of Object.entries(legacyMap)) {
    assert.equal(expectedSheet, asset === "horn" ? 7 : jCtx.window.BAJourney.sittingForAsset(asset), `LEGACY_ID_MAP.${asset}`);
  }

  const doc = makeDocument();
  const fontState = { idx: 1, auto: true };
  const { mod: app } = loadEsModule("js/pages/study/study-app.js", {
    fontSizes: ["85%", "100%", "112%", "125%"], themes: ["charcoal", "paper", "white"],
    STUDY_EPOCH_TO_YEAR: ["y605"], S2_STATIONS: [], S7_STATIONS: [],
    setFontAuto: (v) => { fontState.auto = v; }, setCurrentFontIdx: (v) => { fontState.idx = v; },
    AudioReader: { texts: () => [] }, AudioCheckpoints: { stops: [] },
    plainText: (h) => String(h || "").replace(/&bull;/g, "•"), celebrationFor: () => null,
    canAdvancePath: () => true, verifiedQuiz: {}, sheetDataReady: () => true,
    sheetsData: Array.from({ length: 11 }, (_, i) => ({ id: i, quizzes: [] })), currentThemeIdx: 0, fontAuto: true
  }, {
    window: {
      location: { search: "", hash: "" }, addEventListener: noop,
      BAJourney: { load: () => ({ completedSheets: [] }), sheetLabel: (i) => "Sitting " + i },
      StudyWorkbench: { renderCapstoneModal: noop, getCapstoneData: () => null, renderWorkbench: noop }
    },
    document: doc, localStorage: memoryStorage({ daniel_font_size_idx_v4: "0", daniel_font_manual_v1: "1" }), location: { search: "", hash: "" }
  });
  assert.equal(fontState.auto, false);
  assert.equal(fontState.idx, 0);
  assert.equal(app.offerCapstone(1), false);
  assert.equal(app.offerCapstone(2), true);
  assert.ok(appSrc.includes("plainText(data.scripture)"));
  assert.ok(appSrc.includes("const nextSheet = finishedSheet + 1;"));
  assert.ok(appSrc.includes("maybeShowEndGuide();"));
  assert.ok(appSrc.includes("renderSheetWorkbench(currentSheetIndex);"));
  assert.ok(appSrc.includes("try { current = localStorage.getItem('daniel_teach_mode') === '1'; } catch (e) {}"));

  const sgDoc = makeDocument();
  const facBox = makeEl("div"); facBox.id = "facilitator-strip"; sgDoc.body.appendChild(facBox);
  const { mod: sg } = loadEsModule("js/pages/study/study-guide.js", { escapeStudy: (s) => String(s) }, {
    window: { location: { search: "" } }, document: sgDoc, localStorage: memoryStorage({}, { throwOnGet: true })
  });
  assert.doesNotThrow(() => sg.renderFacilitatorStrip({ minutes: 40, talkingPoints: ["a"], askClass: ["b"] }));
  assert.equal(facBox.hidden, true);
});
