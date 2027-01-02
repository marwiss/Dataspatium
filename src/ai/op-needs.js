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
    const PARTS = /^(layers_to_parts|parts_to_layers)$/; const GUID = /^[0-3][0-9A-Za-z_$]{21}$/; /** What of edit_element changes which of the forms a slab has. */ const SHAPED = ['falls', 'level', 'slope', 'outline'];
    /** Whether a version is an older one than another; false when it is none. @param {any} has @param {string} needs */
    function older(has, needs) {
      if (!/^\d+\.\d+\.\d+$/.test(String(has || ''))) return false;
      const a = String(has).split('.').map(Number); const b = needs.split('.').map(Number); const at = a.findIndex((v, i) => v !== b[i]);
      return at >= 0 && a[at] < b[at];
    }
    /** @typedef {{id: string, cut: boolean, curved: boolean, falls: boolean, laid: boolean}} Form what of a slab's body an older core cannot build up; laid: built up in more parts than it has layers */
    /** The form of a slab from its shape's facts (data/ifc-shape), of one built up from the solid it keeps; none of it for a wall. @param {any} facts @param {any} [id] @returns {Form} */
    function formOf(facts, id) {
      const it = /^IfcSlab/.test(String((facts && facts.type) || '')) ? facts.keptBody || (facts.items || [])[0] : null; const body = it && (it.kind === 'boolean' ? it.first : it); const p = body && body.profile;
      return { id: String(id), cut: !!it && it.kind === 'boolean', curved: !!p && (p.kind === 'circle' || !!p.bentVoid || !!(p.curve && !p.curve.straight)), falls: !!body && body.kind === 'brep',
        laid: !!it && !!facts.keptForm && Array.isArray(facts.layerRows) && (facts.parts || []).length > facts.layerRows.length };
    }
    /**
     * The forms of the model's own slabs that the steps build up, take back or change before it, by the id or GlobalId the step gives; those that
     * cannot be read are left out, and the server then says.
     * @param {any[]} ops @param {(id: number) => Promise<any>} shape @param {(guids: string[]) => Promise<Map<string, number>>} [numbers] the ids in the file of GlobalIds
     * @returns {Promise<Map<string, Form>>}
     */
    async function formsOf(ops, shape, numbers) {
      const out = new Map(); if (!ops.some((op) => PARTS.test(op.tool))) return out;
      const named = Array.from(new Set(ops.flatMap((op) => (PARTS.test(op.tool) ? op.ids || [] : op.tool === 'edit_element' && SHAPED.some((k) => op[k]) ? [op.id] : [])).map(String)));
      const guids = named.filter((x) => GUID.test(x)); const at = numbers && guids.length ? await numbers(guids) : new Map();
      for (const name of named) {
        const id = /^\d+$/.test(name) ? Number(name) : at.get(name);
        if (id !== undefined) { try { out.set(name, formOf(await shape(id), id)); } catch (err) { D.log('op-needs', 'a slab was not read', err); } }
      }
      return out;
    }
    /**
     * The catalogue a step needs beyond what its operation's name tells, or null. What earlier steps make of a slab goes before its form in the model.
     * @param {any} op @param {any[]} before the steps before it @param {Map<string, Form>|null} [forms] formsOf @returns {string|null}
     */
    function needs(op, before, forms) {
      if (!PARTS.test(op.tool)) return null;
      const formed = (/** @type {any} */ id) => (forms && forms.get(String(id))) || null; const numberOf = (/** @type {any} */ id) => { const f = formed(id); return f ? f.id : String(id); };
      // Taken back: the parts are laid by rules the older core does not know, and its joists or sheets would be told as changed by hand.
      if (op.tool === 'parts_to_layers') { const all = (op.ids || []).map(formed).filter(Boolean); return all.some((/** @type {Form} */ f) => f.laid && (f.curved || f.falls)) ? SINCE.laid : all.some((/** @type {Form} */ f) => f.cut) ? SINCE.cut : null; }
      if (!op.layers) return SINCE.again;
      const laid = op.layers.some((/** @type {any} */ r) => r.as === 'frame' || r.width > 0); let most = /** @type {string|null} */ (null);
      for (const id of (op.ids || []).map(String)) {
        const f = Object.assign({ cut: false, curved: false, falls: false }, formed(id));
        for (const b of before) if ((b.tool === 'create_slab' && b.ref === id) || (b.tool === 'edit_element' && numberOf(b.id) === numberOf(id))) {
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
    /**
     * The places of the steps that name what append_flat made beside the flat itself, or what was made after it: how many refs a flat gives is known
     * first when it is made, and a server tells them in its trial (`created`). @param {any[]} ops @param {(v: any, f: (ref: string) => string) => any} throughRefs ai/write-tools' @returns {number[]}
     */
    function afterFlat(ops, throughRefs) {
      const first = ops.findIndex((op) => op.tool === 'append_flat'); if (first < 0) return []; const loose = new Set((ops[first].refs || []).slice(1)); const out = [];
      ops.slice(first + 1).forEach((op, k) => { let leans = false; throughRefs(op, (ref) => { if (loose.has(ref)) leans = true; return ref; }); if (leans) out.push(first + 1 + k); for (const ref of op.refs || (op.ref ? [op.ref] : [])) loose.add(ref); });
      return out;
    }
    /** Whether the server's catalogue is an older one than the app's. @param {any} has */
    const behind = (has) => older(has, String(catalogue.VERSION));
    return { SINCE, older, formOf, formsOf, needs, beyond, afterFlat, behind };
  });
})();
