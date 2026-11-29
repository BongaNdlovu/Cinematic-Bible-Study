(function () {
  'use strict';
  var PLATE_SEL = 'figure[data-diagram], figure.lesson-infographic, .checkpoint-plate';
  var DIAGRAM_SEL = 'figure[data-diagram]';
  var REPLAY_SEL = '[data-chain-replay]';
  var PATH_NEXT = 'M9 5l7 7-7 7';
  var PATH_PREV = 'M15 5l-7 7 7 7';

  function el(tag, cls) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }

  function isWhitespace(node) {
    return node.nodeType === 3 && !/\S/.test(node.nodeValue);
  }

  function isPlate(node) {
    if (node.nodeType !== 1) return false;
    return node.matches(PLATE_SEL) || !!node.querySelector(DIAGRAM_SEL);
  }

  function elementChildren(node) {
    return Array.prototype.filter.call(node.childNodes, function (child) {
      return child.nodeType === 1;
    });
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function writeStore(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { return false; }
    return true;
  }

  function dispatch(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail: detail === undefined ? null : detail }));
  }

  function normalize(article, opts) {
    var o = opts || {};
    var sheet = typeof o.sheetIndex === 'number' && !isNaN(o.sheetIndex)
      ? o.sheetIndex
      : parseInt(article.getAttribute('data-sheet-index'), 10);
    if (isNaN(sheet)) sheet = null;
    var titleNode = document.getElementById('sheet-title');
    var fallback = titleNode ? titleNode.textContent : '';
    return {
      sheetIndex: sheet,
      title: String(o.title || fallback || 'Lesson').replace(/\s+/g, ' ').trim(),
      kicker: String(o.kicker || '').replace(/\s+/g, ' ').trim(),
      restore: !!o.restore
    };
  }

  function touch(s, node) {
    if (s.touched.has(node)) return;
    s.touched.set(node, { cls: node.getAttribute('class'), style: node.getAttribute('style') });
  }

  function restoreTouched(s) {
    s.touched.forEach(function (rec, node) {
      if (rec.cls === null) node.removeAttribute('class');
      else node.setAttribute('class', rec.cls);
      if (rec.style === null) node.removeAttribute('style');
      else node.setAttribute('style', rec.style);
    });
    s.touched.clear();
  }

  function createSession(article, opts) {
    return {
      article: article, opts: opts,
      originals: Array.prototype.slice.call(article.childNodes),
      articleWidth: article.clientWidth || 0,
      touched: new Map(), stops: [], items: [], blocks: [], risers: [], parts: [], marks: [], stepInfo: [],
      root: null, bar: null, desk: null, book: null, paper: null, view: null, track: null, foot: null,
      rail: null, railFill: null, pos: null, runL: null, runR: null, folioL: null, folioR: null,
      sweep: null, shadeL: null, shadeR: null, fold: null, prevBtn: null, nextBtn: null, nextText: null,
      scrollBtn: null, fullBtn: null, kickerEl: null, titleEl: null, flowWatch: null, flowTimer: 0,
      Vw: 0, Vh: 0, mo: 0, gap: 0, col: 0, spread: 2, mode: 'spread',
      step: 0, steps: 0, pages: 0, page: 0, immersive: false, fsOwned: false, endFired: false,
      animId: 0, animating: false, snapTimer: 0, riseTimer: 0, reTimer: 0, openT: 0,
      wheelAt: 0, swipeAt: 0, drag: null, pin: null
    };
  }

  function svgArrow(path) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', path);
    svg.appendChild(p);
    return svg;
  }

  function turnButton(cls, label, path) {
    var b = el('button', cls);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-disabled', 'false');
    b.appendChild(el('span', 'br-turn-text'));
    b.appendChild(svgArrow(path));
    return b;
  }

  function toolButton(label, action) {
    var b = el('button', 'br-tool');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('data-br', action);
    return b;
  }

  function build(s) {
    s.root = el('section', 'br-root');
    s.root.setAttribute('aria-label', 'Lesson as a book');
    s.bar = el('header', 'br-bar');
    var heading = el('div', 'br-heading');
    s.kickerEl = el('span', 'br-kicker');
    s.kickerEl.textContent = s.opts.kicker;
    s.titleEl = el('h2', 'br-title');
    s.titleEl.textContent = s.opts.title;
    heading.appendChild(s.kickerEl);
    heading.appendChild(s.titleEl);
    var tools = el('div', 'br-tools');
    s.scrollBtn = toolButton('Scroll view', 'scroll');
    s.fullBtn = toolButton('Full screen', 'full');
    s.fullBtn.setAttribute('aria-pressed', 'false');
    tools.appendChild(s.scrollBtn);
    tools.appendChild(s.fullBtn);
    s.bar.appendChild(heading);
    s.bar.appendChild(tools);

    s.desk = el('div', 'br-desk');
    s.book = el('div', 'br-book');
    s.book.tabIndex = 0;
    s.book.setAttribute('role', 'group');
    s.book.setAttribute('aria-roledescription', 'book');
    s.book.setAttribute('aria-label', 'Lesson text');
    s.prevBtn = turnButton('br-turn br-prev', 'Previous page', PATH_PREV);
    s.nextBtn = turnButton('br-turn br-next', 'Next page', PATH_NEXT);
    s.nextText = s.nextBtn.querySelector('.br-turn-text');

    s.paper = el('div', 'br-paper');
    s.view = el('div', 'br-view');
    s.track = el('div', 'br-track');
    s.view.appendChild(s.track);
    s.shadeL = el('div', 'br-shade-l');
    s.shadeR = el('div', 'br-shade-r');
    s.fold = el('div', 'br-fold');
    s.runL = el('div', 'br-runhead-l');
    s.runR = el('div', 'br-runhead-r');
    s.folioL = el('div', 'br-folio-l');
    s.folioR = el('div', 'br-folio-r');
    s.sweep = el('div', 'br-sweep');
    [s.view, s.shadeL, s.shadeR, s.fold, s.runL, s.runR, s.folioL, s.folioR, s.sweep].forEach(function (node) {
      s.paper.appendChild(node);
    });
    s.book.appendChild(s.prevBtn);
    s.book.appendChild(s.paper);
    s.book.appendChild(s.nextBtn);
    s.desk.appendChild(s.book);

    s.foot = el('footer', 'br-foot');
    s.pos = el('div', 'br-pos');
    s.pos.setAttribute('aria-live', 'polite');
    s.rail = el('div', 'br-rail');
    s.railFill = el('div', 'br-rail-fill');
    s.rail.appendChild(s.railFill);
    var hint = el('div', 'br-hint');
    hint.textContent = '← → turn the page';
    s.foot.appendChild(s.pos);
    s.foot.appendChild(s.rail);
    s.foot.appendChild(hint);

    s.root.appendChild(s.bar);
    s.root.appendChild(s.desk);
    s.root.appendChild(s.foot);
  }

  function segment(nodes) {
    var specs = [];
    var pending = [];
    var current = null;
    var i = 0;
    while (i < nodes.length) {
      var node = nodes[i];
      if (isWhitespace(node)) {
        if (current) current.nodes.push(node);
        else if (specs.length) specs[specs.length - 1].nodes.push(node);
        else pending.push(node);
        i += 1;
        continue;
      }
      if (isPlate(node)) {
        var plate = { type: 'plate', nodes: pending.concat([node]) };
        pending = [];
        var j = i + 1;
        var between = [];
        while (j < nodes.length && isWhitespace(nodes[j])) {
          between.push(nodes[j]);
          j += 1;
        }
        if (j < nodes.length && nodes[j].nodeType === 1 && nodes[j].matches(REPLAY_SEL)) {
          plate.nodes = plate.nodes.concat(between, [nodes[j]]);
          i = j + 1;
        } else {
          i += 1;
        }
        specs.push(plate);
        current = null;
        continue;
      }
      if (!current) {
        current = { type: 'text', nodes: pending };
        pending = [];
        specs.push(current);
      }
      current.nodes.push(node);
      i += 1;
    }
    return specs;
  }

  function assemble(s, specs) {
    var order = new Map();
    s.originals.forEach(function (node, index) { order.set(node, index); });
    specs.forEach(function (spec) {
      var plate = spec.type === 'plate';
      var item = {
        type: spec.type,
        el: el('div', plate ? 'br-item is-plate' : 'br-item is-text'),
        box: el('div', plate ? 'br-plate' : 'br-flow'),
        start: 0, steps: 1, cols: 0, pageBase: 0, natural: 0, tops: []
      };
      spec.nodes.forEach(function (node) {
        if (node.nodeType === 1) node.setAttribute('data-br-i', String(order.get(node)));
        item.box.appendChild(node);
      });
      item.tops = elementChildren(item.box);
      item.el.appendChild(item.box);
      s.track.appendChild(item.el);
      s.items.push(item);
    });
  }

  function collectNodes(s) {
    var out = [];
    Array.prototype.slice.call(s.track.childNodes).forEach(function (item) {
      if (item.nodeType !== 1 || !item.classList.contains('br-item')) { out.push(item); return; }
      Array.prototype.slice.call(item.childNodes).forEach(function (child) {
        if (child.nodeType === 1 && (child.classList.contains('br-flow') || child.classList.contains('br-plate'))) {
          Array.prototype.slice.call(child.childNodes).forEach(function (node) { out.push(node); });
        } else {
          out.push(child);
        }
      });
    });
    return out;
  }

  function headingText(node) {
    var h = node.querySelector('h1, h2, h3, h4');
    var src = h || node;
    return String(src.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function renderMarks(s, onJump) {
    s.marks.forEach(function (m) { if (m.parentNode) m.parentNode.removeChild(m); });
    s.marks = [];
    var span = Math.max(1, s.steps - 1);
    s.parts.forEach(function (p) {
      var m = el('button', 'br-mark');
      m.type = 'button';
      m.title = p.label;
      m.setAttribute('aria-label', 'Go to ' + p.label);
      m.setAttribute('data-step', String(p.step));
      m.style.left = (p.step / span) * 100 + '%';
      m.addEventListener('click', function () { onJump(p.step); });
      s.rail.appendChild(m);
      s.marks.push(m);
    });
  }

  function typeClasses(target) {
    return String(target.className || '').split(/\s+/).filter(function (c) {
      return /mode$|theme|font|projection|dark|light/.test(c);
    }).sort().join(' ');
  }

  function typeLook() {
    var html = document.documentElement;
    return [html.getAttribute('style') || '', html.getAttribute('data-theme') || '', typeClasses(html), typeClasses(document.body)].join('|');
  }

  function clearSwitches(article) {
    Array.prototype.slice.call(article.children).forEach(function (child) {
      if (child.classList && child.classList.contains('br-switch') && child.parentNode) child.parentNode.removeChild(child);
    });
  }

  function showSwitch(article, onBook) {
    clearSwitches(article);
    var bar = el('div', 'br-switch');
    var label = el('span', 'br-switch-label');
    label.textContent = 'Scroll view';
    var btn = el('button', 'br-switch-btn');
    btn.type = 'button';
    btn.textContent = 'Read as a book';
    btn.addEventListener('click', onBook);
    bar.appendChild(label);
    bar.appendChild(btn);
    article.insertBefore(bar, article.firstChild);
  }

  window.BookReaderDom = Object.freeze({
    el: el, elementChildren: elementChildren, reducedMotion: reducedMotion,
    readStore: readStore, writeStore: writeStore, dispatch: dispatch,
    normalize: normalize, touch: touch, restoreTouched: restoreTouched,
    createSession: createSession, build: build, segment: segment, assemble: assemble,
    collectNodes: collectNodes, headingText: headingText, renderMarks: renderMarks,
    typeLook: typeLook, clearSwitches: clearSwitches, showSwitch: showSwitch
  });
})();
