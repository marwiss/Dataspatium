// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Fri höjd längs väg in Kontrollera (P-1942), shown when the model has an IfcAlignment: what is passed under, the carriageway's width
 * and crossfall are the person's choices, and the parts over and in the road come as a list of checks (ui/kinds/check-list,
 * analysis/line-clearance) that mark their elements in 3D. The faults can be sent as issues (ui/share/defect-send), the parts passed are a
 * table, and on the person's press the space tried is saved in the model as an IfcVirtualElement CLEARANCE, a step that can be undone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/clearance-card', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/line-clearance', 'data/datasets', 'data/selection', 'ui/consent-way'], (base, basic, _collapsible, checkList, clearance, datasets, selection, consentWay) => {
    const { h, t, i18n } = base;
    const fmt = (/** @type {number} */ n, d = 2) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    /** What a person chose last for a model: the card is made anew when the model is changed, as when the space is saved in it (G754). @type {Map<string, any>} */ const chosen = new Map();
    /** How many of the parts passed are named. */
    const SHOWN = 10; /** The most issues offered at a time, the worst first. */ const MOST = 50;

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>, choices: any}|null} null without a line in the model */
    function create(ctx, ds) {
      if (!clearance.offered(ds)) return null;
      const { ui, store, shell } = ctx; const c = Object.assign({}, clearance.DEFAULTS, chosen.get(ds.id)); chosen.set(ds.id, c); const s = { lines: /** @type {any[]} */ ([]), saving: false, saved: '', error: '' };
      let card = /** @type {any} */ (null);
      const redraw = () => { const old = card.el.querySelector('[data-clearance-choices]'); if (old) old.replaceWith(options()); };
      const number = (/** @type {string} */ key, /** @type {any} */ attrs) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ type: 'number', step: '0.1', label: t('clearance.' + key), help: t(`clearance.${key}.help`), 'data-clearance-field': key }, attrs)));
        el.value = String(c[key]); el.addEventListener('change', () => { const v = Number(String(el.value).replace(',', '.')); if (String(el.value).trim() && Number.isFinite(v)) c[key] = Math.max(Number(attrs.min), Math.min(Number(attrs.max), v)); el.value = String(c[key]); }); return el;
      };
      const pick = (/** @type {string} */ key, /** @type {Array<{value: string, label: string}>} */ list, more = {}) => basic.select(t('clearance.' + key), list, String(c[key]), (v) => { c[key] = v; redraw(); }, Object.assign({ 'data-clearance-field': key }, more));
      function options() {
        const unmarked = () => c.only && !selection.whereOf(ds.id); const how = h('p', { class: 'dm-help dm-small', 'data-clearance-only-how': '', text: t('clearance.only.none') }); how.hidden = !unmarked();
        const only = /** @type {any} */ (h('dm-switch', { label: t('clearance.only'), title: t('clearance.only.tip'), 'data-clearance-only': '' })); only.checked = !!c.only; only.addEventListener('change', () => { c.only = !!only.checked; how.hidden = !unmarked(); });
        return h('div', { class: 'dm-stack-sm', 'data-clearance-choices': '' },
          h('div', { class: 'dm-field-grid' }, s.lines.length > 1 ? pick('line', s.lines.map((x) => ({ value: x.key, label: x.name }))) : null,
            pick('kind', clearance.KINDS.map((k) => ({ value: k, label: clearance.NEEDS[k] ? t('clearance.kind.of', { name: t('clearance.kind.' + k), m: fmt(clearance.NEEDS[k], 1) }) : t('clearance.kind.' + k) })), { help: t(c.kind === 'auto' ? 'clearance.kind.auto.help' : c.kind === 'wire' || c.kind === 'phase' ? 'clearance.kind.wire.help' : 'clearance.kind.help') }),
            c.kind === 'own' ? number('need', { min: '0.5', max: '30' }) : null, number('left', { min: '0', max: '60' }), number('right', { min: '0', max: '60' }), number('beside', { min: String(clearance.BESIDE), max: '20' }),
            number('snow', { min: '0', max: '2', step: '0.05' }), number('fall', { min: '0', max: '20' }), pick('way', ['both', 'left', 'right'].map((v) => ({ value: v, label: t('clearance.way.' + v) })))),
          only, how);
      }
      async function table(/** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('clearance.title')}` });
        if (!name) return;
        try {
          const made = clearance.tableOf(r); const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t('clearance.table.about', { line: r.line.name, source: clearance.SOURCE }) });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      /** The faults as issues, on the model's server or in a BCF file, through the review before sharing. @param {any} r */
      async function send(r) {
        const defects = clearance.defectsOf(r).slice(0, MOST);
        try { await (await D.ensure(['share'], () => D.require('ui/share/defect-send'))).open(ctx, ds, { defects, approved: [], program: '', application: String((ds.model && ds.model.application) || '') }); } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      /** The space tried, saved in the model. @param {any} r @param {HTMLElement} at */
      async function save(r, at) {
        if (s.saving) return;
        s.saving = true; s.error = ''; s.saved = ''; at.replaceWith(saving(r));
        try {
          const { lines } = await clearance.linesOf(ds.id); const line = lines.find((x) => x.key === r.line.key); if (!line) throw new Error(t('clearance.err.noline'));
          const step = clearance.spaceStep(r, clearance.mostOf(r.choices, line.line)); const road = ((ds.model && ds.model.facilities) || []).find((/** @type {any} */ x) => x.guid && /^IfcRoad$/i.test(x.type)); if (road) step.args.storey = road.guid;
          await D.ensure(['ai-tools', 'recipes']); const tools = D.require('ai/write-tools'); const cs = tools.create(ds.id); const got = tools.call(cs, step.tool, step.args); if (got && got.error) throw new Error(String(got.error));
          await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)), provenance: JSON.stringify({ card: 'clearance', line: r.line.name, source: clearance.SOURCE, at: new Date().toISOString() }), changeset_id: cs.id });
          s.saved = step.args.name; ui.toast.show(t('clearance.space.saved', { name: s.saved }), { kind: 'ok' });
        } catch (err) { s.error = String((err && err.message) || err); }
        s.saving = false; const now = card.el.querySelector('[data-clearance-space]'); if (now) now.replaceWith(saving(r));
      }
      const fits = /^IFC4X3/i.test(String((ds.model && ds.model.schema) || ''));
      /** The button that saves the space, and how it went. @param {any} r */
      function saving(r) {
        const box = h('div', { class: 'dm-stack-xs', 'data-clearance-space': '' });
        // By the part's class the need differs from part to part, so there is no one space to save.
        const why = !fits ? t('clearance.space.schema') : r.choices.kind === 'auto' ? t('clearance.space.auto') : '';
        box.append(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('clearance.space'), icon: 'save', size: 'sm', loading: s.saving, disabled: !!why, title: t('clearance.space.tip'), 'data-clearance-save': '', onClick: () => save(r, box) })));
        if (why) box.append(h('p', { class: 'dm-help dm-xs', text: why }));
        if (s.error) box.append(...[h('p', { class: 'dm-error dm-small', role: 'alert', 'data-clearance-error': '', text: s.error }), consentWay.button(s.error, () => save(r, box))].filter(Boolean));
        if (s.saved) box.append(h('p', { class: 'dm-small', role: 'status', 'data-clearance-saved': '', text: t('clearance.space.saved', { name: s.saved }) }));
        return box;
      }
      /** Under the checks: the parts passed under with their heights, what is not tried and what can be done with the answer. @param {any} r */
      function note(r) {
        const over = r.passed.filter((x) => x.state === 'ok' || x.state === 'low'); const faults = r.passed.some((x) => x.state === 'in' || x.state === 'low'); const help = (/** @type {string} */ text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text });
        return h('div', { class: 'dm-stack-xs' },
          over.length ? h('ul', { class: 'dm-stack-xs', 'data-clearance-passed': String(over.length) }, over.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-clearance-of': String(x.id), 'data-free': x.free.toFixed(3) }, h('strong', { text: x.namn || x.typ }), ' ', clearance.detailOf(x)))) : null,
          over.length > SHOWN ? help(t('kontrollera.classes.more', { n: fmt(over.length - SHOWN) })) : null,
          r.looked ? null : help(t('clearance.nothing'), { 'data-clearance-nothing': '' }),
          r.cut ? h('p', { class: 'dm-warn dm-small', 'data-clearance-cut': '', text: t('clearance.cut') }) : null,
          r.bodiless ? help(t('clearance.bodiless', { n: fmt(r.bodiless) })) : null,
          h('div', { class: 'dm-row-wrap' }, r.passed.length ? ui.button({ label: t('clearance.table'), icon: 'table', size: 'sm', title: t('clearance.table.tip'), 'data-clearance-table': '', onClick: () => table(r) }) : null,
            faults ? ui.button({ label: t('clearance.send'), icon: 'circle-alert', size: 'sm', title: t('clearance.send.tip', { n: MOST }), 'data-clearance-send': '', onClick: () => send(r) }) : null),
          saving(r), help(t('clearance.judge', { source: clearance.SOURCE })));
      }
      card = checkList.create(ctx, ds, { name: 'clearance', key: 'clearance', icon: 'arrow-up-down', options, detail: (_c, x) => clearance.detailOf(x),
        run: async (id) => { const where = c.only ? selection.whereOf(id) : null; if (c.only && !where) throw new Error(t('clearance.only.none')); s.saved = ''; s.error = ''; const r = await clearance.run(id, Object.assign({}, c, { only: where || false })); s.lines = r.lines; c.line = r.line.key; return r; },
        summary: (r) => t('clearance.summary', { line: r.line.name, length: fmt(r.line.length, 0), n: fmt(r.looked), over: fmt(r.passed.length), s: fmt(r.seconds, 1) }),
        restored: (r) => { Object.assign(c, r.choices, { only: false }); s.lines = r.lines || []; }, note });
      return Object.assign(card, { choices: c });
    }
    return { create };
  });
})();
