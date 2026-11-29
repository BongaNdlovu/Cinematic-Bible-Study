import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cf = fs.readFileSync(path.join(ROOT, "tools/deploy-cloudflare-pages.ps1"), "utf8");

assert(cf.includes(" docs"), "Cloudflare stage must exclude the docs folder");
assert(cf.includes("README.md"), "Cloudflare stage must exclude README.md");
assert(cf.includes("ARCHITECTURE.md"), "Cloudflare stage must exclude ARCHITECTURE.md");
assert(cf.includes("SECURITY_ARCHITECTURE.md"), "Cloudflare stage must exclude SECURITY_ARCHITECTURE.md");
assert(cf.includes("PERFORMANCE.md"), "Cloudflare stage must exclude PERFORMANCE.md");
assert(cf.includes("UI.md"), "Cloudflare stage must exclude UI.md");
assert(cf.includes("package.json"), "Cloudflare stage must exclude package.json");
assert(cf.includes("package-lock.json"), "Cloudflare stage must exclude package-lock.json");
assert(cf.includes("server.py"), "Cloudflare stage must exclude server.py");
assert(cf.includes(".oxlintrc.json"), "Cloudflare stage must exclude .oxlintrc.json");
assert(cf.includes("vercel.json"), "Cloudflare stage must exclude vercel.json");
assert(cf.includes("wrangler.toml"), "Cloudflare stage must exclude wrangler.toml");
assert(cf.includes(" backups"), "Cloudflare stage must exclude backups folder");
assert(cf.includes(" workers"), "Cloudflare stage must exclude workers folder");
assert(cf.includes(" qa-e2e"), "Cloudflare stage must exclude qa-e2e folder");
assert(cf.includes("start_website.bat"), "Cloudflare stage must exclude start_website.bat");

for (const name of ["skills-lock.json", "tailwind.study.config.js", "three.core.js", "three.module.js", "study-tailwind-src.css", "glossary-enrichment-overrides.json", "sheets-data.js"]) {
  assert(cf.includes(" " + name), "Cloudflare stage must exclude " + name);
}
assert(/\/XD[^\n]* functions /.test(cf.replace(/\r/g, "")), "Cloudflare stage must not upload the functions source as static files");
assert(!/three\.(core|module)\.min\.js/.test(cf.split("/NFL")[0]), "Cloudflare stage must keep the minified three.js builds");
assert(cf.includes("$dotLeft"), "Cloudflare stage must abort when a dotfile survives anywhere in the bundle");
assert(cf.includes("$exampleLeft"), "Cloudflare stage must abort when an example config survives hashing");

const unminified = [];
function scan(dir) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (["node_modules", ".git", "tools", "docs", "qa", "qa-e2e", "workers", "_mig", "functions"].includes(rel) || entry.name.startsWith(".")) continue;
      scan(rel);
    } else if (/\.(html|js|mjs|css|json)$/.test(entry.name) && !/^vendor\/three\/build\/three\.(core|module)\.js$/.test(rel) && !["package-lock.json", "tailwind.study.config.js"].includes(rel)) {
      const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
      if (/three\.(core|module)\.js/.test(text)) unminified.push(rel);
    }
  }
}
scan("");
assert.deepStrictEqual(unminified, [], "no shipped page or script may load the unminified three.js builds the deploy drops");

