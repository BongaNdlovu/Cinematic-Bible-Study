/* The Shelf of Daniel: the home page's reading room.
   A WebGL bookshelf of the eleven sittings, mounted into #shelf-stage on
   index.html. Data comes from js/content/shelf-data.js (built by
   tools/build-shelf-data.mjs) and progress from BAJourney, so locks and
   completion always match the study desk. */

import { clean, split, cap, num, roman, shade } from '/js/pages/index/shelf-helpers.js';
import { ARCHIVE_EXTRAS, SAMPLE, playShelfFoley } from '/js/pages/index/shelf-data-defaults.js';
import { COVER_ART, loadMotifs } from '/js/pages/index/shelf-textures.js';
import {
  buildRendererAndLights, buildWalnutCase, buildWallPortrait, buildShelfBooks,
  buildShelfProps, buildCandleRig, buildDustAndComposer
} from '/js/pages/index/shelf-room.js';
import { VIEWS, createHiCoverStreamer, createShelfLoop } from '/js/pages/index/shelf-motion.js';

const $ = (s) => document.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const COARSE = matchMedia('(pointer: coarse)').matches;
const LOWQ = COARSE || (navigator.hardwareConcurrency || 8) <= 4;

const SHELF_SRC = window.SHELF_DATA || window.sheetsData;
const DATA = (SHELF_SRC && SHELF_SRC.length) ? SHELF_SRC.slice() : SAMPLE;
const N = DATA.length;
const J = window.BAJourney || null;

function can(i) {
  try {
    if (J && typeof J.previewAllContent === 'function' && J.previewAllContent()) return true;
    if (!signedIn()) return false;
    return J && J.canAccessSheet ? !!J.canAccessSheet(i) : true;
  } catch (e) { return true; }
}
function done(i) { try { return J && J.sheetCompleted ? !!J.sheetCompleted(i) : false; } catch (e) { return false; } }
function esc(t) { return window.SiteCore.escapeHtml(t); }

const VOLS = DATA.map((d, i) => {
  const ex = ARCHIVE_EXTRAS[i % ARCHIVE_EXTRAS.length];
  const t = split(d.title), p = split((d.infographic && d.infographic.title) || d.title), n = num(d.epoch);
  return {
    i, d, ex, n, roman: roman(n), cat: 'DAN-' + String(n).padStart(2, '0'),
    title: t[0], sub: t[1], spineTitle: p[0], epoch: cap(d.epoch),
    scripture: clean(d.scripture), time: clean(d.readTime), deck: clean(d.subtitle)
  };
});

const LS_LAST = 'daniel-shelf:last';
const HANDOFF_KEY = 'baBookOpen';
function getLast() { try { const v = localStorage.getItem(LS_LAST); return v == null ? -1 : Number(v); } catch (e) { return -1; } }
function setLast(i) { try { localStorage.setItem(LS_LAST, String(i)); } catch (e) {} }
function doneCount() { let c = 0; for (let i = 0; i < N; i++) if (done(i)) c++; return c; }
function continueIndex() {
  const last = getLast();
  if (last >= 0 && last < N && !done(last) && can(last)) return last;
  for (let i = 0; i < N; i++) if (can(i) && !done(i)) return i;
  return 0;
}

let soundOn = true;
function foley(type) { if (soundOn) playShelfFoley(type); }

const body = document.getElementById('shelf-stage');
const SHELF_PORTRAIT = 'assets/site/shelf-portrait.jpg';
const stageW = () => body.clientWidth || innerWidth;
const stageH = () => body.clientHeight || innerHeight;
function stageFrac(clientX, clientY) {
  const r = body.getBoundingClientRect();
  return { x: (clientX - r.left) / (r.width || 1), y: (clientY - r.top) / (r.height || 1) };
}
let stageInView = true;
(function followHeader() {
  const sel = body.dataset.offsetFrom, head = sel ? document.querySelector(sel) : null;
  if (!head) return;
  const sync = () => body.style.setProperty("--shelf-nav-h", Math.round(head.getBoundingClientRect().height) + "px");
  sync();
  if (window.ResizeObserver) new ResizeObserver(sync).observe(head); else addEventListener("resize", sync);
})();
const loaderBar = $('#loader-bar'), loaderStatus = $('#loader-status'), glCanvas = $('#gl'), tag = $('#spine-tag'), dossier = $('#dossier');
function setLoader(p, msg) {
  loaderBar.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
  if (msg) loaderStatus.textContent = msg;
}
const nextFrame = () => new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 60); });
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

let selected = -1, view = 'cover', api = null;

