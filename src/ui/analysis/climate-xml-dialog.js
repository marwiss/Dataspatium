// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Spara som XML* in Klimatdeklaration (P-2544): says how many of the fields of Boverket's file the model and the person have given, what is
 * left out and why, and saves the file (analysis/climate-xml) to the person's own computer once the review has seen its texts. The person reads
 * it into Boverket's e-service; the app sends nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/climate-xml-dialog', ['ui/base', 'analysis/climate-xml'], (base, xml) => {
    const { h, t, i18n } = base;
    /**
     * @param {any} ctx @param {{name: string, built: any, open: number}} o `built` climate-xml build, `open` how many open points the basis has
     * @returns {Promise<''|'fill'|'saved'>} 'fill' when the person goes to the details instead
     */
    async function open(ctx, o) {
      const { ui, shell } = ctx; const b = o.built; const n = i18n.formatNumber;
      const list = (/** @type {string} */ mark, /** @type {string[]} */ items) => h('ul', { class: 'dm-stack-xs', ['data-climate-xml-' + mark]: String(items.length) }, items.map((x) => h('li', { class: 'dm-small', text: x })));
      const body = h('div', { class: 'dm-stack', 'data-climate-xml': String(b.written) }, h('p', { text: t('climate.xml.written', { n: n(b.written), of: n(xml.COUNT) }) }), h('p', { class: 'dm-help dm-small', text: t('climate.xml.help') }),
        b.left.length ? [h('strong', { class: 'dm-small', text: t('climate.xml.left') }), list('left', b.left.map((/** @type {any} */ x) => `${x.label}: ${x.why}`))] : null,
        b.notes.length ? [h('strong', { class: 'dm-small', text: t('climate.xml.notes') }), list('notes', b.notes)] : null,
        b.uplift ? h('div', { class: 'dm-stack-xs', 'data-climate-xml-uplift': String(b.uplift.total) }, h('strong', { class: 'dm-small', text: t('climate.xml.uplift') }), h('p', { class: 'dm-small', text: t('climate.xml.uplift.is', { total: n(b.uplift.total), products: n(b.uplift.products), coverage: n(b.uplift.coverage) }) }), h('p', { class: 'dm-help dm-small', text: t('climate.xml.uplift.why', { more: n(b.uplift.more) }) })) : null,
        b.empty.length ? h('p', { class: 'dm-help dm-small', 'data-climate-xml-empty': String(b.empty.length), text: t('climate.xml.empty', { list: b.empty.join(', ') }) }) : null,
        h('p', { class: 'dm-help dm-small', text: t('climate.xml.byhand') }), o.open ? h('p', { class: 'dm-help dm-small', text: t('climate.xml.open', { n: n(o.open) }) }) : null);
      const got = await ui.dialog.open({ title: t('climate.xml.title'), size: 'md', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('climate.xml.fill'), value: 'fill' }].concat(b.written ? [/** @type {any} */ ({ label: t('climate.xml.save'), variant: 'primary', primary: true, value: 'save' })] : []) });
      if (got === 'fill') return 'fill'; if (got !== 'save') return '';
      const review = await D.ensure(['share'], () => D.require('ui/share/review')); const ok = await review.issue(ctx, { texts: xml.textsOf(b.values), file: t('climate.xml.file'), project: o.name }); if (!ok) return '';
      const file = xml.write(Object.assign({}, b.values, ok.texts)); const wrong = xml.check(file); if (wrong.length) throw new Error(t('climate.xml.wrong', { list: wrong.join(', ') }));
      const name = ctx.services.files.safeName(t('climate.xml.filename', { name: o.name }), 'xml'); ctx.services.files.download(new Blob([file], { type: 'application/xml' }), name);
      const said = t('climate.xml.saved', { name }); shell.log(said, 'ok'); ui.toast.show(said, { kind: 'ok' }); return 'saved';
    }
    return { open };
  });
})();
