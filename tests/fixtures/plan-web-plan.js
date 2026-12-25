// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A small made-up detailed plan in two stages for the tests and the pictures of a plan's website: dwellings and a street with provisions
 * in the whole and in a part of an area, on a line, on a point and in the whole plan, reasons in the data and in the plan description
 * (tests/fixtures/word-file dp), and a later version with a changed value, a redrawn area under a new identity and another reason. `open`
 * shows a made website in a frame, its files put in as the browser would have fetched them; `whole` gives it as one page.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/plan-web-plan', ['data/plan', 'data/dataset-files'], (plan, dsFiles) => {
    const X = 15.2; const Y = 59.27; const dec = (b) => new TextDecoder().decode(b);
    const box = (x, y, w, h) => JSON.stringify({ type: 'Polygon', coordinates: [[[X + x, Y + y], [X + x + w, Y + y], [X + x + w, Y + y + h], [X + x, Y + y + h], [X + x, Y + y]]] });
    const line = (...at) => JSON.stringify({ type: 'LineString', coordinates: at.map(([x, y]) => [X + x, Y + y]) }); const point = (x, y) => JSON.stringify({ type: 'Point', coordinates: [X + x, Y + y] });
    /** The rows; `later` the version for granskning. @param {boolean} [later] */
    const rows = (later) => [
      { objektid: 'dp-1', objekttyp: 'planomrade', geometri: box(0, 0, 0.004, 0.002) },
      { objektid: later ? 'b-9' : 'b-1', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder <b>', kategori: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: later ? box(0, 0, 0.0021, 0.002) : box(0, 0, 0.0018, 0.002) },
      { objektid: 'b-2', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder <b>', kategori: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: box(0.0025, 0, 0.0015, 0.002) },
      { objektid: 'g-1', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: later ? box(0.0021, 0, 0.0004, 0.002) : box(0.0018, 0, 0.0007, 0.002) },
      { objektid: 'e-1', objekttyp: 'egenskap', beteckning: 'e1', formulering: later ? 'Högsta byggnadsarea är 250 m²' : 'Högsta byggnadsarea är 200 m²', kategori: 'Utnyttjandegrad', anvandningsform: 'Kvartersmark', katalogreferens: 'kat-e', etikett: later ? 'Tomten ska rymma en trädgård och ett förråd.' : 'Tomten ska rymma en trädgård.', geometri: later ? box(0, 0, 0.0021, 0.002) : box(0, 0, 0.0018, 0.002) },
      { objektid: 'h-1', objekttyp: 'egenskap', formulering: 'Högsta nockhöjd', kategori: 'Höjd på byggnadsverk', anvandningsform: 'Kvartersmark', overkant: 52, geometri: box(0.0002, 0.0006, 0.0012, 0.0012) },
      { objektid: 'n-1', objekttyp: 'egenskap', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', underkategori: 'Prickmark', anvandningsform: 'Kvartersmark', geometri: box(0, 0, 0.0018, 0.0004) },
      { objektid: 'u-1', objekttyp: 'egenskap', formulering: 'Utfart får inte finnas', kategori: 'Utfart', anvandningsform: 'Kvartersmark', geometri: line([0.0025, 0.0002], [0.0025, 0.0018]) },
      { objektid: 't-1', objekttyp: 'egenskap', formulering: 'Träd ska bevaras', kategori: 'Mark', anvandningsform: 'Kvartersmark', geometri: point(0.003, 0.001) },
      { objektid: 'p-1', objekttyp: 'egenskap', beteckning: 'p1', formulering: 'Placering minst 4 m från gränsen', kategori: 'Placering', anvandningsform: 'Kvartersmark', geometri: '' },
      { objektid: 'a-1', objekttyp: 'administrativ', beteckning: 'a1', formulering: 'Marklov krävs för trädfällning', kategori: 'Ändrad lovplikt', geometri: box(0.0025, 0, 0.0015, 0.002) },
    ].concat(later ? [{ objektid: 'm-1', objekttyp: 'egenskap', beteckning: 'm1', formulering: 'Skyddsplank mot buller ska finnas', kategori: 'Störningsskydd', anvandningsform: 'Kvartersmark', geometri: box(0.0025, 0.0016, 0.0015, 0.0004) }] : []);
    /** The plan moved in degrees, under other identities: another plan beside it. @param {any[]} list @param {number[]} by @param {string} prefix */
    const moved = (list, by, prefix) => { const go = (c) => (typeof c[0] === 'number' ? [c[0] + by[0], c[1] + by[1]] : c.map(go)); return list.map((r) => Object.assign({}, r, { objektid: prefix + r.objektid }, r.geometri ? { geometri: JSON.stringify(Object.assign(JSON.parse(r.geometri), { coordinates: go(JSON.parse(r.geometri).coordinates) })) } : {})); };
    /** @param {string} name @param {{later?: boolean, status?: string, facts?: any, shift?: number[], prefix?: string, more?: any[], rows?: any[]}} [o] `rows` in place of the small plan's */
    const make = (name, o = {}) => dsFiles.createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(o.rows ? o.rows : o.shift ? moved(rows(o.later), o.shift, o.prefix || '') : rows(o.later).concat(o.more || []), plan.DP_COLUMNS),
      meta: { plan: Object.assign({ slag: 'detaljplan', objektid: 'dp-1', namn: 'Detaljplan för Kvarnen <1>', kommun: 'Testköping', kommunkod: '1880', status: o.status || (o.later ? 'Granskning' : 'Samråd'), syfte: 'Syftet är att pröva bostäder. Ring 070-123 45 67.', genomforandetid: 60, crs: 'EPSG:3006' }, o.facts) } });
    /** The site's files that its script takes later, put in place of what the browser would fetch. @param {Record<string, string>} files @param {any} win the frame */
    const serve = (files, win) => { const of = /** @type {any} */ (Object.getOwnPropertyDescriptor(win.HTMLScriptElement.prototype, 'src')); Object.defineProperty(win.HTMLScriptElement.prototype, 'src', { configurable: true, get() { return of.get.call(this); }, set(v) { const own = files[String(v).split('?')[0]]; of.set.call(this, own === undefined ? v : URL.createObjectURL(new Blob([own], { type: 'text/javascript' }))); } }); };
    const own = (made) => Object.fromEntries(Object.keys(made.entries).filter((n) => /^planer\/.*\.js$|^sok\.js$/.test(n)).map((n) => [n, dec(made.entries[n])]));
    const bare = (made) => dec(made.entries['index.html']).replace(/<meta http-equiv[^>]*>/, '').replace(/<script defer[^>]*><\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${dec(made.entries['stil.css'])}</style>`).replace(/src="bilder\/[^"]*"/g, 'src="data:,"');
    const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
    /** @param {any} made what build gave @param {string} [hash] @param {string} [size] */
    async function open(made, hash = '', size = 'width:1200px; height:800px;') {
      // Within the window, also when the tests have scrolled their page: Safari draws a frame outside it only every tenth second.
      const frame = document.createElement('iframe'); frame.style.cssText = 'position:fixed; left:0; top:0; opacity:0.01; pointer-events:none; ' + size; frame.srcdoc = bare(made);
      document.body.appendChild(frame); await new Promise((done) => { frame.onload = done; }); const win = /** @type {any} */ (frame.contentWindow); const doc = /** @type {Document} */ (frame.contentDocument);
      serve(own(made), win);
      if (hash) { win.location.hash = hash; await wait(50); }
      for (const name of ['three.js', 'tredim.js', 'ol.js', 'karta.js', 'sida.js', 'tredim-sida.js'].filter((x) => made.entries[x])) { const url = URL.createObjectURL(new Blob([made.entries[name]], { type: 'text/javascript' })); await new Promise((done, bad) => { const s = doc.createElement('script'); s.onload = done; s.onerror = () => bad(new Error(name)); s.src = url; doc.head.appendChild(s); }); URL.revokeObjectURL(url); }
      return { win, doc, frame, $: (sel) => /** @type {any} */ (doc.querySelector(sel)) };
    }
    /** The website as one page, for a picture of it; `then` is run in it when it has come up. @param {any} made @param {string} [then] */
    const whole = (made, then = '') => bare(made).replace('</body>', () => `<script>(${serve.toString()})(${JSON.stringify(own(made)).replace(/<\//g, '<\\/')}, window)</script>` + ['ol.js', 'karta.js', 'sida.js'].map((n) => `<script>${dec(made.entries[n]).replace(/<\/script/gi, '<\\/script')}</script>`).join('') + (then ? `<script>${then}</script>` : '') + '</body>');
    /** The website's own files, as they are when it is unpacked, with a script of ours last, for a picture at each width. @param {any} made @param {string} then */
    const site = (made, then) => Object.assign({}, made.entries, { 'index.html': new TextEncoder().encode(dec(made.entries['index.html']).replace('</head>', () => '<script defer src="prov.js"></script></head>')), 'prov.js': new TextEncoder().encode(then) });
    /** A page beside the start page, with its style. @param {any} made @param {string} name */
    const beside = (made, name) => dec(made.entries[name]).replace(/<meta http-equiv[^>]*>/, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${dec(made.entries['stil.css'])}</style>`);
    /**
     * A large plan: `n` areas for a use in rows, with streets among them, provisions in all, in part and on the edge of them, some of one
     * designation in many areas, and wordings as long as they come, one of them a single word that no line holds. @param {number} n
     */
    const large = (n) => {
      const wide = Math.ceil(Math.sqrt(n * 1.6)); const W1 = 0.0006; const H1 = 0.0004; const out = [{ objektid: 'dp-1', objekttyp: 'planomrade', geometri: box(0, 0, wide * W1, Math.ceil(n / wide) * H1) }];
      const LONG = 'Byggnader ska utformas så att de samspelar med den äldre bebyggelsen i skala, material och färg. '.repeat(9).trim(); const WORD = 'Fasadutformningsbestämmelsekompletteringsförordningstillämpning';
      for (let i = 0; i < n; i++) {
        const x = (i % wide) * W1; const y = Math.floor(i / wide) * H1; const street = i % 7 === 3; const g = box(x, y, W1, H1); out.push(street ? { objektid: 'y-' + i, objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: g } : { objektid: 'y-' + i, objekttyp: 'anvandning', beteckning: i % 5 ? 'B' : 'C', formulering: i % 5 ? 'Bostäder' : 'Centrum', kategori: i % 5 ? 'Bostäder' : 'Centrum', anvandningsform: 'Kvartersmark', geometri: g });
        if (street) continue; const own = (id, more, at = g) => out.push(Object.assign({ objektid: id + '-' + i, objekttyp: 'egenskap', anvandningsform: 'Kvartersmark', geometri: at }, more));
        own('e', { beteckning: 'e' + (1 + i % 12), formulering: `Högsta byggnadsarea är ${100 + (i % 12) * 25} m²`, kategori: 'Utnyttjandegrad', etikett: i % 12 === 1 ? LONG : 'Husen ska rymmas på tomten.' });
        if (i % 2) own('f', { beteckning: 'f' + (1 + i % 3), formulering: i % 3 ? `${LONG} Det gäller hus ${1 + i % 3}.` : WORD + ' ska följas', kategori: 'Utformning' }, box(x + W1 * 0.1, y + H1 * 0.1, W1 * 0.5, H1 * 0.5));
        if (i % 3 === 0) own('n', { formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', underkategori: 'Prickmark' }, box(x, y, W1, H1 * 0.15));
      }
      return out;
    };
    /** Two heights over the ground in the eastern area, one that a small house keeps to and one it does not. */
    const heights = () => [
      { objektid: 'h-2', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 8 meter', kategori: 'Höjd på byggnadsverk', anvandningsform: 'Kvartersmark', varde: 8, enhet: 'm', geometri: box(0.0026, 0.0002, 0.001, 0.0012) },
      { objektid: 'h-3', objekttyp: 'egenskap', beteckning: 'h2', formulering: 'Högsta totalhöjd är 3 meter', kategori: 'Höjd på byggnadsverk', anvandningsform: 'Kvartersmark', varde: 3, enhet: 'm', geometri: box(0.0026, 0.0002, 0.0007, 0.0008) },
    ];
    /** A small house with a place in the plan, `z0` its height in RH 2000. @param {number} z0 */
    const houseText = (z0) => { const [e, n] = D.require('data/geo').wgs84ToSweref(X + 0.0029, Y + 0.0005); const s = D.require('tests/fixtures/drawing-house').ifcText({ gable: true }); const m = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model'/.exec(s); const at = s.lastIndexOf('ENDSEC;');
      return `${s.slice(0, at)}#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#${m && m[1]},#990001,${e.toFixed(2)},${n.toFixed(2)},${z0.toFixed(1)},1.,0.,1.);\n${s.slice(at)}`; };
    /** A made comprehensive plan with several subjects, chapters, names in the text and a background map drawn here, as a website. @param {any} [settings] */
    async function reading(settings) {
      const web = D.require('docgen/plan-web'); const w = D.require('tests/fixtures/word-file'); const cols = plan.OP_COLUMNS; const areaOf = (id, tema, typ, namn, x, y, a, b) => ({ objektid: id, tema, innehallstyp: typ, namn, geometrityp: 'Polygon', geometri: box(x, y, a, b) });
      const rows = [areaOf('a-1', 'markochvattenanvandning', 'Bostadsbebyggelse', 'Norra hamnen', 0, 0.012, 0.018, 0.01), areaOf('a-2', 'markochvattenanvandning', 'Funktionsblandad bebyggelse', 'Hamnen', 0.002, 0, 0.012, 0.01), areaOf('a-3', 'markochvattenanvandning', 'Grönområde', 'Lindparken', 0.02, 0.004, 0.012, 0.016), areaOf('a-4', 'markochvattenanvandning', 'Verksamheter', 'Industrin', 0.034, 0, 0.014, 0.012), areaOf('a-5', 'markochvattenanvandning', 'Service', 'Skolan', 0.015, 0.002, 0.003, 0.002),
        areaOf('r-1', 'riksintressen', 'Riksintresse för kulturmiljövården', 'Gamla staden', 0.004, 0.004, 0.02, 0.014), areaOf('r-2', 'klimatrelateradrisk', 'Översvämning', 'Åns översvämningsområde', 0.012, -0.002, 0.008, 0.026)];
      const ds = await dsFiles.createDataset({ name: 'Översiktsplan för Provby', kind: 'plan', columns: cols, rows: rows.map((o, ordning) => cols.map((c) => { const v = Object.assign({ ordning }, o)[c.name]; return v === undefined ? null : v; })), meta: { plan: { slag: 'oversiktsplan', objektid: 'op-provby', namn: 'Översiktsplan för Provby', kommun: 'Provby', crs: 'EPSG:3006' } } });
      const { engine } = await D.require('data/datasets').ensureOpen(ds.id); await engine.run('create table if not exists _sections (avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer)'); await engine.run('create table if not exists _section_links (avsnitt text, objektid text, dokument text, typ text)');
      const fill = (n) => Array.from({ length: n }, () => w.p('Kommunen växer inåt, så att marken används väl och vägen till service och kollektivtrafik blir kort. Det som byggs ska passa platsen och tåla ett varmare klimat.')).join('');
      const text = [[1, 'Så ska Provby växa', '', [], 'Provby ska växa med 2 000 bostäder till 2050.'], [2, 'Läsanvisning', '', [], 'Kartan visar det som texten handlar om.'], [1, 'Mark och vatten', '', [], 'Här står vad marken ska användas till.'], [2, 'Kajen och bostäderna', 'op_kajen', ['a-1', 'a-2', 'a-5'], 'I Hamnen byggs bostäder och verksamheter. Norra hamnen byggs sist, och Skolans gård blir större. Där planteras lindar.'], [2, 'Lindarna och grönskan', 'op_gront', ['a-3'], 'Lindparken binder ihop staden med ån.'], [2, 'Arbetsplatser', 'op_arbete', ['a-4'], 'Industrin får växa österut.'], [1, 'Hänsyn', '', [], 'Här står vad som ska skyddas.'], [2, 'Kulturmiljö', 'op_kultur', ['r-1'], 'Gamla staden är av riksintresse.'], [2, 'Översvämning', 'op_vatten', ['r-2'], 'Åns översvämningsområde bebyggs inte.']];
      for (const [i, [, title, name, own, words]] of /** @type {any[]} */ (text).entries()) if (name) { await engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', [name, 'text.docx', title, words, i === 3 ? 'Ställningstagande' : 'Beskrivning', i]); for (const o of own) await engine.run('insert into _section_links values (?, ?, ?, ?)', [name, o, 'text.docx', '']); }
      const model = await web.gather(ds.id); model.docs = [{ name: 'text.docx', role: 'textdokument', doc: await D.require('docgen/word-html').read(await w.docx(/** @type {any[]} */ (text).map(([level, title, name, , words], i) => w.h(level, title) + (name ? `<w:bookmarkStart w:id="${i}" w:name="${name}"/>` : '') + w.p(words) + fill(3) + (name ? `<w:bookmarkEnd w:id="${i}"/>` : '')).join(''))) }];
      const made = await web.build(model, Object.assign({ heading: 'Översiktsplan för Provby', publisher: 'Provby kommun', stage: 'samrad', from: '2026-01-01', till: '2099-01-01', comments: 'https://e.example.se/svar' }, settings));
      // A map sheet drawn here stands for the background, which the tests never fetch.
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#cfe8b5'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#7cc0ee'; g.fillRect(150, 0, 40, 256); g.strokeStyle = '#e0641e'; g.lineWidth = 9; g.beginPath(); g.moveTo(0, 60); g.lineTo(256, 110); g.moveTo(60, 0); g.lineTo(90, 256); g.stroke();
      made.dataset = ds.id; made.model = model; made.entries['karta.js'] = new TextEncoder().encode(dec(made.entries['karta.js']).replace('"tiles":[]', () => `"tiles":[{"url":"${c.toDataURL()}","opts":{"attribution":"© Provkartan"}}]`)); return made;
    }
    return { reading, site, large, X, Y, heights, houseText, box, rows, make, open, whole, beside };
  });
})();
