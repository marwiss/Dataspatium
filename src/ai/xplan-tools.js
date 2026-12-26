// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tools for a German plan (Bebauungsplan or Flächennutzungsplan) with the XPlanGML it was read from (P-2848), on the pattern of
 * ai/dp-tools: read tools that answer from the plan's file, and write tools that fill a change set of data/xplan-edit's changes, each
 * made at once on a copy of the file's text, so that what is wrong with a step is told by that step. Classes, properties and codes are
 * those of the plan's own version of the standard; the words beside them are data/xplan-words'. Trying the set runs the app's own
 * checks (data/xplan-check), which are not the standard's whole validation, and says what they did not try. Nothing here changes the plan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/xplan-tools', ['data/datasets', 'data/geo', 'data/xplan-ops', 'ai/plan-tools'], (datasets, geo, ops, planTools) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const { S, I, clip, vertices, boxOf, joinBox, brief, page, matches, featureShape } = planTools.shared; const { wktOf, MAX_VERTICES } = planTools;
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)); const empty = (/** @type {any} */ v) => str(v).trim() === '';
    const MAX_STEPS = 200;
    /** What reads and changes the file's text, loaded with the first call. */
    const parts = () => D.ensure(['xplan'], () => ({ docs: D.require('data/xplan-doc'), edit: D.require('data/xplan-edit'), shapes: D.require('data/xplan-shapes'), names: D.require('data/xplan-names'), words: D.require('data/xplan-words'), checks: D.require('data/xplan-check') }));

    // ---- the tools ----------------------------------------------------------------------------------------------------------------
    const T = () => ({ type: 'string' }); const obj = (/** @type {any} */ properties) => ({ type: 'object', properties });
    const VALUES = () => ({ type: ['array', 'null'], items: { type: 'object', properties: { name: T(), value: S() } } });
    const PLACE = { geometry_wkt: S(), copy_from: S() };
    const READ_TOOLS = [
      { name: 'get_plan_overview', description: 'A German plan with its XPlanGML file: the version of the standard, whether it is a Bebauungsplan or a Flächennutzungsplan, its name, number and dates, the coordinate system (WKT goes in and out in it: easting first, then northing), extent, its parts (Bereich), its objects counted by class, whether the app changes it, and the classes add_zone takes.', parameters: obj({}) },
      { name: 'list_objects', description: 'A German plan\'s objects in the file\'s order: id, class with its German word, name, a cut of the text of a written provision, geometry type, area_ha or length_km, centre and extent. class is one class, such as BP_BaugebietsTeilFlaeche; contains is part of an id, a name, a class\'s word or a text.', parameters: obj({ class: S(), contains: S(), limit: I(), offset: I() }) },
      { name: 'get_object', description: 'One object of a German plan by its id: every property the app knows with its value and what a code means, the purposes, the heights, the ids of the written provisions that apply to it, and its shape as WKT (null for more than 800 corners and for a curve the app does not read; arcs says whether it has arcs, which are given as short edges; other says what else the file holds, which is kept as it is).', parameters: obj({ id: T() }) },
      { name: 'list_properties', description: 'What may be written in a German plan\'s object: give id, or class for a new area. Per property its name in the standard, its German words, the sort of value, the unit, whether it must be there, and its codes with what they mean in the plan\'s version; the purposes and the parts of a height likewise.', parameters: obj({ id: S(), class: S() }) },
    ];
    const WRITE_TOOLS = [
      { name: 'set_property', description: 'Give one property of a German plan\'s object (the plan, an area or a written provision) a value: name as list_properties has it, such as GRZ, value a number, a date (2026-05-04), a code or words; null takes the property away.', parameters: obj({ id: T(), name: T(), value: S() }) },
      { name: 'set_purpose', description: 'Say what a German plan\'s area is for (zweckbestimmung, sondernutzung): codes is the whole list, from list_properties; an empty list takes them away.', parameters: obj({ id: T(), codes: { type: 'array', items: T() } }) },
      { name: 'set_height', description: 'Change a height of a German plan\'s area (Höhenangabe): values [{name, value}] with h, hMin, hMax or hZwingend in metres and bezugspunkt and hoehenbezug as codes from list_properties; index is the height\'s place from 0 in get_object, null for a new one; remove true takes the height away.', parameters: obj({ id: T(), index: I(), values: VALUES(), remove: { type: ['boolean', 'null'] } }) },
      { name: 'set_shape', description: 'Give a German plan\'s object a new shape, as geometry_wkt in the plan\'s system or copy_from ("object:<id>" for another object of the plan). Corners within 2 cm of one the file has are put on it. A new plan has no shape: its own edge (id plan_id) is given first, and then its areas. To move a corner that neighbours share use move_corners.', parameters: obj(Object.assign({ id: T() }, PLACE)) },
      { name: 'move_corners', description: 'Move corners of a German plan wherever they stand, in every area, line and boundary that has them, so that neighbours still meet: moves [{from: [easting, northing], to: [easting, northing]}].', parameters: obj({ moves: { type: 'array', items: { type: 'object', properties: { from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } } } } } }) },
      { name: 'add_zone', description: 'Add an area to a German plan: class is one get_plan_overview lists under addable, values [{name, value}] and purpose codes from list_properties with that class, part the id of its Bereich (null when the plan has one), covers whether it is one of the areas that together cover the plan without gap or overlap (flaechenschluss; null: as the class usually is). The shape as in set_shape.', parameters: obj(Object.assign({ class: T() }, PLACE, { values: VALUES(), purpose: { type: ['array', 'null'], items: T() }, part: S(), covers: { type: ['boolean', 'null'] } })) },
      { name: 'split_zone', description: 'Divide an area of a German plan along a line that crosses it: line_wkt a LINESTRING in the plan\'s system. The largest part keeps the id, the others are copies with the same data under new ids. The neighbours get the new corners.', parameters: obj({ id: T(), line_wkt: T() }) },
      { name: 'join_zones', description: 'Make areas of a German plan that touch and are of one class into one: ids, the first stays with what it says, and what only the others said is lost. Only when the person asked for it: confirm true says they did.', parameters: obj({ ids: { type: 'array', items: T() }, confirm: { type: ['boolean', 'null'] } }) },
      { name: 'cut_zone', description: 'Cut a piece out of an area of a German plan, the shape as in set_shape. keep true makes the piece an area of its own with the same data, so that the plan is still covered (null: when the area is one that covers the plan).', parameters: obj(Object.assign({ id: T() }, PLACE, { keep: { type: ['boolean', 'null'] } })) },
      { name: 'make_plan_file', description: 'Write a German plan that came as the answer of a map service (WFS, a FeatureCollection) as a plan file of its own (XPlanAuszug), with every object the service sent and references within the file. Refused when the service cut its answer short.', parameters: obj({}) },
      { name: 'straighten_arcs', description: 'Write the arcs of a German plan\'s object as short straight edges within tolerance metres of them (null: 0.01), in every object that shares them, so that its corners can be changed.', parameters: obj({ id: T(), tolerance: { type: ['number', 'null'] } }) },
      { name: 'add_text', description: 'Add a written provision (textliche Festsetzung) to a German plan: text its words, key its number, law what it rests on, objects the ids of the areas it applies to (null or empty: the whole plan).', parameters: obj({ text: T(), key: S(), law: S(), objects: { type: ['array', 'null'], items: T() } }) },
      { name: 'link_text', description: 'Let a written provision of a German plan apply to an area: id the area, text the provision\'s id; linked false takes the link away.', parameters: obj({ id: T(), text: T(), linked: { type: ['boolean', 'null'] } }) },
      { name: 'delete_object', description: 'Remove an area or a written provision from a German plan, with the references to it. Only when the person asked for it in this conversation: confirm true says they did.', parameters: obj({ id: T(), confirm: { type: ['boolean', 'null'] } }) },
    ];

    // ---- the plan's file, read ----------------------------------------------------------------------------------------------------
    /** @param {string} datasetId */
    async function stateOf(datasetId) {
      const kit = await parts(); const doc = await ops.openPlan(datasetId); const meta = await datasets.get(datasetId); return Object.assign({ doc, meta, crs: kit.edit.crsOf(doc) }, kit);
    }
    /** One property's text. @param {any} k @param {any} n @param {string} name */
    const valueOf = (k, n, name) => { const x = k.edit.props(k.doc, n, name)[0]; return x ? k.docs.textOf(k.doc.text, x) : ''; };
    const nameOf = (/** @type {any} */ k, /** @type {any} */ n) => ['gliederung1', 'schluessel', 'name'].map((x) => valueOf(k, n, x)).find(Boolean) || '';
    const wordOf = (/** @type {any} */ k, /** @type {any} */ n) => (k.names.isPlan(n.local) ? 'Plan' : k.names.isText(n.local) ? 'Textabschnitt' : /_Bereich$/.test(n.local) ? 'Bereich' : k.words.classWord(n.local));
    const degrees = (/** @type {any} */ k) => k.crs.code >= 4000 && k.crs.code < 5000;
    /** An object's shape in the file's system, arcs as short edges, or null when it has none the app reads. @param {any} k @param {any} n */
    function shapeOf(k, n) { try { return k.shapes.geometryOf(k.doc, n); } catch (_e) { return null; } }
    const briefOf = (/** @type {any} */ k, /** @type {any} */ g) => (!g ? { geometry_type: null } : degrees(k) ? { geometry_type: g.type, extent: boxOf(g) } : brief(g));
    const extentOf = (/** @type {any} */ k) => k.doc.list.reduce((/** @type {any} */ b, /** @type {any} */ n) => { const g = shapeOf(k, n); return g ? joinBox(b, boxOf(g)) : b; }, null);
    const codes = (/** @type {any} */ k, /** @type {string} */ list) => k.names.codesOf(list, k.doc.version).map((/** @type {string} */ code) => ({ code, meaning: k.words.wordOf(list, code, k.doc.version) || null }));
    /** The codes of what an area is for. @param {any} k @param {any} n */
    function purposesOf(k, n) { const pu = k.names.purposeOf(n.local, k.doc.version); return !pu ? null : k.edit.purposesOf(k.doc, n).filter((/** @type {any} */ x) => x.code).map((/** @type {any} */ x) => ({ code: x.code, meaning: k.words.wordOf(pu.list, x.code, k.doc.version) || null })); }
    const HEIGHT_LISTS = { bezugspunkt: 'top', hoehenbezug: 'from' };
    function found(/** @type {any} */ k, /** @type {any} */ id) { const n = k.doc.byId.get(str(id).trim()); if (!n) throw new Error('id: no object of the plan has that id; list_objects gives them'); return n; }
    const addable = (/** @type {any} */ k) => { const plan = k.doc.list.find((/** @type {any} */ n) => k.names.isPlan(n.local)); return k.edit.ADDABLE.filter((/** @type {string} */ c) => plan && c.slice(0, 2) === plan.local.slice(0, 2) && !k.names.absent(c, k.doc.version)); };

    /** One read tool's answer from the plan. @param {string} datasetId @param {string} name @param {any} args */
    async function read(datasetId, name, args) {
      const a = args || {}; const k = await stateOf(datasetId); const { doc, docs, names } = k; const { version } = doc; const idOf = docs.idOf;
      if (name === 'get_plan_overview') {
        const plan = doc.list.find((/** @type {any} */ n) => names.isPlan(n.local)); const count = /** @type {Record<string, any>} */ ({}); for (const n of doc.list) (count[n.local] = count[n.local] || { class: n.local, word: wordOf(k, n), objects: 0 }).objects++;
        const facts = plan ? names.writable(plan.local, version).map((/** @type {string} */ x) => propertyOf(k, plan, x)).filter((/** @type {any} */ x) => x.value !== null) : [];
        return { name: k.meta.name, standard: 'XPlanGML ' + version, kind: !plan ? null : plan.local === 'BP_Plan' ? 'Bebauungsplan' : 'Flächennutzungsplan', plan_id: plan ? idOf(plan) : null, facts, coordinate_system: k.crs.code ? 'EPSG:' + k.crs.code : k.crs.srs || null, unit: degrees(k) ? 'degrees' : 'metres', extent: extentOf(k), ...(plan ? { boundary: briefOf(k, shapeOf(k, plan)) } : {}),
          parts: doc.list.filter((/** @type {any} */ n) => /_Bereich$/.test(n.local)).map((/** @type {any} */ n) => ({ id: idOf(n), number: valueOf(k, n, 'nummer') || null, name: valueOf(k, n, 'name') || null })), classes: Object.values(count), changeable: ops.editable(k.meta), addable: addable(k) };
      }
      if (name === 'list_objects') {
        const needle = str(a.contains).trim().toLowerCase(); const cls = str(a.class).trim();
        const list = doc.list.filter((/** @type {any} */ n) => (!cls || n.local === cls) && matches(needle, [idOf(n), nameOf(k, n), wordOf(k, n), n.local, names.isText(n.local) ? valueOf(k, n, 'text') : '']));
        const got = page(list, a); return { count: got.count, offset: got.offset, truncated: got.truncated, objects: got.items.map((/** @type {any} */ n) => Object.assign({ id: idOf(n), class: n.local, word: wordOf(k, n), name: nameOf(k, n) || null }, names.isText(n.local) ? { text: clip(valueOf(k, n, 'text'), 200) || null } : briefOf(k, shapeOf(k, n)))) };
      }
      if (name === 'get_object') {
        const n = found(k, a.id); const all = names.writable(n.local, version); const pu = names.purposeOf(n.local, version); const g = shapeOf(k, n); const known = new Set(all.concat(pu ? pu.all : [], ['hoehenangabe', 'refTextInhalt', 'position', 'raeumlicherGeltungsbereich', 'geltungsbereich', names.partProp(n.local, version)]));
        return Object.assign({ id: idOf(n), class: n.local, word: wordOf(k, n), properties: all.map((/** @type {string} */ x) => propertyOf(k, n, x)).filter((/** @type {any} */ x) => x.value !== null), purpose: purposesOf(k, n),
          heights: k.edit.props(doc, n, 'hoehenangabe').map((/** @type {any} */ x, /** @type {number} */ index) => ({ index, values: (x.children[0] ? x.children[0].children : []).map((/** @type {any} */ c) => { const v = docs.textOf(doc.text, c); const list = /** @type {any} */ (HEIGHT_LISTS)[c.local]; return Object.assign({ name: c.local, words: names.labelOf(c.local), value: v }, list ? { meaning: k.words.wordOf(list, v, version) || null } : { unit: c.attrs.uom || null }); }) })),
          texts: k.edit.props(doc, n, 'refTextInhalt').map((/** @type {any} */ x) => k.edit.target(x)).filter(Boolean), part: n.children.filter((/** @type {any} */ x) => names.isPartProp(x.local)).map((/** @type {any} */ x) => k.edit.target(x))[0] || null, arcs: !!g && k.edit.curved(k.edit.shapeNode(doc, n)) }, briefOf(k, g),
        { geometry_wkt: g && vertices(g) <= MAX_VERTICES ? wktOf(g, degrees(k) ? 9 : 3) : null, other: Array.from(new Set(n.children.map((/** @type {any} */ c) => c.local).filter((/** @type {string} */ x) => !known.has(x)))) });
      }
      if (name === 'list_properties') {
        const cls = empty(a.id) ? str(a.class).trim() : found(k, a.id).local; if (!cls) throw new Error('give id, or class for a new area'); const all = names.writable(cls, version); if (!all.length || names.absent(cls, version)) throw new Error(`class: the app writes nothing in that class of version ${version}; add_zone takes ${addable(k).join(', ')}`);
        const pu = names.purposeOf(cls, version);
        return { class: cls, version, properties: all.map((/** @type {string} */ x) => { const p = names.propOf(cls, x, version); return Object.assign({ name: x, words: names.labelOf(x), sort: p.sort, must: !!p.must }, p.uom ? { unit: p.uom } : {}, p.list ? { codes: codes(k, p.list) } : {}); }), purpose: pu ? { name: pu.name, several: names.manyPurposes(cls, version), codes: codes(k, pu.list) } : null,
          height: names.isArea(cls) ? ['h', 'hMin', 'hMax', 'hZwingend'].map((x) => ({ name: x, words: names.labelOf(x), sort: 'number', unit: 'm' })).concat(Object.entries(HEIGHT_LISTS).map(([x, list]) => /** @type {any} */ ({ name: x, words: names.labelOf(x), sort: 'code', codes: codes(k, list) }))) : null };
      }
      throw new Error('no such read tool');
    }
    /** @param {any} k @param {any} n @param {string} name */
    function propertyOf(k, n, name) { const p = k.names.propOf(n.local, name, k.doc.version); const had = k.edit.props(k.doc, n, name); const value = had.length ? valueOf(k, n, name) : null; return Object.assign({ name, words: k.names.labelOf(name), value }, p.uom ? { unit: had.length ? had[0].attrs.uom || null : p.uom } : {}, p.list ? { meaning: k.words.wordOf(p.list, str(value), k.doc.version) || null } : {}); }

    // ---- the change set -----------------------------------------------------------------------------------------------------------
    /** An empty change set for one plan; `text` is the plan's file as the steps leave it. @param {string} datasetId */
    const create = (datasetId) => ({ datasetId, steps: /** @type {any[]} */ ([]), refs: 0, text: '', was: '' });
    /** The steps as data/xplan-edit takes them. @param {any} cs @returns {any[]} */
    const toSteps = (cs) => cs.steps.map((/** @type {any} */ s) => s.change);
    const describe = (/** @type {any} */ s) => s.said;
    /** The values given [{name, value}] as an object. @param {any} list */
    function valuesOf(list) { const out = /** @type {Record<string, any>} */ ({}); (Array.isArray(list) ? list : []).forEach((v, i) => { if (!v || empty(v.name)) throw new Error(`values, item ${i + 1}: give name and value`); out[str(v.name).trim()] = v.value === undefined ? null : v.value; }); return out; }
    /** A shape in the plan's system: WKT, a feature on the map or another object. @param {any} k @param {any} a @param {any} env */
    function given(k, a, env) {
      const wkt = str(a.geometry_wkt).trim(); const from = str(a.copy_from).trim(); if (!!wkt === !!from) throw new Error('give the shape as geometry_wkt or copy_from, one of them'); let g;
      if (/^object:/i.test(from)) { g = shapeOf(k, found(k, from.slice(7))); if (!g) throw new Error('copy_from: that object has no shape the app reads'); return g; }
      if (from) { if (!k.crs.code) throw new Error(t('xplan.err.crs')); const code = k.crs.code; g = geo.mapCoordinates(featureShape(from, env), (/** @type {number[]} */ c) => geo.fromWgs84(c[0], c[1], code)); if (JSON.stringify(g.coordinates).includes('null')) throw new Error(t('xplan.err.crs')); } else {
        g = geo.wktToGeoJson(wkt); if (!g) throw new Error('geometry_wkt is not WKT of a POINT, LINESTRING, POLYGON or their MULTI forms'); if (vertices(g) > 5000) throw new Error('geometry_wkt has more than 5000 corners; copy a large shape with copy_from');
        near(k, boxOf(g), 'geometry_wkt');
      }
      return k.edit.settle(k.doc, g);
    }
    /** Coordinates far from the plan are in another system, or northing first. @param {any} k @param {any} b @param {string} what */
    function near(k, b, what) {
      const box = extentOf(k); if (!box) { if (k.crs.code && !D.require('io/importers/gml').plausible(b[0], b[1], k.crs.code)) throw new Error(`${what} is outside EPSG:${k.crs.code}, the plan's system: give the easting first and then the northing`); return; } const far = degrees(k) ? 0.2 : 20000; if (!b.every(Number.isFinite) || b[0] > box[2] + far || b[2] < box[0] - far || b[1] > box[3] + far || b[3] < box[1] - far) throw new Error(`${what} is far from the plan: give it in ${k.crs.code ? 'EPSG:' + k.crs.code : 'the plan\'s own system'}, easting first; get_plan_overview gives the extent`);
    }
    /** The change data/xplan-edit makes for a tool. @param {any} k @param {string} name @param {any} a @param {any} env @returns {any} */
    function changeOf(k, name, a, env) {
      const id = () => k.docs.idOf(found(k, a.id));
      switch (name) {
        case 'set_property': return { do: 'set', id: id(), name: str(a.name).trim(), value: a.value === undefined ? null : a.value };
        case 'set_purpose': if (!Array.isArray(a.codes)) throw new Error('codes is a list of codes; list_properties gives them'); return { do: 'purpose', id: id(), codes: a.codes.map(str) };
        case 'set_height': {
          const had = k.edit.props(k.doc, found(k, a.id), 'hoehenangabe').length; const fresh = a.index === null || a.index === undefined; if (!fresh && !(Number.isInteger(a.index) && a.index >= 0 && a.index < had)) throw new Error(`index: the area has ${had} heights, counted from 0; null adds one`);
          if (a.remove === true) { if (fresh) throw new Error('index: say which height to remove'); return { do: 'height', id: id(), index: a.index, values: null }; }
          const values = valuesOf(a.values); if (!Object.keys(values).length) throw new Error('give values, or remove true'); return { do: 'height', id: id(), index: fresh ? had : a.index, values };
        }
        case 'set_shape': return { do: 'shape', id: id(), geometry: given(k, a, env) };
        case 'move_corners': {
          const at = (/** @type {any} */ p) => { if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw new Error('moves is a list of {from: [easting, northing], to: [easting, northing]}'); return p; }; const moves = (Array.isArray(a.moves) ? a.moves : []).map((/** @type {any} */ m) => [k.edit.settle(k.doc, { type: 'Point', coordinates: at(m && m.from) }).coordinates, at(m && m.to).slice()]);
          if (!moves.length) throw new Error('give at least one corner to move'); moves.forEach((/** @type {any} */ m) => near(k, m[1].concat(m[1]), 'moves')); return { do: 'corners', moves };
        }
        case 'add_zone': return Object.assign({ do: 'add', id: k.edit.newId(), class: str(a.class).trim(), geometry: given(k, a, env), values: valuesOf(a.values), purpose: Array.isArray(a.purpose) ? a.purpose.map(str) : [] }, empty(a.part) ? {} : { bereich: str(a.part).trim() }, typeof a.covers === 'boolean' ? { covers: a.covers } : {});
        case 'split_zone': { const g = geo.wktToGeoJson(str(a.line_wkt).trim()); if (!g || g.type !== 'LineString') throw new Error('line_wkt is not WKT of a LINESTRING'); near(k, boxOf(g), 'line_wkt'); return { do: 'split', id: id(), line: g, as: k.edit.newId() }; }
        case 'join_zones': if (a.confirm !== true) throw new Error('join areas only when the person asked for it in this conversation (confirm true)'); return { do: 'join', ids: (Array.isArray(a.ids) ? a.ids : []).map((/** @type {any} */ x) => k.docs.idOf(found(k, x))) };
        case 'cut_zone': { const n = found(k, a.id); const covers = valueOf(k, n, 'flaechenschluss'); return { do: 'cut', id: id(), geometry: given(k, a, env), keep: typeof a.keep === 'boolean' ? a.keep : /^(true|1)$/.test(covers), as: k.edit.newId() }; }
        case 'make_plan_file': return { do: 'whole', id: k.edit.newId() };
        case 'straighten_arcs': return Object.assign({ do: 'straighten', id: id() }, a.tolerance === null || a.tolerance === undefined ? {} : { step: Number(a.tolerance) });
        case 'add_text': return { do: 'text', id: k.edit.newId(), values: Object.assign({ text: str(a.text) }, empty(a.key) ? {} : { schluessel: str(a.key) }, empty(a.law) ? {} : { gesetzlicheGrundlage: str(a.law) }), for: (Array.isArray(a.objects) ? a.objects : []).map((/** @type {any} */ x) => k.docs.idOf(found(k, x))) };
        case 'link_text': return { do: 'link', id: id(), text: k.docs.idOf(found(k, a.text)), on: a.linked !== false };
        case 'delete_object': if (a.confirm !== true) throw new Error('remove an object only when the person asked for it in this conversation (confirm true)'); return { do: 'remove', id: id() };
        default: throw new Error('no such write tool');
      }
    }
    /** Refs of earlier steps as the ids they got. @param {any} cs @param {any} a */
    function named(cs, a) {
      const by = new Map(cs.steps.filter((/** @type {any} */ s) => s.ref).map((/** @type {any} */ s) => [s.ref, s.change.as || s.change.id])); const one = (/** @type {any} */ v) => (by.has(v) ? by.get(v) : typeof v === 'string' && /^object:/i.test(v) && by.has(v.slice(7)) ? 'object:' + by.get(v.slice(7)) : v);
      const out = Object.assign({}, a); if (Array.isArray(a.ids)) out.ids = a.ids.map(one); for (const key of ['id', 'text', 'copy_from']) if (key !== 'text' || a.id !== undefined) out[key] = one(a[key]); if (Array.isArray(a.objects)) out.objects = a.objects.map(one); return out;
    }
    /**
     * Run one write tool: make its change on the change set's copy of the file and add one step; never applied.
     * @param {any} cs @param {string} name @param {any} args @param {any} [env]
     */
    async function write(cs, name, args, env) {
      if (cs.steps.length >= MAX_STEPS) throw new Error(`the change set holds ${MAX_STEPS} steps already; let the person approve them first`);
      const kit = await parts(); const { edit } = kit; const meta = await datasets.get(cs.datasetId); if (!ops.editable(meta)) throw new Error(t('commands.err.plan.edit', { name: meta.name })); if (!cs.text) { cs.text = (await ops.fileOf(cs.datasetId)).text; cs.was = cs.text; }
      const grid = String((meta.plan || {}).crs || ''); if (D.require('data/xplan-worker').large(cs.text.length)) await kit.docs.prepare(cs.text); const doc = edit.open(cs.text, grid); const k = Object.assign({ doc, crs: edit.crsOf(doc) }, kit); const change = changeOf(k, name, named(cs, args || {}), env); const made = await ops.trial(cs.text, [change], grid); if (made.text === cs.text) throw new Error(t('xplan.err.same'));
      const said = made.list.map(kit.words.lineOf); cs.text = made.text; const step = { change, said: said.slice(0, 6).join('. ') + (said.length > 6 ? ' …' : ''), ref: made.ids.length ? 'new-' + (++cs.refs) : null }; cs.steps.push(step);
      return Object.assign(step.ref ? { ref: step.ref, id: made.ids[0], ...(made.ids.length > 1 ? { ids: made.ids } : {}) } : change.id ? { id: change.id } : {}, change.geometry ? briefOf(k, change.geometry) : {}, { changed: said.length });
    }
    /**
     * The plan's file as the change set leaves it, tried by the app's own checks: `errors` are faults the change made, `areas` where
     * the covering areas now overlap, leave a gap or reach outside, `before` how many faults the file had already.
     * @param {any} cs
     */
    async function preview(cs) {
      if (!cs.steps.length) return { error: 'the change set is empty' }; const { checks } = await parts(); const key = (/** @type {any} */ f) => [f.what, f.id, f.name, f.what === 'gap' || f.what === 'outside' || f.what === 'overlap' ? Math.round(f.value) : f.value].join('|');
      const was = await checks.check(cs.was); const now = await checks.check(cs.text); const old = new Set(was.findings.map(key)); const fresh = now.findings.filter((/** @type {any} */ f) => !old.has(key(f))); const cover = /^(gap|outside|overlap)$/;
      const say = (/** @type {any} */ f) => ({ id: f.id || null, class: f.cls || null, error: t('xplan.find.' + f.what, { name: f.name || '', value: typeof f.value === 'number' ? Math.round(f.value * 100) / 100 : str(f.value) }) });
      return { steps: cs.steps.length, errors: fresh.filter((/** @type {any} */ f) => f.level === 'wrong' && !cover.test(f.what)).slice(0, 50).map(say), areas: fresh.filter((/** @type {any} */ f) => cover.test(f.what)).slice(0, 50).map(say), look: fresh.filter((/** @type {any} */ f) => f.level !== 'wrong').slice(0, 50).map(say), before: was.findings.filter((/** @type {any} */ f) => f.level === 'wrong').length + was.more,
        cover: now.cover === 'tried' ? null : t('xplan.cover.' + now.cover), not_tried: now.untried.map((/** @type {string} */ x) => t('xplan.untried.' + x)) };
    }
    /** The change set made one step of the plan's log. @param {string} datasetId @param {any[]} steps @param {any} provenance */
    const applyChanges = (datasetId, steps, provenance) => ops.change(datasetId, steps, (provenance && provenance.note) || undefined);
    return { READ_TOOLS, WRITE_TOOLS, create, toSteps, read, write, preview, describe, applyChanges };
  });
})();
