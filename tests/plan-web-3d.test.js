// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan in 3D on its website (docgen/plan-web-3d, P-1482) and a building tried against it (P-1483): the heights as bodies where
 * they lie, the ground and what is said without one, the list that needs no 3D, the page's own script, and that only the building's
 * outside and what was measured leave. The ground is made up and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['planweb3d', 'dela', 'bearbeta'], () => null); const kit = () => D.require('tests/fixtures/plan-web-plan'); const dec = (b) => new TextDecoder().decode(b); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const created = []; const clean = async () => { while (created.length) await datasets.remove(created.pop()).catch(() => {}); }; const settings = { heading: 'Detaljplan <1>', publisher: 'Testköping', stage: 'samrad', from: '2026-01-01', till: '2099-01-01' };
  const plan = async (o = {}) => { const ds = await kit().make('DP 3D', Object.assign({ more: kit().heights(), facts: { syfte: 'Syftet är att pröva bostäder.' } }, o)); created.push(ds.id); return D.require('docgen/plan-web').gather(ds.id); };
  const house = async (z) => { const ds = await D.require('io/import').run(new File([kit().houseText(z)], 'huset.ifc'), { format: 'model' }, null, 'Hemliga huset'); created.push(ds.id); return ds.id; };
  const room = () => D.require('docgen/plan-web-3d'); const areas = (m) => D.require('docgen/plan-web-detail').areasOf(m, (key) => key);
  const boundsOf = (body) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of body.pieces) for (let i = 0; i < p.pos.length; i++) { const k = i % 3; b[k] = Math.min(b[k], p.pos[i]); b[k + 3] = Math.max(b[k + 3], p.pos[i]); } return b; };
  const near = (a, b, by) => Math.abs(a - b) <= by; const doc = (made) => new DOMParser().parseFromString(dec(made.entries['index.html']), 'text/html'); const words = (e) => e.textContent.replace(/\s+/g, ' ');

  test('plan web 3d: the heights are bodies where they lie, on the ground that is known, and what has no body is told', async (assert) => {
    await load();
    try {
      const m = await plan(); await room().gather(m, { groundAt: () => 40 }); const s = await room().bodiesOf(m, await areas(m), (key, p) => key + JSON.stringify(p || {}));
      assert.deepEqual(s.about.map((x) => x.s), ['yta', 'yta', 'yta', 'hojd', 'hojd', 'hojd']); assert.equal(s.house, -1);
      const eight = s.list[s.heights.find((x) => /8 meter/.test(x.name)).body]; const b = boundsOf(eight); assert.ok(near(b[5] - b[2], 8, 0.01), 'eight metres high: ' + b); assert.ok(near(b[3] - b[0], 57, 2) && near(b[4] - b[1], 133, 2), 'as wide as its area: ' + b); assert.ok(b[0] > 0, 'east of the middle');
      // The body over the zero plane goes from the ground at 40 to 52.
      const zero = s.heights.find((x) => /^Högsta nockhöjd$/.test(x.name)); assert.ok(/dp\.room\.zero.*\+52,0.*12/.test(zero.words), zero.words); const z = boundsOf(s.list[zero.body]); assert.ok(near(z[5] - z[2], 12, 0.01), String(z));
      // Closed: every side of a triangle is met by another.
      const p = eight.pieces[0]; const sides = new Map(); for (let i = 0; i < p.index.length; i += 3) for (let j = 0; j < 3; j++) { const k = [p.index[i + j], p.index[i + (j + 1) % 3]]; const key = Math.min(...k) + ' ' + Math.max(...k); sides.set(key, (sides.get(key) || 0) + 1); } assert.ok(Array.from(sides.values()).every((n) => n === 2), 'closed');
      // On sloping ground the areas follow it, and a body goes down to it.
      const slope = await plan(); await room().gather(slope, { groundAt: (lon) => 40 + (lon - kit().X) * 2000 }); const own = await areas(slope); const t = await room().bodiesOf(slope, own, (key) => key); const g = boundsOf(t.list[t.about.findIndex((x) => x.s === 'yta' && own.places[x.y].ids.includes('b-2'))]); assert.ok(near(g[5] - g[2], 3, 0.2), 'the ground rises three metres over the area: ' + g); const body = t.list[t.heights.find((x) => /8 meter/.test(x.name)).body]; const u = boundsOf(body); assert.ok(near(u[5] - u[2], 9, 0.2), 'down to the lowest ground beside it: ' + u);
      const triangles = t.list.slice(0, 3).reduce((n, x) => n + x.pieces[0].index.length / 3, 0); assert.ok(triangles > 200 && triangles < 60000, 'a ground that a telephone draws: ' + triangles);
      // Without a ground the heights stand on a flat one, and the one over the zero plane is told in words.
      const bare = await plan(); await room().gather(bare, {}); assert.equal(bare.room.groundAt, null); const web = D.require('docgen/plan-web'); const made = await web.build(bare, settings, { today: '2026-12-23' }); const at = doc(made).getElementById('tredim'); assert.ok(/Marken är ritad platt/.test(words(at)) && /visas inte i 3D.*Högsta nockhöjd/.test(words(at)), words(at));
      assert.equal(at.querySelectorAll('table tbody tr').length, 2); assert.ok(at.querySelector('a[href="#bestammelse/h-2"]') && /8 m över marken/.test(words(at)));
    } finally { await clean(); }
    return 'ok';
  }, 120000);

  test('plan web 3d: a building is tried with a number, a limit and an outcome for every provision where it stands, and only its outside leaves', async (assert) => {
    await load(); const frames = [];
    try {
      const m = await plan(); await room().gather(m, { groundAt: () => 41 }); await room().building(m, await house(41), []); const b = m.room.building; const web = D.require('docgen/plan-web'); const a = await areas(m); const rows = room().rowsOf(m, a); const of = (re) => rows.find((r) => r.areas.some((i) => re.test(a.areas[i].name)));
      const high = of(/8 meter/); assert.deepEqual([high.status, high.limit], ['ok', '8 m']); assert.ok(/^\d(,\d)? m$/.test(high.value) && high.said, JSON.stringify(high)); assert.equal(of(/3 meter/).status, 'fail'); assert.equal(of(/^B /).status, 'ok');
      for (const re of [/Marklov/, /Placering/, /Träd/, /Utfart/]) assert.deepEqual([of(re).status, of(re).value], ['unknown', ''], String(re)); assert.ok(!of(/byggnadsarea/) && !of(/Marken får inte/) && !of(/Gata/), 'not what holds somewhere else');
      assert.ok(rows.every((r) => r.title || r.areas.some((i) => a.areas[i].name && a.areas[i].id)), 'every row says what it is: the time to carry the plan out in is not tried');
      // The body stands where the model lies, on the plan's ground.
      const s = await room().bodiesOf(m, a, (key) => key); const box = boundsOf(s.list[s.house]); const area = boundsOf(s.list[s.heights.find((x) => /8 meter/.test(x.name)).body]); assert.ok(box[0] > area[0] && box[3] < area[3] && box[1] > area[1] && box[4] < area[4], `inside its area: ${box} in ${area}`); assert.ok(near(box[2], area[2], 1.5) && box[5] < area[5], `on the ground and under its height: ${box} in ${area}`);
      const made = await web.build(m, settings, { today: '2026-12-23' }); const d = doc(made); const part = d.getElementById('tredim'); const text = words(part);
      assert.ok(/ett underlag och inget beslut/.test(text) && /Går igenom/.test(text) && /Går inte igenom/.test(text) && /Okänt/.test(text) && /mäts inte/.test(text), text); assert.ok(!/planweb\.|plancheck\.|\{\w+\}|undefined|NaN/.test(text), text); assert.ok(d.querySelector('nav a[href="#tredim"]'));
      const ids = Array.from(d.querySelectorAll('[id]')).map((e) => e.id); assert.equal(new Set(ids).size, ids.length, 'every id once'); for (const x of part.querySelectorAll('a[href^="#"]')) assert.ok(ids.includes(decodeURIComponent(x.getAttribute('href').slice(1))), x.outerHTML);
      assert.ok(!d.querySelector('style, [onclick], [style]') && !Array.from(d.scripts).some((x) => x.textContent || !x.src), 'nothing inline'); assert.ok(!/src="(three|tredim)\.js"/.test(dec(made.entries['index.html'])), 'the heavy files are read first on a press');
      for (const [name, bytes] of Object.entries(made.entries)) if (/\.(html|js|json|css|txt)$/.test(name)) assert.ok(!/Hemliga huset|Sovrum|IFCWALL/.test(dec(bytes)), name + ' tells of the model'); assert.ok(/MIT License/.test(dec(made.entries['licenser.txt'])) && /three\.js/.test(dec(made.entries['licenser.txt'])));
      assert.deepEqual(await D.require('docgen/web-package').check(await D.require('platform/storage/zip').readZip(made.blob)), []); assert.ok(made.blob.size < 2e6, 'small: ' + made.blob.size);
      // What the person masks goes from the words, and a model's storeys are looked through.
      assert.ok(web.textsOf(m).some((x) => x === high.said)); web.change(m, new Map([[high.said, '[***]']])); assert.ok(b.findings.some((f) => f.said === '[***]'));

      // In a browser: the picture on a press, what is pressed marked on the map, and what the map opens marked in 3D.
      const x = await kit().open(made); frames.push(x.frame); assert.ok(x.$('#rum').hidden); x.$('#rum-oppna').click(); for (let i = 0; i < 200 && !x.win.dmRum; i++) await wait(50); assert.ok(x.win.dmRum, 'opened: ' + words(x.$('#tredim')).slice(0, 300)); const { viewer, bodies } = x.win.dmRum; assert.ok(!x.$('#rum').hidden && x.$('#rum-oppna').parentElement.hidden);
      x.$('[data-rum-mark]').click(); await wait(100); const marked = bodies[viewer.marked[0]]; assert.equal(marked.s, 'hojd'); assert.ok(words(x.$('#rum-valt')).includes(marked.name) && x.$('#rum-valt a[href^="#bestammelse/"]'), words(x.$('#rum-valt')));
      x.win.location.hash = '#bestammelse/h-3'; await wait(200); assert.ok(/3 meter/.test(bodies[viewer.marked[0]].name), 'from the map to 3D'); x.win.location.hash = '#yta/b-1'; await wait(200); assert.deepEqual([bodies[viewer.marked[0]].s, bodies[viewer.marked[0]].name.startsWith('B Bostäder <b>')], ['yta', true]);
      x.win.dmPlan.point(viewer.marked.length ? bodies.find((y) => /8 meter/.test(y.name)).i : -1, -1); const marks = x.$('#kartyta').dmMap.getLayers().getArray().slice(-1)[0].getSource().getFeatures(); assert.equal(marks.length, 1, 'from 3D to the map');
      // Every body of what is opened is marked, and nothing when nothing is.
      const many = bodies.map((y, i) => (y.s === 'hojd' ? i : -1)).filter((i) => i >= 0); viewer.mark(many); assert.ok(many.length > 1); assert.deepEqual(viewer.marked, many); viewer.mark(null); assert.deepEqual(viewer.marked, []);
      const off = x.$('[data-rum-visa="hojd"]'); off.checked = false; off.dispatchEvent(new x.win.Event('change')); assert.ok(viewer.hidden(bodies.findIndex((y) => y.s === 'hojd')) && !viewer.hidden(bodies.findIndex((y) => y.s === 'byggnad')));
    } finally { for (const f of frames) f.remove(); await clean(); }
    return 'ok';
  }, 180000);
})();
