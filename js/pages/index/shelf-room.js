import { rng } from '/js/pages/index/shelf-helpers.js';
import {
  BANDS, mk, initWeave, paintSpine, paintEdge, paintWood, dotTexture, stripes, paintFlatSpine
} from '/js/pages/index/shelf-textures.js';

export function buildRendererAndLights(THREE, glCanvas, stageW, stageH, LOWQ) {
  const V3 = THREE.Vector3;
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: !LOWQ, powerPreference: 'high-performance' });
  const DPR = Math.min(window.devicePixelRatio || 1, LOWQ ? 1.5 : 2);
  renderer.setPixelRatio(DPR);
  renderer.setSize(stageW(), stageH(), false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#040302');
  scene.fog = new THREE.Fog('#040302', 140, 360);
  const camera = new THREE.PerspectiveCamera(30, stageW() / stageH(), 0.5, 600);

  const tex = (canvas, srgb, repeat) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = ANISO;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  };
  const ormPair = (canvas) => { const t = tex(canvas); return { roughnessMap: t, metalnessMap: t }; };

  const env = new THREE.Scene();
  env.background = new THREE.Color('#0a0705');
  const panel = (w, h, p, color, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.copy(p); m.lookAt(0, 0, 0); env.add(m);
  };
  panel(70, 12, new V3(0, 46, 14), '#ffd8a0', 3.0);
  panel(20, 34, new V3(-46, 10, 26), '#ffcf96', 2.0);
  panel(16, 22, new V3(44, 6, 30), '#ff9a50', 1.6);
  panel(60, 14, new V3(0, -14, 46), '#6a4a30', 0.7);
  panel(40, 40, new V3(0, 10, -50), '#1a120c', 1);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.035).texture;
  scene.environmentIntensity = 0.55;
  pm.dispose();

  const weaveCanvas = initWeave();
  const weaveTex = tex(weaveCanvas, false, [10, 14]);
  const hemi = new THREE.HemisphereLight('#6a5238', '#0b0806', 0.5);
  scene.add(hemi);
  const lamp = new THREE.SpotLight('#ffe0b6', 0, 0, 0.5, 0.95, 0);
  lamp.position.set(-4, 64, 36); lamp.target.position.set(0, 8, -10);
  lamp.castShadow = true; lamp.shadow.mapSize.set(LOWQ ? 1024 : 2048, LOWQ ? 1024 : 2048);
  lamp.shadow.camera.near = 4; lamp.shadow.camera.far = 130; lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.03;
  scene.add(lamp, lamp.target);
  const candle = new THREE.PointLight('#ff9a48', 0, 110, 1);
  candle.position.set(58, 14, 26); scene.add(candle);
  const key = new THREE.SpotLight('#fff0d6', 0, 36, 0.62, 0.75, 0);
  key.castShadow = !LOWQ; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  lamp.shadow.autoUpdate = key.shadow.autoUpdate = false;
  const glint = new THREE.SpotLight('#fff3dc', 0, 26, 0.75, 0.9, 0); scene.add(glint, glint.target);
  const rim = new THREE.SpotLight('#ffc98a', 0, 34, 0.7, 0.8, 0); scene.add(rim, rim.target);

  return { renderer, DPR, scene, camera, tex, ormPair, weaveCanvas, weaveTex, hemi, lamp, candle, key, glint, rim };
}

