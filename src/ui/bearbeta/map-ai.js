// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Fråga AI for a map layer or a table with places (P-537), the last section of the map view's and the layers view's inspector (P-3194)
 * (ui/bearbeta/map-view, ui/bearbeta/layers-view): the plan's AI panel (ui/bearbeta/plan-ai) with the map's own tools
 * (ai/map-tools), its change set (data/map-changeset) and words. Fråga reads the layer and marks the features the answer rests on;
 * Ändra fills a change set that is listed, tried on a copy and drawn over the map (new green, changed yellow, removed red and
 * dashed) before the person approves it as one step of the dataset's log. The panel's scripts are loaded when it is opened. A
 * raster and the other collections have no features to change, and no panel here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/map-ai', ['ui/base', 'data/kinds', 'data/datasets', 'platform/tier', 'ui/bearbeta/inspector-sections'], (base, kinds, datasets, tier, inspector) => {
    const { t } = base;
    /** The words that are the map's own; the others are the plan's panel's. */
    const OWN = /^(title|hint|placeholder|mode|mark|preview\.hint|approve|approved|reject|confirm|undo)/;

    /**
     * @param {any} ctx shell context
     * @param {{dataset: () => any, handle: () => any, chosen: () => {id: any, feature?: any}|null, overlays?: any, busy?: () => boolean, second?: () => boolean, inspector: () => void, changed: (fresh: any) => void}} host
     *   the view: its dataset and map (viz/ol-map's handle), the row chosen on it, the datasets over it (ui/viz/map-overlays), whether
     *   a tool works, the inspector drawn again, and the view drawn again with the dataset as it now is
     */
    function create(ctx, host) {
      let ai = /** @type {any} */ (null); let forId = ''; let drawn = /** @type {any[]} */ ([]); let marks = /** @type {any} */ (null); let gone = false;
      const shown = () => { const ds = host.dataset(); return !!ds && (ds.kind === 'layers' || !kinds.isCollection(ds)) && tier.shows('ai.panel'); };
      const lift = (list) => { for (const m of list) { try { m.remove(); } catch (_e) { /* the map was drawn again */ } } };
      /** The map as the panel draws on it: the change set's shapes by their kind, and the view fitted to them. */
      const canvas = {
        get el() { return host.handle().el; },
        drawShapes(features, styleOf) {
          lift(drawn); drawn = [];
          const hd = host.handle(); if (!hd) return null;
          for (const kind of ['changed', 'added', 'deleted']) {
            const own = features.filter((f) => f.properties.kind === kind); if (!own.length) continue;
            const s = styleOf(own[0]);
            drawn.push(hd.mark(own.map((f) => f.geometry), { color: s.color, width: s.weight, fillOpacity: s.fillOpacity, dash: s.dashArray ? s.dashArray.split(' ').map(Number) : undefined }));
          }
          return drawn;
        },
        fitShapes() {
          const hd = host.handle(); if (!hd) return;
          const box = hd.ol.extent.createEmpty();
          for (const m of drawn) if (m.extent) hd.ol.extent.extend(box, m.extent);
          if (!hd.ol.extent.isEmpty(box)) hd.fitExtent(box, { pad: 0.3, maxZoom: 18 });
        },
      };
      /** The features an answer rests on, marked in the accent colour and in view. */
      async function pick(ids) {
        const ds = host.dataset(); const places = ds ? await D.require('ai/map-tools').placesOf(ds.id, ids) : []; const hd = host.handle();
        if (marks) lift([marks]);
        marks = hd && places.length ? hd.mark(places, {}) : null;
        if (marks && marks.extent) hd.fitExtent(marks.extent, { pad: 0.3, maxZoom: 18 });
      }
      const sources = () => (host.overlays ? host.overlays.shown.map((id) => host.overlays.features(id)).filter(Boolean) : []);
      /** The feature chosen on another dataset over the map, with its ref for copying its shape. */
      function overlayFeature() {
        const sel = host.overlays ? host.overlays.selected : null;
        return sel && sel.row && sel.entry ? { ref: `${sel.entry.id}#${sel.row._rowid}`, dataset: sel.entry.name, name: sel.entry.label ? sel.row[sel.entry.label] : null } : null;
      }
      const close = () => { if (ai) { ai.destroy(); ai = null; } };
      /** @param {string} [mode] @param {string} [brief] @param {boolean} [asked] by the person, now: it is brought into sight */
      function open(mode = 'ask', brief = '', asked = false) {
        return D.ensure(['ai'], () => {
          const ds = host.dataset();
          if (gone || !ds || !shown()) return;
          close(); forId = ds.id;
          const tools = D.require('ai/map-tools'); const changes = D.require('data/map-changeset');
          ai = D.require('ui/bearbeta/plan-ai').create(ctx, {
            datasetId: ds.id, sources, mode, brief, second: host.second, toDraw: (/** @type {string} */ m, /** @type {string} */ question) => { if (m === 'ask' || !host.toRita) return false; return host.toRita({ keys: { openMapAi: { datasetId: ds.id, mode: m, brief: question } } }); }, map: () => (host.handle() ? canvas : null),
            view: () => Object.assign({ id: null }, host.chosen(), { feature: overlayFeature() }),
            pick: (ids) => { pick(ids).catch((err) => D.log('map-ai', err)); },
            onApproved: () => { datasets.get(ds.id).then((fresh) => { if (fresh && !gone && host.dataset() && host.dataset().id === fresh.id) host.changed(fresh); }).catch((err) => D.log('map-ai', err)); },
            adapter: { tools, changes, modes: ['ask', 'change'], op: changes.OP, name: 'map-ai', key: (k) => (OWN.test(k) ? 'map.ai.' : 'plan.ai.') + k, shapes: tools.shapesOf, removals: tools.removals },
          });
          host.inspector(); if (asked && ai) inspector.follow(ai.el);
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The section for the inspector's sections (ui/pane-sections), or null. */
      function section() {
        if (!shown()) return null;
        const st = ai ? ai.state : null;
        return { id: 'ai', content: inspector.ai({ view: 'map', shown: !!ai, panel: ai ? ai.el : null, working: !!(host.busy && host.busy()), held: !!(st && (st.busy || st.previewing || st.approving || st.changeset.steps.length || st.preview)),
          toggleAttr: 'data-map-ai-toggle', heading: t('map.ai.button'), tip: t('map.ai.button.hint'), onOpen: () => open('ask', '', true), onClose: () => { close(); host.inspector(); } }) };
      }
      /** The view shows a dataset: another's panel is closed, and one left unfolded opens again. */
      function rendered() {
        const ds = host.dataset();
        if (ai && (!ds || ds.id !== forId)) close();
        // The mode chosen in Bearbeta's panel, where the layer is only looked at, is Rita's (P-1068).
        const asked = ctx.store.get().openMapAi;
        if (asked && ds && asked.datasetId === ds.id) { ctx.store.set({ openMapAi: null }); if (shown()) { open(asked.mode, asked.brief, true).catch(() => {}); return; } }
        if (!ai && shown()) inspector.remembered('map').then((was) => { if (was && !ai && !gone && host.dataset() === ds) open(); }).catch(() => {});
      }
      /** The map was drawn again: the marks went with the old one, and the preview goes on the new. */
      function mapDrawn() { drawn = []; marks = null; if (ai) ai.mapDrawn(); }
      function destroy() { gone = true; close(); }
      return { section, rendered, mapDrawn, destroy, open, pick, get panel() { return ai; } };
    }
    return { create };
  });
})();
