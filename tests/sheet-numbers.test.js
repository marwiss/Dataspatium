// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The sheets that a drawing's texts go on to are counted (P-1751), and a sheet is written as PDF in turns (P-1750). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.require('ui/i18n').t(k, p);
  const kit = () => D.ensure(['kontrollera'], () => D.require('viz/sheet-numbers'));
  /** A drawing's sheet as viz/model-sheets gives it, with a list of `lines` texts. */
  const sheet = (n, of, lines, draw = (_ctx) => {}) => ({ rows: [], paper: 'A3', scale: 100, index: n - 1, sheet: [n, of], grid: false,
    site: { focus: [0, 0, 20, 20], draw, sections: [{ heading: 'Rum', lines: Array.from({ length: lines }, (_v, i) => `Rad ${i} på ritning ${n}`) }], title: [{ text: 'Ritning ' + n, bold: true }], declaration: ['Ritad'], north: false, page: t('drawing.page', { n, of }), alt: 'Ritning ' + n } });
  const has = (page, text) => page.replace(/<[^>]+>/g, '|').includes(text);

  test('sheet numbers P-1751: one drawing whose texts go on is sheet 1(2) and 2(2), and the first says where they go on', async (assert) => {
    const [first, last] = await (await kit()).build({ whole: true, sheets: [sheet(1, 1, 120)] });
    assert.deepEqual([first.pages.length, last.pages.length], [1, 1]);
    assert.ok(has(first.pages[0], t('drawing.page', { n: 1, of: 2 })) && has(first.pages[0], t('drawing.page.next', { n: 2 })), 'the first');
    assert.ok(has(last.pages[0], t('drawing.page', { n: 2, of: 2 })) && has(last.pages[0], 'Rad 119 på ritning 1'), 'the second, with the last of the texts');
    const [alone, ...none] = await (await kit()).build({ whole: true, sheets: [sheet(1, 1, 5)] });
    assert.equal(none.length, 0); assert.ok(has(alone.pages[0], t('drawing.page', { n: 1, of: 1 })), 'a list that has room is as before');
    return 'ok';
  });

  test('sheet numbers P-1751: the drawings keep their numbers and the further sheets come after them; a part of the drawings says what goes on', async (assert) => {
    const mod = await kit(); const all = [sheet(1, 3, 120), sheet(2, 3, 5), sheet(3, 3, 120)]; const built = await mod.build({ whole: true, sheets: all }); const pages = built.flatMap((b) => b.pages);
    assert.equal(pages.length, 5); pages.forEach((p, i) => assert.ok(has(p, t('drawing.page', { n: i + 1, of: 5 })), 'page ' + (i + 1)));
    assert.ok(has(pages[0], t('drawing.page.next', { n: 4 })) && has(pages[2], t('drawing.page.next', { n: 5 })) && has(pages[4], 'Rad 119 på ritning 3'), 'where each goes on');
    const apart = await mod.build({ whole: true, sheets: all }, { apart: true }); assert.deepEqual(apart.map((b) => b.pages.length), [2, 1, 2]); assert.ok(has(apart[2].pages[1], t('drawing.page', { n: 5, of: 5 })), 'the same number in a file of its own');
    const [part] = await mod.build({ whole: false, sheets: [all[2]] });
    assert.ok(has(part.pages[0], t('drawing.page', { n: 3, of: 3 })) && has(part.pages[0], t('plan.sheet.continued.site')) && has(part.pages[1], t('drawing.page.more', { n: 3, of: 3, k: 1 })), 'one of three');
    return 'ok';
  });

  /** The page's longest task while something is done, in ms; null where the browser does not tell. */
  async function longest(work) {
    const can = (PerformanceObserver.supportedEntryTypes || []).includes('longtask'); let most = 0;
    const seen = can ? new PerformanceObserver((list) => { for (const e of list.getEntries()) most = Math.max(most, Math.round(e.duration)); }) : null; if (seen) seen.observe({ entryTypes: ['longtask'] });
    try { await work(); await new Promise((r) => setTimeout(r, 300)); } finally { if (seen) seen.disconnect(); }
    return can ? most : null;
  }

  test('sheet numbers P-1750: a sheet of thousands of lines and words becomes a PDF in turns, nothing lost and in the same order', async (assert) => {
    const plan = D.require('viz/plan-sheet'); const turns = D.require('viz/pdf-turns');
    const busy = (ctx) => {
      ctx.lineWidth = 0.13; ctx.strokeStyle = '#1f4e79'; ctx.fillStyle = '#000000'; ctx.font = `2px ${D.require('viz/plan-font').family()}`;
      for (let i = 0; i < 2500; i++) { const x = 30 + (i % 50) * 4; const y = 30 + Math.floor(i / 50) * 4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3, y + 2); ctx.stroke(); if (i % 5 === 0) ctx.fillText('T' + i, x, y); }
      ctx.beginPath(); for (let i = 0; i < 6000; i++) { ctx.moveTo(30 + (i % 200), 30 + i / 30); ctx.lineTo(30.5 + (i % 200), 30 + i / 30); } ctx.stroke();
    };
    const built = plan.build(sheet(1, 1, 20, busy)); const doc = new DOMParser().parseFromString(built.pages[0], 'image/svg+xml').documentElement;
    // The slices together are the picture: every word and every line, in order.
    turns.gather(doc); const nodes = Array.from(doc.children).filter((n) => n.nodeName !== 'defs');
    const wordsOf = (list) => list.flatMap((n) => (n.localName === 'text' ? [n] : Array.from(n.querySelectorAll('text')))).map((x) => x.textContent);
    const linesOf = (list) => list.flatMap((n) => (n.localName === 'path' ? [n] : Array.from(n.querySelectorAll('path')))).map((x) => x.getAttribute('d')).join('');
    const words = wordsOf(nodes); const lines = linesOf(nodes); const parts = [...turns.slices(nodes)];
    assert.ok(words.length > 500 && parts.length > 40, `${words.length} words in ${parts.length} slices`); assert.deepEqual(wordsOf(parts.flat()), words); assert.ok(linesOf(parts.flat()) === lines, 'the same lines');
    await plan.toPdf(plan.build(sheet(1, 1, 2)), { title: 'Varm' }); // the libraries and the typeface are read once
    let blob = /** @type {any} */ (null); const most = await longest(async () => { blob = await plan.toPdf(built, { title: 'Tät' }); });
    assert.ok(blob.size > 20000, 'a file: ' + blob.size);
    // The machine that tests is slower than a computer at a desk, and two browsers share it.
    if (most !== null) assert.ok(most <= 100, `the longest task is ${most} ms`);
    return most === null ? 'no long tasks told here' : `longest task ${most} ms`;
  }, 120000);
})();
