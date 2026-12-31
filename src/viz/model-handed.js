// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a drawing of a model hands over to the next drawing of the same one (P-3166): the graphics card's own room with the buffers in it
 * and the programs compiled for it. A change leaves nearly all of a model's surfaces as they were (viz/model-joined shares their corners),
 * so only what the change reached is given to the graphics card, and nothing is held twice. Everything else of a view is made anew.
 * A buffer is known by the arrays it was made of: a surface whose arrays are others is drawn as if nothing had been handed over.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-handed', [], () => {
    /**
     * @param {{renderer: any, preserve: boolean, batches: any[], parts: any[], corners: Float32Array[]}} view batches: as they were read, before anything was moved in the view; corners: those drawn of each
     * @returns {{take: (preserve: boolean) => any|null, free: () => void}} `take` gives it to the one who asks first, once; `free` lets go of it when nobody took it
     */
    function hand({ renderer, preserve, batches, parts, corners }) {
      let over = false; const canvas = renderer.domElement;
      const lost = () => { try { return renderer.getContext().isContextLost(); } catch (_err) { return true; } };
      const free = () => { if (over) return; over = true; for (const p of parts) { p.geometry.dispose(); p.material.dispose(); } renderer.dispose(); };
      return {
        free,
        take(asked) {
          if (over) return null;
          if (asked !== preserve || lost()) { free(); return null; }
          over = true;
          // The canvas and the renderer as they were new: what the view before said of itself and turned on is not the next one's.
          for (const a of Array.from(canvas.attributes)) if (!['width', 'height', 'style'].includes(a.name)) canvas.removeAttribute(a.name);
          canvas.style.removeProperty('visibility');
          renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.autoClear = true; renderer.shadowMap.enabled = false; renderer.shadowMap.autoUpdate = true;
          /** @type {Map<any, number>} */ const by = new Map(); /** @type {Set<any>} */ const used = new Set();
          batches.forEach((b, no) => {
            const g = parts[no].geometry; const at = g.getAttribute('position'); const light = g.getAttribute('normal');
            if (!b.points && !b.uv && at && at.array === corners[no] && light && light.array === b.normals) by.set(b.positions, no);
          });
          return {
            renderer,
            /** The geometry before of a surface, when its corners are the same, with the corners drawn. @param {any} b */
            find(b) {
              const no = by.get(b.positions); if (no === undefined) return null; const old = batches[no]; if (old.normals !== b.normals || old.elems !== b.elems || old.ids !== b.ids || String(old.origin || '') !== String(b.origin || '')) return null;
              return { geometry: parts[no].geometry, corners: corners[no] };
            },
            /** Buffers that the next drawing goes on with. @param {any[]} attributes */
            keep(attributes) { for (const a of attributes) used.add(a); },
            used,
            /** What the next drawing had no use for is let go of, once it is drawn: until then its programs are kept compiled by the materials before. */
            rest() {
              for (const p of parts) {
                // Three.js frees every buffer of a geometry it lets go of: those that are used again are taken off first.
                for (const name of Object.keys(p.geometry.attributes)) if (used.has(p.geometry.attributes[name])) p.geometry.deleteAttribute(name);
                if (used.has(p.geometry.index)) p.geometry.index = null;
                p.geometry.dispose(); p.material.dispose();
              }
              parts = []; batches = []; corners = []; by.clear();
            },
          };
        },
      };
    }
    return { hand };
  });
})();
