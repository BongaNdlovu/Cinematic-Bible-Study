import assert from "assert";
import { studyPageSource } from './_sources.mjs';
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

/* 1. The shipped curriculum carries no answer key. */
global.window = {};
new Function(read("js/content/sheets-data.js"))();
const sheetsData = global.window.sheetsData;
assert.ok(Array.isArray(sheetsData) && sheetsData.length === 11, "eleven sittings load");

let total = 0;
sheetsData.forEach((sheet, sitting) => {
  assert.ok(Array.isArray(sheet.quizzes) && sheet.quizzes.length === 5, `sitting ${sitting} has 5 quizzes`);
  sheet.quizzes.forEach((quiz, qIdx) => {
    total += 1;
    assert.strictEqual("correct" in quiz, false, `quiz ${sitting}/${qIdx} must not ship a correct index`);
    assert.strictEqual("diagnostics" in quiz, false, `quiz ${sitting}/${qIdx} must not ship diagnostics`);
    assert.strictEqual("explanation" in quiz, false, `quiz ${sitting}/${qIdx} must not ship explanation`);
    assert.ok(Array.isArray(quiz.options) && quiz.options.length >= 2, `quiz ${sitting}/${qIdx} has options`);
  });
});
assert.strictEqual(total, 55, "all 55 checkpoint quizzes are present");