function buildChrome() {
  $('#progress-dots').innerHTML = VOLS.map((v) => '<i class="' + (done(v.i) ? 'done' : '') + '"></i>').join('');
  $('#progress-text').textContent = doneCount() + ' / ' + N + ' read';
  const ci = continueIndex(), cv = VOLS[ci], started = doneCount() > 0 || getLast() >= 0;
  $('#continue-text').textContent = (started ? 'Continue · Vol. ' : 'Begin with Vol. ') + cv.roman + ' — ' + cv.title;
  $('#cat-list').innerHTML = VOLS.map((v) => {
    const state = done(v.i) ? 'done' : can(v.i) ? '' : 'locked';
    const label = done(v.i) ? 'Completed' : can(v.i) ? 'Open' : 'Locked';
    return '<li><button class="cat-item" type="button" data-i="' + v.i + '">' +
      '<span class="cat-swatch" style="background:linear-gradient(90deg,' + v.ex.cloth + ',' + shade(v.ex.cloth, 0.25) + ' 45%,' + v.ex.cloth + ')">' + esc(v.roman) + '</span>' +
      '<span class="cat-text"><span class="cat-title">' + esc(v.title) + '</span>' +
      '<span class="cat-meta">' + esc(v.scripture) + ' · ' + esc(v.time) + '</span></span>' +
      '<span class="cat-state ' + state + '" title="' + label + '"></span>' +
      '<span class="sr-only">' + label + '</span></button></li>';
  }).join('');
  $('#cat-foot').textContent = N + ' volumes · ' + doneCount() + ' completed · Daniel Historicist Press';
}

function lockTarget(i) {
  const j = window.BAJourney || J;
  if (signedIn() && j && typeof j.lockExplain === 'function') return j.lockExplain('sheet', i);
  if (window.SittingPages) return { title: '', body: '', href: window.SittingPages.previewPath(i), action: 'Preview this sitting' };
  return {
    title: '', body: '',
    href: 'account.html?next=' + encodeURIComponent('study.html?sheet=' + i),
    action: 'Sign in to unlock'
  };
}

let swapTimer = 0;

function fillDossier(i, instant) {
  clearTimeout(swapTimer);
  swapTimer = 0;
  const v = VOLS[i], ok = can(i), dn = done(i), lock = ok ? null : lockTarget(i);
  const apply = () => {
    $('#d-meta').textContent = 'Vol. ' + v.roman + ' · Cat. ' + v.cat;
    const badge = $('#d-badge');
    badge.className = 'badge' + (dn ? ' completed' : ok ? '' : ' locked');
    badge.textContent = dn ? 'Completed' : ok ? 'Open sitting' : 'Locked';
    $('#d-title').textContent = v.title;
    $('#d-sub').textContent = v.sub || v.ex.horizon;
    $('#d-deck').textContent = v.deck;
    $('#d-epigraph').textContent = v.ex.epigraph;
    $('#d-ref').textContent = v.scripture;
    $('#d-time').textContent = v.time;
    $('#d-horizon').textContent = v.ex.horizon;
    $('#d-binding').textContent = v.ex.binding;
    $('#d-contents').innerHTML = v.ex.pillars.map((p, k) => '<li><b>' + roman(k + 1) + '.</b><span>' + esc(p) + '</span></li>').join('');
    const go = $('#d-go');
    go.href = ok ? sittingUrl(i) : lock.href;
    if (lock && (lock.title || lock.body)) go.title = [lock.title, lock.body].filter(Boolean).join(' — ');
    else go.removeAttribute('title');
    if (ok) warmSitting(i);
    $('#d-go-text').textContent = ok ? (dn ? 'Reopen the sitting' : 'Enter the sitting') : (lock.action || 'Continue');
    $('#d-journey').innerHTML = VOLS.map((w) => '<button type="button" data-i="' + w.i + '" class="' +
      (w.i === i ? 'current' : done(w.i) ? 'done' : can(w.i) ? '' : 'locked') + '" title="Vol. ' + esc(w.roman) + ' — ' + esc(w.title) + '" aria-label="Go to volume ' + esc(w.roman) + '"></button>').join('');
    $('#d-journey-text').textContent = doneCount() + ' of ' + N + ' completed';
    const pv = VOLS[(i - 1 + N) % N], nv = VOLS[(i + 1) % N];
    $('#d-prev-t').textContent = 'Vol. ' + pv.roman + ' · ' + pv.title;
    $('#d-next-t').textContent = 'Vol. ' + nv.roman + ' · ' + nv.title;
    $('#d-count').textContent = (i + 1) + ' / ' + N;
    document.querySelectorAll('.cat-item').forEach((el) => el.classList.toggle('current', Number(el.dataset.i) === i));
    dossier.classList.remove('sh-swap');
  };
  const reduced = REDUCED || !!(window.Cinema && window.Cinema.reduced);
  if (instant || reduced) apply();
  else if (window.Cinema && typeof window.Cinema.swap === 'function') {
    window.Cinema.swap(apply, dossier.querySelector('.dossier-body') || dossier);
  } else {
    dossier.classList.add('sh-swap');
    swapTimer = setTimeout(() => { swapTimer = 0; apply(); }, 240);
  }
}

