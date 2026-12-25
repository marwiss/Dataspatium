// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of Platsmodell ur kartan (P-27), a part of its form (ui/datasets/site-from-map): the terrain on or off, and for each
 * layer beside it (data/site-parts KINDS) the dataset of the workspace it is taken from, those named as it first, or none. A
 * building's height and a road's width are asked for when their layer is chosen, for the features whose source says nothing; the
 * heights can be estimated from a point cloud of the workspace (data/site-heights). Trees are also taken from a raster of tree
 * heights or a dense point cloud (data/site-trees), and then at most as many as the form says. Where the workspace has no dataset with places, a line says
 * where they are fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/site-parts-form', ['ui/base', 'ui/basic', 'data/site-parts', 'data/site-layers', 'data/site-heights', 'data/site-trees', 'data/site-plan-lines'], (base, basic, siteParts, siteLayers, siteHeights, siteTrees, sitePlan) => {
    const { h, t, i18n, replace } = base;
    const fmt = (v) => i18n.formatNumber(Number(v), { maximumFractionDigits: 1 });
    /** @param {{datasets: () => any[], onChange?: () => void}} options */
    function create(options) {
      const s = { terrain: true, picked: /** @type {Record<string, string>} */ ({}), height: siteParts.DEFAULTS.height, width: siteParts.DEFAULTS.width, most: siteParts.DEFAULTS.most, heights: '', clouds: /** @type {any[]} */ ([]), rasters: /** @type {any[]} */ ([]), plans: /** @type {any[]} */ ([]), list: /** @type {Array<{id: string, name: string}>|null} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t('sitemodel.layers'), 'data-site-parts': '' });
      let seq = 0; let read = '';
      const changed = () => { render(); if (options.onChange) options.onChange(); };
      /** The datasets offered, read again when the workspace's have changed. */
      function refresh() {
        const all = options.datasets() || [];
        const key = all.map((d) => d.id + ':' + d.updatedAt).join('|');
        if (s.list && key === read) return;
        read = key; const my = ++seq;
        siteLayers.candidatesIn(all).then((list) => {
          if (my !== seq) return;
          s.list = list;
          s.clouds = all.filter(siteHeights.usable);
          s.rasters = all.filter(siteTrees.usable);
          s.plans = all.filter(sitePlan.usable).map((d) => ({ id: d.id, name: sitePlan.labelOf(d) }));
          if (!s.clouds.some((d) => d.id === s.heights)) s.heights = '';
          for (const k of Object.keys(s.picked)) if (!offer(k).some((d) => d.id === s.picked[k])) delete s.picked[k];
          render();
        });
      }
      /** The datasets a layer can be taken from: those with places, for trees the rasters of heights and the point clouds too, and for the plan the plans. @param {string} kind */
      const offer = (kind) => (kind === 'plan' ? s.plans : (s.list || []).concat(kind === 'trees' ? s.rasters : []));
      function number(kind, key, min, max) {
        const field = /** @type {any} */ (h('dm-input', { label: t('sitemodel.layer.' + kind + '.' + key), type: 'number', value: String(s[key]), min: String(min), max: String(max), step: key === 'most' ? '1' : '0.5', inline: '', ['data-site-parts-' + key]: '' }));
        field.title = t('sitemodel.layer.' + kind + '.' + key + '.tip');
        field.addEventListener('change', () => { const v = Number(String(field.value).replace(',', '.')); if (v >= min && v <= max) s[key] = key === 'most' ? Math.round(v) : v; else field.value = String(s[key]); });
        return field;
      }
      /** Whether the trees are taken from a raster of heights or a point cloud. */
      const raster = () => s.rasters.some((d) => d.id === s.picked.trees);
      function render() {
        const any = !!(s.list && (s.list.length || s.rasters.length || s.plans.length));
        const terrain = /** @type {any} */ (h('dm-switch', { label: t('sitemodel.layer.terrain'), title: t('sitemodel.layer.terrain.tip'), 'data-site-parts-terrain': '' }));
        terrain.checked = s.terrain;
        terrain.addEventListener('change', () => { s.terrain = !!terrain.checked; changed(); });
        const rows = !any ? [] : siteParts.KINDS.filter((kind) => offer(kind).length).map((kind) => {
          const list = offer(kind);
          const named = (d) => siteParts.kindsOf(d.name).includes(kind);
          const offered = list.filter(named).concat(list.filter((d) => !named(d)));
          return h('div', { class: 'dm-row-wrap' },
            basic.select(t('sitemodel.layer.' + kind), [{ value: '', label: t('sitemodel.layer.none') }].concat(offered.map((d) => ({ value: d.id, label: d.name }))), s.picked[kind] || '',
              (v) => { if (v) s.picked[kind] = v; else delete s.picked[kind]; changed(); }, { inline: '', title: t('sitemodel.layer.' + kind + '.tip'), 'data-site-parts-layer': kind }),
            s.picked.buildings && kind === 'buildings' ? number(kind, 'height', 1, 100) : null,
            s.picked.buildings && kind === 'buildings' && s.clouds.length ? basic.select(t('sitemodel.laser'), [{ value: '', label: t('sitemodel.laser.none') }].concat(s.clouds.map((d) => ({ value: d.id, label: d.name }))), s.heights,
              (v) => { s.heights = v; changed(); }, { inline: '', title: t('sitemodel.laser.tip'), 'data-site-parts-laser': '' }) : null,
            s.picked.roads && kind === 'roads' ? number(kind, 'width', 1, 50) : null,
            kind === 'trees' && raster() ? number(kind, 'most', 1, 2000) : null);
        });
        replace(el, terrain, ...rows, s.list && !any ? h('p', { class: 'dm-help dm-xs', 'data-site-parts-none': '', text: t('sitemodel.layers.none') }) : null);
      }
      render();
      return {
        el, state: s, refresh,
        /** The layers chosen, each with its dataset. */
        layers: () => siteParts.KINDS.filter((k) => s.picked[k]).map((kind) => Object.assign({ kind, id: s.picked[kind] }, kind === 'buildings' && s.heights ? { heights: s.heights } : {}, kind === 'trees' && raster() ? { most: s.most } : {})),
      };
    }
    /**
     * What came of the layers, in words: how many of each, and how many were left out.
     * @param {Array<{kind: string, count: number, left: number, truncated: boolean, estimated?: number, without?: number, tops?: boolean, unmasked?: boolean}>} layers
     */
    function said(layers) {
      return layers.map((l) => {
        const more = l.tops ? t('sitemodel.trees.said') + (l.unmasked ? ' ' + t('sitemodel.trees.unmasked') : '') : l.estimated === undefined ? '' : t(l.without ? 'sitemodel.laser.some' : 'sitemodel.laser.all', { n: fmt(l.estimated), without: fmt(l.without) });
        return count(l) + (more ? ` (${more})` : '');
      }).join(' · ');
    }
    const count = (l) => t(l.left || l.truncated ? 'sitemodel.layer.some' : 'sitemodel.layer.all', { layer: t('sitemodel.layer.' + l.kind), n: fmt(l.count), left: fmt(l.left) });
    return { create, said };
  });
})();
