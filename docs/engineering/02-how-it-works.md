# 2. How it works

**Last verified:** 2 December 2026 (reading pace added on `feature/reading-pace`; sitting previews on `feature/sitting-previews`; earlier: 29 November 2026 (full pass against `origin/master` `7e7a53a` and live Supabase `ttlrspnfadmxkoyqvofh`))

This chapter follows a visitor through the system: a request reaching the site, a page starting up, and the data being saved.

## The big picture

```
Browser
  │  HTML, JS, CSS, images, 3D models  (static files)
  ▼
Cloudflare Pages ──── only a few paths ───▶ functions/_middleware.js
  │                                            │  /csp-report, /__human-pass,
  │                                            │  /__rate, private paths → 404
  │                                            ▼
  │                                     exhibit-rate-gate Worker
  │                                     (Durable Object, per-IP counters)
  ▼
Supabase  ◀── called directly from the browser with the public key
  ├─ Auth: Google sign-in, authenticator app for moderators
  ├─ Postgres: exhibit_* tables, all with row-level security
  └─ RPC functions: progress save, answer checking, certificates, reviews, desk

Sentry ◀── browser error reports (production host only)
Cloudflare Web Analytics ◀── beacon, only after analytics consent
```

There is **no application server**. Pages are plain files. Everything personal goes from the browser straight to Supabase, and the database's row-level security decides what each user may read or write.

## 1. A request reaches the site

| Request | What answers it |
|---|---|
| A page (`/`, `/study.html`, …) | Cloudflare Pages serves the file. No Functions code runs. |
| Static files under `/assets/`, `/js/`, `/css/`, `/vendor/`, `/models/`, `/bible/` | Cloudflare Pages, with the cache rules in `_headers` |
| A path listed in `_routes.json` → `include` | `functions/_middleware.js` |

`_routes.json` sends only these to the middleware:

- `/csp-report`: browsers post CSP violations here. The middleware rate-limits them (10 a minute per IP) and logs only the sanitized violated directive name via `exhibit_report_edge()` using `HUMAN_PASS_KEY`.
- `/__human-pass`: verifies a guest's Cloudflare Turnstile token (`action: "guest-pass"`, exact hostname match) using `TURNSTILE_SECRET` and issues a 12-hour guest write pass via `exhibit_grant_human_pass()` using `HUMAN_PASS_KEY`.
- `/__rate`: a secret-protected proxy to the rate gate. It answers `403` without the `RATE_GATE_SECRET` bearer token.
- Private paths (`/docs/*`, `/tools/*`, `/db/*`, `/tests/*`, `/functions/*`, `/README.md`, `/ARCHITECTURE.md`, `/SECURITY_ARCHITECTURE.md`, `/PERFORMANCE.md`, `/UI.md`, `/server.py`, `/wrangler.toml`, dotfiles, and others): always `404` (`Cache-Control: no-store`), even though the deploy bundle already strips them.

