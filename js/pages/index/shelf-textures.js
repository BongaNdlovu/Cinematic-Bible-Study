import { rng, fitLines, shade2, rgba } from '/js/pages/index/shelf-helpers.js';

export const BANDS = [0.13, 0.25, 0.70, 0.82];
export const COVER_ART = window.SHELF_COVERS || [];
const COVER_IMG = [];
const MOTIFS = [];
let WEAVE = null;

export const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

function tint(src, color, blur) {
  const c = mk(src.width, src.height), x = c.getContext('2d');
  if (blur) x.filter = 'blur(' + blur + 'px)';
  x.drawImage(src, 0, 0);
  x.filter = 'none';
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

export function initWeave() {
  const S = 128, c = mk(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), r = rng(7);
  for (let y = 0; y < S; y++) for (let i = 0; i < S; i++) {
    const cx = i % 4, cy = y % 4, blk = ((i >> 2) + (y >> 2)) & 1;
    const warp = Math.sin(((cx + 0.5) / 4) * Math.PI), weft = Math.sin(((cy + 0.5) / 4) * Math.PI);
    const v = 60 + (blk ? warp : weft) * 140 + (r() - 0.5) * 60;
    const o = (y * S + i) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.max(0, Math.min(255, v));
    img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  WEAVE = c;
  return c;
}

function paintCloth(x, w, h, color, seed, opts = {}) {
  const r = rng(seed);
  x.fillStyle = color;
  x.fillRect(0, 0, w, h);
  for (let k = 0; k < 30; k++) {
    const cx = r() * w, cy = r() * h, rad = (0.12 + r() * 0.5) * Math.max(w, h);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, r() > 0.55 ? 'rgba(255,236,200,0.05)' : 'rgba(0,0,0,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  x.save();
  x.globalAlpha = 0.2;
  x.globalCompositeOperation = 'overlay';
  x.fillStyle = x.createPattern(WEAVE, 'repeat');
  x.fillRect(0, 0, w, h);
  x.restore();
  x.save();
  for (let k = 0; k < (w * h) / 1800; k++) {
    x.globalAlpha = 0.03 + r() * 0.05;
    x.strokeStyle = r() > 0.5 ? '#fff3dc' : '#000';
    x.lineWidth = 0.6;
    const px = r() * w, py = r() * h, a = r() * Math.PI, l = 3 + r() * 9;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  x.restore();
  if (opts.wear !== false) {
    const e = Math.max(w, h) * 0.014;
    const edge = (x0, y0, x1, y1) => {
      const g = x.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(255,232,196,0.13)');
      g.addColorStop(1, 'rgba(255,232,196,0)');
      x.fillStyle = g;
    };
    edge(0, 0, 0, e); x.fillRect(0, 0, w, e);
    edge(0, h, 0, h - e); x.fillRect(0, h - e, w, e);
    if (opts.foreEdge === 'right') { edge(w, 0, w - e, 0); x.fillRect(w - e, 0, e, h); }
    if (opts.foreEdge === 'left') { edge(0, 0, e, 0); x.fillRect(0, 0, e, h); }
    const corners = opts.foreEdge === 'right' ? [[w, 0], [w, h]] : opts.foreEdge === 'left' ? [[0, 0], [0, h]] : [];
    for (const [cx, cy] of corners) {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, e * 3.2);
      g.addColorStop(0, 'rgba(255,226,186,0.24)');
      g.addColorStop(1, 'rgba(255,226,186,0)');
      x.fillStyle = g;
      x.fillRect(cx - e * 4, cy - e * 4, e * 8, e * 8);
    }
  }
}

function goldLayer(mask) {
  const w = mask.width, h = mask.height, c = mk(w, h), x = c.getContext('2d');
  x.drawImage(mask, 0, 0);
  x.globalCompositeOperation = 'source-in';
  const g = x.createLinearGradient(0, 0, w * 0.7, h);
  g.addColorStop(0, '#d2a24a'); g.addColorStop(0.3, '#ecc571'); g.addColorStop(0.5, '#f5d892');
  g.addColorStop(0.72, '#dcae55'); g.addColorStop(1, '#c19040');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  return c;
}

function surface(w, h, o) {
  const baseC = mk(w, h), bx = baseC.getContext('2d');
  o.base(bx, w, h);
  let blindC = null;
  if (o.blind) {
    blindC = mk(w, h);
    const b = blindC.getContext('2d');
    b.fillStyle = b.strokeStyle = '#fff';
    o.blind(b, w, h);
  }
  const foilC = mk(w, h), f = foilC.getContext('2d');
  f.fillStyle = f.strokeStyle = '#fff';
  if (o.foil) o.foil(f, w, h);
  const r = rng(o.seed || 3);
  f.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < (w * h) / 700; k++) {
    f.globalAlpha = r() * 0.55;
    f.beginPath(); f.arc(r() * w, r() * h, r() * 1.8 + 0.3, 0, 7); f.fill();
  }
  f.globalAlpha = 1;
  f.globalCompositeOperation = 'source-over';

  const col = mk(w, h), c = col.getContext('2d');
  c.drawImage(baseC, 0, 0);
  if (blindC) {
    c.globalAlpha = 0.45; c.drawImage(tint(blindC, '#000', 1.2), 0, 0);
    c.globalAlpha = 0.12; c.drawImage(tint(blindC, '#fff2d6', 0.8), -1, -1);
    c.globalAlpha = 1;
  }
  c.globalAlpha = 0.6; c.drawImage(tint(foilC, '#000', 1.6), 0, 1.4); c.globalAlpha = 1;
  c.drawImage(goldLayer(foilC), 0, 0);

  const orm = mk(w, h), m = orm.getContext('2d');
  const cr = Math.round((o.clothRough ?? 0.86) * 255), fr = Math.round((o.foilRough ?? 0.3) * 255);
  m.fillStyle = 'rgb(0,' + cr + ',0)';
  m.fillRect(0, 0, w, h);
  if (blindC) m.drawImage(tint(blindC, 'rgb(0,' + Math.round(cr * 0.78) + ',0)'), 0, 0);
  m.drawImage(tint(foilC, 'rgb(0,' + fr + ',255)'), 0, 0);

  const bump = mk(w, h), bb = bump.getContext('2d');
  bb.fillStyle = '#8c8c8c';
  bb.fillRect(0, 0, w, h);
  bb.globalAlpha = 0.6;
  bb.fillStyle = bb.createPattern(WEAVE, 'repeat');
  bb.fillRect(0, 0, w, h);
  bb.globalAlpha = 1;
  if (o.bumpExtra) o.bumpExtra(bb, w, h);
  if (blindC) bb.drawImage(tint(blindC, '#2c2c2c', 1.6), 0, 0);
  bb.drawImage(tint(foilC, '#404040', 1.1), 0, 0);
  return { col, orm, bump };
}

function spaced(x, px) { try { x.letterSpacing = px + 'px'; } catch (e) {} }

function spandrel(x, cx, cy, s, sx, sy, lw) {
  x.save(); x.translate(cx, cy); x.scale(sx, sy);
  const k = s / 32; x.lineWidth = lw;
  x.beginPath(); x.moveTo(0, 30 * k); x.lineTo(0, 0); x.lineTo(30 * k, 0); x.stroke();
  x.beginPath(); x.moveTo(4.5 * k, 22 * k); x.lineTo(4.5 * k, 4.5 * k); x.lineTo(22 * k, 4.5 * k); x.stroke();
  x.beginPath(); x.moveTo(0, 13 * k); x.bezierCurveTo(7 * k, 13 * k, 13 * k, 7 * k, 13 * k, 0); x.stroke();
  x.beginPath(); x.moveTo(9 * k, 13 * k); x.quadraticCurveTo(17 * k, 17 * k, 13 * k, 9 * k); x.stroke();
  x.beginPath(); x.arc(9.5 * k, 9.5 * k, 1.9 * k, 0, 7); x.fill();
  x.beginPath(); x.arc(26 * k, 4.5 * k, 1.1 * k, 0, 7); x.fill();
  x.beginPath(); x.arc(4.5 * k, 26 * k, 1.1 * k, 0, 7); x.fill();
  x.restore();
}
function diamond(x, cx, cy, r) {
  x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r * 0.62, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r * 0.62, cy); x.closePath(); x.fill();
}
function fleuron(x, cx, cy, r) {
  diamond(x, cx, cy, r);
  diamond(x, cx - r * 1.25, cy, r * 0.42);
  diamond(x, cx + r * 1.25, cy, r * 0.42);
  diamond(x, cx, cy - r * 1.35, r * 0.32);
  diamond(x, cx, cy + r * 1.35, r * 0.32);
}
function printerMark(x, cx, cy, s, lw) {
  x.save(); x.translate(cx - s / 2, cy - s / 2);
  const k = s / 60; x.scale(k, k); x.lineWidth = lw / k;
  x.beginPath(); x.arc(30, 30, 26, 0, 7); x.stroke();
  x.setLineDash([2, 2]); x.beginPath(); x.arc(30, 30, 22, 0, 7); x.stroke(); x.setLineDash([]);
  x.stroke(new Path2D('M30 8 L30 52 M14 22 L46 22 M18 42 L42 42'));
  x.stroke(new Path2D('M30 14 L35 30 L30 46 L25 30 Z'));
  x.beginPath(); x.arc(30, 30, 3, 0, 7); x.fill();
  x.restore();
}

function motifSVG(index) {
  const M = 'fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
  const F = 'fill="none" stroke="#fff" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"';
  const D = 'fill="none" stroke="#fff" stroke-width="1" stroke-dasharray="1.5 2.5"';
  const ring = '<circle cx="50" cy="50" r="46" ' + M + '/><circle cx="50" cy="50" r="43" ' + D + '/><circle cx="50" cy="50" r="39" ' + F + '/>';
  const motifs = [
    ring + '<circle cx="50" cy="50" r="27" ' + F + '/><path d="M50 6 L50 94 M6 50 L94 50" ' + F + '/><path d="M19 19 L81 81 M81 19 L19 81" ' + D + '/><polygon points="50,12 56,44 88,50 56,56 50,88 44,56 12,50 44,44" ' + M + '/><polygon points="50,24 54,46 76,50 54,54 50,76 46,54 24,50 46,46" ' + F + '/><circle cx="50" cy="50" r="6" ' + M + '/><circle cx="50" cy="50" r="2" fill="#fff"/>',
    ring + '<path d="M30 74 L70 74 M35 69 L65 69" ' + M + '/><path d="M46 48 L46 69 M54 48 L54 69 M50 48 L50 69" ' + F + '/><path d="M29 33 C29 50, 71 50, 71 33 Z" ' + M + '/><path d="M33 36 C33 46, 67 46, 67 36" ' + F + '/><path d="M26 27 L35 17 L43 24 L50 15 L57 24 L65 17 L74 27 Z" ' + M + '/><circle cx="50" cy="12" r="2" fill="#fff"/><circle cx="35" cy="14" r="1.5" fill="#fff"/><circle cx="65" cy="14" r="1.5" fill="#fff"/>',
    ring + '<polygon points="50,14 75,78 25,78" ' + M + '/><polygon points="50,19 71,75 29,75" ' + F + '/><line x1="42" y1="34" x2="58" y2="34" ' + M + '/><line x1="37" y1="47" x2="63" y2="47" ' + M + '/><line x1="32" y1="60" x2="68" y2="60" ' + M + '/><line x1="28" y1="70" x2="72" y2="70" ' + F + '/><polygon points="69,18 84,26 79,40 64,34" ' + M + '/><path d="M64 34 L48 52 M66 28 L55 38" ' + D + '/>',
    ring + '<path d="M25 78 L25 42 A25 25 0 0 1 75 42 L75 78 Z" ' + M + '/><path d="M30 78 L30 43 A20 20 0 0 1 70 43 L70 78" ' + F + '/><path d="M50 20 C60 36, 40 46, 50 66 C60 46, 40 36, 50 20 Z" ' + M + '/><path d="M38 35 C44 47, 34 55, 40 72" ' + M + '/><path d="M62 35 C56 47, 66 55, 60 72" ' + M + '/><circle cx="50" cy="36" r="10" ' + D + '/>',
    ring + '<circle cx="50" cy="50" r="31" ' + D + '/><circle cx="50" cy="50" r="21" ' + F + '/><path d="M33 77 L43 53 L57 53 L67 77" ' + M + '/><line x1="20" y1="50" x2="80" y2="50" ' + M + '/><line x1="39" y1="58" x2="61" y2="58" ' + F + '/><path d="M50 15 L50 42 M35 23 L50 38 L65 23 M41 18 L50 28 L59 18" ' + M + '/>',
    ring + '<line x1="50" y1="14" x2="50" y2="82" ' + M + '/><path d="M35 82 L65 82 M41 78 L59 78" ' + M + '/><line x1="21" y1="36" x2="79" y2="28" ' + M + '/><path d="M21 36 L14 56 L28 56 Z" ' + M + '/><path d="M79 28 L72 48 L86 48 Z" ' + M + '/><circle cx="50" cy="32" r="4" ' + M + '/>',
    ring + '<rect x="29" y="21" width="42" height="56" rx="21" ' + M + '/><rect x="33" y="25" width="34" height="48" rx="17" ' + F + '/><line x1="50" y1="21" x2="50" y2="77" ' + M + '/><line x1="29" y1="45" x2="71" y2="45" ' + M + '/><line x1="29" y1="60" x2="71" y2="60" ' + M + '/><circle cx="50" cy="34" r="5.5" ' + M + '/>',
    ring + '<circle cx="50" cy="50" r="28" ' + F + '/><path d="M15 62 Q32 51 50 62 T85 62" ' + M + '/><path d="M18 70 Q35 59 50 70 T82 70" ' + M + '/><path d="M24 77 Q38 68 50 77 T76 77" ' + F + '/><polygon points="50,14 55,28 70,28 58,36 62,50 50,41 38,50 42,36 30,28 45,28" ' + M + '/><circle cx="50" cy="34" r="4" ' + F + '/>',
    ring + '<path d="M50 20 L50 79 M35 79 L65 79 M40 75 L60 75" ' + M + '/><path d="M36 36 C36 50, 64 50, 64 36" ' + M + '/><path d="M28 31 C28 56, 72 56, 72 31" ' + M + '/><path d="M20 26 C20 63, 80 63, 80 26" ' + F + '/><circle cx="50" cy="18" r="2.5" fill="#fff"/>',
    ring + '<circle cx="50" cy="50" r="32" ' + M + '/><circle cx="50" cy="50" r="28" ' + D + '/><circle cx="50" cy="50" r="16" ' + M + '/><line x1="50" y1="8" x2="50" y2="92" ' + F + '/><line x1="8" y1="50" x2="92" y2="50" ' + F + '/><line x1="20" y1="20" x2="80" y2="80" ' + F + '/><line x1="80" y1="20" x2="20" y2="80" ' + F + '/><polygon points="50,30 55,45 70,50 55,55 50,70 45,55 30,50 45,45" ' + M + '/>',
    ring + '<rect x="26" y="26" width="48" height="48" transform="rotate(45 50 50)" ' + M + '/><rect x="26" y="26" width="48" height="48" ' + M + '/><rect x="31" y="31" width="38" height="38" transform="rotate(22.5 50 50)" ' + F + '/><circle cx="50" cy="50" r="12" ' + M + '/><circle cx="50" cy="50" r="4" fill="#fff"/>'
  ];
  return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 100 100">' + motifs[index % motifs.length] + '</svg>';
}

export async function loadMotifs(vols) {
  await Promise.all(vols.map(async (v) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(motifSVG(v.i));
    try { await img.decode(); } catch (e) {}
    MOTIFS[v.i] = img;
  }));
}

