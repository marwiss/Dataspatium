// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Byggdelar ur volym, a tool of ui/bearbeta/form-tools (P-128): a simple volume clicked (an existing building, one of a site model or
 * of a volume study) is read (data/volume-parts) and shown with its size, its roof and the number of storeys it has room for; with
 * the thicknesses given it becomes a building of its own with storeys, outer walls, slabs and a roof, all as one change in
 * Ändringar that is undone as one. The volume can go in the same change.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/volume-tool', ['ui/base', 'data/volume-parts'], (base, parts) => {
    const { h, t, i18n } = base;
    const basic = D.require('ui/basic');
    const key = (k) => 'model.edit.volumeparts.' + k;
    const fmt = (v) => i18n.formatNumber(v, { maximumFractionDigits: 1 });

    /** @param {{s: any, addAll?: (list: any[]) => boolean, volume?: (id: any) => Promise<ArrayLike<number>|null>, buildingTaken?: (name: string) => string, textField?: Function, num: Function, render: () => void, letGo: (view: any) => void}} kit form-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { name: '', storeys: 1, wall: 0.3, slab: 0.25, roof: 0.3, remove: true, volume: /** @type {any} */ (null), id: /** @type {any} */ (null), reading: false };
      /** The volume a click chose, read from the model. @param {any} view @param {any} id */
      async function click(view, id) {
        s.picked = id; s.group = [id];
        if (view.select) view.select([id]);
        st.volume = null; st.id = id; s.error = ''; st.reading = true;
        kit.render();
        try {
          const tris = kit.volume && Number.isInteger(id) ? await kit.volume(id) : null;
          if (String(st.id) !== String(id)) return;
          if (!tris) throw new Error(t(key('err.read')));
          st.volume = parts.volumeOf(tris);
          st.storeys = parts.storeysFor(st.volume);
        } catch (err) { if (String(st.id) === String(id)) s.error = String((err && /** @type {any} */ (err).message) || err); }
        if (String(st.id) === String(id)) { st.reading = false; kit.render(); }
      }
      function run(view) {
        s.error = '';
        try {
          const taken = kit.buildingTaken && st.name.trim() ? kit.buildingTaken(st.name) : ''; if (taken) throw new Error(taken);
          const steps = parts.stepsOf(st.volume, { name: st.name, storeys: st.storeys, wall: st.wall, slab: st.slab, roof: st.roof,
            names: { storey: (n) => t(key('storey'), { n }), wall: t(key('wall.name')), slab: t('model.edit.tool.slab'), roof: t('model.edit.tool.roof') } });
          if (st.remove) steps.push({ tool: 'delete_elements', args: { ids: [st.id], confirm: true } });
          if (kit.addAll && kit.addAll(steps)) { st.volume = null; st.id = null; st.name = ''; kit.letGo(view); }
        } catch (err) { s.error = String((err && /** @type {any} */ (err).message) || err); }
        kit.render();
      }
      const chosen = () => !!st.volume && s.picked !== null && String(st.id) === String(s.picked);
      /** The tool's options once a volume is read. @param {any} view @returns {any[]} */
      function fields(view) {
        if (!chosen()) return [];
        const v = st.volume;
        const attr = (k) => ({ title: t(key(k + '.tip')), 'data-model-tools-form': 'volumeparts.' + k });
        const num = (k) => kit.num(t(key(k)), st[k], attr(k), (x) => { st[k] = x; });
        const storeys = kit.num(t(key('storeys')), st.storeys, Object.assign({}, attr('storeys'), { step: '1' }), (x) => { st.storeys = Math.max(1, Math.round(x)); kit.render(); });
        const remove = /** @type {any} */ (h('dm-switch', Object.assign({ label: t(key('remove')) }, attr('remove'))));
        remove.checked = st.remove;
        remove.addEventListener('change', () => { st.remove = !!remove.checked; });
        return [
          h('span', { class: 'dm-help dm-xs', 'data-model-tools-volume': v.roof.shape, text: t(key('facts'), { height: fmt(v.top - v.base), corners: v.outline.length, roof: t(key('roof.' + v.roof.shape)) }) }),
          kit.textField ? kit.textField(t('model.edit.building.name'), st, 'name', attr('name')) : null,
          storeys, num('wall'), num('slab'), num('roof'), remove,
          basic.button({ label: t(key('run')), icon: 'check', size: 'sm', title: t(key('run.tip')), 'data-model-tools-form': 'volumeparts.run', onClick: () => run(view) })];
      }
      const step = () => key(chosen() ? 'set' : st.reading ? 'reading' : 'pick');
      return { state: st, click, run, fields, step, choices: () => (chosen() ? [t(key('roof.' + st.volume.roof.shape))] : []) };
    }
    return { create };
  });
})();
