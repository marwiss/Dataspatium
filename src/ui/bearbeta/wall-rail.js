// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Räcke's handrail on a wall (P-966): clicks along the face of a wall lay a round rail at a distance from it, level or rising from the
 * first point to the last, along a curved wall too. Each end turns in to the wall or down to the floor, or stops where it is (P-1462), and the
 * brackets stand no further apart than chosen. The rail and its brackets are one IfcRailing (HANDRAIL), create_element's railing with
 * wall (catalogue 1.73.0), whose measures are changed in the inspector. A rail made before that is a swept IfcRailing with its brackets
 * as parts (IfcDiscreteAccessory), and is moved, copied and deleted as a whole.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/wall-rail', ['ui/base', 'ui/basic', 'ui/bearbeta/trim-tool'], (base, basic, trim) => {
    const { t } = base;
    const ENDS = ['wall', 'floor', 'open'];
    /** How far from its ends the rail is held, how far under it a bracket leaves the wall, and the most brackets, as the core has them. */
    const IN = 0.15; const DROP = 0.05; const MOST = 200;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 || 0;
    const defaults = () => ({ at: 'edge', side: 'left', distance: 0.05, height: 0.9, diameter: 0.04, ends: 'wall', last: 'same', spacing: 1, rise: '' });

    /**
     * The rail's path and its brackets'. @param {number[][]} line along the wall's face, its first point again last when it goes round
     * @param {{side: string, distance: number, height: number, diameter: number, ends: string, last?: string, spacing: number, rise: number}} o ends: how it ends, last: the second end when it is not the same
     * @returns {{path: number[][], brackets: number[][][]}|{error: string}} `error` a text's key
     */
    function layout(line, o) {
      const r = o.diameter / 2; const off = o.distance + r; const way = o.side === 'left' ? 1 : -1;
      const got = trim.paths(line, { side: o.side, width: 2 * off });
      if (!Array.isArray(got)) return { error: got.error };
      const run = got[0]; const closed = line.length > 3 && line[0][0] === line[line.length - 1][0] && line[0][1] === line[line.length - 1][1];
      const far = [0]; run.forEach((p, i) => { if (i) far.push(far[i - 1] + Math.hypot(p[0] - run[i - 1][0], p[1] - run[i - 1][1])); });
      const long = far[far.length - 1]; const rise = closed ? 0 : o.rise;
      const height = (/** @type {number} */ d) => o.height - r + rise * d / long;
      /** The point d along the rail, the one on the wall opposite it, and the rail's height there. */
      const at = (/** @type {number} */ d) => {
        const i = Math.max(1, far.findIndex((x) => x >= d - 1e-9)); const [a, b] = [run[i - 1], run[i]]; const l = far[i] - far[i - 1];
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const p = [a[0] + u[0] * (d - far[i - 1]), a[1] + u[1] * (d - far[i - 1])];
        return { p, wall: [p[0] + u[1] * off * way, p[1] - u[0] * off * way], z: height(d) };
      };
      const point = (/** @type {number[]} */ p, /** @type {number} */ z) => [tidy(p[0]), tidy(p[1]), tidy(z)];
      const path = run.map((p, i) => point(p, height(far[i])));
      if (!closed) {
        const last = !o.last || o.last === 'same' ? o.ends : o.last;
        const end = (/** @type {string} */ way, /** @type {number} */ d) => { const x = at(d); return way === 'wall' ? [point(x.wall, x.z)] : way === 'floor' ? [point(x.p, rise * d / long)] : []; };
        path.unshift(...end(o.ends, 0)); path.push(...end(last, long));
      }
      if (!(o.spacing > 0)) return { path, brackets: [] };
      const inset = Math.min(IN, long / 4); const n = closed ? Math.ceil(long / o.spacing - 1e-6) : Math.max(2, Math.ceil((long - 2 * inset) / o.spacing - 1e-6) + 1);
      if (n > MOST) return { error: 'model.edit.railing.wall.err.many' };
      const places = Array.from({ length: n }, (_x, i) => (closed ? (i + 0.5) * long / n : inset + i * (long - 2 * inset) / (n - 1)));
      return { path, brackets: places.map((d) => { const x = at(d); const low = x.z - r - DROP; return [point(x.wall, low), point(x.p, low), point(x.p, x.z - r)]; }) };
    }

    /**
     * The step of a rail with its brackets, or why there is none.
     * @param {number[][]} line as layout takes it @param {number[][]} path the same line with its curves as true arcs (ui/bearbeta/trim-tool's bows) @param {any} o @param {string|null} storey @param {string} name
     * @returns {{steps: Array<{tool: string, args: any}>}|{error: string}}
     */
    function stepsOf(line, path, o, storey, name) {
      const got = layout(line, o);
      if ('error' in got) return got;
      const round = path.length > 2 && path[0][0] === path[path.length - 1][0] && path[0][1] === path[path.length - 1][1];
      return { steps: [{ tool: 'create_element', args: { storey, ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', object_type: null, type: null, name: name || t('model.edit.railing.kind.HANDRAIL'), at: null, z: null, rotation: null, shape: null, stair: null, part_of: null, host: null,
        railing: { path, height: o.height, rail: o.diameter, spacing: o.spacing > 0 ? o.spacing : 0, panel: null, wall: { side: o.side, distance: o.distance, start: o.ends, end: !o.last || o.last === 'same' ? o.ends : o.last, rise: round ? 0 : o.rise } } } }] };
    }

    /**
     * @param {{s: any, addAll: (steps: any[]) => boolean, options: any, storey: () => any, keyOf: (x: any) => string, storeyArg: () => string|null, inPlane: (plan: any) => any, num: Function, optionalNumber: Function, render: () => void}} kit
     *   what the tool takes from model-tools
     */
    function create(kit) {
      const { s } = kit;
      /** The choices, among Räcke's own so that they are kept as those are. */
      const of = () => s.railing.wall || (s.railing.wall = defaults());
      const on = () => s.tool === 'railing' && of().at === 'wall';
      const same = (a, b) => a[0] === b[0] && a[1] === b[1];
      /** The curved faces of the walls on the storey. */
      function facesNow() {
        const { planOf, pending, ops, types } = kit.options; const read = planOf && kit.storey() ? planOf(kit.keyOf(kit.storey())) : null;
        const later = D.require('ai/many-steps').each((pending || ops || (() => []))());
        return trim.facesOf(read ? kit.inPlane(read) : null, later, kit.storeyArg(), types ? types() : []);
      }
      /** The points with those curves between them. @param {number[][]} points @param {boolean} closed @param {any[]} [faces] */
      const lineOf = (points, closed, faces = facesNow()) => trim.route(points, closed, faces) || (closed ? points.concat([points[0]]) : points);
      const chosen = () => { const o = of(); const rise = Number(String(o.rise).trim().replace(',', '.')); return Object.assign({}, o, { rise: Number.isFinite(rise) ? rise : 0 }); };
      /** The points clicked made into the rail: false, with the reason said, when they cannot be. @param {boolean} closed @param {string} name */
      function end(closed, name) {
        const faces = facesNow(); const got = stepsOf(lineOf(s.chain, closed, faces), trim.bows(s.chain, closed, faces), chosen(), kit.storeyArg(), name);
        if ('error' in got) { s.error = t(got.error); return false; }
        return kit.addAll(got.steps);
      }
      /** The rail beside the points and its brackets, as they will be in plan. */
      function sketch() {
        if (!on() || !s.chain.length) return [];
        const pts = s.chain.concat(s.hover && !same(s.chain[s.chain.length - 1], s.hover) ? [[s.hover[0], s.hover[1]]] : []);
        const got = pts.length > 1 ? layout(lineOf(pts, false), chosen()) : null;
        return got && !('error' in got) ? [got.path].concat(got.brackets).map((path) => ({ pts: path.map((p) => [p[0], p[1]]) })) : [];
      }
      const curve = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const line = lineOf([a, b], false); return line.length > 2 ? line : null; };
      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: t(`model.edit.railing.wall.${key}.tip`), 'data-model-tools-railing': 'wall.' + key }, more || {});
      const num = (/** @type {string} */ key, /** @type {any} */ more, /** @type {any} */ zero) => kit.num(t('model.edit.railing.wall.' + key), of()[key], attr(key, more), (/** @type {number} */ v) => { of()[key] = v; kit.render(); }, zero);
      const choose = (/** @type {string} */ key, /** @type {string[]} */ list) => basic.select(t('model.edit.railing.wall.' + key), list.map((v) => ({ value: v, label: t(`model.edit.railing.wall.${key}.${v}`) })), of()[key], (v) => { of()[key] = v; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      /** Where the railing stands, and with a wall chosen the fields that take the others' place. */
      const where = () => choose('at', ['edge', 'wall']);
      const fields = () => [choose('side', ['left', 'right']), num('height', {}), num('distance', { step: '0.01' }), num('diameter', { step: '0.005' }), choose('ends', ENDS), choose('last', ['same'].concat(ENDS)), num('spacing', { step: '0.1' }, true), kit.optionalNumber(t('model.edit.railing.wall.rise'), of(), 'rise', attr('rise'))];
      return { state: of, on, where, fields, end, sketch, curve };
    }
    return { ENDS, defaults, layout, stepsOf, create };
  });
})();
