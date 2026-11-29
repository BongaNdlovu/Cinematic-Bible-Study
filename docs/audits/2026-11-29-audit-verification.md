# Audit verification, 29 November 2026

This checks the 46-item audit (P0 to P3) against the code on `master` at `2b03784`.
Every verdict below comes from a file read, a script run, or a browser check made on 29 November 2026.
The verification itself fixed nothing. The fixes came later the same day; see the next section.

## Fix status (later on 29 November 2026)

Six commits on top of `2b03784` fix the 46 items. They are listed in `docs/engineering/CHANGELOG.md` under "Fixes for the 46-item audit". Each item now has a unit test in `tests/unit/audit-fixes-2026-11-29-*.test.mjs` or `tests/unit/sid-report.test.mjs`. Items 30, 33, 35 and 36 have no test named after them, so their diffs were read instead.

| Re-check after the fixes | Before | After |
|---|---|---|
| Shipped quizzes with `correct`, `diagnostics` or `explanation` (script) | 55 of 55 leaked the answer | 0 of 55 |
| 029 rows matching the pre-fix notes, explanations and options | not applicable | 55 of 55 |
| Corrupted `url(%23…)` after the CSS merge (7 files) | 7 | 0 |
| Item 12, hidden study link `display` | `flex` | `none` |
| Item 29, font size 0 after reload | read back as `1` | `0` |
| Item 31, recap text | literal `&bull;` | `•` |
| Item 40, zoom ratio after a sideways swipe | 0.882 | 1.000 |
| Item 44, dashed link `pathLength` | `1` | none |
| Item 9, full-screen stage offset | 2955.5 px | 0.00 px |
| Item 14, notes button after a deep link | off | on. The note cards were not seen: the hidden pane pauses drawing. |
| `npm run test:unit` | 282 of 283 (the 029 test read notes the source no longer has) | 283 of 283 after that test was corrected |

Items still not reproduced in a browser: 6, 17, 23, 32. They need a real gesture, touch or bfcache navigation.

## Verdicts

| Verdict | Meaning | Items |
|---|---|---|
| Confirmed | The code does what the audit says. Some were also reproduced by a script or in the browser. | 1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 16, 18, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 33, 34, 36, 37, 39, 40, 41, 42, 43, 45 |
| Code path confirmed, runtime effect not reproduced | The faulty code is there. The visible effect needs a real gesture, a visible browser pane, a live API or the GPU. | 6, 9, 15, 17, 19, 23, 32 |
| Partly confirmed | Some sub-claims confirmed, the rest not checked. | 35, 38, 44, 46 |
| Not confirmed | No claim was found to be false. | none |

How it was checked:

| Method | Items |
|---|---|
| Node script over the shipped files (scratchpad scripts `p0.mjs`, `css.mjs`) | 1, 4, 18 |
| Browser, local server `server.py` on port 8000, QA mock session, `?preview=full` | 9, 12, 14, 29, 31, 40, 44d |
| Code read with `file:line` | all others |

## P0

**1. Answer keys leak through `diagnostics.indexOf("")`. Reproduced.**
- The script loaded all 11 files `js/content/sheets/sheet-0.js` to `sheet-10.js` and compared each quiz's blank diagnostic slot with the key seeded in `db/migrations/010-quiz-integrity.sql`.
  - Output: `total: 55, blankMatches010Key: 55, withExplanation: 55, misconceptionSlots: 165, mismatches: []`.
- `tools/verify/verify_quiz_integrity.mjs:25` asserts exactly one blank: `quiz.diagnostics.filter((d) => d === "").length, 1`.
- The negative regex in the same file is `/'correct_idx',s*v_key.correct_idxs*[,)]/`.
  - Tested on the string `'correct_idx', v_key.correct_idx,` it returns `false`. With `\s*` it returns `true`, so the check cannot fail.
- `tools/audit/scrub_quiz_keys.mjs:158-160` emits `'correct_idx', v_key.correct_idx,` unconditionally. The emitted function has no `exhibit_quiz_passes` insert and no `exhibit_take_slot` call (grep found neither in the file).
- The quiz limit is 60 per minute: `db/migrations/022-rate-limits-gaps.sql:104` `exhibit_take_slot('quiz', 60, interval '1 minute')`.