export function buildWalnutCase(THREE, scene, tex) {
  const woodA = paintWood(1024, 256, { base: '#2c1b10', dark: '#120904', light: '#5a3a22', seed: 11 });
  const woodB = paintWood(1024, 1024, { base: '#1a100a', dark: '#090502', light: '#3c2616', seed: 12, seams: 6 });
  const woodMat = new THREE.MeshPhysicalMaterial({ map: tex(woodA, true), bumpMap: tex(woodA), bumpScale: 0.6, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const wallTex = tex(woodB, true); wallTex.center.set(0.5, 0.5); wallTex.rotation = Math.PI / 2;
  const wallBump = tex(woodB); wallBump.center.set(0.5, 0.5); wallBump.rotation = Math.PI / 2;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallBump, bumpScale: 0.8, roughness: 0.78, color: '#a08870' });
  const brass = new THREE.MeshStandardMaterial({ color: '#b48a44', metalness: 1, roughness: 0.34 });
  const brassDark = new THREE.MeshStandardMaterial({ color: '#7a5a2a', metalness: 1, roughness: 0.48 });

  const addBox = (w, h, d, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
  };
  const CASE_W = 126;
  addBox(CASE_W, 3, 31, woodMat, 0, -1.5, -15.5);
  addBox(CASE_W, 6.5, 1.6, woodMat, 0, -3.25, 0.5);
  addBox(CASE_W, 0.35, 0.35, brass, 0, -0.35, 1.35, false);
  addBox(CASE_W, 0.9, 0.5, woodMat, 0, -6.3, 1.4);
  addBox(CASE_W + 8, 90, 1, wallMat, 0, 18, -31.5, false);
  addBox(4, 90, 34, woodMat, -CASE_W / 2 - 2, 18, -14);
  addBox(4, 90, 34, woodMat, CASE_W / 2 + 2, 18, -14);
  addBox(CASE_W, 3, 31, woodMat, 0, 52, -15.5);
  addBox(CASE_W, 5, 1.6, woodMat, 0, 51, 0.5);
  addBox(CASE_W, 30, 2, woodMat, 0, -22, 0.5, false);
  return { woodMat, brass, brassDark };
}

export async function buildWallPortrait(THREE, scene, tex, weaveCanvas, brass, brassDark, portraitSrc) {
  if (!portraitSrc) return null;
  const img = new Image();
  await new Promise((res) => { img.addEventListener('load', res); img.addEventListener('error', res); img.src = portraitSrc; setTimeout(res, 5000); });
  if (!img.complete || !img.naturalWidth) return null;
  const iw = img.naturalWidth, ih = img.naturalHeight, c = mk(iw, ih), x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'multiply'; x.fillStyle = 'rgb(236,214,178)'; x.fillRect(0, 0, iw, ih);
  x.globalCompositeOperation = 'source-over';
  const vg = x.createRadialGradient(iw * 0.48, ih * 0.42, ih * 0.25, iw * 0.5, ih * 0.5, iw * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.32)');
  x.fillStyle = vg; x.fillRect(0, 0, iw, ih);
  const cr = rng(2024); x.strokeStyle = 'rgba(0,0,0,0.16)'; x.lineWidth = 0.7;
  for (let k = 0; k < 900; k++) {
    let px = cr() * iw, py = cr() * ih;
    x.beginPath(); x.moveTo(px, py);
    for (let s2 = 0; s2 < 4; s2++) { px += (cr() - 0.5) * 22; py += (cr() - 0.5) * 22; x.lineTo(px, py); }
    x.stroke();
  }
  const PW = 68, PH = PW * ih / iw, PX = -20.8, PY = 43.8 - PH / 2, PZ = -30.85;
  const paintMat = new THREE.MeshPhysicalMaterial({
    map: tex(c, true), color: new THREE.Color(0.92, 0.88, 0.84), roughness: 0.66,
    clearcoat: 0.22, clearcoatRoughness: 0.6, bumpMap: tex(weaveCanvas, false, [46, 26]), bumpScale: 0.3
  });
  const painting = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), paintMat);
  painting.position.set(PX, PY, PZ); painting.receiveShadow = true; scene.add(painting);
  const gilt = new THREE.MeshStandardMaterial({ color: '#8a6a34', metalness: 0.9, roughness: 0.46 });
  const giltInner = new THREE.MeshStandardMaterial({ color: '#5e4520', metalness: 0.85, roughness: 0.55 });
  const F = 1.7, FD = 1.3;
  const rail = (w, h, xx, yy, mat, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(xx, yy, PZ + d / 2 - 0.05); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  rail(PW + F * 2, F, PX, PY + PH / 2 + F / 2, gilt, FD); rail(PW + F * 2, F, PX, PY - PH / 2 - F / 2, gilt, FD);
  rail(F, PH, PX - PW / 2 - F / 2, PY, gilt, FD); rail(F, PH, PX + PW / 2 + F / 2, PY, gilt, FD);
  const L = 0.35;
  rail(PW, L, PX, PY + PH / 2 - L / 2, giltInner, 0.5); rail(PW, L, PX, PY - PH / 2 + L / 2, giltInner, 0.5);
  rail(L, PH, PX - PW / 2 + L / 2, PY, giltInner, 0.5); rail(L, PH, PX + PW / 2 - L / 2, PY, giltInner, 0.5);
  const top = PY + PH / 2 + F;
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 22, 28, 1, false, Math.PI * 0.1, Math.PI * 1.3), brass);
  hood.rotation.z = Math.PI / 2; hood.rotation.x = -0.5; hood.position.set(PX, top + 1.9, PZ + 4.2); hood.castShadow = true; scene.add(hood);
  for (const ax of [-7, 7]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 4.6, 10), brassDark);
    arm.rotation.x = Math.PI / 2 - 0.45; arm.position.set(PX + ax, top + 1.0, PZ + 2.1); scene.add(arm);
  }
  const picLight = new THREE.SpotLight('#ffd7a6', 0, 80, 0.85, 0.8, 0);
  picLight.position.set(PX, top + 3, PZ + 16); picLight.target.position.set(PX, PY - PH * 0.05, PZ);
  scene.add(picLight, picLight.target);
  return picLight;
}

