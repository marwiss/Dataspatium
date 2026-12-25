// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for viz/contrast: a drawing's own colours made readable on the theme's background, and the drawing itself, with what is
 * exported of it, left in the file's colours. Constructed drawings only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const load = () => D.ensure(['model'], () => D.require('viz/contrast'));
  const line = (colour, y) => [0, 'LINE', 8, 'A', 62, colour, 10, 0, 20, y, 11, 10, 21, y];
  const DXF = [0, 'SECTION', 2, 'ENTITIES', line(5, 0), line(2, 2), line(7, 4), line(1, 6), 0, 'ENDSEC', 0, 'EOF'].flat(Infinity).join('\r\n') + '\r\n';

  test('contrast: a colour too close to the background is lightened or darkened just enough, the others are left alone', async (assert) => {
    const c = await load();
    assert.equal(Math.round(c.ratio('#000', '#ffffff')), 21);
    assert.equal(c.ratio('red', '#ffffff'), 0, 'a word is not read');
    for (const [colour, background] of [['#0000ff', '#000000'], ['#ffff00', '#f7f6f2'], ['#00ff00', '#f7f6f2'], ['#202020', 'rgb(0, 0, 0)'], ['#ffffff', '#ffffff'], ['#808080', '#777777']]) {
      const to = c.readable(colour, background);
      assert.ok(to !== colour && /^#[0-9a-f]{6}$/.test(to) && c.ratio(to, background) >= c.LEAST, `${colour} on ${background} became ${to}`);
    }
    const blue = c.readable('#0000ff', '#000000');
    assert.ok(blue.endsWith('ff') && c.ratio(blue, '#000000') < c.LEAST + 1, 'still blue, and no lighter than it needs: ' + blue);
    assert.deepEqual([c.readable('#0000ff', '#f7f6f2'), c.readable('#ffff00', '#000000'), c.readable('red', '#000000')], ['#0000ff', '#ffff00', 'red']);
    const svg = '<svg><g stroke="#0000ff"/><g stroke="#0000ff"/><g stroke="#ffff00"/></svg>';
    assert.equal(c.rules(svg, '#000000', '.x'), `.x [stroke="#0000ff"]{stroke:${blue};color:${blue}}`, 'one rule per colour that needs it');
    return 'ok';
  });

  test('contrast: a DXF drawing is shown readable in light and dark, while the drawing and its export keep the file\'s colours', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const c = await load();
    const datasets = D.require('data/datasets'); const theme = D.require('ui/theme'); const was = theme.get();
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const until = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > 15000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
    let id = '';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([DXF], 'farger.dxf'), { format: 'model' }, null, 'Färger'); id = meta.id;
      await until(() => shell.store.get().datasets.some((d) => d.id === id), 'the drawing in the store');
      shell.store.set({ selectedId: id }); theme.set('light');
      shell.activate('bearbeta');
      const svg = await until(() => root.querySelector('.dm-dxf-svg'), 'the drawing');
      const hex = (text) => '#' + (/** @type {any} */ (/(\d+), (\d+), (\d+)/.exec(text) || [])).slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('');
      const shown = (n) => hex(getComputedStyle(/** @type {Element} */ (svg.querySelector(`[data-id="${n}"] path`))).stroke);
      const light = [1, 2, 3, 4].map(shown); const paper = c.theme().surface;
      assert.equal(light[0], '#0000ff', 'blue stands out from paper');
      assert.ok(light[1] !== '#ffff00' && light.every((x) => c.ratio(x, paper) >= c.LEAST), 'light: ' + light.join(' '));
      theme.set('dark');
      const dark = [1, 2, 3, 4].map(shown); const night = c.theme().surface;
      assert.equal(dark[1], '#ffff00', 'yellow stands out from black');
      assert.ok(dark[0] !== '#0000ff' && dark[2] !== light[2] && dark.every((x) => c.ratio(x, night) >= c.LEAST), 'dark: ' + dark.join(' '));
      const kept = String(await D.require('data/model').drawing(id));
      const strokes = (text) => ['#0000ff', '#ffff00'].filter((x) => text.includes(`stroke="${x}"`));
      assert.deepEqual([strokes(kept), kept.includes('<style>svg{')], [['#0000ff', '#ffff00'], false], 'the drawing as it was read');
      assert.deepEqual(strokes(svg.outerHTML), ['#0000ff', '#ffff00'], 'the attributes shown are the file\'s');
      const small = c.onSurface(kept);
      assert.ok(small.includes(`svg{color:${c.theme().ink}}`) && !new DOMParser().parseFromString(small, 'image/svg+xml').querySelector('parsererror'), 'the small picture follows the theme');
      const card = D.require('ui/kinds/dataset-picture').create(meta); root.appendChild(card);
      const inDark = await until(() => { const i = card.querySelector('img'); return i && i.src; }, 'the small picture');
      theme.set('light');
      await until(() => { const i = card.querySelector('img'); return i && i.src !== inDark; }, 'the small picture drawn anew when the theme turns');
    } finally { theme.set(was); root.remove(); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
