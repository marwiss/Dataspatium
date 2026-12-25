// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Korsning (Väg 30, P-1964): the dialog of a junction or a roundabout between two road lines. The measures are the person's; the picture
 * shows it from above, and beside it stand the angle, the slopes, how it lies to the ground and whether the vehicle of Körspår gets round
 * the corners. A road whose line has superelevation events has their crossfall, a corner may have a radius of its own, and the sides of the
 * layers go out as the roads' own do (P-2220). What VGU asks for is named with its requirement and edition. The dialog says what is not made, and that nothing of it
 * follows when a line is moved. The geometry is data/junction's and the steps data/junction-steps'.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/junction-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/junction', 'data/junction-steps', 'data/road-body', 'data/road-rules', 'data/design-vehicles', 'analysis/swept-path', 'ui/bearbeta/vehicle-choice'], (base, basic, overlays, junction, writing, road, roadRules, vehicles, swept, choice) => {
    const { h, t, i18n, replace } = base;
    const NS = 'http://www.w3.org/2000/svg'; const WIDTH = 640; const HEIGHT = 380; const PAD = 12; const RULES = junction.RULES;
    const fmt = (/** @type {number} */ v, d = 2) => i18n.formatNumber(v, { maximumFractionDigits: d });
    const KINDS = ['junction', 'roundabout'];
    /** The measures of the dialog with the least and the most each may be; null: it may be left empty. */
    const LIMITS = /** @type {Record<string, [number, number, boolean?]>} */ ({ mainwidth: [2, 40], sidewidth: [2, 40], mainfall: [0, 10], sidefall: [0, 10], radius: [1, 100], inner: [1, 100], ring: [3, 20], ringfall: [0, 10], z: [-500, 9000, true], kerbwidth: [0.05, 1], kerbup: [0, 0.5], kerbheight: [0.05, 1], islandwidth: [1, 10], islandlength: [2, 100], islandgap: [0, 30], islandlane: [2, 12, true], islandtaper: [1, 100], islandup: [0.02, 0.5], margin: [0, 5], layerside: [0, 4, true] });
    /** The slope of the layers' sides when neither the person nor the roads say one. */
    const SIDE = 1.5;
    const GROUPS = { roads: ['mainwidth', 'mainfall', 'sidewidth', 'sidefall'], ring: ['inner', 'ring', 'ringfall', 'z'], kerb: ['kerbwidth', 'kerbup', 'kerbheight'], islands: ['islandwidth', 'islandlength', 'islandgap', 'islandlane', 'islandtaper', 'islandup'], vehicle: ['margin'], layers: ['layerside'] };
    const STATE = () => ({ kind: 'junction', cut: true, kerb: true, islands: false, events: true, speed: 0, access: 'A1', values: /** @type {Record<string, string>} */ ({ mainwidth: '7', sidewidth: '6', mainfall: '2.5', sidefall: '2.5', radius: '12', inner: '10', ring: '6', ringfall: '2.5', z: '', kerbwidth: '0.12', kerbup: '0.12', kerbheight: '0.3', islandwidth: '2', islandlength: '12', islandgap: '2', islandlane: '', islandtaper: '15', islandup: '0.12', margin: '0.25', layerside: '' }), layers: /** @type {Record<string, string>} */ (Object.fromEntries(Object.entries(road.LAYERS).map(([k, v]) => [k, String(v)]))) });

    /** The outline of a mouth from above. @param {any} m */
    const outlineOf = (m) => { const n = m.columns; const p = m.surface.points; const last = p.length - n - 1; return m.borders[0].concat(p.slice(last, last + n + 1), m.borders[1].slice().reverse(), p.slice(0, n + 1).reverse()); };
    const circle = (/** @type {number[]} */ c, /** @type {number} */ r) => Array.from({ length: 72 }, (_v, i) => [c[0] + Math.cos(i / 36 * Math.PI) * r, c[1] + Math.sin(i / 36 * Math.PI) * r]);
    /** The picture from above, with one scale: the surfaces, the lines, the way that goes farthest over an edge, and the corners' numbers when they are asked for. @param {any} got @param {any[]} lines @param {any} worst @param {string} label @param {boolean} [numbered] */
    function pictureOf(got, lines, worst, label, numbered = false) {
      const el = (/** @type {string} */ name, /** @type {any} */ attrs) => { const x = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, String(v)); return x; };
      const svg = el('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'dm-sketch dm-sketch-wide', role: 'img', 'aria-label': label }); if (!got) return svg;
      const rings = got.mouths.map(outlineOf).concat(got.kind === 'roundabout' ? [circle(got.centre, got.outer), circle(got.centre, got.inner)] : []); const all = rings.flat(); const box = [0, 1].map((k) => all.reduce((/** @type {number[]} */ b, /** @type {number[]} */ p) => [Math.min(b[0], p[k]), Math.max(b[1], p[k])], [Infinity, -Infinity]).map((/** @type {number} */ v, /** @type {number} */ i) => v + (i ? 8 : -8)));
      const span = box.map(([a, b]) => b - a); const k = Math.min((WIDTH - 2 * PAD) / span[0], (HEIGHT - 2 * PAD) / span[1]); const put = (/** @type {number[][]} */ pts) => pts.map((p) => [(WIDTH - span[0] * k) / 2 + (p[0] - box[0][0]) * k, (HEIGHT + span[1] * k) / 2 - (p[1] - box[1][0]) * k].map((v) => v.toFixed(1)).join(',')).join(' ');
      const reach = Math.hypot(span[0], span[1]); const along = (/** @type {any} */ x) => { const pts = []; const end = Math.min(x.line.length, x.at + reach); for (let d = Math.max(0, x.at - reach); d < end; d += 1) pts.push(x.line.at(d)); pts.push(x.line.at(end)); return pts; };
      // The roads as they lie, and over them what is drawn new.
      for (const x of lines) { const side = (/** @type {number} */ w) => along(x).map((p) => [p.x - Math.sin(p.heading) * w, p.y + Math.cos(p.heading) * w]); svg.append(el('polygon', { points: put(side(x.width / 2).concat(side(-x.width / 2).reverse())), class: 'dm-sketch-body', 'data-junction-road': '' })); }
      for (const r of rings) svg.append(el('polygon', { points: put(r), class: 'dm-sketch-made', 'data-junction-area': '' }));
      for (const x of lines) svg.append(el('polyline', { points: put(along(x).map((p) => [p.x, p.y])), class: 'dm-sketch-line' }));
      for (const m of got.mouths) if (m.island) svg.append(el('polygon', { points: put(junction.islandOf(m, 0, 0).fill.outline), class: 'dm-sketch-island', 'data-junction-island': '' }));
      if (worst) { const every = Math.max(1, Math.ceil(worst.steps.length / 14)); worst.steps.forEach((/** @type {any} */ s, /** @type {number} */ i) => { if (i % every === 0) for (const u of s.units) if (u.wide) svg.append(el('polygon', { points: put(u.body), class: 'dm-sketch-vehicle' })); }); }
      // Each number on the inside of its corner's arc, so far off it that both are seen.
      if (numbered) got.mouths.forEach((/** @type {any} */ m, /** @type {number} */ i) => m.corners.forEach((/** @type {any} */ c, /** @type {number} */ j) => {
        const a = c.from + c.turn / 2; const off = c.radius - Math.min(c.radius, 14 / k); const [x, y] = put([[c.centre[0] + Math.cos(a) * off, c.centre[1] + Math.sin(a) * off]]).split(','); const text = el('text', { x, y, class: 'dm-sketch-text', 'data-junction-corner': 2 * i + j + 1 }); text.textContent = String(2 * i + j + 1); svg.append(text);
      }));
      return svg;
    }

    /**
     * @param {{state: any, main: any, side: any, near: number[]|null, names: string[], body?: (() => Promise<(x: any, d: number) => {left: number|null, right: number|null}|null>)|null, roads: Array<{ref: any, name: string}>, materials: string[], pavement?: string,
     *   ground?: (() => Promise<((x: number, y: number) => number|null)|null>)|null, runs?: (() => Promise<any[]>)|null, marks?: (() => Promise<any[]>)|null}} o main and side: lines of line-tools {ref, names, name, line}; near: the crossing asked for, when the lines
     *   meet more than once; names: those taken; roads: the IfcRoads there are; ground: the terrain's height, null outside it;
     *   body: what reads the slope of the sides of a line's layers at a distance, {left, right}; runs: what is swept along the lines; marks: the markings painted on that (junction-steps' marksOf)
     */
    function create(o) {
      const v = o.state; const s = { turn: 0, got: /** @type {any} */ (null), lines: /** @type {any[]} */ ([]), layers: /** @type {any[]} */ ([]), runs: /** @type {any[]|null} */ (null), marks: /** @type {any[]|null} */ (null), over: /** @type {any} */ (null), split: false, radii: /** @type {string[]} */ ([]), corners: 0, body: /** @type {any} */ (undefined), name: '', road: o.roads.length ? String(o.roads[0].ref) : '', named: false, ready: false, closed: false, running: /** @type {Promise<void>} */ (Promise.resolve()), wrong: '', heard: /** @type {((text: string) => void)|null} */ (null) };
      const fields = h('div', { class: 'dm-stack-sm' }); const sketch = h('div', { 'data-junction-sketch': '' }); const told = h('div', { class: 'dm-stack-xs', role: 'status', 'data-junction-facts': '' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-junction-error': '', hidden: true });
      const sign = i18n.formatNumber(0.5).charAt(1);
      const fresh = () => { const first = t('junction.name.' + v.kind); let k = 1; while (o.names.includes(`${first} ${k}`)) k++; return `${first} ${k}`; };
      const input = (/** @type {string} */ key, /** @type {string} */ value, /** @type {(v: string) => void} */ set, /** @type {any} */ more = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('junction.' + key), title: t(`junction.${key}.tip`), 'data-junction-field': key, value: more.inputmode === 'text' ? value : value.replace('.', sign), inputmode: 'decimal' }, more)));
        el.addEventListener('change', () => { set(String(el.value || '').trim()); void draw(); }); return el;
      };
      /** A road's fall as its line's events give it, when they are followed; null when the field's holds. @param {'main'|'side'} which */
      const eventsOf = (which) => ((o[which].draft && o[which].draft.events) || []); const followed = (/** @type {'main'|'side'} */ which, other = 0) => (v.events ? junction.fallsOf(eventsOf(which), other) : null);
      const banked = ['main', 'side'].some((x) => junction.fallsOf(eventsOf(/** @type {'main'} */ (x)), 0));
      /** Whether a field has nothing to say: a fall that the line's events give on both sides. @param {string} key */
      const idle = (key) => { const got = key === 'mainfall' ? followed('main') : key === 'sidefall' ? followed('side') : null; return !!got && got.sides.length === 2; };
      // The road is as wide as its line's events say where the lines meet.
      try { const at = junction.crossing(o.main.line, o.side.line, o.near || undefined); if (at) for (const which of /** @type {const} */ (['main', 'side'])) { const w = junction.widthsOf(eventsOf(which), at[which]); if (w) v.values[which + 'width'] = String(Number((w.left + w.right).toFixed(3))); } } catch (_err) { /* said when the junction is reckoned */ }
      const measure = (/** @type {string} */ key) => input(key, v.values[key], (x) => { v.values[key] = x; });
      const toggle = (/** @type {'kerb'|'cut'|'events'|'islands'} */ key) => { const el = /** @type {any} */ (h('dm-switch', { label: t('junction.' + key), title: t(`junction.${key}.tip`), 'data-junction-field': key })); el.checked = v[key]; el.addEventListener('change', () => { v[key] = !!el.checked; fill(); void draw(); }); return el; };
      /** The vehicle of Körspår, or a design vehicle; it is kept, so both tools have the same. */
      const vehicle = () => choice.select(vehicles.last(), () => { void draw(); }, { 'data-junction-field': 'vehicle' });
      /** A radius for each corner by its number in the picture, or one for them all. */
      const corners = () => {
        const el = /** @type {any} */ (h('dm-switch', { label: t('junction.split'), title: t('junction.split.tip'), 'data-junction-field': 'split' })); el.checked = s.split; el.addEventListener('change', () => { s.split = !!el.checked; fill(); void draw(); });
        return [measure('radius'), el].concat(s.split ? Array.from({ length: s.corners }, (_v, i) => input('corner', s.radii[i] || '', (x) => { s.radii[i] = x; }, { label: t('junction.corner', { n: i + 1 }), placeholder: v.values.radius.replace('.', sign), 'data-junction-field': 'corner.' + (i + 1) })) : []);
      };
      const speed = () => basic.select(t('road.line.vr'), [{ value: '0', label: t('road.line.vr.none') }].concat(roadRules.SPEEDS.map((/** @type {number} */ x) => ({ value: String(x), label: t('road.line.vr.of', { v: x }) }))), String(v.speed), (/** @type {string} */ x) => { v.speed = Number(x); void draw(); }, { title: t('junction.speed.tip'), 'data-junction-field': 'speed' });
      /** What the road that comes in is to VGU: it says how long its resting length is to be. */
      const access = () => basic.select(t('junction.access'), Object.keys(RULES.rest.kinds).map((x) => ({ value: x, label: t('junction.access.' + x) })), v.access, (/** @type {string} */ x) => { v.access = x; void draw(); }, { title: t('junction.access.tip'), 'data-junction-field': 'access' });
      function fill() {
        if (!s.named) s.name = fresh(); const round = v.kind === 'roundabout';
        const group = (/** @type {string} */ key, /** @type {any[]} */ list) => h('details', { class: 'dm-more', open: key === 'layers' ? null : '', 'data-junction-group': key }, h('summary', { text: t('junction.group.' + key) }), h('div', { class: 'dm-row-wrap' }, list));
        replace(fields, h('div', { class: 'dm-row-wrap' }, basic.select(t('junction.kind'), KINDS.map((x) => ({ value: x, label: t('junction.kind.' + x) })), v.kind, (x) => { v.kind = x; s.radii = []; fill(); void draw(); }, { title: t('junction.kind.tip'), 'data-junction-field': 'kind' }), input('name', s.name, (x) => { s.named = !!x; s.name = x || fresh(); }, { inputmode: 'text' }),
          o.roads.length > 1 ? basic.select(t('junction.road'), o.roads.map((x) => ({ value: String(x.ref), label: x.name })), s.road, (x) => { s.road = x; }, { title: t('junction.road.tip'), 'data-junction-field': 'road' }) : null),
        group('roads', [banked ? toggle('events') : null, ...GROUPS.roads.filter((k) => !idle(k)).map(measure), round ? null : speed(), round ? null : access()].filter(Boolean)), round ? group('ring', GROUPS.ring.map(measure)) : null, group('corner', corners()), group('kerb', [toggle('kerb')].concat(v.kerb ? GROUPS.kerb.map(measure) : [])), group('islands', [toggle('islands')].concat(v.islands ? GROUPS.islands.map(measure) : [])),
        group('layers', Object.keys(road.LAYERS).map((k) => input('layer', v.layers[k], (x) => { v.layers[k] = x; }, { label: t(`model.edit.sweep.layer.${k}.m`), 'data-junction-field': 'layer.' + k })).concat(GROUPS.layers.map(measure))), h('div', { class: 'dm-row-wrap' }, o.runs ? toggle('cut') : null, vehicle(),
          measure('margin')));
      }
      /** The measures as numbers; throws what is wrong in words. */
      function asked() {
        const n = /** @type {Record<string, any>} */ ({});
        for (const [key, [lo, hi, free]] of Object.entries(LIMITS)) {
          if ((v.kind !== 'roundabout' && GROUPS.ring.includes(key)) || idle(key) || (!v.kerb && GROUPS.kerb.includes(key)) || (!v.islands && GROUPS.islands.includes(key))) continue;
          const x = vehicles.numberOf(v.values[key]); if (x === null && free) { n[key] = null; continue; } if (x === null || !(x >= lo && x <= hi)) throw new Error(t('junction.err.measure', { name: t('junction.' + key), lo: fmt(lo), hi: fmt(hi) })); n[key] = x;
        }
        if (v.islands && n.islandlength < n.islandwidth + 0.1) throw new Error(t('junction.err.island')); if (v.islands && v.kerb && n.islandwidth < 2 * n.kerbwidth + 0.2) throw new Error(t('junction.err.island'));
        const layers = Object.keys(road.LAYERS).map((key) => { const x = vehicles.numberOf(v.layers[key]) || 0; if (!(x >= 0 && x <= 5)) throw new Error(t('junction.err.measure', { name: t(`model.edit.sweep.layer.${key}`), lo: '0', hi: '5' })); const look = road.MATERIALS[/** @type {'base'} */ (key)]; const material = t('model.edit.sweep.material.' + key); return { key, thick: x, name: t('model.edit.sweep.layer.' + key), material, colour: look.colour, category: look.category, styled: o.materials.includes(material) }; }).filter((x) => x.thick > 0);
        if (!layers.length) throw new Error(t('model.edit.sweep.nolayers'));
        // A corner without a radius of its own has the one for them all.
        const own = s.split ? s.radii.map((text, i) => { if (!text) return null; const x = vehicles.numberOf(text); const [lo, hi] = LIMITS.radius; if (x === null || !(x >= lo && x <= hi)) throw new Error(t('junction.err.measure', { name: t('junction.corner', { n: i + 1 }), lo: fmt(lo), hi: fmt(hi) })); return x; }) : [];
        const radius = (/** @type {number} */ mouth, /** @type {number} */ k) => { const x = own[2 * mouth + k]; return x === null || x === undefined ? n.radius : x; };
        const least = Math.min(n.radius, ...own.filter((x) => x !== null).map(Number)); if (v.kerb && least <= n.kerbwidth) throw new Error(t('junction.err.corner', { radius: fmt(least) }));
        return { n, layers, radius, island: v.islands ? { width: n.islandwidth, length: n.islandlength, gap: n.islandgap, lane: n.islandlane, taper: n.islandtaper } : null };
      }
      const worded = (/** @type {any} */ err) => (err && err.key ? t('junction.err.' + err.key, Object.fromEntries(Object.entries(err.more).map(([k, x]) => [k, fmt(Number(x))]))) : String((err && err.message) || err));
      const say = (/** @type {string} */ text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      /** What keeps the junction from being drawn, shown and told whoever listens; '' when nothing does. */
      const stop = (/** @type {string} */ text) => { say(text); s.wrong = text; if (s.heard) s.heard(text); };
      const line = (/** @type {string} */ key, /** @type {any} */ args, /** @type {boolean} */ bad = false, /** @type {any} */ more = {}) => h('p', Object.assign({ class: (bad ? 'dm-warn ' : '') + 'dm-small', ['data-junction-' + key.split('.')[0]]: bad ? 'over' : 'ok', text: t('junction.fact.' + key, args) }, more));
      /**
       * How far out the sides of the layers beside the mouths go: as the field says, else as the through road's own layers do on that side where the lines meet, else as the other road's, else 1:1.5.
       * @param {number|null} given @param {any} main @param {any} side @returns {{from: any, given: boolean, of: (way: number) => number}} from: the road it was read from, null when none tells
       */
      function leaning(given, main, side) {
        if (given !== null) return { from: null, given: true, of: () => given };
        for (const x of [main, side]) { const got = s.body ? s.body(x === main ? o.main : o.side, x.at) : null; if (got) { const any = got.left === null ? got.right : got.left; return { from: x, given: false, of: (way) => Number((x === main && way ? (way > 0 ? got.left : got.right) : null) ?? any) }; } }
        return { from: null, given: false, of: () => SIDE };
      }
      function reckoned() {
        const { n, layers, radius, island } = asked(); const at = junction.crossing(o.main.line, o.side.line, o.near || undefined); if (!at) throw new Error(t('junction.err.nocrossing', { main: o.main.name, side: o.side.name }));
        const fallOf = (/** @type {'main'|'side'} */ which) => { const other = (n[which + 'fall'] || 0) / 100; const got = followed(which, other); return got ? got.fall : other; };
        const main = Object.assign({ at: at.main, width: n.mainwidth, fall: fallOf('main') }, o.main); const side = Object.assign({ at: at.side, width: n.sidewidth, fall: fallOf('side') }, o.side);
        const got = v.kind === 'roundabout' ? junction.roundaboutOf({ lines: [main, side], centre: at.at, inner: n.inner, ring: n.ring, fall: n.ringfall / 100, radius, z: n.z, island })
          : junction.junctionOf({ main: o.main.line, side: o.side.line, at, mainWidth: main.width, sideWidth: side.width, mainFall: main.fall, sideFall: side.fall, radius, island });
        const lean = leaning(n.layerside, main, side); for (const m of got.mouths) { const y = /** @type {any} */ (m); y.slope = lean.of(y.way || 0); let deep = 0; for (const x of layers) { deep += x.thick; y.below(deep, y.slope); } }
        return { got: Object.assign(got, { kind: v.kind, angle: at.angle, lean }), lines: [main, side], layers, n };
      }
      const draw = () => (s.running = work());
      async function work() {
        const mine = ++s.turn; s.got = null; s.ready = false; s.over = null; let x;
        if (s.body === undefined) { let got = null; try { got = o.body ? await o.body() : null; } catch (err) { D.log('junction', err); } if (s.body === undefined) s.body = got; if (mine !== s.turn) return; }
        try { x = reckoned(); } catch (err) { if (!(/** @type {any} */ (err).key)) D.log('junction', err); stop(worded(err)); sketch.hidden = true; replace(told, notMade()); return; }
        stop(''); sketch.hidden = false; const { got, n } = x; Object.assign(s, { got, lines: x.lines, layers: x.layers, n }); const round = got.kind === 'roundabout'; if (s.corners !== 2 * got.mouths.length) { s.corners = 2 * got.mouths.length; if (s.split) fill(); }
        const angle = junction.gon(got.angle); const sizes = got.mouths.map((/** @type {any} */ m) => junction.sizeOf(m.surface)); const steepest = Math.max(...sizes.map((/** @type {any} */ y) => y.slope)); const rule = { document: RULES.document, edition: RULES.edition };
        const facts = [round ? line('arms', { n: got.mouths.length, outer: fmt(got.outer), z: fmt(got.z, 3) }) : line('angle', Object.assign({ a: fmt(angle, 1), least: RULES.angle.least, most: RULES.angle.most, id: RULES.angle.id }, rule), angle < RULES.angle.least - 0.05 || angle > RULES.angle.most + 0.05),
          round ? line('ring', Object.assign({ s: fmt(got.fall * 100, 1), most: fmt(RULES.slope.most * 100, 1), id: RULES.slope.id }, rule), got.fall > RULES.slope.most + 1e-9) : null, ...(round ? [] : approach(rule)), ...resting(got, rule), ...measured(),
          line('area', { a: fmt(sizes.reduce((/** @type {number} */ sum, /** @type {any} */ y) => sum + y.area, 0) + (round ? Math.PI * (got.outer ** 2 - got.inner ** 2) : 0), 1) }), line('slope', { s: fmt(steepest * 100, 1) }), ...refuges(got, rule), sided(got.lean)];
        const lean = /** @type {any} */ (fields.querySelector('[data-junction-field="layerside"]')); if (lean && !got.lean.given) lean.setAttribute('placeholder', fmt(got.lean.of(1)));
        const show = (/** @type {any[]} */ more) => replace(told, ...facts.concat(more).filter(Boolean), notMade());
        replace(sketch, pictureOf(got, s.lines, null, t('junction.sketch'), s.split)); show([h('p', { class: 'dm-help dm-small', text: t('junction.trying') })]);
        const more = /** @type {any[]} */ ([]);
        try {
          const ground = o.ground ? await o.ground() : null; if (mine !== s.turn) return;
          if (ground) { const g = junction.overGround(got.mouths.map((/** @type {any} */ m) => m.surface), ground); more.push(g.known ? line('ground', { low: fmt(g.low), high: fmt(g.high) }) : line('noground', {})); if (g.known && g.known < g.of) more.push(line('partground', {})); }
          else more.push(line('noterrain', {}));
          const { units, wrong } = vehicles.unitsOf(vehicles.last());
          const standing = vehicles.standingOf(vehicles.last());
          if (wrong) more.push(line(standing ? 'lackvehicle' : 'novehicle', standing ? { code: standing.std.code, list: choice.list(standing.missing.length ? standing.missing : [wrong]) } : {})); else {
            const ways = round ? junction.roundsOf(got) : got.mouths.flatMap((/** @type {any} */ m) => junction.turnsOf(o.main.line, m, n.mainwidth / 2)); let worst = /** @type {any} */ (null); let steer = 0; let island = 0; let traffic = 0;
            for (const w of ways) {
              await new Promise((r) => setTimeout(r, 0)); if (mine !== s.turn) return; const steps = swept.drive(w.way, units); steer = Math.max(steer, Math.abs(swept.mostOf(steps).steer.angle)); const over = Math.max(...got.mouths.map((/** @type {any} */ m) => junction.overCorner(m, steps, n.margin))); if (round) island = Math.max(island, junction.overIsland(got, steps, n.margin)); traffic = Math.max(traffic, ...got.mouths.map((/** @type {any} */ m) => junction.overTraffic(m, steps, n.margin)));
              if (!worst || over > worst.over) worst = { over, steps, key: w.key };
            }
            if (worst) { s.over = { corner: worst.over, island, traffic, key: worst.key }; const title = choice.titleOf(vehicles.last()); const vehicle = title.charAt(0).toUpperCase() + title.slice(1); more.push(worst.over > 0.005 ? line('vehicle.over', { vehicle, over: fmt(worst.over), turn: t('junction.turn.' + worst.key), m: fmt(n.margin) }, true) : line('vehicle.fits', { vehicle, m: fmt(n.margin) }), line(units[0].wheels ? 'steer.rear' : 'steer', { a: fmt(steer * 180 / Math.PI, 1) })); if (island > 0.005) more.push(line('island', { over: fmt(island) }, true)); if (traffic > 0.005) more.push(line('traffic', { over: fmt(traffic), m: fmt(n.margin) }, true)); replace(sketch, pictureOf(got, s.lines, worst, t('junction.sketch'), s.split)); }
          }
          if (round) more.push(turning(got, rule, standing));
          if (o.runs && !s.runs) { s.runs = await o.runs(); if (mine !== s.turn) return; }
          const cuts = v.cut && s.runs ? writing.cutsOf(got, { lines: s.lines }, s.runs).reduce((/** @type {number} */ sum, /** @type {any} */ c) => sum + c.runs.length, 0) : 0; if (o.runs) more.push(line(v.cut ? 'cuts' : 'nocuts', { n: cuts }));
          // A line is cut at the junction and stays on the rest of the road; a symbol is not divided, so the one that reaches out goes whole (P-2611, P-2614).
          if (cuts && o.marks) {
            if (!s.marks) { s.marks = await o.marks(); if (mine !== s.turn) return; }
            const met = writing.crossedOf(got, { lines: s.lines }, s.runs || [], s.marks);
            for (const [key, whole] of /** @type {[string, boolean][]} */ ([['marks', false], ['symbols', true]])) {
              const mine = met.filter((/** @type {any} */ x) => x.whole === whole); const names = [...new Set(mine.map((/** @type {any} */ x) => x.name).filter(Boolean))];
              if (mine.length) more.push(line(key, { n: mine.length, names: names.slice(0, 6).join(', ') + (names.length > 6 ? ' …' : '') }, whole));
            }
          }
        } catch (err) { if (mine !== s.turn) return; D.log('junction', err); stop(worded(err)); show(more); return; }
        s.ready = true; show(more);
      }
      /** What K236410 asks of the through road's gradient near the junction, when its reference speed is given. @param {any} rule */
      function approach(rule) {
        if (!v.speed) return []; const [main] = s.lines; const got = junction.approachOf(main.line, main.at, v.speed); const R = RULES.approach; if (!got) return [line('approach.none', Object.assign({ v: v.speed, id: R.id }, rule))];
        const over = got.steepest > R.last + 1e-6 ? '.beyond' : got.steepest > R.limit + 1e-6 ? '.last' : got.steepest > R.most + 1e-6 ? '.limit' : '';
        return [line('approach' + over, Object.assign({ name: main.name, g: fmt(got.steepest * 100, 1), within: got.within, most: fmt(R.most * 100, 1), limit: fmt(R.limit * 100, 1), last: fmt(R.last * 100, 1), v: v.speed, id: R.id }, rule), !!over), got.seen < got.within - 0.5 ? line('approach.short', { name: main.name, n: fmt(got.seen, 0), within: got.within }) : null];
      }
      /** The resting length of each road that comes in (K236413, K236602), told of the one that keeps it least. @param {any} got @param {any} rule */
      function resting(got, rule) {
        const round = got.kind === 'roundabout'; const R = round ? RULES.restRound : RULES.rest; const own = /** @type {any} */ (round ? R : RULES.rest.kinds[v.access]); const main = s.lines[0]; const ORDER = ['ok', 'ask', 'over'];
        const all = got.mouths.map((/** @type {any} */ m) => ({ m, x: junction.restOf(m, own, round ? null : junction.fallOf(main.fall, main.at, m.way)) })); const worst = all.reduce((/** @type {any} */ a, /** @type {any} */ b) => ((ORDER.indexOf(b.x.state) - ORDER.indexOf(a.x.state) || b.x.height - a.x.height) > 0 ? b : a)); const { m, x } = worst;
        const road = s.lines.find((/** @type {any} */ y) => y.line === m.arm.line); const more = Object.assign({ name: road ? road.name : '', length: fmt(own.length), least: fmt(own.least || own.length), h: fmt(x.height), g: fmt(x.slope * 100, 1), most: fmt(own.height), slope: fmt((own.slope || 0) * 100, 1), more: fmt(own.more || 0), last: fmt((own.last || 0) * 100, 1), to: fmt(x.length), n: fmt(x.seen, 0), id: R.id }, rule);
        const text = [t('junction.fact.rest', more), t('junction.fact.rest.' + (own.slope ? 'slope' : 'height'), more), x.state === 'ask' ? t('junction.fact.rest.ask' + (round ? 'short' : ''), more) : ''].filter(Boolean).join(' '); const bend = round ? null : all.find((/** @type {any} */ y) => y.x.bend !== null && y.x.bend > RULES.rest.bend.most + 1e-6);
        return [line('rest', {}, x.state !== 'ok', { text, 'data-junction-rest': x.state }), x.seen < own.length - 0.5 ? line('rest.short', more) : null, bend ? line('bend', Object.assign({ d: fmt(bend.x.bend * 100, 1), most: fmt(RULES.rest.bend.most * 100), n: RULES.rest.bend.length, id: R.id }, rule), true) : null];
      }
      /** What the lines' events say of the roads where they meet: the crossfall that is followed, and a width that does not lie as the junction has it. */
      const measured = () => s.lines.flatMap((x, i) => {
        const which = /** @type {'main'|'side'} */ (i ? 'side' : 'main'); const w = junction.widthsOf(eventsOf(which), x.at); const of = (/** @type {number} */ way) => fmt((typeof x.fall === 'function' ? x.fall(x.at, way) : x.fall) * 100, 1);
        return [followed(which) ? line('crossfall', { name: x.name, left: of(1), right: of(-1) }) : null, w && Math.max(Math.abs(w.left - x.width / 2), Math.abs(w.right - x.width / 2)) > 0.005 ? line('width', { name: x.name, left: fmt(w.left), right: fmt(w.right), w: fmt(x.width) }, true) : null];
      });
      const sided = (/** @type {any} */ lean) => (lean.given ? null : lean.from ? line('sides', { n: fmt(lean.of(1)), name: lean.from.name }) : line('sides.none', { n: fmt(SIDE) }));
      /** K236604: whether the outer radius is enough for the design vehicle, as far as the requirement's figure can be read. @param {any} got @param {any} rule @param {any} standing design-vehicles' standingOf, null for a vehicle of one's own */
      function turning(got, rule, standing) {
        const R = RULES.turning; const code = standing && !standing.changed.length ? standing.std.code : ''; if (!Object.hasOwn(R.outer, code)) return line('outer.vehicle', Object.assign({ id: R.id, list: Object.keys(R.outer).join(', ') }, rule));
        const need = junction.outerFor(code, got.inner); if (need === null) return line('outer.range', Object.assign({ id: R.id, lo: R.inner[0], hi: R.inner[R.inner.length - 1] }, rule)); const more = got.outer - need;
        // Within what the figure can be read to, and the clearance that is to be added, it has neither passed nor failed.
        const near = more >= -R.off - 1e-9 && more <= R.off + R.clear + 1e-9; return line('outer.' + (near ? 'near' : more > 0 ? 'fits' : 'less'), Object.assign({ code, r: fmt(got.outer), inner: fmt(got.inner), need: fmt(need, 1), off: fmt(R.off), clear: fmt(R.clear), id: R.id }, rule), !near && more < 0, near ? { 'data-junction-outer': 'near' } : {});
      }
      /** The traffic islands: how the road goes past them, and what VGU says of them. @param {any} got @param {any} rule */
      function refuges(got, rule) {
        const R = RULES.island; const all = got.mouths.filter((/** @type {any} */ m) => m.island); if (!all.length) return got.kind === 'roundabout' ? [line('norefuge', Object.assign({ id: R.every }, rule), true)] : [];
        const own = all.map((/** @type {any} */ m) => m.arm.half - m.island.radius); const lane = Math.min(...own); const span = (/** @type {number[]} */ list) => { const [a, b] = [Math.min(...list), Math.max(...list)]; return b - a < 0.005 ? fmt(a) : `${fmt(a)}–${fmt(b)}`; };
        return [line('refuges', { n: all.length, w: span(all.map((/** @type {any} */ m) => 2 * m.arm.half)), was: span(all.map((/** @type {any} */ m) => 2 * m.arm.own)), end: fmt(Math.max(...all.map((/** @type {any} */ m) => m.end)), 1) }),
          line('lane', Object.assign({ a: span(own), least: fmt(R.lane.least), id: R.lane.id }, rule), false, { 'data-junction-lane': lane < R.lane.least - 1e-6 ? 'narrow' : 'ok' }), line('marked', Object.assign({ a: R.marked, b: R.beside }, rule))];
      }
      const notMade = () => h('div', { class: 'dm-stack-xs', 'data-junction-not': '' }, h('h4', { text: t('junction.not') }), h('ul', { class: 'dm-stack-xs' }, ['heights', 'drainage', 'triangles'].concat(v.islands ? ['signs'] : [], ['follow']).map((k) => h('li', { class: 'dm-help dm-small', text: t('junction.not.' + (k === 'follow' && v.kind === 'roundabout' ? 'follow.round' : k), { document: RULES.document, edition: RULES.edition, id: RULES.island.signs.join(', ') }) }))));
      /** When what was asked for last has been reckoned. */
      async function settled() { for (let was = null; was !== s.running;) { was = s.running; await was; } }
      /** The steps that make it. Throws an error to show. */
      function result() {
        if (!s.got) throw new Error(errorEl.textContent || t('junction.err.busy')); if (!s.ready) throw new Error(errorEl.textContent || t('junction.err.busy'));
        const { got, n } = /** @type {any} */ (s); const ring = got.kind === 'roundabout' ? road.layersOf({ width: n.ring, layers: Object.fromEntries(s.layers.map((y) => [y.key, y.thick])), fall: got.fall, way: 'right', side: 0, out: got.lean.of(0) }) : [];
        const chosen = o.roads.find((x) => String(x.ref) === s.road);
        return writing.stepsOf(got, { name: s.name, road: chosen ? chosen.ref : null, roadName: t('junction.name.road'), lines: s.lines, layers: s.layers, ring, kerb: v.kerb ? { width: n.kerbwidth, up: n.kerbup, height: n.kerbheight } : null, island: v.islands ? { up: n.islandup } : null, pavement: o.pavement || 'FLEXIBLE', runs: v.cut ? s.runs : null,
          words: Object.fromEntries(['mouth', 'kerb', 'ring', 'island', 'circle', 'fill', 'traffic', 'paving'].map((k) => [k, t('junction.part.' + k)])) });
      }
      const node = h('div', { class: 'dm-stack-sm', 'data-junction-form': '' }, fields, errorEl, sketch, told);
      fill(); const first = draw();
      return { node, state: s, draw, fill, result, settled, say, first };
    }

    /** Asks and saves. @param {any} o create's, and `save`: makes the steps, answers with the error's text @returns {Promise<boolean>} */
    async function open(o) {
      // Pressed while the junction is still reckoned it waits for that; the button is off, with the reason as its tip, when nothing can be drawn.
      const f = create(o); const check = async () => { try { await f.settled(); if (f.state.wrong || f.state.closed) return false; const error = await o.save(f.result()); f.say(error || ''); return !error; } catch (err) { f.say(String((err && /** @type {any} */ (err).message) || err)); return false; } };
      const asked = overlays.dialog.open({ title: t('junction.title', { main: o.main.name, side: o.side.name }), size: 'lg', body: f.node, actions: [{ label: t('common.close'), value: false }, { label: t('junction.save'), variant: 'primary', value: true, primary: true, check, attrs: { 'data-junction-save': '' } }] });
      const shell = f.node.closest('dialog'); const go = /** @type {any} */ (shell && shell.querySelector('[data-junction-save]')); f.state.heard = (text) => { if (go) { go.disabled = !!text; go.setAttribute('title', text); } }; f.state.heard(f.state.wrong);
      const done = !!(await asked); f.state.closed = true; f.state.turn++; return done;
    }
    return { create, open, STATE, outlineOf };
  });
})();
