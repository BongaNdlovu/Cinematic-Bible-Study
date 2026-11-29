/**
 * study-competency.js
 * Private Competency Telemetry & Onboarding Placement Diagnostic
 * Tracks authentic learner engagement entirely in local storage.
 */
(function () {
  'use strict';

  const TELEMETRY_KEY = 'daniel_competency_telemetry_v1';
  const TRACK_KEY = 'daniel_placement_track_v1';

  function getTelemetry() {
    const empty = () => ({
      timeOnSheet: {},
      scriptureLookups: [],
      quizAttempts: {},
      verifiedArtifacts: [],
      capstone: null,
      startedAt: new Date().toISOString()
    });
    try {
      const parsed = JSON.parse(localStorage.getItem(TELEMETRY_KEY) || '{}');
      const data = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      const out = Object.assign(empty(), data);
      if (!out.timeOnSheet || typeof out.timeOnSheet !== 'object' || Array.isArray(out.timeOnSheet)) out.timeOnSheet = {};
      if (!out.quizAttempts || typeof out.quizAttempts !== 'object' || Array.isArray(out.quizAttempts)) out.quizAttempts = {};
      if (!Array.isArray(out.scriptureLookups)) out.scriptureLookups = [];
      if (!Array.isArray(out.verifiedArtifacts)) out.verifiedArtifacts = [];
      return out;
    } catch (e) {
      return empty();
    }
  }

  function saveTelemetry(data) {
    try {
      localStorage.setItem(TELEMETRY_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function getTrack() {
    try {
      return localStorage.getItem(TRACK_KEY) === 'scholarly' ? 'scholarly' : 'foundations';
    } catch (e) {
      return 'foundations';
    }
  }

  function setTrack(track) {
    try {
      localStorage.setItem(TRACK_KEY, track);
    } catch (e) {}
    document.body.classList.toggle('track-scholarly', track === 'scholarly');
    document.body.classList.toggle('track-foundations', track === 'foundations');
  }

  // --- Telemetry Logging Methods ---
  function recordSheetTime(sheetId, seconds) {
    const tel = getTelemetry();
    tel.timeOnSheet[sheetId] = (tel.timeOnSheet[sheetId] || 0) + seconds;
    saveTelemetry(tel);
  }

  const PASSAGE_ENTITIES = { '&bull;': '•', '&amp;': '&', '&nbsp;': ' ', '&ndash;': '–', '&mdash;': '—' };

  function plainPassage(passage) {
    return String(passage == null ? '' : passage)
      .replace(/<[^>]*>/g, '')
      .replace(/&[a-z]+;/g, (entity) => PASSAGE_ENTITIES[entity] || entity)
      .replace(/\s+/g, ' ')
      .trim();
  }

  function uniquePassages(list) {
    const seen = [];
    for (const item of Array.isArray(list) ? list : []) {
      const plain = plainPassage(item);
      if (!plain || seen.includes(plain)) continue;
      seen.push(plain);
    }
    return seen;
  }

  function recordScriptureLookup(passage) {
    const tel = getTelemetry();
    const lookups = uniquePassages(tel.scriptureLookups);
    const plain = plainPassage(passage);
    if (plain && !lookups.includes(plain)) lookups.push(plain);
    tel.scriptureLookups = lookups;
    saveTelemetry(tel);
  }

  function recordQuizAttempt(sheetId, arg2, arg3) {
    const tel = getTelemetry();
    if (!tel.quizAttempts[sheetId]) {
      tel.quizAttempts[sheetId] = {
        attempts: 0,
        questions: {},
        firstTryPassedAll: true,
        scores: []
      };
    }
    // Flexible signature: (sheetId, qIdx, isCorrect) or (sheetId, isFirstTry, score)
    if (typeof arg2 === 'number' && typeof arg3 === 'boolean') {
      const qIdx = arg2;
      const isCorrect = arg3;
      if (!tel.quizAttempts[sheetId].questions) tel.quizAttempts[sheetId].questions = {};
      const qData = tel.quizAttempts[sheetId].questions[qIdx] || { attempts: 0, passed: false, firstTry: false };
      qData.attempts++;
      if (isCorrect) {
        qData.passed = true;
        if (qData.attempts === 1) qData.firstTry = true;
      } else {
        tel.quizAttempts[sheetId].firstTryPassedAll = false;
      }
      tel.quizAttempts[sheetId].questions[qIdx] = qData;
      tel.quizAttempts[sheetId].attempts++;
      tel.quizAttempts[sheetId].scores.push(isCorrect ? 100 : 0);
    } else {
      tel.quizAttempts[sheetId].attempts++;
      tel.quizAttempts[sheetId].scores.push(arg3);
      if (!arg2) tel.quizAttempts[sheetId].firstTryPassedAll = false;
    }
    saveTelemetry(tel);
  }

  function recordWorkbenchSuccess(sheetId, taskId) {
    const tel = getTelemetry();
    const key = `s${sheetId}_${taskId}`;
    if (!tel.verifiedArtifacts.includes(key)) {
      tel.verifiedArtifacts.push(key);
    }
    saveTelemetry(tel);
  }

  function recordCapstone(score, data) {
    const tel = getTelemetry();
    tel.capstone = {
      completed: true,
      score: score,
      timestamp: new Date().toISOString(),
      details: data
    };
    saveTelemetry(tel);
  }

  // --- Onboarding Placement Diagnostic Modal ---
  function initPlacementModal(forceOpen) {
    const admin = !!(window.ScrollAuth && (
      (typeof window.ScrollAuth.isAdmin === "function" && window.ScrollAuth.isAdmin())
      || (typeof window.ScrollAuth.isModerator === "function" && window.ScrollAuth.isModerator())
    ));
    const hasChosen = readStoredText(TRACK_KEY, null);
    if (admin && !forceOpen) {
      const existing = document.getElementById("placement-modal");
      if (existing) existing.remove();
      if (!hasChosen) setTrack("scholarly");
      else setTrack(hasChosen);
      return;
    }
    if (hasChosen && !forceOpen) {
      setTrack(hasChosen);
      return;
    }

    const existing = document.getElementById('placement-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'placement-modal';
    modal.className = "fixed inset-0 z-[95] flex items-center justify-center p-4 sm:p-6 bg-black/85 backdrop-blur-md";
    modal.innerHTML = `
      <div class="bg-paper-50 dark:bg-paper-950 border-2 border-amber-600/50 rounded-2xl max-w-xl w-full p-6 sm:p-8 shadow-2xl font-sans">
        <div class="text-center mb-6">
          <span class="text-3xl mb-2 inline-block">🧭</span>
          <span class="font-mono text-xs uppercase tracking-widest text-amber-700 dark:text-amber-400 font-bold block mb-1">
            2-Minute Diagnostic Placement
          </span>
          <h2 class="font-serif text-2xl font-bold text-ink-900 dark:text-paper-100">
            Choose Your Historicist Learning Track
          </h2>
          <p class="text-xs text-ink-600 dark:text-paper-400 mt-1">
            Customize glossaries, Scripture hints, and proof workbench scaffolding to your study background:
          </p>
        </div>

        <div class="space-y-4 mb-6">
          <!-- Foundations Track -->
          <label class="block p-4 rounded-xl border-2 border-amber-600/60 bg-paper-100/70 dark:bg-paper-900/60 hover:border-amber-600 cursor-pointer transition-all">
            <div class="flex items-start gap-3">
              <input type="radio" name="placement-track" value="foundations" checked class="mt-1 accent-amber-600" />
              <div>
                <strong class="text-sm font-bold text-ink-900 dark:text-paper-100 block mb-0.5">
                  Foundations Track (Recommended for First-time Readers)
                </strong>
                <p class="text-xs text-ink-600 dark:text-paper-400 leading-relaxed">
                  Enables all inline Strong's Hebrew tooltips (<em>zeroim</em>, <em>tamid</em>, <em>chathak</em>, <em>nitsdaq</em>), guided Scripture navigation, contextual hints in the proof workbenches, and paced historical commentary.
                </p>
              </div>
            </div>
          </label>

          <!-- Scholarly Track -->
          <label class="block p-4 rounded-xl border-2 border-paper-300 dark:border-paper-800 bg-paper-100/40 dark:bg-paper-900/30 hover:border-amber-600 cursor-pointer transition-all">
            <div class="flex items-start gap-3">
              <input type="radio" name="placement-track" value="scholarly" class="mt-1 accent-amber-600" />
              <div>
                <strong class="text-sm font-bold text-ink-900 dark:text-paper-100 block mb-0.5">
                  Scholarly / Review Track (Experienced Prophecy Students)
                </strong>
                <p class="text-xs text-ink-600 dark:text-paper-400 leading-relaxed">
                  Streamlines introductory scaffolding, direct access to primary-source dossiers (Ribera 1590, Alcazar 1614, Newton 1733), advanced linguistic analysis, and immediate workbench challenges.
                </p>
              </div>
            </div>
          </label>
        </div>

        <div class="flex items-center justify-between pt-4 border-t border-paper-300 dark:border-paper-800">
          <span class="text-[11px] font-mono text-ink-500 dark:text-paper-400">
            You can change tracks anytime in the Codex drawer.
          </span>
          <button type="button" id="placement-confirm-btn" class="px-6 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-paper-50 font-mono text-xs font-bold uppercase tracking-wider shadow transition-colors">
            Confirm & Enter Codex
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#placement-confirm-btn').addEventListener('click', () => {
      const selected = modal.querySelector('input[name="placement-track"]:checked');
      const track = selected ? selected.value : 'foundations';
      setTrack(track);
      modal.remove();
      if (window.showToast) {
        window.showToast(`Active Track: ${track === 'scholarly' ? 'Scholarly Review' : 'Foundations Masterclass'}`);
      }
      if (typeof window.onPlacementConfirmed === 'function') {
        window.onPlacementConfirmed(track);
      }
    });
  }

  function readStoredText(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : raw;
    } catch (e) {
      return fallback;
    }
  }

  function readStoredJson(key, fallback, unreadable) {
    const raw = readStoredText(key, null);
    if (raw == null || raw === '') return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      unreadable.push(key);
      return undefined;
    }
  }

  function exportProgress() {
    const unreadable = [];
    const payload = {
      baJourney: readStoredJson('baJourney', {}, unreadable),
      daniel_historicist_mastery: readStoredJson('daniel_historicist_mastery', [], unreadable),
      daniel_competency_telemetry_v1: readStoredJson('daniel_competency_telemetry_v1', {}, unreadable),
      daniel_workbench_v1: readStoredJson('daniel_workbench_v1', {}, unreadable),
      daniel_capstone_mastery_v1: readStoredJson('daniel_capstone_mastery_v1', null, unreadable),
      daniel_certificate_name: readStoredText('daniel_certificate_name', '') || '',
      daniel_placement_track_v1: readStoredText('daniel_placement_track_v1', '') || 'foundations',
      exportedAt: new Date().toISOString(),
      version: 1
    };
    if (unreadable.length) payload.unreadable = unreadable;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daniel-study-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (unreadable.length && window.SiteErrors && typeof window.SiteErrors.show === 'function') {
      window.SiteErrors.show('Your backup was saved, but some progress on this device could not be read and was left out.', 'storage');
    }
  }

  const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function safePlainObject(val) {
    const out = {};
    if (!val || typeof val !== 'object' || Array.isArray(val)) return out;
    Object.keys(val).forEach((k) => {
      if (!UNSAFE_KEYS.has(k)) out[k] = val[k];
    });
    return out;
  }

  function cleanSheetIds(list) {
    const nums = (Array.isArray(list) ? list : [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 10);
    return Array.from(new Set(nums));
  }

  function sanitizeScore(val) {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
  }

  function sanitizeCapstone(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const clean = safePlainObject(raw);
    if ('score' in clean) clean.score = sanitizeScore(clean.score);
    if (clean.details && typeof clean.details === 'object' && !Array.isArray(clean.details)) {
      const det = safePlainObject(clean.details);
      if ('score' in det) det.score = sanitizeScore(det.score);
      clean.details = det;
    } else if ('details' in clean) {
      delete clean.details;
    }
    return clean;
  }

  function sanitizeTelemetry(raw) {
    const src = safePlainObject(raw);
    const timeOnSheet = {};
    if (src.timeOnSheet && typeof src.timeOnSheet === 'object' && !Array.isArray(src.timeOnSheet)) {
      Object.keys(src.timeOnSheet).forEach((k) => {
        if (UNSAFE_KEYS.has(k)) return;
        const sec = Number(src.timeOnSheet[k]);
        if (Number.isFinite(sec) && sec >= 0) timeOnSheet[k] = sec;
      });
    }
    const quizAttempts = src.quizAttempts && typeof src.quizAttempts === 'object' && !Array.isArray(src.quizAttempts)
      ? safePlainObject(src.quizAttempts)
      : {};
    const verifiedArtifacts = Array.isArray(src.verifiedArtifacts)
      ? Array.from(new Set(src.verifiedArtifacts.filter((v) => typeof v === 'string'))).slice(0, 100)
      : [];
    return {
      timeOnSheet,
      scriptureLookups: uniquePassages(src.scriptureLookups),
      quizAttempts,
      verifiedArtifacts,
      capstone: sanitizeCapstone(src.capstone),
      startedAt: typeof src.startedAt === 'string' && src.startedAt ? src.startedAt : new Date().toISOString()
    };
  }

  function sanitizeCertName(raw) {
    const source = String(raw || '');
    let cleaned = '';
    for (let i = 0; i < source.length; i += 1) {
      const code = source.charCodeAt(i);
      if (code >= 32 && code !== 127) cleaned += source.charAt(i);
    }
    return cleaned.replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function mergeJourneyImport(rawIn) {
    if (!rawIn || typeof rawIn !== 'object' || Array.isArray(rawIn)) return;
    const incoming = safePlainObject(rawIn);
    let localJ = {};
    try {
      const parsed = JSON.parse(localStorage.getItem('baJourney') || '{}');
      localJ = safePlainObject(parsed);
    } catch (mergeErr) {}
    const localDone = Array.isArray(localJ.completedSheets) ? localJ.completedSheets : [];
    const inDone = Array.isArray(incoming.completedSheets) ? incoming.completedSheets : [];
    const merged = Object.assign({}, incoming, {
      completedSheets: cleanSheetIds(localDone.concat(inDone))
    });
    if (typeof merged.sheet === 'number' || typeof merged.sheet === 'string') {
      const s = Number(merged.sheet);
      merged.sheet = Number.isInteger(s) && s >= 0 && s <= 10 ? s : (typeof localJ.sheet === 'number' ? localJ.sheet : 0);
    }
    ['identity', 'termsAccepted', 'termsByUser', 'pendingTerms'].forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(localJ, key)) merged[key] = localJ[key];
      else delete merged[key];
    });
    localStorage.setItem('baJourney', JSON.stringify(merged));
  }

  function mergeWorkbenchImport(rawWb) {
    if (!rawWb || typeof rawWb !== 'object' || Array.isArray(rawWb)) return;
    let localWb = {};
    try {
      const parsed = JSON.parse(localStorage.getItem('daniel_workbench_v1') || '{}');
      localWb = safePlainObject(parsed);
    } catch (wErr) {}
    const merged = Object.assign({}, localWb);
    const inWb = safePlainObject(rawWb);
    Object.keys(inWb).forEach((sheetKey) => {
      const inSheet = inWb[sheetKey];
      if (!inSheet || typeof inSheet !== 'object' || Array.isArray(inSheet)) return;
      const base = safePlainObject(merged[sheetKey]);
      const next = Object.assign({}, base);
      const cleanSheet = safePlainObject(inSheet);
      Object.keys(cleanSheet).forEach((taskKey) => {
        if (cleanSheet[taskKey]) next[taskKey] = true;
      });
      merged[sheetKey] = next;
    });
    localStorage.setItem('daniel_workbench_v1', JSON.stringify(merged));
  }

  function importProgress(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No file provided'));
      const reader = new FileReader();
      reader.addEventListener('error', () => {
        const err = reader.error || new Error('Failed to read file');
        if (window.showToast) window.showToast('Failed to import progress JSON: ' + (err.message || 'Read error'));
        reject(err);
      });
      reader.addEventListener('load', (ev) => {
        try {
          const data = JSON.parse(ev.target.result);
          if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid JSON format');
          mergeJourneyImport(data.baJourney);
          if (Array.isArray(data.daniel_historicist_mastery)) {
            let localM = [];
            try {
              const parsedM = JSON.parse(localStorage.getItem('daniel_historicist_mastery') || '[]');
              if (Array.isArray(parsedM)) localM = parsedM;
            } catch (mErr) {}
            localStorage.setItem('daniel_historicist_mastery', JSON.stringify(cleanSheetIds(localM.concat(data.daniel_historicist_mastery))));
          }
          if (data.daniel_competency_telemetry_v1 && typeof data.daniel_competency_telemetry_v1 === 'object' && !Array.isArray(data.daniel_competency_telemetry_v1)) {
            localStorage.setItem('daniel_competency_telemetry_v1', JSON.stringify(sanitizeTelemetry(data.daniel_competency_telemetry_v1)));
          }
          mergeWorkbenchImport(data.daniel_workbench_v1);
          const cap = sanitizeCapstone(data.daniel_capstone_mastery_v1);
          if (cap) localStorage.setItem('daniel_capstone_mastery_v1', JSON.stringify(cap));
          if (typeof data.daniel_certificate_name === 'string') {
            localStorage.setItem('daniel_certificate_name', sanitizeCertName(data.daniel_certificate_name));
          }
          if (typeof data.daniel_placement_track_v1 === 'string') {
            setTrack(data.daniel_placement_track_v1 === 'scholarly' ? 'scholarly' : 'foundations');
          }
          if (window.BAJourney && typeof window.BAJourney.load === 'function') window.BAJourney.load();
          try {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent('ba-progress-synced'));
            }
          } catch (_syncErr) {}
          if (window.ProgressSync && typeof window.ProgressSync.syncNow === 'function') {
            window.ProgressSync.syncNow();
          }
          if (window.showToast) window.showToast('Progress restored successfully!');
          renderCompetencyRecordModal();
          resolve(data);
        } catch (err) {
          if (window.showToast) window.showToast('Failed to import progress JSON: ' + err.message);
          reject(err);
        }
      });
      reader.readAsText(file);
    });
  }

  // --- "My Competency Record" Slide-Out / Modal ---
  function renderCompetencyRecordModal() {
    const existing = document.getElementById('competency-record-modal');
    if (existing) existing.remove();

    const tel = getTelemetry();
    const track = getTrack();
    const verifiedCount = (tel.verifiedArtifacts || []).length;
    const lookupsCount = uniquePassages(tel.scriptureLookups).length;

    // Calculate total time
    let totalSec = 0;
    Object.values(tel.timeOnSheet || {}).forEach(s => { totalSec += (Number(s) || 0); });
    const totalMinutes = Math.round(totalSec / 60);

    // Calculate quiz accuracy
    let totalQuestions = 0;
    let firstTryPassed = 0;
    Object.values(tel.quizAttempts || {}).forEach(qa => {
      if (qa.questions) {
        Object.values(qa.questions).forEach(q => {
          totalQuestions++;
          if (q.firstTry) firstTryPassed++;
        });
      }
    });
    const quizAccuracy = totalQuestions > 0 ? Math.round((firstTryPassed / totalQuestions) * 100) : 100;

    const journey = window.BAJourney && typeof window.BAJourney.load === 'function' ? window.BAJourney.load() : null;
    const completedList = (journey && Array.isArray(journey.completedSheets)) ? journey.completedSheets : [];
    const certReady = (window.BAJourney && typeof window.BAJourney.allLessonsComplete === 'function' && window.BAJourney.allLessonsComplete()) || completedList.length >= 11;

    const SITTING_TITLES = [
      "Sitting 0: Prophetic Blueprint & Year-Day Precedent",
      "Sitting 1: Exilic Consecration & Hebrew Zeroim",
      "Sitting 2: Colossus Succession & Head of Gold (Dan 2:38)",
      "Sitting 3: Plain of Dura Counter-Colossus Proof",
      "Sitting 4: Sovereign Tree Stump & Seven Times Metric",
      "Sitting 5: Mene-Tekel Historical Inscription Decryption",
      "Sitting 6: Medo-Persian Law vs Prayer Posture",
      "Sitting 7: Four Beasts & The 1,260-Year Calculation",
      "Sitting 8: Ram, Goat, & 2,300 Days (Nitsdaq)",
      "Sitting 9: 70 Weeks Anchor & The Cross (457 B.C.)",
      "Sitting 10: Unbroken Prophetic Chain & Standing of Michael"
    ];

    const modal = document.createElement('div');
    modal.id = 'competency-record-modal';
    modal.className = "fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto font-sans";
    modal.innerHTML = `
      <div class="bg-paper-50 dark:bg-paper-950 border border-amber-600/50 rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div class="flex items-center justify-between border-b border-paper-300 dark:border-paper-800 pb-4 mb-5">
          <div class="flex items-center gap-3">
            <span class="text-2xl">📊</span>
            <div>
              <span class="font-mono text-xs uppercase tracking-widest text-amber-700 dark:text-amber-400 font-bold block">Private Telemetry Record</span>
              <h3 class="font-serif text-2xl font-bold text-ink-900 dark:text-paper-100">My Progress & Study Metrics</h3>
            </div>
          </div>
          <button type="button" id="record-close-btn" class="text-ink-500 hover:text-ink-900 dark:text-paper-400 p-2 font-mono text-xs">✕ Close</button>
        </div>

        <!-- Telemetry Summary Cards -->
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-5">
          <div class="p-3 rounded-xl bg-paper-100/80 dark:bg-paper-900/60 border border-paper-300 dark:border-paper-800 text-center">
            <span class="block text-xl font-bold font-mono text-ink-900 dark:text-paper-100">${totalMinutes}m</span>
            <span class="text-[10px] font-mono text-ink-500 dark:text-paper-400 uppercase tracking-wider">Time on Task</span>
          </div>
          <div class="p-3 rounded-xl bg-paper-100/80 dark:bg-paper-900/60 border border-paper-300 dark:border-paper-800 text-center">
            <span class="block text-xl font-bold font-mono text-ink-900 dark:text-paper-100">${lookupsCount}</span>
            <span class="text-[10px] font-mono text-ink-500 dark:text-paper-400 uppercase tracking-wider">Passages Checked</span>
          </div>
          <div class="p-3 rounded-xl bg-paper-100/80 dark:bg-paper-900/60 border border-paper-300 dark:border-paper-800 text-center">
            <span class="block text-xl font-bold font-mono text-ink-900 dark:text-paper-100">${verifiedCount}</span>
            <span class="text-[10px] font-mono text-ink-500 dark:text-paper-400 uppercase tracking-wider">Proof Artifacts</span>
          </div>
          <div class="p-3 rounded-xl bg-paper-100/80 dark:bg-paper-900/60 border border-paper-300 dark:border-paper-800 text-center">
            <span class="block text-xl font-bold font-mono text-ink-900 dark:text-paper-100">${quizAccuracy}%</span>
            <span class="text-[10px] font-mono text-ink-500 dark:text-paper-400 uppercase tracking-wider">First-Try Acc.</span>
          </div>
          <div class="p-3 rounded-xl bg-paper-100/80 dark:bg-paper-900/60 border border-paper-300 dark:border-paper-800 text-center">
            <span class="block text-xs font-bold font-mono text-amber-700 dark:text-amber-400 uppercase mt-1">${track}</span>
            <span class="text-[10px] font-mono text-ink-500 dark:text-paper-400 uppercase tracking-wider">Current Track</span>
          </div>
        </div>

        <!-- Certificate Readiness Banner -->
        <div class="p-3.5 rounded-xl border ${certReady ? 'border-emerald-500/60 bg-emerald-50/50 dark:bg-emerald-950/30' : 'border-amber-600/30 bg-amber-500/10 dark:bg-amber-950/20'} flex items-center justify-between mb-5">
          <div class="flex items-center gap-2.5">
            <span class="text-xl">${certReady ? '🎓' : '📜'}</span>
            <div>
              <strong class="text-xs font-bold text-ink-900 dark:text-paper-100 block">Graduation Certificate</strong>
              <span class="text-[11px] text-ink-600 dark:text-paper-400">
                ${certReady ? 'All sittings complete! Official PDF certificate ready to issue.' : `Course in progress (${completedList.length} of 11 sittings completed).`}
              </span>
            </div>
          </div>
          <span class="font-mono text-xs font-bold px-2.5 py-1 rounded ${certReady ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-paper-200 text-ink-700 dark:bg-paper-800 dark:text-paper-300'}">
            ${certReady ? '✓ Ready' : `${completedList.length}/11 Complete`}
          </span>
        </div>

        <!-- Sittings 0–10 Progress Status -->
        <div class="space-y-2 mb-6">
          <div class="flex items-center justify-between">
            <h4 class="font-mono text-xs uppercase tracking-wider text-ink-700 dark:text-paper-300 font-bold">
              Course Sittings & Active Proof Gates (0–10):
            </h4>
            <span class="text-[11px] font-mono text-ink-500 dark:text-paper-400">
              ${completedList.length} / 11 Complete
            </span>
          </div>
          
          <div class="max-h-60 overflow-y-auto space-y-1.5 pr-1">
            ${SITTING_TITLES.map((title, idx) => {
              const isWbDone = window.StudyWorkbench ? window.StudyWorkbench.isSheetComplete(idx) : false;
              const isLessonDone = completedList.includes(idx);
              const isFinished = isWbDone && isLessonDone;
              return `
                <div class="p-2.5 rounded-lg border ${isFinished ? 'border-emerald-500/40 bg-emerald-50/30 dark:bg-emerald-950/20' : isWbDone ? 'border-amber-500/40 bg-amber-50/20 dark:bg-amber-950/10' : 'border-paper-300 dark:border-paper-800 bg-paper-100/40 dark:bg-paper-900/20'} flex items-center justify-between text-xs">
                  <span class="text-ink-800 dark:text-paper-200 font-medium">${title}</span>
                  <div class="flex items-center gap-2">
                    <span class="font-mono text-[11px] ${isWbDone ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-ink-400'}">
                      ${isWbDone ? '✓ Proof Done' : 'Proof Pending'}
                    </span>
                    <span class="px-2 py-0.5 rounded font-mono text-[10px] ${isLessonDone ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 font-bold' : 'bg-paper-200 text-ink-600 dark:bg-paper-800 dark:text-paper-400'}">
                      ${isLessonDone ? 'Done' : 'Open'}
                    </span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Export / Import Progress Bar -->
        <div class="p-4 rounded-xl border border-paper-300 dark:border-paper-800 bg-paper-100/60 dark:bg-paper-900/40 flex flex-col sm:flex-row items-center justify-between gap-3 mb-6">
          <div>
            <strong class="text-xs font-bold text-ink-900 dark:text-paper-100 block">Progress Backup & Classroom Transfer</strong>
            <span class="text-[11px] text-ink-600 dark:text-paper-400">Download or restore your journey, workbenches, and telemetry as a portable JSON file.</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" id="btn-export-progress" class="px-3 py-1.5 rounded-lg border border-paper-300 dark:border-paper-700 bg-paper-50 dark:bg-paper-950 text-xs font-mono text-ink-800 dark:text-paper-200 hover:bg-paper-200 dark:hover:bg-paper-800 transition-colors flex items-center gap-1.5">
              <span>📥 Export JSON</span>
            </button>
            <button type="button" id="btn-import-progress" class="px-3 py-1.5 rounded-lg border border-paper-300 dark:border-paper-700 bg-paper-50 dark:bg-paper-950 text-xs font-mono text-ink-800 dark:text-paper-200 hover:bg-paper-200 dark:hover:bg-paper-800 transition-colors flex items-center gap-1.5">
              <span>📤 Import JSON</span>
            </button>
            <input type="file" id="import-progress-file" accept=".json,application/json" class="hidden" />
          </div>
        </div>

        <!-- Track Switcher & Dossier Access -->
        <div class="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-paper-300 dark:border-paper-800">
          <div class="flex items-center gap-2 text-xs font-mono">
            <span class="text-ink-500">Track:</span>
            <button type="button" id="btn-switch-track" class="px-2.5 py-1 rounded border border-amber-600/50 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 transition-colors">
              Switch Track (${track})
            </button>
          </div>
          ${tel.capstone && tel.capstone.completed ? `
            <button type="button" id="btn-view-dossier" class="px-4 py-2 rounded-lg bg-amber-600 text-paper-50 text-xs font-bold uppercase tracking-wider hover:bg-amber-700 transition-colors">
              View Verified Dossier
            </button>
          ` : ''}
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#record-close-btn').addEventListener('click', () => modal.remove());

    const exportBtn = modal.querySelector('#btn-export-progress');
    if (exportBtn) exportBtn.addEventListener('click', exportProgress);

    const importBtn = modal.querySelector('#btn-import-progress');
    const fileInput = modal.querySelector('#import-progress-file');
    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          importProgress(file).catch(() => {});
        }
      });
    }

    const switchBtn = modal.querySelector('#btn-switch-track');
    if (switchBtn) {
      switchBtn.addEventListener('click', () => {
        modal.remove();
        initPlacementModal(true);
      });
    }

    const dossierBtn = modal.querySelector('#btn-view-dossier');
    if (dossierBtn) {
      dossierBtn.addEventListener('click', () => {
        modal.remove();
        if (window.StudyWorkbench && tel.capstone) {
          window.StudyWorkbench.showDossierModal(
            tel.capstone.details || tel.capstone,
            () => {},
            { proceedLabel: 'Close dossier' }
          );
        }
      });
    }
  }

  // Auto-init timer tracker
  let activeSheet = 0;
  let timerInterval = null;

  function startSheetTimer(sheetId) {
    if (timerInterval) clearInterval(timerInterval);
    activeSheet = sheetId;
    timerInterval = setInterval(() => {
      if (!document.hidden) {
        recordSheetTime(activeSheet, 5);
      }
    }, 5000);
  }

  // Global Export
  window.StudyCompetency = {
    initPlacementModal: initPlacementModal,
    getTrack: getTrack,
    setTrack: setTrack,
    recordSheetTime: recordSheetTime,
    recordScriptureLookup: recordScriptureLookup,
    recordQuizAttempt: recordQuizAttempt,
    recordWorkbenchSuccess: recordWorkbenchSuccess,
    recordCapstone: recordCapstone,
    renderCompetencyRecordModal: renderCompetencyRecordModal,
    exportProgress: exportProgress,
    importProgress: importProgress,
    startSheetTimer: startSheetTimer,
    getTelemetry: getTelemetry
  };

  // Run initial track setting
  setTrack(getTrack());
})();
