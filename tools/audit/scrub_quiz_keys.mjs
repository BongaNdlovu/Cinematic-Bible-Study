/**
 * scrub_quiz_keys.mjs
 * Integrity migration for the checkpoint quizzes: removes answer keys,
 * explanations, and per-option diagnostics from client data
 * (js/content/sheets-data.js) and emits the server-side SQL key store +
 * verify_quiz_answer RPC.
 *
 * Run from the repo root:  node tools/audit/scrub_quiz_keys.mjs
 * Re-run ONLY after regenerating quiz content (tools/expand_quizzes_to_five.py):
 * the script fails if no "correct" fields remain in sheets-data.js.
 */
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DATA_FILE = path.join(ROOT, "js/content/sheets-data.js");
const SQL_FILE = path.join(ROOT, "db/migrations/010-quiz-integrity.sql");

export function loadSheetsData(source) {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "sheets-data.js" });
  const data = sandbox.window.sheetsData;
  if (!Array.isArray(data) || !data.length) throw new Error("sheetsData did not load");
  return data;
}

function sqlQuote(text) {
  return "'" + String(text).replace(/'/g, "''") + "'";
}

function stripClientQuizFields(source) {
  const lines = source.split(/\r?\n/);
  const out = [];
  let inDiagnostics = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inDiagnostics) {
      if (/^\s*\],?\s*$/.test(line)) inDiagnostics = false;
      continue;
    }
    if (/^\s*"correct":\s*\d+,?\s*$/.test(line)) continue;
    if (/^\s*"explanation":\s*"(?:[^"\\]|\\.)*",?\s*$/.test(line)) continue;
    if (/^\s*"diagnostics":\s*\[.*\],?\s*$/.test(line)) continue;
    if (/^\s*"diagnostics":\s*\[\s*$/.test(line)) {
      inDiagnostics = true;
      continue;
    }
    out.push(line);
  }
  if (inDiagnostics) throw new Error("unterminated diagnostics array while scrubbing");
  for (let i = 0; i < out.length - 1; i++) {
    if (/^\s*\},?\s*$/.test(out[i + 1]) && /,\s*$/.test(out[i])) {
      out[i] = out[i].replace(/,\s*$/, "");
    }
  }
  return out.join("\n");
}

export function scrubQuizSource(source) {
  const lines = source.split(/\r?\n/);
  const correctLine = /^\s*"correct":\s*(\d+),?\s*$/;
  const found = [];
  lines.forEach((line, i) => {
    const match = line.match(correctLine);
    if (match) found.push({ lineNo: i, correct: Number(match[1]) });
  });
  if (!found.length) {
    throw new Error('no "correct" fields found — sheets-data.js is already scrubbed');
  }

  const sheetsData = loadSheetsData(source);
  const quizzes = [];
  sheetsData.forEach((sheet, sitting) => {
    (sheet.quizzes || []).forEach((quiz, qIdx) => {
      if (typeof quiz.correct !== "number") throw new Error(`quiz ${sitting}/${qIdx} has no numeric correct field`);
      if (!Array.isArray(quiz.diagnostics) || quiz.diagnostics.length !== quiz.options.length) {
        throw new Error(`quiz ${sitting}/${qIdx} diagnostics/options length mismatch`);
      }
      const explanation = typeof quiz.explanation === "string" ? quiz.explanation : "";
      const note = quiz.diagnostics[quiz.correct] || "";
      const diagnostics = quiz.diagnostics.map((d, idx) => (idx === quiz.correct ? "" : String(d || "")));
      quizzes.push({
        sitting,
        qIdx,
        correct: quiz.correct,
        note,
        diagnostics,
        explanation,
        options: quiz.options.length
      });
    });
  });
  if (quizzes.length !== found.length) {
    throw new Error(`parsed ${quizzes.length} quizzes but found ${found.length} "correct" lines`);
  }

  const scrubbed = stripClientQuizFields(source);
  const scrubbedData = loadSheetsData(scrubbed);
  scrubbedData.forEach((sheet, sitting) => {
    (sheet.quizzes || []).forEach((quiz, qIdx) => {
      if ("correct" in quiz) throw new Error(`correct survived in quiz ${sitting}/${qIdx}`);
      if ("diagnostics" in quiz) throw new Error(`diagnostics survived in quiz ${sitting}/${qIdx}`);
      if ("explanation" in quiz) throw new Error(`explanation survived in quiz ${sitting}/${qIdx}`);
    });
  });

  return { scrubbed, quizzes, sql: buildQuizIntegritySql(quizzes) };
}

