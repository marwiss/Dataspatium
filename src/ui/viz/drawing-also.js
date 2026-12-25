// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *På samma blad* in a drawing's form (P-496; ui/viz/drawing-form): what lies beside the drawing on its sheet. Another of the model's
 * drawings is moved here and back to a sheet of its own; a 3D view is seen from a chosen corner; the overview map has its scale and
 * a button that fetches it, the only thing here that contacts the net, after the consent for background maps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-also', ['ui/base', 'ui/basic', 'data/model-drawings'], (base, basic, drawings) => {
    const { h, t, i18n } = base;
    const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));

    /**
     * The section's content. `form` is ui/viz/drawing-parts' with titleOf(d) a drawing's name, `join(other)` moves a drawing of the
     * definition to this sheet, `part(other)` gives one a sheet of its own, `edit(other)` makes one the drawing that is edited and
     * `fetchMap(scale)` → the overview map's picture or null.
     * @param {any} d @param {any} form @returns {any[]}
     */
    function content(d, form) {
      const also = d.also || []; const full = also.length >= drawings.MOST_ALSO;
      const set = (list) => { if (list.length) d.also = list; else { delete d.also; delete d.slot; } form.changed(); form.render(); };
      const others = form.all().filter((x) => x !== d && x.kind !== 'schedule' && also.length + drawings.onSheet(x).length <= drawings.MOST_ALSO);
      const pick = others.length ? basic.select(t('drawing.also.add'), [{ value: '', label: t('drawing.also.add.pick') }].concat(others.map((x) => ({ value: String(form.all().indexOf(x)), label: form.titleOf(x) }))), '',
        (v) => { const x = v === '' ? null : form.all()[Number(v)]; if (x) form.join(x); }, { help: t('drawing.also.add.help'), 'data-drawing-also-add': '' }) : null;
      const remove = (x, i) => small({ label: t('drawing.also.remove', { name: nameOf(x) }), icon: 'x', 'icon-only': true, variant: 'ghost', title: t(drawings.isDrawing(x) ? 'drawing.also.part' : 'drawing.also.remove', { name: nameOf(x) }), 'data-drawing-also-remove': String(i),
        onClick: () => { if (drawings.isDrawing(x)) form.part(x); else set(also.filter((y) => y !== x)); } });
      const nameOf = (x) => (x.kind === 'view3d' ? t('drawing.also.view3d') : x.kind === 'map' ? t('drawing.also.map') : form.titleOf(x));
      const row = (x, i) => {
        const own = [];
        if (x.kind === 'view3d') own.push(form.select(t('drawing.also.from'), drawings.CORNERS.map((c) => ({ value: c, label: t('drawing.also.from.' + c) })), x.from, (v) => { x.from = v; }, { inline: '', 'data-drawing-also-from': '' }));
        else if (x.kind === 'map') {
          own.push(form.select(t('drawing.form.scale'), drawings.MAP_SCALES.map((s) => ({ value: String(s), label: `1:${i18n.formatNumber(s)}` })), String(x.scale), (v) => { x.scale = Number(v); }, { inline: '', 'data-drawing-also-scale': '' }),
            small({ label: t('drawing.also.map.fetch'), icon: 'download', title: t('drawing.also.map.fetch.hint'), 'data-drawing-also-fetch': '',
              onClick: async (ev) => {
                const btn = ev && ev.currentTarget; if (btn) btn.loading = true;
                try { const got = await form.fetchMap(x.scale); if (got) { x.picture = got; form.changed(); } else form.say(t('drawing.also.map.nothing')); } catch (err) { form.say(String((err && err.message) || err)); } finally { if (btn) btn.loading = false; }
              } }));
        } else own.push(small({ label: t('drawing.also.edit', { name: nameOf(x) }), icon: 'pencil', 'icon-only': true, variant: 'ghost', title: t('drawing.also.edit', { name: nameOf(x) }), 'data-drawing-also-edit': String(i), onClick: () => form.edit(x) }));
        return h('li', { class: 'dm-stack-xs', 'data-drawing-also-row': x.kind }, h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow', text: nameOf(x) }), drawings.isDrawing(x) ? own : null, remove(x, i)), drawings.isDrawing(x) ? null : h('div', { class: 'dm-row-wrap' }, own));
      };
      /** One more on the sheet. Its button is off when the sheet takes no other like it: the focus then goes to the new row (P-1327). */
      const add = (x) => (/** @type {any} */ ev) => {
        const side = ev && ev.currentTarget ? ev.currentTarget.closest('[data-drawing-also-buttons]').parentElement : null;
        set(also.concat([x]));
        if (x.kind !== 'map' && also.length + 1 < drawings.MOST_ALSO) return;
        const rows = (side && side.isConnected ? side : document).querySelectorAll(`[data-drawing-also-row="${x.kind}"]`); const own = rows.length ? rows[rows.length - 1].querySelector('select') : null;
        if (own) own.focus({ preventScroll: true });
      };
      return [h('p', { class: 'dm-help dm-xs', text: t('drawing.also.about') }), full ? null : pick,
        h('div', { class: 'dm-row-wrap', 'data-drawing-also-buttons': '' },
          small({ label: t('drawing.also.view3d'), icon: 'box', disabled: full, title: t('drawing.also.view3d.hint'), 'data-drawing-also-view3d': '', onClick: add({ kind: 'view3d', from: 'sw' }) }),
          small({ label: t('drawing.also.map'), icon: 'map', disabled: full || also.some((x) => x.kind === 'map'), title: t('drawing.also.map.hint'), 'data-drawing-also-map': '', onClick: add({ kind: 'map', scale: drawings.MAP_SCALE }) })),
        also.length ? h('ul', { class: 'dm-drawing-rows' }, also.map(row)) : null].filter(Boolean);
    }
    return { content };
  });
})();
