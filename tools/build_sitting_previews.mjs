#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://cinematic-bible-study-daniel.pages.dev';
const SITE = 'The Shelf of Daniel';
const AUTHOR = 'Fanelesibonge Ndlovu';
const RIGHTS = 'Created by Fanelesibonge Ndlovu · © 2026 · All rights reserved.';
const FONTS = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;0,6..72,500;0,6..72,600;0,6..72,700;1,6..72,400;1,6..72,500&display=swap';
const ICON = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📜</text></svg>";
const HUB_IMAGE = 'assets/site/hero-main.jpg';
const MEMBER_PAGES = ['study', 'map', 'gallery', 'account', 'insights'];
const OPEN_PAGES = ['reviews', 'privacy', 'terms'];
const STYLESHEETS = [
  'css/core/site.css?v=cx1',
  'css/core/terms-gate.css?v=cx1',
  'css/core/cinema.css?v=cx2',
  'css/features/desk.css',
  'css/core/consent.css',
  'css/features/insight-card.css',
  'css/pages/sitting/preview.css'
];
const CLASSIC_SCRIPTS = [
  ['vendor/sentry/bundle.tracing.replay.feedback.min.js', ' defer'],
  ['js/core/sentry.js', ' defer'],
  ['js/core/core.js', ''],
  ['js/core/cinema.js', ''],
  ['vendor/supabase/supabase.js', ' defer'],
  ['js/core/consent.js', '']
];

const pad = (i) => String(i).padStart(2, '0');
const clipPath = (i) => 'assets/sittings/audio/sitting-' + pad(i) + '-preview.mp3';
const sharePath = (i) => 'assets/sittings/share/sitting-' + pad(i) + '.jpg';
const pageUrl = (slug) => ORIGIN + '/sittings/' + slug;
const signInHref = (i) => 'account.html?next=' + encodeURIComponent('study.html?sheet=' + i);
const shortTitle = (title) => title.split(':')[0].trim();

