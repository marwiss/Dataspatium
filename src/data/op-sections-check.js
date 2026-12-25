// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A comprehensive plan's links to its text, tried before the plan is delivered (P-390): the rules OP-048 and OP-050 of Lantmäteriet's
 * objekttypskatalog Översiktsplan 1.0, the platform-independent model (LM2026/051488, 2026-12-04, 3.1.5 and 3.1.6). In an adopted plan of
 * digital origin the content of some types refers to at least one document section of the type Ställningstagande, and that of others
 * to one of the type Beskrivning. The national platform does not try these rules when a plan is uploaded, so nobody else says so.
 *
 * The types are the content's groups in ÖP-katalogen, as viz/op-symbols reads them of a row. A link to the whole plan is no link of
 * the object's. A link without a type counts for neither, and is said. For a plan not yet adopted the lacks are information.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-sections-check', ['data/datasets', 'data/plan', 'data/plan-links', 'viz/op-symbols'], (datasets, plan, planLinks, opSymbols) => {
    const BOTH = ['ovrigaforhallandeavvasentligbetydelse', 'konsekvenser', 'sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden', 'miljokvalitetsnormer'];
    const RULES = [
      { id: 'OP-048', type: 'Ställningstagande', groups: new Set([...BOTH, 'avvikelsefranregionplan', 'bostadsforsorjning', 'klimatrelateradrisk', 'lis', 'markochvattenanvandning', 'mellankommunalaochregionalaintressen', 'malplanprogram', 'utvecklingsinriktning', 'riksintressenop']) },
      { id: 'OP-050', type: 'Beskrivning', groups: new Set([...BOTH, 'riksintressen']) },
    ];
    /** The plan's events from which the rules apply. */
    const ADOPTED = ['antagen', 'fastställd som aktuell', 'fastställd som inaktuell', 'angivet innehåll fastställt som inaktuellt', 'ersatt av ny plan'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const fold = (v) => str(v).replace(/\s+/g, ' ').trim().toLowerCase();
    const quote = (name) => '"' + name.replace(/"/g, '""') + '"';

    /**
     * Whether the rules apply: 'yes', 'later' (not adopted), 'origin' (adopted, but the plan does not say that it is of digital
     * origin) or 'no' (it says that it is not). @param {any} info the dataset's `plan` @returns {'yes'|'later'|'origin'|'no'}
     */
    function applies(info) {
      const p = info || {};
      // A plan read from GeoJSON or a GeoPackage has the answer as true or false; a new one may have none.
      if (p.digitaltUrsprung === false) return 'no';
      if (!ADOPTED.includes(fold(p.status))) return 'later';
      return p.digitaltUrsprung === true ? 'yes' : 'origin';
    }
    /**
     * The rules tried. @param {any[]} rows the plan's rows @param {Array<{objektid: string, typ: string}>} links with the section's type
     * @returns {Array<{id: string, type: string, tried: number, missing: any[], untyped: any[]}>} per rule how many objects it is about, those
     *   without such a section, and of them those that have a section whose type is not said
     */
    function check(rows, links) {
      const types = new Map();
      for (const l of links) { const k = planLinks.key(l.objektid); if (!k) continue; if (!types.has(k)) types.set(k, new Set()); types.get(k).add(fold(plan.sectionType(l.typ))); }
      const none = new Set();
      return RULES.map((r) => {
        const tried = rows.filter((row) => r.groups.has(opSymbols.groupOf(row)));
        const has = (row) => types.get(planLinks.key(row.objektid)) || none;
        const missing = tried.filter((row) => !has(row).has(fold(r.type)));
        return { id: r.id, type: r.type, tried: tried.length, missing, untyped: missing.filter((row) => has(row).has('')) };
      });
    }
    /** A plan's links with the type of each: the link's own, else its section's. @param {string} id @returns {Promise<Array<{avsnitt: string, objektid: string, typ: string}>>} */
    async function linksOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const found = await engine.exec("select name from sqlite_master where type = 'table' and name in ('_sections', '_section_links')");
      if (!found[0] || found[0].values.length < 2) return [];
      const read = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const own = new Map(); for (const [a, d, typ] of await read('select avsnitt, dokument, typ from _sections')) { own.set(str(d) + '\u0000' + str(a), str(typ)); if (!own.has(str(a))) own.set(str(a), str(typ)); }
      return (await read('select avsnitt, dokument, objektid, typ from _section_links')).map(([a, d, o, typ]) => ({ avsnitt: str(a), objektid: str(o), typ: str(typ) || own.get(str(d) + '\u0000' + str(a)) || own.get(str(a)) || '' }));
    }
    /**
     * The check of a plan in the workspace, or null for one the specification is not about (another country's, or a detailed plan).
     * @param {string} id @returns {Promise<{applies: string, rules: ReturnType<typeof check>, missing: number}|null>}
     */
    async function run(id) {
      const { meta, engine, columns } = Object.assign({ meta: await datasets.get(id) }, await datasets.ensureOpen(id));
      const info = meta && meta.plan;
      if (!info || info.slag !== 'oversiktsplan' || (info.land && info.land !== 'SE')) return null;
      const names = columns.map((c) => c.name).filter((n) => n !== 'geometri');
      const r = await engine.exec(`select ${names.map(quote).join(', ')} from data order by rowid`);
      const rows = (r[0] ? r[0].values : []).map((v) => Object.fromEntries(names.map((n, i) => [n, v[i]])));
      const rules = check(rows, await linksOf(id));
      return { applies: applies(info), rules, missing: new Set(rules.flatMap((x) => x.missing.map((row) => str(row.objektid)))).size };
    }
    /** What an export of the plan says beside its file: the objects that lack a section, or '' when nothing is to say. @param {string} id @returns {Promise<string>} */
    async function note(id) {
      const r = await run(id);
      if (!r || !r.missing || r.applies === 'no') return '';
      return D.t(r.applies === 'later' ? 'opsections.note.later' : 'opsections.note', { n: r.missing });
    }
    return { RULES, applies, check, linksOf, run, note };
  });
})();
