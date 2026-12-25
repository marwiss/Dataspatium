// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Lägg på en modell*: an environmental product declaration out of a file laid on a type or a material of a building model (P-2444).
 * The person chooses the model, what it is laid on, which climate value is meant and what the file does not say; the dialog says what
 * will be written before anything is. The steps go to Ändringar as one change set (analysis/epd-fit), so they are looked at, approved
 * and undone as one. What IFC has no place for is kept for the climate tools when the steps are made.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/epd-dialog', ['ui/base', 'ui/basic', 'ui/import/epd-view', 'data/epd-file', 'analysis/epd-fit', 'analysis/climate-declaration', 'analysis/element-impact'], (base, basic, view, epds, fits, declaration, impact) => {
    const { h, t, replace } = base; const { number, stageName } = view;
    const numberOf = (/** @type {any} */ v) => { const x = String(v || '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d*\.?\d+$/.test(x) && Number(x) > 0 ? Number(x) : null; };
    const ASKED = { density: 'kg/m³', thickness: 'm', piece: 'kg' };
    /** The climate value taken when the person has chosen none: the one the climate tool in use counts. @param {any} epd @param {string} basis */
    function indicatorFor(epd, basis) {
      const has = epds.climate(epd).filter((x) => epds.valueOf(epd, x, 'A1-A3') !== null).map((x) => x.code);
      return (basis ? ['GWP-total'] : ['GWP-GHG', 'GWP-fossil', 'GWP-total']).concat(['GWP-total', 'GWP']).find((c) => has.includes(c)) || '';
    }
    /**
     * @param {any} ctx the shell's @param {any} ds the declaration's dataset, with `source.epd` @returns {Promise<boolean>} whether the steps were made
     */
    async function open(ctx, ds) {
      const { ui, store, shell } = ctx; const epd = ds.source.epd; const hosts = D.require('ui/import/model-part').hosts(store.get().datasets);
      if (!hosts.length) { ui.toast.show(t('epd.lay.nomodel'), { kind: 'warn' }); return false; }
      const s = { id: hosts.length === 1 ? hosts[0].id : '', model: /** @type {any} */ (null), key: '', basis: '', indicator: '', as: '', picked: /** @type {Record<string, string>} */ ({}), given: /** @type {any} */ ({ unit: { id: 'kg', amount: 1 }, unitSaid: false }), reviewed: false, whole: true, shared: true, busy: false, error: '' }; let seq = 0; let asked = '';
      const box = (/** @type {string} */ name) => h('div', { class: 'dm-stack-sm', ['data-epd-' + name]: '' });
      const target = box('target'); const value = box('value'); const needs = box('needs'); const more = box('more'); const result = box('result'); const wrong = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-epd-error': '' });
      const chosen = () => (s.model ? s.model.types.concat(s.model.materials).find((x) => x.key === s.key) || null : null);
      /** What the person has given, with the model's own density where there is one. */
      const given = () => { const x = chosen(); const own = x && x.density; return { unit: s.given.unitSaid ? s.given.unit : null, density: s.given.density || own || null, thickness: s.given.thickness || null, piece: s.given.piece || null, from: { density: s.given.density || !own ? 'person' : 'model' } }; };
      const heldOf = (x) => (x.ids.length ? x.ids : x.mixed).map((e) => (x.ids.length ? s.model.held.get(e) : fits.heldOf((s.model.posts.get(e) || []).filter((p) => p.key === x.key)))).filter(Boolean);
      const fitted = () => { const x = chosen(); return x ? fits.fit(epd, heldOf(x), given()) : null; };
      const about = () => { const until = epd.valid ? t('epd.about.valid', { day: epd.valid }) : ''; return t('epd.about', { standard: epd.standard ? 'EN 15804+' + epd.standard : 'EN 15804', indicator: view.indicatorName({ code: s.indicator, set: '' }), unit: view.unitText(epd.unit || s.given.unit) }) + (until ? ' ' + until : '') + (epd.kind === 'generic' ? ' ' + t('epd.about.generic') : ''); };
      const plan = (fit) => fits.stepsOf(epd, s.model, chosen(), fit, { indicator: s.indicator, picked: s.picked, whole: s.whole, about: about() });

      async function load() {
        const my = ++seq; s.model = null; s.key = ''; s.error = ''; s.busy = !!s.id; draw(); if (!s.id) return;
        try { const [model, { basis }] = await Promise.all([fits.read(s.id), D.require('analysis/climate-source').current(s.id)]); if (my !== seq) return; s.model = model; s.basis = basis; if (!s.indicator) { s.indicator = indicatorFor(epd, basis); s.as = s.indicator === 'GWP' ? '' : s.indicator; } }
        catch (err) { if (my !== seq) return; D.log('epd', err); s.error = String((err && err.message) || err); }
        s.busy = false; draw();
      }
      const check = (name, key, label) => { const el = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-epd-lay': name })); el.checked = s[key]; el.addEventListener('change', () => { s[key] = el.checked; drawResult(); }); return h('label', { class: 'dm-check' }, el, h('span', { text: label })); };
      function draw() {
        const m = s.model;
        if (!m) { replace(target, s.busy ? h('p', { class: 'dm-help dm-small', role: 'status', text: t('impact.reading') }) : s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null); replace(value); replace(needs); replace(more); replace(result); return; }
        const line = (x) => ({ value: x.key, label: `${x.name} (${D.t('climate.material.elements', { n: x.ids.length + x.mixed.length })})`, group: t('epd.lay.' + x.kind) }); const all = m.types.concat(m.materials);
        replace(target, all.length ? basic.select(t('epd.lay.on'), [{ value: '', label: t('climate.epd.indicator.choose') }].concat(all.map(line)), s.key, (v) => { s.key = v; asked = ''; s.given.density = null; s.given.thickness = null; s.given.piece = null; drawAll(); }, { title: t('epd.lay.on.tip'), 'data-epd-lay': 'on' }) : h('p', { class: 'dm-warn dm-small', text: t('epd.lay.nothing') }));
        const list = epds.climate(epd).filter((x) => epds.valueOf(epd, x, 'A1-A3', s.picked) !== null);
        replace(value, h('div', { class: 'dm-form-grid' }, list.length ? basic.select(t('epd.lay.indicator'), list.map((x) => ({ value: x.code, label: `${view.indicatorName(x)}: ${number(/** @type {number} */ (epds.valueOf(epd, x, 'A1-A3', s.picked)))} kg CO₂e` })), s.indicator, (v) => { s.indicator = v; s.as = v === 'GWP' ? '' : v; draw(); }, { title: t('epd.lay.indicator.tip'), 'data-epd-lay': 'indicator' }) : h('p', { class: 'dm-warn dm-small', text: t('epd.lay.novalue') }),
          s.indicator === 'GWP' ? basic.select(t('epd.lay.as'), [{ value: '', label: t('climate.epd.indicator.choose') }].concat(declaration.INDICATORS.map((x) => ({ value: x, label: x }))), s.as, (v) => { s.as = v; drawResult(); }, { title: t('epd.lay.as.tip'), 'data-epd-lay': 'as' }) : null,
          epds.choices(epd).filter((c) => c.names.length > 1 && c.modules.some((x) => x === 'A1-A3' || Object.keys(fits.LATER).includes(x))).map((c, i) => basic.select(t('epd.lay.scenario', { list: c.modules.map(stageName).join(', ') }), (c.chosen ? [] : [{ value: '', label: t('climate.epd.indicator.choose') }]).concat(c.names.map((x) => ({ value: x, label: x }))), s.picked[c.key] || c.chosen, (v) => { s.picked[c.key] = v; draw(); }, { 'data-epd-lay': 'scenario-' + i }))));
        drawAll();
      }
      function drawAll() {
        const x = chosen(); asked = '-'; drawNeeds();
        replace(more, x ? [epd.kind === 'generic' ? h('p', { class: 'dm-help dm-small', 'data-epd-generic': '', text: t('epd.lay.generic') }) : check('reviewed', 'reviewed', t('climate.epd.reviewed')), epd.review ? h('p', { class: 'dm-help dm-small', text: t('epd.lay.review', { type: epd.review }) }) : null, impact.unitProperty(s.model.schema) && x.ids.length ? check('whole', 'whole', t('epd.lay.whole')) : null, x.kind === 'material' && x.mixed.length ? h('div', { class: 'dm-stack-xs' }, check('shared', 'shared', t('epd.lay.shared', { n: x.mixed.length })), h('p', { class: 'dm-help dm-small', text: t('epd.lay.shared.help') })) : null] : null);
      }
      /** The fields for what is not known; they stay while the same things are asked for, so that a field keeps its focus. */
      function drawNeeds() {
        const x = chosen(); const fit = x ? fitted() : null; const lacks = fit ? fit.needs.filter((k) => k !== 'quantity') : [];
        const list = (epd.unit || !x ? [] : ['unit']).concat(['density', 'thickness', 'piece'].filter((k) => lacks.includes(k) || s.given[k])); const now = list.join(' ');
        if (now !== asked) {
          asked = now;
          replace(needs, list.length ? [h('p', { class: 'dm-help dm-small', text: t(list[0] === 'unit' ? 'epd.lay.need.unit' : 'epd.lay.need') }), h('div', { class: 'dm-form-grid' }, list.map((k) => {
            if (k === 'unit') return basic.select(t('epd.unit'), [{ value: '', label: t('climate.epd.indicator.choose') }].concat(['kg', 'm3', 'm2', 'st'].map((u) => ({ value: u, label: '1 ' + t('impact.unit.' + u) }))), s.given.unitSaid ? s.given.unit.id : '', (v) => { s.given.unit = { id: v || 'kg', amount: epd.amount || 1 }; s.given.unitSaid = !!v; drawNeeds(); }, { 'data-epd-lay': 'unit' });
            const f = /** @type {any} */ (h('dm-input', { label: `${t('epd.lay.' + k)} (${ASKED[/** @type {'density'} */ (k)]})`, inputmode: 'decimal', 'data-epd-lay': k })); f.value = s.given[k] ? String(s.given[k]).replace('.', ',') : ''; f.addEventListener('change', () => { s.given[k] = numberOf(f.value); drawNeeds(); }); return f; }))] : null);
        }
        drawResult();
      }
      /** What will be written, and what will not. */
      function drawResult() {
        wrong.hidden = true; const x = chosen(); if (!x) { replace(result); return; }
        const fit = /** @type {any} */ (fitted()); const lines = /** @type {any[]} */ ([]); const say = (key, p, cls = 'dm-small') => lines.push(h('p', { class: cls, 'data-epd-say': key, text: t('epd.say.' + key, p) }));
        const lack = fit.needs.filter((k) => k !== 'quantity');
        if (!impact.unitProperty(s.model.schema)) say('ifc2x3', {}, 'dm-warn dm-small');
        if (lack.length) { say('needs', { list: lack.map((k) => t(k === 'unit' ? 'epd.unit' : 'epd.lay.' + k)).join(', ') }, 'dm-warn dm-small'); replace(result, lines); return; }
        const out = plan(fit); const unit = t('impact.unit.' + fit.unitId); const later = fits.laterOf(epd, fit, s);
        if (out.perUnit !== null) say('value', { value: number(out.perUnit), unit, indicator: view.indicatorName({ code: s.indicator, set: '' }) });
        for (const v of fit.via) say('via.' + v.key, { value: number(v.value), from: t('epd.from.' + v.from) });
        if (fit.needs.includes('quantity')) say('quantity', { unit }, 'dm-warn dm-small');
        if (x.kind === 'material') say(x.target.length ? 'material' : 'mixedonly', { n: x.ids.length });
        if (out.groups) say('whole', { n: x.ids.length }); else if (s.whole && fit.held && x.ids.length && impact.unitProperty(s.model.schema)) say('toomany', {});
        if (out.replaced) say('replaced', { n: out.replaced }, 'dm-warn dm-small');
        if (out.hidden) say('hidden', { n: out.hidden }, 'dm-warn dm-small');
        if (out.left.length) say('energy', {});
        if (epds.expired(epd)) say('expired', { day: epd.valid }, 'dm-warn dm-small');
        if (Object.keys(later).length) say('later', { list: Object.entries(fits.LATER).filter(([, m]) => later[m] !== undefined).map(([k]) => k).join(', ') });
        say('leftout', {});
        const generic = epd.kind === 'generic'; const raise = generic && declaration.othersCount() && out.perUnit !== null ? declaration.raiseOf({ generic, margin: epd.margin, perUnit: out.perUnit }) : 1;
        if (raise > 1) say('raised', { value: number(/** @type {number} */ (out.perUnit) * raise), unit, n: base.i18n.formatNumber(epd.margin || 0) });
        const why = out.perUnit === null ? 'value' : generic && !declaration.othersCount() ? 'generic' : !generic && !s.reviewed ? 'review' : !s.as ? 'indicator' : s.basis && s.as !== 'GWP-total' ? 'basis' : !s.basis && (s.as === 'GWP-total' || out.perUnit < 0) ? 'uptake' : fit.needs.length ? 'unit' : '';
        lines.push(h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: why ? 'warn' : 'ok', text: t(why ? 'climate.epd.why.' + why : 'climate.epd.counts'), 'data-epd-counts': why || 'ok' })));
        replace(result, lines);
      }
      const ready = () => { const x = chosen(); const fit = x ? fitted() : null; const bad = !s.model ? 'model' : !x ? 'on' : fit && fit.needs.some((k) => k !== 'quantity') ? 'needs' : !x.target.length && !(s.shared && x.mixed.length) ? 'shared' : ''; wrong.hidden = !bad; wrong.textContent = bad ? t('epd.err.' + bad) : ''; return !bad; };
      const models = basic.select(t('epd.lay.model'), (s.id ? [] : [{ value: '', label: t('climate.epd.indicator.choose') }]).concat(hosts.map((d) => ({ value: d.id, label: d.name }))), s.id, (v) => { s.id = v; load(); }, { 'data-epd-lay': 'model' });
      load();
      const got = await ui.dialog.open({ title: t('epd.lay.title', { name: epd.name }), size: 'md', body: h('div', { class: 'dm-stack', 'data-epd-lay-dialog': '' }, h('p', { class: 'dm-help', text: t('epd.lay.help') }), models, target, value, needs, more, result, wrong),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('epd.lay.make'), title: t('epd.lay.make.tip'), variant: 'primary', primary: true, value: true, check: ready }] });
      seq++;
      if (got !== true) return false;
      const fit = /** @type {any} */ (fitted()); const x = chosen(); const out = plan(fit);
      await fits.keep(s.id, epd, x, fit, { indicator: s.indicator, as: s.as, picked: s.picked, reviewed: s.reviewed, shared: s.shared }, out.perUnit !== null ? out.perUnit : null);
      if (!out.steps.length) { ui.toast.show(t('epd.lay.kept'), { kind: 'ok' }); return true; }
      await D.require('data/open-in').open({ store, shell }, s.id, { openModelAi: { datasetId: s.id, mode: 'change', steps: out.steps } });
      return true;
    }
    return { open, indicatorFor };
  });
})();
