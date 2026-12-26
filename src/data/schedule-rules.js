// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Elements given to a schedule's tasks by rules (P-691). A rule names a task and the elements that are its: by storey, class, type and
 * a property with a value, all of which must hold; or it matches a field of the elements, or one of their properties, with the
 * tasks' own codes (Identification), so that one rule serves the whole schedule. `load` reads the model's elements from its table,
 * `take` says what a rule takes, `preview` what a list of rules does, with what is linked already, and `steps` the change:
 * assign_phase, which only adds. `lists` gives the elements no task works on and the tasks without elements. Rules are kept in the
 * dataset (`_meta.scheduleRules`). All but `load`, `ofDataset` and `save` is pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/schedule-rules', ['data/model-schedule', 'data/datasets', 'ai/model-ops', 'data/guid-moves'], (schedule, datasets, catalogue, guidMoves) => {
    /** The most rules a model keeps. */
    const MOST = 100;
    /** Rows that are places or grids rather than something a task builds: never told as lacking a task. */
    const PLACE = /^Ifc(Project|Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatialElement|Facility|FacilityPart|FacilityPartCommon|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart|Grid|Annotation)$/;
    /** The columns whose value may be a task's code. */
    const FIELDS = ['tagg', 'typnamn', 'objekttyp', 'klassificering', 'namn', 'vaning'];
    /**
     * @typedef {{task: string, by: string, storey: string, cls: string, type: string, prop: string, value: string}} Rule
     *   task: a task's GlobalId, or '' when `by` finds the task; by: one of FIELDS or 'prop' (the property `prop`), '' for a named task;
     *   prop: "Set.Name", or a name of any set
     * @typedef {{id: number, typ: string, vaning: string, typnamn: string, objekttyp: string, tagg: string, namn: string, klassificering: string}} Element
     */
    const text = (v) => String(v === null || v === undefined ? '' : v).trim();
    const same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase();
    /** A rule from anywhere, with its fields and nothing else. @param {any} x @returns {Rule} */
    const ruleOf = (x) => { const r = x && typeof x === 'object' ? x : {}; const s = (k) => text(r[k]).slice(0, 500); return { task: s('task'), by: FIELDS.includes(r.by) || r.by === 'prop' ? r.by : '', storey: s('storey'), cls: s('cls'), type: s('type'), prop: s('prop'), value: s('value') }; };
    const rulesOf = (list) => (Array.isArray(list) ? list : []).slice(0, MOST).map(ruleOf);
    /** Why a rule takes nothing as it stands: the end of a text key, '' when it is whole. @param {Rule} r */
    const lacks = (r) => (r.by ? (r.by === 'prop' && !r.prop ? 'prop' : '') : !r.task ? 'task' : !(r.storey || r.cls || r.type || r.prop) ? 'what' : '');

    /** The elements of a model dataset, and the values of the properties the rules ask for. @param {string} id @param {Rule[]} rules */
    async function load(id, rules) {
      const engine = (await datasets.ensureOpen(id)).engine;
      const res = await engine.exec(`select id, typ, ${FIELDS.join(', ')} from data order by id`);
      const elements = (res[0] ? res[0].values : []).map((r) => Object.assign({ id: Number(r[0]), typ: text(r[1]) }, Object.fromEntries(FIELDS.map((k, i) => [k, text(r[i + 2])]))));
      const props = new Map();
      for (const prop of new Set(rules.map((r) => r.prop).filter(Boolean))) {
        const dot = prop.indexOf('.'); const set = dot > 0 ? prop.slice(0, dot) : ''; const name = dot > 0 ? prop.slice(dot + 1) : prop;
        const got = await engine.exec(`select id, varde from _properties where namn = ?${set ? ' and uppsattning = ?' : ''}`, set ? [name, set] : [name]);
        const of = new Map();
        for (const [e, v] of got[0] ? got[0].values : []) { const k = Number(e); if (!of.has(k)) of.set(k, []); of.get(k).push(text(v)); }
        props.set(prop, of);
      }
      // A rule's class takes its subclasses too (P-3086): IfcWall is IfcWallStandardCase, and IfcElement every element.
      const classes = new Map(); const named = [...new Set(rules.map((r) => r.cls).filter(Boolean))]; const schema = String((((await datasets.get(id)) || {}).model || {}).schema || '');
      if (named.length) { const lint = await D.ensure(['kontrollera'], () => D.require('data/ids-lint')); for (const cls of named) { const under = await lint.under(schema, cls); classes.set(cls, new Set(under && under.length ? under : [cls.toUpperCase()])); } }
      return { elements, props, classes, moves: await guidMoves.of(id) };
    }
    /** The task a rule names, also when it has another GlobalId since. @param {Rule} r @param {any[]} tasks @param {{moves?: Record<string, string>}|null} data */
    const taskOf = (r, tasks, data) => tasks.find((k) => k.guid === r.task) || (data && data.moves && data.moves[r.task] ? tasks.find((k) => k.guid === /** @type {any} */ (data.moves)[r.task]) : undefined);
    /** The values to choose among in a rule. @param {Element[]} elements */
    function choicesOf(elements) {
      const all = (key, cls) => [...new Set(elements.filter((e) => !cls || e.typ === cls).map((e) => /** @type {any} */ (e)[key]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
      return { storeys: all('vaning'), classes: all('typ'), types: (cls) => [...new Set(all('typnamn', cls).concat(all('objekttyp', cls)))] };
    }

    /**
     * What a rule takes: the elements by task. @param {Rule} r @param {{elements: Element[], props: Map<string, Map<number, string[]>>, classes?: Map<string, Set<string>>}} data
     * @param {any[]} tasks the schedule's @returns {Map<number, number[]>}
     */
    function take(r, data, tasks) {
      const out = new Map();
      if (lacks(r)) return out;
      const of = r.prop ? data.props.get(r.prop) || new Map() : null; const classes = r.cls && data.classes ? data.classes.get(r.cls) : null;
      const byCode = new Map();
      if (r.by) for (const k of tasks) { const code = text(k.identification).toLowerCase(); if (code && !byCode.has(code)) byCode.set(code, k.id); }
      const own = r.by ? null : taskOf(r, tasks, data);
      if (!r.by && !own) return out;
      for (const e of data.elements) {
        if (r.storey && !same(e.vaning, r.storey)) continue;
        if (r.cls && !(classes ? classes.has(text(e.typ).toUpperCase()) : same(e.typ, r.cls))) continue;
        if (r.type && !same(e.typnamn, r.type) && !same(e.objekttyp, r.type)) continue;
        const values = of ? of.get(e.id) || [] : [];
        if (of && r.by !== 'prop' && !(r.value ? values.some((v) => same(v, r.value)) : values.some(Boolean))) continue;
        const ids = own ? [own.id] : (r.by === 'prop' ? values : [/** @type {any} */ (e)[r.by]]).map((v) => byCode.get(text(v).toLowerCase())).filter((x) => x !== undefined);
        for (const id of new Set(ids)) { if (!out.has(id)) out.set(id, []); out.get(id).push(e.id); }
      }
      return out;
    }
    /**
     * What the rules do together. `taken` the elements a rule takes, `linked` those its tasks have already, `fresh` those it gives, and
     * `shared` those of the fresh that also have another task, in the model or by a rule before it.
     * @param {Rule[]} rules @param {any} data @param {any[]} tasks
     * @returns {{rules: Array<{taken: number, linked: number, fresh: number, shared: number, tasks: number, lacks: string, ids: number[]}>, give: Map<number, number[]>, count: number}}
     */
    function preview(rules, data, tasks) {
      const has = new Map(); const add = (e, task) => { if (!has.has(e)) has.set(e, new Set()); has.get(e).add(task); };
      for (const k of tasks) for (const e of k.elements) add(e, k.id);
      const give = new Map(); let count = 0;
      const out = rules.map((r) => {
        const got = take(r, data, tasks); const ids = new Set(); const one = { taken: 0, linked: 0, fresh: 0, shared: 0, tasks: got.size, lacks: lacks(r), ids: /** @type {number[]} */ ([]) };
        for (const [task, list] of got) for (const e of list) {
          ids.add(e);
          const held = has.get(e);
          if (held && held.has(task)) { one.linked++; continue; }
          one.fresh++; count++; if (held && held.size) one.shared++;
          add(e, task);
          if (!give.has(task)) give.set(task, []); give.get(task).push(e);
        }
        one.ids = [...ids]; one.taken = ids.size;
        return one;
      });
      return { rules: out, give, count };
    }
    /** The steps that give the tasks their elements, as many as there is room for. @param {Map<number, number[]>} give @param {number} room */
    function steps(give, room) {
      const out = /** @type {Array<{tool: string, args: any}>} */ ([]);
      for (const [task, ids] of give) for (let i = 0; i < ids.length; i += catalogue.LIMITS.max_ids) out.push({ tool: 'assign_phase', args: { ids: ids.slice(i, i + catalogue.LIMITS.max_ids), phase: task } });
      return { steps: out.slice(0, Math.max(0, room)), total: out.length };
    }
    /**
     * The elements no task of the schedule works on, a whole's parts and a storey's elements going with it, and the tasks that ought to
     * have elements and have none: those with days of their own that are no milestone and no summary of others.
     * @param {any} model data/model-schedule's read @param {number} id the schedule @param {Element[]} elements
     */
    function lists(model, id, elements) {
      const tasks = schedule.rowsOf(model, id).map((x) => x.task); const reached = new Set();
      const down = (e) => { if (reached.has(e)) return; reached.add(e); for (const x of model.parts.get(e) || []) down(x); };
      for (const k of tasks) k.elements.forEach(down);
      // A whole whose parts all have their tasks has its work too.
      const whole = (e, seen) => { if (reached.has(e)) return true; const parts = model.parts.get(e) || []; if (!parts.length || seen.has(e)) return false; seen.add(e); return parts.every((x) => whole(x, seen)); };
      return { elements: elements.filter((e) => !PLACE.test(e.typ) && !whole(e.id, new Set())), tasks: tasks.filter((k) => !k.children.length && !k.milestone && !k.elements.length) };
    }
    /** @param {string} id @returns {Promise<Rule[]>} */
    const ofDataset = async (id) => rulesOf((await datasets.ensureOpen(id)).meta.scheduleRules);
    /** @param {string} id @param {Rule[]} rules */
    const save = (id, rules) => datasets.updateMeta(id, { scheduleRules: rulesOf(rules) }, { quiet: true });
    return { MOST, FIELDS, ruleOf, rulesOf, lacks, load, choicesOf, take, taskOf, preview, steps, lists, ofDataset, save };
  });
})();