export async function buildShelfBooks(THREE, scene, deps) {
  const { VOLS, LOWQ, tex, ormPair, weaveTex, can, done, getLast, shelfPose, setLoader, nextFrame } = deps;
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const N = VOLS.length, PXS = LOWQ ? 44 : 62;
  const foreTex = tex(paintEdge(64, 512, false, false), true);
  const headTex = tex(paintEdge(512, 64, true, false), true);
  const giltC = paintEdge(512, 64, true, true);
  const foreMat = new THREE.MeshStandardMaterial({ map: foreTex, bumpMap: foreTex, bumpScale: 0.4, roughness: 0.9 });
  const tailMat = new THREE.MeshStandardMaterial({ map: headTex, bumpMap: headTex, bumpScale: 0.4, roughness: 0.92, color: '#e8dcc8' });
  const giltMat = new THREE.MeshStandardMaterial({ map: tex(giltC, true), bumpMap: tex(giltC), bumpScale: 0.3, metalness: 1, roughness: 0.4, color: '#e8d8b8' });
  const paperMat = new THREE.MeshStandardMaterial({ color: '#e9dec4', roughness: 0.95 });
  const headbandMat = new THREE.MeshStandardMaterial({ map: tex(stripes(64, 8, '#8f1d1d', '#e4c47a', 16), true), roughness: 0.6, metalness: 0.1 });
  const ribbonMat = new THREE.MeshPhysicalMaterial({ color: '#7a1414', roughness: 0.45, sheen: 1, sheenColor: new THREE.Color('#ff7b6b'), sheenRoughness: 0.35, side: THREE.DoubleSide });
  const slipMat = new THREE.MeshStandardMaterial({ color: '#efe4c8', roughness: 0.95, side: THREE.DoubleSide });

  const books = [], hitboxes = [], widths = VOLS.map((v) => 3.7 * v.ex.thick), GAP = 0.1;
  const booksW = widths.reduce((a, b) => a + b, 0) + GAP * (N - 1);
  const jr = rng(77);
  let shelfX = -booksW / 2;

  for (let i = 0; i < N; i++) {
    const v = VOLS[i], ex = v.ex, H = 25.5 * ex.k, T = widths[i], W = H * 0.66;
    const boardT = 0.27, over = 0.32, bulge = 0.42, locked = !can(i);
    const cloth = new THREE.Color(ex.cloth), sheenColor = cloth.clone().lerp(new THREE.Color('#d8bf94'), 0.22);
    const clothMat = new THREE.MeshPhysicalMaterial({ color: cloth, roughness: 0.86, sheen: 0.35, sheenRoughness: 0.75, sheenColor, bumpMap: weaveTex, bumpScale: 0.35 });
    const sp = paintSpine(v, Math.round(T * PXS * 1.15), Math.round(H * PXS));
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: tex(sp.col, true), ...ormPair(sp.orm), bumpMap: tex(sp.bump), bumpScale: 0.9, roughness: 1, metalness: 1, sheen: 0.3, sheenRoughness: 0.75, sheenColor
    });
    if (locked) { spineMat.color.setScalar(0.62); clothMat.color.multiplyScalar(0.62); }
    const root = new THREE.Group(); scene.add(root);
    const all = [];
    const add = (mesh, parent = root) => { mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); all.push(mesh); return mesh; };
    const sg = new THREE.CylinderGeometry(T / 2, T / 2, H, 48, 1, true, Math.PI, Math.PI);
    const pAttr = sg.attributes.position, uvAttr = sg.attributes.uv;
    for (let k = 0; k < pAttr.count; k++) uvAttr.setX(k, (pAttr.getZ(k) / (T / 2) + 1) / 2);
    uvAttr.needsUpdate = true;
    const spine = add(new THREE.Mesh(sg, spineMat)); spine.scale.x = bulge; spine.position.x = -W / 2;
    const bandPts = [];
    for (let k = 0; k <= 20; k++) { const a = (k / 20) * Math.PI; bandPts.push(new V3(-bulge * (T / 2) * Math.sin(a), 0, -(T / 2) * Math.cos(a))); }
    const bandGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bandPts), 28, 0.17, 8, false);
    for (const f of BANDS) { const bm = add(new THREE.Mesh(bandGeo, clothMat)); bm.position.set(-W / 2, H / 2 - f * H, 0); }
    const Wp = W - over - 0.25, Hp = H - over * 2, Tp = T - boardT * 2 - 0.04;
    const pages = add(new THREE.Mesh(new THREE.BoxGeometry(Wp, Hp, Tp), [foreMat, paperMat, giltMat, tailMat, paperMat, paperMat]));
    pages.position.x = -W / 2 + 0.25 + Wp / 2;
    const back = add(new THREE.Mesh(new THREE.BoxGeometry(W, H, boardT), [clothMat, clothMat, clothMat, clothMat, paperMat, clothMat]));
    back.position.z = -T / 2 + boardT / 2;
    const pivot = new THREE.Group(); pivot.position.set(-W / 2, 0, T / 2 - boardT / 2); root.add(pivot);
    const front = add(new THREE.Mesh(new THREE.BoxGeometry(W, H, boardT), [clothMat, clothMat, clothMat, clothMat, clothMat, paperMat]), pivot);
    front.position.x = W / 2;
    const hbGeo = new THREE.CylinderGeometry(0.17, 0.17, Tp, 10);
    for (const s of [1, -1]) { const hb = add(new THREE.Mesh(hbGeo, headbandMat)); hb.rotation.x = Math.PI / 2; hb.position.set(-W / 2 + 0.3, s * (Hp / 2 + 0.02), 0); }
    const rg = new THREE.PlaneGeometry(0.55, 7.5, 1, 10);
    for (let k = 0; k < rg.attributes.position.count; k++) rg.attributes.position.setZ(k, Math.sin((rg.attributes.position.getY(k) + 3.75) * 0.5) * 0.25);
    rg.computeVertexNormals();
    const ribbon = add(new THREE.Mesh(rg, ribbonMat));
    ribbon.position.set(-W / 2 + W * 0.36, -Hp / 2 - 2.6, 0.2); ribbon.rotation.set(0.05, 0.5, 0.06); ribbon.visible = getLast() === i;
    const slip = add(new THREE.Mesh(new THREE.PlaneGeometry(1.7, 6), slipMat));
    slip.position.set(-W / 2 + W * 0.62, Hp / 2 - 0.6, 0.1); slip.rotation.set(0, 0.7, 0.05); slip.visible = done(i);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(W + bulge * T * 0.5, H, T + 0.2), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.x = -bulge * T * 0.25; hit.userData.index = i; root.add(hit); hitboxes.push(hit);

    const cx = shelfX + T / 2; shelfX += T + GAP;
    const spineFront = -0.5 - jr() * 0.9;
    const b = {
      i, v, H, T, W, root, pivot, front, back, pages, spineMat, clothMat, paperMat, all, ribbon, slip, lockTint: locked ? 0.62 : 1,
      x: cx, zc: spineFront - (W / 2 + bulge * T / 2), yawJ: (jr() - 0.5) * 0.02, rollJ: (jr() - 0.5) * 0.008,
      hover: 0, lean: 0, open: 0, mode: 'shelf', seq: null, hi: null, sig: 0, pos: new V3(), quat: new Q()
    };
    shelfPose(b, b.pos, b.quat); root.position.copy(b.pos); root.quaternion.copy(b.quat); books.push(b);
    setLoader(0.3 + (0.45 * (i + 1)) / N, 'Binding volume ' + v.roman + '…');
    if (i % 2 === 1) await nextFrame();
  }
  return { books, hitboxes, booksW, foreMat };
}

