import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildAll, loadSittings, jpegSize } from "../../tools/build_sitting_previews.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ORIGIN = "https://cinematic-bible-study-daniel.pages.dev";
const MEMBER_PAGES = ["study", "map", "gallery", "account", "insights"];
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

let cache = null;
function built() {
  if (!cache) cache = buildAll(ROOT);
  return cache;
}

function escHtml(text) {
  return String(text)
    .replace(/&bull;/g, "•")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sittingPages() {
  const box = {};
  vm.runInNewContext(read("js/content/sitting-pages.js"), { window: box });
  return box.SittingPages;
}

function rawSittings() {
  const box = {};
  new Function("window", read("js/content/sheets-data.js"))(box);
  return box.sheetsData;
}

function extractFunction(source, start) {
  const at = source.indexOf(start);
  assert.ok(at >= 0, "missing " + start);
  let depth = 0;
  for (let i = source.indexOf("{", at); i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(at, i + 1);
  }
  throw new Error("unclosed " + start);
}

function htmlPages() {
  return [...built().entries()].filter(([rel]) => rel.endsWith(".html"));
}

test("every sitting has a preview page with its title, class question, what-to-expect line and a sign-in link to that sitting", () => {
  const all = loadSittings(ROOT);
  assert.equal(all.length, 11);
  for (const s of all) {
    const html = built().get("sittings/" + s.slug + ".html");
    assert.ok(html, "no page for " + s.slug);
    assert.ok(html.includes('<h1 class="sp-title" id="sp-title">' + escHtml(s.title) + "</h1>"), s.slug + " title");
    assert.ok(html.includes(escHtml(s.question)), s.slug + " class question");
    assert.ok(html.includes(escHtml(s.expect)), s.slug + " what-to-expect line");
    assert.ok(html.includes('href="account.html?next=' + encodeURIComponent("study.html?sheet=" + s.index) + '"'), s.slug + " sign-in link");
  }
});

test("preview pages carry no lesson text, quiz questions or answer options", () => {
  const raw = rawSittings();
  const allowed = raw.flatMap((s) => {
    const info = s.infographic || {};
    const ask = s.facilitator && Array.isArray(s.facilitator.askClass) ? s.facilitator.askClass[0] : "";
    const expect = s.guide && s.guide.intro ? s.guide.intro.expect : "";
    return [s.title, s.subtitle, s.scripture, ask, expect, info.alt, info.title];
  }).join(" | ");
  const pages = htmlPages().map(([, html]) => html);
  for (const [index, sheet] of raw.entries()) {
    const secrets = [];
    for (const q of sheet.quizzes || []) {
      secrets.push(String(q.question).slice(0, 60));
      for (const option of q.options || []) secrets.push(String(option).slice(0, 60));
    }
    const body = String(sheet.content).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    for (let at = 200; at < body.length - 80; at += 1500) secrets.push(body.slice(at, at + 60));
    const checked = secrets.filter((secret) => secret.length >= 25 && !allowed.includes(secret));
    for (const html of pages) {
      for (const secret of checked) assert.ok(!html.includes(secret) && !html.includes(escHtml(secret)), "sitting " + index + " text on a public page: " + secret);
    }
  }
});

test("each preview's audio clip, share image and roadmap image exist, and share images are 1200 by 630", () => {
  for (const s of loadSittings(ROOT)) {
    const html = built().get("sittings/" + s.slug + ".html");
    for (const rel of [s.clip, s.share, s.roadmap.webp, s.roadmap.jpg, s.cover]) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel + " is missing");
    assert.ok(html.includes('<audio class="sp-audio" controls preload="none" src="' + s.clip + '">'), s.slug + " audio");
    assert.ok(html.includes('<meta property="og:image" content="' + ORIGIN + "/" + s.share + '">'), s.slug + " share image");
    assert.deepEqual(jpegSize(fs.readFileSync(path.join(ROOT, s.share))), { width: 1200, height: 630 });
  }
});

