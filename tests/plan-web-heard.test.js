// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The websites of a comprehensive and a detailed plan tried with more than a small plan holds (P-1536): hundreds of areas with wordings as
 * long as they come, a planbeskrivning after Lantmäteriet's Planbeskrivning 2.0, the papers as PDF files; and what somebody hears who does
 * not see the page: the landmarks, the headings and the names, the order of the keyboard, what is said by itself and where the focus is
 * after each step, in a wide window, on a phone and on paper. All plans are made up. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const a11y = D.require('tests/a11y');
  const load = () => D.ensure(['planweb', 'dela', 'bearbeta'], () => null); const dec = (b) => new TextDecoder().decode(b); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const until = async (assert, what, fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); };
  const created = []; const frames = []; const clearAll = async () => { while (frames.length) frames.pop().remove(); while (created.length) await datasets.remove(created.pop()).catch(() => {}); };
  const site = () => D.require('tests/fixtures/plan-web-plan'); const words = (e) => String(e.textContent).replace(/\s+/g, ' ').trim();
  const WIDE = 'width:1400px; height:900px;'; const PHONE = 'width:390px; height:800px;';
  /** The page in a frame, its links to places in itself followed as they are outside one. */
  const open = async (made, hash = '', size = WIDE) => { const x = await site().open(made, hash, size); frames.push(x.frame); x.doc.addEventListener('click', (/** @type {any} */ e) => { const a = e.target.closest('a[href^="#"]'); if (a && !e.defaultPrevented) { e.preventDefault(); x.win.location.hash = a.getAttribute('href'); } }); return x; };
  const press = (x, el, key) => el.dispatchEvent(new x.win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const shift = (over) => Object.assign({ heading: 'Detaljplan för Kvarnen', publisher: 'Testköping', stage: 'samrad', from: '2026-01-01', till: '2099-01-01', comments: 'https://e.example.se/svar' }, over);
  /** A detailed plan's page made. @param {any} [o] as plan-web-plan's make, with `text` the planbeskrivning's file, `papers` and `other` */
  async function detailed(o = {}) {
    const web = D.require('docgen/plan-web'); const ds = await site().make('DP Hörd', o); created.push(ds.id); const model = await web.gather(ds.id); const said = o.text ? await D.require('docgen/plan-web-detail').describe(model, { name: 'Planbeskrivning.docx', bytes: o.text }) : null;
    if (o.papers) model.papers = o.papers; if (o.other) model.other = o.other; return { model, said, made: await web.build(model, shift(), { today: '2026-12-23' }) };
  }
  const page = (made) => new DOMParser().parseFromString(dec(made.entries['index.html']), 'text/html');

  test('plan web P-1536: a planbeskrivning 2.0 ties its extents to the provisions by their identities, one within another and one of several, and tells what has no text', async (assert) => {
    await load(); const w = D.require('tests/fixtures/word-file');
    try {
      const { model, said, made } = await detailed({ text: await w.pb() }); assert.deepEqual(said, { linked: 'file', motives: 2, other: false }); assert.deepEqual(model.missing, ['Saknas_1']); assert.deepEqual(D.require('docgen/plan-web').report(model).missing, ['Saknas_1']);
      const doc = page(made); const rule = (id) => words(doc.getElementById('bestammelse/' + id)); assert.ok(rule('h-1').includes('Motiv: Husen får inte bli högre än kvarnen.'), rule('h-1')); for (const id of ['n-1', 'u-1']) assert.ok(rule(id).includes('Motiv: Marken närmast gatan hålls fri så att man ser.'), rule(id)); assert.ok(rule('e-1').includes('Tomten ska rymma en trädgård.'), 'the plan\'s own data goes first'); assert.ok(rule('t-1').includes('Inget motiv finns'), 'what is said of noise is no reason');
      const at = (name) => doc.getElementById('avsnitt/' + name).closest('article'); const to = (name) => Array.from(at(name).querySelectorAll('a[href^="#bestammelse/"]')).map((a) => a.getAttribute('href').slice(13)).sort();
      assert.deepEqual([to('Motiv_h1'), to('Motiv_n1_u1'), to('Buller_1'), to('Buller_2')], [['h-1'], ['n-1', 'u-1'], ['b-1'], ['t-1']], 'an area leads to the use it has'); assert.ok(words(at('Syfte_1')).includes('hela'), words(at('Syfte_1')));
      const all = words(doc.querySelector('#text')); for (const s of ['Syftet är att pröva bostäder vid kvarnen.', 'Bullret från vägen är lågt.', 'Trädet dämpar inte ljudet.', 'Vägen byggs om.', '54 dBA']) assert.equal(all.split(s).length, 2, 'once: ' + s); assert.ok(!all.includes('Saknas_1'));
      assert.ok(!doc.querySelector('article > .liten .liten'), 'nothing guessed by the words');
      // A section without a heading of its own has a name, and the focus comes to it.
      const x = await open(made, '#avsnitt/Motiv_n1_u1'); const art = x.$('[id="avsnitt/Motiv_n1_u1"]').closest('article'); const label = String(art.getAttribute('aria-label')); const LAST = 'Motiv till planbestämmelser, '; assert.ok(label.startsWith(LAST) && label.length > LAST.length + 3, label); assert.ok(!art.querySelector('h2, h3') && !at('Motiv_h1').hasAttribute('aria-label'), 'the first one stands with the heading'); assert.ok(Array.from(doc.querySelectorAll('article')).every((e) => e.dataset.titel), 'every part of the text has a title'); assert.equal(x.doc.activeElement, art); assert.ok(x.$('#kartrubrik').textContent.includes(label.slice(LAST.length).split(',')[0]), x.$('#kartrubrik').textContent + ' | ' + label);
      const wrong = await detailed({ text: await w.pb('dp-2') }); assert.ok(wrong.said.other, 'the description of another plan is told');
    } finally { await clearAll(); }
  }, 120000);

  test('plan web P-1536: a large plan with hundreds of areas and long wordings is made in time, told whole and holds its width', async (assert) => {
    await load(); const { X, Y, large } = site();
    try {
      const N = 240; const t0 = performance.now(); const { made } = await detailed({ rows: large(N) }); const took = performance.now() - t0; assert.ok(took < 90000, 'made in ' + Math.round(took) + ' ms');
      const doc = page(made); assert.equal(doc.querySelectorAll('[id^="yta/"]').length, N, 'every area in words'); const said = words(doc.querySelector('#omraden')); assert.ok(said.includes('Högsta byggnadsarea är 375 m²') && said.includes('Fasadutformningsbestämmelse'), 'every provision'); const ids = Array.from(doc.querySelectorAll('[id]')).map((e) => e.id); assert.equal(new Set(ids).size, ids.length);
      const size = Math.round(Object.entries(made.entries).filter(([n]) => ['index.html', 'karta.js'].includes(n)).reduce((n, [, b]) => n + b.byteLength, 0) / 1000); assert.ok(size < 6000, size + ' kB');
      const t1 = performance.now(); const x = await open(made); const opened = performance.now() - t1; assert.ok(opened < 15000, 'opened in ' + Math.round(opened)); const map = x.$('#kartyta').dmMap; const O = x.win.ol; const at = (lon, lat) => O.proj.fromLonLat([X + lon, Y + lat]); const click = (lon, lat) => map.dispatchEvent({ type: 'singleclick', coordinate: at(lon, lat), pixel: [0, 0] }); const panel = x.$('#valt'); const named = () => map.getLayers().getArray().some((l) => l.getSource().getFeatures().some((f) => f.get('look')));
      await until(assert, 'the designations, or the word that they need more room', () => named() !== !x.$('.kartnotis').hidden); map.getView().setCenter(at(0.0009, 0.0002)); map.getView().setResolution(0.2); map.renderSync(); await until(assert, 'the designations near', () => named() && x.$('.kartnotis').hidden);
      // Everything that holds, long as it is, inside the panel and with the long reason folded.
      click(0.0008, 0.0001); assert.ok(words(panel).includes('Det gäller hus 2.') && panel.querySelector('details summary'), words(panel).slice(0, 300)); assert.ok(panel.scrollHeight > panel.clientHeight && panel.scrollWidth <= panel.clientWidth + 1, 'it rolls down and not sideways'); assert.ok(panel.offsetHeight <= x.$('#kartyta').offsetHeight * 0.6, 'the map is still there'); const top = panel.querySelector('.rad .knapp').getBoundingClientRect(); panel.scrollTop = 400; assert.ok(Math.abs(panel.querySelector('.rad .knapp').getBoundingClientRect().top - top.top) < 20, 'the way to close it stays');
      click(0.0056, 0.0001); assert.ok(words(panel).includes('Fasadutformningsbestämmelse') && panel.scrollWidth <= panel.clientWidth + 1, 'the word no line holds: ' + panel.scrollWidth + ' ' + panel.clientWidth);
      const field = x.$('#sokord'); field.value = 'byggnadsarea'; field.dispatchEvent(new x.win.Event('input', { bubbles: true })); await until(assert, 'hits', () => x.$('#traffar li')); assert.ok(x.doc.querySelectorAll('#traffar li').length <= 90 && x.$('#innehall').scrollWidth <= x.$('#innehall').clientWidth + 1);
      const z = await open(made, '#bestammelse/f-9', PHONE); await until(assert, 'the provision', () => /^f/.test(z.$('#valt h2').textContent)); assert.ok(z.$('#valt').scrollWidth <= z.$('#valt').clientWidth + 1 && z.doc.documentElement.scrollWidth <= 390, 'on a phone: ' + z.doc.documentElement.scrollWidth); for (const d of z.doc.querySelectorAll('#omraden details')) d.open = true; assert.ok(z.doc.documentElement.scrollWidth <= 390, 'the list too'); z.$('#valt .rad button').getBoundingClientRect(); assert.ok(z.$('#valt .rad button').getBoundingClientRect().right <= 390);
      return `${N} areas: made in ${Math.round(took)} ms, ${size} kB, opened in ${Math.round(opened)} ms`;
    } finally { await clearAll(); }
  }, 240000);

  test('plan web P-1536: the papers as PDF files are looked through by their text, follow byte for byte under names of their own, and the list of owners is stopped', async (assert) => {
    await load(); const { look } = D.require('docgen/plan-web-papers'); const office = D.require('docgen/builders-office'); const pdf = async (md, title) => new Uint8Array(await (await office.toPdf(D.require('docgen/markdown').parse(md), { title })).arrayBuffer()); const file = (name, bytes) => new File([bytes], name);
    try {
      const lines = Array.from({ length: 60 }, (_x, i) => `Yttrande ${i + 1}: Kommunen har läst synpunkten och ändrar planen där det behövs, så att gatan blir säker för den som går.\n`).join('\n'); const one = await pdf('# Samrådsredogörelse\n\n' + lines + '\nRing 070-123 45 67 för frågor.\n', 'Samrådsredogörelse'); const two = await pdf('# Bullerutredning\n\nBullret är lågt.\n', 'Buller');
      const got = await look(file('Samrådsredogörelse.pdf', one)); assert.deepEqual([got.stop, got.ending, got.found, got.unread, got.remarks], ['', 'pdf', 1, false, 0]); const plain = await look(file('Utredning.pdf', two)); assert.deepEqual([plain.stop, plain.found, plain.unread], ['', 0, false]);
      const owners = await pdf('# Bilaga\n\nText.\n\n# Fastighetsförteckning\n\n' + Array.from({ length: 12 }, (_x, i) => `Kvarnen ${i + 1}, Test Testsson, Provgatan ${i + 1}\n`).join('\n'), 'Bilaga'); assert.equal((await look(file('bilaga 7.pdf', owners))).stop, 'list', 'the list under another name');
      assert.equal((await look(file('skannad.pdf', D.require('tests/fixtures/word-file').notedPdf()))).unread, true, 'a page without text is for a person to look at'); assert.equal((await look(file('trasig.pdf', new TextEncoder().encode('%PDF-1.4 slut')))).stop, 'broken');
      const { made } = await detailed({ papers: [Object.assign({ sort: 'samradsredogorelse' }, got), Object.assign({ sort: 'underlag' }, plain), Object.assign({ sort: 'underlag' }, plain)] }); const links = Array.from(page(made).querySelectorAll('#handlingar a')); assert.equal(links.length, 3); const paths = links.map((a) => a.getAttribute('href')); assert.equal(new Set(paths).size, 3, paths.join()); assert.ok(paths.every((p) => /^handlingar\/[a-z0-9-]+\.pdf$/.test(p)));
      const same = (a, b) => a.byteLength === b.byteLength && a.every((v, i) => v === b[i]); assert.deepEqual(links.map((a) => same(made.entries[a.getAttribute('href')], /Samrådsredogörelse/.test(words(a)) ? one : two)), [true, true, true]); assert.ok(links.every((a) => /PDF, [\d,]+ (kB|MB)/.test(words(a.parentElement)))); assert.deepEqual(await D.require('docgen/web-package').check(await D.require('platform/storage/zip').readZip(made.blob)), []);
    } finally { await clearAll(); }
  }, 120000);

  /** What a screen reader is given of a page as it stands: faults in names, roles and references, the headings' steps and the landmarks. */
  function heard(assert, x, when) {
    assert.deepEqual(a11y.audit(x.doc.body).map((p) => p.rule + ': ' + p.element), [], when);
    const shown = (sel) => Array.from(x.doc.querySelectorAll(sel)).filter((e) => a11y.exposed(e)); const levels = shown('h1, h2, h3, h4, h5, h6').map((e) => Number(e.tagName[1])); levels.forEach((n, i) => assert.ok(!i || n <= levels[i - 1] + 1, `${when}: a heading steps from ${levels[i - 1]} to ${n}: ${words(shown('h1, h2, h3, h4, h5, h6')[i])}`)); assert.equal(levels.filter((n) => n === 1).length <= 1, true, when);
    const marks = shown('main, nav, header, footer, [role="search"], [role="region"], section[aria-label]').map((e) => e.tagName + '|' + (e.getAttribute('role') || '') + '|' + (e.getAttribute('aria-label') || '')); assert.equal(new Set(marks).size, marks.length, when + ', places told apart: ' + marks.join(', '));
    // A button is found by the words that stand on it, and no two with one name lead to different things.
    const by = new Map(); for (const b of shown('main button[data-lank], main button[data-visa], main button[data-andring]:not([data-andring="alla"]), #valt button[data-lank]')) { const name = a11y.nameOf(b); assert.ok(name.startsWith(words(b)) && name.length > words(b).length + 2, when + ': ' + name); const to = b.dataset.lank || b.dataset.andring || b.closest('article').id; if (!b.closest('#valt')) { assert.ok(!by.has(name) || by.get(name) === to, when + ', two of one name: ' + name); by.set(name, to); } }
  }
  /** What the keyboard comes to, in order. */
  const stops = (x) => Array.from(x.doc.querySelectorAll('a[href], button, input, summary, [tabindex="0"]')).filter((e) => a11y.exposed(e) && !e.disabled);
  const focus = (x) => x.doc.activeElement;

  test('plan web P-1536: a comprehensive plan as it is heard: names, order, what is said by itself and where the focus is after each step', async (assert) => {
    await load(); const kit = site();
    try {
      const made = await kit.reading({ letters: true }); created.push(made.dataset); const x = await open(made); await until(assert, 'the map', () => x.$('#kartyta').dmMap); heard(assert, x, 'as it opens'); const map = x.$('#kartyta').dmMap; const O = x.win.ol; const middle = (lon, lat) => { const v = map.getView(); v.cancelAnimations(); v.setCenter(O.proj.fromLonLat([kit.X + lon, kit.Y + lat])); map.renderSync(); };
      // The keyboard goes as the eye does: the ways past, the search and the contents, the map, the boundary, the text.
      const order = stops(x); const nth = (sel) => order.indexOf(x.$(sel)); assert.deepEqual(order.slice(0, 3).map((e) => e.className), ['hoppa', 'hoppa', 'hoppa']); const row = ['.hoppa', '.skede a', '#sokord', '#innehall nav a', '#kartyta', '.ol-zoom button', '#folj', '#grans', '#text button', '#text article a', '#omraden summary', 'footer a'].map(nth); assert.ok(row.every((n, i) => n >= 0 && (!i || n > row[i - 1])), row.join());
      assert.equal(x.$('#kartyta').getAttribute('role'), 'application'); assert.ok(/Enter/.test(x.$('#kartyta').getAttribute('aria-label'))); assert.equal(x.$('#kartsvar').getAttribute('role'), 'status'); assert.equal(x.$('#meddelande').getAttribute('role'), 'alert');
      // Enter tells what lies in the middle of the map, Esc goes back to it; where nothing lies that is said, and the focus stays.
      x.$('#kartyta').focus(); middle(0.04, 0.006); press(x, x.$('#kartyta'), 'Enter'); assert.equal(focus(x), x.$('#valt h2')); assert.equal(words(focus(x)), 'Industrin'); heard(assert, x, 'an area told'); press(x, focus(x), 'Escape'); assert.ok(x.$('#valt').hidden && focus(x) === x.$('#kartyta'));
      middle(0.04, 0.018); press(x, x.$('#kartyta'), 'Enter'); await until(assert, 'nothing here, said', () => x.$('#kartsvar').textContent === 'Inget område ligger mitt i kartan.'); assert.equal(focus(x), x.$('#kartyta')); for (const b of x.doc.querySelectorAll('[data-lager]')) if (!b.checked) b.click(); x.$('#kartyta').focus(); middle(0.008, 0.007); press(x, x.$('#kartyta'), 'Enter'); assert.ok(x.$('#valt .traffad') && focus(x) === x.$('#valt h2'), 'several'); heard(assert, x, 'several told'); x.$('#valt .traffad h3 button').click(); assert.equal(focus(x), x.$('#valt h2')); press(x, focus(x), 'Escape');
      // From the contents to the heading of the section, and its row is the one that is read.
      const link = x.$('#innehall nav a[href="#avsnitt/op_kultur"]'); link.focus(); link.click(); await until(assert, 'the heading of the section', () => x.$('[id="avsnitt/op_kultur"]').classList.contains('vald') && focus(x) === x.$('[id="avsnitt/op_kultur"] h3')); assert.equal(link.getAttribute('aria-current'), 'location'); assert.equal(x.doc.querySelectorAll('[aria-current]').length, 1);
      // From the list of areas to the map, and back to the same row.
      const list = x.$('#omraden details'); list.open = true; const from = list.querySelector('li a'); from.focus(); from.click(); await until(assert, 'told', () => !x.$('#valt').hidden && focus(x) === x.$('#valt h2')); press(x, focus(x), 'Escape'); assert.equal(focus(x), from);
      // What is copied or not is said, and the button keeps the focus and gets its words back; its name begins with what stands on it.
      const copy = x.$('[id="avsnitt/op_kajen"] [data-lank]'); const name = a11y.nameOf(copy); assert.equal(name, 'Kopiera länk: Kajen och bostäderna'); copy.focus(); copy.click(); await until(assert, 'said', () => /Länken är kopierad|Kopiera adressen/.test(x.$('#kartsvar').textContent)); assert.ok(words(copy) !== 'Kopiera länk' && a11y.nameOf(copy) === words(copy) + ': Kajen och bostäderna', a11y.nameOf(copy)); copy.click(); await wait(100); await until(assert, 'its own words again, also after two presses', () => words(copy) === 'Kopiera länk' && a11y.nameOf(copy) === name);
      // Hits are counted aloud; a section that is gone takes the focus to the words about it.
      const field = x.$('#sokord'); field.value = 'lindar'; field.dispatchEvent(new x.win.Event('input', { bubbles: true })); await until(assert, 'counted', () => x.$('#traffantal').textContent === '2 träffar'); assert.equal(x.$('#traffantal').getAttribute('role'), 'status'); heard(assert, x, 'hits'); x.win.location.hash = '#avsnitt/op_borta'; await until(assert, 'told', () => !x.$('#meddelande').hidden); assert.equal(focus(x), x.$('#meddelande'));
      // On a phone: the contents as a dialog with a name, alone in reach while it is open.
      const z = await open(made, '', PHONE); heard(assert, z, 'on a phone'); const b = z.$('#oppnainnehall'); b.focus(); b.click(); const sheet = z.$('#innehall'); assert.deepEqual([sheet.getAttribute('role'), sheet.getAttribute('aria-modal'), sheet.getAttribute('aria-label'), b.getAttribute('aria-expanded')], ['dialog', 'true', 'Innehåll och sök', 'true']); assert.ok(stops(z).every((e) => sheet.contains(e)), 'nothing beside it'); heard(assert, z, 'the sheet'); z.$('#innehall nav a[href="#avsnitt/op_kajen"]').click(); await until(assert, 'the heading', () => focus(z) === z.$('[id="avsnitt/op_kajen"] h3')); assert.ok(!sheet.hasAttribute('role') && b.getAttribute('aria-expanded') === 'false');
      z.$('#dolj').click(); z.$('[id="avsnitt/op_kajen"] [data-visa]').click(); assert.ok(!z.doc.body.classList.contains('utan-karta') && z.$('#dolj').getAttribute('aria-expanded') === 'true', 'the map comes back when it is asked for');
    } finally { await clearAll(); }
  }, 120000);

  test('plan web P-1536: a detailed plan as it is heard, with a planbeskrivning 2.0 and an earlier version beside it', async (assert) => {
    await load(); const kit = site(); const w = D.require('tests/fixtures/word-file');
    try {
      const first = await detailed({}); const { made } = await detailed({ later: true, text: await w.pb(), other: { rows: first.model.rows, crs: first.model.crs, label: 'Samråd 2026' }, papers: [{ sort: 'program', url: 'https://e.example.se/program' }] });
      for (const [size, when] of [[WIDE, 'wide'], [PHONE, 'on a phone']]) {
        const x = await open(made, '', size); await until(assert, 'the map', () => x.$('#kartyta').dmMap); for (const d of x.doc.querySelectorAll('details')) d.open = true; heard(assert, x, when); const map = x.$('#kartyta').dmMap; const O = x.win.ol; const v = map.getView(); v.cancelAnimations(); v.setCenter(O.proj.fromLonLat([kit.X + 0.0008, kit.Y + 0.0002])); map.renderSync();
        x.$('#kartyta').focus(); press(x, x.$('#kartyta'), 'Enter'); assert.equal(words(focus(x)), 'Här gäller'); assert.equal(focus(x), x.$('#valt h2')); heard(assert, x, when + ', told'); press(x, focus(x), 'Escape'); assert.equal(focus(x), x.$('#kartyta'), when);
        const button = x.$('#mitt'); button.focus(); button.click(); assert.equal(focus(x), x.$('#valt h2')); press(x, focus(x), 'Escape'); assert.equal(focus(x), button, when + ': back to the button');
        const from = x.$('[id="yta/b-2"] a[href="#yta/b-2"]'); assert.ok(/^Visa på kartan ?: B Bostäder/.test(words(from)), words(from)); from.focus(); from.click(); await until(assert, 'the area', () => focus(x) === x.$('#valt h2') && words(focus(x)).includes('yta 2')); heard(assert, x, when + ', an area'); press(x, focus(x), 'Escape'); assert.equal(focus(x), from, when + ': back to the row');
      }
      // A text that begins below the level of the contents, which are hidden on a phone (P-2673).
      const bare = await open((await detailed({ text: await w.pb() })).made, '', PHONE); for (const d of bare.doc.querySelectorAll('details')) d.open = true; heard(assert, bare, 'the text alone, on a phone');
      const still = page(made); assert.ok(still.querySelector('html[lang="sv"]') && still.querySelector('noscript').innerHTML.includes('alt='), 'without script the map has words'); assert.ok(Array.from(still.querySelectorAll('.tabell')).every((e) => e.getAttribute('aria-label')), 'a table that can be rolled has a name');
    } finally { await clearAll(); }
  }, 120000);

  test('plan web P-1536: on paper both sites have the contents, the map, what is told and the whole text, in the reader\'s order and no wider than the sheet', async (assert) => {
    await load(); const kit = site(); const w = D.require('tests/fixtures/word-file'); const KEY = 'dataspatium-web.text'; const was = localStorage.getItem(KEY);
    try {
      localStorage.setItem(KEY, '200'); const op = await kit.reading({ letters: true }); created.push(op.dataset); const dp = (await detailed({ rows: kit.large(40), text: await w.pb() })).made;
      for (const [made, hash, what] of /** @type {any[]} */ ([[op, '#omrade/a-2', 'Hamnen'], [dp, '#yta/y-1', 'B Bostäder']])) {
        const x = await open(made, hash, 'width:681px; height:960px;'); await until(assert, 'told', () => x.$('#valt h2')); const style = x.$('style'); const css = style.textContent;
        // The rules of paper on the screen, and those of the screen alone away.
        style.textContent = css.replace(/@media print\{/g, '@media all{').replace(/@media screen and [^{]*\{/g, '@media not all{'); x.win.dispatchEvent(new x.win.Event('beforeprint')); await wait(100);
        const box = (sel) => x.$(sel).getBoundingClientRect(); const px = (sel) => parseFloat(x.win.getComputedStyle(x.$(sel)).fontSize); const seen = (e) => e.getClientRects().length > 0;
        assert.ok(box('#innehall nav').bottom <= box('#kartyta').top + 1 && box('#kartyta').bottom <= box('#valt').top + 1 && box('#valt').bottom <= box('#text').top + 1 && box('#text').bottom <= box('footer').top + 1, what + ': ' + ['#innehall nav', '#kartyta', '#valt', '#text', 'footer'].map((s) => Math.round(box(s).top) + '–' + Math.round(box(s).bottom)).join(', '));
        assert.ok(words(x.$('#valt')).includes(what) && x.$('#valt').scrollHeight <= x.$('#valt').clientHeight + 1, 'all of what is told'); assert.ok(x.doc.documentElement.scrollWidth <= 682, what + ', width ' + x.doc.documentElement.scrollWidth + ': ' + Array.from(x.doc.body.querySelectorAll('*')).filter((e) => e.getBoundingClientRect().right > 683).slice(0, 4).map((e) => e.outerHTML.slice(0, 90)).join(' '));
        assert.deepEqual(Array.from(x.doc.querySelectorAll('button:not(.traffad button), input, #last, #lastdel, #grans, .kartrubrik, .kartnamn, .hoppa')).filter(seen).map((e) => e.outerHTML.slice(0, 80)), [], 'nothing to press'); assert.ok(Array.from(x.doc.querySelectorAll('main details')).every((d) => d.open), 'what is folded is unfolded'); assert.ok(Array.from(x.doc.querySelectorAll('#innehall nav a')).every(seen), 'all the contents');
        assert.ok(Math.abs(px('.brod p') - 14) < 0.2, 'the sheet\'s own size of text, not the screen\'s: ' + px('.brod p')); assert.ok(px('#text h2') > px('#text h3') && px('#text h3') > px('.brod p') && px('#omraden .liten') >= 12, [px('#text h2'), px('#text h3'), px('#omraden .liten')].join());
        if (made === op) { const breaks = () => Array.from(x.doc.querySelectorAll('.kapitel')).map((e) => x.win.getComputedStyle(e).breakBefore); assert.deepEqual(breaks(), ['auto', 'page', 'page'], 'the first chapter goes on after the map'); x.doc.body.classList.add('ett-kapitel'); assert.deepEqual(breaks(), ['auto', 'auto', 'auto'], 'as one printed alone does (P-1860)'); x.doc.body.classList.remove('ett-kapitel'); }
        x.win.dispatchEvent(new x.win.Event('afterprint')); style.textContent = css; assert.ok(!x.doc.body.classList.contains('utskrift') && !x.$('.avtryck') && Math.abs(px('.brod p') - 32) < 0.2, 'as it was');
        if (made !== op) continue;
        // Several areas told: their names are on the sheet too, although they are buttons on the screen.
        for (const b of x.doc.querySelectorAll('[data-lager]')) if (!b.checked) b.click(); const map = x.$('#kartyta').dmMap; const v = map.getView(); v.cancelAnimations(); v.setCenter(x.win.ol.proj.fromLonLat([kit.X + 0.008, kit.Y + 0.007])); map.renderSync(); press(x, x.$('#kartyta'), 'Enter'); style.textContent = css.replace(/@media print\{/g, '@media all{').replace(/@media screen and [^{]*\{/g, '@media not all{'); assert.deepEqual(Array.from(x.doc.querySelectorAll('.traffad h3 button')).filter(seen).map(words).sort(), ['Gamla staden', 'Hamnen']);
      }
    } finally { if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); await clearAll(); }
  }, 120000);
})();
