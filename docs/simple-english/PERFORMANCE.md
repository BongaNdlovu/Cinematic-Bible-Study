# How We Keep the Website Fast (Simple English)

> **What this guide is:** A plain-English look at how **The Shelf of Daniel** stays fast on phones and laptops — even with 3D graphics, interactive maps, audio read-alongs, and rich study pages — plus what still slows it down.
>
> **Other Simple-English guides:** [Architecture](ARCHITECTURE.md) · [Security](SECURITY_ARCHITECTURE.md) · [Look & Design (UI)](UI.md) · [What Slows Us Down & File Cleanup Audit](2026-11-29-friction-and-organization-audit.md)
>
> **Full technical version:** [`PERFORMANCE.md`](../../PERFORMANCE.md)

**Last checked:** 2026-11-30 (measured directly from the hardened codebase and assets).

---

## 1. How Files Are Prepared Before Going Live

We write plain HTML, CSS, and JavaScript without a heavy framework. Right before publishing to Cloudflare Pages, our deploy script (`tools/deploy-cloudflare-pages.ps1`) runs a 4-step speedup assembly line:

1. **Clean copy:** Copies only the files visitors actually need into `.pages-deploy/` and leaves out tests, docs, backups, and huge raw 3D source files.
2. **Glue CSS files together:** Combines separate CSS stylesheets into small bundles (`tools/merge-release-css.mjs`). For example, the Study page drops from **35 separate CSS downloads down to just 3**.
3. **Shrink CSS:** Strips spaces and comments from CSS (`tools/minify-release-css.mjs`), shrinking CSS by at least 25%.
4. **Stamp fingerprints on every file (`tools/hash-release-assets.mjs`):** Adds a 12-character code to every JS, CSS, Bible JSON, vendor library, and 3D model filename. That lets browsers safely keep files saved on disk for **1 full year** — because whenever a file changes, its filename changes too, so browsers automatically fetch the fresh copy.

*(Clean dependency order: the 3D Gallery used to have 11 JavaScript files that imported each other in a circle, but as of 2026-11-30 shared state lives in `gallery-state.js` so every import flows strictly one way with zero loops — verified by `gallery-dag.test.mjs` — while our fingerprinting tool still safely handles cycles if one ever appeared.)*

---

## 2. The 6 Speed Rules You Must Not Break

1. **Always write full paths starting with `/` in JavaScript imports** (like `'/js/pages/study/references.js'`, never `'./references.js'`), or our fingerprinting tool will miss them. Automated unit tests (`import-paths.test.mjs`) now enforce this automatically.
2. **Never use unminified Three.js files.** Always use the shrunk `.min.js` files (`vendor/three/build/three.core.min.js` and `three.module.min.js`). Our deploy guard blocks the full-size versions.
3. **Stay inside image size limits** (checked automatically by `verify_hero_budget.mjs`):
   - Images loaded immediately on the home page: **400 KB max**
   - Bookshelf cover images: **600 KB max**
   - Small thumbnails: **64 KB max**
4. **Do not load heavy features until the reader asks for them:**
   - The weather background (`weather-scene.js`) stays asleep until the reader opens the Atmosphere drawer, starts the focus timer, or picks a weather preset.
   - The KJV Bible text (`84 KB`) and Strong's lexicon (`179 KB`) only download when the reader opens the Scripture panel.
   - Audio timing files only load when the reader presses Play. Certificates, mind maps, the 3D globe, and each sitting's lesson text load only when opened.
5. **Keep JavaScript comments brief.** Unlike CSS, our JavaScript files are not minified at deploy, so long comments get downloaded by every visitor.
6. **Animate only smooth properties (`transform` and `opacity`) and pause offscreen animations** so phones don't overheat or drain battery.

---

## 3. How Browser Caching Works

- **Web pages (`index.html`, `study.html`, etc.):** Always checked fresh (`max-age=0`) so visitors immediately see the newest version of the site.
- **Fingerprinted files (JS, CSS, Bible text, 3D models, shelf covers, main libraries):** Cached for **1 full year** (`immutable`) because every update gives the file a brand-new name.
- **Other pictures and helper assets:** Cached for **1 hour**, and updated quietly in the background for up to 24 hours.

---

