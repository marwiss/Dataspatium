// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measures of the wall, door or window chosen, written in the view where they are (P-910), as Revit's temporary dimensions: from a
 * wall to the nearest parallel wall on each side (ui/bearbeta/wall-gap), from a door or a window to both ends of its wall. A figure
 * pressed becomes a field: Enter makes the step (transform_elements, move_opening), Escape or a press outside leaves it as it was. The
 * figures stand over the canvas, in 3D and in plan, are reached with Tab, and take a finger where the layout is narrow.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/gap-marks', ['ui/base', 'viz/model-handles', 'data/shape-edit', 'ui/bearbeta/wall-gap'], (base, handles, shapes, wallGap) => {
    const { h, t, i18n } = base;
    /** How far beside the wall an opening's measures lie (m), and the shortest line on the screen that gets a figure (pixels). */
    const BESIDE = 0.3; const SHORTEST = 4;
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    const said = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
    const FILL = /^Ifc(Door|Window)/i;

    /**
     * An opening's measures to both ends of its wall, from its shape as the steps leave it (data/shape-edit `stateOf`).
     * @param {any} state @param {{x0: number, x1: number, wall: any}|null} opening where the wall's body runs, along the wall
     * @returns {Array<{key: string, gap: number, from: number[], to: number[], offset: (value: number) => number}>} from, to: in the model's coordinates
     */
    function openingGaps(state, opening) {
      if (!state || state.kind !== 'opening' || !opening) return [];
      const at = (x) => shapes.out(state.frame, [x, state.y1 + BESIDE, state.z0]);
      const a = state.offset; const b = state.offset + state.width;
      return [{ key: 'start', gap: tidy(a - opening.x0), from: at(a), to: at(opening.x0), offset: (v) => tidy(opening.x0 + v) },
        { key: 'end', gap: tidy(opening.x1 - b), from: at(b), to: at(opening.x1), offset: (v) => tidy(opening.x1 - v - state.width) }].filter((g) => g.gap > -1e-6);
    }

    /** The part of a line within a box from 0,0, or null. @param {number[]} a @param {number[]} b @param {number} w @param {number} d @returns {number[][]|null} */
    function clipped(a, b, w, d) {
      let k0 = 0; let k1 = 1; const v = [b[0] - a[0], b[1] - a[1]];
      for (const [p, q] of [[-v[0], a[0]], [v[0], w - a[0]], [-v[1], a[1]], [v[1], d - a[1]]]) {
        if (!p) { if (q < 0) return null; continue; }
        if (p < 0) k0 = Math.max(k0, q / p); else k1 = Math.min(k1, q / p);
      }
      return k0 < k1 ? [k0, k1].map((k) => [a[0] + v[0] * k, a[1] + v[1] * k]) : null;
    }

    /**
     * @param {{view: () => any, one: () => any, plan: (one: any) => any, ops: () => any[], world: (one: any, q: number[]) => number[], num: (v: any) => number,
     *   shapeOf?: (id: any) => Promise<any>, add: (name: string, args: any) => boolean}} kit view: the 3D view or the plan worked in; one: the
     *   element whose measures are shown, null for none; plan, ops: its storey's plan and the steps it lacks; world: a point of the
     *   storey's plane in the model's coordinates; num: a length typed, in metres; shapeOf: data/ifc-step's facts of an element; add: makes a step
     */
    function create(kit) {
      const layer = h('div', { class: 'dm-model-handles', role: 'group', 'aria-label': t('model.edit.gap.marks'), 'data-gap-marks': '' });
      /** @type {Array<{key: string, tip: string, gap: number, from: number[], to: number[], apply: (v: number) => string, line: HTMLElement, el: HTMLElement}>} */ let marks = [];
      let view = /** @type {any} */ (null); let stop = () => {};
      let open = /** @type {{key: string, form: HTMLElement}|null} */ (null);
      /** The shape of the opening chosen, read once while the file stays the same. @type {{id: any, plan: any, facts: any}|null} */
      let read = null;
      /** The figure whose measure was typed last, which keeps the focus when the step draws the view anew. @type {{mark: string, key: string}|null} */
      let last = null;
      let gone = false;

      const hostOf = (v) => (!v ? null : v.renderer ? v.renderer.domElement.parentElement : v.map ? v.map.getTargetElement() : null);
      /** The layer goes with the view worked in, and follows its camera or its map. */
      function follow(v) {
        const host = hostOf(v);
        if (v === view && layer.parentElement === host) return;
        stop(); stop = () => {}; if (view !== v) clear(); view = host ? v : null;
        if (!host) { layer.remove(); return; }
        host.appendChild(layer);
        if (v.onView) { const off = v.onView(() => place()); stop = typeof off === 'function' ? off : () => {}; } else if (v.map && v.map.on) { v.map.on('postrender', place); stop = () => v.map.un('postrender', place); }
      }

      /** The plan's names may stand where the figures stood. */
      function clear() { if (view && view.setFigures && hostOf(view)) view.setFigures([]); }

      /** The measures now. */
      function measures(one) {
        if (/^IfcWall/i.test(String(one.type || ''))) {
          if (!one.axis || one.axis.length !== 2) return [];
          return wallGap.gaps(kit.standing(kit.plan(one)), one.id, []).map((/** @type {any} */ g) => ({ key: String(g.side), tip: 'model.edit.gap.mark.wall', gap: g.gap, from: kit.world(one, g.from), to: kit.world(one, g.to),
            apply: (/** @type {number} */ v) => { const d = wallGap.moveFor(g, v); if (Math.abs(d.dx) >= 1e-6 || Math.abs(d.dy) >= 1e-6) kit.move([one.id], [d.dx, d.dy]); return ''; } }));
        }
        if (!FILL.test(String(one.type || '')) || !kit.shapeOf) return [];
        const plan = kit.plan(one);
        if (!read || read.id !== one.id || read.plan !== plan) {
          const mine = read = { id: one.id, plan, facts: /** @type {any} */ (null) };
          Promise.resolve(kit.shapeOf(one.id)).then((facts) => { if (read === mine && !gone) { mine.facts = facts; sync(); } }).catch((err) => D.log('gap-marks', err));
        }
        const o = read.facts && read.facts.opening;
        if (!o) return [];
        return openingGaps(shapes.stateOf(read.facts, kit.ops()), o).map((g) => ({ key: g.key, tip: 'model.edit.gap.mark.fill', gap: g.gap, from: g.from, to: g.to,
          apply: (/** @type {number} */ v) => {
            const offset = g.offset(v);
            if (offset < o.x0 - 1e-6 || offset + o.width > o.x1 + 1e-6) return t('model.edit.gap.far');
            // One that another program drew goes along its wall by edit_element alone (core 1.173.0).
            if (Math.abs(v - g.gap) >= 1e-6) kit.add(o.drawn ? 'edit_element' : 'move_opening', o.drawn ? { id: one.id, offset } : { id: one.id, wall_id: o.wall, offset, sill: null }, shapes.stateOf(read.facts, kit.ops()));
            return '';
          } }));
      }

      /** The figures drawn anew for what is chosen; the one in focus keeps it, and so does the field being typed in while its measure stands. */
      function sync() {
        if (gone) return;
        const v = kit.view(); const one = v && v.screenOf ? kit.one() : null;
        const list = one ? measures(one) : [];
        const mark = one ? `${one.id}` : '';
        const same = layer.getAttribute('data-gap-marks') === mark && list.length === marks.length && list.every((/** @type {any} */ x, /** @type {number} */ i) => x.key === marks[i].key && Math.abs(x.gap - marks[i].gap) < 1e-9);
        follow(list.length ? v : null);
        if (same) { for (const [i, x] of list.entries()) Object.assign(marks[i], x); place(); stay(mark); return; }
        const focus = marks.find((m) => m.el === document.activeElement);
        close(false);
        layer.setAttribute('data-gap-marks', mark);
        marks = list.map((/** @type {any} */ x) => {
          const el = h('button', { type: 'button', class: 'dm-gap-mark', 'data-gap-mark': x.key, 'data-tip': t(x.tip) }, h('span', { text: t('model.edit.measure.dim', { value: said(x.gap) }) }));
          const line = h('span', { class: 'dm-gap-line', 'aria-hidden': 'true' });
          const m = Object.assign(x, { el, line });
          el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
          el.addEventListener('blur', (ev) => { const to = /** @type {any} */ (ev.relatedTarget); if (to && !layer.contains(to)) last = null; });
          el.addEventListener('dblclick', (ev) => ev.stopPropagation());
          el.addEventListener('click', (ev) => { ev.stopPropagation(); edit(m); });
          el.addEventListener('keydown', (ev) => {
            if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
            if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation(); else if (/^[\d.,]$/.test(ev.key)) { ev.preventDefault(); ev.stopPropagation(); edit(m, ev.key); }
          });
          return m;
        });
        layer.replaceChildren(...marks.map((m) => m.line), ...marks.map((m) => m.el));
        place();
        const again = focus && marks.find((m) => m.key === focus.key);
        if (again && !again.el.hidden) again.el.focus({ preventScroll: true });
        stay(mark);
      }
      /** The focus back at the figure typed last, when the view drawn anew took it or nothing has it. @param {string} mark */
      function stay(mark) {
        const m = last && last.mark === mark && !open ? marks.find((x) => last && x.key === last.key) : null; const at = document.activeElement;
        if (m && !m.el.hidden && at !== m.el && (!at || at.contains(layer))) m.el.focus({ preventScroll: true });
      }

      /** Lines and figures where the view shows them now; two figures that would lie on each other are moved outward along their lines. */
      function place() {
        if (gone || !view || !marks.length) return;
        const w = layer.clientWidth; const d = layer.clientHeight; const put = []; /** @type {number[][]} */ const boxes = [];
        for (const m of marks) {
          const a = handles.ahead(view, m.from); const b = handles.ahead(view, m.to); const seen = a && b ? clipped(a, b, w, d) : null;
          const l = seen ? Math.hypot(seen[1][0] - seen[0][0], seen[1][1] - seen[0][1]) : 0;
          m.el.hidden = m.line.hidden = !(l >= SHORTEST);
          if (!seen || m.el.hidden) continue;
          const u = [(seen[1][0] - seen[0][0]) / l, (seen[1][1] - seen[0][1]) / l];
          m.line.style.left = `${seen[0][0]}px`; m.line.style.top = `${seen[0][1]}px`; m.line.style.width = `${l}px`; m.line.style.transform = `rotate(${Math.atan2(u[1], u[0])}rad)`;
          m.el.setAttribute('aria-label', `${t('model.edit.gap.' + wallGap.way(a, b, true, !view.toPlan))}: ${said(m.gap)}`);
          if (Math.min(Math.abs(u[0]), Math.abs(u[1])) < 0.05) boxes.push([0, 1].map((i) => Math.min(seen[0][i], seen[1][i]) - 2).concat([0, 1].map((i) => Math.max(seen[0][i], seen[1][i]) + 2)));
          put.push({ m, u, at: [(seen[0][0] + seen[1][0]) / 2, (seen[0][1] + seen[1][1]) / 2], size: [m.el.offsetWidth, m.el.offsetHeight] });
        }
        if (put.length === 2) {
          const [p, q] = put; const lack = [0, 1].map((i) => (p.size[i] + q.size[i]) / 2 + 2 - Math.abs(p.at[i] - q.at[i]));
          if (lack[0] > 0 && lack[1] > 0) {
            // Along the lines as far as it takes for the figures to clear each other, sideways or in height.
            const k = Math.min(...[0, 1].map((i) => { const by = Math.abs(p.u[i] - q.u[i]); return by > 0.01 ? lack[i] / by : Infinity; }));
            if (Number.isFinite(k)) for (const x of put) x.at = [x.at[0] + x.u[0] * k, x.at[1] + x.u[1] * k];
          }
        }
        for (const x of put) {
          x.m.el.style.left = `${Math.round(Math.min(Math.max(x.at[0], x.size[0] / 2), w - x.size[0] / 2))}px`;
          x.m.el.style.top = `${Math.round(Math.min(Math.max(x.at[1], x.size[1] / 2), d - x.size[1] / 2))}px`;
          const [cx, cy] = [parseFloat(x.m.el.style.left), parseFloat(x.m.el.style.top)]; boxes.push([cx - x.size[0] / 2, cy - x.size[1] / 2, cx + x.size[0] / 2, cy + x.size[1] / 2]);
        }
        if (view.setFigures) view.setFigures(boxes);
        if (open) { const m = marks.find((x) => open && x.key === open.key); if (m) beside(open.form, m); }
      }
      /** The field where its figure stands, within the view. */
      function beside(form, m) {
        const within = (v, size, all) => `${Math.round(Math.max(0, Math.min(v - size / 2, all - size)))}px`;
        form.style.left = within(parseFloat(m.el.style.left) || 0, form.offsetWidth, layer.clientWidth); form.style.top = within(parseFloat(m.el.style.top) || 0, form.offsetHeight, layer.clientHeight);
      }

      /** Takes the field away. @param {boolean} back whether its figure gets the focus */
      function close(back) {
        const was = open; open = null;
        if (!was) return;
        was.form.remove();
        const m = marks.find((x) => x.key === was.key);
        if (back && m) m.el.focus({ preventScroll: true });
      }
      /** The figure as a field. @param {any} m @param {string} [typed] the digit that opened it */
      function edit(m, typed) {
        close(false);
        const name = String(m.el.getAttribute('aria-label') || '').replace(/: [^:]*$/, '');
        const wrong = h('span', { class: 'dm-error dm-xs', role: 'alert', hidden: '' });
        const input = /** @type {HTMLInputElement} */ (h('input', { class: 'dm-field', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': name, value: typed || said(m.gap), 'data-gap-field': m.key }));
        const form = h('form', { class: 'dm-shape-field', 'data-gap-form': m.key }, h('label', null, h('span', { text: name }), input, wrong));
        const refuse = (/** @type {string} */ text) => { wrong.textContent = text; wrong.hidden = false; input.setAttribute('aria-invalid', 'true'); beside(form, m); input.focus(); input.select(); };
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const v = kit.num(input.value);
          if (!Number.isFinite(v) || v < 0) { refuse(t('model.edit.gap.wrong')); return; }
          // The step draws the figures anew, and the focus goes to the one typed in when it is there still.
          last = { mark: String(layer.getAttribute('data-gap-marks')), key: m.key };
          const why = m.apply(tidy(v));
          if (why) { last = null; refuse(why); return; }
          close(false);
          const now = marks.find((x) => x.key === m.key);
          if (now && !now.el.hidden) now.el.focus({ preventScroll: true });
        });
        form.addEventListener('keydown', (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Escape') { ev.preventDefault(); close(true); } else if (ev.key === 'Enter') { ev.preventDefault(); /** @type {any} */ (form).requestSubmit(); }
        });
        form.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        form.addEventListener('focusout', (ev) => { if (open && open.form === form && !form.contains(/** @type {any} */ (ev.relatedTarget))) close(false); });
        layer.appendChild(form);
        open = { key: m.key, form };
        beside(form, m);
        input.focus({ preventScroll: true });
        if (typed) input.setSelectionRange(typed.length, typed.length); else input.select();
      }

      function destroy() { gone = true; stop(); clear(); open = null; layer.remove(); }
      return { sync, destroy, typing: () => !!open, el: layer };
    }
    return { create, openingGaps, clipped };
  });
})();
