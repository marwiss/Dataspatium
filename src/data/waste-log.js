// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The waste in the building's logbook (P-2003), in pure IFC and as steps for Ändringar: the plan is an IfcWorkSchedule of the type PLANNED with the
 * identification WASTE, with an IfcTask DISPOSAL per kind of waste and what is to go, its code as a classification and its planned mass on an
 * IfcConstructionMaterialResource. What was taken away is a task nested under it, with its day, its weighed mass, how it was treated, what became
 * of it, who carried and received it (organisations, never persons) and the weighing note.
 *
 * A point of the control plan (data/control-plan) or one of its verifications is known in the model by the task's Identification, so that neither
 * is entered twice. `account` tells planned, weighed and what became of it: a load without a mass, or whose end is not said, is unknown and never zero.
 * The codes and kilos are the app's way to keep account, not requirements of the act. Nothing is reported to the waste register. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/waste-log', ['data/waste-codes', 'data/log-steps', 'data/log-events'], (wasteCodes, logSteps, logEvents) => {
    const PLAN = 'WASTE';
    /** The systems the classes stand in, by the names a reader knows them by. The first is that of io/exporters/control-plan-ifc. */
    const SYSTEMS = {
      code: { system: 'Avfallsförordningen bilaga 3', source: 'Sveriges riksdag', edition: 'SFS 2020:614' },
      treatment: { system: 'Avfallsförordningen bilaga 1 och 2', source: 'Sveriges riksdag', edition: 'SFS 2020:614' },
      transport: { system: 'NFS 2020:5 4 §', source: 'Naturvårdsverket', edition: 'NFS 2020:5' },
      outcome: { system: 'Avfallets utfall', source: 'Dataspatium' },
    };
    const ROLES = { transporter: 'Avfallstransportör', receiver: 'Avfallsmottagare' };
    /** What the goal's IfcMetric is called. */ const METRIC = 'WasteRecoveryShare';
    /** Soil and stones: natural materials, left out of the recovery share (directive 2008/98/EC article 11.2 b). */ const NATURAL = '17 05 04';
    const clean = (v) => String(v === null || v === undefined ? '' : v).trim();
    const say = (key, p) => D.require('ui/i18n').t(key, p);
    /** A mass in kg above zero, or null. @param {any} v */
    const massOf = (v) => { const x = typeof v === 'number' ? v : Number(clean(v).replace(/\s/g, '').replace(',', '.')); return clean(v) !== '' && Number.isFinite(x) && x > 0 ? x : null; };

    /** @typedef {{code: string, name: string, kg?: number|null, elements?: Array<string|number>, key?: string, about?: string, treatment?: string, outcome?: string, transport?: string, transporter?: string, receiver?: string, from?: string, to?: string}} WasteItem
     *   key: the control point it comes from */
    const classes = (o) => {
      const lang = D.require('ui/i18n').language(); const out = [];
      const add = (kind, code, name) => out.push({ kind, code, name: clean(name).slice(0, 255) });
      const c = wasteCodes.get(o.code); if (c) add('code', c.code, wasteCodes.textOf(c.code, lang));
      const x = wasteCodes.treatment(o.treatment); if (x) add('treatment', x.code, (lang === 'sv' ? x.sv : x.en).replace(/\.$/, ''));
      const end = outcomeFor(o); if (end) add('outcome', end, say('logbook.waste.outcome.' + end));
      if (wasteCodes.TRANSPORTS.includes(o.transport)) add('transport', o.transport, say('logbook.waste.transport.' + o.transport));
      return out;
    };
    /** What became of it: what the treatment always gives, else what is said. A treatment that cannot give what is said gives nothing. @param {any} o */
    const outcomeFor = (o) => (wasteCodes.treatment(o.treatment) ? wasteCodes.outcomeOf(o.treatment, o.outcome) : wasteCodes.OUTCOMES.includes(o.outcome) ? o.outcome : '');
    const classSteps = (ref, o) => classes(o).map((x) => ({ tool: 'set_classification', args: Object.assign({ ids: [ref], code: x.code, name: x.name }, SYSTEMS[x.kind]) }));
    const actorSteps = (ref, o) => Object.keys(ROLES).filter((k) => clean(o[k])).map((k) => ({ tool: 'assign_actor', args: { ids: [ref], organization: clean(o[k]), role: 'USERDEFINED', user_role: ROLES[k] } }));
    const placeText = (o) => [clean(o.from) ? say('logbook.waste.at.from', { place: clean(o.from) }) : '', clean(o.to) ? say('logbook.waste.at.to', { place: clean(o.to) }) : ''].filter(Boolean).join(' ');

    /**
     * The steps of a waste plan, one task per item, with the plan first when the model has none. @param {any} read data/log-events' @param {any[]} ops the change set's steps
     * @param {WasteItem[]} items @returns {{steps: any[], refs: string[]}} refs: each item's task, counted from the list's own first step
     */
    function planSteps(read, ops, items) {
      if (read.old) throw new Error(say('logbook.event.err.old'));
      const steps = /** @type {any[]} */ ([]); const refs = /** @type {string[]} */ ([]); if (!items.length) return { steps, refs };
      const { step, schedule } = logSteps.plan(read, ops, PLAN, say('logbook.waste.schedule')); if (step) steps.push(step);
      for (const o of items) {
        const ref = 'new-' + (logSteps.refsIn(steps) + 1); refs.push(ref); const c = wasteCodes.get(o.code);
        steps.push({ tool: 'create_task', args: { schedule, name: clean(o.name) || wasteCodes.textOf(o.code), description: [clean(o.about), placeText(o)].filter(Boolean).join(' ') || null, predefined_type: 'DISPOSAL', identification: clean(o.key) || null } });
        const ids = Array.from(new Set(o.elements || [])); for (let i = 0; i < ids.length; i += logSteps.MOST_IDS) steps.push({ tool: 'assign_phase', args: { ids: ids.slice(i, i + logSteps.MOST_IDS), phase: ref } });
        steps.push(...classSteps(ref, o), ...actorSteps(ref, o)); const kg = massOf(o.kg);
        if (kg !== null) steps.push({ tool: 'create_resource', args: { name: clean(o.name) || wasteCodes.textOf(o.code), kind: 'material', identification: c ? c.code : null, tasks: [ref], quantity: { value: kg, unit: 'kg' } } });
      }
      return { steps, refs };
    }
    /**
     * The steps of one load taken away. @param {any} read @param {{parent: string, name: string, day: string, kg?: any, elements?: Array<string|number>, documents?: any[], about?: string, key?: string} & WasteItem} o
     *   parent: the plan's task; key: the control plan's verification it comes from @param {number} [at] how many refs the steps before make
     */
    function doneSteps(read, o, at = 0) {
      const c = wasteCodes.get(o.code); const kg = massOf(o.kg);
      const steps = logSteps.event({ schema: read.schema, parent: o.parent, identification: clean(o.key), name: o.name, kind: 'DISPOSAL', day: o.day, about: [clean(o.about), placeText(o)].filter(Boolean).join(' '), elements: o.elements || [], documents: o.documents || [],
        amounts: kg === null ? [] : [{ name: clean(o.name), code: c ? c.code : '', value: kg, unit: 'kg' }] }, at);
      const ref = `new-${at + 1}`; return steps.concat(classSteps(ref, o), actorSteps(ref, o));
    }
    /**
     * What the control plan has of waste and the model's waste plan has not: its points, and their verifications in kg. @param {any} read @param {any[]} ops @param {any[]} points data/control-plan's list
     * @returns {{points: any[], loads: Array<{point: any, parent: string, verification: any}>}} parent: the point's task in the model, '' when it is one of `points`
     */
    function lacking(read, ops, points) {
      const at = new Map(read.events.filter((e) => e.plan === PLAN && e.ident).map((e) => [e.ident.toLowerCase(), e.guid]));
      const waits = new Set(ops.filter((op) => op && op.tool === 'create_task' && op.identification).map((op) => String(op.identification).toLowerCase()));
      const has = (key) => at.has(String(key).toLowerCase()) || waits.has(String(key).toLowerCase());
      const own = points.filter((p) => p.wasteRef && p.status !== 'void');
      return { points: own.filter((p) => !has(p.guid)),
        // One whose point waits among the changes comes once those are saved: its task has no name to be found by before.
        loads: own.filter((p) => !waits.has(String(p.guid).toLowerCase())).flatMap((p) => p.verifications.filter((v) => /^kg$/i.test(clean(v.unit)) && massOf(v.value) !== null && !has(v.guid)).map((v) => ({ point: p, parent: at.get(String(p.guid).toLowerCase()) || '', verification: v }))) };
    }
    /**
     * The steps that take the control plan's waste into the model. A verification without a day is left and counted. @param {any} read @param {any[]} ops @param {ReturnType<typeof lacking>} from
     * @param {{idsOf: (guids: string[]) => Array<string|number>, documentsOf?: (v: any) => any[]}} o idsOf: the elements still in the model
     */
    function fromControl(read, ops, from, o) {
      const { steps, refs } = planSteps(read, ops, from.points.map((p) => Object.assign({}, p.wasteRef, { name: p.title, kg: p.wasteRef.massKg, key: p.guid, elements: o.idsOf(p.elements || []) })));
      let undated = 0;
      for (const { point, parent, verification: v } of from.loads) {
        const day = logEvents.dayOf(v.date); if (!day) { undated++; continue; }
        const under = parent || refs[from.points.indexOf(point)]; if (!under) continue;
        // The person who checked and the note stay in the control plan: they may name people.
        steps.push(...doneSteps(read, Object.assign({}, point.wasteRef, { parent: under, name: point.title, day, kg: v.value, key: v.guid, elements: o.idsOf(point.elements || []), documents: o.documentsOf ? o.documentsOf(v) : [] }), logSteps.refsIn(steps)));
      }
      return { steps, undated };
    }

    const codeIn = (e) => { const c = e.codes.map((x) => (x.system === SYSTEMS.code.system || !x.system || /avfall|waste/i.test(x.system) ? wasteCodes.get(x.code) : null)).find(Boolean) || e.amounts.map((a) => wasteCodes.get(a.code)).find(Boolean); return c ? c.code : ''; };
    const classIn = (e, kind) => { const x = e.codes.find((y) => y.system === SYSTEMS[kind].system); return x ? x.code : ''; };
    const actorIn = (e, kind) => e.actors.filter((a) => a.role === ROLES[kind]).map((a) => a.name).filter(Boolean).join(', ');
    /** The mass of an event: the sum of its amounts in kg, null when none is. */
    const kgIn = (e) => { const l = e.amounts.filter((a) => a.unit === 'kg' && typeof a.value === 'number'); return l.length ? l.reduce((n, a) => n + a.value, 0) : null; };
    /**
     * @typedef {{guid: string, day: string, kg: number|null, code: string, treatment: string, outcome: string, transport: string, transporter: string, receiver: string, documents: string[]}} WasteLoad
     * @typedef {{guid: string, key: string, name: string, code: string, hazardous: boolean, planned: number|null, elements: number[], guids: string[], plan: any, loads: WasteLoad[], weighed: number|null}} WasteRow
     */
    /** @returns {WasteLoad} */
    const loadOf = (e, code) => { const treatment = classIn(e, 'treatment'); return { guid: e.guid, day: e.day, kg: kgIn(e), code: codeIn(e) || code, treatment, outcome: outcomeFor({ treatment, outcome: classIn(e, 'outcome') }), transport: classIn(e, 'transport'), transporter: actorIn(e, 'transporter'), receiver: actorIn(e, 'receiver'), documents: e.documents.map((d) => d.name || d.identification || d.location) }; };
    /** The rows of the model's waste: the plan's tasks with their loads, and what was taken away without a plan. @param {any} read data/log-events' @returns {WasteRow[]} */
    function rowsOf(read) {
      const own = read.events.filter((e) => e.plan === PLAN || (!e.plan && e.kind === 'DISPOSAL')); const by = new Map(own.map((e) => [e.guid, e]));
      const top = (e) => { const seen = new Set(); let at = e; while (at.parent && by.has(at.parent) && !seen.has(at.guid)) { seen.add(at.guid); at = by.get(at.parent); } return at; };
      const rows = new Map();
      for (const e of own) if (top(e) === e) {
        const code = codeIn(e); const c = wasteCodes.get(code); const done = e.done; const load = loadOf(e, code);
        rows.set(e.guid, { guid: e.guid, key: e.ident || '', name: e.name, code, hazardous: !!c && c.hazardous, planned: done ? null : load.kg, elements: e.elements.map((x) => x.id), guids: e.elements.map((x) => x.guid), plan: load, loads: done ? [load] : [], weighed: null });
      }
      for (const e of own) { const at = top(e); const row = rows.get(at.guid); if (at !== e && e.done && row) row.loads.push(loadOf(e, row.code)); }
      for (const r of rows.values()) { r.loads.sort((a, b) => a.day.localeCompare(b.day)); r.weighed = sum(r.loads.map((l) => l.kg)); }
      return Array.from(rows.values()).sort((a, b) => (a.code || '99').localeCompare(b.code || '99') || a.name.localeCompare(b.name));
    }
    /** @param {Array<number|null>} list */ const sum = (list) => { const l = list.filter((x) => typeof x === 'number'); return l.length ? l.reduce((/** @type {number} */ a, b) => a + Number(b), 0) : null; };
    /** The same rows of the control plan's own points, for its documents. @param {any[]} points @returns {WasteRow[]} */
    const rowsOfPoints = (points) => points.filter((p) => p.wasteRef && p.status !== 'void').map((p) => {
      const w = p.wasteRef; const c = wasteCodes.get(w.code); const plan = Object.assign({ guid: '', day: '', kg: w.massKg, transporter: '', receiver: '', transport: '', treatment: '', documents: [] }, w, { outcome: outcomeFor(w) });
      const loads = p.verifications.filter((v) => /^kg$/i.test(clean(v.unit)) && massOf(v.value) !== null).map((v) => Object.assign({}, plan, { guid: v.guid, day: v.date, kg: massOf(v.value) }));
      return { guid: p.guid, key: p.guid, name: p.title, code: w.code, hazardous: !!c && c.hazardous, planned: typeof w.massKg === 'number' ? w.massKg : null, elements: [], guids: p.elements || [], plan, loads, weighed: sum(loads.map((l) => l.kg)) };
    });
    /**
     * What became of what was weighed. `share`: the part of the non-hazardous waste but soil and stones that was made ready for reuse, recycled or used as
     * backfill, the way article 11.2 b of directive 2008/98/EC counts; what is not known counts as not recovered, so the share is at least that. @param {WasteRow[]} rows
     * @returns {{planned: number|null, weighed: number|null, outcomes: Array<{outcome: string, kg: number, part: number}>, unknown: number, unweighed: number, unplanned: number, hazardous: number|null, share: number|null, unsure: boolean}}
     *   unknown: kg whose end is not said, or only stored or sorted; unweighed: loads without a mass; unplanned: planned rows without a mass; unsure: whether the share may be higher
     */
    function account(rows) {
      const loads = rows.flatMap((r) => r.loads); const weighed = sum(loads.map((l) => l.kg)); const of = (o) => sum(loads.filter((l) => l.outcome === o).map((l) => l.kg));
      const outcomes = wasteCodes.OUTCOMES.filter((o) => o !== 'interim').map((o) => ({ outcome: o, kg: of(o), part: 0 })).filter((x) => x.kg !== null).map((x) => ({ outcome: x.outcome, kg: Number(x.kg), part: Number(x.kg) / Number(weighed) }));
      const unknown = sum(loads.filter((l) => !l.outcome || l.outcome === 'interim').map((l) => l.kg)) || 0;
      const counted = loads.filter((l) => { const c = wasteCodes.get(l.code); return !(c && c.hazardous) && l.code !== NATURAL; }); const all = sum(counted.map((l) => l.kg));
      const again = sum(counted.filter((l) => ['reuse', 'recycling', 'backfilling'].includes(l.outcome)).map((l) => l.kg)) || 0;
      return { planned: sum(rows.map((r) => r.planned)), weighed, outcomes, unknown, unweighed: loads.filter((l) => l.kg === null).length, unplanned: rows.filter((r) => r.plan && !(r.loads.length && r.loads[0].guid === r.guid) && r.planned === null).length,
        hazardous: sum(loads.filter((l) => { const c = wasteCodes.get(l.code); return !!c && c.hazardous; }).map((l) => l.kg)), share: all ? again / all : null, unsure: counted.some((l) => l.kg === null || !l.outcome || l.outcome === 'interim') };
    }
    /** The step that sets the goal, a share from 0 to 1: a new objective, or the one there is changed. @param {any} read @param {any[]} ops @param {number} share */
    function goalStep(read, ops, share) {
      if (!(share > 0 && share <= 1)) throw new Error(say('logbook.waste.goal.err'));
      const metrics = [{ name: METRIC, benchmark: 'GREATERTHANOREQUALTO', value: share }];
      const waits = ops.find((op) => op && op.tool === 'create_objective' && (op.metrics || []).some((m) => m.name === METRIC)); const has = waits || read.goal;
      return has ? { tool: 'edit_objective', args: { objective: has.name, metrics } } : { tool: 'create_objective', args: { name: say('logbook.waste.goal.name'), description: say('logbook.waste.goal.about'), metrics } };
    }
    /** Elements with the parts aggregated in them, however deep, but those with a status of their own and what is in them. @param {any} read @param {number[]} ids @param {number[]} apart @returns {number[]} */
    function withParts(read, ids, apart) {
      const parts = new Map(); for (const [part, whole] of read.wholes || []) parts.set(whole, (parts.get(whole) || []).concat(part));
      const own = new Set(apart); const out = new Set(ids); for (const id of out) for (const x of parts.get(id) || []) if (!own.has(x)) out.add(x);
      return Array.from(out);
    }
    /** Which elements the events or plans tell of: by themselves, by the whole they are a part of, or by all their parts. @param {any} read @returns {(id: number) => boolean} */
    function toldOf(read) {
      const known = new Set(read.events.flatMap((e) => e.elements.map((x) => x.id))); const wholes = read.wholes || new Map(); const parts = new Map(); for (const [part, whole] of wholes) parts.set(whole, (parts.get(whole) || []).concat(part));
      const down = (id, n = 0) => known.has(id) || (n < 50 && parts.has(id) && parts.get(id).every((x) => down(x, n + 1)));
      return (id) => { let n = 0; for (let at = wholes.get(id); at !== undefined && n < 50; at = wholes.get(at), n++) if (known.has(at)) return true; return down(id); };
    }
    return { withParts, toldOf, PLAN, SYSTEMS, ROLES, METRIC, NATURAL, massOf, outcomeFor, planSteps, doneSteps, lacking, fromControl, rowsOf, rowsOfPoints, account, goalStep };
  });
})();
