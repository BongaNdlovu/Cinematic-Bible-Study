import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (rel) => fs.readFileSync(new URL("../../" + rel, import.meta.url), "utf8").replace(/\r\n/g, "\n");

function loadSittingPages() {
  const box = {};
  vm.runInNewContext(read("js/content/sitting-pages.js"), { window: box });
  return box.SittingPages;
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

function extractBlock(source, startMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, "missing " + startMarker);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("unbalanced block after " + startMarker);
}

function makeEl(id = "") {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();
  const el = {
    id,
    hidden: false,
    href: "",
    title: "",
    textContent: "",
    innerHTML: "",
    className: "",
    style: {},
    dataset: {},
    children: [],
    offsetHeight: 92,
    classList: {
      add: (...xs) => xs.forEach((x) => classes.add(x)),
      remove: (...xs) => xs.forEach((x) => classes.delete(x)),
      toggle: (x, force) => {
        const on = force === undefined ? !classes.has(x) : !!force;
        if (on) classes.add(x); else classes.delete(x);
        return on;
      },
      contains: (x) => classes.has(x)
    },
    setAttribute: (k, v) => {
      attrs.set(k, String(v));
      if (k === "href") el.href = String(v);
    },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : (k === "href" && el.href ? el.href : null)),
    removeAttribute: (k) => {
      attrs.delete(k);
      if (k === "href") el.href = "";
    },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatchEvent: (ev) => {
      (listeners.get(ev.type) || []).forEach((fn) => fn(ev));
    },
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    closest: () => null,
    appendChild: (c) => { el.children.push(c); return c; },
    setPointerCapture: () => {},
    focus: () => {}
  };
  return el;
}

/* ---------- 1. Gallery (Bugs #12, #14, #15, #40, #45) ---------- */

