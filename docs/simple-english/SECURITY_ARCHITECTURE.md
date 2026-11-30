# How We Keep the Website Safe (Simple English)

> **What this guide is:** A plain-English explanation of how **The Shelf of Daniel** protects user data, stops hackers and spam bots, guards quiz answers, and prevents private files from leaking.
>
> **Other Simple-English guides:** [Architecture](ARCHITECTURE.md) · [Speed & Performance](PERFORMANCE.md) · [Look & Design (UI)](UI.md) · [What Slows Us Down & File Cleanup Audit](2026-11-29-friction-and-organization-audit.md)
>
> **Full technical version:** [`SECURITY_ARCHITECTURE.md`](../../SECURITY_ARCHITECTURE.md)

**Last checked:** 2026-11-30 (checked against hardened code, 310 unit tests, and live Supabase after migrations `019`, `029`, `030`; `031` was applied on 30 November 2026).

---

## 1. The Golden Rule of Our Security

**Never trust the visitor's web browser.**

Anyone can open Developer Tools in Chrome or Firefox, read all our website files, change values in memory, or send fake requests directly to our database. That is completely normal for a static website.

Because of this, **no real security decision is made in the browser**:
- Hiding a button in the browser is only for convenience.
- Real checks — "Are you logged in?", "Are you a moderator?", "Did you get this quiz question right?", "Are you spamming us?" — are enforced inside our **Supabase Postgres database** or inside our **Cloudflare border guard** (`functions/_middleware.js`), where visitors cannot tamper with the code or see our secret keys.

---

## 2. The 8 Unbreakable Security Rules

1. **Never put secret keys in browser code.** The only 3 public IDs allowed in website code are our public Supabase project key, our Turnstile site key, and our Sentry error-reporting address — all three are designed to be public. Real secrets (`TURNSTILE_SECRET`, `HUMAN_PASS_KEY`, `RATE_GATE_SECRET`) live strictly on Cloudflare's servers.
2. **Never put quiz answers or explanations in browser files.** All 55 answers, wrong-answer hints, and explanations stay inside a locked database table (`exhibit_quiz_keys`) that browsers cannot read directly.
3. **Never allow random inline scripts in our security policy.** Our `_headers` file blocks untrusted scripts from running even if an attacker somehow injected text into a page. Only 8 pre-approved inline scripts (matched by their exact digital fingerprint) are allowed to run.
4. **Never publish internal folders or engineering guides.** Private folders (`docs/`, `tools/`, `db/`, `tests/`, `workers/`, etc.) and root guides (`README.md`, `ARCHITECTURE.md`, etc.) are removed before upload AND blocked with a `404 Not Found` wall if anyone tries to visit them.
5. **Never weaken moderator checks.** To act as a moderator, the database requires **four proofs at once**: (a) your confirmed email is in the moderator list, (b) you signed in with Google, (c) you registered an authenticator app, and (d) your current session has passed that 2-step authenticator code (`aal2`).
6. **Never trust editable profile metadata for permissions.** User-editable fields cannot grant admin rights, and every privileged database function locks down its search path and explicitly grants access only to the exact role that needs it.
7. **Always clean untrusted text with one shared tool.** Any user text shown on screen must go through `SiteCore.escapeHtml()` so nobody can sneak clickable scripts into reviews or notes (preventing XSS attacks).
8. **Respect visitor privacy consent.** Study analytics, surveys, and Cloudflare Web Analytics stay off unless the visitor explicitly accepts them (`sodConsent === 'accepted'`). Only basic crash/error reporting runs without consent so we know if the site is broken.

---

## 3. Our 7 Layers of Defense (Like Locks on a Building)

### Layer 1: Browser Safety Rules (`_headers`)
Every page comes with strict instructions telling the visitor's browser what is allowed:
- **Content Security Policy (CSP):** Lists the exact websites our pages may talk to (our own site, Supabase, Cloudflare Turnstile/Analytics, Sentry, map tiles, and Google Fonts). Everything else is blocked.
- **No framing (`X-Frame-Options: DENY`):** Other websites cannot embed our site inside a hidden frame to trick users into clicking things (clickjacking).
- **HTTPS only (`Strict-Transport-Security`):** Forces encrypted connections for a full year.
- **Hardware locked off (`Permissions-Policy`):** Explicitly blocks camera, microphone, and GPS location access because the site never needs them.

### Layer 2: Private-File Wall (Before Upload + At the Door)
- Before uploading to Cloudflare Pages, our deploy script strips out all internal code, backups, tests, source data, and markdown guides — and **aborts the entire deploy** if any forbidden file slips through.
- Even if someone guesses a private URL like `/db/migrations/001.sql` or `/SECURITY_ARCHITECTURE.md`, Cloudflare's border guard intercepts it and returns a plain `404 Not Found`.

### Layer 3: Speed Bumps at the Edge (Rate Limiting)
A dedicated Cloudflare Worker (`exhibit-rate-gate`) counts requests per IP address in 1-minute windows so one person or bot cannot hammer our endpoints:
- Security violation reports (`/csp-report`): max **10 per minute** per IP, requires a valid CSP/JSON `Content-Type` (`415` otherwise), writes to the database at most once every **10 seconds** per edge worker (kept separate from rate-limit alerts), and strips out URLs/personal details to keep only the short rule name.
- Guest human-pass endpoint (`/__human-pass`): dedicated **15 per minute** per IP bucket, plus cross-origin `Origin` (`403`) and `application/json` `Content-Type` (`415`) checks **before** touching the Durable Object or Turnstile.
- Internal rate-check probe (`/__rate`): max **240 per minute** per IP (requires secret `RATE_GATE_SECRET`; kept intentionally for active smoke and security probes).
- If the rate-limit checker ever has an outage, reading pages still works, while write endpoints safely pause with `503 Service Unavailable` instead of letting floods through.

