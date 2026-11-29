import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { absoluteUrls } from "../../tools/merge-release-css.mjs";
import { runRollback, selectRollbackTarget } from "../../tools/rollback-deploy.mjs";
import { AUTH_HEALTH, DB_READ, runSmoke } from "../../tools/smoke.mjs";
import {
  assertAnonymousDeskDenied,
  findPython,
  quizBundleHasNoKey
} from "../../tools/security/run_penetration_audit.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function makeQuizFixture(t, { dataMutator, chunkMutator, indexMutator } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tools-quiz-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "js/content/sheets"), { recursive: true });

  const sheets = Array.from({ length: 11 }, (_s, sitting) => ({
    id: sitting,
    epoch: "E" + sitting,
    readTime: "10 min read",
    allocatedMinutes: 10,
    scripture: "Dan " + (sitting + 1),
    title: "Sitting " + sitting,
    subtitle: "Sub " + sitting,
    quizzes: Array.from({ length: 5 }, (_q, qIdx) => ({
      question: `S${sitting} Q${qIdx}?`,
      options: ["A", "B", "C", "D"]
    }))
  }));
  if (dataMutator) dataMutator(sheets);
  fs.writeFileSync(
    path.join(dir, "js/content/sheets-data.js"),
    `window.sheetsData = ${JSON.stringify(sheets)};\nwindow.timelineEpochs = [];\n`
  );

  const stubs = sheets.map((s) => ({ id: s.id, title: s.title }));
  if (indexMutator) indexMutator(stubs);
  const indexSrc = [
    "(function () {",
    `  const sheetsData = ${JSON.stringify(stubs)};`,
    "  window.sheetsData = sheetsData;",
    "  window.StudySheets = { put(i, sheet) { sheetsData[i] = sheet; } };",
    "})();"
  ].join("\n");
  fs.writeFileSync(path.join(dir, "js/content/sheets/index.js"), indexSrc);

  sheets.forEach((sheet, sitting) => {
    const copy = structuredClone(sheet);
    if (chunkMutator) chunkMutator(copy, sitting);
    fs.writeFileSync(
      path.join(dir, `js/content/sheets/sheet-${sitting}.js`),
      `window.StudySheets.put(${sitting}, ${JSON.stringify(copy)});\n`
    );
  });
  return dir;
}

function makeSmokeFetch({ authStatus = 200, seenAuthHeaders = [] } = {}) {
  return async (url, init = {}) => {
    const target = String(url);
    if (target === AUTH_HEALTH) {
      seenAuthHeaders.push(init.headers || {});
      return new Response("{}", { status: authStatus });
    }
    if (target === DB_READ) return new Response("7", { status: 200 });
    if (target.endsWith("/__rate")) return new Response("Forbidden", { status: 403 });
    if (target.includes("/docs/") || target.includes("/tests/") || target.includes("/.git/")
      || target.includes("/wrangler.toml") || target.includes("/server.py")
      || target.includes("/tools/") || target.includes("/functions/")) {
      return new Response("Not Found", { status: 404 });
    }
    return new Response("<title>Exhibit</title>", {
      status: 200,
      headers: {
        "content-security-policy": "default-src 'self'",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "strict-transport-security": "max-age=31536000"
      }
    });
  };
}

test("merge-release-css handles quoted/unquoted url(), data URIs, and %23 without corruption", () => {
  const input = [
    '.a{background:url("../../assets/hero.jpg")}',
    ".b{background:url('../../assets/alt.jpg')}",
    ".c{background:url(../img/tile.png)}",
    '.d{background-image:url("data:image/svg+xml,<svg><rect filter=\'url(%23n)\'/></svg>")}',
    ".e{filter:url(%23n)}"
  ].join("\n");
  const out = absoluteUrls(input, "css/core/site.css");
  assert.ok(out.includes('url("/assets/hero.jpg")'));
  assert.ok(out.includes("url('/assets/alt.jpg')"));
  assert.ok(out.includes("url(/css/img/tile.png)"));
  assert.ok(out.includes("filter='url(%23n)'"));
  assert.ok(out.includes("filter:url(%23n)"));
  assert.doesNotMatch(out, /\/css\/core\/%23/);
});

