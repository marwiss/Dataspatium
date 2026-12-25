// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two cards in Kontrollera that make a document with the app's templates (docgen/generate): Modellbeskrivning for a model (P-1092,
 * docgen/model-description), against an earlier version when the person chooses one and with the property that holds the case numbers when
 * the app does not know its name (P-1344, kept with the model), and Kravdokument for a delivery plan, a matrix
 * of the information need or an IDS file (P-1095, docgen/requirements-doc), with what the plan does not say. An IDS file and a matrix
 * also begin a delivery plan, a table of the workspace to complete. Texts and names pass the review first (ui/share/review.handover).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/handover-cards', ['ui/base'], (base) => {
    const { h, t, replace } = base;
    const FORMATS = [{ value: 'docx', label: 'Word (DOCX)' }, { value: 'pdf', label: 'PDF' }];

    /** A card's own work: one thing at a time, its error and what was done said in it. @param {any} ctx @param {string} card @param {(s: any, step: (busy: string, fn: () => Promise<void>) => Promise<void>) => any[]} body */
    function cardOf(ctx, card, body) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': card }); const s = /** @type {any} */ ({ busy: '', error: '', done: '', format: 'docx' });
      const step = async (busy, fn) => {
        if (s.busy) return;
        s.busy = busy; s.error = ''; s.done = ''; draw();
        try { await fn(); } catch (err) { s.error = String((err && err.message) || err); ctx.shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      };
      function draw() { replace(el, ...body(s, step), s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null, s.done ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-handover-done': '', text: s.done }) : null); }
      draw();
      return { el, s, draw, step };
    }
    function select(label, options, value, attrs, onChange) {
      const el = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs)));
      el.options = options; el.value = value; el.addEventListener('change', () => onChange(el.value));
      return el;
    }
    const formatOf = (s) => select(t('doc.format'), FORMATS, s.format, { 'data-handover-format': '' }, (v) => { s.format = v; });
    /** The document of a built-in template, reviewed and downloaded. @param {any} ctx @param {string} template @param {any} ds @param {any} s @param {string} title @param {any} options */
    async function make(ctx, template, ds, s, title, options) {
      const generate = await D.ensure(['docgen'], () => D.require('docgen/generate'));
      const doc = await D.require('docgen/documents').get(template);
      const ok = await (await D.ensure(['share'], () => D.require('ui/share/review'))).handover(ctx, doc, ds.id, options); if (!ok) return;
      const made = await generate.generate(doc, ds.id, s.format, Object.assign({ filename: title }, ok));
      ctx.services.files.download(made.blob, made.filename);
      s.done = t('doc.created', { name: made.filename }); ctx.shell.log(s.done, 'ok');
    }

    /** The card of a model. @param {any} ctx shell context @param {any} ds @returns {{el: HTMLElement, load: () => Promise<void>}} */
    function descriptionCard(ctx, ds) {
      let versions = /** @type {any[]} */ ([]); let against = ''; let properties = /** @type {Array<{set: string, name: string}>} */ ([]); let own = '';
      const keyOf = (x) => JSON.stringify([x.set || '', x.name]);
      const keep = (step) => (v) => step('case', async () => {
        const at = properties.find((x) => keyOf(x) === v); await D.require('data/datasets').updateMeta(ds.id, { caseProperty: at ? { set: at.set, name: at.name } : null }, { quiet: true, later: true }); own = at ? v : '';
      });
      const card = cardOf(ctx, 'model-description', (s, step) => [
        h('h3', { text: t('modeldesc.card') }), h('p', { class: 'dm-help', text: t('modeldesc.help') }),
        h('div', { class: 'dm-form-grid' },
          versions.length ? select(t('modeldesc.against'), [{ value: '', label: t('modeldesc.against.none') }].concat(versions.map((v, i) => ({ value: String(i), label: v.label }))), against, { 'data-description-against': '' }, (v) => { against = v; }) : null,
          properties.length ? select(t('modeldesc.caseproperty'), [{ value: '', label: t('modeldesc.caseproperty.none') }].concat(properties.map((x) => ({ value: keyOf(x), label: x.set ? `${x.name} (${x.set})` : x.name }))), own, { help: t('modeldesc.caseproperty.help'), 'data-description-case': '' }, keep(step)) : null, formatOf(s)),
        h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('modeldesc.make'), icon: 'file-text', size: 'sm', loading: s.busy === 'make', title: t('modeldesc.make.tip'), 'data-description-make': '',
          onClick: () => step('make', () => make(ctx, 'builtin-modellbeskrivning', ds, s, t('modeldesc.title', { model: ds.name }), { against: against === '' ? null : versions[Number(against)] })) }))]);
      const load = async () => {
        versions = await D.require('data/model-diff').choices(ds.id); card.draw();
        const handle = await D.require('data/datasets').ensureOpen(ds.id); const chosen = handle.meta.caseProperty;
        const got = await (await D.ensure(['docgen'], () => D.require('docgen/model-parts'))).propertiesOf(handle.engine);
        // Asked only when no name is known, or a choice has been made before.
        if (got.known && !chosen) return;
        properties = got.others; own = chosen ? keyOf(chosen) : '';
        if (chosen && !properties.some((x) => keyOf(x) === own)) properties = [{ set: chosen.set || '', name: chosen.name }].concat(properties);
        card.draw();
      };
      load().catch((err) => D.log('handover-cards', err));
      return { el: card.el, load };
    }

    /** The card of a delivery plan, a matrix or an IDS file. @param {any} ctx @param {any} ds @returns {{el: HTMLElement, load: () => Promise<void>}} */
    function requirementsCard(ctx, ds) {
      let gaps = /** @type {string[]} */ ([]); let kind = '';
      const doc = () => D.ensure(['docgen'], () => D.require('docgen/requirements-doc'));
      const makeDocument = (s) => () => make(ctx, 'builtin-kravdokument', ds, s, t('reqdoc.title', { name: ds.name }), {});
      const savePlan = (s) => async () => {
        const plan = D.require('data/delivery-plan'); const table = plan.tableOf((await plan.read(ds.id)).deliveries);
        const meta = await D.require('data/datasets').create({ name: t('deliveryplan.name', { name: ds.name }), description: t('deliveryplan.description', { name: ds.name }), columns: table.columns, rows: table.rows, source: { kind: 'derived', from: [ds.id] } });
        s.done = t('deliveryplan.saved', { name: meta.name }); ctx.shell.log(s.done, 'ok');
        ctx.ui.toast.show(s.done, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { ctx.store.set({ selectedId: meta.id }); ctx.shell.activate('bearbeta'); } } });
      };
      const card = cardOf(ctx, 'requirements-doc', (s, step) => [
        h('h3', { text: t('reqdoc.card') }), h('p', { class: 'dm-help', text: t('reqdoc.help') }),
        gaps.length ? h('ul', { class: 'dm-stack-xs' }, gaps.map((x) => h('li', { class: 'dm-small', 'data-requirements-gap': '', text: x }))) : null,
        h('div', { class: 'dm-form-grid' }, formatOf(s)),
        h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('reqdoc.make'), icon: 'file-text', size: 'sm', loading: s.busy === 'make', title: t('reqdoc.make.tip'), 'data-requirements-make': '', onClick: () => step('make', makeDocument(s)) }),
          kind && kind !== 'plan' ? ctx.ui.button({ label: t('deliveryplan.save'), icon: 'table', size: 'sm', loading: s.busy === 'plan', title: t('deliveryplan.save.tip'), 'data-delivery-plan-save': '', onClick: () => step('plan', savePlan(s)) }) : null)]);
      const load = async () => { const d = await doc(); gaps = await d.gapsOf(ds.id); kind = await D.require('data/delivery-plan').kindOf(ds); card.draw(); };
      load().catch((err) => D.log('handover-cards', err));
      return { el: card.el, load };
    }
    return { descriptionCard, requirementsCard };
  });
})();
