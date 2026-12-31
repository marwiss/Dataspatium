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
  D.define('data/ifc-ops', ['data/operations', 'data/datasets', 'data/model', 'data/comments', 'data/type-library', 'data/guid-moves', 'data/change-time', 'data/model-size', 'data/rules-later'], (ops, datasets, model, comments, typeLibrary, guidMoves, changeTime, sizes, rulesLater) => {
    /** The Python bridge, loaded with the group 'engines' (src/boot.js) by the first step that needs it. */
    const bridge = () => D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
    /** The model as Python is given it (data/model). @param {any} engine */
    const whole = (engine) => model.forPython(engine);
    /** The model and the files its steps take from, for a change set: together no more than Python holds, which is known before any is read. @param {any} engine @param {any[]} steps */
    async function parts(engine, steps) {
      const { size } = await model.fileOf(engine); sizes.python(size, sizes.LIMITS.change);
      const libraries = await typeLibrary.forChanges(steps, (/** @type {number} */ beside) => sizes.python(size, sizes.LIMITS.change, beside));
      return { file: await whole(engine), libraries };
    }

    /** The model dataset of the operation (IFC, not DXF). */
    async function modelOf(ctx) {
      const meta = ctx.datasetId ? await datasets.get(ctx.datasetId) : null;
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      return meta;
    }
    const fileNameOf = (meta, info) => String((info && info.file) || (meta.model && meta.model.file) || (meta.name + '.ifc'));

    /** A trial's words, and that the file gets the approved name of IFC 4.3 when it had an earlier one (the wheel's `schema`). @param {string} text @param {any} info */
    const andSchema = (text, info) => (Array.isArray(info.schema) ? text + ' ' + D.t('core.note.schema.named', { was: info.schema[0], now: info.schema[1] }) : text);

    /** Make the IFC written by Python the dataset's content. */
    async function take(ctx) {
      const job = ctx._ifc;
      // A step whose changed rows cannot be told afterwards is done once more, then with the whole file (data/recipes).
      ctx._ifc = job && job.part ? Object.assign({}, job, { part: null }) : null;
      if (!job) throw new Error(D.t('op.err.step.noresult'));
      const facts = await model.replaceOriginal(ctx, job.bytes, job.fileName, job.part).catch((/** @type {any} */ err) => { if (err && err.code === 'part') ctx._ifc = Object.assign({}, job, { part: null }); throw err; });
      // The file that stands there now is the very one that was summed as Python gave it: written whole, or found alike byte by byte (data/model-part).
      if (job.sum) keepSum(ctx.engine, ctx.engine.filed, job.bytes.byteLength, Promise.resolve(job.sum));
      return { rows: Number(facts.elements || facts.rows) || 0, entities: Number(facts.entities) || 0, changed: Number(job.info && job.info.changed) || 0 };
    }

    /** `def step(model): ...` with IfcOpenShell on the whole model; the changed model becomes a new version of the dataset. */
    const python = ops.define({
      id: 'ifc_python', group: 'model', manualPreview: true,
      params: [{ name: 'code', type: 'code', language: 'python', required: true }],
      async prepare(ctx, p) {
        const meta = await modelOf(ctx);
        const res = await (await bridge()).runIfcStep(String(p.code), await whole(ctx.engine), { name: meta.name, ask: ctx.ask });
        ctx.readFrom = res.read;
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info) };
      },
      apply: (ctx) => take(ctx),
      /** Runs the code on the model and tells what came out, without touching the dataset. */
      async preview(ctx, p) {
        const meta = await modelOf(ctx);
        const res = await (await bridge()).runIfcStep(String(p.code), await whole(ctx.engine), { name: meta.name, ask: ctx.ask });
        const info = res.info || {};
        return { rows: Number(info.elements) || 0, log: res.log, note: andSchema(D.t('op.ifc_python.preview', { elements: Number(info.elements) || 0, entities: Number(info.entities) || 0, kb: Math.round(res.bytes.byteLength / 1024) }), info) };
      },
      toSQL: (p) => ['-- ' + D.t('op.ifc.code.note')].concat(ops.remark('-- ', p.code)),
      toR: (p) => ['# ' + D.t('op.ifc.code.note')].concat(ops.remark('# ', p.code)).join('\n'),
    });

    /** A table's values into the model: attributes and "Set.Property" columns, rows matched on the key column (GlobalId). */
    const applyTable = ops.define({
      id: 'ifc_apply_table', group: 'model', manualPreview: true,
      params: [{ name: 'table', type: 'dataset', kinds: ['table'], required: true }, { name: 'key', type: 'text', default: 'guid' }],
      async prepare(ctx, p) {
        const meta = await modelOf(ctx);
        if (!(await datasets.get(p.table))) throw new Error(D.t('op.err.ifc.notable'));
        const res = await (await bridge()).runIfcApply(await whole(ctx.engine), await datasets.exportBytes(p.table), String(p.key || 'guid'), { ask: ctx.ask });
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info) };
      },
      apply: (ctx) => take(ctx),
      async preview(ctx, p) {
        await modelOf(ctx);
        if (!(await datasets.get(p.table))) throw new Error(D.t('op.err.ifc.notable'));
        const res = await (await bridge()).runIfcApply(await whole(ctx.engine), await datasets.exportBytes(p.table), String(p.key || 'guid'), { ask: ctx.ask });
        const info = res.info || {};
        return { rows: Number(info.changed) || 0, log: res.log, note: andSchema(D.t('op.ifc_apply_table.preview', { changed: Number(info.changed) || 0, rows: Number(info.rows) || 0 }), info) };
      },
      toSQL: (p) => [ops.remark('-- ', D.t('op.ifc_apply_table.code', { table: p.table, key: p.key || 'guid' }))],
      toR: (p) => ops.remark('# ', D.t('op.ifc_apply_table.code', { table: p.table, key: p.key || 'guid' })),
    });

    const parseChanges = (text) => { const ops = typeof text === 'string' ? JSON.parse(text) : text; if (!Array.isArray(ops)) throw new Error(D.t('op.err.step.noresult')); return ops; };
    /**
     * What a replayed step named when it was first applied, for the core (1.82.0), which may number and place what it makes otherwise
     * than the version that wrote the recipe: the step's own `written`, or, for a step from before the recipe kept it, what it names in
     * the model it was made in, when that is here. Null outside a replay. `ctx.replay` (data/recipes replayNow) holds the chain: its
     * steps and the one at hand, the version that wrote all steps so far, and the highest STEP id before the first.
     * @param {any} ctx @param {any} p @returns {Promise<{core: string|null, named: any[]|null, kept?: number}|null>}
     */
    async function toldOf(ctx, p) {
      const chain = ctx.replay; if (!chain) return null;
      let own = null;
      try { own = p.written ? JSON.parse(p.written) : null; } catch (_e) { /* a recipe written by hand: as an old one */ }
      const core = (own && typeof own.core === 'string' && own.core) || null;
      chain.core = chain.core === undefined || chain.core === core ? core : null;
      const named = own && Array.isArray(own.named) ? own.named : (await oldNames(chain, ctx.ask)).get(chain.step) || null;
      return Object.assign({ core: chain.core, named }, Number.isInteger(chain.kept) ? { kept: chain.kept } : {});
    }
    /** What the chain's old steps named, by step, read once for them all from the dataset they come from. @param {any} chain @param {boolean|undefined} ask @returns {Promise<Map<any, any[]>>} */
    async function oldNames(chain, ask) {
      if (chain.old) return chain.old;
      chain.old = new Map();
      const steps = chain.steps.filter((/** @type {any} */ s) => s.op === 'ifc_changeset' && s.from && s.params && !s.params.written);
      const meta = steps.length ? await datasets.get(steps[0].from) : null;
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) return chain.old;
      const file = await whole((await datasets.ensureOpen(meta.id)).engine);
      const named = await (await bridge()).runIfcNamed(file, steps.map((/** @type {any} */ s) => parseChanges(s.params.changes)), { ask });
      steps.forEach((/** @type {any} */ s, /** @type {number} */ i) => chain.old.set(s, named[i]));
      return chain.old;
    }
    /** The wheel's word of what the steps named, off the report, which the log keeps as well: the chain learns where it began. @param {any} ctx @param {any} info */
    function takeWritten(ctx, info) {
      const { written, top } = info || {};
      if (info) { delete info.written; delete info.top; }
      if (ctx.replay && ctx.replay.kept === undefined && Number.isInteger(top)) ctx.replay.kept = top;
      return written;
    }
    /** What the change reached, for the tables alone: off the report, which the log keeps. @param {any} info */
    function takePart(info) {
      const part = info && info.part; if (info) delete info.part;
      return part && !part.whole ? Object.assign({}, part, { entities: info.entities }) : null;
    }
    /**
     * The latest preview of a model too large for the EXPRESS rules (the wheel's report says so): its approval would do the same work once more
     * and write the same file, since the GlobalIds come from the change set's id, so the approval takes this result (P-1845).
     * @type {{key: string, bytes: Uint8Array, info: any, sum: any}|null}
     */
    let tried = null;
    /** From how many instances a preview is asked for what an approval needs: nearly the number from which the approval takes the preview's result (the wheel's EXPRESS_MAX_ENTITIES). */
    const PARTED = 250000;
    /**
     * The SHA-256 of each open model's file, counted once for as long as nothing may have altered it (the engine's `filed`): of a large one it takes longer than the change (P-3167).
     * An approved file's is known when it has been written (take). @type {WeakMap<object, {at: number, size: number, sum: Promise<string>}>}
     */
    const sums = new WeakMap();
    /** @param {any} engine @param {number} at the engine's `filed` when the file was asked for @param {number} size @param {Promise<string>} sum @returns {Promise<string>} */
    function keepSum(engine, at, size, sum) {
      const x = { at, size, sum }; const drop = () => { if (sums.get(engine) === x) sums.delete(engine); }; sums.set(engine, x); sum.then((got) => { if (!got) drop(); }, drop); return sum;
    }
    /** The sum that is known of the file as it is, null when none is. @param {any} engine @param {number} at @param {number} size @returns {Promise<string>|null} */
    function knownSum(engine, at, size) { const had = sums.get(engine); return had && had.at === at && engine.filed === at && had.size === size ? had.sum : null; }
    /** @param {any} engine @param {any} bytes its file @param {number} at the engine's `filed`, asked for before the file was read: an alteration in between then gives a sum that nobody asks for again */
    function sumOf(engine, bytes, at) { return knownSum(engine, at, bytes.byteLength) || keepSum(engine, at, bytes.byteLength, D.require('platform/digest').sha256Hex(bytes)); }
    /** The model for Python, and what it is told of the file so that it need not count its sum. @param {any} engine @returns {Promise<[any, {sum?: string}]>} */
    async function wholeKnown(engine) { const at = engine.filed; const given = await whole(engine); return [given, given && given.ifc ? { sum: await sumOf(engine, given.ifc, at) } : {}]; }
    /** Bytes: below it a model is opened in a moment anyway. */ const AHEAD = 10e6;
    /**
     * The model is opened in Python while the person draws, so that the first change of a large one does not wait for it (P-3166). Only when Python runs already and has
     * no model open; nothing is asked or fetched, and whatever the person does goes first. @param {string} datasetId @param {{least?: number}} [options] @returns {Promise<boolean>} whether it was opened
     */
    async function openAhead(datasetId, options = {}) {
      clearTimeout(resting);
      const b = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null; const free = () => !!b && !b.modelsOpen && ['ready', 'busy'].includes(b.state) && datasets.isOpen(datasetId);
      if (!free() || ahead.has(datasetId)) return false;
      ahead.add(datasetId);
      try {
        const { engine } = await datasets.ensureOpen(datasetId); const { size } = await model.fileOf(engine); if (size < (options.least === undefined ? AHEAD : options.least)) return false;
        sizes.python(size, sizes.LIMITS.change); const [given, how] = await wholeKnown(engine); if (!how.sum || !free()) return false;
        await b.openAhead(given, { sum: how.sum, behind: free }); return true;
      } catch (err) { if (!err || /** @type {any} */ (err).name !== 'AbortError') D.log('ifc-ops', 'the model was not opened ahead', err); return false; } finally { ahead.delete(datasetId); }
    }
    /**
     * Python started, and the model opened in it, when the person takes up a tool that changes the model, for its first change else waits for both (P-3166). Only the person's own hand calls this (ui/bearbeta/model-view onHand).
     * Nothing is asked or fetched: all of it is here already and the consent for components is given. Not where there is little memory, and not while an AI is at work.
     * @param {string} datasetId @returns {Promise<boolean>} whether the model was opened
     */
    async function startAhead(datasetId) {
      clearTimeout(resting);
      if (datasets.watched() || !datasets.isOpen(datasetId)) return false;
      try {
        const { engine } = await datasets.ensureOpen(datasetId); const { size } = await model.fileOf(engine);
        if (!sizes.roomAhead(size) || size > sizes.LIMITS.change || (await D.require('platform/consent').state('components')) !== 'granted') return false;
        const b = await bridge(); if (b.state !== 'idle') return openAhead(datasetId);
        if (!(await D.require('engines/python/catalog').cachedPackages(['ifcopenshell'])) || b.state !== 'idle' || datasets.watched() || !datasets.isOpen(datasetId)) return false;
        await b.start({ ask: false, ahead: true }); return await openAhead(datasetId, { least: 0 });
      } catch (err) { D.log('ifc-ops', 'Python was not started ahead', err); return false; }
    }
    /** How long Python that was started ahead is kept when the tool is let go and nobody has used it, in ms. */ const UNUSED = 120000; let resting = 0;
    /**
     * The tool is let go: Python that was started ahead for it, and that nothing has used since, is ended after a while, and its memory (more than 200 MB) with it.
     * @param {() => boolean} [held] whether steps wait for it, so that it stays @param {number} [after]
     */
    function restAhead(held = () => false, after = UNUSED) {
      clearTimeout(resting); const b = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null; if (!b || !b.unused) return;
      resting = window.setTimeout(() => { if (held() || !b.endUnused()) restAhead(held, after); }, after);
    }
    /** The datasets that are being opened ahead. @type {Set<string>} */ const ahead = new Set();
    /** What a preview holds for: the model's file as it is, the highest STEP id kept for it, the steps and the change set's id; '' when it never does. @param {any} meta @param {any[]} changes @param {string|null|undefined} id */
    async function keyOf(meta, changes, id) {
      if (!id || changes.some((op) => op && op.library)) return ''; const handle = await datasets.ensureOpen(meta.id); const { engine } = handle; const at = engine.filed; const facts = handle.meta.model;
      // The sum of this very version is most often known already, and then a large file is not read out of the dataset for it.
      let sum = await knownSum(engine, at, (await model.fileOf(engine)).size) || '';
      if (!sum) { const file = await model.original(meta.id); if (!file) return ''; sum = await sumOf(engine, file.bytes, at); } return JSON.stringify([meta.id, meta.name, sum, (facts && facts.maxId) || 0, id, changes]);
    }
    /** After an approval that waited for the rules near the change alone: the whole file's are tried when nobody waits (data/rules-later). @param {any} ctx @param {any} info */
    async function wholeLater(ctx, info) {
      if (!info.express || !info.express.later) return;
      const b = await bridge(); const token = (info.kept && info.kept.token) || null;
      if (b.made && b.made.token === token) rulesLater.begin(b, ctx.datasetId, Number(info.entities) || 0, { token, sum: b.made.sum });
    }
    /** The approved change set of Ändra med AI: the wheel applies it, the written IFC becomes the model's new version (undoable). */
    const changeset = ops.define({
      id: 'ifc_changeset', group: 'model', manualPreview: true,
      // changeset_id: the change set's own id, from which the wheel derives the GlobalIds (ai/write-tools); a step without one, as
      // before it, gets random GlobalIds. written: what the steps named and the core's version, {core, named} as JSON, which the step
      // itself puts in the log's copy of the parameters, for its replay (toldOf).
      params: [{ name: 'changes', type: 'text', required: true }, { name: 'provenance', type: 'text' }, { name: 'changeset_id', type: 'text' }, { name: 'written', type: 'text' }],
      async prepare(ctx, p) {
        if (!ctx.replay && unchecked.has(ctx.datasetId + '|' + p.changeset_id)) throw new Error(D.t('op.err.ifc_changeset.unchecked'));
        const meta = await modelOf(ctx);
        const changes = parseChanges(p.changes);
        const had = tried; tried = null;
        const res = had && !ctx.replay && had.bytes.byteLength && had.key === await keyOf(meta, changes, p.changeset_id) ? { bytes: had.bytes, info: had.info, sums: { now: had.sum } }
          : await parts(ctx.engine, changes).then(async ({ file, libraries }) => (await bridge()).runIfcChangeset(changes, file, { name: meta.name, express: true, ask: ctx.ask, changesetId: p.changeset_id || null, written: await toldOf(ctx, p), libraries, part: true, topology: false, keep: ctx.replay ? false : 'open' }));
        const written = takeWritten(ctx, res.info);
        if (written) ctx.logged = Object.assign({}, p, { written: JSON.stringify(written) });
        ctx._ifc = { bytes: res.bytes, info: res.info, fileName: fileNameOf(meta, res.info), part: takePart(res.info), sum: res.sums && res.sums.now };
      },
      byRows: (ctx) => !!(ctx._ifc && ctx._ifc.part),
      // The refusal in apply, whose failure rolls the step back and takes it off the undo stack.
      async apply(ctx) { const info = (ctx._ifc && ctx._ifc.info) || {}; refuseExpress(info); const out = await take(ctx); await wholeLater(ctx, info); await guidMoves.record(ctx, info.guid_changes); return Object.assign(out, { report: info, created: (info.created || []).length, deleted: (info.deleted || []).length }); },
      toSQL: (p) => ['-- ' + D.t('op.ifc_changeset.note')].concat(ops.remark('-- ', p.changes)),
      toR: (p) => ['# ' + D.t('op.ifc_changeset.note')].concat(ops.remark('# ', p.changes)).join('\n'),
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
        const res = await (await bridge()).runIfcChangeset([op], await whole(ctx.engine), { name: meta.name, express: true, ask: ctx.ask });
        takeWritten(ctx, res.info);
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
     * Facts written in the model's file by the app itself (data/bridge-places: Trafikverkets brolista), held for the step like a file saved in
     * another program: undoable and in the history but in no recipe, for the facts may name persons. A proposal to the CDE carries it.
     */
    const facts = ops.define({
      id: 'ifc_facts', group: 'model', manualPreview: true, internal: true, params: [],
      async prepare(ctx) { await modelOf(ctx); const job = held.get(ctx.datasetId); held.delete(ctx.datasetId); if (!job) throw new Error(D.t('op.err.ifc_facts.nofile')); ctx._ifc = job; },
      apply: (ctx) => take(ctx),
      toSQL: () => ['-- ' + D.t('op.ifc_facts.note')],
      toR: () => '# ' + D.t('op.ifc_facts.note'),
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
     * @param {string} datasetId @param {any[]} changes @param {{ids?: {name: string, text: string}|null, changesetId?: string|null, ask?: boolean, near?: boolean|'later', topology?: boolean}} [options]
     *   `near`: what the steps made or moved is tried against the other elements (analysis/change-clashes), told in the report's `clashes` and among its notes;
     *   'later': that and everything else that is tried is left to the answer's `later`, so that the picture can be drawn first (B-437): the report says what was made, changed and deleted, and is `unfinished`.
     *   Until `later` has been called and is done the change cannot be approved; it gives the whole report, `gone` when a newer preview of the change set took its place. `topology`: the storeys' topology in the report too
     *   `ask: false`: nothing is asked or fetched (a preview that comes by itself, P-40)
     *   `aside`: only to know what is found, of steps that are neither shown nor approved (ui/bearbeta/step-checks): what is kept of the preview shown stays
     *   `changesetId`: the change set's id, so that the preview gives the GlobalIds the approval will
     * @returns {Promise<{bytes: Uint8Array, report: any, log: any[], kept: boolean, later: (() => Promise<{report: any, failed: boolean, gone?: boolean, kept?: boolean}>)|null}>}
     */
    async function previewChangeset(datasetId, changes, options = {}) {
      unchecked.delete(datasetId + '|' + options.changesetId);
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const handle = await datasets.ensureOpen(datasetId);
      const steps = parseChanges(changes);
      const state = await datasets.version(datasetId); const marker = datasets.contentMarker(datasetId); const { filed } = handle.engine; const { file: given, libraries } = await parts(handle.engine, steps);
      const split = options.near === 'later' && !!options.changesetId;
      const how = Object.assign({ name: meta.name, libraries, keep: true, shape: true, topology: !!options.topology, part: Number(((handle.meta.model || {}).entities)) > PARTED, wanted: () => datasets.isOpen(datasetId) }, given && given.ifc ? { sum: await sumOf(handle.engine, given.ifc, filed) } : {}, options.ids ? { ids: options.ids } : {}, options.changesetId ? { changesetId: options.changesetId } : {}, options.ask === false ? { ask: false } : {});
      const res = await (await bridge()).runIfcChangeset(steps, given, split ? Object.assign({ first: true }, how) : how);
      if (res.sums && !options.aside && D.has('viz/model-joined')) D.require('viz/model-joined').tell(res.bytes, { id: datasetId, updatedAt: meta.updatedAt, state, was: res.sums.was, sum: res.sums.now }, (res.info || {}).shape);
      /** What the wheel says once all is tried: kept with its word of what the steps named, which the approval writes in the recipe; an IDS file's verdict is the preview's alone. @param {any} info @param {Uint8Array} bytes @param {any} sum the file's SHA-256, or its promise */
      const told = async (info, bytes, sum) => {
        const [file] = await D.require('data/dataset-files').list(datasetId, 'original'); if (file) await changeTime.learn(file.size, steps, info.times);
        if (options.aside) { const report = Object.assign({}, info); takeWritten({}, report); delete report.near; delete report.shape; return { report, check: null }; }
        const key = info.express && info.express.ran === false ? await keyOf(meta, steps, options.changesetId) : ''; const { ids: _ids, ...own } = info; delete info.part; delete info.shape; delete own.shape; tried = key ? { key, bytes, info: own, sum } : null;
        if (info.kept && info.kept.left && !(info.express && info.express.ran === false)) rulesLater.begin(await bridge(), datasetId, Number(info.entities) || Infinity);
        const report = Object.assign({}, info); takeWritten({}, report); const { near } = report; delete report.near;
        const check = async () => {
          const way = await D.ensure(['draw'], () => D.require('analysis/change-clashes').of(datasetId, bytes, Object.assign({}, report, { near })));
          if (way) { report.clashes = way.clashes; report.near_said = way.said; report.notes = way.said.concat(report.notes || []); }
        };
        return { report, check: options.near && near && !(Number(report.errors) > 0) ? check : null };
      };
      /** The work after the picture, once, however many ask. @param {(mine: () => boolean) => Promise<{report: any, failed: boolean, gone?: boolean}>} work */
      const after = (work) => {
        const key = datasetId + '|' + options.changesetId; const mine = {}; unchecked.set(key, mine); const is = () => unchecked.get(key) === mine; let asked = /** @type {Promise<any>|null} */ (null);
        return () => asked || (asked = work(is).then((got) => { if (is() && !got.report.unfinished) unchecked.delete(key); return Object.assign(got, { kept: !!tried }); }));
      };
      const tryIt = async (/** @type {any} */ got) => {
        try { if (got.check) await got.check(); } catch (err) { D.log('ifc-ops', 'the check after the picture', err); return { report: got.report, failed: true }; }
        return { report: got.report, failed: !!got.report.clashes && got.report.clashes.untried === 'failed' };
      };
      if (res.rest) {
        const { shape: _shape, begun: _begun, ...first } = res.info; const report = Object.assign(first, { unfinished: true }); tried = null;
        const later = after(async (mine) => {
          try {
            let info = await res.rest(); let { bytes, sums: of } = res;
            if (!info && mine()) {
              // Another job came between and Python let go of the change: it is done once more, to its end.
              const { file } = await parts((await datasets.ensureOpen(datasetId)).engine, steps); if (!mine() || datasets.contentMarker(datasetId) !== marker) return { report, failed: false, gone: true };
              const again = await (await bridge()).runIfcChangeset(steps, file, how); info = again.info; bytes = again.bytes; of = again.sums;
            }
            return !info || !mine() ? { report, failed: false, gone: true } : await tryIt(await told(info, bytes, of && of.now));
          } catch (err) { D.log('ifc-ops', 'the checks after the picture', err); return { report, failed: true }; }
        });
        return { bytes: res.bytes, report, log: res.log || [], kept: false, later };
      }
      const got = await told(res.info || {}, res.bytes, res.sums && res.sums.now); const later = got.check && split ? after(() => tryIt(got)) : null; if (!later && got.check) await got.check();
      return { bytes: res.bytes, report: got.report, log: res.log || [], kept: !!tried, later };
    }
    /**
     * The changes that are drawn and whose check is not done (`near: 'later'`), by the dataset's and the change set's id. None of them is written
     * in the model, whichever way asks: the approval is refused here, where the file is changed.
     * @type {Map<string, any>}
     */
    const unchecked = new Map();
    /** The preview is no longer wanted: its file is let go. */
    function forgetPreview() { tried = null; }
    /**
     * The building's topology (decision F46 a) for the read tool get_topology and the card Topologi in Kontrollera: per storey the
     * rooms, which rooms border which, the external walls with the façade they face and the open wall ends. Like the preview it
     * starts Python when it is not running, so only the person's action may call it while Python is idle. The dataset is untouched.
     * @param {string} datasetId @param {{engine?: any, ask?: boolean}} [options] `engine` a saved version's (data/model-diff openOther) instead of the model as it is; `ask` false never asks to fetch a package
     * @returns {Promise<any[]>} one entry per storey (python/dataspatium.py `_ifc_topology`)
     */
    async function topologyOf(datasetId, options = {}) {
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const engine = options.engine || (await datasets.ensureOpen(datasetId)).engine;
      const out = await (await bridge()).runIfcTopology(await whole(engine), options.ask === false ? { ask: false } : {});
      return Array.isArray(out) ? out : [];
    }
    /** The same behind everything else, while `wanted` (the bridge's runIfcTopologyBehind); null when it has to be begun anew. @param {string} datasetId @param {() => boolean} wanted @returns {Promise<any[]|null>} */
    async function topologyBehind(datasetId, wanted) {
      const { engine } = await datasets.ensureOpen(datasetId);
      return (await bridge()).runIfcTopologyBehind(await whole(engine), wanted);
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
      return (await (await bridge()).runIfcClassReport(await whole(handle.engine))) || {};
    }
    /**
     * What the model writes in a way of its own where IFC has a place (the card Native IFC; python/ `_ifc_native_report`): per check
     * its count and examples, and the steps of the catalogue that write it IFC's way. Python starts as for classSearch.
     * @param {string} datasetId @returns {Promise<any>}
     */
    async function nativeReportOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcNativeReport(await whole(handle.engine))) || {};
    }
    /**
     * One of the core's reads (the catalogue's `reads`) of a model, or of two for compare_versions, as the core answers it.
     * Python starts as for classSearch. @param {string} name @param {string[]} ids the datasets @param {any} args
     * @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options] as python-bridge's ifcTool; onProgress: compare_versions alone
     * @returns {Promise<any>}
     */
    async function coreRead(name, ids, args, options = {}) {
      /** @type {any[]} */ const files = [];
      for (const id of ids) {
        await modelMeta(id);
        files.push(await model.forPython((await datasets.ensureOpen(id)).engine, files.reduce((n, f) => n + f.ifc.byteLength, 0)));
      }
      return (await bridge()).runIfcRead(name, files, args, options);
    }
    /**
     * The model's basic requirements (the card Grunduppgifter; python/ `_ifc_basics`): per check its status, facts and faults with
     * examples. Python starts as for classSearch. @param {string} datasetId @returns {Promise<any>}
     */
    async function basicsOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcBasics(await whole(handle.engine))) || {};
    }
    /**
     * What update_type_from_element would do with an occurrence, with the steps that wait counted in (python/ `_ifc_type_follow_file`):
     * {type, occurrences, follow, moved, retyped, removed, added, kept, untied}, or {refused, step?}. Python starts as for basicsOf; the dataset is untouched.
     * @param {string} datasetId @param {number|string} id @param {any[]} steps the change set's, as the core takes them
     * @param {number|string|null} [type] a type without a form, which gets the element's @returns {Promise<any>}
     */
    async function typeFollowOf(datasetId, id, steps, type = null) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await bridge()).runIfcTypeFollow(await whole(handle.engine), { id, type, steps: steps || [] });
    }
    /**
     * What move_origin would do with a type or an element (P-2707; the core's origin_facts), the steps that wait counted in: {name, kind, box,
     * occurrences, parts, follow, kept, refused, point}. The dataset is untouched. @param {string} datasetId @param {number|string} id
     * @param {{share: number[], xAxis: number[]|null}} to the place in the box of what is drawn, 0 to 1 along each side, and the new X axis
     * @param {any[]} steps @returns {Promise<any>}
     */
    async function originFactsOf(datasetId, id, to, steps) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await bridge()).runIfcTypeFollow(await whole(handle.engine), { ask: 'origin', id, share: to.share, x_axis: to.xAxis, steps: steps || [] });
    }
    /**
     * What update_type would do with a type and a library, with the steps that wait counted in (python/ `_ifc_library_update_file`, the core's
     * library_update_facts), or {refused, step?}. Python starts as for basicsOf; neither the model nor the library is touched.
     * @param {string} datasetId @param {number|string} id the type @param {string} library @param {any[]} steps the change set's, as the core takes them @returns {Promise<any>}
     */
    async function libraryUpdateOf(datasetId, id, library, steps) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId); const all = (steps || []).concat({ tool: 'update_type', id, library }); const { file, libraries } = await parts(handle.engine, all);
      return (await bridge()).runIfcLibraryUpdate(file, { id, library, steps: steps || [] }, libraries);
    }
    /**
     * What fill_to_parts would do with a door or window type, or parts_to_fill with one made of parts, the steps that wait counted in (P-2641; the
     * core's fill_split_facts): {type, kind, to: 'parts'|'one', occurrences, parts, lost, stay}, or {refused, step?}. As typeFollowOf otherwise.
     * @param {string} datasetId @param {number|string} id @param {any[]} steps @returns {Promise<any>}
     */
    async function fillSplitOf(datasetId, id, steps) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await bridge()).runIfcTypeFollow(await whole(handle.engine), { id, steps: steps || [], fill: true });
    }
    /**
     * The bodies a type is drawn by, the steps that wait counted in (P-2639; the core's type_solids): {name, refused, occurrences, own, solids}, or
     * {refused, step?}. As typeFollowOf otherwise. @param {string} datasetId @param {number|string} id @param {any[]} steps @returns {Promise<any>}
     */
    async function typeSolidsOf(datasetId, id, steps) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await bridge()).runIfcTypeFollow(await whole(handle.engine), { ask: 'solids', id, steps: steps || [] });
    }
    /**
     * The model's phases and statuses (the panel Faser; python/ `_ifc_phases_file`, the core's phase_facts): {schedules, phases,
     * elements}, the ids GlobalIds. Python starts as for basicsOf; the dataset is untouched.
     * @param {string} datasetId @returns {Promise<{schedules: any[], phases: any[], elements: Record<string, any>}>}
     */
    async function phasesOf(datasetId) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      return (await (await bridge()).runIfcPhases(await whole(handle.engine))) || { schedules: [], phases: [], elements: {} };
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
      return (await (await bridge()).runIfcRuleMeasures(await whole(handle.engine))) || { ramps: [], doors: [], buildings: [], lifts: [], stairs: [] };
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
      const [given, how] = await wholeKnown(handle.engine); const out = await (await bridge()).runIfcParameters(given, ids, how);
      return Array.isArray(out) ? out : [];
    }
    /**
     * Elements of a model as data/model-copy makes them anew in another, with the model's storeys (P-433). Python starts, as for
     * parametersOf; the dataset is untouched.
     * @param {string} datasetId @param {Array<number|string>} ids none for the storeys alone
     * @returns {Promise<{schema: string, storeys: any[], elements: any[]}>}
     */
    async function copyOf(datasetId, ids) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      const out = await (await bridge()).runIfcCopy(await whole(handle.engine), ids);
      if (!out || !Array.isArray(out.elements)) throw new Error(D.t('modelcopy.none'));
      return out;
    }
    /**
     * What the inspector's Ändra (phase 3 a) needs of one element, read from the model's file (python/ `_ifc_edit_file`): what
     * edit_element reads of it (as parametersOf), the model's types it may take (a wall's or a slab's: id, guid and name) and the
     * property set templates of IfcOpenShell for its class, the common set first; the model's storeys by elevation, the element's
     * storey and its material (for assign); its classes, its materials' and its profiles' names and classes (core 1.8.0 and 1.22.0), the model's classification systems and its type (for set_classification,
     * phase 3 b); a typed door's or window's lining and panels (fill, core 1.12.0, for edit_fill_type); its own PredefinedType and
     * ObjectType (predefined, objectType, for change_class); its LongName where the class has it; and (B-194) the quantity set
     * templates (qtoTemplates), each template with the targets its set may go on (element, type) by its TemplateType, the property
     * and quantity sets the element and its type have (sets) and the base quantities the core computes for it (computedQto). Python
     * starts as for classSearch; the dataset is untouched. Since core 1.48.0 (PLAN 19 c and d) a template's property may be bounded,
     * list, table or reference too, each property of a set has its value as set_properties takes it (raw), a predefined set (a door's
     * lining) is marked predefined, and resourceSets gives the element's materials' and profiles' sets with the templates for them,
     * references the model's entities a reference property may name (by class) and modelMaterials the model's materials by name.
     * @param {string} datasetId @param {number|string} id a STEP id or a GlobalId
     * @returns {Promise<{parameters: any, types: Array<{id: number, guid: string, name: string|null}>, templates: any[], storeys: string[], storey: string|null, further: {container: any, structures: any[], offered: any[]}|null, material: any, classes: Array<{system: string|null, edition: string|null, code: string|null, name: string|null, from_type: boolean}>, materialClasses: {materials: string[], classes: Array<{material: string, system: string|null, edition: string|null, code: string|null, name: string|null}>}, profileClasses: {profiles: string[], classes: Array<{profile: string, system: string|null, edition: string|null, code: string|null, name: string|null}>}, systems: Array<{name: string, edition: string|null}>, typed: {id: number, name: string|null, ifc_class: string}|null, fill: any, predefined: string|null, objectType: string|null, description: string|null, tag: string|null, taggable: boolean, long_name: string|null, has_long_name: boolean, qtoTemplates: any[], sets: any[], computedQto: {set: string, quantities: string[]}|null, resourceSets: {materialTemplates: any[], profileTemplates: any[], materials: any[], profiles: any[]}, references: Object<string, Array<{id: number, name: string}>>, modelMaterials: string[]}>}
     */
    async function editInfoOf(datasetId, id) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      const [given, how] = await wholeKnown(handle.engine); const out = (await (await bridge()).runIfcEdit(given, id, how)) || {};
      const list = (x) => (Array.isArray(x) ? x : []);
      return { parameters: out.parameters || {}, types: list(out.types), templates: list(out.templates), storeys: list(out.storeys), storey: out.storey || null, further: out.further || null, material: out.material || null,
        classes: list(out.classes), materialClasses: { materials: list(out.material_classes && out.material_classes.materials), classes: list(out.material_classes && out.material_classes.classes) },
        profileClasses: { profiles: list(out.profile_classes && out.profile_classes.profiles), classes: list(out.profile_classes && out.profile_classes.classes) },
        predefined: out.predefined || null, objectType: out.object_type || null, description: out.description || null, tag: out.tag || null, taggable: !!out.taggable,
        long_name: out.long_name || null, has_long_name: !!out.has_long_name,
        // B-194: the quantity set templates, the sets the element and its type have, and the base quantities the core computes.
        qtoTemplates: list(out.qto_templates), sets: list(out.sets), computedQto: out.computed_qto || null,
        systems: list(out.systems), typed: out.typed || null, fill: out.fill || null, layered: out.layered || null, array: out.array || null, faces: out.faces || null,
        // PLAN 19 c and d: the materials' and profiles' sets and templates, and what a reference property may name.
        resourceSets: { materialTemplates: list(out.resource_sets && out.resource_sets.material_templates), profileTemplates: list(out.resource_sets && out.resource_sets.profile_templates),
          materials: list(out.resource_sets && out.resource_sets.materials), profiles: list(out.resource_sets && out.resource_sets.profiles) },
        references: out.references && typeof out.references === 'object' ? out.references : {}, modelMaterials: list(out.model_materials) };
    }
    /** The templates of several elements (one per class), as `editInfoOf` gives one's, from one reading of the model. @param {string} datasetId @param {number[]} ids @returns {Promise<any[][]>} per id, in order */
    async function templatesOf(datasetId, ids) {
      await modelMeta(datasetId);
      const handle = await datasets.ensureOpen(datasetId);
      const [given, how] = await wholeKnown(handle.engine); const out = await (await bridge()).runIfcTemplates(given, ids, how);
      return ids.map((_id, i) => (Array.isArray(out) && Array.isArray(out[i]) ? out[i] : []));
    }
    /**
     * The steps that change a model's file (ifc_stored, the server's own version, is not one); ifc_edited, a file saved in another
     * program, and ifc_facts are logged as a refresh, since they are in no recipe.
     */
    const MODEL_STEPS = ['ifc_apply_table', 'ifc_python', 'ifc_changeset', 'ifc_party', 'ifc_edited', 'ifc_facts'];
    /**
     * The model's own steps since it was fetched from its CDE (`source.cde.fetchedAt`; the whole log without it): the steps on the
     * model in the dataset's log after that, each id once in order, their descriptions, and the AI model of an approved change
     * set's provenance (null without one). Read from the log only; nothing is asked of Python or the server.
     * labels: each step's name key (op.<label>), a change set no one asked the AI for as `ifc_changeset.hand`.
     * @param {string} datasetId @returns {Promise<{steps: string[], labels: string[], descriptions: string[], aiModel: string|null}>}
     */
    /** Whether a change set's provenance (its JSON) says the AI was asked: questions put to it in the AI panel. @param {any} provenance */
    function askedAi(provenance) {
      try { const p = JSON.parse(String(provenance || '{}')); return !!p && Array.isArray(p.questions) && p.questions.length > 0; } catch (_err) { return false; }
    }
    /**
     * What a change set did, by its steps' own names with their number ("Sätter egenskaper (3), 2 ändringar till"); empty without steps.
     * @param {any} changes the step's changes (JSON) @returns {string}
     */
    function whatOf(changes) {
      let list; try { list = JSON.parse(String(changes || '[]')); } catch (_err) { return ''; }
      if (!Array.isArray(list) || !list.length) return '';
      const counts = new Map(); let rest = 0;
      for (const x of list) { const key = 'ai.tool.' + String((x && x.tool) || ''); if (D.require('ui/i18n').has(key)) counts.set(key, (counts.get(key) || 0) + 1); else rest += 1; }
      const said = Array.from(counts); for (const [, n] of said.splice(3)) rest += n;
      const names = said.map(([key, n]) => D.t(key) + (n > 1 ? ` (${n})` : ''));
      if (rest) names.push(D.t(names.length ? 'op.ifc_changeset.more' : 'op.ifc_changeset.only', { n: rest }));
      return names.join(', ');
    }
    async function stepsSinceFetch(datasetId, entries) {
      const meta = await datasets.get(datasetId);
      const since = String((meta && meta.source && meta.source.cde && meta.source.cde.fetchedAt) || '');
      const out = { steps: [], labels: [], descriptions: [], aiModel: null };
      let asked = false;
      for (const e of entries || await datasets.log(datasetId)) {
        const op = e.details && (e.action === 'op' || (e.action === 'refresh' && ['ifc_edited', 'ifc_facts'].includes(e.details.op))) ? e.details.op : null;
        if (!MODEL_STEPS.includes(op) || (since && String(e.ts) <= since)) continue;
        if (!out.steps.includes(op)) out.steps.push(op);
        if (e.details.description) out.descriptions.push(String(e.details.description));
        // The AI model is the change set's provenance only where the AI was asked (the tools' change sets name a provider they never used).
        if (op === 'ifc_changeset' && askedAi(e.details.params && e.details.params.provenance)) {
          asked = true;
          try { const p = JSON.parse(String(e.details.params.provenance)); if (p && p.model) out.aiModel = String(p.model).slice(0, 200); } catch (_err) { /* no provenance */ }
        }
      }
      out.labels = out.steps.map((op) => (op === 'ifc_changeset' && !asked ? 'ifc_changeset.hand' : op));
      return out;
    }
    /**
     * What changed from a model's base version (the file the server keeps of the version it was fetched as) to its current file, in
     * Dataregium's change proposal form (python/ `_ifc_proposal_between`). Python starts as for classSearch; the dataset is untouched.
     * @param {string} datasetId @param {Uint8Array} baseBytes @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options]
     * @returns {Promise<{changes: any[], truncated: boolean, instances: number, unexpressed: {created: number, deleted: number, relations: number, geometry: number}}>}
     */
    async function proposalBetween(datasetId, baseBytes, options = {}) {
      await modelMeta(datasetId);
      const own = await model.original(datasetId);
      if (!own) throw new Error(D.t('op.err.ifc.notmodel'));
      sizes.python(own.bytes.byteLength);
      const out = (await (await bridge()).runIfcProposal(baseBytes, own.bytes, options)) || {};
      const un = out.unexpressed || {};
      return { changes: Array.isArray(out.changes) ? out.changes : [], truncated: !!out.truncated, instances: Number(out.instances) || 0,
        unexpressed: { created: Number(un.created) || 0, deleted: Number(un.deleted) || 0, relations: Number(un.relations) || 0, geometry: Number(un.geometry) || 0 } };
    }
    return { openAhead, startAhead, restAhead, python, applyTable, changeset, party, stored, edited, facts, hold, previewChangeset, forgetPreview, topologyOf, topologyBehind, classSearch, classReportOf, nativeReportOf, coreRead, parametersOf, copyOf, editInfoOf, templatesOf, basicsOf, ruleMeasuresOf, phasesOf, typeFollowOf, originFactsOf, libraryUpdateOf, fillSplitOf, typeSolidsOf, refuseExpress, stepsSinceFetch, askedAi, whatOf, proposalBetween, MODEL_STEPS, IDS: ['ifc_apply_table', 'ifc_python'] };
  });
})();
