// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Sikt längs väg in Kontrollera (P-1945), shown when the model has an IfcAlignment: what is asked for, the speed and what may hide
 * the sight are the person's choices, and the stretches where the sight is too short come as a list of checks (ui/kinds/check-list,
 * analysis/line-sight) with a diagram of the sight and the need by station. The road is coloured by the sight in 3D (viz/line-strip), the
 * eyes are a table, and the findings can be sent as issues (ui/share/defect-send). On the person's press the sight lines of a crossing are
 * saved in the model as IfcAnnotation with Pset_AnnotationLineOfSight (P-2150), a step that can be undone; nothing else changes it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/sight-card', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/kinds/check-list', 'ui/kinds/line-diagram', 'analysis/line-sight', 'data/datasets', 'viz/line-strip', 'ui/consent-way'], (base, basic, _collapsible, checkList, lineDiagram, sight, datasets, strip, consentWay) => {
    const { h, t, i18n } = base;
    const fmt = (/** @type {number} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    /** What a person chose last for a model: the card is made anew when the model is changed (G754). @type {Map<string, any>} */ const chosen = new Map();
    /** The most issues offered at a time, the worst first. */ const MOST = 50;

    /** The sight and the need by station for one way of travel. @param {any[]} seen @param {string} label */
    function diagram(seen, label) {
      const high = Math.max(10, ...seen.map((x) => Math.max(x.sight, x.need || 0)));
      return lineDiagram.draw(seen, { small: true, label, name: 'data-sight-diagram', x: (q) => q.d, short: (q) => q.state === 'short', low: 0, high: high * 1.05, ends: [sight.stationOf(seen[0].station), sight.stationOf(seen[seen.length - 1].station)],
        ticks: [0, high].map((v) => ({ v, text: fmt(v) })), lines: [{ of: (q) => q.need, class: 'dm-sketch-axis' }, { of: (q) => q.sight, class: 'dm-sketch-line' }] });
    }

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>, choices: any}|null} null without a line in the model */
    function create(ctx, ds) {
      if (!sight.offered(ds)) return null;
      const { ui, store, shell } = ctx; const c = Object.assign({}, sight.DEFAULTS, chosen.get(ds.id)); chosen.set(ds.id, c); const s = { lines: /** @type {any[]} */ ([]), saving: false, saved: 0, error: '' }; let card = /** @type {any} */ (null);
      const redraw = () => { const old = card.el.querySelector('[data-sight-choices]'); if (old) old.replaceWith(options()); };
      const number = (/** @type {string} */ key, /** @type {any} */ attrs) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ type: 'number', step: '0.1', label: t('sight.' + key), help: t(`sight.${key}.help`), 'data-sight-field': key }, attrs)));
        el.value = String(c[key]); el.addEventListener('change', () => { const v = Number(String(el.value).replace(',', '.')); if (String(el.value).trim() && Number.isFinite(v)) c[key] = Math.max(Number(attrs.min), Math.min(Number(attrs.max), v)); el.value = String(c[key]); }); return el;
      };
      const pick = (/** @type {string} */ key, /** @type {Array<{value: string, label: string}>} */ list, /** @type {(v: string) => void} */ set, more = {}) => basic.select(t('sight.' + key), list, String(c[key]), (v) => { set(v); redraw(); }, Object.assign({ 'data-sight-field': key }, more));
      const toggle = (/** @type {string} */ key) => { const el = /** @type {any} */ (h('dm-switch', { label: t('sight.' + key), title: t(`sight.${key}.tip`), 'data-sight-field': key })); el.checked = !!c[key]; el.addEventListener('change', () => { c[key] = !!el.checked; }); return el; };
      /** The heights go with what is seen and the speed, until the person writes others. */
      const heights = () => { const got = sight.heightsOf(c.kind); if (got) Object.assign(c, got); };
      function options() {
        const crossing = c.kind === 'crossing'; const need = c.kind === 'own' ? null : sight.needOf(c); const accepted = sight.acceptedOf(c);
        const said = c.kind === 'own' ? '' : need === null ? t('sight.speed.none') : accepted ? t('sight.speed.accepted', { m: fmt(need), least: fmt(accepted) }) : t(crossing || c.kind === 'bus' || c.kind === 'overtake' ? 'sight.speed.need' : 'sight.speed.level', { m: fmt(need) });
        return h('div', { class: 'dm-stack-sm', 'data-sight-choices': '' },
          h('div', { class: 'dm-field-grid' }, s.lines.length > 1 ? pick('line', s.lines.map((x) => ({ value: x.key, label: x.name })), (v) => { c.line = v; if (c.other === v) c.other = ''; }) : null,
            pick('kind', sight.KINDS.map((k) => ({ value: k, label: t('sight.kind.' + k) })), (v) => { c.kind = v; heights(); }, { help: t('sight.kind.help.' + c.kind) }),
            crossing && s.lines.length > 2 ? pick('other', s.lines.filter((x) => x.key !== c.line).map((x) => ({ value: x.key, label: x.name })), (v) => { c.other = v; }) : null,
            c.kind === 'own' ? number('need', { min: '5', max: '2000', step: '1' }) : pick('speed', sight.SPEEDS.map((v) => ({ value: String(v), label: t('sight.speed.of', { v }) })), (v) => { c.speed = Number(v); heights(); }, { help: said }),
            crossing ? number('back', { min: String(sight.BACK_LEAST), max: '100' }) : null, number('eye', { min: '0.2', max: '5' }), number('object', { min: '0', max: '5', step: '0.05' }), number('left', { min: '0', max: '60' }), number('right', { min: '0', max: '60' }), crossing ? null : number('every', { min: '1', max: '100', step: '1' })),
          h('div', { class: 'dm-row-wrap' }, toggle('ground'), toggle('parts')));
      }
      async function table(/** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('sight.title')}` }); if (!name) return;
        try {
          const made = sight.tableOf(r); const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t('sight.table.about', { line: r.line.name, source: sight.sourceOf(r.choices.kind) }) });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok'); ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      async function send(/** @type {any} */ r) {
        const defects = sight.defectsOf(r).slice(0, MOST);
        try { await (await D.ensure(['share'], () => D.require('ui/share/defect-send'))).open(ctx, ds, { defects, approved: [], program: '', application: String((ds.model && ds.model.application) || '') }); } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      /** The sight lines of a crossing, saved in the model. @param {any} r */
      async function save(r) {
        if (s.saving) return; const draw = () => { const now = card.el.querySelector('[data-sight-lines]'); if (now) now.replaceWith(saving(r)); }; s.saving = true; s.error = ''; s.saved = 0; draw();
        try {
          const { lines } = await D.require('analysis/line-clearance').linesOf(ds.id); const line = lines.find((x) => x.key === r.line.key); if (!line) throw new Error(t('sight.err.noline'));
          await D.ensure(['ai-tools', 'recipes']); const tools = D.require('ai/write-tools'); const cs = tools.create(ds.id); const call = (/** @type {string} */ tool, /** @type {any} */ args) => { const got = tools.call(cs, tool, args); if (got && got.error) throw new Error(String(got.error)); return got; };
          const views = sight.viewsOf(r);
          for (const v of views) {
            const made = call('create_line', Object.assign({ name: t('sight.lines.name.' + v.from, { line: r.line.name }), description: t('sight.lines.about', { eye: fmt(r.choices.eye, 2), object: fmt(r.choices.object, 2), speed: fmt(r.choices.speed), source: sight.sourceOf(r.choices.kind) }) }, v.line, { element: line.id }));
            call('set_properties', { ids: [made.ref], pset: 'Pset_AnnotationLineOfSight', properties: Object.entries(v.properties).map(([name, value]) => ({ name, value })) });
          }
          await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)), provenance: JSON.stringify({ card: 'sight', line: r.line.name, source: sight.sourceOf(r.choices.kind), at: new Date().toISOString() }), changeset_id: cs.id });
          s.saved = views.length; ui.toast.show(t('sight.lines.saved', { n: s.saved }), { kind: 'ok' });
        } catch (err) { s.error = String((err && err.message) || err); }
        s.saving = false; draw();
      }
      /** The button that saves the sight lines, and how it went. @param {any} r */
      function saving(r) {
        return h('div', { class: 'dm-stack-xs', 'data-sight-lines': '' },
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('sight.lines'), icon: 'save', size: 'sm', loading: s.saving, title: t('sight.lines.tip'), 'data-sight-save': '', onClick: () => save(r) })),
          s.error ? [h('p', { class: 'dm-error dm-small', role: 'alert', 'data-sight-saveerror': '', text: s.error }), consentWay.button(s.error, () => save(r))] : null,
          s.saved ? h('p', { class: 'dm-small', role: 'status', 'data-sight-saved': String(s.saved), text: t('sight.lines.saved', { n: s.saved }) }) : null);
      }
      /** The road in 3D, coloured by how the sight fares in one way of travel. @param {any} r @param {number} dir */
      async function show(r, dir) {
        try { const { lines } = await D.require('analysis/line-clearance').linesOf(ds.id); const line = lines.find((x) => x.key === r.line.key); if (!line) throw new Error(t('sight.err.noline')); strip.keep(ds.id, strip.paintOf(line.line, r.seen.filter((x) => x.dir === dir), r.choices), { title: t('sight.strip', { way: t(dir > 0 ? 'sight.way.ahead' : 'sight.way.back') }), ok: t('sight.strip.ok'), short: t('sight.strip.short'), none: t('sight.strip.none') }); D.require('data/open-in').open({ store, shell }, ds.id, { openModelView: '3d' }); } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      /** Under the checks: the diagrams, what was not tried and what can be done with the answer. @param {any} r */
      function note(r) {
        const help = (/** @type {string} */ text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text }); const crossing = r.choices.kind === 'crossing'; const ways = crossing ? [] : [1, -1].map((dir) => ({ dir, seen: r.seen.filter((x) => x.dir === dir) })).filter((w) => w.seen.length > 1);
        return h('div', { class: 'dm-stack-xs' },
          ways.length ? h('div', { class: 'dm-stack-xs' }, ways.map((w) => h('div', { class: 'dm-stack-xs', 'data-sight-way': String(w.dir) }, h('h4', { class: 'dm-small', text: t(w.dir > 0 ? 'sight.way.ahead' : 'sight.way.back') }), diagram(w.seen, t('sight.diagram', { way: t(w.dir > 0 ? 'sight.way.ahead' : 'sight.way.back'), least: fmt(Math.min(...w.seen.filter((x) => x.by !== -2).map((x) => x.sight), Infinity) === Infinity ? 0 : Math.min(...w.seen.filter((x) => x.by !== -2).map((x) => x.sight))) })), h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('sight.show'), icon: 'box', size: 'sm', title: t('sight.show.tip'), 'data-sight-show': String(w.dir), onClick: () => show(r, w.dir) }))))) : null,
          crossing ? h('ul', { class: 'dm-stack-xs', 'data-sight-crossing': '' }, r.seen.map((x) => h('li', { class: 'dm-small', 'data-sight-eye': `${x.from}/${x.dir}`, 'data-sight': x.sight.toFixed(2) }, h('strong', { text: t('sight.state.' + x.state) }), ' ', t('sight.found', { sight: fmt(x.sight), need: x.need === null ? '–' : fmt(x.need), at: t('sight.at.' + x.from + (x.dir > 0 ? '.ahead' : '.back')), by: sight.endOf(x) })))) : ways.length ? help(t('sight.diagram.help')) : null,
          r.none ? h('p', { class: 'dm-warn dm-small', 'data-sight-none': '', text: t('sight.speed.none') }) : null,
          r.noground ? h('p', { class: 'dm-warn dm-small', 'data-sight-noground': '', text: t('sight.noground') }) : null,
          r.wider ? help(t('sight.wider', { m: fmt(Math.ceil(r.wider)) }), { 'data-sight-wider': '' }) : null, r.untold ? help(t('sight.untold', { n: fmt(r.untold) }), { 'data-sight-untold': String(r.untold) }) : null, r.accepted && r.stretches.length ? help(t('sight.accepted', { m: fmt(r.accepted) })) : null, r.bodiless ? help(t('sight.bodiless', { n: fmt(r.bodiless) })) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('sight.table'), icon: 'table', size: 'sm', title: t('sight.table.tip'), 'data-sight-table': '', onClick: () => table(r) }), r.stretches.length ? ui.button({ label: t('sight.send'), icon: 'circle-alert', size: 'sm', title: t('sight.send.tip', { n: MOST }), 'data-sight-send': '', onClick: () => send(r) }) : null),
          crossing && sight.viewsOf(r).length ? saving(r) : null,
          help(t('sight.judge', { source: sight.sourceOf(r.choices.kind) })));
      }
      card = checkList.create(ctx, ds, { name: 'sight', key: 'sight', icon: 'eye', options, detail: (_c, x) => sight.detailOf(x),
        run: async (id) => { const r = await sight.run(id, Object.assign({}, c)); s.saved = 0; s.error = ''; s.lines = r.lines; c.line = r.line.key; c.other = r.choices.other; return r; },
        summary: (r) => t(r.choices.kind === 'crossing' ? 'sight.summary.crossing' : 'sight.summary', { line: r.line.name, other: r.line.other, length: fmt(r.line.length), n: fmt(r.seen.length), s: fmt(r.seconds, 1) }),
        restored: (r) => { Object.assign(c, r.choices); s.lines = r.lines || []; }, note });
      return Object.assign(card, { choices: c });
    }
    return { create, diagram };
  });
})();
