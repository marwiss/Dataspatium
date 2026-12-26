// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what an empty map begins with (ui/viz/map-start and api/place-search, F692 a, P-2402): Visa karta and Sök ort. The
 * services are stand-ins for `fetch` and the tiles are a made-up factory: nothing reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('country');
  const { test } = D.require('tests/harness');
  const consent = D.require('platform/consent');
  const country = D.require('data/country');
  const { t } = D.require('ui/i18n');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  /** Two made-up localities, the second with the name typed. */
  const PLACES = [{ kod: '0180TC901', officielltnamn: 'Provbyholm', befolkning: 900 }, { kod: '0685TC902', officielltnamn: 'Provby', befolkning: 300 }];
  const RING = [[15.0, 57.4], [15.1, 57.4], [15.1, 57.45], [15.0, 57.45], [15.0, 57.4]];

  /**
   * The consent unanswered, each question written down and answered as `world.allow` says and never remembered, in a country.
   * @param {string} code @param {(world: any) => Promise<any>} fn
   */
  async function asking(code, fn) {
    await D.ensure(['api', 'bearbeta']);
    const key = 'dataspatium.consent'; const override = localStorage.getItem(key); const prior = {}; const was = country.current();
    localStorage.removeItem(key);
    for (const p of ['api', 'basemaps', 'geocode']) { prior[p] = await D.require('tests/harness').consentKept(p); await consent.set(p, null); }
    const realFetch = globalThis.fetch; const choice = D.require('api/place-choice'); const chosen = choice.photonOn(); choice.setPhoton(false);
    const world = { allow: true, asked: /** @type {any[]} */ ([]), fetched: /** @type {URL[]} */ ([]), answer: (/** @type {URL} */ _u) => /** @type {any} */ ({}) };
    globalThis.fetch = /** @type {any} */ (async function (/** @type {any} */ input, /** @type {any} */ init) {
      const url = String(input && input.url ? input.url : input);
      if (!/^https:/.test(url) || new URL(url).host === location.host) return realFetch.call(globalThis, input, init);
      world.fetched.push(new URL(url));
      return new Response(JSON.stringify(world.answer(new URL(url))), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    consent.setAsker(async (purpose, info) => { world.asked.push(Object.assign({ purpose }, info)); return { allow: world.allow, remember: false }; });
    try { if (was !== code) await country.set(code); return await fn(world); } finally {
      consent.setAsker(null); globalThis.fetch = realFetch; choice.setPhoton(chosen);
      if (was !== code) await country.set(was);
      for (const p of ['api', 'basemaps', 'geocode']) await consent.set(p, prior[p] === 'granted' || prior[p] === 'denied' ? prior[p] : null);
      if (override !== null) localStorage.setItem(key, override);
    }
  }
  /** The Swedish service: the names, or the geometry of the one asked for by its code. @param {URL} u */
  const scb = (u) => (/^kod = /.test(u.searchParams.get('cql_filter') || '') ? { features: [{ properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[RING]] } }] } : { features: PLACES.map((properties) => ({ properties, geometry: null })) });

  test('place search: in Sweden only the locality is sent, once allowed for the whole errand; the very name comes first, and a no sends nothing', async (assert) => {
    const search = D.require('api/place-search');
    await asking('SE', async (w) => {
      w.answer = scb;
      assert.ok(search.service() && !search.service().addresses, 'localities, no addresses');
      const [list, box] = await consent.during(async () => { const l = await search.find("Storgatan 5, prov'by%"); return [l, await search.extentOf(l[0])]; });
      assert.equal(w.asked.length, 1, 'one question for the names and the extent');
      assert.ok(w.asked[0].purpose === 'api' && w.asked[0].host === 'geodata.scb.se' && w.asked[0].sends === 'place', 'the service and that a place is sent: ' + JSON.stringify(w.asked[0]));
      assert.equal(w.fetched[0].searchParams.get('cql_filter'), "officielltnamn ILIKE 'prov''by%'", 'the quote doubled and no pattern of the person\'s');
      assert.ok(!w.fetched.some((u) => /Storgatan/.test(decodeURIComponent(u.href))), 'the street stays here');
      assert.equal(list.length, 2);
      assert.deepEqual(box, [15.0, 57.4, 15.1, 57.45], 'the extent of the one chosen');
      const named = await consent.during(() => search.find('provby'));
      assert.deepEqual(named.map((p) => p.name), ['Provby', 'Provbyholm'], 'the very name before the larger place');
      assert.ok(named.every((p) => p.detail) && named[0].detail !== named[1].detail, 'told apart by their municipalities: ' + JSON.stringify(named));
      w.allow = false; w.fetched.length = 0;
      await assert.throws(() => consent.during(() => search.find('Provby')));
      assert.equal(w.fetched.length, 0, 'nothing sent after a no');
      const words = D.require('ui/consent-dialog').words('api', { host: 'geodata.scb.se', sends: 'place' });
      assert.ok(words.service === 'SCB' && words.sends === t('consent.sends.api.place') && words.lead === t('consent.lead.api.place'), 'said in the question');
    });
    return 'ok';
  });

  test('place search: in Norway a number means an address first, a settlement comes before a hill, and a country without a service has no field', async (assert) => {
    const search = D.require('api/place-search');
    await asking('NO', async (w) => {
      w.answer = (/** @type {URL} */ u) => (/adresser/.test(u.pathname) ? { adresser: [{ adressetekst: 'Prøveveien 1', postnummer: '0000', poststed: 'PRØVE', representasjonspunkt: { lat: 61.1, lon: 10.4 } }] }
        : { navn: [{ navneobjekttype: 'Haug', 'skrivemåte': 'Prøve', kommuner: [{ kommunenavn: 'A' }], representasjonspunkt: { nord: 60, 'øst': 9 } }, { navneobjekttype: 'Tettsted', 'skrivemåte': 'Prøve', kommuner: [{ kommunenavn: 'B' }], representasjonspunkt: { nord: 61, 'øst': 10 } }] });
      const addresses = await search.find('Prøveveien 1');
      assert.ok(w.fetched.length === 1 && w.fetched[0].host === 'api.kartverket.no' && /adresser/.test(w.fetched[0].pathname), 'the addresses');
      assert.deepEqual(await search.extentOf(addresses[0]), [10.4, 61.1, 10.4, 61.1]);
      const names = await search.find('Prøve');
      assert.ok(/stedsnavn/.test(w.fetched[1].pathname) && names[0].detail === 'Tettsted, B', 'the settlement first: ' + JSON.stringify(names));
      assert.equal(D.require('ui/consent-dialog').serviceOf('api.kartverket.no'), 'Kartverket');
    });
    await asking('DK', async (w) => {
      assert.ok(search.service() === null && D.require('ui/viz/map-start').search({ map: () => null }) === null, 'no field without a service');
      assert.equal((await search.find('Prøve')).length + w.asked.length, 0, 'and nothing asked');
    });
    return 'ok';
  });

  /** The German service: three made-up municipalities, one twice, and their districts. @param {URL} u */
  const bkg = (u) => ({ features: (u.searchParams.get('typeNames') === 'vg250:vg250_krs' ? [{ ars: '06999', gen: 'Musterkreis', bez: 'Landkreis' }, { ars: '07998', gen: 'Probedorf', bez: 'Kreisfreie Stadt' }]
    : [{ ars: '069990001001', gen: 'Probedorfen', bez: 'Gemeinde', lkz: 'HE', lon_dez: 8.7, lat_dez: 49.9 }, { ars: '069990001001', gen: 'Probedorfen', bez: 'Gemeinde', lkz: 'HE', lon_dez: 8.7, lat_dez: 49.9 },
      { ars: '069990002002', gen: 'Probedorfstadt', bez: 'Stadt', lkz: 'HE', lon_dez: 8.8, lat_dez: 49.8 }, { ars: '079980000000', gen: 'Probedorf', bez: 'Stadt', lkz: 'RP', lon_dez: 8.1, lat_dez: 49.5 }, { ars: 'x', gen: 'Fel', lon_dez: 1, lat_dez: 1 }, { ars: '079980000001', gen: 'Ingenstans' }]).map((properties) => ({ properties, geometry: null })) });

  test('place search: in Germany only the town is sent to BKG, without street and postal code, and addresses only to Photon when it is turned on (P-2773)', async (assert) => {
    const search = D.require('api/place-search'); const start = D.require('ui/viz/map-start');
    await asking('DE', async (w) => {
      w.answer = bkg;
      const texts = (/** @type {any} */ s) => s.el.querySelector('[data-map-search-said]').textContent;
      const s = start.search({ map: () => null, key: 'bkg' }); const field = s.el.querySelector('[data-map-search]');
      assert.deepEqual([field.getAttribute('label'), texts(s)], [t('mapstart.search'), t('mapstart.search.de.tip')]);
      field.value = 'Probedorf'; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(300); assert.equal(w.fetched.length + w.asked.length, 0, 'nothing while typing');
      const list = await consent.during(() => search.find("Beispielweg 5, 99999 Probe'dorf%"));
      assert.deepEqual(w.asked.map((q) => [q.purpose, q.host, q.sends]), [['api', 'sgx.geodatenzentrum.de', 'place']], 'one question');
      assert.equal(w.fetched[0].searchParams.get('cql_filter'), "gen ILIKE 'Probe''dorf%'");
      assert.ok(!w.fetched.some((u) => /Beispielweg|99999/.test(decodeURIComponent(u.href))), 'the street and the postal code stay here');
      assert.equal(w.fetched[1].searchParams.get('cql_filter'), "ars IN ('06999','07998')", 'only the districts\' codes');
      const named = await consent.during(() => search.find('probedorf'));
      assert.deepEqual(named.map((p) => [p.name, p.detail]), [['Probedorf', 'Stadt, RP'], ['Probedorfstadt', 'Stadt, Landkreis Musterkreis, HE'], ['Probedorfen', 'Gemeinde, Landkreis Musterkreis, HE']], 'the very name, then towns; one of each and only those with a place');
      assert.deepEqual(await search.extentOf(named[0]), [8.1, 49.5, 8.1, 49.5]);
      assert.ok(/^© BKG \(20\d\d\) dl-de\/by-2-0$/.test(named[0].credit), named[0].credit);
      w.fetched.length = 0; assert.deepEqual([await search.find('Beispielweg 5, 99999'), w.fetched.length], [[], 0], 'a postal code alone is nothing to ask');
      w.answer = () => ({ features: [] }); await s.run('Ingenstans'); assert.equal(texts(s), t('mapstart.search.none.places.de'));
      w.allow = false; w.fetched.length = 0; await s.run('Probedorf'); assert.equal(w.fetched.length, 0, 'a no sends nothing');
      // With Photon turned on an address goes there alone, and a town still to the authority.
      w.allow = true; w.answer = (/** @type {URL} */ u) => (u.host === 'photon.komoot.io' ? { features: [{ geometry: { type: 'Point', coordinates: [8.1, 49.5] }, properties: { type: 'house', street: 'Beispielweg', housenumber: '5', city: 'Probedorf', country: 'Deutschland', countrycode: 'DE' } }] } : bkg(u));
      D.require('api/place-choice').setPhoton(true); w.fetched.length = 0; w.asked.length = 0;
      const found = await search.find('Beispielweg 5, Probedorf'); assert.deepEqual([w.fetched.map((u) => u.host).join(), w.asked.map((q) => q.purpose).join(), found[0].detail || ''].slice(0, 2), ['photon.komoot.io', 'geocode']);
      w.fetched.length = 0; assert.equal((await search.find('Probedorf'))[0].name, 'Probedorf'); assert.ok(w.fetched.length && w.fetched.every((u) => u.host === 'sgx.geodatenzentrum.de'));
      assert.ok(/BKG/.test(D.require('ui/consent-dialog').serviceOf('sgx.geodatenzentrum.de')));
    });
    return 'ok';
  });

  /** What Photon answers: an address abroad, the same twice, one in Sweden, a town with an extent (north before south, as Photon gives it), and rows that say no place. */
  const PHOTON = { type: 'FeatureCollection', features: [
    { geometry: { type: 'Point', coordinates: [12.5, 55.7] }, properties: { type: 'house', street: 'Prøvegade', housenumber: '3', postcode: '0000', city: 'Prøveby', country: 'Danmark', countrycode: 'DK' } },
    { geometry: { type: 'Point', coordinates: [12.5, 55.7] }, properties: { type: 'house', street: 'Prøvegade', housenumber: '3', postcode: '0000', city: 'Prøveby', country: 'Danmark', countrycode: 'DK' } },
    { geometry: { type: 'Point', coordinates: [15, 57] }, properties: { type: 'house', name: '<b>Kiosken</b>', street: 'Provgatan', housenumber: '3', city: 'Provby', country: 'Sverige', countrycode: 'SE' } },
    { geometry: { type: 'Point', coordinates: [12.4, 55.6] }, properties: { type: 'city', name: 'Prøveby', country: 'Danmark', countrycode: 'DK', extent: [12.3, 55.8, 12.6, 55.5] } },
    { geometry: { type: 'Point', coordinates: ['x', 55] }, properties: { name: 'Ingenstans' } }, { geometry: null, properties: { name: 'Utan plats' } },
  ] };

  test('place search: Photon is off from the start, and turned on it has a question of its own, gets only what was written at a press, and credits OpenStreetMap (P-2627)', async (assert) => {
    const search = D.require('api/place-search'); const choice = D.require('api/place-choice'); const start = D.require('ui/viz/map-start'); const texts = (/** @type {any} */ s) => s.el.querySelector('[data-map-search-said]').textContent;
    await asking('SE', async (w) => {
      w.answer = (/** @type {URL} */ u) => (u.host === 'photon.komoot.io' ? PHOTON : { features: [] });
      assert.ok(!choice.photonOn() && !search.service().addresses && !search.service().photon, 'off'); await search.find('Provgatan 3, Provby'); assert.deepEqual(w.fetched.map((u) => u.host), ['geodata.scb.se'], 'nothing goes there before it is turned on');
      choice.setPhoton(true); w.fetched.length = 0; w.asked.length = 0;
      const s = start.search({ map: () => null, key: 'photon' }); const field = s.el.querySelector('[data-map-search]'); assert.equal(field.getAttribute('label'), t('mapstart.search.address')); assert.ok(/Photon/.test(texts(s)) && /SCB/.test(texts(s)), 'who gets what: ' + texts(s));
      field.value = 'Provgatan 3, Provby'; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(300); assert.equal(w.fetched.length + w.asked.length, 0, 'nothing while typing');
      await s.run('Provgatan 3, Provby'); assert.deepEqual(w.fetched.map((u) => u.host + u.pathname), ['photon.komoot.io/api/'], 'an address goes there alone, once'); assert.deepEqual(Array.from(w.fetched[0].searchParams.entries()), [['q', 'Provgatan 3, Provby'], ['limit', '15'], ['lang', 'default']], 'and nothing but the words');
      assert.deepEqual(w.asked.map((q) => [q.purpose, q.host]), [['geocode', 'photon.komoot.io']], 'its own question');
      const hits = Array.from(s.el.querySelectorAll('[data-map-search-hit]')); assert.deepEqual(hits.map((x) => x.getAttribute('label')), ['<b>Kiosken</b>, Provgatan 3, Provby, Sverige', 'Prøvegade 3, 0000 Prøveby, Danmark', 'Prøveby, Danmark'], 'the country\'s own first, one of each'); assert.ok(!s.el.querySelector('b'), 'as text');
      assert.ok(texts(s).includes('© OpenStreetMap'), 'the source: ' + texts(s)); const list = await search.find('Provgatan 3'); assert.deepEqual([await search.extentOf(list[2]), await search.extentOf(list[0])], [[12.3, 55.5, 12.6, 55.8], [15, 57, 15, 57]]);
      // A locality goes to the authority, and on to Photon only when it has none.
      w.answer = (/** @type {URL} */ u) => (u.host === 'photon.komoot.io' ? PHOTON : scb(u)); w.fetched.length = 0; const own = await search.find('Provby'); assert.ok(own[0].credit === 'SCB (CC0)' && w.fetched.every((u) => u.host === 'geodata.scb.se'), 'SCB alone');
      const words = D.require('ui/consent-dialog').words('geocode', { host: 'photon.komoot.io' }); assert.ok(words.service === 'Photon (komoot)' && words.sends === t('consent.sends.geocode') && /Tyskland|Germany/.test(words.sends), JSON.stringify(words));
      w.allow = false; w.fetched.length = 0; await s.run('Provgatan 4, Provby'); assert.equal(w.fetched.length, 0, 'a no sends nothing'); assert.ok(texts(s).includes(t('consent.purpose.geocode')), texts(s));
    });
    await asking('DK', async (w) => {
      w.answer = () => PHOTON; choice.setPhoton(true); const s = start.search({ map: () => null, key: 'photon-dk' }); assert.ok(s && texts(s) === t('mapstart.search.photon.tip'), 'a country without a service of its own has the field now');
      await s.run('Prøveby'); assert.deepEqual([w.fetched.map((u) => u.host).join(), s.el.querySelector('[data-map-search-hit]').getAttribute('label')], ['photon.komoot.io', 'Prøvegade 3, 0000 Prøveby, Danmark']);
    });
    // The switch in Hantera, Internetåtkomst.
    const was = choice.photonOn(); choice.setPhoton(false);
    try {
      const basic = D.require('ui/basic'); const card = await D.require('ui/settings/network').networkCard({ ui: { icon: () => document.createElement('span'), button: basic.button, toast: { show() {} } }, shell: { log() {} } }, () => {});
      const sw = card.querySelector('[data-place-photon]'); assert.equal(sw.checked, false); sw.checked = true; sw.dispatchEvent(new Event('change')); assert.ok(choice.photonOn(), 'turned on'); sw.checked = false; sw.dispatchEvent(new Event('change')); assert.ok(!choice.photonOn(), 'and off');
    } finally { choice.setPhoton(was); }
  }, 30000);

  test('an empty map in Visualisera: Visa karta and Sök ort are there only while nothing is drawn, and the press is kept in the chart', async (assert) => {
    await D.ensure(['visualisera']);
    const mount = document.createElement('div'); mount.style.width = '900px'; document.body.appendChild(mount); let changes = 0;
    const open = (/** @type {any[]} */ layers) => {
      const chart = { kind: 'map', name: 'Tom karta', map: { layers, basemap: 'none', view: null, legend: false, height: 300 } };
      const panel = D.require('ui/viz/map-panel').create({ chart, columns: [], onChange() { changes++; }, log() {}, onInspect() {} });
      mount.replaceChildren(panel.el); return { chart, panel };
    };
    try {
      await asking('SE', async (w) => {
        w.allow = false;
        const { chart, panel } = open([]);
        const show = () => panel.el.querySelector('[data-map-start-show]');
        await until(show, 'Visa karta');
        const field = panel.el.querySelector('[data-map-search]');
        assert.ok(field.getClientRects().length, 'the search is there'); assert.equal(w.asked.length, 0, 'nothing asked');
        show().querySelector('button').click();
        await until(() => w.asked.length === 1 && show(), 'the button after a no');
        assert.ok(w.asked[0].purpose === 'basemaps' && chart.map.basemap === 'osm' && changes > 0, 'the choice is the chart\'s');
        const areas = D.require('viz/leaflet').boundaryLayer('lan');
        const full = open([areas]).panel;
        await until(() => { const m = full.el.querySelector('.dm-map-preview'); return m && m._dmMap && !m.classList.contains('dm-rendering'); }, 'a map with a layer');
        assert.ok(!full.el.querySelector('[data-map-start-show]') && !full.el.querySelector('[data-map-search]').getClientRects().length, 'neither over a map with something on it');
      });
    } finally { mount.remove(); }
    return 'ok';
  });

  test('an empty map: Visa karta in the middle asks only when pressed and keeps the part in view, a no leaves it there, and Sök ort sends nothing while typing', async (assert) => {
    await D.ensure(['api', 'kontrollera']);
    const mount = document.createElement('div'); mount.style.width = '700px'; document.body.appendChild(mount);
    let form = /** @type {any} */ (null);
    try {
      await asking('SE', async (w) => {
        w.answer = (/** @type {URL} */ u) => { const all = scb(u); return all.features[0].geometry ? all : { features: all.features.slice(1) }; };
        const made = /** @type {string[]} */ ([]);
        form = D.require('ui/datasets/site-from-map').create({ datasets: () => [], open() {}, tileFactory: (/** @type {string} */ url) => { made.push(url); return {}; } });
        mount.appendChild(form.el);
        const show = () => form.el.querySelector('[data-map-start-show]');
        const map = () => form.el.querySelector('[data-site-from-map-view]')._dmMap;
        await until(show, 'Visa karta');
        const box = form.el.querySelector('[data-site-from-map-view]').getBoundingClientRect(); const b = show().getBoundingClientRect();
        assert.ok(Math.abs((b.left + b.right) / 2 - (box.left + box.right) / 2) < 3 && Math.abs((b.top + b.bottom) / 2 - (box.top + box.bottom) / 2) < 3, 'in the middle of the map');
        assert.equal(w.asked.length + made.length, 0, 'nothing asked and nothing fetched when the form opens');
        const field = form.el.querySelector('[data-map-search]');
        form.el.querySelector('[data-map-search-go] button').click(); await wait(50);
        assert.equal(form.el.querySelector('[data-map-search-said]').textContent, D.require('ui/i18n').t('mapstart.search.empty'), 'an empty field is told');
        assert.ok(field.contains(document.activeElement) && w.asked.length + w.fetched.length === 0, 'the focus in the field, and nothing sent');
        field.value = 'Provby'; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
        assert.equal(w.asked.length + w.fetched.length, 0, 'nothing while typing');
        form.el.querySelector('[data-map-search-go] button').click();
        await until(() => form.el.querySelector('[data-map-search-said]').textContent.includes('SCB (CC0)'), 'the place shown with its source');
        const ol = /** @type {any} */ (globalThis).ol; const at = () => ol.proj.toLonLat(map().getView().getCenter());
        assert.ok(Math.abs(at()[0] - 15.05) < 0.01 && Math.abs(at()[1] - 57.425) < 0.01, 'the map over the place: ' + at());
        assert.equal(w.asked.map((q) => q.purpose).join(), 'api', 'one question');
        assert.ok(show(), 'the map is still without a background');
        // A no: no map, and the button is there to be pressed again.
        w.allow = false; const before = map(); show().querySelector('button').click();
        await until(() => map() && map() !== before && show(), 'the button after a no');
        // The background says what the map shows, and the wheel scrolls the form past the map until it is chosen (P-3001).
        const base = () => form.el.querySelector('[data-site-from-map-basemap]'); await until(() => base().value === 'none', 'no background, and none said'); assert.equal(form.state.basemap, 'none');
        const wheel = (/** @type {any} */ o = {}) => { const canvas = /** @type {any} */ (form.el.querySelector('[data-site-from-map-view]')).querySelector('.ol-viewport'); const r = canvas.getBoundingClientRect(); const e = new WheelEvent('wheel', Object.assign({ deltaY: 120, bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 40 }, o)); canvas.dispatchEvent(e); return e.defaultPrevented; };
        // A map answers nothing before its first frame is drawn, and this one was just made.
        map().renderSync(); /** @type {any} */ (document.activeElement).blur(); assert.deepEqual([wheel(), wheel({ ctrlKey: true })], [false, true], 'the wheel alone scrolls, with Ctrl it zooms');
        assert.ok(w.asked[1].purpose === 'basemaps' && w.asked[1].host === 'tile.openstreetmap.org', 'asked at the press');
        // A yes: the tiles, over the same part.
        w.allow = true; show().querySelector('button').click();
        await until(() => made.length && form.state.basemap === 'osm' && !show(), 'the map');
        assert.ok(Math.abs(at()[0] - 15.05) < 0.01 && Math.abs(at()[1] - 57.425) < 0.01, 'the same part of the map: ' + at());
      });
    } finally { if (form) form.destroy(); mount.remove(); }
    return 'ok';
  });

  test('Sök ort: a yes that is not kept holds for the place chosen among the hits, the next search asks anew, and a map without a background is said to have moved, not to show the place', async (assert) => {
    const { search } = D.require('ui/viz/map-start');
    await asking('SE', async (w) => {
      w.answer = scb; const el = document.createElement('div'); const moved = /** @type {any[]} */ ([]);
      const map = { el, proj: 'EPSG:3857', ol: { proj: { transformExtent: (/** @type {any} */ b) => b } }, fitExtent: (/** @type {any} */ b) => moved.push(b) };
      const s = search({ map: () => map, key: 'prov-yes' }); document.body.appendChild(s.el); const said = () => s.el.querySelector('[data-map-search-said]').textContent; const { t } = D.require('ui/i18n');
      const pick = async (/** @type {number} */ n) => { s.el.querySelector('[data-map-search-hit] button').click(); await until(() => moved.length === n && said().includes('SCB (CC0)') && !said().includes(t('mapstart.search.busy')), 'the place'); };
      const sentence = (/** @type {string} */ key) => t(key, { place: '#', credit: '' }).split('#')[1].slice(0, 12);
      s.el.querySelector('[data-map-search]').value = 'Provby'; el.appendChild(document.createElement('i')).setAttribute('data-map-start-show', '');
      await s.run('Provby'); const first = w.asked.length; await pick(1);
      assert.equal(w.asked.length, first, 'the place chosen is not a new question: ' + JSON.stringify(w.asked.map((q) => q.host)));
      assert.ok(said().includes(sentence('mapstart.search.moved')), 'nothing to see yet: ' + said());
      el.replaceChildren(); await pick(2); assert.ok(!said().includes(sentence('mapstart.search.moved')), 'on a map: ' + said());
      await s.run('Provby'); assert.ok(w.asked.length > first, 'the next search asks'); s.el.remove();
    });
    return 'ok';
  });

  test('Sök ort: what was typed and the places found are there when the field is drawn anew, each view with its own, and nothing is sent again', async (assert) => {
    const { search } = D.require('ui/viz/map-start');
    await asking('SE', async (w) => {
      w.answer = scb; const open = (/** @type {string} */ key) => { const s = search({ map: () => null, key }); const field = s.el.querySelector('[data-map-search]'); return { s, field, hits: () => s.el.querySelectorAll('[data-map-search-hit]').length }; };
      const first = open('prov'); first.field.value = 'Provby'; first.field.dispatchEvent(new Event('input', { bubbles: true }));
      assert.equal(open('prov').field.value, 'Provby', 'typed and not sent'); assert.equal(open('prov2').field.value, '', 'another view has its own');
      await first.s.run('Provby'); assert.equal(first.hits(), 2); const sent = w.fetched.length;
      const again = open('prov'); assert.deepEqual([again.field.value, again.hits(), w.fetched.length], ['Provby', 2, sent], 'the places too'); assert.ok(again.s.el.querySelector('[data-map-search-said]').textContent.includes('SCB'), 'with their source');
      again.field.value = ''; again.field.dispatchEvent(new Event('input', { bubbles: true })); assert.deepEqual([open('prov').field.value, open('prov').hits()], ['', 0], 'emptied');
    });
    return 'ok';
  });

  test('place search: the command find_place answers name, position and source, asks the consent once, and sends no personal data (P-2793)', async (assert) => {
    const commands = D.require('data/commands'); const find = (/** @type {string} */ text) => commands.run('find_place', { text }, { approve: async () => true });
    await asking('SE', async (w) => {
      const box = (/** @type {number} */ x) => ({ type: 'Polygon', coordinates: [[[x, 57.4], [x + 0.1, 57.4], [x + 0.1, 57.45], [x, 57.45], [x, 57.4]]] });
      w.answer = (/** @type {URL} */ u) => (/^kod IN /.test(u.searchParams.get('cql_filter') || '') ? { features: PLACES.map((p, i) => ({ properties: { kod: p.kod }, geometry: box(15 + i) })) } : scb(u));
      const got = await find('Storgatan 5, 702 10, Provby');
      assert.deepEqual([got.ok, got.result.addresses, w.asked.length], [true, false, 1], JSON.stringify(got));
      assert.deepEqual(got.result.places.map((/** @type {any} */ p) => [p.name, p.longitude, p.latitude, p.extent, p.source]), [['Provby', 16.05, 57.425, [16, 57.4, 16.1, 57.45], 'SCB (CC0)'], ['Provbyholm', 15.05, 57.425, [15, 57.4, 15.1, 57.45], 'SCB (CC0)']]);
      assert.ok(!w.fetched.some((/** @type {URL} */ u) => /Storgatan/.test(u.href)), 'the street stays here');
      w.fetched.length = 0; w.asked.length = 0;
      const no = await find('anna.prov@example.org'); assert.ok(!no.ok && no.error === t('commands.err.place.personal') && !w.fetched.length && !w.asked.length, JSON.stringify(no));
      const maybe = await find('Provby 198/815/08152'); assert.ok(!maybe.ok && maybe.error === `${t('commands.err.place.personal')} ${t('review.guess.text')}` && !w.fetched.length && !w.asked.length, 'told as a guess: ' + JSON.stringify(maybe));
      w.allow = false; const denied = await find('Provby'); assert.ok(!denied.ok && w.asked.length === 1 && !w.fetched.length, 'a no sends nothing');
    });
    await asking('FI', async (w) => { const none = await find('Koeby'); assert.ok(!none.ok && none.error === t('commands.err.place.service') && !w.asked.length, 'a country without a service'); });
    return 'ok';
  });
})();
