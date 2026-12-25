// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Norway's requirements on a building's supply of energy (TEK17 § 14-4, P-1689): no installation for heat from fossil fuel; over 1 000 m² of
 * heated BRA heat from sources that can be changed for at least 60 per cent of the need, heat of low temperature and a common plant; and
 * a chimney for a dwelling in a small house unless it has water-borne heat or a passive house's need of heat. § 14-5 says which
 * small buildings are held to less. The need of heat is counted by NS 3031 and NS 3700, licensed standards, and not by the app: the
 * person writes the answers. The model gives the chimneys (IfcChimney) and the installations whose EnergySource is a fossil one.
 * Pure but for `current` and `factsOf`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/energy-supply', ['data/datasets', 'data/ruleset-choice', 'analysis/energy-frame'], (datasets, choice, frames) => {
    const { num } = frames; const KINDS = ['small', 'cabin', 'other']; const HEATS = ['chimney', 'water', 'passive', 'none'];
    /** PEnum_EnergySource's fossil values; gas may be biogas, which the model does not say. */
    const FOSSIL = ['COAL', 'COAL_PULVERIZED', 'GAS', 'OIL', 'PROPANE'];
    /** The rules in effect, or null in a country without them. @returns {{set: any, rules: any}|null} */
    function current() { const { set } = choice.figures('energy'); return set && set.values && set.values.supply ? { set, rules: set.values.supply } : null; }

    /** What the model says. @param {string} id @returns {Promise<{chimneys: number, fossil: string[]}>} */
    async function factsOf(id) {
      const { engine } = await datasets.ensureOpen(id); const query = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const [[chimneys] = [0]] = await query("select count(*) from data where upper(typ) = 'IFCCHIMNEY'");
      const found = await query(`select distinct d.namn, d.typ from _properties p join data d on d.id = p.id where p.namn = 'EnergySource' and upper(p.varde) in (${FOSSIL.map((x) => `'${x}'`).join(',')}) order by d.namn`);
      return { chimneys: Number(chimneys) || 0, fossil: found.map(([name, cls]) => String(name || cls)) };
    }
    /** Which paragraphs hold for a building. @param {any} rules @param {any} input @returns {{mode: 'choose'|'area'|'exempt'|'first'|'all', large: boolean, fire: boolean, free: boolean}} `free`: whether it matters that it stands by itself */
    function scopeOf(rules, input) {
      const area = num(input.area) || null; const none = { large: false, fire: false, free: false }; if (!KINDS.includes(input.kind)) return Object.assign(none, { mode: /** @type {'choose'} */ ('choose') }); if (!area) return Object.assign(none, { mode: /** @type {'area'} */ ('area') });
      const cabin = input.kind === 'cabin'; const little = area <= rules.cabin.none;
      if (cabin && little) return Object.assign(none, { mode: /** @type {'exempt'} */ ('exempt') });
      if ((cabin && area <= rules.cabin.small) || (!cabin && little && input.free === 'yes')) return Object.assign(none, { mode: /** @type {'first'} */ ('first'), free: !cabin });
      return { mode: 'all', large: input.kind !== 'small' && area > rules.over, fire: input.kind !== 'other', free: !cabin && little };
    }
    /**
     * @param {any} rules a set's `supply` @param {any} input { kind, area, free, fossil, share, low, central, heat } @param {{chimneys: number, fossil: string[]}} facts factsOf's
     * @returns {{mode: string, rows: Array<{id: string, value: string|number|null, limit: number|null, section: string, state: 'ok'|'below'|'missing'|'judge'}>, state: 'choose'|'area'|'exempt'|'below'|'missing'|'judge'|'ok'}}
     */
    function evaluate(rules, input, facts) {
      const { mode, large, fire } = scopeOf(rules, input); if (mode === 'choose' || mode === 'area' || mode === 'exempt') return { mode, rows: [], state: mode };
      const yes = (v) => (v === 'yes' ? 'ok' : v === 'no' ? 'below' : 'missing'); const rows = /** @type {any[]} */ ([]); const add = (id, no, value, state, limit = null) => rows.push({ id, value, limit, section: `${rules.source} (${no})`, state });
      // An installation the model calls fossil goes against a no; what gas it burns is for the person.
      add('fossil', 1, input.fossil || null, input.fossil === 'yes' ? 'below' : facts.fossil.length ? 'judge' : input.fossil === 'no' ? 'ok' : 'missing');
      if (large) { const s = num(input.share); const share = s !== null && s <= 100 ? s : null; add('share', 2, share, share === null ? 'missing' : share < rules.share - 1e-9 ? 'below' : 'ok', rules.share); add('low', 2, input.low || null, yes(input.low)); add('central', 2, input.central || null, yes(input.central)); }
      // The paragraph speaks of a dwelling in a small house; whether a holiday home is one is for the person.
      if (fire) { const heat = HEATS.includes(input.heat) ? input.heat : null; add('heat', 4, heat, heat === null ? 'missing' : heat !== 'none' ? 'ok' : input.kind === 'small' ? 'below' : 'judge'); }
      const some = (s) => rows.some((x) => x.state === s);
      return { mode, rows, state: some('below') ? 'below' : some('missing') ? 'missing' : some('judge') ? 'judge' : 'ok' };
    }

    const said = (row, t) => (row.value === null ? '' : typeof row.value === 'number' ? String(row.value) + ' %' : row.id === 'heat' ? t('energy.s.heat.' + row.value) : t('common.' + row.value));
    /** @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t */
    const tableOf = (got, t) => ({ columns: ['krav', 'svar', 'klarar', 'kalla'].map((name) => ({ name, type: 'text', label: t('energy.s.col.' + name) })),
      rows: got.rows.map((x) => [t('energy.s.r.' + x.id, { limit: x.limit }), said(x, t), x.state === 'missing' ? '' : t('energy.s.is.' + x.state), x.section]) });
    /** The answer in words. @param {any} rules @param {ReturnType<typeof evaluate>} got @param {{chimneys: number, fossil: string[]}} facts @param {(key: string, p?: any) => string} t @param {(v: number) => string} n */
    function noteOf(rules, got, facts, t, n) {
      const names = (state) => got.rows.filter((x) => x.state === state).map((x) => t('energy.s.short.' + x.id)).join('; ');
      return [t('energy.s.state.' + got.state, { below: names('below'), missing: names('missing'), judge: names('judge') }), got.state === 'below' && names('missing') ? t('energy.m.also.missing', { missing: names('missing') }) : '', got.mode === 'first' ? t('energy.s.first') : '',
        facts.fossil.length && got.rows.length ? t('energy.s.found', { names: facts.fossil.slice(0, 5).join(', ') + (facts.fossil.length > 5 ? ' …' : '') }) : '', got.rows.some((x) => x.id === 'heat') ? t(facts.chimneys ? 'energy.s.chimneys' : 'energy.s.nochimney', { n: n(facts.chimneys) }) : '', got.rows.length ? t('energy.s.note', { over: n(rules.over) }) : ''].filter(Boolean).join(' ');
    }
    return { KINDS, HEATS, current, factsOf, scopeOf, evaluate, tableOf, noteOf };
  });
})();
