// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A drawing of a model that goes on with what the one before had on the graphics card (P-3166, viz/model-handed): the picture is that of a drawing
 * made anew, only what the change reached is handed over, nothing piles up, and what nobody took is let go of. Own test data, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const assert_ = (/** @type {boolean} */ ok) => { if (!ok) throw new Error('the change was not made as the view makes it'); };
  const webgl = () => !!document.createElement('canvas').getContext('webgl2');
  const SIZE = { pixelRatio: 1, width: 500, height: 360 };

  /** A house of 400 walls, and how a wall of it is changed and drawn. @param {(kit: any) => Promise<any>} work */
  async function drawn(work) {
    await D.ensure(['draw', 'import']); const draw = D.require('viz/model-draw'); const joined = D.require('viz/model-joined'); const datasets = D.require('data/datasets');
    const text = D.require('tests/fixtures/wall-grid').ifcText({ walls: 400, storeys: 4, dy: 6580000 }); const meta = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Hus'); const hosts = /** @type {HTMLElement[]} */ ([]);
    const host = () => { const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:360px'; document.body.append(el); hosts.push(el); return el; };
    try {
      if (!(await D.require('engines/ifc').engineKey()).startsWith('ifclite')) return 'another engine, whose surfaces are not shared';
      const base = await draw.meshesOf(meta.id); const row = new Map(Array.from(text.matchAll(/^#(\d+)=(.*);$/gm), (/** @type {any} */ m) => [Number(m[1]), m[2]])); const refs = (/** @type {number} */ id) => Array.from(row.get(id).matchAll(/#(\d+)/g), (/** @type {any} */ m) => Number(m[1]));
      const ids = Array.from(row).filter(([, r]) => r.startsWith('IFCWALL(')).map(([id]) => id); const sum = (/** @type {Uint8Array} */ b) => D.require('platform/digest').sha256Hex(b); const was = await sum(new TextEncoder().encode(text));
      /** The house with one wall higher, meshed as the view does it: that wall alone. */ const change = async (/** @type {number} */ no) => {
        const solid = refs(refs(refs(ids[no])[1])[0])[1]; const after = text.replace(`#${solid}=${row.get(solid)};`, () => `#${solid}=${row.get(solid).replace(/2\.8\)$/, '9.6)')};`); assert_(after !== text); const bytes = new TextEncoder().encode(after);
        await joined.tell(bytes, { id: meta.id, updatedAt: (await datasets.get(meta.id)).updatedAt, state: await datasets.version(meta.id), was, sum: sum(bytes) }, { ids: [ids[no]], file: after }); const meshes = await draw.meshesOf(meta.id, { bytes, quick: true }); assert_(meshes.joints === 1); return meshes;
      };
      const render = (/** @type {HTMLElement} */ el, /** @type {any} */ meshes, /** @type {any} */ from = null, /** @type {any} */ def = {}) => draw.render(el, Object.assign({ datasetId: meta.id, meshes }, def), Object.assign({ preserve: true, from }, SIZE));
      return await work({ base, change, render, host, ids });
    } finally { for (const el of hosts) { const hd = /** @type {any} */ (el)._dmModel; if (hd) hd.destroy(); el.remove(); } draw.clearCache(); await datasets.remove(meta.id).catch(() => {}); }
  }
  /** The bytes handed to the graphics card while something is done. @param {() => Promise<any>} work */
  async function given(work) { const on = WebGL2RenderingContext.prototype; const real = on.bufferData; let n = 0; on.bufferData = function (/** @type {any[]} */ ...a) { n += typeof a[1] === 'number' ? a[1] : a[1] ? a[1].byteLength : 0; return /** @type {any} */ (real).apply(this, a); }; try { await work(); } finally { on.bufferData = real; } return n; }

  test('model handed: the next drawing goes on with the graphics card\'s buffers and is as one made anew', async (assert) => {
    if (!webgl()) return 'no WebGL here';
    return drawn(async ({ base, change, render, host, ids }) => {
      const el = host(); let hd = await render(el, base); const first = hd.png(); const { renderer } = hd;
      const said = /** @type {number[]} */ ([]); const whole = /** @type {number[]} */ ([]); const kept = /** @type {number[]} */ ([]);
      for (const no of [3, 5, 3, 8, 3, 5]) {
        const meshes = await change(no); const view = { visible: ids.slice(0, -1), selected: [ids[1]], view: hd.view() }; const spare = hd.handOver(); assert.ok(spare); assert.equal(hd.handOver(), null, 'handed over once'); hd.destroy();
        assert.equal(el.querySelector('canvas'), null, 'the view before is gone'); said.push(await given(async () => { hd = await render(el, meshes, spare, view); }));
        assert.equal(hd.renderer, renderer); assert.equal(spare.take(true), null, 'taken once'); spare.free(); assert.equal(Number(el.querySelector('canvas')?.getAttribute('data-model-handed')), base.batches.length);
        const beside = host(); let anew = /** @type {any} */ (null); whole.push(await given(async () => { anew = await render(beside, meshes, null, view); })); assert.equal(hd.png(), anew.png(), 'as one made anew'); assert.ok(hd.png() !== first);
        const at = (/** @type {any} */ v) => { const out = []; for (let x = 20; x < 500; x += 60) for (let y = 20; y < 360; y += 60) out.push(v.pickAt(x, y)); return out; }; assert.deepEqual(at(hd), at(anew), 'and picked as it'); assert.ok(at(hd).some(Boolean)); anew.destroy(); kept.push(renderer.info.memory.geometries);
      }
      assert.ok(Math.max(...said) < Math.min(...whole) / 3, `only what is new is handed over: ${said.join(', ')} of ${whole.join(', ')} bytes`); assert.equal(new Set(kept.slice(1)).size, 1, `nothing piles up: ${kept.join(', ')}`);
      // The model as it was again, and then a view with nothing to go on.
      const spare = hd.handOver(); hd = await render(el, base, spare); assert.equal(hd.png(), first, 'the model before the changes'); const last = hd.handOver(); last.free(); hd = await render(el, base, last); assert.ok(hd.renderer !== renderer, 'let go of: made anew'); assert.equal(hd.png(), first);
      return `${said.join(', ')} of ${whole.join(', ')} bytes`;
    });
  }, 90000);

  test('model handed: surfaces of other arrays, moved ones and a lost graphics card are drawn anew', async (assert) => {
    const { hand } = D.require('viz/model-handed'); const freed = /** @type {string[]} */ ([]); let lost = false;
    const attribute = (/** @type {any} */ array) => ({ array }); const kit = () => {
      const canvas = document.createElement('canvas'); canvas.setAttribute('data-model-detail', 'all'); const batches = [0, 1, 2].map(() => ({ positions: new Float32Array(9), normals: new Float32Array(9), elems: new Float32Array(3), ids: new Uint8Array(9), index: new Uint32Array(3), origin: null }));
      const corners = batches.map((b) => b.positions); const parts = batches.map((b, no) => { const attributes = /** @type {any} */ ({ position: attribute(b.positions), normal: attribute(b.normals) }); return { geometry: { attributes, index: attribute(b.index), getAttribute: (/** @type {string} */ k) => attributes[k], deleteAttribute: (/** @type {string} */ k) => { delete attributes[k]; }, dispose() { freed.push(`${no} ${Object.keys(attributes).join('+')}${this.index ? ' index' : ''}`); } }, material: { dispose() { freed.push('material ' + no); } } }; });
      const renderer = { domElement: canvas, getContext: () => ({ isContextLost: () => lost }), dispose: () => freed.push('renderer'), setRenderTarget() {}, setScissorTest() {}, shadowMap: { enabled: true, autoUpdate: false }, autoClear: false };
      return { canvas, batches, parts, renderer, spare: hand({ renderer, preserve: false, batches, parts, corners }) };
    };
    const a = kit(); a.parts[1].geometry.attributes.position = attribute(new Float32Array(9)); const got = a.spare.take(false); assert.deepEqual([a.renderer.shadowMap.enabled, a.renderer.autoClear, a.canvas.hasAttribute('data-model-detail')], [false, true, false], 'as new');
    assert.ok(got.find(Object.assign({}, a.batches[0]))); assert.equal(got.find(a.batches[1]), null, 'moved in the view'); assert.equal(got.find(Object.assign({}, a.batches[2], { ids: new Uint8Array(9) })), null, 'other elements'); assert.equal(got.find(Object.assign({}, a.batches[2], { origin: [1, 2, 3] })), null);
    const g = a.parts[0].geometry; got.keep([g.attributes.position, g.attributes.normal, g.index]); got.rest(); assert.deepEqual(freed.splice(0), ['0 ', 'material 0', '1 position+normal index', 'material 1', '2 position+normal index', 'material 2'], 'what is used again is not freed'); a.spare.free(); assert.deepEqual(freed, []);
    lost = true; assert.equal(kit().spare.take(false), null); assert.equal(freed.splice(0).length, 7, 'the whole of it'); lost = false; assert.equal(kit().spare.take(true), null, 'another kind of canvas'); assert.equal(freed.length, 7);
  });
})();
