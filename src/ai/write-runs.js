// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Catalogue 1.53.0 (core 1.62.0) for ai/write-tools: pipes, ducts and cables along a path with round bends and ports of their own
 * (create_element's shape.bend and ports), a space drawn by its outline (create_spatial's outline and height), and the operations
 * split_segment, create_fitting, append_element, create_wall_framing, create_reinforcing_bar and create_stirrups. Catalogue 1.77.0 (core
 * 1.89.0): insert_in_segment, resize_run and set_run_fall, and create_fitting's cross and cap. Catalogue 1.123.0: create_run. A call is checked as
 * far as it can be without the model; the rest is the core's to check. `describe` says a step in the person's language.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-runs', ['ai/model-ops', 'data/arc-outline'], (/** @type {any} */ catalogue, /** @type {any} */ arcs) => {
    const { LIMITS, ENUMS } = catalogue;
    /** The classes drawn along a path besides IfcBeam and IfcMember; IFC2X3 has only the two of IfcFlow. */
    const RUNS = /^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)(Segment|Fitting)$/;
    /** define_type's kinds since this catalogue, by the class of their elements. */
    const KINDS = { IfcMember: 'member', IfcPipeSegment: 'pipe_segment', IfcPipeFitting: 'pipe_fitting', IfcDuctSegment: 'duct_segment', IfcDuctFitting: 'duct_fitting', IfcCableCarrierSegment: 'cable_carrier_segment',
      IfcCableCarrierFitting: 'cable_carrier_fitting', IfcCableSegment: 'cable_segment', IfcCableFitting: 'cable_fitting', IfcJunctionBox: 'junction_box' };
    /** The sections resize_run gives, with their sizes, and every size. @type {Record<string, string[]>} */
    const SECTIONS = { circle: ['radius'], circle_hollow: ['radius', 'wall'], rectangle: ['x', 'y'], rectangle_hollow: ['x', 'y', 'wall'] };
    const SIZES = ['x', 'y', 'radius', 'wall'];
    /** The steps whose refs a bar or a stirrup may be a part of. */
    const WHOLES = ['create_element', 'create_roof', 'create_assembly', 'create_slab', 'create_wall', 'create_footings', 'create_wall_framing', 'append_element'];

    /** What a layer of a wall or a slab becomes (layers_to_parts). */
    const PARTS = ['frame', 'sheet', 'insulation', 'cladding', 'membrane', 'solid', 'none'];

    /** @param {any} h ai/write-tools' helpers: given, finite, number, point, text, idOrRef, stepOf, libraryOf, libraryName, fmt */
    function create(h) {
      const { given, finite, number, point, text, fmt } = h;
      const t = (k, p) => D.t(k, p);
      const label = (a, key) => { const v = text(a, key); return v && v.trim() ? v.trim() : null; };
      /** A number within limits, or null when not given. @param {any} a @param {string} key @param {number} least @param {number} most @param {any} [options] */
      function within(a, key, least, most, options) {
        const v = number(a, key, options);
        if (v !== null && (v < least - 1e-12 || v > most + 1e-12)) throw new Error(`${key} must be ${fmt(least)} to ${fmt(most)} m`);
        return v;
      }
      function whole(a, key, least, most) {
        if (!given(a[key])) return null;
        if (!Number.isInteger(a[key]) || a[key] < least || a[key] > most) throw new Error(`${key} must be a whole number from ${least} to ${most}, or null`);
        return a[key];
      }
      function word(a, key) {
        if (!given(a[key])) return null;
        const v = String(a[key]).trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9_]*$/.test(v)) throw new Error(`${key} must be a value of the class's list (search_ifc_class gives them), or null`);
        return v;
      }
      /** Puts on the step only what is given, so that a step says no more than was asked for. @param {any} op @param {any} more */
      const put = (op, more) => { for (const [k, v] of Object.entries(more)) if (v !== null && v !== undefined) op[k] = v; return op; };

      // ---- the new fields of create_element and create_spatial ----
      const isRun = (/** @type {string} */ cls) => RUNS.test(cls);
      /** shape.bend, on a checked shape. @param {any} s as sent @param {any} out */
      function bend(s, out) {
        if (!given(s.bend)) return out;
        if (!given(s.path)) throw new Error('shape.bend is the radius of the bends of shape.path; leave it null without a path');
        if (!finite(s.bend) || s.bend <= 0 || s.bend > LIMITS.max_depth) throw new Error(`shape.bend must be a radius in metres above 0 and at most ${LIMITS.max_depth}, measured to the axis`);
        return Object.assign(out, { bend: s.bend });
      }
      /** create_element's ports, onto the step. @param {any} a @param {any} op @param {string} cls */
      function ports(a, op, cls) {
        if (!given(a.ports)) return op;
        const v = a.ports;
        if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => k !== 'flow' && k !== 'system_type')) throw new Error('ports must be {flow, system_type}, or null');
        const line = op.shape && (op.shape.path || op.shape.along === 'x' || (op.shape.along === 'z' && op.shape.profile !== 'polygon'));
        if (!isRun(cls) || !line) throw new Error('ports are for a pipe, duct or cable segment or fitting with a shape along a line; create_port makes one on another element');
        const flow = given(v.flow) ? String(v.flow).trim().toLowerCase() : null;
        if (flow && !ENUMS.run_flows.includes(flow)) throw new Error(`ports.flow must be ${ENUMS.run_flows.join(', ')} or null`);
        const p = op.shape.path;
        if (p && [0, 1, 2].every((k) => Math.abs((p[0][k] || 0) - (p[p.length - 1][k] || 0)) < 1e-9)) throw new Error('a path that closes has no ends for ports; leave ports null');
        op.ports = { flow, system_type: word(v, 'system_type') };
        return op;
      }
      const areaOf = (/** @type {number[][]} */ ring) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      /** create_spatial's outline and height, onto the step. @param {any} a @param {any} op */
      function outline(a, op) {
        if (!given(a.outline) && !given(a.height)) return op;
        if (op.ifc_class !== 'IfcSpace' && op.ifc_class !== 'IfcSpatialZone') throw new Error(`outline and height are for an IfcSpace or an IfcSpatialZone, not ${op.ifc_class}`);
        if (!Array.isArray(a.outline)) throw new Error('height goes with outline, the [x, y] corners of the space in the project\'s coordinates');
        const ring = a.outline.map((p) => h.corner(p, 'outline'));  // arcs too since catalogue 1.86.0
        while (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
        if (ring.length < 3 || ring.length > LIMITS.max_outline) throw new Error(`outline must be 3 to ${LIMITS.max_outline} [x, y] corners in metres, in the project's coordinates`);
        if (areaOf(arcs.chords(ring)) < 0.01) throw new Error('the outline crosses itself or encloses less than 0.01 m²');
        const height = number(a, 'height', { positive: true });
        if (height !== null && height > LIMITS.max_depth) throw new Error(`height is at most ${LIMITS.max_depth} m`);
        return put(Object.assign(op, { outline: ring }), { height });
      }

      // ---- the operations ----
      /** A door or window type that is divided into parts or drawn as one. @param {any} cs @param {any} a */
      function fillType(cs, a) {
        if (!h.given(a.type)) throw new Error('type is required: the ref, GlobalId or id of the door or window type');
        const id = h.idOrRef(cs, a.type, 'type'); const made = h.stepOf(cs, id);
        if (made && !(made.tool === 'define_type' ? ['door', 'window'].includes(made.kind) : /^(append_type|lift_type|define_type_from_element)$/.test(made.tool))) throw new Error(`type must name a door or window type; ${id} is made by ${made.tool}`);
        return id;
      }
      /** A segment named by a ref is one create_element, split_segment or create_fitting made. @param {any} cs @param {any} x @param {string} key */
      function segment(cs, x, key) {
        const id = h.idOrRef(cs, x, key); const made = h.stepOf(cs, id);
        const fits = !made || made.tool === 'split_segment' || made.tool === 'insert_in_segment' || made.tool === 'copy_elements' || made.tool === 'array_elements' || made.tool === 'append_element' || (made.tool === 'create_element' && /^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)Segment$/.test(made.ifc_class));
        if (!fits) throw new Error(`${key} must name a pipe, duct or cable segment (IfcFlowSegment); ${id} is made by ${made.tool}${made.ifc_class ? ' (' + made.ifc_class + ')' : ''}`);
        return id;
      }
      function wholeOf(cs, a) {
        if (!given(a.part_of)) return null;
        const id = h.idOrRef(cs, a.part_of, 'part_of'); const made = h.stepOf(cs, id);
        if (made && !WHOLES.includes(made.tool)) throw new Error(`part_of ${id} is the ${made.tool} step; part_of takes ${WHOLES.join(', ')}`);
        return id;
      }
      /** What a bar and the stirrups share: the core's bar_fields. @param {any} a @param {any} op */
      function bar(a, op) {
        op.diameter = within(a, 'diameter', 0.002, 0.1, { required: true, positive: true });
        const mandrel = number(a, 'mandrel', { positive: true });
        if (mandrel !== null && mandrel > 10) throw new Error('mandrel, the diameter the bar is bent round, is at most 10 m');
        const mark = label(a, 'mark'); const code = label(a, 'shape_code'); let legs = null;
        if (given(a.parameters)) {
          if (!Array.isArray(a.parameters) || !a.parameters.length || a.parameters.length > 20 || a.parameters.some((x) => !finite(x) || x <= 0)) throw new Error('parameters must be 1 to 20 lengths in metres, the measures a, b, c ... of the shape code');
          legs = a.parameters.slice();
        }
        if ((code || legs) && !mark) throw new Error('a shape code belongs to a bar mark, whose type keeps it; give mark');
        if (legs && !code) throw new Error('parameters are the measures of a shape code; give shape_code');
        const surface = given(a.surface) ? String(a.surface).trim().toLowerCase() : null;
        if (surface && !ENUMS.bar_surfaces.includes(surface)) throw new Error('surface must be plain, textured or null');
        return put(op, { mandrel, mark, shape_code: code, parameters: legs, surface, predefined_type: word(a, 'predefined_type'), material: label(a, 'material') });
      }
      const tooMany = (n) => { if (n > LIMITS.max_bars) throw new Error(`the step would make ${n} bars, at most ${LIMITS.max_bars}`); };
      const BUILD = {
        split_segment(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the segment to cut');
          const gap = number(a, 'gap');
          if (gap !== null && (gap < 0 || gap > LIMITS.max_depth)) throw new Error(`gap must be 0 to ${LIMITS.max_depth} m`);
          return put({ tool: 'split_segment', id: segment(cs, a.id, 'id'), at: number(a, 'at', { required: true, positive: true }) }, { gap });
        },
        create_fitting(cs, a) {
          const kind = given(a.kind) ? String(a.kind).trim().toLowerCase() : '';
          if (!ENUMS.fitting_kinds.includes(kind)) throw new Error(`kind must be ${ENUMS.fitting_kinds.join(', ')}`);
          const [least, most] = { tee: [2, 3], cross: [3, 4], cap: [1, 1] }[kind] || [2, 2];
          if (!Array.isArray(a.segments) || a.segments.length < least || a.segments.length > most) {
            throw new Error(`segments must name ${{ tee: 'the segment that runs through and the branch, or its two parts and the branch', cross: 'the segment that runs through and the two branches, or its two parts and the two branches',
              cap: 'the one segment whose end the cap closes' }[kind] || 'the two segments the ' + kind + ' joins'}`);
          }
          const segments = a.segments.map((x) => segment(cs, x, 'segments'));
          if (new Set(segments.map(String)).size !== segments.length) throw new Error(`segments names ${segments[0]} twice`);
          if (given(a.radius) && kind !== 'bend') throw new Error(`radius is for a bend; leave it null for a ${kind}`);
          if (given(a.length) && kind === 'bend') throw new Error('length is for a transition, a tee, a cross or a cap; leave it null for a bend');
          const end = given(a.end) ? String(a.end).trim().toLowerCase() : null;
          if (end && kind !== 'cap') throw new Error(`end is for a cap; leave it null for a ${kind}`);
          if (end && end !== 'start' && end !== 'end') throw new Error('end must be start or end, the end of the segment that the cap closes, or null for its only open end');
          const op = put({ tool: 'create_fitting', kind, segments }, { radius: number(a, 'radius', { positive: true }), length: within(a, 'length', 0, LIMITS.max_depth, { positive: true }), end, name: label(a, 'name') });
          return put(op, { type: given(a.type) ? h.idOrRef(cs, a.type, 'type') : null, predefined_type: word(a, 'predefined_type') });
        },
        create_run(cs, a) {
          const cls = given(a.ifc_class) ? String(a.ifc_class).trim() : '';
          if (!/^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)Segment$/.test(cls)) throw new Error('ifc_class must be IfcPipeSegment, IfcDuctSegment, IfcCableCarrierSegment or IfcCableSegment (IfcFlowSegment in IFC2X3)');
          if (!Array.isArray(a.path) || a.path.length < 2 || a.path.length > LIMITS.path_max_points || a.path.some((p) => !Array.isArray(p) || p.length < 2 || p.length > 3 || !p.every(finite))) throw new Error(`path must be 2 to ${LIMITS.path_max_points} points, [x, y] or [x, y, z] in metres`);
          const path = a.path.map((p) => p.slice()); const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], (p[2] || 0) - (q[2] || 0));
          for (let i = 1; i < path.length; i++) if (far(path[i - 1], path[i]) < 0.01) throw new Error(`points ${i} and ${i + 1} of path are less than 0.01 m apart`);
          if (far(path[0], path[path.length - 1]) < 1e-6) throw new Error('the path ends where it begins; a run has two ends: end it a point before');
          const s = a.shape; const profile = s && typeof s === 'object' && given(s.profile) ? String(s.profile).trim().toLowerCase() : '';
          if (!ENUMS.run_profiles.includes(profile)) throw new Error(`shape must be an object with profile, one of ${ENUMS.run_profiles.join(', ')}`);
          const shape = /** @type {any} */ ({ profile });
          for (const k of SIZES) {
            if ((SECTIONS[profile] || []).includes(k)) shape[k] = number(s, k, { positive: true, required: true });
            else if (given(s[k])) throw new Error(`shape.${k} is not a size of ${profile}; leave it null`);
          }
          if (shape.wall && shape.wall * 2 >= (shape.radius ? shape.radius * 2 : Math.min(shape.x, shape.y))) throw new Error('shape.wall must be less than half the section');
          if (given(s.section)) { if (!/hollow$/.test(profile)) throw new Error('shape.section is the designation of a hollow section; leave it null'); shape.section = String(s.section).trim(); }
          if (profile === 'type' && !given(a.type)) throw new Error('shape.profile type takes the profile of the type; give type');
          const flow = given(a.flow) ? String(a.flow).trim().toLowerCase() : null;
          if (flow && !ENUMS.run_flows.includes(flow)) throw new Error(`flow must be ${ENUMS.run_flows.join(', ')} or null`);
          const ref = (/** @type {string} */ key) => (given(a[key]) ? h.idOrRef(cs, a[key], key) : null);
          const port = (/** @type {string} */ key) => {
            const id = ref(key); const made = id === null ? null : h.stepOf(cs, id);
            if (made && made.tool !== 'create_port') throw new Error(`${key} ${id} is made by ${made.tool}; it names a port (create_port's or create_run's ref, or a port's GlobalId or id)`);
            return id;
          };
          return put({ tool: 'create_run', ifc_class: cls, path, shape }, { storey: label(a, 'storey'), bend: within(a, 'bend', 0, LIMITS.max_depth, { positive: true }), type: ref('type'), bend_type: ref('bend_type'), predefined_type: word(a, 'predefined_type'),
            object_type: label(a, 'object_type'), name: label(a, 'name'), flow, system_type: word(a, 'system_type'), from_port: port('from_port'), to_port: port('to_port') });
        },
        insert_in_segment(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the segment to put it in');
          if (!given(a.element)) throw new Error('element is required: what is put in the segment, such as a valve, a damper or a pump');
          const id = segment(cs, a.id, 'id'); const element = h.idOrRef(cs, a.element, 'element'); const made = h.stepOf(cs, element);
          if (String(id) === String(element)) throw new Error('element must name what is put in the segment, not the segment itself');
          if (made && made.ifc_class && /^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)Segment$/.test(made.ifc_class)) throw new Error(`element must name what is put in the segment, such as a valve, a damper or a pump, not the ${made.ifc_class} ${element}`);
          if (given(a.reverse) && typeof a.reverse !== 'boolean') throw new Error('reverse must be true, false or null');
          return put({ tool: 'insert_in_segment', id, at: within(a, 'at', 0, LIMITS.max_depth, { required: true, positive: true }), element }, { reverse: a.reverse === true ? true : null });
        },
        resize_run(cs, a) {
          const ids = Array.from(new Set(h.idList(cs, a.ids).map((x) => segment(cs, x, 'ids'))));
          const s = a.shape; const profile = s && typeof s === 'object' && given(s.profile) ? String(s.profile).trim().toLowerCase() : '';
          if (!SECTIONS[profile] || Object.keys(s).some((k) => k !== 'profile' && !SIZES.includes(k) && given(s[k]))) throw new Error("shape is the segments' new section: profile circle, rectangle, circle_hollow or rectangle_hollow with its sizes, without depth, along and path");
          const shape = /** @type {any} */ ({ profile });
          for (const k of SIZES) {
            if (SECTIONS[profile].includes(k)) shape[k] = number(s, k, { positive: true, required: true });
            else if (given(s[k])) throw new Error(`shape.${k} is not a size of ${profile}; leave it null`);
          }
          if (shape.wall && shape.wall * 2 >= (shape.radius ? shape.radius * 2 : Math.min(shape.x, shape.y))) throw new Error('shape.wall must be less than half the section');
          const extent = given(a.extent) ? String(a.extent).trim().toLowerCase() : null;
          if (extent && !['given', 'run', 'system'].includes(extent)) throw new Error('extent must be given, run or system');
          return put({ tool: 'resize_run', ids, shape }, { extent: extent === 'given' ? null : extent, radius: within(a, 'radius', 0, LIMITS.max_depth, { positive: true }), length: within(a, 'length', 0, LIMITS.max_depth, { positive: true }) });
        },
        set_run_fall(cs, a) {
          const fall = number(a, 'per_mille', { required: true, unit: 'per mille' });
          if (fall < 0 || fall > 100) throw new Error('per_mille must be 0 to 100');
          const ids = given(a.ids) ? Array.from(new Set(h.idList(cs, a.ids).map((x) => segment(cs, x, 'ids')))) : null;
          const outlet = given(a.outlet) ? h.idOrRef(cs, a.outlet, 'outlet') : null;
          if (outlet === null && !ids) throw new Error('give outlet, where the run flows to, or ids, the segments that are to fall');
          return put({ tool: 'set_run_fall', per_mille: fall }, { outlet, ids });
        },
        // Catalogue 1.90.0 (P-2083): the ports' sizes, of those named or of the whole model.
        set_port_sizes(cs, a) {
          return put({ tool: 'set_port_sizes' }, { ids: given(a.ids) ? Array.from(new Set(h.idList(cs, a.ids))) : null });
        },
        append_element(_cs, a) {
          const op = put({ tool: 'append_element', library: h.libraryOf(a), element: text(a, 'element', { required: true }).trim() }, { storey: text(a, 'storey'), at: given(a.at) ? point(a.at, 'at') : null });
          return put(op, { z: number(a, 'z'), rotation: number(a, 'rotation', { unit: 'degrees' }), name: label(a, 'name') });
        },
        // Catalogue 1.145.0 (P-3340): the rooms are found here (data/flat-source), since each of them gets a ref.
        append_flat(_cs, a) {
          const library = h.libraryOf(a); const rooms = (Array.isArray(a.rooms) ? a.rooms : given(a.rooms) ? [a.rooms] : []).map((/** @type {any} */ x) => String(x).trim()).filter(Boolean);
          if (!rooms.length) throw new Error('rooms must list the rooms of the flat in the library, or its zone, each by its GlobalId or its name');
          const op = put({ tool: 'append_flat', library, rooms: D.require('data/flat-source').resolve(library, rooms).named }, { storey: text(a, 'storey'), at: given(a.at) ? point(a.at, 'at') : null });
          return put(op, { anchor: given(a.anchor) ? point(a.anchor, 'anchor') : null, rotation: number(a, 'rotation', { unit: 'degrees' }), name: label(a, 'name') });
        },
        create_wall_framing(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the wall to frame');
          const id = h.idOrRef(cs, a.id, 'id'); const made = h.stepOf(cs, id);
          if (made && !['create_wall', 'split_wall', 'copy_elements', 'array_elements', 'append_element'].includes(made.tool)) throw new Error(`id must name a wall; ${id} is made by ${made.tool}`);
          if (made && (made.through || made.slant)) throw new Error(`${id} curves or leans; its frame has studs of many lengths, which this step does not make`);
          const thickness = within(a, 'thickness', 0.01, 0.3); const spacing = number(a, 'spacing', { positive: true });
          if (spacing !== null && (spacing < 2 * (thickness || 0.045) || spacing > 5)) throw new Error(`spacing must be from two studs' thickness, ${fmt(2 * (thickness || 0.045))} m, to 5 m, between the studs' middles`);
          const category = given(a.material_category) ? String(a.material_category).trim().toLowerCase() : null;
          if (category && !ENUMS.material_categories.includes(category)) throw new Error(`material_category must be one of ${ENUMS.material_categories.join(', ')}, or null`);
          return put({ tool: 'create_wall_framing', id }, { spacing, thickness, layer: whole(a, 'layer', 1, LIMITS.max_layers), top_plates: whole(a, 'top_plates', 1, 2), header: within(a, 'header', 0, 3, { positive: true }), name: label(a, 'name'), material: label(a, 'material'), material_category: category });
        },
        layers_to_parts(cs, a) {
          // Built up again as they were before parts_to_layers in the same change set (core 1.175.0), which the core makes sure of.
          if (a.layers === null) return { tool: 'layers_to_parts', ids: walls(cs, a), layers: null };
          const ids = walls(cs, a); const KEYS = ['layer', 'as', 'spacing', 'thickness', 'top_plates', 'header', 'direction', 'fill', 'taper', 'width', 'material', 'material_category']; const seen = new Set();
          if (!Array.isArray(a.layers) || !a.layers.length || a.layers.length > LIMITS.max_layers) throw new Error(`layers must be 1 to ${LIMITS.max_layers} rules {layer, as, ...}, one for each layer of their type, or null for what parts_to_layers took back earlier in this change set`);
          const layers = a.layers.map((/** @type {any} */ r) => {
            if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).some((k) => !KEYS.includes(k))) throw new Error(`a rule of layers has ${KEYS.join(', ')}`);
            const layer = whole(r, 'layer', 1, LIMITS.max_layers); const as = String(r.as || '').trim().toLowerCase();
            if (layer === null || seen.has(layer)) throw new Error('layer is the place of the layer in the type\'s layer set, from 1, and each layer has one rule');
            seen.add(layer);
            if (!PARTS.includes(as)) throw new Error(`as must be one of ${PARTS.join(', ')}`);
            const framing = as === 'frame'; const wrong = (framing ? ['width'] : ['spacing', 'thickness', 'top_plates', 'header', 'direction', 'fill'].concat(as === 'sheet' || as === 'cladding' ? [] : ['width'])).find((k) => given(r[k]) && r[k] !== false);
            if (wrong) throw new Error(`${wrong} does not go with as ${as}`);
            if (r.taper === true && (framing || as === 'none')) throw new Error(`taper does not go with as ${as}: the layer that takes up the fall is one whole part`);
            const thickness = within(r, 'thickness', 0.01, 0.3); const spacing = number(r, 'spacing', { positive: true });
            if (spacing !== null && (spacing < 2 * (thickness || 0.045) || spacing > 5)) throw new Error(`spacing must be from two studs' thickness, ${fmt(2 * (thickness || 0.045))} m, to 5 m, between the studs' middles`);
            const category = given(r.material_category) ? String(r.material_category).trim().toLowerCase() : null;
            if (category && !ENUMS.material_categories.includes(category)) throw new Error(`material_category must be one of ${ENUMS.material_categories.join(', ')}, or null`);
            const material = label(r, 'material'); if (r.fill === true && !material) throw new Error('a frame with fill has the layer\'s material between the studs, so material must say what the studs are of');
            return put({ layer, as }, { spacing, thickness, top_plates: whole(r, 'top_plates', 1, 2), header: within(r, 'header', 0, 3, { positive: true }), direction: within(r, 'direction', -360, 360), fill: r.fill === true ? true : null, taper: r.taper === true ? true : null, width: given(r.width) ? within(r, 'width', 0.1, LIMITS.max_depth) : null, material, material_category: category });
          });
          if (layers.filter((/** @type {any} */ r) => r.taper).length > 1) throw new Error('only one layer takes up the fall of a slab, so give taper true to one of them');
          if (layers.every((/** @type {any} */ r) => r.as === 'none')) throw new Error('at least one layer must become a part');
          return { tool: 'layers_to_parts', ids, layers };
        },
        fill_to_parts: (cs, a) => ({ tool: 'fill_to_parts', type: fillType(cs, a) }),
        parts_to_fill: (cs, a) => put({ tool: 'parts_to_fill', type: fillType(cs, a) }, { lose: a.lose === true ? true : null }),
        parts_to_layers: (cs, a) => put({ tool: 'parts_to_layers', ids: walls(cs, a) }, { lose: a.lose === true ? true : null }),
        create_reinforcing_bar(cs, a) {
          if (!Array.isArray(a.path) || a.path.length < 2 || a.path.length > LIMITS.path_max_points || a.path.some((p) => !Array.isArray(p) || p.length < 2 || p.length > 3 || !p.every(finite))) throw new Error(`path must be 2 to ${LIMITS.path_max_points} points, [x, y] or [x, y, z] in metres`);
          const path = a.path.map((p) => p.slice());
          if (path.slice(1).some((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], (p[2] || 0) - (path[i][2] || 0)) < 0.005)) throw new Error('two points in a row of path are less than 0.005 m apart');
          const op = put({ tool: 'create_reinforcing_bar', path }, { storey: text(a, 'storey') });
          bar(a, op);
          const count = whole(a, 'count', 1, LIMITS.max_bars); const spacing = number(a, 'spacing', { positive: true });
          if (given(a.direction) && (!Array.isArray(a.direction) || a.direction.length !== 3 || !a.direction.every(finite) || Math.hypot(...a.direction) < 1e-9)) throw new Error('direction must be [x, y, z], the way the bars are repeated, when count is more than 1');
          if ((count || 1) > 1) {
            if (spacing === null || !given(a.direction)) throw new Error('spacing and direction are required with a count of more than 1');
            if (spacing < op.diameter) throw new Error(`spacing ${fmt(spacing)} m is less than the bar's diameter`);
          } else if (spacing !== null || given(a.direction)) throw new Error('spacing and direction go with a count of more than 1');
          return put(op, { count, spacing, direction: given(a.direction) ? a.direction.slice() : null, part_of: wholeOf(cs, a), name: label(a, 'name') });
        },
        create_stirrups(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the beam, column or other straight element the stirrups go round');
          const id = h.idOrRef(cs, a.id, 'id'); const made = h.stepOf(cs, id);
          if (made && made.tool === 'create_element' && (!made.shape || made.shape.profile !== 'rectangle' || (made.shape.path && made.shape.path.length > 2))) {
            if (!made.shape || made.shape.profile !== 'type') throw new Error(`${id} is not a straight element with a rectangular section, which the stirrups go round`);
          }
          const op = /** @type {any} */ ({ tool: 'create_stirrups', id, spacing: number(a, 'spacing', { required: true, positive: true }) });
          bar(a, op);
          if (op.spacing < 2 * op.diameter) throw new Error('spacing must be at least two bars');
          const start = number(a, 'start'); const end = number(a, 'end', { positive: true });
          if ((start !== null && start < 0) || (start !== null && end !== null && end <= start)) throw new Error("start and end lie along the element, in metres from its start, start first");
          if (start !== null && end !== null) tooMany(Math.floor((end - start) / op.spacing + 1e-6) + 1);
          return put(op, { cover: within(a, 'cover', 0, 0.5), hook: number(a, 'hook', { positive: true }), start, end, part_of: wholeOf(cs, a), name: label(a, 'name') });
        },
      };

      /** The walls a step names, once each. @param {any} cs @param {any} a */
      function walls(cs, a) {
        if (!Array.isArray(a.ids) || !a.ids.length || a.ids.length > 500) throw new Error('ids must be 1 to 500 walls or slabs');
        return [...new Set(a.ids.map((/** @type {any} */ id) => h.idOrRef(cs, id, 'ids')))];
      }

      // ---- in words ----
      const has = (v) => v !== null && v !== undefined;
      /** What is given of a step, each as its own few words. @param {string} tool @param {any} op @param {string[]} keys */
      const facts = (tool, op, keys) => { const s = keys.filter((k) => has(op[k])).map((k) => t(`ai.change.${tool}.${k}`, { value: fmt(op[k]) })); return s.length ? ', ' + s.join(', ') : ''; };
      const mm = (v) => fmt(Math.round(v * 1e5) / 100);
      const named = (op) => (op.name ? ' ' + op.name : '');
      const one = (id) => (typeof id === 'number' ? '#' + id : fmt(id));
      /** A round or rectangular section with its outer sizes, in millimetres. @param {any} s */
      const sectionText = (s) => (s.radius ? t('ai.change.section.round', { size: mm(s.radius * 2) }) : t('ai.change.section.rectangle', { x: mm(s.x), y: mm(s.y) })) + (s.wall ? t('ai.change.section.wall', { wall: mm(s.wall) }) : '');
      const barText = (op) => (op.mark ? t('ai.change.bar.mark', { mark: op.mark }) : '') + (op.shape_code ? t('ai.change.bar.code', { code: op.shape_code }) : '') + (op.material ? t('ai.change.bar.material', { material: op.material }) : '') + (has(op.part_of) ? t('ai.change.part_of', { whole: one(op.part_of) }) : '');
      const DESCRIBE = {
        split_segment: (op) => t('ai.change.split_segment', { ref: op.ref || '', id: one(op.id), at: fmt(op.at) }) + (op.gap ? t('ai.change.split_segment.gap', { gap: fmt(op.gap) }) : ''),
        create_fitting: (op) => t('ai.change.create_fitting.' + op.kind, { ref: op.ref || '', name: named(op), a: op.segments.slice(0, { tee: -1, cross: -2 }[op.kind] || 1).map(one).join(', '), b: op.segments.slice(op.kind === 'cross' ? -2 : -1).map(one).join(', ') })
          + (op.end ? t('ai.change.create_fitting.end.' + op.end) : '') + facts('create_fitting', op, ['radius', 'length']),
        create_run: (op) => {
          const refs = op.refs || []; let far = 0; for (let i = 1; i < op.path.length; i++) far += Math.hypot(...[0, 1, 2].map((k) => (op.path[i][k] || 0) - (op.path[i - 1][k] || 0)));
          const bends = Math.max(0, refs.length - op.path.length - 1);
          return t('ai.change.create_run.' + (/^Ifc(Pipe|Duct|CableCarrier|Cable)/.exec(op.ifc_class) || ['', 'Flow'])[1], { refs: refs.length ? `${refs[0]} – ${refs[refs.length - 1]}` : '', name: named(op), length: fmt(Math.round(far * 100) / 100), storey: op.storey || t('ai.change.storey.lowest') })
            + (op.shape.profile === 'type' ? '' : ', ' + sectionText(op.shape)) + t('ai.change.create_run.bends', { n: bends }) + (has(op.bend) && bends ? t('ai.change.shape.bend', { radius: fmt(op.bend) }) : '') + (op.system_type ? ', ' + op.system_type : '')
            + (has(op.from_port) ? t('ai.change.create_run.from', { port: one(op.from_port) }) : '') + (has(op.to_port) ? t('ai.change.create_run.to', { port: one(op.to_port) }) : '');
        },
        insert_in_segment: (op) => t('ai.change.insert_in_segment', { ref: op.ref || '', element: one(op.element), id: one(op.id), at: fmt(op.at) }) + (op.reverse ? t('ai.change.insert_in_segment.reverse') : ''),
        resize_run: (op) => t('ai.change.resize_run', { ids: h.idsText(op.ids), section: sectionText(op.shape) }) + (op.extent ? t('ai.change.resize_run.' + op.extent) : '') + facts('resize_run', op, ['radius', 'length']),
        set_run_fall: (op) => t(op.ids ? 'ai.change.set_run_fall' : 'ai.change.set_run_fall.all', { ids: h.idsText(op.ids), value: fmt(Math.round(op.per_mille * 1e5) / 1e6) }) + (has(op.outlet) ? t('ai.change.set_run_fall.outlet', { outlet: one(op.outlet) }) : t('ai.change.set_run_fall.flow')),
        set_port_sizes: (op) => t(op.ids ? 'ai.change.set_port_sizes' : 'ai.change.set_port_sizes.all', { ids: op.ids ? h.idsText(op.ids) : '' }),
        append_element: (op) => t('ai.change.append_element', { ref: op.ref || '', element: op.element, library: h.libraryName(op.library), storey: op.storey || t('ai.change.storey.lowest') }) + (op.name ? t('ai.change.append_element.name', { name: op.name }) : '')
          + (op.at ? t('ai.change.at', { x: fmt(op.at[0]), y: fmt(op.at[1]) }) : t('ai.change.append_element.same')) + facts('append_element', op, ['z', 'rotation']),
        append_flat: (op) => t('ai.change.append_flat', { ref: (op.refs || [])[0] || '', flat: D.require('data/flat-source').nameOf(op), n: Math.max(0, (op.planned_refs || (op.refs || []).length) - 1), library: h.libraryName(op.library), storey: op.storey || t('ai.change.storey.lowest') }) + (op.name ? t('ai.change.append_element.name', { name: op.name }) : '')
          + (op.at ? t('ai.change.at', { x: fmt(op.at[0]), y: fmt(op.at[1]) }) : t('ai.change.append_element.same')) + facts('append_element', op, ['rotation']),
        create_wall_framing: (op) => t('ai.change.create_wall_framing', { ref: op.ref || '', name: named(op), wall: one(op.id), spacing: fmt(has(op.spacing) ? op.spacing : 0.6), thickness: mm(has(op.thickness) ? op.thickness : 0.045) }) + facts('create_wall_framing', op, ['layer', 'top_plates', 'material']) + t('ai.change.create_wall_framing.follow'),
        layers_to_parts: (op) => !op.layers ? t('ai.change.layers_to_parts.again', { ids: h.idsText(op.ids) }) : t('ai.change.layers_to_parts', { ids: h.idsText(op.ids), layers: op.layers.map((/** @type {any} */ r) => t('ai.change.layers_to_parts.layer', { n: r.layer, as: t('ai.change.layers_to_parts.as.' + r.as) }) + (r.as === 'frame' ? t('ai.change.layers_to_parts.frame', { thickness: mm(has(r.thickness) ? r.thickness : 0.045), spacing: fmt(has(r.spacing) ? r.spacing : 0.6) }) + (r.material ? ' ' + r.material : '') + (has(r.direction) ? t('ai.change.layers_to_parts.direction', { angle: fmt(r.direction) }) : '') + (r.fill ? t('ai.change.layers_to_parts.fill') : '') : r.width ? t('ai.change.layers_to_parts.width', { width: mm(r.width) }) : '') + (r.taper ? t('ai.change.layers_to_parts.taper') : '')).join('; ') }),
        fill_to_parts: (op) => t('ai.change.fill_to_parts', { type: one(op.type) }),
        parts_to_fill: (op) => t('ai.change.parts_to_fill', { type: one(op.type) }) + (op.lose ? t('ai.change.parts_to_layers.lose') : ''),
        parts_to_layers: (op) => t('ai.change.parts_to_layers', { ids: h.idsText(op.ids) }) + (op.lose ? t('ai.change.parts_to_layers.lose') : ''),
        create_reinforcing_bar: (op) => t('ai.change.create_reinforcing_bar', { ref: op.ref || '', name: named(op), n: op.count || 1, diameter: mm(op.diameter), points: op.path.length }) + (op.spacing ? t('ai.change.bar.spacing', { spacing: fmt(op.spacing) }) : '') + barText(op),
        create_stirrups: (op) => t('ai.change.create_stirrups', { ref: op.ref || '', name: named(op), id: one(op.id), diameter: mm(op.diameter), spacing: fmt(op.spacing) }) + (has(op.cover) ? t('ai.change.bar.cover', { cover: mm(op.cover) }) : '') + barText(op),
      };
      /** The bends and the ports of a create_element step, after its shape. @param {any} op */
      const elementText = (op) => (op.shape && op.shape.bend ? t('ai.change.shape.bend', { radius: fmt(op.shape.bend) }) : '') + (op.ports ? t('ai.change.ports') + (op.ports.system_type ? ' ' + op.ports.system_type : '') : '');
      /** @param {any} op */
      const spatialText = (op) => (op.outline ? t('ai.change.create_spatial.outline', { area: fmt(Math.round(areaOf(op.outline) * 100) / 100) }) + (op.height ? t('ai.change.create_spatial.height', { height: fmt(op.height) }) : t('ai.change.create_spatial.height.storey')) : '');
      return {
        has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool),
        build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a),
        describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op),
        isRun, bend, ports, outline, elementText, spatialText,
      };
    }
    return { KINDS, CREATES: ['split_segment', 'create_fitting', 'create_run', 'insert_in_segment', 'append_element', 'append_flat', 'create_wall_framing', 'create_reinforcing_bar', 'create_stirrups'], create };
  });
})();