## P1

**2. SID report `< 5` suppression bypass. Confirmed.**
- `js/pages/dashboard/sid-report.js:43` `share()` hides `0 < p < MIN`.
  - The Understanding table at `:375-377` computes `pctRight` from `r.correct / r.answers` and renders `fill(pctRight, ok)`.
  - `fill()` at `:295-297` gates only on `ok = reportable(r.answers)` and writes `Math.max(2, ...)`, so a 0 % row draws a 2 % bar.
- Raw counts instead of distinct people:
  - `bySitting[s].answers += 1` per first answer (`:112`).
  - `timed += 1` per `sitting_complete` event (`:139`).
  - `ratings()` counts `n += 1` per survey (`:180`).
  - `invites` counts events (`:266`).
- `firstAnswers()` keys on actor + sitting + question (`:88`), so one reader answering 5 questions in a sitting gives `answers = 5`.

**3. Progress sync: cross-account leak, merge loss, settle after account switch. Confirmed.**
- `js/features/progress-sync.js:112-118`: `clearLocalLearnerProgress()` resets sheets and unlocks only. It does not touch `seenIntro`, `station` or `cohort`.
- `:134-135` passes `plainObject(...)` (an empty object when absent). `js/core/journey.js:253` and `:255` merge `Object.assign({}, cur.station, patch.station)` whenever the patch value is truthy.
- `:572-580`: `writeMergedLocal()` writes `completedSheets`, `cohort`, `sheet` and `pathSheet` only. It drops `unlocked`, `seenIntro` and `station`.
- `:188-195`: `mergeJourneyFromCloud()` saves sheets, cohort, sheet, path and unlocked. It does not save `seenIntro` or `station`.
- `:454`: `mergeConflict()` is `Object.assign({}, remoteJourney, localJourney, ...)`, so the local `sheet` and `pathSheet` win with no `Math.max`.
- `:644-669`: `settleSave()` has no `accountMoved(uid)` check before `writeMergedLocal()` and `queueFailure()`.
- `js/features/study-sync.js:403-412`: the error branch calls `storeOutbox()` and `scheduleRetry()` without calling `moved()`.

**4. `011-pending-migrations.sql` wrong key, stale notes, no rate limit. Confirmed.**
- Script: the only key that differs from 010 is `4/0: 011=1 010=0`.
- The notes for `(3, 4)` and `(10, 1)` differ in text:
  - 011, lines 164 and 196.
  - 010, lines 88 and 120.
- The 011 upsert is `on conflict (sitting, q_idx) do update` (line 200).
- 011 defines `verify_quiz_answer` (line 108) with no `exhibit_take_slot`. grep found that call only in 022 and 023.
- `tools/verify/verify_pending_migrations.mjs:41` still tells the reader to run 011.

**5. Human-pass bypass and edge telemetry bucket. Confirmed.**
- `db/migrations/026-human-pass.sql:68` returns early for `event = 'rate_limited' and anon_id = 'edge-rate-limit'`.
- `functions/_middleware.js:5` and `:45-52` post that row with the publishable key only.
- `db/migrations/023-audit-fixes-2026-11.sql:16-20` limits guest rows to 60 per minute per `anon_id`, so every edge report shares one bucket.
- `/csp-report` uses the same `reportEdge()` (`_middleware.js:139`).

**6. BookReader full screen hides body-mounted layers. Code path confirmed, not reproduced.**
- `js/pages/study/book-reader.js:1259-1261` calls `s.root.requestFullscreen()`.
- These layers mount on `document.body`:
  - `js/pages/study/task-flow.js:103`
  - `js/pages/study/term-overlay.js:123`
  - `js/pages/study/story.js:638`
- grep found no `fullscreenElement` handling in other study scripts.
- Not reproduced: it needs a user gesture and a visible pane, and the pane was hidden.

