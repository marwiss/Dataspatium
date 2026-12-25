// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sheets a detailed plan's map may have after it (P-437, B-123.1 item 7), on the same paper: the overview map (the plan's place on
 * the background map, toned down), the base map alone in the plan map's scale, and an illustration of what the provisions' highest
 * heights allow, as volumes on flat ground seen from the southwest. A sheet that cannot be made is left out and told of (`skipped`),
 * never drawn half. Nothing is fetched here: the background map comes from the caller, after its consent (io/export-kinds).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-extra', ['viz/plan-sheet', 'data/geo', 'ui/i18n'], (sheets, geo, i18n) => {
    const t = i18n.t;
    /** The sheets, in the order they follow the plan map. */
    const KINDS = ['overview', 'base', 'illustration'];
    /** An overview map's scales; the plan takes at most this share of the frame's width and height. */
    const SCALES = [10000, 20000, 50000, 100000]; const SHARE = 0.15;
    /** The illustration's pixels at most, so that viz/model-axo calculates each finer than it is shown. */
    const PIXELS = 1.4e6;
    /** Volumes are white; an area without a colour of its own light grey. */
    const WHITE = [255, 255, 255]; const PLAIN = [226, 226, 226];

    const scaleOf = (ext, frame) => SCALES.find((s) => ((ext[2] - ext[0]) * 1000) / s <= frame.w * SHARE && ((ext[3] - ext[1]) * 1000) / s <= frame.h * SHARE) || SCALES[SCALES.length - 1];
    const rgbOf = (hex) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '')); return m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : PLAIN; };

    /** The title block's rows of a sheet: the document's status, what the sheet is, the plan and its facts. */
    function titleOf(kind, input, o) {
      const info = input.info || {};
      return [
        o.status ? { text: String(o.status).toLocaleUpperCase('sv'), size: 'status', bold: true, gap: 1 } : null,
        { text: t('plan.extra.' + kind), size: 'name', bold: true, gap: 1 },
        { text: t('plan.sheet.plan', { name: String(input.title || '').replace(/^\s*detaljplan\s+för\s+/i, '') }), size: 'head', gap: 1 },
        info.kommun ? { text: `${t('plan.field.kommun')}: ${info.kommun}` } : null,
        { text: `${t('plan.field.diarienummer')}: ${info.diarienummer || '…'}` },
        { text: o.date ? t('plan.sheet.made', { date: o.date }) : t('plan.sheet.printed', { date: new Date().toISOString().slice(0, 10) }), gap: 1 },
      ].filter(Boolean);
    }

    /**
     * The volumes and the plan's areas as meshes for viz/model-axo, in metres from the plan's middle, with a colour per area.
     * @param {any[]} areas viz/plan-sheet geometryOf's @param {Array<{polys: number[][][][], height: number}>} volumes data/plan-volumes'
     * @param {number} grid the areas' @param {number[]} middle in SWEREF 99 TM @param {(rings: number[][][]) => number[]} triangulate
     */
    function meshesOf(areas, volumes, grid, middle, triangulate, colourOf) {
      const batches = []; const byElement = new Map(); const colours = new Map(); const ids = [];
      const open = (r) => { const n = r.length; return n > 1 && r[0][0] === r[n - 1][0] && r[0][1] === r[n - 1][1] ? r.slice(0, -1) : r.slice(); };
      const add = (positions, index, colour) => {
        if (!index.length) return;
        batches.push({ positions: Float32Array.from(positions), index: Uint32Array.from(index) });
        const id = batches.length; ids.push(id); byElement.set(id, [id - 1, 0, index.length]); colours.set(id, colour);
      };
      const to = grid === 3006 ? (p) => p : (p) => { const g = geo.toWgs84({ type: 'Point', coordinates: p }, 'EPSG:' + grid); return (g && geo.fromWgs84(g.coordinates[0], g.coordinates[1], 3006)) || null; };
      const near = (r) => { const out = open(r).map(to); return out.length >= 3 && out.every(Boolean) ? out.map((p) => [p[0] - middle[0], p[1] - middle[1]]) : null; };
      for (const a of areas) {
        if (a.kind !== 'use') continue;
        const rings = a.rings.map(near).filter(Boolean); if (!rings.length) continue;
        // Just under the volumes that stand on it.
        add(rings.flat().flatMap((p) => [p[0], p[1], -0.02]), triangulate(rings.map((r) => r.map((p) => [p[0], p[1], 0]))), colourOf(a.row));
      }
      for (const v of volumes) for (const poly of v.polys) {
        const rings = poly.map((r) => open(r).map((p) => [p[0] - middle[0], p[1] - middle[1]])).filter((r) => r.length >= 3); if (!rings.length) continue;
        const flat = rings.flat(); const n = flat.length;
        const index = triangulate(rings.map((r) => r.map((p) => [p[0], p[1], 0]))).map((i) => i + n);
        let base = 0;
        for (const r of rings) { r.forEach((_p, i) => { const a = base + i; const b = base + ((i + 1) % r.length); index.push(a, b, b + n, a, b + n, a + n); }); base += r.length; }
        add([...flat.flatMap((p) => [p[0], p[1], 0]), ...flat.flatMap((p) => [p[0], p[1], v.height])], index, WHITE);
      }
      return { meshes: { batches, byElement }, ids, colours };
    }

    /**
     * The sheets chosen, as SVG pages of the plan map's paper.
     * @param {any} input viz/plan-sheet inputOf's (with `crs` when the plan's grid was chosen)
     * @param {{paper: string, scale: number, orientation: string, view: any}} sheet the plan map's
     * @param {{kinds: string[], ground?: any[], status?: string, date?: string, mapFor?: (view: any) => Promise<any|null>,
     *   volumes?: () => Promise<{volumes: any[], absolute: number}>}} o `mapFor` the
     *   background map over a sheet's frame ({files, name, attribution}), null when none was given; `volumes` data/plan-volumes volumesOf
     * @returns {Promise<{pages: string[], kinds: string[], skipped: Array<{kind: string, why: string}>}>} why a key under plan.extra.skipped
     */
    async function make(input, sheet, o) {
      const pages = []; const kinds = []; const skipped = [];
      const g = sheets.geometryOf(input); const { cx, cy, frame, grid } = sheet.view;
      const outline = (input.rows || []).filter((r) => r.objekttyp === 'planomrade');
      const crs = t('plan.sheet.crs', { crs: geo.crsLabel(grid) || 'EPSG:' + grid });
      const one = (kind, site, more) => sheets.build(Object.assign({ rows: outline, info: input.info, crs: grid, paper: sheet.paper, orientation: sheet.orientation,
        site: Object.assign({ focus: [cx - 1, cy - 1, cx + 1, cy + 1], title: titleOf(kind, input, o), page: t('plan.extra.' + kind) }, site) }, more)).pages[0];
      const put = (kind, page) => { pages.push(page); kinds.push(kind); };
      for (const kind of KINDS.filter((k) => (o.kinds || []).includes(k))) {
        if (kind === 'base') {
          if (!(o.ground || []).length) { skipped.push({ kind, why: 'noground' }); continue; }
          put(kind, one(kind, { alt: t('plan.extra.base.alt', { scale: i18n.formatNumber(sheet.scale), names: o.ground.map((d) => d.name).join(', ') }) }, { scale: sheet.scale, ground: o.ground, groundOwn: true }));
        } else if (kind === 'overview') {
          const ext = g.ext; const at = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2]; const scale = scaleOf(ext, frame);
          const view = { grid, cx: at[0], cy: at[1], scale, frame };
          const map = o.mapFor ? await o.mapFor(view) : null; const maker = D.require('viz/plan-backdrop');
          const got = map ? await maker.make(view, map.files) : null;
          if (!got) { skipped.push({ kind, why: 'nomap' }); continue; }
          put(kind, one(kind, { alt: t('plan.extra.overview.alt', { scale: i18n.formatNumber(scale) }), focus: [at[0] - 1, at[1] - 1, at[0] + 1, at[1] + 1], declaration: [t('plan.extra.overview'), ...maker.aboutOf([map]).map(String), crs],
            draw: (ctx, toMm, h) => {
              const [x, y] = toMm(at); const r = (Math.hypot(ext[2] - ext[0], ext[3] - ext[1]) * 500) / scale + 3;
              ctx.setLineDash([]); ctx.strokeStyle = '#000000'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
              ctx.fillStyle = '#000000'; ctx.font = h.font(h.SIZE.name, true); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(t('plan.extra.here'), x, y - r - 1.5);
              ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            } }, { scale, grid: false, backdrop: { href: got.href, about: [] } }));
        } else {
          const { volumes, absolute } = o.volumes ? await o.volumes() : { volumes: [], absolute: 0 };
          if (!volumes.length) { skipped.push({ kind, why: 'noheights' }); continue; }
          const { axo, triangulate } = await D.ensure(['model', 'kontrollera'], () => ({ axo: D.require('viz/model-axo'), triangulate: D.require('data/mesh-model').triangulate }));
          const plan = D.require('data/plan');
          const wgs = geo.toWgs84({ type: 'Point', coordinates: [cx, cy] }, 'EPSG:' + grid); const middle = geo.fromWgs84(wgs.coordinates[0], wgs.coordinates[1], 3006);
          const { meshes, ids, colours } = meshesOf(g.areas, volumes, grid, middle, triangulate, (row) => rgbOf(plan.fillOf(row)));
          const perMm = Math.sqrt(PIXELS / (frame.w * frame.h)); const [w, h] = [Math.round(frame.w * perMm), Math.round(frame.h * perMm)];
          const href = await axo.picture(meshes, ids, (x, y, z) => [x, y, z], axo.axesOf('sw', 0), w, h, colours);
          if (!href) { skipped.push({ kind, why: 'noheights' }); continue; }
          const about = [t('plan.extra.illustration'), t('plan.extra.illustration.is'), t('plan.extra.illustration.seen')];
          if (absolute) about.push(t('plan.extra.illustration.absolute', { n: absolute }));
          put(kind, one(kind, { alt: t('plan.extra.illustration.help'), scale: false, north: false, declaration: about,
            draw: (ctx) => ctx.raw(`<image x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" preserveAspectRatio="none" href="${href}"/>`) }, { rows: [], grid: false, scale: sheet.scale }));
        }
      }
      return { pages, kinds, skipped };
    }
    return { KINDS, SCALES, scaleOf, meshesOf, make };
  });
})();
