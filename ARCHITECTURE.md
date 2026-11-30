# Architecture Guide — The Shelf of Daniel (`Cinematic-Bible-Study`)

> **Purpose:** Single-file architectural context brief for AI coding agents and engineers. Read this before modifying any file so every change respects the site's security boundaries, static-asset pipeline, database contracts, and automated test gates.
>
> **Companion root briefs:** [`SECURITY_ARCHITECTURE.md`](SECURITY_ARCHITECTURE.md) · [`PERFORMANCE.md`](PERFORMANCE.md) · [`UI.md`](UI.md)
>
> **Deep-dive reference:** Detailed design decisions and full history live in [`docs/engineering/README.md`](docs/engineering/README.md) (chapters `01`–`07`) and [`docs/engineering/CHANGELOG.md`](docs/engineering/CHANGELOG.md).

---

## 0. Snapshot

| Field | Value |
|---|---|
| **Product** | The Shelf of Daniel — guided 11-sitting historicist study of the Book of Daniel with an interactive Map of History, 3D Three.js artifact gallery, and learner accounts |
| **Live URL** | `https://cinematic-bible-study-daniel.pages.dev` (Cloudflare Pages project `cinematic-bible-study-daniel`) |
| **Supabase Project** | `ttlrspnfadmxkoyqvofh` ("Cinematic Bible Study", Postgres 17, `eu-west-1`, Free Plan) |
| **Repo Base Audited** | Local `master` (2026-11-30 hardening pass on top of `origin/master` `eca299a`, 46-item audit PRs #59–#65, and 5 monolith splits) |
| **Primary Stack** | Vanilla ES2024 JS (142 `.js` files + 1 JSON override), plain CSS + precompiled Tailwind for study (44 files), 11 static HTML pages, Three.js `0.181.2`, Leaflet, Supabase JS, Sentry Browser & Cloudflare SDKs, Cloudflare Pages Functions + Durable Object Worker (with 15-min keep-alive cron), Python `server.py` (local dev) |
| **Scale** | 11 HTML pages · 11 sittings (55 quiz questions) · 19 `public` Postgres tables (all RLS-enabled) · 31 SQL migrations (`001`–`031` applied; `031` `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked) · 39 unit test suites (310 tests) · 28 `npm test` checks · 37 Playwright browser checks (3-way sharded in CI) · 23 penetration tests |
| **Last Verified** | 2026-11-30 (against repository code, `npm run lint`, `npm run test:unit`, `npm test`, and live Supabase introspection) |

**Mental model in one paragraph:**
There is **no application server** and **no JS bundler**. Pages, ES modules, CSS, JSON corpora, and Meshopt-compressed `.glb` models are served as static files from Cloudflare Pages (with deploy-time CSS merging, CSS minification, and content-hash fingerprinting). The browser is treated as untrusted and communicates directly with Supabase using the **publishable** key; every authorization, rate-limit, quiz-grading, certificate, and moderation boundary is enforced inside Postgres via Row-Level Security (RLS), `SECURITY DEFINER` RPCs, and triggers. Cloudflare Pages Functions (`functions/_middleware.js`) only runs on a narrow allow-list of edge endpoints (`/csp-report`, `/__rate`, `/__human-pass`) and a 404 wall around private repo paths — normal page views never invoke Functions.

---

## 1. Hard Invariants ("Do Not Break" Rules for AI Agents)

Check this list **before** making any edit. Every item below is enforced by CI, live database constraints, or user data compatibility.

### Data & API Compatibility
1. **Never rename frozen identifiers:**
   - Any browser storage key in `tools/storage-keys.mjs` (readers' saved progress, notes, and stashes depend on them).
   - Any URL query parameter (`?sheet=`, `?asset=`, `?next=`, `?preview=full`, `?project=1`).
   - Any Postgres table or column name, or any field consumed from `js/content/sheets-data.js`.
   - The RPC signature `public.save_exhibit_progress(expected_revision bigint, payload jsonb)` — breaking changes must ship as a new function alongside the client.
2. **Every new storage key must be registered in 4 places** (enforced by `tests/unit/storage-keys.test.mjs`):
   - `tools/storage-keys.mjs` (canonical list)
   - `privacy.html` (user-facing storage table)
   - `PERSONAL_KEYS` / `PERSONAL_PREFIXES` in `js/core/auth.js` (if cleared on sign-out)
   - `SITE_KEYS` in `js/pages/account/account.js` (if cleared on account deletion; multi-account stashes `baProgressStash:` and `baStudySyncStash:` use `deleteOwnAccount: true` so deleting one account never deletes another account's stash on the same device)

### Code Structure & Module Contracts
3. **Strict 4-folder layout** (enforced by `tests/unit/structure.test.mjs`):
   - `js/core/`, `css/core/`: infrastructure used by **≥ 2 pages**.
   - `js/features/`, `css/features/`: reader-facing features used by **≥ 2 pages**.
   - `js/content/`: lesson/map/shelf data separated from UI rendering.
   - `js/pages/<page>/`, `css/pages/<page>/`: page-private code (`insights.html` maps to `dashboard`). **No page may load a file from another page's folder.**
   - Every page with its own scripts loads **exactly one** `<script type="module" src="js/pages/<page>/main.js">`.
4. **Root-path ES module imports only (enforced by `tests/unit/import-paths.test.mjs`):**
   - Import site ES modules using leading-slash root paths (`import ... from '/js/pages/study/references.js'`), **never** relative paths (`'./references.js'`). `tools/hash-release-assets.mjs` rewrites fingerprinted URLs by full site path and will miss relative imports. An AST unit test fails CI on any relative import in `js/`.
5. **No duplicate `SiteCore` helpers & no runtime `<style>` tags** (`tests/unit/structure.test.mjs`):
   - Always delegate `escapeHtml`, `isLocalDevHost`, `currentUser`, `signedIn`, `authClient`, `focusableIn`, `trapFocus`, and `layers` (LIFO Escape stack) to `window.SiteCore` (`js/core/core.js`).
   - Never call `document.createElement('style')` or inject `<style>` blocks from JS; put CSS in stylesheets and pass dynamic values via CSS custom properties.
6. **Lint ceilings (`.oxlintrc.json`, CI-blocking):**
   - `complexity <= 44` per function (never add `eslint-disable` / `oxlint-disable` for `complexity`).
   - `max-lines <= 800` per file; `max-lines-per-function <= 100` (only the grandfathered files listed in `.oxlintrc.json` overrides are exempt; remove a file from overrides once split).
   - `no-undef` is `error` for `js/**/*.js` (only `sheetsData`, `timelineEpochs`, and `L` are declared globals).
7. **Rebuild generated files after editing sources** (checked by `npm test`):
   - Edit `js/content/sheets-data.js` → run `node tools/build_study_sheets.mjs` (writes `js/content/sheets/` with CRLF).
   - Edit `css/pages/study/study-tailwind-src.css` or `tailwind.study.config.js` → run `npm run build:tailwind`.
   - Edit `js/content/glossary-enrichment-overrides.json` → run `node tools/verify/build_glossary_enrichment.mjs`.
   - Edit shelf/cover content → run `node tools/build-shelf-data.mjs` (also run automatically during deploy).

### Security, CSP & Edge Deployment
8. **Never ship quiz answer keys, `diagnostics`, or `explanation` to the browser:**
   - `js/content/sheets-data.js` and `js/content/sheets/sheet-*.js` must carry **zero** `correct`, `diagnostics`, or `explanation` fields (enforced by `verify_quiz_integrity.mjs`, `audit-fixes-2026-11-29-core.test.mjs`, and `npm run test:security` PT-08). All 55 keys live exclusively in `public.exhibit_quiz_keys` and are served per attempt by `verify_quiz_answer()`.
9. **Strict CSP inline-script hashes (`_headers`):**
   - `script-src` has **no** `'unsafe-inline'`. Every inline `<script>` across all HTML pages must have its exact `sha256-…` hash listed in `_headers` (enforced by `verify_csp_hashes.mjs` and `verify_csp_policy.mjs`).
10. **Keep pages out of `_routes.json` & keep private files off Cloudflare Pages:**
    - `_routes.json` must **never** include `"/*"` (page views must stay static so they don't consume Workers/Functions quota; enforced by `verify_pages_deny.mjs`).
    - Any new non-public root file (like `README.md` or `ARCHITECTURE.md`) or private directory must be excluded in `tools/deploy-cloudflare-pages.ps1`, routed in `_routes.json`, blocked with `404` in `functions/_middleware.js`, and asserted in `tools/verify/verify_pages_deny.mjs`.
11. **Database-first deploy order:**
    - Always apply new migrations in `db/migrations/` **before** deploying client/edge code that depends on them. If a migration removes a legacy fallback (like `030-drop-edge-rate-limit-bypass.sql`), deploy the new edge/client code first, then apply the cleanup migration.
12. **Terminology & documentation sync:**
    - Use **"sitting"** (not *sheet*, *lesson*, *exhibit*, or *volume*) in all new code, comments, and docs.
    - Every site change must update the affected chapters in `docs/engineering/` and add an entry at the top of `docs/engineering/CHANGELOG.md`.

---

## 2. System Architecture & Topology

```mermaid
flowchart LR
    Browser["Browser (Static HTML + ES2024 Modules + Three.js + Leaflet)"]

    subgraph CF["Cloudflare"]
        Pages["Cloudflare Pages Static CDN\n(HTML, fingerprinted JS/CSS/GLB/JSON,\n_headers CSP & cache rules)"]
        MW["Pages Functions Middleware\nfunctions/_middleware.js\n(_routes.json: /csp-report, /__rate,\n/__human-pass, private paths → 404)"]
        DO["exhibit-rate-gate Worker\nDurable Object: ExhibitRateGate\n(per-IP 1-min fixed windows)\n+ 15-min keep-alive Cron Trigger"]
        TS["Cloudflare Turnstile\n(guest-pass & Auth bot check)"]
        CFWA["Cloudflare Web Analytics\n(consent-gated beacon)"]
    end

    subgraph SB["Supabase (ttlrspnfadmxkoyqvofh · Postgres 17)"]
        Auth["Supabase Auth\n(Google OAuth only + TOTP MFA aal2)"]
        PG["Postgres + PostgREST\n19 public tables (100% RLS)\nSECURITY DEFINER RPCs & triggers"]
        Cron["pg_cron\n(exhibit-prune-anon daily,\nexhibit-prune-test-rows hourly)"]
    end

    Sentry["Sentry\n(10% traces, no replays,\nproduction host only)"]

    Browser -->|"GET pages & static assets\n(no Functions invoked)"| Pages
    Browser -->|"POST /csp-report, /__human-pass"| MW
    MW -->|"RATE_GATE binding"| DO
    MW -->|"siteverify (TURNSTILE_SECRET)"| TS
    MW -->|"exhibit_grant_human_pass / exhibit_report_edge\n(HUMAN_PASS_KEY)"| PG
    Browser -->|"Direct REST & RPC calls\n(publishable key + user JWT)"| PG
    Browser -->|"OAuth PKCE & TOTP MFA"| Auth
    Browser -->|"Error telemetry (prod only)"| Sentry
    Browser -->|"Beacon (if sodConsent=accepted)"| CFWA
    Cron --> PG
```

### Edge Request Routing (`_routes.json` + `functions/_middleware.js`)
- **Static assets & HTML pages** (`/`, `/study.html`, `/js/*`, `/css/*`, `/models/*`, `/bible/*`, `/assets/*`, `/vendor/*`): served directly by Cloudflare Pages CDN without invoking Functions.
- **Private-path wall** (`/docs/*`, `/tools/*`, `/db/*`, `/tests/*`, `/backups/*`, `/workers/*`, `/functions/*`, `/qa/*`, `/originals/*`, `/_factcheck/*`, `/_mig/*`, `/README.md`, `/ARCHITECTURE.md`, `/package*.json`, `/server.py`, `/wrangler.toml`, `/.*`, etc.): routed to `functions/_middleware.js` which returns `404 Not Found` (`Cache-Control: no-store`), even though `tools/deploy-cloudflare-pages.ps1` already strips them from `.pages-deploy/`.
- **Edge endpoints handled by `functions/_middleware.js`:**
  - `POST /csp-report`: rate-limited (`10/min` per IP via `ExhibitRateGate` `report` bucket), enforces a CSP/JSON `Content-Type` allow-list (`415 Unsupported Media Type` otherwise), throttles DB telemetry writes per isolate (`CSP_REPORT_GAP_MS = 10000`, isolated from `cap` rate-limit alerts), parses only the violated directive name (up to 32 KB input, no PII/URLs logged), and logs via `exhibit_report_edge()` using `HUMAN_PASS_KEY`.
  - `POST /__human-pass`: rejects cross-origin `Origin` headers (`403`) and non-`application/json` `Content-Type` (`415`) before touching the Durable Object or Turnstile; rate-limited by dedicated `human_pass` bucket (`15/min` per IP); verifies Cloudflare Turnstile token (`action === "guest-pass"`, hostname match) using `TURNSTILE_SECRET`, validates up to 2 guest IDs (`^[A-Za-z0-9_-]{8,64}$`, never `edge-rate-limit`), and calls `exhibit_grant_human_pass(p_anon_ids, p_key)` with `HUMAN_PASS_KEY` to issue a 12-hour pass in `exhibit_human_passes`.
  - `POST /__rate`: secret-protected proxy (`Authorization: Bearer <RATE_GATE_SECRET>`, constant-time `safeEqual`) forwarding IP/path checks to `ExhibitRateGate` (`240/min` `all` bucket). Returns `403` without the secret; retained for active smoke/rate-gate/penetration probes.
  - **Fail-open vs. fail-closed on gate outage:** GET/HEAD page reads fail open; non-GET writes (`/csp-report`, `/__human-pass`, `/__rate`) return `503 Service Unavailable`. Outages report at most 1 `limit_unavailable` event per minute per isolate.
- **Worker keep-alive cron (`workers/exhibit-rate-gate/`):** `scheduled()` runs every 15 minutes (`crons = ["*/15 * * * *"]` in `workers/exhibit-rate-gate/wrangler.toml`) and calls `exhibit_public_review_count` with the publishable key to keep Supabase Free tier awake independently of GitHub's 60-day scheduled-workflow pause.

---

## 3. Repository & Directory Structure

```text
.
├── *.html                    11 static entry points (served from root)
├── ARCHITECTURE.md           System overview for agents/engineers (excluded; 404 on edge)
├── SECURITY_ARCHITECTURE.md  Trust boundaries, CSP, RLS, MFA & threats (excluded; 404 on edge)
├── PERFORMANCE.md            Release pipeline, caching, WebGL & budgets (excluded; 404 on edge)
├── UI.md                     Pages, CSS cascade, z-index & a11y rules (excluded; 404 on edge)
├── README.md                 Project quick-start (excluded from deploy; 404 on edge)
├── _headers                  Cloudflare Pages CSP, security headers, cache rules
├── _routes.json              Narrow Functions include list (keeps pages static)
├── wrangler.toml             Cloudflare Pages config (output: .pages-deploy, DO binding)
├── server.py                 Local multi-threaded HTTP server (127.0.0.1, allow-listed exts)
├── start_website.bat         Windows launcher for server.py
├── package.json              npm scripts & dependencies (type: module)
├── .npmrc                    ignore-scripts=true (supply-chain defense)
├── .oxlintrc.json            Lint rules, complexity=44, max-lines=800, overrides
├── tailwind.study.config.js  Tailwind config for study-tailwind.css (not deployed)
├── functions/
│   └── _middleware.js        Cloudflare Pages Functions middleware (+ Sentry wrapper)
├── workers/
│   └── exhibit-rate-gate/    Standalone Worker exporting ExhibitRateGate Durable Object
├── js/
│   ├── core/                 Site-wide infrastructure (12 files: core, auth, journey, net, etc.)
│   ├── features/             Multi-page features (9 files: desk, analytics, reviews, syncs, etc.)
│   ├── content/              Data modules & generated sittings (sheets-data.js → sheets/sheet-0..10.js)
│   └── pages/                Page-private modules + ES entry main.js:
│       ├── index/            3D bookshelf (shelf.js, shelf-helpers.js, home.js)
│       ├── study/            study-app.js + ~28 ES modules + diagrams/ (7 renderers)
│       ├── map/              Leaflet engine (map.js, map-render.js, map-dom.js, globe.js)
│       ├── gallery/          Three.js gallery (gallery.js + gallery-state.js leaf + 15 modules; strict DAG, 0 cycles)
│       ├── account/          account.js, mfa.js
│       ├── dashboard/        insights.html logic (dashboard.js, dashboard-data.js, sid-report.js)
│       ├── reviews/          main.js entry
│       └── 404/              main.js entry
├── css/                      Mirrors js/: core/, features/, pages/<page>/
│   └── pages/study/parts/    24 numbered cascade partials (01–24); order = CSS cascade order
├── assets/                   Images, shelf covers (pre-hashed), hall backdrops, audio, thumbnails
├── bible/                    kjv.json, strongs-daniel.json, sheet-passages.json (lazy-loaded)
├── models/                   Meshopt + WebP compressed .glb models (models/originals/ gitignored)
├── vendor/                   21 pinned third-party files + MANIFEST.json (canonical LF SHA-256 verified in CI)
├── db/migrations/            001–031 numbered SQL scripts + README.md (001–031 applied; never deployed)
├── tests/unit/               39 node:test suites (310 tests via npm run test:unit)
├── tools/                    Deploy, CSS merge/minify, asset hashing, verify/* (incl. verify-headers.mjs), security/* (incl. verify_db_drift.mjs), smoke
├── docs/                     engineering/ (7 handbook chapters + CHANGELOG), audits/, simple-english/, archive/
├── _mig/ & _factcheck/       Diagram build inputs & audit research (never deployed)
└── .github/workflows/        ci.yml (3-shard test-browser), security-checks.yml (weekly), health.yml, db-backup.yml
```

### Never-Deployed Paths
`tools/deploy-cloudflare-pages.ps1` strips (and aborts if surviving): `.git`, `node_modules`, `.pages-deploy`, `docs/`, `tools/`, `db/`, `tests/`, `functions/` (source — compiled separately by Wrangler), `workers/`, `backups/`, `qa/`, `qa-e2e/`, `fix-plan/`, `videos/`, `_mig/`, `_factcheck/`, `models/originals/`, `assets/_glb_preview/`, all dotfiles, `README.md`, `ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, `UI.md`, `FIX-PLAN.md`, `package*.json`, `server.py`, `wrangler.toml`, `*.example.js`, `js/content/sheets-data.js`, `css/pages/study/study-tailwind-src.css`, `js/content/glossary-enrichment-overrides.json`, and unminified `vendor/three/build/three.{core,module}.js`.

---

## 4. Pages, Entry Points & UI Layering

### All 11 HTML Pages

| Page | Access Gate | Entry Module | Primary Purpose |
|---|---|---|---|
| `index.html` | Public (all volumes look locked to guests) | `js/pages/index/main.js` | 3D interactive bookshelf of 11 sittings, rotating reader notes, onboarding |
| `study.html` | Members only (guests → `account.html?next=…`) | `js/pages/study/main.js` | Book-turning & scroll study desk, diagrams, mind maps, audio read-along, quizzes, workbench, competency, certificates |
| `map.html` | Members only | `js/pages/map/main.js` | Leaflet historical chronicle map + on-demand Three.js 3D globe (`globe.js`) |
| `gallery.html` | Members only | `js/pages/gallery/main.js` + inline import map | Three.js 3D exhibit gallery (Daniel 2 statue & visions), tours, study modes |
| `account.html` | Public sign-in; hub for members | `js/pages/account/main.js` | Google OAuth sign-in, terms, profile, certificate name, moderator TOTP MFA (`mfa.js`), data export, account deletion |
| `reviews.html` | Public read; members write; moderators approve | `js/pages/reviews/main.js` | Readers' notes ("Witnesses") wall & submission form |
| `insights.html` | Moderators only (`aal2` MFA) | `js/pages/dashboard/main.js` | Study insights analytics dashboard & 6-page printable SID project report |
| `privacy.html` | Public | None (classic core scripts only) | Privacy policy & canonical browser-storage disclosure |
| `terms.html` | Public | None (classic core scripts only) | Terms of use |
| `404.html` | Public | `js/pages/404/main.js` | Custom not-found page |
| `shelf.html` | Public | None | Legacy redirect to `index.html` |

### Boot Order & Shared Core
Every page except `privacy.html`, `terms.html`, and `shelf.html` loads:
1. Classic pre-parse tags: `vendor/sentry/…`, `js/core/sentry.js` (disabled on localhost), `js/core/core.js` (`window.SiteCore`), `js/core/cinema.js`, `js/core/consent.js` (plus `book-open.js` on `study.html`, `vendor/supabase/supabase.js`, and Leaflet on `map.html`).
2. One ES module entry (`js/pages/<page>/main.js`), which imports core (`journey.js`, `auth-config.js`, `net.js`, `errors.js`, `ops.js`, `human-pass.js`, `auth.js`, `terms.js`), shared features (`desk.js`, `desk-rows.js`, plus page-specific features), and the page's modules.

### Study Page Module Architecture & Z-Index Ladder
- `js/pages/study/study-app.js` imports ~28 feature ES modules (`story.js`, `quiz.js`, `read-along.js`, `focus-timer.js`, `reading-settings.js`, `references.js`, `horizon.js`, `sitting-map.js`, `sitting-guide.js`, `lesson-connect.js`, `toc.js`, `strongs.js`, `study-guide.js`, `scroll-place.js`, `sheet-book.js`, `instruments.js`, `spine.js`, `read-meter.js`, `diagrams/*`). Feature modules must contain declarations only (no load-time reads of peer modules); shared mutable state uses explicit setters.
- Lazy-loaded on demand: `js/content/sheets/sheet-N.js`, `certificate.js`, `mindmap.js`, `weather-scene.js` (only created when Atmosphere drawer opens, focus timer starts, or preset is picked), `bible/kjv.json`, `bible/strongs-daniel.json`, and per-sitting audio cue JSON.
- **UI Z-Index Stack** (centralized ascending `:root --z-*` ladder in `css/core/site.css`, verified by `tests/unit/ui-architecture.test.mjs`; new overlays must use these tokens):
  - `72` — Survey/insight prompt cards (`body > .insight-card`, above `--z-card: 70`)
  - `180` — Full-screen diagrams & mind maps (`--z-fullscreen`; `.mm.is-full`, `.chain.is-full` — use `position: fixed; inset: 0`, NOT the browser Fullscreen API, so Escape stays in app layer order)
  - `220` — Story reader (`--z-story`; `.story-read`)
  - `240` — Reference panel opened from full-screen layer (`--z-verify`; `html.dfx-cite-open .sheet-verify`)
  - `260` — Glossary/Strong's term page (`--z-term-overlay`; `.term-page-overlay`)
  - *Note:* Book reader's Full Screen button is the sole user of `document.documentElement.requestFullscreen()` (never a child element, so body-mounted dialogs remain visible).
- **Async UI Discipline & Layer Stack:** Guard every async callback with a generation/ticket counter so late server replies never mutate a screen the reader has left; every modal traps focus via `SiteCore.trapFocus()` and can register with the shared frozen `SiteCore.layers` LIFO Escape stack (`push`, `pop`, `top`, `has`, `handleEscape` in `js/core/core.js`).

---

## 5. Core End-to-End Flows

### A. Auth, Access Control & Moderator MFA
1. **Sign-in:** Google OAuth PKCE only (`ScrollAuth.signIn()` in `js/core/auth.js`). Email/password, phone, and anonymous auth are disabled in Supabase.
2. **Access gate (`js/core/journey.js`):**
   - Guests cannot open any sitting (`study.html`, `map.html`, `gallery.html` call `requireMember()` → redirect to `account.html?next=…`).
   - Signed-in members start at Sitting 0 (`FREE_THROUGH = 0`); completing all 5 quiz checkpoints of sitting `N` unlocks sitting `N + 1`.
   - Localhost testing only: `localStorage.baQaMockSession` mocks a user; `?preview=full` unlocks all sittings (`SiteCore.isLocalDevHost()` strictly matches `localhost`, `127.0.0.1`, `[::1]`).
3. **Moderator elevation:** Database `public.is_review_moderator()` requires (a) confirmed email present in `public.exhibit_moderators`, (b) `google` identity in `auth.identities`, (c) verified MFA factor in `auth.mfa_factors`, and (d) JWT `aal = 'aal2'`. On `MFA_CHALLENGE_VERIFIED`, `auth.js` re-queries `is_review_moderator()` without requiring a page reload.

### B. Quiz Verification & Certificate Issuance

```mermaid
sequenceDiagram
    participant U as Browser (study.html)
    participant QG as quiz-gate.js
    participant DB as Supabase Postgres
    participant K as exhibit_quiz_keys (0 policies)
    participant P as exhibit_quiz_passes (0 policies)

    U->>QG: Pick option p_chosen for (sitting, q_idx)
    QG->>DB: POST /rest/v1/rpc/verify_quiz_answer (authenticated JWT)
    DB->>DB: exhibit_take_slot('quiz', 60, '1 minute')
    DB->>K: Lookup (sitting, q_idx)
    alt Correct answer
        DB->>P: INSERT (auth.uid(), sitting, q_idx) ON CONFLICT DO NOTHING
        DB-->>QG: {correct:true, correct_idx, note, explanation, diagnostic:""}
    else Wrong answer
        DB-->>QG: {correct:false, correct_idx:null, note:"", explanation:"", diagnostic}
    end
    Note over U,DB: After all 11 sittings (55 rows in exhibit_quiz_passes):
    U->>DB: RPC issue_exhibit_certificate(p_name)
    DB->>DB: exhibit_sittings_passed(auth.uid()) >= 11 → mint SD-YYYY-XXXXXXXX
```

### C. Progress & Notes Sync (Local-First + Optimistic Concurrency)
- **Progress (`js/features/progress-sync.js` ↔ `public.exhibit_progress`):**
  - Local device (`baJourney`, `daniel_*`) is written first; cloud pushes debounce 6 s and call `save_exhibit_progress(expected_revision, payload)` (`payload->>'save_id'` provides idempotency).
  - On revision mismatch (`status: 'conflict'`), Postgres returns the latest cloud row; client computes the union of completed work and retries (backoff 7 s, 12 s, 24 s, up to 8 tries; outbox in `baProgressOutbox`).
- **Notes & Bookmarks (`js/features/study-sync.js` ↔ `public.exhibit_study_data`):**
  - Pushes read the cloud row first, merge live local edits by newer timestamp per sitting (union for bookmarks), abort if the signed-in account changed mid-read, and retry via `baStudySyncOutbox`.
- **Multi-account safety & sign-out:**
  - Switching accounts on the same browser stashes unsent work under `baProgressStash:<uid>` and `baStudySyncStash:<uid>`, clears personal keys, and restores the stash when the original user signs back in.
  - Sign-out runs `flushBeforeSignOut()` (waits up to 6 s) and warns the user before clearing `PERSONAL_KEYS` if unsent changes remain.

### D. Guest Human Pass & Edge Telemetry
1. Signed-out guests writing to `exhibit_events` (consent-gated analytics or legitimate-interest `ops.js` errors) or `exhibit_surveys` must hold a live 12-hour row in `public.exhibit_human_passes` (enforced by `exhibit_require_human_pass()` BEFORE INSERT triggers).
2. `js/core/human-pass.js` runs Cloudflare Turnstile (`action: "guest-pass"`) → posts token + guest IDs to `/__human-pass` → `functions/_middleware.js` verifies Turnstile (`TURNSTILE_SECRET`) and calls `exhibit_grant_human_pass()` with `HUMAN_PASS_KEY` (verified against SHA-256 hash in `public.exhibit_edge_keys`).
3. Edge rate-limit and CSP reports call `exhibit_report_edge()` with `HUMAN_PASS_KEY`, setting transaction-local `exhibit.edge_report = '1'` to pass the trigger without exposing any public bypass.

---

## 6. Database Architecture (Supabase Postgres 17)

All **19 tables** in `public` have RLS enabled (`relrowsecurity = true`). Tables with **0 policies** are unreachable from PostgREST and accessed solely through `SECURITY DEFINER` functions or the service role.

### Tables (`public` schema — verified live 2026-11-29)

| Table | RLS Policies (Post-`029`) | Access Model & Limits |
|---|---|---|
| `exhibit_progress` | `read_progress` (own or mod), `insert_own_progress`, `update_own_progress` | Own row via `save_exhibit_progress`; 6 s update rate gate; 64 KB JSON / 120 char cert name / 200 char cohort `CHECK`s |
| `exhibit_study_data` | `read_study_data` (own or mod), `insert_own_study_data`, `update_own_study_data` | Own notes (≤ 1.2 MB) & bookmarks (≤ 64 KB); 6 s update rate gate |
| `exhibit_profiles` | `read_profiles` (own or mod), `insert_own_profile`, `update_own_profile` | Study onboarding profile & unique `ref_code`; 30 writes/hr slot cap |
| `exhibit_reviews` | `read_reviews` (own or mod), `insert_own_reviews`, `update_reviews` (own or mod) | `anon` `SELECT` revoked; public reads via `exhibit_public_reviews()`; `exhibit_reviews_force_pending` trigger resets non-mod edits to pending; 3 inserts/day, 20 edits/day |
| `exhibit_events` | `insert_events` (`public`), `moderator_read_events` (`authenticated`) | Rate-gated (signed-in: 60/min & 2,000/day slots; guest: 60/min per `anon_id`, 600/min & 20k/day global, detail ≤ 500 B); guest human-pass trigger |
| `exhibit_surveys` | `insert_survey` (`public`), `moderator_read_surveys` (`authenticated`) | `anon` `SELECT` revoked; rate-gated (5/hr; guest global 20/min & 200/day); guest human-pass trigger |
| `exhibit_notices` | `read_notices`, `insert_notices` (mod), `delete_notices` (mod) | Column-level grants hide `author_id`; indexed by `exhibit_notices_author_idx`; mod insert cap 20/day |
| `exhibit_notice_receipts` | `read_own_receipts` | Mutated only via `exhibit_notice_receipt_set()` |
| `exhibit_help_notes` | `insert_help`, `delete_help` (mod) | Readers cannot `SELECT` table directly; read via `exhibit_help_mine()` / `exhibit_help_inbox()` / `exhibit_help_thread()`; 3/day cap; delete trigger allows mod or `exhibit.account_delete = '1'` |
| `exhibit_help_replies` | 0 (functions only) | Replies via `exhibit_help_reply()` (20/day reader, 200/day mod); `ON DELETE CASCADE` on `note_id` |
| `exhibit_certificates` | 0 (functions only) | Issued by `issue_exhibit_certificate()` (`SD-YYYY-XXXXXXXX`, max 5/day, requires 11 passed sittings) |
| `exhibit_quiz_keys` | 0 (functions only) | 55 rows (`sitting`, `q_idx`, `correct_idx`, `correct_note`, `diagnostics`, `explanation`); read only by `verify_quiz_answer()` |
| `exhibit_quiz_passes` | 0 (functions only) | Authoritative server-recorded correct answers; drives certificates and SID "began" counts |
| `exhibit_moderators` | 0 (functions only) | Lowercased confirmed moderator emails |
| `exhibit_write_slots` | 0 (functions only) | Per-user sliding/fixed rate-limit buckets (`exhibit_take_slot`) |
| `exhibit_human_passes` | 0 (functions only) | 12-hour guest Turnstile passes |
| `exhibit_edge_keys` | 0 (functions only) | SHA-256 hash of `HUMAN_PASS_KEY` (`name = 'human_pass'`) |
| `exhibit_password_failures` | 0 (functions only) | Backing table for `hook_password_verification_attempt` (`supabase_auth_admin` only) |
| `exhibit_migrations` | 0 (functions only) | One-off backfill marker (`quiz_passes_backfill`) |
| `site_notices` | 4 legacy policies | **Unused by any code in this repo** (dropped by `031-retention-and-cleanup.sql`, applied 2026-11-30; `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked) |

### Key RPCs & Scheduled Jobs
- **`anon` + `authenticated` callable:** `exhibit_public_reviews(int)`, `exhibit_public_review_count()` (also used as 15-min keep-alive by both Cloudflare Worker `scheduled()` and `health.yml`).
- **`anon`-only (edge-key protected):** `exhibit_grant_human_pass(text[], text)`, `exhibit_report_edge(text, text, int, text)`.
- **`authenticated` callable:** `save_exhibit_progress(bigint, jsonb)` (`SECURITY INVOKER`), `verify_quiz_answer(int, int, int)`, `issue_exhibit_certificate(text)`, `exhibit_delete_my_account()`, `exhibit_notice_receipt_set(uuid, bool, bool)`, `exhibit_help_mine()`, `exhibit_help_thread(uuid)`, `exhibit_help_reply(uuid, text)`, `exhibit_help_seen(uuid)`, `is_review_moderator()`, `exhibit_shows_authenticator()`, plus moderator-gated `exhibit_help_inbox()`, `exhibit_graduates()`, `exhibit_participation(timestamptz, timestamptz)`.
- **`pg_cron` jobs:**
  - `exhibit-prune-anon` (`17 3 * * *`): deletes unsigned events > 90 days (caps total unsigned events at 200k), `rate_limited` events > 7 days, unsigned surveys > 180 days; migration `031-retention-and-cleanup.sql` (applied 2026-11-30) extends this to prune signed-in `exhibit_events` > 540 days as well.
  - `exhibit-prune-test-rows` (`23 * * * *`): removes unsigned `pen_probe` / `live_insert_probe` rows left by test harnesses.

### Migrations (`db/migrations/001`–`031`)
Migrations are run manually in the Supabase SQL Editor (nothing applies them automatically; `tools/security/verify_db_drift.mjs` checks live RLS/trigger/policy drift when `SUPABASE_DB_URL` is set):
- `001`–`028`: Applied in production (`008` is a rollback-only observation script; `011` is a legacy bundle — do not re-run).
- `019-account-deletion.sql`: Re-applied and verified 2026-11-29 (restored `exhibit_help_before_delete()` self-deletion bypass).
- `029-audit-fixes-2026-11.sql`: Applied and verified 2026-11-29 (all 55 `exhibit_quiz_keys` rows byte-for-byte verified, `verify_quiz_answer`, `exhibit_report_edge`, `exhibit_reviews_force_pending` `search_path`, `exhibit_notices_author_idx`, consolidated initplan RLS policies, tightened function grants).
- `030-drop-edge-rate-limit-bypass.sql`: Applied and verified 2026-11-29 after PR #64 (`46303581706`) deployed updated `functions/_middleware.js` — removed the legacy `anon_id = 'edge-rate-limit'` bypass from `exhibit_require_human_pass()`.
- `031-retention-and-cleanup.sql`: **Applied 2026-11-30** in the Supabase SQL Editor (`site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked — preserves all `017-anon-retention.sql` rules, adds 540-day signed-in event retention, and drops confirmed-unused `public.site_notices`).

---

## 7. Performance, Caching & 3D Asset Pipeline

- **Cache policy (`_headers`):**
  - `/` and `/*.html`: `max-age=0, must-revalidate`.
  - `/js/*`, `/css/*`, `/bible/*`, `/models/*`, `/vendor/{supabase,leaflet,sentry,three/build}/*`, `/assets/shelf/covers/*`: `max-age=31536000, immutable` (safe because every file is content-hashed at deploy time or pre-hashed).
  - Other `/assets/*` and `/vendor/*`: `max-age=3600, stale-while-revalidate=86400`.
- **Deploy-time release pipeline (`tools/deploy-cloudflare-pages.ps1`):**
  1. `tools/build-shelf-data.mjs`
  2. Clean copy to `.pages-deploy/` with strict exclusion assertions
  3. `tools/merge-release-css.mjs` — merges unbroken runs of local `<link rel="stylesheet">` per page into `css/bundles/<page>-<n>.css` (reduces study page from 35 stylesheet requests to 3)
  4. `tools/minify-release-css.mjs` — PostCSS minification
  5. `tools/hash-release-assets.mjs` — 12-char content hashes for models, bible JSON, vendor libs, CSS, and JS in dependency order (`js/pages/gallery/` is now a strict DAG with zero cycles via `gallery-state.js`; joint cycle hashing remains supported defensively); updates inline-script CSP hashes if changed
  6. `npx wrangler pages deploy .pages-deploy --project-name=cinematic-bible-study-daniel --branch=main`
- **3D & WebGL memory discipline:**
  - Models are Meshopt + WebP compressed (`npm run compress*` from gitignored `models/originals/`).
  - Gallery LRU cache (`js/pages/gallery/model-cache.js`): `GLTF_LRU_CAP = 6`, never evicts the main statue, the 3 most recently shown, or `mountedSingleKey`; frees GPU buffers/textures on eviction; `HALL_CACHE_CAP = 4`; deduplicates in-flight GLB loads (`loadingGlb`).
  - Shelf reuses one ORM texture for roughness & metalness (`ormPair()`).
  - Enforced asset budgets (`verify_hero_budget.mjs`): eager home images ≤ 400 KB, shelf covers ≤ 600 KB, thumbnails ≤ 64 KB.

---

## 8. Configuration, Secrets & Environments

| Name | Where It Lives | Purpose |
|---|---|---|
| `TURNSTILE_SECRET` | Cloudflare Pages env (`context.env`) | Verifies guest Turnstile tokens in `/__human-pass` (503 if missing) |
| `HUMAN_PASS_KEY` | Cloudflare Pages env (`context.env`) | Authenticates `/__human-pass` and `exhibit_report_edge()` against `exhibit_edge_keys` |
| `RATE_GATE_SECRET` | Cloudflare Pages env (`context.env`) | Bearer token for `/__rate` |
| `RATE_GATE` | `wrangler.toml` DO binding | Connects Pages Functions to `exhibit-rate-gate` Worker (`ExhibitRateGate`) |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions (`production` env) | Deploys Cloudflare Pages & runs `npm run rollback` |
| `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` | GitHub Actions secrets | Weekly AES-256 encrypted Postgres backup (`db-backup.yml`; Session pooler URL required — runners lack IPv6) |
| Supabase publishable key, Turnstile site key, Sentry DSNs | Client code (**intentionally public**) | Public client identifiers; zero paid/secret keys ship to browsers |

**Supabase Auth dashboard settings (verified 2026-11-18):** Google OAuth only; Site URL `https://cinematic-bible-study-daniel.pages.dev`; Redirect URLs `https://cinematic-bible-study-daniel.pages.dev/**` and `http://127.0.0.1:8000/**`; Turnstile bot protection enabled; anonymous sign-ins & manual identity linking off.

**Cost boundaries:** Supabase Free Plan, Cloudflare Workers Free Plan (100k req/day hard stop), Sentry Developer Plan (no card on file, 10% traces, 0 replays).

---

## 9. Local Development, Testing, CI/CD & Rollback

### Commands

```bash
# Local server (Python 3.10+, binds 127.0.0.1:8000..8009; talks to REAL Supabase; Sentry off)
python server.py --no-browser

# Fast verification (run on every change)
npm run lint           # oxlint (complexity <= 44, max-lines <= 800, no-undef)
npm run test:unit      # 39 node:test unit suites (310 tests: structure, storage keys, import paths, gallery DAG, vendor manifest, edge hardening, UI architecture, audit tests)
npm test               # 28 regression scripts (tools/verify/verify-headers.mjs, CSP, syncs, quiz integrity, pages deny, wiring, build --check)

# Full browser & security verification
npm run test:browser   # 37 Playwright checks via tools/verify/run_browser_checks.mjs (--only=verify_x.mjs, --shard=N/M)
npm run test:security  # 23 penetration tests (also runs weekly in security-checks.yml; run locally on security changes)
npm run smoke          # 22 live-site checks against https://cinematic-bible-study-daniel.pages.dev

# Optional read-only live DB schema drift check (requires SUPABASE_DB_URL)
node tools/security/verify_db_drift.mjs

# Rollback production Cloudflare Pages deployment
npm run rollback
```

### GitHub Actions Workflows (all third-party Actions SHA-pinned)
- **`.github/workflows/ci.yml`:** Runs `test` + 3-way sharded `test-browser` (`matrix.shard: [1, 2, 3]` via `--shard=N/3`) on every push/PR. On `push` to `master` only: `deploy` (`windows-latest`, `production` env) → `smoke` (after 30 s edge wait) → `alert` (`tools/ci/alert.mjs` opens/closes GitHub alert issues).
- **`.github/workflows/security-checks.yml`:** Runs `npm run test:security` every Monday at 04:00 UTC and via manual `workflow_dispatch`.
- **`.github/workflows/health.yml`:** Runs `node tools/smoke.mjs` every 15 minutes (redundant alongside the Cloudflare Workers 15-min keep-alive cron).
- **`.github/workflows/db-backup.yml`:** Runs every Sunday 03:00 UTC (`pg_dump` of `public` schema + `auth.users` & `auth.identities`, AES-256 GPG-encrypted, 90-day artifact retention; shreds unencrypted files on runner).

---

## 10. Known Risks, Tech Debt & Open Questions

| Severity | Item | Detail & Mitigation |
|---|---|---|
| 🟡 Watch | **Manual SQL migrations (drift check added)** | `db/migrations/*.sql` are still applied by hand in the Supabase SQL Editor (`001`–`031` applied). `node tools/security/verify_db_drift.mjs` runs weekly in `.github/workflows/security-checks.yml` and audits live RLS when the `SUPABASE_DB_URL` secret is set (it skips cleanly without it). |
| 🟡 Watch | **60-day GitHub scheduled workflow pause (keep-alive mitigated)** | Public repos with 60 days of no commits have `health.yml`, `security-checks.yml`, and `db-backup.yml` auto-disabled by GitHub. Supabase keep-alive is now backed by the Cloudflare Workers Cron Trigger (`*/15 * * * *` in `workers/exhibit-rate-gate/wrangler.toml`, immune to GitHub's pause — deploy the worker to activate), while weekly backups still depend on GitHub Actions remaining enabled. |
| 🟡 Watch | **`test-browser` CI timing sensitivity** | `test-browser` is now 3-way sharded in `ci.yml` (`--shard=1/3..3/3`) to cut wall-clock latency on software WebGL runners. In new Playwright checks, wait on `domcontentloaded` + concrete DOM state rather than `load` (which waits on 7 external Google Fonts requests). |
| 🟢 Mitigated | **`npm run test:security` coverage** | Runs weekly (Monday 04:00 UTC) and on demand via `.github/workflows/security-checks.yml`; still run it locally before merging security changes. |
| 🟢 Mitigated | **Legacy surfaces & probes** | `tools/verify/verify_pending_migrations.mjs` now expects `401`/`403` on `exhibit_reviews`; `031-retention-and-cleanup.sql` (applied 2026-11-30) drops unused `public.site_notices`; `/__rate` is intentionally retained for active smoke/rate-gate/penetration probes. |
| 🟢 Healthy | **Static + RLS + SHA-pinned CI + Vendor Manifest posture** | Zero secrets in client bundle, 21 runtime vendor files SHA-256 verified via `vendor/MANIFEST.json`, strict DAG in `js/pages/gallery/`, root-path import AST guard, 100% RLS across all 20 tables, server-side quiz grading with scrubbed diagnostics/explanations, Turnstile human pass (`15/min` + `Origin`/`Content-Type` guards), encrypted weekly backups. |

---

## 11. Engineering Handbook Index (Where to Read Deeper)

| Topic | File |
|---|---|
| Purpose, roles, open questions | [`docs/engineering/01-overview.md`](docs/engineering/01-overview.md) |
| End-to-end request, sync, SID target & analytics cutoffs | [`docs/engineering/02-how-it-works.md`](docs/engineering/02-how-it-works.md) |
| Exact file layout, per-page scripts & where new code goes | [`docs/engineering/03-project-structure.md`](docs/engineering/03-project-structure.md) |
| Threat model, CSP, Turnstile pass, MFA, RLS, secret audit | [`docs/engineering/04-security.md`](docs/engineering/04-security.md) |
| Caching, fingerprinting, CSS merge, WebGL LRU & budgets | [`docs/engineering/05-performance.md`](docs/engineering/05-performance.md) |
| Page anatomy, read meter, accessibility, UI rules, z-index | [`docs/engineering/06-ui.md`](docs/engineering/06-ui.md) |
| Local dev, all test suites, CI, deploys, backups & restore | [`docs/engineering/07-develop-test-release.md`](docs/engineering/07-develop-test-release.md) |
| `!important` CSS inventory & baseline metrics | [`docs/engineering/important-inventory.md`](docs/engineering/important-inventory.md), [`docs/engineering/architecture-baseline.md`](docs/engineering/architecture-baseline.md) |
| Change history | [`docs/engineering/CHANGELOG.md`](docs/engineering/CHANGELOG.md) |
| Migration index & run order | [`db/migrations/README.md`](db/migrations/README.md) |
