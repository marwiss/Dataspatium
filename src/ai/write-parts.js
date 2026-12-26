// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The operations of catalogue 1.51.0 (core 1.60.0) for ai/write-tools: an opening moved to another wall (move_opening), doors and
 * windows flipped (flip_fill), floorings and ceilings fitted to their rooms again (update_coverings), and what the parts of an element
 * are made of (set_constituents) and called (set_shape_aspect). `build` checks a call as far as the change set shows it and gives the
 * step, with only what is given on it; what needs the model is the core's to check. `describe` says the step in the person's language.
 * A message never quotes what was sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-parts', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    const { LIMITS, ENUMS } = catalogue;
    const FIELDS = ['name', 'material', 'fraction', 'category', 'description'];
    const FLIGHTS = { IfcStairFlight: 'stair', IfcRampFlight: 'ramp' }; const WHOLES = ['IfcStair', 'IfcRamp'];
    const PICTURE = /^(?!.*(?:^|\/)\.{1,2}\/)[^\\/:?#][^\\:?#]*\.(png|jpe?g|gif|bmp)$/i;

    /** @param {any} h ai/write-tools' helpers: given, finite, number, idOrRef, idList, idsText, fmt */
    function create(h) {
      const { given, finite, number, fmt, idsText } = h;
      /** A text within the limit, '' for an empty one, null when not given. @param {any} a @param {string} key @param {string} [at] */
      function text(a, key, at = '') {
        if (a[key] === null || a[key] === undefined) return null;
        const v = typeof a[key] === 'string' ? a[key].trim() : null;
        if (v === null || v.length > LIMITS.text_length) throw new Error(`${at}${key} is a text of at most ${LIMITS.text_length} characters, or null`);
        return v;
      }
      /** true, or null when not given or false. */
      function yes(a, key) {
        if (a[key] === null || a[key] === undefined || a[key] === false) return false;
        if (a[key] !== true) throw new Error(`${key} must be true, false or null`);
        return true;
      }
      const unique = (/** @type {any[]} */ ids) => ids.filter((x, i) => ids.findIndex((y) => String(y) === String(x)) === i);
      const one = (cs, a, key, what) => { if (!given(a[key])) throw new Error(`${key} is required: ${what}`); return h.idOrRef(cs, a[key], key); };
      /** set_constituents' list. @param {any} v */
      function constituents(v) {
        if (!Array.isArray(v) || !v.length || v.length > LIMITS.max_constituents) throw new Error(`constituents is a list of 1 to ${LIMITS.max_constituents} {${FIELDS.join(', ')}}, or null`);
        const names = new Set(); let total = 0;
        const out = v.map((x, i) => {
          const at = `constituents[${i}]`;
          if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((k) => !FIELDS.includes(k))) throw new Error(`${at} is {${FIELDS.join(', ')}}`);
          const c = /** @type {any} */ ({});
          const own = text(x, 'name', at + '.'); const material = text(x, 'material', at + '.');
          if (!material) throw new Error(`${at} needs material, the name of a material`);
          if (own) c.name = own;
          c.material = material;
          if (names.has(own || material)) throw new Error(`${at}: two constituents have the same name; the name says which part of the element it is`);
          names.add(own || material);
          if (given(x.fraction)) {
            if (!finite(x.fraction) || x.fraction <= 0 || x.fraction > 1) throw new Error(`${at}.fraction is a share of the whole, more than 0 and at most 1, or null`);
            c.fraction = x.fraction; total += x.fraction;
          }
          for (const key of ['category', 'description']) { const s = text(x, key, at + '.'); if (s) c[key] = s; }
          return c;
        });
        if (total > 1 + 1e-6) throw new Error(`the fractions add up to ${Math.round(total * 1e6) / 1e6}; together they are at most 1`);
        return out;
      }
      /**
       * stair.tread_thickness, riser_thickness and stringers: a stair of boards with its strings (catalogue 1.51.0), onto `out` when given.
       * @param {any} s @param {any} out @param {number|null} riser @param {number|null} tread
       */
      function stairBuild(s, out, riser, tread) {
        const num = (key) => { try { return number(s, key, { positive: true }); } catch (e) { throw new Error('stair.' + String((e && e.message) || e)); } };
        const board = num('tread_thickness'); const closed = num('riser_thickness');
        if (closed !== null && board === null) throw new Error('stair.riser_thickness is the boards between treads: give tread_thickness too');
        if (board !== null && riser !== null && board > riser - 0.01 + 1e-9) throw new Error(`stair.tread_thickness must leave at least 0.01 m under a riser of ${fmt(riser)} m`);
        if (closed !== null && tread !== null && closed > tread - 0.01 + 1e-9) throw new Error('stair.riser_thickness must be less than the tread length');
        if (board !== null) out.tread_thickness = board;
        if (closed !== null) out.riser_thickness = closed;
        const nose = given(s.nosing) && s.nosing !== 0 ? num('nosing') : null;
        if (nose !== null && tread !== null && nose > tread - 0.01 + 1e-9) throw new Error(`stair.nosing (${fmt(nose)} m) must be less than the tread length (${fmt(tread)} m)`);
        if (nose !== null) out.nosing = nose;
        if (given(s.stringers)) out.stringers = h.forms.stringers(s.stringers, false);
      }
      /** An IfcStair or IfcRamp without a flight, for flights that name it as their part_of. */
      const isWhole = (op) => WHOLES.includes(op.ifc_class);
      /**
       * create_element's flights, wholes without one and components nested in an element (catalogue 1.51.0). @param {any} cs @param {any} a
       * @param {any} op the step with its common fields @param {any} k stairOf, rampOf, wholeRef, typed @returns {boolean} whether the step is ready
       */
      function element(cs, a, op, k) {
        const key = FLIGHTS[op.ifc_class];
        if (given(a.nested_in)) {
          if (given(a.part_of) || given(a.host)) throw new Error('an element is nested in one, a part of one or covers one: give one of nested_in, part_of and host');
          if (op.storey) throw new Error("a component lies on its host's storey; leave storey null");
          op.nested_in = k.wholeRef(cs, a.nested_in, 'nested_in', ['create_element', 'create_wall', 'create_slab', 'create_roof', 'create_assembly', 'create_footings']);
        }
        if (key) {
          const other = key === 'stair' ? 'ramp' : 'stair';
          if (given(a.shape) || given(a[other]) || given(a.curtain) || given(a.host)) throw new Error(`an ${op.ifc_class} takes ${key}, not shape, ${other}, curtain or host`);
          // A flight of a stair may wind (catalogue 1.128.0); its landings and other flights are the stair's own parts.
          const winds = key === 'stair' && a.stair && given(a.stair.winders) && a.stair.winders !== 0;
          const wrong = (winds ? ['landing', 'spiral'] : ['landing', 'turn', 'first', 'angle', 'spiral', 'winders', 'more_turns']).filter((f) => a[key] && given(a[key][f]));
          if (wrong.length) throw new Error(`one flight has no ${wrong.join(' or ')}: make the landing as a slab with part_of (create_slab), and the next flight by itself`);
          if (given(a.part_of)) {
            op.part_of = k.wholeRef(cs, a.part_of, 'part_of', ['create_element']);
            const whole = h.stepOf(cs, op.part_of); const wanted = key === 'stair' ? 'IfcStair' : 'IfcRamp';
            if (whole && whole.ifc_class !== wanted) throw new Error(`part_of ${op.part_of} is an ${whole.ifc_class}; an ${op.ifc_class} is a part of an ${wanted}`);
          }
          op.at = h.point(a.at, 'at');
          op[key] = key === 'stair' ? k.stairOf(a.stair) : k.rampOf(a.ramp);
          if (op.stair && op.stair.stringers && !op.part_of) throw new Error('stringers are parts of the stair beside its flights: give part_of, or leave stair.stringers null');
          if (op.stair && op.stair.end) op.rotation = given(a.rotation) ? a.rotation : null;
          return true;
        }
        if (!isWhole(op) || given(a.stair) || given(a.ramp) || given(a.shape) || !op.predefined_type) return false;
        if (given(a.part_of) || given(a.host) || given(a.curtain)) throw new Error('a stair or a ramp is not part_of another element and covers nothing, so part_of and host must be null');
        if (given(a.at)) op.at = h.point(a.at, 'at');
        return true;
      }
      /** create_slab_opening over a stair: the hole that keeps clear_height above it. @returns {boolean} whether the step is ready */
      function stairway(cs, a, op, wholeRef) {
        if (!given(a.stair)) { for (const key of ['clear_height', 'margin']) if (given(a[key])) throw new Error(`${key} is for an opening over a stair: give stair too`); return false; }
        if (['outline', 'at', 'width', 'length', 'depth', 'side'].some((key) => given(a[key]))) throw new Error('an opening over a stair is worked out from it: leave outline, at, width, length, depth and side null');
        const stair = wholeRef(cs, a.stair, 'stair', ['create_element']); const made = h.stepOf(cs, stair);
        if (made && made.ifc_class !== 'IfcStair') throw new Error(`stair ${stair} is an ${made.ifc_class}, not an IfcStair`);
        op.stair = stair;
        op.clear_height = number(a, 'clear_height', { required: true, positive: true });
        const margin = number(a, 'margin');
        if (margin !== null && margin < 0) throw new Error('margin must be 0 or more metres');
        if (margin !== null) op.margin = margin;
        return true;
      }
      /** A text of up to 2000 characters (a classification's descriptions), or null. */
      function longText(a, key) {
        if (!given(a[key])) return null;
        if (typeof a[key] !== 'string' || a[key].length > LIMITS.library_length) throw new Error(`${key} is a text of at most ${LIMITS.library_length} characters, or null`);
        return a[key].trim() || null;
      }
      /** A step [dx, dy, dz], not all zero. */
      function vector(v, key) {
        if (!Array.isArray(v) || v.length !== 3 || !v.every(finite)) throw new Error(`${key} must be [dx, dy, dz] in metres`);
        if (!v.some((x) => Math.abs(x) > 1e-9)) throw new Error(`${key} must not be [0, 0, 0]`);
        return v.slice();
      }
      function count(v, key) {
        if (!Number.isInteger(v) || v < 1 || v > LIMITS.max_array) throw new Error(`${key} must be a whole number from 1 to ${LIMITS.max_array}, or null`);
        return v;
      }
      const BUILD = {
        create_plan_symbols(cs, a) {
          const op = /** @type {any} */ ({ tool: 'create_plan_symbols' });
          if (a.ids !== null && a.ids !== undefined) op.ids = h.idList(cs, a.ids);
          for (const key of ['replace', 'remove']) if (yes(a, key)) op[key] = true;
          if (op.replace && op.remove) throw new Error('give replace or remove, not both');
          return op;
        },
        edit_array(cs, a) {
          const op = /** @type {any} */ ({ tool: 'edit_array', id: one(cs, a, 'id', 'the assembly or the group that holds the row') });
          if (given(a.count)) op.count = count(a.count, 'count');
          if (given(a.step)) op.step = vector(a.step, 'step');
          if (given(a.rows)) {
            if (typeof a.rows !== 'object' || Array.isArray(a.rows) || Object.keys(a.rows).some((k) => !['count', 'step'].includes(k))) throw new Error('rows must be {count, step}, or null');
            const rows = /** @type {any} */ ({});
            if (given(a.rows.count)) rows.count = count(a.rows.count, 'rows.count');
            if (given(a.rows.step)) rows.step = vector(a.rows.step, 'rows.step');
            if (Object.keys(rows).length) op.rows = rows;
          }
          if (Object.keys(op).length === 2) throw new Error('nothing to change: give count, step or rows');
          if (yes(a, 'confirm')) op.confirm = true;
          return op;
        },
        set_surface_texture(cs, a) {
          const op = /** @type {any} */ ({ tool: 'set_surface_texture', id: one(cs, a, 'id', 'the terrain or the element with the surface') });
          if (yes(a, 'remove')) {
            if (['image', 'extent', 'coordinates', 'repeat'].some((key) => given(a[key]))) throw new Error('remove takes the picture off: leave the other fields null');
            return Object.assign(op, { remove: true });
          }
          const image = text(a, 'image');
          if (!image || !PICTURE.test(image)) throw new Error('image is the picture\'s file name relative to the IFC file, such as ortho.jpg or textures/ortho.png: no address, no path from the root or upwards');
          op.image = image;
          if (given(a.extent) === given(a.coordinates)) throw new Error('give extent (where the picture lies in the plan) or coordinates (one [u, v] a point), one of them');
          if (given(a.extent)) {
            const e = a.extent;
            if (typeof e !== 'object' || Array.isArray(e) || Object.keys(e).some((k) => !['origin', 'width', 'height', 'rotation'].includes(k))) throw new Error('extent must be {origin: [x, y], width, height, rotation}');
            op.extent = { origin: h.point(e.origin, 'extent.origin'), width: number(e, 'width', { required: true, positive: true }), height: number(e, 'height', { required: true, positive: true }) };
            const turned = number(e, 'rotation', { unit: 'degrees' }); if (turned) op.extent.rotation = turned;
          } else {
            if (!Array.isArray(a.coordinates) || a.coordinates.length < 3 || a.coordinates.length > LIMITS.max_terrain_points || a.coordinates.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(finite))) throw new Error('coordinates must be one [u, v] for each point of the surface');
            op.coordinates = a.coordinates.map((p) => p.slice());
          }
          if (yes(a, 'repeat')) op.repeat = true;
          return op;
        },
        move_opening(cs, a) {
          const op = /** @type {any} */ ({ tool: 'move_opening', id: one(cs, a, 'id', 'the opening, or the door or window in it'), wall_id: one(cs, a, 'wall_id', 'the wall it goes to') });
          if (String(op.id) === String(op.wall_id)) throw new Error('id and wall_id are the same element');
          for (const key of ['offset', 'sill']) { const v = number(a, key); if (v !== null) op[key] = v; }
          return op;
        },
        flip_fill(cs, a) {
          const flip = given(a.flip) ? String(a.flip).trim().toLowerCase() : '';
          if (!ENUMS.fill_flips.includes(flip)) throw new Error('flip must be side (it opens toward the other face), hand (its hinges at the other jamb) or both');
          return { tool: 'flip_fill', ids: h.idList(cs, a.ids), flip };
        },
        swap_fill(cs, a) {
          const op = /** @type {any} */ ({ tool: 'swap_fill', id: one(cs, a, 'id', 'the door or the window, or its opening') });
          if (given(a.fill)) { op.fill = String(a.fill).trim().toLowerCase(); if (!['door', 'window'].includes(op.fill)) throw new Error('fill must be door, window or null'); }
          if (given(a.type)) op.type = h.idOrRef(cs, a.type, 'type');
          for (const key of ['width', 'height']) { const v = number(a, key, { positive: true }); if (v !== null) op[key] = v; }
          const sill = number(a, 'sill'); if (sill !== null) op.sill = sill;
          if (given(a.side)) { op.side = String(a.side).trim().toLowerCase(); if (!['left', 'right'].includes(op.side)) throw new Error("side must be left or right, seen from the wall's start toward its end, or null"); }
          const called = text(a, 'name'); if (called) op.name = called;
          if (given(a.operation)) { op.operation = String(a.operation).trim().toUpperCase(); if (op.fill === 'window' || !/^[A-Z][A-Z_]{0,59}$/.test(op.operation)) throw new Error('operation is how a door opens, a value of IfcDoorTypeOperationEnum such as SINGLE_SWING_LEFT; leave it null for a window'); }
          return op;
        },
        set_revisions(_cs, a) {
          const doc = text(a, 'document');
          if (!doc) throw new Error('document is required: the identification of a sheet or a drawing');
          if (!Array.isArray(a.revisions) || a.revisions.length > LIMITS.max_revisions) throw new Error(`revisions is a list of at most ${LIMITS.max_revisions} {revision, date, description}, the oldest first; [] takes the earlier ones away`);
          const met = new Set();
          return Object.assign({ tool: 'set_revisions', document: doc, revisions: a.revisions.map((/** @type {any} */ x, /** @type {number} */ i) => {
            const at = `revisions[${i}]`;
            if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((k) => !['revision', 'date', 'description', 'status'].includes(k))) throw new Error(`${at} is {revision, date, description, status}`);
            const r = /** @type {any} */ ({ revision: text(x, 'revision', at + '.') });
            if (!r.revision) throw new Error(`${at}.revision is required`);
            if (met.has(r.revision.toLowerCase())) throw new Error(`the revision ${r.revision} is given twice`);
            met.add(r.revision.toLowerCase());
            const day = text(x, 'date', at + '.'); const time = day ? new Date(day + 'T00:00:00Z') : null;
            if (time && (!/^\d{4}-\d\d-\d\d$/.test(String(day)) || Number.isNaN(time.getTime()) || time.toISOString().slice(0, 10) !== day)) throw new Error(`${at}.date must be a day as YYYY-MM-DD, or null`);
            if (day) r.date = day;
            const said = text(x, 'description', at + '.'); if (said) r.description = said;
            const status = String(text(x, 'status', at + '.') || '').toUpperCase();
            if (status && !ENUMS.document_statuses.includes(status)) throw new Error(`${at}.status must be one of ${ENUMS.document_statuses.join(', ')}, or null`);
            if (status) r.status = status;
            return r;
          }) }, a.adopt === true ? { adopt: true } : {});
        },
        // Rooms follow the walls (catalogue 1.60.0, P-906).
        split_space(cs, a) {
          const op = /** @type {any} */ ({ tool: 'split_space', id: one(cs, a, 'id', 'the space (IfcSpace) that walls divide'), rooms: null });
          if (a.rooms === null || a.rooms === undefined) return op;
          if (!Array.isArray(a.rooms) || !a.rooms.length || a.rooms.length > LIMITS.max_rooms) throw new Error(`rooms is a list of 1 to ${LIMITS.max_rooms} {number, name}, the largest new room first, or null for free numbers`);
          const met = new Set();
          op.rooms = a.rooms.map((/** @type {any} */ x, /** @type {number} */ i) => {
            const at = `rooms[${i}]`;
            if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((k) => !['number', 'name'].includes(k))) throw new Error(`${at} is {number, name}`);
            const number = text(x, 'number', at + '.') || null;
            if (number && number.length > LIMITS.room_number_length) throw new Error(`${at}.number is at most ${LIMITS.room_number_length} characters`);
            if (number && met.has(number)) throw new Error(`${at} has the number of a room before it; a room number is unique in the building`);
            met.add(number);
            return { number, name: text(x, 'name', at + '.') || null };
          });
          return op;
        },
        join_spaces(cs, a) {
          const ids = h.idList(cs, a.ids);
          if (new Set(ids.map(String)).size < 2) throw new Error('ids must be two spaces or more, which become one');
          return { tool: 'join_spaces', ids };
        },
        fit_spaces(cs, a) { return { tool: 'fit_spaces', ids: unique(h.idList(cs, a.ids)) }; },
        // Wholes in wholes (catalogue 1.62.0, P-944 to P-947).
        remove_from_assembly(cs, a) {
          const op = /** @type {any} */ ({ tool: 'remove_from_assembly', ids: unique(h.idList(cs, a.ids)) });
          if (given(a.to)) {
            if (!['storey', 'whole'].includes(a.to)) throw new Error('to is storey (null: the parts stand in the storey again) or whole (they become parts of the whole above theirs)');
            if (a.to === 'whole') op.to = 'whole';
          }
          return op;
        },
        update_alike_assemblies(cs, a) {
          const op = /** @type {any} */ ({ tool: 'update_alike_assemblies', id: one(cs, a, 'id', 'the assembly that the others of its type are made like') });
          if (a.ids !== null && a.ids !== undefined) {
            op.ids = unique(h.idList(cs, a.ids));
            if (op.ids.some((/** @type {any} */ x) => String(x) === String(op.id))) throw new Error('ids names the others, not the assembly they are made like');
          }
          if (yes(a, 'confirm')) op.confirm = true;
          return op;
        },
        release_assemblies: (cs, a) => ({ tool: 'release_assemblies', ids: unique(h.idList(cs, a.ids)) }),
        update_coverings(cs, a) {
          const op = /** @type {any} */ ({ tool: 'update_coverings', ids: h.idList(cs, a.ids) });
          const height = number(a, 'height', { positive: true });
          if (height !== null && height > LIMITS.max_depth) throw new Error(`height is at most ${LIMITS.max_depth} m`);
          if (height !== null) op.height = height;
          if (yes(a, 'under_slab')) op.under_slab = true;
          if (op.under_slab && height !== null) throw new Error('give height or under_slab, not both');
          if (yes(a, 'from_foot')) op.from_foot = true;
          // The insulation of pipes and ducts (core 1.92.0).
          const thickness = number(a, 'thickness', { positive: true });
          if (thickness !== null && thickness > LIMITS.max_layers_thickness) throw new Error(`thickness is at most ${fmt(LIMITS.max_layers_thickness)} m`);
          if (thickness !== null && (height !== null || op.under_slab)) throw new Error('thickness is for the insulation of pipes and ducts, height and under_slab for the finishes of a room: one step for each');
          if (thickness !== null) op.thickness = thickness;
          return op;
        },
        /** The service space of an element (core 1.92.0): a box in its own axes, `at` the middle of its underside; null takes it away. */
        set_clearance(cs, a) {
          const op = /** @type {any} */ ({ tool: 'set_clearance', id: one(cs, a, 'id', 'the element that the space is for'), box: null });
          const name = text(a, 'name'); if (name) op.name = name;
          if (!given(a.box)) return op;
          const b = a.box;
          if (typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some((k) => !['x', 'y', 'depth', 'at'].includes(k))) throw new Error('box is {x, y, depth, at}, or null to take the space away');
          for (const key of ['x', 'y', 'depth']) if (!finite(b[key]) || !(b[key] > 0) || b[key] > LIMITS.max_depth) throw new Error(`box.${key} is metres, more than 0 and at most ${fmt(LIMITS.max_depth)}`);
          if (!Array.isArray(b.at) || b.at.length !== 3 || !b.at.every(finite)) throw new Error("box.at is [x, y, z] in the element's own axes, metres: the middle of the underside of the box");
          op.box = { x: b.x, y: b.y, depth: b.depth, at: b.at.slice() };
          return op;
        },
        set_constituents(cs, a) {
          const op = /** @type {any} */ ({ tool: 'set_constituents' });
          if (Number.isInteger(a.set) && a.set > 0) op.set = a.set; else { const set = text(a, 'set'); if (set) op.set = set; }
          const name = text(a, 'name'); if (name) op.name = name;
          const said = text(a, 'description'); if (said || (said === '' && op.set !== undefined)) op.description = said;
          if (a.constituents !== null && a.constituents !== undefined) op.constituents = constituents(a.constituents);
          if (Array.isArray(a.ids) && a.ids.length) op.ids = h.idList(cs, a.ids);
          if (op.set === undefined && !(op.name && op.constituents)) throw new Error('a new constituent set needs name and constituents; name an existing one in set to change it');
          if (op.set !== undefined && Object.keys(op).length < 3) throw new Error('nothing to change: give name, description, constituents or ids');
          return op;
        },
        set_shape_aspect(cs, a) {
          const op = /** @type {any} */ ({ tool: 'set_shape_aspect', id: one(cs, a, 'id', 'the element or type whose parts are named'), name: text(a, 'name') });
          if (!op.name) throw new Error("name is required: the part's, the same as a constituent's when it says what the part is made of");
          if (yes(a, 'remove')) {
            if (given(a.items) || given(a.description)) throw new Error('remove takes the name away: leave items and description null');
            return Object.assign(op, { remove: true });
          }
          const said = text(a, 'description'); if (said !== null) op.description = said;
          if (a.items !== null && a.items !== undefined) {
            if (!Array.isArray(a.items) || !a.items.length || a.items.length > LIMITS.max_ids || a.items.some((x) => !Number.isInteger(x) || x < 1) || new Set(a.items).size !== a.items.length) throw new Error('items are the places of the solids in the Body, from 1, each once, or null for all of them');
            op.items = a.items.slice();
          }
          return op;
        },
      };

      const t = (k, p) => D.t(k, p);
      const name = (v) => (typeof v === 'number' ? '#' + v : fmt(v));
      const facts = (parts) => { const s = parts.filter(Boolean).join(', '); return s ? ': ' + s : ''; };
      const partText = (c) => [c.name && c.name !== c.material ? `${c.name} (${c.material})` : c.material, c.fraction ? fmt(Math.round(c.fraction * 1e4) / 100) + ' %' : ''].filter(Boolean).join(' ');
      /** A stair of boards and its strings, after its measures. @param {any} s */
      const buildText = (s) => (!s ? '' : (s.tread_thickness ? t('ai.change.stair.tread_thickness', { value: fmt(s.tread_thickness) }) : '') + (s.riser_thickness ? t('ai.change.stair.riser_thickness', { value: fmt(s.riser_thickness) }) : '') + (s.nosing ? t('ai.change.stair.nosing', { value: fmt(s.nosing) }) : '')
        + (s.stringers ? ', ' + h.forms.stringersText(s.stringers) : ''));
      const stepText = (v) => v.map(fmt).join(' × ');
      const rowText = (k, r) => [given(r.count) ? t(`ai.change.edit_array.${k}`, { n: r.count }) : null, r.step ? t(`ai.change.edit_array.${k}.step`, { step: stepText(r.step) }) : null].filter(Boolean).join(', ');
      const DESCRIBE = {
        create_plan_symbols: (op) => t('ai.change.create_plan_symbols' + (op.remove ? '.remove' : ''), { ids: op.ids ? idsText(op.ids) : t('ai.change.create_plan_symbols.all') }) + (op.replace ? t('ai.change.create_plan_symbols.replace') : ''),
        edit_array: (op) => t('ai.change.edit_array', { id: name(op.id) }) + facts([rowText('along', op), op.rows ? rowText('rows', op.rows) : null]),
        set_surface_texture: (op) => (op.remove ? t('ai.change.set_surface_texture.remove', { id: name(op.id) }) : t('ai.change.set_surface_texture', { id: name(op.id), image: op.image })
          + (op.extent ? facts([t('ai.change.set_surface_texture.extent', { width: fmt(op.extent.width), height: fmt(op.extent.height), x: fmt(op.extent.origin[0]), y: fmt(op.extent.origin[1]) })]) : '')),
        move_opening: (op) => t('ai.change.move_opening', { id: name(op.id), wall: name(op.wall_id) }) + facts([op.offset !== undefined ? t('ai.change.move_opening.offset', { value: fmt(op.offset) }) : null, op.sill !== undefined ? t('ai.change.move_opening.sill', { value: fmt(op.sill) }) : null]),
        flip_fill: (op) => t('ai.change.flip_fill.' + op.flip, { ids: idsText(op.ids) }),
        swap_fill: (op) => t('ai.change.swap_fill' + (op.fill ? '.' + op.fill : op.operation && !op.type ? '.operation' : ''), { id: name(op.id) }) + facts([op.operation ? t('ai.change.opens', { operation: h.opensAs(op.operation) }) : null, given(op.type) ? t('ai.change.swap_fill.type', { type: name(op.type) }) : null, given(op.width) ? t('ai.change.swap_fill.width', { value: fmt(op.width) }) : null,
          given(op.height) ? t('ai.change.swap_fill.height', { value: fmt(op.height) }) : null, given(op.sill) ? t('ai.change.move_opening.sill', { value: fmt(op.sill) }) : null, op.side ? t('ai.change.swap_fill.side.' + op.side) : null, op.name ? t('ai.change.edit.name', { name: op.name }) : null]),
        set_revisions: (op) => (op.revisions.length ? t('ai.change.set_revisions', { document: op.document }) + facts([op.revisions.slice(-8).map((r) => [r.revision, r.date, r.description, r.status ? t('drawing.doc.status.' + r.status.toLowerCase()) : ''].filter(Boolean).join(' ')).join('; '), op.adopt ? t('ai.change.set_revisions.adopt') : null]) : t('ai.change.set_revisions.none', { document: op.document })),
        split_space: (op) => t('ai.change.split_space', { id: name(op.id) }) + facts([(op.rooms || []).map((r, i) => [(op.refs || [])[i], r.number, r.name].filter(Boolean).join(' ')).join(', ')]),
        join_spaces: (op) => t('ai.change.join_spaces', { ids: idsText(op.ids) }),
        fit_spaces: (op) => t('ai.change.fit_spaces', { ids: idsText(op.ids) }),
        remove_from_assembly: (op) => t(op.to === 'whole' ? 'ai.change.remove_from_assembly.whole' : 'ai.change.remove_from_assembly', { ids: idsText(op.ids) }),
        update_alike_assemblies: (op) => (op.ids ? t('ai.change.update_alike_assemblies.some', { ids: idsText(op.ids), id: name(op.id) }) : t('ai.change.update_alike_assemblies', { id: name(op.id) }))
          + facts([op.confirm ? t('ai.change.update_alike_assemblies.confirm', { id: name(op.id) }) : null]),
        release_assemblies: (op) => t('ai.change.release_assemblies', { ids: idsText(op.ids) }),
        update_coverings: (op) => t(op.thickness !== undefined ? 'ai.change.update_coverings.insulation' : 'ai.change.update_coverings', { ids: idsText(op.ids) }) + facts([op.thickness !== undefined ? t('ai.change.update_coverings.thickness', { value: fmt(op.thickness) }) : null, op.height !== undefined ? t('ai.change.update_coverings.height', { value: fmt(op.height) }) : null, op.under_slab ? t('ai.change.update_coverings.under_slab') : null, op.from_foot ? t('ai.change.update_coverings.from_foot') : null]),
        set_clearance: (op) => t(op.box ? 'ai.change.set_clearance' : 'ai.change.set_clearance.none', { id: name(op.id) }) + (op.box ? facts([t('ai.change.set_clearance.box', { x: fmt(op.box.x), y: fmt(op.box.y), depth: fmt(op.box.depth) })]) : ''),
        set_constituents: (op) => t(op.set === undefined ? 'ai.change.set_constituents' : 'ai.change.set_constituents.change', { name: op.set === undefined ? op.name : name(op.set) }) + facts([op.set !== undefined && op.name ? t('ai.change.edit.name', { name: op.name }) : null,
          op.description !== undefined ? (op.description ? t('ai.change.text.description', { value: op.description }) : t('ai.change.text.description.none')) : null,
          (op.constituents || []).slice(0, 5).map(partText).join(', ') + ((op.constituents || []).length > 5 ? ' …' : ''), op.ids ? t('ai.change.set_constituents.ids', { ids: idsText(op.ids) }) : null]),
        set_shape_aspect: (op) => t(op.remove ? 'ai.change.set_shape_aspect.remove' : 'ai.change.set_shape_aspect', { id: name(op.id), name: op.name })
          + (op.items ? t('ai.change.set_shape_aspect.items', { items: op.items.slice(0, 12).join(', ') + (op.items.length > 12 ? ' …' : '') }) : '') + facts([op.description ? t('ai.change.text.description', { value: op.description }) : op.description === '' ? t('ai.change.text.description.none') : null]),
      };
      return {
        has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool),
        build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a),
        describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op),
        stairBuild, element, stairway, longText, buildText, isWhole,
      };
    }
    return { create };
  });
})();
