// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * All of a municipality's detailed plans as one website (P-1485: docgen/plan-web-many, ui/share/plan-web-many), and what is another in the
 * planbeskrivning than in an earlier version's (P-1535: data/text-changes). Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['planweb', 'dela', 'bearbeta'], () => null);
  const dec = (b) => new TextDecoder().decode(b); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const until = async (assert, what, fn) => { for (let i = 0; i < 80; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); };
  const created = []; const clearAll = async () => { while (created.length) await datasets.remove(created.pop()).catch(() => {}); };
  const site = () => D.require('tests/fixtures/plan-web-plan'); const make = async (...a) => { const m = await site().make(...a); created.push(m.id); return m; };
  const EAST = { shift: [0.003, 0], prefix: 'x-', status: 'Samråd', facts: { objektid: 'x-dp-1', namn: 'Förslag till detaljplan för Ån', syfte: 'Bostäder vid ån.', handlingar: [{ roll: 'Planbeskrivning', namn: 'Planbeskrivning <1>', lank: 'https://kommun.example/a.pdf' }, { roll: 'x', namn: 'Fel', lank: 'javascript:alert(1)' }] } };

  /** Two plans, the later partly over the first, as one website. */
  async function built(options = {}) {
    const web = D.require('docgen/plan-web'); const detail = D.require('docgen/plan-web-detail'); const many = D.require('docgen/plan-web-many'); const one = await detail.gather((await make('Kvarnen', { status: 'Laga kraft' })).id); const two = await detail.gather((await make('Ån', EAST)).id);
    const model = many.join([{ model: one, site: 'https://kommun.example/kvarnen/' }, { model: two }], { kommun: 'Testköping' }); if (options.mask) web.change(model, options.mask);
    return { model, web, made: await web.build(model, { stage: 'sammanstallning', day: '2026-12-23' }, Object.assign({ today: '2026-12-23' }, options)) };
  }

  test('plan web many: all the plans in one map and one list, each with its stage, its addresses and what holds in it', async (assert) => {
    await load();
    try {
      const { model, web, made } = await built(); const html = dec(made.entries['index.html']); const doc = new DOMParser().parseFromString(html, 'text/html'); const words = doc.body.textContent.replace(/\s+/g, ' ');
      assert.deepEqual(Object.keys(made.entries).sort(), ['bilder/plankarta.svg', 'data/detaljplaner-i-testkoping.geojson', 'index.html', 'karta.js', 'licenser.txt', 'ol.js', 'planer/an.html', 'planer/an.js', 'planer/kvarnen-1.html', 'planer/kvarnen-1.js', 'sida.js', 'sok.js', 'stil.css', 'tillganglighet.html']);
      assert.ok(!/planweb\.|\{\w+\}|undefined|NaN/.test(words), (/.{40}(?:planweb\.|\{\w+\}|undefined|NaN).{40}/.exec(words) || [''])[0]); assert.ok(!doc.querySelector('form, style, iframe, [onclick]') && !html.includes('javascript:'), 'nothing inline, and no address that runs');
      const ids = Array.from(doc.querySelectorAll('[id]')).map((e) => e.id); assert.equal(new Set(ids).size, ids.length, 'every id once: ' + ids.filter((x, i) => ids.indexOf(x) !== i)); for (const a of doc.querySelectorAll('a[href^="#"]')) assert.ok(ids.includes(decodeURIComponent(a.getAttribute('href').slice(1))), a.outerHTML);
      for (const x of ['plan/dp-1', 'plan/x-dp-1']) assert.ok(ids.includes(x), x); assert.ok(!html.includes('byggnadsarea') && !dec(made.entries['karta.js']).includes('byggnadsarea') && dec(made.entries['karta.js']).length < 20000, 'the first load has the plan areas alone');
      // What a plan says stands on a page of its own, whose links lead to the map.
      const own = new DOMParser().parseFromString(dec(made.entries['planer/an.html']), 'text/html'); assert.ok(Array.from(own.querySelectorAll('h2, h3')).some((x) => x.textContent === 'Alla bestämmelser'), 'the plan\'s own heading'); for (const x of ['yta/x-b-1', 'bestammelse/x-e-1']) assert.ok(own.getElementById(x), x); assert.ok(own.querySelector('h1').textContent === 'Förslag till detaljplan för Ån' && own.querySelector('h2') && own.querySelector('link').getAttribute('href') === '../stil.css' && own.querySelector('a[href="../index.html#bestammelse/x-e-1"]') && !own.querySelector('a[href^="#"]') && !own.scripts.length && own.querySelector('meta[http-equiv]'), own.head.innerHTML); assert.ok(!/planweb\.|\{\w+\}|undefined|NaN/.test(own.body.textContent));
      const one = doc.getElementById('plan/dp-1'); const two = doc.getElementById('plan/x-dp-1'); assert.ok(one.textContent.includes('Laga kraft') && one.querySelector('a[href="https://kommun.example/kvarnen/"]') && one.querySelector('a[href="planer/kvarnen-1.html"]'), one.textContent.slice(0, 300));
      assert.ok(two.textContent.includes('Samråd') && two.textContent.includes('Bostäder vid ån.') && two.querySelector('a[href="https://kommun.example/a.pdf"]').textContent === 'Planbeskrivning <1>', two.textContent.slice(0, 300)); assert.ok(/Sammanställning 23 december 2026/.test(words) && words.includes('Plan som har fått laga kraft') && words.includes('Förslag, gäller inte än') && words.includes('Marken får inte förses med byggnad'), 'the day and the legend');
      const geo = JSON.parse(dec(made.entries['data/detaljplaner-i-testkoping.geojson'])); assert.equal(geo.features.length, 20); assert.equal(geo.features.find((f) => f.id === 'x-e-1').properties.Plan, 'Förslag till detaljplan för Ån'); assert.equal((dec(made.entries['bilder/plankarta.svg']).match(/<path /g) || []).length, 2);
      assert.equal(made.list.kind, 'detaljplaner'); assert.deepEqual(made.list.links.plan, ['dp-1', 'x-dp-1']); assert.deepEqual(await D.require('docgen/web-package').check(await D.require('platform/storage/zip').readZip(made.blob)), []);
      const purpose = web.textsOf(model).find((x) => x.includes('070-123')); assert.ok(purpose, 'the facts of every plan are looked through'); const masked = await built({ mask: new Map([[purpose, 'Ring [***].']]) }); for (const [name, bytes] of Object.entries(masked.made.entries)) assert.ok(name === 'ol.js' || !dec(bytes).includes('070-123'), name);
    } finally { await clearAll(); }
  }, 120000);

  test('plan web many: in a browser a click tells what each plan there says, and far off which plans they are', async (assert) => {
    await load(); const { X, Y, open } = site(); const frames = [];
    try {
      const told = async (what, ...s) => { await until(assert, what, () => s.every((x) => panel().includes(x))); }; const { made } = await built({ before: { plan: { 'gammal-1': ['Gamla planen', 'Sammanställning 2025', ''] } } }); const x = await open(made); frames.push(x.frame); const map = x.$('#kartyta').dmMap; const O = x.win.ol; const at = (lon, lat) => O.proj.fromLonLat([X + lon, Y + lat]); const click = (lon, lat) => map.dispatchEvent({ type: 'singleclick', coordinate: at(lon, lat), pixel: [0, 0] }); const panel = () => x.$('#valt').textContent.replace(/\s+/g, ' ');
      await until(assert, 'the designations', () => map.getLayers().getArray().some((l) => l.getSource().getFeatures().some((f) => f.get('look'))));
      click(0.0008, 0.001); await told('what the plan says', 'Högsta byggnadsarea'); assert.ok(['Detaljplan för Kvarnen <1>', 'Laga kraft', 'Högsta byggnadsarea är 200 m²', 'p₁ Placering'].every((s) => panel().includes(s)) && !panel().includes('för Ån') && !panel().includes('Flera planer'), panel()); assert.equal(x.$('#valt a[href="https://kommun.example/kvarnen/"]').textContent, 'Planens egen webbplats');
      click(0.0035, 0.001); await told('both', 'Marklov', 'nockhöjd'); assert.ok(panel().includes('Flera planer omfattar platsen') && panel().includes('Marklov') && panel().includes('för Ån'), panel()); assert.deepEqual(Array.from(x.doc.querySelectorAll('#valt h3')).map((e) => e.textContent), ['Detaljplan för Kvarnen <1>', 'Förslag till detaljplan för Ån']);
      click(0.05, 0.05); assert.ok(panel().includes('Ingen plan här'), panel());
      // Far off: the plan areas alone.
      map.getView().setMinZoom(0); map.getView().setResolution(10); map.renderSync(); await until(assert, 'told to zoom in', () => x.$('.kartnotis').textContent.includes('Zooma in för att se planernas')); assert.ok(!map.getLayers().getArray().some((l) => l.getSource().getFeatures().some((f) => f.get('look'))), 'no designations'); click(0.0008, 0.001); assert.ok(panel().includes('Kvarnen') && !panel().includes('byggnadsarea'), panel());
      // The plans' addresses, and one that is gone.
      x.win.location.hash = '#plan/x-dp-1'; await until(assert, 'the plan', () => x.$('#valt h2') && x.$('#valt h2').textContent === 'Förslag till detaljplan för Ån'); assert.ok(x.doc.getElementById('plan/x-dp-1').classList.contains('vald'), 'its part of the text');
      x.win.location.hash = '#yta/x-b-1'; await until(assert, 'an area', () => panel().includes('yta 1')); assert.ok(x.$('#valt a[href="#plan/x-dp-1"]') && panel().includes('p₁ Placering'), panel()); x.win.location.hash = '#bestammelse/x-e-1'; await until(assert, 'a provision', () => x.$('#valt h2').textContent.startsWith('e₁')); assert.ok(x.$('#valt a[href="#plan/x-dp-1"]'));
      x.win.location.hash = '#plan/gammal-1'; await until(assert, 'told', () => x.$('#meddelande').textContent.includes('Planen Gamla planen fanns i en tidigare version')); x.win.location.hash = '#plan/finns-inte'; await until(assert, 'told too', () => x.$('#meddelande').textContent.includes('Planen som länken gäller finns inte'));
      // Opened at an address while the map is far off, and a plan whose file does not come.
      const y = await open(made, '#bestammelse/x-e-1'); frames.push(y.frame); await until(assert, 'the provision at once', () => y.$('#valt h2') && y.$('#valt h2').textContent.startsWith('e₁')); assert.equal(y.$('#meddelande').hidden, true);
      const less = Object.assign({}, made, { entries: Object.assign({}, made.entries) }); delete less.entries['planer/an.js']; const z = await open(less, '#yta/x-b-1'); frames.push(z.frame); await until(assert, 'told that it did not come', () => z.$('#meddelande').textContent.includes('gick inte att hämta')); z.win.location.hash = '#plats/59.271,15.2065'; await until(assert, 'told at the place too', () => z.$('#valt').textContent.includes('gick inte att hämta')); assert.ok(z.$('#valt').textContent.includes('för Ån'));
      // The whole stays whole when the window changes, until somebody moves the map.
      const v = z.$('#kartyta').dmMap; z.$('#hela').click(); await wait(600); const res = v.getView().getResolution(); z.frame.style.width = '500px'; await until(assert, 'fitted again', () => v.getView().getResolution() !== res); v.getView().setResolution(3); z.frame.style.width = '900px'; await wait(300); assert.equal(v.getView().getResolution(), 3, 'left as somebody put it');
      // Also when the window changes while the map is on its way there; and neither the note nor the buttons lie on a plan.
      z.$('#hela').click(); await wait(100); z.frame.style.width = '420px'; await wait(800); const clear = () => { const extent = v.getLayers().getArray().find((l) => l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('p'))).getSource().getExtent(); const [x0, y0] = v.getPixelFromCoordinate([extent[0], extent[3]]); const [x1, y1] = v.getPixelFromCoordinate([extent[2], extent[1]]); const size = v.getSize(); const n = z.$('.kartnotis'); const b = z.$('.ol-zoom'); return x0 >= b.offsetLeft + b.offsetWidth && y0 >= n.offsetTop + n.offsetHeight && x1 <= size[0] && y1 <= size[1]; }; await until(assert, 'all in view and nothing over them', clear); z.frame.style.width = '900px'; await until(assert, 'and still', clear);
      // The way from a plan's panel to all that holds in it.
      z.win.location.hash = '#plan/x-dp-1'; await until(assert, 'the way to the plan\'s own page', () => z.$('#valt a[href="planer/an.html"]')); assert.equal(z.$('#valt a[href="planer/an.html"]').textContent, 'Allt som gäller i planen: Förslag till detaljplan för Ån'); assert.ok(made.entries['planer/an.html']);
      // A chosen plan stays whole when the window changes, until somebody moves the map (P-1664).
      const within = () => { const own = v.getLayers().getArray().slice(-1)[0].getSource().getExtent(); const size = v.getSize(); const [x0, y0] = v.getPixelFromCoordinate([own[0], own[3]]); const [x1, y1] = v.getPixelFromCoordinate([own[2], own[1]]); return x0 >= 0 && y0 >= 0 && x1 <= size[0] && y1 <= size[1] && (x1 - x0 > size[0] / 4 || y1 - y0 > size[1] / 4); };
      z.frame.style.width = '1200px'; await wait(200); z.win.location.hash = '#plan/x-dp-1'; z.win.location.hash = '#bestammelse/finns-inte'; await wait(50); z.win.location.hash = '#plan/x-dp-1'; await wait(700); assert.ok(within(), 'the plan in view'); z.frame.style.width = '360px'; await wait(200); await until(assert, 'still whole', within);
      // A hand on the map ends the way there; set by script it must have ended, which takes Firefox longer for a page out of sight.
      await until(assert, 'at rest', () => !v.getView().getAnimating() && v.getSize()[0] === z.$('#kartyta').clientWidth); await wait(100);
      const there = v.getView().getResolution() * 2; v.getView().setResolution(there); z.frame.style.width = '900px'; await wait(500); assert.equal(v.getView().getResolution(), there, `left as somebody put it (chosen in the text ${(z.$('.vald') || {}).id}, rolled ${z.win.scrollY}, size ${v.getSize()})`);
      // A phone that is turned: upright the map stays above the text, on its side it goes with the page, and the plan stays whole both ways (P-1723).
      z.win.location.hash = '#bestammelse/finns-inte'; await wait(50); z.frame.style.height = '844px'; z.frame.style.width = '390px'; z.win.location.hash = '#plan/x-dp-1'; await wait(900); const turned = () => [z.win.getComputedStyle(z.$('#karta')).position, z.doc.documentElement.style.getPropertyValue('--karta') === '0px', z.doc.documentElement.scrollWidth <= z.win.innerWidth, z.$('#kartyta').clientHeight < z.win.innerHeight * 0.7];
      await until(assert, 'whole upright', () => within() && turned()[0] === 'sticky'); assert.deepEqual(turned(), ['sticky', false, true, true]); z.frame.style.height = '390px'; z.frame.style.width = '844px'; await until(assert, 'whole on its side', () => within() && turned()[1]); assert.deepEqual(turned(), ['static', true, true, true]);
      z.frame.style.height = '844px'; z.frame.style.width = '390px'; await until(assert, 'and upright again', () => within() && !turned()[1]); assert.deepEqual(turned(), ['sticky', false, true, true]);
      const box = x.$('#sokord'); box.value = 'trädgård'; box.dispatchEvent(new x.win.Event('input', { bubbles: true })); await until(assert, 'found with its plan', () => { const a = x.$('#traffar a[href="#bestammelse/x-e-1"]'); return a && a.closest('li').textContent.includes('för Ån'); });
    } finally { frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  // A municipality has 50 to 200 plans, and the page is opened on a phone (P-1563): what is fetched first stays small, and a plan's own file comes when it is asked for. The plans are made up, some 40 rows each.
  for (const [count, first] of [[50, 700], [200, 900]]) test(`plan web many P-1563: ${count} plans open with the plan areas alone, and a plan's file comes when somebody goes there`, async (assert) => {
    await load(); const kit = site(); let shown = null;
    const go = (c, by) => (typeof c[0] === 'number' ? [c[0] + by[0], c[1] + by[1]] : c.map((x) => go(x, by))); const at = (r, id, by) => Object.assign({}, r, { objektid: id }, r.geometri ? { geometri: JSON.stringify(Object.assign(JSON.parse(r.geometri), { coordinates: go(JSON.parse(r.geometri).coordinates, by) })) } : {});
    const rowsOf = (i) => { const by = [(i % 15) * 0.02, Math.floor(i / 15) * 0.004]; return [at({ objekttyp: 'planomrade', geometri: kit.box(0, 0, 0.0175, 0.002) }, `q${i}-dp`, by)].concat([0, 1, 2, 3].flatMap((k) => kit.rows().slice(1).map((r) => at(r, `q${i}-${k}-${r.objektid}`, [by[0] + k * 0.0045, by[1]])))).map((r, n) => Object.assign({ _i: n }, r)); };
    try {
      const web = D.require('docgen/plan-web'); const one = await D.require('docgen/plan-web-detail').gather((await make('Mall')).id);
      const plans = Array.from({ length: count }, (_x, i) => { const info = Object.assign({}, one.info, { objektid: `q${i}-dp`, namn: `Detaljplan ${i + 1}`, status: ['Laga kraft', 'Samråd', 'Granskning'][i % 3] }); const rows = rowsOf(i); return { model: Object.assign({}, one, { id: 'q' + i, title: info.namn, info, rows, input: Object.assign({}, one.input, { rows, info, title: info.namn }) }) }; });
      // The page's turns: how long each other piece of work holds it (P-1693). A timer would wait for several turns in a row.
      const turns = D.require('platform/turns'); const gaps = []; const steps = []; const whole = [];
      for (const [name, key] of [['docgen/plan-web-many', 'areasOf'], ['docgen/plan-web-many', 'files'], ['docgen/web-package', 'pack'], ['platform/storage/zip', 'createZip']]) { const m = D.require(name); const own = m[key]; whole.push(() => { m[key] = own; }); m[key] = async (...a) => { const from = performance.now(); try { return await own(...a); } finally { steps.push(`${key} ${Math.round(from - t0)}–${Math.round(performance.now() - t0)}`); } }; } let going = true; const t0 = performance.now(); const beat = (async () => { let last = performance.now(); while (going) { await turns.next(); const now = performance.now(); gaps.push([now - last, last - t0]); last = now; } })(); let made; try { made = await web.build(D.require('docgen/plan-web-many').join(plans, { kommun: 'Testköping' }), { stage: 'sammanstallning', day: '2026-12-23' }, { today: '2026-12-23' }); } finally { going = false; whole.forEach((back) => back()); } const built = performance.now() - t0; await beat; gaps.sort((a, b) => b[0] - a[0]); const gap = gaps[0][0]; assert.ok(gap < 200, `held for ${gap} ms at ${gaps[0][1]} ms`);
      const size = (re) => Object.keys(made.entries).filter((n) => re.test(n)).reduce((n, k) => n + made.entries[k].length, 0) / 1000; const own = Object.keys(made.entries).filter((n) => /^planer\/.*\.js$/.test(n)); const needed = size(/^(?:index\.html|karta\.js|sida\.js|stil\.css)$/);
      assert.equal(own.length, count); assert.ok(needed < first, `${needed} kB before OpenLayers`); assert.ok(size(/^karta\.js$/) < count * 2, `karta.js ${size(/^karta\.js$/)} kB`);
      const t1 = performance.now(); shown = await kit.open(made, '', 'width:390px; height:800px;'); const map = shown.$('#kartyta').dmMap; map.renderSync(); const up = performance.now() - t1; assert.equal(shown.win.dmPlan.plans ? shown.win.dmPlan.plans.length : count, count);
      const t2 = performance.now(); shown.win.location.hash = `#yta/q${count - 1}-2-b-1`; await until(assert, 'the area in the last plan', () => shown.$('#valt').textContent.includes('p₁ Placering')); const there = performance.now() - t2; assert.ok(shown.$('#valt').textContent.includes(`Detaljplan ${count}`)); assert.equal(shown.$('#meddelande').hidden, true);
      assert.ok(up < 15000, `up in ${up} ms`); return `${count} plans: built in ${Math.round(built)} ms, longest turns ${gaps.slice(0, 4).map(([ms, when]) => `${Math.round(ms)} ms at ${Math.round(when)}`).join(', ')} (${steps.join(', ')}); html+karta+sida+css ${Math.round(needed)} kB, karta.js ${Math.round(size(/^karta\.js$/))} kB, sok.js ${Math.round(size(/^sok\.js$/))} kB, plans' files ${Math.round(size(/^planer\/.*\.js$/))} kB; page up in ${Math.round(up)} ms, a plan there in ${Math.round(there)} ms`;
    } finally { if (shown) shown.frame.remove(); await clearAll(); }
  }, 180000);

  test('plan web many: Dela takes one version of each plan, reviews them all and masks their facts', async (assert) => {
    await load(); const own = D.require('ui/share/plan-web-many'); const idb = D.require('platform/storage/idb'); const saved = []; const shown = []; let list = []; let act = async (_o) => /** @type {any} */ (true); const KEY = 'plan-web.alla.testkoping';
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => shown.push(m) }, dialog: { open: (o) => act(o) } }, shell: { log() {} }, store: { get: () => ({ datasets: list, trash: [] }) }, services: { datasets, files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => saved.push([name, blob]), pick: async () => [] } } };
    try {
      const was = await datasets.get((await make('Kvarnen samråd')).id); const now = await datasets.get((await make('Kvarnen', { status: 'Laga kraft' })).id); const two = await datasets.get((await make('Ån', EAST)).id); now.sensitivity = 'internal'; list = [was, now, two]; await idb.deleteSetting(KEY); const count = (await datasets.list()).length; const seen = [];
      assert.deepEqual(own.candidates(list).map((x) => [x.ds.name, x.on]), [['Kvarnen', true], ['Kvarnen samråd', false], ['Ån', true]]);
      let backed = false;
      act = async (o) => {
        const body = /** @type {any} */ (o.body); const primary = o.actions.find((a) => a.primary); if (!body.dataset || !('planmanyDialog' in body.dataset || body.dataset.planweb)) { if (!backed && o.actions.some((a) => a.value === 'back')) { backed = true; return 'back'; } return primary.value; } document.body.appendChild(body);
        try {
          await wait(0); const q = (sel) => body.querySelector(sel);
          if ('planmanyDialog' in body.dataset) { seen.push('pick'); const twin = q(`[data-planmany="${was.id}"]`); assert.ok(!twin.checked); twin.checked = true; twin.dispatchEvent(new Event('change')); assert.ok(!primary.check() && shown.pop().includes('Två versioner'), 'one version of each'); twin.checked = false; twin.dispatchEvent(new Event('change')); assert.ok(primary.check()); return true; }
          seen.push('look'); assert.ok(q('[data-planweb-field="stage"]').hidden && !q('[data-planweb-part="files"]')); assert.equal(q('[data-planweb-personal]').dataset.planwebPersonal, '1'); assert.equal(q('[data-planweb-field="heading"]').value, 'Detaljplaner i Testköping'); assert.ok(primary.check(), shown.join(' | ')); return true;
        } finally { body.remove(); }
      };
      const made = await own.create(ctx); assert.ok(made && saved.length === 1, shown.join(' | ')); assert.deepEqual(seen, ['pick', 'pick', 'look'], 'back from the review once (D4)'); assert.equal((await datasets.list()).length, count, 'the copies are gone'); assert.ok(!dec(made.entries['index.html']).includes('070-123') && !dec(made.entries['karta.js']).includes('070-123'));
      const kept = await idb.getSetting(KEY, null); assert.deepEqual([kept.settings.left, Object.keys(kept.known.plan)], [[was.id], ['dp-1', 'x-dp-1']]);
    } finally { await idb.deleteSetting(KEY); await clearAll(); }
  }, 120000);

  test('plan web many: Dela lets go of each plan when it has been read, for the browser has no memory for an engine to each of some hundreds (P-1619)', async (assert) => {
    await load(); const own = D.require('ui/share/plan-web-many'); const idb = D.require('platform/storage/idb'); const list = []; const KEY = 'plan-web.alla.testkoping'; let most = 0; let made = null;
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => o.actions.find((a) => a.primary).value } }, shell: { log() {} }, store: { get: () => ({ datasets: list, trash: [], selectedId: list[0].id }) }, services: { datasets, files: { safeName: (n, e) => `${n}.${e}`, download() {}, pick: async () => [] } } };
    const count = () => list.filter((d) => datasets.isOpen(d.id)).length; const off = datasets.subscribe(() => { most = Math.max(most, count()); });
    try {
      await idb.deleteSetting(KEY); for (let i = 0; i < 10; i++) list.push(await datasets.get((await make('Plan ' + i, Object.assign({}, EAST, { shift: [0.005 * i, 0], prefix: `n${i}-`, facts: { objektid: `n${i}-dp-1`, namn: 'Plan ' + i } }))).id));
      await datasets.flushSaves(); for (const d of list.slice(1)) datasets.close(d.id); most = 0; made = await own.create(ctx); assert.ok(made && JSON.parse(dec(made.entries['data/detaljplaner-i-testkoping.geojson'])).features.length > 10);
      assert.deepEqual([datasets.isOpen(list[0].id), count()], [true, 1], 'the one that was open is, and no other'); assert.ok(most <= 2, 'open at a time: ' + most);
    } finally { off(); await idb.deleteSetting(KEY); await clearAll(); }
  }, 120000);

  test('plan web: what is another in the planbeskrivning than in the earlier one, section by section and word by word', async (assert) => {
    await load(); const c = D.require('data/text-changes'); const S = (title, ...lines) => ({ title, lines });
    assert.deepEqual(c.compare([S('1 Syfte', 'Som förr.'), S('2 Buller', 'Vägen hörs lite här.', 'Bort med det gamla.'), S('3 Lera', 'x')], [S('1 Bakgrund', 'Ny text.'), S('2 Syfte', 'Som  förr.'), S('3 Buller', 'Vägen hörs mycket här.')]), [
      { op: 'added', title: '1 Bakgrund', at: 0, changes: [{ op: 'in', text: 'Ny text.' }] },
      { op: 'changed', title: '3 Buller', at: 2, changes: [{ op: 'changed', from: [{ text: 'Vägen hörs', other: false }, { text: ' lite', other: true }, { text: ' här.', other: false }], to: [{ text: 'Vägen hörs', other: false }, { text: ' mycket', other: true }, { text: ' här.', other: false }] }, { op: 'out', text: 'Bort med det gamla.' }] },
      { op: 'removed', title: '3 Lera', at: -1, changes: [{ op: 'out', text: 'x' }] }]);
    try {
      const web = D.require('docgen/plan-web'); const detail = D.require('docgen/plan-web-detail'); const word = D.require('docgen/word-html'); const w = D.require('tests/fixtures/word-file'); const model = await web.gather((await make('Kvarnen', { later: true })).id); await detail.describe(model, { name: 'Planbeskrivning.docx', bytes: await w.dp() });
      const same = async (bytes) => { model.other = { rows: model.rows, crs: model.crs, label: 'Samråd 2026', doc: await word.read(bytes) }; if (web.textsOf(model).some((x) => x.includes('070-123'))) web.change(model, new Map(web.textsOf(model).filter((x) => x.includes('070-123')).map((x) => [x, '[***]']))); const made = await web.build(model, { stage: 'arbete' }); return new DOMParser().parseFromString(dec(made.entries['index.html']), 'text/html').querySelector('#andringar'); };
      const alike = await same(await w.dp()); assert.ok(alike.textContent.includes('Texten i planbeskrivningen är densamma som i Samråd 2026.') && !alike.querySelector('details'), alike.textContent);
      const el = await same(await w.docx([w.h(1, 'Planens syfte'), w.p('Syftet är att pröva kontor.'), w.h(1, 'Planeringsförutsättningar'), w.h(2, 'Buller'), w.p('Vägen hörs.'), w.p('Fråga <1> till 070-123 45 67.'.replace('<1>', '&lt;1&gt;')), w.h(1, 'Kostnader'), w.p('Inga.')].join('')));
      const parts = Array.from(el.querySelectorAll('details')); const of = (name) => parts.find((x) => x.querySelector('summary').textContent.startsWith(name)); assert.deepEqual([of('Planens syfte').querySelector('del').textContent, of('Planens syfte').querySelector('ins').textContent], ['kontor', 'bostäder']); assert.deepEqual(c.compare([S('A', 'Vägen hörs lite.', 'Helt annat stycke.')], [S('A', 'Vägen hörs.', 'Ny mening om skolan.')])[0].changes.map((x) => x.op), ['changed', 'out', 'in'], 'a full stop is no other word, and what is gone comes first');
      assert.ok(of('Buller').textContent.includes('[***]') && !el.textContent.includes('070-123'), 'the earlier text is looked through too'); assert.ok(of('Kostnader').textContent.includes('borttaget avsnitt') && !of('Kostnader').querySelector('a')); assert.ok(of('Geotekniska').textContent.includes('nytt avsnitt'));
      for (const a of el.querySelectorAll('details a')) assert.ok(el.ownerDocument.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))), a.outerHTML);
    } finally { await clearAll(); }
  }, 120000);
})();
