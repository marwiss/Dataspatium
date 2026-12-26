// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands between drawings, models and the ground: a DXF drawing as a map layer (P-2874, data/dxf-geo),
 * the volumes to dig away and to fill (P-2875, data/earthworks), and the points to set a model out by, with those measured in held
 * against them (P-2880, data/set-out). Each does what its button
 * does and says what it took for given: a system or a unit that was not in the call is named with where it came from, so that a guess
 * is never taken for a fact. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-ground', ['data/datasets', 'data/model'], (datasets, model) => {
    const t = (k, p) => D.t(k, p);
    const nameOf = (v) => String(v || '').trim();

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      /** Those asked for that are not among those there are, said with them. */
      const known = (wanted, there, d) => { const none = wanted.find((x) => !there.includes(x)); if (none !== undefined) throw new Error(t('commands.err.among', { what: none, name: d.name, list: there.slice(0, 40).join(', ') || '–' })); };

      define({
        name: 'create_layer_from_drawing',
        async run(a) {
          const [maker, geo] = await D.ensure(['model'], () => [D.require('data/dxf-geo'), D.require('data/geo')]);
          const d = await dataset(a.dataset); if (!model.isDxf(d)) throw new Error(t('commands.err.drawing', { name: d.name }));
          const facts = d.model || {}; const guess = maker.guess(facts); const named = !!((facts.place && facts.place.crs) || facts.crs);
          const crs = a.crs ? String(geo.crsCode(a.crs)) : guess.crs; const unit = a.unit || guess.unit; if (!crs) throw new Error(t('dxf.geo.err.crs')); if (!unit) throw new Error(t('dxf.geo.err.choice'));
          known(a.without_layers || [], (facts.layers || []).map((l) => l.name), d);
          const made = await maker.toPlaces(d.id, { crs, unit, name: nameOf(a.name) || undefined, without: a.without_layers ? new Set(a.without_layers) : undefined });
          return { id: made.id, name: made.name, rows: made.rowCount || 0, crs: 'EPSG:' + crs, crs_from: a.crs ? 'given' : named && crs === guess.crs ? 'file' : 'coordinates', unit, unit_from: a.unit ? 'given' : unit === facts.units ? 'file' : 'coordinates' };
        },
      });
      // ---------------------------------------------------------------------------- cut and fill
      const one = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null); const two = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
      /** The volumes as Schakt och fyllning on the map counts them. @param {any} a the call's arguments */
      async function cutAndFill(a) {
        const [works, ground] = await D.ensure(['bearbeta'], () => [D.require('data/earthworks'), D.require('data/ground-measure')]);
        const from = await dataset(a.dataset); const heights = await dataset(a.ground); const plan = a.planned ? await dataset(a.planned) : null; const by = a.plots ? await dataset(a.plots) : null;
        for (const d of [from, by]) if (d && !works.canGive(d)) throw new Error(t('earthworks.err.none', { name: d.name }));
        if (!ground.kindOf(heights)) throw new Error(t('ground.err.source')); if (plan && !works.canPlan(plan)) throw new Error(t('earthworks.err.planned', { name: plan.name }));
        if (a.level_column) known([a.level_column], (await datasets.columns(from.id)).filter((c) => c.type === 'number' || c.type === 'integer').map((c) => c.name), from);
        const areas = await works.areasOf(from, { levelColumn: a.level_column || '' }); const plots = by ? await works.areasOf(by) : []; const box = works.boxOf(areas);
        const under = await ground.groundOf(heights, box); const planned = plan ? await works.plannedOf(plan, box) : null;
        const got = await works.compute(areas, under, { level: a.level === undefined ? null : a.level, plots, planned });
        if (got.areas.every((x) => !Number.isFinite(x.min))) throw new Error(t('ground.err.outside', { name: plan ? under.name + ', ' + plan.name : under.name }));
        const sums = (x) => ({ area: one(x.area), cut: one(x.cut), fill: one(x.fill), surplus: one(x.cut - x.fill), loose: a.factor ? one(x.cut * a.factor) : null, without_height: one(x.missing) }); const number = (v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 2 });
        // How it was counted goes along in words: upright sides, whose heights, and what was left out.
        const basis = [t('earthworks.basis'), plan ? t('earthworks.basis.planned', { name: plan.name }) : from.kind === 'model' ? t('earthworks.basis.model') : '', got.total.missing > 0.5 ? t('earthworks.missing', { area: number(got.total.missing) }) : '',
          t(under.lowest ? 'ground.basis.lowest' : 'ground.basis', { name: under.name, cell: number(under.cell) + ' m' })].filter(Boolean);
        const said = { dataset: from.name, ground: under.name, total: sums(got.total), basis };
        return { works, got, under, from, said, sums, read: [from, by, heights, plan].filter(Boolean).map((d) => d.id) };
      }
      define({
        name: 'compute_earthworks',
        async run(a) {
          const { got, said, sums } = await cutAndFill(a); const most = a.limit || 100;
          return Object.assign(said, { areas: got.areas.slice(0, most).map((x) => Object.assign({ name: x.name, level: two(x.level), level_from: x.levelFrom, ground_lowest: two(x.min), ground_highest: two(x.max) }, sums(x))),
            plots: got.plots.slice(0, most).map((x) => Object.assign({ name: x.name || null }, sums(x))), truncated: got.areas.length > most || got.plots.length > most });
        },
      });
      define({
        name: 'create_earthworks_layer',
        async run(a) {
          const { works, got, under, from, said, read } = await cutAndFill(a); const name = nameOf(a.name) || t('earthworks.name.data', { name: from.name });
          const made = await works.save(got, { name, factor: a.factor || null, ground: under.name, from: from.name, read });
          const picture = a.picture ? await works.savePicture(await works.picture(got, under), { name: t('earthworks.name.picture', { name: from.name }), ground: under.name, read }) : null;
          return Object.assign({ id: made.id, name: made.name, rows: made.rowCount || 0, picture: picture ? { id: picture.id, name: picture.name } : null }, said);
        },
      });
      // ---------------------------------------------------------------------------- the setting-out points
      /** The points as Utsättningspunkter gives them, numbered alike for the same choices. @param {any} a the call's arguments */
      async function pointsOf(a) {
        const setOut = await D.ensure(['kontrollera'], () => D.require('data/set-out')); const d = await modelDataset(a.dataset); const read = await setOut.read(d.id);
        // A class stands for its subclasses too (P-3086).
        const cls = String(a.ifc_class || '').trim(); const under = cls ? await D.require('data/ids-lint').under((d.model && d.model.schema) || '', cls) : null;
        if (cls && (!/^Ifc[A-Za-z0-9]+$/.test(cls) || (under && !under.length))) throw new Error(t('commands.err.among', { what: cls, name: d.name, list: read.classes.join(', ') || '–' })); if (a.storey) known([a.storey], read.storeys, d);
        const got = setOut.pointsOf(read.plan, { ids: a.elements || [], cls, classes: under ? new Set(under) : null, grid: a.grid === null || a.grid === undefined ? read.grid : a.grid, storey: a.storey || '', prefix: nameOf(a.prefix) });
        if (!got.points.length) throw new Error(t('setout.none'));
        return { setOut, d, got, table: setOut.tableOf(got.points, read.place, (k) => t(k)) };
      }
      define({
        name: 'create_setting_out_points',
        async run(a) {
          const { setOut, d, got, table } = await pointsOf(a); const made = await setOut.save(table, nameOf(a.name) || t('setout.name', { name: d.name }), d.id);
          return { id: made.id, name: made.name, points: got.points.length, without: got.without, crs: table.mapped ? table.crsName : null };
        },
      });
      define({
        name: 'compare_setting_out',
        async run(a) {
          const { d, got, table } = await pointsOf(a); const measured = D.require('data/set-out-measured'); const list = await dataset(a.measured);
          const out = measured.compare(got.points, table.mapped, await measured.read(list.id), a.tolerance_mm); if (!out.rows.length) throw new Error(t('setout.back.nomatch'));
          const bad = out.rows.filter((r) => !r.ok); const most = 200;
          return { dataset: d.name, measured: list.name, tolerance_mm: a.tolerance_mm, compared: out.rows.length, not_measured: out.without, unknown: out.unknown, x_is_north: !!out.swapped, outside: out.outside,
            points: bad.slice(0, most).map((r) => ({ number: r.no, name: r.name || null, storey: r.storey || null, off_mm: r.off, off_plan_mm: r.plan })), truncated: bad.length > most };
        },
      });
    }
    return { add };
  });
})();