**7. End guide fires early, Sheet 2 target is hidden. Confirmed.**
- `js/pages/study/sitting-guide.js:115` checks `sheetQuizComplete()` only, with no `canAdvancePath()` and no `StudyTaskFlow.isOpen()`.
- `js/content/sheets-data.js:1827` sets `spotlight: "access-open-btn"` inside sitting 2 (sitting 2 starts at line 1128, sitting 3 at 1832).
- `study.html:119` declares it `hidden`. A tracked-file grep finds no code that unhides it.
- `activateGuideTarget()` skips hidden targets (`sitting-guide.js:131`).

**8. Capstone modal under the Sitting 3 guide, double submit, wrong toast. Confirmed.**
- `js/pages/study/study-app.js:792-796`: `offerCapstone()` runs, then `loadSheet(currentSheetIndex + 1)` runs unconditionally.
- The capstone is `z-50` (`js/pages/study/workbench.js:210`). `.sitting-guide` is `z-index: 80` (`css/pages/study/parts/19-sitting-page.css:631`).
- The submit handler (`workbench.js:270-286`) never disables the button before its 1200 ms timer.
- `loadSheet()` returns at `study-app.js:564` before `currentSheetIndex = index` (`:570`) when the sheet is not cached. The toast at `:797` then names `currentSheetIndex`.

**9. MindMap full-screen `fit()` double centring. Mechanism reproduced, audit sizes not checked.**
- `js/pages/study/mindmap-render.js:459-460` reads `host.clientWidth/clientHeight`.
- `css/pages/study/parts/07-mindmap.css:751-763` makes `.mm-viewport` a centred 16:11 frame with `overflow: clip`.
- In the browser (pane hidden, 1920×1080 emulated):
  - host was 960×6571 and the viewport frame 960×660;
  - the stage got `translate(0px, 2955.5px)` and sat 2955.5 px below the frame's centre.
- The audit's figures (+174.55 px and others) were not measured.

**10. Fullscreen focus trap fights `#sheet-verify`. Confirmed.**
- `js/pages/study/diagrams/fullscreen.js:87` calls `trapFocus(event)` for every key not handled by the Escape branch.
- The cite panel marks only Escape as handled (`js/pages/study/references.js:315-318`).
- The keydown listener is on `document` in capture phase (`fullscreen.js:150`).

**11. TermOverlay under full-screen diagrams and the story reader. Confirmed.**
- `css/pages/study/parts/23-term-page.css:4` is `z-index: 90`. Full screen is 180 (`07-mindmap.css:727`, `08-diagram-shell-and-print.css:211`) and the reader is 220 (`04-story.css:424`).
- The story card click only skips `.chain-cite` (`story.js:689`), so a `.term-gloss` click opens the reader.
- `study-app.js:466` then opens the overlay, which is appended to `body` (`term-overlay.js:123`).
- The reader's key handler returns when `document.body.lastElementChild !== reader` (`story.js:565`).

**12. Gallery Study Desk link never hides. Reproduced.**
- `gallery.html:374` has an inline `display:flex`.
- Browser: with `hidden = true` the computed `display` was `flex` and the box was 236×42.
- `js/pages/gallery/dossier.js:9-11` returns before updating `href`.

**13. `sittingForAsset` disagrees with `LEGACY_ID_MAP`. Confirmed.**
- Compared `js/core/journey.js:48-60` with `js/pages/study/study-app.js:843-849`. These 8 keys differ:

  | Key | `sittingForAsset` | `LEGACY_ID_MAP` |
  |---|---|---|
  | `assembled` | 0 | 2 |
  | `lion` | 1 | 7 |
  | `chest` | 2 | 5 |
  | `thighs` | 2 | 8 |
  | `legs` | 2 | 7 |
  | `feet` | 2 | 7 |
  | `stone` | 2 | 10 |
  | `bear` | 6 | 7 |

- Extra: `horn` is in `LEGACY_ID_MAP` (7) but in no `SITTING_ASSETS` row, so `sittingForAsset('horn')` is −1.

**14. Deep-linked single artifacts start with notes hidden. Reproduced.**
- `js/pages/gallery/gallery.js:2079` sets `masterNodesVisible = false`.
- Only the assembled tween turns it back on (`:540-541`).
- `artifact-registry.js` has `camPos` on 26 entries, so a single artifact returns at `:520` or `:527`.
- Browser, `gallery.html?preview=full&asset=head`, 6 s after the overlay hid: the nodes button had `active` false and title "Show annotation nodes", with 0 of 6 note cards visible.

