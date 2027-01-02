// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Libraries of types (fas 4, F509 a): the IFC models of the workspace whose files hold types, such as an organisation's or a
 * project's library (an IfcProjectLibrary of types) or another model. A step of append_type or update_type (ifc-model-ops 1.10.0),
 * or of lift_type (1.11.0, which takes a type of another model into a library), names its library by the dataset's id; the wheel gets the library's file with its name, address and version, which the core writes
 * as the type's origin (an IfcLibraryReference). The types are read from the library's own file by data/ifc-step's worker; nothing is
 * fetched. `nameOf` gives ai/write-tools a library's name, so that a step is described by it. `stale` lists a model's types whose
 * library has changed since they were taken, from the origin the core wrote (the library's name and version). `factsOf` is what a
 * library's file says of itself (P-3059): its version is then the origin's, since the server's number is another on the next server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-library', ['data/datasets', 'data/model', 'data/ifc-step', 'data/credit'], (datasets, model, step, credit) => {
    /** A library's types per dataset, kept while its content is the same (datasets.version). */
    const cache = new Map();
    /** The names of the models seen as libraries, for the description of a step (nameOf). */
    const names = new Map();
    /** The server's libraries listed for a model fetched from it, by their ids: what they are, where and from which model. */
    const remote = new Map();
    /** The server's libraries' files fetched this session, by id and version. */
    const remoteFiles = new Map();
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    /** A library's name as the person knows it, when it has been listed or used; else its id. @param {string} id */
    const nameOf = (id) => names.get(String(id)) || String(id);
    /** A model taken as a library before it was listed as one, by its name (Kopiera till annan modell, G578). @param {string} id @param {string} name */
    const learn = (id, name) => { if (name) names.set(String(id), String(name)); };
    /** The define_type kind of a type class (write-tools TYPE_CLASS the other way); a slab type of the roof is a roof. */
    const KIND = { IfcWallType: 'wall', IfcWallStandardCase: 'wall', IfcSlabType: 'slab', IfcCoveringType: 'covering', IfcColumnType: 'column', IfcBeamType: 'beam',
      IfcFootingType: 'footing', IfcRailingType: 'railing', IfcDoorType: 'door', IfcDoorStyle: 'door', IfcWindowType: 'window', IfcWindowStyle: 'window', IfcCurtainWallType: 'curtain_wall',
      IfcMemberType: 'member', IfcPipeSegmentType: 'pipe_segment', IfcPipeFittingType: 'pipe_fitting', IfcDuctSegmentType: 'duct_segment', IfcDuctFittingType: 'duct_fitting',
      IfcCableCarrierSegmentType: 'cable_carrier_segment', IfcCableCarrierFittingType: 'cable_carrier_fitting', IfcCableSegmentType: 'cable_segment', IfcCableFittingType: 'cable_fitting', IfcJunctionBoxType: 'junction_box' };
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

    /** The IFC models of the workspace other than the model itself, by name: what an element or a flat can be copied from (append_element, append_flat). @param {string} [currentId] */
    async function models(currentId) {
      const out = (await datasets.list()).filter((r) => r && r.id !== currentId && r.model && r.model.format === 'ifc').map((r) => ({ id: String(r.id), name: String(r.name || r.id) }));
      for (const x of out) names.set(x.id, x.name);
      return out.sort((a, b) => collator.compare(a.name, b.name));
    }

    /**
     * The server a model was fetched from (its source's `cde`): the source, the project and the model's container; null for a model
     * of the workspace's own or a source no longer there. @param {string} modelId
     */
    async function serverOf(modelId) {
      const meta = await datasets.get(String(modelId)).catch(() => null);
      const cde = meta && meta.source && meta.source.cde;
      if (!cde || !cde.connectorId || !cde.projectId) return null;
      // OpenCDE is in the group cde, which Bearbeta does not load (a model from a server opened after a reload).
      const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
      const connectors = D.require('api/connectors');
      const connector = await connectors.get(cde.connectorId);
      if (!connector || !opencde.isOpenCde(connector)) return null;
      return { connector, project: String(cde.projectId), container: cde.documentId ? String(cde.documentId) : null };
    }
    /**
     * The type libraries on the server a model was fetched from (SA-346): the file's, its team's and the project's, each with its
     * id (the key append_type gives the server), name, level, version and count; null when the model is not from a server with
     * them, or the user is not signed in there. Asked of the server only on the person's action (the panel's button, the AI's tool),
     * under the consent for its host.
     * @param {string} modelId
     * @returns {Promise<Array<{id: string, name: string, count: number|null, level: string, version: any, server: true}>|null>}
     */
    async function serverLibraries(modelId) {
      const where = await serverOf(modelId);
      if (!where) return null;
      const opencde = D.require('api/families/opencde');
      if (!opencde.signedIn(where.connector)) return null;
      const items = await opencde.typeLibraries(where.connector, where.project, where.container);
      if (!items) return null;
      return items.map((x) => {
        const id = String(x.id);
        const entry = { id, name: String(x.name || id), count: Number.isFinite(Number(x.types)) ? Number(x.types) : null, level: String(x.level || ''), version: x.version === undefined ? null : x.version, server: /** @type {true} */ (true) };
        remote.set(id, Object.assign({}, where, { documentId: x.document_id ? String(x.document_id) : null, entry: x, name: entry.name, version: entry.version, level: entry.level }));
        names.set(id, entry.name);
        return entry;
      });
    }
    /** The version of a library of the server as it was listed, for what is kept per version. @param {string} id */
    const remoteVersion = (id) => { const r = remote.get(String(id)); return r ? String(r.version) : null; };
    /** Whether a key names a library of the server listed this session. @param {string} id */
    const isRemote = (id) => remote.has(String(id));
    /** A library of the server's file, fetched once per version this session. @param {string} id @returns {Promise<Uint8Array|null>} */
    async function remoteFile(id) {
      const r = remote.get(String(id));
      // The entry's own address (Dataregium since its libraries on every level), else the latest version of its document.
      const linked = !!(r && r.entry && r.entry.links && r.entry.links.file);
      if (!r || (!linked && !r.documentId)) return null;
      const key = `${id}|${r.version}`;
      if (!remoteFiles.has(key)) {
        const opencde = D.require('api/families/opencde');
        if (linked) remoteFiles.set(key, await opencde.typeLibraryFile(r.connector, r.entry));
        else {
          const file = await opencde.latestFile(r.connector, r.documentId);
          remoteFiles.set(key, file ? new Uint8Array(await file.arrayBuffer()) : null);
        }
      }
      return remoteFiles.get(key);
    }

    /** The server's pictures of types, fetched once per library version and type this session. */
    const previews = new Map();
    /**
     * A server library's type as the server draws it (binary glTF, SA-362), or null when the type has no picture there or the library
     * is not the server's. @param {string} id @param {string} guid @returns {Promise<Uint8Array|null>}
     */
    async function previewOf(id, guid) {
      id = String(id);
      const r = remote.get(id);
      if (!r) return null;
      const type = (await typesOf(id)).find((x) => x.guid === guid);
      if (!type || !type.preview) return null;
      const key = `${id}|${r.version}|${guid}`;
      if (!previews.has(key)) previews.set(key, D.require('api/families/opencde').typePreview(r.connector, type.preview).catch((err) => { previews.delete(key); throw err; }));
      return previews.get(key);
    }

    /**
     * A library's types, read from its file, by class and name; each with its define_type kind when the modelling tools have one.
     * @param {string} id
     * @returns {Promise<Array<{guid: string, name: string|null, ifcClass: string, predefinedType: string|null, description: string|null, kind: string|null, origin: {library: string, version: string|null}|null}>>}
     */
    async function typesOf(id) {
      id = String(id);
      if (isRemote(id)) {
        const r = remote.get(id);
        const kept = cache.get(id);
        if (kept && kept.stamp === `remote|${r.version}`) return kept.types;
        const got = await D.require('api/families/opencde').typeLibraryTypes(r.connector, r.project, id, r.container);
        const types = got.types.map((x) => ({ guid: String(x.guid), name: x.name == null ? null : String(x.name), ifcClass: String(x.ifc_class || ''), predefinedType: x.predefined_type == null ? null : String(x.predefined_type),
          description: x.description == null ? null : String(x.description), origin: null,
          // The server's picture of the type (SA-362): null when the type has no shape, and the file is drawn as before.
          preview: x.preview && typeof x.preview.gltf_url === 'string' && x.preview.gltf_url ? x.preview.gltf_url : null }))
          .map((x) => Object.assign(x, { kind: kindOf(x) }))
          .sort((a, b) => collator.compare(a.ifcClass, b.ifcClass) || collator.compare(a.name || '', b.name || ''));
        cache.set(id, { stamp: `remote|${r.version}`, types, shape: null, facts: null });
        return types;
      }
      const stamp = await datasets.version(id);
      const kept = cache.get(id);
      if (kept && kept.stamp === stamp) return kept.types;
      const file = await model.original(id);
      const got = file ? await step.types(file.bytes) : null;
      const types = ((got && got.types) || []).map((x) => Object.assign({}, x, { kind: kindOf(x) }))
        .sort((a, b) => collator.compare(a.ifcClass, b.ifcClass) || collator.compare(a.name || '', b.name || ''));
      cache.set(id, { stamp, types, shape: (got && got.shape) || null, facts: (got && got.libraries) || null });
      return types;
    }

    /**
     * A library's types with what their pictures are made of (data/type-shapes): each type's RepresentationMaps and layers, and the
     * file's schema, highest STEP id, length unit and Body context.
     * @param {string} id
     * @returns {Promise<{types: any[], shape: {schema: string, maxId: number, metres: number, context: number|null}}>}
     */
    async function shapesOf(id) {
      if (isRemote(id)) {
        const bytes = await remoteFile(id);
        const got = bytes ? await step.types(bytes) : null;
        const types = ((got && got.types) || []).map((x) => Object.assign({}, x, { kind: kindOf(x) }));
        return { types, shape: (got && got.shape) || { schema: '', maxId: 0, metres: 1, context: null } };
      }
      const types = await typesOf(id);
      const kept = cache.get(String(id));
      return { types, shape: (kept && kept.shape) || { schema: '', maxId: 0, metres: 1, context: null } };
    }
    /** The schema of a file whose types are read (typesOf); '' before, and for a library of the server's. @param {string} id @returns {string} */
    const schemaOf = (id) => { const kept = cache.get(String(id)); return (kept && kept.shape && kept.shape.schema) || ''; };
    /**
     * What a library's file says of itself, a row for each library in it (ifc-model-ops read_library_information, read without Python). All of it is the file's own claim.
     * @param {string} id @returns {Promise<any[]>}
     */
    async function factsOf(id) {
      if (isRemote(id)) { const bytes = await remoteFile(id); return (bytes && (await step.types(bytes)).libraries) || []; }
      await typesOf(id); const kept = cache.get(String(id)); return (kept && kept.facts) || [];
    }
    /** What the file says when it says it once, else null. @param {any[]} facts */
    const once = (facts) => (facts.length === 1 ? facts[0] : null);
    /** The version a library has now, as a type's origin has it: its file's own, else when the dataset last changed. @param {any} meta @param {any} own */
    const nowOf = (meta, own) => { const when = versionOf(meta); return (own && own.version) || (when ? when.slice(0, 16).replace('T', ' ') : null); };
    /**
     * A library's file: a model of the workspace's original, or a library of the server's latest version (fetched once a session).
     * @param {string} id @returns {Promise<Uint8Array|null>}
     */
    async function fileOf(id) {
      if (isRemote(id)) return remoteFile(id);
      const file = await model.original(String(id));
      return file ? file.bytes : null;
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

    /** An address that a library's file may say, and that others can open: https, without a user name or password (the core's own rule, 1.163.0). */
    const ADDRESS = /^https:\/\/[^\s/?#@\\]+(?:[/?#]\S*)?$/;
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

    /** Whom to credit for a library and its licence, as the core writes them in the origin of a type taken from it; null when its source says nothing. @param {any} meta */
    function termsOf(meta) { const c = credit.of(meta); return c ? [c.attribution, c.license, c.url].filter(Boolean).join(', ') : null; }
    /**
     * The libraries a change set's steps name, as the wheel takes them (data/python-bridge runIfcChangeset's libraries): each with
     * its file and the origin the core writes: the model's name, the address it was read from (addressOf), its version (when it
     * last changed), that day and its terms (data/credit: whom to credit and the licence). A library that
     * is not a dataset of the workspace any more is left out, and the core then says so for its step.
     * @param {any[]} changes @param {(bytes: number) => void} [check] told the size of them all before a file here is read, and as each comes from a server; throws when it is too much
     * @returns {Promise<Array<{key: string, bytes: Uint8Array, name: string, uri: string|null, version: string|null, date: string|null, terms?: string|null}>>}
     */
    async function forChanges(changes, check = () => {}) {
      const keys = Array.from(new Set((changes || []).filter((op) => op && ['append_type', 'update_type', 'lift_type', 'append_element', 'append_flat'].includes(op.tool) && op.library).map((op) => String(op.library))));
      const out = []; let size = 0; const files = D.require('data/dataset-files');
      for (const key of keys) if (!isRemote(key) && await datasets.get(key).catch(() => null)) { const [file] = await files.list(key, 'original'); size += file ? file.size : 0; }
      check(size);
      for (const key of keys) {
        if (isRemote(key)) {
          const r = remote.get(key);
          const bytes = await remoteFile(key).catch((err) => { D.log('type-library', 'the server library not fetched', err); return null; });
          if (bytes) { size += bytes.byteLength; check(size); }
          // What the file says of its version is what the origin says; the core reads it, and the license, when nothing is given here.
          const own = bytes ? once(await factsOf(key).catch(() => [])) : null;
          if (bytes) out.push({ key, bytes, name: r.name, uri: null, version: (own && own.version) || r.version == null ? null : String(r.version), date: null });
          continue;
        }
        const meta = await datasets.get(key).catch(() => null);
        if (!meta) continue;
        const when = versionOf(meta);
        names.set(key, String(meta.name || key));
        const file = await model.original(key); if (!file) continue;
        const own = once(await factsOf(key).catch(() => []));
        out.push({ key, bytes: file.bytes, name: String(meta.name || key), uri: own && ADDRESS.test(own.location || '') ? null : addressOf(meta), version: own && own.version ? null : when ? when.slice(0, 16).replace('T', ' ') : null, date: own && own.version ? null : when ? when.slice(0, 10) : null, terms: own && own.license ? null : termsOf(meta) });
      }
      return out;
    }

    /**
     * The types of a model taken from a library of the workspace that has changed since (the check of fas 4): each type whose origin
     * names a library by its name and a version, when a model of that name holds a type of the same GlobalId and its version now is
     * another. Each with the library's id, for update_type, and both versions. A library that is not in the workspace is left out. Libraries of the
     * same name are told apart by which holds the type; when several do, `others` are the ones beside the first, for the person to choose.
     * @param {string} currentId
     * @returns {Promise<Array<{guid: string, name: string|null, ifcClass: string, library: string, libraryName: string, was: string, now: string, others: Array<{library: string, libraryName: string, now: string}>}>>}
     */
    async function stale(currentId) {
      const taken = (await typesOf(currentId)).filter((x) => x.origin && x.origin.version);
      if (!taken.length) return [];
      const libs = await libraries(currentId);
      const out = [];
      for (const x of taken) {
        const holds = /** @type {Array<{library: string, libraryName: string, now: string}>} */ ([]);
        for (const lib of libs.filter((l) => l.name === x.origin.library)) {
          if (!(await typesOf(lib.id)).some((y) => y.guid === x.guid)) continue;
          const now = nowOf(await datasets.get(lib.id).catch(() => null), once(await factsOf(lib.id))); if (now) holds.push({ library: lib.id, libraryName: lib.name, now });
        }
        if (!holds.length || holds.some((r) => r.now === x.origin.version)) continue;
        out.push(Object.assign({ guid: x.guid, name: x.name, ifcClass: x.ifcClass, was: x.origin.version, others: holds.slice(1) }, holds[0]));
      }
      return out;
    }

    return { ADDRESS, previewOf, libraries, models, serverLibraries, serverOf, isRemote, remoteVersion, typesOf, shapesOf, schemaOf, fileOf, factsOf, typeIn, forChanges, addressOf, stale, kindOf, nameOf, learn };
  });
})();
