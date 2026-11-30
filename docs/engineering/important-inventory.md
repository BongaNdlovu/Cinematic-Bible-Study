# `!important` CSS Inventory

**Last verified:** 30 November 2026 (measured via `node tools/count_important.mjs` and comment-free site-wide scan across all 44 CSS files).

Every `!important` declaration escalates specificity debt and forces downstream overrides to repeat `!important`. This inventory tracks current counts so reduction passes target root causes first.

---

## 1. Study Cascade (`css/pages/study/parts/*.css`) — 276 Declarations

Measured with `node tools/count_important.mjs` (down **−37** from `313` on 29 November 2026 after introducing 14 semantic `--th-*` tokens across all 4 reading themes in `20-themes-and-projection.css`; enforced under ceiling by `tests/unit/ui-architecture.test.mjs`):

| Category | Declarations | Assessment |
|---|---:|---|
| Print (`@media print`) | 61 | Legitimate print-override rules (retain) |
| Reduced motion (`@media (prefers-reduced-motion: reduce)`) | 37 | Legitimate accessibility hard-stop (retain) |
| Theme overrides (`paper-mode`, `white-mode`, `charcoal-mode`, `night-mode`, `html.dark`) | 48 | Reduced from `78` (`−30`) via `--th-*` tokens in `20-themes-and-projection.css`; remaining 48 can be retired in follow-up passes |
| Full-screen diagrams (`.is-full`, `dfx-`) | 6 | Fights in-page layout specificity |
| Root article font-size rules | 2 | `.article-body p` (`01-article.css`) and `.article-body h4` (`10-desk.css`) — drives downstream `font-size !important` cascades |
| Other declarations | 122 | Reduced from `129` (`−7`); breakdown below |

**`Other` breakdown by property:** `font-size` (48), `margin` (27), `line-height` (18), `display` (11), `font-family` (5), `color` (5), `margin-bottom` (2), `transform` (2), `margin-top` (1), `left` (1), `top` (1), `opacity` (1).

**`Other` breakdown by file:** `04-story.css` (45), `07-mindmap.css` (33), `11-lesson-blocks.css` (12), `12-bible-and-player.css` (9), `19-sitting-page.css` (7), `21-timeline.css` (7), `13-audio.css` (3), `14-infographics-and-glossary.css` (3), `10-desk.css` (2), `20-themes-and-projection.css` (1, down from 8).

---

## 2. Site-Wide Total (All 44 Stylesheets, Comment-Free) — 546 Declarations

| Scope | Declarations | Notes |
|---|---:|---|
| `css/pages/study/parts/*.css` (24 files) | 276 | Tracked by `tools/count_important.mjs` (down from 313) |
| `css/pages/study/book-reader.css` | 108 | Book column pagination and print/mobile locks |
| `css/core/site.css` | 41 | Shared layout & utility overrides |
| `css/pages/map/map.css` | 31 | Leaflet overrides & map HUD controls |
| Remaining 17 CSS files | 90 | Distributed across gallery, shelf, dashboard, desk, task-flow, and feature styles |
| **Total** | **546** | Do not add new `!important` rules to resolve selector specificity conflicts |

---

## Reduction Order

1. Continue retiring the remaining 48 theme-override declarations across `15-themes-paper-white.css` and `20-themes-and-projection.css` using the 14 `--th-*` semantic tokens introduced on 30 November 2026.
2. Remove the 2 root `font-size !important` rules (`.article-body p` in `01-article.css`, `.article-body h4` in `10-desk.css`) alongside Playwright visual verification, unlocking removal of the ~48 downstream `font-size !important` rules in `04-story.css` and `07-mindmap.css`.
3. Re-run `node tools/count_important.mjs` after each reduction PR and update this inventory.
