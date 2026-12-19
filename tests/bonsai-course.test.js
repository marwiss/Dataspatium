// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A local test against a purchased course's IFC files, which never enter the repo or leave the computer: runs only when the page is
 * served over http with ?bonsai=<address of list.json on the same server>; otherwise it is skipped. The list (`[{key, path, bytes,
 * schema, unit, scale, products, added, removed, walls: {count, extent}}]`) is written outside the repo with IfcOpenShell, whose
 * answers are the facts checked here; `path` is relative to the list. The files are snapshots of one house in feet and inches, in
 * the course's order, and last the finished model. Per file: the model import keeps the same objects as IfcOpenShell, the comparison
 * with the previous version finds the objects added and removed, the schema's rules run in IFClite's validation, both IFC engines
 * draw the file, and the walls' extent in metres matches IfcOpenShell's in both, which checks the units. ?bonsaionly=<a,b> keeps
 * the files whose key holds one of the words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search);
  const LIST = params.get('bonsai') || '';
  const ONLY = (params.get('bonsaionly') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const TOLERANCE = 0.02;
  const log = (what, data) => console.log('DATASPATIUM-LOG: bonsai ' + what + ' ' + JSON.stringify(data));

  /** The walls' common extent in the model's own coordinates (metres), from an engine's rows (Y up, as the corpus test reads them). */
  function wallExtent(out, wallIds) {
    const m = out.coordination;
    const model = (p) => { const w = m && m.length === 16 ? [p[0] - m[12], p[1] - m[13], p[2] - m[14]] : p; return [w[0], -w[2], w[1]]; };
    const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity]; let n = 0;
    for (const row of out.stats) {
      if (!wallIds.has(row[0])) continue;
      n++;
      for (const p of [model(row[3]), model(row[4])]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    }
    return n ? { count: n, extent: [0, 1, 2].map((k) => +(hi[k] - lo[k]).toFixed(4)) } : { count: 0, extent: null };
  }

  test('bonsai course: the course\'s IFC files read, compared, validated and drawn in both engines (?bonsai=)', async (assert) => {
    if (!LIST || location.protocol === 'file:') return 'skipped (needs ?bonsai= over http)';
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const modelDiff = D.require('data/model-diff');
    const step = D.require('data/ifc-step');
    const ifc = D.require('engines/ifc');
    const listUrl = new URL(LIST, location.href);
    const all = /** @type {Array<any>} */ (await (await fetch(listUrl)).json());
    const list = all.filter((f) => !ONLY.length || ONLY.some((w) => f.key.toLowerCase().includes(w)));
    let prev = null; let prevFacts = null; let files = 0;
    try {
      for (const f of list) {
        const bytes = new Uint8Array(await (await fetch(new URL(f.path, listUrl))).arrayBuffer());
        assert.equal(bytes.length, f.bytes, f.key + ': the whole file');
        const ds = await importer.run(new File([bytes], 'House.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Bonsai ' + f.key);
        const row = { key: f.key, schema: f.schema, unit: f.unit };
        // The import keeps the objects IfcOpenShell finds; against the previous snapshot the same ones are added and removed.
        const sequel = !!prev && all.indexOf(f) === all.indexOf(prevFacts) + 1;
        const d = await modelDiff.diff(ds.id, { datasetId: (prev || ds).id });
        row.products = d.counts.here;
        assert.equal(d.counts.here, f.products, f.key + ': the objects the import keeps');
        if (sequel) {
          row.added = d.counts.onlyHere; row.removed = d.counts.onlyThere; row.changed = d.counts.changed;
          assert.equal(d.counts.onlyHere, f.added, f.key + ': added since ' + prevFacts.key);
          assert.equal(d.counts.onlyThere, f.removed, f.key + ': removed since ' + prevFacts.key);
        }
        // The schema's rules, without Python.
        const rep = await step.validate(bytes);
        const rules = {};
        for (const x of rep.findings) { const k = x.category + ':' + (x.rule || x.entity || '?'); rules[k] = (rules[k] || 0) + 1; }
        row.validation = { schema: rep.schema, instances: rep.instances, findings: rep.total, rules };
        assert.ok(rep.instances > 0 && /^IFC4/.test(rep.schema), f.key + ': validated as ' + rep.schema);
        // Both engines draw it, and the walls are as long in metres as IfcOpenShell says.
        const wallIds = new Set();
        const r = await (await datasets.ensureOpen(ds.id)).engine.exec("select id from data where typ in ('IfcWall', 'IfcWallStandardCase')");
        if (r[0]) for (const v of r[0].values) wallIds.add(Number(v[0]));
        row.engines = [];
        for (const name of ifc.ENGINES) {
          const t0 = performance.now();
          let out = null;
          try { out = await ifc.meshes(bytes, { engine: name }); } catch (err) { assert.ok(false, f.key + ': ' + name + ' failed: ' + ((err && err.message) || err)); }
          ifc.release();
          if (!out) continue;
          const w = wallExtent(out, wallIds);
          row.engines.push({ engine: name, ms: Math.round(performance.now() - t0), elements: out.stats.length, walls: w });
          if (f.walls.count) {
            assert.equal(w.count, f.walls.count, f.key + ': ' + name + ' draws every wall');
            const off = w.extent ? Math.max(...w.extent.map((x, k) => Math.abs(x - f.walls.extent[k]))) : Infinity;
            assert.ok(off <= TOLERANCE, f.key + ': ' + name + ' walls ' + JSON.stringify(w.extent) + ' m, IfcOpenShell ' + JSON.stringify(f.walls.extent));
          }
        }
        log('file', row);
        if (prev) await datasets.remove(prev.id, { quiet: true });
        prev = ds; prevFacts = f; files++;
      }
    } finally { if (prev) await datasets.remove(prev.id, { quiet: true }); }
    log('done', { files });
    return 'ok (' + files + ' files)';
  }, 3 * 3600 * 1000, { serial: true });

  // ?bonsaischedules=<address of a JSON list on the same server>: schedules (K6, analysis/schedule) run on the list's last file, the
  // finished model. Each item is {key, definition, expect: {elements, key, rows: {<key column's value>: {<column>: value}}}}, the
  // facts written outside the repo with IfcOpenShell; numbers agree within `tolerance` (default 0.06) as the columns' Decimals round.
  const SCHEDULES = params.get('bonsaischedules') || '';
  test('bonsai course: the course\'s schedules made again as the app\'s definitions (?bonsai=&bonsaischedules=)', async (assert) => {
    if (!LIST || !SCHEDULES || location.protocol === 'file:') return 'skipped (needs ?bonsai= and ?bonsaischedules= over http)';
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const schedule = await D.ensure(['model'], () => D.require('analysis/schedule'));
    const listUrl = new URL(LIST, location.href);
    const all = /** @type {Array<any>} */ (await (await fetch(listUrl)).json());
    const f = all[all.length - 1];
    const items = /** @type {Array<any>} */ (await (await fetch(new URL(SCHEDULES, location.href))).json());
    const bytes = new Uint8Array(await (await fetch(new URL(f.path, listUrl))).arrayBuffer());
    const ds = await importer.run(new File([bytes], 'House.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Bonsai ' + f.key);
    let n = 0;
    try {
      for (const item of items) {
        let out = null;
        try { out = await schedule.run(ds.id, item.definition); } catch (err) { assert.ok(false, item.key + ': ' + ((err && err.message) || err)); continue; }
        // In ASCII, as the browsers' consoles may not keep other characters on the way to the runner.
        console.log('DATASPATIUM-LOG: bonsai schedule ' + JSON.stringify({ key: item.key, elements: out.elements, columns: out.columns.map((c) => c.name), rows: out.rows }).replace(/[\u0080-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')));
        const ex = item.expect;
        if (!ex) continue;
        if (ex.elements !== undefined) assert.equal(out.elements, ex.elements, item.key + ': the elements taken');
        const k = out.columns.findIndex((c) => c.name === ex.key);
        const tol = ex.tolerance === undefined ? 0.06 : ex.tolerance;
        for (const [key, want] of Object.entries(ex.rows || {})) {
          const row = out.rows.find((r) => String(r[k]) === key);
          if (!row) { assert.ok(false, item.key + ': no row ' + key); continue; }
          for (const [c, v] of Object.entries(want)) {
            const got = row[out.columns.findIndex((x) => x.name === c)];
            const same = typeof v === 'number' ? typeof got === 'number' && Math.abs(got - v) <= tol : (v === null ? got === null || got === undefined || got === '' : String(got) === String(v));
            assert.ok(same, item.key + ' ' + key + ' ' + c + ': ' + JSON.stringify(got) + ', IfcOpenShell ' + JSON.stringify(v));
          }
        }
        n++;
      }
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok (' + n + ' schedules)';
  }, 1800 * 1000, { serial: true });
})();
