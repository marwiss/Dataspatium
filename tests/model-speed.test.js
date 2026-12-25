// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page stays responsive while an element is chosen in a large model (P-609): made-up meshes of many elements beside a large
 * terrain, drawn as a federation, and two made-up IFC models of thousands of walls, one linked to the other, with Struktur open in
 * Bearbeta. Each measures how long the main thread stands still.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /**
   * The longest script on the main thread during `work` and a while after it (`script`), with what the browser tells of each long
   * frame (`held`), and the longest time a timer had to wait (`most`), which also holds the drawing where there is no graphics card.
   */
  async function standstill(work, after = 1500) {
    const held = []; let script = 0;
    let seen = null;
    try {
      seen = new PerformanceObserver((list) => { for (const e of /** @type {any[]} */ (list.getEntries())) { for (const x of e.scripts || []) script = Math.max(script, x.duration); held.push(`${Math.round(e.duration)} ms: ` + (e.scripts || []).map((x) => `${x.invoker || x.name} ${x.sourceFunctionName || ''} ${Math.round(x.duration)} (layout ${Math.round(x.forcedStyleAndLayoutDuration || 0)})`).join('; ')); } });
      seen.observe({ type: 'long-animation-frame' });
    } catch (_err) { seen = null; }
    let last = performance.now(); let most = 0; let on = true;
    const tick = () => { const now = performance.now(); most = Math.max(most, now - last); last = now; if (on) setTimeout(tick, 5); };
    setTimeout(tick, 5);
    try { await work(); await wait(after); } finally { on = false; if (seen) seen.disconnect(); }
    return { most: Math.round(most), script: Math.round(script), held };
  }
  /**
   * Whether the browser tells of the scripts in a long frame here: a script of 90 ms is run and looked for. It tells nothing of files
   * opened from the disk, nor does Firefox, and a limit on the scripts would then hold whatever they did.
   */
  async function namesScripts() {
    const seen = await standstill(() => new Promise((resolve) => { setTimeout(() => { const until = performance.now() + 90; while (performance.now() < until); resolve(undefined); }, 0); }), 400);
    return seen.script >= 50;
  }
  const SKIPPED = 'the limit on the scripts is SKIPPED: this browser names no scripts here; ';
  const timed = (fn) => { const t0 = performance.now(); const value = fn(); return { ms: Math.round((performance.now() - t0) * 10) / 10, value }; };

  /**
   * Meshes as the IFC engine gives them: `n` boxes on a grid, each an element, and a terrain of `side` × `side` squares as one more.
   * @param {number} n @param {number} side
   */
  function largeMeshes(n, side) {
    const corner = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]];
    const normal = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0]];
    const per = 24; const verts = n * per;
    const positions = new Float32Array(verts * 3); const normals = new Float32Array(verts * 3); const ids = new Uint8Array(verts * 3); const elems = new Float32Array(verts); const index = new Uint32Array(n * 36);
    const ranges = []; const stats = []; const across = Math.ceil(Math.sqrt(n));
    for (let e = 0; e < n; e++) {
      const x = (e % across) * 1.5; const z = Math.floor(e / across) * 1.5; const id = e + 1;
      const at = [[x, 0, z], [x + 1, 0, z], [x + 1, 0, z + 1], [x, 0, z + 1], [x, 1, z], [x + 1, 1, z], [x + 1, 1, z + 1], [x, 1, z + 1]];
      for (let f = 0; f < 6; f++) {
        for (let c = 0; c < 4; c++) { const v = e * per + f * 4 + c; positions.set(at[corner[f][c]], v * 3); normals.set(normal[f], v * 3); ids[v * 3] = id >> 16; ids[v * 3 + 1] = (id >> 8) & 255; ids[v * 3 + 2] = id & 255; elems[v] = e; }
        const v = e * per + f * 4; index.set([v, v + 1, v + 2, v, v + 2, v + 3], e * 36 + f * 6);
      }
      ranges.push(id, 0, e * 36, 36);
      stats.push([id, 6, 1, [x, 0, z], [x + 1, 1, z + 1], undefined, e]);
    }
    const size = across * 1.5; const m = side + 1; const ground = n + 1;
    const gp = new Float32Array(m * m * 3); const gn = new Float32Array(m * m * 3); const gi = new Uint8Array(m * m * 3); const ge = new Float32Array(m * m).fill(n); const gx = new Uint32Array(side * side * 6);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const v = j * m + i; gp.set([i / side * size, -0.5, j / side * size], v * 3); gn[v * 3 + 1] = 1; gi[v * 3] = ground >> 16; gi[v * 3 + 1] = (ground >> 8) & 255; gi[v * 3 + 2] = ground & 255; }
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const v = j * m + i; gx.set([v, v + m, v + 1, v + 1, v + m, v + m + 1], (j * side + i) * 6); }
    ranges.push(ground, 1, 0, gx.length);
    stats.push([ground, size * size, 0, [0, -0.5, 0], [size, -0.5, size], undefined, n]);
    return { batches: [{ color: [0.7, 0.7, 0.7, 1], positions, normals, ids, elems, index }, { color: [0.4, 0.6, 0.4, 1], positions: gp, normals: gn, ids: gi, elems: ge, index: gx }], ranges, stats, elements: n + 1, coordination: null };
  }

  test('speed: a click in the 3D view of 40 000 elements over a terrain of half a million triangles holds the page under 50 ms (P-609)', async (assert) => {
    const draw = D.require('viz/model-draw');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:900px; height:600px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null;
    try {
      const chosen = [];
      hd = await draw.render(host, { datasetId: 'made-up', meshes: draw.indexed(largeMeshes(40000, 500)) }, { navigation: true, onSelect: (id, o) => { chosen.push({ id, stack: o.stack || [] }); hd.select(id ? [id] : []); } });
      await wait(500);
      const canvas = hd.renderer.domElement;
      // Firefox captures no pointer that a script has made up.
      /** @type {any} */ (canvas).setPointerCapture = () => {}; /** @type {any} */ (canvas).releasePointerCapture = () => {};
      const click = (x, y) => { const box = canvas.getBoundingClientRect(); for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: box.left + x, clientY: box.top + y })); };
      const parts = { pick: timed(() => hd.pickAt(450, 300)).ms, stack: timed(() => hd.elementsAt(450, 300)).ms, select: timed(() => hd.select([20100])).ms };
      // The two readings above are the test's own: a frame of their own, before the clicks are measured.
      await wait(300);
      const got = []; const clicks = [];
      for (const [x, y] of [[450, 300], [380, 340], [520, 260]]) { const r = await standstill(async () => { clicks.push(timed(() => click(x, y)).ms); }, 600); got.push(r); }
      console.log('DATASPATIUM-LOG: speed 3D ' + JSON.stringify({ parts, clicks, got }));
      assert.equal(chosen.length, 3, 'three clicks');
      assert.ok(chosen.every((c) => c.id && c.stack.length && c.stack[0].id === c.id), JSON.stringify(chosen).slice(0, 300));
      assert.ok(clicks.every((ms) => ms < 50), 'a click under 50 ms: ' + clicks);
      const names = await namesScripts();
      if (names) assert.ok(got.every((r) => r.script < 50), 'no script holds the page: ' + JSON.stringify(got));
      return (names ? '' : SKIPPED) + JSON.stringify({ parts, clicks, got });
    } finally { if (hd) hd.destroy(); host.remove(); }
  }, 120000, { serial: true });

  test('speed: an element of a linked model chosen in Bearbeta, thousands of walls in both and Struktur open (P-609)', async (assert) => {
    if (innerWidth < 760) return 'the panel with Struktur lies over the view here, and is drawn when it is opened';
    const datasets = D.require('data/datasets');
    const fixtures = D.require('tests/fixtures/ifc');
    const imports = D.require('io/import');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const host = await imports.run(new File([fixtures.ifcText({ walls: 1000, name: 'stor-a.ifc' })], 'stor-a.ifc'), { format: 'model' }, null, 'Stor A');
      made.push(host.id);
      const link = await imports.run(new File([fixtures.ifcText({ walls: 1500, name: 'stor-k.ifc' })], 'stor-k.ifc'), { format: 'model' }, null, 'Stor K');
      made.push(link.id);
      await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [link.id]));
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: host.id });
      shell.activate('bearbeta');
      const box = /** @type {any} */ (await waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas[data-model-links="1"]'); return c && /** @type {any} */ (c.parentElement)._dmModel ? c.parentElement : null; }, 120000, 'the models drawn'));
      const hd = box._dmModel; const canvas = hd.renderer.domElement;
      // Firefox captures no pointer that a script has made up.
      /** @type {any} */ (canvas).setPointerCapture = () => {}; /** @type {any} */ (canvas).releasePointerCapture = () => {};
// The panel may be drawn anew while the model opens, with the section as it was: opened again until the tree is there.
      await waitFor(() => {
        const fold = /** @type {any} */ (root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'));
        if (fold && fold.details && !fold.details.open) fold.querySelector('summary').click();
        return root.querySelector('[data-model-structure-tree] [data-tree-row]');
      }, 60000, 'the tree');
      const linked = Array.from(hd.meshes.byElement.keys()).filter((id) => id >= 100000000);
      const inspector = () => { const e = root.querySelector('[data-model-linked-element]'); return e ? e.textContent : ''; };
      const out = [];
      // The model's own walls stand where the link's first thousand of each storey do: those past them stand alone.
      for (const id of [linked[1200], linked[2800], linked[2810]]) {
        hd.fit([id]);
        await wait(300);
        const p = hd.screenOf(hd.toIfc(hd.meshes.stats.get(id).min.map((v, k) => (v + hd.meshes.stats.get(id).max[k]) / 2)));
        const r = canvas.getBoundingClientRect();
        const s = await standstill(async () => { for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: r.left + p[0], clientY: r.top + p[1] })); }, 1500);
        assert.deepEqual(hd.marked(), [id], 'the linked wall marked');
        assert.ok(inspector() !== '', 'the linked element in the inspector');
        const rows = root.querySelectorAll('[data-model-structure-tree] [data-tree-row]').length;
        assert.ok(rows < 200, 'Struktur draws the rows in view: ' + rows);
        out.push(s);
      }
      console.log('DATASPATIUM-LOG: speed view ' + JSON.stringify(out));
      const names = await namesScripts();
      if (names) assert.ok(out.every((s) => s.script < 50), 'no script holds the page: ' + JSON.stringify(out));
      return (names ? '' : SKIPPED) + JSON.stringify(out);
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 300000, { serial: true });
})();
