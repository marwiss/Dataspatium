// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Pröva mot plan- og bygningsloven* in Kontrollera for an IFC model while the country for modelling is Norway (PLAN 9 d,
 * B-131): on the person's press the building is measured from the model (data/plan-meter partsOf, over the model's own finished
 * ground when it draws one) and judged by data/norway-check: the eaves and ridge heights against pbl § 29-4 første ledd, the
 * distance to the boundary each facade needs (andre ledd), and a free-standing building, an extension, a terrace and a screen wall without
 * application after SAK10 § 4-1 a, b, d and f. Each finding names its section and what
 * was assumed, and the card says that it is a support: a plan's own provisions go before § 29-4, and the municipality decides.
 * *Hämta gränser från Kartverket* fetches the parcels and boundary lines round the building (api/no-parcels, after the consent) and
 * checks again with the distance each facade has and the boundary's accuracy (P-719). The regulated heights of the workspace's Norwegian plans hold where the building stands on them, and a
 * terrain of the workspace is the ground when the model draws none (P-748). Nothing in the model changes, and nothing else
 * is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/norway-check-card', ['ui/base', 'data/plan-check', 'data/plan-meter', 'data/norway-check', 'data/norway-boundary', 'api/no-parcels', 'data/geo', 'data/no-plan-heights', 'data/plan-ground', 'viz/plan-3d', 'ui/kinds/check-memory', 'ui/consent-way', 'ui/kinds/checked-buildings'], (base, planCheck, planMeter, norway, boundary, noParcels, geo, noHeights, planGround, plan3d, memory, consentWay, checked) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', fail: 'error', unknown: null };
    /** At most this many plans are read for a check. */
    const MOST_PLANS = 20;
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const m = (v) => (v === null || v === undefined ? t('norway.none') : i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m');
    const m2 = (v) => (v === null || v === undefined ? t('norway.none') : i18n.formatNumber(v, { maximumFractionDigits: 1 }) + ' m²');

    /**
     * The building of a model and its findings, with the property's boundaries when they are to be fetched.
     * @param {string} id @param {{fetch?: boolean, list?: any[]}} [o] `list` the workspace's datasets
     */
    async function run(id, o = {}) {
      const parts = await planMeter.partsOf(id);
      if (!parts.parts.some((p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
      let { groundAt } = planMeter.groundsOf(parts, null); const { finished } = planMeter.groundsOf(parts, null);
      const measured = () => planCheck.buildingOf(parts.parts, parts.place, { groundAt, turn, levels: parts.levels });
      let building = await measured();
      const plans = await plansUnder(building, o.list || []);
      const terrain = await terrainAt(building, o.list || [], plans);
      if (!groundAt && terrain) { groundAt = terrain.at; building = await measured(); }
      let near = null;
      if (o.fetch) {
        const outline = building.outline && building.outline.length >= 4 ? building.outline : building.ring;
        if (!parts.place || !outline.length || !outline.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new Error(t('norway.boundary.err.place'));
        near = boundary.measure(building, await noParcels.fetchAround(outline));
      }
      // Terraces and screens are found by their names; a geometry that cannot be read leaves them out.
      const small = await D.ensure(['draw'], () => D.require('analysis/rule-geometry').measure(id)).catch((err) => { D.log('norway-check', err); return null; });
      const got = norway.check(building, { groundAt, finished, boundary: near, existingAt: terrain ? terrain.at : null, plans }); got.findings.push(...norway.smallOf(got.measures, small));
      return Object.assign(got, { terrain: terrain ? terrain.name : '', building, plansHere: await plansAt(building, o.list || []) });
    }
    /** The Norwegian detailed plans the building stands in, with or without regulated heights (G661). @param {any} building @param {any[]} list @returns {Promise<string[]>} */
    async function plansAt(building, list) {
      const out = []; const points = building.samples || [];
      for (const d of norwegianPlans(list)) {
        const areas = (await planMeter.planOf(d.id)).rows.map((r) => planCheck.areaOf(r)).filter(Boolean);
        if (areas.some((a) => points.some((p) => planCheck.inArea(a, p[0], p[1])))) out.push(d.id);
      }
      return out;
    }
    const norwegianPlans = (/** @type {any[]} */ list) => list.filter((x) => x.kind === 'plan' && !x.trashed && x.plan && x.plan.land === 'NO' && x.plan.slag !== 'oversiktsplan').slice(0, MOST_PLANS);
    /** The Norwegian detailed plans whose use areas with regulated heights the building stands on. @param {any} building @param {any[]} list */
    async function plansUnder(building, list) {
      const out = [];
      for (const d of norwegianPlans(list)) {
        const heights = noHeights.under((await planMeter.planOf(d.id)).rows, building.samples || []);
        if (heights.length) out.push({ id: d.id, name: d.name, heights });
      }
      return out;
    }
    /** The terrain round the building in SWEREF 99 TM: the one a plan's 3D view read, else one of the workspace. @param {any} building @param {any[]} list @param {Array<{id: string, name: string}>} plans */
    async function terrainAt(building, list, plans) {
      const ring = (building.ring || []).map((p) => geo.swerefToWgs84(p[0], p[1]));
      if (ring.length < 4 || !ring.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
      const all = (at) => ring.every((p) => at(p[0], p[1]) !== null);
      const read = plans.map((p) => ({ name: p.name, at: plan3d.groundOf(p.id) })).find((x) => x.at && all(x.at)) || await planGround.ofWorkspace(list, ring);
      const at = read && read.at;
      return read && at && all(at) ? { name: read.name, at: (e, n) => { const p = geo.swerefToWgs84(e, n); return at(p[0], p[1]); } } : null;
    }

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'norway-check' });
      const st = { busy: false, error: '', result: /** @type {any} */ (null) };
      /** @param {boolean} [fetch] */
      async function press(fetch = false) {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.result = null; draw();
        try { st.result = await run(ds.id, { fetch, list: ctx.store.get().datasets || [] });
          // Shown in the plans it stands in, as a building tried against a Swedish plan is (G661).
          const fails = st.result.findings.filter((f) => f.status === 'fail');
          for (const planId of st.result.plansHere) checked.keep(ctx.store, st.result.building, { planId, modelId: ds.id, name: ds.name || '', failed: fails.length > 0, fails: fails.map((f) => t('norway.check.' + f.check) + ' (' + f.rule.replace(/§ /g, '§\u00a0') + ')') });
          delete st.result.building; memo.keep(); } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      /**
       * A Norwegian technical word in the package's term language (data/country `term`, F591 a: bokmål or nynorsk, whatever the
       * interface's language), with a capital first letter. @param {string} key eaves, ridge, bya or bta
       */
      const word = (key) => { const w = D.require('data/country').term(key, 'NO'); return w ? w.charAt(0).toUpperCase() + w.slice(1) : t('norway.' + key); };
      /** The word a measure's line begins with. */
      const TERM_OF = { eaves: 'eaves', ridge: 'ridge', area: 'bya' };
      /** A measure against its limit as a line. @param {any} x @param {string} prefix */
      const line = (x, prefix) => h('li', { class: 'dm-small', 'data-norway-measure': x.what, 'data-status': x.status },
        h('dm-badge', { text: t('norway.status.' + x.status), kind: BADGE[x.status] }), ' ',
        t(prefix + x.what, { term: TERM_OF[x.what] ? word(TERM_OF[x.what]) : '', value: x.what === 'area' || x.what === 'bra' ? m2(x.value) : m(x.value), limit: x.what === 'area' || x.what === 'bra' ? m2(x.limit) : m(x.limit) }));
      /** A plan's height against the building: the value, the limit (two when the plan has several) and what they are counted from. @param {any} x */
      const planLine = (x) => h('li', { class: 'dm-small', 'data-norway-measure': x.what, 'data-norway-basis': x.basis, 'data-status': x.status },
        h('dm-badge', { text: t('norway.status.' + x.status), kind: BADGE[x.status] }), ' ',
        t(x.basis === 'level' ? 'norway.plan.level' : 'norway.plan.ground', { term: word(TERM_OF[x.what]), value: m(x.value), limit: x.least < x.limit ? m(x.least) + '–' + m(x.limit) : m(x.limit), ground: x.ground }));
      /** The distance a facade has, and what the boundary line is worth. @param {any} has */
      const hasOf = (has) => (!has ? t('norway.has.none') : t('norway.has', { distance: m(has.distance) }) + ' ' + (has.aid ? t('norway.has.aid') : has.dispute ? t('norway.has.dispute')
        : has.accuracy === null ? t('norway.has.unknown') : t('norway.has.accuracy', { accuracy: m(has.accuracy) })));
      function findingOf(f) {
        const head = h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('norway.check.' + f.check) + (f.label ? ' ' + f.label : '') + ' (' + f.rule.replace(/§ /g, '§\u00a0') + ')' }),
          h('dm-badge', { text: t('norway.status.' + f.status), kind: BADGE[f.status] }));
        const body = f.check === 'plan' ? h('ul', { class: 'dm-stack-xs' }, f.measures.map(planLine)) : f.check === 'height' ? h('ul', { class: 'dm-stack-xs' }, f.measures.map((x) => line(x, 'norway.height.')))
          : f.check === 'distance' ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-small', 'data-norway-needs': String(f.needs), text: t(f.parcel ? 'norway.distance.parcel' : 'norway.distance.needs', { needs: m(f.needs), parcel: f.parcel || '' }) }),
            f.facades.length ? h('ul', { class: 'dm-stack-xs' }, f.facades.map((x) => h('li', { class: 'dm-small', 'data-norway-facade': String(x.bearing), 'data-status': x.status || null },
              x.status ? h('dm-badge', { text: t('norway.status.' + x.status), kind: BADGE[x.status] }) : null, x.status ? ' ' : null,
              t('norway.distance.facade', { bearing: x.bearing, height: m(x.height), needs: m(x.needs) }), x.status ? ' ' + hasOf(x.has) : null))) : null)
            : h('ul', { class: 'dm-stack-xs' }, f.conditions.map((x) => line(x, f.check === 'exempt' ? 'norway.exempt.' : f.check === 'extension' ? 'norway.extension.' : 'norway.small.')));
        return h('div', { class: 'dm-stack-xs', 'data-norway-finding': f.check, 'data-status': f.status }, head, body,
          h('p', { class: 'dm-help dm-xs', text: f.assume.filter((a) => a !== 'sunk').map((a) => t('norway.assume.' + a)).join(' ') }));
      }
      /** The building's measures as a list. @param {any} x */
      function measuresOf(x) {
        const kv = /** @type {any} */ (h('dm-kv', { 'data-norway-measures': '' }));
        kv.items = [{ label: word('bya'), value: m2(x.bya) }, { label: word('bta'), value: m2(x.bta) },
          { label: word('eaves'), value: m(x.eaves) }, { label: word('ridge'), value: m(x.ridge) },
          { label: t('norway.ground'), value: x.level === null ? t('norway.ground.lowest') : m(x.level) }];
        if (st.result.terrain) kv.items = kv.items.concat([{ label: t('norway.terrain'), value: st.result.terrain }]);
        return kv;
      }
      function draw() {
        const r = st.result;
        replace(el,
          h('h3', { text: t('norway.title') }),
          h('p', { class: 'dm-help', text: t('norway.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('norway.run'), icon: 'ruler', size: 'sm', loading: st.busy, title: t('norway.run.hint'), 'data-norway-run': '', onClick: () => press() }),
            ui.button({ label: t('norway.boundary.fetch'), icon: 'download', size: 'sm', variant: 'ghost', disabled: st.busy, title: t('norway.boundary.fetch.hint'), 'data-norway-fetch': '', onClick: () => press(true) })),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-norway-error': '', text: st.error }) : null, consentWay.button(st.error, () => press(true)),
          r ? measuresOf(r.measures) : null, r && r.measures.sunk ? h('p', { class: 'dm-warn dm-small', 'data-norway-sunk': '', text: t('norway.assume.sunk') }) : null,
          r ? h('div', { class: 'dm-stack-sm' }, r.findings.map(findingOf)) : null,
          r && !(r.plansHere || []).length ? h('p', { class: 'dm-small', 'data-norway-noplan': '', text: t('norway.noplan') }) : null,
          r ? h('p', { class: 'dm-help dm-xs', text: t('norway.support') }) : null);
      }
      draw();
      // Without a plan its heights are not tried: the list says so and gives no clean bill.
      const memo = memory.of(el, ds, 'norway-check', { run: () => press(), get: () => st.result, error: () => st.error, found: (r) => memory.counted(r.findings.filter((f) => f.status !== 'ok').length, { tried: r.findings.length, left: (r.plansHere || []).length ? 0 : 1 }), set: (r) => { if (!st.busy) { st.result = r; draw(); } } });
      return el;
    }
    return { card, run };
  });
})();
