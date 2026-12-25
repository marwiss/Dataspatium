// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Analysmodell, a section of the model view's inspector (P-764): the model's structural analysis models, one at a time, with its nodes
 * and supports, members, load groups and loads, those of the steps in Ändringar among them. A part is changed, removed or added here
 * (ui/bearbeta/analysis-forms), and the model's lines are drawn in the view while the section is open, the part chosen in the accent.
 * It is read when it is unfolded, from the file without the steps, so that a part keeps its id while the steps wait.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/analysis-section', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-analysis', 'ui/bearbeta/op-form'], (base, basic, overlays, analysis, opForm) => {
    const { h, t, i18n, replace } = base;
    const key = (k) => 'analysis.' + k; const word = (k) => t('ai.change.analysis.' + k);
    /** The rows shown of a list; a large model has thousands of nodes. */
    const MOST = 100;
    const LISTS = [['nodes', 'node'], ['members', 'line'], ['load_groups', 'group'], ['loads', 'load']];
    const m = (v) => i18n.formatNumber(v, { maximumFractionDigits: 3 }); const point = (p) => (p ? p.map(m).join(' ') : '');

    /** What a part is, in a few words. @param {string} list @param {any} x @param {any} mine data/model-analysis' under */
    function factsOf(list, x, mine) {
      const nameOf = (id, from) => { const y = from.find((z) => z.id === id); return y ? y.name || y.id : id || ''; };
      if (list === 'nodes') { const k = analysis.supportOf(x.support); return [point(x.at), k === 'own' ? t(key('support.own')) + ': ' + analysis.DOFS.filter((d) => x.support[d]).join(' ') : k ? t(key('support.' + k)) : ''].filter(Boolean).join(', '); }
      if (list === 'members') {
        const size = x.kind === 'line' ? (x.start && x.end ? m(Math.hypot(...x.start.map((v, i) => v - x.end[i]))) + ' m' : '') : t('ai.change.analysis.corners', { n: (x.outline || []).length });
        return [size, i18n.has('ai.change.analysis.member.' + x.predefined_type) ? word('member.' + x.predefined_type) : x.predefined_type || ''].filter(Boolean).join(', ');
      }
      if (list === 'load_groups') return [t(key('group.' + (x.type || 'LOAD_GROUP'))), x.action_source && x.action_source !== 'NOTDEFINED' && i18n.has('ai.change.analysis.source.' + x.action_source) ? word('source.' + x.action_source) : '',
        ...x.groups.map((g) => (typeof g.factor === 'number' ? m(g.factor) + ' × ' : '') + nameOf(g.id, mine.load_groups))].filter(Boolean).join(', ');
      const unit = x.kind === 'area' ? 'kN/m²' : x.kind === 'line' ? 'kN/m' : 'kN';
      return [nameOf(x.on, mine.nodes.concat(mine.members)), nameOf(x.group, mine.load_groups), x.force ? `${point(x.force)} ${unit}` : '', x.moment ? `${point(x.moment)} ${x.kind === 'line' ? 'kNm/m' : 'kNm'}` : ''].filter(Boolean).join(', ');
    }

    /**
     * @param {{source: () => {key: string, read: () => Promise<any>}|null, ops: () => any[], add: (tool: string, args: any) => Promise<any>|any, element?: () => {guid: string, name: string}|null, redraw?: () => void,
     *   confirm?: (text: string, options: any) => Promise<boolean>}} o source: the file without the steps; ops: the steps read one by one; element: the element marked
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm dm-field-rows', 'data-analysis-section': '' });
      const s = { gone: false, error: '', facts: /** @type {any} */ (null), model: '', chosen: '', what: '', all: new Set() };
      let asked = ''; let form = /** @type {any} */ (null); let laid = { key: '', state: /** @type {any} */ (null) }; let wish = /** @type {any} */ (null);
      const confirm = o.confirm || ((text, options) => overlays.dialog.confirm(text, options));
      const wanted = () => { const fold = /** @type {any} */ (el.closest('dm-collapsible')); return !!el.isConnected && (!fold || fold.open || !!(o.inHand && o.inHand())); };
      /** The view was drawn while the section was away (the inspector drawn anew), so without the model's lines: they are asked for again (G367). */ let blank = false;
      /** The facts with the steps laid over them, null before they are read. */
      function state() {
        if (!s.facts) return null;
        const ops = o.ops(); const k = JSON.stringify(ops);
        if (laid.key !== k || !laid.state) laid = { key: k, state: analysis.stateOf(s.facts, ops) };
        return laid.state;
      }
      const now = () => { const st = state(); return st ? st.models.find((x) => x.id === s.model) || st.models[0] || null : null; };
      const close = () => { if (form) form.destroy(); form = null; s.what = ''; s.chosen = ''; };
      /** Another part, or another list's new form. @param {string} what the form @param {any} [item] what it changes @param {string|null} [on] the part a new load is on */
      function openForm(what, item, on) {
        const again = s.what === what && s.chosen === (item ? item.id : '');
        close();
        if (!again) {
          const model = now(); s.what = what; s.chosen = item ? item.id : '';
          form = D.require('ui/bearbeta/analysis-forms').create({ what, item: item || null, state: state(), model: model ? model.id : null, on: on || null, element: o.element ? o.element() : null, add: o.add,
            onDone: (out) => { if (what === 'model' && !item && out && out.ref) s.model = out.ref; close(); laid.key = ''; render(); if (o.redraw) o.redraw(); } });
        }
        render(); if (o.redraw) o.redraw();
      }
      /** Opens a form asked for in Struktur when the file is read: a new part of a model, or the part of a row. @param {{what: string, model?: string|null, item?: string|null, on?: string|null}} w */
      function open(w) { wish = w; void sync(); if (s.facts) grant(); }
      function grant() {
        const w = wish; wish = null;
        if (!w) return;
        const st = state(); if (w.model) s.model = w.model;
        if (w.on) { const x = st.nodes.concat(st.members).find((y) => y.id === w.on); s.model = x ? x.model || '' : s.model; }
        if (!w.item) { close(); openForm(w.what, null, w.on); return; }
        for (const [list, what] of [['models', 'model'], ...LISTS]) {
          const x = st[list].find((y) => y.id === w.item);
          if (!x) continue;
          s.model = list === 'models' ? x.id : list === 'loads' ? (st.nodes.concat(st.members).find((y) => y.id === x.on) || {}).model || '' : x.model || '';
          close(); openForm(what === 'line' ? x.kind : what, x);
          return;
        }
      }
      /** Reads the file when the section is open and it is not read. */
      async function sync() {
        const src = o.source();
        if (!src || !wanted()) return;
        if (asked === src.key) { if (s.facts && (blank || laid.key !== JSON.stringify(o.ops()))) { if (form && s.chosen) close(); render(); if (o.redraw) o.redraw(); } return; }
        asked = src.key; s.error = ''; s.facts = null; laid.key = ''; close(); render();
        try {
          await D.ensure(['ai']);
          const facts = await src.read();
          if (s.gone || asked !== src.key) return;
          s.facts = facts;
        } catch (err) { if (s.gone || asked !== src.key) return; asked = ''; s.error = String((err && err.message) || err); }
        render(); if (s.facts) grant(); if (o.redraw) o.redraw();
      }
      async function remove(item) {
        const what = item.name || item.id;
        if (!(await confirm(t(key('remove.confirm'), { name: what }), { okLabel: t(key('remove')), danger: true }))) return false;
        const out = (await o.add('delete_elements', { ids: [item.id], confirm: true, contents: null, container: null })) || {};
        s.error = out.error ? opForm.said(out.error) : '';
        if (!out.error) { if (s.chosen === item.id) close(); laid.key = ''; }
        render(); if (o.redraw) o.redraw();
        return !out.error;
      }
      const icon = (k, name, attrs, onClick, params) => (o.look && o.look()) ? null : basic.button(Object.assign({ label: t(key(k), params), icon: name, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key(k + '.tip'), params), onClick }, attrs));
      /** The buttons of a part: change and remove. What a member's step makes beside it has no id before the steps are approved. */
      const tools = (x, what) => (x.id ? [icon('edit', 'pencil', { 'data-analysis-edit': x.id, pressed: String(s.chosen === x.id) }, () => openForm(what, x)), icon('remove', 'trash-2', { 'data-analysis-remove': x.id }, () => { void remove(x); })]
        : [h('span', { class: 'dm-help dm-xs', text: t(key('coming')) })]);
      function listOf(list, what, mine) {
        const rows = mine[list]; const cut = s.all.has(list) ? rows.length : MOST;
        const add = (w, k) => icon(k, 'plus', { 'data-analysis-add': w, pressed: String(s.what === w && !s.chosen) }, () => openForm(w));
        return h('div', { class: 'dm-stack-xs', 'data-analysis-list': list },
          h('div', { class: 'dm-row-wrap' }, h('strong', { class: 'dm-small', text: `${t(key('list.' + list))} (${i18n.formatNumber(rows.length)})` }), add(what, 'add.' + what), list === 'members' ? add('surface', 'add.surface') : null),
          rows.length ? h('ul', { class: 'dm-stack-xs' }, rows.slice(0, cut).map((x) => h('li', { class: 'dm-row-wrap dm-small', 'data-analysis-item': x.id }, h('span', { text: [list === 'loads' && !x.name ? '' : x.name || x.id, factsOf(list, x, mine)].filter(Boolean).join(': ') }), ...tools(x, what === 'line' ? x.kind : what)))) : null,
          rows.length > cut ? basic.button({ label: t(key('more'), { n: i18n.formatNumber(rows.length - cut) }), size: 'sm', variant: 'ghost', title: t(key('more.tip')), 'data-analysis-more': list, onClick: () => { s.all.add(list); render(); } }) : null);
      }
      function render() {
        if (s.gone) return;
        const error = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-analysis-error': '', hidden: s.error ? null : true, text: s.error });
        const st = state();
        if (!st) { replace(el, s.error ? error : h('dm-progress', { indeterminate: true, label: t(key('loading')) })); return; }
        const model = now(); if (model) s.model = model.id;
        const mine = model ? analysis.under(st, model.id) : null;
        replace(el, h('div', { class: 'dm-row-wrap' },
          st.models.length > 1 ? basic.select(t(key('model')), st.models.map((x) => ({ value: x.id, label: x.name || x.id })), model.id, (v) => { s.model = v; close(); render(); if (o.redraw) o.redraw(); }, { inline: '', title: t(key('model.tip')), 'data-analysis-model': '' })
            : h('span', { class: model ? 'dm-small' : 'dm-help dm-small', 'data-analysis-model': '', text: model ? model.name || model.id : t(key('none')) }),
          ...(model ? tools(model, 'model') : []), icon('add.model', 'plus', { 'data-analysis-add': 'model', pressed: String(s.what === 'model' && !s.chosen) }, () => openForm('model'))),
        form ? form.el : null, error, ...(mine ? LISTS.map(([list, what]) => listOf(list, what, mine)) : []));
      }
      /** The model's lines in the file's world, for the view's setGrids: its members, a cross at each node, the part chosen in the accent. */
      function lines() {
        blank = !!s.facts && !wanted();
        const model = s.facts && wanted() ? now() : null;
        if (!model) return [];
        const mine = analysis.under(state(), model.id); const f = model.frame; const out = []; const to = (p) => analysis.toWorld(f, p); const solid = (x) => (x.id && x.id === s.chosen ? 'accent' : 'muted');
        for (const x of mine.members) { if (x.start && x.end) out.push({ solid: solid(x), pts: [to(x.start), to(x.end)] }); else if (x.outline) out.push({ solid: solid(x), pts: x.outline.concat([x.outline[0]]).map(to) }); }
        for (const n of mine.nodes) if (n.at) for (const k of [0, 1, 2]) out.push({ solid: n.support ? 'accent' : solid(n), pts: [-0.15, 0.15].map((d) => to(n.at.map((v, i) => (i === k ? v + d : v)))) });
        return out;
      }
      /** Another model: nothing read. */
      function reset() { asked = ''; s.facts = null; s.model = ''; s.error = ''; s.all.clear(); laid = { key: '', state: null }; wish = null; close(); replace(el); }
      return { el, state: s, sync, open, openForm, remove, lines, reset, form: () => form, now, laid: state, destroy: () => { close(); s.gone = true; el.remove(); } };
    }
    return { MOST, factsOf, create };
  });
})();
