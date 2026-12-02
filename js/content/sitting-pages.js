(function (root) {
  const CHAPTERS = Object.freeze(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10-12']);
  const HUB = 'sittings/index.html';

  function slugOf(chapter) {
    return 'daniel-' + chapter;
  }

  function labelOf(chapter) {
    return 'Daniel ' + chapter.replace('-', '–');
  }

  const SLUGS = Object.freeze(['prologue'].concat(CHAPTERS.map(slugOf)));
  const LABELS = Object.freeze(['The Prologue'].concat(CHAPTERS.map(labelOf)));

  function previewPath(index) {
    const slug = SLUGS[Number(index)];
    if (!slug) return HUB;
    return 'sittings/' + slug + '.html';
  }

  root.SittingPages = Object.freeze({ slugs: SLUGS, labels: LABELS, hubPath: HUB, previewPath: previewPath });
})(window);
