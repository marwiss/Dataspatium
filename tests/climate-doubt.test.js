// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What looks wrong in the climate figures (P-2551, analysis/climate-doubt): each kind of finding, what is no finding, the person's own other models
 * and no one else's, and the answer that a figure is right, kept with the model until the figure changes. Made-up models and values only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const small = D.require('tests/fixtures/small-ifc');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const say = D.require('ui/i18n').t;
  const res = (/** @type {any} */ o) => Object.assign({ id: '1', unit: 'kg', density: 2400, areal: null, a1a3: { typical: 0.1, conservative: 0.1 } }, o);
  const row = (/** @type {any} */ o) => Object.assign({ id: 1, key: 'm:betong', label: 'Betong', category: 'barande', thickness: null, volume: 1, area: null, mass: 2400, material: 9, basis: 'volume', resource: res({}), gwp: { a1a3: 240, a4: 0, a5: 0, total: 240 }, specific: null, epdReason: '', asks: '' }, o);
  const kinds = (/** @type {any[]} */ list) => list.map((f) => f.id);

  test('climate doubt: a unit, a double, a thin heavy layer and a nought are told, and an ordinary wall is not (P-2551)', (t) => {
    const doubt = D.require('analysis/climate-doubt'); const db = {}; const find = (/** @type {any[]} */ rows, /** @type {any} */ facts = {}, /** @type {any} */ o = {}) => doubt.find(rows, facts, Object.assign({ db }, o));
    const wall = [row({ thickness: 0.2, area: 5 }), row({ key: 'm:gips', label: 'Gips', thickness: 0.013, area: 5, volume: 0.065, mass: 58, resource: res({ density: 900 }) })]; t.deepEqual(find(wall, { density: new Map([[9, 2300]]) }), [], 'an ordinary wall');
    t.deepEqual(kinds(find([row({ thickness: 0.2, area: 5000 })])), ['size|m:betong|']); t.deepEqual(kinds(find([row({ basis: 'mass', mass: 2.4 })])), ['weight|m:betong|'], 'tonnes for kilograms'); t.deepEqual(kinds(find([row({})], { density: new Map([[9, 2.4]]) })), ['density|m:betong|']);
    t.deepEqual(kinds(find([row({ epdReason: 'unit' })])), ['epdunit|m:betong|']); t.deepEqual(kinds(find([row({ specific: { a1a3: 240000, whole: false } })])), ['epdvalue|m:betong|.conservative']); t.deepEqual(find([row({ specific: { a1a3: 240000, whole: true } })]), [], 'one of the whole element is of more than the row');
    const two = find([row({ id: 1 }), row({ id: 2 }), row({ id: 3 })], { copies: [2, 77], covers: [{ host: 1, items: [3] }] }); t.deepEqual(two.map((/** @type {any} */ f) => [f.kind, f.ids]), [['copies', [2]], ['covered', [3]]], 'the first is no copy, nor what is not counted');
    const thin = [row({ thickness: 0.15, area: 1, volume: 0.15, mass: 75 }), row({ key: 'm:plåt', label: 'Plåt', thickness: 0.02, area: 1, volume: 0.02, mass: 157, resource: res({ density: 7850 }) })]; const [t1] = find(thin); t.deepEqual([t1.kind, t1.of], ['thin', '1|1.6e+2|75']); t.ok(/Plåt/.test(t1.text) && /157/.test(t1.text) && /20/.test(t1.text), t1.text);
    t.deepEqual(find([thin[0], thin[1], row({ key: 'm:x', mass: null })]), [], 'nothing is said when a weight is unknown');
    const none = { gwp: null, resource: null }; const zero = find([row(Object.assign({ key: 'm:a' }, none)), row({ key: 'm:b', gwp: null, basis: null, volume: null }), row({ key: 'm:c', gwp: null, asks: 'lambda' }), row({ key: 'm:d', gwp: null }), row({ key: 'm:e', gwp: { total: 0 } }), row(Object.assign({ key: 'm:f' }, none)), row(Object.assign({ key: 'm:g', category: 'ingar_inte' }, none))], {}, { choices: { 'm:f': '' }, counts: (/** @type {any} */ r) => r.category !== 'ingar_inte' });
    t.deepEqual(kinds(zero), ['zero|m:a|resource|', 'zero|m:b|quantity|', 'zero|m:c|asks|', 'zero|m:d|unit|', 'zero|m:e|nought|'], 'the person\'s own none, and what does not count, are left'); t.deepEqual(find([row(none)], {}, { db: null }), [], 'without a database nothing has a figure');
    t.ok(!/climate\./.test(JSON.stringify([two, thin, zero].flat().map((f) => f.text))), 'every text is there');
  });

  test('climate doubt: far from the person\'s own other models of the same kind, and an answer that holds while the figure does (P-2551)', (t) => {
    const doubt = D.require('analysis/climate-doubt'); const groups = ['barande', 'grund']; const of = (/** @type {number} */ total, /** @type {any} */ o = {}) => doubt.digest([row({ gwp: { total } }), row({ category: 'ingar_inte', gwp: { total: 9e9 } })], Object.assign({ area: 10, groups }, o));
    t.deepEqual(of(2000), { kind: 'boverket.conservative.SE', per: { total: 200, barande: 200 } }); t.deepEqual([of(1, { area: null }), doubt.digest([row({}), row({ gwp: null })], { area: 1, groups })], [null, null], 'no area, or mostly without figures: nothing to compare');
    const far = (/** @type {number} */ now, /** @type {any[]} */ others) => doubt.find([row({})], {}, { db: {}, now: of(now), others }); const mine = [of(2000), of(3000)];
    t.deepEqual([far(2500, mine), far(5900, mine), far(50000, [mine[0]]), far(50000, [mine[0], of(1, { value: 'typical' }), of(1, { basis: 'br18' })])], [[], [], [], []], 'within, twice, one other only, and others of another kind');
    const up = far(50000, mine); t.deepEqual(up.map((/** @type {any} */ f) => f.id), ['far||total|boverket.conservative.SE', 'far||barande|boverket.conservative.SE']); t.ok(up[0].text.includes(say('climate.doubt.far.total')) && /200/.test(up[0].text) && /300/.test(up[0].text), up[0].text); t.equal(far(900, mine).length, 2, 'far below too');
    const [f] = up; const right = { [f.id]: { reason: 'Högt hus', of: f.of } }; let got = doubt.split(up, right); t.deepEqual([got.open.length, got.said.map((/** @type {any} */ x) => x.reason)], [1, ['Högt hus']]);
    got = doubt.split(far(90000, mine), right); t.deepEqual([got.open[0].before, got.said.length], ['Högt hus', 0], 'another figure is asked of again');
  });

  test('climate doubt: read from a model, shown over the figures, answered with a reason and taken back (P-2551)', async (t) => {
    const make = async (/** @type {string} */ name, /** @type {number} */ volume, whole = false) => {
      const s = small.start({ name: name + '.ifc' }); const wall = (/** @type {number} */ x) => s.add(`IFCWALL('${s.G()}',$,'Vägg',$,$,#${s.place(x)},#${s.box(5, 0.2, 1)},$,.SOLIDWALL.)`); const walls = whole ? [wall(0), wall(0)] : [wall(0)];
      const cover = whole ? [s.add(`IFCCOVERING('${s.G()}',$,'Skiva',$,$,#${s.place(9)},$,$,.CLADDING.)`)] : []; s.contain(s.storeys[0], walls.concat(cover)); s.properties(walls, 'Pset_WallCommon', { LoadBearing: 'IFCBOOLEAN(.T.)', IsExternal: 'IFCBOOLEAN(.T.)' });
      s.quantities(walls, 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', volume], NetSideArea: ['AREA', 5] }); const m = s.add("IFCMATERIAL('Betong',$,'concrete')");
      if (whole) { s.quantities(cover, 'Qto_CoveringBaseQuantities', { NetVolume: ['VOLUME', 0.1] }); s.add(`IFCRELCOVERSBLDGELEMENTS('${s.G()}',$,$,$,#${walls[0]},${s.list(cover)})`); s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,${s.list(cover)},#${m})`);
        s.add(`IFCMATERIALPROPERTIES('Pset_MaterialCommon',$,(#${s.add("IFCPROPERTYSINGLEVALUE('MassDensity',$,IFCMASSDENSITYMEASURE(2.4),$)")}),#${m})`); }
      s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,${s.list(walls)},#${s.add(`IFCMATERIALLAYERSET((#${s.add(`IFCMATERIALLAYER(#${m},0.2,$,'Stomme',$,$,$)`)}),'Vägg',$)`)})`);
      const ds = await D.require('io/import').run(s.file(), { format: 'model' }, null, name); await D.require('analysis/climate-declaration').setSite(ds.id, { area: 10, areaFrom: 'person' }); return ds;
    };
    const declared = D.require('analysis/climate-declaration'); const table = declared.table;
    const doubt = D.require('analysis/climate-doubt'); const kept = D.require('analysis/climate-kept'); const KEYS = ['klimat:databas', 'klimat:byggplats', doubt.KEY]; const had = await Promise.all(KEYS.map((k) => idb.getSetting(k, null))); await idb.deleteSetting(doubt.KEY);
    await idb.setSetting('klimat:databas', { version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [{ id: '1', name: 'Fabriksbetong, prov', nameEn: 'Concrete, test', synonyms: '', unit: 'kg', density: 2400, areal: null, waste: 1, category: 'Betong', group: '6', a1a3: { typical: 0.1, conservative: 0.1 }, a4: 0.01, a5: 0.01, transport: [] }], energy: [] });
    const made = /** @type {any[]} */ ([]); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); const at = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 1000; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click(); const cardOf = (/** @type {number} */ n, /** @type {number} */ said) => () => at(`[data-climate-doubt="${n}"][data-climate-doubt-said="${said}"]`);
    try {
      const ds = await make('Tvivelhuset', 1, true); made.push(ds); for (const n of ['Hus A', 'Hus B']) made.push(await make(n, 1));
      const facts = await doubt.factsOf(ds.id, await D.require('analysis/climate').gather(ds.id)); t.deepEqual([facts.copies.length, facts.covers.length, facts.covers[0].items.length, Array.from(facts.density.values())], [1, 1, 1, [2.4]]);
      const kind = 'boverket.conservative.SE'; for (const o of made.slice(1)) await doubt.others(o.id, { kind, per: { total: 1 } }); t.equal((await doubt.others(ds.id, null)).length, 2); await idb.changeSetting(doubt.KEY, {}, (/** @type {any} */ was) => Object.assign({ borta: { [kind]: { total: 1 } } }, was)); t.equal((await doubt.others(ds.id, null)).length, 2, 'a model that is gone does not count');
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera'); const card = await wait(() => at('[data-climate-doubt]'), 'the findings');
      const shown = Array.from(card.querySelectorAll('[data-doubt]')).map((el) => /** @type {any} */ (el).dataset.doubtKind); t.deepEqual(shown, ['density', 'copies', 'covered', 'far'], card.textContent); t.ok(!card.open && !/climate\./.test(card.textContent), card.textContent); t.ok((await idb.getSetting(doubt.KEY, {}))[ds.id][kind].total > 1 && !(await idb.getSetting(doubt.KEY, {})).borta, 'kept for the next');
      card.querySelector('summary').click(); press(card.querySelector('[data-doubt-right^="copies"]')); const field = await wait(() => document.querySelector('dialog[open] dm-input'), 'the reason');
      /** @type {any} */ (field).value = 'Dubbel vägg, fråga Anna Andersson anna@example.com'; press(document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'));
      const next = await wait(cardOf(3, 1), 'the answer'); t.ok(next.open && next.textContent.includes('Dubbel vägg'), next.textContent); t.equal(Object.keys((await kept.of(ds.id)).right).length, 1, 'kept with the model');
      const scan = D.require('data/share-scan'); const review = D.require('ui/share/review'); const part = (await scan.inspect(ds.id)).parts.find((/** @type {any} */ p) => p.id === 'reasons'); t.deepEqual([part.count, part.start], [1, 'remove']);
      const answer = async (/** @type {string} */ value) => { const told = say('review.part.reasons', { n: '1' }); const open = async (/** @type {any} */ spec) => { const el = Array.from(spec.body.querySelectorAll('dm-select')).find((x) => String(x.getAttribute('label') || x.label) === told); t.ok(el, 'the review tells of it'); if (value) { el.value = value; el.dispatchEvent(new Event('change')); } return true; }; return (await review.review(/** @type {any} */ ({ store: { get: () => ({ datasets: [ds] }) }, ui: { dialog: { open } } }), [ds.id])).transform[ds.id]; };
      const left = await datasets.importBytes(await scan.copy(ds.id, await answer('')), { name: 'Kopia utan' }, { quiet: true }); made.push(left); const whole = await datasets.importBytes(await scan.copy(ds.id, await answer('keep')), { name: 'Kopia med' }, { quiet: true }); made.push(whole);
      t.deepEqual([Object.keys((await kept.of(left.id)).right).length, Object.keys((await kept.of(whole.id)).right).length], [0, 1], 'as the review said');
      const back = await datasets.importBytes(await D.require('data/share-scan').copy(ds.id, {}), { name: 'Kopian av tvivelhuset' }, { quiet: true }); made.push(back); t.deepEqual((await kept.of(back.id)).right, {}, 'a reason with personal data stays when the model leaves');
      const set = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; /* Only the rows in sight are drawn, so the basis is read as the tool makes it. */ let basis = /** @type {any} */ (null); declared.table = (/** @type {any} */ d) => (basis = table(d)); set(at('[data-climate-view]'), 'declaration'); await wait(() => at('[data-climate-result="declaration"]') && basis && basis.rows.some((/** @type {any[]} */ row) => row.includes(say('climate.open.doubts', { n: '3' }))), 'the same in the basis for the declaration');
      press(await wait(() => cardOf(3, 1)() && at('[data-doubt-back]'), 'the way back')); await wait(cardOf(4, 0), 'the question again'); t.deepEqual((await kept.of(ds.id)).right, {});
    } finally {
      declared.table = table;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); for (const d of made) await datasets.remove(d.id, { quiet: true });
      for (let i = 0; i < KEYS.length; i++) if (had[i] === null) await idb.deleteSetting(KEYS[i]); else await idb.setSetting(KEYS[i], had[i]);
    }
  }, 120000);
})();
