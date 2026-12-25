// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which types Placera typ sets out (P-2635): the model's with a shape or parts, and those that the change set makes of an element or
 * takes from a library; with what each is drawn by, read from the model's file when it is asked for and kept while the file is the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-placing', ['data/type-pieces', 'data/draft-moves', 'data/type-library', 'data/ifc-step', 'ai/many-steps'], (pieces, moves, library, ifcStep, many) => {
    /** In IFC2X3 most types have an occurrence of a wider class; those here have one of their own, or this one. */
    const OLD = /^Ifc(Column|Beam|Member|Plate|Covering|Railing|BuildingElementProxy|DiscreteAccessory|MechanicalFastener|TransportElement|FurnishingElement)$/;
    /** The class of a type's occurrences, '' when it is not told by the type's own. @param {string} cls @param {string} schema */
    function occurrenceOf(cls, schema) {
      if (!/Type$/.test(cls)) return ''; const own = cls.replace(/Type$/, ''); if (!/^IFC2X/i.test(schema)) return own;
      const wide = /^Ifc(Furniture|SystemFurnitureElement)$/.test(own) ? 'IfcFurnishingElement' : own; return OLD.test(wide) ? wide : '';
    }
    /** The model's types that can be set out, of data/type-library's list. @param {any[]} list @param {string} schema @returns {any[]} */
    const ofModel = (list, schema) => (list || []).filter((x) => x.guid && x.name && ((x.maps || []).length || x.parts)).map((x) => ({ ref: x.guid, name: x.name, cls: occurrenceOf(x.ifcClass, String(schema || '')), kind: x.kind || null, parts: x.parts || 0, seat: x.seat || 0, file: x.step,
      predefined: x.predefinedType || null, blocks: x.pieces ? pieces.blocksOf(x.pieces) : null, placed: true })).filter((x) => x.cls);

    /** @param {{ops: () => any[], shaped: () => any[], pieceTypes: () => any[], schema: () => string, file: () => {key: string, bytes: () => Promise<Uint8Array|null>}|null, read: () => void, log: (err: any) => void}} options read: told when a type's shape has been read */
    function create(options) {
      /** What the file says of an element or a type, by its STEP id. @type {Map<string, any>} */ const held = new Map(); let of = '';
      /** @param {any} id @returns {any} null until it has been read */
      function inFile(id) {
        const file = options.file(); const n = Number(id); if (!file || !Number.isInteger(n)) return null;
        if (file.key !== of) { held.clear(); of = file.key; }
        const key = String(n); if (held.has(key)) return held.get(key); held.set(key, null);
        void file.bytes().then((bytes) => (bytes ? ifcStep.pieces(bytes, n) : null)).then((got) => { if (of !== file.key) return; held.set(key, got ? Object.assign({}, got, { blocks: pieces.blocksOf(got.pieces) }) : { cls: '', parts: 0, seat: null, blocks: [] }); options.read(); }).catch(options.log);
        return null;
      }
      const steps = () => many.each(options.ops() || []);
      /** What a step's type is made of: an element that a step makes, or one of the file. @param {any} op @returns {{cls: string, parts: number, seat: number, blocks: any[]|null}|null} */
      function sourceOf(op) {
        const all = steps(); const own = all.find((/** @type {any} */ x) => x && x.ref && String(x.ref) === String(op.id)); const from = own ? null : inFile(op.id); if (!own && !from) return null;
        let cls = own ? (own.tool === 'create_assembly' ? 'IfcElementAssembly' : String(own.ifc_class || '')) : from.cls;
        for (const x of all) if (x && x.tool === 'change_class' && (x.ids || []).some((/** @type {any} */ id) => String(id) === String(op.id))) cls = String(x.ifc_class || cls);
        return cls ? { cls, parts: own ? (own.tool === 'create_assembly' ? (own.ids || []).length : 0) : from.parts, seat: own ? moves.heightOf(options.ops(), op.id) : from.seat || 0, blocks: own ? null : from.blocks } : null;
      }
      /** The type that `named` makes and that has the form of the element of `op`. @param {any} op @param {any} named */
      function ofElement(op, named) {
        const s = sourceOf(op); const type = s ? s.cls + 'Type' : '';
        return { ready: !!s, ref: String(named.ref), name: named.name || '', cls: s ? s.cls : '', kind: s ? library.kindOf({ ifcClass: type }) : null, parts: s ? s.parts : 0, seat: s ? s.seat : 0, blocks: s ? s.blocks : null, step: true, placed: true };
      }
      const madeBySteps = /** @type {{of: any, n: number, list: any[]}} */ ({ of: null, n: -1, list: [] });
      /** The types that the steps make, with an occurrence's class. @returns {any[]} */
      function made() {
        const ops = options.ops() || []; if (madeBySteps.of === ops && madeBySteps.n === ops.length && madeBySteps.list.every((x) => x.ready)) return madeBySteps.list;
        const all = steps(); const list = all.map((/** @type {any} */ op) => {
          // A type begun without a form is set out once a step has given it an element's (P-2706).
          if (op && op.tool === 'update_type_from_element' && op.type) { const begun = all.find((/** @type {any} */ x) => x && x.tool === 'create_type' && String(x.ref) === String(op.type)); return begun ? ofElement(op, begun) : null; }
          if (!op || !op.ref) return null;
          if (op.tool === 'define_type_from_element') return ofElement(op, op);
          const found = op.tool === 'append_type' ? library.typeIn(op.library, op.type) : null; if (!found || !(found.maps || []).length) return null;
          return { ready: true, ref: String(op.ref), name: found.name || '', cls: occurrenceOf(found.ifcClass, options.schema()), kind: found.kind || null, parts: 0, seat: 0, blocks: null, step: true, placed: true };
        }).filter(Boolean);
        Object.assign(madeBySteps, { of: ops, n: ops.length, list }); return list;
      }
      const alike = (/** @type {any} */ x) => { if (x.blocks || !x.file) return x; const got = held.get(String(x.file)); const file = options.file(); return got && file && file.key === of ? Object.assign({}, x, { blocks: got.blocks }) : x; };
      /** Every type that can be set out, the change set's first. @returns {any[]} */
      const list = () => made().filter((x) => x.cls).concat(options.shaped().map(alike));
      /** The types that data/draft-moves draws with: those with blocks, and what Kök och badrum knows by the name. */
      const drawn = () => list().filter((x) => x.blocks && x.blocks.length).concat(options.pieceTypes());
      /** Reads what a type is drawn by, when the file has it. @param {any} x */
      const blocks = (x) => { if (!x.blocks && x.file) inFile(x.file); };
      /** A door's or a window's type made of an element, for their own tools: the size is that of its parts until the core has counted it. @param {any} op */
      function filled(op) {
        const x = made().find((y) => y.ref === String(op.ref)); if (!x || !['door', 'window'].includes(String(x.kind))) return null;
        const box = pieces.boxOf(moves.blocksOfType(x.blocks ? [] : options.ops(), x.blocks ? [x] : [], x)); const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
        return { ref: x.ref, kind: x.kind, name: x.name || null, width: null, bare: true, drawn: box ? { width: mm(box[3] - box[0]), height: mm(box[5] - box[2]) } : null, operation: null };
      }
      return { list, drawn, blocks, filled };
    }
    return { create, ofModel, occurrenceOf };
  });
})();
