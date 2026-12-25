// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether a type's name is taken (P-1321). The core refuses a type with the name of another of its class, in any case, but only when
 * the steps are tried; Ny typ, Redigera typ and Typ ur element ask here as the name is written. The model's types come from
 * data/type-library, which keeps them by the file's version, and the change set's own from its steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-twin', [], () => {
    /** A class without what tells its type from its occurrence: IfcWallType, IfcWallStandardCase and IfcDoorStyle as wall and door. @param {string} cls */
    const bare = (cls) => String(cls || '').replace(/^Ifc/, '').replace(/(ElementedCase|StandardCase|Type|Style)$/, '').toLowerCase();
    /** The class a define_type kind makes, bare: a roof type is a slab type. @param {string} kind */
    const ofKind = (kind) => (kind === 'roof' ? 'slab' : String(kind || '').replace(/_/g, ''));
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

    /**
     * @param {{datasetId?: () => (string|null), ops?: () => any[]}} options the model and the change set's steps
     * @param {() => void} [onRead] told when the model's types have been read
     */
    function create(options, onRead = () => {}) {
      let read = /** @type {any[]} */ ([]); const classes = /** @type {Map<string, string>} */ (new Map()); let reading = false;
      const model = () => (options.datasetId && options.datasetId()) || null;
      /** Read the model's types; the names known until then stand. */
      async function load() {
        const id = model(); if (reading || !id || !D.has('data/type-library')) return; reading = true;
        try { read = await D.require('data/type-library').typesOf(id); onRead(); } catch (err) { D.log('type-twin', err); } finally { reading = false; }
      }
      /** An element's class, as the view knows it or out of the model's table. @param {number|string|null} id @param {string} [known] */
      async function loadClass(id, known = '') {
        const from = model(); const key = String(id); if (known) { classes.set(key, known); return; } if (id === null || classes.has(key) || !from || !Number.isInteger(Number(id))) return;
        try { const [row] = await D.require('data/model').rowsOf(from, `select typ from data where id = ${Number(id)}`); classes.set(key, row ? String(row.typ) : ''); onRead(); } catch (err) { D.log('type-twin', err); }
      }
      /**
       * Whether a type of this class has the name already.
       * @param {string} cls a class (IfcWall, IfcWallType) or a kind of define_type @param {string} name @param {string} [but] the type that may keep it, by its GlobalId or ref
       */
      function taken(cls, name, but = '') {
        if (!String(name || '').trim() || !cls) return false; const key = /^Ifc/.test(cls) ? bare(cls) : ofKind(cls);
        const list = read.map((x) => ({ id: String(x.guid), key: bare(x.ifcClass), name: x.name }));
        for (const op of (options.ops && options.ops()) || []) {
          if (op && op.tool === 'define_type' && op.ref) list.push({ id: String(op.ref), key: ofKind(op.kind), name: op.name });
          else if (op && op.tool === 'define_type_from_element' && op.ref && classes.get(String(op.id))) list.push({ id: String(op.ref), key: bare(/** @type {string} */ (classes.get(String(op.id)))), name: op.name });
          else if (op && op.tool === 'edit_type' && op.name) for (const x of list) if (x.id === String(op.id)) x.name = op.name;
        }
        return list.some((x) => x.key === key && x.id !== String(but) && same(x.name, name));
      }
      return { load, loadClass, taken, classOf: (id) => classes.get(String(id)) || '' };
    }
    return { create };
  });
})();
