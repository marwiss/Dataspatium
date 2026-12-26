// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Livslängd och byten among the model tools in Analysera (P-991, analysis/service-life): the kinds of element with their quantities, a field
 * for the service life of each, and the years it is replaced; below, what is replaced each year. The person gives the lives the model does
 * not say; they can be put in the model as steps in Ändringar, and the whole saved as a dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/service-panel', ['ui/base', 'ui/basic', 'analysis/service-life', 'ui/thing-words'], (base, basic, service, things) => {
    const { h, t, i18n, replace } = base;
    const num = { class: 'dm-num' }; const n = (v, d = 0) => (v === null || v === undefined ? '–' : i18n.formatNumber(v, { maximumFractionDigits: d }));
    /** A kind of element as a person says it: its type's name with the class (Ytterdörr 10x21), else the class alone. */
    const nameOf = (g) => { const word = g.typ ? things.wordsOf({ name: g.typnamn || '', cls: g.typ }) : g.typnamn || ''; return word.charAt(0).toUpperCase() + word.slice(1); };
    const money = (v, currency) => (typeof v === 'number' ? `${n(v)} ${currency}`.trim() : '–');
    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, save: (out: any) => void}} hooks
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; replace(host, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
      const [groups, c] = await Promise.all([service.read(ds.id), service.choice(ds.id)]);
      if (!hooks.isCurrent()) return;
      if (!groups.length) { replace(host, h('p', { class: 'dm-help', text: t('board.missing.elements') })); return; }
      const cells = new Map(); const years = h('div', { class: 'dm-stack-sm', 'data-service-years': '' }); const error = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true }); const prices = new Map(); let priced = /** @type {{currency: string, name: string}|null} */ (null);
      const write = ui.button({ label: t('service.write'), icon: 'save', size: 'sm', title: t('service.write.tip'), 'data-service-write': '', onClick: async () => {
        write.loading = true; error.hidden = true;
        try { const steps = await service.stepsOf(ds.id, groups, c); if (!steps.length) { ui.toast.show(t('service.write.none'), { kind: 'info' }); } else { D.require('data/open-in').open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } }); } } catch (err) { error.hidden = false; error.textContent = String((err && err.message) || err); }
        write.loading = false;
      } });
      const save = ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('service.save.tip'), 'data-service-save': '', onClick: () => hooks.save(Object.assign(service.tableOf(groups, c, priced ? priced.currency : undefined), { name: `${ds.name}: ${t('model.tool.service')}`, note: t('service.note', { start: String(c.start), period: String(c.period) }) })) });
      // The maintenance plan (docgen/findings): the replacements, and the findings of an inspection of the same model when one is chosen.
      const findings = D.require('docgen/findings'); const tables = (await D.require('data/datasets').list()).filter((d) => findings.isInspection(d) && d.source.from === ds.id); let from = tables.length ? tables[0].id : '';
      const pick = tables.length ? basic.select(t('service.plan.from'), [{ value: '', label: t('service.plan.from.none') }].concat(tables.map((d) => ({ value: d.id, label: d.name }))), from, (v) => { from = v; }, { inline: '', title: t('service.plan.from.tip'), 'data-service-plan-from': '' }) : null;
      const plan = ui.button({ label: t('ai.check.plan'), icon: 'list-ordered', size: 'sm', title: t('service.plan.tip'), 'data-service-plan': '', onClick: async () => {
        plan.loading = true; error.hidden = true;
        try {
          if (priced === null) priced = await pricing; const made = await service.planTable(ds, groups, c, { name: t('service.plan.name', { name: ds.name }), currency: priced ? priced.currency : '', from });
          await D.ensure(['exportera'], () => D.require('ui/docs/document-panel').open(ctx, made.id, findings.PLAN));
        } catch (err) { error.hidden = false; error.textContent = String((err && err.message) || err); }
        plan.loading = false;
      } });
      const setting = (key, least, most) => { const x = /** @type {any} */ (h('dm-input', { type: 'number', min: String(least), max: String(most), step: '1', label: t('service.' + key), title: t('service.' + key + '.tip'), value: String(c[key]), ['data-service-' + key]: '' }));
        x.addEventListener('change', () => { const v = Number(x.value); if (!Number.isInteger(v) || v < least || v > most) { x.value = String(c[key]); return; } c[key] = v; changed(); }); return x; };
      function changed() { service.keep(ds.id, c).catch((err) => D.log('service-life', err)); count(); }
      /** The years written again; the fields stay, so that the person can go on to the next. */
      function count() {
        for (const g of groups) { const list = service.replacements(service.lifeFor(g, c), c.start, c.period); const cell = cells.get(g.key); cell.setAttribute('data-years', list.join(' ')); cell.textContent = service.lifeFor(g, c) === null ? '–' : list.length ? list.slice(0, 6).join(', ') + (list.length > 6 ? ' …' : '') : t('service.never'); }
        const by = service.byYear(groups, c); const without = groups.filter((g) => service.lifeFor(g, c) === null); const unsaid = service.given(groups, c).filter((x) => !x.source);
        replace(years, h('h3', { text: t('service.years') }),
          by.length ? h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('service.col.ar') }), h('th', { scope: 'col', text: t('service.what') }), h('th', Object.assign({ scope: 'col', text: t('service.col.antal') }, num)), priced ? h('th', Object.assign({ scope: 'col', text: t('service.col.kostnad') }, num)) : null)),
            h('tbody', null, by.map((y) => h('tr', { 'data-service-year': String(y.year) }, h('td', { text: String(y.year) }), h('td', { text: y.groups.filter((g) => g.n).map(nameOf).join(', ') }), h('td', Object.assign({ text: n(y.n) }, num)), priced ? h('td', Object.assign({ 'data-service-cost': String(service.costOf(y.groups) || 0), text: money(service.costOf(y.groups), priced.currency) }, num)) : null)))) : h('p', { class: 'dm-help dm-small', text: t('service.years.none') }),
          by.some((y) => y.left) ? h('p', { class: 'dm-help dm-small', 'data-service-once': '', text: t('service.once') }) : null,
          without.length ? h('p', { class: 'dm-help dm-small', 'data-service-without': String(without.length), text: t('service.without', { n: i18n.formatNumber(without.length) }) }) : null,
          unsaid.length ? h('p', { class: 'dm-help dm-small', 'data-service-unsaid': String(unsaid.length), text: t('service.unsaid', { n: i18n.formatNumber(unsaid.length) }) }) : null,
          priced ? h('p', { class: 'dm-help dm-small', text: t('service.cost.note', { name: priced.name || t('service.cost.schedule') }) }) : null);
        plan.toggleAttribute('disabled', !by.length);
        write.toggleAttribute('disabled', !Object.keys(c.lives).length);
      }
      const row = (g) => {
        const own = g.life !== null ? n(g.life, 1) : g.lives.length ? g.lives.slice().sort((a, b) => a - b).map((v) => n(v, 1)).join(', ') : '';
        const field = /** @type {any} */ (h('dm-input', { type: 'number', min: '1', max: '999', step: '1', 'aria-label': t('service.life.of', { name: nameOf(g) }), title: t('service.life.tip'), placeholder: own, value: c.lives[g.key] ? String(c.lives[g.key]) : '', 'data-service-life': '' }));
        // Where the person's own life comes from: asked for once there is one.
        const source = /** @type {any} */ (h('dm-input', { 'aria-label': t('service.source.of', { name: nameOf(g) }), placeholder: t('service.source'), title: t('service.source.tip'), value: (c.sources || {})[g.key] || '', hidden: !c.lives[g.key], 'data-service-source': '' }));
        source.addEventListener('change', () => { const v = String(source.value || '').trim(); c.sources = Object.assign({}, c.sources); if (v) c.sources[g.key] = v; else delete c.sources[g.key]; changed(); });
        field.addEventListener('change', () => { const v = service.lifeOf(field.value); if (v === null) { delete c.lives[g.key]; field.value = ''; } else c.lives[g.key] = v; source.hidden = v === null; changed(); });
        const cell = h('td', { 'data-service-when': '' }); cells.set(g.key, cell); const cost = h('td', Object.assign({ hidden: true }, num)); prices.set(g.key, cost);
        return h('tr', { 'data-service-row': g.key }, h('td', { text: nameOf(g) }), h('td', Object.assign({ text: n(g.n) }, num)), h('td', Object.assign({ text: [g.area ? n(g.area, 1) + '\u00a0m²' : '', g.volym ? n(g.volym, 1) + '\u00a0m³' : ''].filter(Boolean).join(', ') || '–' }, num)), h('td', null, h('div', { class: 'dm-stack-xs' }, field, source)), cell, cost);
      };
      const head = h('th', Object.assign({ scope: 'col', hidden: true, text: t('service.col.kostnad') }, num));
      // The costs need the elements' shapes, so the lives can be filled in while they are read.
      const pricing = service.price(ds.id, groups).catch((err) => { D.log('service-life', err); return null; });
      replace(host, h('div', { class: 'dm-row-end' }, setting('start', 1000, 3000), setting('period', 1, 500), pick, plan, write, save), error,
        h('div', { class: 'dm-control-scroll', 'data-service': ds.id }, h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('service.kind') }),
          h('th', Object.assign({ scope: 'col', text: t('service.col.antal') }, num)), h('th', Object.assign({ scope: 'col', text: t('service.amount') }, num)), h('th', { scope: 'col', text: t('service.life') }), h('th', { scope: 'col', text: t('service.when') }), head)),
        h('tbody', null, groups.map(row)))), years);
      count();
      priced = await pricing; if (!priced || !hooks.isCurrent()) return;
      head.hidden = false; for (const g of groups) { const x = prices.get(g.key); x.hidden = false; x.textContent = money(g.cost, priced.currency); }
      count();
    }
    return { show };
  });
})();
