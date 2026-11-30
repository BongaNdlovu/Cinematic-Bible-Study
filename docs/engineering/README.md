# Engineering Handbook — The Shelf of Daniel

This handbook is the authoritative deep-dive engineering reference for **The Shelf of Daniel**: system boundaries, data flows, directory conventions, security invariants, performance engineering, UI architecture, and release operations.

**Last verified against code and live Supabase:** 30 November 2026 (hardened local `master`, post-migrations `019`, `029`, `030`; `031` applied 2026-11-30, `site_notices` drop confirmed live 2026-11-30; 540-day retention change not checked).

> **Quick-start root briefs:** For concise single-file orientation (and AI agent onboarding), start with [`ARCHITECTURE.md`](../../ARCHITECTURE.md), [`SECURITY_ARCHITECTURE.md`](../../SECURITY_ARCHITECTURE.md), [`PERFORMANCE.md`](../../PERFORMANCE.md), and [`UI.md`](../../UI.md). Plain-English versions live in [`docs/simple-english/`](../simple-english/ARCHITECTURE.md).

---

## Reading Order

| # | Chapter | Read it when you need… |
|---|---|---|
| 1 | [Overview](01-overview.md) | Product scope, user roles, runtime topology, and current production state |
| 2 | [How it works](02-how-it-works.md) | End-to-end request lifecycle, auth, sync protocols, and analytics cutoffs |
| 3 | [Project structure](03-project-structure.md) | Exact directory layout, module loading rules, and where new code belongs |
| 4 | [Security](04-security.md) | Threat model, CSP, edge rate limits, Turnstile pass, MFA, RLS, and secrets |
| 5 | [Performance](05-performance.md) | Release pipeline, caching, lazy loading, WebGL memory management, and budgets |
| 6 | [User interface](06-ui.md) | Page anatomy, reading-progress meter, themes, z-index ladder, motion, and a11y |
| 7 | [Develop, test, release](07-develop-test-release.md) | Local server, lint/unit/browser/security suites, CI/CD, backups, and migrations |
| — | [`!important` inventory](important-inventory.md) | Breakdown of the 276 `!important` declarations in `css/pages/study/parts/` (546 comment-free site-wide) |
| — | [Architecture baseline](architecture-baseline.md) | Measured baseline (16 Nov 2026) and current codebase metrics |
| — | [Changelog](CHANGELOG.md) | Chronological record of every site change, rationale, and updated chapters |

### Structure of `docs/`

| Subdirectory | Purpose |
|---|---|
| `docs/engineering/` | Living engineering handbook (chapters `01`–`07`, inventories, `CHANGELOG.md`) — **canonical** |
| `docs/audits/` | Dated verification, friction, and organization audit reports |
| `docs/simple-english/` | Jargon-free plain-English counterparts of the root briefs and latest audit |
| `docs/archive/` | Historical specs, older fix plans, and superseded architecture docs (read-only history; handbook wins on any conflict) |

---

## Domain Terminology

| Term | Meaning | Rules |
|---|---|---|
| **sitting** | One of the 11 course units ("Sitting 0" – "Sitting 10") | Mandate for all new filenames, symbols, comments, and docs (decided 16 Nov 2026). Legacy code also uses *sheet*, *lesson*, *exhibit*, and *volume*. Rename legacy internal code only when modifying that area anyway. **Never rename** frozen external/persistence identifiers: browser storage keys (`tools/storage-keys.mjs`), URL query parameters (`?sheet=`, `?asset=`, `?next=`), database tables/columns (`exhibit_*`), or fields in `js/content/sheets-data.js`. |
| **core**, **features**, **content**, **pages** | The four test-enforced code layers | Enforced by `tests/unit/structure.test.mjs`; see [The layout rule](03-project-structure.md#the-layout-rule). |

---

## Keeping This Handbook Current

Documentation that drifts from code becomes a liability. Every site change updates this handbook **in the same commit/PR**:

1. Prepend an entry to [CHANGELOG.md](CHANGELOG.md) with date, rationale, changed paths, and affected chapters.
2. Update every chapter touched by the change:

| Change Area | Chapters to Update |
|---|---|
| Pages, routes, or user-facing capabilities | `01-overview.md`, `02-how-it-works.md`, `06-ui.md` |
| Added, split, moved, or deleted files/folders | `03-project-structure.md` |
| Auth, access rules, headers, CSP, rate limits, DB/RLS, privacy | `04-security.md` |
| Caching, bundling, asset budgets, 3D memory, telemetry pacing | `05-performance.md` |
| Layout, components, themes, z-index, motion, a11y | `06-ui.md` |
| npm scripts, test suites, CI/CD, deploys, backups, migrations | `07-develop-test-release.md`, `db/migrations/README.md` |

3. Update the **Last verified** date at the top of each checked chapter.
4. State only facts verified against code, tests, tools, or live queries. Mark unverified items explicitly as "Not checked".

---

## Editorial Standard

- Direct, high-signal technical prose: short sentences, concrete invariants, zero filler.
- Structured tables for comparisons, matrices, and inventories.
- Repo-relative file paths in backticks (e.g., `js/core/auth.js`).
- Document *why* non-obvious constraints exist so future engineers and AI agents do not "fix" deliberate safeguards.