## 4. What Weighs the Most in the Project (Measured 2026-11-30)

| Type of File | How Many | Total Size | Biggest Items |
|---|---|---|---|
| **JavaScript (`js/`)** | 142 files | 2.79 MB (source; the 570 KB master text file is split so readers only download 1 sitting at a time) | `artifact-registry.js` (99 KB); all 5 code monoliths (`shelf.js`, `gallery.js`, `book-reader.js`, `study-app.js`, `desk.js`) now split ≤ 800 lines |
| **CSS design (`css/`)** | 44 files | 672 KB before shrinking (study page shrinks to ~255 KB combined) | `gallery.css` (52 KB), `map.css` (45 KB), `04-story.css` (38 KB), `shelf.css` (37 KB) |
| **Third-party libraries (`vendor/`)** | 21 runtime files + `MANIFEST.json` | 1.60 MB total (SHA-256 verified in CI) | Three.js core + module (718 KB combined), **Sentry bundle (285 KB)**, Supabase client (213 KB), Leaflet maps (144 KB) |
| **3D Models (`models/`)** | 26 shipped models | **56.9 MB** total (compressed with Meshopt + WebP; ~1.7 GB of raw originals never ship) | `bear.glb` (3.86 MB), `years1260.glb` (3.29 MB), `ram.glb` (2.99 MB), `leopard.glb` (2.88 MB) |
| **Bible data (`bible/`)** | 3 JSON files | 356 KB | Strong's dictionary (179 KB, lazy), verse badges (93 KB), KJV Bible (84 KB, lazy) |
| **Media & images (`assets/`)** | 344 files | 207 MB (audio read-alongs, infographics, hall backdrops, covers) | Loaded per sitting or only when needed |

---

## 5. Smart Runtime Tricks That Keep Screens Smooth

- **Fast glossary linking:** Scanning all 11 sittings to link glossary terms used to take ~3.65 seconds; a single-pass rewrite cut that to **~0.25 seconds**.
- **Smarter book-page layout:** Turning book pages only recalculates when the screen width or font size actually changes — opening a popup dialog no longer forces the book to re-measure every page.
- **Friendly to 3D graphics memory (GPU):**
  - The 3D Gallery keeps at most **6 models in memory at once** (`GLTF_LRU_CAP = 6`). When you open more, it cleanly throws away the oldest unused models from your graphics card (while always keeping the main statue and your 3 most recent models handy).
  - If you click a model twice while it's still downloading, it reuses the same download instead of fetching it twice.
  - On slow connections (2G/3G, Data Saver mode) or when "Reduce Motion" is turned on, the Map skips the heavy 3D globe intro.
- **Friendly to our Free-Tier Database:** Analytics events and error logs wait 10 seconds and ship in small batches of 10; progress and note saves wait 6 seconds between pushes so one active reader never floods Supabase.

---

## 6. Measured Speed & What We Can Still Improve

**Real measurements (from 2026-11-19 after CSS bundling and lazy-loading):**
- **Home page on a throttled device:** First paint dropped to **~0.87 seconds** (down from 9 CSS downloads to 3).
- **Study Sitting 7 on a slow 4G phone:** Downloads dropped from **136 → 100**, load time **33.5 s → 28.9 s**, and page freeze time (TBT) cut almost in half (**18.4 s → 10.4 s**).
- **Study Sitting 0 on desktop:** Load time dropped from **21.9 s → 1.4 s**.

**Four big speed improvements still waiting on the shelf:**
1. **Trim the Sentry error-tracker file:** Every page downloads a **285 KB** Sentry file that includes video-style "Session Replay" code we turned off. Swapping to a smaller Sentry bundle without Replay saves wasted downloads on every single page.
2. **Shrink JavaScript on deploy:** Right now our JavaScript files ship unminified with comments intact. Minifying JS during deploy would make initial page loads lighter.
3. **Host fonts ourselves:** Every page makes **7 external requests to Google Fonts** before consent. Saving those font files locally in our own project removes external round-trips and speeds up page load.
4. **Slim down the heaviest 3D models:** A few vision models (`bear.glb` at 3.86 MB, `years1260.glb` at 3.29 MB) are still heavy on mobile data and could use tighter texture limits or lower-detail mobile versions.
