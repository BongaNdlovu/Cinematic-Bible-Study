# What Slows Us Down & File Cleanup Audit (Simple English)

> **What this report is:** A plain-English health check of **The Shelf of Daniel** covering three things: (1) we verified all four new engineering guides, (2) we found the biggest friction points in the **UI** and **Architecture**, and (3) we audited **how files and folders are organized** so any engineer can open this project and understand it effortlessly.
>
> **Other Simple-English guides:** [Architecture](ARCHITECTURE.md) · [Security](SECURITY_ARCHITECTURE.md) · [Speed & Performance](PERFORMANCE.md) · [Look & Design (UI)](UI.md)
>
> **Full technical report:** [`docs/audits/2026-11-29-friction-and-organization-audit.md`](../audits/2026-11-29-friction-and-organization-audit.md)

**Date:** 2026-11-29 *(progress updated 2026-11-30)*  
**Status:** Audit complete — **P0, P1, most of P2, and core P3 items are now Done!** (outdated docs refreshed, all 5 giant code files split below 800 lines, `tools/` tidied, edge rate limits hardened, vendor SHA-256 manifest & import guard added, browser CI split into 3 shards + weekly security CI, Cloudflare Worker 15-min keep-alive added, Gallery circular loop broken, and `--z-*` / `--th-*` / `SiteCore.layers` shipped). Remaining optional follow-ups are clearly marked below.

---

## 1. Did Our Four New Docs Pass Verification?