export function buildQuizIntegritySql(quizzes) {
  const seedRows = quizzes.map((q) =>
    `  (${q.sitting}, ${q.qIdx}, ${q.correct}, ${sqlQuote(q.note)}, ${sqlQuote(JSON.stringify(q.diagnostics))}::jsonb, ${sqlQuote(q.explanation)})`
  );

  return `-- Checkpoint quiz integrity. Run once in the Supabase SQL editor.
-- Moves the quiz answer key, explanations, and diagnostics out of the client bundle:
-- js/content/sheets-data.js no longer carries "correct", "explanation", or "diagnostics"
-- (tools/audit/scrub_quiz_keys.mjs). This file is the server half — deploy BEFORE the
-- client release that includes js/pages/study/quiz-gate.js.

create table if not exists public.exhibit_quiz_keys (
  sitting smallint not null,
  q_idx smallint not null,
  correct_idx smallint not null check (correct_idx between 0 and 9),
  correct_note text not null default '',
  diagnostics jsonb not null default '[]'::jsonb,
  explanation text not null default '',
  primary key (sitting, q_idx)
);

alter table public.exhibit_quiz_keys enable row level security;

-- The table is readable only through the security-definer function below.
revoke all on public.exhibit_quiz_keys from anon, authenticated, public;

create table if not exists public.exhibit_quiz_passes (
  user_id uuid not null references auth.users (id) on delete cascade,
  sitting smallint not null,
  q_idx smallint not null,
  passed_at timestamptz not null default now(),
  primary key (user_id, sitting, q_idx)
);

alter table public.exhibit_quiz_passes enable row level security;

revoke all on public.exhibit_quiz_passes from anon, authenticated, public;

create or replace function public.verify_quiz_answer(p_sitting int, p_q_idx int, p_chosen int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key public.exhibit_quiz_keys;
  v_correct boolean;
begin
  if p_chosen is null or p_chosen < 0 or p_chosen > 9
     or p_sitting is null or p_q_idx is null then
    return jsonb_build_object(
      'correct', false,
      'correct_idx', null,
      'note', '',
      'explanation', '',
      'diagnostic', '',
      'error', 'bad_input'
    );
  end if;
  perform public.exhibit_take_slot('quiz', 60, interval '1 minute');
  select * into v_key from public.exhibit_quiz_keys
    where sitting = p_sitting and q_idx = p_q_idx;
  if not found then
    return jsonb_build_object(
      'correct', false,
      'correct_idx', null,
      'note', '',
      'explanation', '',
      'diagnostic', '',
      'error', 'not_found'
    );
  end if;
  v_correct := v_key.correct_idx = p_chosen;
  if v_correct and auth.uid() is not null then
    insert into public.exhibit_quiz_passes (user_id, sitting, q_idx)
    values (auth.uid(), p_sitting, p_q_idx)
    on conflict do nothing;
  end if;
  return jsonb_build_object(
    'correct', v_correct,
    'correct_idx', case when v_correct then v_key.correct_idx end,
    'note', case when v_correct then v_key.correct_note else '' end,
    'explanation', case when v_correct then v_key.explanation else '' end,
    'diagnostic', case when not v_correct then coalesce(v_key.diagnostics ->> p_chosen, '') else '' end
  );
end;
$$;

revoke execute on function public.verify_quiz_answer(int, int, int) from anon, public;
grant execute on function public.verify_quiz_answer(int, int, int) to authenticated;

insert into public.exhibit_quiz_keys (sitting, q_idx, correct_idx, correct_note, diagnostics, explanation) values
${seedRows.join(",\n")}
on conflict (sitting, q_idx) do update
  set correct_idx = excluded.correct_idx,
      correct_note = excluded.correct_note,
      diagnostics = excluded.diagnostics,
      explanation = excluded.explanation;
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = fs.readFileSync(DATA_FILE, "utf8");
  const { scrubbed, quizzes, sql } = scrubQuizSource(source);
  fs.writeFileSync(DATA_FILE, scrubbed);
  fs.writeFileSync(SQL_FILE, sql);
  console.log(`scrubbed ${quizzes.length} quizzes; wrote ${SQL_FILE}`);
}
