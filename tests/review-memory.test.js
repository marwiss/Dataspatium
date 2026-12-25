// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what the review before sharing remembers (P-879, B-237; data/review-memory): per dataset and recipient the choices and
 * the codes, so that a name taken out of one version never goes with the next unasked, the same person has the same row in every
 * version, and the model keeps its own names when a version from the server takes its place. The rows IfcOpenShell writes are tried
 * with Python (`?python=1` or cached components); the rest is tried in every run.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const shareScan = D.require('data/share-scan');
  const memory = D.require('data/review-memory');
  const review = D.require('ui/share/review');
  const model = D.require('data/model');
  const step = D.require('data/ifc-step');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const catalog = D.require('engines/python/catalog');
  const { bridge } = D.require('data/python-bridge');
  const SERVER = { kind: 'server', connectorId: 'c1', documentId: 'd1' };
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const track = (meta) => { created.push(meta.id); return meta; };
  const asText = (bytes) => new TextDecoder('latin1').decode(bytes);
  const enc = (text) => new TextEncoder().encode(text);
  const house = async (change, name = 'Minneshuset') => { const text = fixtures.ifcText({ persons: true, name: 'minne.ifc' }); return track(await importer.run(new File([change ? change(text) : text], 'minne.ifc'), { format: 'model' }, null, name)); };
  const ctxFor = (...metas) => ({ store: { get: () => ({ datasets: metas.map((m) => ({ id: m.id, name: m.name })) }) }, ui: { dialog: D.require('ui/overlays').dialog } });
  const top = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
  const shown = (sel) => waitFor(() => { const d = top(); return d && d.querySelector(sel) ? d : null; }, 8000, sel);
  const buttons = (dlg) => /** @type {HTMLElement[]} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button button')));
  const pick = (dlg, part) => /** @type {any} */ (dlg.querySelector(`[data-review-ifc="${part}"]`));
  const choose = (dlg, part, v) => { const s = pick(dlg, part); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
  const people = (bytes) => (asText(bytes).match(/#\d+\s*=\s*IFC(PERSON|PERSONANDORGANIZATION|OWNERHISTORY)\([^;]*;/g) || []).map((r) => r.replace(/\s+/g, '')).sort();
  const entryOf = (o) => Object.assign({ at: '', version: '1', salt: 'salt', choices: {}, known: {}, standIns: {}, codes: {} }, o);

  test('review memory: the code is dm_hash\'s, a code stays a code, and the memory lies beside the dataset, not in its file, and goes with it', async (assert) => {
    const ds = track(await datasets.create({ name: 'Minne', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }));
    const { engine } = await datasets.ensureOpen(ds.id);
    const hash = (await engine.exec("select dm_hash('AA1 Örjan', 'salt', 16)"))[0].values[0][0];
    assert.equal(await memory.code('salt', 'AA1 Örjan'), hash);
    assert.equal(await memory.code('other', String(await memory.code('salt', 'abc'))), await memory.code('salt', 'abc'), 'not coded twice');
    await memory.keep(ds.id, SERVER, entryOf({ salt: 'hemligtsalt' }));
    assert.equal((await memory.find(ds.id, SERVER)).salt, 'hemligtsalt');
    assert.equal(await memory.find(ds.id, { kind: 'server', connectorId: 'c1', documentId: 'd2' }), null, 'another document is another recipient');
    for (const bytes of [await datasets.exportBytes(ds.id), await shareScan.copy(ds.id, {})]) assert.ok(!asText(new Uint8Array(bytes)).includes('hemligtsalt'), 'not in the file');
    await datasets.remove(ds.id, { quiet: true });
    assert.equal(await idb.getSetting(idb.REVIEW + ds.id, null), null, 'gone with the dataset');
    return 'ok';
  }, 30000);

  test('review memory: the next version starts on the choices of the last, names who is new, and asks once before names that were taken out go', async (assert) => {
    const ds = await house(null);
    const ctx = ctxFor(ds); const state = bridge.state;
    try {
      bridge.state = 'ready';
      // A new document: whose it becomes is known only once it has gone.
      const first = review.review(ctx, [ds.id]);
      const d1 = await shown('[data-review-ifc="persons"]');
      assert.ok(!d1.querySelector('[data-review-memory]'), 'nothing remembered yet');
      choose(d1, 'header', 'keep');
      buttons(d1).pop()?.click();
      const r1 = await first;
      assert.equal(await memory.find(ds.id, SERVER), null, 'kept only when it has gone');
      await r1.remember(SERVER, 1);
      const kept = await memory.find(ds.id, SERVER);
      assert.equal(kept.salt, r1.transform[ds.id].salt, 'the codes are remembered as they went in the first version');
      assert.ok(!JSON.stringify(kept).includes('Andersson'), 'codes, no names: ' + JSON.stringify(kept.known['ifc:persons']));
      // A colleague has come since then.
      const entry = Object.assign({}, kept, { known: Object.assign({}, kept.known, { 'ifc:persons': kept.known['ifc:persons'].slice(1) }) });
      await memory.keep(ds.id, SERVER, entry);
      const second = review.review(ctx, [ds.id], { to: SERVER, versionOf: [ds.id] });
      const d2 = await shown('[data-review-memory="kept"]');
      assert.deepEqual(['persons', 'owner', 'header'].map((k) => pick(d2, k).value), ['hash', 'hash', 'keep'], 'as last time');
      assert.equal(d2.querySelectorAll('[data-review-new="ifc:persons"]').length, 1, 'the new one is named');
      assert.ok(d2.querySelector('[data-review-new="ifc:persons"]').textContent.includes('Anna Andersson'));
      assert.ok(!d2.querySelector('[data-review-new="ifc:owner"]'), 'nobody new among the owners');
      choose(d2, 'persons', 'keep');
      buttons(d2).pop()?.click();
      const back = await shown('[data-review-back="1"]');
      assert.ok(back.textContent.includes(t('review.memory.back.text')) && back.textContent.includes(t('review.memory.version', { n: '1' })), back.textContent);
      buttons(back).pop()?.click();
      const r2 = await second;
      assert.equal(r2.transform[ds.id].ifc.persons, 'hash', 'replaced as before');
      assert.equal(r2.transform[ds.id].salt, kept.salt, 'with the same codes');
      // Sent by name after all: asked once, then remembered.
      const third = review.review(ctx, [ds.id], { to: SERVER });
      const d3 = await shown('[data-review-memory="kept"]');
      choose(d3, 'persons', 'keep'); buttons(d3).pop()?.click();
      buttons(await shown('[data-review-back]'))[1].click();
      const r3 = await third;
      assert.equal(r3.transform[ds.id].ifc.persons, undefined);
      await r3.remember(SERVER, 2);
      const fourth = review.review(ctx, [ds.id], { to: SERVER });
      const d4 = await shown('[data-review-memory="kept"]');
      assert.equal(pick(d4, 'persons').value, 'keep');
      buttons(d4).pop()?.click();
      assert.ok(await fourth, 'not asked again');
      // Forgotten: the usual start and new codes.
      const fifth = review.review(ctx, [ds.id], { to: SERVER });
      const d5 = await shown('[data-review-forget]');
      /** @type {HTMLElement} */ (d5.querySelector('[data-review-forget] button')).click();
      await waitFor(() => !d5.querySelector('[data-review-forget]'), 5000, 'forgotten');
      assert.deepEqual(['persons', 'header'].map((k) => pick(d5, k).value), ['hash', 'remove']);
      buttons(d5).pop()?.click();
      assert.ok((await fifth).transform[ds.id].salt !== kept.salt, 'a new salt');
      assert.equal(await memory.find(ds.id, SERVER), null);
    } finally { bridge.state = state; for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); }
    return 'ok';
  }, 60000);

  test('review memory: without Python the names are not sent in silence: replacing stays chosen and starts it, and nothing goes when it cannot', async (assert) => {
    const ds = await house(null);
    const ctx = ctxFor(ds); const state = bridge.state; const start = bridge.start; let started = 0;
    await memory.keep(ds.id, SERVER, entryOf({ choices: { 'ifc:persons': { choice: 'hash', version: '1' }, 'ifc:owner': { choice: 'hash', version: '1' } } }));
    try {
      bridge.state = 'idle';
      bridge.start = async () => { started++; throw new Error('no network'); };
      const one = review.review(ctx, [ds.id], { to: SERVER, versionOf: [ds.id] });
      const d1 = await shown('[data-review-ifc-python="again"]');
      assert.equal(pick(d1, 'persons').value, 'hash'); assert.equal(started, 0, 'not by itself');
      buttons(d1).pop()?.click();
      const stopped = await waitFor(() => { const d = top(); return d && d.textContent.includes('no network') ? d : null; }, 8000, 'the failure told');
      buttons(stopped).pop()?.click();
      assert.equal(await one, null, 'nothing goes');
      bridge.start = async () => { started++; bridge.state = 'ready'; };
      const two = review.review(ctx, [ds.id], { to: SERVER, versionOf: [ds.id] });
      buttons(await shown('[data-review-ifc-python="again"]')).pop()?.click();
      assert.equal((await two).transform[ds.id].ifc.persons, 'hash'); assert.equal(started, 2);
      // Nothing remembered, but the server's version has codes: replacing is where it starts, with the server's own codes.
      await memory.forget(ds.id, SERVER); bridge.state = 'ready';
      const own = (await model.original(ds.id)).bytes; const { persons } = await step.personal(own);
      const coded = asText(own).replace(new RegExp(`(#${persons[0].id}\\s*=\\s*IFCPERSON)\\([^;]*;`), "$1('00112233445566aa','00112233445566aa',$,$,$,$,$,$);");
      const three = review.review(ctx, [ds.id], { to: SERVER, versionOf: [ds.id], base: async () => enc(coded) });
      const d3 = await shown('[data-review-memory="found"]');
      assert.equal(pick(d3, 'persons').value, 'hash');
      buttons(d3).pop()?.click();
      assert.deepEqual((await three).transform[ds.id].codes, { [String(persons[0].id)]: '00112233445566aa' });
    } finally { bridge.state = state; bridge.start = start; for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); }
    return 'ok';
  }, 60000);

  test('review memory: a version from the server with codes leaves the model its own names, also when the server moved the row, and tells of a code it does not know', async (assert) => {
    const ds = await house(null);
    const cde = { connectorId: 'c1', documentId: 'd1', versionIndex: 1 };
    const mine = (await model.original(ds.id)).bytes; const { persons, header } = await step.personal(mine);
    assert.ok(persons.length >= 2, 'people to code');
    const codeOf = Object.fromEntries(await Promise.all(persons.map(async (p) => [p.id, await memory.code('salt', p.key)])));
    let theirs = asText(mine);
    for (const p of persons) theirs = theirs.replace(new RegExp(`(#${p.id}\\s*=\\s*IFCPERSON)\\([^;]*;`), `$1('${codeOf[p.id]}','${codeOf[p.id]}',$,$,$,$,$,$);`);
    const moved = persons[1].id;
    theirs = theirs.replace(new RegExp(`#${moved}(?=[^0-9])`, 'g'), '#990001').replace(`'${header[0]}'`, `'${await memory.code('salt', header[0])}'`);
    const plain = await memory.own(ds.id, cde, enc(theirs.replace(new RegExp(Object.values(codeOf).join('|'), 'g'), 'Testnamn')));
    assert.deepEqual([plain.kept, plain.left], [0, 0], 'no codes, nothing done');
    await memory.keep(ds.id, SERVER, entryOf({ choices: { 'ifc:persons': { choice: 'hash', version: '1' }, 'ifc:header': { choice: 'hash', version: '1' } } }));
    const got = await memory.own(ds.id, cde, enc(theirs));
    assert.deepEqual([got.kept, got.left], [persons.length, 0]);
    const after = await step.personal(got.bytes);
    assert.deepEqual(after.persons.map((p) => p.label).sort(), persons.map((p) => p.label).sort(), 'every name');
    assert.ok(after.persons.some((p) => p.id === 990001) && after.header.includes(header[0]) && !after.coded.length, 'in the row the server gave it, and the header');
    // Codes made with another salt: told, not hidden, and never another person's name.
    await memory.keep(ds.id, SERVER, entryOf({ salt: 'another', choices: { 'ifc:persons': { choice: 'hash', version: '1' } } }));
    const lost = await memory.own(ds.id, cde, enc(theirs));
    assert.deepEqual([lost.kept, lost.left], [0, persons.length - 1]);
    assert.ok(memory.words(lost).includes(t('review.memory.own.left', { n: persons.length - 1 })), memory.words(lost));
    return 'ok';
  }, 60000);

  test('review memory: a name written here since the model was fetched stays when the server\'s version comes, one changed there is taken, and what is not kept is told (P-1923)', async (assert) => {
    const cde = { connectorId: 'c1', documentId: 'd9', versionIndex: 1 }; const base = fixtures.ifcText({ persons: true, name: 'minne.ifc' });
    const renamed = (/** @type {string} */ text, /** @type {string} */ from, /** @type {string} */ to) => { assert.equal(text.split(from).length, 2, from); return text.replace(from, () => to); };
    const mine = renamed(renamed(base, "IFCPERSON($,'Berg','Bo'", "IFCPERSON($,'Provberg','Bo'"), "IFCPERSON($,'Ek','Cecilia'", "IFCPERSON($,'Provek','Cecilia'");
    const ds = await house(() => mine, 'Namnen här');
    // The server's version: the organisation as it was proposed, and a person whom somebody else changed there.
    const firm = "'Arkitektkontoret Test AB'"; const theirs = renamed(base, `IFCORGANIZATION($,${firm}`, "IFCORGANIZATION($,'Provkontoret AB'"); let asked = 0;
    const from = (/** @type {string|null} */ text) => ({ base: async () => { asked++; if (text === null) throw new Error('404'); return enc(text); } });
    const got = await memory.own(ds.id, cde, enc(theirs), from(base)); const text = asText(got.bytes);
    assert.deepEqual([got.changed, got.lost, asked], [2, 0, 1]); assert.ok(["'Provberg','Bo'", "'Provek','Cecilia'", "'Provkontoret AB'"].every((x) => text.includes(x)) && !text.includes("'Berg'"), text.slice(0, 3000));
    assert.equal(memory.words(got), t('review.memory.own.changed', { n: 2 }));
    const other = await memory.own(ds.id, cde, enc(renamed(theirs, "IFCPERSON($,'Ek','Cecilia'", "IFCPERSON($,'Annanek','Cecilia'")), from(base));
    assert.deepEqual([other.changed, other.lost], [1, 1], 'both changed one of them: the server\'s, and told'); assert.ok(asText(other.bytes).includes("'Annanek'") && asText(other.bytes).includes("'Provberg'")); assert.ok(memory.words(other).includes(t('review.memory.own.lost', { n: 1 })), memory.words(other));
    const there = await memory.own(ds.id, cde, enc(theirs), from(mine)); assert.deepEqual([there.changed, there.lost], [0, 0], 'changed on the server alone'); assert.equal(asText(there.bytes) === asText(enc(theirs)), true, 'as it was'); assert.equal(memory.words(there), '');
    const unread = await memory.own(ds.id, cde, enc(theirs), from(null)); assert.deepEqual([unread.changed, unread.lost, asText(unread.bytes) === asText(enc(theirs))], [0, 2, true], 'the version fetched is not to be had: told, never passed over');
    asked = 0; const same = await memory.own(ds.id, cde, enc(mine), from(base)); assert.equal(asked, 0, 'nothing is fetched when no name differs'); assert.equal(memory.words(same), '');
    return 'ok';
  }, 60000);

  test('review memory: IfcOpenShell writes the same rows for the same people in the next version, also for stand-ins beside kept people and IFC2X3\'s neutral owner', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await bridge.start(); await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const one = await house(null);
    // The same model with an object more, whose id is the one a new row would have taken.
    const top1 = Math.max(...Array.from(asText((await model.original(one.id)).bytes).matchAll(/#(\d+)\s*=/g), (m) => Number(m[1])));
    const more = await house((text) => text.replace(/ENDSEC;\s*END-ISO/, `#${top1 + 40}=IFCORGANIZATION($,'Ny part',$,$,$);\nENDSEC;\nEND-ISO`), 'Minneshuset 2');
    const written = async (id, tr) => { const c = track(await datasets.importBytes(await shareScan.copy(id, tr), { name: 'kopia' }, { quiet: true })); return (await model.original(c.id)).bytes; };
    for (const ifc of [{ persons: 'hash', owner: 'hash', actors: 'hash' }, { owner: 'hash' }]) {
      const standIns = {};
      const v1 = people(await written(one.id, { ifc, salt: 'salt', standIns }));
      const v2 = people(await written(more.id, { ifc, salt: 'salt', standIns }));
      assert.deepEqual(v2, v1, JSON.stringify(ifc));
      assert.equal(Object.keys(standIns).length > 0, !ifc.persons, 'new rows only beside kept people');
    }
    const old = (text) => text.replace(/FILE_SCHEMA\s*\(\('IFC4'\)\)/, "FILE_SCHEMA(('IFC2X3'))");
    const was = old(fixtures.ifcText({ name: 'gammal.ifc' }));
    if (was.includes('IFC2X3')) {
      const a = track(await importer.run(new File([was], 'gammal.ifc'), { format: 'model' }, null, 'Gammal'));
      const standIns = {};
      const v1 = people(await written(a.id, { ifc: { owner: 'remove' }, salt: 'salt', standIns }));
      await wait(1100);
      assert.deepEqual(people(await written(a.id, { ifc: { owner: 'remove' }, salt: 'salt', standIns })), v1, 'the neutral owner, at the same time');
    }
    return 'ok';
  }, 300000);

  // A model on its way to the server's check, before any review (P-1923). The stub writes codes as the wheel does, by the parts it is given.
  const CODE = 'a1b2c3d4e5f60718'; const swap = (/** @type {string} */ text, /** @type {string} */ from, /** @type {string} */ to) => { if (text.split(from).length !== 2) throw new Error('not once: ' + from); return text.replace(from, () => to); };
  const stubbed = (/** @type {string} */ text, /** @type {any} */ o) => {
    let s = text;
    if (o.persons) s = s.replace(/IFCPERSON\([^;]*;/g, `IFCPERSON('${CODE}','${CODE}',$,$,$,$,$,$);`).replace(/'\+46 70 [^']*'|'anna\.[^']*'|'(?:Test|Prov)gatan [^']*'/g, `'${CODE}'`);
    if (o.organizations) s = s.replace(/'\+46 90 [^']*'|'[^']*@arkitekt[^']*'/g, `'${CODE}'`);
    if (o.header) s = s.replace(/FILE_NAME\([^;]*;/, `FILE_NAME('minne.ifc','2026-11-04T12:00:00',('${CODE}'),('${CODE}'),'Testverktyg','Testprogram 1.0','${CODE}');`);
    if (o.actors) s = s.replace(/(IFC(?:ACTOR|OCCUPANT)\('[^']*',[^,]*,)'[^']*',(?:\$|'[^']*')/g, `$1'${CODE}',$`);
    if (o.text) for (const m of o.matches) s = s.split(m).join(CODE);
    return s;
  };
  const inCheck = async (/** @type {(calls: any[], check: (mine: string, base: string|null) => Promise<{sent: Uint8Array, given: Uint8Array, told: number}>) => Promise<any>} */ fn, write = stubbed) => {
    const real = bridge.runIfcScrub; const calls = /** @type {any[]} */ ([]);
    bridge.runIfcScrub = async (/** @type {any} */ bytes, /** @type {any} */ o) => { calls.push(o); return { bytes: enc(write(new TextDecoder().decode(bytes), o)), info: {}, log: [] }; };
    try { return await fn(calls, async (mine, base) => { const given = enc(mine); let told = 0; const sent = await memory.forCheck(given, async () => (base === null ? null : enc(base)), (n) => { told = n; }); return { sent, given, told }; }); } finally { bridge.runIfcScrub = real; }
  };
  const kinds = () => {
    const base = fixtures.ifcText({ persons: true, name: 'minne.ifc' }); const plain = fixtures.ifcText({ name: 'minne.ifc' }).replace(/IFCPERSON\([^;]*;/, "IFCORGANIZATION($,'Ingen person',$,$,$);");
    return /** @type {Array<[string, string, string, string, string[], number]>} */ ([
      ['a person\'s phone, the name unchanged', base, "'+46 70 000 00 01'", "'+46 70 000 00 09'", ['persons'], 0], ['a person\'s street', base, "'Testgatan 1'", "'Provgatan 2'", ['persons'], 0], ['a person\'s name', base, "'Berg','Bo'", "'Provberg','Bo'", ['persons'], 0],
      ['an organisation\'s e-mail', base, "'info@arkitekt.example.se'", "'prov@arkitekt.example.se'", ['organizations'], 0],
      ['the header\'s authorisation', base, "'Testprogram 1.0','Bo Berg')", "'Testprogram 1.0','Provchef')", ['header'], 0],
      ['the header\'s author, in a file with no person', plain, "('Testare')", "('Provskrivare')", ['header'], 0], ['the header\'s organisation, in a file with no person', plain, "('Testbolaget')", "('Provfirman')", ['header'], 0],
      ['an actor\'s name', base, "'Byggherre'", "'Provherre'", ['actors', 'persons'], 2], ['an occupant\'s description', base, "'Hyresg\\X2\\00E4\\X0\\st',$", "'Hyresg\\X2\\00E4\\X0\\st','Provhyrd'", ['actors', 'persons'], 2],
      ['a description', base, "'Kontakt bo.berg@example.se'", "'Kontakt prov.ett@example.se'", ['text'], 1], ['a property', base, "'Kontrollant 19121212-1212'", "'Kontrollant prov.ett@example.se'", ['text'], 1],
    ]);
  };
  test('review memory: before the server\'s check of a preview each kind of personal data goes as a code when the server does not have it, and as it is when it does (P-1923)', (assert) => inCheck(async (calls, check) => {
    for (const [what, base, from, to, parts, told] of kinds()) {
      const mine = swap(base, from, to); const word = /Prov[a-z]+|prov(?:\.ett)?@[a-z.]+|\+46 70 000 00 09/.exec(to)?.[0] || ''; assert.ok(word && mine.includes(word), what);
      calls.length = 0; const got = await check(mine, base);
      assert.deepEqual([calls.length, Object.keys(calls[0] || {}).filter((k) => calls[0][k] === 'hash').sort(), asText(got.sent).includes(word), got.told], [1, parts, false, told], what); assert.deepEqual(calls[0].matches, parts[0] === 'text' ? ['prov.ett@example.se'] : [], what);
      assert.equal(asText(got.given).includes(word), true, what + ': the preview keeps it');
      const known = await check(mine, mine); assert.deepEqual([calls.length, known.sent === known.given], [1, true], what + ': the server has it');
    }
    // Nothing kept of the server's version: nothing is known there.
    calls.length = 0; await check(kinds()[0][1], null); assert.deepEqual(Object.keys(calls[0]).filter((k) => calls[0][k] === 'hash').sort(), ['actors', 'header', 'organizations', 'persons', 'text']); assert.deepEqual(calls[0].matches.sort(), ['19121212-1212', 'bo.berg@example.se']);
    return 'ok';
  }), 120000);

  test('review memory: what cannot be a code before the server\'s check means that nothing is sent: a value from an enumeration, a text that would grow too long, a building\'s use, and what the codes missed (P-1923)', async (assert) => {
    const base = fixtures.ifcText({ persons: true, name: 'minne.ifc' }); const rows = (/** @type {string} */ text, /** @type {string[]} */ more) => text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => more.join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    const single = "IFCPROPERTYSINGLEVALUE('Tillverkare',$,IFCLABEL('Testfabriken'),$)"; const mail = 'p@example.se'; const chosen = (/** @type {string} */ of) => swap(base, single, `IFCPROPERTYENUMERATEDVALUE('Tillverkare',$,(IFCLABEL('${mail}')),${of})`);
    const listed = rows(chosen('#900001'), [`#900001=IFCPROPERTYENUMERATION('Val',(IFCLABEL('${mail}')),$);`]);
    const long = swap(base, "IFCLABEL('Testfabriken')", `IFCLABEL('${'x'.repeat(240)} ${mail}')`); const building = Number((/#(\d+)\s*=\s*IFCBUILDING\(/.exec(base) || [])[1]); const g = (/** @type {number} */ n) => '3ProvForbrukning000000'.slice(0, 20) + String(n).padStart(2, '0');
    const used = (/** @type {string} */ v) => rows(base, [`#900001=IFCPERFORMANCEHISTORY('${g(1)}',$,'Elen',$,$,$,'OPERATION',$);`, `#900002=IFCRELASSIGNSTOCONTROL('${g(2)}',$,$,$,(#${building}),$,#900001);`, `#900003=IFCRELDEFINESBYPROPERTIES('${g(3)}',$,$,$,(#900001),#900004);`, `#900004=IFCPROPERTYSET('${g(4)}',$,'Pset_UtilityConsumptionPHistory',$,(#900005));`,
      "#900005=IFCPROPERTYREFERENCEVALUE('Electricity',$,$,#900006);", "#900006=IFCIRREGULARTIMESERIES('Electricity',$,'2023-12-31T23:59:59','2024-12-31T23:59:59',.DISCRETE.,.MEASURED.,$,$,(#900007));", `#900007=IFCIRREGULARTIMESERIESVALUE('2024-12-31T23:59:59',(IFCENERGYMEASURE(${v})));`]);
    const refused = async (/** @type {Promise<any>} */ p) => p.then(() => 'sent', (/** @type {any} */ e) => e.message); const why = (/** @type {string} */ k) => t('review.memory.check.' + k);
    await inCheck(async (calls, check) => {
      assert.equal(await refused(check(listed, base)), why('fixed')); assert.equal(await refused(check(long, base)), why('long')); assert.equal(await refused(check(used('42.5'), base)), why('consumption')); assert.equal(await refused(check(used('43.5'), used('42.5'))), why('consumption'), 'another value'); assert.equal(await refused(check(used('42.5'), null)), why('consumption'), 'nothing known');
      assert.equal(calls.length, 0, 'nothing went as far as the codes');
      for (const x of [listed, long, used('42.5')]) { const got = await check(x, x); assert.equal(got.sent === got.given, true, 'the server has it'); }
      // The rest of a model with a use the server knows is judged as always, and a chosen value with no list may be a code.
      const both = await check(swap(used('42.5'), "'Berg','Bo'", "'Provberg','Bo'"), used('42.5')); assert.equal(asText(both.sent).includes('IFCENERGYMEASURE(42.5)') && !asText(both.sent).includes('Provberg'), true);
      assert.ok(asText((await check(chosen('$'), base)).sent).includes(`IFCPROPERTYENUMERATEDVALUE('Tillverkare',$,(IFCLABEL('${CODE}')),$)`));
    });
    for (const [what, b, from, to] of kinds()) await inCheck(async (_calls, check) => { assert.equal(await refused(check(swap(b, from, to), b)), why('left'), what); }, (text) => text);
    return 'ok';
  }, 180000);

  test('review memory: IfcOpenShell writes the codes for the server\'s check: no row more or less, every value of its type, and nothing left of what the server did not have (P-1923)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await bridge.start(); await waitFor(() => bridge.state !== 'busy', 60000, 'Python free'); const every = kinds(); const base = every[0][1]; const ids = (/** @type {string} */ s) => Array.from(s.matchAll(/^#(\d+)\s*=\s*(\w+)\(/gm), (m) => m[1] + m[2]).sort().join();
    for (const [what, b, from, to] of every.filter((x) => x[1] === base)) {
      const mine = swap(b, from, to); const sent = asText(await memory.forCheck(enc(mine), async () => enc(b))); assert.equal(ids(sent), ids(mine), what); assert.ok(!/Prov|prov\.ett|prov@|00 09/.test(sent), what);
      if (what === 'a property') assert.ok(/IFCPROPERTYSINGLEVALUE\('Ansvarig',\$,IFCTEXT\('Kontrollant [0-9a-f]{16}'\),\$\)/.test(sent), sent.match(/IFCPROPERTYSINGLEVALUE\('Ansvarig'[^;]*;/)?.[0]);
    }
    let told = 0; const all = asText(await memory.forCheck(enc(base), async () => null, (n) => { told = n; })); assert.equal(ids(all), ids(base)); assert.equal(told, 4, 'two texts, an actor and an occupant');
    for (const w of ['Andersson', 'Testgatan', '+46 70', '+46 90', 'example.se', "'Berg'", 'Bo Berg', 'Cecilia', '19121212', 'Byggherre']) assert.ok(!all.includes(w), w);
    return 'ok';
  }, 240000);

  test('review memory: cleanup', async () => {
    for (const id of created) await datasets.remove(id, { quiet: true }).catch(() => {});
    return 'ok';
  });
})();
