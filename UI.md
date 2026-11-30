# UI Architecture — The Shelf of Daniel

> **Purpose:** Agent- and engineer-ready UI reference covering all 11 pages, CSS cascade & theme architecture, the complete z-index stacking map, modal/focus/Escape contracts, accessibility rules, and UI anti-patterns to avoid.
>
> **Companion docs:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`SECURITY_ARCHITECTURE.md`](SECURITY_ARCHITECTURE.md) · [`PERFORMANCE.md`](PERFORMANCE.md) · Deep dive: [`docs/engineering/06-ui.md`](docs/engineering/06-ui.md)

**Last verified:** 2026-11-30 (against hardened local `master`, 44 CSS files, 11 HTML pages).

---

## 1. Visual System & Component Model

- **Aesthetic:** Dark museum/archive editorial aesthetic with burnished gold accents, parchment/charcoal typography, and spatial 3D/cartographic storytelling.
- **No frontend UI framework:** All DOM components are plain vanilla JS modules (one script owns each component's DOM) styled by plain CSS stylesheets, plus precompiled Tailwind utility classes on `study.html` (`css/pages/study/study-tailwind.css`, built via `npm run build:tailwind` — nothing compiles in the browser).
- **Shared shell across pages:** Every page loads `css/core/cinema.css` (page transitions), `css/core/terms-gate.css` (terms modal), and `css/core/consent.css` (analytics consent banner). All pages except `privacy.html`, `terms.html`, and `shelf.html` also load `css/features/desk.css` (message desk drawer).

---

## 2. Page-by-Page UI Anatomy

| Page | Primary UI Regions | Themes / Modes | Key UI Modules |
|---|---|---|---|
| `index.html` | 3D interactive bookshelf (11 volumes with gold/locked cover foils), top Shelf controls + Site nav, rotating readers' notes card with pause button, first-visit onboarding modal, live-region loader & toasts | Dark museum theme | `js/pages/index/shelf.js`, `shelf-helpers.js`, `home.js`, `js/features/onboard.js` |
| `study.html` | Book-opening intro (`book-open.js`), sitting spine with sticky reading-progress meter (`read-meter.js`), book-turning view (`book-reader.js`) & scroll view, 5 instrument tabs (Timeline, Map, Historical Context, Insights, Scripture), interactive diagrams/mind maps, full-screen story reader, step-by-step quiz dialog (`task-flow.js`), glossary/Strong's full-page term cards (`term-overlay.js`), audio read-along player + floating audio orb, focus timer + weather scene, workbench, competency record, on-demand certificate maker | **4 reading themes** (`charcoal`, `paper`, `white`, `night`), **5 font sizes** (`85%`–`150%`), **Projection mode** (`?project=1` → `--reading-font-size: 22px`), Book vs. Scroll mode | `js/pages/study/study-app.js` + ~28 ES modules (`diagrams/*`, `book-reader.js`, `mindmap*.js`, `task-flow.js`, `term-overlay.js`, `scripture.js`, `workbench*.js`, `competency.js`, `certificate.js`, `lesson-player.js`, `audio-orb.js`, `read-meter.js`) |
| `map.html` | Full-viewport Leaflet chronicle map, year timeline scrubber + cartouche + chapter cards, era/route overlays, search popover, event/city dossier drawer, on-demand Three.js 3D globe (`globe.js`) | Map basemaps (`baMapBasemap`), 2D Map vs. 3D Globe | `js/pages/map/map.js`, `map-render.js`, `map-dom.js`, `map-header.js`, `globe.js` |
| `gallery.html` | Full-viewport Three.js exhibit hall, era cells & timeline rail, clickable 3D info nodes, Study Lab drawer (lights/dust/camera), artifact dossier, guided tour, WebGL-unavailable still-image fallback | **4 study looks**: Burnished Gold, Museum Plaster, Wireframe Scan, Chiaroscuro | `js/pages/gallery/gallery.js`, `artifact-registry.js`, `panels.js`, `dossier.js`, `tour.js`, `study-looks.js`, `explode.js` |
| `account.html` | Google OAuth sign-in & terms card; signed-in hub (progress summary, notes count, certificate name, moderator TOTP MFA setup/challenge card, consent/preferences, JSON data export, sign-out, two-step account deletion) | Dark archive theme | `js/pages/account/account.js`, `mfa.js` |
| `reviews.html` | Approved readers' notes wall (`exhibit_public_reviews()`), member submission/edit card, moderator approve/reject queue | Dark archive theme | `js/features/reviews.js`, `review-helpers.js` |
| `insights.html` | Moderator-only analytics dashboard ("Toward 700" counter, sitting funnel, survey/NPS tiles, graduates list, printable 6-page A4 SID report); friendly `aal1 → aal2` prompt if MFA step is pending | Dark dashboard + `@media print` A4 report layout | `js/pages/dashboard/dashboard.js`, `dashboard-data.js`, `dashboard-format.js`, `sid-report.js` |
| `privacy.html`, `terms.html`, `404.html`, `shelf.html` | Static policy pages (with complete browser-storage table in `privacy.html`), 404 fallback, legacy redirect | Dark archive theme | Classic core scripts only (`404.html` has `js/pages/404/main.js`) |

---

## 3. CSS Architecture & Cascade Order (`css/`)

**Measured totals (2026-11-30):** 44 CSS files · ~672 KB unminified · **546 comment-free `!important` declarations** (`276` in `css/pages/study/parts/*.css` per `node tools/count_important.mjs`, down from `313`; `108` in `css/pages/study/book-reader.css`; `41` in `css/core/site.css`; `31` in `css/pages/map/map.css`; `90` across remaining 17 files) · **31 stylesheets** include `@media (prefers-reduced-motion: reduce)`.

### Study Page 24-Part Cascade (`css/pages/study/parts/`)
`study.html` links all 24 parts in strict numeric order (verified by `tests/unit/study-css.test.mjs`). **File number = cascade precedence** (a higher-numbered file wins specificity ties). `20-themes-and-projection.css` defines 14 semantic `--th-*` theme tokens (`--th-bg`, `--th-surface`, `--th-card-bg`, `--th-card-shadow`, `--th-ink`, `--th-strong`, `--th-muted`, `--th-accent`, `--th-border`, `--th-chrome-bg`, `--th-chrome-border`, `--th-input-bg`, `--th-input-ink`, `--th-placeholder`) across all 4 reading themes (`charcoal`, `paper`, `white`, `night`), cutting its `!important` count from `81` to `44`:

| # | File | Focus | `!important` |
|---|---|---|---:|
| `01`–`03` | `01-article.css`, `02-citations.css`, `03-chain.css` | Base article typography *(root `.article-body p` `!important`)*, verse citations, chain diagrams | 5 |
| `04`–`09` | `04-story.css`, `05-comparison-table.css`, `06-flow.css`, `07-mindmap.css`, `08-diagram-shell-and-print.css`, `09-diagram-fullscreen.css` | Story reader (38.3 KB), comparisons/tables, flows, mind maps (30.1 KB), print & full-screen diagram shell | 150 |
| `10`–`14` | `10-desk.css`, `11-lesson-blocks.css`, `12-bible-and-player.css`, `13-audio.css`, `14-infographics-and-glossary.css` | Desk layout *(root `.article-body h4` `!important`)*, lesson blocks, Scripture panel, audio UI, infographics/glossary | 44 |
| `15`–`19` | `15-themes-paper-white.css`, `16-epoch.css`, `17-horizon.css`, `18-scripture-and-loading.css`, `19-sitting-page.css` | Light theme rules, epoch bar, horizon cards, loading states, sitting layout | 23 |
| `20`–`24` | `20-themes-and-projection.css`, `21-timeline.css`, `22-celebrate.css`, `23-term-page.css`, `24-read-meter.css` | Semantic `--th-*` themes & projection (`44` `!important`, down from `81`), timeline plate, completion banner, term overlay (`var(--z-term-overlay, 260)`), reading-progress meter | 54 |

### CSS Invariants for AI Agents
- **No runtime `<style>` tags:** Put all CSS in stylesheets; pass per-element dynamic values via CSS custom properties (enforced by `tests/unit/structure.test.mjs`).
- **Scope shared class names:** e.g., `css/features/insight-card.css` scopes prompt cards to `body > .insight-card` (via `:where()`) so it never collides with `article.insight-card` inside `#panel-insights` (`verify_insight_cards.mjs`).
- **Do not add new `!important` declarations to win specificity fights** (see `docs/engineering/important-inventory.md`; run `node tools/count_important.mjs` to track study-part counts).
- **Book-mode font transitions:** Keep `transition: none` on `.br-root .br-flow p` (`css/pages/study/book-reader.css`) so font-size changes apply synchronously before `repaginate()` measures column geometry.

---

## 4. Complete Z-Index Stacking Map (Centralized `:root --z-*` Ladder)

`css/core/site.css` defines the centralized ascending `:root --z-*` token ladder (verified by `tests/unit/ui-architecture.test.mjs`), and overlay stylesheets reference these tokens with exact numeric fallbacks (study/shared overlays sit in `30`–`260`, Leaflet on `map.html` occupies `400`–`1000` so map HUD and map-page desk sit in `2200`–`3000`, and global gates/transitions sit above both):

| Token (`css/core/site.css`) | `z-index` | Element / Layer | File |
|---|---:|---|---|
| `--z-transition-sweep` | `2147483000` | Cinema page transition curtain | `css/core/cinema.css` |
| `--z-book-open` | `2147482000` | Study book-opening transition overlay | `css/pages/study/book-open.css` |
| `--z-terms-gate` / `--z-sync-chip` | `5010` / `5008` | Global terms gate modal & sync/backdrop layer | `css/core/terms-gate.css`, `css/core/site.css` |
| `--z-task-flow` | `4000` | Study step-by-step quiz/task-flow dialog | `css/pages/study/task-flow.css` |
| *(map local)* | `3000` | Map full-screen/top modal controls | `css/pages/map/map.css` |
| `--z-map-desk-open` / `--z-map-desk` | `2400` / `2300` | Message desk open/closed **on `map.html` only** (`body.cmap-page .desk-root`) | `css/features/desk.css` |
| *(map local)* | `2300` / `2200` / `1000` | Map HUD panels, dossier, cartouche, hovered medals (above Leaflet's 400–800 panes) | `css/pages/map/map.css` |
| `--z-term-overlay` | `260` | Glossary & Strong's term page (`.term-page-overlay`, opens above all study layers) | `css/pages/study/parts/23-term-page.css` |
| *(study local)* | `241` | Sitting completion celebration banner (`#sitting-celebrate`) | `css/pages/study/parts/22-celebrate.css` |
| `--z-verify` | `240` | Reference panel opened from a full-screen diagram (`html.dfx-cite-open .sheet-verify`) | `css/pages/study/parts/09-diagram-fullscreen.css` |
| `--z-story` | `220` | Story reader (`.story-read`) | `css/pages/study/parts/04-story.css` |
| `--z-fullscreen` | `180` | Full-screen mind map & diagrams (`.mm.is-full`, `.chain.is-full`) | `07-mindmap.css`, `08-diagram-shell-and-print.css` |
| *(onboard local)* | `140` | Onboarding modal | `css/features/onboard.css` |
| `--z-desk-open` | `120` | Message desk open (`.desk-root.is-open`, non-map pages) | `css/features/desk.css` |
| `--z-drawer` | `100` | Gallery/shelf/infographic overlays & modals | `gallery.css`, `shelf.css`, `14-infographics-and-glossary.css` |
| `--z-unveil` / `--z-card` | `80` / `70` (`72`) | Unveil overlay (`80`), floating survey/insight prompt cards (`72`, `body > .insight-card`) | `css/core/site.css`, `css/features/insight-card.css` |
| `--z-desk` / `--z-nav` / `--z-grain` / `--z-vignette` | `45` / `40` / `31` / `30` | Closed desk launcher, site nav, film grain, vignette | `css/features/desk.css`, `css/core/site.css` |

---

## 5. Interaction, Overlay & Accessibility Contracts

1. **Full-screen diagrams vs. Fullscreen API:**
   - Mind maps, chains, tables, comparisons, and timelines expand via `position: fixed; inset: 0` (NOT the browser Fullscreen API) so app-level `Escape` layering and body-mounted dialogs stay intact.
   - Only the Book Reader's Full Screen button calls the Fullscreen API, and it targets `document.documentElement` (never a child box) so `document.body`-mounted dialogs (task-flow, term pages, story reader, toasts, `#sheet-verify`) remain visible.
2. **Focus trapping & shared `SiteCore.layers` LIFO `Escape` stack:**
   - All modals use `SiteCore.trapFocus()` (`js/core/core.js`).
   - `js/core/core.js` exports a frozen `SiteCore.layers` stack API (`push(id, onEscape)`, `pop(id)`, `top()`, `has(id)`, `handleEscape(ev)`) that dispatches `Escape` strictly LIFO (promoting duplicate-id re-pushes to the top and ignoring already-prevented events; verified by `tests/unit/ui-architecture.test.mjs`). One `Escape` closes **only** the topmost open layer; lower layers must check whether a higher overlay is open before reacting.
   - Closing a word card or citation panel restores scroll position (`paint(keepPlace)` in `scripture.js`) and returns keyboard focus to the trigger control.
3. **Async UI safety & lock ownership:**
   - Every async UI operation (quiz check, task-flow, report build, map flight, MFA challenge) uses a generation/ticket guard so stale replies never overwrite a view the user has left.
   - Lock keys return an ownership token (`desk.js`: `unlock(key, token)` ignores foreign tokens), and button disabled states check the exact same lock key.
   - Destructive UI actions confirm twice (`"Remove for you?"`) and always reset state on error.
4. **Auto-running motion & playback:**
   - Every autonomous loop (map chronicle playback, gallery guided tour, home review carousel) must expose an explicit stop control and immediately stop on user selection (`stopPlayback()`, `stopArtifactTour()`).
   - Gallery keyboard shortcuts ignore events with `Ctrl`/`Meta`/`Alt` pressed so browser shortcuts (`Ctrl+F`) still work.
5. **Accessibility baseline:**
   - `lang="en"` on all pages; semantic `<header>`, `<main>`, `<nav aria-label>`, `<footer>` landmarks.
   - Live regions (`role="status"`, `aria-live="polite"`) for loaders, toasts, and sitting spine; `#read-meter` uses `role="progressbar"` with `aria-valuenow` + `aria-valuetext` and hides its visual text (`aria-hidden`) so scrolling does not spam screen readers.
   - `prefers-reduced-motion` is honored across 31 stylesheets and all animating JS modules (`cinema.js`, `study-app.js`, `map.js`, `gallery.js`, `shelf.js`).
   - **Not yet formally audited:** full screen-reader walkthrough, automated WCAG color-contrast measurement across all 4 reading themes, and keyboard-only navigation of the 3D Three.js scenes.
