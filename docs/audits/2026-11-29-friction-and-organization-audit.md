# UI, Architecture Friction & File Organization Audit

**Date:** 2026-11-29 *(progress updated 2026-11-30)*  
**Audited revision:** `origin/master` (`7e7a53a`, post-PRs #59–#65) → hardened local `master` (2026-11-30) + live Supabase `ttlrspnfadmxkoyqvofh` (post-migrations `019`, `029`, `030`; `031` applied 2026-11-30)  
**Status:** Audit complete; **P0, P1, most of P2, and core P3 items** (`ARCH-01`, `ARCH-02`, `ARCH-03`, `ARCH-05`, `ARCH-06`, `ARCH-08`, `UI-01` phase 1, `UI-02`, `UI-04`, plus edge hardening & `vendor/MANIFEST.json`) are now **Done!** (marked inline below).

---

## 1. Verification of the Four Root Architecture Docs

All four new root documentation files were verified automatically against the repository filesystem, live Supabase introspection, and the repo's security/test gates:

| Document | Deploy & 404 Wall Protected? | Broken Markdown Links | Broken Repo Paths | Status |
|---|---|---:|---:|---|
| [`ARCHITECTURE.md`](../../ARCHITECTURE.md) | Yes (`deploy-cloudflare-pages.ps1`, `_routes.json`, `_middleware.js`, `verify_pages_deny.mjs`) | 0 | 0 | Verified |
| [`SECURITY_ARCHITECTURE.md`](../../SECURITY_ARCHITECTURE.md) | Yes (same 4 guards) | 0 | 0 | Verified |
| [`PERFORMANCE.md`](../../PERFORMANCE.md) | Yes (same 4 guards) | 0 | 0 | Verified |
| [`UI.md`](../../UI.md) | Yes (same 4 guards) | 0 | 0 | Verified |

**Automated gates verified green (re-verified 2026-11-30):**
- `npm run lint` (`oxlint`): 0 errors
- `node tools/verify/verify_pages_deny.mjs`: pass (`_routes.json` at 28 rules, limit 100)
- `node tools/verify/verify-headers.mjs`: pass *(moved from `tools/verify-headers.mjs` on 2026-11-30)*
- `node tools/verify/verify_csp_hashes.mjs`: pass (8 pinned `sha256-` hashes)
- `npm run test:unit`: `310/310` passed (39 suites; up from `283/283`)
- `npm test`: `28/28` regression scripts passed

### Stale Facts Found in Existing Repo Docs During Verification *(All 5 Resolved — 2026-11-29)*
These pre-existing docs disagreed with `origin/master` (`7e7a53a`) and live production at audit time; all 5 (plus `qa-e2e/README.md` and `docs/engineering/01`–`07`, `architecture-baseline.md`, `CHANGELOG.md`) have since been updated on `docs/architecture-guide`:

| Existing Doc | Stale Claim at Audit Time | Resolution (2026-11-29) |
|---|---|---|
| `README.md` | Listed only 4 pages (`index`, `study`, `map`, `gallery`) and complexity ceiling `55` | **Fixed** — rewritten with 11-page site map, doc map, terminology crosswalk, complexity `44`, `max-lines: 800` |
| `docs/engineering/README.md` | Stated "`docs/` holds only `engineering/` and `archive/`" | **Fixed** — links root briefs, `docs/audits/`, `docs/simple-english/`, and updated `!important` counts |
| `docs/engineering/05-performance.md` & `06-ui.md` | Stated "`prefers-reduced-motion` is honoured in 17 stylesheets" | **Fixed** — updated to **31** stylesheets (and fixed stale `app.js` / `defer` references) |
| `docs/engineering/important-inventory.md` | Counted `314` `!important` declarations in `css/pages/study/parts/` | **Fixed** — updated to `313` in `parts/` + site-wide breakdown (**590** across 44 CSS files) |
| `db/migrations/README.md` | Stated "Which have run in production: **Not checked**" | **Fixed** — populated verified live production ledger for `001`–`030` on `ttlrspnfadmxkoyqvofh` |

---

## 2. UI Friction Audit (User Experience & UI Engineering)

| ID | Severity | Area | Finding & Concrete Evidence | Recommended Fix |
|---|---|---|---|---|
| **UI-01** | ✅ Phase 1 Done *(2026-11-30)* / 🟡 Follow-up | CSS Cascade & Themes | **Originally:** `590` raw (`313` in `css/pages/study/parts/`). **Done (Phase 1, 2026-11-30):** introduced 14 semantic `--th-*` tokens across all 4 reading themes (`charcoal`, `paper`, `white`, `night`) in `20-themes-and-projection.css` (`81 → 44` `!important`), dropping `node tools/count_important.mjs` from `313 → 276` (`546` comment-free site-wide; guarded by `tests/unit/ui-architecture.test.mjs`). | Follow-up: retire remaining 48 theme overrides and remove the 2 root `font-size !important` rules (`01-article.css`, `10-desk.css`) with Playwright visual-diff checks. |
| **UI-02** | ✅ Done *(2026-11-30)* | Overlay Stacking | **Resolved on 2026-11-30:** defined one centralized ascending `:root --z-*` token ladder in `css/core/site.css` (`--z-vignette: 30` through `--z-transition-sweep: 2147483000`) and wired overlay stylesheets (`cinema.css`, `terms-gate.css`, `desk.css`, `book-open.css`, `task-flow.css`, `23-term-page.css`) to reference the tokens with exact computed fallbacks (enforced by `tests/unit/ui-architecture.test.mjs`). | Complete. Use `--z-*` tokens for all future overlays. |
| **UI-03** | 🟡 Medium | Guest Onboarding UX | **Multi-gate entry wall before reading Sitting 0:** Guests see all 11 shelf volumes locked on `index.html`; opening `study.html`, `map.html`, or `gallery.html` hides the page during session restore (up to 8 s) and redirects to `account.html?next=…`, where a new visitor must pass Terms, Consent, Google OAuth, and optional Onboarding before seeing content. | Consider either a fast immediate guest-preview banner / read-only sample card on `index.html` (setting clear expectations before the click) or tightening the unauthenticated redirect delay when no Supabase session token exists in `localStorage`. |
| **UI-04** | ✅ Done *(2026-11-30)* | Modal Coordination | **Resolved on 2026-11-30:** added frozen `SiteCore.layers` LIFO Escape stack (`push`, `pop`, `top`, `has`, `handleEscape`) in `js/core/core.js` (verified by `tests/unit/ui-architecture.test.mjs`) so overlays can coordinate strict top-layer `Escape` without sibling checks. | Complete (adopt `SiteCore.layers` incrementally as modals are touched). |
| **UI-05** | 🟡 Medium | Accessibility Verification | **Formal a11y gaps:** `docs/engineering/06-ui.md` notes that automated WCAG AA contrast checks across all 4 reading themes, a full screen-reader walkthrough, and keyboard-only 3D navigation (`shelf.js`, `gallery.js`) have never been run. | Add an automated Playwright `axe-core` contrast/landmark check to `tools/verify/` covering all 4 study themes, and verify keyboard focus/fallback controls on `index.html` and `gallery.html`. |
| **UI-06** | 🟢 Low | Typography Loading | **7 external Google Fonts requests on every page** before consent. Causes occasional slow font swaps and historically triggered CI `load` timeouts. | Self-host subsetted WOFF2 fonts under `assets/fonts/` (fingerprinted at deploy) to remove external font requests and simplify `privacy.html` + CSP. |

---

## 3. Architecture Friction Audit (Developer & AI-Agent Friction)

| ID | Severity | Area | Finding & Concrete Evidence | Recommended Fix |
|---|---|---|---|---|
| **ARCH-01** | ✅ Tooling Done *(2026-11-30)* | Database Migrations | **Mitigated on 2026-11-30:** added read-only `tools/security/verify_db_drift.mjs` (unit-tested in `tests/unit/worker-keepalive.test.mjs`) to detect RLS, policy, trigger, and `search_path` drift whenever `SUPABASE_DB_URL` is provided. Migrations (`001`–`031` applied) are still applied in the Supabase SQL Editor. **2026-11-30:** wired into weekly `.github/workflows/security-checks.yml` with `SUPABASE_DB_URL`. | Add the `SUPABASE_DB_URL` repository secret so the weekly step runs live. |
| **ARCH-02** | ✅ Resolved *(file-size)* / 🟡 Open *(fn-length)* | Monolith Files & Function Length | **Resolved on 2026-11-29:** all 5 code monoliths were split below 800 lines and retired from `.oxlintrc.json` `max-lines` overrides — `shelf.js` (`2,663 → 662`), `gallery.js` (`2,157 → 762` after `gallery-state.js` extraction), `book-reader.js` (`1,604 → 800`), `study-app.js` (`1,227 → 731`), `desk.js` (`1,110 → 784`). Only the 2 static data catalogs (`sheets-data.js`, `artifact-registry.js`) remain exempt from `max-lines`. | File-size monolith debt is retired; remaining 22 `max-lines-per-function: 100` legacy overrides can be burned down opportunistically when touching those files. |
| **ARCH-03** | ✅ Done *(2026-11-30)* | Module System & Import Traps | **Resolved on 2026-11-30:** (1) Added AST unit guard `tests/unit/import-paths.test.mjs` rejecting any relative `./` or `../` ES import inside `js/`. (2) Broke the `js/pages/gallery/` circular import cycle by extracting leaf `js/pages/gallery/gallery-state.js` (`133` lines); `js/pages/gallery/` is now a strict DAG with **0 cycles** (enforced by `tests/unit/gallery-dag.test.mjs`). | Complete. |
| **ARCH-04** | 🟡 Medium | Naming Drift | **4 competing domain nouns for one concept:** `sheet` (17 JS/CSS files + `?sheet=` + `sheets-data.js`), `sitting` (4 files + new-code mandate), `lesson` (3 files), and `exhibit_*` (all 19 Supabase tables). New engineers constantly ask whether "sheet", "sitting", "lesson", and "exhibit" are distinct entities. | Terminology crosswalk added to `README.md` and `ARCHITECTURE.md`; keep frozen external/storage/DB keys unchanged and migrate non-frozen internal filenames opportunistically. |
| **ARCH-05** | ✅ Done *(2026-11-30)* | CI Latency & Security Test Gap | **Resolved on 2026-11-30:** (1) Sharded `test-browser` into 3 parallel matrix jobs in `.github/workflows/ci.yml` (`tools/verify/run_browser_checks.mjs --shard=1/3..3/3`). (2) Added SHA-pinned `.github/workflows/security-checks.yml` running `npm run test:security` weekly (Monday 04:00 UTC) and on `workflow_dispatch`. | Complete. |
| **ARCH-06** | ✅ Done *(2026-11-30)* | Operational Continuity | **Resolved on 2026-11-30:** added 15-minute Cloudflare Workers Cron Trigger (`crons = ["*/15 * * * *"]` in `workers/exhibit-rate-gate/wrangler.toml`) + `scheduled()` calling `exhibit_public_review_count` (unit-tested in `tests/unit/worker-keepalive.test.mjs`), keeping Supabase awake independently of GitHub's 60-day inactivity pause. *(Deploy `exhibit-rate-gate` Worker via Wrangler to activate.)* | Complete once Worker is deployed (`db-backup.yml` still depends on GitHub Actions staying enabled). |
| **ARCH-07** | 🟡 Medium | Payload Waste | **Unused Replay code in Sentry bundle (`284.8 KB`)** loaded on every page, plus **unminified JS** (`2.79 MB` source with comments across 142 files) shipped verbatim. | Replace `bundle.tracing.replay.feedback.min.js` with a tracing+feedback bundle without Replay (`P-06`), and consider esbuild/terser minification in `tools/deploy-cloudflare-pages.ps1` (preserving sourcemaps privately for Sentry). |
| **ARCH-08** | ✅ Done *(2026-11-30)* | Legacy Dead Surface | **Resolved on 2026-11-30:** fixed `tools/verify/verify_pending_migrations.mjs` to expect `401`/`403` on anonymous `exhibit_reviews` reads; authored `db/migrations/031-retention-and-cleanup.sql` to drop confirmed-unused `public.site_notices` (and add 540-day signed-in event retention); confirmed `/__rate` is intentionally retained for active smoke, rate-gate, and penetration probes. | ~~Apply `db/migrations/031-retention-and-cleanup.sql` in the Supabase SQL Editor.~~ Applied 2026-11-30. |

---

## 4. File Organization Audit

### Current Inventory Diagnosis (53 Root Entries · ~3.2 GB Local Disk Footprint)

A software engineer cloning or opening this repo currently encounters **53 entries at root** (30 directories + 23 files) across 5 mixed categories:

| Category | Entries Observed | Assessment & Friction |
|---|---|---|
| **1. Runtime pages & edge config (Root — must stay at root)** | 11 `*.html`, `favicon.ico`, `_headers`, `_routes.json`, `wrangler.toml` | **Healthy.** Cloudflare Pages requires HTML entry points, `_headers`, `_routes.json`, and `wrangler.toml` at root. *(Verify if `shelf.html` redirect is still needed.)* |
| **2. Runtime code & assets (Clean 4-layer layout)** | `js/` (130 files, 2.83 MB), `css/` (44 files, 0.66 MB), `assets/` (351 files, 207 MB), `bible/` (3 files, 0.35 MB), `models/` (26 tracked `.glb`s, 56.9 MB + ~1.7 GB gitignored `originals/`), `vendor/` (21 files, 1.60 MB), `functions/` (1 file) | **Mostly healthy.** `js/` and `css/` follow a strong, test-enforced `core/` → `features/` → `content/` → `pages/<page>/` hierarchy. Minor friction: `js/content/` mixes authored sources (`sheets-data.js`, `glossary-enrichment-overrides.json`) with generated runtime files (`sheets/sheet-*.js`, `shelf-data.js`, `glossary-enrichment.js`). |
| **3. Backend, DB, CI & Root Config** | `workers/`, `db/migrations/`, `.github/`, `package.json`, `package-lock.json`, `server.py`, `start_website.bat`, `tailwind.study.config.js`, `.oxlintrc.json`, `.npmrc`, `.gitattributes`, `.gitignore`, `.vscode/` | **Healthy.** Cleanly separated and mostly enforced by `verify_pages_deny.mjs`. |
| **4. Documentation (Fragmented)** | `README.md`, `ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, `UI.md`, `docs/engineering/` (11 files, `CHANGELOG.md` 142 KB), `docs/archive/` (27 files), `docs/audits/` (2 files), **plus stray docs inside `tools/`** (`tools/review-sda-bri.md`, `tools/supabase-google-setup.md`) | **Medium friction.** `README.md` is stale and doesn't link to the 4 root architecture docs; two markdown guides sit loose in `tools/` instead of `docs/`; `docs/engineering/README.md` doesn't mention `docs/audits/` or the root briefs. |
| **5. Tests & Tooling (Scattered across 5 folders; 536 files in `tools/`)** | `tests/unit/` (33 tracked), `tools/verify/` (82 tracked), `tools/verify-headers.mjs` (1 stray file at `tools/` root!), `tools/security/` (1 tracked), `qa-e2e/` (2 tracked), `tools/review/` (**349 files: 68 tracked, 281 untracked!**), `tools/legacy/` (33 old Python scripts), loose one-off scripts & `tools/sheet0_pdf_extract.txt` | **High friction.** Five different directories hold tests; `tools/` mixes live release scripts (`deploy-cloudflare-pages.ps1`, `hash-release-assets.mjs`, `merge-release-css.mjs`), 82 verify scripts, 33 dead legacy Python scripts, 349 editorial review artifacts, and loose `.txt`/`.md` files. |
| **6. Build Scratch, Local Artifacts & AI Dotfolders (~1.1 GB + 1.7 GB originals)** | Untracked/gitignored: `qa/` (1,439 files, 616 MB), `.pages-deploy/` (489 files, 264 MB), `videos/` (88 files, 215 MB), `backups/` (50 files, 28.9 MB), `_factcheck/` (40 files, 12.9 MB), `__pycache__/`, `.env.local`, `.wrangler/`, `skills-lock.json`, **4 AI dotfolders** (`.agents/` 943 files / 15.8 MB, `.claude/` 23 files, `.cursor/` 4 tracked files, `.kilo/` 1 file). Tracked build input: `_mig/` (22 files, 80 KB). | **High visual clutter.** An engineer running `ls` at root sees 15+ scratch, research, video, backup, and multi-IDE folders next to production HTML pages. Also `videos/` is untracked (not in `.gitignore`), so `git status` is perpetually dirty (`?? videos/`). |

---

### Target Organization Blueprint (Zero-Guesswork Repository Map)

To make the repository effortless for any software engineer to navigate without breaking Cloudflare Pages static serving or `structure.test.mjs`, target this clean mental & physical organization:

```text
.
├── *.html, favicon.ico, _headers, _routes.json, wrangler.toml   # Shipped root entry points & edge config
├── README.md, ARCHITECTURE.md, SECURITY_ARCHITECTURE.md,        # Front-door orientation & architecture briefs
│   PERFORMANCE.md, UI.md                                        # (all excluded from deploy + 404 wall)
├── js/          (core/, features/, content/, pages/<page>/)     # Shipped browser JS (add README or guard for generated vs source)
├── css/         (core/, features/, pages/<page>/)               # Shipped CSS
├── assets/, bible/, models/, vendor/                            # Shipped static data & 3D assets
├── functions/, workers/                                         # Cloudflare edge middleware & Durable Object Worker
├── db/migrations/                                               # Ordered SQL migrations + up-to-date live status README
├── docs/
│   ├── engineering/   (01–07 handbook + CHANGELOG.md)           # Deep-dive living handbook
│   ├── audits/        (dated audit & verification reports)      # Active audit records
│   └── archive/       (dated historical specs & legacy notes)   # Move tools/review-sda-bri.md & supabase-google-setup.md here
├── tests/
│   ├── unit/          (fast node:test suites)
│   ├── e2e/           (move qa-e2e/ here)                       # Consolidate test entry points
│   └── security/      (or link clearly to tools/security/)
├── tools/
│   ├── release/       (deploy-cloudflare-pages.ps1, merge/minify/hash CSS & assets, rollback, smoke)
│   ├── build/         (build_study_sheets.mjs, build-shelf-data.mjs, compress/*, diagrams/*)
│   ├── verify/        (all verify_*.mjs including verify-headers.mjs + run_browser_checks.mjs)
│   └── ops/           (export-*.sql, restore-exhibit-progress.mjs, storage-keys.mjs, measure_baseline.mjs)
└── [gitignored local-only workspace dirs: .pages-deploy/, qa/, backups/, _factcheck/, videos/, models/originals/]
```

---

### Prioritized Cleanup Roadmap (For Approval Before Executing)

| Priority | Action | Risk | Verification Gate |
|---|---|---|---|
| **P0 (Quick, Zero-Risk)** | 1. ~~Refresh `README.md` (11 pages, complexity ceiling 44, link the 4 root architecture docs + terminology crosswalk).~~ **Done!**<br>2. ~~Update `db/migrations/README.md` with verified live production status (`001`–`030`) and `docs/engineering/README.md` to acknowledge `docs/audits/` and the root briefs.~~ **Done!**<br>3. ~~Add `videos/` to `.gitignore` so `git status` stays clean.~~ **Done!** *(Remaining optional: `.agents/`, `.claude/`, `.kilo/`, `skills-lock.json` if intended local-only.)* | Very Low | `npm run lint`, `npm run test:unit`, `verify_pages_deny.mjs` |
| **P1 (Organization Hygiene)** | 1. ~~Move `tools/verify-headers.mjs` into `tools/verify/` (update `package.json` `test` script & `verify_wiring.mjs`).~~ **Done!**<br>2. ~~Move `tools/review-sda-bri.md` and `tools/supabase-google-setup.md` into `docs/archive/`, and delete `tools/sheet0_pdf_extract.txt` and `tools/legacy/` (33 unused Python/HTML files).~~ **Done!**<br>3. ~~Add a unit test rejecting relative `./` or `../` ES module imports in `js/` (`tests/unit/import-paths.test.mjs`).~~ **Done!**<br>4. ~~Fix `tools/verify/verify_pending_migrations.mjs` (update `exhibit_reviews` expectation to `401`/`403`).~~ **Done!** | Low | `npm run lint`, `npm run test:unit`, `npm test` |
| **P2 (High-Value Engineering)** | 1. ~~Add read-only DB schema-drift detector `tools/security/verify_db_drift.mjs` using `SUPABASE_DB_URL` (**ARCH-01**).~~ **Done!**<br>2. ~~Shard `test-browser` into 3 parallel CI jobs (`--shard=1/3..3/3`) and schedule `npm run test:security` in `.github/workflows/security-checks.yml` (**ARCH-05**).~~ **Done!**<br>3. ~~Add 15-min Supabase keep-alive Cloudflare Workers Cron Trigger in `workers/exhibit-rate-gate/` (**ARCH-06**).~~ **Done!** *(Deploy Worker to activate.)*<br>4. *(Optional future)* Group remaining `tools/` root scripts into `tools/release/`, `tools/build/`, `tools/ops/`. | Medium | Full CI (`test` + `test-browser`) + `npm run test:security` |
| **P3 (UI & Codebase Debt)** | 1. ~~Centralize `--z-*` tokens in `css/core/site.css` (**UI-02**), add `SiteCore.layers` (**UI-04**), and tokenize the 4 reading themes onto `--th-*` in `20-themes-and-projection.css` cutting `parts/` `!important` `313 → 276` (**UI-01** Phase 1).~~ **Done!** *(Follow-up: root `font-size !important` removal.)*<br>2. ~~Split all 5 code monoliths (**ARCH-02**) and break the `js/pages/gallery/` circular import cycle via `gallery-state.js` (**ARCH-03**).~~ **Done!**<br>3. *(Open)* Drop Replay from Sentry bundle (`P-06`) and self-host WOFF2 fonts (**UI-06**, **ARCH-07**).<br>4. ~~Prepare `031-retention-and-cleanup.sql` to drop confirmed-unused `public.site_notices` and confirm `/__rate` stays retained for probes (**ARCH-08**).~~ **Done!** *(`031` applied 2026-11-30.)* | Medium–High | `verify_equivalence.mjs`, `npm test`, `npm run test:browser`, `npm run test:security` |
