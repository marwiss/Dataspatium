// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The operations of catalogue 1.48.0 (core 1.57.0) for ai/write-tools: the ten repairs of what another program wrote (attach_fill,
 * rebase_coordinates, merge_storeys, edit_storey, adopt_guids, renew_guids, remove_representation, rebuild_as_extrusion,
 * merge_stacked, repair_geometry), the tree's moves (set_group_parent, nest_elements, reference_elements, move_spatial), an asset's facts (set_asset),
 * how long elements last (set_service_life)
 * and the walls' joints and clippings (join_walls, clip_elements); and those of catalogue 1.74.0: a port and a system's class changed in
 * place (edit_port, change_group_class), two elements that meet (relate_interference) and a library's entry (set_library), and what the file says of itself as a library (set_library_information, 1.137.0). `build` checks a call as far as the change set shows it and gives
 * the step, with only what is given on it; what needs the model is the core's to check. `describe` says the step in the person's
 * language. A message never quotes what was sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-repairs', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    const { LIMITS, ENUMS } = catalogue;
    /** The steps that take something away, which the person confirms again before approval. */
    const DELETES = ['merge_storeys', 'remove_representation', 'merge_stacked'];
    /** The fields of these operations that name an element (ids apart), for the GlobalIds of a proposal (withGuids). */
    const NAMING = ['host', 'into', 'storey', 'id', 'parent', 'by', 'port', 'element', 'other'];
    const JOINS = ['mitre', 'butt', 'tee', 'none'];
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;
    const ASSET_TEXTS = ['identification', 'owner', 'user', 'date'];
    const ASSET_VALUES = ['original_value', 'current_value', 'replacement_value', 'depreciated_value'];

    /** What a building uses each year, and the units (set_performance_history, catalogue 1.92.0). @type {Record<string, string[]>} */
    const CONSUMED = { Electricity: ['kWh', 'GJ'], Heat: ['kWh', 'GJ'], Water: ['m3'], Fuel: ['m3'], Steam: ['kg'] };
    const ORIGINS = ['MEASURED', 'PREDICTED', 'SIMULATED'];
    /** What an air flow is measured in (set_measured_air_flow, catalogue 1.146.0). */
    const AIR_UNITS = ['l/s', 'm3/h'];
    const SOURCE = ['name', 'identification', 'location', 'description'];

    /** @param {any} h ai/write-tools' helpers: given, finite, number, text, idOrRef, idList, libraryOf, libraryName, fmt, idsText, REF */
    function create(h) {
      const { given, finite, number, text, fmt, idsText } = h;
      /** true, false or null (left off the step). @param {any} a @param {string} key @param {any} op */
      function flag(a, key, op) {
        const v = a[key];
        if (v === undefined || v === null) return;
        if (typeof v !== 'boolean') throw new Error(`${key} must be true, false or null`);
        op[key] = v;
      }
      /** The document or the service that values come from, or null. @param {any} a */
      function sourceOf(a) {
        if (!given(a.source)) return null;
        if (typeof a.source !== 'object' || Array.isArray(a.source) || Object.keys(a.source).some((k) => !SOURCE.includes(k))) throw new Error(`source is {${SOURCE.join(', ')}}, or null`);
        const s = /** @type {any} */ ({});
        for (const k of SOURCE) if (given(a.source[k]) && String(a.source[k]).trim()) {
          s[k] = String(a.source[k]).trim(); const most = k === 'location' ? LIMITS.location_length : LIMITS.document_text_length;
          if (s[k].length > most) throw new Error(`source.${k} is longer than ${most} characters`);
        }
        if (!s.name && !s.identification && !s.location) throw new Error('source needs a name, an identification or a location: the document or the service the values come from');
        if (s.location && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(s.location)) throw new Error('source.location must be an address (a URI such as https://...), or null');
        return s;
      }
      /** @param {any} a @param {string} what */
      function confirmed(a, what) {
        if (a.confirm !== true) throw new Error(`${what} needs confirm: true, and only when the person asked for it in this conversation`);
        return true;
      }
      /** One of a list's words, or null. @param {any} a @param {string} key @param {string[]} values */
      function oneOf(a, key, values) {
        if (!given(a[key])) return null;
        const v = String(a[key]).trim().toLowerCase();
        if (!values.includes(v)) throw new Error(`${key} must be ${values.join(', ')} or null`);
        return v;
      }
      /** A spatial element by its name, GlobalId, id or ref. @param {any} cs @param {any} v @param {string} key */
      function place(cs, v, key) {
        const x = typeof v === 'number' ? v : String(v).trim();
        if (typeof x === 'number' || h.REF.test(x)) return h.idOrRef(cs, x, key);
        if (x.length > LIMITS.text_length) throw new Error(`${key} is longer than ${LIMITS.text_length} characters`);
        return x;
      }
      /** A word of an enumeration in capitals. @param {any} a @param {any} op @param {string} key @param {string} like */
      function typed(a, op, key, like) {
        if (!given(a[key])) return;
        op[key] = String(a[key]).trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9_]*$/.test(op[key])) throw new Error(`${key} is a word of IFC's enumeration in capitals, such as ${like}, or null`);
      }
      /** Several elements, each once. @param {any} cs @param {any} a @param {number} [least] */
      function several(cs, a, least = 1) {
        const ids = h.idList(cs, a.ids);
        if (new Set(ids.map(String)).size !== ids.length) throw new Error('ids must not name an element twice');
        if (ids.length < least) throw new Error(`ids must name at least ${least} elements`);
        return ids;
      }
      const apart = (ids, other, key) => { if (ids.some((x) => String(x) === String(other))) throw new Error(`ids must not hold ${key} itself`); };

      const BUILD = {
        attach_fill(cs, a) {
          const op = { tool: 'attach_fill', ids: several(cs, a) };
          if (given(a.host)) { op.host = h.idOrRef(cs, a.host, 'host'); apart(op.ids, op.host, 'host'); }
          return op;
        },
        rebase_coordinates(_cs, a) {
          const op = { tool: 'rebase_coordinates' };
          if (given(a.point)) {
            if (!Array.isArray(a.point) || a.point.length !== 3 || !a.point.every(finite)) throw new Error("point must be [x, y, z] in metres in the project's coordinates, or null");
            op.point = a.point.slice();
          }
          const conversion = oneOf(a, 'conversion', ENUMS.rebase_conversions);
          if (conversion) op.conversion = conversion;
          const crs = text(a, 'crs');
          if (crs && !/^EPSG:\d+$/i.test(crs.trim())) throw new Error('crs must be an EPSG code such as EPSG:3006');
          if (crs && conversion === 'keep') throw new Error('crs is for conversion move in a model without a map conversion; leave it null with keep');
          if (crs) op.crs = crs.trim().toUpperCase();
          op.confirm = confirmed(a, 'moving the coordinates');
          return op;
        },
        merge_storeys(cs, a) {
          const op = { tool: 'merge_storeys', ids: several(cs, a) };
          if (!given(a.into)) throw new Error('into is required: the storey the others are merged into');
          op.into = place(cs, a.into, 'into');
          apart(op.ids, op.into, 'into');
          op.confirm = confirmed(a, 'merging storeys');
          return op;
        },
        edit_storey(cs, a) {
          if (!given(a.storey)) throw new Error('storey is required: its name, building/storey, GlobalId, id or ref');
          const op = { tool: 'edit_storey', storey: place(cs, a.storey, 'storey') };
          if (typeof a.name === 'string' && a.name !== '' && !a.name.trim()) throw new Error('name must not be empty; null keeps it');
          const name = text(a, 'name');
          if (name) op.name = name.trim();
          // An empty description or long name clears it, so an empty text is not one left out here.
          for (const key of ['description', 'long_name']) {
            if (a[key] === undefined || a[key] === null) continue;
            if (typeof a[key] !== 'string') throw new Error(`${key} is a text, or null`);
            op[key] = a[key].trim().slice(0, LIMITS.text_length);
          }
          const elevation = number(a, 'elevation');
          if (elevation !== null) op.elevation = elevation;
          const contents = oneOf(a, 'contents', ENUMS.storey_contents);
          if (contents && elevation === null) throw new Error('contents goes with elevation: whether what the storey holds moves with it or stays where it stands');
          if (contents) op.contents = contents;
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give name, description, long_name or elevation');
          return op;
        },
        adopt_guids(cs, a) {
          const op = { tool: 'adopt_guids' };
          if (given(a.pairs) === given(a.library)) throw new Error('give pairs ({id, global_id}) or library, the earlier version of the model, one of the two');
          if (given(a.pairs)) {
            if ([a.by, a.distance, a.ids].some(given)) throw new Error('by, distance and ids go with library; leave them null with pairs');
            if (!Array.isArray(a.pairs) || !a.pairs.length || a.pairs.length > LIMITS.max_ids) throw new Error(`pairs is a list of 1 to ${LIMITS.max_ids} {id, global_id}`);
            op.pairs = a.pairs.map((p, i) => {
              if (!p || typeof p !== 'object' || Object.keys(p).some((k) => k !== 'id' && k !== 'global_id')) throw new Error(`pair ${i + 1} is {id, global_id}`);
              if (typeof p.global_id !== 'string' || !GUID.test(p.global_id)) throw new Error(`pair ${i + 1}: global_id is an IFC GlobalId of 22 characters`);
              return { id: h.idOrRef(cs, p.id, 'pairs'), global_id: p.global_id };
            });
            const once = (key) => new Set(op.pairs.map((p) => String(p[key]))).size === op.pairs.length;
            if (!once('id') || !once('global_id')) throw new Error('each element and each GlobalId stands in one pair only');
          } else {
            op.library = h.libraryOf(a);
            const by = oneOf(a, 'by', ENUMS.guid_matches);
            if (by) op.by = by;
            const distance = number(a, 'distance', { positive: true });
            if (distance !== null) op.distance = distance;
            if (given(a.ids)) op.ids = several(cs, a);
          }
          op.confirm = confirmed(a, 'giving elements other GlobalIds');
          return op;
        },
        renew_guids(cs, a) {
          return Object.assign({ tool: 'renew_guids' }, given(a.ids) ? { ids: several(cs, a) } : {}, { confirm: confirmed(a, 'giving new GlobalIds') });
        },
        remove_representation(cs, a) {
          const op = { tool: 'remove_representation', ids: several(cs, a) };
          const identifier = text(a, 'identifier');
          if (identifier) op.identifier = identifier.trim();
          flag(a, 'empty', op);
          op.confirm = confirmed(a, 'taking a shape away');
          return op;
        },
        rebuild_as_extrusion(cs, a) {
          const op = { tool: 'rebuild_as_extrusion', ids: several(cs, a) };
          const tolerance = number(a, 'tolerance', { positive: true });
          if (tolerance !== null && tolerance > LIMITS.max_prism_tolerance) throw new Error(`tolerance is at most ${LIMITS.max_prism_tolerance} m`);
          if (tolerance !== null) op.tolerance = tolerance;
          flag(a, 'openings', op);
          const first = oneOf(a, 'first_layer', ENUMS.first_layers);
          if (first) op.first_layer = first;
          return op;
        },
        merge_stacked(cs, a) {
          return { tool: 'merge_stacked', ids: several(cs, a, 2), confirm: confirmed(a, 'merging elements into one') };
        },
        repair_geometry(cs, a) {
          const op = Object.assign({ tool: 'repair_geometry' }, given(a.ids) ? { ids: several(cs, a) } : {});
          const tolerance = number(a, 'tolerance', { positive: true });
          if (tolerance !== null && tolerance > LIMITS.max_repair_tolerance) throw new Error(`tolerance is at most ${LIMITS.max_repair_tolerance} m`);
          if (tolerance !== null) op.tolerance = tolerance;
          return op;
        },
        set_group_parent(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the group to move');
          const op = { tool: 'set_group_parent', id: h.idOrRef(cs, a.id, 'id'), parent: given(a.parent) ? h.idOrRef(cs, a.parent, 'parent') : null };
          if (op.parent !== null && String(op.parent) === String(op.id)) throw new Error('a group never goes into itself');
          flag(a, 'keep', op);
          if (op.keep && op.parent === null) throw new Error('keep goes with a parent; parent null takes the group out of every group it is in');
          return op;
        },
        set_asset(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the asset or the inventory');
          const op = { tool: 'set_asset', id: h.idOrRef(cs, a.id, 'id') };
          for (const key of ASSET_TEXTS) {  // an empty text takes the fact off
            if (a[key] === undefined || a[key] === null) continue;
            if (typeof a[key] !== 'string') throw new Error(`${key} is a text, or null`);
            op[key] = a[key].trim().slice(0, LIMITS.text_length);
          }
          if (op.date && !/^\d{4}-\d{2}-\d{2}$/.test(op.date)) throw new Error('date must be YYYY-MM-DD, or null');
          for (const key of ASSET_VALUES) {
            const v = number(a, key, { unit: "the project's currency" });
            if (v !== null && v < 0) throw new Error(`${key} must be zero or more`);
            if (v !== null) op[key] = v;
          }
          if (given(a.currency)) {
            op.currency = String(a.currency).trim().toUpperCase();
            if (!/^[A-Z]{3}$/.test(op.currency)) throw new Error('currency is an ISO 4217 code such as SEK, or null');
          }
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give at least one fact');
          return op;
        },
        edit_port(cs, a) {
          if (!given(a.port)) throw new Error("port is required: a port's ref (create_port), GlobalId or id");
          const op = { tool: 'edit_port', port: h.idOrRef(cs, a.port, 'port') };
          const maker = h.madeBy(cs, op.port);
          if (maker && maker !== 'create_port') throw new Error(`port ${op.port} is made by ${maker}; port names a port (create_port's ref, or a port's GlobalId or id)`);
          if (given(a.name)) op.name = text(a, 'name').trim();
          if (given(a.flow_direction)) {
            op.flow_direction = String(a.flow_direction).trim().toUpperCase();
            if (!ENUMS.flow_directions.includes(op.flow_direction)) throw new Error(`flow_direction must be ${ENUMS.flow_directions.join(', ')} or null`);
          }
          typed(a, op, 'predefined_type', 'DUCT or PIPE'); typed(a, op, 'system_type', 'HEATING or VENTILATION');
          if (typeof a.object_type === 'string') op.object_type = (text(a, 'object_type') || '').trim();
          if (given(a.at)) {
            if (!Array.isArray(a.at) || a.at.length !== 3 || !a.at.every(finite)) throw new Error("at must be [x, y, z], metres in the element's own coordinates, or null for the place it has");
            if (a.at.some((/** @type {number} */ v) => Math.abs(v) > LIMITS.max_depth)) throw new Error(`at lies at most ${LIMITS.max_depth} m from the element's origin`);
            op.at = a.at.slice();
          }
          if (Object.keys(op).length < 3) throw new Error('give name, flow_direction, predefined_type, system_type, object_type or at: nothing would change');
          flag(a, 'connected', op); flag(a, 'along', op);
          if (op.along && !op.flow_direction) throw new Error('along carries a flow on through the run: give flow_direction too, or leave along null');
          return op;
        },
        change_group_class(cs, a) {
          const op = { tool: 'change_group_class', ids: several(cs, a), ifc_class: String(a.ifc_class || '').trim() };
          if (!ENUMS.regrouped_classes.includes(op.ifc_class)) throw new Error(`ifc_class must be one of ${ENUMS.regrouped_classes.join(', ')}`);
          typed(a, op, 'predefined_type', 'VENTILATION');
          if (given(a.object_type)) op.object_type = (text(a, 'object_type') || '').trim();
          if (op.predefined_type === 'USERDEFINED' && !op.object_type) throw new Error('predefined_type USERDEFINED needs object_type, the kind in words');
          return op;
        },
        relate_interference(cs, a) {
          for (const key of ['element', 'other']) if (!given(a[key])) throw new Error(`${key} is required: one of the two elements`);
          const op = { tool: 'relate_interference', element: h.idOrRef(cs, a.element, 'element'), other: h.idOrRef(cs, a.other, 'other') };
          if (String(op.element) === String(op.other)) throw new Error('an element cannot interfere with itself');
          for (const key of ['interference_type', 'name', 'description']) if (given(a[key])) op[key] = text(a, key).trim();
          flag(a, 'implied_order', op);
          if (a.remove === true) op.remove = true;
          return op;
        },
        set_library(cs, a) {
          const short = (/** @type {string} */ key, /** @type {number} */ most) => {  // null keeps, an empty text takes it off
            if (typeof a[key] !== 'string') { if (a[key] !== undefined && a[key] !== null) throw new Error(`${key} is a text, or null`); return; }
            const v = a[key].trim(); if (v.length > most) throw new Error(`${key} is longer than ${most} characters`);
            op[key] = v;
          };
          const op = { tool: 'set_library', ids: several(cs, a) };
          if (!given(a.library)) throw new Error('library is required: the name of the library or database the entry is in');
          short('library', LIMITS.document_text_length); short('identification', LIMITS.document_text_length); short('name', LIMITS.document_text_length); short('location', LIMITS.location_length);
          if (op.location && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(op.location)) throw new Error('location must be an address (a URI such as https://...), or null');
          if (a.remove !== true && !op.identification && !op.name && !op.location) throw new Error('name, identification or location is required: say which entry of the library');
          if (a.remove === true) op.remove = true;
          return op;
        },
        set_library_information(_cs, a) {
          const op = /** @type {any} */ ({ tool: 'set_library_information' }); const URI = /^https:\/\/[^\s/?#@\\]+(?:[/?#]\S*)?$/;
          for (const [key, most] of /** @type {Array<[string, number]>} */ ([['name', LIMITS.document_text_length], ['description', LIMITS.description_length], ['version', LIMITS.document_text_length], ['date', 10], ['publisher', LIMITS.document_text_length], ['location', LIMITS.location_length]])) {
            if (a[key] === undefined || a[key] === null) continue;  // null keeps, an empty text takes it off
            if (typeof a[key] !== 'string') throw new Error(`${key} is a text, or null`);
            op[key] = a[key].trim(); if (op[key].length > most) throw new Error(`${key} is longer than ${most} characters`);
          }
          if (op.name === '') throw new Error('a library has a name; give another one instead of taking it off');
          if (op.date && !(/^\d{4}-\d{2}-\d{2}$/.test(op.date) && new Date(op.date + 'T00:00:00Z').toJSON()?.slice(0, 10) === op.date)) throw new Error('date must be a day as YYYY-MM-DD');
          if (op.location && !URI.test(op.location)) throw new Error('location must be a web address that begins with https://, without a user name or password in it, or null');
          if (a.license !== undefined && a.license !== null) {
            if (typeof a.license !== 'object' || Array.isArray(a.license)) throw new Error('license must be {id, name, location}, or {} to take it off');
            const said = Object.fromEntries(['id', 'name', 'location'].map((k) => [k, String(a.license[k] ?? '').trim()]).filter(([, v]) => v));
            if (Object.keys(said).length) {
              if (!said.id || !said.name) throw new Error('a license has an id (its SPDX id, or LicenseRef-... for one without) and a name');
              if (!/^[A-Za-z0-9][A-Za-z0-9.+-]*$/.test(said.id)) throw new Error('license id must be an SPDX id such as CC-BY-4.0, or LicenseRef-... for a license without one');
              if (said.location && !URI.test(said.location)) throw new Error('license location must be a web address that begins with https://, without a user name or password in it, or null');
            }
            op.license = said;
          }
          if (Object.keys(op).length === 1) throw new Error('give name, description, version, date, publisher, location or license');
          if (given(a.project_library)) op.project_library = String(a.project_library).trim();
          return op;
        },
        set_measured_air_flow(cs, a) {
          if (!Array.isArray(a.readings) || !a.readings.length || a.readings.length > LIMITS.max_readings) throw new Error(`readings lists 1 to ${LIMITS.max_readings} {id, time, value}`);
          if (!AIR_UNITS.includes(a.unit)) throw new Error(`unit must be ${AIR_UNITS.join(' or ')}`);
          const seen = new Set();
          const readings = a.readings.map((/** @type {any} */ r, /** @type {number} */ i) => {
            const at = `readings[${i}]`;
            // A value left out is never read as one to take off.
            if (!r || typeof r !== 'object' || r.value === undefined) throw new Error(`${at} is {id, time, value}; value null takes the value of that time off, and it is never left out`);
            const id = h.idOrRef(cs, r.id, 'readings'); const key = `${id} ${r.time}`; const m = typeof r.time === 'string' ? /^([1-9]\d{3}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.exec(r.time) : null; const day = m ? new Date(m[1] + 'T00:00:00Z') : null;
            if (!m || !day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== m[1]) throw new Error(`${at}.time is when it was measured, local time without a zone, such as 2027-01-02T10:30:00`);
            if (r.value !== null && (!finite(r.value) || r.value < 0)) throw new Error(`${at}.value is the measured air flow, at least 0, or null to take it off`);
            if (seen.has(key)) throw new Error(`${at}: ${r.id} has two values at ${r.time}; give one`);
            seen.add(key); return { id, time: r.time, value: r.value };
          });
          const op = /** @type {any} */ ({ tool: 'set_measured_air_flow', readings, unit: a.unit }); const source = sourceOf(a); if (source) op.source = source;
          if (given(a.life_cycle_phase)) { op.life_cycle_phase = String(a.life_cycle_phase).trim(); if (op.life_cycle_phase.length > LIMITS.text_length) throw new Error(`life_cycle_phase is at most ${LIMITS.text_length} characters`); }
          return op;
        },
        set_performance_history(cs, a) {
          const op = /** @type {any} */ ({ tool: 'set_performance_history', name: String(given(a.name) ? a.name : '').trim() });
          if (!op.name || op.name.length > LIMITS.text_length) throw new Error(`name is the performance history's name, 1 to ${LIMITS.text_length} characters`);
          if (given(a.ids)) op.ids = several(cs, a);
          for (const key of ['identification', 'description', 'life_cycle_phase']) if (a[key] !== undefined && a[key] !== null) {
            op[key] = String(a[key]).trim(); if (op[key].length > LIMITS.text_length) throw new Error(`${key} is at most ${LIMITS.text_length} characters`);
          }
          if (given(a.consumption)) {
            if (!Array.isArray(a.consumption) || !a.consumption.length) throw new Error('consumption is a list of {kind, unit, origin, values}, one for each kind, or null');
            const kinds = new Set();
            op.consumption = a.consumption.map((/** @type {any} */ x, /** @type {number} */ i) => {
              const at = `consumption[${i}]`; const units = x && Object.prototype.hasOwnProperty.call(CONSUMED, x.kind) ? CONSUMED[x.kind] : null;
              if (!units) throw new Error(`${at}.kind must be one of ${Object.keys(CONSUMED).join(', ')}`);
              if (kinds.has(x.kind)) throw new Error(`${at}: ${x.kind} is there twice; give all its years together`);
              kinds.add(x.kind);
              if (!units.includes(x.unit)) throw new Error(`${at}.unit must be ${units.join(' or ')} for ${x.kind}`);
              if (given(x.origin) && !ORIGINS.includes(x.origin)) throw new Error(`${at}.origin must be one of ${ORIGINS.join(', ')}, or null`);
              if (!Array.isArray(x.values) || !x.values.length || x.values.length > LIMITS.max_history_years) throw new Error(`${at}.values lists 1 to ${LIMITS.max_history_years} {year, value} or {month, value}`);
              const seen = new Set(); const by = new Set();
              const values = x.values.map((/** @type {any} */ r, /** @type {number} */ j) => {
                const monthly = !!r && given(r.month); const when = monthly ? r.month : r && r.year;
                if (monthly && given(r.year)) throw new Error(`${at}.values[${j}] has a year or a month, not both; a month is written with its year, such as 2025-03`);
                if (monthly && !(typeof when === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(when) && !seen.has(when))) throw new Error(`${at}.values[${j}].month is a year and a month, such as 2025-03, each once`);
                if (!monthly && (!Number.isInteger(when) || when < 1000 || when > 9999 || seen.has(when))) throw new Error(`${at}.values[${j}].year is a year of four digits, each once`);
                seen.add(when); by.add(monthly);
                if (by.size > 1) throw new Error(`${at}.values has both years and months; give ${x.kind} by the year or by the month`);
                if (r.value === undefined) throw new Error(`${at}.values[${j}] needs its value: null takes the ${monthly ? 'month' : 'year'} off, and it is never left out`);
                if (given(r.value) && (!finite(r.value) || r.value < 0)) throw new Error(`${at}.values[${j}].value is what was used in ${when}, at least 0, or null to take the ${monthly ? 'month' : 'year'} off`);
                return { [monthly ? 'month' : 'year']: when, value: given(r.value) ? r.value : null };
              });
              return Object.assign({ kind: x.kind, unit: x.unit }, given(x.origin) ? { origin: x.origin } : {}, { values });
            });
          }
          const source = sourceOf(a); if (source) op.source = source;
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give ids, identification, description, life_cycle_phase, consumption or source');
          return op;
        },
        nest_elements(cs, a) {
          const op = { tool: 'nest_elements', ids: several(cs, a), host: given(a.host) ? h.idOrRef(cs, a.host, 'host') : null };
          if (op.host !== null) apart(op.ids, op.host, 'host');
          return op;
        },
        reference_elements(cs, a) {
          const op = /** @type {any} */ ({ tool: 'reference_elements', ids: several(cs, a), structures: null });
          if (given(a.structures)) {
            if (!Array.isArray(a.structures) || !a.structures.length || !a.structures.every(given)) throw new Error('structures must be a list of storeys or other spatial elements: names, GlobalIds, ids or refs');
            if (a.structures.length > LIMITS.max_ids) throw new Error(`structures names at most ${LIMITS.max_ids}`);
            op.structures = a.structures.map((x, i) => place(cs, x, `structures[${i}]`));
            for (const x of op.structures) apart(op.ids, x, 'a structure');
            if (new Set(op.structures.map(String)).size !== op.structures.length) throw new Error('structures must not name one twice');
          }
          flag(a, 'remove', op);
          if (op.remove === false) delete op.remove;
          if (op.structures === null && !op.remove) throw new Error('structures is required: the storeys or other spatial elements to reference the elements in; null only with remove true, for all');
          return op;
        },
        set_service_life(cs, a) {
          if (a.years === undefined) throw new Error('years is required: whole years, 1 to 999, or null to take the service life off');
          if (a.years !== null && !(Number.isInteger(a.years) && a.years >= 1 && a.years <= 999)) throw new Error('years must be a whole number from 1 to 999, or null to take the service life off');
          const op = { tool: 'set_service_life', ids: several(cs, a), years: a.years };
          if (a.source !== undefined && a.source !== null) {
            if (typeof a.source !== 'string' || a.source.length > 2000) throw new Error('source must be a text of at most 2000 characters, or null');
            if (a.years === null && a.source.trim()) throw new Error('source tells where the years come from; leave it out when years is null');
            if (a.years !== null) /** @type {any} */ (op).source = a.source.trim();
          }
          return op;
        },
        move_spatial(cs, a) {
          if (!given(a.id)) throw new Error('id is required: the name, GlobalId, id or ref of the spatial element to move');
          const op = { tool: 'move_spatial', id: place(cs, a.id, 'id'), parent: given(a.parent) ? place(cs, a.parent, 'parent') : null };
          if (op.parent !== null && String(op.parent) === String(op.id)) throw new Error('a spatial element never goes into itself');
          flag(a, 'keep_place', op);
          return op;
        },
        join_walls(cs, a) {
          const op = { tool: 'join_walls', ids: several(cs, a, 2), join: oneOf(a, 'join', JOINS) };
          if (!op.join) throw new Error('join must be mitre, butt, tee or none');
          if (op.join === 'tee' && op.ids.length !== 2) throw new Error('tee joins two walls: the first to the second');
          if (given(a.ends)) {
            if (!Array.isArray(a.ends) || a.ends.length !== 2 || op.ids.length !== 2 || a.ends.some((e) => e !== null && e !== 'start' && e !== 'end')) throw new Error('ends names the end (start, end or null) of each of two walls');
            if (a.ends.some((e) => e !== null)) op.ends = a.ends.slice();
          }
          if (given(a.corners)) {
            // The joint of single corners (catalogue 1.55.0): which wall runs through, or another joint than the step's.
            if (op.join !== 'mitre' && op.join !== 'butt') throw new Error('corners goes with join mitre or butt');
            if (!Array.isArray(a.corners)) throw new Error('corners is a list of {walls, join, through}, or null');
            const seen = new Set();
            const corners = a.corners.map((c) => {
              if (!c || typeof c !== 'object' || !Array.isArray(c.walls) || c.walls.length !== 2) throw new Error('walls of a corner must be two of ids');
              const walls = c.walls.map((w) => h.idOrRef(cs, w, 'corners.walls'));
              if (walls.some((w) => !op.ids.some((id) => String(id) === String(w))) || String(walls[0]) === String(walls[1])) throw new Error('walls of a corner must be two of ids');
              const key = walls.map(String).sort().join('|');
              if (seen.has(key)) throw new Error('corners names the corner of two walls twice');
              seen.add(key);
              const out = /** @type {any} */ ({ walls }); const join = oneOf(c, 'join', ['mitre', 'butt', 'none']);
              if (join) out.join = join;
              if (given(c.through)) {
                out.through = h.idOrRef(cs, c.through, 'corners.through');
                if (!walls.some((w) => String(w) === String(out.through)) || (join || 'butt') !== 'butt') throw new Error('through is the wall that runs through a butt joint, one of the corner\'s two');
              }
              return out;
            });
            if (corners.length) op.corners = corners;
          }
          return op;
        },
        clip_elements(cs, a) {
          const op = { tool: 'clip_elements', ids: several(cs, a), by: given(a.by) ? h.idOrRef(cs, a.by, 'by') : null };
          if (op.by !== null) apart(op.ids, op.by, 'by');
          const keep = oneOf(a, 'keep', ['below', 'above']);
          if (keep) op.keep = keep;
          flag(a, 'remove', op);
          if (op.remove && (op.by !== null || keep)) throw new Error('remove takes all clipping off the elements: leave by and keep null');
          if (!op.remove && op.by === null) throw new Error('by is required: the element that clips the others (or remove true to take the clipping off)');
          return op;
        },
      };

      const t = (k, p) => D.t(k, p);
      const name = (v) => (typeof v === 'number' ? '#' + v : fmt(v));
      const listed = (parts) => parts.filter(Boolean).join(', ');
      const DESCRIBE = {
        attach_fill: (op) => t(op.host === undefined ? 'ai.change.attach_fill' : 'ai.change.attach_fill.host', { ids: idsText(op.ids), host: name(op.host) }),
        rebase_coordinates: (op) => t('ai.change.rebase_coordinates' + (op.conversion === 'keep' ? '.keep' : ''), { point: op.point ? `(${op.point.map((x) => fmt(x)).join(', ')})` : t('ai.change.rebase_coordinates.corner') }) + (op.crs ? `, ${op.crs}` : ''),
        merge_storeys: (op) => t('ai.change.merge_storeys', { ids: idsText(op.ids), into: name(op.into) }),
        edit_storey: (op) => t('ai.change.edit_storey', { storey: name(op.storey), changes: listed([op.name ? t('ai.change.edit.name', { name: op.name }) : '',
          op.description !== undefined ? t('ai.change.edit_storey.description', { value: op.description || '–' }) : '', op.long_name !== undefined ? t('ai.change.edit_storey.long_name', { value: op.long_name || '–' }) : '',
          op.elevation !== undefined ? t('ai.change.edit_storey.elevation', { value: fmt(op.elevation) }) : '', op.contents ? t('ai.change.edit_storey.contents.' + op.contents) : '']) }),
        adopt_guids: (op) => (op.pairs ? t('ai.change.adopt_guids.pairs', { n: op.pairs.length })
          : t('ai.change.adopt_guids', { library: h.libraryName(op.library), by: t('ai.change.adopt_guids.by.' + (op.by || 'tag')) }) + (op.ids ? ` (${idsText(op.ids)})` : '')),
        renew_guids: (op) => (op.ids ? t('ai.change.renew_guids', { ids: idsText(op.ids) }) : t('ai.change.renew_guids.all')),
        remove_representation: (op) => t('ai.change.remove_representation', { ids: idsText(op.ids), identifier: op.identifier || 'Body' }),
        rebuild_as_extrusion: (op) => t('ai.change.rebuild_as_extrusion', { ids: idsText(op.ids) }) + (op.openings ? t('ai.change.rebuild_as_extrusion.openings') : ''),
        merge_stacked: (op) => t('ai.change.merge_stacked', { ids: idsText(op.ids) }),
        repair_geometry: (op) => (op.ids ? t('ai.change.repair_geometry', { ids: idsText(op.ids) }) : t('ai.change.repair_geometry.all')),
        set_group_parent: (op) => t(op.parent === null ? 'ai.change.set_group_parent.out' : 'ai.change.set_group_parent', { id: name(op.id), parent: name(op.parent) }),
        set_asset: (op) => t('ai.change.set_asset', { id: name(op.id), facts: listed(ASSET_TEXTS.concat(ASSET_VALUES).filter((k) => op[k] !== undefined)
          .map((k) => `${t('ai.change.set_asset.' + k)} ${op[k] === '' ? '–' : fmt(op[k])}${ASSET_VALUES.includes(k) && op.currency ? ' ' + op.currency : ''}`)) || op.currency }),
        edit_port: (op) => t('ai.change.edit_port', { port: name(op.port), changes: listed([op.name ? t('ai.change.edit.name', { name: op.name }) : '', op.flow_direction ? t('ai.change.edit_port.flow.' + op.flow_direction) : '',
          op.predefined_type ? h.ifcSaid.kind(op.predefined_type) : '', op.system_type ? h.ifcSaid.kind(op.system_type) : '', op.object_type || '', op.at ? t('ai.change.edit_port.at', { x: fmt(op.at[0]), y: fmt(op.at[1]), z: fmt(op.at[2]) }) : '']) }) + (op.along ? t('ai.change.edit_port.along') : op.connected ? t('ai.change.edit_port.connected') : ''),
        change_group_class: (op) => t('ai.change.change_group_class', { ids: idsText(op.ids), cls: h.ifcSaid.cls(op.ifc_class, null) }) + (op.predefined_type ? ` (${op.object_type || h.ifcSaid.kind(op.predefined_type)})` : ''),
        relate_interference: (op) => t(op.remove ? 'ai.change.relate_interference.remove' : 'ai.change.relate_interference', { element: name(op.element), other: name(op.other) }) + (op.interference_type ? ` (${h.ifcSaid.interference(op.interference_type)})` : ''),
        set_measured_air_flow: (op) => {
          const put = op.readings.filter((/** @type {any} */ r) => r.value !== null); const off = op.readings.filter((/** @type {any} */ r) => r.value === null);
          const some = (/** @type {any[]} */ rows, /** @type {(r: any) => string} */ say) => rows.slice(0, 6).map(say).join(', ') + (rows.length > 6 ? ' …' : ''); const when = (/** @type {any} */ r) => r.time.slice(0, 16).replace('T', ' ');
          return t('ai.change.set_measured_air_flow', { n: new Set(op.readings.map((/** @type {any} */ r) => r.id)).size })
            + (put.length ? t('ai.change.set_measured_air_flow.values', { n: put.length, values: some(put, (r) => `${name(r.id)} ${when(r)}: ${fmt(r.value)} ${op.unit === 'm3/h' ? 'm³/h' : op.unit}`) }) : '')
            + (off.length ? t('ai.change.set_measured_air_flow.off', { n: off.length, values: some(off, (r) => `${name(r.id)} ${when(r)}`) }) : '')
            + (op.source ? t('ai.change.set_performance_history.source', { source: op.source.name || op.source.identification || op.source.location }) : '');
        },
        set_performance_history: (op) => t('ai.change.set_performance_history', { name: op.name }) + [op.ids ? t('ai.change.set_performance_history.ids', { ids: idsText(op.ids) }) : '']
          .concat((op.consumption || []).map((/** @type {any} */ x) => t('ai.change.set_performance_history.kind', { kind: t('ai.change.consumed.' + x.kind.toLowerCase()),
            values: x.values.slice(0, 6).map((/** @type {any} */ r) => (r.value === null ? t('ai.change.consumed.off', { year: r.month || r.year }) : `${r.month || r.year}: ${fmt(r.value)} ${x.unit === 'm3' ? 'm³' : x.unit}`)).join(', ') + (x.values.length > 6 ? ' …' : '') })))
          .concat(op.source ? t('ai.change.set_performance_history.source', { source: op.source.name || op.source.identification || op.source.location }) : '').join(''),
        set_library: (op) => t(op.remove ? 'ai.change.set_library.remove' : 'ai.change.set_library', { ids: idsText(op.ids), library: op.library, entry: op.identification || op.name || op.location || '' }),
        set_library_information: (op) => t('ai.change.set_library_information', { facts: listed(['name', 'description', 'version', 'date', 'publisher', 'location'].filter((k) => op[k] !== undefined).map((k) => `${t('library.facts.' + k)} ${op[k] || '–'}`)
          .concat(op.license ? `${t('library.facts.license')} ${op.license.id ? `${op.license.name} (${op.license.id})` : '–'}` : [])) }),
        nest_elements: (op) => t(op.host === null ? 'ai.change.nest_elements.out' : 'ai.change.nest_elements', { ids: idsText(op.ids), host: name(op.host) }),
        reference_elements: (op) => t(!op.remove ? 'ai.change.reference_elements' : op.structures ? 'ai.change.reference_elements.out' : 'ai.change.reference_elements.out.all', { ids: idsText(op.ids), structures: idsText(op.structures || []) }),
        set_service_life: (op) => t(op.years === null ? 'ai.change.set_service_life.off' : 'ai.change.set_service_life', { ids: idsText(op.ids), n: op.years }) + (op.source ? t('ai.change.set_service_life.source', { source: op.source }) : ''),
        move_spatial: (op) => t(op.parent === null ? 'ai.change.move_spatial.project' : 'ai.change.move_spatial', { id: name(op.id), parent: name(op.parent) }) + (op.keep_place === false ? t('ai.change.move_spatial.along') : ''),
        join_walls: (op) => t('ai.change.join_walls.' + op.join, { ids: idsText(op.ids), a: name(op.ids[0]), b: name(op.ids[1]) })
          + (op.corners || []).map((c) => ', ' + (c.through !== undefined ? t('ai.change.join_walls.corner.through', { a: name(c.walls[0]), b: name(c.walls[1]), through: name(c.through) })
            : t('ai.change.join_walls.corner', { a: name(c.walls[0]), b: name(c.walls[1]), join: D.inline(t('model.edit.join.kind.' + (c.join || op.join))) }))).join(''),
        clip_elements: (op) => t(op.remove ? 'ai.change.clip_elements.remove' : 'ai.change.clip_elements' + (op.keep ? '.' + op.keep : ''), { ids: idsText(op.ids), by: name(op.by) }),
      };
      return {
        has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool),
        build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a),
        describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op),
      };
    }
    return { DELETES, NAMING, JOINS, create };
  });
})();
