// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The structure as it is analysed, the resources of the work and the objectives of the project for ai/write-tools (core 1.63.0,
 * P-764 and P-765). A structural analysis model has nodes with their supports, line and surface members, load groups and loads; a
 * resource works on tasks with hours and costs; an objective has its metrics and the objects it holds for. A call is checked as far
 * as it can be without the model; what the file's schema can hold and what is there already is the core's to check. A model, a load
 * group, a resource, a task and an objective are named by their name, ref, id or GlobalId; nodes, members and loads never by name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-analysis', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    const { LIMITS, ENUMS } = catalogue;
    const DOFS = ['x', 'y', 'z', 'rx', 'ry', 'rz'];
    const MODELS = ['LOADING_3D', 'IN_PLANE_LOADING_2D', 'OUT_PLANE_LOADING_2D'];
    const LINES = ['RIGID_JOINED_MEMBER', 'PIN_JOINED_MEMBER', 'CABLE', 'TENSION_MEMBER', 'COMPRESSION_MEMBER'];
    const SURFACES = ['SHELL', 'BENDING_ELEMENT', 'MEMBRANE_ELEMENT'];
    const GROUPS = ['LOAD_CASE', 'LOAD_GROUP', 'LOAD_COMBINATION'];
    const ACTIONS = ['PERMANENT_G', 'VARIABLE_Q', 'EXTRAORDINARY_A', 'NOTDEFINED'];
    const SOURCES = ['DEAD_LOAD_G', 'COMPLETION_G1', 'LIVE_LOAD_Q', 'SNOW_S', 'WIND_W', 'PRESTRESSING_P', 'SETTLEMENT_U', 'TEMPERATURE_T', 'EARTHQUAKE_E', 'FIRE', 'IMPULSE', 'IMPACT', 'TRANSPORT', 'ERECTION', 'PROPPING',
      'SYSTEM_IMPERFECTION', 'SHRINKAGE', 'CREEP', 'LACK_OF_FIT', 'BUOYANCY', 'ICE', 'CURRENT', 'WAVE', 'RAIN', 'BRAKES', 'NOTDEFINED'];
    const RESOURCES = ['labor', 'equipment', 'material', 'product', 'crew', 'subcontract'];
    const GRADES = ['HARD', 'SOFT', 'ADVISORY', 'NOTDEFINED'];
    const QUALIFIERS = ['CODECOMPLIANCE', 'CODEWAIVER', 'DESIGNINTENT', 'EXTERNAL', 'HEALTHANDSAFETY', 'MERGECONFLICT', 'MODELVIEW', 'PARAMETER', 'REQUIREMENT', 'SPECIFICATION', 'TRIGGERCONDITION', 'NOTDEFINED'];
    const AGGREGATORS = ['LOGICALAND', 'LOGICALOR', 'LOGICALXOR', 'LOGICALNOTAND', 'LOGICALNOTOR'];
    const BENCHMARKS = ['GREATERTHAN', 'GREATERTHANOREQUALTO', 'LESSTHAN', 'LESSTHANOREQUALTO', 'EQUALTO', 'NOTEQUALTO', 'INCLUDES', 'NOTINCLUDES', 'INCLUDEDIN', 'NOTINCLUDEDIN'];
    const SIGNS = { GREATERTHAN: '>', GREATERTHANOREQUALTO: '≥', LESSTHAN: '<', LESSTHANOREQUALTO: '≤', EQUALTO: '=', NOTEQUALTO: '≠' };
    const CREATES = ['create_structural_model', 'create_structural_connection', 'create_structural_member', 'create_load_group', 'create_structural_load', 'create_resource', 'create_objective'];
    /** The steps that take something away, which the person confirms. */
    const DELETES = ['remove_objective'];
    /** The fields of these operations that name an object, beside those ai/write-tools knows already (GlobalIds of a proposal, and refs). */
    const NAMING = ['model', 'on', 'group', 'resource', 'objective'];
    /** What edit_structural_item changes of each kind. */
    const EDITS = { create_structural_connection: ['at', 'support'], line: ['predefined_type', 'axis', 'start_release', 'end_release', 'element'], surface: ['predefined_type', 'thickness', 'element'],
      create_structural_load: ['force', 'end_force', 'moment', 'distance', 'coordinates', 'projected', 'group'], create_load_group: ['action_type', 'action_source', 'coefficient', 'purpose', 'self_weight', 'groups'], create_structural_model: ['predefined_type'] };

    /** @param {any} h ai/write-tools' helpers, with prices and priceText of ai/write-planning */
    function create(h) {
      const { given, finite, number, text, fmt, idsText } = h;
      const t = (k, p) => D.t(k, p);
      const has = (v) => v !== null && v !== undefined;
      const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
      const clean = (a, key) => { const v = text(a, key); return v === null ? null : v.trim(); };
      const texts = (a, op, keys) => { for (const key of keys) { const v = clean(a, key); if (v) op[key] = v; } };
      /** A text a step changes: null leaves it, and an empty one takes it off. */
      const changed = (a, op, keys) => { for (const key of keys) if (has(a[key])) op[key] = clean(a, key) || ''; };
      function named(a, tool, what) { const name = clean(a, 'name'); if (!name) throw new Error(`name is required: the ${what}'s name`); return { tool, name }; }
      function renamed(a, op) { if (!has(a.name)) return; op.name = clean(a, 'name'); if (!op.name) throw new Error('name must not be empty; null keeps it'); }
      function flag(a, key, op) { if (!has(a[key])) return; if (typeof a[key] !== 'boolean') throw new Error(`${key} must be true, false or null`); op[key] = a[key]; }
      function removing(a, op) { flag(a, 'remove', op); if (op.remove === false) delete op.remove; }
      function oneOf(a, key, values, op) {
        if (!given(a[key])) return;
        const v = values[0] === values[0].toLowerCase() ? String(a[key]).trim().toLowerCase() : String(a[key]).trim().toUpperCase();
        if (!values.includes(v)) throw new Error(`${key} must be ${values.join(', ')} or null`);
        op[key] = v;
      }
      /** [x, y, z]. */
      function triple(v, key, unit) { if (!Array.isArray(v) || v.length !== 3 || !v.every(finite)) throw new Error(`${key} is [x, y, z] in ${unit}`); return v.slice(); }
      function triples(a, op, keys, unit) { for (const key of keys) if (given(a[key])) op[key] = triple(a[key], key, unit); }
      const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      /** An object by its ref, GlobalId, id or name. @param {any} cs @param {any} v @param {string} key @param {string[]} made @param {string} what */
      function thing(cs, v, key, made, what) {
        const x = typeof v === 'string' ? v.trim() : v;
        if (Number.isInteger(x) || (typeof x === 'string' && (h.REF.test(x) || /^\d+$/.test(x)))) {
          const id = h.idOrRef(cs, x, key); const tool = h.madeBy(cs, id);
          if (tool && !made.includes(tool)) throw new Error(`${key} ${id} is made by ${tool}, and ${key} names a ${what}: its ref, GlobalId, id or name`);
          return id;
        }
        if (typeof x !== 'string' || !x || x.length > LIMITS.text_length) throw new Error(`${key} is a ${what}'s ref, GlobalId, id or name of at most ${LIMITS.text_length} characters`);
        return x;
      }
      const required = (cs, a, key, made, what) => { if (!given(a[key])) throw new Error(`${key} is required: the ${what}'s ref, GlobalId, id or name`); return thing(cs, a[key], key, made, what); };
      const inModel = (cs, a, op) => { if (given(a.model)) op.model = thing(cs, a.model, 'model', ['create_structural_model', 'create_group'], 'structural analysis model'); return op; };
      /** A part of the analysis model by its id, GlobalId or ref, never its name. */
      function part(cs, v, key, made, what) {
        const id = h.idOrRef(cs, v, key); const tool = h.madeBy(cs, id);
        if (tool && !made.includes(tool)) throw new Error(`${key} ${id} is made by ${tool}, not ${what}`);
        return id;
      }
      function list(a, key, most, what) {
        if (!Array.isArray(a[key]) || a[key].length > most) throw new Error(`${key} is a list of at most ${most} ${what}, or null`);
        return a[key];
      }

      // ---- the analysis model ----
      function support(a, op) {
        if (!given(a.support)) return;
        if (!plain(a.support) || Object.keys(a.support).some((k) => !DOFS.includes(k))) throw new Error('support is {x, y, z, rx, ry, rz}, each true (held), false (free) or a stiffness in kN/m or kNm/rad');
        op.support = {};
        for (const k of DOFS) {
          const v = a.support[k];
          if (!has(v)) continue;
          if (typeof v !== 'boolean' && !(finite(v) && v > 0)) throw new Error(`support.${k} is true (held), false (free) or a stiffness above zero`);
          op.support[k] = v;
        }
      }
      function releases(a, op) {
        for (const key of ['start_release', 'end_release']) {
          if (!has(a[key])) continue;
          const free = [...new Set(list(a, key, 6, `of ${DOFS.join(', ')}`).map((x) => String(x).trim().toLowerCase()))];
          if (free.some((x) => !DOFS.includes(x))) throw new Error(`${key} lists what is free at the end of the member, of ${DOFS.join(', ')} in its own axes, such as ["ry", "rz"] for a hinge`);
          if (free.length === 6) throw new Error(`${key} frees every movement, so the member would not be joined there`);
          op[key] = free;
        }
      }
      function thick(a, op) {
        const v = number(a, 'thickness', { positive: true });
        if (v !== null && v > LIMITS.max_depth) throw new Error(`thickness is at most ${LIMITS.max_depth} m`);
        if (v !== null) op.thickness = v;
      }
      /** The element a member stands for: any the model has, or one made by a step that makes an element. */
      function element(cs, a, op) {
        if (!given(a.element)) return;
        op.element = h.idOrRef(cs, a.element, 'element');
        const tool = h.madeBy(cs, op.element);
        if (tool && h.noElement(tool)) throw new Error(`element ${op.element} is made by ${tool}; it is the beam, column, wall or slab the member stands for`);
      }
      function groups(cs, a, op, type) {
        if (!has(a.groups)) return;
        const rows = list(a, 'groups', LIMITS.max_ids, '{id, factor}');
        if (rows.length && type === 'LOAD_GROUP') throw new Error('a LOAD_GROUP holds loads alone; a LOAD_CASE holds load groups and a LOAD_COMBINATION load cases');
        op.groups = rows.map((x, i) => {
          if (!plain(x) || !given(x.id) || Object.keys(x).some((k) => k !== 'id' && k !== 'factor')) throw new Error(`groups[${i}] is {id, factor}`);
          const out = { id: thing(cs, x.id, `groups[${i}].id`, ['create_load_group'], 'load group') };
          if (has(x.factor)) {
            if (!finite(x.factor)) throw new Error(`groups[${i}].factor is a number`);
            if (type && type !== 'LOAD_COMBINATION') throw new Error(`groups[${i}].factor is for a LOAD_COMBINATION`);
            out.factor = x.factor;
          }
          const made = h.stepOf(cs, out.id);
          if (made && made.tool === 'create_load_group' && (made.type === 'LOAD_COMBINATION' || (type === 'LOAD_CASE' && made.type !== 'LOAD_GROUP'))) throw new Error(`groups[${i}]: ${out.id} is a ${made.type || 'LOAD_CASE'}; a LOAD_CASE holds load groups and a LOAD_COMBINATION load cases`);
          return out;
        });
        if (new Set(op.groups.map((g) => String(g.id))).size !== op.groups.length) throw new Error('groups names a load group twice');
      }
      function acting(a, op, type) {
        oneOf(a, 'action_type', ACTIONS, op); oneOf(a, 'action_source', SOURCES, op);
        const c = number(a, 'coefficient', { unit: 'a factor' }); if (c !== null) op.coefficient = c;
        if (given(a.self_weight)) {
          if (type && type !== 'LOAD_CASE') throw new Error('self_weight is for a LOAD_CASE');
          op.self_weight = triple(a.self_weight, 'self_weight', 'parts of the weight, [0, 0, -1] for all of it downwards');
        }
      }
      /** A load's forces and axes. @param {any} a @param {any} op @param {boolean} fresh a new load */
      function loading(a, op, fresh) {
        triples(a, op, ['force', 'end_force'], 'kN, or kN/m along a line and kN/m2 over a surface'); triples(a, op, ['moment'], 'kNm');
        const d = number(a, 'distance'); if (d !== null && d < 0) throw new Error('distance is where a point load lies on a line member, in metres from its start');
        if (d !== null) op.distance = d;
        if (given(a.coordinates)) oneOf(a, 'coordinates', ['global', 'local'], op);
        flag(a, 'projected', op);
        if (has(op.end_force) && has(op.distance)) throw new Error('end_force is for a load along the whole member and distance for a point load on it: give one of them');
        if (op.projected && (has(op.distance) || op.coordinates === 'local')) throw new Error('a load per projected length, such as snow, lies along a line or over a surface and is in the global axes');
        if (fresh && !['force', 'end_force', 'moment'].some((k) => op[k] && op[k].some((v) => v !== 0))) throw new Error('the load is zero: give force or moment');
      }

      // ---- resources and objectives ----
      function tasksOf(cs, a, op) {
        const rows = list(a, 'tasks', LIMITS.max_ids, 'tasks');
        const out = [...new Set(rows.map((x) => thing(cs, x, 'tasks', ['create_task', 'create_phase'], 'task')))];
        if (out.length) op.tasks = out;
      }
      const UNITS = ENUMS.cost_units;
      function using(a, op) {
        for (const [key, most] of /** @type {Array<[string, number]>} */ ([['work', 1e6], ['usage', 1e5]])) {
          const v = number(a, key, { unit: key === 'work' ? 'hours' : 'how many at a time' });
          if (v === null) continue;
          if (v < 0 || v > most || (key === 'usage' && !v)) throw new Error(key === 'work' ? 'work is the hours of work in all, such as 40, or 0 to take them off' : 'usage is how many are used at a time, such as 3 workers, above zero');
          op[key] = v;
        }
        if (given(a.quantity)) {
          const q = a.quantity;
          if (!plain(q) || !UNITS.includes(q.unit) || !finite(q.value) || q.value <= 0) throw new Error(`quantity is {value, unit}, above zero, with unit one of ${UNITS.join(', ')}`);
          if (q.unit === 'pcs' && !Number.isInteger(q.value)) throw new Error('quantity.value is a count, a whole number of pieces');
          op.quantity = { value: q.value, unit: q.unit };
        }
        if (Array.isArray(a.costs) && !a.costs.length && op.tool === 'edit_resource') op.costs = [];
        else { const costs = h.prices(a, 'costs'); if (costs) op.costs = costs; }
      }
      function metrics(a, op) {
        if (!has(a.metrics)) return;
        const keys = ['name', 'benchmark', 'value', 'unit', 'source', 'property'];
        const rows = list(a, 'metrics', LIMITS.max_metrics, `{${keys.join(', ')}}`);
        op.metrics = rows.map((x, i) => {
          const at = `metrics[${i}]`;
          if (!plain(x) || Object.keys(x).some((k) => !keys.includes(k))) throw new Error(`${at} is {${keys.join(', ')}}`);
          const name = clean(x, 'name'); if (!name) throw new Error(`${at}.name says what is measured`);
          const out = /** @type {any} */ ({ name });
          if (!given(x.benchmark)) throw new Error(`${at}.benchmark is required: ${BENCHMARKS.join(', ')}`);
          oneOf(x, 'benchmark', BENCHMARKS, out);
          if (given(x.value)) {
            if (!finite(x.value) && typeof x.value !== 'string' && typeof x.value !== 'boolean') throw new Error(`${at}.value is a number, a text, true or false, or null`);
            out.value = typeof x.value === 'string' ? x.value.slice(0, LIMITS.text_length) : x.value;
          }
          if (given(x.unit)) {
            if (!UNITS.includes(x.unit) || !finite(out.value)) throw new Error(`${at}.unit is the unit of a number, one of ${UNITS.join(', ')}`);
            if (x.unit === 'pcs' && !Number.isInteger(out.value)) throw new Error(`${at}.value is a count, a whole number`);
            out.unit = x.unit;
          }
          texts(x, out, ['source']);
          if (given(x.property)) {
            if (!plain(x.property) || !clean(x.property, 'set') || !clean(x.property, 'name')) throw new Error(`${at}.property is {set, name}, the property that is measured, such as Pset_WallCommon and FireRating`);
            out.property = { set: clean(x.property, 'set'), name: clean(x.property, 'name') };
          }
          return out;
        });
        if (!op.metrics.length && op.tool === 'create_objective') delete op.metrics;
      }
      const DOC_STATUSES = ['DRAFT', 'FINALDRAFT', 'FINAL', 'REVISION', 'NOTDEFINED'];
      /** The document an objective comes from (core 1.135.0): what is given of it, {} for none. */
      function standard(a, op) {
        const x = a.standard; if (!has(x)) return;
        const keys = ['identification', 'name', 'edition', 'location', 'status'];
        if (!plain(x) || Object.keys(x).some((k) => !keys.includes(k))) throw new Error(`standard is {${keys.join(', ')}}, {} for none, or null`);
        const out = /** @type {any} */ ({}); texts(x, out, ['identification', 'name', 'edition']); oneOf(x, 'status', DOC_STATUSES, out);
        // Whole or not at all: a text cut short would be another address.
        const location = typeof x.location === 'string' ? x.location.trim() : ''; if (has(x.location) && typeof x.location !== 'string') throw new Error('standard.location is a text');
        if (location) { if (location.length > 2000 || !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(location)) throw new Error("standard.location is the document's address, such as https://..., without spaces"); out.location = location; }
        if (Object.keys(out).length && !out.identification && !out.name) throw new Error('standard needs an identification or a name');
        if (Object.keys(out).length || op.tool === 'edit_objective') op.standard = out;
      }
      const judged = (a, op) => { standard(a, op); oneOf(a, 'grade', GRADES, op); oneOf(a, 'qualifier', QUALIFIERS, op); oneOf(a, 'aggregator', AGGREGATORS, op); metrics(a, op); };
      const objective = (cs, a) => required(cs, a, 'objective', ['create_objective'], 'objective');
      const NEVER = ['create_objective', 'create_context', 'create_drawing'];
      function held(cs, a) {
        const ids = [...new Set(h.idList(cs, a.ids))]; const wrong = ids.find((id) => NEVER.includes(h.madeBy(cs, id)));
        if (wrong !== undefined) throw new Error(`${wrong} is made by ${h.madeBy(cs, wrong)}; an objective holds for elements, types, rooms, storeys and tasks`);
        return ids;
      }

      const BUILD = {
        create_structural_model(_cs, a) {
          const op = named(a, 'create_structural_model', 'structural analysis model');
          texts(a, op, ['description']); oneOf(a, 'predefined_type', MODELS, op);
          if (given(a.building)) op.building = thing(_cs, a.building, 'building', ['create_building', 'copy_building', 'create_existing_building'], 'building');
          return op;
        },
        create_structural_connection(cs, a) {
          const op = inModel(cs, a, { tool: 'create_structural_connection' });
          texts(a, op, ['name', 'description']);
          op.at = triple(a.at, 'at', 'metres'); support(a, op);
          if (given(a.members)) { const ids = list(a, 'members', LIMITS.max_ids, 'members').map((x) => part(cs, x, 'members', ['create_structural_member'], 'a member of the analysis model')); if (ids.length) op.members = ids; }
          return op;
        },
        create_structural_member(cs, a) {
          const op = inModel(cs, a, { tool: 'create_structural_member' });
          const line = given(a.start) || given(a.end);
          if (line === given(a.outline) || (line && !(given(a.start) && given(a.end)))) throw new Error('give start and end for a line member (a beam, a column, a brace), or outline for a surface member (a slab, a wall)');
          for (const key of line ? ['thickness'] : ['axis', 'start_release', 'end_release', 'node_names']) if (given(a[key]) && !(Array.isArray(a[key]) && !a[key].length)) throw new Error(`${key} is for a ${line ? 'surface' : 'line'} member`);
          texts(a, op, ['name', 'description']);
          if (line) {
            triples(a, op, ['start', 'end'], 'metres');
            if (gap(op.start, op.end) < 0.001) throw new Error('the member has no length: start and end are the same point');
            triples(a, op, ['axis'], 'a direction'); releases(a, op);
            for (const key of ['start_release', 'end_release']) if (op[key] && !op[key].length) delete op[key];
            if (given(a.node_names) && !(Array.isArray(a.node_names) && !a.node_names.length)) {
              if (!Array.isArray(a.node_names) || a.node_names.length !== 2) throw new Error('node_names is two names, [start, end]; null for a node that is there already');
              const called = a.node_names.map((/** @type {any} */ v) => (given(v) ? String(v).trim().slice(0, 200) || null : null)); if (called.some(Boolean)) op.node_names = called;
            }
          } else {
            op.outline = list(a, 'outline', LIMITS.max_outline, 'corners').map((p) => triple(p, 'each corner of outline', 'metres'));
            while (op.outline.length > 3 && gap(op.outline[0], op.outline[op.outline.length - 1]) < 0.001) op.outline.pop();
            if (op.outline.length < 3) throw new Error('outline is the corners of the member\'s middle plane, three or more [x, y, z] in metres');
            thick(a, op);
          }
          oneOf(a, 'predefined_type', line ? LINES : SURFACES, op); element(cs, a, op);
          return op;
        },
        create_load_group(cs, a) {
          const op = inModel(cs, a, named(a, 'create_load_group', 'load group'));
          texts(a, op, ['description', 'purpose']); oneOf(a, 'type', GROUPS, op);
          const type = op.type || 'LOAD_CASE';
          acting(a, op, type); groups(cs, a, op, type);
          if (type === 'LOAD_COMBINATION' && !(op.groups && op.groups.length)) throw new Error('a LOAD_COMBINATION needs groups, its load cases with their factors');
          if (op.groups && !op.groups.length) delete op.groups;
          return op;
        },
        create_structural_load(cs, a) {
          if (!given(a.on)) throw new Error('on is required: the node or the member the load is on, its id, GlobalId or ref');
          const op = { tool: 'create_structural_load', on: part(cs, a.on, 'on', ['create_structural_connection', 'create_structural_member'], 'a node or a member of the analysis model'), group: required(cs, a, 'group', ['create_load_group'], 'load case') };
          const group = h.stepOf(cs, op.group);
          if (group && group.type === 'LOAD_COMBINATION') throw new Error('a load is put in a load case or a load group, not in a combination');
          texts(a, op, ['name', 'description']); loading(a, op, true);
          const on = h.stepOf(cs, op.on); const surface = !!(on && on.outline); const node = !!(on && on.at);
          if ((surface || node) && has(op.distance)) throw new Error('distance is where a point load lies on a line member, in metres from its start');
          if ((surface || node) && has(op.end_force)) throw new Error('end_force is the load at the far end of a line member, for a load that changes along it');
          if (surface && has(op.moment)) throw new Error('a load on a surface has no moment');
          if (node && op.projected) throw new Error('projected is for a load along a line or over a surface');
          if (on && on.start && has(op.distance) && op.distance > gap(on.start, on.end) + 0.001) throw new Error(`distance is 0 to the member's length, ${fmt(gap(on.start, on.end))} m`);
          return op;
        },
        edit_structural_item(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the part of the analysis model, its id, GlobalId or ref');
          const op = { tool: 'edit_structural_item', id: part(cs, a.id, 'id', ['create_structural_model', 'create_structural_connection', 'create_structural_member', 'create_load_group', 'create_structural_load'], 'a part of a structural analysis model') };
          texts(a, op, ['name']); changed(a, op, ['description', 'purpose']);
          triples(a, op, ['at'], 'metres'); support(a, op); triples(a, op, ['axis'], 'a direction'); releases(a, op); thick(a, op); element(cs, a, op);
          const made = h.stepOf(cs, op.id); const surface = made && made.outline;
          oneOf(a, 'predefined_type', !made ? LINES.concat(SURFACES, MODELS) : made.tool === 'create_structural_model' ? MODELS : surface ? SURFACES : LINES, op);
          const type = made && made.tool === 'create_load_group' ? made.type || 'LOAD_CASE' : null;
          acting(a, op, type); groups(cs, a, op, type); loading(a, op, false);
          if (given(a.group)) op.group = thing(cs, a.group, 'group', ['create_load_group'], 'load case');
          const fields = Object.keys(op).filter((k) => !['tool', 'id', 'name', 'description'].includes(k));
          if (made) {
            const takes = EDITS[made.tool === 'create_structural_member' ? (surface ? 'surface' : 'line') : made.tool];
            const wrong = fields.find((k) => !takes.includes(k));
            if (wrong) throw new Error(`${wrong} is not for ${op.id}, made by ${made.tool}; it takes name, description and ${takes.join(', ')}`);
          }
          if (!fields.length && op.name === undefined && op.description === undefined) throw new Error('nothing to change: give name, description or a field of its kind');
          return op;
        },
        create_resource(cs, a) {
          const op = named(a, 'create_resource', 'resource');
          if (!given(a.kind)) throw new Error(`kind is required: ${RESOURCES.join(', ')}`);
          oneOf(a, 'kind', RESOURCES, op); texts(a, op, ['identification', 'description']);
          if (given(a.predefined_type)) {
            op.predefined_type = String(a.predefined_type).trim().toUpperCase();
            if (!/^[A-Z0-9_]+$/.test(op.predefined_type)) throw new Error('predefined_type is a value of the resource\'s PredefinedType in capitals, such as CARPENTRY, or null');
          }
          if (given(a.parent)) op.parent = thing(cs, a.parent, 'parent', ['create_resource'], 'resource');
          if (given(a.tasks)) tasksOf(cs, a, op);
          using(a, op);
          return op;
        },
        edit_resource(cs, a) {
          const op = { tool: 'edit_resource', resource: required(cs, a, 'resource', ['create_resource'], 'resource') };
          renamed(a, op); changed(a, op, ['identification', 'description']); using(a, op);
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give name, identification, description, work, usage, quantity or costs');
          return op;
        },
        assign_resource(cs, a) {
          const op = { tool: 'assign_resource', resource: required(cs, a, 'resource', ['create_resource'], 'resource') };
          if (!given(a.tasks)) throw new Error('tasks names the tasks the resource works on');
          tasksOf(cs, a, op); removing(a, op);
          if (!op.tasks) throw new Error('tasks names the tasks the resource works on');
          return op;
        },
        create_objective(cs, a) {
          const op = named(a, 'create_objective', 'objective');
          texts(a, op, ['description', 'source', 'intent', 'creating_actor']); judged(a, op);
          if (given(a.ids) && !(Array.isArray(a.ids) && !a.ids.length)) op.ids = held(cs, a);
          return op;
        },
        edit_objective(cs, a) {
          const op = { tool: 'edit_objective', objective: objective(cs, a) };
          renamed(a, op); changed(a, op, ['description', 'source', 'intent', 'creating_actor']); judged(a, op);
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give name, description, source, grade, qualifier, aggregator, intent, creating_actor, standard or metrics');
          return op;
        },
        assign_objective(cs, a) {
          const op = { tool: 'assign_objective', objective: objective(cs, a), ids: held(cs, a) }; removing(a, op);
          return op;
        },
        remove_objective(cs, a) {
          if (a.confirm !== true) throw new Error('confirm must be true: ask the person before an objective is removed');
          return { tool: 'remove_objective', objective: objective(cs, a), confirm: true };
        },
      };

      // ---- in words ----
      const one = (v) => (typeof v === 'number' ? '#' + v : fmt(v));
      const ref = (op) => ({ ref: op.ref || '', name: op.name || '' });
      const facts = (parts) => { const s = parts.filter(Boolean).join(', '); return s ? ': ' + s : ''; };
      const point = (p) => '(' + p.map(fmt).join(', ') + ')';
      const say = (key, v) => (has(v) ? t('ai.change.analysis.' + key + '.' + v) : null);
      const free = (rows) => t('ai.change.analysis.free', { list: rows.join(', ') });
      function supportText(s) {
        if (!has(s)) return null;
        const on = DOFS.filter((k) => s[k]); const held = on.filter((k) => s[k] === true);
        if (!on.length) return t('ai.change.analysis.support.none');
        if (held.length === 6) return t('ai.change.analysis.support.fixed');
        if (on.length === 3 && held.join() === 'x,y,z') return t('ai.change.analysis.support.pinned');
        return t('ai.change.analysis.support', { list: on.map((k) => (s[k] === true ? k : `${k} ${fmt(s[k])} ${k.length > 1 ? 'kNm/rad' : 'kN/m'}`)).join(', ') });
      }
      const releaseText = (op) => [['start_release', 'start'], ['end_release', 'end']].filter(([k]) => op[k]).map(([k, end]) => t('ai.change.analysis.' + end, { what: op[k].length ? free(op[k]) : t('ai.change.analysis.rigid') }));
      const groupFacts = (op) => [say('action', op.action_type === 'NOTDEFINED' ? null : op.action_type), op.action_source && op.action_source !== 'NOTDEFINED' ? t('ai.change.analysis.source.' + op.action_source) : null,
        has(op.coefficient) ? t('ai.change.analysis.coefficient', { n: fmt(op.coefficient) }) : null, op.purpose || null, op.self_weight ? t('ai.change.analysis.weight', { v: point(op.self_weight) }) : null]
        .concat((op.groups || []).slice(0, 6).map((g) => (has(g.factor) ? `${fmt(g.factor)} × ` : '') + one(g.id)), (op.groups || []).length > 6 ? '…' : null);
      // `lies` (point, line or area) is what the load is on, where the one who asks for the words knows it (ui/bearbeta/change-steps); a place
      // on a member is a point, a force at its end a line, and else it is what was read of the part last (G366). Where nobody knows, no unit is
      // said: a wrong one is worse (G421).
      const read = (op) => (D.has('data/model-analysis') ? { node: 'point', line: 'line', surface: 'area' }[D.require('data/model-analysis').kindOf(has(op.on) ? op.on : op.id)] || '' : '');
      const liesOn = (op) => (has(op.distance) ? 'point' : op.lies || (op.end_force ? 'line' : read(op)));
      const loadUnit = (op, unit) => { const on = liesOn(op); return on ? unit + { point: '', line: '/m', area: '/m²' }[on] : ''; };
      const loadText = (what, v, unit) => t('ai.change.analysis.' + what, { v: point(v), unit }).trim(); const area = (op) => (liesOn(op) === 'area' ? '.area' : '');
      const loadFacts = (op) => [op.force ? loadText('force', op.force, loadUnit(op, 'kN')) : null, op.end_force ? loadText('endforce', op.end_force, 'kN/m') : null, op.moment ? loadText('moment', op.moment, loadUnit(op, 'kNm')) : null,
        has(op.distance) ? t('ai.change.analysis.distance', { d: fmt(op.distance) }) : null, op.coordinates === 'local' ? t('ai.change.analysis.local' + area(op)) : null, op.projected ? t('ai.change.analysis.projected' + area(op)) : null];
      const unitText = (u) => (u === 'pcs' ? t('ai.change.cost.pcs') : ({ m2: 'm²', m3: 'm³' }[u] || u));
      const usingFacts = (op) => [has(op.work) ? t('ai.change.resource.work', { n: fmt(op.work) }) : null, has(op.usage) ? t('ai.change.resource.usage', { n: fmt(op.usage) }) : null,
        op.quantity ? t('ai.change.resource.quantity', { value: fmt(op.quantity.value), unit: unitText(op.quantity.unit) }) : null].concat((op.costs || []).map((/** @type {any} */ v) => (v.category ? h.priceText(v, op.currency) : t('ai.change.resource.cost', { price: h.priceText(v, op.currency) }))), op.costs && !op.costs.length ? t('ai.change.cost.novalues') : null);
      const changes = (op) => [op.name ? t('ai.change.edit.name', { name: op.name }) : null]
        .concat(['identification', 'description'].filter((k) => op[k] !== undefined).map((k) => (op[k] ? t('ai.change.text.' + k, { value: op[k] }) : t('ai.change.text.' + k + '.none'))));
      const valueText = (v) => (typeof v === 'boolean' ? t(v ? 'ai.change.objective.yes' : 'ai.change.objective.no') : fmt(v));
      const metricText = (m) => `${m.name} ${SIGNS[m.benchmark] || t('ai.change.objective.benchmark.' + m.benchmark)}${has(m.value) ? ' ' + valueText(m.value) : ''}${m.unit ? ' ' + unitText(m.unit) : ''}`;
      const documentText = (/** @type {any} */ d) => [[d.identification, d.edition].filter(Boolean).join(', '), d.name, d.status && d.status !== 'NOTDEFINED' ? t('ai.change.objective.status.' + d.status) : null, d.location].filter(Boolean).join('; ');
      const objectiveFacts = (op) => [op.grade && op.grade !== 'NOTDEFINED' ? t('ai.change.objective.grade.' + op.grade) : null, op.source ? t('ai.change.objective.source', { source: op.source }) : null,
        op.intent ? t('ai.change.objective.intent', { value: op.intent }) : null, op.creating_actor ? t('ai.change.objective.actor', { value: op.creating_actor }) : null, op.standard && Object.keys(op.standard).length ? t('ai.change.objective.standard', { value: documentText(op.standard) }) : null]
        .concat((op.metrics || []).slice(0, 4).map(metricText), (op.metrics || []).length > 4 ? '…' : null, op.metrics && !op.metrics.length ? t('ai.change.objective.nometrics') : null);
      const DESCRIBE = {
        create_structural_model: (op) => t('ai.change.create_structural_model', ref(op)) + facts([say('model', op.predefined_type), has(op.building) ? one(op.building) : null]),
        create_structural_connection: (op) => t('ai.change.create_structural_connection', ref(op)) + facts([point(op.at), supportText(op.support), op.members ? t('ai.change.analysis.onmembers', { ids: idsText(op.members) }) : null]),
        create_structural_member: (op) => t(op.start ? 'ai.change.create_structural_member' : 'ai.change.create_structural_member.surface', ref(op)) + facts([op.start ? t('ai.change.analysis.line', { from: point(op.start), to: point(op.end) }) : t('ai.change.analysis.corners', { n: op.outline.length }),
          has(op.thickness) ? t('ai.change.analysis.thickness', { d: fmt(op.thickness) }) : null, say('member', op.predefined_type), ...releaseText(op), has(op.element) ? t('ai.change.analysis.element', { id: one(op.element) }) : null]),
        create_load_group: (op) => t('ai.change.create_load_group.' + (op.type || 'LOAD_CASE'), ref(op)) + facts(groupFacts(op)),
        create_structural_load: (op) => t('ai.change.create_structural_load', Object.assign(ref(op), { on: one(op.on), group: one(op.group) })) + facts(loadFacts(op)),
        edit_structural_item: (op) => t('ai.change.edit_structural_item', { id: one(op.id) }) + facts(changes(op).concat(op.at ? t('ai.change.analysis.at', { v: point(op.at) }) : null, supportText(op.support), LINES.concat(SURFACES).includes(op.predefined_type) ? say('member', op.predefined_type) : say('model', op.predefined_type),
          op.axis ? t('ai.change.analysis.axis', { v: point(op.axis) }) : null, releaseText(op), has(op.thickness) ? t('ai.change.analysis.thickness', { d: fmt(op.thickness) }) : null, has(op.element) ? t('ai.change.analysis.element', { id: one(op.element) }) : null,
          loadFacts(op), op.projected === false ? t('ai.change.analysis.projected.none' + area(op)) : null, op.coordinates === 'global' ? t('ai.change.analysis.global') : null, has(op.group) ? t('ai.change.analysis.group', { group: one(op.group) }) : null, groupFacts(op),
          op.purpose === '' ? t('ai.change.analysis.purpose.none') : null, op.groups && !op.groups.length ? t('ai.change.analysis.groups.none') : null)),
        create_resource: (op) => t('ai.change.create_resource', Object.assign(ref(op), { kind: t('ai.change.resource.kind.' + op.kind) })) + facts([op.identification, op.predefined_type ? h.ifcSaid.kind(op.predefined_type) : null, has(op.parent) ? t('ai.change.task.parent', { parent: one(op.parent) }) : null,
          op.tasks ? t('ai.change.resource.tasks', { tasks: op.tasks.map(one).join(', ') }) : null].concat(usingFacts(op))),
        edit_resource: (op) => t('ai.change.edit_resource', { resource: one(op.resource) }) + facts(changes(op).concat(usingFacts(op))),
        assign_resource: (op) => t(op.remove ? 'ai.change.assign_resource.remove' : 'ai.change.assign_resource', { resource: one(op.resource), tasks: op.tasks.map(one).join(', ') }),
        create_objective: (op) => t('ai.change.create_objective', ref(op)) + facts(objectiveFacts(op).concat(op.ids ? t('ai.change.objective.ids', { n: op.ids.length, ids: idsText(op.ids) }) : null)),
        edit_objective: (op) => t('ai.change.edit_objective', { objective: one(op.objective) }) + facts(changes(op).concat(objectiveFacts(op), op.source === '' ? t('ai.change.objective.source.none') : null, op.intent === '' ? t('ai.change.objective.intent.none') : null, op.creating_actor === '' ? t('ai.change.objective.actor.none') : null, op.standard && !Object.keys(op.standard).length ? t('ai.change.objective.standard.none') : null, op.qualifier || null, op.aggregator || null)),
        assign_objective: (op) => t(op.remove ? 'ai.change.assign_objective.remove' : 'ai.change.assign_objective', { objective: one(op.objective), n: op.ids.length, ids: idsText(op.ids) }),
        remove_objective: (op) => t('ai.change.remove_objective', { objective: one(op.objective) }),
      };
      /** The fields that name an object, each through f; what a proposal to another copy of the file needs. @param {any} o the step's copy @param {(x: any) => any} f */
      function names(o, f) {
        for (const key of NAMING.concat('parent')) if (has(o[key])) o[key] = f(o[key]);
        if (Array.isArray(o.tasks)) o.tasks = o.tasks.map(f);
        if (Array.isArray(o.groups)) o.groups = o.groups.map((g) => (plain(g) && 'id' in g ? Object.assign({}, g, { id: f(g.id) }) : g));
        return o;
      }
      return { has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool), build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a), describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op), names };
    }
    return { DOFS, MODELS, LINES, SURFACES, GROUPS, ACTIONS, SOURCES, RESOURCES, GRADES, QUALIFIERS, AGGREGATORS, BENCHMARKS, SIGNS, CREATES, DELETES, NAMING, create };
  });
})();
