// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for what is kept beside a model and never in its IFC file: the rules that give a schedule's tasks their elements (P-2879,
 * data/schedule-rules). Each does what its panel does; what would change the model itself is answered as steps for change_model, so that
 * the person approves it there. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-models', ['data/datasets', 'data/model'], (datasets, model) => {
    const t = (k, p) => D.t(k, p);
    const low = (v) => String(v === null || v === undefined ? '' : v).trim().toLowerCase(); const nameOf = (v) => String(v || '').trim();
    /** The fields that may hold a task's code, by the command's words. */
    const BY = { tag: 'tagg', type_name: 'typnamn', object_type: 'objekttyp', classification: 'klassificering', name: 'namn', storey: 'vaning', property: 'prop' };

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      const among = (what, d, list) => new Error(t('commands.err.among', { what, name: d.name, list: list.slice(0, 40).join(', ') || '–' }));
      const bytesOf = async (d) => { const file = await model.original(d.id); if (!file || !file.bytes) throw new Error(t('model.err.nofile')); return file.bytes; };

      // ---------------------------------------------------------------------------- the schedule's rules
      /** A model's schedule by its name, number or GlobalId; without one asked for the only one there is. */
      async function scheduleOf(a) {
        const [rules, schedule, catalogue] = await D.ensure(['model-new', 'ai'], () => [D.require('data/schedule-rules'), D.require('data/model-schedule'), D.require('ai/model-ops')]); const d = await modelDataset(a.dataset); const read = await schedule.load(await bytesOf(d));
        const label = (s) => s.name || s.identification || s.guid || '–'; const hits = a.schedule ? read.schedules.filter((s) => [s.guid, s.name, s.identification].some((x) => x && low(x) === low(a.schedule))) : read.schedules;
        if (!hits.length) throw a.schedule ? among(a.schedule, d, read.schedules.map(label)) : new Error(t('commands.schedule.none', { name: d.name }));
        if (hits.length > 1) throw new Error(t('commands.schedule.which', { list: read.schedules.map((s) => `${label(s)} (${s.guid})`).join(', ') }));
        return { most: catalogue.LIMITS.max_steps, rules, schedule, d, read, one: hits[0], label: label(hits[0]), tasks: schedule.rowsOf(read, hits[0].id).map((x) => x.task) };
      }
      /** The rules with what each takes now, and what is left. */
      async function rulesTold(x, withSteps) {
        const kept = await x.rules.ofDataset(x.d.id); const data = await x.rules.load(x.d.id, kept); const got = x.rules.preview(kept, data, x.tasks); const left = x.rules.lists(x.read, x.one.id, data.elements);
        const by = new Map(); for (const e of left.elements) by.set(e.typ, (by.get(e.typ) || 0) + 1); const task = (k) => ({ guid: k.guid, name: x.schedule.labelOf(k) });
        const words = Object.fromEntries(Object.entries(BY).map(([k, v]) => [v, k])); const room = x.most; const steps = withSteps ? x.rules.steps(got.give, room) : null;
        return { dataset: x.d.name, schedule: { guid: x.one.guid, name: x.label },
          rules: kept.map((r, i) => { const of = r.by ? null : x.rules.taskOf(r, x.tasks, data); const n = got.rules[i];
            return { task: of ? task(of) : null, by: words[r.by] || null, storey: r.storey || null, ifc_class: r.cls || null, type: r.type || null, property: r.prop || null, value: r.value || null,
              elements: n.taken, linked: n.linked, adds: n.fresh, shared: n.shared, tasks: n.tasks, problem: n.lacks ? t('schedulerules.lacks.' + n.lacks) : !r.by && !of ? t('schedulerules.lost') : null }; }),
          adds: got.count, without_task: { elements: left.elements.length, classes: Array.from(by, ([ifc_class, elements]) => ({ ifc_class, elements })).sort((p, q) => q.elements - p.elements) }, without_elements: left.tasks.slice(0, 200).map(task),
          steps: steps ? JSON.stringify(steps.steps.map((s) => Object.assign({ tool: s.tool }, s.args))) : null, more_steps: steps ? steps.total - steps.steps.length : 0 };
      }
      define({ name: 'list_schedule_rules', run: async (a) => rulesTold(await scheduleOf(a), !!a.with_steps) });
      define({
        name: 'update_schedule_rules',
        async run(a) {
          const x = await scheduleOf(a);
          const taskOf = (ref) => { const hits = x.tasks.filter((k) => k.guid === ref); const same = hits.length ? hits : x.tasks.filter((k) => [k.identification, k.name, x.schedule.labelOf(k)].some((v) => v && low(v) === low(ref)));
            if (same.length !== 1) throw new Error(t(same.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('schedulerules.task'), ref })); return same[0].guid; };
          const next = a.rules.map((r) => x.rules.ruleOf({ task: r.by || !r.task ? '' : taskOf(r.task), by: r.by ? BY[r.by] : '', storey: r.storey, cls: r.ifc_class, type: r.type, prop: r.property, value: r.value }));
          next.forEach((r, i) => { const lacks = x.rules.lacks(r); if (lacks) throw new Error(t('commands.schedule.rule', { n: i + 1, why: t('schedulerules.lacks.' + lacks) })); });
          await x.rules.save(x.d.id, next); return rulesTold(x, false);
        },
      });
      // --- next
    }
    return { add };
  });
})();
