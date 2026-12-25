// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Som byggt per sektion in Kontrollera (P-1959), shown when the model has an IfcAlignment and the workspace a point cloud, a
 * scanned surface or a table of measured points (P-2151): which of them, which surfaces, the width, the sections' length and the tolerance are the person's choices, and the
 * sections outside the tolerance come as a list of checks (ui/kinds/check-list, analysis/line-deviation) with a diagram along the line,
 * a section across, the road coloured in 3D and every section as a table. Nothing is changed in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/line-deviation-card', ['ui/base', 'ui/basic', 'ui/fields', 'ui/collapsible', 'ui/kinds/check-list', 'ui/kinds/line-diagram', 'analysis/line-deviation', 'analysis/line-sight', 'data/datasets', 'data/selection', 'viz/line-strip'], (base, basic, fields, _collapsible, checkList, diagram, deviation, sight, datasets, selection, strip) => {
    const { h, t, i18n } = base; const fmt = (/** @type {number} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    /** How many times larger than the heights the deviation is drawn in the section across. */ const TIMES = 10;

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>, choices: any}|null} null without a line in the model or a scan in the workspace */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx; const all = store.get().datasets; if (!deviation.offered(ds, all)) return null;
      const list = deviation.sourcesOf(all); const isTable = (/** @type {string} */ id) => deviation.isTable(list.find((d) => d.id === id)); const c = Object.assign({}, deviation.DEFAULTS, { cloudId: list[0].id }); const s = { lines: /** @type {any[]} */ ([]), at: 0 }; let card = /** @type {any} */ (null);
      /** `by`: how many of the field's units a metre is. */
      const number = (/** @type {string} */ key, /** @type {any} */ attrs, by = 1) => {
        return fields.ranged(h('dm-input', Object.assign({ type: 'number', label: t('linedev.' + key), help: t(`linedev.${key}.help`), 'data-linedev-field': key }, attrs)), { least: Number(attrs.min), most: () => Number(attrs.max), get: () => Math.round(c[key] * by * 1000) / 1000, set: (v) => { c[key] = v / by; } });
      };
      const pick = (/** @type {string} */ key, /** @type {Array<{value: string, label: string}>} */ of, more = {}) => basic.select(t('linedev.' + key), of, String(c[key]), (v) => { c[key] = v; }, Object.assign({ 'data-linedev-field': key }, more));
      /** The reach is a scan's, the least number of points a table's. */
      function options() {
        const reach = number('reach', { min: '1', max: '5000', step: '1' }, 1000); const few = number('few', { min: '1', max: '1000', step: '1' }); const fit = () => { reach.hidden = isTable(c.cloudId); few.hidden = !reach.hidden; }; fit();
        return h('div', { class: 'dm-field-grid', 'data-linedev-choices': '' }, basic.select(t('linedev.cloudId'), list.map((d) => ({ value: d.id, label: d.name })), String(c.cloudId), (v) => { c.cloudId = v; fit(); }, { 'data-linedev-field': 'cloudId' }), s.lines.length > 1 ? pick('line', s.lines.map((x) => ({ value: x.key, label: x.name }))) : null, pick('of', deviation.OF.map((v) => ({ value: v, label: t('linedev.of.' + v) })), { help: t('linedev.of.help') }),
        number('ok', { min: '1', max: '1000', step: '1' }, 1000), reach, few, number('length', { min: '1', max: '1000', step: '1' }), number('left', { min: '0', max: '100', step: '0.1' }), number('right', { min: '0', max: '100', step: '0.1' }));
      }
      async function table(/** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('linedev.title')}` }); if (!name) return;
        try {
          const made = deviation.tableOf(r); const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t(r.table ? 'linedev.table.about.points' : 'linedev.table.about', { line: r.line.name, cloud: r.cloud, ok: fmt(r.choices.ok * 1000, 1), reach: fmt(r.choices.reach * 1000, 1) }) });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok'); ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      /** The road in 3D, each section in the colour of its verdict. @param {any} r */
      async function show(r) {
        try {
          const { lines } = await D.require('analysis/line-clearance').linesOf(ds.id); const line = lines.find((x) => x.key === r.line.key); if (!line) throw new Error(t('linedev.err.noline'));
          strip.keep(ds.id, strip.paintOf(line.line, r.sections.map((x) => ({ d: x.d, state: x.state === 'outside' ? 'short' : x.state })), r.choices), { title: t('linedev.title'), ok: t('linedev.state.ok'), short: t('linedev.state.outside'), none: t('linedev.state.few') }); D.require('data/open-in').open({ store, shell }, ds.id);
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      /** The mean deviation along the line, with the tolerance on both sides. @param {any} r */
      function along(r) {
        const ok = r.choices.ok; const most = Math.max(ok * 1.5, ...r.sections.map((x) => Math.abs(x.mean || 0))) * 1.1; const mm = (/** @type {number} */ v) => deviation.signed(v);
        return diagram.draw(r.sections, { small: true, label: t('linedev.diagram', { line: r.line.name, ok: fmt(ok * 1000, 1) }), name: 'data-linedev-diagram', x: (x) => x.d, short: (x) => x.state === 'outside', half: (x) => (x.to - x.from) / 2, low: -most, high: most, ends: [sight.stationOf(r.sections[0].first), sight.stationOf(r.sections[r.sections.length - 1].last)],
          ticks: [ok, 0, -ok].map((v) => ({ v, text: mm(v) })), lines: [{ of: () => ok, class: 'dm-sketch-axis' }, { of: () => -ok, class: 'dm-sketch-axis' }, { of: (x) => x.mean, class: 'dm-sketch-line' }] });
      }
      /** The section across: the design, and what was measured with its deviation drawn larger. @param {any} x a section */
      function across(x) {
        const rows = x.across; if (rows.length < 2) return h('p', { class: 'dm-help dm-small', text: t('linedev.across.none') });
        // Seen the way the line runs, the left is to the left.
        const seen = rows.slice().reverse(); const vs = rows.flatMap((q) => [q[1], q[1] + q[2] * TIMES]); const low = Math.min(...vs, 0); const high = Math.max(...vs, 0); const room = Math.max(0.05, (high - low) * 0.1);
        // The scale is the design's own heights: that of the measured surface is drawn larger, so its place says no level.
        const own = rows.map((q) => q[1]); const [most, least] = [Math.max(...own), Math.min(...own)]; const ticks = (most - least > (high - low + 2 * room) * 0.12 ? [most, least] : [most]).map((v) => ({ v, text: fmt(Math.round(v * 100) / 100 + 0, 2) }));
        const side = (/** @type {number} */ v) => t(v > 0 ? 'linedev.left.of' : 'linedev.right.of', { m: fmt(Math.abs(v), 1) });
        return diagram.draw(seen, { small: true, label: t('linedev.across.label', { at: deviation.placeText(x) }), name: 'data-linedev-across', x: (q) => -q[0], low: low - room, high: high + room, ends: [side(seen[0][0]), side(seen[seen.length - 1][0])], ticks, lines: [{ of: (q) => q[1], class: 'dm-sketch-axis' }, { of: (q) => q[1] + q[2] * TIMES, class: 'dm-sketch-line' }] });
      }
      /** Under the checks: the diagrams, what was left out and what can be done with the answer. @param {any} r */
      function note(r) {
        const help = (/** @type {string} */ text, at = {}) => h('p', { class: 'dm-help dm-xs', ...at, text }); s.at = Math.min(s.at, r.sections.length - 1);
        const said = h('p', { class: 'dm-small', 'data-linedev-section': '', role: 'status' }); const box = h('div', {}); const draw = () => { const x = r.sections[s.at]; said.textContent = `${deviation.placeText(x)}: ${deviation.detailOf(x)}`; box.replaceChildren(across(x)); }; draw();
        return h('div', { class: 'dm-stack-xs' }, r.sections.length > 1 ? along(r) : null, r.sections.length > 1 ? help(t('linedev.diagram.help')) : null,
          basic.select(t('linedev.section'), r.sections.map((x, i) => ({ value: String(i), label: deviation.placeText(x) })), String(s.at), (v) => { s.at = Number(v); draw(); }, { 'data-linedev-pick': '' }), said, box, help(t('linedev.across.help', { n: TIMES })),
          r.of !== r.choices.of ? h('p', { class: 'dm-warn dm-small', 'data-linedev-nolayers': '', text: t('linedev.nolayers') }) : null, r.table && r.table.left ? h('p', { class: 'dm-warn dm-small', 'data-linedev-unread': String(r.table.left), text: t('linedev.unread', { n: r.table.left }) }) : null, r.table ? help(t(r.table.guessed ? 'linedev.placed.guessed' : r.table.crs ? 'linedev.placed.crs' : 'linedev.placed.own', { crs: r.table.crs }), { 'data-linedev-placed': '' }) : null, r.table && r.table.turned ? help(t('linedev.turned')) : null, r.ends + r.beside + r.away ? help(t(r.table ? 'linedev.left.out.points' : 'linedev.left.out', { ends: fmt(r.ends), beside: fmt(r.beside), away: fmt(r.away) }), { 'data-linedev-left': `${r.ends},${r.beside},${r.away}` }) : null, r.surface ? help(t('linedev.surface')) : null, r.thinned ? help(t('cloudcheck.thinned', { n: fmt(r.thinned) })) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('linedev.table'), icon: 'table', size: 'sm', title: t('linedev.table.tip'), 'data-linedev-table': '', onClick: () => table(r) }), ui.button({ label: t('sight.show'), icon: 'box', size: 'sm', title: t('linedev.show.tip'), 'data-linedev-show': '', onClick: () => show(r) })), help(r.table ? t('linedev.judge.points', { n: fmt(r.choices.few) }) : t('linedev.judge')));
      }
      card = checkList.create(ctx, ds, { name: 'linedev', key: 'linedev', icon: 'scan-line', options, detail: (_c, x) => deviation.detailOf(x),
        run: async (id) => { const r = await deviation.run(id, Object.assign({}, c, { only: c.of === 'only' ? selection.whereOf(id) : null })); s.lines = r.lines; c.line = r.line.key; const worst = r.sections.reduce((a, x, i) => (Math.abs(x.mean || 0) > Math.abs(r.sections[a].mean || 0) ? i : a), 0); s.at = worst; return r; },
        summary: (r) => t('linedev.summary', { line: r.line.name, n: fmt(r.sections.length), used: fmt(r.used), points: fmt(r.points), s: fmt(r.seconds, 1) }), restored: (r) => { Object.assign(c, r.choices); if (!list.some((d) => d.id === c.cloudId)) c.cloudId = list[0].id; s.lines = r.lines || []; }, note });
      return Object.assign(card, { choices: c });
    }
    return { create };
  });
})();
