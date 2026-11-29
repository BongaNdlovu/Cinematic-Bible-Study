(function () {
  'use strict';
  var PLATE_CAP = 2.4;
  var RISE_MAX = 14;
  var RISE_GAP = 45;
  var RISE_LIFE = 900;
  var PART_SEL = '.part-header';
  var DASH = '–';

  function blockSpan(node, it, mo, col, gap, spread, fallback) {
    if (it.type !== 'text') return { step: fallback, endStep: fallback };
    var rects = node.getClientRects();
    if (!rects.length) return { step: fallback, endStep: fallback };
    var fr = it.box.getBoundingClientRect();
    var c = Math.max(0, Math.floor((rects[0].left - fr.left - mo + 1) / (col + gap)));
    var maxRight = rects[0].right;
    for (var i = 1; i < rects.length; i += 1) {
      if (rects[i].width > 0 && rects[i].right > maxRight) maxRight = rects[i].right;
    }
    var cEnd = Math.max(c, Math.floor((maxRight - fr.left - mo - 1) / (col + gap)));
    var step = it.start + Math.min(it.steps - 1, Math.floor(c / spread));
    var endStep = it.start + Math.min(it.steps - 1, Math.floor(cEnd / spread));
    return { step: step, endStep: Math.max(step, endStep) };
  }

  function buildBlocksAndSteps(s, mo, col, gap, spread, headingText) {
    var pageNo = 0;
    s.items.forEach(function (it) {
      it.pageBase = pageNo;
      if (it.type === 'text') pageNo += it.cols;
    });
    s.pages = pageNo;

    var blocks = [];
    var prevIdx = -1;
    s.items.forEach(function (it) {
      var prevStep = it.start;
      it.tops.forEach(function (node) {
        var raw = node.getAttribute('data-br-i');
        var idx = raw !== null && !isNaN(Number(raw)) ? Number(raw) : prevIdx;
        prevIdx = idx;
        var span = blockSpan(node, it, mo, col, gap, spread, prevStep);
        prevStep = span.step;
        blocks.push({ idx: idx, node: node, item: it, step: span.step, endStep: span.endStep });
      });
    });
    s.blocks = blocks;

    var partPositions = [];
    blocks.forEach(function (b, p) { if (b.node.matches(PART_SEL)) partPositions.push(p); });
    s.parts = partPositions.map(function (p) {
      return { step: blocks[p].step, label: headingText(blocks[p].node) || 'Part' };
    });

    var info = [];
    s.items.forEach(function (it) {
      for (var k = 0; k < it.steps; k += 1) {
        var rec = { kind: it.type, leftPage: 0, rightPage: 0, anchor: null, part: '', natural: it.natural, item: it };
        if (it.type === 'text') {
          var lc = spread === 2 ? k * 2 : k;
          var rc = k * 2 + 1;
          if (lc < it.cols) rec.leftPage = it.pageBase + lc + 1;
          if (spread === 2 && rc < it.cols) rec.rightPage = it.pageBase + rc + 1;
        }
        info.push(rec);
      }
    });
    info.forEach(function (rec, st) {
      var p = -1;
      var q;
      for (q = 0; q < blocks.length; q += 1) {
        if (blocks[q].step === st) { p = q; break; }
      }
      if (p < 0) {
        for (q = blocks.length - 1; q >= 0; q -= 1) {
          if (blocks[q].step < st) { p = q; break; }
        }
      }
      if (p < 0) p = 0;
      rec.anchor = blocks.length ? blocks[p].idx : null;
      var part = null;
      for (var r = partPositions.length - 1; r >= 0; r -= 1) {
        if (partPositions[r] <= p) { part = blocks[partPositions[r]]; break; }
      }
      rec.part = part ? headingText(part.node) : '';
    });
    s.stepInfo = info;
  }

  function checkpointPlate(s, step) {
    var rec = s.stepInfo && s.stepInfo[step];
    if (!rec || rec.kind !== 'plate' || !rec.item || !rec.item.box) return null;
    return rec.item.box.querySelector('[data-checkpoint]');
  }

  function checkpointOpen(plate) {
    if (!plate) return true;
    var flag = plate.getAttribute('data-checkpoint-passed');
    return flag === 'true' || flag === 'auth';
  }

  function gateShut(s) {
    return !checkpointOpen(checkpointPlate(s, s.step));
  }

  function allowedForward(s, from, to) {
    if (to <= from || !s.stepInfo) return to;
    var limit = to;
    for (var step = from; step < to; step += 1) {
      var plate = checkpointPlate(s, step);
      if (!plate || checkpointOpen(plate)) continue;
      limit = step === from ? from : step;
      break;
    }
    return limit;
  }

  function clearHeld(s) {
    if (!s.root) return;
    var nodes = s.root.querySelectorAll('.checkpoint-plate.is-held');
    for (var i = 0; i < nodes.length; i += 1) nodes[i].classList.remove('is-held');
  }

  function holdCheckpoint(s, dispatch) {
    var plate = checkpointPlate(s, s.step);
    if (plate) plate.classList.add('is-held');
    dispatch('bookreader:held', { checkpoint: plate ? plate.getAttribute('data-checkpoint') : '' });
  }

  function positionLabel(s, rec) {
    var plate = checkpointPlate(s, s.step);
    if (plate) {
      return 'Checkpoint ' + plate.getAttribute('data-checkpoint') + ' of ' + plate.getAttribute('data-checkpoint-total');
    }
    if (!rec || rec.kind === 'plate') return 'Plate';
    if (rec.leftPage && rec.rightPage) return 'pp. ' + rec.leftPage + DASH + rec.rightPage + ' of ' + s.pages;
    if (rec.leftPage) return 'p. ' + rec.leftPage + ' of ' + s.pages;
    return '';
  }

  function viewHeightFor(s, rec, clamp) {
    if (!rec || rec.kind !== 'plate') return s.Vh;
    var cap = s.immersive ? s.Vh : s.Vh * PLATE_CAP;
    return Math.round(clamp(Math.max(s.Vh, rec.natural || 0), s.Vh, cap));
  }

  function lastTextPage(s) {
    for (var i = s.step; i >= 0; i -= 1) {
      var r = s.stepInfo[i];
      if (r && r.kind === 'text' && r.leftPage) return r.leftPage;
    }
    return s.pages ? 1 : 0;
  }

  function paintDeck(s, deckPx) {
    var total = Math.max(0, s.steps - 1);
    var ahead = Math.max(0, total - s.step);
    s.paper.style.setProperty('--br-fore', deckPx(ahead, total));
    s.paper.style.setProperty('--br-past', deckPx(s.step, total));
  }

  function updateChrome(s, clamp, deckPx) {
    var rec = s.stepInfo[s.step] || { kind: 'text', leftPage: 0, rightPage: 0, part: '', natural: 0 };
    var viewPx = viewHeightFor(s, rec, clamp) + 'px';
    if (s.view.style.height !== viewPx) s.view.style.height = viewPx;
    clearHeld(s);

    var first = rec.kind === 'plate' ? lastTextPage(s) : rec.leftPage;
    s.page = first || 0;
    s.pos.textContent = positionLabel(s, rec);

    var leftNo = rec.kind === 'text' && rec.leftPage ? String(rec.leftPage) : '';
    var rightNo = rec.kind === 'text' && rec.rightPage ? String(rec.rightPage) : '';
    if (s.mode === 'single') {
      s.folioL.textContent = '';
      s.folioR.textContent = leftNo;
    } else {
      s.folioL.textContent = leftNo;
      s.folioR.textContent = rightNo;
    }
    s.runL.textContent = s.opts.title;
    s.runR.textContent = rec.part || s.opts.title;

    var label = s.pages ? (rec.kind === 'plate' ? 'Lesson text, plate, page ' : 'Lesson text, page ') + first + ' of ' + s.pages : 'Lesson text';
    s.book.setAttribute('aria-label', label);

    var endStep = s.steps - 1;
    var atEnd = s.step >= endStep;
    s.prevBtn.setAttribute('aria-disabled', s.step <= 0 ? 'true' : 'false');
    s.nextBtn.setAttribute('aria-disabled', gateShut(s) ? 'true' : 'false');
    s.nextBtn.setAttribute('aria-label', atEnd ? 'Continue' : 'Next page');
    s.nextBtn.classList.toggle('is-continue', atEnd);
    s.nextText.textContent = atEnd ? 'Continue' : '';

    s.railFill.style.width = (endStep > 0 ? (s.step / endStep) * 100 : 100) + '%';
    s.marks.forEach(function (m) {
      m.classList.toggle('is-passed', Number(m.getAttribute('data-step')) <= s.step);
    });
    s.fullBtn.setAttribute('aria-pressed', s.immersive ? 'true' : 'false');
    s.root.classList.toggle('br-on-plate', rec.kind === 'plate');
    paintDeck(s, deckPx);
  }

  function blockOfIdx(s, idx) {
    for (var i = 0; i < s.blocks.length; i += 1) {
      if (s.blocks[i].idx === idx) return s.blocks[i];
    }
    return null;
  }

  function stepOfIdx(s, idx) {
    var b = blockOfIdx(s, idx);
    return b ? b.step : -1;
  }

  function currentAnchor(s) {
    if (s.pin) return s.pin.idx;
    var r = s.stepInfo[s.step];
    return r ? r.anchor : null;
  }

  function setScroll(s, x) {
    s.view.scrollLeft = x;
    if (s.view.scrollTop) s.view.scrollTop = 0;
  }

  function clearRises(s) {
    clearTimeout(s.riseTimer);
    s.riseTimer = 0;
    s.risers.forEach(function (node) {
      node.classList.remove('br-rise');
      node.style.removeProperty('--br-d');
    });
    s.risers = [];
  }

  function riseBlocks(s, reducedMotion, touch) {
    clearRises(s);
    if (reducedMotion()) return;
    var picked = [];
    for (var i = 0; i < s.blocks.length && picked.length < RISE_MAX; i += 1) {
      var b = s.blocks[i];
      if (b.step === s.step && b.item.type === 'text') picked.push(b.node);
    }
    picked.forEach(function (node, n) {
      touch(s, node);
      node.classList.add('br-rise');
      node.style.setProperty('--br-d', n * RISE_GAP + 'ms');
      s.risers.push(node);
    });
    if (s.risers.length) s.riseTimer = setTimeout(function () { clearRises(s); }, RISE_LIFE);
  }

  function animateTurn(s, from, to, deps) {
    deps.stopAnim(s);
    var span = Math.abs(to - from) / s.Vw;
    var dur = Math.min(640, 420 + 60 * span);
    var t0 = null;
    s.animating = true;
    s.paper.style.setProperty('--br-leaf', '0');
    s.paper.style.setProperty('--br-leaf-a', '0');
    s.book.setAttribute('data-dir', to >= from ? 'next' : 'prev');
    s.book.classList.add('is-turning');
    var tick = function (now) {
      if (deps.getSession() !== s) return;
      if (t0 === null) t0 = now;
      var p = deps.clamp((now - t0) / dur, 0, 1);
      var e = 1 - Math.pow(1 - p, 3);
      s.paper.style.setProperty('--br-leaf', e.toFixed(3));
      s.paper.style.setProperty('--br-leaf-a', Math.sin(p * Math.PI).toFixed(3));
      if (p < 1) {
        setScroll(s, from + (to - from) * e);
        s.animId = requestAnimationFrame(tick);
      } else {
        s.animId = 0;
        s.animating = false;
        setScroll(s, to);
        s.book.classList.remove('is-turning');
        s.paper.style.removeProperty('--br-leaf');
        s.paper.style.removeProperty('--br-leaf-a');
        riseBlocks(s, deps.reducedMotion, deps.touch);
      }
    };
    s.animId = requestAnimationFrame(tick);
  }

  function revealNode(s, node, options, goTo) {
    var item = null;
    for (var i = 0; i < s.items.length; i += 1) {
      if (s.items[i].el.contains(node)) { item = s.items[i]; break; }
    }
    if (!item) return false;
    if (item.type === 'plate') return goTo(item.start, options);
    var probe = node;
    var rects = probe.getClientRects();
    while (!rects.length && probe && probe !== item.box) {
      probe = probe.parentNode;
      rects = probe && probe.getClientRects ? probe.getClientRects() : [];
    }
    if (!rects.length) return goTo(item.start, options);
    var fr = item.box.getBoundingClientRect();
    var c = Math.max(0, Math.floor((rects[0].left - fr.left - s.mo + 1) / (s.col + s.gap)));
    return goTo(item.start + Math.min(item.steps - 1, Math.floor(c / s.spread)), options);
  }

  window.BookReaderChrome = Object.freeze({
    buildBlocksAndSteps: buildBlocksAndSteps, gateShut: gateShut, allowedForward: allowedForward,
    holdCheckpoint: holdCheckpoint, updateChrome: updateChrome, blockOfIdx: blockOfIdx,
    stepOfIdx: stepOfIdx, currentAnchor: currentAnchor, setScroll: setScroll,
    animateTurn: animateTurn, revealNode: revealNode
  });
})();
