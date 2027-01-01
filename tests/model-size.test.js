// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what is said of a model too large for the browser (data/model-size, P-1094): refused by its size before a byte of it is read,
 * also in an .ifczip and in Inhämta; refused to Python before Python starts; and an engine out of memory in words to act on. The sizes
 * are stand-ins: no large file is made. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const sizes = D.require('data/model-size'); const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const { t, formatBytes } = D.require('ui/i18n');
  const said = async (/** @type {() => any} */ work) => { try { await work(); } catch (err) { return String((err && err.message) || err); } return ''; };
  /** A file that says it is so large, and fails when it is read. @param {string} name @param {number} size @returns {any} */
  const large = (name, size) => { const f = new File(['ISO-10303-21;'], name); Object.defineProperty(f, 'size', { value: size }); Object.defineProperty(f, 'arrayBuffer', { value: async () => { throw new Error('read'); } }); return f; };
  /** A ZIP whose directory says how large its only file is. @param {string} path @param {number} size */
  function zip(path, size) {
    const name = new TextEncoder().encode(path); const cd = 46 + name.length; const b = new Uint8Array(cd + 22); const v = new DataView(b.buffer);
    v.setUint32(0, 0x02014b50, true); v.setUint32(20, 10, true); v.setUint32(24, size, true); v.setUint16(28, name.length, true); b.set(name, 46);
    v.setUint32(cd, 0x06054b50, true); v.setUint16(cd + 8, 1, true); v.setUint16(cd + 10, 1, true); v.setUint32(cd + 12, cd, true); return b;
  }
  const refusal = (/** @type {number} */ n) => t('model.err.large', { size: formatBytes(n), max: formatBytes(sizes.LIMITS.read) });

  test('model size: a model too large is refused before it is read, in an .ifczip too, and in Inhämta (P-1094)', async (assert) => {
    const before = (await datasets.list()).length; const model = D.require('io/importers/model');
    assert.equal(await said(() => model.preview(large('vag.ifc', 900e6))), refusal(900e6), 'the preview');
    assert.equal(await said(() => model.importFile(large('vag.IFC', 900e6))), refusal(900e6), 'the import');
    assert.equal(await said(() => model.preview(large('vag.ifc', 700e6))), 'read', 'one the browser holds is read');
    assert.equal(await said(() => model.preview(new File([zip('mapp/vag.ifc', 2e9)], 'vag.ifczip'))), refusal(2e9), 'the model in the ZIP');
    assert.equal(await said(() => importer.preview(large('vag.ifc', 900e6), { format: 'model' })), refusal(900e6), 'the preview Inhämta makes');
    // From a server or a converter the bytes are here already: refused before the dataset is begun.
    const bytes = /** @type {any} */ ({ byteLength: 900e6, length: 900e6 });
    assert.equal(await said(() => D.require('data/model').createIfcDataset({ name: 'Vägen', fileName: 'vag.ifc', bytes })), refusal(900e6)); assert.equal((await datasets.list()).length, before, 'nothing is left');
    return refusal(900e6);
  });

  test('model size: a word before a model that may need more memory than the computer has (P-1094)', async (assert) => {
    assert.equal(sizes.warning(20e6, 8), ''); assert.equal(sizes.warning(20e6, 2), '', 'a small one never'); assert.equal(sizes.warning(300e6, 16), '');
    assert.equal(sizes.warning(300e6, 4), t('model.import.heavy', { size: formatBytes(300e6), need: '6', have: '4' }));
    const own = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory');
    try { Object.defineProperty(navigator, 'deviceMemory', { value: undefined, configurable: true }); assert.equal(sizes.warning(600e6), t('model.import.heavy.unknown', { size: formatBytes(600e6), need: '11' })); } finally { if (own) Object.defineProperty(navigator, 'deviceMemory', own); else delete (/** @type {any} */ (navigator).deviceMemory); }
    return 'ok';
  });

  test('model size: Inhämta says that a dropped model is too large, and what to do (P-1094)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;'; document.body.appendChild(root);
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const end = Date.now() + 15000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('not shown: ' + what); await new Promise((x) => setTimeout(x, 30)); } };
    const shell = await D.require('app').start(root);
    try {
      shell.activate('inhamta'); /** @type {HTMLElement} */ (await until(() => root.querySelector('.dm-left [data-source="file"]'), 'the sources')).click();
      const zone = await until(() => root.querySelector('.dm-center dm-dropzone'), 'the drop zone'); zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [large('anlaggning.ifc', 900e6)] }, bubbles: true }));
      await until(() => Array.from(root.querySelectorAll('.dm-error')).some((x) => x.textContent === refusal(900e6)), 'the refusal'); assert.ok(!root.querySelector('.dm-center dm-progress'), 'and nothing goes on');
    } finally { if (shell.destroy) shell.destroy(); root.remove(); }
    return 'ok';
  });

  test('model size: a model and the library its change takes from are refused together before Python starts or the library is read, and so is a large model\'s clean-up (P-2087)', async (assert) => {
    const { text } = D.require('tests/house-fixture').house(); const made = [];
    try {
      for (const [name, size] of /** @type {Array<[string, number]>} */ ([['Anläggningen', 300e6], ['Biblioteket', 150e6]])) { const m = await D.require('data/model').createIfcDataset({ name, fileName: name + '.ifc', bytes: new TextEncoder().encode(text) }); made.push(m.id); await (await datasets.ensureOpen(m.id)).engine.run('update _files set size = ?', [size]); }
      const [own, lib] = made; const ops = D.require('data/ifc-ops'); const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); for (let i = 0; i < 300 && bridge.state === 'busy'; i++) await new Promise((x) => setTimeout(x, 50)); const state = bridge.state; const real = bridge.runIfcChangeset; const given = /** @type {any[]} */ ([]);
      const words = t('model.err.large.beside', { size: formatBytes(300e6), beside: formatBytes(150e6), max: formatBytes(sizes.LIMITS.change) }); const steps = [{ tool: 'append_type', library: lib, type: 'x' }];
      try {
        bridge.runIfcChangeset = async (/** @type {any[]} */ _c, /** @type {any} */ m, /** @type {any} */ o) => { given.push([m.name, o.libraries.length]); return { bytes: m.ifc, info: {}, log: [] }; };
        assert.equal(await said(() => ops.previewChangeset(own, steps)), words, 'the preview'); assert.equal(await said(() => D.require('data/recipes').apply(own, 'ifc_changeset', { changes: JSON.stringify(steps) })), words, 'the approval'); assert.deepEqual(given, [], 'nothing is run');
        await (await datasets.ensureOpen(lib)).engine.run('update _files set size = 50000000'); assert.equal(await said(() => ops.previewChangeset(own, steps)), ''); assert.deepEqual(given, [['Anläggningen.ifc', 1]], 'a smaller library is given');
      } finally { bridge.runIfcChangeset = real; ops.forgetPreview(); }
      await (await datasets.ensureOpen(own)).engine.run('update _files set size = 700000000'); const scan = await D.ensure(['dela'], () => D.require('data/share-scan'));
      assert.equal(await said(() => scan.copy(own, { ifc: { persons: 'hash' } })), t('model.err.large.python', { size: formatBytes(700e6), max: formatBytes(sizes.LIMITS.change) }), 'the clean-up'); assert.equal(bridge.state, state, 'Python stands as it did');
      return words;
    } finally { for (const id of made) await datasets.remove(id); }
  });

  test('model size: Python is not started for a model it cannot hold, and an engine out of memory is told in words (P-1094)', async (assert) => {
    const { text } = D.require('tests/house-fixture').house(); const meta = await D.require('data/model').createIfcDataset({ name: 'För stor för Python', fileName: 'stor.ifc', bytes: new TextEncoder().encode(text) });
    try {
      const handle = await datasets.ensureOpen(meta.id); await handle.engine.run('update _files set size = 700000000');
      const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); for (let i = 0; i < 300 && bridge.state === 'busy'; i++) await new Promise((x) => setTimeout(x, 50)); const state = bridge.state;
      const words = (/** @type {number} */ max) => t('model.err.large.python', { size: formatBytes(700e6), max: formatBytes(max) }); const ops = D.require('data/ifc-ops');
      assert.equal(await said(() => ops.previewChangeset(meta.id, [{ tool: 'set_attributes', items: [{ id: 1, name: 'Prov' }] }])), words(sizes.LIMITS.change));
      assert.equal(await said(() => ops.basicsOf(meta.id)), words(sizes.LIMITS.change)); assert.equal(await said(() => bridge.ifcTool(meta.id, 'ids', { ids: '/data/ids/prov.ids' })), words(sizes.LIMITS.change), 'a check too (P-2142)'); assert.equal(bridge.state, state, 'Python stands as it did');
      assert.equal(await said(() => D.require('data/model-intake').upgrade({ byteLength: 700e6 }, 'stor.ifc')), words(sizes.LIMITS.python));
    } finally { await datasets.remove(meta.id); }
    for (const x of ['string or blob too big', "Failed to execute 'postMessage' on 'DedicatedWorkerGlobalScope': The ArrayBuffer/ArrayBufferView size exceeds the supported range.", 'Array buffer allocation failed', 'MemoryError', 'OSError: Unable to open file for reading']) {
      const err = new Error(x); assert.equal(sizes.told(err, 5e8).message, t('model.err.memory', { size: formatBytes(5e8) })); assert.equal(sizes.told(err).message, t('model.err.memory.python')); assert.equal(sizes.told(err).cause, err, 'the engine\'s own words are kept');
    }
    const other = new Error(t('model.err.noelements')); assert.equal(sizes.told(other, 5e8), other, 'any other error stays');
    return 'ok';
  });
  test('model size: Python is started for the change that comes only where nothing is asked or fetched, there is memory for it and no AI is at work (P-3166)', async (assert) => {
    const nav = (/** @type {number|undefined} */ deviceMemory, userAgent = 'Mozilla/5.0 (Windows NT 10.0)', maxTouchPoints = 0) => ({ deviceMemory, userAgent, maxTouchPoints });
    const room = (/** @type {number} */ mb, /** @type {any} */ n) => sizes.roomAhead(mb * 1e6, n);
    assert.deepEqual([room(26, nav(8)), room(290, nav(8)), room(26, nav(4)), room(26, nav(2)), room(26, nav(undefined)), room(290, nav(undefined))], [true, true, false, false, true, false], 'by the memory');
    const fox = (/** @type {string} */ system) => nav(undefined, `Mozilla/5.0 (${system}; rv:148.0) Gecko/20100101 Firefox/148.0`);
    assert.deepEqual([room(290, fox('Windows NT 10.0; Win64; x64')), room(320, fox('X11; Linux x86_64')), room(330, fox('Windows NT 10.0; Win64; x64'))], [true, true, false], 'Firefox does not tell: 8 GB less a margin');
    assert.deepEqual([room(290, fox('Windows NT 10.0')), room(26, fox('Windows NT 10.0')), room(5, fox('Android 15; Mobile'))], [false, true, false], 'but not one of 32 bits, nor on a phone');
    const beside = (/** @type {number} */ mb, /** @type {any} */ n) => sizes.roomBeside(mb * 1e6, n);
    assert.deepEqual([beside(0, nav(8)), beside(300, nav(8)), beside(330, nav(8)), beside(0, nav(4)), beside(0, nav(2)), beside(0, nav(undefined)), beside(0, nav(undefined, 'Mozilla/5.0 (Macintosh)')), beside(0, nav(8, 'Mozilla/5.0 (Linux; Android 15) Mobile')), beside(0, nav(undefined, 'Mozilla/5.0 (Macintosh)', 5))], [true, true, false, false, false, false, false, false, false], 'a second session: 1.5 GB more, and never where the browser may have 4 GB');
    assert.deepEqual([beside(0, fox('Windows NT 10.0; Win64; x64')), beside(200, fox('Windows NT 10.0; Win64; x64')), beside(240, fox('Windows NT 10.0; Win64; x64'))], [true, true, false], 'and in Firefox');
    assert.deepEqual([room(5, nav(8, 'Mozilla/5.0 (Linux; Android 15) Mobile')), room(5, nav(undefined, 'Mozilla/5.0 (Macintosh)', 5)), room(5, nav(undefined, 'Mozilla/5.0 (Macintosh)'))], [false, false, true], 'never on a phone or a tablet');
    const { text } = D.require('tests/house-fixture').house(); const meta = await D.require('data/model').createIfcDataset({ name: 'I förväg', fileName: 'hus.ifc', bytes: new TextEncoder().encode(text) });
    const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); for (let i = 0; i < 300 && bridge.state === 'busy'; i++) await new Promise((x) => setTimeout(x, 50));
    const ops = D.require('data/ifc-ops'); const catalog = D.require('engines/python/catalog'); const consent = D.require('platform/consent'); const real = { state: bridge.state, start: bridge.start, open: bridge.openAhead, models: bridge.modelsOpen, cached: catalog.cachedPackages, kept: consent.state, room: sizes.roomAhead };
    let cached = true; let kept = /** @type {string|null} */ ('granted'); let much = true; const did = /** @type {any[]} */ ([]);
    try {
      bridge.modelsOpen = false; bridge.state = 'idle'; bridge.start = async (/** @type {any} */ o) => { did.push(['start', o]); bridge.state = 'ready'; }; bridge.openAhead = async () => { did.push(['open']); };
      catalog.cachedPackages = async () => cached; consent.state = async () => kept; sizes.roomAhead = () => much;
      kept = null; assert.equal(await ops.startAhead(meta.id), false, 'no consent'); kept = 'denied'; assert.equal(await ops.startAhead(meta.id), false); kept = 'granted'; cached = false; assert.equal(await ops.startAhead(meta.id), false, 'not fetched'); cached = true; much = false; assert.equal(await ops.startAhead(meta.id), false, 'little memory'); much = true;
      const off = datasets.onRead(() => {}); try { assert.equal(await ops.startAhead(meta.id), false, 'an AI at work'); } finally { off(); }
      assert.deepEqual(did, [], 'nothing was started'); assert.equal(await ops.startAhead(meta.id), true); assert.deepEqual(did, [['start', { ask: false, ahead: true }], ['open']]);
      // Let go without a change it is ended after a while; not while steps wait, not once it has been used, and not when a tool is taken up again.
      const own = Object.getPrototypeOf(bridge); let closed = 0; const rest = (/** @type {number} */ ms) => new Promise((x) => setTimeout(x, ms)); const engine = bridge.engine; bridge.letGo = () => { closed++; bridge.unused = false; };
      try {
        bridge.state = 'ready'; bridge.unused = true; ops.restAhead(() => true, 20); await rest(120); assert.equal(closed, 0, 'steps wait for it'); ops.restAhead(undefined, 60); await ops.startAhead(meta.id); await rest(150); assert.equal(closed, 0, 'taken up again');
        bridge.state = 'busy'; ops.restAhead(undefined, 20); await rest(120); assert.equal(closed, 0, 'at work'); bridge.state = 'ready'; await rest(120); assert.equal(closed, 1, 'and ended once it is done');
        bridge.unused = false; ops.restAhead(undefined, 20); await rest(80); assert.equal(closed, 1, 'one that has been used stays');
        const ready = bridge.ready; try { bridge.ready = Promise.resolve(); bridge.unused = true; await own.start.call(bridge, { ask: false, ahead: true }); assert.equal(bridge.unused, true); await own.start.call(bridge, { ask: false }); assert.equal(bridge.unused, false, 'whoever asks for Python uses it'); } finally { bridge.ready = ready; }
      } finally { delete bridge.letGo; bridge.engine = engine; bridge.unused = false; }
    } finally { bridge.start = real.start; bridge.openAhead = real.open; bridge.state = real.state; bridge.modelsOpen = real.models; catalog.cachedPackages = real.cached; consent.state = real.kept; sizes.roomAhead = real.room; await datasets.remove(meta.id); }
    return 'ok';
  });
})();
