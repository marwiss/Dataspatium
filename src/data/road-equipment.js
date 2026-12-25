// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What stands beside a road (Väg 16): a sign or a lamp with its post and its foundation, as the steps that make them and place them along
 * a line. A sign is an IfcSign PICTORAL, a lamp an IfcLightFixture, the post an IfcMember POST, a lamp's arm an IfcMember MEMBER and the
 * foundation an IfcFooting, all in one IfcElementAssembly that place_along ties to the line, so that they follow it. The board carries no
 * picture: the code the person gives is the sign's class in the system named, and stands in its name; the views write it at the board.
 * A guardrail's posts (guardrail, P-2189) are occurrences of one IfcMemberType that has their shape and material once, parts of one whole
 * with the rail swept along the line, each placed along the line itself. The distance between them is measured where they stand (P-2227), and
 * a type the model has for a post alike is used again (P-2225).
 *
 * They are made as they stand on the line's right side: x along the line, y to its left. The board lies on the side of the post that the
 * traffic comes from, and a lamp reaches from its post towards the road; on the left side all is turned half round. Pure functions; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-equipment', [], () => {
    const tidy = (/** @type {number} */ v, n = 6) => Number(v.toFixed(n)) + 0;
    /** How thick a board is with its frame, and how deep and wide a lamp's housing is. */
    const BOARD = 0.02; const LAMP = { long: 0.3, deep: 0.1, reach: 0.7 };
    /** The most lamps in one go: each is six steps with its arm, and a change set holds 200. */
    const MOST = 30;
    /** The arm of a lamp: its radius (m). */
    const ARM = 0.03;
    /** The most posts in one whole, the rail divided after them, and in one go: a whole with many parts takes long to make. */
    const WHOLE = 199; const POSTS = 1000;
    /** How far (m) a post may stand from its even place so that a stretch of them is one step, tried in turn till a whole has at most ROWS such stretches. */
    const SLACK = [0.005, 0.01, 0.02, 0.05]; const ROWS = 12;
    /** What the parts are of when nothing else is said: the look and IFC's own category. */
    const MATERIALS = { steel: { colour: '#A7ABAE', category: 'steel' }, aluminium: { colour: '#C4C8CC', category: 'aluminium' }, concrete: { colour: '#B5B1A9', category: 'concrete' } };
    /** A board's outline round its middle: x across, y up. @type {Record<string, (w: number, h: number) => number[][]>} */
    const OUTLINES = {
      rectangle: (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
      triangle: (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [0, h / 2]],
      point: (w, h) => [[0, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
      diamond: (w, h) => [[0, -h / 2], [w / 2, 0], [0, h / 2], [-w / 2, 0]],
      octagon: (w) => Array.from({ length: 8 }, (_x, i) => { const a = Math.PI / 8 + i * Math.PI / 4; const r = w / 2 / Math.cos(Math.PI / 8); return [r * Math.cos(a), r * Math.sin(a)]; }),
    };
    const SHAPES = ['circle', 'triangle', 'point', 'rectangle', 'diamond', 'octagon'];
    /** How high a board of a shape and a width is; only a rectangle has a height of its own. @param {string} shape @param {number} width @param {number} height */
    const heightOf = (shape, width, height) => (shape === 'rectangle' ? height : shape === 'triangle' || shape === 'point' ? tidy(width * Math.sqrt(3) / 2) : width);
    /** Whether what stands there is read by traffic along the line: on the right side it is, on the left it is not, unless said. @param {'auto'|'along'|'against'} facing @param {number} left */
    const along = (facing, left) => (facing === 'auto' ? left <= 0 : facing === 'along');

    const NOTHING = { profile: 'polygon', x: null, y: null, radius: null, outline: null, depth: null, along: 'z' };
    /** @param {any} storey @param {string} cls @param {string|null} type @param {string} name @param {any} shape @param {any} more @param {string} [part] what of it this is */
    const element = (storey, cls, type, name, shape, more, part = '') => ({ part, tool: 'create_element', args: Object.assign({ storey, ifc_class: cls, predefined_type: type, object_type: null, type: null, name, at: null, z: null, rotation: null, shape: Object.assign({}, NOTHING, shape), stair: null, part_of: null, host: null }, more) });

    /**
     * The steps of one sign or one lamp. `args` may ask for the refs of the steps before it, by its place in the list; `before` says how many
     * steps stand before these. The post is the first, since the whole is placed at its foot. A step that makes a part says which in `part`.
     * @param {{what: 'sign'|'light', name: string, names: {post: string, footing: string, arm?: string}, object: string, code: string, title: string, system: string, shape: string, width: number, height: number, low: number,
     *   post: number, postWidth: number, arm?: number, footing: number, deep: number, storey: any, at: number[], line: any, distance: number, left: number, up: number, facing: 'auto'|'along'|'against'}} o
     *   at: a point in the storey's plane to make it at; low: the board's lower edge over the post's foot; post: a lamp's post's height, arm: how far its arm reaches towards the road, 0 for none; footing and deep: the foundation's side and depth, 0 for none
     * @param {number} [before] @returns {any[]}
     */
    function stepsOf(o, before = 0) {
      const sign = o.what === 'sign'; const [x, y] = o.at; const arm = !sign && Number(o.arm) > 0 ? Number(o.arm) : 0; const high = heightOf(o.shape, o.width, o.height); const r = o.postWidth / 2;
      const steps = [element(o.storey, 'IfcMember', 'POST', o.names.post, { profile: 'circle', radius: tidy(r), depth: tidy(sign ? o.low + high : o.post) }, { at: [x, y], z: 0, rotation: 0 }, 'post')];
      if (o.footing > 0 && o.deep > 0) steps.push(element(o.storey, 'IfcFooting', 'PAD_FOOTING', o.names.footing, { profile: 'rectangle', x: o.footing, y: o.footing, depth: o.deep }, { at: [x, y], z: tidy(-o.deep), rotation: 0 }, 'footing'));
      if (arm) steps.push(element(o.storey, 'IfcMember', 'MEMBER', o.names.arm || o.names.post, { profile: 'circle', radius: ARM, along: null, path: [[x, y, tidy(o.post - ARM)], [x, tidy(y + arm), tidy(o.post - ARM)]] }, {}, 'post'));
      const main = before + steps.length;
      if (sign) {
        const z = tidy(o.low + high / 2); const body = o.shape === 'circle' ? { profile: 'circle', radius: tidy(o.width / 2) } : { outline: OUTLINES[o.shape](o.width, high).map((p) => p.map((v) => tidy(v))) };
        steps.push(element(o.storey, 'IfcSign', 'PICTORAL', o.name, Object.assign(body, { along: null, path: [[tidy(x - r), y, z], [tidy(x - r - BOARD), y, z]] }), {}, 'board'));
        steps.push({ tool: 'set_properties', args: (/** @type {any[]} */ refs) => ({ ids: [refs[main]], pset: 'Pset_SignCommon', properties: (o.code ? [{ name: 'Reference', value: o.code }] : []).concat(/** @type {any} */ ([{ name: 'IsExternal', value: true }])) }) });
        if (o.code) steps.push({ tool: 'set_classification', args: (/** @type {any[]} */ refs) => ({ ids: [refs[main]], system: o.system, code: o.code, name: o.title || o.code, uri: null }) });
      } else steps.push(element(o.storey, 'IfcLightFixture', 'POINTSOURCE', o.name, { profile: 'rectangle', x: LAMP.long, y: LAMP.reach, depth: LAMP.deep }, { at: [x, tidy(y + LAMP.reach / 2 + (arm || -r))], z: arm ? tidy(o.post - ARM - LAMP.deep / 2) : o.post, rotation: 0 }, 'lamp'));
      const parts = Array.from({ length: main - before + 1 }, (_x, i) => before + i); const whole = before + steps.length;
      steps.push({ tool: 'create_assembly', args: (/** @type {any[]} */ refs) => ({ ids: parts.map((i) => refs[i]), name: o.name, predefined_type: sign ? 'USERDEFINED' : 'MAST', object_type: sign ? o.object : null, type_name: null, storey: null }) });
      const turn = along(sign ? o.facing : 'auto', o.left) ? null : 180;
      steps.push({ tool: 'place_along', args: (/** @type {any[]} */ refs) => ({ ids: [refs[whole]], alignment: o.line, distance: o.distance, station: null, spacing: null, offset_lateral: tidy(o.left) || null, offset_vertical: tidy(o.up) || null, rotation: turn, follow: 'plan' }) });
      return steps;
    }
    /** The distances of lamps from one to another, evenly from the first; null for too many or no spacing. @param {number} a @param {number} b @param {number} spacing @returns {number[]|null} */
    function spread(a, b, spacing) {
      if (!(spacing >= 0.1)) return null; const n = Math.floor(Math.abs(b - a) / spacing + 1e-6) + 1;
      return n > MOST ? null : Array.from({ length: n }, (_x, i) => tidy(a + Math.sign(b - a) * i * spacing, 3));
    }
    /**
     * Distances along a line `spacing` metres apart as measured beside it: in a bend what stands at the outer side goes further than the line does,
     * by how far it stands from it for every radian the line turns.
     * @param {number} from @param {number} to @param {number} spacing @param {number} [left] how far to the line's left it stands @param {((d: number) => number)|null} [heading] the line's direction there (radians), null for a straight one
     * @returns {number[]|null} null for no spacing or too many
     */
    function evenly(from, to, spacing, left = 0, heading = null) {
      if (!(spacing >= 0.1) || (to - from) / spacing > 4 * POSTS) return null; const all = to - from; const n = heading && left ? Math.max(1, Math.ceil(all)) : 1; const step = all / n; const gone = [0];
      for (let i = 1; i <= n; i++) {
        let turn = 0; if (heading && left) { const d = heading(from + i * step) - heading(from + (i - 1) * step); turn = Math.atan2(Math.sin(d), Math.cos(d)); }
        gone.push(gone[i - 1] + Math.max(0, step - left * turn));
      }
      const count = Math.floor(gone[n] / spacing + 1e-6) + 1; if (count > POSTS) return null;
      let at = 0; return Array.from({ length: count }, (_x, k) => { const want = Math.min(k * spacing, gone[n]); while (at < n - 1 && gone[at + 1] < want) at += 1; const long = gone[at + 1] - gone[at]; return tidy(Math.min(to, from + (at + (long ? (want - gone[at]) / long : 0)) * step)); });
    }
    /** Distances as stretches that are even along the line, which place_along takes: on a straight and in a circle one is enough. @param {number[]} list @returns {Array<{first: number, count: number, spacing: number}>} */
    function rowsOf(list) {
      let out = /** @type {any[]} */ ([]);
      for (const slack of SLACK) {
        out = [];
        for (let i = 0; i < list.length;) {
          let j = i; const even = (/** @type {number} */ end) => { const each = (list[end] - list[i]) / (end - i); for (let k = i + 1; k < end; k++) if (Math.abs(list[i] + (k - i) * each - list[k]) > slack) return false; return true; };
          while (j + 1 < list.length && even(j + 1)) j += 1;
          out.push({ first: list[i], count: j - i + 1, spacing: j > i ? tidy((list[j] - list[i]) / (j - i)) : 0 }); i = j + 1;
        }
        if (out.length <= ROWS) break;
      }
      return out;
    }
    /**
     * Where a guardrail's posts stand from `from` to `to`, evenly from the first as measured where they stand, divided in wholes of WHOLE at most; null for no spacing or too many of them.
     * @param {number} from @param {number} to @param {number} spacing @param {number} [left] @param {((d: number) => number)|null} [heading] as `evenly` takes them
     * @returns {Array<{from: number, to: number, count: number, rows: Array<{first: number, count: number, spacing: number}>}>|null} the rail's stretch, how many posts and how they stand
     */
    function wholesOf(from, to, spacing, left = 0, heading = null) {
      const list = evenly(from, to, spacing, left, heading); if (!list) return null; const each = Math.ceil(list.length / Math.ceil(list.length / WHOLE));
      return Array.from({ length: Math.ceil(list.length / each) }, (_x, i) => { const own = list.slice(i * each, (i + 1) * each); return { from: own[0], to: (i + 1) * each >= list.length ? to : list[(i + 1) * each], count: own.length, rows: rowsOf(own) }; });
    }
    /** How far to the line's left the middle of a post stands: behind the rail. @param {number} side the rail's middle @param {number} half from it to its back @param {number} across the post's width */
    const standsAt = (side, half, across) => tidy(side + (side < 0 ? -1 : 1) * (half + across / 2));
    /**
     * The steps of a guardrail with its posts, on one side of a line or more. The posts are copied before they are parts of anything, since a
     * copy of a part is a part too, and placed along the line once they are parts, since what stands along a line is not moved into a whole.
     * @param {{sides: Array<{side: number, wholes: Array<{from: number, to: number, count: number, rows: Array<{first: number, count: number, spacing: number}>}>}>, rail: (from: number, to: number, side: number) => any, spacing: number, across: number, long: number, half: number, top: number, deep: number,
     *   line: any, storey: any, at: number[], names: {post: string, type: string, whole: string}, type: any, material: (ids: (refs: any[]) => any[]) => any[]}} o
     *   rail: create_element's arguments for a stretch of it; type: the ref of a type there is for posts alike, null to make one; half: from its middle to its back; across and long: the post's measures; top and deep: the post's ends over and under the line; material: the steps that give elements theirs
     * @returns {any[]}
     */
    function guardrail(o) {
      const runs = o.sides.flatMap(({ side, wholes }) => wholes.map((w) => Object.assign({ side, posts: /** @type {any[]} */ ([]) }, w)));
      const steps = /** @type {any[]} */ (runs.map((w) => ({ tool: 'create_element', args: o.rail(w.from, w.to, w.side) }))); const post = steps.length;
      // A post of a type there is takes the type's shape, so that the whole row shows the one the type has (P-2262).
      steps.push(element(o.storey, 'IfcMember', 'POST', o.names.post, { profile: 'rectangle', x: o.long, y: o.across, depth: tidy(o.top + o.deep) }, Object.assign({ at: o.at, z: tidy(-o.deep), rotation: 0, type: o.type }, o.type === null ? {} : { shape: null })), ...o.material((refs) => [refs[post]]));
      if (o.type === null) steps.push({ tool: 'define_type_from_element', args: (/** @type {any[]} */ refs) => ({ id: refs[post], name: o.names.type }) });
      // A row answers with a ref for each copy, which the step after it is given.
      let take = /** @type {((last: any[]) => void)|null} */ (null);
      const add = (/** @type {string} */ tool, /** @type {(refs: any[]) => any} */ args) => { const had = take; take = null; steps.push({ tool, args: (/** @type {any[]} */ refs, /** @type {any[]} */ last) => { if (had) had(last); return args(refs); } }); };
      runs.forEach((w, i) => {
        const copies = i ? w.count : w.count - 1; if (copies < 1) return;
        add('array_elements', (refs) => ({ ids: [refs[post]], count: copies + 1, dx: o.spacing, dy: 0, dz: 0, assembly: null })); take = (last) => { w.posts = last.slice(); };
      });
      const postsOf = (/** @type {any} */ w, /** @type {any[]} */ refs) => (w === runs[0] ? [refs[post]] : []).concat(w.posts);
      runs.forEach((w, i) => add('create_assembly', (refs) => ({ ids: [refs[i]].concat(postsOf(w, refs)), name: o.names.whole, predefined_type: 'USERDEFINED', object_type: o.names.whole, type_name: null, storey: null })));
      runs.forEach((w) => { let before = 0; for (const row of w.rows) { const start = before; before += row.count; add('place_along', (refs) => ({ ids: postsOf(w, refs).slice(start, start + row.count), alignment: o.line, distance: row.first, station: null, spacing: row.count > 1 ? row.spacing : null,
        offset_lateral: standsAt(w.side, o.half, o.across), offset_vertical: tidy(-o.deep) || null, rotation: null, follow: 'plan' })); } });
      return steps.concat(o.material((refs) => runs.map((_w, i) => refs[i])));
    }
    return { SHAPES, OUTLINES, BOARD, MOST, WHOLE, POSTS, MATERIALS, heightOf, along, stepsOf, spread, evenly, rowsOf, wholesOf, standsAt, guardrail };
  });
})();
