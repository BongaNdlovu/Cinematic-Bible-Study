import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (rel) => fs.readFileSync(new URL("../../" + rel, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const camelToDash = (k) => k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
const dashToCamel = (k) => k.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
const decodeEnt = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function memoryStorage(seed) {
  const store = Object.assign({}, seed || {});
  return {
    store,
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    get length() { return Object.keys(store).length; },
    key: (i) => Object.keys(store)[i] ?? null
  };
}

function splitTopLevel(str, sep) {
  const out = [];
  let cur = "", quote = "", br = 0, pr = 0;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (quote) { cur += ch; if (ch === quote) quote = ""; continue; }
    if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
    if (ch === "[") br += 1;
    else if (ch === "]") br = Math.max(0, br - 1);
    else if (ch === "(") pr += 1;
    else if (ch === ")") pr = Math.max(0, pr - 1);
    if (!br && !pr && str.slice(i, i + sep.length) === sep) {
      out.push(cur.trim()); cur = ""; i += sep.length - 1; continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function matchAttr(el, inner) {
  const eq = inner.indexOf("=");
  if (eq < 0) return el.hasAttribute(inner.trim());
  const op = inner[eq - 1];
  const hasOp = op === "^" || op === "$" || op === "*";
  const attr = (hasOp ? inner.slice(0, eq - 1) : inner.slice(0, eq)).trim();
  const want = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  const got = el.getAttribute(attr);
  if (got === null) return false;
  if (op === "^") return got.startsWith(want);
  if (op === "$") return got.endsWith(want);
  if (op === "*") return got.includes(want);
  return got === want;
}

function matchCompound(el, compound) {
  if (!el || el.nodeType !== 1) return false;
  let rest = compound.trim();
  if (!rest) return false;
  if (rest === "*") return true;
  const tagM = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(rest);
  if (tagM) {
    if (el.tagName.toLowerCase() !== tagM[0].toLowerCase()) return false;
    rest = rest.slice(tagM[0].length);
  }
  while (rest.length) {
    if (rest.startsWith(".")) {
      const m = /^\.([a-zA-Z0-9_-]+)/.exec(rest);
      if (!m || !el.classList.contains(m[1])) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("#")) {
      const m = /^#([a-zA-Z0-9_-]+)/.exec(rest);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("[")) {
      const end = rest.indexOf("]");
      if (end < 0 || !matchAttr(el, rest.slice(1, end))) return false;
      rest = rest.slice(end + 1);
    } else if (rest.startsWith(":not(")) {
      let depth = 1, i = 5;
      for (; i < rest.length && depth > 0; i += 1) {
        if (rest[i] === "(") depth += 1; else if (rest[i] === ")") depth -= 1;
      }
      if (matchSelector(el, rest.slice(5, i - 1))) return false;
      rest = rest.slice(i);
    } else { return false; }
  }
  return true;
}

function tokenizeChain(selector) {
  const tokens = [];
  let cur = "", quote = "", br = 0, pr = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (quote) { cur += ch; if (ch === quote) quote = ""; continue; }
    if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
    if (ch === "[") br += 1;
    else if (ch === "]") br = Math.max(0, br - 1);
    else if (ch === "(") pr += 1;
    else if (ch === ")") pr = Math.max(0, pr - 1);
    if (!br && !pr && (ch === ">" || /\s/.test(ch))) {
      if (cur) { tokens.push(cur); cur = ""; }
      if (ch === ">") { if (tokens[tokens.length - 1] === " ") tokens.pop(); tokens.push(">"); }
      else if (tokens[tokens.length - 1] !== " " && tokens[tokens.length - 1] !== ">") tokens.push(" ");
      continue;
    }
    cur += ch;
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function matchChain(el, selector, scopeRoot) {
  const tokens = tokenizeChain(selector);
  if (!tokens.length) return false;
  if (tokens[0] === ":scope" && tokens[1] === ">") {
    return tokens.length === 3 && el.parentNode === scopeRoot && matchCompound(el, tokens[2]);
  }
  let idx = tokens.length - 1;
  if (!matchCompound(el, tokens[idx])) return false;
  idx -= 1;
  let node = el;
  while (idx >= 0) {
    const comb = tokens[idx];
    idx -= 1;
    if (comb === ">") {
      node = node.parentNode;
      if (!node || node.nodeType !== 1 || !matchCompound(node, tokens[idx])) return false;
    } else if (comb === " ") {
      let anc = node.parentNode, hit = null;
      while (anc && anc.nodeType === 1) {
        if (matchCompound(anc, tokens[idx])) { hit = anc; break; }
        anc = anc.parentNode;
      }
      if (!hit) return false;
      node = hit;
    } else { return false; }
    idx -= 1;
  }
  return true;
}

const matchSelector = (el, sel, root) => splitTopLevel(sel, ",").some((p) => matchChain(el, p, root));

function parseHtmlInto(parent, html, createEl) {
  const stack = [parent];
  const tokenRx = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9:-]+)>|<([a-zA-Z0-9:-]+)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = tokenRx.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      const closeTag = m[1].toUpperCase();
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tagName === closeTag) { stack.length = i; break; }
      }
    } else if (m[2]) {
      const tag = m[2], rawAttrs = m[3] || "";
      const selfClosing = rawAttrs.trim().endsWith("/") || /^(img|br|hr|input)$/i.test(tag);
      const node = createEl(tag);
      const attrRx = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g;
      const cleanAttrs = rawAttrs.replace(/\/\s*$/, "");
      let am;
      while ((am = attrRx.exec(cleanAttrs))) {
        if (am[1]) node.setAttribute(am[1], decodeEnt(am[2] ?? am[3] ?? am[4] ?? ""));
      }
      top.appendChild(node);
      if (!selfClosing) stack.push(node);
    } else if (m[4]) {
      top.appendChild({ nodeType: 3, nodeValue: decodeEnt(m[4]), parentNode: top });
    }
  }
}

