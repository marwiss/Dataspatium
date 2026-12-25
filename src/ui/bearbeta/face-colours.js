// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Colours of single faces in the inspector's Ändra (core 1.61.0, set_face_style): the faces are chosen by clicks in the 3D view, with
 * Shift for more, one triangle or polygon at a time or the whole flat surface it is part of, and get a colour and a transparency or
 * lose them again. A body made from measures has no faces of its own, which the form says; an element that shows its type's shape
 * has its faces coloured on the type, and so on every element of it. Each choice is one step in Ändringar, and the colours listed
 * are those the model gets with the steps that wait there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/face-colours', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n, replace } = base;
    const said = (error) => (D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(error)) : String(error));
    /** Two corners nearer than this, in metres, are one; and a face within it of another's plane is flat with it. */
    const NEAR = 0.002;

    /** A face's loops of corners. @param {any} el data/model-surfaces' facesOf @param {number} i its place there @returns {number[][][]} */
    function loopsOf(el, i) {
      const out = [];
      for (let l = el.faces[i]; l < el.faces[i + 1]; l++) { const loop = []; for (let p = el.loops[l]; p < el.loops[l + 1]; p++) loop.push([el.points[p * 3], el.points[p * 3 + 1], el.points[p * 3 + 2]]); out.push(loop); }
      return out;
    }
    /**
     * The flat surface a face is part of: the faces in its plane that are joined to it edge by edge.
     * @param {any} el @param {Float64Array} plane a unit normal and a distance per face (data/model-surfaces' finder) @param {number} i @returns {number[]}
     */
    function flatWith(el, plane, i) {
      const P = el.points; const o = el.loops[el.faces[i]] * 3; const n = plane.subarray(i * 4, i * 4 + 3);
      const level = (j) => {
        if (Math.abs(n[0] * plane[j * 4] + n[1] * plane[j * 4 + 1] + n[2] * plane[j * 4 + 2]) < 0.9995) return false;
        for (let p = el.loops[el.faces[j]] * 3, end = el.loops[el.faces[j + 1]] * 3; p < end; p += 3) if (Math.abs(n[0] * (P[p] - P[o]) + n[1] * (P[p + 1] - P[o + 1]) + n[2] * (P[p + 2] - P[o + 2])) > NEAR) return false;
        return true;
      };
      const key = (p) => [0, 1, 2].map((k) => Math.round((P[p * 3 + k] - P[o + k]) / NEAR)).join(' ');
      const edges = new Map(); const edgesOf = new Map();
      for (let j = 0; j < el.look.length; j++) {
        if (!level(j)) continue;
        const mine = [];
        for (let l = el.faces[j]; l < el.faces[j + 1]; l++) for (let p = el.loops[l], end = el.loops[l + 1], q = end - 1; p < end; q = p++) { const a = key(q); const b = key(p); const e = a < b ? a + '|' + b : b + '|' + a; mine.push(e); const had = edges.get(e); if (had) had.push(j); else edges.set(e, [j]); }
        edgesOf.set(j, mine);
      }
      const found = new Set([i]); const todo = [i];
      while (todo.length) for (const e of edgesOf.get(todo.pop()) || []) for (const j of edges.get(e)) if (!found.has(j)) { found.add(j); todo.push(j); }
      return Array.from(found);
    }

    /**
     * The coloured faces as the waiting steps leave them, in the order the core applies them: {colour, transparency, faces, waiting}
     * per colour, and how many faces lose theirs. @param {any} f the core's face_facts @param {any[]} ops @param {any[]} names the element, or its type, by its ids
     * @returns {{styles: Array<{colour: string, transparency: number, faces: number[], waiting: boolean}>, off: number}}
     */
    function planned(f, ops, names) {
      const mine = new Set(names.filter((x) => x !== null && x !== undefined && x !== '').map(String));
      const look = new Map(); const had = new Set();
      for (const x of f.styles || []) for (const n of x.faces) { look.set(n, { colour: String(x.colour).toLowerCase(), clear: Number(x.transparency) || 0, waiting: false }); had.add(n); }
      let clear = look.size ? look.values().next().value.clear : 0;
      for (const op of ops) {
        if (!op || op.tool !== 'set_face_style' || !mine.has(String(op.id))) continue;
        const given = op.transparency === undefined ? null : op.transparency;
        if (!op.remove && given !== null) { clear = Number(given); if (f.one_opacity) for (const x of look.values()) if (x.clear !== clear) { x.clear = clear; x.waiting = true; } }
        for (const n of op.faces || Array.from({ length: Number(f.faces) || 0 }, (_x, i) => i + 1)) {
          if (op.remove) look.delete(n); else look.set(n, { colour: String(op.colour).toLowerCase(), clear: f.one_opacity ? clear : Number(given) || 0, waiting: true });
        }
      }
      const out = new Map();
      for (const n of Array.from(look.keys()).sort((a, b) => a - b)) {
        const x = look.get(n); const key = [x.colour, x.clear, x.waiting].join(' ');
        if (!out.has(key)) out.set(key, { colour: x.colour, transparency: x.clear, faces: [], waiting: x.waiting });
        out.get(key).faces.push(n);
      }
      return { styles: Array.from(out.values()), off: Array.from(had).filter((n) => !look.has(n)).length };
    }

    /**
     * @param {{datasetId: string, id: number, guid?: string|null, ops?: () => any[], facts: {faces?: number, styles?: Array<{colour: string, transparency: number, faces: number[]}>, note?: string, pictured?: boolean, one_opacity?: boolean, holder?: {id: number, guid?: string, name: string|null, occurrences: number}},
     *   view: () => any, add: (tool: string, args: any) => any, read?: () => Promise<any>, locked?: () => string}} o facts: the core's face_facts; ops: the change set's steps; view: the 3D
     *   view shown, or null; read: the element's faces (tests), else from the dataset's file; locked: why the model cannot change here, '' when it can
     */
    function create(o) {
      const f = o.facts; const now = () => planned(f, o.ops ? o.ops() : [], f.holder ? [f.holder.id, f.holder.guid] : [o.id, o.guid]);
      let shown = now(); let known = JSON.stringify(shown); const styles = shown.styles; const total = Number(f.faces) || 0;
      const el = h('div', { class: 'dm-stack-xs', 'data-face-colours': f.note ? 'none' : String(total) });
      const s = { chosen: /** @type {Set<number>} */ (new Set()), colour: styles.length ? styles[0].colour : '#c04020', clear: '0', whole: true, busy: false, error: '' };
      let got = /** @type {Promise<any>|null} */ (null); let faces = /** @type {any} */ (null);
      let tool = /** @type {any} */ (null); let before = null; let toolIn = /** @type {any} */ (null);

      /** The element's faces with their planes, read once. @returns {Promise<any>} */
      function read() {
        if (!got) got = (async () => {
          const surfaces = D.require('data/model-surfaces');
          const body = o.read ? await o.read() : await surfaces.facesOf((await D.require('data/model').original(o.datasetId)).bytes, o.id, f.holder ? f.holder.id : o.id);
          faces = { body, find: await surfaces.finder(body), at: new Map() };
          // A shape shown twice in one element has the same number at both places.
          body.look.forEach((no, i) => { const had = faces.at.get(no); if (had) had.push(i); else faces.at.set(no, [i]); });
          return faces;
        })().catch((err) => { got = null; throw err; });
        return got;
      }
      function show() {
        const view = o.view();
        if (view && view.setFaces) view.setFaces(faces && s.chosen.size ? Array.from(s.chosen).flatMap((no) => (faces.at.get(no) || []).map((i) => loopsOf(faces.body, i))) : tool ? [] : null);
      }
      function choose(list, more) {
        if (!more) s.chosen = new Set(list);
        else { const off = list.length > 0 && list.every((n) => s.chosen.has(n)); for (const n of list) if (off) s.chosen.delete(n); else s.chosen.add(n); }
        s.error = ''; show(); render();
      }
      /** The faces under a point of the canvas, by number. @returns {number[]} none beside the element */
      function hitAt(view, x, y) {
        const hit = view.snapIn3d(x, y, { snap: false });
        if (!hit || Number(hit.id) !== o.id || !faces) return [];
        const i = faces.find.faceAt(hit.at, view.rayIfc(x, y).direction.map((v) => -v), 0.01, 0);
        return i < 0 ? [] : (s.whole ? flatWith(faces.body, faces.find.plane, i) : [i]).map((j) => faces.body.look[j]);
      }
      function stop() {
        if (tool && toolIn && (!toolIn.tool || toolIn.tool() === tool)) toolIn.setTool(before);
        tool = null; before = null; toolIn = null;
        const view = o.view(); if (view && view.setFaces) view.setFaces(null);
      }
      function point() {
        const view = o.view();
        if (!view || !view.snapIn3d || !view.setTool) { s.error = t('faces.noview'); render(); return; }
        s.error = ''; before = view.tool ? view.tool() : null; toolIn = view;
        const mine = tool = {
          click: (x, y, ev) => {
            const more = !!(ev && (ev.shiftKey || ev.ctrlKey || ev.metaKey));
            read().then(() => { if (tool !== mine) return; const list = hitAt(view, x, y); if (list.length || !more) choose(list, more); }).catch(failed);
          },
          key: (ev) => { if (ev.key !== 'Escape') return; if (ev.preventDefault) ev.preventDefault(); stop(); show(); render(); },
        };
        view.setTool(tool); show(); render();
        read().then(show).catch(failed);
      }
      function failed(err) { s.error = String((err && err.message) || err); D.log('face-colours', err); render(); }
      /** The view is drawn anew: the pointer and the faces chosen go on in the new one. */
      function attach() { if (!tool) { show(); return; } tool = null; before = null; toolIn = null; point(); show(); }

      /** The change set has gained or lost a step: the colours are listed anew when it was about these faces. */
      function stepsChanged() { if (!s.busy && JSON.stringify(now()) !== known) render(); }

      /** One step into Ändringar. @param {boolean} remove */
      async function step(remove) {
        if (s.busy || (o.locked && o.locked())) { render(); return; }
        const share = Number(String(s.clear).trim().replace(',', '.'));
        if (!s.chosen.size) { s.error = t('faces.nochoice'); render(); return; }
        if (!remove && !/^#[0-9a-f]{6}$/i.test(s.colour)) { s.error = t('faces.badcolour'); render(); return; }
        if (!remove && !(String(s.clear).trim() !== '' && share >= 0 && share <= 100)) { s.error = t('faces.badclear'); render(); return; }
        const list = s.chosen.size >= total ? null : Array.from(s.chosen).sort((a, b) => a - b);
        s.busy = true; let error = '';
        try { const out = (await o.add('set_face_style', { id: f.holder ? f.holder.id : o.id, faces: list, colour: remove ? null : s.colour, transparency: remove || !share ? null : Math.round(share * 10) / 1000, remove: remove ? true : null })) || {}; error = out.error ? said(out.error) : ''; } catch (err) { error = said((err && err.message) || err); }
        s.busy = false; s.error = error;
        if (!error) { s.chosen = new Set(); show(); }
        render();
      }

      const act = (key, icon, onClick, more) => basic.button(Object.assign({ label: t('faces.' + key), icon, size: 'sm', title: t(`faces.${key}.tip`), 'data-face-act': key, onClick }, more));
      function text(key, value, onSet, more) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('faces.' + key), value, inline: '', title: t(`faces.${key}.tip`), 'data-face-field': key }, more)));
        input.addEventListener('change', () => onSet(String(input.value || '')));
        return input;
      }
      const nameOf = (x) => t('faces.style', { colour: x.colour, n: x.faces.length }) + (x.transparency ? ', ' + t('faces.style.clear', { share: i18n.formatNumber(Math.round(x.transparency * 1000) / 10) }) : '') + (x.waiting ? ', ' + t('faces.style.waiting') : '');
      function render() {
        shown = now(); known = JSON.stringify(shown);
        const title = h('strong', { class: 'dm-xs', text: t('faces.title') });
        // The core's words are written for the AI; the person gets the app's, with the core's as the tip.
        if (f.note || !total) { replace(el, title, h('p', { class: 'dm-help dm-xs', 'data-face-note': '', title: String(f.note || ''), text: t('faces.note') })); return; }
        const locked = o.locked ? o.locked() : '';
        const whole = /** @type {any} */ (h('dm-switch', { label: t('faces.whole'), title: t('faces.whole.tip'), 'data-face-field': 'whole' }));
        whole.checked = s.whole; whole.addEventListener('change', () => { s.whole = !!whole.checked; });
        replace(el, title,
          f.holder ? h('p', { class: 'dm-help dm-xs', 'data-face-holder': String(f.holder.id), text: t('faces.holder', { name: f.holder.name || '#' + f.holder.id, n: i18n.formatNumber(f.holder.occurrences) }) }) : null,
          f.pictured ? h('p', { class: 'dm-warn dm-xs', 'data-face-pictured': '', text: t('faces.pictured') }) : null,
          ...shown.styles.map((x) => h('div', Object.assign({ class: 'dm-row' }, x.waiting ? { 'data-face-waiting': '' } : {}), h('span', { class: 'dm-grow dm-small', text: nameOf(x) }), act('pick', 'square-check', () => { read().then(() => { s.colour = x.colour; choose(x.faces, false); }).catch(failed); }, { variant: 'ghost', 'data-face-style': x.colour }))),
          shown.off ? h('p', { class: 'dm-help dm-xs', 'data-face-off-waiting': String(shown.off), text: t('faces.off.waiting', { n: shown.off }) }) : null,
          h('div', { class: 'dm-row-wrap' }, act('point', 'mouse-pointer-2', () => { if (tool) { stop(); show(); render(); } else point(); }, { pressed: String(!!tool) }), whole,
            act('all', 'list-checks', () => { read().then(() => choose(Array.from({ length: total }, (_x, i) => i + 1), false)).catch(failed); })),
          h('p', { class: 'dm-help dm-xs', role: 'status', 'data-face-chosen': String(s.chosen.size), text: tool && !s.chosen.size ? t('faces.hint') : t('faces.chosen', { n: s.chosen.size, total: i18n.formatNumber(total) }) }),
          locked ? h('p', { class: 'dm-warn dm-xs', 'data-face-locked': '', text: locked }) : h('div', { class: 'dm-row-wrap' }, text('colour', s.colour, (v) => { s.colour = v; }, { type: 'color' }), text('clear', s.clear, (v) => { s.clear = v; }, { inputmode: 'decimal' })),
          locked ? null : h('div', { class: 'dm-row-wrap' }, act('set', 'paint-bucket', () => { void step(false); }), act('off', 'x', () => { void step(true); }, { variant: 'ghost' })),
          s.error ? h('p', { class: 'dm-error dm-small', role: 'status', 'data-face-error': '', text: s.error }) : null);
      }
      render();
      return { el, state: s, attach, stop, step, stepsChanged };
    }
    return { create, planned, flatWith, loopsOf };
  });
})();
