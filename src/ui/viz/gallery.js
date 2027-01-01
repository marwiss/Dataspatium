// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Gallery of saved charts in a view's frame: cards with thumbnails, each opened by a press, and in the tool row a "panel" mode that
 * renders every Vega and D3 chart live in a grid (the simple dashboard); as many stand beside each other as the width has room for (V6).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/gallery', ['ui/base', 'ui/icons', 'viz/render', 'platform/text', 'ui/view-bar'], (base, icons, render, text, viewBar) => {
    const { h, t, i18n, replace } = base;

    /**
     * @param {{charts: any[], onOpen: Function, onExport: Function, onDelete: Function, first?: (after?: boolean) => any, action?: () => any, chosen?: () => any, suggestions?: (ds: any) => Promise<HTMLElement[]|null>}} options first the button of an empty gallery (after: it stands after suggestions), action the head's, chosen the dataset that is chosen, suggestions the charts that fit it
     */
    function create(options) {
      let live = false;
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
        // A press anywhere on the card opens the chart, by the keys its name; what is done with it more seldom is in its menu (V6).
        const more = t('dash.item.more', { name: chart.name }); const menu = /** @type {any} */ (h('dm-menu-button', { label: more, title: more, icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-gallery-more': '' }));
        menu.items = () => [{ id: 'export', label: t('viz.export'), icon: 'file-output', onSelect: () => options.onExport(chart) }, { id: 'delete', label: t('common.delete'), icon: 'trash-2', onSelect: () => options.onDelete(chart) }];
        let from = /** @type {number[]|null} */ (null);
        const press = (/** @type {MouseEvent} */ ev) => {
          // A live chart that was dragged, or a link in it, is not a press on the card.
          const dragged = from && Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) > 5; from = null;
          if (!dragged && !ev.defaultPrevented && !/** @type {Element} */ (ev.target).closest('dm-menu-button, a, input, select, textarea')) options.onOpen(chart);
        };
        return h('article', { class: 'dm-gallery-card dm-card', 'data-gallery-card': chart.id, onpointerdown: (/** @type {PointerEvent} */ ev) => { from = [ev.clientX, ev.clientY]; }, onclick: press },
          h('div', { class: 'dm-gallery-head' },
            h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-row' }, h('button', { type: 'button', class: 'dm-link dm-truncate dm-dash-open', title: chart.name, 'data-gallery-open': '', text: chart.name })), h('span', { class: 'dm-help dm-truncate', text: [chart.datasetName, i18n.formatDateTime(chart.updatedAt)].filter(Boolean).join(' · ') })),
            menu, h('dm-badge', { text: t('viz.kind.badge.' + chart.kind) })),
          picture);
      }

      function render_() {
        destroy(); saying = ''; turn++;
        badge.textContent = String(options.charts.length); act();
        liveBtn.setAttribute('pressed', String(live));
        if (options.charts.length) replace(body, h('div', { class: 'dm-gallery' }, options.charts.map(card))); else empty();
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
      render_();
      return { el, render: render_, act, destroy, update(charts) { options.charts = charts; render_(); } };
    }
    return { create };
  });
})();
