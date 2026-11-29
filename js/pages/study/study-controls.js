import { AudioCheckpoints, AudioReader } from '/js/pages/study/read-along.js';
import { closeCitePanel, onCitePanelKey, resolveCiteLabel, revealReference, syncCiteClose } from '/js/pages/study/references.js';
import { collapseSittingInsets, enterSittingPhase, lessonMapPack, playStation, refreshRailLabel, S2_STATIONS, S7_STATIONS } from '/js/pages/study/sitting-map.js';
import { activateGuideTarget, finishIntroGuide, hideSittingGuide, layoutEndSpotlight, sittingGuideMode } from '/js/pages/study/sitting-guide.js';
import { toggleTocDrawer } from '/js/pages/study/toc.js';
import { togglePomodoroDrawer } from '/js/pages/study/focus-timer.js';
import { writeScrollPlace } from '/js/pages/study/scroll-place.js';
import { scrollHold } from '/js/pages/study/sheet-book.js';
import { closeArtifactModal, closeInfographic, openInfographic } from '/js/pages/study/instruments.js';
import { openCertificateIfReady } from '/js/pages/study/study-modules.js';

export function wireStudyGlobalEvents(api) {
  if (typeof MutationObserver === 'function') {
    new MutationObserver(() => syncCiteClose())
      .observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('keydown', onCitePanelKey, true);
  document.addEventListener('click', (e) => {
    const cite = e.target.closest && e.target.closest('.cite-ref');
    if (cite) { e.preventDefault(); revealReference(cite.getAttribute('data-cite')); return; }
    const chainCite = e.target.closest && e.target.closest('.chain-cite');
    if (chainCite) { e.preventDefault(); resolveCiteLabel(chainCite.getAttribute('data-cite-src')); return; }
    const citeClose = e.target.closest && e.target.closest('[data-cite-close]');
    if (citeClose) { e.preventDefault(); closeCitePanel(); }
  });
  document.addEventListener('click', (e) => {
    const termBtn = e.target.closest('.term-gloss');
    if (e.target.closest('[data-term-close]')) {
      const pop = e.target.closest('.term-popover');
      if (pop) pop.remove();
      return;
    }
    if (e.target.closest('[data-term-index]')) {
      const id = e.target.closest('[data-term-index]').getAttribute('data-term-index');
      document.querySelectorAll('.term-popover, .strongs-popover').forEach((p) => p.remove());
      if (window.GlossaryIndex) window.GlossaryIndex.openIndex(id);
      return;
    }
    if (termBtn && window.GlossaryIndex) {
      e.stopPropagation();
      window.GlossaryIndex.showPopover(termBtn);
      return;
    }
    if (!e.target.closest('.strongs-popover') && !e.target.closest('.strongs-gloss') && !e.target.closest('.term-popover') && !e.target.closest('.term-gloss')) {
      document.querySelectorAll('.strongs-popover, .term-popover').forEach((p) => p.remove());
    }
  });
  document.addEventListener('bookreader:continue', () => enterSittingPhase('tasks'));
  document.addEventListener('bookreader:held', () => {
    api.showToast('Answer this checkpoint before you turn the page.');
  });
  document.addEventListener('scroll', () => {
    if (sittingGuideMode !== 'end') return;
    const data = sheetsData[api.getSheet()];
    const spotId = (data && data.guide && data.guide.end && data.guide.end.spotlight) || 'next-sheet-btn';
    const target = document.getElementById(spotId);
    if (target && !target.hidden) layoutEndSpotlight(target);
  }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' && (e.metaKey || e.ctrlKey)) {
      if (api.getSheet() < sheetsData.length - 1) api.navigateSheet(1);
    } else if (e.key === 'ArrowLeft' && (e.metaKey || e.ctrlKey)) {
      if (api.getSheet() > 0) api.navigateSheet(-1);
    } else if (e.key === 'Escape') {
      const guide = document.getElementById('sitting-guide');
      if (guide && !guide.hidden) {
        if (sittingGuideMode === 'intro') finishIntroGuide();
        else hideSittingGuide();
        return;
      }
      const drawer = document.getElementById('toc-drawer');
      if (!drawer.classList.contains('-translate-x-full')) toggleTocDrawer();
      const dock = document.getElementById('pomo-dock');
      if (!dock.classList.contains('pointer-events-none')) togglePomodoroDrawer();
      const modal = document.getElementById('artifact-modal');
      if (!modal.classList.contains('pointer-events-none')) closeArtifactModal();
      collapseSittingInsets();
    }
  });
  document.querySelectorAll('.artifact-thumb').forEach((btn) => {
    btn.addEventListener('click', () => {
      const img = document.getElementById('artifact-modal-img');
      if (img && btn.dataset.src) img.src = btn.dataset.src;
      document.querySelectorAll('.artifact-thumb').forEach((b) => b.classList.remove('ring-2', 'ring-amber-400'));
      btn.classList.add('ring-2', 'ring-amber-400');
    });
  });
}