export function buildShelfProps(THREE, scene, { booksW, woodMat, brass, brassDark, weaveTex, foreMat, tex, ormPair }) {
  const shape = new THREE.Shape();
  shape.moveTo(-6, 0); shape.lineTo(6, 0); shape.lineTo(6, 11.5);
  shape.quadraticCurveTo(6, 17.5, 0, 17.5); shape.quadraticCurveTo(-6, 17.5, -6, 11.5); shape.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 11.6, 2.6, 0, Math.PI * 2, true); shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.1, bevelSegments: 2, curveSegments: 32 });
  g.rotateY(Math.PI / 2);
  const end = new THREE.Mesh(g, brass); end.position.set(-booksW / 2 - 0.85, 0, -9.5); end.castShadow = end.receiveShadow = true; scene.add(end);
  const medal = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.22, 12, 48), brassDark);
  medal.rotation.y = Math.PI / 2; medal.position.set(-booksW / 2 - 0.55, 11.6, -9.5); scene.add(medal);

  const leathers = [['#2b1a12', 'CONCORDANCE', 'of the Prophets', 501], ['#16241f', 'LEXICON', 'Hebrew & Chaldee', 502]];
  const sx = booksW / 2 + 3.5, dims = [[25, 4.2, 18.5], [22.5, 3.4, 16.5]];
  let y = 0;
  leathers.forEach((L, k) => {
    const [w, h, d] = dims[k], s = paintFlatSpine(Math.round(w * 26), Math.round(h * 26), L[0], L[1], L[2], L[3]);
    const leather = new THREE.MeshPhysicalMaterial({ color: L[0], roughness: 0.62, sheen: 0.3, sheenColor: new THREE.Color('#a08060'), bumpMap: weaveTex, bumpScale: 0.25 });
    const sm = new THREE.MeshPhysicalMaterial({ map: tex(s.col, true), ...ormPair(s.orm), bumpMap: tex(s.bump), bumpScale: 0.7, roughness: 1, metalness: 1 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [foreMat, foreMat, leather, leather, sm, foreMat]);
    m.position.set(sx + w / 2 + (k ? 1.2 : 0), y + h / 2, -d / 2 - 0.8 - k * 1.1);
    m.rotation.y = k ? -0.045 : 0.025; m.castShadow = m.receiveShadow = true; scene.add(m); y += h;
  });
  const hg = new THREE.Group(); hg.position.set(sx + 12, y, -10.5); scene.add(hg);
  for (const yy of [0.45, 13.35]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.9, 40), woodMat); c.position.y = yy; c.castShadow = c.receiveShadow = true; hg.add(c); }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.4, p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 12, 12), brass);
    p.position.set(Math.cos(a) * 3.6, 6.9, Math.sin(a) * 3.6); p.castShadow = true; hg.add(p);
  }
  const prof = [], half = [[0.32, 0], [0.9, 0.5], [1.9, 1.4], [2.7, 2.6], [3.0, 3.7], [2.85, 4.7], [2.3, 5.5], [2.05, 6.0]];
  for (let k = half.length - 1; k >= 0; k--) prof.push(new THREE.Vector2(half[k][0], -half[k][1]));
  for (let k = 1; k < half.length; k++) prof.push(new THREE.Vector2(half[k][0], half[k][1]));
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.22, envMapIntensity: 2 }));
  glass.position.y = 6.9; hg.add(glass);
  const sandMat = new THREE.MeshStandardMaterial({ color: '#c9a46a', roughness: 0.95 });
  const sandBot = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.9, 40), sandMat); sandBot.position.y = 6.9 - 4.75; hg.add(sandBot);
  const sandTop = new THREE.Mesh(new THREE.ConeGeometry(2.55, 2.4, 40), sandMat); sandTop.rotation.x = Math.PI; sandTop.position.y = 6.9 + 2.0; hg.add(sandTop);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 6), sandMat); stream.position.y = 6.9 - 1.6; hg.add(stream);
  window.__sand = { sandTop, sandBot };
}

