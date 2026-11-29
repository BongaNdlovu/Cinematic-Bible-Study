import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ASSET_REGISTRY, getNodeDataForAsset, artifactOrder } from '/js/pages/gallery/artifact-registry.js';
import { HALL_BACKDROPS } from '/js/pages/gallery/hall-art.js';
import { tourRunning, stopArtifactTour } from '/js/pages/gallery/tour.js';
import { releaseExhibitMaterials, applyStudyModeToMeshes } from '/js/pages/gallery/study-looks.js';
import { rememberShownKey } from '/js/pages/gallery/model-cache.js';
import { hallMixTarget, setHallBackdrop, prefetchHall, layoutHall } from '/js/pages/gallery/hall-backdrop.js';
import { updateTriangleReadout, loadGLB, cloneExhibit, loadGLBAsset } from '/js/pages/gallery/model-loader.js';
import { buildEraTimeline, titlesHiddenStored, applyTitlesHidden } from '/js/pages/gallery/panels.js';
import { explodeAmount } from '/js/pages/gallery/explode.js';
import { AudioBus } from '/js/pages/gallery/gallery-audio.js';
import { applyChiaroscuroLighting, buildGalleryStage, createGalleryLoop, getWorldBox, mountAltarScene, normalizePart, pickAssembledPart } from '/js/pages/gallery/gallery-stage.js';
import { createGalleryCamera } from '/js/pages/gallery/gallery-camera.js';
import { applyJourneyUnlockDom, syncAssetChrome, wireGalleryUI } from '/js/pages/gallery/gallery-ui.js';

export { AudioBus };
export const MODELS_PREFIX = 'models/';
const journeyBoot = window.BAJourney ? window.BAJourney.load() : null;
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || !!(journeyBoot && journeyBoot.reducedMotion);
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
const lowPower = window.innerWidth < 768 || coarsePointer || (navigator.hardwareConcurrency || 8) <= 4;

const urlParams = new URLSearchParams(window.location.search);
const fromLesson = urlParams.get('from') === 'lesson';
const lessonSheetRaw = urlParams.get('sheet');
const isValidSheet = (s) => s !== null && s !== undefined && /^\d+$/.test(String(s).trim()) && Number(s) >= 0 && Number(s) <= 10;
export const lessonSheetSafe = (fromLesson && isValidSheet(lessonSheetRaw))
  ? (window.BAJourney && typeof window.BAJourney.clampToAccessible === 'function'
    ? String(window.BAJourney.clampToAccessible(Number(lessonSheetRaw)))
    : String(lessonSheetRaw).trim())
  : null;
export const lessonReturnHref = lessonSheetSafe
  ? `study.html?sheet=${encodeURIComponent(lessonSheetSafe)}#sheet-article`
  : null;

const unlockAudio = () => AudioBus.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });

const container = document.getElementById('webgl-container');
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050301, 0.018);
scene.background = new THREE.Color(0x050301);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.02, 200);
camera.position.set(7.2, 5.4, 21.5);
if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) window.__galleryCamera = camera;

export let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ antialias: !lowPower, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('tabindex', '0');
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D view of the Daniel 2 colossus');
} catch (err) {
  renderer = null;
}

if (renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  pmrem.dispose();
}
scene.environmentIntensity = 0.38;

const controls = renderer
  ? new OrbitControls(camera, renderer.domElement)
  : { target: new THREE.Vector3(0, 1.35, 0), minDistance: 0.08, maxDistance: 48.0, update() {} };
if (renderer) {
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(0, 1.35, 0);
  controls.minDistance = 0.08;
  controls.maxDistance = 48.0;
  controls.minPolarAngle = 0.04;
  controls.maxPolarAngle = Math.PI - 0.04;
  controls.zoomToCursor = false;
  controls.zoomSpeed = 1.45;
  controls.rotateSpeed = 0.92;
  controls.panSpeed = 0.7;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
}

let userHasAimed = false;
let cameraTween = null;
let autoSpin = false;
function pauseAutoOrbit() {
  userHasAimed = true;
  if (!autoSpin) return;
  autoSpin = false;
  const spinBtn = document.getElementById('btn-spin');
  if (spinBtn) { spinBtn.classList.remove('active'); spinBtn.textContent = 'Auto Orbit: OFF'; }
  const b360 = document.getElementById('btn-museum-360');
  if (b360) b360.classList.remove('active');
}
if (renderer) controls.addEventListener('start', () => { cameraTween = null; pauseAutoOrbit(); });

