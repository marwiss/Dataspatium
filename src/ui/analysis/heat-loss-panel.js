// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two views of Energi that rest on Finland's rules (P-1688): the building's heat loss against the reference and the structural energy
 * efficiency, and an altered building's parts and E-value. The model gives the areas and the U-values; what it lacks is written here and
 * kept for the model and by country, beside ui/analysis/energy-panel's. The arithmetic lives in analysis/heat-loss.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/heat-loss-panel', ['ui/base', 'ui/basic', 'analysis/heat-loss', 'analysis/energy', 'analysis/energy-frame', 'analysis/energy-number', 'analysis/typed-limits'], (base, basic, loss, energy, frames, number, limits) => {
    const { h, t, i18n } = base;
    /** The views the country in effect has. @returns {string[]} */
    const views = () => { const c = loss.current(); return c ? ['loss', 'change'].filter((k) => c[/** @type {'loss'|'change'} */ (k)]) : []; };

    /** @param {{values: (ds: any) => Promise<any>, refresh: () => void, redraw: () => void}} options */
    function create(options) {
      /** What is written for a view in the country. @param {any} v @param {string} view @param {any} held */
      const inputOf = (v, view, held) => ((v[view] || {})[held.set.country]) || {};
      /** The makers of a view's fields. @param {any} ds @param {any} v @param {string} view @param {any} held */
      function makers(ds, v, view, held) {
        const put = (patch, redraw = false) => { v[view] = Object.assign({}, v[view], { [held.set.country]: Object.assign({}, inputOf(v, view, held), patch) }); number.keep(ds.id, v).catch((err) => D.log('energy', err)); if (redraw) options.redraw(); options.refresh(); };
        const now = inputOf(v, view, held);
        const field = (key, label, tip, read = () => now[key], write = (x) => ({ [key]: x }), parse = number.num) => {
          const el = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', label, title: tip, [`data-energy-${view}-${key}`]: '' })); el.value = read() || '';
          el.addEventListener('change', () => { const ok = el.value.trim() === '' || parse(el.value) !== null; el.error = ok ? '' : t('energy.n.err.number'); if (ok) put(write(el.value)); }); return el;
        };
        const pick = (key, label, tip, list, first, redraw = false, read = () => now[key], write = (x) => ({ [key]: x })) => basic.select(label, (first ? [{ value: '', label: first }] : []).concat(list), read() || '', (x) => put(write(x), redraw), { [`data-energy-${view}-${key}`]: '', title: tip });
        const toggle = (key, redraw = false, name = key) => { const word = `energy.${{ loss: 'l', change: 'a', measures: 'm' }[view]}.${name}`; const el = /** @type {any} */ (h('dm-switch', { label: t(word), title: t(word + '.tip'), [`data-energy-${view}-${key}`]: '' })); el.checked = !!now[key]; el.addEventListener('change', () => put({ [key]: el.checked }, redraw)); return el; };
        return { now, put, field, pick, toggle };
      }
      const row = (...els) => h('div', { class: 'dm-row-wrap' }, ...els);
      /** Fields that few need, folded until something is written in them. @param {string} name @param {boolean} open @param {any[]} els */
      const folded = (name, open, ...els) => h('details', { class: 'dm-more', open, [`data-energy-${name}`]: '' }, h('summary', { text: t('energy.s.group.' + name) }), row(...els));
      const typed = (now, ids) => ids.some((k) => now[k]); const shown = (v) => (v === null ? '–' : i18n.formatNumber(v, { maximumFractionDigits: 3 }));
      /** The typed limits of a view after its own answer. @param {any} out @param {any[]} lines @param {string} source */
      const withLines = (out, lines, source) => { if (lines.length) { out.rows.push(...limits.rowsOf(lines, source, t)); out.note = limits.noteOf(lines, t, shown) + ' ' + out.note; } return out; };
      const opt = (prefix, list) => list.map((k) => ({ value: k, label: t(prefix + k) }));

      /** @param {any} ds @returns {Promise<any[]>} */
      async function lossFields(ds) {
        const v = await options.values(ds); const held = loss.current(); if (!held || !held.loss) return [];
        const { now, field, pick, toggle } = makers(ds, v, 'loss', held); const space = now.space || 'warm'; const only = space === 'cabin' || now.extension; const dwelling = space === 'warm' && !now.extension;
        const say = (key, unit) => `${t('energy.l.f.' + key)}${unit ? ` (${unit})` : ''}`;
        return [row(pick('space', say('space'), t('energy.l.f.space.tip'), opt('energy.l.space.', loss.SPACES), '', true, () => space), pick('on', say('on'), t('energy.l.f.on.tip'), opt('energy.l.on.', loss.FLOORS), t('energy.choose')), field('floors', say('floors', 'm²'), t('energy.l.f.floors.tip'))),
          only ? null : row(pick('storeys', say('storeys'), t('energy.l.f.storeys.tip'), opt('energy.l.storeys.', loss.STOREYS), t('energy.choose')), field('q50', say('q50', 'm³/(h m²)'), t('energy.l.f.q50.tip.' + held.set.key)), field('flow', say('flow', 'l/s'), t('energy.l.f.flow.tip')), field('back', say('back', '%'), t('energy.l.f.back.tip'))),
          row(toggle('timber'), toggle('extension', true), only ? null : toggle('natural')),
          dwelling ? row(pick('structural', say('structural'), t('energy.l.f.structural.tip'), opt('energy.l.structural.', ['house', 'flats']), t('energy.l.structural.no'), true), now.structural ? field('sfp', say('sfp', 'kW/(m³/s)'), t('energy.l.f.sfp.tip')) : null) : null,
          dwelling && now.structural ? row(toggle('heating', false, 'heating.' + held.set.key)) : null,
          held.set.values.between ? folded('between', typed(now, limits.BETWEEN.map((x) => x[0]).concat('heated')), ...limits.BETWEEN.filter(([id]) => space !== 'cabin' || !id.startsWith('half')).map(([id, unit]) => field(id, `${t('energy.s.' + id)} (${unit})`, t('energy.s.between.tip'))),
            held.set.values.between.heated && dwelling ? toggle('heated') : null) : null].filter(Boolean);
      }
      /** @param {any} ds @returns {Promise<any>} the heat loss as the model panel's `out` */
      async function lossOut(ds) {
        const held = loss.current(); if (!held || !held.loss) return null;
        const env = await energy.envelopeOf(ds.id); const input = inputOf(await options.values(ds), 'loss', held); const got = loss.evaluate(held.loss, env, input); const { between } = held.set.values; const space = input.space || 'warm';
        const lines = between ? limits.betweenOf(between, input, env, { cabin: space === 'cabin', ground: input.on !== 'crawl' && input.on !== 'air' && space === 'warm' && !input.extension }) : [];
        return withLines(Object.assign(loss.tableOf(held.loss, got, t), { note: D.require('data/element-standing').withGone(env.gone, loss.noteOf(held.set, got, env.unknown, t, (x) => (x === null ? '–' : i18n.formatNumber(x, { maximumFractionDigits: 1 })))) }), lines, between ? between.source : '');
      }

      /** @param {any} ds @returns {Promise<any[]>} */
      async function changeFields(ds) {
        const v = await options.values(ds); const held = loss.current(); if (!held || !held.change) return [];
        const { now, field, pick, toggle } = makers(ds, v, 'change', held); const part = (group, key) => [() => (now[group] || {})[key], (x) => ({ [group]: Object.assign({}, inputOf(v, 'change', held)[group], { [key]: x }) })]; const { set } = held;
        return [row(...['wall', 'roof', 'floor'].map((k) => field(k, `${t('energy.a.before', { what: t('energy.part.' + k) })} (W/(m²K))`, t('energy.a.before.tip'), .../** @type {[any, any]} */ (part('before', k))))), row(toggle('use'), toggle('openings', false, held.change.uncapped ? 'openings.' + set.key : 'openings')),
          row(pick('kind', t('energy.a.kind'), t('energy.a.kind.tip'), Object.keys(held.change.e).map((k) => ({ value: k, label: frames.kindName(set, k, t) })), t('climate.limit.kind.choose'), true, .../** @type {[any, any]} */ (part('e', 'kind'))),
            (now.e || {}).kind ? [held.change.uncapped ? null : field('area', `${t('energy.f.area.FI')} (m²)`, t('energy.f.area.tip.FI'), .../** @type {[any, any]} */ (part('e', 'area'))), field('before', `${t('energy.a.before', { what: t('energy.f.value.FI') })} (kWh/m²)`, t('energy.a.e.before.tip'), .../** @type {[any, any]} */ (part('e', 'before'))), field('after', `${t('energy.a.after', { what: t('energy.f.value.FI') })} (kWh/m²)`, t('energy.a.e.after.tip'), .../** @type {[any, any]} */ (part('e', 'after'))),
              (held.change.used || {})[now.e.kind] ? field('used', `${t('energy.a.used')} (kWh/m²)`, t('energy.a.used.tip'), .../** @type {[any, any]} */ (part('e', 'used'))) : null, ...loss.addsOf(held.change, set.values.frame, now.e.kind).map((k) => toggle(k))] : null),
          held.change.systems ? folded('systems', typed(now, limits.SYSTEMS.map((x) => x[0]).concat('pump')), toggle('pump', true), ...limits.SYSTEMS.map(([id, unit]) => { const pump = id === 'generation' && now.pump; return field(id, `${t('energy.s.' + id + (pump ? '.pump' : ''))}${pump || !(unit || id === 'generation') ? '' : ` (${unit || '%'})`}`, t('energy.s.' + id + (pump ? '.pump' : '') + '.tip')); })) : null].filter(Boolean);
      }
      /** @param {any} ds @returns {Promise<any>} the alteration as the model panel's `out` */
      async function changeOut(ds) {
        const held = loss.current(); if (!held || !held.change) return null;
        const input = inputOf(await options.values(ds), 'change', held); const got = loss.altered(held.change, await energy.envelopeOf(ds.id), input, held.set.values.frame); const { systems } = held.change; const lines = systems ? limits.systemsOf(systems, input) : [];
        return withLines(Object.assign(loss.changeTable(held.change, got, t), { note: loss.changeNote(got, t, (x) => (x === null ? '–' : i18n.formatNumber(x, { maximumFractionDigits: 3 })), held.set.key) }), lines, systems ? systems.source : '');
      }
      return { lossFields, lossOut, changeFields, changeOut, makers, inputOf, row, opt };
    }
    return { create, views };
  });
})();