### Layer 4: Guest Human Check (Stopping Anonymous Bot Spam)
When a signed-out visitor sends a survey or consented event:
1. The browser quietly runs **Cloudflare Turnstile** to confirm a real human is there.
2. Our Cloudflare border guard (`/__human-pass`) verifies that token with Cloudflare using our private `TURNSTILE_SECRET`.
3. If valid, it uses our private `HUMAN_PASS_KEY` to tell Supabase to grant a **12-hour human pass** in the `exhibit_human_passes` table.
4. A database guard (`exhibit_require_human_pass`) checks every guest write: if there is no valid 12-hour pass, the write is rejected on the spot. *(An older unauthenticated bypass was permanently removed on 2026-11-29 in migration `030`.)*

### Layer 5: Safe Sign-In, 2-Step Moderator Locks, and Clean Account Deletion
- **Google-only sign-in:** No passwords to guess, steal, or leak. Turnstile bot checks are also turned on for login endpoints.
- **Locked sign-in redirects:** After signing in with Google, Supabase will only send users back to our official live site or local developer address (`127.0.0.1:8000`) — never an attacker's site.
- **Clean sign-out:** Signing out tries to finish saving pending work (up to 6 seconds), wipes all personal keys from the browser, and ignores late background replies so nothing writes back after sign-out.
- **True account deletion:** Deleting your account (`exhibit_delete_my_account`) removes your personal rows across all tables, strips your ID from historical analytics rows so they become anonymous, and deletes your login record. (Operator accounts that own active public notices are protected from accidental self-deletion.)

### Layer 6: Database Locks, Daily Limits, and Auto-Cleanup
- **100% locked tables:** All **20 tables** in our database have Row-Level Security (RLS) turned on.
- **10 vault-only tables:** Ten sensitive tables (quiz answers, quiz passes, certificates, moderator list, human passes, edge keys, rate-limit counters, help replies, password failures, migrations) have **zero direct browser access** — browsers can only interact with them through narrow, audited database functions.
- **Strict size and speed limits in Postgres:** Even if someone bypasses the website UI and sends raw requests straight to Supabase, the database itself enforces strict caps — for example:
  - Progress & notes updates: max **1 update every 6 seconds** (progress ≤ 64 KB, notes ≤ 1.2 MB).
  - Quiz checks: max **60 per minute**.
  - Reader reviews: max **3 new reviews/day**, **20 edits/day**, and any edit by a normal reader automatically resets the review back to **pending moderator approval** so nobody can sneak spam past moderation by editing an approved review.
  - Help notes: max **3 per day**; certificates: max **5 per day**; guest events & surveys have both per-person and site-wide daily caps.
- **Automatic cleanup (`pg_cron`):** Old anonymous events (over 90 days) and anonymous surveys (over 180 days) are automatically deleted every night, and leftover test rows are swept every hour. Migration `031-retention-and-cleanup.sql` (applied 30 November 2026) also adds 540-day retention for signed-in events and drops the confirmed-unused `site_notices` table.

### Layer 7: Safe Local Testing, Vendor Fingerprints, Locked Build Tools, and Encrypted Backups
- **Local dev server (`server.py`):** Listens only on your own computer (`127.0.0.1`), blocks fake host headers (DNS rebinding), and refuses to serve hidden files or folders outside the project.
- **Third-party file fingerprints (`vendor/MANIFEST.json`):** Every one of our **21** vendored library files (Three.js, Leaflet, Supabase, Sentry) has its exact SHA-256 fingerprint checked on every CI run (`vendor-manifest.test.mjs`) so tampering or accidental edits are caught immediately.
- **Supply-chain locks:** All GitHub Actions (including `.github/workflows/security-checks.yml`) are pinned to exact unchangeable commit IDs, `npm` blocks automatic install scripts (`ignore-scripts=true`), and dependency updates wait 7 days before landing so newly compromised packages get caught first.
- **Encrypted weekly backups:** Every Sunday, the database backup is encrypted with AES-256 before being saved as a GitHub artifact, and the unencrypted file is shredded immediately.

---

## 4. How We Verify Security Actually Works

| Check | What It Tests | Runs Automatically in CI? |
|---|---|---|
| **23 Penetration Tests** (`npm run test:security`) | Simulates real attacks: rate-limit flooding, fake headers, hidden file snooping, peeking at quiz answers, cross-site scripting (XSS), and bypassing guest human checks. | **Yes — weekly (Monday 04:00 UTC) + manual via `security-checks.yml`** (also run locally after security edits) |
| **Database Drift Check** (`tools/security/verify_db_drift.mjs`) | Read-only check verifying live Postgres RLS, policies, triggers, and `search_path` have not drifted. | Unit-tested in CI; run with `SUPABASE_DB_URL` against live DB |
| **Security & Policy Checks** (`npm test`) | Verifies `tools/verify/verify-headers.mjs`, all 8 CSP script hashes, deploy exclusions, quiz answer scrubbing, review rules, and moderator UI guards. | **Yes** |
| **Security Unit Tests** (`npm run test:unit`) | Tests middleware & edge hardening (`15/min` bucket, `Origin`/`Content-Type`, 10 s CSP throttle), guest human-pass flow, storage key cleanup, 21-file vendor SHA-256 manifest, and GitHub supply-chain locks. | **Yes** |
| **Live Site Smoke Test** (`node tools/smoke.mjs`) | Checks the live website's security headers, confirms 7 private paths return `404`, and checks `/__rate` returns `403`. | **Yes** (after every deploy + every 15 min) |
| **Supabase Security Advisors** | Built-in Supabase audit — confirmed clean after migrations `029` and `030`. | Manual check |