export function paintSpine(v, w, h) {
  const ex = v.ex, seed = 900 + v.i * 31;
  const labelTop = (BANDS[1] + 0.022) * h, labelBot = (BANDS[2] - 0.022) * h;
  return surface(w, h, {
    seed, clothRough: 0.84, foilRough: 0.26,
    base: (x) => {
      paintCloth(x, w, h, ex.cloth, seed, { wear: false });
      const lx = w * 0.1, lw = w * 0.8;
      const g = x.createLinearGradient(lx, 0, lx + lw, 0);
      g.addColorStop(0, shade2(ex.labelHue, -0.3)); g.addColorStop(0.35, shade2(ex.labelHue, 0.12));
      g.addColorStop(0.7, ex.labelHue); g.addColorStop(1, shade2(ex.labelHue, -0.35));
      x.fillStyle = g; x.fillRect(lx, labelTop, lw, labelBot - labelTop);
      const r = rng(seed + 5);
      for (let k = 0; k < 400; k++) {
        x.fillStyle = 'rgba(' + (r() > 0.5 ? '255,240,220' : '0,0,0') + ',' + (0.03 + r() * 0.05) + ')';
        x.fillRect(lx + r() * lw, labelTop + r() * (labelBot - labelTop), 1 + r() * 2, 1 + r() * 2);
      }
      const sg = x.createLinearGradient(0, 0, 0, h * 0.04);
      sg.addColorStop(0, 'rgba(255,230,190,0.16)'); sg.addColorStop(1, 'rgba(255,230,190,0)');
      x.fillStyle = sg; x.fillRect(0, 0, w, h * 0.04);
      const tg = x.createLinearGradient(0, h, 0, h * 0.96);
      tg.addColorStop(0, 'rgba(255,230,190,0.2)'); tg.addColorStop(1, 'rgba(255,230,190,0)');
      x.fillStyle = tg; x.fillRect(0, h * 0.96, w, h * 0.04);
    },
    bumpExtra: (b) => { b.fillStyle = '#7a7a7a'; b.fillRect(w * 0.1, labelTop, w * 0.8, labelBot - labelTop); },
    foil: (x) => {
      const lw = Math.max(1.5, h * 0.0016);
      const line = (y, t) => { x.fillRect(w * 0.04, y - t / 2, w * 0.92, t); };
      line(h * 0.022, lw * 1.6); line(h * 0.03, lw * 0.8);
      line(h * 0.978, lw * 1.6); line(h * 0.97, lw * 0.8);
      for (const b of BANDS) { line(b * h - h * 0.017, lw); line(b * h + h * 0.017, lw); }
      fleuron(x, w / 2, (0.03 + BANDS[0]) / 2 * h, w * 0.11);
      const cy2 = (BANDS[0] + BANDS[1]) / 2 * h, R = Math.min(w * 0.3, (BANDS[1] - BANDS[0]) * h * 0.36);
      x.lineWidth = lw * 1.2; x.beginPath(); x.arc(w / 2, cy2, R, 0, 7); x.stroke();
      x.lineWidth = lw * 0.6; x.beginPath(); x.arc(w / 2, cy2, R * 0.86, 0, 7); x.stroke();
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const numSize = R * (v.roman.length > 3 ? 0.62 : v.roman.length > 2 ? 0.78 : 1.0);
      x.font = '600 ' + numSize + 'px Cinzel, serif'; x.fillText(v.roman, w / 2, cy2 + R * 0.05);
      x.fillRect(w * 0.1, labelTop, w * 0.8, lw); x.fillRect(w * 0.1, labelBot - lw, w * 0.8, lw);
      x.save(); x.translate(w / 2, (labelTop + labelBot) / 2); x.rotate(Math.PI / 2);
      const avail = (labelBot - labelTop) * 0.86;
      const fit = fitLines(x, v.spineTitle.toUpperCase(), (sz) => '600 ' + sz + 'px Cinzel, serif', avail, 2, w * 0.3, w * 0.13);
      x.font = '600 ' + fit.size + 'px Cinzel, serif'; spaced(x, fit.size * 0.06);
      const gap = fit.size * 1.12;
      fit.lines.forEach((l, k) => x.fillText(l, 0, (k - (fit.lines.length - 1) / 2) * gap));
      x.restore();
      const cy4 = (BANDS[2] + BANDS[3]) / 2 * h;
      diamond(x, w / 2, cy4, w * 0.09);
      x.lineWidth = lw * 0.7;
      x.beginPath(); x.moveTo(w * 0.22, cy4); x.lineTo(w * 0.38, cy4); x.moveTo(w * 0.62, cy4); x.lineTo(w * 0.78, cy4); x.stroke();
      const cy5 = (BANDS[3] + 0.97) / 2 * h;
      x.font = '500 ' + (w * 0.15) + 'px Cinzel, serif'; spaced(x, w * 0.02); x.fillText('D·H·P', w / 2, cy5 - w * 0.13);
      x.font = '500 ' + (w * 0.1) + 'px Cinzel, serif'; x.fillText('MMXXVI', w / 2, cy5 + w * 0.1);
    }
  });
}

