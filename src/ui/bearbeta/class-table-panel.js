// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Klasstabeller under Klass och egenskaper (P-112): the person's own classification table, from a CSV or XLSX file or a table of the
 * workspace (data/class-tables), and a class of it for the elements marked in the model, as set_classification steps of the change
 * set. The app ships no table; what the file says is shown as text and written only when the person adds the step. A table saved here
 * is also a library in Ändra's classification (data/class-library), and what the AI's classes are tried against (ai/class-check).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/class-table-panel', ['ui/base', 'ui/basic', 'platform/files', 'data/datasets', 'data/class-tables', 'data/class-library', 'ai/model-ops', 'ui/bearbeta/class-sources'], (base, basic, files, datasets, tables, library, catalogue, sources) => {
    const { h, t, i18n, replace } = base;
    /** The kinds of file read. */
    const ACCEPT = '.csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods';
    /** The system's facts, in the form's order. */
    const FACTS = ['system', 'edition', 'source', 'uri_system', 'license', 'license_uri'];
    /** How many codes a line about faults names. */
    const NAMED = 5;

    /**
     * The step's arguments for a class of a tree, with the system's facts and, when asked, the classes above it.
     * @param {any} tree @param {any} c @param {boolean} parents
     */
    function classArgs(tree, c, parents) {
      const sys = tree.systems[c.system];
      return { system: sys.name, edition: sys.edition, source: sys.source, dictionary_uri: sys.uri, code: c.code, name: c.name || c.code, uri: c.uri, parents: parents && c.parents.length ? c.parents : null };
    }

    /** @param {{marked: () => Array<number|string>, add: (tool: string, args: any) => any}} options */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-class-table-panel': '' });
      const s = { tables: /** @type {any[]} */ ([]), others: /** @type {any[]} */ ([]), form: /** @type {any} */ (null), busy: false, error: '', note: '',
        table: '', tree: /** @type {any} */ (null), query: '', pick: '', parents: true };

      /** The workspace's tables, read again. */
      async function load() {
        const [list, all] = await Promise.all([tables.list(), datasets.list()]);
        s.tables = list;
        s.others = all.filter((d) => (d.kind || 'table') === 'table' && !d.classTable).map((d) => ({ id: String(d.id), name: String(d.name || d.id) }));
        if (!list.some((x) => x.id === s.table)) await choose(list.length === 1 ? list[0].id : '');
        render();
      }
      /** A table chosen for the marked elements. @param {string} id */
      async function choose(id) {
        s.table = id; s.tree = null; s.pick = ''; s.query = '';
        if (id) { const tree = await library.classesOf(id); if (s.table === id) s.tree = tree; }
      }
      /** Runs what reads or writes, with the error shown. @param {() => Promise<any>} run */
      async function doing(run) {
        s.busy = true; s.error = ''; s.note = ''; render();
        try { await run(); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; render();
      }
      /**
       * A file, a dataset or a saved table into the form. @param {File|string} source @param {string} [sheet] @param {any} [spec] the
       *   columns and facts to start from (a saved table's, or the form's when another sheet is chosen)
       */
      function take(source, sheet, spec) {
        return doing(async () => {
          const file = typeof source === 'string' ? null : source;
          const names = file ? await tables.sheets(file) : [];
          const got = await tables.read(source, { sheet });
          const known = spec && spec.code && got.columns.includes(spec.code) ? spec : null;
          const facts = Object.fromEntries(FACTS.map((k) => [k, (spec && spec[k]) || '']));
          s.form = { source, file, sheets: names, sheet: sheet || names[0] || '', columns: got.columns, rows: got.rows, numeric: got.numeric, spec: Object.assign({}, known || tables.guess(got.columns, got.rows), facts) };
        });
      }
      const save = () => doing(async () => {
        const f = s.form;
        const id = await tables.save({ datasetId: f.file ? '' : f.source, fileName: f.file ? f.file.name : '', columns: f.columns, rows: f.rows, spec: f.spec });
        s.form = null;
        await choose(id);
        await load();
        s.note = t('classtable.saved', { name: (s.tables.find((x) => x.id === id) || {}).name || '' });
      });

      /** What the rows give and what was wrong with them, as lines. @param {any} f */
      function reportLines(f) {
        const key = ['code', 'name', 'parent', 'uri', 'description'].map((k) => f.spec[k]).join('\n');
        if (!f.built || f.builtOf !== key) { f.built = tables.build(f.columns, f.rows, f.spec); f.builtOf = key; }
        const { classes, report } = f.built;
        const n = (v) => i18n.formatNumber(v);
        const some = (list) => list.slice(0, NAMED).join(', ') + (list.length > NAMED ? ' …' : '');
        const depth = (c) => { let d = 1; let x = c; while (x.parent !== null) { x = classes[x.parent - 1]; d++; } return d; };
        const levels = classes.reduce((m, c) => Math.max(m, depth(c)), 0);
        const lines = [h('p', { class: 'dm-small', 'data-class-table-count': String(classes.length), text: t('classtable.count', { n: n(classes.length), levels: n(levels) }) })];
        const fault = (key, text) => lines.push(h('p', { class: 'dm-help dm-xs', 'data-class-table-fault': key, text }));
        if (report.noCode || report.noName) fault('empty', t('classtable.fault.empty', { code: n(report.noCode), name: n(report.noName) }));
        if (report.twice.length) fault('twice', t('classtable.fault.twice', { n: n(report.twice.length), codes: some(report.twice) }));
        if (report.unknown.length) fault('unknown', t('classtable.fault.unknown', { n: n(report.unknown.length), codes: some(report.unknown) }));
        if (report.circular.length) fault('circular', t('classtable.fault.circular', { codes: some(report.circular) }));
        if (f.numeric[f.columns.indexOf(f.spec.code)]) fault('numeric', t('classtable.fault.numeric'));
        return { lines, count: classes.length };
      }
      /** The form: the sheet, which column is which, and the system's facts. */
      function formPart() {
        const f = s.form;
        const column = (key) => basic.select(t('classtable.col.' + key), (key === 'code' || key === 'name' ? [{ value: '', label: '–' }] : [{ value: '', label: t('classtable.col.none') }])
          .concat(key === 'parent' ? [{ value: tables.BY_PREFIX, label: t('classtable.col.prefix') }] : [], f.columns.map((c) => ({ value: c, label: c }))),
        f.spec[key], (v) => { f.spec[key] = v; render(); }, { inline: '', title: t('classtable.col.' + key + '.tip'), 'data-class-table-col': key });
        const fact = (key) => {
          const input = /** @type {any} */ (h('dm-input', { label: t('classtable.fact.' + key), value: f.spec[key], inline: '', title: t('classtable.fact.' + key + '.tip'), 'data-class-table-fact': key }));
          input.addEventListener('input', () => { f.spec[key] = String(input.value || ''); ready(); });
          return input;
        };
        const { lines, count } = reportLines(f);
        const saveBtn = basic.button({ label: t('classtable.save'), icon: 'check', size: 'sm', title: t('classtable.save.tip'), 'data-class-table-save': '', onClick: () => { void save(); } });
        const ready = () => { saveBtn.disabled = s.busy || !count || !f.spec.system.trim(); };
        ready();
        return h('div', { class: 'dm-stack-sm', 'data-class-table-form': '' },
          h('strong', { class: 'dm-small', text: f.file ? f.file.name : (s.others.concat(s.tables).find((x) => x.id === f.source) || {}).name || '' }),
          f.sheets.length > 1 ? basic.select(t('classtable.sheet'), f.sheets.map((x) => ({ value: x, label: x })), f.sheet, (v) => { void take(f.source, v, f.spec); }, { inline: '', 'data-class-table-sheet': '' }) : null,
          h('div', { class: 'dm-model-tool-fields' }, ...['code', 'name', 'parent', 'uri', 'description'].map(column)),
          ...lines,
          h('div', { class: 'dm-model-tool-fields' }, ...FACTS.map(fact)),
          h('p', { class: 'dm-help dm-xs', 'data-class-table-rights': '', text: t('classtable.rights') }),
          h('div', { class: 'dm-row-wrap' }, saveBtn, basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), size: 'sm', variant: 'ghost', 'data-class-table-cancel': '', onClick: () => { s.form = null; render(); } })));
      }
      /** The publisher and the licence of a table's system, with their addresses as links; null when neither is given. @param {any} spec */
      function factsOf(spec) {
        const parts = [spec.source || spec.uri_system ? sources.link(spec.uri_system || '', spec.source || spec.uri_system) : null,
          spec.license || spec.license_uri ? sources.link(spec.license_uri || '', t('classtable.license', { license: String(spec.license || spec.license_uri).slice(0, 80) })) : null].filter(Boolean);
        return parts.length ? h('div', { class: 'dm-row-wrap dm-help dm-xs', 'data-class-table-facts': '' }, parts) : null;
      }
      /** A saved table: its system and classes, with Ändra and Använd inte. @param {any} x */
      function tableLine(x) {
        const icon = (name, key, attr, onClick) => basic.button({ icon: name, size: 'sm', variant: 'ghost', title: t(key, { name: x.name }), 'aria-label': t(key, { name: x.name }), [attr]: x.id, onClick });
        return h('div', { class: 'dm-row', 'data-class-table-item': x.id },
          h('div', { class: 'dm-grow' }, h('div', { class: 'dm-small', text: t('classtable.item', { name: x.name, system: [x.spec.system, x.spec.edition].filter(Boolean).join(' '), n: i18n.formatNumber(x.count) }) }), factsOf(x.spec)),
          icon('pencil', 'classtable.edit.tip', 'data-class-table-edit', () => { void take(x.id, '', x.spec); }),
          icon('x', 'classtable.release.tip', 'data-class-table-release', () => { void doing(async () => { await tables.release(x.id); await load(); }); }));
      }
      /** Klassa de markerade: the table, a search, the class, the classes above it, and the step for the marked elements. */
      function classPart() {
        if (!s.tables.length || s.form) return null;
        const pickTable = s.tables.length > 1 ? basic.select(t('classtable.table'), [{ value: '', label: '–' }].concat(s.tables.map((x) => ({ value: x.id, label: x.name }))), s.table, (v) => { void choose(v).then(render); }, { inline: '', 'data-class-table-pick-table': '' }) : null;
        if (!s.tree) return pickTable;
        const optionsOf = () => { const found = library.search(s.tree, s.query); return { found, list: [{ value: '', label: '–' }].concat(found.matches.map((c) => ({ value: c.id, label: (s.query.trim() ? '' : '  '.repeat(c.depth)) + [c.code, c.name].filter(Boolean).join(' ') }))) }; };
        const words = (found) => (found.total > found.matches.length ? t('element.edit.class.lib.count', { n: i18n.formatNumber(found.matches.length), total: i18n.formatNumber(found.total) }) : found.total ? '' : t('element.edit.class.lib.none'));
        const now = optionsOf();
        const pick = /** @type {any} */ (basic.select(t('element.edit.class.lib.class'), now.list, s.pick, (v) => { s.pick = v; render(); }, { inline: '', 'data-class-table-pick': '' }));
        const count = h('p', { class: 'dm-help dm-xs', 'data-class-table-found': '', text: words(now.found), hidden: words(now.found) ? null : true });
        const query = /** @type {any} */ (h('dm-input', { label: t('element.edit.class.lib.search'), type: 'search', value: s.query, inline: '', title: t('element.edit.class.lib.search.tip'), 'data-class-table-search': '' }));
        query.addEventListener('input', () => { s.query = String(query.value || ''); const next = optionsOf(); pick.options = next.list; const w = words(next.found); count.textContent = w; count.hidden = !w; });
        const c = s.pick ? s.tree.classes.find((x) => x.id === s.pick) : null;
        const along = c && c.parents.length ? /** @type {any} */ (h('dm-switch', { label: t('element.edit.class.lib.parents', { path: c.parents.map((p) => p.code || p.name).join(' › ') }), title: t('element.edit.class.lib.parents.tip'), 'data-class-table-parents': '' })) : null;
        if (along) { along.checked = s.parents; along.addEventListener('change', () => { s.parents = !!along.checked; }); }
        return h('div', { class: 'dm-stack-sm', 'data-class-table-class': '' }, h('div', { class: 'dm-model-tool-fields' }, pickTable, query, pick, along), count,
          c && c.description ? h('p', { class: 'dm-help dm-xs', 'data-class-table-definition': '', text: c.description }) : null,
          basic.button({ label: t('classtable.apply'), icon: 'tag', size: 'sm', disabled: c ? null : true, title: t('classtable.apply.tip'), 'data-class-table-apply': '', onClick: () => apply(c) }));
      }
      /** The class for the elements marked now, in steps of at most the catalogue's max_ids. @param {any} c */
      function apply(c) {
        const ids = options.marked().map((x) => (typeof x === 'string' && x.startsWith('new-') ? x : Number(x)));
        s.error = ''; s.note = '';
        if (!ids.length) { s.error = t('classtable.err.marked'); render(); return; }
        const max = catalogue.LIMITS.max_ids;
        for (let i = 0; i < ids.length && !s.error; i += max) {
          const out = options.add('set_classification', Object.assign({ ids: ids.slice(i, i + max) }, classArgs(s.tree, c, s.parents))) || {};
          if (out.error) s.error = String(out.error);
        }
        if (!s.error) s.note = t('classtable.applied', { n: ids.length, cls: [c.code, c.name].filter(Boolean).join(' ') });
        render();
      }
      function render() {
        const others = [{ value: '', label: '–' }].concat(s.others.map((x) => ({ value: x.id, label: x.name })));
        replace(el,
          h('h4', { text: t('classtable.title'), 'data-tip': t('classtable.open.tip') }),
          ...s.tables.map(tableLine),
          s.form ? formPart() : h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('classtable.file'), icon: 'upload', size: 'sm', variant: 'ghost', disabled: s.busy ? true : null, title: t('classtable.file.tip'), 'data-class-table-file': '', onClick: async () => { const [file] = await files.pick({ accept: ACCEPT }); if (file) void take(file); } }),
            s.others.length ? basic.select(t('classtable.dataset'), others, '', (v) => { if (v) void take(v); }, { inline: '', title: t('classtable.dataset.tip'), 'data-class-table-dataset': '' }) : null),
          classPart(),
          sources.node(),
          s.note ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-class-table-note': '', text: s.note }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-class-table-error': '', text: s.error }) : null);
      }
      render();
      void doing(load);
      return { el, state: s, load, take, save, choose, apply, render };
    }
    return { create, classArgs };
  });
})();