export const texLoader = new THREE.TextureLoader();
export const hallDummy = new THREE.DataTexture(new Uint8Array([6, 4, 3, 255]), 1, 1);
hallDummy.needsUpdate = true;
export const hallUniforms = THREE.UniformsUtils.merge([
  THREE.UniformsLib.fog,
  { mapA: { value: hallDummy }, mapB: { value: hallDummy }, mixAmt: { value: 0 }, darken: { value: 0.58 }, vig: { value: 0.62 }, cool: { value: 0 } }
]);
export const hallTexCache = new Map();
export const HALL_CACHE_CAP = 4;
const TOUCH_DBLCLICK_ECHO_MS = 500;
export const TOUR_BUSY_RETRY_MS = 300;
export const hallPending = new Set();

function isPortraitStage() { return window.innerHeight > window.innerWidth * 1.05; }

const stage = buildGalleryStage({ scene, camera, renderer, lowPower, reducedMotion, texLoader, hallUniforms, isPortraitStage });
export const hallMesh = stage.hallMesh;
const {
  galleryFrameGroup, celestialHalo, hemiLight, torch1, torch2, dais, museumComposer, dustCount, dustGeo, dustPoints
} = stage;
layoutHall();
window.addEventListener('resize', layoutHall);

const artifactRoot = new THREE.Group();
artifactRoot.position.y = -0.3;
scene.add(artifactRoot);
export const singleModelContainer = new THREE.Group();
artifactRoot.add(singleModelContainer);
export const assembledContainer = new THREE.Group();
artifactRoot.add(assembledContainer);
export const altarPlatformGroup = new THREE.Group();
artifactRoot.add(altarPlatformGroup);

let altarModel = null;
let altarVisible = true;
let torchesEnabled = true;
let dustEnabled = !reducedMotion;
const torchBase = { a: 2.4, b: 1.8 };
let rigExposure = 1.0;
let brightnessScale = 1.0;
export let activeAssetKey = 'assembled';
export let mountedSingleKey = null;
let currentSingleModel = null;
export const loadedGLTFScenes = {};
let pedestalVisible = false;
let assembledBuilt = false;
let assembledPartBody = null;

function applyExposure() { if (renderer) renderer.toneMappingExposure = rigExposure * brightnessScale; }

export function applyChiaroscuroRig(on) {
  rigExposure = applyChiaroscuroLighting(stage, scene, torchBase, on);
  applyExposure();
}

const frameRaycaster = new THREE.Raycaster();
const framePointer = new THREE.Vector2();
function getLiveArtifact() {
  if (assembledContainer.visible) return assembledContainer;
  if (singleModelContainer.visible) return singleModelContainer;
  return artifactRoot;
}

const cam = createGalleryCamera({
  camera, controls, frameRaycaster, framePointer, isPortraitStage, getLiveArtifact,
  getRenderer: () => renderer, pauseAutoOrbit,
  getUserHasAimed: () => userHasAimed,
  setCameraTween: (tw) => { cameraTween = tw; },
  setAutoSpin: (v) => { autoSpin = v; }
});
const { fitOrbitLimits, applyKeepAngleCamera, dollyByFactor, frameLoadedModel, inspectAtPointer, flyToPreset, tweenCamera } = cam;

let ptrDown = null;
let lastTap = { t: 0, x: 0, y: 0 };
function bindRendererEvents() {
  if (!renderer) return;
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ptrDown = { x: ev.clientX, y: ev.clientY };
  });
  renderer.domElement.addEventListener('wheel', (ev) => {
    if (ev.deltaY === 0) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const steps = Math.max(1, Math.min(6, Math.abs(ev.deltaY) / 80));
    const factor = ev.deltaY > 0 ? Math.pow(1.12, steps) : Math.pow(0.88, steps);
    dollyByFactor(factor, ev.clientX, ev.clientY);
  }, { passive: false, capture: true });
  let lastTouchInspectAt = -Infinity;
  renderer.domElement.addEventListener('dblclick', (ev) => {
    ev.preventDefault();
    const isTouchEcho = performance.now() - lastTouchInspectAt < TOUCH_DBLCLICK_ECHO_MS;
    if (isTouchEcho) return;
    inspectAtPointer(ev.clientX, ev.clientY);
  });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (!ptrDown) return;
    const moved = Math.abs(ev.clientX - ptrDown.x) + Math.abs(ev.clientY - ptrDown.y);
    ptrDown = null;
    if (moved > 8) return;
    const now = performance.now();
    const dbl = now - lastTap.t < 320 && Math.abs(ev.clientX - lastTap.x) + Math.abs(ev.clientY - lastTap.y) < 18;
    lastTap = { t: now, x: ev.clientX, y: ev.clientY };
    if (dbl && ev.pointerType !== 'mouse') {
      lastTouchInspectAt = now;
      inspectAtPointer(ev.clientX, ev.clientY);
      return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    framePointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    framePointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    frameRaycaster.setFromCamera(framePointer, camera);
    const frameHits = galleryFrameGroup.visible ? frameRaycaster.intersectObjects(galleryFrameGroup.children, true) : [];
    if (frameHits.length) {
      let obj = frameHits[0].object;
      while (obj && !obj.userData.asset) obj = obj.parent;
      if (obj && obj.userData.asset) { AudioBus.play('select'); selectAsset(obj.userData.asset); return; }
    }
    if (activeAssetKey === 'assembled' && assembledPartBody) {
      const bodyHits = frameRaycaster.intersectObject(assembledPartBody, true);
      if (bodyHits.length) {
        const part = pickAssembledPart(assembledPartBody, bodyHits[0].point);
        if (part) { AudioBus.play('select'); selectAsset(part, { keepAngle: true }); }
      }
    }
  });
}
bindRendererEvents();

