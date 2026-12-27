// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Bygg delar* on an underlay in plan (P-448 to P-452; a PDF page and a scanned drawing P-429): the drawing's lines as walls, openings with doors and windows, columns,
 * slabs, spaces and a grid. The dialog asks which layers and blocks (proposed by their names), or lines pointed at in the plan, become
 * what, on which storey and with which heights; data/drawing-parts finds the parts in a worker; the finds are drawn over the drawing
 * and listed under the underlay, the uncertain ones marked with the reason, each to be left out in the list or by a click in the
 * plan. *Lägg i Ändringar* puts those kept in the change set as steps, to be previewed and approved there as any others: nothing else
 * is written, neither to the model nor to its `_meta`. What is read out of a page or a picture can be marked as not verified, IFC's own
 * way: an approval (IfcApproval) with that status, which Godkännanden and *Färga efter godkännande* find afterwards. The choices are remembered per drawing while the app runs.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/drawing-parts', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/overlays', 'data/drawing-parts', 'data/drawing-finds', 'data/drawings-apart', 'data/underlays', 'data/underlay-drawing', 'viz/ol', 'viz/ol-storey', 'viz/theme', 'ai/model-ops', 'data/drawing-set', 'data/page-storeys', 'data/drawing-halves', 'ui/bearbeta/scale-note'], (base, basic, collapsible, overlays, parts, finds, apart, underlays, underlayDrawing, olMod, olStorey, theme, catalogue, set, pages, halves, scaleNote) => {
    const { h, t, i18n, replace } = base; const { MEASURES, existingOf } = finds;
    const say = (key, params) => t('model.plan.parts.' + key, params);
    /**
     * A scanned sheet in small with a frame and a number at each drawing proposed; a press on one takes it. The list beside it does the same from the keyboard.
     * @param {any[]} items the lines read @param {any[]} drawings @param {string} label @param {(i: number) => void} onPick
     */
    function sheetMap(items, drawings, label, onPick) {
      const NS = 'http://www.w3.org/2000/svg'; const make = (name, attrs) => { const x = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, String(v)); return x; };
      const lines = items.filter((x) => x.pts && x.pts.length > 1); const all = drawings.flatMap((x) => [x.box.slice(0, 2), x.box.slice(2)]).concat(lines.flatMap((x) => x.pts)); const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of all) for (const i of [0, 1]) { box[i] = Math.min(box[i], p[i]); box[i + 2] = Math.max(box[i + 2], p[i]); }
      const WIDTH = 640; const k = WIDTH / Math.max(box[2] - box[0], (box[3] - box[1]) * 1.5, 1e-9); const at = (p) => [(p[0] - box[0]) * k, (box[3] - p[1]) * k];
      const svg = make('svg', { viewBox: `-4 -4 ${(box[2] - box[0]) * k + 8} ${(box[3] - box[1]) * k + 8}`, class: 'dm-sketch dm-sheet-map', preserveAspectRatio: 'xMinYMin meet', role: 'img', 'aria-label': label, 'data-plan-parts-map': '' });
      svg.append(make('path', { d: lines.map((x) => 'M' + x.pts.map((p) => at(p).map((v) => v.toFixed(1)).join(' ')).join('L')).join('') }));
      const marks = drawings.map((x, i) => {
        const [x1, y1] = at([x.box[0], x.box[3]]); const [x2, y2] = at([x.box[2], x.box[1]]); const g = make('g', { class: 'dm-sheet-map-one', 'data-plan-parts-map-drawing': i }); const n = make('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }); n.textContent = String(i + 1);
        g.append(make('rect', { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }), n); g.addEventListener('click', () => onPick(i)); svg.append(g); return g;
      });
      return { node: svg, show: (/** @type {number} */ chosen) => marks.forEach((g, i) => g.classList.toggle('is-chosen', i === chosen)) };
    }
    /** How near (pixels) a click takes a line or a find. */
    const REACH = 8;
    /** How many finds of a kind are listed before Visa alla. */
    const LISTED = 25;
    /** A change set holds this many steps. */
    const MAX_STEPS = catalogue.LIMITS.max_steps;
    /** Finer than this (metres per pixel) the finds have their labels in the plan. */
    const LABELLED = 0.06;
    /** The groups of finds in the list, in their order, and which of the finds they are taken from. */
    const GROUPS = [
      { id: 'wall', from: 'walls' }, { id: 'door', from: 'openings' }, { id: 'window', from: 'openings' }, { id: 'opening', from: 'openings' },
      { id: 'column', from: 'columns' }, { id: 'slab', from: 'slabs' }, { id: 'hole', from: 'holes' }, { id: 'deck', from: 'decks' }, { id: 'canopy', from: 'canopies' }, { id: 'stair', from: 'stairs' }, { id: 'ramp', from: 'ramps' }, { id: 'railing', from: 'rails' }, { id: 'space', from: 'spaces' }, { id: 'axis', from: 'grid' },
    ];
    /** What a click takes first where finds lie on each other. */
    const RANK = { door: 0, window: 0, opening: 0, column: 1, stair: 1, ramp: 1, railing: 1, wall: 2, axis: 3, space: 4, hole: 5, slab: 6, deck: 7, canopy: 8 };
    /** The choices made for a drawing, while the app runs. @type {Map<string, any>} */
    const remembered = new Map();
    /** The texts read of a scanned underlay, by the underlay, as long as the app is open: another dataset or the dialog again does not ask for the reading anew (G537). @type {Map<string, {items: any[], scale: any}>} */
    const textsRead = new Map();
    const copy = (x) => JSON.parse(JSON.stringify(x));
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return /^\d*\.?\d+$/.test(x) ? Number(x) : NaN; };
    const count = (n) => i18n.formatNumber(n);
    const mm = (v) => i18n.formatNumber(Math.round(v * 1000));
    const metres = (v) => i18n.formatNumber(Math.round(v * 100) / 100);

    /**
     * @param {any} ctx the shell's context (ui)
     * @param {{view: any, item: any, name: string, storey: string, host: any, done: () => void, go?: boolean, again?: (measured: boolean) => void, calibrate?: () => void, placed?: () => void, laid?: () => boolean}} o the plan's handle, the underlay with its
     *   name, the storey shown, what the model view gives (`storeys`, `planOf`, `types`, `ops`, `load`, `add`), `done`, called when closed,
     *   `go`: the choices remembered are taken without the dialog, `again`: that done in the plan shown now,
     *   `calibrate`, the person rather measures the scale, `placed`, called when the underlay has got another scale here, and `laid`, whether a person has given it one
     */
    function create(ctx, o) {
      const view = o.view;
      const el = h('div', { class: 'dm-stack-sm dm-parts', 'data-plan-parts': '' });
      const s = {
        /** read, choose, point, find, finds or error */ step: 'read', error: '',
        /** dxf, pdf or scan, and the scale the page says it has. */ from: 'dxf', scale: /** @type {{own: number|null, said: number[], labels?: Record<string, string>}} */ ({ own: null, said: [] }), grain: 0,
        /** A scan's lines, kept so that its texts can be read when asked for, and how many were. */ source: /** @type {any} */ (null), /** Those lines as they were before the letters were taken out. */ lines: /** @type {any[]|null} */ (null), read: -1,
        /** The lines read, and what they say of the scale (data/drawing-scale), for a page or a picture. */ drawn: /** @type {any} */ (null), facts: /** @type {any} */ (null),
        session: /** @type {any} */ (null), summary: /** @type {any} */ (null), finds: /** @type {any} */ (null), choice: /** @type {any} */ (null),
        /** The finds left out. */ off: /** @type {Set<string>} */ (new Set()),
        /** The lines pointed at, and the first corner of a box. */ picked: /** @type {Map<number, number[][][]>} */ (new Map()), box: /** @type {number[]|null} */ (null),
        /** The sections and elevations among the same dataset's pages (data/drawing-set), and what they say the model lacks. */ seen: /** @type {any[]} */ ([]), lacks: /** @type {any} */ (null), /** The dataset they are read from, and the others there are to choose. */ heightsOf: '', others: /** @type {Array<{id: string, name: string}>} */ ([]), told: /** @type {string[]} */ ([]),
        /** The groups unfolded, and those listed whole. */ open: /** @type {Set<string>} */ (new Set()), all: /** @type {Set<string>} */ (new Set()),
      };
      const memo = underlays.keyOf(o.item); const reading = new AbortController();
      let alive = true; let seq = 0; let layer = /** @type {any} */ (null); let ol = /** @type {any} */ (null);
      let pointer = /** @type {any} */ (null); let before = null;
      const toast = (text, kind) => ctx.ui.toast.show(text, { kind });
      const fail = (err) => { D.log('drawing-parts', err); if (!alive) return; s.step = 'error'; s.error = String((err && err.message) || err); render(); };
      const tr = () => underlays.transformOf(o.item);

      // ---- the storey the parts go to, and its plane against the one shown
      function planes(key) {
        const plan = o.host.planOf(key);
        if (key === o.storey || !plan) return { plan, map: undefined, back: (p) => p, turn: 0 };
        const there = olStorey.frameOf(plan);
        return { plan, map: (p) => olStorey.toPlan(there, view.toWorld(p)), back: (p) => view.toPlan(olStorey.toWorld(there, p)), turn: (view.frame.angle - there.angle) * 180 / Math.PI };
      }
      /** The storey's height to the next one above, when that is a storey's height; else 3 m. */
      const storeyHeight = (key, exact = false) => finds.heightOf(o.host.planOf(key), o.host.storeys().map((k) => o.host.planOf(k)), exact);
      function startChoice() {
        const kept = copy(remembered.get(memo) || {});
        // Only the roles the person changed are kept: the rest were guesses, which another scale makes others of.
        for (const k of ['layers', 'blocks']) if (kept[k] && kept.guessed) kept[k] = Object.fromEntries(Object.entries(kept[k]).filter(([n, v]) => v !== kept.guessed[k][n]));
        const c = Object.assign({ from: 'layers', role: 'wall', typed: {}, types: {}, thin: parts.DEFAULTS.minThickness, thick: parts.DEFAULTS.maxThickness, gap: parts.DEFAULTS.outlineGap, mark: s.from !== 'dxf' }, kept, {
          scale: proposedScale(),
          storey: o.storey, layers: Object.assign(guesses(s.summary.layers), kept.layers), blocks: Object.assign(guesses(s.summary.blocks), kept.blocks),
          measures: Object.assign(Object.fromEntries(Object.entries(MEASURES).map(([k, m]) => [k, m.value])), kept.measures) });
        c.guessed = { layers: guesses(s.summary.layers), blocks: guesses(s.summary.blocks) };
        // The drawing chosen by hand stays the storey's; another storey begins with its own plan.
        if (c.typed.drawing !== c.storey) { c.typed = Object.assign({}, c.typed, { drawing: '' }); c.drawing = s.whole && s.whole.joined.length ? -1 : apart.which(s.summary.drawings, o.item, c.storey); }
        if (c.heights === undefined) c.heights = s.seen.length > 0;
        propose(c); return c;
      }
      const guesses = (/** @type {any[]} */ list) => Object.fromEntries(list.map((x) => [x.name, x.guess || '']));
      /** The drawing's layers proposed anew in another scale: what the person has not changed follows. @param {any} c the choice, with its new scale */
      async function rescaled(c) {
        const scale = c.scale; const session = await parts.open(s.drawn, tr().factor / o.item.scale * scale); if (!alive || c.scale !== scale) { session.close(); return false; }
        s.session.close(); s.session = session; s.summary = session.summary;
        for (const k of ['layers', 'blocks']) { const now = guesses(s.summary[k]); for (const [n, v] of Object.entries(now)) if (!(n in c[k]) || c[k][n] === c.guessed[k][n]) c[k][n] = v; c.guessed[k] = now; }
        return true;
      }
      /** The model's storeys as the drawings are set against them. */
      const storeysNow = () => o.host.storeys().map((key) => ({ key, plan: o.host.planOf(key) })).filter((x) => x.plan);
      const beside = (c) => finds.gridsBeside(storeysNow(), o.host.ops(), c.storey, o.host.planOf(o.storey), say('grid.name'));
      /** The heights nobody has typed: the sections' and elevations', else the model's own. @param {any} c @returns {string[]} where they come from */
      function propose(c) {
        if (!c.typed.wallHeight) c.measures.wallHeight = storeyHeight(c.storey);
        if (!c.typed.stairRise) c.measures.stairRise = storeyHeight(c.storey, true);
        if (!c.typed.slabThickness) c.measures.slabThickness = MEASURES.slabThickness.value;
        const at = c.heights && s.seen.length ? o.host.planOf(c.storey) : null; if (!at) return [];
        const got = set.measures(s.seen, at, storeysNow(), c.typed); if (got.wallHeight) c.measures.wallHeight = got.wallHeight; if (got.slabThickness) c.measures.slabThickness = got.slabThickness; const split = s.seen.filter((x) => x.scan && x.from.part).map((x) => x.from.page).join(', '); return got.notes.concat(split ? [t('drawing.heights.note.split', { pages: split })] : []);
      }
      /** The sections and elevations of the same PDF, read once when Bygg delar opens; one that cannot be read stops nothing. */
      async function readSet(id = o.item.dataset, session = s.session) {
        const datasets = D.require('data/datasets'); s.seen = []; s.heightsOf = id; const ds = await datasets.get(id); if (!ds) return; const own = id === o.item.dataset;
        if (own && o.item.kind === 'image') return; if (own && o.item.kind === 'pdf' && (await underlays.filesOf(ds, 'pdf')).reduce((n, x) => n + x.pages, 0) < 2) return; if (own && o.item.kind === 'dxf' && !(session && (session.summary.drawings || []).length > 1)) return;
        await o.host.load(); s.seen = (await set.gather(ds, { known: storeysNow().map((x) => x.plan.name), signal: reading.signal })).seen;
      }
      /** What the drawings say that neither the model nor the change set has. */
      async function lookSet(found = s.finds) {
        if (!s.seen.length || !s.choice.heights) { s.lacks = null; return; }
        const own = found && s.choice.storey === o.storey && s.choice.from === 'layers' && !o.host.ops().length ? new Map([[o.storey, found]]) : undefined; const plans = await set.plansOf(storeysNow(), o.host.underlays ? await o.host.underlays() : [], s.seen, { signal: reading.signal, given: own });
        const got = set.against(s.seen, { storeys: storeysNow(), hasRoof: await o.host.roofed(), plans }); const ops = o.host.ops(); const waits = (x) => ops.some((op) => op && op.tool === x.tool && (x.tool === 'create_storeys_and_grid' ? (op.storeys || []).some((y) => x.args.storeys.some((z) => z.name === y.name)) : x.tool === 'create_roof' ? op.shape === x.args.shape && op.storey === x.args.storey : op.storey === x.args.storey && op.name !== say('find.deck')));
        s.lacks = Object.assign(got, { steps: got.steps.filter((x) => !waits(x)) });
      }
      /** Which of the file's drawings lies where the model has it, in the underlay as it is: noted when it was moved here, else the plan nearest the storey's parts. */
      const lying = () => finds.lying(s.summary.drawings, o.item, o.host.planOf(o.storey));
      /** Moves the underlay so that a drawing of the file lies where the model has it. @param {number} i @returns {boolean} whether it moved */
      function lay(i) {
        // A sheet's drawing chosen by hand stays the underlay's.
        if ((o.item.kind === 'pdf' || s.from === 'scan') && s.choice.typed.drawing && s.summary.drawings[i]) o.item.drawing = i;
        const got = finds.laid(s.summary.drawings, o.item, o.host.planOf(o.storey), i); if (!got) return false;
        o.item.drawing = i; if (!got.moved) return false;
        o.item.origin = got.origin;
        return true;
      }
      /** The scale to begin with: the page's own where nobody has given the underlay another, else the one it lies in. */
      const proposedScale = () => (s.scale.own && !(o.laid && o.laid()) ? s.scale.own : o.item.scale);
      const ratio = (n) => '1:' + i18n.formatNumber(n, { maximumFractionDigits: n < 20 ? 2 : 0 });
      /** A scale in words: a picture's by the sheet it is of, since a pixel has no size of its own. */
      const scaleName = (n) => (s.scale.labels || {})[n] || (o.item.kind === 'image' ? '' : ratio(n));
      const remember = () => remembered.set(memo, copy(s.choice));
      /** The roles chosen, by what they are taken from. @param {any} c */
      const rolesOf = (c) => new Set((c.from === 'lines' ? [c.role] : Object.values(c.layers)).concat(Object.values(c.blocks)).filter(Boolean));

      // ---- the dialog
      const roleOptions = (list) => [{ value: '', label: say('role.none') }].concat(list.map((r) => ({ value: r, label: say('role.' + r) })));
      /** What a layer or a block holds, in words. */
      const holds = (x) => (x.count !== undefined ? [say('has.inserts', { n: count(x.count) }), x.size ? `${mm(x.size[0])} × ${mm(x.size[1])} mm` : '']
        : ['lines', 'closed', 'blocks', 'texts'].map((k) => (x[k] ? say('has.' + k, { n: count(x[k]) }) : ''))).filter(Boolean).join(', ');
      /** Asks what the lines become. */
      async function choose() {
        if (!s.summary) return;
        stopPointing();
        const c = copy(s.choice);
        const source = h('div', { class: 'dm-stack-sm' }); const measures = h('div', { class: 'dm-row-wrap dm-parts-measures' }); const none = h('p', { class: 'dm-small dm-parts-why', role: 'status' });
        let first = copy({ layers: c.layers, blocks: c.blocks });
        // What has a role proposed or chosen comes first, so that a drawing with many layers shows what will be built.
        const table = (kind, roles) => h('div', { class: 'dm-parts-table', ['data-plan-parts-' + kind]: '' }, s.summary[kind].slice().sort((a, b) => Number(!first[kind][a.name]) - Number(!first[kind][b.name])).map((x) => h('div', { class: 'dm-parts-row' },
          h('div', { class: 'dm-parts-what' }, h('span', { text: x.name }), h('span', { class: 'dm-help dm-xs', text: holds(x) })),
          basic.select('', roleOptions(roles), c[kind][x.name], (v) => { c[kind][x.name] = v; drawMeasures(); }, { 'aria-label': say('role.of', { name: x.name }), 'data-plan-parts-role': x.name }))));
        const layersNow = () => table('layers', parts.ROLES); const blocksNow = () => (s.summary.blocks.length ? [h('strong', { class: 'dm-small', text: say('blocks') }), table('blocks', parts.BLOCK_ROLES)] : []);
        const drawSource = () => replace(source, c.from === 'layers' ? [h('strong', { class: 'dm-small', text: say('layers') }), layersNow()]
          : basic.select(say('lines.role'), roleOptions(parts.ROLES.filter((r) => r !== 'label')).slice(1), c.role, (v) => { c.role = v; drawMeasures(); }, { help: say('lines.help'), 'data-plan-parts-lines-role': '' }), blocksNow());
        const field = (id, value, onValue, attrs) => {
          const input = /** @type {any} */ (h('dm-input', Object.assign({ label: say('m.' + id), value: metres(value), inputmode: 'decimal', 'data-plan-parts-measure': id }, attrs)));
          input.addEventListener('input', () => { const v = numberOf(input.value); const ok = v > 0 && v <= 100; if (ok) { input.removeAttribute('error'); onValue(v); } else input.setAttribute('error', say('m.bad')); });
          return input;
        };
        const heightsNow = h('div', { class: 'dm-stack-xs', role: 'status', 'data-plan-parts-heights-from': '' }); const heights = /** @type {any} */ (h('dm-switch', { label: say('heights'), title: say('heights.tip'), 'data-plan-parts-heights': '' }));
        heights.checked = !!c.heights; heights.addEventListener('change', () => { c.heights = !!heights.checked; drawMeasures(); });
        // The sections can lie in another file than the plan.
        const pick = !s.others.length ? null : basic.select(say('heights.of'), [{ value: o.item.dataset, label: say('heights.own') }].concat(s.others.map((x) => ({ value: x.id, label: x.name }))), s.heightsOf || o.item.dataset, (v) => {
          replace(heightsNow, pick, h('p', { class: 'dm-help dm-small', text: t('pagestoreys.level.reading') }));
          readSet(v).catch((err) => { D.log('drawing-parts', 'sections', err); }).then(() => { if (!alive) return; c.heights = s.seen.length > 0; heights.checked = c.heights; drawMeasures(); });
        }, { title: say('heights.of.tip'), 'data-plan-parts-heights-of': '' });
        const drawMeasures = () => {
          const from = propose(c); replace(heightsNow, pick, s.seen.length ? heights : pick && s.heightsOf !== o.item.dataset ? h('p', { class: 'dm-help dm-small', 'data-plan-parts-heights-none': '', text: say('heights.none') }) : null, from.map((text) => h('p', { class: 'dm-help dm-small', text })));
          const roles = rolesOf(c);
          none.textContent = roles.size ? '' : say('none'); none.hidden = roles.size > 0; heightsNow.hidden = !heightsNow.childNodes.length;
          replace(measures, Object.entries(MEASURES).filter(([, m]) => m.roles.some((r) => roles.has(r))).map(([k]) => field(k, c.measures[k], (v) => { c.measures[k] = v; c.typed[k] = true; })));
        };
        drawSource(); drawMeasures();
        const mark = /** @type {any} */ (h('dm-switch', { label: say('mark'), title: say('mark.tip'), 'data-plan-parts-mark': '' }));
        mark.checked = !!c.mark; mark.addEventListener('change', () => { c.mark = !!mark.checked; });
        // A page's lines are as large as its scale says: chosen here among what the page says, or measured with Kalibrera.
        const exact = h('p', { class: 'dm-help dm-small', 'data-plan-parts-exact': '' });
        const tellExact = () => { exact.textContent = say(s.from === 'pdf' ? 'exact.pdf' : 'exact.scan', { mm: count(Math.max(1, Math.round(s.grain * (underlays.UNITS[o.item.units] || 1) * c.scale * 1000))) }); };
        const hint = s.facts ? scaleNote.suggested(o.item, s.facts) : null;
        const scales = Array.from(new Set([c.scale, o.item.scale].concat(s.scale.own || [], s.scale.said, hint ? hint.scale : []))).sort((a, b) => a - b);
        let done = /** @type {(value: any) => void} */ (() => {}); const image = o.item.kind === 'image'; const scaleText = s.scale.own ? 'scale.said' : o.laid && o.laid() ? (image ? '' : 'scale.laid') : image ? 'scale.image' : 'scale.unknown';
        // What the scale makes of the doors and of the whole, and the way on when no building is like that (P-2999).
        const sized = h('div', { 'data-plan-parts-sized': '' });
        // The note says the same and more when the size is unreasonable.
        const plain = scaleText ? h('p', { class: 'dm-help dm-small', 'data-plan-parts-scale-text': '', text: say(scaleText, { n: scaleName(s.scale.own || o.item.scale) }) }) : null;
        const tellSized = () => { if (plain && s.facts) plain.hidden = !!scaleNote.words(o.item, s.facts, c.scale).odd; replace(sized, scaleNote.create({ item: o.item, facts: s.facts, scale: c.scale, always: image && !(o.laid && o.laid()), use: (n) => { const list = /** @type {any} */ (scaleRow).querySelector('[data-plan-parts-scale]'); if (list) list.value = String(n); toScale(n); }, calibrate: o.calibrate ? () => done('calibrate') : undefined })); };
        const toScale = (/** @type {number} */ n) => { c.scale = n; tellExact(); tellSized(); rescaled(c).then((now) => { if (now) { first = copy({ layers: c.layers, blocks: c.blocks }); drawSource(); drawMeasures(); } }).catch(fail); };
        const scaleRow = s.from === 'dxf' ? null : h('div', { class: 'dm-stack-sm' },
          scales.length > 1 ? basic.select(say('scale'), scales.map((n) => ({ value: String(n), label: [scaleName(n), n === s.scale.own ? say('scale.own') : n === o.item.scale ? say('scale.now') : hint && n === hint.scale ? t('model.plan.scale.by.' + hint.by) : ''].filter(Boolean).join(', ') || ratio(n) })), String(c.scale), (v) => { toScale(Number(v)); }, { title: say('scale.tip'), 'data-plan-parts-scale': '' }) : null, sized,
          plain, exact,
          // A picture's letters are no texts until they are read: the reading asks before it fetches anything.
          s.source ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: say('texts'), icon: 'scan-line', size: 'sm', title: say('texts.tip'), 'data-plan-parts-texts': '', onClick: () => done('texts') }), s.read >= 0 ? h('span', { class: 'dm-help dm-small', role: 'status', text: say('texts.n', { n: count(s.read) }) }) : null) : null);
        if (scaleRow) { tellExact(); tellSized(); }
        // Several drawings beside each other in the file: the one to read.
        const drawings = s.summary.drawings || []; const proposed = apart.isGuess(drawings) ? apart.likely(drawings, c.storey) : -1; const where = h('p', { class: 'dm-help dm-small', role: 'status', 'data-plan-parts-drawing-text': '' });
        const which = /** @type {any} */ (basic.select(say('drawing'), [{ value: '', label: say('drawing.all') }].concat(drawings.map((x, i) => ({ value: String(i), label: [x.name || say('drawing.n', { n: i + 1 }), i === proposed ? say('drawing.proposed') : ''].filter(Boolean).join(', ') }))), '',
          (v) => { c.drawing = v === '' ? -1 : Number(v); c.typed = Object.assign({}, c.typed, { drawing: c.storey }); tellWhich(); }, { title: say('drawing.tip'), 'data-plan-parts-drawing': '' }));
        // A scanned sheet's drawings may have no title read: where each one lies is seen, and the one pressed is taken.
        const map = s.from === 'scan' && drawings.length ? sheetMap(s.source.items || [], drawings, say('drawing.map'), (i) => { which.value = String(i); which.dispatchEvent(new Event('change', { bubbles: true })); }) : null;
        const tellWhich = () => {
          const d = drawings[c.drawing]; const side = (k) => metres((d.box[k + 2] - d.box[k]) * tr().factor);
          which.value = d ? String(c.drawing) : ''; if (map) map.show(c.drawing);
          where.textContent = !d && apart.isGuess(drawings) ? apart.told(drawings, c.storey) + ' ' + say('drawing.guess') : !d ? say('drawing.all.help') : !d.offset ? say('drawing.stays', { x: side(0), y: side(1) }) : lying() !== c.drawing ? say('drawing.moves') : say('drawing.lies');
        };
        if (drawings.length) tellWhich();
        const body = h('div', { class: 'dm-stack', 'data-plan-parts-dialog': '' },
          h('p', { class: 'dm-help dm-small', text: say(s.from === 'pdf' ? 'help.pdf' : s.from === 'scan' ? 'help.scan' : 'help') }),
          scaleRow,
          drawings.length ? h('div', { class: 'dm-stack-sm' }, which, map && map.node, where) : null,
          s.summary.cut ? h('p', { class: 'dm-error dm-small', text: say('cut') }) : null,
          h('div', { class: 'dm-row-wrap dm-parts-measures' },
            basic.select(say('from'), ['layers', 'lines'].map((v) => ({ value: v, label: say('from.' + v) })), c.from, (v) => { c.from = v; drawSource(); drawMeasures(); }, { title: say('from.tip'), 'data-plan-parts-from': '' }),
            basic.select(say('storey'), o.host.storeys().map((k) => ({ value: k, label: k })), c.storey, (v) => { c.storey = v; if (!c.typed.drawing) { c.drawing = apart.which(drawings, o.item, v); if (drawings.length) tellWhich(); } drawMeasures(); }, { title: say('storey.tip'), 'data-plan-parts-storey': '' })),
          source, none, heightsNow, measures, mark,
          collapsible.create({ heading: say('more'), closed: true, attrs: { 'data-plan-parts-more': '' } }, h('p', { class: 'dm-help dm-xs', text: say('more.help') }),
            h('div', { class: 'dm-row-wrap dm-parts-measures' }, field('thin', c.thin, (v) => { c.thin = v; }), field('thick', c.thick, (v) => { c.thick = v; }), field('gap', c.gap, (v) => { c.gap = v; }))));
        const ok = await overlays.dialog.open({ title: say('title', { name: o.name }), size: 'lg', body: (finish) => { done = finish; return body; }, actions: [{ label: t('common.cancel'), value: false }, { label: say('go'), variant: 'primary', value: true, primary: true }] });
        // The plan was made anew while the dialog stood open (a tablet turned): what was chosen goes on in the one shown now.
        if (!alive) { if ((ok === true || ok === 'calibrate') && o.again) { s.choice = c; remember(); o.again(ok === 'calibrate'); } return; }
        if (ok === 'calibrate') { /** @type {any} */ (o.calibrate)(); return; }
        if (ok === 'texts') { s.choice = c; await readTexts(); if (alive) await choose(); return; }
        if (!ok) { if (s.finds) startToggling(); else if (s.step === 'point') startPointing(); else close(); return; }
        s.choice = c; await chosen();
      }
      /** What was chosen taken: the underlay in its scale, and the finds looked for or the lines pointed at. */
      async function chosen() {
        const c = s.choice; remember();
        const chose = o.item.drawing; const laid = lay(c.drawing) || chose !== o.item.drawing; const scaled = c.scale !== o.item.scale; o.item.scale = c.scale;
        if ((laid || scaled) && o.placed) o.placed();
        // In a size no building has no layer is guessed to be anything: what is found then, nothing, is told with the scale and Kalibrera.
        if (!rolesOf(c).size && !(s.facts && scaleNote.words(o.item, s.facts, o.item.scale).odd)) { toast(say('none'), 'warn'); close(); return; }
        if (c.from === 'lines') { s.step = 'point'; s.finds = null; startPointing(); draw(); render(); return; }
        await find(); if (!alive || s.step !== 'finds') return;
        // What was found is under the underlay's own row, and below the strip's edge on a small screen.
        const sum = el.querySelector('[data-plan-parts-sum]'); if (sum && el.isConnected) sum.scrollIntoView({ block: 'start' });
      }

      /** A scan's texts, read by the app's text reading after its own questions (the language, and the component's consent), among the drawing's. */
      async function readTexts() {
        const ocr = D.require('engines/ocr');
        const got = await D.require('ui/kinds/ocr-dialog').open({ ui: { dialog: overlays.dialog, button: basic.button, toast: ctx.ui.toast } }, { title: say('texts'), lead: say('texts.lead'), progress: () => t('ocr.running'),
          run: (how) => underlayDrawing.texts(o.item, (picture) => ocr.read(picture, { language: how.language, words: true, sparse: true }), reading.signal) });
        if (!got || !alive) return;
        textsRead.set(memo, got); takeTexts(got);
        if (got.scale.said.length) s.choice.scale = proposedScale();
        const session = await parts.open(s.source, tr().factor / o.item.scale * s.choice.scale);
        if (!alive) { session.close(); return; }
        const had = s.summary.drawings.length; s.session.close(); s.session = session; s.summary = session.summary;
        // With the titles read a sheet can be told apart otherwise: the drawing taken before is asked for again.
        if (s.summary.drawings.length !== had) { s.choice.typed = Object.assign({}, s.choice.typed, { drawing: '' }); s.choice.drawing = apart.which(s.summary.drawings, Object.assign({}, o.item, { drawing: undefined }), s.choice.storey); }
        for (const x of s.summary.layers) if (!(x.name in s.choice.layers) || (x.guess === 'label' && !s.choice.layers[x.name])) s.choice.layers[x.name] = x.guess || '';
      }
      /** The texts read put among the drawing's lines, in place of the strokes they are made of. @param {{items: any[], scale: any}} got */
      function takeTexts(got) {
        s.lines = s.lines || s.source.items; const items = D.require('data/scan-lines').withoutLetters(s.lines, got.items); let id = s.lines.reduce((m, x) => Math.max(m, x.id), 0);
        for (const x of got.items) items.push(Object.assign({}, x, { id: ++id }));
        s.source.items = items; s.read = got.items.length;
        if (got.scale.said.length) s.scale = got.scale;
      }

      // ---- lines pointed at
      const reach = () => REACH * (view.map.getView().getResolution() || 1);
      function use(tool) { if (!pointer) before = view.tool(); pointer = tool; view.setTool(tool); }
      function stopPointing() { if (pointer && view.tool() === pointer) view.setTool(before); pointer = null; before = null; }
      const onEscape = (fn) => (ev) => { if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); fn(); } };
      function startPointing() {
        s.box = null;
        use({ click: (x, y) => { point(view.map.getCoordinateFromPixel([x, y])).catch(fail); }, key: onEscape(() => { if (s.box) { s.box = null; draw(); render(); } else close(); }) });
      }
      /** A click on a line takes it or lets it go; one beside every line starts a box, and the next ends it. @param {number[]} q */
      async function point(q) {
        const { from, to, factor } = tr();
        if (s.box) {
          const a = s.box; s.box = null;
          const [x0, x1, y0, y1] = [Math.min(a[0], q[0]), Math.max(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[1], q[1])];
          // The box is the plan's, and the drawing may lie turned under it: a box around it there, then what is truly in this one.
          const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(from); const xs = c.map((p) => p[0]); const ys = c.map((p) => p[1]);
          const got = await s.session.pick({ box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
          for (const x of got) if (x.lines.every((l) => l.map(to).every((p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1))) s.picked.set(x.id, x.lines);
        } else {
          const got = await s.session.pick({ at: from(q), reach: reach() / factor });
          if (!got.length) s.box = q.slice(0, 2);
          for (const x of got) if (s.picked.has(x.id)) s.picked.delete(x.id); else s.picked.set(x.id, x.lines);
        }
        if (alive) { draw(); render(); }
      }

      // ---- the finds
      const sizesOf = () => (s.finds ? parts.sizesOf(s.finds) : { walls: [], fills: [] });
      // A type the change set makes has a ref of its own there, which other steps handed over at once cannot name.
      const typesOf = (kind) => o.host.types().filter((x) => x.kind === kind && x.ref && !/^new-/.test(String(x.ref)));
      const typeName = (x) => finds.typeName(x, s.choice.measures);
      /** The type of each size: the one chosen before, the model's own that fits, and for a door or a window without one a new. */
      const chosenTypes = () => finds.chosenTypes(s.finds, typesOf, s.choice.types, s.choice.measures);
      /** An opening in a wall the change set has drafted waits until the wall is approved. */
      const drafted = (x) => !!x.wall && typeof x.wall.model === 'string';
      const free = (x) => !x.exists && !drafted(x);
      const listOf = (g) => (g.id === 'axis' ? (s.finds.grid ? s.finds.grid.axes : []) : (s.finds[g.from] || []).filter((x) => x.kind === g.id));
      const allOf = () => (s.finds ? GROUPS.flatMap(listOf) : []);
      const isKept = (x) => free(x) && !s.off.has(x.id) && (!x.wall || !x.wall.find || !s.off.has(x.wall.find)) && (!x.slab || !s.off.has(x.slab));
      async function find() {
        const my = ++seq; const c = s.choice; const it = o.item;
        s.step = 'find'; s.finds = null; draw(); render();
        try {
          await o.host.load();
          const p = planes(c.storey);
          const place = { origin: it.origin, factor: tr().factor, angle: (Number(it.rotation) || 0) * Math.PI / 180, swapped: !!it.swapped }; const area = c.from !== 'lines' && s.summary.drawings[c.drawing] ? apart.areaOf(s.summary.drawings[c.drawing], tr().factor) : null; const had = existingOf(p.plan, o.host.ops(), c.storey, p.back);
          const finds = await s.session.recognise({ place, layers: c.layers, blocks: c.blocks, area,
            picked: c.from === 'lines' ? { ids: Array.from(s.picked.keys()), role: c.role } : null, tolerances: { minThickness: c.thin, maxThickness: Math.max(c.thick, c.thin), outlineGap: c.gap }, rise: c.measures.stairRise, existing: Object.assign(had, { lines: beside(c).lines }) });
          if (!alive || my !== seq) return;
          const high = s.seen.length && c.heights && p.plan; const axes = high ? pages.axesOf(storeysNow().map((x) => x.plan), o.host.planOf(o.storey)) : []; s.told = high ? set.liftNotes(set.lift(finds, s.seen, p.plan.name, axes)) : [];
          // What the plan says of the floor itself: openings, rooms at other levels, ramps, railings and a roof's parapet.
          if (p.plan && c.from !== 'lines') s.told.push(...set.tell(finds, await s.session.lines(), { place, area, plan: p.plan, seen: high ? s.seen : null, axes, had }));
          await lookSet(finds); if (!alive || my !== seq) return;
          s.finds = finds; s.step = 'finds'; s.all.clear(); s.open.clear(); if (s.lacks && s.lacks.steps.length) s.open.add('set');
          s.off = new Set(allOf().filter((x) => x.off).map((x) => x.id));
          startToggling(); draw(); render(); lookAt();
        } catch (err) { if (my === seq) fail(err); }
      }
      /** The plan goes to where all the finds are seen, when some lie outside it: an underlay beside the house has its own there (G556). */
      function lookAt() {
        const ext = layer && layer.getSource().getExtent(); const map = view.map; const now = map.getView(); const size = map.getSize();
        if (!ext || ol.extent.isEmpty(ext) || !size || ol.extent.containsExtent(now.calculateExtent(size), ext)) return;
        now.fit(ol.extent.buffer(ext, 1), { size, padding: [24, 24, 24, 24] });
      }
      /** While the finds show, a click on one in the plan leaves it out or takes it back. */
      function startToggling() {
        use({ click: (x, y) => { const f = findAt(view.map.getCoordinateFromPixel([x, y])); if (f) toggle(f.id); }, key: onEscape(close) });
      }
      function findAt(q) {
        const r = reach(); let best = null;
        for (const ft of layer ? layer.getSource().getFeaturesInExtent([q[0] - r, q[1] - r, q[0] + r, q[1] + r]) : []) {
          const x = ft.get('dmFind'); if (!x) continue;
          const g = ft.getGeometry(); const near = g.getClosestPoint(q);
          if (!g.intersectsCoordinate(q) && Math.hypot(near[0] - q[0], near[1] - q[1]) > r) continue;
          if (!best || RANK[x.kind] < RANK[best.kind]) best = x;
        }
        return best;
      }
      /** Leaves a find out or takes it back. @param {string} id @param {boolean} [on] */
      function toggle(id, on) {
        const x = allOf().find((y) => y.id === id); if (!x || !free(x)) return;
        if (on === undefined ? s.off.has(id) : on) s.off.delete(id); else s.off.add(id);
        draw(); render();
      }
      const reasons = (x) => (x.exists ? ['exists'] : drafted(x) ? ['drafted'] : x.why).map((w) => say('why.' + w));
      const { labelOf } = finds;
      /** The approval that says that nobody has verified the parts yet: found and changed in Godkännanden once somebody has. */
      const markOf = () => { const d = new Date(); const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-'); return { name: say('mark.name', { name: o.name }), status: say('mark.status'), description: say('mark.why.' + s.from, { name: o.name, scale: ratio(o.item.scale) }), date: day }; };
      /** The finds kept as steps, as many as the change set has room for. */
      function stepsNow() {
        const c = s.choice; const p = planes(c.storey);
        return parts.steps(s.finds, Object.assign({ keep: isKept, storey: c.storey, map: p.map, turn: p.turn, room: Math.max(0, MAX_STEPS - o.host.ops().length), types: chosenTypes(), newTypes: o.host.types(),
          existingWalls: existingOf(p.plan, o.host.ops(), c.storey, p.back).walls.map((w) => w.pts), gridName: beside(c).name, spaceName: t('model.edit.space.name.default'), deckName: say('find.deck'), canopyName: say('find.canopy'), parapetName: say('parapet.name'), slabUnder: (ring) => set.slabUnder(p.plan, p.map ? ring.map(p.map) : ring), typeName, spaceHeight: null, mark: c.mark ? markOf() : null }, c.measures));
      }
      /** The openings kept that have no floor in the model to go through yet. */
      const holesWaiting = () => { const p = planes(s.choice.storey); return s.finds.holes.filter((x) => x.slab === undefined && isKept(x) && set.slabUnder(p.plan, p.map ? x.ring.map(p.map) : x.ring) === null).length; };
      /** Puts the finds kept in the change set: whole or not at all; what had no room is looked for again. */
      function add() {
        const got = stepsNow();
        if (!got.steps.length) return null;
        const out = o.host.add(got.steps);
        if (out.refused) { toast(say('refused', { error: out.refused.error }), 'error'); return out; }
        toast(say('added', { n: count(out.added) }), 'ok');
        if (got.rest || got.leftOut.open) find(); else close();
        return out;
      }

      /** What the sections and elevations say and the model lacks (floors, roof, storeys), put in the change set. */
      async function addLacking() {
        const steps = s.lacks ? set.flat(s.lacks.steps) : []; if (!steps.length) return null;
        const out = o.host.add(steps); if (out.refused) { toast(say('refused', { error: out.refused.error }), 'error'); return out; }
        toast(say('added', { n: count(out.added) }), 'ok'); await lookSet(); if (alive) render(); return out;
      }

      // ---- drawn over the plan
      let tk = /** @type {any} */ (null); let tkOf = ''; const styles = new Map();
      const stateOf = (x) => (!free(x) ? 'exists' : !isKept(x) ? 'off' : x.sure ? 'sure' : 'unsure');
      function styleOf(ft, resolution) {
        // The colours of the theme shown: another chosen meanwhile draws the parts anew.
        const shown = D.require('ui/theme').effective(); if (shown !== tkOf) { tkOf = shown; tk = null; styles.clear(); }
        const x = ft.get('dmFind'); const state = x ? stateOf(x) : 'picked'; const opening = !!x && RANK[x.kind] === 0; const outline = !!x && (['slab', 'hole', 'deck', 'canopy'].includes(x.kind));
        const near = x && resolution < LABELLED && state !== 'off' && state !== 'exists';
        const tag = near ? (x.kind === 'axis' ? x.tag : x.kind === 'space' ? [x.number, x.name].filter(Boolean).join(' ') : '') : '';
        const label = tag + (near && state === 'unsure' ? (tag ? ' ?' : '?') : '');
        const key = [state, opening, outline, x && x.kind === 'space', label].join('|');
        if (styles.has(key)) return styles.get(key);
        if (!tk) tk = theme.tokens();
        const quiet = state === 'off' || state === 'exists'; const color = state === 'unsure' ? tk.warn : quiet ? tk.faint : tk.accent;
        const made = new ol.style.Style({ zIndex: x ? 10 - RANK[x.kind] : 1,
          stroke: new ol.style.Stroke({ color, width: quiet ? 1 : 2, lineDash: state === 'unsure' ? [6, 4] : state === 'off' ? [2, 4] : undefined }),
          fill: new ol.style.Fill({ color: opening && !quiet ? tk.background : olMod.rgba(color, state === 'off' ? 0 : outline ? 0.06 : 0.25) }),
          image: new ol.style.Circle({ radius: 4, stroke: new ol.style.Stroke({ color, width: 2 }), fill: new ol.style.Fill({ color: quiet ? tk.background : color }) }),
          text: label ? new ol.style.Text({ text: label, font: `600 12px ${tk.font}`, overflow: true, offsetY: x.kind === 'space' ? -12 : 0, fill: new ol.style.Fill({ color: state === 'unsure' ? tk.warn : tk.text }), stroke: new ol.style.Stroke({ color: tk.background, width: 3 }) }) : undefined });
        styles.set(key, made);
        return made;
      }
      /** The band of a wall or an opening: its axis with its thickness. */
      function band(a, b, w) {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const n = [-(b[1] - a[1]) / l * w / 2, (b[0] - a[0]) / l * w / 2];
        const p = (q, k) => [q[0] + k * n[0], q[1] + k * n[1]];
        return new ol.geom.Polygon([[p(a, 1), p(b, 1), p(b, -1), p(a, -1), p(a, 1)]]);
      }
      /** The band of a curved wall: along the points of its line, across each by the bisector there. */
      function bow(pts, w) {
        const side = (k) => pts.map((p, i) => { const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - k * (b[1] - a[1]) / l * w / 2, p[1] + k * (b[0] - a[0]) / l * w / 2]; });
        const ring = side(1).concat(side(-1).reverse()); return new ol.geom.Polygon([ring.concat([ring[0]])]);
      }
      const shapeOf = (x) => (x.kind === 'wall' ? (x.through ? bow(parts.axisOf(x), x.t) : band(x.start, x.end, x.t)) : x.through ? bow(parts.axisOf({ start: x.pts[0], through: x.through, end: x.pts[1] }), x.t) : x.pts ? band(x.pts[0], x.pts[1], x.t) : x.kind === 'axis' ? new ol.geom.LineString([x.start, x.end]) : x.kind === 'railing' ? new ol.geom.LineString(x.line) : x.kind === 'ramp' ? new ol.geom.GeometryCollection([new ol.geom.Polygon([x.ring.concat([x.ring[0]])])].concat(wayOf(x)))
        : x.kind === 'stair' ? new ol.geom.GeometryCollection(x.rings.map((r) => new ol.geom.Polygon([r.concat([r[0]])])).concat(wayOf(x))) : x.kind === 'space' ? new ol.geom.Point(x.at) : new ol.geom.Polygon([x.ring.concat([x.ring[0]])]));
      /** A stair's walking line, with an arrow where it ends. */
      function wayOf(x) {
        const line = x.line; const [p, q] = line.slice(-2); const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const a = x.spiral ? 0.15 : Math.min(0.2, l / 3);
        const barb = (k) => [q[0] - a * u[0] - k * a * 0.5 * u[1], q[1] - a * u[1] + k * a * 0.5 * u[0]];
        return [new ol.geom.LineString(line), new ol.geom.LineString([barb(1), q, barb(-1)])];
      }
      /** The plan's own layer of this panel: the lines pointed at, or the finds. */
      function draw() {
        if (!layer) return;
        const out = [];
        if (s.step === 'point') {
          const { to } = tr();
          for (const lines of s.picked.values()) for (const l of lines) out.push(new ol.Feature(l.length > 1 ? new ol.geom.LineString(l.map(to)) : new ol.geom.Point(to(l[0]))));
          if (s.box) out.push(new ol.Feature(new ol.geom.Point(s.box)));
        } else for (const x of allOf()) { const ft = new ol.Feature(shapeOf(x)); ft.set('dmFind', x, true); out.push(ft); }
        layer.getSource().clear(true); layer.getSource().addFeatures(out);
      }
      /** The plan moves to a find. */
      function goTo(x) { const v = view.map.getView(); v.setCenter(ol.extent.getCenter(shapeOf(x).getExtent())); if ((v.getResolution() || 0) > 0.02) v.setResolution(0.015); }

      // ---- the panel under the underlay
      const order = (x) => (!free(x) ? 2 : x.sure ? 1 : 0);
      function row(x) {
        const sw = /** @type {any} */ (h('dm-switch', { label: labelOf(x), disabled: free(x) ? null : '', 'data-plan-parts-find': x.id }));
        sw.checked = isKept(x);
        sw.addEventListener('change', () => toggle(x.id, !!sw.checked));
        const why = reasons(x); const about = finds.aboutOf(x); const high = x.heightFrom ? say('height.from', { h: mm(x.height), sill: x.kind === 'door' ? '' : say('height.sill', { s: mm(x.sill) }), from: set.sourceOf(x.heightFrom) }) : ''; const stair = x.kind === 'stair' && free(x) && !x.unmade;
        return h('li', { class: 'dm-parts-row' }, h('div', { class: 'dm-parts-what' }, sw, why.length ? h('span', { class: free(x) ? 'dm-xs dm-parts-why' : 'dm-help dm-xs', text: why.join(' ') }) : null, about.length ? h('span', { class: 'dm-help dm-xs', 'data-plan-parts-about': x.id, text: about.join(' ') }) : null, high ? h('span', { class: 'dm-help dm-xs', 'data-plan-parts-high': x.id, text: high }) : null, stair ? risers(x) : null),
          stair ? basic.button({ label: say('turn'), icon: 'arrow-up-down', 'icon-only': true, size: 'sm', variant: 'ghost', title: say('turn.tip'), 'data-plan-parts-turn': x.id, onClick: () => asStair(x, { reverse: true }) }) : null,
          basic.button({ label: say('show', { name: labelOf(x) }), icon: 'map-pin', 'icon-only': true, size: 'sm', variant: 'ghost', title: say('show.tip'), onClick: () => goTo(x) }));
      }
      /** A stair as the person says it is: turned round, or with another number of risers than the drawing shows. */
      function asStair(x, said) {
        const i = s.finds.stairs.indexOf(x); if (i < 0) return;
        s.finds.stairs[i] = D.require('data/drawing-storey').carry(x, parts.stairAs(x, said)); if (s.finds.stairs[i].off) s.off.add(x.id); else s.off.delete(x.id);
        draw(); render();
      }
      function risers(x) {
        const input = /** @type {any} */ (h('dm-input', { label: say('risers'), title: say('risers.tip'), value: String(x.n), inputmode: 'numeric', inline: '', 'data-plan-parts-risers': x.id }));
        input.addEventListener('change', () => { const n = numberOf(input.value); if (Number.isInteger(n) && n >= 2 && n <= 100) asStair(x, { risers: n }); else input.setAttribute('error', say('risers.bad')); });
        return input;
      }
      function group(g, types, sizes) {
        const list = listOf(g).sort((a, b) => order(a) - order(b)); if (!list.length) return null;
        const open = list.filter(free); const on = open.filter(isKept).length; const unsure = open.filter((x) => !x.sure).length;
        const all = /** @type {any} */ (h('dm-switch', { label: say('take'), title: say('take.tip'), disabled: open.length ? null : '', 'data-plan-parts-group': g.id }));
        all.checked = on > 0;
        all.addEventListener('change', () => { for (const x of open) if (all.checked) s.off.delete(x.id); else s.off.add(x.id); draw(); render(); });
        const own = sizes.walls.concat(sizes.fills).filter((x) => x.kind === g.id);
        const shown = s.all.has(g.id) ? list : list.slice(0, LISTED);
        const section = collapsible.create({ heading: say('group.' + g.id), closed: !s.open.has(g.id), count: say('group.n', { on: count(on), n: count(list.length) }), tip: say('group.tip'), attrs: { 'data-plan-parts-kind': g.id },
          actions: [unsure ? h('dm-badge', { kind: 'warn', text: say('unsure', { n: count(unsure) }) }) : null, all] },
        own.length ? h('div', { class: 'dm-row-wrap dm-parts-measures' }, own.map((x) => basic.select(say('type.for', { size: mm(x.width) + (x.operation ? ' mm, ' + say('op.' + x.operation) : ' mm') }),
          [{ value: '', label: say(x.kind === 'wall' ? 'type.none.wall' : 'type.none') }].concat(x.kind === 'wall' ? [] : [{ value: 'new', label: say('type.new', { name: typeName(x) }) }], typesOf(x.kind).map((y) => ({ value: String(y.ref), label: y.name || say('type.unnamed') }))),
          types[x.key], (v) => { s.choice.types[x.key] = v; remember(); render(); }, { title: say('type.tip'), 'data-plan-parts-type': x.key }))) : null,
        h('ul', { class: 'dm-list dm-parts-finds' }, shown.map(row)),
        list.length > shown.length ? basic.button({ label: say('all', { n: count(list.length) }), size: 'sm', variant: 'ghost', title: say('all.tip'), 'data-plan-parts-all': g.id, onClick: () => { s.all.add(g.id); render(); } }) : null);
        section.addEventListener('dm-toggle', (e) => { if (/** @type {any} */ (e).detail.open) s.open.add(g.id); else s.open.delete(g.id); });
        return section;
      }
      /** The sections' and elevations' own group: each value with where it was read and why it is not sure, and what of it can be built now. */
      function setGroup() {
        if (!s.lacks) return null; const { storeys, floors, roof, steps, notes } = s.lacks; const n = storeys.length + floors.length + (roof ? 1 : 0); if (!n) return null;
        const line = (key, text, x) => h('li', { class: 'dm-parts-row', 'data-plan-parts-set': key }, h('div', { class: 'dm-parts-what' }, h('span', { text }), h('span', { class: 'dm-help dm-xs', text: set.words(x.from) }), x.why.length ? h('span', { class: 'dm-xs dm-parts-why', text: set.reasons(x).join(' ') }) : null));
        const level = (v) => i18n.formatNumber(v, { minimumFractionDigits: 1, maximumFractionDigits: 3 }); const slope = roof && roof.pitch !== null ? say('set.pitch', { a: i18n.formatNumber(roof.pitch) }) : '';
        const holesOf = (x) => { const built = x.openings.filter((y) => y.inStep); const unsure = x.openings.length - built.length; return (built.length ? [say('set.floor.openings', { n: built.length, list: built.map((y) => metres(y.area)).join('; ') })] : []).concat(unsure ? [say('set.floor.unsure', { n: unsure })] : [], x.parts.filter((y) => y.level).map((y) => say('set.floor.part', { z: level(y.level), a: metres(y.area) }))); };
        const list = storeys.map((x) => line('storey', say('set.storey', { name: x.name, z: level(x.level) }), x)).concat(floors.map((x) => line('floor', [say(x.inModel ? 'set.floor.has' : 'set.floor', { name: x.storey, t: mm(x.thickness) })].concat(x.inModel && !x.openings.length ? [] : holesOf(x)).join(', '), x)), roof ? [line('roof', [say(roof.inModel ? 'set.roof.has' : 'set.roof.' + roof.shape), roof.shape === 'flat' ? say('set.roof.deck', { z: level(roof.level) }) : slope, roof.eaves === null ? '' : say('set.eaves', { z: level(roof.eaves) }), roof.ridge === null ? '' : say('set.ridge', { z: level(roof.ridge) })].filter(Boolean).join(', '), roof)] : [], roof && roof.over && !roof.over.inModel ? [line('over', [say('set.roof.over', { name: roof.over.name, a: metres(roof.over.area) }), roof.over.thickness ? say('set.roof.over.thick', { t: mm(roof.over.thickness) }) : ''].filter(Boolean).join(', '), roof.over)] : []);
        const waits = !steps.length && (floors.some((x) => !x.inModel) || (roof && !roof.inModel && roof.shape !== 'flat')); const section = collapsible.create({ heading: say('set'), closed: !s.open.has('set'), count: count(n), tip: say('set.tip'), attrs: { 'data-plan-parts-kind': 'set' } }, s.told.concat(notes).map((text) => h('p', { class: 'dm-help dm-xs', text })), h('ul', { class: 'dm-list dm-parts-finds' }, list),
          steps.length ? btn('lacking', () => { addLacking().catch(fail); }, { icon: 'check' }) : waits ? h('p', { class: 'dm-help dm-xs', 'data-plan-parts-set-waits': '', text: say('set.waits') }) : null);
        section.addEventListener('dm-toggle', (e) => { if (/** @type {any} */ (e).detail.open) s.open.add('set'); else s.open.delete('set'); }); return section;
      }
      const btn = (key, onClick, attrs = {}) => basic.button(Object.assign({ label: say(key), size: 'sm', variant: 'ghost', title: say(key + '.tip'), 'data-plan-parts-do': key, onClick }, attrs));
      const changeBtn = () => btn('change', () => { choose().catch(fail); });
      const closeBtn = () => btn('close', () => close());
      const warn = (key, n, attr) => h('p', { class: 'dm-small dm-parts-why', [attr]: String(n), text: say(key, { n: count(n), max: count(MAX_STEPS) }) });
      function render() {
        if (!alive) return;
        if (s.step === 'read' || s.step === 'find') { replace(el, h('dm-progress', { indeterminate: true, label: say(s.step === 'read' ? 'reading' : 'finding') })); return; }
        if (s.step === 'choose') { replace(el); return; }
        if (s.step === 'error') { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: say('failed', { error: s.error }) }), h('div', { class: 'dm-row-wrap' }, s.summary ? changeBtn() : null, closeBtn())); return; }
        if (s.step === 'point') {
          replace(el, h('p', { class: 'dm-small', text: say(s.box ? 'point.box' : 'point.help') }), h('p', { class: 'dm-small', role: 'status', 'data-plan-parts-picked': String(s.picked.size), text: say('point.n', { n: count(s.picked.size), role: say('role.' + s.choice.role) }) }),
            h('div', { class: 'dm-row-wrap' }, btn('go', () => { find().catch(fail); }, { variant: 'primary', disabled: s.picked.size ? null : '' }), s.picked.size ? btn('clear', () => { s.picked.clear(); draw(); render(); }) : null, changeBtn(), closeBtn()));
          return;
        }
        const list = allOf(); const open = list.filter(free); const on = open.filter(isKept).length; const unsure = open.filter((x) => !x.sure).length; const had = list.length - open.length;
        const left = Object.entries(s.finds.left).filter(([, n]) => n > 0); const got = on ? stepsNow() : null; const n = got ? got.steps.length : 0;
        const types = chosenTypes(); const sizes = sizesOf();
        replace(el,
          h('p', { class: 'dm-small', role: 'status', 'data-plan-parts-sum': String(list.length), text: list.length ? [say('sum', { n: count(list.length), on: count(on) }), unsure ? say('sum.unsure', { n: count(unsure) }) : '', had ? say('sum.exists', { n: count(had) }) : ''].filter(Boolean).join(' ') : say('sum.none') }),
          s.whole ? s.whole.joined.map((x) => h('p', { class: 'dm-help dm-xs', 'data-plan-parts-joined': '', text: t('commands.underlay.halves.joined', { n: x.underlay, name: x.name, by: x.by.map((w) => t('commands.underlay.halves.by.' + w)).join(', '), off: mm(x.off) }) })) : null,
          s.whole ? s.whole.apart.map((x) => h('p', { class: 'dm-warn dm-small', role: 'alert', 'data-plan-parts-apart': '', text: t('commands.underlay.halves.' + (x.off === null ? 'none' : 'off'), { n: x.underlay, name: x.name, off: metres(x.off || 0) }) })) : null,
          // Nothing found is most often the wrong scale, which the doors tell.
          list.length ? null : scaleNote.create({ item: o.item, facts: s.facts, scale: o.item.scale, always: true, use: (n) => { s.choice.scale = n; rescaled(s.choice).then((now) => (now ? chosen() : undefined)).catch(fail); }, calibrate: o.calibrate }),
          left.length ? h('p', { class: 'dm-help dm-xs', 'data-plan-parts-left': '', text: say('left', { list: left.map(([k, m]) => say('left.' + k, { n: count(m) })).join(', ') }) }) : null,
          got && got.rest ? warn('rest', got.rest, 'data-plan-parts-rest') : null,
          got && holesWaiting() ? h('p', { class: 'dm-help dm-xs', 'data-plan-parts-holes': '', text: say('holes.wait', { n: holesWaiting() }) }) : null,
          got && got.leftOut.open ? warn('unwalled', got.leftOut.open, 'data-plan-parts-unwalled') : null,
          h('div', { class: 'dm-row-wrap' }, btn('add', () => { try { add(); } catch (err) { fail(err); } }, { variant: 'primary', icon: 'check', disabled: n ? null : '' }), n ? h('span', { class: 'dm-help dm-xs', text: say('steps', { n: count(n) }) }) : null, changeBtn(), closeBtn()),
          list.length ? h('p', { class: 'dm-help dm-xs', text: say('hint') }) : null,
          setGroup(), GROUPS.map((g) => group(g, types, sizes)));
      }

      function destroy() {
        if (!alive) return;
        alive = false; reading.abort(); stopPointing();
        if (layer) view.map.removeLayer(layer);
        if (s.session) s.session.close();
      }
      function close() { if (alive) { destroy(); o.done(); } }
      /** The underlay was placed anew: the finds are looked for again. */
      function moved() { if (s.step === 'finds' || s.step === 'find') find().catch(fail); else draw(); }

      render();
      const ready = (async () => {
        try {
          const got = await underlayDrawing.read(o.item, { signal: reading.signal });
          ol = await olMod.ensure();
          if (!alive) return;
          s.from = got.from; s.scale = got.scale; s.grain = Number(got.source.grain) || 0; s.source = got.from === 'scan' ? got.source : null; s.drawn = got.source;
          if (got.from !== 'dxf') s.facts = await underlayDrawing.factsFor(o.item, got.source).catch((err) => { D.log('drawing-parts', 'scale', err); return null; });
          if (!alive) return;
          const had = s.source && textsRead.get(memo); if (had) takeTexts(had);
          // A sheet's own drawing for the storey, in its own scale, and the storey's other sheet when it is divided on two.
          const whole = await halves.read(o.item, got, o.host.underlays ? await o.host.underlays() : [], { storey: o.storey, signal: reading.signal }); s.whole = whole; const own = whole.drawings[whole.which]; if (own && own.scale) s.scale = Object.assign({}, s.scale, { own: own.scale });
          const session = await parts.open(whole.source, tr().factor / o.item.scale * proposedScale());
          if (!alive) { session.close(); return; }
          s.others = await D.require('data/datasets').list().then((list) => set.sources(list, o.item.dataset)).catch(() => []); await readSet(o.item.dataset, session).catch((err) => { if (alive) D.log('drawing-parts', 'sections', err); }); if (!alive) { session.close(); return; }
          layer = new ol.layer.Vector({ source: new ol.source.Vector(), zIndex: 3, style: styleOf });
          view.map.addLayer(layer);
          s.session = session; s.summary = session.summary; s.choice = startChoice(); s.step = 'choose'; render();
        } catch (err) { fail(err); }
      })();
      ready.then(() => { if (alive && s.step === 'choose') (o.go ? chosen() : choose()).catch(fail); });
      return { el, state: s, ready, choose, find, toggle, add, addLacking, moved, point, startPointing, allOf, stepsNow, layer: () => layer, close, destroy };
    }
    return { create, existingOf, MEASURES, forget: () => { remembered.clear(); textsRead.clear(); } };
  });
})();