function setViewUI(v) {
  document.querySelectorAll('.view-btn[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  $('#d-open').textContent = v === 'open' ? 'Close the boards' : 'Open the boards';
}
function openDrawer(on) {
  body.classList.toggle('is-drawer', on);
  $('#btn-catalogue').setAttribute('aria-expanded', String(on));
  if (on) setTimeout(() => { const c = document.querySelector('.cat-item.current') || document.querySelector('.cat-item'); if (c) c.focus({ preventScroll: true }); }, 350);
}
function hostSittingOpener() { return typeof window.openSittingFromPortal === 'function' ? window.openSittingFromPortal : null; }
function opensInNewTab(e) { return e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1; }
function sittingUrl(i) { return 'study.html?sheet=' + i; }

function handOff(i) {
  const v = VOLS[i];
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({
      sheet: i, t: Date.now(), roman: v.roman, title: v.title, sub: v.sub,
      art: COVER_ART[i] || '', epoch: v.epoch, scripture: v.scripture, cloth: v.ex.cloth, marble: v.ex.marble
    }));
  } catch (e) {}
}

let warmedSitting = -1, warmedDesk = false;
function warmDesk() {
  if (warmedDesk) return;
  warmedDesk = true;
  const conn = navigator.connection;
  if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
  idle(() => {
    fetch('study.html', { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : '')).then((html) => {
      const seen = new Set(), re = /<(?:script[^>]*\ssrc|link[^>]*rel="stylesheet"[^>]*\shref)="([^"]+)"/g;
      let m;
      while ((m = re.exec(html))) {
        const url = m[1];
        if (/^(?:[a-z]+:)?\/\//i.test(url) || seen.has(url)) continue;
        seen.add(url);
        const link = document.createElement('link'); link.rel = 'prefetch'; link.href = url; document.head.appendChild(link);
      }
    }).catch(() => {});
  }, { timeout: 4000 });
}

function warmSitting(i) {
  if (i === warmedSitting || !can(i)) return;
  warmedSitting = i;
  warmDesk();
  const old = document.getElementById('sitting-prefetch');
  if (old) old.remove();
  const link = document.createElement('link');
  link.id = 'sitting-prefetch'; link.rel = 'prefetch'; link.href = sittingUrl(i);
  document.head.appendChild(link);
}

function enterSitting(i) {
  if (!can(i)) { location.href = lockTarget(i).href; return; }
  setLast(i);
  const openInPlace = hostSittingOpener();
  if (openInPlace) { if (api && selected >= 0) api.put(); openInPlace(i); return; }
  handOff(i);
  location.href = sittingUrl(i);
}

function select(i) {
  if (i < 0 || i >= N) return;
  openDrawer(false);
  if (!api) { enterSitting(i); return; }
  api.pull(i);
}

