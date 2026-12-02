# 4. Security

**Last verified:** 2 December 2026 (sitting previews added on `feature/sitting-previews`; earlier: 30 November 2026 (full pass against hardened local `master` and live Supabase `ttlrspnfadmxkoyqvofh`, post-migrations `019`, `029`, `030`; `031` applied 2026-11-30, `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked). For the concise single-page reference, see [`SECURITY_ARCHITECTURE.md`](../../SECURITY_ARCHITECTURE.md).)

## The model in one paragraph

The browser is not trusted. Pages are public files, and the browser talks to Supabase with the **public** (publishable) key. What a user can read or change is decided by Postgres row-level security and by `security definer` functions, never by client code. The edge adds response headers, a strict Content Security Policy, a 404 wall around private paths, and per-IP rate counters for the few paths it handles. Secrets live only in Cloudflare and GitHub settings.

## Layers

| Layer | Protects against | Where |
|---|---|---|
| Response headers and CSP | Script injection, clickjacking, MIME sniffing, leaking referrers | `_headers` |
| Private-path wall | Downloading source, tools, docs or config from the live site | `functions/_middleware.js`, `_routes.json`, deploy exclusions |
| Edge rate limits | Flooding `/csp-report` and `/__rate` | `functions/_middleware.js` and `workers/exhibit-rate-gate/` |
| Sign-in | Account takeover; moderator abuse | Supabase Auth (Google only), authenticator app for moderators |
| Row-level security | Reading or changing someone else's data | `db/migrations/*.sql`, switched on for every table (live check) |
| Server-side answer checking | Skipping sittings by reading the answer key | `verify_quiz_answer`, `exhibit_quiz_keys` |
| Database write limits | Spam and runaway clients | `exhibit_*_rate_gate` triggers, `exhibit_take_slot`, row-size checks |
| Guest human check | Scripts writing fake guest activity | Turnstile, `/__human-pass`, `exhibit_require_human_pass()` triggers |
| Data retention | Keeping anonymous data longer than needed | `exhibit_prune_anon()` on a `pg_cron` schedule |
| Consent | Collecting analytics without permission | `js/core/consent.js` |
| Local server checks | DNS rebinding and path tricks on a developer machine | `server.py` |
| CI hygiene | Tampered actions; over-broad tokens | `.github/workflows/*.yml` |
| Encrypted backups | Anyone reading user data from a backup in this public repository | `.github/workflows/db-backup.yml` encrypts each dump with `BACKUP_PASSPHRASE` (AES-256) before upload. See [Database backups](07-develop-test-release.md#database-backups). |

## Response headers (`_headers`, all paths)

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'`. Scripts come from `'self'`, a fixed list of `sha256-` hashes for the inline scripts and Cloudflare Insights, plus `'wasm-unsafe-eval'` for WebAssembly (the Meshopt model decoder). `connect-src` lists only Supabase (https and wss), Sentry, Cloudflare Insights, the map tile hosts and Google Fonts. `object-src 'none'`, `frame-src https://challenges.cloudflare.com` (only the Turnstile frame for the guest human check), `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`, `report-uri /csp-report`. |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` |
| `Cross-Origin-Opener-Policy` | `same-origin` |

`style-src` allows `'unsafe-inline'`, because the pages use inline `style` attributes. Scripts do not get `'unsafe-inline'`.

The CSP allows `https://challenges.cloudflare.com` in `script-src` and `frame-src` for the guest human check (Turnstile), and nothing else from that host. See [Guest human check](#guest-human-check).

## Guest human check

Guests write study events, error reports and survey answers straight to Supabase with the public key. Since 13 November 2026 the database only accepts those rows from a guest ID that holds a live **human pass**. Members are not affected.

| Step | Where | What happens |
|---|---|---|
| 1 | `js/core/human-pass.js` | When a guest first has something to save, the page loads Cloudflare Turnstile (site key `turnstileSiteKey` in `js/core/auth-config.js`, action `guest-pass`, managed mode, shown only if a click is needed). |
| 2 | `functions/_middleware.js` (`/__human-pass`) | Rejects cross-origin `Origin` headers (`403`) and non-`application/json` `Content-Type` (`415`) before touching the Durable Object or Turnstile. Rate-limited by the dedicated `human_pass` bucket (`15/min` per IP). Checks the token with Cloudflare `siteverify` using `TURNSTILE_SECRET`; the action and hostname must match. Accepts at most 2 well-formed guest IDs, never `edge-rate-limit`. |
| 3 | `exhibit_grant_human_pass()` (`db/migrations/026-human-pass.sql`) | Grants a 12-hour pass only when the caller sends `HUMAN_PASS_KEY`, whose sha256 hash is in `exhibit_edge_keys`. |
| 4 | `exhibit_require_human_pass()` triggers (`db/migrations/027-human-pass-enforce.sql`) | Before insert on `exhibit_events` and `exhibit_surveys`: a row with no account needs a live pass, or it is refused with `human_check`. The edge's own `rate_limited` reports are the one exception (see below). |

**Edge reports (since 29 November 2026).** The edge's rate-limit and CSP reports now go through `exhibit_report_edge()` (`db/migrations/029-audit-fixes-2026-11.sql`). It needs `HUMAN_PASS_KEY`, like `exhibit_grant_human_pass()`, and marks its own insert with the `exhibit.edge_report` setting. `db/migrations/030-drop-edge-rate-limit-bypass.sql` then removes the old exception, which let any script with the public key post `rate_limited` rows under `anon_id = 'edge-rate-limit'` without a pass and fill that ID's 60-a-minute bucket (audit item 5). Order: run 029, deploy `functions/_middleware.js`, then run 030. Without `HUMAN_PASS_KEY` the middleware still posts straight to `exhibit_events`; after 030 those rows are refused.

`analytics.js` and `ops.js` keep a refused batch and try again later, as for any failed insert. No client role can read `exhibit_human_passes` or `exhibit_edge_keys`. The secrets live only in Cloudflare (`TURNSTILE_SECRET`, `HUMAN_PASS_KEY`) and as a hash in the database.

**Turning it off:** `drop trigger exhibit_events_human_pass on public.exhibit_events; drop trigger exhibit_surveys_human_pass on public.exhibit_surveys;`

**Changing the key:** set a new `HUMAN_PASS_KEY` in Cloudflare, redeploy, and store its hash in the SQL editor:

```sql
insert into public.exhibit_edge_keys (name, key_hash)
values ('human_pass', encode(extensions.digest('<the key>', 'sha256'), 'hex'))
on conflict (name) do update set key_hash = excluded.key_hash;
```

`Cross-Origin-Opener-Policy` is `same-origin` (OWASP HTTP headers cheat sheet), not `same-origin-allow-popups`. Sign-in is a full-page redirect to Google, not a popup, and no code in `js/` calls `window.open`.

**Inline scripts:** each inline `<script>` must match a hash in the CSP. `tools/verify/verify_csp_hashes.mjs` (part of `npm test`) fails if a hash is missing or no longer used. `tools/verify/verify_csp_policy.mjs` loads 7 pages under the real policy and fails on any blocked resource.

## The private-path wall

- The deploy script copies only what the site needs, and **refuses to deploy** if `fix-plan/`, `FIX-PLAN.md`, `_factcheck/`, `_mig/`, `functions/`, example configs, dotfiles or unminified sources are found in the bundle.
- `_routes.json` sends paths such as `/docs/*`, `/tools/*`, `/tests/*`, `/functions/*`, `/server.py`, `/wrangler.toml` and `/.*` to the middleware. The middleware answers `404` with `no-store`, even if a file somehow got through.
- `tools/smoke.mjs` checks 7 private paths on the live site after every deploy and every 15 minutes, expecting `404` each time.
- `wrangler.toml` points `pages_build_output_dir` at `.pages-deploy`, the cleaned bundle. A manual `wrangler pages deploy` therefore cannot publish the working folder (changed 12 November 2026).

## Edge rate limits

`workers/exhibit-rate-gate/src/rate-gate.js` keeps a fixed one-minute window per IP in a Durable Object:

| Bucket | Paths | Limit per IP |
|---|---|---|
| `report` | `/csp-report` | 10 a minute |
| `human_pass` | `/__human-pass` | 15 a minute |
| `account` | `/account`, `/account.html` | 120 a minute |
| `all` | Any other non-static path | 240 a minute |
| (none) | `/assets/`, `/js/`, `/css/`, `/vendor/`, `/models/`, `/bible/` | Not counted |

**What actually uses the gate today:** `/csp-report` (`report` bucket, 10/min, plus a CSP/JSON `Content-Type` check returning `415` otherwise and a 10 s per-isolate DB write throttle `CSP_REPORT_GAP_MS = 10000` isolated from `cap` rate-limit alerts), `/__human-pass` (`human_pass` bucket, 15/min, preceded by `Origin` `403` and `Content-Type` `415` guards), and `/__rate` (`all` bucket, 240/min, retained for active probes/tests). Page paths are deliberately left out of `_routes.json`, so page views never invoke Functions and never spend the Functions quota. `tools/verify/verify_pages_deny.mjs` enforces this. As a result, the `account` bucket and the middleware's page-serving branch (`servePage`) are not used for pages today. Supabase's own Auth rate limits and Turnstile protect sign-in.

If the gate cannot be reached, a page read is still served. A non-GET request, `/csp-report` included, gets `503`. Gate outages are reported to `exhibit_events` as `limit_unavailable`, at most once a minute per isolate.

`/__rate` needs `Authorization: Bearer <RATE_GATE_SECRET>` and compares the secret in constant time (`safeEqual`). Without it, the answer is `403`. The smoke test checks this.

## Sign-in and roles

| Role | How it is granted | Checks |
|---|---|---|
| Member | Any Google sign-in through Supabase Auth | `auth.uid()` in row-level security |
| Moderator | A row in `exhibit_moderators`, a table no client role can read | `is_review_moderator()` requires a Google identity **and** an `aal2` session, meaning the authenticator app was used. Confirmed in the live database on 12 November 2026. `exhibit_participation()` (`db/migrations/024-participation.sql`) checks it first and raises error `42501` for anyone else. It returns two counts only, never ids or emails. |

**Moderator second step.** A moderator who arrives at `account.html?next=insights.html` with only a first-step (`aal1`) session stays on the account page until the authenticator code is entered. `finishReturn()` in `js/pages/account/account.js` asks Supabase for the assurance level and returns to Insights only when no second step is pending. When the code is verified, Supabase reports `MFA_CHALLENGE_VERIFIED` for the same user; `setUser()` in `js/core/auth.js` then re-checks `is_review_moderator()` and tells every listener, so the moderator tools appear without a reload. Before 19 November 2026 the page went straight back to Insights, and moderator status stayed off until a reload.

**After a failed sign-out** the tab ignores session events from the old session (`sessionEnded`). A `SIGNED_IN` event now clears that flag, because sign-out also removed the stored session, so such an event can only come from a new sign-in (for example in another tab). Before 19 November 2026 the tab ignored every later sign-in until a reload.

**Supabase Auth settings (checked in the dashboard on 18 November 2026).** These live in Supabase, not in the repository, so a change there must be recorded here.

| Setting | Value | Why |
|---|---|---|
| Sign-in providers | Google only. Email, phone, SAML, Web3 and every other provider are off. | No passwords exist, so there is no password reset to attack. Supabase's public `/auth/v1/settings` also reports `google` as the only enabled provider. |
| Site URL | `https://cinematic-bible-study-daniel.pages.dev` | Supabase sends a sign-in here when its return address is not on the list below. Until 18 November 2026 it was the old `cinematic-bible-study-daniel.vercel.app`, which answers `503 DEPLOYMENT_PAUSED`. |
| Redirect URLs | `https://cinematic-bible-study-daniel.pages.dev/**`, `http://127.0.0.1:8000`, `http://127.0.0.1:8000/**` | Sign-in may return only to these. `js/core/auth.js` `redirectTo()` builds the return address from the page's own address (the account page), never from a request header. The two `vercel.app` entries were removed on 18 November 2026: if that Vercel project were ever deleted, someone else could claim the name and receive sign-in tokens. The local entries are for real Google sign-in during local testing; the browser checks use the test sign-in instead. |
| Sign-ups, email confirmation | On | Members join through Google. |
| Anonymous sign-ins, manual identity linking | Off | |
| Bot protection | Cloudflare Turnstile on the auth endpoints | |

**Guests (since 15 November 2026)** reach no sitting: `study.html`, `map.html` and `gallery.html` all call `requireMember()` and send a guest to the account page. This is an interface rule. The lesson text ships as static files (`js/content/sheets/`), so it is not secret; answer checking, progress, notes and certificates stay protected by the database as before.

**One copy of each check (16 November 2026).** `js/core/core.js` holds the only `isLocalDevHost()` (true for `localhost`, `127.0.0.1` and `[::1]` only; it decides when the local test sign-in `baQaMockSession` is honoured) and the only `escapeHtml()` (escapes `& < > " '`). Before, there were 4 local-host checks (the one in `js/features/analytics.js` used a different rule) and 14 escapers (13 functions and one inline in `study-app.js`). Eight of the 14 left `'` unescaped, and the inline one also left `"` unescaped. Every old copy now calls `window.SiteCore`. Analytics stay off on a wider set of hosts: `js/features/analytics.js` `analyticsOffHost()` is the local-host check plus any `*.local` host, as before.

The client-side role checks (`ScrollAuth.isModerator()`, `journey.js` `isAdmin()`) only decide what the interface shows. Every moderator action is checked again in the database.

## Row-level security (live database, verified 29 November 2026)

All **19 tables** in the `public` schema have row-level security switched on (`relrowsecurity = true`). Migration `029` consolidated own-row + moderator policies per action and wrapped `auth.uid()` in `(select auth.uid())` (initplan optimization), clearing all `exhibit_*` security and performance advisors. A table with **0 policies** cannot be reached by clients at all; only `SECURITY DEFINER` functions or the service role can access it.

| Table | Policies (Post-`029`) | Notes |
|---|---:|---|
| `exhibit_progress` | 3 | `read_progress` (own or mod), `insert_own_progress`, `update_own_progress`. Saved through `save_exhibit_progress`. |
| `exhibit_study_data` | 3 | `read_study_data` (own or mod), `insert_own_study_data`, `update_own_study_data`. |
| `exhibit_profiles` | 3 | `read_profiles` (own or mod), `insert_own_profile`, `update_own_profile`. |
| `exhibit_reviews` | 3 | `read_reviews` (own or mod), `insert_own_reviews`, `update_reviews` (own or mod). Non-mod edits forced back to pending (`exhibit_reviews_force_pending`). `anon` `SELECT` revoked; public reads via `exhibit_public_reviews()`. |
| `exhibit_events` | 2 | `insert_events` (rate-gated + human-pass trigger), `moderator_read_events`. |
| `exhibit_surveys` | 2 | `insert_survey` (rate-gated + human-pass trigger), `moderator_read_surveys`. `anon` `SELECT` revoked. |
| `exhibit_notices` | 3 | `read_notices` (column grant hides `author_id`), `insert_notices` (mod), `delete_notices` (mod). Indexed by `exhibit_notices_author_idx`. |
| `exhibit_notice_receipts` | 1 | `read_own_receipts`; mutated only via `exhibit_notice_receipt_set()`. |
| `exhibit_help_notes` | 2 | `insert_help`, `delete_help` (mod; self-delete permitted via `exhibit.account_delete = '1'`). Reads via `exhibit_help_mine()` / `exhibit_help_inbox()` / `exhibit_help_thread()`. |
| `exhibit_help_replies` | 0 | Functions only (`exhibit_help_reply()`) |
| `exhibit_certificates` | 0 | Functions only (`issue_exhibit_certificate()`) |
| `exhibit_quiz_keys` | 0 | **The answer key (55 rows + diagnostics + explanations).** Functions only (`verify_quiz_answer()`). |
| `exhibit_quiz_passes` | 0 | Authoritative server-recorded quiz passes; functions only |
| `exhibit_moderators` | 0 | Confirmed moderator emails; functions only |
| `exhibit_human_passes` | 0 | 12-hour Turnstile guest passes; functions only (`exhibit_grant_human_pass()`) |
| `exhibit_edge_keys` | 0 | SHA-256 hash of `HUMAN_PASS_KEY`; functions only |
| `exhibit_password_failures` | 0 | Functions only (`supabase_auth_admin`) |
| `exhibit_write_slots` | 0 | Per-user write counters (`exhibit_take_slot`); functions only |
| `exhibit_migrations` | 0 | Backfill marker; functions only |
| `site_notices` | 4 | **Unused legacy table** (confirmed unused; dropped by `db/migrations/031-retention-and-cleanup.sql`, applied 2026-11-30, `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked). |

Function permissions verified live (post-`029` & `030`): only 4 `SECURITY DEFINER` RPCs are `anon`-callable (`exhibit_public_reviews`, `exhibit_public_review_count`, key-gated `exhibit_grant_human_pass`, key-gated `exhibit_report_edge`). `verify_quiz_answer` and `is_review_moderator` are `authenticated`-only; all trigger functions have `EXECUTE` revoked from `public`, `anon`, and `authenticated`.

## Answer checking

- The answer key was removed from the client bundle (`tools/audit/scrub_quiz_keys.mjs`) and lives in `exhibit_quiz_keys`. Since 29 November 2026 the per-option notes (`diagnostics`) and the `explanation` live there too (`db/migrations/029-audit-fixes-2026-11.sql`). Before, the notes shipped with each sitting and the blank slot marked the right option, so all 55 answers could be read in the browser (audit item 1).
- `verify_quiz_answer(int, int, int)` (sitting, question, choice) returns right or wrong, and a note. It only reveals the correct choice when the answer is right (audit fix, November 2026). Since migration 029 it also returns `explanation` for a right answer and `diagnostic`, the note for the option picked, for a wrong one. It is rate-limited to 60 checks a minute per user (`exhibit_take_slot('quiz', 60, '1 minute')`).
- `tools/verify/verify_quiz_integrity.mjs` checks that none of the 55 questions (11 sittings × 5) carries a `correct` field in the client data. `tests/unit/audit-fixes-2026-11-29-core.test.mjs` checks that `js/content/sheets-data.js` ships no `diagnostics`, `explanation` or `correct`, and that migration 029 seeds all 55 rows with one blank note at the right option. PT-08 in `npm run test:security` checks the shipped `js/content/sheets/*` files.

## Database write limits

| Limit | Where |
|---|---|
| Insert rate gates on events, surveys, progress, reviews, study data and profiles | `exhibit_*_rate_gate` triggers |
| Per-user slot counters: profile 30 an hour, review edits 20 a day, quiz checks 60 a minute | `exhibit_take_slot` in `db/migrations/022-rate-limits-gaps.sql` |
| Row sizes: progress JSON 64 KB in total, certificate name 120 characters, cohort 200 characters, notes 1.2 MB | `db/migrations/018-row-size-limits.sql` |
| Client-side pacing (courtesy, not security): 12 event posts and 60 rows a minute, 5 surveys an hour | `js/features/analytics.js` |

## Data retention and deletion

- `exhibit_prune_anon()` runs on `pg_cron`. It deletes anonymous events older than 90 days, keeps at most the newest 200,000 anonymous events, deletes `rate_limited` events older than 7 days, and deletes anonymous surveys older than 180 days. Migration `db/migrations/031-retention-and-cleanup.sql` (applied 2026-11-30) preserves all of those rules, adds 540-day retention for signed-in `exhibit_events`, and drops confirmed-unused `public.site_notices`.
- `exhibit_prune_test_rows()` (`db/migrations/025-prune-test-rows.sql`) runs on `pg_cron` every hour at minute 23. It deletes the rows the live tests leave behind, and nothing else. A row must have no account **and** both test markers: an event named `pen_probe` with an id starting `pen-` (or no id), a survey with an id starting `pen-` and kind `pen`, or rows from `tools/verify/verify_live_inserts.mjs` (id `live-insert-probe`). No client role can run it. `tools/verify/verify_insights.mjs` checks these rules.
- Members can delete their account from the account page (`exhibit_delete_my_account()`).
- Signing out removes the personal keys listed in `PERSONAL_KEYS` and `PERSONAL_PREFIXES` in `js/core/auth.js`. It warns first if anything is unsent. Since 19 November 2026 that includes `baRefCode`, the reader's own invite code, so the next account on the device does not reuse it.
- Changes put aside after an account switch (`baProgressStash:<account>`, `baStudySyncStash:<account>`) stay on the device until their owner signs in again. Deleting an account removes that account's own two stash keys from the device, through `clearSiteStorage(userId)` in `js/pages/account/account.js`; other accounts' stashes are left alone. They are listed in `privacy.html`.

## Privacy and consent

The sitting previews (`sittings/`) are public on purpose. They carry only the title, subtitle, Scripture line, class question, what-to-expect line and roadmap image; `tests/unit/sitting-previews.test.mjs` fails if quiz questions, answer options or lesson text appear. `robots.txt` asks crawlers to stay out of `study`, `map`, `gallery`, `account` and `insights`; it is advice to crawlers, not access control.

- Analytics events, surveys and the Cloudflare beacon run only after the visitor allows analytics (`sodConsent`). Do-Not-Track or Global Privacy Control records analytics as declined when no choice has been made yet.
- Operational error reports (`js/core/ops.js`) and Sentry run without analytics consent, on the legal basis of **legitimate interests (keeping the site working)**, as stated in `privacy.html`. This is a deliberate decision. Without consent, ops reports use a visit-only ID that is deleted when the tab closes. Sentry stores no replays.
- `privacy.html` lists every storage key the site writes. `tools/storage-keys.mjs` is the single list, and `tests/unit/storage-keys.test.mjs` fails when the code uses a key that is not on it (a typo shows up here), when `privacy.html`, `PERSONAL_KEYS` (sign-out) or `SITE_KEYS` (account deletion) disagree with it, or when a key on it is no longer used. On 16 November 2026 the test found seven keys missing from `privacy.html` (`daniel_audio_orb_v1`, `daniel_audio_rate_v1`, `daniel_audio_play_hint_v1`, `daniel-shelf:last`, `scroll_section`, `cmap-key-open`, `cmap-globe-intro`). They are display and position preferences; they were added to the preferences row and the policy's effective date moved to 16 November 2026.
- **Decided (16 November 2026):** deleting an account clears only that account's own stash keys, not other accounts' (see the stash line above).
- The right to object in `privacy.html` covers legitimate-interest uses only. Study events are consent-based, so readers stop them by withdrawing consent (13 November 2026).
- Google Fonts load from `fonts.googleapis.com` on every page before any consent choice, on the basis of legitimate interests. This is disclosed but not yet changed. Self-hosting the fonts would remove it.

## Secrets

| Secret | Lives in | Used by |
|---|---|---|
| `RATE_GATE_SECRET` | Cloudflare Pages environment | `/__rate` |
| `TURNSTILE_SECRET`, `HUMAN_PASS_KEY` | Cloudflare Pages environment (`context.env` in `functions/_middleware.js`) | `/__human-pass` (503 if either is missing) and `exhibit_report_edge()` for `/csp-report` & edge rate-limit telemetry (`HUMAN_PASS_KEY` required post-`030`) |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets, `production` environment | The deploy job |
| `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` | GitHub Actions secrets | `.github/workflows/db-backup.yml`. It stops if either is missing |
| Supabase publishable key, Turnstile site key, Sentry DSNs | In the code, **on purpose** | All three are designed to be public |

No browser code calls a paid API (OpenAI, Stripe, Resend and the like), so no paid key has to reach the browser. The site has no build step, so no build tool can copy a `.env` value into the shipped files. `.env*` is git-ignored and the deploy script leaves it out.

### Secret exposure check (18 November 2026)

A check against a common failure in AI-built apps: secret keys in the JavaScript every visitor downloads, `/.env` reachable on the live site, and paid keys with no spending limit.

| Check | How | Result |
|---|---|---|
| Live files | Fetched 112 URLs (about 2.3 MB) from 11 pages and every script they import. Searched for Stripe, OpenAI, Anthropic, Resend, AWS, GitHub, Supabase secret and service-role keys, private keys, JWTs, and `secret`/`api_key`/`access_token` assignments | No match. The only keys found are the three public ones in the table above |
| Repository | `git grep` over every tracked file, and `git log --all -p` over every commit, for the same patterns | No match. No JWT anywhere. No `.env` file was ever committed |
| Local `.env.local` | Variable names read, values not | `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only, both public. No code reads the file |
| Private paths | 20 paths on the live site: `/.env`, `/.env.local`, `/.env.production`, `/.git/config`, `/.git/HEAD`, `/package.json`, `/server.py`, `/wrangler.toml`, `/vercel.json`, an example config, `/functions/`, `/tools/`, `/db/`, `/docs/`, `/.github/`, `/qa/`, `/backups/`, `/workers/`, and two `../` forms | All `404`. Bodies checked: "Not Found", or the site's 404 page |
| Spending: Supabase | Dashboard, organisation list | Both Supabase organisations are on the Free Plan |
| Spending: Cloudflare | Dashboard, Billing → Subscriptions and Workers plans | One subscription: Workers Free, active. The free plan stops at 100,000 Workers requests a day instead of charging. 101 were used on the day of the check. The rate gate's Durable Object (`ExhibitRateGate`, SQLite storage) runs on this plan |
| Spending: Sentry | Settings → Subscription | Developer plan, no payment method on file, $0.00 additional spend. This period: 2 of 5,000 errors and about 11,000 of 5,000,000 spans. The code sends 10% of traces (`tracesSampleRate: 0.1`) and no session replays |

None of the three services has a card that a flood of traffic could charge. If one is ever upgraded to a paid plan, set a hard spending limit there and update this table.

## Local server (`server.py`)

- Binds `127.0.0.1` only.
- Answers only if the `Host` header is `127.0.0.1:<port>` or `localhost:<port>`, which blocks DNS rebinding.
- Serves an allow-list of file extensions and refuses dotfiles and directory traversal.
- CORS allows only the two local origins.
- Files with no extension are refused, the same as unknown extensions (19 November 2026; before, `/_headers` was served locally).
- Each request starts with no byte range left over. Before 19 November 2026 a `HEAD` request with `Range` on a kept-alive connection made the next plain `GET` send only the range's bytes and then stall. `tests/unit/audit-fixes-2026-11-19.test.mjs` sends that pair.

## CI hygiene

- Every third-party GitHub Action is pinned to a full commit hash.
- The default token is `contents: read`. Only the alert job may write issues.
- Production deploys run only on pushes to `master`, after lint and every test suite pass, and inside the `production` environment.
- Every `actions/checkout` sets `persist-credentials: false`, so the token is not left in the runner's git config. No job runs git commands (OWASP GitHub Actions cheat sheet).
- `.github/dependabot.yml` proposes weekly updates for actions and npm packages, each held back 7 days after release (`cooldown`), so a freshly compromised release is not picked up at once.
- `.npmrc` sets `ignore-scripts=true`, so `npm ci` runs no package install scripts. On 13 November 2026 only `fsevents` (Mac-only, optional) had one, and `package.json` has no lifecycle scripts.
- `tests/unit/supply-chain.test.mjs` and `tests/unit/worker-keepalive.test.mjs` check all workflows (including `.github/workflows/security-checks.yml`) for SHA-pinned actions, `persist-credentials: false`, minimal `permissions`, and no risky triggers (`pull_request_target`, `workflow_run`, `issue_comment`).
- `vendor/MANIFEST.json` pins package, version, and canonical LF SHA-256 digests for all **21** runtime files in `vendor/`; `tests/unit/vendor-manifest.test.mjs` verifies every file on every CI run (cross-platform LF normalization for text files, raw bytes for binary files).
- The full OWASP review, with open gaps and their reasons, is `docs/archive/2026-11-13-SECURITY-ASSESSMENT-OWASP.md` (13 November 2026).

## Security tests

| Command | What it proves |
|---|---|
| `npm run test:security` | 23 attack-style checks (penetration audit) against the code, mocked services and the live database. Runs weekly (Monday 04:00 UTC) and on demand via `.github/workflows/security-checks.yml`; also run locally before merging security changes. PT-19 and PT-20 prove guest writes without a human pass are refused; PT-23 proves a pass cannot be granted without the edge key. |
| `node tools/security/verify_db_drift.mjs` | Read-only live Postgres drift check (RLS, policies, triggers, `search_path`) when `SUPABASE_DB_URL` is set; exits cleanly without it (unit-tested in `tests/unit/worker-keepalive.test.mjs`). |
| `tests/unit/edge-hardening.test.mjs` & `human-pass.test.mjs` | Dedicated `human_pass` `15/min` bucket, `Origin`/`Content-Type` guards, `/csp-report` 10 s isolate throttle, SQL rules, and guest human-pass gating. |
| `tests/unit/vendor-manifest.test.mjs` | Canonical LF SHA-256 integrity of all 21 runtime files under `vendor/` against `vendor/MANIFEST.json`. |
| `npm test` | Includes `tools/verify/verify-headers.mjs`, CSP hashes and policy, private-path routing, rate limiting, quiz integrity and desk privacy checks. |
| `node tools/smoke.mjs` | The live headers, the private paths, the `/__rate` refusal, and one public database read (also backed by the Cloudflare Worker 15-min keep-alive cron). |
