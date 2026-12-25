// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg's Eluttag och armaturer (P-984), one of ui/bearbeta/build-tools' tools: a click by a wall puts an outlet, a switch or a wall
 * light on the wall's nearest side at a height over the floor, turned into the room and nested in the wall (IfcRelNests), so that it
 * follows it; a click elsewhere puts a ceiling light or a smoke detector under the ceiling, at the surface clicked
 * from below in 3D, else at the ceiling that the plan has there, else at a height given, nested in the ceiling (IfcCovering), else the slab or
 * the roof there (P-1455), so that it follows it. The openings and the ceilings are those left by the steps that wait too (P-1071, data/device-hosts). Each is one Ångra, has IFC's own class
 * and kind and a plain body of its size, and takes a type of its size (ui/bearbeta/fitout-tool `typed`). The model's requirements on
 * how many and where are not known to the tool. The symbols and the places are data/devices'.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/device-tool', ['ui/base', 'ui/basic', 'data/devices', 'data/draft-moves', 'data/device-hosts', 'ui/bearbeta/fitout-tool'], (base, basic, devices, moves, hosts, fitout) => {
    const { t, h } = base; const { KINDS } = devices;
    const defaults = () => ({ kind: 'outlet', name: '', ceiling: 2.4, types: true, ports: true, lower: false, sizes: /** @type {Record<string, any>} */ (Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, { width: x.width, depth: x.depth, height: x.height, at: x.at || 0 }]))) });

    /** A storey's plane: its origin in the world and the angle of its X axis. @param {any} x */
    const planeOf = (x) => { const f = x && x.frame; return f && Array.isArray(f.origin) ? { origin: f.origin.map(Number), angle: Number(f.angle) || 0 } : { origin: [0, 0, Number(x && x.elevation) || 0], angle: 0 }; };
    /** The walls that the change set makes on a storey, as data/devices sideAt takes them. @param {any[]} ops @param {string|null} storey @param {any[]} types */
    function waiting(ops, storey, types) {
      return ops.filter((op) => op.tool === 'create_wall' && op.ref && (op.storey || null) === storey && !op.through && op.start && op.end).flatMap((op) => {
        const type = op.type ? types.find((x) => String(x.ref) === String(op.type)) || {} : {}; const w = (Number(op.thickness || type.thickness || type.width) || 0.2) / 2; const [a, b] = [op.start, op.end];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0)) return []; const n = [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w];
        return [{ id: op.ref, name: op.name || '', ring: [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]] }];
      });
    }

    /** @param {any} kit what the tool takes from model-tools */
    function create(kit) {
      const o = defaults(); const { s, options } = kit; const read = fitout.reader(kit); const own = () => o.sizes[o.kind]; const kind = () => KINDS[o.kind];
      const later = () => moves.settled((options.pending || options.ops || (() => []))() || [], options.pieceTypes ? options.pieceTypes() : []);
      let kept = /** @type {any} */ (null);
      /**
       * The storey's walls, openings and ceilings with the steps that wait. A sketch, drawn at every move of the pointer, takes them as they
       * were read while the plan and the steps are the same; what is placed reads them anew. @param {boolean} [light]
       */
      function standing(light = false) {
        const read = options.planOf && kit.storey() ? options.planOf(kit.keyOf(kit.storey())) : null; const ops = (options.pending || options.ops || (() => []))() || []; const storey = kit.storeyArg();
        if (light && kept && kept.read === read && kept.storey === storey && kept.on === kind().on && kept.ops.length === ops.length && kept.ops.every((/** @type {any} */ op, /** @type {number} */ i) => op === ops[i])) return kept.now;
        const types = options.types ? options.types() : []; const now = hosts.of(read ? kit.inPlane(read) : null, ops, (op) => (op.storey || null) === storey, types);
        now.walls = now.walls.concat(waiting(later(), storey, types));
        // The slab or the roof over the storey often belongs to one above it, of the same building.
        const here = kit.storey(); const home = read && read.building; const to = planeOf(here);
        if (kind().on === 'ceiling') for (const x of here && kit.storeys ? kit.storeys() : []) {
          const from = planeOf(x); if (x === here || from.origin[2] <= to.origin[2] + 0.5) continue;
          const key = kit.keyOf(x); const above = options.planOf ? options.planOf(key) : null; if (above && above.building !== home) continue;
          now.ceilings.push(...hosts.seenFrom(hosts.of(above, ops, (op) => (op.storey || null) === key, types).ceilings, from, to));
        }
        kept = { read, storey, on: kind().on, ops: ops.slice(), now };
        return now;
      }
      /** Where a pointer is: on the surface under it in 3D, with its height when it is seen from below (a ceiling), else on the storey's plane. @param {any} view @param {number} x @param {number} y @returns {{q: number[], z: number|null, id: any}|null} */
      function under(view, x, y) {
        const hit = view && view.snapIn3d ? view.snapIn3d(x, y, { snap: false }) : null;
        if (hit) { const p = kit.fromModel(hit.at); return { q: p.slice(0, 2), z: view.rayIfc && view.rayIfc(x, y).direction[2] > 0 ? p[2] : null, id: view.pickAt(x, y) }; }
        const q = kit.planPoint(view, x, y); return q ? { q, z: null, id: null } : null;
      }
      /** Whether the element would stand in an opening of the wall. @param {any[]} voids @param {any} side */
      function inOpening(voids, side) {
        const z = own().at; const p = [side.foot[0] - side.out[0] * 0.01, side.foot[1] - side.out[1] * 0.01];
        return voids.some((v) => String(v.wall) === String(side.wall.id) && v.low < z && v.high > z && devices.inside(p, v.ring));
      }
      /** What a place gives: the foot and the way out, or why not. @param {{q: number[], z: number|null, id: any, covering?: any}} place @param {boolean} [light] @returns {any} */
      function found(place, light) {
        if (kind().on === 'ceiling') {
          // What is seen from below says itself where it is; from above it is the plan that knows the ceiling.
          const over = place.z === null ? hosts.ceilingAt(standing(light).ceilings, place.q, own().width / 2) : null;
          // A height the person has given is kept where it is lower: what hangs down from the ceiling.
          return { at: place.q, out: null, z: place.z !== null ? place.z : over && over.z !== null ? (o.lower ? Math.min(over.z, o.ceiling) : over.z) : o.ceiling, host: over ? over.id : null };
        }
        const { voids, walls } = standing(light); const hit = place.id !== null && walls.some((/** @type {any} */ w) => String(w.id) === String(place.id)) ? place.id : null;
        const side = devices.sideAt(walls, place.q, { width: own().width, only: hit });
        if (!side) return { no: t('devices.err.nowall') };
        return inOpening(voids, side) ? { no: t('devices.err.opening', { wall: side.wall.name || t('devices.wall') }) } : { at: side.foot, out: side.out, z: own().at, host: side.wall.id };
      }
      /** The element there, with its type and what it is nested in. @param {{q: number[], z: number|null, id: any, covering?: any}} place @returns {boolean} */
      function put(place) {
        // What a click placed before the model was read is made with the choices of that click.
        const chosen = Object.assign({}, o, { sizes: JSON.parse(JSON.stringify(o.sizes)) });
        return read.put(() => { const now = Object.assign({}, o); Object.assign(o, chosen); try { return make(place); } finally { Object.assign(o, now); } });
      }
      /** @param {any} place @returns {boolean} */
      function make(place) {
        // IFC2X3 has these only as types of a flow terminal, which the core does not make here.
        if (/^IFC2X3/i.test(options.schema ? options.schema() || '' : '')) { s.error = t('devices.err.schema'); return false; }
        const got = found(place);
        if (got.no) { s.error = got.no; return false; }
        const word = t('devices.kind.' + o.kind); const step = Object.assign(devices.stepOf(o.kind, own(), { storey: kit.storeyArg(), name: o.name.trim() || word, at: got.at, z: got.z, out: got.out }), { word });
        const host = got.host !== null ? got.host : place.covering || null; const steps = /** @type {any[]} */ ([step]);
        if (host !== null) steps.push({ tool: 'nest_elements', args: (/** @type {string[]} */ refs) => ({ ids: [refs[0]], host }) });
        const all = o.ports ? fitout.ported(steps, { ceiling: kind().on === 'ceiling' }) : steps;
        const ready = o.types ? fitout.typed(all, later(), options.pieceTypes ? options.pieceTypes() : []) : [{ tool: step.tool, args: step.args }, ...all.slice(1)];
        return kit.addAll(ready);
      }
      /** A click on the view. @param {any} view @param {number} x @param {number} y */
      function click(view, x, y) {
        s.error = '';
        const place = under(view, x, y); if (!place) return;
        const ceiling = place.id !== null && view.typeOf && (place.z === null ? /^IfcCovering$/i : /^Ifc(Covering|Slab|Roof)$/i).test(String(view.typeOf(place.id) || '')) ? place.id : null;
        put(Object.assign(place, { covering: ceiling }));
      }
      /** What a click would place, from above: the element's outline and its symbol. */
      function sketch() {
        const p = s.pointer; const place = p && s.hover ? under(options.handle(), p.x, p.y) : null; if (!place) return [];
        const got = found(place, true); if (got.no) return [];
        const symbol = devices.linesOf(kind().symbol, got.at, got.out, 0.3).map((pts) => ({ pts }));
        if (!got.out) return symbol;
        const n = got.out; const { width, depth } = own(); const at = (/** @type {number} */ x, /** @type {number} */ y) => [got.at[0] + n[1] * x + n[0] * y, got.at[1] - n[0] * x + n[1] * y];
        return [{ pts: [at(-width / 2, 0), at(-width / 2, depth), at(width / 2, depth), at(width / 2, 0)] }].concat(symbol);
      }
      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: t(`devices.${key}.tip`), 'data-model-tools-build': 'devices.' + key }, more || {});
      const num = (/** @type {string} */ key, /** @type {any} */ from, /** @type {string} */ field, /** @type {string} */ step) => kit.num(t('devices.' + key), from[field], attr(key, { step }), (/** @type {number} */ v) => { from[field] = v; if (field === 'ceiling') o.lower = true; kit.render(); });
      function fields() {
        const z = own(); const wall = kind().on === 'wall';
        return [basic.select(t('devices.kind'), Object.keys(KINDS).map((k) => ({ value: k, label: t('devices.kind.' + k) })), o.kind, (/** @type {string} */ v) => { o.kind = v; s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr('kind'))),
          wall ? num('at', z, 'at', '0.1') : num('ceiling', o, 'ceiling', '0.1'), num(kind().round ? 'across' : 'width', z, 'width', '0.01')];
      }
      function more() {
        const yes = (/** @type {'types'|'ports'} */ key) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label: t('devices.' + key) }, attr(key)))); el.checked = o[key]; el.addEventListener('change', () => { o[key] = !!el.checked; kit.render(); }); return el; };
        return [...(kind().round ? [] : [num('depth', own(), 'depth', '0.01')]), num('height', own(), 'height', '0.01'), yes('types'), yes('ports'), kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-build': 'devices.name' })];
      }
      const step = () => (read.waiting() ? 'model.edit.fitout.reading' : 'devices.step.' + kind().on);
      const choices = (/** @type {(key: string, value: any) => string} */ say) => [t('devices.kind.' + o.kind), kind().on === 'wall' ? say('devices.at', own().at) : say('devices.ceiling', o.ceiling)];
      return { state: o, place: (/** @type {number[]} */ q) => { put({ q, z: null, id: null }); }, click, sketch, fields, more, step, choices };
    }
    return { defaults, create };
  });
})();
