// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Pröva mot detaljplanen* in Kontrollera for an IFC model (F169 d, PLAN 19): the building checked against a detailed
 * plan of the workspace, chosen in the card. On the person's press the model's georeference is read from its file, its elements
 * (rooms, openings, the site and the terrain left out) are read from the 3D view's meshes in the model's own coordinates, its roof
 * from the file, and data/plan-check gives the building area per SS 21054 as far as the model allows, the height and the findings. Each finding has its status, the provision's text and the
 * numbers; *Visa i planen* opens the plan map in Bearbeta at the provision's area, and *Visa i 3D* the plan in 3D with the building
 * raised on it, red when a check failed. Nothing is fetched: the terrain is used only when the plan's 3D view has read it.
 * At the top the place's basis (prövningsgrund, PLAN 25 step 8 P1 a, ui/kinds/plan-basis-view): at the model's origin when the card
 * opens and at the middle of the building after a check; a detailed plan that holds the place is chosen until the person chooses.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/plan-check-card', ['ui/base', 'data/plan-check', 'data/plan-meter', 'viz/plan-3d', 'data/geo', 'ui/kinds/plan-basis-view', 'data/plan-basis', 'data/site-facts', 'ui/kinds/site-plan-sheet', 'data/plan-proposal', 'ui/kinds/site-sources-view', 'ui/kinds/check-memory', 'ui/kinds/checked-buildings', 'data/rule-dates'], (base, planCheck, planMeter, plan3d, geo, basisView, planBasis, siteFacts, sitePlanSheet, planProposal, siteSources, memory, checked, dates) => {
    const { h, t, i18n, replace } = base;
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const num = (v, d = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });

    /** The detailed plans of the workspace that the check reads (Swedish ones). @param {any[]} list */
    const plansIn = (list) => list.filter((d) => d.kind === 'plan' && !(d.plan && d.plan.slag === 'oversiktsplan') && (!d.plan || !d.plan.land || d.plan.land === 'SE'));

    /**
     * The building of a model dataset: its placement and its elements' triangles (data/plan-meter.partsOf, kept per version), drawn
     * from above in slices, over the finished ground the model draws where it has one, else the plan's terrain (utredning rule 11;
     * data/plan-meter.groundsOf). Throws with words a person can act on when the model has no file, no georeference or no elements.
     * @param {string} id @param {string} [planId] the plan whose 3D view's terrain is read, '' for none
     * @param {{own?: boolean, signal?: AbortSignal, onProgress?: (n: number) => void}} [o] own: a model without a georeference is measured too, in its own coordinates and heights (`own` then holds);
     *   signal stops it with an error, onProgress is told how many elements are read
     * @returns {Promise<any>}
     */
    async function buildingOf(id, planId = '', o = {}) {
      const base = await planMeter.partsOf(id, null, { unplaced: !!o.own, signal: o.signal, onProgress: o.onProgress });
      const go = async () => { await turn(); if (o.signal) o.signal.throwIfAborted(); }; await go();
      const { parts } = base;
      if (!base.place) {
        if (!parts.some((p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
        return Object.assign(await planCheck.buildingOf(parts, { toTM: (x, y) => [x, y], z0: null }, { turn: go, levels: base.levels }), { own: true });
      }
      const { place } = base;
      if (!parts.some((p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
      const { groundAt, finished } = planMeter.groundsOf(base, planId || null);
      const building = await planCheck.buildingOf(parts, place, { groundAt, turn: go, levels: base.levels });
      return Object.assign(building, { from: place.from, crs: place.crs, place, groundAt, finished });
    }
    /** The model's origin in SWEREF 99 TM, from its georeference, or null when it has none. @param {string} id */
    async function originOf(id) {
      const place = await planCheck.placeOf(id);
      const tm = place ? place.toTM(0, 0) : null;
      return tm && Number.isFinite(tm[0]) && Number.isFinite(tm[1]) ? { e: tm[0], n: tm[1] } : null;
    }
    /** The middle of a building's footprint (SWEREF 99 TM), or null. @param {any} b */
    function middleOf(b) {
      const ring = (b && b.ring) || [];
      if (!ring.length) return null;
      const box = ring.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
      return { e: (box[0] + box[2]) / 2, n: (box[1] + box[3]) / 2 };
    }
    /**
     * Check a model against a plan: the building, the findings and the ground used. The terrain only when the plan's 3D view has
     * read it (viz/plan-3d.groundOf), else the model's own lowest point.
     * The property boundaries are read from the workspace's map layers only when the plan sets a distance to them. Without a plan
     * (none in the workspace) only the building and the site's conditions are told (P3: where there is no detailed plan, those are
     * what the board tries the location against).
     * `complement`: the building is tried as a complementary building without a permit too (utredning rule 17, PBL 9 kap. 4–5 §§),
     * in a plan or, without one, outside a detailed plan.
     * @param {string} modelId @param {string} planId '' for none @param {any[]} [list] the workspace's datasets @param {{complement?: boolean}} [o]
     */
    async function run(modelId, planId, list = [], o = {}) {
      const building = await buildingOf(modelId, planId);
      const groundAt = building.groundAt; const finished = building.finished;
      const conditions = await siteFacts.conditionsOf(building.place, building.ring, list).catch((err) => { D.log('plan-check', err); return []; });
      if (!planId) {
        // Outside a detailed plan: the buildings around, for the question of a new coherent settlement (P3).
        const neighbours = await siteFacts.neighboursOf(building.place, building.ring, list).catch((err) => { D.log('plan-check', err); return null; });
        const own = o.complement || building.buried !== null || building.sunk ? planCheck.check(building, [], { groundAt, finished, complement: !!o.complement, outside: true }) : null;
        return { building, findings: own ? own.findings : [], samples: 0, ground: own ? own.ground : { from: 'model', height: null }, storeys: own ? own.storeys : [], conditions, neighbours, planless: true };
      }
      const { rows, entryOf, regulation, facts } = await planMeter.planOf(planId);
      const parcels = planCheck.needsParcels(rows, facts) ? await planMeter.parcelsOf(building.place, list) : null;
      // Area regulations bind where no detailed plan does: the board tries the location too, so the buildings around are told (P3).
      const neighbours = regulation ? await siteFacts.neighboursOf(building.place, building.ring, list).catch((err) => { D.log('plan-check', err); return null; }) : null;
      return Object.assign({ building, conditions, regulation: !!regulation, neighbours }, planCheck.check(building, rows, { entryOf, groundAt, parcels, regulation, plan: facts, finished, complement: !!o.complement }));
    }
    /**
     * The site's conditions as a list: per layer its theme, whether the building lies in one of its areas or how near the nearest
     * is, and the layer with the day it was fetched. @param {any[]} list siteFacts.conditionsOf @param {(v: any, d?: number) => string} num
     */
    function conditionsList(list, num) {
      const KIND = { inside: 'warn', hole: 'accent', near: 'accent', none: null };
      return h('ul', { class: 'dm-stack-sm dm-plancheck-findings', 'data-plancheck-conditions': '' }, list.map((c) => {
        const where = c.inside ? 'inside' : c.hole ? 'hole' : c.distance !== null ? 'near' : 'none';
        const said = c.inside ? (c.labels.length ? t('plancheck.cond.inside.labels', { labels: c.labels.join(', ') }) : t('plancheck.cond.inside'))
          : where === 'hole' ? t('plancheck.cond.hole') : where === 'near' ? t('plancheck.cond.near', { distance: num(c.distance, 0) }) : t('plancheck.cond.none');
        return h('li', { class: 'dm-stack-xs', 'data-plancheck-condition': c.theme, 'data-plancheck-where': where },
          h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: KIND[where], text: t('plancheck.cond.' + where + '.badge') }), h('strong', { text: t('plancheck.cond.theme.' + c.theme) })),
          h('p', { class: 'dm-small', text: said }),
          h('p', { class: 'dm-help dm-xs', text: c.date ? t('plancheck.cond.source', { layer: c.layer, date: c.date }) : t('plancheck.cond.source.nodate', { layer: c.layer }) }));
      }));
    }

    /**
     * The buildings around, outside a detailed plan: the basis for the question of a new coherent settlement, which the board decides.
     * @param {any} n siteFacts.neighboursOf @param {(v: any, d?: number) => string} num
     */
    function neighboursPart(n, num) {
      return h('div', { class: 'dm-stack-sm', 'data-plancheck-neighbours': n ? String(n.around) : 'none' },
        h('h4', { text: t('plancheck.neighbours') }),
        h('p', { class: 'dm-help dm-xs', text: t('plancheck.neighbours.help') }),
        n ? h('p', { class: 'dm-small', text: t('plancheck.neighbours.count', { near: n.near, around: n.around, nearDist: siteFacts.NEIGHBOURS.near, aroundDist: siteFacts.NEIGHBOURS.around }) }) : null,
        n ? h('p', { class: 'dm-small', text: n.nearest === null ? t('plancheck.neighbours.nearest.none') : t('plancheck.neighbours.nearest', { distance: num(n.nearest, 0) }) }) : null,
        n && n.overlapping ? h('p', { class: 'dm-small', 'data-plancheck-overlapping': String(n.overlapping), text: t('plancheck.neighbours.overlapping', { n: n.overlapping }) }) : null,
        n ? h('p', { class: 'dm-help dm-xs', text: t('plancheck.neighbours.source', { layers: n.layers.map((x) => (x.date ? `${x.layer} (${x.date})` : x.layer)).join(', ') }) })
          : h('p', { class: 'dm-help dm-small', text: t('plancheck.neighbours.empty') }));
    }

    const storeyName = (name) => name || t('plancheck.storey.none');
    /** A finding's heading, its words and the storeys and parts it names, for the list, for an issue and for a plan's website. @param {any} f @param {string} [lang] another language than the interface's, for a page */
    function wordsOf(f, lang) {
      const t = lang ? (/** @type {string} */ key, /** @type {any} */ params) => i18n.tIn(lang, key, params) : base.t; const storeyName = (name) => name || t('plancheck.storey.none');
      const num = (x, d = 1) => (lang ? (Number(x) || 0).toLocaleString(lang, { maximumFractionDigits: d }) : i18n.formatNumber(Number(x) || 0, { maximumFractionDigits: d }));
      const v = { value: num(f.value), limit: num(f.limit) };
      // How the height was measured: the ridge to the roof's top, or the building's top standing for it, and what the top means
      // for a total height, a byggnadshöjd and a height of no named kind.
      const measured = () => t('plancheck.measured.' + (f.measure === 'nock' ? (f.measured === 'roof' ? 'roof' : 'top') : f.measured === 'facade' ? 'facade' : f.measure || 'other'));
      const dir = (b) => t('plancheck.dir.' + ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'][Math.round((((b % 360) + 360) % 360) / 45) % 8]);
      // The level a height is measured from (PLAN 30 a): the ground's mean level beside the building, allmän plats's level within
      // six metres of it, or the model's lowest point.
      const reference = () => {
        const r = f.reference;
        if (!r) return t(f.ground === 'terrain' ? 'plancheck.ground.terrain' : 'plancheck.ground.model');
        if (r.from === 'model') return t('plancheck.ground.model');
        if (r.from === 'street') return t('plancheck.level.street', { near: num(r.near), street: num(r.street), mean: num(r.mean) });
        const said = [t('plancheck.level.mean', { mean: num(r.mean), corners: r.corners === null ? '–' : num(r.corners) })];
        if (r.sixMetre && r.applies) said.push(t('plancheck.level.street.none', { near: num(r.near) }));
        else if (r.sixMetre && r.bfs2020 === true) said.push(t('plancheck.level.street.not', { near: num(r.near) }));
        return said.join(' ');
      };
      // The facade a byggnadshöjd is measured against, why it is suggested, and the height against each facade.
      const facade = () => {
        const fa = f.facades && f.facade >= 0 ? f.facades[f.facade] : null;
        if (!fa) return '';
        return [t('plancheck.facade.at', { dir: dir(fa.bearing), length: num(fa.length) }), f.why ? t('plancheck.facade.why.' + f.why) : '',
          t('plancheck.facades', { list: f.facades.map((x) => `${dir(x.bearing)} ${num(x.value)} m`).join(', ') }), t('plancheck.facade.judge')].filter(Boolean).join(' ');
      };
      // The dormers and frontispieces that raise the building height, with their measures, and the height per body (rules 9–10).
      // The cases compared with were read in the original (P-491): MÖD 2012:38 and P 6668-17 (about 4 m, a third of the roof),
      // P 9128-16 (about 6 m, slightly set back, to the ridge) and P 2076-12 (3.2 m, for its size) counted, and so did P 10235-14's of
      // 1.3–1.4 m, high, close together and not set back, "inte enbart" by their length; MÖD 2018:4's four of 1.6 m did not.
      const rises = () => (f.rises && f.rises.length ? [t('plancheck.rises.without', { value: num(f.without) }),
        ...f.rises.map((x, i) => t('plancheck.rises.item', { n: i + 1, value: num(x.value), width: num(x.width), share: num((x.share || 0) * 100, 0), setback: num(x.setback),
          ridge: t(x.ridge ? 'plancheck.rises.ridge.yes' : 'plancheck.rises.ridge.no'), glass: num((x.glass || 0) * 100, 0) })),
        f.pitch !== null && f.pitch !== undefined ? t('plancheck.rises.pitch', { pitch: num(f.pitch, 0) }) : '', t('plancheck.rises.compare')].filter(Boolean).join(' ') : '');
      const bodies = () => (f.bodies && f.bodies.length ? t('plancheck.bodies', { list: f.bodies.map((b, i) => t('plancheck.body.item', { n: i + 1, area: num(b.area, 0), value: b.value === null ? '–' : num(b.value), dir: b.bearing === null ? '–' : dir(b.bearing) })).join('; ') }) : '');
      const storeyWords = (x) => t('plancheck.storeys.kind.' + x.kind + (x.kind === 'attic' || x.kind === 'basement' ? '.' + x.counts : ''), { name: storeyName(x.name), over: x.over === null ? '–' : num(x.over) });
      const untried = 'plancheck.height.untried' + (f.assume && f.assume.includes('sunk') ? '.sunk' : '');
      const words = {
        buried: () => t('plancheck.buried', v), sunk: () => t('norway.assume.sunk'),
        storeys: () => [t('plancheck.storeys.value', { value: f.value, limit: f.limit }), f.most > f.value ? t('plancheck.storeys.most', { most: f.most }) : '',
          f.list && f.list.length ? t('plancheck.storeys.list', { list: f.list.map(storeyWords).join('; ') }) : '',
          f.bodies ? t('plancheck.storeys.bodies', { list: f.bodies.map((b, i) => t('plancheck.storeys.body', { n: i + 1, value: b.yes })).join(', ') }) : ''].filter(Boolean).join(' '),
        bs39: () => (f.value === null ? t('plancheck.bs39.none', { limit: num(f.limit), height: num(f.height) }) : t('plancheck.bs39.value', { value: num(f.value), limit: num(f.limit), height: num(f.height) }))
          + (f.value !== null && f.sources.length ? ' ' + (f.accuracy === null ? t('plancheck.boundary.untold', { sources: f.sources.join(', ') }) : t('plancheck.boundary.accuracy', { sources: f.sources.join(', '), accuracy: num(f.accuracy) })) : ''),
        complement: () => [t(f.value === null ? 'plancheck.height.untried' : 'plancheck.complement.value', { value: num(f.value), limit: num(f.limit), where: t(f.inPlan ? 'plancheck.complement.inplan' : 'plancheck.complement.outside'), para: f.inPlan ? 4 : 5 }),
          f.within ? t('plancheck.within', { over: num(Math.abs(f.value - f.limit)), within: num(f.within) }) : '',
          t('plancheck.complement.conditions', { list: f.conditions.map((c) => t('plancheck.complement.' + c.key, { value: f.buried && c.key === 'ridge' ? '–' : num(c.value, c.key === 'ridge' ? 2 : 1), limit: num(c.limit, 1) }) + ': ' + D.inline(t('plancheck.status.' + c.status))).join('; ') }),
          reference(), t('plancheck.complement.note')].filter(Boolean).join(' '),
        outside: () => t(f.bounded ? 'plancheck.outside.bounds' : 'plancheck.outside', { share: num(f.share * 100, 0) }),
        nouse: () => t('plancheck.nouse', { share: num(f.share * 100, 0) }),
        use: () => t(f.regulation ? 'plancheck.use.regulation' : f.form === 'kvarter' ? 'plancheck.use.ok' : 'plancheck.use.' + f.form, { share: num(f.share * 100, 0) }),
        prick: () => t('plancheck.prick', { share: num(f.share * 100, 0) }) + (f.under ? ' ' + t('plancheck.prick.under', { value: num(f.under, 0) }) : ''),
        height: () => f.value === null ? t(untried, v) : [t(f.bound === 'min' ? 'plancheck.height.min' : f.bound === 'exact' ? 'plancheck.height.exact' : 'plancheck.height.value', v),
          f.within ? t('plancheck.within', { over: num(Math.abs(f.value - f.limit)), within: num(f.within) }) : '',
          f.value < 0 ? t('plancheck.below') : '', measured(), facade(), rises(), bodies(), reference()].filter(Boolean).join(' '),
        absolute: () => f.buried ? t(untried, { limit: '+' + v.limit }) : f.value === null ? t('plancheck.absolute.unknown', v)
          : t(f.bound === 'min' ? 'plancheck.absolute.min' : f.bound === 'exact' ? 'plancheck.absolute.exact' : 'plancheck.absolute.value', v) + ' ' + measured(),
        area: () => t(f.percent === null ? 'plancheck.area.value' : 'plancheck.area.percent', { value: num(f.value, 0), limit: num(f.limit, 0), percent: num(f.percent) }),
        pitch: () => f.value === null ? t('plancheck.pitch.unknown', { limit: num(f.limit, 0) }) : t('plancheck.pitch.' + (f.bound === 'min' ? 'min' : 'max'), { value: num(f.value, 0), limit: num(f.limit, 0) }),
        gross: () => (f.value === null ? t('plancheck.gross.unknown', { limit: num(f.limit, 0) })
          : t(f.percent === null ? 'plancheck.gross.' + (f.bound === 'min' ? 'min' : 'max') : 'plancheck.gross.percent', { value: num(f.value, 0), limit: num(f.limit, 0), percent: num(f.percent) }))
          + (f.above ? ' ' + t('plancheck.gross.above') : '') + (f.value === null ? '' : ' ' + t('plancheck.gross.bound')),
        boundary: () => f.value === null ? t('plancheck.boundary.none', { limit: num(f.limit) })
          : t('plancheck.boundary.value', { value: num(f.value), limit: num(f.limit) }) + ' '
            + (f.accuracy === null ? t('plancheck.boundary.untold', { sources: f.sources.join(', ') }) : t('plancheck.boundary.accuracy', { sources: f.sources.join(', '), accuracy: num(f.accuracy) })),
      };
      // The heading: the height's kind with its bound (Högsta nockhöjd, Lägsta totalhöjd), the pitch and the gross area with theirs.
      const title = f.check === 'height' || f.check === 'absolute'
        ? t('plancheck.bound.' + (f.bound || 'max'), { what: t('plancheck.measure.' + (f.measure || 'other')) }) + (f.check === 'absolute' ? ' ' + t('plancheck.zero') : '')
        : f.check === 'pitch' || f.check === 'gross' ? t('plancheck.check.' + f.check + '.' + (f.bound === 'min' ? 'min' : 'max'))
        : f.check === 'storeys' ? t('plancheck.check.storeys.' + (f.bound || 'max'))
        : t('plancheck.check.' + f.check);
      // Which storeys and building parts lie in the area, and the storeys over a height (F170 c).
      const parts = f.status === 'fail' && f.by ? [
        f.by.storeys.length ? t('plancheck.by.storeys', { list: f.by.storeys.slice(0, 8).map((s) => `${storeyName(s.name)} ${num(s.m2, 0)} m²`).join(', ') }) : '',
        f.by.kinds.length ? t('plancheck.by.kinds', { list: f.by.kinds.slice(0, 8).map((s) => `${s.name || t('plancheck.kind.none')} ${num(s.m2, 0)} m²`).join(', ') }) : '',
      ].filter(Boolean) : [];
      if (f.storeys && f.storeys.length) parts.push(t('plancheck.by.over', { list: f.storeys.map((s) => `${storeyName(s.name)} ${num(s.value)} m`).join(', ') }));
      // What the height rests on (utredning rule 24), for a person to weigh.
      const assumed = f.assume && f.assume.length ? t('plancheck.assume.list', { list: f.assume.map((a) => t('plancheck.assume.' + a)).join(' ') }) : '';
      return { title, said: words[f.check] ? words[f.check]() : '', parts, assumed };
    }

    /** The plan the person chose for a model, for this visit: Kontrollera draws the card anew whenever a dataset is saved (J159). @type {Map<string, string>} */
    const CHOSEN = new Map();
    /**
     * The card. @param {any} ctx shell context @param {any} ds the model @returns {HTMLElement}
     */
    function card(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'plan-check' });
      const st = { busy: false, error: '', saved: '', sheetBusy: false, sheetSaved: '', result: /** @type {any} */ (null), planId: '', chosen: false, proposalBusy: false, complement: false };
      // Boverket's open services at the building, each on a press of its own; a source held back has no button.
      const sources = siteSources.create(ui);
      const plans = () => plansIn(store.get().datasets || []);
      { const was = CHOSEN.get(ds.id); if (was && plans().some((p) => p.id === was)) { st.planId = was; st.chosen = true; } }
      // The place's basis; a detailed plan or area regulations that hold the place are chosen until the person chooses.
      const basis = basisView.create({ modelId: ds.id, datasets: () => store.get().datasets || [], onFetch: () => { store.set({ pendingImportSource: 'geodata' }); shell.activate('inhamta'); }, onPlace: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelPlace: { datasetId: ds.id } }); },
        onBasis: (r) => {
          const first = r.plans[0];
          if (st.chosen || !first || first.id === st.planId || !plans().some((p) => p.id === first.id)) return;
          st.planId = first.id; st.result = null; drawCard();
        } });
      originOf(ds.id).then((at) => basis.update(at, 'origin')).catch((err) => { D.log('plan-check', err); basis.update(null); });
      const go = () => memo.start();
      const showInPlan = (row) => { D.require('data/open-in').open({ store, shell }, st.planId, { openPlanObject: row ? { datasetId: st.planId, objektid: row.objektid } : null }); };
      const show3d = () => { D.require('data/open-in').open({ store, shell }, st.planId, { openPlan3d: st.planId }); };
      const KIND = { ok: 'ok', fail: 'error', unknown: 'warn' };
      /** A finding: its status, what was checked, the provision's text and the numbers, and the way to its area. */
      function finding(f) {
        const { title, said, parts, assumed } = wordsOf(f);
        return h('li', { class: 'dm-stack-xs', 'data-plancheck-finding': f.check, 'data-plancheck-status': f.status },
          h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: KIND[f.status] || null, text: t('plancheck.status.' + f.status) }), h('strong', { text: title })),
          f.text ? h('p', { class: 'dm-small', text: f.text }) : null,
          h('p', { class: 'dm-help dm-small', text: said }),
          parts.length ? h('p', { class: 'dm-help dm-small', 'data-plancheck-by': '', text: parts.join(' ') }) : null,
          assumed ? h('p', { class: 'dm-help dm-xs', 'data-plancheck-assume': '', text: assumed }) : null,
          f.rows && f.rows.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plancheck.show'), icon: 'map', size: 'sm', title: t('plancheck.show.hint'), 'data-plancheck-show': String(f.rows[0].objektid || ''), onClick: () => showInPlan(f.rows[0]) })) : null);
      }
      /**
       * The findings that did not pass as issues (P3): a BCF file with a topic per finding, its words and the plan's provision, and
       * the model's file in its header, saved to the computer. Nothing is sent; the person opens it where the project's issues are.
       */
      async function saveIssues() {
        const r = st.result;
        const todo = r ? r.findings.filter((f) => f.status !== 'ok') : [];
        if (!todo.length) return;
        try {
          const bcfXml = await D.ensure(['issues'], () => D.require('data/bcf-xml'));
          const meta = await D.require('data/datasets').get(ds.id);
          const planName = (plans().find((p) => p.id === st.planId) || {}).name || '';
          const now = new Date().toISOString();
          const header = bcfXml.headerOf(meta);
          const itemsBy = (/** @type {string} */ author) => todo.map((f) => {
            const w = wordsOf(f);
            const description = [f.text || '', w.said, w.parts.join(' '), w.assumed, t('plancheck.issue.source', { plan: planName, status: t('plancheck.status.' + f.status) })].filter(Boolean).join('\n\n');
            return { topic: { guid: bcfXml.newGuid(), title: `${w.title}: ${t('plancheck.status.' + f.status)}`.slice(0, 255), description, topic_type: bcfXml.DEFAULT_TYPE, topic_status: bcfXml.DEFAULT_STATUS, labels: [t('plancheck.issue.label')], creation_date: now, creation_author: author || null }, comments: [], header, viewpoints: [] };
          });
          const saved = await (await D.ensure(['share'], () => D.require('ui/share/review'))).saveBcf(ctx, { project: ds.name, file: `${t('plancheck.issue.file')} ${(meta && meta.name) || ''}`.trim(),
            build: (author) => bcfXml.write(itemsBy(author), { author, projectName: String((meta && meta.name) || ds.name || '') }) });
          if (!saved) return;
          st.saved = t('plancheck.issue.saved', { n: todo.length });
        } catch (err) { st.error = String((err && err.message) || err); }
        drawCard();
      }
      /**
       * The site plan and the area summary as a PDF (L2): the building checked on the workspace's map layers near it, with its
       * distances to the property boundaries, its heights and areas, the plan's boundary and prickmark when it stands in a plan,
       * and the model file's SHA-256 in the title block. Reads only the workspace's own datasets; nothing is sent.
       */
      /** The provisions proposed from the building as a new detailed plan (P4), then opened in Bearbeta to draw its uses. */
      async function makeProposal() {
        if (st.proposalBusy || !st.result) return;
        st.proposalBusy = true; st.error = ''; drawCard();
        try {
          const meta = await planProposal.create(st.result, { name: t('planproposal.name', { model: ds.name }) });
          ui.toast.show(t('planproposal.created', { name: meta.name }), { kind: 'ok' });
          D.require('data/open-in').open({ store, shell }, meta.id);
          return;
        } catch (err) { st.error = String((err && err.message) || err); D.log('plan-check', err); }
        st.proposalBusy = false; drawCard();
      }
      /** The proposed provisions put in the detailed plan chosen, once the person has said so. */
      async function addProposal() {
        const plan = plans().find((p) => p.id === st.planId); if (st.proposalBusy || !st.result || !plan) return; const items = planProposal.proposalOf(st.result);
        if (!(await ui.dialog.confirm(t('planproposal.add.confirm', { n: items.length, name: plan.name }), { okLabel: t('planproposal.add') }))) return;
        st.proposalBusy = true; st.error = ''; drawCard();
        try { const n = await planProposal.addTo(st.result, plan.id); ui.toast.show(t('planproposal.added', { n, name: plan.name }), { kind: 'ok' }); D.require('data/open-in').open({ store, shell }, plan.id); return; } catch (err) { st.error = String((err && err.message) || err); D.log('plan-check', err); }
        st.proposalBusy = false; drawCard();
      }
      /** The proposed provisions with the measured values they round up, and the way to make them a plan. @param {any} r */
      function proposalPart(r) {
        const items = planProposal.proposalOf(r);
        if (!items.length) return null;
        return h('div', { class: 'dm-stack-sm', 'data-planproposal': String(items.length) },
          h('h4', { text: t('planproposal.title') }),
          h('p', { class: 'dm-help dm-xs', text: t('planproposal.help') }),
          h('ul', { class: 'dm-stack-sm' }, items.map((it) => h('li', { class: 'dm-small', 'data-planproposal-item': it.key, 'data-planproposal-value': String(it.value),
            text: t('planproposal.item', { text: it.row.formulering, measured: num(it.measured, it.key === 'area' ? 0 : 2) }) }))),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('planproposal.create'), icon: 'plus', size: 'sm', variant: 'ghost', loading: st.proposalBusy, title: t('planproposal.create.hint'), 'data-planproposal-create': '', onClick: makeProposal }),
            r.planless || r.regulation || !st.planId ? null : ui.button({ label: t('planproposal.add'), icon: 'plus', size: 'sm', variant: 'ghost', loading: st.proposalBusy, title: t('planproposal.add.hint'), 'data-planproposal-add': '', onClick: addProposal })));
      }
      async function saveSitePlan() {
        const r = st.result;
        if (!r || !r.building || st.sheetBusy) return;
        st.sheetBusy = true; st.sheetSaved = ''; st.error = ''; drawCard();
        try {
          const made = await sitePlanSheet.make(ds, r.building, { list: store.get().datasets || [], planId: r.planless ? '' : st.planId });
          const files = ctx.services.files;
          files.download(made.blob, files.safeName(`${t('siteplan.title')} ${ds.name}`.trim(), 'pdf'));
          st.sheetSaved = t('siteplan.saved', { scale: made.scale, n: made.dimensions });
          D.require('data/process-guide').mark(ds.id, 'siteplan', {}).catch((err) => D.log('process-guide', err));
        } catch (err) { st.error = String((err && err.message) || err); D.log('site-plan', err); }
        st.sheetBusy = false;
        drawCard();
      }
      function drawCard() {
        const list = plans();
        if (!list.some((p) => p.id === st.planId)) st.planId = list[0] ? list[0].id : '';
        const sel = /** @type {any} */ (h('dm-select', { label: t('plancheck.plan'), 'data-plancheck-plan': '' }));
        sel.options = list.map((p) => ({ value: p.id, label: p.name }));
        sel.value = st.planId;
        sel.addEventListener('change', () => { st.planId = sel.value; st.chosen = true; CHOSEN.set(ds.id, st.planId); st.result = null; drawCard(); });
        const r = st.result;
        const b = r ? r.building : null;
        // Whether the building is tried as a complementary building without a permit too (utredning rule 17).
        const complement = /** @type {any} */ (h('dm-switch', { label: t('plancheck.complement.switch'), title: t('plancheck.complement.switch.hint'), 'data-plancheck-complement': '' }));
        complement.checked = st.complement;
        complement.addEventListener('change', () => { st.complement = !!complement.checked; st.result = null; drawCard(); });
        const kv = /** @type {any} */ (h('dm-kv'));
        const left = b ? ['eave', 'high', 'under', 'low', 'stairs'].filter((k) => b.excluded[k] >= 0.5).map((k) => t('plancheck.excluded.' + k, { value: num(b.excluded[k], 0) })) : [];
        if (b) kv.items = [
          { label: t('plancheck.footprint'), value: `${num(b.area, 0)} m²` },
          ...(left.length ? [{ label: t('plancheck.excluded'), value: left.join(', ') }] : []),
          { label: t('plancheck.top'), value: b.topAbs !== null ? `+${num(b.topAbs)} (${t('plancheck.height.over', { value: num(b.height) })})` : t('plancheck.height.over', { value: num(b.height) }) },
          { label: t('plancheck.place'), value: t('plancheck.place.' + b.from) },
          // Per storey: the building area its parts cover and its top; per building part: the area of each kind (F170 c).
          ...(b.storeys.length > 1 || (b.storeys[0] && b.storeys[0].name) ? [{ label: t('plancheck.storeys'), value: b.storeys.map((s) => t('plancheck.storey.value', { name: storeyName(s.name), area: num(s.area, 0), top: num(s.top - b.base) })).join('; ') }] : []),
          ...(b.kinds.length ? [{ label: t('plancheck.kinds'), value: b.kinds.slice(0, 12).map((k) => `${k.name || t('plancheck.kind.none')} ${num(k.area, 0)} m²`).join(', ') + (b.kinds.length > 12 ? ' …' : '') }] : []),
          // The storeys as PBF 1 kap. 4 § counts them (rules 18–20).
          ...(r.storeys && r.storeys.length ? [{ label: t('plancheck.storeys.pbf'), value: r.storeys.map((x) => t('plancheck.storeys.kind.' + x.kind + (x.kind === 'attic' || x.kind === 'basement' ? '.' + x.counts : ''), { name: storeyName(x.name), over: x.over === null ? '–' : num(x.over) })).join('; ') }] : []),
        ];
        const fails = r ? r.findings.filter((f) => f.status === 'fail').length : 0; const open = r ? r.findings.filter((f) => f.status === 'unknown').length : 0;
        // A plan chosen that has not gained legal force, or no longer applies, is said so beside the choice and over the result (F517 a).
        const chosen = list.find((p) => p.id === st.planId);
        const status = chosen && chosen.plan ? String(chosen.plan.status || '') : '';
        const notInForce = planBasis.notInForce(status, chosen && chosen.plan && chosen.plan.datumLagakraft);
        const warning = notInForce ? h('div', { class: 'dm-row-wrap', 'data-plancheck-notinforce': notInForce },
          h('dm-badge', { kind: 'warn', text: t('planbasis.notinforce') }),
          h('span', { class: 'dm-warn dm-small', text: t(notInForce === 'forslag' ? 'plancheck.proposal' : 'plancheck.ended', { status }) })) : null;
        replace(el,
          h('h3', { text: t('plancheck.title') }),
          h('p', { class: 'dm-help', text: t('plancheck.help') }),
          basis.el,
          list.length ? sel : h('p', { class: 'dm-help dm-small', 'data-plancheck-none': '', text: t('plancheck.noplan') }),
          warning,
          complement,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t(list.length ? 'plancheck.run' : 'plancheck.run.site'), icon: 'scan-line', size: 'sm', loading: st.busy, title: t(list.length ? 'plancheck.run.hint' : 'plancheck.run.site.hint'), 'data-plancheck-run': '', onClick: go }),
            r && !r.planless ? ui.button({ label: t('plancheck.show3d'), icon: 'box', size: 'sm', title: t('plancheck.show3d.hint'), 'data-plancheck-3d': '', onClick: show3d }) : null,
            r && r.building ? ui.button({ label: t('siteplan.save'), icon: 'file-output', size: 'sm', variant: 'ghost', loading: st.sheetBusy, title: t('siteplan.save.hint'), 'data-plancheck-siteplan': '', onClick: saveSitePlan }) : null),
          st.sheetSaved ? h('p', { class: 'dm-help dm-small', 'data-plancheck-siteplan-saved': '', text: st.sheetSaved }) : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-plancheck-error': '', text: st.error }) : null,
          r ? h('div', { class: 'dm-stack-sm', 'data-plancheck-result': r.planless ? 'site' : fails ? 'fail' : 'ok' },
            r.planless ? h('p', { class: 'dm-small', text: t('plancheck.planless') })
              : h('p', { class: fails ? 'dm-error dm-small' : 'dm-small', text: fails ? t('plancheck.fails', { n: fails }) : open ? t('plancheck.passes.open', { n: open }) : t('plancheck.passes') }),
            // What the act still allows, by the wording that holds today (9 kap. 60 § PBL, P-367).
            fails ? h('p', { class: 'dm-help dm-small', 'data-plancheck-deviation': '', text: allowed() }) : null,
            warning ? warning.cloneNode(true) : null,
            r.regulation ? h('p', { class: 'dm-help dm-small', 'data-plancheck-regulation': '', text: t('plancheck.regulation') }) : null,
            kv,
            r.planless && !r.findings.length ? null : r.findings.length ? h('ul', { class: 'dm-stack-sm dm-plancheck-findings' }, r.findings.map(finding)) : h('p', { class: 'dm-help dm-small', text: t('plancheck.nothing') }),
            r.findings.some((f) => f.status !== 'ok') ? h('div', { class: 'dm-row-wrap' },
              ui.button({ label: t('plancheck.issue.save'), icon: 'message-square', size: 'sm', variant: 'ghost', title: t('plancheck.issue.save.hint'), 'data-plancheck-issues': '', onClick: saveIssues }),
              st.saved ? h('span', { class: 'dm-help dm-small', 'data-plancheck-issues-saved': '', text: st.saved }) : null) : null,
            r.ground.from === 'model' && !r.planless ? h('p', { class: 'dm-help dm-xs', 'data-plancheck-assumption': '', text: t('plancheck.assume.ground') }) : null,
            h('p', { class: 'dm-help dm-xs', 'data-plancheck-bya': '', text: t('plancheck.assume.bya') }),
            // Provisions a new plan could set for this building, as a volume study (P4).
            proposalPart(r),
            // The site's conditions from the workspace's map layers: facts with their source, never a decision (P3).
            h('h4', { text: t('plancheck.conditions') }),
            h('p', { class: 'dm-help dm-xs', text: t('plancheck.conditions.help') }),
            r.conditions && r.conditions.length ? conditionsList(r.conditions, num) : h('p', { class: 'dm-help dm-small', 'data-plancheck-conditions-none': '', text: t('plancheck.conditions.empty') }),
            sources.el,
            r.planless || r.regulation ? neighboursPart(r.neighbours, num) : null) : null);
      }
      drawCard();
      // The answer holds the ground and the place as functions, so it is shown again during the visit; afterwards what it found is told.
      const memo = memory.of(el, ds, 'plan-check', { state: st, draw: drawCard, basis: () => memory.workspace(ds, store.get().datasets),
        read: async () => { const { planId, complement } = st; return { result: await run(ds.id, planId, store.get().datasets || [], { complement }), planId, complement }; },
        show: (v) => { Object.assign(st, v || { result: null, saved: '', sheetSaved: '' }); if (v) sources.place(v.result.building.ring); },
        done: ({ result: r, planId }) => {
          const middle = middleOf(r.building); if (middle) basis.update(middle, 'building');
          const fails = r.findings.filter((f) => f.status === 'fail');
          // The process guide's step (data/process-guide): tried against the plan, and whether anything failed.
          D.require('data/process-guide').mark(ds.id, 'plancheck', { ok: !fails.length }).catch((err) => D.log('process-guide', err));
          // The provisions not met go along by name, so that what shows the building in red can say why (G660).
          if (planId) checked.keep(store, r.building, { planId, modelId: ds.id, name: ds.name || '', failed: fails.length > 0, fails: fails.map((f) => wordsOf(f).title + (f.text ? ': ' + f.text : '')) });
        },
        get: () => (st.result ? { result: st.result, planId: st.planId, complement: st.complement } : null),
        // With no plan tried the place was, and it is the workspace that lacks something, not the model (G662).
        found: (v) => Object.assign(memory.counted(v.result.findings.filter((f) => f.status !== 'ok').length, { tried: v.result.findings.length }), v.planId || v.result.findings.length ? {} : { lacks: 'plan' }),
        kept: (v) => ((v.planId && !plans().some((p) => p.id === v.planId)) || (st.chosen && st.planId !== v.planId) ? null : Object.assign({}, v, { chosen: true })) });
      return el;
    }
    /** What the act still allows when something fails, by the wording that holds today (9 kap. 60 § PBL, P-367); check.plan_fit says it too. */
    const allowed = () => t('plancheck.deviation.' + dates.editions('deviation', dates.today()).open[0]);

    return { wordsOf, allowed, originOf, middleOf, conditionsList, neighboursPart, card, run, buildingOf, plansIn, LEFT_OUT: planMeter.LEFT_OUT };
  });
})();
