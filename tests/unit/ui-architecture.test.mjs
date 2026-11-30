import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function loadCore({ withEvents = true } = {}) {
  const listeners = new Map();
  const document = { activeElement: null };
  if (withEvents) {
    document.addEventListener = (type, fn) => {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    };
    document.removeEventListener = (type, fn) => {
      const list = listeners.get(type);
      if (list) listeners.set(type, list.filter((item) => item !== fn));
    };
    document.dispatch = (type, ev) => {
      for (const fn of (listeners.get(type) || []).slice()) fn(ev);
    };
    document.listenerCount = (type) => (listeners.get(type) || []).length;
  }
  const window = {};
  const ctx = { window, document, location: { hostname: "endoftimeacademy.com" } };
  vm.createContext(ctx);
  vm.runInContext(read("js/core/core.js"), ctx);
  return { core: window.SiteCore, layers: window.SiteCore.layers, document };
}

function escapeEvent(extra = {}) {
  const ev = {
    key: "Escape",
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...extra,
  };
  return ev;
}

test("SiteCore.layers exposes a frozen stack API and stays safe on an empty stack", () => {
  const { layers, document } = loadCore();
  assert.equal(Object.isFrozen(layers), true);
  for (const method of ["push", "pop", "top", "has", "handleEscape"]) {
    assert.equal(typeof layers[method], "function", method);
  }
  assert.equal(document.listenerCount("keydown"), 0, "no document keydown listener attaches while empty");
  assert.equal(layers.top(), null);
  assert.equal(layers.has("modal-a"), false);
  assert.equal(layers.has(""), false);
  assert.equal(layers.pop(), false);
  assert.equal(layers.pop("modal-a"), false);
  assert.equal(layers.push("", () => {}), 0);
  assert.equal(layers.push(null, () => {}), 0);

  const ev = escapeEvent();
  assert.equal(layers.handleEscape(ev), false);
  assert.equal(ev.defaultPrevented, false);
});

test("SiteCore.layers handles Escape in strict LIFO order and ignores non-Escape or prevented events", () => {
  const { layers, document } = loadCore();
  const closed = [];
  layers.push("drawer", () => closed.push("drawer"));
  layers.push("fullscreen", () => closed.push("fullscreen"));
  layers.push("term-overlay", () => {
    closed.push("term-overlay");
    layers.pop("term-overlay"); // re-entrant pop must remain safe
  });

  assert.equal(layers.top(), "term-overlay");
  assert.equal(document.listenerCount("keydown"), 1);

  const tabEv = escapeEvent({ key: "Tab" });
  assert.equal(layers.handleEscape(tabEv), false);
  assert.equal(layers.top(), "term-overlay");

  const alreadyHandled = escapeEvent({ defaultPrevented: true });
  assert.equal(layers.handleEscape(alreadyHandled), false);
  assert.equal(layers.top(), "term-overlay");

  const ev1 = escapeEvent();
  document.dispatch("keydown", ev1);
  assert.equal(ev1.defaultPrevented, true);
  assert.deepEqual(closed, ["term-overlay"]);
  assert.equal(layers.has("term-overlay"), false);
  assert.equal(layers.top(), "fullscreen");

  const ev2 = escapeEvent();
  assert.equal(layers.handleEscape(ev2), true);
  assert.equal(ev2.defaultPrevented, true);
  assert.deepEqual(closed, ["term-overlay", "fullscreen"]);
  assert.equal(layers.top(), "drawer");

  const ev3 = escapeEvent();
  assert.equal(layers.handleEscape(ev3), true);
  assert.deepEqual(closed, ["term-overlay", "fullscreen", "drawer"]);
  assert.equal(layers.top(), null);
  assert.equal(document.listenerCount("keydown"), 0, "document keydown listener detaches when stack empties");
  assert.equal(layers.handleEscape(escapeEvent()), false);
});

test("SiteCore.layers promotes duplicate-id re-pushes to the top and supports targeted pop", () => {
  const { layers, document } = loadCore({ withEvents: false });
  const calls = [];
  assert.equal(layers.push("desk", () => calls.push("desk-old")), 1);
  assert.equal(layers.push("story", () => calls.push("story")), 2);
  assert.equal(layers.push("desk", () => calls.push("desk-new")), 2, "re-pushing promotes without duplicating");
  assert.equal(layers.top(), "desk");
  assert.equal(layers.has("story"), true);

  assert.equal(layers.handleEscape(escapeEvent()), true);
  assert.deepEqual(calls, ["desk-new"]);
  assert.equal(layers.top(), "story");

  layers.push("term", () => calls.push("term"));
  assert.equal(layers.pop("story"), true, "pop(id) removes a non-top layer");
  assert.equal(layers.has("story"), false);
  assert.equal(layers.pop("missing"), false);
  assert.equal(layers.top(), "term");
  assert.equal(layers.pop(), true, "pop() without id removes the top layer");
  assert.equal(layers.top(), null);
  assert.equal(document.activeElement, null);
});

