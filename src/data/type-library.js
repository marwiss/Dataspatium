// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Libraries of types (fas 4, F509 a): the IFC models of the workspace whose files hold types, such as an organisation's or a
 * project's library (an IfcProjectLibrary of types) or another model. A step of append_type or update_type (ifc-model-ops 1.10.0)
 * names its library by the dataset's id; the wheel gets the library's file with its name, address and version, which the core writes
 * as the type's origin (an IfcLibraryReference). The types are read from the library's own file by data/ifc-step's worker; nothing is
 * fetched. `nameOf` gives ai/write-tools a library's name, so that a step is described by it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-library', ['data/datasets', 'data/model', 'data/ifc-step'], (datasets, model, step) => {
    /** A library's types per dataset, kept while its content is the same (datasets.version). */
    const cache = new Map();
    /** The names of the models seen as libraries, for the description of a step (nameOf). */
    const names = new Map();
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    /** A library's name as the person knows it, when it has been listed or used; else its id. @param {string} id */
    const nameOf = (id) => names.get(String(id)) || String(id);
    /** The define_type kind of a type class (write-tools TYPE_CLASS the other way); a slab type of the roof is a roof. */
    const KIND = { IfcWallType: 'wall', IfcWallStandardCase: 'wall', IfcSlabType: 'slab', IfcCoveringType: 'covering', IfcColumnType: 'column', IfcBeamType: 'beam',
      IfcFootingType: 'footing', IfcRailingType: 'railing', IfcDoorType: 'door', IfcDoorStyle: 'door', IfcWindowType: 'window', IfcWindowStyle: 'window', IfcCurtainWallType: 'curtain_wall' };
    /** @param {{ifcClass: string, predefinedType?: string|null}} x */
    const kindOf = (x) => (x.ifcClass === 'IfcSlabType' && x.predefinedType === 'ROOF' ? 'roof' : KIND[x.ifcClass] || null);
    /** A summary's type entities: the IfcTypeObjects counted per class (IFC*Type but the relationships, and the old styles). */
    const typeCount = (types) => (types || []).filter((x) => x && /Type$/.test(String(x.name)) && !/^IfcRel/.test(String(x.name)) || x && /^Ifc(Door|Window)Style$/.test(String(x.name)))
      .reduce((n, x) => n + Number(x.count || 0), 0);

    /**
     * The models that can be libraries of types: IFC models of the workspace with types, other than the model itself, by name.
     * @param {string} [currentId]
     * @returns {Promise<Array<{id: string, name: string, count: number}>>}
     */
    async function libraries(currentId) {
      const out = [];
      for (const r of await datasets.list()) {
        if (!r || r.id === currentId || !r.model || r.model.format !== 'ifc') continue;
        const count = typeCount(r.model.types);
        if (count > 0) { out.push({ id: String(r.id), name: String(r.name || r.id), count }); names.set(String(r.id), String(r.name || r.id)); }
      }
      return out.sort((a, b) => collator.compare(a.name, b.name));
    }

    /**
     * A library's types, read from its file, by class and name; each with its define_type kind when the modelling tools have one.
     * @param {string} id
     * @returns {Promise<Array<{guid: string, name: string|null, ifcClass: string, predefinedType: string|null, description: string|null, kind: string|null}>>}
     */
    async function typesOf(id) {
      id = String(id);
      const stamp = await datasets.version(id);
      const kept = cache.get(id);
      if (kept && kept.stamp === stamp) return kept.types;
      const file = await model.original(id);
      const read = file ? (await step.types(file.bytes)).types || [] : [];
      const types = read.map((x) => Object.assign({}, x, { kind: kindOf(x) }))
        .sort((a, b) => collator.compare(a.ifcClass, b.ifcClass) || collator.compare(a.name || '', b.name || ''));
      cache.set(id, { stamp, types });
      return types;
    }

    /**
     * The type a step of append_type takes, from what was read of its library (typesOf) before: by GlobalId, else by its unique
     * name; null when the library is not read yet or holds no such type. Synchronous, for the modelling tools' list of types.
     * @param {string} library @param {string} given
     */
    function typeIn(library, given) {
      const kept = cache.get(String(library));
      if (!kept) return null;
      const byGuid = kept.types.find((x) => x.guid === given);
      if (byGuid) return byGuid;
      const named = kept.types.filter((x) => x.name === given);
      return named.length === 1 ? named[0] : null;
    }

    /**
     * The libraries a change set's steps name, as the wheel takes them (data/python-bridge runIfcChangeset's libraries): each with
     * its file and the origin the core writes: the model's name, its version (when it last changed) and that day. A library that
     * is not a dataset of the workspace any more is left out, and the core then says so for its step.
     * @param {any[]} changes
     * @returns {Promise<Array<{key: string, bytes: Uint8Array, name: string, uri: null, version: string|null, date: string|null}>>}
     */
    async function forChanges(changes) {
      const keys = Array.from(new Set((changes || []).filter((op) => op && (op.tool === 'append_type' || op.tool === 'update_type') && op.library).map((op) => String(op.library))));
      const out = [];
      for (const key of keys) {
        const meta = await datasets.get(key).catch(() => null);
        if (!meta) continue;
        const at = meta.updatedAt ? new Date(meta.updatedAt) : null;
        const when = at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
        names.set(key, String(meta.name || key));
        const raw = await datasets.exportBytes(key);
        out.push({ key, bytes: raw instanceof Uint8Array ? raw : new Uint8Array(raw), name: String(meta.name || key), uri: null, version: when ? when.slice(0, 16).replace('T', ' ') : null, date: when ? when.slice(0, 10) : null });
      }
      return out;
    }

    return { libraries, typesOf, typeIn, forChanges, kindOf, nameOf };
  });
})();
