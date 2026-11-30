# How the Website Looks and Feels (UI Guide — Simple English)

> **What this guide is:** A plain-English guide to **The Shelf of Daniel's** visual design, pages, stylesheets, pop-up stacking layers, keyboard controls, and accessibility rules.
>
> **Other Simple-English guides:** [Architecture](ARCHITECTURE.md) · [Security](SECURITY_ARCHITECTURE.md) · [Speed & Performance](PERFORMANCE.md) · [What Slows Us Down & File Cleanup Audit](2026-11-29-friction-and-organization-audit.md)
>
> **Full technical version:** [`UI.md`](../../UI.md)

**Last checked:** 2026-11-30 (checked across all 11 pages and 44 CSS stylesheets).

---

## 1. The Visual Style

- **Look and feel:** A dark, museum-and-archive aesthetic with warm burnished gold accents, parchment-style reading typography, and interactive 3D and historical map storytelling.
- **How screens are built:** Plain HTML, CSS, and vanilla JavaScript — no React or Vue. The Study page also uses pre-built Tailwind CSS helper classes (`css/pages/study/study-tailwind.css`).
- **Shared look on every page:** Every page shares the same smooth page-transition curtain (`cinema.css`), Terms popup (`terms-gate.css`), and privacy consent banner (`consent.css`). Almost every page also includes the slide-out **Message Desk** (`desk.css`).

---

## 2. What Each Page Looks Like

- **Home (`index.html`):** A 3D interactive wooden bookshelf holding 11 gold-foiled Daniel volumes (shown locked to signed-out guests), top navigation controls, a rotating reader-notes card with a pause button, and a welcome guide for first-time visitors.
- **Study (`study.html`):** The richest page on the site. Opens with a book-opening transition and lets readers switch between **Book-turning mode** and **Scroll mode**, choose **4 reading themes** (`charcoal`, `paper`, `white`, `night`), pick **5 text sizes** (`85%` to `150%`), or open **Projection mode** (`?project=1`) for teaching on a big screen. Includes a reading progress bar, 5 instrument tabs (Timeline, Map, Historical Context, Insights, Scripture), interactive diagrams and mind maps, a full-screen Story Reader, step-by-step Quizzes, Glossary/Strong's word cards, an Audio Read-Along player, Focus Timer with ambient weather, a Workbench for personal notes, and a Certificate maker.
- **Map (`map.html`):** A full-screen historical map powered by Leaflet, with a timeline slider, chapter cards, empire routes, search box, city/event dossier drawer, and an optional 3D globe.
- **Gallery (`gallery.html`):** A full-screen 3D museum hall where you inspect the Daniel 2 statue and vision symbols up close, switch between **4 visual study looks** (Burnished Gold, Museum Plaster, Wireframe Scan, Chiaroscuro), take a guided tour, or view still fallback pictures if the device cannot run 3D graphics.
- **Account (`account.html`):** Google sign-in screen for guests; personal hub for members (progress summary, saved notes count, certificate name, moderator 2-step authenticator setup, JSON data download, sign-out, and two-step account deletion).
- **Reviews (`reviews.html`):** Public wall of approved reader notes ("Witnesses"), a submission box for members, and an approve/reject queue for moderators.
- **Insights (`insights.html`):** Moderator-only analytics dashboard ("Toward 700" goal tracker, sitting funnel, survey ratings, graduates list, and a 6-page printable A4 report).
- **Policy & helper pages (`privacy.html`, `terms.html`, `404.html`, `shelf.html`):** Clean dark archive pages for privacy details, terms, "not found", and redirecting the old `/shelf.html` address to Home.

---

## 3. How Our CSS Files Are Organized

- Across the whole website there are **44 CSS files** (~672 KB before shrinking).
- **31 of those files** respect the user's **"Reduce Motion"** operating-system setting.
- **The Study page's numbered stylesheets (`css/pages/study/parts/01` through `24`):** These 24 files are loaded strictly in numeric order. Higher numbers override lower numbers when two rules clash — for example, `01-article.css` sets base paragraph styling, `15` and `20` handle light/night themes and projection mode (with 14 shared `--th-*` theme tokens across all 4 reading themes), `23` styles the full-screen Glossary word cards, and `24` styles the reading-progress bar.
- **Improving CSS `!important` debt:** Moving the 4 study reading themes onto `--th-*` variables cut Study-part `!important` overrides from **313 down to 276** (`node tools/count_important.mjs`), bringing the comment-free site-wide total down to **546** (`276` in Study parts, `108` in `book-reader.css`, `41` in `site.css`, `31` in `map.css`, `90` across remaining files). New edits should **not** add more `!important` hacks just to win a styling tug-of-war.
- **Key CSS rules:** Never inject `<style>` tags with JavaScript; keep shared class names scoped so cards in one place don't accidentally style cards in another; and never add CSS animations to book-reader font sizes (the book paginator must measure the new text size instantly).

