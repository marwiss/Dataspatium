// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataset dialogs used by the Bearbeta mode: operations palette, data-quality profile, versions,
 * recipe view, category clustering, column reordering and derived datasets (aggregate, join, append).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/dialogs', ['ui/base', 'ui/overlays', 'ui/basic', 'ui/op-dialog', 'data/operations', 'data/recipes', 'data/derive', 'data/profile', 'data/datasets', 'platform/files', 'data/rules', 'platform/tier', 'data/kinds', 'data/column-names', 'ui/find-words', 'ui/collapsible'],
    (base, overlays, basic, opDialog, ops, recipes, derive, profileMod, datasets, files, rulesMod, tier, kinds, colNames, findWords, collapsible) => {
      const { h, t, i18n, replace } = base;
      /** A column as it is read (P-1337); `kind` is that of its dataset. @param {{kind?: string}} ctx @param {any} c */
      const nameOf = (ctx, c) => colNames.readerOf(ctx.columns || [c], { kind: ctx.kind })(c.name);
      const GROUPS = [
        { id: 'column', ops: ['rename_column', 'set_type', 'set_label', 'set_value_labels', 'drop_columns', 'reorder_columns', 'duplicate_column', 'clean_names'] },
        { id: 'values', ops: ['replace_text', 'trim', 'change_case', 'fix_encoding', 'replace_value', 'recode_values', 'apply_value_labels', 'fill_missing', 'round_numbers', 'pad_text', 'clean_chars', 'pseudonymize'] },
        { id: 'rows', ops: ['delete_rows', 'remove_duplicates', 'remove_empty', 'sort_rows', 'keep_top', 'sample_rows'] },
        { id: 'structure', ops: ['add_column', 'combine_columns', 'split_column', 'substring', 'pivot_longer', 'pivot_wider', 'sql'] },
        { id: 'code', ops: ['python_step', 'r_step'] },
        { id: 'calc', ops: ['share_of_total', 'rank_values', 'running_total', 'change_previous', 'bin_numeric', 'standardize', 'date_part', 'date_diff', 'predict_model'] },
        { id: 'timeseries', ops: ['ts_period', 'ts_aggregate', 'ts_change', 'ts_index', 'ts_moving', 'ts_seasonal'] },
        { id: 'regex', ops: ['regex_filter', 'regex_extract', 'regex_flag', 'regex_count', 'regex_split'] },
        { id: 'geo', ops: ['geo_centroid', 'geo_area', 'geo_length', 'geo_reproject', 'geo_region', 'geo_height', 'geo_height_along', 'geo_repair', 'geo_from_system'] },
        { id: 'derive', ops: ['aggregate', 'join', 'append', 'clusters'] },
        // Groups for one kind of data (`kinds`) show only for that kind, and first.
        { id: 'model', ops: ['ifc_apply_table', 'ifc_python'], kinds: ['model'] },
      ];

      /** The groups that suit a column of a type, first when one is chosen; what is done to any column comes after them. */
      const SUITS = { text: ['values', 'regex', 'structure'], integer: ['calc', 'values'], number: ['calc', 'values'], date: ['timeseries', 'calc'], datetime: ['timeseries', 'calc'], boolean: ['values'] };

      /**
       * The groups of actions for a kind of dataset: those for every kind and those of its own kind, with the actions the tier in
       * effect shows (platform/tier, the entries `op:<id>`); a kind whose own tools the tier hides gets no group of its own.
       * @param {string} kind @returns {Array<{id: string, ops: string[], kinds?: string[]}>}
       */
      function shownGroups(kind) {
        return GROUPS.filter((g) => !g.kinds || (g.kinds.includes(kind) && kinds.shown(kind)))
          .map((g) => Object.assign({}, g, { ops: g.ops.filter((id) => tier.shows('op:' + id)) })).filter((g) => g.ops.length);
      }

      /**
       * Palette of all operations: the search and the most common, then a row per group, folded (P-3210). Returns the chosen action id
       * or null. `ctx.column` is the column chosen in the table: the groups that suit it come first.
       */
      async function palette(ctx) {
        let chosen = null;
        // What suits the column chosen comes first, then what the data calls for; the rest keeps its order.
        const suits = ctx.column ? (SUITS[ctx.column.type] || []).concat('column') : [];
        const first = Array.from(new Set(suits.concat(await D.require('data/facets').firstGroups(ctx.datasetId).catch(() => []))));
        const meta = ctx.datasetId ? await D.require('data/datasets').get(ctx.datasetId).catch(() => null) : null;
        const kind = (meta && meta.kind) || 'table';
        const shown = shownGroups(kind);
        const general = shown.filter((g) => !g.kinds);
        const groups = shown.filter((g) => g.kinds)
          .concat(first.map((id) => general.find((g) => g.id === id)).filter(Boolean), general.filter((g) => !first.includes(g.id)));
        const find = /** @type {any} */ (h('dm-input', { type: 'search', label: t('bearbeta.actions.find'), 'data-op-find': '' }));
        const none = h('p', { class: 'dm-help', role: 'status', hidden: '', text: t('bearbeta.actions.none') });
        // The most common stand on top, and in their groups too.
        const common = findWords.COMMON.filter((id) => general.some((g) => g.ops.includes(id)));
        const whole = ctx.narrowed && meta ? h('p', { class: 'dm-help', role: 'note', 'data-actions-whole': '', text: t('bearbeta.actions.whole', { n: i18n.formatNumber(await D.require('data/datasets').count(meta.id, {})) }) }) : null;
        /** An action's button; what it does is its tip. */
        const helpOf = (/** @type {string} */ id) => (i18n.has('op.' + id + '.help') ? t('op.' + id + '.help') : '');
        const grid = (/** @type {string[]} */ list, /** @type {string} */ hook) => h('div', { class: 'dm-op-grid' }, list.map((id) => h('button', { type: 'button', class: 'dm-op-tile', [hook]: id, 'data-tip': helpOf(id) || null, onclick: () => { chosen = id; const dlg = body.closest('dialog'); if (dlg) dlg.querySelector('.dm-dialog-actions dm-button button').click(); } },
          h('strong', { text: t('op.' + id) }))));
        const top = common.length ? h('div', { class: 'dm-stack-sm', 'data-op-group': 'common' }, h('h4', { text: t('op.group.common') }), grid(common, 'data-op-common')) : null;
        const rows = h('div', null, groups.map((g) => collapsible.create({ heading: t('op.group.' + g.id), closed: true, attrs: { 'data-op-group': g.id } }, grid(g.ops, 'data-op'))));
        const body = h('div', { class: 'dm-stack' }, whole, find, none, top, rows);
        // Every word written is looked for in the names, people's own words for them, the explanations and the group's name, the best and
        // most common first; Enter runs the only one left.
        const tiles = () => /** @type {HTMLElement[]} */ (Array.from(body.querySelectorAll('[data-op]')));
        const stands = /** @type {HTMLElement[]} */ (Array.from(rows.children)); const order = new Map(tiles().map((x, i) => [x, i]));
        const names = new Map(tiles().map((x) => [x, { name: x.textContent || '', more: helpOf(String(x.dataset.op)) }]));
        const headingOf = (/** @type {HTMLElement} */ group) => group.getAttribute('heading') || '';
        /** The groups that stood open before anything was written. @type {Map<HTMLElement, boolean>|null} */
        let before = null;
        /** Why an action was found: people's word for it, and its explanation when a word written is read nowhere else. @param {HTMLElement} tile @param {string[]} by @param {string} read */
        const whyOf = (tile, by, read) => {
          const said = findWords.why(by); const seen = `${read} ${said}`.toLowerCase();
          const missing = String(find.value || '').trim().toLowerCase().split(/\s+/).some((w) => !seen.includes(w));
          return [said, missing ? names.get(tile).more : ''].filter(Boolean).join(' ');
        };
        const narrow = () => {
          const query = String(find.value || '').trim(); const best = new Map();
          const rankOf = (/** @type {HTMLElement} */ tile, /** @type {string} */ heading) => { const a = names.get(tile) || { name: '', more: '' }; return findWords.rank(query, { name: a.name, words: findWords.of('op', String(tile.dataset.op)), more: `${a.more} ${heading}` }); };
          const found = new Map(); if (query) { const list = tiles(); const got = list.map((x) => rankOf(x, headingOf(/** @type {HTMLElement} */ (x.closest('[data-op-group]'))))); findWords.sift(got).forEach((s, i) => { found.set(list[i], Object.assign(got[i], { score: s })); }); }
          for (const group of stands) {
            const own = /** @type {HTMLElement[]} */ (Array.from(group.querySelectorAll('[data-op]'))); const got = new Map();
            for (const tile of own) {
              const id = String(tile.dataset.op); const r = query ? found.get(tile) : { score: 1, by: [] };
              tile.hidden = !r.score; got.set(tile, query ? r.score * 10 - findWords.place(id) : 0);
              const old = tile.querySelector('.dm-find-why'); if (old) old.remove();
              const why = r.score && query ? whyOf(tile, r.by, `${names.get(tile).name} ${headingOf(group)}`) : ''; if (why) tile.append(h('span', { class: 'dm-help dm-find-why', text: why }));
            }
            own.sort((a, b) => got.get(b) - got.get(a) || Number(order.get(a)) - Number(order.get(b))); (group.querySelector('.dm-op-grid') || group).append(...own);
            const left = own.filter((x) => !x.hidden); group.hidden = !left.length; best.set(group, left.length && query ? got.get(left[0]) : 0);
          }
          if (top) top.hidden = !!query;
          rows.append(...stands.slice().sort((a, b) => (query ? best.get(b) - best.get(a) : 0) || stands.indexOf(a) - stands.indexOf(b)));
          // The groups open to what was found, and stand as they did when the field is empty again.
          if (query && !before) before = new Map(stands.map((x) => [x, /** @type {any} */ (x).open]));
          for (const group of stands) { if (query) /** @type {any} */ (group).open = !group.hidden; else if (before) /** @type {any} */ (group).open = before.get(group); }
          if (!query) before = null;
          none.hidden = tiles().some((x) => !x.hidden);
        };
        find.addEventListener('input', narrow);
        find.addEventListener('keydown', (/** @type {KeyboardEvent} */ ev) => { if (ev.key !== 'Enter') return; ev.preventDefault(); const left = tiles().filter((x) => !x.hidden); if (left.length === 1) left[0].click(); });
        await overlays.dialog.open({ title: t('bearbeta.actions'), help: 'bearbeta', body, size: 'lg', still: true, actions: [{ label: t('common.cancel'), value: false }] });
        if (!chosen) return null;
        return run(ctx, chosen);
      }

      /** Run an action id: an in-place operation (via op-dialog) or a special dialog. */
      async function run(ctx, id, preset) {
        if (id === 'aggregate') return aggregateDialog(ctx);
        if (id === 'join') return joinDialog(ctx);
        if (id === 'append') return appendDialog(ctx);
        if (id === 'clusters') return clustersDialog(ctx, preset && preset.column);
        if (id === 'reorder_columns') return reorderDialog(ctx);
        return opDialog.open({ datasetId: ctx.datasetId, kind: ctx.kind, opId: id, preset, columns: ctx.columns, narrowed: ctx.narrowed, onApplied: ctx.onApplied });
      }

      async function reorderDialog(ctx) {
        let order = ctx.columns.map((c) => c.name);
        const list = h('div', { class: 'dm-list' });
        /** Moves a column a step, and keeps the focus on its button so that it can be moved on with the keys. */
        const shift = (i, by) => {
          [order[i + by], order[i]] = [order[i], order[i + by]]; render();
          const row = list.children[i + by];
          const b = row && (row.querySelector(`[data-move="${by}"] button:not([disabled])`) || row.querySelector('[data-move] button:not([disabled])'));
          if (b) /** @type {HTMLElement} */ (b).focus();
        };
        const render = () => replace(list, order.map((name, i) => h('div', { class: 'dm-list-item dm-list-item-static' },
          h('span', { class: 'dm-list-main', text: name }),
          basic.button({ label: t('reorder.up', { name }), icon: 'arrow-up', 'icon-only': true, size: 'sm', variant: 'ghost', disabled: i === 0, 'data-move': '-1', onClick: () => shift(i, -1) }),
          basic.button({ label: t('reorder.down', { name }), icon: 'arrow-down', 'icon-only': true, size: 'sm', variant: 'ghost', disabled: i === order.length - 1, 'data-move': '1', onClick: () => shift(i, 1) }))));
        render();
        const ok = await overlays.dialog.open({ title: t('op.reorder_columns'), help: 'bearbeta', body: list, actions: [{ label: t('common.cancel'), value: false }, { label: t('op.apply'), variant: 'primary', value: true }] });
        if (ok !== true) return null;
        const result = await recipes.apply(ctx.datasetId, 'reorder_columns', { order });
        if (ctx.onApplied) ctx.onApplied(result, t('op.reorder_columns'));
        return result;
      }

      async function profileDialog(ctx) {
        const body = h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('common.loading') }));
        const dlg = overlays.dialog.open({ title: t('bearbeta.profile'), help: 'bearbeta', body, size: 'lg', actions: [{ label: t('common.close'), value: true }] });
        try {
          const prof = await profileMod.profile(ctx.datasetId);
          const td = (/** @type {string} */ label, /** @type {any} */ props, /** @type {any[]} */ ...kids) => h('td', Object.assign({ role: 'cell', 'data-label': t(label) }, props), ...kids);
          const rows = prof.columns.map((c) => h('tr', { role: 'row' },
            h('td', { role: 'cell' }, h('strong', { text: nameOf(ctx, ctx.columns.find((x) => x.name === c.name) || c) }), h('div', { class: 'dm-help', text: t('type.' + c.type) })),
            td('table.stats.nulls', { class: 'dm-num', text: i18n.formatNumber(c.nulls) + (c.missingShare ? ` (${i18n.formatNumber(c.missingShare * 100, { maximumFractionDigits: 1 })} %)` : '') }),
            td('table.stats.distinct', { class: 'dm-num', text: i18n.formatNumber(c.distinct) + (c.unique ? ' ★' : '') }),
            td('profile.range', { text: c.min === null || c.min === undefined ? '' : `${fmt(c.min)} – ${fmt(c.max)}` }),
            td('profile.findings', null, c.warnings.length ? h('ul', { class: 'dm-stack-sm' }, c.warnings.map((w) => h('li', { class: 'dm-row' },
              h('span', { class: 'dm-warn dm-small', text: t('profile.warn.' + w.kind, { n: i18n.formatNumber(w.count) }) }),
              w.op ? basic.button({ title: t('tip.profile.fix'), label: t('op.' + w.op), size: 'sm', onClick: () => { closeDialog(body); run(ctx, w.op, presetFor(w.op, c)); } }) : null))) : h('span', { class: c.nulls ? 'dm-help dm-small' : 'dm-ok dm-small', text: c.nulls ? t('profile.missing', { n: i18n.formatNumber(c.nulls) }) : t('profile.ok') }))));
          replace(body,
            ctx.narrowed ? h('p', { class: 'dm-help', role: 'note', 'data-profile-whole': '', text: t('profile.whole', { n: i18n.formatNumber(prof.rows) }) }) : null,
            h('div', { class: 'dm-stats-grid' }, stat(i18n.formatNumber(prof.rows), t('datasets.rows')), stat(String(prof.columns.length), t('datasets.columns')), stat(i18n.formatNumber(prof.duplicates), t('profile.duplicates'))),
            prof.duplicates ? h('div', null, basic.button({ title: t('tip.profile.fix'), label: t('op.remove_duplicates'), icon: 'rows-3', onClick: () => { closeDialog(body); run(ctx, 'remove_duplicates', {}); } })) : null,
            h('div', { class: 'dm-profile-fit' }, h('table', { class: 'dm-columns-table dm-profile-table', role: 'table' }, h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, ['common.name', 'table.stats.nulls', 'table.stats.distinct', 'profile.range', 'profile.findings'].map((k) => h('th', { role: 'columnheader', text: t(k) })))), h('tbody', { role: 'rowgroup' }, rows))));
        } catch (err) { replace(body, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); }
        return dlg;
      }
      function presetFor(opId, col) {
        if (opId === 'trim' || opId === 'fix_encoding' || opId === 'change_case') return { columns: [col.name] };
        if (opId === 'set_type') return { column: col.name, type: col.warnings.some((w) => w.kind === 'dates_as_text') ? 'date' : 'number' };
        if (opId === 'replace_value') return { column: col.name, fromEmpty: true, toEmpty: true };
        return { column: col.name };
      }
      const fmt = (v) => (typeof v === 'number' ? i18n.formatNumber(v, { maximumFractionDigits: 3 }) : String(v));
      function stat(value, label) { return h('div', { class: 'dm-stat' }, h('span', { class: 'dm-stat-value', text: value }), h('span', { class: 'dm-stat-label', text: label })); }
      function closeDialog(node) { const dlg = node.closest('dialog'); if (dlg) { const btn = dlg.querySelector('.dm-dialog-actions dm-button button'); if (btn) btn.click(); } }

      /** Validation rules: list with results, run, suggestions, failing rows as a dataset, HTML report. */
      async function rulesDialog(ctx) {
        const body = h('div', { class: 'dm-stack' });
        const dlg = overlays.dialog.open({ title: t('rules.title'), help: 'bearbeta#regler', body, size: 'lg', actions: [{ label: t('common.close'), value: true }] });
        let rules = await rulesMod.list(ctx.datasetId);
        let lastRun = null;
        // Other datasets, for the rule that checks values against another dataset's column.
        const others = (await datasets.list()).filter((d) => d.id !== ctx.datasetId);
        const sel = (label, options, value, onPick) => { const s = /** @type {any} */ (h('dm-select', { label })); s.options = options; s.value = value; s.addEventListener('change', () => onPick(s.value)); return s; };
        async function exportReport() {
          const meta = await datasets.get(ctx.datasetId);
          const md = rulesMod.toMarkdown(lastRun, meta);
          const html = D.require('docgen/builders').toHtml(D.require('docgen/markdown').parse(md), { title: t('rules.report.page', { name: meta ? meta.name : '' }) });
          const name = files.safeName(t('rules.report.file', { name: meta ? meta.name : '' }), 'html');
          files.download(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
          overlays.toast.show(t('rules.report.done', { name }), { kind: 'ok' });
        }
        function ruleForm() {
          const values = { type: 'notnull' };
          const wrap = h('div', { class: 'dm-stack-sm' });
          let refColumns = []; let refFor = null;
          /** Columns of the dataset chosen for a reference rule (loaded once per chosen dataset). */
          const loadRefColumns = async () => {
            const id = values.dataset || (others[0] && others[0].id);
            if (!id || refFor === id) return;
            refFor = id;
            try { refColumns = await datasets.columns(id); } catch (_err) { refColumns = []; }
            values.refColumn = refColumns[0] ? refColumns[0].name : '';
            draw();
          };
          const draw = () => {
            /** The fields by name, for the one that lacks something. @type {Record<string, any>} */
            const named = {};
            const fields = [sel(t('rules.type'), rulesMod.TYPES.map((ty) => ({ value: ty, label: t('rules.type.' + ty) })), values.type, (v) => { values.type = v; draw(); })];
            const input = (name, label, type, help) => { const el = /** @type {any} */ (h('dm-input', { type: type || 'text', label, help: help || '' })); el.value = values[name] === undefined ? '' : values[name]; el.addEventListener('input', () => { values[name] = el.value; }); named[name] = el; return el; };
            if (values.type === 'unique') {
              const picked = values.columns = values.columns || new Set(ctx.columns.slice(0, 1).map((c) => c.name));
              fields.push(h('div', { class: 'dm-stack-sm', 'data-rule-columns': '' }, h('span', { class: 'dm-label', text: t('rules.columns.pick') }),
                h('div', { class: 'dm-columns-pick' }, ctx.columns.map((c) => { const sw = /** @type {any} */ (h('dm-switch', { label: nameOf(ctx, c) })); sw.checked = picked.has(c.name); sw.addEventListener('change', () => { if (sw.checked) picked.add(c.name); else picked.delete(c.name); }); return sw; })),
                h('span', { class: 'dm-help', text: t('rules.columns.help') })));
            }
            else if (values.type !== 'sql') { values.column = values.column || (ctx.columns[0] ? ctx.columns[0].name : ''); fields.push(sel(t('rules.column'), ctx.columns.map((c) => ({ value: c.name, label: `${nameOf(ctx, c)} (${t('type.' + c.type)})` })), values.column, (v) => { values.column = v; })); }
            const pick = (name, label, options, fallback) => { if (values[name] === undefined) values[name] = fallback; return sel(label, options, values[name], (v) => { values[name] = v; if (name === 'dataset') loadRefColumns(); }); };
            const columnOptions = ctx.columns.map((c) => ({ value: c.name, label: `${nameOf(ctx, c)} (${t('type.' + c.type)})` }));
            if (values.type === 'range' || values.type === 'length') fields.push(input('min', t('rules.min')), input('max', t('rules.max')));
            if (values.type === 'inset') fields.push(input('values', t('rules.values'), 'text', t('rules.values.help')));
            if (values.type === 'not_in') fields.push(input('values', t('rules.values.forbidden'), 'text', t('rules.values.help')));
            if (values.type === 'regex') fields.push(input('pattern', t('rules.pattern'), 'text', t('rules.pattern.help')));
            if (values.type === 'format') fields.push(pick('format', t('rules.format'), Object.keys(rulesMod.FORMATS).map((f) => ({ value: f, label: t('rules.format.' + f) })), 'email'));
            if (values.type === 'parsable') fields.push(pick('target', t('rules.target'), ['number', 'integer', 'date', 'datetime', 'boolean'].map((ty) => ({ value: ty, label: t('type.' + ty) })), 'number'));
            if (values.type === 'identifier') fields.push(pick('kind', t('rules.kind'), rulesMod.ID_KINDS.map((k) => ({ value: k, label: t('rules.id.' + k) })), 'se_pnr'));
            if (values.type === 'compare') {
              fields.push(pick('operator', t('rules.operator'), Object.keys(rulesMod.OPERATORS).map((o) => ({ value: o, label: t('rules.op.' + o) })), 'le'));
              fields.push(pick('column2', t('rules.column2'), columnOptions, (ctx.columns[1] || ctx.columns[0] || { name: '' }).name));
            }
            if (values.type === 'reference') {
              if (!others.length) fields.push(h('p', { class: 'dm-help', text: t('rules.reference.none') }));
              else {
                fields.push(pick('dataset', t('rules.dataset'), others.map((d) => ({ value: d.id, label: d.name })), others[0].id));
                fields.push(pick('refColumn', t('rules.refcolumn'), refColumns.map((c) => ({ value: c.name, label: `${colNames.labelOf(c, others.find((d) => d.id === values.dataset))} (${t('type.' + c.type)})` })), refColumns[0] ? refColumns[0].name : ''));
                loadRefColumns();
              }
            }
            if (values.type === 'completeness') { if (values.minShare === undefined) values.minShare = '95'; fields.push(input('minShare', t('rules.minshare'), 'number', t('rules.minshare.help'))); }
            if (values.type === 'outliers') {
              fields.push(pick('method', t('rules.method'), ['sd', 'iqr'].map((m) => ({ value: m, label: t('rules.method.' + m) })), 'sd'));
              fields.push(input('factor', t('rules.factor'), 'number', t('rules.factor.help')));
            }
            if (values.type === 'sql') fields.push(input('expression', t('rules.expression'), 'text', t('rules.expression.help')));
            replace(wrap, h('div', { class: 'dm-form-grid' }, fields), h('div', null, basic.button({ title: t('tip.rules.add'), label: t('rules.add'), icon: 'plus', onClick: async () => {
              const rule = { type: values.type };
              if (values.type === 'unique') rule.columns = ctx.columns.map((c) => c.name).filter((n) => values.columns.has(n));
              else if (values.type !== 'sql') rule.column = values.column;
              const own = { format: ['format'], parsable: ['target'], identifier: ['kind'], compare: ['operator', 'column2'], reference: ['dataset', 'refColumn'], completeness: ['minShare'], outliers: ['method', 'factor'] }[values.type] || [];
              for (const k of ['min', 'max', 'values', 'pattern', 'expression'].concat(own)) if (values[k] !== undefined && values[k] !== '') rule[k] = values[k];
              if (values.type === 'reference' && rule.dataset) { const other = others.find((d) => d.id === rule.dataset); rule.datasetName = other ? other.name : ''; }
              /** What the rule lacks, by field; a range or a length without either limit would never find anything. */
              const need = { range: ['min', 'max'], length: ['min', 'max'], inset: ['values'], not_in: ['values'], regex: ['pattern'], sql: ['expression'], reference: ['dataset', 'refColumn'], compare: ['column2'] }[values.type] || [];
              const eitherLimit = need[0] === 'min' && (rule.min !== undefined || rule.max !== undefined);
              const lacks = eitherLimit ? [] : need.filter((k) => !rule[k]);
              const labels = { min: 'rules.min', max: 'rules.max', values: values.type === 'not_in' ? 'rules.values.forbidden' : 'rules.values', pattern: 'rules.pattern', expression: 'rules.expression', dataset: 'rules.dataset', refColumn: 'rules.refcolumn', column2: 'rules.column2' };
              const text = values.type === 'unique' && !rule.columns.length ? t('op.missing', { fields: t('rules.columns.pick') })
                : need[0] === 'min' && lacks.length ? t('rules.err.limit') : lacks.length ? t('op.missing', { fields: lacks.map((k) => t(labels[k])).join(', ') }) : '';
              for (const [k, el] of Object.entries(named)) el.error = lacks.includes(k) ? text : '';
              if (text) { if (lacks[0] && named[lacks[0]]) named[lacks[0]].focus(); else overlays.toast.show(text, { kind: 'warn' }); return; }
              // Tried before it is kept: a limit that is no number or a condition the engine cannot read is said at its field.
              const tried = (await rulesMod.run(ctx.datasetId, [rule], { quiet: true })).results[0];
              if (tried.error) {
                const at = need.find((k) => named[k] && rule[k]);
                if (at) { named[at].error = tried.error; named[at].focus(); } else overlays.toast.show(tried.error, { kind: 'warn' });
                return;
              }
              await rulesMod.add(ctx.datasetId, rule);
              rules = await rulesMod.list(ctx.datasetId); lastRun = null; render();
            } })));
          };
          draw();
          return wrap;
        }
        const whole = await opDialog.wholeNote(ctx); const read = colNames.readerOf(ctx.columns, { kind: ctx.kind }); const codeNames = (/** @type {any} */ r) => rulesMod.codeNames(r, read);
        const render = () => {
          replace(body,
            whole,
            h('p', { class: 'dm-help', text: t('rules.help') }),
            h('div', { class: 'dm-row-wrap' },
              basic.button({ title: t('tip.rules.run'), label: t('rules.run'), icon: 'play', variant: 'primary', disabled: !rules.length, onClick: async () => { lastRun = await rulesMod.run(ctx.datasetId, rules); render(); } }),
              basic.button({ label: t('rules.suggest'), title: t('tip.rules.suggest'), icon: 'sparkles', onClick: async () => {
                const suggestions = await rulesMod.suggest(ctx.datasetId);
                let added = 0;
                for (const s of suggestions) {
                  if (rules.some((r) => r.type === s.type && (r.column || '') === (s.column || '') && JSON.stringify(r.columns || []) === JSON.stringify(s.columns || []))) continue;
                  rules.push(Object.assign({ id: 'rule_' + Math.random().toString(36).slice(2, 8) }, s)); added++;
                }
                await rulesMod.save(ctx.datasetId, rules);
                overlays.toast.show(t('rules.suggested', { n: added }), { kind: 'ok' });
                render();
              } }),
              lastRun ? basic.button({ label: t('rules.report'), title: t('tip.rules.report'), icon: 'file-text', onClick: exportReport }) : null),
            rules.length ? h('table', { class: 'dm-columns-table' },
              h('thead', null, h('tr', null, h('th', { text: t('rules.rule') }), h('th', { text: t('rules.result') }), h('th', { text: t('rules.failures') }), h('th'))),
              h('tbody', null, rules.map((r) => {
                const res = lastRun && lastRun.results.find((x) => x.rule.id === r.id);
                return h('tr', null,
                  h('td', null, h('strong', { text: rulesMod.describe(r, read), title: codeNames(r) }), h('div', { class: 'dm-help', text: t('rules.type.' + r.type) })),
                  h('td', null, res ? (res.error ? h('span', { class: 'dm-error dm-small', text: res.error }) : h('span', { class: res.ok ? 'dm-ok dm-small' : 'dm-warn dm-small', text: res.ok ? t('rules.ok') : t('rules.broken') })) : h('span', { class: 'dm-faint dm-small', text: t('rules.notrun') })),
                  h('td', { class: 'dm-num', text: res && res.failures !== null ? i18n.formatNumber(res.failures) + (res.failures ? ` (${i18n.formatNumber(res.share * 100, { maximumFractionDigits: 1 })} %)` : '') : '' }),
                  h('td', null, h('div', { class: 'dm-row' },
                    res && res.failures ? basic.button({ title: t('tip.rules.failing'), label: t('rules.failing.rows'), size: 'sm', onClick: async () => { const meta = await rulesMod.failingRows(ctx.datasetId, r); overlays.toast.show(t('rules.failing.created', { name: meta.name }), { kind: 'ok' }); if (ctx.onDerived) ctx.onDerived(meta); closeDialog(body); } }) : null,
                    basic.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, 'data-rule-delete': r.id, onClick: async () => {
                      const at = rules.findIndex((x) => x.id === r.id); rules = await rulesMod.remove(ctx.datasetId, r.id); lastRun = null; render();
                      overlays.toast.show(t('rules.removed', { rule: rulesMod.describe(r, read) }), { kind: 'ok', timeout: 9000, action: { label: t('common.undo'), onClick: async () => { rules = await rulesMod.putBack(ctx.datasetId, r, at); lastRun = null; render(); } } });
                    } }))));
              }))) : h('p', { class: 'dm-help', text: t('rules.none') }),
            h('h4', { text: t('rules.add') }), ruleForm());
        };
        render();
        return dlg;
      }

      /** A version in the units of its kind. Versions from before 2.19 only know their rows. */
      function versionHolds(v) {
        return v.facts ? D.require('data/kinds').summary(v.facts) : t('common.rows', { n: i18n.formatNumber(v.rowCount || 0) });
      }
      /** Which of the kind's own things came and went. */
      function ownDiff(item) {
        const list = (names, more) => (names.length ? names.join(', ') + (more ? ' ' + t('versions.own.more', { n: i18n.formatNumber(more) }) : '') : '–');
        return h('div', null,
          h('h4', { text: t(item.label) }),
          h('p', { text: t('versions.own.counts', { then: i18n.formatNumber(item.then), now: i18n.formatNumber(item.now) }) }),
          h('p', { text: t('versions.own.added', { list: list(item.added, item.moreAdded) }) }),
          h('p', { text: t('versions.own.removed', { list: list(item.removed, item.moreRemoved) }) }));
      }
      /** How many steps wait in a model's Ändringar, not approved (data/model-drafts): they lie on the file as it is now (G564). @param {string} id */
      async function waitingSteps(id) {
        const meta = await datasets.get(id); if (!meta || meta.kind !== 'model' || !D.has('data/model-drafts')) return 0;
        return D.require('data/model-drafts').count(id).catch(() => 0);
      }
      async function versionsDialog(ctx) {
        const body = h('div', { class: 'dm-stack' });
        // A kind with a history of its own takes no copies of the whole file; those another way made (a bundle received) can be put back.
        const own = !!D.require('data/kinds').of(await datasets.get(ctx.datasetId)).ownHistory;
        const render = async () => {
          const versions = await datasets.lookVersions(ctx.datasetId);
          replace(body,
            own ? h('p', { class: 'dm-help', text: t('versions.own.history') }) : h('div', { class: 'dm-row' }, basic.button({ label: t('versions.create'), icon: 'plus', variant: 'primary', onClick: async () => { const label = await overlays.dialog.prompt(t('versions.label'), { title: t('versions.create'), value: t('versions.default.label', { n: versions.length + 1 }) }); if (label === null) return; await datasets.snapshot(ctx.datasetId, label); overlays.toast.show(t('versions.created', { label }), { kind: 'ok' }); render(); } })),
            versions.length ? h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { text: t('versions.label') }), h('th', { text: t('common.created') }), h('th', { text: t('versions.holds') }), h('th', { text: t('common.size') }), h('th'))),
              h('tbody', null, versions.slice().reverse().map((v) => h('tr', { 'data-version': String(v.n), 'aria-current': v.n === ctx.version ? 'true' : null }, h('td', { text: v.label }), h('td', { text: i18n.formatDateTime(v.ts) }), h('td', { text: versionHolds(v) }), h('td', { text: i18n.formatBytes(v.byteSize || 0) }),
                h('td', null, h('div', { class: 'dm-row' },
                  basic.button({ label: t('versions.compare'), size: 'sm', onClick: async () => { const cmp = await datasets.compareVersion(ctx.datasetId, v.n); overlays.dialog.open({ title: t('versions.compare'), body: h('div', { class: 'dm-prose' }, cmp.own.map(ownDiff), cmp.own.length ? null : h('p', { text: t('versions.compare.rows', { then: i18n.formatNumber(cmp.rowsThen), now: i18n.formatNumber(cmp.rowsNow) }) }), h('p', { text: t('versions.compare.added', { list: cmp.added.join(', ') || '–' }) }), h('p', { text: t('versions.compare.removed', { list: cmp.removed.join(', ') || '–' }) }), h('p', { text: t('versions.compare.retyped', { list: cmp.retyped.map((r) => `${r.name}: ${r.from} → ${r.to}`).join(', ') || '–' }) })) }); } }),
                  basic.button({ title: t('tip.versions.restore'), label: t('versions.restore'), size: 'sm', onClick: async () => { const steps = await waitingSteps(ctx.datasetId); if (await overlays.dialog.confirm(t('versions.restore.confirm', { label: v.label }) + (steps ? ' ' + t('versions.restore.steps', { n: steps }) : ''))) { await datasets.restoreVersion(ctx.datasetId, v.n); overlays.toast.show(t('versions.restored', { label: v.label }), { kind: 'ok' }); if (ctx.onApplied) ctx.onApplied({}, t('versions.restored', { label: v.label })); closeDialog(body); } } }),
                  basic.button({ label: t('common.delete'), size: 'sm', variant: 'ghost', icon: 'trash-2', 'icon-only': true, onClick: async () => { if (!(await overlays.dialog.confirm(t('versions.delete.confirm', { label: v.label }), { okLabel: t('common.delete'), danger: true }))) return; await datasets.deleteVersion(ctx.datasetId, v.n); render(); } })))))))
              : own ? null : h('p', { class: 'dm-help', text: t('versions.empty') }));
        };
        await render();
        // Opened at one version (the dataset tree, P-1140): its row is marked and in sight.
        if (ctx.version) requestAnimationFrame(() => { const row = body.querySelector('tr[aria-current="true"]'); if (row) row.scrollIntoView({ block: 'nearest' }); });
        return overlays.dialog.open({ title: t('bearbeta.versions'), help: 'bearbeta#recept-och-versioner', body, size: 'lg', actions: [{ label: t('common.close'), value: true }] });
      }

      async function recipeDialog(ctx) {
        const steps = await recipes.steps(ctx.datasetId);
        const list = steps.length ? h('ol', { class: 'dm-recipe-steps' }, steps.map((s) => h('li', null, h('span', { text: s.description }), h('span', { class: 'dm-help', text: ' · ' + i18n.formatDateTime(s.ts) })))) : h('p', { class: 'dm-help', text: t('recipe.empty') });
        // The steps go with datasets of the same kind: a table's on tables, a model's on models.
        const kept = await datasets.list(); const kindOf = (d) => (d && d.kind) || 'table'; const mine = kindOf(kept.find((d) => d.id === ctx.datasetId));
        const others = kept.filter((d) => d.id !== ctx.datasetId && kindOf(d) === mine);
        const target = /** @type {any} */ (h('dm-select', { label: t('recipe.replay.target') }));
        target.options = others.map((d) => ({ value: d.id, label: d.name }));
        /** The text goes to the clipboard in the click itself, also while it is being written (P-585). @param {Promise<string>} text */
        const copy = async (text) => {
          try { await files.copyText(text); overlays.toast.show(t('common.copied'), { kind: 'ok' }); } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        };
        // Steps on single rows point at rows of this dataset, so they stay behind unless the person says otherwise.
        const own = steps.filter(recipes.onOneRow).length;
        const rowSwitch = own && others.length ? /** @type {any} */ (h('dm-switch', { label: t('recipe.rows.with', { n: own }), 'data-recipe-rows': '' })) : null;
        /** Runs steps on a dataset and says what became of them; from a file they run on the one shown. */
        async function replay(id, all, here) {
          const run = rowSwitch && rowSwitch.checked && !here ? all : all.filter((s) => !recipes.onOneRow(s));
          const left = all.length - run.length;
          const res = await recipes.replay(id, run);
          const failed = res.filter((r) => !r.ok);
          const said = failed.length ? t('recipe.replay.partial', { done: res.length - failed.length, total: run.length, error: failed[0].error }) : t('recipe.replay.done', { n: res.length });
          const go = here || !ctx.onDerived ? null : { label: t('recipe.replay.open'), onClick: async () => { closeDialog(body); ctx.onDerived(await datasets.get(id)); } };
          overlays.toast.show([said, left ? t('recipe.rows.left', { n: left }) : ''].filter(Boolean).join(' '), Object.assign({ kind: failed.length ? 'warn' : 'ok', timeout: 8000 }, go ? { action: go } : {}));
          if (!here) return;
          if (ctx.onApplied) ctx.onApplied({}, t('recipe.import'));
          closeDialog(body);
        }
        const body = h('div', { class: 'dm-stack' },
          list,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.recipe.r'), label: t('recipe.copy.r'), icon: 'copy', disabled: !steps.length, onClick: () => copy(recipes.toR(ctx.datasetId)) }),
            basic.button({ title: t('tip.recipe.sql'), label: t('recipe.copy.sql'), icon: 'copy', disabled: !steps.length, onClick: () => copy(recipes.toSQL(ctx.datasetId)) }),
            basic.button({ label: t('recipe.download'), title: t('tip.recipe.download'), icon: 'download', disabled: !steps.length, onClick: async () => { const meta = await datasets.get(ctx.datasetId); files.download(new Blob([recipes.exportJson(steps, meta ? meta.name : '')], { type: 'application/json' }), files.safeName(t('recipe.file', { name: meta ? meta.name : D.inline(t('recipe.default.name')) }), 'recipe.json')); } })),
          rowSwitch,
          others.length && steps.length ? h('div', { class: 'dm-row-end' }, target, basic.button({ title: t('tip.recipe.run'), label: t('recipe.replay'), icon: 'play', 'data-recipe-replay': '', onClick: () => replay(target.value, steps) })) : null,
          h('div', { class: 'dm-row' }, basic.button({ label: t('recipe.import'), title: t('tip.recipe.import'), icon: 'upload', onClick: async () => {
            const [file] = await files.pick({ accept: '.json' });
            if (!file) return;
            try {
              let data; try { data = JSON.parse((await file.text()).replace(/^\ufeff/, '')); } catch (_err) { throw new Error(t('import.err.json')); }
              if (!data || !Array.isArray(data.steps)) throw new Error(t('recipe.err.file'));
              await replay(ctx.datasetId, data.steps, true);
            } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          } })));
        return overlays.dialog.open({ title: t('bearbeta.recipe'), help: 'bearbeta#recept-och-versioner', body, size: 'lg', actions: [{ label: t('common.close'), value: true }] });
      }

      async function clustersDialog(ctx, presetColumn) {
        const textCols = ctx.columns.filter((c) => c.type === 'text');
        if (!textCols.length) { overlays.toast.show(t('clusters.no.text'), { kind: 'warn' }); return null; }
        const sel = /** @type {any} */ (h('dm-select', { label: t('param.column') }));
        sel.options = textCols.map((c) => ({ value: c.name, label: nameOf(ctx, c) }));
        sel.value = presetColumn && textCols.some((c) => c.name === presetColumn) ? presetColumn : textCols[0].name;
        const list = h('div', { class: 'dm-stack' });
        let groups = [];
        const load = async () => {
          replace(list, h('p', { class: 'dm-help', text: t('common.loading') }));
          groups = await derive.clusters(ctx.datasetId, sel.value);
          if (!groups.length) { replace(list, h('p', { class: 'dm-help', text: t('clusters.none') })); return; }
          replace(list, groups.map((g, gi) => {
            const input = /** @type {any} */ (h('dm-input', { 'aria-label': t('clusters.target') }));
            input.value = g.suggested; g.target = g.suggested; g.merge = true;
            input.addEventListener('input', () => { g.target = input.value; });
            const sw = /** @type {any} */ (h('dm-switch', { label: t('clusters.merge') })); sw.checked = true; sw.addEventListener('change', () => { g.merge = sw.checked; });
            return h('div', { class: 'dm-card dm-stack-sm' },
              h('div', { class: 'dm-row' }, h('strong', { text: t('clusters.group', { n: gi + 1, total: i18n.formatNumber(g.total) }) }), sw),
              h('ul', { class: 'dm-top-values' }, g.values.map((v) => h('li', null, h('span', { text: JSON.stringify(v.value) }), h('span', { class: 'dm-muted dm-num', text: i18n.formatNumber(v.count) })))),
              h('div', { class: 'dm-row' }, h('span', { class: 'dm-small', text: t('clusters.target') }), input));
          }));
        };
        sel.addEventListener('change', load);
        // Without a column of the person's own it opens on the first one that has variants.
        if (!presetColumn) for (const c of textCols) if ((await derive.clusters(ctx.datasetId, c.name)).length) { sel.value = c.name; break; }
        await load();
        const body = h('div', { class: 'dm-stack' }, await opDialog.wholeNote(ctx), h('p', { class: 'dm-help', text: t('clusters.help') }), sel, list);
        const ok = await overlays.dialog.open({ title: t('op.clusters'), help: 'bearbeta', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('op.apply'), variant: 'primary', value: true }] });
        if (ok !== true) return null;
        let changed = 0; const merges = groups.filter((g) => g.merge && g.target).flatMap((g) => g.values.filter((v) => v.value !== g.target).map((v) => ({ column: sel.value, from: v.value, to: g.target })));
        // One press of Ångra takes the whole merge back, also when it is pressed before all of it is done.
        if (merges.length) await recipes.together(ctx.datasetId, t('op.clusters'), async () => { for (const params of merges) changed += (await recipes.apply(ctx.datasetId, 'replace_value', params, { noUndo: true })).rows || 0; });
        overlays.toast.show(t('clusters.done', { n: i18n.formatNumber(changed) }), { kind: 'ok' });
        if (ctx.onApplied) ctx.onApplied({ rows: changed }, t('op.clusters'));
        return { rows: changed };
      }

      /**
       * A dialog that makes a table. It stays open with what was chosen, and says what was wrong, until the table is made or it is
       * closed. `make` answers with the new dataset, `lacks` with what is missing before that is tried.
       * @param {any} ctx @param {{title: string, body: HTMLElement, make: () => Promise<any>, lacks?: () => string}} o
       */
      async function makeDialog(ctx, o) {
        const problem = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-derive-error': '' }); problem.hidden = true;
        const say = (text) => { problem.textContent = text; problem.hidden = !text; };
        let meta = null; let busy = false;
        const check = async () => {
          if (busy) return false;
          const lacks = o.lacks ? o.lacks() : '';
          say(lacks);
          if (lacks) return false;
          busy = true;
          try { meta = await o.make(); return true; } catch (err) { say(String((err && err.message) || err)); return false; } finally { busy = false; }
        };
        const whole = await opDialog.wholeNote(ctx); if (whole) o.body.prepend(whole);
        o.body.append(problem);
        await overlays.dialog.open({ title: o.title, help: 'bearbeta', body: o.body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('derive.create'), variant: 'primary', value: true, check }] });
        if (!meta) return null;
        overlays.toast.show(t('derive.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) }) + (meta.unmatched ? ' ' + t('derive.unmatched', { n: i18n.formatNumber(meta.unmatched) }) : ''), { kind: meta.unmatched ? 'warn' : 'ok', timeout: meta.unmatched ? 8000 : undefined });
        if (ctx.onDerived) ctx.onDerived(meta);
        return meta;
      }

      async function aggregateDialog(ctx) {
        const cols = ctx.columns;
        const groupSet = new Set();
        const groupBoxes = cols.map((c) => { const sw = /** @type {any} */ (h('dm-switch', { label: nameOf(ctx, c) })); sw.addEventListener('change', () => { if (sw.checked) groupSet.add(c.name); else groupSet.delete(c.name); }); return sw; });
        const aggRows = [];
        const aggList = h('div', { class: 'dm-stack-sm' });
        const addAgg = () => {
          const colSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('param.column') })); colSel.options = [{ value: '', label: t('aggregate.all.rows') }].concat(cols.map((c) => ({ value: c.name, label: nameOf(ctx, c) })));
          const fnSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('aggregate.fn') })); fnSel.options = derive.AGG_FUNCTIONS.map((f) => ({ value: f, label: t('agg.' + f) })); fnSel.value = 'count';
          const alias = /** @type {any} */ (h('dm-input', { placeholder: t('aggregate.alias'), 'aria-label': t('aggregate.alias') }));
          const row = h('div', { class: 'dm-row' }, fnSel, colSel, alias, basic.button({ label: t('common.delete'), icon: 'x', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => { aggList.removeChild(row); aggRows.splice(aggRows.indexOf(entry), 1); } }));
          const entry = { colSel, fnSel, alias }; aggRows.push(entry); aggList.appendChild(row);
        };
        addAgg();
        const name = /** @type {any} */ (h('dm-input', { label: t('derive.name'), value: await derive.freeName(t('aggregate.default.name')) }));
        const body = h('div', { class: 'dm-stack' },
          h('p', { class: 'dm-help', text: t('aggregate.help') }),
          h('div', { class: 'dm-stack-sm' }, h('span', { class: 'dm-label', text: t('aggregate.groupby') }), h('div', { class: 'dm-columns-pick' }, groupBoxes)),
          h('div', { class: 'dm-stack-sm' }, h('span', { class: 'dm-label', text: t('aggregate.aggregations') }), aggList, h('div', null, basic.button({ title: t('tip.aggregate.add'), label: t('aggregate.add'), icon: 'plus', size: 'sm', onClick: addAgg }))),
          name);
        const lacks = () => { const e = aggRows.find((x) => x.fnSel.value !== 'count' && !x.colSel.value); return e ? t('derive.err.agg.column', { fn: t('agg.' + e.fnSel.value) }) : ''; };
        return makeDialog(ctx, { title: t('op.aggregate'), body, lacks, make: () => derive.aggregate(ctx.datasetId, { groupBy: cols.map((c) => c.name).filter((n) => groupSet.has(n)), aggregations: aggRows.map((e) => ({ column: e.colSel.value || undefined, fn: e.fnSel.value, as: e.alias.value.trim() || undefined })), name: name.value.trim() }) });
      }

      /** The other datasets to take rows from: the tables first, the others by what they are, since their rows are elements, nodes or pages. */
      async function otherRows(ctx) {
        const others = (await datasets.list()).filter((d) => d.id !== ctx.datasetId); const table = (d) => (d.kind || 'table') === 'table';
        return others.filter(table).concat(others.filter((d) => !table(d))).map((d) => ({ id: d.id, kind: d.kind, rowCount: d.rowCount, name: table(d) ? d.name : `${d.name} (${t('datasets.kind.' + d.kind)})` }));
      }

      async function joinDialog(ctx) {
        const others = await otherRows(ctx);
        if (!others.length) { overlays.toast.show(t('join.no.other'), { kind: 'warn' }); return null; }
        const otherSel = /** @type {any} */ (h('dm-select', { label: t('join.other') }));
        otherSel.options = others.map((d) => ({ value: d.id, label: d.name }));
        otherSel.value = others[0].id; // dm-select has no value before it is connected unless set explicitly
        // The first pair has its labels in view; those added stand under it, without.
        /** @type {Array<{left: any, right: any, chosen: boolean}>} */
        const pairs = []; let rightCols = /** @type {string[]} */ ([]); /** @type {Map<string, string>} */ let rightRead = new Map();
        const list = h('div', { class: 'dm-stack-sm', 'data-join-keys': '' });
        const fillRight = (pair) => { pair.right.options = rightCols.map((c) => ({ value: c, label: rightRead.get(c) || c })); pair.right.value = sameIn(rightCols, pair.left.value) || rightCols[0] || ''; };
        const sameIn = (names, n) => names.find((x) => x.toLowerCase() === String(n).toLowerCase());
        const addPair = () => {
          const first = !pairs.length; const as = first ? 'label' : 'aria-label';
          const left = /** @type {any} */ (h('dm-select', { [as]: t('join.left.key') })); left.options = ctx.columns.map((c) => ({ value: c.name, label: nameOf(ctx, c) }));
          const right = /** @type {any} */ (h('dm-select', { [as]: t('join.right.key') }));
          // What is proposed next is a column of the same name in both, not yet used.
          const free = ctx.columns.map((c) => c.name).filter((n) => !pairs.some((p) => p.left.value === n));
          left.value = free.find((n) => sameIn(rightCols, n)) || free[0] || ctx.columns[0].name;
          const pair = { left, right, chosen: false }; pairs.push(pair); fillRight(pair);
          left.addEventListener('change', () => { pair.chosen = true; fillRight(pair); });
          const row = first ? h('div', { class: 'dm-form-grid' }, left, right)
            : h('div', { class: 'dm-row', 'data-join-pair': '' }, left, right, basic.button({ label: t('join.key.remove'), icon: 'x', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => { row.remove(); pairs.splice(pairs.indexOf(pair), 1); } }));
          list.append(row);
        };
        const typeSel = /** @type {any} */ (h('dm-select', { label: t('join.type'), title: t('join.type.tip') })); typeSel.options = [{ value: 'left', label: t('join.type.left') }, { value: 'inner', label: t('join.type.inner') }];
        const name = /** @type {any} */ (h('dm-input', { label: t('derive.name'), value: await derive.freeName(t('join.default.name')) }));
        const readRight = async () => { const id = otherSel.value; const all = await datasets.columns(id); if (id !== otherSel.value) return;
          const cols = rightCols = all.map((c) => c.name); rightRead = new Map(all.map((c) => [c.name, colNames.labelOf(c, others.find((d) => d.id === id))]));
          // The first key follows the table chosen, until the person has chosen one: a column both have.
          if (pairs[0] && !pairs[0].chosen) { const shared = ctx.columns.find((c) => sameIn(cols, c.name)); if (shared) pairs[0].left.value = shared.name; }
          pairs.forEach(fillRight); };
        otherSel.addEventListener('change', readRight);
        await readRight();
        addPair();
        const body = h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('join.help') }), h('div', { class: 'dm-form-grid' }, otherSel, typeSel), list,
          h('div', null, basic.button({ label: t('join.key.add'), icon: 'plus', size: 'sm', title: t('join.key.add.tip'), 'data-join-add': '', onClick: addPair })), name);
        return makeDialog(ctx, { title: t('op.join'), body, make: () => derive.join(ctx.datasetId, otherSel.value, { keys: pairs.map((p) => /** @type {[string, string]} */ ([p.left.value, p.right.value])), type: typeSel.value, name: name.value.trim() }) });
      }

      async function appendDialog(ctx) {
        const others = await otherRows(ctx);
        if (!others.length) { overlays.toast.show(t('join.no.other'), { kind: 'warn' }); return null; }
        const chosen = new Set();
        const boxes = others.map((d) => { const sw = /** @type {any} */ (h('dm-switch', { label: `${d.name} (${t('common.rows', { n: i18n.formatNumber(d.rowCount || 0) })})` })); sw.addEventListener('change', () => { if (sw.checked) chosen.add(d.id); else chosen.delete(d.id); }); return sw; });
        const name = /** @type {any} */ (h('dm-input', { label: t('derive.name'), value: await derive.freeName(t('append.default.name')) }));
        const body = h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('append.help') }), h('div', { class: 'dm-columns-pick' }, boxes), name);
        return makeDialog(ctx, { title: t('op.append'), body, lacks: () => (chosen.size ? '' : t('append.none')), make: () => derive.append([ctx.datasetId].concat(others.map((d) => d.id).filter((id) => chosen.has(id))), name.value.trim()) });
      }

      return { palette, run, profileDialog, rulesDialog, versionsDialog, recipeDialog, clustersDialog, aggregateDialog, joinDialog, appendDialog, reorderDialog, GROUPS, shownGroups };
    });
})();
