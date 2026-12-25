// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan as a website (P-1478–P-1481, P-1484): what the law asks for at each stage (data/plan-papers), the files looked through
 * before they may follow (docgen/plan-web-papers), the pages with all that holds area by area, the map that tells what holds at a place,
 * the lasting addresses into the next version, what changed, and the dialogs in Dela → Publicera. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['planweb', 'dela', 'bearbeta'], () => null);
  const enc = (s) => new TextEncoder().encode(s); const dec = (b) => new TextDecoder().decode(b); const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const until = async (assert, what, fn) => { for (let i = 0; i < 80; i++) { if (fn()) return; await wait(50); } assert.ok(fn(), what); };
  const wordFile = (name, bytes) => new File([bytes], name); const created = []; const clearAll = async () => { while (created.length) await datasets.remove(created.pop()).catch(() => {}); };
  const site = () => D.require('tests/fixtures/plan-web-plan'); const make = async (...a) => { const m = await site().make(...a); created.push(m.id); return m; };
  const shift = (over) => Object.assign({ heading: 'Detaljplan <1>', publisher: 'Testköping', stage: 'samrad', from: '2026-01-01', till: '2099-01-01', comments: 'https://e.example.se/svar' }, over);

  test('plan web detail: what the law asks for at each stage, the shortest times and the list that is kept off the website', async (assert) => {
    await load(); const p = D.require('data/plan-papers');
    assert.deepEqual(p.lacking('samrad', 'standard', {}), { missing: ['handlaggning'], ask: ['planbeskrivning', 'underlag', 'grundkarta', 'program', 'avtal', 'avgransning'] });
    assert.deepEqual(p.lacking('granskning', 'utokat', { planbeskrivning: 'there', grundkarta: 'none', program: 'none', underlag: 'text', granskningsutlatande: 'none' }), { missing: ['samradsredogorelse'], ask: [] }); assert.ok(p.lacking('granskning', 'standard', {}).ask.includes('samradsredogorelse'), 'in the standard procedure it may be in the later statement');
    assert.deepEqual(p.lacking('antagen', 'standard', { planbeskrivning: 'there' }).missing, ['granskningsutlatande', 'protokoll']); assert.deepEqual(p.lacking('lagakraft', 'standard', {}), { missing: [], ask: [] });
    assert.equal(p.tooShort('granskning', 'standard', '2026-03-01', '2026-03-13').days, 14); assert.equal(p.tooShort('granskning', 'standard', '2026-03-01', '2026-03-14'), null); assert.equal(p.tooShort('granskning', 'miljo', '2026-03-01', '2026-03-29').days, 30); assert.equal(p.tooShort('samrad', 'standard', '2026-03-01', '2026-03-02'), null); assert.equal(p.threeWeeks('2026-02-20'), '2026-03-12');
    for (const x of ['Fastighetsförteckning.pdf', 'fastighetsagarforteckning_2026.docx', 'Fastighetsfo\u0308rteckning.pdf', 'Bilaga 3 fastighetsförteckning.pdf']) assert.ok(p.isOwnersList(x), x);
    assert.ok(p.isOwnersList('bilaga.pdf', [{ text: 'Fastighetsförteckning tillhörande detaljplan' }])); assert.ok(!p.isOwnersList('planbeskrivning.pdf', [{ text: 'Planbeskrivning' }, { text: 'Till planen hör plankarta, fastighetsförteckning och grundkarta.' }]));
    // The words of every paper, need, stage and procedure are there.
    for (const s of p.SORTS) assert.ok(t('planweb.paper.' + s) !== 'planweb.paper.' + s, s); for (const s of p.PROCEDURES) assert.ok(t('planweb.procedure.' + s) !== 'planweb.procedure.' + s, s);
  });

  test('plan web detail: a file is looked through before it follows, and the fastighetsförteckning is stopped whatever it is called', async (assert) => {
    await load(); const { look } = D.require('docgen/plan-web-papers'); const w = D.require('tests/fixtures/word-file');
    assert.equal((await look(wordFile('Fastighetsförteckning.pdf', enc('%PDF-')))).stop, 'list'); assert.equal((await look(wordFile('x.pdf', enc('MZ...')))).stop, 'kind'); assert.equal((await look(wordFile('x.docx', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2])))).stop, 'broken');
    const table = w.table([['Fastighet', 'Ägare'], ['Kvarnen 1', 'Test Testsson']]);
    assert.equal((await look(wordFile('bilaga 2.docx', await w.docx(w.h(1, 'Planbeskrivning') + w.p('Text.') + w.p('Mer.') + w.p('Ännu mer.') + w.h(1, 'Fastighetsförteckning') + table)))).stop, 'list', 'a chapter with the list in another file');
    const marked = await look(wordFile('bilaga 3.docx', await w.marked())); assert.deepEqual([marked.stop, marked.cleaned.removed.comments, marked.cleaned.removed.changes], ['', 1, 11], 'the copy that would go along'); assert.equal((await look(wordFile('bilaga 4.pdf', w.notedPdf()))).remarks, 2);
    const named = await look(wordFile('beskrivning.docx', await w.docx(w.h(1, 'Planbeskrivning') + w.p('Till planen hör en fastighetsförteckning. Ring 070-123 45 67.')))); assert.deepEqual([named.stop, named.ending, named.found, named.unread], ['', 'docx', 1, false]);
    assert.deepEqual(await look(wordFile('karta.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]))).then((x) => [x.stop, x.ending, x.unread]), ['', 'png', true], 'a picture is for a person to look at');
  });

  /** The plan's page made: gathered, described and built. */
  async function built(o = {}, settings = {}, options = {}) {
    const web = D.require('docgen/plan-web'); const detail = D.require('docgen/plan-web-detail'); const model = await web.gather((await make('DP Prov', o)).id);
    const said = o.text === false ? null : await detail.describe(model, { name: 'Planbeskrivning.docx', bytes: await D.require('tests/fixtures/word-file').dp() }); if (o.papers) model.papers = o.papers; if (o.other) model.other = o.other;
    return { model, said, made: await web.build(model, shift(settings), Object.assign({ today: '2026-12-23' }, options)) };
  }

  test('plan web detail: the pages say in words all that holds area by area, with reasons, papers and the plan\'s data, and nothing inline', async (assert) => {
    await load(); const web = D.require('docgen/plan-web');
    try {
      const { model, said, made } = await built({ papers: [{ sort: 'grundkarta', name: 'Grundkarta <x>.pdf', ending: 'pdf', bytes: enc('%PDF-1') }, { sort: 'program', url: 'https://e.example.se/program?a=1&b=2' }] }); const files = Object.keys(made.entries).sort();
      assert.deepEqual(files, ['bilder/plankarta.svg', 'data/detaljplan-for-kvarnen-1-nationell.geojson', 'data/detaljplan-for-kvarnen-1.geojson', 'data/detaljplan-for-kvarnen-1.gpkg', 'handlingar/grundkarta-x.pdf', 'index.html', 'karta.js', 'licenser.txt', 'ol.js', 'sida.js', 'stil.css', 'tillganglighet.html']);
      assert.equal(said.linked, 'words', 'an ordinary Word file is tied by its words'); assert.ok(web.textsOf(model).some((x) => /070-123/.test(x)), 'the plan\'s own facts are looked through too');
      const html = dec(made.entries['index.html']); const doc = new DOMParser().parseFromString(html, 'text/html'); const words = doc.body.textContent.replace(/\s+/g, ' ');
      assert.ok(!doc.querySelector('form, style, iframe, [onclick]') && !Array.from(doc.scripts).some((s) => s.textContent) && !doc.querySelector('b > b'), 'nothing inline'); assert.ok(!/planweb\.|\{\w+\}|undefined|NaN/.test(words), (/.{40}(?:planweb\.|\{\w+\}|undefined|NaN).{40}/.exec(words) || [''])[0]);
      const ids = Array.from(doc.querySelectorAll('[id]')).map((e) => e.id); assert.equal(new Set(ids).size, ids.length, 'every id once: ' + ids.filter((x, i) => ids.indexOf(x) !== i));
      for (const a of doc.querySelectorAll('a[href^="#"]')) assert.ok(ids.includes(decodeURIComponent(a.getAttribute('href').slice(1))), a.outerHTML);
      for (const x of ['yta/b-1', 'yta/b-2', 'yta/g-1', 'bestammelse/b-1', 'bestammelse/b-2', 'bestammelse/e-1', 'bestammelse/p-1', 'bestammelse/a-1', 'handlingar']) assert.ok(ids.includes(x), x);
      // The whole and the part of an area, the provision on its border line, and what holds in the whole plan.
      const place = (id) => { const d = doc.getElementById('yta/' + id); const [whole, part] = Array.from(d.querySelectorAll('ul')).map((u) => u.textContent); return { name: d.querySelector('summary').textContent, whole, part: part || '' }; };
      const b1 = place('b-1'); assert.ok(b1.name.startsWith('B Bostäder <b>, yta 1') && /2,3 hektar/.test(b1.name), b1.name); assert.ok(b1.whole.includes('Högsta byggnadsarea') && !b1.whole.includes('nockhöjd'), b1.whole); assert.ok(b1.part.includes('Upp till +52,0 meter över nollplanet') && b1.part.includes('Marken får inte förses') && !b1.part.includes('Utfart'), b1.part);
      const b2 = place('b-2'); assert.ok(b2.whole.includes('Marklov') && b2.part.includes('Utfart får inte finnas') && b2.part.includes('Träd ska bevaras'), JSON.stringify(b2)); assert.ok(place('g-1').part.includes('Utfart') && !place('g-1').whole.includes('Marklov'), JSON.stringify(place('g-1')));
      assert.ok(/Gäller i hela planområdet ?p₁ Placering/.test(words), 'a provision without geometry'); assert.ok(words.includes('Genomförandetiden är 5 år'), 'the time');
      // The reason from the data, and from the description when the data has none.
      const e1 = doc.getElementById('bestammelse/e-1').textContent; assert.ok(e1.includes('Motiv: Tomten ska rymma en trädgård.'), e1); assert.ok(/Motiv:.*Grannen ska ha ljus/.test(doc.getElementById('bestammelse/p-1').textContent), doc.getElementById('bestammelse/p-1').textContent); assert.ok(doc.getElementById('bestammelse/a-1').textContent.includes('Inget motiv finns'));
      // From the text to the provisions and back.
      const linked = doc.getElementById('bestammelse/p-1').querySelector('a[href^="#avsnitt/"]'); const art = doc.getElementById(decodeURIComponent(linked.getAttribute('href').slice(1))).closest('article'); assert.ok(art.querySelector('a[href="#bestammelse/p-1"]') && art.dataset.omraden, art.outerHTML);
      assert.equal(doc.querySelector('#handlingar a[href^="handlingar/"]').textContent, 'Grundkarta: Grundkarta <x>.pdf'); assert.ok(doc.querySelector('#handlingar a[href="https://e.example.se/program?a=1&b=2"]')); assert.ok(words.includes('Det här är ett förslag till detaljplan. Det gäller inte än'));
      assert.ok(doc.querySelectorAll('.teckenforklaring svg').length >= 8 && !doc.querySelector('[data-lager]'), 'the plan\'s own signs'); assert.ok(/^<svg|^<\?xml/.test(dec(made.entries['bilder/plankarta.svg'])) && html.includes('<noscript>') && html.includes('src="bilder/plankarta.svg"'), 'the map without script');
      const geo = JSON.parse(dec(made.entries['data/detaljplan-for-kvarnen-1.geojson'])); assert.equal(geo.features.length, 9); assert.deepEqual(geo.features.find((f) => f.id === 'e-1').properties.motiv, ['Tomten ska rymma en trädgård.']); assert.equal(dec(made.entries['data/detaljplan-for-kvarnen-1.gpkg'].slice(0, 15)), 'SQLite format 3'); assert.ok(JSON.parse(dec(made.entries['data/detaljplan-for-kvarnen-1-nationell.geojson'])).features.length);
      assert.deepEqual([made.list.kind, made.list.hosts], ['detaljplan', []]); assert.deepEqual(await D.require('docgen/web-package').check(await D.require('platform/storage/zip').readZip(made.blob)), []); assert.ok(made.list.links.yta.includes('b-1') && made.list.links.bestammelse.includes('e-1')); assert.ok(dec(made.entries['sida.js']).startsWith('/* SPDX-License-Identifier: CC-BY-4.0') && /med Dataspatium\./.test(words), 'F661');
      // Masked, neither the page nor the plan's files hold it. At granskning the page says what the announcement must (PBL 5 kap. 19 § 10).
      web.change(model, new Map([[model.info.syfte, 'Syftet är att pröva bostäder. Ring [***].']])); const masked = await web.build(model, shift({ stage: 'granskning' })); for (const [name, bytes] of Object.entries(masked.entries)) assert.ok(name === 'ol.js' || !dec(bytes).includes('070-123'), name);
      assert.ok(dec(masked.entries['index.html']).includes('kan förlora rätten att överklaga')); assert.ok(!html.includes('kan förlora rätten'));
    } finally { await clearAll(); }
  }, 120000);

  test('plan web detail: in a browser a click tells all that holds there, addresses lead to it, and the designations are all there or none', async (assert) => {
    await load(); const { X, Y, open } = site(); const frames = [];
    try {
      const { made } = await built({}); const x = await open(made); frames.push(x.frame); const map = x.$('#kartyta').dmMap; assert.ok(map, 'the map'); const O = x.win.ol; const named = () => map.getLayers().getArray().some((l) => l.getSource().getFeatures().some((f) => f.get('look'))); let frames60 = 0; const beat = () => { frames60++; x.win.requestAnimationFrame(beat); }; x.win.requestAnimationFrame(beat); await until(assert, 'the designations as the page opens', () => named() || frames60 > 60).catch(() => {});
      assert.ok(named(), 'the designations as the page opens, before anybody touches the map: ' + JSON.stringify({ frames: frames60, size: map.getSize(), resolution: map.getView().getResolution(), rendered: map.isRendered(), note: Array.from(x.doc.querySelectorAll('.kartnotis'), (n) => [n.hidden, n.textContent]), scrolled: window.scrollY })); const at = (lon, lat) => O.proj.fromLonLat([X + lon, Y + lat]); const click = (lon, lat) => map.dispatchEvent({ type: 'singleclick', coordinate: at(lon, lat), pixel: [0, 0] });
      const panel = () => x.$('#valt').textContent.replace(/\s+/g, ' ');
      click(0.0008, 0.001); assert.ok(!x.$('#valt').hidden && ['Här gäller', 'B Bostäder <b>', 'e₁ Högsta byggnadsarea är 200 m²', 'Upp till +52,0', 'Motiv: Tomten ska rymma', 'p₁ Placering', 'Genomförandetiden'].every((s) => panel().includes(s)), panel()); assert.ok(!/Marken får inte|Marklov|Gata/.test(panel()), panel());
      assert.ok(/^#plats\/59\.27100\d,15\.20080\d$/.test(x.win.location.hash), x.win.location.hash); assert.equal(x.$('#valt [data-lank]').dataset.lank, x.win.location.hash);
      click(0.0025, 0.001); assert.ok(panel().includes('Utfart får inte finnas'), 'on the line: ' + panel()); click(0.003, 0.001); assert.ok(panel().includes('Träd ska bevaras') && panel().includes('Marklov'), panel()); click(0.02, 0.02); assert.ok(panel().includes('Utanför planen') && !panel().includes('Placering'), panel());
      // By the keyboard: the middle of the map, with the focus on what it says.
      map.getView().setCenter(at(0.0008, 0.0002)); map.renderSync(); x.$('#kartyta').dispatchEvent(new x.win.KeyboardEvent('keydown', { key: 'Enter' })); assert.ok(panel().includes('Marken får inte förses med byggnad'), panel()); assert.equal(x.doc.activeElement, x.$('#valt h2')); x.$('#valt h2').dispatchEvent(new x.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assert.ok(x.$('#valt').hidden);
      x.$('#mitt').click(); assert.ok(panel().includes('Marken får inte'), 'the button too');
      // The lasting addresses.
      x.win.location.hash = '#yta/b-2'; await until(assert, 'the area', () => panel().includes('B Bostäder <b>, yta 2')); assert.ok(panel().includes('Marklov') && panel().includes('Utfart'));
      x.win.location.hash = '#bestammelse/e-1'; await until(assert, 'the provision', () => x.$('#valt h2').textContent.startsWith('e₁')); assert.ok(panel().includes('Tomten ska rymma en trädgård.')); x.win.location.hash = '#bestammelse/finns-inte'; await until(assert, 'told', () => !x.$('#meddelande').hidden); assert.ok(x.$('#meddelande').textContent.includes('Bestämmelsen som länken gäller finns inte'));
      const y = await open(made, '#plats/59.271,15.2008'); frames.push(y.frame); assert.ok(y.$('#valt').textContent.includes('Högsta byggnadsarea'), 'opened at a place'); assert.equal(y.doc.activeElement, y.$('#valt h2'));
      // The designations: near they are all drawn, far off none, and the map says so.
      map.getView().fit(O.extent.boundingExtent([at(0, 0), at(0.004, 0.002)]), { size: map.getSize() }); map.renderSync(); await until(assert, 'the designations', () => map.getLayers().getArray().some((l) => l.getSource().getFeatures().some((f) => f.get('look')))); assert.ok(x.$('.kartnotis').hidden);
      map.getView().setMinZoom(0); map.getView().setResolution(60); map.renderSync(); await until(assert, 'none, and told', () => !x.$('.kartnotis').hidden && x.$('.kartnotis').textContent.includes('Zooma in'));
      // From a section to its provisions on the map, and a search among the reasons.
      const art = x.$('[id="bestammelse/p-1"] a[href^="#avsnitt/"]'); x.win.location.hash = art.getAttribute('href'); await until(assert, 'the section', () => x.$('article.vald')); const box = x.$('#sokord'); box.value = 'trädgård'; box.dispatchEvent(new x.win.Event('input', { bubbles: true })); await until(assert, 'found', () => x.$('#traffar a[href="#bestammelse/e-1"]'));
      x.win.dispatchEvent(new x.win.Event('beforeprint')); assert.ok(x.$('#kartyta .avtryck')); x.win.dispatchEvent(new x.win.Event('afterprint'));
    } finally { frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  test('plan web detail: the next version leads old addresses on, and tells what changed in words and on the map', async (assert) => {
    await load(); const web = D.require('docgen/plan-web'); const dialog = D.require('ui/share/plan-web'); const { open } = site(); const frames = [];
    try {
      const first = await built({ text: false }); const kept = dialog.remember({}, first.made, {}, 'https://kommun.example/dp/samrad/'); const before = dialog.before(kept, '');
      const other = { rows: first.model.rows, crs: first.model.crs, label: 'Samråd 2026' }; const { made } = await built({ later: true, text: false, other }, { stage: 'granskning' }, { before });
      const doc = new DOMParser().parseFromString(dec(made.entries['index.html']), 'text/html'); const said = doc.querySelector('#andringar').textContent.replace(/\s+/g, ' ');
      assert.ok(/Förut: e₁ Högsta byggnadsarea är 200 m² ?Nu: e₁ Högsta byggnadsarea är 250 m²/.test(said), said); assert.ok(/Nya bestämmelser ?m₁ Skyddsplank/.test(said) && /Samma bestämmelse med annan yta.*Gata: förut/.test(said), said); assert.ok(!said.includes('Marklov'), 'what is the same is not named'); assert.ok(doc.querySelector('#syfte'), 'the purpose when there is no description');
      const x = await open(made, '#yta/b-1'); frames.push(x.frame); assert.ok(x.$('#meddelande').textContent.includes('Ytan har ritats om'), 'the redrawn area'); assert.ok(x.$('#valt h2').textContent.startsWith('B Bostäder'));
      x.win.location.hash = '#bestammelse/b-1'; await until(assert, 'the same words under a new identity', () => x.$('#valt h2') && x.$('#valt h2').textContent === 'B Bostäder <b>');
      const marks = () => x.$('#kartyta').dmMap.getLayers().getArray().slice(-1)[0].getSource().getFeatures(); x.$('[data-andring="0"]').click(); assert.ok(marks().length && marks().every((f) => f.get('k') === 0)); assert.deepEqual(Array.from(new Set(marks().map((f) => f.get('n')))).sort(), [0, 1], 'both as it was and as it is'); x.$('[data-andring="alla"]').click(); assert.ok(marks().length > 3);
      // Backwards: a provision that the plan no longer has is named, with the version that had it.
      const later = await built({ later: true, text: false }); const back = await web.build(first.model, shift(), { before: dialog.before(dialog.remember({}, later.made, {}, 'https://kommun.example/dp/g/'), '') });
      const z = await open(back, '#bestammelse/m-1'); frames.push(z.frame); assert.ok(z.$('#meddelande').textContent.includes('m₁ Skyddsplank') && z.$('#meddelande a').getAttribute('href') === 'https://kommun.example/dp/g/#bestammelse/m-1', z.$('#meddelande').textContent);
    } finally { frames.forEach((f) => f.remove()); await clearAll(); }
  }, 120000);

  test('plan web detail: a paper in OpenDocument is chosen among the papers and goes along as a cleaned copy, and a locked one does not (P-1743)', async (assert) => {
    await load(); const w = D.require('tests/fixtures/word-file'); const asking = D.require('ui/share/plan-web-papers'); const shown = []; let next = []; let accept = '';
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => shown.push(String(m)) }, dialog: { open: (o) => act(o) } }, shell: { log() {} }, store: { get: () => ({ datasets: [], trash: [] }) }, services: { datasets, files: { pick: async (o) => { accept = o.accept; return next; } } } };
    const act = async (o) => {
      const body = o.body; const primary = o.actions.find((a) => a.primary); document.body.appendChild(body);
      try {
        const q = (sel) => body.querySelector(sel); const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; const f = (id) => q(`[data-planpapers-field="${id}"]`); const press = (id) => { const b = q(`[data-planpapers-pick="${id}"]`); (b.querySelector('button') || b).click(); };
        set(f('underlag'), 'file'); next = [new File([await w.odt((p) => { p['Basic/Standard/Modul1.xml'] = '<x/>'; })], 'Makron.odt')]; press('underlag'); await until(assert, 'refused', () => shown.some((s) => s.includes('Makron.odt'))); assert.ok(accept.split(',').includes('.odt'), accept); assert.ok(!q('[data-planpapers-name="underlag"]'));
        next = [new File([await w.odt()], 'Bullerutredning.odt')]; press('underlag'); await until(assert, 'taken', () => q('[data-planpapers-name="underlag"]')); assert.ok(q('[data-planpapers-cleaned="underlag"]').textContent.length > 20, 'what is taken out of it');
        // Not the page's own text, as one in Word is: a paper to read, held to the same rule.
        const n = shown.length; set(f('planbeskrivning'), 'file'); next = [new File([await w.odt((p) => { p['META-INF/documentsignatures.xml'] = '<x/>'; })], 'Signerad.odt')]; press('planbeskrivning'); await until(assert, 'refused too', () => shown.length > n); assert.ok(!q('[data-planpapers-name="planbeskrivning"]'));
        next = [new File([await w.odt()], 'Planbeskrivning.odt')]; press('planbeskrivning'); await until(assert, 'the text taken', () => q('[data-planpapers-name="planbeskrivning"]')); assert.ok(q('[data-planpapers-cleaned="planbeskrivning"]'));
        for (const s of Array.from(body.querySelectorAll('[data-planpapers-sure]'))) { s.checked = true; s.dispatchEvent(new Event('change', { bubbles: true })); }
        assert.ok(primary.check(), shown.join(' | ')); return true;
      } finally { body.remove(); }
    };
    try {
      const ds = await datasets.get((await make('DP Odt')).id); const got = await asking.ask(ctx, ds, { stage: 'granskning' }); assert.equal(got.description, null, 'the page has no text of its own'); assert.deepEqual(got.papers.map((p) => [p.sort, p.ending]).sort(), [['planbeskrivning', 'odt'], ['underlag', 'odt']]);
      const model = await D.require('docgen/plan-web').gather(ds.id); model.papers = got.papers; const made = await D.require('docgen/plan-web').build(model, shift(), { today: '2026-12-23' });
      const files = Object.keys(made.entries).filter((x) => x.endsWith('.odt')).sort(); assert.deepEqual(files, ['handlingar/bullerutredning.odt', 'handlingar/planbeskrivning.odt']); const kind = made.list.files.filter((x) => x.path.endsWith('.odt')).map((x) => x.type); assert.deepEqual(kind, Array(2).fill('application/vnd.oasis.opendocument.text'), 'and named in the list as what they are'); assert.ok(dec(made.entries['index.html']).includes('handlingar/bullerutredning.odt'), 'linked from the page');
      for (const n of files) { const inside = Object.entries(await D.require('platform/storage/zip').readZip(made.entries[n])).map(([k, x]) => k + ' ' + dec(x)).join(' '); assert.deepEqual(w.ODT_SECRETS.filter((x) => inside.includes(x)), [], n); assert.ok(inside.includes('Planens syfte')); }
    } finally { await clearAll(); }
  }, 90000);

  test('plan web detail: Dela asks for the stage and its papers first, stops the list of owners, warns of a short time and masks the plan\'s facts', async (assert) => {
    await load(); const dialog = D.require('ui/share/plan-web'); const idb = D.require('platform/storage/idb'); const w = D.require('tests/fixtures/word-file'); const saved = []; const shown = []; let list = []; let act = async (_o) => /** @type {any} */ (true); let next = [];
    const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (m) => shown.push(m) }, dialog: { open: (o) => act(o) } }, shell: { log() {} }, store: { get: () => ({ datasets: list, trash: [] }) },
      services: { datasets, files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => saved.push([name, blob]), pick: async () => next } } };
    try {
      const now = await datasets.get((await make('DP Dela', { later: true })).id); const was = await datasets.get((await make('DP Dela samråd')).id); list = [now, was]; const key = dialog.keyOf(now); await idb.deleteSetting(key); const count = (await datasets.list()).length; const seen = [];
      act = async (o) => {
        const body = /** @type {any} */ (o.body); const primary = o.actions.find((a) => a.primary); if (!body || !body.dataset || !(body.dataset.planpapers || body.dataset.planweb)) return primary.value; // the review
        document.body.appendChild(body);
        try {
          await wait(0); const q = (sel) => body.querySelector(sel); const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })); };
          if (body.dataset.planpapers) {
            seen.push('papers'); const f = (id) => q(`[data-planpapers-field="${id}"]`); assert.equal(f('stage').value, 'granskning'); assert.ok(q('[data-planpapers-missing]').dataset.planpapersMissing.split(' ').includes('planbeskrivning'));
            set(f('planbeskrivning'), 'file'); assert.ok(!primary.check(), 'no file yet'); next = [new File([await w.dp()], 'Fastighetsförteckning.docx')]; q('[data-planpapers-pick="planbeskrivning"]').click(); await until(assert, 'stopped', () => shown.some((s) => /fastighetsförteckningen/i.test(s))); assert.ok(!q('[data-planpapers-name]'));
            next = [new File([await w.dp()], 'Planbeskrivning.docx')]; q('[data-planpapers-pick="planbeskrivning"]').click(); await until(assert, 'taken', () => q('[data-planpapers-name="planbeskrivning"]')); assert.ok(!q('[data-planpapers-missing]'), 'nothing demanded is missing');
            set(f('underlag'), 'file'); next = [new File([await w.marked((x) => { x['word/vbaProject.bin'] = 'x'; })], 'Makron.docx')]; q('[data-planpapers-pick="underlag"]').click(); await until(assert, 'refused', () => shown.some((s) => String(s).includes('Makron.docx'))); assert.ok(!q('[data-planpapers-name="underlag"]'));
            next = [new File([await w.marked((x) => { x['word/document.xml'] = x['word/document.xml'].replace('Synligt.', 'Ring 070-123 45 67.'); })], 'Utredning.docx')]; q('[data-planpapers-pick="underlag"]').click(); await until(assert, 'told', () => q('[data-planpapers-found="underlag"]')); assert.ok(!primary.check(), 'personal data needs a word'); const sure = q('[data-planpapers-sure="underlag"]'); sure.checked = true; sure.dispatchEvent(new Event('change', { bubbles: true }));
            set(f('grundkarta'), 'url'); assert.ok(!primary.check(), 'no address'); set(q('[data-planpapers-url="grundkarta"]'), 'https://kommun.example/grundkarta.pdf'); set(f('other'), was.id); assert.ok(primary.check(), shown.join(' | ')); return true;
          }
          seen.push('look'); const f = (id) => q(`[data-planweb-field="${id}"]`); assert.ok(f('wordFiles').hidden && q('[data-planweb-help="files"]').textContent === D.t('planweb.files.word.detail'), 'the papers were chosen in the step before (K35)'); assert.ok(f('stage').hasAttribute('disabled') && f('stage').value === 'granskning'); assert.equal(q('[data-planweb-personal]').dataset.planwebPersonal, '1', 'the plan\'s purpose');
          set(f('from'), '2099-03-01'); set(f('till'), '2099-03-05'); assert.ok(q('[data-planweb-help="law"]').textContent.includes('5 kap. 18 §'), q('[data-planweb-help="law"]').textContent); set(f('till'), '2099-03-20'); assert.ok(q('[data-planweb-help="law"]').hidden); assert.ok(primary.check(), shown.join(' | ')); return true;
        } finally { body.remove(); }
      };
      const made = await dialog.create(ctx, now); assert.ok(made && saved.length === 1, shown.join(' | ')); assert.deepEqual(seen, ['papers', 'look']); assert.equal((await datasets.list()).length, count, 'the copies are gone');
      const html = dec(made.entries['index.html']); assert.ok(!html.includes('070-123') && html.includes('id="andringar"') && html.includes('https://kommun.example/grundkarta.pdf') && html.includes('handlingar/utredning.docx'), 'the page'); const paper = Object.values(await D.require('platform/storage/zip').readZip(made.entries['handlingar/utredning.docx'])).map((x) => dec(x)).join(' '); assert.deepEqual(w.SECRETS.filter((x) => paper.includes(x)), [], 'a cleaned copy'); assert.ok(paper.includes('070-123')); assert.ok(!dec(made.entries['karta.js']).includes('070-123'));
      const kept = await idb.getSetting(key, null); assert.deepEqual([kept.settings.papers.procedure, kept.settings.papers.states.grundkarta, kept.settings.papers.other], ['standard', 'url', was.id]); assert.ok(kept.known.yta['b-9'][3].includes(','), 'where the area was'); await idb.deleteSetting(key);
    } finally { await clearAll(); }
  }, 120000);
})();