---

## 4. Which Pop-Ups Sit on Top of Which (`z-index` Layers)

Think of the website's pop-ups like stacked sheets of glass. All shared layer heights are now defined in **one central ascending ladder of `--z-*` tokens in `css/core/site.css`** (verified by `tests/unit/ui-architecture.test.mjs`) so every overlay stylesheet stays in sync (Leaflet's map engine claims layers `400–1000`, so Map panels sit higher):

1. **Very top (always covers everything):**
   - Page-transition curtains (`--z-transition-sweep` / `--z-book-open`: `2147483000` / `2147482000` in `cinema.css`, `book-open.css`)
   - Terms-of-use agreement popup (`--z-terms-gate`: `5010` in `terms-gate.css`) and sync chip (`--z-sync-chip`: `5008`)
   - Study step-by-step Quiz dialog (`--z-task-flow`: `4000` in `task-flow.css`)
2. **Map page zone (sits above Leaflet map tiles):**
   - Map fullscreen controls (`3000`), Map Message Desk (`--z-map-desk` / `--z-map-desk-open`: `2300` / `2400`), Map info panels & dossiers (`1000–2300`)
3. **Study & general page zone (bottom to top):**
   - Floating survey/insight cards (`72`, above `--z-card: 70`)
   - Gallery/Shelf/Infographic pop-ups (`--z-drawer`: `100`)
   - Message Desk on non-map pages (`--z-desk-open`: `120`) and Welcome Onboarding (`140`)
   - Full-screen diagrams & mind maps (`--z-fullscreen`: `180`)
   - Story Reader (`--z-story`: `220`)
   - Reference panel opened inside a diagram (`--z-verify`: `240`) and Sitting Completion celebration (`241`)
   - Glossary / Strong's word card (`--z-term-overlay`: `260` — sits above every other Study layer)

---

## 5. Rules for Pop-Ups, Buttons, and Accessibility

1. **Pressing `Escape` closes only the top pop-up (`SiteCore.layers`).** `js/core/core.js` now provides a shared `SiteCore.layers` stack (`push`, `pop`, `top`, `has`, `handleEscape`) so `Escape` closes only the topmost registered pop-up in strict last-in-first-out order, and closing a word card or citation panel returns the reader to the exact scroll spot and button they came from.
2. **Keyboard focus stays trapped inside open dialogs.** While a modal is open, pressing `Tab` cycles inside that dialog using `SiteCore.trapFocus()` instead of wandering behind it.
3. **Diagrams use CSS full-screen, not browser Fullscreen.** Expanding a mind map or chart fills the window using CSS (`position: fixed; inset: 0`) so pop-ups and `Escape` work predictably. Only the Book Reader's "Full Screen" button uses the browser's native Fullscreen API — and it expands the whole page (`documentElement`) so pop-up dialogs don't disappear.
4. **Slow internet replies cannot overwrite the wrong screen.** Every button that talks to the server carries a ticket number; if the user already moved on before the reply came back, the old reply is safely ignored. Dangerous actions (like deleting something) ask twice.
5. **Auto-playing motion always has a Stop button.** The Map chronicle playback, Gallery guided tour, and Home reviews carousel all stop immediately when the user clicks or taps something. Gallery keyboard shortcuts ignore combos with `Ctrl`, `Alt`, or `Meta` so normal browser shortcuts like `Ctrl+F` keep working.
6. **Accessibility status:** All pages have proper language tags, screen-reader landmarks (`<header>`, `<main>`, `<nav>`, `<footer>`), polite status announcements, and "Reduce Motion" support. **What still needs a formal check:** automated color-contrast testing across all 4 reading themes, a full screen-reader walkthrough, and keyboard-only controls for the 3D Bookshelf and 3D Gallery.
