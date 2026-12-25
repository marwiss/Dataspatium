// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the element chosen in the model view can be put right with, as buttons under Ändra in the inspector: the walls fitted to a roof or a slab
 * that no longer end at it are fitted again (P-964, data/wall-fits), and a room that walls divide is divided, or joined with those that no wall parts it from (P-937,
 * data/room-parts). Read from the storeys' plans of the model as it stands, so that it also serves what was
 * changed in an earlier version. A press lays one step in Ändringar; nothing happens without it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/chosen-offers', ['ui/base', 'ui/basic', 'data/wall-fits', 'data/room-parts'], (base, basic, wallFits, roomParts) => {
    const { h, t, i18n } = base;
    /** The classes the plans are read for. */
    const ASKS = /^Ifc(Roof|Slab|SlabStandardCase|Space)$/i;
    /** @param {any} type */
    const asks = (type) => ASKS.test(String(type || ''));
    /**
     * @param {{id: any, type: string}} element @param {any[]} plans every storey's plan @param {any[]} ops the change set's steps
     * @param {(tool: string, args: any) => any} add @returns {HTMLElement|null}
     */
    function part(element, plans, ops, add) {
      if (/^IfcSpace$/i.test(String(element.type || ''))) return room(element, plans, ops, add);
      const x = asks(element.type) ? wallFits.targetOf(plans, element.id) : null; const names = (/** @type {any} */ id) => [x.to, x.guid, ...x.parts].some((y) => y && String(y) === String(id));
      if (!x || ops.some((op) => op.tool === 'extend_walls' && names(op.to))) return null;
      const walls = wallFits.misfits(plans, x); const n = walls.length; if (!n) return null;
      return h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.refit', { n }), icon: 'arrow-up', size: 'sm', title: t('model.refit.tip'), 'data-model-refit': String(n),
        onClick: () => add('extend_walls', { ids: walls.map((/** @type {any} */ w) => w.id), to: x.to }) }));
    }
    /** Dela rummet or Slå ihop rummen of the room chosen. @param {any} element @param {any[]} plans @param {any[]} ops @param {(tool: string, args: any) => any} add */
    function room(element, plans, ops, add) {
      const plan = plans.find((p) => (p.outlines || []).some((/** @type {any} */ o) => String(o.id) === String(element.id))); if (!plan) return null;
      const { split, join } = roomParts.ofRoom(plan, element.id); if (!split && !join) return null;
      const guids = new Map(plan.outlines.map((/** @type {any} */ o) => [String(o.guid), String(o.id)])); const taken = new Set(ops.filter((op) => ['split_space', 'join_spaces', 'delete_elements'].includes(op.tool)).flatMap((op) => [].concat(op.ids || [], op.id === undefined ? [] : op.id)).map((id) => guids.get(String(id)) || String(id)));
      if ((split ? [split.id] : join.ids).some((/** @type {any} */ id) => taken.has(String(id)))) return null;
      const said = split ? t('model.rooms.split', { n: i18n.formatNumber(split.n) }) : t('model.rooms.join', { rooms: join.names.map((/** @type {string} */ n, /** @type {number} */ i) => n || '#' + join.ids[i]).join(', ') });
      return h('div', { class: 'dm-stack-xs', 'data-model-room-offer': split ? 'split' : 'join' }, h('p', { class: 'dm-small', text: said }), h('div', { class: 'dm-row-wrap' },
        basic.button({ label: t(split ? 'changes.rooms.split.do' : 'changes.rooms.join.do'), icon: split ? 'scissors' : 'combine', size: 'sm', title: t(split ? 'changes.rooms.split.tip' : 'changes.rooms.join.tip'), 'data-model-room-offer-take': '',
          onClick: () => add(split ? 'split_space' : 'join_spaces', split ? { id: split.id, rooms: null } : { ids: join.ids }) })));
    }
    return { asks, part };
  });
})();
