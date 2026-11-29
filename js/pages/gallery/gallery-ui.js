import * as THREE from 'three';
import { ASSET_REGISTRY, artifactOrder } from '/js/pages/gallery/artifact-registry.js';
import { ICONS } from '/js/pages/gallery/hall-art.js';
import { stopArtifactTour, startArtifactTour } from '/js/pages/gallery/tour.js';
import { setStudyMode } from '/js/pages/gallery/study-looks.js';
import { closeAllPanels, openScriptureModal, openAboutModal, setNavActive, filterArtifacts } from '/js/pages/gallery/panels.js';
import { explodeAmount, setExplode } from '/js/pages/gallery/explode.js';
import { syncDossierStudyLink, syncDossierMapLink, syncDossierNarrative } from '/js/pages/gallery/dossier.js';

export function syncAssetChrome(key, data, reducedMotion) {
  document.querySelectorAll('.era-cell').forEach((el) => el.classList.toggle('active', el.dataset.asset === key));
  document.querySelectorAll('.artifact-card-item').forEach((el) => el.classList.toggle('active', el.dataset.asset === key));
  const activeCard = document.querySelector('.artifact-card-item.active');
  if (activeCard && typeof activeCard.scrollIntoView === 'function') {
    activeCard.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
  }
  const eyebrow = document.getElementById('hero-eyebrow');
  const title = document.getElementById('hero-main-title');
  const pill = document.getElementById('hero-scripture-pill');
  if (eyebrow) eyebrow.textContent = data.eyebrow;
  if (title) title.textContent = data.title;
  if (pill) pill.textContent = data.pill;
  syncDossierNarrative(data);
  [document.querySelector('.hero-title-group'), document.querySelector('.narrative-dossier')].forEach((node) => {
    if (!node || reducedMotion) return;
    node.classList.remove('cx-enter'); void node.offsetWidth; node.classList.add('cx-enter');
  });
  syncDossierStudyLink(key);
  syncDossierMapLink(key);
  const idxEl = document.getElementById('exhibit-index');
  if (idxEl) idxEl.textContent = `${Math.max(0, artifactOrder.indexOf(key)) + 1} / ${artifactOrder.length}`;
  const related = data.related || ['chest', 'thighs', 'legs', 'stone'];
  document.querySelectorAll('#related-avatars-row .related-avatar').forEach((btn, i) => {
    const rel = related[i];
    if (!rel || !ASSET_REGISTRY[rel]) return;
    btn.dataset.rel = rel; btn.title = ASSET_REGISTRY[rel].title;
    const img = btn.querySelector('img');
    if (img) { img.src = ASSET_REGISTRY[rel].thumb; img.alt = ASSET_REGISTRY[rel].title; }
  });
  document.querySelectorAll('#related-dots .dot').forEach((dot, i) => dot.classList.toggle('active', i === 0));
  const diagView = document.getElementById('diag-view');
  if (diagView) diagView.textContent = data.title;
}

export function applyJourneyUnlockDom(assetOpen) {
  document.querySelectorAll('.artifact-card-item').forEach((card) => {
    const open = assetOpen(card.dataset.asset);
    card.classList.toggle('is-locked', !open);
    card.classList.remove('has-sermon');
    card.setAttribute('aria-disabled', open ? 'false' : 'true');
    card.tabIndex = 0;
    if (!open && window.BAJourney && typeof window.BAJourney.lockExplain === 'function') {
      const note = window.BAJourney.lockExplain('asset', card.dataset.asset);
      card.title = note.title + ' — ' + note.body;
    } else card.removeAttribute('title');
  });
  document.querySelectorAll('.related-avatar').forEach((el) => {
    const open = assetOpen(el.dataset.rel);
    el.hidden = false; el.disabled = false; el.classList.toggle('is-locked', !open);
  });
  document.querySelectorAll('.era-cell, .timeline-item').forEach((el) => {
    const key = el.dataset.asset;
    if (!key) return;
    const open = assetOpen(key);
    el.classList.toggle('is-locked', !open);
    el.setAttribute('aria-disabled', open ? 'false' : 'true');
    if (!open && window.BAJourney && typeof window.BAJourney.lockExplain === 'function') {
      const note = window.BAJourney.lockExplain('asset', key);
      el.title = note.title + ' — ' + note.body;
    } else if (open) el.removeAttribute('title');
  });
}