export const loadProgress = { totalAssets: 2, loadedCount: 0, label: 'Initializing…', failed: false };
let currentNodes = getNodeDataForAsset('assembled');
let masterNodesVisible = true;
let soloFocusNodeId = null;
let approachStarted = false;

function showMasterNodes() {
  masterNodesVisible = true;
  const btn = document.getElementById('btn-nodes-master');
  if (btn) { btn.classList.add('active'); btn.title = 'Hide annotation nodes'; }
  syncNodes();
}

function beginHallApproach() {
  if (approachStarted) return;
  approachStarted = true;
  autoSpin = false;
  const spinBtn = document.getElementById('btn-spin');
  if (spinBtn) { spinBtn.classList.remove('active'); spinBtn.textContent = 'Auto Orbit: OFF'; }
  const b360 = document.getElementById('btn-museum-360');
  if (b360) b360.classList.remove('active');
  if (!renderer) { showMasterNodes(); return; }
  if (activeAssetKey && activeAssetKey !== 'assembled') {
    const data = ASSET_REGISTRY[activeAssetKey];
    if (data?.autoFrame) {
      if (currentSingleModel) frameLoadedModel(currentSingleModel);
      showMasterNodes();
      return;
    }
    if (data?.camPos) {
      camera.position.set(...data.camPos);
      controls.target.set(...data.lookAt);
      controls.update();
      cameraTween = null;
      showMasterNodes();
      return;
    }
  }
  const data = ASSET_REGISTRY.assembled;
  const duration = reducedMotion ? 500 : 3200;
  const isPortrait = isPortraitStage() || window.innerWidth <= 768;
  const camPos = isPortrait ? new THREE.Vector3(0, 1.45, 12.0) : new THREE.Vector3(...data.camPos);
  const lookAt = isPortrait ? new THREE.Vector3(0, 1.05, 0) : new THREE.Vector3(...data.lookAt);
  tweenCamera(camPos, lookAt, duration);
  setTimeout(showMasterNodes, reducedMotion ? 400 : 2400);
}

function hideLoadingOverlay() {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.classList.add('hidden');
  beginHallApproach();
}

export function updateLoadingUI() {
  const pct = Math.min(100, Math.round((loadProgress.loadedCount / loadProgress.totalAssets) * 100));
  const fill = document.getElementById('loading-bar-fill');
  const text = document.getElementById('loading-pct');
  const status = document.getElementById('loading-status');
  const errEl = document.getElementById('loading-error');
  if (fill) fill.style.width = pct + '%';
  if (text) text.textContent = pct + '%';
  if (status && loadProgress.label) status.textContent = loadProgress.label;
  if (loadProgress.failed && errEl) errEl.classList.add('visible');
  if (pct >= 100 && !loadProgress.failed) setTimeout(hideLoadingOverlay, 350);
  else if (pct >= 100 && loadProgress.failed) document.getElementById('btn-load-continue')?.classList.add('visible');
}

Object.keys(ASSET_REGISTRY).forEach((k) => { if (HALL_BACKDROPS[k]) ASSET_REGISTRY[k].hallImg = HALL_BACKDROPS[k]; });

