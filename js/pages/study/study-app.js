import { pausePomodoro, resetPomodoro, resizeWeatherCanvas, setPomodoroDuration, setWeatherPreset, startPomodoro, startWeatherAnimation, stopWeatherAnimation, tickPomodoro, togglePomodoroDrawer, updateAutoWeather, updateTimerDisplay, weatherRunning, weatherShouldRun } from '/js/pages/study/focus-timer.js';
import { AudioCheckpoints, AudioReader, renderLessonMedia } from '/js/pages/study/read-along.js';
import { adjustFontSize, applyFontSize, applyTheme, currentThemeIdx, cycleTheme, fontAuto, fontSizes, setCurrentFontIdx, setCurrentThemeIdx, setFontAuto, themes } from '/js/pages/study/reading-settings.js';
import { renderSheetVerify } from '/js/pages/study/references.js';
import { celebrationFor, placeCheckpointPlates, renderQuiz, resetQuizQuestion, revealUnfinished, showSittingCelebration, sittingLabel, verifiedQuiz } from '/js/pages/study/quiz.js';
import { buildHorizonCards, currentEpochIndex, setEpochInfo, syncHorizonLocks } from '/js/pages/study/horizon.js';
import { applySittingMap, expandSittingMap, renderSheetMapPanel, resetSittingPath, restoreSheetStage, selectEmpire, setSittingYearOverride } from '/js/pages/study/sitting-map.js';
import { hideSittingGuide, layoutEndSpotlight, maybeShowEndGuide, setEndCardShownForSheet, showIntroGuide, sittingGuideMode, syncAdvanceButtons } from '/js/pages/study/sitting-guide.js';
import { renderChristologyPlaque, renderLessonConnectBar, shareSitting } from '/js/pages/study/lesson-connect.js';
import { renderToc, toggleTocDrawer } from '/js/pages/study/toc.js';
import { wireStrongsTooltips } from '/js/pages/study/strongs.js';
import { renderFacilitatorStrip, renderStudyGuide } from '/js/pages/study/study-guide.js';
import { rememberSheetUrl } from '/js/pages/study/scroll-place.js';
import { bookOpened, mountSheetBook, placeReader, plainText } from '/js/pages/study/sheet-book.js';
import { closeArtifactModal, closeInfographic, openArtifactModal, openInfographic, renderSheetInstruments } from '/js/pages/study/instruments.js';
import { journeyState, spineEmpireForSheet, updateSpine } from '/js/pages/study/spine.js';
import { setReadMeterTime } from '/js/pages/study/read-meter.js';
import { loadStudyModule, openCertificateIfReady, studyModuleFailed, syncCertificateCta } from '/js/pages/study/study-modules.js';
import { releaseSheetFigures, renderSheetDiagrams } from '/js/pages/study/sheet-diagrams.js';
import { wireStudyDialogs, wireStudyGlobalEvents, wireStudyInstruments, wireStudyNotesAndMedia } from '/js/pages/study/study-controls.js';

    // Sequential sittings: access is owned by BAJourney.canAccessSheet.

    /* Timeout-aware fetch for this page's own assets (cues, concordance).
       Uses SiteNet when present; degrades to a plain fetch that still cannot
       hang forever. */
    export function netRequest(url, opts) {
      if (window.SiteNet && typeof window.SiteNet.request === 'function') {
        return window.SiteNet.request(url, opts);
      }
      const ctrl = ('AbortController' in window) ? new AbortController() : null;
      const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 10000) : 0;
      return fetch(url, { signal: ctrl ? ctrl.signal : undefined })['finally'](function () {
        if (timer) clearTimeout(timer);
      });
    }

    // Every sitting needs a sign-in (15 November 2026). A guest is sent to the
    // Account page and returns here afterwards. The page stays hidden until the
    // session is known, so a guest does not see the lesson flash first.
    (function gateStudyForMembers() {
      const J = window.BAJourney;
      if (!J || typeof J.requireMember !== 'function') return;
      const root = document.documentElement;
      try { root.style.visibility = 'hidden'; } catch (e) {}
      const reveal = function () { try { root.style.visibility = ''; } catch (e) {} };
      let gate;
      try {
        gate = J.requireMember('study.html' + (location.search || '') + (location.hash || ''));
      } catch (e) {
        reveal();
        return;
      }
      Promise.resolve(gate).then(function (allowed) {
        if (allowed) reveal();
      }, reveal);
    })();

    // A guest only sees this copy for an instant before the sign-in redirect.
    export function memberLockText(fallback) {
      const guest = !(window.ScrollAuth && typeof window.ScrollAuth.getUser === 'function' && window.ScrollAuth.getUser());
      return guest ? 'Members only — sign in to continue' : fallback;
    }

    export const sheetToTimelineMap = {
      0: 0,
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 1,
      6: 1,
      7: 4,
      8: 6,
      9: 2,
      10: 7
    };

    export const timelineToSheetMap = {
      0: 0,
      1: 5,
      2: 9,
      3: 9,
      4: 7,
      5: 7,
      6: 8,
      7: 10
    };


    export function sheetBelongsToEpoch(sheetIdx, epochIdx) {
      if (sheetToTimelineMap[sheetIdx] === epochIdx) return true;
      return timelineToSheetMap[epochIdx] === sheetIdx;
    }

    export function epochAccessible(epochIdx) {
      const target = timelineToSheetMap[epochIdx];
      if (typeof target !== 'number') return true;
      return canAccessSheet(target);
    }

    export function showInstrument(id) {
      document.querySelectorAll('.instrument-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.instrument === id));
      document.querySelectorAll('.instrument-panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + id));
      if (id === 'map') {
        expandSittingMap(false);
        renderSheetMapPanel(currentSheetIndex);
      }
      if (id === 'scripture') {
        const box = document.querySelector('#scripture-root .scripture-scroll');
        const focus = document.getElementById('scripture-focus');
        if (box && focus) {
          box.scrollTop = Math.max(0, focus.offsetTop - box.offsetTop - 16);
        }
        if (window.StudyCompetency) {
          const pass = (sheetsData[currentSheetIndex] && sheetsData[currentSheetIndex].scripture) || `Sheet ${currentSheetIndex}`;
          window.StudyCompetency.recordScriptureLookup(pass);
        }
      }
    }

    export function openLessonScripture() {
      showInstrument('scripture');
      const panel = document.getElementById('panel-scripture');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    export const STUDY_EPOCH_TO_YEAR = (window.MAP_CHRONICLE && window.MAP_CHRONICLE.studyEpochIds) ||
      ['y605', 'y539', 'y457', 'y31', 'y538', 'y1798', 'y1844', 'y12'];
    if (window.BAJourney) window.BAJourney.load();


    export function pulseMapYear(yearId, opts) {
      setSittingYearOverride(yearId);
      if (window.BAJourney) window.BAJourney.save({ year: yearId });
    }

    export const sittingVisited = { study: true, tasks: false };

    window.StudyAudioReader = {
      texts: () => AudioReader.texts(),
      checkpoints: () => AudioCheckpoints.stops.map((stop) => stop.at)
    };


    // Atmospheric Focus State — a continuous quiet → storm → sunshine continuum

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tickPomodoro();
    });

    export let currentSheetIndex = 0;
    export let completedSheets = new Set();
    // Auto mode: the reading size follows the screen until the learner picks
    // one with A-/A+. Legacy saves that match the old default are treated as
    // auto; deliberate non-default choices keep working untouched.

    try {
      if (window.BAJourney) {
        completedSheets = new Set((window.BAJourney.load().completedSheets || []).map(Number));
      } else {
        const savedCompleted = localStorage.getItem('daniel_historicist_mastery');
        if (savedCompleted) completedSheets = new Set(JSON.parse(savedCompleted));
      }
      const savedSheet = localStorage.getItem('daniel_historicist_sheet');
      if (savedSheet !== null) currentSheetIndex = parseInt(savedSheet, 10) || 0;
      const savedFont = localStorage.getItem('daniel_font_size_idx_v4');
      const manualFont = localStorage.getItem('daniel_font_manual_v1') === '1';
      const parsedFont = savedFont !== null ? parseInt(savedFont, 10) : NaN;
      const validFont = !Number.isNaN(parsedFont);
      const legacyChosen = validFont && parsedFont !== 1;
      if (manualFont || legacyChosen) {
        setFontAuto(false);
        if (validFont) setCurrentFontIdx(Math.max(0, Math.min(fontSizes.length - 1, parsedFont)));
        if (legacyChosen && !manualFont) localStorage.setItem('daniel_font_manual_v1', '1');
      }
      const savedThemeName = localStorage.getItem('daniel_theme_name_v1');
      if (themes.indexOf(savedThemeName) > 0) {
        setCurrentThemeIdx(themes.indexOf(savedThemeName));
      } else {
        setCurrentThemeIdx(0);
      }
    } catch (e) {}

    export let toastTimer = 0;
    export function showToast(msg) {
      const toast = document.getElementById('toast');
      toast.innerText = msg;
      toast.classList.remove('opacity-0', 'pointer-events-none');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastTimer = 0;
        toast.classList.add('opacity-0', 'pointer-events-none');
      }, 2500);
    }

    export let fontResizeTimer = null;
    window.addEventListener('resize', () => {
      if (!fontAuto) return;
      clearTimeout(fontResizeTimer);
      fontResizeTimer = setTimeout(applyFontSize, 180);
    });

    export function canAccessSheet(index) {
      if (window.BAJourney && typeof window.BAJourney.previewAllContent === 'function' && window.BAJourney.previewAllContent()) return true;
      if (window.BAJourney && typeof window.BAJourney.canAccessSheet === 'function') {
        return window.BAJourney.canAccessSheet(index);
      }
      return Number(index) === 0;
    }

    export function denyLockedSitting(index) {
      if (window.BAJourney && typeof window.BAJourney.announceLock === 'function') {
        const target = (index == null || Number.isNaN(Number(index)))
          ? (window.BAJourney.maxOpenSheet() + 1)
          : Number(index);
        window.BAJourney.announceLock('sheet', target);
        return;
      }
      const open = window.BAJourney && typeof window.BAJourney.maxOpenSheet === 'function'
        ? window.BAJourney.maxOpenSheet()
        : 0;
      const label = window.BAJourney ? window.BAJourney.sheetLabel(open) : 'the open sitting';
      showToast('Finish ' + label + ' to open the next sitting.');
    }



    window.onPlacementConfirmed = function() {
      const seen = window.BAJourney && window.BAJourney.hasSeenIntro(currentSheetIndex);
      if (!seen) {
        showIntroGuide(currentSheetIndex);
      }
    };

    export function playSheetEnter() {
      const main = document.querySelector('.sitting-main');
      if (!main) return;
      main.classList.remove('sheet-enter');
      void main.offsetWidth;
      main.classList.add('sheet-enter');
    }

    export const SCROLL_KEY = 'scroll_section';

    export let sheetLoadTicket = 0;

    /* Slim indeterminate bar shown while a sitting's chunk loads, so a switch
       never reads as "nothing happened". Cleared before the article paints. */
    export let sheetLoadingBar = null;
    export function showSheetLoading(on) {
      if (on) {
        if (!sheetLoadingBar && document.body) {
          sheetLoadingBar = document.createElement('div');
          sheetLoadingBar.id = 'sheet-loading-bar';
          sheetLoadingBar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:3px;z-index:80;pointer-events:none;overflow:hidden;background:rgba(212,175,55,0.12);';
          const inner = document.createElement('div');
          inner.style.cssText = 'height:100%;width:38%;border-radius:999px;background:linear-gradient(90deg,rgba(212,175,55,0),rgba(212,175,55,0.9),rgba(212,175,55,0));animation:sheet-loading-slide 1.1s linear infinite;';
          sheetLoadingBar.appendChild(inner);
          document.body.appendChild(sheetLoadingBar);
        }
        if (sheetLoadingBar) sheetLoadingBar.hidden = false;
      } else if (sheetLoadingBar) {
        sheetLoadingBar.hidden = true;
      }
    }

    export function sheetDataReady(index) {
      const row = sheetsData[index];
      if (!row || typeof row.content !== 'string') return false;
      const store = window.StudySheets;
      if (store && typeof store.isReady === 'function') return store.isReady(index);
      return true;
    }

    export function sheetHasKind(data, kind) {
      const specs = (data && data.diagrams) || {};
      return Object.keys(specs).some((id) => specs[id] && specs[id].kind === kind);
    }

    export function sheetNeeds(index) {
      if (!sheetDataReady(index)) return window.StudySheets.ensure(index);
      if (!window.MindMap && !studyModuleFailed('mindmap') && sheetHasKind(sheetsData[index], 'mindmap')) {
        return loadStudyModule('mindmap').catch(() => {});
      }
      return null;
    }

    export function renderSheetWorkbench(index) {
      const wbContainer = document.getElementById('workbench-container');
      if (wbContainer && window.StudyWorkbench) {
        window.StudyWorkbench.renderWorkbench(index, wbContainer, () => {
          updateNextGate();
          document.dispatchEvent(new CustomEvent('quiz:changed', { detail: { workbench: true } }));
          maybeShowEndGuide();
        });
      }
    }

    export function loadSheet(index, opts) {
      if (index < 0 || index >= sheetsData.length) return;
      if (!canAccessSheet(index)) {
        denyLockedSitting(index);
        return;
      }
      const ticket = ++sheetLoadTicket;
      const needs = sheetNeeds(index);
      if (needs) {
        showSheetLoading(true);
        const slowTimer = setTimeout(() => {
          if (ticket === sheetLoadTicket) showToast('Still opening this sitting\u2026');
        }, 4000);
        needs.then(() => {
          clearTimeout(slowTimer);
          if (ticket === sheetLoadTicket) loadSheet(index, opts);
        }, () => {
          clearTimeout(slowTimer);
          if (ticket === sheetLoadTicket) {
            showSheetLoading(false);
            showToast('This sitting could not load. Check your connection and try again.');
          }
        });
        return;
      }
      showSheetLoading(false);
      const flow = window.StudyTaskFlow;
      if (flow && typeof flow.closeNow === 'function') flow.closeNow();
      rememberSheetUrl(index, !!(opts && opts.restorePlace));
      currentSheetIndex = index;
      setEndCardShownForSheet(-1);
      hideSittingGuide();
      try {
        localStorage.setItem('daniel_historicist_sheet', index);
      } catch (e) {}
      if (window.Insights) {
        window.Insights.resetActive();
        if (typeof window.Insights.readingTimer === 'function') {
          window.Insights.readingTimer(index);
        }
        window.Insights.track('sitting_start', index, { revisit: completedSheets.has(index) });
        window.Insights.maybePulse(index);
      }

      const data = sheetsData[index];
      const fromEpoch = opts && opts.fromEpoch;

      setPomodoroDuration(data.allocatedMinutes || 5);

      const epochIndex = sheetToTimelineMap[index] !== undefined ? sheetToTimelineMap[index] : 0;
      if (!fromEpoch) setEpochInfo(epochIndex, { fromSheet: true });

      setReadMeterTime(data.readTime);

      document.getElementById('sheet-epoch-tag').innerHTML = data.epoch;
      document.getElementById('sheet-read-time').innerText = data.readTime;
      document.getElementById('sheet-scripture-ref').innerHTML = data.scripture;
      document.getElementById('sheet-title').innerText = data.title;
      document.getElementById('sheet-subtitle').innerText = data.subtitle;

      const articleEl = document.getElementById('sheet-article');
      articleEl.setAttribute('data-sheet-index', String(index));
      if (window.BookReader) window.BookReader.unmount();
      releaseSheetFigures(articleEl);
      articleEl.innerHTML = data.content;
      renderChristologyPlaque(articleEl, data.christology);
      renderLessonMedia(data);
      renderSheetDiagrams(data);
      renderLessonConnectBar(index);
      renderStudyGuide(data.studyGuide);
      renderFacilitatorStrip(data.facilitator);
      renderSheetVerify(index);
      if (window.GlossaryIndex) {
        window.GlossaryIndex.linkArticle(document.getElementById('sheet-article'));
      }
      document.querySelectorAll('#sheet-article img, #epoch-plate-img, #context-img').forEach((img) => {
        img.loading = 'lazy';
        if (!img.alt) img.alt = data.title || 'Study illustration';
      });

      const scriptureRef = document.getElementById('sheet-scripture-ref');
      const scriptureText = (scriptureRef && scriptureRef.textContent.trim()) || plainText(data.scripture);

      // Start sheet competency telemetry timer and record sheet passage
      if (window.StudyCompetency) {
        window.StudyCompetency.startSheetTimer(index);
        window.StudyCompetency.recordScriptureLookup(scriptureText || `Sheet ${index}`);
      }

      renderSheetWorkbench(index);

      wireStrongsTooltips();

      const recapTitle = document.getElementById('recap-title');
      const recapBody = document.getElementById('recap-body');
      if (recapTitle) recapTitle.textContent = data.title;
      if (recapBody) recapBody.textContent = (scriptureText || '') + ' — ' + (data.subtitle || '');
      const yearId = STUDY_EPOCH_TO_YEAR[currentEpochIndex] || STUDY_EPOCH_TO_YEAR[epochIndex] || 'y605';
      const notes = document.getElementById('sheet-notes');
      if (notes) {
        try { notes.value = localStorage.getItem('baNote-' + index) || ''; } catch (e) { notes.value = ''; }
      }
      if (window.BAJourney) window.BAJourney.save({ sheet: index, year: yearId });
      renderSheetInstruments(index);
      updateSpine(index, yearId, spineEmpireForSheet(index, journeyState().unlocked));
      restoreSheetStage(index);
      applySittingMap(index, { animate: false, focusId: null });
      resetSittingPath();
      syncHorizonLocks();
      playSheetEnter();

      renderQuiz(data.quizzes);
      placeCheckpointPlates(data.quizzes);
      syncAdvanceButtons(index);

      mountSheetBook(index, data, !!(opts && opts.restorePlace));
      placeReader(index, !!(opts && opts.restorePlace));
      const skipIntro = (opts && opts.skipIntro);
      const seen = window.BAJourney && window.BAJourney.hasSeenIntro(index);
      let hasChosenTrack = false;
      try { hasChosenTrack = !!localStorage.getItem('daniel_placement_track_v1'); } catch (e) { hasChosenTrack = true; }
      const openIntro = function () {
        if (!skipIntro && !seen && hasChosenTrack && index === currentSheetIndex) showIntroGuide(index);
      };
      bookOpened().then(function () {
        return window.Onboard && typeof window.Onboard.gate === 'function' ? window.Onboard.gate() : null;
      }).then(openIntro);
      if (window.StudySheets && typeof window.StudySheets.prefetchAround === 'function') window.StudySheets.prefetchAround(index);
    }

    export function sheetQuizComplete() {
      if (!sheetDataReady(currentSheetIndex)) return false;
      const quizzes = (sheetsData[currentSheetIndex] && sheetsData[currentSheetIndex].quizzes) || [];
      if (!quizzes.length) return true;
      return quizzes.every((q, i) => verifiedQuiz[i] === true);
    }

    export function canAdvancePath() {
      if (window.BAJourney && typeof window.BAJourney.isAdmin === "function" && window.BAJourney.isAdmin()) {
        return true;
      }
      if (window.StudyWorkbench && !window.StudyWorkbench.isSheetComplete(currentSheetIndex)) {
        return false;
      }
      if (completedSheets.has(currentSheetIndex)) return true;
      return sheetQuizComplete();
    }

    export function updateNextGate() {
      const btn = document.getElementById('next-sheet-btn');
      const wbOk = !window.StudyWorkbench || window.StudyWorkbench.isSheetComplete(currentSheetIndex);
      const qOk = sheetQuizComplete();
      const ok = canAdvancePath();
      const hint = !wbOk ? 'Complete the active proof workbench above to continue' : (!qOk ? 'Answer the checkpoints in the lesson and the final questions to continue' : '');
      if (btn) {
        btn.disabled = !ok;
        btn.hidden = false;
        btn.title = hint;
      }
      const nextStep = document.querySelector('#sitting-path-steps [data-path="next"]');
      if (nextStep) nextStep.disabled = !ok;
    }

    export function openTaskFlow() {
      const flow = window.StudyTaskFlow;
      return !!(flow && typeof flow.open === 'function' && flow.open());
    }

    export function navigateSheet(delta) {
      if (delta > 0 && !canAdvancePath()) {
        if (openTaskFlow()) return;
        showToast('Answer the checkpoints in the lesson and the final questions to continue.');
        revealUnfinished();
        return;
      }
      loadSheet(currentSheetIndex + delta);
    }

    /* =========================================================================
       6. ACTIVE RECALL REVISION & QUIZ CONTROLLER
       Answers are graded server-side by QuizGate (verify_quiz_answer RPC);
       the client bundle carries no answer key.
       ========================================================================= */


    window.StudyTasks = {
      snapshot: function () {
        const data = sheetsData[currentSheetIndex] || {};
        const quizzes = Array.isArray(data.quizzes) ? data.quizzes : [];
        const wbNode = document.getElementById('workbench-container');
        const hasWorkbench = !!(window.StudyWorkbench && wbNode && wbNode.childElementCount);
        const last = currentSheetIndex >= sheetsData.length - 1;
        return {
          sheet: currentSheetIndex,
          label: sittingLabel(currentSheetIndex),
          nextLabel: last ? '' : sittingLabel(currentSheetIndex + 1),
          last: last,
          ready: sheetDataReady(currentSheetIndex),
          questions: quizzes.map((q, i) => {
            const card = document.getElementById('q-card-' + i);
            return { index: i, done: verifiedQuiz[i] === true, card: card, inLesson: !!(card && card.closest('.checkpoint-plate')) };
          }),
          workbench: hasWorkbench ? { node: wbNode, done: window.StudyWorkbench.isSheetComplete(currentSheetIndex) } : null,
          canAdvance: canAdvancePath()
        };
      },
      advance: function () { completeAndAdvance(); }
    };

    export function offerCapstone(finishedSheet) {
      if (finishedSheet !== 2) return false;
      const wb = window.StudyWorkbench;
      if (!wb || typeof wb.renderCapstoneModal !== 'function') return false;
      if (typeof wb.getCapstoneData === 'function' && wb.getCapstoneData()) return false;
      wb.renderCapstoneModal(function () {
        if (currentSheetIndex !== 3) loadSheet(3);
      });
      return true;
    }

    export function completeAndAdvance() {
      if (!canAdvancePath()) {
        if (openTaskFlow()) return;
        showToast('Answer the checkpoints in the lesson and the final questions to continue.');
        revealUnfinished();
        return;
      }
      const firstTime = !completedSheets.has(currentSheetIndex);
      const finishedSheet = currentSheetIndex;
      if (window.BAJourney && typeof window.BAJourney.markSheetComplete === 'function') {
        window.BAJourney.markSheetComplete(currentSheetIndex);
        completedSheets = new Set((window.BAJourney.load().completedSheets || []).map(Number));
      } else {
        completedSheets.add(currentSheetIndex);
        try {
          localStorage.setItem('daniel_historicist_mastery', JSON.stringify(Array.from(completedSheets)));
        } catch (e) {}
      }
      if (window.Insights) {
        window.Insights.track('sitting_complete', currentSheetIndex, { seconds: window.Insights.activeSeconds() });
        window.Insights.notePulse(currentSheetIndex);
        if (currentSheetIndex === sheetsData.length - 1) {
          window.Insights.track('course_complete', currentSheetIndex);
          window.Insights.maybePulse();
        }
      }
      if (firstTime) showSittingCelebration(finishedSheet);
      const capstoneOpened = firstTime ? offerCapstone(finishedSheet) : false;

      if (finishedSheet < sheetsData.length - 1) {
        const nextSheet = finishedSheet + 1;
        if (!capstoneOpened) {
          loadSheet(nextSheet);
          if (!celebrationFor(finishedSheet)) {
            showToast('Unit mastered! Advancing to ' + (window.BAJourney ? window.BAJourney.sheetLabel(nextSheet) : ('sheet ' + (nextSheet + 1))) + '.');
          }
        }
      } else {
        if (!celebrationFor(finishedSheet)) {
          showToast("Congratulations! You have mastered the entire Historicist Shelf of Daniel!");
        }
        syncCertificateCta();
        openCertificateIfReady();
      }
    }

    wireStudyGlobalEvents({ getSheet: () => currentSheetIndex, navigateSheet, showToast });

    export const LEGACY_ID_MAP = {
      assembled: 0, lion: 1,
      head: 2, chest: 2, thighs: 2, legs: 2, feet: 2, stone: 2,
      dura: 3, stump: 4, ox_king: 4, bear: 6,
      leopard: 7, beast: 7, horn: 7, years1260: 7, ancient: 7, son: 7,
      ram: 8, goat: 8, goat_broken: 8, goat_horn: 8,
      decree: 9, kings: 10, michael: 10, sealed: 10
    };

    export function clampStartSheet(index) {
      if (window.BAJourney && typeof window.BAJourney.previewAllContent === 'function' && window.BAJourney.previewAllContent()) return index;
      if (window.BAJourney && typeof window.BAJourney.clampToAccessible === 'function') {
        return window.BAJourney.clampToAccessible(index);
      }
      return canAccessSheet(index) ? index : 0;
    }

    export function resolveStartSheet() {
      try {
        const params = new URLSearchParams(location.search);
        let raw = params.get('id') || params.get('section') || params.get('sheet') || params.get('s');
        if (raw == null || raw === '') {
          try {
            const refSitting = localStorage.getItem('baReferredSitting');
            if (refSitting != null && refSitting !== '') {
              raw = refSitting;
              localStorage.removeItem('baReferredSitting');
            }
          } catch (e) {}
        }
        if (raw != null && raw !== '') {
          if (Object.prototype.hasOwnProperty.call(LEGACY_ID_MAP, raw)) {
            const wanted = LEGACY_ID_MAP[raw];
            const clamped = clampStartSheet(wanted);
            if (clamped !== wanted) denyLockedSitting(wanted);
            return clamped;
          }
          const asNum = parseInt(raw, 10);
          if (!Number.isNaN(asNum) && asNum >= 0 && asNum < sheetsData.length) {
            const clamped = clampStartSheet(asNum);
            if (clamped !== asNum) denyLockedSitting(asNum);
            return clamped;
          }
        }
        const journey = journeyState();
        if (typeof journey.sheet === 'number' && journey.sheet >= 0 && journey.sheet < sheetsData.length) {
          return clampStartSheet(journey.sheet);
        }
      } catch (e) {}
      return currentSheetIndex;
    }

    window.addEventListener('DOMContentLoaded', () => {
      const api = { getSheet: () => currentSheetIndex, showInstrument, showToast };
      wireStudyDialogs();
      syncCertificateCta();
      applyFontSize();
      applyTheme(currentThemeIdx, true);
      updateAutoWeather();
      setWeatherPreset('auto', true);
      updateTimerDisplay();
      window.addEventListener('resize', () => {
        if (weatherRunning) resizeWeatherCanvas();
        if (sittingGuideMode === 'end') {
          const data = sheetsData[currentSheetIndex];
          const spotId = (data && data.guide && data.guide.end && data.guide.end.spotlight) || 'next-sheet-btn';
          const target = document.getElementById(spotId);
          if (target && !target.hidden) layoutEndSpotlight(target);
        }
      });
      wireStudyInstruments(api);
      selectEmpire('babylon');
      buildHorizonCards();

      let bootSheet = null;
      const bootStudy = () => {
        if (bootSheet !== null) return;
        bootSheet = resolveStartSheet();
        loadSheet(bootSheet, { restorePlace: true });
      };
      const authWaits = !!(window.ScrollAuth && typeof window.ScrollAuth.ready === 'function') &&
        !(typeof window.ScrollAuth.getUser === 'function' && window.ScrollAuth.getUser());
      if (authWaits) window.ScrollAuth.ready().then(bootStudy, bootStudy);
      else bootStudy();
      wireStudyNotesAndMedia(api);
      const btnToggleTeach = document.getElementById('btn-toggle-teach');
      if (btnToggleTeach) {
        let teachFallback = false;
        btnToggleTeach.addEventListener('click', () => {
          let current = teachFallback;
          try { current = localStorage.getItem('daniel_teach_mode') === '1'; } catch (e) {}
          const next = !current;
          teachFallback = next;
          try { localStorage.setItem('daniel_teach_mode', next ? '1' : '0'); } catch (e) {}
          showToast(current ? 'Facilitator notes hidden' : 'Facilitator notes enabled');
          const curData = sheetsData[currentSheetIndex];
          if (curData) renderFacilitatorStrip(curData.facilitator);
        });
      }
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopWeatherAnimation();
        else if (weatherShouldRun()) startWeatherAnimation();
      });
      if (window.StudyCompetency) {
        const openPlacement = function () { window.StudyCompetency.initPlacementModal(); };
        const afterAuth = window.ScrollAuth && typeof window.ScrollAuth.ready === "function"
          ? window.ScrollAuth.ready()
          : Promise.resolve();
        Promise.all([afterAuth, bookOpened()]).then(function () {
          return window.Onboard && typeof window.Onboard.gate === "function" ? window.Onboard.gate() : null;
        }).then(openPlacement);
      }
      function refreshAdminAccess() {
        renderToc();
        syncHorizonLocks();
        updateNextGate();
        if (bootSheet === null) return;
        if (bootSheet >= 0 && currentSheetIndex !== bootSheet) return;
        bootSheet = -1;
        const wanted = resolveStartSheet();
        if (wanted !== currentSheetIndex && canAccessSheet(wanted)) loadSheet(wanted);
      }
      if (window.ScrollAuth && typeof window.ScrollAuth.ready === "function") {
        window.ScrollAuth.ready().then(refreshAdminAccess);
      }
      if (window.ScrollAuth && typeof window.ScrollAuth.onChange === "function") {
        window.ScrollAuth.onChange(refreshAdminAccess);
      }
      window.addEventListener('ba-progress-synced', () => {
        if (window.BAJourney && typeof window.BAJourney.load === 'function') {
          completedSheets = new Set((window.BAJourney.load().completedSheets || []).map(Number));
        }
        renderSheetWorkbench(currentSheetIndex);
        renderToc();
        syncHorizonLocks();
        updateNextGate();
        syncCertificateCta();
        document.dispatchEvent(new CustomEvent('quiz:changed', { detail: { synced: true } }));
      });
    });

    Object.assign(window, {
      applyTheme,
      cycleTheme,
      adjustFontSize,
      toggleTocDrawer,
      togglePomodoroDrawer,
      setWeatherPreset,
      startPomodoro,
      pausePomodoro,
      resetPomodoro,
      setPomodoroDuration,
      openArtifactModal,
      closeArtifactModal,
      openLessonScripture,
      navigateSheet,
      completeAndAdvance,
      showSittingCelebration,
      shareSitting,
      resetQuizQuestion,
      openInfographic,
      closeInfographic,
      showToast
    });