**15. Stale single model, use after dispose. Code path confirmed, not reproduced.**
- `gallery.js:1256-1259` clears `singleModelContainer` only inside the success callback.
- `cloneExhibit()` returns `model.clone()` (`model-loader.js:65-73`), and three.js `clone()` shares geometry and materials.
- `gltfRecentlyShown` keeps 3 keys (`model-cache.js:18`).
- `evictGltfs()` disposes geometry and textures of any evictable key (`:49-58`).
- The GPU effect was not reproduced.

**16. Map playback races. Confirmed.**
- `js/pages/map/map.js:505-518`: after the last epoch's wait the loop exits and `stopPlayback()` runs without re-checking `run !== playRun`.
- `playRoute()` `live()` (`:267`) checks only run, year and dossier open. `routeRun` changes only in `closeDossier()` (`:259`) and `playRoute()` (`:266`).

**17. Home shelf keys, lock label, touch leak. Code path confirmed, touch not reproduced.**
- `js/pages/index/shelf.js:163` `body` is `#shelf-stage`, which contains `.topbar`, `.sh-tabs` and `.sh-hero` (`index.html:64`, `:86`, `:101`).
- `:441` pulls a book on Enter or Space when `focusInside` and `focused() >= 0`.
- `can(i)` is false for signed-in readers whose sitting is locked (`:81-87`). `:249` then labels the button "Sign in to unlock" and `:350-352` sends them to `account.html`.
- `setPointerCapture` runs only when `selected >= 0` (`:2040-2044`). `pointerup` and `pointercancel` are bound on the canvas only, with no `lostpointercapture`.

## P2

**18. CSS merge corrupts SVG `url(%23…)`. Reproduced.**
- Running `absoluteUrls()` from `tools/merge-release-css.mjs` over the 7 files gave one corrupted reference each:

  | File | Corrupted reference |
  |---|---|
  | `css/core/site.css` | `url(/css/core/%23n)` |
  | `css/pages/gallery/gallery.css` | `url(/css/pages/gallery/%23n)` |
  | `css/pages/index/shelf.css` | `url(/css/pages/index/%23n)` |
  | `css/pages/map/map.css` | `url(/css/pages/map/%23n)` |
  | `css/pages/study/book-reader.css` | `url(/css/pages/study/%23f)` |
  | `css/pages/study/parts/07-mindmap.css` | `url(/css/pages/study/parts/%23n)` |
  | `css/pages/study/parts/08-diagram-shell-and-print.css` | `url(/css/pages/study/parts/%23n)` |

- The deploy calls it at `tools/deploy-cloudflare-pages.ps1:49`.

**19. Deploy, rollback, smoke, pen-test gaps. Code path confirmed, API behaviour not checked.**
- `deploy-cloudflare-pages.ps1:64-70`: no `$LASTEXITCODE` check after `npx wrangler pages deploy`. Whether `npm run deploy:pages` then exits 0 was not run.
- `tools/rollback-deploy.mjs:29` fetches `/deployments` with no query, then always takes `production[1]` (`:41`). Cloudflare paging was not checked.
- `tools/smoke.mjs:4` and `:21`: no `apikey` on the health URL, and `< 500` passes.
- `tools/security/run_penetration_audit.mjs:810`: PT-22 fails only on 200 or 201. The desk RPCs are `returns void` (`db/migrations/012-desk.sql:166`, `:297`, `:334`).

**20. Consent withdrawal on legal pages. Confirmed.**
- `privacy.html` and `terms.html` load `js/core/consent.js` and not `analytics.js`.
- `consent.js` has no `baInsights` keys. It only dispatches the event (`:39`).
- `analytics.js` clears storage only from the consent listener (`:704`). `clearAnalyticsStorage` has no boot call.

**21. `ensureOwnCode()` and HumanPass race. Confirmed.**
- `js/features/analytics.js:662-668` ignores `res.error`, so a failed read upserts a new `ref_code`. It then calls `applyReferral(user, row)` with a null row.
- `js/core/human-pass.js:108` returns the shared `pending` promise whatever ids the second caller needs.

