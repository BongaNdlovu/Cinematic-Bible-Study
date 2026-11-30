# Performance Architecture — The Shelf of Daniel

> **Purpose:** Agent- and engineer-ready performance reference covering the release asset pipeline, caching rules, lazy-loading boundaries, Three.js WebGL memory management, network rate pacing, and enforced budgets.
>
> **Companion docs:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`SECURITY_ARCHITECTURE.md`](SECURITY_ARCHITECTURE.md) · [`UI.md`](UI.md) · Deep dive: [`docs/engineering/05-performance.md`](docs/engineering/05-performance.md)

**Last verified:** 2026-11-30 (against hardened local `master` and measured repo asset sizes).

---

## 1. Performance Model & Release Pipeline

Static HTML pages and JS modules ship directly without a JS bundler, while CSS and cacheable static assets go through a **deploy-time optimization pipeline** inside `tools/deploy-cloudflare-pages.ps1`:

```mermaid
flowchart LR
    Src["Source Repo\n11 HTML · 142 JS (2.79 MB)\n44 CSS (672 KB) · 26 GLBs (56.9 MB)"]
    Stage["1. Clean Stage (.pages-deploy/)\nbuild-shelf-data.mjs + robocopy exclusions"]
    Merge["2. CSS Merge\ntools/merge-release-css.mjs\n89 links → 15 bundles\n(study.html: 35 → 3)"]
    Min["3. CSS Minify\ntools/minify-release-css.mjs\nPostCSS (strips comments, >=25% shrink)"]
    Hash["4. Content Fingerprinting\ntools/hash-release-assets.mjs\n12-char SHA hashes (DAG order)\n+ CSP inline-script hash update"]
    CDN["5. Cloudflare Pages CDN\nHTML: max-age=0, must-revalidate\nHashed assets: 1 yr immutable"]

    Src --> Stage --> Merge --> Min --> Hash --> CDN
```

### Non-Negotiable Performance Invariants (For AI Agents)
1. **Never import site ES modules with relative paths (`'./foo.js'`).** Always use root paths (`'/js/pages/...'`) so `tools/hash-release-assets.mjs` rewrites every reference to its fingerprinted filename (enforced by `tests/unit/import-paths.test.mjs`).
2. **Never add or reference unminified Three.js (`three.core.js` / `three.module.js`).** Always load the `.min.js` builds (`vendor/three/build/three.core.min.js`, `vendor/three/build/three.module.min.js`); `tools/verify/verify_pages_deny.mjs` and `tools/deploy-cloudflare-pages.ps1` reject unminified copies.
3. **Respect image size budgets** (enforced by `tools/verify/verify_hero_budget.mjs` in `npm test`):
   - Any eagerly loaded home-page image: **≤ 400 KB**
   - Any shelf cover (`assets/shelf/covers/`): **≤ 600 KB**
   - Any thumbnail: **≤ 64 KB**
4. **Never initialize heavy subsystems on idle page load:**
   - Weather worker (`js/pages/study/weather-scene.js`) must stay uncreated until the reader opens the Atmosphere drawer, starts the focus timer, or picks a preset (`weatherShouldRun()`).
   - `bible/kjv.json` (84.0 KB) and `bible/strongs-daniel.json` (178.7 KB) load only when the Scripture panel is opened.
   - Audio cue JSON loads on first Play; `certificate.js`, `mindmap.js`, `globe.js`, and `js/content/sheets/sheet-N.js` load on demand.
   - Never re-add `js/content/map-data.js` to `study.html`.
5. **Keep JS comments concise:** JavaScript and HTML are **not** minified at deploy, so comments ship verbatim to browsers.
6. **Animate GPU-composited properties (`transform`, `opacity`) and pause offscreen animations** via `IntersectionObserver` (used by `invite-breathe` in `lesson-connect.js`, `lap-beckon` in `lesson-player.js`, and `acct-pulse` `::after` opacity crossfade in `css/features/account.css`).

---

## 2. Caching & Content Fingerprinting (`_headers` + `tools/hash-release-assets.mjs`)

| Path Pattern | `Cache-Control` | Fingerprinted? | Rationale |
|---|---|---|---|
| `/`, `/*.html` | `public, max-age=0, must-revalidate` | No | Browsers always fetch fresh HTML pointing to latest hashed asset URLs |
| `/js/*`, `/css/*`, `/bible/*`, `/models/*` | `public, max-age=31536000, immutable` | Yes (12-char hash at deploy) | Content changes produce a new URL |
| `/vendor/supabase/*`, `/vendor/leaflet/*`, `/vendor/three/build/*`, `/vendor/sentry/*` | `public, max-age=31536000, immutable` | Yes (12-char hash at deploy) | Content changes produce a new URL |
| `/assets/shelf/covers/*` | `public, max-age=31536000, immutable` | Pre-hashed (`vol-00-<hash>.jpg`) | Immutable cover files |
| Other `/assets/*` & `/vendor/three/examples/*` | `public, max-age=3600, stale-while-revalidate=86400` | No | Short cache with background revalidation |