function makeClassList(el) {
  const set = new Set();
  const sync = () => { el._attrs.set("class", Array.from(set).join(" ")); };
  return {
    _setFromString(v) { set.clear(); String(v || "").trim().split(/\s+/).filter(Boolean).forEach((c) => set.add(c)); },
    add(...cls) { cls.filter(Boolean).forEach((c) => set.add(c)); sync(); },
    remove(...cls) { cls.forEach((c) => set.delete(c)); sync(); },
    toggle(c, force) { const next = force === undefined ? !set.has(c) : !!force; if (next) set.add(c); else set.delete(c); sync(); return next; },
    contains: (c) => set.has(c),
    toString: () => Array.from(set).join(" ")
  };
}

function dispatchDomEvent(el, ev, docListeners) {
  const event = Object.assign({
    target: el, currentTarget: el, defaultPrevented: false, _stopProp: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this._stopProp = true; }
  }, ev || {});
  const path = [];
  for (let cur = el; cur; cur = cur.parentNode) path.unshift(cur);
  const fireDoc = (capture) => {
    for (const entry of (docListeners.get(event.type) || []).slice()) {
      if (entry.capture === capture) entry.fn(event);
    }
  };
  fireDoc(true);
  if (event._stopProp) return !event.defaultPrevented;
  for (const node of path) {
    event.currentTarget = node;
    for (const entry of (node._listeners.get(event.type) || []).slice()) if (entry.capture) entry.fn(event);
    if (event._stopProp) return !event.defaultPrevented;
  }
  for (let i = path.length - 1; i >= 0; i -= 1) {
    event.currentTarget = path[i];
    for (const entry of (path[i]._listeners.get(event.type) || []).slice()) if (!entry.capture) entry.fn(event);
    if (event._stopProp) return !event.defaultPrevented;
  }
  fireDoc(false);
  return !event.defaultPrevented;
}

