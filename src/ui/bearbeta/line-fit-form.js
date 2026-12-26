// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ur punkter … (Väg 29), of the tool Linje (ui/bearbeta/line-tools): a dataset's points along a road or a track become a proposal of a
 * line in plan (analysis/line-fit), shown element by element with how well the points hold it, and with how far each point stands from
 * it. A radius typed is kept and the rest fitted again. The proposal goes on to ui/bearbeta/line-form, where it can be changed in every
 * part and is saved; nothing is made here. What another division would do as well is said, never chosen in silence.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-fit-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/geo', 'data/terrain-source', 'data/boreholes', 'analysis/line-fit', 'ui/bearbeta/borehole-form'], (base, basic, overlays, geo, terrain, boreholes, lineFit, boreholeForm) => {
    const { h, t, i18n, replace } = base;
    const { MOST_ROWS } = boreholeForm; const SHOWN = 12; const NS = 'http://www.w3.org/2000/svg'; const WIDTH = 640; const HEIGHT = 160; const PAD = 10;
    const n = (v, digits = 0) => i18n.formatNumber(v, { maximumFractionDigits: digits });
    const mm = (v) => n(v * 1000, v < 0.01 ? 1 : 0);
    const worded = (err) => (err && err.key ? t(err.key, err.params) : String((err && err.message) || err));
    const namesOf = (ds) => ((ds && ds.columns) || []).map((c) => String(c && typeof c === 'object' ? c.name : c));
    /** The tables that can be read, those with columns for both coordinates first. @param {any[]} list */
    function tables(list) {
      const fit = (ds) => { const g = lineFit.guess(namesOf(ds)); return lineFit.NEEDED.every((k) => g[k]) ? 1 : 0; };
      return (list || []).filter((ds) => ds && ds.id && !ds.trashed && (!ds.kind || ds.kind === 'table')).map((ds) => ({ ds, fit: fit(ds) })).sort((a, b) => b.fit - a.fit || String(a.ds.name).localeCompare(String(b.ds.name))).map((x) => x.ds);
    }

    /** How far the points stand from the line along it, to the left upwards, with the elements' limits; a dot for the farthest and those left out. @param {{points: any[], line: any, elements: Array<{from: number}>, most: number|null}} r */
    function drawn(r) {
      const svg = document.createElementNS(NS, 'svg'); const put = (name, attrs) => { const el = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); svg.append(el); };
      for (const [k, v] of Object.entries({ viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'dm-sketch', role: 'img', 'aria-label': t('linefit.sketch', { mm: mm(r.most || 0) }), 'data-linefit-sketch': '' })) svg.setAttribute(k, v);
      const on = r.points.filter((p) => p.offset !== null); const top = Math.max(r.most || 0, 0.001); const x = (d) => (PAD + (WIDTH - 2 * PAD) * d / r.line.length).toFixed(1); const y = (o) => (HEIGHT / 2 - (HEIGHT / 2 - PAD) * Math.max(-1, Math.min(1, o / top))).toFixed(1);
      for (const g of r.elements.slice(1)) put('line', { x1: x(g.from), x2: x(g.from), y1: 0, y2: HEIGHT, class: 'dm-sketch-edge' });
      put('line', { x1: PAD, x2: WIDTH - PAD, y1: HEIGHT / 2, y2: HEIGHT / 2, class: 'dm-sketch-axis' }); put('polyline', { class: 'dm-sketch-line', points: on.filter((p) => !p.left).map((p) => `${x(p.distance)},${y(p.offset)}`).join(' ') });
      for (const p of on) if (p.left || Math.abs(p.offset) === r.most) put('circle', { cx: x(p.distance), cy: y(p.offset), r: 4, class: 'dm-sketch-node' });
      return svg;
    }

    const called = (x) => (x.name ? t('linefit.point.named', { name: x.name, row: x.row }) : t('linefit.point', { row: x.row }));
    /** The drawing of the points' deviations with those farthest away, also for the dialog of the line (ui/bearbeta/line-form). @param {Parameters<typeof drawn>[0]} r */
    function standing(r) {
      const worst = r.points.filter((x) => x.offset !== null).sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset)).slice(0, SHOWN);
      return [h('figure', { class: 'dm-stack-xs' }, drawn(r), h('figcaption', { class: 'dm-help dm-xs', text: t('linefit.sketch.about', { mm: mm(r.most || 0) }) })),
        h('dm-collapsible', { heading: t('linefit.worst'), closed: '', 'data-linefit-worst': '' }, h('ul', { class: 'dm-list dm-xs' }, worst.map((x) => h('li', { text: t('linefit.worst.row', { point: called(x), mm: mm(Math.abs(x.offset)), side: t(x.offset > 0 ? 'linefit.left' : 'linefit.right'), at: n(x.distance, 1), n: x.element + 1 }) }))))];
    }

    /**
     * The dialog's content. @param {{tables: any[], place: any, underlay: any, extent: any, saveTable?: (table: any) => any, names?: string[]}} o place: data/plan-check's of the model, or null
     */
    function create(o) {
      const st = { table: String(o.tables[0].id), cols: /** @type {Record<string, string>} */ ({}), way: 'asis', accuracy: /** @type {number|null} */ (null), transitions: true };
      const fields = h('div', { class: 'dm-stack-sm' }); const answer = h('div', { class: 'dm-stack-sm', role: 'status', 'data-linefit-answer': '' }); const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-linefit-error': '', hidden: true });
      let table = /** @type {{names: string[], rows: any[][]}|null} */ (null); let asked = 0; let points = /** @type {any[]} */ ([]); let local = true; let result = /** @type {any} */ (null);
      const record = () => o.tables.find((x) => String(x.id) === st.table); const ownCrs = () => terrain.crsOf(record()); const mapped = () => !!(o.place && o.place.from === 'map');
      const p = (text, more) => h('p', Object.assign({ class: 'dm-help dm-small', text }, more || {})); const warn = (text, more) => p(text, Object.assign({ class: 'dm-warn dm-small' }, more || {}));
      const list = (items) => h('ul', { class: 'dm-list dm-xs' }, items.map((text) => h('li', { text }))); const say = (text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      /** What was asked for has changed: the answer no longer stands. */
      const stale = () => { asked++; result = null; say(''); replace(answer); lead(); };
      /** The one main button: Räkna fram until there is a line, then Fortsätt (P-2564). */
      const lead = () => { const run = fields.querySelector('[data-linefit-run]'); if (run) run.setAttribute('variant', result ? 'default' : 'primary'); const root = fields.closest('dialog'); const next = root && root.querySelector('[data-linefit-next]'); if (next) next.setAttribute('variant', result ? 'primary' : 'default'); };
      async function load() {
        stale(); const mine = asked; table = null; draw();
        try {
          const got = await boreholeForm.rowsOf(record()); if (mine !== asked) return; table = got; st.cols = lineFit.guess(got.names);
          // Numbers of a map's size are taken to be the model's map's, when the table names no system.
          const at = got.names.indexOf(st.cols.x); const big = at >= 0 && got.rows.some((r) => Math.abs(Number(boreholes.numberOf(r[at]))) > 50000); st.way = !ownCrs() && big && mapped() ? 'map' : 'asis';
        } catch (err) { if (mine !== asked) return; D.log('line-fit-form', err); say(worded(err)); }
        draw();
      }
      const column = (role) => basic.select(t('linefit.role.' + role), [{ value: '', label: t('borehole.column.none') }].concat((table ? table.names : []).map((x) => ({ value: x, label: x }))), st.cols[role] || '', (v) => { st.cols[role] = v; stale(); }, { inline: '', title: t(`linefit.role.${role}.tip`), 'data-linefit-column': role });
      function draw() {
        const crs = ownCrs();
        const accuracy = /** @type {any} */ (h('dm-input', { label: t('linefit.accuracy'), inline: '', inputmode: 'decimal', value: st.accuracy === null ? '' : i18n.formatNumber(st.accuracy, { maximumFractionDigits: 2 }), title: t('linefit.accuracy.tip'), 'data-linefit-accuracy': '' }));
        accuracy.addEventListener('change', () => { st.accuracy = boreholes.numberOf(accuracy.value); stale(); });
        const bends = /** @type {any} */ (h('dm-switch', { label: t('linefit.transitions'), title: t('linefit.transitions.tip'), 'data-linefit-transitions': '' })); bends.checked = st.transitions; bends.addEventListener('change', () => { st.transitions = !!bends.checked; stale(); });
        replace(fields, p(t('linefit.lead')),
          basic.select(t('borehole.table'), o.tables.map((x) => ({ value: String(x.id), label: String(x.name || x.id) })), st.table, (v) => { st.table = v; void load(); }, { inline: '', title: t('borehole.table.tip'), 'data-linefit-table': '' }),
          !table ? p(t('borehole.reading')) : h('div', { class: 'dm-field-grid' }, ...Object.keys(lineFit.ROLES).map(column),
            crs ? null : basic.select(t('borehole.way'), ['asis'].concat(mapped() ? ['map'] : []).map((v) => ({ value: v, label: t('borehole.way.' + v, { crs: o.place ? geo.crsLabel(o.place.crs) || o.place.crs : '' }) })), st.way, (v) => { st.way = v; stale(); }, { inline: '', title: t('borehole.way.tip'), 'data-linefit-way': '' }), accuracy),
          table ? bends : null, table ? h('div', { class: 'dm-row' }, basic.button({ label: t('linefit.run'), icon: 'activity', size: 'sm', variant: result ? 'default' : 'primary', title: t('linefit.run.tip'), 'data-linefit-run': '', onClick: () => { void count(null); } })) : null);
      }
      /** The table's points in the project's coordinates; throws what is wrong, and answers with null when it has been said. */
      function gathered() {
        if (!table) return null; const names = table.names; const lacking = lineFit.NEEDED.filter((k) => !st.cols[k]);
        if (lacking.length) { say(t('borehole.err.columns', { list: lacking.map((k) => t('linefit.role.' + k)).join(', ') })); return null; }
        if (table.rows.length > MOST_ROWS) { say(t('borehole.err.rows', { n: n(MOST_ROWS) })); return null; }
        if (st.accuracy !== null && !(st.accuracy > 0 && st.accuracy <= 1000)) { say(t('linefit.err.accuracy')); return null; }
        const cell = (r, k) => (st.cols[k] ? r[names.indexOf(st.cols[k])] : null); const got = lineFit.read(table.rows.map((r, i) => ({ row: i + 1, x: cell(r, 'x'), y: cell(r, 'y'), name: cell(r, 'name') })));
        if (got.faults.length) { replace(answer, warn(t('borehole.faults', { n: n(got.faults.length) }), { 'data-linefit-faults': String(got.faults.length) }), list(got.faults.slice(0, SHOWN).map((f) => t('borehole.fault.number', { row: f.row, role: t('linefit.role.' + f.role) }))), got.faults.length > SHOWN ? p(t('borehole.faults.more', { n: n(got.faults.length - SHOWN) })) : null); return null; }
        const map = terrain.mappingOf({ crs: ownCrs() || (st.way === 'map' && o.place ? o.place.crs : '') }, o.place, o.underlay); local = map.local;
        return got.points.map((x) => { const q = map.toProject(x.x, x.y); if (!q.every(Number.isFinite)) throw new Error(t('linefit.err.outside', { row: x.row })); return Object.assign({}, x, { x: q[0], y: q[1] }); });
      }
      /** Fits the line; with `again` the same elements with a radius kept. @param {any} again */
      async function count(again) {
        const mine = ++asked; say(''); if (!again) { result = null; replace(answer); lead(); }
        try {
          if (!again) { const got = gathered(); if (!got) return; points = got; }
          const wait = p(t('linefit.running', { n: n(points.length) }), { 'data-linefit-running': '' }); if (again) answer.prepend(wait); else replace(answer, wait);
          const got = await lineFit.run(points, { accuracy: again ? again.accuracy : st.accuracy === null ? null : st.accuracy / 1000, transitions: st.transitions, again }); if (mine !== asked) return;
          if (got.error) { result = null; lead(); replace(answer, warn(t('linefit.err.' + got.error, { n: n(got.n || 0) }), { 'data-linefit-refused': got.error })); return; }
          result = got; show(); lead();
        } catch (err) { if (mine !== asked) return; D.log('line-fit-form', err); replace(answer); result = null; lead(); say(worded(err)); }
      }
      function radius(g, i) {
        const input = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', inline: '', value: i18n.formatNumber(g.radius, { maximumFractionDigits: g.fixed ? 3 : 1, useGrouping: false }), 'aria-label': `${t('linefit.th.radius')}, ${t('line.row', { n: i + 1 })}`, title: t('linefit.radius.tip'), 'data-linefit-radius': String(i) }));
        input.addEventListener('change', () => {
          const v = boreholes.numberOf(input.value); if (v !== null && !(Math.abs(v) >= 5 && Math.abs(v) <= 1e6)) { say(t('linefit.err.radius')); return; }
          void count(Object.assign({}, result, { elements: result.elements.map((x, k) => (k !== i ? x : v === null ? Object.assign({}, x, { fixed: false }) : Object.assign({}, x, { radius: v, fixed: true }))) }));
        });
        return input;
      }
      /** The proposal: what it is made of, how well it fits, what was done with the points, and each element with what is doubtful in it. */
      function show() {
        const r = result; const many = (type) => r.elements.filter((g) => g.type === type).length; const doubted = r.elements.filter((g) => g.doubts.length).length; const loose = r.rms > 2 * r.accuracy;
        const box = o.extent || null; const far = box ? Math.min(...r.points.map((x) => Math.hypot(...[x.x, x.y].map((v, i) => Math.max(box.min[i] - v, 0, v - box.max[i]))))) : 0;
        const pm = (v, digits) => (v === null || !Number.isFinite(v) ? '' : ` ± ${n(v, digits)}`); const out = r.outliers.length ? r.points.filter((x) => x.left) : [];
        replace(answer,
          h('p', { class: 'dm-small', 'data-linefit-found': r.elements.map((g) => g.type[0]).join(''), text: t('linefit.found', { lines: t('linefit.n.lines', { n: n(many('line')) }), arcs: t('linefit.n.arcs', { n: n(many('arc')) }), bends: t('linefit.n.bends', { n: n(many('clothoid')) }), length: n(r.line.length, 1) }) }),
          p(t(st.accuracy === null ? 'linefit.fits.reckoned' : 'linefit.fits', { middle: mm(r.middle || 0), most: mm(r.most || 0), accuracy: mm(r.accuracy) }), { 'data-linefit-most': String(r.most) }),
          loose ? warn(t('linefit.loose'), { 'data-linefit-loose': '' }) : null,
          doubted ? warn(t('linefit.doubted', { n: n(doubted) }), { 'data-linefit-doubted': String(doubted) }) : null,
          r.reordered ? warn(t('linefit.reordered'), { 'data-linefit-reordered': '' }) : null,
          out.length ? warn(t('linefit.outliers', { list: out.slice(0, SHOWN).map((x) => `${called(x)}${x.offset === null ? '' : ` (${n(Math.abs(x.offset), 2)} m)`}`).join(', ') }), { 'data-linefit-outliers': String(out.length) }) : null,
          r.close ? p(t('linefit.close', { n: n(r.close) }), { 'data-linefit-close': String(r.close) }) : null, r.thinned > 1 ? p(t('linefit.thinned', { n: n(r.thinned) })) : null, r.beyond ? p(t('linefit.beyond', { n: n(r.beyond) })) : null,
          far > 20000 ? warn(t('linefit.far', { km: n(Math.round(far / 1000)) })) : null, p(t(local ? 'linefit.local' : o.place && o.place.from === 'site' ? 'borehole.approx' : 'linefit.mapped')),
          h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table', 'data-linefit-elements': '' }, h('thead', null, h('tr', null, ['no', 'type', 'length', 'radius', 'points'].concat(doubted ? 'doubts' : []).map((k) => h('th', { scope: 'col', text: t('linefit.th.' + k) })))),
            h('tbody', null, r.elements.map((g, i) => h('tr', { 'data-linefit-element': g.type }, h('td', { text: String(i + 1) }), h('td', { text: t('line.type.' + g.type) }), h('td', { text: n(g.length, 1) + pm(g.lengthSpread, 1) }),
              h('td', null, g.type !== 'arc' ? h('span', { text: '–' }) : h('div', { class: 'dm-row' }, radius(g, i), g.fixed ? h('span', { class: 'dm-help dm-xs', text: t('linefit.kept') }) : pm(g.spread, 1) ? h('span', { class: 'dm-help dm-xs', text: pm(g.spread, 1).trim() }) : null)),
              h('td', { text: g.rms === null ? n(g.points) : t('linefit.points', { n: n(g.points), mm: mm(g.rms) }) }), doubted ? h('td', null, g.doubts.length ? h('span', { class: 'dm-xs', 'data-linefit-doubt': g.doubts.map((d) => d.why).join(' '), text: g.doubts.map((d) => t('linefit.doubt.' + d.why, { n: n(d.n || 0) })).join(' ') }) : null) : null)))))),
          p(t('linefit.radius.about')), ...standing(r),
          o.saveTable ? h('div', { class: 'dm-row' }, basic.button({ label: t('linefit.save'), icon: 'table', size: 'sm', title: t('linefit.save.tip'), 'data-linefit-save': '', onClick: () => { const { columns, rows } = lineFit.tableOf(r); void /** @type {any} */ (o).saveTable({ name: t('linefit.save.name', { name: (record() || {}).name || '' }), columns, rows }); } })) : null);
      }
      void load();
      return { node: h('div', { class: 'dm-stack-sm', 'data-linefit-form': '' }, fields, answer, errorEl), state: st, result: () => result, say, count };
    }

    /**
     * Asks for a line out of points. @param {{tables: any[], place: any, underlay: any, extent: any, saveTable?: (table: any) => any}} o
     * @returns {Promise<{draft: {start: number[], direction: number, horizontal: any[]}, points: any[]}|null>} the line in plan as data/alignment-draft has it and the points it came from, null when it was cancelled
     */
    async function open(o) {
      const f = create(o); const check = () => { if (f.result()) return true; f.say(t('linefit.err.notready')); return false; };
      const ok = await overlays.dialog.open({ title: t('linefit.title'), size: 'lg', body: f.node, actions: [{ label: t('common.cancel'), value: false }, { label: t('linefit.next'), variant: 'default', value: true, primary: true, attrs: { 'data-linefit-next': '' }, check }] });
      return ok ? { draft: f.result().draft, points: f.result().points } : null;
    }
    return { tables, create, open, standing, mm };
  });
})();