**22. MFA secret, challenge guard, factor errors. Confirmed.**
- `js/pages/account/mfa.js:106` `refresh()` hides the root on sign-out but never clears `#account-mfa-secret`. It is cleared only at `:81` and `:190`.
- `beginChallenge()` (`:62-76`) has no `still(gen)` check.
- `:123-127` treats a `listFactors()` error as "no factors" and calls `showOffer()`.

**23. OAuth back navigation leaves the button busy. Code path confirmed, not reproduced.**
- `js/pages/account/account.js:646-650`: `setBusy(true, "Opening sign-in…")`, and the success path returns without resetting it.
- grep finds no `pageshow` handler in `js/pages/account/`.

**24. Dashboard sign-out and filter. Confirmed.**
- `js/pages/dashboard/dashboard.js:281-286`: the `!isMod()` branch hides `#insights-app` but does not abort `loadAbort` or bump `loadGen`.
- `#sid-report` sits outside `#insights-app` (`insights.html:38` and `:71`).
- `#insights-hide-mine` calls `render()` directly (`dashboard.js:466-468`).

**25. Reviews status hidden with its card. Confirmed.**
- `reviews.html:72` and `:92`: `#witness-status` is inside `#witness-new-card`.
- `js/features/reviews.js:526-542` hides `newCard`, then writes the error to `witness-status`.
- The queue edit at `:309` calls `updateReview(...)` with no `statusElId`, so it also writes to `witness-status`.

**26. Desk reply drafts leak across threads. Confirmed.**
- `js/features/desk.js:455-469`: `openThread()` and `closeThread()` never reset `replyForm`.
- `submitReply()` calls `replyForm.reset()` (`:760`) whether or not `threadId === id`.

**27. Onboarding Enter handler. Confirmed.**
- `js/features/onboard.js:323` is a capture listener (`:374`). It calls `choose(q.choices[cursor].v)` on Enter whatever the target is (`:348-350`).
- Mouse picks do not move `cursor` (`:299-308`), and choice 0 is "Personal study" (`:25`).

**28. Capstone dossier from Progress. Confirmed.**
- `js/pages/study/competency.js:550` calls `showDossierModal(details)` with no callback.
- The modal's only controls are print and proceed. Proceed falls back to `window.navigateSheet(1)` (`workbench.js:365-368`).

**29. Smallest font does not persist. Reproduced.**
- `study-app.js:178` is `parseInt(savedFont, 10) || 1`.
- Browser: stored `"0"` with manual set, reloaded, and the stored value read back as `"1"`.

**30. Sticky hash across sheet switches. Confirmed.**
- `js/pages/study/sheet-book.js:27` reads `location.hash` on every `placeReader()`.
- `js/pages/study/scroll-place.js:30-32` keeps `location.hash` when it rewrites the URL.

**31. Literal `&bull;` in the recap. Reproduced.**
- `study-app.js:642` uses `textContent`.
- Browser, sheet 2: `#recap-body` read "Daniel 2:1-49 &bull; Babylon…".

**32. `.strongs-gloss` on touch and keyboard. Code path confirmed, touch not reproduced.**
- The span is `tabindex="0"` with a click listener only (`js/pages/study/strongs.js:33-58`).
- `CLICK_SKIP_SEL` (`book-reader.js:28`) does not list `.strongs-gloss`, so `setPointerCapture` runs (`:1144`).
- Space turns the page unless the target is a button, link or summary (`:1096-1097`).

**33. Audio orb. Confirmed.**
- `js/pages/study/audio-orb.js:321-324`: the 300 ms timer sets `host.hidden = true` even after a re-enable.
- `:81` resumes only on `'suspended'`.
- The rAF loop (`:147-150`) and the 500 ms watchdog (`:256-263`) do not check `host.hidden`.
- The canvas has `aria-hidden="true"` (`:24`) and `tabIndex = 0` (`:357`).

