# Database Migrations (`db/migrations/`)

Each file in this directory is an ordered Postgres SQL migration targeting Supabase project `ttlrspnfadmxkoyqvofh` ("Cinematic Bible Study", Postgres 17, `eu-west-1`). Migrations are currently applied **manually** in the Supabase SQL Editor (no automatic migration runner is wired in CI yet).

---

## Ordering & Dependency Rules

Files were migrated from `tools/supabase-*.sql` on 16 November 2026 and numbered by chronological git history and explicit dependencies:

- `007-progress-safety.sql` before `008-progress-safety-observe.sql` (`008` is a one-off read-only observation script — **do not run as a schema migration**).
- `011-pending-migrations.sql` is a historical convenience bundle of `009` + `010` — **do not re-run on an existing database**.
- `012-desk.sql` must never overwrite `019-account-deletion.sql`'s `exhibit_help_before_delete()` trigger (which permits self-deletion when `exhibit.account_delete = '1'`).
- `026-human-pass.sql` before `027-human-pass-enforce.sql` (`027` attaches triggers referencing `exhibit_require_human_pass()`).
- `029-audit-fixes-2026-11.sql` → deploy updated `functions/_middleware.js` → `030-drop-edge-rate-limit-bypass.sql` (`030` removes the legacy `anon_id = 'edge-rate-limit'` trigger exception once edge reports authenticate through `exhibit_report_edge()` using `HUMAN_PASS_KEY`).

---

## Production Verification Ledger (Verified 2026-11-29)

Verified live against `ttlrspnfadmxkoyqvofh` via read-only Postgres catalog introspection (`pg_tables`, `pg_policies`, `pg_proc`, `pg_indexes`, `pg_trigger`, `cron.job`) and Supabase Security/Performance Advisors on **2026-11-29**:

- **20/20 `public` tables** have RLS enabled (`relrowsecurity = true`).
- **55/55 `exhibit_quiz_keys` rows** verified byte-for-byte against `029-audit-fixes-2026-11.sql` (0 mismatches).
- **`019-account-deletion.sql`:** Re-applied and verified 2026-11-29 (restored `exhibit_help_before_delete()` self-deletion guard).
- **`028-drop-duplicate-events-index.sql`:** Applied 2026-11-19 (`exhibit_events_user_idx` dropped; `exhibit_events_user_created_idx` retained).
- **`029-audit-fixes-2026-11.sql`:** Applied and verified 2026-11-29 (all `exhibit_*` security & performance advisors cleared).
- **`030-drop-edge-rate-limit-bypass.sql`:** Applied and verified 2026-11-29 after PR #64 (`46303581706`) deployed `functions/_middleware.js` (`has_edge_key_hash = 1`, `has_030_edge_report = true`, `legacy_bypass_removed = true`; live bypass probe returned `HTTP 400 human_check`; `node tools/smoke.mjs` passed 22/22).
- **`031-retention-and-cleanup.sql`:** Applied 2026-11-30 in the Supabase SQL Editor (`site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked; the 20/20 RLS count above predates the drop, leaving 19 `public` tables).
- *Note:* `tools/verify/verify_pending_migrations.mjs` expects HTTP `401` or `403` for anonymous reads on `exhibit_reviews` (matching `015-reviews-privacy.sql`, which revoked `anon` `SELECT`).

| File | Former Path | First in Git | Production Status |
|---|---|---|---|
| `001-reviews.sql` | `tools/supabase-reviews.sql` | 2026-09-15 | Applied (verified 2026-11-29) |
| `002-progress.sql` | `tools/supabase-progress.sql` | 2026-09-20 | Applied (verified 2026-11-29) |
| `003-insights.sql` | `tools/supabase-insights.sql` | 2026-09-23 | Applied (verified 2026-11-29) |
| `004-fix-anon-inserts.sql` | `tools/supabase-fix-anon-inserts.sql` | 2026-09-23 | Applied (verified 2026-11-29) |
| `005-rate-limits.sql` | `tools/supabase-rate-limits.sql` | 2026-09-23 | Applied (verified 2026-11-29) |
| `006-progress-revision.sql` | `tools/supabase-progress-revision.sql` | 2026-09-26 | Applied (verified 2026-11-29) |
| `007-progress-safety.sql` | `tools/supabase-progress-safety.sql` | 2026-09-26 | Applied (verified 2026-11-29) |
| `008-progress-safety-observe.sql` | `tools/supabase-progress-safety-observe.sql` | 2026-09-26 | Observation-only (do not apply) |
| `009-study-sync.sql` | `tools/supabase-study-sync.sql` | 2026-10-01 | Applied (verified 2026-11-29) |
| `010-quiz-integrity.sql` | `tools/supabase-quiz-integrity.sql` | 2026-10-01 | Applied; keys superseded by `029` |
| `011-pending-migrations.sql` | `tools/supabase-pending-migrations.sql` | 2026-10-01 | Legacy bundle of `009`+`010` (do not re-run) |
| `012-desk.sql` | `tools/supabase-desk.sql` | 2026-10-18 | Applied (verified 2026-11-29) |
| `013-hardening-2026-10.sql` | `tools/supabase-hardening-2026-10.sql` | 2026-10-18 | Applied (verified 2026-11-29) |
| `014-auth-guard.sql` | `tools/supabase-auth-guard.sql` | 2026-10-18 | Applied (verified 2026-11-29) |
| `015-reviews-privacy.sql` | `tools/supabase-reviews-privacy.sql` | 2026-10-18 | Applied (verified 2026-11-29) |
| `016-certificates.sql` | `tools/supabase-certificates.sql` | 2026-10-18 | Applied (verified 2026-11-29) |
| `017-anon-retention.sql` | `tools/supabase-anon-retention.sql` | 2026-10-19 | Applied (`pg_cron` active) |
| `018-row-size-limits.sql` | `tools/supabase-row-size-limits.sql` | 2026-10-19 | Applied (verified 2026-11-29) |
| `019-account-deletion.sql` | `tools/supabase-account-deletion.sql` | 2026-10-19 | Re-applied & verified 2026-11-29 |
| `020-moderator-require-mfa.sql` | `tools/supabase-moderator-require-mfa.sql` | 2026-10-19 | Applied (verified 2026-11-29) |
| `021-survey-read-lock.sql` | `tools/supabase-survey-read-lock.sql` | 2026-10-19 | Applied (verified 2026-11-29) |
| `022-rate-limits-gaps.sql` | `tools/supabase-rate-limits-gaps.sql` | 2026-10-26 | Applied (verified 2026-11-29) |
| `023-audit-fixes-2026-11.sql` | `tools/supabase-audit-fixes-2026-11.sql` | 2026-11-11 | Applied (verified 2026-11-29) |
| `024-participation.sql` | `tools/supabase-participation.sql` | 2026-11-12 | Applied (verified 2026-11-29) |
| `025-prune-test-rows.sql` | `tools/supabase-prune-test-rows.sql` | 2026-11-13 | Applied (`pg_cron` active) |
| `026-human-pass.sql` | `tools/supabase-human-pass.sql` | 2026-11-13 | Applied (verified 2026-11-29) |
| `027-human-pass-enforce.sql` | `tools/supabase-human-pass-enforce.sql` | 2026-11-13 | Applied (verified 2026-11-29) |
| `028-drop-duplicate-events-index.sql` | new | 2026-11-19 | Applied 2026-11-19 (verified 2026-11-29) |
| `029-audit-fixes-2026-11.sql` | new | 2026-11-29 | Applied & verified 2026-11-29 |
| `030-drop-edge-rate-limit-bypass.sql` | new | 2026-11-29 | Applied & verified 2026-11-29 |
| `031-retention-and-cleanup.sql` | new | 2026-11-30 | Applied 2026-11-30 (`site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked) |
