// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Provisions proposed from a volume study (PLAN 28.7, P4, B-106 A5 item 26): a model checked in *Pröva mot detaljplanen*
 * (data/plan-check) gives the provisions a new detailed plan could set for it, each the catalogue's own provision from Boverket's
 * planbestämmelsekatalog with its number: Högsta nockhöjd (the roof's ridge over the ground, when the model has a roof), Högsta
 * totalhöjd (the building's top over the ground), Största byggnadsarea (the building area as the check measures it) and Största
 * takvinkel (the steepest roof face). The numbers are rounded up, heights to half a metre, the area to 5 m² and the pitch to a whole
 * degree, so that the building studied fits under them. The ground is the terrain when the plan's 3D view has read it, else the
 * model's lowest point, as in the check. `create` makes them a new detailed plan (data/plan-new): the plan boundary as the building's
 * box widened by MARGIN metres and each provision as a property area over the building's footprint; the plan's uses are left to the
 * person, who draws them in the plan view. The formulations are the plan's own text, in Swedish as the catalogue gives them.
 * `stepsFor` gives the same provisions as steps for a plan there is, and `addTo` puts them in it. Asks nothing, fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  D.define('data/plan-proposal', ['data/plan-new', 'data/plan-edit', 'data/geo'], (planNew, planEdit, geo) => {
    /** The plan boundary's distance from the building's box (metres). */
    const MARGIN = 10;
    /** The steps the numbers are rounded up to: heights in metres, the area in m², the pitch in degrees. */
    const STEP = { height: 0.5, area: 5, pitch: 1 };
    /** The catalogue's provisions (planbestämmelsekatalogen, egenskapsbestämmelser on kvartersmark), by what they limit. */
    const PROVISIONS = {
      nock: { id: 'ee5f8de3-89b0-479a-a5cb-7439d40623e8', beteckning: 'h1', kategori: 'Höjd på byggnadsverk', underkategori: 'Högsta höjd på byggnadsverk', enhet: 'meter', text: (v) => `Högsta nockhöjd är ${v} meter.` },
      total: { id: '05c9ec9d-65e2-4a64-a711-3fde76f1c4f8', beteckning: 'h2', kategori: 'Höjd på byggnadsverk', underkategori: 'Högsta höjd på byggnadsverk', enhet: 'meter', text: (v) => `Högsta totalhöjd är ${v} meter.` },
      area: { id: '2bd7f01b-ac79-45b4-a24d-093620e7e2f2', beteckning: 'e1', kategori: 'Utnyttjandegrad', underkategori: 'Största area i kvm', enhet: 'kvadratmeter', text: (v) => `Största byggnadsarea är ${v} m².` },
      pitch: { id: '411d8c8f-2356-4a24-a342-4777592555f6', beteckning: 'o1', kategori: 'Takvinkel', underkategori: 'Största takvinkel', enhet: 'grader', text: (v) => `Största takvinkel är ${v} grader.` },
    };
    /** A number rounded up to a step, without the float's tail. @param {number} v @param {number} step */
    const up = (v, step) => Math.round(Math.ceil(v / step - 1e-9) * step * 100) / 100;
    /** A number as the plan writes it, with a decimal comma. @param {number} v */
    const swedish = (v) => String(v).replace('.', ',');

    /**
     * The provisions proposed for a checked building, each with what it limits, its number, the measured value and the plan's row.
     * @param {any} result plan-check-card.run's result (its building and the ground it used)
     * @returns {Array<{key: string, value: number, measured: number, row: any}>}
     */
    function proposalOf(result) {
      const b = result && result.building;
      if (!b || !Array.isArray(b.ringLonLat) || b.ringLonLat.length < 4) return [];
      const g = result.ground || {};
      // A house whose walls lie under the ground has no height to propose (P-2319).
      const overGround = b.sunk ? NaN : g.from === 'terrain' && b.topAbs !== null && b.topAbs !== undefined && Number.isFinite(g.height) ? b.topAbs - g.height : b.height;
      const out = [];
      const add = (key, measured, step) => {
        if (!Number.isFinite(measured) || measured <= 0) return;
        const p = PROVISIONS[key];
        const value = up(measured, step);
        out.push({
          key, value, measured: Math.round(measured * 100) / 100,
          row: { objekttyp: 'egenskap', beteckning: p.beteckning, formulering: p.text(swedish(value)), katalogreferens: p.id, kategori: p.kategori, underkategori: p.underkategori, anvandningsform: 'Kvartersmark', varde: String(value), vardetyp: 'max', enhet: p.enhet },
        });
      };
      if (b.roofTop !== null && b.roofTop !== undefined) add('nock', overGround - (b.top - b.roofTop), STEP.height);
      add('total', overGround, STEP.height);
      add('area', b.area, STEP.area);
      if (b.pitch && Number.isFinite(b.pitch.max)) add('pitch', b.pitch.max, STEP.pitch);
      return out;
    }

    /** The boundary round a building and its footprint, as GeoJSON in WGS 84. @param {any} b plan-check-card.run's building */
    function shapesOf(b) {
      const box = b.ring.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
      const ll = (e, n) => geo.swerefToWgs84(e, n);
      const [w, s, e, n] = [box[0] - MARGIN, box[1] - MARGIN, box[2] + MARGIN, box[3] + MARGIN];
      return { boundary: { type: 'Polygon', coordinates: [[ll(w, s), ll(e, s), ll(e, n), ll(w, n), ll(w, s)]] }, footprint: { type: 'Polygon', coordinates: [b.ringLonLat] } };
    }
    /**
     * Make the proposal a new detailed plan: the boundary round the building and the provisions over its footprint.
     * @param {any} result plan-check-card.run's result @param {{name: string, crs?: string}} input the plan's name
     * @returns {Promise<any>} the new plan's meta
     */
    async function create(result, input) {
      const items = proposalOf(result);
      if (!items.length) throw new Error(D.t('planproposal.err.none'));
      const shapes = shapesOf(result.building); const boundary = JSON.stringify(shapes.boundary); const footprint = JSON.stringify(shapes.footprint);
      const rows = [{ objektid: planEdit.newId(), objekttyp: 'planomrade', formulering: input.name, etikett: input.name, geometri: boundary, ordning: 0 }]
        .concat(items.map((it, i) => Object.assign({ objektid: planEdit.newId(), geometri: footprint, ordning: i + 1 }, it.row)));
      return planNew.createDetailed({ name: input.name, crs: input.crs || 'EPSG:3006' }, rows);
    }

    /**
     * The proposal as steps for a plan, the same for the command generate_plan_steps and for the button beside it. @param {any} result plan-check-card.run's result @param {any} [plan] the plan's facts, null for a
     * new plan, whose steps begin with the plan area @returns {Promise<{items: any[], code: number, steps: any[]}>}
     */
    async function stepsFor(result, plan = null) {
      const tools = await D.ensure(['ai'], () => D.require('ai/plan-tools')); const items = proposalOf(result); const code = tools.crsOf(plan || { crs: 'EPSG:3006' }); if (!items.length) return { items, code, steps: [] };
      const { boundary, footprint } = shapesOf(result.building); const wkt = (/** @type {any} */ g) => tools.wktOf(tools.toGrid(g, code)); const catalog = D.require('data/plan-catalog'); const none = { lower: null, upper: null, label: null, copy_from: null };
      const steps = /** @type {any[]} */ (plan ? [] : [Object.assign({ tool: 'add_provision', kind: 'planomrade', catalogue_id: null, values: null, geometry_wkt: wkt(boundary) }, none)]);
      for (const it of items) {
        const entry = await catalog.get(it.row.katalogreferens); const [variable] = entry ? planEdit.variablesOf(entry.formulering) : [];
        if (!variable) throw new Error(D.t('commands.err.plan.catalogue', { text: it.row.formulering }));
        steps.push(Object.assign({ tool: 'add_provision', kind: 'egenskap', catalogue_id: it.row.katalogreferens, values: [{ name: variable.name, value: swedish(it.value) }], geometry_wkt: wkt(footprint) }, none));
      }
      return { items, code, steps };
    }
    /** Puts the proposed provisions in a detailed plan as one step of its log, which the app's undo takes back. @param {any} result @param {string} planId @returns {Promise<number>} how many */
    async function addTo(result, planId) {
      const { meta } = await D.require('data/datasets').ensureOpen(planId); const { steps } = await stepsFor(result, meta.plan || {}); if (!steps.length) throw new Error(D.t('planproposal.err.none'));
      const tools = D.require('ai/dp-tools'); const cs = tools.create(planId);
      for (const { tool, ...args } of steps) { const got = await tools.write(cs, tool, args, {}); if (got && got.error) throw new Error(String(got.error)); }
      await planEdit.applyChanges(planId, tools.toSteps(cs), { tool: 'plan-proposal', at: new Date().toISOString() }); return steps.length;
    }

    return { MARGIN, STEP, PROVISIONS, swedish, proposalOf, shapesOf, create, stepsFor, addTo };
  });
})();
