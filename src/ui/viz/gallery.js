// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Gallery of saved charts in a view's frame: cards with thumbnails, and in the tool row a "panel" mode that renders every Vega and
 * D3 chart live in a grid (the simple dashboard); the number of columns is in the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/gallery', ['ui/base', 'ui/basic', 'ui/icons', 'viz/render', 'platform/text', 'ui/view-bar'], (base, basic, icons, render, text, viewBar) => {
    const { h, t, i18n, replace } = base;

    /**
     * @param {{charts: any[], onOpen: Function, onExport: Function, onDelete: Function, first?: (after?: boolean) => any, action?: () => any, chosen?: () => any, suggestions?: (ds: any) => Promise<HTMLElement[]|null>}} options first the button of an empty gallery (after: it stands after suggestions), action the head's, chosen the dataset that is chosen, suggestions the charts that fit it
     */
    function create(options) {
      let columns = 2; let live = false;
      const handles = []; let drawn = Promise.resolve();
      const badge = h('dm-badge', { text: '' });
      const body = h('div', { class: 'dm-view-body' });
      const actions = h('div', { class: 'dm-toolbar dm-view-actions' });
      const liveBtn = viewBar.tool({ label: t('viz.gallery.live'), icon: 'layout-grid', title: t('viz.gallery.live.hint'), pressed: 'false', 'data-gallery-live': '', onClick: () => { live = !live; render_(); } });
      const el = viewBar.frame({ attrs: { 'data-viz-gallery': '' }, head: viewBar.head({ icon: 'chart-column', title: t('viz.gallery'), badges: [badge], actions }), body, bar: viewBar.create({ label: t('viz.gallery.tools'), lead: [liveBtn] }) });
      function destroy() { for (const hd of handles) { try { hd.finalize(); } catch (_e) { /* ignore */ } } handles.length = 0; }

      function card(chart) {
        const picture = h('div', { class: 'dm-gallery-body' });
        const thumb = text.imageSource(chart.thumbnail);
        if (live && !D.require('viz/code-charts').isCode(chart.kind)) {
          const holder = h('div', { class: 'dm-chart-preview' });
          picture.appendChild(holder);
          // A type the tier hides says so in plain words (viz/render), not as an error.
          render.renderInto(chart, holder, { width: undefined }).then((hd) => handles.push(hd)).catch((err) => replace(holder, h('p', { class: render.isNotice(err) ? 'dm-help dm-small' : 'dm-error dm-small', text: String((err && err.message) || err) })));
        } else if (thumb) {
          picture.appendChild(h('img', { class: 'dm-gallery-thumb', src: thumb, alt: chart.name }));
        } else {
          const stand = h('div', { class: 'dm-gallery-thumb dm-gallery-placeholder' }, icons.icon(chart.kind === 'r' ? 'terminal' : chart.kind === 'python' ? 'code' : 'chart-column', 32));
          picture.appendChild(stand);
          // A chart saved from another mode has no picture yet: it is drawn here, one card at a time; a code chart waits to be run.
          if (!D.require('viz/code-charts').isCode(chart.kind)) {
            drawn = drawn.then(async () => {
              if (!stand.isConnected) return;
              const url = text.imageSource(await render.thumbnail(chart));
              if (!url) return;
              chart.thumbnail = url;
              if (stand.isConnected) stand.replaceWith(h('img', { class: 'dm-gallery-thumb', src: url, alt: chart.name }));
            }).catch((err) => D.log('gallery', err));
          }
        }
        return h('article', { class: 'dm-gallery-card dm-card' },
          h('div', { class: 'dm-gallery-head' },
            h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-truncate', title: chart.name, text: chart.name }), h('span', { class: 'dm-help dm-truncate', text: [chart.datasetName, i18n.formatDateTime(chart.updatedAt)].filter(Boolean).join(' · ') })),
            h('dm-badge', { text: t('viz.kind.badge.' + chart.kind) })),
          picture,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.chart.open'), label: t('viz.gallery.open'), icon: 'pencil', size: 'sm', onClick: () => options.onOpen(chart) }),
            basic.button({ title: t('tip.chart.export'), label: t('viz.export'), icon: 'file-output', size: 'sm', onClick: () => options.onExport(chart) }),
            basic.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, onClick: () => options.onDelete(chart) })));
      }

      function render_() {
        destroy(); saying = ''; turn++;
        badge.textContent = String(options.charts.length); act();
        liveBtn.setAttribute('pressed', String(live));
        if (options.charts.length) replace(body, h('div', { class: 'dm-gallery', style: { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } }, options.charts.map(card))); else empty();
      }
      /** An empty gallery asks for a dataset only when none is chosen (P-3152). */
      const emptyText = () => { const ds = options.chosen ? options.chosen() : null; return ds ? t('viz.gallery.empty.chosen', { name: ds.name }) : t('viz.gallery.empty'); };
      let saying = ''; let turn = 0; let of = /** @type {any} */ (null);
      function empty() { saying = emptyText(); replace(body, h('dm-empty-state', { icon: 'chart-column', heading: t('viz.gallery'), text: saying }, options.first ? options.first() : null));
        // The charts that fit the chosen dataset stand here at once, so that one is a press away (F868 a, X1).
        const mine = ++turn; const ds = options.chosen ? options.chosen() : null; of = ds && ds.id; if (!ds || !options.suggestions) return;
        options.suggestions(ds).then((found) => { if (found && mine === turn) replace(body, h('div', { class: 'dm-stack', 'data-viz-suggested': '' }, h('p', { class: 'dm-help', text: saying }), ...found, h('h4', { text: t('viz.suggest.own') }), h('div', {}, options.first ? options.first(true) : null))); }).catch((err) => D.log('gallery', err));
      }
      /** What follows the chosen dataset: the head's one main action (`options.action`), or none, and the words of an empty gallery. */
      function act() { replace(actions, options.action ? options.action() : null); const ds = options.chosen ? options.chosen() : null; if (saying && !options.charts.length && (emptyText() !== saying || (ds && ds.id) !== of)) empty(); }
      /** The inspector's one part: how many cards stand beside each other. @returns {Array<{id: string, content: any}>} */
      function inspector() {
        const cols = /** @type {any} */ (h('dm-select', { label: t('viz.gallery.columns'), 'data-gallery-columns': '' }));
        cols.options = [1, 2, 3].map((n) => ({ value: String(n), label: String(n) }));
        cols.value = String(columns);
        cols.addEventListener('change', () => { columns = Number(cols.value); render_(); });
        return [{ id: 'gallery', content: cols }];
      }
      render_();
      return { el, render: render_, act, destroy, inspector, update(charts) { options.charts = charts; render_(); } };
    }
    return { create };
  });
})();