export function ensureCoverArt(i) {
  if (COVER_IMG[i] || !COVER_ART[i]) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = COVER_ART[i];
  COVER_IMG[i] = img;
  img.decode().then(() => { img.cxReady = true; }, () => { img.cxReady = true; });
}
function artReady(i) { const a = COVER_IMG[i]; return !!(a && a.cxReady && a.naturalWidth); }
export function artPending(i) { const a = COVER_IMG[i]; return !!(a && !a.cxReady); }

function frontArtLayout(v, u, h, tw) {
  const m = mk(1, 1).getContext('2d');
  const volY = h - 9 * u;
  const subFont = (sz) => 'italic 500 ' + sz + 'px Newsreader, serif';
  let sl = v.sub ? fitLines(m, v.sub, subFont, tw, 2, 3.8 * u, 2.8 * u) : { lines: [], size: 0 };
  if (sl.lines.length === 2) {
    m.font = subFont(sl.size);
    if (m.measureText(sl.lines[1]).width < tw * 0.4) {
      const even = fitLines(m, v.sub, subFont, tw * 0.74, 2, sl.size, 2.8 * u);
      if (even.lines.length === 2) sl = even;
    }
  }
  const tf = fitLines(m, v.title, (sz) => '400 ' + sz + 'px Newsreader, serif', tw, 3, 8.6 * u, 5.2 * u);
  const subY = volY - 8.2 * u - (sl.lines.length - 1) * sl.size * 1.22;
  const titleY = (sl.lines.length ? subY - sl.size * 1.5 : volY - 8.2 * u) - (tf.lines.length - 1) * tf.size * 1.04;
  return { volY, sl, tf, subY, titleY, pressY: titleY - tf.size * 1.05 };
}

