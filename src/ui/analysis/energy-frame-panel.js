// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The two views of Energi that rest on another country's rules (P-1640, P-1641, P-1630, P-1668): the energy frame, with a line for each
 * use of the building, its area and its energy as the person's calculation has them, and the windows by their energy balance, with gw
 * where the model has none. What is written is kept for the model and by country, beside ui/analysis/energy-panel's. The arithmetic
 * lives in analysis/energy-frame and analysis/window-balance.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/energy-frame-panel', ['ui/base', 'ui/basic', 'analysis/energy-frame', 'analysis/window-balance', 'analysis/energy-number', 'analysis/clean-share', 'analysis/curtain-parts'], (base, basic, frames, balance, number, clean, curtain) => {
    const { h, t, i18n } = base;
    const shown = (v) => (v === null ? '–' : i18n.formatNumber(v, { maximumFractionDigits: 1 }));
    /** The views the country in effect has beside the parts and the elements. @returns {string[]} */
    const views = () => [].concat(/** @type {any} */ (frames.current() ? ['frame'] : []), /** @type {any} */ (balance.current() ? ['windows'] : []));

    /** @param {{values: (ds: any) => Promise<any>, refresh: () => void, redraw: () => void}} options `refresh` counts again; `redraw` the fields as well */
    function create(options) {
      const store = (ds, v, redraw) => { number.keep(ds.id, v).catch((err) => D.log('energy', err)); if (redraw) options.redraw(); options.refresh(); };
      /** What is written for the country: { parts, energy, yes }. @param {any} v @param {any} held */
      const inputOf = (v, held) => frames.picked(held.frame, (v.frames || {})[held.set.country]);
      function field(label, value, write, attrs) {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ inputmode: 'decimal', label }, attrs))); el.value = value || '';
        el.addEventListener('change', () => { const ok = el.value.trim() === '' || number.num(el.value) !== null; el.error = ok ? '' : t('energy.n.err.number'); if (ok) write(el.value); });
        return el;
      }

      /** The energy frame's fields. @param {any} ds @returns {Promise<any[]>} */
      async function frameFields(ds) {
        const v = await options.values(ds); const held = frames.current(); if (!held) return [];
        const { set, frame } = held; const input = inputOf(v, held); const kinds = Object.keys(frame.kinds);
        const put = (patch, redraw = false) => { v.frames = Object.assign({}, v.frames, { [set.country]: Object.assign({}, inputOf(v, held), patch) }); store(ds, v, redraw); };
        const part = (i, patch, redraw = false) => put({ parts: inputOf(v, held).parts.map((p, k) => (k === i ? Object.assign({}, p, patch) : p)) }, redraw);
        const carriers = (energy, write, who) => Object.keys(frame.weights).map((c) => field(`${t('energy.f.carrier.' + c)} (kWh)`, energy[c], (x) => write(c, x), { ['data-energy-frame-' + c]: who, title: t('energy.f.carrier.tip') }));
        const line = (p, i) => h('div', { class: 'dm-row-end', 'data-energy-frame-part': p.kind },
          basic.select(t('energy.f.kind'), (p.kind ? [] : [{ value: '', label: t('climate.limit.kind.choose') }]).concat(kinds.filter((k) => k === p.kind || !input.parts.some((x) => x.kind === k)).map((k) => ({ value: k, label: frames.kindName(set, k, t) }))), p.kind,
            (kind) => { if (kind) { if (p.kind) part(i, { kind }, true); else put({ parts: [{ kind, area: '' }] }, true); } }, { 'data-energy-frame-kind': String(i), title: t('climate.limit.kind.tip') }),
          p.kind ? field(`${t('energy.f.area.' + set.country)} (m²)`, p.area, (area) => part(i, { area }), { 'data-energy-frame-area': String(i), title: t('energy.f.area.tip.' + set.country) }) : null,
          p.kind && frame.built ? field(`${t('energy.f.built')} (m²)`, p.built, (built) => part(i, { built }), { 'data-energy-frame-built': String(i), title: t('energy.f.built.tip') }) : null,
          p.kind && !frame.weights ? field(`${frames.needName(frame, t)} (kWh)`, p.need, (need) => part(i, { need }), { 'data-energy-frame-need': String(i), title: t(`energy.f.need${frame.need ? '.' + frame.need : ''}.tip`) }) : null,
          p.kind && frame.weights && !frame.whole ? carriers(p.energy || {}, (c, x) => part(i, { energy: Object.assign({}, inputOf(v, held).parts[i].energy, { [c]: x }) }), String(i)) : null,
          input.parts.length > 1 ? basic.button({ label: t('climate.limit.use.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('climate.limit.use.remove'), 'data-energy-frame-remove': String(i), onClick: () => put({ parts: inputOf(v, held).parts.filter((_, k) => k !== i) }, true) }) : null);
        // What only some rules ask of a part, folded until something is written: BR06's supplement for much ventilation, and the clean energy of 868/2026 § 23.
        const extra = (p, i, group, ids, flag) => { const now = p[group] || {}; const write = (patch) => part(i, { [group]: Object.assign({}, inputOf(v, held).parts[i][group], patch) }); const word = `energy.${group === 'air' ? 'f.air' : 'c'}.`;
          const el = /** @type {any} */ (h('dm-switch', { label: t(word + flag), title: t(word + flag + '.tip'), [`data-energy-frame-${group}-${flag}`]: String(i) })); el.checked = !!now[flag]; el.addEventListener('change', () => write({ [flag]: el.checked }));
          return h('details', { class: 'dm-more', open: Object.values(now).some(Boolean), [`data-energy-frame-${group}`]: String(i) }, h('summary', { text: t(word + 'group', { kind: frames.kindName(set, p.kind, t) }) }), h('div', { class: 'dm-row-wrap' }, ids.map(([k, unit]) => field(`${t(word + k)} (${unit})`, now[k], (x) => write({ [k]: x }), { [`data-energy-frame-${group}-${k}`]: String(i), title: t(word + k + '.tip') })), el)); };
        const extras = input.parts.flatMap((p, i) => [frame.air && frame.air.kinds.includes(p.kind) ? extra(p, i, 'air', [['flow', 'l/s'], ['covered', 'm²'], ['hours', 'h']], 'bare') : null, frame.clean ? extra(p, i, 'clean', clean.OWN.map((k) => [k, 'kWh']), 'effective') : null]);
        const free = kinds.find((k) => !input.parts.some((x) => x.kind === k));
        const toggles = frames.asked(frame, input.parts.map((p) => p.kind)).map((a) => {
          const el = /** @type {any} */ (h('dm-switch', { label: t(`energy.f.add.${set.country}.${a.id}`), 'data-energy-frame-add': a.id, title: t(`energy.f.add.${set.country}.${a.id}.tip`) })); el.checked = !!input.yes[a.id];
          el.addEventListener('change', () => put({ yes: Object.assign({}, inputOf(v, held).yes, { [a.id]: el.checked }) })); return el;
        });
        return [...(input.parts.length ? input.parts : [{ kind: '', area: '' }]).map(line),
          input.parts.length && free ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('climate.limit.use.add'), icon: 'plus', size: 'sm', title: t('climate.limit.use.add.tip'), 'data-energy-frame-more': '', onClick: () => put({ parts: inputOf(v, held).parts.concat([{ kind: free, area: '' }]) }, true) })) : null,
          input.parts.length && frame.whole ? h('div', { class: 'dm-row-wrap' }, carriers(input.energy, (c, x) => put({ energy: Object.assign({}, inputOf(v, held).energy, { [c]: x }) }), 'all')) : null,
          ...extras, toggles.length ? h('div', { class: 'dm-row-wrap' }, toggles) : null,
          input.parts.length && frame.emission ? h('div', { class: 'dm-row-wrap' }, Object.keys(frame.weights).map((c) => field(`${t('energy.f.factor', { carrier: t('energy.f.carrier.' + c) })} (kg CO₂e/kWh)`, input.factors[c], (x) => put({ factors: Object.assign({}, inputOf(v, held).factors, { [c]: x }) }), { ['data-energy-frame-factor-' + c]: '', title: t('energy.f.factor.tip') }))) : null].filter(Boolean);
      }
      /** The energy frame counted, as the model panel's `out`. @param {any} ds @returns {Promise<any>} */
      async function frame(ds) {
        const held = frames.current(); if (!held) return null;
        const input = inputOf(await options.values(ds), held); const got = frames.evaluate(held.frame, input);
        const out = Object.assign(frames.tableOf(held.set, input, got, t), { note: frames.noteOf(held.set, input, got, t, shown) });
        if (held.frame.clean) { out.rows.push(...clean.rowsOf(held.set, input, t)); out.note = [clean.noteOf(held.set, input, t, shown), out.note].filter(Boolean).join(' '); }
        return out;
      }

      /** gw for the windows without one. @param {any} ds @returns {Promise<any[]>} */
      async function windowFields(ds) {
        const v = await options.values(ds);
        const share = (key, name, attr) => { const el = field(t(name), v[key], (x) => { const n = number.num(x); if (n !== null && n > 1) { el.error = t('energy.w.g.err'); return; } v[key] = x; store(ds, v, false); }, { [attr]: '', title: t(name + '.tip'), help: t('energy.w.g.help') }); return el; };
        const got = await balance.windowsOf(ds.id); const as = v.gwLean || '';
        return [h('div', { class: 'dm-row-wrap' }, share('gw', 'energy.w.g', 'data-energy-window-g'), got.leaning ? basic.select(t('energy.w.lean'), [{ value: '', label: t('energy.choose') }].concat(['roof', 'facade'].map((x) => ({ value: x, label: t('energy.w.lean.' + x) }))), as, (x) => { v.gwLean = x; store(ds, v, true); }, { 'data-energy-window-lean': '', title: t('energy.w.lean.tip') }) : null,
          got.facades || (got.leaning && as === 'facade') ? share('gwWall', 'energy.w.gwall', 'data-energy-window-gwall') : null, got.roofs || (got.leaning && as === 'roof') ? share('gwRoof', 'energy.w.groof', 'data-energy-window-groof') : null)];
      }
      /** The windows by their energy balance, as the model panel's `out`. @param {any} ds @returns {Promise<any>} */
      async function windows(ds) {
        const rules = balance.current(); if (!rules) return null;
        const v = await options.values(ds); const got = await balance.windowsOf(ds.id); const judged = balance.judge(got.windows, rules, number.num(v.gw), number.num(v.gwWall), { g: number.num(v.gwRoof), as: v.gwLean || '' }); const n = (x) => i18n.formatNumber(x);
        const panels = rules.panel ? curtain.judge(got.closed, rules.panel) : null; return Object.assign(balance.tableOf(judged, t, rules.panel ? got.closed : [], rules.panel), { note: [t('energy.w.verdict.' + judged.state, { low: n(judged.low), open: n(judged.open), n: n(got.windows.length), what: t(got.walls ? 'energy.w.what.both' : 'energy.w.what') }), judged.state === 'over' && judged.open ? t('energy.w.open', { open: n(judged.open) }) : '',
          got.unknown ? t('energy.unknown', { n: n(got.unknown) }) : '', panels && panels.n ? t('energy.w.panels.' + panels.state, { n: n(panels.n), over: n(panels.over), open: n(panels.open), limit: n(/** @type {number} */ (rules.panel)) }) : '', got.leaning && !v.gwLean ? t('energy.w.leans', { n: n(got.leaning) }) : '', got.walls ? t('energy.w.walls') : '', got.plain ? t('energy.w.plain', { n: n(got.plain) }) : '', t('energy.w.note')].filter(Boolean).join(' ') });
      }
      return { frameFields, frame, windowFields, windows };
    }
    return { create, views };
  });
})();
