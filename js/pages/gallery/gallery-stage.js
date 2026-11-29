import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStoneReliefCanvas, WALL_FRAMES, createCelestialHaloTexture } from '/js/pages/gallery/hall-art.js';

export function getWorldBox(object) {
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object);
}

export function normalizePart(root, targetHeight) {
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  let box = getWorldBox(root);
  const center = new THREE.Vector3();
  box.getCenter(center);
  root.position.x += -center.x;
  root.position.z += -center.z;
  root.position.y += -box.min.y;
  root.updateMatrixWorld(true);
  box = getWorldBox(root);
  const h = Math.max(0.001, box.max.y - box.min.y);
  const s = targetHeight / h;
  root.scale.setScalar(s);
  root.position.multiplyScalar(s);
  root.updateMatrixWorld(true);
  box = getWorldBox(root);
  root.position.y += -box.min.y;
  root.updateMatrixWorld(true);
  return getWorldBox(root);
}

export function pickAssembledPart(assembledPartBody, point) {
  if (!assembledPartBody) return null;
  const box = getWorldBox(assembledPartBody);
  const t = (point.y - box.min.y) / Math.max(0.01, box.max.y - box.min.y);
  if (t > 0.78) return 'head';
  if (t > 0.52) return 'chest';
  if (t > 0.32) return 'thighs';
  if (t > 0.14) return 'legs';
  return 'feet';
}