Keeping pages out of `_routes.json` is a deliberate choice, enforced by `tools/verify/verify_pages_deny.mjs`. Page views never spend the Functions request quota. The middleware also has code for page rate limits and for removing `.html` from URLs, but that code does not run for pages today. See [Security](04-security.md#edge-rate-limits).

## 2. A page starts up

Every page except `privacy.html`, `terms.html` and `shelf.html` loads the same shared base. The order is roughly as below; it varies slightly per page (for example, `map.html` loads `consent.js` and Leaflet before `journey.js`).

1. `vendor/sentry/…` and `js/core/sentry.js`: error reporting. This is switched off on `localhost`, `127.0.0.1`, `[::1]` and `*.localhost`. Every other host reports.
2. `js/core/cinema.js`: page-transition effects. These are skipped under reduced motion.
3. `js/core/journey.js`: the cross-page memory and the access rules.
4. `js/core/auth-config.js` and `vendor/supabase/supabase.js`, then `js/core/net.js`, `errors.js`, `ops.js`, `auth.js`: the Supabase client, network error handling, the error banner, and sign-in.
5. `js/features/desk.js`, `terms.js`, `consent.js`: the message desk, the terms gate, and the cookie and analytics consent banner.
6. Then the page's own scripts. For example, the study desk adds `progress-sync.js`, `study-sync.js`, `quiz-gate.js`, and the `js/pages/study/*` modules ending with `study-app.js`.

The exact list per page is in [Project structure](03-project-structure.md#pages-and-their-scripts).

## 3. Who may see what

`js/core/journey.js` holds the access rules.

| Rule | Code |
|---|---|
| A member is anyone signed in | `isMember()` |
| Guests open no sitting. `study.html` sends them to `account.html?next=…` once the session is known | `gateStudyForMembers()` at the top of `js/pages/study/study-app.js` → `requireMember()` |
| A new member starts with sitting 0 (the Prologue) | `FREE_THROUGH = 0`, `maxOpenSheet()` |
| The home shelf shows every volume locked to a guest; a locked volume links to that sitting's public preview | `can()` and `lockTarget()` in `js/pages/index/shelf.js` |
| Previews are public and carry no lesson text, quiz question or answer option | `tools/build_sitting_previews.mjs`; checked by `tests/unit/sitting-previews.test.mjs` |
| A member opens the next sitting by completing the one before | `maxOpenSheet()` walks the completed set |
| Map and gallery need a member | `requireMember()`, `canAccessMuseumNode()`, `canAccessYear()` |
| Moderators may preview every sitting | `previewAllContent()` → `isAdmin()` |
| `?preview=full` unlocks everything **only on localhost** | `previewAllContent()` |

These checks decide what the interface offers. The real protection is in the database: answers are graded on the server, and every table has row-level security.

## 4. Signing in

- Sign-in is Google only, through Supabase Auth (`signInWithOAuth({ provider: "google" })` in `js/core/auth.js`).
- Moderators must also pass an authenticator-app check. In the live database, `is_review_moderator()` needs a Google identity **and** an `aal2` session (checked 12 November 2026). The enrolment and challenge screens are in `js/pages/account/mfa.js`.
- Signing out first tries to send any unsaved notes and progress, waiting up to 6 seconds. If something is still unsent, it asks before removing it from the device (`flushBeforeSignOut()` in `js/core/auth.js`).
- For local tests only, `localStorage.baQaMockSession` can stand in for a signed-in user. It is ignored on any host other than localhost.

## 5. Reading a sitting and answering questions

1. `js/content/sheets/index.js` holds the list of 11 sittings and loads each sitting's text (`js/content/sheets/sheet-N.js`) only when it is opened.
2. `js/pages/study/study-app.js` draws the sitting, its diagrams and its questions. `js/pages/study/book-reader.js` lays the sitting out as turning pages.
3. An answer is sent to the database function `verify_quiz_answer` (`js/pages/study/quiz-gate.js`). **The answer key never reaches the browser.** It lives in `exhibit_quiz_keys`, which no client role can read. Guests cannot call the function; they are told to sign in. Since 29 November 2026 the per-option notes ("Misconception: …") and each question's explanation also live only in `exhibit_quiz_keys`. The browser gets the question and its options. The reply carries the note for a wrong pick, or the explanation for a right one. Reason: the notes used to ship with the sitting, with the right option's slot left blank, so `diagnostics.indexOf("")` gave away all 55 answers (audit item 1).
4. A reply that comes back after the reader has moved to another sitting is ignored (fix of 12 November 2026).
5. When every question is right, the next sitting opens. `js/pages/study/task-flow.js` offers the questions as a step-by-step dialog.

## 6. Saving progress, notes and bookmarks

The device is always the first copy. The cloud copy is kept in step with it.

| What | On the device | In the cloud | Module |
|---|---|---|---|
| Sitting progress, mastery, workbench, competency, certificate name | `baJourney`, `daniel_*` keys | `exhibit_progress`, saved through `save_exhibit_progress(expected_revision, payload)` | `js/features/progress-sync.js` |
| Notes and bookmarks | `baNote-<n>`, `baNoteTimes`, `baStudyBookmarks` | `exhibit_study_data` | `js/features/study-sync.js` |

How syncing works:

- **On sign-in**, the cloud copy is pulled and merged with the device copy. Progress takes the union of completed work. For notes, the newer edit wins for each sitting, and bookmarks are combined.
- **On a change**, a push waits briefly (6 seconds after the last one), then sends. If it fails, the change is kept in an outbox (`baProgressOutbox`, `baStudySyncOutbox`) and retried with growing waits.
- **Failed pulls** of notes are retried up to 8 times (5 s, 15 s, 30 s, then every 60 s). Reconnecting or signing in starts the retries again.
- **Progress conflicts**: each save carries the revision it was based on. If the cloud has moved on, the server returns the newer row. The client merges the two and saves again.
- **Account switch on one device**: the previous account's unsent changes are put aside under `baProgressStash:<account>` and `baStudySyncStash:<account>`, and the device is cleared for the new account. When the original owner signs in again, the put-aside changes are merged back and saved to their account (added 12 November 2026). Since 19 November 2026 the new account's map unlocks and intro flags also come from its cloud row, and writing them pushes nothing back over that row.
- **A notes push** reads the cloud row first, then merges the device copy as it is when the read returns, so a note typed during the read is kept and uploaded. If the signed-in account changed during the read, the push stops and writes nothing (since 19 November 2026).
- **Signing out while a pull is running**: both syncs put the unsent change in their outbox instead of dropping it, so the sign-out warning still sees it (since 19 November 2026).

### Reading pace and reminders

A reader may choose a pace on the home welcome card or the Account hub. `js/features/pace.js` saves it as `pace: { id, day }` inside `baJourney`, so it travels with the journey to `exhibit_progress.journey` (a `jsonb` column, `db/migrations/002-progress.sql`; the row size check in `db/migrations/018-row-size-limits.sql` allows 65,536 bytes for all four JSON columns together). The live database was not checked for this change. The reminder is a calendar file or Google Calendar link the reader adds themselves; the site sends no email and no push. The pace has no effect on which sittings are open.

## 7. Analytics, surveys and error reports

| Stream | When it runs | Where it goes | Limits |
|---|---|---|---|
| Study events (`js/features/analytics.js`) | Only with analytics consent | `exhibit_events` | Batches of up to 10, a flush every 10 s, at most 12 requests and 60 rows a minute per tab |
| Short surveys (sitting pulse, profile) | Only with analytics consent | `exhibit_surveys`, `exhibit_profiles` | 5 surveys an hour per device |
| Cloudflare Web Analytics beacon | Only with analytics consent | Cloudflare | — |
| Operational reports (`js/core/ops.js`: failed saves, failed answer checks) | Always (legitimate interest, stated in `privacy.html`) | `exhibit_events` | Queue of 20, a flush every 10 s. Without consent, a visit-only ID that is deleted when the tab closes |
| Browser errors (Sentry) | Any host except local ones | Sentry | 10% of page loads traced, no session replays. The feedback button appears only with analytics consent |

Consent is stored in `sodConsent` (`js/core/consent.js`). If a visitor has not chosen yet and their browser sends Do-Not-Track or Global Privacy Control, analytics is recorded as declined.

## 8. Other account features

| Feature | Client | Database |
|---|---|---|
| Readers' notes (reviews) with moderation | `js/features/reviews.js` | `exhibit_reviews`, `exhibit_public_reviews()` for public reading |
| Message desk (operator notices, help notes, replies) | `js/features/desk.js` | `exhibit_notices`, `exhibit_notice_receipts`, `exhibit_help_notes`, `exhibit_help_replies` |
| Certificates | `js/pages/study/certificate.js` (loaded on demand from `study.html`). If the number is refused because the last save has not reached the server, it sends pending saves at once (`ProgressSync.flushNow()`) and asks again. Closing the panel while it waits downloads nothing (since 19 November 2026) | `exhibit_certificates`, `issue_exhibit_certificate()` |
| Account deletion | `js/pages/account/account.js` | `exhibit_delete_my_account()` |
| Insights dashboard and printable report | `js/pages/dashboard/dashboard.js`, `js/pages/dashboard/sid-report.js` | Moderator-only read policies on events, surveys and profiles; `exhibit_graduates()`; `exhibit_participation(from, to)` for the project target |

**The project target in the SID report.** The proposal to the Southern Africa-Indian Ocean Division sets a target of 500 people who register and begin the study within 12 months (`PARTICIPATION_TARGET` in `js/pages/dashboard/sid-report.js`). The report's Summary page shows three figures for the chosen period, from `exhibit_participation(from, to)` in `db/migrations/024-participation.sql`:

| Figure | How it is counted |
|---|---|
| Accounts registered | Rows in `auth.users` created in the period, leaving out moderator accounts |
| Registered and began | Those accounts that have answered every checkpoint question of at least one sitting correctly, counted by `exhibit_sittings_passed()` from `exhibit_quiz_passes` |

**Why "began" uses quiz passes, not saved progress.** Saved progress is written by the browser, so a script with a Google account could mark sittings complete. `exhibit_quiz_passes` is written only by `verify_quiz_answer()` when an answer is right, and no client role can write to it. A script would have to answer real questions, and checks are capped at 60 a minute per user. That raises the bar a lot, but does not make faking impossible.
| Share of the target | "Registered and began" divided by 500 |

**The 700 counter on the dashboard.** The first tile on the Study insights page, "Toward 700", shows the same "registered and began" count for all time (from `2000-01-01`, so every account counts), as `N / 700`. Its detail line gives the share of 700 and of the 500 SID target. The constants are `COUNTER_TARGET` and `SID_TARGET` in `js/pages/dashboard/dashboard.js`. If the function is missing or refuses, the tile shows "verified count not available".

**Study activity counts from 19 October 2026.** The analytics consent check arrived on that day (commit `debdd6e`). Earlier rows in `exhibit_events` and `exhibit_surveys` were recorded without consent, and their spikes match development and test days (for example 1,470 sitting starts by 134 browsers on 14 October 2026, from a read-only query on 13 November 2026). So the dashboard and the SID report never count events or ratings before `ACTIVITY_COUNT_FROM` (`2026-10-19T00:00:00.000Z` in `js/pages/dashboard/dashboard.js`), even for "All time" or an earlier report period. Welcome answers (`exhibit_profiles`), saved progress, certificates and the project-target figures are not cut. The report adds a note when the cut applies, and the dashboard status line says "study activity counted from 19 October 2026". The rows are kept in the database; nothing was deleted.

These figures do not depend on the cookie banner, unlike the event-based figures. "Began" is read when the report is built, so it can rise after the period ends. Counts under 5 are withheld, as for every figure in the report. If the function is missing or refuses, the page says "Registration figures are not available for this report."

## 9. Running it locally

`python server.py` serves the folder on `127.0.0.1`. It tries port 8000, then up to 9 more ports. It answers only for an allow-list of file types and refuses dotfiles and path tricks. Local pages talk to the **real** Supabase project, so local sign-ins and saves are real. Sentry stays off locally.
