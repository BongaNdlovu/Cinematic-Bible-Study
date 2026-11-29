import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LINK = /^(\s*)<link rel="stylesheet" href="(css\/[^"?]+\.css)(?:\?[^"]*)?">\s*$/;
const SKIP_URL = /^(data:|#|%23|\/|https?:)/i;

function findClosingQuote(css, start, quote) {
  for (let i = start; i < css.length; i += 1) {
    if (css[i] === "\\") { i += 1; continue; }
    if (css[i] === quote) return i;
  }
  return -1;
}

function parseCssUrl(css, openParen) {
  let i = openParen + 1;
  while (i < css.length && /\s/.test(css[i])) i += 1;
  const quote = css[i] === '"' || css[i] === "'" ? css[i] : "";
  if (quote) {
    const end = findClosingQuote(css, i + 1, quote);
    if (end < 0) return null;
    let close = end + 1;
    while (close < css.length && /\s/.test(css[close])) close += 1;
    if (css[close] !== ")") return null;
    return { quote, target: css.slice(i + 1, end), end: close + 1 };
  }
  let depth = 1;
  let j = i;
  for (; j < css.length && depth > 0; j += 1) {
    if (css[j] === "\\") { j += 1; continue; }
    if (css[j] === "(") depth += 1;
    else if (css[j] === ")") depth -= 1;
  }
  if (depth !== 0) return null;
  return { quote: "", target: css.slice(i, j - 1).trim(), end: j };
}

export function absoluteUrls(css, fromRel) {
  const dir = path.posix.dirname(fromRel);
  let out = "";
  let cursor = 0;
  const opener = /(?<![a-zA-Z0-9_-])url\(/gi;
  let match;
  while ((match = opener.exec(css)) !== null) {
    const parsed = parseCssUrl(css, match.index + 3);
    if (!parsed) continue;
    out += css.slice(cursor, match.index);
    const target = parsed.target.trim();
    if (!target || SKIP_URL.test(target)) {
      out += css.slice(match.index, parsed.end);
    } else {
      const resolved = path.posix.normalize(path.posix.join(dir, target));
      out += resolved.startsWith("..")
        ? css.slice(match.index, parsed.end)
        : "url(" + parsed.quote + "/" + resolved + parsed.quote + ")";
    }
    cursor = parsed.end;
    opener.lastIndex = parsed.end;
  }
  return out + css.slice(cursor);
}

export function linkRuns(lines) {
  const runs = [];
  let current = null;
  lines.forEach((line, index) => {
    const m = LINK.exec(line);
    if (!m) {
      current = null;
      return;
    }
    if (!current) {
      current = { start: index, indent: m[1], files: [] };
      runs.push(current);
    }
    current.files.push(m[2]);
  });
  return runs.filter((run) => run.files.length > 1);
}

export function mergePage(stage, page) {
  const htmlPath = path.join(stage, page);
  const text = fs.readFileSync(htmlPath, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const runs = linkRuns(lines);
  if (!runs.length) return [];
  const name = page.replace(/\.html$/, "");
  const made = [];
  runs.slice().reverse().forEach((run, back) => {
    const n = runs.length - back;
    const bundleRel = "css/bundles/" + name + "-" + n + ".css";
    const body = run.files.map((rel) => absoluteUrls(fs.readFileSync(path.join(stage, rel), "utf8"), rel)).join("\n");
    fs.mkdirSync(path.join(stage, "css/bundles"), { recursive: true });
    fs.writeFileSync(path.join(stage, bundleRel), body);
    lines.splice(run.start, run.files.length, run.indent + '<link rel="stylesheet" href="' + bundleRel + '">');
    made.push({ bundle: bundleRel, files: run.files.length });
  });
  fs.writeFileSync(htmlPath, lines.join(eol));
  return made.reverse();
}

function main() {
  const stage = path.resolve(process.argv[2] || "");
  if (!process.argv[2] || !fs.existsSync(path.join(stage, "css"))) {
    console.error("usage: node tools/merge-release-css.mjs <stage-dir>");
    process.exit(2);
  }
  const pages = fs.readdirSync(stage).filter((f) => f.endsWith(".html"));
  let merged = 0;
  for (const page of pages) {
    for (const made of mergePage(stage, page)) {
      merged += made.files;
      console.log("merge-release-css: " + page + " -> " + made.bundle + " (" + made.files + " files)");
    }
  }
  console.log("merge-release-css: merged " + merged + " stylesheet links");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
