// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A measurement, not a test of the suite: both IFC engines (engines/ifc, F561 a) over a folder of real IFC files, to decide whether
 * IFClite can be the default (PLAN 14 e). Runs only when the page is served over http with ?corpus=<folder on the same server> (and
 * ?ifc=ifclite, which fetches IFClite); otherwise it is skipped. The folder holds `list.json` (`[{path, bytes, schema}]`, written by
 * a tool outside the repo) and the files, which never enter the repo. Per file and engine it logs the time, the elements, the
 * triangles, the WebAssembly memory and an error if any, and then the comparison of the Kontrollera card (ui/kinds/engine-compare-card)
 * with the classes of the elements that differ. ?corpusmax=<MB> leaves out larger files (default 400), ?corpusonly=<a,b> keeps the
 * files whose path holds one of the words. With ?python=1&corpusref=<MB> IfcOpenShell (data/python-bridge `runIfcMeshes`) meshes the
 * files up to that size as well, as the reference each engine is compared with.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search);
  const CORPUS = params.get('corpus') || '';
  const MAX = Number(params.get('corpusmax') || 400) * 1048576;
  const REF = Number(params.get('corpusref') || 0) * 1048576;
  const ONLY = (params.get('corpusonly') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const log = (what, data) => console.log('DATASPATIUM-LOG: corpus ' + what + ' ' + JSON.stringify(data));

  /** The class of each wanted entity id, read from the lines `#id=IFCNAME(` in one pass over the bytes. */
  function classesOf(bytes, wanted) {
    const out = new Map();
    if (!wanted.size) return out;
    const n = bytes.length;
    for (let i = 0; i < n; i++) {
      if (bytes[i] !== 35 || (i > 0 && bytes[i - 1] !== 10 && bytes[i - 1] !== 13 && bytes[i - 1] !== 59)) continue; // '#' starting a line
      let j = i + 1; let id = 0;
      while (j < n && bytes[j] >= 48 && bytes[j] <= 57) { id = id * 10 + bytes[j] - 48; j++; }
      if (!wanted.has(id)) continue;
      while (j < n && bytes[j] === 32) j++;
      if (bytes[j] !== 61) continue; // a reference at the start of a wrapped line, not the entity
      j++;
      while (j < n && bytes[j] === 32) j++;
      let k = j;
      while (k < n && k - j < 64 && bytes[k] !== 40) k++;
      out.set(id, String.fromCharCode.apply(null, Array.from(bytes.subarray(j, k))).trim());
      if (out.size === wanted.size) break;
    }
    return out;
  }
  /** How many of the ids belong to each class, most first. */
  function histogram(ids, classes) {
    const c = new Map();
    for (const id of ids) { const k = classes.get(id) || '?'; c.set(k, (c.get(k) || 0) + 1); }
    return Object.fromEntries(Array.from(c).sort((a, b) => b[1] - a[1]));
  }

  /** An element's lowest corner in the model's own coordinates (Z up, metres), as the card computes it. */
  function lowOf(r, id) {
    const row = r.stats.find((x) => x[0] === id); const m = r.coordination;
    const model = (p) => { const w = m && m.length === 16 ? [p[0] - m[12], p[1] - m[13], p[2] - m[14]] : p; return [w[0], -w[2], w[1]]; };
    const a = model(row[3]); const b = model(row[4]);
    return [0, 1, 2].map((k) => +Math.min(a[k], b[k]).toFixed(3));
  }
  /** Two meshes results compared, as the classes of the elements that differ. */
  function differences(compare, a, b, bytes) {
    const c = compare(a, b);
    const wanted = new Set([...c.onlyA, ...c.onlyB, ...c.moved.map((m) => m.id), ...c.measured.map((m) => m.id)]);
    const classes = classesOf(bytes, wanted);
    return { same: c.same, onlyA: histogram(c.onlyA, classes), onlyB: histogram(c.onlyB, classes), moved: histogram(c.moved.map((m) => m.id), classes),
      movedMaxMm: c.moved.length ? Math.round(c.moved[0].off * 1000) : 0, measured: histogram(c.measured.map((m) => m.id), classes),
      examples: { onlyA: c.onlyA.slice(0, 5), onlyB: c.onlyB.slice(0, 5), moved: c.moved.slice(0, 3).map((m) => ({ id: m.id, low: [a, b].map((r) => lowOf(r, m.id)) })), measured: c.measured.slice(0, 5).map((m) => ({ id: m.id, area: m.area.map((x) => +x.toFixed(3)), volume: m.volume.map((x) => +x.toFixed(4)) })) } };
  }

  test('ifc corpus: both engines over a folder of real IFC files (?corpus=)', async () => {
    if (!CORPUS || location.protocol === 'file:') return 'skipped (needs ?corpus= over http)';
    const ifc = D.require('engines/ifc');
    const { compare } = D.require('ui/kinds/engine-compare-card');
    const base = CORPUS.replace(/\/?$/, '/');
    const list = /** @type {Array<{path: string, bytes: number, schema: string}>} */ (await (await fetch(base + 'list.json')).json())
      .filter((f) => f.bytes <= MAX && (!ONLY.length || ONLY.some((w) => f.path.toLowerCase().includes(w))))
      .sort((a, b) => a.bytes - b.bytes);
    await ifc.prepare();
    if (REF) { const { bridge } = D.require('data/python-bridge'); await bridge.start(); }
    let done = 0; let failed = 0;
    for (const f of list) {
      const bytes = new Uint8Array(await (await fetch(base + f.path.split('/').map(encodeURIComponent).join('/'))).arrayBuffer());
      const runs = [];
      for (const name of ifc.ENGINES) {
        const t0 = performance.now();
        try {
          const out = await ifc.meshes(bytes, { engine: name });
          runs.push({ name, ms: Math.round(performance.now() - t0), out });
        } catch (err) {
          runs.push({ name, ms: Math.round(performance.now() - t0), error: String((err && err.message) || err).slice(0, 300) });
          failed++;
        }
        ifc.release();
      }
      const row = { file: f.path, mb: Math.round(f.bytes / 104857.6) / 10, schema: f.schema, engines: runs.map((r) => r.error ? { engine: r.name, ms: r.ms, error: r.error }
        : { engine: r.name, ms: r.ms, elements: r.out.stats.length, triangles: r.out.batches.reduce((s, b) => s + b.index.length / 3, 0), memoryMB: Math.round((r.out.memory || 0) / 1048576), workers: r.out.workers || 1 }) };
      if (runs.every((r) => r.out)) {
        const d = differences(compare, runs[0].out, runs[1].out, bytes);
        Object.assign(row, { same: d.same, onlyWebIfc: d.onlyA, onlyIfcLite: d.onlyB, moved: d.moved, movedMaxMm: d.movedMaxMm, measured: d.measured, examples: d.examples });
      }
      if (REF && f.bytes <= REF) {
        const t0 = performance.now();
        try {
          const { bridge } = D.require('data/python-bridge');
          const made = await bridge.runIfcMeshes(bytes);
          const ref = await ifc.packed(made.bin);
          ifc.release();
          row.ifcopenshell = { ms: Math.round(performance.now() - t0), elements: ref.stats.length, failed: (made.info && made.info.failed || []).length };
          for (const r of runs) if (r.out) row['ref_' + r.name] = differences(compare, ref, r.out, bytes);
        } catch (err) { row.ifcopenshell = { error: String((err && err.message) || err).slice(0, 300) }; }
      }
      log('file', row);
      done++;
    }
    log('done', { files: done, errors: failed });
    return 'ok (' + done + ' files, ' + failed + ' engine errors)';
  }, 6 * 3600 * 1000, { serial: true });
})();
