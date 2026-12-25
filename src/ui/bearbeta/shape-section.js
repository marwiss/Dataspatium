// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Form, a section of the model view's inspector (P-75): how the body of the element chosen is made (an extrusion of a profile, a
 * boolean, a B-rep, a mesh, its type's shape …), read by data/ifc-shape from the file shown, with its measures. A measure the core can
 * change is a field whose new value becomes a step in Ändringar (data/shape-edit); one that cannot change alone says why beside
 * its value, and a shape that cannot change says why once. The same state and steps carry the handles of Redigera form in 3D
 * (P-72, viz/shape-handles), turned on here and from the tool strip. For a curtain wall or a part of one the section holds the
 * grid instead (P-296, data/curtain-grid): each inner line's place, a new line, a line taken away, and what fills the panel chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/shape-section', ['ui/base', 'ui/basic', 'data/ifc-step', 'data/shape-edit', 'data/curtain-grid', 'viz/shape-handles', 'data/measure-text'], (base, basic, ifcStep, shapes, curtain, shapeHandles, measureText) => {
    const { h, t, i18n, replace } = base;
    const numberOf = measureText.metres;
    /** A measure as it is shown: whole millimetres, finer only for what is thinner than a decimetre (P-2298). The file keeps its own. */
    const said = (v) => i18n.formatNumber(v, { useGrouping: false, maximumFractionDigits: Math.abs(v) < 0.1 ? 5 : 3 });
    /** Whether a field's number is another than the one it shows: what was only left as it stood never writes the rounded one. */
    const another = (v, value) => Math.abs(v - value) > 1e-9 && Math.abs(v - numberOf(said(value))) > 1e-9;
    const metres = (v) => said(v) + ' m';

    /** The rows that say how a body is made. @param {any} facts @returns {Array<{label: string, value: string}>} */
    function describe(facts) {
      const body = shapes.bodyOf(facts); const item = body.item; const solid = body.solid || item || {}; const pr = solid.profile || null; const n = (v) => i18n.formatNumber(v);
      const form = body.form === 'several' ? t('model.shape.form.several', { n: n(facts.items.length) }) : body.form === 'parts' ? t('model.shape.form.parts', { n: n(facts.parts.length) }) : t('model.shape.form.' + body.form);
      const rows = [{ label: t('model.shape.body'), value: body.solid && body.form !== 'extrusion' ? `${form}, ${t('model.shape.form.extrusion').toLowerCase()}` : form }];
      if (pr) rows.push({ label: t('model.shape.profile'), value: [t('model.shape.profile.' + pr.kind), pr.name].filter(Boolean).join(' · ') });
      if (body.cuts.length) rows.push({ label: t('model.shape.cuts'), value: n(body.cuts.length) });
      if (item && item.faces) rows.push({ label: t('model.shape.faces'), value: n(item.faces) });
      if (item && item.kind === 'mapped') rows.push({ label: t('model.shape.uses'), value: n(item.uses) });
      if (facts.layers) rows.push({ label: t('model.shape.layers'), value: [facts.layers.name, metres(facts.layers.thickness)].filter(Boolean).join(' · ') });
      return rows;
    }
    /** The measures of a body that cannot change, as they are. @param {any} facts */
    function fixedMeasures(facts) {
      const body = shapes.bodyOf(facts); const x = body.solid || (body.item && body.item.kind === 'mapped' ? null : body.item);
      if (!x) return [];
      const sizes = Object.assign({}, x.profile && x.profile.sizes, x.sizes, x.radius ? { radius: x.radius } : {});
      return [].concat(x.depth ? [['depth', x.depth]] : [], Object.entries(sizes).map(([key, v]) => [key === 'height' ? key : 'size.' + key, v])).map(([key, v]) => ({ label: t('model.shape.measure.' + key), value: metres(v) }));
    }

    /**
     * @param {{source: () => {key: string, bytes: () => Promise<Uint8Array|null>, ops: any[]}|null, element: () => number|null, add: (steps: any[]) => void,
     *   view: () => any, onChange?: () => void, refused?: (text: string) => void, snapping?: () => {on: boolean, step: number}, look?: () => boolean}} o
     *   source: the file shown, its key and the change set's steps not yet in it; element: the element chosen alone; add: steps into
     *   the change set, all or none; view: the 3D view, or null when it is not shown or a tool works in it; onChange: the handles
     *   turned on or off; refused: what could not be done, and why; snapping: Fästning and the grid's step; look: the measures are
     *   only told, as in Bearbeta's view (P-1068)
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-shape-section': '' });
      /** What is read: the question, its answer or its error. @type {{key: string, id: number, facts: any, error: string}|null} */ let read = null;
      let asked = ''; let gone = false; let on = false;
      /**
       * The field in use, kept over a redraw (P-687): what had the focus before it, and where in its text. It waits while the changed
       * shape is read again, and is let go when the focus is set elsewhere or another element is chosen.
       * @type {{id: number|null, at: string, from: number|null, to: number|null}|null}
       */
      let kept = null;
      const HOOKS = ['data-shape-measure', 'data-curtain-line', 'data-curtain-at', 'data-curtain-way', 'data-curtain-fill', 'data-curtain-add', 'data-shape-handles-toggle'];
      function hold() {
        const at = /** @type {any} */ (document.activeElement);
        if (!at || at === document.body) return;
        const name = el.contains(at) ? HOOKS.find((x) => at.closest(`[${x}]`)) : '';
        kept = name ? { id: o.element(), at: `[${name}="${CSS.escape(at.closest(`[${name}]`).getAttribute(name))}"]`, from: at.selectionStart, to: at.selectionEnd } : null;
      }
      function giveBack() {
        const now = document.activeElement;
        if (!kept) return;
        if (kept.id !== o.element() || (now && now !== document.body)) { kept = null; return; }
        const host = el.querySelector(kept.at); const field = /** @type {any} */ (host && host.querySelector('input, select, button'));
        if (!field) return;
        field.focus({ preventScroll: true });
        if (document.activeElement !== field) return;
        if (field.tagName === 'INPUT' && typeof kept.from === 'number') field.setSelectionRange(kept.from, kept.to);
        kept = null;
      }
      /** A field's change is drawn once the browser has moved the focus: Tab goes to a field that is still there. */
      let changing = false;
      const fromField = (fn) => { changing = true; try { fn(); } finally { changing = false; } };
      const drawn = () => { if (changing) setTimeout(() => { if (!gone) sync(); }, 0); else sync(); };
      const questionOf = (src, id) => `${id}|${src.key}`;
      /** Whether the section is in use: unfolded, or the handles are on. */
      const wanted = () => { const fold = /** @type {any} */ (el.closest('dm-collapsible')); return on || !fold || fold.open; };

      /** The shape read for the element chosen as the file shown has it, or null while it is read. */
      function facts() {
        const src = o.source(); const id = o.element();
        return src && id !== null && read && read.id === id && read.key === src.key ? read.facts : null;
      }
      const state = () => { const f = facts(); const src = o.source(); return f && src ? shapes.stateOf(f, src.ops) : null; };
      /** Reads the element's shape when it is not read, and draws the section. */
      function sync() {
        const src = o.source(); const id = o.element();
        if (on && id === null) { set(false); return; }
        if (on && facts() && barren()) { refuse(); return; }
        if (src && id !== null && wanted() && asked !== questionOf(src, id)) {
          const mine = questionOf(src, id); asked = mine;
          ifcStep.shape(src.key, src.bytes, id).then((f) => ({ facts: f, error: '' }), (err) => ({ facts: null, error: String((err && err.message) || err) })).then((got) => {
            if (gone || asked !== mine) return;
            read = Object.assign({ key: src.key, id }, got);
            if (on && barren()) refuse(); else render();
          });
        }
        render();
      }
      /** Whether the shape has no handles to show, now or once the changes are previewed. */
      const barren = () => !!o.view() && !handles().length && ((grid() || state() || {}).why !== 'pending');
      /** The handles asked for on a shape that has none: off again, with the reason. */
      function refuse() { const g = grid(); const s = g || state(); set(false); say('model.shape.refused', read && read.error ? '' : s && s.why ? s.why : 'faces'); }
      const say = (key, why) => { if (o.refused) o.refused(why ? t(key, { why: reason(why) }) : String((read && read.error) || '')); };
      /** The grid of the curtain wall chosen, or of the one the element is a part of; null for another element. */
      const grid = () => { const f = facts(); const src = o.source(); return f && f.curtain && src ? curtain.gridOf(f, src.ops) : null; };
      /** A change of the grid into the change set, or why it cannot be made. @param {{why: string, steps: any[]}} got */
      function regrid(got) { if (got.why) say('model.curtain.refused', got.why); else if (got.steps.length) o.add(got.steps); drawn(); }
      const lineOf = (key) => { const [d, i] = key.split(':'); return /** @type {[any, number]} */ ([d, Number(i)]); };
      const lineName = (key) => { const [d, i] = lineOf(key); return t('model.curtain.line.' + d, { n: i + 1 }); };
      function handles() { const g = grid(); if (g) return g.why ? [] : curtain.handles(g); const s = state(); return s && s.kind ? shapes.handles(s) : []; }
      /** The handles over the 3D view, the view they lie on and what they were drawn from. @type {{on: any, view: any, sig: string, grid: boolean}|null} */ let grip = null;
      function detach(viewGone) { if (grip) { const g = grip; grip = null; g.on.destroy(viewGone); } }
      const nameOf = (at) => t('model.shape.measure.' + (at.field === 'depth' ? (state() || {}).label || 'depth' : ['x', 'y', 'radius'].includes(at.field) ? 'size.' + at.field : at.field));
      /** The handles as the shape is now: made, drawn anew when it changed, or taken away. */
      function grips() {
        const view = on ? o.view() : null; const list = view ? handles() : [];
        if (!list.length) { detach(); return; }
        if (grip && grip.grid !== !!grid()) detach();
        const sig = JSON.stringify([grid() ? 'grid' : o.element(), list]);
        if (grip && grip.view === view) { if (grip.sig !== sig) { grip.sig = sig; grip.on.refresh(); } return; }
        detach();
        const inGrid = !!grid();
        grip = { view, sig, grid: inGrid, on: shapeHandles.create(view, inGrid ? {
          handles, moved: (key, d) => curtain.move(grid(), ...lineOf(key), d), lines: curtain.linesOf, commit: regrid, value: (next, at) => at.value + next.by,
          drawn: () => { const g = grid(); const was = g && !g.why ? curtain.gridOf(facts()) : null; return was ? g.parts.filter((p, i) => JSON.stringify(p.s) !== JSON.stringify(was.parts[i].s)).flatMap((p) => shapes.linesOf(p.s)) : []; },
          remove: (key) => { const got = curtain.remove(grid(), ...lineOf(key)); if (got.why) say('model.curtain.refused', got.why); return got.why ? null : got; },
          snapping: o.snapping, element: () => grid().parts.map((p) => p.id), label: () => t('model.curtain.at'), name: (at) => lineName(at.key) } : {
          handles, moved: (key, d) => shapes.moved(state(), key, d), lines: shapes.linesOf, commit: (next) => commit(state(), next),
          // The shape the change set gives, while the model shown is still without it.
          drawn: () => { const s = state(); const f = facts(); return s && f && shapes.steps(f, shapes.stateOf(f), s).length ? shapes.linesOf(s) : []; },
          remove: (key) => { const s = state(); const [what, i, k] = key.split(':'); if (s.kind !== 'slab' || (what !== 'corner' && what !== 'hole')) return null; const next = what === 'hole' ? shapes.without(s, Number(i), Number(k)) : shapes.without(s, Number(i)); return JSON.stringify(next) === JSON.stringify(s) ? null : next; },
          note: (next) => (next && next.no ? t('model.shape.no.' + next.no) : ''),
          snapping: o.snapping, element: () => { const f = facts(); return f ? [f.id].concat(f.opening ? [f.opening.opening] : []) : []; },
          label: nameOf, name: (at) => { const [what, i] = at.key.split(':'); return at.axis ? `${nameOf(at)}, ${t('model.shape.at.' + what, { n: Number(i) + 1 })}` : cornerName(at); } }) };
      }
      /** A corner's name, that of an opening in a slab with the opening's number. */
      function cornerName(at) { const [what, i, k] = at.key.split(':'); return t(/^hole/.test(what) ? (at.mid ? 'model.shape.at.holemid' : 'model.shape.at.hole') : at.mid ? 'model.shape.at.mid' : 'model.shape.at.corner', { n: Number(i) + 1, hole: Number(k) + 1 }); }
      /** A change of the shape into the change set. @param {any} from @param {any} to */
      function commit(from, to) {
        // A side that cannot go there stays, and why is said.
        if (to && to.no) { if (o.refused) o.refused(t('model.shape.refused.' + to.no)); drawn(); return; }
        const f = facts(); const steps = f ? shapes.steps(f, from, to) : [];
        if (steps.length) o.add(steps);
        drawn();
      }
      const reason = (key) => {
        const others = key === 'shared' ? (facts() || {}).sharers || [] : [];
        // Which others, so that the person knows what else would change (P-2398).
        return others.length ? t('model.shape.why.shared.with', { names: others.slice(0, 3).join(', ') }) + (others.length > 3 ? ' ' + t('model.shape.why.shared.more', { n: others.length - 3 }) : '') : t('model.shape.why.' + key);
      };
      const metre = (label, value, attrs, change) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: label + ' (m)', value: said(value), inline: '' }, attrs)));
        input.addEventListener('change', () => { const v = numberOf(input.value); if (!Number.isFinite(v)) input.value = said(value); else if (another(v, value)) fromField(() => change(v)); });
        return input;
      };
      /** Where a new line is offered: the middle of the field of the panel chosen, else of the widest. */
      const middleOf = (g, d) => { const p = g.parts.find((x) => x.id === o.element() && x.role === 'panel'); if (p) return (p[d][0] + p[d][1]) / 2; let best = 0; let at = 0; g[d].forEach((l, i) => { const next = g[d][i + 1]; if (next && next.lo - l.hi > best) { best = next.lo - l.hi; at = (next.lo + l.hi) / 2; } }); return Math.round(at * 1000) / 1000; };
      let newWay = 'u';
      /** The grid's lines, a new line and the panel's filling. @param {any} g */
      function gridPart(g) {
        const lines = ['u', 'v'].map((d) => { const inner = g[d].slice(1, -1); return inner.length ? h('details', { class: 'dm-more', open: inner.length <= 8 ? true : null, 'data-curtain-lines': d }, h('summary', { text: `${t('model.curtain.lines.' + d)} (${i18n.formatNumber(inner.length)})` }),
          ...inner.map((l, k) => { const i = k + 1; const key = `${d}:${i}`; return h('div', { class: 'dm-row' }, metre(lineName(key), l.at, { 'data-curtain-line': key }, (v) => regrid(curtain.move(g, /** @type {any} */ (d), i, v - l.at))),
            basic.button({ label: t('model.curtain.remove', { line: lineName(key) }), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.curtain.remove.tip'), 'data-curtain-remove': key, onClick: () => regrid(curtain.remove(g, /** @type {any} */ (d), i)) })); })) : null; });
        const at = metre(t('model.curtain.at'), middleOf(g, newWay), { 'data-curtain-at': '', title: t('model.curtain.at.tip') }, () => {});
        const add = h('div', { class: 'dm-model-tool-fields' }, basic.select(t('model.curtain.new'), ['u', 'v'].map((d) => ({ value: d, label: t('model.curtain.way.' + d) })), newWay, (v) => { newWay = v; render(); }, { inline: '', 'data-curtain-way': '' }), at,
          basic.button({ label: t('model.curtain.add'), icon: 'plus', size: 'sm', title: t('model.curtain.add.tip'), 'data-curtain-add': '', onClick: () => regrid(curtain.insert(g, /** @type {any} */ (newWay), numberOf(at.value))) }));
        const p = g.parts.find((x) => x.id === o.element() && x.role === 'panel');
        const now = p ? (p.type === 'IfcPlate' ? String(p.typeId || '') : p.type) : '';
        const kinds = p ? [{ value: now, label: p.type === 'IfcPlate' ? p.typeName || t('model.unnamed') : p.type }].concat(g.types.filter((x) => String(x.id) !== now).map((x) => ({ value: String(x.id), label: [x.name || t('model.unnamed'), x.thickness ? metres(x.thickness) : ''].filter(Boolean).join(' · ') })), ['IfcDoor', 'IfcWindow'].filter((c) => c !== now).map((c) => ({ value: c, label: c }))) : [];
        return [...lines, add, p ? h('div', { class: 'dm-model-tool-fields' }, basic.select(t('model.curtain.fill'), kinds, now, (v) => { if (v !== now) regrid(curtain.replace(g, p.id, v)); }, { inline: '', title: t('model.curtain.fill.tip'), 'data-curtain-fill': '' })) : null];
      }
      function field(s, m) {
        const input = /** @type {any} */ (h('dm-input', { label: t('model.shape.measure.' + m.key) + ' (m)', value: said(m.value), inline: '', 'data-shape-measure': m.key }));
        input.addEventListener('change', () => {
          const v = numberOf(input.value);
          if (!Number.isFinite(v) || (!m.signed && v < shapes.LEAST)) { input.value = said(m.value); return; }
          if (m.most !== undefined && v > m.most + 5e-4) { input.value = said(m.value); D.require('ui/overlays').toast.show(t('model.shape.most', { value: said(Math.floor(m.most * 1000) / 1000) }), { kind: 'warn' }); return; }
          if (another(v, m.value)) fromField(() => commit(s, shapes.given(s, m.field, v)));
        });
        return input;
      }
      function render() { if (gone) return; hold(); draw(); giveBack(); }
      function draw() {
        grips();
        const f = facts(); const s = state();
        el.toggleAttribute('data-shape-ready', !!f);
        if (!f) { replace(el, h('p', { class: 'dm-help dm-small', text: read && read.error && asked === `${read.id}|${read.key}` ? read.error : t('model.shape.reading') })); return; }
        const g = grid();
        const look = !!o.look && o.look();
        const toggle = !look && o.view() && handles().length ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.edit.tool.shape'), icon: 'pen-tool', size: 'sm', pressed: String(on), title: t('model.shape.tool.tip'), 'data-shape-handles-toggle': '', onClick: () => set(!on) })) : null;
        if (g) {
          el.setAttribute('data-shape-kind', 'curtain');
          const items = /** @type {any} */ (h('dm-kv')); items.items = describe(f).concat(o.element() === g.id ? [] : fixedMeasures(f), [g.why ? { label: t('model.shape.edit'), value: h('span', { 'data-shape-why': g.why, text: reason(g.why) }) } : { label: t('model.curtain.grid'), value: `${g.u.length - 1} × ${g.v.length - 1}` }]);
          replace(el, items, ...(g.why || look ? [] : gridPart(g)), toggle);
          return;
        }
        el.setAttribute('data-shape-kind', s.kind || 'none');
        const list = s.kind ? shapes.measures(s) : [];
        const rows = describe(f).concat(s.kind ? list.filter((m) => m.lock).map((m) => ({ label: t('model.shape.measure.' + m.key), value: `${metres(m.value)} · ${reason(m.lock)}` })) : fixedMeasures(f),
          s.kind === 'prism' && s.profile && s.profile.kind === 'arbitrary' && s.lock.corners ? [{ label: t('model.shape.sides'), value: h('span', { 'data-shape-sides-why': s.lock.corners, text: reason(s.lock.corners) }) }] : [],
          s.kind ? [] : [{ label: t('model.shape.edit'), value: h('span', { 'data-shape-why': s.why, text: reason(s.why) }) }]);
        const kv = /** @type {any} */ (h('dm-kv')); kv.items = rows;
        if (look) { kv.items = describe(f).concat(list.length ? list.map((m) => ({ label: t('model.shape.measure.' + m.key), value: metres(m.value) })) : fixedMeasures(f)); replace(el, kv); return; }
        const fields = list.filter((m) => !m.lock).map((m) => field(s, m));
        replace(el, kv, fields.length ? h('div', { class: 'dm-model-tool-fields' }, ...fields) : null, toggle);
      }
      /** The handles turned on or off. @param {boolean} next */
      function set(next) { if (on === !!next) return; on = !!next; if (o.onChange) o.onChange(); if (on) sync(); else render(); }
      function destroy() { gone = true; on = false; detach(); el.remove(); }
      return { el, sync, hold, set, facts, state, detach, destroy, isOn: () => on, shown: () => (grip ? grip.on.shown() : []) };
    }
    return { create, describe, fixedMeasures };
  });
})();
