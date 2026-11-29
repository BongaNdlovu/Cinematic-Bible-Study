import { diagramCite, makeCiteResolver } from '/js/pages/study/diagrams/cite.js';
import { bodyChain } from '/js/pages/study/diagrams/chain.js';
import { bodyComparison } from '/js/pages/study/diagrams/comparison.js';
import { bodyTable } from '/js/pages/study/diagrams/table.js';
import { bodyFlow, flowContinuation, wireFlow } from '/js/pages/study/diagrams/flow.js';
import { bodyTimeline, wireTimeline } from '/js/pages/study/diagrams/timeline.js';
import { FULLSCREEN_KINDS, fullscreenControlHtml, releaseFigureFullscreen, releaseFullscreenLeftovers, wireDiagramFullscreen } from '/js/pages/study/diagrams/fullscreen.js';
import { bodyStory, wireStory } from '/js/pages/study/story.js';
import { decorateCitations, escapeStudy, referenceIndex } from '/js/pages/study/references.js';

/* Mindmap: the steps around a centre node. js/pages/study/mindmap.js renders into
   this host and owns the frame loop, observers and listeners, so it is
   destroyed with the figure. */
export function bodyMindmap(spec) {
  return '<div class="mm" data-mm-host></div>';
}

export function replayControlFor(figure) {
  for (let node = figure ? figure.nextElementSibling : null; node; node = node.nextElementSibling) {
    if (node.matches('figure.chain')) return null;
    if (node.matches('[data-chain-replay]')) return node;
  }
  return null;
}

export function wireFigure(state) {
  const figure = state.figure;
  const panel = figure.querySelector('.chain-body');
  const toggle = figure.querySelector('.chain-toggle');
  const replay = state.replay || replayControlFor(figure);
  if (!figure || !panel || !toggle || !replay) return;

  const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const raf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : (cb) => setTimeout(cb, 16);
  const caf = window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : window.clearTimeout;
  let frame = 0;
  let started = false;

  const play = () => {
    if (reduce && reduce.matches) { figure.classList.add('is-visible'); return; }
    figure.classList.remove('is-visible');
    caf(frame);
    frame = raf(() => { frame = raf(() => figure.classList.add('is-visible')); });
  };
  const start = () => { if (started) return; started = true; play(); };
  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Collapse diagram' : 'Expand diagram');
    panel.hidden = !open;
  };

  if (figure.getBoundingClientRect().top < window.innerHeight * 0.9) start();
  else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) { io.disconnect(); start(); }
    }, { rootMargin: '0px 0px -15% 0px', threshold: 0 });
    io.observe(figure);
  } else start();

  toggle.addEventListener('click', () => {
    if (state.ownsToggle === true) {
      if (toggle.getAttribute('aria-expanded') === 'true') play();
      return;
    }
    const open = toggle.getAttribute('aria-expanded') !== 'false';
    setOpen(!open);
    if (!open) { started = true; play(); }
  });
  replay.addEventListener('click', () => { setOpen(true); started = true; play(); });
}

export function releaseSheetFigures(root) {
  if (!root) return;
  root.querySelectorAll('figure').forEach((figure) => {
    releaseFigureFullscreen(figure);
    if (figure.__mm && typeof figure.__mm.destroy === 'function') figure.__mm.destroy();
    figure.__mm = null;
    if (typeof figure.__storyRelease === 'function') figure.__storyRelease();
    figure.__storyRelease = null;
  });
  releaseFullscreenLeftovers();
}

function renderDiagramBody(kind, spec, steps, rows, canResolve, id, figure, specs) {
  const isStory = kind === 'chain' || kind === 'steps';
  let storyStart = 0;
  if (isStory && kind === 'chain') {
    const mid = steps.findIndex((step) => step.centre);
    if (mid >= 0) storyStart = mid;
  }
  if (isStory) return { isStory, body: bodyStory(spec, steps, canResolve, storyStart, id) };
  if (kind === 'comparison') return { isStory: false, body: bodyComparison(spec, steps, canResolve) };
  if (kind === 'table') return { isStory: false, body: bodyTable(spec, rows) };
  if (kind === 'flow') return { isStory: false, body: bodyFlow(spec, steps, canResolve, id, flowContinuation(figure, specs, kind)) };
  if (kind === 'mindmap') return { isStory: false, body: bodyMindmap(spec, steps, canResolve) };
  if (kind === 'timeline') return { isStory: false, body: bodyTimeline(spec, steps, canResolve) };
  return { isStory: false, body: bodyChain(spec, steps, true, canResolve) };
}