const routes = JSON.parse(fs.readFileSync(path.join(ROOT, "_routes.json"), "utf8"));
assert.strictEqual(routes.version, 1, "_routes.json must be version 1");
assert(!routes.include.includes("/*"), "_routes.json must serve pages as static files, so page views never spend the Functions request quota");
assert(routes.include.length + routes.exclude.length <= 100, "_routes.json must stay within the 100 rule limit");
function matches(rules, p) {
  return rules.some((rule) => new RegExp("^" + rule.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$").test(p));
}
function routed(p) {
  return matches(routes.include, p) && !matches(routes.exclude, p);
}
const protectedPaths = [
  "/docs/plan.md", "/tools/deploy-cloudflare-pages.ps1", "/db/migrations/010-quiz-integrity.sql", "/tests/unit/middleware.test.mjs", "/backups/db.sql", "/workers/exhibit-rate-gate/src/index.js",
  "/qa/proofs/x.png", "/originals/a.glb", "/_factcheck/meta.json", "/_mig/index.json", "/functions/_middleware.js",
  "/README.md", "/ARCHITECTURE.md", "/SECURITY_ARCHITECTURE.md", "/PERFORMANCE.md", "/UI.md", "/package.json", "/package-lock.json", "/server.py", "/vercel.json", "/wrangler.toml",
  "/start_website.bat", "/middleware.js", "/__wiring_check.mjs", "/.env", "/.git/config"
];
for (const p of protectedPaths) assert(routed(p), "_routes.json must keep " + p + " behind the middleware");
for (const p of ["/__rate", "/csp-report"]) assert(routed(p), "_routes.json must send " + p + " to the middleware");
for (const p of ["/", "/study.html", "/study", "/map.html", "/account.html", "/404.html", "/assets/a.jpg", "/js/core/auth.js", "/css/core/site.css", "/vendor/v.js", "/models/m.glb", "/bible/kjv.json"]) {
  assert(!routed(p), "_routes.json must serve " + p + " without invoking Functions");
}

const { onRequest } = await import("../../functions/_middleware.js");
for (const p of protectedPaths) {
  let reached = false;
  const res = await onRequest({
    request: new Request("https://example.test" + p),
    env: {},
    next: () => { reached = true; return new Response("SERVED"); },
    waitUntil: () => {}
  });
  assert(res.status === 404 && !reached, p + " must be denied by the middleware");
}

for (const gone of ["vercel.json", "middleware.js", ".vercelignore", "tools/deploy-vercel.ps1"]) {
  assert(!fs.existsSync(path.join(ROOT, gone)), gone + " must stay removed: the site deploys only to Cloudflare Pages");
}
assert(!fs.readFileSync(path.join(ROOT, "package.json"), "utf8").includes("vercel"), "package.json must not offer a Vercel deploy");
assert(!fs.readFileSync(path.join(ROOT, "tools/rollback-deploy.mjs"), "utf8").includes("vercel"), "the rollback script must not call Vercel");

const report = await onRequest({
  request: new Request("https://example.test/csp-report", {
    method: "POST",
    body: '{"csp-report":{"blocked-uri":"https://secret.example/token","violated-directive":"script-src"}}'
  }),
  env: {},
  next: () => new Response("SERVED"),
  waitUntil: () => {}
});
const reportText = await report.text();
assert.strictEqual(report.status, 503, "a CSP report is refused when the counter is down");
assert.ok(!reportText.includes("secret"), "a refused CSP report does not echo the blocked address");

const workflowDir = path.join(ROOT, ".github/workflows");
for (const name of fs.readdirSync(workflowDir).filter((entry) => /\.ya?ml$/.test(entry))) {
  const usesLines = fs.readFileSync(path.join(workflowDir, name), "utf8").split(/\r?\n/).filter((line) => /^\s*(-\s+)?uses:/.test(line));
  for (const line of usesLines) {
    assert(/uses:\s+[\w.\/-]+@[0-9a-f]{40}(\s+#.*)?$/.test(line), name + " must pin every action to a full commit: " + line.trim());
  }
}
const deployJob = (/\n  deploy:\n([\s\S]*?)(?=\n  \S|$)/.exec(fs.readFileSync(path.join(workflowDir, "ci.yml"), "utf8").replace(/\r/g, "")) || ["", ""])[1];
assert(/^    environment: production$/m.test(deployJob), "the deploy job in ci.yml must declare environment: production");

console.log("The Pages stage drops operator files, the Vercel deploy path stays removed, and static folders skip the middleware without exposing protected paths");
