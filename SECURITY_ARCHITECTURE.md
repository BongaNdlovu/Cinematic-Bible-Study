# Security Architecture — The Shelf of Daniel

> **Purpose:** Agent- and engineer-ready security reference covering every trust boundary, protection layer, database access rule, secret boundary, and security test gate.
>
> **Companion docs:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`PERFORMANCE.md`](PERFORMANCE.md) · [`UI.md`](UI.md) · Deep dive: [`docs/engineering/04-security.md`](docs/engineering/04-security.md)

**Last verified:** 2026-11-30 (against hardened local `master` and live Supabase `ttlrspnfadmxkoyqvofh`, post-migrations `019`, `029`, `030`; `031` applied 2026-11-30, `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked).

---

## 1. Security Model & Trust Boundaries

**Core axiom:** The browser is untrusted. All HTML, JS, CSS, JSON, and 3D assets are public static files, and the browser calls Supabase directly with the **publishable** key. Every real authorization, rate-limit, quiz-grading, certificate, and moderation decision is enforced server-side in Postgres (RLS + `SECURITY DEFINER` RPCs + triggers) or at the Cloudflare edge (`functions/_middleware.js` + `exhibit-rate-gate` Durable Object).

```mermaid
flowchart TB
    subgraph Untrusted["Untrusted Zone (Browser)"]
        Client["Static Pages + ES Modules\nPublishable Supabase Key\nTurnstile Site Key\nSentry Public DSN"]
    end

    subgraph Edge["Cloudflare Edge (Trusted Server Env)"]
        Headers["_headers\nStrict CSP (SHA-256 hashes)\nHSTS, COOP, X-Frame-Options: DENY"]
        MW["functions/_middleware.js\nSecrets: TURNSTILE_SECRET,\nHUMAN_PASS_KEY, RATE_GATE_SECRET"]
        DO["workers/exhibit-rate-gate/\nExhibitRateGate Durable Object\n(per-IP fixed 1-min windows)"]
        TS["Cloudflare Turnstile\nsiteverify API"]
    end

    subgraph Data["Supabase (ttlrspnfadmxkoyqvofh · Postgres 17)"]
        Auth["Supabase Auth\nGoogle OAuth only + TOTP MFA (aal2)\nTurnstile enabled on Auth endpoints"]
        RLS["Postgres RLS (19/19 public tables)\nConsolidated initplan policies\n10 zero-policy function-only tables"]
        RPC["SECURITY DEFINER RPCs & Triggers\nverify_quiz_answer, is_review_moderator,\nexhibit_grant_human_pass, exhibit_report_edge,\nexhibit_require_human_pass, rate gates"]
    end

    Client -->|"Static GET (no Functions)"| Headers
    Client -->|"POST /csp-report, /__human-pass"| MW
    MW --> DO
    MW --> TS
    MW -->|"SHA-256 verified HUMAN_PASS_KEY"| RPC
    Client -->|"REST/RPC with publishable key + JWT"| RLS
    Client -->|"OAuth PKCE / MFA"| Auth
    RLS --> RPC
```

---

## 2. Non-Negotiable Security Invariants (For AI Agents)

1. **Never ship secrets or paid API keys in client code.** Only three intentionally public values belong in browser files: Supabase publishable key, Turnstile site key (`js/core/auth-config.js`), and Sentry DSN (`js/core/sentry.js`).
2. **Never ship quiz answers, `diagnostics`, or `explanation` in `js/content/sheets-data.js` or `js/content/sheets/*`.** All 55 answers, misconception notes, and explanations live exclusively in `public.exhibit_quiz_keys` (0 RLS policies; no client role has table privileges).
3. **Never add `'unsafe-inline'` to `script-src` in `_headers`.** Any inline `<script>` must carry an exact `sha256-…` hash in `_headers` (enforced by `tools/verify/verify_csp_hashes.mjs`).
4. **Never route normal HTML pages through `_routes.json` (`"/*"` is forbidden), and never expose non-public files.** Any new root doc/config file must be excluded in `tools/deploy-cloudflare-pages.ps1`, routed in `_routes.json`, blocked with `404` (`no-store`) in `functions/_middleware.js`, and asserted in `tools/verify/verify_pages_deny.mjs`.
5. **Never weaken `public.is_review_moderator()`.** Moderator privilege requires a confirmed email in `public.exhibit_moderators`, a `google` row in `auth.identities`, a verified TOTP factor in `auth.mfa_factors`, **and** JWT `aal = 'aal2'`. Client-side `ScrollAuth.isModerator()` is UI-only.
6. **Never use `raw_user_meta_data` / `user_metadata` for authorization**, and never add a `SECURITY DEFINER` function in `public` without `SET search_path = ...` and explicit `REVOKE ALL ... FROM PUBLIC, anon, authenticated` followed by minimal `GRANT EXECUTE`.
7. **Always use `SiteCore.escapeHtml()` and `SiteCore.isLocalDevHost()` (`js/core/core.js`).** Never roll a second HTML escaper or localhost check (enforced by `tests/unit/structure.test.mjs`).
8. **Respect the consent boundary (`js/core/consent.js`):** study events (`js/features/analytics.js`), surveys, and Cloudflare Web Analytics run **only** with `sodConsent === 'accepted'`. Only operational error reports (`js/core/ops.js`, visit-only ID without consent) and Sentry (prod host, 0 replays) run under legitimate interests.

---

## 3. Defense-in-Depth Layers

### Layer 1 — HTTP Response Headers & CSP (`_headers`)
Applied to `/*` by Cloudflare Pages:
- **`Content-Security-Policy`:**
  - `default-src 'self'`
  - `script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com https://challenges.cloudflare.com` + 8 pinned `sha256-…` hashes (`'wasm-unsafe-eval'` is required for the Meshopt WebAssembly decoder)
  - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` (`'unsafe-inline'` for inline `style` attributes only)
  - `connect-src 'self' blob: https://ttlrspnfadmxkoyqvofh.supabase.co wss://ttlrspnfadmxkoyqvofh.supabase.co https://fonts.googleapis.com https://fonts.gstatic.com https://*.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://cloudflareinsights.com https://static.cloudflareinsights.com https://o4512321608679424.ingest.de.sentry.io`
  - `frame-src https://challenges.cloudflare.com` (Turnstile only); `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests`; `report-uri /csp-report`
- **Other security headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`, `Cross-Origin-Opener-Policy: same-origin` (Google sign-in uses full-page redirect, never `window.open`).

### Layer 2 — Private-Path Wall & Deploy Exclusion
- `tools/deploy-cloudflare-pages.ps1` copies only runtime assets into `.pages-deploy/` and **aborts deploy** if `_factcheck`, `_mig`, `functions`, `fix-plan`, `FIX-PLAN.md`, `skills-lock.json`, `sheets-data.js`, unminified Three.js, example configs, or any dotfile survives.
- `wrangler.toml` sets `pages_build_output_dir = ".pages-deploy"` so a manual `wrangler pages deploy` cannot publish the repo root.
- `_routes.json` sends private paths (`/docs/*`, `/tools/*`, `/db/*`, `/tests/*`, `/backups/*`, `/workers/*`, `/functions/*`, `/qa/*`, `/originals/*`, `/_factcheck/*`, `/_mig/*`, `/README.md`, `/ARCHITECTURE.md`, `/SECURITY_ARCHITECTURE.md`, `/PERFORMANCE.md`, `/UI.md`, `/package*.json`, `/server.py`, `/wrangler.toml`, `/.*`) to `functions/_middleware.js`, which responds `404 Not Found` with `Cache-Control: no-store`.

### Layer 3 — Edge Rate Limiting & Edge Reporting
- `workers/exhibit-rate-gate/src/rate-gate.js` implements fixed 1-minute per-IP buckets in Durable Object `ExhibitRateGate`:
  - `report` (`/csp-report`): **10/min** per IP
  - `human_pass` (`/__human-pass`): **15/min** per IP (dedicated bucket so Turnstile verification & DB grants cannot ride the general `240/min` cap)
  - `account` (`/account`, `/account.html`): **120/min** per IP *(unused for static page views while pages stay outside `_routes.json`)*
  - `all` (other non-static paths, e.g., `/__rate`): **240/min** per IP
- `POST /__rate` requires `Authorization: Bearer <RATE_GATE_SECRET>` compared in constant time (`safeEqual`); returns `403` otherwise. Retained intentionally for active smoke, rate-gate, and penetration probes.
- `POST /csp-report` enforces a CSP/JSON `Content-Type` allow-list (`415 Unsupported Media Type` otherwise), throttles DB writes per isolate (`CSP_REPORT_GAP_MS = 10000`, isolated from rate-limit `cap` alerts so noisy CSP floods never silence rate-limit telemetry), parses only the violated directive name (capped at 32 KB, stripped to `[a-zA-Z0-9-]`, max 40 chars — no blocked URLs or query parameters stored), and reports via `public.exhibit_report_edge(p_page, p_reason, p_ms, p_key)` using `HUMAN_PASS_KEY`.
- On gate outage: `GET`/`HEAD` fail open; non-`GET` writes return `503 Service Unavailable`; `limit_unavailable` reports are throttled to at most 1/min per isolate.

### Layer 4 — Guest Human Pass (Anti-Spam on Anonymous Writes)
- Guests writing to `exhibit_events` or `exhibit_surveys` must hold an active 12-hour pass in `public.exhibit_human_passes`:
  1. `js/core/human-pass.js` runs Cloudflare Turnstile (`action: "guest-pass"`, managed mode).
  2. `POST /__human-pass` (`functions/_middleware.js`) validates `Origin` (rejects cross-origin `Origin` headers with `403`) and `Content-Type: application/json` (`415`) **before** touching the Durable Object or Turnstile; enforces the dedicated `human_pass` rate limit (`15/min` per IP); verifies Turnstile with `TURNSTILE_SECRET` (requiring `success === true`, `action === "guest-pass"`, and exact `hostname` match); validates 1–2 guest IDs (`^[A-Za-z0-9_-]{8,64}$`, never `'edge-rate-limit'`); and calls `public.exhibit_grant_human_pass(p_anon_ids, p_key)` with `HUMAN_PASS_KEY`.
  3. `exhibit_require_human_pass()` `BEFORE INSERT` triggers on `exhibit_events` and `exhibit_surveys` allow only: (a) authenticated rows (`new.user_id is not null`), (b) transaction-local `exhibit.edge_report = '1'` set exclusively inside `exhibit_report_edge()`, or (c) an unexpired `exhibit_human_passes` row. Everything else fails with `human_check` (`P0001`). *(Legacy unauthenticated `edge-rate-limit` bypass was removed by migration `030` on 2026-11-29.)*

### Layer 5 — Authentication, MFA & Session Hygiene
- **Providers:** Google OAuth PKCE only (email/password, phone, anonymous sign-ins, and manual identity linking disabled in Supabase Auth; Turnstile enabled on Auth endpoints).
- **Redirect allow-list (Supabase dashboard):** `https://cinematic-bible-study-daniel.pages.dev/**`, `http://127.0.0.1:8000`, `http://127.0.0.1:8000/**` (`vercel.app` removed 2026-11-18).
- **Moderator `aal2` enforcement:** `js/pages/account/account.js` holds `?next=insights.html` until the authenticator TOTP step completes; `js/core/auth.js` re-checks `is_review_moderator()` on `MFA_CHALLENGE_VERIFIED`.
- **Sign-out & account deletion:** Sign-out flushes pending syncs (up to 6 s), removes all `PERSONAL_KEYS`/`PERSONAL_PREFIXES` (including `baRefCode`), and ignores stale token refreshes via `sessionEnded` until a fresh `SIGNED_IN`. Account deletion (`public.exhibit_delete_my_account()`) sets `exhibit.account_delete = '1'` (allowed by `exhibit_help_before_delete()`), explicitly deletes personal rows across all tables, anonymizes `exhibit_events` rows (`user_id = null`, `anon_id = ''`, `session_id = ''`), refuses operator accounts that own published notices (`operator_account`), and deletes `auth.users`.

### Layer 6 — Postgres RLS, Grants, Write Caps & Data Retention
- **100% RLS coverage:** All 19 `public` tables have `relrowsecurity = true`.
- **10 zero-policy tables (unreachable via PostgREST, functions-only):** `exhibit_certificates`, `exhibit_edge_keys`, `exhibit_help_replies`, `exhibit_human_passes`, `exhibit_migrations`, `exhibit_moderators`, `exhibit_password_failures`, `exhibit_quiz_keys`, `exhibit_quiz_passes`, `exhibit_write_slots`.
- **Consolidated initplan policies (post-`029`):** Every `exhibit_*` table wraps `auth.uid()` in `(select auth.uid())` and merges own-row + moderator policies into one policy per action (`read_reviews`, `update_reviews`, `read_progress`, `read_study_data`, `read_profiles`).
- **Tightened function grants (post-`029` & `030`):**
  - Only 4 `SECURITY DEFINER` RPCs are `anon`-callable: `exhibit_public_reviews`, `exhibit_public_review_count`, `exhibit_grant_human_pass` (key-gated), `exhibit_report_edge` (key-gated).
  - `is_review_moderator()` and `verify_quiz_answer()` are `authenticated`-only (`anon`/`public` revoked).
  - Trigger functions (`exhibit_reviews_force_pending`, `exhibit_require_human_pass`, and all `exhibit_*_rate_gate` functions) have `EXECUTE` revoked from `public`, `anon`, and `authenticated`.
- **Server write caps & size `CHECK`s:**
  - `exhibit_events`: signed-in `60/min` & `2,000/day` (`exhibit_take_slot`); guest `60/min` per `anon_id`, global `600/min` & `20,000/24h`, `detail <= 500 B`.
  - `exhibit_surveys`: signed-in `5/hr`; guest `5/hr` per `anon_id`, global `20/min` & `200/24h`; `feedback <= 600 chars`, `responses <= 2000 B`.
  - `exhibit_progress` & `exhibit_study_data`: `1 update / 6 s` per row; progress JSON `<= 64 KB`, cert name `<= 120`, cohort `<= 200`, notes `<= 1.2 MB`, bookmarks `<= 64 KB`.
  - `exhibit_reviews`: `3 inserts/day`, `20 edits/day` (non-mod edits forced back to `approved = false`).
  - `exhibit_profiles`: `30 writes/hr`. `verify_quiz_answer`: `60 checks/min`. `exhibit_help_notes`: `3/day`; `exhibit_help_replies`: `20/day` reader / `200/day` mod. `exhibit_certificates`: `5/day`.
- **Automated retention (`pg_cron`):** `exhibit_prune_anon()` (`17 3 * * *`: unsigned events > 90 d or > 200k cap, `rate_limited` > 7 d, unsigned surveys > 180 d; migration `031-retention-and-cleanup.sql` (applied 2026-11-30) adds 540-day signed-in event retention and drops confirmed-unused `public.site_notices`) and `exhibit_prune_test_rows()` (`23 * * * *`).

### Layer 7 — Local Dev, Vendor Integrity, CI Supply Chain & Encrypted Backups
- **Local server (`server.py`):** Binds `127.0.0.1` only, validates `Host` header against `127.0.0.1`/`localhost` (blocks DNS rebinding), allow-lists file extensions (refuses extensionless files like `_headers`, dotfiles, and traversal).
- **Vendor asset integrity (`vendor/MANIFEST.json`):** All **21** shipped runtime files under `vendor/` are pinned with package, version, and canonical LF SHA-256 digests verified on every CI run by `tests/unit/vendor-manifest.test.mjs`.
- **CI & supply chain (`tests/unit/supply-chain.test.mjs`, `tests/unit/worker-keepalive.test.mjs`):** All GitHub Actions (including `.github/workflows/security-checks.yml`) are pinned to 40-char commit SHAs; `persist-credentials: false`; default `contents: read`; `.npmrc` sets `ignore-scripts=true`; Dependabot uses a 7-day release cooldown; production deploys require `production` environment on `master` push after `test` + 3-shard `test-browser`.
- **Encrypted backups (`.github/workflows/db-backup.yml`):** Weekly Sunday 03:00 UTC `pg_dump` of `public` + `auth.users` + `auth.identities`, AES-256 GPG-encrypted with `BACKUP_PASSPHRASE`, plaintext shredded on runner before uploading artifact (required because this repository is public).

---

## 4. Security Verification Matrix

| Suite / Command | Scope | In CI? |
|---|---|---|
| `npm run test:security` (`tools/security/run_penetration_audit.mjs`) | **23 attack checks (`PT-01`–`PT-23`)**: edge caps, spoofing, `/__rate`, hidden paths, scrubbed quiz keys, fail-closed grading, XSS/CSV export safety, dev-server traversal, live RLS & human-pass enforcement | **Yes (weekly Monday 04:00 UTC + `workflow_dispatch` via `.github/workflows/security-checks.yml`)** — also run locally on security changes |
| `node tools/security/verify_db_drift.mjs` | Read-only live Postgres RLS, policy, trigger, and `search_path` drift detector (exits gracefully when `SUPABASE_DB_URL` is unset) | Unit-tested in CI (`worker-keepalive.test.mjs`); run with `SUPABASE_DB_URL` against live DB |
| `npm test` (security subset) | `tools/verify/verify-headers.mjs`, `verify_csp_hashes.mjs`, `verify_csp_policy.mjs`, `verify_pages_deny.mjs`, `verify_quiz_integrity.mjs`, `verify_ratelimit.mjs`, `verify_rate_gate.mjs`, `verify_desk.mjs`, `verify_reviews.mjs`, `verify_certificates.mjs`, `verify_moderator_ui.mjs` | **Yes** |
| `npm run test:unit` (security subset) | `middleware.test.mjs`, `edge-hardening.test.mjs`, `human-pass.test.mjs`, `storage-keys.test.mjs`, `supply-chain.test.mjs`, `vendor-manifest.test.mjs`, `import-paths.test.mjs`, `audit-fixes-2026-11-29-core.test.mjs` | **Yes** |
| `node tools/smoke.mjs` | Live security headers, 7 private paths → `404`, `/__rate` → `403`, Auth health, DB read | **Yes** (post-deploy & every 15 min) |
| Supabase `get_advisors(security)` | Post-`029`/`030`: `0` mutable `search_path` warnings; only the 4 intentional `anon` RPCs; `auth_leaked_password_protection` warning is moot while password auth is disabled | Manual / MCP |