export function wireStudyDialogs() {
  const guidePrimary = document.getElementById('sitting-guide-primary');
  const guideSkip = document.getElementById('sitting-guide-skip');
  if (guidePrimary) {
    guidePrimary.addEventListener('click', () => {
      if (sittingGuideMode === 'end') activateGuideTarget();
      else finishIntroGuide();
    });
  }
  if (guideSkip) guideSkip.addEventListener('click', finishIntroGuide);
  const accessOpen = document.getElementById('access-open-btn');
  const accessPanel = document.getElementById('access-panel');
  const accessClose = document.getElementById('access-close');
  const accessEnable = document.getElementById('access-enable-preview');
  if (accessOpen && accessPanel) accessOpen.addEventListener('click', () => { accessPanel.hidden = false; });
  if (accessClose && accessPanel) accessClose.addEventListener('click', () => { accessPanel.hidden = true; });
  if (accessEnable) {
    accessEnable.addEventListener('click', () => {
      const local = window.BAJourney && typeof window.BAJourney.isLocalDevHost === 'function' && window.BAJourney.isLocalDevHost();
      const admin = window.ScrollAuth && typeof window.ScrollAuth.isAdmin === 'function' && window.ScrollAuth.isAdmin();
      if (!local && !admin) {
        if (window.BAJourney && typeof window.BAJourney.announceLock === 'function') {
          window.BAJourney.announceLock('preview', 0);
        }
        return;
      }
      if (window.BAJourney && typeof window.BAJourney.enablePreview === 'function') window.BAJourney.enablePreview();
      const u = new URL(location.href);
      u.searchParams.set('preview', 'full');
      location.href = u.toString();
    });
  }
  const certBtn = document.getElementById('btn-download-certificate');
  if (certBtn) certBtn.addEventListener('click', openCertificateIfReady);
  const openPlate = document.getElementById('btn-infographic-open');
  const openFull = document.getElementById('btn-infographic-fullscreen');
  const closePlate = document.getElementById('infographic-modal-close');
  const plateModal = document.getElementById('infographic-modal');
  if (openPlate) openPlate.addEventListener('click', openInfographic);
  if (openFull) openFull.addEventListener('click', openInfographic);
  if (closePlate) closePlate.addEventListener('click', closeInfographic);
  if (plateModal) {
    plateModal.addEventListener('click', (ev) => { if (ev.target === plateModal) closeInfographic(); });
  }
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeInfographic(); });
}

export function wireStudyInstruments(api) {
  document.querySelectorAll('.instrument-tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const panel = document.getElementById('panel-' + btn.dataset.instrument);
      if (window.Cinema && panel) window.Cinema.swap(() => api.showInstrument(btn.dataset.instrument), panel);
      else api.showInstrument(btn.dataset.instrument);
    });
  });
  if (window.BAScripture) window.BAScripture.mount(document.getElementById('scripture-root'));
  window.addEventListener('ba-scripture-station', (ev) => {
    const station = ev.detail && ev.detail.station;
    if (!station) return;
    const sheet = api.getSheet();
    if (sheet === 2) {
      const st = S2_STATIONS.find((s) => s.id === station);
      if (st) playStation('s2', st).then(() => refreshRailLabel('s2', S2_STATIONS));
    } else if (sheet === 7) {
      const st = S7_STATIONS.find((s) => s.id === station);
      if (st) playStation('s7', st).then(() => refreshRailLabel('s7', S7_STATIONS));
    }
  });
  document.querySelectorAll('#sitting-path-steps [data-path]').forEach((btn) => {
    btn.addEventListener('click', () => enterSittingPhase(btn.dataset.path));
  });
  const btnFocusMap = document.getElementById('btn-focus-live-map');
  if (btnFocusMap) {
    btnFocusMap.addEventListener('click', () => {
      const sheet = api.getSheet();
      if (window.Insights) window.Insights.track('path_step', sheet, { step: 'map' });
      const pack = lessonMapPack(sheet);
      const y = (pack && pack.year) || 'y605';
      window.location.href = `map.html?year=${encodeURIComponent(y)}&from=lesson&sheet=${sheet}`;
    });
  }
}

