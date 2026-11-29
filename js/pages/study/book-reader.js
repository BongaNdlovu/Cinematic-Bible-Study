(function () {
  'use strict';
  const { clamp, classTokens, deckPx } = window.BookReaderHelpers;
  const {
    elementChildren, reducedMotion, readStore, writeStore, dispatch,
    normalize, touch, restoreTouched, createSession, build, segment, assemble,
    collectNodes, headingText, renderMarks, typeLook, clearSwitches, showSwitch
  } = window.BookReaderDom;
  const {
    buildBlocksAndSteps, gateShut, allowedForward, holdCheckpoint: markHeld,
    updateChrome: paintChrome, blockOfIdx, stepOfIdx, currentAnchor, setScroll,
    animateTurn, revealNode
  } = window.BookReaderChrome;

  var VIEW_KEY = 'daniel_book_view';
  var POS_KEY = 'daniel_book_pos_';
  var TOP_PAD = 40;
  var BOT_PAD = 44;
  var FRAME_V = 18;
  var WIDE_GAP = 84;
  var RE_MS = 120;
  var FLOW_MS = 150;
  var SNAP_MS = 90;
  var WHEEL_MS = 400;
  var SWIPE_MS = 350;
  var SWIPE_PX = 40;
  var EDGE = 0.16;
  var FLOW_ATTRS = ['class', 'hidden', 'open', 'aria-expanded', 'data-cardmin-hidden'];
  var KEY_BLOCK_SEL = '.br-plate, .chain, .mm, .story-stage, .story-read, [role="dialog"], [aria-modal="true"]';
  var CLICK_SKIP_SEL = 'a, button, input, textarea, select, label, [contenteditable], .term-gloss, .strongs-gloss, [data-term-index], .br-plate';

  var session = null;
  var last = null;
  var memoryView = null;

  function view() {
    var v = readStore(VIEW_KEY);
    if (v === null) v = memoryView;
    return v === 'scroll' ? 'scroll' : 'book';
  }

  function setPref(v) {
    memoryView = v;
    writeStore(VIEW_KEY, v);
  }

  function savedAnchor(sheet) {
    if (sheet === null) return null;
    var raw = readStore(POS_KEY + sheet);
    if (raw === null) return null;
    var n = parseInt(raw, 10);
    return isNaN(n) ? null : n;
  }

  function saveAnchor(sheet, idx) {
    if (sheet === null || idx === null || idx < 0) return;
    writeStore(POS_KEY + sheet, String(idx));
  }

  function listen(s, target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    s.stops.push(function () { target.removeEventListener(type, fn, opts); });
  }

  function stopAnim(s) {
    if (s.animId) cancelAnimationFrame(s.animId);
    s.animId = 0;
    s.animating = false;
    if (s.paper) {
      s.paper.style.removeProperty('--br-leaf');
      s.paper.style.removeProperty('--br-leaf-a');
    }
  }

  function stopAll(s) {
    stopAnim(s);
    clearTimeout(s.snapTimer);
    clearTimeout(s.riseTimer);
    clearTimeout(s.reTimer);
    clearTimeout(s.flowTimer);
    clearTimeout(s.openT);
    s.stops.forEach(function (fn) { fn(); });
    s.stops = [];
  }

  function setItemSteps(it, steps, Vw) {
    it.el.style.width = steps * Vw + 'px';
    it.box.style.width = steps * Vw + 'px';
  }

  function measureItem(it, pad, Vw, Vh, mo, col, gap, spread) {
    it.tops = elementChildren(it.box);
    it.box.style.padding = pad;
    if (it.type === 'plate') {
      setItemSteps(it, 1, Vw);
      it.box.style.height = 'auto';
      it.natural = it.box.scrollHeight;
      it.box.style.height = '';
      it.steps = 1;
      it.cols = 0;
      return;
    }
    it.box.style.height = Vh + 'px';
    it.box.style.columnWidth = col + 'px';
    it.box.style.columnGap = gap + 'px';
    setItemSteps(it, 1, Vw);
    var n = Math.max(1, Math.round((it.box.scrollWidth - mo + gap) / (col + gap)));
    var steps = Math.max(1, Math.ceil(n / spread));
    setItemSteps(it, steps, Vw);
    var guard = 0;
    while (it.box.scrollWidth > it.box.clientWidth + 1 && guard < 60) {
      n = Math.max(n, Math.round((it.box.scrollWidth - mo + gap) / (col + gap)));
      steps += 1;
      guard += 1;
      setItemSteps(it, steps, Vw);
    }
    if (guard > 0) n = Math.max(n, (steps - 1) * spread + 1);
    it.cols = n;
    it.steps = steps;
  }

  function layout(s) {
    if (!s.root.getClientRects().length) return false;
    var iw = window.innerWidth;
    var ih = window.innerHeight;
    var avail = Math.min(iw - 32, 1180);
    var spread = avail >= 860 ? 2 : 1;
    var Vw = spread === 2 ? avail : Math.min(avail, 680);
    var Vh = s.immersive
      ? Math.max(260, ih - s.bar.offsetHeight - s.foot.offsetHeight - FRAME_V)
      : clamp(380, ih - 160, 900);
    var mo = spread === 2 ? Math.round(clamp(18, Vw * 0.045, 44)) : Math.round(clamp(16, Vw * 0.06, 30));
    var gap = 2 * mo;
    var col = spread === 2 ? (Vw - 4 * mo) / 2 : Vw - 2 * mo;
    s.spread = spread;
    s.mode = spread === 2 ? 'spread' : 'single';
    s.Vw = Vw;
    s.Vh = Vh;
    s.mo = mo;
    s.gap = gap;
    s.col = col;

    s.root.classList.toggle('br-single', spread === 1);
    s.root.classList.toggle('br-wide', (iw - Vw) / 2 >= WIDE_GAP);
    s.root.style.width = s.immersive ? '' : Vw + 'px';
    s.root.style.marginLeft = !s.immersive && Vw >= s.articleWidth ? Math.round((s.articleWidth - Vw) / 2) + 'px' : '';
    s.paper.style.width = Vw + 'px';
    s.view.style.width = Vw + 'px';

    var pad = TOP_PAD + 'px ' + mo + 'px ' + BOT_PAD + 'px';
    var total = 0;
    s.items.forEach(function (it) {
      measureItem(it, pad, Vw, Vh, mo, col, gap, spread);
      it.start = total;
      total += it.steps;
    });
    s.steps = total;
    s.track.style.width = total * Vw + 'px';
    observePlateContent(s);
    buildBlocksAndSteps(s, mo, col, gap, spread, headingText);
    renderMarks(s, function (step) { goTo(step); });
    return true;
  }

  function holdCheckpoint(s) { markHeld(s, dispatch); }
  function updateChrome(s) { paintChrome(s, clamp, deckPx); }

  function persist(s) {
    var idx = currentAnchor(s);
    if (s.opts.sheetIndex !== null && idx !== null) saveAnchor(s.opts.sheetIndex, idx);
  }

  function noteEnd(s) {
    if (s.steps && s.step === s.steps - 1 && !s.endFired) {
      s.endFired = true;
      dispatch('bookreader:end', stateOf());
    }
  }

  function goTo(index, options) {
    var s = session;
    if (!s || !s.steps) return false;
    var requested = clamp(Math.round(index), 0, s.steps - 1);
    var target = allowedForward(s, s.step, requested);
    if (target !== requested && target === s.step) {
      if (!(options && options.quiet)) holdCheckpoint(s);
      return false;
    }
    var from = s.view.scrollLeft;
    var to = target * s.Vw;
    var moved = target !== s.step;
    var instant = !!(options && options.instant) || reducedMotion() || Math.abs(to - from) < 1;
    s.pin = null;
    s.step = target;
    updateChrome(s);
    if (instant) {
      stopAnim(s);
      s.book.classList.remove('is-turning');
      setScroll(s, to);
    } else {
      animateTurn(s, from, to, { stopAnim: stopAnim, getSession: function () { return session; }, clamp: clamp, reducedMotion: reducedMotion, touch: touch });
    }
    if (moved) {
      persist(s);
      dispatch('bookreader:turn', stateOf());
    }
    noteEnd(s);
    return true;
  }

  function next() {
    var s = session;
    if (!s) return false;
    var before = s.step;
    goTo(before + 1);
    return s.step !== before;
  }

  function prev() {
    var s = session;
    if (!s) return false;
    var before = s.step;
    goTo(before - 1);
    return s.step !== before;
  }

  function observeFlows(s) {
    if (!s.flowWatch) return;
    s.items.forEach(function (it) {
      if (it.type !== 'text') return;
      s.flowWatch.observe(it.box, {
        subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: FLOW_ATTRS
      });
    });
  }

  function pauseFlows(s) {
    if (!s.flowWatch) return;
    s.flowWatch.disconnect();
    s.flowWatch.takeRecords();
  }

  function resumeFlows(s) {
    if (!s.flowWatch || session !== s) return;
    s.flowWatch.takeRecords();
    observeFlows(s);
  }

  function flowRecordMatters(rec) {
    var target = rec.target;
    if (target.nodeType === 1 && target.classList.contains('br-flow')) return false;
    if (rec.type === 'attributes' && rec.attributeName === 'class') {
      var before = classTokens(rec.oldValue);
      var after = classTokens(target.getAttribute('class'));
      var moved = before.concat(after).filter(function (c) {
        return (before.indexOf(c) < 0) !== (after.indexOf(c) < 0);
      });
      return moved.some(function (c) { return c !== 'br-rise'; });
    }
    return true;
  }

  function flowSchedule(s) {
    clearTimeout(s.flowTimer);
    s.flowTimer = setTimeout(function () {
      s.flowTimer = 0;
      if (session === s) repaginate(s);
    }, FLOW_MS);
  }

  function observePlateContent(s) {
    if (!s.contentRO) return;
    s.items.forEach(function (it) {
      if (it.type !== 'plate') return;
      Array.prototype.forEach.call(it.box.children, function (child) { s.contentRO.observe(child); });
    });
  }

  function watchFlows(s) {
    if (!window.MutationObserver) return;
    s.flowWatch = new MutationObserver(function (records) {
      if (session !== s) return;
      if (records.some(flowRecordMatters)) flowSchedule(s);
    });
    s.stops.push(function () { if (s.flowWatch) s.flowWatch.disconnect(); });
    observeFlows(s);
  }

  function repaginate(s) {
    if (session !== s) return;
    stopAnim(s);
    s.book.classList.remove('is-turning');
    if (!s.pin) {
      var prior = s.stepInfo[s.step];
      var anchor = prior ? prior.anchor : null;
      if (anchor !== null) {
        var oldBlock = blockOfIdx(s, anchor);
        var oldSpan = oldBlock ? Math.max(1, oldBlock.endStep - oldBlock.step + 1) : 1;
        var oldOffset = oldBlock ? clamp(s.step - oldBlock.step, 0, oldSpan - 1) : 0;
        s.pin = { idx: anchor, span: oldSpan, offset: oldOffset };
      }
    }
    var ok = false;
    var changed = false;
    pauseFlows(s);
    try {
      ok = layout(s);
      if (ok) {
        var target = s.step;
        if (s.pin) {
          var nb = blockOfIdx(s, s.pin.idx);
          if (nb) {
            var newSpan = Math.max(1, nb.endStep - nb.step + 1);
            var off = s.pin.span === newSpan ? s.pin.offset : Math.min(newSpan - 1, Math.floor((s.pin.offset / s.pin.span) * newSpan));
            target = nb.step + off;
          }
        }
        target = clamp(target, 0, s.steps - 1);
        changed = target !== s.step;
        s.step = target;
        setScroll(s, s.step * s.Vw);
        updateChrome(s);
      }
    } finally {
      resumeFlows(s);
    }
    if (!ok) return;
    if (changed) {
      persist(s);
      dispatch('bookreader:turn', stateOf());
    }
    noteEnd(s);
  }

  function schedule() {
    var s = session;
    if (!s) return;
    clearTimeout(s.reTimer);
    s.reTimer = setTimeout(function () {
      s.reTimer = 0;
      repaginate(s);
    }, RE_MS);
  }

  function reveal(target, options) {
    var s = session;
    if (!s || !target) return false;
    var node = null;
    if (typeof target === 'string') {
      try { node = s.root.querySelector(target); } catch (e) { node = null; }
    } else if (target.nodeType === 1) {
      node = target;
    }
    if (!node || !s.root.contains(node)) return false;
    return revealNode(s, node, options, goTo);
  }

  function visibleShare(s) {
    var r = s.root.getBoundingClientRect();
    var h = Math.max(1, r.height);
    var top = Math.max(0, r.top);
    var bottom = Math.min(window.innerHeight, r.bottom);
    return Math.max(0, bottom - top) / h;
  }

  function keysAllowed(s, t) {
    var html = document.documentElement;
    if (html.classList.contains('dfx-open') || html.classList.contains('story-read-open') || html.classList.contains('mm-fullscreen-open')) return false;
    if (document.body.classList.contains('is-sitting-overlay')) return false;
    if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return false;
    if (t === document.body || t === s.book) return true;
    if (t.classList && t.classList.contains('br-turn')) return true;
    return !!(t.closest && t.closest('.br-flow'));
  }

  function onKeyDown(e) {
    var s = session;
    if (!s || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (!t || (t !== document.body && t.nodeType !== 1)) return;
    if (t.closest && t.closest(KEY_BLOCK_SEL)) return;
    var k = e.key;
    if (k === 'Escape') {
      if (s.immersive && !document.fullscreenElement) {
        e.preventDefault();
        exitImmersive(s);
      }
      return;
    }
    if (!keysAllowed(s, t)) return;
    var inside = s.root.contains(t);
    if (k === 'ArrowRight' || k === 'ArrowLeft') {
      if (!inside && !(t === document.body && visibleShare(s) >= 0.4)) return;
      e.preventDefault();
      if (k === 'ArrowRight') next();
      else prev();
      return;
    }
    if (!inside) return;
    if (k === ' ' || k === 'Spacebar') {
      if (t.closest && t.closest('button, a, summary, .strongs-gloss')) return;
      e.preventDefault();
      if (e.shiftKey) prev();
      else next();
      return;
    }
    if (k === 'PageDown') { e.preventDefault(); next(); }
    else if (k === 'PageUp') { e.preventDefault(); prev(); }
    else if (k === 'Home') { e.preventDefault(); goTo(0); }
    else if (k === 'End') { e.preventDefault(); goTo(s.steps - 1); }
  }

  function onWheel(e) {
    var s = session;
    if (!s || !s.Vw) return;
    var t = e.target;
    if (t.nodeType === 1 && t.closest && t.closest('.br-plate')) return;
    if (!s.immersive && !s.paper.contains(t)) return;
    var dx = e.deltaX;
    var dy = e.deltaY;
    var horizontal = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 30;
    var vertical = s.immersive && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 30;
    if (!horizontal && !vertical) return;
    e.preventDefault();
    var now = Date.now();
    if (now - s.wheelAt < WHEEL_MS) return;
    s.wheelAt = now;
    if ((horizontal ? dx : dy) > 0) next();
    else prev();
  }

  function onPointerDown(e) {
    var s = session;
    if (!s || e.pointerType === 'mouse') return;
    var t = e.target;
    if (t.nodeType === 1 && t.closest && t.closest(CLICK_SKIP_SEL)) return;
    s.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { s.view.setPointerCapture(e.pointerId); } catch (err) { return; }
  }

  function onPointerUp(e) {
    var s = session;
    if (!s || !s.drag || e.pointerId !== s.drag.id) return;
    var d = s.drag;
    s.drag = null;
    var dx = e.clientX - d.x;
    var dy = e.clientY - d.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      s.swipeAt = Date.now();
      if (dx < 0) next();
      else prev();
    }
  }

  function onPointerCancel() {
    if (session) session.drag = null;
  }

  function hasSelection() {
    var sel = window.getSelection ? window.getSelection() : null;
    return !!(sel && !sel.isCollapsed && String(sel).length);
  }

  function onPaperClick(e) {
    var s = session;
    if (!s || Date.now() - s.swipeAt < SWIPE_MS) return;
    var t = e.target;
    if (t.nodeType !== 1 || (t.closest && t.closest(CLICK_SKIP_SEL))) return;
    if (hasSelection()) return;
    var r = s.paper.getBoundingClientRect();
    if (r.width <= 0) return;
    var f = (e.clientX - r.left) / r.width;
    if (f < EDGE) prev();
    else if (f > 1 - EDGE) next();
  }

  function onPaperMove(e) {
    var s = session;
    if (!s) return;
    var r = s.paper.getBoundingClientRect();
    var f = r.width ? (e.clientX - r.left) / r.width : 0.5;
    s.paper.classList.toggle('br-zone-l', f < EDGE);
    s.paper.classList.toggle('br-zone-r', f > 1 - EDGE);
  }

  function onPaperLeave() {
    var s = session;
    if (!s) return;
    s.paper.classList.remove('br-zone-l');
    s.paper.classList.remove('br-zone-r');
  }

  function onNextClick() {
    var s = session;
    if (!s) return;
    if (s.step >= s.steps - 1) {
      if (gateShut(s)) { holdCheckpoint(s); return; }
      dispatch('bookreader:continue', stateOf());
      return;
    }
    next();
  }

  function onRootClick(e) {
    var s = session;
    var t = e.target;
    if (!s || !t || t.nodeType !== 1 || !t.closest) return;
    var a = t.closest('a[href^="#"]');
    if (!a || !s.root.contains(a)) return;
    var id = a.getAttribute('href').slice(1);
    if (!id) return;
    var node = null;
    try { node = document.getElementById(decodeURIComponent(id)); } catch (err) { node = null; }
    if (!node || !s.root.contains(node)) return;
    e.preventDefault();
    revealNode(s, node, null, goTo);
  }

  function onScroll() {
    var s = session;
    if (!s || s.animating) return;
    clearTimeout(s.snapTimer);
    s.snapTimer = setTimeout(function () {
      s.snapTimer = 0;
      if (session !== s || s.animating || !s.Vw) return;
      var target = clamp(Math.round(s.view.scrollLeft / s.Vw), 0, s.steps - 1);
      if (target !== s.step || Math.abs(s.view.scrollLeft - target * s.Vw) > 0.5) goTo(target);
    }, SNAP_MS);
  }

  function onFullscreenChange() {
    var s = session;
    if (!s || !s.immersive) return;
    if (document.fullscreenElement === document.documentElement) s.fsOwned = true;
    if (s.fsOwned && document.fullscreenElement !== document.documentElement) exitImmersive(s);
  }

  function enterImmersive(s) {
    if (s.immersive) return;
    s.immersive = true;
    s.root.classList.add('br-immersive');
    document.documentElement.classList.add('br-immersive-open');
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      try {
        var p = document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(function () {});
      } catch (err) {
        s.fsOwned = false;
      }
    }
    repaginate(s);
  }

  function exitImmersive(s) {
    if (!s.immersive) return;
    s.immersive = false;
    s.root.classList.remove('br-immersive');
    document.documentElement.classList.remove('br-immersive-open');
    if (s.fsOwned && document.fullscreenElement === document.documentElement && document.exitFullscreen) {
      try {
        var p = document.exitFullscreen();
        if (p && p.catch) p.catch(function () {});
      } catch (err) {
        s.fsOwned = false;
      }
    }
    s.fsOwned = false;
    repaginate(s);
  }

  function onFullClick() {
    var s = session;
    if (!s) return;
    if (s.immersive) exitImmersive(s);
    else enterImmersive(s);
  }

  function observeOpening(s) {
    if (!window.IntersectionObserver || reducedMotion()) return;
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i += 1) {
        if (entries[i].intersectionRatio >= 0.35) {
          io.disconnect();
          s.root.classList.add('br-open');
          s.openT = setTimeout(function () { s.root.classList.remove('br-open'); }, 900);
          return;
        }
      }
    }, { threshold: [0, 0.35, 1] });
    io.observe(s.root);
    s.stops.push(function () { io.disconnect(); });
  }

  function abandon(s) {
    stopAll(s);
    session = null;
    s.article.classList.remove('br-mounted');
    dispatch('bookreader:unmount', null);
  }

  function installObservers(s) {
    if (document.fonts) {
      listen(s, document.fonts, 'loadingdone', schedule);
      if (document.fonts.ready) {
        document.fonts.ready.then(function () { schedule(); });
      }
    }
    if (window.MutationObserver) {
      var lastLook = typeLook();
      var attrs = new MutationObserver(function () {
        var look = typeLook();
        if (look === lastLook) return;
        lastLook = look;
        schedule();
      });
      attrs.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
      attrs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      s.stops.push(function () { attrs.disconnect(); });
      var detach = new MutationObserver(function () {
        if (session === s && s.root.parentNode !== s.article) abandon(s);
      });
      detach.observe(s.article, { childList: true });
      s.stops.push(function () { detach.disconnect(); });
    }
    if (window.ResizeObserver) {
      var lastArticleW = Math.round(s.article.clientWidth);
      var ro = new ResizeObserver(function () {
        var w = Math.round(s.article.clientWidth);
        if (w === lastArticleW) return;
        lastArticleW = w;
        if (w > 0) s.articleWidth = w;
        schedule();
      });
      ro.observe(s.article);
      s.contentRO = new ResizeObserver(function () { if (session === s) flowSchedule(s); });
      s.stops.push(function () { ro.disconnect(); if (s.contentRO) s.contentRO.disconnect(); });
    }
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(function () { if (session === s) flowSchedule(s); });
    }
    watchFlows(s);
  }

  function install(s) {
    listen(s, document, 'keydown', onKeyDown);
    listen(s, document, 'checkpoint:passed', function () { if (session === s) updateChrome(s); });
    listen(s, document, 'fullscreenchange', onFullscreenChange);
    listen(s, window, 'resize', schedule);
    listen(s, s.root, 'load', schedule, true);
    listen(s, s.root, 'click', onRootClick);
    listen(s, s.root, 'wheel', onWheel, { passive: false });
    listen(s, s.paper, 'click', onPaperClick);
    listen(s, s.paper, 'mousemove', onPaperMove);
    listen(s, s.paper, 'mouseleave', onPaperLeave);
    listen(s, s.view, 'pointerdown', onPointerDown, { passive: true });
    listen(s, s.view, 'pointerup', onPointerUp);
    listen(s, s.view, 'pointercancel', onPointerCancel);
    listen(s, s.view, 'scroll', onScroll);
    listen(s, s.prevBtn, 'click', function () { prev(); });
    listen(s, s.nextBtn, 'click', onNextClick);
    listen(s, s.scrollBtn, 'click', function () { setView('scroll'); });
    listen(s, s.fullBtn, 'click', onFullClick);
    installObservers(s);
  }

  function closeSession(keepSwitch) {
    var s = session;
    if (!s) return;
    if (last && last.article === s.article) last.anchor = currentAnchor(s);
    session = null;
    stopAll(s);
    if (s.immersive) {
      s.immersive = false;
      s.root.classList.remove('br-immersive');
      document.documentElement.classList.remove('br-immersive-open');
      if (s.fsOwned && document.fullscreenElement === document.documentElement && document.exitFullscreen) {
        try {
          var p = document.exitFullscreen();
          if (p && p.catch) p.catch(function () {});
        } catch (err) {
          s.fsOwned = false;
        }
      }
    }
    var nodes = collectNodes(s);
    var frag = document.createDocumentFragment();
    nodes.forEach(function (node) { frag.appendChild(node); });
    if (s.root.parentNode) s.root.parentNode.removeChild(s.root);
    restoreTouched(s);
    nodes.forEach(function (node) { if (node.nodeType === 1) node.removeAttribute('data-br-i'); });
    s.article.insertBefore(frag, s.article.firstChild);
    if (!keepSwitch) clearSwitches(s.article);
    dispatch('bookreader:unmount', null);
  }

  function openBook(article, o, startAnchor) {
    var s = createSession(article, o);
    session = s;
    try {
      if (!s.originals.length) throw new Error('empty lesson');
      touch(s, article);
      build(s);
      var specs = segment(s.originals);
      if (!specs.length) throw new Error('no lesson content');
      assemble(s, specs);
      article.appendChild(s.root);
      article.classList.add('br-mounted');
      if (!layout(s) || !s.steps) throw new Error('layout failed');
      install(s);
      var at = startAnchor === null ? -1 : stepOfIdx(s, startAnchor);
      s.step = at >= 0 ? clamp(at, 0, s.steps - 1) : 0;
      setScroll(s, s.step * s.Vw);
      updateChrome(s);
      persist(s);
      noteEnd(s);
      observeOpening(s);
    } catch (err) {
      unmount();
      return false;
    }
    dispatch('bookreader:mount', stateOf());
    return true;
  }

  function quietly(fn) {
    var s = session;
    if (!s) return fn();
    pauseFlows(s);
    try { return fn(); } finally { resumeFlows(s); }
  }

  function refresh() {
    if (!session) return false;
    repaginate(session);
    return true;
  }

  function mount(article, opts) {
    if (!article || article.nodeType !== 1) return false;
    var o = normalize(article, opts);
    if (session && session.article === article) return refresh();
    if (session) closeSession(false);
    clearSwitches(article);
    var startAnchor = o.restore ? savedAnchor(o.sheetIndex) : null;
    last = { article: article, opts: o, anchor: startAnchor };
    if (view() === 'scroll') {
      showSwitch(article, function () { setView('book'); });
      return true;
    }
    return openBook(article, o, startAnchor);
  }

  function unmount() {
    if (session) closeSession(false);
    if (last) clearSwitches(last.article);
    last = null;
  }

  function setView(v) {
    var pref = v === 'scroll' ? 'scroll' : 'book';
    setPref(pref);
    if (pref === 'scroll') {
      if (session) {
        var article = session.article;
        closeSession(true);
        showSwitch(article, function () { setView('book'); });
      } else if (last) {
        showSwitch(last.article, function () { setView('book'); });
      }
      return;
    }
    if (!session && last) {
      clearSwitches(last.article);
      openBook(last.article, last.opts, last.anchor);
    }
  }

  function stateOf() {
    var s = session;
    if (!s) {
      return {
        view: view(),
        mode: window.innerWidth - 32 >= 860 ? 'spread' : 'single',
        step: 0, steps: 0, page: 0, pages: 0, immersive: false
      };
    }
    return {
      view: 'book', mode: s.mode, step: s.step, steps: s.steps,
      page: s.page, pages: s.pages, immersive: s.immersive
    };
  }

  window.BookReader = {
    mount: mount, unmount: unmount,
    isActive: function () { return !!session; },
    view: view, setView: setView, next: next, prev: prev,
    goTo: function (index, options) { return goTo(index, options); },
    reveal: reveal, quietly: quietly, refresh: refresh, state: stateOf
  };
})();
