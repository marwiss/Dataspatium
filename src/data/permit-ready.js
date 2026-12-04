// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Redo för bygglov (PLAN 25 step 9 L1, B9, E13): whether an IFC model is ready to go with an application for a building permit,
 * gathered in one report from what the app already checks:
 * - the IDS for building permits (presets/ids/SE-Dataspatium_Bygglov.ids): SWEREF 99 and a map conversion, the property, the
 *   building's lasting id and its purpose from Boverket's catalogue of purposes, storeys above or below ground, rooms with their use
 *   and area, the climate envelope and the status, with each specification's instructions when it fails;
 * - the schema check (IfcOpenShell's validate): the errors, the warnings apart;
 * - the georeference's checks of Grunduppgifter (data/ifc-ops.basicsOf, the check crs), so that a height system is asked for;
 * - the place (data/site-facts.forModel): within a detailed plan or area regulations the card Pröva mot detaljplanen tries the
 *   building and the limits are told; without a plan the board tries the location against PBL 2 and 8 kap., which is said; and
 *   an unknown basis asks the person to check with the municipality.
 * `summarize` is pure, for the tests; `run` asks Python (IfcOpenShell and ifctester, after their consent) on the person's press.
 * The report is a support, never a decision: the board decides on the permit, and it says so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/permit-ready', ['analysis/ids-presets', 'data/ifc-ops', 'data/site-facts', 'data/datasets'], (idsPresets, ifcOps, siteFacts, datasets) => {
    /** The IDS for building permits among the app's IDS files. */
    const IDS = idsPresets.PREFIX + 'SE-Dataspatium_Bygglov.ids';
    /** The most examples told per failed specification. */
    const EXAMPLES = 5;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    const unescape = (v) => str(v).replace(/&(amp|lt|gt|quot|apos);/g, (_x, e) => ENTITIES[e]);

    /**
     * Each specification of an IDS file by its name: its identifier, description and instructions, in the file's order. Pure.
     * @param {string} xml @returns {Array<{name: string, identifier: string, description: string, instructions: string}>}
     */
    function specsOf(xml) {
      const out = [];
      const re = /<(?:[\w-]+:)?specification\s([^>]*)>/g;
      let m;
      while ((m = re.exec(str(xml)))) {
        const attr = (n) => { const a = new RegExp('\\b' + n + '="([^"]*)"').exec(m[1]); return a ? unescape(a[1]) : ''; };
        out.push({ name: attr('name'), identifier: attr('identifier'), description: attr('description'), instructions: attr('instructions') });
      }
      return out;
    }

    /**
     * The report from what was checked. Pure.
     * @param {{specs: ReturnType<typeof specsOf>, ids: {columns: Array<{name: string}>, rows: any[][]}|null, validation: {columns: Array<{name: string}>, rows: any[][]}|null, basics: any, site: any}} got
     * @returns {{ready: boolean, missing: number, ids: Array<{name: string, identifier: string, status: 'pass'|'fail'|'na', failed: number, passed: number, instructions: string, description: string, examples: string[]}>, schema: {errors: number, warnings: number, examples: string[]}|null, georef: {status: string, faults: Array<{code: string, level: string, count: number}>}|null, place: {basis: string, plan: string|null, limits: any, overview: any, land: string|null, georeferenced: boolean} (basis as data/plan-basis: detaljplan, omradesbestammelser, ingen, okand)}}
     */
    function summarize(got) {
      const col = (table, name) => (table ? table.columns.findIndex((c) => c.name === name) : -1);
      const t = got.ids;
      const [iSpec, iStatus, iType, iName, iWhy] = ['specifikation', 'status', 'typ', 'namn', 'orsak'].map((n) => col(t, n));
      // ifctester's own status per specification (dm_ifc_ids, summary.specs): a specification that asks for at least one element
      // (minOccurs 1) and found none fails without a failed row. Without it, the rows decide.
      const specStatus = new Map(((t && /** @type {any} */ (t).summary && /** @type {any} */ (t).summary.specs) || []).map((x) => [str(x.name), !!x.status]));
      const ids = got.specs.map((sp) => {
        const rows = t ? t.rows.filter((r) => str(r[iSpec]) === sp.name) : [];
        const failedRows = rows.filter((r) => r[iStatus] === 'underkänd');
        const passed = rows.filter((r) => r[iStatus] === 'godkänd').length;
        const told = specStatus.get(sp.name);
        const status = failedRows.length || told === false ? 'fail' : passed || told === true ? 'pass' : 'na';
        return { name: sp.name, identifier: sp.identifier, status, failed: failedRows.length, passed, instructions: sp.instructions, description: sp.description,
          examples: failedRows.slice(0, EXAMPLES).map((r) => [r[iType], r[iName], r[iWhy]].map(str).filter(Boolean).join(' · ')) };
      });
      let schema = null;
      if (got.validation) {
        const v = got.validation; const iLevel = col(v, 'niva'); const iMsg = col(v, 'meddelande'); const iT = col(v, 'typ');
        const errors = v.rows.filter((r) => !/warn/i.test(str(r[iLevel])));
        schema = { errors: errors.length, warnings: v.rows.length - errors.length, examples: errors.slice(0, EXAMPLES).map((r) => [r[iT], r[iMsg]].map(str).filter(Boolean).join(' · ')) };
      }
      const crs = got.basics && Array.isArray(got.basics.checks) ? got.basics.checks.find((c) => c && c.key === 'crs') : null;
      const georef = crs ? { status: str(crs.status) || 'ok', faults: (crs.faults || []).map((f) => ({ code: str(f.code), level: str(f.level), count: Number(f.count) || 0 })) } : null;
      const site = got.site || null;
      const place = { georeferenced: !!(site && site.place), basis: site && site.basis ? str(site.basis) : 'okand',
        plan: site && site.plan ? str(site.plan.beteckning || site.plan.namn || '') || null : null, limits: site ? site.limits || null : null,
        overview: site ? site.overview || null : null, land: site && site.land ? str(site.land.label) : null };
      let missing = ids.filter((x) => x.status === 'fail').length;
      if (schema && schema.errors) missing++;
      if (georef && georef.status === 'fail') missing++;
      if (!place.georeferenced) missing++;
      return { ready: missing === 0 && !!t && !!schema, missing, ids, schema, georef, place };
    }

    /**
     * Check a model dataset: the IDS, the schema, the georeference and the place. Python starts as for the IDS check.
     * @param {string} datasetId
     */
    async function run(datasetId) {
      const preset = await idsPresets.load(IDS);
      const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
      const path = '/data/ids/' + preset.name.replace(/[^\w.-]+/g, '_');
      await bridge.writeFile(path, preset.bytes.slice());
      const analysis = D.require('analysis/model');
      const ids = await analysis.ifcTool(datasetId, 'ids', { ids: path });
      // Kept as the latest IDS check, so that the inspector in Bearbeta shows what each element lacks (PLAN 25 step 7 f).
      const validation = D.require('data/ifc-validation');
      await validation.record(datasetId, 'ids', validation.localResult('ids', ids, { file: preset.name })).catch((err) => D.log('validation', err));
      const schema = await analysis.ifcTool(datasetId, 'validate', { express: false });
      const basics = await ifcOps.basicsOf(datasetId);
      const site = await siteFacts.forModel(datasetId, await datasets.list());
      return summarize({ specs: specsOf(preset.text), ids, validation: schema, basics, site });
    }

    return { IDS, specsOf, summarize, run };
  });
})();
