// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny byggnad på platsen (P-29), a panel of the model view's inspector for a model with a map conversion: the person points out the
 * new building's origin on it and the way its X axis runs, by a second point or an angle, and gets a new model of its own (data/ifc-new:
 * project, site, building and a first storey) with the model in view linked to it as its site. The new model's map conversion is the
 * step set_site in its Ändringar (data/model-align), so the building is modelled square to its own axes and stands turned on the map;
 * the point's height is the building's zero. The model in the view is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/site-building', ['ui/base', 'ui/basic', 'data/model-align', 'data/geo', 'ui/bearbeta/place-link'], (base, basic, align, geo, placeLink) => {
    const { h, t, i18n, replace } = base;
    const fmt = (v, digits = 3) => i18n.formatNumber(Number(v), { maximumFractionDigits: digits });
    const { pointOf } = placeLink;
    const textOf = (p) => p.map((v) => String(Math.round(v * 1e4) / 1e4)).join('  ');

    /**
     * @param {{site: {id: string, name: string, folder?: string}, place: () => Promise<any>, view: () => any, open: (id: string, steps: any[]) => void, onDone: () => void}} options
     *   site: the model in the view; place: its placement on the map (data/model-links placementOf); view: the 3D view's handle, null while
     *   another view shows; open: the new model opened with its steps; onDone: the panel closes
     */
    function create(options) {
      const s = { place: /** @type {any} */ (undefined), name: '', at: '', towards: '', by: 'points', turn: '0', picking: '', said: '', error: '', busy: false, gone: false };
      const el = h('div', { class: 'dm-stack-sm', 'data-site-building': '' });
      let release = () => {}; let tool = null; let before = null; let toolIn = null;
      const keys = () => (s.by === 'points' ? ['at', 'towards'] : ['at']);

      function marks() {
        const view = options.view();
        if (!view) return;
        const at = pointOf(s.at); const to = s.by === 'points' ? pointOf(s.towards) : null;
        view.setSketch({ handles: [at, to].filter(Boolean), lines: at && to ? [[at, to]] : [], labels: at ? [{ at, text: s.name.trim() || t('sitebuilding.name.default') }] : [] });
      }
      function pick(key) {
        const view = options.view();
        if (!view) { s.said = t('placelink.3d'); render(); return; }
        s.picking = key; s.said = '';
        if (!tool || toolIn !== view) {
          before = view.tool ? view.tool() : null; toolIn = view;
          tool = {
            click: (x, y) => {
              if (!s.picking) return;
              const hit = view.snapIn3d(x, y);
              if (!hit) { s.said = t('sitebuilding.miss'); render(); return; }
              s[s.picking] = textOf(hit.at);
              const next = keys().find((k) => !pointOf(s[k]));
              if (next) s.picking = next; else stop();
              s.said = '';
              render();
            },
            key: (ev) => { if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); stop(); render(); } },
          };
        }
        view.setTool(tool);
        render();
      }
      function stop() {
        s.picking = ''; s.said = '';
        if (tool && toolIn && (!toolIn.tool || toolIn.tool() === tool)) toolIn.setTool(before);
        tool = null; before = null; toolIn = null;
      }

      /** The new model's place on the map, {place, turn} | {error}, or null while something is missing. */
      function result() {
        const at = pointOf(s.at);
        if (!at || !s.place) return null;
        if (s.by === 'angle') {
          const turn = Number(s.turn.trim().replace(/−/g, '-').replace(',', '.'));
          return s.turn.trim() && Number.isFinite(turn) ? align.align(s.place, { own: [0, 0, 0], other: at, turn }) : null;
        }
        const to = pointOf(s.towards);
        if (!to) return null;
        const length = Math.hypot(to[0] - at[0], to[1] - at[1]);
        return length > 0 ? align.align(s.place, { own: [0, 0, 0], other: at, own2: [length, 0, 0], other2: to }) : { error: 'close' };
      }
      /** The new model, linked to the site, opened with its place as a step. @returns {Promise<string|null>} */
      async function make() {
        const got = /** @type {any} */ (result());
        if (s.busy || !got || got.error) return null;
        const step = align.stepOf(got.place);
        if (!step) { s.error = t('place.err.crs', { crs: got.place.crs }); render(); return null; }
        stop(); s.busy = true; s.error = ''; render();
        try {
          const name = s.name.trim() || t('sitebuilding.name.default');
          const ifcNew = await D.ensure(['model-new'], () => D.require('data/ifc-new'));
          const { dataset } = await ifcNew.create({ name, project: name, building: name });
          if (options.site.folder) await D.require('data/datasets').updateMeta(dataset.id, { folder: options.site.folder });
          await D.require('data/model-links').write(dataset.id, [options.site.id]);
          options.onDone();
          options.open(dataset.id, [{ tool: 'set_site', args: step }]);
          return dataset.id;
        } catch (err) {
          s.error = String((err && err.message) || err); D.log('site-building', err);
          return null;
        } finally { s.busy = false; render(); }
      }

      function field(key) {
        const i = /** @type {any} */ (h('dm-input', { label: t('sitebuilding.' + key), value: s[key], placeholder: 'x  y  z', title: t('placelink.point.tip', { name: options.site.name }), 'data-site-building-point': key }));
        i.addEventListener('change', () => { s[key] = String(i.value || ''); render(); });
        return h('div', { class: 'dm-row' }, h('div', { class: 'dm-grow' }, i),
          basic.button({ label: t('placelink.pick'), icon: 'mouse-pointer-2', 'icon-only': true, size: 'sm', pressed: String(s.picking === key), title: t('placelink.pick.tip', { name: options.site.name }), 'data-site-building-pick': key, onClick: () => { if (s.picking === key) { stop(); render(); } else pick(key); } }));
      }
      function render() {
        if (s.gone) return;
        if (s.place === undefined) { replace(el, h('p', { class: 'dm-help dm-small', text: t('element.edit.loading') })); return; }
        const no = align.refusal(s.place); const got = /** @type {any} */ (no ? null : result());
        const name = /** @type {any} */ (h('dm-input', { label: t('sitebuilding.name'), value: s.name, placeholder: t('sitebuilding.name.default'), 'data-site-building-name': '' }));
        name.addEventListener('change', () => { s.name = String(name.value || ''); marks(); });
        const angle = /** @type {any} */ (h('dm-input', { label: t('placelink.turn'), value: s.turn, inline: '', inputmode: 'decimal', title: t('sitebuilding.turn.tip', { name: options.site.name }), 'data-site-building-turn': '' }));
        angle.addEventListener('change', () => { s.turn = String(angle.value || ''); render(); });
        const p = got && got.place;
        replace(el,
          no ? h('p', { class: 'dm-warn dm-small', 'data-site-building-refused': no, text: t('sitebuilding.err.' + no, { name: options.site.name }) }) : null,
          ...(no ? [] : [
            h('p', { class: 'dm-help dm-small', text: t('sitebuilding.lead', { name: options.site.name }) }), name,
            basic.select(t('placelink.by'), ['points', 'angle'].map((v) => ({ value: v, label: t('placelink.by.' + v) })), s.by, (v) => { stop(); s.by = v; render(); }, { 'data-site-building-by': '' }),
            ...keys().map(field), s.by === 'angle' ? angle : null,
            h('p', { class: 'dm-help dm-xs', role: 'status', 'data-site-building-said': s.picking, text: s.said || (s.picking ? t('sitebuilding.now.' + s.picking) : '') }),
            got && got.error ? h('p', { class: 'dm-warn dm-small', 'data-site-building-result': got.error, text: t('placelink.err.' + got.error, { name: options.site.name }) })
              : p ? h('p', { class: 'dm-small', 'data-site-building-result': 'ok', text: t('sitebuilding.result', { crs: geo.crsText(p.crs) || p.crs, eastings: fmt(p.eastings), northings: fmt(p.northings), height: fmt(p.height), rotation: fmt(p.rotation, 4) }) }) : null]),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-site-building-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t(s.busy ? 'newmodel.creating' : 'sitebuilding.create'), icon: 'building-2', size: 'sm', loading: s.busy, disabled: !p || s.busy ? '' : null, title: t('sitebuilding.create.tip', { name: options.site.name }), 'data-site-building-make': '', onClick: () => { void make(); } }),
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('place.cancel.tip'), 'data-site-building-cancel': '', onClick: options.onDone })));
        marks();
      }
      render();
      options.place().then((place) => {
        s.place = place || null; if (s.gone) return;
        /** What is typed and pointed out waits for the panel's next opening (ui/bearbeta/unsaved). */
        const placed = JSON.stringify(s.place);
        release = D.require('ui/bearbeta/unsaved').attach({ datasetId: options.site.id, key: 'site-building', name: t('sitebuilding.title'), el,
          read: () => (s.name.trim() || s.at.trim() || s.towards.trim() || s.turn !== '0' ? { name: s.name, at: s.at, towards: s.towards, by: s.by, turn: s.turn, placed } : null),
          write: (d) => { Object.assign(s, { name: d.name, at: d.at, towards: d.towards, by: d.by, turn: d.turn }); if (d.placed !== placed) s.said = t('placelink.changed'); } });
        render();
      }, (err) => { s.place = null; s.error = String((err && err.message) || err); render(); });
      return { el, state: s, pick, make, result,
        attach: () => { if (s.gone || s.place === undefined) return; if (s.picking) { const key = s.picking; tool = null; before = null; toolIn = null; pick(key); } else render(); },
        destroy: () => { stop(); s.gone = true; release(); const view = options.view(); if (view) view.setSketch(null); } };
    }
    return { create };
  });
})();
