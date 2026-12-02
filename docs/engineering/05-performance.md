# 5. Performance

**Last verified:** 2 December 2026 (sitting previews added on `feature/sitting-previews`; earlier: 30 November 2026 (full pass against hardened local `master`; concise reference in [`PERFORMANCE.md`](../../PERFORMANCE.md)))

This chapter covers what keeps the site fast: caching, how files load, how the 3D scenes manage memory, and the size budgets that tests enforce.

**Not measured in this pass:** real-user load times, Core Web Vitals, and frame rates. Use `tools/perf/pressure-test.mjs` (Playwright, runs against the live site by default) to measure them.

## 1. Caching (`_headers`)

| Path | Cache rule | Why it is safe |
|---|---|---|
| `/`, `/*.html` | `max-age=0, must-revalidate` | Pages always check for a new version |
| `/js/*`, `/css/*`, `/bible/*`, `/models/*` | 1 year, `immutable` | The deploy renames each file with a content fingerprint, so a changed file gets a new URL |
| `/vendor/supabase/*`, `/vendor/leaflet/*`, `/vendor/three/build/*`, `/vendor/sentry/*` | 1 year, `immutable` | Fingerprinted at deploy |
| `/assets/shelf/covers/*` | 1 year, `immutable` | Cover file names already carry a hash (for example `vol-00-cf920485.jpg`) |
| Other `/assets/*` and `/vendor/*` | 1 hour, `stale-while-revalidate` 1 day | Not fingerprinted |

### Fingerprinting at deploy

`tools/hash-release-assets.mjs` renames these files with a 12-character content hash, and rewrites every reference to them in HTML, JS and CSS:

- `models/` (`.glb`, `.gltf`)
- `bible/` (`.json`)
- `vendor/supabase`, `vendor/leaflet`, `vendor/three/build`, `vendor/sentry`
- `css/`
- `js/` (`.js`, `.mjs`)

It also updates the CSP hashes of any inline script whose text changed. `tools/verify/verify_hash_release.mjs` tests it.

A file is hashed only after the files it references, so its name changes when they do. As of 30 November 2026, `js/pages/gallery/` is a **strict DAG with zero import cycles** (shared state lives in the `gallery-state.js` leaf, enforced by `tests/unit/gallery-dag.test.mjs`). `tools/hash-release-assets.mjs` still retains joint cycle-hashing defensively, and `verify_hash_release.mjs` still tests that a change anywhere in a cycle renames the whole cycle.

ES module imports between site files use root paths (`'/js/pages/gallery/tour.js'`): the tool rewrites references by their full path, so it would miss `./tour.js`. `tests/unit/import-paths.test.mjs` enforces this rule via an AST check across all of `js/`.

### CSS minification at deploy

`tools/minify-release-css.mjs` (PostCSS) minifies every stylesheet in the bundle, including those in subfolders such as `css/pages/study/parts/` (since 16 November 2026), which also removes CSS comments. `tools/verify/verify_css_minify.mjs` tests it, including that the study parts shrink by at least a quarter in total.

**Stylesheets are merged at deploy** (since 19 November 2026). The source keeps one file per study feature. On 19 November 2026 the deploy began merging each page's unbroken runs of stylesheet links (`tools/merge-release-css.mjs`), which reverses the earlier "no build step" decision for CSS only, at the owner's request after the 19 November audit. On a staged copy, 89 links on 11 pages became 15 files; the study page's 35 local stylesheet links became 3. The measured effect is in the table below.

| Change (19 November 2026) | What it saves | Where |
|---|---|---|
| Merged stylesheets | 32 fewer stylesheet requests on the study page | `tools/merge-release-css.mjs` |
| No map data on the study page | `js/content/map-data.js` is no longer imported there; its 8-epoch list was identical to the fallback in `study-app.js` | `js/pages/study/main.js` |
| Bible text and Strong's load when the Scripture panel is shown | `bible/kjv.json` (85,987 bytes) and `bible/strongs-daniel.json` (182,983 bytes) wait for the panel; `bible/sheet-passages.json` still loads at once for the chapter badge | `js/pages/study/scripture.js` |
| Audio cue files load on the first Play | One cue file per sitting | `js/pages/study/read-along.js` |
| Lazy images | The 8 horizon cards use `loading="lazy"`. The 3 atmosphere images were tried and put back to eager: on a throttled phone, lazy loading made the largest paint 0.8 s later (7.57 s against 6.73 s) | `js/pages/study/horizon.js` |
| Glossary linking walks the text once | Same output on all 11 sittings (compared in a browser); 255 ms instead of 3,650 ms summed over the sittings, desktop, no throttling | `js/content/sheet-glossary.js` |
| Start-up queries run once | Desk, dashboard, authenticator card, analytics and reviews subscribe to sign-in changes only after their first run | `desk.js`, `dashboard.js`, `mfa.js`, `analytics.js`, `reviews.js` |
| Book reader re-paginates only on typography changes | Class changes on `<html>`/`<body>` from dialogs no longer re-paginate | `js/pages/study/book-reader.js` |
| Mind maps | The page-wide observer runs only in full screen; a map that turns compact stops its animation loop | `mindmap.js`, `mindmap-render.js` |
| Audio orb | The audio context is suspended 1.6 s after a pause or the end | `js/pages/study/audio-orb.js` |
| Map globe intro | Skipped when the browser asks to save data or reports a 2G or 3G connection | `js/pages/map/map.js` |
| Animations | The audio equaliser and the connect-button sheen animate `transform` instead of `height` and `left` | `study-audio.css`, `19-sitting-page.css` |

