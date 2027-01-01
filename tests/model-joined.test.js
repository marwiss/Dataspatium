// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a change drawn by what it reached (P-3178, viz/model-joined and viz/model-draw's `quick`): the meshes before with the few new ones laid
 * on them are those of the whole changed file, far from the origin too; only who asks for it gets them; and the approved version is told by its bytes.
 * That the wheel names all that a change reaches is tried on every change of the core's own tests (tools/core-changes).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const sum = (/** @type {Uint8Array} */ b) => D.require('platform/digest').sha256Hex(b);
  const bytesOf = (/** @type {string} */ s) => new TextEncoder().encode(s);
  /** The rows of some elements with all they name, and the project, as a file. @param {string} text @param {number[]} ids */
  function partOf(text, ids) {
    const rows = new Map(Array.from(text.matchAll(/^#(\d+)=(.*);$/gm), (m) => [Number(m[1]), m[2]])); const want = new Set(ids); for (const [id, row] of rows) if (row.startsWith('IFCPROJECT(')) want.add(id);
    for (const id of want) for (const m of (rows.get(id) || '').matchAll(/#(\d+)/g)) want.add(Number(m[1]));
    return text.slice(0, text.indexOf('DATA;') + 5) + '\n' + Array.from(want).filter((id) => rows.has(id)).sort((a, b) => a - b).map((id) => `#${id}=${rows.get(id)};`).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
  }
  /** What is drawn of each element: its triangles, and its measures and box in the model's own coordinates. @param {any} m */
  function drawn(m) {
    const at = m.coordination.slice(12, 15); const out = /** @type {Record<string, any>} */ ({});
    for (const [id, list] of m.byElement) {
      const s = m.stats.get(id); let n = 0;
      for (let i = 0; i < list.length; i += 3) { const b = m.batches[list[i]]; n += list[i + 2] / 3; for (let k = list[i + 1]; k < list[i + 1] + list[i + 2]; k++) { const v = b.index[k] * 3; if ((b.ids[v] << 16 | b.ids[v + 1] << 8 | b.ids[v + 2]) !== id) throw new Error(`a corner of another element than #${id}`); } }
      out[id] = [n, s.area.toFixed(2), s.volume.toFixed(2), ...s.min.concat(s.max).map((/** @type {number} */ v, /** @type {number} */ k) => (v - at[k % 3]).toFixed(1).replace('-0.0', '0.0'))];
    }
    return out;
  }
  /** The model with a wall made higher, one moved, one taken away and one new. @param {string} text */
  function changed(text) {
    const rows = Array.from(text.matchAll(/^#(\d+)=(.*);$/gm)); const walls = rows.filter((m) => m[2].startsWith('IFCWALL(')).map((m) => Number(m[1])); const row = (/** @type {number} */ id) => /** @type {any} */ (rows.find((m) => Number(m[1]) === id))[2];
    const refs = (/** @type {number} */ id) => Array.from(row(id).matchAll(/#(\d+)/g), (/** @type {any} */ m) => Number(m[1])); const [high, moved, gone, like] = [walls[1], walls[7], walls[4], walls[2]];
    const solid = refs(refs(refs(high)[1])[0])[1]; const point = refs(refs(refs(moved)[0])[0])[0]; const made = rows.length + 1;
    const after = text.replace(`#${solid}=${row(solid)};`, () => `#${solid}=${row(solid).replace(/2\.8\)$/, '3.6)')};`).replace(`#${point}=${row(point)};`, () => `#${point}=${row(point).replace('((', '((0.5+').replace(/0\.5\+(\d+)\./, (/** @type {any} */ _m, /** @type {string} */ v) => v + '.5')};`)
      .replace(`#${gone}=${row(gone)};\n`, '').replaceAll(new RegExp(`#${gone}(?=[,)])`, 'g'), `#${like}`).replace('ENDSEC;\nEND-ISO', () => `#${made}=${row(like).replace(/'[^']*'/, "'PNEW00000000000000000A'")};\nENDSEC;\nEND-ISO`);
    return { after, ids: [high, moved, gone, made], left: [high, moved, made] };
  }

  for (const [where, dy] of /** @type {Array<[string, number]>} */ ([['at the origin', 0], ['far away', 6580000]])) test(`a change drawn by its parts: as the whole file, ${where}`, async (assert) => {
    await D.ensure(['draw', 'import']); const draw = D.require('viz/model-draw'); const joined = D.require('viz/model-joined'); const datasets = D.require('data/datasets'); const ifc = D.require('engines/ifc');
    const text = D.require('tests/fixtures/wall-grid').ifcText({ walls: 12, storeys: 2, dy }); const meta = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); const real = ifc.meshes;
    try {
      const base = await draw.meshesOf(meta.id); const { after, ids, left } = changed(text); const bytes = bytesOf(after); const asked = /** @type {any[]} */ ([]);
      const tell = async (/** @type {Uint8Array} */ to, /** @type {Uint8Array} */ from, /** @type {any} */ shape) => joined.tell(to, { id: meta.id, updatedAt: (await datasets.get(meta.id)).updatedAt, state: await datasets.version(meta.id), was: await sum(from), sum: sum(to) }, shape);
      ifc.meshes = (/** @type {any} */ b, /** @type {any} */ o) => { asked.push([b.length, o.only || null]); return real(b, o); };
      const file = partOf(after, left); await tell(bytes, bytesOf(text), { ids, file });
      const quick = await draw.meshesOf(meta.id, { bytes, quick: true });
      const whole = await draw.meshesOf(meta.id, { bytes });
      if (!(await ifc.engineKey()).startsWith('ifclite')) { assert.deepEqual(asked.map((x) => x[1]), [null, null], 'another engine meshes the whole file'); return 'the whole file'; }
      assert.deepEqual(asked, [[file.length, ids], [bytes.length, null]], 'the few elements alone are meshed, and the whole file for who does not ask for them');
      assert.deepEqual(drawn(quick), drawn(whole)); assert.equal(quick.triangles, whole.triangles); assert.equal(quick.elements, whole.elements); assert.equal(quick.stats.size, 12);
      assert.deepEqual([quick.box, quick.focus].map((b) => b.max.concat(b.min).map((/** @type {number} */ v, /** @type {number} */ k) => Math.round(v - quick.coordination[12 + k % 3]))), [whole.box, whole.focus].map((b) => b.max.concat(b.min).map((/** @type {number} */ v, /** @type {number} */ k) => Math.round(v - whole.coordination[12 + k % 3]))), 'the model\'s box');
      const none = drawn(base); assert.equal(Object.keys(none).length, 12); assert.ok(none[ids[2]] && !drawn(quick)[ids[2]], 'the meshes before are as they were');
      assert.equal(quick.batches[0].positions, base.batches[0].positions, 'what the change left alone is shared');
      // Numbers for culling: each corner's element has its own sphere.
      for (const b of quick.batches) for (let i = 0; i < b.index.length; i += 97) { const e = b.elems[b.index[i]] * 4; assert.ok(quick.cull.data[e + 3] > 0.5, 'a sphere'); }

      // Approved: told by the bytes, and then what the next change is laid on.
      const become = async (/** @type {string} */ s) => { const { engine } = await datasets.ensureOpen(meta.id); await D.require('data/model').replaceOriginal({ engine, datasetId: meta.id }, bytesOf(s), 'hus.ifc'); await datasets.scheduleSave(meta.id, 60000); }; await become(after); asked.length = 0;
      const now = await draw.meshesOf(meta.id, { quick: true }); assert.equal(now, quick, 'the approved version is what was drawn of it'); assert.equal(asked.length, 0); await datasets.saveNow(meta.id); assert.equal(await draw.meshesOf(meta.id, { quick: true }), quick, 'saved it is still that'); assert.equal(asked.length, 0);
      const next = bytesOf(after.replace('2.8)', '2.9)')); const solid = Number(/#(\d+)=IFCEXTRUDEDAREASOLID\([^\n]*2\.8\)/.exec(after)?.[1]);
      const wall = Object.keys(drawn(quick)).map(Number).find((id) => partOf(after, [id]).includes(`#${solid}=`)) || 0;
      await tell(next, bytesOf(after), { ids: [wall], file: partOf(new TextDecoder().decode(next), [wall]) });
      const second = await draw.meshesOf(meta.id, { bytes: next, quick: true }); assert.equal(second.joints, 2); assert.deepEqual(drawn(second), drawn(await draw.meshesOf(meta.id, { bytes: next })));
      // A candidate that nobody approved leaves the dataset what it was, whose meshes are there; another version than what was drawn is meshed whole.
      asked.length = 0; await draw.meshesOf(meta.id, { bytes: next, quick: true }); assert.equal(await draw.meshesOf(meta.id, { quick: true }), quick, 'the dataset is still the approved version'); assert.deepEqual(asked, []);
      const other = after.replace('2.8)', '2.65)'); await become(other); const last = await draw.meshesOf(meta.id, { quick: true }); assert.deepEqual(asked, [[bytesOf(other).length, null]], 'a file that is not the one drawn');
      assert.deepEqual(drawn(last), drawn(await draw.meshesOf(meta.id, { bytes: bytesOf(other) }))); assert.ok(JSON.stringify(drawn(last)) !== JSON.stringify(drawn(quick)), 'the other version is seen');
      return 'alike';
    } finally { ifc.meshes = real; draw.clearCache(); await datasets.remove(meta.id).catch(() => {}); }
  }, 120000);

  test('a change that waits to be saved: what measures the model has the file as it is, and the meshes kept stay when only the table altered', async (assert) => {
    await D.ensure(['model', 'draw', 'import']); const draw = D.require('viz/model-draw'); const datasets = D.require('data/datasets');
    const text = D.require('tests/fixtures/wall-grid').ifcText({ walls: 12, storeys: 2 }); const meta = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); await datasets.saveNow(meta.id);
    try {
      const quantities = D.require('analysis/element-quantities'); const was = await draw.meshesOf(meta.id); const { engine } = await datasets.ensureOpen(meta.id); const { after, ids } = changed(text); const volume = async () => (await quantities.some(meta.id, [ids[0]])).get(ids[0]).volume; const low = await volume();
      await engine.run('update data set id = id where id = (select min(id) from data)'); await datasets.scheduleSave(meta.id, 60000); assert.equal(await draw.meshesOf(meta.id), was, 'the table altered, the file did not');
      await D.require('data/model').replaceOriginal({ engine, datasetId: meta.id }, bytesOf(after), 'hus.ifc'); await datasets.scheduleSave(meta.id, 60000);
      const now = await draw.meshesOf(meta.id); assert.deepEqual(drawn(now), drawn(await draw.meshesOf(meta.id, { bytes: bytesOf(after) })), 'the changed file'); assert.equal(await draw.meshesOf(meta.id), now, 'meshed once');
      assert.ok(Math.abs(await volume() / low - 3.6 / 2.8) < 0.01, 'an element measured alone is the one in the changed file'); await datasets.saveNow(meta.id); assert.ok(Math.abs(await volume() / low - 3.6 / 2.8) < 0.01, 'and when it is saved'); return 'alike';
    } finally { draw.clearCache(); await datasets.remove(meta.id).catch(() => {}); }
  }, 120000);

  test('a change drawn by its parts: the view does not sum the file of an approval again, and one that came in another way is summed and drawn whole (P-3179)', async (assert) => {
    await D.ensure(['draw', 'import', 'engines']); const draw = D.require('viz/model-draw'); const datasets = D.require('data/datasets'); const ops = D.require('data/ifc-ops'); const digest = D.require('platform/digest'); const { bridge } = D.require('data/python-bridge');
    if (!(await D.require('engines/ifc').engineKey()).startsWith('ifclite')) return 'skipped: another engine draws the whole file';
    const text = D.require('tests/fixtures/wall-grid').ifcText({ walls: 12, storeys: 2 }); const meta = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); const { after, ids, left } = changed(text); const bytes = bytesOf(after);
    const real = { run: bridge.runIfcChangeset, sum: digest.sha256Hex }; let counted = 0; digest.sha256Hex = (/** @type {any} */ b, /** @type {any} */ o) => { counted++; return real.sum(b, o); };
    // The wheel's part played: the changed file, its sum, and what the change reached.
    bridge.runIfcChangeset = async (/** @type {any} */ _changes, /** @type {any} */ _file, /** @type {any} */ o) => ({ bytes: bytes.slice(), info: { elements: 12, entities: 1, file: 'hus.ifc', operations: 1, created: [], changed: [], deleted: [], findings: [], errors: 0, shape: { ids, file: partOf(after, left) } }, log: [], sums: { was: o.sum || '', now: sum(bytes) } });
    const changes = [{ tool: 'edit_element', id: ids[0], height: 3.6 }];
    try {
      await draw.meshesOf(meta.id, { quick: true }); const got = await ops.previewChangeset(meta.id, changes, { changesetId: 'vy' }); const seen = await draw.meshesOf(meta.id, { bytes: got.bytes, quick: true }); assert.equal(seen.joints, 1, 'laid on what stood there');
      await D.require('data/recipes').apply(meta.id, 'ifc_changeset', { changes: JSON.stringify(changes), changeset_id: 'vy' }); counted = 0;
      assert.equal(await draw.meshesOf(meta.id, { quick: true }), seen, 'the approved version is what was drawn of it'); assert.equal(counted, 0, 'and its file is not summed again'); await datasets.saveNow(meta.id); counted = 0;
      // Another file of the same length in the same row: neither its sum nor its picture is taken for the approved one's.
      const { engine } = await datasets.ensureOpen(meta.id); const other = bytesOf(after.replace('2.8)', '2.6)')); assert.equal(other.length, bytes.length); await engine.run("update _files set bytes = ? where kind = 'original'", [other]); datasets.scheduleSave(meta.id, 60000);
      const last = await draw.meshesOf(meta.id, { quick: true }); assert.equal(counted, 1, 'summed'); assert.ok(last !== seen && !last.joints, 'and drawn whole'); return 'alike';
    } finally { bridge.runIfcChangeset = real.run; digest.sha256Hex = real.sum; ops.forgetPreview(); draw.clearCache(); await datasets.remove(meta.id).catch(() => {}); }
  }, 120000);
})();