function buildHallBackdrop(scene, hallUniforms) {
  const reliefWallTex = createStoneReliefCanvas();
  const reliefWallGeo = new THREE.CylinderGeometry(14.5, 14.5, 12.0, 64, 1, true, -Math.PI * 0.65, Math.PI * 1.3);
  const reliefWallMat = new THREE.MeshStandardMaterial({
    map: reliefWallTex, color: 0xffffff, roughness: 0.95, metalness: 0.04, side: THREE.BackSide, fog: true
  });
  const reliefWall = new THREE.Mesh(reliefWallGeo, reliefWallMat);
  reliefWall.position.set(0, 2.5, -1.0);
  scene.add(reliefWall);

  const hallMat = new THREE.ShaderMaterial({
    uniforms: hallUniforms,
    vertexShader: `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D mapA;
      uniform sampler2D mapB;
      uniform float mixAmt;
      uniform float darken;
      uniform float vig;
      uniform float cool;
      varying vec2 vUv;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec3 img = mix(texture2D(mapA, vUv).rgb, texture2D(mapB, vUv).rgb, mixAmt);
        img *= darken;
        img = mix(img, img * vec3(0.80, 0.88, 1.08), cool);
        vec2 p = (vUv - 0.5) * vec2(1.12, 1.05);
        float v = smoothstep(1.05, 0.22, length(p) * vig + length(p) * 0.35);
        float bottom = smoothstep(0.16, 0.48, vUv.y);
        vec3 voidCol = mix(vec3(0.020, 0.012, 0.006), vec3(0.016, 0.018, 0.028), cool);
        gl_FragColor = vec4(mix(voidCol, img, v * bottom), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    side: THREE.FrontSide, fog: true, toneMapped: true, depthWrite: true
  });
  const hallMesh = new THREE.Mesh(new THREE.PlaneGeometry(44, 24.75), hallMat);
  hallMesh.renderOrder = -2;
  hallMesh.frustumCulled = false;
  scene.add(hallMesh);
  return { reliefWall, hallMesh };
}

function buildWallFrames(scene, texLoader, isPortraitStage) {
  const galleryFrameGroup = new THREE.Group();
  scene.add(galleryFrameGroup);
  WALL_FRAMES.forEach((spec) => {
    const frame = new THREE.Group();
    const wood = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 1.28, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x3a2a12, metalness: 0.35, roughness: 0.55 })
    );
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.52, 1.08),
      new THREE.MeshBasicMaterial({ color: 0x222222 })
    );
    plate.position.z = 0.04;
    frame.add(wood);
    frame.add(plate);
    const a = spec.angle;
    frame.position.set(Math.sin(a) * 11.2, spec.y, -Math.cos(a) * 9.4 - 1.6);
    frame.lookAt(0, spec.y * 0.4, 4.0);
    frame.userData.asset = spec.asset;
    galleryFrameGroup.add(frame);
    texLoader.load(spec.img, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      plate.material.map = tex;
      plate.material.color.set(0xffffff);
      plate.material.needsUpdate = true;
    });
  });
  galleryFrameGroup.visible = !isPortraitStage();
  return galleryFrameGroup;
}

function buildLightsAndFloor(scene, lowPower) {
  const haloTex = createCelestialHaloTexture();
  const celestialHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      map: haloTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55
    })
  );
  celestialHalo.position.set(0, 1.55, -2.4);
  scene.add(celestialHalo);

  const ambientLight = new THREE.AmbientLight(0x100c08, 0.18);
  scene.add(ambientLight);
  const hemiLight = new THREE.HemisphereLight(0xffe0b0, 0x080503, 0.28);
  scene.add(hemiLight);

  const galleryKeySpot = new THREE.SpotLight(0xfff3d2, 14, 22, Math.PI / 7.2, 0.38, 1.35);
  galleryKeySpot.position.set(2.4, 5.4, 4.2);
  galleryKeySpot.target.position.set(0, 1.2, 0);
  galleryKeySpot.castShadow = true;
  galleryKeySpot.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  galleryKeySpot.shadow.bias = -0.0003;
  scene.add(galleryKeySpot);
  scene.add(galleryKeySpot.target);

  const rimAmberSpot = new THREE.SpotLight(0xffc056, 8, 24, Math.PI / 4.4, 0.55, 1.05);
  rimAmberSpot.position.set(-4.2, 3.6, -3.4);
  rimAmberSpot.target.position.set(0, 1.25, 0);
  scene.add(rimAmberSpot);
  scene.add(rimAmberSpot.target);

  const lapisFillLight = new THREE.PointLight(0x3a6cb8, 1.1, 16);
  lapisFillLight.position.set(-3.8, 1.4, 3.2);
  scene.add(lapisFillLight);

  const torch1 = new THREE.PointLight(0xffaa33, 2.4, 11);
  torch1.position.set(-3.4, 2.0, 2.2);
  scene.add(torch1);
  const torch2 = new THREE.PointLight(0xff8822, 1.8, 11);
  torch2.position.set(3.4, 2.6, -1.8);
  scene.add(torch2);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 64),
    new THREE.MeshStandardMaterial({ color: 0x080603, roughness: 0.92, metalness: 0.08 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  floor.receiveShadow = true;
  scene.add(floor);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 512; shadowCanvas.height = 512;
  const sctx = shadowCanvas.getContext('2d');
  const sgrad = sctx.createRadialGradient(256, 256, 16, 256, 256, 250);
  sgrad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  sgrad.addColorStop(0.5, 'rgba(0, 0, 0, 0.45)');
  sgrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 512, 512);
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 6.5),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, opacity: 0.88, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -1.48;
  scene.add(shadowPlane);

  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.7, 0.18, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c150e, roughness: 0.8, metalness: 0.2 })
  );
  dais.position.y = -1.51;
  dais.receiveShadow = true;
  scene.add(dais);

  return {
    celestialHalo, ambientLight, hemiLight, galleryKeySpot, rimAmberSpot, lapisFillLight,
    torch1, torch2, dais
  };
}

function buildDustAndComposer(scene, camera, renderer, lowPower, reducedMotion) {
  let museumComposer = null;
  let museumBloomPass = null;
  if (renderer && !lowPower) {
    try {
      museumBloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.62, 0.84);
      museumComposer = new EffectComposer(renderer);
      museumComposer.addPass(new RenderPass(scene, camera));
      museumComposer.addPass(museumBloomPass);
      museumComposer.addPass(new OutputPass());
    } catch (err) {
      museumComposer = null;
      museumBloomPass = null;
    }
  }
  const dustCount = 80;
  const dustGeo = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount * 3; i += 3) {
    dustPositions[i] = (Math.random() - 0.5) * 8.0;
    dustPositions[i + 1] = Math.random() * 5.0 - 1.2;
    dustPositions[i + 2] = (Math.random() - 0.5) * 8.0;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0xffd678, size: 0.035, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending
    })
  );
  scene.add(dustPoints);
  dustPoints.visible = !reducedMotion;
  return { museumComposer, museumBloomPass, dustCount, dustGeo, dustPoints };
}

export function mountAltarScene(altarModel, altarPlatformGroup) {
  altarModel.position.set(0, 0, 0);
  altarModel.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true; child.receiveShadow = true;
    if (child.material && typeof child.material.clone === 'function') child.userData.origMat = child.material.clone();
    if (child.material) child.material.envMapIntensity = 1.4;
  });
  altarPlatformGroup.add(altarModel);
  altarModel.updateMatrixWorld(true);
  const size = new THREE.Vector3();
  new THREE.Box3().setFromObject(altarModel).getSize(size);
  altarModel.scale.setScalar(2.8 / Math.max(size.x, size.z, 0.001));
  altarModel.updateMatrixWorld(true);
  const newBox = new THREE.Box3().setFromObject(altarModel);
  altarModel.position.y += (-1.46) - newBox.min.y;
  const c = new THREE.Vector3();
  newBox.getCenter(c);
  altarModel.position.x -= c.x; altarModel.position.z -= c.z;
}

export function createGalleryLoop(deps) {
  const clock = new THREE.Clock();
  let frameCount = 0;
  let lastFpsTime = performance.now();
  const relCam = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const azEl = document.getElementById('diag-azimuth');
  const elEl = document.getElementById('diag-elevation');
  const fpsEl = document.getElementById('diag-fps');
  let lastAzText = '';
  let lastElText = '';
  let rafPaused = false;

  const animate = (now) => {
    if (!deps.renderer) return;
    if (document.hidden) { rafPaused = true; return; }
    requestAnimationFrame(animate);
    const dt = clock.getDelta();
    const elapsed = clock.getElapsedTime();
    const tween = deps.getCameraTween();
    if (tween) tween.update(now);
    if (deps.getAutoSpin() && !tween && !deps.reducedMotion) deps.artifactRoot.rotation.y += dt * 0.12;
    const mix = deps.hallUniforms.mixAmt.value;
    deps.hallUniforms.mixAmt.value = mix + (deps.getHallMixTarget() - mix) * Math.min(1, dt * (deps.reducedMotion ? 12 : 3.4));
    const body = deps.getAssembledPartBody();
    if (body && body.userData.baseY != null) body.position.y = body.userData.baseY + deps.getExplodeAmount() * 1.6;
    if (deps.getTorchesEnabled() && !deps.reducedMotion) {
      deps.torch1.intensity = deps.torchBase.a * (1.0 + 0.07 * Math.sin(elapsed * 2.3) + 0.04 * Math.sin(elapsed * 5.9 + 1.3) + 0.02 * Math.sin(elapsed * 13.1));
      deps.torch2.intensity = deps.torchBase.b * (1.0 + 0.07 * Math.cos(elapsed * 2.7 + 0.8) + 0.04 * Math.cos(elapsed * 6.4) + 0.02 * Math.sin(elapsed * 11.7 + 2.1));
    }
    if (deps.getDustEnabled()) {
      const pos = deps.dustGeo.attributes.position;
      for (let i = 0; i < deps.dustCount; i++) {
        const y = pos.getY(i) + dt * 0.05;
        pos.setY(i, y > 4.5 ? -1.5 : y);
      }
      pos.needsUpdate = true;
    }
    deps.controls.update();
    const focusDist = deps.camera.position.distanceTo(deps.controls.target);
    const nextNear = THREE.MathUtils.clamp(focusDist * 0.025, 0.012, 0.35);
    const nextFar = Math.max(140, focusDist * 24);
    if (Math.abs(deps.camera.near - nextNear) > 0.004 || Math.abs(deps.camera.far - nextFar) > 2) {
      deps.camera.near = nextNear; deps.camera.far = nextFar; deps.camera.updateProjectionMatrix();
    }
    relCam.copy(deps.camera.position).sub(deps.controls.target).applyAxisAngle(upAxis, -deps.artifactRoot.rotation.y);
    const azText = `${THREE.MathUtils.radToDeg(Math.atan2(relCam.x, relCam.z)).toFixed(1)}°`;
    const elevLen = relCam.length();
    const elText = `${(elevLen > 1e-6 ? THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(relCam.y / elevLen, -1, 1))) : 0).toFixed(1)}°`;
    if (azEl && azText !== lastAzText) { azEl.textContent = azText; lastAzText = azText; }
    if (elEl && elText !== lastElText) { elEl.textContent = elText; lastElText = elText; }
    frameCount++;
    if (now - lastFpsTime >= 500) {
      if (fpsEl) fpsEl.textContent = `${Math.round((frameCount * 1000) / (now - lastFpsTime))} FPS`;
      frameCount = 0; lastFpsTime = now;
    }
    if (deps.museumComposer) deps.museumComposer.render();
    else deps.renderer.render(deps.scene, deps.camera);
    deps.syncNodesIfNeeded();
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && rafPaused) { rafPaused = false; clock.getDelta(); requestAnimationFrame(animate); }
  });
  return { start: () => animate(performance.now()) };
}

export function applyChiaroscuroLighting(stage, scene, torchBase, on) {
  stage.ambientLight.intensity = on ? 0.08 : 0.35;
  stage.hemiLight.intensity = on ? 0.14 : 0.55;
  stage.galleryKeySpot.intensity = on ? 70 : 30;
  stage.galleryKeySpot.angle = on ? Math.PI / 8 : Math.PI / 6.5;
  stage.galleryKeySpot.penumbra = on ? 0.3 : 0.45;
  if (on) stage.galleryKeySpot.position.set(4.6, 4.8, 1.4);
  else stage.galleryKeySpot.position.set(2.4, 5.4, 4.2);
  stage.rimAmberSpot.intensity = on ? 26 : 14;
  stage.lapisFillLight.intensity = on ? 0.4 : 1.8;
  torchBase.a = on ? 2.2 : 5.0;
  torchBase.b = on ? 1.6 : 4.0;
  stage.torch1.intensity = torchBase.a;
  stage.torch2.intensity = torchBase.b;
  scene.environmentIntensity = on ? 0.3 : 0.75;
  return on ? 1.1 : 1.15;
}

export function buildGalleryStage(deps) {
  const { hallMesh } = buildHallBackdrop(deps.scene, deps.hallUniforms);
  const galleryFrameGroup = buildWallFrames(deps.scene, deps.texLoader, deps.isPortraitStage);
  const rig = buildLightsAndFloor(deps.scene, deps.lowPower);
  const fx = buildDustAndComposer(deps.scene, deps.camera, deps.renderer, deps.lowPower, deps.reducedMotion);
  return Object.assign({ hallMesh, galleryFrameGroup }, rig, fx);
}