**Measured on 19 November 2026** with `tools`-style Playwright runs on one machine, against minified copies served locally: a 390 px phone with 4× CPU slowdown and Slow 4G (1.6 Mbps, 150 ms), and a 1440 px desktop with no throttling. "Before" is the code after audit group 2; "after" adds this change.

| Page | Measure | Before | After |
|---|---|---|---|
| Study, sitting 7, phone | Requests | 136 | 100 |
| Study, sitting 7, phone | Load | 33.5 s | 28.9 s |
| Study, sitting 7, phone | Total blocking time | 18.4 s | 10.4 s |
| Study, sitting 7, phone | Longest task | 9.6 s | 4.0 s |
| Study, sitting 7, desktop | Load | 8.9 s | 6.5 s |
| Study, sitting 0, desktop | Load | 21.9 s | 1.4 s |

First paint on the phone came out slower with merged stylesheets in this local test: 3.1–3.3 s without merging against 3.7–3.9 s with it on the study page, and 1.33 s against 1.62 s on the home page (both with eager atmosphere images). Chrome's network throttling may apply its bandwidth limit to each request separately, which would favour many small files, so this was not taken as the real effect. Before the deploy, the live home page (9 stylesheet requests, real network, phone with 4× CPU slowdown) had a median first paint of 904 ms over 5 runs. After the deploy (PR #46), the same test gave medians of 880 ms and 872 ms in two runs of 5, with 3 stylesheet requests. So on the real network merging did not slow first paint; the difference from 904 ms is within run-to-run variation.