test("css/core/site.css defines a centralized ascending :root --z-* token ladder", () => {
  const root = postcss.parse(read("css/core/site.css"));
  const tokens = new Map();
  root.walkRules(":root", (rule) => {
    rule.walkDecls(/^--z-/, (decl) => {
      tokens.set(decl.prop, Number(decl.value.trim()));
    });
  });

  const expectedOrder = [
    ["--z-vignette", 30],
    ["--z-grain", 31],
    ["--z-nav", 40],
    ["--z-desk", 45],
    ["--z-card", 70],
    ["--z-unveil", 80],
    ["--z-drawer", 100],
    ["--z-desk-open", 120],
    ["--z-fullscreen", 180],
    ["--z-story", 220],
    ["--z-verify", 240],
    ["--z-term-overlay", 260],
    ["--z-map-desk", 2300],
    ["--z-map-desk-open", 2400],
    ["--z-task-flow", 4000],
    ["--z-sync-chip", 5008],
    ["--z-terms-gate", 5010],
    ["--z-book-open", 2147482000],
    ["--z-transition-sweep", 2147483000],
  ];

  let prev = -Infinity;
  for (const [name, value] of expectedOrder) {
    assert.equal(tokens.get(name), value, `${name} must equal ${value}`);
    assert.ok(value > prev, `${name} (${value}) must be strictly above previous layer (${prev})`);
    prev = value;
  }
});

test("overlay stylesheets reference the centralized --z-* tokens with exact fallbacks", () => {
  const checks = [
    ["css/core/site.css", ["var(--z-vignette, 30)", "var(--z-grain, 31)", "var(--z-unveil, 80)", "var(--z-nav, 40)"]],
    ["css/features/desk.css", ["var(--z-desk, 45)", "var(--z-desk-open, 120)", "var(--z-map-desk, 2300)", "var(--z-map-desk-open, 2400)"]],
    ["css/pages/study/task-flow.css", ["var(--z-task-flow, 4000)"]],
    ["css/core/terms-gate.css", ["var(--z-terms-gate, 5010)", "var(--z-sync-chip, 5008)", "var(--z-nav, 40)"]],
    ["css/core/cinema.css", ["var(--z-transition-sweep, 2147483000)"]],
    ["css/pages/study/book-open.css", ["var(--z-book-open, 2147482000)"]],
    ["css/pages/study/parts/23-term-page.css", ["var(--z-term-overlay, 260)"]],
  ];
  for (const [file, refs] of checks) {
    const css = read(file);
    for (const ref of refs) {
      assert.ok(css.includes(ref), `${file} must reference ${ref}`);
    }
  }
});

test("20-themes-and-projection.css defines semantic --th-* tokens for all four themes and keeps !important below the lowered ceiling", () => {
  const themeFile = read("css/pages/study/parts/20-themes-and-projection.css");
  const themeRoot = postcss.parse(themeFile);
  const themeTokens = new Map();

  themeRoot.walkRules((rule) => {
    const sel = rule.selector.trim();
    if (/^body\.(charcoal|night|paper|white)-mode$/.test(sel)) {
      if (!themeTokens.has(sel)) themeTokens.set(sel, new Set());
      rule.walkDecls(/^--th-/, (decl) => themeTokens.get(sel).add(decl.prop));
    }
  });

  const requiredTokens = ["--th-bg", "--th-surface", "--th-ink", "--th-muted", "--th-strong", "--th-border", "--th-accent"];
  for (const mode of ["body.charcoal-mode", "body.night-mode", "body.paper-mode", "body.white-mode"]) {
    const set = themeTokens.get(mode);
    assert.ok(set, `${mode} must define semantic --th-* custom properties`);
    for (const token of requiredTokens) {
      assert.ok(set.has(token), `${mode} must define ${token}`);
    }
  }

  let totalImportant = 0;
  let themeFileImportant = 0;
  let themeFileInteractiveImportant = 0;
  const partsDir = path.join(ROOT, "css/pages/study/parts");
  for (const name of fs.readdirSync(partsDir).filter((n) => n.endsWith(".css")).sort()) {
    const parsed = postcss.parse(fs.readFileSync(path.join(partsDir, name), "utf8"));
    parsed.walkDecls((decl) => {
      if (!decl.important) return;
      totalImportant += 1;
      if (name === "20-themes-and-projection.css") {
        themeFileImportant += 1;
        const media = [];
        for (let p = decl.parent; p; p = p.parent) if (p.type === "atrule") media.push(p.params);
        if (!media.some((m) => /print|reduced-motion/.test(m))) themeFileInteractiveImportant += 1;
      }
    });
  }

  assert.ok(totalImportant <= 276, `study parts !important count (${totalImportant}) must stay <= 276 (down from 313)`);
  assert.ok(themeFileImportant <= 44, `20-themes-and-projection.css !important count (${themeFileImportant}) must stay <= 44 (down from 81)`);
  assert.ok(themeFileInteractiveImportant <= 2, `interactive !important count in 20-themes-and-projection.css (${themeFileInteractiveImportant}) must stay <= 2`);
});