**34. `importProgress()`. Confirmed.**
- `competency.js:532` calls `importProgress(file)` with no `.catch`, and `:342` rejects.
- Imported telemetry, workbench, certificate name and placement are written as-is (`:322-326`).
- `baJourney` is replaced except for the sheet union (`:303-312`).
- `evaluation.score` goes into `innerHTML` (`workbench.js:314`).

**35. Unhandled rejection from `showSheet()`. Partly confirmed.**
- `js/pages/study/instruments.js:55` has `.then()` with no `.catch()`.
- `scripture.js:421` returns `loadPassages()`, which rejects on fetch failure, when the panel is off-screen and an IntersectionObserver is set up.
- When the panel is on screen, `ensureLoaded()` catches the error (`:438`). So the rejection is not on every `loadSheet()`.

**36. Certificate close and reopen race; review modal Escape. Confirmed.**
- `js/pages/study/certificate.js:472-487`: after `issueNumber()` it checks only `node.panel.hidden`, then downloads with the captured `name`.
- The only document Escape handler is for the panel (`:725-726`). The review modal closes on button or backdrop only (`:611-617`).

**37. `daniel_teach_mode` read is unguarded. Confirmed.**
- `js/pages/study/study-guide.js:32` calls `localStorage.getItem(...)` with no try.
- It is called from `loadSheet()` at `study-app.js:611`.

**38. MindMap and story. Partly confirmed.**
- Confirmed: under-centre `yB` is card B's top edge, `b.y - offsetHeight / 2` (`mindmap-render.js:391`), while `yA` is card A's bottom (`:390`).
- Confirmed: the full-screen button handler `onFull` (`mindmap.js:367`, bound `:439`) does not stop propagation, and the host `onClick` closes an open scene (`:164`).
- Not checked: whether a Play tour stops.
- Confirmed: a bridge left open on a sheet switch keeps its `document` listeners. `onBridgeKey` (`story.js:264-272`) can still swallow Escape. Removal happens only in `closeBridge()`.
- Not checked: whether parallel pills stack on the same `(from, to)` pair.

**39. Study navigation and content. Confirmed.**
- `sitting-map.js:319` starts Sheet 7 at `years1260`, while `:255`, `:263` and `:278` default to `leopard`.
- "Show on map" (`:152-157`) ignores `data-node-id`.
- `syncEpochLine()` (`horizon.js:198-213`) sets `disabled` but never touches `aria-disabled` or `title`.
- `data-term="watcher"` is at `sheets-data.js:2631`. `GlossaryIndex.byId('watcher')` returned `null` out of 86 entries.

**40. Gallery medium bugs. Confirmed; wheel reproduced.**
- `gallery.js:1279` sets 0.72, then `applyStudyModeToMeshes` sets 1.45 in the default `gold` mode (`study-looks.js:5`, `:52`).
- Wheel: `steps = max(1, …)` (`gallery.js:298`). In the browser a `deltaX 120, deltaY 0` wheel event moved the camera from 23.304 to 20.546, a ratio of 0.882.
- `new THREE.WebGLRenderer(...)` at `:121` has no try.
- The altar toggle (`:1657-1660`) ignores the active asset. `setupAssembledColossus` always calls `buildAssembledHierarchy()` (`:1365-1366`), which runs `fitOrbitLimits(assembledContainer)` (`:1351`).

**41. Map and shelf medium bugs. Confirmed.**
- `showMap()` (`map.js:188-196`) never clears `globeAsk`.
- `#cmap-compare` only changes the Leaflet layer (`map-render.js:309-317`). No CSS hides it in globe view.
- `refreshAccess` (`shelf.js:2530-2533`) only rebuilds chrome and spine tint. It does not refresh an open dossier.
- `fillDossier()` uses the 240 ms `sh-swap` branch when `Cinema.reduced` is true (`:261-262`), with no cancel.
- `requestFullscreen()` and `exitFullscreen()` are in a sync try (`:409-412`), and `js/core/errors.js:106` listens for `unhandledrejection`. The banner itself was not checked.

## P3

