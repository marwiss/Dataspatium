// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Fråga tab in Söka: a visual query over one or several datasets (analysis/querybuilder). Datasets and
 * joins, columns with aggregates, conditions in groups, sorting and a row limit; the generated SQL is shown and
 * can be opened in Analysera, and the result can be saved as a list (kind query) or as a new dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/soka/query', ['ui/base', 'analysis/querybuilder', 'data/lists', 'data/column-names'], (base, qb, lists, colNames) => {
    const { h, t, i18n, replace } = base;
    const { CMP_KEYS } = qb;
    let valueLists = 0;

    /** @param {any} ctx */
    function create(ctx) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-stack' });
      const state = { spec: null, metas: new Map(), result: null, error: null, running: false, list: null };
      /** The question asked last: the answer to an earlier one that comes after it, or after another question was chosen, is not shown. */
      let turn = 0;
      /** What an answer answers, to tell when the question has been changed since. */
      const asks = () => JSON.stringify(state.spec);
      /** The dataset chosen in the list when it was last looked at, and the one offered instead of the question's own. */
      let seen = /** @type {string|null} */ (null); let offered = /** @type {string|null} */ (null);
      /** Another dataset chosen: a question nobody has touched follows it, one begun stands and offers it. */
      function follow() {
        const id = store.get().selectedId || null; if (id === seen) return; seen = id;
        const chosen = datasetsNow().find((d) => d.id === id); offered = null;
        if (!state.spec || !chosen || id === state.spec.from.datasetId) return;
        if (state.list || asks() !== JSON.stringify(qb.empty(state.spec.from.datasetId))) offered = id; else begin(String(id));
      }
      /** A new question of a dataset. @param {string} id */
      function begin(id) { turn++; offered = null; Object.assign(state, { running: false, spec: qb.empty(id), result: null, error: null, list: null }); }
      const fail = (err) => { state.error = String((err && err.message) || err); shell.log(state.error, 'error'); render(); };
      // Enter in a field asks the question, as in Sök.
      el.addEventListener('keydown', (e) => {
        const field = /** @type {any} */ (e.target);
        if (e.key !== 'Enter' || field.tagName !== 'INPUT' || !state.spec || state.running || errorsNow().length) return;
        e.preventDefault();
        // The field says what it holds before it is drawn anew.
        field.dispatchEvent(new Event('change', { bubbles: true }));
        void run();
      });
      const datasetsNow = () => store.get().datasets;
      /** The datasets of the question that lie in the trash, by name: it is kept for when they are back. */
      const goneNow = () => [state.spec.from].concat(state.spec.joins || []).map((x) => x.datasetId).filter((id) => state.metas.get(id) && !datasetsNow().some((d) => d.id === id)).map((id) => state.metas.get(id).name);
      const goneText = () => { const names = state.spec ? goneNow() : []; return names.length ? t('fraga.err.trashed', { names: i18n.listOf(names, 5) }) : ''; };
      /** What stops the question from being asked. @returns {string[]} */
      const errorsNow = () => (state.spec ? [goneText()].filter(Boolean).concat(qb.validate(state.spec, state.metas)) : [t('fraga.err.nofrom')]);

      async function ensureSpec() {
        follow();
        if (!state.spec) {
          const s = store.get();
          const id = s.selectedId && s.datasets.some((d) => d.id === s.selectedId) ? s.selectedId : (s.datasets[0] ? s.datasets[0].id : null);
          if (id) state.spec = qb.empty(id);
        }
        await refreshMetas();
      }
      async function refreshMetas() {
        if (!state.spec) { state.metas = new Map(); return; }
        try { state.metas = await qb.metasFor(state.spec); } catch (err) { state.metas = new Map(); state.error = (err && err.message) || String(err); }
      }
      /** Sources in order: 0 = primary, n = n-th join; each with its metadata. */
      function sources() {
        const s = state.spec;
        if (!s) return [];
        return [{ index: 0, meta: state.metas.get(s.from.datasetId) }].concat((s.joins || []).map((j, i) => ({ index: i + 1, meta: state.metas.get(j.datasetId) }))).filter((x) => x.meta);
      }
      /** A column as it is read. @param {any} meta @param {string} column */
      const colOf = (meta, column) => colNames.labelOf((meta.columns || []).find((c) => c.name === column) || { name: column }, meta);
      const label = (src, column) => `${src.meta.shortName || src.meta.name}.${colOf(src.meta, column)}`;
      function columnOptions() {
        const out = [];
        for (const src of sources()) for (const c of src.meta.columns) out.push({ value: `${src.index}:${c.name}`, label: label(src, c.name) });
        return out;
      }
      const parseRef = (v) => { const i = String(v).indexOf(':'); return { source: Number(String(v).slice(0, i)) || 0, column: String(v).slice(i + 1) }; };
      function select(labelText, options, value, onChange, extra = {}) {
        const sel = /** @type {any} */ (h('dm-select', Object.assign({ label: labelText }, extra)));
        sel.options = options;
        sel.value = value;
        sel.addEventListener('change', () => onChange(sel.value));
        return sel;
      }

      /** The actions follow what is typed, without the fields being drawn again (which would lose the press on a button). */
      let actionsEl = null; let runEl = /** @type {HTMLElement|null} */ (null);
      function redrawActions() { markOld(); if (!actionsEl || !actionsEl.isConnected) return; const next = actionsRow(); actionsEl.replaceWith(next); actionsEl = next; const go = runEl && runEl.querySelector('dm-button'); if (go) go.replaceWith(runButton()); }
      let orderEl = null;
      /** The answer shown and the line over it, which tells when the question has been changed since. @type {{card: HTMLElement, line: HTMLElement}|null} */
      let shown = null;
      function markOld() {
        if (!shown || !state.result) return;
        const old = state.result.asked !== asks(); shown.line.hidden = !old; shown.card.classList.toggle('dm-fraga-old', old);
        const again = /** @type {any} */ (shown.line.querySelector('dm-button')); again.disabled = !!errorsNow().length; again.loading = state.running;
      }
      // Every field changes the question before the event has come this far.
      for (const type of ['input', 'change']) el.addEventListener(type, () => markOld());
      function redrawOrder() { if (!orderEl || !orderEl.isConnected) return; const next = orderCard(); orderEl.replaceWith(next); orderEl = next; }
      /** The values of the condition's column or property to choose from in its field. @param {any} field @param {any} item */
      async function suggest(field, item) {
        const src = sources().find((x) => x.index === (item.source || 0));
        const old = field.querySelector('datalist'); if (old) old.remove();
        if (!src || item.cmp === 'in' || item.cmp === 'between') return;
        const values = await qb.valuesFor(src.meta.id, item).catch(() => []);
        if (!values.length || !field.control) return;
        const id = 'dm-fraga-values-' + (++valueLists);
        field.appendChild(h('datalist', { id }, values.map((v) => h('option', { value: v }))));
        field.control.setAttribute('list', id);
      }
      /** A join's key when both datasets have a column of the same name. @param {string} left @param {string} right */
      function sameNamed(left, right) {
        const a = state.metas.get(left); const b = state.metas.get(right);
        const pair = a && b ? a.columns.map((c) => [c.name, (b.columns.find((d) => d.name.toLowerCase() === c.name.toLowerCase()) || {}).name]).find((x) => x[1]) : null;
        return [{ left: pair ? pair[0] : '', right: pair ? pair[1] : '' }];
      }

      // ---- cards ----
      function datasetsCard() {
        const spec = state.spec;
        const all = datasetsNow();
        // Two of the same name are told apart by their short names.
        const named = (d) => ({ value: d.id, label: d.shortName && all.some((x) => x !== d && x.name === d.name) ? `${d.name} (${d.shortName})` : d.name });
        const primary = select(t('fraga.primary'), all.map(named), spec.from.datasetId, async (v) => { begin(v); await refreshMetas(); render(); });
        const joinable = all.filter((d) => d.id !== spec.from.datasetId && d.shortName);
        const primaryMeta = state.metas.get(spec.from.datasetId);
        const joinRows = (spec.joins || []).map((j, ji) => {
          const jm = state.metas.get(j.datasetId);
          const dsSel = select(t('fraga.join.dataset'), joinable.map(named), j.datasetId, async (v) => { j.datasetId = v; j.on = [{ left: '', right: '' }]; await refreshMetas(); j.on = sameNamed(spec.from.datasetId, v); render(); });
          const typeSel = select(t('fraga.join.type'), [{ value: 'inner', label: t('fraga.join.type.inner') }, { value: 'left', label: t('fraga.join.type.left') }], j.type || 'inner', (v) => { j.type = v; });
          const keys = (j.on || []).map((pair, pi) => h('div', { class: 'dm-row-wrap' },
            select(t('fraga.join.key.left', { name: primaryMeta ? (primaryMeta.shortName || primaryMeta.name) : '' }), [{ value: '', label: '–' }].concat((primaryMeta ? primaryMeta.columns : []).map((c) => ({ value: c.name, label: colOf(primaryMeta, c.name) }))), pair.left || '', (v) => { pair.left = v; redrawActions(); }),
            select(t('fraga.join.key.right', { name: jm ? (jm.shortName || jm.name) : '' }), [{ value: '', label: '–' }].concat((jm ? jm.columns : []).map((c) => ({ value: c.name, label: colOf(jm, c.name) }))), pair.right || '', (v) => { pair.right = v; redrawActions(); }),
            pi > 0 ? ui.button({ label: t('fraga.remove'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => { j.on.splice(pi, 1); render(); } }) : null));
          return h('div', { class: 'dm-fraga-join dm-stack-sm' },
            h('div', { class: 'dm-row-wrap' }, dsSel, typeSel, ui.button({ title: t('tip.join.remove'), label: t('fraga.join.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', onClick: () => { spec.joins.splice(ji, 1); spec.columns = spec.columns.filter((c) => (c.source || 0) !== ji + 1).map((c) => ((c.source || 0) > ji + 1 ? Object.assign({}, c, { source: c.source - 1 }) : c)); render(); } })),
            h('div', { class: 'dm-stack-xs' }, keys),
            h('div', null, ui.button({ title: t('tip.join.key'), label: t('fraga.join.key.add'), icon: 'plus', size: 'sm', onClick: () => { j.on.push({ left: '', right: '' }); render(); } })));
        });
        const other = all.find((d) => d.id === offered); const own = all.find((d) => d.id === spec.from.datasetId);
        return h('div', { class: 'dm-card dm-stack' },
          h('h3', { text: t('fraga.datasets') }),
          other && own ? h('div', { class: 'dm-row-wrap', 'data-fraga-other': '' }, h('span', { text: t('fraga.asks', { name: named(own).label }) }), ui.button({ label: t('fraga.asks.instead', { name: named(other).label }), title: t('tip.fraga.new'), size: 'sm', onClick: async () => { begin(other.id); await refreshMetas(); render(); } })) : null,
          primary, goneText() ? h('p', { class: 'dm-warn dm-small', 'data-fraga-trashed': '', text: goneText() }) : null,
          joinRows.length ? h('div', { class: 'dm-stack-sm' }, joinRows) : null,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ title: t('tip.join.add'), label: t('fraga.join.add'), icon: 'link', size: 'sm', disabled: !joinable.length, onClick: async () => { const join = { datasetId: joinable[0].id, type: 'inner', on: [{ left: '', right: '' }] }; spec.joins.push(join); render(); await refreshMetas(); join.on = sameNamed(spec.from.datasetId, join.datasetId); render(); } }),
            !joinable.length && all.length > 1 ? h('span', { class: 'dm-help', text: t('fraga.noshort') }) : null));
      }

      /** A column of the result as it is read: its own name when it is a column taken as it is, else the name given. @param {string} name */
      const resultLabel = (name) => { const c = ((state.spec && state.spec.columns) || []).find((x) => nameOf(x) === name); const src = c && !c.alias && !c.agg ? sources().find((x) => x.index === (c.source || 0)) : null; return src ? colOf(src.meta, name) : name; };
      const nameOf = (c) => c.alias || (c.agg ? `${c.agg}_${c.column}` : c.column);
      /** A change that gives a column of the result another name: the sorting on it follows. @param {any} c @param {() => void} change */
      function renamed(c, change) { const was = nameOf(c); change(); for (const o of state.spec.orderBy) if (o.alias === was) o.alias = nameOf(c); }
      function columnsCard() {
        const spec = state.spec;
        const opts = columnOptions();
        const srcs = sources();
        const rows = (spec.columns || []).map((c, ci) => {
          const src = srcs.find((s) => s.index === (c.source || 0));
          // A sum or a mean of words is nothing; it is offered for numbers only.
          const col = src && src.meta.columns.find((x) => x.name === c.column);
          const aggs = qb.AGGS.filter((a) => !/^(sum|avg)$/.test(a) || c.agg === a || (col && /^(integer|number|boolean)$/.test(col.type)));
          const agg = select(t('fraga.agg'), [{ value: '', label: t('fraga.agg.none') }].concat(aggs.map((a) => ({ value: a, label: t('fraga.agg.' + a) }))), c.agg || '', (v) => { renamed(c, () => { c.agg = v || null; }); render(); });
          const alias = /** @type {any} */ (h('dm-input', { label: t('fraga.alias'), placeholder: src && !c.agg ? colOf(src.meta, c.column) : nameOf(Object.assign({}, c, { alias: '' })) }));
          alias.value = c.alias || '';
          alias.addEventListener('change', () => { renamed(c, () => { c.alias = alias.value.trim() || undefined; }); redrawOrder(); });
          return h('div', { class: 'dm-row-wrap dm-fraga-row dm-fraga-card' }, h('strong', { class: 'dm-fraga-ref', text: src ? label(src, c.column) : c.column }), agg, alias,
            ui.button({ label: t('fraga.remove'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => { spec.columns.splice(ci, 1); render(); } }));
        });
        const add = select(t('fraga.columns.add'), [{ value: '', label: '–' }].concat(opts), '', (v) => { if (!v) return; const ref = parseRef(v); spec.columns.push({ source: ref.source, column: ref.column, agg: null }); render(); });
        const allBtns = srcs.map((src) => ui.button({ title: t('tip.columns.all'), label: t('fraga.columns.all', { name: src.meta.shortName || src.meta.name }), icon: 'columns-3', size: 'sm', onClick: () => { for (const c of src.meta.columns) if (!spec.columns.some((x) => (x.source || 0) === src.index && x.column === c.name)) spec.columns.push({ source: src.index, column: c.name, agg: null }); render(); } }));
        return h('div', { class: 'dm-card dm-stack' }, h('h3', { text: t('fraga.columns') }), rows.length ? h('div', { class: 'dm-stack-sm' }, rows) : h('p', { class: 'dm-help', text: t('fraga.columns.none') }), h('div', { class: 'dm-row-wrap dm-fraga-row' }, add, allBtns,
          rows.length > 1 ? ui.button({ title: t('tip.columns.none'), label: t('fraga.columns.clear'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => { spec.columns = []; spec.orderBy = []; render(); } }) : null));
      }

      /** What the main dataset of the question can be asked for, beyond its columns. */
      async function specialsOf() {
        const id = state.spec && state.spec.from && state.spec.from.datasetId;
        const ds = datasetsNow().find((d) => d.id === id);
        if (!ds) return [];
        const kinds = D.require('data/kinds');
        const profile = kinds.of(ds);
        const out = [];
        if (profile.sideSearch && profile.sideSearch.table === '_properties' && !kinds.isDxf(ds)) out.push('property');
        // A model's elements marked in 3D (or by an earlier question) as a condition.
        if (ds.kind === 'model' && !kinds.isDxf(ds)) out.push('selection');
        if (profile.cypher) out.push('neighbour', 'within');
        if (await D.require('data/facets').has(id, 'spatial').catch(() => false) || ds.kind === 'plan') out.push('place');
        if (await D.require('data/facets').has(id, 'bcf').catch(() => false)) out.push('bcf');
        return out;
      }
      function removeButton(parent, idx) {
        return ui.button({ label: t('fraga.remove'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => { parent.items.splice(idx, 1); render(); } });
      }
      const fieldOf = (label, value, onChange, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs)));
        el.value = value === undefined || value === null ? '' : String(value);
        el.addEventListener('input', () => { onChange(el.value); redrawActions(); });
        return el;
      };
      function placeFields(place) {
        const form = D.require('ui/soka/place-form').create(place);
        for (const type of ['input', 'change']) form.addEventListener(type, () => redrawActions());
        return form;
      }
      /** A condition that belongs to the kind of dataset. */
      function specialRow(item, parent, idx) {
        const title = h('strong', { class: 'dm-small', text: t('fraga.special.' + item.special) });
        if (item.special === 'neighbour' || item.special === 'within') {
          const parts = [fieldOf(t('fraga.special.of'), item.of, (v) => { item.of = v; }, { help: t('fraga.special.of.help') })];
          queueMicrotask(() => { void suggest(parts[0], { source: 0, column: 'namn' }); });
          if (item.special === 'within') parts.push(fieldOf(t('fraga.special.steps'), item.steps || 2, (v) => { item.steps = v; }, { type: 'number', min: '1', max: String(qb.MAX_STEPS) }));
          return h('div', { class: 'dm-card dm-stack-sm' }, title, h('div', { class: 'dm-row-wrap dm-fraga-row' }, ...parts, removeButton(parent, idx)));
        }
        if (item.special === 'selection') {
          const sel = D.require('data/selection').get();
          const n = sel && sel.datasetId === state.spec.from.datasetId ? sel.rowids.length : 0;
          return h('div', { class: 'dm-card dm-stack-sm', 'data-fraga-special': 'selection' }, h('div', { class: 'dm-row-wrap dm-fraga-row' }, title, removeButton(parent, idx)),
            h('p', { class: 'dm-help dm-small', text: n ? t('fraga.special.selection.n', { n: i18n.formatNumber(n) }) : t('fraga.special.selection.none') }));
        }
        if (item.special === 'bcf') {
          item.state = item.state || 'open';
          const state = select(t('fraga.special.bcf.state'), qb.ISSUE_STATES.map((s) => ({ value: s, label: t('fraga.special.bcf.' + s) })), item.state, (v) => { item.state = v; });
          return h('div', { class: 'dm-card dm-stack-sm' }, title, h('div', { class: 'dm-row-wrap dm-fraga-row' }, state, removeButton(parent, idx)));
        }
        if (item.special === 'place') {
          item.place = item.place || {};
          return h('div', { class: 'dm-card dm-stack-sm' }, h('div', { class: 'dm-row-wrap dm-fraga-row' }, title, removeButton(parent, idx)), placeFields(item.place), h('p', { class: 'dm-help dm-small', text: t('soka.place.help') }));
        }
        const nameSel = /** @type {any} */ (h('dm-select', { label: t('fraga.special.property.name') }));
        nameSel.options = [{ value: '', label: t('common.loading') }];
        // The model's own module comes with the drawing group, loaded when a property of a model is asked for (S8).
        D.ensure(['draw'], () => D.require('analysis/model').propertyNames(state.spec.from.datasetId)).then((names) => {
          nameSel.options = names.map((n) => ({ value: `${n.set}\u0000${n.name}`, label: `${n.set}: ${n.name}` }));
          if (!item.set && names[0]) { item.set = names[0].set; item.name = names[0].name; }
          nameSel.value = `${item.set}\u0000${item.name}`;
          void suggest(value, item); redrawActions();
        }).catch((err) => D.log('fraga', err));
        nameSel.addEventListener('change', () => { const [set, name] = nameSel.value.split('\u0000'); item.set = set; item.name = name; void suggest(value, item); redrawActions(); });
        const value = fieldOf(t('fraga.where.value'), item.value, (v) => { item.value = v; });
        const cmp = select(t('fraga.where.cmp'), ['=', '!=', 'contains', '>', '<'].map((c) => ({ value: c, label: t('fraga.cmp.' + CMP_KEYS[c]) })), item.cmp || '=', (v) => { item.cmp = v; redrawActions(); });
        return h('div', { class: 'dm-card dm-stack-sm' }, title, h('div', { class: 'dm-row-wrap dm-fraga-row' }, nameSel, cmp, value, removeButton(parent, idx)));
      }
      /** The condition just added, whose value is typed next. @type {any} */
      let fresh = null;
      function conditionRow(item, parent, idx) {
        if (item.special) return specialRow(item, parent, idx);
        const opts = columnOptions();
        const ref = select(t('fraga.where.column'), opts, `${item.source || 0}:${item.column}`, (v) => { const r = parseRef(v); item.source = r.source; item.column = r.column; void suggest(val, item); val.error = wrong(); redrawActions(); });
        const cmp = select(t('fraga.where.cmp'), qb.CMP.map((c) => ({ value: c, label: t('fraga.cmp.' + CMP_KEYS[c]) })), item.cmp || '=', (v) => { item.cmp = v; render(); });
        const hidden = item.cmp === 'empty' || item.cmp === 'notempty';
        const val = /** @type {any} */ (h('dm-input', { label: t('fraga.where.value'), placeholder: item.cmp === 'in' ? t('fraga.where.value.in') : item.cmp === 'between' ? t('fraga.where.value.between') : '' }));
        val.value = Array.isArray(item.value) ? item.value.join('; ') : (item.value === undefined || item.value === null ? '' : String(item.value));
        const wrong = () => { const src = sources().find((x) => x.index === (item.source || 0)); const col = src && src.meta.columns.find((c) => c.name === item.column); return col && val.value.trim() ? qb.valueError(item, col.type) : ''; };
        val.addEventListener('input', () => { item.value = val.value; if (val.error) val.error = wrong(); redrawActions(); });
        // What is wrong is said at the field once it is left.
        val.addEventListener('change', () => { val.error = wrong(); });
        if (!hidden) queueMicrotask(() => { void suggest(val, item); if (fresh === item) { fresh = null; val.focus(); } });
        return h('div', { class: 'dm-row-wrap dm-fraga-row dm-fraga-card' }, ref, cmp, hidden ? null : val,
          ui.button({ label: t('fraga.remove'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => { parent.items.splice(idx, 1); render(); } }));
      }
      function groupEl(group, depth, parent, idx) {
        const opSel = select(t('fraga.where.op'), [{ value: 'and', label: t('fraga.where.all') }, { value: 'or', label: t('fraga.where.any') }], group.op || 'and', (v) => { group.op = v; }, { inline: true });
        const items = (group.items || []).map((it, i) => (it.items ? groupEl(it, depth + 1, group, i) : conditionRow(it, group, i)));
        const first = opts0();
        const buttons = h('div', { class: 'dm-row-wrap' },
          ui.button({ title: t('tip.where.add'), label: t('fraga.where.add'), icon: 'plus', size: 'sm', disabled: !first, onClick: () => { fresh = { source: first.source, column: first.column, cmp: '=', value: '' }; group.items.push(fresh); render(); } }),
          depth < 1 ? ui.button({ label: t('fraga.where.group'), title: t('tip.where.group'), icon: 'braces', size: 'sm', disabled: !first, onClick: () => { group.items.push({ op: group.op === 'and' ? 'or' : 'and', items: [{ source: first.source, column: first.column, cmp: '=', value: '' }] }); render(); } }) : null,
          parent ? ui.button({ label: t('fraga.remove'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => { parent.items.splice(idx, 1); render(); } }) : null);
        // Conditions that belong to the kind come when the dataset is known to have them.
        specialsOf().then((list) => {
          for (const id of list) buttons.appendChild(ui.button({ label: t('fraga.special.' + id), icon: 'plus', size: 'sm', title: t('fraga.special.' + id + '.hint'), onClick: () => { group.items.push({ special: id, cmp: '=', steps: 2 }); render(); } }));
        }).catch((err) => D.log('fraga', err));
        return h('div', { class: depth ? 'dm-fraga-group dm-stack-sm' : 'dm-stack-sm' }, h('div', { class: 'dm-row-wrap' }, opSel), items.length ? h('div', { class: 'dm-stack-xs' }, items) : null, buttons);
      }
      function opts0() { const o = columnOptions()[0]; return o ? parseRef(o.value) : null; }
      function whereCard() { return h('div', { class: 'dm-card dm-stack' }, h('h3', { text: t('fraga.where') }), groupEl(state.spec.where, 0, null, 0)); }

      function orderCard() {
        const spec = state.spec;
        const aliases = (spec.columns || []).map(nameOf);
        const first = spec.orderBy[0] || null;
        const by = select(t('fraga.order'), [{ value: '', label: t('fraga.order.none') }].concat(aliases.map((a) => ({ value: a, label: resultLabel(a) }))), first ? first.alias : '', (v) => { spec.orderBy = v ? [{ alias: v, dir: first ? first.dir : 'asc' }] : []; render(); });
        const dir = select(t('fraga.order.dir'), [{ value: 'asc', label: t('fraga.order.asc') }, { value: 'desc', label: t('fraga.order.desc') }], first ? first.dir : 'asc', (v) => { if (spec.orderBy[0]) spec.orderBy[0].dir = v; });
        return h('div', { class: 'dm-card dm-stack' }, h('h3', { text: t('fraga.order.title') }), h('div', { class: 'dm-row-wrap' }, by, first ? dir : null));
      }

      /** How many rows and the button that asks, on a row that stays at the foot of the view while the question is built over it. */
      function runRow() {
        const spec = state.spec;
        const limit = /** @type {any} */ (h('dm-input', { type: 'number', label: t('fraga.limit'), inline: '', min: '1' }));
        limit.value = String(spec.limit || qb.DEFAULT_LIMIT);
        limit.addEventListener('change', () => { const own = Math.floor(Number(limit.value)); spec.limit = Math.max(1, own || qb.DEFAULT_LIMIT); spec.limitOwn = own ? true : undefined; limit.value = String(spec.limit); });
        return h('div', { class: 'dm-row-wrap dm-row-stuck dm-fraga-run', 'data-fraga-run': '' }, limit, runButton());
      }
      function runButton() {
        const errors = errorsNow();
        return ui.button({ title: errors[0] || t('tip.query.run'), label: t('fraga.run'), icon: 'play', variant: 'primary', loading: state.running, disabled: !!errors.length, onClick: () => run() });
      }

      function actionsRow() {
        const errors = errorsNow();
        // How many rows are kept, when the answer is to the question as it stands.
        const rows = state.result && state.result.asked === asks() && state.result.all !== undefined ? state.result.all : null;
        return h('div', { class: 'dm-stack-sm' },
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('fraga.open.sql'), title: t('tip.open.sql'), icon: 'database', disabled: !!errors.length, onClick: () => openInAnalysera() }),
            ui.button({ label: t('fraga.save.list'), title: t('tip.list.save'), icon: 'list-checks', disabled: !!errors.length, onClick: () => saveAsList() }),
            ui.button({ label: rows === null ? t('fraga.save.dataset') : t('fraga.save.rows', { n: i18n.formatNumber(rows) }), title: t('tip.hits.save'), icon: 'table', 'data-fraga-save': '', disabled: !!errors.length, onClick: () => saveAsDataset() }),
            isModel() ? ui.button({ label: t('fraga.mark3d'), icon: 'box', disabled: !!errors.length, title: t('fraga.mark3d.hint'), 'data-fraga-mark3d': '', onClick: () => markIn3d() }) : null),
          // The line stands also when nothing is lacking, so that the page does not move under the pointer while a value is typed.
          h('p', { class: 'dm-help', 'data-fraga-lacks': errors.length ? '' : null, text: errors[0] || '\u00a0' }));
      }

      /** A column of numbers shows as numbers do; the answer itself carries no types. @param {any[][]} values @param {number} i */
      function typeOf(values, i) {
        const seen = values.map((v) => v[i]).filter((v) => v !== null);
        return seen.length && seen.every((v) => typeof v === 'number') ? (seen.every(Number.isInteger) ? 'integer' : 'number') : 'text';
      }

      /** The rows ordered by a column, those without a value last. @param {any[][]} values @param {number} i @param {boolean} down */
      function sorted(values, i, down) {
        if (i < 0) return values;
        return values.slice().sort((a, b) => {
          if (a[i] === null || b[i] === null) return a[i] === b[i] ? 0 : a[i] === null ? 1 : -1;
          const d = typeof a[i] === 'number' && typeof b[i] === 'number' ? a[i] - b[i] : String(a[i]).localeCompare(String(b[i]), i18n.locale(), { numeric: true });
          return down ? -d : d;
        });
      }

      /** What the joins left out, below the number of rows, once it is counted. @type {HTMLElement|null} */
      let missedEl = null; /** @type {HTMLElement|null} */ let emptiesEl = null;
      const missedLines = (r) => (r.missed || []).map((x) => h('p', { class: 'dm-warn dm-small', 'data-fraga-missed': String(x.missed), text: [t(x.type === 'left' ? 'fraga.missed.left' : 'fraga.missed', { n: x.missed, all: i18n.formatNumber(x.rows), name: x.name }), x.near ? t('fraga.missed.near', { n: x.near }) : ''].filter(Boolean).join(' ') }));
      async function countMissed(r) {
        if (!(state.spec.joins || []).length) return;
        try { r.missed = await qb.unmatched(state.spec); } catch (err) { D.log('fraga', 'the rows without a match', err); return; }
        if (state.result === r && missedEl) replace(missedEl, ...missedLines(r));
      }
      /** How many of the rows have no value where the question says what it is not, below the number of rows, once counted (S5). @param {any} r */
      const emptiesLine = (r) => (r.empties ? h('p', { class: 'dm-help dm-small', 'data-fraga-empties': String(r.empties), text: t('fraga.empties', { n: r.empties }) }) : null);
      async function countEmpties(r) {
        try { r.empties = await qb.countEmpties(state.spec); } catch (err) { D.log('fraga', 'the rows without a value', err); return; }
        if (state.result === r && emptiesEl) replace(emptiesEl, emptiesLine(r));
      }
      /** How many rows there are beyond those shown, for the button that keeps them. @param {any} r */
      async function countAll(r) {
        try { r.all = r.truncated ? await qb.count(state.spec) : r.values.length; } catch (err) { D.log('fraga', 'the number of rows', err); return; }
        if (state.result !== r) return;
        redrawActions();
        if (state.list && JSON.stringify(state.list.spec) === r.asked) await lists.counted(state.list, r.all);
      }
      function resultCard() {
        if (state.error && !state.result) return h('p', { class: 'dm-error', text: state.error });
        const r = state.result;
        if (!r) return h('p', { class: 'dm-help', text: t('fraga.empty') });
        const none = !r.values.length;
        const table = /** @type {any} */ (h('dm-table', { class: 'dm-search-table', 'aria-label': t('fraga.results') }));
        table.style.setProperty('--dm-rows', String(r.values.length));
        table.setData({ columns: r.columns.map((c, i) => ({ key: c, label: resultLabel(c), type: typeOf(r.values, i) })), rowCount: r.values.length, rowProvider: async (start, count, sort) => { r.sort = sort; return sorted(r.values, sort ? r.columns.indexOf(sort.key) : -1, sort && sort.dir === 'desc').slice(start, start + count); }, sort: r.sort || null });
        const copy = ui.button({ title: t('tip.copy'), label: t('fraga.copy'), icon: 'copy', size: 'sm', onClick: () => D.require('platform/files').copyText(r.sql).then(() => ui.toast.show(t('devices.copied'), { kind: 'ok' }), () => ui.toast.show(t('devices.copy.failed'), { kind: 'warn' })) });
        const line = h('div', { class: 'dm-row-wrap', 'data-fraga-old': '', hidden: '' }, h('span', { class: 'dm-warn', text: t('fraga.changed') }), ui.button({ label: t('fraga.run'), title: t('tip.query.run'), icon: 'play', size: 'sm', onClick: () => run() }));
        const card = h('div', { class: 'dm-card dm-stack' },
          h('div', { class: 'dm-search-head' }, h('h3', { text: t('fraga.results') }), h('dm-badge', { kind: 'accent', text: r.truncated ? t('fraga.rows.truncated', { n: i18n.formatNumber(r.values.length) }) : t('fraga.rows', { n: i18n.formatNumber(r.values.length) }) })),
          emptiesEl = h('div', null, emptiesLine(r)), line, missedEl = h('div', { class: 'dm-stack-xs' }, missedLines(r)),
          none ? h('p', { class: 'dm-help', 'data-fraga-none': '', text: t('fraga.none') }) : table,
          h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('fraga.sql') }), copy),
          h('pre', { class: 'dm-fraga-sql', text: r.sql }));
        shown = { card, line }; markOld();
        return card;
      }

      function render() {
        if (!state.spec) { replace(el, h('dm-empty-state', { icon: 'filter', heading: t('soka.tabs.fraga'), text: t('shell.no.datasets.hint') }, ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', onClick: () => shell.activate('inhamta') }))); return; }
        if (!state.metas.get(state.spec.from.datasetId)) { replace(el, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help', text: state.error || t('fraga.err.missing') }), h('div', null, ui.button({ label: t('fraga.new'), title: t('tip.fraga.new'), icon: 'plus', 'data-fraga-new': '', onClick: async () => { state.spec = null; state.list = null; state.result = null; state.error = null; await ensureSpec(); render(); } })))); return; }
        orderEl = orderCard(); runEl = runRow(); actionsEl = actionsRow();
        replace(el, datasetsCard(), columnsCard(), whereCard(), orderEl, runEl, actionsEl, resultCard());
      }

      // ---- actions ----
      async function run() {
        if (!state.spec) return;
        const mine = ++turn; const asked = asks();
        state.running = true; state.error = null; render();
        try { const got = await qb.run(state.spec); if (mine !== turn) return null; state.result = Object.assign(got, { asked }); }
        catch (err) { if (mine !== turn) return null; state.result = null; state.error = (err && err.message) || String(err); shell.log(state.error, 'error'); }
        state.running = false;
        render();
        if (state.result) { void countMissed(state.result); void countEmpties(state.result); void countAll(state.result); }
        // The answer stands below the question, often out of sight.
        if (el.isConnected && el.lastElementChild) el.lastElementChild.scrollIntoView({ block: 'nearest' });
        return state.result;
      }
      function compiled() { return qb.compile(state.spec, state.metas); }
      /** True when the question's main dataset is a model with elements in 3D. */
      function isModel() { const ds = datasetsNow().find((d) => state.spec && d.id === state.spec.from.datasetId); return !!ds && ds.kind === 'model' && !D.require('data/kinds').isDxf(ds); }
      /** Visa i 3D: the rows found marked in the model, which opens in Bearbeta with them marked. */
      async function markIn3d() {
        try {
          const made = await qb.markRows(state.spec);
          const n = made ? made.rowids.length : 0;
          ui.toast.show(n ? t('selection.made', { n: i18n.formatNumber(n) }) : t('selection.none'), { kind: n ? 'ok' : 'info' });
          if (n) { D.require('data/open-in').open({ store, shell }, state.spec.from.datasetId); }
          return made;
        } catch (err) { fail(err); return null; }
      }
      async function openInAnalysera() {
        try {
          // The rows of a place, a selection or an issue's state are found first: without them the question finds nothing there.
          const { sql } = qb.compile(await qb.prepare(state.spec), state.metas);
          store.set({ selectedId: state.spec.from.datasetId });
          shell.activate('analysera');
          store.set({ pendingCode: { lang: 'sql', code: sql } });
        } catch (err) { fail(err); }
      }
      async function saveAsList(name) {
        try {
          const { sql } = compiled();
          const metas = state.metas;
          const suggested = state.list ? state.list.name : qb.describe(state.spec, metas).slice(0, 60);
          const given = name !== undefined ? name : await ui.dialog.prompt(t('fraga.list.name'), { title: t('fraga.save.list'), value: suggested });
          if (given === null) return null;
          const r = state.result && state.result.asked === asks() ? state.result : null;
          const hits = !r ? null : r.all === undefined ? await qb.count(state.spec).catch(() => null) : r.all;
          const rec = await lists.save({ id: state.list ? state.list.id : undefined, name: given, datasetId: state.spec.from.datasetId, kind: 'query', spec: state.spec, sql, hits, createdAt: state.list ? state.list.createdAt : undefined });
          state.list = rec;
          shell.log(t('fraga.list.saved', { name: rec.name }), 'ok');
          ui.toast.show(t('fraga.list.saved', { name: rec.name }), { kind: 'ok' });
          return rec;
        } catch (err) { fail(err); return null; }
      }
      async function saveAsDataset(name) {
        try {
          const suggested = state.list ? state.list.name : qb.describe(state.spec, state.metas).slice(0, 60);
          // The number is said before anything is kept, also when the question was not run first.
          const given = name !== undefined ? name : await ui.dialog.prompt(t('fraga.dataset.name'), { title: t('fraga.save.rows', { n: i18n.formatNumber(await qb.count(state.spec)) }), value: suggested });
          if (given === null) return null;
          const meta = await qb.toDataset(state.spec, given);
          shell.log(t('soka.list.dataset.done', { name: meta.name, n: i18n.formatNumber(meta.rowCount || 0) }), 'ok');
          ui.toast.show(t('soka.list.dataset.done', { name: meta.name, n: i18n.formatNumber(meta.rowCount || 0) }), { kind: 'ok' });
          return meta;
        } catch (err) { fail(err); return null; }
      }
      async function setSpec(spec) { turn++; offered = null; state.running = false; state.spec = JSON.parse(JSON.stringify(spec)); state.result = null; state.error = null; state.list = null; await refreshMetas(); render(); }
      async function setList(rec) { await setSpec(rec.spec); state.list = rec; return run(); }

      return {
        el, render, run, setSpec, setList, saveAsList, saveAsDataset, openInAnalysera, markIn3d,
        get state() { return state; },
        async show() { await ensureSpec(); render(); },
        destroy() { state.result = null; },
      };
    }
    return { create };
  });
})();
