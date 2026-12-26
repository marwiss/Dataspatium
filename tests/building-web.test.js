// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building as a website (P-1474–P-1477): the scene written and read back, what each choice lets through and that what is left out is in
 * no file (docgen/building-web), the drawings with their parts, the page and its script in a frame, and the dialog in Dela → Publicera
 * with the review first, which stops a model marked sensitive (ui/share/building-web). Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const { house } = D.require('tests/house-fixture');
  const load = () => D.ensure(['byggwebb', 'dela'], () => null); const dec = (b) => new TextDecoder().decode(b); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); }); const made = /** @type {string[]} */ ([]);
  const until = async (what, fn) => { for (let i = 0; i < 200; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error('waited for ' + what); };
  /** A house with a table, an alarm, a wall's own facts, some of which tell of a person or a lock, and a name that is markup. */
  function text() {
    const { text: own, ids } = house({ furniture: [['Hemligt bord', 0, [1, 3, 0], [2, 4, 0.8], 'TABLE'], ['Inbrottslarm', 0, [6, 4, 2], [6.2, 4.2, 2.2], 'SIREN', 'IFCALARM'], ['Tak', 1, [-0.2, -0.2, 5.8], [8.2, 5.2, 6], 'FLAT_ROOF', 'IFCROOF']] }); const wall = ids['Vagg S1']; let n = 90000; const lines = []; const add = (s) => { lines.push(`#${++n}=${s};`); return '#' + n; };
    const set = (name, values, k) => { const props = values.map(([a, b]) => add(`IFCPROPERTYSINGLEVALUE('${a}',$,IFCLABEL('${b}'),$)`)); add(`IFCRELDEFINESBYPROPERTIES('0Webben000000000000${k}00',$,$,$,(#${wall}),${add(`IFCPROPERTYSET('0Webben000000000000${k}01',$,'${name}',$,(${props.join(',')}))`)})`); };
    set('Pset_WallCommon', [['FireRating', 'EI 60'], ['Reference', '<img src=x onerror=alert(1)>']], 1); set('Egna uppgifter', [['Owner', 'Test Testsson'], ['Kontakt', 'ring 070-123 45 67'], ['Anteckning', 'mejla prov@example.invalid'], ['Lock type', 'Hemligt cylinder']], 2);
    return own.replace(`'Vagg S1'`, `'Vagg <b>S1</b>'`).replace(/\nENDSEC;\nEND-ISO/, '\n' + lines.join('\n') + '\nENDSEC;\nEND-ISO');
  }
  const model = async (name = 'Huset') => { const ds = await D.require('io/import').run(new File([text()], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return datasets.get(ds.id); };
  const clean = async () => { for (const id of made.splice(0)) await datasets.remove(id).catch(() => {}); };
  /** Every text of the package as one. */
  const everything = (site) => Object.entries(site.entries).filter(([k]) => /\.(html|js|css|txt|json)$/.test(k) && !/^(three|qr)\.js$/.test(k)).map(([, v]) => dec(v)).join('\n');
  const dataOf = (site) => JSON.parse(dec(site.entries['modell.js']).replace(/^window\.dmBuilding = /, '').replace(/;\s*$/, ''));

  test('building web: a scene written as text is read back to the same bodies, and a line finds the nearest', async (assert) => {
    await load(); const scenes = D.require('docgen/web-scene'); const box = (x, z) => { const p = []; for (const k of [0, 1]) for (const j of [0, 1]) for (const i of [0, 1]) p.push(x + i, j, z + k); return { colour: [0.5, 0.5, 0.5, 1], pos: Float32Array.from(p), index: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) }; };
    const data = await scenes.encode([{ pieces: [box(0, 0)] }, { pieces: [box(3, 0), box(3, 2)] }]); assert.deepEqual([data.size, data.triangles], [2, 36]);
    const el = document.createElement('div'); const v = scenes.viewer(null, data, el, { mark: '#f00', pick() {}, still: () => true, label: 'x' }); assert.equal(await v.ready, false, 'no picture without three.js, and the rest works'); assert.deepEqual(Array.from(v.boxOf([1])).map((x) => Math.round(x * 100) / 100), [3, 0, 0, 4, 1, 3]);
    assert.equal(v.ray([-5, 0.5, 0.5], [1, 0, 0]), 0); v.hide((i) => i === 0); assert.equal(v.ray([-5, 0.5, 0.5], [1, 0, 0]), 1); assert.equal(v.ray([-5, 0.5, 0.5], [1, 0, 0], true), 0, 'also what is hidden, when asked'); assert.equal(v.ray([-5, 5, 0.5], [1, 0, 0]), null); v.mark([0, 1]); assert.deepEqual(v.marked, [0, 1], 'several at once'); v.mark(1); assert.deepEqual(v.marked, [1]); v.mark(null); assert.deepEqual(v.marked, []);
    const T = await scenes.three(); assert.ok(T.startsWith('/*! three.js') && !/^\s*(import|export)[\s{]/m.test(T), 'a classic script');
  }, 60000);

  test('building web: a picture drawn beside the canvas, for a machine that is slow at it, is the same as one drawn on it (P-1682)', async (assert) => {
    await load(); const scenes = D.require('docgen/web-scene'); const win = /** @type {any} */ (window); const was = win.dmThree; const viewers = /** @type {any[]} */ ([]); const hosts = /** @type {any[]} */ ([]);
    const url = URL.createObjectURL(new Blob([await scenes.three()], { type: 'text/javascript' })); const script = document.createElement('script'); await new Promise((done, bad) => { script.onload = done; script.onerror = bad; script.src = url; document.head.appendChild(script); }); URL.revokeObjectURL(url);
    try {
      const box = (x, colour) => { const p = []; for (const k of [0, 1]) for (const j of [0, 1]) for (const i of [0, 1]) p.push(x + i, j, k); return { colour, pos: Float32Array.from(p), index: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) }; };
      const data = await scenes.encode([{ pieces: [box(0, [0.8, 0.3, 0.2, 1])] }, { pieces: [box(2, [0.2, 0.4, 0.8, 0.4])] }]);
      /** A viewer and its latest picture, read as it is laid on the canvas. */
      const open = async (aside) => {
        const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:0; top:0; width:300px; height:200px;'; document.body.appendChild(el); hosts.push(el); let last = /** @type {any} */ (null); let count = 0;
        const shown = (canvas) => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = /** @type {any} */ (c.getContext('2d', { willReadFrequently: true })); g.drawImage(canvas, 0, 0); last = g.getImageData(0, 0, c.width, c.height); const gl = canvas.getContext('webgl2'); last.samples = gl.getParameter(gl.SAMPLES); count++; };
        const v = scenes.viewer(win.dmThree, data, el, { mark: '#e8590c', pick() {}, still: () => true, label: 'x', aside, shown }); viewers.push(v); if (!(await v.ready)) return null; await until('the first picture', () => count > 0);
        return { v, el, next: async (work) => { const from = count; work(); await until('the next picture', () => count > from); await wait(200); return last; } };
      };
      const one = await open(false); if (!one) return 'no WebGL here'; const two = /** @type {any} */ (await open(true));
      // Two browsers' smoothings of the same edge differ, and so may the canvas's and that of the picture beside it: there a point stands, as solid as it is,
      // between its neighbours in the other picture. A surface in another colour, or something moved, has points that do not, or its middle elsewhere.
      const told = /** @type {string[]} */ ([]); const solid = (p, i, k) => (k === 3 ? p.data[i + 3] : (p.data[i + k] * p.data[i + 3]) / 255);
      const within = (p, q, x, y) => {
        const i = (y * p.width + x) * 4; for (let k = 0; k < 4; k++) {
          let lo = 255; let hi = 0; for (let v = Math.max(0, y - 1); v <= Math.min(q.height - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(q.width - 1, x + 1); u++) { const s = solid(q, (v * q.width + u) * 4, k); lo = Math.min(lo, s); hi = Math.max(hi, s); }
          const own = solid(p, i, k); if (own < lo - 6 || own > hi + 6) return false;
        } return true;
      };
      const middle = (p) => { let n = 0; let x = 0; let y = 0; for (let i = 0; i < p.data.length; i += 4) { const s = p.data[i + 3]; n += s; x += s * ((i / 4) % p.width); y += s * Math.floor(i / 4 / p.width); } return [x / n, y / n]; };
      const same = async (words, work) => {
        const a = await one.next(() => work(one)); const b = await two.next(() => work(two)); assert.deepEqual([b.width, b.height], [a.width, a.height], words); let ink = 0; let edges = 0; const wrong = /** @type {string[]} */ ([]);
        for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
          const i = (y * a.width + x) * 4; if (a.data[i + 3]) ink++; if (![0, 1, 2, 3].some((k) => Math.abs(solid(a, i, k) - solid(b, i, k)) > 6)) continue;
          if (within(a, b, x, y) || within(b, a, x, y)) edges++; else wrong.push(`${x},${y}: ${Array.from(a.data.slice(i, i + 4))} / ${Array.from(b.data.slice(i, i + 4))}`);
        }
        const [p, q] = [middle(a), middle(b)]; const line = `${words}: ${ink} points, ${edges} smoothed otherwise, ${wrong.length} wrong, the middle ${Math.hypot(p[0] - q[0], p[1] - q[1]).toFixed(2)} away, ${a.samples} and ${b.samples} samples`; told.push(line);
        assert.ok(ink > 500, line); assert.ok(wrong.length < ink * 0.002 && Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.25, line + ' ' + wrong.filter((_x, k) => k % Math.ceil(wrong.length / 8) === 0).join('; '));
      };
      await same('as it opens', (x) => x.v.render()); await same('one marked', (x) => x.v.mark(0)); await same('one hidden', (x) => x.v.hide((i) => i === 1)); await same('cut', (x) => x.v.section({ axis: 2, at: 0.5, sign: 1 })); await same('another size', (x) => { x.el.style.width = '420px'; });
      return told.join('; ');
    } finally { for (const v of viewers) v.dispose(); for (const el of hosts) el.remove(); script.remove(); if (was) win.dmThree = was; else delete win.dmThree; await clean(); }
  }, 60000);

  test('building web: only the outside is the default, and what is left out is in no file', async (assert) => {
    await load(); const web = D.require('docgen/building-web');
    try {
      const m = await web.gather((await model()).id); const s = web.defaults(m); assert.deepEqual([s.scope, s.rooms, s.persons, s.guard, s.ifcFile, s.sets], ['outside', false, false, false, false, null]); s.lang = 'sv';
      const c = await web.choose(m, s); const names = c.parts.map((p) => p.name); assert.ok(names.includes('Vagg <b>S1</b>') && names.includes('Entre'), names.join(', ')); assert.ok(!names.some((x) => /Innervagg|Dorr|Hall|Rum|bord|larm|Steg/i.test(x)), names.join(', '));
      const wall = c.parts.find((p) => p.name === 'Vagg N1'); assert.ok(wall.pieces.reduce((n, x) => n + x.index.length / 3, 0) < 12, 'the inside of a wall is not there either'); assert.ok(c.parts.every((p) => p.pieces.every((x) => x.colour[3] === 1)), 'nothing to look through');
      const site = await web.build(c, m); const all = everything(site); assert.ok(!/Innervagg|Dorr|Hall 1|Rum 1|Hemligt|Inbrott|Testsson|070-123|prov@|EI 60|IFCWALL/.test(all), (all.match(/.{40}(Innervagg|Dorr|Hall 1|Rum 1|Hemligt|Inbrott|Testsson|070-123|prov@|EI 60|IFCWALL).{20}/) || [''])[0]); assert.ok(!Object.keys(site.entries).some((x) => x.endsWith('.ifc')));
      const data = dataOf(site); assert.equal(data.drawings.length, 4, 'elevations only'); assert.ok(data.drawings.every((d) => d.key.startsWith('fasad-'))); assert.ok(!dec(site.entries['index.html']).includes('id="snittval"'), 'nothing to cut into');
      assert.deepEqual([site.list.kind, site.list.index, site.list.hosts, site.list.version.stage], ['byggnad', false, [], 'draft']); assert.deepEqual(await D.require('docgen/web-package').check(await D.require('platform/storage/zip').readZip(site.blob)), []); assert.ok(site.blob.size < 2e6, 'small: ' + site.blob.size);
      let stopped = ''; try { await web.build(Object.assign({}, c, { settings: Object.assign({}, c.settings, { heading: '' }) }), m); } catch (err) { stopped = err.message; } assert.equal(stopped, D.t('byggweb.fault.heading'));
    } finally { await clean(); }
  }, 180000);

  test('building web: a building permit shows the building and its rooms by choice, the whole building everything but what tells of persons and locks', async (assert) => {
    await load(); const web = D.require('docgen/building-web');
    try {
      const m = await web.gather((await model()).id); const s = Object.assign(web.defaults(m), { lang: 'sv', scope: 'permit' }); const permit = await web.choose(m, s); const names = (c) => c.parts.map((p) => p.name);
      assert.ok(names(permit).includes('Innervagg 1') && !names(permit).some((x) => /Hall|bord|larm/.test(x)), names(permit).join(', ')); const wall = (c) => { const p = c.parts.find((x) => x.name.startsWith('Vagg <b>')); return p.sets.map((i) => c.sets[i]); };
      assert.deepEqual(wall(permit).map((x) => x[0]), ['Pset_WallCommon']); assert.ok(permit.left >= 2, 'what is left out is counted');
      const rooms = await web.choose(m, Object.assign({}, s, { rooms: true })); const hall = rooms.parts.find((p) => p.name === 'Hall 1'); assert.ok(hall && hall.room); assert.deepEqual(hall.facts[0], ['Area', '20,0 m²']);
      const site = await web.build(rooms, m); const data = dataOf(site); const keys = data.drawings.map((d) => d.key); assert.ok(['plan-plan-1', 'plan-plan-2', 'sektion-a', 'sektion-b'].every((k) => keys.includes(k)) && keys.length === 8, keys.join(', ')); assert.ok(!/Hemligt bord|Inbrott/.test(everything(site)));
      const doc = new DOMParser().parseFromString(dec(site.entries['index.html']), 'text/html'); const plan = doc.getElementById('ritning/plan-plan-1'); const at = (name) => data.parts.findIndex((p) => p[1] === name); assert.ok(plan.querySelector(`[data-del="${at('Innervagg 1')}"] .snitt`) && !plan.querySelector(`[data-del="${at('Innervagg 2')}"] .snitt`), 'the plan is cut through its own storey'); assert.ok(plan.querySelector(`[data-del="${at('Hall 1')}"] text`).textContent.includes('Hall 1'));
      const whole = await web.choose(m, Object.assign({}, s, { scope: 'whole', ifcFile: true })); assert.ok(names(whole).includes('Hemligt bord') && !names(whole).includes('Inbrottslarm') && !names(whole).includes('Hall 1')); const facts = JSON.stringify(wall(whole)); assert.ok(facts.includes('Anteckning') && !/Testsson|070-123|cylinder/.test(facts) && whole.held >= 3, facts);
      const open = await web.choose(m, Object.assign({}, s, { scope: 'whole', guard: true, persons: true })); assert.ok(names(open).includes('Inbrottslarm') && /Testsson/.test(JSON.stringify(wall(open))) && /cylinder/.test(JSON.stringify(wall(open))), 'by a choice of its own');
      const file = new TextEncoder().encode('ISO-10303-21;'); assert.ok(Object.keys((await web.build(whole, m, { ifc: file })).entries).some((x) => x.startsWith('data/') && x.endsWith('.ifc'))); web.change(whole, new Map([['mejla prov@example.invalid', '[***]']]));
      const masked = await web.build(whole, m, { ifc: file }); assert.ok(!Object.keys(masked.entries).some((x) => x.endsWith('.ifc')), 'no file with what is masked in the text'); assert.ok(!/prov@/.test(everything(masked)) && everything(masked).includes('[***]'));
    } finally { await clean(); }
  }, 240000);

  test('building web: names and properties that may point out a person or a lock are told, and what is chosen to be hidden is in no file', async (assert) => {
    await load(); const web = D.require('docgen/building-web'); const hints = D.require('docgen/building-web-hints');
    for (const x of ['Annas rum', "Anna's room", 'Jens kontor', 'Rum Anna', 'Sovrum - Lisa', 'Familjen Test', 'Testsson']) assert.equal(hints.why(x), 'person', x);
    for (const x of ['Kassaskåp', 'Vapenskåp', 'Serverrum', 'Dörrlås', 'Gun safe']) assert.equal(hints.why(x), 'guard', x);
    for (const x of ['Barnens rum', 'Gästernas sovrum', 'Hall 1', 'Rum 1', 'Sovrum norr', 'Innervagg 1', 'Blåsprofil', 'Klassrum', 'Guardrail', 'Nyckeltal', 'Family Room', 'EI 60', '']) assert.equal(hints.why(x), '', x);
    try {
      const own = text().replaceAll("'Hall 1'", "'Annas rum'").replace("'Hemligt bord'", "'Kassaskåp'").replace("IFCPROPERTYSINGLEVALUE('Anteckning',$,IFCLABEL('mejla prov@example.invalid')", "IFCPROPERTYSINGLEVALUE('Brukare',$,IFCLABEL('Prov Provsson')"); const ds = await D.require('io/import').run(new File([own], 'h.ifc'), { format: 'model' }, null, 'Huset'); made.push(ds.id);
      const m = await web.gather(ds.id); const c = await web.choose(m, Object.assign(web.defaults(m), { lang: 'sv', scope: 'whole', rooms: true, ifcFile: true })); const found = hints.of(c); assert.deepEqual(found.map((x) => [x.kind, x.why, x.what, x.values.join()]), [['name', 'person', 'Annas rum', ''], ['name', 'guard', 'Kassaskåp', ''], ['fact', 'person', 'Brukare', 'Prov Provsson']]);
      hints.hide(c, new Set(found.map((x) => x.id))); const site = await web.build(c, m, { ifc: new Uint8Array(4) }); assert.ok(!/Annas rum|Kassaskåp|Brukare|Provsson/.test(everything(site)) && !Object.keys(site.entries).some((x) => x.endsWith('.ifc')), 'in no file'); assert.ok(c.rooms.some((x) => x.name === 'Rum') && c.parts.some((x) => x.name === 'Möbler'), 'called by their kind');
    } finally { await clean(); }
  }, 180000);

  test('building web: nothing of the model is markup, the page runs only its own files and is read without 3D or script', async (assert) => {
    await load(); const web = D.require('docgen/building-web');
    try {
      const m = await web.gather((await model()).id); const s = Object.assign(web.defaults(m), { lang: 'sv', scope: 'permit', stage: 'permit', day: '2026-12-23', heading: 'Huset </title><script>alert(1)</script>', publisher: 'Arkitekten', contact: 'info@example.invalid' }); const site = await web.build(await web.choose(m, s), m); const html = dec(site.entries['index.html']);
      assert.ok(html.includes('Vagg &lt;b&gt;S1&lt;/b&gt;') && !/<b>S1|<script>alert|<img src=x/.test(html)); const doc = new DOMParser().parseFromString(html, 'text/html');
      assert.deepEqual(Array.from(doc.scripts).map((x) => [x.getAttribute('src'), x.textContent]), [['three.js', ''], ['qr.js', ''], ['modell.js', ''], ['sida.js', '']]); assert.ok(!doc.querySelector('form, [style], style, iframe') && !Array.from(doc.querySelectorAll('*')).some((e) => Array.from(e.attributes).some((a) => /^on/i.test(a.name))), 'nothing inline');
      const policy = doc.querySelector('meta[http-equiv]').getAttribute('content'); assert.ok(policy.startsWith("default-src 'none'; script-src 'self' file:; style-src 'self' file:; img-src 'self' file: data: blob:;") && !/https?:/.test(policy), policy); assert.ok(doc.querySelector('meta[name="robots"]').getAttribute('content') === 'noindex');
      assert.ok(doc.getElementById('skede').textContent.includes('Bygglovshandling') && doc.getElementById('skede').textContent.includes('2026-12-23')); assert.equal(doc.documentElement.lang, 'sv'); const listed = Array.from(doc.querySelectorAll('.vaning li a')).map((a) => a.textContent); assert.ok(listed.includes('Innervagg 1') && listed.includes('Platta'), 'the list without script');
      assert.ok(dec(site.entries['sida.js']).startsWith('/* SPDX-License-Identifier: CC-BY-4.0') && dec(site.entries['licenser.txt']).includes('Kazuhiko Arase')); const data = dataOf(site); assert.ok(Math.max(...data.surfaces.pieces.map(Math.abs)) < 1e5, 'places near the origin, in millimetres');
    } finally { await clean(); }
  }, 180000);

  test('building web: made in the German app the page is in German', async (assert) => {
    await load(); const web = D.require('docgen/building-web'); const i18n = D.require('ui/i18n'); const before = i18n.language(); await i18n.loadLanguage('de'); i18n.setLanguage('de', { persist: false });
    try {
      const m = await web.gather((await model()).id); const s = Object.assign(web.defaults(m), { scope: 'permit', stage: 'permit', day: '2026-12-23', heading: 'Haus' }); assert.equal(s.lang, 'de'); const site = await web.build(await web.choose(m, s), m);
      const doc = new DOMParser().parseFromString(dec(site.entries['index.html']), 'text/html'); assert.equal(doc.documentElement.lang, 'de'); assert.ok(doc.getElementById('skede').textContent.includes('Bauantragsunterlage') && doc.querySelector('#ritningar h2').textContent === 'Zeichnungen' && doc.querySelector('#delar h2').textContent === 'Die Teile des Gebäudes', doc.body.textContent.slice(0, 300));
      const data = dataOf(site); assert.equal(data.lang, 'de'); assert.ok(data.kinds.some((k) => k.label === 'Wände'), JSON.stringify(data.kinds));
    } finally { i18n.setLanguage(before, { persist: false }); await clean(); }
  }, 180000);

  /** The page in a frame, its own files put in as the browser would have fetched them. */
  const opened = async (/** @type {any[]} */ frames, site, hash = '') => {
    const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed; left:0; top:0; width:1200px; height:800px; opacity:0.01; pointer-events:none;'; frames.push(frame);
    frame.srcdoc = dec(site.entries['index.html']).replace(/<meta http-equiv[^>]*>/, '').replace(/<script defer[^>]*><\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${dec(site.entries['stil.css'])}</style>`);
    document.body.appendChild(frame); await new Promise((done) => { frame.onload = done; }); const win = /** @type {any} */ (frame.contentWindow); const doc = /** @type {Document} */ (frame.contentDocument); if (hash) { win.location.hash = hash; await wait(50); }
    for (const name of ['three.js', 'qr.js', 'modell.js', 'sida.js']) { const url = URL.createObjectURL(new Blob([site.entries[name]], { type: 'text/javascript' })); await new Promise((done, bad) => { const x = doc.createElement('script'); x.onload = done; x.onerror = () => bad(new Error(name)); x.src = url; doc.head.appendChild(x); }); URL.revokeObjectURL(url); }
    const drawn = await win.dmPage.ready; await wait(50); return { win, doc, drawn, page: win.dmPage, $: (sel) => /** @type {any} */ (doc.querySelector(sel)), id: (x) => /** @type {any} */ (doc.getElementById(x)) };
  };

  test('building web: names that are markup, also one that ends the noscript, stay text when a drawing is drawn, on screen and on paper (P-1755)', async (assert) => {
    await load(); const web = D.require('docgen/building-web'); const frames = [];
    try {
      const bad = (n) => `</text></svg></noscript></details><img src=x onerror="window.dmBad=${n}"><script>window.dmBad=${n}</script>`; const own = text().replaceAll("'Hall 1'", `'${bad(1)}'`).replaceAll("'Plan 1'", `'${bad(2)}'`); assert.ok(own.includes(bad(1)) && own.includes(bad(2)));
      const ds = await D.require('io/import').run(new File([own], 'markup.ifc'), { format: 'model' }, null, 'Huset'); made.push(ds.id); const m = await web.gather(ds.id); const site = await web.build(await web.choose(m, Object.assign(web.defaults(m), { lang: 'sv', scope: 'permit', rooms: true })), m);
      const drawing = dataOf(site).drawings.find((d) => d.title.includes(bad(2))); assert.ok(drawing, 'the plan is called by its storey');
      /** Nothing of the names has become an element, and nothing has run. */
      const still = (x, when) => { assert.equal(x.win.dmBad, undefined, when + ': nothing has run'); assert.equal(Array.from(x.doc.querySelectorAll('[onerror], .ritning img, .ritning script, .ritning foreignObject')).length, 0, when + ': no element'); };
      const told = (x) => Array.from(x.doc.querySelectorAll('.ritning svg text'), (e) => e.textContent).filter((words) => words.includes(bad(1))).length;
      const x = await opened(frames, site); still(x, 'opened'); assert.equal(x.doc.querySelectorAll('.ritning noscript').length, x.doc.querySelectorAll('.ritning').length, 'each drawing whole in its own');
      x.page.go('#ritning/' + encodeURIComponent(drawing.key)); await wait(200); assert.equal(told(x), 1, 'the name is read in the drawing'); assert.equal(x.doc.querySelectorAll('.ritning svg').length, 1); still(x, 'on screen');
      const y = await opened(frames, site); y.win.dispatchEvent(new Event('beforeprint')); await wait(200); assert.equal(y.doc.querySelectorAll('.ritning svg').length, y.doc.querySelectorAll('.ritning').length); assert.equal(told(y), 1); still(y, 'on paper'); y.win.dispatchEvent(new Event('afterprint'));
      // Without scripts, as another reader of the page has it.
      const doc = new DOMParser().parseFromString(dec(site.entries['index.html']), 'text/html'); assert.equal(doc.querySelectorAll('[onerror], .ritning img, .ritning script').length, 0); assert.equal(doc.querySelectorAll('.ritning noscript > svg').length, doc.querySelectorAll('.ritning').length);
    } finally { frames.forEach((f) => f.remove()); await clean(); }
  }, 180000);

  test('building web: in a browser a part is chosen in the list, in 3D and in a drawing, storeys are hidden, a cut is moved, and an address holds', async (assert) => {
    await load(); const web = D.require('docgen/building-web'); const frames = [];
    const open = (site, hash = '') => opened(frames, site, hash);
    try {
      const m = await web.gather((await model()).id); const s = Object.assign(web.defaults(m), { lang: 'sv', scope: 'permit', rooms: true }); const site = await web.build(await web.choose(m, s), m, { before: { '0Borta': ['Gamla dörren', 'Förslag 2026-01-01', 'https://hus.example/forslag/'] }, address: 'https://hus.example/bygglov/' }); const data = dataOf(site); const at = (name) => data.parts.findIndex((p) => p[1] === name); const guid = (name) => data.parts[at(name)][0];
      const x = await open(site); const V = x.page.viewer; if (x.drawn) assert.ok(x.$('#kartyta canvas').width > 0, 'a picture');
      // From the list to the facts, the drawings and 3D.
      x.$(`a[href="#del/${encodeURIComponent(guid('Innervagg 1'))}"]`).click(); assert.equal(x.page.chosen, at('Innervagg 1')); assert.deepEqual(V.marked, [at('Innervagg 1')]); assert.equal(x.$('#valt h2').textContent, 'Innervagg 1'); assert.ok(x.$('#valt').textContent.includes('Plan 1') && x.$('#valt').textContent.includes('Väggar')); assert.ok(x.$('.ritning noscript') && !x.$('.ritning svg'), 'the drawings not drawn yet'); const inDrawing = x.$('#valt a[href="#ritning/plan-plan-1"]'); assert.ok(inDrawing, 'still told where it is drawn'); x.id('ritning/plan-plan-1').open = true; await until('the drawing', () => x.$('.ritning .vald .snitt')); assert.equal(x.doc.querySelectorAll('.ritning svg').length, 1, 'only the one that was unfolded'); assert.ok(x.$('#valt a[href="#ritning/plan-plan-1"]')); x.id('ritning/plan-plan-1').open = false; assert.ok(x.$('#platssvar').textContent.includes('Innervagg 1'), 'told aloud');
      // A storey turned off, and a link that turns it on again.
      const second = x.$('[data-vaning="1"]'); second.checked = false; second.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(V.hidden(at('Innervagg 2')) && !V.hidden(at('Innervagg 1'))); x.page.go('#del/' + encodeURIComponent(guid('Innervagg 2'))); assert.ok(second.checked && !V.hidden(at('Innervagg 2')) && x.page.chosen === at('Innervagg 2'));
      x.$('[data-bara="0"]').click(); assert.ok(V.hidden(at('Innervagg 2')) && !V.hidden(at('Hall 1'))); x.$('[data-allt]').click(); assert.ok(!V.hidden(at('Innervagg 2')));
      // The cut, and the view as an address: read back it is the same.
      const way = x.id('snittval'); x.id('snitt').open = true; assert.ok(way.getBoundingClientRect().height >= 43.5, 'a finger high, in Safari too: ' + way.getBoundingClientRect().height); way.value = '2'; way.dispatchEvent(new Event('change')); assert.ok(Math.abs(V.cut.at - (data.levels[0].floor + 1.2)) < 0.02 && V.cut.sign === 1); assert.ok(x.id('snittsvar').textContent.includes('1,2 m')); x.id('snittlage').value = '900'; x.id('snittlage').dispatchEvent(new Event('input')); const cut = Object.assign({}, V.cut); const roofs = x.$('[data-slag="0"]'); roofs.checked = false; roofs.dispatchEvent(new Event('change', { bubbles: true }));
      const view = x.page.view(); assert.ok(/^#vy\//.test(view) && view.includes('t=Ifc')); x.$('[data-allt]').click(); assert.equal(V.cut, null); x.page.go(view); assert.ok(Math.abs(V.cut.at - cut.at) < 0.02 && !roofs.checked); x.id('vand').click(); assert.equal(V.cut.sign, -1); x.$('[data-allt]').click();
      // A press in a drawing finds the part in 3D: what is cut by its surface, what lies under by the line of sight.
      x.page.go('#ritning/plan-plan-1'); const drawing = x.id('ritning/plan-plan-1'); assert.ok(drawing.open); const cutWall = drawing.querySelector(`[data-del="${at('Vagg N1')}"] .snitt`); cutWall.dispatchEvent(new MouseEvent('click', { bubbles: true })); assert.equal(x.page.chosen, at('Vagg N1'));
      const svg = drawing.querySelector('svg'); const ctm = svg.getScreenCTM(); const d = data.drawings.find((q) => q.key === 'plan-plan-1'); const box = V.boxOf([at('Hall 1')]); const mid = [(box[0] + box[3]) / 2 - 1, (box[1] + box[4]) / 2]; const u = mid[0] * d.place[1][0] + mid[1] * d.place[1][1]; const v = mid[0] * d.place[2][0] + mid[1] * d.place[2][1]; const p = new DOMPoint(u * 1000, v * -1000).matrixTransform(ctm);
      svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: p.x, clientY: p.y })); assert.equal(data.parts[x.page.chosen][1], 'Hall 1', 'the room under the place');
      // Lasting addresses: one that is gone says what it was and where it is still found.
      x.page.go('#del/0Borta'); assert.ok(!x.$('#meddelande').hidden && x.$('#meddelande').textContent.includes('Gamla dörren') && x.$('#meddelande').textContent.includes('Förslag 2026-01-01')); assert.equal(x.$('#meddelande a').getAttribute('href'), 'https://hus.example/forslag/#del/0Borta'); x.page.go('#del/finnsinte'); assert.ok(!x.$('#meddelande a') && !x.$('#meddelande').hidden);
      // The QR code of a part, with the address the page was made for.
      x.page.go('#del/' + encodeURIComponent(guid('Entre'))); x.$('#valt [data-qr="del"]').click(); assert.ok(x.id('qrruta').open && x.$('#qrkod svg path').getAttribute('d').length > 1000); assert.equal(x.id('qradress').textContent, 'https://hus.example/bygglov/#del/' + encodeURIComponent(guid('Entre'))); x.$('[data-stang]').click();
      const field = x.id('sokord'); field.value = 'innervagg'; field.dispatchEvent(new Event('input')); await until('the search', () => x.id('traffantal').textContent.startsWith('2 ')); assert.equal(x.doc.querySelectorAll('.vaning li:not([hidden])').length, 2); assert.ok(x.id('fler').hidden, 'nothing more to show');
      // With the keys alone (P-1745): down among the hits and back, Enter for the first, and Esc, which empties the search.
      const tap = (to, k) => to.dispatchEvent(new x.win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); const hitsNow = () => Array.from(x.doc.querySelectorAll('.vaning li:not([hidden]) a')); const active = () => x.doc.activeElement;
      field.focus(); tap(field, 'ArrowDown'); assert.equal(active(), hitsNow()[0]); tap(active(), 'ArrowDown'); assert.equal(active(), hitsNow()[1]); tap(active(), 'ArrowDown'); assert.equal(active(), hitsNow()[1], 'the last one stays'); tap(active(), 'ArrowUp'); tap(active(), 'ArrowUp'); assert.equal(active(), field, 'above the first is the field');
      field.value = 'innervagg 2'; field.dispatchEvent(new Event('input')); x.page.go('#del/' + encodeURIComponent(guid('Entre'))); tap(field, 'Enter'); assert.ok(hitsNow().every((a) => /2/.test(a.closest('li').textContent)), 'searched at once'); const first = decodeURIComponent(hitsNow()[0].getAttribute('href')).slice(5); await until('the first hit', () => at('Entre') !== x.page.chosen && data.parts[x.page.chosen] && x.page.chosen === data.parts.findIndex((q) => q.includes(first)));
      field.focus(); tap(field, 'ArrowDown'); tap(active(), 'Escape'); assert.ok(field.value === '' && active() === field && x.id('traffantal').textContent === '' && hitsNow().length > 2, 'emptied'); tap(field, 'ArrowDown'); assert.equal(active(), field, 'nothing is unfolded, so there is nothing to go to');
      // å, ä and ö are letters of their own, as on the plans' websites.
      const F = D.require('docgen/web-find').find(); assert.deepEqual([F.fold('Blåsvägg É'), F.terms('  Vägg   S1 ')], ['blåsvägg e', ['vägg', 's1']]);
      // Many hits come a hundred at a time (P-1632), in a page whose lists have been made long before its first search.
      const long = await open(site); const li = long.$('.vaning li'); for (let i = 0; i < 230; i++) { const copy = li.cloneNode(true); copy.removeAttribute('id'); copy.querySelector('a').textContent = 'Provdel ' + i; li.after(copy); }
      const many = long.id('sokord'); const seen = () => long.doc.querySelectorAll('.vaning li:not([hidden])').length; many.value = 'provdel'; many.dispatchEvent(new Event('input')); await until('the first portion', () => seen() === 100);
      assert.ok(/100.*230/.test(long.id('traffantal').textContent), long.id('traffantal').textContent); assert.ok(!long.id('fler').hidden && long.id('fler').textContent.includes('100')); long.id('fler').click(); assert.equal(seen(), 200); assert.equal(long.doc.activeElement, long.doc.querySelectorAll('.vaning li:not([hidden]) a')[100], 'the focus on the first of the next');
      assert.ok(long.id('fler').textContent.includes('30')); long.id('fler').click(); assert.equal(seen(), 230); assert.ok(long.id('fler').hidden && long.id('traffantal').textContent.startsWith('230 '));
      many.value = ''; many.dispatchEvent(new Event('input')); await until('all of them again', () => seen() > 230); assert.equal(long.doc.querySelectorAll('.vaning[open]').length, 0, 'the storeys folded');
      // On paper (P-1681): the whole building whatever part the window shows, what is chosen with its facts, and all that is ticked unfolded; then as it was.
      const paper = (which) => x.win.dispatchEvent(new Event(which)); x.page.go('#del/' + encodeURIComponent(guid('Innervagg 1'))); const hits = x.id('sokord'); hits.value = 'innervagg'; hits.dispatchEvent(new Event('input')); await until('the search again', () => x.doc.querySelectorAll('.vaning li:not([hidden])').length === 2); await wait(500);
      const folds = () => Array.from(x.doc.querySelectorAll('details'), (e) => e.open).join(); const stand = () => (V.camera || []).map((q) => q.toFixed(3)).join(); const before = [folds(), stand(), x.doc.querySelectorAll('.vaning li[hidden]').length]; const shown = (q) => Array.from(x.doc.querySelectorAll(q)); paper('beforeprint');
      assert.ok(shown('.ritning').length === 8 && shown('.ritning, .vaning, #valt details').every((e) => e.open), 'all of it unfolded'); assert.ok(shown('.ritning').every((e) => e.querySelector('svg [data-del]')) && !x.$('.ritning noscript'), 'and drawn'); assert.equal(x.doc.querySelectorAll('.ritning .vald').length, x.doc.querySelectorAll(`.ritning [data-del="${at('Innervagg 1')}"]`).length, 'what is chosen marked in each'); assert.equal(shown('.vaning li[hidden]').length, 0, 'also what the search had hidden'); assert.ok(!x.$('#valt').hidden);
      const img = x.$('#kartyta img'); if (x.drawn && !img) assert.ok(x.$('#kartyta canvas').toDataURL().length < 30 && !x.$('#kartyta canvas').hidden, 'a view that cannot be copied is printed as it stands');
      if (img) {
        await img.decode(); assert.deepEqual([img.naturalWidth, img.naturalHeight, x.$('#kartyta canvas').hidden], [1800, 1200, true]); const flat = x.doc.createElement('canvas'); flat.width = 1800; flat.height = 1200; const ink = flat.getContext('2d'); ink.drawImage(img, 0, 0); const dots = ink.getImageData(0, 0, 1800, 1200).data;
        const seen = [1800, 1200, 0, 0]; for (let v = 0; v < 1200; v++) for (let u = 0; u < 1800; u++) if (dots[(v * 1800 + u) * 4 + 3]) { seen[0] = Math.min(seen[0], u); seen[1] = Math.min(seen[1], v); seen[2] = Math.max(seen[2], u); seen[3] = Math.max(seen[3], v); }
        assert.ok(seen[0] > 5 && seen[1] > 5 && seen[2] < 1795 && seen[3] < 1195, 'nothing cut at an edge: ' + seen); assert.ok(seen[2] - seen[0] > 900 || seen[3] - seen[1] > 800, 'and it fills the picture: ' + seen);
      }
      paper('afterprint'); assert.ok(!x.$('#kartyta img')); if (x.drawn) assert.ok(!x.$('#kartyta canvas').hidden); assert.deepEqual([folds(), stand(), shown('.vaning li[hidden]').length], before, 'as it was');
      x.id('skrivdelar').checked = false; x.id('skrivritningar').checked = false; paper('beforeprint'); assert.ok(shown('.ritning').some((e) => !e.open), 'without a tick only what was open'); paper('afterprint'); hits.value = ''; hits.dispatchEvent(new Event('input')); await until('the list whole again', () => !shown('.vaning li[hidden]').length);
      if (x.drawn) { const canvas = x.$('#kartyta canvas'); canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })); x.$('[data-kamera="in"]').click(); assert.ok(V.camera.every(Number.isFinite)); }
      const late = await open(site, '#del/' + encodeURIComponent(guid('Vagg S2'))); assert.equal(late.$('#valt h2').textContent, 'Vagg S2', 'opened at a part'); assert.equal(late.win.dmBad, undefined);
    } finally { frames.forEach((f) => f.remove()); await clean(); }
  }, 240000);

  test('building web: Dela makes it of a reviewed copy, masks personal data, stops a sensitive model and keeps the names for the next version', async (assert) => {
    await load(); const dialog = D.require('ui/share/building-web'); const idb = D.require('platform/storage/idb'); const saved = []; const said = []; const seen = []; let ds = /** @type {any} */ (null); let act = async (_o) => /** @type {any} */ (true);
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => said.push(m) }, dialog: { open: (o) => act(o) } }, shell: { log() {} }, store: { get: () => ({ datasets: ds ? [ds] : [], trash: [] }) },
      services: { datasets: Object.assign({}, datasets, { importBytes: datasets.importBytes, remove: datasets.remove }), files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => saved.push([name, blob]), pick: async () => [] } } };
    try {
      ds = await model('Huset vid ån'); const key = dialog.keyOf(ds); await idb.deleteSetting(key); const count = (await datasets.list()).length;
      act = async (o) => { seen.push(o.title); assert.ok(o.body.matches('[data-byggweb-stopped]')); return false; }; assert.equal(await dialog.create(ctx, Object.assign({}, ds, { sensitivity: 'sensitive' })), null); assert.deepEqual([seen.length, saved.length, (await datasets.list()).length], [1, 0, count], 'stopped before anything is read');
      act = async (o) => {
        const body = /** @type {any} */ (o.body); const primary = o.actions.find((a) => a.primary); if (!body.matches || !body.matches('[data-byggweb], [data-byggweb-personal]')) return primary.value; document.body.appendChild(body);
        try {
          await wait(0); if (body.matches('[data-byggweb-over]')) { seen.push('personal'); /* With Python running the review has already cleaned the copy: only the file is left to ask about. */ const python = D.require('data/share-scan').pythonRuns(); assert.equal(body.dataset.byggwebPersonal, python ? '0' : '1'); const file = body.querySelector('[data-byggweb-field="file"]'); assert.equal(file.value, 'leave'); if (python) file.value = 'take'; if (!python) assert.equal(body.querySelector('[data-byggweb-field="personal"]').value, 'mask'); return true; }
          const f = (id) => body.querySelector(`[data-byggweb-field="${id}"]`); assert.equal(f('scope').value, 'outside'); assert.ok(f('rooms').row.hidden && f('ifcFile').row.hidden && !body.querySelector('[data-byggweb-set]:checked'), 'nothing extra without a choice');
          f('scope').value = 'whole'; f('scope').dispatchEvent(new Event('change')); assert.ok(!f('rooms').row.hidden && !f('rooms').checked && !f('persons').checked && !f('guard').checked && !f('ifcFile').checked); assert.ok(body.querySelector('[data-byggweb-set="Egna uppgifter"]').checked);
          f('ifcFile').checked = true; f('heading').value = ''; assert.ok(!primary.check() && f('heading').error); f('heading').value = 'Huset'; f('address').value = 'ftp:'; assert.ok(!primary.check() && f('address').error); f('address').value = 'https://hus.example/ett/'; assert.ok(primary.check(), said.join(' | '));
        } finally { body.remove(); }
        return true;
      };
      const site = await dialog.create(ctx, ds); assert.ok(site && saved.length === 1 && saved[0][0].endsWith('.zip'), said.join(' | ')); /* Asked with and without Python: when the copy is clean, the file still holds what the page does not show. */ assert.ok(seen.includes('personal'), JSON.stringify([seen, said])); assert.equal((await datasets.list()).length, count, 'the copy is gone'); const all = everything(site); assert.ok(!/prov@example|070-123|Testsson/.test(all) && all.includes('Anteckning')); const files = Object.keys(site.entries).filter((x) => x.endsWith('.ifc')); assert.equal(files.length > 0, D.require('data/share-scan').pythonRuns(), 'the file goes along only when it has been cleaned and is chosen there'); files.forEach((x) => { const left = ['prov@example', '070-123'].filter((w) => dec(site.entries[x]).includes(w)); assert.deepEqual(left, [], 'what the review removes is not in the file (a bare name in a property of its own is, as the switch says)'); });
      const kept = await idb.getSetting(key, null); const [id] = Object.keys(site.links.del); assert.deepEqual(kept.known[id], [site.links.del[id], site.list.version.label, 'https://hus.example/ett/']); assert.equal(kept.origin.length, 3); assert.deepEqual([kept.settings.ifcFile, kept.settings.rooms, kept.settings.persons], [false, false, false], 'asked for anew'); assert.equal(dialog.before(kept, 'https://hus.example/ett/')[id][2], '');
      act = async (o) => (o.body.matches && o.body.matches('[data-byggweb]') ? false : o.actions.find((a) => a.primary).value); assert.equal(await dialog.create(ctx, ds), null, 'cancelled'); assert.equal(saved.length, 1); await idb.deleteSetting(key);
    } finally { await clean(); }
  }, 240000);

  test('building web: the IFC file goes along only when the person has seen what it holds beside the page, with and without Python', async (assert) => {
    await load(); await D.ensure(['engines'], () => null); const dialog = D.require('ui/share/building-web'); const idb = D.require('platform/storage/idb'); const { bridge } = D.require('data/python-bridge'); const real = [bridge.state, bridge.runIfcScrub]; let ds = /** @type {any} */ (null); let how = /** @type {any} */ ({}); let scrubs = 0; const said = []; const over = [];
    // What the app's Python gives back: e-mail and telephone gone, and all else as it was.
    const own = text(); const cleaned = own.replace('ring 070-123 45 67', '-').replace('mejla prov@example.invalid', '-');
    const act = async (o) => {
      const body = /** @type {any} */ (o.body); const primary = o.actions.find((a) => a.primary); if (!body.matches || !body.matches('[data-byggweb], [data-byggweb-over]')) return primary.value; document.body.appendChild(body);
      try {
        await wait(0); const f = (id) => body.querySelector(`[data-byggweb-field="${id}"]`);
        if (body.matches('[data-byggweb]')) { assert.ok(!f('ifcFile').checked, 'never remembered'); f('scope').value = 'whole'; f('scope').dispatchEvent(new Event('change')); f('ifcFile').checked = how.file !== false; return true; }
        const kinds = Object.fromEntries(Array.from(body.querySelectorAll('[data-byggweb-behind]'), (e) => [e.dataset.byggwebBehind, e.textContent])); over.push(kinds);
        if (how.file !== false) { assert.equal(f('file').value, 'leave', 'left out unless it is chosen'); if (how.take) f('file').value = 'take'; } else assert.ok(!f('file'), 'nothing asked of a file that is not wanted'); if (f('personal')) f('personal').value = how.personal || 'mask'; return how.stop ? false : true;
      } finally { body.remove(); }
    };
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => said.push(m) }, dialog: { open: act } }, shell: { log() {} }, store: { get: () => ({ datasets: ds ? [ds] : [], trash: [] }) }, services: { datasets, files: { safeName: (n, e) => `${n}.${e}`, download: () => {}, pick: async () => [] } } };
    /** One website, with how often its question was put and the text of its IFC file, or '' without one. */
    const run = async (o) => { how = o; over.length = 0; await D.require('data/review-memory').forget(ds.id, { kind: 'site' }); const site = await dialog.create(ctx, ds); const key = site && Object.keys(site.entries).find((x) => x.endsWith('.ifc')); return { site, asked: over.length, kinds: over[0] || {}, file: key ? dec(site.entries[key]) : '' }; };
    try {
      ds = await model('Huset med fil'); await idb.deleteSetting(dialog.keyOf(ds));
      for (const python of [false, true]) {
        bridge.state = python ? 'ready' : 'idle'; bridge.runIfcScrub = async () => { scrubs++; return { bytes: new TextEncoder().encode(cleaned), info: {}, log: [] }; }; const mode = python ? 'with Python: ' : 'without Python: ';
        const left = await run({ personal: 'keep' }); assert.equal(left.asked, 1, mode + 'asked'); for (const k of ['persons', 'guard', 'rooms']) assert.ok(/\d/.test(left.kinds[k] || ''), mode + k + ' told: ' + JSON.stringify(left.kinds)); assert.equal(left.file, '', mode + 'left out by default'); assert.ok(!/Testsson|cylinder/.test(everything(left.site))); assert.ok(said[said.length - 1].includes(D.t('byggweb.done.nofile')), said[said.length - 1]);
        const taken = await run({ personal: 'keep', take: true }); assert.ok(/Testsson/.test(taken.file) && /cylinder/.test(taken.file), mode + 'the whole file when it is chosen'); assert.equal(/070-123/.test(taken.file), !python, mode + 'cleaned as the review said'); assert.ok(!/Testsson|cylinder/.test(everything(taken.site)), mode + 'and still not on the page');
        if (!python) assert.equal((await run({ take: true })).file, '', 'what is masked on the page keeps the file away');
        assert.equal((await run({ take: true, stop: true })).site, null, mode + 'stopped'); assert.equal((await run({ file: false, personal: 'keep' })).file, '');
      }
      assert.ok(scrubs >= 4, 'cleaned by Python: ' + scrubs); await idb.deleteSetting(dialog.keyOf(ds));
    } finally { bridge.state = real[0]; bridge.runIfcScrub = real[1]; await clean(); }
  }, 240000);
})();
