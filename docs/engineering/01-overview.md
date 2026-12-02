# 1. Overview

**Last verified:** 2 December 2026 (reading pace added on `feature/reading-pace`; sitting previews on `feature/sitting-previews`; earlier: 30 November 2026 (hardened local `master` + live Supabase `ttlrspnfadmxkoyqvofh`))

## What the site is for

The Shelf of Daniel is a guided study of the Bible book of Daniel. It reads the book in the historicist tradition, with the teaching centred on Jesus Christ. It combines four things:

- a written course of 11 **sittings** (lessons 0 to 10), read like a book with checkpoint questions and a progress meter that shows how far through the sitting the reader is;
- an interactive **Map of History** that follows the kingdoms Daniel describes, year by year;
- a **3D gallery** of the statue from Daniel 2 (gold head, silver chest, bronze thighs, iron legs, feet of iron and clay) and the visions of the later chapters;
- **account features**: saved progress, notes and bookmarks, certificates, readers' notes (reviews), and a message desk.

The site credits Fanelesibonge Ndlovu as its creator (`index.html` footer).

## Who uses it

| Visitor | What they can do |
|---|---|
| Guest (not signed in) | Browse the home shelf (every volume shows as locked), read the readers' notes, the privacy page and the terms. **No sitting opens without a sign-in** (since 15 November 2026): opening the study sends a guest to the account page. |
| Member (signed in with Google) | Every sitting, starting with the Prologue (`FREE_THROUGH = 0` in `js/core/journey.js`) and opened in order as each earlier sitting is completed. Also the map, the gallery, cloud-saved progress, notes and bookmarks, certificates, and posting readers' notes. |
| Moderator | Everything a member can do, plus approving readers' notes, reading the study insights dashboard (`insights.html`), and previewing locked sittings. Moderator rights need a confirmed Google identity and an authenticator app (see [Security](04-security.md)). |

## Where it runs

| Part | Where |
|---|---|
| Live site | `https://cinematic-bible-study-daniel.pages.dev` (Cloudflare Pages project `cinematic-bible-study-daniel`) |
| Edge code | One Pages Functions middleware (`functions/_middleware.js`) and one rate-limit Worker with a Durable Object (`workers/exhibit-rate-gate/`) |
| Data and sign-in | Supabase (Postgres with row-level security, Auth with Google sign-in) |
| Error monitoring | Sentry (browser bundle vendored in `vendor/sentry/`) |
| Local copy | `python server.py`, serving the same files on `127.0.0.1` |

## Pages

| Page | File | Who can open it |
|---|---|---|
| Home (the shelf) | `index.html` | Everyone |
| Sitting previews and their hub | `sittings/index.html`, `sittings/<slug>.html` | Everyone (no lesson text; the study still needs a sign-in) |
| Study desk | `study.html` | Members (guests are sent to the account page) |
| Map of History | `map.html` | Members (guests are sent to the account page) |
| 3D gallery | `gallery.html` | Members (guests are sent to the account page) |
| Account | `account.html` | Everyone; the hub needs a member |
| Readers' notes | `reviews.html` | Everyone reads; members write |
| Study insights | `insights.html` | Moderators |
| Privacy, Terms | `privacy.html`, `terms.html` | Everyone |
| Not found | `404.html` | Everyone |
| Old shelf link | `shelf.html` | Redirects to `index.html` |

## Current state (30 November 2026)

- The 46-item audit fixes (PRs #59–#65), migrations `001`–`031` (including re-applied `019`, `029`, and `030`), 5 code monolith splits, and the 30 November hardening pass (org hygiene, edge rate-gate/`__human-pass`/`/csp-report` hardening, CI 3-way browser sharding + `security-checks.yml` + `vendor/MANIFEST.json` + worker keep-alive cron, gallery DAG via `gallery-state.js`, and UI `--z-*`/`--th-*`/`SiteCore.layers`) are verified locally (`031-retention-and-cleanup.sql` applied 2026-11-30, `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked). See [`docs/audits/2026-11-29-audit-verification.md`](../audits/2026-11-29-audit-verification.md) and [`docs/audits/2026-11-29-friction-and-organization-audit.md`](../audits/2026-11-29-friction-and-organization-audit.md).
- Verification posture: `oxlint` clean (`complexity <= 44`, `max-lines <= 800`, `max-lines-per-function <= 100`), `npm run test:unit` 328/328 passing (41 suites), `npm test` 29/29 regression checks passing, `npm run test:browser` 37/37 Playwright checks in CI (3-way sharded, 0 quarantined), and `npm run test:security` 23/23 penetration checks (weekly in `security-checks.yml`).
- Live database (`ttlrspnfadmxkoyqvofh`, Postgres 17): all **19 tables** in `public` have row-level security enabled (`relrowsecurity = true`); all 55 `exhibit_quiz_keys` rows verified byte-for-byte; all `exhibit_*` security and performance advisors cleared.

### Open questions

| Question | Status |
|---|---|
| The live database has a `site_notices` table that no code in this repo uses. | Confirmed unused; dropped by `db/migrations/031-retention-and-cleanup.sql`, applied 2026-11-30 (`site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked). |
| Who calls the `/__rate` proxy? | Intentionally retained for active smoke, rate-gate, and penetration probes (`smoke.mjs`, `verify_rate_gate.mjs`, `run_penetration_audit.mjs`). |
| A comment pass found that the `inert` attributes set when a diagram goes full screen (`js/pages/study/study-app.js`, `wireDiagramFullscreen`) may be redundant, because CSS already hides those elements. | Not checked |

### Known issues

None open. The issues confirmed from `docs/archive/2026-11-12-implicit-state-machines.md` on 12 November 2026 were fixed the same day (see [CHANGELOG.md](CHANGELOG.md)).

That document also lists many design observations, such as one state kept in several places or yes/no flags standing in for named states. They are not bugs, but they are useful when refactoring.

**Not a bug, by design:** the notes sync records `baStudySyncLastPushAt` when a push **starts**, not when it succeeds. The value only spaces push attempts 6 seconds apart (`pushLocalToRemote()` in `js/features/study-sync.js`), so recording attempts is correct.
