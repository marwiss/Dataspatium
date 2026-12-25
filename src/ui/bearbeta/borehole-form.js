// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Borrhål ur tabell … (Väg 23), one of ui/bearbeta/build-tools' tools: a dataset's table, one row a layer, becomes boreholes with their
 * soil layers (data/boreholes), and when asked for the tops of the layers between the holes as an interpretation (analysis/strata).
 * The dialog shows which column is what, and before anything is made what was found, what is left out and each fault with its row;
 * a table with a fault makes nothing. IFC 4.3 has these classes alone, so a model of another version is told so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/borehole-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/geo', 'data/terrain-source', 'data/boreholes', 'analysis/strata'], (base, basic, overlays, datasets, geo, terrain, boreholes, strata) => {
    const { h, t, i18n, replace } = base;
    /** The most rows read of a table, the most faults listed, and how far from the model the holes may lie without it being said (m). */
    const MOST_ROWS = 20000; const SHOWN = 12; const FAR = 20000;
    const n = (v, digits = 0) => i18n.formatNumber(v, { maximumFractionDigits: digits });
    const roleText = (role) => t('borehole.role.' + role);
    const worded = (err) => (err && err.key ? t(err.key, err.params) : String((err && err.message) || err));

    /** The tables that can be read, those whose columns look like boreholes first. @param {any[]} list the datasets' records */
    function tables(list) {
      const fit = (ds) => { const g = boreholes.guess(namesOf(ds)); return boreholes.NEEDED.filter((k) => g[k]).length; };
      return (list || []).filter((ds) => ds && ds.id && !ds.trashed && (!ds.kind || ds.kind === 'table')).map((ds) => ({ ds, fit: fit(ds) })).sort((a, b) => b.fit - a.fit || String(a.ds.name).localeCompare(String(b.ds.name))).map((x) => x.ds);
    }
    const namesOf = (ds) => ((ds && ds.columns) || []).map((c) => String(c && typeof c === 'object' ? c.name : c));
    /** A table's rows as arrays, in the order they stand. @param {any} ds */
    async function rowsOf(ds) {
      const handle = await datasets.ensureOpen(ds.id); const names = namesOf(handle); const q = datasets.quoteIdent;
      const got = await handle.engine.exec(`select ${names.map(q).join(', ')} from data order by rowid limit ${MOST_ROWS + 1}`);
      return { names, rows: got[0] ? got[0].values : [] };
    }

    /**
     * The dialog's content. @param {{tables: any[], place: any, underlay: any, extent: any, site: any, storey: string|null, onSite?: boolean, pressure?: number|null, plane: (p: number[]) => number[], has?: (material: string) => boolean, room: number}} o
     *   place: data/plan-check's of the model, or null; plane: a point of the project in the storey's plane; onSite: storey is the site itself; pressure: the project's unit of pressure in pascals, or null; room: the steps the change set still takes
     */
    function create(o) {
      const st = { table: String(o.tables[0].id), cols: /** @type {Record<string, string>} */ ({}), measure: 'depths', way: 'asis', width: 0.2, surfaces: false };
      const fields = h('div', { class: 'dm-stack-sm' }); const answer = h('div', { class: 'dm-stack-xs', role: 'status', 'data-borehole-answer': '' });
      const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-borehole-error': '', hidden: true });
      let table = /** @type {{names: string[], rows: any[][]}|null} */ (null); let asked = 0; let result = /** @type {{steps: any[], said: string}|null} */ (null);
      const record = () => o.tables.find((x) => String(x.id) === st.table);
      const ownCrs = () => terrain.crsOf(record());
      const mapped = () => !!(o.place && o.place.from === 'map');
      const p = (text, more) => h('p', Object.assign({ class: 'dm-help dm-small', text }, more || {}));
      const warn = (text, more) => p(text, Object.assign({ class: 'dm-warn dm-small' }, more || {}));
      const list = (items) => h('ul', { class: 'dm-list dm-xs' }, items.map((text) => h('li', { text })));

      async function load() {
        const mine = ++asked; table = null; result = null; draw();
        try {
          const got = await rowsOf(record()); if (mine !== asked) return;
          table = got; st.cols = boreholes.guess(got.names);
          // Numbers of a map's size are taken to be the model's map's, when the table names no system.
          const at = got.names.indexOf(st.cols.x); const big = at >= 0 && got.rows.some((r) => Math.abs(Number(boreholes.numberOf(r[at]))) > 50000);
          st.way = !ownCrs() && big && mapped() ? 'map' : 'asis';
        } catch (err) { if (mine !== asked) return; D.log('borehole-form', err); say(worded(err)); }
        draw();
      }
      const say = (text) => { errorEl.textContent = text; errorEl.hidden = !text; };
      const column = (role) => basic.select(roleText(role), [{ value: '', label: t('borehole.column.none') }].concat((table ? table.names : []).map((x) => ({ value: x, label: x }))), st.cols[role] || '', (v) => { st.cols[role] = v; look(); }, { inline: '', title: t(`borehole.role.${role}.tip`), 'data-borehole-column': role });
      function draw() {
        const crs = ownCrs(); const optional = Object.keys(boreholes.ROLES).filter((k) => !boreholes.NEEDED.includes(k));
        const width = /** @type {any} */ (h('dm-input', { label: t('borehole.width'), inline: '', inputmode: 'decimal', value: i18n.formatNumber(st.width, { maximumFractionDigits: 3 }), title: t('borehole.width.tip'), 'data-borehole-width': '' }));
        width.addEventListener('change', () => { st.width = Number(boreholes.numberOf(width.value)); look(); });
        const sheets = /** @type {any} */ (h('dm-switch', { label: t('borehole.surfaces'), title: t(o.site === null ? 'borehole.surfaces.nosite' : 'borehole.surfaces.tip'), disabled: o.site === null ? '' : null, 'data-borehole-surfaces': '' }));
        sheets.checked = st.surfaces; sheets.addEventListener('change', () => { st.surfaces = !!sheets.checked; look(); });
        replace(fields, p(t('borehole.lead')),
          basic.select(t('borehole.table'), o.tables.map((x) => ({ value: String(x.id), label: String(x.name || x.id) })), st.table, (v) => { st.table = v; say(''); void load(); }, { inline: '', title: t('borehole.table.tip'), 'data-borehole-table': '' }),
          !table ? p(t('borehole.reading')) : h('div', { class: 'dm-field-grid' }, ...boreholes.NEEDED.map(column),
            basic.select(t('borehole.measure'), ['depths', 'levels'].map((v) => ({ value: v, label: t('borehole.measure.' + v) })), st.measure, (v) => { st.measure = v; look(); }, { inline: '', title: t('borehole.measure.tip'), 'data-borehole-measure': '' }),
            crs ? null : basic.select(t('borehole.way'), ['asis'].concat(mapped() ? ['map'] : []).map((v) => ({ value: v, label: t('borehole.way.' + v, { crs: o.place ? geo.crsLabel(o.place.crs) || o.place.crs : '' }) })), st.way, (v) => { st.way = v; look(); }, { inline: '', title: t('borehole.way.tip'), 'data-borehole-way': '' }), width),
          table ? h('dm-collapsible', { heading: t('borehole.more'), closed: '', 'data-borehole-more': '' }, h('div', { class: 'dm-field-grid' }, ...optional.map(column))) : null,
          table ? sheets : null);
        look();
      }
      /** The holes with their place in the project, or why there is none. @param {any[]} holes */
      function placed(holes) {
        const map = terrain.mappingOf({ crs: ownCrs() || (st.way === 'map' && o.place ? o.place.crs : '') }, o.place, o.underlay);
        for (const x of holes) { const q = map.toProject(x.x, x.y); if (!q.every(Number.isFinite)) throw new Error(t('borehole.err.outside', { row: x.row })); x.at = [q[0], q[1], x.z + map.dz]; }
        return map;
      }
      /** Works out what the choices give and says it. */
      function look() {
        result = null; say(''); if (!table) { replace(answer); return; }
        const lacking = boreholes.NEEDED.filter((k) => !st.cols[k]);
        if (lacking.length) { replace(answer, p(t('borehole.err.columns', { list: lacking.map(roleText).join(', ') }), { 'data-borehole-lacking': lacking.join(' ') })); return; }
        if (table.rows.length > MOST_ROWS) { replace(answer, warn(t('borehole.err.rows', { n: n(MOST_ROWS) }))); return; }
        if (!(st.width > 0 && st.width <= 10)) { replace(answer, warn(t('borehole.err.width'))); return; }
        const at = Object.fromEntries(Object.entries(st.cols).filter(([, v]) => v).map(([k, v]) => [k, /** @type {any} */ (table).names.indexOf(v)]));
        const got = boreholes.read(table.rows.map((r, i) => Object.assign({ row: i + 1 }, Object.fromEntries(Object.entries(at).map(([k, c]) => [k, r[c]])))), { levels: st.measure === 'levels' });
        if (got.faults.length) {
          const line = (f) => t('borehole.fault.' + f.key, Object.assign({}, f.params, f.params.role ? { role: roleText(f.params.role) } : {}));
          replace(answer, warn(t('borehole.faults', { n: n(got.faults.length) }), { 'data-borehole-faults': String(got.faults.length) }), list(got.faults.slice(0, SHOWN).map(line)), got.faults.length > SHOWN ? p(t('borehole.faults.more', { n: n(got.faults.length - SHOWN) })) : null);
          return;
        }
        if (!got.holes.length) { replace(answer, p(t('borehole.err.empty'))); return; }
        let map; try { map = placed(got.holes); } catch (err) { replace(answer, warn(worded(err), { 'data-borehole-noplace': '' })); return; }
        const sheets = st.surfaces && o.site !== null ? strata.surfaces(got.holes) : { surfaces: [], left: [] };
        const steps = boreholes.steps(got.holes, { storey: o.storey, site: o.site, onSite: !!o.onSite, pressure: { of: boreholes.PRESSURES[boreholes.pressureOf(st.cols.cohesion)], is: o.pressure || null }, plane: o.plane, radius: st.width / 2, has: o.has, surfaces: sheets.surfaces,
          words: { model: t('borehole.model.name'), surface: (soil) => t('borehole.surface.name', { soil }), basis: t('borehole.surface.basis'), method: t('borehole.surface.method') } });
        const layers = got.holes.reduce((sum, x) => sum + x.layers.length, 0); const said = t('borehole.found', { holes: t('borehole.n.holes', { n: n(got.holes.length) }), layers: t('borehole.n.layers', { n: n(layers) }) });
        const box = o.extent || { min: [0, 0], max: [0, 0] }; const far = Math.min(...got.holes.map((x) => Math.hypot(...[0, 1].map((i) => Math.max(box.min[i] - x.at[i], 0, x.at[i] - box.max[i])))));
        const tops = got.holes.map((x) => x.at[2]); const names = got.gaps.slice(0, SHOWN).map((g) => t('borehole.gap', { hole: g.hole, from: n(g.from, 2), to: n(g.to, 2) }));
        replace(answer, p(said, { class: 'dm-small', 'data-borehole-found': `${got.holes.length} ${layers}` }),
          p(t('borehole.tops', { low: n(Math.min(...tops), 2), high: n(Math.max(...tops), 2) })),
          far > FAR ? warn(t('borehole.far', { km: n(Math.round(far / 1000)) }), { 'data-borehole-far': '' }) : null,
          got.holes.some((x) => x.layers.some((l) => l.cohesion !== null)) ? p(t('borehole.cohesion', { unit: boreholes.pressureOf(st.cols.cohesion).replace('2', '²') }), { 'data-borehole-cohesion': boreholes.pressureOf(st.cols.cohesion) }) : null,
          p(t(map.local ? 'borehole.local' : o.place && o.place.from === 'site' ? 'borehole.approx' : o.place && o.place.z0 === null ? 'borehole.noheight' : 'borehole.heights'), { 'data-borehole-placed': map.local ? 'local' : 'map' }),
          got.gaps.length ? h('dm-collapsible', { heading: t('borehole.gaps'), count: n(got.gaps.length), closed: '', 'data-borehole-gaps': String(got.gaps.length) }, p(t('borehole.gaps.tip')), list(names), got.gaps.length > SHOWN ? p(t('borehole.faults.more', { n: n(got.gaps.length - SHOWN) })) : null) : null,
          got.unnamed.length ? p(t('borehole.unnamed', { list: got.unnamed.join(', ') }), { 'data-borehole-unnamed': String(got.unnamed.length) }) : null,
          got.left ? p(t('borehole.left', { n: n(got.left) }), { 'data-borehole-left': String(got.left) }) : null,
          st.surfaces ? p(sheets.surfaces.length ? t('borehole.surfaces.found', { list: sheets.surfaces.map((x) => x.soil).join(', ') }) : t('borehole.surfaces.none'), { 'data-borehole-sheets': String(sheets.surfaces.length) }) : null,
          sheets.surfaces.some((x) => x.open) ? p(t('borehole.surfaces.open', { list: sheets.surfaces.filter((x) => x.open).map((x) => x.soil).join(', ') })) : null,
          sheets.left.length ? list(sheets.left.map((x) => t('borehole.surfaces.' + x.why, { soil: x.soil }))) : null,
          steps.length > o.room ? warn(t('borehole.err.room', { n: n(steps.length), room: n(o.room) }), { 'data-borehole-room': '' }) : null);
        if (steps.length <= o.room) result = { steps, said };
      }
      void load();
      return { node: h('div', { class: 'dm-stack-sm', 'data-borehole-form': '' }, fields, answer, errorEl), state: st, result: () => result, look, say };
    }

    /** @param {any} kit build-tools' */
    function tool(kit) {
      const { s } = kit; const st = { said: '', busy: false };
      const schema = () => String((kit.options.schema ? kit.options.schema() : '') || ''); const fits = () => /^IFC4X3/i.test(schema());
      async function open() {
        s.error = ''; st.said = '';
        const all = tables(kit.options.datasets ? kit.options.datasets() || [] : []); const storey = kit.storeyArg();
        const no = !fits() ? t('borehole.schema', { schema: schema() || 'IFC4' }) : !all.length ? t('borehole.notable') : '';
        if (no || st.busy) { s.error = no; kit.render(); return; }
        st.busy = true; kit.render();
        try {
          // Straight on the site when the file says where it lies, else on the storey or the facility drawn on.
          const ground = kit.options.ground ? await kit.options.ground() : null; const site = ground && ground.site;
          if (!site && storey === null) { s.error = t('borehole.nostorey'); return; }
          const unit = ground && ground.pressure ? ground.pressure : null;
          const [underlay, limits] = await D.ensure(['kontrollera', 'ai'], () => [D.require('data/plan-underlay'), D.require('ai/model-ops').LIMITS]); const place = kit.options.placement ? await kit.options.placement() : null;
          const ops = kit.options.ops ? kit.options.ops() || [] : []; const styled = new Set((kit.options.materials ? kit.options.materials() : []).concat(ops.filter((x) => x.tool === 'set_material_style').map((x) => x.material)));
          const f = create({ tables: all, place, underlay, extent: kit.options.extent ? kit.options.extent() : null, site: (kit.options.site && kit.options.site()) || (site ? site.guid : null), storey: site ? site.guid : storey, onSite: !!site, pressure: ops.some((x) => x.tool === 'set_units' && x.pressure) ? boreholes.PRESSURES[ops.filter((x) => x.tool === 'set_units' && x.pressure).pop().pressure] : unit,
            plane: site ? (p) => kit.inFrame(site.frame, p) : kit.fromModel, has: (x) => styled.has(x), room: limits.max_steps - ops.length });
          // Refused, the dialog stays with the reason.
          const check = () => { const got = f.result(); if (!got) { f.say(t('borehole.err.notready')); return false; } const ok = kit.addAll(got.steps); if (!ok) { f.say(s.error); s.error = ''; return false; } st.said = t('borehole.made', { found: got.said }); return true; };
          await overlays.dialog.open({ title: t('borehole.title'), size: 'lg', body: f.node, actions: [{ label: t('common.cancel'), value: false }, { label: t('borehole.make'), variant: 'primary', value: true, primary: true, attrs: { 'data-borehole-make': '' }, check }] });
        } catch (err) { D.log('borehole-form', err); s.error = worded(err); } finally { st.busy = false; kit.render(); }
      }
      const fields = () => [basic.button({ label: t('borehole.open'), icon: 'file-spreadsheet', size: 'sm', disabled: st.busy || !fits() ? '' : null, title: t('borehole.open.tip'), 'data-model-tools-build': 'boreholes.open', onClick: () => { void open(); } }),
        !fits() ? h('span', { class: 'dm-help dm-xs', 'data-model-tools-build': 'boreholes.schema', text: t('borehole.schema', { schema: schema() || 'IFC4' }) }) : null,
        st.said ? h('span', { class: 'dm-help dm-xs', role: 'status', 'data-model-tools-build': 'boreholes.said', text: st.said }) : null];
      return { state: st, open, fields, sketch: () => [], place() {}, step: () => 'borehole.step', choices: () => [] };
    }
    return { MOST_ROWS, tables, rowsOf, create, tool };
  });
})();
