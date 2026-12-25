// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the computer does with a package from the field: show what it holds, and add the new rows only when the user says
 * so. It arrives through Enheter, Ta emot or a file dropped in Inhämta; all three end here (ui/share/bundle.receiveFile).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/field/receive', ['ui/base', 'data/field-form', 'data/field-collect'], (base, fieldForm, collect) => {
    const { h, t, i18n } = base;
    const PREVIEW_ROWS = 20;

    /** What was done with a package, in sentences: only what happened (P-2091). @param {{rows: number, photos: number, updated?: number, conflicts?: number}} res */
    function saidOf(res) {
      const n = i18n.formatNumber; const added = res.rows && res.photos ? 'done' : res.rows ? 'done.rows' : res.photos ? 'done.photos' : '';
      return [added ? t('field.receive.' + added, { n: n(res.rows), photos: n(res.photos) }) : '', res.updated ? t('field.receive.updated', { n: n(res.updated) }) : '',
        res.conflicts ? t('field.receive.conflicted', { n: n(res.conflicts) }) : ''].filter(Boolean).join(' ') || t('field.receive.done.none');
    }

    /**
     * @param {any} ctx the mode context @param {{kind: string, manifest: any, entries: Record<string, Uint8Array>}} pack
     * @param {{from?: string, later?: () => any}} [options] from: who it comes from, when that is not the package's device; later: told when the
     *   person cancelled, so that what waits somewhere goes on waiting
     * @returns {Promise<any|null>} what was added, or null
     */
    async function open(ctx, pack, options = {}) {
      const { ui, shell, store } = ctx;
      const m = pack.manifest;
      if (pack.kind === fieldForm.FORM_KIND) {
        await ui.dialog.open({ title: t('field.receive.form'), help: 'insamling#formuläret', body: h('p', { text: t('field.receive.form.text', { name: m.name || '' }) }), actions: [{ label: t('common.close'), value: true, primary: true }] });
        return null;
      }
      const result = await collect.plan(pack);
      const device = options.from || m.device || t('p2p.device.phone');
      const updates = result.updates || [];
      const conflicts = result.conflicts || [];
      if (!result.rows.length && !updates.length && !conflicts.length) {
        await ui.dialog.open({ title: t('field.receive.title', { device }), help: 'insamling#på-datorn', body: h('p', { text: t('field.receive.nothing', { n: i18n.formatNumber(result.duplicates) }) }), actions: [{ label: t('common.close'), value: true, primary: true }] });
        return null;
      }
      const kv = /** @type {any} */ (h('dm-kv'));
      kv.items = [
        { label: t('field.receive.rows'), value: i18n.formatNumber(result.rows.length) },
        ...(updates.length ? [{ label: t('field.receive.updates'), value: i18n.formatNumber(updates.length) }] : []),
        ...(conflicts.length ? [{ label: t('field.receive.conflicts'), value: i18n.formatNumber(conflicts.length) }] : []),
        { label: t('field.receive.positions'), value: i18n.formatNumber(result.positions) },
        { label: t('field.receive.photos'), value: i18n.formatNumber(result.photos.length) },
      ].concat(result.duplicates ? [{ label: t('field.receive.duplicates'), value: i18n.formatNumber(result.duplicates) }] : [])
        .concat(result.flagged ? [{ label: t('field.receive.flagged'), value: i18n.formatNumber(result.flagged) }] : []);
      const table = fieldForm.toTable(m, result.rows.concat(updates).slice(0, PREVIEW_ROWS));
      const preview = /** @type {any} */ (h('dm-table', { class: 'dm-field-preview' }));
      const name = /** @type {any} */ (h('dm-input', { label: t('field.receive.name') }));
      name.value = m.datasetName || m.name || '';
      const body = h('div', { class: 'dm-stack' },
        h('p', { text: result.target ? t('field.receive.into', { name: result.target.name }) : t('field.receive.new') }),
        result.target ? null : name,
        kv,
        result.missing.length ? h('p', { class: 'dm-help', text: t('field.receive.missing', { columns: result.missing.join(', ') }) }) : null,
        result.target ? h('p', { class: 'dm-help', text: t('field.receive.version') }) : null,
        conflicts.length ? h('p', { class: 'dm-help', 'data-field-receive-conflicts': String(conflicts.length), text: t('field.receive.conflicts.help', { n: i18n.formatNumber(conflicts.length) }) }) : null,
        preview);
      requestAnimationFrame(() => {
        if (!preview.isConnected) return;
        // The fields as the form names them, and the time as the table will have it, with its clock (P-2604).
        const names = new Map(m.form.fields.concat(fieldForm.systemColumns(m.form)).map((c) => [c.name, c.label || c.name]));
        const time = table.columns.indexOf('insamlad'); const { parseValue } = D.require('data/types');
        const rows = table.rows.map((r) => r.map((v, i) => (i === time ? parseValue(v, 'datetime', { zone: 'UTC' }) : v)));
        preview.setData({ columns: table.columns.map((c) => ({ key: c, label: names.get(c) || c })), rowCount: rows.length, rowProvider: async (start, count) => rows.slice(start, start + count) });
      });
      const ok = await ui.dialog.open({
        title: t('field.receive.title', { device }), help: 'insamling#på-datorn', body, size: 'lg',
        actions: [{ label: t('common.cancel'), value: false }, { label: t('field.receive.add', { n: i18n.formatNumber(result.rows.length + updates.length + conflicts.length) }), variant: 'primary', value: true, primary: true, 'data-field-receive-add': '' }],
      });
      if (ok !== true) { if (options.later) options.later(); return null; }
      const res = await collect.apply(result, { name: name.value.trim() });
      const text = saidOf(res);
      shell.log(text, 'ok');
      ui.toast.show(text, { kind: 'ok' });
      if (res.photosSkipped.length) shell.log(t('field.receive.photos.skipped', { names: i18n.listOf(res.photosSkipped) }), 'warn');
      if (res.broken) shell.log(t('field.receive.broken', { n: i18n.formatNumber(res.broken) }), 'warn');
      // Photos placed in a model on the phone (PLAN 13): the newest can open placed in Kontrollera's Foto i modellen.
      const photoModel = m.form && m.form.photoModel;
      const placed = photoModel ? result.rows.filter((r) => r.place && (r.photos || []).length) : [];
      const target = placed.length ? await D.require('data/datasets').get(photoModel.id) : null;
      if (target && res.imagesId) {
        const go = await ui.dialog.open({ title: t('field.receive.placed.title'), help: 'cad-bim#foto-i-modellen', body: h('p', { text: t('field.receive.placed', { n: i18n.formatNumber(placed.length), name: target.name }) }),
          actions: [{ label: t('common.close'), value: false }, { label: t('field.receive.placed.open'), variant: 'primary', value: true, primary: true }] });
        if (go === true) {
          const newest = placed.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
          store.set({ photoPending: { modelId: target.id, tableId: res.datasetId, rowId: newest.id } });
          store.set({ selectedId: target.id });
          shell.activate('kontrollera');
          return res;
        }
      }
      store.set({ selectedId: res.datasetId });
      return res;
    }

    return { open, saidOf };
  });
})();