test("deploy-cloudflare-pages.ps1 excludes videos and checks wrangler exit code", () => {
  const ps1 = fs.readFileSync(path.join(ROOT, "tools/deploy-cloudflare-pages.ps1"), "utf8");
  const xdMatch = ps1.match(/\/XD[^\r\n]*/);
  assert.ok(xdMatch, "robocopy /XD line present");
  assert.match(xdMatch[0], /\bvideos\b/, "videos excluded in robocopy /XD");
  assert.match(xdMatch[0], /\bfunctions\b/, "functions still excluded");

  const deployBlock = ps1.slice(ps1.indexOf("npx wrangler pages deploy"));
  const exitCheck = deployBlock.indexOf("$LASTEXITCODE");
  const finallyIdx = deployBlock.indexOf("finally");
  assert.ok(exitCheck > 0 && exitCheck < finallyIdx, "$LASTEXITCODE checked before finally block");
  assert.match(deployBlock, /if\s*\(\$LASTEXITCODE\s*-ne\s*0\)\s*\{\s*throw\b/);

  if (process.platform === "win32") {
    const parseCmd = [
      "$errs = $null;",
      "[System.Management.Automation.Language.Parser]::ParseFile('tools/deploy-cloudflare-pages.ps1', [ref]$null, [ref]$errs) | Out-Null;",
      "if ($errs.Count -gt 0) { $errs | ForEach-Object { Write-Error $_ }; exit 1 }"
    ].join(" ");
    const res = spawnSync("powershell", ["-NoProfile", "-Command", parseCmd], { cwd: ROOT, encoding: "utf8" });
    assert.strictEqual(res.status, 0, res.stderr);
  }
});

test("rollback-deploy.mjs queries ?env=production and resolves previous target from canonical_deployment.id", async () => {
  const calls = [];
  const deployments = [
    { id: "d3", environment: "production", created_on: "2026-11-29T03:00:00Z", latest_stage: { status: "success" } },
    { id: "d2", environment: "production", created_on: "2026-11-28T03:00:00Z", latest_stage: { status: "success" } },
    { id: "d1", environment: "production", created_on: "2026-11-27T03:00:00Z", latest_stage: { status: "success" } },
    { id: "d0-fail", environment: "production", created_on: "2026-11-26T03:00:00Z", latest_stage: { status: "failure" } }
  ];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET" });
    if (String(url).endsWith("/deployments?env=production")) {
      return new Response(JSON.stringify({ success: true, result: deployments }), { status: 200 });
    }
    if (String(url).endsWith("/deployments/d1/rollback")) {
      return new Response(JSON.stringify({ success: true, result: { id: "d1" } }), { status: 200 });
    }
    return new Response(JSON.stringify({
      success: true,
      result: { canonical_deployment: { id: "d2" } }
    }), { status: 200 });
  };

  const rolledTo = await runRollback({
    env: { CLOUDFLARE_API_TOKEN: "tok", CLOUDFLARE_ACCOUNT_ID: "acc" },
    fetchImpl: fakeFetch,
    log: () => {}
  });
  assert.strictEqual(rolledTo, "d1");
  assert.ok(calls.some((c) => c.url.endsWith("/deployments?env=production")));
  assert.ok(calls.some((c) => c.url.endsWith("/deployments/d1/rollback") && c.method === "POST"));

  assert.strictEqual(selectRollbackTarget(deployments, "d3")?.id, "d2");
  assert.strictEqual(selectRollbackTarget(deployments, "d1"), null);
  assert.strictEqual(selectRollbackTarget(deployments, "missing-id"), null);
  await assert.rejects(
    () => runRollback({
      env: { CLOUDFLARE_API_TOKEN: "tok", CLOUDFLARE_ACCOUNT_ID: "acc" },
      fetchImpl: async (url) => new Response(JSON.stringify({
        success: true,
        result: String(url).includes("/deployments") ? [deployments[2]] : { canonical_deployment: { id: "d1" } }
      }), { status: 200 }),
      log: () => {}
    }),
    /No previous production deployment/
  );

  const cliRes = spawnSync(process.execPath, ["tools/rollback-deploy.mjs"], {
    cwd: ROOT,
    env: { PATH: process.env.PATH },
    encoding: "utf8"
  });
  assert.strictEqual(cliRes.status, 1);
  assert.match(cliRes.stderr, /Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID/);
});

