# The Shelf of Daniel (`Cinematic-Bible-Study`)

Guided 11-sitting historicist study of the Book of Daniel combining a book-turning study desk, an interactive historical chronicle map and 3D globe, a Three.js museum exhibit gallery (Daniel 2 statue and later visions), and member accounts with server-graded quizzes, cloud-synced progress/notes, and completion certificates.

- **Live site:** `https://cinematic-bible-study-daniel.pages.dev` (Cloudflare Pages)
- **Backend:** Supabase Postgres 17 (`ttlrspnfadmxkoyqvofh`, 100% RLS across 20 `public` tables, Google OAuth + moderator TOTP MFA)
- **Runtime:** Zero-bundler static HTML, vanilla ES2024 modules, plain CSS (+ precompiled Tailwind on `study.html`), Three.js `0.181.2`, Leaflet, Cloudflare Pages Functions, and an `ExhibitRateGate` Durable Object Worker.

---

## Documentation Map

Start here depending on what you need:

| Audience / Need | Document |
|---|---|
| **Full architectural context (engineers & AI agents)** | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| **Security model, trust boundaries, CSP, RLS & MFA** | [`SECURITY_ARCHITECTURE.md`](SECURITY_ARCHITECTURE.md) |
| **Release asset pipeline, caching, WebGL & budgets** | [`PERFORMANCE.md`](PERFORMANCE.md) |
| **Pages, CSS cascade, z-index ladder & a11y rules** | [`UI.md`](UI.md) |
| **Deep-dive engineering handbook (chapters 01–07 + changelog)** | [`docs/engineering/README.md`](docs/engineering/README.md) |
| **Database migrations & live production ledger (`001`–`031`)** | [`db/migrations/README.md`](db/migrations/README.md) |
| **UI/architecture friction & file organization audit** | [`docs/audits/2026-11-29-friction-and-organization-audit.md`](docs/audits/2026-11-29-friction-and-organization-audit.md) |
| **Plain-English versions of all core guides** | [`docs/simple-english/ARCHITECTURE.md`](docs/simple-english/ARCHITECTURE.md) |

> **Terminology crosswalk:** Use **sitting** in all new code, comments, and documentation. Legacy code, URLs, and database objects use `sheet` (`?sheet=`, `sheets-data.js`), `lesson`, `volume`, and `exhibit_*` (all Postgres tables). Never rename frozen storage keys (`tools/storage-keys.mjs`), URL parameters, or DB identifiers.

---

## Site Map (11 Entry Pages)

| Page | File | Access |
|---|---|---|
| Home (3D bookshelf) | `index.html` | Public (volumes display locked to guests) |
| Study desk | `study.html` | Members only (guests redirect to `account.html?next=…`) |
| Map of History + 3D globe | `map.html` | Members only |
| 3D exhibit gallery | `gallery.html` | Members only |
| Account & moderator MFA | `account.html` | Public sign-in; member hub |
| Readers' notes ("Witnesses") | `reviews.html` | Public read; member submit; moderator approve |
| Study insights & SID report | `insights.html` | Moderators only (`aal2` TOTP MFA required) |
| Privacy policy & storage disclosure | `privacy.html` | Public |
| Terms of use | `terms.html` | Public |
| Not found | `404.html` | Public |
| Legacy shelf redirect | `shelf.html` | Redirects to `index.html` |

---

## Repository Layout

```text
.
├── *.html, _headers, _routes.json, wrangler.toml   Static entry points & Cloudflare Pages config
├── functions/                                      Cloudflare Pages Functions middleware (_middleware.js)
├── workers/exhibit-rate-gate/                      Durable Object per-IP rate-limiting Worker
├── js/          (core/, features/, content/, pages/<page>/)   ES2024 browser modules (root-path imports only)
├── css/         (core/, features/, pages/<page>/)             Stylesheets (study uses 24 numbered cascade parts)
├── assets/, bible/, models/, vendor/               Media, Bible JSON corpus, Meshopt+WebP GLBs, pinned libs
├── db/migrations/                                  Ordered SQL migrations (001–030 applied; 031 pending)
├── tests/unit/                                     39 fast node:test suites (310 tests via npm run test:unit)
├── tools/                                          Deploy, CSS merge/minify, asset hashing, verify/*, security/*
├── docs/                                           engineering/, audits/, simple-english/, archive/
├── qa-e2e/                                         Standalone Playwright walkthrough harness
└── server.py, start_website.bat                    Local static dev server (127.0.0.1:8000–8009)
```

*Note:* Non-public root docs (`README.md`, `ARCHITECTURE.md`, `SECURITY_ARCHITECTURE.md`, `PERFORMANCE.md`, `UI.md`) and internal folders (`docs/`, `tools/`, `db/`, `tests/`, `workers/`, `functions/` source, etc.) are excluded by `tools/deploy-cloudflare-pages.ps1` and blocked with `404` by `functions/_middleware.js`.

---

## Local Development

Python 3.10+ is the only runtime required to view the site locally (Node 22+ is required for linting, tests, and build scripts):

```bash
python server.py              # binds 127.0.0.1:8000 (fallback 8001–8009); opens browser
python server.py --no-browser # headless start
```

Windows shortcut: double-click `start_website.bat`.

> **Important:** Local pages talk to the **live** Supabase project (Sentry stays disabled locally). For local QA without Google OAuth, inject `localStorage.baQaMockSession` or append `?preview=full` (honored strictly on `localhost`, `127.0.0.1`, and `[::1]`).

---

## Verification & Quality Gates

Run before opening a PR (CI runs `lint`, `test:unit`, `npm test`, and `test:browser` on every push/PR; pushes to `master` deploy to Cloudflare Pages and run live smoke checks):

```bash
npm run lint           # oxlint: complexity <= 44, max-lines <= 800, max-lines-per-function <= 100, no-undef
npm run test:unit      # 39 node:test suites (310 tests: structure, storage keys, import paths, gallery DAG, vendor manifest, edge/UI hardening)
npm test               # 28 regression, header, CSP, quiz-integrity, build --check, and wiring checks
npm run test:browser   # 37 Playwright browser checks (supports --only=verify_x.mjs and --shard=N/M; 3-way sharded in CI)
npm run test:security  # 23 penetration tests (runs weekly in security-checks.yml; also run locally on security changes)
npm run smoke          # 22 live-site verification checks
```

Do **not** add `eslint-disable` / `oxlint-disable` comments to bypass `complexity`. Every site change must update the affected chapters in [`docs/engineering/`](docs/engineering/README.md) and prepend an entry to [`docs/engineering/CHANGELOG.md`](docs/engineering/CHANGELOG.md).

### Rebuilding Generated Sources & Compressed 3D Models

```bash
node tools/build_study_sheets.mjs                   # after editing js/content/sheets-data.js
npm run build:tailwind                              # after editing css/pages/study/study-tailwind-src.css
node tools/verify/build_glossary_enrichment.mjs     # after editing js/content/glossary-enrichment-overrides.json
node tools/build-shelf-data.mjs                     # after editing shelf cover/summary data

# Optional 3D Meshopt + WebP pipeline (sources live in gitignored models/originals/)
npm run compress
npm run compress:beasts
npm run compress:daniel8
npm run compress:visions
npm run compress:daniel11
```

### Production Walkthrough (`qa-e2e/`)

See [`qa-e2e/README.md`](qa-e2e/README.md) for the standalone Playwright walkthrough harness (`node qa-e2e/production-audit.mjs`).
