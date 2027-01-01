// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The AI's two picture tools about an IFC model (PLAN 0 h, B-84; Dataregium's /mcp gives neither ifc_plot nor ifc_render, its
 * F205 d): render_view, the model as the 3D view draws it from a named view or an angle, of the whole model, a storey, a class or
 * chosen elements; and plan_or_section, a storey's plan cut at a height or a vertical section along an axis or a line, with the
 * view's own clipping and an orthographic camera. The pictures are drawn in the browser by viz/model-draw (meshes from the worker,
 * drawn off screen), at most 1024 px on the long side and about 300 kB, and go with the tool's answer only to a provider that sees
 * pictures (`options.images`; ai/providers.seesImages); any other gets a short text instead. Nothing is sent from here: the picture
 * goes with the question the person sends, under the AI's consent. With an open change set (IB-06) they draw its candidate, the
 * model as the preview makes it with data/ifc-ops, when the app's Python runs; it is never started from here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/view-tools', ['data/datasets', 'viz/model-draw', 'data/storey-names'], (datasets, draw, storeys) => {
    const WIDTH = 1024;
    const HEIGHT = 768;
    const MAX_BYTES = 300 * 1024;
    const MAX_IDS = 500;
    const NO_PICTURE = 'No picture can be shown: the AI model in use does not take pictures. Read the model with the other tools instead.';
    const NO_PYTHON = 'the open change set is not drawn: its preview needs the app\'s Python, which is not running; the person can press Preview once to start it';
    const str = () => ({ type: ['string', 'null'] });
    const num = () => ({ type: ['number', 'null'] });
    const point = () => ({ type: ['array', 'null'], items: { type: 'number' } });
    /** The tools as the providers see them: flat, every field required, null for "not given" (the strict modes). */
    const TOOLS = [
      { name: 'render_view', description: 'A picture of the model as the app\'s 3D view draws it (shaded surfaces in the elements\' own colours, 1024 × 768 pixels), to see the shape, the layout and how the parts meet, which the tables cannot tell. It shows the whole model, one storey (storey), one IFC class (ifc_class) or chosen elements (ids: STEP ids or GlobalIds, at most 500): with ids and isolate false or null the rest is drawn too and the chosen elements are marked in the highlight colour, with isolate true only they are drawn. The camera frames what is chosen from view: iso (from above in the south-east, the default), top (from above, north up), front (from the south), back (from the north), left (from the west), right (from the east) or bottom; or from azimuth (degrees clockwise from the model\'s north, the side the camera looks from: 0 north, 90 east) and elevation (degrees above the horizon, default 30). The model\'s axes are x east, y north, z up. projection is perspective (the default) or orthographic. Answers what the picture shows, how many elements are drawn and the model\'s extent in its coordinates. With an open change set it draws the model with its changes, as preview_changes makes it (the app\'s Python must be running; else the answer says so and the model is drawn as it is), and marks the new and changed elements in the highlight colour when no ids are given; ids may then be refs such as new-3; changes false draws the model as it is. Each picture costs tokens: ask for one when words are not enough.',
        parameters: { type: 'object', properties: { view: str(), azimuth: num(), elevation: num(), storey: str(), ifc_class: str(), ids: { type: ['array', 'null'], items: { type: ['integer', 'string'] } }, isolate: { type: ['boolean', 'null'] }, projection: str(), changes: { type: ['boolean', 'null'] } } } },
      { name: 'plan_or_section', description: 'An orthographic picture of the model cut by a plane, as the 3D view\'s section draws it (1024 × 768 pixels). kind plan: one storey seen from above with north up, cut at cut_height metres above the storey\'s floor (default 1.2, which cuts the walls, doors and windows), with only that storey\'s elements. kind section: a vertical cut seen from the side, with what lies on the viewer\'s side of the plane cut away; its plane runs along axis x (west to east at y = at, seen looking north) or y (south to north at x = at, seen looking west), or along the line from start to end ([x, y] metres in the model\'s coordinates, x east and y north, seen looking to the left of the line); at null puts the plane through the middle, and storey limits a section to one storey. Answers what the picture shows, where the cut lies, how many metres the picture\'s height spans and the model\'s extent in its coordinates. With an open change set it draws the model with its changes, as preview_changes makes it (the app\'s Python must be running; else the answer says so and the model is drawn as it is), and marks the new and changed elements in the highlight colour when no ids are given; ids may then be refs such as new-3; changes false draws the model as it is.',
        parameters: { type: 'object', properties: { kind: str(), storey: str(), cut_height: num(), axis: str(), at: num(), start: point(), end: point(), changes: { type: ['boolean', 'null'] } } } },
    ];
    const has = (name) => TOOLS.some((tool) => tool.name === name);
    const VIEW_NAMES = Object.keys(draw.VIEWS);
    const round = (v) => Math.round(v * 100) / 100;
    const given = (v) => v !== null && v !== undefined && v !== '';
    const finite = (v) => given(v) && Number.isFinite(Number(v));

    /** The last candidate drawn: the change set's steps on the dataset's version, and its bytes and report or why it is missing. */
    let kept = null;
    /**
     * The open change set's candidate: null without steps or with changes false; {missing} when it cannot be made (Python is not
     * running, or the wheel refuses a step); else {bytes, report, steps}. `options.preview` stands in for data/ifc-ops in tests.
     * @param {string} datasetId @param {any} a @param {{changeset?: any, preview?: (id: string, steps: string) => Promise<{bytes: Uint8Array, report: any}>}} options
     */
    async function candidateOf(datasetId, a, options) {
      const cs = options.changeset;
      if (a.changes === false || !cs || !Array.isArray(cs.ops) || !cs.ops.length || !D.has('ai/write-tools')) return null;
      const steps = JSON.stringify(D.require('ai/write-tools').toWheel(cs));
      const meta = await datasets.get(datasetId);
      const key = `${datasetId}|${meta ? meta.updatedAt : ''}${datasets.waits(datasetId)}|${steps}`;
      if (kept && kept.key === key && !kept.value.missing) return kept.value;
      let value;
      try {
        if (options.preview) value = await options.preview(datasetId, steps);
        else {
          const bridge = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null;
          if (!bridge || (bridge.state !== 'ready' && bridge.state !== 'busy')) return { missing: NO_PYTHON };
          value = await D.require('data/ifc-ops').previewChangeset(datasetId, steps, { changesetId: cs.id || null });
        }
        value = { bytes: value.bytes, report: value.report || {}, steps: cs.ops.length };
      } catch (err) {
        return { missing: 'the open change set is not drawn: ' + String((err && err.message) || err).slice(0, 200) };
      }
      kept = { key, value };
      return value;
    }
    /** The created records of a candidate's report ({id, guid, ifc_class, storey, ref}). */
    const createdOf = (cand) => (cand && Array.isArray(cand.report.created) ? cand.report.created : []);
    /** The new and changed elements' STEP ids of a candidate, to mark. */
    const touchedOf = (cand) => createdOf(cand).concat(cand && Array.isArray(cand.report.changed) ? cand.report.changed : []).map((r) => Number(r && r.id)).filter(Number.isFinite);
    /** The candidate as the answer says it. */
    function changesText(cand, marked) {
      if (!cand) return { field: null, words: '' };
      if (cand.missing) return { field: { drawn: false, why: cand.missing }, words: ' Not drawn: ' + cand.missing + '.' };
      const r = cand.report;
      const n = { created: createdOf(cand).length, changed: (r.changed || []).length, deleted: (r.deleted || []).length };
      return { field: Object.assign({ drawn: true, steps: cand.steps }, n),
        words: ` With the open change set's ${cand.steps} steps: ${n.created} new, ${n.changed} changed and ${n.deleted} removed elements${marked ? `, the ${marked} new and changed drawn marked in the highlight colour` : ''}.` };
    }
    /** The meshes to draw: the candidate's, made every time from a copy of its bytes, or the dataset's. */
    const meshesFor = (datasetId, cand) => (cand && cand.bytes ? draw.meshesOf(datasetId, { bytes: cand.bytes }) : draw.meshesOf(datasetId));

    /** The STEP ids of the rows that match, as numbers. */
    async function idsWhere(datasetId, where, params) {
      const handle = await datasets.ensureOpen(datasetId);
      const r = await handle.engine.exec(`select id from data where ${where}`, params);
      return (r[0] ? r[0].values : []).map((row) => Number(row[0])).filter(Number.isFinite);
    }
    /** The storeys' names, for an answer that names a storey the model lacks. */
    async function storeyNames(datasetId) {
      const handle = await datasets.ensureOpen(datasetId);
      const r = await handle.engine.exec("select distinct vaning from data where vaning is not null and vaning != '' order by vaning");
      return (r[0] ? r[0].values : []).map((row) => String(row[0]));
    }
    /** STEP ids, GlobalIds and a candidate's refs (new-3) as STEP ids, at most MAX_IDS. */
    async function chosenIds(datasetId, list, cand = null) {
      const items = (Array.isArray(list) ? list : []).slice(0, MAX_IDS);
      const steps = items.filter((x) => Number.isInteger(x) || (typeof x === 'string' && /^\d+$/.test(x))).map(Number);
      const made = createdOf(cand).filter((r) => items.includes(r.ref) || items.includes(r.guid)).map((r) => Number(r.id));
      const guids = items.filter((x) => typeof x === 'string' && /^[0-9A-Za-z_$]{22}$/.test(x));
      return steps.concat(made, guids.length ? await idsWhere(datasetId, `guid in (${guids.map(() => '?').join(', ')})`, guids) : []);
    }
    /** The box of some elements (all without a list) in the model's own coordinates (Z up), as the 3D view's boundsIfc. */
    function extentOf(meshes, ids) {
      const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      const boxes = ids ? ids.map((id) => meshes.stats.get(id)).filter(Boolean) : [meshes.focus];
      for (const b of boxes) {
        for (let i = 0; i < 8; i++) {
          const p = draw.toIfc(meshes.coordination, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
          for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
        }
      }
      return Number.isFinite(min[0]) ? { min, max } : { min: [-1, -1, -1], max: [1, 1, 1] };
    }
    const extentText = (box) => ({ min: box.min.map(round), max: box.max.map(round) });
    /** The picture drawn and its answer: the words, the picture (base64 without the prefix) and what the agent shows the person. */
    async function shoot(datasetId, shot, answer, meshes = null) {
      const got = await draw.picture(datasetId, shot, Object.assign({ width: WIDTH, height: HEIGHT, maxBytes: MAX_BYTES }, meshes ? { meshes } : {}));
      const metres = got.view && got.view.height > 0 ? { metres_high: round(got.view.height), metres_per_pixel: Math.round(got.view.height / got.height * 10000) / 10000 } : {};
      return Object.assign(answer, { width: got.width, height: got.height }, metres, { picture: { mediaType: got.mediaType, data: got.url.split(',')[1] || '', bytes: got.bytes } });
    }
    /** The elements of a storey with geometry, a candidate's new ones too, or the answer that names the storeys. */
    async function storeyIds(datasetId, meshes, storey, cand = null) {
      const made = createdOf(cand).filter((r) => r.storey && String(r.storey).toLowerCase() === String(storey).toLowerCase()).map((r) => Number(r.id));
      const ids = (await idsWhere(datasetId, 'lower(vaning) = lower(?)', [String(storey)])).concat(made).filter((id) => meshes.byElement.has(id));
      return ids.length ? { ids } : { error: `no element with geometry on a storey named ${storey}; the storeys are ${(await storeyNames(datasetId)).join(', ') || 'none'}` };
    }

    /**
     * The storeys that are drawn with their heights (P-3043): `z`, the storey's own level, which the steps' heights count from
     * (data/storey-names floorOf), and the top and the underside of its floor slab, null where none lies near the level.
     * @param {string} datasetId @param {any} meshes @param {number[]|null} visible @param {string|null} [only] @returns {Promise<{storey: string, z: number, floor_top: number|null, floor_underside: number|null}[]>}
     */
    async function levelsOf(datasetId, meshes, visible, only = null) {
      const facts = (((await datasets.get(datasetId)) || {}).model || {}).storeys || []; const same = (/** @type {any} */ x) => String(x || '').toLowerCase(); const shown = visible ? new Set(visible) : null;
      const r = await (await datasets.ensureOpen(datasetId)).engine.exec("select id, typ, vaning from data where vaning is not null and vaning != ''"); const on = new Map();
      for (const [id, typ, storey] of r[0] ? r[0].values : []) if (meshes.byElement.has(Number(id)) && (!shown || shown.has(Number(id)))) { const k = same(storey); if (!on.has(k)) on.set(k, []); on.get(k).push([Number(id), String(typ).toUpperCase()]); }
      return facts.filter((/** @type {any} */ s) => on.has(same(s.name)) && (!only || same(s.name) === same(only))).slice(0, 40).map((/** @type {any} */ s) => {
        const mine = on.get(same(s.name)); const z = storeys.floorOf(s.frame, s.elevation, extentOf(meshes, mine.map((/** @type {any} */ x) => x[0])));
        const slabs = mine.filter((/** @type {any} */ x) => x[1] === 'IFCSLAB').map((/** @type {any} */ x) => extentOf(meshes, [x[0]])).filter((/** @type {any} */ b) => Math.abs(b.max[2] - z) <= 0.5);
        // The largest of them is the storey's floor; a landing or a step in the slab is not.
        const size = (/** @type {any} */ b) => (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]); const floor = slabs.sort((/** @type {any} */ a, /** @type {any} */ b) => size(b) - size(a))[0];
        return { storey: String(s.name), z: round(z), floor_top: floor ? round(floor.max[2]) : null, floor_underside: floor ? round(floor.min[2]) : null };
      });
    }
    /** Their heights in words. @param {{storey: string, z: number, floor_top: number|null, floor_underside: number|null}[]} levels */
    const levelsText = (levels) => (levels.length ? ` Heights: ${levels.map((x) => `${x.storey} at z ${x.z} m${x.floor_top === null ? '' : `, the top of its floor slab at ${x.floor_top} m and the underside at ${x.floor_underside} m`}`).join('; ')}. The steps' heights count from the storey's z.` : '');

    async function renderView(datasetId, a, options) {
      const cand = await candidateOf(datasetId, a, options);
      const real = cand && !cand.missing ? cand : null;
      const meshes = await meshesFor(datasetId, real);
      const drawn = (ids) => ids.filter((id) => meshes.byElement.has(id));
      let visible = null;
      if (given(a.storey)) { const got = await storeyIds(datasetId, meshes, a.storey, real); if (got.error) return got; visible = got.ids; }
      if (given(a.ifc_class)) {
        // The class with its subclasses, as query_elements takes one (P-3086).
        const schema = String((((await datasets.get(datasetId)) || {}).model || {}).schema || ''); const lint = await D.ensure(['kontrollera'], () => D.require('data/ids-lint')); const under = await lint.under(schema, a.ifc_class);
        if (under && !under.length) { const other = await lint.otherName(schema, a.ifc_class); return { error: `${a.ifc_class} is no class of ${schema}${other ? `, where it is named ${other}` : ''}` }; }
        const classes = under || [String(a.ifc_class).trim().toUpperCase()];
        const made = createdOf(real).filter((r) => classes.includes(String(r.ifc_class).toUpperCase())).map((r) => Number(r.id));
        const ids = drawn((await idsWhere(datasetId, `upper(typ) in (${classes.map(() => '?').join(', ')})`, classes)).concat(made));
        visible = visible ? visible.filter((id) => ids.includes(id)) : ids;
        if (!visible.length) return { error: `no element of class ${a.ifc_class} with geometry${given(a.storey) ? ' on storey ' + a.storey : ''}` };
      }
      const chosen = Array.isArray(a.ids) && a.ids.length ? drawn(await chosenIds(datasetId, a.ids, real)) : [];
      if (Array.isArray(a.ids) && a.ids.length && !chosen.length) return { error: 'none of the ids names an element with geometry in the model' };
      const isolate = !!a.isolate && chosen.length > 0;
      if (isolate) visible = visible ? visible.filter((id) => chosen.includes(id)) : chosen;
      if (visible && !visible.length) return { error: 'none of the chosen elements lies on that storey or is of that class' };
      // A named view, or an angle: the direction from what is shown towards the camera in the model's axes (x east, y north, z up).
      const named = VIEW_NAMES.includes(String(a.view)) ? String(a.view) : 'iso';
      let direction = draw.VIEWS[named];
      let angle = '';
      if (finite(a.azimuth) || finite(a.elevation)) {
        const az = (finite(a.azimuth) ? Number(a.azimuth) : 135) * Math.PI / 180;
        const el = Math.max(-89.5, Math.min(89.5, finite(a.elevation) ? Number(a.elevation) : 30)) * Math.PI / 180;
        direction = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
        angle = `from azimuth ${round(az * 180 / Math.PI)}° and elevation ${round(el * 180 / Math.PI)}°`;
      }
      const projection = a.projection === 'orthographic' ? 'orthographic' : 'perspective';
      const count = visible ? visible.length : meshes.byElement.size;
      const scope = isolate ? `${chosen.length} chosen elements` : [given(a.storey) ? `storey ${a.storey}` : '', given(a.ifc_class) ? `the class ${a.ifc_class}` : ''].filter(Boolean).join(', ') || 'the whole model';
      // Without ids of its own, the change set's new and changed elements are marked, of those shown.
      const touched = !chosen.length && real ? drawn(touchedOf(real)).filter((id) => !visible || visible.includes(id)) : [];
      const marks = isolate ? [] : (chosen.length ? chosen : touched);
      const changes = changesText(cand, touched.length);
      const shows = `The ${angle ? 'view ' + angle : named + ' view'} of ${scope}, ${projection}: ${count} elements drawn${chosen.length && !isolate ? `, ${chosen.length} of them marked in the highlight colour` : ''}.` + changes.words;
      return shoot(datasetId, { visible, selected: marks, frame: chosen.length || isolate ? undefined : [], direction, projection },
        Object.assign({ shows, view: angle ? null : named, projection, count, marked: marks.length, extent: extentText(extentOf(meshes, visible)) }, changes.field ? { changes: changes.field } : {}), meshes);
    }

    async function planOrSection(datasetId, a, options) {
      const cand = await candidateOf(datasetId, a, options);
      const real = cand && !cand.missing ? cand : null;
      const meshes = await meshesFor(datasetId, real);
      const kind = a.kind === 'section' || (a.kind !== 'plan' && !given(a.storey)) ? 'section' : 'plan';
      if (kind === 'plan' && !given(a.storey)) return { error: 'give storey: the storey to draw in plan; list_storeys names them' };
      let visible = null;
      if (given(a.storey)) { const got = await storeyIds(datasetId, meshes, a.storey, real); if (got.error) return got; visible = got.ids; }
      const touched = real ? touchedOf(real).filter((id) => meshes.byElement.has(id) && (!visible || visible.includes(id))) : [];
      const changes = changesText(cand, touched.length);
      const box = extentOf(meshes, visible);
      const centre = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
      const count = visible ? visible.length : meshes.byElement.size;
      const extent = extentText(box);
      if (kind === 'plan') {
        const cutHeight = finite(a.cut_height) ? Math.max(0.05, Math.min(20, Number(a.cut_height))) : 1.2;
        const said = (((await datasets.get(datasetId)) || {}).model || {}).storeys || []; const own = said.find((/** @type {any} */ s) => String(s.name).toLowerCase() === String(a.storey).toLowerCase()) || {};
        const floor = storeys.floorOf(own.frame, own.elevation, box); const z = floor + cutHeight;
        // The plane's direction points to the side cut away (BCF), here everything above the cut.
        const section = [{ location: [centre[0], centre[1], z], direction: [0, 0, 1] }];
        const levels = await levelsOf(datasetId, meshes, visible, String(a.storey));
        const shows = `The plan of storey ${a.storey}, cut ${round(cutHeight)} m above its floor (z ${round(floor)} m, cut at z ${round(z)} m), seen from above with north (the model's y axis) up, orthographic: ${count} elements of the storey; what lies above the cut is not drawn.` + levelsText(levels) + changes.words;
        return shoot(datasetId, { visible, section, projection: 'orthographic', direction: draw.VIEWS.top, selected: touched, frame: [] },
          Object.assign({ shows, kind, storey: String(a.storey), cut: { floor_z: round(floor), cut_height: round(cutHeight), z: round(z) }, levels, count, extent }, changes.field ? { changes: changes.field } : {}), meshes);
      }
      let start; let end; let along;
      const pt = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]));
      if (pt(a.start) && pt(a.end)) { start = [Number(a.start[0]), Number(a.start[1])]; end = [Number(a.end[0]), Number(a.end[1])]; along = `the line from (${start.map(round).join(', ')}) to (${end.map(round).join(', ')})`; }
      else {
        const axis = a.axis === 'y' ? 'y' : 'x';
        const at = finite(a.at) ? Number(a.at) : centre[axis === 'x' ? 1 : 0];
        start = axis === 'x' ? [box.min[0], at] : [at, box.min[1]];
        end = axis === 'x' ? [box.max[0], at] : [at, box.max[1]];
        along = axis === 'x' ? `the x axis at y = ${round(at)} m` : `the y axis at x = ${round(at)} m`;
      }
      const dx = end[0] - start[0]; const dy = end[1] - start[1]; const len = Math.hypot(dx, dy);
      if (!(len > 1e-6)) return { error: 'start and end must be two different points' };
      // The view looks to the left of the line; the side behind the viewer is cut away and the camera stands there.
      const left = [-dy / len, dx / len];
      const away = [-left[0], -left[1], 0];
      const section = [{ location: [start[0], start[1], centre[2]], direction: away }];
      const facing = Math.round(((Math.atan2(left[0], left[1]) * 180 / Math.PI) + 360) % 360);
      const levels = await levelsOf(datasetId, meshes, visible, given(a.storey) ? String(a.storey) : null);
      const shows = `A vertical section along ${along}, seen looking towards azimuth ${facing}° (0 north, 90 east), orthographic: ${count} elements${given(a.storey) ? ' of storey ' + a.storey : ''}; what lies on the viewer's side of the plane is cut away.` + levelsText(levels) + changes.words;
      return shoot(datasetId, { visible, section, projection: 'orthographic', direction: away, selected: touched, frame: [] },
        Object.assign({ shows, kind, storey: given(a.storey) ? String(a.storey) : null, cut: { start: start.map(round), end: end.map(round), looking: facing }, levels, count, extent }, changes.field ? { changes: changes.field } : {}), meshes);
    }

    /**
     * Run a picture tool. Without `options.images` (a provider that does not see pictures) the answer is NO_PICTURE as an error the
     * model can read; bad arguments are errors too, never exceptions.
     * `changeset` is the open change set, whose candidate is drawn (IB-06); `preview` stands in for data/ifc-ops in tests.
     * @param {string} datasetId @param {string} name @param {any} args @param {{images?: boolean, changeset?: any, preview?: any}} [options]
     * @returns {Promise<any>} the answer, with `picture` {mediaType, data, bytes} when one was drawn
     */
    async function call(datasetId, name, args, options = {}) {
      if (!has(name)) return { error: 'unknown tool ' + name };
      if (!options.images) return { error: NO_PICTURE };
      const a = args && typeof args === 'object' ? args : {};
      try {
        return name === 'render_view' ? await renderView(datasetId, a, options) : await planOrSection(datasetId, a, options);
      } catch (err) { return { error: String((err && err.message) || err).slice(0, 300) }; }
    }
    return { TOOLS, has, call, candidateOf, NO_PICTURE, WIDTH, HEIGHT, MAX_BYTES };
  });
})();
