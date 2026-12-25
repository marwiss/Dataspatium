// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objektets nollpunkt in the inspector while Objekt is shown (P-2707, data/object-origin): how its axes go, which IFC states for some kinds,
 * where the app puts the origin and how far from there it lies. It is only said here, where the object is opened: it is no fault. The person may
 * move it there, or to another place in the shape, after being told what that does (the core's origin_facts); nothing moves in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/object-origin', ['ui/base', 'ui/basic', 'data/object-origin'], (base, basic, origin) => {
    const { h, t, i18n, replace } = base;
    const metres = (/** @type {number} */ v) => t('object.origin.metres', { n: i18n.formatNumber(Math.round(v * 1000) / 1000 + 0) });
    /** The directions as the 3D view's axes name them. */ const SIDES = { front: '−Y', back: '+Y', right: '+X', left: '−X' };
    /** What move_origin would do, in words. @param {any} got the core's facts @param {string} place @param {boolean} pending whether steps that wait are counted in @returns {HTMLElement[]} */
    function told(got, place, pending) {
      if (got.refused) return D.require('ui/bearbeta/type-follow').told(got, pending);
      const p = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { ['data-origin-' + key]: '', text }); const by = new Map(); for (const x of got.kept || []) by.set(x.why, (by.get(x.why) || 0) + 1);
      return [p('to', t('object.origin.move.element', { place })), got.kind === 'type' ? p('count', got.follow ? t('object.origin.move.count', { n: got.follow }) : t('object.origin.move.none')) : null,
        by.size ? p('kept', t('object.origin.move.kept') + ': ' + Array.from(by, ([why, n]) => t('object.origin.move.why.' + why, { n: i18n.formatNumber(n) })).join(', ') + '.') : null, pending ? h('p', { class: 'dm-help dm-small', text: t('object.follow.pending') }) : null].filter(Boolean);
    }
    /** @param {{changed: () => void, see: () => void}} host changed: another place is chosen, so the cross is drawn anew; see: the origin and the object in one picture */
    function create(host) {
      let of = ''; let place = ''; let front = 'front'; let move = /** @type {((to: any) => void)|null} */ (null); let to = /** @type {any} */ (null);
      const said = h('div', { class: 'dm-stack-sm' });
      const select = (/** @type {string} */ key, /** @type {string} */ label, /** @type {(v: string) => void} */ take) => { const el = /** @type {any} */ (h('dm-select', { label: t(label), ['data-origin-' + key]: '' })); el.addEventListener('change', () => { take(String(el.value || '')); host.changed(); }); return el; };
      const where = select('place', 'object.origin.choice', (v) => { place = v; }); const facing = select('front', 'object.origin.front', (v) => { front = v || 'front'; });
      facing.options = Object.entries(SIDES).map(([value, label]) => ({ value, label }));
      const go = basic.button({ label: t('object.origin.move'), icon: 'move', size: 'sm', title: t('object.origin.move.tip'), 'data-origin-move': '', onClick: () => { if (move && to) move(to); } });
      const other = h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('object.origin.choose') }, where, facing); const el = h('div', { class: 'dm-stack-sm', 'data-object-origin': '' }, said);
      const seen = basic.button({ label: t('object.origin.see'), icon: 'maximize', size: 'sm', title: t('object.origin.see.tip'), 'data-origin-see': '', onClick: () => host.see() });
      const nothing = () => { to = null; other.remove(); go.remove(); };
      /**
       * Draws it anew. @param {{id: any, cls: string, box: {min: number[], max: number[]}|null, known: {overall?: number[]|null, axis?: number[]|null, up?: number[]|null}|null, move: ((to: {share: number[], xAxis: number[]|null, place: string}) => void)|null, waiting?: string, far?: boolean}} o
       *   box: its shape's in its own coordinates; known: what the file says of it, null when its placement is not read; move: moves the origin to what is chosen, null where nothing is changed;
       *   waiting: 'shown' when the origin is where steps that wait put it, 'unseen' when they move it and only the preview shows where; far: it lies outside the picture
       * @returns {number[]|null} the place chosen, the app's own at first, null when the origin lies there or none can be told
       */
      function draw(o) {
        move = o.move; if (String(o.id) !== of) { of = String(o.id); place = ''; front = 'front'; where.value = ''; facing.value = 'front'; }
        if (o.far) { if (seen.parentElement !== el) el.append(seen); } else seen.remove();
        if (!o.known) { replace(said, h('p', { class: 'dm-help dm-small', text: t('object.origin.unread') })); el.setAttribute('data-object-origin', ''); nothing(); return null; }
        const x = origin.told(o.cls, o.box, o.known, o.known.up || null); const line = (/** @type {string} */ part, /** @type {string} */ text) => h('p', { class: 'dm-small', ['data-object-origin-' + part]: '', text }); const fixed = x.stated || x.kind === 'drawn';
        const own = t('object.origin.at.' + x.kind); el.setAttribute('data-object-origin', x.kind); const off = !!x.at && !x.on;
        const now = !x.at ? t('object.origin.place', { place: own }) : x.on ? t('object.origin.on', { place: own }) : t('object.origin.now', { d: metres(x.away), place: own, x: metres(x.at[0]), y: metres(x.at[1]), z: metres(x.at[2]) });
        replace(said, line('now', now), o.waiting ? line('waiting', t('object.origin.waiting.' + o.waiting)) : null, x.sure ? null : line('unsure', t('object.origin.unsure')), x.kind === 'drawn' || (off && fixed) ? line('fixed', t('object.origin.fixed.' + x.kind)) : null,
          x.kind === 'drawn' ? null : line('axes', t(x.stated ? 'object.origin.stated' : 'object.origin.proposed', { text: t('object.origin.axes.' + (x.stated ? x.kind : 'free')) })),
          x.leans >= 0.05 ? line('leans', t('object.origin.leans', { n: i18n.formatNumber(Math.round(x.leans * 10) / 10) })) : null,
          h('p', { class: 'dm-help dm-small', text: t('object.origin.help') }));
        if (fixed || !move || !o.box) { nothing(); return off ? x.at : null; }
        const list = [{ value: '', label: t('object.origin.choice.own', { place: own }) }].concat(Object.keys(origin.SHARES).filter((k) => k !== x.kind).map((k) => ({ value: k, label: t('object.origin.at.' + k) })));
        if (JSON.stringify(list) !== JSON.stringify(where.options)) { where.options = list; where.value = place; }
        const share = origin.shareOf(place || x.kind, front); const at = origin.pointOf(o.box, share); const there = Math.hypot(...at) <= origin.ON;
        to = there && front === 'front' ? null : { share, xAxis: origin.FRONTS[front], place: t('object.origin.at.' + (place || x.kind)) };
        if (other.parentElement !== el) el.append(other); if (to) el.append(go); else go.remove(); go.setAttribute('label', t(place || front !== 'front' ? 'object.origin.move.other' : 'object.origin.move'));
        return there ? null : at;
      }
      return { el, draw };
    }
    return { create, told };
  });
})();
