import * as THREE from 'three';
import { getWorldBox } from '/js/pages/gallery/gallery-stage.js';

function fitOrbitLimitsFn(deps, object) {
  const subject = object || deps.getLiveArtifact();
  if (!subject) return;
  const box = getWorldBox(subject);
  if (!Number.isFinite(box.min.x) || !Number.isFinite(box.max.x)) return;
  const size = new THREE.Vector3();
  box.getSize(size);
  const radius = Math.max(0.35, size.length() * 0.5);
  deps.controls.minDistance = Math.max(0.08, radius * 0.045);
  deps.controls.maxDistance = Math.max(28, Math.min(56, radius * 14));
}

function tweenCameraFn(deps, targetPos, targetLook, duration = 1000) {
  const startPos = deps.camera.position.clone();
  const startLook = deps.controls.target.clone();
  const startTime = performance.now();
  deps.setCameraTween({
    update(now) {
      const progress = Math.min((now - startTime) / duration, 1.0);
      const t = 0.5 - 0.5 * Math.cos(progress * Math.PI);
      deps.camera.position.lerpVectors(startPos, targetPos, t);
      deps.controls.target.lerpVectors(startLook, targetLook, t);
      if (progress >= 1.0) deps.setCameraTween(null);
    }
  });
}

function frameFromCurrentAngleFn(deps, object) {
  const { camera, controls, isPortraitStage, getLiveArtifact } = deps;
  const subject = object || getLiveArtifact();
  if (!subject) return { pos: camera.position.clone(), look: controls.target.clone() };
  subject.updateMatrixWorld(true);
  const box = getWorldBox(subject);
  if (!Number.isFinite(box.min.x) || !Number.isFinite(box.max.x)) {
    return { pos: camera.position.clone(), look: controls.target.clone() };
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  fitOrbitLimitsFn(deps, subject);
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-8) dir.set(0.36, 0.18, 1);
  dir.normalize();
  const fov = THREE.MathUtils.degToRad(camera.fov * 0.9);
  const portrait = isPortraitStage() || camera.aspect < 0.9;
  const frameDim = portrait
    ? Math.max(size.y * 1.35, size.x * 0.45, size.z * 0.45)
    : Math.max(size.x, size.y, size.z);
  const distScale = portrait ? 2.05 : 1.28;
  const dist = THREE.MathUtils.clamp(
    (frameDim / (2 * Math.tan(fov * 0.5))) * distScale,
    controls.minDistance * 1.4,
    controls.maxDistance * 0.92
  );
  return {
    pos: center.clone().addScaledVector(dir, dist),
    look: center.clone().add(new THREE.Vector3(0, size.y * 0.04, 0))
  };
}

function applyKeepAngleCameraFn(deps, object, instant) {
  if (!object) return;
  const framed = frameFromCurrentAngleFn(deps, object);
  if (instant) {
    deps.camera.position.copy(framed.pos);
    deps.controls.target.copy(framed.look);
    deps.controls.update();
    deps.setCameraTween(null);
  } else {
    tweenCameraFn(deps, framed.pos, framed.look, 700);
  }
}

