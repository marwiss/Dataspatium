// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a linked point cloud, splats or another mesh lies in the model (P-436), a dialog opened from Länkade modeller: which way is up
 * in it, its scale, its turn and how far it is moved, over where its own coordinates put it. Splats made from photos have neither
 * metres nor north of their own, so the size is said as it becomes, and *Ställ i modellens mitt* stands them on the model's lowest
 * level. The place is kept with the model as the links are (data/model-links `linkPlaces`), never in either file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/link-place', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-links'], (base, basic, overlays, links) => {
    const { h, t, i18n } = base;
    const number = (v) => { const s = String(v === undefined || v === null ? '' : v).trim().replace(/−/g, '-').replace(',', '.'); return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN; };
    /**
     * @param {{name: string, place: any, base: number[]|null, box: {min: number[], max: number[]}, host: {min: number[], max: number[]}}} o
     *   place: as kept, or null; base: the matrix its own coordinates give (Y up); box: its extent in the view's axes before that;
     *   host: the model's extent in its own coordinates
     * @returns {Promise<any>} the place, null for none, undefined when cancelled
     */
    async function open(o) {
      const s = Object.assign({}, links.NO_PLACE, o.place || {});
      const size = h('p', { class: 'dm-help dm-small', role: 'status', 'data-link-place-size': '' });
      const fields = {};
      const read = () => { const p = { up: s.up }; for (const k of ['x', 'y', 'z', 'turn', 'scale']) p[k] = number(fields[k].value); return p; };
      const whole = (p) => ['x', 'y', 'z', 'turn', 'scale'].every((k) => Number.isFinite(p[k])) && p.scale > 0;
      const say = () => {
        const p = read(); if (!whole(p)) { size.textContent = t('linkplace.wrong'); return false; }
        const b = links.boxPlaced(o.box, o.base, p); const n = (k) => i18n.formatNumber(Math.round((b.max[k] - b.min[k]) * 100) / 100);
        size.textContent = t('linkplace.size', { x: n(0), y: n(1), z: n(2) });
        return true;
      };
      const field = (k, label, tip) => {
        const el = fields[k] = /** @type {any} */ (h('dm-input', { label: t(label), value: String(Math.round(s[k] * 1e6) / 1e6).replace('.', i18n.formatNumber(0.5).replace(/\d/g, '')), title: tip ? t(tip) : null, inputmode: 'decimal', 'data-link-place': k }));
        el.addEventListener('input', say);
        return el;
      };
      const up = /** @type {any} */ (h('dm-select', { label: t('linkplace.up'), title: t('linkplace.up.tip'), 'data-link-place': 'up' }));
      up.options = links.UPS.map((v) => ({ value: v, label: t('linkplace.up.' + (v || 'read')) })); up.value = s.up;
      up.addEventListener('change', () => { s.up = up.value; say(); });
      const middle = basic.button({ label: t('linkplace.middle'), icon: 'circle-dot', size: 'sm', title: t('linkplace.middle.tip'), 'data-link-place-middle': '', onClick: () => {
        const p = read(); if (!whole(p)) return;
        const b = links.boxPlaced(o.box, o.base, Object.assign({}, p, { x: 0, y: 0, z: 0 }));
        const to = [0, 1].map((k) => (o.host.min[k] + o.host.max[k] - b.min[k] - b.max[k]) / 2).concat(o.host.min[2] - b.min[2]);
        ['x', 'y', 'z'].forEach((k, i) => { fields[k].value = i18n.formatNumber(Math.round(to[i] * 1000) / 1000, { useGrouping: false, maximumFractionDigits: 3 }); });
        say();
      } });
      const body = h('div', { class: 'dm-stack-sm', 'data-link-place-dialog': '' }, h('p', { class: 'dm-help dm-small', text: t('linkplace.help') }), up, field('scale', 'linkplace.scale', 'linkplace.scale.tip'), field('turn', 'linkplace.turn', 'linkplace.turn.tip'),
        field('x', 'linkplace.x'), field('y', 'linkplace.y'), field('z', 'linkplace.z'), h('div', { class: 'dm-row-wrap' }, middle), size);
      say();
      const got = await overlays.dialog.open({ title: t('linkplace.title', { name: o.name }), body, actions: [{ label: t('common.cancel'), value: undefined }, { label: t('linkplace.reset'), value: 'none', title: t('linkplace.reset.tip') },
        { label: t('common.save'), variant: 'primary', primary: true, value: 'save', check: say }] });
      if (got === 'none') return null;
      return got === 'save' ? read() : undefined;
    }
    return { open };
  });
})();
