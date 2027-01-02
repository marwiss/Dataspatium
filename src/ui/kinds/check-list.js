// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A card in Kontrollera with a list of checks of a model, on the button: Modellhälsa (UL-124, analysis/model-health)
 * and Designkontroller (P-404, analysis/design-checks), Efter import (P-300, analysis/import-checks), and, with Python, Misstänkt fel klass (P-2723). The checks that fail come first by severity, each folded with its count, why
 * it matters, how it is put right, the first examples and a button that marks its elements in Bearbeta's model view; then the checks
 * that only inform and the passed in one line.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/check-list', ['ui/base', 'ui/collapsible', 'data/selection', 'analysis/model-health', 'ui/kinds/check-memory', 'data/ifc-validation', 'ui/consent-way'], (base, _collapsible, selection, health, memory, validation, consentWay) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 5;
    const BADGE = { critical: 'error', major: 'warn', minor: 'accent', info: null };
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    const { triedOf } = validation;

    /**
     * A card's result as a dataset of its own, under a name the person gives: `made` its `title` in the name offered, the table and,
     * when it is not derived from the model alone, its `source`. Every card's button for a table comes here.
     * @param {any} ctx shell context @param {any} ds the model @param {{title: string, columns: any[], rows: any[][], description: string, source?: any}} made @returns {Promise<any>} the dataset, null when left
     */
    async function saveTable({ ui, store, shell }, ds, made) {
      const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${made.title}` }); if (!name) return null;
      try {
        const meta = await D.require('data/datasets').create({ name, columns: made.columns, rows: made.rows, source: made.source || { kind: 'derived', from: ds.id }, description: made.description });
        const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok');
        ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        return meta;
      } catch (err) { D.require('ui/overlays').failed(shell, err); return null; }
    }

    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @param {{name: string, key: string, icon: string, run: (id: string) => Promise<any>, summary: (r: any) => string,
     *   detail?: (check: any, example: any) => string, options?: () => any, note?: (r: any) => any, fix?: (check: any) => string, rows?: (check: any) => any, restored?: (r: any) => void, table?: (r: any) => {columns: any[], rows: any[][], description: string}, parts?: Array<{id: string, title: string, has: (check: any) => boolean}>}} o `parts`: headings the found checks stand under; `name`: the card's name, also in
     *   its data attributes; `key`: the prefix of its texts; `detail`: what the check found in words; `options`: the person's choices,
     *   `note`: what follows the list; `fix`: a check's advice when not the text's own, `rows`: what stands under its examples (P-300); `restored`: told of a kept answer before it is shown (ui/kinds/check-memory); `table`: its findings as a table, which a button saves as a dataset; the counts are kept with the model's latest results under `name`
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds, o) {
      const at = (what, value = '') => ({ ['data-' + o.name + (what ? '-' + what : '')]: value });
      const word = (id) => t(`${o.key}.${id}`);
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': o.name });
      const s = { busy: false, error: '', result: /** @type {any} */ (null) };

      const run = () => memo.start();
      async function mark(c) {
        const where = health.whereOf(c);
        const made = where ? await selection.setFromWhere(ds.id, where, [], `${word(c.id)} (${c.id})`) : null;
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: fmt(made.rowids.length) }), { kind: 'ok' });
        // A finding that is a place in a large element is pointed out there (ui/bearbeta/spot-marks, G691).
        const spots = o.spots ? o.spots(c) : [];
        D.require('data/open-in').open({ store, shell }, ds.id, spots.length ? { openModelSpots: { datasetId: ds.id, spots } } : undefined);
      }
      /** One example as a line: class, name, GlobalId or STEP id, and what the check found. */
      function line(c, x) {
        const detail = o.detail ? o.detail(c, x) : x.detail || '';
        return [x.typ, x.namn, x.guid || (x.id !== null ? '#' + x.id : ''), detail].filter(Boolean).join(' · ');
      }
      function found(c) {
        const box = /** @type {any} */ (h('dm-collapsible', { heading: `${word(c.id)} (${c.id})`, count: t('checklist.found', { n: c.count }), closed: '', ...at('check', c.id), ...at('count', String(c.count)), ...at('severity', c.severity) },
          h('div', { class: 'dm-stack-xs' },
            h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: BADGE[c.severity], text: t('modelhealth.severity.' + c.severity) })),
            h('p', { class: 'dm-help dm-xs', text: t(health.wordKey(o.key, c, 'why')) }),
            h('p', { class: 'dm-small', ...at('fix', c.id), text: o.fix ? o.fix(c) : t(health.wordKey(o.key, c, 'fix')) }),
            h('ul', { class: 'dm-stack-xs' }, c.examples.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', ...at('example', x.id === null ? '' : String(x.id)), text: line(c, x) }))),
            c.count > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(c.count - SHOWN) }) }) : null,
            o.rows ? o.rows(c) : null,
            health.whereOf(c) ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', size: 'sm', title: t('modelhealth.mark.hint'), ...at('mark', c.id), onClick: () => mark(c) })) : null)));
        return box;
      }
      function draw() {
        const r = s.result;
        const shown = r ? r.checks.filter((c) => c.status === 'fail' || c.status === 'info') : [];
        const passed = r ? r.checks.filter((c) => c.status === 'pass') : [];
        replace(el,
          h('h3', { text: t(o.key + '.title') }),
          h('p', { class: 'dm-help', text: t(o.key + '.help') }),
          o.options ? o.options(r) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t(o.key + '.run'), icon: o.icon, size: 'sm', loading: s.busy, title: t(o.key + '.run.hint'), ...at('run'), onClick: run })),
          s.error ? h('p', { class: 'dm-error dm-small', ...at('error'), text: s.error }) : null, consentWay.button(s.error, run),
          r ? h('p', { class: 'dm-help dm-small', ...at('summary'), text: o.summary(r) }) : null,
          r ? h('div', { class: 'dm-row-wrap', ...at('counts', health.SEVERITIES.map((x) => r.counts[x]).join(',')) },
            health.SEVERITIES.filter((x) => r.counts[x]).map((x) => h('dm-badge', { kind: BADGE[x], text: t('checklist.checks', { severity: t('modelhealth.severity.' + x), n: r.counts[x] }) })),
            shown.length || r.checks.some((c) => c.status === 'unread') ? null : !triedOf(r).tried ? h('dm-badge', { text: t('modelquality.state.empty') }) : h('dm-badge', { kind: 'ok', text: t('modelhealth.none') })) : null,
          o.parts ? o.parts.flatMap((p) => { const own = shown.filter(p.has); return own.length ? [h('h4', { ...at('part', p.id), text: p.title }), ...own.map(found)] : []; }) : shown.map(found),
          passed.length ? h('p', { class: 'dm-help dm-xs', ...at('passed', passed.map((c) => c.id).join(',')), text: t((o.passed && o.passed(r)) || 'modelhealth.passed', { list: passed.map((c) => `${word(c.id)} (${c.id})`).join(' · ') }) }) : null,
          r && o.table && shown.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('checklist.table.hint'), ...at('table'), onClick: () => saveTable(ctx, ds, { title: t(o.key + '.title'), ...o.table(r) }) })) : null,
          r && o.note ? o.note(r) : null);
      }
      draw();
      const memo = memory.of(el, ds, o.name, { state: s, draw, shell, read: () => o.run(ds.id),
        done: (r) => { const n = r.checks.filter((c) => c.status === 'fail').length; shell.log(t(o.key + '.done', { n: fmt(n), s: fmt(r.seconds) }), n ? 'warn' : 'ok'); },
        found: (r) => ({ checks: r.checks.filter((c) => c.count).map((c) => ({ id: c.id, severity: c.severity, count: c.count })), ...(r.exempt ? { exempt: r.exempt } : {}), ...triedOf(r) }),
        kept: (r) => { if (o.restored) o.restored(r); return r; } });
      return { el, state: s, run };
    }

    /**
     * A line that says what the answer is for when it is not what is chosen now (P-3308). @param {Record<string, string>} attrs @param {string} button the run's label
     * @param {() => string} of what the answer is for, '' when that is what is chosen @returns {{el: HTMLElement, look: () => void}} `look` when a choice changes
     */
    function otherChoice(attrs, button, of) {
      const el = h('p', { class: 'dm-warn dm-small', role: 'status', ...attrs });
      const look = () => { const what = of(); el.hidden = !what; el.textContent = what ? t('checklist.other', { what, button }) : ''; };
      look(); return { el, look };
    }

    return { create, saveTable, otherChoice };
  });
})();
