// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rita form (P-2639): the form of a type drawn freely, as outlines extruded from a face or turned about an axis beside them. The dialog shows the type's bodies from an angle; a
 * face is chosen in the picture or in the list, an outline is drawn on it (ui/bearbeta/profile-form), and the depth is written. The
 * corners of an outline can be rounded, and an outline cut through a body from its end, or into it from any of its faces (P-2642); the edges between its sides and its ends are rounded or bevelled (P-2938). What the type
 * has now comes from the core's type_solids, which also says why a type is not drawn so. The answer is what set_type_solids takes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-solids', ['ui/base', 'ui/basic', 'ui/overlays', 'data/type-solids', 'ui/bearbeta/profile-form'], (base, basic, overlays, solids, profile) => {
    const { h, t, i18n, replace } = base; const NS = 'http://www.w3.org/2000/svg'; const SIDE = 400;
    /** The depth a new body gets, in metres, till another is written. */ const DEPTH = 0.1;
    /** The depth something is cut out to at first, in metres. */ const POCKET = 0.02;
    /** The least and the most depth the core takes, in metres. */ const LEAST = 0.0005; const MOST = 200;
    const mm = (/** @type {number} */ v) => i18n.formatNumber(Math.round(v * 1e4) / 10, { maximumFractionDigits: 1, useGrouping: false });
    const metres = (/** @type {any} */ v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? NaN : Number(x) / 1000; };

    /**
     * The form for what the type has. @param {any} got the core's facts @param {{changed: () => void, outline?: (now: any, plane: any) => Promise<any>}} host outline: asks for an outline, profile-form's dialog
     * @returns {{node: HTMLElement, state: {bodies: any[], face: string, turn: number, below: boolean}, wrong: () => string, result: () => any[], draw: () => Promise<void>, cut: () => Promise<void>, carve: () => Promise<void>, choose: (key: string) => void}}
     */
    function create(got, host) {
      const st = { bodies: /** @type {any[]} */ ((got.solids || []).map((/** @type {any} */ s) => Object.assign({}, s))), face: '', turn: 0, below: false }; const had = st.bodies.length; const ask = host.outline || ((now, plane) => profile.open(now, null, plane));
      const svg = document.createElementNS(NS, 'svg'); for (const [k, v] of Object.entries({ viewBox: `0 0 ${SIDE} ${SIDE * 0.75}`, class: 'dm-sketch', role: 'img', 'aria-label': t('solids.picture') })) svg.setAttribute(k, v);
      const list = h('div', { class: 'dm-stack-sm', 'data-solids-list': '' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-solids-error': '' }); /** Why the form cannot be used yet, and what to do. */ const still = h('p', { class: 'dm-help dm-small', 'data-solids-still': '' });
      const where = /** @type {any} */ (h('dm-select', { label: t('solids.face'), title: t('solids.face.tip'), 'data-solids-face': '' })); where.addEventListener('change', () => choose(String(where.value || '')));
      const nameOf = (/** @type {number} */ i) => t('solids.body', { n: i + 1 });
      const all = () => st.bodies.flatMap((b, i) => solids.faces(b, i).map((/** @type {any} */ f) => ({ f, label: `${nameOf(i)}: ${t('solids.face.' + f.side, { n: f.n })}, ${mm(f.width)} × ${mm(f.height)} mm` }))).concat(solids.PLANES.map((/** @type {any} */ f) => ({ f, label: t('solids.plane.' + f.side) })));
      /** What keeps the bodies from being the type's form, '' when nothing does. */
      function wrong() {
        if (!st.bodies.length) return t('solids.err.none');
        if (st.bodies.some((b) => b.bad)) return t('solids.err.round');
        if (st.bodies.some((b) => b.axis && !(b.angle >= 0.1 && b.angle <= 360))) return t('solids.err.angle');
        if (st.bodies.some((b) => b.axis && b.gap !== undefined && !(b.gap >= 0 && b.gap <= 100))) return t('solids.err.gap');
        if (st.bodies.some((b) => [b.axis ? null : b].concat(b.cuts || []).some((/** @type {any} */ x) => x && x.outline && !x.axis && !(x.depth >= LEAST && x.depth <= MOST)))) return t('solids.err.depth', { least: mm(LEAST), most: mm(MOST) });
        if (st.bodies.some((b) => b.edge && !b.axis && !(b.edge.size > 0 && b.edge.size <= b.depth / (b.edge.at === 'both' ? 2 : 1) + 1e-9))) return t('solids.err.edge');
        return st.bodies.some((b) => b.keep === null) && st.bodies.some(solids.loose) ? t('solids.err.loose') : '';
      }
      /** Whether a measure is half written, so that no picture can be made of it: the last one stays till it is whole. */
      const unread = () => st.bodies.some((b) => (b.axis ? !(b.angle > 0) || (b.side && !(b.gap >= 0)) : b.outline && !(b.depth > 0)) || (b.cuts || []).some((/** @type {any} */ c) => !c.axis && !(c.depth > 0)));
      function paint() {
        if (svg.firstChild && unread()) return;
        svg.replaceChildren(); const seen = solids.picture(st.bodies, st.turn, st.below, SIDE); const make = (/** @type {string} */ tag, /** @type {any} */ attrs) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); svg.append(el); return el; };
        for (const x of seen.shapes) {
          const el = make('path', { d: x.rings.map((/** @type {number[][]} */ r) => 'M' + r.map((p) => p.join(' ')).join('L') + 'Z').join(''), 'fill-rule': 'evenodd', class: x.cut ? 'dm-sketch-cut' : x.key && x.key === st.face ? 'dm-sketch-made' : 'dm-sketch-body' }); if (!x.key) continue;
          const key = x.key; el.setAttribute('data-solids-seen', key); el.addEventListener('click', () => choose(key));
        }
        make('circle', { cx: seen.origin[0], cy: seen.origin[1], r: 4, class: 'dm-sketch-node' });
      }
      function choose(/** @type {string} */ key) { const faces = all(); st.face = faces.some((x) => x.f.key === key) ? key : faces[0].f.key; where.options = faces.map((x) => ({ value: x.f.key, label: x.label })); where.value = st.face; cutter.disabled = !solids.cuts((faces.find((x) => x.f.key === st.face) || { f: null }).f); carver.disabled = st.face.startsWith('plane:'); paint(); }
      /** The axis where the outline is now, when it is one beside it. */ const settle = (/** @type {any} */ b) => { if (b.axis && b.side && b.gap >= 0) { b.axis = solids.axisBeside(b.outline, b.side, b.gap); b.spun = true; } };
      /** How a body is made of its outline: extruded, or turned about an axis beside it. */
      function making(/** @type {any} */ b, /** @type {number} */ i) {
        const way = /** @type {any} */ (h('dm-select', { label: t('solids.way'), title: t('solids.way.tip'), 'data-solids-way': String(i) })); way.options = ['extrude', 'turn'].map((v) => ({ value: v, label: t('solids.way.' + v) })); way.value = b.axis ? 'turn' : 'extrude';
        way.addEventListener('change', () => { if ((way.value === 'turn') === !!b.axis) return; if (b.axis) Object.assign(b, { axis: null, angle: null, side: undefined, gap: undefined, depth: DEPTH, deep: true, spun: false }); else { Object.assign(b, { side: 'left', gap: 0, angle: 360, depth: null, deep: false, axis: [] }); settle(b); } fresh(''); });
        const number = (/** @type {string} */ key, /** @type {string} */ value, /** @type {(v: any) => void} */ set) => { const el = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', inline: '', label: t('solids.' + key), value, title: t(`solids.${key}.tip`), [`data-solids-${key}`]: String(i) })); for (const when of ['input', 'change']) el.addEventListener(when, () => { set(el.value); choose(st.face); say(); }); return el; };
        if (!b.axis) return [way, number('depth', mm(b.depth), (v) => { b.depth = metres(v); b.deep = true; })];
        if (!b.side) { const now = solids.besideOf(b); if (now) Object.assign(b, now); }
        const beside = /** @type {any} */ (h('dm-select', { label: t('solids.axis'), title: t('solids.axis.tip'), 'data-solids-axis': String(i) })); beside.options = (b.side ? [] : ['own']).concat(['left', 'right', 'below', 'above']).map((v) => ({ value: v, label: t('solids.axis.' + v) })); beside.value = b.side || 'own';
        beside.addEventListener('change', () => { if (beside.value === 'own') return; Object.assign(b, { side: beside.value, gap: b.gap >= 0 ? b.gap : 0 }); settle(b); fresh(''); });
        return [way, beside, b.side ? number('gap', mm(b.gap), (v) => { b.gap = metres(v); settle(b); }) : null, number('angle', i18n.formatNumber(b.angle, { maximumFractionDigits: 3, useGrouping: false }), (v) => { b.angle = Number(String(v || '').trim().replace(',', '.')) || NaN; b.spun = true; })].filter(Boolean);
      }
      /** How the edges between a body's sides and its ends are: sharp, rounded or bevelled, how much and at which end. */
      function edges(/** @type {any} */ b, /** @type {number} */ i) {
        if (b.axis) return [];
        const pick = (/** @type {string} */ key, /** @type {string[]} */ values, /** @type {string} */ value, /** @type {(v: string) => void} */ set) => { const el = /** @type {any} */ (h('dm-select', { label: t('solids.' + key), title: t(`solids.${key}.tip`), [`data-solids-${key.replace('.', '-')}`]: String(i) })); el.options = values.map((v) => ({ value: v, label: t(`solids.${key}.${v}`) })); el.value = value; el.addEventListener('change', () => { set(String(el.value)); fresh(''); }); return el; };
        const as = pick('edge', ['none', 'radius', 'bevel'], b.edge ? b.edge.as : 'none', (v) => { b.edge = v === 'none' ? null : Object.assign({ size: Math.min(0.005, b.depth / 2 || 0.005), at: 'end' }, b.edge || {}, { as: v }); }); if (!b.edge) return [as];
        const size = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', inline: '', label: t('solids.edge.size'), value: mm(b.edge.size), title: t('solids.edge.size.tip'), 'data-solids-edge-size': String(i) })); size.addEventListener('change', () => { b.edge.size = metres(size.value); say(); });
        return [as, size, pick('edge.at', ['end', 'start', 'both'], b.edge.at, (v) => { b.edge.at = v; })];
      }
      /** A row for each thing cut out of a body. */
      const carved = (/** @type {any} */ b, /** @type {number} */ i) => (b.cuts || []).map((/** @type {any} */ c, /** @type {number} */ k) => {
        const size = /** @type {any[]} */ (solids.sizeOf(c)); const name = `${i}.${k}`; const deep = c.axis ? null : /** @type {any} */ (h('dm-input', { inputmode: 'decimal', inline: '', label: t('solids.depth'), value: mm(c.depth), title: t('solids.pocket.tip'), 'data-solids-pocket': name })); if (deep) for (const when of ['input', 'change']) deep.addEventListener(when, () => { c.depth = metres(deep.value); b.cut = true; paint(); say(); });
        return h('div', { class: 'dm-row-wrap', 'data-solids-carved': name }, h('span', { class: 'dm-small', text: t(c.axis ? 'solids.pocket.turned' : 'solids.pocket', { n: k + 1, x: mm(size[0]), y: mm(size[1]) }) }), deep,
          basic.button({ label: t('solids.pocket.remove', { n: k + 1 }), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('solids.pocket.remove.tip'), 'data-solids-fill': name, onClick: () => { b.cuts = b.cuts.filter((/** @type {any} */ x) => x !== c); b.cut = true; fresh(''); } }));
      });
      function rows() {
        replace(list, st.bodies.map((b, i) => {
          const size = solids.sizeOf(b); const away = basic.button({ label: t('solids.remove', { n: i + 1 }), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('solids.remove.tip'), 'data-solids-remove': String(i), onClick: () => { st.bodies.splice(i, 1); fresh(''); } });
          if (!size) return h('div', { class: 'dm-row-wrap', 'data-solids-body': String(i) }, h('span', { class: 'dm-small', text: t('solids.other', { name: nameOf(i), cls: String(b.ifc_class || '') }) }), away);
          const round = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', inline: '', label: t('solids.round'), value: b.radius ? mm(b.radius) : '', title: t('solids.round.tip'), 'data-solids-round': String(i) }));
          for (const when of ['input', 'change']) round.addEventListener(when, () => { const r = String(round.value || '').trim() ? metres(round.value) : 0; const from = b.sharp || b.outline; const made = r === 0 ? from : r > 0 ? solids.rounded(from, r) : null; b.bad = !made; if (made) Object.assign(b, { sharp: from, outline: made, radius: r, drawn: b.drawn || made !== b.outline || r > 0 }); if (made) settle(b); round.error = made ? '' : t('solids.err.round'); choose(st.face); say(); });
          if (b.bad) round.error = t('solids.err.round');
          return h('div', { class: 'dm-row-wrap', 'data-solids-body': String(i) }, h('span', { class: 'dm-small', text: `${nameOf(i)}: ${mm(size[0])} × ${mm(size[1])} mm` }), making(b, i), round, edges(b, i),
            basic.button({ label: t('solids.redraw'), icon: 'square-pen', size: 'sm', variant: 'ghost', title: t('solids.redraw.tip'), 'data-solids-redraw': String(i), onClick: () => { void redraw(b); } }), away, carved(b, i));
        }).concat(st.bodies.length ? [] : [h('p', { class: 'dm-help dm-small', text: t('solids.none') })]));
      }
      function say() { errorEl.textContent = st.bodies.length ? wrong() : ''; still.textContent = errorEl.textContent ? '' : !st.bodies.length ? t('solids.err.none') : solids.changed(st.bodies, had) ? '' : t('solids.err.same'); host.changed(); }
      function fresh(/** @type {string} */ key) { rows(); choose(key || st.face); say(); }
      async function redraw(/** @type {any} */ b) { const made = await ask({ outline: b.outline, holes: b.holes || [] }, { title: t('solids.redraw'), guide: [] }); if (!made) return; Object.assign(b, { outline: made.outline, holes: made.holes, drawn: true, sharp: null, radius: 0, bad: false }); settle(b); fresh(''); }
      /** Rita på ytan: an outline on the face chosen, extruded out from it. */
      async function draw() {
        const one = all().find((x) => x.f.key === st.face); if (!one) return; const made = await ask({ outline: null, holes: [] }, { title: one.label, guide: one.f.guide }); if (!made) return;
        st.bodies.push(solids.drawnOn(one.f, made.outline, made.holes, DEPTH)); fresh(`${st.bodies.length - 1}:end`);
      }
      /** Skär igenom: an outline on the end or the beginning of a body, taken away all through it. */
      async function cut() {
        const one = all().find((x) => x.f.key === st.face); if (!one || !solids.cuts(one.f)) return; const b = st.bodies[Number(st.face.split(':')[0])]; const made = await ask({ outline: null, holes: [] }, { title: t('solids.cut.title', { face: one.label }), guide: one.f.guide }); if (!made) return;
        const holes = (made.holes || []).length ? null : solids.cutThrough(b, one.f, made.outline); if (!holes) { errorEl.textContent = t('solids.err.cut'); return; }
        Object.assign(b, { holes, drawn: true }); fresh('');
      }
      /** Skär ut: an outline on any face of a body, taken away as deep as is written. */
      async function carve() {
        const one = all().find((x) => x.f.key === st.face); const b = st.bodies[Number(st.face.split(':')[0])]; if (!one || !b) return; const made = await ask({ outline: null, holes: [] }, { title: t('solids.carve.title', { face: one.label }), guide: one.f.guide }); if (!made) return;
        b.cuts = (b.cuts || []).concat([solids.pocket(one.f, made.outline, made.holes || [], POCKET)]); b.cut = true; fresh('');
      }
      const carver = /** @type {any} */ (basic.button({ label: t('solids.carve'), icon: 'square-dashed', size: 'sm', title: t('solids.carve.tip'), 'data-solids-carve': '', onClick: () => { void carve(); } }));
      const cutter = /** @type {any} */ (basic.button({ label: t('solids.cut'), icon: 'scissors', size: 'sm', title: t('solids.cut.tip'), 'data-solids-cut': '', onClick: () => { void cut(); } }));
      const turn = (/** @type {string} */ key, /** @type {string} */ icon, /** @type {() => void} */ run) => basic.button({ label: t('solids.' + key), icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: t('solids.' + key), 'data-solids-turn': key, onClick: () => { run(); paint(); } });
      const told = [got.occurrences ? t('solids.follow', { n: got.occurrences }) : t('solids.alone'), got.own ? t('solids.own', { n: got.own }) : ''].filter(Boolean).join(' ');
      const node = h('div', { class: 'dm-stack-sm', 'data-type-solids': '' }, h('p', { class: 'dm-help dm-small', text: t('solids.intro') }), h('p', { class: 'dm-small', 'data-solids-told': '', text: told }),
        h('div', { class: 'dm-sketch-parts' }, h('div', { class: 'dm-stack-sm' }, svg, h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('solids.view') }, turn('left', 'rotate-cw', () => { st.turn = (st.turn + 3) % 4; }), turn('right', 'rotate-ccw', () => { st.turn = (st.turn + 1) % 4; }), turn('below', 'arrow-up-down', () => { st.below = !st.below; }))),
          h('div', { class: 'dm-stack-sm' }, list, where, basic.button({ label: t('solids.draw'), icon: 'pencil', size: 'sm', title: t('solids.draw.tip'), 'data-solids-draw': '', onClick: () => { void draw(); } }), carver, cutter, errorEl, still)));
      fresh('');
      return { node, state: st, wrong: () => wrong() || (solids.changed(st.bodies, had) ? '' : t('solids.err.same')), result: () => solids.written(st.bodies), draw, cut, carve, choose };
    }

    /**
     * Asks for the form. @param {{name: string, pending: boolean, read: () => Promise<any>}} o read: the core's type_solids, the steps that wait counted in
     * @returns {Promise<any[]|null>} the solids for set_type_solids, null when it is left
     */
    async function open(o) {
      const body = h('div', { class: 'dm-stack-sm', 'data-type-solids-state': 'reading', 'aria-live': 'polite' }, h('p', { class: 'dm-help', text: t('solids.reading') })); let form = /** @type {any} */ (null);
      const set = () => { const d = body.closest('dialog'); const b = d ? /** @type {any} */ (d.querySelector('[data-solids-go]')) : null; if (b) b.disabled = !form || !!form.wrong(); };
      const done = overlays.dialog.open({ title: t('solids.title', { name: o.name }), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('solids.go'), variant: 'primary', value: true, primary: true, attrs: { 'data-solids-go': '', disabled: '' }, check: () => !!form && !form.wrong() }] });
      const show = (/** @type {string} */ state, /** @type {any[]} */ rows) => { body.setAttribute('data-type-solids-state', state); body.replaceChildren(...rows); set(); };
      Promise.all([o.read(), D.ensure(['ai'])]).then(([got]) => {
        if (got.refused) { show('refused', [h('p', { 'data-solids-refused': '', text: D.require('ai/core-words').wordsOf(got.refused) })]); return; }
        body.removeAttribute('aria-live'); form = create(got, { changed: set }); show('drawn', [form.node].concat(o.pending ? [h('p', { class: 'dm-help dm-small', text: t('object.follow.pending') })] : []));
      }).catch((err) => { D.log('type-solids', err); show('failed', [h('p', { class: 'dm-error', role: 'alert', text: String((err && err.message) || err) })]); });
      return (await done) === true && form ? form.result() : null;
    }
    return { create, open };
  });
})();
