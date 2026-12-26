// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How the app itself mends a defect of an imported model (P-89): the steps for the model's change set, out of what the checks have
 * found already (analysis/defects), so that the card Brister has one button per defect. The person sees the steps and their result
 * in Bearbeta before approving, as with any other step. `apart`: it deletes something or takes names away, so it is never part of
 * "all of it". Also Native IFC's report (data/ifc-ops nativeReportOf, in Python) as defects of the same form, with its steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/defect-mends', ['analysis/import-checks', 'analysis/health-mends', 'analysis/class-suspects', 'ui/i18n'], (imported, healthMends, suspects, i18n) => {
    const { t } = i18n;
    /** The most elements of a step and the most steps of a change set (ai/model-ops LIMITS). */
    const MOST_IDS = 500; const MOST_STEPS = 200;
    const remove = (ids) => { const all = Array.from(new Set(ids.filter((x) => Number.isInteger(x)))); const out = [];
      for (let i = 0; i < all.length; i += MOST_IDS) out.push({ tool: 'delete_elements', args: { ids: all.slice(i, i + MOST_IDS), confirm: true, contents: null, container: null } });
      return out; };
    /** The checks that a core operation mends whole. @type {Record<string, (c: any) => {steps: any[], apart?: boolean, order: number}>} */
    const BY_CHECK = {
      'rooms/R04': () => ({ steps: [{ tool: 'compute_quantities', args: { ids: null } }], order: 40 }),
      'health/H05': (c) => ({ steps: remove(c.ids), apart: true, order: 50 }),
      'health/H10': (c) => ({ steps: remove(c.ids), apart: true, order: 60 }),
      // The walls brought up to the roof over them, a step a roof, and the wall that is missing on the attic floor drawn and brought up (P-3077); those of a form that the core does not extend are the person's (P-3068).
      'design/D11': (c) => { const by = new Map(); const ids = new Set(c.ids); for (const x of c.found || []) if (x.to && ids.has(x.id)) by.set(x.to, (by.get(x.to) || []).concat(x.id));
        return { steps: Array.from(by).flatMap(([to, all]) => Array.from({ length: Math.ceil(all.length / MOST_IDS) }, (_x, i) => ({ tool: 'extend_walls', args: { ids: all.slice(i * MOST_IDS, (i + 1) * MOST_IDS), to } })))
          .concat((c.found || []).filter((/** @type {any} */ x) => x.rest && ids.has(x.id)).flatMap((/** @type {any} */ x, /** @type {number} */ i) => [{ tool: 'create_wall', args: x.rest.wall }, { tool: 'extend_walls', args: { ids: [`new-${i + 1}`], to: x.rest.to } }])), order: 35 }; },
      // Last: the steps before it may name an element by its GlobalId.
      'health/H03': () => ({ steps: [{ tool: 'renew_guids', args: { ids: null, confirm: true } }], order: 70 }),
    };
    /** The app's own places for what a person has to say: where the model stands, how far it is moved, who answers for it; and the tool that a person draws what is missing with. */
    const PLACES = { 'health/H02': 'place', 'import/I08': 'place', 'native/georef': 'place', 'health/H12': 'georef', 'party/party': 'party',
      'design/D01': 'door', 'design/D03': 'stair', 'design/D04': 'door', 'design/D11': 'extend', 'design/D12': 'covering', 'design/D13': 'slab' };

    /**
     * What mends a check's finding, null when nothing here does. `rows` say in words what is proposed (Efter import).
     * @param {string} source @param {any} check with its `ids` and, from analysis/import-checks and analysis/health-mends, `proposals`
     * @returns {{steps: any[], rows: string[], apart: boolean, order: number}|null}
     */
    function mendOf(source, check) {
      const key = `${source}/${check.id}`;
      if (source === 'import' && (check.proposals || []).length) {
        return { steps: imported.stepsOf({ checks: [check] }, new Set(check.proposals)), rows: check.proposals.map(imported.rowText), apart: false, order: 10 + imported.ORDER.indexOf(check.id) };
      }
      // A class that only seems wrong is looked at by itself, so it is never part of all of it (P-2723).
      if (source === 'suspects' && (check.proposals || []).length) {
        return { steps: suspects.stepsOf({ checks: [check] }, new Set(check.proposals)), rows: check.proposals.map(suspects.rowText), apart: true, order: 80 };
      }
      // The storeys after the classes and holes of Efter import, the types last of them: both name elements that are there still.
      if ((key === 'health/H04' || key === 'health/H07') && (check.proposals || []).length) {
        return { steps: check.proposals.flatMap((p) => p.steps), rows: check.proposals.map(healthMends.rowText), apart: false, order: check.id === 'H04' ? 25 : 26 };
      }
      const made = BY_CHECK[key] ? BY_CHECK[key](check) : null;
      return made && made.steps.length ? { steps: made.steps, rows: [], apart: !!made.apart, order: made.order } : null;
    }

    /** The core's operation that an AI goes on with where the person has a tool: what is given of its arguments, the rest is for the AI to find out. */
    const NEXT = { 'design/D01': () => ({ tool: 'create_opening', args: { fill: 'door' } }), 'design/D03': () => ({ tool: 'create_element', args: { ifc_class: 'IfcStair' } }), 'design/D04': () => ({ tool: 'create_opening', args: { fill: 'door' } }),
      'design/D11': () => ({ tool: 'extend_walls', args: {} }), 'design/D12': (ids) => ({ tool: 'create_coverings', args: { ids, predefined_type: 'CEILING' } }), 'design/D13': () => ({ tool: 'create_slab', args: {} }) };
    /**
     * The next steps of a defect of analysis/defects for an AI's answer (P-3068), null when it has none of its own. @param {any} d @returns {Array<{tool: string, args: any}>|null}
     */
    function nextOf(d) {
      if (!NEXT[d.key]) return null;
      return d.mend ? d.mend.steps : [NEXT[d.key]((d.open || []).map((f) => f.id).filter((id) => Number.isInteger(id)).slice(0, MOST_IDS))];
    }

    const STATUS = (s) => s.tool === 'set_status' || (s.tool === 'set_properties' && ((s.args.properties || [])[0] || {}).name === 'Status');
    /** Which of the report's steps mend which of its checks. A program's own set goes after its values are written IFC's way. */
    const NATIVE = {
      status: STATUS, own_sets: (s) => STATUS(s) || s.tool === 'remove_psets', classification: (s) => s.tool === 'set_classification', material: (s) => s.tool === 'assign',
      land: (s) => s.tool === 'set_properties' && s.args.pset === 'Pset_LandRegistration', structure: (s) => s.tool === 'tidy_relations', leftovers: (s) => s.tool === 'purge_unused',
      hand: (s) => s.tool === 'edit_fill_type', people: (s) => s.tool === 'tidy_owner_history', names: (s) => s.tool === 'set_material',
      groups: () => false, styles: () => false, templates: () => false, georef: () => false,
    };
    /**
     * Native IFC's report as defects. @param {any} report @param {string} at when it was made @returns {any[]}
     */
    function ofNative(report, at) {
      const steps = Array.isArray(report && report.steps) ? report.steps : []; const out = [];
      Object.entries(NATIVE).forEach(([code, mine], i) => {
        const c = report && report[code]; if (!c || !Number(c.count)) return;
        let own = steps.filter(mine); if (code === 'own_sets' && !own.some((s) => s.tool === 'remove_psets')) own = [];
        // People in the owner history and the header are personal data: the step makes them one neutral user.
        const personal = code === 'people' && (Number(c.personal) || 0) + (Number(c.addresses) || 0) + (Number(c.header) || 0) > 0;
        if (personal) own = [{ tool: 'tidy_owner_history', args: { anonymise: true, confirm: true } }];
        const examples = (c.examples || []).map((x) => ({ id: x.id, guid: x.guid || '', typ: x.ifc_class || '', namn: x.name || '', detail: [x.found, x.native].filter(Boolean).join(' → ') }));
        const ids = examples.filter((x) => x.guid).map((x) => x.id);
        out.push({ key: `native/${code}`, source: 'native', code: '', severity: 'minor', count: Number(c.count), where: ids.length && ids.length === Number(c.count) ? `id in (${ids.join(', ')})` : null, stale: false, at,
          title: t('kontrollera.native.' + code), why: t(`kontrollera.native.${code}.help`), fix: t('defects.native.fix'), examples,
          mend: own.length ? { steps: own, rows: [], apart: personal || code === 'leftovers', order: 30 + i } : null });
      });
      return out;
    }

    /**
     * The steps of several defects in the order they are to be made, each step once, at most what one change set takes.
     * @param {any[]} defects @returns {{steps: any[], left: number}} `left`: steps for another round
     */
    function stepsOf(defects) {
      const seen = new Set(); const all = []; let refs = 0;
      for (const d of defects.filter((x) => x.mend).sort((a, b) => a.mend.order - b.mend.order)) {
        // Each mend counts what it makes from new-1; together they are counted on.
        const before = refs; const own = before ? d.mend.steps.map((/** @type {any} */ s) => (Array.isArray(s.args.ids) ? { tool: s.tool, args: Object.assign({}, s.args, { ids: s.args.ids.map((/** @type {any} */ v) => (/^new-\d+$/.test(String(v)) ? `new-${Number(String(v).slice(4)) + before}` : v)) }) } : s)) : d.mend.steps;
        for (const s of own) { const k = JSON.stringify(s); if (!seen.has(k)) { seen.add(k); all.push(s); if (s.tool === 'create_wall') refs++; } }
      }
      return { steps: all.slice(0, MOST_STEPS), left: Math.max(0, all.length - MOST_STEPS) };
    }
    return { PLACES, MOST_STEPS, mendOf, nextOf, ofNative, stepsOf };
  });
})();
