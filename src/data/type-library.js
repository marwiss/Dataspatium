// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Libraries of types (fas 4, F509 a): the IFC models of the workspace whose files hold types, such as an organisation's or a
 * project's library (an IfcProjectLibrary of types) or another model. A step of append_type or update_type (ifc-model-ops 1.10.0),
 * or of lift_type (1.11.0, which takes a type of another model into a library), names its library by the dataset's id; the wheel gets the library's file with its name, address and version, which the core writes
 * as the type's origin (an IfcLibraryReference). The types are read from the library's own file by data/ifc-step's worker; nothing is
 * fetched. `nameOf` gives ai/write-tools a library's name, so that a step is described by it. `stale` lists a model's types whose
 * library has changed since they were taken, from the origin the core wrote (the library's name and version).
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
    /** When a library's dataset last changed (ISO 8601), whose minute is the version the core writes in a type's origin. */
    function versionOf(meta) {
      const at = meta && meta.updatedAt ? new Date(meta.updatedAt) : null;
      return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
    }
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
     * @returns {Promise<Array<{guid: string, name: string|null, ifcClass: string, predefinedType: string|null, description: string|null, kind: string|null, origin: {library: string, version: string|null}|null}>>}
     */
    async function typesOf(id) {
      id = String(id);
      const stamp = await datasets.version(id);
      const kept = cache.get(id);
      if (kept && kept.stamp === stamp) return kept.types;
      const file = await model.original(id);
      const got = file ? await step.types(file.bytes) : null;
      const types = ((got && got.types) || []).map((x) => Object.assign({}, x, { kind: kindOf(x) }))
        .sort((a, b) => collator.compare(a.ifcClass, b.ifcClass) || collator.compare(a.name || '', b.name || ''));
      cache.set(id, { stamp, types, shape: (got && got.shape) || null });
      return types;
    }

    /**
     * A library's types with what their pictures are made of (data/type-shapes): each type's RepresentationMaps and layers, and the
     * file's schema, highest STEP id, length unit and Body context.
     * @param {string} id
     * @returns {Promise<{types: any[], shape: {schema: string, maxId: number, metres: number, context: number|null}}>}
     */
    async function shapesOf(id) {
      const types = await typesOf(id);
      const kept = cache.get(String(id));
      return { types, shape: (kept && kept.shape) || { schema: '', maxId: 0, metres: 1, context: null } };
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
     * The address a library was read from (Inhämta keeps it as `source.url`), as the origin's Location: http(s) only, without
     * the user's name, query and fragment, which may hold a signed download's key; null for a library read from a file.
     * @param {any} meta
     */
    function addressOf(meta) {
      const raw = meta && meta.source && typeof meta.source.url === 'string' ? meta.source.url.trim() : '';
      try {
        const u = new URL(raw);
        if (!/^https?:$/.test(u.protocol)) return null;
        return `${u.protocol}//${u.host}${u.pathname}`;
      } catch (_e) { return null; }
    }

    /**
     * The libraries a change set's steps name, as the wheel takes them (data/python-bridge runIfcChangeset's libraries): each with
     * its file and the origin the core writes: the model's name, the address it was read from (addressOf), its version (when it
     * last changed) and that day. A library that
     * is not a dataset of the workspace any more is left out, and the core then says so for its step.
     * @param {any[]} changes
     * @returns {Promise<Array<{key: string, bytes: Uint8Array, name: string, uri: string|null, version: string|null, date: string|null}>>}
     */
    async function forChanges(changes) {
      const keys = Array.from(new Set((changes || []).filter((op) => op && ['append_type', 'update_type', 'lift_type'].includes(op.tool) && op.library).map((op) => String(op.library))));
      const out = [];
      for (const key of keys) {
        const meta = await datasets.get(key).catch(() => null);
        if (!meta) continue;
        const when = versionOf(meta);
        names.set(key, String(meta.name || key));
        const raw = await datasets.exportBytes(key);
        out.push({ key, bytes: raw instanceof Uint8Array ? raw : new Uint8Array(raw), name: String(meta.name || key), uri: addressOf(meta), version: when ? when.slice(0, 16).replace('T', ' ') : null, date: when ? when.slice(0, 10) : null });
      }
      return out;
    }

    /**
     * The types of a model taken from a library of the workspace that has changed since (the check of fas 4): each type whose origin
     * names a library by its name and a version, when a model of that name holds a type of the same GlobalId and its version now is
     * another. Each with the library's id, for update_type, and both versions. A library that is not in the workspace is left out.
     * @param {string} currentId
     * @returns {Promise<Array<{guid: string, name: string|null, ifcClass: string, library: string, libraryName: string, was: string, now: string}>>}
     */
    async function stale(currentId) {
      const taken = (await typesOf(currentId)).filter((x) => x.origin && x.origin.version);
      if (!taken.length) return [];
      const libs = await libraries(currentId);
      const out = [];
      for (const x of taken) {
        for (const lib of libs.filter((l) => l.name === x.origin.library)) {
          const when = versionOf(await datasets.get(lib.id).catch(() => null));
          const now = when ? when.slice(0, 16).replace('T', ' ') : null;
          if (!now || now === x.origin.version) continue;
          if (!(await typesOf(lib.id)).some((y) => y.guid === x.guid)) continue;
          out.push({ guid: x.guid, name: x.name, ifcClass: x.ifcClass, library: lib.id, libraryName: lib.name, was: x.origin.version, now });
          break;
        }
      }
      return out;
    }

    return { libraries, typesOf, shapesOf, typeIn, forChanges, addressOf, stale, kindOf, nameOf };
  });
})();
