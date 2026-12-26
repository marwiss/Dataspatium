// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Pröva mot Bebauungsplan och Bauordnung* in Kontrollera for an IFC model while the country for modelling is Germany (P-2737). On the
 * person's press the building is measured from the model and held against the German plans of the workspace it stands in and against the
 * state's building act (data/germany-check). The ground is the workspace's terrain where it has one, since the act counts from the
 * natural ground, else the one the model draws. *Hämta fastigheten* fetches the parcels and the land use round the building from the
 * state's service (api/de-parcels, after the consent), which gives the plot's area and the distances. The person gives what the model does
 * not hold: the plot's area when it is another, what else on the plot counts, and the kind of area. Nothing in the model changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/germany-check-card', ['ui/base', 'data/plan-check', 'data/plan-meter', 'data/house-parts', 'data/germany-check', 'data/germany-boundary', 'api/de-parcels', 'data/geo', 'data/country', 'data/rulesets', 'data/plan-ground', 'viz/plan-3d', 'platform/storage/idb', 'ui/kinds/check-memory', 'ui/consent-way', 'ui/kinds/checked-buildings', 'data/rule-dates', 'ui/analysis/rule-date'], (base, planCheck, planMeter, houseParts, germany, boundary, parcels, geo, country, rulesets, planGround, plan3d, idb, memory, consentWay, checked, dates, ruleDate) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', fail: 'error', unknown: null };
    const MOST_PLANS = 20;
    /** At most this many models beside the building are measured, and this many houses of one model each by itself. */
    const MOST_OTHERS = 5; const MOST_HOUSES = 6;
    const KEPT = 'dataspatium.germany-check:';
    /** The states whose building act the app has, as a sentence names them. */
    const acts = () => i18n.listOf(country.mapped('DE'));
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

    /** The terrain round the building in SWEREF 99 TM: the one a plan's 3D view read, else one of the workspace. @param {any} building @param {any[]} list @param {any[]} plans */
    async function terrainAt(building, list, plans) {
      const ring = (building.ring || []).map((/** @type {number[]} */ p) => geo.swerefToWgs84(p[0], p[1]));
      if (ring.length < 4 || !ring.every((/** @type {number[]} */ p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;
      const all = (/** @type {any} */ at) => ring.every((/** @type {number[]} */ p) => at(p[0], p[1]) !== null);
      const read = plans.map((p) => ({ name: p.name, at: plan3d.groundOf(p.id) })).find((x) => x.at && all(x.at)) || await planGround.ofWorkspace(list, ring);
      const at = read && read.at;
      return read && at && all(at) ? { name: read.name, at: (/** @type {number} */ e, /** @type {number} */ n) => { const p = geo.swerefToWgs84(e, n); return at(p[0], p[1]); } } : null;
    }
    const outlineOf = (/** @type {any} */ b) => (b.outline && b.outline.length >= 4 ? b.outline : b.ring || []);
    /**
     * The houses of a model that stand apart, each measured by itself, from west to east; the model as it was measured when it has but one.
     * `left`: how many were not measured, or Infinity when the model is too wide to tell them apart.
     * @param {any} parts planMeter.partsOf @param {any} place @param {any} groundAt @param {any} building the whole model as measured
     * `may` and `apart`: why one of them may be several (data/house-parts)
     * @returns {Promise<{list: any[], left: number, may: string[], apart: number}>}
     */
    async function housesOf(parts, place, groundAt, building) {
      const at = building.ground && building.ground.from === 'terrain' && building.z0 !== null && building.z0 !== undefined ? building.ground.height - building.z0 : null;
      const { houses, may, apart } = await houseParts.split(parts.parts, { ground: at, turn }); const one = { list: [building], left: houses ? 0 : Infinity, may, apart }; if (!houses || houses.length < 2) return one;
      const list = []; for (const own of houses.slice(0, MOST_HOUSES)) { const b = await planCheck.buildingOf(own, place, { groundAt, turn, levels: parts.levels }); if (outlineOf(b).length >= 4) list.push(b); }
      if (list.length < 2) return one;
      const west = (/** @type {any} */ b) => Math.min(...outlineOf(b).map((/** @type {number[]} */ p) => p[0])); return { list: list.sort((a, b) => west(a) - west(b)), left: Math.max(0, houses.length - MOST_HOUSES), may, apart };
    }
    /**
     * The other houses of the workspace that stand near: models placed on the map whose outline is within REACH and does not lie over this one's,
     * which would be the same house by another discipline. A model of several houses gives each of them. @param {string} id @param {any} building @param {any[]} houses the model's own @param {any[]} list @param {any} groundAt @param {any[]} own
     */
    async function othersOf(id, building, houses, list, groundAt, own) {
      const mine = outlineOf(building); const out = /** @type {any[]} */ ([]); let more = 0; let models = 0; const gapTo = (/** @type {number[][]} */ ring) => Math.min(...houses.map((x) => planCheck.edgeDistance(outlineOf(x), ring) ?? Infinity));
      if (mine.length < 4 || !own.length) return { list: out, more };
      for (const d of list.filter((x) => x.kind === 'model' && !x.trashed && x.id !== id)) {
        if (models >= MOST_OTHERS) { more++; continue; }
        try {
          const parts = await planMeter.partsOf(d.id); if (!parts.place || !parts.parts.some((/** @type {any} */ p) => p.tris.length)) continue;
          const ground = planMeter.groundsOf(parts, null).groundAt || groundAt; const b = await planCheck.buildingOf(parts.parts, parts.place, { groundAt: ground, turn, levels: parts.levels }); const ring = outlineOf(b); if (ring.length < 4) continue;
          if (!(gapTo(ring) <= germany.REACH)) continue;
          const over = (/** @type {any} */ x) => { const r = outlineOf(x); return houses.some((y) => (x.samples || []).some((/** @type {number[]} */ p) => geo.inRing(p, outlineOf(y))) || (y.samples || []).some((/** @type {number[]} */ p) => geo.inRing(p, r))); };
          const theirs = await housesOf(parts, parts.place, ground, b); if (theirs.list.some(over)) continue;
          models++; if (theirs.left || theirs.may.length) more++;
          theirs.list.forEach((x, i) => { const gap = gapTo(outlineOf(x)); if (gap <= germany.REACH) out.push({ name: theirs.list.length > 1 ? `${d.name}, ${t('germany.house', { n: i + 1 })}` : d.name, building: x, gap: Math.round(gap * 100) / 100 }); });
        } catch (err) { D.log('germany-check', err); } // a model without a place or a shape is no house beside this one
      }
      return { list: out, more };
    }
    /**
     * The building of a model and its findings. @param {string} id
     * @param {{fetch?: boolean, list?: any[], near?: any, plot?: number|null, side?: number|null, zone?: string, law?: string, day?: string}} [o] `list` the workspace's datasets; `near` the parcels of an earlier press
     */
    async function run(id, o = {}) {
      // A model without a place on the map has its storeys and heights all the same; no plan, terrain or boundary is then at hand.
      const parts = await planMeter.partsOf(id, null, { unplaced: true }); const place = parts.place || { toTM: (/** @type {number} */ x, /** @type {number} */ y) => [x, y], z0: null };
      if (!parts.parts.some((/** @type {any} */ p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
      const own = parts.place ? planMeter.groundsOf(parts, null).groundAt : null;
      const measured = (/** @type {any} */ groundAt) => planCheck.buildingOf(parts.parts, place, { groundAt, turn, levels: parts.levels });
      let building = await measured(own);
      const plans = [];
      if (parts.place) for (const d of (o.list || []).filter((x) => x.kind === 'plan' && !x.trashed && x.plan && x.plan.land === 'DE' && x.plan.slag === 'detaljplan').slice(0, MOST_PLANS)) {
        const { rows } = await planMeter.planOf(d.id);
        if (germany.under(rows, building.samples || []).length) plans.push({ id: d.id, name: d.name, rows, bauNVO: d.plan.bauNVO || '' });
      }
      const terrain = parts.place ? await terrainAt(building, o.list || [], plans) : null;
      if (terrain) building = await measured(terrain.at);
      const apart = await housesOf(parts, place, terrain ? terrain.at : own, building);
      const state = country.state(); const code = state ? state.code : '';
      let near = o.near || null;
      if (o.fetch) {
        const outline = building.outline && building.outline.length >= 4 ? building.outline : building.ring;
        if (!parts.place || !outline.length || !outline.every((/** @type {number[]} */ p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new Error(t('germany.err.place'));
        const land = await parcels.fetchAround(code, outline, { buildings: o.law === '34' }); near = Object.assign(boundary.measure(building, land), { credit: land.credit, around: o.law === '34' && !land.landless ? boundary.around(building, land) : null, houses: apart.list.length > 1 ? apart.list.map((b) => boundary.measure(b, land)) : [] });
      }
      const others = parts.place ? await othersOf(id, building, apart.list, o.list || [], terrain ? terrain.at : null, parts.parts) : { list: [], more: 0 };
      const plot = o.plot || (near && !near.why ? near.area : null);
      const day = o.day || (await dates.dayOf(id)).day;
      const middle = parts.place && outlineOf(building).length ? outlineOf(building)[0] : null; const at = middle && Number.isFinite(middle[0]) && Number.isFinite(middle[1]) ? geo.swerefToWgs84(middle[0], middle[1]) : null;
      const got = germany.check(building, { state: code, at, day, groundAt: terrain ? terrain.at : own, ground: terrain ? 'terrain' : own ? 'model' : '', plans, others: others.list, houses: apart.list.length > 1 ? apart.list.map((b, i) => ({ name: t('germany.house', { n: i + 1 }), building: b, near: near && near.houses && near.houses.length === apart.list.length ? near.houses[i] : null })) : [], boundary: near, plot, side: o.side, zone: /** @type {any} */ (o.zone || ''), inner: o.law === '34' });
      // The parcels' source follows every answer that rests on them, with the year they were fetched in; an answer kept before the source was is of 2026.
      const credit = near ? near.credit ?? parcels.creditOf(code, 2026) : '';
      return Object.assign(got, { day, credit: credit ? t('germany.parcels.credit', { credit }) : '', houses: apart.list.length, housesMay: apart.may, housesApart: apart.apart, housesLeft: Number.isFinite(apart.left) ? apart.left : -1, othersLeft: others.more, near, terrain: terrain ? terrain.name : '', placed: !!parts.place, building, plans: plans.map((p) => ({ id: p.id, name: p.name, bauNVO: p.bauNVO })), stateName: state ? state.name : '' });
    }

    /** The sections of each act that the words point at. */
    const CITE = /** @type {Record<string, Record<string, string>>} */ ({
      NW: { act: 'BauO NRW', plan: '§ 6 Abs. 5', border: '§ 6 Abs. 1', open: '§ 6 Abs. 2', garage: '§ 6 Abs. 8', around: '§ 6 Abs. 12' },
      BY: { act: 'BayBO', plan: 'Art. 6 Abs. 5', border: 'Art. 6 Abs. 1', open: 'Art. 6 Abs. 2', garage: 'Art. 6 Abs. 7', around: 'Art. 6' },
      BW: { act: 'LBO BW', plan: '§ 74 Abs. 1 Nr. 7', border: '§ 5 Abs. 1', open: '§ 5 Abs. 2', garage: '§ 6 Abs. 1', around: '§ 6 Abs. 3' },
      NI: { act: 'NBauO', plan: '§ 9 Abs. 1 Nr. 2a', planAct: 'BauGB', border: '§ 5 Abs. 5', open: '§ 6 Abs. 1', garage: '§ 5 Abs. 8', around: '§ 5' },
      SN: { act: 'SächsBO', plan: '§ 6 Abs. 5', border: '§ 6 Abs. 1', open: '§ 6 Abs. 2', garage: '§ 6 Abs. 8', around: '§ 6' },
      BE: { act: 'BauO Bln', plan: '§ 6 Abs. 5', border: '§ 6 Abs. 1', open: '§ 6 Abs. 2', garage: '§ 6 Abs. 8', around: '§ 6' },
      HH: { act: 'HBauO', plan: '§ 6 Abs. 5', border: '§ 6 Abs. 1', open: '§ 6 Abs. 2', garage: '§ 6 Abs. 8', around: '§ 6' },
      BB: { act: 'BbgBO', plan: '§ 6 Abs. 5', border: '§ 6 Abs. 1', open: '§ 6 Abs. 2', garage: '§ 6 Abs. 8', around: '§ 6' },
      HB: { act: 'BremLBO', plan: '§ 6 Abs. 6', border: '§ 6 Abs. 2', open: '§ 6 Abs. 3', garage: '§ 6 Abs. 8', around: '§ 6 Abs. 2' },
      TH: { act: 'ThürBO', plan: '§ 6 Abs. 5', border: '§ 6 Abs. 1', open: '§ 6 Abs. 2', garage: '§ 6 Abs. 7', around: '§ 6 Abs. 1' },
      RP: { act: 'LBauO RP', plan: '§ 8 Abs. 11', border: '§ 8 Abs. 1', open: '§ 8 Abs. 2', garage: '§ 8 Abs. 9', around: '§ 8 Abs. 10' },
    });
    /** A text of Hesse's act, or the one for the other states with their act and section in it. @param {string} key @param {string} state @param {Record<string, any>} [p] @param {string} [cite] */
    const said = (key, state, p = {}, cite = '') => { const c = CITE[state]; const own = key + '.' + state; return c ? t(i18n.has(own) ? own : key + '.state', Object.assign({ act: c[cite + 'Act'] || c.act, section: c[cite] || '' }, p)) : t(key, p); };
    /** The texts whose words or section differ between the acts, with the section they point at. */
    const VARIES = { plan: 'plan', steep: '', 'state.day': '', 'boundary.fetched': '', 'edition.before': '' };
    const n = (/** @type {any} */ v, /** @type {number} */ most = 2, /** @type {number} */ least = 0) => i18n.formatNumber(v, { maximumFractionDigits: most, minimumFractionDigits: least });
    /** A span as text; an open one by what is certain. @param {{lo: number, hi: number}|null|undefined} v @param {string} unit @param {number} [most] @param {number} [least] */
    const span = (v, unit, most = 2, least = 0) => (!v ? t('germany.nothing') : !Number.isFinite(v.hi) ? t('germany.atleast', { value: n(v.lo, most, least) + unit }) : Math.abs(v.hi - v.lo) < 1e-9 ? n(v.lo, most, least) + unit : n(v.lo, most, least) + '–' + n(v.hi, most, least) + unit);
    const UNIT = { mass: '\u00a0m³', area: '\u00a0m²', floor: '\u00a0m²', eaves: '\u00a0m', top: '\u00a0m', length: '\u00a0m', inside: '\u00a0m', outside: '\u00a0m' };

    /** A finding's line in words, for the card and for run_check. @param {any} x @param {boolean} [bare] without the house, where a heading names it @returns {string} */
    function saidOf(x, bare = false) {
      const house = !bare && x.extra && x.extra.house ? x.extra.house + ': ' : '';
      if (x.what === 'facade') {
        const has = x.extra.distance === null ? '' : ' ' + t('germany.facade.has', { distance: n(x.extra.distance, 2, 2) + '\u00a0m' }) + (x.note ? ' ' + said('germany.facade.' + x.note, x.extra.state, { beside: x.extra.beside }, x.note) : '');
        const by = x.extra.by ? ' ' + (x.extra.by === 'plan' ? said('germany.facade.by.plan', x.extra.state, {}, 'plan') : t('germany.facade.by.' + x.extra.by)) : '';
        return house + t('germany.facade', { bearing: x.extra.bearing, height: span(x.value, '\u00a0m', 2, 2), needs: span(x.limit, '\u00a0m', 2, 2) }) + by + has;
      }
      if (x.what === 'apart') return t('germany.apart.' + x.status, { name: x.extra.name, other: x.extra.other, distance: n(x.extra.distance, 2, 2) + '\u00a0m' }) + (x.note ? ' ' + said('germany.beside.' + x.note, x.extra.state, {}, x.note) : '');
      if (x.what === 'beside') return t('germany.beside.' + x.status, { name: x.extra.name, distance: n(x.extra.distance, 2, 2) + '\u00a0m' }) + (x.note ? ' ' + said('germany.beside.' + x.note, x.extra.state, {}, x.note) : '');
      if (x.what.startsWith('around.')) { const u = x.what === 'around.area' ? '\u00a0m²' : x.what === 'around.share' ? '' : '\u00a0m'; return t('germany.line.' + x.what, { value: span(x.value, u, 2), range: span(x.limit, u, 2), n: x.extra.n }) + ' ' + t('germany.around.' + x.note); }
      const unit = /** @type {any} */ (UNIT)[x.what] || ''; const value = span(x.value, unit, x.what === 'storeys' ? 0 : x.what === 'area' || x.what === 'floor' || x.what === 'mass' ? 1 : unit ? 2 : 3);
      return house + t('germany.line.' + x.what, { value, limit: x.limit && x.limit.most !== null && x.limit.most !== undefined ? n(x.limit.most) + unit : '' });
    }
    /** @param {any} f */
    const titleOf = (f) => t('germany.check.' + f.check) + (f.rule ? ' (' + f.rule.replace(/(§§?) /g, '$1\u00a0') + ')' : '');
    /** What a finding rests on, in words. @param {any} f */
    const assumedOf = (f) => f.assume.map((/** @type {string} */ a) => { const p = { margin: n(germany.MARGIN) + '\u00a0m' }; return a === 'wording' ? t('rulesets.wording.' + f.state) : a === 'state' ? t('germany.assume.nostate', { states: acts() }) : Object.prototype.hasOwnProperty.call(VARIES, a) ? said('germany.assume.' + a, f.state, p, /** @type {any} */ (VARIES)[a]) : t(i18n.has(`germany.assume.${a}.${f.state}`) ? `germany.assume.${a}.${f.state}` : 'germany.assume.' + a, p); }).join(' ');
    /** What the person has said of the plot, kept for the model. @param {string} id @returns {Promise<{plot: number|null, side: number|null, zone: string, law?: string}|null>} */
    const factsOf = (id) => idb.getSetting(KEPT + id, null);

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx; const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'germany-check' });
      const st = { busy: false, error: '', result: /** @type {any} */ (null) }; const facts = /** @type {{plot: number|null, side: number|null, zone: string, law: string}} */ ({ plot: null, side: null, zone: '', law: '' });
      const input = (/** @type {string} */ name) => /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: 'any', label: t('germany.' + name), help: t('germany.' + name + '.hint'), 'data-germany-field': name }));
      const zone = /** @type {any} */ (h('dm-select', { label: t('germany.zone'), 'data-germany-field': 'zone' }));
      /** The share of H in a commercial area is the state's. */
      const zones = () => { const own = 'germany.zone.trade.' + ((country.state() || {}).code || ''); zone.options = ['', 'other', 'trade'].map((v) => ({ value: v, label: t(v === 'trade' && i18n.has(own) ? own : 'germany.zone.' + (v || 'none')) })); };
      zones(); let zoned = (country.state() || {}).code || '';
      const law = /** @type {any} */ (h('dm-select', { label: t('germany.law'), help: t('germany.law.hint'), 'data-germany-field': 'law' })); law.options = ['', '34'].map((v) => ({ value: v, label: t('germany.law.' + (v || 'none')) }));
      /** @type {Record<string, any>} */ const fields = { plot: input('plot'), side: input('side'), zone, law };
      const words = ['zone', 'law'];
      const dated = h('div', { 'data-germany-day': '' });
      const drawDay = () => (germany.mapped((country.state() || {}).code || '') ? ruleDate.abroad(ds, 'permit', () => { st.result = null; draw(); void drawDay(); }).then((/** @type {any} */ x) => replace(dated, x), (/** @type {any} */ err) => D.log('germany-check', err)) : Promise.resolve(replace(dated)));
      void drawDay(); let touched = false;
      for (const k of Object.keys(fields)) fields[k].addEventListener('change', () => { touched = true; const v = String(fields[k].value || '').trim(); /** @type {any} */ (facts)[k] = words.includes(k) ? v : v === '' || !(Number(v) >= 0) ? null : Number(v); idb.setSetting(KEPT + ds.id, facts).catch((/** @type {any} */ err) => D.log('germany-check', err)); });

      /** @param {boolean} [fetch] */
      async function press(fetch = false) {
        if (st.busy) return;
        const near = st.result && st.result.near && st.result.version === ds.updatedAt ? st.result.near : null; st.busy = true; st.error = ''; st.result = null; draw();
        try {
          st.result = Object.assign(await run(ds.id, Object.assign({ fetch, near, list: ctx.store.get().datasets || [] }, facts)), { version: ds.updatedAt });
          const fails = st.result.findings.filter((/** @type {any} */ f) => f.status === 'fail');
          for (const p of st.result.plans) checked.keep(ctx.store, st.result.building, { planId: p.id, modelId: ds.id, name: ds.name || '', failed: fails.length > 0, fails: fails.map((/** @type {any} */ f) => t('germany.check.' + f.check) + ' (' + f.rule + ')') });
          delete st.result.building; memo.keep();
        } catch (err) { st.error = String((err && /** @type {any} */ (err).message) || err); }
        st.busy = false; draw();
      }
      const badge = (/** @type {string} */ s) => h('dm-badge', { text: t('germany.status.' + s), kind: /** @type {any} */ (BADGE)[s] });
      /** @param {any} x */
      const lineOf = (x) => h('li', { class: 'dm-small', 'data-germany-facade': x.what === 'facade' ? String(x.extra.bearing) : null, 'data-germany-beside': x.what === 'beside' ? x.extra.name : null, 'data-germany-apart': x.what === 'apart' ? '' : null, 'data-germany-line': ['facade', 'beside', 'apart'].includes(x.what) ? null : x.what, 'data-status': x.status },
        badge(x.status), ' ', saidOf(x, true), x.text ? [' ', h('q', { lang: 'de', text: x.text })] : null);
      /** @param {any} f */
      const findingOf = (f) => h('div', { class: 'dm-stack-xs', 'data-germany-finding': f.check, 'data-status': f.status },
        h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: titleOf(f) }), badge(f.status)),
        f.parcels && f.parcels.length ? h('p', { class: 'dm-small', 'data-germany-parcels': '', text: t('germany.parcels', { names: f.parcels.join('; ') }) }) : null,
        f.lines.length ? h('ul', { class: 'dm-stack-xs' }, f.lines.flatMap((/** @type {any} */ x, /** @type {number} */ i) => { const house = x.extra && x.extra.house; const last = i && (f.lines[i - 1].extra || {}).house; return house && house !== last ? [h('li', { class: 'dm-small', 'data-germany-house': house }, h('strong', { text: house })), lineOf(x)] : [lineOf(x)]; })) : null,
        f.assume.length ? h('p', { class: 'dm-help dm-xs', text: assumedOf(f) }) : null);
      /** @param {any} r */
      function measuresOf(r) {
        const m = r.measures; const kv = /** @type {any} */ (h('dm-kv', { 'data-germany-measures': '' })); const metres = (/** @type {any} */ v) => (v === null ? t('germany.nothing') : n(v, 2, 2) + '\u00a0m');
        kv.items = [{ label: t('germany.m.area'), value: n(m.area, 1) + '\u00a0m²' }, m.storeys ? { label: t('germany.m.storeys'), value: span(m.storeys.count, '', 0) } : null, m.storeys ? { label: t('germany.m.floor'), value: span(m.storeys.area, '\u00a0m²', 1) } : null,
          { label: t('germany.m.eaves'), value: metres(m.eaves) }, { label: t('germany.m.ridge'), value: metres(m.ridge) }, m.plot ? { label: t('germany.m.plot'), value: n(m.plot, 1) + '\u00a0m²' } : null, r.terrain ? { label: t('germany.m.terrain'), value: r.terrain } : null].filter(Boolean);
        return kv;
      }
      /** The act's edition and the day it was read, or that the state's act is not at hand. @param {any} r */
      function basisOf(r) {
        const set = germany.setOf(r.measures.state, r.day);
        return h('p', { class: 'dm-help dm-xs', 'data-germany-basis': '', text: (set ? t('germany.basis', { name: set.name, read: set.read }) : germany.mapped(r.measures.state) ? said('germany.assume.state.day', r.measures.state) : t(r.stateName ? 'germany.basis.state' : 'germany.basis.none', { state: r.stateName })) + ' ' + t('germany.support') });
      }
      function draw() {
        const r = st.result; const code = (country.state() || {}).code || ''; if (code !== zoned) { zoned = code; zones(); }
        replace(el, h('h3', { text: t('germany.name') }), h('p', { class: 'dm-help', text: t('germany.about', { states: acts() }) }), dated, h('div', { class: 'dm-row-wrap' }, Object.values(fields)),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('germany.run'), icon: 'ruler', size: 'sm', loading: st.busy, title: t('germany.run.hint'), 'data-germany-run': '', onClick: () => press() }),
            parcels.has(code) ? ui.button({ label: t('germany.fetch'), icon: 'download', size: 'sm', variant: 'ghost', disabled: st.busy, title: t('germany.fetch.tip'), 'data-germany-fetch': '', onClick: () => press(true) }) : null),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-germany-error': '', text: st.error }) : null, consentWay.button(st.error, () => press(true)),
          r ? measuresOf(r) : null, r && r.credit ? h('p', { class: 'dm-help dm-xs', 'data-germany-credit': '', text: r.credit }) : null, r && (r.houses > 1 || r.housesLeft || (r.housesMay || []).length) ? h('p', { class: 'dm-small', 'data-germany-houses': String(r.houses), text: [r.houses > 1 ? t('germany.houses', { n: r.houses }) : '', r.housesLeft > 0 ? t('germany.houses.left', { n: r.housesLeft }) : r.housesLeft ? t('germany.houses.wide') : ''].concat((r.housesMay || []).map((/** @type {string} */ m) => t('germany.houses.may.' + m, { distance: n(r.housesApart, 1) + '\u00a0m' }))).filter(Boolean).join(' ') }) : null, r && r.measures.storeys && r.measures.storeys.list.length ? h('ul', { class: 'dm-stack-xs' }, r.measures.storeys.list.map((/** @type {any} */ s) => h('li', { class: 'dm-small', 'data-germany-storey': s.name, 'data-state': s.state }, t('germany.storey.' + s.state, { name: s.name, height: n(s.height, 2, 2) + '\u00a0m', area: n(s.gross, 1) + '\u00a0m²' }) + (s.why ? ' ' + t('germany.storey.why.' + s.why + (CITE[r.measures.state] ? '.' + r.measures.state : '')) : '')))) : null,
          r && !r.plans.length ? h('p', { class: 'dm-small', 'data-germany-noplan': '', text: t(r.placed ? 'germany.noplan' : 'germany.noplace') }) : null, r ? h('div', { class: 'dm-stack-sm' }, r.findings.map(findingOf)) : null, r && r.othersLeft ? h('p', { class: 'dm-small', 'data-germany-others-left': '', text: t('germany.others.left', { n: r.othersLeft }) }) : null, r ? basisOf(r) : null);
      }
      draw();
      // Without a plan the use of the plot, the heights and the building area are not tried: the list says so and gives no clean bill.
      const memo = memory.of(el, ds, 'germany-check', { run: () => press(), get: () => st.result, error: () => st.error, found: (/** @type {any} */ r) => memory.counted(r.findings.filter((/** @type {any} */ f) => f.status !== 'ok').length, { tried: r.findings.length, left: (r.plans.length ? 0 : 1) + (r.othersLeft ? 1 : 0) + (r.housesLeft || (r.housesMay || []).length ? 1 : 0) }), set: (/** @type {any} */ r) => { if (!st.busy) { st.result = r; draw(); } } });
      factsOf(ds.id).then((/** @type {any} */ kept) => { if (!kept || touched) return; for (const k of Object.keys(fields)) { /** @type {any} */ (facts)[k] = kept[k] ?? (words.includes(k) ? '' : null); fields[k].value = kept[k] === null || kept[k] === undefined ? '' : String(kept[k]); } }).catch((/** @type {any} */ err) => D.log('germany-check', err));
      return el;
    }
    return { card, run, saidOf, titleOf, assumedOf, factsOf };
  });
})();
