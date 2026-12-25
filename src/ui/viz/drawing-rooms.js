// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rummets väggar in the drawings' form (P-911): a room of the model is chosen, and the walls of it that are to be drawn from inside
 * (viz/model-sheets interiorsOf); they come as a new sheet with them side by side, or more sheets when they are more than one holds.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-rooms', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-drawings'], (base, basic, overlays, drawings) => {
    const { h, t, i18n, replace } = base;

    /** The walls chosen as sheets, each with as many as it holds. @param {any[]} list drawings @returns {any[]} */
    function sheetsOf(list) {
      const out = []; const each = drawings.MOST_ALSO + 1;
      for (let i = 0; i < list.length; i += each) { const [first, ...rest] = list.slice(i, i + each).map((d) => JSON.parse(JSON.stringify(d))); out.push(rest.length ? Object.assign(first, { also: rest }) : first); }
      return out;
    }
    /** Asks which room and which of its walls. @param {any[]} rooms interiorsOf's @returns {Promise<any[]>} the sheets, none when it was let go of */
    async function ask(rooms) {
      let room = rooms[0]; let off = new Set(); const walls = h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t('drawing.inside.walls') });
      const render = () => replace(walls, room.walls.map((w, i) => h('label', { class: 'dm-check' },
        h('input', { type: 'checkbox', checked: off.has(i) ? null : true, 'data-drawing-room-wall': String(i), onchange: (ev) => { if (ev.target.checked) off.delete(i); else off.add(i); } }),
        h('span', { text: t('drawing.inside.wall', { name: w.name, length: i18n.formatNumber(w.length, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }) }))));
      render();
      const body = h('div', { class: 'dm-stack-sm' },
        basic.select(t('drawing.inside.room'), rooms.map((r, i) => ({ value: String(i), label: r.storey ? `${r.name}, ${r.storey}` : r.name })), '0', (v) => { room = rooms[Number(v)]; off = new Set(); render(); }, { 'data-drawing-room': '' }),
        walls, h('p', { class: 'dm-help dm-xs', text: t('drawing.inside.about') }));
      const ok = await overlays.dialog.open({ title: t('drawing.inside.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('drawing.inside.add'), variant: 'primary', value: true }] });
      return ok === true ? sheetsOf(room.walls.filter((_w, i) => !off.has(i)).map((w) => w.drawing)) : [];
    }
    /**
     * The button that asks and adds. @param {{rooms: () => Promise<any[]>, add: (sheets: any[]) => void, say: (text: string) => void}} form
     * @returns {HTMLElement}
     */
    function button(form) {
      const el = /** @type {any} */ (basic.button({ label: t('drawing.inside.title'), icon: 'plus', size: 'sm', title: t('drawing.inside.tip'), 'data-drawing-rooms': '',
        onClick: async () => {
          el.loading = true;
          try {
            const rooms = await form.rooms(); el.loading = false;
            if (!rooms.length) { form.say(t('drawing.inside.none')); return; }
            const sheets = await ask(rooms); if (sheets.length) form.add(sheets);
          } catch (err) { form.say(String((err && err.message) || err)); } finally { el.loading = false; }
        } }));
      return el;
    }
    return { button, sheetsOf };
  });
})();