function attachDomTreeApi(el, getDoc, docListeners, makeElement) {
  Object.assign(el, {
    setAttribute(k, v) {
      const key = String(k), val = String(v);
      el._attrs.set(key, val);
      if (key === "class") el.classList._setFromString(val);
      if (key === "style") {
        val.split(";").forEach((part) => {
          const i = part.indexOf(":");
          if (i > 0) {
            const prop = part.slice(0, i).trim(), pv = part.slice(i + 1).trim();
            el._styleProps.set(prop, pv); el.style[dashToCamel(prop)] = pv;
          }
        });
      }
    },
    getAttribute: (k) => (el._attrs.has(String(k)) ? el._attrs.get(String(k)) : null),
    hasAttribute: (k) => el._attrs.has(String(k)),
    removeAttribute: (k) => { el._attrs.delete(String(k)); if (String(k) === "class") el.classList._setFromString(""); },
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode && child.parentNode.removeChild) child.parentNode.removeChild(child);
      child.parentNode = el; el.childNodes.push(child); return child;
    },
    insertBefore(child, ref) {
      if (!ref) return el.appendChild(child);
      if (child.parentNode && child.parentNode.removeChild) child.parentNode.removeChild(child);
      const idx = el.childNodes.indexOf(ref);
      child.parentNode = el;
      if (idx < 0) el.childNodes.push(child); else el.childNodes.splice(idx, 0, child);
      return child;
    },
    removeChild(child) {
      const idx = el.childNodes.indexOf(child);
      if (idx >= 0) { el.childNodes.splice(idx, 1); child.parentNode = null; }
      return child;
    },
    replaceChildren(...nodes) { el.childNodes.forEach((c) => { c.parentNode = null; }); el.childNodes = []; nodes.forEach((n) => el.appendChild(n)); },
    remove() { if (el.parentNode) el.parentNode.removeChild(el); },
    cloneNode(deep) {
      const copy = makeElement(el.tagName.toLowerCase());
      el._attrs.forEach((v, k) => copy.setAttribute(k, v));
      el._styleProps.forEach((v, k) => copy.style.setProperty(k, v));
      if (deep) el.childNodes.forEach((c) => copy.appendChild(c.nodeType === 3 ? { nodeType: 3, nodeValue: c.nodeValue, parentNode: null } : c.cloneNode(true)));
      return copy;
    },
    contains(other) { for (let c = other; c; c = c.parentNode) if (c === el) return true; return false; },
    matches: (sel) => matchSelector(el, sel, el),
    closest(sel) { for (let c = el; c && c.nodeType === 1; c = c.parentNode) if (matchSelector(c, sel, c)) return c; return null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => n.children.forEach((c) => { if (matchSelector(c, sel, el)) out.push(c); walk(c); });
      walk(el); return out;
    },
    querySelector: (sel) => el.querySelectorAll(sel)[0] || null,
    addEventListener: (t, fn, cap) => { const l = el._listeners.get(t) || []; l.push({ fn, capture: !!cap }); el._listeners.set(t, l); },
    removeEventListener: (t, fn, cap) => { const l = el._listeners.get(t); if (l) el._listeners.set(t, l.filter((e) => e.fn !== fn || e.capture !== !!cap)); },
    dispatchEvent: (ev) => dispatchDomEvent(el, ev, docListeners),
    click: () => el.dispatchEvent({ type: "click" }),
    focus: () => { getDoc().activeElement = el; },
    blur: () => { const d = getDoc(); if (d.activeElement === el) d.activeElement = d.body; },
    scrollIntoView: () => {},
    scrollTo: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: el.clientWidth, height: el.clientHeight, right: el.clientWidth, bottom: el.clientHeight }),
    getClientRects: () => (el.hidden ? [] : [el.getBoundingClientRect()]),
    listenerCount: (t) => (el._listeners.get(t) || []).length
  });
}