export function museumToast(msg) {
  const el = document.getElementById('museum-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(museumToast._t);
  museumToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

const nodesContainer = document.getElementById('museum-nodes-container');
const nodesSvg = document.getElementById('museum-nodes-svg');
const nodeSvgParts = new Map();
const _toCam = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _tempVec = new THREE.Vector3();
let nodesHiddenSynced = false;

function rebuildNodeElements() {
  if (!nodesContainer) return;
  nodesContainer.innerHTML = '';
  if (nodesSvg) nodesSvg.innerHTML = '';
  nodeSvgParts.clear();
  currentNodes.forEach((node) => {
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'museum-node-card'; card.id = `node-card-${node.id}`;
    card.dataset.id = node.id; card.setAttribute('aria-label', node.label);
    card.innerHTML = `<div class="museum-node-header"><div class="museum-node-icon">${node.icon}</div><div class="museum-node-label">${node.label}</div></div><div class="museum-node-body">${node.body}</div>`;
    card.addEventListener('click', (e) => { e.stopPropagation(); handleNodeClick(node.id); });
    nodesContainer.appendChild(card);

    const pin = document.createElement('button');
    pin.type = 'button'; pin.className = 'museum-node-pin'; pin.id = `node-pin-${node.id}`;
    pin.dataset.id = node.id; pin.setAttribute('aria-label', `Focus ${node.label}`);
    pin.innerHTML = '<div class="museum-node-pin-halo"></div><div class="museum-node-pin-inner"></div>';
    pin.addEventListener('click', (e) => { e.stopPropagation(); handleNodeClick(node.id); });
    nodesContainer.appendChild(pin);

    if (!nodesSvg) return;
    const hitPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    hitPath.setAttribute('class', 'museum-node-line-hit');
    hitPath.addEventListener('click', (e) => { e.stopPropagation(); handleNodeClick(node.id); });
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('class', 'museum-node-line');
    const dot1 = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot1.setAttribute('r', '2.5'); dot1.setAttribute('fill', '#ffd678');
    nodesSvg.appendChild(hitPath); nodesSvg.appendChild(line); nodesSvg.appendChild(dot1);
    nodeSvgParts.set(node.id, { hitPath, line, dot1, cardH: 0 });
  });
}

function handleNodeClick(nodeId) {
  soloFocusNodeId = soloFocusNodeId === nodeId ? null : nodeId;
  if (window.Insights) window.Insights.track('gallery_node', null, { node: nodeId });
  syncNodes();
}

const btnNodesMaster = document.getElementById('btn-nodes-master');
if (btnNodesMaster) {
  btnNodesMaster.addEventListener('click', () => {
    masterNodesVisible = !masterNodesVisible;
    btnNodesMaster.classList.toggle('active', masterNodesVisible);
    btnNodesMaster.title = masterNodesVisible ? 'Hide annotation nodes' : 'Show annotation nodes';
    syncNodes();
    museumToast(masterNodesVisible ? 'Museum Nodes Enabled' : 'Museum Nodes Hidden');
  });
}

export const TITLES_HIDE_KEY = 'gallery_hide_titles';
export const btnTitlesToggle = document.getElementById('btn-titles-toggle');
applyTitlesHidden(titlesHiddenStored() || document.body.classList.contains('titles-hidden'), false);
if (btnTitlesToggle) {
  btnTitlesToggle.addEventListener('click', () => {
    const nextHidden = !document.body.classList.contains('titles-hidden');
    applyTitlesHidden(nextHidden, true);
    museumToast(nextHidden ? 'Artifact title hidden' : 'Artifact title shown');
  });
}

document.getElementById('btn-nodes-sheet-toggle')?.addEventListener('click', () => {
  masterNodesVisible = !masterNodesVisible;
  if (btnNodesMaster) {
    btnNodesMaster.classList.toggle('active', masterNodesVisible);
    btnNodesMaster.title = masterNodesVisible ? 'Hide annotation nodes' : 'Show annotation nodes';
  }
  syncNodes();
});

function syncNodes() {
  if (!nodesSvg || !camera) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  nodesSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const sheet = document.getElementById('museum-nodes-sheet');
  if (sheet) { sheet.hidden = true; sheet.style.display = 'none'; }
  if (!masterNodesVisible) {
    document.querySelectorAll('.museum-node-card').forEach((c) => c.classList.add('hidden'));
    document.querySelectorAll('.museum-node-pin').forEach((p) => { p.style.display = 'none'; });
    nodeSvgParts.forEach((parts) => {
      parts.hitPath.style.display = 'none'; parts.line.style.display = 'none'; parts.dot1.style.display = 'none';
    });
    nodesHiddenSynced = true;
    return;
  }
  nodesHiddenSynced = false;
  const isMobile = w <= 768;
  const cardW = isMobile ? Math.min(138, Math.floor(w * 0.36)) : 196;
  const leftColX = isMobile ? 8 : Math.min(Math.max(258, w * 0.198), 280);
  const rightColX = isMobile ? (w - cardW - 8) : Math.max(w - 330 - cardW - 18, w * 0.62);
  const rowYPositions = isMobile
    ? [Math.max(130, h * 0.23), Math.max(230, h * 0.45), Math.max(330, h * 0.67)]
    : [Math.max(178, h * 0.255), Math.max(318, h * 0.49), Math.max(458, h * 0.72)];
  currentNodes.forEach((node) => {
    const cardEl = document.getElementById(`node-card-${node.id}`);
    const pinEl = document.getElementById(`node-pin-${node.id}`);
    const parts = nodeSvgParts.get(node.id);
    if (!cardEl || !pinEl || !parts) return;
    const isSolo = soloFocusNodeId !== null;
    const isFocused = soloFocusNodeId === node.id;
    cardEl.classList.toggle('active', isFocused);
    cardEl.classList.toggle('dim', isSolo && !isFocused);
    cardEl.classList.remove('hidden');
    const cardX = node.col === 'left' ? leftColX : rightColX;
    const cardY = rowYPositions[node.row] || (150 + node.row * 130);
    cardEl.style.left = `${cardX}px`; cardEl.style.top = `${cardY}px`;
    cardEl.style.width = isMobile ? `${cardW}px` : '';
    cardEl.style.maxWidth = isMobile ? `${cardW}px` : '';

    _tempVec.copy(node.anchor).applyMatrix4(artifactRoot.matrixWorld);
    _toCam.copy(camera.position).sub(_tempVec).normalize();
    _normal.set(0, 0, 1).applyQuaternion(artifactRoot.quaternion);
    const dot = _toCam.dot(_normal);
    _tempVec.project(camera);
    const behind = _tempVec.z > 1.0 || dot < -0.35;
    parts.hitPath.style.display = ''; parts.line.style.display = ''; parts.dot1.style.display = '';
    if (behind) {
      pinEl.style.display = 'none'; cardEl.classList.add('dim');
      parts.hitPath.style.display = 'none'; parts.line.style.display = 'none'; parts.dot1.style.display = 'none';
      return;
    }
    pinEl.style.display = 'flex';
    const ax = (_tempVec.x * 0.5 + 0.5) * w;
    const ay = (-_tempVec.y * 0.5 + 0.5) * h;
    pinEl.style.left = `${Math.max(4, Math.min(w - 24, ax))}px`;
    pinEl.style.top = `${Math.max(4, Math.min(h - 24, ay))}px`;
    pinEl.classList.toggle('active', isFocused);
    const cardH = parts.cardH || cardEl.offsetHeight || 80;
    parts.cardH = cardH;
    const cardAttachX = node.col === 'left' ? (cardX + cardW) : cardX;
    const cardAttachY = cardY + cardH * 0.5;
    const kneeX = node.col === 'left' ? (cardAttachX + 24) : (cardAttachX - 24);
    const pathD = `M ${cardAttachX} ${cardAttachY} L ${kneeX} ${cardAttachY} L ${ax} ${ay}`;
    parts.hitPath.setAttribute('d', pathD); parts.line.setAttribute('d', pathD);
    parts.line.classList.toggle('active', isFocused);
    parts.line.style.opacity = (isSolo && !isFocused) ? '0.2' : '1';
    parts.dot1.setAttribute('cx', cardAttachX); parts.dot1.setAttribute('cy', cardAttachY);
  });
}

function getAltarDeckLocalY() {
  if (!altarModel) return -0.4;
  altarModel.updateMatrixWorld(true);
  const box = getWorldBox(altarModel);
  return artifactRoot.worldToLocal(new THREE.Vector3(0, box.max.y, 0)).y + 0.02;
}

function getAltarCenterXZ() {
  if (!altarModel) return new THREE.Vector3(0, 0, 0);
  altarModel.updateMatrixWorld(true);
  const c = new THREE.Vector3();
  getWorldBox(altarModel).getCenter(c);
  return c;
}

function clearSingleModel() {
  releaseExhibitMaterials(singleModelContainer);
  singleModelContainer.clear();
  currentSingleModel = null;
  mountedSingleKey = null;
}

function showFallbackStage(data) {
  const stillStage = document.getElementById('still-stage');
  const stillImg = document.getElementById('still-stage-img');
  assembledContainer.visible = false;
  singleModelContainer.visible = false;
  altarPlatformGroup.visible = false;
  clearSingleModel();
  const fallbackSrc = data.still || data.plateImg || data.hallImg || data.thumb || '';
  if (stillImg && fallbackSrc) { stillImg.src = fallbackSrc; stillImg.alt = data.title; }
  if (stillStage) stillStage.hidden = false;
  if (!loadProgress.heroAssetCounted) {
    loadProgress.heroAssetCounted = true;
    loadProgress.loadedCount = renderer ? loadProgress.loadedCount + 1 : loadProgress.totalAssets;
    loadProgress.label = `${data.title} ready`;
    updateLoadingUI();
  }
  if (!renderer) hideLoadingOverlay();
  updateTriangleReadout();
}

function assetOpen(key) {
  const k = key === 'altar' ? 'assembled' : key;
  if (window.BAJourney && typeof window.BAJourney.canAccessAsset === 'function') return window.BAJourney.canAccessAsset(k);
  return k === 'assembled';
}

export function openArtifactKeys() { return artifactOrder.filter(assetOpen); }

export function selectAsset(key, opts = {}) {
  if (tourRunning && !opts.fromTour) stopArtifactTour(true);
  if (key === 'altar') key = 'assembled';
  if (!Object.prototype.hasOwnProperty.call(ASSET_REGISTRY, key)) return;
  if (!assetOpen(key)) {
    if (window.BAJourney && typeof window.BAJourney.announceLock === 'function') window.BAJourney.announceLock('asset', key);
    else museumToast('Finish the open sitting to view this artifact.');
    return;
  }
  if (!opts.instant && key !== activeAssetKey) {
    if (selectAsset._busy) return;
    selectAsset._busy = true;
    AudioBus.play('whoosh');
    const trans = document.getElementById('stage-transition');
    const fadeMs = reducedMotion ? 0 : 180;
    if (trans && !reducedMotion) { trans.classList.remove('glitch'); trans.classList.add('active', 'out'); }
    setTimeout(() => {
      selectAsset(key, { instant: true, keepAngle: opts.keepAngle || userHasAimed, fromTour: opts.fromTour });
      if (trans && !reducedMotion) {
        trans.classList.remove('glitch', 'out'); trans.classList.add('in');
        setTimeout(() => { trans.classList.remove('active', 'in'); selectAsset._busy = false; }, fadeMs);
      } else {
        if (trans) trans.classList.remove('active', 'out', 'in', 'glitch');
        selectAsset._busy = false;
      }
    }, fadeMs);
    return;
  }
  activeAssetKey = key;
  rememberShownKey(key);
  if (window.Insights) window.Insights.track('gallery_view', null, { asset: key });
  const data = ASSET_REGISTRY[key] || ASSET_REGISTRY.head;
  if (renderer) {
    setHallBackdrop(data.hallImg || HALL_BACKDROPS[key] || data.plateImg);
    setTimeout(() => {
      const at = artifactOrder.indexOf(key);
      [artifactOrder[at + 1], artifactOrder[at - 1]].forEach((near) => {
        const d = near && ASSET_REGISTRY[near];
        if (d) prefetchHall(d.hallImg || HALL_BACKDROPS[near] || d.plateImg);
      });
    }, 1500);
  }
  AudioBus.play('select');
  syncAssetChrome(key, data, reducedMotion);
  if (celestialHalo) {
    celestialHalo.position.set(0, data.haloY || 1.75, -2.4);
    const s = data.haloScale || 1.0;
    celestialHalo.scale.set(s, s, s);
  }
  currentNodes = getNodeDataForAsset(key);
  soloFocusNodeId = null;
  rebuildNodeElements();
  syncNodes();

  const keepAngle = !!(opts.keepAngle || userHasAimed);
  if (key === 'years1260') {
    autoSpin = false;
    const spinBtnPlaque = document.getElementById('btn-spin');
    if (spinBtnPlaque) { spinBtnPlaque.classList.remove('active'); spinBtnPlaque.textContent = 'Auto Orbit: OFF'; }
    document.getElementById('btn-museum-360')?.classList.remove('active');
  }
  if (data.camPos && data.lookAt && !opts.skipCamera && !data.autoFrame && !keepAngle) flyToPreset(data, opts);
  if (!renderer || data.still) { showFallbackStage(data); return; }
  const stillStage = document.getElementById('still-stage');
  if (stillStage) stillStage.hidden = true;
  if (key === 'assembled') {
    singleModelContainer.visible = false;
    clearSingleModel();
    assembledContainer.visible = true;
    altarPlatformGroup.visible = altarVisible;
    loadGLBAsset('assembled', () => { buildAssembledHierarchy(); });
    if (assembledBuilt) {
      fitOrbitLimits(assembledContainer);
      if (keepAngle && !opts.skipCamera) applyKeepAngleCamera(assembledContainer, opts.instant);
    }
    return;
  }
  assembledContainer.visible = false;
  singleModelContainer.visible = true;
  altarPlatformGroup.visible = false;
  if (mountedSingleKey !== key) { clearSingleModel(); updateTriangleReadout(); }
  loadGLBAsset(key, (sceneObj) => {
    if (key !== activeAssetKey) return;
    clearSingleModel();
    currentSingleModel = sceneObj;
    mountedSingleKey = key;
    normalizePart(currentSingleModel, data.targetHeight || 2.35);
    if (data.yaw) { currentSingleModel.rotation.y = data.yaw; currentSingleModel.updateMatrixWorld(true); }
    const b = getWorldBox(currentSingleModel);
    const bc = new THREE.Vector3();
    b.getCenter(bc);
    currentSingleModel.position.y += ((data.stageY != null ? data.stageY : 1.10) - bc.y);
    currentSingleModel.position.x += -bc.x;
    currentSingleModel.position.z += -bc.z;
    if (data.organic) {
      currentSingleModel.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        child.userData.organic = true;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((mat) => {
          if ('metalness' in mat) mat.metalness = Math.min(mat.metalness ?? 1, 0.16);
          if ('envMapIntensity' in mat) mat.envMapIntensity = 0.72;
          mat.needsUpdate = true;
        });
      });
    }
    singleModelContainer.add(currentSingleModel);
    applyStudyModeToMeshes(singleModelContainer);
    updateTriangleReadout();
    if (key === 'head') celestialHalo.position.set(0, 1.28, -1.05);
    fitOrbitLimits(currentSingleModel);
    if (keepAngle) applyKeepAngleCamera(currentSingleModel, opts.instant);
    else if (data.autoFrame) frameLoadedModel(currentSingleModel);
  }, () => {
    if (key === activeAssetKey) { clearSingleModel(); updateTriangleReadout(); }
  });
}

