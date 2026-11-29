# What Slows Us Down & File Cleanup Audit (Simple English)

> **What this report is:** A plain-English health check of **The Shelf of Daniel** covering three things: (1) we verified all four new engineering guides, (2) we found the biggest friction points in the **UI** and **Architecture**, and (3) we audited **how files and folders are organized** so any engineer can open this project and understand it effortlessly.
>
> **Other Simple-English guides:** [Architecture](ARCHITECTURE.md) · [Security](SECURITY_ARCHITECTURE.md) · [Speed & Performance](PERFORMANCE.md) · [Look & Design (UI)](UI.md)
>
> **Full technical report:** [`docs/audits/2026-11-29-friction-and-organization-audit.md`](../audits/2026-11-29-friction-and-organization-audit.md)

**Date:** 2026-11-29  
**Status:** Audit complete — **all outdated docs have now been refreshed** and **all 5 giant code files have been split below 800 lines** on `docs/architecture-guide` (marked below). Other directory moves still wait for your go-ahead.

---

## 1. Did Our Four New Docs Pass Verification?

**Yes — 100% passed.** All four root guides (`ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, and `UI.md`) were automatically checked against the real codebase and live database:
- **0 broken links** and **0 broken file paths**.
- **Protected from public visitors:** All four are excluded from Cloudflare Pages deploys AND blocked with a `404 Not Found` wall (`_routes.json` is at 28 rules out of Cloudflare's 100-rule limit).
- **All automated checks green:** `oxlint` (0 errors), `verify_pages_deny.mjs`, `verify-headers.mjs`, `verify_csp_hashes.mjs` (all 8 CSP hashes valid), and **283 out of 283 unit tests passed**.

### Outdated Facts We Spotted in Older Docs *(All 5 Now Fixed — 2026-11-29)*
While verifying, we found 5 older repo docs that said outdated things — all 5 (plus `qa-e2e/README.md` and the engineering handbook) have now been updated:
1. `README.md` — **Fixed:** now lists all **11** web pages, links all guides, explains terminology, and shows the real complexity cap (**44**).
2. `docs/engineering/README.md` — **Fixed:** now lists `engineering/`, `audits/`, `simple-english/`, and `archive/`, plus the root guides.
3. `docs/engineering/05-performance.md` and `06-ui.md` — **Fixed:** now show the real **31** "Reduce Motion" stylesheets.
4. `docs/engineering/important-inventory.md` — **Fixed:** now shows **313** `!important` rules in study parts and **590** across the whole site.
5. `db/migrations/README.md` — **Fixed:** now records the verified live production status for all **001–030** migrations.

---

## 2. UI Friction Audit (What Feels Clunky to Users or UI Developers)

1. **🔴 Too many `!important` CSS overrides (590 across 44 files).**
   - Because two base rules set font sizes with `!important` and the 4 reading themes override styles by brute force, changing a small style often breaks another theme or the book reader.
   - **Plain fix:** Move the 4 reading themes to clean CSS variables (`--bg`, `--ink`, `--accent`, etc.) and remove the two root `!important` rules while checking screenshots.
2. **🔴 Three different pop-up height scales (`z-index`).**
   - Study pop-ups sit around `72–260`, Map panels sit at `2200–3000` (forcing the Message Desk to duplicate its CSS just for the Map page), quizzes sit at `4000`, Terms at `5010`, and curtains at `2.1 billion`. Adding a new pop-up means hunting through 15+ files so it doesn't hide behind another panel.
   - **Plain fix:** Put one shared height ladder in `css/core/site.css` above Leaflet's `1000` layer so every page uses the same scale.
3. **🟡 Heavy "wall" before a brand-new visitor can read anything.**
   - Guests see all 11 books locked on the bookshelf, get redirected to `account.html`, and must pass Terms, Consent, Google sign-in, and Onboarding before seeing Sitting 0.
   - **Plain fix:** Add a quick, clear preview or read-only teaser on the Home page (or redirect faster when no saved login exists).
4. **🟡 Manual `Escape`-key juggling across 7+ Study pop-ups.**
   - Each pop-up manually checks whether other sibling pop-ups are open before closing on `Escape`.
   - **Plain fix:** Add one tiny shared "stack of open pop-ups" helper in `js/core/core.js` so `Escape` automatically closes only the top one.
5. **🟡 Formal accessibility checks haven't been run yet.**
   - Color contrast across all 4 reading themes, full screen-reader testing, and keyboard-only 3D navigation still need formal audits.
   - **Plain fix:** Add an automated `axe-core` contrast/landmark check to our browser test suite.
6. **🟢 7 external Google Fonts requests on every page.**
   - Slows down page load slightly and triggers privacy disclosures before consent.
   - **Plain fix:** Download and host the WOFF2 font files locally inside the site.

---

## 3. Architecture Friction Audit (What Slows Down Engineers & AI Agents)

1. **🔴 Running database updates by hand causes silent mismatches.**
   - Because SQL files in `db/migrations/` are pasted into Supabase manually, older production fixes silently drifted out of sync until we caught and repaired them on 2026-11-29. We *already* have `SUPABASE_DB_URL` stored in GitHub Secrets.
   - **Plain fix:** Add an automatic GitHub check that compares the repo's SQL migrations against the live database so drift is caught immediately.
2. **✅ Giant "monolith" JavaScript files (all 5 code monoliths now split!).**
   - At audit time, 7 files bypassed our 800-line limit. Two (`sheets-data.js` and `artifact-registry.js`) are pure static data catalogs, and the other **5 were real code monoliths** — all 5 have now been split into clean, focused helper files and removed from `.oxlintrc.json`'s file-size exemptions: `shelf.js` (`2,663 → 662` lines), `gallery.js` (`2,157 → 796`), `book-reader.js` (`1,604 → 800`), `study-app.js` (`1,227 → 731`), and `desk.js` (`1,110 → 784`). Every new helper file also stays under the 100-line function limit.
3. **🔴 Tricky JavaScript module traps.**
   - The project mixes classic global scripts (`window.SiteCore`) with modern ES modules, requires leading-slash `'/js/...'` imports (relative `'./...'` imports silently break deploy fingerprinting!), and has an 11-file circular import loop in `js/pages/gallery/`.
   - **Plain fix:** Add a fast unit test that rejects relative `./` or `../` imports in `js/`, and extract shared Gallery state into one `gallery-state.js` file to break the circular loop.
4. **🟡 Four different names for the same study unit.**
   - The codebase calls one study unit a `sheet`, a `sitting`, a `lesson`, and an `exhibit` depending on where you look, which confuses new engineers.
   - **Plain fix:** Keep existing saved database/URL keys untouched so nothing breaks, put a clear translation table right in `README.md`, and use "sitting" in all new work.
5. **🟡 Slow browser tests (~42 min) and manual-only security tests.**
   - GitHub's browser tests take ~42 minutes per run, while our 23 penetration tests (`npm run test:security`) never run in CI.
   - **Plain fix:** Split browser tests into 2–3 parallel jobs (cutting time to ~15 min) and run the offline security checks in CI automatically.
6. **🟡 GitHub turns off scheduled jobs after 60 quiet days.**
   - If nobody commits code for 60 days, our 15-minute health ping stops, which could let Supabase's free database go to sleep after 7 days.
   - **Plain fix:** Move the 15-minute keep-alive ping to a Cloudflare Workers Cron Trigger, which never pauses for git inactivity.
7. **🟡 Wasted download bytes (Sentry Replay + unminified JS).**
   - Every page downloads a 285 KB Sentry file containing disabled Replay features, plus unminified JavaScript with comments.
   - **Plain fix:** Swap to a smaller Sentry bundle without Replay, and consider minifying JS at deploy time.
8. **🟢 Leftover unused items creating noise.**
   - Unused `site_notices` table in Supabase, unused `/__rate` endpoint in `_middleware.js`, and broken `verify_pending_migrations.mjs` script.
   - **Plain fix:** Confirm nothing external uses them, then clean them up.

---

## 4. File Organization Audit (Making the Repo Effortless to Understand)

Right now, opening the project's top folder shows **53 items** and uses **~3.2 GB** on disk. While the core app folders (`js/`, `css/`, `assets/`, `models/`, `functions/`, `db/migrations/`) are nicely structured, four things make the folder tree look messy to a newcomer:

1. **Clutter at the root folder (~1.1 GB of local scratch + 1.7 GB of raw 3D originals):**
   - Scratch and local folders (`qa/` 616 MB, `.pages-deploy/` 264 MB, untracked `videos/` 215 MB, `backups/` 28.9 MB, `_factcheck/` 12.9 MB) and **4 different AI editor folders** (`.agents/`, `.claude/`, `.cursor/`, `.kilo/`) sit right next to production HTML pages. Also, because `videos/` isn't in `.gitignore`, `git status` always looks dirty.
2. **Tests are scattered across 5 separate places:**
   - `tests/unit/`, `tools/verify/`, one stray `tools/verify-headers.mjs` sitting alone at the top of `tools/`, `tools/security/`, and `qa-e2e/`.
3. **`tools/` has become a 536-file catch-all drawer:**
   - It mixes critical deploy scripts with 82 verify scripts, 33 dead old Python scripts (`tools/legacy/`), **349 editorial review files** (`tools/review/`, 281 untracked), and loose `.md`/`.txt` notes (`tools/review-sda-bri.md`, `tools/supabase-google-setup.md`, `tools/sheet0_pdf_extract.txt`).
4. **Docs are fragmented:**
   - `README.md` is stale and doesn't point to the new root architecture guides, and two setup/review markdown files live inside `tools/` instead of `docs/`.

---

## 5. Step-by-Step Cleanup Plan (Wait for Your Go-Ahead)

| Step | What We Would Do | Risk |
|---|---|---|
| **P0 — Quick Wins (Zero Risk)** | ~~Refresh `README.md`, `db/migrations/README.md`, and `docs/engineering/README.md` so every doc matches reality and links together~~ **(Done!)**; remaining: add `videos/` (and local AI scratch folders if desired) to `.gitignore` so `git status` is spotless. | Very Low |
| **P1 — Tidy Up Files & Guards** | Move stray `tools/verify-headers.mjs` into `tools/verify/`; move loose `.md` files out of `tools/` into `docs/`; archive or remove `tools/legacy/` (33 old Python scripts) and scratch files; add a unit test blocking broken relative `./` JS imports; fix `verify_pending_migrations.mjs`. | Low |
| **P2 — Bigger Engineering Wins** | Add an automatic DB schema-drift check in GitHub Actions; split slow browser tests into parallel jobs + run offline security tests in CI; move the 15-min Supabase keep-alive to a Cloudflare Cron Trigger; group `tools/` cleanly into `release/`, `build/`, `verify/`, and `ops/`. | Medium |
| **P3 — Deep UI & Code Cleanup** | Build one shared `z-index` ladder and tokenize the 4 reading themes to burn down `!important` debt; ~~split the 5 biggest JS code monoliths~~ **(Done!)** and break the Gallery circular loop; drop unused Sentry Replay & self-host Google Fonts; confirm & remove unused `site_notices` and `/__rate`. | Medium–High |