function createDom() {
  const docListeners = new Map();
  let activeEl = null;
  let doc = null;

  function makeElement(tagName) {
    const attrs = new Map(), styleProps = new Map();
    const styleObj = {
      setProperty: (k, v) => styleProps.set(k, String(v)),
      getPropertyValue: (k) => styleProps.get(k) || "",
      removeProperty: (k) => styleProps.delete(k)
    };
    const el = {
      nodeType: 1, tagName: String(tagName || "div").toUpperCase(),
      childNodes: [], parentNode: null, _attrs: attrs, _listeners: new Map(), _styleProps: styleProps,
      style: styleObj, offsetWidth: 160, offsetHeight: 100, clientWidth: 800, clientHeight: 550,
      scrollTop: 0, scrollLeft: 0, inert: false, value: "",
      get id() { return attrs.get("id") || ""; },
      set id(v) { if (v == null) attrs.delete("id"); else attrs.set("id", String(v)); },
      get className() { return attrs.get("class") || ""; },
      set className(v) { attrs.set("class", String(v || "")); el.classList._setFromString(v); },
      get hidden() { return attrs.has("hidden"); },
      set hidden(v) { if (v) attrs.set("hidden", ""); else attrs.delete("hidden"); },
      get disabled() { return attrs.has("disabled"); },
      set disabled(v) { if (v) attrs.set("disabled", ""); else attrs.delete("disabled"); },
      get title() { return attrs.get("title") || ""; },
      set title(v) { attrs.set("title", String(v)); },
      get children() { return el.childNodes.filter((c) => c.nodeType === 1); },
      get childElementCount() { return el.children.length; },
      get firstChild() { return el.childNodes[0] || null; },
      get firstElementChild() { return el.children[0] || null; },
      get lastElementChild() { const ch = el.children; return ch[ch.length - 1] || null; },
      get nextElementSibling() { if (!el.parentNode) return null; const s = el.parentNode.children; return s[s.indexOf(el) + 1] || null; },
      get isConnected() { for (let c = el; c; c = c.parentNode) if (c === doc.documentElement) return true; return false; },
      get parentElement() { return el.parentNode && el.parentNode.nodeType === 1 ? el.parentNode : null; },
      get textContent() { return el.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(""); },
      set textContent(v) { el.childNodes = []; if (v != null && String(v) !== "") el.appendChild({ nodeType: 3, nodeValue: String(v), parentNode: null }); },
      get innerText() { return el.textContent; },
      set innerText(v) { el.textContent = v; },
      get innerHTML() { return ""; },
      set innerHTML(html) { el.childNodes = []; parseHtmlInto(el, String(html || ""), makeElement); }
    };
    el.classList = makeClassList(el);
    el.dataset = new Proxy({}, {
      get: (_, p) => { const k = "data-" + camelToDash(String(p)); return attrs.has(k) ? attrs.get(k) : undefined; },
      set: (_, p, v) => { attrs.set("data-" + camelToDash(String(p)), String(v)); return true; },
      deleteProperty: (_, p) => { attrs.delete("data-" + camelToDash(String(p))); return true; }
    });
    attachDomTreeApi(el, () => doc, docListeners, makeElement);
    return el;
  }

  doc = {
    readyState: "complete", hidden: false,
    documentElement: makeElement("html"), body: makeElement("body"),
    get activeElement() { return activeEl || doc.body; },
    set activeElement(v) { activeEl = v; },
    createElement: (tag) => makeElement(tag),
    createElementNS: (_ns, tag) => makeElement(tag),
    getElementById: (id) => doc.documentElement.querySelector("#" + id),
    querySelector: (sel) => doc.documentElement.querySelector(sel),
    querySelectorAll: (sel) => doc.documentElement.querySelectorAll(sel),
    addEventListener: (t, fn, cap) => { const l = docListeners.get(t) || []; l.push({ fn, capture: !!cap }); docListeners.set(t, l); },
    removeEventListener: (t, fn, cap) => { const l = docListeners.get(t); if (l) docListeners.set(t, l.filter((e) => e.fn !== fn || e.capture !== !!cap)); },
    docListenerCount: (t) => (docListeners.get(t) || []).length
  };
  doc.documentElement.appendChild(doc.body);
  return doc;
}

function esmToCommonScript(src) {
  return src
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, "")
    .replace(/\bexport\s+(?:const|let)\s+/g, "var ")
    .replace(/\bexport\s+(?=(?:async\s+)?function\b|var\b)/g, "");
}