function buildAssembledHierarchy() {
  const fullBodySource = loadedGLTFScenes['assembled'] || loadedGLTFScenes['full_body'];
  if (!fullBodySource) return;
  releaseExhibitMaterials(assembledContainer);
  assembledContainer.clear();
  const fullBody = cloneExhibit(fullBodySource);
  normalizePart(fullBody, 3.55);
  const deckY = getAltarDeckLocalY();
  const altarCenter = getAltarCenterXZ();
  fullBody.updateMatrixWorld(true);
  let box = getWorldBox(fullBody);
  const desiredWorldBottom = artifactRoot.localToWorld(new THREE.Vector3(0, deckY, 0)).y;
  fullBody.position.y += (desiredWorldBottom - box.min.y) + 0.22;
  fullBody.updateMatrixWorld(true);
  box = getWorldBox(fullBody);
  const c = new THREE.Vector3();
  box.getCenter(c);
  fullBody.position.x += (altarCenter.x - c.x);
  fullBody.position.z += (altarCenter.z - c.z);
  fullBody.updateMatrixWorld(true);
  fullBody.userData.baseY = fullBody.position.y;
  assembledPartBody = fullBody;
  fullBody.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true; child.receiveShadow = true;
    if (!child.userData.origMat && child.material && typeof child.material.clone === 'function') {
      child.userData.origMat = child.material.clone();
    }
    if (child.material) { child.material.envMapIntensity = 1.5; child.material.needsUpdate = true; }
  });
  assembledContainer.add(fullBody);
  assembledBuilt = true;
  applyStudyModeToMeshes(assembledContainer);
  updateTriangleReadout();
  if (activeAssetKey === 'assembled') {
    fitOrbitLimits(assembledContainer);
    if (userHasAimed) applyKeepAngleCamera(assembledContainer, true);
  }
  if (!loadProgress.heroAssetCounted) {
    loadProgress.heroAssetCounted = true;
    loadProgress.loadedCount++;
    loadProgress.label = 'Experience Ready';
    updateLoadingUI();
  }
}

