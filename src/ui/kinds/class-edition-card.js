// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Ny utgåva av klassifikationen* in Kontrollera for an IFC model (P-465, data/class-edition): the person takes one of the
 * model's classification systems and a table of another edition, a saved one or a file of their own, and sees which classes stand,
 * have another name, have moved or are gone, with the elements that carry them. *Byt till utgåvan* writes the classes chosen in one
 * step that can be undone. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/class-edition-card', ['ui/base', 'ui/basic', 'platform/files'], (base, basic, files) => {
    const { h, t, i18n, replace } = base;
    const ACCEPT = '.csv,.tsv,.txt,.xlsx,.xlsm,.xls,.ods';
    const STATE = { name: 'warn', reused: 'error', moved: 'accent', gone: 'error' };
    /** Classes shown at a time. */
    const SHOWN = 50;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    const said = (c) => [c.code, c.name].filter((x, i, l) => x && l.indexOf(x) === i).join(' ');
    const titled = (x) => [x.name, x.edition].filter(Boolean).join(' ');

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui, shell, store } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'class-edition' });
      const s = { busy: '', error: '', note: '', systems: /** @type {any[]|null} */ (null), tables: /** @type {any[]} */ ([]), system: '', table: '', file: /** @type {any} */ (null), edition: '', result: /** @type {any} */ (null), chosen: /** @type {any[]} */ ([]), shown: SHOWN };
      const core = () => D.require('data/class-edition');
      const doing = async (what, fn) => {
        if (s.busy) return;
        s.busy = what; s.error = ''; s.note = ''; draw();
        try { await D.ensure(['ai'], fn); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = ''; draw();
      };
      const systemOf = () => (s.systems || []).find((x) => x.key === s.system);
      /** The tables that can be the edition: those of the system's name first. */
      async function load() {
        s.systems = await core().systems(ds.id); s.tables = await D.require('data/class-tables').list();
        if (!systemOf()) s.system = s.systems.length ? s.systems[0].key : '';
        likely();
      }
      /** The table of the system's name in another edition, when there is just one. */
      function likely() {
        const sys = systemOf(); const same = sys ? s.tables.filter((x) => x.spec.system.toLocaleLowerCase() === sys.name.toLocaleLowerCase()) : [];
        const other = same.filter((x) => (x.spec.edition || '') !== sys.edition);
        s.table = other.length === 1 ? other[0].id : ''; s.result = null;
      }
      async function compare() { s.result = await core().run(ds.id, s.system, s.table); s.chosen = s.result.classes.map((c) => c.to); s.shown = SHOWN; }
      const pickFile = async () => { const [file] = await files.pick({ accept: ACCEPT }); if (file) void takeFile(file); };
      const takeFile = (file) => doing('file', async () => { s.file = await core().readFile(file); s.edition = ''; });
      /** The file becomes a table of the workspace, of the system chosen and the edition typed, and is compared at once. */
      const useFile = () => doing('file', async () => {
        const sys = systemOf(); const f = s.file;
        const id = await D.require('data/class-tables').save({ fileName: f.fileName, columns: f.columns, rows: f.rows, spec: Object.assign({}, f.spec, { system: sys.name, edition: s.edition.trim(), source: sys.source, uri_system: '' }) });
        s.file = null; s.tables = await D.require('data/class-tables').list(); s.table = id;
        await compare();
      });
      const write = () => doing('write', async () => {
        const list = core().steps(s.result, s.chosen); const n = s.chosen.filter(Boolean).length;
        await core().apply(ds.id, list, s.result);
        const name = titled(s.result.edition);
        s.result = null; await load();
        s.note = t('classedition.written', { n, name });
        shell.log(s.note, 'ok');
      });
      const save = () => doing('save', async () => {
        const table = core().tableOf(s.result, s.chosen);
        const meta = await D.require('data/datasets').create({ name: t('classedition.table', { name: ds.name }), columns: table.columns, rows: table.rows, source: { kind: 'derived', from: [ds.id] } });
        ui.toast.show(t('bsddcheck.saved', { name: meta.name }), { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
      });

      function choosePart() {
        if (!s.systems) return null;
        if (!s.systems.length) return h('p', { class: 'dm-help dm-small', 'data-class-edition-none': '', text: t('classedition.none') });
        return h('div', { class: 'dm-stack-sm' },
          h('div', { class: 'dm-row-wrap' },
            basic.select(t('classedition.system'), s.systems.map((x) => ({ value: x.key, label: t('classedition.system.item', { name: titled(x), classes: fmt(x.classes), elements: fmt(x.elements) }) })), s.system, (v) => { s.system = v; likely(); draw(); }, { 'data-class-edition-system': '' }),
            basic.select(t('classedition.edition'), [{ value: '', label: '–' }].concat(s.tables.map((x) => ({ value: x.id, label: x.name }))), s.table, (v) => { s.table = v; s.result = null; draw(); }, { 'data-class-edition-table': '' })),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('classedition.compare'), icon: 'list-checks', size: 'sm', loading: s.busy === 'compare', disabled: s.table ? null : true, title: t('classedition.compare.hint'), 'data-class-edition-compare': '', onClick: () => doing('compare', compare) }),
            ui.button({ label: t('classedition.file'), icon: 'upload', size: 'sm', variant: 'ghost', loading: s.busy === 'file', title: t('classedition.file.hint'), 'data-class-edition-file': '', onClick: pickFile })),
          s.file ? filePart() : null);
      }
      function filePart() {
        const input = /** @type {any} */ (h('dm-input', { label: t('classedition.file.edition'), 'data-class-edition-name': '' })); input.value = s.edition;
        const use = ui.button({ title: t('tip.classedition'), label: t('classedition.file.use'), icon: 'check', size: 'sm', loading: s.busy === 'file', 'data-class-edition-use': '', onClick: useFile });
        use.disabled = !s.edition.trim();
        input.addEventListener('input', () => { s.edition = String(input.value || ''); use.disabled = !s.edition.trim(); });
        return h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-small', 'data-class-edition-read': String(s.file.count), text: t('classedition.file.read', { name: s.file.fileName, n: fmt(s.file.count) }) }), h('div', { class: 'dm-row-wrap' }, input, use));
      }
      function classLine(c, i) {
        const list = c.near.concat(s.chosen[i] && !c.near.includes(s.chosen[i]) ? [s.chosen[i]] : []);
        return h('li', { class: 'dm-row-wrap', 'data-class-edition-class': c.code || c.name, 'data-class-edition-state': c.state },
          h('dm-badge', { text: t('classedition.state.' + c.state), kind: STATE[c.state] || null, 'data-tip': t('classedition.state.' + c.state + '.tip') }),
          h('span', { class: 'dm-small dm-grow', text: t('classedition.class', { cls: said(c), n: c.ids.length }) }),
          basic.select(t('classedition.becomes'), [{ value: '', label: t('classedition.leave') }].concat(list.map((x) => ({ value: x.id, label: said(x) }))), s.chosen[i] ? s.chosen[i].id : '', (v) => { s.chosen[i] = list.find((x) => x.id === v) || null; draw(); }, { inline: '', 'data-class-edition-to': c.code || c.name }));
      }
      function resultPart() {
        const r = s.result; if (!r) return null;
        const odd = r.classes.map((c, i) => [c, i]).filter(([c]) => c.state !== 'ok'); const n = s.chosen.filter(Boolean).length;
        return h('div', { class: 'dm-stack-sm', 'data-class-edition-result': String(odd.length) },
          h('p', { class: 'dm-small', 'data-class-edition-summary': '', text: t('classedition.summary', { all: fmt(r.classes.length), ok: fmt(r.counts.ok), name: fmt(r.counts.name + r.counts.reused), moved: fmt(r.counts.moved), gone: fmt(r.counts.gone) }) }),
          odd.length ? h('ul', { class: 'dm-stack-xs' }, odd.slice(0, s.shown).map(([c, i]) => classLine(c, i))) : h('p', null, h('dm-badge', { kind: 'ok', text: t('classedition.fine') })),
          odd.length > s.shown ? ui.button({ title: t('tip.more'), label: t('classedition.more', { n: fmt(odd.length - s.shown) }), size: 'sm', variant: 'ghost', onClick: () => { s.shown += SHOWN; draw(); } }) : null,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('classedition.write', { n }), icon: 'pencil', size: 'sm', loading: s.busy === 'write', disabled: n ? null : true, title: t('classedition.write.hint'), 'data-class-edition-write': '', onClick: write }),
            ui.button({ title: t('tip.save.table'), label: t('bsddcheck.save'), icon: 'table', size: 'sm', variant: 'ghost', loading: s.busy === 'save', 'data-class-edition-save': '', onClick: save })));
      }
      function draw() {
        replace(el,
          h('h3', { text: t('classedition.title') }),
          h('p', { class: 'dm-help', text: t('classedition.help') }),
          s.systems ? null : h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('classedition.open'), icon: 'tag', size: 'sm', loading: s.busy === 'load', title: t('classedition.open.hint'), 'data-class-edition-open': '', onClick: () => doing('load', load) })),
          choosePart(), resultPart(),
          s.note ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-class-edition-note': '', text: s.note }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-class-edition-error': '', text: s.error }) : null);
      }
      draw();
      return Object.assign(el, { takeFile });
    }
    return { card };
  });
})();