function decode(text) {
  const out = String(text).replace(/&bull;/g, '•').replace(/&amp;/g, '&');
  const left = out.match(/&[a-zA-Z#0-9]+;/);
  if (left) throw new Error('unknown HTML entity ' + left[0] + ' in the sitting data');
  return out;
}

function esc(text) {
  return decode(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonLd(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function runScript(root, rel) {
  const box = {};
  new Function('window', fs.readFileSync(path.join(root, rel), 'utf8'))(box);
  return box;
}

function required(value, what, index) {
  if (typeof value === 'string' && value.trim()) return value;
  throw new Error('sitting ' + index + ' has no ' + what);
}

export function jpegSize(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < buf.length) {
    if (buf[at] !== 0xff) return null;
    const marker = buf[at + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5) };
    at += 2 + buf.readUInt16BE(at + 2);
  }
  return null;
}

function toSitting(raw, index, pages, covers) {
  const ask = raw.facilitator && Array.isArray(raw.facilitator.askClass) ? raw.facilitator.askClass[0] : '';
  const expect = raw.guide && raw.guide.intro ? raw.guide.intro.expect : '';
  const info = raw.infographic || {};
  const thumbs = covers.SHELF_COVER_THUMBS || [];
  const large = covers.SHELF_COVERS || [];
  return {
    index,
    slug: pages.slugs[index],
    label: pages.labels[index],
    title: required(raw.title, 'title', index),
    subtitle: required(raw.subtitle, 'subtitle', index),
    scripture: required(raw.scripture, 'Scripture line', index),
    readTime: required(raw.readTime, 'read time', index),
    minutes: Number(raw.allocatedMinutes) || 0,
    question: required(ask, 'class question', index),
    expect: required(expect, 'what-to-expect line', index),
    roadmap: {
      webp: required(info.src, 'roadmap image', index),
      jpg: required(info.download, 'roadmap download', index),
      alt: required(info.alt, 'roadmap alt text', index),
      title: required(info.title, 'roadmap title', index)
    },
    cover: required(thumbs[index], 'cover thumbnail', index),
    coverLarge: required(large[index], 'cover image', index),
    clip: clipPath(index),
    share: sharePath(index)
  };
}

export function loadSittings(root = ROOT) {
  const data = runScript(root, 'js/content/sheets-data.js').sheetsData;
  const pages = runScript(root, 'js/content/sitting-pages.js').SittingPages;
  const covers = runScript(root, 'js/content/covers.js');
  if (!Array.isArray(data) || !pages || data.length !== pages.slugs.length) {
    throw new Error('js/content/sheets-data.js and js/content/sitting-pages.js disagree on the number of sittings');
  }
  return data.map((raw, index) => toSitting(raw, index, pages, covers));
}

function missingAssets(root, sitting) {
  const wanted = [sitting.clip, sitting.share, sitting.roadmap.webp, sitting.roadmap.jpg, sitting.cover];
  return wanted.filter((rel) => !fs.existsSync(path.join(root, rel)));
}

function head(meta) {
  const image = ORIGIN + '/' + meta.image;
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '  <base href="/">',
    '  <title>' + esc(meta.title) + '</title>',
    '  <meta name="description" content="' + esc(meta.description) + '">',
    '  <link rel="canonical" href="' + meta.url + '">',
    '  <meta property="og:type" content="' + meta.type + '">',
    '  <meta property="og:site_name" content="' + SITE + '">',
    '  <meta property="og:url" content="' + meta.url + '">',
    '  <meta property="og:title" content="' + esc(meta.title) + '">',
    '  <meta property="og:description" content="' + esc(meta.description) + '">',
    '  <meta property="og:image" content="' + image + '">',
    '  <meta property="og:image:alt" content="' + esc(meta.imageAlt) + '">',
    '  <meta name="twitter:card" content="summary_large_image">',
    '  <meta name="twitter:title" content="' + esc(meta.title) + '">',
    '  <meta name="twitter:description" content="' + esc(meta.description) + '">',
    '  <meta name="twitter:image" content="' + image + '">',
    '  <link rel="icon" href="' + ICON + '">',
    '  <link rel="preconnect" href="https://fonts.googleapis.com">',
    '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    '  <link href="' + FONTS + '" rel="stylesheet">',
    ...STYLESHEETS.map((href) => '  <link rel="stylesheet" href="' + href + '">'),
    ...CLASSIC_SCRIPTS.map(([src, flag]) => '  <script src="' + src + '"' + flag + '></script>'),
    '  <script type="module" src="js/pages/sitting/main.js"></script>',
    '  <script type="application/ld+json">' + jsonLd(meta.ld) + '</script>',
    '</head>'
  ].join('\n');
}

function shell(meta, main) {
  return [
    head(meta),
    '<body class="site cover cinematic-bg sitting-preview">',
    '  <div class="vignette" aria-hidden="true"></div>',
    '  <div class="grain" aria-hidden="true"></div>',
    '  <nav class="site-nav" data-site-nav data-auth-slot-nav></nav>',
    main,
    '  <footer class="site-footer" data-rights="' + esc(RIGHTS) + '"></footer>',
    '</body>',
    '</html>',
    ''
  ].join('\n');
}

function cta(index) {
  return [
    '      <div class="sp-actions">',
    '        <a class="sp-cta" href="' + signInHref(index) + '" data-sp-cta data-sitting="' + index + '">Sign in to begin</a>',
    '        <p class="sp-cta-note">Sign in with Google to begin. New readers start with the Prologue and open each sitting by finishing the one before.</p>',
    '      </div>'
  ].join('\n');
}

function pagerLink(sitting, rel) {
  if (!sitting) return '';
  const word = rel === 'prev' ? 'Previous' : 'Next';
  return '        <a class="sp-pager-' + rel + '" rel="' + rel + '" href="sittings/' + sitting.slug + '.html"><span>' + word + '</span> ' + esc(sitting.label) + '</a>';
}

function sittingLd(s) {
  return {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: decode(s.label + ': ' + s.title),
    description: decode(s.subtitle),
    url: pageUrl(s.slug),
    image: ORIGIN + '/' + s.share,
    inLanguage: 'en',
    learningResourceType: 'Bible study',
    timeRequired: 'PT' + s.minutes + 'M',
    position: s.index,
    author: { '@type': 'Person', name: AUTHOR },
    isPartOf: { '@type': 'Course', name: SITE, url: ORIGIN + '/sittings/' }
  };
}

export function renderSitting(s, all, root = ROOT) {
  const size = jpegSize(fs.readFileSync(path.join(root, s.roadmap.jpg))) || { width: 0, height: 0 };
  const meta = {
    title: s.label + ' — ' + shortTitle(s.title) + ' | ' + SITE,
    description: s.subtitle,
    url: pageUrl(s.slug),
    type: 'article',
    image: s.share,
    imageAlt: s.label + ': ' + s.title,
    ld: sittingLd(s)
  };
  const main = [
    '  <main class="sp-page" id="main">',
    '    <p class="sp-crumb"><a href="index.html">The Shelf</a> <span aria-hidden="true">/</span> <a href="sittings/index.html">Sittings</a> <span aria-hidden="true">/</span> ' + esc(s.label) + '</p>',
    '    <article class="sp-sitting" aria-labelledby="sp-title">',
    '      <header class="sp-hero">',
    '        <img class="sp-cover" src="' + s.cover + '" alt="" width="200" height="300" decoding="async">',
    '        <div class="sp-head">',
    '          <p class="sp-kicker">Sitting ' + s.index + ' · ' + esc(s.label) + ' · ' + esc(s.readTime) + '</p>',
    '          <h1 class="sp-title" id="sp-title">' + esc(s.title) + '</h1>',
    '          <p class="sp-subtitle">' + esc(s.subtitle) + '</p>',
    '          <p class="sp-scripture">' + esc(s.scripture) + '</p>',
    '        </div>',
    '      </header>',
    '      <section class="sp-block sp-question" aria-labelledby="sp-question-h">',
    '        <h2 id="sp-question-h">The question this sitting asks</h2>',
    '        <p class="sp-question-text">' + esc(s.question) + '</p>',
    '      </section>',
    '      <section class="sp-block" aria-labelledby="sp-expect-h">',
    '        <h2 id="sp-expect-h">What you will find</h2>',
    '        <p>' + esc(s.expect) + '</p>',
    '      </section>',
    '      <section class="sp-block" aria-labelledby="sp-listen-h">',
    '        <h2 id="sp-listen-h">Listen to the opening</h2>',
    '        <audio class="sp-audio" controls preload="none" src="' + s.clip + '"></audio>',
    '        <p class="sp-note">The first minutes of the read-along that comes with this sitting.</p>',
    '      </section>',
    '      <figure class="sp-roadmap">',
    '        <picture>',
    '          <source srcset="' + s.roadmap.webp + '" type="image/webp">',
    '          <img src="' + s.roadmap.jpg + '" alt="' + esc(s.roadmap.alt) + '" width="' + size.width + '" height="' + size.height + '" loading="lazy" decoding="async">',
    '        </picture>',
    '        <figcaption>' + esc(s.roadmap.title) + '</figcaption>',
    '      </figure>',
    cta(s.index),
    '      <nav class="sp-pager" aria-label="Other sittings">',
    pagerLink(all[s.index - 1], 'prev'),
    pagerLink(all[s.index + 1], 'next'),
    '      </nav>',
    '    </article>',
    '  </main>'
  ].filter(Boolean).join('\n');
  return shell(meta, main);
}

function hubCard(s) {
  return [
    '      <li class="sp-card">',
    '        <a href="sittings/' + s.slug + '.html">',
    '          <img src="' + s.cover + '" alt="" width="120" height="180" loading="lazy" decoding="async">',
    '          <span class="sp-card-kicker">Sitting ' + s.index + ' · ' + esc(s.label) + ' · ' + esc(s.readTime) + '</span>',
    '          <span class="sp-card-title">' + esc(shortTitle(s.title)) + '</span>',
    '          <span class="sp-card-question">' + esc(s.question) + '</span>',
    '        </a>',
    '      </li>'
  ].join('\n');
}

export function renderHub(all) {
  const minutes = all.map((s) => s.minutes);
  const lead = 'A guided study of the book of Daniel in ' + all.length + ' sittings, read in the historicist tradition with the teaching centred on Jesus Christ. Each sitting takes ' + Math.min(...minutes) + ' to ' + Math.max(...minutes) + ' minutes to read.';
  const meta = {
    title: 'The sittings | ' + SITE,
    description: lead,
    url: ORIGIN + '/sittings/',
    type: 'website',
    image: HUB_IMAGE,
    imageAlt: SITE,
    ld: {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: SITE,
      description: lead,
      url: ORIGIN + '/sittings/',
      inLanguage: 'en',
      provider: { '@type': 'Person', name: AUTHOR },
      hasPart: all.map((s) => ({ '@type': 'LearningResource', name: decode(s.label + ': ' + s.title), url: pageUrl(s.slug) }))
    }
  };
  const main = [
    '  <main class="sp-page" id="main">',
    '    <p class="sp-crumb"><a href="index.html">The Shelf</a> <span aria-hidden="true">/</span> Sittings</p>',
    '    <h1 class="sp-title" id="sp-title">The sittings</h1>',
    '    <p class="sp-subtitle">' + esc(lead) + '</p>',
    cta(0),
    '    <ol class="sp-hub-list" aria-labelledby="sp-title">',
    ...all.map(hubCard),
    '    </ol>',
    '  </main>'
  ].join('\n');
  return shell(meta, main);
}

export function renderSitemap(all) {
  const urls = [ORIGIN + '/', ORIGIN + '/sittings/', ...all.map((s) => pageUrl(s.slug)), ...OPEN_PAGES.map((p) => ORIGIN + '/' + p)];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => '  <url><loc>' + u + '</loc></url>'),
    '</urlset>',
    ''
  ].join('\n');
}