**Dependency-ordered hashing (`verify_hash_release.mjs` + `gallery-dag.test.mjs`):**
`tools/hash-release-assets.mjs` hashes leaf dependencies before dependents so a changed leaf bubbles a new filename upward. As of 2026-11-30, `js/pages/gallery/` is a **strict DAG** (`gallery-state.js` leaf, **0 import cycles**, enforced by `tests/unit/gallery-dag.test.mjs`). `hash-release-assets.mjs` retains joint cycle-hashing defensively so even a future cycle cannot break 1-year `immutable` caches.

---

## 3. Asset Inventory & Payload Footprint (Measured 2026-11-30)

| Asset Class | Count | Total Size (Source / Shipped) | Heaviest Files & Notes |
|---|---|---|---|
| **JavaScript (`js/`)** | 142 files (45,048 lines) | 2.79 MB (source; `sheets-data.js` 569.5 KB is excluded from deploy; sittings load individually from `js/content/sheets/sheet-0..10.js`) | `artifact-registry.js` 98.9 KB, `study-app.js` / `book-reader.js` / `gallery.js` / `shelf.js` / `desk.js` all split ≤ 800 lines |
| **CSS (`css/`)** | 44 files | 672 KB source → merged & PostCSS-minified at deploy (study merged bundle ~255 KB) | `gallery.css` 52.0 KB, `map.css` 45.4 KB, `04-story.css` 38.3 KB, `shelf.css` 37.0 KB, `study-tailwind.css` 35.6 KB |
| **Vendor libs (`vendor/`)** | 21 runtime files + `MANIFEST.json` | 1.60 MB total (SHA-256 verified by `vendor-manifest.test.mjs`) | `vendor/three/build/three.core.min.js` 371.4 KB, `vendor/three/build/three.module.min.js` 346.7 KB, `vendor/sentry/bundle.tracing.replay.feedback.min.js` **284.8 KB**, `vendor/supabase/supabase.js` 213.2 KB, `vendor/leaflet/leaflet.js` 144.1 KB, `vendor/three/examples/jsm/loaders/GLTFLoader.js` 112.2 KB |
| **3D Models (`models/`)** | 26 shipped `.glb`s | **56.91 MB** shipped (Meshopt + WebP); `models/originals/` (~1.7 GB) is gitignored & never deployed | `bear.glb` 3.86 MB, `years1260.glb` 3.29 MB, `ram.glb` 2.99 MB, `leopard.glb` 2.88 MB, `goat_horn.glb` 2.87 MB, `azure_altar.glb` 2.82 MB |
| **Bible Corpus (`bible/`)** | 3 JSON files | 355.6 KB | `strongs-daniel.json` 178.7 KB (lazy), `sheet-passages.json` 92.9 KB (eager badge), `kjv.json` 84.0 KB (lazy) |
| **Static Assets (`assets/`)** | 344 tracked files | 207.42 MB (audio read-alongs, infographics, hall backdrops, shelf covers, plates, thumbs) | Loaded per sitting or prefetched on demand |

---

## 4. Runtime Optimizations & Lazy-Loading Boundaries

### Study Page (`study.html`)
- **Stylesheet merge:** 35 local stylesheet `<link>` tags collapse into 3 merged, minified bundles at deploy (`tools/merge-release-css.mjs`).
- **Single-pass glossary auto-linking:** `js/content/sheet-glossary.js` walks text nodes once (skipping `svg`, `[hidden]`, `.chain-ascii`) — reduced total linking time across all 11 sittings from ~3,650 ms to ~255 ms (measured 2026-11-19).
- **Pagination discipline (`js/pages/study/book-reader.js`):** Width-only `ResizeObserver`, typography-gated re-pagination (dialog class toggles on `<html>`/`<body>` do not trigger re-pagination), sticky resize pin (`s.pin`), and `transition: none` on `.br-root .br-flow p` so font-size changes measure synchronously.
- **Reading-progress meter (`js/pages/study/read-meter.js`):** Batched to `requestAnimationFrame` (zero work in background tabs).
- **Audio & mind maps:** `audio-orb.js` suspends its `AudioContext` 1.6 s after pause/end; `mindmap.js` stops its animation loop when compact and only runs its page-wide observer in full screen; `focus-timer.js` tracks wall-clock timestamps so background-tab timer throttling cannot drift.
- **Startup query deduplication:** `desk.js`, `dashboard.js`, `mfa.js`, `analytics.js`, and `reviews.js` subscribe to auth changes only after their initial boot query completes.