if (renderer) loadGLB(
  MODELS_PREFIX + 'azure_altar.glb',
  (gltf) => {
    altarModel = gltf.scene;
    mountAltarScene(altarModel, altarPlatformGroup);
    dais.visible = pedestalVisible;
    if (activeAssetKey === 'assembled') buildAssembledHierarchy();
    loadProgress.loadedCount++;
    loadProgress.label = 'Altar mounted, finalizing…';
    updateLoadingUI();
    updateTriangleReadout();
  },
  () => {
    loadProgress.loadedCount++;
    loadProgress.label = 'Altar missing — using fallback dais';
    updateLoadingUI();
  }
);

applyChiaroscuroRig(false);
autoSpin = !reducedMotion;

function applyJourneyUnlocks() {
  applyJourneyUnlockDom(assetOpen);
  currentNodes = getNodeDataForAsset(activeAssetKey);
  rebuildNodeElements();
  syncNodes();
}

const btnAltarToggle = document.getElementById('btn-altar-toggle');
if (btnAltarToggle) {
  btnAltarToggle.addEventListener('click', () => {
    altarVisible = !altarVisible;
    altarPlatformGroup.visible = altarVisible && activeAssetKey === 'assembled';
    btnAltarToggle.classList.toggle('active', altarVisible);
    btnAltarToggle.textContent = altarVisible ? 'Altar Dais: ON' : 'Altar Dais: OFF';
  });
}