function paintFrontArt(v, w, h) {
  const ex = v.ex, seed = 100 + v.i * 17, u = w / 100, art = COVER_IMG[v.i];
  const L = 8.4 * u, R = w - 4.2 * u, x0 = L + 6 * u, tw = R - x0 - 6 * u;
  const lay = frontArtLayout(v, u, h, tw);
  return surface(w, h, {
    seed,
    base: (x) => {
      paintCloth(x, w, h, ex.cloth, seed, { foreEdge: 'right' });
      const pw = w - L, s = Math.max(pw / art.naturalWidth, h / art.naturalHeight);
      const dw = art.naturalWidth * s, dh = art.naturalHeight * s;
      x.drawImage(art, L + (pw - dw) / 2, 0, dw, dh);
      const vg = x.createRadialGradient(L + pw / 2, h * 0.36, h * 0.18, L + pw / 2, h * 0.36, h * 0.78);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
      x.fillStyle = vg; x.fillRect(L, 0, pw, h);
      const fade = x.createLinearGradient(0, h * 0.5, 0, h);
      fade.addColorStop(0, rgba(ex.cloth, 0)); fade.addColorStop(0.42, rgba(ex.cloth, 0.86));
      fade.addColorStop(0.7, rgba(ex.cloth, 0.97)); fade.addColorStop(1, rgba(ex.cloth, 1));
      x.fillStyle = fade; x.fillRect(L, h * 0.5, pw, h * 0.5);
      if (WEAVE) { x.globalAlpha = 0.08; x.fillStyle = x.createPattern(WEAVE, 'repeat'); x.fillRect(L, 0, pw, h); x.globalAlpha = 1; }
      x.textAlign = 'left'; x.textBaseline = 'alphabetic';
      x.fillStyle = '#f1e6cc'; let y = lay.titleY;
      x.font = '400 ' + lay.tf.size + 'px Newsreader, serif';
      lay.tf.lines.forEach((l) => { x.fillText(l, x0, y); y += lay.tf.size * 1.04; });
      x.fillStyle = 'rgba(232,218,190,0.82)'; y = lay.subY;
      x.font = 'italic 500 ' + lay.sl.size + 'px Newsreader, serif';
      lay.sl.lines.forEach((l) => { x.fillText(l, x0, y); y += lay.sl.size * 1.22; });
    },
    blind: (x) => { x.fillRect(3.4 * u, 0, 1.3 * u, h); },
    foil: (x) => {
      x.textAlign = 'left'; x.textBaseline = 'alphabetic';
      x.font = '600 ' + (2.4 * u) + 'px Cinzel, serif'; spaced(x, 0.7 * u); x.fillText('VOLUME ' + v.roman, x0, lay.volY);
      x.font = '600 ' + (2.2 * u) + 'px Cinzel, serif'; spaced(x, 0.6 * u); x.fillText('THE HISTORICIST PRESS', x0, lay.pressY);
      spaced(x, 0); x.fillRect(x0, lay.volY - 4.6 * u, 10 * u, 0.22 * u);
    }
  });
}

