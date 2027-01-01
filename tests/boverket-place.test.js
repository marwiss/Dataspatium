// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Boverket's open services at a building's place: the national interests (api/national-interests, P-714) and the climate loads
 * (api/climate-loads, P-716), and their part of the site's conditions (ui/kinds/site-sources-view). Fixed answers at virtual
 * addresses; nothing touches the net, and the presets stay held back. Of the national interests only the viewing service's picture is offered.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { for (let i = 0; i < 125; i++) { const v = fn(); if (v) return v; await wait(40); } throw new Error('timeout waiting for ' + label); }
  const E = 674000; const N = 6580000;
  const RING = [[E, N], [E + 12, N], [E + 12, N + 8], [E, N + 8], [E, N]];
  const ANSWER = { results: [
    { layerId: 160, layerName: 'MSA-ytor', value: 'Kalmar', attributes: { 'Generellt Namn': 'Kalmar', 'Specifikt namn': 'Kalmar Öland Airport', 'Länk till funktionsbeskrivning': 'https://example.test/msa' } },
    { layerId: 13, layerName: 'Riksantikvarieämbetet - Kulturmiljövård 6 §', value: 'Prövestad', attributes: { NAMN: 'Prövestad', REFERENS: ' ', OBJEKTLANK: 'javascript:alert(1)' } },
    { layerId: 13, layerName: 'Riksantikvarieämbetet - Kulturmiljövård 6 §', value: 'Prövestad', attributes: { NAMN: 'Prövestad' } },
    { layerId: 999, layerName: 'Nytt lager', value: 'Något', attributes: { NAMN: 'Null' } },
  ] };
  const LOADS = { snolast: ['1.5', 'kN/m²'], vindlast: ['23', 'm/s'], maxtemp: ['36 - 38', '°C'], mintemp: ['-28 - -30', '°C'] };
  const interestsOf = () => D.require('api/national-interests'); const loadsOf = () => D.require('api/climate-loads');
  const RI = 'tests/boverket/riksintressen'; const KL = 'tests/boverket/klimatlast';
  const connector = (id, path) => ({ id, name: id, baseUrl: 'dataspatium-asset://' + path });

  test('boverket place: the national interests where a building stands, by kind with section, authority and layer (P-714)', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const interests = interestsOf();
    const got = interests.read(ANSWER);
    assert.deepEqual(got.map((x) => [x.kind, x.section, x.authority, x.name]), [['kulturmiljo', '3:6', 'Riksantikvarieämbetet', 'Prövestad'], ['luftfart', '3:8', 'Trafikverket', 'Kalmar Öland Airport'], ['annat', '', '', 'Något']], 'each once, in the order of the law, and a layer the app does not know is kept');
    assert.ok(got[0].link === '' && got[1].link === 'https://example.test/msa', 'only an https address becomes a link');
    const url = new URL(interests.urlOf('https://example.test/MapServer', RING));
    assert.deepEqual(JSON.parse(url.searchParams.get('geometry')).rings[0], RING, 'the outline in whole metres');
    assert.ok(url.pathname.endsWith('/identify') && url.searchParams.get('sr') === '3006' && url.searchParams.get('layers') === 'all' && url.searchParams.get('returnGeometry') === 'false');
    const many = Array.from({ length: 400 }, (_x, i) => [E + 20 * Math.cos(i / 400 * 2 * Math.PI), N + 20 * Math.sin(i / 400 * 2 * Math.PI)]);
    const sent = JSON.parse(new URL(interests.urlOf('https://example.test/MapServer', many)).searchParams.get('geometry')).rings[0];
    assert.ok(sent.length <= 61 && sent[0][0] === sent[sent.length - 1][0], 'a short closed ring: ' + sent.length);
    for (const [kind] of interests.KINDS) assert.ok(t('interests.kind.' + kind) !== 'interests.kind.' + kind, kind);
    assert.equal(await interests.source(), null, 'held back');
    let err = null;
    try { await interests.at(RING); } catch (e) { err = e; }
    assert.equal(err && err.message, t('interests.err.held'), 'and asks nothing');
    // ArcGIS answers an error with 200.
    interests.setConnector(connector('ri', RI));
    D.net.virtual(RI + '/identify', () => Promise.resolve({ kind: 'text', data: '{"error": {"code": 500}}' }));
    try { err = null; await interests.at(RING); } catch (e) { err = e; } finally { interests.setConnector(null); D.net.unvirtual(RI + '/identify'); }
    assert.equal(err && err.message, t('interests.err.answer'));
    return 'ok';
  });

  test('boverket place: the viewing service\'s picture of one national interest round the building, by the layers\' titles, with a rounded box (P-714)', async (assert) => {
    await D.ensure(['kontrollera'], () => null); const interests = interestsOf(); const at = 'dataspatium-asset://tests/boverket/wms'; const asked = /** @type {URLSearchParams[]} */ ([]);
    const layer = (title, inner, name = '') => `<Layer>${name ? `<Name>${name}</Name>` : ''}<Title><![CDATA[${title}]]></Title>${inner || ''}</Layer>`;
    const caps = `<WMS_Capabilities xmlns="http://www.opengis.net/wms"><Service><Name>WMS</Name></Service><Capability>${layer('Riksintressen', layer('Riksintressen MB 4 kap.', layer('Obruten kust 3 § (LST)', '', '11') + layer('Högexploaterad kust 4 § (LST)', '', '10') + layer('Turism och friluftsliv 2 § (LST)', '', '12') + layer('Natura 2000 8 §', layer('Fågeldirektivet', '', '6') + layer('Habitatdirektivet', '', '5')))
      + layer('Riksintressen MB 3 kap.', layer('Energidistribution 8 § (TOM)', '', '15') + layer('Naturvårdsverket - Naturvård 6 §', '', '79') + layer('Naturvårdsverket - Friluftsliv 6 §', '', '80') + layer('Riksantikvarieämbetet - Kulturmiljövård 6 §', '', '78') + layer('Trafikverket', layer('Riksintresse Väg', layer('Väg - befintlig', '', '41')) + layer('Riksintresse Järnväg', layer('Järnväg - befintlig', '', '51')))))}</Capability></WMS_Capabilities>`;
    const layers = interests.drawable(caps); assert.deepEqual(['obrutenkust', 'exploateradkust', 'turism', 'natura2000', 'naturvard', 'friluftsliv', 'kulturmiljo', 'vag', 'jarnvag', 'rennaring'].map((k) => interests.layersOf(layers, k).join()), ['11', '10', '12', '6,5', '79', '80', '78', '41', '51', '']);
    assert.ok(!layers.some((l) => l.name === '15') && !interests.drawable('<html>').length, 'an empty group is not drawn');
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)); let good = true;
    D.net.virtual('tests/boverket/wms', (u) => { const q = new URL(u).searchParams; asked.push(q); return Promise.resolve(q.get('REQUEST') === 'GetMap' ? (good ? { kind: 'binary', data: png.buffer } : { kind: 'text', data: '<ServiceExceptionReport/>' }) : { kind: 'text', data: caps }); });
    interests.setView(at); const view = D.require('ui/kinds/site-sources-view').create({ button: D.require('ui/basic').button }); document.body.appendChild(view.el);
    try {
      await view.place(null); assert.equal(view.el.children.length, 0, 'no place, no question'); await view.place(RING.map(([e, n]) => [e + 3, n + 3])); assert.equal(asked.length, 0, 'nothing before the press');
      const press = () => { const b = view.el.querySelector('[data-site-fetch="view"]'); /** @type {HTMLElement} */ (b.querySelector('button') || b).click(); }; press();
      const part = await waitFor(() => view.el.querySelector('[data-site-view]'), 'the picture: ' + view.el.textContent); assert.deepEqual(asked.map((q) => q.get('REQUEST')), ['GetCapabilities', 'GetMap']);
      const q = asked[1]; assert.deepEqual([q.get('LAYERS'), q.get('SRS'), q.get('BBOX')], ['78', 'EPSG:3006', [E - 990, N - 990, E + 1010, N + 1010].join()], 'its layer, and a box rounded to ten metres');
      assert.ok(part.textContent.includes('Riksantikvarieämbetet') && part.textContent.includes(t('interests.view.support', { side: 2, kinds: '' }).slice(0, 40)) && part.querySelector('svg image').getAttribute('href').startsWith('blob:') && part.querySelector('svg').getAttribute('aria-label'), 'who answers for it, and the map\'s age: ' + part.textContent);
      assert.equal(part.querySelector('svg text').textContent, t('interests.view.source'), 'the source stands in the picture');
      const pick = /** @type {any} */ (view.el.querySelector('[data-site-view-kind]')); pick.value = 'rennaring'; pick.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(!view.el.querySelector('[data-site-view]'), 'another kind forgets the picture'); press();
      const err = await waitFor(() => view.el.querySelector('[data-site-sources-error]'), 'no layer'); assert.equal(err.textContent, t('interests.err.layer')); assert.equal(asked.length, 2, 'the service is read once');
      const again = /** @type {any} */ (view.el.querySelector('[data-site-view-kind]')); again.value = 'vag'; again.dispatchEvent(new Event('change', { bubbles: true })); good = false; press();
      assert.equal((await waitFor(() => view.el.querySelector('[data-site-sources-error]'), 'the service\'s own error')).textContent, t('interests.err.answer'));
    } finally { interests.setView(null); view.el.remove(); D.net.unvirtual('tests/boverket/wms'); }
    return 'ok';
  }, 30000);

  test('boverket place: the climate loads take the northing as x-koord, and tell values that differ around the place (P-716)', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const loads = loadsOf();
    assert.equal(await loads.source(), null, 'held back');
    const asked = [];
    for (const [load, [value, unit]] of Object.entries(LOADS)) D.net.virtual(`${KL}/${load}`, (u) => {
      const q = new URL(u).searchParams; const x = Number(q.get('x-koord')); const y = Number(q.get('y-koord')); asked.push([load, x, y]);
      if (!(x > 6000000 && y < 1000000)) return Promise.reject(new Error('northing and easting the wrong way round: ' + u));
      return Promise.resolve({ kind: 'text', data: JSON.stringify({ 'värde': load === 'snolast' && x > N + 500 ? '2.0' : value, beskrivning: load, enhet: unit, apiversion: 'v2' }) });
    });
    loads.setConnector(connector('kl', KL));
    try {
      const got = await loads.around({ e: E, n: N });
      assert.deepEqual(got.map((x) => [x.load, x.value, x.unit, x.others]), [['snolast', '1.5', 'kN/m²', ['2.0']], ['vindlast', '23', 'm/s', []], ['maxtemp', '36 - 38', '°C', []], ['mintemp', '-28 - -30', '°C', []]]);
      assert.ok(asked.length === 20 && asked[0][1] === N && asked[0][2] === E, 'the place and four points around it');
      assert.equal(loads.read('{"beskrivning": "x"}'), null); assert.equal(loads.read('<html>'), null);
    } finally { loads.setConnector(null); for (const load of loads.LOADS) D.net.unvirtual(`${KL}/${load}`); }
    return 'ok';
  }, 30000);

  test('boverket place: the part of the card has no button while the sources are held back, and tells what was fetched when they are offered', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const interests = interestsOf(); const loads = loadsOf();
    const view = D.require('ui/kinds/site-sources-view').create({ button: D.require('ui/basic').button });
    document.body.appendChild(view.el);
    try {
      await view.place(RING);
      assert.ok(view.el.querySelector('[data-site-fetch="view"]') && !view.el.querySelector('[data-site-fetch="interests"]') && !view.el.querySelector('[data-site-fetch="loads"]'), 'only the picture is offered');
      interests.setConnector(connector('ri', RI)); loads.setConnector(connector('kl', KL));
      D.net.virtual(RI + '/identify', () => Promise.resolve({ kind: 'text', data: JSON.stringify(ANSWER) }));
      for (const [load, [value, unit]] of Object.entries(LOADS)) D.net.virtual(`${KL}/${load}`, () => Promise.resolve({ kind: 'text', data: JSON.stringify({ 'värde': value, enhet: unit }) }));
      await view.place(null);
      assert.equal(view.el.children.length, 0, 'no place, no question');
      await view.place(RING);
      const press = (what) => { const b = view.el.querySelector(`[data-site-fetch="${what}"]`); /** @type {HTMLElement} */ (b.querySelector('button') || b).click(); };
      press('interests');
      const part = await waitFor(() => view.el.querySelector('[data-site-interests]'), 'the national interests');
      assert.equal(part.querySelectorAll('[data-interest]').length, 3);
      assert.ok(part.textContent.includes('Prövestad') && part.textContent.includes('Riksantikvarieämbetet') && part.textContent.includes(t('interests.kind.elkom').toLowerCase()), 'the claim, who answers for it and what is not mapped: ' + part.textContent);
      assert.deepEqual(Array.from(part.querySelectorAll('a')).map((a) => a.getAttribute('href')), ['https://example.test/msa']);
      press('loads');
      const climate = await waitFor(() => view.el.querySelector('[data-site-loads]'), 'the climate loads');
      assert.ok(climate.textContent.includes(t('climateloads.support')) && /** @type {any} */ (climate.querySelector('dm-kv')).items.length === 4);
      await view.place([[0, 0], [1, 0], [1, 1], [0, 0]]);
      assert.ok(!view.el.querySelector('[data-site-interests]') && !view.el.querySelector('[data-site-loads]'), 'another place forgets the last');
    } finally {
      interests.setConnector(null); loads.setConnector(null); view.el.remove();
      D.net.unvirtual(RI + '/identify'); for (const load of loads.LOADS) D.net.unvirtual(`${KL}/${load}`);
    }
    return 'ok';
  }, 30000);
})();
