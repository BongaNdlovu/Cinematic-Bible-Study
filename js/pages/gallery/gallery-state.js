import * as THREE from 'three';

export const MODELS_PREFIX = 'models/';
export const HALL_CACHE_CAP = 4;
export const TOUR_BUSY_RETRY_MS = 300;
export const TITLES_HIDE_KEY = 'gallery_hide_titles';

const journeyBoot = window.BAJourney ? window.BAJourney.load() : null;
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || !!(journeyBoot && journeyBoot.reducedMotion);

export const urlParams = new URLSearchParams(window.location.search);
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

export const texLoader = new THREE.TextureLoader();
export const hallDummy = new THREE.DataTexture(new Uint8Array([6, 4, 3, 255]), 1, 1);
hallDummy.needsUpdate = true;
export const hallUniforms = THREE.UniformsUtils.merge([
  THREE.UniformsLib.fog,
  { mapA: { value: hallDummy }, mapB: { value: hallDummy }, mixAmt: { value: 0 }, darken: { value: 0.58 }, vig: { value: 0.62 }, cool: { value: 0 } }
]);
export const hallTexCache = new Map();
export const hallPending = new Set();

export const singleModelContainer = new THREE.Group();
export const assembledContainer = new THREE.Group();
export const altarPlatformGroup = new THREE.Group();
export const loadedGLTFScenes = {};
export const loadProgress = { totalAssets: 2, loadedCount: 0, label: 'Initializing…', failed: false };
export const btnTitlesToggle = document.getElementById('btn-titles-toggle');

export function museumToast(msg) {
  const el = document.getElementById('museum-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(museumToast._t);
  museumToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

const noop = () => {};
const noopSelect = Object.assign(() => {}, { _busy: false });
const noopOpenKeys = () => [];

export let renderer = null;
export let hallMesh = null;
export let activeAssetKey = 'assembled';
export let mountedSingleKey = null;

export let applyChiaroscuroRig = noop;
export let updateLoadingUI = noop;
export let openArtifactKeys = noopOpenKeys;
export let selectAsset = noopSelect;

export const G = {
  MODELS_PREFIX,
  HALL_CACHE_CAP,
  TOUR_BUSY_RETRY_MS,
  TITLES_HIDE_KEY,
  reducedMotion,
  lessonSheetSafe,
  lessonReturnHref,
  texLoader,
  hallDummy,
  hallUniforms,
  hallTexCache,
  hallPending,
  singleModelContainer,
  assembledContainer,
  altarPlatformGroup,
  loadedGLTFScenes,
  loadProgress,
  btnTitlesToggle,
  museumToast,
  renderer,
  hallMesh,
  activeAssetKey,
  mountedSingleKey,
  applyChiaroscuroRig,
  updateLoadingUI,
  openArtifactKeys,
  selectAsset
};

export function setRenderer(next) {
  renderer = next;
  G.renderer = next;
}

export function setHallMesh(next) {
  hallMesh = next;
  G.hallMesh = next;
}

export function setActiveAssetKey(key) {
  activeAssetKey = key;
  G.activeAssetKey = key;
}

export function setMountedSingleKey(key) {
  mountedSingleKey = key;
  G.mountedSingleKey = key;
}

export function registerGalleryActions(actions = {}) {
  if (typeof actions.applyChiaroscuroRig === 'function') {
    applyChiaroscuroRig = actions.applyChiaroscuroRig;
    G.applyChiaroscuroRig = actions.applyChiaroscuroRig;
  }
  if (typeof actions.updateLoadingUI === 'function') {
    updateLoadingUI = actions.updateLoadingUI;
    G.updateLoadingUI = actions.updateLoadingUI;
  }
  if (typeof actions.openArtifactKeys === 'function') {
    openArtifactKeys = actions.openArtifactKeys;
    G.openArtifactKeys = actions.openArtifactKeys;
  }
  if (typeof actions.selectAsset === 'function') {
    selectAsset = actions.selectAsset;
    G.selectAsset = actions.selectAsset;
  }
}
