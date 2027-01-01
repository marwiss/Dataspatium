// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which catalogue of ifc-model-ops a step needs when that is a later one than its operation's own: a server with an older core knows
 * layers_to_parts by name and still refuses what the operation learnt since (P-3319). The server tells its catalogue in its capabilities
 * (`model_ops.catalogue`); the panel says before the sending which steps it cannot do (ui/bearbeta/ai-panel, heldBack).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/op-needs', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    /** layers null; a slab that is cut; joists and sheets of a width along a curved edge, and in a slab that falls toward drains. */
    const SINCE = Object.freeze({ again: '1.142.0', cut: '1.143.0', laid: '1.144.0' });
    /** Whether a version is an older one than another; false when it is none. @param {any} has @param {string} needs */
    function older(has, needs) {
      if (!/^\d+\.\d+\.\d+$/.test(String(has || ''))) return false;
      const a = String(has).split('.').map(Number); const b = needs.split('.').map(Number); const at = a.findIndex((v, i) => v !== b[i]);
      return at >= 0 && a[at] < b[at];
    }
    /** @typedef {{cut: boolean, curved: boolean, falls: boolean}} Form what of a slab's body an older core cannot build up */
    /** The form of a slab from its shape's facts (data/ifc-shape); none of it for a wall. @param {any} facts @returns {Form} */
    function formOf(facts) {
      const it = /^IfcSlab/.test(String((facts && facts.type) || '')) ? (facts.items || [])[0] : null; const body = it && (it.kind === 'boolean' ? it.first : it); const p = body && body.profile;
      return { cut: !!it && it.kind === 'boolean', curved: !!p && (p.kind === 'circle' || !!(p.curve && !p.curve.straight)), falls: !!body && body.kind === 'brep' };
    }
    /**
     * The forms of the model's own slabs that the steps build up, by id; those that cannot be read are left out, and the server then says.
     * @param {any[]} ops @param {(id: number) => Promise<any>} shape @returns {Promise<Map<string, Form>>}
     */
    async function formsOf(ops, shape) {
      const out = new Map();
      for (const id of new Set(ops.filter((op) => op.tool === 'layers_to_parts' && op.layers).flatMap((op) => op.ids || []).map(String))) {
        if (/^\d+$/.test(id)) { try { out.set(id, formOf(await shape(Number(id)))); } catch (err) { D.log('op-needs', 'a slab was not read', err); } }
      }
      return out;
    }
    /**
     * The catalogue a step needs beyond what its operation's name tells, or null. What earlier steps make of a slab goes before its form in the model.
     * @param {any} op @param {any[]} before the steps before it @param {Map<string, Form>|null} [forms] formsOf @returns {string|null}
     */
    function needs(op, before, forms) {
      if (op.tool !== 'layers_to_parts') return null;
      if (!op.layers) return SINCE.again;
      const laid = op.layers.some((/** @type {any} */ r) => r.as === 'frame' || r.width > 0); let most = /** @type {string|null} */ (null);
      for (const id of (op.ids || []).map(String)) {
        const f = Object.assign({ cut: false, curved: false, falls: false }, forms && forms.get(id));
        for (const b of before) if ((b.tool === 'create_slab' && b.ref === id) || (b.tool === 'edit_element' && String(b.id) === id)) {
          if (b.falls) f.falls = true; else if (b.level || b.slope) f.falls = false;
          if (Array.isArray(b.outline)) f.curved = b.outline.some((/** @type {any} */ p) => Array.isArray(p) && p.length > 2);
        }
        if (laid && (f.curved || f.falls)) return SINCE.laid;
        if (f.cut) most = SINCE.cut;
      }
      return most;
    }
    /** The places of the steps that a server with this catalogue refuses. @param {any[]} ops @param {any} has its catalogue @param {Map<string, Form>|null} [forms] @returns {number[]} */
    const beyond = (ops, has, forms) => ops.map((op, i) => { const v = needs(op, ops.slice(0, i), forms); return v && older(has, v) ? i : -1; }).filter((i) => i >= 0);
    /** Whether the server's catalogue is an older one than the app's. @param {any} has */
    const behind = (has) => older(has, String(catalogue.VERSION));
    return { SINCE, older, formOf, formsOf, needs, beyond, behind };
  });
})();
