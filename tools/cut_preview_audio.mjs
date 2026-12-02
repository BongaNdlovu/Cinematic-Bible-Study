#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT = path.resolve(process.argv[2] || REPO);
const OUTPUT = path.resolve(process.argv[3] || INPUT);
const SITTINGS = 11;
const AIM_SECONDS = 120;
const LIMIT_SECONDS = 170;
const TAIL_SECONDS = 0.35;
const FADE_SECONDS = 1.5;

const pad = (i) => String(i).padStart(2, '0');

function clipEnd(cues) {
  const ends = cues.map((c) => Number(c.e)).filter(Number.isFinite);
  const first = ends.find((e) => e >= AIM_SECONDS && e <= LIMIT_SECONDS);
  if (first) return first + TAIL_SECONDS;
  const before = ends.filter((e) => e <= LIMIT_SECONDS);
  if (!before.length) throw new Error('no cue ends before ' + LIMIT_SECONDS + ' s');
  return before[before.length - 1] + TAIL_SECONDS;
}

function cut(index) {
  const base = path.join(INPUT, 'assets/study/audio/sitting-' + pad(index) + '-readalong');
  const cues = JSON.parse(fs.readFileSync(base + '.json', 'utf8')).cues;
  const end = clipEnd(cues);
  const out = path.join(OUTPUT, 'assets/sittings/audio/sitting-' + pad(index) + '-preview.mp3');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const args = [
    '-v', 'error', '-y', '-i', base + '.mp3', '-t', end.toFixed(2),
    '-af', 'afade=t=out:st=' + (end - FADE_SECONDS).toFixed(2) + ':d=' + FADE_SECONDS,
    '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', out
  ];
  const run = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (run.status !== 0) throw new Error('ffmpeg failed for sitting ' + index + ': ' + run.stderr);
  console.log('sitting ' + index + ': ' + end.toFixed(1) + ' s -> ' + path.relative(OUTPUT, out).split(path.sep).join('/'));
}

for (let i = 0; i < SITTINGS; i++) cut(i);
