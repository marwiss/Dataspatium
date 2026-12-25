// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two cards in Kontrollera (P-434): Kvalitetsrapport for a model, the latest result of every check in one list with what has not been
 * run, saved as a Word document (docgen/model-quality), and Informationsbehovet som matris for a table with the matrix's columns
 * (data/loin-matrix), with the rows that lack a purpose, an actor, a well-formed property or an IDS file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/quality-cards', ['ui/base', 'docgen/model-quality', 'data/loin-matrix'], (base, quality, matrix) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', info: null, warn: 'warn', unknown: 'warn', untried: 'warn', partly: null, empty: null, none: null, measured: null, exempt: 'accent' };
    /** Row numbers named in a finding before the rest are counted. */
    const NAMED = 12;

    /** The card of a model. @param {any} ctx shell context @param {any} ds @returns {{el: HTMLElement, load: () => Promise<void>, shown: () => Promise<void>}} */
    function reportCard(ctx, ds) {
      const { ui, shell, services } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'model-quality' });
      const s = { busy: '', error: '', got: /** @type {any} */ (null) };
      const step = async (busy, fn) => { if (s.busy) return; s.busy = busy; s.error = ''; draw(); try { await fn(); } catch (err) { s.error = String((err && err.message) || err); } s.busy = ''; draw(); };
      const load = () => step('load', async () => { s.got = await quality.summary(ds.id); });
      const save = () => step('save', async () => {
        const name = services.files.safeName(t('modelquality.heading', { name: ds.name }), 'docx');
        // Who approved a finding, and what they wrote, is the person's to take along (ui/share/review).
        let approved = await quality.approvedOf(ds.id);
        if (approved.length) {
          const texts = {}; approved.forEach((x, i) => { texts['why' + i] = x.why; texts['who' + i] = x.who; });
          const ok = await (await D.ensure(['share'], () => D.require('ui/share/review'))).issue(ctx, { texts, file: t('modelquality.file'), project: ds.name, names: approved.map((x) => x.who).filter((x) => x !== t('comments.anonymous')) });
          if (!ok) return;
          approved = approved.map((x, i) => Object.assign({}, x, { why: ok.texts['why' + i], who: ok.texts['who' + i] }));
        }
        services.files.download(await quality.toDocx(ds.id, approved), name);
        shell.log(t('modelquality.saved', { name }), 'ok');
      });
      function draw() {
        replace(el, h('h3', { text: t('modelquality.title') }), h('p', { class: 'dm-help', text: t('modelquality.help') }),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('modelquality.run'), icon: 'list-checks', size: 'sm', loading: s.busy === 'load', title: t('modelquality.run.tip'), 'data-model-quality-run': '', onClick: load }),
            ui.button({ label: t('modelquality.save'), icon: 'file-text', size: 'sm', loading: s.busy === 'save', title: t('modelquality.save.tip'), 'data-model-quality-save': '', onClick: save })),
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null,
          s.got ? h('p', { class: 'dm-help dm-small', 'data-model-quality-summary': '', text: quality.summaryLine(s.got) }) : null,
          s.got ? h('ul', { class: 'dm-stack-xs' }, s.got.rows.map((r) => h('li', { 'data-model-quality-row': r.id, 'data-state': r.state },
            h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-small', text: r.name }), h('dm-badge', { kind: BADGE[r.state], text: t('modelquality.state.' + r.state) })),
            h('p', { class: 'dm-help dm-xs', text: [r.text, r.at ? i18n.formatDateTime(r.at) : '', r.old ? t('modelquality.old') : ''].filter(Boolean).join(' · ') })))) : null);
      }
      draw();
      // Read anew each time the card is shown: the checks may have run since.
      return { el, load, shown: load };
    }

    /** The card of a table that is a matrix. @param {any} ds @returns {HTMLElement} */
    function matrixCard(ds) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'loin-matrix' }, h('h3', { text: t('loin.matrix.title') }));
      matrix.checkDataset(ds.id).then((found) => {
        el.append(h('p', { class: 'dm-help', text: t(found.length ? 'loin.matrix.help' : 'loin.matrix.ok') }));
        if (found.length) el.append(h('ul', { class: 'dm-stack-xs' }, found.map((f) => h('li', { class: 'dm-small', 'data-loin-matrix-finding': f.code },
          t('loin.matrix.' + f.code, { n: i18n.formatNumber(f.rows.length) }) + ' ' + t('loin.matrix.rows', { rows: f.rows.slice(0, NAMED).join(', ') + (f.rows.length > NAMED ? ' …' : '') })))));
      }).catch((err) => { el.append(h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); });
      return el;
    }
    return { reportCard, matrixCard };
  });
})();