export function paintFront(v, w, h) {
  if (artReady(v.i)) return paintFrontArt(v, w, h);
  const ex = v.ex, seed = 100 + v.i * 17, u = w / 100;
  const L = 8.4 * u, R = w - 4.2 * u, cx = (L + R) / 2, medY = h * 0.385, medR = 27 * u;
  const cartTop = h * 0.64, cartBot = h * 0.885;
  return surface(w, h, {
    seed,
    base: (x) => paintCloth(x, w, h, ex.cloth, seed, { foreEdge: 'right' }),
    blind: (x) => {
      x.fillRect(3.4 * u, 0, 1.3 * u, h);
      x.lineWidth = 0.5 * u; x.strokeRect(L - 1.6 * u, 3.0 * u, R - L + 2.6 * u, h - 6 * u);
      x.beginPath(); x.arc(cx, medY, medR, 0, 7); x.fill();
      x.lineWidth = 0.35 * u; x.strokeRect(L + 6 * u, cartTop - 1.6 * u, R - L - 12 * u, cartBot - cartTop + 3.2 * u);
    },
    foil: (x) => {
      x.lineWidth = 0.6 * u; x.strokeRect(L + 1.2 * u, 5.4 * u, R - L - 3.4 * u, h - 10.8 * u);
      x.lineWidth = 0.24 * u; x.strokeRect(L + 3 * u, 7.2 * u, R - L - 7 * u, h - 14.4 * u);
      const s = 9 * u, ix0 = L + 3 * u, iy0 = 7.2 * u, ix1 = R - 4 * u, iy1 = h - 7.2 * u;
      spandrel(x, ix0 + 1 * u, iy0 + 1 * u, s, 1, 1, 0.35 * u);
      spandrel(x, ix1 - 1 * u, iy0 + 1 * u, s, -1, 1, 0.35 * u);
      spandrel(x, ix0 + 1 * u, iy1 - 1 * u, s, 1, -1, 0.35 * u);
      spandrel(x, ix1 - 1 * u, iy1 - 1 * u, s, -1, -1, 0.35 * u);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '600 ' + (2.6 * u) + 'px Cinzel, serif'; spaced(x, 0.9 * u);
      x.fillText('THE HISTORICIST PRESS', cx, 12.8 * u); spaced(x, 0);
      x.fillRect(cx - 16 * u, 15.4 * u, 32 * u, 0.22 * u); diamond(x, cx, 15.5 * u, 0.9 * u);
      x.lineWidth = 0.55 * u; x.beginPath(); x.arc(cx, medY, medR + 1.6 * u, 0, 7); x.stroke();
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * Math.PI * 2;
        x.beginPath(); x.arc(cx + Math.cos(a) * (medR + 3.4 * u), medY + Math.sin(a) * (medR + 3.4 * u), 0.32 * u, 0, 7); x.fill();
      }
      const img = MOTIFS[v.i];
      if (img && img.complete) x.drawImage(img, cx - medR * 0.9, medY - medR * 0.9, medR * 1.8, medR * 1.8);
      x.lineWidth = 0.4 * u; x.strokeRect(L + 7.5 * u, cartTop, R - L - 15 * u, cartBot - cartTop);
      const tw = R - L - 22 * u;
      x.font = '500 ' + (2.3 * u) + 'px "JetBrains Mono", monospace'; spaced(x, 0.5 * u);
      x.fillText((v.scripture + ' · ' + ex.horizon).toUpperCase(), cx, cartTop + 4 * u, tw); spaced(x, 0);
      const tf = fitLines(x, v.title.toUpperCase(), (sz) => '600 ' + sz + 'px Cinzel, serif', tw, 3, 6.6 * u, 3.6 * u);
      const subText = v.sub || '';
      x.font = 'italic 500 ' + (3.5 * u) + 'px Newsreader, serif';
      const sl = subText ? fitLines(x, subText, (sz) => 'italic 500 ' + sz + 'px Newsreader, serif', tw, 2, 3.6 * u, 2.6 * u) : { lines: [], size: 0 };
      const tH = tf.lines.length * tf.size * 1.12, sH = sl.lines.length * sl.size * 1.25;
      let y = (cartTop + 7 * u + cartBot) / 2 - (tH + (sH ? sH + 2 * u : 0)) / 2 + tf.size * 0.56;
      x.font = '600 ' + tf.size + 'px Cinzel, serif'; spaced(x, tf.size * 0.03);
      tf.lines.forEach((l) => { x.fillText(l, cx, y); y += tf.size * 1.12; }); spaced(x, 0);
      if (sl.lines.length) {
        y += 2 * u - tf.size * 0.12;
        x.font = 'italic 500 ' + sl.size + 'px Newsreader, serif';
        sl.lines.forEach((l) => { x.fillText(l, cx, y); y += sl.size * 1.25; });
      }
      x.font = '600 ' + (2.6 * u) + 'px Cinzel, serif'; spaced(x, 0.8 * u);
      x.fillText('VOLUME ' + v.roman, cx, h - 11.6 * u); spaced(x, 0);
      x.fillRect(cx - 22 * u, h - 11.7 * u, 8 * u, 0.2 * u); x.fillRect(cx + 14 * u, h - 11.7 * u, 8 * u, 0.2 * u);
    }
  });
}