test("Bug #12: #nar-study-link moves display:flex to CSS and removes href when hidden", () => {
  const html = read("gallery.html");
  const tag = /<a[^>]*id="nar-study-link"[^>]*>/.exec(html);
  assert.ok(tag, "#nar-study-link present in gallery.html");
  assert.equal(/display\s*:\s*flex/i.test(tag[0]), false, "inline display:flex removed from gallery.html");

  const css = read("css/pages/gallery/gallery.css");
  assert.match(css, /#nar-study-link\s*\{\s*display:\s*flex;\s*\}/);
  assert.match(css, /#nar-study-link\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);

  const src = read("js/pages/gallery/dossier.js")
    .replace(/^import\s+[^;]+;\s*/gm, "")
    .replace(/\bexport\s+function\b/g, "function");
  const narLink = makeEl("nar-study-link");
  narLink.setAttribute("href", "study.html?id=head");
  let canAccess = false;
  const ctx = {
    document: { getElementById: (id) => (id === "nar-study-link" ? narLink : null) },
    lessonReturnHref: null,
    lessonSheetSafe: null,
    MAP_YEAR_FOR_ASSET: {},
    window: {
      BAJourney: {
        sittingForAsset: () => 2,
        canAccessSheet: () => canAccess
      }
    }
  };
  vm.runInNewContext(src + "\n({ syncDossierStudyLink });", ctx).syncDossierStudyLink("head");
  assert.equal(narLink.hidden, true);
  assert.equal(narLink.getAttribute("href"), null, "href removed while hidden");

  canAccess = true;
  vm.runInNewContext(src + "\n({ syncDossierStudyLink });", ctx).syncDossierStudyLink("head");
  assert.equal(narLink.hidden, false);
  assert.equal(narLink.getAttribute("href"), "study.html?id=head");
});

test("Bug #14: beginHallApproach shows annotation nodes on non-assembled deep links", () => {
  const gallery = read("js/pages/gallery/gallery.js");
  const runCase = (assetEntry) => {
    const btn = makeEl("btn-nodes-master");
    const code = [
      "let approachStarted = false, autoSpin = true, masterNodesVisible = false, activeAssetKey = 'lion', currentSingleModel = {}, cameraTween = {};",
      "let synced = 0, framed = 0, camUpdated = 0;",
      "const reducedMotion = true, renderer = {};",
      "const ASSET_REGISTRY = { lion: " + JSON.stringify(assetEntry) + ", assembled: { camPos: [0,0,10], lookAt: [0,0,0] } };",
      "const camera = { position: { set() {} } };",
      "const controls = { target: { set() {} }, update() { camUpdated++; } };",
      "const frameLoadedModel = () => { framed++; };",
      "const isPortraitStage = () => false;",
      "const tweenCamera = () => {};",
      "const syncNodes = () => { synced++; };",
      "const document = { getElementById: (id) => id === 'btn-nodes-master' ? btn : null };",
      "const window = { innerWidth: 1280 };",
      extractBlock(gallery, "function showMasterNodes()"),
      extractBlock(gallery, "function beginHallApproach()"),
      "beginHallApproach();",
      "({ masterNodesVisible, synced, framed, camUpdated, active: btn.classList.contains('active'), title: btn.title });"
    ].join("\n");
    return vm.runInNewContext(code, { btn, setTimeout: () => 0 });
  };

  const autoFrameRes = runCase({ autoFrame: true, camPos: [1, 2, 3], lookAt: [0, 0, 0] });
  assert.equal(autoFrameRes.masterNodesVisible, true);
  assert.equal(autoFrameRes.active, true);
  assert.equal(autoFrameRes.synced, 1);
  assert.equal(autoFrameRes.framed, 1);

  const camPosRes = runCase({ camPos: [1, 2, 3], lookAt: [0, 0, 0] });
  assert.equal(camPosRes.masterNodesVisible, true);
  assert.equal(camPosRes.active, true);
  assert.equal(camPosRes.synced, 1);
  assert.equal(camPosRes.camUpdated, 1);
});

test("Bug #15: mountedSingleKey is never evicted by evictGltfs, and load failure notifies onError", async () => {
  const cacheSrc = read("js/pages/gallery/model-cache.js")
    .replace(/^import\s+[^;]+;\s*/gm, "")
    .replace(/\bexport\s+(const|function)\b/g, "$1");
  const disposed = [];
  const state = {
    activeAssetKey: "chest",
    mountedSingleKey: "head",
    loadedGLTFScenes: {
      assembled: { name: "assembled" },
      head: { traverse: () => disposed.push("head") },
      lion: { traverse: () => disposed.push("lion") },
      bear: { traverse: () => disposed.push("bear") },
      ram: { traverse: () => disposed.push("ram") },
      goat: { traverse: () => disposed.push("goat") }
    }
  };
  const cacheApi = vm.runInNewContext(
    cacheSrc + "\n({ rememberShownKey, isGltfEvictable, touchGltf, evictGltfs, gltfLruOrder });",
    state
  );
  cacheApi.rememberShownKey("chest");
  cacheApi.rememberShownKey("lion");
  cacheApi.rememberShownKey("bear");
  ["assembled", "head", "lion", "bear", "ram", "goat"].forEach((k) => cacheApi.touchGltf(k));
  assert.equal(cacheApi.isGltfEvictable("head"), false, "mountedSingleKey is never evictable");
  cacheApi.evictGltfs();
  assert.ok(state.loadedGLTFScenes.head, "mountedSingleKey scene survives eviction");
  assert.equal(disposed.includes("head"), false);
  assert.ok(disposed.includes("ram"), "older unmounted key is evicted");

  const gallerySrc = read("js/pages/gallery/gallery.js");
  assert.match(gallerySrc, /export let mountedSingleKey = null;/);
  assert.match(gallerySrc, /if \(mountedSingleKey !== key\)\s*\{\s*clearSingleModel\(\);/);

  const loaderSrc = read("js/pages/gallery/model-loader.js")
    .replace(/^import\s+[^;]+;\s*/gm, "")
    .replace(/\bexport\s+(async\s+function|function)\b/g, "$1");
  const errors = [];
  const toasts = [];
  const loaderCtx = {
    ASSET_REGISTRY: { head: { title: "Head", filename: "golden_head.glb" } },
    MODELS_PREFIX: "models/",
    MeshoptDecoder: {},
    loadedGLTFScenes: {},
    loadProgress: { heroAssetCounted: true, loadedCount: 1, failed: false, label: "" },
    document: { getElementById: () => null },
    museumToast: (m) => toasts.push(m),
    touchGltf: () => {},
    evictGltfs: () => {},
    updateLoadingUI: () => {},
    Promise, Map, Error, setTimeout, clearTimeout,
    THREE: {
      LoadingManager: function () { this.abortController = { abort() {} }; }
    },
    GLTFLoader: function () {
      this.setMeshoptDecoder = () => {};
      this.load = (_url, _ok, _prog, onErr) => onErr(new Error("404"));
    }
  };
  const loaderApi = vm.runInNewContext(loaderSrc + "\n({ loadGLBAsset });", loaderCtx);
  await loaderApi.loadGLBAsset("head", () => {}, () => errors.push("failed"));
  assert.deepEqual(errors, ["failed"]);
  assert.ok(toasts.some((t) => /Could not load Head/.test(t)));
});

test("Bug #40 & #45: organic 0.72 preserved in gold mode, deltaY===0 ignored, WebGL fallback & guards, cardH: 0", () => {
  const looksSrc = read("js/pages/gallery/study-looks.js")
    .replace(/^import\s+[^;]+;\s*/gm, "")
    .replace(/\bexport\s+(let|function)\b/g, "$1");
  class Mat {
    constructor(props) { Object.assign(this, props); }
    clone() { return new Mat({ ...this }); }
    dispose() {}
  }
  const makeMesh = (props, userData = {}) => ({
    isMesh: true,
    userData,
    material: new Mat(props),
    traverse(fn) { fn(this); }
  });
  const organicMesh = makeMesh({ envMapIntensity: 0.72, wireframe: false }, { organic: true });
  const metalMesh = makeMesh({ envMapIntensity: 1.45, wireframe: false }, {});
  const looksApi = vm.runInNewContext(looksSrc + "\n({ applyStudyModeToMeshes, setStudyMode });", {
    THREE: { MeshStandardMaterial: Mat },
    assembledContainer: { visible: false },
    singleModelContainer: { visible: false },
    applyChiaroscuroRig: () => {},
    museumToast: () => {},
    window: {},
    document: { querySelectorAll: () => [] }
  });
  looksApi.applyStudyModeToMeshes(organicMesh);
  looksApi.applyStudyModeToMeshes(metalMesh);
  assert.equal(organicMesh.material.envMapIntensity, 0.72);
  assert.equal(metalMesh.material.envMapIntensity, 1.45);
  looksApi.setStudyMode("clay");
  looksApi.setStudyMode("gold");
  looksApi.applyStudyModeToMeshes(organicMesh);
  assert.equal(organicMesh.material.envMapIntensity, 0.72, "organic keeps 0.72 after clay -> gold");

  const gallery = read("js/pages/gallery/gallery.js");
  const domEl = makeEl("canvas");
  const wheelRes = vm.runInNewContext([
    "const renderer = { domElement: domEl };",
    "const galleryFrameGroup = { visible: false };",
    "const activeAssetKey = 'assembled', assembledPartBody = null, TOUCH_DBLCLICK_ECHO_MS = 500;",
    "let ptrDown = null, lastTap = { t: 0, x: 0, y: 0 }, dollied = 0;",
    "const framePointer = { x: 0, y: 0 }, frameRaycaster = { setFromCamera() {}, intersectObjects: () => [] };",
    "const dollyByFactor = () => { dollied += 1; };",
    "const inspectAtPointer = () => {};",
    extractBlock(gallery, "function bindRendererEvents()"),
    "bindRendererEvents();",
    "({ getDollied: () => dollied });"
  ].join("\n"), {
    domEl,
    Math, performance, AudioBus: { play() {} }
  });
  let prevented = 0;
  domEl.dispatchEvent({ type: "wheel", deltaY: 0, deltaX: 120, preventDefault: () => { prevented += 1; }, stopImmediatePropagation() {} });
  assert.equal(wheelRes.getDollied(), 0, "deltaY === 0 wheel does not zoom");
  assert.equal(prevented, 0);
  domEl.dispatchEvent({ type: "wheel", deltaY: -120, clientX: 10, clientY: 10, preventDefault: () => { prevented += 1; }, stopImmediatePropagation() {} });
  assert.equal(wheelRes.getDollied(), 1);
  assert.equal(prevented, 1);

  assert.match(gallery, /try\s*\{\s*renderer = new THREE\.WebGLRenderer\(/);
  assert.match(gallery, /if\s*\(!renderer \|\| data\.still\)\s*\{\s*showFallbackStage\(data\);/);
  assert.match(gallery, /if\s*\(!renderer\)\s*hideLoadingOverlay\(\);/);
  assert.match(gallery, /altarPlatformGroup\.visible = altarVisible && activeAssetKey === 'assembled';/);
  assert.match(gallery, /if\s*\(activeAssetKey === 'assembled'\)\s*\{\s*fitOrbitLimits\(assembledContainer\);/);
  assert.match(gallery, /nodeSvgParts\.set\(node\.id,\s*\{\s*hitPath,\s*line,\s*dot1,\s*cardH:\s*0\s*\}\);/);
});

test("Bug #40 & #45 (Gallery runtime): WebGL fallback reveals still-stage & hides overlay, altar/orbit guard on activeAssetKey, syncNodes measures cardH", () => {
  const gallery = read("js/pages/gallery/gallery.js");
  const stillStage = makeEl("still-stage");
  stillStage.hidden = true;
  const stillImg = makeEl("still-stage-img");
  const overlay = makeEl("loading-overlay");
  const altarBtn = makeEl("btn-altar-toggle");
  const btnNodes = makeEl("btn-nodes-master");
  const cardEl = makeEl("node-card-n1");
  cardEl.offsetHeight = 120;
  const pinEl = makeEl("node-pin-n1");
  const hitPath = makeEl();
  const line = makeEl();
  const dot1 = makeEl();
  const byId = {
    "still-stage": stillStage,
    "still-stage-img": stillImg,
    "loading-overlay": overlay,
    "btn-altar-toggle": altarBtn,
    "btn-nodes-master": btnNodes,
    "node-card-n1": cardEl,
    "node-pin-n1": pinEl
  };
  const code = [
    "let renderer = null, approachStarted = false, autoSpin = false, masterNodesVisible = false, nodesHiddenSynced = false;",
    "let activeAssetKey = 'head', currentSingleModel = {}, mountedSingleKey = 'head', assembledBuilt = false, assembledPartBody = null, altarVisible = true, userHasAimed = false, cameraTween = null, soloFocusNodeId = null;",
    "let fitCalls = 0, released = 0;",
    "const reducedMotion = true, loadProgress = { heroAssetCounted: false, loadedCount: 0, totalAssets: 2, label: '' };",
    "const ASSET_REGISTRY = { assembled: { camPos: [0,0,10], lookAt: [0,0,0] } };",
    "const loadedGLTFScenes = { assembled: {} };",
    "const assembledContainer = { visible: false, clear() {}, add() {} }, singleModelContainer = { visible: true, clear() {} }, altarPlatformGroup = { visible: false };",
    "const artifactRoot = { matrixWorld: {}, quaternion: {}, localToWorld: (v) => v };",
    "const camera = { position: { copy() {}, sub() { return this; }, normalize() { return this; }, dot: () => 1 } }, controls = { target: {}, update() {} };",
    "class Vec3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} copy(){return this;} applyMatrix4(){return this;} sub(){return this;} normalize(){return this;} set(){return this;} applyQuaternion(){return this;} dot(){return 1;} project(){this.x=0;this.y=0;this.z=0;return this;} getCenter(v){return v;} }",
    "const THREE = { Vector3: Vec3 };",
    "const currentNodes = [{ id: 'n1', col: 'left', row: 0, anchor: new Vec3() }];",
    "const nodesSvg = { setAttribute() {} }, nodeSvgParts = new Map([['n1', { hitPath, line, dot1, cardH: 0 }]]);",
    "const _tempVec = new Vec3(), _toCam = new Vec3(), _normal = new Vec3();",
    "const releaseExhibitMaterials = () => { released++; }, updateLoadingUI = () => {}, updateTriangleReadout = () => {}, isPortraitStage = () => false, tweenCamera = () => {};",
    "const cloneExhibit = (x) => ({ userData: {}, position: new Vec3(), updateMatrixWorld() {}, traverse() {} });",
    "const normalizePart = () => {}, getAltarDeckLocalY = () => 0, getAltarCenterXZ = () => new Vec3(), getWorldBox = () => ({ min: { y: 0 }, getCenter: (v) => v });",
    "const applyStudyModeToMeshes = () => {}, fitOrbitLimits = () => { fitCalls++; }, applyKeepAngleCamera = () => {};",
    extractBlock(gallery, "function clearSingleModel()"),
    extractBlock(gallery, "function showFallbackStage(data)"),
    extractBlock(gallery, "function showMasterNodes()"),
    extractBlock(gallery, "function beginHallApproach()"),
    extractBlock(gallery, "function hideLoadingOverlay()"),
    extractBlock(gallery, "function syncNodes()"),
    extractBlock(gallery, "function buildAssembledHierarchy()"),
    "if (btnAltarToggle) {" + extractBlock(gallery, "btnAltarToggle.addEventListener('click'") + "); }",
    "({ showFallbackStage, buildAssembledHierarchy, syncNodes, setKey: (k) => { activeAssetKey = k; }, getState: () => ({ fitCalls, released, mountedSingleKey, altarVis: altarPlatformGroup.visible, masterNodesVisible, parts: nodeSvgParts.get('n1') }) });"
  ].join("\n");
  const api = vm.runInNewContext(code, {
    document: { getElementById: (id) => byId[id] || null, querySelectorAll: () => [] },
    window: { innerWidth: 1280, innerHeight: 900 },
    btnAltarToggle: altarBtn, hitPath, line, dot1, setTimeout: () => 0, Map
  });

  api.showFallbackStage({ title: "Golden Head", plateImg: "assets/plates/babylon.jpg" });
  assert.equal(stillStage.hidden, false);
  assert.equal(stillImg.src, "assets/plates/babylon.jpg");
  assert.equal(overlay.classList.contains("hidden"), true);
  assert.equal(api.getState().masterNodesVisible, true);
  assert.equal(api.getState().mountedSingleKey, null);
  assert.equal(api.getState().released, 1);

  api.buildAssembledHierarchy();
  assert.equal(api.getState().fitCalls, 0, "fitOrbitLimits skipped when activeAssetKey !== assembled");
  altarBtn.dispatchEvent({ type: "click" });
  altarBtn.dispatchEvent({ type: "click" });
  assert.equal(api.getState().altarVis, false, "altar toggle stays hidden on single asset");

  api.setKey("assembled");
  api.buildAssembledHierarchy();
  assert.equal(api.getState().fitCalls, 1);
  altarBtn.dispatchEvent({ type: "click" });
  assert.equal(api.getState().altarVis, false);
  altarBtn.dispatchEvent({ type: "click" });
  assert.equal(api.getState().altarVis, true);

  api.syncNodes();
  assert.equal(api.getState().parts.cardH, 120, "syncNodes measures cardEl.offsetHeight when cardH starts at 0");
});

/* ---------- 2. Map & Globe (Bugs #16, #41) ---------- */

test("Bug #16: playChronicle guards after loop and openDossier cancels routeRun when !routeStop", async () => {
  const mapSrc = read("js/pages/map/map.js");
  const waits = [];
  let stopCalls = 0;
  const playBtn = makeEl("play");
  const code = [
    "let playRun = 0;",
    "const state = { playing: false };",
    "const DATA = { epochs: [{ id: 'y605', year: -605 }, { id: 'y539', year: -539 }] };",
    "const cinematic = false, REDUCE = false;",
    "const yearIndex = () => 1;",
    "const yearOpen = () => true;",
    "const setYear = async () => {};",
    extractBlock(mapSrc, "async function playChronicle()"),
    "function stopPlayback() { globalStop(); state.playing = false; playRun += 1; playBtn.textContent = '▶'; }",
    "({ playChronicle, stopPlayback, state });"
  ].join("\n");
  const api = vm.runInNewContext(code, {
    playBtn,
    Promise,
    setTimeout: (fn) => { waits.push(fn); return waits.length; },
    globalStop: () => { stopCalls += 1; }
  });

  const firstRun = api.playChronicle();
  await tick();
  api.stopPlayback();
  const secondRun = api.playChronicle();
  await tick();
  assert.equal(stopCalls, 1);
  waits[0]();
  await firstRun;
  assert.equal(api.state.playing, true, "stale playChronicle must not stop newer playback");
  assert.equal(stopCalls, 1);
  api.stopPlayback();
  waits[1]();
  await secondRun;

  const renderSrc = read("js/pages/map/map-render.js");
  let routeRun = 5;
  const renderCtx = {
    window: {
      MapMath: { clamp: (v) => v, fillStyle: () => ({}), smoothFeature: (x) => x, haversineKm: () => 0, distanceText: () => "", scrubYearLabel: () => "", yearsComplete: () => 0, scrubPeriod: () => "", worldPx: () => ({ x: 0, y: 0 }) },
      MAP_CHRONICLE: { epochs: [{ id: "y605", title: "Babylon", kicker: "k", scripture: "Dan 2", metal: "gold", studySheet: 2 }], cities: [], events: [], empires: {}, routes: [] },
      matchMedia: () => ({ matches: false }),
      Insights: null
    }
  };
  vm.runInNewContext(renderSrc, renderCtx);
  const rendered = renderCtx.window.MapRender.make({
    bases: makeEl(),
    cancelRoute: () => { routeRun += 1; },
    chapter: makeEl(),
    cinematic: false,
    clampSheetIndex: (x) => x,
    closeDossier: () => {},
    dossier: makeEl("dossier"),
    dossierBodyHtml: (s) => s || "",
    esc: (s) => s,
    initLeaflet: () => {},
    isLessonId: () => false,
    lessonOverlay: () => null,
    loadEl: makeEl(),
    nodeOpen: () => true,
    opts: {},
    playRoute: () => {},
    root: makeEl(),
    scrub: makeEl(),
    scrubPath: [],
    setBeacon: () => {},
    setYear: () => {},
    sheetPack: () => null,
    showMap: () => {},
    start: () => {},
    state: { yearId: "y605", yearGen: 0, overlayOpacity: 1, layers: { borders: true, cities: true, events: true, labels: true, routes: true } },
    stopPlayback: () => {},
    syncGlobe: () => {},
    yearOpen: () => true
  });
  rendered.openDossier({ title: "Route stop", routeStop: true, kind: "event" });
  assert.equal(routeRun, 5, "routeStop: true keeps routeRun alive");
  rendered.openDossier({ title: "Babylon", kind: "city" });
  assert.equal(routeRun, 6, "non-routeStop dossier cancels active routeRun");
});

test("Bug #41 (Map & Globe): showMap & toggle clear globeAsk while importing; globe.setOverlayOpacity updates layers", async () => {
  const mapSrc = read("js/pages/map/map.js");
  assert.match(mapSrc, /if\s*\(typeof globe\.setOverlayOpacity === "function"\)\s*globe\.setOverlayOpacity\(state\.overlayOpacity\);/);
  assert.match(mapSrc, /compare\.addEventListener\("input"[\s\S]*globe\.setOverlayOpacity\(state\.overlayOpacity\)/);

  let finishImport;
  let globeShown = 0;
  const viewBtn = makeEl("view-btn");
  const root = makeEl("root");
  const credit = makeEl("credit");
  const globeStub = { jumpTo() {}, show() { globeShown += 1; }, flyTo() {}, view: () => ({ lat: 32, lon: 44 }), hide() {} };
  const code = [
    "let globeAsk = null, globe = null, mapCredit = 'Sat';",
    "const REDUCE = true, state = { view: 'map', lmap: null };",
    "const ensureGlobe = () => new Promise((r) => { setFinish(() => { globe = globeStub; r(globeStub); }); });",
    "const epochFocus = () => ({ lat: 32, lon: 44 });",
    "const currentEpoch = () => ({ id: 'y605' });",
    "const setViewParam = () => {};",
    "const tileZoom = () => 5;",
    extractBlock(mapSrc, "async function showGlobe(from)"),
    extractBlock(mapSrc, "function showMap(center, zoom)"),
    extractBlock(mapSrc, 'viewBtn.addEventListener("click"') + ");",
    "({ showGlobe, showMap, getAsk: () => globeAsk, state });"
  ].join("\n");
  const api = vm.runInNewContext(code, {
    viewBtn, root, credit, globeStub,
    window: { setTimeout: (fn) => { fn(); return 1; } },
    Promise,
    setFinish: (fn) => { finishImport = fn; }
  });

  const pending1 = api.showGlobe();
  assert.ok(api.getAsk());
  viewBtn.dispatchEvent({ type: "click" });
  assert.equal(api.getAsk(), null);
  finishImport();
  assert.equal(await pending1, false);
  assert.equal(globeShown, 0);

  const pending2 = api.showGlobe();
  assert.ok(api.getAsk());
  api.showMap();
  assert.equal(api.getAsk(), null);
  finishImport();
  assert.equal(await pending2, false);
  assert.equal(globeShown, 0);

  const globeSrc = read("js/pages/map/globe.js");
  assert.match(globeSrc, /setOverlayOpacity:\s*setOverlayOpacity/);
  const globeApi = vm.runInNewContext([
    "let overlayOpacity = 1;",
    "const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));",
    "const fillObj = { visible: true, material: { opacity: 1 } };",
    "const borderObj = { visible: true, material: { opacity: 0.95 } };",
    "const routeMat = { opacity: 0.92 };",
    "const routeGroup = { visible: true, traverse: (fn) => fn({ material: routeMat }) };",
    "const kick = () => {};",
    extractBlock(globeSrc, "function applyOverlayOpacity()"),
    extractBlock(globeSrc, "function setOverlayOpacity(v)"),
    "({ setOverlayOpacity, applyOverlayOpacity, fillObj, borderObj, routeGroup, routeMat });"
  ].join("\n"));
  globeApi.setOverlayOpacity(0.5);
  assert.equal(globeApi.fillObj.material.opacity, 0.5);
  assert.ok(Math.abs(globeApi.borderObj.material.opacity - 0.475) < 1e-9);
  assert.ok(Math.abs(globeApi.routeMat.opacity - 0.46) < 1e-9);
  assert.equal(globeApi.fillObj.visible, true);
  globeApi.setOverlayOpacity(0);
  assert.equal(globeApi.fillObj.visible, false);
  assert.equal(globeApi.borderObj.visible, false);
  assert.equal(globeApi.routeGroup.visible, false);
});

/* ---------- 3. Home Shelf (Bugs #17, #41, #45) ---------- */

test("Bug #17 & #45 (Shelf): Enter/Space requires glCanvas focus, lockExplain on signed-in locked volumes, sittingUrl drops preview=full", () => {
  const shelf = read("js/pages/index/shelf.js");
  const sittingUrl = vm.runInNewContext(extractBlock(shelf, "function sittingUrl(i)") + "\nsittingUrl;");
  assert.equal(sittingUrl(3), "study.html?sheet=3");

  const keyListeners = [];
  const pulled = [];
  const glCanvas = makeEl("gl");
  const otherBtn = makeEl("btn-browse");
  const shelfBody = {
    contains: (el) => el === glCanvas || el === otherBtn,
    classList: { contains: () => false, toggle() {}, add() {}, remove() {} }
  };
  const keyDoc = {
    body: { classList: { contains: () => false } },
    activeElement: otherBtn,
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => { if (ev === "keydown") keyListeners.push(fn); }
  };
  vm.runInNewContext([
    "const $ = (s) => makeEl(s), N = 11;",
    "let selected = -1, view = 'cover', soundOn = true, stageInView = true;",
    "const body = shelfBody;",
    "const api = { focused: () => 2, pull: (i) => pulled.push(i), put() {}, step() {}, setView() {}, focusStep() {} };",
    extractBlock(shelf, "function wireUI()"),
    "wireUI();"
  ].join("\n"), {
    makeEl, shelfBody, glCanvas, pulled,
    document: keyDoc,
    location: { href: "https://example.test/index.html" },
    toast: () => {}, foley: () => {}, openDrawer: () => {}, select: () => {},
    continueIndex: () => 0, enterSitting: () => {}, can: () => true, setLast: () => {}, opensInNewTab: () => false
  });
  let prevented = false;
  keyListeners[0]({ key: "Enter", target: otherBtn, preventDefault: () => { prevented = true; } });
  assert.equal(pulled.length, 0, "Enter on non-canvas button inside shelf-stage must not pull book");
  assert.equal(prevented, false);

  keyDoc.activeElement = glCanvas;
  keyListeners[0]({ key: " ", target: glCanvas, preventDefault: () => { prevented = true; } });
  assert.deepEqual(pulled, [2]);
  assert.equal(prevented, true);

  const els = new Map();
  const q = (s) => (els.has(s) ? els.get(s) : (els.set(s, makeEl(s)), els.get(s)));
  let navTo = null;
  let signed = true;
  const vols = Array.from({ length: 11 }, (_, i) => ({
    i, roman: String(i), cat: "DAN-0" + i, title: "Title " + i, sub: "Sub " + i,
    deck: "Deck", scripture: "Dan " + i, time: "10 min",
    ex: { horizon: "H", binding: "B", epigraph: "E", pillars: ["P1"] }
  }));
  const dossierCtx = {
    q, vols,
    getSigned: () => signed,
    baJourney: {
      lockExplain: (_kind, i) => ({
        title: `Sitting ${i} is still locked`,
        body: "Finish Prologue first.",
        href: "study.html?sheet=0",
        action: "Continue Prologue"
      })
    },
    window: { Cinema: { reduced: true }, SittingPages: loadSittingPages() },
    document: { querySelectorAll: () => [] },
    location: { set href(v) { navTo = v; } },
    setTimeout: () => 1,
    clearTimeout: () => {}
  };
  dossierCtx.window.BAJourney = dossierCtx.baJourney;
  const dApi = vm.runInNewContext([
    "const $ = q, N = 11, REDUCED = false, VOLS = vols, dossier = q('#dossier');",
    "const can = (i) => i === 0, done = () => false, signedIn = () => getSigned(), J = baJourney;",
    "const esc = (s) => s, roman = (n) => String(n), doneCount = () => 0;",
    "const warmSitting = () => {}, setLast = () => {}, handOff = () => {}, hostSittingOpener = () => null;",
    "let swapTimer = 0;",
    extractBlock(shelf, "function sittingUrl(i)"),
    extractBlock(shelf, "function lockTarget(i)"),
    extractBlock(shelf, "function fillDossier(i, instant)"),
    extractBlock(shelf, "function enterSitting(i)"),
    "({ fillDossier, enterSitting });"
  ].join("\n"), dossierCtx);

  dApi.fillDossier(2, true);
  assert.equal(q("#d-go").href, "study.html?sheet=0");
  assert.equal(q("#d-go-text").textContent, "Continue Prologue");
  dApi.enterSitting(2);
  assert.equal(navTo, "study.html?sheet=0");

  signed = false;
  dApi.fillDossier(2, true);
  assert.equal(q("#d-go").href, "sittings/daniel-2.html");
  assert.equal(q("#d-go-text").textContent, "Preview this sitting");
});

test("Bug #17 (Shelf pointers): captures on pointerdown, handles lostpointercapture & window cleanup, dragging clears only at touches.size===0", () => {
  const shelf = read("js/pages/index/shelf.js");
  assert.match(shelf, /glCanvas\.addEventListener\('lostpointercapture', endPointer\)/);
  assert.match(shelf, /window\.addEventListener\('pointerup', endWindowPointer\)/);
  assert.match(shelf, /window\.addEventListener\('pointercancel', endWindowPointer\)/);
  assert.match(shelf, /window\.addEventListener\('blur'/);

  const ptrCanvas = makeEl("gl");
  const ptrWin = makeEl("win");
  const captured = [];
  ptrCanvas.setPointerCapture = (id) => captured.push(id);
  const ptrCode = [
    "let selected = 1, zoom = 1, pinch0 = 0, zoom0 = 1, downAt = null, dragging = false, moved = false, hovered = -1, focusIdx = -1, lastHoverSound = -1;",
    "const touches = new Map(), orbit = { yaw: 0, pitch: 0, vy: 0, vp: 0 }, pointer = { set() {} };",
    "const stageFrac = () => ({ x: 0.5, y: 0.5 }), pick = () => 1, pull = () => {}, put = () => {};",
    "const THREE = { MathUtils: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) } };",
    "const glCanvas = ptrCanvas, window = ptrWin;",
    shelf.slice(shelf.indexOf("glCanvas.addEventListener('pointerdown'"), shelf.indexOf("glCanvas.addEventListener('pointerleave'")),
    "({ touches, getDragging: () => dragging });"
  ].join("\n");
  const ptrApi = vm.runInNewContext(ptrCode, { ptrCanvas, ptrWin });
  ptrCanvas.dispatchEvent({ type: "pointerdown", pointerId: 10, pointerType: "touch", clientX: 10, clientY: 10 });
  ptrCanvas.dispatchEvent({ type: "pointerdown", pointerId: 11, pointerType: "touch", clientX: 50, clientY: 10 });
  assert.deepEqual(captured, [10, 11]);
  assert.equal(ptrApi.getDragging(), true);
  ptrCanvas.dispatchEvent({ type: "pointerup", pointerId: 10, pointerType: "touch", clientX: 10, clientY: 10 });
  assert.equal(ptrApi.touches.size, 1);
  assert.equal(ptrApi.getDragging(), true, "dragging stays true while one finger remains");
  ptrWin.dispatchEvent({ type: "pointerup", pointerId: 11 });
  assert.equal(ptrApi.touches.size, 0);
  assert.equal(ptrApi.getDragging(), false, "window fallback clears touches and dragging");
});

test("Bug #41 (Shelf): Cinema.reduced applies immediately, swapTimer cancels, syncAccess updates ribbon/slip/dossier/tagFor, fullscreen catches rejections", async () => {
  const shelf = read("js/pages/index/shelf.js");
  const els = new Map();
  const q = (s) => (els.has(s) ? els.get(s) : (els.set(s, makeEl(s)), els.get(s)));
  const timers = new Map();
  let nextTid = 1;
  const vols = Array.from({ length: 11 }, (_, i) => ({
    i, roman: String(i), cat: "DAN-0" + i, title: "Title " + i, sub: "Sub " + i,
    deck: "Deck", scripture: "Dan " + i, time: "10 min",
    ex: { horizon: "H", binding: "B", epigraph: "E", pillars: ["P1"] }
  }));
  const dossierCtx = {
    q, vols,
    window: { Cinema: { reduced: true } },
    document: { querySelectorAll: () => [] },
    setTimeout: (fn, ms) => { const id = nextTid++; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { timers.delete(id); }
  };
  const dApi = vm.runInNewContext([
    "const $ = q, N = 11, REDUCED = false, VOLS = vols, dossier = q('#dossier');",
    "const can = () => true, done = () => false, signedIn = () => true, J = null;",
    "const esc = (s) => s, roman = (n) => String(n), doneCount = () => 0, warmSitting = () => {};",
    "let swapTimer = 0;",
    extractBlock(shelf, "function sittingUrl(i)"),
    extractBlock(shelf, "function lockTarget(i)"),
    extractBlock(shelf, "function fillDossier(i, instant)"),
    "({ fillDossier });"
  ].join("\n"), dossierCtx);

  dApi.fillDossier(2, false);
  assert.equal(timers.size, 0, "Cinema.reduced applies immediately without timer");
  assert.equal(q("#d-title").textContent, "Title 2");

  dossierCtx.window.Cinema = null;
  dApi.fillDossier(3, false);
  const firstTid = [...timers.keys()][0];
  dApi.fillDossier(4, false);
  assert.equal(timers.has(firstTid), false, "prior swapTimer cleared");
  assert.equal(timers.size, 1);
  [...timers.values()][0].fn();
  assert.equal(q("#d-title").textContent, "Title 4");

  const books = [
    { i: 0, lockTint: 0.62, ribbon: { visible: false }, slip: { visible: false }, spineMat: { color: { setScalar() {} } }, clothMat: { color: { multiplyScalar() {} } }, hi: { front: { color: { setScalar() {} } }, back: { color: { setScalar() {} } } } },
    { i: 1, lockTint: 0.62, ribbon: { visible: true }, slip: { visible: false }, spineMat: { color: { setScalar() {} } }, clothMat: { color: { multiplyScalar() {} } } }
  ];
  const syncRes = vm.runInNewContext([
    "let tagFor = 1, selected = 0, filledArgs = null;",
    "const getLast = () => 0, can = (i) => i === 0, done = (i) => i === 0;",
    "const fillDossier = (i, inst) => { filledArgs = [i, inst]; };",
    "const noteInput = () => {};",
    extractBlock(shelf, "function syncAccess()"),
    "syncAccess();",
    "({ tagFor, filledArgs });"
  ].join("\n"), { books });
  assert.equal(syncRes.tagFor, -1);
  assert.deepEqual(Array.from(syncRes.filledArgs), [0, true]);
  assert.equal(books[0].ribbon.visible, true);
  assert.equal(books[0].slip.visible, true);
  assert.equal(books[1].ribbon.visible, false);
  assert.equal(books[1].slip.visible, false);

  const btnFull = makeEl("btn-full");
  let unhandled = 0;
  const onUnhandled = () => { unhandled += 1; };
  process.on("unhandledRejection", onUnhandled);
  try {
    const fsEls = { "#btn-full": btnFull };
    const fsDoc = {
      fullscreenElement: null,
      body: { classList: { contains: () => false } },
      activeElement: null,
      querySelectorAll: () => [],
      addEventListener() {}
    };
    vm.runInNewContext([
      "const $ = (s) => fsEls[s] || makeEl(s), N = 11;",
      "let selected = -1, view = 'cover', soundOn = true, stageInView = true;",
      "const body = { contains: () => false, classList: { contains: () => false, toggle() {} }, requestFullscreen: () => Promise.reject(new Error('denied')) };",
      "const api = { focused: () => -1, pull() {}, put() {}, step() {}, setView() {}, focusStep() {} };",
      extractBlock(shelf, "function wireUI()"),
      "wireUI();"
    ].join("\n"), {
      fsEls, makeEl, Promise, document: fsDoc,
      location: { href: "https://example.test/index.html" },
      toast: () => {}, foley: () => {}, openDrawer: () => {}, select: () => {},
      continueIndex: () => 0, enterSitting: () => {}, can: () => true, setLast: () => {}, opensInNewTab: () => false
    });
    btnFull.dispatchEvent({ type: "click" });
    await tick();
    assert.equal(unhandled, 0, "rejected requestFullscreen promise is caught");
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});