**42. Sync and telemetry. Confirmed.**
- `progress-sync.js:762-768` `flushNow()` calls `pushFresh()` at once.
- `study-sync.js:560-565` sets `lastPushAt = 0` and pushes.
- The database gate is 6 seconds (`db/migrations/005-rate-limits.sql:139`, `009-study-sync.sql:58`). The sign-out budget is 6000 ms (`js/core/auth.js:323`).
- `ops.js:84` and `analytics.js:224` use `readQueue().slice(batch.length)` with caps of 20 and 200. `writeQueue()` writes `"[]"` even after withdrawal (`analytics.js:106-109`).

**43. Edge middleware and SQL hygiene. Confirmed.**
- `_middleware.js:75` calls `res.json()` with no `res.ok` check, and a missing `data.ok` returns deny.
- `:123` slices to 2048 before `JSON.parse` (`:125`).
- `exhibit_reviews_force_pending()` has no `set search_path` (`db/migrations/001-reviews.sql:142-145`).
- `002-progress.sql:217` alters `exhibit_study_data`, which `009-study-sync.sql:7` creates.

**44. Study UI minor bugs. Partly confirmed.**

| Sub-claim | Verdict | Evidence |
|---|---|---|
| a. Status pill | Confirmed | `workbench-sittings.js:183-189` updates the pill only when both tasks are done. |
| b. Quiz `.catch()` | Confirmed | `quiz.js:367-368` clears `quizPending` with no stale guard; `.then()` has one at `:271`. |
| c. `it.cols` | Not checked | |
| d. book-open | Confirmed | The 450 ms `typeReady` timer (`book-open.js:109`) is not cleared by `finish()` (`:146-160`). |
| e. Dashed links render solid | Confirmed in browser | `pathLength="1"` with a computed `stroke-dasharray` of `6px, 6px`. |
| f. Story `transitionend` | Not checked | |
| g. Epoch plate | Confirmed for Epoch 3 | `horizon.js:74` `replace('A.D. 31 — ')` on "Spring A.D. 31 — …" leaves "Spring The Crucifixion…". Epochs 6–7 not checked. |
| h. Shelf date | Confirmed | `js/content/shelf-data.js:66` "c. 539 B.C."; `sheet-6.js` scripture "c. 538 B.C." |
| i. card-min | Not checked | |

**45. Gallery and shelf minor bugs. Confirmed.**
- `gallery.js:661` seeds `cardH: 80`, so `:806` never measures.
- `shelf.js:285` appends `&preview=full`.

**46. Dashboard, desk, account, audio, legal, tooling. Partly confirmed.**

| Sub-claim | Verdict | Evidence |
|---|---|---|
| Timestamp compare | Confirmed for `dashboard-data.js:44-48` | Node: `'2026-11-01T00:00:00+00:00' >= '2026-11-01T00:00:00.000Z'` is `false`, and `'2026-11-02T00:00:00+00:00' < '2026-11-02T00:00:00.000Z'` is `true`. The `sid-report.js` part was not checked. |
| Desk buttons | Confirmed | `actionButton()` renders disabled while in flight (`desk.js:210`). The failure path of `applyState()` unlocks without a repaint. |
| `saveTerms()` | Confirmed | It never calls `finishReturn()` (`account.js:614-623`). |
| `saveCertName()` | Confirmed | It does not repaint (`:664-676`). |
| ui-sound | Confirmed | `prime()` (`ui-sound.js:34-46`) plays at volume 0.4 with no mute check. |
| Embedded terms | Confirmed | `account.html:95` mentions a password, `:110` mentions Turnstile; `terms.html` has 0 matches for "password". |
| Deploy `/XD` | Confirmed | The list (`deploy-cloudflare-pages.ps1:14`) has no `videos`, and `videos/` is untracked in the working tree. |
| PT-14 | Confirmed | It spawns `py` (`run_penetration_audit.mjs:555`). |

## Not covered

| Item | What was not checked |
|---|---|
| 6, 17, 23, 32 | Not reproduced in the browser. They need a real user gesture, touch input or bfcache navigation, and the pane was hidden during the session. |
| 9 | The measured offsets came from a hidden, emulated pane. The audit's px figures were not measured. |
| 19 | No live Cloudflare or Supabase calls were made. |
| 44, 46 | The sub-claims marked "Not checked" above were not checked. |