function wireUI() {
  $('#btn-catalogue').addEventListener('click', () => openDrawer(!body.classList.contains('is-drawer')));
  $('#btn-browse').addEventListener('click', () => openDrawer(true));
  $('#cat-close').addEventListener('click', () => openDrawer(false));
  $('#scrim').addEventListener('click', () => openDrawer(false));
  $('#cat-list').addEventListener('click', (e) => { const b = e.target.closest('.cat-item'); if (b) select(Number(b.dataset.i)); });
  $('#btn-continue').addEventListener('click', () => select(continueIndex()));
  $('#d-journey').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) select(Number(b.dataset.i)); });
  $('#d-prev').addEventListener('click', () => api && api.step(-1));
  $('#d-next').addEventListener('click', () => api && api.step(1));
  $('#d-open').addEventListener('click', () => api && api.setView(view === 'open' ? 'cover' : 'open'));
  $('#d-go').addEventListener('click', (e) => {
    if (selected < 0) return;
    if (opensInNewTab(e)) { if (can(selected)) setLast(selected); return; }
    e.preventDefault(); enterSitting(selected);
  });
  $('#d-link').addEventListener('click', async () => {
    const url = location.href.split('#')[0] + '#volume-' + selected;
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { toast('Copy failed'); }
  });
  document.querySelectorAll('.view-btn[data-view]').forEach((b) => b.addEventListener('click', () => api && api.setView(b.dataset.view)));
  $('#hud-shelf').addEventListener('click', () => api && api.put());

  const sb = $('#btn-sound');
  const toggleSound = () => {
    soundOn = !soundOn;
    sb.setAttribute('aria-pressed', String(soundOn));
    $('#sound-label').textContent = soundOn ? 'Foley on' : 'Muted';
    $('#sound-icon').textContent = soundOn ? '♦' : '◇';
    if (soundOn) foley('hover');
  };
  sb.addEventListener('click', toggleSound);
  $('#btn-full').addEventListener('click', () => {
    try {
      const p = document.fullscreenElement
        ? (document.exitFullscreen ? document.exitFullscreen() : null)
        : (body.requestFullscreen ? body.requestFullscreen() : null);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {}
  });

  document.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('onboard-open')) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const focusInside = body.contains(document.activeElement) && document.activeElement !== document.body;
    if (!stageInView && !focusInside) return;
    const k = e.key;
    if (k === 'Escape') {
      if (body.classList.contains('is-drawer')) { openDrawer(false); return; }
      if (api && selected >= 0) api.put();
      return;
    }
    if (k === 'c' || k === 'C') { openDrawer(!body.classList.contains('is-drawer')); return; }
    if (k === 'm' || k === 'M') { toggleSound(); return; }
    if (!api || body.classList.contains('is-drawer')) return;
    if (selected >= 0) {
      if (k === 'ArrowRight') { e.preventDefault(); api.step(1); }
      else if (k === 'ArrowLeft') { e.preventDefault(); api.step(-1); }
      else if (k === 'o' || k === 'O') api.setView(view === 'open' ? 'cover' : 'open');
      else if (k === 'f' || k === 'F') api.setView(view === 'back' ? 'cover' : 'back');
      else if (k === 's' || k === 'S') api.setView('spine');
      else if (k >= '1' && k <= '5') api.setView(['cover', 'open', 'spine', 'back', 'edges'][Number(k) - 1]);
    } else {
      if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); api.focusStep(k === 'ArrowRight' ? 1 : -1); }
      else if ((k === 'Enter' || k === ' ') && document.activeElement === glCanvas) { if (api.focused() >= 0) { e.preventDefault(); api.pull(api.focused()); } }
    }
  });
}

