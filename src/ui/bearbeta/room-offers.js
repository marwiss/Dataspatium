// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela rummet and Slå ihop rummen under the steps in Ändringar (P-906): when a wall drawn or moved divides a room, or a wall deleted leaves two
 * rooms without one between them, the person is asked, and the button lays the step (split_space, join_spaces) last in the change set.
 * Nothing happens to the rooms without it. data/room-parts finds them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/room-offers', ['ui/base', 'ui/basic', 'data/room-parts'], (base, basic, roomParts) => {
    const { h, t, i18n } = base;
    /**
     * @param {{plans: () => {of: (storey: string) => any, all: any[]}|null, add: (name: string, args: any) => any, taken?: () => number}} options plans: the storeys'
     *   plans, null while they are being read; taken: how many of the steps those plans have already
     * @returns {(ops: any[]) => HTMLElement|null}
     */
    function create(options) {
      const known = new Map();
      return (ops) => {
        if (!(ops || []).length) { known.clear(); return null; }
        const plans = options.plans();
        const list = plans ? roomParts.offers(ops, plans.of, plans.all, known, options.taken ? options.taken() : 0) : [];
        if (!list.length) return null;
        const row = (x) => {
          const split = x.kind === 'split';
          const said = split ? t('changes.rooms.split', { room: x.name || '#' + x.id, n: i18n.formatNumber(x.n) }) : t('changes.rooms.join', { rooms: x.names.map((n, i) => n || '#' + x.ids[i]).join(', ') });
          return h('div', { class: 'dm-stack-xs', role: 'status', 'data-room-offer': x.kind }, h('p', { class: 'dm-small', text: said }),
            h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(split ? 'changes.rooms.split.do' : 'changes.rooms.join.do'), icon: split ? 'scissors' : 'combine', size: 'sm', title: t(split ? 'changes.rooms.split.tip' : 'changes.rooms.join.tip'), 'data-room-offer-take': '',
              onClick: () => options.add(split ? 'split_space' : 'join_spaces', split ? { id: x.id, rooms: null } : { ids: x.ids }) })));
        };
        return h('div', { class: 'dm-stack-sm', 'data-room-offers': String(list.length) }, ...list.map(row));
      };
    }
    return { create };
  });
})();
