// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The stages of a Swedish plan (P-380): where a detailed or comprehensive plan stands on its way from draft to legal force (PBL 3 kap.
 * 7–20 §§ and 5 kap. 6–32 §§: samråd, granskning, antagande, laga kraft), which of the workspace's other plans are the same plan at
 * another stage, and what differs between two of them.
 * - `stageOf(facts)`: the stage by the status' words, else by the dates; '' when neither says.
 * - `versionsOf(ds, list)`: the same plan by its identity, else by its designation or its name, never across two municipalities.
 * - `compare(from, to, slag)`: by provision (or a comprehensive plan's area), not by the objects' ids, which a new file of the plan may
 *   give anew: how many areas and square metres each has, those added and removed, and a provision whose value changed told as changed.
 * Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-stages', ['data/plan', 'data/datasets', 'data/geo', 'data/approval-words'], (plan, datasets, geo, statusWords) => {
    /** The stages in their order; a repealed or replaced plan stands after them. A simplified procedure has no granskning. */
    const STAGES = ['arbete', 'samrad', 'granskning', 'antagen', 'lagakraft'];
    const ENDED = 'upphavd';
    /** The words of a status, the furthest stage first ("Antagen, laga kraft 2024" has gained legal force). */
    const REACHED = [[ENDED, 'upph[aä]v\\p{L}*|ersatt\\p{L}*'], ['lagakraft', 'laga ?kraft\\p{L}*|g[aä]llande'], ['antagen', 'antagen|antaget|antagna|antagits|[oö]verklag\\p{L}*']];
    const WORDS = [['granskning', /granskning|utst[aä]ll/i],
      ['samrad', /samr[aå]d/i], ['arbete', /p[aå]g[aå]ende|p[aå]b[oö]rja|utkast|planf[oö]rslag|f[oö]rslag|uppdrag/i]];
    const IN_FORCE = 'laga ?kraft\\p{L}*|antagen|antaget|antagna|vedtaget|í gildi|voimassa|in kraft|wirksam|rechtskräftig';
    /** Whether a plan's status says that it is adopted or in force, in any of the lands' words; "ej antagen" does not (13 is the national specification's code). @param {any} status */
    const adopted = (status) => str(status) === '13' || statusWords.said(status, IN_FORCE) === true;
    /** A square metre of difference is the drawing's, not the plan's. */
    const SAME_M2 = 1;
    const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const fold = (v) => str(v).toLowerCase().replace(/\s+/g, ' ');
    const day = (v) => { const m = /^\d{4}-\d{2}-\d{2}/.exec(str(v)); return m ? m[0] : ''; };

    /** The stage a plan's facts tell. @param {any} facts the dataset's `plan` @returns {string} a stage, 'upphavd' or '' */
    function stageOf(facts) {
      // A change of a comprehensive plan (data/plan-change) stands where its own matter does, whatever the plan it changes says.
      if (facts && facts.andring && STAGES.includes(facts.andring.skede)) return facts.andring.skede;
      const f = facts || {}; const status = str(f.status);
      const hit = REACHED.find(([, words]) => statusWords.said(status, words)) || WORDS.find(([, re]) => /** @type {RegExp} */ (re).test(status));
      if (hit) return hit[0];
      return day(f.datumLagakraft) ? 'lagakraft' : day(f.datumAntagande) ? 'antagen' : day(f.datumPaborjat) ? 'arbete' : '';
    }
    /** The day a plan reached a stage, as far as its facts tell. @param {any} facts @param {string} stage */
    function dayOf(facts, stage) {
      const f = facts || {};
      if (f.andring && STAGES.includes(f.andring.skede)) return day((f.andring.dagar || {})[stage]);
      if (stage === 'lagakraft' && day(f.datumLagakraft)) return day(f.datumLagakraft);
      if (stage === 'antagen' && day(f.datumAntagande)) return day(f.datumAntagande);
      if (stage === 'arbete' && day(f.datumPaborjat)) return day(f.datumPaborjat);
      return stage && stage === stageOf(f) ? day(f.datumPlanhandelse) || day(f.datumStatusforandring) : '';
    }
    const id = (f) => fold(f.objektid).replace(/[{}]/g, '');
    /** Whether two plans' facts are of one plan. @param {any} a @param {any} b */
    function samePlan(a, b) {
      if (!a || !b || (a.slag || 'detaljplan') !== (b.slag || 'detaljplan')) return false;
      if (id(a) && id(a) === id(b)) return true;
      const place = (key) => { const x = fold(a[key]); const y = fold(b[key]); return x && y ? x === y : null; };
      const code = place('kommunkod'); const town = place('kommun');
      if (code === false || (code === null && town === false)) return false;
      if (fold(a.beteckning) && fold(b.beteckning)) return fold(a.beteckning) === fold(b.beteckning);
      return !!fold(a.namn) && fold(a.namn) === fold(b.namn);
    }
    const swedish = (f) => !!f && (!f.land || f.land === 'SE');
    /**
     * The workspace's other files of the same plan, from the earliest stage.
     * @param {any} ds the plan's summary @param {any[]} list the workspace's datasets
     * @returns {Array<{id: string, name: string, stage: string, day: string, status: string}>}
     */
    function versionsOf(ds, list) {
      if (!ds || !swedish(ds.plan)) return [];
      const rank = (x) => (x.stage === ENDED ? STAGES.length : STAGES.indexOf(x.stage));
      return (list || []).filter((d) => d && d.id !== ds.id && d.kind === 'plan' && !d.trashed && swedish(d.plan) && samePlan(ds.plan, d.plan))
        .map((d) => { const stage = stageOf(d.plan); return { id: d.id, name: str(d.name), stage, day: dayOf(d.plan, stage), status: str(d.plan.status) }; })
        .sort((a, b) => rank(a) - rank(b) || a.day.localeCompare(b.day) || a.name.localeCompare(b.name, 'sv'));
    }

    // ---- what differs ------------------------------------------------------------------------------------------------
    const areaOf = (row) => (row.geometri ? plan.areaM2(geo.parseGeometry(row.geometri)) : 0);
    /** A row's words, and what it is a value of: a provision by its catalogue entry or its text without figures. */
    function tellRow(row, slag) {
      if (slag === 'oversiktsplan') {
        const text = [row.namn || row.innehallstyp, row.precisering].map(str).filter(Boolean).join(': ');
        return { text, key: fold([row.tema, row.innehallstyp, text].join('|')), of: str(row.namn) ? fold([row.tema, row.innehallstyp, row.namn].join('|')) : '' };
      }
      const text = [row.beteckning, plan.shownTemplate(row.formulering)].map(str).filter(Boolean).join(' ') || (row.objekttyp === 'planomrade' ? D.t('plan.type.planomrade') : str(row.objekttyp));
      // The plan area is one thing whatever its text says; a provision is known by its catalogue entry when it has one.
      if (row.objekttyp === 'planomrade') return { text, key: 'planomrade', of: '' };
      const heights = [row.underkant, row.overkant].map(str).join('–');
      return { text, key: fold([row.objekttyp, text, heights].join('|')), of: fold([row.objekttyp, row.katalogreferens || text.replace(/[\d.,]+/g, '#')].join('|')) };
    }
    /** @param {any[]} rows @param {string} slag @returns {Map<string, {text: string, of: string, count: number, area: number, rows: any[]}>} */
    function sums(rows, slag) {
      const out = new Map();
      for (const row of rows) {
        const x = tellRow(row, slag);
        const s = out.get(x.key) || { text: x.text, of: x.of, count: 0, area: 0, rows: [] };
        s.count += 1; s.area += areaOf(row); s.rows.push(row); out.set(x.key, s);
      }
      return out;
    }
    /**
     * What differs from one stage of a plan to a later one.
     * @param {any[]} from the earlier plan's rows (data/plan.fromRows) @param {any[]} to the later one's @param {string} [slag]
     * @param {{rows?: boolean}} [options] rows: each side has its rows too (a plan's website draws them)
     * @returns {{added: any[], removed: any[], changed: Array<{from: any, to: any}>, moved: Array<{from: any, to: any}>, same: number}}
     *   each side as {text, count, area}; changed: one provision with another value; moved: the same words with other areas; same:
     *   the provisions that are alike
     */
    function compare(from, to, slag = 'detaljplan', options = {}) {
      const told = (s) => Object.assign({ text: s.text, count: s.count, area: Math.round(s.area) }, options.rows ? { rows: s.rows } : {});
      const a = sums(from, slag); const b = sums(to, slag);
      const out = { added: /** @type {any[]} */ ([]), removed: /** @type {any[]} */ ([]), changed: /** @type {any[]} */ ([]), moved: /** @type {any[]} */ ([]), same: 0 };
      for (const [key, x] of a) {
        const y = b.get(key);
        if (!y) continue;
        if (x.count === y.count && Math.abs(x.area - y.area) <= SAME_M2) out.same += 1; else out.moved.push({ from: told(x), to: told(y) });
      }
      const gone = Array.from(a).filter(([key]) => !b.has(key)).map(([, x]) => x);
      const come = Array.from(b).filter(([key]) => !a.has(key)).map(([, x]) => x);
      const used = new Set();
      for (const x of gone) {
        // Told as changed only when it is the one provision of its sort on both sides; two of a sort may have changed places.
        const match = x.of && gone.filter((y) => y.of === x.of).length === 1 ? come.filter((y) => y.of === x.of) : [];
        if (match.length === 1) { used.add(match[0]); out.changed.push({ from: told(x), to: told(match[0]) }); } else out.removed.push(told(x));
      }
      for (const y of come) if (!used.has(y)) out.added.push(told(y));
      return out;
    }

    /** A plan dataset's rows. @param {string} dsId */
    async function rowsOf(dsId) {
      const names = (await datasets.columns(dsId)).map((c) => c.name);
      const r = await (await datasets.ensureOpen(dsId)).engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ${plan.orderOf(names)}`);
      return plan.fromRows(names, r[0] ? r[0].values : []);
    }

    return { adopted, STAGES, ENDED, stageOf, dayOf, samePlan, versionsOf, compare, rowsOf };
  });
})();
