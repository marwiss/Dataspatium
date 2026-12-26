// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Mot schemafilerna* in Kontrollera for a German plan (P-2825): the person chooses the standard's schema files on the own computer, and
 * the plan's file is tried against them (data/xplan-schema). What was missing stands beside the answer, which never calls a plan valid.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/xplan-schema-card', ['ui/base', 'ui/basic', 'data/xplan-schema'], (base, basic, schema) => {
    const { h, t, replace } = base; const SHOWN = 50;
    /** The last answer for each plan, with the version of its file. @type {Map<string, {at: any, r: any}>} */ const last = new Map();
    /** @param {any} ds the plan @param {(id: string) => void} show opens an object in the plan @param {(id: string) => boolean} has whether the plan's rows have it */
    function create(ds, show, has) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'xplan-schema' }); const s = { busy: false, error: '', all: false };
      const input = /** @type {any} */ (h('input', { type: 'file', accept: '.xsd,.zip', multiple: '', hidden: '', 'aria-label': t('xplan.schema.choose'), 'data-xplan-schema-files': '' })); const folder = /** @type {any} */ (h('input', { type: 'file', webkitdirectory: '', hidden: '', 'aria-label': t('xplan.schema.folder'), 'data-xplan-schema-dir': '' }));
      async function go(/** @type {File[]|null} */ files) {
        if (s.busy) return; s.busy = true; s.error = ''; draw();
        try {
          if (files) { const list = await schema.filesOf(files); schema.keep(list, files.length === 1 ? files[0].name : t('xplan.schema.files', { n: list.length })); } const kept = schema.kept(); if (!kept) return;
          const r = await schema.run(ds.id, kept.list); last.set(ds.id, { at: ds.updatedAt, r });
        } catch (err) { s.error = String((err && /** @type {any} */ (err).message) || err); D.log('xplan-schema', err); } finally { s.busy = false; draw(); }
      }
      for (const x of [input, folder]) x.addEventListener('change', () => { const files = Array.from(x.files || []); x.value = ''; if (files.length) void go(files); });
      function answer(/** @type {any} */ r) {
        const kind = r.status === 'fail' ? 'error' : r.status === 'follows' ? 'ok' : 'warn'; const rows = s.all ? r.findings : r.findings.slice(0, SHOWN);
        return h('div', { class: 'dm-stack-sm', 'data-xplan-schema-status': r.status },
          h('p', { class: 'dm-row' }, h('dm-badge', { kind, text: t('xplan.schema.status.' + r.status) }), h('span', { text: schema.said(r) })), schema.gaps(r).map((/** @type {string} */ x) => h('p', { class: 'dm-small', 'data-xplan-schema-gap': '', text: x })),
          r.missing.length || r.bad.length || r.open.length ? h('details', { class: 'dm-small' }, h('summary', { text: t('xplan.schema.which') }), h('ul', null, r.missing.map((/** @type {any} */ x) => h('li', { text: x.address })), r.bad.map((/** @type {string} */ x) => h('li', { text: t('xplan.schema.unread', { name: x }) })), r.missing.length ? null : r.open.map((/** @type {string} */ x) => h('li', { text: x })))) : null,
          rows.length ? h('ul', { class: 'dm-small dm-stack-xs', 'data-xplan-schema-findings': '' }, rows.map((/** @type {any} */ f) => h('li', null, f.id && has(f.id) ? basic.button({ label: `${f.cls} ${f.id}`, size: 'sm', variant: 'ghost', title: t('xplan.schema.show.tip'), onClick: () => show(f.id) }) : h('strong', { text: [f.cls, f.id].filter(Boolean).join(' ') || f.path }), ' ', h('span', { text: f.reason })))) : null,
          !s.all && r.findings.length > SHOWN ? basic.button({ label: t('xplan.schema.all', { n: r.findings.length }), size: 'sm', title: t('xplan.schema.all.tip'), onClick: () => { s.all = true; draw(); } }) : null,
          r.status === 'untried' ? null : h('p', { class: 'dm-help dm-small', text: t('xplan.schema.not') }));
      }
      function draw() {
        const kept = schema.kept(); const was = last.get(ds.id); const now = was && was.at === ds.updatedAt ? was.r : null;
        replace(el, h('h3', { text: t('xplan.schema.title') }), h('p', { class: 'dm-help dm-small', text: t('xplan.schema.help') }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('xplan.schema.choose'), icon: 'upload', size: 'sm', loading: s.busy, title: t('xplan.schema.choose.tip'), 'data-xplan-schema-choose': '', onClick: () => input.click() }), basic.button({ label: t('xplan.schema.folder'), icon: 'folder', size: 'sm', disabled: s.busy, title: t('xplan.schema.folder.tip'), onClick: () => folder.click() }),
            kept ? basic.button({ label: t('xplan.schema.again', { name: kept.name }), icon: 'refresh-cw', size: 'sm', disabled: s.busy, title: t('xplan.schema.again.tip'), 'data-xplan-schema-again': '', onClick: () => go(null) }) : null, input, folder),
          s.busy ? h('dm-progress', { indeterminate: true, label: t('xplan.schema.running') }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null, now && !s.busy ? answer(now) : null);
      }
      draw(); return { el, go, state: s };
    }
    return { create };
  });
})();
