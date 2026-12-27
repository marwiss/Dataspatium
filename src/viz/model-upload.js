// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A large model's corners handed to the graphics card in turns, before the first picture of it (P-1906): three.js hands over every
 * buffer in the picture that first needs it, which for a model of 96 MB held the page for 0.4 s. Each buffer is given its room and then
 * filled a piece at a time, through three.js' own way of changing a part of a buffer, with the page's turn in between.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-upload', ['platform/turns'], (turns) => {
    /** Below this many bytes everything goes with the first picture, as before. */
    const LEAST = 4e6;
    /** The most bytes handed over at a time. */
    const PIECE = 1e6;

    /**
     * Waits until the graphics card has done what it was given, with the page free meanwhile: where the browser reads the picture back to
     * lay it on the page (no graphics card, a virtual machine), the page else waits for all of it at once (P-2042).
     * @param {any} gl @param {() => boolean} [stopped] @param {number} [most] ms, after which nobody waits any longer @returns {Promise<boolean>} whether it was done
     */
    async function settled(gl, stopped = () => false, most = 5000) {
      if (typeof gl.fenceSync !== 'function' || gl.isContextLost()) return false;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!sync) return false;
      gl.flush(); const until = performance.now() + most; let done = false;
      while (!done && !stopped() && !gl.isContextLost() && performance.now() < until) { await new Promise((r) => setTimeout(r, 4)); done = gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED; }
      gl.deleteSync(sync); return done;
    }

    /**
     * @param {{THREE: any, renderer: any, geometries: any[], held?: Set<any>|null, stopped?: () => boolean, least?: number, piece?: number}} o `held`: the buffers the graphics card has already; `stopped`: the view is gone
     * @returns {Promise<number>} the number of pieces handed over; 0 for a small model
     */
    async function upload({ THREE, renderer, geometries, held = null, stopped = () => false, least = LEAST, piece = PIECE }) {
      /** @type {Map<any, boolean>} each buffer once, and whether it is an index */ const buffers = new Map();
      for (const g of geometries) { for (const a of Object.values(g.attributes)) buffers.set(a, false); if (g.index) buffers.set(g.index, true); }
      for (const a of held || []) buffers.delete(a);
      let bytes = 0; for (const a of buffers.keys()) bytes += a.array.byteLength;
      if (bytes < least) return 0;
      const gl = renderer.getContext(); const pace = turns.pace(); let pieces = 0;
      const target = new THREE.WebGLRenderTarget(1, 1); const scene = new THREE.Scene(); const camera = new THREE.Camera(); const material = new THREE.MeshBasicMaterial();
      /** A picture of nothing: what it does is to bring the buffer in the scene up to date. */
      const bring = () => { const before = renderer.getRenderTarget(); renderer.setRenderTarget(target); try { renderer.render(scene, camera); } finally { renderer.setRenderTarget(before); } };
      try {
        for (const [a, isIndex] of buffers) {
          if (stopped() || gl.isContextLost()) break;
          const geometry = new THREE.BufferGeometry(); geometry.boundingSphere = new THREE.Sphere(); geometry.setDrawRange(0, 0);
          if (isIndex) geometry.setIndex(a); else geometry.setAttribute('held', a);
          const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; scene.add(mesh);
          try {
            // The first time three.js sees a buffer it hands over all of it: a large one is only given its room then.
            const large = a.array.byteLength > piece;
            if (large) gl.bufferData = (type, data, usage) => Object.getPrototypeOf(gl).bufferData.call(gl, type, data.byteLength, usage);
            try { bring(); } finally { if (large) delete gl.bufferData; }
            pieces++;
            const step = Math.max(1, Math.floor(piece / a.array.BYTES_PER_ELEMENT));
            for (let at = 0; large && at < a.array.length; at += step) {
              if (pace.due()) await pace.rest();
              if (stopped()) return pieces;
              a.addUpdateRange(at, Math.min(step, a.array.length - at)); a.needsUpdate = true;
              bring(); pieces++;
            }
          } finally {
            // The buffer is the model's: it is taken off before the geometry that carried it is let go.
            scene.remove(mesh); geometry.deleteAttribute('held'); geometry.index = null; geometry.dispose();
          }
          if (pace.due()) await pace.rest();
        }
      } finally { material.dispose(); target.dispose(); }
      await settled(gl, stopped);
      return pieces;
    }
    return { upload, settled, LEAST, PIECE };
  });
})();
