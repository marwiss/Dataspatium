// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The question when a BCF file has topics that a dataset here has already (data/bcf-merge, P-2548): what is new, changed and unchanged, and
 * whether it is taken into that dataset or becomes one of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/bcf-arrival', ['ui/base', 'ui/basic', 'ui/overlays', 'data/bcf-merge'], (base, basic, overlays, merge) => {
    const { h, t, i18n, replace } = base;
    const NAMED = 5;
    const n = i18n.formatNumber;

    /** What a changed topic gets, in words. @param {any} x a topic of data/bcf-merge `plan` */
    const what = (x) => i18n.listOf(x.fields.concat(x.clashes).map((f) => merge.labelOf(f).toLowerCase()).concat(x.pictures ? [t('bcf.merge.pictures', { n: x.pictures })] : [], x.comments ? [t('bcf.merge.comments', { n: x.comments })] : []));
    /** @param {any} p of data/bcf-merge `plan` @returns {HTMLElement[]} */
    function summary(p) {
      const list = (key, items, text) => h('li', { 'data-bcf-merge-count': `${key}:${items.length}` }, t('bcf.merge.' + key, { n: n(items.length) }),
        items.length && text ? h('ul', null, items.slice(0, NAMED).map((x) => h('li', { text: text(x) })), items.length > NAMED ? h('li', { text: t('list.more', { n: n(items.length - NAMED) }) }) : null) : null);
      const nothing = !p.fresh.length && !p.changed.length;
      return /** @type {HTMLElement[]} */ ([
        h('ul', null, list('new', p.fresh, (x) => x.title), list('changed', p.changed, (x) => `${x.title}: ${what(x)}`), list('same', p.same, null)),
        nothing ? h('p', { text: t('bcf.merge.nothing', { name: p.meta.name }) }) : null,
        p.clashes.length ? h('p', { class: 'dm-warn dm-small', 'data-bcf-merge-clashes': String(p.clashes.length), text: t('bcf.merge.clashes', { n: n(p.clashes.length) }) }) : null,
        p.gone ? h('p', { class: 'dm-help', text: t('bcf.merge.gone', { n: n(p.gone) }) }) : null,
        nothing ? null : h('p', { class: 'dm-help', text: t('bcf.merge.stays') }),
      ].filter(Boolean));
    }

    /**
     * Ask, and take the file in when the person chooses the dataset that has it.
     * @param {Array<{meta: any, shared: number}>} found of data/bcf-merge `find` @param {any} read of data/bcf-xml `read`
     * @returns {Promise<any|null>} the dataset it was taken into; null: it is to be a dataset of its own. Throws when the person said neither.
     */
    async function ask(found, read) {
      let p = await merge.plan(found[0].meta, read);
      const body = h('div', { class: 'dm-stack-sm' }); let turn = 0;
      const draw = () => replace(body, ...summary(p));
      draw();
      const pick = found.length > 1 ? basic.select(t('bcf.merge.into'), found.map((x) => ({ value: x.meta.id, label: x.meta.name })), found[0].meta.id, async (id) => {
        const mine = ++turn; const next = await merge.plan((found.find((x) => x.meta.id === id) || found[0]).meta, read);
        if (mine === turn) { p = next; draw(); }
      }, { 'data-bcf-merge-into': '' }) : null;
      const go = await overlays.dialog.open({ title: t('bcf.merge.title'),
        body: h('div', { class: 'dm-stack', 'data-bcf-merge': '' }, h('p', { text: t('bcf.merge.text', { name: found[0].meta.name, n: n(found[0].shared) }) }), pick, body),
        actions: [{ label: t('common.cancel'), value: null }, { label: t('bcf.merge.own'), title: t('bcf.merge.own.tip'), value: 'own' }, { label: t('bcf.merge.go'), title: t('bcf.merge.go.tip'), value: 'into', variant: 'primary', primary: true }] });
      if (go === 'own') return null;
      if (go !== 'into') throw new Error(t('bcf.merge.cancelled'));
      const chosen = /** @type {any} */ (pick); const id = chosen && (chosen.value || (chosen.querySelector('select') || {}).value);
      if (id && id !== p.meta.id) p = await merge.plan(found.find((x) => x.meta.id === id).meta, read);
      const meta = await merge.apply(p);
      const said = t('bcf.merge.done', { name: meta.name, added: n(p.fresh.length), changed: n(p.changed.length), same: n(p.same.length) });
      overlays.toast.show(said, { kind: 'ok' }); if (D.shell) D.shell.log(said, 'ok');
      return meta;
    }
    return { ask };
  });
})();
