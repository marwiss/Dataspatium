// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for what is kept beside a model and never in its IFC file: the rules that give a schedule's tasks their elements (P-2879,
 * data/schedule-rules), the files that events of the building's diary name (P-2877, data/log-files), the points of the control plan (P-3356, data/control-plan: their results and statuses are the person's) and the coordination models, which
 * are datasets of their own: which files are drawn together, in which version and who answers for each (P-2871, data/coordination),
 * and the design alternatives (P-2873, data/design-options). Each does what its panel does; what would change the model itself is answered as steps for change_model, so that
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
      // ---------------------------------------------------------------------------- the files of the building's diary
      const diary = () => D.ensure(['model'], () => D.require('data/log-files')); const mark = (sum) => 'sha256:' + sum;
      /** The sums the model's own documents name, read in its text. @param {any} d @returns {Promise<(sum: string) => boolean>} */
      async function namedIn(d) {
        const bytes = await bytesOf(d); const found = new Set(); const text = new TextDecoder('latin1'); const PART = 1 << 22;
        for (let at = 0; at < bytes.length; at += PART) for (const m of text.decode(bytes.subarray(at, at + PART + 80)).matchAll(/sha256:([0-9a-f]{64})/gi)) found.add(m[1].toLowerCase());
        return (sum) => found.has(sum.toLowerCase());
      }
      define({
        name: 'list_logbook_files',
        async run(a) {
          const files = await diary(); const d = await modelDataset(a.dataset); const list = await files.list(d.id); const named = list.length ? await namedIn(d) : () => false;
          return { dataset: d.name, files: list.map((f) => ({ identification: mark(f.sum), name: f.name, type: f.type || null, bytes: f.size, named: named(f.sum) })) };
        },
      });
      define({
        name: 'add_logbook_file',
        async run(a) {
          const files = await diary(); const d = await modelDataset(a.dataset); if (!!a.content_base64 === !!a.from) throw new Error(t('commands.logbook.one'));
          let bytes; let name = nameOf(a.name); let type = '';
          if (a.from) {
            const from = await dataset(a.from); const kept = D.require('data/dataset-files'); const all = await kept.list(from.id, 'original'); const hit = a.file ? all.find((f) => f.name === a.file) : all[0];
            if (!hit) throw among(a.file || '–', from, all.map((f) => f.name)); const got = await kept.read(from.id, hit.name); if (!got) throw among(hit.name, from, all.map((f) => f.name)); bytes = got.bytes; type = got.type; name = name || hit.name;
          } else { if (!name) throw new Error(t('commands.err.noname')); bytes = D.require('data/command-files').fromBase64(a.content_base64); type = ''; }
          if (!bytes.byteLength) throw new Error(t('commands.err.import.empty'));
          const before = new Set((await files.list(d.id)).map((f) => f.sum)); const f = await files.put(d.id, { name, type, bytes });
          return { dataset: d.name, identification: mark(f.sum), name: f.name, type: f.type || null, bytes: f.size, was_there: before.has(f.sum) };
        },
      });
      define({
        name: 'delete_logbook_file',
        async run(a) {
          const files = await diary(); const d = await modelDataset(a.dataset); const sum = low(a.identification).replace(/^sha256:/, ''); const list = await files.list(d.id); const f = list.find((x) => x.sum === sum);
          if (!f) throw among(a.identification, d, list.map((x) => mark(x.sum))); if ((await namedIn(d))(sum)) throw new Error(t('commands.logbook.named', { name: f.name }));
          await files.remove(d.id, sum); return { dataset: d.name, name: f.name, deleted: true };
        },
      });
      // ---------------------------------------------------------------------------- the control plan's points (P-3356)
      const planning = () => D.ensure(['issues'], () => D.require('data/control-plan'));
      const SAYS = ['title', 'requirement', 'basis', 'method', 'who', 'role', 'stage', 'due', 'documentation'];
      const numbers = (v) => Array.from(new Set((v || []).map(Number))).sort((p, q) => p - q);
      /** Whether only the person changes a point: one with a result, a deviation or a status. Changed by a command, what was approved would be something else. @param {any} p @param {any[]} all */
      const locked = (p, all) => p.status !== 'open' || p.verifications.length > 0 || all.some((x) => x.related === p.guid);
      const pointTold = (p, all) => Object.assign({ id: p.guid, kind: p.kind, status: p.status }, Object.fromEntries(SAYS.map((k) => [k, p[k] || (k === 'title' ? '' : null)])), { properties: p.properties, elements: p.elements, checks: p.verifications.length, on_server: !!p.server, locked: locked(p, all) });
      /** What is given is tried before the person is asked: a title, a day that there is, and the numbers of the Swedish act in Sweden. @param {any} a @param {boolean} fresh */
      function pointGiven(a, fresh) {
        const out = /** @type {Record<string, any>} */ ({}); for (const k of SAYS) if (a[k] !== null && a[k] !== undefined) out[k] = nameOf(a[k]);
        if (fresh ? !out.title : out.title === '') throw new Error(t('controlplan.err.title'));
        if (out.due) { const day = new Date(out.due + 'T00:00:00Z'); if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== out.due) throw new Error(t('controlplan.err.due')); }
        if (a.properties) { if (a.properties.length && !D.require('data/country').is('SE')) throw new Error(t('commands.control.sweden')); out.properties = numbers(a.properties); }
        return out;
      }
      /** The elements a new point is about, each of which the model has. */
      async function pointElements(d, list) {
        const guids = Array.from(new Set((list || []).map(String))); if (!guids.length) return { elements: [], elementIds: [] };
        const r = await (await datasets.ensureOpen(d.id)).engine.exec(`select guid, id from data where guid in (${guids.map(() => '?').join(', ')})`, guids); const at = new Map((r[0] ? r[0].values : []).map((x) => [String(x[0]), Number(x[1])]));
        const lost = guids.filter((g) => !at.has(g)); if (lost.length) throw new Error(t('commands.issue.err.elements', { name: d.name, list: lost.slice(0, 10).join(', ') })); return { elements: guids, elementIds: guids.map((g) => at.get(g)) };
      }
      /** A control point that may be changed, by its id or its title. */
      async function pointOf(a) {
        const plan = await planning(); const d = await modelDataset(a.dataset); const all = await plan.list(d.id); const points = all.filter((p) => p.kind === 'point');
        const hits = points.filter((p) => p.guid === a.point); const same = hits.length ? hits : points.filter((p) => low(p.title) === low(a.point));
        if (same.length !== 1) throw new Error(t(same.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('controlplan.new'), ref: `${a.point} (${d.name})` }));
        if (locked(same[0], all)) throw new Error(t('commands.control.locked', { title: same[0].title })); return { plan, d, all, p: same[0] };
      }
      const changedIn = (p, given) => Object.keys(given).filter((k) => String(p[k] || '') !== String(given[k]));
      async function pointChange(a) { const given = pointGiven(a, false); const x = await pointOf(a); const keys = changedIn(x.p, given); if (!keys.length) throw new Error(t('commands.control.nothing')); return Object.assign(x, { given, keys }); }
      define({
        name: 'list_control_points',
        async run(a) { const plan = await planning(); const d = await modelDataset(a.dataset); const all = await plan.has(d.id) ? await plan.list(d.id) : []; return { dataset: d.name, points: all.map((p) => pointTold(p, all)) }; },
      });
      define({
        name: 'add_control_point',
        async before(a) { pointGiven(a, true); await pointElements(await modelDataset(a.dataset), a.elements); },
        async run(a) { const given = pointGiven(a, true); const d = await modelDataset(a.dataset); const about = await pointElements(d, a.elements); const made = await (await planning()).add(d.id, Object.assign(given, about, { kind: 'point' })); return { dataset: d.name, point: pointTold(made, []) }; },
      });
      define({
        name: 'change_control_point',
        async before(a) { await pointChange(a); },
        async run(a) {
          const { plan, d, p, given, keys } = await pointChange(a); await plan.edit(d.id, p.guid, given); const now = await plan.get(d.id, p.guid); const said = (v) => (Array.isArray(v) ? v.join(', ') : v) || null;
          return { dataset: d.name, changed: keys.map((k) => ({ field: k, was: said(p[k]), now: said(now[k]) })), point: pointTold(now, []) };
        },
      });
      define({
        name: 'delete_control_point',
        async before(a) { await pointOf(a); },
        async run(a) { const { plan, d, all, p } = await pointOf(a); await plan.remove(d.id, p.guid); return { dataset: d.name, deleted: pointTold(p, all) }; },
      });
      // ---------------------------------------------------------------------------- the coordination models
      const coordinating = () => D.ensure(['kontrollera'], () => D.require('data/coordination'));
      async function coordinationOf(ref, closed) { const c = await coordinating(); const d = await dataset(ref); if (!c.isOne(d)) throw among(d.name, { name: t('coord.title') }, (await datasets.list()).filter((x) => c.isOne(x) && !(closed && closed(x.id))).map((x) => x.name)); return { c, d }; }
      /** A coordination model against its files as they are. */
      async function coordinationTold(c, d) {
        const held = await c.readAll(d.id); const [all, trash] = (await Promise.all([datasets.list(), datasets.list('trash')])).map((l) => new Map(l.map((x) => [x.id, x]))); const host = all.get(d.source.host) || null;
        const now = host ? await c.filesOf(host.id) : [];
        return { id: d.id, name: d.name, model: host ? { id: host.id, name: host.name } : null, saved_at: d.source.savedAt || null,
          files: c.compare(held.files, now, (x) => all.has(x), (x) => trash.has(x)).map((f) => ({ dataset: f.dataset, name: f.file, responsible: f.responsible || null, version: f.version || null, changed: f.changed || null, sha256: f.sha256 || null, state: f.state })),
          views: held.views.map((v) => String(v.name)), issues: held.issues.length };
      }
      /** Who answers for what, by dataset id. @param {any[]|null} list @param {Record<string, string>} was */
      async function responsibleOf(list, was) { const out = Object.assign({}, was); for (const x of list || []) out[(await modelDataset(x.dataset)).id] = nameOf(x.responsible); return out; }
      define({
        name: 'list_coordination_models',
        async run(a) {
          const c = await coordinating(); const host = a.dataset ? await modelDataset(a.dataset) : null; const out = [];
          for (const d of (await datasets.list()).filter((x) => c.isOne(x, host ? host.id : undefined))) out.push(await coordinationTold(c, d)); return { models: out };
        },
      });
      define({
        name: 'create_coordination_model',
        async run(a) {
          const c = await coordinating(); const host = await modelDataset(a.dataset); const links = D.require('data/model-links');
          const files = a.files ? await Promise.all(a.files.map(async (x) => (await modelDataset(x)).id)) : null; const who = await responsibleOf(a.responsible, {});
          if (files) await links.write(host.id, files.filter((x) => x !== host.id));
          const made = await c.save(host.id, { name: nameOf(a.name) || t('coord.name.default', { name: host.name }), responsible: who, folder: host.folder, keep: !!a.keep_versions }); return coordinationTold(c, made);
        },
      });
      define({
        name: 'update_coordination_model',
        async run(a, ctx = {}) {
          const { c, d } = await coordinationOf(a.coordination, ctx.closed); const { host } = await c.adopt(d.id, ctx.closed); if (!host) throw new Error(t('coord.find.nohost'));
          const who = await responsibleOf(a.responsible, Object.fromEntries((await c.read(d.id)).map((f) => [f.dataset, f.responsible || ''])));
          return coordinationTold(c, await c.save(host, { id: d.id, name: nameOf(a.name) || d.name, responsible: who, keep: !!a.keep_versions }));
        },
      });
      define({
        name: 'apply_coordination_model',
        async run(a, ctx = {}) {
          const { c, d } = await coordinationOf(a.coordination, ctx.closed); const got = await c.adopt(d.id, ctx.closed); if (!got.host) throw new Error(t('coord.find.nohost'));
          await c.apply(got.host, await c.read(d.id)); return Object.assign(await coordinationTold(c, await datasets.get(d.id)), { missing: got.missing });
        },
      });
      // ---------------------------------------------------------------------------- the design alternatives
      const designing = () => D.ensure(['bearbeta'], () => D.require('data/design-options'));
      const questionTold = (q) => ({ question: q.name, shown: q.shown, alternatives: q.alternatives.map((x) => ({ name: x.name, elements: x.guids })) });
      const questionIn = (questions, ref, d) => { const i = questions.findIndex((q) => low(q.name) === low(ref)); if (i < 0) throw among(ref, d, questions.map((q) => q.name)); return i; };
      /** The alternatives asked for, each name once and each element in the model. */
      async function alternativesOf(designs, d, list) {
        const out = list.map((x) => ({ name: nameOf(x.name), guids: Array.from(new Set(x.elements)) })); const twice = out.find((x, i) => out.findIndex((y) => low(y.name) === low(x.name)) !== i);
        if (out.some((x) => !x.name)) throw new Error(t('commands.err.noname')); if (twice) throw new Error(t('designs.taken', { name: twice.name }));
        const all = Array.from(new Set(out.flatMap((x) => x.guids))); const found = await designs.elementsOf(d.id, all); const lost = all.filter((g) => !found.has(g)); if (lost.length) throw new Error(t('commands.issue.err.elements', { name: d.name, list: lost.slice(0, 10).join(', ') })); return out;
      }
      /** The one shown, '' for all of them. */
      const shownOf = (q, shown, d) => { if (!shown) return null; const hit = q.alternatives.find((x) => low(x.name) === low(shown)); if (!hit) throw among(shown, d, q.alternatives.map((x) => x.name)); return hit.name; };
      define({
        name: 'list_design_questions',
        async run(a) {
          const designs = await designing(); const d = await modelDataset(a.dataset); const questions = await designs.read(d.id); if (!a.question) return { dataset: d.name, questions: questions.map(questionTold), comparison: null };
          const q = questions[questionIn(questions, a.question, d)]; const rows = await designs.comparison(d.id, q.alternatives); const WORDS = { grossVolume: 'gross_volume', grossArea: 'gross_area' };
          return { dataset: d.name, questions: [questionTold(q)], comparison: rows.map((r) => ({ ifc_class: r.type, measure: WORDS[r.measure] || r.measure, values: r.values.map((v, i) => ({ alternative: q.alternatives[i].name, value: v.of ? v.value : null, elements: v.count, measured: v.of, in_others: v.told })) })) };
        },
      });
      define({
        name: 'create_design_question',
        async run(a) {
          const designs = await designing(); const d = await modelDataset(a.dataset); const questions = await designs.read(d.id); const name = nameOf(a.question);
          if (!name) throw new Error(t('commands.err.noname')); if (questions.some((q) => low(q.name) === low(name))) throw new Error(t('designs.taken', { name }));
          const q = { name, shown: /** @type {string|null} */ (null), alternatives: await alternativesOf(designs, d, a.alternatives) }; q.shown = shownOf(q, a.shown, d);
          await designs.write(d.id, questions.concat([q])); return Object.assign({ dataset: d.name }, questionTold(q));
        },
      });
      define({
        name: 'update_design_question',
        async run(a) {
          const designs = await designing(); const d = await modelDataset(a.dataset); const questions = await designs.read(d.id); const at = questionIn(questions, a.question, d); const q = Object.assign({}, questions[at]);
          if (a.name !== null && a.name !== undefined) { const name = nameOf(a.name); if (!name) throw new Error(t('commands.err.noname')); if (questions.some((x, i) => i !== at && low(x.name) === low(name))) throw new Error(t('designs.taken', { name })); q.name = name; }
          if (a.alternatives) { q.alternatives = await alternativesOf(designs, d, a.alternatives); if (!q.alternatives.some((x) => x.name === q.shown)) q.shown = null; }
          if (a.shown !== null && a.shown !== undefined) q.shown = shownOf(q, a.shown, d);
          await designs.write(d.id, questions.map((x, i) => (i === at ? q : x))); return Object.assign({ dataset: d.name }, questionTold(q));
        },
      });
      define({
        name: 'delete_design_question',
        async run(a) {
          const designs = await designing(); const d = await modelDataset(a.dataset); const questions = await designs.read(d.id); const at = questionIn(questions, a.question, d);
          await designs.write(d.id, questions.filter((_q, i) => i !== at)); return { dataset: d.name, question: questions[at].name, deleted: true };
        },
      });
    }
    return { add };
  });
})();
