// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Namnregler in Kontrollera (P-240): the workspace's own rules for names (data/naming), each with what it found in the model
 * chosen, and a form under *Ny regel* that adds one: the class or the file, the attribute, the form and whether the name must be the
 * only one. *Pröva namnen* tries them all; a rule added is tried at once when the others have been. The rules are saved as a file and
 * read from one, which adds its rules to those there are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/naming-card', ['ui/base', 'ui/basic', 'ui/collapsible', 'data/naming', 'data/selection', 'platform/files', 'ui/kinds/check-memory'], (base, basic, _collapsible, naming, selection, files, memory) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 5;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);

    /** A rule in words. @param {any} r @returns {string} */
    function words(r) {
      const what = r.cls === naming.FILE ? t('naming.file') : `${r.cls} · ${t('model.col.' + r.attribute)}`;
      return [what, r.form, r.unique ? t('naming.unique.' + r.unique) : ''].filter(Boolean).join(' · ');
    }

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'naming' });
      const s = { rules: /** @type {any[]} */ ([]), classes: /** @type {string[]} */ ([]), result: /** @type {any[]|null} */ (null), busy: false, error: '', open: false, draft: { cls: naming.FILE, attribute: 'namn', form: '', unique: '' } };

      async function load() {
        try { s.rules = await naming.list(); s.classes = await naming.classesOf(ds.id); } catch (err) { s.error = String((err && err.message) || err); }
        draw();
      }
      async function run() {
        if (s.busy) return;
        s.busy = true; s.error = ''; draw();
        try { s.rules = await naming.list(); s.result = await naming.run(ds.id); memo.keep(); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; draw();
      }
      async function keep(rules) {
        s.rules = await naming.save(rules);
        if (s.result) await run(); else draw();
      }
      async function add() {
        const rule = naming.normalise(s.draft);
        if (!rule) { s.error = t(s.draft.form ? 'naming.err.form' : 'naming.err.empty'); draw(); return; }
        s.error = ''; s.draft = Object.assign({}, s.draft, { form: '' });
        await keep(s.rules.concat([rule]));
      }
      async function read() {
        const [file] = await files.pick({ accept: '.json' });
        if (!file) return;
        const rules = naming.fromFile(await file.text());
        if (!rules || !rules.length) { s.error = t('naming.err.file', { name: file.name }); draw(); return; }
        s.error = '';
        await keep(s.rules.concat(rules));
        ui.toast.show(t('naming.read', { n: fmt(rules.length), name: file.name }), { kind: 'ok' });
      }
      const write = () => files.download(new Blob([naming.toFile(s.rules)], { type: 'application/json' }), 'namnregler.json');
      async function mark(found) {
        const made = await selection.setFromWhere(ds.id, `id in (${found.ids.join(', ')})`, [], words(found.rule));
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: fmt(made.rowids.length) }), { kind: 'ok' });
        D.require('data/open-in').open({ store, shell }, ds.id);
      }
      const line = (x) => [x.typ, x.value || t('naming.empty'), x.guid, x.why === 'empty' ? '' : t('naming.why.' + x.why)].filter(Boolean).join(' · ');
      function ruleRow(rule, i) {
        const found = s.result ? s.result[i] : null;
        const badge = !found ? null : found.slow ? h('dm-badge', { kind: 'error', text: t('naming.slow'), title: t('naming.slow.hint'), 'data-naming-slow': '' }) : !found.tried ? h('dm-badge', { text: t('naming.untried') }) : h('dm-badge', { kind: found.count ? 'warn' : 'ok', text: found.count ? t('naming.found', { n: fmt(found.count), of: fmt(found.tried) }) : t('naming.ok') });
        return h('div', { class: 'dm-stack-xs', 'data-naming-rule': String(i), 'data-naming-count': found ? String(found.count) : '' },
          h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-small', text: words(rule) }), badge,
            ui.button({ label: t('naming.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', 'icon-only': true, title: t('naming.remove'), 'data-naming-remove': String(i), onClick: () => keep(s.rules.filter((_r, j) => j !== i)) })),
          found && found.count ? h('ul', { class: 'dm-stack-xs' }, found.examples.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-naming-example': x.why, text: line(x) }))) : null,
          found && found.count > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(found.count - SHOWN) }) }) : null,
          found && found.ids.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', size: 'sm', title: t('modelhealth.mark.hint'), 'data-naming-mark': String(i), onClick: () => mark(found) })) : null);
      }
      function form() {
        const d = s.draft; const file = d.cls === naming.FILE;
        const input = /** @type {any} */ (h('dm-input', { label: t('naming.form'), help: t('naming.form.help'), placeholder: file ? 'A-40-V-#####' : 'D-###', mono: true, 'data-naming-form': '' }));
        input.value = d.form;
        input.addEventListener('input', () => { d.form = input.value; });
        input.addEventListener('keydown', (e) => { if (/** @type {any} */ (e).key === 'Enter') { d.form = input.value; add(); } });
        const classes = Array.from(new Set(s.classes.concat(file || !d.cls ? [] : [d.cls])));
        const box = /** @type {any} */ (h('dm-collapsible', { heading: t('naming.new'), closed: s.open || !s.rules.length ? null : '', 'data-naming-new': '' }, h('div', { class: 'dm-stack-sm' },
          h('div', { class: 'dm-row-wrap' },
            basic.select(t('naming.class'), [{ value: naming.FILE, label: t('naming.file') }].concat(classes.map((c) => ({ value: c, label: c }))), d.cls, (v) => { d.cls = v; draw(); }, { 'data-naming-class': '' }),
            file ? null : basic.select(t('naming.attribute'), naming.ATTRIBUTES.map((a) => ({ value: a, label: t('model.col.' + a) })), d.attribute, (v) => { d.attribute = v; }, { 'data-naming-attribute': '' }),
            input,
            file ? null : basic.select(t('naming.unique'), naming.UNIQUE.map((u) => ({ value: u, label: t('naming.unique.' + (u || 'none')) })), d.unique, (v) => { d.unique = v; }, { 'data-naming-unique': '' })),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('naming.add'), icon: 'plus', size: 'sm', title: t('naming.add.hint'), 'data-naming-add': '', onClick: add }),
            ui.button({ label: t('naming.load'), icon: 'upload', size: 'sm', variant: 'ghost', title: t('naming.load.hint'), 'data-naming-load': '', onClick: read }),
            s.rules.length ? ui.button({ label: t('naming.save'), icon: 'download', size: 'sm', variant: 'ghost', title: t('naming.save.hint'), 'data-naming-save': '', onClick: write }) : null))));
        box.addEventListener('dm-toggle', () => { s.open = box.open; });
        return box;
      }
      function draw() {
        replace(el,
          h('h3', { text: t('naming.title') }),
          h('p', { class: 'dm-help', text: t('naming.help') }),
          s.rules.map(ruleRow),
          s.rules.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('naming.run'), icon: 'text-search', size: 'sm', loading: s.busy, title: t('naming.run.hint'), 'data-naming-run': '', onClick: run })) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-naming-error': '', text: s.error }) : null,
          form());
      }
      draw();
      load();
      // The findings stand beside the rules they are of, so the answer holds for the same rules only.
      const memo = memory.of(el, ds, 'naming', { run, error: () => s.error, get: () => (s.result && s.result.length ? { rules: s.rules, result: s.result } : null),
        found: (v) => memory.counted(v.result.reduce((n, x) => n + (x.count || 0), 0), { tried: v.result.reduce((n, x) => n + (x.tried || 0), 0), left: v.result.filter((x) => !x.tried || x.slow).length }),
        set: async (v) => { if (JSON.stringify(await naming.list()) !== JSON.stringify(v.rules) || s.busy || s.result) return; s.rules = v.rules; s.result = v.result; draw(); } });
      return { el, state: s, run };
    }
    return { create, words };
  });
})();
