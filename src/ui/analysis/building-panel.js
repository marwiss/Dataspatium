// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The inputs of the tool Byggnadsanalys among the model tools in Analysera (ui/analysis/model-panel; P-432): which analysis, and what
 * each one asks for. What is written is kept in the browser for the model. The analyses live in analysis/building-analysis.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/building-panel', ['ui/base', 'ui/basic', 'analysis/building-analysis', 'analysis/cooling', 'ui/analysis/rule-date', 'data/ruleset-choice', 'data/rule-dates', 'analysis/energy-number'], (base, basic, analysis, cooling, ruleDate, rules, dates, number) => {
    const { h, t, i18n } = base;
    /** The numbers each analysis asks for. */
    const NUMBERS = { daylight: ['tau', 'glazing', 'facade'], escape: [], air: [], reverberation: ['alphaFloor', 'alphaCeiling', 'alphaWall', 'furniture', 'target'], heat: ['indoor', 'constant', 'airflow', 'recovery', 'leakage', 'gains'], solar: ['usable', 'modules', 'ratio'], sun: [], cooling: ['coolOut', 'coolSwing', 'coolTurbid', 'coolIn'] };
    /** What the cooling need asks for beside the day and its weather, folded: [group, numbers, times and sources]. */
    const COOLING = [['loads', ['coolPerson', 'coolSpace', 'coolLight', 'coolEquip'], [['coolFrom', 'time'], ['coolTo', 'time'], ['coolGains', 'text']]], ['glass', ['coolG', 'coolGlass', 'coolU', 'coolBlind', 'coolAir', 'coolSupply'], []], ['mass', ['coolMass'], [['coolMassFrom', 'text']]], ['skin', ['coolAbsorb', 'coolFilm'], [['coolSkinFrom', 'text']]]];
    /** The analyses set against BFS 2024:7, 2024:8 or 2024:10, which older cases may leave for BBR (P-364). */
    const RULED = ['daylight', 'escape', 'air', 'reverberation'];
    /** @param {{refresh: () => void, redraw: () => void, place?: (ds: any) => void, change?: (ds: any, steps: any[]) => void, given?: Record<string, any>}} options refresh: count again; redraw: other fields too; place: where a model is given its place on the map; change: steps to Ändringar; given: answers that hold over those kept, for a command, which keeps nothing */
    function create(options) {
      let kind = 'daylight'; const open = new Set();
      /** @type {{id: string, v: any, mark?: number}|null} */ let now = null;
      async function values(ds) { const mark = analysis.ownTarget(); const old = () => !now || now.id !== ds.id || now.mark !== mark; if (old()) { const v = Object.assign({}, await analysis.kept(ds.id), options.given || {}); if (old()) now = { id: ds.id, v, mark }; } return now.v; }
      function change(ds, v, patch) { Object.assign(v, patch); analysis.keep(ds.id, v).catch((err) => D.log('building-analysis', err)); options.refresh(); }
      /** The fields of the chosen analysis. @param {any} ds @returns {Promise<any[]>} */
      async function fields(ds) {
        const v = await values(ds); const asked = kind;
        const choice = basic.select(t('banalys.kind'), analysis.KINDS.map((k) => ({ value: k, label: t('banalys.kind.' + k) })), kind, (k) => { kind = k; options.redraw(); }, { 'data-building-kind': '' });
        const guarded = asked === 'escape' && analysis.byProtection(); const number = (/** @type {string} */ key) => {
          const el = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', label: t('banalys.field.' + key), title: t('banalys.field.' + key + '.hint'), ['data-building-' + key.toLowerCase()]: '' }));
          el.value = String(v[key] === null || v[key] === undefined ? '' : v[key]).replace(/[.,]/, i18n.formatNumber(0.5).replace(/\d/g, '') || ',');  // the language's decimal sign, which is read back as written (G506)
          el.addEventListener('change', () => { const ok = el.value.trim() === '' || D.require('analysis/energy-number').num(el.value) !== null; el.error = ok ? '' : t('energy.n.err.number'); if (ok) change(ds, v, { [key]: el.value.trim() }); });
          return el;
        };
        /** A day, a time or a text. */
        const said = ([key, type]) => { const el = /** @type {any} */ (h('dm-input', { type, label: t('banalys.field.' + key), title: t('banalys.field.' + key + '.hint'), value: v[key], ['data-building-' + key.toLowerCase()]: '' })); el.addEventListener('change', () => change(ds, v, { [key]: String(el.value || '').trim() })); return el; };
        const own = (guarded ? ['roomHeight'] : NUMBERS[asked]).map(number); const folded = asked !== 'cooling' ? [] : COOLING.map(([group, numbers, rest]) => {
          const el = /** @type {any} */ (h('details', { class: 'dm-more', open: open.has(group), 'data-building-more': group }, h('summary', { text: t('banalys.cool.group.' + group) }), h('div', { class: 'dm-row-wrap' }, ...numbers.map(number), ...rest.map(said))));
          el.addEventListener('toggle', () => { if (el.open) open.add(group); else open.delete(group); }); return el;
        });
        if (asked === 'heat' || asked === 'solar') {
          const places = (await analysis.tables()).dvut.map((p) => p[0]);
          own.unshift(basic.select(t('banalys.place'), [{ value: '', label: t('banalys.place.none') }].concat(places.map((p) => ({ value: p, label: p }))), v.place, (x) => change(ds, v, { place: x }), { 'data-building-place': '' }));
        } else if (asked === 'escape') {
          const sprinkler = /** @type {any} */ (h('dm-switch', { label: t('banalys.sprinkler'), title: t(rules.ruledBy('fire', 'IS') ? 'banalys.sprinkler.hint.is' : 'banalys.sprinkler.hint'), 'data-building-sprinkler': '' }));
          sprinkler.checked = !!v.sprinkler;
          sprinkler.addEventListener('change', () => change(ds, v, { sprinkler: sprinkler.checked }));
          // The classes are the country's rules' own: without rules there is nothing to choose.
          if (analysis.occupancies().length) own.push(basic.select(t('banalys.occupancy'), [{ value: '', label: t('banalys.occupancy.none') }].concat(analysis.occupancies().map((x) => ({ value: x, label: t('banalys.occupancy.' + x) }))), v.occupancy, (x) => change(ds, v, { occupancy: x }), { 'data-building-occupancy': '' }),
            guarded ? basic.select(t('banalys.protection'), ['0', '1', '2'].map((x) => ({ value: x, label: t('banalys.protection.' + x) })), v.protection, (x) => change(ds, v, { protection: x }), { 'data-building-protection': '' }) : analysis.sprinklers() ? sprinkler : null);
        } else if (asked === 'sun') {
          own.push(...[['sunDay', 'date'], ['sunFrom', 'time'], ['sunTo', 'time']].map(said));
        } else if (asked === 'cooling') {
          own.unshift(basic.select(t('banalys.cool.by'), ['rooms', 'hours'].map((x) => ({ value: x, label: t('banalys.cool.by.' + x) })), v.coolBy, (x) => change(ds, v, { coolBy: x }), { 'data-building-coolby': '' }), said(['coolDay', 'date'])); own.push(said(['coolWeather', 'text']));
        } else if (asked === 'air') own.push(basic.select(t('banalys.use'), ['dwelling', 'work'].map((x) => ({ value: x, label: t('banalys.use.' + x) })), v.use, (x) => change(ds, v, { use: x }), { 'data-building-use': '' }));
        // The solar cells follow no edition; the heating's power and energy are the app's own balance.
        const when = RULED.includes(asked) && rules.ruledBy(analysis.subjectOf(asked, analysis.useOf(asked, v)), 'SE') ? await ruleDate.create(ds, 'building', rules.current(analysis.subjectOf(asked, analysis.useOf(asked, v))).set.key === 'bbr' ? 'bbr' : 'bfs2024', options.redraw) : null;
        return [h('div', { class: 'dm-row-wrap' }, choice, ...own), ...folded, when ? when.el : null].filter(Boolean);
      }
      /** The chosen analysis of a model. @param {any} ds @returns {Promise<any>} as the model panel's `out` */
      async function compute(ds) {
        const asked = kind; const got = await analysis.run(ds.id, asked, Object.assign({}, await values(ds)));
        const out = /** @type {any} */ (got.rooms.length || got.kind === 'heat' || (got.kind === 'cooling' && got.without && got.without.length) || (got.surfaces && got.surfaces.length) ? analysis.tableOf(got, t) : { columns: [], rows: [] });
        const say = (/** @type {any} */ x, d = 1) => (x === null || x === undefined ? '–' : i18n.formatNumber(x, { maximumFractionDigits: d })); out.note = analysis.noteOf(got, t, say);
        if (got.kind === 'solar' && rules.ruledBy('energy', 'SE') && got.surfaces.length && (await dates.dayOf(ds.id)).day >= number.SOLAR.from) out.note += ' ' + t('banalys.solar.section10');
        // The result comes first: how the sun is counted is folded under a line, and a model without a place gets the way to one.
        if (got.kind === 'sun' && got.place && got.rooms.length) { const part = analysis.sunParts(got, t, say); out.lead = part.lead; out.how = part.rest; }
        if (got.kind === 'sun' && !got.place && options.place) out.issues = basic.button({ label: t('place.button'), icon: 'map-pin', size: 'sm', title: t('banalys.sun.place.tip'), 'data-building-place-model': '', onClick: () => options.place(ds) });
        if (got.kind === 'cooling' && out.columns.length) {
          const part = cooling.partsOf(got, t, say); out.lead = part.lead; out.how = part.rest; const steps = await cooling.steps(ds.id, got);
          out.issues = h('div', { class: 'dm-row-wrap' }, !got.place && options.place ? basic.button({ label: t('place.button'), icon: 'map-pin', size: 'sm', title: t('banalys.sun.place.tip'), 'data-building-place-model': '', onClick: () => options.place(ds) }) : null,
            options.change ? basic.button({ label: t('banalys.cool.write'), icon: 'save', size: 'sm', disabled: !steps.length, title: t(steps.length ? 'banalys.cool.write.tip' : 'banalys.cool.write.none'), 'data-building-write': '', onClick: () => options.change(ds, steps) }) : null);
        }
        out.name = `${ds.name}: ${t('banalys.kind.' + asked)}`; out.without = Array.isArray(got.without) ? got.without.length : got.without || 0;
        const subject = analysis.subjectOf(asked, analysis.useOf(asked, got.v)); if (subject) out.rules = rules.stamp([subject]);
        return out;
      }
      return { fields, compute, kind: () => kind, setKind: (k) => { kind = k; } };
    }
    return { create };
  });
})();
