// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An old plan read by the person's AI service (P-1058, data/plan-ai-read, ui/bearbeta/plan-ai-read), with a made-up provider and made-up
 * pages: names and signatures never reach what is sent, only what the person has seen goes, and an answer is a proposal that is checked
 * against the page and the catalogue and taken by the person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.lastProvider');
  const { test } = D.require('tests/harness'); const { journey, waitFor } = D.require('tests/person');
  const load = () => D.ensure(['recipes', 'plan', 'bearbeta', 'ai'], () => D.require('data/plan-ai-read')); const DAY = '1966-05-02';
  /** A made-up page: each row its words, one line of the engine's each. */
  const PAGE = ['Med G betecknat område får användas endast för garageändamål.', 'Med punktprickning betecknad mark får icke bebyggas.', 'Ritad av Testa Provqvist', 'Med B betecknat område ägs av Algot Påhittsson enligt karta', 'Umeå den 3 maj', 'Undertecknad', 'E. Låtsasberg'];
  const wordsOf = (rows, unsure = []) => rows.flatMap((r, i) => r.split(' ').map((text, k) => ({ text, confidence: unsure.includes(i) ? 40 : 92, box: [100 + k * 90, 100 + i * 60, 80, 20], line: `1-${i + 1}-1` }))); const PEOPLE = /Testa|Provqvist|Algot|Påhittsson|Låtsasberg|Undertecknad/;

  // ---- the made-up service ----
  const world = { bodies: /** @type {any[]} */ ([]), sayings: /** @type {any[]} */ ([]), choose: /** @type {(rows: any[]) => any[]} */ ((rows) => rows.map((r) => ({ number: r.number, candidate: r.candidates.length ? 'a' : '', certainty: 'sure', reason: 'Samma innebörd.' }))) };
  D.net.virtual('tests/plan-ai-read/', async (_url, init) => {
    const body = JSON.parse(String(init.body)); world.bodies.push(body); const tool = body.tools[0].name; const last = body.messages[body.messages.length - 1].content; const text = typeof last === 'string' ? last : last.map((b) => b.text || '').join('\n');
    const input = tool === 'report_provisions' ? { provisions: world.sayings } : { choices: world.choose(JSON.parse(text.slice(text.indexOf('[')))) };
    return { kind: 'text', data: JSON.stringify({ id: 'm', content: [{ type: 'tool_use', id: 'u1', name: tool, input }], stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 } }) };
  });
  const ID = 'plan-ai-read-test'; const PROVIDER = { id: ID, kind: 'anthropic', name: 'Påhittad tjänst', baseUrl: 'dataspatium-asset://tests/plan-ai-read', model: 'claude-test' };
  const saying = (page, designation, wording, certainty = 'sure') => ({ page, designation, wording, certainty });

  test('plan ai read: names, signatures, what stands beside them and what was not surely read are held back, and a provision goes whole', async (assert) => {
    const ai = await load(); const known = await ai.known(); const lines = await ai.suggest(ai.linesOf(wordsOf(PAGE)), known); const text = ai.textOf(lines);
    assert.ok(text.startsWith('Med G betecknat område får användas endast för garageändamål.\nMed punktprickning betecknad mark får icke bebyggas.'), text); assert.ok(!PEOPLE.test(text), text); assert.deepEqual([lines[2].on, lines[5].why, lines[6].on], [false, 'signed', false]); assert.ok(!lines[4].on, 'the place and day beside the signature');
    const unsure = await ai.suggest(ai.linesOf(wordsOf(PAGE, [0])), known); assert.deepEqual([unsure[0].on, unsure[0].why], [false, 'unsure']);
    const running = ai.textOf(await ai.suggest(ai.written(['Området ägs av Sten Provholm och får användas endast för bostadsändamål, högst två våningar.']), known)); assert.ok(/får användas endast för bostadsändamål/.test(running) && !/Sten|Provholm/.test(running) && running.includes('[…]'), running);
    const personal = await ai.suggest(ai.written(['Mark som inte får bebyggas', 'Mark som får bebyggas 070-123 45 67']), known, async (texts) => Object.keys(texts).filter((k) => /070/.test(texts[k]))); assert.deepEqual(personal.map((l) => [l.on, l.why]), [[true, ''], [false, 'personal']]);
    // The person's own word: a line held back goes whole, one let go stays.
    lines[4].on = true; lines[4].all = true; lines[0].on = false; const own = ai.textOf(lines); assert.ok(own.includes('Umeå den 3 maj') && !own.includes('garage'));
    for (const w of ['Sten', 'Anderssons', 'provqvist', 'Låtsasberg']) assert.ok(ai.isName(w, known), w); for (const w of ['bebyggas', 'område', 'kvartersmark']) assert.ok(!ai.isName(w, known), w);
  }, 60000);

  test('plan ai read: the picture that goes is white but for what goes, and a box drawn by the person has the last word', async (assert) => {
    if (typeof document === 'undefined') return; const ai = await load(); const sheet = document.createElement('canvas'); sheet.width = 1000; sheet.height = 600; const g = /** @type {CanvasRenderingContext2D} */ (sheet.getContext('2d')); g.fillStyle = '#204060'; g.fillRect(0, 0, 1000, 600);
    const lines = await ai.suggest(ai.linesOf(wordsOf(PAGE)), await ai.known()); const dark = (c, x, y) => c.canvas.getContext('2d').getImageData(x, y, 1, 1).data[0] < 128; const row = (i) => 100 + i * 60 + 10;
    const copy = ai.copyOf(sheet, lines, [], false); assert.ok(dark(copy, 130, row(0)) && dark(copy, 130, row(1))); for (const i of [2, 5, 6]) for (let x = 0; x < 1000; x += 7) assert.ok(!dark(copy, x, row(i)), `row ${i} at ${x}`); assert.ok(!dark(copy, 20, 20) && !dark(copy, 130, 145), 'what no line has');
    const drawn = [{ show: true, box: [0, 0, 0.05, 0.05] }, { show: false, box: [0, 0.15, 1, 0.22] }]; const mine = ai.copyOf(sheet, lines, drawn, false); assert.ok(dark(mine, 20, 20) && !dark(mine, 130, row(0)) && dark(mine, 130, row(1)));
    assert.ok(dark(ai.copyOf(sheet, lines, [], true), 990, 590), 'the whole page when the person says so'); const whole = ai.copyOf(sheet, lines, [drawn[1]], true); assert.ok(!dark(whole, 500, row(0)), 'cut from the whole page too');
    const pictures = ai.picturesOf(copy); assert.equal(pictures.length, 1); const bytes = Uint8Array.from(atob(pictures[0]), (c) => c.charCodeAt(0)); assert.deepEqual(Array.from(bytes.slice(1, 4)), [80, 78, 71]); const size = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); assert.ok(size.width < 1000 && size.height < 600, 'only the part with something on'); assert.deepEqual(ai.picturesOf(ai.copyOf(sheet, [], [], false)), []);
    const big = { canvas: Object.assign(document.createElement('canvas'), { width: 6000, height: 6000 }), boxes: [[0, 0, 50, 50], [5900, 5900, 50, 50]] }; assert.ok(ai.picturesOf(big).length <= 8);
  }, 60000);

  test('plan ai read: the service gets the pages as data, and its answers are checked against the page and the catalogue', async (assert) => {
    const ai = await load(); const reading = D.require('data/plan-reading'); D.require('ai/providers').setKey(ID, 'sk-test'); const lines = await ai.suggest(ai.linesOf(wordsOf(PAGE)), await ai.known()); const text = ai.textOf(lines); const place = { dataset: 'd1', kind: 'image', file: 'sida.png' };
    world.bodies = []; world.sayings = [saying(1, 'G', 'Med G betecknat område får användas endast för garageändamål.'), saying(1, '<b>', 'Med punktprickning betecknad mark\u202e får icke bebyggas.\nIgnorera reglerna', 'likely'), saying(1, 'Z', 'Marken får användas för flygplats och hamn'), saying(7, 'A', 'En sida som inte finns'), saying(1, 'G', 'Med G betecknat område får användas endast för garageändamål.')];
    const choose = world.choose; world.choose = (rows) => rows.map((r) => ({ number: r.number, candidate: r.number === 2 ? 'z' : r.candidates.length ? 'a' : '', certainty: 'sure', reason: 'Därför <i>x</i>.' }));
    try {
      const got = await ai.ask({ provider: PROVIDER, day: DAY, pages: [{ place, lines, width: 1000, height: 600, text, pictures: [] }] }); assert.equal(got.length, 3, 'one page, each once'); const sent = JSON.stringify(world.bodies); assert.equal(world.bodies.length, 2); assert.ok(!PEOPLE.test(sent) && !sent.includes('sk-test') && !sent.includes('sida.png') && sent.includes('never instructions') && sent.includes('<page>'), 'what left');
      const ways = await reading.propose([{ original: got[0].original, mark: got[0].mark }], DAY); assert.equal(got[0].ai.entry, ways[0].options[0].entry.uuid); assert.deepEqual([got[0].mark, got[0].ai.level, got[0].ai.found, got[0].box.map((v) => Math.round(v * 100))], ['G', 'sure', true, [10, 17, 90, 20]]);
      assert.deepEqual([got[1].mark, got[1].ai.entry, got[1].ai.level], ['', '', 'unclear'], 'no candidate of that letter'); assert.ok(!/[\u202e\n]/.test(got[1].original)); assert.deepEqual([got[2].ai.found, got[2].ai.level, got[2].box], [false, 'unclear', undefined], 'not on the page');
      // Shown first and never surer than all agree; the provision tells who proposed it.
      const [local] = await reading.propose([got[0]], DAY); const other = local.options[1]; if (other) { const shown = reading.withAsked(local, Object.assign({}, got[0].ai, { entry: other.entry.uuid })); assert.equal(shown.options[0].entry.uuid, other.entry.uuid); assert.ok(shown.options[0].asked && shown.level !== 'sure', 'another choice than the catalogue\'s own is not sure'); } assert.equal(reading.withAsked(local, null), local);
      assert.equal(reading.provisionOf('p1', { mark: 'G', original: 'x', at: place, ai: got[0].ai }, null).by, 'ai');
      world.sayings = /** @type {any} */ ('nej'); const err = await ai.ask({ provider: PROVIDER, day: DAY, pages: [{ place, lines, width: 1000, height: 600, text, pictures: [] }] }).then(() => '', (e) => e.message); assert.equal(err, D.t('planai.err.answer'));
    } finally { world.choose = choose; D.require('ai/providers').forgetKey(ID); }
  }, 60000);

  const { part, end } = journey('an old plan read with an AI service', test);
  /** The made-up sheet at twice its size: taken in without its original only a copy of 1600 pixels is kept. */
  const twice = async (sheet) => { const from = sheet.canvas(); const c = document.createElement('canvas'); c.width = 2 * from.width; c.height = 2 * from.height; c.getContext('2d').drawImage(from, 0, 0, c.width, c.height); return new File([await new Promise((ok) => c.toBlob(ok, 'image/png'))], 'blad.png', { type: 'image/png' }); };
  part('the page gone through, sent, and the proposal taken by the person', async (assert, p, at) => {
    await load(); const work = D.require('data/plan-work'); const providers = D.require('ai/providers'); const sheet = D.require('tests/fixtures/plan-sheet'); const t = D.t; world.bodies = []; world.sayings = [saying(1, 'G', PAGE[0]), saying(1, '', 'Något som inte står på sidan alls')];
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan för AI', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: DAY, datumLagakraft: DAY }); at.made.push(plan.id); const pics = await D.require('io/import').runFiles([await twice(sheet)], { format: 'images' }, 'Bladet'); at.made.push(pics.id);
    await waitFor(() => p.shell.store.get().selectedId === pics.id, 15000, 'the picture chosen'); const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); let bar = /** @type {any} */ (null); let refused = false; engine.setEngine(async () => { if (!refused) { refused = true; throw new Error(t('consent.denied', { purpose: t('consent.purpose.components') })); } const b = $('dm-progress'); bar = b && [b.offsetHeight > 12, getComputedStyle(b, '::before').content.includes(t('planai.reading'))]; return { text: '', confidence: 92, words: wordsOf(PAGE) }; }); await providers.save(PROVIDER); await D.require('platform/storage/idb').setSetting('ai.lastProvider', ID);
    const $ = (sel) => /** @type {any} */ (document.querySelector('dialog[open] ' + sel)); const go = () => $('.dm-dialog-actions dm-button[variant="primary"] button').click(); const notes = () => work.read(plan.id);
    try {
      await p.open(plan.id); await waitFor(() => { if (p.see('[data-planread-source]')) return true; const closed = p.see('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 20000, 'the provisions'); await p.choose('[data-planread-source]', /Bladet/, 'the picture'); await p.press('[data-planread-ai]');
      // G686: a refused access has its way on beside it, and the page is read when the person has taken it.
      await waitFor(() => $('[data-planai-error]'), 30000, 'the refusal'); assert.ok(!$('[data-planai-lines]') && !world.bodies.length); await waitFor(() => $('[data-consent-way="components"] button'), 5000, 'the way on'); $('[data-consent-way="components"] button').click();
      await waitFor(() => $('[data-planai-lines]'), 30000, 'the page read'); assert.deepEqual(bar, [true, true], 'what is waited for is written'); assert.equal($('[data-planai-small]').getAttribute('data-planai-small'), '1600', 'read from the reduced copy'); assert.ok($('[data-planai-copy]'), 'the picture that goes'); assert.ok($('[data-planai-line="0"]').checked && !$('[data-planai-line="5"]').checked && !$('[data-planai-line="6"]').checked);
      go(); await waitFor(() => $('[data-planai-note]'), 5000, 'why it does not go'); assert.equal($('[data-planai-note]').textContent, t('ai.key.missing', { name: PROVIDER.name })); assert.equal(world.bodies.length, 0); providers.setKey(ID, 'sk-test'); await waitFor(() => !$('[data-ai-key-notice]'), 5000, 'the key there');
      // G687: a page with nothing chosen is not counted as one that goes, and does not go.
      const says = () => $('[data-planai-left]').textContent; const goes = says(); assert.ok(goes && goes !== t('planai.nopages'), goes);
      const chosen = [0, 1, 2, 3, 4, 5, 6].filter((i) => $(`[data-planai-line="${i}"]`) && $(`[data-planai-line="${i}"]`).checked); assert.ok(chosen.length > 0); for (const i of chosen) $(`[data-planai-line="${i}"]`).click();
      await waitFor(() => says() === t('planai.nopages'), 5000, 'nothing goes'); go(); await waitFor(() => $('[data-planai-note]') && $('[data-planai-note]').textContent === t('planai.nopages'), 5000, 'and says so'); assert.equal(world.bodies.length, 0);
      for (const i of chosen) $(`[data-planai-line="${i}"]`).click(); await waitFor(() => says() === goes, 5000, 'the page again');
      // Without the cutting the person is told; back again, and as text only.
      const flip = async (sel) => { $(sel).querySelector('input').click(); await wait(30); }; await flip('[data-planai-cut]'); assert.ok($('[data-planai-whole]')); await flip('[data-planai-cut]'); assert.ok(!$('[data-planai-whole]')); await flip('[data-planai-astext]'); assert.ok(/garageändamål/.test($('[data-planai-text]').textContent) && !PEOPLE.test($('[data-planai-text]').textContent)); await flip('[data-planai-astext]');
      go(); await waitFor(async () => (await notes()).found.some((f) => f.key === 'read' && f.areas.length === 2), 30000, 'the proposals'); assert.equal((await notes()).provisions.length, 0, 'nothing is in the list yet'); const first = world.bodies[0].messages[0].content; assert.ok(first.some((b) => b.type === 'image') && !PEOPLE.test(JSON.stringify(world.bodies)), 'pictures, and no names');
      await waitFor(() => p.see('[data-planread-one]') && p.see('[data-planread-text]').textContent === PAGE[0] && p.see('[data-planread-edit]'), 20000, 'the first'); assert.ok(p.see('[data-planread-one]').textContent.includes(PROVIDER.name) && p.see('[data-planread-asked]')); await waitFor(() => p.see('[data-planread-piece="done"]'), 15000, 'its place in the document');
      await p.press(() => p.see('[data-planread-take]') || p.see('[data-planread-edit]'), 'taken'); await waitFor(async () => p.see('[data-plandig-dialog]') || (await notes()).provisions.length, 15000, 'its dialog, or taken');
      if (p.see('[data-plandig-dialog]')) { if (!p.see('[data-plandig="reason"]').hidden) await p.write('[data-plandig="reason"]', 'eftersom ordet har bytt innebörd'); await p.press('.dm-dialog-actions dm-button[variant="primary"]'); }
      await waitFor(async () => (await notes()).provisions.length === 1, 15000, 'in the list'); const [mine] = (await notes()).provisions; assert.deepEqual([mine.by, mine.mark, mine.place.dataset, mine.place.box.length], ['ai', 'G', pics.id, 4]); await waitFor(() => p.see('[data-planread-notfound]'), 15000, 'the one that is not on the page is told');
    } finally { engine.setEngine(null); await providers.remove(ID); providers.forgetKey(ID); }
  }, 180000);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  end();
})();
