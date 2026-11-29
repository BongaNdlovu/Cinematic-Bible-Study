import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { absoluteUrls, linkRuns, mergePage } from "../../tools/merge-release-css.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function stageWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merge-css-"));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}

test("relative urls become site paths; data, fragment, absolute and external urls are kept", () => {
  const css = '.a{background:url("../../assets/site/hall-bg.jpg")} .b{background:url(data:image/png;base64,AA)} .c{fill:url(#g)} .d{x:url(/x.png)} .e{x:url(https://e.test/y.png)}';
  const out = absoluteUrls(css, "css/core/site.css");
  assert.match(out, /url\("\/assets\/site\/hall-bg\.jpg"\)/);
  assert.match(out, /url\(data:image\/png;base64,AA\)/);
  assert.match(out, /url\(#g\)/);
  assert.match(out, /url\(\/x\.png\)/);
  assert.match(out, /url\(https:\/\/e\.test\/y\.png\)/);
});

test("only unbroken runs of two or more plain local stylesheet links are merged", () => {
  const lines = [
    '  <link rel="stylesheet" href="css/a.css?v=1">',
    '  <script src="x.js"></script>',
    '  <link rel="stylesheet" href="css/b.css">',
    '  <link rel="stylesheet" href="css/c.css">',
    '  <link rel="stylesheet" href="https://fonts.example/f.css">',
    '  <link rel="stylesheet" href="css/d.css" media="print">',
    '  <link rel="stylesheet" href="css/e.css">',
    '  <link rel="stylesheet" href="css/f.css">'
  ];
  const runs = linkRuns(lines);
  assert.deepEqual(runs.map((r) => r.files), [["css/b.css", "css/c.css"], ["css/e.css", "css/f.css"]]);
});

test("a merged page keeps the cascade order and its other tags", () => {
  const dir = stageWith({
    "page.html": [
      "<head>",
      '  <link rel="stylesheet" href="css/one.css">',
      '  <link rel="stylesheet" href="css/two.css">',
      '  <script src="s.js"></script>',
      '  <link rel="stylesheet" href="css/three.css">',
      '  <link rel="stylesheet" href="css/sub/four.css">',
      "</head>"
    ].join("\r\n"),
    "css/one.css": ".x{color:red}",
    "css/two.css": ".x{color:blue}",
    "css/three.css": ".y{color:green}",
    "css/sub/four.css": '.z{background:url("../img.png")}'
  });
  const made = mergePage(dir, "page.html");
  assert.deepEqual(made.map((m) => m.bundle), ["css/bundles/page-1.css", "css/bundles/page-2.css"]);
  const html = fs.readFileSync(path.join(dir, "page.html"), "utf8");
  assert.ok(html.includes("\r\n"), "line endings are kept");
  assert.deepEqual(html.split(/\r?\n/), [
    "<head>",
    '  <link rel="stylesheet" href="css/bundles/page-1.css">',
    '  <script src="s.js"></script>',
    '  <link rel="stylesheet" href="css/bundles/page-2.css">',
    "</head>"
  ]);
  const first = fs.readFileSync(path.join(dir, "css/bundles/page-1.css"), "utf8");
  assert.ok(first.indexOf("color:red") < first.indexOf("color:blue"), "later files still win");
  const second = fs.readFileSync(path.join(dir, "css/bundles/page-2.css"), "utf8");
  assert.match(second, /url\("\/css\/img\.png"\)/);
});

test("the deploy merges stylesheets before minifying and hashing them", () => {
  const script = fs.readFileSync(new URL("../../tools/deploy-cloudflare-pages.ps1", import.meta.url), "utf8");
  const merge = script.indexOf("merge-release-css.mjs");
  const minify = script.indexOf("minify-release-css.mjs");
  const hash = script.indexOf("hash-release-assets.mjs");
  assert.ok(merge > 0 && merge < minify && minify < hash);
});

test("double-quoted, single-quoted, and unquoted urls keep data URIs and %23 fragments intact", () => {
  const css = [
    '.dq{background:url("../../assets/a.jpg")}',
    ".sq{background:url('../b.png')}",
    ".uq{background:url( ../c.png )}",
    '.svg-dq{background-image:url("data:image/svg+xml,%3Csvg%3E%3Crect filter=\'url(%23n)\'/%3E%3C/svg%3E")}',
    ".svg-sq{background-image:url('data:image/svg+xml,%3Csvg%3E%3Crect filter=\"url(%23n)\"/%3E%3C/svg%3E')}",
    ".svg-uq{background-image:url(data:image/svg+xml,<svg><rect filter=url(%23n)/></svg>)}",
    '.frag{filter:url(%23n);mask:url("%23m");clip-path:url(\'%23c\')}'
  ].join("\n");
  const out = absoluteUrls(css, "css/core/site.css");
  assert.match(out, /url\("\/assets\/a\.jpg"\)/);
  assert.match(out, /url\('\/css\/b\.png'\)/);
  assert.match(out, /url\(\/css\/c\.png\)/);
  assert.ok(out.includes("filter='url(%23n)'"));
  assert.ok(out.includes('filter="url(%23n)"'));
  assert.ok(out.includes("filter=url(%23n)"));
  assert.ok(out.includes('filter:url(%23n);mask:url("%23m");clip-path:url(\'%23c\')'));
  assert.doesNotMatch(out, /\/css\/.*%23/);
});

test("real css/core/site.css and css/pages/study/book-reader.css keep SVG filters uncorrupted", () => {
  const siteCss = fs.readFileSync(path.join(ROOT, "css/core/site.css"), "utf8");
  const siteOut = absoluteUrls(siteCss, "css/core/site.css");
  assert.ok(siteOut.includes('url("/assets/site/hall-bg.jpg")'));
  assert.ok(siteOut.includes("filter='url(%23n)'"));
  assert.doesNotMatch(siteOut, /\/css\/.*%23/);

  const readerCss = fs.readFileSync(path.join(ROOT, "css/pages/study/book-reader.css"), "utf8");
  const readerOut = absoluteUrls(readerCss, "css/pages/study/book-reader.css");
  assert.strictEqual(readerOut, readerCss);
  assert.ok(readerOut.includes("filter='url(%23f)'"));

  const allCss = fs.readdirSync(path.join(ROOT, "css"), { recursive: true })
    .map((n) => String(n).replace(/\\/g, "/"))
    .filter((n) => n.endsWith(".css"));
  for (const rel of allCss) {
    const body = fs.readFileSync(path.join(ROOT, "css", rel), "utf8");
    const rewritten = absoluteUrls(body, "css/" + rel);
    assert.doesNotMatch(rewritten, /\/css\/.*%23/, rel + " must not corrupt %23 fragments");
  }
});

test("real site pages merge and pass release CSS minification without corrupting SVG filters", (t) => {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "merge-release-real-"));
  t.after(() => fs.rmSync(stage, { recursive: true, force: true }));
  fs.cpSync(path.join(ROOT, "css"), path.join(stage, "css"), { recursive: true });
  const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
  for (const page of pages) {
    fs.copyFileSync(path.join(ROOT, page), path.join(stage, page));
    mergePage(stage, page);
  }
  const run = spawnSync(
    process.execPath,
    [path.join(ROOT, "tools/minify-release-css.mjs"), stage],
    { encoding: "utf8" }
  );
  assert.strictEqual(run.status, 0, run.stderr);
  const bundles = fs.readdirSync(path.join(stage, "css/bundles"));
  assert.ok(bundles.length > 0, "at least one page bundle was produced");
  for (const bundle of bundles) {
    const body = fs.readFileSync(path.join(stage, "css/bundles", bundle), "utf8");
    assert.doesNotMatch(body, /\/css\/.*%23/, bundle + " must not contain rewritten %23 fragments");
  }
});