async function startRoom() {
  const [THREE, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }] = await Promise.all([
    import('three'),
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
    import('three/addons/postprocessing/ShaderPass.js')
  ]);
  setLoader(0.18, 'Setting the type…');
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const _e = new THREE.Euler(), _q = new Q(), _v = new V3(), _w = new V3();

  const base = buildRendererAndLights(THREE, glCanvas, stageW, stageH, LOWQ);
  const { renderer, DPR, scene, camera, tex, ormPair, weaveCanvas, weaveTex, hemi, lamp, candle, key, glint, rim } = base;

  setLoader(0.26, 'Laying the walnut…');
  await nextFrame();
  const { woodMat, brass, brassDark } = buildWalnutCase(THREE, scene, tex);
  const picLight = await buildWallPortrait(THREE, scene, tex, weaveCanvas, brass, brassDark, SHELF_PORTRAIT);

  const isMobile = () => stageW() < 820 || stageH() > stageW() * 1.05;
  const layout = () => isMobile() ? { frac: 0.29, sx: 0, sy: 0.53, openScale: 1.28 } : { frac: 0.64, sx: -0.4, sy: 0.03, openScale: 1.1 };
  const tanV = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  function shelfPose(b, outPos, outQuat) {
    const yaw = Math.PI / 2 + b.yawJ - b.hover * 0.13, roll = b.lean + b.rollJ;
    _e.set(0, yaw, roll, 'ZYX'); outQuat.setFromEuler(_e);
    _v.set(0, b.H / 2, 0).applyQuaternion(outQuat);
    outPos.set(b.x, Math.abs(Math.sin(roll)) * b.T * 0.5 + b.hover * 0.5, b.zc + b.hover * 3.4).add(_v);
  }

  const { books, hitboxes, booksW, foreMat } = await buildShelfBooks(THREE, scene, {
    VOLS, LOWQ, tex, ormPair, weaveTex, can, done, getLast, shelfPose, setLoader, nextFrame
  });
  buildShelfProps(THREE, scene, { booksW, woodMat, brass, brassDark, weaveTex, foreMat, tex, ormPair });
  const candleRig = buildCandleRig(THREE, scene, tex, booksW, LOWQ);
  const { DUST, dustGeo, dVel, composer, shimmer } = buildDustAndComposer(
    THREE, scene, camera, renderer, { EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass },
    tex, stageW, stageH, DPR, LOWQ, REDUCED
  );

  const fwd = new V3(), right = new V3(), up = new V3();
  let zoom = 1;
  const orbit = { yaw: 0, pitch: 0, vy: 0, vp: 0 }, tilt = { yaw: 0, pitch: 0 };
  const bookDistance = (b) => { const L = layout(); let D = b.H / (L.frac * 2 * tanV()); if (view === 'open') D *= L.openScale; return D / zoom; };
  function presentPose(b, outPos, outQuat, t) {
    const L = layout(); camera.getWorldDirection(fwd); right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    const tv = tanV(), th = tv * camera.aspect, D = Math.min(bookDistance(b), camera.position.z - 14), z = Math.min(1, zoom);
    outPos.copy(camera.position).addScaledVector(fwd, D).addScaledVector(right, L.sx * z * D * th).addScaledVector(up, L.sy * D * tv + (REDUCED ? 0 : Math.sin(t * 0.7) * 0.12));
    if (view === 'open') outPos.addScaledVector(right, b.W * 0.62);
    const vv = VIEWS[view]; _e.set(vv.pitch + orbit.pitch + tilt.pitch, vv.yaw + orbit.yaw + tilt.yaw, 0, 'XYZ'); _q.setFromEuler(_e);
    outQuat.copy(camera.quaternion).multiply(_q);
  }
  const cam = { pos: new V3(), look: new V3(), tPos: new V3(), tLook: new V3() };
  function shelfCam(outPos, outLook) {
    const mob = isMobile(), tv = tanV(), th = tv * camera.aspect, Wv = mob ? booksW + 7 : booksW + 30;
    const D = Math.max((Wv / 2) / th, (mob ? 27 : 27.5) / tv), aimY = 12.5 + (mob ? 0.28 : 0.37) * D * tv, cx = mob ? 0 : 3;
    outPos.set(cx, aimY + D * 0.06, D); outLook.set(cx, aimY, -10);
  }
  function presentCam(outPos, outLook) {
    shelfCam(outPos, outLook);
    const z = Math.max(outPos.z * 0.9, bookDistance(books[selected]) * Math.max(1, zoom) + 18);
    outPos.set(outPos.x, 15.5, z); outLook.set(outPos.x, 14.5, -10);
  }

  const hi = createHiCoverStreamer(THREE, { renderer, scene, camera, composer, books, key, glint, rim, tex, ormPair, LOWQ, getSelected: () => selected });
  const prefetch = (i) => { if (i >= 0 && i < N && !books[i].hi) hi.scheduleHi(books[i], false); };

  let hovered = -1, focusIdx = -1, lastHoverSound = -1, lastInput = performance.now();
  const clock = new THREE.Clock();
  let running = true, rafId = 0, tabVisible = !document.hidden, pendingDt = 0;
  function noteInput() { lastInput = performance.now(); if (running && !rafId) { clock.getDelta(); loop(); } }
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown']) document.addEventListener(ev, noteInput, { capture: true, passive: true });
  const pointer = new THREE.Vector2(0, 0), pointerS = new THREE.Vector2(0, 0), ray = new THREE.Raycaster();
  const introLen = REDUCED ? 0.6 : 3.4;
  let downAt = null, dragging = false, moved = false, pinch0 = 0, zoom0 = 1;
  const touches = new Map();

  function pick(clientX, clientY) {
    const f = stageFrac(clientX, clientY);
    ray.setFromCamera({ x: f.x * 2 - 1, y: -f.y * 2 + 1 }, camera);
    const hits = ray.intersectObjects(hitboxes, false);
    return hits.length ? hits[0].object.userData.index : -1;
  }
  const tagMeta = $('#tag-meta'), tagTitle = $('#tag-title'), tagSub = $('#tag-sub');
  let tagFor = -1;
  function hideTag() { tag.classList.remove('visible'); body.classList.remove('is-hovering'); tagFor = -1; }
  function updateTag(intro) {
    const i = selected < 0 && intro >= introLen * 0.8 && !body.classList.contains('is-drawer') ? hovered : -1;
    if (i < 0) { if (tagFor >= 0) hideTag(); return; }
    const b = books[i];
    if (tagFor !== i) {
      const v = b.v;
      tagMeta.textContent = 'Vol. ' + v.roman + (done(i) ? ' · Completed' : can(i) ? '' : ' · Locked');
      tagTitle.textContent = v.title; tagSub.textContent = v.scripture + ' · ' + v.time;
      tagFor = i; tag.classList.add('visible'); body.classList.add('is-hovering');
    }
    _w.set(b.root.position.x, b.H + 3.2, b.root.position.z + b.W * 0.5).project(camera);
    tag.style.left = ((_w.x + 1) / 2) * stageW() + 'px'; tag.style.top = ((1 - _w.y) / 2) * stageH() + 'px';
  }

  function sendBack(i) { const b = books[i]; b.seq = { type: 'return', t: 0, from: { pos: b.pos.clone(), quat: b.quat.clone() } }; b.mode = 'seq'; }
  function pull(i) {
    if (i === selected) return;
    noteInput();
    if (selected >= 0) sendBack(selected);
    selected = i; focusIdx = i;
    const b = books[i];
    hi.scheduleHi(b, true); prefetch(i + 1); prefetch(i - 1);
    view = 'cover'; zoom = 1; orbit.yaw = orbit.pitch = orbit.vy = orbit.vp = 0; setViewUI(view);
    b.seq = { type: 'pull', t: 0, from: { pos: b.pos.clone(), quat: b.quat.clone() } }; b.mode = 'seq';
    candleRig.gust = 1;
    const first = !body.classList.contains('is-open'); body.classList.add('is-open');
    fillDossier(i, first); hideTag(); foley('pull');
    try { history.replaceState(null, '', '#volume-' + i); } catch (e) {}
  }
  function put() {
    if (selected < 0) return;
    clearTimeout(swapTimer); swapTimer = 0; noteInput(); sendBack(selected);
    candleRig.gust = 0.8; foley('return'); focusIdx = selected; selected = -1;
    body.classList.remove('is-open');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  function step(d) { pull(((selected < 0 ? focusIdx : selected) + d + N) % N); }
  function setView(v) {
    if (selected < 0 || !VIEWS[v]) return;
    if (v === view) v = 'cover';
    const wasOpen = view === 'open';
    view = v; zoom = 1; orbit.yaw = orbit.pitch = orbit.vy = orbit.vp = 0; setViewUI(view);
    foley(v === 'open' ? 'open' : wasOpen ? 'close' : 'turn');
  }
  function focusStep(d) {
    focusIdx = focusIdx < 0 ? (d > 0 ? 0 : N - 1) : (focusIdx + d + N) % N;
    hovered = focusIdx; foley('hover'); prefetch(focusIdx);
  }

  glCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (glCanvas.setPointerCapture) { try { glCanvas.setPointerCapture(e.pointerId); } catch (err) {} }
    if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; }
    downAt = { x: e.clientX, y: e.clientY }; moved = touches.size > 1;
    if (selected >= 0) { dragging = true; orbit.vy = orbit.vp = 0; glCanvas.classList.add('is-grabbing'); }
  });
  glCanvas.addEventListener('pointermove', (e) => {
    const pf = stageFrac(e.clientX, e.clientY); pointer.set(pf.x * 2 - 1, -pf.y * 2 + 1);
    const prev = touches.get(e.pointerId); if (prev) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && selected >= 0) {
      const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) zoom = THREE.MathUtils.clamp(zoom0 * (d / pinch0), 0.8, 2.2);
      moved = true; return;
    }
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) moved = true;
    if (dragging && prev) {
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      orbit.yaw += dx * 0.0085; orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + dy * 0.006, -0.9, 0.9);
      orbit.vy = dx * 0.0085; orbit.vp = dy * 0.006; return;
    }
    if (e.pointerType === 'mouse') {
      const h = pick(e.clientX, e.clientY);
      if (selected < 0 && h !== hovered) {
        hovered = h;
        if (h >= 0) { focusIdx = h; if (lastHoverSound !== h) foley('hover'); lastHoverSound = h; prefetch(h); prefetch(h - 1); prefetch(h + 1); }
      }
      glCanvas.classList.toggle('is-pointer', h >= 0 && h !== selected);
      glCanvas.classList.toggle('is-grab', selected >= 0 && (h === selected || h < 0));
    }
  });
  const endPointer = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch0 = 0;
    if (downAt && !moved && e.type === 'pointerup') {
      const h = pick(e.clientX, e.clientY);
      if (h >= 0 && h !== selected) pull(h);
      else if (h < 0 && selected >= 0) put();
    }
    if (touches.size === 0) {
      if (dragging) { dragging = false; glCanvas.classList.remove('is-grabbing'); }
      downAt = null;
    }
  };
  const endWindowPointer = (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch0 = 0;
    if (touches.size === 0) {
      if (dragging) { dragging = false; glCanvas.classList.remove('is-grabbing'); }
      downAt = null;
    }
  };
  glCanvas.addEventListener('pointerup', endPointer);
  glCanvas.addEventListener('pointercancel', endPointer);
  glCanvas.addEventListener('lostpointercapture', endPointer);
  window.addEventListener('pointerup', endWindowPointer);
  window.addEventListener('pointercancel', endWindowPointer);
  window.addEventListener('blur', () => {
    touches.clear(); pinch0 = 0;
    if (dragging) { dragging = false; glCanvas.classList.remove('is-grabbing'); }
    downAt = null;
  });
  glCanvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && selected < 0) hovered = -1; });
  glCanvas.addEventListener('dblclick', () => { if (selected >= 0) setView(view === 'open' ? 'cover' : 'open'); });
  glCanvas.addEventListener('wheel', (e) => {
    if (selected < 0) return;
    e.preventDefault(); zoom = THREE.MathUtils.clamp(zoom * Math.exp(-e.deltaY * 0.0012), 0.8, 2.2);
  }, { passive: false });

  function onResize() {
    camera.aspect = stageW() / stageH(); camera.updateProjectionMatrix();
    renderer.setSize(stageW(), stageH(), false); if (composer) composer.setSize(stageW(), stageH());
  }
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(body); else addEventListener('resize', onResize);
  onResize();

  const requestShadows = (light) => { if (!light.castShadow) return; light.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; };
  const motion = createShelfLoop(THREE, {
    renderer, composer, shimmer, camera, books, cam, pointer, pointerS, orbit, tilt, fwd, right, up,
    lamp, hemi, candle, key, glint, rim, candleRig, picLight, DUST, dustGeo, dVel, DPR, REDUCED, COARSE,
    body, stageW, stageH, introLen, shelfPose, presentPose, shelfCam, presentCam, requestShadows, updateTag,
    getSelected: () => selected, getDragging: () => dragging, getView: () => view, getHovered: () => hovered
  });

  shelfCam(cam.tPos, cam.tLook);
  cam.pos.copy(cam.tPos).add(new V3(-4, -5, 34)); cam.look.copy(cam.tLook).add(new V3(0, -3, 0));
  const render = () => { if (composer) composer.render(); else renderer.render(scene, camera); };
  const redrawIfIdle = () => { if (running && !rafId) render(); };
  if (window.ResizeObserver) new ResizeObserver(redrawIfIdle).observe(body); else addEventListener('resize', redrawIfIdle);
  function syncRunning() {
    const next = tabVisible && stageInView;
    if (next === running) return;
    running = next; cancelAnimationFrame(rafId);
    if (running) { clock.getDelta(); loop(); }
  }
  document.addEventListener('visibilitychange', () => { tabVisible = !document.hidden; syncRunning(); });
  if (window.IntersectionObserver) {
    new IntersectionObserver((entries) => { stageInView = entries.some((en) => en.isIntersecting); syncRunning(); }, { threshold: 0.05 }).observe(body);
  }
  const isIdle = () => motion.isSettled() && selected < 0 && !hi.hasJobs() && !document.hidden && !books.some((b) => b.mode === 'seq') && performance.now() - lastInput > 4000;
  function loop() {
    if (!running) { rafId = 0; return; }
    const raw = clock.getDelta();
    if (window.__shelf && window.__shelf.frozen) { rafId = requestAnimationFrame(loop); return; }
    motion.governor(raw);
    if (REDUCED && isIdle()) { rafId = 0; return; }
    rafId = requestAnimationFrame(loop);
    pendingDt += Math.min(raw, 0.05); const dt = pendingDt; pendingDt = 0;
    motion.update(dt); render(); hi.pumpHi();
  }

  setLoader(1, 'Lighting the lamp…');
  await nextFrame();
  key.visible = glint.visible = rim.visible = false;
  requestShadows(lamp); requestShadows(candleRig.light);
  render(); loop();
  setTimeout(hi.warmPulledLights, 3600);

  function syncAccess() {
    const last = getLast();
    for (const b of books) {
      if (b.ribbon) b.ribbon.visible = last === b.i;
      if (b.slip) b.slip.visible = done(b.i);
      const lockShade = can(b.i) ? 1 : 0.62;
      if (lockShade === b.lockTint) continue;
      b.spineMat.color.setScalar(lockShade);
      b.clothMat.color.multiplyScalar(lockShade / b.lockTint);
      if (b.hi) { b.hi.front.color.setScalar(lockShade); b.hi.back.color.setScalar(lockShade); }
      b.lockTint = lockShade;
    }
    tagFor = -1;
    if (selected >= 0) fillDossier(selected, true);
    noteInput();
  }
  api = { pull, put, step, setView: (v) => setView(v), focusStep, focused: () => focusIdx, syncAccess };
  syncAccess();
  window.__shelf = {
    books, camera, scene, renderer, api,
    state: () => ({ running, stageInView, tabVisible, rafId, dpr: motion.getDpr() }),
    advance(sec) { for (let k = 0; k < sec * 60; k++) { motion.update(1 / 60); hi.pumpHi(); } render(); }
  };
  setTimeout(() => { prefetch(continueIndex()); }, 1800);
  return {
    deepLink() {
      const m = /#volume-(\d+)/.exec(location.hash);
      if (m && Number(m[1]) < N) setTimeout(() => pull(Number(m[1])), REDUCED ? 200 : 2200);
    }
  };
}

