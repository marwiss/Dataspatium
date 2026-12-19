// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's drawings as a definition (K7, B-143): which drawings the model has and how each is made, kept in the model dataset's own
 * file (`_meta.drawings`, beside its recipe) and never in the IFC file, which keeps only what describes the building. The format
 * `dataspatium-drawings/1` is a list `drawings`, one sheet each, in order:
 * - `{kind: 'plan', storey, cut, depth}`: the storey cut `cut` m above its floor (1.2), with what lies up to `depth` m below the cut
 *   seen from above (else down to the floor);
 * - `{kind: 'section', id, axis, at, depth}`: an upright cut, 'y' at Y = `at` seen towards +Y or 'x' at X = `at` seen towards −X
 *   (`at` left out: through the middle), with what lies up to `depth` m beyond the cut (else all of it);
 * - `{kind: 'elevation', side}`: the side facing −Y, +X, +Y or −X seen from outside.
 * Each may have `phase` ('' everything; 'demolition' what stands now with what is to be demolished marked; 'new' what will stand
 * with the new marked; after Pset_*Common.Status), `include` (IDS's applicability as analysis/schedule's facets: only the elements
 * it takes), a plan `labels` (the doors' and windows' label: a path of analysis/schedule such as `Tag`, `Name`, `type.Name` or
 * `Pset_DoorCommon.FireRating`), `document` (the Identification of the model's IfcDocumentInformation whose fields fill the title
 * block) and `phases` (B3: the names of the model's phases, IfcTask, whose elements alone it shows, with those of the tasks nested in
 * them; a name the model lacks is passed over). Also read here: the elements' class, Status and material, which the drawings are
 * styled by, the model's documents and its phases.
 * B-147: a drawing written into the model (viz/model-sheets' ifcStepsOf, as IFC holds a drawing) keeps the GlobalId of its
 * IfcAnnotation in `ifc`, and inModel and materialsOf read the model's drawings and materials for the steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-drawings', ['data/datasets', 'analysis/schedule'], (datasets, schedule) => {
    const FORMAT = 'dataspatium-drawings/1';
    const KINDS = ['plan', 'section', 'elevation'];
    const PHASES = ['', 'demolition', 'new'];
    const SIDES = ['-y', '+x', '+y', '-x'];
    /** Pset_*Common.Status (IFC4 PEnum_ElementStatus) as the drawings mark it: new, existing or to be demolished. */
    const STATUS = /DEMOLISH|NEW|TEMPORARY|EXISTING/;
    const num = (v, lo, hi) => { const n = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : Math.min(hi, Math.max(lo, n)); };
    /** An IFC GlobalId, as a drawing written into the model remembers its IfcAnnotation. */
    const GUID = /^[0-9A-Za-z_$]{22}$/;
    /** IfcDocumentStatusEnum, a sheet's Status. */
    const DOCUMENT_STATUSES = ['DRAFT', 'FINALDRAFT', 'FINAL', 'REVISION', 'NOTDEFINED'];
    const str = (v, n = 200) => String(v === null || v === undefined ? '' : v).trim().slice(0, n);

    /** The drawings of a model without a definition: a plan per storey, sections A-A and B-B, the four elevations. @param {string[]} storeys */
    function defaults(storeys) {
      return { format: FORMAT, drawings: [
        ...storeys.map((name) => ({ kind: 'plan', storey: String(name) })),
        { kind: 'section', id: 'A', axis: 'y' }, { kind: 'section', id: 'B', axis: 'x' },
        ...SIDES.map((side) => ({ kind: 'elevation', side })),
      ] };
    }
    /** One drawing checked, with only what it needs; null for one that is not a drawing. Throws on a path or a rule that is wrong. */
    function drawingOf(d) {
      if (!d || typeof d !== 'object' || !KINDS.includes(d.kind)) return null;
      const out = { kind: d.kind };
      if (d.kind === 'plan') { out.storey = str(d.storey); const cut = num(d.cut, 0.1, 20); if (cut !== null) out.cut = cut; }
      if (d.kind === 'section') { out.id = str(d.id, 8) || 'A'; out.axis = d.axis === 'x' ? 'x' : 'y'; const at = num(d.at, -1e6, 1e6); if (at !== null) out.at = at; }
      if (d.kind === 'elevation') out.side = SIDES.includes(d.side) ? d.side : '-y';
      if (d.kind !== 'elevation') { const depth = num(d.depth, 0, 1000); if (depth !== null) out.depth = depth; }
      if (d.phase && PHASES.includes(d.phase)) out.phase = d.phase;
      if (d.kind === 'plan' && str(d.labels)) out.labels = schedule.textOf(schedule.parsePath(str(d.labels)));
      if (Array.isArray(d.include) && d.include.length) out.include = schedule.normalise({ applicability: d.include, columns: [{ path: 'GlobalId' }] }).applicability;
      if (str(d.document)) out.document = str(d.document);
      if (Array.isArray(d.phases)) { const names = [...new Set(d.phases.map((x) => str(x)).filter(Boolean))].slice(0, 50); if (names.length) out.phases = names; }
      if (typeof d.ifc === 'string' && GUID.test(d.ifc)) out.ifc = d.ifc;
      return out;
    }
    /**
     * A definition checked, or the default drawings when it has none. @param {any} def @param {string[]} [storeys] the storeys' names
     * @returns {{format: string, drawings: any[]}}
     */
    function normalise(def, storeys = []) {
      const list = def && Array.isArray(def.drawings) ? def.drawings.map(drawingOf).filter(Boolean) : [];
      return list.length ? { format: FORMAT, drawings: list } : defaults(storeys);
    }
    const storeysOf = (meta) => ((meta && meta.model && Array.isArray(meta.model.storeys)) ? meta.model.storeys : []).map((s) => String(s.name));
    /** A model's definition, or its default drawings. @param {string} id @returns {Promise<{format: string, drawings: any[]}>} */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      return normalise(handle.meta.drawings, storeysOf(handle.meta));
    }
    /** Keep a definition in the model dataset's file. @param {string} id @param {any} def @returns {Promise<any>} the definition kept */
    async function write(id, def) {
      const handle = await datasets.ensureOpen(id);
      const clean = normalise(def, storeysOf(handle.meta));
      handle.meta.drawings = clean;
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['drawings', JSON.stringify(clean)]);
      await datasets.save(id);
      return clean;
    }

    /**
     * The elements' class, Status (NEW, EXISTING, DEMOLISH, TEMPORARY or '') and material, by STEP id.
     * @param {string} id @returns {Promise<Map<number, {cls: string, status: string, material: string}>>}
     */
    async function elementsOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const rows = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const out = new Map();
      for (const r of await rows('select id, typ, material from data')) out.set(Number(r[0]), { cls: String(r[1] || ''), status: '', material: String(r[2] || '') });
      for (const r of await rows("select id, varde from _properties where namn = 'Status' and uppsattning like 'Pset\\_%Common' escape '\\'")) {
        const el = out.get(Number(r[0]));
        const m = STATUS.exec(String(r[1] || '').toUpperCase());
        if (el && m && !el.status) el.status = m[0];
      }
      return out;
    }
    /**
     * The model's documents (IfcDocumentInformation): Identification, Name, Scope, Revision, Status and the latest date, for the title
     * block. Owners and editors are left out: they name people. @param {string} id
     * @returns {Promise<Array<{identification: string, name: string, scope: string, revision: string, status: string, date: string}>>}
     */
    async function documentsOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      let rows = [];
      try { const r = await engine.exec("select attribut from _entities where upper(typ) = 'IFCDOCUMENTINFORMATION' order by id"); rows = r[0] ? r[0].values : []; } catch (_e) { /* no entities */ }
      const text = (v) => { const p = v && typeof v === 'object' ? (v.e !== undefined ? v.e : (v.t !== undefined ? v.v : null)) : v; return typeof p === 'string' || typeof p === 'number' ? String(p) : ''; };
      return rows.map((r) => schedule.argsOf(String(r[0]))).map((a) => ({ identification: text(a[0]), name: text(a[1]), scope: text(a[6]), revision: text(a[7]),
        status: text(a[16]), date: (text(a[11]) || text(a[10])).slice(0, 10) })).filter((d) => d.identification || d.name);
    }

    /** A text attribute of _entities' STEP arguments. */
    const textOf = (v) => { const p = v && typeof v === 'object' ? (v.e !== undefined ? v.e : (v.t !== undefined ? v.v : null)) : v; return typeof p === 'string' || typeof p === 'number' ? String(p) : ''; };
    async function entitiesOf(id, type) {
      const { engine } = await datasets.ensureOpen(id);
      try { const r = await engine.exec('select id, attribut from _entities where upper(typ) = ? order by id', [type]); return (r[0] ? r[0].values : []).map((x) => ({ id: Number(x[0]), args: schedule.argsOf(String(x[1])) })); } catch (_e) { return []; }
    }
    /**
     * The model's drawings as IFC holds them (IfcAnnotation of ObjectType DRAWING): their STEP id, GlobalId and name.
     * @param {string} id @returns {Promise<Array<{id: number, guid: string, name: string}>>}
     */
    async function inModel(id) {
      return (await entitiesOf(id, 'IFCANNOTATION')).filter((x) => textOf(x.args[4]).toUpperCase() === 'DRAWING')
        .map((x) => ({ id: x.id, guid: textOf(x.args[0]), name: textOf(x.args[2]) })).filter((x) => GUID.test(x.guid));
    }
    /**
     * The names of the model's materials (IfcMaterial), each once. A name with UTF-8 read as Latin-1 (a file that does not escape
     * its letters as STEP does) is left out, since the core finds a material by its exact name. @param {string} id @returns {Promise<string[]>}
     */
    async function materialsOf(id) {
      return [...new Set((await entitiesOf(id, 'IFCMATERIAL')).map((x) => textOf(x.args[0])).filter((n) => n && !/[\u00c2\u00c3]/.test(n)))];
    }

    /**
     * The model's phases of the work (IfcTask, as ifc-model-ops' create_phase writes them or another program does) with the elements
     * each operates on: those of its IfcRelAssignsToProcess, those that have it as an output (IfcRelAssignsToProduct, as Bonsai writes
     * them) and those of the tasks nested in it (IfcRelNests), by STEP id. Read from the entity table, without Python.
     * @param {string} id @returns {Promise<Array<{id: number, name: string, identification: string, type: string, ids: number[]}>>}
     */
    async function phasesOf(id) {
      const tasks = await entitiesOf(id, 'IFCTASK');
      if (!tasks.length) return [];
      const ref = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
      const refs = (v) => (Array.isArray(v) ? v.map(ref).filter((x) => x !== null) : []);
      const own = new Map(tasks.map((x) => [x.id, new Set()]));
      for (const r of await entitiesOf(id, 'IFCRELASSIGNSTOPROCESS')) { const set = own.get(ref(r.args[6])); if (set) for (const e of refs(r.args[4])) set.add(e); }
      for (const r of await entitiesOf(id, 'IFCRELASSIGNSTOPRODUCT')) { const e = ref(r.args[6]); if (e !== null) for (const k of refs(r.args[4])) if (own.has(k)) own.get(k).add(e); }
      const nested = new Map();
      for (const r of await entitiesOf(id, 'IFCRELNESTS')) { const k = ref(r.args[4]); if (own.has(k)) nested.set(k, (nested.get(k) || []).concat(refs(r.args[5]).filter((x) => own.has(x)))); }
      const all = (k, seen = new Set()) => { if (seen.has(k)) return; seen.add(k); for (const c of nested.get(k) || []) all(c, seen); return seen; };
      return tasks.map((x) => {
        const ids = new Set();
        for (const k of all(x.id) || []) for (const e of own.get(k) || []) ids.add(e);
        const type = x.args[12];
        return { id: x.id, name: textOf(x.args[2]), identification: textOf(x.args[5]), type: type && type.e ? String(type.e) : '', ids: Array.from(ids) };
      }).filter((x) => x.name);
    }
    /** The elements of the phases named, or null when none of them is in the model (then the drawing shows everything). */
    function phaseIds(phases, names) {
      const chosen = (phases || []).filter((p) => (names || []).includes(p.name));
      return chosen.length ? new Set(chosen.flatMap((p) => p.ids)) : null;
    }

    return { FORMAT, KINDS, PHASES, SIDES, DOCUMENT_STATUSES, defaults, normalise, read, write, elementsOf, documentsOf, inModel, materialsOf, phasesOf, phaseIds };
  });
})();
