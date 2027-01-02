// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The mandatory ventilation control (obligatorisk ventilationskontroll, OVK; P-381): whether a building needs one, how often, when
 * the next is due and who may do it, from what the person says of the building and its ventilation.
 * - PBL 8 kap. 25 § and PBF 5 kap. 1 §: the owner has the system controlled before it is taken in use and regularly after that; one-
 *   and two-dwelling houses have no recurring control.
 * - BFS 2011:16 as it reads after BFS 2025:6 (OVK 5, in force 2025-07-01): 2 § the buildings without a control, 3 § table 1 with the
 *   intervals and the day the next one is counted from, 6 § the certificate the controller needs.
 * A control made before its day moves the next one: it is counted from the day it was made. One made too late does not: the next is
 * counted from the day it should have been made (3 § second paragraph). The municipality may postpone a control (4 §), which the person
 * says. A model with several ventilation systems has one control for each (P-3348); a system nothing has been said of takes what was said of the
 * building. The days counted are kept among the logbooks' days for the notice in the top bar (data/log-due, P-3334), and the upkeep in the
 * logbook counts an OVK by the same rule (data/upkeep). Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ventilation-control', ['data/datasets', 'data/rulesets', 'data/control-due', 'data/log-due', 'data/log-events'], (datasets, rulesets, controlDue, logDue, logEvents) => {
    /** The groups of buildings the regulation tells apart: one or two dwellings, care and schools, others, and those left out (2 §). */
    const BUILDINGS = ['small', 'care', 'other', 'farm', 'industry', 'defence'];
    /** Natural draught, exhaust fans, exhaust with heat recovery, supply and exhaust fans, and those with heat recovery. */
    const SYSTEMS = ['S', 'F', 'FX', 'FT', 'FTX'];
    /** What IFC calls a system that moves air. */
    const AIR = ['VENTILATION', 'EXHAUST', 'AIRCONDITIONING'];
    const LEFT_OUT = ['farm', 'industry', 'defence'];
    /** Whether something is the mandatory ventilation control, by its name. @param {string} name */
    const isOvk = (name) => /(?<!\p{L})ovk(?!\p{L})|ventilationskontroll/iu.test(name);
    const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

    /** A day a number of years later; 29 February becomes the 28th, so that the interval is never exceeded. @param {string} day @param {number} years */
    function addYears(day, years) {
      const [y, m, d] = day.split('-').map(Number);
      const last = new Date(Date.UTC(y + years, m, 0)).getUTCDate();
      return `${String(y + years).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
    }

    /**
     * The day the next control is to be made by, and the day it is counted from: the last one's, or the day that one was due when it came too late (3 § second paragraph).
     * @param {string} last @param {string} due '' when it is not known @param {number} years @returns {{next: string, from: 'last'|'due'}}
     */
    const nextOf = (last, due, years) => { const late = !!due && last > due; return { next: addYears(late ? due : last, years), from: late ? 'due' : 'last' }; };

    /**
     * What applies to a building.
     * @param {{building?: string, system?: string, last?: string, due?: string, later?: string}} facts last: the day of the last control; due: the
     *   day it should have been made at the latest, when that is known; later: the day the municipality has decided, which counts only when it is after the day counted
     * @param {string} [today] YYYY-MM-DD
     * @returns {{needed: 'yes'|'first'|'no', why: string, years: number|null, certificate: string, next: string, from: 'last'|'due'|'later'|'', overdue: boolean}|null}
     *   needed: first: only before the system is taken in use; why: the key of the reason; certificate: N or K; from: the day the next
     *   one is counted from; null when the building or the system is not told
     */
    function judge(facts, today = controlDue.today()) {
      const building = String((facts && facts.building) || ''); const system = String((facts && facts.system) || '');
      const out = { needed: /** @type {'yes'|'first'|'no'} */ ('no'), why: '', years: /** @type {number|null} */ (null), certificate: '', next: '', from: /** @type {'last'|'due'|'later'|''} */ (''), overdue: false };
      if (!BUILDINGS.includes(building)) return null;
      if (LEFT_OUT.includes(building)) return Object.assign(out, { why: building });
      if (!SYSTEMS.includes(system)) return null;
      if (building === 'small' && (system === 'S' || system === 'F')) return Object.assign(out, { why: 'small' });
      out.certificate = building === 'small' || !system.startsWith('FT') ? 'N' : 'K';
      if (building === 'small') return Object.assign(out, { needed: /** @type {'first'} */ ('first'), why: 'first' });
      out.needed = 'yes'; out.why = building === 'care' ? 'care' : system.startsWith('FT') ? 'fans' : 'exhaust';
      out.years = rulesets.valuesOf('se-ventilation-ovk').years[out.why];
      const last = isDay(facts.last) ? String(facts.last) : '';
      if (!last) return out;
      const due = isDay(facts.due) ? String(facts.due) : '';
      Object.assign(out, nextOf(last, due, out.years));
      if (isDay(facts.later) && String(facts.later) > out.next) Object.assign(out, { next: String(facts.later), from: 'later' });
      out.overdue = out.next < today;
      return out;
    }

    const own = (v) => ({ system: SYSTEMS.includes(v && v.system) ? v.system : '', last: isDay(v && v.last) ? v.last : '', due: isDay(v && v.due) ? v.due : '', later: isDay(v && v.later) ? v.later : '' });
    /** @typedef {{system: string, last: string, due: string, later: string}} OvkOwn what is said of one system */
    /** @typedef {OvkOwn & {building: string, systems: Record<string, OvkOwn>}} OvkKept what is said of the building, and by GlobalId of the systems that have answers of their own */
    /** @param {any} v @returns {OvkKept} */
    const clean = (v) => Object.assign({ building: BUILDINGS.includes(v && v.building) ? v.building : '' }, own(v), { systems: Object.fromEntries(Object.entries((v && v.systems) || {}).map(([guid, x]) => [guid, own(x)])) });
    /** What is said of one system, or of the building when it has no answers of its own. @param {OvkKept} kept @param {string} [guid] */
    const factsOf = (kept, guid = '') => Object.assign({ building: kept.building }, own((guid && kept.systems[guid]) || kept));
    /** What the person has said of a model's building, kept in the model's dataset. @param {string} id */
    async function read(id) { return clean((await datasets.ensureOpen(id)).meta.ventilationControl); }
    /** Keep it. @param {string} id @param {any} facts @param {string[]} [guids] the model's systems */
    async function keep(id, facts, guids = []) { await datasets.updateMeta(id, { ventilationControl: clean(facts) }, { quiet: true }); await remind(id, facts, guids); }
    /** The days for the notice in the top bar, one for each system, none when no control comes back. @param {string} id @param {any} facts @param {string[]} [guids] */
    async function remind(id, facts, guids = []) { const kept = clean(facts); await logDue.keep(id, 'ovk', (guids.length ? guids : ['']).map((g) => { const r = judge(factsOf(kept, g)); return r ? r.next : ''; })); }
    /**
     * The model's ventilation systems by name, those in another one left out: they are controlled with it. Pure. @param {any} log data/log-events'
     * @returns {Array<{guid: string, name: string, parts: number[]}>} parts: its elements, those of the systems in it too
     */
    function systemsOf(log) {
      const air = ((log && log.groups) || []).filter((g) => /^IFCDISTRIBUTION(SYSTEM|CIRCUIT)$/.test(g.cls) && AIR.includes(g.kind)); const by = new Map(log.groups.map((g) => [g.id, g])); const inside = new Set(); const under = new Map(); for (const [part, top] of log.wholes || []) if (by.has(part) && by.has(top)) under.set(top, (under.get(top) || []).concat(part));
      const whole = (g) => { const all = new Set([g.id]); for (const id of all) { for (const x of by.has(id) ? by.get(id).members : []) all.add(x); for (const x of under.get(id) || []) all.add(x); } all.delete(g.id); return all; };
      const rows = air.map((g) => ({ g, all: whole(g) })); for (const x of rows) for (const y of rows) if (x !== y && x.all.has(y.g.id) && !inside.has(x.g.id)) inside.add(y.g.id);
      return rows.filter((x) => !inside.has(x.g.id)).map(({ g, all }) => ({ guid: g.guid, name: g.name || g.guid, parts: Array.from(all).filter((id) => !by.has(id)) })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    /** The ventilation systems of a model's file, none when it has no such system or no file. @param {string} id */
    async function systems(id) {
      const { engine } = await datasets.ensureOpen(id); const r = await engine.exec("select 1 from _entities where upper(typ) in ('IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT') limit 1").catch(() => []);
      const file = r[0] && r[0].values.length ? await D.require('data/model').original(id) : null; return file ? systemsOf(await logEvents.load(file.bytes)) : [];
    }
    /**
     * How many air-to-air heat recovery units and fans the model has, and which the units are: a hint of the system, never the answer. @param {string} id
     * @returns {Promise<{recovery: number, fans: number, units: number[]}>}
     */
    async function hint(id) {
      // Of all the file has, also those without a place or a form.
      const r = await (await datasets.ensureOpen(id)).engine.exec("select id, lower(typ) from _entities where lower(typ) in ('ifcairtoairheatrecovery', 'ifcfan')").catch(() => []); const rows = r[0] ? r[0].values : [];
      const units = rows.filter((x) => x[1] !== 'ifcfan').map((x) => Number(x[0])); return { recovery: units.length, fans: rows.length - units.length, units };
    }

    /** The day the next control of each system is due by, those without one left out. @param {string} id @returns {Promise<Array<{guid: string, name: string, day: string}>>} guid: the dataset's id for a building without systems */
    async function nextDays(id) {
      const [kept, found] = await Promise.all([read(id), systems(id)]);
      return (found.length ? found : [{ guid: '', name: '' }]).map((s) => { const r = judge(factsOf(kept, s.guid)); return { guid: s.guid || id, name: s.name, day: r ? r.next : '' }; }).filter((x) => x.day);
    }
    /** The elements and types that tell of ventilation. */
    const AIR_PARTS = ['FAN', 'AIRTERMINAL', 'DUCTSEGMENT', 'DUCTFITTING', 'AIRTOAIRHEATRECOVERY'].flatMap((x) => ['IFC' + x, `IFC${x}TYPE`]);
    /** Whether a model has ventilation: a part of it, or a system of it. @param {string} id @returns {Promise<boolean>} */
    async function ventilated(id) {
      const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(`select 1 from _entities where upper(typ) in (${AIR_PARTS.map((x) => `'${x}'`).join(', ')}) limit 1`).catch(() => []);
      return !!(r[0] && r[0].values.length) || (await systems(id)).length > 0;
    }
    /**
     * The point about the first control that a control plan may be given (P-3349), null when the model has no ventilation, the plan has such a point or what is said of the
     * building leaves it without a control. The control is made whatever the plan says, and the plan makes it neither more nor less mandatory.
     * @param {string} id @param {any[]} points data/control-plan's
     */
    async function planPoint(id, points) {
      if (points.some((p) => p.kind === 'point' && (p.role === 'ventilation' || isOvk(p.title)))) return null;
      const kept = await read(id); const said = (Object.keys(kept.systems).length ? Object.keys(kept.systems) : ['']).map((g) => judge(factsOf(kept, g))); if (said.every((r) => !!r && r.needed === 'no') || !(await ventilated(id))) return null;
      return { kind: 'point', title: D.t('ovk.plan.title'), role: 'ventilation', requirement: D.t('ovk.plan.requirement'), method: 'inspection', documentation: 'protocol', stage: D.t('ovk.plan.stage'), properties: [3] };
    }

    return { BUILDINGS, SYSTEMS, isOvk, nextDays, ventilated, planPoint, addYears, nextOf, judge, factsOf, read, keep, remind, systemsOf, systems, hint };
  });
})();
