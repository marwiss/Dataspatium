// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Recipe steps on building models with IfcOpenShell (dataset kind "model", IFC): `ifc_python` runs `def step(model): ...`
 * on the model, `ifc_apply_table` writes a table's values (attributes and "Set.Property" columns, matched on GlobalId)
 * into it. Python does the work in `prepare`, before the operation's savepoint (data/python-bridge, with IfcOpenShell
 * fetched as a component after consent); `apply` makes the written IFC the dataset's content (data/model.replaceOriginal),
 * so the step is logged, undoable and replayable like any other, and the original file in `_files` is always the
 * current version of the model. The dataset is never changed by Python directly. `ifc_changeset` is the approved change set of
 * Ändra med AI (ai/write-tools), applied by the wheel's _ifc_changeset with the schema check; `previewChangeset` runs it on a copy.
 * `ifc_party` writes the model's responsible party from its form the same way (set_responsible_party). `ifc_edited` takes in a file
 * saved in FreeCAD or Blender with Bonsai (data/ifc-edit), held like the CDE's stored version: undoable, in the history but not the recipe.
 * `topologyOf` reads the building's topology (rooms, neighbours, external walls with their facing, open wall ends) from the model;
 * `classSearch` finds the IFC class for a thing and `classReportOf` reports the model's class faults (decision B-57.2).
 * `basicsOf` reads the model's basic requirements (the card Grunduppgifter). The preview tries buildingSMART's rules, and with an
 * IDS file (analysis/ids-presets) its requirements; the approved step also the schema's EXPRESS rules: a change set that breaks
 * one the base kept is refused. `stepsSinceFetch` reads which of these steps changed a model since it came from its CDE, and
 * `proposalBetween` what changed from the base version's file, in Dataregium's change proposal form (decision F123 a).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-ops', ['data/operations', 'data/datasets', 'data/model', 'data/comments', 'data/type-library'], (ops, datasets, model, comments, typeLibrary) => {
    /** The Python bridge, loaded with the group 'engines' (src/boot.js) by the first step that needs it. */
    const bridge = () => D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
    const lines = (prefix, text) => String(text).split('\n').map((l) => prefix + l);

    /** The model dataset of the operation (IFC, not DXF). */
    async function modelOf(ctx) {
      const meta = ctx.datasetId ? await datasets.get(ctx.datasetId) : null;
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      return meta;
    }
    const fileNameOf = (meta, info) => String((info && info.file) || (meta.model && meta.model.file) || (meta.name + '.ifc'));

    /** Make the IFC written by Python the dataset's content. */
    async function take(ctx) {
      const job = ctx._ifc;
      ctx._ifc = null;
      if (!job) throw new Error(D.t('op.err.step.noresult'));
      const facts = await model.replaceOriginal(ctx, job.bytes, job.fileName);
      return { rows: Number(facts.elements || facts.rows) || 0, entities: Number(facts.entities) || 0, changed: Number(job.info && job.info.changed) || 0 };
    }

    /** `def step(model): ...` with IfcOpenShell on the whole model; the changed model becomes a new version of the dataset. */
    const python = ops.define({
      id: 'ifc_python', group: 'model', manualPreview: true,
      params: [{ name: 'code', type: 'code', language: 'python', required: true }],
      async prepare(ctx, p) {
        const meta = await modelOf(ctx);
        const res = await (await bridge()).runIfcStep(String(p.code), await ctx.engine.export(), { name: meta.name, ask: ctx.ask });
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info) };
      },
      apply: (ctx) => take(ctx),
      /** Runs the code on the model and tells what came out, without touching the dataset. */
      async preview(ctx, p) {
        const meta = await modelOf(ctx);
        const res = await (await bridge()).runIfcStep(String(p.code), await ctx.engine.export(), { name: meta.name, ask: ctx.ask });
        const info = res.info || {};
        return { rows: Number(info.elements) || 0, log: res.log, note: D.t('op.ifc_python.preview', { elements: Number(info.elements) || 0, entities: Number(info.entities) || 0, kb: Math.round(res.bytes.byteLength / 1024) }) };
      },
      toSQL: (p) => ['-- ' + D.t('op.ifc.code.note')].concat(lines('-- ', p.code)),
      toR: (p) => ['# ' + D.t('op.ifc.code.note')].concat(lines('# ', p.code)).join('\n'),
    });

    /** A table's values into the model: attributes and "Set.Property" columns, rows matched on the key column (GlobalId). */
    const applyTable = ops.define({
      id: 'ifc_apply_table', group: 'model', manualPreview: true,
      params: [{ name: 'table', type: 'dataset', kinds: ['table'], required: true }, { name: 'key', type: 'text', default: 'guid' }],
      async prepare(ctx, p) {
        const meta = await modelOf(ctx);
        if (!(await datasets.get(p.table))) throw new Error(D.t('op.err.ifc.notable'));
        const res = await (await bridge()).runIfcApply(await ctx.engine.export(), await datasets.exportBytes(p.table), String(p.key || 'guid'), { ask: ctx.ask });
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info) };
      },
      apply: (ctx) => take(ctx),
      async preview(ctx, p) {
        await modelOf(ctx);
        if (!(await datasets.get(p.table))) throw new Error(D.t('op.err.ifc.notable'));
        const res = await (await bridge()).runIfcApply(await ctx.engine.export(), await datasets.exportBytes(p.table), String(p.key || 'guid'), { ask: ctx.ask });
        const info = res.info || {};
        return { rows: Number(info.changed) || 0, log: res.log, note: D.t('op.ifc_apply_table.preview', { changed: Number(info.changed) || 0, rows: Number(info.rows) || 0 }) };
      },
      toSQL: (p) => ['-- ' + D.t('op.ifc_apply_table.code', { table: p.table, key: p.key || 'guid' })],
      toR: (p) => '# ' + D.t('op.ifc_apply_table.code', { table: p.table, key: p.key || 'guid' }),
    });

    const parseChanges = (text) => { const ops = typeof text === 'string' ? JSON.parse(text) : text; if (!Array.isArray(ops)) throw new Error(D.t('op.err.step.noresult')); return ops; };
    /** The approved change set of Ändra med AI: the wheel applies it, the written IFC becomes the model's new version (undoable). */
    const changeset = ops.define({
      id: 'ifc_changeset', group: 'model', manualPreview: true,
      // changeset_id: the change set's own id, from which the wheel derives the GlobalIds (ai/write-tools); a step without one, as
      // before it, gets random GlobalIds.
      params: [{ name: 'changes', type: 'text', required: true }, { name: 'provenance', type: 'text' }, { name: 'changeset_id', type: 'text' }],
      async prepare(ctx, p) {
        const meta = await modelOf(ctx);
        const changes = parseChanges(p.changes);
        const res = await (await bridge()).runIfcChangeset(changes, await ctx.engine.export(), { name: meta.name, express: true, ask: ctx.ask, changesetId: p.changeset_id || null, libraries: await typeLibrary.forChanges(changes) });
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info) };
      },
      // The refusal in apply, whose failure rolls the step back and takes it off the undo stack.
      async apply(ctx) { const info = (ctx._ifc && ctx._ifc.info) || {}; refuseExpress(info); const out = await take(ctx); return Object.assign(out, { report: info, created: (info.created || []).length, deleted: (info.deleted || []).length }); },
      toSQL: (p) => ['-- ' + D.t('op.ifc_changeset.note')].concat(lines('-- ', p.changes)),
      toR: (p) => ['# ' + D.t('op.ifc_changeset.note')].concat(lines('# ', p.changes)).join('\n'),
    });
    /**
     * The model's responsible party from its own form (ui/bearbeta/party): the operation set_responsible_party (ai/write-tools partyOp,
     * as JSON, so that a contact person's '' that removes it stays) through the wheel like a change set, a step of its own in the recipe.
     */
    const party = ops.define({
      id: 'ifc_party', group: 'model', manualPreview: true,
      params: [{ name: 'party', type: 'text', required: true }],
      async prepare(ctx, p) {
        const meta = await modelOf(ctx);
        const op = Object.assign(typeof p.party === 'string' ? JSON.parse(p.party) : p.party, { tool: 'set_responsible_party' });
        const res = await (await bridge()).runIfcChangeset([op], await ctx.engine.export(), { name: meta.name, express: true, ask: ctx.ask });
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info) };
      },
      async apply(ctx) { refuseExpress((ctx._ifc && ctx._ifc.info) || {}); return take(ctx); },
      toSQL: () => ['-- ' + D.t('op.ifc_party.note')],
      toR: () => '# ' + D.t('op.ifc_party.note'),
    });
    /** Files held for the next `ifc_stored` step on a dataset, by dataset id. */
    const held = new Map();
    /**
     * Hold the stored version of a model's CDE document for the next `ifc_stored` step on the dataset (api/families/opencde.adoptStored),
     * or the app's own merge of the model with a newer version (data/ifc-merge.adopt), whose `renumbered` pairs [old id, new id] move
     * the comments on those elements in the same step.
     * @param {string} datasetId @param {Uint8Array} bytes @param {string} fileName @param {{renumbered?: number[][]}} [extra]
     */
    function hold(datasetId, bytes, fileName, extra = {}) { held.set(datasetId, { bytes, info: null, fileName, renumbered: Array.isArray(extra.renumbered) ? extra.renumbered : [] }); }
    /**
     * The version a CDE stored becomes the model, when it is not the file that went up (Dataregium moved reused ids above the
     * document's history), and so does the app's own merge with a newer version. Undoable, in the history but never in a recipe (its
     * file comes from the server or the merge, not from the step), and hidden from the assistant's operations. Comments on elements
     * whose ids the merge moved follow them (data/comments.moveElements), so that an undo takes them back with the model.
     */
    const stored = ops.define({
      id: 'ifc_stored', group: 'model', manualPreview: true, internal: true,
      params: [{ name: 'version', type: 'number' }, { name: 'renumbered', type: 'number' }],
      async prepare(ctx) {
        await modelOf(ctx);
        const job = held.get(ctx.datasetId);
        held.delete(ctx.datasetId);
        if (!job) throw new Error(D.t('op.err.ifc_stored.nofile'));
        ctx._ifc = job;
      },
      async apply(ctx) {
        const pairs = (ctx._ifc && ctx._ifc.renumbered) || [];
        const out = await take(ctx);
        if (pairs.length) out.moved = await comments.moveElements(ctx.engine, pairs);
        return out;
      },
      toSQL: () => ['-- ' + D.t('op.ifc_stored.note')],
      toR: () => '# ' + D.t('op.ifc_stored.note'),
    });
    /**
     * A file saved in another program on the computer (FreeCAD or Blender with Bonsai, through the bridge; data/ifc-edit) becomes the
     * model. Like `ifc_stored` its file is held for the step, so it is undoable and in the history but never in a recipe, and hidden
     * from the assistant's operations; unlike it, it is a change of the model's own, which a proposal to the CDE carries.
     */
    const edited = ops.define({
      id: 'ifc_edited', group: 'model', manualPreview: true, internal: true,
      params: [{ name: 'app', type: 'text' }, { name: 'saves', type: 'number' }],
      async prepare(ctx) {
        await modelOf(ctx);
        const job = held.get(ctx.datasetId);
        held.delete(ctx.datasetId);
        if (!job) throw new Error(D.t('op.err.ifc_edited.nofile'));
        ctx._ifc = job;
      },
      apply: (ctx) => take(ctx),
      toSQL: () => ['-- ' + D.t('op.ifc_edited.note')],
      toR: () => '# ' + D.t('op.ifc_edited.note'),
    });
    /**
     * The approved step refuses a change set that breaks the schema's EXPRESS rules where the base kept them (the wheel's `express`
     * report; only new errors count), naming the first rules, so that the person can ask the AI to mend it. @param {any} info
     */
    function refuseExpress(info) {
      const ex = info && info.express;
      if (!ex || !(Number(ex.errors) > 0)) return;
      const rules = Array.from(new Set((info.findings || []).filter((f) => f && f.kind === 'express').map((f) => String(f.rule || f.message || '')))).slice(0, 3);
      throw new Error(D.t('op.err.ifc_changeset.express', { n: Number(ex.errors), rules: rules.join(', ') }));
    }
    /**
     * A change set applied to a copy of the model, for the preview: the candidate IFC and the wheel's report (created, changed,
     * deleted, findings with buildingSMART's rules, errors; with `ids`, the specifications of that IDS file that fail). The dataset
     * is untouched.
     * @param {string} datasetId @param {any[]} changes @param {{ids?: {name: string, text: string}|null, changesetId?: string|null}} [options]
     *   `changesetId`: the change set's id, so that the preview gives the GlobalIds the approval will
     * @returns {Promise<{bytes: Uint8Array, report: any, log: any[]}>}
     */
    async function previewChangeset(datasetId, changes, options = {}) {
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const handle = await datasets.ensureOpen(datasetId);
      const steps = parseChanges(changes);
      const res = await (await bridge()).runIfcChangeset(steps, await handle.engine.export(), Object.assign({ name: meta.name, libraries: await typeLibrary.forChanges(steps) }, options && options.ids ? { ids: options.ids } : {}, options && options.changesetId ? { changesetId: options.changesetId } : {}));
      return { bytes: res.bytes, report: res.info || {}, log: res.log || [] };
    }
    /**
     * The building's topology (decision F46 a) for the read tool get_topology and the card Topologi in Kontrollera: per storey the
     * rooms, which rooms border which, the external walls with the façade they face and the open wall ends. Like the preview it
     * starts Python when it is not running, so only the person's action may call it while Python is idle. The dataset is untouched.
     * @param {string} datasetId @returns {Promise<any[]>} one entry per storey (python/dataspatium.py `_ifc_topology`)
     */
    async function topologyOf(datasetId) {
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const handle = await datasets.ensureOpen(datasetId);
      const out = await (await bridge()).runIfcTopology(await handle.engine.export());
      return Array.isArray(out) ? out : [];
    }
    /** The model dataset an IFC tool reads (IFC, not DXF), or the error the person can act on. @param {string} datasetId */
    async function modelMeta(datasetId) {
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      return meta;
    }
    /**
     * The IFC classes for a thing named in English IFC words, in the model's schema (decision B-57.2; python/ `_ifc_class_search`):
     * per hit the class, its matching PredefinedTypes with their docs, a description, spec_url and the type class. Like the preview it
     * starts Python when it is not running, so only the person's action may call it while Python is idle.
     * @param {string} datasetId @param {string} query @param {number} [limit] @returns {Promise<any[]>}
     */
    async function classSearch(datasetId, query, limit) {
      const meta = await modelMeta(datasetId);
      const out = await (await bridge()).runIfcClassSearch(String((meta.model && meta.model.schema) || 'IFC4'), String(query || ''), limit);
      return Array.isArray(out) ? out : [];
    }
    /**
     * The model's class report (decision B-57.2; python/ `_ifc_class_report`): counts and examples of proxies, USERDEFINED without a
     * name, untyped elements, type and occurrence conflicts (OJT001) and elements outside the spatial structure (SPS007). Python
     * starts as for classSearch. @param {string} datasetId @returns {Promise<any>}
     */
    async function classReportOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcClassReport(await handle.engine.export())) || {};
    }
    /**
     * What the model writes in a way of its own where IFC has a place (the card Native IFC; python/ `_ifc_native_report`): per check
     * its count and examples, and the steps of the catalogue that write it IFC's way. Python starts as for classSearch.
     * @param {string} datasetId @returns {Promise<any>}
     */
    async function nativeReportOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcNativeReport(await handle.engine.export())) || {};
    }
    /**
     * The model's basic requirements (the card Grunduppgifter; python/ `_ifc_basics`): per check its status, facts and faults with
     * examples. Python starts as for classSearch. @param {string} datasetId @returns {Promise<any>}
     */
    async function basicsOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcBasics(await handle.engine.export())) || {};
    }
    /**
     * The model's phases and statuses (the panel Faser; python/ `_ifc_phases_file`, the core's phase_facts): {schedules, phases,
     * elements}, the ids GlobalIds. Python starts as for basicsOf; the dataset is untouched.
     * @param {string} datasetId @returns {Promise<{schedules: any[], phases: any[], elements: Record<string, any>}>}
     */
    async function phasesOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcPhases(await handle.engine.export())) || { schedules: [], phases: [], elements: {} };
    }
    /**
     * What the rule library measures in the model (data/rule-library, the card Regler med paragraf; the wheel's
     * `_ifc_rule_measures`): the ramp flights' slopes and clear widths, the doors' widths and heights, the buildings, the lifts and
     * the stairs' headroom, risers and handrails, in metres. Python starts as for basicsOf; the dataset is untouched.
     * @param {string} datasetId @returns {Promise<{ramps: any[], doors: any[], buildings?: any[], lifts?: any[], stairs?: any[]}>}
     */
    async function ruleMeasuresOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcRuleMeasures(await handle.engine.export())) || { ramps: [], doors: [], buildings: [], lifts: [], stairs: [] };
    }
    /**
     * The measures edit_element reads of elements, for the read tool get_parameters (python/ `_ChangeSet.parameters`): per element
     * its kind and a wall's start, end, thickness, height and type, a slab's outline, thickness and type, an opening's offset, width,
     * height and sill, a roof's shape, pitch, overhang and base. Python starts as for classSearch; the dataset is untouched.
     * @param {string} datasetId @param {Array<number|string>} ids STEP ids or GlobalIds @returns {Promise<any[]>}
     */
    async function parametersOf(datasetId, ids) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      const out = await (await bridge()).runIfcParameters(await handle.engine.export(), ids);
      return Array.isArray(out) ? out : [];
    }
    /**
     * What the inspector's Ändra (phase 3 a) needs of one element, read from the model's file (python/ `_ifc_edit_file`): what
     * edit_element reads of it (as parametersOf), the model's types it may take (a wall's or a slab's: id, guid and name) and the
     * property set templates of IfcOpenShell for its class, the common set first; the model's storeys by elevation, the element's
     * storey and its material (for assign); its classes, its materials' and its profiles' names and classes (core 1.8.0 and 1.22.0), the model's classification systems and its type (for set_classification,
     * phase 3 b); a typed door's or window's lining and panels (fill, core 1.12.0, for edit_fill_type); its own PredefinedType and
     * ObjectType (predefined, objectType, for change_class). Python starts as for classSearch; the dataset is untouched.
     * @param {string} datasetId @param {number|string} id a STEP id or a GlobalId
     * @returns {Promise<{parameters: any, types: Array<{id: number, guid: string, name: string|null}>, templates: any[], storeys: string[], storey: string|null, material: any, classes: Array<{system: string|null, edition: string|null, code: string|null, name: string|null, from_type: boolean}>, materialClasses: {materials: string[], classes: Array<{material: string, system: string|null, edition: string|null, code: string|null, name: string|null}>}, profileClasses: {profiles: string[], classes: Array<{profile: string, system: string|null, edition: string|null, code: string|null, name: string|null}>}, systems: Array<{name: string, edition: string|null}>, typed: {id: number, name: string|null, ifc_class: string}|null, fill: any, predefined: string|null, objectType: string|null, description: string|null, tag: string|null, taggable: boolean}>}
     */
    async function editInfoOf(datasetId, id) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      const out = (await (await bridge()).runIfcEdit(await handle.engine.export(), id)) || {};
      const list = (x) => (Array.isArray(x) ? x : []);
      return { parameters: out.parameters || {}, types: list(out.types), templates: list(out.templates), storeys: list(out.storeys), storey: out.storey || null, material: out.material || null,
        classes: list(out.classes), materialClasses: { materials: list(out.material_classes && out.material_classes.materials), classes: list(out.material_classes && out.material_classes.classes) },
        profileClasses: { profiles: list(out.profile_classes && out.profile_classes.profiles), classes: list(out.profile_classes && out.profile_classes.classes) },
        predefined: out.predefined || null, objectType: out.object_type || null, description: out.description || null, tag: out.tag || null, taggable: !!out.taggable,
        systems: list(out.systems), typed: out.typed || null, fill: out.fill || null };
    }
    /**
     * The steps that change a model's file (ifc_stored, the server's own version, is not one); ifc_edited, a file saved in another
     * program, is logged as a refresh, since it is in no recipe.
     */
    const MODEL_STEPS = ['ifc_apply_table', 'ifc_python', 'ifc_changeset', 'ifc_party', 'ifc_edited'];
    /**
     * The model's own steps since it was fetched from its CDE (`source.cde.fetchedAt`; the whole log without it): the steps on the
     * model in the dataset's log after that, each id once in order, their descriptions, and the AI model of an approved change
     * set's provenance (null without one). Read from the log only; nothing is asked of Python or the server.
     * @param {string} datasetId @returns {Promise<{steps: string[], descriptions: string[], aiModel: string|null}>}
     */
    async function stepsSinceFetch(datasetId) {
      const meta = await datasets.get(datasetId);
      const since = String((meta && meta.source && meta.source.cde && meta.source.cde.fetchedAt) || '');
      const out = { steps: [], descriptions: [], aiModel: null };
      for (const e of await datasets.log(datasetId)) {
        const op = e.details && (e.action === 'op' || (e.action === 'refresh' && e.details.op === 'ifc_edited')) ? e.details.op : null;
        if (!MODEL_STEPS.includes(op) || (since && String(e.ts) <= since)) continue;
        if (!out.steps.includes(op)) out.steps.push(op);
        if (e.details.description) out.descriptions.push(String(e.details.description));
        if (op === 'ifc_changeset') { try { const p = JSON.parse(String((e.details.params && e.details.params.provenance) || '{}')); if (p && p.model) out.aiModel = String(p.model).slice(0, 200); } catch (_err) { /* no provenance */ } }
      }
      return out;
    }
    /**
     * What changed from a model's base version (the file the server keeps of the version it was fetched as) to its current file, in
     * Dataregium's change proposal form (python/ `_ifc_proposal_between`). Python starts as for classSearch; the dataset is untouched.
     * @param {string} datasetId @param {Uint8Array} baseBytes
     * @returns {Promise<{changes: any[], truncated: boolean, instances: number, unexpressed: {created: number, deleted: number, relations: number, geometry: number}}>}
     */
    async function proposalBetween(datasetId, baseBytes) {
      await modelMeta(datasetId);
      const own = await model.original(datasetId);
      if (!own) throw new Error(D.t('op.err.ifc.notmodel'));
      const out = (await (await bridge()).runIfcProposal(baseBytes, own.bytes)) || {};
      const un = out.unexpressed || {};
      return { changes: Array.isArray(out.changes) ? out.changes : [], truncated: !!out.truncated, instances: Number(out.instances) || 0,
        unexpressed: { created: Number(un.created) || 0, deleted: Number(un.deleted) || 0, relations: Number(un.relations) || 0, geometry: Number(un.geometry) || 0 } };
    }
    return { python, applyTable, changeset, party, stored, edited, hold, previewChangeset, topologyOf, classSearch, classReportOf, nativeReportOf, parametersOf, editInfoOf, basicsOf, ruleMeasuresOf, phasesOf, refuseExpress, stepsSinceFetch, proposalBetween, MODEL_STEPS, IDS: ['ifc_apply_table', 'ifc_python'] };
  });
})();
