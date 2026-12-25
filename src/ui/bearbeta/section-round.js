// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Snitt's box round a part of the model (P-965, P-1461): round the marked elements, a room, a storey, a type, a material, a status, a
 * system or a group, with a margin on every side, turned after the house's walls or by an angle, and the view turned straight at the
 * box from one of its sides. Nothing of it is written in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/section-round', ['ui/base', 'ui/basic', 'ui/bearbeta/measure-input'], (base, basic, measureInput) => {
    const { h, t } = base;
    const KINDS = ['marked', 'room', 'storey', 'type', 'material', 'status', 'system', 'group'];
    /** What the kinds that are a column of the model's table are called there. */
    const COLUMN = { storey: 'vaning', type: 'typnamn', material: 'material' };
    const SYSTEM = /^ifc(system|distributionsystem|distributioncircuit|buildingsystem|builtsystem)$/i;
    /** The sides the view is turned at the box from, viz/model-draw's own names. */
    const SIDES = ['top', 'front', 'right', 'back', 'left'];
    /** The most to choose from in a list. */
    const MOST = 1000;
    const quoted = (/** @type {any} */ v) => "'" + String(v).replace(/'/g, "''") + "'";

    /** A box with a margin on every side. @param {{min: number[], max: number[]}} box @param {number} margin metres */
    const grown = (box, margin) => ({ min: box.min.map((v) => v - margin), max: box.max.map((v) => v + margin) });
    /** An angle as a box is turned, in degrees within (-45, 45]: a box turned a quarter is the same box. @param {number} a */
    const quarter = (a) => { const v = ((a % 90) + 90) % 90; return Math.round((v > 45 ? v - 90 : v) * 1000) / 1000 || 0; };
    /**
     * The floor a cut at a storey goes from: the storey's own level where it lies among what stands on it, for the slab under the floor is
     * the storey's too; else (a level given over the sea, a storey without one) the lowest of it.
     * @param {{min: number[], max: number[]}} box what stands on the storey @param {number|null|undefined} level
     */
    const floorOf = (box, level) => (typeof level === 'number' && level >= box.min[2] - 0.05 && level <= box.max[2] ? level : box.min[2]);
    /** All that a group holds, also through groups in it. @param {number} id @param {Map<number, number[]>} holds @returns {number[]} */
    function reach(id, holds) {
      const seen = new Set([id]); const queue = [id]; const out = [];
      while (queue.length) for (const x of holds.get(/** @type {number} */ (queue.pop())) || []) if (!seen.has(x)) { seen.add(x); out.push(x); queue.push(x); }
      return out;
    }

    /**
     * @param {{handle: () => any, marked: () => number[], storeys: () => string[], rows: (sql: string) => Promise<any[]>, loadRooms: () => Promise<any>, key: () => string, statuses: () => Promise<any[]>,
     *   range: (turn: number) => {min: number[], max: number[]}, cut: (box: {min: number[], max: number[], turn?: number}) => void, box: () => {min: number[], max: number[], turn?: number}|null, render: () => void}} host what the model view gives: the 3D view, the
     *   marked elements, the storeys' names from the top, a query of the model's tables, the rooms' shapes read, the model and its version, the statuses the model has, the
     *   model's own box along turned axes, the box laid,
     *   the box as it is (null without one or at another angle) and the panel drawn again
     */
    function create(host) {
      const s = { kind: 'marked', item: '', margin: 0.5, turn: 0, turnFor: '', note: '', error: '', busy: false, laid: false, storey: '', items: /** @type {Array<{value: string, label: string, ids?: number[]}>|null} */ (null), read: '' };

      /** What there is to choose of a kind. @param {string} kind @returns {Promise<Array<{value: string, label: string, ids?: number[]}>>} */
      async function itemsOf(kind) {
        if (kind === 'storey') return host.storeys().map((x) => ({ value: x, label: x }));
        if (kind === 'room') {
          const long = D.require('analysis/schedule').argsOf;
          return (await host.rows(`select d.id, d.namn, d.vaning, e.attribut from data d left join _entities e on e.id = d.id where d.typ = 'IfcSpace' order by d.vaning, d.namn limit ${MOST}`))
            .map((r) => ({ value: String(r.id), label: [[r.namn, long(String(r.attribut || ''))[7]].filter((x) => x && typeof x === 'string').join(' ') || '#' + r.id, r.vaning].filter(Boolean).join(' · ') }));
        }
        if (kind === 'type' || kind === 'material') { const c = COLUMN[kind]; return (await host.rows(`select ${c} as v, count(*) as n from data where ${c} is not null and ${c} <> '' group by ${c} order by ${c} limit ${MOST}`)).map((r) => ({ value: String(r.v), label: `${r.v} (${r.n})` })); }
        if (kind === 'status') { const list = await host.statuses(); const said = D.require('ui/bearbeta/status-filter').said; return list.length ? list.map((r) => ({ value: String(r.name), label: `${said(String(r.name))} (${r.count})` })).concat({ value: D.require('data/model').NO_STATUS, label: said(D.require('data/model').NO_STATUS) }) : []; }
        const schedule = D.require('analysis/schedule');
        const holds = new Map();
        for (const r of await host.rows("select attribut from _entities where upper(typ) in ('IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR')")) {
          const a = schedule.argsOf(String(r.attribut || '')); const by = a[6] && a[6].r;
          if (by) holds.set(by, (holds.get(by) || []).concat((Array.isArray(a[4]) ? a[4] : []).map((/** @type {any} */ x) => x && x.r).filter(Boolean)));
        }
        if (!holds.size) return [];
        const named = await host.rows(`select id, typ, attribut from _entities where id in (${[...holds.keys()].join(',')})`);
        return named.filter((r) => SYSTEM.test(String(r.typ)) === (kind === 'system')).map((r) => ({ value: String(r.id), label: String(schedule.argsOf(String(r.attribut || ''))[2] || '#' + r.id), ids: reach(Number(r.id), holds) })).sort((a, b) => a.label.localeCompare(b.label)).slice(0, MOST);
      }
      /** The elements of what is chosen. @returns {Promise<number[]>} */
      async function idsNow() {
        if (s.kind === 'marked') return host.marked();
        if (s.kind === 'room') return [Number(s.item)];
        if (s.kind === 'group' || s.kind === 'system') return ((s.items || []).find((x) => x.value === s.item) || {}).ids || [];
        return (await host.rows(s.kind === 'status' ? 'select id from data' + D.require('data/model').whereOf({ status: s.item }, false) : `select id from data where ${COLUMN[s.kind]} = ${quoted(s.item)}`)).map((r) => Number(r.id));
      }
      /** The box laid round what is chosen; without anything drawn to go round it says so. */
      async function lay() {
        const hd = host.handle(); if (!hd || s.busy) return;
        s.busy = true; s.error = '';
        try {
          const ids = await idsNow(); const turn = turnNow(); const take = () => hd.boundsIfc(ids, true, turn); let box = ids.length ? take() : null;
          // A room has a shape only once the rooms are read.
          if (!box && ids.length) { await host.loadRooms(); box = host.handle() === hd ? take() : null; }
          if (host.handle() !== hd) return;
          if (box) { s.laid = true; s.storey = ''; host.cut(Object.assign(grown(box, s.margin), turn ? { turn } : null)); } else s.error = t(s.kind === 'marked' && !ids.length ? 'model.section.round.none' : 'model.section.round.empty');
        } catch (err) { s.error = String((err && /** @type {any} */ (err).message) || err); } finally { s.busy = false; host.render(); }
      }
      /** The angle the next box is laid at; another model starts straight. */
      function turnNow() { const of = host.key().split('|')[0]; if (s.turnFor !== of) { s.turnFor = of; s.turn = 0; } return s.turn; }
      /** The box turned to an angle: laid anew round what was chosen, else about its own middle; one over the whole model stays so. @param {number} angle */
      function turnTo(angle) {
        const turn = quarter(angle); const was = host.box(); turnNow(); s.turn = turn; s.error = ''; s.storey = '';
        if (was && s.laid && (s.kind === 'marked' || s.item)) { lay(); return; }
        if (was) {
          const draw = D.require('viz/model-draw'); const before = host.range(was.turn || 0); const all = host.range(turn);
          const mid = draw.turnedTo(draw.turnedTo([0, 1, 2].map((k) => (was.min[k] + was.max[k]) / 2), -(was.turn || 0)), turn); const box = { min: was.min.slice(), max: was.max.slice() };
          for (const k of [0, 1]) {
            const half = (was.max[k] - was.min[k]) / 2; const over = was.min[k] <= before.min[k] + 1e-6 && was.max[k] >= before.max[k] - 1e-6;
            box.min[k] = over ? all.min[k] : mid[k] - half; box.max[k] = over ? all.max[k] : mid[k] + half;
          }
          host.cut(Object.assign(box, turn ? { turn } : null));
        }
        host.render();
      }
      /** The box turned after the house: the direction most of its walls' faces have (data/drawing-view turnOf). */
      async function follow() {
        const hd = host.handle(); if (!hd || s.busy) return;
        s.busy = true; s.error = ''; s.note = '';
        let turn = /** @type {number|null} */ (null);
        try {
          const walls = (await host.rows("select id from data where typ like 'IfcWall%' or typ like 'IfcCurtainWall%'")).map((r) => Number(r.id)).filter((id) => hd.meshes.stats.has(id));
          turn = await D.require('data/drawing-view').turnOf(hd.meshes, walls.length ? walls : [...hd.meshes.stats.keys()], D.require('viz/model-draw').toModel(hd.meshes.coordination));
        } catch (err) { s.error = String((err && /** @type {any} */ (err).message) || err); } finally { s.busy = false; }
        if (host.handle() !== hd) return;
        if (turn === null) { host.render(); return; }
        if (!turn) s.note = t('model.section.turn.straight');
        turnTo(turn);
      }
      async function choose(/** @type {string} */ kind) {
        s.kind = kind; s.laid = false; s.item = ''; s.error = ''; s.items = null; s.read = '';
        host.render();
        await fill();
      }
      /** The list of the kind chosen, read once a version of the model. */
      async function fill() {
        const mark = host.key() + '|' + s.kind;
        if (s.kind === 'marked' || s.read === mark) return;
        s.read = mark;
        try { const got = await itemsOf(s.kind); if (s.read === mark) s.items = got; } catch (err) { if (s.read === mark) { s.items = []; s.error = String((err && /** @type {any} */ (err).message) || err); } }
        if (s.read === mark) host.render();
      }

      /** The panel's part, drawn again with it. @returns {HTMLElement} */
      function fields() {
        if (s.kind !== 'marked' && s.read !== host.key() + '|' + s.kind) { s.items = null; s.item = ''; fill(); }
        turnNow(); const box = host.box(); if (box) s.turn = box.turn || 0;
        const angle = measureInput.field(t('model.section.turn'), Math.round(turnNow() * 100) / 100, { title: t('model.section.turn.tip'), step: '1', 'data-model-section-turn': '' }, (/** @type {number} */ v) => { s.note = ''; turnTo(v); }, { zero: 'signed', length: false });
        const house = basic.button({ label: t('model.section.turn.house'), icon: 'house', size: 'sm', title: t('model.section.turn.house.tip'), 'data-model-section-follow': '', onClick: follow });
        const kind = basic.select(t('model.section.round'), KINDS.map((v) => ({ value: v, label: t('model.section.round.' + v) })), s.kind, (/** @type {string} */ v) => { choose(v); }, { inline: '', title: t('model.section.round.tip'), 'data-model-section-round': '' });
        const margin = measureInput.field(t('model.section.round.margin'), s.margin, { title: t('model.section.round.margin.tip'), step: '0.1', 'data-model-section-margin': '' },
          (/** @type {number} */ v) => { s.margin = v; if (s.laid && (s.kind === 'marked' || s.item)) lay(); }, { zero: true });
        const item = s.kind === 'marked' ? basic.button({ label: t('model.section.round.lay'), icon: 'square-dashed', size: 'sm', title: t('model.section.round.lay.tip'), 'data-model-section-lay': '', onClick: lay })
          : !s.items ? h('p', { class: 'dm-help dm-xs', text: t('element.edit.loading') })
            : !s.items.length ? h('p', { class: 'dm-help dm-xs', 'data-model-section-noitems': '', text: t('model.section.round.no.' + s.kind) })
              : basic.select(t('model.section.round.' + s.kind), [{ value: '', label: t('model.section.round.choose') }].concat(s.items.map((x) => ({ value: x.value, label: x.label }))), s.item, (/** @type {string} */ v) => { s.item = v; if (v) lay(); }, { inline: '', 'data-model-section-item': s.kind });
        return h('div', { class: 'dm-stack-sm', 'data-model-section-part': '' }, kind, item, margin, angle, house,
          s.note ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-model-section-note': '', text: s.note }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'status', 'data-model-section-error': '', text: s.error }) : null,
          box ? h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('model.section.look') }, h('span', { class: 'dm-small', text: t('model.section.look') }),
            ...SIDES.map((v) => basic.button({ label: t('model.section.look.' + v), size: 'sm', variant: 'ghost', title: t('model.section.look.tip'), 'data-model-section-look': v, onClick: () => look(v) }))) : null);
      }
      /** The view straight at the box from a side, without perspective. @param {string} side */
      function look(side) {
        const hd = host.handle(); const box = host.box();
        if (!hd || !box) return;
        const draw = D.require('viz/model-draw'); const back = -(box.turn || 0);
        const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => draw.turnedTo([0, 1, 2].map((k) => (i & (1 << k) ? box.max[k] : box.min[k])), back));
        hd.fitPoints(corners, { towards: draw.turnedTo(draw.VIEWS[side], back) });
      }
      /** The view straight at a plane that stands by itself, from the side it cuts away. @param {{direction: number[]}} plane */
      function face(plane) {
        const hd = host.handle(); if (!hd) return;
        const r = host.range(0); const d = plane.direction; const len = Math.hypot(d[0], d[1], d[2]) || 1; const level = Math.hypot(d[0], d[1]) / len < 1e-3;
        hd.fitPoints([r.min, r.max], { towards: level ? [0, -0.001, Math.sign(d[2])] : d });
      }
      return { state: s, fields, lay, look, face, turnNow, turnTo, follow, choose };
    }
    return { grown, quarter, floorOf, reach, create };
  });
})();
