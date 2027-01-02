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
 * counted from the day it should have been made (3 § second paragraph). The municipality may postpone a control (4 §), which the app
 * cannot know. The day counted is kept among the logbooks' days for the notice in the top bar (data/log-due, P-3334), and the upkeep in the
 * logbook counts an OVK by the same rule (data/upkeep). Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ventilation-control', ['data/datasets', 'data/rulesets', 'data/control-due', 'data/log-due'], (datasets, rulesets, controlDue, logDue) => {
    /** The groups of buildings the regulation tells apart: one or two dwellings, care and schools, others, and those left out (2 §). */
    const BUILDINGS = ['small', 'care', 'other', 'farm', 'industry', 'defence'];
    /** Natural draught, exhaust fans, exhaust with heat recovery, supply and exhaust fans, and those with heat recovery. */
    const SYSTEMS = ['S', 'F', 'FX', 'FT', 'FTX'];
    const LEFT_OUT = ['farm', 'industry', 'defence'];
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
     * @param {{building?: string, system?: string, last?: string, due?: string}} facts last: the day of the last control; due: the
     *   day it should have been made at the latest, when that is known
     * @param {string} [today] YYYY-MM-DD
     * @returns {{needed: 'yes'|'first'|'no', why: string, years: number|null, certificate: string, next: string, from: 'last'|'due'|'', overdue: boolean}|null}
     *   needed: first: only before the system is taken in use; why: the key of the reason; certificate: N or K; from: the day the next
     *   one is counted from; null when the building or the system is not told
     */
    function judge(facts, today = controlDue.today()) {
      const building = String((facts && facts.building) || ''); const system = String((facts && facts.system) || '');
      const out = { needed: /** @type {'yes'|'first'|'no'} */ ('no'), why: '', years: /** @type {number|null} */ (null), certificate: '', next: '', from: /** @type {'last'|'due'|''} */ (''), overdue: false };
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
      out.overdue = out.next < today;
      return out;
    }

    const clean = (v) => ({ building: BUILDINGS.includes(v && v.building) ? v.building : '', system: SYSTEMS.includes(v && v.system) ? v.system : '',
      last: isDay(v && v.last) ? v.last : '', due: isDay(v && v.due) ? v.due : '' });
    /** What the person has said of a model's building, kept in the model's dataset. @param {string} id */
    async function read(id) { return clean((await datasets.ensureOpen(id)).meta.ventilationControl); }
    /** Keep it. @param {string} id @param {any} facts */
    async function keep(id, facts) { await datasets.updateMeta(id, { ventilationControl: clean(facts) }, { quiet: true }); await remind(id, facts); }
    /** The day for the notice in the top bar, none when no control comes back. @param {string} id @param {any} facts */
    async function remind(id, facts) { const r = judge(clean(facts)); await logDue.keep(id, 'ovk', [r ? r.next : '']); }
    /**
     * How many air-to-air heat recovery units and fans the model has: a hint of the system, never the answer. @param {string} id
     * @returns {Promise<{recovery: number, fans: number}>}
     */
    async function hint(id) {
      const r = await (await datasets.ensureOpen(id)).engine.exec("select sum(lower(typ) = 'ifcairtoairheatrecovery'), sum(lower(typ) = 'ifcfan') from data");
      const row = (r[0] && r[0].values[0]) || [];
      return { recovery: Number(row[0]) || 0, fans: Number(row[1]) || 0 };
    }

    return { BUILDINGS, SYSTEMS, addYears, nextOf, judge, read, keep, remind, hint };
  });
})();
