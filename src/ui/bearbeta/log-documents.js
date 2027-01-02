// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Handlingar (P-2007), a section of Loggbok in Bearbeta: the papers the model refers to and when they end, and what a logbook is expected to have but this one
 * lacks, with where it is expected from (analysis/logbook-documents). *Lägg till handling* refers to an address first and foremost, so that the paper stays where it is
 * kept, or to a file that is kept beside the model (data/log-files). An address is shown as a link only when it is a web address.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-documents', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/overlays', 'ui/bearbeta/op-form', 'ui/bearbeta/log-timeline', 'data/log-files', 'data/log-due', 'analysis/logbook-place', 'platform/files'], (base, basic, _collapsible, overlays, opForm, logTimeline, logFiles, logDue, place, files) => {
    const { h, t, i18n, replace } = base; const BADGE = { ended: 'error', soon: 'warn', valid: 'ok' };
    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], picked?: () => number[]}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), got: /** @type {any} */ (null), error: '', open: false, kind: '', building: '', file: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-papers': '' }); const fileEl = h('div', { class: 'dm-row-wrap' }); let form = /** @type {any} */ (null); let turn = 0; const part = () => D.require('analysis/logbook-documents');
      const id = () => (options.datasetId ? options.datasetId() : ''); const can = () => !!options.addAll && !!s.read && !s.read.old && !!s.got;
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.error = ''; s.got = null; render(); const model = id(); if (!model) return;
        try {
          const [got, buildings] = await Promise.all([D.ensure(['analysera'], () => part().gather(model, read)), place.read(model).then((x) => x.buildings).catch(() => [])]); if (my !== turn || s.gone) return;
          s.got = got; s.building = buildings[0] ? buildings[0].guid : ''; await logDue.keep(model, 'papers', got.papers.filter((p) => !D.require('data/country').shows('card:ventilation') || !D.require('data/ventilation-control').isPaper(s.read)(p)).map((p) => p.until)).catch((err) => D.log('log-documents', err));
        } catch (err) { if (my !== turn) return; s.error = String((err && err.message) || err); }
        if (my === turn) render();
      }
      function drawFile() {
        replace(fileEl, basic.button({ label: t('logbook.papers.file'), icon: 'upload', size: 'sm', title: t('logbook.papers.file.tip'), 'data-log-papers-file': '', onClick: async () => { const f = (await files.pick({ accept: 'image/*,.pdf,.docx,.xlsx,.txt' }))[0]; if (f) s.file = { name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }; drawFile(); } }),
          s.file ? basic.button({ label: s.file.name, icon: 'x', size: 'sm', variant: 'ghost', title: t('logbook.form.detach', { name: s.file.name }), onClick: () => { s.file = null; drawFile(); } }) : null);
      }
      const field = (key, more = {}) => Object.assign({ key, label: t('logbook.papers.' + key), tip: t(`logbook.papers.${key}.tip`) }, more);
      function addForm() {
        drawFile(); const p = part();
        return opForm.create({ name: 'log-papers', grid: true, label: t('logbook.papers.add.set'), tip: t('logbook.papers.add.set.tip'), icon: 'plus', values: { kind: s.kind || p.KINDS[0], name: '', link: '', number: '', day: '', until: '', decided: '' },
          fields: [field('kind', { type: 'select', redraw: true, options: () => p.KINDS.map((k) => ({ value: k, label: p.kindName(k) })).sort((a, b) => a.label.localeCompare(b.label)) }), field('link'), field('name'), field('number'), field('day', { type: 'date' }), field('until', { type: 'date' }), field('decided', { type: 'date', shown: (v) => v.kind === 'wasteplan' })],
          go: async (v) => {
            const own = Array.from(new Set((options.picked ? options.picked() : []).map(Number))); const ids = own.length ? own : s.building ? [s.building] : []; if (!ids.length) return t('logbook.form.err.building');
            const put = async (kept) => { const out = options.addAll ? await options.addAll(p.steps(s.read, ids, v, kept[0] || null)) : null; return !out || out.refused ? (out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps')) : ''; };
            p.steps(s.read, ids, v, s.file ? { name: s.file.name, sum: '0'.repeat(64) } : null); const error = await logFiles.within(id(), s.file ? [s.file] : [], put); if (error) return error;
            overlays.toast.show(t('logbook.papers.added'), { kind: 'ok' }); s.open = false; s.kind = ''; s.file = null; render(); return '';
          } });
      }
      const toggle = (kind = '') => () => { const same = s.open && s.kind === kind; s.open = !same; s.kind = same ? '' : kind; s.file = null; render(); if (form) toForm(); };
      /** The form stands under the whole list: it is brought into view, with its first empty field in focus (G708). */
      function toForm() {
        form.el.scrollIntoView({ block: 'nearest' });
        const first = /** @type {any} */ (Array.from(form.el.querySelectorAll('dm-input'))[0]); if (first) (first.querySelector('input, textarea') || first).focus({ preventScroll: true });
      }
      const nameEl = (/** @type {any} */ p) => logTimeline.documentsEl({ documents: [{ name: p.name, identification: p.number, location: p.location, sum: p.sum }] }, id());
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (!s.read) { replace(el); return; }
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-papers-error': '', text: s.error })); return; }
        if (!s.got) { replace(el, h('dm-progress', { indeterminate: true, label: t('logbook.papers.loading') })); return; }
        const p = part(); const { papers, lacks } = s.got; if (s.open && can()) form = addForm(); const waits = (options.ops ? options.ops() : []).filter((op) => op.tool === 'set_document' && op.purpose).length;
        replace(el, papers.length ? h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-log-papers-rows': String(papers.length) }, h('thead', null, h('tr', null, ['kind', 'name', 'until'].map((k) => h('th', { scope: 'col', text: t('logbook.papers.col.' + k) })))),
          h('tbody', null, papers.slice(0, 200).map((x) => h('tr', { 'data-log-paper': x.kinds.join(' ') || 'other' }, h('td', { text: p.kindsText(x) }), h('td', null, nameEl(x)), h('td', null, x.until ? x.until + ' ' : '–', x.state ? h('dm-badge', { kind: BADGE[x.state], 'data-log-papers-state': x.state, text: p.stateText(x) }) : null)))))) : h('p', { class: 'dm-help dm-small', 'data-log-papers-none': '', text: t('logbook.papers.none') }),
          papers.length > 200 ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(papers.length - 200) }) }) : null,
          lacks.length ? h('dm-collapsible', { heading: t('logbook.papers.lacks'), count: i18n.formatNumber(lacks.length), 'data-log-papers-lacks': lacks.map((x) => x.kind).join(' ') }, h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-small', text: t('logbook.papers.lead') }),
            h('ul', { class: 'dm-list dm-small' }, lacks.map((x) => h('li', { class: 'dm-sort-row' }, h('div', { class: 'dm-list-main' }, h('strong', { text: p.kindName(x.kind) }), h('span', { text: p.sourceText(x) })), can() ? basic.button({ label: t('logbook.papers.add.this'), icon: 'plus', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('logbook.papers.add.this.tip', { kind: p.kindName(x.kind) }), 'data-log-papers-add-kind': x.kind, onClick: toggle(x.kind) }) : null))))) : null,
          waits ? h('p', { class: 'dm-help dm-small', 'data-log-papers-waiting': String(waits), text: t('logbook.papers.waiting', { n: waits }) }) : null, form ? h('p', { class: 'dm-help dm-small', text: t('logbook.papers.on') }) : null, form ? form.el : null,
          can() ? h('div', { class: 'dm-row-wrap' }, form ? fileEl : null, basic.button({ label: t(s.open ? 'common.cancel' : 'logbook.papers.add'), icon: s.open ? 'x' : 'plus', size: 'sm', title: t(s.open ? 'logbook.papers.cancel.tip' : 'logbook.papers.add.tip'), 'data-log-papers-add': '', onClick: toggle(s.open ? s.kind : '') })) : null);
      }
      return { el, state: s, show, render, form: () => form, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'papers', title: 'logbook.papers.title', create };
  });
})();
