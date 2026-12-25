// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a country asks of the envelope beside each part's U-value (P-1778, P-1779). Iceland: the outer walls with their windows and doors
 * at most 0.85 on the average, and a roof light by itself (byggingarreglugerð 13.3.2, table 13.01). Greenland: the U-values of BR06 8.2 hold
 * where windows and doors are at most 22 per cent of the heated floor (8.2 stk. 5), which the person writes; so do Denmark's (BR18 §§ 271
 * and 284, 22 and 30 per cent) and the Faroes' (BK17 7.3.2 stk. 2). The whole envelope's loss is held to that with the act's own U-values in
 * Iceland (13.2.3), in Greenland's heat loss frame (8.3), in an extension's in Denmark (BR18 §§ 272, 273) and the Faroes (BK17 7.3.3) and in a Danish holiday home (§ 284 stk. 2), and Greenland's joints to their most (8.2 stk. 2-4, 8.5 stk. 2-3): the
 * person writes them, for a model has no property for them. The figures stand in data/part-cases. A window is a roof light by its PredefinedType, else by what its opening is cut in, else by its body's slope.
 * Germany (P-2732): premises are held to the mean U-value of each group of parts (GModG annex 3).
 * Pure but for `split`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/part-checks', ['data/datasets', 'analysis/schedule', 'analysis/energy', 'viz/model-draw', 'analysis/curtain-parts', 'data/part-cases'], (datasets, schedule, energy, draw, curtain, partCases) => {
    const WALLS = ['wall', 'curtainwall', 'window', 'door']; const OPENINGS = ['window', 'rooflight', 'curtainwall', 'door'];
    const sum = (list, f) => list.reduce((s, e) => s + f(e), 0); const sized = (e) => e.area !== null && e.area > 0;
    const JOINTS = ['foundation', 'window', 'roof'];
    /** A wall by its gross area beside its openings: the openings are counted twice. */
    const grossOf = (list) => list.some((e) => e.areaFrom === 'GrossSideArea' && e.part === 'wall') && list.some((e) => e.part === 'window' || e.part === 'door');

    /**
     * The envelope with the roof lights apart, where the case has a limit for them; else as it was.
     * @param {string} id the model dataset @param {any} env energy.envelopeOf's result @param {any} kase data/part-cases' pick @returns {Promise<any>} with `leaning`: how many whose slope does not say
     */
    async function split(id, env, kase) {
      if (!kase || (kase.alter.rooflight === undefined && !kase.means)) return env;
      const glass = env.elements.filter((e) => e.part === 'window' || e.part === 'curtainwall'); if (!glass.length) return env;
      const { engine } = await datasets.ensureOpen(id); const rows = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const ref = (x) => (x && x.r !== undefined ? Number(x.r) : 0); const windows = glass.filter((e) => e.part === 'window'); const typed = new Set(); const host = new Map();
      for (const [eid, text] of await rows(`select id, attribut from _entities where id in (${windows.map((e) => e.id).join(',') || '-1'})`)) { const x = schedule.argsOf(String(text || ''))[10]; if (x && ['SKYLIGHT', 'LIGHTDOME'].includes(String(x.e || '').toUpperCase())) typed.add(Number(eid)); }
      const cut = new Map(); const pairs = async (cls) => (await rows(`select attribut from _entities where upper(typ) = '${cls}'`)).map(([text]) => schedule.argsOf(String(text || ''))).map((a) => [ref(a[4]), ref(a[5])]);
      for (const [element, opening] of await pairs('IFCRELVOIDSELEMENT')) cut.set(opening, element);
      for (const [opening, element] of await pairs('IFCRELFILLSELEMENT')) if (cut.has(opening)) host.set(element, cut.get(opening));
      const kinds = new Map((await rows(`select id, typ from data where id in (${[...new Set(host.values())].join(',') || '-1'})`)).map(([eid, cls]) => [Number(eid), energy.partOf(cls, '')]));
      let stats = new Map(); const alone = windows.filter((e) => !typed.has(e.id) && !kinds.get(host.get(e.id))); if (alone.length) try { stats = (await draw.meshesOf(id)).stats; } catch (err) { D.log('energy', err); }
      const { tilt } = await curtain.partsOf(id, glass.filter((e) => e.part === 'curtainwall').map((e) => e.id));
      const top = (e) => {
        if (e.part === 'curtainwall') { const x = tilt.get(e.id); return curtain.isRoof(x === undefined ? null : x); }
        if (typed.has(e.id)) return true; const at = kinds.get(host.get(e.id)); if (at) return at === 'roof' || at === 'floor';
        const s = stats.get(e.id); return curtain.isRoof(s ? curtain.slope(s.side || 0, s.plan || 0) : null);
      };
      const stands = new Map(glass.map((e) => [e.id, top(e)]));
      return Object.assign({}, env, { elements: env.elements.map((e) => (stands.get(e.id) ? Object.assign({}, e, { part: 'rooflight' }) : e)), leaning: [...stands.values()].filter((x) => x === null).length });
    }

    /**
     * The outer walls with their windows and doors, on the average. A wall whose area is the gross one holds its openings twice, which lowers the average: then it is never said to be within.
     * @param {any} env @param {number} limit W/m²K @returns {{count: number, area: number, ua: number, value: number|null, limit: number, missing: number, state: 'none'|'missing'|'over'|'judge'|'within'}}
     */
    function meanOf(env, limit) {
      const here = env.elements.filter((e) => WALLS.includes(e.part)); const known = here.filter((e) => sized(e) && e.u !== null); const area = sum(known, (e) => e.area); const ua = sum(known, (e) => e.area * e.u);
      const value = area > 0 ? ua / area : null; const missing = here.length - known.length; const gross = grossOf(here);
      return { count: here.length, area: sum(here.filter(sized), (e) => e.area), ua, value, limit, missing, state: !here.length ? 'none' : value === null || missing ? 'missing' : value > limit + 1e-9 ? 'over' : gross || env.unknown || env.leaning ? 'judge' : 'within' };
    }
    /**
     * Each group of parts on the average (GModG annex 3). Floors against the ground or an unheated room count half, and a slab on the ground only within 5 m of the edge; a door may be of glass, and then belongs
     * with the windows. The model says neither, so those parts are taken in or left out as they lower and as they raise the mean the most: over or within only where both agree.
     * @param {any} env split's @param {Record<string, number>} limits W/m²K by group @returns {Array<{id: string, count: number, area: number, low: number|null, value: number|null, limit: number, missing: number, state: 'missing'|'over'|'judge'|'within'}>}
     */
    function meansOf(env, limits) {
      const of = (...parts) => env.elements.filter((e) => parts.includes(e.part)); const known = (e) => sized(e) && e.u !== null;
      return Object.entries(limits).map(([id, limit]) => {
        const sure = id === 'opaque' ? of('wall', 'roof') : of(id); const some = id === 'opaque' ? of('floor', 'door') : id === 'window' && sure.length ? of('door') : [];
        const here = sure.concat(some); const missing = here.filter((e) => !known(e)).length;
        const mean = (up) => {
          let area = sum(sure.filter(known), (e) => e.area); let ua = sum(sure.filter(known), (e) => e.area * e.u);
          const rest = some.filter(known).map((e) => ({ area: e.area, u: !up && e.part === 'floor' ? e.u / 2 : e.u })).sort((a, b) => (up ? b.u - a.u : a.u - b.u));
          for (const e of rest) if (!area || (up ? e.u > ua / area : e.u < ua / area)) { area += e.area; ua += e.area * e.u; }
          return area > 0 ? ua / area : null;
        };
        const low = mean(false); const value = mean(true); const gross = id === 'opaque' && grossOf(env.elements);
        return { id, count: here.length, area: sum(here.filter(sized), (e) => e.area), low, value, limit, missing,
          state: /** @type {'missing'|'over'|'judge'|'within'} */ (low === null || value === null || missing ? 'missing' : low > limit + 1e-9 && !gross ? 'over' : value > limit + 1e-9 || gross || env.unknown || env.leaning ? 'judge' : 'within') };
      }).filter((g) => g.count);
    }
    /**
     * The windows and doors as a share of the heated floor. @param {any} env @param {number|null} heated m² @param {number} limit per cent
     * @returns {{area: number, value: number|null, limit: number, missing: number, state: 'heated'|'over'|'judge'|'within'}}
     */
    function shareOf(env, heated, limit) {
      const here = env.elements.filter((e) => OPENINGS.includes(e.part)); const area = sum(here.filter(sized), (e) => e.area); const missing = here.filter((e) => !sized(e)).length; const value = heated !== null && heated > 0 ? area / heated * 100 : null;
      return { area, value, limit, missing, state: value === null ? 'heated' : value > limit + 1e-9 ? 'over' : missing || env.unknown ? 'judge' : 'within' };
    }

    /** What the joints written lose together, W/K; null when none is written, or one lacks its loss or its length. @param {Record<string, {psi: number|null, length: number|null}>} joints */
    function jointsLoss(joints) {
      const here = Object.values(joints).filter((j) => j.psi !== null || j.length !== null);
      return here.length && here.every((j) => j.psi !== null && j.length !== null) ? sum(here, (j) => j.psi * j.length) : null;
    }
    /** Each joint written against the most the case lets it lose. @param {any} kase @param {Record<string, {psi: number|null, length: number|null}>} joints @returns {Array<{id: string, value: number, low: number, limit: number, state: 'over'|'judge'|'within'}>} */
    const linearOf = (kase, joints) => JOINTS.filter((id) => kase.linear && kase.linear[id] && joints[id] && joints[id].psi !== null).map((id) => {
      const list = kase.linear[id]; const low = Math.min(...list); const limit = Math.max(...list); const value = Number(joints[id].psi);
      return { id, value, low, limit, state: value > limit + 1e-9 ? 'over' : value > low + 1e-9 ? 'judge' : 'within' };
    });
    /**
     * The whole envelope's loss against the same areas with the act's own U-values. Where the case takes another case's limits, windows and doors over their
     * share of the heated floor count as wall there, and the joints written have that case's losses. Between `low` and `limit` the model does not say which figure holds.
     * @param {any} env split's @param {any} summary energy.summary's, with the thermal bridges @param {any} kase @param {number|null} heated m² @param {Record<string, {psi: number|null, length: number|null}>} joints @param {number|null} [old] the loss of the old facade that an extension covers, W/K
     * @returns {{own: number|null, low: number|null, limit: number|null, missing: string[], bare: string[], excess: number, state: 'missing'|'over'|'between'|'judge'|'within'}}
     */
    function wholeOf(env, summary, kase, heated, joints, old = null) {
      const other = kase.whole.of ? partCases.current().cases[kase.whole.of] : null; const from = other || kase;
      // Windows the act gives no figure for: their own U-value on the average, or the act's if that is greater.
      const panes = env.elements.filter((e) => (e.part === 'window' || e.part === 'curtainwall') && sized(e) && e.u !== null); const glass = kase.whole.glass === undefined || !panes.length ? undefined : Math.max(kase.whole.glass, sum(panes, (e) => e.u * e.area) / sum(panes, (e) => e.area));
      const of = (part) => { if (glass !== undefined && from.alter[part] === undefined && (part === 'window' || part === 'curtainwall')) return [glass, glass]; const p = summary.parts.find((x) => x.part === part); const most = other || !p || p.alter === null ? from.alter[part] : p.alter; const own = most !== from.alter[part]; return [own || (from.strict || {})[part] === undefined ? most : from.strict[part], most]; };
      const bare = summary.parts.filter((p) => of(p.part)[1] === undefined).map((p) => p.part); const openings = sum(env.elements.filter((e) => OPENINGS.includes(e.part) && sized(e)), (e) => e.area);
      const lengths = JOINTS.filter((id) => joints[id] && joints[id].length !== null);
      const missing = [].concat(/** @type {any} */ (summary.withoutU + summary.withoutArea ? ['parts'] : []), /** @type {any} */ (bare.length ? ['limit'] : []), /** @type {any} */ (summary.bridges === null ? ['bridges'] : []), /** @type {any} */ (other && openings && !(heated !== null && heated > 0) ? ['heated'] : []), /** @type {any} */ (other && summary.bridges && !lengths.length ? ['lengths'] : []));
      if (missing.length) return { own: null, low: null, limit: null, missing, bare, excess: 0, state: 'missing' };
      const excess = other && openings ? Math.max(0, openings - from.openings / 100 * Number(heated)) : 0;
      const at = (i) => sum(env.elements, (e) => of(e.part)[i] * e.area * (excess && OPENINGS.includes(e.part) ? 1 - excess / openings : 1)) + (excess ? excess * of('wall')[i] : 0)
        + (other ? sum(lengths, (id) => from.linear[id][i ? from.linear[id].length - 1 : 0] * Number(joints[id].length)) : 0) + (kase.whole.old || 0) * (old || 0);
      const own = summary.ua + summary.bridges; const low = at(0); const limit = at(1);
      return { own, low, limit, missing, bare, excess, state: own > limit + 1e-9 ? 'over' : own > low + 1e-9 ? 'between' : grossOf(env.elements) || env.unknown || env.leaning ? 'judge' : 'within' };
    }

    /**
     * The row and the words these give the table of the parts. @param {any} env split's @param {any} summary energy.summary's @param {any} kase data/part-cases' pick, empty in a country with one table for all, null in Sweden @param {string} code the country @param {number|null} heated @param {Record<string, {psi: number|null, length: number|null}>} [joints] what is written for each joint @param {number|null} [old] the covered old facade's loss, W/K
     * @param {(key: string, p?: any) => string} t @param {(v: number, d?: number) => string} n @returns {{rows: any[][], note: string}}
     */
    function extra(env, summary, kase, code, heated, t, n, joints = {}, old = null) {
      const rows = /** @type {any[][]} */ ([]); const said = /** @type {string[]} */ ([]); if (!env.elements.length) return { rows, note: '' }; const lacks = energy.lacking(summary, t, n);
      // Which elements lack what is said in every country; the parts' own words where the country has them.
      if (!kase) return { rows, note: lacks }; const r = (x, d) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
      // The table's last columns may be out of sight: which parts pass stands in words as well.
      const names = (f) => summary.parts.filter(f).map((p) => t('energy.part.' + p.part)).join(', '); const low = names((p) => p.alterOk === false); const ask = names((p) => p.judge); const fine = names((p) => p.alterOk === true); const open = names((p) => !p.judge && p.alterOk === null && p.alter !== null);
      said.push(low ? t('energy.x.below', { what: low }) : '', ask ? t('energy.x.ask', { what: ask }) : '', fine ? t('energy.x.fine', { what: fine }) : '', open ? t('energy.x.open', { what: open }) : '', lacks);
      if (kase.mean) {
        const m = meanOf(env, kase.mean);
        if (m.count) { rows.push([t('energy.x.mean'), m.count, r(m.area, 2), r(m.value, 3), r(m.ua, 2), m.missing, m.limit, m.state === 'over' ? t('energy.notok') : m.state === 'within' ? t('energy.ok') : m.state === 'judge' ? t('energy.judge') : '']); said.push(t('energy.x.mean.' + m.state, { value: m.value === null ? '' : n(m.value, 2), limit: n(m.limit, 2), n: n(m.missing) })); }
        if (env.leaning) said.push(t('energy.x.leaning', { n: n(env.leaning) }));
      }
      if (kase.means) {
        for (const m of meansOf(env, kase.means)) {
          const what = t('energy.x.means.' + m.id); rows.push([t('energy.x.means.row', { what }), m.count, r(m.area, 2), r(m.value, 3), null, m.missing, m.limit, t({ missing: 'energy.open', over: 'energy.notok', within: 'energy.ok', judge: 'energy.judge' }[m.state])]);
          const span = m.value === null || m.low === null ? '' : n(m.low, 2) === n(m.value, 2) ? n(m.value, 2) : `${n(m.low, 2)}–${n(m.value, 2)}`;
          said.push(t('energy.x.means.' + m.state, { what, value: span, limit: n(m.limit, 2), n: n(m.missing) }));
        }
        if (env.leaning) said.push(t('energy.x.leaning', { n: n(env.leaning) }));
      }
      if (kase.openings) { const s = shareOf(env, heated, kase.openings); said.push(t('energy.x.share.' + s.state, { else: s.state === 'over' ? t(`energy.x.share.else.${code}.${kase.id}`, { limit: n(s.limit) }) : '', area: n(s.area, 1), value: s.value === null ? '' : n(s.value, 1), limit: n(s.limit) }), s.missing ? t('energy.x.share.missing', { n: n(s.missing) }) : ''); }
      for (const x of linearOf(kase, joints)) {
        const what = t('energy.x.joint.' + x.id); rows.push([t('energy.x.linear', { what }), null, null, r(x.value, 3), null, null, x.limit, t({ over: 'energy.notok', judge: 'energy.judge', within: 'energy.ok' }[x.state])]);
        said.push(t('energy.x.linear.' + x.state, { what, value: n(x.value, 2), low: n(x.low, 2), limit: n(x.limit, 2) }));
      }
      if (kase.whole) {
        const key = kase.whole.key || code; const w = wholeOf(env, summary, kase, heated, joints, old); const name = t('energy.x.whole.' + key);
        if (w.own !== null) rows.push([name, null, null, null, r(w.own, 1), null, null, t(w.state === 'over' ? 'energy.notok' : w.state === 'within' ? 'energy.ok' : 'energy.judge')], [t('energy.x.whole.limit'), null, null, null, r(w.state === 'within' ? w.low : w.limit, 1), null, null, '']);
        const lacks = w.missing.map((m) => t('energy.x.whole.lacks.' + m, { n: n(summary.withoutU + summary.withoutArea), what: w.bare.map((p) => t('energy.part.' + p)).join(', ') })).join(', ');
        said.push(`${name}: ` + t('energy.x.whole.' + w.state, { value: n(w.own || 0, 1), low: n(w.low || 0, 1), limit: n((w.state === 'within' ? w.low : w.limit) || 0, 1), missing: lacks }), w.state === 'over' ? t('energy.x.whole.over.' + key) : '', kase.whole.old && w.own !== null ? old === null ? t('energy.x.whole.old.none') : t('energy.x.whole.old.' + key, { value: n(old * kase.whole.old, 1) }) : '', w.excess ? t('energy.x.whole.excess', { area: n(w.excess, 1), limit: n(partCases.current().cases[kase.whole.of].openings) }) : '');
      }
      for (const p of summary.parts) if (p.slack) said.push(t('energy.x.slack.' + code, { what: t('energy.part.' + p.part), limit: n(p.alter, 2) })); else if (p.judge) said.push(t('energy.x.strict', { what: t('energy.part.' + p.part), strict: n(p.strict, 2), alter: n(p.alter, 2), why: t(`energy.x.why.${code}.${p.part}`) }));
      return { rows, note: said.filter(Boolean).join(' ') };
    }
    return { JOINTS, split, meanOf, meansOf, shareOf, jointsLoss, linearOf, wholeOf, extra };
  });
})();
