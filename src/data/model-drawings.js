// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's drawings as a definition (K7, B-143): which drawings the model has and how each is made, kept in the model dataset's own
 * file (`_meta.drawings`, beside its recipe) and never in the IFC file, which keeps only what describes the building. The format
 * `dataspatium-drawings/1` is a list `drawings`, one sheet each, in order:
 * - `{kind: 'plan', storey, cut, depth}`: the storey cut `cut` m above its floor (1.2), with what lies up to `depth` m below the cut
 *   seen from above (else down to the floor);
 * - `{kind: 'section', id, axis, at, depth}`: an upright cut, 'y' at Y = `at` seen towards +Y or 'x' at X = `at` seen towards −X
 *   (`at` left out: through the middle), with what lies up to `depth` m beyond the cut (else all of it); `flip` true looks the other
 *   way, and `line` ([[x, y], [x, y]] in the model) cuts along that line instead and looks to the left of it (P-948);
 *   A section with `interior` ({name, height: [z0, z1]}) is a room's wall seen from inside the room (P-911, data/interior-views): it has no letter and no section line on the plans, but a mark in its room;
 *   One with `across` ({line, station, point: [x, y, z]}) is a cross section along a line of the model (P-1939, data/cross-sections): without a letter and a mark on the plans, with the line's place and the surface's width;
 * - `{kind: 'elevation', side}`: the side facing −Y, +X, +Y or −X seen from outside;
 *   A plan, a section and an elevation may have `turn` (a plan's own texts, signs and crop lie along the turned axes, P-1033): 'building' along the building's own directions, as a model without a definition has
 *   them, or an angle in degrees counter-clockwise from the model's axes (data/drawing-view); a section's `at` is then measured along the turned axis;
 * - `{kind: 'schedule', schedule}`: a schedule of the model (analysis/schedule's definition) as a table (viz/schedule-sheet, P-132), on
 *   as many sheets as it needs; of the rest below it takes only `document`, since its own applicability says what it lists.
 *   With `tasks` ({id: the IfcWorkSchedule's GlobalId, name}) it is instead that work schedule with its bars in time (viz/gantt-sheet, P-1104), and may have a paper.
 * - `{kind: 'ceiling', storey, cut, depth}`: the storey's ceiling as in a mirror on the floor (a reflected ceiling plan, P-139): what
 *   lies up to `depth` m above a cut `cut` m over the floor (else up to the next floor), drawn as the plan lies.
 * A plan may have `above` (m): what lies that far over the cut, dashed (P-517), and a plan and a ceiling `measures` ('walls' each
 * wall's length, which is also the rule without it, 'rooms' the rooms' inside measures (P-140), 'both', 'outer' only the chains
 * outside, 'none'). A plan's `colours` fills its rooms after their use with a legend ('name', 'zone' or 'class', viz/room-colours, P-818). Each may have `paper`, `orientation` and `scale` (P-141: 'A2', 'portrait', 50 for 1:50; else A3 and the largest that
 * fits), `hidden` ('dashed': an elevation's hidden lines, and those beyond a section's cut), `crop` ([u0, v0, u1, v1] in metres on the drawing's plane, null for a side left open: a plan's x and y, a section's and an
 * elevation's height as v, so that its lower and upper limit are here), `detail` (the drawing is a detail of that name, marked on
 * the drawings of the same storey, line or side), `text` (the height of the capitals in mm), `notes` ([{text, at, to}]: a text at a
 * place, with a leader to what it says something of), `signs` ([{kind, points, text, revision}]: P-951, viz/sheet-signs), `linked` ({the linked model's dataset: 'full' or 'grey'}: P-952, viz/sheet-links) and `styles` 'app' (the app's hatching where the model has its own, P-137).
 * Each may have `phase` ('' everything; 'demolition' what stands now with what is to be demolished marked; 'after' what stands when that is gone and nothing new is built (P-2546); 'new' what will stand
 * with the new marked; after Pset_*Common.Status), `include` (IDS's applicability as analysis/schedule's facets: only the elements
 * it takes), a plan `labels` (the doors' and windows' label: a path of analysis/schedule such as `Tag`, `Name`, `type.Name` or
 * `Pset_DoorCommon.FireRating`), `document` (the Identification of the model's IfcDocumentInformation whose fields fill the title
 * block) and `phases` (B3: the names of the model's phases, IfcTask, whose elements alone it shows, with those of the tasks nested in
 * them; a name the model lacks is passed over). Also read here: the elements' class, Status and material, which the drawings are
 * styled by, the model's documents and its phases.
 * P-870: `grid` false leaves out the model's grid (viz/sheet-grid), which a plan, a section and an elevation have otherwise.
 * P-842: `keynotes` ('notes' the drawing's own texts as numbers with a list, 'class', 'type' or 'material' each element's), `legend`
 * (true: what the drawing's lines and hatchings mean) and, of the sheet, `revisions` ({rows: [{revision, date, text}]}: a table of the
 * document's revisions, those the model holds (revisionsOf) and these).
 * P-950: `tags` ([{cls: 'IFCWALL', paths: ['Name', 'Pset_WallCommon.FireRating']}]) labels each element of a class with what those paths say (viz/sheet-tags), or with `only` (GlobalIds) those chosen among them (P-1464).
 * P-1956: a plan with `along` is one of a run of sheets along a line (data/sheet-run), turned any way and cut at a height of the model.
 * P-1940: a schedule with `profile` ({line, name, from, to, scale, ratio, pipes}) is a longitudinal profile of a line (viz/long-profile).
 * P-1616: a plan's `services` ({show: 'all'|'air'|'pipe'|'power', lines: 'double'|'single', say: ['system', 'size', 'height'], flow}) draws the installations as their trades' drawings do, over the building in grey (viz/sheet-services). A schedule with `diagram` ({form: 'riser'|'flow', show: 'all'|'air'|'pipe'|'power', system}) is instead their riser or flow diagram out of the network (viz/diagram-sheet).
 * `sets` names the print sets the drawing is in (P-433, data/drawing-templates).
 * A drawing may have others on its sheet (`also`, P-496, viz/sheet-cells): drawings as above, without a paper, a document or others of
 * their own, `{kind: 'view3d', from: 'sw'|'se'|'ne'|'nw'}` the model seen from a corner, and `{kind: 'map', scale, picture}` an overview
 * map whose picture ({href, crs, at, scale, about}, made when the person asks for it) is kept here; `slot` is the drawing's own place among them.
 * `name` is what a drawing taken from the model (data/model-views, P-142) was called there; without it the app names the drawing.
 * P-954: beside `drawings` the definition may have `block`, what every sheet's title block says beside the model (data/title-block).
 * B-147: a drawing written into the model (viz/model-sheets' ifcStepsOf, as IFC holds a drawing) keeps the GlobalId of its
 * IfcAnnotation in `ifc`, and inModel and materialsOf read the model's drawings and materials for the steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-drawings', ['data/datasets', 'analysis/schedule', 'data/title-block', 'data/storey-names'], (datasets, schedule, titleBlock, storeyNames) => {
    const FORMAT = 'dataspatium-drawings/1';
    const KINDS = ['plan', 'section', 'elevation', 'ceiling', 'schedule'];
    /** What a plan measures beside its outer sides. */
    const MEASURES = ['walls', 'rooms', 'both', 'outer', 'none'];
    /** What a plan's rooms are coloured by. */
    const COLOURS = ['name', 'zone', 'class'];
    const PAPERS = ['A3', 'A2', 'A1'];
    /** A diagram of the installations (P-1616): which one, and of which trade. */
    const DIAGRAM = { form: ['riser', 'flow'], show: ['all', 'air', 'pipe', 'power'] };
    /** What a plan's installations show and say (P-1616). */
    const SERVICES = { show: ['all', 'air', 'pipe', 'power'], lines: ['double', 'single'], say: ['system', 'size', 'height'] };
    /** What a drawing's keynotes say (P-842), what belongs to a sheet and not to a drawing on it, and the most revisions written for one. */
    const KEYNOTES = ['notes', 'class', 'type', 'material']; const OF_SHEET = ['paper', 'orientation', 'document', 'revisions']; const MOST_REVISIONS = 50;
    /** The scales a person may choose, and the text heights: the capitals' on the paper in mm (ISO 3098's steps after the usual 2). */
    const SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200, 400, 500, 1000];
    const TEXT_HEIGHTS = [2.5, 3.5, 5];
    /** At most this many texts on a drawing, each of at most this many characters (a label's in the core's catalogue). */
    const MAX_NOTES = 200; const NOTE_LENGTH = 200;
    /** At most this many classes with labels on a drawing, and values in a label. */
    /** How a linked model is drawn (P-952): as the model itself or thin in grey. */
    /** How what is cut is filled when it follows another drawing. */
    const LOOK_FILLS = ['none', 'solid', 'lines'];
    const LINKED = ['full', 'grey'];
    /** The signs a drawing can have (P-951), with how many points each takes, and the most of them. */
    const SIGN_POINTS = { cloud: 2, break: 2, walk: 2, slope: 2, level: 1, angle: 3, radius: 3, diameter: 2, line: 2, hidden: 2 };
    /** The signs that turn (P-1034), and the most points each has: a line as many as an annotation in IFC. */
    const LONG = { walk: 20, line: 500, hidden: 500 }; const SIGNS = Object.keys(SIGN_POINTS); const MOST_SIGNS = 200;
    const MOST_TAGGED = 30; const MOST_PATHS = 6; const MOST_ONLY = 500;
    const PHASES = ['', 'demolition', 'after', 'new'];
    const SIDES = ['-y', '+x', '+y', '-x'];
    /** Pset_*Common.Status (IFC4 PEnum_ElementStatus) as the drawings mark it: new, existing or to be demolished. */
    const STATUS = /DEMOLISH|NEW|TEMPORARY|EXISTING/;
    const num = (v, lo, hi) => { const n = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : Math.min(hi, Math.max(lo, n)); };
    /** An IFC GlobalId, as a drawing written into the model remembers its IfcAnnotation. */
    const GUID = /^[0-9A-Za-z_$]{22}$/;
    /** IfcDocumentStatusEnum, a sheet's Status. */
    const DOCUMENT_STATUSES = ['DRAFT', 'FINALDRAFT', 'FINAL', 'REVISION', 'NOTDEFINED'];
    /** What may lie beside a drawing on its sheet: how many, the corners of a 3D view, the overview map's scales and the most characters of its picture. */
    const MOST_ALSO = 5; const CORNERS = ['sw', 'se', 'ne', 'nw']; const MAP_SCALES = [1000, 2000, 5000, 10000, 20000, 50000]; const MAP_SCALE = 10000; const PICTURE = 1500000;
    const str = (v, n = 200) => String(v === null || v === undefined ? '' : v).trim().slice(0, n);

    /** The elevations' sides as shown. */
    const SIDE_NAMES = { '-y': '−Y', '+x': '+X', '+y': '+Y', '-x': '−X' };
    /** A section's name, with its angle when it goes neither along the model's axes nor along the building (P-1463). @param {any} d */
    function sectionName(d) {
      const name = `${d.id}-${d.id}`; const angle = D.require('data/drawing-view').slantOf(d);
      return angle === null ? D.t('drawing.section', { name }) : D.t('drawing.section.slant', { name, angle: D.require('ui/i18n').formatNumber(angle, { maximumFractionDigits: 1 }) });
    }
    /** A drawing's name in the list. @param {any} d */
    function titleOf(d) {
      if (d.name) return d.name;
      const phase = d.phase ? ` (${D.t('drawing.form.phase.' + d.phase)})` : '';
      const detail = d.detail ? `${D.t('drawing.detail', { name: d.detail })}, ` : '';
      if (d.along) return `${detail}${D.t('sheetrun.sheet', d.along)}${phase}`;
      if (d.kind === 'plan' || d.kind === 'ceiling') return `${detail}${D.t(d.kind === 'plan' ? 'drawing.plan' : 'drawing.list.kind.ceiling')} ${d.storey}${phase}`;
      if (d.across) return `${detail}${D.t('drawing.across', d.across)}${phase}`;
      if (d.interior) return `${detail}${D.t('drawing.interior', { name: d.interior.name })}${phase}`;
      if (d.kind === 'section') return `${detail}${sectionName(d)}${phase}`;
      if (d.diagram) return `${D.t('drawing.diagram.' + d.diagram.form)} ${d.diagram.system || (d.diagram.show === 'all' ? '' : D.t('drawing.diagram.show.' + d.diagram.show))}`.trim();
      if (d.tasks) return `${D.t('schedule4d.title')} ${d.tasks.name}`.trim();
      if (d.profile) { const x = d.profile; const m = (v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 1 }); return `${D.t('longprofile.title')} ${x.name}`.trim() + (x.to === undefined ? '' : ` (${m(x.from || 0)}–${m(x.to)} m)`); }
      if (d.kind === 'schedule') return `${D.t('drawing.schedule')} ${(d.schedule && d.schedule.name) || ''}`.trim();
      const turn = typeof d.turn === 'number' ? ` ${D.t('drawing.turned', { angle: D.require('ui/i18n').formatNumber(d.turn, { maximumFractionDigits: 1 }) })}` : '';
      return `${detail}${D.t('drawing.form.elevation', { side: SIDE_NAMES[d.side] || d.side })}${turn}${phase}`;
    }

    /** The name a drawing was given, to be printed on its sheet; none when it says no more than what the sheet prints of itself. @param {any} d @returns {string} */
    const givenName = (d) => (d.name && !(d.interior && d.interior.name === d.name) && d.name !== titleOf(Object.assign({}, d, { name: '' })) ? d.name : '');

    /** The drawings of a model without a definition: a plan per storey, sections A-A and B-B, the four elevations, all along the building when it stands askew (P-1345); a kept plan without `turn` lies along the model's axes as before. @param {string[]} storeys */
    function defaults(storeys) {
      return { format: FORMAT, drawings: [
        ...storeys.map((name) => ({ kind: 'plan', storey: String(name), turn: 'building' })),
        { kind: 'section', id: 'A', axis: 'y', turn: 'building' }, { kind: 'section', id: 'B', axis: 'x', turn: 'building' },
        ...SIDES.map((side) => ({ kind: 'elevation', side, turn: 'building' })),
      ] };
    }
    /** An overview map's picture checked: a PNG of the size a sheet has room for, where and in what scale it was made. */
    function pictureOf(p) {
      if (!p || typeof p.href !== 'string' || p.href.length > PICTURE || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(p.href)) return null;
      const at = Array.isArray(p.at) && p.at.length === 2 && p.at.every((v) => typeof v === 'number' && Number.isFinite(v)) ? p.at.slice() : null; const scale = num(p.scale, 1, 1e6);
      return at && scale !== null ? { href: p.href, crs: str(p.crs, 20), at, scale, about: str(p.about) } : null;
    }
    /** What lies beside a drawing on its sheet; null for one that cannot. */
    function alsoOf(d) {
      if (d && d.kind === 'view3d') return { kind: 'view3d', from: CORNERS.includes(d.from) ? d.from : 'sw' };
      if (d && d.kind === 'map') { const picture = pictureOf(d.picture); return Object.assign({ kind: 'map', scale: MAP_SCALES.includes(Number(d.scale)) ? Number(d.scale) : MAP_SCALE }, picture ? { picture } : {}); }
      const out = d && d.kind !== 'schedule' ? drawingOf(Object.assign({}, d, { also: undefined })) : null;
      if (out) for (const k of OF_SHEET) delete out[k];
      return out;
    }
    /** Whether something on a sheet is a drawing, not a 3D view or a map. @param {any} d */
    const isDrawing = (d) => KINDS.includes(d.kind);
    /** Every drawing of a list with those that share its sheet, in the sheet's order. @param {any[]} list @returns {any[]} */
    const flat = (list) => list.flatMap((d) => onSheet(d).filter(isDrawing));
    /** A drawing with what lies beside it, in their order on the sheet. @param {any} d @returns {any[]} */
    function onSheet(d) { const all = (d.also || []).slice(); all.splice(Math.min(d.slot || 0, all.length), 0, d); return all; }
    /**
     * A sheet with another of its drawings as the one whose settings are edited, their order kept and the paper and the document the
     * sheet's. Without `keep` the drawing it had is taken away. @param {any} d @param {any} other one of d.also @param {boolean} [keep]
     */
    function lead(d, other, keep = true) {
      const all = onSheet(d).filter((x) => keep || x !== d); const own = Object.assign({}, d); const next = Object.assign({}, other);
      for (const k of OF_SHEET) { if (own[k] !== undefined) next[k] = own[k]; delete own[k]; }
      delete own.also; delete own.slot;
      const also = all.filter((x) => x !== other).map((x) => (x === d ? own : x)); const slot = all.indexOf(other);
      if (also.length) next.also = also;
      if (slot && also.length) next.slot = slot;
      return next;
    }
    /** A section's line in the model's plan, its ends at least a centimetre apart; null for another. */
    function lineOf(v) {
      const ok = Array.isArray(v) && v.length === 2 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((c) => typeof c === 'number' && Math.abs(c) <= 1e7));
      return ok && Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1]) >= 0.01 ? v.map((p) => p.map((c) => Math.round(c * 1000) / 1000)) : null;
    }
    /** The classes whose elements a drawing labels, one entry each, with their paths. Throws on a path that is wrong. */
    function tagsOf(list) {
      const out = new Map();
      for (const x of Array.isArray(list) ? list : []) {
        const cls = str(x && x.cls, 60).toUpperCase(); if (!/^IFC[A-Z0-9]+$/.test(cls) || !Array.isArray(x.paths)) continue;
        const paths = x.paths.map((p) => str(p)).filter(Boolean).map((p) => schedule.textOf(schedule.parsePath(p)));
        if (!paths.length) continue; const had = out.get(cls); const only = Array.isArray(x.only) ? x.only.filter((g) => GUID.test(g)) : [];
        // A class named twice has all its elements labelled when one of the two says so.
        const both = !only.length || (had && !had.only) ? null : [...new Set(((had && had.only) || []).concat(only))].slice(0, MOST_ONLY);
        out.set(cls, Object.assign({ cls, paths: [...new Set(((had && had.paths) || []).concat(paths))].slice(0, MOST_PATHS) }, both ? { only: both } : {}));
      }
      return Array.from(out.values()).slice(0, MOST_TAGGED);
    }
    /** How a plan shows the installations, with what each lacks as usual; null for none. @param {any} v */
    function servicesOf(v) {
      if (!v || typeof v !== 'object') return null; const one = (key) => (SERVICES[key].includes(v[key]) ? v[key] : SERVICES[key][0]);
      return { show: one('show'), lines: one('lines'), say: Array.isArray(v.say) ? SERVICES.say.filter((x) => v.say.includes(x)) : ['system', 'size'], flow: v.flow !== false };
    }
    /** A longitudinal profile (P-1940): the line's GlobalId and name, the stretch, the scale, how many times larger the heights are, and the pipes within `reach` when they go along; null for none. @param {any} v */
    function profileOf(v) {
      if (!v || typeof v !== 'object' || !GUID.test(v.line)) return null; const out = /** @type {any} */ ({ line: v.line, name: str(v.name) });
      for (const [key, lo, hi] of /** @type {Array<[string, number, number]>} */ ([['from', 0, 1e6], ['to', 0, 1e6], ['scale', 1, 1e5], ['ratio', 1, 100]])) { const n = num(v[key], lo, hi); if (n !== null) out[key] = n; }
      if (v.pipes === true) out.pipes = true; return out;
    }
    /** A diagram of the installations, with what it lacks as usual; null for none. @param {any} v */
    function diagramOf(v) {
      if (!v || typeof v !== 'object' || !DIAGRAM.form.includes(v.form)) return null; const system = str(v.system);
      return Object.assign({ form: v.form, show: DIAGRAM.show.includes(v.show) ? v.show : 'all' }, system ? { system } : {});
    }
    /** A drawing's signs with the points each needs, to the hundredth of a millimetre, since a radius grows the points' errors many times; a cloud without a revision is none. @param {any} list @returns {any[]} */
    function signsOf(list) {
      const point = (p) => (Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Math.abs(v) <= 1e7) ? p.map((v) => Math.round(v * 1e5) / 1e5) : null);
      return (Array.isArray(list) ? list : []).map((x) => {
        if (!x || !SIGNS.includes(x.kind) || !Array.isArray(x.points) || (LONG[x.kind] ? x.points.length < 2 || x.points.length > LONG[x.kind] : x.points.length !== SIGN_POINTS[x.kind])) return null;
        const points = x.points.map(point); if (points.some((p) => !p)) return null;
        if (x.kind === 'cloud') return str(x.revision, 20) ? { kind: x.kind, points, revision: str(x.revision, 20) } : null;
        const words = x.kind === 'break' ? '' : str(x.text, 60); return Object.assign({ kind: x.kind, points }, words ? { text: words } : {});
      }).filter(Boolean).slice(0, MOST_SIGNS);
    }
    /** What an interior elevation shows: the room and the wall in words, and the room's lowest and highest. */
    function interiorOf(v) {
      const height = v && Array.isArray(v.height) && v.height.length === 2 ? v.height.map((z) => num(z, -1e5, 1e5)) : []; const name = v ? str(v.name) : '';
      return name && height.length === 2 && height[0] !== null && height[1] > height[0] ? { name, height } : null;
    }
    /** What a cross section stands for: the line and its station in words, and where the line passes, its height null without a profile. */
    function acrossOf(v) {
      const point = v && Array.isArray(v.point) ? [0, 1, 2].map((i) => num(v.point[i], -1e8, 1e8)) : [];
      return v && str(v.station) && point.length && point[0] !== null && point[1] !== null ? { line: str(v.line), station: str(v.station, 40), point } : null;
    }
    /** A plan of a run along a line (P-1956): the line, the stretch, the match lines' distances, which sheet of how many, and the height it is cut at in the model; null for none. */
    function alongOf(v) {
      if (!v || typeof v !== 'object' || !GUID.test(v.line)) return null; const n = (key, lo = 0, hi = 1e6) => num(v[key], lo, hi); if (n('from') === null || n('to') === null) return null;
      return { line: v.line, name: str(v.name), from: n('from'), to: n('to'), start: n('start'), end: n('end'), n: n('n', 1, 1000) || 1, of: n('of', 1, 1000) || 1, top: n('top', -1e5, 1e5) };
    }
    /**
     * How a drawing's lines, hatchings and texts look when they follow another drawing's (P-2833, data/drawing-look reads it): the pens of what is cut (`cut`), of doors
     * and windows (`open`) and of what is seen (`seen`) in mm, the `ink`; `fill` of what is cut 'none', 'solid' or 'lines' (left out: by material) with its
     * `fillColor`, `angles`, `spacing` and `hatch` (the lines' width); the texts' width beside the app's typeface (`wide`) and `italic`; `from` the drawing it was read from. null for none. @param {any} v
     */
    function lookOf(v) {
      if (!v || typeof v !== 'object') return null; const out = /** @type {any} */ ({}); const colour = (x) => (/^#[0-9a-f]{6}$/i.test(String(x)) ? String(x).toLowerCase() : null);
      const measure = (key, lo, hi, digits) => { const n = typeof v[key] === 'number' ? num(v[key], lo, hi) : null; if (n !== null) out[key] = Math.round(n * digits) / digits; };
      for (const key of ['cut', 'open', 'seen']) measure(key, 0.05, 2, 100);
      if (colour(v.ink)) out.ink = colour(v.ink);
      if (LOOK_FILLS.includes(v.fill)) {
        out.fill = v.fill; if (v.fill !== 'none' && colour(v.fillColor)) out.fillColor = colour(v.fillColor);
        if (v.fill === 'lines') { const angles = [...new Set((Array.isArray(v.angles) ? v.angles : []).filter((x) => typeof x === 'number' && Math.abs(x) <= 360).map((x) => ((Math.round(x) % 180) + 180) % 180))].slice(0, 2); out.angles = angles.length ? angles : [45]; measure('spacing', 0.3, 20, 100); if (!out.spacing) out.spacing = 1.5; measure('hatch', 0.05, 1, 100); }
      }
      measure('wide', 0.5, 1, 100); if (out.wide === 1) delete out.wide;
      if (v.italic === true) out.italic = true;
      if (!Object.keys(out).length) return null;
      if (str(v.from)) out.from = str(v.from); return out;
    }
    /** One drawing checked, with only what it needs; null for one that is not a drawing. Throws on a path or a rule that is wrong. */
    function drawingOf(d) {
      if (!d || typeof d !== 'object' || !KINDS.includes(d.kind)) return null;
      const out = { kind: d.kind };
      const sets = Array.isArray(d.sets) ? [...new Set(d.sets.map((x) => str(x, 60)).filter(Boolean))].slice(0, 20) : [];
      if (sets.length) out.sets = sets;
      if (d.kind === 'schedule') {
        const profile = profileOf(d.profile); const diagram = profile ? null : diagramOf(d.diagram); if (profile) { out.profile = profile; if (PAPERS.includes(d.paper) && d.paper !== 'A3') out.paper = d.paper; } else if (diagram) { out.diagram = diagram; if (PAPERS.includes(d.paper) && d.paper !== 'A3') out.paper = d.paper; } else if (d.tasks && GUID.test(d.tasks.id)) { out.tasks = { id: d.tasks.id, name: str(d.tasks.name) }; if (PAPERS.includes(d.paper) && d.paper !== 'A3') out.paper = d.paper; } else out.schedule = d.schedule ? schedule.normalise(d.schedule) : schedule.template('doors');
        if (str(d.document)) out.document = str(d.document);
        if (d.qr === true) out.qr = true;
        return out;
      }
      if (d.kind === 'plan' || d.kind === 'ceiling') { out.storey = str(d.storey); const along = d.kind === 'plan' && alongOf(d.along); if (along) out.along = along; const cut = num(d.cut, 0.1, 20); if (cut !== null) out.cut = cut; }
      if (d.kind === 'section') { out.id = str(d.id, 8) || 'A'; out.axis = d.axis === 'x' ? 'x' : 'y'; const at = num(d.at, -1e6, 1e6); const line = lineOf(d.line); if (line) out.line = line; else if (at !== null) out.at = at; if (d.flip === true) out.flip = true; const inside = line && interiorOf(d.interior); if (inside) out.interior = inside; const across = line && !inside && acrossOf(d.across); if (across) out.across = across; }
      if (d.kind === 'elevation') out.side = SIDES.includes(d.side) ? d.side : '-y';
      if ((d.kind === 'section' && !out.line) || ['elevation', 'plan', 'ceiling'].includes(d.kind)) { const turn = typeof d.turn === 'number' && Math.abs(d.turn) <= (out.along ? 180 : 45) ? d.turn : null; if (d.turn === 'building') out.turn = d.turn; else if (turn) out.turn = turn; }
      if (d.kind !== 'elevation') { const depth = num(d.depth, 0, 1000); if (depth !== null) out.depth = depth; }
      if (d.kind === 'plan') { const above = num(d.above, 0, 100); if (above) out.above = above; if (COLOURS.includes(d.colours)) out.colours = d.colours; const services = servicesOf(d.services); if (services) out.services = services; }
      if ((d.kind === 'plan' || d.kind === 'ceiling') && MEASURES.includes(d.measures) && d.measures !== 'walls') out.measures = d.measures;
      if ((d.kind === 'section' || d.kind === 'elevation') && d.hidden === 'dashed') out.hidden = 'dashed';
      if (PAPERS.includes(d.paper) && d.paper !== 'A3') out.paper = d.paper;
      if (d.orientation === 'portrait') out.orientation = 'portrait';
      const scale = num(d.scale, 1, 5000); if (scale !== null) out.scale = scale;
      if (Array.isArray(d.crop)) {
        const c = [0, 1, 2, 3].map((i) => num(d.crop[i], -1e6, 1e6));
        for (const i of [0, 1]) if (c[i] !== null && c[i + 2] !== null && c[i] > c[i + 2]) [c[i], c[i + 2]] = [c[i + 2], c[i]];
        if (c.some((v) => v !== null)) out.crop = c;
      }
      if (str(d.detail, 8) && out.crop) out.detail = str(d.detail, 8);
      const text = num(d.text, 1, 20); if (text !== null) out.text = text;
      const linked = d.linked && typeof d.linked === 'object' ? Object.entries(d.linked).filter(([k, v]) => k && k.length <= 100 && LINKED.includes(v)).slice(0, 20) : []; if (linked.length) out.linked = Object.fromEntries(linked);
      const signs = signsOf(d.signs); if (signs.length) out.signs = signs;
      if (Array.isArray(d.notes)) {
        const point = (p) => (Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v)) ? p.map((v) => Math.round(v * 1000) / 1000) : null);
        const notes = d.notes.map((x) => { const at = x && point(x.at); const to = x && point(x.to); return at && str(x.text, NOTE_LENGTH) ? Object.assign({ text: str(x.text, NOTE_LENGTH), at }, to ? { to } : {}) : null; }).filter(Boolean).slice(0, MAX_NOTES);
        if (notes.length) out.notes = notes;
      }
      if (d.styles === 'app') out.styles = 'app';
      const look = lookOf(d.look); if (look) out.look = look;
      if (KEYNOTES.includes(d.keynotes)) out.keynotes = d.keynotes;
      if (d.legend === true) out.legend = true;
      if (d.grid === false) out.grid = false;
      const tags = tagsOf(d.tags); if (tags.length) out.tags = tags;
      if (d.revisions && Array.isArray(d.revisions.rows)) out.revisions = { rows: d.revisions.rows.map((r) => ({ revision: str(r && r.revision, 20), date: str(r && r.date, 20), text: str(r && r.text), ...(r && DOCUMENT_STATUSES.includes(r.status) ? { status: r.status } : {}) })).filter((r) => r.revision || r.date || r.text).slice(0, MOST_REVISIONS) };
      if (d.phase && PHASES.includes(d.phase)) out.phase = d.phase;
      if (d.kind === 'plan' && str(d.labels)) out.labels = schedule.textOf(schedule.parsePath(str(d.labels)));
      if (Array.isArray(d.include) && d.include.length) out.include = schedule.normalise({ applicability: d.include, columns: [{ path: 'GlobalId' }] }).applicability;
      if (d.qr === true) out.qr = true;
      if (str(d.document)) out.document = str(d.document);
      if (Array.isArray(d.phases)) { const names = [...new Set(d.phases.map((x) => str(x)).filter(Boolean))].slice(0, 50); if (names.length) out.phases = names; }
      if (d.kind !== 'schedule' && str(d.name)) out.name = str(d.name);
      if (typeof d.ifc === 'string' && GUID.test(d.ifc)) out.ifc = d.ifc;
      const also = Array.isArray(d.also) ? d.also.map(alsoOf).filter(Boolean).slice(0, MOST_ALSO) : [];
      if (also.length) { out.also = also; const slot = num(d.slot, 0, also.length); if (slot) out.slot = Math.round(slot); }
      return out;
    }
    /**
     * A definition checked, or the default drawings when it has none. @param {any} def @param {string[]} [storeys] the storeys' names
     * @returns {{format: string, drawings: any[], block?: any}}
     */
    function normalise(def, storeys = []) {
      const list = def && Array.isArray(def.drawings) ? def.drawings.map(drawingOf).filter(Boolean) : [];
      const block = titleBlock.normalise(def && def.block);
      return Object.assign(list.length ? { format: FORMAT, drawings: list } : defaults(storeys), block ? { block } : {});
    }
    const storeysOf = async (handle) => (await storeyNames.of(handle.engine, handle.meta.model)).map((s) => s.label);
    /** The storeys of a model as its drawings name them (data/storey-names). @param {string} id @returns {Promise<string[]>} */
    const storeysIn = async (id) => storeysOf(await datasets.ensureOpen(id));
    /** A model's definition, or its default drawings. @param {string} id @returns {Promise<{format: string, drawings: any[]}>} */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      return normalise(handle.meta.drawings, await storeysOf(handle));
    }
    /** Keep a definition in the model dataset's file. @param {string} id @param {any} def @returns {Promise<any>} the definition kept */
    async function write(id, def) {
      const handle = await datasets.ensureOpen(id);
      const clean = normalise(def, await storeysOf(handle));
      handle.meta.drawings = clean;
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['drawings', JSON.stringify(clean)]);
      await datasets.saveSheets(id);
      return clean;
    }
    /** A definition as it was kept, or none, put back by an undo. @param {string} id @param {any} def */
    async function restore(id, def) {
      const handle = await datasets.ensureOpen(id); if (def) handle.meta.drawings = def; else delete handle.meta.drawings;
      if (def) await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['drawings', JSON.stringify(def)]); else await handle.engine.run("delete from _meta where key = 'drawings'", []);
      await datasets.saveSheets(id);
    }
    /** The open forms' own copies of the definitions, per model (ui/viz/drawing-form). @type {Map<string, {ready: Promise<any>, flush: () => Promise<any>, take: (def: any) => void}>} */ const held = new Map();
    /** An open form holds a model's definition while it shows it. @param {string} id @param {any} own @returns {() => void} lets go */
    function hold(id, own) { held.set(id, own); return () => { if (held.get(id) === own) held.delete(id); }; }
    /** Before an undo from elsewhere: what the open one has not written yet is written. @param {string} id */
    async function settle(id) { const own = held.get(id); if (own) { await own.ready; await own.flush(); } }
    /** After it: the open one takes what is kept now. @param {string} id */
    async function retake(id) { const own = held.get(id); if (own) own.take(JSON.parse(JSON.stringify(await read(id)))); }
    /** Changes a definition from elsewhere (a command): the form that shows it gets the new one. @param {string} id @param {(def: any) => any} make @returns {Promise<any>} the definition kept */
    async function change(id, make) {
      const own = held.get(id); if (own) { await own.ready; await own.flush(); }
      const clean = await write(id, make(await read(id))); if (own) own.take(JSON.parse(JSON.stringify(clean)));
      return clean;
    }

    /**
     * The elements' class, Status (NEW, EXISTING, DEMOLISH, TEMPORARY or '') and material, by STEP id.
     * @param {string} id @returns {Promise<Map<number, {cls: string, status: string, material: string}>>}
     */
    async function elementsOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const rows = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const out = new Map();
      for (const r of await rows('select id, typ, material from data')) out.set(Number(r[0]), { cls: String(r[1] || ''), status: '', material: String(r[2] || '') });
      for (const r of await rows("select id, varde from _properties where namn = 'Status' and uppsattning like 'Pset\\_%Common' escape '\\'")) {
        const el = out.get(Number(r[0]));
        const m = STATUS.exec(String(r[1] || '').toUpperCase());
        if (el && m && !el.status) el.status = m[0];
      }
      return out;
    }
    /**
     * What has a body and is no part of the building: the proposals for holes (provisions for void), which are questions to who carries it, an
     * IfcVirtualElement in IFC 4.3 and a proxy before (analysis/void-provisions), the spaces kept free (an IfcVirtualElement: a clearance, a swept
     * path) and the zones. Drawn as outlines alone, never cut or measured as something built (P-2450). @param {string} id @returns {Promise<Set<number>>}
     */
    async function asksOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const ids = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values.map((x) => Number(x[0])) : []; } catch (_e) { return []; } };
      return new Set((await ids("select id from _entities where upper(typ) in ('IFCVIRTUALELEMENT', 'IFCSPATIALZONE', 'IFCEXTERNALSPATIALELEMENT') or (upper(typ) = 'IFCBUILDINGELEMENTPROXY' and upper(attribut) like '%.PROVISIONFORVOID.%')"))
        .concat(await ids("select id from _properties where uppsattning in ('Pset_ProvisionForVoid', 'Pset_BuildingElementProxyProvisionForVoid')")));
    }
    /** The lines (IfcAlignment), which an engine draws as thin bands though they are no bodies. @param {string} id @returns {Promise<Set<number>>} */
    async function alignmentsOf(id) {
      const { engine } = await datasets.ensureOpen(id); try { const r = await engine.exec("select id from _entities where upper(typ) like 'IFCALIGNMENT%'"); return new Set(r[0] ? r[0].values.map((x) => Number(x[0])) : []); } catch (_e) { return new Set(); }
    }
    /**
     * The latest date of a document's arguments (LastRevisionTime, else CreationTime) as YYYY-MM-DD: a text in IFC4 and later, an
     * IfcDateAndTime of an IfcCalendarDate in IFC2X3 (P-1759). @param {string} id @param {Array<{args: any[]}>} docs
     * @returns {Promise<(a: any[]) => string>}
     */
    async function dayOf(id, docs) {
      const ds = await datasets.get(id); if (!/^IFC2X/i.test(String((ds && ds.model && ds.model.schema) || ''))) return (a) => (textOf(a[11]) || textOf(a[10])).slice(0, 10);
      const days = new Map();
      if (docs.length) {
        const two = (v) => String(v).padStart(2, '0');
        for (const { id: k, args: [d, m, y] } of await entitiesOf(id, 'IFCCALENDARDATE')) if (y > 0 && m > 0 && d > 0) days.set(k, `${String(y).padStart(4, '0')}-${two(m)}-${two(d)}`);
        for (const { id: k, args: [date] } of await entitiesOf(id, 'IFCDATEANDTIME')) if (date && days.has(date.r)) days.set(k, days.get(date.r));
      }
      const one = (v) => (v ? days.get(v.r) || '' : '');
      return (a) => one(a[11]) || one(a[10]);
    }
    /**
     * The model's documents (IfcDocumentInformation): Identification, Name, Scope, Revision, Status and the latest date, for the title
     * block. Owners and editors are left out: they name people. @param {string} id
     * @returns {Promise<Array<{id: number, identification: string, name: string, scope: string, revision: string, status: string, date: string}>>}
     */
    async function documentsOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      let rows = [];
      try { const r = await engine.exec("select id, attribut from _entities where upper(typ) = 'IFCDOCUMENTINFORMATION' order by id"); rows = r[0] ? r[0].values : []; } catch (_e) { /* no entities */ }
      const text = (v) => { const p = v && typeof v === 'object' ? (v.e !== undefined ? v.e : (v.t !== undefined ? v.v : null)) : v; return typeof p === 'string' || typeof p === 'number' ? String(p) : ''; };
      const read = rows.map((r) => ({ id: Number(r[0]), args: schedule.argsOf(String(r[1])) })); const day = await dayOf(id, read);
      return read.map((x) => ({ id: x.id, a: x.args })).map(({ id: step, a }) => ({ id: step, identification: text(a[0]), name: text(a[1]), scope: text(a[6]), revision: text(a[7]),
        status: text(a[16]), date: day(a) })).filter((d) => d.identification || d.name);
    }

    /**
     * The documents of the model with what says which are earlier issues of another (P-842): those with the same Identification, and
     * those an IfcDocumentInformationRelationship of revisions joins. Owners and editors are left out. @param {string} id
     * @returns {Promise<Array<{id: number, identification: string, revision: string, date: string, text: string, status: string, related: number[], earlier: number[]}>>} earlier: those set_revisions wrote as its earlier issues
     */
    async function revisionsOf(id) {
      const read = await entitiesOf(id, 'IFCDOCUMENTINFORMATION'); const day = await dayOf(id, read);
      const docs = read.map(({ id: step, args: a }) => ({ id: step, identification: textOf(a[0]), revision: textOf(a[7]), date: day(a), text: textOf(a[2]), status: textOf(a[16]), related: [], earlier: [] }));
      const by = new Map(docs.map((d) => [d.id, d]));
      for (const { args } of docs.length > 1 ? await entitiesOf(id, 'IFCDOCUMENTINFORMATIONRELATIONSHIP') : []) {
        // RelatingDocument, RelatedDocuments, RelationshipType, last in every schema.
        const [one, many, type] = args.slice(-3); const from = one && by.get(one.r);
        if (!from || !Array.isArray(many) || !/revis|supersed|version|replac|ersätt/i.test(textOf(type))) continue;
        for (const x of many) { const to = x && by.get(x.r); if (to) { from.related.push(to.id); to.related.push(from.id); if (/^(replacement|supersededby)$/i.test(textOf(type))) to.earlier.push(from.id); } }
      }
      return docs;
    }
    /**
     * A sheet's revisions, the newest first: the model's for its document, and those written for the sheet, which fill in and go before
     * the model's of the same revision. `own` marks what is not in the model, and `doc` is the STEP id of the model's document.
     * @param {any[]} docs revisionsOf's @param {string|undefined} document the document's Identification @param {any[]} [rows]
     * @returns {Array<{revision: string, date: string, text: string, status: string, own: boolean, doc?: number}>}
     */
    function revisionRows(docs, document, rows = []) {
      const by = new Map(docs.map((d) => [d.id, d])); const next = document ? docs.filter((d) => d.identification === document) : []; const met = new Set();
      while (next.length) { const d = next.pop(); if (met.has(d)) continue; met.add(d); for (const k of d.related) next.push(by.get(k)); }
      const out = new Map();
      for (const d of docs) if (met.has(d) && d.revision) { const was = out.get(d.revision.toLowerCase()); out.set(d.revision.toLowerCase(), { revision: d.revision, date: d.date || (was ? was.date : ''), text: d.text || (was ? was.text : ''), status: d.status || (was ? was.status : '') || '', own: false, doc: d.id }); }
      rows.forEach((r, i) => { const key = r.revision ? r.revision.toLowerCase() : 'row ' + i; const was = out.get(key); out.set(key, was ? { revision: was.revision, date: r.date || was.date, text: r.text || was.text, status: r.status || was.status, own: false, doc: was.doc } : { revision: r.revision, date: r.date, text: r.text, status: r.status || '', own: true }); });
      const iso = (v) => /^\d{4}-\d\d-\d\d/.test(v);
      return Array.from(out.values()).sort((a, b) => (iso(a.date) && iso(b.date) && a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.revision.localeCompare(a.revision, undefined, { numeric: true })));
    }
    /**
     * What a sheet's title block says of its document: the model's newest issue of it, or the newest revision written for the sheet,
     * so that it is always the first row of the table of revisions. The status is that very revision's, the one written for the sheet
     * or the model's. @param {any[]} documents documentsOf's @param {any[]} docs revisionsOf's @param {any} d the drawing
     * @returns {{identification: string, name: string, revision: string, status: string, date: string}|null}
     */
    function documentOf(documents, docs, d) {
      const own = d.document ? documents.filter((x) => x.identification === d.document) : [];
      if (!own.length) return null;
      const rows = revisionRows(docs, d.document, d.revisions ? d.revisions.rows : []); const top = rows[0];
      if (!top) return own[0];
      const named = rows.map((r) => own.find((x) => x.id === r.doc)).find(Boolean) || own[0];
      return Object.assign({}, named, { revision: top.revision, date: top.date, status: top.status || '' });
    }
    /**
     * The sheet of an Identification that is in force: of several, as other programs write new issues, the newest, to which a drawing
     * written belongs. One that another replaces (set_revisions) is none. @param {any[]} documents documentsOf's @param {any[]} docs revisionsOf's
     * @param {string|undefined} document @returns {any[]} the sheets' documents in force, the newest first; without a sheet the drawings'
     */
    function inForce(documents, docs, document) {
      const old = new Set(docs.filter((x) => x.identification === document).flatMap((x) => x.earlier));
      const of = (scope) => documents.filter((x) => document && x.identification === document && x.scope.toUpperCase() === scope && !old.has(x.id));
      const found = of('SHEET').length ? of('SHEET') : of('DRAWING'); const order = revisionRows(docs, document).map((r) => r.revision.toLowerCase());
      const at = (x) => { const i = order.indexOf(x.revision.toLowerCase()); return i < 0 ? order.length : i; };
      return found.slice().sort((x, y) => at(x) - at(y));
    }
    /**
     * A sheet's table of revisions as the core's set_revisions, the oldest first (P-877), or why it cannot be written: `why` is the
     * end of a text's key (drawing.lists.write.*). The newest is written on the document in force, to which the drawing belongs, and
     * each earlier one has a document of its own. Several sheets of the Identification become the issues of one (`adopt`, P-882).
     * An issue that a document of another Identification holds is left there: `left` names them.
     * @param {any[]} documents documentsOf's @param {any[]} docs revisionsOf's @param {any} d the drawing @param {string} [schema]
     * @returns {{step: {tool: string, args: any}|null, why: string, facts: any, left: string[]}}
     */
    function revisionStep(documents, docs, d, schema = '') {
      const no = (why, facts = {}) => ({ step: null, why, facts: Object.assign({ document: d.document || '' }, facts), left: [] });
      const low = (v) => String(v || '').toLowerCase(); const day = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : null);
      if (!d.document) return no('nodoc');
      const rows = revisionRows(docs, d.document, d.revisions ? d.revisions.rows : []).reverse();
      if (!rows.length) return no('empty');
      if (/^IFC2X/i.test(schema)) return no('schema');
      const force = inForce(documents, docs, d.document);
      if (!force.length) return no('unwritten');
      if (rows.some((r) => !r.revision)) return no('unmarked');
      if (force.length > 1 && (force.some((x) => !x.revision) || new Set(force.map((x) => low(x.revision))).size < force.length)) return no('twice');
      const model = new Map(revisionRows(docs, d.document).map((r) => [low(r.revision), r]));
      const mine = new Set(docs.filter((x) => x.identification === d.document).map((x) => low(x.revision)));
      const left = rows.filter((r) => model.has(low(r.revision)) && !mine.has(low(r.revision)));
      const last = rows[rows.length - 1]; if (left.includes(last)) return no('other', { newest: last.revision });
      const give = rows.filter((r) => !left.includes(r));
      if (give.length > MOST_REVISIONS) return no('many', { n: MOST_REVISIONS });
      if (give.some((r) => r.text.length > NOTE_LENGTH || r.revision.length > NOTE_LENGTH)) return no('long', { n: NOTE_LENGTH });
      if (force.length < 2 && give.every((r) => { const was = model.get(low(r.revision)); return was && was.date === r.date && was.text === r.text && was.status === r.status; })) return no('same');
      const revisions = give.map((r) => Object.assign({ revision: r.revision, date: day(r.date), description: r.text || null }, DOCUMENT_STATUSES.includes(r.status) ? { status: r.status } : {}));
      return { step: { tool: 'set_revisions', args: Object.assign({ document: d.document, revisions }, force.length > 1 ? { adopt: true } : {}) }, why: '', facts: { document: d.document, n: give.length }, left: left.map((r) => r.revision) };
    }
    /**
     * What a keynote can say of each element, by STEP id: its GlobalId, classification, type and material (P-842).
     * @param {string} id @returns {Promise<Map<number, {guid: string, class: string, type: string, material: string}>>}
     */
    async function keysOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      try { const r = await engine.exec('select id, guid, klassificering, typnamn, material from data'); return new Map((r[0] ? r[0].values : []).map((x) => [Number(x[0]), { guid: String(x[1] || ''), class: String(x[2] || ''), type: String(x[3] || ''), material: String(x[4] || '') }])); } catch (_e) { return new Map(); }
    }

    /** A text attribute of _entities' STEP arguments. */
    const textOf = (v) => { const p = v && typeof v === 'object' ? (v.e !== undefined ? v.e : (v.t !== undefined ? v.v : null)) : v; return typeof p === 'string' || typeof p === 'number' ? String(p) : ''; };
    async function entitiesOf(id, type) {
      const { engine } = await datasets.ensureOpen(id);
      try { const r = await engine.exec('select id, attribut from _entities where upper(typ) = ? order by id', [type]); return (r[0] ? r[0].values : []).map((x) => ({ id: Number(x[0]), args: schedule.argsOf(String(x[1])) })); } catch (_e) { return []; }
    }
    /**
     * The model's drawings as IFC holds them (IfcAnnotation of ObjectType DRAWING): their STEP id, GlobalId and name.
     * @param {string} id @returns {Promise<Array<{id: number, guid: string, name: string}>>}
     */
    async function inModel(id) {
      return (await entitiesOf(id, 'IFCANNOTATION')).filter((x) => textOf(x.args[4]).toUpperCase() === 'DRAWING')
        .map((x) => ({ id: x.id, guid: textOf(x.args[0]), name: textOf(x.args[2]) })).filter((x) => GUID.test(x.guid));
    }
    /**
     * The names of the model's materials (IfcMaterial), each once. A name with UTF-8 read as Latin-1 (a file that does not escape
     * its letters as STEP does) is left out, since the core finds a material by its exact name. @param {string} id @returns {Promise<string[]>}
     */
    async function materialsOf(id) {
      return [...new Set((await entitiesOf(id, 'IFCMATERIAL')).map((x) => textOf(x.args[0])).filter((n) => n && !/[\u00c2\u00c3]/.test(n)))];
    }

    /**
     * The model's ground: its terrains (IfcGeographicElement TERRAIN) and the sites, which may have a body of their own, by STEP id.
     * @param {string} id @returns {Promise<number[]>}
     */
    async function groundOf(id) {
      const terrain = (a) => a.slice(7).some((v) => !!v && v.e === 'TERRAIN') || /^terrain$/i.test(textOf(a[4]));
      return (await entitiesOf(id, 'IFCGEOGRAPHICELEMENT')).filter((x) => terrain(x.args)).concat(await entitiesOf(id, 'IFCSITE')).map((x) => x.id);
    }

    /**
     * The model's phases of the work (IfcTask, as ifc-model-ops' create_phase writes them or another program does) with the elements
     * each operates on: those of its IfcRelAssignsToProcess, those that have it as an output (IfcRelAssignsToProduct, as Bonsai writes
     * them) and those of the tasks nested in it (IfcRelNests), by STEP id. Read from the entity table, without Python.
     * @param {string} id @returns {Promise<Array<{id: number, name: string, identification: string, type: string, ids: number[]}>>} identification: '' for a GlobalId, which says nothing
     */
    async function phasesOf(id) {
      let tasks = await entitiesOf(id, 'IFCTASK');
      if (!tasks.length) return [];
      const ref = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
      const refs = (v) => (Array.isArray(v) ? v.map(ref).filter((x) => x !== null) : []);
      const own = new Map(tasks.map((x) => [x.id, new Set()]));
      for (const r of await entitiesOf(id, 'IFCRELASSIGNSTOPROCESS')) { const set = own.get(ref(r.args[6])); if (set) for (const e of refs(r.args[4])) set.add(e); }
      for (const r of await entitiesOf(id, 'IFCRELASSIGNSTOPRODUCT')) { const e = ref(r.args[6]); if (e !== null) for (const k of refs(r.args[4])) if (own.has(k)) own.get(k).add(e); }
      const nested = new Map();
      for (const r of await entitiesOf(id, 'IFCRELNESTS')) { const k = ref(r.args[4]); if (own.has(k)) nested.set(k, (nested.get(k) || []).concat(refs(r.args[5]).filter((x) => own.has(x)))); }
      const all = (k, seen = new Set()) => { if (seen.has(k)) return; seen.add(k); for (const c of nested.get(k) || []) all(c, seen); return seen; };
      // What has been done to the building, and its plans for waste and upkeep, are tasks too but no phases (data/log-events).
      const logEvents = await D.ensure(['draw'], () => D.require('data/log-events'));
      const log = new Set((await entitiesOf(id, 'IFCWORKSCHEDULE')).filter((x) => logEvents.roleOf({ identification: textOf(x.args[5]), type: (x.args[13] || {}).e })).map((x) => x.id));
      const aside = new Set(); if (log.size) for (const r of await entitiesOf(id, 'IFCRELASSIGNSTOCONTROL')) if (log.has(ref(r.args[6]))) for (const k of refs(r.args[4])) if (own.has(k)) all(k, aside);
      tasks = tasks.filter((x) => !aside.has(x.id));
      return tasks.map((x) => {
        const ids = new Set();
        for (const k of all(x.id) || []) for (const e of own.get(k) || []) ids.add(e);
        const type = x.args[12];
        return { id: x.id, name: textOf(x.args[2]), identification: /^[0-3][0-9A-Za-z_$]{21}$/.test(textOf(x.args[5])) ? '' : textOf(x.args[5]), type: type && type.e ? String(type.e) : '', ids: Array.from(ids) };
      }).filter((x) => x.name);
    }
    /** The elements of the phases named, or null when none of them is in the model (then the drawing shows everything). */
    function phaseIds(phases, names) {
      const chosen = (phases || []).filter((p) => (names || []).includes(p.name));
      return chosen.length ? new Set(chosen.flatMap((p) => p.ids)) : null;
    }

    /** The model's work schedules (IfcWorkSchedule), whose bars a sheet can have (P-1104). @param {string} id @returns {Promise<Array<{id: string, name: string}>>} */
    async function workSchedulesOf(id) {
      return (await entitiesOf(id, 'IFCWORKSCHEDULE')).map((x) => ({ id: str(x.args[0]), name: str(x.args[2]) })).filter((x) => GUID.test(x.id));
    }
    return { settle, retake, restore, lookOf, LOOK_FILLS, storeysIn, workSchedulesOf, FORMAT, KINDS, PHASES, SIDES, MEASURES, COLOURS, PAPERS, SCALES, TEXT_HEIGHTS, KEYNOTES, SERVICES, DIAGRAM, OF_SHEET, MOST_REVISIONS, SIGNS, MOST_SIGNS, LONG, MOST_TAGGED, MOST_PATHS, MOST_ONLY, NOTE_LENGTH, DOCUMENT_STATUSES, MOST_ALSO, CORNERS, MAP_SCALES, MAP_SCALE, isDrawing, givenName, flat, onSheet, lead, SIDE_NAMES, titleOf, sectionName, defaults, normalise, read, write, hold, change, asksOf, alignmentsOf, elementsOf, documentsOf, revisionsOf, revisionRows, documentOf, inForce, revisionStep, keysOf, inModel, materialsOf, groundOf, phasesOf, phaseIds };
  });
})();
