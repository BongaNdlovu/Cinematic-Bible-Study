#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadSittings } from './build_sitting_previews.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT = path.resolve(process.argv[2] || REPO);
const OUTPUT = path.resolve(process.argv[3] || INPUT);
const WIDTH = 1200;
const HEIGHT = 630;
const QUALITY = 82;
const FONTS = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600&family=Inter:wght@400;500&family=Newsreader:opsz,wght@6..72,500&display=swap';

const pad = (i) => String(i).padStart(2, '0');
const shortTitle = (title) => title.split(':')[0].trim();

function esc(text) {
  return String(text).replace(/&bull;/g, '•').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function dataUri(rel) {
  return 'data:image/jpeg;base64,' + fs.readFileSync(path.join(INPUT, rel)).toString('base64');
}

function card(s) {
  const cover = dataUri(s.coverLarge);
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><link href="${FONTS}" rel="stylesheet"><style>
body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:#080705;color:#f4efe4;font-family:'Newsreader',Georgia,serif}
.bg{position:absolute;inset:-60px;background:url(${cover}) center/cover;filter:blur(30px) brightness(.32) saturate(1.1)}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,7,5,.94) 0%,rgba(8,7,5,.8) 58%,rgba(8,7,5,.35) 100%)}
.book{position:absolute;right:84px;top:65px;width:333px;height:500px;object-fit:cover;border-radius:4px;border:1px solid rgba(212,175,55,.4);box-shadow:0 30px 80px rgba(0,0,0,.65)}
.text{position:absolute;left:72px;top:70px;width:640px}
.brand{font-family:'Cinzel',serif;font-size:22px;letter-spacing:.2em;color:#d4af37}
.label{margin-top:48px;font-family:'Cinzel',serif;font-size:30px;letter-spacing:.08em;color:#f0e0b8}
.title{margin-top:14px;font-size:54px;line-height:1.1;font-weight:500}
.meta{position:absolute;left:72px;bottom:62px;font-family:'Inter',sans-serif;font-size:22px;color:#c4b8a8}
</style></head><body><div class="bg"></div><div class="shade"></div><img class="book" src="${cover}" alt="">
<div class="text"><div class="brand">THE SHELF OF DANIEL</div><div class="label">${esc(s.label)}</div><div class="title">${esc(shortTitle(s.title))}</div></div>
<div class="meta">Sitting ${s.index} · ${esc(s.readTime)} · A guided study of the book of Daniel</div></body></html>`;
}

async function main() {
  const sittings = loadSittings(INPUT);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  for (const s of sittings) {
    await page.setContent(card(s), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(OUTPUT, 'assets/sittings/share/sitting-' + pad(s.index) + '.jpg');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, type: 'jpeg', quality: QUALITY });
    console.log('sitting ' + s.index + ' -> ' + path.relative(OUTPUT, out).split(path.sep).join('/'));
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