**Yes — 100% passed (re-verified 2026-11-30).** All four root guides (`ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, and `UI.md`) were automatically checked against the real codebase and live database:
- **0 broken links** and **0 broken file paths**.
- **Protected from public visitors:** All four are excluded from Cloudflare Pages deploys AND blocked with a `404 Not Found` wall (`_routes.json` is at 28 rules out of Cloudflare's 100-rule limit).
- **All automated checks green:** `oxlint` (0 errors), `verify_pages_deny.mjs`, `tools/verify/verify-headers.mjs`, `verify_csp_hashes.mjs` (all 8 CSP hashes valid), **310 out of 310 unit tests passed** (39 suites, up from 283), and **28 out of 28 regression checks passed**.

### Outdated Facts We Spotted in Older Docs *(All 5 Now Fixed — 2026-11-29)*
While verifying, we found 5 older repo docs that said outdated things — all 5 (plus `qa-e2e/README.md` and the engineering handbook) have now been updated:
1. `README.md` — **Fixed:** now lists all **11** web pages, links all guides, explains terminology, and shows the real complexity cap (**44**).
2. `docs/engineering/README.md` — **Fixed:** now lists `engineering/`, `audits/`, `simple-english/`, and `archive/`, plus the root guides.
3. `docs/engineering/05-performance.md` and `06-ui.md` — **Fixed:** now show the real **31** "Reduce Motion" stylesheets.
4. `docs/engineering/important-inventory.md` — **Fixed:** now shows **313** `!important` rules in study parts and **590** across the whole site.
5. `db/migrations/README.md` — **Fixed:** now records the verified live production status for all **001–030** migrations.

---

## 2. UI Friction Audit (What Feels Clunky to Users or UI Developers)

1. **✅ Phase 1 Done! Too many `!important` CSS overrides (`313 → 276` in Study parts; `546` comment-free site-wide).**
   - **Done (2026-11-30):** We introduced 14 shared `--th-*` color variables across all 4 reading themes (`charcoal`, `paper`, `white`, `night`) in `20-themes-and-projection.css` (cutting that file from `81` to `44` overrides, guarded by unit tests).
   - **Remaining follow-up:** Retire the remaining 48 theme overrides and remove the two root font-size `!important` rules while checking screenshots.
2. **✅ Done! Centralized pop-up height ladder (`--z-*` tokens).**
   - **Done (2026-11-30):** One central ascending `--z-*` token ladder now lives in `css/core/site.css` and is wired into our overlay stylesheets with exact fallbacks (verified by `tests/unit/ui-architecture.test.mjs`).
3. **🟡 Heavy "wall" before a brand-new visitor can read anything.**
   - Guests see all 11 books locked on the bookshelf, get redirected to `account.html`, and must pass Terms, Consent, Google sign-in, and Onboarding before seeing Sitting 0.
   - **Plain fix:** Add a quick, clear preview or read-only teaser on the Home page (or redirect faster when no saved login exists).
4. **✅ Done! Shared `Escape`-key pop-up stack (`SiteCore.layers`).**
   - **Done (2026-11-30):** `js/core/core.js` now exports a frozen `SiteCore.layers` stack (`push`, `pop`, `top`, `has`, `handleEscape`) so `Escape` closes only the topmost registered pop-up automatically.
5. **🟡 Formal accessibility checks haven't been run yet.**
   - Color contrast across all 4 reading themes, full screen-reader testing, and keyboard-only 3D navigation still need formal audits.
   - **Plain fix:** Add an automated `axe-core` contrast/landmark check to our browser test suite.
6. **🟢 7 external Google Fonts requests on every page.**
   - Slows down page load slightly and triggers privacy disclosures before consent.
   - **Plain fix:** Download and host the WOFF2 font files locally inside the site.

---

## 3. Architecture Friction Audit (What Slows Down Engineers & AI Agents)

1. **✅ Tooling Done! Automatic database drift detector (`verify_db_drift.mjs`).**
   - **Done (2026-11-30):** Added `tools/security/verify_db_drift.mjs` (unit-tested in CI) to inspect live Postgres RLS, policies, triggers, and `search_path` whenever `SUPABASE_DB_URL` is provided.
2. **✅ Done! Giant "monolith" JavaScript files (all 5 code monoliths split!).**
   - All 5 code monoliths were split below 800 lines and removed from `.oxlintrc.json`'s file-size exemptions: `shelf.js` (`2,663 → 662`), `gallery.js` (`2,157 → 762` after `gallery-state.js`), `book-reader.js` (`1,604 → 800`), `study-app.js` (`1,227 → 731`), and `desk.js` (`1,110 → 784`). Only the 2 static data catalogs (`sheets-data.js`, `artifact-registry.js`) remain exempt.
3. **✅ Done! JavaScript import guard + Gallery circular loop eliminated.**
   - **Done (2026-11-30):** (1) Added `tests/unit/import-paths.test.mjs` so CI automatically blocks any broken relative `./` or `../` ES import inside `js/`. (2) Extracted shared Gallery state into `js/pages/gallery/gallery-state.js` (`133` lines) so `js/pages/gallery/` is now a clean one-way graph with **0 circular loops** (enforced by `tests/unit/gallery-dag.test.mjs`).
4. **🟡 Four different names for the same study unit.**
   - The codebase calls one study unit a `sheet`, a `sitting`, a `lesson`, and an `exhibit` depending on where you look. A clear translation table is now at the top of `README.md` and `ARCHITECTURE.md`; new work uses **sitting**.
5. **✅ Done! Faster 3-shard browser tests & automatic weekly security CI.**
   - **Done (2026-11-30):** Split `test-browser` into **3 parallel CI jobs** (`--shard=1/3..3/3` in `ci.yml`) and added `.github/workflows/security-checks.yml` running all 23 penetration tests every Monday at 04:00 UTC (plus on demand).
6. **✅ Done! Cloudflare Worker 15-minute keep-alive timer.**
   - **Done (2026-11-30):** Added a 15-minute Cloudflare Workers Cron Trigger (`*/15 * * * *`) in `workers/exhibit-rate-gate/` so Supabase stays awake even if GitHub pauses scheduled jobs after 60 quiet days. *(Deploy the Worker to activate.)*
7. **🟡 Wasted download bytes (Sentry Replay + unminified JS).**
   - Every page downloads a 285 KB Sentry file containing disabled Replay features, plus unminified JavaScript with comments.
   - **Plain fix:** Swap to a smaller Sentry bundle without Replay, and consider minifying JS at deploy time.
8. **✅ Done! Leftover unused items cleaned up / ready to drop.**
   - **Done (2026-11-30):** Fixed `tools/verify/verify_pending_migrations.mjs` (`401`/`403` on `exhibit_reviews`), authored `db/migrations/031-retention-and-cleanup.sql` (applied 30 November 2026) to drop confirmed-unused `site_notices` (plus 540-day signed-in event retention), and confirmed `/__rate` stays intentionally for active security/smoke probes.

---

## 4. File Organization Audit (Making the Repo Effortless to Understand)

At audit time, opening the project's top folder showed **53 items** and four tidy-up gaps. **Most hygiene items are now resolved:**

1. **Root workspace clutter:** `videos/` is now in `.gitignore` so `git status` stays clean. Local scratch folders (`qa/`, `.pages-deploy/`, `backups/`, `_factcheck/`, `models/originals/`) stay gitignored and excluded from deploys.
2. **Stray header checker fixed:** `tools/verify-headers.mjs` has been moved cleanly into `tools/verify/verify-headers.mjs` (and `package.json` + `verify_wiring.mjs` updated).
3. **Dead scripts & stray docs cleaned up in `tools/`:** Removed 33 dead `tools/legacy/*` Python/HTML scripts and `tools/sheet0_pdf_extract.txt`, and moved `review-sda-bri.md` and `supabase-google-setup.md` into `docs/archive/`.
4. **Docs unified:** `README.md`, all four root briefs, the engineering handbook, and all five plain-English guides now cross-link cleanly with zero broken links.

---

## 5. Step-by-Step Cleanup Plan (Status Updated 2026-11-30)

| Step | What Was Planned & Current Status | Risk |
|---|---|---|
| **P0 — Quick Wins (Zero Risk)** | ~~Refresh `README.md`, `db/migrations/README.md`, and `docs/engineering/README.md` so every doc matches reality and links together; add `videos/` to `.gitignore`.~~ **Done!** | Very Low |
| **P1 — Tidy Up Files & Guards** | ~~Move stray `tools/verify-headers.mjs` into `tools/verify/`; move loose `.md` files out of `tools/` into `docs/archive/`; delete `tools/legacy/` (33 dead scripts) and `tools/sheet0_pdf_extract.txt`; add a unit test blocking relative `./` JS imports (`import-paths.test.mjs`); fix `verify_pending_migrations.mjs`.~~ **Done!** | Low |
| **P2 — Bigger Engineering Wins** | ~~Add DB drift check (`tools/security/verify_db_drift.mjs`); split slow browser tests into 3 parallel CI jobs + add weekly `security-checks.yml`; add Cloudflare Worker 15-min keep-alive cron.~~ **Done!** *(Optional future: group remaining `tools/` root scripts into `release/`, `build/`, `ops/`.)* | Medium |
| **P3 — Deep UI & Code Cleanup** | ~~Centralize `--z-*` ladder, add `SiteCore.layers`, and tokenize the 4 reading themes onto `--th-*` (`313 → 276` in Study parts); split all 5 JS code monoliths and break the Gallery circular loop (`gallery-state.js`); author `031-retention-and-cleanup.sql` to drop unused `site_notices` & keep `/__rate` for probes.~~ **Done!** *(Remaining open: root `font-size !important` cleanup, drop unused Sentry Replay, self-host Google Fonts; `031` applied and Worker deployed on 30 November 2026.)* | Medium–High |
