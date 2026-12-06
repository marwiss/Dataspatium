// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The view in Bearbeta for IDS files (kind "ids", io/importers/ids): the file's info, then each specification as a card with its
 * cardinality, identifier and IFC versions, what it applies to and what it requires, a line per facet, and its instructions. It
 * reads the rows, so a change in the table shows here. Each card also has LOIN's geometry and documentation (data/loin), written in
 * the columns `geometri` and `dokumentation`, which come when first written to a dataset imported before them. The table is one click away, and Kontrollera checks a model against the
 * file. Söka opens a specification through the store key `openIdsSpec` ({datasetId, nr}).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ids-view', ['ui/base', 'data/datasets', 'data/kinds', 'data/recipes', 'data/loin'], (base, datasets, kinds, recipes, loin) => {
    const { h, t, i18n, replace } = base;
    /** The specifications drawn at most; the rest are in the table. */
    const MAX_CARDS = 300;
    const BADGE = { required: 'accent', optional: '', prohibited: 'warn' };
    /** A cardinality in words; another value as it is. */
    const cardinality = (c) => (c in BADGE ? t('ids.cardinality.' + c) : String(c || ''));

    /** @param {any} ctx shell context @param {{onTable: () => void}} options */
    function create(ctx, options) {
      const { ui, store, shell } = ctx;
      let slots = null; let seq = 0;

      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target */
      async function render(dataset, target) {
        slots = target;
        const my = ++seq;
        const full = (await datasets.get(dataset.id)) || dataset;
        const cols = await datasets.columns(dataset.id);
        const withId = await datasets.query(dataset.id, { limit: MAX_CARDS, orderBy: cols.some((c) => c.name === 'nr') ? 'nr' : undefined, withRowId: true });
        if (my !== seq || !slots) return;
        const rows = withId.map((r) => r.slice(1));
        const at = (name) => cols.findIndex((c) => c.name === name);
        const get = (row, name) => { const i = at(name); return i < 0 || row[i] === null || row[i] === undefined ? '' : String(row[i]); };
        /** LOIN's geometry or documentation of a specification, saved in its cell when it changes (the column comes when first needed). */
        const need = (r, key) => {
          const row = r.slice(1);
          const input = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', label: t('loin.' + key), help: t('loin.' + key + '.help'), 'data-loin-need': key }));
          input.value = get(row, key);
          input.addEventListener('change', async () => {
            const value = String(input.value || '').trim();
            if (value === get(row, key)) return;
            try {
              const have = (await datasets.columns(dataset.id)).map((c) => c.name);
              for (const name of loin.COLUMNS) if (!have.includes(name)) await recipes.apply(dataset.id, 'add_column', { name, type: 'text', expression: 'null' });
              await recipes.apply(dataset.id, 'edit_cell', { rowid: r[0], column: key, value: value || null });
              shell.log(t('bearbeta.cell.saved', { column: key }), 'ok');
            } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          });
          return input;
        };
        const lines = (text) => String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
        const list = (heading, items) => (items.length ? h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-small', text: heading }), h('ul', { class: 'dm-small dm-ids-facets' }, items.map((x) => h('li', { text: x })))) : null);
        const cards = withId.map((r) => {
          const row = r.slice(1);
          const nr = get(row, 'nr'); const c = get(row, 'kardinalitet');
          const meta = [get(row, 'identifierare'), get(row, 'ifc_version')].filter(Boolean).join(' · ');
          return h('div', { class: 'dm-card dm-stack-sm dm-ids-spec', 'data-ids-spec': nr },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: [nr, get(row, 'namn') || t('ids.spec.unnamed')].filter(Boolean).join('. ') }),
              c ? h('dm-badge', { text: cardinality(c), kind: BADGE[c] || null }) : null),
            meta ? h('span', { class: 'dm-help dm-small', text: meta }) : null,
            get(row, 'beskrivning') ? h('p', { class: 'dm-small', text: get(row, 'beskrivning') }) : null,
            list(t('ids.applicability'), lines(get(row, 'tillampning'))),
            list(t('ids.requirements'), lines(get(row, 'krav'))),
            get(row, 'instruktioner') ? h('p', { class: 'dm-help dm-small', text: get(row, 'instruktioner') }) : null,
            h('details', { class: 'dm-more', 'data-loin': nr, open: !!(get(row, 'geometri') || get(row, 'dokumentation')) },
              h('summary', { class: 'dm-small', text: t('loin.title') }), need(r, 'geometri'), need(r, 'dokumentation')));
        });
        const total = full.rowCount || rows.length;
        replace(slots.center,
          h('div', { class: 'dm-page-head' },
            h('h1', null, ui.icon('list-checks', 20), dataset.name, ' ', h('dm-badge', { text: kinds.summary(full) })),
            options.tabs ? options.tabs() : null,
            h('div', { class: 'dm-toolbar' },
              ui.button({ label: t('ids.check'), icon: 'circle-check', title: t('ids.check.hint'), 'data-ids-check': '', onClick: () => { store.set({ selectedId: dataset.id }); shell.activate('kontrollera'); } }),
              options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', title: t('bearbeta.view.table.hint'), onClick: options.onTable }))),
          h('div', { class: 'dm-stack', 'data-ids-view': '' }, cards,
            total > rows.length ? h('p', { class: 'dm-help', text: t('ids.more', { shown: i18n.formatNumber(rows.length), n: i18n.formatNumber(total) }) }) : null));
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = kinds.idsFacts(full.ids || {});
        const info = full.ids || {};
        replace(slots.right, h('h4', { text: t('ids.info') }), kv, info.description ? h('p', { class: 'dm-help dm-small', text: String(info.description) }) : null);
        // A specification asked for from Söka is in view.
        const pending = store.get().openIdsSpec;
        if (pending && pending.datasetId === dataset.id) {
          store.set({ openIdsSpec: null });
          const el = slots.center.querySelector(`[data-ids-spec="${String(Number(pending.nr) || 0)}"]`);
          if (el) { el.setAttribute('aria-current', 'true'); el.scrollIntoView({ block: 'nearest' }); }
        }
      }
      function destroy() { seq++; slots = null; }
      return { render, destroy };
    }
    return { create };
  });
})();
