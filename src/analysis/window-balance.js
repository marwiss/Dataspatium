// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's windows by their energy balance over the heating season, as Denmark judges them (BR18 § 258, P-1641, P-1690): Eref = a · gw − b · Uw
 * for the reference window of 1.23 × 1.48 m, with other figures for a window in the roof. Uw is Pset_WindowCommon.ThermalTransmittance;
 * gw, the solar gain of the whole window, is no property of IFC: it is the glass's SolarHeatGainTransmittance
 * (Pset_DoorWindowGlazingType) times Pset_WindowCommon.GlazingAreaFraction, else what the person writes. The model's window has its own
 * size and not the reference's, so the tool's answer is a preview of the supplier's figure, and says so. A curtain wall is held to the
 * same balance with its own Pset_CurtainWallCommon.ThermalTransmittance; its gw is always the person's. One that lies like a roof is a glazed roof, and its insulated panels
 * have a limit of their own (analysis/curtain-parts).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/window-balance', ['data/datasets', 'analysis/schedule', 'analysis/energy', 'data/ruleset-choice', 'analysis/curtain-parts'], (datasets, schedule, energy, choice, curtain) => {
    /** The rules' figures, or null in a country that judges a window by its U-value alone. @returns {{facade: any, roof: any, panel?: number}|null} */
    const current = () => { const f = choice.figures('energy'); return (f.set && f.set.values && f.set.values.windows) || null; };
    /** @param {{g: number, u: number}} rule @param {number} g @param {number} u kWh/m² a year */
    const balance = (rule, g, u) => rule.g * g - rule.u * u;
    const number = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
    const enumOf = (v) => (v && typeof v === 'object' && v.e !== undefined ? String(v.e).toUpperCase() : '');

    /** The outer windows with what the balance needs. @param {string} id the model dataset
     * @returns {Promise<{windows: Array<{id: number, name: string, u: number|null, g: number|null, roof: boolean|null, wall: boolean}>, walls: number, facades: number, roofs: number, leaning: number, closed: any[], plain: number, unknown: number}>} `walls`: how many are curtain walls; `leaning`: those whose slope does not say which they are (`roof` null) */
    async function windowsOf(id) {
      const env = await energy.envelopeOf(id); const { engine } = await datasets.ensureOpen(id);
      const walls = env.elements.filter((e) => e.part === 'curtainwall'); const list = env.elements.filter((e) => e.part === 'window'); const ids = list.map((e) => e.id).join(',') || '-1'; const parts = await curtain.partsOf(id, walls.map((e) => e.id)); const stands = walls.map((e) => { const tilt = parts.tilt.get(e.id); return curtain.isRoof(tilt === undefined ? null : tilt); });
      const query = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const kinds = new Map((await query(`select id, attribut from _entities where id in (${ids})`)).map((r) => [Number(r[0]), enumOf(schedule.argsOf(String(r[1]))[10])]));
      const props = new Map();
      for (const [eid, name, value, tal, source] of await query(`select id, namn, varde, tal, kalla from _properties where namn in ('SolarHeatGainTransmittance', 'GlazingAreaFraction') and id in (${ids})`)) {
        const p = props.get(Number(eid)) || {}; const v = number(tal) === null ? number(value) : number(tal);
        if (v !== null && v > 0 && v <= 1 && (p[name] === undefined || source === 'objekt')) p[name] = v;
        props.set(Number(eid), p);
      }
      return { windows: list.map((e) => { const p = props.get(e.id) || {}; return { id: e.id, name: e.name, u: e.u, g: p.SolarHeatGainTransmittance && p.GlazingAreaFraction ? p.SolarHeatGainTransmittance * p.GlazingAreaFraction : null, roof: ['SKYLIGHT', 'LIGHTDOME'].includes(kinds.get(e.id) || ''), wall: false }; }).concat(walls.map((e, i) => ({ id: e.id, name: e.name, u: e.u, g: null, roof: stands[i], wall: true }))),
        walls: walls.length, facades: stands.filter((x) => x === false).length, roofs: stands.filter(Boolean).length, leaning: stands.filter((x) => x === null).length, closed: parts.closed, plain: parts.plain, unknown: env.unknown };
    }
    /**
     * The windows alike together, against the rules.
     * @param {Array<{id: number, name: string, u: number|null, g: number|null, roof: boolean|null, wall?: boolean}>} windows @param {{facade: any, roof: any}} rules @param {number|null} typed gw where the model has none @param {number|null} [wall] gw of the glazed facades
     * @param {{g?: number|null, as?: string}} [top] gw of the glazed roofs, and what the person says that a leaning one is: 'roof' or 'facade'
     * @returns {{groups: Array<{names: string[], count: number, roof: boolean|null, wall: boolean, u: number|null, g: number|null, typed: boolean, value: number|null, least: number|null, ok: boolean|null}>, state: 'empty'|'over'|'open'|'within', open: number, low: number}}
     */
    function judge(windows, rules, typed, wall = null, top = {}) {
      const by = new Map();
      for (const w of windows) {
        const roof = w.roof === null && top.as ? top.as === 'roof' : w.roof; const g = w.g !== null ? w.g : !w.wall ? typed : roof === null ? null : roof ? top.g === undefined ? null : top.g : wall; const key = [roof, !!w.wall, w.u, g, w.g === null].join('|');
        const x = by.get(key) || { names: [], count: 0, roof, wall: !!w.wall, u: w.u, g, typed: w.g === null && g !== null, value: null, least: 0, ok: null };
        x.count++; if (w.name && !x.names.includes(w.name)) x.names.push(w.name); by.set(key, x);
      }
      const groups = Array.from(by.values());
      for (const x of groups) { if (x.roof === null) { x.least = null; continue; } const rule = x.roof ? rules.roof : rules.facade; x.least = rule.least; if (x.u !== null && x.g !== null) { x.value = balance(rule, x.g, x.u); x.ok = x.value >= rule.least - 1e-9; } }
      const sum = (ok) => groups.filter((x) => x.ok === ok).reduce((s, x) => s + x.count, 0);
      return { groups, open: sum(null), low: sum(false), state: !groups.length ? 'empty' : sum(false) ? 'over' : sum(null) ? 'open' : 'within' };
    }
    /** @param {ReturnType<typeof judge>} got @param {(key: string, p?: any) => string} t @param {any[]} [closed] the insulated panels, with a line for each U @param {number} [limit] theirs */
    function tableOf(got, t, closed = [], limit = 0) {
      const r = (v, d) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
      return { columns: [['fonster', 'text'], ['antal', 'number'], ['lage', 'text'], ['u', 'number'], ['g', 'number'], ['g_ur', 'text'], ['eref', 'number'], ['krav', 'number'], ['klarar', 'text']].map(([name, type]) => ({ name, type, label: t('energy.w.col.' + name) })),
        rows: got.groups.map((x) => [x.names.slice(0, 3).join(', ') + (x.names.length > 3 ? ' …' : ''), x.count, t(x.roof === null ? 'energy.w.leaning' : x.roof ? (x.wall ? 'energy.w.glassroof' : 'energy.w.roof') : x.wall ? 'energy.w.wall' : 'energy.w.facade'), r(x.u, 3), r(x.g, 3), x.g === null ? '' : t(x.typed ? 'energy.n.from.typed' : 'energy.w.from.model'), r(x.value, 1), x.least, x.ok === null ? '' : t(x.ok ? 'energy.ok' : 'energy.notok')])
          .concat([...new Set(closed.map((x) => x.u))].map((u) => { const same = closed.filter((x) => x.u === u); const names = [...new Set(same.map((x) => x.name).filter(Boolean))]; return [names.slice(0, 3).join(', ') + (names.length > 3 ? ' …' : ''), same.length, t('energy.w.panel'), r(u, 3), null, '', null, null, u === null ? '' : t(u <= limit + 1e-9 ? 'energy.ok' : 'energy.notok')]; })) };
    }
    return { current, balance, windowsOf, judge, tableOf };
  });
})();
