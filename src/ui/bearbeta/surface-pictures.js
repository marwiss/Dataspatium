// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The pictures on a model's surfaces in the inspector of its 3D view (data/model-surfaces): each picture the file has or names, with
 * how many elements show it. A picture that is a file and did not come with the model is asked for, and drawn once the person has
 * pointed it out; the app never fetches it from the address in the file. A picture is taken off its elements as steps of a change
 * set (the core's set_surface_texture), so the orthophoto saved on a terrain can go again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/surface-pictures', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-surfaces', 'platform/files'], (base, basic, overlays, surfaces, files) => {
    const { h, t, i18n } = base;
    /**
     * Keeps the files the person pointed out with the model: those the file names, or, when one picture alone is missing, the one
     * file chosen, whatever it is called. @param {string} id the dataset @param {string[]} missing @param {File[]} list
     * @returns {Promise<number>} how many were kept
     */
    async function take(id, missing, list) {
      const pictures = list.filter((x) => surfaces.isPicture(x.name));
      let rows = (await surfaces.kept(pictures)).filter((r) => missing.includes(r.name));
      if (!rows.length && pictures.length === 1 && missing.length === 1) rows = (await surfaces.kept(pictures)).map((r) => Object.assign(r, { name: missing[0] }));
      return rows.length ? surfaces.keep(id, rows) : 0;
    }
    /**
     * The elements a picture is taken off now, those left for the next change set, and how many wait already.
     * @param {number[]} ids @param {any[]} ops the change set's steps @param {number} most the steps a change set holds (ai/write-tools MAX_OPS) @returns {{now: number[], left: number, waiting: number}}
     */
    function round(ids, ops, most) {
      const waits = new Set(ops.filter((op) => op.tool === 'set_surface_texture' && op.remove).map((op) => String(op.id)));
      const rest = ids.filter((id) => !waits.has(String(id))); const now = rest.slice(0, Math.max(0, most - ops.length));
      return { now, left: rest.length - now.length, waiting: ids.length - rest.length };
    }
    /** The steps that take a picture off the elements that show it. @param {number[]} ids */
    const stepsOff = (ids) => ids.map((id) => ({ tool: 'set_surface_texture', args: { id, image: null, extent: null, coordinates: null, repeat: null, remove: true } }));

    /**
     * The section's content, or null for a model without pictures.
     * @param {{id: string, surfaces: any, editable: boolean, ops?: () => any[], addAll: (steps: any[]) => any, redraw: () => Promise<any>, pick?: Function}} o
     */
    function part(o) {
      const told = o.surfaces;
      if (!told || !(told.pictures.length || told.unread)) return null;
      const missing = Array.from(new Set(told.pictures.filter((p) => !p.found).map((p) => p.name)));
      const rows = told.pictures.map((p) => h('div', { class: 'dm-row-wrap', 'data-model-picture': p.name, 'data-found': String(p.found) },
        h('span', { class: 'dm-grow dm-truncate', text: `${p.name || t('model.pictures.inside')} (${t('model.pictures.elements', { n: p.ids.length })})` }),
        o.editable ? basic.button({ label: t('model.pictures.off'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.pictures.off.tip'), 'data-model-picture-off': p.name,
          onClick: async (ev) => {
            const button = ev && ev.currentTarget; if (button) button.disabled = true;
            await D.ensure(['ai']);
            const r = round(p.ids, o.ops ? o.ops() : [], D.require('ai/write-tools').MAX_OPS);
            const out = r.now.length ? (await o.addAll(stepsOff(r.now))) || {} : {};
            const said = { n: i18n.formatNumber(r.now.length), left: i18n.formatNumber(r.left) };
            if (out.refused) overlays.toast.show(String(out.refused.error), { kind: 'warn' });
            else if (r.left) overlays.toast.show(t(r.now.length ? 'model.pictures.off.part' : 'model.pictures.off.full', said), { kind: 'warn' });
            else if (!r.now.length) overlays.toast.show(t('model.pictures.off.waiting'), { kind: 'info' });
            if (button) button.disabled = false;
          } }) : null));
      return h('div', { class: 'dm-stack-xs', 'data-model-pictures': '' }, h('h4', { text: t('model.pictures') }),
        ...rows,
        missing.length ? h('p', { class: 'dm-help dm-small', 'data-model-pictures-missing': '', text: t('model.pictures.missing', { names: i18n.listOf(missing) }) }) : null,
        missing.length ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.pictures.point'), icon: 'image', size: 'sm', title: t('model.pictures.point.tip'), 'data-model-pictures-point': '',
          onClick: async () => {
            const list = await (o.pick || files.pick)({ accept: '.png,.jpg,.jpeg,.webp,.gif,.bmp', multiple: true });
            if (!list.length) return;
            const n = await take(o.id, missing, list);
            if (n) await o.redraw(); else overlays.toast.show(t('model.pictures.none', { names: i18n.listOf(missing) }), { kind: 'warn' });
          } })) : null,
        told.unread ? h('p', { class: 'dm-help dm-xs', 'data-model-pictures-unread': '', text: t('model.pictures.unread', { n: i18n.formatNumber(told.unread) }) }) : null);
    }
    return { part, take, stepsOff, round };
  });
})();
