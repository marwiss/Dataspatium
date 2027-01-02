// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dialog that turns an operation's parameter schema into a form, previews the effect when the
 * operation supports it, and applies it as a recipe step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/op-dialog', ['ui/base', 'ui/overlays', 'ui/basic', 'data/operations', 'data/recipes', 'data/types', 'data/column-names'], (base, overlays, basic, ops, recipes, types, colNames) => {
    const { h, t, i18n, replace } = base;
    /** The steps whose preview counts the rows they take away. */
    const REMOVES = new Set(['delete_rows', 'remove_duplicates', 'remove_empty', 'keep_top', 'sample_rows']);
    const TEXT_ONLY_OPS = new Set(['replace_text', 'trim', 'change_case', 'fix_encoding', 'clean_chars']);

    /** The label of a select option: the operation's own text first, then the shared ones. */
    function optionLabel(param, value, opId) {
      const own = opId ? `op.${opId}.${param.name}.${value}` : '';
      if (own && i18n.has(own)) return t(own);
      if (param.name === 'type') return t('type.' + value);
      const key = `opt.${param.name}.${value}`;
      return i18n.has(key) ? t(key) : (i18n.has('opt.' + value) ? t('opt.' + value) : String(value));
    }
    function paramLabel(opId, param) {
      const specific = `op.${opId}.${param.name}`;
      return i18n.has(specific) ? t(specific) : (i18n.has('param.' + param.name) ? t('param.' + param.name) : param.name);
    }

    const RESERVED = /^(and|as|between|by|case|default|delete|desc|asc|else|end|from|group|in|index|is|join|like|limit|not|null|on|or|order|select|set|table|then|to|union|update|values|when|where)$/i;
    /** A column's name as an SQL expression takes it: in quotation marks when it holds a space, brackets or the like. @param {string} name */
    const sqlName = (name) => (/^[A-Za-z_\u00c0-\u024f][\w\u00c0-\u024f]*$/.test(name) && !RESERVED.test(name) ? name : '"' + name.replace(/"/g, '""') + '"');
    /** The table's columns as buttons that write their name where the expression is being written. */
    function columnChips(input, columns, changed) {
      const put = (name) => {
        const ta = /** @type {HTMLTextAreaElement|null} */ (input.querySelector('textarea'));
        const text = String(input.value || ''); const from = ta ? ta.selectionStart : text.length; const to = ta ? ta.selectionEnd : text.length;
        const said = sqlName(name);
        input.value = text.slice(0, from) + said + text.slice(to);
        changed(input.value);
        if (ta) { ta.focus(); ta.setSelectionRange(from + said.length, from + said.length); }
      };
      return h('div', { class: 'dm-chips', role: 'group', 'aria-label': t('op.columns.insert'), 'data-op-columns': '' }, h('span', { class: 'dm-help', text: t('op.columns.insert') }),
        columns.map((c) => h('button', { type: 'button', class: 'dm-chip', 'data-op-column': c.name, text: sqlName(c.name), onclick: () => put(c.name) })));
    }
    /** An error in words the person can act on where the engine's says that a column is missing. @param {any} err */
    function wordsOf(err) {
      const text = String((err && err.message) || err); const m = /no such column: (.+?)\s*$/i.exec(text);
      if (m) return t('op.err.column', { name: m[1] });
      const near = /near "([^]*)": syntax error/i.exec(text);
      if (near) return t('op.err.syntax', { near: near[1] });
      return /incomplete input/i.test(text) ? t('op.err.incomplete') : text;
    }

    /**
     * That an action or the rules cover every row, also those a filter or a list hides from the table (P-2411, P-2452), or null when
     * nothing is hidden. @param {{datasetId: string, narrowed?: boolean}} of
     */
    async function wholeNote(of) {
      return of.narrowed ? h('p', { class: 'dm-help', role: 'note', 'data-whole': '', text: t('op.whole', { n: i18n.formatNumber(await D.require('data/datasets').count(of.datasetId, {})) }) }) : null;
    }

    /**
     * @param {{datasetId: string, kind?: string, opId: string, preset?: Record<string, any>, columns: any[], onApplied?: (result: any) => void, title?: string, error?: string, narrowed?: boolean}} options narrowed: the table shows some of the rows only
     */
    async function open(options) {
      const op = ops.get(options.opId);
      const columns = options.columns;
      const values = Object.assign({}, options.preset || {});
      for (const p of op.params) if (values[p.name] === undefined && p.default !== undefined) values[p.name] = p.default;
      const fields = [];
      /** The field of each parameter, for what is missing in it. @type {Record<string, any>} */
      const fieldOf = {};
      const previewEl = h('div', { class: 'dm-op-preview dm-help' });
      let previewTimer = 0; let previewed = 0;
      // Fields an operation can fill from the chosen column (op.defaults), until the user edits them.
      const inputs = {}; const touched = new Set();
      function applyDefaults() {
        if (!op.defaults) return;
        const found = op.defaults({ column: (n) => columns.find((c) => c.name === n) || null }, values) || {};
        for (const [k, v] of Object.entries(found)) if (inputs[k] && !touched.has(k) && !(options.preset && options.preset[k])) { inputs[k].value = v; values[k] = v; }
      }

      /** A column as it is read in the choices (P-1337); where its name is what is changed, the name itself. */
      const readable = (c) => (op.id === 'rename_column' ? c.name : colNames.labelOf(c, { kind: options.kind }));
      const freeName = (name) => { const taken = new Set(columns.map((c) => c.name.toLowerCase())); let n = name; for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${name}_${k}`; return n; };
      const textOnly = TEXT_ONLY_OPS.has(op.id);
      for (const p of op.params) {
        const at = fields.length;
        if (p.type === 'column') {
          const sel = /** @type {any} */ (h('dm-select', { label: paramLabel(op.id, p) }));
          // Parameters may restrict the column types (kinds) and suggest a default by name (prefer, a RegExp).
          const wanted = p.kinds ? columns.filter((c) => p.kinds.includes(c.type)) : (textOnly ? columns.filter((c) => c.type === 'text') : columns);
          // `labelled`: columns that have value labels come first, so the default is one the operation can use.
          const list = (wanted.length ? wanted : columns).slice().sort((a, b) => (p.labelled ? (b.valueLabels ? 1 : 0) - (a.valueLabels ? 1 : 0) : 0));
          // An optional column (for example "per group") starts empty.
          sel.options = (p.optional ? [{ value: '', label: t('op.column.none') }] : []).concat(list.map((c) => ({ value: c.name, label: `${readable(c)} (${t('type.' + c.type)})` })));
          // A number to count with is seldom the code, the id or the year.
          const isDate = (c) => c.type === 'date' || c.type === 'datetime';
          const dated = p.kinds && p.kinds.includes('date') ? list.filter(isDate) : [];
          const preferred = dated.length ? (p.prefer && dated.find((c) => p.prefer.test(c.name))) || dated[0] : p.prefer ? list.find((c) => p.prefer.test(c.name)) : p.kinds && p.kinds.includes('number') ? types.valueColumn(list) : null;
          sel.value = values[p.name] !== undefined ? values[p.name] : p.optional ? '' : ((preferred && preferred.name) || (list[0] && list[0].name));
          values[p.name] = sel.value; let chosen = !!sel.value;
          sel.addEventListener('change', () => { chosen = true; values[p.name] = sel.value; applyDefaults(); schedulePreview(); });
          // `suggest`: what the action finds in the table for an optional column, until the person has chosen.
          if (p.suggest && !chosen) p.suggest(options.datasetId, list).then((/** @type {string} */ name) => { if (name && !chosen) { sel.value = name; values[p.name] = name; schedulePreview(); } }).catch((/** @type {any} */ err) => D.log('op-dialog', err));
          fields.push(sel); if (p.hint) fields.push(h('p', { class: 'dm-help dm-small', 'data-op-hint': p.name, text: t(p.hint) }));
        } else if (p.type === 'columns') {
          const chosen = new Set(values[p.name] || []);
          // Only the columns the operation can use, so that none is chosen that it would leave out (kinds).
          const offered = p.kinds ? columns.filter((c) => p.kinds.includes(c.type)) : columns;
          const boxes = offered.map((c) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: `${readable(c)} (${t('type.' + c.type)})` }));
            const disabled = textOnly && c.type !== 'text';
            if (disabled) sw.setAttribute('disabled', '');
            sw.checked = chosen.has(c.name) && !disabled;
            sw.addEventListener('change', () => { if (sw.checked) chosen.add(c.name); else chosen.delete(c.name); values[p.name] = columns.map((x) => x.name).filter((n) => chosen.has(n)); schedulePreview(); });
            return sw;
          });
          values[p.name] = columns.map((x) => x.name).filter((n) => chosen.has(n) && !(textOnly && columns.find((c) => c.name === n).type !== 'text'));
          fields.push(h('div', { class: 'dm-stack-sm' }, h('span', { class: 'dm-label', text: paramLabel(op.id, p) }), boxes.length ? h('div', { class: 'dm-columns-pick' }, boxes) : h('p', { class: 'dm-help', text: t('op.columns.nokind', { types: p.kinds.map((k) => t('type.' + k)).join(', ') }) })));
        } else if (p.type === 'model') {
          // A saved model: the recipe step keeps a copy of it, so it replays without the dataset that fitted it.
          const sel = /** @type {any} */ (h('dm-select', { label: paramLabel(op.id, p) }));
          fields.push(sel);
          D.require('data/models').list().then((all) => {
            sel.options = [{ value: '', label: all.length ? t('predict.pick') : t('predict.none') }].concat(all.map((m) => ({ value: m.id, label: `${m.name} (${m.datasetName})` })));
            sel.value = values[p.name] ? values[p.name].id : '';
            sel.addEventListener('change', () => { const m = all.find((x) => x.id === sel.value); if (m) { const copy = Object.assign({}, m); delete copy.datasetId; delete copy.datasetName; values[p.name] = copy; } else values[p.name] = null; schedulePreview(); });
          });
        } else if (p.type === 'dataset') {
          // Another dataset, by id (a table to read from); `kinds` limits the dataset kinds offered.
          const sel = /** @type {any} */ (h('dm-select', { label: paramLabel(op.id, p) }));
          fields.push(sel);
          D.require('data/datasets').list().then((all) => {
            const list = all.filter((d) => d.id !== options.datasetId && (!p.kinds || p.kinds.includes(d.kind || 'table')));
            sel.options = [{ value: '', label: t('op.dataset.pick') }].concat(list.map((d) => ({ value: d.id, label: d.folder ? `${d.folder}/${d.name}` : d.name })));
            sel.value = values[p.name] || '';
            sel.addEventListener('change', () => { values[p.name] = sel.value; schedulePreview(); });
          });
        } else if (p.type === 'select') {
          const sel = /** @type {any} */ (h('dm-select', { label: paramLabel(op.id, p) }));
          // A choice can be a list of its own, with names that need no translation, such as coordinate systems.
          const choices = typeof p.options === 'function' ? p.options() : p.options;
          sel.options = choices.map((v) => (v && typeof v === 'object' ? v : { value: v, label: optionLabel(p, v, op.id) }));
          sel.value = values[p.name] || (choices[0] && typeof choices[0] === 'object' ? choices[0].value : choices[0]);
          values[p.name] = sel.value;
          sel.addEventListener('change', () => { values[p.name] = sel.value; schedulePreview(); });
          fields.push(sel);
        } else if (p.type === 'switch') {
          const sw = /** @type {any} */ (h('dm-switch', { label: paramLabel(op.id, p) }));
          sw.checked = !!values[p.name];
          sw.addEventListener('change', () => { values[p.name] = sw.checked; schedulePreview(); });
          fields.push(sw);
        } else if (p.type === 'lines') {
          const ta = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '5', label: paramLabel(op.id, p), mono: true, help: i18n.has(`op.${op.id}.${p.name}.help`) ? t(`op.${op.id}.${p.name}.help`) : '' }));
          ta.value = values[p.name] || '';
          ta.addEventListener('input', () => { values[p.name] = ta.value; touched.add(p.name); schedulePreview(); });
          inputs[p.name] = ta;
          fields.push(ta);
        } else if (p.type === 'expression') {
          const help = i18n.has(`op.${op.id}.${p.name}.help`) ? t(`op.${op.id}.${p.name}.help`) : '';
          const ta = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: paramLabel(op.id, p), mono: true, help }));
          ta.value = values[p.name] || '';
          ta.addEventListener('input', () => { values[p.name] = ta.value; schedulePreview(); });
          fields.push(ta, columnChips(ta, columns, (v) => { values[p.name] = v; schedulePreview(); }));
        } else if (p.type === 'code') {
          // A code step: an editor in the parameter's language, starting from the operation's template.
          const editor = /** @type {any} */ (h('dm-code', { language: p.language || 'python', label: paramLabel(op.id, p) }));
          editor.value = values[p.name] || (i18n.has(`op.${op.id}.template`) ? t(`op.${op.id}.template`) : '');
          values[p.name] = editor.value;
          editor.addEventListener('dm-change', () => { values[p.name] = editor.value; });
          inputs[p.name] = editor;
          fields.push(h('div', { class: 'dm-stack-sm' }, i18n.has(`op.${op.id}.${p.name}.help`) ? h('p', { class: 'dm-help', text: t(`op.${op.id}.${p.name}.help`) }) : null, h('div', { class: 'dm-editor-wrap' }, editor)));
        } else if (p.type === 'pattern') {
          // A regular expression: monospace, checked as it is typed.
          const input = /** @type {any} */ (h('dm-input', { label: paramLabel(op.id, p), mono: true, help: t('regex.pattern.help') }));
          input.value = values[p.name] || '';
          input.addEventListener('input', () => {
            values[p.name] = input.value;
            const res = D.require('data/regex-syntax').compile(input.value);
            input.error = input.value && res.error ? t('regex.err.invalid', { message: res.error }) : '';
            schedulePreview();
          });
          fields.push(input);
        } else {
          const input = /** @type {any} */ (h('dm-input', { type: p.type === 'number' ? 'number' : 'text', label: paramLabel(op.id, p), placeholder: i18n.has(`op.${op.id}.${p.name}.placeholder`) ? t(`op.${op.id}.${p.name}.placeholder`) : '' }));
          // The name suggested for a new column is one the table does not have.
          if (p.default !== undefined && /name$/i.test(p.name) && !(options.preset && options.preset[p.name] !== undefined)) values[p.name] = freeName(String(p.default));
          input.value = values[p.name] === undefined || values[p.name] === null ? (p.default !== undefined ? String(p.default) : '') : values[p.name];
          if (p.default !== undefined && (values[p.name] === undefined || values[p.name] === null)) values[p.name] = p.type === 'number' ? Number(p.default) : String(p.default);
          input.addEventListener('input', () => { values[p.name] = p.type === 'number' ? (String(input.value).trim() === '' ? null : Number(input.value)) : input.value; schedulePreview(); });
          fields.push(input);
        }
        fieldOf[p.name] = fields[at];
      }

      const lackingParams = () => op.params.filter((p) => p.required && (values[p.name] === undefined || values[p.name] === null || values[p.name] === '' || (Array.isArray(values[p.name]) && !values[p.name].length)));
      const missing = () => lackingParams().map((p) => paramLabel(op.id, p));
      /** Those that count something and hold a part of one. */
      const broken = () => op.params.filter((p) => p.whole && typeof values[p.name] === 'number' && !Number.isInteger(values[p.name]));
      const wholeText = () => { const list = broken(); return list.length ? t('op.err.whole', { fields: list.map((p) => paramLabel(op.id, p)).join(', ') }) : ''; };
      /** What stops the step: the fields to fill in, or what the step answered. The dialog stays open with it, everything typed left. */
      const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: '', 'data-op-error': '' });
      const say = (text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      function complete() {
        const lacking = lackingParams(); const parts = broken();
        for (const p of op.params) { const el = fieldOf[p.name]; if (el && /^dm-(input|select)$/i.test(el.tagName) && p.type !== 'pattern') el.error = lacking.includes(p) ? t('field.err.required') : parts.includes(p) ? t('field.err.whole') : ''; }
        say(lacking.length ? t('op.missing', { fields: lacking.map((p) => paramLabel(op.id, p)).join(', ') }) : wholeText());
        const stops = lacking.concat(parts); const first = stops.length ? fieldOf[stops[0].name] : null;
        if (first && first.focus) first.focus();
        return !stops.length;
      }
      if (options.error) say(options.error);

      const lastLine = (text) => { const lines = String(text).trim().split('\n'); return lines[lines.length - 1] || String(text); };
      async function runPreview() {
        // A slow answer to what the fields held before is not shown over a later one.
        const mine = ++previewed;
        if (!op.preview) { previewEl.textContent = ''; return; }
        if (missing().length) { previewEl.textContent = t('op.preview.incomplete'); return; }
        if (broken().length) { previewEl.textContent = wholeText(); return; }
        previewEl.textContent = t('common.loading');
        try {
          const res = await recipes.preview(options.datasetId, op.id, values);
          if (mine !== previewed) return;
          // A code step previews the resulting table (its first rows); other operations the rows affected.
          const parts = res.columns
            ? [h('span', { text: t('op.preview.result.rows', { n: i18n.formatNumber(res.rows || 0), c: i18n.formatNumber(res.columns.length) }) })]
            : [h('span', { text: res.names !== undefined ? t('op.preview.names', { n: i18n.formatNumber(res.names) }) : t(REMOVES.has(op.id) ? 'op.preview.gone' : 'op.preview.rows', { n: i18n.formatNumber(res.rows || 0) }) })];
          if (res.samples && res.samples.length) parts.push(h('ul', { class: 'dm-op-samples' }, res.samples.map((s) => h('li', null, h('code', { text: String(s.before) }), ' → ', h('code', { text: String(s.after) })))));
          const cell = (/** @type {any} */ v) => (v === null || v === undefined ? '' : typeof v === 'number' ? i18n.formatNumber(v, { useGrouping: false }) : String(v).length > 60 ? String(v).slice(0, 60) + '…' : String(v));
          if (res.gone) parts.push(h('p', { class: 'dm-help', text: t(res.rows > res.gone.rows.length ? 'op.preview.gone.first' : 'op.preview.gone.all', { n: res.gone.rows.length }) }), h('div', { class: 'dm-table-wrap', 'data-op-gone': '' }, h('table', { class: 'dm-nb-table' },
            h('thead', null, h('tr', null, res.gone.columns.map((c) => { const own = columns.find((x) => x.name === c); return h('th', { text: own ? readable(own) : String(c) }); }))),
            h('tbody', null, res.gone.rows.map((r) => h('tr', null, r.map((v) => h('td', { text: cell(v) }))))))));
          if (res.columns && res.sample) {
            parts.push(h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-nb-table' },
              h('thead', null, h('tr', null, res.columns.map((c) => { const own = columns.find((x) => x.name === c); return h('th', { text: own && !op.manualPreview ? readable(own) : String(c) }); }))),
              h('tbody', null, res.sample.map((r) => h('tr', null, r.map((v, i) => h('td', { text: v === null || v === undefined ? '' : res.types && res.types[i] === 'boolean' ? t(Number(v) ? 'common.yes' : 'common.no') : typeof v === 'number' ? i18n.formatNumber(v) : String(v).length > 60 ? String(v).slice(0, 60) + '…' : String(v) }))))))));
          }
          // A step on a model says what came out in a sentence of its own.
          if (res.note) parts.push(h('p', { class: 'dm-help', text: String(res.note) }));
          replace(previewEl, parts);
        } catch (err) { if (mine === previewed) previewEl.textContent = t('op.preview.error', { message: lastLine(wordsOf(err)) }); }
      }
      // Operations that run code preview on request only (the engines are slow and the code is being typed).
      function schedulePreview() { if (op.manualPreview) return; clearTimeout(previewTimer); previewTimer = setTimeout(runPreview, 300); }

      const body = h('div', { class: 'dm-stack' },
        await wholeNote(options),
        i18n.has(`op.${op.id}.help`) ? h('p', { class: 'dm-help', text: t(`op.${op.id}.help`) }) : null,
        h('div', { class: 'dm-stack' }, fields),
        op.manualPreview && op.preview ? h('div', { class: 'dm-row' }, basic.button({ title: t('tip.op.preview'), label: i18n.has(`op.${op.id}.preview.run`) ? t(`op.${op.id}.preview.run`) : t('op.preview.run', { n: i18n.formatNumber(D.require('data/code-steps').PREVIEW_ROWS) }), icon: 'eye', onClick: runPreview })) : null,
        previewEl, errorEl);
      applyDefaults();
      schedulePreview();
      const choice = await overlays.dialog.open({
        title: options.title || t('op.' + op.id),
        help: 'bearbeta',
        body,
        size: 'lg',
        actions: [{ label: t('common.cancel'), value: false }, { label: t('op.apply'), variant: 'primary', value: true, primary: true, check: complete }],
      });
      if (choice !== true) return null;
      const guard = D.require('data/protected-columns');
      const handle = await D.require('data/datasets').ensureOpen(options.datasetId);
      const guarded = guard.list(handle.meta, handle.columns);
      const hits = guard.touched(op.id, values).filter((c) => guarded.includes(c));
      if (hits.length && !(await overlays.dialog.confirm(t('protected.confirm', { columns: hits.join(', ') }), { danger: true }))) return open(Object.assign({}, options, { preset: values, error: '' }));
      try {
        const result = await recipes.apply(options.datasetId, op.id, values);
        const description = recipes.describe(op.id, values, result);
        overlays.toast.show(description, { kind: 'ok' });
        if (options.onApplied) options.onApplied(result, description);
        return result;
      } catch (err) {
        // The dialog comes back with what was typed and what went wrong in it.
        return open(Object.assign({}, options, { preset: values, error: t('op.failed', { message: wordsOf(err) }) }));
      }
    }

    return { open, wholeNote, paramLabel, optionLabel, TEXT_ONLY_OPS };
  });
})();