export function paintBack(v, w, h) {
  const ex = v.ex, seed = 300 + v.i * 13, u = w / 100, L = 4.2 * u, R = w - 8.4 * u, cx = (L + R) / 2;
  return surface(w, h, {
    seed,
    base: (x) => paintCloth(x, w, h, ex.cloth, seed, { foreEdge: 'left' }),
    blind: (x) => {
      x.fillRect(w - 4.7 * u, 0, 1.3 * u, h);
      x.lineWidth = 0.5 * u; x.strokeRect(L + 1 * u, 3 * u, R - L - 1 * u, h - 6 * u);
      x.lineWidth = 0.22 * u; x.strokeRect(L + 3 * u, 5 * u, R - L - 5 * u, h - 10 * u);
      printerMark(x, cx, h * 0.27, 30 * u, 0.6 * u);
    },
    foil: (x) => {
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '500 ' + (2.3 * u) + 'px "JetBrains Mono", monospace'; spaced(x, 0.5 * u);
      x.fillText('HISTORICIST ARCHIVAL PRESS · SITTING ' + v.roman, cx, 11 * u); spaced(x, 0);
      x.fillRect(cx - 20 * u, 13.4 * u, 40 * u, 0.2 * u);
      const qf = fitLines(x, ex.backQuote, (s) => 'italic 400 ' + s + 'px Newsreader, serif', R - L - 22 * u, 7, 4.6 * u, 3.2 * u);
      x.font = 'italic 400 ' + qf.size + 'px Newsreader, serif';
      let y = h * 0.56 - (qf.lines.length - 1) * qf.size * 0.7;
      qf.lines.forEach((l) => { x.fillText(l, cx, y); y += qf.size * 1.4; });
      fleuron(x, cx, y + 2 * u, 1.3 * u);
      x.fillRect(L + 8 * u, h - 21 * u, R - L - 16 * u, 0.2 * u);
      x.textAlign = 'left'; x.font = '500 ' + (2.2 * u) + 'px "JetBrains Mono", monospace'; spaced(x, 0.3 * u);
      x.fillText('CAT. NO. ' + v.cat, L + 8 * u, h - 16 * u);
      x.fillText(ex.binding.toUpperCase(), L + 8 * u, h - 12.5 * u); spaced(x, 0);
      x.textAlign = 'center'; x.lineWidth = 0.4 * u;
      const sx = R - 15 * u, sy = h - 14.5 * u;
      x.beginPath(); x.arc(sx, sy, 5.5 * u, 0, 7); x.stroke();
      x.lineWidth = 0.2 * u; x.beginPath(); x.arc(sx, sy, 4.6 * u, 0, 7); x.stroke();
      x.font = '600 ' + (v.roman.length > 3 ? 2.4 : 3.2) * u + 'px Cinzel, serif';
      x.fillText(v.roman, sx, sy + 0.2 * u);
    }
  });
}

function marble(w, h, seed, pal) {
  const r = rng(seed), a = mk(w, h), x = a.getContext('2d');
  x.fillStyle = pal[0]; x.fillRect(0, 0, w, h);
  for (let k = 0; k < 1400; k++) {
    const cx = r() * w, cy = r() * h, rad = 1.5 + Math.pow(r(), 3) * 16;
    x.fillStyle = pal[1 + Math.floor(r() * (pal.length - 1))]; x.globalAlpha = 0.85;
    x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.fill();
    x.globalAlpha = 0.5; x.strokeStyle = 'rgba(15,10,6,0.8)'; x.lineWidth = 1; x.stroke();
  }
  x.globalAlpha = 1;
  const b = mk(w, h), bx = b.getContext('2d');
  for (let y = 0; y < h; y++) {
    const off = Math.sin(y * 0.06 + seed) * 26 + Math.sin(y * 0.017 + seed * 0.3) * 30;
    bx.drawImage(a, 0, y, w, 1, off, y, w, 1); bx.drawImage(a, 0, y, w, 1, off - Math.sign(off || 1) * w, y, w, 1);
  }
  const c = mk(w, h), cx2 = c.getContext('2d');
  for (let X = 0; X < w; X++) {
    const off = Math.sin(X * 0.09 + seed * 2) * 9 + Math.sin(X * 0.021) * 16;
    cx2.drawImage(b, X, 0, 1, h, X, off, 1, h); cx2.drawImage(b, X, 0, 1, h, X, off - Math.sign(off || 1) * h, 1, h);
  }
  const d = mk(w, h), dx = d.getContext('2d');
  for (let y = 0; y < h; y++) {
    const off = Math.sin(y * 0.45 + seed) * 4;
    dx.drawImage(c, 0, y, w, 1, off, y, w, 1); dx.drawImage(c, 0, y, w, 1, off - Math.sign(off || 1) * w, y, w, 1);
  }
  return d;
}

