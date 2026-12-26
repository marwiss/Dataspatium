// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A profile of one's own (core 1.64.0's shape.path with a polygon), in a dialog: its corners are clicked in a drawing with a grid or
 * written in a table, in millimetres from the line that is swept along, to the left and up, as seen looking along the line. It is
 * given back as the core takes it, in metres. A side may bend as an arc, by how far out its middle lies, and the profile may have holes
 * (core 1.120.0, P-2197). A profile at the other end of a stretch is drawn with as many corners, arcs and holes as the first, `like`.
 * On a face of a type's form (`plane`, P-2639) it is an outline seen from outside, to the right and up from the face's middle.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/profile-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/arc-outline'], (base, basic, overlays, arcs) => {
    const { h, t, i18n, replace } = base;
    const NS = 'http://www.w3.org/2000/svg'; const SIDE = 400;
    /** How far the drawing reaches to each side of the line and up, in mm, and what a click there is rounded to. */
    const REACH = { 100: 1, 500: 5, 2000: 20 }; /** On a face, which may be larger. */ const REACH_PLANE = Object.assign({ 10000: 100 }, REACH);
    /** The most corners of a profile drawn here. */
    const MOST = 64;
    /** The most holes in one, as in the core. */
    const HOLES = 20;
    /** The most a straight piece of an arc turns where an arc is drawn and checked. */
    const PIECE = Math.PI / 18;
    /** What one may begin from, in mm. */
    const STARTS = {
      box: [[-50, -50], [50, -50], [50, 50], [-50, 50]],
      chamfer: [[0, 0], [15, 0], [15, 60], [5, 70], [0, 70]],
      cove: [[0, 0], [10, 0], [16, 15], [28, 32], [45, 44], [60, 50], [60, 60], [0, 60]],
      angle: [[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]],
      foot: [[-300, -200], [300, -200], [300, 0], [100, 0], [100, 300], [-100, 300], [-100, 0], [-300, 0]],
      round: [[50, 0, 14.6], [0, 50, 14.6], [-50, 0, 14.6], [0, -50, 14.6]],
    };
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.').replace('−', '-'); return x === '' ? NaN : Number(x); };
    const fmt = (v) => i18n.formatNumber(v, { maximumFractionDigits: 1, useGrouping: false });
    const turned = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

    // A corner here is [to the left, up] in mm, and [.., .., out] when the middle of the side to the next lies so far outside the straight one.
    const around = (/** @type {number[][]} */ pts) => (pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? -1 : 1);
    /** The corners as the core has them, an arc by a point of its own. @param {number[][]} pts */
    const curvedOf = (pts) => { const turn = around(pts); return pts.map((p, i) => arcs.bent(p, pts[(i + 1) % pts.length], -turn * (p[2] || 0))); };
    const flat = (/** @type {number[][]} */ pts) => { const ring = curvedOf(pts); return ring.flatMap((p, i) => (arcs.isArc(p) ? arcs.points(p, p.slice(2), ring[(i + 1) % ring.length], PIECE).slice(0, -1) : [p])); };
    /** The corners here of an outline in metres. @param {number[][]} ring */
    const read = (ring) => { const turn = around(ring); const mm = (/** @type {number} */ v) => Math.round(v * 1e4) / 10; return ring.map((p, i) => { const out = mm(-turn * arcs.height(p, ring[(i + 1) % ring.length])); return [mm(p[0]), mm(p[1])].concat(out ? [out] : []); }); };
    const written = (/** @type {number[][]} */ pts) => curvedOf(pts.map((p) => p.map((v) => Math.round(v * 10) / 1e4)));

    /** Whether two profiles, each {outline, holes} in metres, may be the two ends of one stretch: as many corners, arcs that bend the same way and holes, in the same order. @param {any} a @param {any} b */
    function alike(a, b) {
      const [p, q] = [a, b].map((x) => [x.outline].concat(x.holes || []).map(read)); const sign = (/** @type {number[]} */ c) => Math.sign(c[2] || 0);
      return p.length === q.length && p.every((ring, i) => ring.length === q[i].length && around(ring) === around(q[i]) && ring.every((c, k) => sign(c) === sign(q[i][k])));
    }
    /** What is wrong with the holes: each lies inside the outline and beside the others. Corners in straight pieces. @param {number[][][]} rings the outline first */
    function holesWrong([outer, ...holes]) {
      const inside = (/** @type {number[]} */ p, /** @type {number[][]} */ ring) => ring.reduce((is, a, i) => { const b = ring[(i + 1) % ring.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] ? !is : is; }, false);
      const beside = (/** @type {number[]} */ p, /** @type {number[]} */ a, /** @type {number[]} */ b) => { const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1; const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)); return Math.hypot(a[0] + (b[0] - a[0]) * k - p[0], a[1] + (b[1] - a[1]) * k - p[1]); };
      const meet = (/** @type {number[][]} */ r, /** @type {number[][]} */ s) => r.some((a, i) => { const b = r[(i + 1) % r.length]; return s.some((p, j) => { const q = s[(j + 1) % s.length]; return ((turned(a, b, p) > 0) !== (turned(a, b, q) > 0) && (turned(p, q, a) > 0) !== (turned(p, q, b) > 0)) || Math.min(beside(p, a, b), beside(a, p, q)) < 0.1; }); });
      return holes.some((h1, i) => !h1.every((p) => inside(p, outer)) || meet(h1, outer) || holes.slice(i + 1).some((k) => meet(h1, k) || inside(h1[0], k) || inside(k[0], h1)));
    }

    /** What is wrong with the corners, as a text's key; '' when they are a profile. @param {number[][]} corners */
    function wrongOf(corners) {
      if (corners.some((p) => !p.every(Number.isFinite))) return 'number';
      if (corners.length < 3) return 'few';
      if (corners.length > MOST) return 'many';
      if (corners.some((p, i) => { const q = corners[(i + 1) % corners.length]; return p[0] === q[0] && p[1] === q[1]; })) return 'same';
      const pts = corners.some((p) => p[2]) ? flat(corners) : corners; const n = pts.length;
      const between = (a, b, p) => Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
      for (let i = 0; i < n; i++) {
        const [a, b, c] = [pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
        if (a[0] === b[0] && a[1] === b[1]) return 'same';
        // Back along the side before.
        if (turned(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return 'crosses';
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue;
          const [p, q] = [pts[j], pts[(j + 1) % n]]; const [k, l, m, o] = [turned(a, b, p), turned(a, b, q), turned(p, q, a), turned(p, q, b)];
          if ((k > 0) !== (l > 0) && (m > 0) !== (o > 0) && k * l !== 0 && m * o !== 0) return 'crosses';
          if ((k === 0 && between(a, b, p)) || (l === 0 && between(a, b, q)) || (m === 0 && between(p, q, a)) || (o === 0 && between(p, q, b))) return 'crosses';
        }
      }
      return '';
    }
    /** The profile's width and height, in what its corners are given in. @param {number[][]} outline as the core has it */
    const sizeOf = (outline) => { const pts = arcs.chords(outline).concat(outline.filter(arcs.isArc).map((/** @type {number[]} */ p) => p.slice(2))); return [0, 1].map((k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]))); };

    /**
     * @param {number[][]|null} outline the profile there is, in metres @param {number[][][]} [holes] its holes @param {any} [like] {outline, holes} of the stretch's other end
     * @param {{title: string, guide: number[][]}|null} [plane] an outline on a face: guide, the face's own, is drawn under it
     * @returns {{node: HTMLElement, state: {pts: number[][], rings: number[][][], at: number, reach: number}, result: () => number[][], holes: () => number[][][], say: (text: string) => void, click: (x: number, y: number) => void}}
     *   result throws an error to show; click takes a place in the drawing, 0 to 400 from its upper left corner. `pts` are the corners of the ring worked on: `at` 0 the outline, then the holes
     */
    function create(outline, holes = [], like = null, plane = null) {
      const REACHES = /** @type {Record<string, number>} */ (plane ? REACH_PLANE : REACH); const side = plane ? -1 : 1; const under = plane ? read(plane.guide) : [];
      const st = { rings: [outline || [], ...holes].map(read), at: 0, reach: 100, get pts() { return st.rings[st.at]; }, set pts(v) { st.rings[st.at] = v; } };
      /** What is wrong with the whole: its text, '' when nothing. */
      const fault = () => {
        for (const [i, ring] of st.rings.entries()) { const wrong = wrongOf(ring); if (wrong) return { key: wrong, text: (i ? `${t('profile.hole', { n: i })}: ` : '') + t('profile.err.' + wrong, { most: MOST }) }; }
        if (st.rings.length > 1 && holesWrong(st.rings.map(flat))) return { key: 'hole', text: t('profile.err.hole') };
        if (like && !alike(like, { outline: written(st.rings[0]), holes: st.rings.slice(1).map(written) })) return { key: 'like', text: t('profile.err.like') };
        return { key: '', text: '' };
      };
      const reaches = Object.keys(REACHES).map(Number);
      const fit = () => { const far = Math.max(0, ...st.rings.flat().concat(under).flatMap((p) => p.slice(0, 2)).map(Math.abs)) || (plane ? 500 : 0); st.reach = reaches.find((r) => far <= r) || reaches[reaches.length - 1]; };
      fit();
      const tip = (key) => ({ title: t(`profile.${key}.tip`), 'data-profile': key });
      const svg = document.createElementNS(NS, 'svg'); const tableBox = h('div'); const told = h('p', { class: 'dm-small', role: 'status', 'data-profile-facts': '' });
      const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-profile-error': '' }); const tools = h('div', { class: 'dm-row-wrap' });
      for (const [k, v] of Object.entries({ viewBox: `0 0 ${SIDE} ${SIDE}`, class: 'dm-sketch dm-sketch-pad', role: 'img', 'aria-label': t(plane ? 'solids.outline.sketch' : 'profile.sketch') })) svg.setAttribute(k, v);
      // The line in the middle, what lies to the left of it on the left.
      const scale = () => SIDE / 2 / st.reach;
      const put = (p) => [SIDE / 2 - side * p[0] * scale(), SIDE / 2 - p[1] * scale()].map((v) => Number(v.toFixed(1)));
      const make = (tag, attrs) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); svg.append(el); return el; };
      function draw() {
        svg.replaceChildren();
        for (let i = 0; i <= 20; i++) { const v = SIDE / 20 * i; make('line', { x1: v, y1: 0, x2: v, y2: SIDE, class: 'dm-sketch-edge' }); make('line', { x1: 0, y1: v, x2: SIDE, y2: v, class: 'dm-sketch-edge' }); }
        make('line', { x1: SIDE / 2, y1: 0, x2: SIDE / 2, y2: SIDE, class: 'dm-sketch-axis' }); make('line', { x1: 0, y1: SIDE / 2, x2: SIDE, y2: SIDE / 2, class: 'dm-sketch-axis' });
        if (under.length) make('polygon', { points: under.map((p) => put(p).join(',')).join(' '), class: 'dm-sketch-body' });
        const good = st.pts.filter((p) => p.every(Number.isFinite)); const whole = st.rings.map((r) => r.filter((p) => p.every(Number.isFinite))).filter((r) => r.length);
        for (const r of whole) make(r.length > 2 ? 'polygon' : 'polyline', { points: (r.length > 2 ? flat(r) : r).map((p) => put(p).join(',')).join(' '), class: 'dm-sketch-line' });
        for (const p of good) { const [cx, cy] = put(p); make('circle', { cx, cy, r: 4, class: 'dm-sketch-node' }); }
        const some = st.rings.some((r) => r.length); const wrong = some ? fault() : { key: '', text: '' }; const size = wrong.key && wrong.key !== 'like' || !some ? [] : sizeOf(curvedOf(st.rings[0]));
        told.textContent = size.length ? t('profile.size', { width: fmt(size[0]), height: fmt(size[1]), n: st.rings.reduce((n, r) => n + r.length, 0) }) + (st.rings.length > 1 ? `, ${t('profile.holes', { n: st.rings.length - 1 })}` : '') : t('profile.about', { step: fmt(REACHES[st.reach]) });
        say(wrong.key && wrong.key !== 'few' ? wrong.text : '');
      }
      function say(text) { errorEl.textContent = text; }
      function fill() {
        const HEADS = plane ? ['solids.outline.right', 'solids.outline.up', 'profile.arc'] : ['profile.left', 'profile.up', 'profile.arc'];
        const cell = (p, i, k) => {
          const input = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', value: Number.isFinite(p[k]) ? fmt(p[k]) : '', inline: '', 'aria-label': `${t(HEADS[k])}, ${t('profile.corner', { n: i + 1 })}`, title: t(HEADS[k] + '.tip'), 'data-profile-cell': `${i}.${k}` }));
          // An empty arc, or one of 0, is a straight side.
          input.addEventListener('change', () => { const v = numberOf(input.value); if (k === 2 && (v === 0 || !input.value.trim())) p.length = 2; else p[k] = v; draw(); });
          return input;
        };
        const icon = (key, i, name, more) => basic.button({ label: t('profile.' + key, { n: i + 1 }), icon: name, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(`profile.${key}.tip`), 'data-profile-row': `${key}.${i}`, ...more });
        replace(tableBox, st.pts.length ? h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, ['profile.corner.head', ...HEADS, 'line.act'].map((k) => h('th', { scope: 'col', text: t(k) })))),
          h('tbody', null, st.pts.map((p, i) => h('tr', null, h('td', { text: String(i + 1) }), h('td', null, cell(p, i, 0)), h('td', null, cell(p, i, 1)), h('td', null, cell(p, i, 2)),
            h('td', null, icon('add', i, 'plus', { onClick: () => { halve(i); all(); } }), icon('remove', i, 'trash-2', { onClick: () => { st.pts.splice(i, 1); all(); } }))))))) : null);
        const names = st.rings.map((_r, i) => (i ? t('profile.hole', { n: i }) : t('profile.outline')));
        replace(tools,
          st.rings.length > 1 ? basic.select(t('profile.ring'), names.map((label, i) => ({ value: String(i), label })), String(st.at), (v) => { st.at = Number(v); all(); }, Object.assign({ inline: '' }, tip('ring'))) : null,
          basic.select(t('profile.start'), [{ value: '', label: t('profile.start.none') }].concat(Object.keys(STARTS).map((v) => ({ value: v, label: t('profile.start.' + v) }))), '', (v) => { if (!v) return; st.pts = STARTS[/** @type {'cove'} */ (v)].map((p) => p.slice()); fit(); all(); }, Object.assign({ inline: '' }, tip('start'))),
          basic.select(t('profile.reach'), reaches.map((r) => ({ value: String(r), label: t('profile.reach.of', { r: fmt(r), step: fmt(REACHES[r]) }) })), String(st.reach), (v) => { st.reach = Number(v); draw(); }, Object.assign({ inline: '' }, tip('reach'))),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('profile.back'), icon: 'undo-2', size: 'sm', disabled: st.pts.length ? null : '', ...tip('back'), onClick: () => { st.pts.pop(); all(); } }),
          basic.button({ label: t('profile.mirror'), icon: 'align-center-vertical', size: 'sm', disabled: st.pts.length ? null : '', ...tip('mirror'), onClick: () => { st.rings = st.rings.map(mirrored); all(); } }),
          basic.button({ label: t('profile.clear'), icon: 'trash-2', size: 'sm', disabled: st.pts.length ? null : '', ...tip('clear'), onClick: () => { st.pts = []; all(); } }),
          basic.button({ label: t('profile.hole.add'), icon: 'plus', size: 'sm', disabled: st.rings.length <= HOLES && !wrongOf(st.rings[0]) && st.rings.every((r) => r.length) ? null : '', ...tip('hole.add'), onClick: () => { st.rings.push([]); st.at = st.rings.length - 1; all(); } }),
          st.at ? basic.button({ label: t('profile.hole.remove'), icon: 'trash-2', size: 'sm', ...tip('hole.remove'), onClick: () => { st.rings.splice(st.at, 1); st.at = 0; all(); } }) : null));
      }
      const all = () => { fill(); draw(); };
      /** A new corner in the middle of the side after a corner, on its arc when it is one. @param {number} i */
      function halve(i) {
        const p = st.pts[i]; const q = st.pts[(i + 1) % st.pts.length]; const round = (/** @type {number} */ v) => Math.round(v * 10) / 10; const out = p[2] || 0;
        if (!out) { st.pts.splice(i + 1, 0, [0, 1].map((k) => round((p[k] + q[k]) / 2))); return; }
        const c = curvedOf(st.pts)[i]; const half = Math.hypot(c[2] - p[0], c[3] - p[1]); const r = (Math.hypot(q[0] - p[0], q[1] - p[1]) ** 2 / 4 + out * out) / (2 * Math.abs(out)); const less = round(Math.sign(out) * (r - Math.sqrt(Math.max(0, r * r - half * half / 4))));
        p[2] = less; st.pts.splice(i + 1, 0, [round(c[2]), round(c[3]), less]);
      }
      /** A ring on the line's other side, its corners the other way round, so that each arc goes with the side it is on. @param {number[][]} ring */
      const mirrored = (ring) => ring.map((_p, i) => { const p = ring[ring.length - 1 - i]; const side = ring[(2 * ring.length - 2 - i) % ring.length]; return [0 - p[0], p[1]].concat(side[2] ? [side[2]] : []); });
      function click(x, y) {
        const step = REACHES[st.reach]; const near = (v) => Math.round(v / scale() / step) * step + 0;
        const p = [near(side * (SIDE / 2 - x)), near(SIDE / 2 - y)];
        // The first corner again closes the profile, which it is all the time.
        if (st.pts.some((q, i) => (i === 0 || i === st.pts.length - 1) && q[0] === p[0] && q[1] === p[1])) return;
        st.pts.push(p); all();
      }
      svg.addEventListener('click', (ev) => { const box = svg.getBoundingClientRect(); if (box.width > 0) click((ev.clientX - box.left) / box.width * SIDE, (ev.clientY - box.top) / box.height * SIDE); });
      all();
      const node = h('div', { class: 'dm-stack-sm', 'data-profile-form': '' }, h('p', { class: 'dm-help dm-small', text: t(plane ? 'solids.outline.intro' : 'profile.intro') }), tools, h('div', { class: 'dm-sketch-parts' }, h('div', { class: 'dm-stack-sm' }, svg, h('div', { class: 'dm-sketch-said' }, told, errorEl)), tableBox));
      const result = () => { const wrong = fault(); if (wrong.key) throw new Error(wrong.text); return written(st.rings[0]); };
      return { node, state: st, result, holes: () => st.rings.slice(1).map(written), say, click };
    }

    /** Asks for the profile; null when it is left. @param {{outline: number[][]|null, holes?: number[][][]}} now in metres @param {any} [like] the stretch's other end, for the profile at its end @param {{title: string, guide: number[][]}|null} [plane] a face of a type's form, as in create @returns {Promise<{outline: number[][], holes: number[][][]}|null>} */
    async function open(now, like = null, plane = null) {
      const f = create(now.outline, now.holes, like, plane);
      const check = () => { try { f.result(); return true; } catch (err) { f.say(String((err && err.message) || err)); return false; } };
      const ok = await overlays.dialog.open({ title: plane ? plane.title : t(like ? 'profile.title.end' : 'profile.title'), size: 'lg', body: f.node, actions: [{ label: t('common.cancel'), value: false }, { label: t(plane ? 'solids.outline.save' : 'profile.save'), variant: 'primary', value: true, primary: true, check }] });
      return ok ? { outline: f.result(), holes: f.holes() } : null;
    }
    return { create, open, wrongOf, sizeOf, alike, STARTS };
  });
})();
