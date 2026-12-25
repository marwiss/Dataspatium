// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Återbruk (P-2005), a section of Loggbok in Bearbeta: what is to be taken down, lies in a stock or has been assessed, with its condition, size, fastening,
 * hazardous substances and photos (analysis/reuse). *Till återbrukslager* puts the chosen elements in an IfcInventory and enters the move, *Ta ut ur lagret* takes them out (P-2154), *Ange skick* writes their
 * condition and enters it in the diary with photos, and *Skapa tabell* makes a dataset of the list, which is reviewed before it is shared, as others are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-reuse', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'ui/bearbeta/log-timeline', 'data/log-files', 'data/datasets', 'platform/files'], (base, basic, overlays, opForm, logTimeline, logFiles, datasets, files) => {
    const { h, t, i18n, replace } = base; const MOST = 200;
    /** @param {{name?: () => string, datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], picked?: () => number[], mark?: (ids: number[]) => void, leadTo?: (made: any) => any}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), rows: /** @type {any[]|null} */ (null), open: '', error: '', busy: false, files: /** @type {any[]} */ ([]) };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-reuse': '' }); const filesEl = h('div', { class: 'dm-row-wrap' }); let form = /** @type {any} */ (null); let turn = 0; const part = () => D.require('analysis/reuse');
      const id = () => (options.datasetId ? options.datasetId() : ''); const ops = () => (options.ops ? options.ops() : []); const picked = () => Array.from(new Set((options.picked ? options.picked() : []).map(Number))); const can = () => !!options.addAll && !!s.read && !s.read.old && !!s.rows;
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.rows = null; s.error = ''; render(); const model = id(); if (!model) return;
        try { const got = await D.ensure(['analysera'], () => part().gather(model, read)); if (my !== turn || s.gone) return; s.rows = got.rows; } catch (err) { if (my !== turn) return; s.error = String((err && err.message) || err); }
        render();
      }
      const field = (key, more = {}) => Object.assign({ key, label: t('logbook.reuse.' + key), tip: t(`logbook.reuse.${key}.tip`) }, more); const shut = () => { s.open = ''; s.files = []; };
      const toggle = (what) => () => { const same = s.open === what; shut(); if (!same) s.open = what; render(); };
      async function put(/** @type {any[]} */ steps) { const out = options.addAll ? await options.addAll(steps) : null; return !out || out.refused ? (out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps')) : ''; }
      const done = (/** @type {string} */ error, /** @type {string} */ said) => { if (error) return error; shut(); render(); overlays.toast.show(said, { kind: 'ok' }); return ''; };
      function drawFiles() {
        replace(filesEl, basic.button({ label: t('logbook.form.attach'), icon: 'upload', size: 'sm', title: t('logbook.form.attach.tip'), 'data-log-reuse-attach': '', onClick: async () => { for (const f of await files.pick({ accept: 'image/*,.pdf,.docx,.xlsx,.txt', multiple: true })) s.files.push({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }); drawFiles(); } }),
          s.files.map((f, i) => basic.button({ label: f.name, icon: 'x', size: 'sm', variant: 'ghost', title: t('logbook.form.detach', { name: f.name }), onClick: () => { s.files.splice(i, 1); drawFiles(); } })));
      }
      function stockForm() {
        const stocks = part().stocksOf(s.read);
        return opForm.create({ name: 'log-reuse-stock', grid: true, label: t('logbook.reuse.stock.set'), tip: t('logbook.reuse.stock.set.tip'), icon: 'plus', values: { stock: stocks[0] ? stocks[0].guid : '', name: '', day: i18n.formatDate(), about: '' },
          fields: [field('stock', { type: 'select', redraw: true, options: () => stocks.map((g) => ({ value: g.guid, label: g.name || g.guid })).concat({ value: '', label: t('logbook.reuse.stock.new') }) }), field('name', { shown: (v) => !v.stock }), field('day', { type: 'date' }), Object.assign(field('place'), { key: 'about' })],
          go: async (v) => { const ids = picked(); if (!ids.length) return t('logbook.reuse.err.pick'); return done(await put(part().stockSteps(s.read, ops(), v, ids)), t('logbook.reuse.stock.done', { n: ids.length })); } });
      }
      /** The stocks with something in them. */ const filled = () => part().stocksOf(s.read).filter((/** @type {any} */ g) => g.members.length);
      function takeForm() {
        // The stock that what is chosen lies in comes first.
        const stocks = filled(); const on = new Set(picked()); const first = stocks.find((g) => g.members.some((/** @type {number} */ x) => on.has(x))) || stocks[0];
        return opForm.create({ name: 'log-reuse-take', grid: true, label: t('logbook.reuse.take.set'), tip: t('logbook.reuse.stock.set.tip'), icon: 'check', values: { stock: first.guid, day: i18n.formatDate(), about: '' },
          fields: [Object.assign(field('from', { type: 'select', options: () => stocks.map((g) => ({ value: g.guid, label: g.name || g.guid })) }), { key: 'stock' }), field('day', { type: 'date' }), Object.assign(field('to'), { key: 'about' })],
          go: async (v) => { const ids = picked(); if (!ids.length) return t('logbook.reuse.err.pick'); const steps = part().takeSteps(s.read, ops(), v, ids); const n = steps.filter((x) => x.tool === 'set_group').reduce((sum, x) => sum + x.args.ids.length, 0); return done(await put(steps), t('logbook.reuse.take.done', { n })); } });
      }
      function conditionForm() {
        drawFiles();
        return opForm.create({ name: 'log-reuse-condition', grid: true, label: t('logbook.reuse.assess.set'), tip: t('logbook.reuse.assess.set.tip'), icon: 'check', values: { condition: '', day: i18n.formatDate(), about: '', hazard: '', substance: '', organisation: '' },
          fields: [field('condition'), field('day', { type: 'date' }), field('about'), field('hazard', { type: 'select', redraw: true, options: () => opForm.choices(['suspected', 'notfound'], (x) => t('logbook.reuse.hazard.' + x), t('logbook.reuse.hazard.none')) }), field('substance', { shown: (v) => !!v.hazard }), field('organisation')],
          go: async (v) => { const ids = picked(); if (!ids.length) return t('logbook.reuse.err.pick'); const steps = (kept) => part().conditionSteps(s.read, ops(), v, ids, kept); steps([]);
            return done(await logFiles.within(id(), s.files, (kept) => put(steps(kept))), t('logbook.reuse.assess.done', { n: ids.length })); } });
      }
      async function makeTable() {
        if (s.busy || !s.rows) return; s.busy = true; render();
        try {
          const made = await datasets.create(Object.assign({ name: t('logbook.reuse.table.name', { name: options.name ? options.name() : '' }), source: { kind: 'derived', beside: true, reuse: { datasetId: id() } } }, part().table(s.rows)));
          overlays.toast.show(t('logbook.reuse.table.done', { name: made.name }), { kind: 'ok', action: options.leadTo ? options.leadTo(made) : undefined });
        } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        s.busy = false; if (!s.gone) render();
      }
      const row = (/** @type {any} */ r) => { const p = part(); const name = r.name || r.type || r.cls; return h('tr', { 'data-log-reuse-row': r.guid },
        h('td', null, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('logbook.reuse.pick.tip'), onClick: () => { if (options.mark) options.mark([r.id]); }, text: name }), r.demolish ? h('span', { class: 'dm-muted', text: ` ${t('model.edit.props.status.DEMOLISH')}` }) : null, p.sizeText(r) ? h('div', { class: 'dm-muted dm-xs', 'data-log-reuse-size': '', text: p.sizeText(r) }) : null), h('td', { text: r.stock || '–' }),
        h('td', { 'data-tip': r.about || null, text: [r.condition || t('logbook.reuse.unknown'), r.day].filter(Boolean).join(', ') }), h('td', { 'data-log-reuse-held': r.held.join(' '), text: p.jointsText(r) }),
        h('td', { text: p.hazardText(r) }), h('td', null, r.photos.length ? logTimeline.documentsEl({ documents: r.photos.map((x) => Object.assign({ identification: '' }, x)) }, id()) : '–')); };
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (!s.read) { replace(el); return; }
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-reuse-error': '', text: s.error })); return; }
        if (!s.rows) { replace(el, h('dm-progress', { indeterminate: true, label: t('logbook.reuse.loading') })); return; }
        if (can()) form = s.open === 'stock' ? stockForm() : s.open === 'take' && filled().length ? takeForm() : s.open === 'assess' ? conditionForm() : null; const waits = ops().filter((op) => (op.tool === 'create_group' && op.ifc_class === 'IfcInventory') || (op.tool === 'set_group' && part().stocksOf(s.read).some((/** @type {any} */ g) => g.guid === op.id)) || (op.tool === 'set_properties' && op.pset === 'Pset_Condition')).length;
        const open = (what, icon) => basic.button({ label: t(s.open === what ? 'common.cancel' : 'logbook.reuse.' + what), icon: s.open === what ? 'x' : icon, size: 'sm', title: t(s.open === what ? 'logbook.upkeep.cancel.tip' : `logbook.reuse.${what}.open.tip`), ['data-log-reuse-' + what]: '', onClick: toggle(what) });
        replace(el, s.rows.length ? h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-log-reuse-rows': String(s.rows.length) }, h('thead', null, h('tr', null, ['name', 'stock', 'condition', 'joints', 'hazards', 'photos'].map((k) => h('th', { scope: 'col', text: t('logbook.reuse.col.' + k) })))), h('tbody', null, s.rows.slice(0, MOST).map(row))))
          : h('p', { class: 'dm-help dm-small', 'data-log-reuse-none': '', text: t('logbook.reuse.none') }),
        s.rows.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(s.rows.length - MOST) }) }) : null, waits ? h('p', { class: 'dm-help dm-small', 'data-log-reuse-waiting': '', text: t('logbook.reuse.waiting') }) : null,
        form ? h('p', { class: 'dm-help dm-small', text: t('logbook.reuse.on') }) : null, form ? form.el : null, form && s.open === 'assess' ? filesEl : null,
        h('div', { class: 'dm-row-wrap' }, can() ? open('stock', 'package') : null, can() && filled().length ? open('take', 'upload') : null, can() ? open('assess', 'pencil') : null, s.rows.length ? basic.button({ label: t('logbook.reuse.table'), icon: 'table', size: 'sm', loading: s.busy, title: t('logbook.reuse.table.tip'), 'data-log-reuse-table': '', onClick: () => { void makeTable(); } }) : null));
      }
      return { el, state: s, show, render, makeTable, form: () => form, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'reuse', title: 'logbook.reuse.title', create };
  });
})();
