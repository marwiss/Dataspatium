// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The AI's tools for a digital detailed plan (detaljplan, P-537), run by the agent loop of ai/agent as a kit in the plan's AI panel
 * (ui/bearbeta/plan-ai): read tools that answer from the plan (its facts, its provisions with their areas and links, Boverket's
 * catalogue of provisions, what the person has chosen, the features of the other datasets on the map), and write tools that only
 * fill a change set of data/plan-edit's edits: the plan area, a use or property provision from the catalogue on a shape, another
 * use on an area, a provision changed, moved, linked to its uses or removed. A provision always comes from the catalogue by its id,
 * so its designation, wording and reference are Boverket's and never the AI's; only the values of its variables are given. The
 * change set is tried on a copy (preview_changeset) and applied as one step when the person approves it. Nothing here changes the
 * plan. Shapes, their grid and the refs of the map's features are as in ai/plan-tools.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/dp-tools', ['data/datasets', 'data/plan', 'data/plan-edit', 'data/plan-catalog', 'data/plan-geometry', 'data/geo', 'ai/plan-tools', 'ai/plan-fact-tools'], (datasets, plan, planEdit, catalog, pg, geo, planTools, factTools) => {
    const t = (k, p) => D.t(k, p);
    const { S, I, clip, rowsOf, round, vertices, boxOf, joinBox, brief, page, matches, featureShape, mapFeatures, COMMON } = planTools.shared;
    const { toGrid, crsOf, wktOf, fromWkt, MAX_VERTICES } = planTools;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const empty = (v) => v === null || v === undefined || str(v).trim() === '';
    const key = pg.idKey;
    const MAX_STEPS = 200;
    /** The kinds the write tools add: the plan area and the provisions that have an area of the catalogue. */
    const KINDS = ['planomrade', 'anvandning', 'egenskap'];
    const VALUES = () => ({ type: ['array', 'null'], items: { type: 'object', properties: { name: { type: 'string' }, value: { type: 'string' } } } });

    // ---- the plan as it stands, and as the change set leaves it ----------------------------------------------------
    /** The plan's facts, its rows and its grid. @param {string} datasetId */
    async function stateOf(datasetId) {
      const handle = await datasets.ensureOpen(datasetId);
      const names = handle.columns.map((c) => c.name);
      const rows = plan.fromRows(names, rowsOf(await handle.engine.exec(`select ${names.map((n) => datasets.quoteIdent(n)).join(', ')} from data order by ${plan.orderOf(names)}`)));
      const info = handle.meta.plan || {};
      return { name: handle.meta.name, info, rows, code: crsOf(info) };
    }
    const find = (rows, id) => rows.find((r) => key(r.objektid) === key(id)) || null;
    /** The plan's rows with the change set's steps made on them, for the checks of the next step. @param {any[]} rows @param {any} cs */
    function after(rows, cs) {
      let out = rows.map((r) => Object.assign({}, r));
      for (const s of cs.steps) {
        if (s.op === 'plan_area_add') { out.push(JSON.parse(s.params.row)); continue; }
        const r = find(out, s.params.objektid);
        if (!r) continue;
        if (s.op === 'plan_area_set') Object.assign(r, JSON.parse(s.params.fields));
        if (s.op === 'plan_area_geometry') for (const x of pg.areaRows(out, r)) x.geometri = s.params.geometri;
        if (s.op === 'plan_area_delete') {
          const gone = new Set((s.params.area === '1' ? pg.areaRows(out, r) : [r]).map((x) => key(x.objektid)));
          out = out.filter((x) => !gone.has(key(x.objektid)));
          for (const x of out) { const links = pg.linksOf(x); if (links.some((l) => gone.has(key(l)))) x.egenskaper = planEdit.linkedTo(x, links.filter((l) => !gone.has(key(l)))); }
        }
      }
      return out;
    }
    const gridOf = (row, code) => { const g = row && row.geometri ? geo.parseGeometry(row.geometri) : null; return g && g.type ? toGrid(g, code) : null; };
    /** The designation as the map shows it: II, not the catalogue's [romerska siffror:text]. */
    const signOf = (r) => { const s = str(r.beteckning); return /\[[^\]:]+:/.test(s) ? plan.filledDesignation(s, str(r.varde)) : s; };
    const nameOf = (r) => clip([signOf(r), r.formulering].map(str).filter(Boolean).join(' ') || r.etikett || r.objektid, 80);
    const number = (v) => (empty(v) ? null : Number(v));
    /** A provision in brief for a list. */
    function rowBrief(st, r) {
      return Object.assign({ objektid: str(r.objektid), kind: str(r.objekttyp), designation: str(r.beteckning) || null, provision: r.formulering ? clip(r.formulering, 200) : null, form: str(r.anvandningsform) || null, value: str(r.varde) || null, unit: str(r.enhet) || null,
        lower: number(r.underkant), upper: number(r.overkant), uses: pg.linksOf(r) }, brief(gridOf(r, st.code)));
    }
    /** A row of the catalogue in brief, with the variables its wording takes. */
    const entryBrief = (e) => ({ catalogue_id: e.uuid, kind: e.typ, designation: str(e.beteckning).replace(/#/g, '') || null, provision: e.formulering, variables: planEdit.variablesOf(e.formulering).map((v) => v.name), form: e.form || null, category: [e.kategori, e.underkategori].filter(Boolean).join(', ') || null });

    // ---- the tools ------------------------------------------------------------------------------------------------
    const PLACE = { geometry_wkt: S(), copy_from: S() };
    const READ_TOOLS = [
      { name: 'get_plan_overview', description: 'The detailed plan\'s facts: its designation, name, purpose, municipality, status, height system, coordinate system (WKT goes in and out in it: easting and northing in metres), extent, the plan area (its objektid and hectares), the hectares that have a use, and its provisions counted by kind and by designation.',
        parameters: { type: 'object', properties: {} } },
      { name: 'list_provisions', description: 'The plan\'s objects in their order: objektid, kind (planomrade the plan area, anvandning a use, egenskap a property provision, administrativ …), designation, wording (cut), use form, value and unit, lower and upper edge in metres over the height system\'s zero, the uses it is linked to, geometry type, area_ha or length_km, centre and extent. Uses on the same shape are one use area. Filter by kind or by words.',
        parameters: { type: 'object', properties: { kind: S(), contains: S(), limit: I(), offset: I() } } },
      { name: 'get_provision', description: 'One object by its objektid: its whole wording, its place in the catalogue, the values of its variables, its links, and its shape as WKT in the plan\'s grid (null for one of more than 800 vertices: copy it with copy_from "provision:<objektid>").',
        parameters: { type: 'object', properties: { objektid: { type: 'string' } } } },
      { name: 'search_catalogue', description: 'Boverket\'s catalogue of provisions, those in force: catalogue_id, designation, wording, the variables the wording takes, use form and category. text is words of the wording, category or designation, null for the commonest; kind anvandning or egenskap; form Kvartersmark, Allmän plats or Vattenområde.',
        parameters: { type: 'object', properties: { text: S(), kind: { type: 'string' }, form: S(), limit: I(), offset: I() } } },
      { name: 'get_view_context', description: 'What the person has chosen in the plan view: the objects chosen on the map and the feature of another dataset they clicked (with its ref for copy_from).',
        parameters: { type: 'object', properties: {} } },
      { name: 'list_map_features', description: 'The features of the other datasets the person shows on the plan\'s map (property boundaries, buildings, other plans): per feature its ref (for copy_from), dataset, label, geometry type, size, centre and extent.',
        parameters: { type: 'object', properties: { dataset: S(), contains: S(), limit: I(), offset: I() } } },
    ].concat(factTools.READS);
    const WRITE_TOOLS = [
      { name: 'add_provision', description: 'Add an object to the plan: kind planomrade (the plan area, one per plan, without a catalogue_id), anvandning (a use) or egenskap (a property provision), the last two with a catalogue_id from search_catalogue and values [{name, value}] for the variables its wording takes. The shape is geometry_wkt (WKT in the plan\'s grid) or copy_from (a ref from list_map_features, or "provision:<objektid or ref>"). lower and upper limit it in height (metres over the zero plane, null for no limit). label is a text of its own on the map. A property provision is linked to the uses it lies in. Answers a ref (new-1 …) for later calls.',
        parameters: { type: 'object', properties: Object.assign({ kind: { type: 'string' }, catalogue_id: S(), values: VALUES() }, PLACE, { lower: S(), upper: S(), label: S() }) } },
      { name: 'add_use', description: 'Put another use on a use area that has one (a combination such as BC): objektid is one of the area\'s uses (objektid or ref), catalogue_id the use to add.',
        parameters: { type: 'object', properties: { objektid: { type: 'string' }, catalogue_id: { type: 'string' }, values: VALUES() } } },
      { name: 'edit_provision', description: 'Change a provision: catalogue_id for another provision of the same kind, values [{name, value}] for its variables, lower and upper for its edges in height ("" removes one), label its text on the map; null keeps each.',
        parameters: { type: 'object', properties: { objektid: { type: 'string' }, catalogue_id: S(), values: VALUES(), lower: S(), upper: S(), label: S() } } },
      { name: 'set_provision_geometry', description: 'Give an object a new shape, geometry_wkt or copy_from; a use area with several uses changes as one.',
        parameters: { type: 'object', properties: Object.assign({ objektid: { type: 'string' } }, PLACE) } },
      { name: 'set_links', description: 'The uses a property provision applies to, the whole list: objektid the property provision, uses the uses\' objektid or refs.',
        parameters: { type: 'object', properties: { objektid: { type: 'string' }, uses: { type: 'array', items: { type: 'string' } } } } },
      { name: 'delete_provision', description: 'Remove an object; whole_area true removes a use area with every use on it, else one use of several goes alone. Only when the person asked for it in this conversation: confirm true says they did, and they confirm again before approval.',
        parameters: { type: 'object', properties: { objektid: { type: 'string' }, whole_area: { type: ['boolean', 'null'] }, confirm: { type: ['boolean', 'null'] } } } },
      { name: 'manage_changeset', description: 'The open change set: action list shows its steps, remove_last drops the last step, clear empties it.',
        parameters: { type: 'object', properties: { action: { type: 'string' } } } },
    ];
    WRITE_TOOLS.splice(-1, 0, ...factTools.WRITES);
    const PREVIEW_TOOL = { name: 'preview_changeset', description: 'Try the open change set on a copy of the plan, as the person\'s Preview does: the errors that block approval, and what to look at in the plan as it becomes: provisions outside the plan area, uses that overlap, and the hectares of the plan area and of its uses. Nothing is changed.',
      parameters: { type: 'object', properties: {} } };
    const READS = new Set(READ_TOOLS.map((x) => x.name));
    const WRITES = new Set(WRITE_TOOLS.map((x) => x.name));

    // ---- the change set --------------------------------------------------------------------------------------------
    /** An empty change set for one plan. @param {string} datasetId */
    const create = (datasetId) => ({ datasetId, steps: [], refs: 0 });
    /** The steps as data/plan-edit takes them. @param {{steps: any[]}} cs */
    const toSteps = (cs) => cs.steps.map((s) => ({ op: s.op, params: s.params }));
    /** An object named by its objektid or ref, in the plan as the change set leaves it. */
    function named(cs, rows, v, where) {
      const s = str(v).trim();
      const made = cs.steps.find((x) => x.ref && x.ref === s);
      const row = find(rows, made ? made.note.objektid : s);
      if (!s || !row) throw new Error(`${where}: no object of the plan has that objektid or ref, or the change set removes it`);
      return row;
    }
    function add(cs, step) {
      if (cs.steps.length >= MAX_STEPS) throw new Error(`the change set holds ${MAX_STEPS} steps already; let the person approve them first`);
      cs.steps.push(step);
    }
    /** A shape: WKT in the grid, a feature on the map or another object of the plan. */
    function shapeOf(cs, rows, a, env, code) {
      const wkt = str(a.geometry_wkt).trim(); const from = str(a.copy_from).trim();
      if (!!wkt === !!from) throw new Error('give the shape as geometry_wkt or copy_from, one of them');
      if (wkt) return fromWkt(wkt, code);
      if (!/^provision:/i.test(from)) return featureShape(from, env);
      const g = geo.parseGeometry(named(cs, rows, from.slice(10), 'copy_from').geometri);
      if (!g) throw new Error('copy_from: that object has no shape');
      return planEdit.checkGeometry(g);
    }
    function fitsKind(g, kind) {
      if ((kind === 'planomrade' || kind === 'anvandning') && planEdit.familyOf(g) !== 'polygon') throw new Error('the shape of the plan area and of a use must be an area (POLYGON)');
    }
    /** The catalogue's row for an id, of the kind wanted and in force. */
    async function entryOf(id, kind) {
      const e = empty(id) ? null : await catalog.get(str(id).trim());
      if (!e) throw new Error('catalogue_id: not in the catalogue; search_catalogue gives them');
      if (e.typ !== kind) throw new Error('catalogue_id: that provision is of another kind');
      if (!catalog.isCurrent(e)) throw new Error('catalogue_id: that provision is no longer in force; search_catalogue gives those that are');
      return e;
    }
    /** The values given [{name, value}] as {name: value}, each a variable of the wording. */
    function valuesOf(list, template) {
      const names = planEdit.variablesOf(template).map((v) => v.name);
      const out = {};
      (Array.isArray(list) ? list : []).forEach((v, i) => {
        const hit = names.find((n) => n.toLowerCase() === str(v && v.name).trim().toLowerCase());
        if (!hit) throw new Error(`values, item ${i + 1}: the provision has no variable of that name${names.length ? '; it has ' + names.join(', ') : ''}`);
        out[hit] = clip(v.value, 200);
      });
      return out;
    }
    /** The lower and upper edge as the plan keeps them, read by data/plan-edit. */
    function edges(a, row) {
      const pick = (v, now) => (v === null || v === undefined ? now : v);
      try { return planEdit.heightFields(pick(a.lower, row.underkant), pick(a.upper, row.overkant), row.egenskaper); } catch (_err) { throw new Error('lower and upper are metres over the zero plane, lower below upper'); }
    }
    const missing = (row) => { const left = Array.from(str(row.formulering).matchAll(/\[([^\]:]+):[^\]]+\]/g), (m) => m[1]); return left.length ? { warning: `the wording has no value yet for ${left.join(', ')}: give each in values as {name, value}` } : {}; };

    /**
     * Run one write tool: check it against the plan and the change set, and add one step; never more, never applied.
     * @param {{datasetId: string, steps: any[], refs: number}} cs @param {string} name @param {any} args @param {{sources?: () => any[]}} [env]
     */
    async function write(cs, name, args, env) {
      const a = args || {};
      const st = await stateOf(cs.datasetId);
      if (factTools.has(name)) { const made = await factTools.write(cs, st.info, name, a); add(cs, made.step); return made.answer; }
      const rows = after(st.rows, cs);
      /** A new row as a step, with its ref. */
      const put = (row, g) => {
        const ref = 'new-' + (++cs.refs);
        add(cs, { op: 'plan_area_add', params: { row: JSON.stringify(row) }, ref, note: { kind: 'added', objektid: row.objektid, geometry: g, type: row.objekttyp, name: nameOf(row) } });
        return Object.assign({ ref, objektid: row.objektid, kind: row.objekttyp, designation: signOf(row) || null, provision: str(row.formulering) || null, uses: pg.linksOf(row) }, missing(row), brief(toGrid(g, st.code)));
      };
      switch (name) {
        case 'add_provision': {
          const kind = str(a.kind).trim();
          if (!KINDS.includes(kind)) throw new Error('kind is planomrade, anvandning or egenskap');
          if (kind === 'planomrade' && rows.some((r) => r.objekttyp === 'planomrade')) throw new Error('the plan has its plan area already; change its shape with set_provision_geometry');
          const entry = kind === 'planomrade' ? null : await entryOf(a.catalogue_id, kind);
          const values = entry ? valuesOf(a.values, entry.formulering) : {};
          const g = shapeOf(cs, rows, a, env, st.code);
          fitsKind(g, kind);
          const row = await planEdit.provisionRow(cs.datasetId, { objekttyp: kind, geometry: g, entry, values, etikett: clip(a.label, 200) });
          if (kind === 'planomrade') return put(row, g);
          // Linked to the uses it lies in as the change set leaves them, those it adds included.
          if (kind === 'egenskap') row.egenskaper = planEdit.linkedTo(row, pg.usesOf(rows, row).map((u) => str(u.objektid)));
          if (!empty(a.lower) || !empty(a.upper)) Object.assign(row, edges(a, row));
          return put(row, g);
        }
        case 'add_use': {
          const on = named(cs, rows, a.objektid, 'objektid');
          if (on.objekttyp !== 'anvandning') throw new Error('objektid: that object is not a use');
          const entry = await entryOf(a.catalogue_id, 'anvandning');
          if (pg.areaRows(rows, on).some((r) => key(r.katalogreferens) === key(entry.uuid))) throw new Error('the area has that use already');
          const g = geo.parseGeometry(on.geometri);
          const row = await planEdit.provisionRow(cs.datasetId, { objekttyp: 'anvandning', geometry: g, entry, values: valuesOf(a.values, entry.formulering) });
          row.geometri = str(on.geometri);
          return put(row, g);
        }
        case 'edit_provision': {
          const row = named(cs, rows, a.objektid, 'objektid');
          const fields = {};
          if (!empty(a.catalogue_id) || (Array.isArray(a.values) && a.values.length)) {
            if (row.objekttyp !== 'anvandning' && row.objekttyp !== 'egenskap') throw new Error('objektid: only a use or a property provision has a provision to change');
            const same = empty(a.catalogue_id);
            const entry = same ? await catalog.get(row.katalogreferens) : await entryOf(a.catalogue_id, row.objekttyp);
            if (!entry) throw new Error('the provision has no reference to the catalogue; give a catalogue_id');
            const had = same ? planEdit.valuesIn(entry.formulering, str(row.formulering)) : {};
            Object.assign(fields, planEdit.provisionFields(entry, Object.assign(had, valuesOf(a.values, entry.formulering)), pg.factsOf(row)));
          }
          if (a.lower !== null && a.lower !== undefined || a.upper !== null && a.upper !== undefined) Object.assign(fields, edges(a, Object.assign({}, row, fields)));
          if (a.label !== null && a.label !== undefined) fields.etikett = planEdit.cleanText(clip(a.label, 200));
          if (!Object.keys(fields).length) throw new Error('give at least one thing to change');
          add(cs, { op: 'plan_area_set', params: { objektid: str(row.objektid), fields: JSON.stringify(fields) }, note: { kind: 'changed', objektid: str(row.objektid), name: nameOf(Object.assign({}, row, fields)) } });
          return Object.assign({ objektid: str(row.objektid), provision: str(fields.formulering === undefined ? row.formulering : fields.formulering) || null }, missing(Object.assign({}, row, fields)));
        }
        case 'set_provision_geometry': {
          const row = named(cs, rows, a.objektid, 'objektid');
          const g = shapeOf(cs, rows, a, env, st.code);
          fitsKind(g, row.objekttyp);
          add(cs, { op: 'plan_area_geometry', params: { objektid: str(row.objektid), geometri: JSON.stringify(g) }, note: { kind: 'moved', objektid: str(row.objektid), geometry: g, name: nameOf(row) } });
          return Object.assign({ objektid: str(row.objektid) }, brief(toGrid(g, st.code)));
        }
        case 'set_links': {
          const row = named(cs, rows, a.objektid, 'objektid');
          if (row.objekttyp !== 'egenskap') throw new Error('objektid: only a property provision is linked to uses');
          const uses = (Array.isArray(a.uses) ? a.uses.slice(0, 500) : []).map((v, i) => {
            const u = named(cs, rows, v, `uses, item ${i + 1}`);
            if (u.objekttyp !== 'anvandning') throw new Error(`uses, item ${i + 1}: that object is not a use`);
            return str(u.objektid);
          });
          add(cs, { op: 'plan_area_set', params: { objektid: str(row.objektid), fields: JSON.stringify({ egenskaper: planEdit.linkedTo(row, Array.from(new Set(uses))) }) }, note: { kind: 'linked', objektid: str(row.objektid), name: nameOf(row), n: uses.length } });
          return { objektid: str(row.objektid), uses: uses.length };
        }
        case 'delete_provision': {
          const row = named(cs, rows, a.objektid, 'objektid');
          if (a.confirm !== true) throw new Error('remove an object only when the person asked for it in this conversation (confirm true)');
          const all = a.whole_area === true ? pg.areaRows(rows, row) : [row];
          add(cs, { op: 'plan_area_delete', params: Object.assign({ objektid: str(row.objektid) }, a.whole_area === true ? { area: '1' } : {}), note: { kind: 'deleted', objektid: str(row.objektid), name: all.map(nameOf).join(', ') } });
          return { objektid: str(row.objektid), removed: all.length };
        }
        case 'manage_changeset': {
          const action = str(a.action);
          if (action === 'remove_last') { const gone = cs.steps.pop(); return { removed: gone ? describe(gone) : null, steps: cs.steps.length }; }
          if (action === 'clear') { cs.steps = []; return { steps: 0 }; }
          if (action === 'list') return { steps: cs.steps.map((s, i) => `${i + 1}. ${describe(s)}`) };
          throw new Error('action is list, remove_last or clear');
        }
        default: throw new Error('no such write tool');
      }
    }

    /** The hectares of the plan area and of its uses, a use area with several uses counted once. */
    function hectares(rows, code) {
      const sum = (list) => round(list.reduce((n, r) => n + ((brief(gridOf(r, code)).area_ha) || 0), 0), 2);
      return { plan_area_ha: sum(rows.filter((r) => r.objekttyp === 'planomrade')), use_area_ha: sum(pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning')).map((g) => g.rows[0])) };
    }
    /** One read tool's answer from the plan. */
    async function read(datasetId, name, args, env) {
      const a = args || {};
      const st = await stateOf(datasetId);
      switch (name) {
        case 'get_plan_facts': return factTools.read(st.info);
        case 'get_plan_overview': {
          let extent = null;
          const kinds = {}; const by = new Map();
          for (const r of st.rows) {
            const g = gridOf(r, st.code); extent = joinBox(extent, g ? boxOf(g) : null);
            kinds[str(r.objekttyp) || 'annan'] = (kinds[str(r.objekttyp) || 'annan'] || 0) + 1;
            if (r.objekttyp !== 'planomrade') { const k = `${str(r.objekttyp)}|${str(r.beteckning)}`; const x = by.get(k) || { kind: str(r.objekttyp), designation: str(r.beteckning) || null, provision: clip(r.formulering, 120), count: 0 }; x.count++; by.set(k, x); }
          }
          const area = st.rows.find((r) => r.objekttyp === 'planomrade');
          const i = st.info;
          return Object.assign({ designation: str(i.beteckning) || null, name: str(i.namn) || st.name, purpose: i.syfte ? clip(i.syfte, 6000) : null, municipality: str(i.kommun) || null, status: str(i.status) || null, height_system: str(i.hojdsystem) || null,
            crs: 'EPSG:' + st.code, crs_name: geo.crsLabel(st.code), coordinates: 'easting and northing in metres', extent: extent ? extent.map((v) => round(v, 0)) : null, plan_area: area ? str(area.objektid) : null },
          hectares(st.rows, st.code), { objects: st.rows.length, by_kind: kinds, provisions: Array.from(by.values()).slice(0, 200) });
        }
        case 'list_provisions': {
          const kind = str(a.kind).trim().toLowerCase(); const needle = str(a.contains).trim().toLowerCase();
          const got = page(st.rows.filter((r) => (!kind || r.objekttyp === kind) && matches(needle, [r.beteckning, r.formulering, r.kategori, r.etikett, r.objektid])), a);
          return { count: got.count, offset: got.offset, truncated: got.truncated, areas: got.items.map((r) => rowBrief(st, r)) };
        }
        case 'get_provision': {
          const r = find(st.rows, a.objektid);
          if (!r) return { error: 'no object of the plan has that objektid' };
          const g = gridOf(r, st.code); const e = await catalog.get(r.katalogreferens);
          return Object.assign(rowBrief(st, r), { provision: str(r.formulering) || null, category: [r.kategori, r.underkategori].map(str).filter(Boolean).join(', ') || null, label: str(r.etikett) || null, catalogue_id: str(r.katalogreferens) || null,
            variables: e ? planEdit.variablesOf(e.formulering).map((v) => v.name) : [], values: e ? planEdit.valuesIn(e.formulering, str(r.formulering)) : {}, same_area: pg.areaRows(st.rows, r).filter((x) => x !== r).map((x) => str(x.objektid)),
            vertices: g ? vertices(g) : 0, geometry_wkt: g && vertices(g) <= MAX_VERTICES ? wktOf(g) : null });
        }
        case 'search_catalogue': {
          const kind = str(a.kind).trim().toLowerCase();
          if (kind !== 'anvandning' && kind !== 'egenskap') return { error: 'kind is anvandning or egenskap' };
          const text = str(a.text).trim(); const form = str(a.form).trim().toLowerCase();
          const list = text ? await catalog.search(text, { typ: kind, current: true, limit: 2000 }) : await catalog.common(kind);
          // A designation given alone comes first (B, GATA).
          const exact = catalog.designationKey(text);
          const first = (e) => (text && catalog.designationKey(e.beteckning) === exact ? 0 : 1);
          const got = page(list.filter((e) => !form || str(e.form).toLowerCase() === form).sort((x, y) => first(x) - first(y)), a);
          return { count: got.count, offset: got.offset, truncated: got.truncated, provisions: got.items.map(entryBrief) };
        }
        case 'get_view_context': {
          const v = env && env.view ? env.view() || {} : {};
          const f = v.feature || null;
          return { chosen: (v.picked || []).slice(0, 50).map((r) => ({ objektid: str(r.objektid), kind: str(r.objekttyp), designation: str(r.beteckning) || null, provision: r.formulering ? clip(r.formulering, 200) : null })), map_feature: f ? { ref: f.ref, dataset: f.dataset, label: f.label || null } : null };
        }
        case 'list_map_features': return mapFeatures(a, env, st.code);
        default: return { error: 'no such tool' };
      }
    }

    /** A step in the person's words, for the panel and the agent's list. @param {{op: string, note?: any, params: any}} s */
    function describe(s) {
      const n = s.note || {}; if (s.op === 'plan_facts_set') return factTools.describe(s);
      if (n.kind === 'added') return t('dp.ai.step.added.' + n.type, { name: n.name });
      return t('dp.ai.step.' + n.kind, { name: n.name, n: n.n || 0 });
    }

    /**
     * The change set tried on a copy, with the plan as it becomes looked over: what lies outside the plan area, uses that overlap at
     * the same height, and how much of the plan area has a use. @param {{datasetId: string, steps: any[]}} cs
     */
    async function preview(cs) {
      if (!cs.steps.length) return { error: 'the change set is empty' };
      const tried = await planEdit.tryChanges(cs.datasetId, toSteps(cs));
      const errors = tried.map((x, i) => (x.ok ? null : { step: i + 1, what: describe(cs.steps[i]), error: clip(x.error, 300) })).filter(Boolean);
      const st = await stateOf(cs.datasetId);
      const rows = after(st.rows, cs);
      const touched = new Set(cs.steps.filter((s) => s.note && s.note.geometry).map((s) => key(s.note.objektid)));
      const area = rows.find((r) => r.objekttyp === 'planomrade');
      const outside = area ? rows.filter((r) => r !== area && r.geometri && touched.has(key(r.objektid)) && !pg.meets(area, r)).map((r) => ({ objektid: str(r.objektid), what: nameOf(r) })) : [];
      const groups = pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning' && r.geometri));
      const overlaps = [];
      groups.forEach((g, i) => { if (g.rows.some((r) => touched.has(key(r.objektid)))) groups.forEach((o, j) => {
        if (i === j || (j < i && o.rows.some((r) => touched.has(key(r.objektid))))) return;
        if (overlaps.length < 50 && pg.heightsMeet(g.rows[0], o.rows[0]) && pg.meets(g.rows[0], o.rows[0])) overlaps.push([g.rows[0], o.rows[0]].map((r) => ({ objektid: str(r.objektid), what: nameOf(r) })));
      }); });
      return Object.assign({ steps: tried.length, ok: tried.length - errors.length, errors, outside_plan_area: outside.slice(0, 50), overlapping_uses: overlaps, has_plan_area: !!area }, hectares(rows, st.code));
    }

    // ---- the system prompts and the kit -----------------------------------------------------------------------------
    const SUBJECT = 'one digital detailed plan (detaljplan) under the Swedish Planning and Building Act and Boverket\'s regulations (BFS 2020:5) inside the app Dataspatium.';
    const WRITING = [
      'Changes go into a change set through the write tools; nothing is applied until the person previews and approves it, and they can adjust every area',
      'by hand afterwards. Every use and property provision comes from Boverket\'s catalogue: find it with search_catalogue and give its catalogue_id, and',
      'the values of the variables its wording takes; never write a provision\'s wording or designation yourself, and say so when the catalogue has none that fits.',
      'Every part of the plan area shall have a use, uses do not overlap (another use on the same area is add_use), and a property provision lies within the uses it',
      'governs. Add the plan area first, then the uses, then the property provisions, so that they are linked to their uses. Shapes are WKT in the plan\'s grid or',
      'copy_from a feature on the map (list_map_features) or another object ("provision:<objektid>"): copy a boundary that exists rather than drawing your own,',
      'and let neighbouring areas share exactly the same corner coordinates. Never delete unless the person asked for it in this conversation; confirm: true says',
      'they did. When the change set is filled, call preview_changeset and mend its errors, what lies outside the plan area, uses that overlap and a plan area with',
      'more hectares than its uses (manage_changeset remove_last, then the corrected step) before you answer.',
    ].join(' ');
    const SYSTEM_ASK = ['You help a person understand', SUBJECT, 'Use the tools before you answer; never guess. get_plan_overview gives the plan\'s facts and counts, list_provisions and get_provision its objects,',
      'get_view_context what the person has chosen, search_catalogue what a provision says in the catalogue. Name provisions by their designation and wording. Say what the plan says, and that',
      'the municipality decides how it is applied. You can only read; say so if asked to change anything.', COMMON].join(' ');
    const SYSTEM_CHANGE = ['You help a person change', SUBJECT, 'Read with the read tools before you change anything; never guess.', WRITING, 'End by saying briefly what the change set holds.', COMMON].join(' ');
    const SYSTEM_BUILD = ['You draft', SUBJECT, 'The plan is new or nearly empty, and the person describes what it is to allow. Read get_plan_overview and list_map_features first: the grid, the plan area, and what the person has put',
      'on the map to build from (property boundaries, roads, buildings, other plans). When the description leaves something essential open (where the plan area goes, the largest height or building area, what the streets are),',
      'ask the person with ask_person, with a few answers to choose from and a free answer allowed. Say the plan in a few lines before you build. Build in groups: the plan area, the uses (kvartersmark, allmän plats, water), then',
      'the property provisions (how much may be built, heights, placing); call preview_changeset after each group.', WRITING,
      'End with a short account of what the change set holds and what stayed uncertain, and say that it is a draft that the municipality examines, not a decided plan.', COMMON].join(' ');
    const MODES = {
      ask: { system: SYSTEM_ASK, budget: { turns: 10, tokens: 150000 }, maxTokens: 1500, timeoutMs: 180000, previews: 0 },
      change: { system: SYSTEM_CHANGE, budget: { turns: 20, tokens: 200000 }, maxTokens: 4000, timeoutMs: 600000, previews: 3 },
      build: { system: SYSTEM_BUILD, budget: { turns: 50, tokens: 400000 }, maxTokens: 8000, timeoutMs: 900000, previews: 8 },
    };
    /**
     * The kit ai/agent runs for a detailed plan, as ai/plan-tools' for a comprehensive one: the mode's prompt, budget and tools, and
     * the calls, read tools against the plan and write tools into `changeset` (none in the mode ask).
     * @param {{datasetId: string, mode?: string, changeset?: any, env?: {view?: () => any, sources?: () => any[]}}} options
     */
    function kit(options) {
      const mode = MODES[options.mode] ? options.mode : 'ask';
      const m = MODES[mode];
      const cs = mode === 'ask' ? null : options.changeset || create(options.datasetId);
      let previews = 0;
      return {
        system: m.system, tools: cs ? READ_TOOLS.concat(WRITE_TOOLS, [PREVIEW_TOOL]) : READ_TOOLS.slice(), budget: m.budget, maxTokens: m.maxTokens, timeoutMs: m.timeoutMs, source: 'the plan', changeset: cs,
        async call(name, args) {
          if (READS.has(name)) return read(options.datasetId, name, args, options.env);
          if (cs && WRITES.has(name)) return write(cs, name, args, options.env);
          if (cs && name === PREVIEW_TOOL.name) return ++previews > m.previews ? { error: 'no more previews in this question; tell the person what the change set holds' } : preview(cs);
          return { error: 'no such tool' };
        },
        /** The objects an answer rests on (their objektid), for marking them on the map. */
        idsOf(result) {
          if (!result || typeof result !== 'object') return [];
          if (Array.isArray(result.areas) && result.areas.length <= 50) return result.areas.map((x) => str(x && x.objektid)).filter(Boolean);
          return result.objektid && result.vertices !== undefined ? [str(result.objektid)] : [];
        },
        changes: () => (cs ? cs.steps.length : 0),
      };
    }

    return { READ_TOOLS, WRITE_TOOLS, PREVIEW_TOOL, MODES, create, toSteps, after, read, write, preview, describe, kit };
  });
})();
