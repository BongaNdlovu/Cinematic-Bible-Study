(function () {
  'use strict';

  const TABLE = 'exhibit_progress';
  const ACCOUNT_KEY = 'baProgressAccountId';
  const OUTBOX_KEY = 'baProgressOutbox';
  const LAST_PUSH_KEY = 'baLastPushAt';
  const STASH_PREFIX = 'baProgressStash:';
  const PUSH_GAP_MS = 6000;
  const SAVE_MISS = 'Your progress did not save. This device will keep trying.';
  const PULL_MISS = 'Your saved progress could not be loaded from the cloud. This device still has what it stored here.';
  const RETRY_WAITS = [7000, 12000, 24000];
  const MAX_RETRIES = 8;
  let debounceTimer = null;
  let retryTimer = null;
  let retryAttempt = 0;
  let applyingMerge = false;
  let isSyncing = false;
  let pushAfterSync = false;
  let knownRevision = null;
  let flushTimer = null;
  let flushResolve = null;
  const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];

  function plainObject(value) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    Object.keys(value).forEach(function (key) {
      if (UNSAFE_KEYS.indexOf(key) === -1) out[key] = value[key];
    });
    return out;
  }

  function numOr(v, fallback) {
    return typeof v === 'number' && !Number.isNaN(v) ? v : fallback;
  }

  function cleanSheets(list) {
    return Array.from(new Set((Array.isArray(list) ? list : []).map(Number))).filter(function (n) {
      return !Number.isNaN(n) && n >= 0 && n <= 10;
    });
  }

  function mergeMaps(remoteMap, localMap, skipNull) {
    const r = plainObject(remoteMap);
    const l = plainObject(localMap);
    const out = Object.assign({}, r);
    Object.keys(l).forEach(function (k) {
      if (skipNull ? (l[k] != null || !(k in out)) : (l[k] || !(k in out))) out[k] = l[k];
    });
    return out;
  }

  function readPushStamp(store) {
    try {
      const n = Number(store ? store.getItem(LAST_PUSH_KEY) : null);
      return !Number.isNaN(n) && n > 0 ? n : 0;
    } catch (e) { return 0; }
  }

  function getLastPushAt() {
    return Math.max(
      readPushStamp(typeof sessionStorage !== 'undefined' ? sessionStorage : null),
      readPushStamp(typeof localStorage !== 'undefined' ? localStorage : null)
    );
  }

  let lastPushAt = getLastPushAt();

  function setLastPushAt(ts) {
    lastPushAt = ts;
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(LAST_PUSH_KEY, String(ts)); } catch (e) {}
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(LAST_PUSH_KEY, String(ts)); } catch (e) {}
  }

  function lastPushStamp() {
    return Math.max(lastPushAt || 0, getLastPushAt());
  }

  function timeSinceLastPush() {
    return Date.now() - lastPushStamp();
  }

  function accountId(u) {
    return u && u.id ? String(u.id) : '';
  }

  function notifyProgressSynced() {
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ba-progress-synced'));
      }
    } catch (e) {}
  }

  function stashUnsentFor(ownerId) {
    const stored = readOutbox();
    if (!ownerId || !stored) return;
    const payload = collectPayload() || stored.payload;
    try { localStorage.setItem(STASH_PREFIX + ownerId, JSON.stringify(payload)); } catch (e) {}
  }

  function takeStashFor(ownerId) {
    let stash = null;
    try { stash = JSON.parse(localStorage.getItem(STASH_PREFIX + ownerId) || 'null'); } catch (e) { stash = null; }
    const isStash = !!(stash && typeof stash === 'object' && !Array.isArray(stash));
    if (!isStash) return null;
    return stash;
  }

  function restoreStashFor(ownerId) {
    const stash = takeStashFor(ownerId);
    if (!stash) return false;
    applyingMerge = true;
    mergeCloudWithLocal(stash);
    applyingMerge = false;
    try { localStorage.removeItem(STASH_PREFIX + ownerId); } catch (e) {}
    return true;
  }

  function saveJourneyQuietly(patch, opts) {
    if (!window.BAJourney || typeof window.BAJourney.save !== 'function') return;
    const was = applyingMerge;
    applyingMerge = true;
    try { window.BAJourney.save(patch, opts); } catch (e) {} finally { applyingMerge = was; }
  }

  function clearLocalLearnerProgress() {
    saveJourneyQuietly({ completedSheets: [], pathSheet: -1, sheet: 0, unlocked: [], seenIntro: null, station: null, cohort: null });
    try { localStorage.setItem('daniel_historicist_mastery', '[]'); } catch (e) {}
    try { localStorage.setItem('daniel_workbench_v1', '{}'); } catch (e) {}
    try { localStorage.setItem('daniel_competency_telemetry_v1', '{}'); } catch (e) {}
    try { localStorage.removeItem('daniel_certificate_name'); } catch (e) {}
  }

  function applyCloudProgress(remote) {
    const remoteJourney = (remote && remote.journey) || {};
    const sheets = cleanSheets(Array.isArray(remoteJourney.completedSheets) ? remoteJourney.completedSheets : remote && remote.mastery);
    const patch = {
      completedSheets: sheets,
      cohort: remote.cohort || remoteJourney.cohort || null,
      sheet: numOr(remoteJourney.sheet, 0),
      pathSheet: numOr(remoteJourney.pathSheet, -1),
      unlocked: Array.isArray(remoteJourney.unlocked) ? remoteJourney.unlocked : [],
      seenIntro: plainObject(remoteJourney.seenIntro),
      station: plainObject(remoteJourney.station)
    };
    saveJourneyQuietly({ seenIntro: null, station: null });
    saveJourneyQuietly(patch, { replace: true });
    try { localStorage.setItem('daniel_historicist_mastery', JSON.stringify(sheets)); } catch (e) {}
    try { localStorage.setItem('daniel_workbench_v1', JSON.stringify((remote && remote.workbench) || {})); } catch (e) {}
    try { localStorage.setItem('daniel_competency_telemetry_v1', JSON.stringify((remote && remote.telemetry) || {})); } catch (e) {}
    try {
      if (remote && remote.certificate_name) localStorage.setItem('daniel_certificate_name', remote.certificate_name);
      else localStorage.removeItem('daniel_certificate_name');
    } catch (e) {}
  }

  function authClient() { return window.SiteCore.authClient(); }
  function currentUser() { return window.SiteCore.currentUser(); }

  function mergeJourneyFromCloud(remote) {
    let localHadNew = false;
    try {
      const localJourney = window.BAJourney && typeof window.BAJourney.load === 'function'
        ? window.BAJourney.load() : JSON.parse(localStorage.getItem('baJourney') || '{}');
      const localSheets = Array.isArray(localJourney.completedSheets) ? localJourney.completedSheets : [];
      const remoteJourney = (remote && remote.journey) || {};
      const remoteSheets = Array.isArray(remoteJourney.completedSheets) ? remoteJourney.completedSheets : (Array.isArray(remote && remote.mastery) ? remote.mastery : []);
      const unionSheets = cleanSheets(localSheets.concat(remoteSheets));
      if (localSheets.some(function (n) { return !remoteSheets.map(Number).includes(Number(n)); })) localHadNew = true;
      const mergedCohort = localJourney.cohort || remote.cohort || remoteJourney.cohort || null;
      const localSheet = numOr(localJourney.sheet, 0), remoteSheet = numOr(remoteJourney.sheet, 0);
      const localPath = numOr(localJourney.pathSheet, -1), remotePath = numOr(remoteJourney.pathSheet, -1);
      const localUnlocked = Array.isArray(localJourney.unlocked) ? localJourney.unlocked : [];
      const remoteUnlocked = Array.isArray(remoteJourney.unlocked) ? remoteJourney.unlocked : [];
      const unionUnlocked = Array.from(new Set(localUnlocked.concat(remoteUnlocked).filter(Boolean)));
      const localSeen = plainObject(localJourney.seenIntro), remoteSeen = plainObject(remoteJourney.seenIntro);
      const localStation = plainObject(localJourney.station), remoteStation = plainObject(remoteJourney.station);
      if (localSheet > remoteSheet || localPath > remotePath ||
          localUnlocked.some(function (u) { return remoteUnlocked.indexOf(u) === -1; }) ||
          Object.keys(localSeen).some(function (k) { return !!localSeen[k] && !remoteSeen[k]; }) ||
          Object.keys(localStation).some(function (k) { return localStation[k] != null && localStation[k] !== remoteStation[k]; })) {
        localHadNew = true;
      }
      if (window.BAJourney && typeof window.BAJourney.save === 'function') {
        window.BAJourney.save({
          completedSheets: unionSheets,
          cohort: mergedCohort,
          sheet: Math.max(localSheet, remoteSheet),
          pathSheet: Math.max(localPath, remotePath),
          unlocked: unionUnlocked,
          seenIntro: mergeMaps(remoteSeen, localSeen, false),
          station: mergeMaps(remoteStation, localStation, true)
        });
      }
      localStorage.setItem('daniel_historicist_mastery', JSON.stringify(unionSheets));
    } catch (e) {}
    return localHadNew;
  }

  function mergeWorkbenchFromCloud(remote) {
    let localHadNew = false;
    try {
      const localWb = plainObject(JSON.parse(localStorage.getItem('daniel_workbench_v1') || '{}'));
      const remoteWb = plainObject(remote && remote.workbench);
      Object.keys(localWb).forEach(function (sheetId) {
        Object.keys(plainObject(localWb[sheetId])).forEach(function (taskId) {
          if (localWb[sheetId][taskId] && !(remoteWb[sheetId] && remoteWb[sheetId][taskId])) localHadNew = true;
        });
      });
      localStorage.setItem('daniel_workbench_v1', JSON.stringify(taskUnion(remoteWb, localWb)));
    } catch (e) {}
    return localHadNew;
  }

  function mergeTelemetryFromCloud(remote) {
    let localHadNew = false;
    try {
      const localTel = plainObject(JSON.parse(localStorage.getItem('daniel_competency_telemetry_v1') || '{}'));
      const remoteTel = plainObject(remote && remote.telemetry);
      if ((localTel.verifiedArtifacts || []).some(function (a) { return !(remoteTel.verifiedArtifacts || []).includes(a); })) localHadNew = true;
      if ((localTel.scriptureLookups || []).some(function (l) { return !(remoteTel.scriptureLookups || []).includes(l); })) localHadNew = true;
      if (localTel.capstone && !remoteTel.capstone) localHadNew = true;
      localStorage.setItem('daniel_competency_telemetry_v1', JSON.stringify(telemetryUnion(localTel, remoteTel)));
    } catch (e) {}
    return localHadNew;
  }

  function mergeCertificateNameFromCloud(remote) {
    let localHadNew = false;
    try {
      const localCertName = localStorage.getItem('daniel_certificate_name') || '';
      if (localCertName && remote && !remote.certificate_name) localHadNew = true;
      else if (!localCertName && remote && remote.certificate_name) localStorage.setItem('daniel_certificate_name', remote.certificate_name);
    } catch (e) {}
    return localHadNew;
  }

  function mergeCloudWithLocal(remote) {
    let localHadNew = false;
    if (mergeJourneyFromCloud(remote)) localHadNew = true;
    if (mergeWorkbenchFromCloud(remote)) localHadNew = true;
    if (mergeTelemetryFromCloud(remote)) localHadNew = true;
    if (mergeCertificateNameFromCloud(remote)) localHadNew = true;
    return localHadNew;
  }

  function pullAndMerge() {
    const c = authClient();
    const u = currentUser();
    if (!c || !u) return Promise.resolve(null);
    if (isSyncing) return Promise.resolve(null);

    const uid = accountId(u);
    const prev = (function () {
      try { return localStorage.getItem(ACCOUNT_KEY) || ''; } catch (e) { return ''; }
    })();
    const switched = !!(prev && uid && prev !== uid);
    if (switched) {
      stashUnsentFor(prev);
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      retryAttempt = 0;
      clearSaveMiss();
      clearLocalLearnerProgress();
      knownRevision = null;
    }
    try { if (uid) localStorage.setItem(ACCOUNT_KEY, uid); } catch (e) {}

    isSyncing = true;
    return c.from(TABLE)
      .select('*')
      .eq('user_id', u.id)
      .maybeSingle()
      .then(function (res) {
        if (accountMoved(uid)) return repull();
        if (res && res.error) {
          settleSync();
          const cause = errorCause(res.error);
          if (cause !== 'not_authenticated') {
            reportPullMiss(cause);
          }
          if (switched) notifyProgressSynced();
          return null;
        }
        const remote = res && res.data;
        if (remote && typeof remote.revision === 'number') knownRevision = remote.revision;
        if (localProgressDamaged()) {
          settleSync();
          return null;
        }
        if (!readOutbox()) {
          clearSaveMiss();
        }
        if (!remote) {
          restoreStashFor(uid);
          if (switched) notifyProgressSynced();
          settleSync();
          syncNow();
          return null;
        }

        if (switched) {
          applyCloudProgress(remote);
          const restoredOnSwitch = restoreStashFor(uid);
          notifyProgressSynced();
          settleSync();
          if (restoredOnSwitch || readOutbox()) syncNow();
          return remote;
        }

        applyingMerge = true;
        const mergedRemote = mergeCloudWithLocal(remote);
        applyingMerge = false;
        const restored = restoreStashFor(uid);
        const localHadNew = mergedRemote || restored;
        notifyProgressSynced();
        settleSync();
        if (localHadNew || readOutbox()) {
          syncNow();
        }
        return remote;
      })
      .catch(function (err) {
        if (accountMoved(uid)) return repull();
        settleSync();
        const cause = errorCause(err);
        if (cause !== 'not_authenticated') {
          reportPullMiss(cause);
        }
        return null;
      });
  }

  function accountMoved(uid) {
    return accountId(currentUser()) !== uid;
  }

  function repull() {
    isSyncing = false;
    pushAfterSync = false;
    return currentUser() ? pullAndMerge() : null;
  }

  function settleSync() {
    isSyncing = false;
    if (!pushAfterSync) return;
    pushAfterSync = false;
    syncNow();
  }

  function noteUnreadable() {
    if (window.SiteErrors && typeof window.SiteErrors.show === 'function') {
      window.SiteErrors.show('Saved progress on this device could not be read. It was left unchanged.', 'storage');
    }
  }

  function parseStored(key) {
    let raw = null;
    try { raw = localStorage.getItem(key); } catch (e) { return { damaged: true }; }
    if (raw == null || raw === '') return { damaged: false, missing: true };
    try { return { damaged: false, value: JSON.parse(raw) }; }
    catch (e) { return { damaged: true }; }
  }

  function localProgressDamaged() {
    if (window.BAJourney && typeof window.BAJourney.isDamaged === 'function' && window.BAJourney.isDamaged()) {
      return true;
    }
    const keys = ['baJourney', 'daniel_historicist_mastery', 'daniel_workbench_v1', 'daniel_competency_telemetry_v1'];
    for (let i = 0; i < keys.length; i++) {
      if (parseStored(keys[i]).damaged) return true;
    }
    return false;
  }

  function sheetUnion(left, right) {
    return cleanSheets([].concat(left || [], right || []));
  }

  function taskUnion(remoteWb, localWb) {
    const merged = plainObject(remoteWb);
    const local = plainObject(localWb);
    Object.keys(local).forEach(function (sheetId) {
      if (!merged[sheetId]) merged[sheetId] = {};
      Object.keys(plainObject(localWb[sheetId])).forEach(function (taskId) {
        if (localWb[sheetId][taskId]) merged[sheetId][taskId] = true;
      });
    });
    return merged;
  }

  function keepText(preferred, fallback) {
    const chosen = preferred == null ? '' : String(preferred).trim();
    return chosen || (fallback == null ? '' : String(fallback));
  }

  function telemetryUnion(localTel, remoteTel) {
    const local = plainObject(localTel);
    const remote = plainObject(remoteTel);
    return Object.assign({}, remote, local, {
      verifiedArtifacts: Array.from(new Set([].concat(local.verifiedArtifacts || [], remote.verifiedArtifacts || []))),
      scriptureLookups: Array.from(new Set([].concat(local.scriptureLookups || [], remote.scriptureLookups || []))),
      capstone: local.capstone || remote.capstone || null
    });
  }

  function mergeConflict(local, remote) {
    const localJourney = plainObject(local && local.journey);
    const remoteJourney = plainObject(remote && remote.journey);
    const sheets = sheetUnion(localJourney.completedSheets, remoteJourney.completedSheets || (remote && remote.mastery));
    const cohort = keepText(localJourney.cohort || (local && local.cohort), (remote && remote.cohort) || remoteJourney.cohort) || null;
    const unlocked = Array.from(new Set([].concat(remoteJourney.unlocked || [], localJourney.unlocked || [])));
    return {
      journey: Object.assign({}, remoteJourney, localJourney, {
        completedSheets: sheets,
        cohort: cohort,
        unlocked: unlocked,
        seenIntro: mergeMaps(remoteJourney.seenIntro, localJourney.seenIntro, false),
        station: mergeMaps(remoteJourney.station, localJourney.station, true),
        sheet: Math.max(numOr(localJourney.sheet, 0), numOr(remoteJourney.sheet, 0)),
        pathSheet: Math.max(numOr(localJourney.pathSheet, -1), numOr(remoteJourney.pathSheet, -1))
      }),
      mastery: sheets,
      workbench: taskUnion(remote && remote.workbench, local && local.workbench),
      telemetry: telemetryUnion(local && local.telemetry, remote && remote.telemetry),
      certificate_name: keepText(local && local.certificate_name, remote && remote.certificate_name),
      cohort: cohort || ''
    };
  }

  function reportSyncMiss(msg, op, extra) {
    if (window.SiteErrors && typeof window.SiteErrors.show === 'function') window.SiteErrors.show(msg, 'save');
    if (window.SiteOps && typeof window.SiteOps.report === 'function') window.SiteOps.report(op, extra.cause || 'error', extra);
  }
  function reportSaveMiss(cause, ms) { reportSyncMiss(SAVE_MISS, 'save_failed', { ms: ms, cause: cause || 'error' }); }
  function reportPullMiss(cause) { reportSyncMiss(PULL_MISS, 'progress_pull_failed', { cause: cause || 'error' }); }

  function storeOutbox(payload, expectedRevision) {
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify({ payload: payload, expectedRevision: expectedRevision })); } catch (e) {}
    notePending(true);
  }

  function notePending(pending) {
    if (window.SiteErrors && typeof window.SiteErrors.setPendingSource === 'function') window.SiteErrors.setPendingSource('progress', pending);
  }

  function readOutbox() {
    try {
      const parsed = JSON.parse(localStorage.getItem(OUTBOX_KEY) || 'null');
      return parsed && parsed.payload ? parsed : null;
    } catch (e) { return null; }
  }

  function clearSaveMiss() {
    try { localStorage.removeItem(OUTBOX_KEY); } catch (e) {}
    notePending(false);
    if (window.SiteErrors && typeof window.SiteErrors.current === 'function') {
      const cur = window.SiteErrors.current();
      if (cur === SAVE_MISS || cur === PULL_MISS ||
          (typeof cur === 'string' && (cur.indexOf('progress did not save') !== -1 || cur.indexOf('could not be loaded') !== -1))) {
        window.SiteErrors.clear();
      }
    }
  }

  function collectPayload() {
    if (localProgressDamaged()) {
      noteUnreadable();
      return null;
    }
    let journey = {};
    if (window.BAJourney && typeof window.BAJourney.load === 'function') journey = window.BAJourney.load() || {};
    const mastery = parseStored('daniel_historicist_mastery');
    const workbench = parseStored('daniel_workbench_v1');
    const telemetry = parseStored('daniel_competency_telemetry_v1');
    if (mastery.damaged || workbench.damaged || telemetry.damaged) {
      noteUnreadable();
      return null;
    }
    let certName = '';
    try { certName = localStorage.getItem('daniel_certificate_name') || ''; } catch (e) {}
    return {
      journey: journey,
      mastery: mastery.missing ? [] : mastery.value,
      workbench: workbench.missing ? {} : workbench.value,
      telemetry: telemetry.missing ? {} : telemetry.value,
      certificate_name: certName,
      cohort: (journey && journey.cohort) || ''
    };
  }

  function newSaveId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2);
  }

  function errorCause(error) {
    if (!error) return 'error';
    const message = error.message ? String(error.message) : (typeof error === 'string' ? error : '');
    const code = error.code ? String(error.code) : '';
    const name = error.name ? String(error.name) : '';
    if (message.indexOf('not_authenticated') !== -1 ||
        message.indexOf('JWT') !== -1 ||
        message.indexOf('unauthorized') !== -1 ||
        code === '401' ||
        code === 'PGRST301') {
      return 'not_authenticated';
    }
    if (message.indexOf('payload_too_large') !== -1) return 'payload_too_large';
    if (message.indexOf('rate_limit') !== -1) return 'rate_limit';
    if (message.indexOf('AbortError') !== -1 || message.indexOf('TimeoutError') !== -1 || message.indexOf('aborted') !== -1 || name === 'AbortError' || name === 'TimeoutError') {
      return 'timeout';
    }
    return 'error';
  }

  function writeMergedLocal(merged) {
    applyingMerge = true;
    try {
      const journey = (merged && merged.journey) || {};
      const patch = { completedSheets: journey.completedSheets || [] };
      if (journey.cohort) patch.cohort = journey.cohort;
      if (typeof journey.sheet === 'number') patch.sheet = journey.sheet;
      if (typeof journey.pathSheet === 'number') patch.pathSheet = journey.pathSheet;
      if (Array.isArray(journey.unlocked)) patch.unlocked = journey.unlocked;
      if (journey.seenIntro && typeof journey.seenIntro === 'object' && !Array.isArray(journey.seenIntro)) {
        patch.seenIntro = plainObject(journey.seenIntro);
      }
      if (journey.station && typeof journey.station === 'object' && !Array.isArray(journey.station)) {
        patch.station = plainObject(journey.station);
      }
      if (window.BAJourney && typeof window.BAJourney.save === 'function') {
        window.BAJourney.save(patch, { replace: true });
      }
      localStorage.setItem('daniel_historicist_mastery', JSON.stringify(merged.mastery || []));
      localStorage.setItem('daniel_workbench_v1', JSON.stringify(merged.workbench || {}));
      localStorage.setItem('daniel_competency_telemetry_v1', JSON.stringify(merged.telemetry || {}));
      if (merged.certificate_name) localStorage.setItem('daniel_certificate_name', merged.certificate_name);
    } catch (e) {}
    applyingMerge = false;
  }

  function armRetry(fn, wait) {
    const handle = setTimeout(fn, wait);
    if (handle && typeof handle.unref === 'function') handle.unref();
    return handle;
  }

  function scheduleRetry() {
    if (retryTimer) clearTimeout(retryTimer);
    if (retryAttempt >= MAX_RETRIES) {
      retryTimer = null;
      return;
    }
    const wait = RETRY_WAITS[Math.min(retryAttempt, RETRY_WAITS.length - 1)];
    retryTimer = armRetry(function () {
      retryTimer = null;
      runScheduledRetry();
    }, wait);
  }

  function queueFailure(payload, expectedRevision, cause, ms) {
    if (cause === 'not_authenticated') {
      clearSaveMiss();
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      retryAttempt = 0;
      if (window.SiteOps && typeof window.SiteOps.report === 'function') {
        window.SiteOps.report('save_failed', 'not_authenticated', { ms: ms, cause: cause });
      }
      return null;
    }
    if (cause === 'payload_too_large') {
      reportSaveMiss(cause, ms);
      return null;
    }
    storeOutbox(payload, expectedRevision);
    scheduleRetry();
    if (cause === 'rate_limit' || cause === 'conflict') {
      if (retryAttempt >= MAX_RETRIES) {
        reportSaveMiss(cause, ms);
      } else if (window.SiteOps && typeof window.SiteOps.report === 'function') {
        window.SiteOps.report('save_pacing', cause, { ms: ms, cause: cause, attempt: retryAttempt });
      }
    } else {
      reportSaveMiss(cause, ms);
    }
    return null;
  }

  function saveCall(client, expectedRevision, payload) {
    return client.rpc('save_exhibit_progress', {
      expected_revision: expectedRevision,
      payload: payload
    });
  }

  function settleSave(client, expectedRevision, payload) {
    const uid = accountId(currentUser());
    const started = Date.now();
    return saveCall(client, expectedRevision, payload).then(function (res) {
      if (accountMoved(uid)) return null;
      const ms = Date.now() - started;
      if (res && res.error) return queueFailure(payload, expectedRevision, errorCause(res.error), ms);
      if (!res || !res.data) return queueFailure(payload, expectedRevision, 'error', ms);
      if (res.data.status === 'conflict') {
        knownRevision = res.data.revision;
        const merged = mergeConflict(payload, res.data.row);
        merged.save_id = payload.save_id;
        writeMergedLocal(merged);
        return queueFailure(merged, res.data.revision, 'conflict', ms);
      }
      if (res.data.status !== 'ok') return queueFailure(payload, knownRevision, 'error', ms);
      knownRevision = res.data.revision;
      retryAttempt = 0;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      clearSaveMiss();
      return res.data;
    }).catch(function (err) {
      if (accountMoved(uid)) return null;
      const ms = Date.now() - started;
      const cause = errorCause(err);
      return queueFailure(payload, expectedRevision, cause, ms);
    });
  }

  function pushFresh(client) {
    const payload = collectPayload();
    if (!payload) return Promise.resolve(null);
    payload.save_id = newSaveId();
    retryAttempt = 0;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    storeOutbox(payload, knownRevision);
    setLastPushAt(Date.now());
    return settleSave(client, knownRevision, payload);
  }

  function pushLocalToRemote(fromTimer) {
    const c = authClient();
    const u = currentUser();
    if (!c || !u) {
      if (!u) clearSaveMiss();
      return Promise.resolve(null);
    }
    if (isSyncing) {
      pushAfterSync = true;
      return Promise.resolve(null);
    }
    if (fromTimer) {
      const stored = readOutbox();
      if (!stored) {
        clearSaveMiss();
        return Promise.resolve(null);
      }
      setLastPushAt(Date.now());
      return settleSave(c, stored.expectedRevision, stored.payload);
    }
    if (timeSinceLastPush() < PUSH_GAP_MS) {
      const payload = collectPayload();
      if (!payload) return Promise.resolve(null);
      payload.save_id = newSaveId();
      retryAttempt = 0;
      storeOutbox(payload, knownRevision);
      scheduleRetry();
      return Promise.resolve(null);
    }
    return pushFresh(c);
  }

  function runScheduledRetry() {
    if (retryAttempt >= MAX_RETRIES) {
      reportSaveMiss('max_retries');
      return Promise.resolve(null);
    }
    retryAttempt += 1;
    return pushLocalToRemote(true);
  }

  function syncNow() {
    if (applyingMerge) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      pushLocalToRemote(false);
    }, PUSH_GAP_MS);
  }

  function init() {
    notePending(!!readOutbox());
    if (window.ScrollAuth && typeof window.ScrollAuth.ready === 'function') {
      window.ScrollAuth.ready().then(function () {
        if (currentUser()) pullAndMerge();
      });
    }
    if (window.ScrollAuth && typeof window.ScrollAuth.onChange === 'function') {
      window.ScrollAuth.onChange(function (u) {
        notePending(!!readOutbox());
        if (u) pullAndMerge();
      });
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', syncNow);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function hasPending() {
    return !!debounceTimer || !!readOutbox();
  }

  function cancelFlushWait() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    if (flushResolve) {
      const done = flushResolve;
      flushResolve = null;
      done(null);
    }
  }

  function flushNow() {
    if (!hasPending()) return Promise.resolve(null);
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    const c = authClient();
    const u = currentUser();
    if (!c || !u) return Promise.resolve(null);
    if (isSyncing) {
      const payload = collectPayload();
      if (payload) storeOutbox(payload, knownRevision);
      return Promise.resolve(null);
    }
    const last = lastPushStamp();
    const gap = Date.now() - last;
    if (last > 0 && gap >= 0 && gap < PUSH_GAP_MS) {
      const payload = collectPayload();
      if (payload) storeOutbox(payload, knownRevision);
      const uid = accountId(u);
      return new Promise(function (resolve) {
        cancelFlushWait();
        flushResolve = resolve;
        flushTimer = armRetry(function () {
          flushTimer = null;
          flushResolve = null;
          const nextClient = authClient();
          if (!nextClient || accountMoved(uid) || !hasPending()) return resolve(null);
          if (isSyncing) {
            const p = collectPayload();
            if (p) storeOutbox(p, knownRevision);
            return resolve(null);
          }
          resolve(pushFresh(nextClient));
        }, PUSH_GAP_MS - gap);
      });
    }
    return pushFresh(c);
  }

  function clearLocal() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    cancelFlushWait();
    lastPushAt = 0;
    clearLocalLearnerProgress();
    knownRevision = null;
    try { localStorage.removeItem(OUTBOX_KEY); } catch (e) {}
    notePending(false);
    try { localStorage.removeItem(ACCOUNT_KEY); } catch (e) {}
  }

  window.ProgressSync = {
    init: init,
    hasPending: hasPending,
    flushNow: flushNow,
    clearLocal: clearLocal,
    pullAndMerge: pullAndMerge,
    syncNow: syncNow,
    pushNow: function () { return pushLocalToRemote(false); },
    retryNow: runScheduledRetry,
    retryPending: function () { return !!retryTimer; },
    mergeConflict: mergeConflict
  };
})();