function bootMindMapCtx(doc) {
  const ctx = {
    console, JSON, Math, Number, String, Array, Object, Map, Set, Promise,
    document: doc, window: null, performance: { now: () => 100 },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    setTimeout: () => 1, clearTimeout: () => {}, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(read("js/pages/study/mindmap-layout.js"), ctx);
  vm.runInContext(read("js/pages/study/mindmap-render.js"), ctx);
  vm.runInContext(read("js/pages/study/mindmap.js"), ctx);
  return ctx;
}

test("Bug #7: sitting-guide maybeShowEndGuide requires canAdvancePath() and !StudyTaskFlow.isOpen()", () => {
  const doc = createDom();
  const guide = doc.createElement("div");
  guide.id = "sitting-guide";
  guide.hidden = true;
  ["kicker", "title", "expect", "do", "primary", "skip"].forEach((s) => {
    const el = doc.createElement("div"); el.id = "sitting-guide-" + s; guide.appendChild(el);
  });
  doc.body.appendChild(guide);

  let canAdvance = false, taskFlowOpen = false;
  const ctx = {
    console, JSON, Math, Object, Array, document: doc, window: null,
    requestAnimationFrame: () => 0, setTimeout: () => 0,
    sheetsData: [{ guide: { end: { title: "Next", nextWhy: "Ready", spotlight: "next-sheet-btn" } } }],
    currentSheetIndex: 0,
    sheetQuizComplete: () => true,
    canAdvancePath: () => canAdvance,
    updateNextGate: () => {},
    StudyTaskFlow: { isOpen: () => taskFlowOpen }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(esmToCommonScript(read("js/pages/study/sitting-guide.js")), ctx);

  ctx.maybeShowEndGuide();
  assert.equal(guide.hidden, true, "end guide stays hidden when workbench/path cannot advance");
  canAdvance = true; taskFlowOpen = true;
  ctx.maybeShowEndGuide();
  assert.equal(guide.hidden, true, "end guide stays hidden while StudyTaskFlow is open");
  taskFlowOpen = false;
  ctx.maybeShowEndGuide();
  assert.equal(guide.hidden, false, "end guide opens once path can advance and TaskFlow is closed");
});

test("Bug #44: mindmap cross-link geometry fixes under-centre yB, staggers parallel links, and omits pathLength on dashed arcs", () => {
  const doc = createDom();
  const ctx = bootMindMapCtx(doc);
  const host = doc.createElement("div");
  host.clientWidth = 1920; host.clientHeight = 1080;
  doc.body.appendChild(host);

  ctx.MindMap.create(host, {
    title: "The Smiting Stone",
    links: [
      { from: "cut-out", to: "strikes", kind: "text" },
      { from: "cut-out", to: "strikes", kind: "history" },
      { from: "cut-out", to: "strikes", kind: "interpretation" },
      { from: "strikes", to: "pulverizes", kind: "text" },
      { from: "pulverizes", to: "becomes", kind: "christ" }
    ],
    steps: [
      { id: "cut-out", role: "Cut Out", title: "Cut out without human hands", y: 198 },
      { id: "strikes", role: "Strikes", title: "Strikes at the FEET", y: 462 },
      { id: "pulverizes", role: "Pulverizes", title: "Pulverizes all metals", y: 220 },
      { id: "becomes", role: "Becomes", title: "Becomes a Mountain", y: 455 }
    ]
  });

  const dashed = host.querySelectorAll(".mm-cross-link.is-dashed");
  const spines = host.querySelectorAll(".mm-cross-link.is-spine");
  assert.equal(dashed.length, 1);
  assert.equal(dashed[0].hasAttribute("pathLength"), false, "dashed cross-link omits pathLength=1");
  assert.ok(spines.length >= 1 && spines.every((p) => p.getAttribute("pathLength") === "1"), "spine links keep pathLength=1");
  assert.equal(Number((dashed[0].getAttribute("d") || "").split(/\s+/).pop()), 270, "under-centre yB connects to bottom of cardB (220 + 50)");
  assert.equal(new Set(spines.slice(0, 3).map((p) => p.getAttribute("d"))).size, 3, "parallel spine paths are distinct");
  const spinePills = host.querySelectorAll(".mm-xlabel:not(.is-fan)").slice(0, 3);
  assert.equal(new Set(spinePills.map((w) => w.style.top)).size, 3, "parallel spine pills do not stack");

  const host23 = doc.createElement("div");
  host23.clientWidth = 960; host23.clientHeight = 660;
  doc.body.appendChild(host23);
  ctx.MindMap.create(host23, {
    title: "Post-Roman Dilemma",
    links: [{ from: "iron-clay", to: "not-cleave", kind: "text" }, { from: "iron-clay", to: "not-cleave", kind: "interpretation" }],
    steps: [{ id: "iron-clay", role: "Iron + Clay", title: "Iron + Clay" }, { id: "not-cleave", role: "Mixture", title: "They Shall Not Cleave" }]
  });
  const d23 = host23.querySelectorAll(".mm-cross-link.is-dashed");
  assert.equal(d23.length, 2);
  assert.notEqual(d23[0].getAttribute("d"), d23[1].getAttribute("d"), "parallel under-centre curves stagger cleanly");
  const wraps23 = host23.querySelectorAll(".mm-xlabel:not(.is-fan)");
  assert.notEqual(wraps23[0].style.top, wraps23[1].style.top, "parallel under-centre pills sit at distinct tops");
});

test("Bugs #9 & #38: mindmap fullscreen fit() measures dom.viewport and HUD/fullscreen clicks keep scene intact", () => {
  const doc = createDom();
  const ctx = bootMindMapCtx(doc);
  const host = doc.createElement("div");
  host.clientWidth = 1920; host.clientHeight = 1080;
  doc.body.appendChild(host);

  const api = ctx.MindMap.create(host, {
    title: "The Smiting Stone",
    links: [{ from: "a", to: "b", kind: "text" }],
    steps: [{ id: "a", role: "One", title: "First" }, { id: "b", role: "Two", title: "Second" }]
  });
  const vp = host.querySelector(".mm-viewport");
  const stage = host.querySelector(".mm-stage");
  vp.clientWidth = 1600; vp.clientHeight = 1100;
  const fsBtn = host.querySelector("[data-mm-fs]");
  fsBtn.click();
  assert.equal(host.classList.contains("is-full"), true);
  api.resize();
  assert.equal(stage.style.transform, "translate(0.00px,0.00px) scale(1.66667)", "fullscreen fit measures dom.viewport instead of host");

  host.querySelector("[data-mm-open='a']").click();
  assert.equal(host.classList.contains("in-scene"), true);
  let docClicks = 0;
  doc.addEventListener("click", () => { docClicks += 1; });
  fsBtn.click();
  assert.equal(host.classList.contains("is-full"), false);
  assert.equal(host.classList.contains("in-scene"), true, "onFull stopPropagation keeps open scene intact");
  assert.equal(docClicks, 0);

  host.querySelector(".mm-sep").click();
  assert.equal(host.classList.contains("in-scene"), true, "onClick skips .mm-hud");
});

test("Bugs #10 & #11: fullscreen.js skips trapFocus when cite panel or TermOverlay is open, and 23-term-page.css z-index is 260", () => {
  const cssBlock = (/\.term-page-overlay\s*\{([^}]*)\}/.exec(read("css/pages/study/parts/23-term-page.css")) || [])[1] || "";
  assert.match(cssBlock, /z-index:\s*260\s*;/, "term-page-overlay sits above story-read (220) and sheet-verify (240)");

  const doc = createDom();
  const figure = doc.createElement("figure");
  figure.className = "chain";
  figure.setAttribute("data-diagram", "s2-2");
  const fsBtn = doc.createElement("button");
  fsBtn.setAttribute("data-chain-fs", "");
  const panel = doc.createElement("div");
  panel.className = "chain-body";
  panel.appendChild(doc.createElement("button"));
  figure.appendChild(fsBtn); figure.appendChild(panel);
  doc.body.appendChild(figure);

  const termOverlay = doc.createElement("div");
  termOverlay.className = "term-page-overlay";
  const termBtn = doc.createElement("button");
  termOverlay.appendChild(termBtn);
  doc.body.appendChild(termOverlay);

  let citeOpen = true;
  const ctx = {
    console, JSON, Math, Array, Set, document: doc, window: null,
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => { fn(); return 1; },
    citePanelOpen: () => citeOpen, closeCitePanel: () => { citeOpen = false; },
    escapeStudy: (s) => String(s || ""), syncCiteClose: () => {}, replayControlFor: () => null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(esmToCommonScript(read("js/pages/study/diagrams/fullscreen.js")), ctx);

  ctx.wireDiagramFullscreen(figure, "table");
  fsBtn.click();
  assert.equal(figure.classList.contains("is-full"), true);

  termBtn.focus();
  let prevented = false;
  termBtn.dispatchEvent({ type: "keydown", key: "Tab", shiftKey: false, preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  assert.equal(doc.activeElement, termBtn, "focus stays outside figure while cite panel is open");

  citeOpen = false;
  termBtn.dispatchEvent({ type: "keydown", key: "Tab", shiftKey: false, preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  assert.equal(doc.activeElement, termBtn, "focus stays on TermOverlay instead of being pulled back to figure");

  termBtn.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(figure.classList.contains("is-full"), true, "Escape while TermOverlay is open does not close fullscreen diagram");

  termOverlay.remove();
  fsBtn.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(figure.classList.contains("is-full"), false, "Escape closes diagram once above layer closes");
});

test("Bugs #11, #38, #44: story.js ignores gloss clicks, cleans up on release/transitionend, and preserves returnFocus", () => {
  const doc = createDom();
  const figure = doc.createElement("figure");
  figure.className = "chain is-story";
  const toggle = doc.createElement("button"); toggle.className = "chain-toggle";
  const body = doc.createElement("div"); body.className = "chain-body";
  figure.appendChild(toggle); figure.appendChild(body);
  doc.body.appendChild(figure);

  const ctx = {
    console, JSON, Math, Number, String, Array, Object, Map, Set, AbortController: globalThis.AbortController,
    document: doc, window: null,
    requestAnimationFrame: (fn) => { fn(); return 1; }, cancelAnimationFrame: () => {},
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
    diagramCite: () => "", escapeStudy: (s) => String(s || "")
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(esmToCommonScript(read("js/pages/study/story.js")), ctx);

  body.innerHTML = ctx.bodyStory({ title: "Story" }, [
    { role: "One", title: "First", text: "Body 1", image: "assets/study/diagrams/exile.jpg", bridgeShare: "s", bridgeAhead: "a" },
    { role: "Two", title: "Second", text: "Body 2", image: "assets/study/diagrams/glory.jpg" }
  ], () => false, 0, "s0-1");
  ctx.wireStory(figure);

  const gloss = doc.createElement("button");
  gloss.className = "term-gloss";
  figure.querySelector(".story-card").appendChild(gloss);
  const reader = figure.querySelector(".story-read");
  gloss.click();
  assert.equal(reader.hidden, true, "clicking .term-gloss inside .story-card must not open reader");

  const launch = figure.querySelector(".story-fullscreen");
  launch.focus();
  launch.click();
  const readBack = reader.querySelector(".story-back");
  readBack.focus();
  readBack.click();
  assert.equal(reader.classList.contains("is-closing"), true);
  assert.equal(reader.listenerCount("transitionend"), 1);

  launch.click();
  assert.equal(reader.classList.contains("is-closing"), false);
  assert.equal(reader.listenerCount("transitionend"), 0, "reopening removes prior close transitionend listener");

  const termOverlay = doc.createElement("div");
  termOverlay.className = "term-page-overlay";
  doc.body.insertBefore(termOverlay, reader);
  doc.documentElement.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(reader.hidden, false, "Escape stands down while .term-page-overlay is open");
  termOverlay.remove();

  readBack.click();
  reader.dispatchEvent({ type: "transitionend", target: reader, propertyName: "opacity" });
  assert.equal(reader.hidden, true);
  assert.equal(reader.listenerCount("transitionend"), 0);
  assert.equal(doc.activeElement, launch, "returnFocus was not clobbered by internal readBack focus");

  figure.querySelector("[data-story-link-next]").click();
  const bridge = figure.querySelector(".story-bridge");
  assert.equal(bridge.hidden, false);
  assert.ok(doc.docListenerCount("click") > 0 && doc.docListenerCount("keydown") > 0);
  figure.__storyRelease();
  assert.equal(bridge.hidden, true, "__storyRelease closes open bridge");
  assert.equal(doc.docListenerCount("click"), 0, "__storyRelease removes bridge document click listener");
  assert.equal(doc.docListenerCount("keydown"), 0, "__storyRelease removes reader document keydown listener");
});

test("Bug #39: sitting-map defaults Sheet 7 rail to years1260 and passes &event= on Show on map", () => {
  const doc = createDom();
  const article = doc.createElement("article"); article.id = "sheet-article";
  const mapList = doc.createElement("div"); mapList.id = "sheet-map-list";
  doc.body.appendChild(article); doc.body.appendChild(mapList);

  const ctx = {
    console, JSON, Math, Number, String, Array, Object, encodeURIComponent,
    document: doc, window: null, location: { href: "https://example.test/study.html" },
    SHEET_MAP: [{ year: "y605", nodes: [{ id: "siege-jerusalem", kicker: "605", title: "Siege", body: "Text" }] }],
    STUDY_EPOCH_TO_YEAR: ["y605"], canAdvancePath: () => true, completeAndAdvance: () => {},
    currentSheetIndex: 0, pulseMapYear: () => {}, sheetToTimelineMap: { 0: 0 },
    sittingVisited: { study: true, tasks: false }, journeyState: () => ({ station: {} }),
    spineEmpireForSheet: () => "Gold", updateSpine: () => {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(esmToCommonScript(read("js/pages/study/sitting-map.js")), ctx);

  ctx.injectStepRail("s7", ctx.S7_STATIONS);
  assert.equal(article.querySelector("[data-step-label]").textContent, "1,260 years · 6/6");
  ctx.refreshRailLabel("s7", ctx.S7_STATIONS, article.querySelector(".step-rail"));
  assert.equal(article.querySelector("[data-step-label]").textContent, "1,260 years · 6/6");

  ctx.renderSheetMapPanel(0);
  mapList.querySelector("[data-node-id]").click();
  assert.equal(ctx.location.href, "map.html?year=y605&from=lesson&sheet=0&event=siege-jerusalem");
});

test("Bugs #39 & #44: horizon.js syncEpochLine updates aria-disabled/title and setEpochInfo uses epochShortTitle", () => {
  const doc = createDom();
  const line = doc.createElement("div"); line.id = "epoch-line";
  const plateTitle = doc.createElement("span"); plateTitle.id = "epoch-plate-title";
  doc.body.appendChild(line); doc.body.appendChild(plateTitle);

  let unlockedUpTo = 0;
  const ctx = {
    console, JSON, Math, Number, String, Array, Object, document: doc, window: null,
    matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 1,
    timelineEpochs: [
      { year: "605 B.C.", title: "605 B.C. — First Siege", desc: "d0" },
      { year: "539 B.C.", title: "539 B.C. — Fall of Babylon", desc: "d1" },
      { year: "457 B.C.", title: "457 B.C. — Decree", desc: "d2" },
      { year: "A.D. 31", title: "Spring A.D. 31 — The Crucifixion on Calvary", desc: "d3" },
      { year: "1844 A.D.", title: "1844 — Cleansing of the Sanctuary", desc: "d4" }
    ],
    canAccessSheet: () => true, currentSheetIndex: 0, denyLockedSitting: () => {},
    epochAccessible: (i) => i <= unlockedUpTo, loadSheet: () => {}, memberLockText: (fb) => fb,
    sheetBelongsToEpoch: () => true, timelineToSheetMap: { 0: 0, 1: 5, 2: 9, 3: 9, 4: 8 }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  vm.runInContext(esmToCommonScript(read("js/pages/study/horizon.js")), ctx);

  ctx.buildEpochLine();
  const dots = line.querySelectorAll(".epoch-dot");
  assert.equal(dots[1].getAttribute("aria-disabled"), "true");
  assert.ok(dots[1].title.length > 0);

  unlockedUpTo = 4;
  ctx.syncEpochLine(1);
  assert.equal(dots[1].disabled, false);
  assert.equal(dots[1].hasAttribute("aria-disabled"), false, "aria-disabled is cleared when epoch unlocks");
  assert.equal(dots[1].hasAttribute("title"), false, "locked title is cleared when epoch unlocks");

  ctx.setEpochInfo(3, { fromSheet: true });
  assert.equal(plateTitle.textContent, "The Crucifixion on Calvary");
  ctx.setEpochInfo(4, { fromSheet: true });
  assert.equal(plateTitle.textContent, "Cleansing of the Sanctuary");
});

test("Bug #44: card-min refreshes cardminKey, labels, and collapsed state when reused heading changes", () => {
  const doc = createDom();
  const card = doc.createElement("div"); card.className = "context-plate";
  const heading = doc.createElement("h3"); heading.id = "context-title"; heading.textContent = "The prophetic blueprint";
  const body = doc.createElement("p"); body.id = "context-body"; body.textContent = "Sheet 0 body";
  card.appendChild(heading); card.appendChild(body);
  doc.body.appendChild(card);

  const timers = [];
  let observerCb = null;
  class FakeObserver { constructor(cb) { observerCb = cb; } observe() {} }
  const ctx = {
    console, JSON, Math, Number, String, Array, Object, document: doc, window: null,
    sessionStorage: memoryStorage(), MutationObserver: FakeObserver,
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: () => {},
    requestAnimationFrame: (fn) => { fn(); return 1; }, addEventListener: () => {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/pages/study/card-min.js"), ctx);

  const btn = card.querySelector(".cardmin-btn");
  const key0 = card.dataset.cardminKey;
  assert.equal(btn.getAttribute("aria-label"), "Minimize — The prophetic blueprint");

  btn.click();
  assert.equal(card.classList.contains("is-card-min"), true);
  assert.equal(btn.getAttribute("aria-label"), "Expand — The prophetic blueprint");

  heading.textContent = "The exilic crucible"; body.textContent = "Sheet 1 body";
  observerCb([{ target: heading, addedNodes: [{ nodeType: 3, nodeValue: "The exilic crucible" }] }]);
  timers.splice(0).forEach((fn) => fn());

  assert.notEqual(card.dataset.cardminKey, key0, "cardminKey refreshes for reused heading");
  assert.equal(card.classList.contains("is-card-min"), false, "Sheet 1 starts expanded");
  assert.equal(btn.getAttribute("aria-label"), "Minimize — The exilic crucible");
  assert.equal(btn.title, "Minimize — The exilic crucible");

  heading.textContent = "The prophetic blueprint"; body.textContent = "Sheet 0 body";
  observerCb([{ target: heading, addedNodes: [{ nodeType: 3, nodeValue: "The prophetic blueprint" }] }]);
  timers.splice(0).forEach((fn) => fn());
  assert.equal(card.dataset.cardminKey, key0);
  assert.equal(card.classList.contains("is-card-min"), true, "Sheet 0 minimized state restores from store");
  assert.equal(btn.getAttribute("aria-label"), "Expand — The prophetic blueprint");
});