function wireStudyMediaAndTelemetry(api) {
  const verifyHost = document.getElementById('sheet-verify');
  if (verifyHost && !verifyHost.dataset.tracked) {
    verifyHost.dataset.tracked = 'true';
    verifyHost.addEventListener('click', (e) => {
      if (e.target.closest('.sheet-verify-open') && window.Insights) {
        window.Insights.track('feature_use', api.getSheet(), { feature: 'verify' });
      }
    });
  }
  const audioPlayer = document.getElementById('lesson-audio-player');
  if (audioPlayer && !audioPlayer.dataset.tracked) {
    audioPlayer.dataset.tracked = 'true';
    audioPlayer.addEventListener('play', () => {
      AudioCheckpoints.played();
      AudioReader.run();
      if (window.Insights) window.Insights.track('feature_use', api.getSheet(), { feature: 'audio' });
    });
    audioPlayer.addEventListener('timeupdate', () => { AudioReader.sync(audioPlayer.currentTime); });
    audioPlayer.addEventListener('ended', () => AudioCheckpoints.hide());
    AudioCheckpoints.wire();
  }
  ['lesson-infographic-download', 'infographic-modal-download'].forEach((id) => {
    const link = document.getElementById(id);
    if (link && !link.dataset.tracked) {
      link.dataset.tracked = 'true';
      link.addEventListener('click', () => {
        if (window.Insights) window.Insights.track('feature_use', api.getSheet(), { feature: 'infographic_download' });
      });
    }
  });
}

export function wireStudyNotesAndMedia(api) {
  let scrollSaveTimer = null;
  window.addEventListener('scroll', () => {
    if (scrollHold) return;
    if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => { writeScrollPlace(api.getSheet(), window.scrollY || 0); }, 120);
  }, { passive: true });
  window.addEventListener('pagehide', () => {
    if (scrollHold) return;
    writeScrollPlace(api.getSheet(), window.scrollY || 0);
  });
  const notes = document.getElementById('sheet-notes');
  if (notes) {
    notes.addEventListener('input', () => {
      const sheet = api.getSheet();
      try { localStorage.setItem('baNote-' + sheet, notes.value); } catch (e) {}
      if (window.StudySync) window.StudySync.recordNote(sheet, notes.value);
    });
  }
  window.addEventListener('ba-study-synced', () => {
    const notesEl = document.getElementById('sheet-notes');
    if (notesEl && document.activeElement !== notesEl) {
      try { notesEl.value = localStorage.getItem('baNote-' + api.getSheet()) || ''; } catch (e) {}
    }
  });
  const btnBm = document.getElementById('btn-bookmark-sheet');
  if (btnBm) btnBm.addEventListener('click', () => {
    try {
      const sheet = api.getSheet();
      const list = JSON.parse(localStorage.getItem('baStudyBookmarks') || '[]');
      if (!list.includes(sheet)) list.push(sheet);
      localStorage.setItem('baStudyBookmarks', JSON.stringify(list));
      if (window.StudySync) window.StudySync.recordBookmarks(list);
      api.showToast('Sheet bookmarked' + (window.StudySync ? ' and synced to your account' : ' on this device'));
    } catch (e) {}
  });
  const btnNotes = document.getElementById('btn-toggle-notes');
  if (btnNotes && notes) btnNotes.addEventListener('click', () => { notes.hidden = !notes.hidden; });
  const gloss = document.getElementById('glossary-panel');
  const btnGloss = document.getElementById('btn-toggle-glossary');
  if (btnGloss && gloss) {
    btnGloss.addEventListener('click', () => {
      gloss.hidden = !gloss.hidden;
      btnGloss.setAttribute('aria-expanded', gloss.hidden ? 'false' : 'true');
      if (!gloss.hidden && window.GlossaryIndex) window.GlossaryIndex.renderIndex(gloss, { kind: 'all', q: '' });
    });
  }
  const btnStudy = document.getElementById('btn-jump-study-path');
  if (btnStudy) btnStudy.addEventListener('click', () => {
    const path = document.getElementById('sheet-study-path');
    if (path && !path.hidden) path.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const btnVerify = document.getElementById('btn-jump-verify');
  if (btnVerify) btnVerify.addEventListener('click', () => {
    const box = document.getElementById('sheet-verify');
    if (box && !box.hidden) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  if (new URLSearchParams(window.location.search).get('project') === '1') {
    document.body.classList.add('projection-mode');
  }
  const openRecord = () => {
    if (window.StudyCompetency && typeof window.StudyCompetency.renderCompetencyRecordModal === 'function') {
      window.StudyCompetency.renderCompetencyRecordModal();
    }
  };
  ['btn-progress-header', 'btn-codex-progress'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', openRecord);
  });
  const btnPrintHeader = document.getElementById('btn-print-header');
  if (btnPrintHeader) btnPrintHeader.addEventListener('click', () => {
    if (window.Insights) window.Insights.track('feature_use', api.getSheet(), { feature: 'print' });
    window.print();
  });
  wireStudyMediaAndTelemetry(api);
}
