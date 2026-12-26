// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Setting-out points of a model (P-430): the corners in plan of chosen elements and the crossings of the grids' axes, numbered, with their
 * place in the model and, when the model has a place on the map, their northing, easting and height in its system. The corners are those of
 * the elements' outlines as the plan view reads them (data/ifc-step plan), at the level of their storey; a round element gives its centre.
 * Points that fall together on a storey are one. A table (a dataset with a geometry column, so that the map and Exportera read it), a CSV
 * and a DXF with a point and its number each.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/set-out', ['data/ifc-step', 'data/model', 'data/datasets', 'data/model-links', 'data/federation', 'data/georef'], (ifcStep, model, datasets, links, federation, georef) => {
    /** Points nearer each other than this (metres) are one. */
    const SAME = 0.001;
    /** A corner turns at least this much; less is a chord of an arc. */
    const TURN = 16 * Math.PI / 180;
    /** The classes offered when nothing is marked, those set out first. */
    const CLASSES = ['IfcFooting', 'IfcPile', 'IfcColumn', 'IfcWall', 'IfcSlab', 'IfcMember'];
    const r4 = (v) => Math.round(v * 1e4) / 1e4 + 0;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    /** A ring's corners, or its centre when it has none (a circle by its chords). @param {number[][]} ring @returns {number[][]} */
    function cornersOf(ring) {
      const pts = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
      const out = pts.filter((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length]; const b = pts[(i + 1) % pts.length];
        const turn = Math.abs(Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])));
        return turn >= TURN;
      });
      if (out.length || pts.length < 8) return out;
      return [[0, 1].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length)];
    }
    /** Where two axes of a grid cross, [x, y] each; on an arc exactly on its circle. @param {any} g @param {any} k */
    function crossings(g, k) {
      const out = [];
      for (let i = 1; i < g.pts.length; i++) {
        const [a, b] = [g.pts[i - 1], g.pts[i]]; const d = [b[0] - a[0], b[1] - a[1]];
        for (let j = 1; j < k.pts.length; j++) {
          const [c, e] = [k.pts[j - 1], k.pts[j]]; const f = [e[0] - c[0], e[1] - c[1]];
          const den = d[0] * f[1] - d[1] * f[0];
          if (Math.abs(den) < 1e-9 * Math.hypot(...d) * Math.hypot(...f) || !den) continue;
          const w = [c[0] - a[0], c[1] - a[1]];
          const u = (w[0] * f[1] - w[1] * f[0]) / den; const v = (w[0] * d[1] - w[1] * d[0]) / den;
          const near = [SAME / Math.hypot(...d), SAME / Math.hypot(...f)];
          if (u < -near[0] || u > 1 + near[0] || v < -near[1] || v > 1 + near[1]) continue;
          let p = [a[0] + d[0] * u, a[1] + d[1] * u];
          const arc = g.arc || k.arc;
          if (arc && !(g.arc && k.arc)) {
            // From the chord out to the circle, along the straight axis.
            const [o, s] = g.arc ? [c, f] : [a, d]; const l = Math.hypot(...s); const n = [s[0] / l, s[1] / l];
            const m = [o[0] - arc.center[0], o[1] - arc.center[1]]; const half = m[0] * n[0] + m[1] * n[1];
            const root = half * half - (m[0] * m[0] + m[1] * m[1] - arc.radius * arc.radius);
            if (root >= 0) {
              const at = [-half - Math.sqrt(root), -half + Math.sqrt(root)].map((x) => [o[0] + n[0] * x, o[1] + n[1] * x]);
              p = at.sort((x, y) => Math.hypot(x[0] - p[0], x[1] - p[1]) - Math.hypot(y[0] - p[0], y[1] - p[1]))[0];
            }
          }
          if (!out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < SAME)) out.push(p);
        }
      }
      return out;
    }

    /**
     * The points of a plan. @param {{storeys: any[]}} plan data/ifc-step's plan
     * @param {{ids?: Array<number|string>, cls?: string, classes?: Set<string>|null, grid?: boolean, storey?: string, prefix?: string}} o ids: the elements whose corners are
     *   wanted; else cls: every element of the class, or classes: of these, in upper case; grid: the grids' crossings; storey: one storey by its name
     * @returns {{points: Array<{no: string, kind: 'corner'|'centre'|'grid', name: string, guid: string, storey: string, at: number[]}>, without: number}}
     *   at: in the model's project coordinates, metres; without: the elements asked for that have no outline in plan
     */
    function pointsOf(plan, o) {
      /** @type {any[]} */ const points = [];
      const wanted = o.ids && o.ids.length ? new Set(o.ids.map(String)) : null; const found = new Set();
      const family = o.classes ? { test: (type) => /** @type {any} */ (o.classes).has(type.toUpperCase()) } : o.cls ? new RegExp(`^${o.cls}(StandardCase|ElementedCase)?$`, 'i') : null;
      const seenGrid = [];
      for (const st of plan.storeys || []) {
        if (o.storey && st.name !== o.storey) continue;
        const f = st.frame; const c = Math.cos(f.angle); const s = Math.sin(f.angle);
        const world = (p) => [f.origin[0] + c * p[0] - s * p[1], f.origin[1] + s * p[0] + c * p[1], f.origin[2]];
        const here = [];
        const put = (p, point) => {
          const at = world(p);
          const same = here.find((x) => x.kind !== 'grid' && point.kind !== 'grid' && Math.hypot(x.at[0] - at[0], x.at[1] - at[1]) < SAME);
          if (same) { if (point.name && !same.name.split(', ').includes(point.name)) same.name += (same.name ? ', ' : '') + point.name; return; }
          here.push(Object.assign({ storey: st.name || '', at: at.map(r4) }, point));
        };
        for (const x of st.outlines || []) {
          if (wanted ? !(wanted.has(String(x.id)) || wanted.has(String(x.guid))) : !(family && family.test(String(x.type)))) continue;
          found.add(String(x.id));
          for (const ring of x.rings || []) { const cs = cornersOf(ring); for (const p of cs) put(p, { kind: cs.length === 1 ? 'centre' : 'corner', name: x.name || '', guid: x.guid || '' }); }
        }
        if (o.grid) {
          // Not on a storey for sea level that the building stands clear of, unless that storey is the one asked for.
          const axes = (st.grids || []).filter((g) => !g.away || o.storey);
          for (let i = 0; i < axes.length; i++) for (let j = i + 1; j < axes.length; j++) {
            if (axes[i].id !== axes[j].id || (axes[i].arc && axes[j].arc)) continue;
            for (const p of crossings(axes[i], axes[j])) {
              // A grid of the building stands on every storey: the lowest has the point.
              const w = world(p);
              if (seenGrid.some((q) => Math.hypot(q[0] - w[0], q[1] - w[1]) < SAME)) continue;
              seenGrid.push(w);
              put(p, { kind: 'grid', name: `${axes[i].tag}/${axes[j].tag}`, guid: axes[i].guid || '' });
            }
          }
        }
        points.push(...here.sort((x, y) => (x.kind === 'grid' ? 1 : 0) - (y.kind === 'grid' ? 1 : 0) || collator.compare(x.name, y.name)));
      }
      points.forEach((p, i) => { p.no = `${o.prefix || ''}${i + 1}`; });
      return { points, without: wanted ? wanted.size - found.size : 0 };
    }

    /**
     * The points as a table, with their place on the map when the model has one.
     * @param {any[]} points pointsOf's @param {any|null} place data/model-links placementOf @param {(key: string) => string} t
     */
    function tableOf(points, place, t) {
      const code = place ? federation.epsgOf(place.crs) : '';
      const mapped = points.map((p) => {
        if (!place) return null;
        const k = place.scale || 1; const [e, n] = georef.toMap(place, p.at[0] * k, p.at[1] * k);
        return [n, e, (place.height || 0) + p.at[2] * (place.scaleZ || 1)].map(r4);
      });
      const col = (name, type, unit) => ({ name, type, label: t('setout.col.' + name), unit: unit || null });
      const columns = [col('punkt', 'text'), col('slag', 'text'), col('namn', 'text'), col('vaning', 'text'), ...(place ? [col('nord', 'number', 'm'), col('ost', 'number', 'm'), col('hojd', 'number', 'm')] : []),
        col('x', 'number', 'm'), col('y', 'number', 'm'), col('z', 'number', 'm'), col('guid', 'text'), ...(code ? [{ name: 'geometry', type: 'text', label: 'geometry' }] : [])];
      const rows = points.map((p, i) => { const m = mapped[i]; return [p.no, t('setout.kind.' + p.kind), p.name, p.storey, ...(m ? m : []), ...p.at, p.guid, ...(code && m ? [`POINT Z (${m[1]} ${m[0]} ${m[2]})`] : [])]; });
      return { columns, rows, mapped: place ? /** @type {number[][]} */ (mapped) : null, crs: code, crsName: place ? String(place.crs || '') : '' };
    }

    /** The points and their numbers as DXF in metres: on the map when they have a place there (easting as x), else in the model's coordinates. @param {any[]} points @param {any} table tableOf's @param {string} name */
    function dxfOf(points, table, name) {
      const writer = D.require('io/dxf-write');
      const dxf = writer.create({ unit: 'm', comments: [table.crs ? writer.crsComment(table.crsName, table.crs.replace(/^EPSG:/, '')) : '', name].filter(Boolean) });
      dxf.layer('POINTS', 1); dxf.layer('NUMBERS', 7);
      points.forEach((p, i) => {
        const m = table.mapped ? table.mapped[i] : null; const at = m ? [m[1], m[0], m[2]] : p.at;
        dxf.point(at, { layer: 'POINTS', values: [['punkt', p.no], ['namn', p.name], ['vaning', p.storey]] });
        dxf.text([at[0] + 0.1, at[1] + 0.1], p.no, { layer: 'NUMBERS', height: 0.25 });
      });
      return dxf.finish();
    }

    /** What the dialog asks before it can offer its choices: the model's plan and its place on the map. @param {string} id */
    async function read(id) {
      const file = await model.original(id);
      if (!file) throw new Error(D.t('setout.err.file'));
      const plan = await ifcStep.plan(file.bytes);
      const has = (cls) => plan.storeys.some((st) => st.outlines.some((x) => new RegExp(`^${cls}(StandardCase|ElementedCase)?$`, 'i').test(String(x.type))));
      return { plan, place: await links.placementOf(id), classes: CLASSES.filter(has), grid: plan.storeys.some((st) => st.grids.length > 1), storeys: plan.storeys.map((st) => String(st.name || '')).filter(Boolean) };
    }
    /** The table as a dataset. @param {any} table tableOf's @param {string} name @param {string} from the model's id */
    async function save(table, name, from) {
      const meta = await datasets.create({ name, columns: table.columns, rows: table.rows, source: { kind: 'derived', from, beside: true }, description: D.t(table.mapped ? 'setout.about.map' : 'setout.about.model', { crs: table.crsName }), importOptions: table.crs ? { crs: table.crs } : undefined });
      return meta;
    }
    return { cornersOf, crossings, pointsOf, tableOf, dxfOf, read, save };
  });
})();