Not changed, with reasons: the `invite-breathe` sheen keeps its `box-shadow` pulse (it is already paused offscreen by an `IntersectionObserver` in `lesson-connect.js`); `flow-travel` runs once per diagram, not in a loop; P-06 (smaller Sentry bundle) and P-11 (`defer` on core scripts) were left out by decision. The other follow-ups from the 19 November audit were since fixed without a visual redesign: P-09 now keeps the weather worker uncreated until the reader opens the Atmosphere drawer, starts the focus timer or picks a preset (see [Loading](#2-loading)), `lap-beckon` pauses offscreen through the same observer pattern, and `acct-pulse` moved from a `box-shadow` repaint to a GPU-composited `opacity` crossfade on a `::after` pseudo-element (`css/features/account.css`).

JavaScript and HTML are **not** minified. Their comments ship to readers as written: the 12 November bundle's `study-app.4c181f2f6b9d.js` still held 351 comments. Keep comments short for that reason (see [UI rules](06-ui.md#ui-rules-worth-keeping)).

## 2. Loading

- **Pages are plain files.** No server code runs for a page view (see [How it works](02-how-it-works.md#1-a-request-reaches-the-site)).
- **Module entry loading (since 16 November 2026):** Every page with page-specific logic loads one `<script type="module" src="js/pages/<page>/main.js">` (deferred automatically by HTML spec) after the minimal classic pre-parse scripts (`vendor/sentry/…`, `sentry.js`, `core.js`, `cinema.js`, `consent.js`, plus `book-open.js` and `vendor/supabase/supabase.js` on `study.html`). Only `book-open.js` and `consent.js` run synchronously during HTML parsing so the opening curtain and consent state apply before first paint.
- **Content loads when needed:**

| What | When it loads | Code |
|---|---|---|
| A sitting's full text | When that sitting is opened | `js/content/sheets/index.js` |
| The certificate maker | When it is first used | `study.html` (`data-certificate`) |
| The 3D globe on the map | When the globe view is opened, and for the short globe intro once per browser session unless reduced motion is on (checked 19 November 2026: `map.js` keeps `cmap-globe-intro` in `sessionStorage`) | `GLOBE_SRC` in `js/pages/map/map.js` |
| Article images | Lazily (`loading="lazy"`) | `study-app.js`, `loadSheet` |
| Gallery hall backgrounds | Prefetched, then cached | `prefetchHall` and `setHallBackdrop` in `js/pages/gallery/gallery.js` |
| The weather scene | When the reader opens the Atmosphere drawer, starts the focus timer, or picks a preset. Nothing on boot, `resize` or `visibilitychange` starts it while the page sits idle (`weatherShouldRun()` gates the restart), and it stops when the timer pauses with the drawer closed. Fixed 19 November 2026 — the worker used to be created on page load. | `weatherShouldRun`, `startWeatherAnimation`, `pausePomodoro` in `js/pages/study/focus-timer.js`; the boot and `visibilitychange` wiring in `js/pages/study/study-app.js` |

### Sitting previews

Each preview loads its opening clip with `preload="none"`, so no audio downloads until the reader presses play. The 11 clips are 64 kb/s mono and total 11,487,250 bytes; the 11 share images total 874,729 bytes (measured 2 December 2026). The roadmap image loads lazily.

## 3. 3D scenes

| Technique | Detail | Code |
|---|---|---|
| Compressed models | Meshopt geometry and WebP textures, built by `npm run compress*` from sources in `models/originals/` (not committed) | `tools/compress/` |
| Model cache | Least-recently-used, 6 models at most. The statue (`assembled` / `full_body`) is always kept; the 3 most recently shown, and the single model on screen (`mountedSingleKey`, since 29 November 2026, audit item 15), are never evicted. Evicted models are freed from the GPU. | `GLTF_LRU_CAP`, `evictGltfs`, `isGltfEvictable`, `disposeGltfScene` in `js/pages/gallery/model-cache.js` |
| Material copies | Copies made for the gold, clay, wireframe and lighting looks are released when a model is removed. Shared originals are left alone. | `releaseExhibitMaterials` in `js/pages/gallery/gallery.js` (added 12 November 2026) |
| Hall textures | Up to 4 cached. Since 19 November 2026 a second download of the same image is freed instead of replacing the cached texture. Covered by `tests/unit/audit-coverage-2026-11-19.test.mjs` | `HALL_CACHE_CAP`, `keepHallTex()` in `js/pages/gallery/hall-backdrop.js` |
| Model downloads in flight | A model asked for again while it is still downloading waits for that download instead of starting another (`loadingGlb` in `js/pages/gallery/model-loader.js`, 19 November 2026). Covered by `tools/verify/verify_audit_followups.mjs` (under reduced motion with a held `lion.glb` response) | `loadingGlb` |
| Gallery environment map | The `PMREMGenerator` and `RoomEnvironment` used once at start-up are freed right after. Covered by `tools/verify/verify_audit_followups.mjs` | `js/pages/gallery/gallery.js` |
| Shelf book maps | One texture serves as both the roughness and the metalness map of a spine, flat spine or foil cover (`ormPair()` in `js/pages/index/shelf.js`). Before 19 November 2026 each was uploaded twice. The GPU saving was not measured. Covered by `tools/verify/verify_audit_followups.mjs` | `ormPair()` |
| Download timeouts | A model download that hangs is cancelled through the loading manager's abort signal | The GLB load helper in `js/pages/gallery/gallery.js` (`manager.abortController.abort()`) |

## 4. Size budgets (enforced by tests)

`tools/verify/verify_hero_budget.mjs` (part of `npm test`) fails if:

| Asset | Budget |
|---|---|
| Any image loaded eagerly on the home page | 400 KB |
| A shelf cover | 600 KB |
| A thumbnail | 64 KB |

## 5. Network traffic from the browser

| Stream | Limits |
|---|---|
| Study events | Batches of 10, a flush every 10 s, at most 12 requests and 60 rows a minute per tab. Failed batches give back their row budget. |
| Surveys | 5 an hour per device |
| Operational reports | Batches of 10 from a queue of 20, a flush every 10 s |
| Progress and notes sync | A push waits 6 s after the last change. Retries back off (progress: 7, 12 and 24 s waits, up to 8 tries; notes: 7, 15 and 30 s waits, up to 5 tries). A failing notes pull retries at most 8 times. |
| Error tracing (Sentry) | 10% of page loads |

## 6. Motion and battery

- `prefers-reduced-motion` is honoured in **31 stylesheets** (measured 29 November 2026 across all 44 CSS files), and in the scripts that animate: `cinema.js`, `study-app.js`, `map.js`, the gallery and the home shelf.
- The home notes carousel stops while hovered, focused, paused or when the tab is hidden (`stopped()` in `js/pages/index/home.js`).
- The focus timer counts wall-clock time, so background-tab throttling cannot slow it (12 November 2026).

## 7. Local server

`server.py` is multi-threaded, with 256 KB thread stacks and a request queue of 128. It supports byte ranges, so audio and video can seek. `tools/verify/verify_load.mjs` sends 40 overlapping study requests and expects all of them to return `200`.

## Performance tooling

| Tool | What it does |
|---|---|
| `tools/perf/pressure-test.mjs` | Playwright run against a base URL (live site by default) |
| `tools/verify/verify_hero_budget.mjs` | Image size budgets |
| `tools/verify/verify_load.mjs` | Local server under concurrent load |
| `tools/verify/measure_shelf.mjs` | Shelf measurements |