wireGalleryUI({
  AudioBus, selectAsset, assetOpen, museumToast, openArtifactKeys, applyJourneyUnlocks,
  cam, pauseAutoOrbit, getLiveArtifact, handleNodeClick, hideLoadingOverlay,
  scene, hallUniforms, hemiLight, btnNodesMaster, reducedMotion,
  getActiveAssetKey: () => activeAssetKey,
  setUserHasAimed: (v) => { userHasAimed = v; },
  setAutoSpin: (v) => { autoSpin = v; },
  toggleAutoSpin: () => { autoSpin = !autoSpin; return autoSpin; },
  togglePedestal: () => { pedestalVisible = !pedestalVisible; dais.visible = pedestalVisible; return pedestalVisible; },
  setBrightness: (scale) => { brightnessScale = scale; applyExposure(); },
  getDustEnabled: () => dustEnabled,
  toggleDust: () => { dustEnabled = !dustEnabled; dustPoints.visible = dustEnabled; return dustEnabled; },
  toggleTorches: () => { torchesEnabled = !torchesEnabled; torch1.visible = torchesEnabled; torch2.visible = torchesEnabled; return torchesEnabled; }
});

let resizeQueued = false;
window.addEventListener('resize', () => {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(applyResize);
});
function applyResize() {
  resizeQueued = false;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(window.innerWidth, window.innerHeight);
  if (museumComposer) museumComposer.setSize(window.innerWidth, window.innerHeight);
  if (window.innerWidth > 1024) document.body.classList.remove('rail-open', 'narrative-open');
  if (ASSET_REGISTRY[activeAssetKey]?.autoFrame && currentSingleModel) frameLoadedModel(currentSingleModel);
  if (galleryFrameGroup) galleryFrameGroup.visible = !isPortraitStage();
  syncNodes();
}

