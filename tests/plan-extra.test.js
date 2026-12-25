// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the sheets that may follow a detailed plan's map (P-437, viz/plan-extra): the overview map, the base map alone and the
 * illustration of the highest heights; what cannot be made is told of; and nothing is fetched before the person has chosen the overview
 * map and given the consent for background maps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['kontrollera', 'export'], () => D.require('viz/plan-extra'));
  const geo = D.require('data/geo');
  const ring = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d], [a, b]].map((p) => geo.swerefToWgs84(400000 + p[0], 6600000 + p[1]));
  const poly = (a, b, c, d) => JSON.stringify({ type: 'Polygon', coordinates: [ring(a, b, c, d)] });
  /** A plan of 120 × 80 m: housing and a street. */
  const ROWS = [
    { objektid: 'p', objekttyp: 'planomrade', geometri: poly(0, 0, 120, 80) },
    { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'kvartersmark', geometri: poly(0, 0, 90, 80) },
    { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'allmän plats', geometri: poly(90, 0, 120, 80) },
  ];
  const input = { rows: ROWS, info: { kommun: 'Provkommun', diarienummer: 'PLAN 2026/1' }, crs: 3006, title: 'Kv Provet', entryOf: () => null };
  const GROUND = [{ name: 'Byggnader', source: 'Provkällan', date: '2026-12-02', layers: [{ label: 'Byggnad', kind: 'building', mark: 'polygon', features: [{ g: { type: 'Polygon', coordinates: [ring(20, 20, 35, 30)] }, label: '' }] }] }];

  test('plan extra P-437: the base map stands alone in the plan map\'s scale with the plan\'s boundary, and without datasets it is left out and told of', async (assert) => {
    const extra = await load(); const sheets = D.require('viz/plan-sheet');
    const main = sheets.build(input);
    const got = await extra.make(input, main, { kinds: ['base'], ground: GROUND, status: 'Samrådshandling', date: '2026-01-02' });
    assert.deepEqual([got.kinds, got.skipped], [['base'], []]);
    const svg = got.pages[0]; const said = svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');  // a line may be broken anywhere
    assert.ok(svg.includes('width="420mm"') && svg.includes(`Skala 1:${String(main.scale).replace(/000$/, ' 000')} (A3)`), 'the plan map\'s paper and scale');
    assert.ok(said.includes('Byggnader (Provkällan, 2026-12-02)') && said.includes('SAMRÅDSHANDLING') && said.includes('2026-01-02') && said.includes('PLAN 2026/1'), 'its sources and the title block');
    assert.ok(/stroke="#000000"[^>]*stroke-width="0.35"|stroke-width="0.35"[^>]*stroke="#000000"/.test(svg) && !svg.includes('stroke="#8c8c8c"'), 'in black');
    assert.ok(!svg.includes('GATA') && !svg.includes(t('plan.provisions.lead').split('.')[0]), 'no provisions');
    const pdf = new TextDecoder('latin1').decode(new Uint8Array(await (await sheets.toPdf(Object.assign({}, main, { pages: main.pages.concat(got.pages) }), { title: 'Prov' })).arrayBuffer()));
    assert.ok(pdf.includes('<pdfuaid:part>1<') && (pdf.match(/\/S \/Figure\n/g) || []).length === 2 && (pdf.match(/\/S \/H1\n/g) || []).length === 2, 'each sheet has its title and its map as a figure with a text');
    const none = await extra.make(input, main, { kinds: ['base'], ground: [] });
    assert.deepEqual([none.pages.length, none.skipped], [0, [{ kind: 'base', why: 'noground' }]]);
  });

  test('plan extra P-437: the overview map\'s scale leaves the plan small in its surroundings, and without a map there is no sheet', async (assert) => {
    const extra = await load(); const main = D.require('viz/plan-sheet').build(input); const frame = main.view.frame;
    assert.equal(extra.scaleOf([0, 0, 120, 80], frame), 10000);
    assert.equal(extra.scaleOf([0, 0, 700, 300], frame), 20000);
    assert.equal(extra.scaleOf([0, 0, 90000, 300], frame), 100000, 'the smallest scale for a plan without end');
    let asked = null;
    const got = await extra.make(input, main, { kinds: ['overview'], mapFor: async (view) => { asked = view; return null; } });
    assert.deepEqual([got.pages, got.skipped], [[], [{ kind: 'overview', why: 'nomap' }]]);
    assert.ok(asked.scale === 10000 && asked.grid === 3006 && Math.abs(asked.cx - 400060) < 0.1 && Math.abs(asked.cy - 6600040) < 0.1, JSON.stringify(asked));
  });

  test('plan extra P-437: the volumes stand as high as the provisions allow on the uses\' colours, a hole stays open', async (assert) => {
    const extra = await load(); const sheets = D.require('viz/plan-sheet'); const mesh = D.require('data/mesh-model'); const axo = D.require('viz/model-axo');
    const g = sheets.geometryOf(input);
    const square = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d], [a, b]].map((p) => [400000 + p[0], 6600000 + p[1]]);
    const volumes = [{ polys: [[square(10, 10, 60, 60), square(20, 20, 50, 50)]], height: 12 }];
    const made = extra.meshesOf(g.areas, volumes, 3006, [400060, 6600040], mesh.triangulate, (r) => (r.beteckning === 'B' ? [200, 100, 50] : [90, 90, 90]));
    assert.equal(made.ids.length, 3, 'two uses and a volume');
    const v = made.meshes.batches[2]; const zs = Array.from(v.positions).filter((_x, i) => i % 3 === 2);
    assert.deepEqual([Math.min(...zs), Math.max(...zs), Math.min(...v.positions)], [0, 12, -50], 'from the ground to its height, about the plan\'s middle');
    let top = 0; const at = (i) => [v.positions[i * 3], v.positions[i * 3 + 1], v.positions[i * 3 + 2]];
    for (let i = 0; i < v.index.length; i += 3) { const [a, b, c] = [at(v.index[i]), at(v.index[i + 1]), at(v.index[i + 2])]; if ([a, b, c].every((p) => p[2] === 12)) top += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; }
    assert.ok(Math.abs(top - (2500 - 900)) < 0.01, 'its roof without the hole: ' + top);
    const shot = await axo.raster(made.meshes, made.ids, (x, y, z) => [x, y, z], axo.axesOf('sw', 0), 120, 90, made.colours);
    let warm = 0; let grey = 0; for (let i = 0; i < shot.data.length; i += 4) { if (shot.data[i] > shot.data[i + 2] + 40) warm++; else if (shot.data[i] === shot.data[i + 2]) grey++; }
    assert.ok(warm > 300 && grey > 300, `the use in its colour, the volume and the paper without: ${warm} and ${grey}`);
    const main = sheets.build(input);
    const none = await extra.make(input, main, { kinds: ['illustration'], volumes: async () => ({ volumes: [], absolute: 2 }) });
    assert.deepEqual(none.skipped, [{ kind: 'illustration', why: 'noheights' }]);
  });

  test('plan extra P-437: Exportera fetches the overview map only when it is chosen, after the consent for background maps, and adds the sheets to the file', async (assert) => {
    await load();
    const datasets = D.require('data/datasets'); const consent = D.require('platform/consent'); const kinds = D.require('io/export-kinds');
    const columns = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'anvandningsform', 'geometri', 'hojd_over_mark'].map((name) => ({ name, type: 'text' }));
    const height = 'Högsta nockhöjd är 9 meter.';
    const plan = await datasets.create({ name: 'Provplan med fler blad', kind: 'plan', columns, rows: ROWS.map((r) => columns.map((c) => r[c.name] || null)).concat([['e', 'egenskap', 'h1', height, 'kvartersmark', poly(10, 10, 60, 60), null]]) });
    const key = 'dataspatium.consent'; const before = localStorage.getItem(key); localStorage.removeItem(key); const prior = await D.require('tests/harness').consentKept('basemaps'); await consent.set('basemaps', null);
    const asked = []; const told = []; let answer = { allow: false }; let form = null;
    consent.setAsker(async (purpose, info) => { asked.push([purpose, info.host]); return answer; });
    const stubs = { tileFactory: (url) => { told.push(url); return {}; }, groundLayers: async (ol) => {
      const all = new ol.Feature({ geometry: ol.geom.Polygon.fromExtent([-2e7, -2e7, 2e7, 2e7]) }); all.setStyle(new ol.style.Style({ fill: new ol.style.Fill({ color: '#000000' }) }));
      return [new ol.layer.Vector({ className: 'dm-ol-other', source: new ol.source.Vector({ features: [all] }) })];
    } };
    try {
      // The plan has no column 'ordning', which a person may take away: every reader takes the rows in the order they stand (P-429).
      const plans = D.require('data/plan');
      assert.deepEqual([plans.orderOf(['objektid']), plans.orderOf(['ordning'])], ['rowid', 'ordning, rowid']);
      const plain = await kinds.planSheet(plan.id, {});
      assert.ok(plain.pages.length === 1 && !asked.length && !told.length, 'the plan map alone asks nothing');
      const refused = await kinds.planSheet(plan.id, { extra: ['overview', 'base'], stubs });
      assert.deepEqual([refused.pages.length, refused.skipped.map((x) => x.why), asked.length, told.length], [1, ['nomap', 'noground'], 1, 0], 'refused: nothing fetched, both told of');
      answer = { allow: true };
      const got = await kinds.planSheet(plan.id, { extra: ['overview', 'illustration'], stubs });
      assert.deepEqual([got.pages.length, got.skipped], [3, []], JSON.stringify(got.skipped));
      const [, overview, picture] = got.pages;
      assert.ok(told.length === 1 && /openstreetmap/.test(told[0]) && overview.includes('href="data:image/png;base64,') && /OpenStreetMap/.test(overview) && overview.includes(t('plan.extra.here')), 'the street map once, embedded and named ' + JSON.stringify(told));
      assert.ok(picture.includes('href="data:image/png;base64,') && picture.includes(t('plan.extra.illustration')) && !/Skala 1:/.test(picture), 'the illustration, without a scale');
      const svg = await (await kinds.make(plan.id, 'plan-sheet-svg', { extra: ['illustration'] })).text();
      assert.equal((svg.match(/PLANKARTA 1\(1\)/g) || []).length, 1, 'the plan map numbered by itself'); assert.ok(svg.includes(t('plan.extra.illustration')), 'in the file');
      const choice = {}; form = D.require('ui/viz/plan-sheet-form').create(plan.id, choice); document.body.appendChild(form.el);
      const until = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)); return ok(); };
      const sw = /** @type {any} */ (form.el.querySelector('[data-sheet-extra="illustration"]')); sw.checked = true; sw.dispatchEvent(new Event('change'));
      assert.deepEqual(choice.extra, ['illustration']);
      assert.ok(await until(() => form.el.querySelectorAll('[data-sheet-previews] img').length === 1), 'previewed under the plan map');
      const base = /** @type {any} */ (form.el.querySelector('[data-sheet-extra="base"]')); base.checked = true; base.dispatchEvent(new Event('change'));
      assert.ok(await until(() => form.el.querySelector('[data-sheet-about]').textContent.includes(t('plan.extra.skipped.noground'))), 'what is left out is told');
    } finally {
      if (form) { form.dispose(); form.el.remove(); }
      consent.setAsker(null); await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null); if (before !== null) localStorage.setItem(key, before);
      await datasets.remove(plan.id).catch(() => {});
    }
  }, 120000);
})();