### 3D Gallery (`gallery.html`), Home Shelf (`index.html`) & Globe (`map.html`)
- **GLTF LRU cache (`js/pages/gallery/model-cache.js`):** `GLTF_LRU_CAP = 6`. Never evicts the assembled statue, the 3 most recently displayed models, or `mountedSingleKey` (currently mounted single exhibit). Eviction disposes geometries, materials, and textures from the GPU (`disposeGltfScene`).
- **Study-mode material disposal:** `releaseExhibitMaterials` disposes cloned gold/plaster/wireframe materials when swapping artifacts without touching shared originals.
- **In-flight deduplication & abort:** `loadingGlb` (`model-loader.js`) shares one promise for concurrent requests to the same `.glb`; hanging downloads abort via `manager.abortController.abort()`.
- **Environment & backdrop disposal:** `PMREMGenerator` and `RoomEnvironment` are disposed immediately after startup; `HALL_CACHE_CAP = 4` (`keepHallTex()` disposes duplicate concurrent downloads instead of leaking textures).
- **Shelf ORM texture sharing:** `ormPair()` in `js/pages/index/shelf.js` reuses a single texture for roughness and metalness maps instead of uploading twice.
- **Globe intro network awareness:** `js/pages/map/map.js` skips the 3D globe intro when `navigator.connection.saveData` is set, on 2G/3G links, or under `prefers-reduced-motion`, and runs it at most once per session (`cmap-globe-intro` in `sessionStorage`).

### Client Network Pacing (Protecting Supabase Free Tier)
- `js/features/analytics.js`: batches of 10, flush every 10 s, max 12 requests & 60 rows/min per tab; surveys capped at 5/hr per device.
- `js/core/ops.js`: queue capped at 20, batches of 10 every 10 s.
- `js/features/progress-sync.js` & `js/features/study-sync.js`: 6 s debounce matching the Postgres 6-second update rate gate; exponential backoff retries (progress: 7/12/24 s up to 8 tries; notes: 7/15/30 s up to 5 tries; notes pull: up to 8 retries).
- Sentry: `tracesSampleRate: 0.1`, session replays off.

---

## 5. Measured Benchmarks & Known Performance Debt

**Measured 2026-11-19 (after PR #46 CSS merge & lazy loads):**
- Live home page (4× CPU throttle, real network, cache disabled, 5 runs): median first paint **872–880 ms** (3 stylesheet requests) vs. **904 ms** prior (9 requests).
- Local throttled study Sitting 7 (390 px phone, 4× CPU, Slow 4G): requests **136 → 100**, load **33.5 s → 28.9 s**, TBT **18.4 s → 10.4 s**, longest task **9.6 s → 4.0 s**.
- Local desktop study Sitting 0: load **21.9 s → 1.4 s**.

**Tracked performance opportunities (not yet implemented):**
1. **Sentry bundle bloat (`P-06`):** `vendor/sentry/bundle.tracing.replay.feedback.min.js` is **284.8 KB** loaded on every page even though session replays are disabled; switching to a tracing+feedback-only bundle removes the unused Replay payload.
2. **Unminified JS shipping:** `js/` ships unminified with comments (~2.79 MB source across 142 files); adding deploy-time JS minification (or stripping comments) would cut transfer size on initial page loads.
3. **External Google Fonts (`fonts.googleapis.com`):** 7 external font requests load on every page before consent (also previously caused Playwright `load` timeouts in CI). Self-hosting WOFF2 subsets removes the third-party round-trip and privacy disclosure.
4. **Heavy `.glb` models:** Several beast/vision models remain 2.6–3.9 MB each (`bear.glb` 3.86 MB, `years1260.glb` 3.29 MB); progressive LOD or tighter WebP texture caps would improve mobile gallery loads.

**Performance verification tools:**
- `node tools/verify/verify_hero_budget.mjs` (image size budgets, in `npm test`)
- `node tools/verify/verify_css_minify.mjs` & `node tools/verify/verify_hash_release.mjs` (in `npm test`)
- `node tools/verify/verify_load.mjs` (40 concurrent requests against `server.py`, in `npm test`)
- `node tools/perf/pressure-test.mjs` (Playwright live performance pressure test)