test("the sitemap lists the home page, the sittings hub, every preview and the open pages, and no member page", () => {
  const locs = [...built().get("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const want = [
    ORIGIN + "/",
    ORIGIN + "/sittings/",
    ...loadSittings(ROOT).map((s) => ORIGIN + "/sittings/" + s.slug),
    ...["reviews", "privacy", "terms"].map((p) => ORIGIN + "/" + p)
  ];
  assert.deepEqual(locs, want);
  for (const p of MEMBER_PAGES) assert.ok(!locs.some((u) => u.endsWith("/" + p)), p + " is a member page");
});

test("robots.txt keeps crawlers out of member pages and points to the sitemap", () => {
  const lines = built().get("robots.txt").split("\n");
  assert.equal(lines[0], "User-agent: *");
  for (const p of MEMBER_PAGES) assert.ok(lines.includes("Disallow: /" + p), "Disallow: /" + p);
  assert.ok(!lines.some((l) => /^Disallow: \/(sittings|$)/.test(l)), "the previews must stay open to crawlers");
  assert.ok(lines.includes("Sitemap: " + ORIGIN + "/sitemap.xml"));
});

test("SittingPages names eleven unique slugs and a preview path for each sitting", () => {
  const pages = sittingPages();
  assert.equal(pages.slugs.length, 11);
  assert.equal(new Set(pages.slugs).size, 11);
  assert.equal(pages.labels.length, 11);
  assert.equal(pages.previewPath(2), "sittings/daniel-2.html");
  assert.equal(pages.previewPath("10"), "sittings/daniel-10-12.html");
  assert.equal(pages.previewPath(99), "sittings/index.html");
});

test("a guest's locked volume on the shelf links to that sitting's preview", () => {
  const context = { window: { SittingPages: sittingPages() }, J: null, signedIn: () => false, encodeURIComponent };
  const lockTarget = vm.runInNewContext(extractFunction(read("js/pages/index/shelf.js"), "function lockTarget(i)") + "; lockTarget", context);
  const target = lockTarget(4);
  assert.equal(target.href, "sittings/daniel-4.html");
  assert.equal(target.action, "Preview this sitting");
  const main = read("js/pages/index/main.js");
  const pagesAt = main.indexOf("import '/js/content/sitting-pages.js';");
  assert.ok(pagesAt >= 0 && pagesAt < main.indexOf("import '/js/pages/index/shelf.js';"), "the home page loads SittingPages before the shelf");
});

test("the study's Share button sends the sitting's preview page and keeps the referral code", () => {
  const source = extractFunction(read("js/pages/study/lesson-connect.js"), "export function enrollmentUrl()").replace(/^export /, "");
  const context = {
    URL,
    currentSheetIndex: 3,
    window: {
      SittingPages: sittingPages(),
      location: { origin: "https://example.test", href: "https://example.test/study.html?sheet=3" },
      Insights: { inviteUrl: (i) => "https://example.test/index.html?ref=abc123&s=" + i }
    }
  };
  const enrollmentUrl = vm.runInNewContext(source + "; enrollmentUrl", context);
  assert.equal(enrollmentUrl(), "https://example.test/sittings/daniel-3.html?ref=abc123&s=3");
  assert.ok(read("js/pages/study/main.js").includes("import '/js/content/sitting-pages.js';"), "the study loads SittingPages");
});

test("the preview builder's --check passes against the committed pages", () => {
  const run = spawnSync(process.execPath, ["tools/build_sitting_previews.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});

test("preview pages set the base address to the site root and use no fragment links", () => {
  for (const [rel, html] of htmlPages()) {
    assert.ok(html.includes('<base href="/">'), rel);
    assert.ok(!/href="#/.test(html), rel + " has a fragment link");
  }
});

test("preview pages load only shared files and their own page folder", () => {
  const allowed = /^(css\/(core|features|pages\/sitting)\/|js\/(core|pages\/sitting)\/|vendor\/|https:\/\/fonts\.googleapis\.com\/)/;
  for (const [rel, html] of htmlPages()) {
    const refs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"|<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"|<link[^>]*href="([^"]+)"[^>]*rel="stylesheet"/g)].map((m) => m[1] || m[2] || m[3]);
    assert.ok(refs.length > 0, rel);
    for (const ref of refs) assert.match(ref, allowed, rel + " loads " + ref);
  }
  const imports = [...read("js/pages/sitting/main.js").matchAll(/^import '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const spec of imports) assert.match(spec, /^\/js\/(core|features|content|pages\/sitting)\//);
});

test("the home page's site tabs link to the sittings hub", () => {
  assert.ok(read("index.html").includes('<a class="sh-tab" href="sittings/index.html">Sittings</a>'));
});
