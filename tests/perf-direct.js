// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How long a person waits for one change of a model (P-3167), and which part takes it: the preview, the candidate drawn, the approval, the
 * saving and the model drawn again, for the first change, the one after it and the first one after an approval. With
 * tests/perf.html?part=large&direct=<n>: n storeys of the block of tests/perf-work.js (1: 2.5 MB, 10: 26 MB), or, from 100, a facility of n MB.
 * Every part is told by the function that did it; the Python parts are the wheel's own `times`. On GitHub: [perf-large=direct-10].
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const { step, log, lost } = D.require('tests/perf-step');
  const SIZE = Number(new URLSearchParams(location.search).get('direct')) || 0; const ROUNDS = SIZE >= 100 ? 1 : 3;
  const datasets = D.require('data/datasets');
  /** What each followed function took since the last telling. @type {Map<string, number>} */ const took = new Map();
  /** Follow a function of an object under a name. @param {any} owner @param {string} key @param {string} name @returns {() => void} the end of it */
  function follow(owner, key, name) {
    const real = owner[key]; const own = Object.prototype.hasOwnProperty.call(owner, key);
    owner[key] = async function (/** @type {any[]} */ ...args) { const from = performance.now(); try { return await real.apply(this, args); } finally { took.set(name, (took.get(name) || 0) + performance.now() - from); } };
    return () => { if (own) owner[key] = real; else delete owner[key]; };
  }
  const parts = () => { const said = Array.from(took).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '); took.clear(); return said; };

  /** The rows of some elements, of what they name, of their openings and what fills them, and of the project, as a file of its own. @param {string} text @param {number[]} ids @returns {Uint8Array} */
  function partOf(text, ids) {
    const rows = new Map(); const cut = text.indexOf('\nDATA;'); const line = /^#(\d+)\s*=\s*([^\n]*)$/gm; line.lastIndex = cut; for (let m = line.exec(text); m; m = line.exec(text)) rows.set(Number(m[1]), m[2]);
    const want = new Set(ids); for (const [id, row] of rows) { if (/^IFCPROJECT\(/.test(row)) want.add(id); const m = /^IFCREL(?:VOIDS|FILLS)ELEMENT\(.*#(\d+),#(\d+)\)/.exec(row); if (m && ids.includes(Number(m[1]))) { want.add(id); want.add(Number(m[2])); } }
    for (const id of want) for (const m of (rows.get(id) || '').matchAll(/#(\d+)/g)) want.add(Number(m[1]));
    return new TextEncoder().encode(text.slice(0, cut) + '\nDATA;\n' + Array.from(want).sort((a, b) => a - b).filter((id) => rows.has(id)).map((id) => `#${id}=${rows.get(id)}`).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
  }

  if (SIZE) test(`perf direct: one change in a model of ${SIZE}`, async (assert) => {
    await D.ensure(['model', 'draw', 'import', 'engines']); const importer = D.require('io/import'); const { bridge } = D.require('data/python-bridge'); const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes');
    const draw = D.require('viz/model-draw'); const model = D.require('data/model'); const idb = D.require('platform/storage/idb'); const undo = D.require('data/undo-keep'); const later = D.require('data/tables-later'); const { SqliteEngine } = D.require('engines/sqlite'); const failed = /** @type {string[]} */ ([]);
    const ends = [follow(bridge, 'runIfcChangeset', 'Python och överföring'), follow(bridge, 'give', 'varav filen till Python'), follow(bridge, 'takeIfc', 'varav filen från Python'), follow(model, 'original', 'filen ur datamängden'), follow(D.require('platform/digest'), 'sha256Hex', 'kontrollsumma'),
      follow(D.require('data/ifc-step'), 'tables', 'IFC till tabeller'), follow(SqliteEngine.prototype, 'export', 'hela databasen ut'), follow(idb, 'saveBlob', 'skriva till lagringen'), follow(undo, 'keep', 'Ångra bredvid'), follow(D.require('data/model-part'), 'mend', 'bara raderna'), follow(SqliteEngine.prototype, 'mendFile', 'varav filen i datamängden'), follow(idb, 'addSteps', 'raderna till lagringen')];
    /** @param {string} name @param {() => Promise<any>} work */
    /** What the steps took since it was set to 0: the pauses that `step` makes around each, half a second, are no part of what a person waits for. */ let spent = 0;
    const timed = async (name, work) => { took.clear(); const out = await step(name, async () => { const from = performance.now(); try { return await work(); } finally { spent += performance.now() - from; } }, 900); log(`${name}: därav ${parts()}`); if (out === null) failed.push(name); return out; };
    // Not by bridge.run, which lets go of the model that a preview left open.
    const ask = (/** @type {string} */ code) => bridge.ifcJob(() => bridge.engine.evalJson(code), { models: true });
    const heap = async () => { if (bridge.modelsOpen) return Math.round(await ask('__import__("json").dumps(__import__("pyodide_js")._module.HEAPU8.length)') / 1e6); const r = await bridge.run('import pyodide_js\nfor name, n in (("HEAP8", 1), ("HEAPU8", 1)):\n    try:\n        print(round(getattr(pyodide_js._module, name).length * n / 1e6))\n        break\n    except Exception:\n        pass'); return r.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').trim(); };
    /** @type {any} */ let standing = null; const hosts = /** @type {HTMLElement[]} */ ([]); const mb = (/** @type {number} */ x) => (x / 1e6).toFixed(1);
    const js = () => { const m = /** @type {any} */ (performance).memory; return m ? Math.round(m.usedJSHeapSize / 1e6) + ' MB' : 'okänt'; };
    // What the graphics card is given, and what it holds, by the buffers of each context that stands.
    let given = 0; let most = 0; /** @type {Map<any, Map<any, number>>} */ const held = new Map(); const onCard = () => { let n = 0; for (const m of held.values()) for (const x of m.values()) n += x; return n; };
    const gl2 = typeof WebGL2RenderingContext === 'undefined' ? null : /** @type {any} */ (WebGL2RenderingContext.prototype); const real = gl2 && { bufferData: gl2.bufferData, bufferSubData: gl2.bufferSubData, deleteBuffer: gl2.deleteBuffer }; const size = (/** @type {any} */ x) => (typeof x === 'number' || !x ? 0 : x.byteLength);
    if (gl2) {
      gl2.bufferData = function (/** @type {any[]} */ ...a) {
        given += size(a[1]); const b = this.getParameter(a[0] === this.ELEMENT_ARRAY_BUFFER ? this.ELEMENT_ARRAY_BUFFER_BINDING : this.ARRAY_BUFFER_BINDING); let m = held.get(this); if (!m) held.set(this, m = new Map()); m.set(b, typeof a[1] === 'number' ? a[1] : size(a[1])); most = Math.max(most, onCard());
        return real.bufferData.apply(this, a);
      };
      gl2.bufferSubData = function (/** @type {any[]} */ ...a) { given += a.length > 4 ? a[4] * a[2].BYTES_PER_ELEMENT : size(a[2]); return real.bufferSubData.apply(this, a); };
      gl2.deleteBuffer = function (/** @type {any} */ b) { const m = held.get(this); if (m) m.delete(b); return real.deleteBuffer.call(this, b); };
    }
    const drop = () => { const gl = standing.renderer.getContext(); standing.destroy(); held.delete(gl); standing = null; };
    let id = ''; const rest = later.restFor(1e9); // The comparison of the tables with the file is timed by itself.
    const compared = async (/** @type {string} */ name) => { const got = await timed(name, () => later.now(id)); log(`${name}: ${JSON.stringify(got)}`); if (!got || !got.same) failed.push(name + ': not the same'); };
    try {
      const of = SIZE >= 100 ? `anläggning ${SIZE} MB` : `kvarteret ${SIZE}`; /** @type {any[]} */ let blob;
      if (SIZE >= 100) { const f = D.require('tests/fixtures/facility'); blob = f.many(await f.road(), SIZE).parts; } else blob = [D.require('tests/perf-block').blockText(SIZE)];
      const file = new File(blob, 'hus.ifc'); blob = []; const meta = await timed(`${of}: läs in ${(file.size / 1e6).toFixed(1)} MB`, () => importer.run(file, { format: 'model' }, null, 'Hus')); id = meta.id;
      const kind = SIZE >= 100 ? 'IfcKerb' : 'IfcWall'; const all = (await model.rowsOf(id, `select id from data where typ = '${kind}' order by id`)).map((/** @type {any} */ x) => Number(x.id)); let at = all.length >> 1;
      // The first change when Python does not run, and when it was started as the tool was taken up; how long that takes is what the drawing can hide. The browser's own
      // memory for one who changes their mind is what stands when it is open and nothing was changed.
      {
        const sizes = D.require('data/model-size'); const room = sizes.roomAhead; const held = async () => { const { performance: p } = /** @type {any} */ (globalThis); try { return p.measureUserAgentSpecificMemory ? Math.round((await p.measureUserAgentSpecificMemory()).bytes / 1e6) + ' MB' : 'mäts inte'; } catch (_err) { return 'mäts inte'; } };
        const stop = async () => { const was = bridge.engine; bridge.forget(); bridge.engine = null; bridge.error = null; bridge.modelsOpen = false; bridge.setState('idle'); if (was) await was.close(); };
        const change = (/** @type {number} */ n) => ops.previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: all[n], description: 'Först' }] }], { changesetId: 'forst-' + n, near: 'later' });
        await bridge.start(); await bridge.ensurePackages(['ifcopenshell']); // what is fetched the first time is no part of it
        for (let k = 0; k < (SIZE < 100 ? 2 : 1); k++) {
          await stop(); log(`${of}: sidans minne utan Python ${await held()}`); await timed(`${of}: första ändringen, Python inte igång`, () => change(2 * k)); log(`${of}: efter den ändringen: Pythons minne ${await heap()} MB`);
          ops.forgetPreview(); await stop(); if (!room(file.size)) { log(`${of}: appen själv startar inte i förväg här, för minnets skull; mätt ändå`); sizes.roomAhead = () => true; }
          const from = performance.now(); let opened = false; try { opened = await ops.startAhead(id); } finally { sizes.roomAhead = room; } log(`${of}: Python i förväg: ${opened ? 'modellen öppen' : 'INTE startad'} efter ${Math.round(performance.now() - from)} ms`);
          log(`${of}: den som ångrar sig: Pythons minne ${await heap()} MB, sidans minne ${await held()}`); await timed(`${of}: första ändringen, Python i förväg`, () => change(2 * k + 1)); log(`${of}: efter ändringen, Python i förväg: Pythons minne ${await heap()} MB, sidans minne ${await held()}`); ops.forgetPreview();
        }
        ops.forgetPreview(); await stop();
      }
      await timed(`${of}: Python startar`, async () => { await bridge.start(); await bridge.ensurePackages(['ifcopenshell']); }); log(`${of}: Pythons minne ${await heap()} MB`);
      const text = () => [{ tool: 'set_attributes', items: [{ id: all[at++], description: 'Prov' }] }]; const form = () => [SIZE >= 100 ? { tool: 'transform_elements', ids: [all[at++]], dx: 0, dy: 0, dz: 0.5 } : { tool: 'edit_element', id: all[at++], height: 2.5 }];
      const wall = (/** @type {number} */ k) => [{ tool: 'create_wall', storey: 'Plan 1', start: [70, k], end: [75, k], thickness: 0.2, height: 2.7, name: 'Ny ' + k }];
      let n = 0; const shape = SIZE >= 100 ? 'en flytt' : 'en höjd';
      // As the view does it (P-3178): what the change reached is meshed, and the picture drawn, to the first pixel read back from it. The picture is timed both made anew, as it was
      // before, and going on from the one that stood there (viz/model-handed), that one first: what the browser keeps of the programs helps the other.
      const picture = async (/** @type {string} */ name, /** @type {any} */ meshes, /** @type {any} */ from) => {
        const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:700px'; document.body.append(host); hosts.push(host);
        given = 0; let ms = 0; let hd = /** @type {any} */ (null);
        try {
          const t0 = spent; await timed(name, async () => {
            hd = await draw.render(host, { datasetId: id, meshes }, { pixelRatio: 1, from }); const canvas = /** @type {any} */ (host.querySelector('canvas'));
            const gl = canvas.getContext('webgl2'); await new Promise((done) => requestAnimationFrame(done)); gl.readPixels(500, 350, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return true;
          }); ms = spent - t0; // the picture's own time: what is measured around it is not the person's
        } catch (err) { failed.push(name + ': ' + err); }
        if (hd) log(`${name}: ${mb(given)} MB till grafikkortet, där ligger ${mb(onCard())} MB, som mest ${mb(most)}, övertagna delar ${host.querySelector('canvas')?.getAttribute('data-model-handed') || 0} av ${meshes.batches.length}, bitar ${host.querySelector('canvas')?.getAttribute('data-model-uploaded') || 0}, geometrier ${hd.renderer.info.memory.geometries}, JavaScript ${js()}`);
        if (hd) hd.took = ms; most = 0; return hd;
      };
      const shown = async (/** @type {string} */ name, /** @type {Uint8Array} */ bytes) => {
        const meshes = await timed(`${of}: ${name}: räkna det ändrade`, () => draw.meshesOf(id, { bytes, quick: true })); if (!meshes) return; log(`${of}: ${name}: ${meshes.joints ? 'lagt på det gamla' : 'HELA MODELLEN'}`);
        if (!document.createElement('canvas').getContext('webgl2')) { log(`${of}: ${name}: bilden mäts inte, webbläsaren har ingen WebGL`); return; }
        if (!standing) standing = await picture(`${of}: bilden som står`, await draw.meshesOf(id, { quick: true }), null);
        const took = /** @type {Record<string, number>} */ ({}); for (const [how, over] of /** @type {Array<[string, boolean]>} */ ([['bilden med bara det ändrade nytt', true], ['bilden från början', false]])) { if (!standing) return; let from = null; if (over) from = standing.handOver(); else drop(); standing = await picture(`${of}: ${name}: ${how}`, meshes, from); took[String(over)] = standing ? standing.took : 0; } return took;
      };
      const one = async (/** @type {string} */ name, /** @type {any[]} */ changes, approve = false) => {
        // Until it is seen, with the check for clashes before the picture as it was and after it as it is (B-437), in turns first.
        const seen = async (/** @type {string} */ how, /** @type {string} */ cs, /** @type {any} */ near) => {
          spent = 0; const got = await timed(`${of}: ${name}: ${how}förhandsvisa`, () => ops.previewChangeset(id, changes, { changesetId: cs, near })); if (!got) return null;
          const drew = await shown(how + name, got.bytes); const all_ = spent; if (drew) log(`${of}: ${name}: ${how}från ändring till bild ${Math.round(all_ - drew.false)} ms, med bilden från början ${Math.round(all_ - drew.true)} ms`); else log(`${of}: ${name}: ${how}från ändring till räknad bild ${Math.round(all_)} ms`); log(`${of}: ${name}: ${how}Python före bilden ${JSON.stringify(got.report.times)}`); if (got.later) { const late = await timed(`${of}: ${name}: ${how}kontrollen efter bilden`, () => got.later()); if (!late || late.failed || late.gone) failed.push(name + ': not tried'); else got.report = late.report; } return got;
        };
        const cs = `prov-${n++}`; const both = !approve && SIZE < 100; const before = () => seen('som förut: ', cs + '-f', true); if (both && n % 2) await before(); const got = await seen('', cs, 'later'); if (!got) return;
        log(`${of}: ${name}: Python ${JSON.stringify(got.report.times)}, fel ${got.report.errors}, öppna ${JSON.stringify(got.report.kept)}, Pythons minne ${await heap()} MB`); await timed(`${of}: ${name}: hela modellen räknad om, som före P-3178`, () => draw.meshesOf(id, { bytes: got.bytes })); if (both && !(n % 2)) await before();
        if (await bridge.opened) log(`${of}: ${name}: läst igen i bakgrunden`); if (!approve) return;
        const res = await timed(`${of}: ${name}: godkänn`, () => recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(changes), changeset_id: cs })); log(`${of}: ${name}: godkänn: Python ${JSON.stringify(res && res.report && res.report.times)}`);
        await timed(`${of}: ${name}: spara`, () => datasets.saveNow(id)); await timed(`${of}: ${name}: räkna modellen igen, som appen gör`, () => draw.meshesOf(id, { quick: true }));
      };
      await timed(`${of}: räkna modellen`, () => draw.meshesOf(id));
      await one('första ändringen, en text', text()); for (let k = 0; k < ROUNDS; k++) { await one('nästa ändring, en text', text()); await one('nästa ändring, ' + shape, form()); if (SIZE < 100) { await one('nästa ändring, en ny vägg', wall(k)); await one('nästa ändring, en flytt', [{ tool: 'transform_elements', ids: [all[at++]], dx: 0, dy: 0.1, dz: 0 }]); await one('nästa ändring, en borttagning', [{ tool: 'delete_elements', ids: [all[at++]], confirm: true }]); } }
      for (let k = 0; k < Math.min(2, ROUNDS); k++) { await one('godkänd ändring, ' + shape, form(), true); await one('första ändringen efter ett godkännande', text()); await compared(`${of}: jämför tabellerna med filen`); }
      if (ROUNDS) { const mark = recipes.undoMark(id); log(`${of}: Ångra håller ${mark && mark.patch ? 'rader' : 'hela filen'}`); await timed(`${of}: ångra`, () => recipes.undo(id)); await timed(`${of}: ångra: spara`, () => datasets.flushSaves()); await timed(`${of}: gör om`, () => recipes.redo(id)); await compared(`${of}: jämför tabellerna efter gör om`); await timed(`${of}: raderna in i filen`, () => datasets.saveWhole(id)); }
      // Two things that go on by themselves, met on purpose: the comparison of the tables with the file, and the rows put into the file. Without the pauses of `step`, which would let them pass.
      const clock = async (/** @type {string} */ name, /** @type {() => Promise<any>} */ work) => { const from = performance.now(); const out = await work(); log(`${of}: ${name} ${Math.round(performance.now() - from)} ms`); return out; }; const pause = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
      for (let k = 0; k < ROUNDS; k++) for (const met of [false, true]) {
        const during = (/** @type {string} */ a, /** @type {string} */ b) => a + (met ? ' ' + b : ' i lugn och ro'); const changes = form(); const cs = `mote-${k}-${met}`; await ops.previewChangeset(id, changes, { changesetId: cs, near: true }); if (bridge.opened) await bridge.opened; await pause(1500);
        if (met) { later.restFor(0); later.begin(id, null); later.restFor(1e9); await pause(150); }
        await clock(during('godkänn', 'medan tabellerna jämförs'), () => recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(changes), changeset_id: cs })); await datasets.saveNow(id); await pause(3000); await later.now(id);
        const settling = met ? clock('raderna läggs in i filen', () => datasets.settle(id)) : null; if (met) await pause(30);
        await clock(during('förhandsvisa', 'medan raderna läggs in i filen'), () => ops.previewChangeset(id, text(), { changesetId: cs + '-f', near: 'later' })); await settling; ops.forgetPreview(); await pause(1500);
      }
      if (ROUNDS) { // What it is that is waited for: the browser's storage, or the dataset's own worker.
        const change = form(); await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(change), changeset_id: 'mote-sond' }); await datasets.saveNow(id); const { engine } = await datasets.ensureOpen(id); let going = true; const worst = /** @type {Record<string, number>} */ ({});
        const probe = async (/** @type {string} */ name, /** @type {() => Promise<any>} */ ask) => { while (going) { const from = performance.now(); await ask(); worst[name] = Math.max(worst[name] || 0, Math.round(performance.now() - from)); await pause(5); } };
        const probes = [probe('lagringens förteckning', () => idb.getDataset(id)), probe('arbetaren', () => engine.exec('select 1'))]; await pause(100); log(`${of}: längsta väntan i lugn och ro: ${JSON.stringify(worst)}`); for (const key of Object.keys(worst)) worst[key] = 0;
        await datasets.settle(id); going = false; await Promise.all(probes); log(`${of}: längsta väntan medan raderna läggs in i filen: ${JSON.stringify(worst)}`);
      }
      // The changed part alone: the wall with its openings and what it is written with, read, drawn and made tables of by itself.
      if (SIZE < 100) {
        const part = partOf(new TextDecoder('latin1').decode((await model.original(id)).bytes), [all[at], all[at + 1]]); log(`${of}: bara delen: ${part.length} byte`);
      for (let k = 0; k < 3; k++) { await timed(`${of}: bara delen: geometrin`, () => D.require('engines/ifc').meshes(part.slice())); await timed(`${of}: bara delen: tabellerna`, () => D.require('data/ifc-step').tables(part.slice(), { onRows: async () => {} })); }
      }
    } finally { if (standing) drop(); for (const el of hosts) el.remove(); if (gl2) Object.assign(gl2, real); later.restFor(rest); for (const end of ends) end(); ops.forgetPreview(); if (id) await datasets.remove(id).catch(() => {}); draw.clearCache(); }
    assert.deepEqual([lost, failed], [[], []], 'every step ended with an answer'); return 'measured';
  }, 5400000, { serial: true });
})();
