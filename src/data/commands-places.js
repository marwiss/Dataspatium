// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands that read and change plans, map layers and DXF drawings (P-2785, B-404), on the pattern of the model's: one that reads
 * (query_plan, query_layer; a drawing's objects are rows and read_rows reads them), one that tries steps without changing anything
 * (check_plan_changes, check_layer_changes, check_drawing_changes) and one that makes them one step of the dataset's log
 * (change_plan, change_layer, change_drawing). The tools of plans and layers are the AI panel's own (ai/plan-tools for a
 * comprehensive plan, ai/dp-tools for a detailed plan, ai/map-tools for a layer), so a command does what the panel's approved change
 * set does; a German plan's (ai/xplan-tools) change its XPlanGML as Bearbeta's form does, and the drawing's are the editor's (data/dxf-file). Each call is a change set of its own, applied whole or not at all.
 * data/commands calls `add` with its own `define`; the posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-places', ['data/datasets', 'data/kinds', 'data/model', 'platform/tier'], (datasets, kinds, model, tier) => {
    const t = (k, p) => D.t(k, p);
    const GROUPS = ['plan', 'layer', 'drawing'];
    /** The AI panel's own: its open change set, and what stands on the person's screen. */
    const PANEL = new Set(['manage_changeset', 'get_view_context', 'list_map_features']);
    const MAX_STEPS = 500;
    const COPY = ' As a command, copy_from takes a feature of another dataset as <dataset id or name>#<its row id>, the first row being 1; list_map_features is the app\'s own chat\'s.';

    // ---------------------------------------------------------------------------- the drawing's operations
    const obj = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false });
    const IDS = { type: 'array', items: { type: 'integer' }, description: 'the objects\' numbers, the column id of the drawing\'s table, as they were before the first step' };
    const LAYER = { type: ['string', 'null'], description: 'the layer; one the drawing lacks is made; null: 0' };
    const POINT = (description) => ({ type: 'array', items: { type: 'number' }, description });
    const N = (description) => ({ type: 'number', description });
    /** @type {Array<{name: string, description: string, parameters: any, op: (a: any) => any}>} */
    const DRAWING = [
      { name: 'move_objects', description: 'Move objects by dx and dy in the drawing\'s units.', parameters: obj({ ids: IDS, dx: N('to the right'), dy: N('up') }, ['ids', 'dx', 'dy']), op: (a) => ({ op: 'move', ids: a.ids, dx: a.dx, dy: a.dy }) },
      { name: 'copy_objects', description: 'Copy objects, the copies moved by dx and dy; they come last in the table. A dimension cannot be copied.', parameters: obj({ ids: IDS, dx: N('to the right'), dy: N('up') }, ['ids', 'dx', 'dy']), op: (a) => ({ op: 'copy', ids: a.ids, dx: a.dx, dy: a.dy }) },
      { name: 'delete_objects', description: 'Remove objects from the drawing. The numbers of those after them change when the step is done.', parameters: obj({ ids: IDS }, ['ids']), op: (a) => ({ op: 'delete', ids: a.ids }) },
      { name: 'set_layer', description: 'Put objects on a layer.', parameters: obj({ ids: IDS, layer: { type: 'string', description: LAYER.description.replace('; null: 0', '') } }, ['ids', 'layer']), op: (a) => ({ op: 'layer', ids: a.ids, layer: a.layer }) },
      { name: 'set_text', description: 'Change the words of texts (TEXT and MTEXT).', parameters: obj({ ids: IDS, text: { type: 'string', description: 'the new text' } }, ['ids', 'text']), op: (a) => ({ op: 'text', ids: a.ids, text: a.text }) },
      { name: 'add_line', description: 'Draw a line between two points.', parameters: obj({ from: POINT('[x, y]'), to: POINT('[x, y]'), layer: LAYER }, ['from', 'to']), op: (a) => ({ op: 'add', type: 'LINE', points: [a.from, a.to], layer: a.layer }) },
      { name: 'add_polyline', description: 'Draw a polyline through two points or more.', parameters: obj({ points: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'the points [[x, y], …]' }, closed: { type: ['boolean', 'null'], description: 'whether it goes back to the first point' }, layer: LAYER }, ['points']), op: (a) => ({ op: 'add', type: 'POLYLINE', points: a.points, closed: !!a.closed, layer: a.layer }) },
      { name: 'add_circle', description: 'Draw a circle.', parameters: obj({ center: POINT('[x, y]'), radius: N('in the drawing\'s units'), layer: LAYER }, ['center', 'radius']), op: (a) => ({ op: 'add', type: 'CIRCLE', points: [a.center], radius: a.radius, layer: a.layer }) },
      { name: 'add_text', description: 'Write a text at a point.', parameters: obj({ at: POINT('[x, y], its lower left corner'), text: { type: 'string', description: 'the text' }, height: N('the letters\' height in the drawing\'s units'), layer: LAYER }, ['at', 'text', 'height']), op: (a) => ({ op: 'add', type: 'TEXT', points: [a.at], text: a.text, height: a.height, layer: a.layer }) },
    ];

    /**
     * @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, stepArgs: (step: any) => any, firstSentence: (text: string) => string, check: (schema: any, value: any) => string[]}} own
     */
    function add({ define, dataset, stepArgs, firstSentence, check }) {
      const NAMES = { plan: 'change_plan', layer: 'change_layer', drawing: 'change_drawing' };
      /** A Swedish plan's tools with the comparison of two of its files, which reads another dataset than the one the panel shows the AI. */
      function compared(tools, facts) {
        return Object.assign({}, tools, { READ_TOOLS: tools.READ_TOOLS.concat(facts.COMPARE), read: (id, name, args, env) => (name === facts.COMPARE.name ? facts.compare(id, args, env && env.closed) : tools.read(id, name, args, env)) });
      }
      const kits = () => D.ensure(['ai'], () => ({ comprehensive: compared(D.require('ai/plan-tools'), D.require('ai/plan-fact-tools')), detailed: compared(D.require('ai/dp-tools'), D.require('ai/plan-fact-tools')), german: D.require('ai/xplan-tools'), layer: D.require('ai/map-tools') }));
      const unknown = (group, name) => new Error(t('commands.err.place.tool', { name: String(name), group }));
      /** What a tool is on its way to: a plan's own kind of plan, a layer or a drawing. */
      const forOf = { comprehensive: 'comprehensive_plan', detailed: 'detailed_plan', german: 'german_plan', layer: 'layer', drawing: 'drawing' }; const WORDS = { detailed_plan: 'a detailed plan', german_plan: 'a German plan with its XPlanGML file' };

      /** The dataset a group's commands are for, with its tools; another kind is told so. @param {string} group @param {string} ref */
      async function target(group, ref) {
        const d = await dataset(ref); const all = await kits();
        if (group === 'layer') {
          if (d.kind !== 'layers' && kinds.isCollection(d)) throw new Error(t('commands.err.layer', { name: d.name }));
          return { d, tools: all.layer, changes: D.require('data/map-changeset') };
        }
        if (d.kind !== 'plan') throw new Error(t('commands.err.plan', { name: d.name }));
        // A German plan with its file is read and changed there, the comprehensive (Flächennutzungsplan) as well as the detailed.
        const meta = (await datasets.ensureOpen(d.id)).meta; if (D.require('data/xplan-ops').holds(meta)) return { d, tools: all.german, changes: all.german };
        const plan = meta.plan || {}; const comprehensive = plan.slag === 'oversiktsplan';
        // The detailed plan's tools are the Swedish regulation's, as in the plan's panel; another country's plan keeps its own rules.
        if (!comprehensive && plan.land && plan.land !== 'SE') throw new Error(t('commands.err.plan.land', { name: d.name }));
        return { d, tools: comprehensive ? all.comprehensive : all.detailed, changes: D.require('data/plan-edit') };
      }
      const nameIn = (list, name) => list.some((x) => x.name === name && !PANEL.has(name));

      /** The features steps copy from other datasets, as the tools read those on the map: `sources()` with their places in WGS 84. */
      async function copied(list) {
        const sources = /** @type {any[]} */ ([]); const lost = /** @type {Map<string, string>} */ (new Map());
        for (const s of list) {
          const m = /^(.+)#(\d+)$/.exec(String(stepArgs(s).copy_from || '').trim());
          if (!m || /^(feature|area|provision):/i.test(m[0])) continue;
          let d; try { d = await dataset(m[1]); } catch (err) { lost.set(m[0], `copy_from: ${words(err)}`); continue; }
          const [place] = await (await kits()).layer.placesOf(d.id, [m[2]]);
          if (place) sources.push({ id: m[1], name: d.name, label: null, rows: [{ _rowid: Number(m[2]), _g: place }] });
          else lost.set(m[0], `copy_from: ${t('commands.err.copy.row', { name: d.name, n: m[2] })}`);
        }
        // One dataset may be copied from twice, and is then one source.
        const by = new Map(); for (const x of sources) { if (by.has(x.id)) by.get(x.id).rows.push(...x.rows); else by.set(x.id, x); }
        return { sources: () => Array.from(by.values()), lost };
      }
      /** The steps as a list, each with its tool. @param {string} text */
      function listOf(text, group) {
        let list; try { list = JSON.parse(text || '[]'); } catch (_e) { throw new Error(t('commands.err.steps')); }
        if (!Array.isArray(list) || !list.length || list.some((s) => !s || typeof s !== 'object' || Array.isArray(s) || typeof s.tool !== 'string')) throw new Error(t('commands.err.steps'));
        if (list.length > MAX_STEPS) throw new Error(t('commands.err.steps.many', { n: MAX_STEPS }));
        return list.map((s) => Object.assign({}, s, { tool: s.tool.replace(new RegExp('^' + group + '\\.'), '') }));
      }
      const words = (err) => String((err && err.message) || err);

      /** Plans and layers: the steps in a change set of their own, each checked by its tool as the panel's calls are. */
      async function changeSet(group, ref, text) {
        const list = listOf(text, group); const to = await target(group, ref);
        const cs = to.tools.create(to.d.id); const env = await copied(list); const steps = []; let wrong = 0;
        for (const [i, s] of list.entries()) {
          try {
            if (!nameIn(to.tools.WRITE_TOOLS, s.tool)) throw unknown(group, s.tool);
            const none = env.lost.get(String(stepArgs(s).copy_from || '').trim()); if (none) throw new Error(none);
            const from = cs.steps.length; const made = await to.tools.write(cs, s.tool, stepArgs(s), env);
            if (made && made.error) throw new Error(made.error);
            steps.push({ step: i + 1, tool: s.tool, description: cs.steps.slice(from).map(to.tools.describe).join('; '), made: made || {} });
          } catch (err) { wrong++; steps.push({ step: i + 1, tool: s.tool, error: words(err) }); }
        }
        return { cs, steps, wrong, to };
      }
      /** The set tried on a copy, in the panel's words. */
      const tried = async (set) => (set.wrong ? {} : { preview: await set.to.tools.preview(set.cs) });

      for (const group of ['plan', 'layer']) {
        define({
          name: 'query_' + group,
          async run(a, ctx = {}) {
            const to = await target(group, a.dataset);
            if (!nameIn(to.tools.READ_TOOLS, a.tool)) throw unknown(group, a.tool);
            let args; try { args = JSON.parse(a.arguments || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
            const out = await to.tools.read(to.d.id, a.tool, args && typeof args === 'object' ? args : {}, { closed: ctx.closed });
            if (out && out.error) throw new Error(String(out.error));
            return out;
          },
        });
        define({
          name: `check_${group}_changes`,
          async run(a) { const set = await changeSet(group, a.dataset, a.steps); return Object.assign({ steps: set.steps, wrong: set.wrong }, await tried(set)); },
        });
        define({
          name: 'change_' + group,
          async run(a) {
            const set = await changeSet(group, a.dataset, a.steps);
            if (set.wrong) return { done: false, steps: set.steps, wrong: set.wrong };
            const { preview } = /** @type {any} */ (await tried(set));
            if (preview.error || (preview.errors || []).length) return { done: false, steps: set.steps, preview };
            await set.to.changes.applyChanges(set.to.d.id, set.to.tools.toSteps(set.cs), { tool: NAMES[group], note: a.note ? String(a.note).slice(0, 500) : '', at: new Date().toISOString() });
            return { done: true, steps: set.steps, preview };
          },
        });
      }

      // ---------------------------------------------------------------------------- drawings
      async function drawing(ref) {
        const d = await dataset(ref);
        if (!model.isDxf(d)) throw new Error(t('commands.err.drawing', { name: d.name }));
        return d;
      }
      /** The steps as the editor's operations, tried on the drawing's file without keeping what they make. */
      async function drawn(ref, text) {
        const list = listOf(text, 'drawing'); const d = await drawing(ref); const ops = []; const steps = []; let wrong = 0;
        list.forEach((s, i) => {
          const tool = DRAWING.find((x) => x.name === s.tool); const args = stepArgs(s);
          const bad = tool ? check(tool.parameters, args) : [unknown('drawing', s.tool).message];
          if (bad.length) wrong++; else ops.push(/** @type {any} */ (tool).op(args));
          steps.push(bad.length ? { step: i + 1, tool: s.tool, error: bad.slice(0, 8).join('; ') } : { step: i + 1, tool: s.tool, description: t('approve.drawing.' + s.tool, { n: Array.isArray(args.ids) ? args.ids.length : 1 }) });
        });
        if (wrong) return { d, ops, steps, wrong };
        const file = await model.original(d.id);
        if (!file) throw new Error(t('model.err.nofile'));
        const dxf = await D.ensure(['dxf'], () => D.require('data/dxf-file'));
        try {
          // The editor takes the whole list or nothing; which step it was that failed is found by taking them one more at a time.
          await dxf.edit(file.bytes, ops);
        } catch (err) {
          let at = 0; if (ops.length > 1) for (; at < ops.length - 1; at++) { try { await dxf.edit(file.bytes, ops.slice(0, at + 1)); } catch (_e) { break; } }
          delete steps[at].description; steps[at].error = words(err); wrong = 1;
        }
        return { d, ops, steps, wrong };
      }
      define({ name: 'check_drawing_changes', async run(a) { const { steps, wrong } = await drawn(a.dataset, a.steps); return { steps, wrong }; } });
      define({
        name: 'change_drawing',
        async run(a) {
          const { d, ops, steps, wrong } = await drawn(a.dataset, a.steps);
          if (wrong) return { done: false, steps, wrong };
          const got = await D.ensure(['recipes'], () => D.require('data/dxf-ops').change(d.id, ops, a.note ? String(a.note).slice(0, 500) : undefined));
          return { done: true, steps, objects: Number(got.objects) || 0, added: Number(got.added) || 0 };
        },
      });

      // ---------------------------------------------------------------------------- a German plan against schema files
      define({
        name: 'check_plan_schema',
        async run(a, ctx = {}) {
          const d = await dataset(a.dataset); if (!D.require('data/xplan-ops').holds(d)) throw new Error(t('xplan.err.nofile'));
          const no = await D.require('data/check-answer').pythonFor(ctx); if (no) throw new Error(no.reason || t('commands.check.python'));
          const schema = await D.ensure(['xplan'], () => D.require('data/xplan-schema')); const files = await schema.filesOf([new File([D.require('data/command-files').fromBase64(a.schemas_base64)], 'schemas.zip')]);
          const { status, ...r } = await schema.run(d.id, files, { limit: a.limit || 200 });
          return { status, summary: [schema.said({ status, ...r })].concat(schema.gaps({ status, ...r })).join(' '), namespace: r.namespace, schema_files: r.used, missing: r.missing.map((/** @type {any} */ x) => x.address), unreadable: r.bad, unresolved: r.open, findings: r.findings.map((/** @type {any} */ f) => ({ id: f.id || null, class: f.cls || null, path: f.path, reason: f.reason })), truncated: r.more };
        },
      });

      // ---------------------------------------------------------------------------- the operations by address
      /** @param {string} group @returns {Promise<Array<{tool: any, writes: boolean, group: string, for: string}>>} */
      async function toolsOf(group) {
        if (group === 'drawing') return DRAWING.map((tool) => ({ tool, writes: true, group, for: forOf.drawing }));
        const all = await kits();
        return (group === 'layer' ? ['layer'] : ['comprehensive', 'detailed', 'german']).flatMap((k) => (k !== 'german' || D.require('data/country').shows('view:xplan-edit') ? all[k].WRITE_TOOLS : []).map((tool) => ({ tool, writes: true, group, for: forOf[k] }))
          .concat(all[k].READ_TOOLS.map((tool) => ({ tool, writes: false, group, for: forOf[k] })))).filter((x) => !PANEL.has(x.tool.name));
      }
      const row = (x) => ({ address: x.group + '.' + x.tool.name, id: x.tool.name, group: x.group, for: x.for, title: firstSentence(x.tool.description), writes: x.writes });
      /** The groups the tier in effect shows. */
      const groups = () => GROUPS.filter((g) => tier.shows('cmd:' + NAMES[g]));
      const shows = (group) => { tier.guard('cmd:' + NAMES[group]); };
      const rows = async (group) => { shows(group); return (await toolsOf(group)).map(row); };
      /** One operation of a group as describe_operation answers it; one both kinds of plan have is told as the comprehensive plan's with `for` plan. */
      async function describe(group, name) {
        shows(group);
        const hits = (await toolsOf(group)).filter((x) => x.tool.name === name);
        if (!hits.length) throw unknown(group, name);
        const parameters = hits[0].tool.parameters; const help = hits.filter((x, i) => !i || x.tool.description !== hits[0].tool.description).map((x, i) => (i ? `For ${/** @type {any} */ (WORDS)[x.for]}: ` : '') + x.tool.description).join(' ');
        return Object.assign(row(hits[0]), hits.length > 1 ? { for: 'plan' } : {}, { help: help + (parameters.properties.copy_from ? COPY : ''), parameters });
      }
      /** Told before the person is asked to approve a step: an operation that does not exist, or not for the dataset. */
      async function guard(address, ref) {
        const [group, name] = address.split('.');
        if (group === 'drawing') { if (!DRAWING.some((x) => x.name === name)) throw unknown(group, name); await drawing(ref); return; }
        if (!nameIn((await target(group, ref)).tools.WRITE_TOOLS, name)) throw unknown(group, name);
      }
      /** Whether an address is one of these. @param {string} address */
      const of = (address) => /^(plan|layer|drawing)\.[a-z_]+$/.test(address);
      /** The steps in words, for the one who approves them. @param {string} group @param {string} ref @param {string} text */
      const said = async (group, ref, text) => (await (group === 'drawing' ? drawn(ref, text) : changeSet(group, ref, text))).steps;
      /** Where the steps would change the map, for marking it while the person decides (data/ai-marks), or null. @param {'plan'|'layer'} group @param {string} ref @param {string} text */
      async function placed(group, ref, text) {
        const set = await changeSet(group, ref, text); if (set.wrong) return null;
        const id = set.to.d.id; let shapes = [];
        if (set.to.tools.shapesOf) shapes = set.to.tools.shapesOf(set.cs);
        else {
          const r = await (await datasets.ensureOpen(id)).engine.exec("select objektid, geometri from data where geometri is not null and geometri != ''");
          const rows = (r[0] ? r[0].values : []).map((/** @type {any[]} */ v) => ({ objektid: v[0], geometri: v[1] }));
          shapes = await D.ensure(['ai'], () => D.require('ui/bearbeta/plan-ai').shapesOf(set.cs, { rows: () => rows }));
        }
        return shapes.length ? { id, shapes: shapes.map((/** @type {any} */ x) => ({ kind: x.kind === 'deleted' ? 'removed' : x.kind, geometry: x.geometry })) } : null;
      }
      return { groups, rows, describe, guard, of, said, placed };
    }
    return { GROUPS, DRAWING, add };
  });
})();