const galleryLoop = createGalleryLoop({
  renderer, scene, camera, controls, artifactRoot, hallUniforms, torch1, torch2, torchBase,
  dustGeo, dustCount, museumComposer, reducedMotion,
  getCameraTween: () => cameraTween,
  getAutoSpin: () => autoSpin,
  getHallMixTarget: () => hallMixTarget,
  getAssembledPartBody: () => assembledPartBody,
  getExplodeAmount: () => explodeAmount,
  getTorchesEnabled: () => torchesEnabled,
  getDustEnabled: () => dustEnabled,
  syncNodesIfNeeded: () => { if (masterNodesVisible || !nodesHiddenSynced) syncNodes(); }
});

const initialAssetKey = urlParams.get('asset') || urlParams.get('id');
const requestedAsset = (initialAssetKey && Object.prototype.hasOwnProperty.call(ASSET_REGISTRY, initialAssetKey)) ? initialAssetKey : 'assembled';
const startAsset = assetOpen(requestedAsset) ? requestedAsset : (openArtifactKeys()[0] || 'assembled');
if (requestedAsset !== startAsset) {
  window.BAJourney?.announceLock?.('asset', requestedAsset);
  if (history.replaceState) {
    try {
      const u = new URL(location.href);
      u.searchParams.set('asset', startAsset);
      history.replaceState(null, '', u.pathname + u.search);
    } catch (e) {}
  }
}
if (lessonReturnHref) {
  const backBtn = document.getElementById('gallery-back-lesson');
  if (backBtn) { backBtn.href = lessonReturnHref; backBtn.style.display = 'inline-flex'; }
  const genericStudy = document.getElementById('gallery-study-link');
  if (genericStudy) genericStudy.style.display = 'none';
}

rebuildNodeElements();
buildEraTimeline();
masterNodesVisible = false;
if (btnNodesMaster) { btnNodesMaster.classList.remove('active'); btnNodesMaster.title = 'Show annotation nodes'; }
selectAsset(startAsset, { instant: true, skipCamera: startAsset === 'assembled' });
if (startAsset !== 'assembled' && ASSET_REGISTRY[startAsset]?.camPos && !ASSET_REGISTRY[startAsset]?.autoFrame) {
  camera.position.set(...ASSET_REGISTRY[startAsset].camPos);
  controls.target.set(...ASSET_REGISTRY[startAsset].lookAt);
  controls.update();
}
if (renderer) galleryLoop.start();
