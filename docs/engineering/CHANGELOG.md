# Changelog

Newest first. Every change to the site adds an entry here, in the same change. Each entry says what changed, why, and which handbook chapters were updated. See [Keeping this handbook current](README.md#keeping-this-handbook-current).

Entry template:

```
## YYYY-MM-DD — short title
**Why:** one or two sentences.
**What changed:** bullet list, with file paths.
**Handbook updated:** chapter numbers.
**Status:** committed / deployed / not yet deployed.
```

---

## 2026-12-02 — Reading pace, calendar reminder and welcome-back card

**Why:** you asked for a way to help readers come back: a pace picker after first sign-in, a weekly calendar reminder with no email or push, and a "Welcome back, Sitting N is open" card. The pace never locks a sitting.

**What changed:**

- New `js/features/pace.js` (`window.ReadingPace`): three paces (one sitting a week, two a week, own pace) and a reading evening. The pace is saved as `pace: { id, day }` inside `baJourney`, so it syncs with the rest of the journey through `js/features/progress-sync.js` and needs no new storage key. It builds a weekly `.ics` file (19:00 local time, 45 minutes, a reminder 15 minutes before) and a Google Calendar link. It does not read or change access rules.
- New `js/pages/index/welcome.js` and a hidden card in `index.html`: for signed-in readers it says which sitting is open (from `BAJourney.resumeSheet()`), links to it, and holds the pace picker. On screens under 700 px the picker starts closed.
- `js/pages/account/account.js`: a Reading pace card after the progress card. `js/pages/account/main.js` and `js/pages/index/main.js` load `pace.js`; `index.html` and `account.html` load `css/features/pace.css`.
- `tests/unit/audit-fixes-2026-11-29-add.test.mjs`: the Terms comparison finds the terms block by its `acct-terms-scroll` marker instead of fixed line numbers, because one more line in the `account.html` head moved them.
- New `tests/unit/reading-pace.test.mjs` (6 tests). Unit tests: 322 pass before, 328 pass after (gated plan, `fix-plan/gate.js post`, 37/37). `npm test`: 29 steps, all pass.

**Handbook updated:** 02, 03, 06; test counts in 01, 03 and 07.

**Status:** committed on `feature/reading-pace` (stacked on `feature/sitting-previews`); not yet deployed.

---

## 2026-12-02 — Public sitting previews, sitemap and robots.txt

**Why:** a guest saw eleven locked volumes that led only to the sign-in page, the study's Share button sent the home page, and the site had no sitemap or robots file. You asked for a public preview of each sitting while the study stays sign-in only.

**What changed:**

- New public pages built from the sitting data by `tools/build_sitting_previews.mjs`: the hub `sittings/index.html` and one page per sitting, `sittings/<slug>.html` (slugs in `js/content/sitting-pages.js`). Each shows the title, subtitle, Scripture line, class question, what-to-expect line, roadmap image, a short opening audio clip and a "Sign in to begin" link to that sitting. No lesson text, quiz question or answer option is published.
- The builder also writes `sitemap.xml` (home, hub, previews, reviews, privacy, terms) and `robots.txt` (keeps crawlers out of study, map, gallery, account and insights).
- New assets: `assets/sittings/audio/sitting-NN-preview.mp3` (11 clips cut from the read-along by `tools/cut_preview_audio.mjs`, 64 kb/s mono) and `assets/sittings/share/sitting-NN.jpg` (11 share images, 1200 × 630, drawn by `tools/build_share_images.mjs`).
- Page code: `js/pages/sitting/main.js`, `js/pages/sitting/preview.js` (a signed-in member's link becomes "Open the study"), `css/pages/sitting/preview.css`.
- `js/pages/index/shelf.js`: a guest's locked volume now links to its preview. `js/pages/index/main.js` and `js/pages/study/main.js` load `sitting-pages.js`.
- `js/pages/study/lesson-connect.js`: Share sends the sitting's preview page and keeps the referral code from `Insights.inviteUrl`.
- `index.html`: a Sittings tab. `package.json`: `npm test` runs `node tools/build_sitting_previews.mjs --check`.
- Tests: new `tests/unit/sitting-previews.test.mjs` (12 tests); `tests/unit/audit-fixes-2026-11-29-gms.test.mjs` loads the real `SittingPages` and expects the preview for a guest; `tools/verify/verify_csp_policy.mjs` also loads `/sittings/index.html` and `/sittings/daniel-2.html`.
- Unit tests: 310 pass before, 322 pass after (gated plan, `fix-plan/gate.js post`). `npm test` now has 29 steps (was 28) and all pass. The handbook counts in 01, 03 and 07 are updated.

**Handbook updated:** 01, 02, 03, 04, 05, 06, 07.

**Status:** committed on `feature/sitting-previews`; not yet deployed.

---

## 2026-11-30 — Manual redeploy of the Worker and the Pages site

**Why:** owner asked for both Wrangler projects to be deployed from a local, browser-authenticated Wrangler session.

**What changed:** no code. From commit `7c3e224`:

- `workers/exhibit-rate-gate/`: `npx wrangler deploy` (wrangler 4.169.1) → version `685ee7e2-1fb7-47e0-abfd-6522623e4cd1`, cron `*/15 * * * *`.
- Root `wrangler.toml` (Pages project `cinematic-bible-study-daniel`): `npm run deploy:pages` (`tools/deploy-cloudflare-pages.ps1`) → `https://231111bf.cinematic-bible-study-daniel.pages.dev`, 24 new files uploaded, 583 already present.
- `node tools/smoke.mjs` against `https://cinematic-bible-study-daniel.pages.dev`: 22/22 passed.
- The deploy script's build step rewrote `js/content/shelf-data.js` with LF line endings only (no content diff); the working-copy change was discarded.

**Handbook updated:** none (no behaviour change).

**Status:** deployed.

---

## 2026-11-30 — Make CP-07's Chrome start-up retry and report why it failed

**Why:** CI run `46390341135` (commit `9662329`, docs and workflow only) failed shard 1/3 because `verify_cp07.mjs` reported "Chrome did not open its debugging port 46453 within 30000 ms: fetch failed". The same check passed in run `46390148111` on the same image (Ubuntu 26.04.1), so the failure is intermittent. Chrome's error output was not captured, so the root cause is not known.

**What changed:**

- `tools/verify/verify_cp07.mjs`: new `spawnChrome()` and `launchChrome()`. Chrome now starts with `--no-sandbox` and `about:blank` like the other checks, with its profile in `os.tmpdir()` (it used `process.env.TEMP || '.'`, which is the repo folder on Linux). If the port does not open within 30 s, the attempt is killed and retried once on a new free port. Each failed attempt prints Chrome's exit code and the tail of its error output.

**Checked:** `node tools/verify/verify_cp07.mjs` passed all checks locally (Windows). **Not checked:** the retry path itself (no failure was reproduced), and whether the next CI run passes.

**Handbook updated:** 07.

**Status:** committed and pushed.

---

## 2026-11-30 — Confirm 031 drop live, table count to 19, psql on the security runner

**Why:** close the "not checked" items from the previous entry.

**What changed:**

- **031 live check:** a read-only REST probe of `public.site_notices` with the publishable key returned `404` `PGRST205` ("Could not find the table"), so the drop in `db/migrations/031-retention-and-cleanup.sql` is live. `031` creates no tables, so the `public` table count is now 19 (20 verified on 2026-11-29, minus `site_notices`). Updated in `ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `README.md`, `docs/engineering/01-overview.md`, `docs/engineering/04-security.md` and both plain-English guides. The 2026-11-29 ledger line ("20/20") in `db/migrations/README.md` stays as a dated record, with a note.
- **Notes on 031:** "owner-reported" notes now say the `site_notices` drop is confirmed live and the 540-day retention change is not checked.
- **psql on the runner:** `.github/workflows/security-checks.yml` installs `postgresql-client` when `psql` is missing and prints `psql --version`; asserted in `tests/unit/worker-keepalive.test.mjs`.

**Not checked:** a direct live count of `public` tables (the REST schema listing needs a secret key, and no `SUPABASE_DB_URL` is available locally); the 540-day retention change in `exhibit_prune_anon()`.

**Handbook updated:** 01, 04, 07, README.

**Status:** committed and pushed.

---

## 2026-11-30 — Worker deployed, weekly DB drift check wired, migration 031 marked applied

**Why:** activate the rate-gate changes and keep-alive cron in production, run the read-only drift check on a schedule (audit `ARCH-01` follow-up), and record that `031` has been run.

**What changed:**

- **Worker deploy:** ran `npx wrangler deploy` in `workers/exhibit-rate-gate/` (wrangler 4.169.1). Version `47d71914-fa64-4309-b2ea-bd6f87e62e1a` is live with the `human_pass: [15, 60000]` bucket and the `*/15 * * * *` keep-alive cron trigger.
- **Drift check in CI:** added a "Live database RLS drift check" step to `.github/workflows/security-checks.yml` that runs `node tools/security/verify_db_drift.mjs` with `SUPABASE_DB_URL` from repository secrets. `tests/unit/worker-keepalive.test.mjs` now asserts the step is wired.
- **Migration `031`:** marked applied (2026-11-30) in `db/migrations/README.md`, `ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `README.md`, both audit reports (`docs/audits/2026-11-29-friction-and-organization-audit.md`, `docs/simple-english/2026-11-29-friction-and-organization-audit.md`) and the plain-English guides (`docs/simple-english/ARCHITECTURE.md`, `docs/simple-english/SECURITY_ARCHITECTURE.md`).

**Not checked:** the `031` apply was reported by the owner; it was not re-verified against the live database in this session. Table counts ("20 `public` tables") were left as verified on 2026-11-29 and have not been re-counted after `031` drops `site_notices`. `gh secret list` showed no `SUPABASE_DB_URL` repository secret on 2026-11-30, so the new step skips cleanly (exit 0) until that secret is added. Whether `psql` is on the `ubuntu-latest` runner was not checked.

**Handbook updated:** 01, 03, 04, 07, README.

**Status:** Worker deployed; docs and workflow committed.

---

## 2026-11-30 — Hardening pass: org hygiene, edge rate-gate, CI/security automation, gallery DAG, and UI token architecture

**Why:** resolve high-priority audit items (`UI-01`, `UI-02`, `UI-04`, `ARCH-01`, `ARCH-03`, `ARCH-05`, `ARCH-06`, `ARCH-08`, and `P1` hygiene) so edge endpoints, vendor integrity, CI latency, module dependencies, and CSS/modal layering are mechanically guarded.

**What changed:**

- **Organization hygiene & pending retention migration (`9586bfb`):** moved `tools/verify-headers.mjs` → `tools/verify/verify-headers.mjs` (updated `package.json` and `tools/verify/verify_wiring.mjs`), moved `tools/review-sda-bri.md` and `tools/supabase-google-setup.md` → `docs/archive/`, removed 33 dead `tools/legacy/*` Python/HTML scripts and `tools/sheet0_pdf_extract.txt`, fixed `tools/verify/verify_pending_migrations.mjs` to expect `401`/`403` on anonymous `exhibit_reviews` reads, and added pending `db/migrations/031-retention-and-cleanup.sql` (540-day signed-in `exhibit_events` retention + drop unused `public.site_notices`).
- **Edge rate-gate & middleware hardening (`105e73a`):** added dedicated `human_pass: [15, 60000]` bucket in `workers/exhibit-rate-gate/src/rate-gate.js`; added pre-DO/Turnstile `Origin` (`403`) and `Content-Type: application/json` (`415`) guards on `/__human-pass`, plus CSP/JSON `Content-Type` (`415`) and a 10 s per-isolate DB write throttle (`CSP_REPORT_GAP_MS = 10000`, isolated from `cap` alerts) on `/csp-report` in `functions/_middleware.js`; covered by `tests/unit/edge-hardening.test.mjs`.
- **CI sharding, security workflow, vendor manifest, import guard & worker keep-alive (`48de991`, `4b7d584`):** 3-way sharded `test-browser` in `.github/workflows/ci.yml` (`tools/verify/run_browser_checks.mjs --shard=N/3`), added weekly SHA-pinned `.github/workflows/security-checks.yml`, added 21-file canonical LF SHA-256 `vendor/MANIFEST.json` + cross-platform `tests/unit/vendor-manifest.test.mjs`, added AST root-path import guard `tests/unit/import-paths.test.mjs`, added 15-min Supabase keep-alive `scheduled()` + `crons = ["*/15 * * * *"]` in `workers/exhibit-rate-gate/`, and added read-only `tools/security/verify_db_drift.mjs` (+ `tests/unit/worker-keepalive.test.mjs`).
- **Gallery strict DAG (`e809876`):** extracted shared state into leaf `js/pages/gallery/gallery-state.js` (`133` lines), bringing `js/pages/gallery/gallery.js` to `762` lines and breaking all circular ES module imports in `js/pages/gallery/` (0 cycles, enforced by `tests/unit/gallery-dag.test.mjs`).
- **UI token ladder, semantic reading themes & `SiteCore.layers` (`960e7d6`):** added centralized ascending `:root --z-*` tokens in `css/core/site.css` wired across overlay stylesheets with exact fallbacks, tokenized all 4 reading themes onto 14 `--th-*` custom properties in `css/pages/study/parts/20-themes-and-projection.css` (dropping `node tools/count_important.mjs` from `313` → `276` and site-wide comment-free `!important` to `546`), and exposed frozen LIFO Escape stack `SiteCore.layers` in `js/core/core.js` (+ `tests/unit/ui-architecture.test.mjs`).
- **Documentation sync:** updated root briefs (`ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, `UI.md`, `README.md`), engineering handbook (`01`, `03`–`07`, `README.md`, `important-inventory.md`, `CHANGELOG.md`), audit reports (`docs/audits/2026-11-29-friction-and-organization-audit.md`), and all five plain-English guides (`docs/simple-english/*.md`).

**Handbook updated:** 01, 03, 04, 05, 06, 07, README, important-inventory.

**Status:** committed on local `master` (`031-retention-and-cleanup.sql` pending SQL Editor apply; worker keep-alive pending Worker deploy).

---

## 2026-11-29 — Documentation overhaul, plain-English briefs, and 5 JS monolith splits

**Why:** root and handbook docs had drifted behind the 11-page layout, live Supabase migrations (`001`–`030`), and post-audit security/performance changes; five code files still bypassed `.oxlintrc.json`'s `max-lines: 800` ceiling.

**What changed:**

- **Architecture & reference docs:** added four root engineering briefs (`ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, `UI.md`), the friction/organization audit (`docs/audits/2026-11-29-friction-and-organization-audit.md`), and five plain-English counterparts under `docs/simple-english/`. Wired deploy exclusions and edge 404 guards in `tools/deploy-cloudflare-pages.ps1`, `_routes.json`, `functions/_middleware.js`, and `tools/verify/verify_pages_deny.mjs`.
- **Existing docs synchronized:** rewrote `README.md` (11 pages, doc map, terminology crosswalk, current lint ceilings) and refreshed `qa-e2e/README.md`, `db/migrations/README.md` (live production ledger `001`–`030`), `docs/engineering/README.md`, `important-inventory.md` (`313` in `parts/`, `590` site-wide), `01`–`07`, and `architecture-baseline.md`.
- **Retired all 5 code monolith overrides in `.oxlintrc.json` (`max-lines: 800`):**
  - `js/features/desk.js` (`1,110 → 784` lines): moved DOM shell/card builders, thread/inbox painters, confirmation helpers, and receipt storage into `js/features/desk-rows.js` (`73 → 427` lines).
  - `js/pages/study/study-app.js` (`1,227 → 731` lines): extracted `js/pages/study/sheet-diagrams.js` (`176` lines) and `js/pages/study/study-controls.js` (`281` lines); pointed `js/pages/study/diagrams/fullscreen.js` at `sheet-diagrams.js` to drop its back-import to `study-app.js`.
  - `js/pages/study/book-reader.js` (`1,604 → 800` lines): extracted `js/pages/study/book-reader-dom.js` (`335` lines) and `js/pages/study/book-reader-chrome.js` (`312` lines); imported in `js/pages/study/main.js` and loaded before `book-reader.js` in `tests/unit/audit-fixes-2026-11-29-study.test.mjs`.
  - `js/pages/gallery/gallery.js` (`2,157 → 796` lines): extracted four acyclic leaf modules: `gallery-audio.js` (`64`), `gallery-stage.js` (`364`), `gallery-camera.js` (`200`), and `gallery-ui.js` (`373`).
  - `js/pages/index/shelf.js` (`2,663 → 662` lines): extracted `shelf-data-defaults.js` (`96`), `shelf-textures.js` (`618`), `shelf-room.js` (`412`), and `shelf-motion.js` (`308`).
- Only the two static data catalogs (`js/content/sheets-data.js`, `js/pages/gallery/artifact-registry.js`) remain in `.oxlintrc.json`'s `max-lines` override. All 12 new split modules pass both `max-lines: 800` and `max-lines-per-function: 100` with zero overrides.

**Handbook updated:** 01, 02, 03, 04, 05, 06, 07, README, important-inventory, architecture-baseline.

**Status:** merged to `master`; CI deploys after `test` and `test-browser`.

---

## 2026-11-29 — `verify_book_reader` M2.7 waits for the anchor instead of a fixed pause

**Why:** the browser job failed on PRs #59, #60 and #63 with 1 of 2,056 checks: `[s1/desktop] M2.7 resize keeps the anchor block visible` (twice) and `[s1/mobile] M2.7 resize back restores the mode and the anchor` (once). Each re-run passed. #59 and #60 change no reader code. The 22 November entry below is likely the same failure; its check was not named then.

**What changed:**

- `tools/verify/verify_book_reader.mjs`: new `waitVisibleIdx()`. After a resize, both M2.7 checks wait up to 3 s for the anchor block to be in view, instead of measuring once. A failure now prints the reader's mode, step, `scrollLeft`, view width and the blocks in view.
- No change to `js/pages/study/book-reader.js`: no reader bug was found.

**Checked here:**

| Check | Result |
|---|---|
| Sitting 1, local, 13 runs (3 with the CPU slowed 6×, 5 on desktop with the font files held back for 1 ms to 9.9 s) | 0 failures, anchor block 9 every time |
| Sittings 0–1 on GitHub, 6 parallel jobs (throwaway branch `diag/book-reader-m27`, now deleted) | 24 of 24 M2.7 checks passed (372 of 372 checks per job), anchor block 9 every time |
| Full `verify_book_reader.mjs` with the change | 2,056 of 2,056; across the 44 M2.7 checks the anchor was in view after 3 to 292 ms |
| Reader made to jump to step 0 on resize | all 4 M2.7 checks fail, showing `step=0` |

**Not known:** the cause on GitHub's runner. If it fails again, the new detail line shows where the reader was.

**Handbook updated:** 07.

**Status:** not yet deployed (test-only change).

---

## 2026-11-29 — Fixes for the 46-item audit

**Why:** an audit listed 46 bugs, P0 to P3. `docs/audits/2026-11-29-audit-verification.md` confirmed every one in the code, and reproduced 1, 4, 12, 14, 18, 29, 31 and 40 with scripts or in the browser. The worst, item 1, let anyone read all 55 answers from the sitting files.

**What changed:**

| Commit | Area and files | Audit items (matched by the files each commit changes) |
|---|---|---|
| `fe04a9e` | Tools: `tools/merge-release-css.mjs`, `tools/deploy-cloudflare-pages.ps1`, `tools/rollback-deploy.mjs`, `tools/smoke.mjs`, `tools/security/run_penetration_audit.mjs` | 18, 19, 46 |
| `99b15ee` | Account, insights, desk, reviews, onboarding: `js/pages/account/`, `js/pages/dashboard/`, `js/features/desk.js`, `js/features/reviews.js`, `js/features/onboard.js`, `account.html`, `reviews.html` | 2, 22–27, 46 |
| `4794212` | Study diagrams: `js/pages/study/mindmap*.js`, `diagrams/fullscreen.js`, `story.js`, `horizon.js`, `card-min.js`, `css/pages/study/parts/23-term-page.css` | 7, 9–11, 38, 39, 44 |
| `50aac1d` | Gallery, map, globe, shelf: `js/pages/gallery/`, `js/pages/map/`, `js/pages/index/shelf.js`, `gallery.html`, `css/pages/gallery/gallery.css` | 12–17, 40, 41, 45 |
| `1e30337` | Study core: `js/pages/study/study-app.js`, `quiz.js`, `book-reader.js`, `workbench*.js`, `competency.js`, `certificate.js`, `audio-orb.js`, `sitting-map.js`, `js/content/sheets-data.js` and `js/content/sheets/*` | 1, 6–8, 13, 28–37, 39, 44 |
| `0c247cb` | Core, sync, edge, database: `js/features/progress-sync.js`, `study-sync.js`, `analytics.js`, `js/core/`, `functions/_middleware.js`, `db/migrations/029-audit-fixes-2026-11.sql`, `030-drop-edge-rate-limit-bypass.sql`, `001`, `002`, `011`, `js/features/ui-sound.js` | 1, 3, 4, 5, 20, 21, 42, 43, 46 |
| this entry | `tests/unit/audit-fixes-2026-11-29-core.test.mjs`: the 029 check no longer reads notes from `js/content/sheets-data.js`, which no longer has them. It now checks that the source ships no key field and that each 029 row has one blank note at the right option and a misconception note everywhere else. Handbook and `db/migrations/README.md` updated. | 1 |

- Migration 029 also merges each table's own-row and moderator policies into one policy per action and wraps `auth.uid()` in `(select auth.uid())`. The merged policies allow the same rows as before (an OR of the same two conditions). Not checked: the policy names on the live database.

**Checked here:**

| Check | Result |
|---|---|
| `npm test` | exit 0 |
| `npm run test:unit` | 283 of 283 |
| `npx oxlint` | exit 0 |
| Script over `js/content/sheets/*` and 029 | 0 of 55 shipped quizzes carry `correct`, `diagnostics` or `explanation`. All 55 rows in 029 match the notes, explanations and options of `2b03784` and the keys in 010. |
| `absoluteUrls()` over the 7 affected stylesheets | 0 corrupted `url(%23…)` |
| Browser, local server, QA mock session | Item 12: hidden link computes `display: none`. Item 29: font size 0 survives a reload. Item 31: recap shows `•`. Item 40: a sideways swipe leaves zoom at ratio 1.000. Item 44: dashed links have no `pathLength`. Item 9: full-screen stage centred, offset 0.00 px where it was 2955.5 px. Item 14: the notes button is on; the note cards were not seen, because the hidden pane pauses drawing. |
| `npm run test:browser` | see the PR description |

**Handbook updated:** 02, 03, 04, 05, 06, 07.

**Status:** committed, not yet deployed. Run 029 in Supabase before deploying, and 030 after.

---

## 2026-11-22 — Browser-check runner prints every failing line

**Why:** the `master` run for PR #56 (run `45059507042`, a docs-only change) failed because `verify_book_reader.mjs` failed 1 of 2,056 checks. `run_browser_checks.mjs` printed only the script's last 30 lines, which were all `PASS`, so the failing check could not be identified. CI kept no artifacts. The script passed 3 of 3 times locally (2,056 of 2,056 each) and in both PR #56 runs, so it was not reproduced.

**What changed:**

- `tools/verify/run_browser_checks.mjs`: new `summarizeOutput()`. For a failing script, the runner also prints up to 40 `FAIL` lines from before the last 30 lines.
- `tests/unit/browser-check-output.test.mjs`: 4 new tests for `summarizeOutput()`.
- No change to `verify_book_reader.mjs`: the failing check is not known, so it was not changed.

**Checked here:** `npm run test:unit` 218 of 218; `node tools/verify/verify_wiring.mjs` exit 0; `node tools/verify/verify_book_reader.mjs` 3 of 3 runs, 2,056 of 2,056 checks each.

**Handbook updated:** 07.

**Status:** not yet deployed.

---

## 2026-11-22 — Study-page checks in `verify_audit_group1.mjs` stop waiting for outside fonts

**Why:** the first `master` run after PR #53 (run `44961050648`) failed 36 of 37 browser checks, so nothing deployed. `verify_audit_group1.mjs` timed out after 60 s at line 98, waiting for the `load` event of `study.html?sheet=10&preview=full`. The script passed 3 of 3 runs locally. Locally, the page's `load` came 1.8 to 6.4 s after navigation in 7 probes, and it waits for 7 requests to Google Fonts. A stalled outside request on the runner is the likely cause. Not checked: which request was open in CI, because the log does not record it.

**What changed:**

- `tools/verify/verify_audit_group1.mjs`: the two `study.html` navigations (lines 33 and 98) wait for `domcontentloaded` instead of `load`. Each is already followed by a wait for `#sheet-article` to show the expected sheet, so the checks still prove the page works. The two `gallery.html` navigations keep `load`, because their fixed sleeps time a watchdog that starts from the page load.

**Checked here:** `node tools/verify/verify_audit_group1.mjs` passed every check in 2 of 2 runs after the change.

**Handbook updated:** 07.

**Status:** deployed on 22 November 2026. PR #55 merged to `master` as `7384ae8`; run `45000654344` passed `test`, `test-browser`, deploy and smoke by 08:38 UTC, and alert issue #54 closed.

---

## 2026-11-21 — Book reader fixes, un-quarantined book-reader suite, and shelf mid-upload cover tint

**Why:** resolving the post-19-November audit leftovers uncovered four genuine book-reader bugs alongside stale waits/assertions in the quarantined `verify_book_reader.mjs` suite, plus a ~10-frame race window in `shelf.js` if `syncAccess()` fires while a volume's high-res textures are uploading.

**What changed:**

- **Book reader layout & anchor preservation (`js/pages/study/book-reader.js`)** — gated `s.article`'s `ResizeObserver` to width changes only (keeping `s.articleWidth` current without re-paginating mid-turn during 300 ms `.br-view` height transitions); added `blockSpan()` and `blockOfIdx()` so `repaginate()` tracks each block's start-to-end step span and preserves the reader's step offset inside multi-page cards; added transient sticky resize pin `s.pin` (cleared on explicit navigation in `goTo()`) so chained layout passes and viewport round-trips no longer drift back to page 0.
- **Book reader font transition (`css/pages/study/book-reader.css`)** — added `transition: none;` on `.br-root .br-flow p` so font-size changes apply immediately inside book mode before `repaginate()` measures columns (scroll view keeps the smooth transition).
- **3D bookshelf mid-upload cover tint (`js/pages/index/shelf.js`)** — moved the cover tinting in `pumpHi` from before the ~10-frame `yield` texture-upload loop to immediately before `b.hi = hi` using `b.lockTint`, closing the race with `syncAccess()`.
- **Book-reader test repair & CI promotion (`tools/verify/verify_book_reader.mjs`, `tools/verify/run_browser_checks.mjs`)** — removed unnecessary SwiftShader flags, added buffered parallel runners (2–3 CPU-aware workers), added condition-based settles (`settleViewHeight`, `waitForMode`, FIFO `settleCards` for `card-min.js`), kept `.mm` mind maps awake during `M1.6`, picked non-plate steps for `M3.5`/`M3.7`, fired `M3.7` rapid double-wheel synchronously inside the 400 ms window, closed `StudyTaskFlow` after `M3.8`, chose block-start midpoints in `M3.9`, restored `origFont` in `M3.10`, and moved `verify_book_reader.mjs` out of `QUARANTINED` into `BROWSER_CHECKS` (`timeoutMs: 720000`; `QUARANTINED = []`).
- **CI browser-test flake fixes (`tools/verify/verify_audit_followups.mjs`, `tools/verify/verify_audit_group1.mjs`)** — used `window.scrollTo({ top: 0, behavior: 'instant' })` after hiding the end spotlight in the B-25 check so global `html { scroll-behavior: smooth; }` no longer leaves `scrollY` mid-flight after 700 ms on slow Ubuntu runners; replaced the fixed 5 s sleep after `slowAuth` in `verify_audit_group1.mjs` with a condition-based wait for `ScrollAuth.getUser()` and `data-sheet-index` plus an 800 ms settle.
- **End-of-sitting spotlight scroll (`js/pages/study/sitting-guide.js`)** — switched `layoutEndSpotlight` from `behavior: 'auto'` / bare `window.scrollTo(0, top)` to `behavior: 'instant'` so global `html { scroll-behavior: smooth; }` no longer leaves the spotlight off-target on first paint or queues a compositor smooth-scroll animation that keeps scrolling after the spotlight closes.

**Checked here:** `npm run lint` clean; `npm run test:unit` 214 of 214; `node tools/verify/verify_wiring.mjs` and `node tools/verify/verify_css_minify.mjs` exit 0; `node tools/verify/run_browser_checks.mjs --only=verify_book_reader.mjs` `[PASS]` (398 s, all 11 sittings on desktop and phone); `node tools/verify/run_browser_checks.mjs --only=verify_audit_group1.mjs,verify_audit_followups.mjs` `[PASS]` (85 s, 75 s).

**Handbook updated:** 07.

**Status:** merged to `master` on 21 November 2026 (PR #53, `a52d02f`). Its own `master` run failed one browser check (see the 22 November entry). Deployed on 22 November 2026 together with PR #55, in run `45000654344`.

## 2026-11-19 — Audit follow-ups: lazy weather, Strong's scroll, shelf highlight re-tint, task-flow close flush, NPS filter, animation polish, and a regression suite for all of it

**Why:** the 19 November audit follow-up pass confirmed four open gaps (P-09 weather running from page load, B-30 Strong's scroll reset, B-23 shelf highlight left out of the lock re-tint, B-25 close flush during the leave animation plus B-13 blank NPS answers) and two animation improvements (P-09 follow-up in Section 1), with no automated regression coverage for most of them.

**What changed:**

- **P-09** — the weather worker is no longer created on page load. `weatherShouldRun()` in `js/pages/study/focus-timer.js` gates the start on the Atmosphere drawer being open or the focus timer running; boot no longer calls `resizeWeatherCanvas()` and the `resize`/`visibilitychange` handlers in `js/pages/study/study-app.js` only start the weather through that gate. Pausing the timer with the drawer closed stops the weather. `tools/verify/verify_study_page_load.mjs` now asserts the lazy main-thread fallback instead of an eager load.
- **B-30** — `paint(keepPlace)` in `js/pages/study/scripture.js` saves `.scripture-scroll.scrollTop` before rebuilding the panel and restores it after, so opening and closing a Strong's word card no longer jumps the scroll to the top.
- **B-23** — `syncAccess()` in `js/pages/index/shelf.js` now re-tints each volume's highlighted front and back foils (`b.hi`) alongside the spine and cloth, runs once after `api` is constructed, and the refresh wires `auth.ready()`, `auth.onChange` and `ba-progress-synced` through one `refreshAccess`.
- **B-25** — `js/pages/study/task-flow.js` tracks the pending close in `leaveTimer`; `closeNow()` (called from `loadSheet` in `study-app.js`) flushes a close that is mid-animation, so a sitting switch never leaves the dialog half-closed.
- **B-13** — `js/pages/dashboard/dashboard.js` excludes whitespace-only strings and booleans from the NPS scores.
- **Animation** — `lap-beckon` pauses offscreen via an `IntersectionObserver` in `js/pages/study/lesson-player.js` plus an `animation-play-state: paused` rule in `css/pages/study/study-audio.css`; `acct-pulse` moved from a `box-shadow` repaint on the link to a GPU-composited `opacity` crossfade on `.acct-vol.is-next::after` in `css/features/account.css`, with the `prefers-reduced-motion` selector fixed to also cover it.
- **Tests** — new `tests/unit/audit-coverage-2026-11-19.test.mjs` (7 vm-sandbox unit tests: sign-out flag, B-10, B-02, B-13, B-36, B-32 scale math, B-18 `keepHallTex`) and new `tools/verify/verify_audit_followups.mjs` (48 browser assertions over 5 page groups: study, account, map, gallery, shelf), wired into `run_browser_checks.mjs` with a 12-minute budget.

**Checked here (mutation gate):** reverting each fix makes its new check fail — the sign-out flag and B-10/B-02/B-13/B-36/B-32/B-18 mutations each fail their unit test; the B-30, B-27, B-17 (`loadingGlb`), B-19, and B-23 (`b.hi`) reverts fail their browser checks (B-30 shows `afterOpen: 0`, B-27 exits the fullscreen mind map under `#infographic-modal`, B-17 triggers 2 `GLTFLoader.load` calls, B-19 switches exhibits on portrait tap, B-23 leaves `hiFront: 0.62`); removing the `weatherShouldRun()` gate crashes the browser suite. With the fixes restored: lint clean, 214 of 214 unit tests, `npm test` exit 0, and all 48 follow-up assertions pass via `run_browser_checks.mjs`.

**Handbook updated:** 05, 06, 07.

**Status:** merged to master in PR #48.

## 2026-11-19 — Live first-paint check after merging stylesheets

**Why:** the local test of audit group 3 showed a slower first paint with merged stylesheets, possibly because Chrome's throttling applies to each request separately. The live site is the fair test.

**What changed (handbook only; no code changed):** `docs/engineering/05-performance.md` records the live measurement.

**Checked here:** the live home page, on a phone with 4× CPU slowdown and the cache off, over the real network, 5 runs each. Median first paint was 904 ms before the deploy, with 9 stylesheet requests. After it, the medians were 880 ms and 872 ms in two runs, with 3 stylesheet requests. The live study page links 4 stylesheets (36 before), and `css/bundles/study-2.*.css` is 254,812 bytes.

**Handbook updated:** 05.

**Status:** merged to master in PR #47.

## 2026-11-19 — Audit group 3: performance

**Why:** the third follow-up group from the 19 November audit. The owner chose to merge stylesheets at deploy, which reverses the earlier "no build step" decision for CSS.

**What changed:** see the table in `docs/engineering/05-performance.md` (stylesheet merging, Scripture and cue files loaded when needed, no map data on the study page, lazy horizon images, glossary linking in one walk, start-up queries once, book reader and mind-map observers, audio orb suspend, globe intro on slow links, two animations on `transform`). New files: `tools/merge-release-css.mjs` (run by `tools/deploy-cloudflare-pages.ps1` before minifying), `tests/unit/merge-release-css.test.mjs` (4 tests), `tools/verify/verify_audit_group3.mjs` (5 checks).

**Handbook updated:** 03, 05, 07.

**Tested so far:** `npx oxlint` exit 0; `npm run test:unit` 207 of 207; the browser suite 34 of 34 on a staged copy with merged stylesheets; `verify_audit_group3.mjs` 5 of 5 on that copy, and its main check failed with the old files. After merging master into the branch: `npm test` exit 0 and `npm run test:browser` 35 of 35.

**Status:** merged to master in PR #46.

## 2026-11-19 — Audit group 2: broken behaviour

**Why:** the second follow-up group from the 19 November audit. Each finding was checked before fixing. Findings that did not hold are not changed:

- B-20: three.js already handles a lost WebGL context.
- B-34 (5): the three-column comparison grid does not overflow at 900 px.
- B-37 (3): setting `img.src = ""` does not send a request.

**What changed:**

| Finding | Fix | File |
|---|---|---|
| B-29 Diagram citation chips opened the first row in a chapter, not the row holding the verse; focus did not return | Match by verse first (`rowForVerse()`), then by chapter; save the opener whenever the panel is not open | `js/pages/study/references.js` |
| B-30 Clicking a Strong's word jumped the Scripture panel | Repaint without the scroll-to-focus step; return focus to the word on close | `js/pages/study/scripture.js` |
| B-25 Task-flow and guide timers ran after they were stale | `closeNow()` on a sitting switch; a cancelled 180 ms swap; each swap restores moved cards; the end spotlight checks the guide is still open | `js/pages/study/task-flow.js`, `study-app.js`, `sitting-guide.js` |
| B-24 A mind-map file that defined nothing froze the page | A module load fails unless its object exists | `js/pages/study/study-modules.js` |
| B-32 Weather drew at the wrong scale; the Off button lost its classes | Draw in window coordinates with one `setTransform` per frame; leave the Off button's classes | `js/pages/study/weather-scene.js`, `focus-timer.js` |
| B-34 Light themes: dark timeline text on its dark plate, an opaque access-panel backdrop; projection paragraphs not enlarged | `:where(:not(.tlx *))` (no added specificity, so the story stage's own colours still win); the backdrop rule removed; `--reading-font-size: 22px` in projection mode | `css/pages/study/parts/20-themes-and-projection.css` |
| B-19 Taps on a phone hit hidden gallery frames | Skip the frame raycast while the frames are hidden | `js/pages/gallery/gallery.js` |
| B-18 Start-up GPU objects and duplicate hall textures not freed | Free `PMREMGenerator` and `RoomEnvironment`; keep the first copy of a hall texture and free the second | `js/pages/gallery/gallery.js`, `hall-backdrop.js` |
| B-17 The same model could download twice at once | One shared download per model | `js/pages/gallery/model-loader.js` |
| B-23 Shelf: stale 3D lock tint after sign-in; black canvas after resize with reduced motion; right-click and second-finger mix-ups | `syncAccess()`; a redraw on resize when the loop is idle; the main mouse button only; a second finger is never a tap | `js/pages/index/shelf.js` |
| B-37 Map: the active border lost its weight; hidden overlays took clicks; search skipped empires and did not close | One `borderStyle()`; no pointer events at 0 opacity; empires in search; Escape and outside clicks close it | `js/pages/map/map-render.js`, `map.js` |
| A failed sign-out ignored every later sign-in in the tab | `SIGNED_IN` clears the flag | `js/core/auth.js` |
| A cancelled request showed the generic error | The empty cancel message is kept | `js/core/net.js` |
| Accept on the account page saved twice | Only the form submit saves | `js/pages/account/account.js` |
| The dev server served files with no extension | Refused | `server.py` |
| Gallery shortcuts took over Ctrl, Cmd and Alt keys | Modified keys are ignored | `js/pages/gallery/gallery.js` |

New checks: `tools/verify/verify_audit_group2.mjs` (7 checks, in `run_browser_checks.mjs`) and one more test in `tests/unit/audit-fixes-2026-11-19.test.mjs`. Not covered by an automated test:

- B-17: the gallery's switch lock kept a browser check from reaching a second download.
- B-18, B-19, B-23, B-25, B-30, B-32, the sign-out flag, the account double save, and the gallery shortcuts. Their code paths were read but not run.

**Handbook updated:** 04 (Local server, a failed sign-out), 05 (hall textures, model downloads, environment map), 06 (eleven rows in the audit-fixes table), 07 (34 browser checks).

**Tested:** `npx oxlint` exit 0. `npm run test:unit` 203 of 203. `npm test` exit 0. `npm run test:browser` 34 of 34, on the second run. The first run found that the theme fix had dimmed the story stage (`verify_story_themes.mjs`); it was fixed with `:where()`. Mutation test: with the group 2 files put back, 6 of the 7 browser checks failed. The seventh is the mind-map module check: with the old loader the page froze and that run stopped, which reproduces B-24. The unit test failed against the old `server.py`.

**Status:** merged to master in PR #45.

## 2026-11-19 — Audit group 1: data loss and stuck pages

**Why:** the first of three follow-up groups from the 19 November audit. These six findings could lose a reader's work or leave a page stuck. Each was confirmed before fixing: B-03, earlier rated only a timing race, was reproduced with a 1.5-second sign-in.

**What changed:**

| Finding | Fix | File |
|---|---|---|
| B-11 A note typed while a notes push read the cloud was overwritten on the device; a push finishing after an account switch wrote the old account's notes | The push merges the device copy as it is when the read returns, and stops if the signed-in account changed | `js/features/study-sync.js` |
| B-12 Signing out while a pull ran dropped unsaved notes or progress without the warning | Both `flushNow()` paths put the change in the outbox, so the warning sees it | `js/features/study-sync.js`, `js/features/progress-sync.js` |
| B-26 A certificate asked for within 6 s of the last save came out without a number; closing the panel while waiting still downloaded | The retry sends pending saves at once (`flushNow()`); a closed panel downloads nothing | `js/pages/study/certificate.js` |
| B-16 `?asset=lion` stuck the gallery loader at 50% when that model failed | Any first exhibit's failure is counted once | `js/pages/gallery/model-loader.js` |
| B-21 A membership check that threw left the gallery invisible | The watchdog is cleared only when access is allowed | `gallery.html`, `_headers` (CSP hash regenerated with `verify_csp_hashes.mjs --write`) |
| B-03 A link such as `?sheet=5` opened sitting 0 when sign-in finished after the page started | The first sitting loads once sign-in has settled, and the sign-in listener waits for that first load | `js/pages/study/study-app.js` |

Three comments that only described the code were removed from `js/features/progress-sync.js` (the no-comments rule), which also keeps it under the 800-line limit.

New checks: `tests/unit/audit-group1-sync.test.mjs` (4 tests) and `tools/verify/verify_audit_group1.mjs` (6 checks, in `run_browser_checks.mjs`).

**Handbook updated:** 02 (How syncing works, the Certificates row), 06 (three rows in the audit-fixes table), 07 (33 browser checks).

**Tested:** `npx oxlint` exit 0. `npm run test:unit` 202 of 202. `npm test` exit 0. `npm run test:browser` 33 of 33. Mutation tests: with the changed files put back to master, all 4 unit tests failed, and 5 of the 6 browser checks failed. The one that still passed only checks that the slow sign-in run raises no page errors.

**Status:** merged to master in PR #44.

## 2026-11-19 — Fixes for the bugs confirmed in the 19 November audit

**Why:** an outside bug and performance audit listed 106 findings. Each one used here was checked against the code, a local server or a browser in this change. Only the confirmed ones are fixed. Findings that were wrong (the `/study` cache header, the glossary page behind fullscreen diagrams) or only a timing race (sitting links reset to 0) are left alone.

**What changed:**

| Finding | Fix | File |
|---|---|---|
| B-07 Local server sent only a range's bytes on the next request | Each request starts with no range left over | `server.py` |
| B-08 CI closed an open alert when the browser tests failed | `alert` also waits for `test-browser` | `.github/workflows/ci.yml` |
| Deploy guard checked three paths from before the folder move | Paths updated to `css/pages/study/` and `js/content/` | `tools/deploy-cloudflare-pages.ps1` |
| A grant reply that was not JSON crashed the human-pass route | Answers `502` with `no-store` | `functions/_middleware.js` |
| B-01 An account switch pushed empty map unlocks over the new account's cloud row | The switch saves quietly; `unlocked`, `seenIntro` and `station` come from the cloud; a save conflict merges them; `clearLocal()` cancels pending timers | `js/features/progress-sync.js` |
| B-02 A moderator was sent back to Insights before the authenticator step | `finishReturn()` waits while a second step is pending | `js/pages/account/account.js` |
| B-10 Moderator status stayed off after the authenticator step | `MFA_CHALLENGE_VERIFIED` re-checks it and tells listeners | `js/core/auth.js` |
| B-14 The invite code stayed on the device after sign-out | `baRefCode` added to the sign-out keys | `js/core/auth.js`, `tools/storage-keys.mjs` |
| B-13 Reviews without a score counted as 0 in the NPS | Empty scores are left out | `js/pages/dashboard/dashboard.js` |
| B-05 Going Back while an answer was checked lost the result | The result is painted into the question's own card; a failed check re-enables the options | `js/pages/study/quiz.js` |
| B-28 Glossary terms were used up inside hidden diagram text | The glossary and citation walkers skip `svg`, `[hidden]` and `.chain-ascii` | `js/content/sheet-glossary.js`, `js/pages/study/references.js` |
| B-33 Card minimise always said expanded | The card's own button is updated | `js/pages/study/card-min.js` |
| B-27 Escape could close a mind map behind an open panel | All three panels are checked | `js/pages/study/mindmap.js` |
| B-31 Sitting 2's two mind maps shared gradient ids | Ids are numbered per map | `js/pages/study/mindmap-render.js` |
| The `paper` theme was not restored | Any saved theme name is restored | `js/pages/study/study-app.js` |
| B-04 The gallery's import map came after its module script | Moved above it (the text, and so its CSP hash, is unchanged) | `gallery.html` |
| B-15 Undefined filter constant, and 0 counted as a power of two | `THREE.LinearMipmapLinearFilter`; `n > 0` | `js/pages/gallery/hall-backdrop.js` |
| B-22 A later rule stopped vertical swipes over the shelf | The extra `touch-action: none` removed; the open-book rule still sets it | `css/pages/index/shelf.css` |
| B-35 The Siege of Jerusalem pin was 191 km east | Longitude set to Jerusalem's, 35.229 | `js/content/map-data.js` |
| B-36 Every map data error fell back to the other file name | Falls back only on `404` | `js/pages/map/map-dom.js` |
| P-05 The shelf uploaded each roughness/metalness map twice | One texture for both (`ormPair()`) | `js/pages/index/shelf.js` |
| Duplicate database index | `028-drop-duplicate-events-index.sql` | `db/migrations/` |

New checks: `tests/unit/audit-fixes-2026-11-19.test.mjs` (9 tests), one more test in `tests/unit/human-pass.test.mjs`, and `tools/verify/verify_study_audit_fixes.mjs` (13 checks, now in `run_browser_checks.mjs`).

**Not done:** P-06, a smaller Sentry bundle. Sentry publishes no 11.9.0 bundle with tracing and feedback but without replay (the CDN answered `403`). The tracing-only bundle (157,227 bytes against 291,648) would drop the feedback widget, so the bundle is unchanged.

**Database:** migration 028 ran in production on 19 November 2026 (see `db/migrations/README.md`). The site does not depend on it.

**Handbook updated:** 04 (CSP row, Moderator second step, Local server, sign-out keys), 05 (globe row, Shelf book maps), 06 (theme restore, a table of the study fixes), 07 (browser check count, the alert job). 03 needed no change: the new files follow its folder patterns.

**Tested:** `npx oxlint` exit 0. `npm run test:unit` 198 of 198. `npm test` exit 0. `npm run test:browser` 32 of 32. Mutation tests: with each fixed file put back to master, its own test failed (for all 9 files covered by unit tests, and 8 of the 13 browser checks; the quiz check reproduced the original `Cannot set properties of null (setting 'disabled')`). Not covered by an automated test: B-02, B-10, B-13 and B-36. Their code paths were read but not run.

**Status:** merged to master in PR #43.

## 2026-11-18 — Secret exposure check recorded

**Why:** a check against a common failure in AI-built apps: secret keys shipped in browser JavaScript, `/.env` reachable on the live site, and paid keys with no spending limit. The site has none of the three. This entry records the evidence, and completes a Secrets table that was missing four secrets.

**What changed (handbook only; no code or settings changed):**

- `docs/engineering/04-security.md`, Secrets: added `TURNSTILE_SECRET` and `HUMAN_PASS_KEY` (Cloudflare Pages environment), `SUPABASE_DB_URL` and `BACKUP_PASSPHRASE` (GitHub Actions secrets for `db-backup.yml`), and the Turnstile site key as a public value. New "Secret exposure check (18 November 2026)" table.

**Handbook updated:** 04 (Secrets).

**Checked here:** 112 live URLs (about 2.3 MB) and every tracked file and commit searched for secret-key patterns, with no match. 20 private paths on the live site all answer `404`. In the dashboards: both Supabase organisations are on the Free Plan. Cloudflare has one subscription, Workers Free, active. Sentry is on the Developer plan with no payment method on file and $0.00 additional spend.

**Status:** merged to master in PR #42.

## 2026-11-18 — Fixes from the 18 November bug review: meter guard and three security checks

**Why:** a review of PRs #34 to #40 (`qa/reports/bug-review-2026-11-18.md`, not tracked in git) found two low-risk problems, and checking it found one more.

- The reading-progress meter checked only for `#read-meter`, not its fill, percentage and label. With one of them missing, every update threw `Cannot read properties of null (reading 'style')`. This was shown by serving `study.html` without the fill.
- The security audit's PT-09, PT-10 and PT-13 failed before testing anything. They load browser files in Node without `js/core/core.js`, so `window.SiteCore` was undefined. PT-13 also lacked `dashboard-format.js` and `dashboard-data.js`. All three already failed on `f4ba423` (PR #33), so these PRs did not cause them. CI does not run the audit, so nobody saw it. The review's suggested fix (only the two dashboard files) was tried and was not enough. PT-13 then failed on `escapeHtml`, which needs `core.js`.

**What changed:**

- `js/pages/study/read-meter.js`: one `hasMeter` check (the meter and all three parts) now guards both `wire()` and `queueReadMeter()`.
- `tools/security/run_penetration_audit.mjs`: PT-09 and PT-10 load `js/core/core.js` first. PT-13 loads `core.js`, then `dashboard-format.js`, `dashboard-data.js` and `dashboard.js` in the order `js/pages/dashboard/main.js` imports them.
- `tools/verify/verify_read_meter.mjs`: a new check serves `study.html` without the meter's fill and expects no page errors.

**Handbook updated:** 04 (Security tests table), 06 (Reading-progress meter decisions), 07 (Tests table, Security row).

**Tested:** `npx oxlint` exit 0. `npm run test:unit` 188 of 188. `npm test` exit 0. `npm run test:security` 23 of 23 (20 of 23 before). `verify_read_meter.mjs` 76 of 76 checks. The new check fails with the old guard put back (mutation test) and passes with the fix. The full `npm run test:browser` was not run locally.

**Status:** merged to master in PR #41.

## 2026-11-18 — Supabase sign-in returns only to the live site

**Why:** a check against password reset poisoning (a reset or sign-in link built from an address an attacker controls). The site has no passwords, so the reset form of the attack does not apply. But Supabase's Site URL and two redirect URLs still pointed at the old Vercel deployment. That deployment is paused, so the name is still ours today. If the Vercel project were deleted, someone else could claim the name and receive sign-in tokens.

**What changed (Supabase dashboard, Authentication → URL Configuration; no code changed):**

- Site URL: `https://cinematic-bible-study-daniel.vercel.app` → `https://cinematic-bible-study-daniel.pages.dev`.
- Redirect URLs: removed `https://cinematic-bible-study-daniel.vercel.app` and `https://cinematic-bible-study-daniel.vercel.app/**`. Kept `https://cinematic-bible-study-daniel.pages.dev/**`, `http://127.0.0.1:8000` and `http://127.0.0.1:8000/**`.

**Handbook updated:** 04 (new "Supabase Auth settings" table under Sign-in and roles).

**Checked here:** after a reload the dashboard shows the new Site URL and 3 redirect URLs. Supabase's public `/auth/v1/settings` lists `google` as the only enabled provider. `cinematic-bible-study-daniel.vercel.app` answers `503` with `X-Vercel-Error: DEPLOYMENT_PAUSED`. `redirectTo()` in `js/core/auth.js` returns the account page on the page's own host, which `https://cinematic-bible-study-daniel.pages.dev/**` covers. A real Google sign-in on production after the change was not tried.

**Status:** live in Supabase. This handbook entry is merged to master in PR #40.

## 2026-11-18 — Reading-progress meter on every sitting

**Why:** the site owner asked for readers to see how far through a sitting they are, as a bar and a percentage that rise as they go down and fall as they go back up, while reading or listening. The old 4px bar at the top of the page showed only the sitting number out of 11.

**What changed:**

- `js/pages/study/read-meter.js` (new): works out the percentage and draws it, at most once per frame. While reading it counts page scroll down to the end of `main.sitting-main`, book page turns (one book height each), and answered questions and the proof task (one screen height each, from `window.StudyTasks.snapshot()`). While the lesson audio plays it shows the audio position and "N min listen". It updates on scroll, resize, `bookreader:*`, `quiz:changed`, `checkpoint:passed`, the audio player's events, and a `ResizeObserver` on the sitting.
- `css/pages/study/parts/24-read-meter.css` (new): the bar (solid striped fill over a dotted track, both `currentColor`), the percentage and the label; a single row on screens up to 640px; no fill animation under reduced motion.
- `study.html`: the meter markup at the end of `#sitting-spine`, the new stylesheet link, and the old fixed `#progress-bar` removed.
- `js/pages/study/study-app.js`: `loadSheet` calls `setReadMeterTime(data.readTime)` instead of setting the old bar's width.
- `css/pages/study/parts/09-diagram-fullscreen.css`: removed the rule that hid the old fixed bar behind a full-screen diagram; the bar no longer exists.
- `tools/verify/verify_read_meter.mjs` (new), added to `BROWSER_CHECKS` in `tools/verify/run_browser_checks.mjs`.

**Handbook updated:** 01 (sittings bullet), 03 (`js/pages/study/`, CSS parts now 24), 06 (study desk table, new "Reading-progress meter" section, accessibility), 07 (browser check count 31). 02 checked and not changed: the meter saves nothing and sends no request.

**Checked here:** `verify_read_meter.mjs` passes on all 11 sittings in book view (0% at the top, rising with scrolling down and falling with scrolling up, a page turn forward raises it and back lowers it, under 100% while 6 tasks are unanswered, no page errors), in scroll view, while the audio plays (50% at the audio's half-way point, "24 min listen" on sitting 0), and on a 375px phone with no sideways scroll. On this branch, rebased on `master` at `208ba5c`: lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes, and `npm run test:browser` passes 31 of 31.

**Status:** on branch `feat/read-meter`; deploys when merged to `master`.
## 2026-11-17 — The globe check waits for frames that are still queued

**Why:** on GitHub, `verify_globe.mjs` failed once with "clouds moved while idle" (run 44071867103, the pull-request run of `split/globe`; the push run of the same commit passed). The frame count had not moved, yet the cloud offset had. The globe only changes that offset inside a frame. So a frame requested before the first reading was still queued: the slow headless runner held it back for more than the 2.25 s `settle()` waited, then it ran, moved the clouds one step and requested no more.

**What changed:** `tools/verify/verify_globe.mjs` now tracks each requested frame until it runs or is cancelled (`window.__rafPending`), and `settle()` counts the globe as settled only when no frame is pending and the frame count and cloud offset have held for three readings. The globe code is unchanged: this was a gap in the test. If the globe really kept drawing while idle, a frame would always be pending, `settle()` would never report quiet, and the idle checks would still fail.

**Also:** a second flaky step in the same check, "site outline missing at close zoom" (run 44080146982, pull-request run of `arch/split-large`; the push run of the same commit passed), looked for the outline after a fixed 3.5 s sleep following the fly-in. It now waits up to 30 s for the outline to appear. Two other fixed sleeps followed by assertions in the same file (2.5 s before the year snap, 1.2 s before the place card) now wait for their condition too.

**Handbook updated:** none (test only).

**Checked here:** `verify_globe.mjs` passed 3 of 3 runs alone on Windows with the first change, and GitHub runs 44079693040 and 44079681549 passed both jobs. With all three changes it passes 3 of 3 runs alone on Windows. On GitHub, 9 of the next 10 runs passed; the tenth (44087163845) stopped `verify_globe.mjs` at its 480 s limit, so that limit is now 720 s. A later push run (44092423642) failed "zooming the map out returns to the globe": the check stopped clicking zoom-out after 16 tries (about 7 s), before the map had handed back to the globe. It now keeps clicking for up to 60 tries (extra clicks at the smallest zoom do nothing), and the zoom-in hand-over just before it waits up to 20 s instead of a fixed 0.8 s.

**Status:** on branch `fix/globe-settle`, then merged into the stacked split branches.
## 2026-11-17 — `map.js` split under 800 lines

**Why:** `js/pages/map/map.js` held 1,738 lines, on the size-exception list. Almost all of it was `mount`, which builds one map per call.

**What changed:**

| File | Lines | Holds |
|---|---|---|
| `js/pages/map/map-render.js` (new, `window.MapRender`) | 729 | 43 of `mount`'s functions (overlays, routes, markers, the place panel, satellite views, chapters, the year scrubber, layer and basemap switching), returned by `make(deps)`; and the file-level constants and helpers they share with `map.js` (`REDUCE`, `BASE_STORE`, `SAT_TILE`, `SYMBOLS`, `el`, `epochById`, `epochFocus`, `iconSrc`) |
| `js/pages/map/map-dom.js` (new, `window.MapDom`) | 257 | The help text, `loadJson`, `parseYearParam`, `savedBase`, and three runs of `mount`'s set-up statements: `buildMapDom` (stage, panels, timeline, scrubber, basemap buttons), `buildMapChrome` (attaching them to the page, zoom and help controls) and `wireMapControls` (keyboard, help and resize wiring) |
| `js/pages/map/map-header.js` (new, `window.MapHeader`) | 44 | `cinematicChrome`, the page header with its back link |
| `js/pages/map/map.js` | 779 | `mount`'s state, the globe and Leaflet hand-over, playback, `start` and the rest of the functions that change shared variables |

- **What could move, and why the rest could not.** A function moved only if it assigns nothing outside itself and reads no variable that is reassigned (such as `globe`, `scrubbing`, `playRun`); 25 functions fail that and stay. A run of set-up statements moved only if it declares no function, has no `return`, assigns nothing outside itself, and no function it creates reads a variable that is reassigned later; one candidate run failed that (its handlers read `globe`) and stayed. The check for that last case was added to the tool during this step, and the globe blocks in the previous step were re-checked with it and pass.
- **Proof.** `verify_moved_functions.mjs`: the 43 moved functions, the 8 moved constants and helpers, the 4 file-level helpers, `cinematicChrome` and the 35 functions left in `map.js` have the same syntax trees as before. Each of the three blocks matches the original statements exactly (37, 22 and 4 statements).
- **Fixes on the way:** `cinematicChrome` declares its own local `chrome`, which the first version of the check took for `mount`'s `chrome`; the check now ignores names a function declares in its own body.
- The map entry imports `map-render.js`, `map-dom.js` and `map-header.js` (in that order) just before `map.js`. `verify_map_help.mjs` and `verify_insights.mjs` read all four files for the map's wording.
- `.oxlintrc.json`: `map.js` left the file-size list (7 left); `map-render.js` joined the function-size list, because `make()` holds code that already made `mount` too long.

**Handbook updated:** 03 (`js/pages/map/`), 07 (lint).

**Checked here:** lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes, and `npm run test:browser` passes 30 of 30 (including `verify_map.mjs`, `verify_globe.mjs`, `verify_map_help` through `npm test`, and the mobile layouts).

**Status:** on branch `split/map`, not deployed.

## 2026-11-17 — `globe.js` split under 800 lines

**Why:** `js/pages/map/globe.js` held 1,036 lines, on the size-exception list.

**What changed:**

| File | Lines | Holds |
|---|---|---|
| `js/pages/map/globe-math.js` (new) | 208 | Every file-level declaration that was not `create`: sizes and distances, shaders, tile maths, `toVec`, `webglAvailable`, `loadImage`, `graticule`, `subdivide` (35 declarations) |
| `js/pages/map/globe-scene.js` (new) | 100 | `buildGlobeBase` (renderer, pin layer, scene, camera, sun, earth and clouds) and `buildGlobeSky` (haze, grid, atmosphere, stars) |
| `js/pages/map/globe-patch-geometry.js` (new) | 36 | `patchGeometry` and `freeCanvas`, which read only module-level helpers |
| `js/pages/map/globe.js` | 729 | `create` and the rest of the globe |

- `create` makes one globe per call, and most of its inner functions change shared variables, so they stay. Two runs of set-up statements moved as whole blocks into functions called at the same spot, with the same inputs, returning the objects they made, so they still run in the same order. A check over the syntax trees confirms that putting each block back where its call is gives the original 132 statements of `create`. The first attempt failed that check: moving the first block added an import line and shifted the line numbers the second move used. It was redone from the saved file.
- `verify_moved_functions.mjs`: the 35 moved declarations, `patchGeometry`, `freeCanvas` and the 36 functions left in `globe.js` all have the same syntax trees.
- `globe.js` still exports `toVec` and `webglAvailable` (re-exported from `globe-math.js`), because `map.js` calls `webglAvailable` on the loaded module.
- A staged run of `tools/hash-release-assets.mjs` rewrote all three new imports to hashed names.
- `.oxlintrc.json`: `globe.js` left the file-size list (8 left).

**Handbook updated:** 03 (`js/pages/map/`), 07 (lint).

**Checked here:** lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes, and `npm run test:browser` passes 30 of 30 (including `verify_globe.mjs` and `verify_map.mjs`).

**Status:** on branch `split/globe`, not deployed.

## 2026-11-17 — `mindmap.js` split under 800 lines

**Why:** `js/pages/study/mindmap.js` held 1,254 lines, on the size-exception list.

**How a factory is split:** `create(host, spec, opts)` makes one mind map, and every mind map on the page gets its own copy of everything inside it. So its inner functions cannot move to the top of a file: they would then share one copy of the state across every mind map. Instead, a group of them moves, unchanged, into a `make(deps)` function in a new file. `create` calls it with the values the group uses and gets the group's functions back. A script checks the conditions before anything moves: the group assigns nothing outside itself; it reads no variable that is reassigned later (a value passed in `deps` would go stale); nothing in `create` uses the group before its dependencies exist.

**What changed:**

- `js/pages/study/mindmap-render.js` (new, `window.MindMapRender`, 694 lines): the HTML builders, `build`, the layouts, `fit`, the scenes, the guided tour, the animation loop and the light pulses (22 functions), returned by `make()`. Also the file-level constants they share with `mindmap.js` (`NS`, `Y`, `ARROW`, `ACCENTS`, `esc`, `svgEl` and so on), which never change and are handed back. `mindmap.js` is now 574 lines: `create`, its state, the input handlers, full screen, observers and `destroy`.
- `create` calls `window.MindMapRender.make({ … })` with 19 values (the instance's state objects, its `host` and `spec`, and five of its own functions) and gets 10 functions back.
- `verify_moved_functions.mjs`: the 22 moved functions, the 13 moved constants and the 29 functions left in `mindmap.js` all have the same syntax trees as before.
- `mindmap.js` still loads on demand; `mindmap-render.js` loads with the study page through its entry, next to `mindmap-layout.js`.
- `.oxlintrc.json`: `mindmap.js` left the file-size list (9 left). `mindmap-render.js` joined the function-size list: `make()` holds the same code that already made `create` too long.

**Handbook updated:** 03 (`js/pages/study/`, how to split a factory), 07 (lint).

**Checked here:** lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes, and `npm run test:browser` passes 30 of 30 (including the four mind-map checks: layout, legibility, full screen and full-screen fit).

**Status:** on branch `split/mindmap`, not deployed.

## 2026-11-17 — `dashboard.js` split: the data layer moves out

**Why:** `js/pages/dashboard/dashboard.js` held 1,092 lines, on the size-exception list.

**What changed:**

- `js/pages/dashboard/dashboard-data.js` (new, `window.DashboardData`, 611 lines): the four pieces of state the figures depend on (`cache`, `days`, `hideMine`, `countFrom`) and the 60 declarations that read only them, constants or each other: the data accessors, the row builders (funnel, quiz, time and depth, learners, graduates), the HTML builders, CSV export and the loading helpers. `dashboard.js` is now 500 lines: loading, rendering, the filters and the moderator API.
- **The one code change:** a classic script can only hand names out once, so the four moved variables are reached through getters and setters (`getCache`/`setCache` and so on). 13 references in `dashboard.js` changed: 9 assignments (`cache = …` to `setCache(…)`) and 4 reads (`cache.graduates` to `getCache().graduates`). Everything else moved unchanged: `verify_moved_functions.mjs` shows all 60 declarations have the same syntax trees.
- The page entry imports `dashboard-data.js` just before `dashboard.js`. `verify_insights.mjs` loads it the same way, and its three source-text checks read both files (one now looks for `getCache().participation`).
- `.oxlintrc.json`: `dashboard.js` left the file-size list (10 left).

**Handbook updated:** 03 (`js/pages/dashboard/`), 07 (lint).

**Checked here:** lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes (including `verify_insights.mjs`, which runs the dashboard's row builders on sample data). `npm run test:browser` passed 30 of 30 on the commit after the dashboard split, which includes this change. (A run on the workbench commit alone also passed 30 of 30, but the dashboard files were being edited during it.)

**Status:** on branch `arch/split-large`, not deployed.

## 2026-11-17 — `workbench.js` split in three, under 800 lines

**Why:** `js/pages/study/workbench.js` held 1,092 lines, on the size-exception list.

**What changed:**

| File | Lines | Holds |
|---|---|---|
| `js/pages/study/workbench-store.js` (new, `window.WorkbenchStore`) | 176 | The two storage keys, `SITTING_TASKS`, and loading, saving and checking task and capstone state |
| `js/pages/study/workbench-sittings.js` (new, `window.WorkbenchSittings`) | 535 | The three sitting-specific workbenches (`renderSheet0Workbench`, `renderSheet1Workbench`, `renderSheet2Workbench`) |
| `js/pages/study/workbench.js` | 407 | The generic workbench, the capstone, the dossier, and the `window.StudyWorkbench` API |

- A script listed every declaration in the closure that never assigns a variable another part changes; all 15 qualified. `verify_moved_functions.mjs` shows all 15 have the same syntax trees after the split. The study entry imports the store and the sittings file just before `workbench.js`; `verify_workbench.mjs` loads them the same way.
- Tests that read `workbench.js`'s text for lesson wording or analytics calls (`extract_claim_units.mjs`, `verify_insights.mjs`) now read all three files.
- `.oxlintrc.json`: `workbench.js` left the file-size list (11 left). `workbench-sittings.js` joined the function-size list, because the three long functions it now holds were already on it under `workbench.js`.

**Handbook updated:** 03 (`js/pages/study/`), 07 (lint).

**Checked here:** lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes. `npm run test:browser` passed 30 of 30 on the commit after the dashboard split, which includes this change. (A run on the workbench commit alone also passed 30 of 30, but the dashboard files were being edited during it.)

**Status:** on branch `arch/split-large`, not deployed.

## 2026-11-17 — Complexity ceiling 50 → 44

**Why:** the map's `mount` and the gallery's `selectAsset` (both 49) held the ceiling at 50, and the map's `start` (46) was next.

**What changed:** three blocks moved, unchanged, into their own functions, each called from the same place under the same condition:

| From | Block | New function |
|---|---|---|
| `mount` (`js/pages/map/map.js`) | The cinematic page header and its back link (`if (cinematic) { … }`) | `cinematicChrome()`, which returns the header; `mount` now reads `if (cinematic) chrome = cinematicChrome();` |
| `selectAsset` (`js/pages/gallery/gallery.js`) | Turning off auto-orbit and moving the camera to the artifact's preset view | `flyToPreset(data, opts)` |
| `start` (`js/pages/map/map.js`) | The failure message and "Try again" button when the map geography does not load | `showLoadFailure(err)`; the `return` that followed stays in `start` |

A check over the syntax trees confirms each new function holds the old statements unchanged. The transition block in `selectAsset` and the sign-in check in `start` were left in place, because they `return` from their function.

`.oxlintrc.json`: `complexity` is 44. At 42 lint would fail on `selectAsset` (43) and two inner functions of `js/pages/index/shelf.js` (43 and 44).

**Handbook updated:** 07 (lint).

**Checked here:** lint exits 0 at 44, `npm run test:unit` passes 188 of 188, every `npm test` script passes, and `npm run test:browser` passes 30 of 30.

**Status:** on branch `arch/split-large`, not deployed.

## 2026-11-17 — Two files under 800 lines, and out of the size exceptions

**Why:** the `max-lines` exceptions in `.oxlintrc.json` come out one by one as files are split. `certificate.js` (811 lines) and `reviews.js` (892) were the nearest to the limit.

**What changed:**

- `js/pages/study/certificate-pdf.js` (new, `window.CertificatePdf`): the PDF writer (`asciiBytes`, `concatBytes`, `jpegBytesFromCanvas`, `buildPdf`) and the page and canvas sizes. `certificate.js` is now 742 lines and reads `CANVAS_W`, `CANVAS_H`, `jpegBytesFromCanvas` and `buildPdf` from it. `certificate.js` still loads on demand; the small PDF file loads with the study page through its entry, so it is there first. New unit test `tests/unit/certificate-pdf.test.mjs`: the PDF has one 842 × 595 page with the 1684 × 1190 JPEG embedded unchanged.
- `js/features/review-helpers.js` (new, `window.ReviewHelpers`): 11 helpers (the daily review count, names, ratings and stars, dates, star pickers, text validation, save error wording) and the constants `MIN`, `MAX` and `REVIEW_DAY`. `reviews.js` is now 787 lines. The four page entries that load `reviews.js` import the helpers just before it, and `state-fixes.test.mjs` and `verify_reviews.mjs` load them before running `reviews.js`.
- `tools/verify/verify_moved_functions.mjs`: all 8 and 14 moved declarations have the same syntax trees.
- `.oxlintrc.json`: both files left the `max-lines` list (12 left). Both still have a function over 100 lines, so they stay on that list.

**Handbook updated:** 03 (`js/features/`, `js/pages/study/`), 07 (lint).

**Checked here:** lint exits 0, `npm run test:unit` passes 188 of 188, every `npm test` script passes, and `npm run test:browser` passes 30 of 30.

**Status:** on branch `arch/followup-size`, not deployed.

## 2026-11-17 — Complexity ceiling 52 → 50

**Why:** the next step down from 52 needed `mergeCloudWithLocal` split, the one function at 52.

**What changed:**

- `js/features/progress-sync.js`: `mergeCloudWithLocal` held four independent `try` blocks, one per store, each setting `localHadNew`. Each block moved unchanged into its own function, which returns whether the local side had something new: `mergeJourneyFromCloud`, `mergeWorkbenchFromCloud`, `mergeTelemetryFromCloud`, `mergeCertificateNameFromCloud`. `mergeCloudWithLocal` calls all four in the old order, with no short-circuit, so every store is still merged. A check over the syntax trees confirms each new function holds its old `try` block unchanged. The four numbered comments that labelled the blocks were dropped; the function names say the same.
- `.oxlintrc.json`: `complexity` is 50. Lint passes at 50; at 45 it would fail on `mount` (49, `js/pages/map/map.js`), `selectAsset` (49, `gallery.js`) and `start` (46).

**Handbook updated:** 07 (lint).

**Checked here:** lint exits 0 at 50, `npm run test:unit` passes, every `npm test` script passes, and `npm run test:browser` passes 30 of 30 (run on this change together with the next entry).

**Status:** on branch `arch/followup-size`, not deployed.

## 2026-11-17 — The horizon check waits for the gallery's transition before clicking

**Why:** `verify_horizon.mjs` clicked the next artifact as soon as the plate changed. The gallery ignores a click while its 180 ms change of artifact is still running (`selectAsset._busy`), so the click could be lost and the check then read the old plate. It failed this way once, locally, on 17 November 2026.

**What changed:** before each click the check waits until the stage transition is no longer active, then clicks and waits up to 2 s for the plate to change, trying again up to ten times.

**Handbook updated:** none (test-only).

**Checked here:** `verify_horizon.mjs` passes 3 of 3 runs alone on Windows.

**Status:** on branch `ci/browser-gate`.
## 2026-11-17 — Architecture plan, step 6.4: pull-request template

**Why:** it puts the layout rules in front of every change, including changes made by AI agents.

**What changed:** `.github/pull_request_template.md` (new) asks for the feature name (using *sitting*), the files touched and why each sits in its folder, page scripts as entry imports, database changes as the next numbered migration, the four test commands, proof for moves, and the changelog and handbook updates.

**Handbook updated:** 03 (top level).

**Checked here:** lint exits 0, `npm run test:unit` passes 185 of 185, every `npm test` script passes. The browser suite on the final Phase 6 state passed 29 of 30: `verify_horizon.mjs` sent a gallery click while the previous selection was still in its 180 ms transition, which the gallery ignores by design. That is a race in the test, fixed in the next entry.

**Status:** on branch `arch/phase-6-lock`, not deployed.

## 2026-11-17 — Architecture plan, step 6.3: a structure test

**Why:** the problems Phases 1, 3 and 5 fixed (copied helpers, injected styles, misplaced files) come back unless a test stops them.

**What changed:**

- `tests/unit/structure.test.mjs` (new, in `npm run test:unit`, five checks): a function named like a `core.js` helper must call `SiteCore` rather than repeat its body; every file in `js/core/`, `js/features/`, `css/core/` and `css/features/` is loaded by two or more pages (counted from each page's tags, entry imports and stylesheet links; `auth-config.example.js` exempt); no page loads a file from another page's folder; a page with an entry folder loads exactly one module entry; no script creates a `<style>` element or writes a style block.
- The plan's fourth rule, "no typed storage key outside the key list", is already enforced by `tests/unit/storage-keys.test.mjs`, so it is not repeated.
- **Found by the new test:** `js/features/reviews.js` had its own `signedIn()` that repeated `core.js`'s body (`!!currentUser()`), missed in Phase 1. It now calls `window.SiteCore.signedIn()`. Both read `SiteCore.currentUser()`, so the result is the same.
- With a throwaway `js/features/zz-probe.js` that creates a `<style>` element, two checks failed (the style rule and the two-page rule); without it, all five pass.

**Handbook updated:** 07 (test kinds).

**Checked here:** lint exits 0, `npm run test:unit` passes 185 of 185, every `npm test` script passes.

**Status:** on branch `arch/phase-6-lock`, not deployed.

## 2026-11-17 — Architecture plan, step 6.1: file and function size limits

**Why:** a file grows a line at a time and no single change looks like bloat. A limit that fails lint stops it at the moment it happens.

**What changed:** `.oxlintrc.json` turns on `max-lines` (800, counting every line) and `max-lines-per-function` (100). Files that already break them are listed by name in two `overrides`, so lint passes today:

- Over 800 lines (14): `js/content/sheets-data.js`, `js/features/desk.js`, `js/features/reviews.js`, `js/pages/dashboard/dashboard.js`, `js/pages/gallery/artifact-registry.js`, `js/pages/gallery/gallery.js`, `js/pages/index/shelf.js`, `js/pages/map/globe.js`, `js/pages/map/map.js`, `js/pages/study/book-reader.js`, `certificate.js`, `mindmap.js`, `study-app.js`, `workbench.js` (all three in `js/pages/study/`).
- A function over 100 lines (19 files): `progress-sync.js`, `reviews.js`, `dashboard.js`, `gallery.js`, `hall-art.js`, `shelf.js`, `globe.js`, `map.js`, and in the study page `book-reader.js`, `certificate.js`, `competency.js`, `diagrams/fullscreen.js`, `diagrams/timeline.js`, `mindmap.js`, `quiz.js`, `story.js`, `study-app.js`, `weather-scene.js`, `workbench.js`.

`sheets-data.js` and `artifact-registry.js` are data, not logic; splitting them is a content decision, so their exceptions may stay.

**Handbook updated:** 07 (lint).

**Checked here:** lint exits 0. A new 801-line file in `js/pages/map/` failed lint with `max-lines` and was removed. `npm run test:unit` and every `npm test` script pass.

**Status:** on branch `arch/phase-6-lock`, not deployed.

## 2026-11-17 — Architecture plan, step 6.2: complexity ceiling 55 → 52

**Why:** a ceiling of 55 lets one function hold dozens of branches, where untested paths hide. The plan lowers it in steps, each leaving lint passing.

**What changed:**

- `js/pages/gallery/gallery.js`: `selectAsset` was the only site function above 52 (it was 55). Two blocks that write no shared state moved out unchanged into `markActiveCards(key)` (the era cells, the rail cards and scrolling the active card into view) and `paintHeroChrome(data)` (the eyebrow, title and scripture pill). A check over the syntax trees confirms that putting the two bodies back where their calls are gives exactly the old `selectAsset` body. Two comments that labelled those blocks were dropped; the function names say the same.
- `.oxlintrc.json`: `complexity` is 52. The highest left in site code is `mergeCloudWithLocal` (52, `js/features/progress-sync.js`), so the next step down needs it split first.

**Handbook updated:** 07 (lint).

**Checked here:** lint exits 0 at 52 (and at 52 fails with the old `selectAsset`, complexity 55), `npm run test:unit` and every `npm test` script pass. The browser suite ran once on the final Phase 6 state; see the step 6.4 entry.

**Status:** on branch `arch/phase-6-lock`, not deployed.

## 2026-11-17 — Architecture plan, step 5.5: one word, "sitting"

**Why:** five words named one lesson, so a search for one missed the others.

**What changed:** `docs/engineering/README.md` has a **Words** table. It names *sitting* as the word for new names, code and docs, records the counts of the other words, and lists what must never be renamed (storage keys, the `?sheet=` URL parameter, database names, fields in `js/content/sheets-data.js`), because saved progress and old links depend on them. No code was renamed in this step: renaming working code only for the word would risk those names for no reader-visible gain.

**Handbook updated:** README (Words).

**Checked here:** the counts in the table come from `git grep -ciw` on 17 November 2026. No code changed, so no test was run for this entry.

**Status:** on branch `arch/phase-5-layout`, not deployed.

## 2026-11-17 — Deploy waits for the browser checks

**Why:** the user decided that **deploy** should wait for **test-browser** once it passed on GitHub. It did, on run 43970504324 (both `test` and `test-browser` green).

**What changed:** `.github/workflows/ci.yml`: the `deploy` job has `needs: [test, test-browser]` (was `needs: test`). The `alert` job already lists its own needs and is unchanged.

**Handbook updated:** 07 (CI).

**Checked here:** run 43970504324 on GitHub passed both jobs. The new `needs` line has not run on `master` yet (not checked); a push to `master` is the first that will use it.

**Status:** on branch `ci/browser-gate`.

## 2026-11-16 — Browser checks made reliable on GitHub's runners

**Why:** after the merge to `master`, the `test-browser` job failed on GitHub with the same five checks on two runs (25 of 30), while all 30 pass on Windows. GitHub's runners draw WebGL in software and are slower, and the five checks used fixed waits.

**What changed:**

| Check | Failure on GitHub | Change |
|---|---|---|
| `verify_globe.mjs` | Clouds did not drift within 10 s of a drag; close satellite imagery never appeared; then, on the next run, a proof screenshot timed out after 30 s | Waits until the globe stops drawing before comparing the cloud offset. Waits up to 60 s (was 20 s) for each imagery patch, because each further zoom drops a half-loaded patch and starts a new one. Proof screenshots get 90 s and, if they still time out, are logged and skipped: they are pictures for people, not assertions. `settle()` waits until both the frame count and the cloud offset stop changing, because on a slow runner a frame already scheduled can still move the clouds after the count stops (the third GitHub run failed "clouds moved while idle" that way) |
| `verify_horizon.mjs` | "Greek factors still share a plate" | Waits for the gallery's timeline and for the plate to change after each click, instead of fixed sleeps of 3.5 s and 1.2 s |
| `verify_lesson_connectors.mjs` | `study.html` had not scrolled to `#sheet-article` after 2.5 s; on a later run it had scrolled but the article was still moving (`articleTop` 292) | Waits up to 30 s until the page has scrolled and the article's position has held for a second |
| `verify_hall_mural.mjs`, `verify_mobile_viewports.mjs` | Killed at the 240 s limit | 480 s limit, as for the globe |

- `tools/verify/run_browser_checks.mjs` takes a per-check `timeoutMs`. The `test-browser` job limit in `.github/workflows/ci.yml` is now 60 minutes (was 45).

**Handbook updated:** 07 (browser checks).

**Checked here:** on Windows, the three changed checks pass (`verify_globe.mjs`, `verify_horizon.mjs`, `verify_lesson_connectors.mjs`). On GitHub, the first version of these fixes passed 29 of 30; the one failure was the globe's screenshot timeout, fixed after it. The final run on GitHub is in the next entry.

**Status:** on branch `ci/browser-gate`.
## 2026-11-16 — Architecture plan, step 5.6: numbered database migrations

**Why:** 27 `tools/supabase-*.sql` files had no order in their names, are run by hand, and the order mattered. Only memory held it.

**What changed:**

- The 27 files moved to `db/migrations/` as `001-reviews.sql` … `027-human-pass-enforce.sql`. The order is the date git first saw each file; ties within a commit follow what the files say about each other. `db/migrations/README.md` lists every file with its old name, its first date and the reasons for the ties.
- **Which have run in production: not checked.** This session had no production database access. The README says so and names `tools/verify/verify_pending_migrations.mjs` as the check to run.
- **`db/` is never deployed.** Moving the SQL out of `tools/` would otherwise have published it: `tools/deploy-cloudflare-pages.ps1` now leaves out `db`, `_routes.json` routes `/db/*` through the middleware, and `functions/_middleware.js` answers 404 for paths under `/db/`. `verify_pages_deny.mjs` caught the missing route; `tests/unit/middleware.test.mjs` now asks for a migration file and expects 404. That test fails with the new middleware line removed and passes with it.
- References inside the SQL files and the tests that named the files by basename (`verify_insights.mjs`, `verify_workbench.mjs`) use the new paths.

**Handbook updated:** 03 (top level, never-deployed folders, `db/migrations/`, where a database change goes), 04 (row-level security source), 07 (migrations).

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180, every `npm test` script passes (after adding `/db/*` to `_routes.json`), and `npm run test:browser` passes 30 of 30.

**Status:** on branch `arch/phase-5-layout`, not deployed.

## 2026-11-16 — Architecture plan, step 5.1: the target folder layout

**Why:** a file's folder should say how far a change to it reaches, so any file can be found from the feature's name.

**What changed:**

- **JS.** `js/shared/` was split into `js/core/` (13 files every page needs to start: `core.js`, `sentry.js`, `cinema.js`, `consent.js`, `journey.js`, `auth-config.js` and its example, `auth.js`, `net.js`, `errors.js`, `ops.js`, `human-pass.js`, `terms.js`) and `js/features/` (9 reader-facing features used by two or more pages: `desk.js`, `desk-rows.js`, `analytics.js`, `reviews.js`, `progress-sync.js`, `study-sync.js`, `onboard.js`, `ui-sound.js`, `ui-click-sound.js`). `js/study/`, `js/gallery/`, `js/map/` and `js/home/` moved under `js/pages/` as `study/`, `gallery/`, `map/` and `index/`, next to each page's entry.
- **CSS mirrors JS.** `css/core/` (`cinema`, `consent`, `terms-gate`, `site`), `css/features/` (`desk`, `insight-card`, `reviews`, `onboard`, `account`), and `css/pages/<page>/`. The 23 numbered study parts are in `css/pages/study/parts/`, so `tests/unit/study-css.test.mjs` can still check that folder against `study.html`'s links.
- 125 files moved by the same one-pass script. Every file in `js/core/`, `js/features/`, `css/core/` and `css/features/` is loaded by two or more pages (the one exception is `auth-config.example.js`, a template no page loads).
- **Relative image paths.** `css/core/site.css` points at `../../assets/site/hall-bg.jpg` now. The script's first pass also rewrote seven `url(%23n)` fragment references inside inline SVG data URIs, which would have broken the noise filters; they were restored, and a check that every relative `url()` in `css/` resolves to a file found none missing.
- **Tests that named paths in other ways:** `tests/unit/sentry.test.mjs` built `js/shared/${name}` in a template string, `verify_css_minify.mjs` filtered on the folder name `study`, and `study-css.test.mjs` matched `css\/study\/` in a regular expression. Each now uses the new paths.
- `gallery.html`'s inline script names the gallery module, so its CSP hash was regenerated again.

**Handbook updated:** 03 (top level, pages and their scripts, the layout rule, inside `js/pages/`, where new work goes), and paths across 02, 04, 05, 06 and 07.

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180 (after the `sentry.test.mjs` path fix; before it, that file failed to load), every `npm test` script passes (after the CSP hash update and the `verify_css_minify.mjs` fix), and `npm run test:browser` passes 30 of 30. A check that every `js/` and `css/` path named in the pages, code and tests exists on disk found only synthetic test names.

**Status:** on branch `arch/phase-5-layout`, not deployed.

## 2026-11-16 — Architecture plan, step 5.4: lesson data in `js/content/`

**Why:** content editors and engineers worked in the same folders, and the map page loaded data from the study page's folder.

**What changed:**

- Into `js/content/`: `sheets-data.js`, the generated `sheets/` folder, `sheet-map.js`, `sheet-verify.js`, `sheet-glossary.js`, `glossary-enrichment.js`, `glossary-enrichment-overrides.json` (all from `js/study/`), `map-data.js` (from `js/map/`), `shelf-data.js` (from `js/home/`) and `covers.js` (from `js/shared/`). 21 files.
- The build tools (`build_study_sheets.mjs`, `build-shelf-data.mjs`, `build_glossary_enrichment.mjs`) write to the new paths, and `.gitattributes` marks the new `sheets/` folder as generated.
- **Bug in the move script, caught here:** a folder prefix followed by a letter (`js/study/sheets/sheet-0.js`) did not match, so eight files kept the old folder, among them `study.html`'s `data-sheet-*` attributes, the study entry and `tools/build_study_sheets.mjs`. They were rewritten with a second pass, and the script was fixed. A new check that every `js/` and `css/` path named in the pages, code and tests exists on disk found only synthetic test names afterwards.

**Handbook updated:** 03 (`js/content/`, `js/map/`, `js/home/`), and paths in 02, 05 and 07.

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180, every `npm test` script passes. `npm run test:browser` passed 29 of 30: `verify_study_page_load.mjs` matched the sitting files with an escaped pattern (`js\/study\/sheets\/`) that no path search finds. With that pattern updated, it passes alone, and the other 29 had passed in the same run.

**Status:** on branch `arch/phase-5-layout`, not deployed.

## 2026-11-16 — Architecture plan, step 5.3: page-only scripts out of `js/shared/`

**Why:** "shared" should mean loaded by two or more pages, so the folder tells you how far a change reaches. Three files there served one page each.

**What changed:**

- `js/shared/account.js` and `js/shared/mfa.js` → `js/pages/account/`; `js/shared/quiz-gate.js` → `js/pages/study/`. References rewritten by the same one-pass script as 5.2.
- Before the move, four test and tool files that named paths as separate segments (`path.join(root, 'js', 'shared', 'journey.js')`) were changed to one path string (`'js/shared/journey.js'`), so a path search finds them: `tools/verify-headers.mjs`, `tools/verify/_server.mjs`, `verify_hero_budget.mjs`, `verify_workbench.mjs`. (`tools/measure_baseline.mjs` matched the search but lists two folders, not a path, and was left alone.)
- Every other file in `js/shared/` is loaded by two or more pages (counted from what each page's tags and entry load).

**Handbook updated:** 03 (`js/shared/`), and paths in 02, 04 and 06.

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180, every `npm test` script passes, and `npm run test:browser` passes 30 of 30.

**Status:** on branch `arch/phase-5-layout`, not deployed.

## 2026-11-16 — Architecture plan, step 5.2: names that said the wrong thing

**Why:** two files were called `insights.js` (reader analytics and the moderator dashboard), so searches and error reports landed on the wrong one, and several names did not say what the file does.

**What changed:**

| Old | New |
|---|---|
| `js/shared/insights.js` | `js/shared/analytics.js` |
| `js/insights/insights.js` | `js/pages/dashboard/dashboard.js` |
| `js/insights/insights-format.js` | `js/pages/dashboard/dashboard-format.js` |
| `js/insights/sid-report.js` | `js/pages/dashboard/sid-report.js` |
| `js/pages/insights/main.js` | `js/pages/dashboard/main.js` |
| `js/gallery/app.js` | `js/gallery/gallery.js` |
| `css/app.css` | `css/gallery.css` |
| `css/notes.css` | `css/reviews.css` |
| `css/terms.css` | `css/terms-gate.css` |
| `css/insights.css` | `css/dashboard.css` |
| `tests/unit/insights-format.test.mjs` | `tests/unit/dashboard-format.test.mjs` |

- **How:** a script did the `git mv` and rewrote every reference to each full path, in one pass so no path was rewritten twice, across the pages, code, tests, tools and current docs. It skips history: `docs/archive/`, proof notes under `tools/review/`, this changelog and `architecture-baseline.md`, and the synthetic file names inside `verify_hash_release.mjs`. A search afterwards for each old file name split into path segments (`'js', 'insights', …`) found none.
- `gallery.html`'s inline script names the gallery module, so its CSP hash in `_headers` was regenerated (`verify_csp_hashes.mjs --write`).
- Global names are unchanged (`window.Insights`, `window.InsightsDashboard`, `window.InsightsFormat`): renaming them would touch every caller for no gain in findability.
- The page `insights.html` keeps its URL; its code folder is now `js/pages/dashboard/`, as the plan names it.

**Handbook updated:** 03 (pages and their scripts, `js/` by folder, the rename list), 04, 06 (file names).

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180, every `npm test` script passes (after the CSP hash update), and `npm run test:browser` passes 30 of 30.

**Status:** on branch `arch/phase-5-layout`, not deployed.

## 2026-11-16 — Sharing a sitting no longer throws; lint now catches undefined names

**Why:** `js/study/lesson-connect.js` read `isFree`, which no file defines since every sitting began to need a sign-in (`acd563e`). When the browser has no share sheet, "Share this sitting" threw a `ReferenceError` instead of copying the link or showing it. Found while turning the study files into modules.

**What changed:**

- `shareSitting` uses the sign-in wording in both branches ("Enrollment link copied. Recipients sign in on the cover." and "Share the home page so they can sign in: …"), which is what `isFree` false would have chosen.
- `.oxlintrc.json`: `no-undef` is on for `js/**/*.js`, with the browser environment and three declared globals (`sheetsData`, `timelineEpochs`, `L`). Across `js/`, those three and `isFree` were the only names it reported.
- With the old `lesson-connect.js` put back, lint fails with `'isFree' is not defined`; with the fix, it passes.

**Handbook updated:** 07 (lint).

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180, every `npm test` script passes, and `npm run test:browser` passes 30 of 30. No browser check covers the share fallback (not checked in a browser).

**Status:** on branch `arch/phase-4b-modules`, not deployed.

## 2026-11-16 — Architecture plan, step 4.5: every page loads one ES module entry

**Why:** pages listed up to 70 `<script>` tags, and the study page's files shared about 280 names through the global scope, so a missing or reordered tag broke the page and lint could not see which file used what.

**What changed:**

- **Entries.** `js/pages/<page>/main.js` for `index`, `study`, `map`, `account`, `insights`, `reviews`, `gallery` and `404`. Each imports, in the old order, every deferred `js/` script the page used to tag (20, 38, 17, 17, 14, 12, 12 and 10 imports). The page now has one `<script type="module">` in their place. Vendor files and the scripts that must run before parsing ends (`sentry.js`, `core.js`, `cinema.js`, `consent.js`, `book-open.js`) keep their tags. For every page, the set of `js/` files loaded is the same as before (compared with `tools/verify/_sources.mjs`, which now follows imports).
- **Study modules.** The 26 files split out of `study-app.js` became ES modules: `export` on each top-level declaration and `import` lines for what each file reads from the others. `tools/verify/verify_moved_functions.mjs` shows all 280 declarations have the same syntax trees as before.
- **State that crossed files.** A module cannot assign a name it imports. 28 `let` variables declared in `study-app.js` were assigned in another file. 23 had one writer and moved to it, unchanged (same check, 28 of 28 including the five below). Five were assigned in two files, so the other file now calls a setter: `setCurrentThemeIdx`, `setCurrentFontIdx`, `setFontAuto` (in `reading-settings.js`), `setSittingYearOverride` (`sitting-map.js`) and `setEndCardShownForSheet` (`sitting-guide.js`). Six assignments in `study-app.js` changed to setter calls; that is the only code change in this step that is not a move.
- **Load order.** `study-app.js` is the only study module the entry imports, and it imports the others in their old order, so every one finishes loading before `study-app.js` runs its start-up code. A check over the syntax trees found that the 25 other files hold only declarations, and that none of their initial values reads another file's names.
- **Strict mode.** Modules run in strict mode. The 73 imported scripts parse as strict code, and none has a function declared inside a block or a top-level `this`.
- **Globals kept.** `competency.js` and `workbench.js` call `window.showToast` and `window.navigateSheet`, which existed only because `study-app.js` was a classic script. The study entry now sets those two explicitly. Seven more study functions are put on `window` for the browser tests, on local hosts only.
- **Lint.** The `no-unused-vars` override for the study files is removed from `.oxlintrc.json`. Lint passes with no override.
- **Behaviour change:** on pages that load `onboard.js` (`index.html`, `study.html`), `insights.js` no longer shows its own profile card next to the onboarding questions. Its code always meant to skip it there; a classic-script timing gap had let it through. `verify_insight_cards.mjs` now shows the sitting pulse card instead, which tests the same thing (prompt card styles do not leak onto the Insights tab).
- **Tests.** `tools/verify/_sources.mjs` gains `pageScripts(page)` and `pageLoads(page, file)`, which follow module imports. `verify_desk`, `verify_insights`, `verify_scripture`, `verify_task_flow` and `verify_hero_budget` use `pageLoads` instead of searching the page HTML for a script path.
- **Found, not changed here:** `js/study/lesson-connect.js` reads `isFree`, which no file defines since the sign-in change (`acd563e`). Sharing a sitting by copying the link throws a `ReferenceError`. Fixed in the next commit.

**Handbook updated:** 03 (how scripts load, `js/pages/`, `js/study/`, where a study feature or page script goes), 07 (lint override removed).

**Checked here:** on Windows: lint exits 0 with no override, `npm run test:unit` passes 180 of 180, every `npm test` script passes, and `npm run test:browser` passes 30 of 30. The first full browser run failed `verify_insight_cards.mjs` (the behaviour change above); it fails 2 of 2 alone before the test change and passes after.

**Status:** on branch `arch/phase-4b-modules`, not deployed.

## 2026-11-16 — Architecture plan, step 4.4 finished: the rest of the gallery split

**Why:** the first part of 4.4 left the model cache, tour, study looks and panels in `js/gallery/app.js`, because they share variables with the scene.

**What changed:**

- Eight new modules in `js/gallery/`: `tour.js`, `study-looks.js`, `model-cache.js`, `hall-backdrop.js`, `model-loader.js`, `panels.js`, `dossier.js`, `explode.js`. Each took its functions together with the `let` variables only it assigns. `app.js` keeps the rest and is now 2,083 lines (from 2,654).
- **How the moves are safe:** an ES module can read another module's `let` (the binding is live) but not assign it. A script over the syntax tree chose each group so that nothing outside it assigns the group's variables and the group assigns nothing outside it, and found no assignment to any imported name afterwards. The new modules import what they read from `app.js` (`export` was added to 27 declarations there), so the modules form an import cycle. Nothing in the split-out files runs at load time, so the order of loading does not change behaviour.
- The camera helpers stay in `app.js`: twelve places there assign `cameraTween`.
- `tools/verify/verify_moved_functions.mjs` shows all 46 moved declarations have the same syntax trees. A first attempt failed it: the move script also stripped indentation inside multi-line template strings, which changes the strings. The script was fixed and the moves redone.
- **Cache fix, `tools/hash-release-assets.mjs`:** files in an import cycle were hashed from their own text only, so a change to one would have left the others' names unchanged though their contents changed. Under the one-year `immutable` cache, a returning browser could then load an old `app.js` that imports files no longer on the server. Each file in a cycle now gets a hash that also covers the whole cycle. `verify_hash_release.mjs` has a new check, which fails on the old tool and passes now.
- `tools/verify/verify_map_help.mjs` reads every gallery module, because the tour code it checks is now in `tour.js`.

**Handbook updated:** 03 (`js/gallery/`), 05 (fingerprinting of import cycles, root import paths).

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 180 of 180, every `npm test` script passes, and `npm run test:browser` passes 30 of 30, which includes the gallery checks (`verify_hall_mural.mjs`, `verify_horizon.mjs`, `verify_photo_y.mjs`). A staged hash run renamed all 11 gallery modules and rewrote every import between them.

**Status:** on branch `arch/phase-4b-modules`, not deployed.

## 2026-11-16 — Deleting an account clears its own parked changes

**Why:** the user decided that deleting an account should also remove that account's own stash keys from the device. Before, `baProgressStash:<id>` and `baStudySyncStash:<id>` for the deleted account stayed behind, waiting for an owner who no longer exists.

**What changed:**

- `js/shared/account.js`: `confirmDelete` reads the signed-in user's id before deletion and passes it to `clearSiteStorage(userId)`, which now also removes `baProgressStash:<id>` and `baStudySyncStash:<id>`. Other accounts' stashes are left alone. With no id, no stash key is removed.
- `tests/unit/account-delete-storage.test.mjs` (new): runs the real storage-clearing functions from `account.js` against fake storage. It fails 2 of 3 on the old code and passes 3 of 3 now.
- `privacy.html`: the storage table says deletion removes your own set-aside changes and keeps other accounts'.
- From `arch/phase-1-shared-helpers` up: `tools/storage-keys.mjs` marks the two stash prefixes `deleteOwnAccount`, and `tests/unit/storage-keys.test.mjs` checks that they match `OWN_STASH_PREFIXES` in `account.js`. Chapter 04's open question on this is replaced by the decision.

**Handbook updated:** 04 (personal data on the device).

**Checked here:** on `arch/phase-0-safety-net`, on Windows: lint exits 0, `npm run test:unit` passes 115 of 115, every `npm test` script passes, and `npm run test:browser` passes 29 of 29.

**Status:** committed on `arch/phase-0-safety-net`, merged upward. Not deployed.

## 2026-11-16 — Architecture plan, step 4.4: the gallery's data out of app.js

**Why:** `js/gallery/app.js` held 4,516 lines. About 1,700 of them were artifact data that no gallery state touches.

**What changed:**

- `js/gallery/artifact-registry.js` (new, 1,687 lines): `ASSET_REGISTRY`, `MUSEUM_NODES_DATA`, `nodeUnlocked`, `getNodeDataForAsset`, `MAP_YEAR_FOR_ASSET` and `artifactOrder`.
- `js/gallery/hall-art.js` (new, 190 lines): `HALL_BACKDROPS`, `WALL_FRAMES`, `createStoneReliefCanvas`, `createCelestialHaloTexture` and `ICONS`.
- `app.js` (now 2,654 lines) imports both with root paths. A staged run of `tools/hash-release-assets.mjs` rewrote both imports to the hashed names.
- `tools/verify/verify_moved_functions.mjs` shows all 11 moved declarations have the same syntax trees.
- **Not split:** the scene, the model cache, the tour and the study looks. Their functions read and assign the 37 top-level `let` declarations in `app.js` (counted by `grep -c "^    let "`). An ES module cannot assign another module's `let`, so moving them needs a shared state object, which is a code change, not a move. Left for a later step.

**Handbook updated:** 03 (`js/gallery/`, where a 3D artifact goes).

**Checked here:** on Windows: lint exits 0, `npm run test:unit` passes 176 of 176, every `npm test` script passes, and `npm run test:browser` passes 30 of 30. No gallery screenshot was compared by hand (not checked).

**Status:** on branch `arch/phase-4-scripts`, not deployed.

## 2026-11-16 — Architecture plan, step 4.3: pure helpers out of the one-function files

**Why:** code inside one large closure can only be tested through a browser. Pure helpers outside it get fast unit tests.

**What changed:**

| Feature | New helper file | Moved | Unit test |
|---|---|---|---|
| Map | `js/map/map-math.js` (`window.MapMath`) | 13 functions: distance, ring smoothing, tile zoom, year labels and periods, world pixels | `tests/unit/map-math.test.mjs` |
| Mind map | `js/study/mindmap-layout.js` (`window.MindMapLayout`) | 8 functions (`place`, `splitLines`, `coreFit`, `titleFit`, `nameLines`, `nameFit`, `arrowhead`, `connectorWord`) and the 17 world constants they read | `tests/unit/mindmap-layout.test.mjs` |
| Home shelf | `js/home/shelf-helpers.js` (ES module exports) | 11 functions: text cleaning, Roman numerals, colours, seeded random, line wrapping and fitting | `tests/unit/shelf-helpers.test.mjs` |
| Dashboard | `js/insights/insights-format.js` (`window.InsightsFormat`) | 9 functions: CSV escaping, numbers, percentages, durations, counts, dates, scores, quarter bounds | `tests/unit/insights-format.test.mjs` |
| Desk | `js/shared/desk-rows.js` (`window.DeskRows`) | 9 functions (row checks, clipping, dates, errors, email) and `TITLE_MAX`, `BODY_MAX` | `tests/unit/desk-reader-rubric.test.mjs` |
| Book reader | `js/study/book-reader-helpers.js` (`window.BookReaderHelpers`) | `clamp`, `classTokens`, `deckPx` | same file |
| Workbench | `js/study/workbench-rubric.js` (`window.WorkbenchRubric`) | `evaluateCapstoneRubric` | same file |

- Each classic helper file loads just before its feature: `map.html`, `study.html`, `insights.html`, and for `desk-rows.js` the eight pages that load `desk.js`. The mind-map layout loads with the page, because `mindmap.js` itself is fetched on demand. `shelf.js` imports its helpers with the root path `/js/home/shelf-helpers.js`; a staged run of `tools/hash-release-assets.mjs` rewrote that import to the hashed name.
- **How the moves were proved:** `tools/verify/verify_moved_functions.mjs` (new) compares the syntax tree of each named function or constant in the old file in git with the new file. All 73 declarations matched (13, 25, 11, 9, 11, 3 and 1). Its own test is `tests/unit/moved-functions.test.mjs`; it is listed in `NOT_IN_CI` in `verify_wiring.mjs` because it takes files on the command line.
- `verify_insights.mjs` and `verify_workbench.mjs` now load the helper file before the feature they test.
- Comments that described moved functions were dropped from the old files rather than left pointing at nothing.

**Handbook updated:** 03 (`js/` by folder, pages and their scripts, where a pure helper goes), 07 (scripts not in CI).

**Checked here:** on Windows, after the move: lint exits 0, `npm run test:unit` passes 176 of 176, every `npm test` script passes, and `npm run test:browser` passes 30 of 30. A first browser run caught a real fault: `mindmap.js` still read `KX`, which had moved, so the study page threw `KX is not defined`. It now reads `KX` from `window.MindMapLayout`, and a `no-undef` lint pass over the 14 changed files found no other missing name.

**Status:** on branch `arch/phase-4-scripts`, not deployed.

## 2026-11-16 — Architecture plan, Phase 4 (steps 4.1 and 4.2): study-app.js split

**Why:** `js/study/study-app.js` held 6,273 lines and nearly every study-page feature in one scope.

**What changed:**

- **4.1** The diagram renderers moved to `js/study/diagrams/`: `cite.js`, `chain.js`, `comparison.js`, `table.js`, `flow.js`, `timeline.js` and `fullscreen.js`.
- **4.2** Eighteen features moved to their own files in `js/study/`: `story.js`, `quiz.js`, `read-along.js`, `focus-timer.js`, `reading-settings.js`, `references.js`, `horizon.js`, `sitting-map.js`, `sitting-guide.js`, `lesson-connect.js`, `toc.js`, `strongs.js`, `study-guide.js`, `scroll-place.js`, `sheet-book.js`, `instruments.js`, `spine.js` and `study-modules.js`. The largest is `story.js` at 784 lines.
- `study-app.js` is now 1,198 lines: the controller holds state, start-up and `loadSheet`. The start-up block alone is 271 lines, so the plan's target of about 800 is not yet met.
- **How the moves were done:** `study-app.js` declares everything at the top level of a classic script, so its functions were already page globals and still are. Only function declarations, and constants whose values read nothing from `study-app.js`, were moved; nothing runs earlier than before. The new files load before `study-app.js`. For each of the three moves, the top-level statements before and after have the same syntax trees, and those left in `study-app.js` keep their order.
- The full-screen diagram shell had a fourth focus trap, missed in Phase 1. It now uses `SiteCore.trapFocus` (separate commit).
- Tests that searched `study-app.js`'s text now search every `js/study` script `study.html` loads, through `tools/verify/_sources.mjs`. The storage-key test resolves constants across files and includes files not yet committed.
- **Lint:** the unused-variable rule is off for these files until step 4.5, because functions shared across files look unused to lint. Recorded in chapter 07.
- Test-only: a mind-map check retried a scroll that raced the sitting load's own scroll reset. It failed 1 of 7 runs, and the same check on the code before the move passed 3 of 3, so the race was not ruled out as new.

**Handbook updated:** 03 (`js/study/`, `js/study/diagrams/`, where a study feature goes), 07 (lint override).

**Checked here:** after each move, on Windows: lint exits 0, `npm run test:unit` passes 132 of 132, every `npm test` script passes, and `npm run test:browser` passes 30 of 30. The one exception was the mind-map race above, after the first batch.

**Not done in this phase:** 4.3 (pulling pure helpers out of the one-function files), 4.4 (splitting `js/gallery/app.js`), 4.5 (ES modules).

**Status:** on branch `arch/phase-4-scripts`, not deployed.

## 2026-11-16 — Architecture plan, Phase 3: the study stylesheets

**Why:** `css/study-page.css` held 8,775 lines for some twenty features, and four scripts injected more CSS at run time, where a search of `css/` could not find it.

**What changed:**

- **3.1** `css/study-page.css` is cut at rule boundaries into 21 files in `css/study/` (`01-article.css` … `21-timeline.css`), linked by `study.html` in number order. Features were interleaved in the old file (chain-diagram rules, for example, appear in five places), so the cut keeps file order rather than gathering each feature into one file: moving rules across each other could change the cascade. Each file is named for what dominates it. `tools/verify/verify_equivalence.mjs` shows the 21 files, joined in link order, have the same rule list as the old file in git. `tools/minify-release-css.mjs` now walks subfolders. Without that, the parts would have shipped unminified. `verify_css_minify.mjs`, `verify_scripture.mjs`, `verify_workbench.mjs` and the Tailwind content list read the new folder. `tests/unit/study-css.test.mjs` (new) keeps `study.html`'s links in step with the folder.
- **Bug fixed on the way (separate commit):** the reader prompt cards (sitting pulse, profile) and the study page's Insights tab both use the class `insight-card`. Once a prompt had shown, its injected rules turned the tab's three cards into 352 px fixed boxes stacked at the top of the screen; this was seen in a browser before the fix. The prompt rules now match only `body > .insight-card`, with `:where()` so their specificity is unchanged. `tools/verify/verify_insight_cards.mjs` (new, in CI) fails on the old code and passes now.
- **3.2** No script creates a `<style>` element any more:
  - The prompt card styles are now `css/insight-card.css`.
  - The sitting celebration is `css/study/22-celebrate.css`, and the term page is `css/study/23-term-page.css`.
  - The loading bar's keyframes are in `18-scripture-and-loading.css`.
  - Each new file is linked last in the head, where the injected tags used to land, and every moved selector is scoped to its own feature.
  - `js/study/book-open.js` sets its per-sitting values as custom properties on `<html>` and removes them when the animation ends.
  - A before/after browser check matched the eight book-open values (including escaped quotes), their removal afterwards, 16 computed properties on three term-page elements, and the prompt card, its title and its save button.
- **3.3** `docs/engineering/important-inventory.md` and `tools/count_important.mjs`: the 314 `!important` declarations grouped by cause. Nothing was reduced.

**Handbook updated:** 03 (`css/study/`, `css/insight-card.css`), 05 (minification of subfolders, the number of stylesheets), 06 (no injected styles, scoped shared class names, `!important`), README (inventory), new `important-inventory.md`.

**Checked here:** on the Phase 3 branch after 3.2, on Windows: lint exits 0, `npm run test:unit` passes 132 of 132, every `npm test` script passes, and `npm run test:browser` passed 29 of 30. The one failure was the idle-globe check, a test race fixed on the Phase 0 branch. That fix passed 3 of 3 afterwards and is merged here.

**Not checked:** the effect of 23 stylesheets on the study page's first paint; the sitting celebration's styles in a browser (no check opens it); the Linux CI run for this branch.

**Status:** on branch `arch/phase-3-css`, not deployed.

## 2026-11-16 — Architecture plan, Phase 2: dead code and old papers

**Why:** Code that cannot run, rules that cannot match, and old papers beside the handbook all send a reader down false paths.

**What changed:**

- **2.1** `js/study/study-app.js`: `studyMap` was set to `null` and never assigned. It is removed, with its three branches (in the epoch change, `pulseMapYear()` and `selectEmpire()`).
- **2.2** 378 CSS rules deleted: 291 in `css/site.css` (mostly the old home page: `dash-*`, `hero-*`, `reel-*`), 48 in `css/terms.css` (the old email sign-in and terms overlay) and 39 in `css/map.css`. 27 selector lists lost only their dead selectors (13, 5 and 9). A rule went only if every selector in it named a class found in no page, script, vendor file or JSON file, **and** browser CSS coverage never used it. Coverage covered 13 pages, signed in and out, at 1440 and 390 px, and all four study themes. As a control, the same run marked 57 of 523, 24 of 113 and 195 of 380 rules as used. Vendor and state classes (`leaflet-`, `gm-`, `is-`, `has-`) were kept even when unreferenced, because libraries and state code build them at run time. The files shrank from 2,373 to 954 lines (`site.css`), 724 to 411 (`terms.css`) and 1,782 to 1,582 (`map.css`).
- **2.3** The 33 legacy sitting scripts moved to `tools/legacy/` (the user chose moving over deleting). The `patch_sheet*` scripts now find the repository root one level higher.
- **2.4** `FIX-PLAN.md` and `fix-plan/` removed, and their lint ignore with them. **`_mig/` was removed and then restored.** The plan called it finished work, but it is the diagram source: `tools/diagrams/merge-specs.mjs` builds the diagrams in `sheets-data.js` from `_mig/specN.json`, and `verify_flow.mjs` reads it. The reference search before the removal had its output cut short and missed these. CI caught it (`verify_flow`: no such file `_mig/spec4.json`). `validate-specs` reports 46 specs and no problems after the restore.
- **2.5** The 27 loose papers in `docs/` moved to `docs/archive/`. Each is named with the date it was written: the date in its old name, or else its first commit. References in the handbook, tests and tools are updated. Past changelog entries keep the old paths, because they record where the files were. `verify_rate_gate.mjs` now checks the account budget in chapter 04's table, not in the archived paper; with the table changed to 30 it fails. The Cursor complexity skill no longer asks for the archived paper to be updated.

**How 2.2 was checked visually:** screenshots of 10 pages, before and after, signed in and out, at two widths, with animation off and canvases hidden. 25 of 40 pairs were pixel-identical. Every other difference was traced:
- The gallery differed in one run and was identical in the next (3D timing).
- The map's 30–80 px difference and a privacy-page difference also show when the old version is compared with itself.
- The phone home page, signed in, differed in the rotating readers' note (`#shelf-notes-text`) and was identical when captured again.
- 9 full-page screenshots failed on both sides; not investigated further.

**Handbook updated:** 03 (`tools/legacy/`, `docs/archive/`, `_mig/`), 07 (complexity ceiling source), README (where old papers live).

**Checked here:** on the Phase 2 branch, on Windows: `npm run lint` exits 0, `npm run test:unit` passes 130 of 130, every `npm test` script passes, and `npm run test:browser` passes 29 of 29.

**Not checked:** the Linux CI run for this branch; the nine failed full-page screenshots.

**Status:** on branch `arch/phase-2-cleanup`, not deployed.

## 2026-11-16 — Architecture plan, Phase 1: one copy of each shared helper

**Why:** Small helpers had been copied from file to file and had drifted apart. There were 14 HTML escapers, and 8 of them did not escape `'`. There were 4 local-host checks (they decide when the local test sign-in is honoured), 3 different focus traps, and the sign-in reads were copied into 10 files. A fix to one copy never reached the others.

**What changed:**

- `js/shared/core.js` (new): `escapeHtml`, `isLocalDevHost`, `currentUser`, `signedIn`, `authClient`, `focusableIn` and `trapFocus` on `window.SiteCore`. It loads first, without `defer`, on every page except the `shelf.html` redirect. It reads `ScrollAuth` when called, not when loaded, because `journey.js` and `human-pass.js` load before `auth.js`. That load order is why the plan's "put it in `auth.js`" was not followed.
- 32 local copies in 21 files now call `window.SiteCore` and keep their names, so no call site changed: 13 escapers, 5 `signedIn`, 4 `currentUser`, 7 client getters and 3 `isLocalDevHost`. The inline escape at `study-app.js:258` calls `SiteCore.escapeHtml` directly.
- `js/shared/insights.js`: its local-host check also counted `*.local` hosts for analytics. It is now `analyticsOffHost()`: the shared check plus `*.local`, as before.
- One focus trap for `task-flow.js`, `term-overlay.js` and `mindmap.js`. **Behaviour change:** the three now agree. Tab wraps at the first and last visible control, and focus that has left the dialog is brought back. The mind map now includes form fields, and controls inside hidden panels are skipped.
- `tools/storage-keys.mjs` (new) lists 61 storage keys and prefixes, with which ones sign-out and account deletion clear. `tests/unit/storage-keys.test.mjs` checks it against the code, `privacy.html`, `PERSONAL_KEYS` and `SITE_KEYS`. **Decision:** the plan asked for constants in the code instead of typed strings. A mistyped constant is `undefined`, and `localStorage.getItem(undefined)` silently uses the key `"undefined"`, so constants alone would not catch the typo the plan worries about. The test does: a mistyped key fails it and names the file. The 212 storage calls were left as they are.
- `privacy.html`: seven keys the site already stored were missing from the storage table (three read-aloud settings, `daniel-shelf:last`, `scroll_section`, `cmap-key-open`, `cmap-globe-intro`). They are added to the preferences row, and the effective date is now 16 November 2026.
- Tests that load browser files in a Node sandbox now load `core.js` first, as a page does: `tests/unit/audit-fixes`, `human-pass`, `mfa-card`, `sentry`, `sid-report`, `state-fixes`, and `tools/verify/verify_insights.mjs`.
- `tests/unit/core.test.mjs` (12 tests) and `tests/unit/storage-keys.test.mjs` (6 tests).

**Handbook updated:** 03 (`core.js`, `tools/storage-keys.mjs`, where new work goes), 04 (one copy of each check, the storage-key test, an open question), 06 (focus trap).

**Also in this change (test scripts only):** `tools/verify/verify_mindmap_fullscreen.mjs` checked the reference row for its `is-hit` mark, which `study-app.js` removes after 1.8 s (line 4406). Under load the check ran later than that and failed 2 of 50 assertions. It now records the row the moment it is marked. A comment audit removed six comments that only restated empty `catch` blocks in `verify_book_reader.mjs`, `verify_mindmap.mjs` and `verify_mindmap_fullscreen.mjs`.

**Checked here:** `npm run lint` exits 0. `npm run test:unit` passes 130 of 130 (18 new). Every script in `npm test` passes, run one at a time. `npm run test:browser` on Windows: 28 of 29; the one failure (`verify_mindmap_fullscreen`, the timing race above) then passed 50 of 50 assertions three times in a row after the fix. Each new guard was made to fail on purpose: a mistyped `'daniel_historicist_mastry'` in `competency.js` failed the storage-key test and named the file, and removing `baDeskReceipts` from `PERSONAL_KEYS` failed it too.

**Not checked:** a full `npm run test:browser` run after the timing fix; CI on GitHub for this branch; a screen-reader pass of the new focus trap.

**Status:** on branch `arch/phase-1-shared-helpers`, not deployed.
## 2026-11-16 — Browser checks hardened for CI

**Why:** On GitHub's Linux runner, 22 of 29 browser checks passed. The failures were timing: scripts gave their own server 6 s to start, slept a fixed 1.6 s before talking to Chrome, and waited 12.5 s for a 3D model or 15 s for globe pins under software rendering. One check (`verify_mindmap_fullscreen`) raced a 1.8 s highlight.

**What changed:** `run_browser_checks.mjs` passes its server to every script as `BASE` and prints 30 lines of a failure. `_server.mjs` gains `cdpTargets()`. Eight Chrome-driven scripts use `BASE` when given and `cdpTargets()` instead of a fixed sleep. Longer limits that cost nothing when the page is fast: `verify_hall_mural` 40 s per artifact, `verify_globe` 45 s for pins, `verify_horizon` polls the hover card for up to 5 s. `verify_mindmap_fullscreen` records the reference row when it is marked.

**Handbook updated:** 07.

**Second CI round:** 26 of 29 passed on Linux. `verify_hall_mural` launched Chrome with `--use-angle=d3d11`, a Windows-only graphics backend, so the gallery had no WebGL on Linux; `_server.mjs` now has `webglFlags()` (Direct3D on Windows, SwiftShader elsewhere). `verify_horizon` failed because the Linux browser reports `(hover: none)`, and `showHorizonFloat()` in `js/study/study-app.js` deliberately shows no hover card on such devices; the check now expects the card to open where hover exists and to stay hidden where it does not. `verify_globe` now scrolls up to three times before giving up on close satellite imagery, and reports the globe's state if it still fails. On Windows these three passed 3 of 3 afterwards; not checked yet on Linux.

**Checked here:** on Windows, the eight changed scripts through the runner: 7 of 8 at first; `verify_globe` then failed twice more and passed after two stray local `server.py` processes from earlier runs were stopped, so the failures are put down to those processes. Not checked: why a stray server made the globe fail. Not checked yet: the Linux CI run.

**Status:** on branch `arch/phase-0-safety-net`, pushed.

## 2026-11-16 — Architecture plan, Phase 0: browser checks repaired

**Why:** Phase 0 left 10 browser checks quarantined. The first CI run on GitHub then showed 3 of the 20 in-CI checks failing on Linux. "Fix all the problems" was the request.

**What changed:**

- `tools/verify/_server.mjs`: new `signedInScript()` (the local test sign-in, consent, onboarding and terms in one place, with `TERMS_VERSION` read from `js/shared/journey.js`), `QA_MOCK` and `chromePath()` (`CHROME_PATH`, then an installed Chrome on Windows, Linux or Mac, then Playwright's Chromium). Eight Chrome-driven scripts now use `chromePath()` instead of their own Windows-only list.
- Nine quarantined checks fixed in the scripts, each because the site had changed on purpose: `verify_cp07`, `verify_flow`, `verify_lesson_connectors`, `verify_map`, `verify_medal_art`, `verify_mindmap`, `verify_mindmap_fullscreen`, `verify_mobile_viewports`, `verify_theme`. The table in chapter 07 gives the change and the fix for each.
- `verify_book_reader`: no longer injects a second copy of the reader, counts checkpoint plates, passes checkpoints before walking the book, ignores buttons inside hidden panels, and has a new check (M2.0) that an unanswered checkpoint holds the book. It stays quarantined for its timing and geometry checks.
- `verify_globe`: prints WebGL support, the renderer and page errors when the globe pins do not appear.
- `tools/verify/verify_live_inserts.mjs` deleted (obsolete, and it posted to the production database).
- `run_browser_checks.mjs`: 29 checks in CI, 1 quarantined.

**Handbook updated:** 07 (browser checks rewritten).

**Checked here:** `npm run test:browser` on Windows: 26 of 29 in one full run; the 3 that failed there (`verify_horizon`, `verify_lesson_connectors`, `verify_mindmap_fullscreen`) then passed 3 of 3. The first two had failed because a bug in the first `chromePath()` (single backslashes in the Windows paths) sent them to Playwright's Chromium instead of the installed Chrome; that is fixed. Every other check on the list passed in the full run.

**Not checked:** a CI run with these changes; `verify_mindmap_fullscreen` failed 2 of 50 assertions once under the full run and passed alone, so it may be timing-sensitive; why `verify_horizon` and `verify_lesson_connectors` fail under Playwright's Chromium on Windows.

**Status:** on branch `arch/phase-0-safety-net`, pushed, not deployed.

## 2026-11-16 — Architecture plan, Phase 0: the safety net

**Why:** The architecture improvement plan starts with checks, so every later move can be proved safe. 34 `tools/verify/verify_*.mjs` files were not run by anything, and a stale generated file would ship without a failing test. No site code changed in this step.

**What changed:**

- `package.json`: `npm test` now ends with `node tools/build_study_sheets.mjs --check`, `node tools/verify/build_glossary_enrichment.mjs --check` and `node tools/verify/verify_wiring.mjs`. New script `npm run test:browser`. New dev dependency `acorn` (^8.19.0, lockfile updated, no install scripts), used to parse JavaScript.
- `tools/verify/build_glossary_enrichment.mjs`: new `--check` mode. It compares the committed `js/study/glossary-enrichment.js` with what the overrides would produce, ignoring Windows line endings.
- `tools/verify/verify_wiring.mjs` (new): fails when a `verify_*.mjs` file is neither run by a script nor listed with a reason.
- `tools/verify/run_browser_checks.mjs` (new): starts one site server and runs 20 browser checks. 10 known-failing checks are kept in a `QUARANTINED` list with the reason for each; `--include-quarantined` runs them.
- `.github/workflows/ci.yml`: new `test-browser` job. **deploy** does not wait for it yet.
- `tools/verify/verify_equivalence.mjs` (new), with `tests/unit/equivalence.test.mjs` (11 tests): compares two folders or git revisions by JavaScript syntax tree and by CSS rule list.
- `tools/measure_baseline.mjs` (new) and `docs/engineering/architecture-baseline.md` (new): file sizes, function lengths and duplicate function names, taken today.
- Browser scripts fixed because the site now shows a cookie dialog and an onboarding dialog: `verify_readalong`, `verify_story_layers`, `verify_story_mobile`, `verify_story_reader`, `verify_story_themes` (they pass now). `verify_book_reader`, `verify_flow`, `verify_mindmap` and `verify_mindmap_fullscreen` got the same lines and still fail for other reasons.
- `tools/verify/verify_workbench.mjs`: two stale assertions updated (the survey grant lines in `tools/supabase-progress.sql`, and the `save_exhibit_progress` call in `js/shared/progress-sync.js`).
- `verify_live_inserts.mjs` is obsolete (it expects production to accept a guest insert; production now answers 400 `human_check`). It is listed as not run in CI and not deleted.

**Handbook updated:** 07 (scripts, tests, browser checks, CI, the equivalence check), 03 (new files in `tools/`), README (index), new `architecture-baseline.md`.

**Checked here:** `npm run lint` exits 0. `npm run test:unit` passes 112 of 112 (101 before, 11 new). `npm test` passes, including the three new guards. `npm run test:browser` passes 20 of 20. Each new guard was shown to fail on purpose and pass again: an unwired file, a file in both lists, and a changed generated file. `verify_equivalence.mjs` found a real difference between `git:HEAD` and the working tree in `css/study-page.css`.

**Not checked:** the `test-browser` job on GitHub (Linux); whether the 10 quarantined checks fail on a clean `master` (the run included uncommitted local edits); the screenshot set in the baseline.

**Status:** on branch `arch/phase-0-safety-net`, not committed, not deployed.

## 2026-11-16 — Comment bloat removed

**Why:** The comment bloat assessment found 160 KB of comments, 78% of it in three files. Much of it was build history, agent notes and essays, and seven comments were already wrong. JavaScript and HTML comments ship to every reader.

**What changed:**

- Dead code removed: the empty `ensureStudyMap()` and its two calls (`js/study/study-app.js`), and the `.mm.is-compact .mm .mm-text` rule, which could never match (`css/study-page.css`).
- 159 comments deleted: 83 section banners, 41 label comments in `study.html` and 1 in `index.html`, 31 lines in `js/study/study-app.js` that restated the code (including the wrong "538 A.D. & 1844" note), 2 history notes in `css/study-page.css`, and 1 dated line in `js/shared/journey.js`.
- 111 comments cut to the rule they hold: 46 in `js/study/mindmap.js`, 39 in `css/study-page.css`, 18 in `js/study/study-app.js`, and one file header each in `net.js`, `ui-sound.js`, `ui-click-sound.js`, `audio-orb.js`, `card-min.js`, `term-overlay.js`, `book-reader.js` and `journey.js`. Spec codes (C1–C21, §), prototype and agent notes are gone.
- Fixed: the contradicting scale figure in `mindmap.js` (now 0.88 throughout), three comments that pointed to `study.html` for styles in `css/study-page.css`, and the comment for a chime that no longer exists (`study.html`).
- 19 files changed in all.
- Result: 1,168 comments down to 1,009, and 159.6 KB down to 108.3 KB. Comments of 400+ characters: 63 down to 4; the longest is now 675 characters (was 3,246). The site's own JS is 26 KB smaller raw and 7.7 KB smaller after Brotli; the study page's scripts are 7.3 KB smaller after Brotli.

**Checked here:** every changed JS file parses to the same syntax tree as before. Every CSS file has the same rules and declarations, apart from the one dead rule. Every HTML page is identical once comments are removed, with byte-identical inline scripts. `verify_csp_hashes.mjs` passes (8 hashes), `oxlint` reports 0 warnings and 0 errors before and after, `lint-inline-scripts.mjs` and `verify_css_minify.mjs` pass. No verifier in `tools/verify/` reads any removed text. `npm test` and the Playwright suites were not run (they need the full repo and a browser).

**Not done:** `studyMap` in `js/study/study-app.js` is set to `null` and never reassigned, so the three `if (studyMap)` branches are also dead. They were left for a separate change.

**Handbook updated:** 05 Performance (JS and HTML ship unminified, with their comments), 06 UI (full-screen mechanism, layer order, comment rule).

**Status:** not committed, not deployed.

---

## 2026-11-15 — Theological audit fixes (lesson text)

**Why:** `docs/THEOLOGICAL-AUDIT-2026-11-15.md` flagged 22 items. Each was checked against the lesson source. All 22 were real problems and all were fixed; three of the audit's supporting details were wrong (recorded at the end of the audit file). Most were contradictions between two parts of the course, quiz feedback that answered the wrong option, or broken card markup.

**What changed:**

- `js/study/sheets-data.js` (the source every sitting is built from): Sittings 0, 1, 2, 3, 4, 5, 6, 8, 9, 10 and the 538 A.D. horizon card. Seven quiz feedback lines were rewritten (Sitting 1 Q1 and Q5, Sitting 4 Q1, Sitting 5 Q3, Sitting 8 Q4, Sitting 10 Q1 and Q3). Answer slots and the answer key are unchanged.
- `js/study/sheets/index.js` and `sheet-0.js` to `sheet-10.js` (not 7): rebuilt with `node tools/build_study_sheets.mjs`. `--check` passes.
- Sittings 4 and 8: the INTERPRETATION card was nested inside the CHRIST card. Both are now separate cards, interpretation first, as in the other sittings.
- `js/study/sheet-glossary.js`, `js/study/glossary-enrichment-overrides.json`: Alcázar, Jehoiakim's third and fourth year, zeroim, dispensationalism, Clovis and 508, tamid, little horn. Also removed the "History: " label from 41 short glossary definitions, where it showed to readers.
- `js/study/glossary-enrichment.js`: rebuilt with `node tools/verify/build_glossary_enrichment.mjs`.
- `js/study/sheet-verify.js`, `js/study/sheet-map.js`, `js/study/workbench.js`: the same corrections where they repeat.
- Not changed: `tools/supabase-quiz-integrity.sql`. No answer index moved, so the database key needs no migration.

**Checked here:** `build_study_sheets.mjs --check` passes. All 55 quizzes keep one blank feedback slot and aligned options. No level card is nested. No forbidden brand names in the edited files. Changed files parse. `npm test` was not run (the full repo was not available here).

**Handbook updated:** none. This changes lesson wording only, not pages, files, security, performance, UI components, or tooling.

**Status:** committed, pushed to `master`, and deployed to Cloudflare Pages.

---

## 2026-11-15 — Sign-in required from the first sitting

**Why:** You asked that the study need a sign-in from the start. Until now guests could read the Prologue, Daniel 1 and Daniel 2 without an account.

**What changed:**

- `js/study/study-app.js`: new `gateStudyForMembers()` runs first. It hides the page, waits for the session (`requireMember()`), and sends a guest to `account.html?next=study.html…`. A member sees the page as soon as the session is known. The share text no longer says "No sign-in needed".
- `js/shared/journey.js`: `FREE_THROUGH` is now `0`, so a new member starts with the Prologue and opens each later sitting by completing the one before. A guest's lock message for any sitting now asks them to sign in. `maxOpenSheet()` still answers 0 for a guest; this lets the study page draw the Prologue while the session is restored, instead of refusing a member who is not yet known.
- `js/home/shelf.js`: `can()` returns false for a guest (unless `previewAllContent()`), so all eleven volumes show as locked and lead to the account page. The 3D room now waits for `ScrollAuth.ready()` before it is built, so a member's open books are not drawn dimmed.
- Copy: `account.html` (lead, terms summary, "Signing in" section), `js/shared/account.js` (lead for signed-out readers), `terms.html` ("Signing in" replaces "The free sittings and sign-in"), `privacy.html` (the "without an account" card), `study.html` (access panel line).
- Tests: `tools/verify/verify_insights.mjs` now expects the new account wording. `tools/verify/verify_portal_and_hubs.mjs` checks that a guest sees every volume locked and is redirected with `next` kept, then signs in with the local QA session and checks that only the Prologue is open, and that Daniel 1 opens once the Prologue is complete.
- `tests/unit/human-pass.test.mjs`: the test pass expired at a fixed time (14 November 2026 02:00), so unit test 20 failed on every run after that and the CI `test` job, which the deploy job needs, could not pass. The expiry is now two hours after the test starts.
- Not changed: `TERMS_VERSION` (6) and the effective dates. You chose not to ask readers to accept the terms again.
- Not checked: scripts outside `npm test` that open `study.html` as a guest (for example `verify_cp07.mjs`, `verify_lesson_connectors.mjs`, `verify_story_reader.mjs`) will now be redirected and need a `baQaMockSession` before they are run again.

**Handbook updated:** 01 Overview, 02 How it works, 04 Security, 06 UI, 07 Develop, test, release.

**Status:** committed; CI deploys it on push to `master`.

---

## 2026-11-13 — Legal pages match the code

**Why:** A check of the site against a launch legal checklist found three sentences in the terms and privacy policy that no longer matched the code.

**What changed:**

- `terms.html`, "Your account": dropped the advice to choose and change a password. Sign-in is Google only, so the text now asks readers to keep their Google account secure.
- `terms.html`, "Third-party services": the human check is described as running before a guest's study activity is saved, not "at sign-in". This matches `js/shared/human-pass.js`.
- `privacy.html`, "Your rights": objection now names legitimate-interest uses (error reports, abuse protection). Study events rely on consent (the lawful-basis table), so the text points to Cookie settings to withdraw it.
- Not changed: the terms effective date and `TERMS_VERSION` (6, `js/shared/journey.js`). These are corrections, not new obligations, so readers are not asked to accept again.

**Open from the same check (not done):** Google Fonts load from Google before consent; no written breach procedure; no third-party licence notices file; processor agreements not checked.

**Handbook updated:** 04 Security.

**Status:** not committed, not deployed.

---

## 2026-11-13 — Guest human check (Turnstile)

**Why:** You asked for real bot protection. Any script with the public key could write guest study events and surveys; only rate limits stood in the way. Turnstile only protects anything when a server checks it.

**What changed** (gated plan `FIX-PLAN.md`; `gate.js pre` RESULT: PASS 39/39, `apply.js` applied 26 edits to 16 files, 4 new files, `gate.js post` RESULT: PASS 57/57)

- New `js/shared/human-pass.js`, loaded on all 8 pages after `ops.js`. Guest flushes in `js/shared/insights.js` and `js/shared/ops.js`, and guest surveys, wait for a pass.
- `functions/_middleware.js`: new `/__human-pass` route; `_routes.json` routes it.
- New `tools/supabase-human-pass.sql` (pass table, key table, grant and check functions) and `tools/supabase-human-pass-enforce.sql` (two triggers).
- `_headers`: Turnstile allowed again in `script-src` and `frame-src`, because it is now used. `tools/verify-headers.mjs` requires it.
- `js/shared/auth-config.js`: new site key `0x4AAAAAAF_kupAyw6i2kALC` (a new Turnstile widget made today). This one-line change was made after the gate, outside the plan.
- `privacy.html`: Turnstile named under Cloudflare; new `baHumanPass:<ID>` session key listed.
- `tools/security/run_penetration_audit.mjs`: PT-19 and PT-20 now expect `human_check`; new PT-23.
- New `tests/unit/human-pass.test.mjs` (17 tests). The gate caught all 15 planned mutations and all 24 tampers.
- Tested: `npx oxlint` exit 0; `npm run test:unit` 101 of 101; `npm test` exit 0, including "csp policy: 7 pages load under the _headers policy with nothing blocked".
- Live database, 13 November 2026: `tools/supabase-human-pass.sql` run ("Success. No rows returned"). Read-only check: both tables exist with row-level security on; `anon` cannot read either; `anon` can call the grant, `authenticated` cannot; no enforcement triggers yet.

- You stored the hash of `HUMAN_PASS_KEY` in `exhibit_edge_keys` (read-only check: 1 key, 64-character hash). Deployed as `a92ae2d` (CI: test, deploy, smoke success). Live: `/__human-pass` answered 403 to a fake token (so both Cloudflare secrets are set) and 400 to no token.
- A real guest visit in a private window got a pass (12 hours) and its `sitting_start`, `onboarding` and `scroll_depth` events were stored under the same guest id. Turnstile passed without showing a widget. A headless test browser was held at the challenge, as expected.
- You ran `tools/supabase-human-pass-enforce.sql`. Read-only check: `exhibit_events_human_pass` and `exhibit_surveys_human_pass` exist and are enabled, next to the rate-gate triggers.
- `npm run test:security`: 23 passed, 0 failed, including PT-19, PT-20 and PT-23. Afterwards, 0 `pen` events, 0 `pen` surveys and 0 `pen` passes in the database.

**Handbook updated:** 03, 04, 07.

**Status:** committed, pushed, deployed, and enforced in the live database.

---

## 2026-11-13 — Stricter popup isolation and no unused Turnstile host

**Why:** Two gaps from `docs/SECURITY-ASSESSMENT-OWASP.md` (G4, G5) that needed your decision; you chose to apply both.

**What changed**

- `_headers`: `Cross-Origin-Opener-Policy: same-origin` (was `same-origin-allow-popups`). The CSP no longer allows `https://challenges.cloudflare.com`: removed from `script-src`, and `frame-src` is now `'none'`.
- `tools/verify-headers.mjs`: checks the new values. Two mutations were caught (old COOP value; Turnstile back in `frame-src`).
- `docs/SECURITY-ASSESSMENT-OWASP.md`: G4 and G5 marked fixed (F5, F6).
- Tested: `npx oxlint` exit 0; `npm run test:unit` 84 of 84; `npm test` exit 0, including "csp policy: 7 pages load under the _headers policy with nothing blocked".

**Handbook updated:** 04.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-13 — OWASP security assessment and supply-chain fixes

**Why:** You asked for the site to be assessed against the OWASP Cheat Sheet Series, and for clear gaps to be fixed.

**What changed**

- New `docs/SECURITY-ASSESSMENT-OWASP.md`: 23 points that meet the guidance, 4 gaps fixed, 7 left open with reasons (one medium: sign-in tokens in `localStorage`), and 6 things not checked. Live checks were read-only.
- `.github/workflows/ci.yml`, `db-backup.yml`, `health.yml`: `persist-credentials: false` on all 6 checkouts.
- New `.github/dependabot.yml`: weekly updates for actions and npm, 7-day cooldown.
- New `.npmrc`: `ignore-scripts=true`.
- `package-lock.json`: `npm audit fix` moved `postcss-selector-parser` from 6.1.4 to 6.1.6 (moderate advisory GHSA-rj75-hqrm-r3gf, build-time only) and dropped `cssesc`. `npm audit`: 0 vulnerabilities.
- New `tests/unit/supply-chain.test.mjs` (11 tests). Four mutations were caught.
- Tested: clean `npm ci`; `npx oxlint` exit 0; `npm run test:unit` 84 of 84; `npm test` exit 0. `npm run test:security` was not re-run (it writes to the live database).

**Handbook updated:** 03, 04, 07.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-13 — Clean up rows left by the live tests

**Why:** `npm run test:security` (PT-19, PT-20) and `tools/verify/verify_live_inserts.mjs` write real rows to the live database to prove the spam limits there. They have to write to prove it, but the rows stayed. A read-only count on 13 November 2026 found 1,328 test events and 117 test surveys, out of 8,917 events and 138 surveys. The dashboard already hid the test events (`PROBES`), and the test surveys had no rating, so no figure was wrong, but the data was cluttered.

**What changed**

- New `tools/supabase-prune-test-rows.sql`: `exhibit_prune_test_rows()` deletes only rows with no account and both test markers (see chapter 04), and returns how many it deleted. A `pg_cron` job runs it every hour at minute 23. No client role can run it.
- `tools/verify/verify_insights.mjs`: checks that both deletes are limited to rows with no account, that each test row is matched by two markers, that clients cannot run it, and the schedule. Two mutations were caught.
- Tested on a local PGlite database: it deleted the 4 test events and 2 test surveys in the sample, and kept every real, signed-in or half-matching row.
- Live check before any delete: no `pen` survey or `pen_probe` event falls outside the rules.

**Handbook updated:** 04, 07.

- Run in the live database on 13 November 2026, with the owner's go-ahead. Supabase showed its "destructive operations" warning, which was confirmed. The cron job was created (job id 2). The first run returned `deleted_events=1328 ; deleted_surveys=117`, the same as the count beforehand. A read-only check afterwards: 0 test events and 0 test surveys left; 7,591 events and 21 surveys in total (2 new events arrived between the counts); job `exhibit-prune-test-rows`, `23 * * * *`, active; neither `anon` nor `authenticated` can run the function; 22 people started a sitting since 19 October 2026, the same as before.

**Status:** committed, pushed to `master`, and run in the live database.

---

## 2026-11-13 — Count study activity from 19 October 2026

**Why:** The SID report counted every event since launch. Before 19 October 2026 events were recorded without analytics consent, and the busiest days match development and test runs: 385 starts on 24 September, 398 on 30 September, 1,470 starts by 134 browsers on 14 October (read-only query on the live database, 13 November 2026). So "607 people started a sitting" was mostly test traffic, and the report's own line "count only readers who allowed anonymous study analytics" was untrue for those dates.

**What changed**

- `js/insights/insights.js`: `ACTIVITY_COUNT_FROM = '2026-10-19T00:00:00.000Z'`. The dashboard loads and counts events and ratings from that date at the earliest (`activityCut()`, `keepActivity()`); "All time" included. `loadRange()` does the same for the SID report and passes `countFrom` to it. The status line says "study activity counted from 19 October 2026, when analytics consent began". Test hooks `setCountFrom` and `loadRange` added.
- `js/insights/sid-report.js`: events and ratings are filtered from `countFrom`. A note explains the cut when the period starts earlier. The 90-day guest-deletion note only shows when it still matters. The method page has a line on the cut.
- Not cut: welcome answers, saved progress, certificates, the project-target figures. No rows were deleted.
- Tests: `verify_insights.mjs` checks the in-memory cut, and that report queries start at 19 October for events and ratings but not for profiles. `verify_sid_report.mjs` checks the cut, the notes, and that profiles keep the whole period. Four mutations were caught (no cut in the report, no cut in the report query, no cut on the dashboard, an earlier date).
- Tested: `npx oxlint` exit 0; `npm run test:unit` 73 of 73; `npm test` exit 0; `npm run test:security` 22 of 22.

**Handbook updated:** 02.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-13 — Clearer Study insights gate

**Why:** A moderator signed in with Google but without the authenticator step was told to "Sign in", although they were signed in. Seen on the live site on 13 November 2026 (session `aal1`).

**What changed**

- `js/insights/insights.js`: when the page is gated, `explainGate()` asks Supabase for the session's assurance level. If the account has an authenticator but the session has not used it (`nextLevel` `aal2`, `currentLevel` not `aal2`), the gate says "You are signed in. Enter the code from your authenticator app on the Account page to open this page." Otherwise it keeps the sign-in message. A late answer from an older check cannot overwrite a newer one (`gateGen`).
- `tools/verify/verify_insights.mjs`: five gate cases (second step needed, already `aal2`, no authenticator, signed out, failed check). Two mutations were caught.
- Tested: `npx oxlint` exit 0; `npm run test:unit` 73 of 73; `npm test` exit 0; `npm run test:security` 22 of 22.

**Handbook updated:** 06.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-12 — Count "began" from server-checked quiz answers

**Why:** "Began" counted sittings marked complete in saved progress, which the browser writes. A script with a Google account could fake that and inflate the 500 and 700 figures.

**What changed**

- `tools/supabase-participation.sql`: "began" is now `exhibit_sittings_passed(u.id) >= 1`, meaning every checkpoint question of at least one sitting was answered correctly through `verify_quiz_answer()`. It no longer reads `exhibit_progress`.
- `js/insights/sid-report.js` and `js/insights/insights.js`: the labels and the "How these figures are counted" line say so.
- `tools/verify/verify_insights.mjs`: checks that the SQL counts quiz passes, never reads `journey`, and refuses non-moderators first. A mutation back to the old rule was caught.
- Tested: `npx oxlint` exit 0; `npm run test:unit` 73 of 73; `npm test` exit 0; `npm run test:security` 22 of 22.
- Run in the live database on 12 November 2026 ("Success. No rows returned"). A read-only check then showed: one `exhibit_participation` function, using `exhibit_sittings_passed` and not `journey`; `security definer`; `anon` cannot run it and `authenticated` can; a non-moderator call returns `42501`; `is_review_moderator()` still requires `aal2`; all 11 sittings have questions. Live counts, leaving out moderators: 4 accounts registered, 0 began under the old rule and 0 under the new one.
- Not checked: the dashboard and report while signed in as a moderator.

**Handbook updated:** 02.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-12 — 700 counter on the Study insights page

**Why:** You want one verified number to watch: how many people have registered and begun the study, against a goal of 700.

**What changed**

- `js/insights/insights.js`: `load()` also calls `exhibit_participation()` for all time. A new first tile, "Toward 700", shows `began / 700` and the share of 700 and of the 500 SID target (`targetTile()`, `COUNTER_TARGET = 700`, `SID_TARGET = 500`).
- `tools/verify/verify_insights.mjs`: checks the tile's text, the missing and malformed cases, that the all-time count is loaded, and that the tile is rendered first. Two mutations were caught: changing the target to 600, and removing the tile from the page.
- Tested: `npx oxlint` exit 0; `npm run test:unit` 73 of 73; `npm test` exit 0; `npm run test:security` 22 of 22.
- Not checked: the tile on the live site while signed in as a moderator.

**Handbook updated:** 02.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-12 — Project target in the SID report

**Why:** The proposal to the Southern Africa-Indian Ocean Division measures success as 500 people who register and begin the study within 12 months. The report could not show that: it had no count of new accounts, its "started a sitting" figure mixed in guests, and its event figures count only readers who accepted analytics.

**What changed**

- New `tools/supabase-participation.sql`: `exhibit_participation(p_from, p_to)`, a moderator-only `security definer` function. It returns accounts created in the period and how many of them have at least one completed sitting saved. Moderator accounts are left out.
- `js/insights/insights.js`: `loadRange()` calls it with the report's period.
- `js/insights/sid-report.js`: a "Project target" block on the Summary page (accounts registered, registered and began, share of the 500 target), and a line on the "How these figures are counted" page. `PARTICIPATION_TARGET = 500`.
- `tools/verify/verify_sid_report.mjs`: checks the three figures, that counts under 5 are withheld, and that a missing or malformed result says the figures are not available. Two mutations were caught: removing the block, and changing the target to 600.
- Tested: `npx oxlint` exit 0; `npm run test:unit` 73 of 73; `npm test` exit 0 (the SID report still fits six A4 pages); `npm run test:security` 22 of 22.
- `tools/supabase-participation.sql` was run in the live SQL editor on 12 November 2026 ("Success. No rows returned"). A read-only check then showed: `security_definer` true, `anon` cannot execute, `authenticated` can, and a call from a non-moderator session returned error `42501`.
- Not checked: a real moderator building the report on the live site.

**Handbook updated:** 02, 04.

**Status:** committed and pushed to `master`; CI deploys it.

---

## 2026-11-12 — Keep the Supabase project awake

**Why:** Supabase pauses Free projects after 1 week of inactivity (`https://supabase.com/pricing`, read 12 November 2026). A pause takes sign-in and saving offline. Moving off Supabase is planned in `docs/MIGRATION-PLAN-CLOUDFLARE.md`, but that is large work; this stops the pausing now.

**What changed**

- `tools/smoke.mjs` now makes one real database read: `POST /rest/v1/rpc/exhibit_public_review_count` with the publishable key (the same public key as `functions/_middleware.js`). It passes only on `HTTP 200` with a number in the body. The smoke test runs every 15 minutes (`health.yml`) and after each deploy (`ci.yml`).
- New `docs/MIGRATION-PLAN-CLOUDFLARE.md`: a plan only, for moving off Supabase onto Cloudflare. Nothing in it was carried out.
- Tested: `node tools/smoke.mjs` against the live site, 22 of 22 passed, including "database answers a read (HTTP 200)". `npx oxlint` exit 0.
- Not checked: exactly which activity Supabase counts against pausing.

**Handbook updated:** 04, 07.

**Status:** committed and pushed to `master`.

---

## 2026-11-12 — Free full-database backups

**Why:** The project is on the Supabase Free plan, which has no automatic backups. The only backup tool copied `exhibit_progress`, one of the 18 tables, and the last copy in `backups/` was from 26 September 2026. Upgrading to Pro is not affordable right now.

**What changed**

- New `.github/workflows/db-backup.yml`: every Sunday at 03:00 UTC, or by hand, it runs `pg_dump` on the `public` schema and on the rows of `auth.users` and `auth.identities`. It encrypts the result with AES-256 and keeps it 90 days as an Actions artifact. A failed run opens a `ci-alert` issue. It needs two new repository secrets, `SUPABASE_DB_URL` and `BACKUP_PASSPHRASE`.
- New `tools/export-all-tables.sql`: a hand-run SQL editor export of every `public` table plus `auth.users` and `auth.identities`, as one JSON snapshot.
- Tested: the SQL on a local PGlite database, the encrypt and decrypt round trip with `gpg`, and the export function in the live SQL editor (20 tables, row counts only). Not checked: a real workflow run and `pg_dump` against the live database.

**Handbook updated:** 03, 04, 07.

**Status:** merged and pushed to `master`. The workflow is active but does nothing useful until the two secrets are added.

---

## 2026-11-12 — Known issues fixed

**Why:** The handbook's "Known issues" list held six problems confirmed from the state-machine review. Five were fixed; the sixth turned out to be correct behaviour and is now documented as such.

**What changed**

- Question dialog: the "still loading" screen now checks every half second and moves on to the questions by itself. Its text says so (`js/study/task-flow.js`).
- Message desk: action buttons check the lock key their action really uses (`retract:<id>`, `help:<id>`), so retract and clear buttons stay disabled while their request runs. A conversation that no longer exists says so, and a failed load offers a "Try again" button (`js/shared/desk.js`).
- Notes sync: a failing pull stops after 8 retries instead of retrying every minute forever. Reconnecting or signing in starts it again (`js/shared/study-sync.js`).
- Gallery tour: pressing `T` again or `Esc`, or picking any artifact, stops the guided tour. A tour step that arrives during a transition waits instead of being skipped (`js/gallery/app.js`).
- `Insights.readingTimer()` no longer returns a value that was always 0 (`js/shared/insights.js`).
- Not changed: the notes sync recording its last push time when a push starts. That timestamp only spaces attempts apart, so this is correct.
- New tests: 2 more in `tests/unit/state-fixes.test.mjs`; both fail on the previous code. `tools/verify/verify_map_help.mjs` now checks that pressing `T` again stops the tour and that picking an artifact stops it. It used to check for the old "ignore a second `T`" line.

**Handbook updated:** 01, 02, 05, 06, 07, CHANGELOG.

**Status:** shipped in the commit that adds this entry, pushed to `master` on 12 November 2026 for the CI deploy. The deploy result is in that commit's CI run.

---

## 2026-11-12 — Four state bugs from the state-machine review

**Why:** A read-only review (`docs/implicit-state-machines.md`) was checked against the code. Four of its findings were confirmed as real bugs; one of them was a gap in the morning's own-note fix.

**What changed**

- Message desk: each in-flight lock now carries an owner token. A late reply from before a refresh can no longer release a newer request's lock or re-enable its button (`js/shared/desk.js`).
- Focus weather: one band table (`WEATHER_BANDS`) now gives the weather type, the label and the highlighted step. Before, three different threshold sets could disagree, for example "Building" over a storm (`js/study/study-app.js`).
- Map playback: one `stopPlayback()` is used everywhere. Picking a year, a search result or another year's event, scrubbing, the arrows and the arrow keys now stop the chronicle, so it no longer jumps past the reader's choice (`js/map/map.js`).
- Readers' notes: when the 4 automatic re-checks of a reader's own note run out, the message now says to reload, instead of promising another try. Coming back online restarts the checks once, instead of running a second check alongside the timer (`js/shared/reviews.js`).
- New tests: `tests/unit/state-fixes.test.mjs` (3 tests; each fails on the previous code).

**Handbook updated:** 01 (known issues), 06 (map, UI rules), CHANGELOG.

**Status:** committed as `27d9499`, deployed through CI and smoke-tested on 12 November 2026.

---

## 2026-11-12 — Audit fixes and the engineering handbook

**Why:** The November audit listed 36 findings. 29 were real problems; the other 7 were not bugs or were deliberate designs. A developer handbook was also requested, to be kept current with every change.

**What changed**

- Survey and referral figures no longer treat a missing value as "Sitting 0" (`js/shared/insights.js`).
- Switching accounts on one device no longer loses unsaved notes and progress, and never sends them to the new account (`js/shared/study-sync.js`, `js/shared/progress-sync.js`, `privacy.html`).
- Late answer checks no longer affect a sitting the reader has left (`js/study/study-app.js`).
- The question dialog survives a fast close and reopen (`js/study/task-flow.js`).
- A map tap on another year's event now flies the camera, and flights finish only on their own end (`js/map/map.js`).
- The insights report shows only the newest build (`js/insights/insights.js`).
- The gallery releases material copies on every model swap (`js/gallery/app.js`).
- The progress export survives damaged saved values (`js/study/competency.js`).
- 17 edge-case fixes across reviews, insights, Sentry, the desk, net, the focus timer, passage counting, word cards, card buttons, diagram Replay, the home carousel, gallery backgrounds and double-tap.
- Dev tooling: `start_website.bat`, `server.py` (port handling, CORS) and `wrangler.toml` (output directory).
- New tests: `tests/unit/audit-fixes.test.mjs` (8 tests).
- New documents: the `docs/engineering/` handbook, and `docs/FIX-REPORT-2026-11-12.md` (the plain-English report).

**Handbook updated:** all chapters (first version).

**Status:** committed as `f9db265`, deployed through CI and smoke-tested on 12 November 2026.
