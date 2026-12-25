// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How an IFC file is taken in from a file (B-181, B-182; P-92, P-93): the person's own model gets the safe repairs and, when it is
 * IFC2X3, becomes IFC4, both by default; either choice may be taken off, and a model that someone else answers for is taken in as it
 * is and only checked. The upgrade makes the file anew before the dataset (IfcOpenShell in the app's Python), with the original file
 * beside it as an attachment; the repairs are the native IFC report's steps that guess nothing, one undoable change set in the
 * recipe. What a repair would have to guess (classes and materials read out of text, a door's hand, unused types) is left for the
 * card Native IFC in Kontrollera. Neither stops an import: without Python the file is taken in as it is, and the result says so.
 * Nor does either ask about the internet by itself (P-986): where Python's parts are neither on the device nor allowed to be fetched,
 * the model is taken in as it is and the steps wait (`waiting`) for the person's press in the result (`now`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-intake', ['data/datasets', 'data/model-size', 'data/upgrade-cost'], (datasets, sizes, cost) => {
    /**
     * @typedef {{other?: boolean, repair?: boolean, upgrade?: boolean}} Choice `other`: someone else answers for the model
     * @typedef {{other: boolean, upgraded: any, repaired: {steps: number, created: number, changed: number, deleted: number}|null, clean: boolean, waiting: Array<'upgrade'|'repair'>, made?: {name: string, info: any}, failed: Array<{step: 'upgrade'|'repair'|'guids', message: string, error?: any}>,
     *   shared?: {n: number, names: string[]}|null, renewed?: number}} Outcome `shared`: elements that have the same GlobalId as another; `renewed`: those given their own
     */
    /** The report's steps that are safe: a status in its place and the program's set it came from, the title number, parts in their whole alone, alike owner histories as one. */
    const SAFE = ['set_properties', 'set_status', 'remove_psets', 'tidy_relations', 'tidy_owner_history'];
    /** The choice a file is taken in with when the person says nothing. */
    const defaults = () => ({ other: false, repair: true, upgrade: true });
    /** The schema an IFC file's header names, '' without one. @param {Uint8Array|ArrayBuffer} bytes */
    const schemaOf = (bytes) => { const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); return (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(new TextDecoder('latin1').decode(u.subarray(0, 65536))) || [])[1] || ''; };
    const isOld = (schema) => /^IFC2X/i.test(String(schema || ''));
    /** What will be done with a file of the schema. @param {Choice|null|undefined} choice @param {string} schema */
    function plan(choice, schema) {
      const own = !!choice && !choice.other;
      return { repair: own && !!choice.repair, upgrade: own && !!choice.upgrade && /^IFC2X3/i.test(String(schema || '')) };
    }
    /** The outcomes of this session's imports, for the list Brister in Kontrollera, where the repairs that wait are offered (P-2397). @type {Map<string, any>} */
    const taken = new Map();
    const stopped = (err) => !!err && err.name === 'AbortError';
    const messageOf = (err) => String((err && err.message) || err);
    /** Whether the steps can be made without a question about the internet: Python runs, its parts are here, or they may be fetched. */
    async function unasked() {
      if (D.has('data/python-bridge') && ['ready', 'busy'].includes(D.require('data/python-bridge').bridge.state)) return true;
      if ((await D.require('platform/consent').state('components')) === 'granted') return true;
      return D.ensure(['engines'], () => D.require('engines/python/catalog').cachedPackages(['ifcopenshell'])).catch(() => false);
    }

    /**
     * The file as IFC4. @param {Uint8Array} bytes @param {string} name @param {string} [schema] @param {AbortSignal} [signal] stops it, with an AbortError
     * @param {(info: {done: number, total: number}) => void} [onProgress] how far it has come
     * @returns {Promise<{bytes: Uint8Array, info: any}>}
     */
    async function upgrade(bytes, name, schema = 'IFC4', signal, onProgress) {
      sizes.python(bytes.byteLength);
      const from = schemaOf(bytes); const res = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcUpgrade(bytes, name, schema, { signal, onProgress }));
      if (res.info) cost.learn(Number(res.info.instances) || 0, Number(res.info.ms) || 0, from);
      return { bytes: res.bytes, info: res.info || {} };
    }

    /** The report's steps that are safe, in its order. @param {any} report */
    const safeSteps = (report) => ((report && Array.isArray(report.steps)) ? report.steps : []).filter((s) => s && SAFE.includes(s.tool) && !(s.args && s.args.anonymise));

    /**
     * The safe repairs as one undoable step of the model. @param {string} id the dataset
     * @returns {Promise<{steps: number, created: number, changed: number, deleted: number}|null>} null when there is nothing to repair
     */
    async function repair(id) {
      const ifcOps = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops'));
      const steps = safeSteps(await ifcOps.nativeReportOf(id));
      return steps.length ? make(id, steps, 'intake.step') : null;
    }
    /** Steps made in the model as one that can be undone. @param {string} id @param {Array<{tool: string, args: any}>} steps @param {string} said the step's name, by its key */
    async function make(id, steps, said) {
      const writeTools = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('ai/write-tools'));
      const cs = writeTools.create(id);
      for (const s of steps) {
        const out = writeTools.call(cs, s.tool, s.args);
        if (!out || !out.ok) throw new Error(String((out && out.error) || s.tool));
      }
      const done = await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(writeTools.toModel(cs)), changeset_id: cs.id }, { description: D.t(said) });
      const report = (done && done.report) || {};
      const n = (list) => (Array.isArray(list) ? list.length : 0);
      return { steps: cs.ops.length, created: n(report.created), changed: n(report.changed), deleted: n(report.deleted) };
    }

    /**
     * The elements that share a GlobalId with another, which IFC does not allow (G451): how many, and the names of a few. null when none does.
     * @param {string} id @returns {Promise<{n: number, names: string[]}|null>}
     */
    async function sharedGuids(id) {
      const e = (await datasets.ensureOpen(id)).engine; const of = "from data where guid in (select guid from data where guid is not null and guid <> '' group by guid having count(*) > 1)";
      const n = Number((((await e.exec('select count(*) ' + of))[0] || {}).values || [[0]])[0][0]) || 0; if (!n) return null;
      const rows = ((await e.exec(`select namn, typ ${of} order by guid, id limit 4`))[0] || {}).values || [];
      return { n, names: rows.map((r) => String(r[0] || r[1] || '')).filter(Boolean) };
    }

    /**
     * An IFC file taken in as the choice says. `create(bytes, extra)` makes the dataset (data/model createIfcDataset).
     * @param {{bytes: Uint8Array, fileName: string, schema: string, choice: Choice, progress?: (p: any) => void, create: (bytes: Uint8Array, extra: any) => Promise<any>}} input
     * @returns {Promise<any>} the dataset's record, with `intake`, the outcome, for the one who asked
     */
    async function take(input) {
      const todo = plan(input.choice, input.schema);
      const say = (step, more) => { if (input.progress) input.progress(Object.assign({ step, file: input.fileName }, more)); };
      /** @type {Outcome} */
      const outcome = { other: !!input.choice.other, upgraded: null, repaired: null, clean: false, waiting: [], failed: [], shared: null };
      if ((todo.upgrade || todo.repair) && !(await unasked())) {
        outcome.waiting = /** @type {Array<'upgrade'|'repair'>} */ (['upgrade', 'repair'].filter((k) => todo[k]));
        todo.upgrade = false; todo.repair = false;
      }
      let bytes = input.bytes; let extra = {};
      if (todo.upgrade) {
        // Stopped by the person: the file is taken in as it is, and IFC4 waits for the press in the result.
        const stopping = new AbortController(); const along = cost.follow();
        say('upgrade', { stop: () => stopping.abort(), along });
        try {
          const up = await upgrade(input.bytes, input.fileName, undefined, stopping.signal, along.tell);
          bytes = up.bytes;
          outcome.upgraded = up.info;
          const { mapped = {}, dropped = {}, lost = {}, unset = {} } = up.info;
          extra = { converted: { from: 'ifc2x3', file: input.fileName, schema: up.info.schema || 'IFC4', mapped, dropped, lost, unset },
            attachments: [{ name: input.fileName.replace(/(\.ifc)?$/i, '.ifc2x3.ifc'), type: 'application/x-step', bytes: input.bytes }] };
        } catch (err) { D.log('model-intake', err); if (stopped(err)) outcome.waiting.push('upgrade'); else outcome.failed.push({ step: 'upgrade', message: messageOf(err), error: err }); bytes = input.bytes; extra = {}; }
      }
      say('read');
      let meta = await input.create(bytes, extra);
      if (todo.repair) {
        say('repair');
        try { outcome.repaired = await repair(meta.id); outcome.clean = !outcome.repaired; } catch (err) { D.log('model-intake', err); outcome.failed.push({ step: 'repair', message: messageOf(err), error: err }); }
      }
      outcome.shared = await sharedGuids(meta.id).catch((err) => { D.log('model-intake', err); return null; });
      if (input.choice.other) meta = await datasets.updateMeta(meta.id, { source: Object.assign({}, meta.source || {}, { owner: 'other' }) });
      else if (outcome.repaired) meta = (await datasets.get(meta.id)) || meta;
      taken.set(meta.id, outcome);
      return Object.assign({}, meta, { intake: outcome });
    }

    /**
     * The step that waited or failed, on the person's press, which may ask about the internet: the repairs in the model taken in, or
     * the file as IFC4 in a new model beside it, repaired too when the repairs waited. `outcome` is brought up to date. @param {any} meta @param {Outcome} outcome
     * @param {'upgrade'|'repair'|'guids'} step guids: new GlobalIds for those that share one @param {AbortSignal} [signal] stops an upgrade, which then waits again @param {(info: {done: number, total: number}) => void} [onProgress] how far an upgrade has come @returns {Promise<any>} the new model of an upgrade, else null
     */
    async function now(meta, outcome, step, signal, onProgress) {
      const settle = () => { outcome.waiting = (outcome.waiting || []).filter((x) => x !== step); outcome.failed = (outcome.failed || []).filter((x) => x.step !== step); };
      try {
        if (step === 'guids') {
          await make(meta.id, [{ tool: 'renew_guids', args: { ids: null, confirm: true } }], 'intake.guids.step');
          settle(); outcome.renewed = (outcome.shared || { n: 0 }).n; outcome.shared = null;
          return null;
        }
        if (step === 'repair') {
          outcome.repaired = await repair(meta.id); outcome.clean = !outcome.repaired;
          settle();
          return null;
        }
        const own = await D.require('data/model').original(meta.id);
        if (!own) throw new Error(D.t('model.err.nofile'));
        const up = await upgrade(own.bytes, own.name || meta.name + '.ifc', undefined, signal, onProgress);
        const name = `${meta.name} (IFC4)`;
        const made = await D.require('io/import').run(new File([/** @type {any} */ (up.bytes)], name + '.ifc'), { format: 'model' }, null, name);
        settle();
        outcome.made = { name, info: up.info };
        if (outcome.waiting.includes('repair')) return now(made, outcome, 'repair').then(() => made);
        return made;
      } catch (err) {
        D.log('model-intake', err); settle();
        if (stopped(err) && step === 'upgrade') { outcome.waiting.push('upgrade'); return null; }
        outcome.failed.push({ step, message: messageOf(err), error: err });
        return null;
      }
    }

    const total = (counts) => Object.values(counts || {}).reduce((a, n) => a + (Number(n) || 0), 0);
    const listed = (counts) => Object.entries(counts || {}).map(([k, n]) => `${k} (${D.require('ui/i18n').formatNumber(Number(n) || 0)})`).join(', ');
    /**
     * What an upgrade changed and lost, as rows of a kv list (Hantera, the import's result). @param {any} converted
     * @returns {Array<{label: string, value: string}>}
     */
    function upgradeFacts(converted) {
      const c = converted || {};
      return ['mapped', 'dropped', 'lost', 'unset', 'filled'].filter((k) => total(c[k])).map((k) => ({ label: D.t('intake.upgrade.' + k), value: listed(c[k]).replace(/ > /g, ' → ') }));
    }
    return { SAFE, defaults, plan, isOld, schemaOf, upgrade, safeSteps, repair, sharedGuids, take, now, upgradeFacts, outcomeOf: (/** @type {string} */ id) => taken.get(id) || null };
  });
})();
