// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Elements of one model made anew in another (P-433), as steps of the other's change set: the type first (append_type, which keeps
 * its GlobalId, material, layers, shape and property sets and writes where it came from), then the element by what makes it:
 * - a wall by its line, height and base (create_wall), with its doors, windows and openings (create_opening);
 * - a slab by its outline and top (create_slab);
 * - any other element whose shape is its type's own (create_element, whose shape null takes the type's representation maps).
 * A wall or slab with layers of its own but no type gets one made of the layers (define_type).
 * Then its own property sets, material, classes, description and tag. An element with a shape of its own, a stair, a ramp, a curtain wall or an
 * assembly with its parts is taken as it is out of the source's file (append_element, core 1.62.0), with its body, openings, material,
 * type and property sets and the doors and windows in its openings (core 1.64.0), when the two models have the same schema. The copies get new GlobalIds, as two elements are not one. The place is the same place: the source's project
 * coordinates, through both models' map conversions when they have them in one system (data/federation placeLink), then in the plane of the
 * storey of the same name, or of the one chosen. What the source says of the elements is read by the wheel (`_ifc_copy_file`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-copy', [], () => {
    const RAD = Math.PI / 180;
    /** The most elements copied at a time; the wheel reads no more. */
    const MOST = 200;
    /** Classes create_element does not make from a type's shape: they are taken as they are. */
    const NOT = /^Ifc(Stair|StairFlight|Ramp|RampFlight|CurtainWall|Roof|ElementAssembly)$|StandardCase$|ElementedCase$/;
    /** What append_element does not take: no element that stands by itself. */
    const NEVER = /^Ifc(OpeningElement|OpeningStandardCase|VoidingFeature|ProjectionElement|Space|SpatialZone|Annotation|Grid)$/;
    /** Properties the core sets itself from the topology. */
    const OWN = new Set(['IsExternal']);
    const mm = (v) => Math.round(v * 1e5) / 1e5 + 0;
    const turn = (p, deg) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); return [c * p[0] - s * p[1], s * p[0] + c * p[1]]; };
    const angleOf = (deg) => { const a = ((deg % 360) + 360) % 360; return Math.abs(a - 360) < 1e-6 ? 0 : mm(a); };

    /** The target's own type that is the same as one of the source's (G578): the name, the class and the layers, by material and thickness. @param {any} type @param {any[]} there @returns {any} null when none, or when it has no layers to tell it by */
    function likeOf(type, there) {
      const key = (/** @type {any} */ x) => JSON.stringify([x.ifcClass, x.predefinedType || '', String(x.name || '').trim().toLowerCase(), (x.layers || []).map((/** @type {any} */ l) => [String(l.material || '').trim().toLowerCase(), Math.round(Number(l.thickness) * 1e5)])]);
      if (!type || !type.name || !(type.layers || []).length) return null;
      const same = there.filter((x) => (x.layers || []).length && key(x) === key(type)); return same.length === 1 ? same[0] : null;
    }

    /** A point of the source's project in the target's: through the federation's matrix (column-major, Y up), or as it is. */
    function across(matrix, p) {
      if (!matrix) return p.slice();
      const v = [p[0], p[2], -p[1]]; const m = matrix;
      const q = [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);
      return [q[0], -q[2], q[1]];
    }

    /**
     * The steps that make the elements read in the target, and those that cannot go with why.
     * @param {{elements: any[], storeys: any[], schema?: string}} source what the wheel read of the source @param {{storeys: any[], schema?: string}} target
     * @param {{library: string, matrix?: number[]|null, storey?: string, types?: Set<string>, names?: string[]}} o names: the names of the types the target has; library: the source's dataset id; storey: a
     *   storey of the target by its GlobalId or name, or '' for the one of the same name; types: the GlobalIds of the types the target has
     * @returns {{steps: Array<{tool: string, args: any}>, made: number, types: number, refused: Array<{name: string, why: string}>, notes: string[]}}
     */
    function stepsOf(source, target, o) {
      const steps = []; let refs = 0; const add = (tool, args, makes) => { steps.push({ tool, args }); return makes ? `new-${++refs}` : ''; };
      const refused = []; const notes = new Set(); let made = 0;
      const nameOf = (e) => e.name || e.guid || e.ifc_class || String(e.id);
      const types = new Map(); const named = new Map();
      /** The element's type in the target: its GlobalId when it is there, else the ref of the step that takes it. */
      const typeOf = (e) => {
        if (!e.type) return null;
        if (o.types && o.types.has(e.type.guid)) return e.type.guid;
        const like = o.like ? o.like(e.type.guid) : null;
        if (like) { notes.add(D.t('modelcopy.note.same', { name: like.name })); return like.guid; }
        if (!types.has(e.type.guid)) types.set(e.type.guid, add('append_type', { library: o.library, type: e.type.guid }, true));
        return types.get(e.type.guid);
      };
      /** The type of a wall or slab that has layers but no type of its own: one made of the layers, the same for all with the same ones. */
      const typeOfLayers = (e, kind) => {
        const of = e.layers && e.layers.of; if (!of || !of.length || of.some((x) => !x[0]) || !(Math.abs(of.reduce((s, x) => s + x[1], 0) - e.thickness) < 1e-4)) return null;
        const key = JSON.stringify([kind, of]);
        if (!types.has(key)) {
          let name = e.layers.name || of.map((x) => x[0]).join(', '); const names = [...(o.names || []), ...named.values()]; for (let i = 2, was = name; names.includes(name); i++) name = `${was} ${i}`;
          named.set(key, name); types.set(key, add('define_type', { kind, name, layers: of.map((x) => ({ material: x[0], thickness: x[1] })) }, true)); notes.add(D.t('modelcopy.note.layers'));
        }
        return types.get(key);
      };
      const turned = (() => { const a = across(o.matrix, [0, 0, 0]); const b = across(o.matrix, [1, 0, 0]); return Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; })();
      const nothing = { guid: '', name: null, at: [0, 0, 0], angle: 0 };
      /** The plane of an element's storey in the source, and of the target's that takes it. */
      function planes(e) {
        const from = source.storeys.find((s) => s.guid === e.storey) || nothing;
        const level = across(o.matrix, from.at)[2];
        const named = from.name ? target.storeys.filter((s) => String(s.name || '').trim().toLowerCase() === from.name.trim().toLowerCase()) : [];
        const chosen = (o.storey ? target.storeys.find((s) => s.guid === o.storey || s.name === o.storey) : null);
        // Without one of the same name: the highest that does not lie above the element's own, else the lowest.
        const below = target.storeys.filter((s) => s.at[2] <= level + 0.01);
        const to = chosen || (named.length === 1 ? named[0] : null) || below[below.length - 1] || target.storeys[0] || null;
        if (!to) return null;
        // On a storey the person chose, the element stands as high above it as it did above its own.
        const lift = chosen ? 0 : level - to.at[2];
        return {
          to, lift: Math.abs(lift) < 5e-5 ? 0 : lift, angle: from.angle + turned - to.angle,
          point: (p) => { const a = turn(p, from.angle); const w = across(o.matrix, [a[0] + from.at[0], a[1] + from.at[1], from.at[2]]); return turn([w[0] - to.at[0], w[1] - to.at[1]], -to.angle).map(mm); },
          // A place in the project: in the plane, and above the source's storey.
          place: (at) => { const w = across(o.matrix, at); return { at: turn([w[0] - to.at[0], w[1] - to.at[1]], -to.angle).map(mm), z: at[2] - from.at[2] }; },
        };
      }
      /** What an element has beside its shape and its type. */
      function belongings(e, ref) {
        for (const s of e.sets || []) {
          const properties = s.properties.filter((p) => !OWN.has(p.name) && p.value !== null && p.value !== '' && !(p.value && typeof p.value === 'object' && 'reference' in p.value));
          if (properties.length < s.properties.length && s.properties.some((p) => p.value && typeof p.value === 'object' && 'reference' in p.value)) notes.add(D.t('modelcopy.note.reference'));
          if (properties.length) add('set_properties', { ids: [ref], pset: s.name, properties });
        }
        if (e.material && !e.type) add('assign', { ids: [ref], storey: null, material: e.material });
        for (const c of e.classes || []) add('set_classification', Object.assign({ ids: [ref], system: c.system, code: c.code || null, name: c.name }, c.edition ? { edition: c.edition } : {}, c.uri ? { uri: c.uri } : {}));
        const item = Object.assign({ id: ref }, e.description ? { description: e.description } : {}, e.tag ? { tag: e.tag } : {});
        if (Object.keys(item).length > 1) add('set_attributes', { items: [item] });
      }
      // A part goes with its whole when both are marked and the whole is taken as it is.
      const whole = new Map(source.elements.map((e) => [e.guid, e.whole || null]));
      const own = (e) => !(e.kind === 'wall' || (e.kind === 'slab' && e.outline)) && (!e.type || !e.typed_shape || NOT.test(e.ifc_class) || !(e.place && e.place.upright));
      const taken = new Set(source.elements.filter((e) => own(e) && !NEVER.test(e.ifc_class)).map((e) => e.guid));
      const goes = (e) => { for (let w = e.whole, n = 0; w && n < 20; w = whole.get(w), n++) if (taken.has(w)) return true; return false; };
      const same = !source.schema || !target.schema || source.schema === target.schema;
      const carries = new Set(source.elements.filter((e) => !e.error && e.place && (e.kind === 'wall' || (same && taken.has(e.guid)))).map((e) => e.guid));
      for (const e of source.elements) {
        const no = (why) => { refused.push({ name: nameOf(e), why: D.t('modelcopy.no.' + why) }); };
        if (e.error || !e.place) { no('place'); continue; }
        if (same && goes(e)) continue;
        // A door marked with its wall goes along with the wall.
        if (e.host && carries.has(e.host)) continue;
        const plane = planes(e);
        if (!plane) { no('storey'); continue; }
        const storey = plane.to.name || plane.to.guid;
        if (e.part_of) notes.add(D.t('modelcopy.note.part'));
        if (e.kind === 'wall') {
          // The wall's own zero above the target's storey, which its underside and its openings' sills are counted from.
          const zero = e.place.at[2] - (source.storeys.find((s) => s.guid === e.storey) || nothing).at[2] + plane.lift;
          const base = mm(zero + (e.base || 0));
          const type = e.layered ? typeOf(e) : typeOfLayers(e, 'wall');
          if (e.type && !type) notes.add(D.t('modelcopy.note.untyped'));
          const ref = add('create_wall', Object.assign({ storey, start: plane.point(e.start), end: plane.point(e.end), thickness: type ? null : e.thickness, height: e.height, name: e.name, type, base: base || null }, e.through ? { through: plane.point(e.through) } : {}, e.slant ? { slant: e.slant } : {}), true);
          belongings(e, ref); made++;
          for (const x of e.openings || []) {
            if (x.kind !== 'opening' || x.offset === undefined) { refused.push({ name: nameOf(x), why: D.t('modelcopy.no.opening') }); continue; }
            const fill = /^IfcDoor/.test(x.ifc_class) ? 'door' : /^IfcWindow/.test(x.ifc_class) ? 'window' : null;
            const xt = fill ? typeOf(x) : null;
            const opposite = x.place ? Math.abs(((x.place.angle - e.place.angle + 540) % 360) - 180) > 90 : false;
            // How the door opens, when only the door itself says it (P-2082): its own OperationType, which IFC2X3 has none of and IFC4 fewer of.
            const opens = fill === 'door' && x.operation && target.schema !== 'IFC2X3' && !(target.schema === 'IFC4' && /LIFTING|REVOLVING_VERTICAL/.test(x.operation)) ? x.operation : null;
            // USERDEFINED in the door's own words is written on the door afterwards, as create_opening has no such choice (P-2121).
            const said = fill === 'door' && typeof x.operation_own === 'string' ? x.operation_own : null;
            if (fill === 'door' && ((x.operation && !opens) || (said !== null && target.schema === 'IFC2X3'))) notes.add(D.t('modelcopy.note.opens'));
            // The core takes a type's size from its doors in the model, and there may be none yet, so the size always goes with it.
            const [width, height] = xt && x.overall ? x.overall : [x.width, x.height];
            const own = add('create_opening', Object.assign({ wall_id: ref, offset: x.offset, width, height, sill: mm(x.sill + zero), fill, name: fill ? x.name : null },
              xt || opens ? Object.assign(xt ? { type: xt } : {}, { side: opposite ? 'right' : 'left' }, opens ? { operation: opens } : {}) : {}, x.depth ? { depth: x.depth, side: x.side || 'left' } : {}), true);
            if (said !== null && target.schema !== 'IFC2X3') add('set_entity_attributes', { id: own, attributes: { OperationType: { enum: 'USERDEFINED' }, UserDefinedOperationType: said || null } });
            if (fill) { belongings(Object.assign({}, x, { type: x.type || {} }), own); made++; }
          }
        } else if (e.kind === 'slab' && e.outline) {
          const type = e.slope ? null : e.layered ? typeOf(e) : typeOfLayers(e, 'slab');
          if (e.type && !type) notes.add(D.t('modelcopy.note.untyped'));
          const slope = e.slope ? Object.assign({}, e.slope, { direction: angleOf(e.slope.direction + plane.angle), at: plane.point(e.slope.at) }) : null;
          const ref = add('create_slab', { storey, outline: D.require('data/arc-outline').mapped(e.outline, plane.point), thickness: type ? null : e.thickness, name: e.name, type, slope, top: mm((e.top || 0) + plane.lift) || null }, true);
          belongings(e, ref); made++;
        } else if (e.kind === 'opening') no('host');
        else if (NEVER.test(e.ifc_class)) no('class');
        else if (own(e)) {
          if (!same) { no('schema'); continue; }
          // Turned from how it lies in its file: the turn between the projects, seen from the target's storey.
          const at = plane.place(e.place.at);
          add('append_element', { library: o.library, element: e.guid, storey, at: at.at, z: mm(at.z + plane.lift), rotation: angleOf(turned - plane.to.angle) || null, name: null }, true); made += 1 + (e.fills || []).length;
        } else {
          const type = typeOf(e); const at = plane.place(e.place.at);
          const ref = add('create_element', { storey, ifc_class: e.ifc_class, predefined_type: null, object_type: null, type, name: e.name, at: at.at, z: mm(at.z + plane.lift), rotation: angleOf(e.place.angle + turned - plane.to.angle), shape: null, stair: null, part_of: null, host: null }, true);
          belongings(e, ref); made++;
        }
      }
      return { steps, made, types: types.size, refused, notes: Array.from(notes) };
    }

    /**
     * The elements of a model as steps for another model of the workspace. Python starts, as for every reading of an element.
     * @param {string} sourceId @param {Array<number|string>} ids @param {string} targetId @param {{storey?: string}} [o]
     */
    async function plan(sourceId, ids, targetId, o = {}) {
      const ops = D.require('data/ifc-ops'); const links = D.require('data/model-links');
      const source = await ops.copyOf(sourceId, ids.slice(0, MOST));
      const target = await ops.copyOf(targetId, []);
      const [host, link] = [await links.placementOf(targetId), await links.placementOf(sourceId)];
      const placed = D.require('data/federation').placeLink(host, link);
      const library = D.require('data/type-library'); const there = await library.typesOf(targetId); const here = await library.typesOf(sourceId); const types = new Set(there.map((x) => x.guid));
      return Object.assign(stepsOf(source, target, { library: String(sourceId), matrix: placed.matrix, storey: o.storey || '', types, names: there.map((x) => String(x.name || '')), like: (/** @type {string} */ guid) => likeOf(here.find((x) => x.guid === guid), there) }), { placed });
    }
    return { MOST, stepsOf, plan, likeOf };
  });
})();
