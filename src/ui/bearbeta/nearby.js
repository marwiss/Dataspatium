// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Markera närliggande (P-441): marks the elements shown in the 3D view that lie within a distance of the marked ones, the linked
 * models' too. The distance is that between the elements' boxes, as a server's spatial layer has it (bbox_min and bbox_max), read
 * from the drawn model, so that it works without a server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/nearby', ['ui/base', 'ui/basic', 'ui/overlays', 'platform/turns'], (base, basic, overlays, turns) => {
    const { h, t, i18n } = base;
    /** Where a search starts, in metres. */
    const START = '0,5';
    /** Room for the drawn coordinates' rounding (32 bits), in metres, so that parts that touch are 0 m apart. */
    const TOUCH = 0.002;

    /** @param {{min: number[], max: number[]}} a @param {{min: number[], max: number[]}} b @returns {number} the distance between two boxes, 0 where they meet */
    function apart(a, b) {
      let sum = 0;
      for (let k = 0; k < 3; k++) { const gap = Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k], 0); sum += gap * gap; }
      return Math.sqrt(sum);
    }
    /**
     * The elements within a distance of the marked ones, the nearest first, without the marked themselves. Counted in turns, since every
     * element shown is measured against every one marked.
     * @param {Map<number, {min: number[], max: number[]}>} boxes @param {number[]} marked @param {number} within metres
     * @param {number[]} shown those that show in the view @returns {Promise<number[]>}
     */
    async function near(boxes, marked, within, shown) {
      const turn = turns.pace(); const own = new Set(marked); const from = marked.map((id) => boxes.get(id)).filter(Boolean); const out = [];
      for (const id of from.length ? shown : []) {
        const box = own.has(id) ? null : boxes.get(id);
        if (!box) continue;
        let best = Infinity;
        for (let i = 0; i < from.length && best; i++) {
          if ((i & 255) === 0 && turn.due()) await turn.rest();
          best = Math.min(best, apart(/** @type {any} */ (from[i]), box));
        }
        if (best <= within + TOUCH) out.push({ id, best });
      }
      return out.sort((a, b) => a.best - b.best).map((x) => x.id);
    }

    /**
     * The row under the list of the marked. @param {{distance?: string, turn?: number}} st where the distance typed is kept between drawings, and which search is the latest
     * @param {{marked: () => number[], boxes: () => Map<number, any>|null, shown: () => number[], mark: (ids: number[]) => any}} o
     */
    function row(st, o) {
      const input = /** @type {any} */ (h('dm-input', { label: t('model.nearby.within'), value: st.distance || START, inline: '', inputmode: 'decimal', title: t('model.nearby.within.tip'), 'data-model-nearby-within': '' }));
      input.addEventListener('change', () => { st.distance = String(input.value || ''); });
      const run = async () => {
        const raw = String(input.value || '').trim(); const within = Number(raw.replace(',', '.'));
        if (!raw || !(within >= 0)) { overlays.toast.show(t('model.nearby.bad'), { kind: 'warn' }); return null; }
        st.distance = raw;
        const boxes = o.boxes(); const marked = o.marked();
        const mine = st.turn = (st.turn || 0) + 1;
        const found = boxes ? await near(boxes, marked, within, o.shown()) : [];
        // Another search, another choice or a view drawn anew meanwhile: the answer is about something else.
        if (mine !== st.turn || o.boxes() !== boxes || o.marked().join() !== marked.join()) return null;
        const said = { n: found.length, distance: i18n.formatNumber(within) };
        overlays.toast.show(t(found.length ? 'model.nearby.done' : 'model.nearby.none', said), { kind: found.length ? 'ok' : 'info' });
        return found.length ? o.mark(found.concat(marked)) : null;
      };
      return h('div', { class: 'dm-row-wrap', 'data-model-nearby': '' }, input,
        basic.button({ label: t('model.nearby.run'), icon: 'mouse-pointer-2', size: 'sm', variant: 'ghost', title: t('model.nearby.run.tip'), 'data-model-nearby-run': '', onClick: run }));
    }
    return { apart, near, row };
  });
})();