function wireArtifactLists(deps) {
  const { AudioBus, selectAsset, assetOpen, museumToast, openArtifactKeys, getActiveAssetKey, applyJourneyUnlocks } = deps;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.addEventListener('click', () => setStudyMode(b.dataset.mode));
  });
  document.querySelectorAll('.artifact-card-item').forEach((item) => {
    item.addEventListener('mouseenter', () => {
      if (!item.classList.contains('is-locked')) AudioBus.play('tick');
    });
    item.addEventListener('click', () => {
      if (item.classList.contains('is-locked')) {
        if (window.BAJourney && typeof window.BAJourney.announceLock === 'function') {
          window.BAJourney.announceLock('asset', item.dataset.asset);
        } else {
          museumToast('Finish the open sitting to view this artifact.');
        }
        return;
      }
      selectAsset(item.dataset.asset);
    });
  });
  applyJourneyUnlocks();
  window.addEventListener('storage', (ev) => { if (ev.key === 'baJourney') applyJourneyUnlocks(); });
  if (window.ScrollAuth && typeof window.ScrollAuth.onChange === 'function') window.ScrollAuth.onChange(applyJourneyUnlocks);
  if (window.ScrollAuth && typeof window.ScrollAuth.ready === 'function') window.ScrollAuth.ready().then(applyJourneyUnlocks);

  document.querySelectorAll('.related-avatar').forEach((item) => {
    item.addEventListener('click', () => {
      if (!assetOpen(item.dataset.rel)) {
        if (window.BAJourney && typeof window.BAJourney.announceLock === 'function') {
          window.BAJourney.announceLock('asset', item.dataset.rel);
        } else {
          museumToast('Finish the open sitting to view this artifact.');
        }
        return;
      }
      selectAsset(item.dataset.rel);
    });
  });
  const stepArtifact = (dir) => {
    const open = openArtifactKeys();
    if (!open.length) return;
    let idx = open.indexOf(getActiveAssetKey());
    if (idx < 0) idx = 0;
    selectAsset(open[(idx + dir + open.length) % open.length]);
  };
  document.getElementById('btn-prev-artifact')?.addEventListener('click', () => stepArtifact(-1));
  document.getElementById('btn-next-artifact')?.addEventListener('click', () => stepArtifact(1));
}

function wireLabAndCameraControls(deps) {
  const { AudioBus, museumToast, cam, pauseAutoOrbit, getLiveArtifact, getActiveAssetKey } = deps;
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => { cam.nudgeZoom(1); AudioBus.play('click'); });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => { cam.nudgeZoom(-1); AudioBus.play('click'); });
  document.getElementById('btn-zoom-fit')?.addEventListener('click', () => {
    pauseAutoOrbit();
    const live = getLiveArtifact();
    if (live) cam.applyKeepAngleCamera(live, false);
    AudioBus.play('click');
    museumToast('Fit artifact from this angle');
  });
  const btn360 = document.getElementById('btn-museum-360');
  const btnSpin = document.getElementById('btn-spin');
  const syncSpinUI = (on) => {
    if (btn360) btn360.classList.toggle('active', on);
    if (btnSpin) { btnSpin.classList.toggle('active', on); btnSpin.textContent = on ? 'Auto Orbit: ON' : 'Auto Orbit: OFF'; }
  };
  if (btn360) {
    btn360.addEventListener('click', () => {
      const on = deps.toggleAutoSpin();
      syncSpinUI(on);
      AudioBus.play('click');
      museumToast(on ? '360° Auto Orbit: ON' : '360° Auto Orbit: OFF');
    });
  }
  if (btnSpin) {
    btnSpin.addEventListener('click', () => { syncSpinUI(deps.toggleAutoSpin()); });
  }
  if (deps.reducedMotion) {
    deps.setAutoSpin(false);
    syncSpinUI(false);
  }
  const sheetBodyEl = document.getElementById('museum-nodes-sheet-body');
  if (sheetBodyEl) {
    sheetBodyEl.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-node]');
      if (b) deps.handleNodeClick(b.dataset.node);
    });
  }
  const labDrawer = document.getElementById('study-lab-drawer');
  document.getElementById('btn-open-lab')?.addEventListener('click', () => labDrawer?.classList.toggle('open'));
  document.getElementById('btn-close-lab')?.addEventListener('click', () => labDrawer?.classList.remove('open'));
  document.getElementById('explode-slider')?.addEventListener('input', (e) => setExplode(Number(e.target.value)));
  document.getElementById('btn-explode-toggle')?.addEventListener('click', () => setExplode(explodeAmount > 0.05 ? 0 : 80));
  const btnPedestal = document.getElementById('btn-pedestal-toggle');
  if (btnPedestal) {
    btnPedestal.addEventListener('click', () => {
      const on = deps.togglePedestal();
      btnPedestal.classList.toggle('active', on);
      btnPedestal.textContent = on ? 'Old Pedestal: ON' : 'Old Pedestal: OFF';
    });
  }
  document.getElementById('brightness-slider')?.addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    deps.setBrightness(pct / 100);
    const label = document.getElementById('brightness-val');
    if (label) label.textContent = `${pct}%`;
  });
  const btnDust = document.getElementById('btn-dust');
  if (btnDust) {
    const initialDust = deps.getDustEnabled();
    btnDust.classList.toggle('active', initialDust);
    btnDust.textContent = initialDust ? 'Golden Dust: ON' : 'Golden Dust: OFF';
    btnDust.addEventListener('click', () => {
      const on = deps.toggleDust();
      btnDust.classList.toggle('active', on);
      btnDust.textContent = on ? 'Golden Dust: ON' : 'Golden Dust: OFF';
    });
  }
  const btnTorch = document.getElementById('btn-torch');
  if (btnTorch) {
    btnTorch.addEventListener('click', () => {
      const on = deps.toggleTorches();
      btnTorch.classList.toggle('active', on);
      btnTorch.textContent = on ? 'Palace Torches: ON' : 'Palace Torches: OFF';
    });
  }
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.cam;
      deps.setAutoSpin(false);
      syncSpinUI(false);
      deps.setUserHasAimed(true);
      const key = getActiveAssetKey();
      const cur = ASSET_REGISTRY[key] || ASSET_REGISTRY.assembled;
      const fy = cur.lookAt ? cur.lookAt[1] : 1.2;
      const fz = key === 'assembled' ? 9.2 : 5.2;
      if (preset === 'front') cam.tweenCamera(new THREE.Vector3(0, fy + 0.3, fz), new THREE.Vector3(0, fy, 0));
      else if (preset === 'threeq') cam.tweenCamera(new THREE.Vector3(fz * 0.7, fy + 0.4, fz * 0.7), new THREE.Vector3(0, fy, 0));
      else if (preset === 'profile') cam.tweenCamera(new THREE.Vector3(fz, fy + 0.2, 0), new THREE.Vector3(0, fy, 0));
      else if (preset === 'back') cam.tweenCamera(new THREE.Vector3(0, fy + 0.3, -fz), new THREE.Vector3(0, fy, 0));
      else if (preset === 'colossus') cam.tweenCamera(new THREE.Vector3(0, 2.3, 8.8), new THREE.Vector3(0, 1.8, 0));
      else if (preset === 'altar') cam.tweenCamera(new THREE.Vector3(0, 0.5, 4.6), new THREE.Vector3(0, -0.2, 0));
      else if (cur.camPos && cur.lookAt) cam.tweenCamera(new THREE.Vector3(...cur.camPos), new THREE.Vector3(...cur.lookAt));
    });
  });
}

