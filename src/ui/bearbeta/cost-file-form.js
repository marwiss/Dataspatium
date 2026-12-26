// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Läs in kalkyl in Kostnader (P-955): a calculation or a price list from Excel, OpenDocument or CSV (io/cost-files) held against the
 * model's cost schedule (data/cost-import). What differs is shown first, a row per item with its quantity, price and sum before and after;
 * Lägg i Ändringar makes the steps. The same file read again shows only what has changed since.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/cost-file-form', ['ui/base', 'ui/basic', 'ui/overlays', 'platform/files', 'io/cost-files', 'data/cost-import', 'ui/bearbeta/cost-item-form', 'ui/bearbeta/op-form'], (base, basic, overlays, files, formats, importer, itemForm, opForm) => {
    const { h, t, i18n, replace } = base;
    /** The most rows shown, and the most names of what only one side has. */
    const MOST = 300; const NAMES = 20;
    const STEPS = ['create_cost_schedule', 'create_cost_item', 'edit_cost_item', 'remove_cost_item'];
    /**
     * @param {{model: () => any, schedule: () => number, ops: () => any[], room: () => number, addAll: (steps: Array<{tool: string, args: any}>) => Promise<{added: number, refused: any}>}} o
     *   ops: the change set's steps; room: how many more it takes
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', fileName: '', file: /** @type {any} */ (null), target: /** @type {number|null} */ (null), prices: false, currency: 'SEK', diff: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-cost-file': '' });
      const n = (v) => i18n.formatNumber(v); const money = (v) => (v === null || v === undefined ? '' : n(Math.round(v * 100) / 100)); const amount = (v) => (v === null || v === undefined ? '' : n(Math.round(v * 1000) / 1000));
      const own = () => (o.model() ? o.model().schedules.filter((x) => x.id) : []);
      /** The file held against the model again: after a choice, or when the model shown is another. */
      function compare() {
        s.diff = null; const model = o.model();
        if (s.file && model) {
          if (s.target !== null && !own().some((x) => x.id === s.target)) s.target = null;
          if (s.prices && s.target === null && own().length) s.target = own()[0].id;
          s.diff = importer.diff(s.file, model, { target: s.target, name: nameOf(), currency: model.currency ? null : s.currency || null, prices: s.prices, room: o.room(), words: { quantity: t('costs5d.col.mangd'), category: t('costs5d.rate') }, fits: itemForm.fits, unitOf: itemForm.unitOf });
        }
        render();
      }
      /** The name of a new schedule: the file's, unless one has it. */
      function nameOf() { const has = new Set(own().map((x) => x.name.trim().toLowerCase())); let name = s.file.name || t('costs5d.title'); for (let i = 2; has.has(name.toLowerCase()); i++) name = `${s.file.name || t('costs5d.title')} (${i})`; return name; }
      /** @param {File} file */
      async function read(file) {
        s.busy = true; s.error = ''; s.fileName = file.name; s.file = null; s.diff = null; render();
        try { const got = await formats.read(file); if (s.gone) return false; s.file = got; if (got.currency) s.currency = got.currency; s.target = own().some((x) => x.id === o.schedule()) ? o.schedule() : importer.targetOf(o.model(), got.name); } catch (err) { if (s.gone) return false; s.error = String((err && err.message) || err); }
        s.busy = false; compare();
        return !s.error;
      }
      async function add() {
        if (s.busy || !s.diff || !s.diff.steps.length) return false;
        // Steps on the costs that wait would be made twice.
        if (o.ops().some((op) => op && (STEPS.includes(op.tool) || (op.tool === 'set_units' && op.currency)))) { s.error = t('costfile.waiting'); render(); return false; }
        s.busy = true; const { steps, total } = s.diff; render();
        try { const out = await o.addAll(steps, 'file'); s.error = out.refused ? opForm.said(out.refused.error) : ''; } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; if (!s.gone) render();
        if (!s.error) overlays.toast.show(t(total > steps.length ? 'schedulefile.added.part' : 'schedulefile.added', { n: n(steps.length), total: n(total) }), { kind: 'ok' });
        return !s.error;
      }
      const unitText = (u) => (u === 'pcs' ? t('costfile.pcs') : String(u || '').replace(/2$/, '²').replace(/3$/, '³'));
      /** A value before and after, or the one when they are the same. */
      const turned = (was, now, words) => { const a = words(was); const b = words(now); return a && a !== b ? [h('span', { class: 'dm-muted', text: a }), ' → ', h('span', { text: b || '–' })] : [b]; };
      function told() {
        const d = s.diff; if (!d) return null;
        const names = (list) => list.slice(0, NAMES).map((k) => [k.identification || k.code, k.name].filter(Boolean).join(' ') || '#' + k.id).join(', ') + (list.length > NAMES ? ' …' : '');
        const count = (kind) => d.rows.filter((r) => r.kind === kind).length;
        const parts = [['made', count('made')], ['changed', count('changed')], ['moved', d.moved], ['same', d.same]].filter(([, v]) => v).map(([k, v]) => t('costfile.diff.' + k, { n: Number(v) }));
        const notes = [d.total > d.steps.length ? t('schedulefile.note.room', { n: n(d.steps.length), total: n(d.total) }) : '', d.gone.length ? t('costfile.gone', { n: d.gone.length, names: names(d.gone) }) : '', d.lost.length ? t('costfile.lost', { n: d.lost.length, names: names(d.lost) }) : '',
          ...[['follows', d.follows], ['stuck', d.stuck], ['whole', d.whole], ['twice', d.twice], ['sums', s.file.sums]].map(([k, v]) => (v ? t('costfile.note.' + k, { n: Number(v) }) : '')),
          s.file.unread.length ? t('costfile.note.unread', { n: s.file.unread.length, rows: s.file.unread.slice(0, NAMES).join(', ') + (s.file.unread.length > NAMES ? ' …' : '') }) : ''].filter(Boolean);
        const num = { class: 'dm-num' }; const { currency } = o.model(); const head = (key, attrs) => h('th', Object.assign({ scope: 'col', text: t(key) }, attrs || {}));
        return [h('p', { class: 'dm-small', 'data-cost-file-diff': String(d.total), 'aria-live': 'polite', text: d.rows.length ? parts.join(', ') : t(s.prices ? 'costfile.diff.prices' : 'costfile.diff.none') }),
          notes.length ? h('ul', { class: 'dm-help dm-small', 'data-cost-file-notes': String(notes.length) }, notes.map((x) => h('li', { text: x }))) : null,
          d.rows.length ? h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table', 'data-cost-file-rows': String(d.rows.length) },
            h('thead', null, h('tr', null, head('costfile.what'), head('costs5d.col.beteckning'), head('costs5d.col.namn'), head('costs5d.col.mangd', num), head('costs5d.col.a_pris', num), h('th', Object.assign({ scope: 'col', text: [t('costs5d.col.summa'), currency].filter(Boolean).join(' ') }, num)))),
            h('tbody', null, d.rows.slice(0, MOST).map((r) => h('tr', { 'data-cost-file-row': r.kind }, h('td', { text: t('costfile.' + r.kind) }), h('td', { text: r.code }), h('td', null, turned(r.was ? r.was.name : '', r.name, (x) => x || ''), r.to ? h('div', { class: 'dm-muted dm-small', 'data-cost-file-to': '', text: r.to.name ? t('costfile.to', { name: r.to.name }) : t('costfile.to.order') }) : null),
              h('td', num, turned(r.was, r.now, (x) => (x && x.quantity !== null ? `${amount(x.quantity)} ${unitText(x.unit)}`.trim() : ''))), h('td', num, turned(r.was ? r.was.rate : null, r.now.rate, money)), h('td', num, turned(r.total.was, r.total.now, money))))))) : null,
          d.rows.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: n(d.rows.length - MOST) }) }) : null];
      }
      function render() {
        if (s.gone) return;
        const model = o.model(); const list = own();
        const currency = s.file && model && !model.currency ? /** @type {any} */ (h('dm-input', { label: t('costs5d.col.valuta'), inline: '', type: 'text', value: s.currency, title: t('costs5d.add.currency.tip'), 'data-cost-file-currency': '' })) : null;
        if (currency) currency.addEventListener('change', () => { s.currency = String(currency.value || '').trim().toUpperCase(); compare(); });
        replace(el, h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('schedulefile.pick'), icon: 'upload', size: 'sm', loading: s.busy, title: t('costfile.pick.tip'), 'data-cost-file-pick': '', onClick: async () => { const [file] = await files.pick({ accept: formats.ACCEPT }); if (file) void read(file); } }),
          s.fileName ? h('span', { class: 'dm-small', text: [s.fileName, s.file && s.file.sheet].filter(Boolean).join(' · ') }) : null,
          s.file && list.length ? basic.select(t('costfile.as'), ['all', 'prices'].map((v) => ({ value: v, label: t('costfile.as.' + v) })), s.prices ? 'prices' : 'all', (v) => { s.prices = v === 'prices'; compare(); }, { inline: '', title: t('costfile.as.tip'), 'data-cost-file-as': '' }) : null,
          s.file ? basic.select(t('costfile.target'), (s.prices ? [] : [{ value: '', label: t('schedulefile.target.new', { name: nameOf() }) }]).concat(list.map((x) => ({ value: String(x.id), label: x.name || t('costs5d.unnamed') }))), s.target === null ? '' : String(s.target), (v) => { s.target = v ? Number(v) : null; compare(); }, { inline: '', title: t('costfile.target.tip'), 'data-cost-file-target': '' }) : null,
          currency,
          s.diff && s.diff.steps.length ? basic.button({ label: t('schedulefile.add'), icon: 'list-checks', size: 'sm', loading: s.busy, title: t('schedulefile.add.tip'), 'data-cost-file-add': '', onClick: () => { void add(); } }) : null),
        told(), h('p', { class: 'dm-error dm-small', role: 'alert', 'data-cost-file-error': '', hidden: s.error ? null : true, text: s.error }));
      }
      render();
      return { el, state: s, read, add, compare, refresh: compare, render, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create };
  });
})();