export function paintEndpaper(v, w, h, hinge, plate) {
  const ex = v.ex, u = w / 100, seed = 500 + v.i * 7 + (plate ? 0 : 3);
  const c = mk(w, h), x = c.getContext('2d');
  paintCloth(x, w, h, shade2(ex.cloth, -0.25), seed, { wear: false });
  const m = 3.2 * u, gutter = 0.9 * u;
  const rx = hinge === 'right' ? m : gutter, ry = m, rw = w - m - gutter, rh = h - 2 * m;
  const mb = marble(Math.round(rw / 1.5), Math.round(rh / 1.5), seed, ex.marble);
  x.imageSmoothingQuality = 'high'; x.filter = 'blur(0.7px)'; x.drawImage(mb, rx, ry, rw, rh); x.filter = 'none';
  const sh = x.createLinearGradient(rx, 0, rx + rw, 0);
  sh.addColorStop(0, 'rgba(0,0,0,0.25)'); sh.addColorStop(0.08, 'rgba(0,0,0,0)'); sh.addColorStop(0.92, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.3)');
  x.fillStyle = sh; x.fillRect(rx, ry, rw, rh);
  x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 0.4 * u; x.strokeRect(rx, ry, rw, rh);
  if (plate) {
    const pw = 52 * u, ph = 34 * u, px = w / 2 - pw / 2 + (hinge === 'right' ? -1.5 * u : 1.5 * u), py = h * 0.44 - ph / 2;
    x.save(); x.translate(px + pw / 2, py + ph / 2); x.rotate(-0.012);
    x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = 2.2 * u; x.shadowOffsetY = 0.6 * u;
    x.fillStyle = '#eee3c9'; x.fillRect(-pw / 2, -ph / 2, pw, ph); x.shadowColor = 'transparent';
    const pr = rng(seed + 2);
    for (let k = 0; k < 160; k++) { x.fillStyle = 'rgba(120,90,40,' + (pr() * 0.08) + ')'; x.beginPath(); x.arc((pr() - 0.5) * pw, (pr() - 0.5) * ph, pr() * 1.6 * u, 0, 7); x.fill(); }
    x.strokeStyle = '#8a6d38'; x.lineWidth = 0.35 * u; x.strokeRect(-pw / 2 + 2 * u, -ph / 2 + 2 * u, pw - 4 * u, ph - 4 * u);
    x.lineWidth = 0.15 * u; x.strokeRect(-pw / 2 + 3 * u, -ph / 2 + 3 * u, pw - 6 * u, ph - 6 * u);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#6e5220'; x.font = '600 ' + (2.6 * u) + 'px Cinzel, serif'; spaced(x, 0.8 * u); x.fillText('EX LIBRIS', 0, -ph / 2 + 7.5 * u); spaced(x, 0);
    x.fillStyle = '#8a6421'; fleuron(x, 0, -ph / 2 + 12.5 * u, 1.4 * u);
    x.fillStyle = '#1d160e'; x.font = 'italic 500 ' + (4.2 * u) + 'px Newsreader, serif'; x.fillText('The Historicist Canon', 0, 1.6 * u);
    x.fillStyle = 'rgba(138,109,56,0.5)'; x.fillRect(-16 * u, 5 * u, 32 * u, 0.15 * u);
    x.fillStyle = '#5c4928'; x.font = '500 ' + (1.9 * u) + 'px "JetBrains Mono", monospace'; spaced(x, 0.3 * u);
    x.fillText('CAT. ' + v.cat + ' · ' + ex.binding.toUpperCase(), 0, 9 * u, pw - 8 * u); spaced(x, 0);
    x.restore();
  }
  return c;
}

export function paintTitlePage(v, w, h) {
  const ex = v.ex, u = w / 100, seed = 700 + v.i, c = mk(w, h), x = c.getContext('2d'), r = rng(seed);
  const g = x.createRadialGradient(w * 0.6, h * 0.4, 0, w * 0.6, h * 0.45, w * 1.1);
  g.addColorStop(0, '#f6eedb'); g.addColorStop(1, '#e2d3b2');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let k = 0; k < (w * h) / 900; k++) { x.fillStyle = 'rgba(110,85,45,' + r() * 0.06 + ')'; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1); }
  for (let k = 0; k < 26; k++) {
    const fx = r() < 0.6 ? (r() < 0.5 ? r() * w * 0.15 : w - r() * w * 0.15) : r() * w, fy = r() * h, fr = (0.3 + r() * 1.3) * u;
    const fg = x.createRadialGradient(fx, fy, 0, fx, fy, fr);
    fg.addColorStop(0, 'rgba(140,90,40,' + (0.12 + r() * 0.18) + ')'); fg.addColorStop(1, 'rgba(140,90,40,0)');
    x.fillStyle = fg; x.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
  }
  const gs = x.createLinearGradient(0, 0, w * 0.16, 0);
  gs.addColorStop(0, 'rgba(40,25,10,0.45)'); gs.addColorStop(1, 'rgba(40,25,10,0)');
  x.fillStyle = gs; x.fillRect(0, 0, w * 0.16, h);
  const cx = w * 0.53;
  x.strokeStyle = 'rgba(138,98,36,0.55)'; x.lineWidth = 0.3 * u; x.strokeRect(9 * u, 6 * u, w - 15 * u, h - 12 * u);
  x.lineWidth = 0.12 * u; x.strokeRect(10.4 * u, 7.4 * u, w - 17.8 * u, h - 14.8 * u);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#8a2c1a'; x.font = '500 ' + (2.4 * u) + 'px "JetBrains Mono", monospace'; spaced(x, 0.5 * u);
  x.fillText(ex.epigraph, cx, 16 * u, w - 30 * u); spaced(x, 0);
  x.fillStyle = '#18120c';
  const tf = fitLines(x, v.title.toUpperCase(), (sz) => '600 ' + sz + 'px Cinzel, serif', w - 34 * u, 4, 7 * u, 4 * u);
  x.font = '600 ' + tf.size + 'px Cinzel, serif'; let y = h * 0.25;
  tf.lines.forEach((l) => { x.fillText(l, cx, y); y += tf.size * 1.15; });
  if (v.sub) {
    x.fillStyle = '#4a3b2a';
    const sf = fitLines(x, v.sub, (s) => 'italic 400 ' + s + 'px Newsreader, serif', w - 36 * u, 3, 4 * u, 2.8 * u);
    x.font = 'italic 400 ' + sf.size + 'px Newsreader, serif'; y += 2 * u;
    sf.lines.forEach((l) => { x.fillText(l, cx, y); y += sf.size * 1.3; });
  }
  x.fillStyle = '#4a3b2a'; x.font = '400 ' + (2.6 * u) + 'px Newsreader, serif';
  x.fillText('being Sitting ' + v.roman + ' of the historicist reading', cx, y + 4 * u);
  x.strokeStyle = '#8a2c1a'; x.fillStyle = '#8a2c1a'; printerMark(x, cx, h * 0.66, 22 * u, 0.5 * u);
  x.fillStyle = 'rgba(138,98,36,0.6)'; x.fillRect(cx - 24 * u, h * 0.8, 48 * u, 0.15 * u);
  x.fillStyle = '#54432e'; x.font = '500 ' + (2.1 * u) + 'px "JetBrains Mono", monospace'; spaced(x, 0.4 * u);
  x.fillText('DANIEL HISTORICIST PRESS', cx, h * 0.84);
  x.fillText((v.scripture + ' · ' + v.time).toUpperCase(), cx, h * 0.875, w - 30 * u);
  x.fillText('MMXXVI', cx, h * 0.91); spaced(x, 0);
  return c;
}

