// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall moved with what is joined to it (G17), for Flytta, Ändpunkter, the handles in plan and the distance to the wall beside: the
 * steps data/wall-follow gives are one change, and the person can have the wall chosen go alone. The choice holds until it is changed.
 * A pipe, a duct or a cable goes with what its ports connect it to in the same way, which the core does (follow, catalogue 1.72.0) and
 * its report tells of: fittings and valves go along, and the segments beyond them get longer or shorter. Vrid does the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/wall-moves', ['ui/base', 'ui/basic', 'data/wall-follow', 'data/run-line'], (base, basic, walls, runLine) => {
    const { t } = base;
    /** Whether joined walls, and connected pipes, go with the one moved. */
    let follows = true;
    /** Whether a step moves an end of an element of one profile. @param {{tool: string, args: any}} x */
    const lengthens = (x) => x.tool === 'edit_element' && !!(x.args.start || x.args.end || typeof x.args.base === 'number' || (x.args.shape && x.args.shape.depth));
    /**
     * The steps of a shape changed by handle or number (ui/bearbeta/shape-section), whose element goes with what it is connected to when
     * it moves or gets another length. @param {Array<{tool: string, args: any}>} steps @param {any} cls the element's class
     */
    const along = (steps, cls) => (follows && steps.length === 1 && (steps[0].tool === 'transform_elements' || lengthens(steps[0])) && runLine.isFlow(cls) ? [{ tool: steps[0].tool, args: Object.assign({}, steps[0].args, { follow: true }) }] : steps);

    /**
     * @param {{add: (tool: string, args: any) => boolean, addAll: (list: Array<{tool: string, args: any}>) => boolean, say: (text: string) => void, render: () => void, ops: () => any[],
     *   plans: () => Array<{key: string, names: string[], plan: any}>, all?: () => any[], typeOf?: (id: any) => string}} kit typeOf: an element's class; ops: the steps not in the drawing, all: every step; plans: the storeys' plans, the one
     *   worked on first, with the names their steps give them
     */
    function create(kit) {
      const now = (/** @type {any} */ at) => walls.wallsOf(at.plan, kit.ops(), (op) => op.storey === undefined || op.storey === null || at.names.includes(op.storey));
      /** The walls of the storey that holds one of the elements. @param {any[]} ids */
      function wallsWith(ids) {
        const wanted = new Set(ids.map(String));
        for (const at of kit.plans()) { const list = now(at); if (list.some((w) => wanted.has(String(w.id)) || wanted.has(w.guid))) return list; }
        return null;
      }
      /** The way doors and windows can go, along their wall (data/wall-follow railOf). @param {any[]} ids @returns {number[]|'walls'|'arc'|null} */
      const railOf = (ids) => walls.railOf(ids, kit.plans(), kit.ops(), kit.all ? kit.all() : kit.ops());
      /** @param {{steps: any[], error: string|null, stuck: number}} got */
      function make(got) {
        if (got.error) { kit.say(t('model.edit.follow.' + got.error)); return false; }
        const ok = got.steps.length > 1 ? kit.addAll(got.steps) : !!got.steps.length && kit.add(got.steps[0].tool, got.steps[0].args);
        if (ok && got.stuck) kit.say(t('model.edit.follow.stuck', { n: got.stuck }));
        return ok;
      }
      /** Moves elements by d in the storey's plane. @param {any[]} ids @param {number[]} d @returns {boolean} */
      function move(ids, d) {
        const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
        const plain = (/** @type {any[]} */ of, more = {}) => ({ tool: 'transform_elements', args: Object.assign({ ids: of, dx: tidy(d[0]), dy: tidy(d[1]), dz: 0 }, more) });
        const flows = follows ? ids.filter((id) => runLine.isFlow(kit.typeOf ? kit.typeOf(id) : '')) : []; const rest = ids.filter((id) => !flows.includes(id));
        const list = follows && rest.length ? wallsWith(rest) : null;
        const got = !rest.length ? { steps: [], error: null, stuck: 0 } : list ? walls.follow(list, rest, d) : { steps: [plain(rest)], error: null, stuck: 0 };
        return make(got.error || !flows.length ? got : Object.assign({}, got, { steps: [plain(flows, { follow: true })].concat(got.steps) }));
      }
      /** Brings a wall's end to q. @param {any} id @param {string} end @param {number[]} q @returns {boolean} */
      function drag(id, end, q) {
        const list = wallsWith([id]); const own = list ? list.find((/** @type {any} */ w) => String(w.id) === String(id) || w.guid === String(id)) : null;
        // An end brought to the wall's other end leaves no wall, whatever is joined to it.
        const other = own ? own.pts[end === 'start' ? own.pts.length - 1 : 0] : null;
        if (other && Math.hypot(q[0] - other[0], q[1] - other[1]) < 0.05) { kit.say(t('model.edit.ends.short')); return false; }
        return follows && list ? make(walls.dragEnd(list, id, end, q)) : kit.add('edit_element', { id, [end]: q });
      }
      /** A storey's plan as the steps leave its walls, without those a step has taken away or changed otherwise. @param {any} plan */
      function standing(plan) {
        const ops = kit.ops(); if (!plan || !ops.length) return plan;
        const list = walls.wallsOf(plan, ops, () => false); const out = walls.applied(plan, list); const lost = new Set(list.filter((w) => w.gone || w.odd).map((w) => w.id));
        return lost.size ? Object.assign({}, out, { axes: out.axes.filter((/** @type {any} */ a) => !lost.has(a.id)) }) : out;
      }
      const set = (/** @type {boolean} */ on) => { follows = on; kit.render(); };
      /** The choice among a tool's options. */
      const field = () => basic.select(t('model.edit.follow'), [{ value: 'joined', label: t('model.edit.follow.joined') }, { value: 'one', label: t('model.edit.follow.one') }], follows ? 'joined' : 'one', (/** @type {string} */ v) => set(v === 'joined'),
        { inline: '', title: t('model.edit.follow.tip'), 'data-model-tools-follow': '' });
      /** The same as a button beside the measures of the wall chosen. */
      const button = () => basic.button({ label: t('model.edit.follow.joined'), icon: 'link', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: String(follows), title: t(follows ? 'model.edit.follow.on' : 'model.edit.follow.off'), 'data-model-wall-follow': '', 'data-bar-overflow': '', onClick: () => set(!follows) });
      /** Whether any of the elements has what it is connected to along when it moves or turns through the network. @param {any[]} ids */
      const flowing = (ids) => ids.some((id) => runLine.isFlow(kit.typeOf ? kit.typeOf(id) : ''));
      /** Turns elements by angle degrees about a point, pipes, ducts and cables with what they are connected to (catalogue 1.76.0). @param {any[]} ids @param {number} angle @param {number[]} about @returns {boolean} */
      const turn = (ids, angle, about) => kit.add('rotate_elements', Object.assign({ ids, angle, about }, follows && flowing(ids) ? { follow: true } : {}));
      /** What data/arc-slide reads. */ const reading = { plans: kit.plans, ops: kit.ops };
      return { reading, railOf, runOf: walls.runOf, railed: walls.railed, move, drag, turn, flowing, standing, field, button };
    }
    return { create, along, follows: () => follows, reset: () => { follows = true; } };
  });
})();
