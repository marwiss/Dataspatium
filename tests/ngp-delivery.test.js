// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan to the national geodata platform's verification environment (P-1050, api/ngp-delivery and ui/share/ngp-dialog), against a made-up
 * server that answers as the published interfaces say. The platform itself is never called: its host is only asked for, and refused.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['ngp', 'import', 'dela'], () => D.require('api/ngp-delivery'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label, ms = 15000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const PLAN = 'b7e3b2f1-4d66-4d7f-8c1f-2b3c4d5e6f71'; const TIME = '2026-06-01T09:00:00+02:00'; const ID = (n) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const word = (varde, grupp) => ({ varde, vardereferens: '20000000-0000-4000-8000-000000000001', grupp, gruppreferens: '20000000-0000-4000-8000-000000000000' });
  const ref = (namn, lank) => ({ namn, externReferens: { identitet: 'egen-' + namn, producentensIdentitet: namn + '.pdf', tidsstampel: TIME, avser: 'Handling', lank } });
  const TEXT = ref('planbeskrivning', 'https://kommun.example/planbeskrivning.pdf');
  /** A made-up plan with three documents, one of which is referred to twice. */
  const FILE = () => ({ type: 'FeatureCollection', 'feature:mediatyp': 'application/vnd.lm.oversiktsplan.v2+json', features: [
    { 'feature:typ': 'oversiktsplan', objektidentitet: PLAN, versionGiltigFran: TIME, kommunkod: '1494', kommunnamn: 'Lidköping', planhandelse: word('Antagen', 'Planhändelse'), datumPlanhandelse: '2026-06-01', planensTitel: 'Prov', digitaltUrsprung: true,
      underlag: [{ underlagstyp: word('Miljökonsekvensbeskrivning', 'Underlag'), underlag: [ref('mkb', 'https://kommun.example/mkb.pdf'), ref('bilaga', 'http://kommun.example/bilaga.pdf')] }], dokument: [{ avsnittstyp: word('Översiktsplanens syfte', 'Avsnittstyp'), avsnittsbokmarke: ['Syfte'], dokument: TEXT }] },
    { 'feature:typ': 'innehallOP', objektidentitet: ID(900), versionGiltigFran: TIME, oversiktsplan: PLAN, innehallstyp: word('Bostadsbebyggelse', 'Mark- och vattenanvändning'), planhandelse: word('Antagen', 'Planhändelse'), datumPlanhandelse: '2026-06-01', underErsattning: false, illustrativaGranser: true, namn: 'Norra',
      geometri: { typ: 'yta', position: { type: 'Polygon', coordinates: [[[380000, 6480000], [381000, 6480000], [381000, 6480800], [380000, 6480800], [380000, 6480000]]] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 }, dokument: [{ avsnittstyp: word('Beskrivning', 'Avsnittstyp'), avsnittsbokmarke: ['B1'], dokument: TEXT }] },
  ].map((properties) => ({ type: 'Feature', geometry: null, properties })) });

  // ---- the made-up platform ----
  const NAME = 'tests/ngp/'; const KEY = 'prov-nyckel-abc'; const SECRET = 'prov-hemlighet-xyz'; const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const MEDIA = ['application/vnd.lm.oversiktsplan.v2+json', 'application/vnd.lm.detaljplan.v4+json'];
  /** What the platform's validation says of a file, of what its guidance says it stops: the municipality's name in plain text, a reference's identity and link that lead to different files, and positions in SWEREF 99 with east first and three decimals at the most. */
  function faultsOf(file, own = new Map()) {
    const out = []; const known = ['3006', '3007', '3008', '3009', '3010', '3011', '3012', '3013', '3014', '3015', '3016', '3017', '3018'].map((c) => 'EPSG:' + c);
    const points = (c) => { if (typeof c[0] === 'number') { if (!(c[0] < 1e6 && c[1] > 6e6) || c.slice(0, 2).some((v) => Math.abs(v * 1000 - Math.round(v * 1000)) > 1e-4)) out.push('koordinat ' + c.join(' ')); } else c.forEach(points); };
    const walk = (v) => { if (Array.isArray(v)) return v.forEach(walk); if (!v || typeof v !== 'object') return undefined; if (v.koordinatsystemPlan) { if (!known.includes(v.koordinatsystemPlan)) out.push('referenssystem'); points(v.position.coordinates); } if (own.has(v.identitet) && v.lank) out.push('BAS-010'); return Object.values(v).forEach(walk); };
    for (const f of file.features) { walk(f.properties); if (f.properties['feature:typ'] === 'detaljplan' && (!f.properties.kommun || /\d/.test(f.properties.kommun))) out.push('kommunnamn'); } return out;
  }
  /**
   * One environment of the platform, as Uppladdning and Uppdatering 1.3 and the API portal describe it, which refuses what they refuse. Every token makes
   * the one before it void, as the portal's do. `ends`: what the deliveries end as, else what the file is worth; `fail`: a fault for a call, as
   * [status, reason, errors], or {status, data} for an answer of another form; `most`: the largest body it takes.
   */
  function platform(name = NAME, key = KEY, secret = SECRET) {
    const w = { calls: /** @type {string[]} */ ([]), resources: new Map(), receptions: new Map(), published: new Map(), next: 1, tokens: 0, token: '', most: 1e6, ends: /** @type {string[]} */ ([]), fail: /** @type {((call: string) => any)|null} */ (null) };
    const json = (status, value) => ({ kind: 'text', data: value === undefined ? '' : JSON.stringify(value), status }); const fault = (status, reason, errors = []) => json(status, { code: status, reason, errors });
    const id = () => ID(w.next++); const sizeOf = (b) => (typeof b === 'string' ? new TextEncoder().encode(b).byteLength : b ? b.byteLength : 0);
    D.net.virtual(name, async (url, init) => {
      const method = String((init && init.method) || 'GET'); const path = String(url).split(name.slice(0, -1))[1]; const call = method + ' ' + path; const headers = new Headers((init && init.headers) || {}); const body = init && init.body; const media = headers.get('Content-Type');
      if (path === '/token') {
        const q = new URLSearchParams(String(body)); const f = w.fail && w.fail(call); if (f && !Array.isArray(f)) return Object.assign({ kind: 'text' }, f); if (media !== 'application/x-www-form-urlencoded' || q.get('grant_type') !== 'client_credentials') return json(400, { error: 'unsupported_grant_type' });
        if (q.get('client_id') !== key || q.get('client_secret') !== secret) return json(401, { error_description: 'A valid OAuth client could not be found for client_id: ' + q.get('client_id'), error: 'invalid_client' });
        w.token = 'biljett' + (++w.tokens); return json(200, { access_token: w.token, scope: 'default', token_type: 'Bearer', expires_in: 3600 });
      }
      // The gateway before the service has a form of its own for what it refuses.
      w.calls.push(call); if (headers.get('Authorization') !== 'Bearer ' + w.token) return json(401, { code: '900901', message: 'Invalid Credentials', description: 'Make sure you have provided the correct security credentials: ' + headers.get('Authorization') });
      if (w.fail) { const f = w.fail(call); if (f) return Array.isArray(f) ? fault(f[0], f[1], f[2]) : Object.assign({ kind: 'text' }, f); } if (sizeOf(body) > w.most) return fault(413, 'Payload to large', ['Anropet innehåller för mycket data']);
      const p = path.replace('/distribution/geodatakatalog', '').split('/').slice(1); let said = /** @type {any} */ (null); const given = () => { if (media !== 'application/json') return null; try { said = JSON.parse(String(body)); } catch (_e) { said = null; } return said; };
      if (p[3] && !UUID.test(p[3])) return fault(400, 'Bad request', ['Ogiltigt id']);
      if (p[0] === 'uppladdning' && p[1] === 'v1' && p[2] === 'resurs') {
        if (!p[3]) { if (!given() || !['detaljplan', 'oversiktsplan'].includes(said.informationstyp)) return fault(400, 'Bad request', ['informationstyp']); const r = id(); w.resources.set(r, { type: said.informationstyp }); return json(201, { informationstyp: said.informationstyp, referensidentitet: r }); }
        const r = w.resources.get(p[3]); if (!r) return fault(404, 'Not Found', ['Resursen finns inte']);
        if (p[4] === 'leverans') { if (!headers.get('Leverans-Filnamn') || !media) return fault(400, 'Bad request', ['Leverans-Filnamn']); Object.assign(r, { name: headers.get('Leverans-Filnamn'), media, size: body.byteLength }); } else { if (!given() || !/^https:\/\//.test(said.href)) return fault(400, 'Bad request', ['href']); r.href = said.href; } r.revision = (r.revision || 0) + 1;
        return json(200, Object.assign({ informationstyp: r.type, referensidentitet: p[3], revision: r.revision }, p[4] === 'leverans' ? { hash: '4c5d4215574581e73b8d2e1f4d7e57c4' } : {}));
      }
      if (p[0] !== 'uppdatering' || p[1] !== 'v1' || p[2] !== 'mottagning') return fault(404, 'Not Found');
      const state = (m) => ({ typ: m.status, tidsstampel: m.time, felmeddelande: m.status === 'valideringsfel' ? 'Ett prov gick fel' : undefined }); const turn = (m, status) => { m.status = status; m.time = `2026-06-01T09:00:${String(w.next++ % 60).padStart(2, '0')}+02:00`; };
      if (!p[3]) { const o = given() && said.leveransinfo; if (!o || !o.informationstyp || !/^\d{4}$/.test(o.provider)) return fault(400, 'Bad request', ['leveransinfo']); if (o.provider === '0180') return fault(403, 'Forbidden', ['Kontot får inte leverera för 0180']); const r = id(); const m = { said: o, objects: [], got: [], asked: 0 }; turn(m, 'registrerad'); w.receptions.set(r, m); return json(201, { id: r, leveransinfo: o, status: state(m) }); }
      const m = w.receptions.get(p[3]); if (!m) return fault(404, 'Not Found', ['Resursen finns inte']);
      if (!p[4]) { if (m.status === 'mottagen' && ++m.asked > 1) { turn(m, m.end); if (m.end === 'publicerad') w.published.set(m.objects[0].objektidentitet, m.got[m.got.length - 1].file); } return json(200, { id: p[3], leveransinfo: m.said, status: state(m) }); }
      const changes = () => json(method === 'POST' ? 201 : 200, { forandringar: m.objects.map((o) => Object.assign({ status: state(m) }, o)) });
      if (!p[5]) { if (method === 'POST') { const l = given() && said.forandringar; if (!Array.isArray(l) || !l.length || l.some((x) => !UUID.test(x.objektidentitet) || !['leverans', 'radering'].includes(x.typ))) return fault(400, 'Bad request', ['forandringar']); m.objects.push(...l); } return changes(); }
      if (!m.objects.some((o) => o.objektidentitet === p[5])) return fault(404, 'Not Found', ['Resursen finns inte']);
      if (method === 'POST') {
        if (!['registrerad', 'valideringsfel'].includes(m.status)) return fault(400, 'Bad request', ['Förändringen har status ' + m.status]); if (!MEDIA.includes(String(media))) return fault(415, 'Unsupported Media Type', ['Mediatypen stöds inte']);
        const file = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(typeof body === 'string' ? new TextEncoder().encode(body) : body)); m.got.push({ media, file }); m.found = faultsOf(file, w.resources); turn(m, 'mottagen'); m.asked = 0; m.end = w.ends.shift() || (m.found.length ? 'valideringsfel' : 'publicerad');
        // 303 to the report, which the browser follows by itself: it is not there yet.
        return json(204);
      }
      if (['registrerad', 'mottagen'].includes(m.status)) return json(204); const bad = m.status === 'valideringsfel';
      return json(200, { name: 'Resultat', timestamp: TIME, tests: 3, failures: bad ? 1 : 0, warnings: 0, errors: 0, skipped: 1, time: 0.1, testcase: [{ id: 'OP-JSON-001', label: 'Schema', time: 0, status: 'OK' }, { id: 'OP-JSON-042', label: 'Spetsig vinkel', time: 0, status: bad ? 'FAILURE' : 'OK', message: ['Vinkel <2>'].concat(m.found) }, { id: 'OP-JSON-090', label: 'Hoppas över', time: 0, status: 'SKIPPED' }] });
    });
    return w;
  }
  /** The network breaks at a call: before it reaches the platform, or, with `after`, when the platform has taken it but its answer is lost. @param {(call: string) => boolean} when @param {boolean} [after] @returns {() => void} makes it whole */
  function breaking(when, after) { const real = globalThis.fetch; globalThis.fetch = /** @type {any} */ (async (url, init) => { if (!when(((init && init.method) || 'GET') + ' ' + url)) return real(url, init); if (after) await real(url, init); throw new TypeError('Failed to fetch'); }); return () => { globalThis.fetch = real; }; }
  const PLACE = { base: 'dataspatium-asset://tests/ngp', connector: { id: 'tests-ngp', name: 'Prov', auth: { type: 'oauth2_client_credentials', tokenUrl: 'dataspatium-asset://tests/ngp/token', clientAuth: 'body' } } };
  const keyIn = () => { D.require('api/secrets').set(PLACE.connector.id, { clientId: KEY, clientSecret: SECRET }); };
  async function done() { D.net.unvirtual(NAME); D.require('api/auth').clearToken(PLACE.connector.id); await D.require('api/secrets').forget(PLACE.connector.id); }

  test('ngp delivery: the documents go first and the plan with the platform\'s identities, what was stopped goes on, and a refused plan is sent anew to the same delivery', async (assert) => {
    const ngp = await load(); const w = platform(); keyIn(); let kept = /** @type {any} */ (null);
    try {
      const file = FILE(); const documents = ngp.documentsOf(file); assert.deepEqual(documents.map((d) => [d.name, d.href]).sort(), [['bilaga', ''], ['mkb', 'https://kommun.example/mkb.pdf'], ['planbeskrivning', 'https://kommun.example/planbeskrivning.pdf']], 'each once, and only https can be pointed to');
      assert.deepEqual(ngp.subject(file), { type: 'oversiktsplan', media: 'application/vnd.lm.oversiktsplan.v2+json', object: PLAN }); assert.equal(ngp.subject({ features: [] }), null);
      const by = (n) => documents.find((d) => d.name === n); const chosen = [{ key: by('planbeskrivning').key, way: 'file', file: new File(['%PDF-prov'], 'Översikt å.pdf', { type: 'application/pdf' }) }, { key: by('mkb').key, way: 'link', href: by('mkb').href }];
      const go = () => ngp.send({ place: PLACE, file, provider: '1494', documents: chosen, was: kept, keep: (d) => { kept = d; } });
      // It stops at the second document: the first is not sent twice.
      w.fail = (call) => (/eftersandning/.test(call) ? [400, 'Fel adress', ['href']] : null); const err = await go().then(() => null, (e) => e); assert.ok(err && /Fel adress\. href/.test(err.message) && /400/.test(err.message), String(err && err.message)); assert.deepEqual([Object.keys(kept.refs).length, kept.sent, kept.reception], [1, false, '']);
      w.fail = null; w.ends = ['valideringsfel', 'publicerad']; await go(); assert.equal(w.resources.size, 2, 'the place made before it stopped is used'); assert.equal(w.calls.filter((c) => c.endsWith('/leverans') && c.includes('/resurs/')).length, 1); const first = w.resources.get(kept.refs[by('planbeskrivning').key]); assert.deepEqual([first.type, first.name, first.media, first.size], ['oversiktsplan', 'Oversikt a.pdf', 'application/pdf', 9]);
      assert.ok(!JSON.stringify(w.receptions.get(kept.reception).got[0].file).includes('kommun.example/planbeskrivning.pdf'), 'no link beside the identity: they would lead to different files (BAS-010)');
      assert.equal(w.resources.get(kept.refs[by('mkb').key]).href, 'https://kommun.example/mkb.pdf'); const m = w.receptions.get(kept.reception); assert.deepEqual([m.said, m.objects, m.got[0].media], [{ informationstyp: 'oversiktsplan', provider: '1494' }, [{ objektidentitet: PLAN, typ: 'leverans' }], 'application/vnd.lm.oversiktsplan.v2+json']);
      const ids = (f) => ngp.documentsOf(f).length && JSON.stringify(f); assert.ok(ids(m.got[0].file).split(kept.refs[by('planbeskrivning').key]).length === 3 && ids(m.got[0].file).includes('egen-bilaga') && !ids(m.got[0].file).includes('egen-mkb'), 'the platform\'s identities where there are any, and the producer\'s otherwise'); assert.ok(JSON.stringify(file).includes('egen-mkb'), 'the file given is as it was');
      assert.equal((await ngp.follow(PLACE, kept)).status, 'mottagen'); const got = await ngp.follow(PLACE, kept); assert.deepEqual([got.status, got.said, got.tests, got.found], ['valideringsfel', 'Ett prov gick fel', 3, [{ id: 'OP-JSON-042', label: 'Spetsig vinkel', status: 'FAILURE', message: ['Vinkel <2>'] }]]); assert.ok(got.reported);
      const before = w.resources.size; kept = Object.assign({}, kept, { status: got.status }); await go(); assert.deepEqual([w.receptions.size, m.got.length, w.resources.size], [1, 2, before], 'the same delivery, and no document anew'); kept = Object.assign({}, kept, { status: 'publicerad' }); await go(); assert.equal(w.receptions.size, 2, 'after a published one a delivery of its own');
      assert.ok(!JSON.stringify(kept).includes(KEY) && !JSON.stringify(kept).includes(SECRET) && !JSON.stringify(kept).includes('biljett'));
      for (const bad of ['149', 'abcd', '']) assert.ok(/fyra|four/.test(String(await ngp.send({ place: PLACE, file, provider: bad }).then(() => '', (e) => e.message)))); w.fail = () => [403, 'Saknar behörighet']; assert.ok(/403/.test(String(await ngp.follow(PLACE, kept).then(() => '', (e) => e.message))));
    } finally { await done(); }
  }, 60000);

  /** A made-up detailed plan as a file. */
  const DP = (kommun = 'Lidköping') => ({ type: 'FeatureCollection', 'feature:mediatyp': MEDIA[1], features: [{ type: 'Feature', id: PLAN, geometry: null, properties: { 'feature:typ': 'detaljplan', objektidentitet: PLAN, versionGiltigFran: TIME, kommun, namn: 'Sjön å ängen', syfte: 'Prov', status: 'samråd', typ: 'detaljplan',
    plangeometri: [{ geometri: { typ: 'yta', position: { type: 'Polygon', coordinates: [[[380000.125, 6480000], [381000, 6480000], [381000, 6480800], [380000.125, 6480000]]] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 } }] } }] });
  const caught = (p) => p.then(() => null, (e) => e);

  test('ngp delivery: each environment has its own key, a plan is refused, mended, published and sent in a new version, and what the platform repeats of the key is not passed on (P-3369)', async (assert) => {
    const ngp = await load(); const auth = D.require('api/auth'); const secrets = D.require('api/secrets'); const w = platform(); const REAL = 'tests/ngp-real/'; const real = platform(REAL, 'skarp-nyckel-def', 'skarp-hemlighet-uvw');
    const live = { base: 'dataspatium-asset://tests/ngp-real', connector: { id: 'tests-ngp-real', name: 'Prov, skarp', auth: { type: 'oauth2_client_credentials', tokenUrl: 'dataspatium-asset://tests/ngp-real/token', clientAuth: 'body' } } };
    try {
      for (const [place, at, key, secret] of /** @type {any[]} */ ([[PLACE, w, KEY, SECRET], [live, real, 'skarp-nyckel-def', 'skarp-hemlighet-uvw']])) {
        let kept = /** @type {any} */ (null); const go = (file) => ngp.send({ place, file, provider: '1494', was: kept, keep: (d) => { kept = d; } }); const until = async () => { for (let i = 0; i < 5; i++) { const got = await ngp.follow(place, kept); kept = Object.assign({}, kept, { status: got.status }); if (ngp.DONE.includes(got.status)) return got; } throw new Error('no end'); };
        // The key of the other environment: said in words, without the key itself.
        secrets.set(place.connector.id, { clientId: 'fel-miljo-nyckel', clientSecret: 'fel-miljo-hemlighet' }); const wrong = await caught(go(DP())); assert.ok(wrong && /401/.test(wrong.message) && /verifiering|verification|Testumgebung/.test(wrong.message) && !/fel-miljo/.test(wrong.message), String(wrong && wrong.message)); assert.equal(at.calls.length, 0);
        secrets.set(place.connector.id, { clientId: key, clientSecret: secret }); await go(DP('1494')); const no = await until(); assert.deepEqual([no.status, no.found[0].message.includes('kommunnamn')], ['valideringsfel', true], 'a municipality by its code is stopped');
        await go(DP()); assert.equal((await until()).status, 'publicerad'); assert.equal(at.receptions.size, 1, 'mended in the same delivery'); assert.equal(at.published.get(PLAN).features[0].properties.namn, 'Sjön å ängen');
        const next = DP(); next.features[0].properties.status = 'granskning'; await go(next); assert.equal((await until()).status, 'publicerad'); assert.deepEqual([at.receptions.size, at.published.size, at.published.get(PLAN).features[0].properties.status], [2, 1, 'granskning'], 'a new version takes the place of the one before');
      }
      // The gateway repeats the whole token.
      w.fail = () => ({ status: 403, data: JSON.stringify({ fault: { code: 900908, message: 'Resource forbidden', description: `Bearer ${w.token} ${KEY}` } }) }); const e = await caught(ngp.follow(PLACE, { object: PLAN, reception: ID(1) })); assert.ok(/Resource forbidden/.test(e.message) && !e.message.includes(KEY) && !e.message.includes('biljett'), e.message);
      assert.equal(auth.mask(PLACE.connector, `a ${SECRET} b`), 'a *** b');
    } finally { await done(); D.net.unvirtual(REAL); auth.clearToken(live.connector.id); await secrets.forget(live.connector.id); }
  }, 60000);

  test('ngp delivery: every answer that is a fault says what to do, a token that has run out is fetched anew, and nothing that is sent is lost (P-3369)', async (assert) => {
    const ngp = await load(); const { t } = D.require('ui/i18n'); const w = platform(); keyIn(); let kept = /** @type {any} */ (null); const go = (o = {}) => ngp.send(Object.assign({ place: PLACE, file: DP(), provider: '1494', was: kept, keep: (d) => { kept = d; } }, o)); const starts = (key, what) => t('ngpsend.err.' + key, { what: t('ngpsend.step.' + what), status: '#', said: '' }).split('#')[0];
    try {
      const at = (part) => (status, data) => (call) => (part.test(call) ? { status, data } : null); const plan = at(/forandringar\/.*leverans$/); const fault = (code, reason) => JSON.stringify({ code, reason, errors: [] });
      for (const [status, key, data] of /** @type {any[]} */ ([[400, 'answer', fault(400, 'Bad request')], [403, 'right', fault(403, 'Forbidden')], [413, 'size', fault(413, 'Payload to large')], [415, 'media', fault(415, 'Unsupported Media Type')], [429, 'busy', JSON.stringify({ fault: { code: 900800, message: 'Message throttled out' } })], [500, 'down', fault(500, 'Internal server error')], [503, 'down', '<html><body>Service Unavailable</body></html>']])) {
        w.fail = plan(status, data); const e = await caught(go()); assert.ok(e && e.message.startsWith(starts(key, 'object')) && e.message.includes(String(status)) && !/<html|\{/.test(e.message), `${status}: ${e && e.message}`); assert.deepEqual([kept.status, kept.sent, kept.unsure, w.receptions.size], ['registrerad', false, false, 1], `${status}: the same delivery is used again`);
      }
      // A page of a firewall, and nothing at all, where an answer was waited for.
      w.fail = at(/mottagning$/)(200, '<html>Logga in</html>'); kept = null; for (const data of ['<html>Logga in</html>', '']) { w.fail = at(/mottagning$/)(200, data); assert.equal((await caught(go())).message, t('ngpsend.err.json', { what: t('ngpsend.step.reception') })); }
      w.fail = at(/token$/)(200, '<html>Logga in</html>'); D.require('api/auth').clearToken(PLACE.connector.id); assert.equal((await caught(go())).message, t('ngpsend.err.json', { what: t('ngpsend.step.login') })); w.fail = null;
      // No right for the municipality.
      assert.ok(/403/.test((await caught(go({ provider: '0180' }))).message)); kept = null;
      // The token is void halfway: another window has fetched one. Once more, and no more.
      const before = w.tokens; w.fail = (call) => { if (/forandringar$/.test(call) && /POST/.test(call)) { w.fail = null; w.token = 'annan'; return [401, 'Invalid Credentials']; } return null; }; await go(); assert.deepEqual([w.tokens, kept.sent, w.receptions.size], [before + 1, true, 2]);
      w.fail = () => [401, 'Invalid Credentials']; const e = await caught(ngp.follow(PLACE, kept)); assert.ok(/401/.test(e.message) && w.tokens === before + 2, e.message); w.fail = null;
      // The platform says what became of the plan also when its report is out of reach.
      w.ends = ['valideringsfel']; w.receptions.get(kept.reception).end = 'valideringsfel'; await ngp.follow(PLACE, kept); w.fail = at(/GET .*leverans$/)(404, fault(404, 'Not Found')); const got = await ngp.follow(PLACE, kept); assert.deepEqual([got.status, got.reported, got.found], ['valideringsfel', false, []]);
      // A name keeps its extension, and a file the computer does not know says what it is.
      assert.equal(ngp.headerName('å'.repeat(300) + '.pdf').slice(-6), 'aa.pdf'); w.fail = null; kept = null; const doc = ngp.documentsOf(FILE()).find((d) => d.name === 'bilaga'); await go({ file: FILE(), documents: [{ key: doc.key, way: 'file', file: new File(['x'], 'Bilaga.docx') }] }); assert.equal(w.resources.get(kept.refs[doc.key]).media, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    } finally { await done(); }
  }, 90000);

  test('ngp delivery: a connection that breaks never makes two deliveries of one plan, and the person is told whether it arrived (P-3369)', async (assert) => {
    const ngp = await load(); const { t } = D.require('ui/i18n'); const w = platform(); keyIn(); let kept = /** @type {any} */ (null); const go = (o = {}) => ngp.send(Object.assign({ place: PLACE, file: DP(), provider: '1494', was: kept, keep: (d) => { kept = d; } }, o)); const plan = (c) => /POST .*forandringar\/.*leverans$/.test(c); let whole = () => {};
    try {
      // Before it arrived: said so, and the next goes to the same delivery.
      whole = breaking(plan); let e = await caught(go()); whole(); assert.equal(e && e.message, t('ngpsend.err.cut')); assert.deepEqual([kept.unsure, kept.status, w.receptions.size], [false, 'registrerad', 1]);
      // After: its status tells that it arrived, and no fault is shown.
      whole = breaking(plan, true); await go(); whole(); assert.deepEqual([kept.sent, kept.unsure, w.receptions.size, w.receptions.get(kept.reception).got.length], [true, false, 1, 1]);
      // While it is tried it is not sent again.
      w.receptions.get(kept.reception).asked = -1; e = await caught(go()); assert.equal(e && e.message, t('ngpsend.err.there')); assert.deepEqual([w.receptions.size, w.receptions.get(kept.reception).got.length], [1, 1]);
      // Nothing answers any more: not known, and kept so. Next time the platform is asked first.
      await ngp.follow(PLACE, kept); await ngp.follow(PLACE, kept); kept = Object.assign({}, kept, { status: 'publicerad' }); let down = false; whole = breaking((c) => { if (plan(c)) { down = true; return false; } return down; }); const real = globalThis.fetch; globalThis.fetch = /** @type {any} */ (async (u, i) => { const res = await real(u, i); if (down && plan(((i && i.method) || 'GET') + ' ' + u)) throw new TypeError('Failed to fetch'); return res; });
      e = await caught(go()); globalThis.fetch = real; whole(); assert.equal(e && e.message, t('ngpsend.err.unsure')); assert.deepEqual([kept.unsure, w.receptions.size], [true, 2]);
      w.receptions.get(kept.reception).asked = 5; e = await caught(go()); assert.equal(e && e.message, t('ngpsend.err.done')); assert.deepEqual([kept.unsure, kept.status, w.receptions.size], [false, 'publicerad', 2]); await go(); assert.equal(w.receptions.size, 3, 'sent once more because the person wants it');
      // A page closed in the middle: what was kept before the plan went says that it is not known.
      kept = null; const stop = new AbortController(); whole = breaking((c) => { if (plan(c)) { stop.abort(); return true; } return false; }, true); e = await caught(go({ signal: stop.signal })); whole(); assert.ok(e && kept.unsure, 'not known'); e = await caught(go()); assert.equal(e && e.message, t('ngpsend.err.there')); assert.ok(kept.sent && !kept.unsure);
      // Broken between the delivery and what is in it: the same is used, whether the platform heard of the plan or not.
      for (const after of [false, true]) { kept = null; const n = w.receptions.size; whole = breaking((c) => /POST .*forandringar$/.test(c), after); await caught(go()); whole(); await go(); assert.deepEqual([w.receptions.size, w.receptions.get(kept.reception).objects.length, kept.sent], [n + 1, 1, true], String(after)); }
      // No network, or an address that is shut: the addresses to open are named. A delivery the platform no longer knows is made anew.
      kept = null; whole = breaking(() => true); e = await caught(go()); whole(); assert.equal(e && e.message, t('ngpsend.err.network', { what: t('ngpsend.step.reception'), hosts: 'tests, tests' }));
      await go(); kept = Object.assign({}, kept, { status: 'valideringsfel' }); w.receptions.clear(); await go(); assert.equal(w.receptions.size, 1);
      // Another municipality is another delivery.
      kept = Object.assign({}, kept, { status: 'valideringsfel' }); Object.assign(w.receptions.get(kept.reception), { status: 'valideringsfel' }); await go({ provider: '1499' }); assert.equal(w.receptions.size, 2);
      // A document is put in the place of the one that is there; a place that is cleared away gets another.
      kept = null; const file = FILE(); const doc = ngp.documentsOf(file).find((d) => d.name === 'bilaga'); const pick = (text, again) => [{ key: doc.key, way: 'file', again, file: new File([text], 'bilaga.pdf', { type: 'application/pdf' }) }]; const told = [];
      whole = breaking((c) => /resurs\/.*leverans$/.test(c)); await caught(go({ file, documents: pick('ett', false) })); whole(); const size = w.resources.size; await go({ file, documents: pick('ett', false), onDocument: (k) => told.push(k) }); const first = kept.refs[doc.key]; assert.deepEqual([w.resources.size, told], [size, [doc.key]], 'the place made before is used');
      kept = Object.assign({}, kept, { status: 'publicerad' }); await go({ file, documents: pick('tva-tre', true) }); assert.deepEqual([kept.refs[doc.key], w.resources.get(first).revision, w.resources.get(first).size], [first, 2, 7]);
      w.resources.clear(); kept = Object.assign({}, kept, { status: 'publicerad' }); await go({ file, documents: pick('fyra', true) }); assert.ok(kept.refs[doc.key] !== first && w.resources.size === 1);
    } finally { whole(); await done(); }
  }, 90000);

  test('ngp delivery: the platform\'s own host is only the verification environment, and a no to it lets nothing out', async (assert) => {
    const ngp = await load(); const consent = D.require('platform/consent'); const override = localStorage.getItem('dataspatium.consent'); const prior = await D.require('tests/harness').consentKept('api'); const before = D.net.log().length; const asked = []; const place = { base: ngp.TEST.base, connector: Object.assign({}, PLACE.connector, { auth: { type: 'none' } }) };
    assert.equal(new URL(ngp.TEST.base).host, 'api-ver.lantmateriet.se'); assert.ok(/^https:\/\/[a-z]+-ver\.lantmateriet\.se\//.test(ngp.TEST.connector.auth.tokenUrl));
    // The real one is not to be chosen yet: its addresses and its key are its own.
    assert.deepEqual([ngp.PROD.base, ngp.PROD.connector.auth.tokenUrl, ngp.PROD.connector.id === ngp.TEST.connector.id], ['https://api.lantmateriet.se', 'https://apimanager.lantmateriet.se/oauth2/token', false]); localStorage.removeItem('dataspatium.consent');
    try {
      // A yes to API requests in general is no yes to this host.
      await consent.set('api', 'granted'); consent.setAsker(async (purpose, info) => { asked.push(purpose + ':' + info.host); return { allow: false, remember: false }; }); const err = await ngp.send({ place, file: FILE(), provider: '1494' }).then(() => null, (e) => e);
      assert.equal(err && err.name, 'ConsentError'); assert.deepEqual(asked, ['api:api-ver.lantmateriet.se']); assert.ok(!D.net.log().slice(before).some((r) => /lantmateriet/.test(r.url)), 'nothing was sent');
    } finally { consent.setAsker(null); await consent.set('api', prior === 'granted' || prior === 'denied' ? prior : null); if (override !== null) localStorage.setItem('dataspatium.consent', override); }
  });

  test('ngp delivery: the dialog says that it is not tried, sends a reviewed copy after a yes to the list, shows the report and keeps no key', async (assert) => {
    await load(); const w = platform(); const idb = D.require('platform/storage/idb'); const { t } = D.require('ui/i18n'); const key = 'ngp-delivery.' + PLAN; await idb.deleteSetting(key); const meta = await D.require('io/importers/detaljplan').importFile(new File([JSON.stringify(FILE())], 'op.geojson', { type: 'application/geo+json' }), {}, 'ÖP att skicka'); const ds = await datasets.get(meta.id);
    const shown = []; const logged = []; const titles = []; let yes = false; let work = /** @type {any} */ (null); const count = (await datasets.list('all')).length;
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => shown.push(m) }, dialog: { open: async (o) => {
      titles.push(o.title); if (o.body && o.body.querySelector && o.body.querySelector('[data-ngpsend-trial]')) { document.body.appendChild(o.body); try { await work(o.body); } finally { o.body.remove(); } return true; }
      if (o.body && o.body.matches && o.body.matches('[data-ngpsend-confirm]')) { titles.push(o.body.textContent); return yes; } return o.actions.find((a) => a.primary).value; } } }, shell: { log: (m) => logged.push(m) }, store: { get: () => ({ datasets: [ds], trash: [] }) },
    services: { datasets, files: { pick: async () => [new File(['%PDF-prov'], 'mkb.pdf', { type: 'application/pdf' })] } } };
    try {
      work = async (body) => {
        const $ = (sel) => body.querySelector(sel); const button = (id) => $(`[data-ngpsend-${id}] button`); const press = async (id) => { (await waitFor(() => { const b = button(id); return b && !b.disabled ? b : null; }, id)).click(); };
        const idle = async (label) => { await wait(50); await waitFor(() => !$('[data-ngpsend-stop]') && button('send') && !button('send').disabled, label, 30000); };
        assert.equal($('[data-ngpsend-trial]').textContent, t('ngpsend.trial')); assert.deepEqual([body.getAttribute('data-ngpsend'), $('[data-ngpsend-provider]').value, $('[data-ngpsend-documents]').getAttribute('data-ngpsend-documents')], [PLAN, '1494', '3']); await waitFor(() => button('send'), 'the button'); assert.ok(button('send').disabled, 'no key yet');
        const fields = Array.from(body.querySelectorAll('.dm-auth-panel .dm-form-grid dm-input')); assert.equal(fields.length, 2); fields[0].value = KEY; fields[1].value = SECRET; Array.from(body.querySelectorAll('.dm-auth-panel dm-button')).find((x) => x.getAttribute('label') === t('api.key.use')).querySelector('button').click(); await waitFor(() => !button('send').disabled, 'ready with the key');
        const way = (name) => Array.from(body.querySelectorAll('[data-ngpsend-way]')).find((x) => x.getAttribute('label') === name); assert.deepEqual(way('bilaga').options.map((x) => x.value), ['keep', 'file'], 'http is not pointed to'); assert.equal(way('mkb').value, 'link'); way('mkb').value = 'file'; way('mkb').dispatchEvent(new Event('change')); await waitFor(() => way('mkb').options.some((x) => /mkb\.pdf/.test(x.label)), 'the file chosen');
        // A file the app cannot read is told, and nothing is sent before the person has looked (P-1493).
        assert.equal($('[data-ngpsend-found]').textContent, t('ngpsend.document.unread')); await press('send'); await waitFor(() => $('[data-ngpsend-error]'), 'told to look'); assert.equal($('[data-ngpsend-error]').textContent, t('ngpsend.err.sure', { name: 'mkb.pdf' })); assert.equal(w.calls.length, 0);
        $('[data-ngpsend-sure]').checked = true; $('[data-ngpsend-sure]').dispatchEvent(new Event('change'));
        $('[data-ngpsend-provider]').value = '14'; await press('send'); assert.ok($('[data-ngpsend-provider]').error); $('[data-ngpsend-provider]').value = '1494';
        // A no to the list: nothing has left the app.
        await press('send'); await idle('the no'); assert.ok(titles.some((x) => x === t('ngpsend.confirm.title')), shown.concat(logged).join(' | ')); const list = titles.find((x) => x.includes('mkb.pdf')); assert.ok(list && list.includes('https://kommun.example/planbeskrivning.pdf') && list.includes(t('ngpsend.confirm.files')) && !list.includes('bilaga'), String(list)); assert.equal(w.calls.length, 0); assert.equal(await idb.getSetting(key, null), null);
        yes = true; w.ends = ['valideringsfel', 'publicerad']; await press('send'); await waitFor(() => $('[data-ngpsend-status="valideringsfel"]') || $('[data-ngpsend-error]'), 'refused', 30000); await idle('the first'); assert.ok(!$('[data-ngpsend-error]'), String(($('[data-ngpsend-error]') || {}).textContent));
        assert.equal($('[data-ngpsend-report]').getAttribute('data-ngpsend-report'), '1'); assert.ok($('[data-ngpsend-report]').textContent.includes('Vinkel <2>')); assert.equal((await datasets.list('all')).length, count, 'the copy is gone'); assert.deepEqual(['mkb', 'planbeskrivning', 'bilaga'].map((n) => way(n).options[0].label), [t('ngpsend.way.there'), t('ngpsend.way.there'), t('ngpsend.way.keep')], 'two are with the platform'); assert.equal($('[data-ngpsend-next]').getAttribute('data-ngpsend-next'), 'valideringsfel');
        await press('send'); await waitFor(() => $('[data-ngpsend-status="publicerad"]') || $('[data-ngpsend-error]'), 'published', 30000); await idle('the second'); assert.ok(!$('[data-ngpsend-error]')); assert.deepEqual([w.receptions.size, w.resources.size], [1, 2]);
      };
      await D.require('ui/share/ngp-dialog').open(ctx, ds, { place: PLACE, every: 20 }); assert.ok(work && titles.length > 3, shown.join(' | '));
      const kept = await idb.getSetting(key, null); assert.deepEqual([kept.object, kept.status, Object.keys(kept.refs).length], [PLAN, 'publicerad', 2]); const all = JSON.stringify([kept, logged, shown, titles]); assert.ok(!all.includes(KEY) && !all.includes(SECRET) && !all.includes('biljett'), 'no key in what is kept or said');
      const [got] = Array.from(w.receptions.values()); assert.equal(got.got.length, 2); assert.equal(got.got[1].file.features.find((f) => f.properties['feature:typ'] === 'oversiktsplan').properties.objektidentitet, PLAN, 'the copy is the same plan'); assert.equal((await datasets.get(meta.id)).updatedAt, ds.updatedAt, 'the plan is as it was');
    } finally { await done(); await idb.deleteSetting(key); await datasets.remove(meta.id, { quiet: true }); }
  }, 90000);

  test('ngp delivery: a detailed plan is tried against the national requirements before it is sent, and a file with personal data or a writer is warned of (P-1493)', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const plan = D.require('data/plan'); const zip = D.require('platform/storage/zip'); const made = [];
    const part = (o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])); const geo = D.require('data/geo');
    const rect = (x0, x1) => { const p = (x, y) => geo.swerefToWgs84(500000 + x, 6600000 + y); return JSON.stringify({ type: 'Polygon', coordinates: [[p(x0, 0), p(x1, 0), p(x1, 100), p(x0, 100), p(x0, 0)]] }); };
    const planOf = async (name, end, facts = {}) => { const m = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: [part({ objektid: ID(1), objekttyp: 'planomrade', beteckning: 'DP 1', geometrityp: 'Polygon', geometri: rect(0, 200) }), part({ objektid: ID(2), objekttyp: 'anvandning', beteckning: 'B', formulering: 'Hittepåändamål', geometrityp: 'Polygon', geometri: rect(0, end) })],
      meta: { plan: Object.assign({ slag: 'detaljplan', objektid: PLAN, namn: name, kommun: 'Lidköping', kommunkod: '1494', crs: 'EPSG:3006', datumPaborjat: '2024-01-01' }, facts) } }); made.push(m.id); return datasets.get(m.id); };
    const para = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`; const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'; const enc = (x) => new TextEncoder().encode(x);
    const docx = async (text, writer) => new File([await zip.createZip({ '[Content_Types].xml': enc('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      '_rels/.rels': enc('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'), 'word/document.xml': enc(`<?xml version="1.0"?><w:document ${W}><w:body>${para(text)}</w:body></w:document>`), 'docProps/core.xml': enc(`<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>${writer}</dc:creator></cp:coreProperties>`) })], 'bilaga.docx');
    const seen = async (ds, look) => { let got = /** @type {any} */ (null); const ctx = { ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => { got = await look(o.body); return true; } } }, shell: { log() {} }, store: { get: () => ({ datasets: [ds], trash: [] }) }, services: { datasets, files: { pick: async () => [picked] } } }; await D.require('ui/share/ngp-dialog').open(ctx, ds, { place: PLACE }); return got; };
    let picked = /** @type {any} */ (null); const lists = (body) => ['lacks', 'remarks'].map((k) => { const el = body.querySelector(`[data-ngpsend-${k}]`); return el ? el.textContent : ''; });
    try {
      const [stop, remark] = await seen(await planOf('DP med lucka', 120, { status: 'Laga kraft' }), async (body) => { const rest = body.querySelector('[data-ngpsend-untried]'); const words = rest.textContent; assert.ok(['DP-0010', 'DP-0022', 'DP-Krav-0011'].every((id) => words.includes(id)) && !/DP-0002|DP-Krav-0017|DP-Krav-0012/.test(words), 'the requirements the app does not try, one by one, and none for an older plan: ' + words);
        // What is tried only in part says what is left to the person (P-1675).
        const partly = Array.from(rest.querySelectorAll('[data-ngpsend-partly]')); assert.deepEqual(partly.map((x) => x.getAttribute('data-ngpsend-partly')), ['DP-0005', 'DP-0014', 'DP-0017']); assert.ok(partly.every((x) => x.textContent.includes(t('ngpsend.partly.' + x.getAttribute('data-ngpsend-partly')))) && rest.getAttribute('heading') === t('ngpsend.untried.partly'), words); assert.equal(Number(rest.getAttribute('data-ngpsend-untried')), rest.querySelectorAll('li').length); return lists(body); });
      assert.ok(stop.includes('DP-0002') && stop.includes(t('ngpsend.lacks')), 'the gap stops: ' + stop); assert.ok(remark.includes('DP-Krav-0017') && !stop.includes('DP-Krav-0017'), 'the wording is a remark: ' + remark);
      const [whole] = await seen(await planOf('DP utan lucka', 200, { status: 'samråd' }), async (body) => {
        // Not in force: they are not for this plan, and nothing is said of them (P-1696).
        const rest = body.querySelector('[data-ngpsend-untried]'); assert.ok(!rest.querySelector('[data-ngpsend-partly]') && !/DP-0005|DP-0014|DP-0017/.test(rest.textContent) && rest.getAttribute('heading') === t('ngpsend.untried'), rest.textContent); return lists(body); }); assert.ok(!whole.includes('DP-0002'), whole);
      // A status that does not tell: the three are said not to be tried, and why (P-1720); a freely worded one tells.
      await seen(await planOf('DP med oklar status', 200, { status: 'Klar' }), async (body) => { const rest = body.querySelector('[data-ngpsend-untried]'); const note = rest.querySelector('[data-ngpsend-unsure]'); const ids = ['DP-0005', 'DP-0014', 'DP-0017']; assert.equal(note.textContent, t('ngpsend.unsure', { ids: ids.join(', ') })); assert.ok(ids.every((id) => Array.from(rest.querySelectorAll('li')).some((li) => li.textContent.startsWith(id))) && !rest.querySelector('[data-ngpsend-partly]')); return true; });
      await seen(await planOf('DP med fri status', 200, { status: 'Vunnit laga kraft' }), async (body) => { assert.deepEqual([body.querySelectorAll('[data-ngpsend-partly]').length, body.querySelectorAll('[data-ngpsend-unsure]').length], [3, 0]); return true; });
      // The documents of a comprehensive plan.
      const meta = await D.require('io/importers/detaljplan').importFile(new File([JSON.stringify(FILE())], 'op.geojson', { type: 'application/geo+json' }), {}, 'ÖP med bilaga'); made.push(meta.id);
      await seen(await datasets.get(meta.id), async (body) => {
        document.body.appendChild(body);
        try {
          const way = () => Array.from(body.querySelectorAll('[data-ngpsend-way]')).find((x) => x.getAttribute('label') === 'bilaga'); const pick = async (file, sign) => { picked = file; const w = way(); w.value = 'file'; w.dispatchEvent(new Event('change')); await waitFor(() => way() !== w && way().options.some((x) => x.label.includes(file.name)), sign, 30000); };
          await pick(await docx('Ring 070-123 45 67 eller skriv till prov.person@example.se.', 'Prov Person'), 'searched'); const said = body.querySelector('[data-ngpsend-found]').textContent;
          assert.ok(said.includes(t('planweb.papers.personal', { n: '1' })), said); assert.ok(!body.querySelector('[data-ngpsend-sure]').checked); assert.ok(body.querySelector('[data-ngpsend-clean]').textContent.includes(t('wordclean.names', { n: 1 })), 'the writer stays behind');
          const sure = body.querySelector('[data-ngpsend-sure]'); assert.equal(sure.getAttribute('label'), t('ngpsend.document.anyway')); (sure.querySelector('button, input') || sure).click(); assert.ok(sure.checked, 'Skicka filen ändå, by the person\'s own press'); const once = body.querySelector('[data-ngpsend-asis]'); (once.querySelector('button, input') || once).click(); assert.ok(body.querySelector('[data-ngpsend-asis]').checked && body.querySelector('[data-ngpsend-sure]').checked, 'and it stays when the papers are drawn anew');
          await pick(await docx('Planen prövar nya bostäder.', ''), 'a clean one'); assert.ok(!body.querySelector('[data-ngpsend-found]'), 'nothing to look at');
          // What several have written beside the text goes along to the platform, and is told (P-1704).
          await pick(new File([await D.require('tests/fixtures/word-file').marked()], 'bilaga.docx'), 'a marked one'); const beside = () => body.querySelector('[data-ngpsend-clean]').textContent; assert.ok(beside().includes(t('wordclean.comments', { n: 1 })) && beside() === t('ngpsend.document.cleaned', { what: beside().split(': ')[1].replace(/\.$/, '') }), beside()); assert.ok(!body.querySelector('[data-ngpsend-found]'), 'a cleaned copy has nothing more to be sure of');
          const asis = body.querySelector('[data-ngpsend-asis]'); asis.checked = true; asis.dispatchEvent(new Event('change')); assert.ok(body.querySelector('[data-ngpsend-asis]').checked && beside().startsWith('Originalet skickas'), beside());
          await pick(new File([await D.require('tests/fixtures/word-file').marked((p) => { p['word/vbaProject.bin'] = 'x'; })], 'bilaga.docx'), 'one that cannot be cleaned'); assert.ok(!body.querySelector('[data-ngpsend-clean]') && body.querySelector('[data-ngpsend-found]').textContent.includes(t('review.words.stays', { name: 'bilaga.docx' })) && !body.querySelector('[data-ngpsend-sure]').checked);
        } finally { body.remove(); }
      });
    } finally { for (const id of made) await datasets.remove(id, { quiet: true }); }
  }, 90000);

  test('ngp delivery: a detailed plan\'s file names the municipality and closes its bodies, and the dialog finds again what broke off (P-3369)', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const plan = D.require('data/plan'); const geo = D.require('data/geo'); const idb = D.require('platform/storage/idb'); const ngp = D.require('api/ngp-delivery'); const made = []; const w = platform(); keyIn();
    const part = (o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])); const p = (x, y) => geo.swerefToWgs84(380000 + x, 6480000 + y); const box = JSON.stringify({ type: 'Polygon', coordinates: [[p(0, 0), p(100, 0), p(100, 100), p(0, 100), p(0, 0)]] });
    try {
      const meta = await D.require('data/dataset-files').createDataset({ name: 'DP utan identitet', kind: 'plan', columns: plan.DP_COLUMNS, rows: [part({ objekttyp: 'planomrade', beteckning: 'DP 1', geometrityp: 'Polygon', geometri: box }), part({ objektid: ID(2), objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometrityp: 'Polygon', geometri: box, underkant: 10, overkant: 20 })],
        meta: { plan: { slag: 'detaljplan', namn: 'Sjön', syfte: 'Prov', status: 'samråd', kommun: '', kommunkod: '1494', crs: 'EPSG:3006', handlingar: [{ roll: 'planbeskrivning', namn: 'Beskrivning utan adress' }] } } }); made.push(meta.id); const ds = await datasets.get(meta.id);
      const file = await D.require('io/exporters/detaljplan').build(ds.id); assert.equal(file.features[0].properties.kommun, 'Lidköping'); assert.deepEqual(faultsOf(file), []);
      // Every edge of a closed body is shared by two of its faces.
      const body = file.features[1].properties.bestammelsegeometri[0].geometri; const edges = new Map(); for (const face of body.position.coordinates) for (const ring of face) ring.slice(1).forEach((b, i) => { const k = [ring[i].join(), b.join()].sort().join('|'); edges.set(k, (edges.get(k) || 0) + 1); }); assert.deepEqual([body.typ, body.position.coordinates.length, Array.from(new Set(edges.values()))], ['kropp', 6, [2]]);
      const back = await D.require('io/importers/detaljplan').read(JSON.stringify(file)); assert.deepEqual([back.plan.kommun, back.plan.kommunkod], ['Lidköping', '1494']);
      // The dialog: the same identity each time it is opened, the document without an address told of, and a delivery nobody heard the end of is asked after.
      const ctx = (look) => ({ ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => { document.body.appendChild(o.body); try { await look(o.body); } finally { o.body.remove(); } return true; } } }, shell: { log() {} }, store: { get: () => ({ datasets: [ds], trash: [] }) }, services: { datasets, files: {} } }); const dialog = D.require('ui/share/ngp-dialog'); const ids = [];
      for (let i = 0; i < 2; i++) await dialog.open(ctx(async (b) => { ids.push(b.getAttribute('data-ngpsend')); assert.ok(b.querySelector('[data-ngpsend-left]').textContent.includes('Beskrivning utan adress')); }), ds, { place: PLACE }); assert.ok(ids[0] && ids[0] === ids[1], ids.join(' '));
      let kept = /** @type {any} */ (null); const sent = JSON.parse(JSON.stringify(file)); sent.features[0].properties.objektidentitet = ids[0]; await ngp.send({ place: PLACE, file: sent, provider: '1494', keep: (d) => { kept = d; } }); await idb.setSetting('ngp-delivery.' + ids[0], Object.assign({}, kept, { sent: false, status: '', unsure: true }));
      await dialog.open(ctx(async (b) => { assert.equal(b.querySelector('[data-ngpsend-next]').textContent, t('ngpsend.next.unsure')); const check = await waitFor(() => b.querySelector('[data-ngpsend-check] button'), 'Get the status'); check.click(); await waitFor(() => b.querySelector('[data-ngpsend-next="mottagen"]'), 'it is there'); (await waitFor(() => b.querySelector('[data-ngpsend-check] button:not([disabled])'), 'again')).click(); await waitFor(() => b.querySelector('[data-ngpsend-status="publicerad"]'), 'published'); }), ds, { place: PLACE, every: 20 });
      const last = await idb.getSetting('ngp-delivery.' + ids[0], null); assert.deepEqual([last.status, last.unsure, w.receptions.size], ['publicerad', false, 1]); await idb.deleteSetting('ngp-delivery.' + ids[0]); await idb.deleteSetting('ngp-identity.' + ds.id);
    } finally { await done(); for (const id of made) await datasets.remove(id, { quiet: true }); }
  }, 90000);

  test('ngp delivery: a Swedish plan has its way there in Dela, and nothing is asked of the network when it is opened', async (assert) => {
    await load(); const { t } = D.require('ui/i18n'); const p = await D.require('tests/person').start(); let meta = /** @type {any} */ (null);
    try {
      meta = await D.require('io/importers/detaljplan').importFile(new File([JSON.stringify(FILE())], 'op.geojson', { type: 'application/geo+json' }), {}, 'ÖP i Dela'); await waitFor(() => p.shell.store.get().selectedId === meta.id, 'the plan chosen'); p.shell.store.set({ delaTab: 'publish' }); await p.mode('dela');
      await D.require('tests/person').publishAs(p.root, 'ngp', 'ÖP i Dela'); await p.press(`[data-ngpsend-open="${meta.id}"]`, 'the way there', 20000); const trial = await waitFor(() => document.querySelector('dialog[open] [data-ngpsend-trial]'), 'the dialog', 20000); assert.equal(trial.textContent, t('ngpsend.trial')); const body = /** @type {Element} */ (trial.closest('[data-ngpsend]')); assert.ok(body.querySelector('.dm-auth-panel').textContent.includes(t('ngpsend.key.help')));
      assert.ok(await waitFor(() => body.querySelector('[data-ngpsend-send] button[disabled]'), 'no key, no sending')); assert.equal(p.asked.length, 0); /** @type {any} */ (body.closest('dialog')).close();
    } finally { await p.leave(); if (meta) await datasets.remove(meta.id, { quiet: true }); }
  }, 90000);
})();
