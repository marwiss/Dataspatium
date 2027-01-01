// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * That an approved change of a model does what was asked and leaves the rest of the file as it was (P-3242, the benchmark DS-07), and that
 * Ångra gives the file back (DS-21): the twenty changes of tests/fixtures/change-facit, each approved in the app, its file read by
 * tests/fixtures/ifc-same, and undone, made again and undone. IfcOpenShell's own validation of each file against that of the house is set beside.
 * The changes need Python: ?python=1&files=change-facit. The first test needs none: faults put in by hand are found.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const same = D.require('tests/fixtures/ifc-same'); const facit = D.require('tests/fixtures/change-facit');
  const say = (/** @type {string} */ s) => console.log('DATASPATIUM-LOG: perf: ' + s.replace(/\s*\n\s*/g, ' / ')); const latin = (/** @type {Uint8Array} */ b) => new TextDecoder('latin1').decode(b);
  const wanted = () => new URLSearchParams(location.search).get('python') === '1'; const fzk = () => D.require('presets').sampleModels.find((/** @type {any} */ p) => p.id === 'ac20-fzk-haus');

  test('change facit: faults put in a file by hand are found, and a file only written another way is the same', async (assert) => {
    await D.ensure(['import']); const importer = D.require('ui/import/sample-models'); const datasets = D.require('data/datasets'); const meta = await importer.importModel(fzk()); let text = '';
    try { text = latin((await D.require('data/model').original(meta.id)).bytes); } finally { await datasets.remove(meta.id); }
    const before = same.read(text); assert.equal(before.objects.size, 146, 'the objects of the house');
    const swap = (/** @type {RegExp} */ from, /** @type {any} */ to) => { const t = text.replace(from, to); assert.ok(t !== text, 'the fault is in: ' + from); return same.compare(before, same.read(t)); };
    assert.deepEqual(swap(/#(\d+)/g, (/** @type {string} */ _m, /** @type {string} */ n) => '#' + (Number(n) + 7)), { made: [], gone: [], changed: [] }, 'other numbers on the rows');
    const one = (/** @type {any} */ r, /** @type {RegExp} */ what) => { assert.ok(!r.made.length && !r.gone.length && r.changed.length > 0 && r.changed.length <= 3 && r.changed.every((/** @type {any} */ c) => c.what.every((/** @type {string} */ w) => what.test(w))), JSON.stringify(r).slice(0, 400)); };
    one(swap(/IFCTHERMALTRANSMITTANCEMEASURE\(0\.4\)/, 'IFCTHERMALTRANSMITTANCEMEASURE(0.5)'), /^pset /); one(swap(/(IFCEXTRUDEDAREASOLID\([^)]*,)2\.5\)/, '$12.4)'), /^shape$/);
    one(swap(/#\d+\s*=\s*IFCRELSPACEBOUNDARY\([^;]*;/, ''), /^IFCRELSPACEBOUNDARY$/); one(swap(/#\d+\s*=\s*IFCRELFILLSELEMENT\([^;]*;/, ''), /^IFCRELFILLSELEMENT$/); one(swap(/(IFCWALLSTANDARDCASE\('[^']+',#\d+,)'[^']*'/, "$1'Fel'"), /^name$/);
    const gone = swap(/#\d+\s*=\s*IFCRAILING\([^;]*;/, ''); assert.deepEqual(gone.gone.map((/** @type {any} */ g) => g.cls), ['IFCRAILING'], 'a railing that is gone');
    assert.equal(facit.CHANGES.length, 20); assert.equal(new Set(facit.CHANGES.map((/** @type {any} */ c) => c.id)).size, 20); return 'the faults are found';
  });

  test('change facit: twenty changes do what was asked and leave the rest alone, and Ångra gives the file back', async (assert) => {
    if (!wanted()) return 'skipped: tried with ?python=1'; await D.ensure(['model', 'import', 'engines']);
    const { bridge } = D.require('data/python-bridge'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const importer = D.require('io/import');
    await bridge.start(); await bridge.ensurePackages(['ifcopenshell']);
    const out = async (/** @type {string} */ code) => { const r = await bridge.run(code); const said = r.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').trim(); if (!said) throw new Error('Python: ' + r.entries.map((/** @type {any} */ e) => e.text || '').join(' ').slice(-500)); return said; };
    // The rows of the check without their numbers: a new fault is one that the house did not have. The file is held for as long as its rows are told.
    const valid = async (/** @type {Uint8Array} */ bytes) => { await bridge.writeFile('/tmp/facit.ifc', bytes.slice()); return JSON.parse(await out('import ifcopenshell, ifcopenshell.validate as V, json, re\nl = V.json_logger()\nf = ifcopenshell.open("/tmp/facit.ifc")\nV.validate(f, l)\nprint(json.dumps(sorted(re.sub(r"#\\d+", "#", str(s.get("message")) + " " + str(s.get("instance"))) for s in l.statements)))')); };
    const log = D.log; const t0 = performance.now(); D.log = (/** @type {any[]} */ ...x) => { if (['tables-later', 'recipes', 'model'].includes(x[0])) say(`facit-logg ${Math.round((performance.now() - t0) / 100) / 10} s ${x.slice(0, 3).map(String).join(' | ').slice(0, 500)}`); return log.apply(D, x); };
    const made = /** @type {string[]} */ ([]); const faults = /** @type {string[]} */ ([]); const others = /** @type {string[]} */ ([]); const spoiled = /** @type {string[]} */ ([]); let wrong = 0; let held = 0;
    try {
      const houses = /** @type {Record<string, any>} */ ({}); const load = async (/** @type {string} */ which) => {
        if (houses[which]) return houses[which]; let meta;
        if (which === 'fzk') meta = await D.require('ui/import/sample-models').importModel(fzk());
        else { const house = await D.require('tests/fixtures/conformance').provhuset(); await bridge.writeFile('/tmp/case.json', new TextEncoder().encode(JSON.stringify(house))); await out('import json, ifc_model_ops, dataspatium\ncase = json.load(open("/tmp/case.json", encoding="utf-8"))\nm = ifc_model_ops.new_model(**case["base"])\nifc_model_ops.ChangeSet(m, case["changeset_id"]).apply(case["steps"])\nm.write("/tmp/provhuset.ifc")\nprint("ok")');
          meta = await importer.run(new File([new Uint8Array(await bridge.readFile('/tmp/provhuset.ifc'))], 'provhuset.ifc'), { format: 'model' }, null, 'Provhuset'); }
        made.push(meta.id); const { bytes } = await model.original(meta.id); return (houses[which] = { id: meta.id, before: same.read(latin(bytes)), faults: await valid(bytes) });
      };
      const file = async (/** @type {string} */ id) => (await model.original(id)).bytes;
      for (const x of facit.CHANGES) {
        const h = await load(x.house); const bad = /** @type {string[]} */ ([]); let known = 0;
        try {
          await recipes.apply(h.id, 'ifc_changeset', { changes: JSON.stringify(x.steps), changeset_id: 'facit-' + facit.CHANGES.indexOf(x) }); const bytes = await file(h.id); const after = same.read(latin(bytes));
          const r = facit.judge(x, h.before, after, same); bad.push(...r.wrong); known = r.known.length; for (const k of r.known) say(`facit ${x.id}: känt fel: ${k}`); for (const k of r.mended) others.push(`${x.id}: rättat, ta bort ur known: ${k}`);
          const left = h.faults.slice(); const fresh = (await valid(bytes)).filter((/** @type {string} */ f) => { const i = left.indexOf(f); if (i >= 0) left.splice(i, 1); return i < 0; }); if (fresh.length) bad.push(`${fresh.length} nya fel mot schemat: ${fresh[0].slice(0, 200)}`);
          say(`facit-logg ${Math.round((performance.now() - t0) / 100) / 10} s ${x.id}: the undo begins`);
          const plain = (/** @type {any} */ c) => !c.made.length && !c.gone.length && !c.changed.length; const back = same.compare(h.before, same.read(latin((await recipes.undo(h.id), await file(h.id))))); if (!plain(back)) spoiled.push(`${x.id}: ångra: ${JSON.stringify(back).slice(0, 300)}`);
          const again = same.compare(after, same.read(latin((await recipes.redo(h.id), await file(h.id))))); if (!plain(again)) spoiled.push(`${x.id}: gör om: ${JSON.stringify(again).slice(0, 300)}`);
          await recipes.undo(h.id); if (!plain(same.compare(h.before, same.read(latin(await file(h.id)))))) spoiled.push(`${x.id}: ångra igen`);
        } catch (err) { bad.push(String((err && err.message) || err).slice(0, 400)); }
        if (bad.length || known) wrong++; if (known && !bad.length) held++; for (const b of bad) faults.push(`${x.id}: ${b}`); say(`facit ${x.id} (${x.name}): ${bad.length ? 'FEL ' + bad.join(' | ') : known ? 'gjort, med känt fel' : 'rätt'}`);
      }
    } finally { D.log = log; for (const id of made) await datasets.remove(id).catch(() => {}); }
    say(`facit: ändringar med fel ${wrong} av ${facit.CHANGES.length}, varav kända ${held}`); say(`facit: ångra eller gör om med fel ${spoiled.length} av ${facit.CHANGES.length}`);
    assert.deepEqual([faults, others, spoiled], [[], [], []], 'every change as asked, nothing besides but what is known, and undone'); return `${wrong} of 20 with a known fault`;
  }, 1200000);
})();
