// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Prova en plats (P-460, data/site-trial and ui/kinds/site-trial-card): a building set down with its middle on a spot and
 * turned, the word the answers come to, and the card on a model without a georeference against a plan and a map layer of the
 * workspace: within the plan, on prickmark, and outside it, with what cannot be told. Own test data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
  const E0 = 674000; const N0 = 6580000;
  function rect(x0, y0, x1, y1) {
    const geo = D.require('data/geo');
    const ll = (x, y) => geo.swerefToWgs84(E0 + x, N0 + y);
    return JSON.stringify({ type: 'Polygon', coordinates: [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]] });
  }
  const load = () => D.ensure(['kontrollera'], () => null);

  test('site trial: the middle of the building lands on the spot, turned anticlockwise from the direction it has', async (assert) => {
    await load();
    const st = D.require('data/site-trial');
    const x = st.extentOf([{ tris: [0, 0, 0, 10, 0, 0, 10, 4, 3] }, { tris: [2, 2, 0, NaN, 9, 9] }]);
    assert.deepEqual(x, { middle: [5, 2], box: [0, 0, 10, 4] }, 'seen from above');
    assert.equal(st.extentOf([]), null, 'no parts');
    const p = st.placeAt([5, 2], null, { e: E0, n: N0 });
    assert.deepEqual(p.toTM(5, 2), [E0, N0], 'the middle on the spot');
    assert.deepEqual(p.toTM(10, 4), [E0 + 5, N0 + 2], 'the y axis to the north');
    const q = st.placeAt([5, 2], null, { e: E0, n: N0, turn: 90 }).toTM(10, 2);
    assert.ok(near(q[0], E0) && near(q[1], N0 + 5), 'east turned to north: ' + q);
    // A model on the map keeps its direction: its x axis points north here.
    const own = { toTM: (a, b) => [1000 - b, 2000 + a] };
    const r = st.placeAt([5, 2], own, { e: E0, n: N0, turn: 0 }).toTM(10, 2);
    assert.ok(near(r[0], E0) && near(r[1], N0 + 5), 'the model\'s own direction: ' + r);
    assert.equal(p.z0, null, 'the height of the place is not known');
    return 'ok';
  });

  test('site trial: a low slab beside the house does not draw it away from the spot', async (assert) => {
    await load();
    const st = D.require('data/site-trial');
    const tris = (x0, y0, x1, y1, z0, z1) => {
      const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      return [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 6, 2], [1, 5, 6], [2, 7, 3], [2, 6, 7], [3, 4, 0], [3, 7, 4]].flatMap((f) => f.flatMap((i) => c[i]));
    };
    const parts = [{ tris: tris(0, 0, 10, 8, 0, 5), roof: false, storey: '', kind: 'IfcWall', rise: null }, { tris: tris(0, 8, 10, 14, -0.3, 0), roof: false, storey: '', kind: 'IfcSlab', rise: null }];
    const m = await st.middleOf(parts, { e: E0, n: N0 });
    assert.ok(near(m[0], 5, 0.15) && near(m[1], 4, 0.15), 'the middle of the house, not of house and terrace: ' + m);
    assert.equal(await st.middleOf(parts, { e: 0, n: 0 }), m, 'measured once');
    return 'ok';
  });

  test('site trial: the word is the weakest of the answers, and never a promise', async (assert) => {
    await load();
    const st = D.require('data/site-trial');
    const of = (basis, statuses = [], conditions = [], overlapping = 0) => st.judge({ basis: { basis }, findings: statuses.map((status) => ({ status })), conditions: conditions.map((theme) => ({ theme, inside: true })), neighbours: { overlapping } }).key;
    assert.equal(of('detaljplan', ['ok', 'ok']), 'clear');
    assert.equal(of('detaljplan', ['ok', 'unknown']), 'weigh', 'an unknown finding is not a pass');
    assert.equal(of('detaljplan', ['ok'], ['strandskydd']), 'weigh');
    assert.equal(of('detaljplan', ['ok'], ['mark']), 'clear', 'the soil is a fact, not an obstacle');
    assert.equal(of('detaljplan', ['ok'], [], 1), 'weigh', 'a building stands there');
    assert.equal(of('detaljplan', ['fail', 'ok'], ['strandskydd']), 'against');
    assert.equal(of('omradesbestammelser', ['fail']), 'against');
    assert.equal(of('detaljplan'), 'mapped', 'a plan known only from a map of plans has no provisions to pass');
    assert.equal(of('omradesbestammelser'), 'mapped');
    assert.equal(of('omradesbestammelser', ['ok']), 'location', 'the board tries the location too');
    assert.equal(of('forslag', ['fail']), 'proposal', 'a proposal does not bind');
    assert.equal(of('ingen'), 'location');
    assert.equal(of('okand'), 'unknown', 'no plan found is not no plan');
    const t = D.require('ui/i18n').t;
    for (const k of ['against', 'proposal', 'unknown', 'mapped', 'location', 'weigh', 'clear']) assert.ok(t('sitetrial.verdict.' + k) !== 'sitetrial.verdict.' + k && t('sitetrial.verdict.' + k + '.help').length > 40, k);
    return 'ok';
  });

  test('site trial: a model without a georeference dropped on the map in the card, tried against the plan and the layers there', async (assert) => {
    await load();
    const datasets = D.require('data/datasets');
    const plan = D.require('data/plan');
    const t = D.require('ui/i18n').t;
    const made = [];
    const mount = document.createElement('div'); mount.style.width = '600px'; document.body.appendChild(mount);
    let card = null;
    try {
      const meta = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 3 })], 'prov.ifc'), { format: 'model' }, null, 'Provhus');
      made.push(meta.id);
      const refused = await D.require('data/plan-meter').partsOf(meta.id).then(() => '', (err) => err.message);
      assert.equal(refused, t('plancheck.err.place'), 'the plan check still asks for a georeference');
      const blank = { objekttyp: '', beteckning: '', formulering: '', katalogreferens: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null, farg: '' };
      const rows = [
        { objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 200, 100) },
        { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: rect(0, 0, 200, 100) },
        { objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 8 meter', kategori: 'Höjd på byggnadsverk', varde: '8', vardetyp: 'max', enhet: 'meter', geometri: rect(0, 0, 200, 100) },
        { objektid: 'p', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', geometri: rect(100, 0, 200, 100) },
      ].map((o) => { const r = Object.assign({}, blank, o); return plan.DP_COLUMNS.map((c) => (r[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : r[c.name])); });
      const p = await D.require('data/dataset-files').createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: 'Provplan', status: 'Laga kraft', crs: 'EPSG:3006' } } });
      made.push(p.id);
      const shore = await datasets.create({ name: 'Strandskydd', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Sjön', rect(300, 0, 400, 100)]] });
      made.push(shore.id);
      const list = (await datasets.list()).filter((d) => made.includes(d.id));
      const store = { get: () => ({ datasets: list }), set: () => {} };
      // Without a plan the way to one opens Geodata in Inhämta, not Filer (G742).
      const went = /** @type {any[]} */ ([]);
      const bare = D.require('ui/kinds/site-trial-card').create({ ui: D.require('ui/basic'), store: { get: () => ({ datasets: [] }), set: (/** @type {any} */ x) => { went.push(x.pendingImportSource); } }, shell: { activate: (/** @type {string} */ mode) => { went.push(mode); } } }, meta, {});
      const fetching = () => /** @type {any} */ (bare.el.querySelector('[data-site-trial-fetch]'));
      for (let i = 0; i < 100 && !fetching(); i++) await new Promise((r) => setTimeout(r, 50));
      fetching().click(); assert.deepEqual(went, ['geodata', 'inhamta']);
      card = D.require('ui/kinds/site-trial-card').create({ ui: D.require('ui/basic'), store, shell: { activate: () => {} } }, meta, { tileFactory: () => { throw new Error('no tiles'); } });
      mount.appendChild(card.el);
      assert.ok(!card.el.querySelector('.ol-viewport'), 'no map before it is asked for');
      await card.open();
      assert.ok(card.el.querySelector('[data-site-trial-map] .ol-viewport'), 'the map');
      const wheel = (/** @type {any} */ o = {}) => { const canvas = /** @type {any} */ (card.el).querySelector('.ol-viewport'); const r = canvas.getBoundingClientRect(); const e = new WheelEvent('wheel', Object.assign({ deltaY: 120, bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 40 }, o)); canvas.dispatchEvent(e); return e.defaultPrevented; };
      /** @type {any} */ (document.activeElement).blur(); let held = false; for (let i = 0; i < 100 && !(held = wheel({ ctrlKey: true })); i++) await new Promise((r) => setTimeout(r, 50)); // The map takes no wheel before its first frame is drawn.
      assert.deepEqual([wheel(), held], [false, true], 'the wheel scrolls past the map, and zooms it with Ctrl (P-3001)');
      const answer = () => card.el.querySelector('[data-site-trial-result]');
      const findings = () => Array.from(card.el.querySelectorAll('[data-site-trial-finding]')).map((x) => x.getAttribute('data-site-trial-finding') + ':' + x.getAttribute('data-site-trial-status')).join(' ');

      await card.drop(E0 + 50, N0 + 50);
      assert.ok(answer(), 'an answer: ' + card.state.error);
      assert.ok(/use:ok/.test(findings()) && /height:ok/.test(findings()) && !/fail/.test(findings()), 'within the plan: ' + findings());
      assert.ok(/^(clear|weigh)$/.test(answer().getAttribute('data-site-trial-result')), 'nothing against it: ' + answer().getAttribute('data-site-trial-result'));
      const ring = card.state.result.building.ring;
      const mid = [0, 1].map((k) => { const v = ring.map((q) => q[k]); return (Math.min(...v) + Math.max(...v)) / 2; });
      assert.ok(near(mid[0], E0 + 50, 0.25) && near(mid[1], N0 + 50, 0.25), 'the outline around the spot: ' + mid);
      const cannot = card.el.querySelector('[data-site-trial-cannot]');
      assert.ok(cannot.textContent.includes(t('sitetrial.cannot.decision')) && cannot.textContent.includes(t('sitetrial.cannot.buildings')), 'what cannot be told');
      const missing = cannot.getAttribute('data-site-trial-cannot').split(' ');
      assert.ok(!missing.includes('strandskydd') && missing.includes('natur'), 'the themes without a layer: ' + missing);
      assert.ok(cannot.textContent.includes(t('sitetrial.cannot.silent', { list: 'Strandskydd' })), 'a layer that shows nothing is no clearance');

      await card.drop(E0 + 150, N0 + 50);
      assert.equal(answer().getAttribute('data-site-trial-result'), 'against', 'on prickmark: ' + findings());
      assert.equal(card.el.querySelector('[data-site-trial-finding]').getAttribute('data-site-trial-status'), 'fail', 'what fails comes first');

      await card.drop(E0 + 350, N0 + 50);
      assert.equal(answer().getAttribute('data-site-trial-result'), 'unknown', 'outside the plan');
      assert.equal(card.el.querySelector('[data-site-trial-inside]').getAttribute('data-site-trial-inside'), 'strandskydd', 'in the shore protection');

      // By the fields, without the map.
      card.state.e = 'x';
      /** @type {any} */ (card.el.querySelector('[data-site-trial-run] button') || card.el.querySelector('[data-site-trial-run]')).click();
      assert.equal(card.el.querySelector('[data-site-trial-error]').textContent, t('sitetrial.err.spot'));
      assert.ok(!answer(), 'no old answer beside an error');
    } finally {
      if (card) card.destroy();
      mount.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);
})();