function wireThemeAndMute(deps) {
  const { AudioBus, museumToast, scene, hallUniforms, hemiLight } = deps;
  const btnTheme = document.getElementById('btn-theme-toggle');
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      const cool = document.documentElement.classList.toggle('theme-cool');
      scene.background.set(cool ? 0x05070c : 0x050301);
      scene.fog.color.set(cool ? 0x05070c : 0x050301);
      hallUniforms.cool.value = cool ? 1 : 0;
      hemiLight.color.set(cool ? 0xc9e0ff : 0xffe8c2);
      btnTheme.innerHTML = cool ? ICONS.moon : ICONS.sun;
      btnTheme.classList.toggle('active', cool);
      museumToast(cool ? 'Cool gallery tone' : 'Warm palace tone');
    });
  }
  document.getElementById('btn-scripture-modal')?.addEventListener('click', () => {
    AudioBus.play('panel'); openScriptureModal();
  });
  const btnMute = document.getElementById('btn-mute');
  if (btnMute) {
    btnMute.classList.toggle('active', AudioBus.muted);
    btnMute.innerHTML = AudioBus.muted ? ICONS.muted : ICONS.sound;
    btnMute.title = AudioBus.muted ? 'Unmute gallery sound' : 'Mute gallery sound';
    btnMute.setAttribute('aria-label', AudioBus.muted ? 'Unmute sound' : 'Mute sound');
    btnMute.addEventListener('click', () => {
      AudioBus.unlock();
      AudioBus.muted = !AudioBus.muted;
      if (window.UiSound) window.UiSound.enabled = !AudioBus.muted;
      btnMute.classList.toggle('active', AudioBus.muted);
      btnMute.innerHTML = AudioBus.muted ? ICONS.muted : ICONS.sound;
      btnMute.title = AudioBus.muted ? 'Unmute gallery sound' : 'Mute gallery sound';
      if (!AudioBus.muted) AudioBus.play('click');
    });
  }
}

