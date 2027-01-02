// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The site plan (situationsplan) and the area summary (areasammanställning) from the model (PLAN 28.2, L2, B-106 C3): the building's
 * outline on the workspace's map layers, with its distances to the property boundaries, its heights and areas, drawn on an A3 sheet
 * by viz/plan-sheet (frame, scale bar, north arrow, base map and title block) and marked with the model file's SHA-256, so that the
 * drawing can be shown to say what the model says. The areas follow SS 21054 as far as the model allows (data/plan-check): the
 * building area (BYA) and the gross area (BTA) per storey, and the open area (OPA) from the spaces the model calls external
 * (data/plan-meter.openAreaOf), or that it has none.
 * The distances are taken from the map's boundaries, which hold where they are lawfully marked out, so the sheet names their sources
 * and accuracy. Nothing here reads the network or the datasets: the card gathers the building, the boundaries and the base map.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-plan', ['data/plan-geometry', 'data/plan-check', 'ui/i18n'], (pg, planCheck, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** Metres within which a property boundary is measured to. */
    const REACH = 30;
    /** Distances drawn at most. */
    const MAX_DIMENSIONS = 6;
    /** Metres of surroundings around the building on the sheet. */
    const MARGIN = 25;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const num = (v, d = 1) => i18n.formatNumber(v, { minimumFractionDigits: d, maximumFractionDigits: d });
    const signed = (v) => (v >= 0 ? '+' : '−') + num(Math.abs(v), 2);

    /** The nearest point to p on the segment a–b. */
    function onSegment(p, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
      const k = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      return [a[0] + k * dx, a[1] + k * dy];
    }
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    /**
     * The nearest points between a closed ring (the building) and a segment (a boundary's edge): the point on the building, the
     * point on the boundary and the distance between them.
     */
    function nearest(ring, a, b) {
      let best = null;
      for (let i = 0; i + 1 < ring.length; i++) {
        const p = ring[i]; const q = ring[i + 1];
        for (const [from, s0, s1, flip] of [[p, a, b, false], [q, a, b, false], [a, p, q, true], [b, p, q, true]]) {
          const on = onSegment(from, s0, s1);
          const d = dist(from, on);
          if (!best || d < best.value) best = flip ? { a: on, b: from, value: d } : { a: from, b: on, value: d };
        }
      }
      return best;
    }
    /**
     * The building's distances to the property boundaries (SWEREF 99 TM): to each edge of the property that holds the building's
     * middle, else to the nearest edges of any property, within REACH metres, the shortest MAX_DIMENSIONS, one per point on the
     * boundary. A building over a boundary has no distance to it. @param {number[][]} ring the building's outline, closed
     * @param {{rings: number[][][]}|null} parcels @returns {Array<{a: number[], b: number[], value: number}>}
     */
    function boundaryDistances(ring, parcels) {
      if (!parcels || !ring || ring.length < 4) return [];
      const mid = ring.slice(0, -1).reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map((v) => v / (ring.length - 1));
      const own = parcels.rings.filter((r) => r.length > 3 && pg.inRing(mid[0], mid[1], r));
      const out = [];
      for (const r of own.length ? own : parcels.rings) {
        for (let i = 0; i + 1 < r.length; i++) {
          const n = nearest(ring, r[i], r[i + 1]);
          if (!n || n.value <= 0.01 || n.value > REACH) continue;
          if (out.some((x) => dist(x.b, n.b) < 0.5)) continue;
          out.push({ a: n.a, b: n.b, value: Math.round(n.value * 10) / 10 });
        }
      }
      return out.sort((x, y) => x.value - y.value).slice(0, MAX_DIMENSIONS);
    }
    /**
     * The area summary from the building (data/plan-check.buildingOf): BYA, BTA in all and above the ground, per storey, and OPA
     * from the model's external spaces (null when it has none). @param {any} building
     * @param {{value: number, count: number}|null} [open] data/plan-meter.openAreaOf
     */
    function areasOf(building, open = null) {
      const gross = building.gross || null;
      return {
        bya: building.area, bta: gross ? gross.all : null, above: gross ? gross.above : null,
        storeys: (building.storeys || []).filter((s) => s.name && !s.left && s.gross > 0).map((s) => ({ name: s.name, gross: s.measured === undefined ? s.gross : s.measured, whole: s.gross })),
        left: (building.storeys || []).filter((s) => s.name && s.left).map((s) => ({ name: s.name, why: s.left })),
        opa: open && open.count ? Math.round(open.value * 10) / 10 : null, opaSpaces: open ? open.count : 0,
      };
    }
    /**
     * The area summary as rows, whole square metres each: what the sheet's box writes and what Areor in Analysera shows, so that the two
     * never say different numbers (P-225). @param {ReturnType<typeof areasOf>} areas
     * @returns {Array<{key: 'bya'|'bta'|'above'|'storey'|'low'|'roof'|'opa', storey: string, value: number|null, whole: number|null, n: number}>} low and roof: a storey that is not counted
     */
    function summaryOf(areas) {
      const row = (key, value, storey = '', whole = null, n = 0) => ({ key, storey, value: value === null || value === undefined ? null : Math.round(value), whole: whole === null ? null : Math.round(whole), n });
      return [row('bya', areas.bya), row('bta', areas.bta), ...(areas.bta === null ? [] : [row('above', areas.above)]), ...areas.storeys.map((s) => row('storey', s.gross, s.name, s.whole - s.gross >= 0.5 ? s.whole : null)),
        ...areas.left.map((s) => row(s.why, null, s.name)), row('opa', areas.opa, '', null, areas.opaSpaces)];
    }
    /** The summary as a table that says where each number is from. @param {ReturnType<typeof areasOf>} areas @param {string} ground 'terrain' or 'model', what the ground is (data/plan-check.buildingOf) */
    function tableOf(areas, ground) {
      const from = (r) => (r.key === 'bta' && r.value === null ? t('areas.sum.from.bta.none') : r.key === 'above' ? t('areas.sum.from.above.' + (ground === 'terrain' ? 'terrain' : 'model')) : r.key === 'storey' && r.whole !== null ? t('areas.sum.from.part', { whole: num(r.whole, 0) })
        : r.key === 'opa' ? (r.value === null ? t('areas.sum.from.opa.none') : t('areas.sum.from.opa', { n: r.n })) : t('areas.sum.from.' + r.key));
      return { columns: [['matt', 'text'], ['vaning', 'text'], ['area_m2', 'integer'], ['area_ur', 'text']].map(([name, type]) => ({ name, type, label: t('areas.col.' + name) })),
        rows: summaryOf(areas).map((r) => [t('areas.sum.' + (r.key === 'low' || r.key === 'roof' ? 'storey' : r.key)), r.storey, r.value, from(r)]) };
    }
    /** Less of the building than this outside the plan is the drawing's inaccuracy, as in data/plan-check. */
    const TOUCH = 0.01;
    /**
     * How much of the building lies in the plan, 0 to 1: in its planområde, or in its areas when it draws none (J160).
     * @param {any} building data/plan-check.buildingOf @param {any[]} rows the plan's rows
     */
    function shareIn(building, rows) {
      const all = rows.map((r) => planCheck.areaOf(r)).filter(Boolean); const outline = all.filter((a) => a.row.objekttyp === 'planomrade');
      const areas = outline.length ? outline : all; const pts = building.samples && building.samples.length ? building.samples : building.ring;
      return pts.length ? pts.filter((p) => areas.some((a) => planCheck.inArea(a, p[0], p[1]))).length / pts.length : 0;
    }
    /** The box of rings [e0, n0, e1, n1]. */
    function boxOf(rings) {
      const pts = rings.flat();
      return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    }

    /**
     * The options of viz/plan-sheet.build for the site plan.
     * @param {{building: any, parcels?: {rings: number[][][], accuracy: number|null, sources: string[]}|null, ground?: any[],
     *   planRows?: any[], plan?: string, planStatus?: string, planState?: string, planIn?: number, open?: {value: number, count: number}|null, facts: {model: string, file: string, sha256: string, property?: string, date: string}}} o
     *   building data/plan-check.buildingOf; parcels the property boundaries near it (data/plan-meter.parcelsOf); ground the base map
     *   (ui/viz/map-overlays.groundOfIds); open the open area (data/plan-meter.openAreaOf); planRows the plan's area and prickmark rows, when the building stands in a plan named `plan`; planIn shareIn, for the plan the building was
     *   tried against: a plan that does not hold the building is neither named nor drawn, and the sheet says so
     * @returns {any}
     */
    function sheetOf(o) {
      const b = o.building;
      const ring = b.ring;
      const dims = boundaryDistances(ring, o.parcels || null);
      const areas = areasOf(b, o.open || null); const summary = summaryOf(areas); const of = (/** @type {string} */ key) => summary.filter((r) => r.key === key); const [bta] = of('bta'); const [opa] = of('opa');
      const heights = [];
      if (Number.isFinite(b.baseAbs) && Number.isFinite(b.topAbs)) {
        heights.push(t('siteplan.height.base', { value: signed(b.baseAbs) }));
        if (Number.isFinite(b.roofTopAbs) && b.roofTopAbs < b.topAbs - 0.05) heights.push(t('siteplan.height.roof', { value: signed(b.roofTopAbs) }));
        heights.push(t('siteplan.height.top', { value: signed(b.topAbs) }));
      } else heights.push(t('siteplan.height.relative', { value: num(b.height) }));
      const accuracy = o.parcels && o.parcels.accuracy !== null && o.parcels.accuracy !== undefined ? num(o.parcels.accuracy) : '';
      const sections = [
        { heading: t('siteplan.areas'), lines: [
          t('siteplan.bya', { value: num(of('bya')[0].value, 0) }),
          bta.value === null ? t('siteplan.bta.none') : t('siteplan.bta', { value: num(bta.value, 0), above: num(of('above')[0].value, 0) }),
          ...of('storey').map((r) => t(r.whole === null ? 'siteplan.storey' : 'siteplan.storey.part', { name: r.storey, value: num(r.value, 0), whole: num(r.whole, 0) })),
          ...['low', 'roof'].map((why) => ({ why, names: of(why).map((r) => r.storey) })).filter((x) => x.names.length).map((x) => t('siteplan.storey.' + x.why, { names: x.names.join(', ') })),
          opa.value === null ? t('siteplan.opa') : t('siteplan.opa.value', { value: num(opa.value, 0), n: opa.n }),
        ], note: t('siteplan.areas.note') },
        { heading: t('siteplan.heights'), lines: heights },
        { heading: t('siteplan.distances'), lines: [
          dims.length ? t('siteplan.distances.count', { n: dims.length }) : t('siteplan.distances.none'),
          o.parcels ? (accuracy ? t('siteplan.distances.accuracy', { sources: o.parcels.sources.join(', '), accuracy }) : t('siteplan.distances.source', { sources: o.parcels.sources.join(', ') })) : '',
        ].filter(Boolean), note: t('siteplan.distances.note') },
      ];
      const share = Number.isFinite(o.planIn) ? Number(o.planIn) : 1; const held = share >= TOUCH;
      if (o.plan) sections.push({ heading: t('siteplan.plan'), lines: held ? [o.plan, o.planState ? t('siteplan.plan.' + o.planState, { status: str(o.planStatus) }) : '', 1 - share >= TOUCH ? t('siteplan.plan.part', { share: num((1 - share) * 100, 0) }) : ''].filter(Boolean) : [t('siteplan.plan.outside')] });
      const title = [
        { text: t('siteplan.title').toLocaleUpperCase(i18n.locale()), size: 'status', bold: true, gap: 1, tag: 'H1' },
        { text: str(o.facts.model), size: 'name', bold: true, gap: 1, tag: 'P' },
        { text: t('siteplan.property', { property: str(o.facts.property) || '…' }), at: 'property' },
        { text: t('siteplan.file', { file: str(o.facts.file) }), at: 'file' },
        { text: t('siteplan.sha', { sha: str(o.facts.sha256).slice(0, 16) }), gap: 1 },
        { text: t('plan.sheet.printed', { date: o.facts.date }), gap: 1.5 },
        { text: t('siteplan.law'), size: 'small', gap: 1 },
      ];
      const box = boxOf([ring]);
      const alt = t(dims.length ? 'siteplan.alt' : 'siteplan.alt.none', { bya: num(areas.bya, 0), distances: dims.map((d) => num(d.value)).join('; ') });
      return {
        rows: (held && o.planRows) || [], crs: 'EPSG:3006', info: {}, title: str(o.facts.model), paper: 'A3', ground: o.ground || [], label: t('siteplan.title'),
        site: { alt, focus: [box[0] - MARGIN, box[1] - MARGIN, box[2] + MARGIN, box[3] + MARGIN], sections, title, shows: held && o.planRows && o.planRows.length ? '' : t('siteplan.base.none'), page: (/** @type {number} */ i, /** @type {number} */ of) => t('siteplan.page', { n: i + 1, of }), draw: (ctx, toMm, h) => drawSite(ctx, toMm, h, ring, dims, areas) },
        // What the sheet shows, for the card and the tests.
        facts: { dimensions: dims, areas, heights },
      };
    }
    /** The building filled and outlined over the base map, its distances to the boundaries and its name with its BYA. */
    function drawSite(ctx, toMm, h, ring, dims, areas) {
      const a = ring.map(toMm);
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) ctx.lineTo(a[i][0], a[i][1]); ctx.closePath();
      ctx.fillStyle = '#c8c8c8'; ctx.fill(); ctx.lineWidth = 0.5; ctx.strokeStyle = '#000000'; ctx.stroke();
      ctx.lineWidth = h.LINE_THIN; ctx.fillStyle = '#000000';
      for (const d of dims) {
        const p = toMm(d.a); const q = toMm(d.b);
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const nx = -(q[1] - p[1]) / len; const ny = (q[0] - p[0]) / len;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        for (const e of [p, q]) { ctx.beginPath(); ctx.moveTo(e[0] - nx * 1.2, e[1] - ny * 1.2); ctx.lineTo(e[0] + nx * 1.2, e[1] + ny * 1.2); ctx.stroke(); }
        let angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
        if (angle > Math.PI / 2) angle -= Math.PI; else if (angle <= -Math.PI / 2) angle += Math.PI;
        ctx.save(); ctx.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); ctx.rotate(angle);
        ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(num(d.value), 0, -0.6);
        ctx.restore();
      }
      const c = pg.pole([a], 0.5);
      ctx.font = h.font(h.SIZE.body, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t('siteplan.new'), c[0], c[1] - 1.8);
      ctx.font = h.font(h.SIZE.small); ctx.fillText(t('siteplan.bya.short', { value: num(areas.bya, 0) }), c[0], c[1] + 1.8);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    return { REACH, MAX_DIMENSIONS, MARGIN, shareIn, boundaryDistances, areasOf, summaryOf, tableOf, sheetOf };
  });
})();