/* 2. The answer key lives in the server migration, covering every quiz. */
const sql = read("db/migrations/010-quiz-integrity.sql");
assert.ok(sql.includes("create table if not exists public.exhibit_quiz_keys"), "migration creates the key table");
assert.ok(sql.includes("security definer"), "grading RPC runs as the definer");
assert.ok(sql.includes("revoke all on public.exhibit_quiz_passes from anon, authenticated, public;"), "learners cannot write their own quiz passes");
assert.ok(/if v_correct and auth\.uid\(\) is not null then\s+insert into public\.exhibit_quiz_passes/.test(sql), "a correct graded answer is recorded as a pass");
const pending = read("db/migrations/011-pending-migrations.sql");
assert.ok(pending.includes("insert into public.exhibit_quiz_passes"), "re-running the pending bundle keeps recording passes");
["db/migrations/022-rate-limits-gaps.sql", "db/migrations/010-quiz-integrity.sql", "db/migrations/011-pending-migrations.sql"].forEach((rel) => {
  const src = read(rel);
  const start = src.indexOf("create or replace function public.verify_quiz_answer(");
  assert.ok(start >= 0, `${rel} defines verify_quiz_answer`);
  const body = src.slice(start, src.indexOf("$$;", start));
  assert.ok(body.includes("'correct_idx', case when v_correct then v_key.correct_idx end,"), `${rel}: verify_quiz_answer returns correct_idx only for a correct pick`);
  assert.strictEqual(/'correct_idx',\s*v_key\.correct_idx\s*[,)]/.test(src), false, `${rel}: verify_quiz_answer must not return correct_idx whatever was picked`);
});
const seed = new Set();
const tuple = /\((\d+),\s*(\d+),\s*(\d+),\s*'/g;
let m;
while ((m = tuple.exec(sql)) !== null) seed.add(`${m[1]}/${m[2]}`);
assert.strictEqual(seed.size, 55, "the migration seeds all 55 keys");
for (let s = 0; s < 11; s++) {
  for (let q = 0; q < 5; q++) {
    assert.ok(seed.has(`${s}/${q}`), `key seeded for sitting ${s} question ${q}`);
  }
}

/* 3. QuizGate grades through the RPC and fails closed without a session. */
global.window = { location: { hostname: "127.0.0.1" } };
global.localStorage = {
  store: {},
  getItem(k) { return this.store[k] ?? null; },
  setItem(k, v) { this.store[k] = String(v); },
  removeItem(k) { delete this.store[k]; }
};
global.location = global.window.location;

const rpcCalls = [];
let rpcReply = { data: { correct: true, correct_idx: 2, note: "Correct! Server note.", explanation: "Server explanation.", diagnostic: "" }, error: null };
let currentUser = { id: "learner-1" };
global.window.ScrollAuth = {
  getUser: () => currentUser,
  getClient: () => ({
    rpc: (name, args) => {
      rpcCalls.push({ name, args });
      if (rpcReply.reject) return Promise.reject(rpcReply.reject);
      return Promise.resolve({ data: rpcReply.data, error: rpcReply.error });
    }
  })
};
new Function(read("js/core/core.js"))();
new Function(read("js/pages/study/quiz-gate.js"))();
const QuizGate = global.window.QuizGate;

let res = await QuizGate.verify(4, 2, 2);
assert.deepStrictEqual(rpcCalls[0], { name: "verify_quiz_answer", args: { p_sitting: 4, p_q_idx: 2, p_chosen: 2 } }, "RPC args map to sitting/question/choice");
assert.deepStrictEqual(res, { ok: true, correct: true, correctIdx: 2, note: "Correct! Server note.", explanation: "Server explanation.", diagnostic: "" }, "a correct answer returns the server note and explanation");

rpcReply = { data: { correct: false, correct_idx: null, note: "", explanation: "", diagnostic: "Misconception note." }, error: null };
res = await QuizGate.verify(0, 0, 3);
assert.strictEqual(res.correct, false, "a wrong answer is graded false");
assert.strictEqual(res.correctIdx, null, "a wrong pick does not reveal which option is right");
assert.strictEqual(res.diagnostic, "Misconception note.", "a wrong pick returns only its diagnostic");

rpcReply = { error: { message: "rate_limit" } };
res = await QuizGate.verify(0, 0, 1);
assert.deepStrictEqual(res, { ok: false, error: "rate_limit" }, "rate_limit error from Postgres is recognized");

rpcReply = { error: { message: "Could not find the function public.verify_quiz_answer" } };
res = await QuizGate.verify(0, 0, 1);
assert.deepStrictEqual(res, { ok: false, error: "missing_rpc" }, "a missing migration surfaces as missing_rpc");

rpcReply = { reject: new Error("Failed to fetch") };
res = await QuizGate.verify(0, 0, 1);
assert.strictEqual(res.ok, false, "network failure fails closed");

rpcReply = { error: { code: "42501", message: "permission denied for function verify_quiz_answer" } };
res = await QuizGate.verify(0, 0, 1);
assert.deepStrictEqual(res, { ok: false, error: "forbidden" }, "a permission-denied reply fails closed and surfaces the forbidden class (dedicated membership panel; the answer is never graded)");

currentUser = null;
const callsBefore = rpcCalls.length;
res = await QuizGate.verify(0, 0, 1);
assert.deepStrictEqual(res, { ok: false, error: "not_authenticated" }, "a signed-out visitor is told to sign in");
assert.strictEqual(rpcCalls.length, callsBefore, "a signed-out visitor does not call the RPC");

rpcReply = { data: { correct: true, correct_idx: 2, note: "" }, error: null };
global.window.ScrollAuth.ready = () => new Promise((resolve) => setTimeout(() => {
  currentUser = { id: "learner-1" };
  resolve();
}, 10));
res = await QuizGate.verify(0, 0, 2);
assert.strictEqual(res.ok, true, "an early answer waits for the saved session before checking sign-in");
delete global.window.ScrollAuth.ready;

/* 4. Without a Supabase client: practice mode under the QA mock, closed otherwise. */
global.window.ScrollAuth.getClient = () => null;
global.localStorage.store.baQaMockSession = JSON.stringify({ user: { id: "qa" } });
res = await QuizGate.verify(0, 0, 1);
assert.deepStrictEqual(res, { ok: true, correct: true, correctIdx: 1, note: "", explanation: "", diagnostic: "" }, "QA mock session gets practice mode");

delete global.localStorage.store.baQaMockSession;
res = await QuizGate.verify(0, 0, 1);
assert.deepStrictEqual(res, { ok: false, error: "not_authenticated" }, "signed-out visitors fail closed");

/* 5. No consumer reads a plaintext key anymore. */
assert.strictEqual(/\b(q|quiz|questionData)\.correct\b/.test(studyPageSource()), false, "the study page scripts never read q.correct");
assert.strictEqual(/q\.correct|correctIdx\s*=\s*q\.correct/.test(read("qa-e2e/production-audit.mjs")), false, "the e2e audit no longer reads the key");
assert.ok(studyPageSource().includes("QuizGate.verify"), "the study page grades through QuizGate");
assert.ok(studyPageSource().includes("Answer checking is available to signed-in members."), "signed-out answers point to the Account page");

/* 6. The per-sitting files the page loads are built from sheets-data.js and carry no key either. */
const { render } = await import("../build_study_sheets.mjs");
const built = render().files;
Object.keys(built).forEach((name) => {
  assert.strictEqual(read("js/content/sheets/" + name), built[name], `js/content/sheets/${name} matches sheets-data.js (run node tools/build_study_sheets.mjs)`);
  assert.strictEqual(/"correct"\s*:/.test(built[name]), false, `js/content/sheets/${name} ships no correct index`);
  assert.strictEqual(/"diagnostics"\s*:/.test(built[name]), false, `js/content/sheets/${name} ships no diagnostics`);
  assert.strictEqual(/"explanation"\s*:/.test(built[name]), false, `js/content/sheets/${name} ships no explanation`);
});

console.log("quiz integrity: key scrubbed, server seed complete, RPC grading, fail-closed paths hold");
