# UI, Architecture Friction & File Organization Audit

**Date:** 2026-11-29  
**Audited revision:** `origin/master` (`7e7a53a`, post-PRs #59–#65) + branch `docs/architecture-guide` + live Supabase `ttlrspnfadmxkoyqvofh` (post-migrations `019`, `029`, `030`)  
**Status:** Initial audit complete; **stale docs refreshed** and **ARCH-02 (all 5 code monoliths)** resolved later on 2026-11-29 on `docs/architecture-guide` (marked inline below).

---

## 1. Verification of the Four Root Architecture Docs

All four new root documentation files were verified automatically against the repository filesystem, live Supabase introspection, and the repo's security/test gates:

| Document | Deploy & 404 Wall Protected? | Broken Markdown Links | Broken Repo Paths | Status |
|---|---|---:|---:|---|
| [`ARCHITECTURE.md`](../../ARCHITECTURE.md) | Yes (`deploy-cloudflare-pages.ps1`, `_routes.json`, `_middleware.js`, `verify_pages_deny.mjs`) | 0 | 0 | Verified |
| [`SECURITY_ARCHITECTURE.md`](../../SECURITY_ARCHITECTURE.md) | Yes (same 4 guards) | 0 | 0 | Verified |
| [`PERFORMANCE.md`](../../PERFORMANCE.md) | Yes (same 4 guards) | 0 | 0 | Verified |
| [`UI.md`](../../UI.md) | Yes (same 4 guards) | 0 | 0 | Verified |

**Automated gates verified green:**
- `npm run lint` (`oxlint`): 0 errors
- `node tools/verify/verify_pages_deny.mjs`: pass (`_routes.json` at 28 rules, limit 100)
- `node tools/verify-headers.mjs`: pass
- `node tools/verify/verify_csp_hashes.mjs`: pass (8 pinned `sha256-` hashes)
- `npm run test:unit`: `283/283` passed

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
| **UI-01** | 🔴 High | CSS Cascade & Themes | **590 `!important` declarations** across 44 CSS files: `109` in `css/pages/study/book-reader.css`, `81` in `css/pages/study/parts/20-themes-and-projection.css`, `49` in `07-mindmap.css`, `46` in `04-story.css`, `41` in `css/core/site.css`, `31` in `map.css`. Root causes are two base `!important` font-size rules (`.article-body p` in `01-article.css`, `.article-body h4` in `10-desk.css`) and non-token theme overrides (78 `!important` rules). Every CSS tweak risks theme or book-reader regressions. | Migrate the 4 study reading themes (`charcoal`, `paper`, `white`, `night`) onto semantic CSS custom properties (`--bg`, `--surface`, `--ink`, `--muted`, `--accent`), then remove the 2 root `font-size !important` rules with Playwright visual-diff checks. |
| **UI-02** | 🔴 High | Overlay Stacking | **Three incompatible `z-index` scales:** study overlays sit at `72–260`, map overlays sit at `2200–3000` (forcing `css/features/desk.css` to duplicate rules with `body.cmap-page .desk-root { z-index: 2300/2400 }` vs `120` elsewhere), `task-flow.css` sits at `4000`, `terms-gate.css` at `5010`, and `cinema.css` / `book-open.css` use `2147483000` / `2147482000`. Adding any overlay requires searching 15+ stylesheets to avoid burying dialogs (as happened when `.term-page-overlay` was `90`). | Define one central CSS custom-property z-index scale in `css/core/site.css` (e.g., `--z-card`, `--z-drawer`, `--z-fullscreen`, `--z-story`, `--z-term`, `--z-task`, `--z-gate`, `--z-transition`) above Leaflet's `1000` ceiling so `desk.css` needs no per-page override. |
| **UI-03** | 🟡 Medium | Guest Onboarding UX | **Multi-gate entry wall before reading Sitting 0:** Guests see all 11 shelf volumes locked on `index.html`; opening `study.html`, `map.html`, or `gallery.html` hides the page during session restore (up to 8 s) and redirects to `account.html?next=…`, where a new visitor must pass Terms, Consent, Google OAuth, and optional Onboarding before seeing content. | Consider either a fast immediate guest-preview banner / read-only sample card on `index.html` (setting clear expectations before the click) or tightening the unauthenticated redirect delay when no Supabase session token exists in `localStorage`. |
| **UI-04** | 🟡 Medium | Modal Coordination | **Manual cross-component `Escape` & focus coordination on `study.html`:** 7+ overlays (`book-reader`, `mindmap`/`diagram` fullscreen, `story`, `#sheet-verify`, `term-overlay`, `task-flow`, `desk`, `onboard`, `certificate`) live in separate modules and manually check whether sibling overlays are open before reacting to `Escape` or `Tab`. | Introduce a tiny shared overlay stack helper in `js/core/core.js` (`pushLayer(id, onEscape)` / `popLayer(id)`) so only the top registered layer receives `Escape`. |
| **UI-05** | 🟡 Medium | Accessibility Verification | **Formal a11y gaps:** `docs/engineering/06-ui.md` notes that automated WCAG AA contrast checks across all 4 reading themes, a full screen-reader walkthrough, and keyboard-only 3D navigation (`shelf.js`, `gallery.js`) have never been run. | Add an automated Playwright `axe-core` contrast/landmark check to `tools/verify/` covering all 4 study themes, and verify keyboard focus/fallback controls on `index.html` and `gallery.html`. |
| **UI-06** | 🟢 Low | Typography Loading | **7 external Google Fonts requests on every page** before consent. Causes occasional slow font swaps and historically triggered CI `load` timeouts. | Self-host subsetted WOFF2 fonts under `assets/fonts/` (fingerprinted at deploy) to remove external font requests and simplify `privacy.html` + CSP. |

---

## 3. Architecture Friction Audit (Developer & AI-Agent Friction)

| ID | Severity | Area | Finding & Concrete Evidence | Recommended Fix |
|---|---|---|---|---|
| **ARCH-01** | 🔴 High | Database Migrations | **Manual SQL-editor migrations cause silent production drift:** Verified firsthand on 2026-11-29 — `019-account-deletion.sql` had been overwritten by a later run of `012-desk.sql`, `010-quiz-integrity.sql` had stale live answers (`(4,0)` wrong `correct_idx`), and `029 → deploy → 030` required manual multi-hour coordination. `SUPABASE_DB_URL` is *already* in GitHub Secrets for `db-backup.yml`. | Add a read-only CI schema-drift check (or a tracked migration runner using `public.exhibit_migrations` + SHA-256 checksums) in GitHub Actions so repo SQL and production Postgres cannot silently diverge. |
| **ARCH-02** | ✅ Resolved *(file-size)* / 🟡 Open *(fn-length)* | Monolith Files & Function Length | **Originally:** 7 files bypassed `max-lines: 800` and 22 bypassed `max-lines-per-function: 100`. **Resolved on 2026-11-29:** all 5 code monoliths were split below 800 lines and retired from `.oxlintrc.json` `max-lines` overrides — `shelf.js` (`2,663 → 662`), `gallery.js` (`2,157 → 796`), `book-reader.js` (`1,604 → 800`), `study-app.js` (`1,227 → 731`), `desk.js` (`1,110 → 784`). Only the 2 static data catalogs (`sheets-data.js`, `artifact-registry.js`) remain exempt from `max-lines`. All 12 newly extracted modules also pass `max-lines-per-function: 100`. | File-size monolith debt is retired; remaining 22 `max-lines-per-function: 100` legacy overrides can be burned down opportunistically when touching those files. |
| **ARCH-03** | 🔴 High | Module System & Import Traps | **Mixed classic `window.*` globals + ES modules + root-path-only imports + gallery circular cycle:** Classic pre-parse scripts publish globals (`SiteCore`, `ScrollAuth`, `BAJourney`, `Insights`, `sheetsData`, `timelineEpochs`, `L`), while ES modules must use leading-slash `'/js/...'` paths (relative `./` breaks `tools/hash-release-assets.mjs`), and `js/pages/gallery/` relies on a fragile bidirectional import cycle across 11 files. | (1) Add a fast unit test failing on any relative `./` or `../` ES import inside `js/` so agents/engineers can never silently break release hashing. (2) Break the `js/pages/gallery/` cycle by extracting shared gallery state into `gallery-state.js` so dependencies form a clean DAG. |
| **ARCH-04** | 🟡 Medium | Naming Drift | **4 competing domain nouns for one concept:** `sheet` (17 JS/CSS files + `?sheet=` + `sheets-data.js`), `sitting` (4 files + new-code mandate), `lesson` (3 files), and `exhibit_*` (all 19 Supabase tables). New engineers constantly ask whether "sheet", "sitting", "lesson", and "exhibit" are distinct entities. | Keep frozen external/storage/DB keys unchanged, add a prominent terminology crosswalk at the top of `README.md` (already in `ARCHITECTURE.md`), and migrate non-frozen internal filenames only when touching those files. |
| **ARCH-05** | 🟡 Medium | CI Latency & Security Test Gap | **`test-browser` takes ~42 min** on GitHub software WebGL runners (creating deploy queues), while **`npm run test:security` (23 checks) never runs in CI** (and previously regressed unnoticed until 18 Nov 2026). | Split `test-browser` into 2–3 parallel matrix shards in `ci.yml` (cutting wall-clock time to ~15 min), and run the offline/mock subset of `npm run test:security` in CI (keeping live-DB probes on `workflow_dispatch` or nightly). |
| **ARCH-06** | 🟡 Medium | Operational Continuity | **60-day GitHub scheduled workflow pause:** If no commits land for 60 days, GitHub disables `health.yml` (15-min Supabase keep-alive) and `db-backup.yml`, allowing Supabase Free tier to pause after 7 days of inactivity. | Move the 15-minute keep-alive ping to a Cloudflare Workers Cron Trigger (already on Cloudflare Workers Free tier; never subject to GitHub's 60-day repo-inactivity rule). |
| **ARCH-07** | 🟡 Medium | Payload Waste | **Unused Replay code in Sentry bundle (`284.8 KB`)** loaded on every page, plus **unminified JS** (`2.86 MB` source with comments) shipped verbatim. | Replace `bundle.tracing.replay.feedback.min.js` with a tracing+feedback bundle without Replay (`P-06`), and consider esbuild/terser minification in `tools/deploy-cloudflare-pages.ps1` (preserving sourcemaps privately for Sentry). |
| **ARCH-08** | 🟢 Low | Legacy Dead Surface | Three confirmed unused/stale items add mental noise: `public.site_notices` in Supabase (causes all remaining Supabase performance advisor warnings), `POST /__rate` in `_middleware.js` (no caller in repo), and `tools/verify/verify_pending_migrations.mjs` (fails with HTTP `401` on `exhibit_reviews` due to `015-reviews-privacy.sql`). | Confirm whether `site_notices` and `/__rate` have any external consumer; if not, archive/drop them cleanly and fix or retire `verify_pending_migrations.mjs`. |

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
| **P0 (Quick, Zero-Risk)** | 1. ~~Refresh `README.md` (11 pages, complexity ceiling 44, link the 4 root architecture docs + terminology crosswalk).~~ **Done.**<br>2. ~~Update `db/migrations/README.md` with verified live production status (`001`–`030`) and `docs/engineering/README.md` to acknowledge `docs/audits/` and the root briefs.~~ **Done.**<br>3. Add `videos/` (and `.agents/`, `.claude/`, `.kilo/`, `skills-lock.json` if intended local-only) to `.gitignore` so `git status` stays clean. | Very Low | `npm run lint`, `npm run test:unit`, `verify_pages_deny.mjs` |
| **P1 (Organization Hygiene)** | 1. Move `tools/verify-headers.mjs` into `tools/verify/` (update `package.json` `test` script).<br>2. Move `tools/review-sda-bri.md` and `tools/supabase-google-setup.md` into `docs/archive/` (or `docs/engineering/`), and delete or archive `tools/sheet0_pdf_extract.txt` and `tools/legacy/` (33 unused Python scripts) + untracked `tools/review/` scratch outputs.<br>3. Add a unit test rejecting relative `./` or `../` ES module imports in `js/` (preventing silent release-hash bugs).<br>4. Fix or retire `tools/verify/verify_pending_migrations.mjs` (update `exhibit_reviews` expectation to `401`). | Low | `npm run lint`, `npm run test:unit`, `npm test` |
| **P2 (High-Value Engineering)** | 1. Add a CI read-only DB schema-drift check using `SUPABASE_DB_URL` (fixes **ARCH-01**).<br>2. Shard `test-browser` into parallel CI jobs and run mock security checks in CI (fixes **ARCH-05**).<br>3. Move the 15-min Supabase keep-alive to a Cloudflare Workers Cron Trigger (fixes **ARCH-06**).<br>4. Group `tools/` root scripts into `tools/release/`, `tools/build/`, `tools/ops/` (updating `ci.yml`, `package.json`, and `verify_wiring.mjs`). | Medium | Full CI (`test` + `test-browser`) + `npm run test:security` |
| **P3 (UI & Codebase Debt)** | 1. Centralize `z-index` tokens in `css/core/site.css` (**UI-02**) and tokenize the 4 reading themes to cut `!important` debt (**UI-01**).<br>2. ~~Split all 5 code monoliths (`shelf.js`, `gallery.js`, `book-reader.js`, `study-app.js`, `desk.js`) (**ARCH-02**).~~ **Done.** Remaining: break the `js/pages/gallery/` circular import cycle (**ARCH-03**).<br>3. Drop Replay from Sentry bundle (`P-06`) and self-host WOFF2 fonts (**UI-06**, **ARCH-07**).<br>4. Confirm & remove unused `public.site_notices` table and `/__rate` proxy if unreferenced externally (**ARCH-08**). | Medium–High | `verify_equivalence.mjs`, `npm test`, `npm run test:browser`, `npm run test:security` |