function frameLoadedModelFn(deps, object) {
  if (!object) return;
  const { camera, controls, isPortraitStage } = deps;
  object.updateMatrixWorld(true);
  fitOrbitLimitsFn(deps, object);
  if (deps.getUserHasAimed()) {
    const framed = frameFromCurrentAngleFn(deps, object);
    camera.position.copy(framed.pos);
    controls.target.copy(framed.look);
    controls.update();
    deps.setCameraTween(null);
    return;
  }
  const box = getWorldBox(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const fov = THREE.MathUtils.degToRad(camera.fov * 0.9);
  const portrait = isPortraitStage() || camera.aspect < 0.9;
  const frameDim = portrait
    ? Math.max(size.y * 1.35, size.x * 0.45, size.z * 0.45)
    : Math.max(size.x, size.y, size.z);
  const dist = (frameDim / (2 * Math.tan(fov * 0.5))) * (portrait ? 2.05 : 1.28);
  camera.position.set(center.x + (portrait ? 0 : dist * 0.36), center.y + dist * 0.16, center.z + dist);
  controls.target.set(center.x, center.y + size.y * 0.04, center.z);
  controls.update();
  deps.setCameraTween(null);
}

function dollyByFactorFn(deps, factor, clientX, clientY) {
  const { camera, controls, frameRaycaster, framePointer, getLiveArtifact, getRenderer, pauseAutoOrbit } = deps;
  const renderer = getRenderer();
  if (!renderer) return;
  pauseAutoOrbit();
  deps.setCameraTween(null);
  const live = getLiveArtifact();
  if (live) fitOrbitLimitsFn(deps, live);
  if (clientX != null && clientY != null && live) {
    const rect = renderer.domElement.getBoundingClientRect();
    framePointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    framePointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    frameRaycaster.setFromCamera(framePointer, camera);
    const hits = frameRaycaster.intersectObject(live, true);
    if (hits[0] && factor < 1) controls.target.lerp(hits[0].point, 0.26);
  }
  const offset = camera.position.clone().sub(controls.target);
  const len = offset.length();
  if (len < 1e-6) return;
  offset.setLength(THREE.MathUtils.clamp(len * factor, controls.minDistance, controls.maxDistance));
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

function nudgeZoomFn(deps, direction) {
  const live = deps.getLiveArtifact();
  if (live) fitOrbitLimitsFn(deps, live);
  if (direction > 0 && live) {
    deps.frameRaycaster.setFromCamera(new THREE.Vector2(0, 0), deps.camera);
    const hits = deps.frameRaycaster.intersectObject(live, true);
    if (hits[0]) deps.controls.target.lerp(hits[0].point, 0.22);
  }
  dollyByFactorFn(deps, direction > 0 ? 0.72 : 1.38);
}

function inspectAtPointerFn(deps, clientX, clientY) {
  const { camera, controls, frameRaycaster, framePointer, getLiveArtifact, getRenderer, pauseAutoOrbit } = deps;
  const renderer = getRenderer();
  if (!renderer) return;
  pauseAutoOrbit();
  deps.setCameraTween(null);
  const rect = renderer.domElement.getBoundingClientRect();
  framePointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  framePointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  frameRaycaster.setFromCamera(framePointer, camera);
  const hits = frameRaycaster.intersectObject(getLiveArtifact(), true);
  const look = hits[0] ? hits[0].point.clone() : controls.target.clone();
  const view = new THREE.Vector3();
  camera.getWorldDirection(view);
  const current = camera.position.distanceTo(look);
  const closer = hits[0]
    ? Math.max(controls.minDistance * 1.6, hits[0].distance * 0.38)
    : Math.max(controls.minDistance * 1.6, current * 0.52);
  tweenCameraFn(deps, look.clone().addScaledVector(view, -closer), look, 720);
}

function flyToPresetFn(deps, data, opts) {
  const { camera, controls, isPortraitStage } = deps;
  deps.setAutoSpin(false);
  const spinBtn = document.getElementById('btn-spin');
  if (spinBtn) { spinBtn.classList.remove('active'); spinBtn.textContent = 'Auto Orbit: OFF'; }
  const b360 = document.getElementById('btn-museum-360');
  if (b360) b360.classList.remove('active');
  const isPortrait = isPortraitStage() || window.innerWidth <= 768;
  const targetCam = isPortrait
    ? new THREE.Vector3(0, data.camPos[1], Math.max(data.camPos[2] * 1.12, 6.2))
    : new THREE.Vector3(...data.camPos);
  const targetLook = isPortrait
    ? new THREE.Vector3(0, data.lookAt[1], data.lookAt[2])
    : new THREE.Vector3(...data.lookAt);
  if (opts.instant) {
    camera.position.copy(targetCam);
    controls.target.copy(targetLook);
    controls.update();
    deps.setCameraTween(null);
  } else {
    tweenCameraFn(deps, targetCam, targetLook, 1100);
  }
}

export function createGalleryCamera(deps) {
  return {
    fitOrbitLimits: (obj) => fitOrbitLimitsFn(deps, obj),
    tweenCamera: (pos, look, dur) => tweenCameraFn(deps, pos, look, dur),
    frameFromCurrentAngle: (obj) => frameFromCurrentAngleFn(deps, obj),
    applyKeepAngleCamera: (obj, instant) => applyKeepAngleCameraFn(deps, obj, instant),
    frameLoadedModel: (obj) => frameLoadedModelFn(deps, obj),
    dollyByFactor: (factor, x, y) => dollyByFactorFn(deps, factor, x, y),
    nudgeZoom: (dir) => nudgeZoomFn(deps, dir),
    inspectAtPointer: (x, y) => inspectAtPointerFn(deps, x, y),
    flyToPreset: (data, opts) => flyToPresetFn(deps, data, opts)
  };
}
