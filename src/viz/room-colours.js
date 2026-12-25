// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rooms of a plan drawing coloured by their use (P-818): a drawing's `colours` says by what, `name` the room's long name without
 * its last number (Sovrum 1 and Sovrum 2 are Sovrum), `zone` the zones it is assigned to (IfcZone) or `class` its classification.
 * Only the drawing's definition says it; nothing is written in the model. Each value has the same colour on every plan of the model: the
 * app's palette, light on the paper so that the texts stay readable, stronger once the palette has been through, and with lines over it
 * after that; the legend says so if even the patterns come again. In a CAD file the colour is the room's hatching, on a layer per value
 * (viz/model-dxf; viz/svg-dxf for the sheets, which reads it from the group that fillRings writes around the room).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/room-colours', ['data/datasets', 'analysis/schedule', 'viz/theme', 'viz/model-hatch', 'ui/i18n', 'platform/text'], (datasets, schedule, theme, hatch, i18n, { escapeHtml }) => {
    const t = (k, p) => i18n.t(k, p);
    /** Each time through the palette: how much of the paper there is in the colour, the lines over it and a CAD drawing's hatching (degrees). */
    const TURNS = [{ light: 0.55, lines: [], cad: [45] }, { light: 0.2, lines: [], cad: [135] }, { light: 0.7, lines: [45], cad: [45, 135] }, { light: 0.7, lines: [135], cad: [0] }, { light: 0.7, lines: [45, 135], cad: [90] }];
    /** Between a hatching's lines, and their width (mm on the paper). */
    const SPACING = 2; const WIDTH = 0.2;
    /** A room's use out of its name: without the number that tells it from the others of its kind. @param {any} name */
    const useOf = (name) => { const s = String(name === null || name === undefined ? '' : name).trim(); return s.replace(/[\s.,_-]*\d+\s?[a-zåäö]?$/i, '').trim(); };

    /**
     * Each room's value. @param {string} id the model dataset @param {string} by data/model-drawings' COLOURS
     * @returns {Promise<Map<number, string>>} by the room's STEP id; '' for a room without one
     */
    async function valuesOf(id, by) {
      const space = { entity: { name: 'IFCSPACE' } };
      const got = await schedule.run(id, { applicability: [space], columns: [{ path: 'LongName' }, { path: 'Name' }].concat(by === 'class' ? [{ path: 'classification.Identification' }, { path: 'classification.Name' }] : []) });
      const out = new Map(Array.from(got.byId, ([room, r]) => [Number(room), by === 'name' ? useOf(r[0]) || useOf(r[1]) : by === 'class' ? [r[2], r[3]].filter(Boolean).join(' ') : '']));
      if (by !== 'zone') return out;
      const { engine } = await datasets.ensureOpen(id);
      const rows = async (cls) => { const r = await engine.exec('select id, attribut from _entities where upper(typ) = ?', [cls]); return (r[0] ? r[0].values : []).map((x) => ({ id: Number(x[0]), a: schedule.argsOf(String(x[1] || '')) })); };
      const text = (v) => (v && typeof v === 'object' && v.v !== undefined ? v.v : v);
      const zones = new Map((await rows('IFCZONE')).map((z) => [z.id, String(text(z.a[2]) || text(z.a[5]) || '').trim()]));
      const of = new Map();
      const put = (name, members) => { if (name) for (const m of Array.isArray(members) ? members : []) if (m && out.has(m.r)) of.set(m.r, (of.get(m.r) || new Set()).add(name)); };
      if (zones.size) for (const { a } of await rows('IFCRELASSIGNSTOGROUP')) put(a[6] && zones.get(a[6].r), a[4]);
      // An IfcSpatialZone refers to its rooms, or has them as its parts.
      const spatial = new Map((await rows('IFCSPATIALZONE')).map((z) => [z.id, String(text(z.a[2]) || text(z.a[7]) || '').trim()]));
      if (spatial.size) {
        for (const { a } of await rows('IFCRELREFERENCEDINSPATIALSTRUCTURE')) put(a[5] && spatial.get(a[5].r), a[4]);
        for (const { a } of await rows('IFCRELAGGREGATES')) put(a[4] && spatial.get(a[4].r), a[5]);
      }
      for (const [room, names] of of) out.set(room, Array.from(names).sort((x, y) => x.localeCompare(y, undefined, { numeric: true })).join(', '));
      return out;
    }
    /**
     * The colour of every value in the model, in the values' order. @param {Map<number, string>} values
     * @returns {(room: number) => {name: string, colour: string, ink: string, lines: number[], cad: number[], again: boolean}|null} colour the paper's, ink
     *   the palette's own, lines and cad its patterns, again whether the model has more values than there are looks; null for a room without a value
     */
    function scaleOf(values) {
      const names = new Map();
      for (const v of values.values()) if (v && !names.has(v.toLowerCase())) names.set(v.toLowerCase(), v);
      const palette = theme.tokens().palette; const made = new Map();
      Array.from(names.keys()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).forEach((key, i) => {
        const ink = palette[i % palette.length]; const turn = TURNS[Math.floor(i / palette.length) % TURNS.length];
        made.set(key, { name: names.get(key), ink, colour: theme.interpolateHex(ink, '#ffffff', turn.light), lines: turn.lines, cad: turn.cad, again: names.size > palette.length * TURNS.length });
      });
      return (room) => made.get(String(values.get(Number(room)) || '').toLowerCase()) || null;
    }
    /** @param {string} id @param {string} by */
    const of = async (id, by) => scaleOf(await valuesOf(id, by));

    /**
     * The legend, a section of the sheet's column: each value on the sheet with its colour, its rooms and their area.
     * @param {Array<{area: number, paint: any}>} rooms @param {string} by
     */
    function legendOf(rooms, by) {
      const groups = new Map();
      for (const r of rooms) { const key = r.paint ? r.paint.name : ''; const g = groups.get(key) || { name: key, colour: r.paint ? r.paint.colour : '#ffffff', paint: r.paint, n: 0, area: 0 }; g.n++; g.area += r.area; groups.set(key, g); }
      const list = Array.from(groups.values()).sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true })).map((g) => Object.assign(g, { area: Math.round(g.area * 10) / 10 }));
      const again = list.some((g) => g.paint && g.paint.again);
      return { heading: t('drawing.colours.' + by), groups: list.map(({ name, colour, n, area }) => ({ name, colour, n, area })), swatches: list.map((g) => (ctx, ring) => fillRings(ctx, [ring], g.paint || { colour: g.colour })),
        ...(again ? { note: t('drawing.colours.again') } : {}), lines: list.map((g) => t('drawing.colours.row', { name: g.name || t('drawing.colours.none'), n: g.n, area: i18n.formatNumber(g.area, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })) };
    }
    /** Rings on the paper in a value's look: its hatching in a CAD drawing, else its colour and the lines over it. @param {any} ctx @param {number[][][]} rings @param {any} paint */
    function fillRings(ctx, rings, paint) {
      const over = (angles) => angles.flatMap((angle) => hatch.linesOver(rings, { angle, spacing: SPACING }));
      if (ctx.hatch) { if (paint.cad) ctx.hatch(over(paint.cad), paint.ink, paint.name, 'ROOMS-' + paint.name); return; }
      const named = !!(ctx.raw && paint.cad);
      if (named) ctx.raw(`<g data-hatch="${paint.cad.join(' ')}" data-spacing="${SPACING}" data-ink="${escapeHtml(paint.ink)}" data-layer="${escapeHtml('ROOMS-' + paint.name)}">`);
      ctx.beginPath();
      for (const ring of rings) { ring.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
      ctx.fillStyle = paint.colour; ctx.fill();
      if (paint.lines && paint.lines.length) {
        const segs = over(paint.lines);
        ctx.beginPath(); for (let i = 0; i + 3 < segs.length; i += 4) { ctx.moveTo(segs[i], segs[i + 1]); ctx.lineTo(segs[i + 2], segs[i + 3]); }
        ctx.save(); ctx.strokeStyle = paint.ink; ctx.lineWidth = WIDTH; ctx.setLineDash([]); ctx.stroke(); ctx.restore();
      }
      if (named) ctx.raw('</g>');
    }
    /** The rooms filled. @param {any} ctx @param {(p: number[]) => number[]} toMm @param {Array<{outline: number[], paint: any}>} rooms @param {(segs: number[]) => number[][][]} ringsOf */
    function fill(ctx, toMm, rooms, ringsOf) {
      for (const r of rooms) {
        if (!r.paint) continue;
        const rings = hatch.wound(ringsOf(r.outline || [])).map((ring) => ring.map(toMm));
        if (!rings.length) continue;
        fillRings(ctx, rings, r.paint);
      }
    }
    return { useOf, valuesOf, scaleOf, of, legendOf, fillRings, fill };
  });
})();
