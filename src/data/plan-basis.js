// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The place's basis for trying a building (prövningsgrund, PLAN 25 step 8 P1 a, B-111): what a building at a place is tried
 * against. Detailed plans cover only a small part of the land, so many buildings stand outside one and are tried otherwise:
 * - detaljplan: a detailed plan of the workspace whose plan area holds the place and whose status does not say it has ceased or
 *   not yet applies; its provisions bind, and the card Pröva mot detaljplanen tries the building against them;
 * - omradesbestammelser: area regulations of the workspace that hold the place where no detailed plan does; they bind in what
 *   they regulate (PBL 4 kap. 41–42 §§);
 * - forslag: a proposal for a detailed plan (on consultation or review) that holds the place where nothing that applies does
 *   (F517 a): it is used as a detailed plan is, to see how the building would be tried if the plan gained legal force as it is,
 *   and everything that uses it says that it has not gained legal force and may change. Repealed and replaced plans are never used;
 * - ingen: no plan, as the person has confirmed with the municipality's word for this place (kept in the model's dataset as
 *   `placeBasis`, with the date and the point, and holding within NEAR metres of it); the board then tries the location against
 *   chapters 2 and 8 of PBL;
 * - okand: no plan of the workspace holds the place and nobody has confirmed that there is none. Lantmäteriet's platform has only
 *   the plans the municipalities have delivered, so a plan not found is never taken for no plan.
 * The comprehensive plan's areas at the place are told beside each basis, as guidance: it does not bind. Each plan is told with its
 * source and date: its designation, status and the date it gained legal force, and where and when the workspace got it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-basis', ['data/datasets', 'data/plan', 'data/plan-geometry', 'data/plan-check'], (datasets, plan, pg, planCheck) => {
    /** The bases, from the one that binds most. */
    const BASES = ['detaljplan', 'omradesbestammelser', 'forslag', 'ingen', 'okand'];
    /** Metres within which a confirmation of no plan holds for the place it was given at. */
    const NEAR = 100;
    /** A status that says a plan does not apply: repealed, replaced, or still in its making. */
    const GONE = /upph[aä]v|ersatt|p[aå]g[aå]ende|samr[aå]d|granskning|utst[aä]llning/i;
    /** A status that says a plan has ended: repealed or replaced. */
    const ENDED = /upph[aä]v|ersatt/i;
    /**
     * Whether a plan's status says it does not apply, and why: 'forslag' for a plan in its making (consultation, review), 'upphord'
     * for one repealed or replaced, '' for one that applies. @param {string} status
     */
    const notInForce = (status) => (ENDED.test(str(status)) ? 'upphord' : GONE.test(str(status)) ? 'forslag' : '');
    /** The comprehensive plan's themes that are no guidance about a place: its outline and its consequences. */
    const NOT_GUIDANCE = /plangeometri|konsekvens/i;
    /** At most this many of the comprehensive plan's areas are told. */
    const OVERVIEW = 8;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const today = () => new Date().toISOString().slice(0, 10);

    /** Whether a plan's facts say it is area regulations (its type, else its name). @param {any} p */
    const isRegulation = (p) => /omr[aå]desbest/i.test(`${str(p && p.typ)} ${str(p && p.namn)}`);
    /** The date that tells which version of a plan it is: legal force, else adoption, else the last change of status. @param {any} p */
    const dateOf = (p) => str(p && (p.datumLagakraft || p.datumAntagande || p.datumStatusforandring || p.datumPlanhandelse)).slice(0, 10);

    /**
     * A plan dataset as the basis reads it: its facts, where and when the workspace got it, and its areas in SWEREF 99 TM: the plan
     * area (planomrade) of a detailed plan, else all its areas; every area of a comprehensive plan.
     * @param {any} ds the dataset's summary (kind plan) @param {any[]} rows its rows (data/plan.fromRows)
     */
    function planFrom(ds, rows) {
      const facts = ds.plan || {};
      const overview = facts.slag === 'oversiktsplan';
      const areas = rows.map((r) => planCheck.areaOf(r)).filter(Boolean);
      const outline = areas.filter((a) => a.row.objekttyp === 'planomrade');
      const source = ds.source || {};
      return {
        id: ds.id, name: str(ds.name), slag: overview ? 'oversiktsplan' : isRegulation(facts) ? 'omradesbestammelser' : 'detaljplan',
        beteckning: str(facts.beteckning), namn: str(facts.namn || facts.planensTitel), status: str(facts.status), datum: dateOf(facts), kommun: str(facts.kommun),
        from: str(source.connectorName || source.fileName || source.name || source.kind), got: str(source.fetchedAt || ds.createdAt).slice(0, 10),
        areas: overview ? areas.filter((a) => !NOT_GUIDANCE.test(str(a.row.tema))) : (outline.length ? outline : areas),
      };
    }
    const inArea = (a, x, y) => x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3]
      && a.polys.some((rings) => pg.inRing(x, y, rings[0]) && !rings.slice(1).some((ring) => pg.inRing(x, y, ring)));
    /** What is told of a plan: all but its areas. */
    const told = (p) => { const o = Object.assign({}, p); delete o.areas; return o; };

    /**
     * The basis at a point, from the plans read and a confirmation of no plan.
     * @param {{e: number, n: number}} at the place in SWEREF 99 TM
     * @param {any[]} plans planFrom of the workspace's plans
     * @param {{date: string, e: number, n: number}|null} [confirmed] the person's confirmation of no plan, kept for the model
     * @returns {{basis: string, plans: any[], overview: Array<{plan: string, tema: string, namn: string, precisering: string}>, confirmed: any, held: number, gone: any[]}}
     *   plans: those holding the place that apply, newest first, else the proposals for detailed plans that hold it (basis forslag);
     *   held: the workspace's plans that are not comprehensive ones; gone: those holding it whose status says they do not apply and
     *   that are not the plans used
     */
    function basisAt(at, plans, confirmed = null) {
      const hits = (p) => p.areas.some((a) => inArea(a, at.e, at.n));
      const binding = plans.filter((p) => p.slag !== 'oversiktsplan');
      const here = binding.filter(hits);
      const applying = here.filter((p) => !GONE.test(p.status)).sort((a, b) => b.datum.localeCompare(a.datum));
      const proposals = here.filter((p) => p.slag === 'detaljplan' && notInForce(p.status) === 'forslag').sort((a, b) => b.datum.localeCompare(a.datum));
      const overview = [];
      for (const p of plans.filter((x) => x.slag === 'oversiktsplan')) {
        for (const a of p.areas) {
          if (overview.length >= OVERVIEW || !inArea(a, at.e, at.n)) continue;
          overview.push({ plan: p.name || p.namn, tema: str(a.row.tema), namn: str(a.row.namn), precisering: str(a.row.precisering) });
        }
      }
      const detailed = applying.filter((p) => p.slag === 'detaljplan');
      const regulations = applying.filter((p) => p.slag === 'omradesbestammelser');
      const holds = !!confirmed && Number.isFinite(confirmed.e) && Number.isFinite(confirmed.n) && Math.hypot(confirmed.e - at.e, confirmed.n - at.n) <= NEAR;
      const basis = detailed.length ? 'detaljplan' : regulations.length ? 'omradesbestammelser' : proposals.length ? 'forslag' : holds ? 'ingen' : 'okand';
      const used = basis === 'detaljplan' ? detailed : basis === 'omradesbestammelser' ? regulations : basis === 'forslag' ? proposals : [];
      const gone = here.filter((p) => GONE.test(p.status) && !used.includes(p)).map(told);
      return { basis, plans: used.map(told), overview, confirmed: holds ? confirmed : null, held: binding.length, gone };
    }

    // ---- reading the workspace ---------------------------------------------------------------------------------------
    const cache = new Map();
    /** A plan dataset read, cached per version. @param {any} ds */
    async function planOf(ds) {
      const v = await datasets.version(ds.id);
      const hit = cache.get(ds.id);
      if (hit && hit.v === v) return hit.p;
      const names = (await datasets.columns(ds.id)).map((c) => c.name);
      const handle = await datasets.ensureOpen(ds.id);
      const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ordning, rowid`);
      const p = planFrom(Object.assign({}, ds, { source: ds.source || handle.meta.source, createdAt: ds.createdAt || handle.meta.createdAt }), plan.fromRows(names, r[0] ? r[0].values : []));
      cache.set(ds.id, { v, p });
      return p;
    }
    /** The Swedish plans among the workspace's datasets. @param {any[]} list */
    const plansIn = (list) => (list || []).filter((d) => d && d.kind === 'plan' && !d.trashed && (!d.plan || !d.plan.land || d.plan.land === 'SE'));
    /** The confirmation of no plan kept for a model, or null (also for a model that cannot be opened). @param {string} modelId */
    async function confirmationOf(modelId) {
      let v = null;
      try { v = (await datasets.ensureOpen(modelId)).meta.placeBasis; } catch (_err) { return null; }
      return v && v.none && typeof v.none === 'object' ? v.none : null;
    }
    /**
     * The basis at a point for a model, from the workspace's plans and the model's confirmation.
     * @param {string} modelId @param {{e: number, n: number}} at SWEREF 99 TM @param {any[]} list the workspace's datasets
     */
    async function basisOf(modelId, at, list) {
      const plans = [];
      for (const ds of plansIn(list)) { try { plans.push(await planOf(ds)); } catch (err) { D.log('plan-basis', err); } }
      return basisAt(at, plans, await confirmationOf(modelId));
    }
    /**
     * The person's confirmation that the municipality says the place has neither a detailed plan nor area regulations, kept with
     * the date and the point in the model's dataset. @param {string} modelId @param {{e: number, n: number}} at
     */
    async function confirmNone(modelId, at) {
      await datasets.updateMeta(modelId, { placeBasis: { none: { date: today(), e: Math.round(at.e * 10) / 10, n: Math.round(at.n * 10) / 10 } } });
    }
    /** The confirmation taken back. @param {string} modelId */
    async function withdraw(modelId) { await datasets.updateMeta(modelId, { placeBasis: null }); }

    return { BASES, NEAR, GONE, ENDED, notInForce, isRegulation, planFrom, basisAt, planOf, plansIn, basisOf, confirmationOf, confirmNone, withdraw };
  });
})();