test("smoke.mjs sends apikey header and requires HTTP 200 on AUTH_HEALTH", async () => {
  const seenPass = [];
  const okRun = await runSmoke({
    site: "https://example.test",
    fetchImpl: makeSmokeFetch({ authStatus: 200, seenAuthHeaders: seenPass }),
    retryDelayMs: 0,
    log: () => {}
  });
  assert.strictEqual(okRun.ok, true);
  assert.strictEqual(seenPass.length, 1);
  assert.ok(seenPass[0].apikey, "AUTH_HEALTH request must include apikey header");

  for (const badStatus of [401, 403, 404]) {
    const badRun = await runSmoke({
      site: "https://example.test",
      fetchImpl: makeSmokeFetch({ authStatus: badStatus }),
      retryDelayMs: 0,
      log: () => {}
    });
    assert.strictEqual(badRun.ok, false, `status ${badStatus} on AUTH_HEALTH must fail`);
    assert.strictEqual(badRun.failed.length, 1);
    assert.strictEqual(badRun.failed[0].name, "sign-in service answers");
  }
});

test("run_penetration_audit.mjs PT-22 treats 200, 201, and 204 as unexpected anonymous success", () => {
  assert.doesNotThrow(() => assertAnonymousDeskDenied([{ status: 401 }, { status: 403 }, { status: 404 }]));
  for (const status of [200, 201, 204]) {
    assert.throws(() => assertAnonymousDeskDenied([{ status: 401 }, { status }]), /anonymous desk call/);
  }
});

test("run_penetration_audit.mjs PT-14 selects cross-platform Python launcher cleanly", () => {
  const triedWin = [];
  const winPick = findPython((cmd, args) => {
    triedWin.push([cmd, args]);
    return cmd === "python" ? { status: 0 } : { status: 1 };
  }, "win32");
  assert.deepEqual(winPick, ["python", []]);
  assert.deepEqual(triedWin, [["py", ["-3", "--version"]], ["python", ["--version"]]]);

  const triedPosix = [];
  const posixPick = findPython((cmd, args) => {
    triedPosix.push([cmd, args]);
    return cmd === "python3" ? { status: 0 } : { status: 1 };
  }, "linux");
  assert.deepEqual(posixPick, ["python3", []]);
  assert.deepEqual(triedPosix, [["python3", ["--version"]]]);

  assert.throws(() => findPython(() => ({ status: 1 }), "linux"), /no Python 3/);
  const realPick = findPython();
  assert.ok(Array.isArray(realPick) && typeof realPick[0] === "string");
});

test("run_penetration_audit.mjs PT-08 requires zero diagnostics and explanation in sheets-data.js and sheets/*", (t) => {
  const cleanDir = makeQuizFixture(t);
  assert.match(quizBundleHasNoKey(cleanDir), /55 quizzes/);

  const dataDiagDir = makeQuizFixture(t, {
    dataMutator: (sheets) => { sheets[0].quizzes[0].diagnostics = ["", "wrong"]; }
  });
  assert.throws(() => quizBundleHasNoKey(dataDiagDir), /sheets-data\.js.*diagnostics/);

  const dataExpDir = makeQuizFixture(t, {
    dataMutator: (sheets) => { sheets[2].quizzes[1].explanation = "hint"; }
  });
  assert.throws(() => quizBundleHasNoKey(dataExpDir), /sheets-data\.js.*explanation/);

  const chunkDiagDir = makeQuizFixture(t, {
    chunkMutator: (sheet, sitting) => {
      if (sitting === 3) sheet.quizzes[0].diagnostics = [];
    }
  });
  assert.throws(() => quizBundleHasNoKey(chunkDiagDir), /sheets\/\*.*diagnostics/);

  const chunkExpDir = makeQuizFixture(t, {
    chunkMutator: (sheet, sitting) => {
      if (sitting === 4) sheet.quizzes[2].explanation = "";
    }
  });
  assert.throws(() => quizBundleHasNoKey(chunkExpDir), /sheets\/\*.*explanation/);

  const indexLeakDir = makeQuizFixture(t, {
    indexMutator: (stubs) => { stubs[0].quizzes = [{ question: "x", options: ["a", "b"] }]; }
  });
  assert.throws(() => quizBundleHasNoKey(indexLeakDir), /index\.js.*quiz/);
});
