// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Körspår (P-1961): a design vehicle of VGU, or one of the person's own measures, driven along a line, in one dialog. The picture shows the ground its body
 * sweeps, the way driven and the vehicle on its way; beside it stand how far the wheels turn and what of the model is in the way. The
 * area is saved as an IfcVirtualElement CLEARANCE, as high as the vehicle, so that it is found and tried against as any other part, or as
 * the area on the ground along the way (create_annotation's faces, P-2528).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/swept-path-form', ['ui/base', 'ui/basic', 'ui/overlays', 'analysis/swept-path', 'data/design-vehicles', 'ui/bearbeta/vehicle-choice'], (base, basic, overlays, swept, vehicles, choice) => {
    const { h, t, i18n, replace } = base;
    const NS = 'http://www.w3.org/2000/svg'; const WIDTH = 640; /** The picture is as high as what is driven needs, within these. */ const LOWEST = 120; const HIGHEST = 320; const PAD = 10;
    /** The longest way driven at a time (m), how many vehicles are drawn, the parts named, and the most corners of an outline in the core. */
    const LONGEST = 1000; const DRAWN = 8; const SHOWN = 10; const CORNERS = 500;
    const fmt = (/** @type {number} */ v, d = 2) => i18n.formatNumber(v, { maximumFractionDigits: d }); const degrees = (/** @type {number} */ r) => r * 180 / Math.PI; const tidy = (/** @type {number} */ v) => Number(v.toFixed(4)) + 0;
    async function turfOf() { const g = /** @type {any} */ (globalThis); if (!g.turf) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); if (!g.turf) throw new Error(t('geo.err.load')); return g.turf; }
    /** The part of the way between two distances, turned when it is driven the other way. @param {number[][]} way [x, y, z] @param {number} from @param {number} to @param {boolean} back */
    function partOf(way, from, to, back) {
      const out = /** @type {number[][]} */ ([]); let d = 0; const mix = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ u) => a.map((v, k) => v + (b[k] - v) * u);
      for (let i = 1; i < way.length; i++) { const [a, b] = [way[i - 1], way[i]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l && d + l > from && d < to) { if (!out.length) out.push(mix(a, b, Math.max(0, from - d) / l)); out.push(mix(a, b, Math.min(l, to - d) / l)); } d += l; }
      return back ? out.reverse() : out;
    }
    /** An outline at the height the way has beside each corner, with corners more where a side would lie more than 2 cm off that height. @param {number[][]} ring @param {number[][]} way [x, y, z] */
    function onWay(ring, way) {
      const at = (/** @type {number[]} */ p) => {
        let near = Infinity; let z = way[0][2];
        for (let i = 1; i < way.length; i++) { const [a, b] = [way[i - 1], way[i]]; const [dx, dy] = [b[0] - a[0], b[1] - a[1]]; const l = dx * dx + dy * dy; const u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; const d = Math.hypot(a[0] + dx * u - p[0], a[1] + dy * u - p[1]); if (d < near) { near = d; z = a[2] + (b[2] - a[2]) * u; } }
        return [p[0], p[1], z];
      };
      const out = /** @type {number[][]} */ ([]); const corners = ring.map(at); let spare = CORNERS - corners.length;
      const side = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ deep) => {
        let off = 0.02; let worst = /** @type {number[]|null} */ (null);
        for (let k = 1; k < 8; k++) { const q = at([a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8]); const d = Math.abs(q[2] - a[2] - (b[2] - a[2]) * k / 8); if (d > off) { off = d; worst = q; } }
        if (!worst || !deep || spare < 1) return;
        spare -= 1; side(a, worst, deep - 1); out.push(worst); side(worst, b, deep - 1);
      };
      corners.forEach((a, i) => { out.push(a); side(a, corners[(i + 1) % corners.length], 8); });
      return out;
    }
    const lengthOf = (/** @type {number[][]} */ way) => way.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - way[i - 1][0], p[1] - way[i - 1][1]) : 0), 0);
    /** The picture from above, with one scale. @param {number[][][]} rings @param {number[][]} way @param {any[]} steps @param {string} label */
    function pictureOf(rings, way, steps, label) {
      const el = (/** @type {string} */ name, /** @type {any} */ attrs) => { const x = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, String(v)); return x; };
      const svg = el('svg', { viewBox: `0 0 ${WIDTH} ${LOWEST}`, class: 'dm-sketch dm-sketch-wide', role: 'img', 'aria-label': label });
      const every = Math.max(1, Math.ceil(steps.length / DRAWN)); const some = steps.filter((_s, i) => i % every === 0 || i === steps.length - 1); const bodies = some.flatMap((s) => s.units.filter((/** @type {any} */ u) => u.wide).map((/** @type {any} */ u) => u.body));
      const all = rings.flat().concat(way, bodies.flat()); if (all.length < 2) return svg;
      const box = [0, 1].map((k) => all.reduce((b, p) => [Math.min(b[0], p[k]), Math.max(b[1], p[k])], [Infinity, -Infinity])); const span = box.map(([a, b]) => Math.max(b - a, 1e-6)); const k = Math.min((WIDTH - 2 * PAD) / span[0], (HIGHEST - 2 * PAD) / span[1]); const height = Math.max(LOWEST, Math.min(HIGHEST, Math.ceil(span[1] * k + 2 * PAD))); svg.setAttribute('viewBox', `0 0 ${WIDTH} ${height}`);
      const put = (/** @type {number[][]} */ pts) => pts.map((p) => [(WIDTH - span[0] * k) / 2 + (p[0] - box[0][0]) * k, (height + span[1] * k) / 2 - (p[1] - box[1][0]) * k].map((v) => v.toFixed(1)).join(',')).join(' ');
      for (const r of rings) svg.append(el('polygon', { points: put(r), class: 'dm-sketch-body', 'data-swept-area': '' }));
      for (const b of bodies) svg.append(el('polygon', { points: put(b), class: 'dm-sketch-vehicle' }));
      svg.append(el('polyline', { points: put(way), class: 'dm-sketch-line' })); return svg;
    }

    /**
     * @param {{way: number[][], heights?: {lines: string[], ground: boolean, level: boolean}, name?: string, standing?: (() => Promise<any[]|null>)|null, schema?: string, onAsked?: (enough: boolean) => void}} o way: the line in the project's
     *   coordinates [x, y, z]; heights: what gave a way that is drawn its height (swept-path's laidOn); standing: the model's parts {id, typ, namn, pos, ix};
     *   onAsked: told at every change whether the measures are enough to drive with
     */
    function create(o) {
      const v = vehicles.last(); const whole = lengthOf(o.way); const s = { from: '0', to: String(Math.floor(Math.min(whole, LONGEST) * 1000) / 1000), back: false, margin: '0.25', low: '0.2', as: 'body', busy: false, turn: 0, hits: /** @type {any[]|null} */ (null), answer: /** @type {any} */ (null), way: /** @type {number[][]} */ ([]), error: '' };
      const fields = h('div', { class: 'dm-stack-sm' }); const about = h('div', { class: 'dm-stack-xs', role: 'status', 'data-swept-standard': '' }); const sketch = h('div', { 'data-swept-sketch': '' }); const told = h('div', { class: 'dm-stack-xs', role: 'status', 'data-swept-facts': '' }); const met = h('div', { class: 'dm-stack-xs', role: 'status', 'data-swept-met': '' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-swept-error': '', hidden: true });
      const sign = i18n.formatNumber(0.5).charAt(1);
      const input = (/** @type {string} */ key, /** @type {() => string} */ get, /** @type {(v: string) => void} */ set, /** @type {any} */ more = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('swept.' + key), title: t(`swept.${key}.tip`), 'data-swept-field': key, value: get().replace('.', more.inputmode === 'text' ? '.' : sign), inputmode: 'decimal' }, more)));
        el.addEventListener('change', () => { set(String(el.value || '').trim()); vehicles.keep(v); void draw(); }); return el;
      };
      /** What the area is saved as: the vehicle's space, or the area on the ground. */
      const savedAs = () => basic.select(t('swept.as'), ['body', 'area'].map((x) => ({ value: x, label: t('swept.as.' + x) })), s.as, (x) => { s.as = x; say(''); }, { title: t('swept.as.tip'), 'data-swept-field': 'as' });
      const measure = (/** @type {string} */ key) => input(key, () => v.values[key] || '', (x) => { v.values[key] = x; });
      function fill() {
        const keys = vehicles.FORMS[/** @type {'rigid'} */ (v.form)]; const own = keys.filter((k) => !k.includes('.')); const pulled = keys.filter((k) => k.startsWith('trailer.')); const second = keys.filter((k) => k.startsWith('second.'));
        const back = /** @type {any} */ (h('dm-switch', { label: t('swept.back'), title: t('swept.back.tip'), 'data-swept-field': 'back' })); back.checked = s.back; back.addEventListener('change', () => { s.back = !!back.checked; void draw(); });
        const group = (/** @type {string} */ key, /** @type {any[]} */ list) => h('details', { class: 'dm-more', open: '', 'data-swept-group': key }, h('summary', { text: t('swept.group.' + key) }), h('div', { class: 'dm-row-wrap' }, list));
        replace(fields,
          group('vehicle', [choice.select(v, () => { fill(); void draw(); }, { 'data-swept-field': 'standard' }), basic.select(t('swept.form'), Object.keys(vehicles.FORMS).map((x) => ({ value: x, label: t('swept.form.' + x) })), v.form, (x) => { v.form = x; vehicles.keep(v); fill(); void draw(); }, { title: t('swept.form.tip'), 'data-swept-field': 'form' }),
            input('name', () => v.name, (x) => { v.name = x; }, { inputmode: 'text' }), ...own.map(measure), input('height', () => v.height, (x) => { v.height = x; }), input('most', () => v.most, (x) => { v.most = x; })]),
          pulled.length ? group('trailer', pulled.map(measure)) : null, second.length ? group('second', second.map(measure)) : null, about,
          group('way', [input('from', () => s.from, (x) => { s.from = x; }), input('to', () => s.to, (x) => { s.to = x; }), input('margin', () => s.margin, (x) => { s.margin = x; }), input('low', () => s.low, (x) => { s.low = x; }), back, savedAs()]));
      }
      /** What is driven, or an error's key with the field it is about. */
      function asked() {
        const { units, wrong } = vehicles.unitsOf(v); const standing = vehicles.standingOf(v); if (wrong) return { wait: standing ? standing.missing.includes(wrong) : !vehicles.FORMS[/** @type {'rigid'} */ (v.form)].some((k) => v.values[k]), error: t('swept.err.measure', { name: t('swept.' + wrong) }) };
        const n = (/** @type {string} */ key, /** @type {string} */ text, /** @type {number} */ lo, /** @type {number} */ hi, none = NaN) => { const x = vehicles.numberOf(text); const y = x === null ? none : x; if (!(y >= lo && y <= hi) && !(x === null && y === none && Number.isFinite(none))) throw new Error(t('swept.err.measure', { name: t('swept.' + key) })); return y; };
        try {
          const from = n('from', s.from, 0, whole); const to = Math.min(whole, n('to', s.to, 0, whole + 0.001)); if (to - from < 1) throw new Error(t('swept.err.short')); if (to - from > LONGEST + 0.001) throw new Error(t('swept.err.long', { m: fmt(LONGEST) }));
          return { units, from, to, margin: n('margin', s.margin, 0, 5), low: n('low', s.low, 0, 5), height: v.height ? n('height', v.height, 0.1, 10) : null, most: v.most ? n('most', v.most, 1, 89) : null };
        } catch (err) { return { error: /** @type {any} */ (err).message }; }
      }
      const say = (/** @type {string} */ text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      async function draw() {
        const mine = ++s.turn; const q = /** @type {any} */ (asked()); s.answer = null; s.hits = null; replace(met); replace(about, ...choice.about(v)); say(q.error && !q.wait ? q.error : '');
        const standing = vehicles.standingOf(v); const lacks = q.wait && standing ? standing.missing : [];
        if (o.onAsked) o.onAsked(!q.error); if (q.error) { replace(sketch, pictureOf([], o.way, [], t('swept.sketch'))); replace(told, h('p', { class: 'dm-help dm-small', 'data-swept-wait': '', text: lacks.length ? t('swept.wait.missing', { code: standing.std.code, list: choice.list(lacks) }) : t('swept.wait') })); return; }
        const way = partOf(o.way, q.from, q.to, s.back); const steps = swept.drive(way.map((p) => p.slice(0, 2)), q.units); const most = swept.mostOf(steps);
        try {
          const turf = await turfOf(); if (mine !== s.turn) return;
          const rings = await swept.areaOf(turf, steps, { margin: q.margin, stopped: () => mine !== s.turn }); if (mine !== s.turn) return;
          s.way = way; s.answer = Object.assign({}, q, { rings, steps, most });
        } catch (err) { if (mine !== s.turn) return; D.log('swept-path', err); say(String((err && /** @type {any} */ (err).message) || err)); return; }
        const { rings } = s.answer; const joints = most.bends; const turned = degrees(Math.abs(most.steer.angle));
        replace(sketch, pictureOf(rings, way, steps, t('swept.sketch')));
        const behind = q.units[0].wheels ? '.rear' : '';
        replace(told, h('p', { class: 'dm-small', 'data-swept-vehicle': '', text: t('swept.fact.vehicle', { vehicle: choice.titleOf(v) }) }), h('p', { class: 'dm-small', 'data-swept-steer': turned.toFixed(2), text: t('swept.fact.steer' + behind, { a: fmt(turned, 1), d: fmt(most.steer.d + 0, 1) }) }),
          joints.length ? h('p', { class: 'dm-small', 'data-swept-bend': '', text: t('swept.fact.bend', { a: fmt(Math.max(...joints.map((/** @type {any} */ b) => degrees(Math.abs(b.angle)))), 1) }) }) : null,
          h('p', { class: 'dm-small', 'data-swept-size': '', text: t('swept.fact.area', { a: fmt(rings.reduce((/** @type {number} */ sum, /** @type {number[][]} */ r) => sum + swept.sizeOf(r), 0), 1) }) }),
          q.most !== null && turned > q.most ? h('p', { class: 'dm-warn dm-small', 'data-swept-over': '', text: t('swept.over' + behind, { a: fmt(turned, 1), most: fmt(q.most, 1) }) }) : null,
          o.heights ? h('p', { class: 'dm-small', 'data-swept-height': '', text: t('swept.fact.height', { list: i18n.listOf(o.heights.lines.map((/** @type {string} */ name) => t('swept.on.line', { name })).concat(o.heights.ground ? t('swept.on.ground') : [], o.heights.level ? t('swept.on.level') : []), 5) }) }) : null,
          h('p', { class: 'dm-help dm-xs', text: t('swept.about') }),
          o.standing ? h('div', null, basic.button({ label: t('swept.try'), icon: 'box', size: 'sm', title: t('swept.try.tip'), 'data-swept-try': '', onClick: () => tried() })) : null);
      }
      /** The model's parts tried against the area. */
      async function tried() {
        const a = s.answer; if (!a || s.busy || !o.standing) return; if (a.height === null) { say(t('swept.err.height')); return; }
        const mine = s.turn; s.busy = true; say(''); replace(met, h('p', { class: 'dm-help dm-small', text: t('swept.trying') }));
        try {
          const items = (await o.standing()) || []; const ids = new Set(await swept.hitsOf(items, a.rings, s.way, { low: a.low, high: a.height, stopped: () => mine !== s.turn }));
          if (mine === s.turn) {
            s.hits = items.filter((x) => ids.has(x.id));
            replace(met, h('p', { class: s.hits.length ? 'dm-warn dm-small' : 'dm-small', 'data-swept-hits': String(s.hits.length), text: !items.length ? t('swept.nothing') : t(s.hits.length ? 'swept.hits' : 'swept.free', { n: s.hits.length, of: fmt(items.length) }) }),
              s.hits.length ? h('ul', { class: 'dm-stack-xs' }, s.hits.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-swept-hit': String(x.id), text: [x.namn, x.typ].filter(Boolean).join(', ') || '#' + x.id }))) : null,
              s.hits.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(s.hits.length - SHOWN) }) }) : null);
          }
        } catch (err) { if (mine === s.turn) { replace(met); say(String((err && /** @type {any} */ (err).message) || err)); } }
        s.busy = false;
      }
      /** What is saved: every area as an outline in the project's plane, its lowest height and how high it is, or its corners at the way's height by them. Throws an error to show. */
      function result() {
        const q = /** @type {any} */ (asked()); if (q.error) throw new Error(q.error); const a = s.answer; if (!a) throw new Error(t('swept.err.busy'));
        const area = s.as === 'area'; if (!area && !/^IFC4X3/i.test(o.schema || '')) throw new Error(t('swept.err.schema')); if (!area && a.height === null) throw new Error(t('swept.err.height'));
        const z = s.way.map((p) => p[2]); const low = z.reduce((m, x) => Math.min(m, x), Infinity); const high = z.reduce((m, x) => Math.max(m, x), -Infinity);
        const name = t('swept.saved.name', { vehicle: choice.titleOf(v), line: o.name || t('swept.saved.drawn') });
        const rings = a.rings.map((/** @type {number[][]} */ r) => { let out = r; for (let w = 0.02; out.length > CORNERS && w < 0.5; w *= 1.5) out = swept.thinned(r.concat([r[0]]), w).slice(0, -1); return out; });
        if (area) {
          return { as: 'area', name, rings: rings.map((/** @type {number[][]} */ r) => onWay(r, s.way).map((p) => p.map(tidy))) };
        }
        return { as: 'body', name, low, depth: tidy(high - low + a.height), rings };
      }
      const node = h('div', { class: 'dm-stack-sm', 'data-swept-form': '' }, fields, errorEl, sketch, told, met);
      fill(); const first = draw();
      return { node, state: s, vehicle: v, draw, fill, tried, result, say, first };
    }

    /** Asks and saves. @param {any} o create's, and `save`: makes the steps of result(), answers with the error's text @returns {Promise<boolean>} whether it was saved */
    async function open(o) {
      let enough = false; let foot = /** @type {HTMLElement|null} */ (null);
      // Without the vehicle's measures there is no area to save: the form says what is lacking, and the button waits.
      const f = create(Object.assign({}, o, { onAsked: (/** @type {boolean} */ yes) => { enough = yes; if (foot) foot.toggleAttribute('disabled', !yes); } }));
      const check = async () => { try { const error = await o.save(f.result()); f.say(error || ''); return !error; } catch (err) { f.say(String((err && /** @type {any} */ (err).message) || err)); return false; } };
      const asked = overlays.dialog.open({ title: t('swept.title', { name: o.name || t('swept.saved.drawn') }), size: 'lg', body: f.node, actions: [{ label: t('common.close'), value: false }, { label: t('swept.save'), variant: 'primary', value: true, primary: true, attrs: { 'data-swept-save': '' }, check }] });
      const dialog = f.node.closest('dialog'); foot = dialog && dialog.querySelector('[data-swept-save]'); if (foot) foot.toggleAttribute('disabled', !enough);
      const done = !!(await asked);
      f.state.turn++; return done;
    }
    return { create, open, partOf, lengthOf, onWay };
  });
})();
