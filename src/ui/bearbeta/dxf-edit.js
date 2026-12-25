// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DXF drawing changed in Bearbeta (P-453, decision F631 a): what the inspector offers for the objects marked in the drawing (another
 * layer, another text, move, copy, delete) and *Rita* (a line, a polyline, a circle or a text, pointed out in the drawing). Every change
 * is a step of its own in the drawing's file (data/dxf-ops), so it can be undone, and everything the reader does not know follows
 * unchanged (data/dxf-file). A point snaps to an end of the object under the pointer. The panel knows nothing of the view: it is
 * given the drawing's SVG, the marked objects and how a place on the screen is a place in the drawing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/dxf-edit', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    const TOOLS = [{ id: 'LINE', icon: 'minus' }, { id: 'POLYLINE', icon: 'spline' }, { id: 'CIRCLE', icon: 'circle-dot' }, { id: 'TEXT', icon: 'pencil' }];
    const TEXTS = new Set(['TEXT', 'MTEXT']);
    /** How near (pixels) an end of the object under the pointer takes the point. */
    const SNAP = 12;
    const NS = 'http://www.w3.org/2000/svg';
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace('−', '-').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };

    /**
     * @param {any} ctx the shell's context (ui)
     * @param {{datasetId: () => string, picked: () => number[], select: (ids: number[]) => void, svg: () => any, layers: () => any[], units: () => string, fixed: (id: number) => boolean,
     *   place: (x: number, y: number) => number[]|null, scale: () => number, render: () => void}} o `fixed` an object that is read but cannot be changed, `place` a point of the screen in the
     *   drawing, `scale` the drawing's units per pixel, `render` the inspector drawn again
     */
    function create(ctx, o) {
      const s = { tool: '', points: /** @type {number[][]} */ ([]), at: /** @type {number[]|null} */ (null), layer: '', busy: false, dx: '', dy: '', height: '', text: '' };
      const say = (err) => ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error' });

      /** One step on the drawing, and what is marked after it. */
      async function change(ops, description, after) {
        if (s.busy) return false;
        s.busy = true; o.render();
        try {
          const got = await D.ensure(['recipes'], () => D.require('data/dxf-ops').change(o.datasetId(), ops, description));
          s.busy = false;
          if (after) after(got); else o.render();
          return true;
        } catch (err) { s.busy = false; D.log('dxf-edit', err); say(err); o.render(); return false; }
      }
      const n = (ids) => ({ n: ids.length });
      const moving = () => { const dx = s.dx === '' ? 0 : numberOf(s.dx); const dy = s.dy === '' ? 0 : numberOf(s.dy); if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) { ctx.ui.toast.show(t('dxf.edit.move.none'), { kind: 'warn' }); return null; } return { dx, dy }; };
      function move() { const ids = o.picked(); const by = moving(); return by ? change([Object.assign({ op: 'move', ids }, by)], t('dxf.edit.moved', n(ids))) : Promise.resolve(false); }
      function copy() {
        const ids = o.picked(); const by = moving();
        // The copies are the last rows of the drawing.
        return by ? change([Object.assign({ op: 'copy', ids }, by)], t('dxf.edit.copied', n(ids)), (got) => o.select(ids.map((_id, i) => Number(got.objects) - ids.length + i + 1))) : Promise.resolve(false);
      }
      function remove() { const ids = o.picked(); return change([{ op: 'delete', ids }], t('dxf.edit.deleted', n(ids)), () => o.select([])); }
      function relayer(ids, layer) { return change([{ op: 'layer', ids, layer }], t('dxf.edit.layered', { n: ids.length, layer })); }
      function retext(id, text) { return change([{ op: 'text', ids: [id], text }], t('dxf.edit.texted')); }

      // ---- the forms -----------------------------------------------------------------------------------------------------
      const NEW = '\u0000new';
      function layerSelect(value, label, onValue, attrs) {
        const names = o.layers().map((l) => String(l.name));
        if (value && !names.includes(value)) names.push(value);
        if (!names.includes('0')) names.unshift('0');
        const options = (value ? [] : [{ value: '', label: t('dxf.edit.layer.several') }]).concat(names.map((name) => ({ value: name, label: name })), [{ value: NEW, label: t('dxf.edit.layer.new') }]);
        const sel = basic.select(label, options, value || '', async (v) => {
          if (!v) return;
          if (v !== NEW) { onValue(v); return; }
          const name = await ctx.ui.dialog.prompt(t('dxf.edit.layer.name'), { title: t('dxf.edit.layer.new.title'), value: '' });
          if (name && String(name).trim()) onValue(String(name).trim()); else o.render();
        }, attrs);
        return sel;
      }
      function field(key, label, attrs) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: s[key], inline: '', inputmode: 'decimal' }, attrs)));
        input.addEventListener('input', () => { s[key] = input.value; });
        return input;
      }
      const lengthLabel = (key) => (o.units() ? t(key + '.unit', { unit: o.units() }) : t(key));
      /** A section's fields in one column, their labels in another. @param {any[]} list */
      const lined = (list) => [h('div', { class: 'dm-model-tool-fields' }, list)];
      /** What the marked objects can have done to them. @param {any[]} rows their rows @returns {Array<HTMLElement|null>} */
      function selected(rows) {
        const ids = rows.map((r) => Number(r.id));
        if (!ids.length) return [];
        if (ids.some(o.fixed)) return [h('p', { class: 'dm-help dm-small', 'data-dxf-fixed': '', text: t('dxf.edit.fixed') })];
        const layers = new Set(rows.map((r) => String(r.lager)));
        const one = rows.length === 1 ? rows[0] : null;
        const out = [layerSelect(layers.size === 1 ? Array.from(layers)[0] : '', t('model.col.lager'), (v) => relayer(ids, v), { inline: '', title: t('dxf.edit.layer.tip'), 'data-dxf-layer': '' })];
        if (one && TEXTS.has(String(one.typ))) {
          const input = /** @type {any} */ (h('dm-input', { type: one.typ === 'MTEXT' ? 'textarea' : 'text', label: t('model.col.text'), inline: one.typ === 'MTEXT' ? null : '', value: String(one.text || ''), title: t(one.typ === 'MTEXT' ? 'dxf.edit.mtext.tip' : 'dxf.edit.text.tip'), 'data-dxf-text': '' }));
          input.addEventListener('change', () => { const v = String(input.value); if (v.trim() && v !== String(one.text || '')) retext(ids[0], v); });
          out.push(input);
        }
        const dimension = rows.some((r) => r.typ === 'DIMENSION');
        out.push(field('dx', lengthLabel('dxf.edit.dx'), { 'data-dxf-dx': '' }), field('dy', lengthLabel('dxf.edit.dy'), { 'data-dxf-dy': '' }), h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('dxf.edit.move'), icon: 'move', size: 'sm', title: t('dxf.edit.move.tip'), disabled: s.busy, 'data-dxf-move': '', onClick: move }),
          basic.button({ label: t('dxf.edit.copy'), icon: 'copy', size: 'sm', title: t(dimension ? 'dxf.err.dimension' : 'dxf.edit.copy.tip'), disabled: s.busy || dimension, 'data-dxf-copy': '', onClick: copy }),
          basic.button({ label: t('dxf.edit.delete'), icon: 'trash-2', size: 'sm', title: t('dxf.edit.delete.tip'), disabled: s.busy, 'data-dxf-delete': '', onClick: remove })));
        return lined(out);
      }
      /** *Rita*: the tools, the layer the new lies on, and what to point at. @returns {Array<HTMLElement|null>} */
      function drawing() {
        const out = [h('div', { class: 'dm-row-wrap' }, TOOLS.map((x) => basic.button({ label: t('dxf.draw.' + x.id), icon: x.icon, size: 'sm', variant: 'ghost', active: s.tool === x.id ? '' : null, title: t('dxf.draw.' + x.id + '.tip'), disabled: s.busy, 'data-dxf-draw': x.id, onClick: () => use(s.tool === x.id ? '' : x.id) })))];
        if (!s.tool) return out;
        out.push(layerSelect(layerNow(), t('dxf.draw.layer'), (v) => { s.layer = v; o.render(); }, { inline: '', title: t('dxf.draw.layer.tip'), 'data-dxf-draw-layer': '' }));
        if (s.tool === 'TEXT') {
          const text = /** @type {any} */ (h('dm-input', { label: t('model.col.text'), inline: '', value: s.text, 'data-dxf-draw-text': '' }));
          text.addEventListener('input', () => { s.text = text.value; });
          out.push(text, field('height', lengthLabel('dxf.draw.height'), { 'data-dxf-draw-height': '' }));
        }
        out.push(h('p', { class: 'dm-help dm-xs', 'data-dxf-draw-hint': '', text: t('dxf.draw.hint.' + s.tool + (s.points.length ? '.next' : '')) }));
        if (s.tool === 'POLYLINE' && s.points.length > 1) out.push(h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('dxf.draw.finish'), icon: 'check', size: 'sm', title: t('dxf.draw.finish.tip'), 'data-dxf-draw-finish': '', onClick: () => finish(false) }),
          basic.button({ label: t('dxf.draw.close'), size: 'sm', variant: 'ghost', title: t('dxf.draw.close.tip'), disabled: s.points.length < 3, 'data-dxf-draw-close': '', onClick: () => finish(true) })));
        return lined(out);
      }
      function layerNow() { const names = o.layers().map((l) => String(l.name)); return s.layer || (names.includes('0') || !names.length ? '0' : names[0]); }

      // ---- pointing ------------------------------------------------------------------------------------------------------
      function use(tool) { s.tool = tool; s.points = []; s.at = null; draft(); o.render(); }
      /** What the drawing on the page has been moved by (data/model's nearZero), x and y down. */
      const originOf = (svg) => (svg && svg.dmOrigin) || [0, 0];
      /** The point meant: an end of the object under the pointer when one is near, else the place itself. */
      function pointAt(ev) {
        const at = o.place(ev.clientX, ev.clientY);
        if (!at) return null;
        const near = SNAP * o.scale(); let best = near; let hit = null;
        const target = ev.target && ev.target.closest ? ev.target.closest('[data-id]') : null;
        const candidates = s.points.length > 1 ? [s.points[0]] : []; const [ox, oy] = originOf(o.svg());
        for (const path of target ? Array.from(target.querySelectorAll('path')).slice(0, 200) : []) {
          const nums = String(path.getAttribute('d') || '').slice(0, 200000).match(/-?\d+(?:\.\d+)?/g) || [];
          for (let i = 0; i + 1 < nums.length; i += 2) candidates.push([ox + Number(nums[i]), -(oy + Number(nums[i + 1]))]);
        }
        for (const c of candidates) { const d = Math.hypot(c[0] - at[0], c[1] - at[1]); if (d < best) { best = d; hit = c; } }
        return hit ? hit.slice() : at;
      }
      const add = (what) => change([Object.assign({ op: 'add', layer: layerNow() }, what)], t('dxf.draw.done.' + what.type));
      function finish(closed) { const points = s.points; s.points = []; draft(); if (points.length > 1) add({ type: 'POLYLINE', points, closed }); else o.render(); }
      /** A click in the drawing while a tool is on. @returns {boolean} whether it was the tool's */
      function click(ev) {
        if (!s.tool || s.busy) return !!s.tool;
        const p = pointAt(ev);
        if (!p) return true;
        if (s.tool === 'TEXT') {
          const height = numberOf(s.height);
          if (!s.text.trim() || !(height > 0)) { ctx.ui.toast.show(t('dxf.draw.text.missing'), { kind: 'warn' }); return true; }
          add({ type: 'TEXT', points: [p], height, text: s.text });
          return true;
        }
        const first = s.points[0];
        if (first && Math.hypot(p[0] - s.points[s.points.length - 1][0], p[1] - s.points[s.points.length - 1][1]) < 1e-9) return true;
        if (s.tool === 'LINE' && first) { s.points = []; draft(); add({ type: 'LINE', points: [first, p] }); return true; }
        if (s.tool === 'CIRCLE' && first) { s.points = []; draft(); add({ type: 'CIRCLE', points: [first], radius: Math.hypot(p[0] - first[0], p[1] - first[1]) }); return true; }
        if (s.tool === 'POLYLINE' && s.points.length > 2 && p[0] === first[0] && p[1] === first[1]) { finish(true); return true; }
        s.points.push(p); draft(); o.render();
        return true;
      }
      function hover(ev) { if (s.tool && s.points.length) { s.at = o.place(ev.clientX, ev.clientY); draft(); } }
      function key(ev) {
        if (!s.tool) return false;
        if (ev.key === 'Escape') { if (s.points.length) { s.points = []; draft(); o.render(); } else use(''); return true; }
        if (ev.key === 'Enter' && s.tool === 'POLYLINE') { finish(false); return true; }
        if (ev.key === 'Backspace' && s.points.length) { s.points.pop(); draft(); o.render(); return true; }
        return false;
      }
      /** What is being drawn, over the drawing. */
      function draft() {
        const svg = o.svg();
        if (!svg) return;
        let el = svg.querySelector('.dm-dxf-draft');
        if (!s.points.length) { if (el) el.remove(); return; }
        if (!el) { el = document.createElementNS(NS, 'path'); el.setAttribute('class', 'dm-dxf-draft'); el.setAttribute('vector-effect', 'non-scaling-stroke'); svg.append(el); }
        const [ox, oy] = originOf(svg); const near = (p) => [p[0] - ox, p[1] + oy];
        const pts = (s.at ? s.points.concat([s.at]) : s.points).map(near);
        let d = 'M' + pts.map((p) => `${p[0]} ${-p[1]}`).join('L');
        if (s.tool === 'CIRCLE' && s.at) { const r = Math.hypot(s.at[0] - s.points[0][0], s.at[1] - s.points[0][1]); const [x, y] = pts[0]; d = `M${x - r} ${-y}A${r} ${r} 0 0 1 ${x + r} ${-y}A${r} ${r} 0 0 1 ${x - r} ${-y}`; }
        el.setAttribute('d', d);
      }
      return { state: s, selected, drawing, click, hover, key, draft, use, active: () => !!s.tool };
    }
    /** The marked objects in words, when there are several. */
    const several = (rows) => h('p', { class: 'dm-small', 'data-dxf-several': '', text: t('dxf.edit.several', { n: i18n.formatNumber(rows.length) }) });
    return { create, several };
  });
})();
