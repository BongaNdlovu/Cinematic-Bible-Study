# How This Website Is Built (Simple English)

> **What this guide is:** A plain-English tour of **The Shelf of Daniel** website (`https://cinematic-bible-study-daniel.pages.dev`). It explains how the site works, where everything lives, and the rules you must never break — without heavy tech jargon.
>
> **Other Simple-English guides:** [Security](SECURITY_ARCHITECTURE.md) · [Speed & Performance](PERFORMANCE.md) · [Look & Design (UI)](UI.md) · [What Slows Us Down & File Cleanup Audit](2026-11-29-friction-and-organization-audit.md)
>
> **Full technical version:** [`ARCHITECTURE.md`](../../ARCHITECTURE.md)

**Last checked:** 2026-11-29 (checked against the live website, code, and live database).

---

## 1. The Big Picture in One Paragraph

**The Shelf of Daniel** is a guided 11-part study of the Book of Daniel with an interactive 3D bookshelf, a historical map and globe, a 3D museum gallery, quizzes, personal notes, and completion certificates.

There is **no traditional web server** running our own custom backend code 24/7. Instead:
- **Cloudflare Pages** serves all the web pages, pictures, styles, text, and 3D models directly to visitors as plain files — fast and cheap.
- **Supabase (a hosted Postgres database)** stores user accounts, saved study progress, personal notes, quiz answers, reader reviews, and certificates.
- Because the visitor's browser talks directly to Supabase, **we never trust the browser**. All real security checks — who can see what, whether a quiz answer is right, who is a moderator, and how fast someone can submit forms — happen strictly inside the database or at a small **Cloudflare border guard** (called middleware) before anything is saved.

---

## 2. What the Website Has (By the Numbers)

- **11 web pages** (Home bookshelf, Study desk, Map of History, 3D Gallery, Account, Reader Reviews, Moderator Insights dashboard, Privacy, Terms, 404 Not Found, and a legacy Shelf redirect).
- **11 study sittings** with **55 quiz questions** total (5 questions per sitting).
- **129 JavaScript code files** and **44 CSS design files** written directly by hand (no big JavaScript framework like React).
- **26 compressed 3D models** (like the Daniel 2 statue and vision symbols) shown using Three.js.
- **20 database tables** in Supabase — every single one locked down with database access rules.
- **Automated safety checks:** 33 unit test suites (283 checks), 25 project checks, 37 real-browser tests, 23 security attack tests, and 22 live-site health checks.

---

## 3. The 12 "Do Not Break" Rules

Before anyone (human or AI) changes a single line of code, these rules protect real users and keep the site working:

1. **Never rename saved data names.** Readers already have saved progress, bookmarks, and notes stored in their browser and database. Never rename browser storage keys (listed in `tools/storage-keys.mjs`), web address parameters like `?sheet=` or `?next=`, or database tables and columns.
2. **Register every new browser storage item in 4 places.** If you save a new piece of data in the browser, you must add it to: (1) `tools/storage-keys.mjs`, (2) the Privacy page (`privacy.html`), (3) the sign-out cleanup list (`js/core/auth.js`), and (4) the delete-account cleanup list (`js/pages/account/account.js`). Automated tests block you if you miss one.
3. **Keep files in their 4 clean lanes:**
   - `core/` — shared plumbing used by 2 or more pages.
   - `features/` — shared reader features (like the Message Desk or Reviews) used by 2 or more pages.
   - `content/` — study text, map data, and shelf data (kept separate from screen code).
   - `pages/<page>/` — code that belongs to just one page. **One page may never borrow files from another page's folder.**
4. **Always write full file paths starting with `/` when importing JavaScript.** Write `'/js/pages/study/references.js'`, never `'./references.js'`. When we publish the site, our deploy script stamps a unique fingerprint onto every file name; relative paths break that system.
5. **Do not copy-paste shared helpers or inject CSS from JavaScript.** Use the shared helper box `SiteCore` (`js/core/core.js`), and always put styling in `.css` files — never create `<style>` tags using JavaScript.
6. **Keep code files short and simple.** Automated code checks block files over 800 lines, functions over 100 lines, or overly tangled logic (complexity over 44). A handful of older large files are temporarily excused while we split them up.
7. **Rebuild generated files when you edit source files.** For example, if you edit the master study text (`js/content/sheets-data.js`), run `node tools/build_study_sheets.mjs` so the 11 individual sitting files stay in sync.
8. **Never send quiz answers or hints to the browser.** All 55 correct answers, explanations, and wrong-answer hints stay locked in the database (`exhibit_quiz_keys`) and are checked on the server one answer at a time.
9. **Every inline script in HTML must be pre-approved.** Our security header (`_headers`) lists an exact digital fingerprint (`sha256-...`) for every small inline script. Adding a new one without updating its fingerprint makes the browser block it.
10. **Never expose private project files to the public internet.** Internal folders (`docs/`, `tools/`, `db/`, `tests/`, etc.) and root guide files (`README.md`, `ARCHITECTURE.md`, etc.) are stripped before upload AND blocked with a `404 Not Found` wall just in case. Also, normal page visits must stay plain static files so they don't burn through our free Cloudflare quota.
11. **Update the database before code that needs it.** Run new database SQL changes first, then deploy the website code that uses them. When removing an old safety fallback, do the reverse: deploy the new code first, then remove the old fallback.
12. **Use the word "sitting" in new work, and keep docs updated.** Older files used "sheet", "lesson", or "exhibit", but all new code and writing should call each study unit a **sitting**, and any site change should be noted in `docs/engineering/CHANGELOG.md`.