function wireHeaderNavAndSearch(deps) {
  const { AudioBus, selectAsset, museumToast, hideLoadingOverlay } = deps;
  document.getElementById('btn-brand-home')?.addEventListener('click', () => {
    closeAllPanels(); setNavActive('artifacts'); selectAsset('assembled');
  });
  document.getElementById('btn-back-collection')?.addEventListener('click', () => {
    closeAllPanels(); setNavActive('artifacts'); selectAsset('assembled'); museumToast('Collection · Complete Colossus');
  });
  const toggleRail = () => {
    const open = !document.body.classList.contains('rail-open');
    document.body.classList.remove('narrative-open', 'modal-open');
    document.body.classList.toggle('rail-open', open);
  };
  document.getElementById('btn-menu')?.addEventListener('click', toggleRail);
  document.getElementById('btn-menu-fab')?.addEventListener('click', toggleRail);
  document.getElementById('btn-toggle-narrative')?.addEventListener('click', () => {
    const open = !document.body.classList.contains('narrative-open');
    document.body.classList.remove('rail-open', 'modal-open');
    document.body.classList.toggle('narrative-open', open);
  });
  document.getElementById('scrim')?.addEventListener('click', closeAllPanels);
  [['btn-theme-toggle', 'sun'], ['btn-scripture-modal', 'book'], ['btn-nodes-master', 'nodes'], ['btn-titles-toggle', 'title'], ['btn-open-lab', 'lab'], ['btn-menu', 'menu']].forEach(([id, icon]) => {
    const b = document.getElementById(id);
    if (b) b.innerHTML = ICONS[icon];
  });
  const stageEl = document.getElementById('webgl-container');
  const hintDone = () => document.body.classList.add('hint-done');
  if (stageEl) stageEl.addEventListener('pointerdown', hintDone, { once: true });
  setTimeout(hintDone, 9000);
  wireThemeAndMute(deps);
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => {
      const nav = item.dataset.nav;
      setNavActive(nav);
      if (nav === 'discover' || nav === 'artifacts') {
        closeAllPanels();
        if (nav === 'discover') selectAsset('assembled');
        if (window.innerWidth <= 1024) document.body.classList.add('rail-open');
      } else if (nav === 'timeline') {
        closeAllPanels();
        document.body.classList.toggle('timeline-mode');
        setNavActive(document.body.classList.contains('timeline-mode') ? 'timeline' : 'artifacts');
        AudioBus.play('panel');
        museumToast(document.body.classList.contains('timeline-mode') ? 'Timeline wing' : 'Gallery floor');
      } else if (nav === 'kingdoms') {
        closeAllPanels(); document.body.classList.add('timeline-mode'); selectAsset('assembled');
        museumToast('Kingdoms in procession');
      } else if (nav === 'about') {
        openAboutModal();
      }
    });
  });
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.removeAttribute('readonly');
    searchInput.addEventListener('input', () => filterArtifacts(searchInput.value));
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const visible = [...document.querySelectorAll('.artifact-card-item')].find((c) => c.style.display !== 'none');
        if (visible) selectAsset(visible.dataset.asset);
      }
    });
  }
  document.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', closeAllPanels));
  document.querySelectorAll('#timeline-modal [data-asset]').forEach((btn) => {
    btn.addEventListener('click', () => { closeAllPanels(); selectAsset(btn.dataset.asset); });
  });
  document.getElementById('btn-load-continue')?.addEventListener('click', hideLoadingOverlay);
}

function wireGalleryShortcuts(deps) {
  const { cam, getLiveArtifact, openArtifactKeys, selectAsset, btnNodesMaster } = deps;
  const searchInput = document.getElementById('search-input');
  const labDrawer = document.getElementById('study-lab-drawer');
  window.addEventListener('keydown', (e) => {
    if (e.key !== 't' && e.key !== 'T') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(e.target && e.target.isContentEditable);
    if (typing) return;
    startArtifactTour();
  });
  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (e.key === 'Escape') { stopArtifactTour(true); closeAllPanels(); return; }
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); searchInput?.focus(); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); cam.nudgeZoom(1); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); cam.nudgeZoom(-1); return; }
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      const live = getLiveArtifact();
      if (live) cam.applyKeepAngleCamera(live, false);
      return;
    }
    if (e.key === 'ArrowRight') document.getElementById('btn-next-artifact')?.click();
    if (e.key === 'ArrowLeft') document.getElementById('btn-prev-artifact')?.click();
    if (e.key === 'n' || e.key === 'N') btnNodesMaster?.click();
    if (e.key === 'l' || e.key === 'L') labDrawer?.classList.toggle('open');
    if (e.key >= '1' && e.key <= '9') {
      const pick = openArtifactKeys()[Number(e.key) - 1];
      if (pick) selectAsset(pick);
    }
    if (e.key === '0') {
      const pick = openArtifactKeys()[9];
      if (pick) selectAsset(pick);
    }
  });
}

export function wireGalleryUI(deps) {
  wireArtifactLists(deps);
  wireLabAndCameraControls(deps);
  wireHeaderNavAndSearch(deps);
  wireGalleryShortcuts(deps);
}