export function paintEdge(w, h, horizontal, gilt) {
  const c = mk(w, h), x = c.getContext('2d'), r = rng(gilt ? 41 : 43);
  x.fillStyle = gilt ? '#d9ae55' : '#e8dcc0'; x.fillRect(0, 0, w, h);
  const n = horizontal ? h : w;
  for (let k = 0; k < n; k += 1) {
    const v = r();
    x.fillStyle = gilt ? (v > 0.6 ? 'rgba(255,240,190,0.35)' : 'rgba(90,60,15,' + v * 0.35 + ')') : (v > 0.55 ? 'rgba(255,252,240,0.5)' : 'rgba(90,70,40,' + v * 0.3 + ')');
    if (horizontal) x.fillRect(0, k, w, 1); else x.fillRect(k, 0, 1, h);
  }
  if (!gilt) {
    const g = horizontal ? x.createLinearGradient(0, 0, w, 0) : x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(90,60,30,0.18)'); g.addColorStop(0.5, 'rgba(90,60,30,0.05)'); g.addColorStop(1, 'rgba(90,60,30,0.18)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  return c;
}

export function paintWood(w, h, o) {
  const c = mk(w, h), x = c.getContext('2d'), r = rng(o.seed || 1);
  x.fillStyle = o.base; x.fillRect(0, 0, w, h);
  for (let k = 0; k < 14; k++) {
    const y0 = r() * h, hh = h * (0.05 + r() * 0.2);
    const g = x.createLinearGradient(0, y0 - hh, 0, y0 + hh);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, r() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,220,170,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, y0 - hh, w, hh * 2);
  }
  for (let k = 0; k < h * 0.9; k++) {
    const y0 = r() * h, amp = 1 + r() * 7, f1 = 0.002 + r() * 0.006, ph = r() * 6.28;
    x.strokeStyle = r() > 0.4 ? o.dark : o.light; x.globalAlpha = 0.05 + r() * 0.22; x.lineWidth = 0.5 + r() * 2;
    x.beginPath();
    for (let X = 0; X <= w; X += 10) {
      const y = y0 + Math.sin(X * f1 + ph) * amp + Math.sin(X * f1 * 3.3 + ph * 2) * amp * 0.25;
      if (X === 0) x.moveTo(X, y); else x.lineTo(X, y);
    }
    x.stroke();
  }
  x.globalAlpha = 1;
  for (let k = 0; k < (w * h) / 260; k++) { x.fillStyle = 'rgba(10,5,2,' + (0.15 + r() * 0.3) + ')'; x.fillRect(r() * w, r() * h, 2 + r() * 8, 0.8); }
  if (o.seams) {
    for (let k = 1; k < o.seams; k++) {
      const y = (k / o.seams) * h;
      x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(0, y - 1.5, w, 3);
      x.fillStyle = 'rgba(255,220,170,0.06)'; x.fillRect(0, y + 1.5, w, 1);
    }
  }
  return c;
}

export function dotTexture() {
  const c = mk(64, 64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return c;
}
export function stripes(w, h, a, b, n) {
  const c = mk(w, h), x = c.getContext('2d');
  for (let k = 0; k < n; k++) { x.fillStyle = k % 2 ? a : b; x.fillRect((k / n) * w, 0, w / n + 1, h); }
  return c;
}
export function paintFlatSpine(w, h, color, title, sub, seed) {
  const u = h / 100;
  return surface(w, h, {
    seed, clothRough: 0.6, foilRough: 0.32,
    base: (x) => {
      paintCloth(x, w, h, color, seed, { wear: false });
      const r = rng(seed + 9);
      for (let k = 0; k < 900; k++) { x.fillStyle = 'rgba(0,0,0,' + r() * 0.12 + ')'; x.fillRect(r() * w, r() * h, 2 + r() * 6, 1 + r() * 3); }
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(0.8, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    },
    foil: (x) => {
      for (const fx of [0.1, 0.22, 0.78, 0.9]) { x.fillRect(fx * w, 10 * u, 0.9 * u, 80 * u); x.fillRect(fx * w + 2.4 * u, 10 * u, 0.4 * u, 80 * u); }
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '600 ' + (30 * u) + 'px Cinzel, serif'; spaced(x, 3 * u); x.fillText(title, w / 2, h * 0.42, w * 0.48);
      x.font = 'italic 500 ' + (18 * u) + 'px Newsreader, serif'; spaced(x, 0); x.fillText(sub, w / 2, h * 0.72, w * 0.48);
    }
  });
}