function buildCandleFlame(THREE, g, tex, wtop, LOWQ) {
  const fgeo = new THREE.PlaneGeometry(1.15, 2.7, 1, 1); fgeo.translate(0, 1.35, 0);
  const flameMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSway: { value: 0 }, uHeight: { value: 1 }, uFlick: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime, uSway, uHeight; varying vec2 vUv;
      void main() {
        vUv = uv; vec3 p = position; p.y *= uHeight; float k = uv.y * uv.y;
        p.x += (uSway + sin(uTime * 9.0) * 0.025 + sin(uTime * 15.7 + 1.3) * 0.016) * k * 2.0;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += p.xy; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime, uFlick; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float y = vUv.y; float n = noise(vec2((vUv.x - 0.5) * 4.0, y * 5.0 - uTime * 4.6));
        float x = vUv.x - 0.5 + (n - 0.5) * 0.11 * y;
        float w = 0.38 * pow(sin(clamp(y * 1.04, 0.0, 1.0) * 3.14159), 0.6) * (1.06 - y * 0.78);
        w *= 0.45 + 0.55 * smoothstep(0.0, 0.14, y);
        float d = abs(x) / max(w, 0.001);
        float body = smoothstep(1.0, 0.5, d) * smoothstep(1.0, 0.78, y + (n - 0.5) * 0.12);
        float core = smoothstep(0.6, 0.0, d) * smoothstep(0.72, 0.2, y) * smoothstep(0.05, 0.17, y);
        float blue = smoothstep(1.0, 0.25, d) * smoothstep(0.3, 0.04, y) * (1.0 - core);
        float dark = smoothstep(0.35, 0.0, d) * smoothstep(0.2, 0.07, y);
        vec3 col = vec3(1.0, 0.38, 0.06) * body; col = mix(col, vec3(1.0, 0.84, 0.5), core);
        col += vec3(0.12, 0.22, 0.95) * blue * 0.7; col *= 1.0 - dark * 0.6;
        float a = clamp(max(body, blue * 0.55), 0.0, 1.0);
        gl_FragColor = vec4(col * a * (2.0 + core * 3.0) * uFlick, a);
      }`
  });
  const flame = new THREE.Mesh(fgeo, flameMat);
  flame.position.set(0.06, wtop + 0.28, 0); flame.renderOrder = 10; flame.frustumCulled = false; g.add(flame);
  const haloC = mk(128, 128), hx = haloC.getContext('2d');
  const hg = hx.createRadialGradient(64, 64, 0, 64, 64, 64);
  hg.addColorStop(0, 'rgba(255,200,130,1)'); hg.addColorStop(0.18, 'rgba(255,160,80,0.45)');
  hg.addColorStop(0.5, 'rgba(255,120,50,0.1)'); hg.addColorStop(1, 'rgba(255,120,50,0)');
  hx.fillStyle = hg; hx.fillRect(0, 0, 128, 128);
  const haloTex = tex(haloC, true);
  const mkHalo = (size, op) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: op }));
    sp.scale.set(size, size, 1); sp.position.set(0.06, wtop + 1.2, 0); sp.renderOrder = 9; g.add(sp); return sp;
  };
  const halo = mkHalo(6.5, 0.55), haze = mkHalo(26, 0.09);
  const light = new THREE.PointLight('#ffa456', 0, 95, 1.25); light.position.set(0.06, wtop + 1.0, 0);
  if (!LOWQ) { light.castShadow = true; light.shadow.mapSize.set(512, 512); light.shadow.camera.near = 0.6; light.shadow.camera.far = 95; light.shadow.bias = -0.003; light.shadow.autoUpdate = false; }
  g.add(light);
  return { flame, flameMat, halo, haze, light };
}

export function buildCandleRig(THREE, scene, tex, booksW, LOWQ) {
  const V3 = THREE.Vector3, g = new THREE.Group();
  g.position.set(-booksW / 2 - 9.5, 0, -7.5); scene.add(g);
  const prof = [[0, 0], [4.1, 0], [4.35, 0.18], [4.3, 0.42], [3.6, 0.62], [2.2, 0.8], [1.25, 1.15], [0.95, 1.7], [1.35, 2.15], [1.3, 2.45], [0.8, 2.8], [0.62, 4.4], [0.72, 5.2], [1.15, 5.55], [0.8, 5.9], [0.9, 6.2], [2.1, 6.55], [2.25, 6.8], [2.05, 6.95], [1.25, 7.0], [1.25, 7.25], [0, 7.25]];
  const stick = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 56), new THREE.MeshStandardMaterial({ color: '#b08540', metalness: 1, roughness: 0.3 }));
  stick.castShadow = stick.receiveShadow = true; g.add(stick);
  const H = 7.6, R = 1.12, base = 7.0;
  const wprof = [[0, 0], [R, 0], [R, H - 0.3], [R * 1.03, H - 0.08], [R * 0.96, H + 0.04], [R * 0.78, H - 0.12], [R * 0.4, H - 0.32], [0, H - 0.38]];
  const wg = new THREE.LatheGeometry(wprof.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  const pa = wg.attributes.position, uv = wg.attributes.uv;
  for (let k = 0; k < pa.count; k++) {
    const x0 = pa.getX(k), y0 = pa.getY(k), z0 = pa.getZ(k), r0 = Math.hypot(x0, z0);
    uv.setY(k, y0 / (H + 0.05));
    if (r0 > 0.2) {
      const a = Math.atan2(z0, x0), f = 1 + 0.014 * Math.sin(a * 3 + y0 * 1.7) + 0.009 * Math.sin(a * 7 - y0 * 3.1) + 0.006 * Math.sin(y0 * 9.0 + a);
      pa.setX(k, x0 * f); pa.setZ(k, z0 * f);
    }
  }
  uv.needsUpdate = true; wg.computeVertexNormals();
  const waxC = mk(256, 512), wx = waxC.getContext('2d'), wr = rng(77);
  wx.fillStyle = '#eee1c3'; wx.fillRect(0, 0, 256, 512);
  for (let k = 0; k < 70; k++) {
    wx.fillStyle = wr() > 0.5 ? 'rgba(255,250,235,' + (0.05 + wr() * 0.12) + ')' : 'rgba(150,120,80,' + (0.03 + wr() * 0.07) + ')';
    wx.fillRect(wr() * 256, wr() * 120, 2 + wr() * 14, 300 + wr() * 260);
  }
  for (let k = 0; k < 4000; k++) { wx.fillStyle = 'rgba(120,95,60,' + wr() * 0.05 + ')'; wx.fillRect(wr() * 256, wr() * 512, 1 + wr() * 2, 1 + wr() * 2); }
  const glowC = mk(4, 256), gx = glowC.getContext('2d'), gg = gx.createLinearGradient(0, 256, 0, 0);
  gg.addColorStop(0, '#000'); gg.addColorStop(0.55, '#000'); gg.addColorStop(0.82, '#3a1806'); gg.addColorStop(0.95, '#c8641e'); gg.addColorStop(1, '#ffb060');
  gx.fillStyle = gg; gx.fillRect(0, 0, 4, 256);
  const waxMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', map: tex(waxC, true), bumpMap: tex(waxC), bumpScale: 0.6, roughness: 0.5, sheen: 0.5, sheenColor: new THREE.Color('#fff2d8'),
    sheenRoughness: 0.45, clearcoat: 0.15, clearcoatRoughness: 0.4, emissive: '#ffffff', emissiveMap: tex(glowC, true), emissiveIntensity: 1
  });
  const wax = new THREE.Mesh(wg, waxMat); wax.position.y = base; wax.castShadow = wax.receiveShadow = true; g.add(wax);
  const dr = rng(321);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + dr() * 0.6, len = 0.5 + Math.pow(dr(), 1.6) * 3.6, rad = 0.09 + dr() * 0.09, pts = [];
    for (let j = 0; j <= 14; j++) {
      const t = j / 14, r = t < 0.22 ? rad * Math.sin(Math.min(1, t / 0.22) * Math.PI * 0.5) : rad * (1 - (t - 0.22) / 0.78 * 0.55);
      pts.push(new THREE.Vector2(Math.max(0.001, r), t * len));
    }
    const drip = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), waxMat);
    drip.scale.set(1, 1, 0.5); drip.rotation.y = -a + Math.PI / 2;
    drip.position.set(Math.cos(a) * (R - rad * 0.15), base + H - 0.1 - len, Math.sin(a) * (R - rad * 0.15));
    drip.receiveShadow = false; g.add(drip);
  }
  const pool = new THREE.Mesh(new THREE.TorusGeometry(R + 0.12, 0.16, 8, 32), waxMat);
  pool.rotation.x = Math.PI / 2; pool.position.y = base + 0.12; g.add(pool);
  const wtop = base + H - 0.38;
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0, wtop, 0), new V3(0.03, wtop + 0.35, 0), new V3(0.12, wtop + 0.62, 0.02)]), 8, 0.045, 6, false), new THREE.MeshStandardMaterial({ color: '#1b120b', roughness: 0.9 })));
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a2a').multiplyScalar(3) }));
  ember.position.set(0.12, wtop + 0.62, 0.02); g.add(ember);
  const parts = buildCandleFlame(THREE, g, tex, wtop, LOWQ);
  return Object.assign({ g, waxMat, fl: 1, flT: 1, timer: 0, sway: 0, swayT: 0, swayTimer: 0, gust: 0, shimmer: 1, top: new V3(), base: new V3() }, parts);
}

export function buildDustAndComposer(THREE, scene, camera, renderer, mods, tex, stageW, stageH, DPR, LOWQ, REDUCED) {
  const DUST = REDUCED ? 0 : LOWQ ? 160 : 320;
  const dustGeo = new THREE.BufferGeometry();
  const dPos = new Float32Array(DUST * 3), dCol = new Float32Array(DUST * 3), dVel = new Float32Array(DUST * 3);
  for (let k = 0; k < DUST; k++) {
    dPos[k * 3] = (Math.random() - 0.5) * 80; dPos[k * 3 + 1] = Math.random() * 33; dPos[k * 3 + 2] = -6 + Math.random() * 40;
    dVel[k * 3] = (Math.random() - 0.5) * 0.25; dVel[k * 3 + 1] = (Math.random() - 0.5) * 0.18; dVel[k * 3 + 2] = (Math.random() - 0.5) * 0.2;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.16, map: tex(dotTexture(), true), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));

  let composer = null, shimmer = null;
  if (!LOWQ) {
    composer = new mods.EffectComposer(renderer);
    composer.setPixelRatio(DPR); composer.setSize(stageW(), stageH());
    composer.addPass(new mods.RenderPass(scene, camera));
    shimmer = new mods.ShaderPass({
      uniforms: { tDiffuse: { value: null }, uPos: { value: new THREE.Vector2(-1, -1) }, uTime: { value: 0 }, uAspect: { value: 1 }, uAmt: { value: 0 }, uScale: { value: 0.05 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform vec2 uPos; uniform float uTime, uAspect, uAmt, uScale; varying vec2 vUv;
        void main() {
          vec2 d = vUv - uPos; d.x *= uAspect;
          float up = smoothstep(-0.2 * uScale, 0.15 * uScale, d.y) * smoothstep(uScale * 2.6, uScale * 0.3, d.y);
          float spread = uScale * (0.28 + max(d.y, 0.0) / uScale * 0.22);
          float m = up * exp(-(d.x * d.x) / (spread * spread)) * uAmt;
          vec2 off = vec2(sin(vUv.y * 260.0 - uTime * 9.0) + 0.6 * sin(vUv.y * 143.0 - uTime * 6.3 + vUv.x * 40.0), 0.5 * cos(vUv.x * 190.0 + uTime * 7.0)) * 0.0016 * m;
          gl_FragColor = texture2D(tDiffuse, vUv + off);
        }`
    });
    composer.addPass(shimmer);
    composer.addPass(new mods.UnrealBloomPass(new THREE.Vector2(stageW() / 2, stageH() / 2), 0.22, 0.5, 0.92));
    composer.addPass(new mods.OutputPass());
  }
  return { DUST, dustGeo, dVel, composer, shimmer };
}