async function loadFonts() {
  const specs = ['600 48px Cinzel', '500 48px Cinzel', '400 48px Newsreader', 'italic 400 48px Newsreader', 'italic 500 48px Newsreader', '500 24px "JetBrains Mono"'];
  try { await Promise.race([Promise.all(specs.map((s) => document.fonts.load(s))), new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
}
function fallback(msg) { console.warn('[shelf] 3D unavailable:', msg); body.classList.add('no-gl', 'is-ready', 'is-drawer'); body.classList.remove('is-loading'); }
function whenShown(el) {
  return new Promise((resolve) => {
    if (!window.IntersectionObserver) { resolve(); return; }
    const io = new IntersectionObserver((entries) => { if (entries.some((en) => en.isIntersecting)) { io.disconnect(); resolve(); } });
    io.observe(el);
  });
}
function watchForRefresh() {
  let wasShown = true;
  if (window.IntersectionObserver) {
    new IntersectionObserver((entries) => {
      const shown = entries.some((en) => en.isIntersecting);
      if (shown && !wasShown) buildChrome();
      wasShown = shown;
    }).observe(body);
  }
  const refreshAccess = () => { buildChrome(); if (api) api.syncAccess(); else if (selected >= 0) fillDossier(selected, true); };
  const auth = window.ScrollAuth;
  if (auth && typeof auth.ready === 'function') auth.ready().then(refreshAccess, () => {});
  if (auth && typeof auth.onChange === 'function') auth.onChange(refreshAccess);
  window.addEventListener('ba-progress-synced', refreshAccess);
}

const INVITE_AUTH_WAIT_MS = 4000;
function invitedSitting() {
  try { const raw = new URLSearchParams(location.search).get('s'); const n = raw === null || raw === '' ? NaN : Number(raw); return Number.isInteger(n) && n >= 0 && n < N ? n : -1; } catch (e) { return -1; }
}
function signedIn() { return window.SiteCore.signedIn(); }
function afterDomReady() {
  return new Promise((resolve) => {
    const next = () => setTimeout(resolve, 0);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', next, { once: true }); else next();
  });
}
async function answerInvite() {
  const i = invitedSitting();
  if (i < 0) return;
  await afterDomReady();
  try { const u = new URL(location.href); u.searchParams.delete('s'); history.replaceState(null, '', u.pathname + u.search + '#volume-' + i); } catch (e) {}
  const auth = window.ScrollAuth;
  const ready = auth && typeof auth.ready === 'function' ? Promise.resolve(auth.ready()).catch(() => {}) : Promise.resolve();
  await Promise.race([ready, new Promise((r) => setTimeout(r, INVITE_AUTH_WAIT_MS))]);
  if (can(i) || !signedIn()) enterSitting(i); else location.href = 'study.html?sheet=' + i;
}

(async function boot() {
  const modulesReady = Promise.all([
    import('three'), import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'), import('three/addons/postprocessing/ShaderPass.js')
  ]);
  answerInvite(); buildChrome(); wireUI(); watchForRefresh();
  setLoader(0.06, 'Opening the reading room…');
  try {
    const authKnown = window.ScrollAuth && typeof window.ScrollAuth.ready === 'function' ? Promise.resolve(window.ScrollAuth.ready()).catch(() => {}) : Promise.resolve();
    await Promise.all([whenShown(body), loadFonts(), loadMotifs(VOLS), modulesReady, authKnown]);
    const room = await startRoom();
    body.classList.remove('is-loading'); body.classList.add('is-ready');
    room.deepLink();
  } catch (e) { console.error(e); fallback(e && e.message); }
})();
