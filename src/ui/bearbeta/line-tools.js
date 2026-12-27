// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Väg och spår (P-82, P-762, core 1.62.0), four of ui/bearbeta/build-tools' tools, the lines of roads for models in IFC 4.3:
 *
 * - Linje (create_alignment): points where the straight lines meet, with one radius and one transition for the curves between them, or a
 *   corner without a curve at the points chosen (P-1761, the field Möte or the space bar), with the angle shown while drawing;
 *   the line is drawn as it will be, and ui/bearbeta/line-form asks for its name, its profile and the rest. A line there is, in the
 *   file or among the steps, is changed in the same dialog. Hämta ur LandXML takes lines out of a file (ui/bearbeta/landxml-form), and
 *   Ur punkter a line out of points measured along a road or a track there is (Väg 29, ui/bearbeta/line-fit-form).
 * - Svep längs linje (create_element's shape.alignment): a rail, a kerb, a ballast bed, a pavement or a noise barrier along a line,
 *   between two clicks or all along it; a kerb and a rail also along points drawn (shape.path). A road (data/road-body) is its layers
 *   from the surface down, each a part of its own, with what a metre of them
 *   takes, and what is dug and filled along the line (data/road-masses); Forma terrängen moulds the ground
 *   after it (grade_terrain). Bredd och tvärfall efter linjens händelser makes the body follow the widths and the crossfalls that the
 *   line says (data/road-body-varying, core 1.113.0): the file has the sections it gives, not the rule.
 *   Egen profil (core 1.64.0) sweeps a profile drawn corner by corner (ui/bearbeta/profile-form), with arcs and holes and another at the end of the stretch when asked (P-2197), as the class chosen, along points in
 *   every version of IFC; along points it stops at the openings of the walls beside it when asked to, as List och sockel does (P-784).
 * - Linje i rummet (create_line, core 1.108.0): a line that tells of something, such as the way the water runs, through points each with
 *   the height the field says when it is clicked, or the terrain's; it belongs to the site or to what is marked.
 * - Inmätta punkter och ytor (create_annotation, core 1.128.0): points with their heights and names, and areas (ui/bearbeta/survey-tool).
 * - Vägmarkering (create_surface_feature, core 1.110.0): lines and areas painted on a road (ui/bearbeta/road-marking-tool).
 * - Dela vid sektion (split_along, core 1.112.0): what is swept along a line cut into stretches (ui/bearbeta/split-along-form).
 * - Slipers (array_along, core 1.115.0): a row of sleepers along a track's line (ui/bearbeta/sleeper-tool).
 * - Växel: a turnout on a straight track, with its diverging track's line, rails, frog and sleepers (ui/bearbeta/turnout-tool).
 * - Vägmärke: a sign or a street lamp with its post and foundation, placed along a line (ui/bearbeta/sign-form).
 * - Placera längs linje (place_along): the marked elements at a click on the line, the next ones at a distance from each other.
 * - Korsning: a junction or a roundabout where two lines meet (ui/bearbeta/junction-tool).
 * - Rita om efter linjen (P-2203, P-2206): what a changed line asks of the road along it, in place (ui/bearbeta/line-redraw-form).
 * - Körspår (P-1961): a vehicle driven along points drawn or along a line there is (ui/bearbeta/swept-path-form); saved as a create_element, or
 *   as the area on the ground (create_annotation).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-tools', ['ui/base', 'ui/basic', 'data/alignment', 'data/line-events', 'data/alignment-draft', 'ui/bearbeta/line-form', 'data/road-body', 'data/road-body-varying', 'data/road-masses', 'ui/bearbeta/profile-form', 'ui/bearbeta/trim-tool', 'ui/bearbeta/landxml-form', 'ui/bearbeta/mass-haul-view', 'ui/bearbeta/line-fit-form', 'ui/bearbeta/road-marking-tool', 'ui/bearbeta/sleeper-tool', 'ui/bearbeta/turnout-tool', 'ui/bearbeta/split-along-form', 'ui/bearbeta/sign-form', 'data/road-equipment', 'ui/bearbeta/junction-tool', 'data/road-redraw', 'ui/bearbeta/line-redraw-form', 'data/culvert', 'data/arc-outline', 'data/survey', 'ui/bearbeta/survey-tool'], (base, basic, alignment, lineEvents, drafts, form, road, varying, roadMasses, profileForm, trim, landxmlForm, haulView, lineFitForm, roadMarking, sleeperTool, turnoutTool, splitForm, signForm, equipment, junctionTool, redraw, redrawForm, culvert, arcOutline, survey, surveyTool) => {
    const { h, t, i18n } = base;
    const tidy = (v, n = 6) => Number(v.toFixed(n)) + 0;
    const fmt = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
    const typed = (v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
    const TYPES = Object.keys(drafts.PLAN).filter((k) => k !== 'line' && k !== 'arc');
    /**
     * What is swept: its class, its measures to begin with, how high its top lies over the line, how far to the left it lies, whether
     * there is one on each side, and whether it may follow points drawn. IFC has no kind of wall for a noise barrier (`own`: said in
     * ObjectType), and one stands on the line's height, so its top follows its height (`stands`).
     */
    const SWEPT = {
      rail: { cls: 'IfcRail', type: 'RAIL', width: 0.15, height: 0.172, top: 0, left: 0.75, both: true, points: true }, kerb: { cls: 'IfcKerb', type: null, width: 0.12, height: 0.3, top: 0.12, left: 3.5, both: true, points: true },
      ballast: { cls: 'IfcCourse', type: 'BALLASTBED', width: 3.4, height: 0.5, top: -0.35, points: false }, pavement: { cls: 'IfcCourse', type: 'PAVEMENT', width: 7, height: 0.1, top: 0, points: false },
      noise: { cls: 'IfcWall', type: 'USERDEFINED', own: true, width: 0.12, height: 2.5, top: 2.5, left: 6, stands: true, points: false },
      // Its beam alone, without posts.
      guardrail: { cls: 'IfcRailing', type: 'GUARDRAIL', width: 0.08, height: 0.31, top: 0.75, left: 3.75, both: true, points: false, posts: true },
      road: { cls: 'IfcCourse', type: 'PAVEMENT', width: 6, height: 0, top: 0, layers: true, points: false },
      // Its inside's measures, and `top` the height of its lowest point there (data/culvert).
      culvert: { cls: 'IfcPipeSegment', type: 'CULVERT', width: 1.2, height: 1.2, top: 0, hollow: true, of: 'concrete', points: false },
      own: { cls: '', type: null, width: 0, height: 0, top: 0, left: 0, points: true },
    };
    /** What a profile of one's own becomes, and the classes only IFC 4.3 has. */
    const OWN = { molding: ['IfcCovering', 'MOLDING'], beam: ['IfcBeam', null], member: ['IfcMember', null], footing: ['IfcFooting', 'STRIP_FOOTING'], railing: ['IfcRailing', null], kerb: ['IfcKerb', null], other: ['IfcBuildingElementProxy', null] };
    /** The profile across the line, its top at 0 and its middle on the line: x to the left, y up. @param {string} kind @param {number} width @param {number} height */
    function outlineOf(kind, width, height) {
      const w = width / 2; const p = (x, y) => [tidy(x), tidy(y)];
      // A ballast bed falls 1:1.5 on its sides, its width at its top.
      if (kind === 'ballast') return [p(-w - height * 1.5, -height), p(w + height * 1.5, -height), p(w, 0), p(-w, 0)];
      if (kind !== 'rail') return [p(-w, -height), p(w, -height), p(w, 0), p(-w, 0)];
      // A flat-bottomed rail: foot, web and head, in the shares of a common one.
      const side = [[1, 0], [1, 0.07], [0.11, 0.18], [0.11, 0.74], [0.48, 0.8], [0.48, 1]].map(([x, y]) => [x * w, (y - 1) * height]);
      return side.map(([x, y]) => p(x, y)).concat(side.slice().reverse().map(([x, y]) => p(-x, y)));
    }
    const fits43 = (schema) => /^IFC4X3/i.test(schema || '');

    /**
     * The lines there are: the file's and those of the steps, each with the steps that change it laid over it.
     * @param {any[]} read data/ifc-details' alignments @param {any[]} ops the steps
     * @returns {Array<{ref: any, name: string, draft: any, line: any}>} line null when its geometry cannot be computed
     */
    function linesOf(read, ops) {
      const out = read.map((a) => ({ ref: a.guid || a.id, names: [a.guid, String(a.id), a.name], name: a.name || '#' + a.id, draft: drafts.draftOf(a), whole: a, changed: false, edge: a.edge || null }));
      const KEYS = ['name', 'description', 'start', 'direction', 'horizontal', 'start_height', 'vertical', 'cant', 'rail_head_distance'];
      const over = (x, op) => { for (const k of KEYS) if (op[k] !== null && op[k] !== undefined) x.draft[k] = op[k]; if (op.name) { x.name = op.name; x.names.push(op.name); } x.changed = true; };
      for (const op of ops) {
        if (op.tool === 'create_alignment') {
          // A preview's file has the step's line already.
          if (out.some((x) => x.name === op.name)) { const had = out.find((x) => x.name === op.name); if (had && op.ref) had.names.push(op.ref); continue; }
          const x = { ref: op.ref, names: [op.ref, op.name], name: op.name, draft: { name: '', description: '', start: [0, 0], direction: 0, horizontal: [], start_height: null, vertical: [], cant: [], rail_head_distance: null, referents: [], events: [], edges: [], unknown: [], moved: false, frame: null }, whole: null, changed: true };
          over(x, op); if (op.start_station !== null && op.start_station !== undefined) x.draft.referents = [{ distance: 0, station: op.start_station }];
          out.push(x);
        } else if (op.tool === 'set_line_events') {
          const x = out.find((y) => y.names.includes(String(op.id)));
          if (!x) continue;
          for (const kind of lineEvents.KINDS) if (op[kind]) x.draft.events = (x.draft.events || []).filter((e) => e.kind !== kind).concat(op[kind].map((e) => ({ kind, distance: e.distance, side: e.side, value: e.value, transition: e.transition || null })));
          if (op.edges) x.draft.edges = op.edges.map((e) => ({ side: e.side, name: e.name || ((x.draft.edges || []).find((y) => y.side === e.side) || { name: '' }).name }));
        } else if (op.tool === 'edit_alignment' || op.tool === 'set_stationing') {
          const x = out.find((y) => y.names.includes(String(op.id)));
          if (!x) continue;
          if (op.tool === 'edit_alignment') over(x, op); else { x.draft.referents = op.referents.map((r) => Object.assign({}, r)); x.changed = true; }
        }
      }
      const lined = (x) => { try { return x.whole && !x.changed ? alignment.lineOf(x.whole) : x.draft.horizontal.length ? drafts.lineOf(x.draft) : null; } catch (_err) { return null; } };
      return out.map((x) => ({ ref: x.ref, names: x.names, name: x.name, draft: x.draft, line: lined(x), edge: x.edge || null }));
    }

    /** The rims of a surface of triangles, as rings of points: the edges that one triangle alone has. @param {{points: number[][], triangles: number[][]}} surface */
    function rimsOf(surface) {
      const p = surface.points; const next = new Map(); const ways = new Set();
      for (const t of surface.triangles) { const [a, b, c] = t; const turn = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); const s = turn > 0 ? [a, b, c] : [a, c, b]; s.forEach((v, i) => ways.add(`${v} ${s[(i + 1) % 3]}`)); }
      for (const w of ways) { const [a, b] = w.split(' '); if (!ways.has(`${b} ${a}`)) next.set(Number(a), Number(b)); }
      const out = [];
      while (next.size) { const first = next.keys().next().value; const ring = []; let at = first; while (next.has(at)) { ring.push(p[at]); const to = next.get(at); next.delete(at); at = to; } if (ring.length > 2) out.push(ring); }
      return out;
    }

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { alignment: { radius: 200, transition: '', type: 'clothoid', meet: 'curve', change: '' },
        sweep: { line: '', kind: 'rail', way: 'line', width: SWEPT.rail.width, height: SWEPT.rail.height, top: SWEPT.rail.top, left: 0.75, both: true, follow: 'profile', name: '', fall: 2.5, falls: 'both', pavement: 'FLEXIBLE', side: 1.5, varies: false, layers: Object.assign({}, road.LAYERS), as: 'molding', level: 0, leave: true, outline: /** @type {number[][]|null} */ (null), holes: /** @type {number[][][]} */ ([]), last: /** @type {{outline: number[][], holes: number[][][]}|null} */ (null), land: '', swell: 1, spacing: '4', postwidth: 0.1, deep: 1, form: 'round', wall: 0.12, endwidth: '', endheight: '', material: t('model.edit.road.material.steel') },
        spaceline: { name: '', what: '', at: 'site', height: 'level', level: 0 }, survey: surveyTool.STATE(),
        roadmark: roadMarking.STATE(), sleepers: sleeperTool.STATE(), turnout: turnoutTool.STATE(), splitalong: splitForm.STATE(), roadsign: signForm.STATE(), junction: junctionTool.STATE(), lineredraw: redrawForm.STATE(),
        along: { line: '', at: '', spacing: '', left: 0, up: 0, rotation: 0, follow: 'plan' }, swept: { line: '', radius: 15 } };
      let read = /** @type {any[]} */ ([]); let known = ''; let failed = false; let from = /** @type {number|null} */ (null); let marked = /** @type {any[]} */ ([]);
      let made = /** @type {{key: string, list: any[]}} */ ({ key: '', list: [] });
      const schema = () => (kit.options.schema ? kit.options.schema() || '' : '');
      const ops = () => { const got = kit.options.ops ? kit.options.ops() || [] : []; return D.has('ai/many-steps') ? D.require('ai/many-steps').each(got) : got; };
      /** Reads the file's lines once for each file. */
      function load() {
        const src = kit.options.alignments ? kit.options.alignments() : null; const key = src ? src.key : '-';
        if (key === known) return;
        known = key; read = []; failed = false;
        if (!src) return;
        void (async () => {
          try { const got = await src.read(); if (known !== key) return; read = got; } catch (err) { if (known !== key) return; D.log('line-tools', err); failed = true; s.error = String((err && err.message) || err); }
          kit.render();
        })();
      }
      /** When the file's lines could not be read, a button that reads them once more. */
      const again = () => (failed ? basic.button({ label: t('model.edit.alignment.again'), icon: 'refresh-cw', size: 'sm', title: t('model.edit.alignment.again.tip'), 'data-model-tools-build': `${s.tool}.again`, onClick: () => { s.error = ''; known = ''; kit.render(); } }) : null);
      function lines() {
        load(); const steps = ops().filter((op) => /alignment$|^set_stationing$|^set_line_events$/.test(op.tool)); const key = `${known}|${read.length}|${JSON.stringify(steps)}`;
        if (made.key !== key) made = { key, list: linesOf(read, steps) };
        return made.list;
      }
      const lineNow = (o) => { const list = lines().filter((x) => x.line); return list.find((x) => String(x.ref) === String(o.line)) || list[0] || null; };
      /** The points of a stretch of a line, close enough for a curve, and where its segments meet, so that a corner is not cut. */
      function stretch(line, a, b) { const step = Math.max(0.1, (b - a) / 200); const far = line.plan.map((g) => g.from).filter((d) => d > a && d < b); for (let d = a; d < b; d += step) far.push(d); far.sort((x, y) => x - y); return far.filter((d, i) => !i || d - far[i - 1] > 1e-6).concat(b).map((d) => line.at(d)); }
      /** The band from `low` to `high` to the left of points along a line, as a ring. @param {any[]} pts @param {number} low @param {number} high @param {(p: any) => number[]} put */
      function strip(pts, low, high, put) {
        const side = (k) => pts.map((p, i) => { const f = pts[Math.max(0, i - 1)]; const g = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(g.x - f.x, g.y - f.y) || 1; return put(Object.assign({}, p, { x: p.x - (g.y - f.y) / l * k, y: p.y + (g.x - f.x) / l * k })); });
        return side(high).concat(side(low).reverse());
      }
      /** The band that a body with sections of its own covers, as a ring in the model's coordinates. @param {any} line @param {any[]} sections @param {number} middle */
      function band(line, sections, middle) {
        const reach = sections.map((/** @type {any} */ y) => { const xs = y.outline.map((/** @type {number[]} */ q) => Number(q[0])); return { d: y.distance, low: Math.min(...xs), high: Math.max(...xs) }; });
        const last = reach.length - 1; const far = stretch(line, reach[0].d, reach[last].d).map((p) => p.distance).concat(reach.map((y) => y.d)).filter((d) => Number.isFinite(d)).sort((a, b) => a - b).filter((d, i, all) => !i || d - all[i - 1] > 1e-6);
        const side = (/** @type {'low'|'high'} */ key) => far.map((d) => {
          const i = Math.max(1, reach.findIndex((y) => y.d >= d)); const [a, b] = [reach[i - 1], reach[i]]; const w = middle + a[key] + (b[key] - a[key]) * Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d)));
          const p = line.at(d); return [p.x - Math.sin(p.heading) * w, p.y + Math.cos(p.heading) * w];
        });
        return side('high').concat(side('low').reverse());
      }
      /**
       * What a step of a line draws in the plan before the core previews it: the line itself, and what is swept along one as the band
       * it covers between its distances. Null for every other step. @param {any} op @param {(p: number[]) => number[]} plane a point of
       * the project in the plan
       */
      function draftOf(op, plane) {
        if (op && op.tool === 'create_surface_feature') return D.require('data/road-marking').edgesOf(op.faces).slice(0, 300).map((f) => ({ outline: f.map((p) => plane(p).slice(0, 2)), site: true, ref: op.ref || null }));
        if (op && /^(create|edit)_surface_layer$/.test(op.tool)) return rimsOf(op.surface).map((ring) => ({ outline: ring.map((p) => plane(p).slice(0, 2)), site: true, ref: op.ref || null }));
        if (op && op.tool === 'array_along') { const x = lines().find((y) => y.names.includes(String(op.alignment))); return x && x.line ? sleeperTool.rowOf(op, ops(), x.line).map((ring) => ({ outline: ring.map((p) => plane([p[0], p[1], 0]).slice(0, 2)), site: true, ref: null })) : []; }
        if (op && op.tool === 'create_annotation') return surveyTool.draftOf(op, plane);
        if (op && op.tool === 'create_line') return [{ line: op.points.map((p) => plane(p).slice(0, 2)), site: true, ref: op.ref || null }];
        const along = op && op.shape && op.shape.alignment; const own = op && op.tool === 'create_alignment';
        if (!along && !own) return null;
        const id = String(own ? op.ref : along.id); const x = lines().find((y) => String(y.ref) === id || y.name === id);
        if (!x || !x.line) return [];
        const a = own || along.from === null || along.from === undefined ? 0 : along.from; const b = own || along.to === null || along.to === undefined ? x.line.length : along.to;
        if (!own && along.sections) return [{ outline: band(x.line, along.sections, Number(along.offset_lateral) || 0).map((p) => plane([p[0], p[1], 0]).slice(0, 2)), site: true, ref: op.ref || null }];
        const pts = stretch(x.line, a, b);
        if (own) return [{ line: pts.map((p) => plane([p.x, p.y, 0]).slice(0, 2)), site: true, ref: op.ref || null }];
        const across = (op.shape.outline || []).map((p) => Number(p[0])).filter(Number.isFinite); const half = (Number(op.shape.x) || 2 * Number(op.shape.radius) || 0.1) / 2;
        const middle = Number(along.offset_lateral) || 0;
        return [{ outline: strip(pts, middle + (across.length ? Math.min(...across) : -half), middle + (across.length ? Math.max(...across) : half), (p) => plane([p.x, p.y, 0]).slice(0, 2)), site: true, ref: op.ref || null }];
      }
      const flat = (p) => kit.fromModel([p.x, p.y, p.flat || 0]).slice(0, 2);
      const world = (q) => kit.toModel([q[0], q[1], 0]).slice(0, 2).map((v) => tidy(v));
      const same = (a, b) => !!a && a[0] === b[0] && a[1] === b[1];
      /** A place on a line at its own height, or in the storey's plane for a line without a profile: in 3D the sketch lies on the line. */
      const rise = (p) => flat(p).concat(Number.isFinite(p.z) ? kit.fromModel([p.x, p.y, p.z])[2] || 0 : 0);
      const curve = (line, a = 0, b = line.length) => stretch(line, a, b).map(rise);
      /** The road's edges that are lines of their own, at their own height. @param {any} x one of `lines` */
      const edgesOf = (x) => (x.draft.edges || []).map((e) => lineEvents.edgeOf(x.line, x.draft.events || [], e.side, Math.max(0.5, x.line.length / 200))).filter(Boolean).map((pts) => ({ pts: pts.map(rise), high: true }));
      const attr = (key, more) => Object.assign({ title: t(`model.edit.${s.tool}.${key}.tip`), 'data-model-tools-build': `${s.tool}.${key}` }, more || {});
      const label = (key) => t(`model.edit.${s.tool}.${key}`);
      const num = (key, more, zero, then, as = key) => kit.num(label(as), st[s.tool][key], Object.assign(attr(as, more), { 'data-model-tools-build': `${s.tool}.${key}` }), (v) => { if (then) then(v, st[s.tool][key]); st[s.tool][key] = v; kit.render(); }, zero);
      const free = (key) => kit.optionalNumber(label(key), st[s.tool], key, attr(key));
      const choose = (key, list, say, then) => basic.select(label(key), list.map((v) => ({ value: v, label: say ? say(v) : t(`model.edit.${s.tool}.${key}.${v}`) })), st[s.tool][key], (v) => { st[s.tool][key] = v; if (then) then(v); s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const note = (key, text) => h('span', { class: 'dm-help dm-xs', 'data-model-tools-build': `${s.tool}.${key}`, text });
      const old = () => (fits43(schema()) ? null : [note('schema', t('model.edit.alignment.schema', { schema: schema() || 'IFC4' }))]);
      const barred = () => (fits43(schema()) ? '' : t('model.edit.alignment.schema', { schema: schema() || 'IFC4' }));
      const blocked = () => { if (fits43(schema())) return false; s.error = t('model.edit.alignment.schema', { schema: schema() || 'IFC4' }); return true; };
      const pickLine = () => { const list = lines().filter((x) => x.line); const o = st[s.tool]; const now = lineNow(o); if (now) o.line = String(now.ref); return list.length ? choose('line', list.map((x) => String(x.ref)), (v) => (list.find((x) => String(x.ref) === v) || { name: v }).name) : again() || note('none', t('model.edit.alignment.none')); };
      /** A step of the dialog's: its error is said there, in the app's words. */
      const said = (tool, args) => { s.error = ''; const ok = kit.add(tool, args); const error = ok ? '' : s.error; s.error = ''; return error ? { error } : {}; };

      /** The model's place on the map: a step's when one gives it, else the file's (data/georef placementOf). */
      async function mapPlace() {
        const site = ops().filter((op) => op.tool === 'set_site' && op.crs).pop();
        if (site) return { eastings: Number(site.eastings), northings: Number(site.northings), height: Number(site.elevation) || 0, rotation: Number(site.rotation) || 0, scale: 1, crs: site.crs, vertical: site.vertical_datum || '' };
        return kit.options.mapPlace ? kit.options.mapPlace() : null;
      }
      /** Hämta ur LandXML: the file's lines as steps, all of them or none. @param {File} file */
      async function fromLandxml(file) {
        s.error = '';
        try {
          await landxmlForm.open(file, { place: await mapPlace(), had: lines(), extent: kit.options.extent ? kit.options.extent() : null, save: (steps) => { s.error = ''; const ok = kit.addAll(steps); const error = ok ? '' : s.error; s.error = ''; return error; } });
        } catch (err) { D.log('line-tools', 'landxml', err); s.error = String((err && err.message) || err); }
        kit.render();
      }
      function landxmlButton() {
        const input = /** @type {any} */ (h('input', { type: 'file', accept: '.xml,.landxml', hidden: '', 'aria-hidden': 'true', tabindex: '-1', 'data-landxml-input': '' }));
        input.addEventListener('change', () => { const file = input.files && input.files[0]; input.value = ''; if (file) void fromLandxml(file); });
        return h('div', null, input, basic.button({ label: label('landxml'), icon: 'upload', size: 'sm', title: t('model.edit.alignment.landxml.tip'), 'data-model-tools-build': 'alignment.landxml', onClick: () => { if (!blocked()) input.click(); else kit.render(); } }));
      }

      // ---- Linje ----
      const corners = new WeakSet(); // the points of the chain that are corners without a curve
      const planOf = (pts, to = null) => { const o = st.alignment; return drafts.planOf(to ? pts.map(to) : pts, { radius: o.radius, transition: typed(o.transition) || 0, type: o.type, corners: pts.map((p) => corners.has(p)) }); };
      /** Curve or corner, for the point placed last and those after it: its turn is the one that is seen while the next is drawn. */
      const meeting = () => { const last = s.chain[s.chain.length - 1]; if (last) corners[st.alignment.meet === 'corner' ? 'add' : 'delete'](last); };
      /** The turn at the last point where two lines meet, in words. @param {number[][]} pts */
      const turned = (pts) => {
        if (pts.length < 3) return ''; const [a, b, c] = pts.slice(-3); const v = Math.round(drafts.turnAt(a, b, c) * 10) / 10; if (!v) return '';
        return t(`model.edit.alignment.${corners.has(b) ? 'corner' : 'turned'}.${v > 0 ? 'left' : 'right'}`, { angle: i18n.formatNumber(Math.abs(v)) });
      };
      /** The dialog of a new line, whose plan is given. @param {{start: number[], direction: number, horizontal: any[]}} plan @param {any[]} [points] what it was fitted to */
      function asked(plan, points) {
        const names = lines().map((x) => x.name); let k = names.length + 1; while (names.includes(t('model.edit.alignment.name', { n: k }))) k++;
        return form.open({ fresh: true, points, draft: Object.assign({ name: t('model.edit.alignment.name', { n: k }) }, plan), save: (got) => {
          const none = { description: null, start_height: null, vertical: null, cant: null, rail_head_distance: null, start_station: null };
          return said('create_alignment', Object.assign(none, got.line)).error || '';
        } });
      }
      let fitting = false;
      /** Ur punkter: a line fitted to a table's points, and then its dialog. */
      async function fromPoints() {
        s.error = ''; const tables = lineFitForm.tables(kit.options.datasets ? kit.options.datasets() || [] : []);
        if (blocked() || fitting) { kit.render(); return; }
        if (!tables.length) { s.error = t('linefit.notable'); kit.render(); return; }
        fitting = true; kit.render();
        try {
          const underlay = await D.ensure(['kontrollera'], () => D.require('data/plan-underlay'));
          const got = await lineFitForm.open({ tables, place: kit.options.placement ? await kit.options.placement() : null, underlay, extent: kit.options.extent ? kit.options.extent() : null, saveTable: kit.options.saveTable });
          if (got) await asked(got.draft, got.points);
        } catch (err) { D.log('line-tools', 'points', err); s.error = String((err && err.message) || err); } finally { fitting = false; kit.render(); }
      }
      const pointsButton = () => basic.button({ label: label('points'), icon: 'spline', size: 'sm', disabled: fitting ? '' : null, title: t('model.edit.alignment.points.tip'), 'data-model-tools-build': 'alignment.points', onClick: () => { void fromPoints(); } });
      const draw = {
        place(q) { if (blocked()) return; const last = s.chain[s.chain.length - 1]; if (same(last, q)) { void draw.end(); return; } s.chain.push([q[0], q[1]]); meeting(); },
        /** The space bar changes between curve and corner. @param {KeyboardEvent} ev */
        key(ev) { if (ev.key !== ' ' || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || !fits43(schema())) return false; if (!ev.repeat) { const o = st.alignment; o.meet = o.meet === 'corner' ? 'curve' : 'corner'; meeting(); s.error = ''; } return true; },
        /** The line of the points, given to the dialog; cancelled, the points stay. */
        async end() {
          if (s.chain.length < 2 || blocked()) return;
          let plan = null;
          try { plan = planOf(s.chain, world); } catch (err) { s.error = err && err.key ? t('line.err.' + err.key, { n: err.at }) : String((err && err.message) || err); return; }
          const done = await asked(plan);
          if (done) { s.drawn.push(...s.chain); s.chain = []; }
          kit.render();
        },
        sketch() {
          const out = lines().filter((x) => x.line).flatMap((x) => [{ pts: curve(x.line), high: true }].concat(edgesOf(x))); const pts = s.chain.concat(s.hover && s.chain.length && !same(s.chain[s.chain.length - 1], s.hover) ? [[s.hover[0], s.hover[1]]] : []);
          if (pts.length < 2) return out;
          let shown = /** @type {any} */ ({ pts: [pts[0], pts[0]], at: pts[pts.length - 1] });
          try { const line = drafts.lineOf(planOf(pts)); shown = { pts: line.points(Math.max(0.5, line.length / 200)).map((p) => [p.x, p.y]), at: pts[pts.length - 1], label: [`${fmt(line.length)} m`, turned(pts)].filter(Boolean).join(', ') }; } catch (err) { shown.label = err && err.key ? t('line.err.' + err.key, { n: err.at }) : ''; }
          return [shown].concat(out);
        },
        fields() {
          const list = lines().filter((x) => !x.edge); const o = st.alignment;
          if (!list.some((x) => String(x.ref) === o.change)) o.change = list.length ? String(list[0].ref) : '';
          return old() || [choose('meet', ['curve', 'corner'], null, meeting), num('radius', { step: '10' }), free('transition'), choose('type', TYPES, (v) => t('line.type.' + v)), again(),
            list.length ? choose('change', list.map((x) => String(x.ref)), (v) => (list.find((x) => String(x.ref) === v) || { name: v }).name) : null,
            list.length ? basic.button({ label: label('edit'), icon: 'pencil', size: 'sm', title: t('model.edit.alignment.edit.tip'), 'data-model-tools-build': 'alignment.edit', onClick: () => { const x = lines().find((y) => String(y.ref) === o.change); if (x) void form.edit(x, said).then(() => kit.render()); } }) : null, landxmlButton(), pointsButton(), ...lineredraw.beside()].filter(Boolean);
        },
        step: () => (s.chain.length >= 2 ? 'model.edit.alignment.end' : s.chain.length ? 'model.edit.alignment.next' : 'model.edit.alignment.first'),
        choices: (say) => (st.alignment.meet === 'corner' ? [t('model.edit.alignment.meet.corner')] : [say('model.edit.alignment.radius', st.alignment.radius)]),
      };

      // ---- Svep längs linje ----
      /** Without lines, before IFC 4.3, there is only a profile of one's own along points. */
      const drawnPoints = () => { const o = st.sweep; if (!fits43(schema())) Object.assign(o, { kind: 'own', way: 'points' }); return o.way === 'points' && SWEPT[o.kind].points; };
      const own = () => st.sweep.kind === 'own';
      /** The class and the type of what is swept; IFC2X3 has no moulding, so it is said in ObjectType. */
      function classOf() {
        const o = st.sweep; const k = SWEPT[o.kind];
        if (!own()) return { ifc_class: k.cls, predefined_type: k.type, object_type: k.own ? t('model.edit.sweep.kind.' + o.kind) : null };
        const [cls, type] = OWN[o.as]; const old2 = /^IFC2X3/i.test(schema()) && type === 'MOLDING';
        return { ifc_class: cls, predefined_type: old2 ? 'USERDEFINED' : type, object_type: old2 ? t('model.edit.sweep.as.molding') : null };
      }
      /** A culvert's sections between two distances; none when a measure is missing. @param {number} a @param {number} b */
      const hollow = (a, b) => { const o = st.sweep; return culvert.sectionsOf({ form: o.form, width: o.width, height: o.height, wall: o.wall, level: o.top, endwidth: typed(o.endwidth), endheight: typed(o.endheight), from: a, to: b }); };
      const undrawn = () => { if (!own() || st.sweep.outline) return false; s.error = t('model.edit.sweep.noprofile'); return true; };
      /** Whether a profile of one's own goes along the line as sections: with holes, or as another at the end. */
      const sectioned = () => own() && !drawnPoints() && (st.sweep.holes.length > 0 || !!st.sweep.last);
      const sectionsOwn = (/** @type {number} */ a, /** @type {number} */ b) => { const { outline, holes, last } = st.sweep; return [{ distance: a, outline, holes }, Object.assign({ distance: b }, last || { outline, holes })]; };
      async function drawProfile() {
        const o = st.sweep; const got = await profileForm.open({ outline: o.outline, holes: o.holes });
        // The profile at the end goes with the first: another number of corners there leaves none.
        if (got) { const lost = o.last && !profileForm.alike(got, o.last); Object.assign(o, got, lost ? { last: null } : {}); if (sectioned()) o.follow = 'profile'; s.error = lost ? t('model.edit.sweep.last.lost') : ''; }
        kit.render();
      }
      async function drawLast() {
        const o = st.sweep; const first = { outline: o.outline, holes: o.holes }; const got = await profileForm.open(o.last || first, first);
        if (got) { o.last = JSON.stringify(got) === JSON.stringify(first) ? null : got; if (sectioned()) o.follow = 'profile'; s.error = ''; } kit.render();
      }
      const swept = (shape, place) => { const o = st.sweep; return { storey: place, ...classOf(), type: null, name: o.name.trim() || null, at: null, z: null, rotation: null, shape, stair: null, part_of: null, host: null }; };
      /** The plan and the steps a profile of one's own goes by when openings are to be left free; null otherwise. */
      function beside() {
        const o = st.sweep;
        if (!own() || !o.leave || !o.outline || !kit.options.planOf || !kit.storey || !kit.storey()) return null;
        const plan = kit.options.planOf(kit.keyOf(kit.storey())); const ops = D.require('ai/many-steps').each((kit.options.pending || kit.options.ops || (() => []))());
        return { here: plan && kit.inPlane ? kit.inPlane(plan) : plan, ops, types: kit.options.types ? kit.options.types() : [] };
      }
      /** A line with the curves of the walls beside it in it; null when it is straight. @param {number[][]} line @param {any} got `beside`'s */
      const curved = (line, got) => (got ? trim.route(line, false, trim.facesOf(got.here, got.ops, kit.storeyArg(), got.types)) : null);
      /**
       * The points of a profile of one's own in pieces, when openings are to be left free: along the curve of a curved wall between two
       * points on its side, and broken at the openings its height meets, in the walls on either side of it (trim-tool).
       * @param {number[][]} line the first point again last when closed
       * @returns {number[][][]|{error: string}}
       */
      function piecesOf(line) {
        const o = st.sweep; const got = beside(); const way = curved(line, got) || line;
        if (!got) return [line];
        const { here, ops, types } = got; const y = arcOutline.chords(o.outline).map((p) => p[1]); const z = o.level + Math.min(...y);
        const openings = trim.openingsOf(here, ops, { z, height: o.level + Math.max(...y) - z }, kit.storeyArg(), types);
        return openings.length ? trim.paths(way, { side: 'left', width: 0, both: true }, openings) : [way];
      }
      const NOTHING = { profile: 'polygon', x: null, y: null, radius: null, outline: null, depth: null, along: 'z' };
      /** Whether the road follows the widths and crossfalls of the line chosen (core 1.113.0). */
      const varies = () => { const o = st.sweep; const x = SWEPT[o.kind].layers && o.varies ? lineNow(o) : null; return x && varying.has(x.draft.events) ? x : null; };
      let bodies = /** @type {any} */ ({ key: '', got: null });
      /** The body that changes along the line between two distances, or all along it. @param {any} x one of `lines` @param {number|null} a @param {number|null} b */
      function varyingBody(x, a = null, b = null) {
        const o = st.sweep; const how = { width: o.width, layers: o.layers, fall: o.fall / 100, way: o.falls, side: o.side, from: a === null ? 0 : a, to: b === null ? x.line.length : b };
        const key = JSON.stringify([x.draft.events, how]);
        if (bodies.key !== key) bodies = { key, got: varying.layersOf(x.draft.events, how) };
        return bodies.got;
      }
      const body = () => { const o = st.sweep; const x = varies(); if (x) return varyingBody(x).layers.map((/** @type {any} */ y) => ({ layer: y.layer, outline: y.sections.flatMap((/** @type {any} */ z) => z.outline), area: y.volume / x.line.length })); return road.layersOf({ width: o.width, layers: o.layers, fall: o.fall / 100, way: o.falls, side: o.side }); };
      let masses = /** @type {any} */ ({ key: '', busy: false, got: null, name: '' });
      /** How far to the line's left the parts lie: one, or one on each side. */
      const lefts = () => { const o = st.sweep; if (varies()) return [0]; return o.both && o.left ? [o.left, -o.left] : [o.left]; };
      /** The terrains there are to form: the model's and the steps' own. */
      const lands = () => (kit.options.terrains ? kit.options.terrains() || [] : []).map((x) => ({ id: String(x.id), ref: x.id, name: x.name || `#${x.id}` }))
        .concat(ops().filter((op) => op.tool === 'create_terrain' && op.ref).map((op) => ({ id: op.ref, ref: op.ref, name: op.name || op.ref })));
      /** Forma terrängen: the ground under the road's lowest layer, with its sides' slope to the ground beside it, along the whole line (grade_terrain). @param {any[]} layers */
      function gradeFields(layers) {
        const o = st.sweep; const x = lineNow(o); const list = lands();
        if (!x || !list.length) return [];
        if (!list.some((y) => y.id === o.land)) o.land = '';
        /** The terrain chosen, else the one that lies under the line's middle: the model's other ground, such as a lawn, is no terrain. */
        const landOf = async () => {
          const chosen = list.find((y) => y.id === o.land) || (list.length === 1 ? list[0] : null); const ground = chosen || !kit.options.ground ? null : kit.options.ground();
          if (!ground) return chosen || list[list.length - 1];
          const p = x.line.at(x.line.length / 2); const under = (await ground.read()).find((y) => roadMasses.groundOf([y])(p.x, p.y) !== null);
          return (under && list.find((y) => y.id === String(under.id))) || list.find((y) => /^new-/.test(y.id)) || list[0];
        };
        const go = async () => {
          s.error = '';
          if (blocked()) { kit.render(); return; }
          if (!x.line.profile.length) s.error = t('core.err.line.flat', { name: x.name });
          else if (!(o.side >= 0.1)) s.error = t('model.edit.sweep.grade.side');
          else {
            const follows = varies(); const under = roadMasses.undersideOf(layers);
            const land = await landOf();
            kit.addAll(lefts().map((left) => ({ tool: 'grade_terrain', args: { id: land.ref, alignment: x.ref, ...(follows ? { section: null, sections: redraw.groundOf(varyingBody(follows).layers, left || 0, o.top || 0) } : { section: under.map((p) => [tidy(p[0] + (left || 0), 6), tidy(p[1] + (o.top || 0), 6)]) }), slope: tidy(1 / o.side, 6) } })));
          }
          kit.render();
        };
        return [list.length > 1 ? choose('land', [''].concat(list.map((y) => y.id)), (v) => (list.find((y) => y.id === v) || { name: t('model.edit.sweep.land.auto') }).name) : null,
          basic.button({ label: t('model.edit.sweep.grade'), icon: 'check', size: 'sm', title: t('model.edit.sweep.grade.tip'), 'data-model-tools-build': 'sweep.grade', onClick: () => { go().catch((err) => { s.error = String((err && err.message) || err); kit.render(); }); } })];
      }
      /** What the road takes to dig and to fill along the whole line, reckoned when asked for, and its sections as a table. @param {any[]} layers */
      function massFields(layers) {
        const o = st.sweep; const x = lineNow(o); const ground = kit.options.ground();
        if (!x || !ground) return [];
        const key = JSON.stringify([ground.key, x.ref, x.draft, layers, o.side, lefts(), o.top]); const layersAt = varies() ? varyingBody(x).at : undefined;
        const m3 = (v) => i18n.formatNumber(v, { maximumFractionDigits: v < 100 ? 1 : 0 });
        const count = async () => {
          const mine = masses = { key, busy: true, got: null, name: x.name }; s.error = ''; kit.render();
          try {
            const terrains = await ground.read();
            if (!terrains.length) throw new Error(t('model.edit.sweep.masses.none'));
            const land = roadMasses.groundOf(terrains); const [one, two] = lefts();
            mine.got = await roadMasses.massesOf(x.line, land, { layers, side: o.side, left: one, top: o.top, layersAt });
            if (two !== undefined) mine.got = roadMasses.sumOf(mine.got, await roadMasses.massesOf(x.line, land, { layers, side: o.side, left: two, top: o.top }));
          } catch (err) { if (masses === mine) s.error = String((err && err.message) || err); }
          mine.busy = false; if (masses === mine) kit.render();
        };
        const now = masses.key === key ? masses : { busy: false, got: null }; const g = now.got;
        return [basic.button({ label: t('model.edit.sweep.masses'), icon: 'activity', size: 'sm', title: t('model.edit.sweep.masses.tip'), disabled: now.busy ? '' : null, 'data-model-tools-build': 'sweep.masses', onClick: () => { void count(); } }),
          g ? note('masses.sum', [g.known ? t('model.edit.sweep.masses.sum', { cut: m3(g.cut), fill: m3(g.fill) }) : '', g.known < g.length - 0.01 ? t('model.edit.sweep.masses.part', { n: fmt(g.length - g.known) }) : ''].filter(Boolean).join(' ')) : null,
          g && g.known && kit.options.saveTable ? basic.button({ label: t('model.edit.sweep.masses.save'), icon: 'table', size: 'sm', title: t('model.edit.sweep.masses.save.tip'), 'data-model-tools-build': 'sweep.masses.save', onClick: () => { void kit.options.saveTable({ name: t('model.edit.sweep.masses.name', { line: x.name }), columns: roadMasses.COLUMNS.map((c) => ({ name: t('model.edit.sweep.masses.col.' + c.key), type: c.type })), rows: roadMasses.rowsOf(g, (v) => alignment.stationText(v, (w) => fmt(w))) }); } }) : null,
          ...(g && g.known ? [num('swell', { step: '0.05', min: '0' }, true), ...haulView.fields({ got: g, factor: o.swell, line: x, save: kit.options.saveChart, attr: (name) => ({ 'data-model-tools-build': name }) })] : [])];
      }
      /** Why no body follows the line. @param {{error: string, distance: number|null}} got */
      const varyingError = (got) => t('model.edit.sweep.varies.' + got.error, { d: got.distance === null ? '' : fmt(got.distance), n: varying.MOST });
      /** A road's layers, its fall and its sides, and what a metre of it takes. */
      function roadFields() {
        const o = st.sweep; const got = body(); const x = lineNow(o); const follows = varies(); const all = follows ? varyingBody(follows) : null;
        const said = got.map((y) => t('model.edit.sweep.volume', { name: label('layer.' + y.layer), v: fmt(follows ? y.area * follows.line.length : y.area) })).join(', ');
        return [x && varying.has(x.draft.events) ? toggle('varies') : null, follows ? note('varies.about', t('model.edit.sweep.varies.about')) : null, ...Object.keys(road.LAYERS).map((key) => kit.num(label('layer.' + key + '.m'), o.layers[key], attr('layer', { step: '0.01', 'data-model-tools-build': 'sweep.layer.' + key }), (v) => { o.layers[key] = v; kit.render(); }, true)),
          choose('falls', road.FALLS), o.falls === 'none' ? null : num('fall', { step: '0.5' }, true), num('side', { step: '0.5' }, true), choose('pavement', ['FLEXIBLE', 'RIGID', 'NOTDEFINED']),
          note('volumes', got.length ? t(follows ? 'model.edit.sweep.varies.volumes' : 'model.edit.sweep.volumes', { list: said }) : all && all.error ? varyingError(all) : t('model.edit.sweep.nolayers')),
          ...(got.length && kit.options.ground ? massFields(got) : []), ...(got.length ? gradeFields(got) : [])];
      }
      /**
       * A layer's material after its elements, and how it looks in 3D, so that the road is not of the ground's colour (P-833); a
       * material the model or a step has keeps its own look. @param {string} layer @param {(refs: any[]) => any[]} ids of the refs the steps answered with
       */
      function materialSteps(layer, ids) {
        const material = t('model.edit.sweep.material.' + layer); const { colour, category } = road.MATERIALS[layer];
        const has = (kit.options.materials ? kit.options.materials() : []).includes(material) || (kit.options.ops ? kit.options.ops() || [] : []).some((op) => op.tool === 'set_material_style' && op.material === material);
        return [{ tool: 'assign', args: (refs) => ({ ids: ids(refs), storey: null, material, category }) }].concat(has ? [] : /** @type {any} */ ([{ tool: 'set_material_style', args: { material, surface: { colour } } }]));
      }
      /**
       * What gives a part of the road's equipment its material (P-2189): the one named, with a look and a category of its own while it is the one proposed.
       * @param {string} given @param {'steel'|'aluminium'|'concrete'} kind the one proposed @param {(refs: any[]) => any[]} ids @param {Set<string>} [styled] those the same steps give a look already
       */
      function materialGiven(given, kind, ids, styled = new Set()) {
        const material = given.trim(); if (!material) return [];
        const look = material === t('model.edit.road.material.' + kind) ? equipment.MATERIALS[kind] : null; const has = !look || styled.has(material) || (kit.options.materials ? kit.options.materials() : []).includes(material) || ops().some((op) => op.tool === 'set_material_style' && op.material === material);
        if (look) styled.add(material);
        return [{ tool: 'assign', args: (refs) => ({ ids: ids(refs), storey: null, material, category: look ? look.category : null }) }].concat(has ? [] : /** @type {any} */ ([{ tool: 'set_material_style', args: { material, surface: { colour: look.colour } } }]));
      }
      const PROPOSED = new Set(['steel', 'aluminium', 'concrete'].map((k) => t('model.edit.road.material.' + k)));
      /** The posts of what is swept: those that are asked for, null without any. */
      const posted = () => (SWEPT[st.sweep.kind].posts && typed(st.sweep.spacing) !== null ? Number(typed(st.sweep.spacing)) : null);
      /** A guardrail with its posts along a stretch of the line, on each side it goes. @param {any} x one of `lines` @param {number|null} a @param {number|null} b */
      function guardrail(x, a, b) {
        const o = st.sweep; const from2 = a === null ? 0 : a; const spacing = posted(); const long = 0.05; const heading = (/** @type {number} */ d) => x.line.at(d).heading;
        const sides = lefts().map((side) => ({ side, wholes: equipment.wholesOf(from2, b === null ? x.line.length : b, spacing, equipment.standsAt(side, o.width / 2, o.postwidth), heading) }));
        if (sides.some((y) => !y.wholes) || sides.reduce((n, y) => n + y.wholes.reduce((/** @type {number} */ m, /** @type {any} */ w) => m + w.count, 0), 0) > equipment.POSTS) { s.error = t('model.edit.sweep.posts.wrong', { n: i18n.formatNumber(equipment.POSTS) }); return; }
        if (!(o.postwidth > 0) || !(o.top + o.deep > 0)) { s.error = t('model.edit.roadsign.wrong.size'); return; }
        const styled = new Set(); const name = o.name.trim() || t('model.edit.sweep.kind.guardrail'); const post = t('model.edit.sweep.posts.post'); const mm = (/** @type {number} */ v) => i18n.formatNumber(Math.round(v * 1000), { useGrouping: false });
        // The type's name tells its measures and its material, so that one of that name is a post alike (P-2225).
        const kind = [post, `${mm(long)} × ${mm(o.postwidth)} × ${mm(o.top + o.deep)} mm`, o.material.trim()].filter(Boolean).join(', '); const alike = (/** @type {any} */ n) => String(n || '').trim().toLowerCase() === kind.toLowerCase();
        const own = ops().find((op) => op.tool === 'define_type_from_element' && alike(op.name)); const there = (kit.options.types ? kit.options.types() || [] : []).find((/** @type {any} */ y) => y && y.kind === 'member' && alike(y.name)); const type = own ? own.ref : there ? there.ref : null;
        const rail = (/** @type {number} */ p, /** @type {number} */ q, /** @type {number} */ side) => Object.assign(swept(Object.assign({}, NOTHING, { outline: outlineOf(o.kind, o.width, o.height), along: null, alignment: { id: x.ref, from: p, to: q, offset_lateral: side || null, offset_vertical: o.top || null, follow: o.follow } }), kit.storeyArg()), { name: `${name}, ${t('model.edit.sweep.posts.rail')}` });
        if (kit.addAll(equipment.guardrail({ sides, rail, type, spacing, across: o.postwidth, long, half: o.width / 2, top: o.top, deep: o.deep, line: x.ref, storey: kit.storeyArg(), at: flat(x.line.at(from2)).map((v) => tidy(v)),
          names: { post, type: kind, whole: name }, material: (ids) => materialGiven(o.material, 'steel', ids, styled) }))) from = null;
      }
      /**
       * The road's layers made one pavement on each side (create_pavement, core 1.111.0), with the measures the form has in the standard's own
       * sets: the width and the fall of a road that follows its line where they are the same all along, for one number cannot say what changes, which the line's own events do.
       * @param {Array<{layer: string}>} parts @param {number} sides @param {number} before how many steps come before these @param {{width: number|null, slope: number|null}} steady
       */
      function pavementSteps(parts, sides, before, steady) {
        const o = st.sweep; const each = (/** @type {(k: number) => any} */ f) => Array.from({ length: sides }, (_v, k) => f(k)); const thick = (/** @type {{layer: string}} */ x) => Number(o.layers[x.layer]);
        const values = [{ name: 'NominalThickness', value: tidy(parts.reduce((sum, x) => sum + thick(x), 0)) }].concat(steady.width ? [{ name: 'NominalWidth', value: tidy(steady.width) }] : [], steady.slope ? [{ name: 'StructuralSlope', value: tidy(steady.slope) }] : []);
        return each((k) => ({ tool: 'create_pavement', args: (refs) => ({ ids: parts.map((_x, i) => refs[k * parts.length + i]), name: o.name.trim() || t('model.edit.sweep.pavement.name'), kind: o.pavement, object_type: null, description: null }) }))
          .concat(parts.map((x, i) => ({ tool: 'set_properties', args: (refs) => ({ ids: each((k) => refs[k * parts.length + i]), pset: 'Pset_CourseCommon', properties: [{ name: 'NominalThickness', value: thick(x) }] }) })),
            [{ tool: 'set_properties', args: (refs) => ({ ids: each((k) => refs[before + k]), pset: 'Pset_PavementCommon', properties: values }) }]);
      }
      /** The steps between two distances along the line: one, or one on each side of it. @param {number|null} a @param {number|null} b */
      function sweep(a, b) {
        const o = st.sweep; const x = lineNow(o);
        if (blocked()) return;
        if (!x) { s.error = t('model.edit.alignment.none'); return; }
        if (!x.line.profile.length) { s.error = t('core.err.line.flat', { name: x.name }); return; }
        if (o.follow === 'cant' && !varies() && !sectioned() && !x.line.cants.length) { s.error = t('core.err.line.nocant', { name: x.name }); return; }
        const sides = lefts();
        if (undrawn()) return;
        if (posted() !== null) { guardrail(x, a, b); return; }
        const follows = varies(); const all = follows ? varyingBody(follows, a, b) : null;
        if (all && all.error) { s.error = varyingError(all); return; }
        const pipe = SWEPT[o.kind].hollow ? hollow(a === null ? 0 : a, b === null ? tidy(x.line.length) : b) : null;
        const mine = sectioned() ? sectionsOwn(a === null ? 0 : a, b === null ? tidy(x.line.length) : b) : null;
        if (pipe && !pipe.length) { s.error = t('model.edit.sweep.culvert.wrong'); return; }
        const parts = pipe ? [{ layer: '', sections: pipe, outline: null, name: null }] : SWEPT[o.kind].layers ? (all ? all.layers : body()).map((/** @type {any} */ y) => ({ layer: y.layer, outline: y.outline || null, sections: y.sections || null, name: [o.name.trim(), label('layer.' + y.layer)].filter(Boolean).join(', ') })) : [{ layer: '', sections: mine, outline: mine ? null : own() ? o.outline : outlineOf(o.kind, o.width, o.height), name: null }];
        if (!parts.length) { s.error = t('model.edit.sweep.nolayers'); return; }
        const steps = sides.flatMap((side) => parts.map((part) => { const args = swept(Object.assign({}, NOTHING, { outline: part.outline, along: null, alignment: Object.assign({ id: x.ref, from: part.sections ? null : a, to: part.sections ? null : b, offset_lateral: side || null, offset_vertical: pipe ? null : (own() ? o.level : o.top) || null, follow: part.sections ? 'profile' : o.follow }, part.sections ? { sections: part.sections } : {}) }), kit.storeyArg()); if (part.name) args.name = part.name; return { tool: 'create_element', args }; }));
        const looks = SWEPT[o.kind].layers ? parts.flatMap((part, i) => materialSteps(part.layer, (refs) => sides.map((_side, k) => refs[k * parts.length + i]))) : SWEPT[o.kind].posts || pipe ? materialGiven(o.material, pipe ? 'concrete' : 'steel', (refs) => sides.map((_side, k) => refs[k])) : [];
        if (kit.addAll(steps.concat(looks, SWEPT[o.kind].layers ? pavementSteps(parts, sides.length, steps.length + looks.length, all ? all.steady : { width: o.width, slope: o.falls !== 'none' && o.fall > 0 ? o.fall / 100 : null }) : []))) from = null;
      }
      const run = {
        place(q) {
          if (drawnPoints()) {
            const last = s.chain[s.chain.length - 1];
            if (undrawn()) return;
            if (same(last, q)) run.end(); else if (s.chain.length >= 3 && same(s.chain[0], q)) run.end(true); else s.chain.push([q[0], q[1]]);
            return;
          }
          if (blocked()) return;
          const x = lineNow(st.sweep);
          if (!x) { s.error = t('model.edit.alignment.none'); return; }
          const d = tidy(drafts.nearest(x.line, world(q)).at, 2);
          if (from === null) { from = d; return; }
          if (Math.abs(d - from) >= 0.01) sweep(Math.min(d, from), Math.max(d, from));
        },
        /** The kerb, the rail or the profile of one's own along the points drawn, its top or the profile's zero so high over the storey; closed, round to the first. */
        end(closed = false) {
          const o = st.sweep;
          if (!drawnPoints() || s.chain.length < 2 || undrawn()) return;
          if (own() && o.holes.length) { s.error = t('model.edit.sweep.points.holes'); return; }
          const rail = o.kind === 'rail'; const path = closed ? s.chain.concat([s.chain[0]]) : s.chain; const z = tidy(own() ? o.level : o.top - o.height / 2);
          const got = piecesOf(path);
          if ('error' in got) { s.error = t(got.error); return; }
          const shape = own() ? Object.assign({}, NOTHING, { outline: o.outline, along: null }) : Object.assign({}, NOTHING, rail ? { profile: 'i', wall: tidy(o.width * 0.11, 4), flange: tidy(o.height * 0.12, 4) } : { profile: 'rectangle' }, { x: o.width, y: o.height, along: null });
          const steps = got.map((piece) => ({ tool: 'create_element', args: swept(Object.assign({}, shape, { path: piece.map((q) => [q[0], q[1], z]) }), kit.storeyArg()) }));
          if (steps.length > 1 ? kit.addAll(steps) : kit.add(steps[0].tool, steps[0].args)) { s.drawn.push(...s.chain); s.chain = []; }
        },
        /** The points from one to the next along a curved wall's side, for the measure and the sketch. */
        curve: (a, b) => (drawnPoints() ? curved([a, b], beside()) : null),
        sketch() {
          if (drawnPoints()) {
            // The pieces it will be, when an opening breaks it, with a line across at each end there, and the curve it follows along a curved
            // wall; the line itself is drawn as every line is.
            const pts = s.chain.concat(s.hover && s.chain.length && !same(s.chain[s.chain.length - 1], s.hover) ? [[s.hover[0], s.hover[1]]] : []);
            const got = pts.length > 1 ? piecesOf(pts) : [];
            if (!Array.isArray(got)) return [];
            const ends = got.flatMap((p) => [[p[0], p[1]], [p[p.length - 1], p[p.length - 2]]]).filter(([a]) => !pts.some((q) => Math.hypot(q[0] - a[0], q[1] - a[1]) < 1e-6));
            const bent = got.reduce((n, p) => n + p.length, 0) > pts.length + 2 * (got.length - 1) ? got.map((p) => ({ pts: p })) : [];
            return bent.concat(ends.map(([a, b]) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const u = [(a[1] - b[1]) / l * 0.1, (b[0] - a[0]) / l * 0.1]; return { pts: [[a[0] - u[0], a[1] - u[1]], [a[0] + u[0], a[1] + u[1]]] }; }));
          }
          const x = lineNow(st.sweep);
          if (!x) return [];
          const out = /** @type {any[]} */ ([{ pts: curve(x.line), high: true }]);
          if (!s.hover) return out;
          const d = tidy(drafts.nearest(x.line, world(s.hover)).at, 2); const p = flat(x.line.at(d));
          if (from !== null && Math.abs(d - from) > 0.01) {
            // As wide as what is swept, on each side it goes.
            const o = st.sweep; const across = (SWEPT[o.kind].layers ? body().map((y) => y.outline) : SWEPT[o.kind].hollow ? hollow(Math.min(d, from), Math.max(d, from)).map((y) => y.outline) : own() ? [o.outline || [], (o.last && o.last.outline) || []].map((r) => arcOutline.chords(r)) : [outlineOf(o.kind, o.width, o.height)]).flat().map((q) => Number(q[0])).filter(Number.isFinite);
            const pts = across.length ? stretch(x.line, Math.min(d, from), Math.max(d, from)) : [];
            if (pts.length) for (const left of lefts()) { const ring = strip(pts, (left || 0) + Math.min(...across), (left || 0) + Math.max(...across), rise); out.push({ pts: ring.concat([ring[0]]), high: true }); }
            out.push({ pts: curve(x.line, Math.min(d, from), Math.max(d, from)), high: true, at: rise(x.line.at(d)), label: `${fmt(Math.abs(d - from))} m` });
          } else out.push({ pts: [p, s.hover], at: p, label: alignment.stationText(x.line.station(d), (v) => fmt(v)) });
          return out;
        },
        fields() {
          const o = st.sweep; const k = SWEPT[o.kind];
          const points = drawnPoints(); const size = o.outline ? profileForm.sizeOf(o.outline).map((v) => i18n.formatNumber(v * 1000, { maximumFractionDigits: 1 })) : null;
          return [!fits43(schema()) ? null : choose('kind', Object.keys(SWEPT), undefined, (v) => Object.assign(o, { width: SWEPT[v].width, height: SWEPT[v].height, top: SWEPT[v].top, left: SWEPT[v].left || 0, both: !!SWEPT[v].both, follow: 'profile' }, PROPOSED.has(o.material) ? { material: t('model.edit.road.material.' + (SWEPT[v].of || 'steel')) } : {})),
            k.points && fits43(schema()) ? choose('way', ['line', 'points']) : null, points ? null : pickLine(),
            ...(own() ? [choose('as', Object.keys(OWN).filter((v) => v !== 'kerb' || fits43(schema())), undefined, (v) => { o.leave = v === 'molding'; }),
              basic.button({ label: size ? t('model.edit.sweep.profile.size', { width: size[0], height: size[1] }) : label('profile'), icon: 'pencil', size: 'sm', ...attr('profile'), onClick: () => { void drawProfile(); } }),
              points || !o.outline ? null : basic.button({ label: o.last ? t('model.edit.sweep.last.size', Object.fromEntries(profileForm.sizeOf(o.last.outline).map((v, i) => [i ? 'height' : 'width', i18n.formatNumber(v * 1000, { maximumFractionDigits: 1 })]))) : label('last'), icon: 'pencil', size: 'sm', ...attr('last'), onClick: () => { void drawLast(); } }), num('level', { step: '0.1' }, 'signed'), points ? toggle('leave') : null]
              : k.hollow ? [choose('form', culvert.FORMS), num('width', { step: '0.1' }, undefined, undefined, o.form === 'round' ? 'bore' : 'open'), ...(o.form === 'round' ? [] : [num('height', { step: '0.1' }, undefined, undefined, 'clear')]), num('wall', { step: '0.01' }), num('top', { step: '0.1' }, 'signed', undefined, 'invert'), free('endwidth'), ...(o.form === 'round' ? [] : [free('endheight')])]
              : [num('width', { step: k.layers ? '0.1' : '0.01' }), ...(k.layers ? roadFields() : []), k.layers ? null : num('height', { step: '0.01' }, undefined, (v, was) => { if (k.stands) o.top = tidy(o.top + v - was); }), num('top', { step: '0.01' }, 'signed')]),
            ...(drawnPoints() || varies() ? [] : [num('left', { step: '0.05' }, 'signed'), toggle('both'), k.hollow || sectioned() ? null : choose('follow', ['profile', 'cant'])]),
            ...(k.posts ? [free('spacing'), ...(posted() !== null ? [num('postwidth', { step: '0.01' }), num('deep', { step: '0.1' })] : []), kit.textField(label('material'), o, 'material', attr('material'))] : k.hollow ? [kit.textField(label('material'), o, 'material', attr('material'))] : []),
            kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-build': 'sweep.name' }),
            drawnPoints() ? null : basic.button({ label: t('model.edit.sweep.whole'), icon: 'check', size: 'sm', title: t('model.edit.sweep.whole.tip'), 'data-model-tools-build': 'sweep.whole', onClick: () => { s.error = ''; sweep(null, null); kit.render(); } }),
            // The engine's triangles follow the line, but do not lean with a cant (engines/ifc/ground-voids).
            drawnPoints() || varies() || o.follow !== 'cant' ? null : note('notdrawn', t('align.notdrawn'))].filter(Boolean);
        },
        step: () => (drawnPoints() ? (s.chain.length >= 2 ? 'model.edit.sweep.path.end' : s.chain.length ? 'model.edit.sweep.path.next' : 'model.edit.sweep.path.first') : from === null ? 'model.edit.sweep.first' : 'model.edit.sweep.second'),
        choices: () => [t(own() ? 'model.edit.sweep.as.' + st.sweep.as : 'model.edit.sweep.kind.' + st.sweep.kind)],
        leave() { from = null; },
      };
      function toggle(/** @type {'both'|'leave'|'varies'} */ key) {
        const el = /** @type {any} */ (h('dm-switch', Object.assign({ label: label(key) }, attr(key))));
        el.checked = st.sweep[key]; el.addEventListener('change', () => { st.sweep[key] = !!el.checked; kit.render(); });
        return el;
      }

      // ---- Placera längs linje ----
      const here = () => { const now = kit.options.marked ? kit.options.marked() || [] : []; if (now.length) marked = now.slice(); return marked; };
      function put(distance) {
        const o = st.along; const x = lineNow(o); const ids = here(); const spacing = typed(o.spacing);
        if (blocked()) return;
        if (!x) { s.error = t('model.edit.alignment.none'); return; }
        if (!ids.length) { s.error = t('model.edit.along.nomarked'); return; }
        if (ids.length > 1 && !spacing) { s.error = t('model.edit.along.nospacing'); return; }
        if (o.follow === 'cant' && !x.line.cants.length) { s.error = t('core.err.line.nocant', { name: x.name }); return; }
        kit.add('place_along', { ids, alignment: x.ref, distance, station: null, spacing: ids.length > 1 ? spacing : null, offset_lateral: o.left || null, offset_vertical: o.up || null, rotation: o.rotation || null, follow: o.follow });
      }
      const mast = {
        place(q) { const x = lineNow(st.along); if (!x) { if (!blocked()) s.error = t('model.edit.alignment.none'); return; } put(tidy(drafts.nearest(x.line, world(q)).at, 2)); },
        sketch() {
          const x = lineNow(st.along);
          if (!x) return [];
          const out = /** @type {any[]} */ ([{ pts: curve(x.line), high: true }]);
          if (s.hover) { const d = tidy(drafts.nearest(x.line, world(s.hover)).at, 2); const p = flat(x.line.at(d)); out.push({ pts: [p, s.hover], at: p, label: alignment.stationText(x.line.station(d), (v) => fmt(v)) }); }
          return out;
        },
        fields() {
          const n = here().length;
          return old() || [note('marked', t(n ? 'model.edit.along.marked' : 'model.edit.along.nomarked', { n })), pickLine(), n > 1 ? free('spacing') : null, num('left', { step: '0.1' }, 'signed'), num('up', { step: '0.1' }, 'signed'), num('rotation', { step: '15' }, 'signed'), choose('follow', ['plan', 'profile', 'cant']), free('at'),
            basic.button({ label: t('model.edit.along.go'), icon: 'check', size: 'sm', title: t('model.edit.along.go.tip'), 'data-model-tools-build': 'along.go', onClick: () => { s.error = ''; const d = typed(st.along.at); if (d === null || !(d >= 0)) s.error = t('model.edit.along.noat'); else put(d); kit.render(); } })].filter(Boolean);
        },
        step: () => 'model.edit.along.pick', choices: () => [t('model.edit.along.follow.' + st.along.follow)],
      };
      // ---- Körspår ----
      /** The points of a line as they are driven, on its own height or on the storey's. @param {any} line */
      const wayOf = (line) => { const floor = kit.toModel([0, 0, 0])[2]; return line.points(0.25).map((p) => [p.x, p.y, Number.isFinite(p.z) && p.z !== null ? p.z : floor]); };
      const turning = (pts, to = null) => drafts.lineOf(drafts.planOf(to ? pts.map(to) : pts, { radius: st.swept.radius, transition: 0, type: 'clothoid', corners: pts.map(() => false) }));
      const wrongly = (err) => (err && err.key ? t('line.err.' + err.key, { n: err.at }) : String((err && err.message) || err));
      /** The dialog for a way; its area becomes steps in the storey that is drawn in. @param {any} line @param {string} name @returns {Promise<boolean>} */
      async function driven(line, name) {
        const [sweptForm, swept] = await D.ensure(['road'], () => [D.require('ui/bearbeta/swept-path-form'), D.require('analysis/swept-path')]); let way = wayOf(line); let heights = null;
        const own = line.at(0); // What is drawn, or a line without a profile, has no height of its own: it lies on the road or the terrain, or the parts beside it are sought at the wrong height.
        if (!name || !own || own.z === null || !Number.isFinite(own.z)) { const on = swept.laidOn(way, { lines: lines().filter((x) => x.line).map((x) => ({ name: x.name, line: x.line })), nearest: drafts.nearest, ground: await groundNow(), floor: kit.toModel([0, 0, 0])[2] }); way = on.way; heights = on; }
        return sweptForm.open({ way, heights, name, schema: schema(), standing: kit.options.standing || null, save: (got) => {
          s.error = ''; const flat = got.as === 'area'; const steps = flat ? [{ tool: 'create_annotation', args: { name: got.name, kind: null, points: null, faces: got.rings.flatMap(survey.facesOf), element: null, description: null, object_type: t('swept.saved.type') } }] : got.rings.map((ring) => { const own = ring.map((p) => kit.fromModel([p[0], p[1], got.low])); return { tool: 'create_element', args: { storey: kit.storeyArg(), ifc_class: 'IfcVirtualElement', predefined_type: 'CLEARANCE', type: null, name: got.name, at: null, z: tidy(own[0][2], 4), rotation: null, shape: Object.assign({}, NOTHING, { outline: own.map((p) => [tidy(p[0], 4), tidy(p[1], 4)]), depth: got.depth }), stair: null, part_of: null, host: null } }; });
          const ok = kit.addAll(steps); const error = ok ? '' : s.error; s.error = ''; return error;
        } });
      }
      const drive = {
        place(q) { const last = s.chain[s.chain.length - 1]; if (same(last, q)) { void drive.end(); return; } s.chain.push([q[0], q[1]]); },
        /** The way of the points, given to the dialog; closed without saving, the points stay. */
        async end() {
          if (s.chain.length < 2) return; let line = null; try { line = turning(s.chain, world); } catch (err) { s.error = wrongly(err); return; }
          if (await driven(line, '')) { s.drawn.push(...s.chain); s.chain = []; } kit.render();
        },
        sketch() {
          const x = lineNow(st.swept); const out = x ? [{ pts: curve(x.line), high: true }] : []; const pts = s.chain.concat(s.hover && s.chain.length && !same(s.chain[s.chain.length - 1], s.hover) ? [[s.hover[0], s.hover[1]]] : []); if (pts.length < 2) return out;
          let shown = /** @type {any} */ ({ pts: [pts[0], pts[0]], at: pts[pts.length - 1] });
          try { const line = turning(pts); shown = { pts: line.points(Math.max(0.5, line.length / 200)).map((p) => [p.x, p.y]), at: pts[pts.length - 1], label: `${fmt(line.length)} m` }; } catch (err) { shown.label = err && err.key ? wrongly(err) : ''; }
          return [shown].concat(out);
        },
        fields() {
          const x = lineNow(st.swept);
          return [num('radius', { step: '1' }), x ? pickLine() : again(), x ? basic.button({ label: label('go'), icon: 'check', size: 'sm', ...attr('go'), onClick: () => { const now = lineNow(st.swept); if (now) void driven(now.line, now.name).then(() => kit.render()); } }) : null].filter(Boolean);
        },
        step: () => (s.chain.length >= 2 ? 'model.edit.swept.end' : s.chain.length ? 'model.edit.swept.next' : 'model.edit.swept.first'), choices: (say) => [say('model.edit.swept.radius', st.swept.radius)],
      };
      // ---- Linje i rummet ----
      const heights = new WeakMap(); // the height of each point of the chain, in the model's coordinates
      let soil = /** @type {{key: string, at: ((x: number, y: number) => number|null)|null}} */ ({ key: '', at: null });
      /** The terrain's height, read first when it is not yet, or null without one. @returns {Promise<((x: number, y: number) => number|null)|null>} */
      async function groundNow() {
        const src = kit.options.ground ? kit.options.ground() : null; if (!src) return null; if (soil.key === src.key && soil.at) return soil.at;
        try { return roadMasses.groundOf(await src.read()); } catch (err) { D.log('line-tools', 'ground', err); return null; }
      }
      /** The terrain's height at a point, once the terrains are read. */
      function loadGround() {
        const src = kit.options.ground ? kit.options.ground() : null; const key = src ? src.key : '-';
        if (key === soil.key) return !!src;
        const mine = soil = { key, at: null };
        if (src) void src.read().then((got) => { mine.at = roadMasses.groundOf(got); if (soil === mine) kit.render(); }).catch((err) => { D.log('line-tools', 'ground', err); if (soil === mine) { s.error = String((err && err.message) || err); kit.render(); } });
        return !!src;
      }
      const spaceline = {
        place(q) {
          const o = st.spaceline; const last = s.chain[s.chain.length - 1];
          if (same(last, q)) { spaceline.end(); return; }
          const [x, y, z] = kit.toModel([q[0], q[1], o.level]); let high = z;
          if (o.height === 'ground') { loadGround(); const h2 = soil.at ? soil.at(x, y) : null; if (h2 === null) { s.error = t(soil.at ? 'model.edit.spaceline.outside' : 'model.edit.spaceline.reading'); return; } high = h2; }
          const p = [q[0], q[1]]; heights.set(p, tidy(high)); s.chain.push(p);
        },
        end() {
          const o = st.spaceline; const name = o.name.trim();
          if (s.chain.length < 2) return;
          if (!name) { s.error = t('model.edit.spaceline.noname'); return; }
          const on = o.at === 'marked' ? here()[0] : null;
          if (o.at === 'marked' && !on) { s.error = t('model.edit.spaceline.nomarked'); return; }
          if (kit.add('create_line', { name, points: s.chain.map((p) => world(p).concat(heights.get(p) || 0)), element: on || null, description: null, object_type: o.what.trim() || null })) { s.drawn.push(...s.chain); s.chain = []; }
        },
        sketch() {
          const pts = s.chain.map((p) => { const [x, y] = kit.toModel([p[0], p[1], 0]); return kit.fromModel([x, y, heights.get(p) || 0]); });
          return pts.length > 1 ? [{ pts, high: true }] : [];
        },
        fields() {
          const o = st.spaceline; const ground = loadGround(); if (!ground) o.height = 'level'; const n = here().length;
          return [kit.textField(label('name'), o, 'name', attr('name')), kit.textField(label('what'), o, 'what', attr('what')), choose('at', ['site', 'marked']), o.at === 'marked' && !n ? note('nomarked', t('model.edit.spaceline.nomarked')) : null,
            ground ? choose('height', ['level', 'ground']) : null, o.height === 'level' ? num('level', { step: '0.1' }, 'signed') : null].filter(Boolean);
        },
        step: () => (s.chain.length >= 2 ? 'model.edit.spaceline.end' : s.chain.length ? 'model.edit.spaceline.next' : 'model.edit.spaceline.first'),
        choices: () => [st.spaceline.what.trim(), t('model.edit.spaceline.at.' + st.spaceline.at)].filter(Boolean),
      };
      const lent = { st, lineNow, pickLine, here, attr, label, num, free, choose, note, old, blocked, typed, nearest: drafts.nearest, curve, flat, same, world, tidy, fmt };
      const roadmark = roadMarking.create(kit, lent); const sleepers = sleeperTool.create(kit, lent);
      const turnout = turnoutTool.create(kit, Object.assign({ lines, rail: { width: SWEPT.rail.width, height: SWEPT.rail.height, outline: outlineOf('rail', SWEPT.rail.width, SWEPT.rail.height) } }, lent));
      const splitalong = splitForm.create(kit, { st, lines, here, ops, attr, label, num, choose, note, old, blocked, nearest: drafts.nearest, curve, flat, world, tidy, fmt });
      /** The terrain's height at a point once it is read, null until then; asked only whether there is one, that. */
      const ground = (/** @type {boolean} */ ask) => { const there = loadGround(); return ask ? there : soil.at; };
      const surveyed = surveyTool.create(kit, Object.assign({ ground }, lent));
      const roadsign = signForm.create(kit, { st, lineNow, pickLine, ground, attr, label, num, free, choose, old, blocked, typed, nearest: drafts.nearest, curve, flat, world, tidy, fmt, materialGiven });
      /** The terrain's height by the point, read when asked for; null without a terrain. */
      const land = async () => { const src = kit.options.ground ? kit.options.ground() : null; const got = src ? await src.read() : []; return got.length ? roadMasses.groundOf(got) : null; };
      const cross = junctionTool.create(kit, { st, lines, ops, land, attr, label, choose, note, old, blocked, nearest: drafts.nearest, curve, world });
      const lineredraw = redrawForm.create(kit, { st, ops, linesOf, old, blocked, rise, fmt });
      const quiet = { points: () => [], proposed: () => false, leave: () => {}, more: () => [], end: () => {} };
      /** The ends of the lines there are, for a new one to begin or end in. */
      const ends = () => lines().filter((x) => x.line).flatMap((x) => [flat(x.line.at(0)), flat(x.line.at(x.line.length))]);
      return { state: st, lines, barred, draftOf, fromLandxml, alignment: Object.assign({}, quiet, draw, { points: ends }), sweep: Object.assign({}, quiet, run), along: Object.assign({}, quiet, mast), swept: Object.assign({}, quiet, drive), spaceline: Object.assign({}, quiet, spaceline), survey: Object.assign({}, quiet, surveyed), roadmark: Object.assign({}, quiet, roadmark), sleepers: Object.assign({}, quiet, sleepers), turnout: Object.assign({}, quiet, turnout), splitalong: Object.assign({}, quiet, splitalong), roadsign: Object.assign({}, quiet, roadsign), junction: Object.assign({}, quiet, cross), lineredraw: Object.assign({}, quiet, lineredraw) };
    }
    return { create, linesOf, outlineOf, rimsOf, SWEPT, OWN };
  });
})();
