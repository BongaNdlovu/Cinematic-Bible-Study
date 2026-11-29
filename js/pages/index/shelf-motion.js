import { ensureCoverArt, artPending, paintFront, paintBack, paintEndpaper, paintTitlePage } from '/js/pages/index/shelf-textures.js';

export const VIEWS = {
  cover: { yaw: 0.24, pitch: 0.05, open: 0 },
  open: { yaw: -0.06, pitch: 0.08, open: 1 },
  spine: { yaw: Math.PI / 2 - 0.12, pitch: 0.04, open: 0 },
  back: { yaw: Math.PI - 0.2, pitch: 0.05, open: 0 },
  edges: { yaw: -0.78, pitch: 0.72, open: 0 }
};

const PULL = { A: 0.24, B: 0.8 }, RET = { A: 0.42, B: 0.3 };
const out3 = (t) => 1 - Math.pow(1 - t, 3);
const bez = (out, a, c, b, t) => out.set(
  (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
  (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
  (1 - t) * (1 - t) * a.z + 2 * (1 - t) * t * c.z + t * t * b.z
);

export function createHiCoverStreamer(THREE, deps) {
  const { renderer, scene, camera, composer, books, key, glint, rim, tex, ormPair, LOWQ, getSelected } = deps;
  const PXC = LOWQ ? 40 : 64, HI_CAP = LOWQ ? 3 : 6;
  const hiOrder = [], hiJobs = [];
  let hiWarmed = false;

  const touchHi = (b) => { const k = hiOrder.indexOf(b); if (k >= 0) hiOrder.splice(k, 1); hiOrder.push(b); };
  const dropHi = (b) => {
    if (!b.hi) return;
    b.front.material[4] = b.clothMat; b.front.material[5] = b.paperMat;
    b.back.material[5] = b.clothMat; b.back.material[4] = b.paperMat;
    b.pages.material[4] = b.paperMat;
    for (const m of Object.values(b.hi)) {
      for (const k of ['map', 'roughnessMap', 'metalnessMap', 'bumpMap']) {
        if (m[k] && m[k] !== (k === 'metalnessMap' ? m.roughnessMap : null)) m[k].dispose();
      }
      m.dispose();
    }
    b.hi = null;
  };
  const warmPulledLights = () => {
    const show = [key.visible, glint.visible, rim.visible], target = renderer.getRenderTarget();
    key.visible = glint.visible = rim.visible = true;
    if (composer) renderer.setRenderTarget(composer.readBuffer);
    let pending = null;
    try { pending = renderer.compileAsync(scene, camera); } catch (e) {}
    renderer.setRenderTarget(target);
    key.visible = show[0]; glint.visible = show[1]; rim.visible = show[2];
    if (pending && pending.catch) pending.catch(() => {});
  };
  function* hiSteps(b) {
    const v = b.v, cw = Math.round(b.W * PXC), ch = Math.round(b.H * PXC);
    ensureCoverArt(v.i);
    const artWait = performance.now() + 8000;
    while (artPending(v.i) && performance.now() < artWait) yield;
    const f = paintFront(v, cw, ch); yield;
    const bk = paintBack(v, Math.round(cw * 0.8), Math.round(ch * 0.8)); yield;
    const e1 = paintEndpaper(v, Math.round(cw * 0.8), Math.round(ch * 0.8), 'right', true); yield;
    const e2 = paintEndpaper(v, Math.round(cw * 0.5), Math.round(ch * 0.5), 'left', false); yield;
    const tp = paintTitlePage(v, Math.round(cw * 0.8), Math.round(ch * 0.8)); yield;
    const sheen = b.clothMat.sheenColor;
    const mkFoil = (s) => new THREE.MeshPhysicalMaterial({
      map: tex(s.col, true), ...ormPair(s.orm), bumpMap: tex(s.bump), bumpScale: 0.9, roughness: 1, metalness: 1, sheen: 0.3, sheenRoughness: 0.75, sheenColor: sheen
    });
    const hi = {
      front: mkFoil(f), back: mkFoil(bk),
      endF: new THREE.MeshStandardMaterial({ map: tex(e1, true), roughness: 0.82 }),
      endB: new THREE.MeshStandardMaterial({ map: tex(e2, true), roughness: 0.82 }),
      title: new THREE.MeshStandardMaterial({ map: tex(tp, true), roughness: 0.94 })
    };
    yield;
    for (const m of Object.values(hi)) {
      for (const k of ['map', 'roughnessMap', 'metalnessMap', 'bumpMap']) if (m[k]) { renderer.initTexture(m[k]); yield; }
    }
    for (const k of ['front', 'back']) hi[k].color.setScalar(b.lockTint);
    b.front.material[4] = hi.front; b.front.material[5] = hi.endF;
    b.back.material[5] = hi.back; b.back.material[4] = hi.endB; b.pages.material[4] = hi.title; b.hi = hi;
    if (!hiWarmed) { hiWarmed = true; warmPulledLights(); }
    hiOrder.push(b);
    while (hiOrder.length > HI_CAP) {
      const old = hiOrder.find((o) => o.i !== getSelected() && o.mode === 'shelf');
      if (!old) break;
      hiOrder.splice(hiOrder.indexOf(old), 1); dropHi(old);
    }
  }
  const scheduleHi = (b, urgent) => {
    if (b.hi) { touchHi(b); return; }
    const k = hiJobs.findIndex((j) => j.b === b);
    if (k >= 0) { if (urgent && k > 0) hiJobs.unshift(hiJobs.splice(k, 1)[0]); return; }
    const job = { b, gen: hiSteps(b) };
    if (urgent) hiJobs.unshift(job); else hiJobs.push(job);
  };
  const pumpHi = () => {
    if (!hiJobs.length) return;
    const sel = getSelected(), sq = sel >= 0 ? books[sel].seq : null;
    const burst = !!sq && sq.type === 'pull' && sq.t < (PULL.A + PULL.B) / 2 && hiJobs[0].b === books[sel];
    for (let s = 0, n = burst ? 2 : 1; s < n && hiJobs.length; s++) {
      const job = hiJobs[0];
      if (job.b.hi) { hiJobs.shift(); continue; }
      let r;
      try { r = job.gen.next(); } catch (e) { hiJobs.shift(); console.warn('[shelf] cover build failed', e); continue; }
      if (r.done) hiJobs.shift();
    }
  };
  return { scheduleHi, pumpHi, warmPulledLights, hasJobs: () => hiJobs.length > 0 };
}

function stepCandleAndShimmer(THREE, C, dt, t, ip, deps) {
  const damp = THREE.MathUtils.damp, amp = deps.REDUCED ? 0.4 : 1;
  C.timer -= dt;
  if (C.timer <= 0) {
    C.timer = 0.05 + Math.random() * 0.16;
    C.flT = Math.random() < 0.05 ? 0.62 + Math.random() * 0.14 : 0.86 + Math.random() * 0.16;
  }
  C.swayTimer -= dt;
  if (C.swayTimer <= 0) { C.swayTimer = 0.3 + Math.random() * 0.9; C.swayT = (Math.random() - 0.5) * 0.09; }
  C.gust = damp(C.gust, 0, 1.4, dt); C.fl = damp(C.fl, C.flT, 13, dt);
  C.sway = damp(C.sway, C.swayT + Math.sin(t * 5.3) * 0.12 * C.gust, 3.5, dt);
  const f = 1 + (C.fl * (1 + 0.03 * Math.sin(t * 31)) - 1) * amp - C.gust * 0.18;
  C.flameMat.uniforms.uTime.value = t; C.flameMat.uniforms.uSway.value = C.sway * amp;
  C.flameMat.uniforms.uFlick.value = f; C.flameMat.uniforms.uHeight.value = 0.9 + 0.16 * (f - 0.85) / 0.2 + C.gust * 0.12;
  const ig = Math.min(1, ip * 1.3);
  C.light.intensity = 26 * f * ig; C.light.position.x = 0.06 + C.sway * 4;
  C.halo.material.opacity = 0.5 * f * ig; C.haze.material.opacity = 0.09 * f * ig;
  C.waxMat.emissiveIntensity = 1.25 * f * ig; C.flame.visible = ig > 0.02;
  if (deps.shimmer) {
    C.flame.getWorldPosition(C.base); C.top.copy(C.base); C.top.y += 2.6;
    C.base.project(deps.camera); C.top.project(deps.camera);
    const on = C.top.z < 1 && Math.abs(C.top.x) < 1.2 && Math.abs(C.top.y) < 1.2;
    deps.shimmer.uniforms.uPos.value.set((C.top.x + 1) / 2, (C.top.y + 1) / 2 - (C.top.y - C.base.y) * 0.25);
    deps.shimmer.uniforms.uScale.value = Math.max(0.01, (C.top.y - C.base.y) / 2);
    deps.shimmer.uniforms.uAspect.value = deps.camera.aspect; deps.shimmer.uniforms.uTime.value = t;
    const bookOut = deps.getSelected() >= 0 || deps.books.some((bk) => bk.mode !== 'shelf');
    C.shimmer = bookOut ? 0 : damp(C.shimmer, 1, 1.5, dt);
    deps.shimmer.uniforms.uAmt.value = on && !deps.REDUCED ? ig * C.shimmer : 0;
    deps.shimmer.enabled = deps.shimmer.uniforms.uAmt.value > 0.001;
  }
}

function stepDustAndSand(DUST, dustGeo, dVel, lampLevel, warm, t, dt) {
  if (DUST) {
    const pa = dustGeo.attributes.position.array, ca = dustGeo.attributes.color.array;
    const bright = (0.25 + 0.75 * lampLevel) * warm;
    for (let k = 0; k < DUST; k++) {
      const o = k * 3;
      pa[o] += (dVel[o] + Math.sin(t * 0.3 + k) * 0.05) * dt;
      pa[o + 1] += (dVel[o + 1] + Math.cos(t * 0.21 + k * 1.7) * 0.04) * dt;
      pa[o + 2] += dVel[o + 2] * dt;
      if (pa[o + 1] < 0) pa[o + 1] = 33; if (pa[o + 1] > 33) pa[o + 1] = 0;
      if (pa[o] < -40) pa[o] = 40; if (pa[o] > 40) pa[o] = -40;
      if (pa[o + 2] < -8) pa[o + 2] = 34; if (pa[o + 2] > 34) pa[o + 2] = -8;
      const inCone = Math.max(0, 1 - Math.abs(pa[o]) / 34) * Math.max(0, 1 - Math.abs(pa[o + 2] - 6) / 30);
      const c = inCone * (0.6 + 0.4 * Math.sin(t * 1.3 + k * 2.1)) * bright;
      ca[o] = c; ca[o + 1] = c * 0.86; ca[o + 2] = c * 0.62;
    }
    dustGeo.attributes.position.needsUpdate = true;
    dustGeo.attributes.color.needsUpdate = true;
  }
  if (window.__sand) {
    const p = Math.min(1, t / 600);
    window.__sand.sandTop.scale.set(1 - p * 0.75, 1 - p * 0.75, 1 - p * 0.75);
    window.__sand.sandBot.scale.set(1, 0.7 + p * 0.5, 1);
  }
}

function stepSingleBook(THREE, b, dt, t, st, deps) {
  const damp = THREE.MathUtils.damp, P = st.P, SPEED = deps.REDUCED ? 3 : 1;
  const selected = deps.getSelected(), dragging = deps.getDragging(), view = deps.getView();
  const out = selected >= 0 && deps.books[selected].mode !== 'shelf';
  const leanT = out && b.i === selected - 1 ? -0.042 : out && b.i === selected + 1 ? 0.042 : 0;
  b.lean = damp(b.lean, leanT, 3.2, dt);
  const hovT = b.mode === 'shelf' && selected < 0 && deps.getHovered() === b.i && !deps.body.classList.contains('is-drawer') ? 1 : 0;
  b.hover = damp(b.hover, hovT, 9, dt);

  if (b.mode === 'shelf') deps.shelfPose(b, b.pos, b.quat);
  else if (b.mode === 'present') {
    deps.presentPose(b, P.a, P.q, t);
    const k = 1 - Math.exp(-(dragging ? 28 : 9) * dt);
    b.pos.lerp(P.a, k); b.quat.slerp(P.q, k);
  } else if (b.mode === 'seq') {
    const s = b.seq; s.t += dt * SPEED;
    if (s.type === 'pull') {
      P.sp.copy(s.from.pos); P.sp.z += b.W * 0.82; P.sp.y += 0.6;
      if (s.t < PULL.A) { b.pos.lerpVectors(s.from.pos, P.sp, out3(s.t / PULL.A)); b.quat.copy(s.from.quat); }
      else {
        const k = Math.min(1, (s.t - PULL.A) / PULL.B);
        deps.presentPose(b, P.b, P.q, t);
        P.c.lerpVectors(P.sp, P.b, 0.5); P.c.y += 7; P.c.z += 5;
        bez(b.pos, P.sp, P.c, P.b, out3(k));
        b.quat.slerpQuaternions(s.from.quat, P.q, out3(Math.min(1, k * 1.12)));
        if (k >= 1) { b.mode = 'present'; b.seq = null; }
      }
    } else {
      const hov0 = b.hover; b.hover = 0; deps.shelfPose(b, P.a, P.sq); b.hover = hov0;
      P.sp.copy(P.a); P.sp.z += b.W * 0.82; P.sp.y += 0.6;
      if (s.t < RET.A) {
        P.c.lerpVectors(s.from.pos, P.sp, 0.5); P.c.y += 6; P.c.z += 4;
        bez(b.pos, s.from.pos, P.c, P.sp, out3(s.t / RET.A));
        b.quat.slerpQuaternions(s.from.quat, P.sq, out3(s.t / RET.A));
      } else {
        const k = Math.min(1, (s.t - RET.A) / RET.B);
        b.pos.lerpVectors(P.sp, P.a, out3(k)); b.quat.copy(P.sq);
        if (k >= 1) { b.mode = 'shelf'; b.seq = null; }
      }
    }
  }
  const openT = b.i === selected && b.mode === 'present' && view === 'open' ? -Math.PI * 0.93 : 0;
  b.open = damp(b.open, openT, openT ? 3.2 : 4.5, dt);
  b.pivot.rotation.y = b.open; b.root.position.copy(b.pos); b.root.quaternion.copy(b.quat);
}

function stepLightsAndShadows(THREE, st, dt, t, ip, fast, slow, deps) {
  const damp = THREE.MathUtils.damp, selected = deps.getSelected(), presenting = selected >= 0;
  st.lampLevel = damp(st.lampLevel, presenting ? 0.2 : 1, presenting ? 2.2 : 1.6, dt);
  st.keyLevel = damp(st.keyLevel, presenting ? 1 : 0, 2.2, dt);
  let warm = Math.min(1, ip * 1.6);
  if (ip < 0.55 && !deps.REDUCED) warm *= 0.75 + 0.25 * Math.sin(t * 47) * Math.sin(t * 13);
  const flick = 0.94 + 0.04 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 17.1 + 1.3);
  deps.lamp.intensity = 10.5 * st.lampLevel * warm * (0.985 + 0.015 * Math.sin(t * 3.1));
  deps.hemi.intensity = 0.3 + 0.25 * st.lampLevel * warm;
  deps.candle.intensity = 0.9 * warm * flick * (0.6 + 0.4 * st.lampLevel);
  stepCandleAndShimmer(THREE, deps.candleRig, dt, t, ip, deps);
  if (deps.picLight) deps.picLight.intensity = 11 * warm * (0.3 + 0.7 * st.lampLevel);
  if (presenting) {
    const bp = deps.books[selected].pos, { fwd, right, up, camera, key, glint, rim, pointerS } = deps;
    camera.getWorldDirection(fwd); right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    const side = deps.getView() === 'edges' ? 1 : -1;
    key.position.copy(bp).addScaledVector(right, 17 * side).addScaledVector(up, 16).addScaledVector(fwd, -18); key.target.position.copy(bp);
    glint.position.copy(bp).addScaledVector(fwd, -15).addScaledVector(right, pointerS.x * 12).addScaledVector(up, pointerS.y * 9 + 3); glint.target.position.copy(bp);
    rim.position.copy(bp).addScaledVector(right, 14).addScaledVector(up, 12).addScaledVector(fwd, 11); rim.target.position.copy(bp);
  }
  deps.key.intensity = 4.4 * st.keyLevel; deps.glint.intensity = 1.7 * st.keyLevel; deps.rim.intensity = 3.2 * st.keyLevel;
  deps.key.visible = st.keyLevel > 0.01; deps.glint.visible = deps.rim.visible = deps.key.visible;
  if (!st.introDone && st.intro >= deps.introLen) { st.introDone = true; st.shadowSettle = 3; }
  const busy = fast || slow;
  if (busy) st.shadowSettle = 3;
  const settle = !busy && st.shadowSettle > 0;
  if (settle) st.shadowSettle--;
  st.shadowTick++;
  const lampNow = settle || (busy && st.shadowTick % (fast ? 1 : 2) === 0);
  const candleNow = settle || (busy && st.shadowTick % (fast ? 2 : 4) === 0);
  if (lampNow) deps.requestShadows(deps.lamp);
  if (deps.key.visible && (lampNow || !st.keyWasOn)) deps.requestShadows(deps.key);
  st.keyWasOn = deps.key.visible;
  if (candleNow) deps.requestShadows(deps.candleRig.light);
  return warm;
}

export function createShelfLoop(THREE, deps) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, damp = THREE.MathUtils.damp;
  const st = {
    simT: 0, intro: 0, lampLevel: 0, keyLevel: 0, shadowSettle: 3, shadowTick: 0, keyWasOn: false, introDone: false,
    dprCur: deps.DPR, fastWins: 0, lastDprAt: -Infinity, frameN: 0, frameRing: new Float64Array(60),
    P: { a: new V3(), b: new V3(), c: new V3(), q: new Q(), sp: new V3(), sq: new Q() }
  };
  const DPR_MIN = Math.min(deps.DPR, 1);
  const setDpr = (v) => {
    st.dprCur = v; deps.renderer.setPixelRatio(v); deps.renderer.setSize(deps.stageW(), deps.stageH(), false);
    if (deps.composer) { deps.composer.setPixelRatio(v); deps.composer.setSize(deps.stageW(), deps.stageH()); }
  };
  const governor = (raw) => {
    st.frameRing[st.frameN % 60] = raw; st.frameN++;
    if (st.frameN % 60 !== 0) return;
    if (st.intro < deps.introLen || deps.books.some((b) => b.mode === 'seq')) { st.fastWins = 0; return; }
    const sorted = Array.from(st.frameRing).sort((a, b) => a - b), med = (sorted[29] + sorted[30]) / 2, now = performance.now();
    if (med > 0.026 && st.dprCur > DPR_MIN) { if (now - st.lastDprAt >= 3000) { st.lastDprAt = now; setDpr(Math.max(DPR_MIN, st.dprCur - 0.25)); } st.fastWins = 0; }
    else if (med < 0.0185 && st.dprCur < deps.DPR) { st.fastWins++; if (st.fastWins >= 4 && now - st.lastDprAt >= 3000) { st.lastDprAt = now; st.fastWins = 0; setDpr(Math.min(deps.DPR, st.dprCur + 0.25)); } }
    else st.fastWins = 0;
  };
  const update = (dt) => {
    st.simT += dt; const t = st.simT; st.intro = Math.min(deps.introLen, t); const ip = st.intro / deps.introLen;
    deps.pointerS.x = damp(deps.pointerS.x, deps.pointer.x, 4, dt); deps.pointerS.y = damp(deps.pointerS.y, deps.pointer.y, 4, dt);
    if (!deps.getDragging()) {
      deps.orbit.yaw += deps.orbit.vy; deps.orbit.pitch = THREE.MathUtils.clamp(deps.orbit.pitch + deps.orbit.vp, -0.9, 0.9);
      deps.orbit.vy *= Math.pow(0.04, dt); deps.orbit.vp *= Math.pow(0.04, dt);
    }
    const tiltOn = deps.getSelected() >= 0 && !deps.getDragging() && !deps.COARSE && !deps.REDUCED;
    deps.tilt.yaw = damp(deps.tilt.yaw, tiltOn ? deps.pointerS.x * 0.12 : 0, 3, dt);
    deps.tilt.pitch = damp(deps.tilt.pitch, tiltOn ? -deps.pointerS.y * 0.08 : 0, 3, dt);
    if (deps.getSelected() >= 0) deps.presentCam(deps.cam.tPos, deps.cam.tLook); else deps.shelfCam(deps.cam.tPos, deps.cam.tLook);
    if (!deps.REDUCED && !deps.COARSE) {
      const k = deps.getSelected() >= 0 ? 0.6 : 2.4;
      deps.cam.tPos.x += deps.pointerS.x * k; deps.cam.tPos.y += deps.pointerS.y * k * 0.45;
      deps.cam.tLook.x += deps.pointerS.x * k * 0.3; deps.cam.tLook.y += deps.pointerS.y * k * 0.2;
    }
    if (!deps.REDUCED) deps.cam.tPos.y += Math.sin(t * 0.23) * 0.25;
    const camRate = ip < 1 ? 0.9 : (deps.getSelected() >= 0 ? 3.4 : 2.6);
    deps.cam.pos.x = damp(deps.cam.pos.x, deps.cam.tPos.x, camRate, dt); deps.cam.pos.y = damp(deps.cam.pos.y, deps.cam.tPos.y, camRate, dt); deps.cam.pos.z = damp(deps.cam.pos.z, deps.cam.tPos.z, camRate, dt);
    deps.cam.look.x = damp(deps.cam.look.x, deps.cam.tLook.x, camRate, dt); deps.cam.look.y = damp(deps.cam.look.y, deps.cam.tLook.y, camRate, dt); deps.cam.look.z = damp(deps.cam.look.z, deps.cam.tLook.z, camRate, dt);
    deps.camera.position.copy(deps.cam.pos); deps.camera.lookAt(deps.cam.look); deps.camera.updateMatrixWorld();

    let moving = false;
    for (const b of deps.books) {
      stepSingleBook(THREE, b, dt, t, st, deps);
      const s = b.root.position.x + b.root.position.y + b.root.position.z + b.root.quaternion.x + b.root.quaternion.y + b.root.quaternion.z + b.root.quaternion.w + b.open;
      if (Math.abs(s - b.sig) > 1e-4) moving = true;
      b.sig = s;
    }
    const fast = deps.books.some((b) => b.mode === 'seq'), slow = deps.getSelected() >= 0 || moving;
    const warm = stepLightsAndShadows(THREE, st, dt, t, ip, fast, slow, deps);
    stepDustAndSand(deps.DUST, deps.dustGeo, deps.dVel, st.lampLevel, warm, t, dt);
    deps.updateTag(st.intro);
  };
  return {
    update, governor,
    getIntro: () => st.intro,
    getDpr: () => st.dprCur,
    isSettled: () => st.intro >= deps.introLen && st.shadowSettle === 0
  };
}
