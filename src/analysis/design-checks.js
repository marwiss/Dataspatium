// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The design checks of a model (P-404): a room without a way in, a door at no room, storeys, rooms and stairs that nothing leads
 * to, and edges without a guard, from the model's own geometry and without Python. The geometry comes from the IFC engine and is
 * tried in analysis/design-core, in a worker; the answer has the form of model health (analysis/model-health), so the same list
 * shows both. D06 supports the requirement of protection against falls in BFS 2024:9 chapter 2 section 10, which gives no height:
 * how deep a fall and how high a guard are counted from are the app's own values, which the person can change.
 * D07 (P-815) finds the columns, ducts, pipes and equipment where a door's leaf swings, read from its OperationType and placement
 * (data/ifc-step's plan), and, when the person types a depth, in front of the door on either side. Furniture is Möbelkontroll's.
 * D08 (P-819) follows the ground (IfcSite's or a terrain's form) along the outer walls, and finds where it stands above the floor, lies
 * below a wall that nothing carries, and rises away from the wall. What is let pass is the person's to type; nothing is, from the start.
 * D09 (P-820) measures how much of each beam's end rests on a wall, a column, a floor or another beam, against the length the person
 * types; the app has none of its own, so without it the check is not made. An end fastened end-on is a joint and is left out.
 * D10 (P-982) measures the free height over the steps of each stair and ramp (analysis/stair-headroom) against BFS 2024:9 chapter 2
 * section 25, or the height the person types, and tells which stairs could not be measured.
 * D11 and D12 (P-3068) find where the house is open upward: an outer wall that ends below the roof over it, a gable above all, and a
 * room with no ceiling, floor or roof near its top. D13 and D14 (P-3077) find two rooms on top of each other with no floor between: D13 where
 * it is missing, and D14, a note and no fault, where the storey has a floor elsewhere, as round an atrium. An open carport, an attic without rooms and a room open to the one above are neither.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/design-checks', ['data/datasets', 'data/model', 'analysis/schedule', 'analysis/model-health', 'engines/ifc-said', 'analysis/design-core', 'platform/worker-parts', 'data/ifc-step', 'ui/i18n', 'analysis/stair-headroom', 'data/rulesets', 'data/ruleset-choice', 'data/ifc-places', 'data/wall-parts'], (datasets, model, schedule, health, ifc, core, workerParts, ifcStep, i18n, headroom, rulesets, choice, places, wallParts) => {
    const { dataspatiumDesignCore } = core; const { dataspatiumStairHeadroom } = headroom;
    const CHECKS = [
      { id: 'D01', severity: 'major' }, { id: 'D02', severity: 'minor' }, { id: 'D03', severity: 'major' }, { id: 'D04', severity: 'minor' },
      { id: 'D05', severity: 'major' }, { id: 'D06', severity: 'major' }, { id: 'D07', severity: 'major' }, { id: 'D08', severity: 'minor' }, { id: 'D09', severity: 'major' }, { id: 'D10', severity: 'major' },
      { id: 'D11', severity: 'major' }, { id: 'D12', severity: 'major' }, { id: 'D13', severity: 'major' }, { id: 'D14', severity: 'info' },
    ];
    /** The app's own values in metres: a fall deeper than this is an edge to look at, and a guard reaches at least this high. */
    const { fall: FALL, guard: GUARD } = rulesets.valuesOf('app-guard');
    /** The fall and the guard the workspace uses: its own figures, else the app's. */
    const limitsNow = () => { const v = choice.figures('guard').values || {}; return { fall: v.fall > 0 ? v.fall : FALL, guard: v.guard > 0 ? v.guard : GUARD }; };
    /** The free height over a stair that the workspace's rules for safety ask for, 0 where the app holds none for the country: then it is measured and not judged. */
    const headroomNow = () => Number((choice.figures('safety').values || {}).headroom) || 0;
    const EXAMPLES = 20;
    /** How high the wall over a gable is drawn before extend_walls takes it to the roof: low enough for its ends. */
    const LOW = 0.03;
    /** What each IFC class is to the checks. */
    const KIND = {
      IFCSPACE: 'room', IFCDOOR: 'door', IFCDOORSTANDARDCASE: 'door', IFCOPENINGELEMENT: 'opening', IFCOPENINGSTANDARDCASE: 'opening',
      IFCSTAIR: 'stair', IFCSTAIRFLIGHT: 'stair', IFCRAMP: 'stair', IFCRAMPFLIGHT: 'stair', IFCTRANSPORTELEMENT: 'lift',
      IFCSLAB: 'floor', IFCSLABSTANDARDCASE: 'floor', IFCSLABELEMENTEDCASE: 'floor', IFCROOF: 'roof', IFCSITE: 'ground', IFCGEOGRAPHICELEMENT: 'ground',
      IFCWALL: 'wall', IFCWALLSTANDARDCASE: 'wall', IFCWALLELEMENTEDCASE: 'wall', IFCCURTAINWALL: 'wall',
      IFCRAILING: 'guard', IFCWINDOW: 'guard', IFCWINDOWSTANDARDCASE: 'guard', IFCPLATE: 'guard', IFCMEMBER: 'guard', IFCBUILDINGELEMENTPROXY: 'guard',
    };
    /** What only the later checks (D07 on) read, and how the rooms hang together does not. */
    const MORE = Object.assign({ IFCCOLUMN: 'column', IFCCOLUMNSTANDARDCASE: 'column', IFCCOVERING: 'cover', IFCFOOTING: 'base', IFCPILE: 'base', IFCBEAM: 'beam', IFCBEAMSTANDARDCASE: 'beam' }, Object.fromEntries(['FLOWSEGMENT', 'PIPESEGMENT', 'DUCTSEGMENT', 'CABLECARRIERSEGMENT',
      'FLOWFITTING', 'PIPEFITTING', 'DUCTFITTING', 'CABLECARRIERFITTING', 'ENERGYCONVERSIONDEVICE', 'FLOWMOVINGDEVICE', 'FLOWSTORAGEDEVICE', 'FLOWTREATMENTDEVICE', 'FLOWCONTROLLER',
      'BOILER', 'UNITARYEQUIPMENT', 'HEATEXCHANGER', 'SPACEHEATER', 'TANK', 'PUMP', 'FAN', 'ELECTRICDISTRIBUTIONBOARD'].map((c) => ['IFC' + c, 'thing'])));
    /** The leaves of a door after its OperationType: hinged at the start or the end of the opening, the share of its width, the sides. */
    const one = (hinge, sides) => [{ hinge, share: 1, sides }]; const two = (sides) => [{ hinge: 0, share: 0.5, sides }, { hinge: 1, share: 0.5, sides }];
    const LEAVES = { SINGLE_SWING_LEFT: one(0, [1]), SINGLE_SWING_RIGHT: one(1, [1]), DOUBLE_SWING_LEFT: one(0, [1, -1]), DOUBLE_SWING_RIGHT: one(1, [1, -1]),
      DOUBLE_DOOR_SINGLE_SWING: two([1]), DOUBLE_DOOR_DOUBLE_SWING: two([1, -1]) };
    /** The doors that swing nowhere: their leaves slide, fold, roll or turn. */
    const NO_SWING = /SLIDING|FOLDING|ROLLINGUP|REVOLVING|LIFTING/;
    const TREE = /(^|[^a-zåäö])(träd|buske?|buskar|häck|tree|shrub|bush|hedge|vegetation|plant)([^a-zåäö]|$)/i;
    const refOf = (v) => (v && v.r !== undefined ? Number(v.r) : null);

    /** The classes whose own lines the facts are read from. */
    const READ = ['IFCRELAGGREGATES', 'IFCRELFILLSELEMENT', 'IFCRELVOIDSELEMENT', 'IFCSPACE', 'IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCSLABELEMENTEDCASE', 'IFCTRANSPORTELEMENT', 'IFCSTAIR', 'IFCRAMP', 'IFCGEOGRAPHICELEMENT'];
    /** What the checks know of a model beside its bodies. @param {string} id */
    async function facts(id) {
      const { engine } = await datasets.ensureOpen(id);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      // An element's own IsExternal goes before its type's.
      return factsOf(await all('select id, guid, typ, namn, vaning from data'), await all(`select id, upper(typ), attribut from _entities where upper(typ) in (${READ.map((x) => `'${x}'`).join(', ')})`),
        await all("select id, varde, coalesce(kalla, '') = 'typ' from _properties where namn = 'IsExternal' and uppsattning in ('Pset_DoorCommon', 'Pset_SpaceCommon', 'Pset_WallCommon', 'Pset_CurtainWallCommon') order by 3 desc"));
    }
    /** The same from the rows themselves, for a file that is no dataset yet (analysis/ways). @param {any[][]} named id, GlobalId, class, name and storey @param {any[][]} lines id, READ's class and arguments @param {any[][]} outer id and IsExternal, a type's first */
    function factsOf(named, lines, outer) {
      const rows = new Map(named.map((r) => [Number(r[0]), { id: Number(r[0]), guid: String(r[1] || ''), typ: String(r[2] || ''), namn: String(r[3] || ''), storey: String(r[4] || '') }]));
      const inside = new Map(); const filled = new Set(); const voids = new Set(); const skip = new Set(); const external = new Map(); const kinds = new Map(); const stairs = new Set();
      for (const r of lines) {
        const eid = Number(r[0]); const a = schedule.argsOf(String(r[2] || ''));
        const word = places.predefinedOf(r[1], a) || '';
        if (r[1] === 'IFCRELAGGREGATES') for (const x of Array.isArray(a[5]) ? a[5] : []) inside.set(refOf(x), refOf(a[4]));
        else if (r[1] === 'IFCSTAIR' || r[1] === 'IFCRAMP') stairs.add(eid);
        else if (r[1] === 'IFCRELFILLSELEMENT') filled.add(refOf(a[4]));
        else if (r[1] === 'IFCRELVOIDSELEMENT') voids.add(refOf(a[5]));
        // A room for a storey's gross area holds the others and is no room to walk into.
        else if (r[1] === 'IFCSPACE') { if (word === 'GFA') skip.add(eid); else if (word.startsWith('EXTERNAL')) external.set(eid, true); }
        else if (r[1] === 'IFCTRANSPORTELEMENT') { if (['ESCALATOR', 'MOVINGWALKWAY', 'CRANEWAY', 'LIFTINGGEAR'].includes(word)) skip.add(eid); }
        // A tree stands on the ground and is none.
        else if (r[1] === 'IFCGEOGRAPHICELEMENT') { if (word === 'VEGETATION' || word === 'SOIL_BORING_POINT' || TREE.test(`${a[2]} ${a[4]}`)) skip.add(eid); }
        else if (word === 'ROOF') kinds.set(eid, 'roof');
      }
      for (const r of outer) external.set(Number(r[0]), /^(true|t|1|sant|ja|\.t\.)$/i.test(String(r[1])));
      return { rows, inside, filled, voids, skip, external, kinds, stairs };
    }
    /** Runs in the worker: the design's core and the stairs' free height, over the same bodies. */
    function dataspatiumDesignAll(input) { const r = dataspatiumDesignCore(input); r.headroom = dataspatiumStairHeadroom(input); return r; }
    /** The core in a worker of its own, which ends with the answer. @param {any} input @param {ArrayBuffer[]} transfer @returns {Promise<any>} */
    const compute = (input, transfer) => (input.only ? workerParts.compute('design-checks', core.source, 'dataspatiumDesignCore', input, transfer)
      : workerParts.compute('design-checks', core.source + '\n' + headroom.source + '\n' + dataspatiumDesignAll.toString(), 'dataspatiumDesignAll', input, transfer));

    /** The doors' frames and leaves by their ids; an OperationType that says nothing gives a frame without leaves. @param {any} plan the storeys of data/ifc-step @returns {Map<number, any>} */
    function swingsOf(plan) {
      const out = new Map();
      for (const storey of plan.storeys || []) for (const f of storey.fills || []) {
        if (!/door/i.test(String(f.type || ''))) continue;
        const { origin, angle } = storey.frame || { origin: [0, 0, 0], angle: 0 }; const c = Math.cos(angle); const s = Math.sin(angle); const turn = angle + (f.angle || 0);
        out.set(Number(f.id), { at: [origin[0] + c * f.origin[0] - s * f.origin[1], origin[1] + s * f.origin[0] + c * f.origin[1]], along: [Math.cos(turn), Math.sin(turn)],
          leaves: LEAVES[f.operation || ''] || (NO_SWING.test(f.operation || '') ? [] : null) });
      }
      return out;
    }
    /**
     * The walls and roofs of the form that extend_walls takes: a wall with a line and one body whose height the plan reads, a roof of slabs with plane undersides.
     * @param {any} plan @returns {Set<number>}
     */
    function fitsOf(plan) {
      const out = new Set();
      for (const st of plan.storeys || []) {
        const lines = new Set((st.axes || []).map((a) => Number(a.id))); const flat = new Set();
        for (const o of st.outlines || []) { if (Array.isArray(o.under)) flat.add(Number(o.id)); else if (/^IfcWall/i.test(String(o.type || '')) && typeof o.top === 'number' && lines.has(Number(o.id))) out.add(Number(o.id)); }
        for (const r of st.roofs || []) if (r.parts.length && r.parts.every((x, i) => i % 2 || flat.has(Number(x)))) out.add(Number(r.id));
      }
      return out;
    }
    /** A model's bodies as the core takes them: {ds, rows, items, transfer, fits}. @param {string} datasetId @param {boolean} [more] what the later checks read too @param {{bytes: Uint8Array, f: any}|null} [from] a changed file of the model with its facts, in place of the saved one */
    async function bodiesOf(datasetId, more = false, from = null) {
      const ds = await datasets.get(datasetId);
      const original = from || (ds ? await model.original(datasetId) : null);
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : datasetId }));
      const f = from ? from.f : await facts(datasetId);
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const items = []; const transfer = []; const kinds = more ? Object.assign({}, KIND, MORE) : KIND;
      const plan = more ? await ifcStep.plan(bytes) : {}; const swings = swingsOf(plan);
      for (const b of await wallParts.bodies(ifc, bytes, Object.keys(kinds))) {
        const up = f.inside.get(b.id); const parent = up !== undefined ? f.rows.get(up) : null; const roof = parent && /^IfcRoof$/i.test(parent.typ); const row = f.rows.get(b.id);
        // A roof's slab that does not say so is roof too.
        const kind = f.kinds.get(b.id) || (roof && kinds[b.type] === 'floor' ? 'roof' : kinds[b.type]);
        if (!kind || f.skip.has(b.id) || (kind === 'opening' && (f.filled.has(b.id) || !f.voids.has(b.id)))) continue;
        items.push({ id: b.id, kind, group: (kind === 'stair' && f.stairs.has(up)) || (kind === 'roof' && roof) ? up : b.id, whole: f.stairs.has(up) ? up : 0, rail: b.type === 'IFCRAILING',
          storey: (row && row.storey) || (parent && parent.storey) || '', external: f.external.has(b.id) ? f.external.get(b.id) : null, swing: swings.get(b.id) || null, pos: b.pos, ix: b.ix });
        transfer.push(b.pos.buffer, b.ix.buffer);
      }
      return { ds, rows: f.rows, items, transfer, fits: fitsOf(plan), storeys: plan.storeys || [] };
    }
    /**
     * How the rooms hang together by the geometry (data/derived-graph): the rooms on a door's or an opening's two sides, those that meet
     * without a wall, and those a stair or a lift joins. @param {string} datasetId
     * @returns {Promise<Array<{type: 'door'|'opening'|'open'|'stair'|'lift', id: number|null, rooms: number[], ext: boolean|null}>>}
     */
    async function ways(datasetId) {
      const b = await bodiesOf(datasetId);
      return (await compute({ items: b.items, only: 'ways' }, b.transfer)).ways;
    }
    /**
     * How each room is come to from outside, and through which others (analysis/room-reach). @param {string} datasetId @param {{bytes: Uint8Array, f: any}|null} [from] a changed file in place of the saved one
     * @returns {Promise<{raw: {entrances: number, rooms: Array<{id: number, storey: string, way: 'ok'|'shut'|'cut', through: number[]}>}, rows: Map<number, any>}>}
     */
    async function reach(datasetId, from = null) { const b = await bodiesOf(datasetId, false, from); return { raw: await compute({ items: b.items, only: 'reach' }, b.transfer), rows: b.rows }; }
    /**
     * Try a model dataset's design.
     * @param {string} datasetId @param {{fall?: number, guard?: number, front?: number, buried?: number, hang?: number, toward?: number, bearing?: number, headroom?: number}} [options] metres; front: the free
     *   depth before a door, asked for only when the person has typed it; buried, hang and toward: what D08 lets pass;
     *   bearing: the shortest length a beam's end shall rest, without which D09 is not made; headroom: the least free height over a stair, that of the workspace's rules when left out
     * @returns {Promise<any>} as analysis/model-health `run`, with `rooms`, `doors`, `stairs`, `floors` and `entrances` counted,
     *   `unswung` the doors whose swing the file does not say, and `unread`: the checks that could not be made, each with why ('rooms': no
     *   rooms in the model; 'entrance': no door from outside; 'swing': no door says how it opens; 'ground': no ground
     *   at an outer wall; 'cover': no floor, roof or ceiling at all over the rooms; 'bearing': beams, but no length typed;
     *   `absent` the checks with nothing in the model to try (no stair, no beam);
     *   'headroom': `n` stairs or ramps with nothing above them or without a form, with `part` when others were measured)
     */
    async function run(datasetId, options = {}) {
      const t0 = performance.now();
      const b = await bodiesOf(datasetId, true);
      const raw = await compute({ items: b.items, fall: Number(options.fall) || limitsNow().fall, guard: Number(options.guard) || limitsNow().guard, front: Number(options.front) || 0,
        buried: Number(options.buried) || 0, hang: Number(options.hang) || 0, toward: Number(options.toward) || 0, bearing: Number(options.bearing) || 0 }, b.transfer);
      // A flight without a form of its own has no body to measure.
      const bodies = new Set(b.items.map((x) => x.id));
      raw.formless = Array.from(b.rows.values()).filter((r) => /^Ifc(Stair|Ramp)Flight$/i.test(r.typ) && !bodies.has(r.id)).map((r) => r.id);
      return resultOf(raw, { datasetId, name: b.ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10, rows: b.rows, fits: b.fits, storeys: b.storeys }, options);
    }
    /**
     * The core's answer in model health's form. @param {any} raw @param {{datasetId?: string, name?: string, seconds?: number, rows?: Map<number, any>, fits?: Set<number>, storeys?: any[]}} [info] fits: the walls and roofs that extend_walls takes @param {{front?: number, bearing?: number, headroom?: number}} [options] as `run`'s @returns {any}
     */
    function resultOf(raw, info = {}, options = {}) {
      const rows = info.rows || new Map();
      const unread = [];
      if (!raw.rooms) unread.push({ why: 'rooms', checks: ['D01', 'D02', 'D03', 'D04', 'D12', 'D13', 'D14'] });
      else if (!raw.covered) unread.push({ why: 'cover', checks: ['D12'] });
      if (raw.stacked && !raw.floors) unread.push({ why: 'floor', checks: ['D13', 'D14'] });
      if (raw.rooms && !raw.entrances) unread.push({ why: 'entrance', checks: ['D03', 'D04'] });
      if (raw.doors && raw.unswung === raw.doors && !options.front) unread.push({ why: 'swing', checks: ['D07'] });
      if (!raw.outer) unread.push({ why: 'ground', checks: ['D08'] });
      if (raw.beams && !options.bearing) unread.push({ why: 'bearing', checks: ['D09'] });
      const free = Number(options.headroom) || headroomNow(); const stairs = headroom.judge(raw.headroom, free); raw.findings.D10 = stairs.low;
      const without = stairs.open.length + (raw.formless || []).length;
      if (without) unread.push({ why: 'headroom', checks: ['D10'], n: without, ...(stairs.measured ? { part: true } : {}) });
      if (!free && stairs.measured) unread.push({ why: 'nolimit', checks: ['D10'] });
      const checks = {};
      for (const c of CHECKS) {
        const list = raw.findings[c.id] || [];
        const found = list.map((x) => { const r = rows.get(x.id) || {}; return { id: x.id, guid: r.guid || '', typ: x.id === null ? 'IfcBuildingStorey' : r.typ || '', namn: x.id === null ? x.storey : [r.namn, x.storey].filter(Boolean).join(', '), detail: x.detail, length: x.length, fall: x.fall, ...(x.sides ? { sides: x.sides } : {}), clear: x.clear, others: namesOf(x.others, rows), parts: x.parts,
          storey: x.storey || '', box: x.box || null, ...(x.amount !== undefined ? { amount: x.amount } : {}), ...(x.to && info.fits && info.fits.has(x.id) && info.fits.has(x.to) ? { to: x.to } : {}), ...(x.rest && info.fits && info.fits.has(x.rest.roof) ? { rest: restOf(x, info) } : {}), ...(x.rooms ? { ids: x.rooms } : {}), ...(x.others ? { with: x.others.map((id) => (rows.get(id) || {}).guid || '#' + id) } : {}) }; });
        checks[c.id] = {
          ...(c.severity === 'info' ? { level: 'info' } : {}), count: list.length, found, ids: list.flatMap((x) => (x.id === null ? x.rooms || [] : [x.id])),
          examples: found.slice(0, EXAMPLES),
        };
      }
      const out = health.resultOf({ checks }, info, CHECKS);
      const skipped = new Set(unread.flatMap((u) => (u.part ? [] : u.checks)));
      // Nothing of the kind in the model: neither passed nor missing.
      const steps = raw.stairs || (raw.formless || []).length;
      const absent = [!steps && 'D05', !steps && !raw.floors && 'D06', !raw.doors && 'D07', !raw.beams && 'D09', !steps && !stairs.measured && 'D10', !raw.roofs && 'D11', !raw.stacked && 'D13', !raw.stacked && 'D14'].filter(Boolean);
      for (const c of out.checks) if (skipped.has(c.id) && c.status === 'pass') c.status = 'unread'; else if (absent.includes(c.id) && c.status === 'pass') c.status = 'off';
      return Object.assign(out, { absent: out.checks.filter((c) => c.status === 'off').map((c) => c.id), rooms: raw.rooms, doors: raw.doors, stairs: raw.stairs, floors: raw.floors, entrances: raw.entrances, unswung: raw.unswung, unread });
    }
    /**
     * The wall that is missing on the floor over a gable, as create_wall takes it: on the storey whose floor it stands on, in that storey's plane; null when no storey is known.
     * @param {any} x a finding of the core with its `rest` @param {any} info @returns {{to: number, wall: any}|null}
     */
    function restOf(x, info) {
      const r = x.rest; const own = (info.storeys || []).find((/** @type {any} */ st) => (st.outlines || []).concat(st.axes || []).some((/** @type {any} */ y) => Number(y.id) === x.id)); if (!own || !own.frame) return null;
      const st = info.storeys.filter((/** @type {any} */ y) => y.frame && y.gid && y.building === own.building && y.frame.origin[2] <= r.lay + 0.05).sort((/** @type {any} */ a, /** @type {any} */ b) => b.frame.origin[2] - a.frame.origin[2])[0] || own;
      const { origin, angle } = st.frame; const [c, s] = [Math.cos(angle), Math.sin(angle)]; const round = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 + 0;
      const at = (/** @type {number[]} */ p) => { const d = [p[0] - origin[0], p[1] - origin[1]]; return [round(c * d[0] + s * d[1]), round(-s * d[0] + c * d[1])]; };
      return { to: r.roof, wall: Object.assign({ storey: st.gid || st.name, start: at(r.from), end: at(r.till), base: round(r.lay - origin[2]), height: LOW }, info.fits.has(x.id) ? { like: x.id } : { thickness: r.width }) };
    }
    /** Elements by their names, or their classes, each once. @param {number[]|undefined} ids @param {Map<number, any>} rows @returns {string[]} */
    const namesOf = (ids, rows) => Array.from(new Set((ids || []).map((id) => { const r = rows.get(id); return r ? r.namn || r.typ : '#' + id; })));
    /** What a check found in an element, in words. @param {{id: string}} c @param {any} x @returns {string} */
    function detailOf(c, x) {
      const n = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
      if (c.id === 'D01' && x.detail) return i18n.t(`designcheck.D01.${x.detail}`, { amount: n(x.amount) });
      if (c.id === 'D06') {
        const sides = x.sides || []; const said = sides.slice(0, 4).map((s) => i18n.t('designcheck.D06.' + (s.hole ? 'hole' : 'edge'), { side: i18n.t('designcheck.D06.side.' + s.side), length: n(s.length), fall: n(s.fall) }));
        if (sides.length === 1) return said[0]; // the one side is the whole of it
        return [i18n.t('designcheck.D06.found', { length: n(x.length), fall: n(x.fall) }), said.concat(sides.length > 4 ? ['…'] : []).join('; ')].filter(Boolean).join(': ');
      }
      if (c.id === 'D07') return i18n.t(`designcheck.D07.${x.detail}`, { names: x.others.slice(0, 4).join(', ') + (x.others.length > 4 ? ' …' : '') });
      if (c.id === 'D08') return x.parts.map((p) => i18n.t(`designcheck.D08.${p.kind}`, { amount: n(p.amount), length: n(p.length) })).join('; ');
      if (c.id === 'D09') return x.parts.map((p) => i18n.t(`designcheck.D09.${p.kind}`, { mm: n(p.amount * 1000) })).join('; ');
      if (c.id === 'D10') return i18n.t('designcheck.D10.' + (x.others.length ? 'found' : 'low'), { height: i18n.formatNumber(x.clear, { minimumFractionDigits: 2, maximumFractionDigits: 3 }), names: x.others.join(', ') });
      if (c.id === 'D11') return i18n.t(`designcheck.D11.${x.detail}`, { amount: n(x.amount), length: n(x.length) });
      if (c.id === 'D12') return i18n.t(`designcheck.D12.${x.detail}`, { amount: n(x.amount) });
      if (c.id === 'D13' || c.id === 'D14') return i18n.t(`designcheck.${c.id}.${x.detail}`, { amount: n(x.amount), name: x.others.join(', ') });
      return x.detail && i18n.has(`designcheck.${c.id}.${x.detail}`) ? i18n.t(`designcheck.${c.id}.${x.detail}`) : '';
    }
    return { limitsNow, headroomNow, CHECKS, FALL, GUARD, HEADROOM: headroom.LIMIT, KIND, facts, factsOf, READ, run, ways, reach, resultOf, detailOf };
  });
})();
