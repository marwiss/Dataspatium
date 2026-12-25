// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The structural analysis models of an IFC model (P-764), read from the file's records (data/step-pick) in the shape of the core's
 * structural_facts: the models, their nodes with supports, line and surface members with releases and the element each stands for, the
 * load groups with factors, and the loads. Lengths are metres in the coordinates of the building the model serves, wherever the file
 * places the model, and forces kN (the core 1.66.0). Each model also has its `frame`, that building's placement in the file's world, so
 * that it can be drawn, and `buildings` has those a new model may serve. `stateOf` lays the steps of a change set over them, so that what
 * is not approved yet can be chosen too. `axisOf` and `planeOf` give a beam's or a
 * column's centre line and a slab's or a wall's middle plane from how its body is made (data/ifc-shape). No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-analysis', ['data/step-pick', 'data/model-basis'], (stepPick, basis) => {
    const { refsOf, enumOf, plain } = stepPick;
    const DOFS = ['x', 'y', 'z', 'rx', 'ry', 'rz'];
    const NEAR = 1e-3;
    const LINES = ['IFCSTRUCTURALCURVEMEMBER', 'IFCSTRUCTURALCURVEMEMBERVARYING']; const SURFACES = ['IFCSTRUCTURALSURFACEMEMBER', 'IFCSTRUCTURALSURFACEMEMBERVARYING'];
    const GROUPS = ['IFCSTRUCTURALLOADGROUP', 'IFCSTRUCTURALLOADCASE'];
    const ACTIONS = ['IFCSTRUCTURALPOINTACTION', 'IFCSTRUCTURALLINEARACTION', 'IFCSTRUCTURALLINEARACTIONVARYING', 'IFCSTRUCTURALCURVEACTION', 'IFCSTRUCTURALPLANARACTION', 'IFCSTRUCTURALPLANARACTIONVARYING', 'IFCSTRUCTURALSURFACEACTION'];
    /** Per class of load: its kind, and the unit of its forces and of its moments. */
    const FORMS = { IFCSTRUCTURALLOADSINGLEFORCE: ['point', 'FORCEUNIT', 'TORQUEUNIT'], IFCSTRUCTURALLOADLINEARFORCE: ['line', 'LINEARFORCEUNIT', 'LINEARMOMENTUNIT'], IFCSTRUCTURALLOADPLANARFORCE: ['area', 'PLANARFORCEUNIT', null] };
    const WHAT = {
      classes: ['IFCPROJECT', 'IFCUNITASSIGNMENT', 'IFCBUILDING', 'IFCSTRUCTURALANALYSISMODEL', 'IFCSTRUCTURALPOINTCONNECTION', 'IFCRELCONNECTSSTRUCTURALMEMBER', 'IFCRELCONNECTSSTRUCTURALACTIVITY', 'IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR'].concat(LINES, SURFACES, GROUPS, ACTIONS),
      follow: ['IFCLOCALPLACEMENT', 'IFCAXIS2PLACEMENT3D', 'IFCCARTESIANPOINT', 'IFCDIRECTION', 'IFCPRODUCTDEFINITIONSHAPE', 'IFCTOPOLOGYREPRESENTATION', 'IFCVERTEXPOINT', 'IFCEDGE', 'IFCEDGECURVE', 'IFCORIENTEDEDGE', 'IFCFACESURFACE', 'IFCFACEOUTERBOUND',
        'IFCFACEBOUND', 'IFCEDGELOOP', 'IFCBOUNDARYNODECONDITION', 'IFCBOUNDARYNODECONDITIONWARPING', 'IFCSTRUCTURALLOADCONFIGURATION'].concat(Object.keys(FORMS), basis.UNITS),
      names: ['IFCRELASSIGNSTOPRODUCT', 'IFCRELCONNECTSSTRUCTURALELEMENT', 'IFCRELSERVICESBUILDINGS', 'IFCRELREFERENCEDINSPATIALSTRUCTURE'],
    };
    const tidy = (v, digits = 9) => Number(v.toPrecision(digits)) + 0;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const unitWay = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? v.map((x) => x / l) : null; };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const WORLD = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    /** A point (or with `way` a direction) of a frame in what the frame is given in. @param {any} f @param {number[]} p @param {boolean} [way] */
    const toWorld = (f, p, way) => [0, 1, 2].map((k) => (way ? 0 : f.o[k]) + f.x[k] * p[0] + f.y[k] * p[1] + f.z[k] * p[2]);
    /** And back. @param {any} f @param {number[]} p */
    const fromWorld = (f, p) => { const d = p.map((v, k) => v - f.o[k]); return [dot(d, f.x), dot(d, f.y), dot(d, f.z)]; };

    /**
     * @typedef {{id: string, name: string|null, description: string|null, predefined_type: string|null, building: string|null, frame: any}} Model
     * @typedef {{models: Model[], nodes: any[], members: any[], load_groups: any[], loads: any[], buildings: Array<{id: string, name: string, frame: any}>, schema: string}} Facts
     */
    /** The analysis models of picked records. @param {any} got @returns {Facts} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r])); const of = (...cls) => got.records.filter((r) => cls.includes(r[1]));
      const old = String(got.schema).startsWith('IFC2X'); const units = basis.assigned(got.records);
      const size = (kind) => { const u = units.find((x) => x.kind === kind); return u && u.factor ? u.factor : 1; };
      const L = size('LENGTHUNIT');
      const text = (v) => { const x = plain(v); return x === null || x === '' ? null : String(x); };
      const num = (v) => (typeof plain(v) === 'number' ? plain(v) : null);
      const rec = (v) => byId.get(refsOf(v)[0]) || null;
      const guid = (id) => { const r = byId.get(id); return r ? text(r[2][0]) : got.names[id] ? got.names[id][1] : null; };
      const head = (a) => ({ id: text(a[0]) || '', name: text(a[2]), description: text(a[3]) });
      const coordinates = (r) => (r && Array.isArray(r[2][0]) ? [0, 1, 2].map((k) => num(r[2][0][k]) || 0) : null);
      // ---- where things are
      const placed = new Map();
      /** An axis placement's origin in metres and its axes. @param {any} at */
      function axesOf(at) {
        const a = at ? at[2] : [];
        const o = (coordinates(rec(a[0])) || [0, 0, 0]).map((v) => v * L); const z = unitWay(coordinates(rec(a[1])) || [0, 0, 1]) || [0, 0, 1];
        const ref = coordinates(rec(a[2])) || [1, 0, 0]; const along = ref.map((v, k) => v - dot(ref, z) * z[k]);
        const x = unitWay(along) || unitWay(cross(Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], z)) || [1, 0, 0];
        return { o, x, y: cross(z, x), z };
      }
      /** A placement's axes and its origin in metres, in the file's world. */
      function frameOf(id) {
        const r = byId.get(id);
        if (!r || r[1] !== 'IFCLOCALPLACEMENT') return WORLD;
        if (placed.has(id)) return placed.get(id);
        placed.set(id, WORLD);
        const own = axesOf(rec(r[2][1])); const { o, x, y, z } = own;
        const up = refsOf(r[2][0]).length ? frameOf(refsOf(r[2][0])[0]) : WORLD;
        const out = { o: toWorld(up, o), x: toWorld(up, x, true), y: toWorld(up, y, true), z: toWorld(up, z, true) };
        placed.set(id, out);
        return out;
      }
      const shapeOf = (a) => {
        const shape = rec(a[6]);
        for (const id of shape ? refsOf(shape[2][2]) : []) {
          const rep = byId.get(id);
          if (rep && rep[1] === 'IFCTOPOLOGYREPRESENTATION') for (const i of refsOf(rep[2][3])) { const x = byId.get(i); if (x && /^IFC(VERTEXPOINT|EDGE|EDGECURVE|ORIENTEDEDGE|FACESURFACE)$/.test(x[1])) return x; }
        }
        return null;
      };
      const vertex = (r) => { const p = r && r[1] === 'IFCVERTEXPOINT' ? coordinates(rec(r[2][0])) : null; return p ? p.map((v) => tidy(v * L, 12)) : null; };
      const ends = (edge) => {
        if (!edge) return [null, null];
        if (edge[1] !== 'IFCORIENTEDEDGE') return [rec(edge[2][0]), rec(edge[2][1])];
        const e = ends(rec(edge[2][2]));
        return enumOf(edge[2][3]) === 'F' ? [e[1], e[0]] : e;
      };
      const round = (face) => {
        const bounds = refsOf(face[2][0]).map((i) => byId.get(i)).filter(Boolean); const b = bounds.find((x) => x[1] === 'IFCFACEOUTERBOUND') || bounds[0]; const loop = b ? rec(b[2][0]) : null;
        const points = loop && loop[1] === 'IFCEDGELOOP' ? refsOf(loop[2][0]).map((i) => vertex(ends(byId.get(i))[0])) : [];
        return points.length && points.every(Boolean) ? points : null;
      };
      /** A support or a release: each way held (true), free (false) or a stiffness in kN/m or kNm/rad; null for none. */
      const condition = (r) => {
        if (!r || !/^IFCBOUNDARYNODECONDITION/.test(r[1])) return null;
        return Object.fromEntries(DOFS.map((d, i) => {
          const v = r[2][i + 1]; const n = num(v);
          if (n === null) return [d, enumOf(v && v.t ? v.v : v) === 'T'];
          return [d, old && n <= 0 ? n < 0 : tidy(n * size(d[0] === 'r' ? 'ROTATIONALSTIFFNESSUNIT' : 'LINEARSTIFFNESSUNIT') / 1000)];
        }));
      };
      // ---- what belongs to what
      const groupOf = new Map(); const groupsOf = (id) => groupOf.get(id) || []; const held = new Map();
      for (const [, cls, a] of of('IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR')) {
        const to = refsOf(a[6])[0];
        for (const id of refsOf(a[4])) { groupOf.set(id, groupsOf(id).concat(to)); held.set(to, (held.get(to) || []).concat({ id, factor: cls === 'IFCRELASSIGNSTOGROUPBYFACTOR' ? num(a[7]) : null })); }
      }
      const inModel = (id) => { const g = groupsOf(id).find((x) => (byId.get(x) || [])[1] === 'IFCSTRUCTURALANALYSISMODEL'); return g === undefined ? null : guid(g); };
      const joined = new Map(); for (const [, , a] of of('IFCRELCONNECTSSTRUCTURALMEMBER')) joined.set(refsOf(a[4])[0], (joined.get(refsOf(a[4])[0]) || []).concat({ node: refsOf(a[5])[0], held: condition(rec(a[6])) }));
      const NOT_ELEMENT = /^IFC(STRUCTURAL|SPACE|BUILDING$|BUILDINGSTOREY|SITE|OPENING)/;
      const element = new Map();
      for (const [, cls, a] of of('IFCRELASSIGNSTOPRODUCT', 'IFCRELCONNECTSSTRUCTURALELEMENT')) {
        const direct = cls === 'IFCRELCONNECTSSTRUCTURALELEMENT'; const name = got.names[refsOf(a[direct ? 4 : 6])[0]];
        if (name && !NOT_ELEMENT.test(name[0])) for (const id of refsOf(a[direct ? 5 : 4])) if (!element.has(id)) element.set(id, name[1]);
      }
      const served = new Map();
      for (const [, , a] of of('IFCRELSERVICESBUILDINGS')) served.set(refsOf(a[4])[0], refsOf(a[5])[0]);
      for (const [, , a] of of('IFCRELREFERENCEDINSPATIALSTRUCTURE')) for (const id of refsOf(a[4])) if (!served.has(id) && (byId.get(id) || [])[1] === 'IFCSTRUCTURALANALYSISMODEL') served.set(id, refsOf(a[5])[0]);
      const onItem = new Map(); for (const [, , a] of of('IFCRELCONNECTSSTRUCTURALACTIVITY')) onItem.set(refsOf(a[5])[0], refsOf(a[4])[0]);

      const nodes = of('IFCSTRUCTURALPOINTCONNECTION'); const members = of(...LINES, ...SURFACES); const homes = new Map();
      const placement = (id) => { const x = nodes.concat(members).find((r) => groupsOf(r[0]).includes(id) && refsOf(r[2][5]).length); return x ? refsOf(x[2][5])[0] : 0; };
      const buildings = of('IFCBUILDING').map(([, , a]) => ({ id: text(a[0]) || '', name: text(a[2]) || '', frame: frameOf(refsOf(a[5])[0]) }));
      const bases = new Map();
      const models = of('IFCSTRUCTURALANALYSISMODEL').map(([id, , a]) => {
        for (const g of refsOf(a[7])) homes.set(g, id);
        const building = served.has(id) ? guid(served.get(id)) : null; const own = refsOf(a[9])[0] || placement(id);
        const home = building ? buildings.find((b) => b.id === building) : buildings.length === 1 ? buildings[0] : null; bases.set(id, home ? home.frame : null);
        return Object.assign(head(a), { predefined_type: enumOf(a[5]), building, frame: home ? home.frame : own ? frameOf(own) : (buildings[0] || { frame: WORLD }).frame });
      });
      // ---- from the coordinates an item is placed in to the building's, as the core's in_building, to_building, turned_to and held_in_building
      const turned = new Map();
      /** The frame of an item's coordinates in its building's; null where they are the same or no building is known. */
      const turnOf = (id) => {
        if (turned.has(id)) return turned.get(id);
        const r = byId.get(id); const model = groupsOf(id).find((x) => bases.has(x)); const base = bases.get(model) || null; let out = /** @type {any} */ (null);
        if (r && base) {
          const m = frameOf(refsOf(r[2][5])[0] || refsOf(byId.get(model)[2][9])[0]); const way = (v) => fromWorld(Object.assign({}, base, { o: [0, 0, 0] }), v);
          out = { o: fromWorld(base, m.o), x: way(m.x), y: way(m.y), z: way(m.z) };
          if ([[out.o, [0, 0, 0]], [out.x, WORLD.x], [out.y, WORLD.y], [out.z, WORLD.z]].every(([a, b]) => a.every((v, k) => Math.abs(v - b[k]) < 1e-9))) out = null;
        }
        turned.set(id, out);
        return out;
      };
      const toHome = (m, p) => (m && p ? toWorld(m, p).map((v) => Math.round(v * 1e7) / 1e7 + 0) : p);
      const turn = (m, v) => (m && v ? toWorld(m, v, true).map((x) => tidy(Math.round(x * 1e9) / 1e9)) : v);
      /** A support in the building's axes; null for what is held along slanting ones. */
      const heldIn = (m, support, own) => {
        if (own) { const f = axesOf(own); m = m ? { x: toWorld(m, f.x, true), y: toWorld(m, f.y, true), z: toWorld(m, f.z, true) } : f; }
        if (!support || !m) return support;
        const out = /** @type {any} */ ({}); const axes = [m.x, m.y, m.z];
        for (const part of [DOFS.slice(0, 3), DOFS.slice(3)]) {
          const kinds = [...new Set(part.map((d) => support[d]))]; const number = part.map((d) => kinds.indexOf(support[d]));
          const full = [0, 1, 2].map((i) => [0, 1, 2].map((j) => axes.reduce((sum, a, k) => sum + a[i] * number[k] * a[j], 0)));
          part.forEach((d, i) => { out[d] = full[i].some((v, j) => j !== i && Math.abs(v) > 1e-6) ? null : kinds[Math.round(full[i][i])]; });
        }
        return out;
      };
      const where = new Map(nodes.map(([id, , a]) => [id, vertex(shapeOf(a))]));
      const forceOf = (r, from, unit) => { const k = size(unit) / 1000; return [0, 1, 2].map((i) => tidy((num(r[2][from + i]) || 0) * k)); };
      return {
        schema: got.schema, buildings, models,
        nodes: nodes.map(([id, , a]) => Object.assign(head(a), { model: inModel(id), at: toHome(turnOf(id), where.get(id) || null), support: heldIn(turnOf(id), condition(rec(a[7])), old ? null : rec(a[8])) })),
        members: members.map(([id, cls, a]) => {
          const line = LINES.includes(cls); const shape = shapeOf(a); const mine = joined.get(id) || []; const edge = line && !!shape && /EDGE/.test(shape[1]);
          const [start, end] = edge ? ends(shape).map(vertex) : [null, null];
          const free = (p) => { const j = p && mine.find((x) => x.held && where.get(x.node) && dist(where.get(x.node), p) <= NEAR); return j ? DOFS.filter((d) => j.held[d] === false) : []; };
          const thickness = line ? null : num(a[8]); const corners = !line && shape && shape[1] === 'IFCFACESURFACE' ? round(shape) : null;
          return Object.assign(head(a), { model: inModel(id), kind: line ? 'line' : 'surface', predefined_type: enumOf(a[7]), start: toHome(turnOf(id), start), end: toHome(turnOf(id), end), axis: line && !old ? turn(turnOf(id), coordinates(rec(a[8]))) : null,
            outline: corners ? corners.map((p) => toHome(turnOf(id), p)) : null,
            thickness: thickness ? tidy(thickness * L, 12) : null, start_release: edge ? free(start) : null, end_release: edge ? free(end) : null, element: element.get(id) || null, nodes: mine.map((x) => guid(x.node)) });
        }),
        load_groups: of(...GROUPS).map(([id, cls, a]) => {
          const w = cls === 'IFCSTRUCTURALLOADCASE' && Array.isArray(a[10]) ? a[10].map(num) : null;
          return Object.assign(head(a), { model: homes.has(id) ? guid(homes.get(id)) : null, type: enumOf(a[5]), action_type: enumOf(a[6]), action_source: enumOf(a[7]), coefficient: num(a[8]), purpose: text(a[9]), self_weight: w && w.length ? w : null,
            groups: (held.get(id) || []).filter((x) => GROUPS.includes((byId.get(x.id) || [])[1])).map((x) => ({ id: guid(x.id), factor: x.factor })) });
        }),
        loads: of(...ACTIONS).map(([id, cls, a]) => {
          const item = byId.get(onItem.get(id)) || null; let load = rec(a[7]); let end = /** @type {any} */ (null);
          if (load && load[1] === 'IFCSTRUCTURALLOADCONFIGURATION') { const two = refsOf(load[2][1]).map((i) => byId.get(i)); if (two.length === 2 && enumOf(a[11]) === 'LINEAR') [load, end] = two; else load = null; }
          const form = load ? FORMS[load[1]] || null : null; const moment = form && form[2] ? forceOf(load, 4, form[2]) : null;
          const ways = item && enumOf(a[8]) === 'GLOBAL_COORDS' ? turnOf(item[0]) : null;
          const p = item && LINES.includes(item[1]) ? vertex(shapeOf(a)) : null; const start = p && item ? vertex(ends(shapeOf(item[2]))[0]) : null;
          return Object.assign(head(a), { group: groupsOf(id).length ? guid(groupsOf(id)[0]) : null, on: item ? guid(item[0]) : null, kind: form ? form[0] : null, force: form ? turn(ways, forceOf(load, 1, form[1])) : null, end_force: form && end ? turn(ways, forceOf(end, 1, form[1])) : null,
            moment: moment && moment.some(Boolean) ? turn(ways, moment) : null, distance: p && start ? tidy(dist(p, start)) : null, coordinates: enumOf(a[8]) === 'GLOBAL_COORDS' ? 'global' : 'local',
            projected: enumOf(a[old && cls !== 'IFCSTRUCTURALPOINTACTION' ? 11 : 10]) === 'PROJECTED_LENGTH' });
        }),
      };
    }
    /** @param {Uint8Array} bytes */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));

    const KEYS = { create_structural_model: 'models', create_structural_connection: 'nodes', create_structural_member: 'members', create_load_group: 'load_groups', create_structural_load: 'loads' };
    /**
     * The facts with the steps of a change set laid over them: what they make has its ref (new-3) for id and `step`, what they change is
     * changed and what they delete is gone. The name of a model or a group, or null for the only model, becomes its id. The facts given
     * are left as they are. @param {Facts} facts @param {any[]} ops steps read one by one (ai/many-steps `each`) @returns {Facts}
     */
    function stateOf(facts, ops) {
      const out = /** @type {any} */ (Object.assign({}, facts)); for (const k of Object.values(KEYS)) out[k] = facts[k].map((x) => Object.assign({}, x));
      const low = (v) => String(v === null || v === undefined ? '' : v).toLowerCase();
      const idOf = (key, v) => { const list = out[key]; const x = v === null || v === undefined ? (list.length === 1 ? list[0] : null) : list.find((y) => y.id === String(v)) || list.find((y) => low(y.name) === low(v)); return x ? x.id : null; };
      const free = (word, model) => { const taken = new Set(out.nodes.concat(out.members).filter((x) => x.model === model).map((x) => x.name)); let n = 1; while (taken.has(`${word} ${n}`)) n++; return `${word} ${n}`; };
      const groups = (list) => (list || []).map((g) => ({ id: idOf('load_groups', g.id), factor: g.factor === undefined ? null : g.factor }));
      const support = (v) => Object.fromEntries(DOFS.map((d) => [d, v[d] || false])); const or = (v, other) => (v === null || v === undefined ? other : v);
      const make = {
        models: (op) => { const b = facts.buildings.find((x) => x.id === op.building || x.name === op.building) || facts.buildings[0]; return { predefined_type: op.predefined_type || 'LOADING_3D', building: b ? b.id : null, frame: b ? b.frame : WORLD }; },
        nodes: (op) => { const model = idOf('models', op.model); return { name: op.name || free('Node', model), model, at: op.at, support: op.support ? support(op.support) : null }; },
        members: (op) => {
          const line = !op.outline; const model = idOf('models', op.model); const mine = [];
          for (const [i, p] of (line ? [op.start, op.end] : op.outline).entries()) {
            let n = out.nodes.find((x) => x.model === model && x.at && dist(x.at, p) <= NEAR);
            // The core makes the nodes an end lacks. They have no ref, so they show but cannot be chosen until the steps are approved.
            if (!n && line) { n = { id: '', step: true, name: (op.node_names || [])[i] || free('Node', model), description: null, model, at: p, support: null }; out.nodes.push(n); }
            if (n) mine.push(n.id);
          }
          return { name: op.name || free(line ? 'Member' : 'Surface', model), model, kind: line ? 'line' : 'surface', predefined_type: op.predefined_type || (line ? 'RIGID_JOINED_MEMBER' : 'SHELL'), start: line ? op.start : null, end: line ? op.end : null, axis: or(op.axis, null),
            outline: line ? null : op.outline, thickness: or(op.thickness, null), start_release: line ? op.start_release || [] : null, end_release: line ? op.end_release || [] : null, element: or(op.element, null), nodes: mine };
        },
        load_groups: (op) => ({ model: idOf('models', op.model), type: op.type || 'LOAD_CASE', action_type: op.action_type || 'NOTDEFINED', action_source: op.action_source || 'NOTDEFINED', coefficient: or(op.coefficient, null), purpose: op.purpose || null, self_weight: or(op.self_weight, null), groups: groups(op.groups) }),
        loads: (op) => {
          const on = String(op.on); const node = out.nodes.some((n) => n.id === on); const member = out.members.find((m) => m.id === on); const distance = or(op.distance, null);
          return { group: idOf('load_groups', op.group), on, kind: node || distance !== null ? 'point' : member && member.kind === 'surface' ? 'area' : 'line', force: op.force || [0, 0, 0], end_force: or(op.end_force, null), moment: or(op.moment, null), distance, coordinates: op.coordinates || 'global', projected: !!op.projected };
        },
      };
      const NOT = new Set(['id', 'ref', 'tool']);
      const change = (op) => {
        for (const k of Object.values(KEYS)) {
          const x = out[k].find((y) => y.id && y.id === String(op.id));
          if (!x) continue;
          const was = x.at;
          for (const [name, v] of Object.entries(op)) if (v !== null && v !== undefined && name in x && !NOT.has(name)) x[name] = name === 'group' ? idOf('load_groups', v) : name === 'groups' ? groups(v) : name === 'support' ? support(v) : v;
          // A node that moves takes the ends that lie in it along.
          if (k === 'nodes' && op.at && was) for (const m of out.members) if (m.model === x.model) { const to = (p) => (p && dist(p, was) <= NEAR ? op.at : p); m.start = to(m.start); m.end = to(m.end); if (m.outline) m.outline = m.outline.map(to); }
        }
      };
      for (const op of ops) {
        const key = KEYS[op.tool];
        if (key) out[key].push(Object.assign({ id: String(op.ref || ''), step: true, name: op.name || null, description: op.description || null }, make[key](op)));
        else if (op.tool === 'edit_structural_item') change(op);
        else if (op.tool === 'delete_elements') {
          const gone = new Set((op.ids || []).map(String));
          for (const k of Object.values(KEYS)) out[k] = out[k].filter((x) => !gone.has(x.id));
          out.loads = out.loads.filter((x) => !gone.has(x.on));
        }
      }
      for (const x of out.nodes) if (x.id) kinds.set(x.id, 'node');
      for (const x of out.members.concat(out.loads)) if (x.id) kinds.set(x.id, x.kind === 'point' ? 'node' : x.kind === 'area' ? 'surface' : x.kind);
      return out;
    }
    /** What each part read or proposed is (node, line, surface; a load by what it is spread over), for the unit its forces are said in. */
    const kinds = /** @type {Map<string, string>} */ (new Map());
    /** @param {any} id @returns {string} '' when it has not been read */
    const kindOf = (id) => kinds.get(String(id)) || '';
    /**
     * The next free name of a part made by hand, in the person's language: Knutpunkt 1, Stång 1, Skiva 1, Last 1 (G366), as the core would
     * count its own. @param {any} state stateOf's @param {string|null} model @param {string} what node, line, surface or load @param {string[]} [taken] names given at the same time
     */
    function freeName(state, model, what, taken = []) {
      const mine = model ? under(state, model) : { nodes: [], members: [], loads: [] };
      const had = new Set(mine.nodes.concat(mine.members, mine.loads).map((/** @type {any} */ x) => x.name).concat(taken)); let n = 1;
      while (had.has(D.t('analysis.auto.' + what, { n }))) n++;
      return D.t('analysis.auto.' + what, { n });
    }
    /**
     * The names of the nodes that new line members make at their ends, in the person's language (P-1989): per line [start, end], null
     * where a node is already, the model's or one that an earlier line of the same step makes; null for a line that makes none, and for a surface.
     * @param {any} state stateOf's @param {string|null} model @param {any[]} members with start and end, or an outline
     * @returns {Array<(string|null)[]|null>}
     */
    function endNames(state, model, members) {
      const at = (model ? under(state, model).nodes : []).map((/** @type {any} */ n) => n.at).filter(Boolean); const taken = /** @type {string[]} */ ([]);
      return members.map((m) => {
        if (!m || m.outline || !m.start || !m.end) return null;
        const names = [m.start, m.end].map((p) => { if (at.some((/** @type {number[]} */ q) => dist(p, q) <= NEAR)) return null; at.push(p); taken.push(freeName(state, model, 'node', taken)); return taken[taken.length - 1]; });
        return names.some(Boolean) ? names : null;
      });
    }
    /** How far a node's, a support's and a load's mark reaches, in metres. */
    const MARK = 0.2;
    /**
     * What the steps make or change, as lines seen from above, in the file's world in metres: a member along its line or round its
     * outline (an upright one a cross), a node a small square, a support a triangle and a fixed one a larger square, a load an arrow
     * the way it points in plan, and one that points down a ring with a cross. @param {Facts} facts the file's @param {Facts} state stateOf's
     * @returns {Array<{pts: number[][], closed: boolean, what: string, ref: string, z: number[]}>}
     */
    function marksOf(facts, state) {
      const out = /** @type {any[]} */ ([]);
      const fresh = (list) => state[list].filter((x) => x.step || JSON.stringify(x) !== JSON.stringify(facts[list].find((y) => y.id === x.id)));
      const frameOf = (id) => (state.models.find((m) => m.id === id) || { frame: WORLD }).frame;
      const put = (what, x, pts, closed) => out.push({ pts, closed, what, ref: x.id, z: [Math.min(...pts.map((p) => p[2])), Math.max(...pts.map((p) => p[2]))] });
      const round = (p, list, r) => list.map(([a, b]) => [p[0] + a * r, p[1] + b * r, p[2]]);
      const SQUARE = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; const RING = Array.from({ length: 8 }, (_x, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
      const cross = (what, x, p, r, z) => { for (const list of [[[-1, -1], [1, 1]], [[-1, 1], [1, -1]]]) { put(what, x, round(p, list, r), false); if (z) out[out.length - 1].z = z; } };
      for (const x of fresh('members')) {
        const pts = (x.outline || [x.start, x.end]).filter(Boolean).map((p) => toWorld(frameOf(x.model), p));
        if (x.outline ? pts.length < 3 : pts.length < 2) continue;
        if (!x.outline && Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) < 0.01) cross('member', x, pts[0], MARK / 2, [pts[0][2], pts[1][2]].sort((a, b) => a - b)); else put('member', x, pts, !!x.outline);
      }
      for (const x of fresh('nodes')) {
        if (!x.at) continue;
        const p = toWorld(frameOf(x.model), x.at); const held = x.support ? DOFS.filter((d) => x.support[d]).length : 0;
        if (held && held < DOFS.length) put('support', x, round(p, [[0, 0], [-1, -1.6], [1, -1.6]], MARK), true); else put(held ? 'support' : 'node', x, round(p, SQUARE, held ? MARK : MARK / 3), true);
      }
      for (const x of fresh('loads')) {
        const node = state.nodes.find((n) => n.id && n.id === x.on); const member = state.members.find((m) => m.id && m.id === x.on); const on = node || member;
        if (!on) continue;
        const f = frameOf(on.model); const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k); let at = /** @type {any[]} */ ([]);
        if (node) at = [node.at]; else if (member.outline) {
          const ring = member.outline; const mid = [0, 1, 2].map((i) => ring.reduce((n, p) => n + p[i], 0) / ring.length); at = [mid].concat(ring.map((p) => between(mid, p, 0.6)));
        } else if (member.start && member.end) {
          const l = dist(member.start, member.end) || 1;
          if (x.kind === 'point') at = [between(member.start, member.end, Math.min(1, (Number(x.distance) || 0) / l))]; else { const n = Math.max(2, Math.min(20, Math.round(l))); at = Array.from({ length: n + 1 }, (_y, i) => between(member.start, member.end, i / n)); }
        }
        const zero = toWorld(f, [0, 0, 0]); const way = toWorld(f, x.force || [0, 0, 0]).map((v, i) => v - zero[i]); const flat = Math.hypot(way[0], way[1]); const steep = Math.abs(way[2]) > flat;
        for (const p of at.filter(Boolean).map((q) => toWorld(f, q))) {
          if (steep || !flat) { put('load', x, round(p, RING, MARK / 2), true); if (way[2] < 0) cross('load', x, p, MARK / 2 * Math.SQRT1_2); continue; }
          const [u, v] = [way[0] / flat, way[1] / flat]; const from = (a, b) => [p[0] - u * a - v * b, p[1] - v * a + u * b, p[2]];
          put('load', x, [from(3 * MARK, 0), p], false); put('load', x, [from(MARK, MARK / 2), p, from(MARK, -MARK / 2)], false);
        }
      }
      return out;
    }
    /** What a model has: its nodes, members, load groups and the loads on its parts. @param {any} state @param {string|null} id */
    function under(state, id) {
      const mine = (list) => list.filter((x) => x.model === id); const nodes = mine(state.nodes); const members = mine(state.members); const ids = new Set(nodes.concat(members).map((x) => x.id).filter(Boolean));
      return { nodes, members, load_groups: mine(state.load_groups), loads: state.loads.filter((x) => ids.has(x.on)) };
    }

    // ---- an element's own lines ----------------------------------------------------------------------------------------------
    /** The one extrusion a body is, its cuts looked past; null for another body. @param {any} facts */
    function extrusionOf(facts) {
      let list = facts && Array.isArray(facts.items) ? facts.items : [];
      if (list.length === 1 && list[0].kind === 'mapped' && list[0].still) list = list[0].items || [];
      if (list.length !== 1 || !facts.placement) return null;
      const it = list[0].kind === 'boolean' && list[0].first ? list[0].first : list[0];
      return it.kind === 'extrusion' && it.frame && it.depth > 0 && !it.tapered && it.profile && it.profile.ring && it.profile.ring.length > 2 ? it : null;
    }
    /** The centre line of a beam or a column in the file's world, through the middle of its section. @param {any} facts data/ifc-shape's @returns {{start: number[], end: number[]}|null} */
    function axisOf(facts) {
      const it = extrusionOf(facts);
      if (!it) return null;
      const [x, y] = [0, 1].map((k) => { const v = it.profile.ring.map((p) => p[k]); return (Math.min(...v) + Math.max(...v)) / 2; });
      const at = (d) => toWorld(facts.placement, toWorld(it.frame, [x + it.dir[0] * d, y + it.dir[1] * d, it.dir[2] * d])).map((v) => tidy(v, 12));
      return { start: at(0), end: at(it.depth) };
    }
    /**
     * The middle plane of a slab, or of a wall whose foot is a rectangle, in the file's world, with its thickness; null for a round edge
     * and for a body made in another way. @param {any} facts data/ifc-shape's @returns {{outline: number[][], thickness: number}|null}
     */
    function planeOf(facts) {
      const it = extrusionOf(facts);
      if (!it) return null;
      const ring = it.profile.ring; const put = (p, d) => toWorld(facts.placement, toWorld(it.frame, [p[0] + it.dir[0] * d, p[1] + it.dir[1] * d, it.dir[2] * d])).map((v) => tidy(v, 12));
      if (!/^IfcWall/.test(facts.type || '')) {
        if (it.profile.curve ? !it.profile.curve.straight : it.profile.kind !== 'rectangle') return null;
        return { outline: ring.map((p) => put(p, it.depth / 2)), thickness: tidy(it.depth * Math.abs(it.dir[2])) };
      }
      const side = (i) => Math.hypot(ring[(i + 1) % 4][0] - ring[i % 4][0], ring[(i + 1) % 4][1] - ring[i % 4][1]); const diagonal = (i) => Math.hypot(ring[i + 2][0] - ring[i][0], ring[i + 2][1] - ring[i][1]);
      if (ring.length !== 4 || Math.abs(side(0) - side(2)) > NEAR || Math.abs(side(1) - side(3)) > NEAR || Math.abs(diagonal(0) - diagonal(1)) > NEAR) return null;
      const k = side(0) < side(1) ? 0 : 1; const half = (i) => [0, 1].map((c) => (ring[i % 4][c] + ring[(i + 1) % 4][c]) / 2); const a = half(k); const b = half(k + 2);
      return { outline: [put(a, 0), put(b, 0), put(b, it.depth), put(a, it.depth)], thickness: tidy(side(k)) };
    }
    /** The supports a node is given most often: held in every way, held but free to turn, and held in height alone. */
    const SUPPORTS = { fixed: { x: true, y: true, z: true, rx: true, ry: true, rz: true }, pinned: { x: true, y: true, z: true, rx: false, ry: false, rz: false }, height: { x: false, y: false, z: true, rx: false, ry: false, rz: false } };
    /** Which of them a support is; '' for none and 'own' for another. @param {any} support */
    const supportOf = (support) => (!support || !DOFS.some((d) => support[d]) ? '' : Object.keys(SUPPORTS).find((k) => DOFS.every((d) => SUPPORTS[k][d] === (support[d] || false))) || 'own');
    /**
     * The members that stand for elements: a line for a beam, a column or another long part, a surface for a slab or a wall. An end nearer
     * than `gather` to a node, or to an end before it, takes that point, so that parts meet in the analysis as they do in the building.
     * @param {any[]} shapes data/ifc-shape's of the elements @param {{frame: any, nodes: number[][], gather: number, taken: Set<string>}} o frame: the
     *   model's; nodes: the points there are; taken: the GlobalIds of the elements that have a member already
     * @returns {{members: Array<{name: string, element: string, start?: number[], end?: number[], outline?: number[][], thickness?: number}>, left: Array<{name: string, why: 'shape'|'taken'|'short'}>}}
     */
    function fromElements(shapes, o) {
      /** @type {any[]} */ const members = []; /** @type {any[]} */ const left = []; const points = o.nodes.slice(); const local = (p) => fromWorld(o.frame, p).map((v) => Math.round(v * 1e4) / 1e4 + 0);
      const gathered = (p) => { let best = /** @type {any} */ (null); for (const q of points) { const d = dist(p, q); if (d <= Math.max(o.gather, NEAR) && (!best || d < best.d)) best = { q, d }; } return best ? best.q : p; };
      const FLAT = /^Ifc(Slab|Wall|Roof|Plate)/;
      for (const f of shapes) {
        const name = f.name || `${f.type} ${f.id}`; const skip = (why) => { left.push({ name, why }); };
        if (o.taken.has(f.guid)) { skip('taken'); continue; }
        if (FLAT.test(f.type || '')) {
          const plane = planeOf(f);
          if (plane) members.push({ name, element: f.guid, outline: plane.outline.map(local), thickness: plane.thickness }); else skip('shape');
          continue;
        }
        const line = axisOf(f);
        if (!line) { skip('shape'); continue; }
        const start = gathered(local(line.start)); const end = gathered(local(line.end));
        if (dist(start, end) <= 10 * NEAR) { skip('short'); continue; }
        points.push(start, end); members.push({ name, element: f.guid, start, end });
      }
      return { members, left };
    }
    return { WHAT, DOFS, SUPPORTS, WORLD, read, load, stateOf, kindOf, freeName, endNames, under, marksOf, supportOf, toWorld, fromWorld, axisOf, planeOf, fromElements };
  });
})();
