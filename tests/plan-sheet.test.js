// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the plan sheet (B-123, B-123.1): the drawing context that writes SVG (viz/svg-context), the plan map's typeface
 * (viz/plan-font), the list of provisions as data (data/plan-legend) and the sheet to scale with its frame, list and title block,
 * as SVG and as PDF (viz/plan-sheet). Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.theme', 'maps.overlays');
  const { test } = D.require('tests/harness');
  const svgContext = D.require('viz/svg-context');
  const geo = D.require('data/geo');
  const t = D.require('ui/i18n').t;

  /** A plan in SWEREF 99 TM metres from (x0, y0): a plan area, B and GATA, prickmark with e₁ and a height, as rows in WGS 84. */
  function fixture(x0 = 400000, y0 = 6600000, name = 'Kv Provet') {
    const ring = (a, b, c, d) => [[[a, b], [c, b], [c, d], [a, d], [a, b]].map((p) => geo.swerefToWgs84(x0 + p[0], y0 + p[1]))];
    const poly = (a, b, c, d) => JSON.stringify({ type: 'Polygon', coordinates: ring(a, b, c, d) });
    const rows = [
      { objektid: 'p', objekttyp: 'planomrade', geometri: poly(0, 0, 120, 80) },
      { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'kvartersmark', geometri: poly(0, 0, 90, 80) },
      { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'allmän plats', huvudmannaskap: 'kommunalt', geometri: poly(90, 0, 120, 80) },
      { objektid: 'e', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m² per fastighet.', kategori: 'Utnyttjandegrad', anvandningsform: 'kvartersmark', geometri: poly(10, 10, 80, 70) },
      { objektid: 'x', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad.', kategori: 'Begränsning av markens utnyttjande', anvandningsform: 'kvartersmark', geometri: poly(0, 70, 90, 80) },
    ];
    return { rows, info: { status: 'Granskningshandling', kommun: 'Provkommun', diarienummer: 'PLAN 2026/1', crs: 'EPSG:3006', hojdsystem: 'EPSG:5613' }, crs: 3006, title: name };
  }
  const prick = () => ({ symbol: 'prickmark' });
  const entryOf = (r) => (r.objektid === 'x' ? prick() : null);

  test('svg context: paths, whole circles, dashes and line widths through the transform, escaped text on its alphabetic baseline', async (assert) => {
    const ctx = svgContext.create({ idPrefix: 't' });
    ctx.scale(2, 2); ctx.beginPath(); ctx.moveTo(1, 1); ctx.lineTo(3, 1); ctx.lineWidth = 0.5; ctx.setLineDash([2, 1]); ctx.strokeStyle = '#000000'; ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(5, 5, 1, 0, Math.PI * 2); ctx.fillStyle = '#ff0000'; ctx.fill();
    ctx.font = '10px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#000000'; ctx.fillText('<A&B>', 10, 10);
    const svg = ctx.toSvg();
    assert.ok(svg.includes('d="M2 2L6 2"') && svg.includes('stroke-width="1"') && svg.includes('stroke-dasharray="4 2"'), 'the line, its width and dashes scaled: ' + svg.slice(0, 160));
    assert.ok(/A2 2 0 0 1 8 10A2 2 0 0 1 12 10/.test(svg), 'a whole circle as two arcs, its radius scaled');
    assert.ok(svg.includes('&lt;A&amp;B&gt;') && !svg.includes('<A&B>'), 'the text escaped');
    assert.ok(svg.includes('x="20" y="20"') && svg.includes('font-size="20"') && svg.includes('text-anchor="middle"'), 'placed, sized and anchored through the transform');
    const mid = svgContext.create(); mid.font = '10px Arial'; mid.textBaseline = 'middle'; mid.fillText('M', 0, 10);
    const y = Number(/y="([\d.]+)"/.exec(mid.toSvg())[1]);
    assert.ok(y > 11 && y < 14, 'a middle baseline written lower, on the alphabetic baseline: ' + y);
  });

  test('svg context: an index below the line as smaller lowered digits, its spaces kept as offsets; patterns as vector tiles', async (assert) => {
    const ctx = svgContext.create({ idPrefix: 's' });
    ctx.font = '10px Arial'; ctx.textAlign = 'left'; ctx.fillText('h₁ e₂', 0, 10);
    const texts = Array.from(ctx.toSvg().matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)).map((m) => ({ x: Number(m[1]), y: Number(m[2]), size: Number(m[3]), text: m[4] }));
    assert.deepEqual(texts.map((x) => x.text), ['h', '1', 'e', '2'], 'four runs, the spaces out of them');
    assert.ok(texts[1].size === 7 && texts[1].y > texts[0].y && texts[0].size === 10, 'the index smaller and lower');
    assert.ok(texts[2].x > texts[1].x + 2, 'the space before e kept as an offset: ' + texts.map((x) => x.x).join(','));
    const pat = ctx.vectorPattern(3, (c) => { c.beginPath(); c.arc(1.5, 1.5, 0.3, 0, Math.PI * 2); c.fillStyle = '#000000'; c.fill(); });
    ctx.beginPath(); ctx.rect(0, 0, 10, 10); ctx.fillStyle = pat; ctx.fill();
    const svg = ctx.toSvg();
    assert.ok(svg.startsWith('<defs><pattern id="s-pat-1" patternUnits="userSpaceOnUse" width="3" height="3">') && svg.includes('fill="url(#s-pat-1)"'), 'the pattern in defs and used as a fill');
    assert.ok(ctx.uid('clip') !== ctx.uid('clip'), 'ids of its own');
  });

  test('plan sheet: the list of provisions is one model for the inspector and the sheet (data/plan-legend)', async (assert) => {
    const f = fixture();
    const model = D.require('data/plan-legend').sections({ rows: f.rows, entryOf });
    assert.deepEqual(model.parts.map((p) => p.id), ['lines', 'use.allman', 'use.kvarter', 'prop.kvarter'], 'the parts in BFS 2020:6\'s order');
    const prop = model.parts[3].groups;
    assert.deepEqual(prop.map((g) => g.category), ['Begränsning av markens utnyttjande', 'Utnyttjandegrad'], 'the categories in alphabetical order (F510 a)');
    assert.deepEqual(prop[1].items[0].swatch, { kind: 'block', block: { rows: ['e₁'] } }, 'e₁ as on the map');
    assert.deepEqual(prop[0].items[0].swatch, { kind: 'pattern', pattern: 'prick' }, 'prickmark as its pattern');
    assert.equal(model.parts[1].items[0].note, 'kommunalt', 'the street\'s huvudmannaskap');
    const el = D.require('ui/bearbeta/plan-provisions').create({ rows: f.rows, entryOf });
    assert.deepEqual(Array.from(el.querySelectorAll('[data-plan-provisions-part]')).map((x) => x.getAttribute('data-plan-provisions-part')).filter((id) => !id.includes(':')), model.parts.map((p) => p.id), 'the inspector shows the same parts');
  });

  test('plan sheet: another country\'s plan has that country\'s words over its provisions, on the sheet and in the inspector, and no Swedish ones (P-2601)', async (assert) => {
    const legend = D.require('data/plan-legend'); const swedish = /allmän plats|kvartersmark|vattenområde|gränsbeteckning|egenskapsbest|administrativa|övriga|användning/i; const f = fixture();
    const row = (/** @type {string} */ objekttyp, /** @type {string} */ formulering, /** @type {string} */ kategori, more = {}) => Object.assign({ objektid: formulering, objekttyp, beteckning: '', formulering, kategori, anvandningsform: '', geometri: null }, more);
    const land = (/** @type {string} */ code, /** @type {any[]} */ rows) => {
      const info = { land: code }; const model = legend.sections({ rows, info, lineTypes: ['plan', 'use', 'prop'] }); const el = D.require('ui/bearbeta/plan-provisions').create({ rows, info, lineTypes: ['plan', 'use', 'prop'] });
      const heads = Array.from(el.querySelectorAll('dm-collapsible[level="1"]')).map((/** @type {any} */ x) => x.getAttribute('heading')); assert.ok(heads.length === model.parts.length && !heads.some((x) => swedish.test(x)), `${code}: ${heads.join(' | ')}`); assert.ok(!el.querySelector('[data-plan-provisions-lead]'), 'the Swedish plan map\'s sentence is not there'); return { heads, model };
    };
    const no = land('NO', [row('anvandning', 'Boligbebyggelse', 'Bebyggelse og anlegg', { beteckning: 'BBB1' }), row('anvandning', 'Veg', 'Samferdselsanlegg og teknisk infrastruktur', { beteckning: 'o_SV1' }), row('egenskap', 'Regulert høyde 12 m', 'RpBestemmelseOmråde'), row('administrativ', 'Frisikt', 'RpSikringSone'), row('annan', 'Påskrift', '')]);
    assert.deepEqual(no.heads, ['Grenser', 'Arealformål: Bebyggelse og anlegg', 'Arealformål: Samferdselsanlegg og teknisk infrastruktur', 'Bestemmelser', 'Hensynssoner og andre bestemmelser', 'Annet']); assert.deepEqual(no.model.parts[0].items.map((/** @type {any} */ x) => x.text), ['Plangrense', 'Formålsgrense', 'Grense for bestemmelseområde']);
    assert.deepEqual(land('DK', [row('anvandning', 'Boligområde', '1110', { anvandningsform: 'Byzone' }), row('egenskap', 'Vejledende byggefelt', 'Byggefelt')]).heads, ['Afgrænsning', 'Områdets anvendelse: Byzone', 'Byggefelter']);
    assert.deepEqual(land('FI', [row('anvandning', 'Asuinkerrostalo', 'Kortteli'), row('egenskap', 'Kerrosluku', ''), row('administrativ', 'Yleinen', '')]).heads, ['Rajat', 'Käyttötarkoitus', 'Kaavamääräykset', 'Yleismääräykset']);
    assert.deepEqual(land('IS', [row('anvandning', 'A', 'Byggingarreitur'), row('egenskap', 'Lóð', ''), row('administrativ', 'Kvöð', 'Kvöð')]).heads, ['Mörk', 'Landnotkun: Byggingarreitur', 'Lóðir', 'Kvaðir']);
    // The boundaries' names, from each country's law or authority (P-2672).
    const lines = (/** @type {string} */ code) => legend.sections({ rows: [], info: { land: code }, lineTypes: ['plan', 'use', 'prop'] }).parts[0].items.map((/** @type {any} */ x) => x.text);
    assert.deepEqual([lines('DK'), lines('FI'), lines('IS')], [['Lokalplanens afgrænsning', 'Delområdets afgrænsning', 'Byggefelt'], ['Kaava-alueen raja', 'Korttelin, korttelinosan ja alueen raja', 'Osa-alueen raja'], ['Mörk skipulagssvæðis', 'Jaðar landnotkunarreits', 'Lóðamörk']]);
    // On the sheet, and a Swedish plan as before.
    await D.require('viz/plan-symbols').ready(); const sheetOf = (/** @type {any} */ info) => { const s = D.require('viz/plan-sheet').build(Object.assign({ entryOf, date: '2026-12-25' }, f, { info: Object.assign({}, f.info, info) })); return s.pages.join(''); };
    const norwegian = sheetOf({ land: 'NO' }); assert.ok(norwegian.includes('AREALFORMÅL') && norwegian.includes('REGULERINGSBESTEMMELSER') && !norwegian.includes('PLANBESTÄMMELSER'), 'the sheet too'); assert.ok(sheetOf({ land: 'SE' }).includes('PLANBESTÄMMELSER'), 'and the Swedish one its own');
  });

  test('plan sheet: the genomförandetid as a plan map says it, in years from laga kraft, and a text value that repeats the wording is not written twice', async (assert) => {
    const legend = D.require('data/plan-legend'); const t = D.require('ui/i18n').t;
    // NS Detaljplan keeps months: 60 is five years (PBL allows 5–15), from the day the plan gained legal force.
    const tm = legend.timeOf({ genomforandetid: '60', datumLagakraft: '2016-02-18' }, '2026-12-05');
    assert.deepEqual([tm.months, tm.years, tm.start, tm.end, tm.over], [60, 5, '2016-02-18', '2021-02-18', true], 'five years, ended');
    assert.equal(tm.text, t('plan.time.lagakraft', { length: t('plan.time.years', { n: 5 }) }), 'the catalogue\'s sentence');
    const own = legend.timeOf({ genomforandetid: 18, genomforandetidStartar: '2026-07-01', datumLagakraft: '2026-03-01' }, '2026-12-05');
    assert.deepEqual([own.years, own.start, own.end, own.over], [null, '2026-07-01', '2028-01-01', false], 'its own start, in months when not whole years');
    assert.ok(own.text.includes('2026-07-01') && own.text.includes(t('plan.time.months', { n: 18 })), own.text);
    assert.equal(legend.timeOf({ genomforandetid: '' }), null, 'none without a length');
    const model = legend.sections({ rows: [], lineTypes: [], info: { genomforandetid: '60', datumLagakraft: '2016-02-18' } });
    assert.equal(model.parts.find((p) => p.id === 'time').text, tm.text, 'the list says the sentence, not a bare 60');
    // A text value that repeats the wording (as VALLÅS 1:5 keeps it) is not added after it; one that adds something is.
    assert.ok(legend.inWording('Körbar utfart', 'Körbar utfart får inte finnas') && legend.inWording('Inom detta område', 'Strandskyddet är upphävt. Inom detta område.'), 'repeats');
    assert.ok(!legend.inWording('allmän gångväg', 'Markreservat för allmännyttig'), 'adds');
    const rows = [{ objektid: 'n3', objekttyp: 'egenskap', beteckning: 'n3', formulering: 'Skogen ska bibehållas', varde: 'Skogen ska bibehållas', kategori: 'Markens anordnande och vegetation', anvandningsform: 'Kvartersmark', geometri: '' }];
    const item = legend.sections({ rows, lineTypes: [] }).parts.find((p) => p.id === 'prop.kvarter').groups[0].items[0];
    assert.equal(item.value, '', 'Skogen ska bibehållas once');
  });

  test('plan sheet: the plan to scale on A3 with the uses\' colours, prickmark, boundaries, frame, list and title block, black on white in the dark theme', async (assert) => {
    const ui = D.require('ui/theme'); const kept = ui.get(); ui.set('dark');
    try {
      await D.require('viz/plan-symbols').ready();
      const f = fixture(400000, 6600000, 'Kv <Provet> & co');
      const sheet = D.require('viz/plan-sheet').build(Object.assign({ entryOf, date: '2026-12-05' }, f));
      assert.equal(sheet.paper, 'A3'); assert.equal(sheet.scale, 1000, 'the largest scale at which the plan (120 × 80 m) and 30 % around it fit');
      assert.equal(sheet.pages.length, 1);
      const svg = sheet.pages[0];
      assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 420 297"'), 'A3 in millimetres');
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      assert.ok(!doc.querySelector('parsererror'), 'well-formed');
      assert.ok(svg.includes('Detaljplan för Kv &lt;Provet&gt; &amp; co'), 'the name escaped in the title block');
      assert.ok(svg.includes('Skala 1:1 000 (A3)') && svg.includes('GRANSKNINGSHANDLING') && svg.includes('PLAN 2026/1') && svg.includes('2026-12-05'), 'scale, status, diarienummer and date');
      const inForce = D.require('viz/plan-sheet').build(Object.assign({}, f, { entryOf, info: Object.assign({}, f.info, { status: 'laga kraft', datumLagakraft: '2025-07-11' }) })).pages[0];
      assert.ok(!inForce.includes('LAGA KRAFT') && inForce.includes('2025-07-11'), 'a plan in force has no status heading, only its date in the table');
      assert.ok(svg.includes(t('plan.provisions').toLocaleUpperCase('sv')) && svg.includes('ANVÄNDNING AV MARK OCH VATTEN') && svg.includes('>Kvartersmark<') && svg.includes('Bostäder'), 'the list beside the map');
      assert.ok(svg.includes('SWEREF 99 TM') && svg.includes('RH 2000'), 'the systems in the declaration');
      assert.ok(svg.includes('400 000') || svg.includes('6 600 000'), 'grid values along the frame');
      assert.ok(/<pattern id="ps1-pat-\d+"/.test(svg) && /fill="url\(#ps1-pat-\d+\)"/.test(svg), 'prickmark as a vector pattern');
      const plan = D.require('data/plan');
      const fills = Array.from(doc.querySelectorAll('path')).map((p) => (p.getAttribute('fill') || '').toLowerCase());
      assert.ok(fills.includes(plan.fillOf(f.rows[1]).toLowerCase()) && fills.includes(plan.fillOf(f.rows[2]).toLowerCase()), 'the uses in their own colours, not the dark theme\'s');
      assert.ok(!svg.includes('stroke="#ffffff" stroke-width') || svg.includes('stroke="#000000"'), 'black ink');
      assert.ok(!/(NaN|undefined|null)/.test(svg), 'no NaN, undefined or null');
      assert.ok(svg.includes('stroke-dasharray'), 'the boundaries dashed');
      // A plan that fits A3 only at 1:2000 goes on A2 at 1:1000, as the municipalities draw it; a larger one on A1.
      const ps = D.require('viz/plan-sheet');
      const wide = (w, hgt) => ps.build(Object.assign({}, f, { entryOf, rows: [{ objektid: 'p', objekttyp: 'planomrade', beteckning: 'P', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [w, 0], [w, hgt], [0, hgt], [0, 0]].map(([x, y]) => geo.swerefToWgs84(400000 + x, 6600000 + y))] }) }] }));
      const mid = wide(260, 180); const big = wide(380, 250);
      assert.deepEqual([mid.paper, mid.scale, big.paper, big.scale], ['A2', 1000, 'A1', 1000], 'the smallest sheet at 1:1000');
      // A1 holds the same plan at the same scale, with the A3 scale beside it.
      const a1 = D.require('viz/plan-sheet').build(Object.assign({ entryOf, paper: 'A1', scale: 1000 }, f));
      assert.ok(a1.pages[0].includes('Skala 1:1 000 (A1), 1:2 000 (A3)'), 'the scale per format');
    } finally { ui.set(kept); }
  });

  test('plan sheet: the designations\' size by sheet and scale, smaller or larger; standing, without crosses, and the plan map\'s view (F518 a, F519 a)', async (assert) => {
    await D.require('viz/plan-symbols').ready();
    const ps = D.require('viz/plan-sheet');
    // The sheet's size at 1:1000 and larger; at a smaller scale as the areas shrink, down to the nearest step and never below 1.
    assert.deepEqual([ps.textSize('A1', 1000), ps.textSize('A1', 500), ps.textSize('A1', 1500), ps.textSize('A1', 4000), ps.textSize('A3', 2000), ps.textSize('A2', 1000)], [2, 2, 1.25, 1, 1, 1.5]);
    assert.deepEqual([ps.textSize('A1', 1000, 'smaller'), ps.textSize('A1', 1000, 'larger'), ps.textSize('A3', 4000, 'smaller'), ps.textSize('A3', 1000, 'larger')], [1.75, 2.5, 0.8, 1.5], 'a step smaller or larger');
    const f = fixture(400000, 6600000);
    const kept = D.require('viz/plan-symbols').getTextScale();
    const a1 = ps.build(Object.assign({ entryOf, paper: 'A1', scale: 4000 }, f));
    assert.equal(a1.text, 1, 'A1 at 1:4000 writes the designations at their own size');
    assert.equal(D.require('viz/plan-symbols').getTextScale(), kept, 'the map\'s own size is left as it was');
    const plain = ps.build(Object.assign({ entryOf }, f));
    const standing = ps.build(Object.assign({ entryOf, paper: 'A3', orientation: 'portrait', grid: false }, f));
    assert.deepEqual([standing.width, standing.height, standing.orientation], [297, 420, 'portrait'], 'A3 standing');
    assert.ok(standing.pages[0].includes('width="297mm" height="420mm"'));
    assert.ok((plain.pages[0].includes('400 000') || plain.pages[0].includes('6 600 000')) && !standing.pages[0].includes('400 000') && !standing.pages[0].includes('6 600 000'), 'no grid values without crosses');
    // The view: a box of 40 × 30 m in the plan's south-west corner, shown as it is, at a larger scale.
    const sw = geo.swerefToWgs84(400000, 6600000); const ne = geo.swerefToWgs84(400040, 6600030);
    const part = ps.build(Object.assign({ entryOf, viewBox: [sw[0], sw[1], ne[0], ne[1]] }, f));
    assert.ok(part.scale < plain.scale && Math.abs(part.view.cx - 400020) < 1 && Math.abs(part.view.cy - 6600015) < 1, 'the view at 1:' + part.scale);
    const odd = ps.build(Object.assign({ entryOf, viewBox: [1, 2, 'x', 4] }, f));
    assert.equal(odd.scale, plain.scale, 'a box that is not four numbers shows the whole plan');
    // The export reads the plan map's view of this session; without one it shows the whole plan.
    const datasets = D.require('data/datasets'); const memory = D.require('ui/viz/basemap-memory');
    const columns = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'farg', 'geometri'].map((name) => ({ name, type: 'text' }));
    const area = JSON.stringify({ type: 'Polygon', coordinates: [[[15, 60], [15.004, 60], [15.004, 60.002], [15, 60.002], [15, 60]]] });
    const plan = await datasets.create({ name: 'Provplan för utsnittet', kind: 'plan', columns, rows: [['o1', 'anvandning', 'B', 'Bostäder', 'brun', area]] });
    try {
      const kinds = D.require('io/export-kinds');
      const whole = await kinds.planSheet(plan.id, { view: 'map' });
      memory.rememberView(plan.id, [15, 60, 15.001, 60.0005]);
      assert.deepEqual(memory.recallView(plan.id), [15, 60, 15.001, 60.0005]);
      const view = await kinds.planSheet(plan.id, { view: 'map' });
      assert.ok(view.scale < whole.scale, `the view at 1:${view.scale}, the plan at 1:${whole.scale}`);
      const none = await kinds.planSheet(plan.id, { basemap: 'shown', ground: 'none' });
      assert.ok(!none.pages[0].includes(t('plan.sheet.backdrop')), 'no background map remembered: nothing drawn or named');
    } finally { await datasets.remove(plan.id).catch(() => {}); }
  });

  test('plan sheet: a list too long for the column goes on to sheet 2(2) with the title block again', async (assert) => {
    const f = fixture();
    const extra = [];
    for (let i = 0; i < 70; i++) extra.push({ objektid: 'q' + i, objekttyp: 'egenskap', beteckning: 'f' + i, formulering: `Bestämmelse nummer ${i} med en formulering som är så lång att den bryts på två rader i spalten.`, kategori: 'Utformning', anvandningsform: 'kvartersmark', geometri: f.rows[3].geometri });
    const sheet = D.require('viz/plan-sheet').build(Object.assign({ entryOf, paper: 'A3' }, f, { rows: f.rows.concat(extra) }));
    const grown = D.require('viz/plan-sheet').build(Object.assign({ entryOf }, f, { rows: f.rows.concat(extra) }));
    assert.ok(grown.paper !== 'A3', 'a sheet chosen by the plan grows before the list goes on: ' + grown.paper);
    assert.equal(sheet.pages.length, 2, 'two sheets');
    assert.ok(sheet.pages[0].includes(t('plan.sheet.continued')) && sheet.pages[0].includes('PLANKARTA 1(2)') && sheet.pages[1].includes('PLANKARTA 2(2)'), 'said on sheet 1, numbered');
    assert.ok(sheet.pages[1].includes('Bestämmelse nummer 69'), 'the last provision on sheet 2');
    const svg = D.require('viz/plan-sheet').toSvg(sheet);
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    assert.ok(!doc.querySelector('parsererror') && svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="604mm"'), 'one SVG file, the sheets one under the other');
    assert.equal(doc.documentElement.querySelectorAll(':scope > svg').length, 2);
  });

  test('plan sheet: a designation without its index gets one, uses in alphabetical order, categories in alphabetical order', async (assert) => {
    const pg = D.require('data/plan-geometry');
    const rows = [
      { objekttyp: 'egenskap', beteckning: 'e', formulering: 'B. Största byggnadsarea är 35 %.', kategori: 'Utnyttjandegrad' },
      { objekttyp: 'egenskap', beteckning: 'e', formulering: 'A. Största byggnadsarea är 200 m².', kategori: 'Utnyttjandegrad' },
      { objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Annan', kategori: 'Utnyttjandegrad' },
      { objekttyp: 'egenskap', beteckning: 'h', formulering: 'Högsta nockhöjd är 8 meter.', kategori: 'Höjd på byggnadsverk' },
      { objekttyp: 'anvandning', beteckning: 'H', formulering: 'Detaljhandel' },
    ];
    const codes = pg.designations(rows);
    assert.deepEqual(rows.map((r) => codes.get(r)), ['e₃', 'e₂', 'e₁', 'h₁', 'H'], 'numbered per letter by wording, an index in use skipped');
    assert.equal(pg.combinedCode([{ beteckning: 'H' }, { beteckning: 'C' }]), 'CH');
    // A use area whose uses were added in another order (D first, then B and C): BCD is filled in B's colour, the first it names.
    const square = JSON.stringify({ type: 'Polygon', coordinates: [[[13.0, 55.6], [13.001, 55.6], [13.001, 55.601], [13.0, 55.601], [13.0, 55.6]]] });
    const mixed = ['D', 'B', 'C'].map((beteckning) => ({ objekttyp: 'anvandning', beteckning, geometri: square }));
    const area = pg.featuresOf(mixed, (p) => p).areas.filter((a) => a.kind === 'use');
    assert.deepEqual([area.length, area[0].code, area[0].row.beteckning, area[0].rows.length], [1, 'BCD', 'B', 3], 'one area, filled by B');
    // A use whose designation stands for several wordings is told apart; the wording that is its own name keeps it bare.
    const uses = [['GATA', 'Lokalgata', 'Gata'], ['GATA', 'Huvudgata', 'Gata'], ['C', 'Centrum', 'Centrum'], ['C', 'Centrumändamål, minst 200 kvadratmeter BTA.', 'Centrum'], ['P', 'Parkering', 'Parkering'], ['GATA', 'Huvudgata', 'Gata']]
      .map(([beteckning, formulering, kategori]) => ({ objekttyp: 'anvandning', beteckning, formulering, kategori }));
    const useCodes = pg.designations(uses);
    assert.deepEqual(uses.map((r) => useCodes.get(r)), ['GATA₂', 'GATA₁', 'C', 'C₁', 'P', 'GATA₁'], 'GATA₁ Huvudgata, GATA₂ Lokalgata, C beside C₁');
    const model = D.require('data/plan-legend').sections({ rows, lineTypes: [] });
    const prop = model.parts.find((p) => p.id.startsWith('prop.'));
    assert.deepEqual(prop.groups.map((g) => g.category), ['Höjd på byggnadsverk', 'Utnyttjandegrad']);
    assert.ok(prop.groups[1].items.every((it) => /^e[₁₂₃]$/.test(it.swatch.block.rows[0])) && prop.groups[0].items[0].swatch.block.rows[0] === 'h₁', 'the list writes the same designations');
  });

  test('plan sheet: the base map in grey under the plan, its designations, sources and symbols in the declaration', async (assert) => {
    const f = fixture();
    const sq = (a, b, c, d) => ({ type: 'Polygon', coordinates: [[[a, b], [c, b], [c, d], [a, d], [a, b]].map((p) => geo.swerefToWgs84(400000 + p[0], 6600000 + p[1]))] });
    const ground = [
      { name: 'Fastigheter', source: 'Lantmäteriet', date: '2026-12-01', layers: [{ label: 'Fastighetsgräns', kind: 'property', mark: 'polygon', features: [{ g: sq(0, 0, 60, 80), label: 'Provet 1:1' }, { g: sq(5000, 5000, 5060, 5080), label: 'Långt bort 9:9' }] }] },
      { name: 'Byggnader', source: '', date: '2026-12-02', layers: [{ label: 'Byggnad', kind: 'building', mark: 'polygon', features: [{ g: sq(20, 20, 35, 30), label: '' }] }, { label: 'Väg', kind: 'other', mark: 'line', features: [{ g: { type: 'LineString', coordinates: [geo.swerefToWgs84(400100, 6599990), geo.swerefToWgs84(400100, 6600090)] }, label: 'inte' }] }] },
    ];
    const ps = D.require('viz/plan-sheet');
    const svg = ps.build(Object.assign({ entryOf, ground }, f)).pages[0];
    assert.ok(svg.includes('stroke="#4d4d4d"') && svg.includes('stroke="#8c8c8c"'), 'buildings and property in dark grey, the rest fainter');
    assert.ok(svg.includes('>Provet 1:1<') && !svg.includes('Långt bort') && !svg.includes('>inte<'), 'the property\'s designation in its area; a feature off the map and a line\'s label left out');
    assert.ok(svg.includes(t('plan.sheet.base.legend')) && svg.includes('>Fastighetsgräns<') && svg.includes('>Byggnad<') && svg.includes('>Väg<'), 'Grundkartans beteckningar with each layer');
    assert.ok(svg.includes('Fastigheter (Lantmäteriet, 2026-12-01)') && svg.includes('Byggnader (2026-12-02)') && !svg.includes(t('plan.sheet.base.none').split('.')[0]), 'the base map\'s sources and dates');
    const plain = ps.build(Object.assign({ entryOf }, f)).pages[0];
    assert.ok(plain.includes(t('plan.sheet.base.none').split('.')[0]) && !plain.includes(t('plan.sheet.base.legend')), 'without a base map it says so');
    // A layer with nothing on the sheet is in neither the legend nor the sources, nor is one whose line only passes round a corner (J160).
    const away = [ground[0], { name: 'Strandskydd', source: 'Länsstyrelsen', date: '2026-12-03', layers: [{ label: 'Strandskyddat område', kind: 'other', mark: 'polygon', features: [{ g: sq(5000, 5000, 5060, 5080), label: '' }] }] },
      { name: 'Ledningar', source: '', date: '', layers: [{ label: 'Kraftledning', kind: 'other', mark: 'line', features: [{ g: { type: 'LineString', coordinates: [geo.swerefToWgs84(390000, 6600000), geo.swerefToWgs84(400000, 6610000)] }, label: '' }] }] }];
    const local = ps.build(Object.assign({ entryOf, ground: away }, f)).pages[0];
    assert.ok(local.includes('>Fastighetsgräns<') && !/Strandskydd|Ledningar|Kraftledning/.test(local), 'only what is seen is named');
    // The datasets shown over the plan are its base map (ui/viz/map-overlays.groundOf); a building's id is no label.
    const datasets = D.require('data/datasets'); const overlays = D.require('ui/viz/map-overlays');
    const props = await datasets.create({ name: 'Provfastigheter', columns: [{ name: 'fastighetsbeteckning', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Provet 1:1', JSON.stringify(sq(0, 0, 60, 80))]] });
    const houses = await datasets.create({ name: 'Provbyggnader', columns: [{ name: 'objektidentitet', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['a1b2c3', JSON.stringify(sq(20, 20, 35, 30))]] });
    try {
      await overlays.remember('dm-test-sheet-plan', [props.id, houses.id]);
      const got = await overlays.groundOf('dm-test-sheet-plan');
      assert.deepEqual(got.map((d) => [d.name, d.layers[0].kind, d.layers[0].features[0].label]), [['Provfastigheter', 'property', 'Provet 1:1'], ['Provbyggnader', 'building', '']]);
      assert.ok(/^\d{4}-\d\d-\d\d$/.test(got[0].date) && got[0].layers[0].features[0].g.type === 'Polygon', 'a date and the geometry in WGS 84');
    } finally {
      await overlays.remember('dm-test-sheet-plan', []);
      for (const d of [props, houses]) await datasets.remove(d.id).catch(() => {});
    }
  });

  test('plan sheet: Exportera chooses the paper, scale, status and date, with a preview of the sheet (PLAN 26 f)', async (assert) => {
    const datasets = D.require('data/datasets');
    const area = JSON.stringify({ type: 'Polygon', coordinates: [[[15, 60], [15.002, 60], [15.002, 60.001], [15, 60.001], [15, 60]]] });
    const columns = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'farg', 'geometri'].map((name) => ({ name, type: 'text' }));
    const plan = await datasets.create({ name: 'Provplan för bladet', kind: 'plan', columns, rows: [['o1', 'anvandning', 'B', 'Bostäder', 'brun', area]] });
    let form = null;
    try {
      const kinds = D.require('io/export-kinds');
      const svg = await (await kinds.make(plan.id, 'plan-sheet-svg', { paper: 'A2', scale: 1500, status: 'Samrådshandling', date: '2026-01-02' })).text();
      assert.ok(svg.includes('width="594mm" height="420mm"') && /1:1[\s.,\u00a0\u202f]?500 \(A2\)/.test(svg) && !svg.includes('(A3)'), 'A2 at 1:1500, without an A3 scale');
      assert.ok(svg.includes('SAMRÅDSHANDLING') && svg.includes('2026-01-02'), 'the status and the day it was drawn up');
      const choice = {};
      form = D.require('ui/viz/plan-sheet-form').create(plan.id, choice);
      document.body.appendChild(form.el);
      const img = /** @type {HTMLImageElement} */ (form.el.querySelector('[data-sheet-preview]'));
      const about = form.el.querySelector('[data-sheet-about]');
      const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)); return ok(); };
      assert.ok(await until(() => img.src.startsWith('blob:') && about.textContent.includes('A3')), 'the preview drawn: ' + about.textContent);
      const paper = /** @type {any} */ (form.el.querySelector('[data-sheet-paper]'));
      const first = img.src;
      paper.value = 'A1'; paper.dispatchEvent(new Event('change'));
      assert.equal(choice.paper, 'A1', 'the choice is what the export reads');
      assert.ok(await until(() => img.src !== first && about.textContent.includes('A1')), 'drawn again: ' + about.textContent);
      assert.equal(form.el.querySelectorAll(':scope > .dm-form-grid dm-select').length, 3); assert.ok(form.el.querySelector('[data-sheet-date]'), 'paper, scale, status and date');
      // Fler alternativ (F518 a, F519 a): each default leaves the choice unset; a change is what the export reads.
      const more = form.el.querySelector('[data-sheet-more]');
      assert.ok(more && more.tagName === 'DETAILS' && !(/** @type {any} */ (more).open), 'under Fler alternativ, closed');
      for (const key of ['text', 'view', 'ground', 'basemap', 'orientation']) assert.ok(more.querySelector(`[data-sheet-${key}]`), key);
      assert.deepEqual(Object.keys(choice), ['paper'], 'the defaults set nothing');
      const turn = /** @type {any} */ (more.querySelector('[data-sheet-orientation]'));
      const before = img.src;
      turn.value = 'portrait'; turn.dispatchEvent(new Event('change'));
      const grid = /** @type {any} */ (more.querySelector('[data-sheet-grid]'));
      assert.ok(grid.checked, 'crosses and values on');
      grid.checked = false; grid.dispatchEvent(new Event('change'));
      assert.deepEqual([choice.orientation, choice.grid], ['portrait', false]);
      assert.ok(await until(() => img.src !== before), 'drawn again');
      const portrait = await (await kinds.make(plan.id, 'plan-sheet-svg', choice)).text();
      assert.ok(portrait.includes('width="594mm" height="841mm"'), 'A1 standing');
      return 'ok';
    } finally {
      if (form) { form.dispose(); form.el.remove(); }
      await datasets.remove(plan.id).catch(() => {});
    }
  }, 30000);

  test('plan sheet: a raster shown over the plan is its background picture, grey and pale, named as no base map (PLAN 26 e)', async (assert) => {
    const datasets = D.require('data/datasets'); const overlays = D.require('ui/viz/map-overlays'); const kinds = D.require('io/export-kinds');
    const fx = D.require('tests/fixtures/geotiff');
    const area = JSON.stringify({ type: 'Polygon', coordinates: [[[15, 60], [15.002, 60], [15.002, 60.001], [15, 60.001], [15, 60]]] });
    const columns = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'farg', 'geometri'].map((name) => ({ name, type: 'text' }));
    const plan = await datasets.create({ name: 'Provplan med bakgrund', kind: 'plan', columns, rows: [['o1', 'anvandning', 'B', 'Bostäder', 'brun', area]] });
    const photo = await fx.rasterDataset({ name: 'Provbakgrund', files: [{ name: 'svart.tif', bounds: [[60.003, 14.99], [59.998, 15.01]], color: '#000000' }], attribution: 'Provfoto', license: { name: 'CC0' } });
    const far = await fx.rasterDataset({ name: 'Långt borta', files: [{ name: 'annan.tif', bounds: [[59.33, 18.05], [59.32, 18.07]], color: '#000000' }] });
    try {
      await overlays.remember(plan.id, [photo.id, far.id]);
      const svg = await (await kinds.make(plan.id, 'plan-sheet-svg', {})).text();
      const m = /<image [^>]*href="(data:image\/png;base64,[^"]+)"/.exec(svg);
      assert.ok(m && /<g clip-path="url\(#[^)]+\)"><image /.test(svg), 'the picture first in the map\'s frame, under the plan');
      assert.ok(svg.includes(t('plan.sheet.backdrop')) && svg.includes('Provbakgrund, Provfoto, CC0') && !svg.includes('Långt borta'), 'named as no base map with its source; one off the sheet is not named');
      const img = new Image(); img.src = m[1]; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); ctx.drawImage(img, 0, 0);
      const [r, g, b, a] = ctx.getImageData(Math.floor(img.width / 2), Math.floor(img.height / 2), 1, 1).data;
      assert.ok(r === g && g === b && r > 150 && r < 185 && a === 255, `black became a light grey: ${r} ${g} ${b} ${a}`);
      const pdf = new TextDecoder('latin1').decode(new Uint8Array(await (await kinds.make(plan.id, 'plan-sheet', {})).arrayBuffer()));
      assert.ok(pdf.startsWith('%PDF') && /\/Subtype \/Image/.test(pdf), 'the PDF holds the picture');
      await overlays.remember(plan.id, []);
      assert.ok(!(await (await kinds.make(plan.id, 'plan-sheet-svg', {})).text()).includes('<image'), 'none when no raster is shown');
      const ps = D.require('viz/plan-sheet');
      const odd = ps.build(Object.assign({ entryOf, backdrop: { href: 'javascript:alert(1)', about: ['Fel'] } }, fixture())).pages[0];
      assert.ok(!odd.includes('<image') && !odd.includes(t('plan.sheet.backdrop')), 'only a PNG data URL is taken');
    } finally {
      await overlays.remember(plan.id, []);
      for (const d of [plan, photo, far]) await datasets.remove(d.id).catch(() => {});
    }
  }, 60000);

  test('plan sheet: the PDF is true to scale and embeds the plan map\'s typeface', async (assert) => {
    const ps = D.require('viz/plan-sheet');
    const sheet = ps.build(Object.assign({ entryOf }, fixture()));
    const blob = await ps.toPdf(sheet, { title: 'Prov' });
    const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    assert.ok(text.startsWith('%PDF'), 'a PDF');
    assert.ok(/\/MediaBox \[0 0 1190\.55\d* 841\.88\d*\]/.test(text), 'A3 in points');
    assert.ok((text.match(/\/FontFile2/g) || []).length >= 2 && /\/BaseFont \/[A-Z]{6}\+LiberationSans-Bold\n/.test(text) && text.includes('<pdfaid:part>2<'), 'the faces of Liberation Sans that are used embedded, and PDF/A');
  });

  test('plan sheet: the PDF has a structure in reading order, the map as a figure with a text, the provisions as a list over the sheets', async (assert) => {
    const ps = D.require('viz/plan-sheet'); const f = fixture();
    const more = Array.from({ length: 60 }, (_v, i) => Object.assign({}, f.rows[3], { objektid: 'e' + i, beteckning: 'f' + (i + 1), formulering: `Bestämmelse ${i + 1} om fasaden. `.repeat(6) }));
    const sheet = ps.build(Object.assign({ entryOf }, f, { rows: f.rows.concat(more), paper: 'A3' }));
    assert.ok(sheet.pages.length > 1 && sheet.pages.every((p) => p.includes(' data-tagged="1"')), 'several sheets: ' + sheet.pages.length);
    const start = performance.now(); const blob = await ps.toPdf(sheet, { title: 'Prov' }); const ms = Math.round(performance.now() - start);
    const text = Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join('');
    assert.deepEqual(await D.require('viz/pdfa').inspect(text, { ua: true }), []);
    assert.ok(text.includes('<pdfaid:part>2<') && text.includes('<pdfuaid:part>1<'), 'PDF/A and PDF/UA');
    const count = (s) => (text.match(new RegExp(`/Type /StructElem\\n/S /${s}\\n`, 'g')) || []).length;
    assert.deepEqual(['H1', 'H2', 'Figure', 'Table', 'TR', 'TH', 'TD', 'L'].map(count), [1, 1, 1, 1, 6, 2, 10, count('L')]);
    assert.ok(count('LI') === count('LBody') && count('LI') >= 64 && count('Lbl') <= count('LI'), `${count('LI')} items`);
    const read = await D.require('engines/pdf').open(new Uint8Array(await blob.arrayBuffer()));
    try {
      const outline = await read.getOutline();
      assert.ok(outline.length === 1 && outline[0].title.includes('Kv Provet') && outline[0].items.length === 1 && outline[0].items[0].title === t('plan.provisions') && outline[0].items[0].items.length > 1, 'bookmarks: the plan, its provisions and their headings');
      const roles = []; const alts = [];
      const walk = (n) => { if (n.role) roles.push(n.role); if (n.alt) alts.push(n.alt); (n.children || []).forEach(walk); };
      for (let p = 1; p <= read.numPages; p++) walk(await (await read.getPage(p)).getStructTree());
      const seen = ['H1', 'Table', 'Figure', 'H2', 'L'].map((r) => roles.indexOf(r));
      assert.ok(seen.every((at, i) => at > (i ? seen[i - 1] : 0)), 'the title, the decisions, the map, the provisions: ' + seen);
      assert.ok(alts.some((a) => a.includes('2 användningsområden')) && alts.includes('B') && alts.includes('e₁') && alts.includes(t('plan.sheet.mark.pattern')), alts.slice(0, 12).join('|'));
    } finally { await read.destroy(); }
    // A sheet whose drawing nobody has put into words has no structure.
    const site = ps.build(Object.assign({}, f, { rows: [], site: { focus: [400000, 6600000, 400100, 6600100], title: [{ text: 'Ritning' }] } }));
    assert.ok(!site.pages[0].includes('data-tag'));
    return `${sheet.pages.length} sheets in ${ms} ms`;
  }, 120000);

  /** A detailed plan dataset from the fixture's rows, one with markup in its text, and its map chart (viz/plan-map). */
  async function planChart(name) {
    const datasets = D.require('data/datasets');
    const names = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'kategori', 'anvandningsform', 'huvudmannaskap', 'geometri'];
    const rows = fixture().rows.map((r) => names.map((n) => (r[n] === undefined ? null : r[n])));
    rows[1][3] = 'Bostäder <img src=x onerror=alert(1)>';
    const meta = await datasets.create({ name, kind: 'plan', columns: names.map((n) => ({ name: n, type: 'text' })), rows });
    const chart = D.require('viz/charts').create('map', meta, name);
    chart.map = D.require('viz/plan-map').defOf(await datasets.get(meta.id), await datasets.columns(meta.id));
    return { meta, chart };
  }

  test('plan chart: a detailed plan\'s map view is drawn in the plan view\'s symbols in its export, thumbnail and published page (PLAN 26 g)', async (assert) => {
    const datasets = D.require('data/datasets'); const leaflet = D.require('viz/leaflet');
    const { meta, chart } = await planChart('Provplan som kartvy');
    const other = await datasets.create({ name: 'Annat lager', columns: [{ name: 'geometri', type: 'text' }], rows: [[JSON.stringify({ type: 'Point', coordinates: [15, 60] })]] });
    try {
      assert.ok(chart.map.plan === 'detaljplan' && leaflet.isPlan(chart.map), 'marked as a detailed plan\'s map');
      const svg = await (await leaflet.toBlob(chart, 'svg', { width: 900, height: 540 })).text();
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      assert.ok(!doc.querySelector('parsererror'), 'well formed');
      const texts = Array.from(doc.querySelectorAll('text')).map((x) => x.textContent).join(' ');
      assert.ok(texts.includes('GATA') && texts.includes('N') && texts.includes('Största byggnadsarea'), 'the designations, the north arrow and the list beside the map: ' + texts.slice(0, 200));
      assert.ok(svg.includes('<img') === false && svg.includes('&lt;img'), 'the text escaped');
      const narrow = await (await leaflet.toBlob(chart, 'svg', { width: 480, height: 300 })).text();
      assert.ok(!narrow.includes('Största byggnadsarea'), 'no list where there is no room');
      const pdf = new TextDecoder('latin1').decode(new Uint8Array(await (await leaflet.toBlob(chart, 'pdf', { width: 900, height: 540 })).arrayBuffer()));
      assert.ok(pdf.startsWith('%PDF') && /\/BaseFont \/[A-Z]{6}\+LiberationSans/.test(pdf) && pdf.includes('<pdfaid:part>2<'), 'the PDF in the plan map\'s typeface');
      assert.equal((await leaflet.toBlob(chart, 'png', { width: 400, height: 240, scale: 1 })).type, 'image/png');
      assert.ok(String(await leaflet.thumbnail(chart)).startsWith('data:image/png'), 'a thumbnail');
      const html = await leaflet.htmlFor('m-plan', chart, {});
      assert.ok(html.includes('<svg class="dm-plan-picture"') && !html.includes('<script') && !html.includes('<img'), 'the published page holds the picture, no script');
      // A chart saved before the mark is the same map; another dataset's layer makes it a map of layers.
      const old = JSON.parse(JSON.stringify(chart.map)); delete old.plan;
      assert.ok(leaflet.isPlan(old), 'an older plan chart is recognised');
      const mixed = JSON.parse(JSON.stringify(chart.map));
      mixed.layers.push(leaflet.layerFor(await datasets.columns(other.id), other, 2));
      assert.ok(!leaflet.isPlan(mixed), 'with another dataset it is drawn as layers');
      return 'ok';
    } finally { for (const d of [meta, other]) await datasets.remove(d.id).catch(() => {}); }
  }, 60000);

  test('plan chart: Visualisera shows a detailed plan\'s map view in the plan view\'s map with its designations', async (assert) => {
    const datasets = D.require('data/datasets');
    const { meta, chart } = await planChart('Provplan i Visualisera');
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:900px; height:600px;';
    document.body.appendChild(host);
    let hd = null; let panel = null;
    try {
      hd = await D.require('viz/render').renderInto(chart, host, { height: 480 });
      assert.ok(hd.map && D.require('viz/leaflet').isPlan(chart.map), 'drawn as a map');
      let labels = [];
      for (let i = 0; i < 100 && !labels.some((x) => x.includes('GATA')); i++) { await new Promise((r) => setTimeout(r, 50)); labels = /** @type {any} */ (host)._dmPlan ? /** @type {any} */ (host)._dmPlan.labelTexts() : []; }
      assert.ok(labels.some((x) => x.includes('GATA')), 'the designations placed: ' + labels.join(' | '));
      panel = D.require('ui/viz/map-panel').create({ chart, columns: await datasets.columns(meta.id), onChange() {}, log() {} });
      document.body.appendChild(panel.el);
      assert.ok(panel.el.textContent.includes(t('map.layers.plan')), 'the panel says the layers are the plan\'s own');
      return 'ok';
    } finally {
      if (hd) hd.finalize();
      if (panel) { panel.destroy(); panel.el.remove(); }
      host.remove();
      await datasets.remove(meta.id).catch(() => {});
    }
  }, 60000);
})();
