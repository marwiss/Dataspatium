// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which edition of a rule holds for a case (P-364): the Swedish building rules that changed on a day and may still be used in their
 * older wording for a while, by the day the application or notification came in to the municipality. A new edition is a line here and
 * the old one stays, so that an older case is still tried by its own rules. The day is the control plan's (Uppgifter om projektet)
 * where the model has one, else what the person writes, kept in the browser; without a day today's is used, and it is said.
 *
 * The transitional provisions, read in the original at rinfo.boverket.se 2026-12-23:
 * - BFS 2026:9 (energy): in force 2026-10-01 and repeals BBR (BFS 2011:6), which may be applied to work whose application or
 *   notification comes in before 2027-10-01, or that needs neither and begins before that day (points 1–3).
 * - BFS 2024:14 (BBR 31), points 1–3, to which BFS 2024:7, 2024:8, 2024:9 and 2024:10 refer: the new regulations are in force
 *   2025-07-01; the older provisions may be applied when the application or notification comes in before 2026-07-01 (or the work
 *   begins before it when neither is needed), and then all of them together; work with a permit decided before 2025-07-01 follows
 *   the older ones.
 * - Lag (2026:2154), read in the original at svenskforfattningssamling.se 2026-12-23: in force 2027-03-01 without a transitional
 *   provision; an application for a preliminary decision then has a list of its own (9 kap. 87 § PBL) and 86 § is for permits only.
 * - Lag (2026:746) and Förordning (2026:1265), read there the same day: in force 2027-01-01, cases begun before go on by the older
 *   wording (point 2). BFS 2026:13 (solar technology), read at rinfo.boverket.se: in force 2027-01-01, and the older provisions may
 *   be applied to work whose application or notification comes in, or which begins, before 2027-10-01.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rule-dates', ['platform/storage/idb', 'data/datasets', 'data/control-plan', 'data/rulesets'], (idb, datasets, plan, rulesets) => {
    /** An entry of the register as an edition by day. */
    const plain = (/** @type {any} */ s) => Object.assign({ id: s.key }, s.from ? { from: s.from } : {}, s.before ? { before: s.before } : {});
    /** The editions of a Swedish subject in the register (data/rulesets), `from`: in force that day, `before`: for a case that came in before that day. @param {string} subject */
    const family = (subject) => rulesets.list('SE', subject).map(plain);
    /** `building`: the rules that changed together on 2025-07-01, which a case follows as one; `deviation`: by the day of the decision (data/rulesets DEVIATION). */
    const FAMILIES = { energy: family('energy'), building: family('safety'), application: family('application'), works: rulesets.WORKS.map(plain), deviation: rulesets.DEVIATION.map(plain) };
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    const KEY = 'rule-dates';
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    /** Whether a text is a day of the calendar: Safari has no date at all for 31 February, where the others give 3 March. @param {any} v */
    const isDay = (v) => DAY.test(String(v)) && Number.isFinite(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

    /**
     * The editions of a family for a case of a day, oldest first.
     * @param {'energy'|'building'|'application'|'works'|'deviation'} family @param {string} day YYYY-MM-DD
     * @returns {{open: string[], coming: string[], past: string[]}} `open` those that may be used: one, or two while the person chooses
     */
    function editions(family, day) {
      const out = { open: /** @type {string[]} */ ([]), coming: /** @type {string[]} */ ([]), past: /** @type {string[]} */ ([]) };
      for (const e of /** @type {Array<{id: string, from?: string, before?: string}>} */ (FAMILIES[family])) (e.from && day < e.from ? out.coming : e.before && day >= e.before ? out.past : out.open).push(e.id);
      return out;
    }

    /**
     * The day of a model's case. @param {string} id @returns {Promise<{day: string, from: 'plan'|'own'|'today'}>}
     */
    async function dayOf(id) {
      try {
        // Read as it is: a model without a control plan gets no tables for one by being asked.
        const { engine } = await datasets.ensureOpen(id);
        const has = await engine.exec(`select count(*) from sqlite_master where type = 'table' and name = '${plan.INFO}'`);
        if (has[0] && Number(has[0].values[0][0])) {
          const r = await engine.exec(`select value from ${plan.INFO} where key = 'project'`);
          const applied = r[0] ? (JSON.parse(String(r[0].values[0][0])) || {}).applied : '';
          if (isDay(applied)) return { day: applied, from: 'plan' };
        }
      } catch (err) { D.log('rule-dates', err); }
      const own = ((await idb.getSetting(KEY, {})) || {})[id];
      return isDay(own) ? { day: own, from: 'own' } : { day: today(), from: 'today' };
    }
    /** Keeps the day the person wrote; '' forgets it. @param {string} id @param {string} day */
    async function setDay(id, day) {
      await idb.changeSetting(KEY, {}, (was) => { const all = Object.assign({}, was); if (isDay(day)) all[id] = day; else delete all[id]; return all; });
    }
    return { FAMILIES, isDay, today, editions, dayOf, setDay };
  });
})();