export function renderRobots() {
  return [
    'User-agent: *',
    ...MEMBER_PAGES.map((p) => 'Disallow: /' + p),
    '',
    'Sitemap: ' + ORIGIN + '/sitemap.xml',
    ''
  ].join('\n');
}

export function buildAll(root = ROOT) {
  const all = loadSittings(root);
  const missing = all.flatMap((s) => missingAssets(root, s));
  if (missing.length) throw new Error('missing preview assets: ' + missing.join(', '));
  const files = new Map();
  files.set('sittings/index.html', renderHub(all));
  for (const s of all) files.set('sittings/' + s.slug + '.html', renderSitting(s, all, root));
  files.set('sitemap.xml', renderSitemap(all));
  files.set('robots.txt', renderRobots());
  return files;
}

function main() {
  const check = process.argv.includes('--check');
  const files = buildAll(ROOT);
  const stale = [];
  for (const [rel, text] of files) {
    const full = path.join(ROOT, rel);
    const now = fs.existsSync(full) ? fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n') : null;
    if (now === text) continue;
    stale.push(rel);
    if (check) continue;
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  }
  if (check && stale.length) {
    console.error('Sitting previews are out of date: ' + stale.join(', ') + '\nRun: node tools/build_sitting_previews.mjs');
    process.exit(1);
  }
  console.log(check ? 'sitting previews match the sitting data (' + files.size + ' files)' : 'wrote ' + stale.length + ' of ' + files.size + ' preview files');
}

const invokedDirectly = Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (invokedDirectly) main();
