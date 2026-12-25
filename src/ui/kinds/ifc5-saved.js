// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Save a model as an IFC5 graph (P-809, data/ifcx-from-model, tier Experimentell): in Analysera's tool Modellen som graf, what the
 * graph will not have is counted and said before the button is pressed (`create`); in Hantera the graph's card says which model, file
 * and version it was saved from, and the same list (`card`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/ifc5-saved', ['ui/base', 'ui/basic', 'ui/i18n', 'platform/tier'], (base, basic, i18n, tier) => {
    const { h, replace } = base; const t = (k, p) => i18n.t(k, p); const n = (v) => i18n.formatNumber(Number(v) || 0);
    const TOOL = 'model:ifcx';
    const MOST = 6;
    /** A loss in words, with its classes. @param {{key: string, n: number, classes: Array<[string, number]>}} x */
    const line = (x) => t('ifc5save.lost.' + x.key, { n: n(x.n) }) + ` (${x.classes.slice(0, MOST).map(([c, k]) => `${c} ${n(k)}`).join(', ')}${x.classes.length > MOST ? ' …' : ''})`;
    /** What does not follow, a line each under why: the format, the app or the file. @param {any[]} lost @param {boolean} [titled] */
    const list = (lost, titled = true) => h('div', { class: 'dm-stack-sm', 'data-ifc5-lost': String(lost.length) },
      titled || !lost.length ? h('strong', { class: 'dm-small', text: t(lost.length ? 'ifc5save.lost.title' : 'ifc5save.lost.none') }) : null,
      ['form', 'app', 'file'].map((why) => [why, lost.filter((x) => (x.why || 'app') === why)]).filter((x) => x[1].length).map(([why, some]) => h('div', { 'data-ifc5-why': why },
        h('div', { class: 'dm-small', text: t('ifc5save.why.' + why) }), h('ul', { class: 'dm-small' }, some.map((x) => h('li', { 'data-ifc5-loss': x.key, text: line(x) }))))),
      h('p', { class: 'dm-help dm-xs', text: t('ifc5save.lost.uncounted') }));

    /** @param {any} ctx @param {any} ds a model dataset @returns {HTMLElement|null} */
    function create(ctx, ds) {
      if (!tier.shows('import:ifcx')) return null;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-ifc5-save': ds.id });
      const st = { about: /** @type {any} */ (null), busy: false, step: '', error: '', done: /** @type {any} */ (null) };
      const tool = () => D.ensure(['ifcx'], () => D.require('data/ifcx-from-model'));
      const fail = (err) => { st.error = String((err && err.message) || err); };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.done = null; draw();
        try {
          const got = await (await tool()).save(ds.id, { onProgress: (words) => { st.step = words; draw(); } });
          st.done = got;
          ctx.shell.log(t('ifc5save.done', { name: got.meta.name, kept: n(got.kept), objects: n(got.objects) }), 'ok');
        } catch (err) { fail(err); }
        st.busy = false; draw();
      }
      function draw() {
        replace(el,
          h('h3', { text: t('ifc5save.title') }),
          h('p', { class: 'dm-help', text: t('ifc5save.help') }),
          st.about ? list(st.about.lost) : st.error ? null : h('p', { class: 'dm-help dm-small', text: t('ifc5save.step.count') }),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('ifc5save.run'), icon: 'layers', size: 'sm', loading: st.busy, disabled: !st.about, title: t('ifc5save.run.tip'), 'data-ifc5-run': '', onClick: run }),
            st.done ? basic.button({ label: t('ifc5save.open'), icon: 'share-2', size: 'sm', title: t('ifc5save.open.tip'), 'data-ifc5-open': '', onClick: () => { D.require('data/open-in').open(ctx, st.done.meta.id); } }) : null),
          st.busy ? h('dm-progress', { indeterminate: true, label: st.step }) : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-ifc5-error': '', text: st.error }) : null,
          st.done ? h('p', { class: 'dm-small', 'data-ifc5-done': '', text: `${t('ifc5save.done', { name: st.done.meta.name, kept: n(st.done.kept), objects: n(st.done.objects) })} ${t('ifc5save.measured', { n: n(st.done.measured) })}` }) : null);
      }
      draw();
      tool().then((x) => x.losses(ds.id)).then((about) => { st.about = about; }).catch(fail).finally(draw);
      return el;
    }

    /** What an IFC5 graph saved from a model came from. @param {any} ds @returns {HTMLElement|null} */
    function card(ds) {
      const s = ds && ds.source;
      if (!s || s.tool !== TOOL) return null;
      const kv = /** @type {any} */ (h('dm-kv'));
      const version = [s.version ? t('ifc5save.version.here', { n: n(s.version) }) : '', s.serverVersion ? t('ifc5save.version.server', { n: String(s.serverVersion) }) : ''].filter(Boolean).join(', ');
      kv.items = [
        { label: t('ifc5save.from'), value: s.name },
        { label: t('ifc5save.file'), value: `${s.fileName}${s.schema ? ` (${s.schema})` : ''}` },
        version ? { label: t('ifc5save.version'), value: version } : null,
        { label: t('ifc5save.sum'), value: String(s.sha256 || '').slice(0, 12) },
        { label: t('ifc5save.saved'), value: i18n.formatDateTime(s.savedAt) },
        { label: t('ifc5save.guids'), value: t('ifc5save.guids.value', { kept: n(s.kept), objects: n(s.objects) }) },
      ].filter(Boolean);
      return h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'ifc5-saved' }, h('h3', { text: t('ifc5save.card') }), kv, h('details', { class: 'dm-more' }, h('summary', { text: t('ifc5save.lost.title') }), list(s.lost || [], false)));
    }
    return { create, card, line };
  });
})();