function mountDiagramFigure(figure, specs, refs, canResolve) {
  releaseFigureFullscreen(figure);
  if (figure.__mm && typeof figure.__mm.destroy === 'function') figure.__mm.destroy();
  figure.__mm = null;
  if (typeof figure.__storyRelease === 'function') figure.__storyRelease();
  figure.__storyRelease = null;

  const id = figure.getAttribute('data-diagram');
  const spec = specs[id];
  if (!spec) return;
  const steps = Array.isArray(spec.steps) ? spec.steps : [];
  const rows = Array.isArray(spec.rows) ? spec.rows : [];
  const kind = spec.kind || 'chain';
  if ((kind === 'table' ? rows : steps).length < 2) return;

  const { isStory, body } = renderDiagramBody(kind, spec, steps, rows, canResolve, id, figure, specs);
  const asciiEl = figure.querySelector('.chain-ascii');
  const ascii = asciiEl ? asciiEl.textContent : '';

  figure.classList.add('chain');
  figure.setAttribute('data-chain', '');
  figure.innerHTML =
    (FULLSCREEN_KINDS.has(kind) ? fullscreenControlHtml() : '') +
    '<button class="chain-toggle" type="button" aria-expanded="true" aria-controls="' + id + '-body" aria-label="Collapse diagram">' +
      '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5l5 5 5-5"/></svg>' +
    '</button>' +
    (spec.title ? '<figcaption class="chain-title-cap">' + escapeStudy(spec.title) + '</figcaption>' : '') +
    (ascii ? '<pre class="chain-ascii" aria-hidden="true">' + escapeStudy(ascii) + '</pre>' : '') +
    '<div class="chain-body" id="' + id + '-body">' + body + '</div>' +
    (spec.note ? '<p class="chain-note">' + escapeStudy(spec.note) + '</p>' : '');

  if (isStory) {
    figure.classList.add('is-story');
    wireStory(figure);
  } else {
    const replay = document.createElement('button');
    replay.type = 'button';
    replay.className = 'chain-replay';
    replay.setAttribute('data-chain-replay', '');
    replay.textContent = 'Replay animation';
    figure.parentNode.insertBefore(replay, figure.nextSibling);
    if (kind === 'flow') {
      wireStory(figure);
      wireFigure({ figure: figure, replay: replay, ownsToggle: true });
      wireFlow(figure);
    } else {
      wireFigure({ figure: figure, replay: replay });
      if (kind === 'timeline') wireTimeline(figure);
      if (FULLSCREEN_KINDS.has(kind)) wireDiagramFullscreen(figure, kind);
    }
  }
  if (kind === 'mindmap' && window.MindMap && typeof window.MindMap.create === 'function') {
    const mmHost = figure.querySelector('.mm');
    if (mmHost) figure.__mm = window.MindMap.create(mmHost, spec, { cite: diagramCite, canResolve: canResolve });
  }
  if (refs.length) decorateCitations(figure, refs);
}

export function renderSheetDiagrams(data) {
  document.querySelectorAll('body > .story-read').forEach((node) => {
    if (typeof node.disarmStoryReader === 'function') node.disarmStoryReader();
    node.remove();
  });
  document.documentElement.classList.remove('story-read-open');
  document.documentElement.classList.remove('dfx-open');
  releaseFullscreenLeftovers();
  const sheet = data || {};
  const specs = sheet.diagrams || (sheet.diagram ? { legacy: sheet.diagram } : {});
  const article = document.getElementById('sheet-article');
  if (!article) return;
  const sheetIndex = Number(article.getAttribute('data-sheet-index'));
  const refs = referenceIndex(isNaN(sheetIndex) ? 0 : sheetIndex);
  const canResolve = makeCiteResolver(refs);
  article.querySelectorAll('figure[data-diagram]').forEach((figure) => {
    mountDiagramFigure(figure, specs, refs, canResolve);
  });
}
