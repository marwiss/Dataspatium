// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is safe in the page and in the pages the app makes: a drawing cleaned before a PDF is drawn from it (viz/svg-clean, P-1086), and
 * the content policy of published pages (platform/page-policy, P-1098). The pages opened from file:// are tried by the scene
 * `publicerat-sidor` (tests/scenes.js), as a frame here inherits this page's own policy. Nothing goes to the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, runPageScripts } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const OUT = 'https://img.example.invalid/'; const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const wrap = (inside, more = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="100" ${more}>${inside}</svg>`;
  const EVIL = wrap(`<script>window.__dmSvg=1</script><image href="${OUT}a.png" onerror="window.__dmSvg=2" width="9" height="9"/><image xlink:href="x:" onerror="window.__dmSvg=3" width="9" height="9"/>`
    + '<foreignObject width="9" height="9"><img xmlns="http://www.w3.org/1999/xhtml" src="x:" onerror="window.__dmSvg=4"/></foreignObject><h:iframe xmlns:h="http://www.w3.org/1999/xhtml" src="javascript:parent.__dmSvg=5"/>'
    + `<style>@import "${OUT}s.css";</style><style>rect{fill:u\\72l(${OUT}f.svg#a)}</style><rect id="kept" width="50" height="50" fill="url(#g)" style="mask:url(${OUT}m.svg#a)" onclick="window.__dmSvg=6"/>`
    + `<use href="${OUT}u.svg#a"/><use href="#kept"/><set href="#kept" attributeName="onclick" to="window.__dmSvg=7"/><animate href="#kept" attributeName="x" onbegin="window.__dmSvg=8" dur="1s"/>`
    + `<a href="javascript:window.__dmSvg=9"><text id="said">Hej</text></a><a id="link" href="https://example.org/"><text>L</text></a><image id="own" href="${PNG}" width="9" height="9"/>`, 'onload="window.__dmSvg=10"');

  test('svg clean: what could run or fetch is left out, and the picture stays as it is', async (assert) => {
    const { clean, reachesOut } = D.require('viz/svg-clean');
    const el = clean(EVIL); const text = new XMLSerializer().serializeToString(el);
    assert.ok(!/__dmSvg|example\.invalid|javascript:|<script|foreignObject|iframe|<set|<animate|\son[a-z]+=/i.test(text), text);
    assert.deepEqual([el.querySelector('#kept').getAttribute('fill'), el.querySelector('#said').textContent, el.querySelector('#own').getAttribute('href'), el.querySelector('#link').getAttribute('href'), el.querySelectorAll('use[href="#kept"]').length], ['url(#g)', 'Hej', PNG, 'https://example.org/', 1]);
    for (const css of [`url(${OUT}x)`, `URL( "${OUT}x" )`, `u\\72 l(${OUT}x)`, `u/**/rl(${OUT}x)`, 'url(//img.example.invalid/x)', 'url(x.png)', `@import '${OUT}x'`, `image-set("${OUT}x" 1x)`, `-webkit-image-set("${OUT}x" 1x)`, `src("${OUT}x")`,
      `content:"/*";fill:url(${OUT}x);content:"*/"`, `u\\72\r\nl(${OUT}x)`]) assert.equal(reachesOut(css), true, css);
    for (const css of ['url(#a)', 'url("#a")', `url(${PNG})`, '@font-face{font-family:"Inter";src:url(data:font/woff2;base64,AAAA) format("woff2")}', 'font-family: "Image Sans"', '#ff0000']) assert.equal(reachesOut(css), false, css);
    // A picture within the picture is cleaned too, also as base64; a drawing that is all right comes out as it went in.
    const inner = (a) => { const m = /base64,(.*)$/.exec(a); return m ? new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))) : ''; };
    for (const data of ['data:image/svg+xml,' + encodeURIComponent(EVIL), 'data:image/svg+xml;charset=utf-8;base64,' + D.require('platform/text').base64Of(new TextEncoder().encode(EVIL))]) {
      const got = inner(clean(wrap(`<image href="${data}" width="9" height="9"/>`)).querySelector('image').getAttribute('href'));
      assert.ok(got.includes('id="kept"') && !/__dmSvg|example\.invalid/.test(got), got);
    }
    const good = wrap('<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><style>.a{fill:url(#g)}</style><path class="a" d="M0 0L9 9" marker-end="url(#m)"/><text data-tag="P" aria-label="url(x)">å</text>');
    assert.equal(new XMLSerializer().serializeToString(clean(good)), new XMLSerializer().serializeToString(new DOMParser().parseFromString(good, 'image/svg+xml').documentElement));
    assert.deepEqual([clean('nej'), clean('<html xmlns="http://www.w3.org/1999/xhtml"/>'), clean('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>')], [null, null, null]);
  });

  test('svg clean: a PDF of a drawing with scripts and addresses runs nothing in the page and fetches nothing', async (assert) => {
    const win = /** @type {any} */ (window); delete win.__dmSvg; const began = performance.now();
    const pdf = await D.require('viz/export').svgToPdf(EVIL, { title: 'Prov' }); await wait(300);
    assert.ok(pdf.type === 'application/pdf' && pdf.size > 500, 'the PDF is made');
    assert.equal(win.__dmSvg, undefined, 'nothing ran');
    assert.deepEqual(performance.getEntriesByType('resource').filter((r) => r.startTime >= began && r.name.includes('example.invalid')).map((r) => r.name), [], 'nothing was fetched');
    let refused = ''; try { await D.require('viz/export').svgToPdf('nej', { title: 'Prov' }); } catch (err) { refused = err.message; }
    assert.equal(refused, D.t('viz.err.svg.pdf'));
  }, 30000);

  test('svg clean: a drawing written into a page holds nothing that HTML reads otherwise than XML', async (assert) => {
    const { inline } = D.require('viz/svg-clean'); const bad = '<img src="x:" onerror="window.__dmSvg=20"/>';
    const tricks = ['<!--><b id="out">' + '</b>' + bad + '-->', `<?x ><b id="out"></b>${bad}?>`, '<p id="out">P</p>', '<meta http-equiv="refresh" content="0;url=x:"/>', `<desc><style>${''}</style><link rel="stylesheet" href="#a" id="out"/>ord</desc>`,
      '<title><base target="x" id="out"/>Rubrik</title>', '<table id="out"/>', '<font color="red" id="out">f</font>', '<text><![CDATA[</svg><b id="out">]]></text>', '<style><![CDATA[</style><b id="out">]]></style>'];
    for (const x of tricks) {
      const out = inline(wrap(`${x}<rect id="kept" width="5" height="5"/>`)); const doc = new DOMParser().parseFromString('<!doctype html><body><div id="here">' + out + '</div><i id="after"></i></body>', 'text/html');
      const svg = doc.querySelector('#here > svg');
      assert.ok(svg && svg.querySelector('#kept') && !doc.querySelector('#out, img, meta, base, link') && doc.querySelectorAll('#here > *').length === 1 && doc.querySelector('body > #after'), x + ' → ' + out);
    }
    assert.ok(/<title>Rubrik<\/title>/.test(inline(wrap('<title>Rubrik</title><feX/>'))));
    assert.deepEqual([inline('nej'), inline('<s:svg xmlns:s="http://www.w3.org/2000/svg"/>')], ['', '']);
    // The published page and the pictures shown in the app take the same way.
    const render = D.require('viz/render'); const was = render.toBlob;
    try {
      render.toBlob = async () => new Blob([EVIL], { type: 'image/svg+xml' });
      const html = await (await D.require('viz/dashboards').toHtml({ name: 'T' }, { resolved: [{ chart: { kind: 'vega', name: 'D', datasetName: '' } }] })).text();
      assert.ok(html.includes('id="kept"') && !/__dmSvg|example\.invalid/.test(html), html.slice(0, 900));
    } finally { render.toBlob = was; }
    return 'ok';
  });

  test('page policy: a published page names its own scripts by a number used once and its maps by their hosts', async (assert) => {
    const pp = D.require('platform/page-policy'); const page = (body) => pp.seal(`<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>${body}</body></html>`);
    const policyOf = (html) => /** @type {string} */ (new DOMParser().parseFromString(html, 'text/html').querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'));
    const still = page('<p>x</p>'); assert.equal(policyOf(still), "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'", 'no script and no address without need');
    const body = () => pp.script('window.a="</script>"', ['https://{s}.tile.example.org/{z}/{x}/{y}.png?k=1', 'tiles.example.net', 'nonsense host', "https://x.example.org' *"]) + pp.script('window.b=1') + '<script>window.c=1</script><script nonce="gissat">window.d=1</script>';
    const one = page(body()); const two = page(body()); const nonce = (html) => (/'nonce-([^']+)'/.exec(policyOf(html)) || [])[1];
    assert.ok(/^[0-9a-f]{32}$/.test(nonce(one)) && nonce(one) !== nonce(two), 'another number for each page');
    const doc = new DOMParser().parseFromString(one, 'text/html'); assert.deepEqual(Array.from(doc.querySelectorAll('script')).map((s) => s.getAttribute('nonce') === nonce(one)), [true, true, false, false], 'only the app\'s own');
    assert.ok(policyOf(one).includes('img-src data: blob: https://a.tile.example.org https://tiles.example.net;') && !one.includes('data-hosts'), policyOf(one));
    assert.ok(!/unsafe-eval|script-src[^;]*unsafe-inline|\*/.test(policyOf(one)));
    // The policy stands before everything it is to hold for.
    assert.ok(one.indexOf('Content-Security-Policy') < one.indexOf('<title'), 'first in the head');
    const written = D.require('docgen/builders').toHtml(D.require('docgen/markdown').parse('# Rubrik\n\nText'), {}); assert.equal(policyOf(written), policyOf(still), 'a document has the same, without scripts');
  });

  test('page policy: in a published page the filter works, while a script without the number and an address outside are refused', async (assert) => {
    const datasets = D.require('data/datasets'); const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute; left:-10000px; width:900px; height:700px;'; const urls = []; let id = '';
    try {
      id = (await datasets.create({ name: 'Sidans regler', columns: [{ name: 'namn', type: 'text' }], rows: [['Björk'], ['Ek']] })).id;
      const html = await (await D.require('docgen/viewers').pageFor(id)).text(); const bad = URL.createObjectURL(new Blob(['window.__dmBad=1'], { type: 'text/javascript' })); urls.push(bad);
      frame.srcdoc = html; document.body.appendChild(frame); await new Promise((r) => { frame.onload = r; });
      const doc = /** @type {Document} */ (frame.contentDocument); const win = /** @type {any} */ (frame.contentWindow); await runPageScripts(frame);
      const box = /** @type {HTMLInputElement} */ (doc.querySelector('.dm-v-filter')); box.value = 'björk'; box.dispatchEvent(new Event('input', { bubbles: true }));
      assert.deepEqual(Array.from(doc.querySelectorAll('.dm-v-table tbody tr')).map((r) => /** @type {HTMLElement} */ (r).style.display), ['', 'none'], 'the page\'s own script runs');
      // This page's policy lets both in; the page's own does not.
      const refused = []; doc.addEventListener('securitypolicyviolation', (e) => refused.push(e.effectiveDirective.replace(/-elem$/, '')));
      const s = doc.createElement('script'); s.src = bad; doc.body.appendChild(s); const img = doc.createElement('img'); img.src = OUT + 'p.png'; doc.body.appendChild(img);
      for (let i = 0; i < 50 && refused.length < 2; i++) await wait(50);
      assert.deepEqual([refused.sort(), win.__dmBad], [['img-src', 'script-src'], undefined]);
    } finally { frame.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); if (id) await datasets.remove(id); }
  }, 30000);
})();