---

## 4. The 11 Web Pages and Who Can Open Them

| Page | Who Can Open It? | What It Does |
|---|---|---|
| `index.html` | Anyone | The 3D bookshelf showing all 11 sittings (locked for guests), rotating reader notes, and welcome guide. |
| `study.html` | Signed-in members | The main reading desk: page-turning book or scroll mode, diagrams, mind maps, audio read-along, quizzes, notes, focus timer, and certificates. |
| `map.html` | Signed-in members | Interactive historical map of Daniel's empires, with a timeline slider and an optional 3D globe. |
| `gallery.html` | Signed-in members | Interactive 3D museum hall showing the Daniel 2 statue and prophetic symbols, with guided tours and lighting controls. |
| `account.html` | Anyone (for sign-in) / Members | Sign in with Google, accept terms, manage your profile and certificate name, set up moderator 2-step verification, export your data, or delete your account. |
| `reviews.html` | Anyone can read; members can write | Public wall of approved reader notes ("Witnesses") and a form to submit yours. |
| `insights.html` | Moderators only (with 2-step code) | Study analytics dashboard and a printable 6-page project report. |
| `privacy.html` | Anyone | Plain privacy policy listing every item stored in a visitor's browser. |
| `terms.html` | Anyone | Website terms of use. |
| `404.html` | Anyone | Friendly "page not found" screen. |
| `shelf.html` | Anyone | Old address that automatically sends visitors to `index.html`. |

---

## 5. How the Main Journeys Work

### Signing In and Unlocking Sittings
- Visitors sign in using **Google only** (no passwords or phone numbers to manage or leak).
- Guests see the 3D bookshelf locked and are gently guided to `account.html` to sign in.
- Once signed in, **Sitting 0** is open immediately. Answering all 5 quiz questions in a sitting unlocks the next sitting, all the way through Sitting 10.
- **Moderators** (site operators) need an extra lock: their confirmed email must be on the moderator list, they must sign in with Google, and they must enter a 6-digit authenticator code (two-step verification).

### Quizzes and Certificates
- When a reader picks a quiz answer, the browser sends the choice to the database (`verify_quiz_answer`).
- The database checks the hidden answer table, records a pass if correct, and returns feedback.
- After passing all 11 sittings (all 55 questions), the reader can ask the database (`issue_exhibit_certificate`) to mint an official certificate with a unique ID like `SD-2026-XXXXXXXX`.

### Saving Progress and Notes Without Losing Work
- Your reading progress, highlights, and notes are saved **on your own device first** so they feel instant and survive a flaky internet connection.
- After a 6-second pause, the browser syncs them up to Supabase.
- If you had the site open on two devices at once, the site merges both copies safely instead of wiping one out.
- If two people share the same computer and switch Google accounts, each person's unsent work is tucked away in a private stash (`baProgressStash:<uid>` / `baStudySyncStash:<uid>`) so nobody's notes ever leak to someone else.

### Stopping Spam From Signed-Out Visitors
- Even signed-out guests can sometimes send anonymous error reports, surveys, or consented usage stats.
- To stop bots from flooding the free database, guests must first pass a quick invisible human check (**Cloudflare Turnstile**).
- Our Cloudflare border guard verifies that check and asks Supabase for a **12-hour human pass**. Without that pass, the database rejects guest writes automatically.

---

## 6. How Publishing, Backups, and Costs Work

- **Publishing (`tools/deploy-cloudflare-pages.ps1`):** Whenever approved code is merged into `master`, GitHub automatically runs our tests, bundles and shrinks the CSS, stamps a unique 12-character fingerprint onto every static file, strips out private project folders, uploads the clean folder to Cloudflare Pages, and runs 22 live checks on the real site.
- **Health monitor (`.github/workflows/health.yml`):** Every 15 minutes, GitHub checks that the live site is healthy. This ping also keeps our free-tier Supabase database awake (Supabase pauses free databases after 7 days of total silence).
- **Weekly encrypted backups (`.github/workflows/db-backup.yml`):** Every Sunday at 03:00 UTC, GitHub exports the database, locks it with strong AES-256 encryption so nobody can read it even though the code repo is public, deletes the unencrypted copy, and stores the locked backup for 90 days.
- **Cost guardrails:** The site runs on **free plans** for Supabase, Cloudflare Pages/Workers (capped at 100,000 Worker requests/day), and Sentry error tracking (no credit card on file, 10% trace sampling, session recording turned off).

---

## 7. Current Watch-Outs (Plain Summary)

1. **Database updates are still run by hand:** SQL changes in `db/migrations/` are pasted into the Supabase website manually, which recently caused a couple of older fixes to drift out of sync until we audited and re-applied them on 2026-11-29.
2. **GitHub pauses scheduled jobs after 60 quiet days:** If nobody commits code for 60 days, GitHub stops the 15-minute health ping and weekly backups, which could eventually let the free Supabase database fall asleep.
3. **Slow automated browser tests:** The full Playwright browser test run takes about 40–50 minutes on GitHub's free runners because 3D graphics run on software CPUs instead of real graphics cards.
4. **Penetration tests run manually:** Our 23 security attack checks (`npm run test:security`) are not part of automatic CI yet, so developers must remember to run them after security changes.
5. **A few leftover old items:** One unused table (`site_notices`), one unused rate-check endpoint (`/__rate`), and one outdated check script (`verify_pending_migrations.mjs`) are still sitting around waiting for cleanup.
