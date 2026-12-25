// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older comprehensive plan digitised from its map (P-1127, P-1129): the map is a raster in its place (a sheet placed with
 * data/plan-scan, or a GeoTIFF), and its legend is what the person has pointed out in it: a colour, the municipality's own heading and
 * the content type of today's catalogue it became, or that the colour is no area of the plan. `find` divides the map by those colours in
 * a worker (data/colour-areas) and keeps the areas as proposals in the plan's working notes (data/plan-work `found`); `approve` is the one
 * way into the plan, one step to undo. The municipality's heading becomes the area's precision and stays as its original heading, and how sure
 * the map lies goes with every area.
 *
 * A plan from before the ÖP catalogue is an interpretation in its content types: a proposal never chooses one, the person has.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-digitise', ['data/dataset-files', 'data/plan', 'data/plan-work', 'data/plan-edit', 'data/plan-proposals', 'data/colour-areas', 'data/op-legend-text'], (dsFiles, plan, work, planEdit, proposals, colours, legendText) => {
    const t = (key, params) => D.t(key, params);
    /** How much of the square a colour is read from one colour must have, and the longest side the map is read at. */
    const SURE = 0.6; const SIDE = 5000;
    /** Two colours of a legend nearer each other than this cannot be told apart. */
    const ALIKE = 6;
    const FULL = 6378137 * Math.PI;
    const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); const latitude = (y) => (Math.atan(Math.exp(y)) * 2 - Math.PI / 2) * 180 / Math.PI;

    /** The maps of the workspace that can be read for colours: pictures in colour with a place, the plan's own sheets first. @param {any[]} list the store's datasets @param {any} notes data/plan-work's */
    function maps(list, notes) {
      const own = new Set(((notes && notes.scans) || []).map((s) => String(s.raster)));
      return (list || []).flatMap((ds) => (ds.kind === 'raster' && ds.raster && Array.isArray(ds.raster.files) ? ds.raster.files : []).filter((f) => f.display === 'rgb' && f.preview && Array.isArray(f.preview.bounds)).map((f, _i, all) => ({ id: String(ds.id), file: String(f.name), name: all.length > 1 ? `${ds.name}, ${f.name}` : String(ds.name), own: own.has(String(ds.id)), kept: f.kept === 'original', side: Math.max(Number(f.width) || 0, Number(f.height) || 0), width: f.preview.width, height: f.preview.height, bounds: f.preview.bounds })))
        .sort((a, b) => Number(b.own) - Number(a.own));
    }
    const keyOf = (map) => `colour|${map.id}|${map.file}`;
    /** The notes of a map: its legend and the areas found, empty before the person has begun. @param {any} notes @param {any} map */
    const entryOf = (notes, map) => (((notes && notes.found) || []).find((f) => f.key === keyOf(map))) || { key: keyOf(map), raster: map.id, file: map.file, width: map.width, height: map.height, bounds: map.bounds, least: null, legend: [], areas: [], cut: 0, day: '' };
    /** Any map begun. @param {any} notes */
    const entries = (notes) => ((notes && notes.found) || []).filter((f) => /^colour\|/.test(f.key));

    /** Between a picture's pixels and the ground: its bounds are straight in Web Mercator. @param {{width: number, height: number, bounds: number[][]}} p */
    function placeOf(p) {
      const [[n, w], [s, e]] = p.bounds; const [top, low] = [mercator(n), mercator(s)];
      return {
        /** @param {number[]} px @returns {number[]} longitude, latitude */
        toGround: (px) => [Math.round((w + (e - w) * px[0] / p.width) * 1e8) / 1e8, Math.round(latitude(top + (low - top) * px[1] / p.height) * 1e8) / 1e8],
        /** @param {number[]} at longitude, latitude @returns {number[]} */
        toPixel: (at) => [(at[0] - w) / (e - w) * p.width, (mercator(at[1]) - top) / (low - top) * p.height],
        /** Metres on the ground for a pixel, at the picture's middle. */
        pixel: (e - w) / 360 * 2 * FULL / p.width * Math.cos((n + s) * Math.PI / 360),
      };
    }

    /**
     * How large the picture is that is searched in place of the original (P-1802): the longest side of a sheet's reduced copy that the app has placed as this map, or of the
     * map's own picture when that was made smaller than its file (never under 1000 pixels); null when nothing is lost. @param {any} notes @param {any} map @returns {{n: number, sheet?: boolean}|null}
     */
    function reducedOf(notes, map) {
      const s = ((notes && notes.scans) || []).find((x) => String(x.raster) === String(map.id)); if (s) return s.small ? { n: Math.max(s.width, s.height), sheet: true } : null;
      const n = Math.max(map.width, map.height); return n >= 1000 && map.side > 1.05 * n ? { n } : null;
    }
    async function previewOf(map) { const got = await dsFiles.read(map.id, map.file, 'preview'); if (!got) throw new Error(t('opdigi.err.map')); return new Blob([/** @type {BlobPart} */ (got.bytes)], { type: got.type }); }
    /**
     * The colour at a place of the map. @param {any} map @param {number[]} at longitude, latitude
     * @returns {Promise<{colour: number[], share: number, sure: boolean, hatch?: any}>} sure: that one colour lies there or a hatching, not another pattern or a line; hatch: the hatching (P-1279), and
     *   the colour is then that of its lines
     */
    async function pick(map, at) {
      let p = placeOf(map).toPixel(at);
      if (!(p[0] >= 0 && p[1] >= 0 && p[0] < map.width && p[1] < map.height)) throw new Error(t('opdigi.err.outside'));
      // The original as finely as it is searched: in the picture shown the boxes of a legend are smaller than the square, and those over and under look like a hatching.
      const own = await fine(map); const wider = own ? own.width / map.width : 1; if (own) p = placeOf(own).toPixel(at);
      const square = async (side) => {
        if (own) return cut(own, Math.floor(p[0]), Math.floor(p[1]), side);
        const half = (side - 1) / 2; const image = await createImageBitmap(blob, Math.floor(p[0]) - half, Math.floor(p[1]) - half, side, side); const c = document.createElement('canvas'); c.width = side; c.height = side;
        const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); if (side > 15) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, side, side); } g.drawImage(image, 0, 0); image.close(); return g.getImageData(0, 0, side, side).data;
      };
      const blob = own ? new Blob([]) : await previewOf(map); const got = await colours.pointed(square); const f = got.hatch; if (!f) return { colour: got.colour, share: got.share, sure: got.share >= SURE };
      const gap = (/** @type {number} */ v) => Math.round(v / wider * 100) / 100; return { colour: f.line, share: got.share, sure: true, hatch: Object.assign({ angle: f.angle, gap: gap(f.gap), ground: f.ground }, f.across ? { across: { angle: f.across.angle, gap: gap(f.across.gap) } } : {}) };
    }
    const close = (a, b) => Math.min(Math.abs(a.angle - b.angle), 180 - Math.abs(a.angle - b.angle)) <= 12 && Math.abs(a.gap - b.gap) <= 0.25 * a.gap;
    /** Whether two hatchings are the same, with the same lines across; which of the two ways is named first says nothing. @param {any} a @param {any} b */
    const alike = (a, b) => !a.across === !b.across && (!a.across ? close(a, b) : (close(a, b) && close(a.across, b.across)) || (close(a, b.across) && close(a.across, b)));
    /** A row of the legend that the colour cannot be told from, or null. @param {any[]} legend @param {number[]} colour @param {string} [own] @param {any} [hatch] */
    const twin = (legend, colour, own, hatch) => legend.find((r) => r.id !== own && !r.hatch === !hatch && colours.apart(r.colour, colour) < (hatch ? 40 : ALIKE) && (!hatch || alike(r.hatch, hatch))) || null;
    /** A row of the legend as it is kept. @param {any} r */
    function legendRow(r) {
      const text = (v, max) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); const tema = text(r.tema, 80);
      const rgb = (c) => [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(Number(c[i]) || 0)))); const lines = (x) => ({ angle: ((Math.round(Number(x.angle) || 0) % 180) + 180) % 180, gap: Math.round(Number(x.gap) * 100) / 100 }); const f = r.hatch && Number(r.hatch.gap) > 0 && Array.isArray(r.hatch.ground) ? { hatch: Object.assign(lines(r.hatch), { ground: rgb(r.hatch.ground) }, r.hatch.across && Number(r.hatch.across.gap) > 0 ? { across: lines(r.hatch.across) } : {}) } : {};
      return { id: text(r.id, 40), colour: rgb(r.colour), ...f, at: r.at.map(Number), heading: text(r.heading, 200), skip: !!r.skip, open: !!(r.skip && r.open), tema: r.skip ? '' : tema, typ: r.skip ? '' : text(r.typ, 200) };
    }
    /** Whether a legend's row is answered: it is left out, has no counterpart today (`open`, left out too and told as such), or says what it became. @param {any} r */
    const whole = (r) => r.skip || !!(r.tema && r.typ);
    const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

    async function put(planId, entry) { const notes = await work.read(planId); return work.write(planId, { found: notes.found.filter((f) => f.key !== entry.key).concat([entry]) }); }
    /** The legend kept; the areas found stay, with what their colour now means. @param {string} planId @param {any} map @param {any[]} legend */
    async function keepLegend(planId, map, legend) {
      const entry = entryOf(await work.read(planId), map); const rows = legend.map(legendRow); const ids = new Set(rows.filter((r) => !r.skip).map((r) => r.id));
      return put(planId, Object.assign({}, entry, { legend: rows, areas: entry.areas.filter((a) => ids.has(a.row) || (a.as || []).length) }));
    }

    const change = async (planId, map, patch) => put(planId, Object.assign({}, entryOf(await work.read(planId), map), patch));
    /** The part of the picture that is the map, by two corners opposite each other: what lies outside (a legend, a logo, a title) is no area. @param {string} planId @param {any} map @param {number[][]|null} corners longitude, latitude; null for the whole picture */
    const keepFrame = (planId, map, corners) => change(planId, map, { frame: corners ? corners.map((c) => c.map(Number)) : null });
    /** How sure the map's areas lie, in metres; null for what its control points said. @param {string} planId @param {any} map @param {number|null} metres */
    const keepUncertainty = (planId, map, metres) => change(planId, map, { uncertainty: Number(metres) > 0 ? Math.round(Number(metres) * 10) / 10 : null });
    /** How sure the areas of a map lie: what the person wrote, else what its control points gave; null when nobody has said. @param {any} notes @param {any} entry @returns {number|null} */
    function uncertaintyOf(notes, entry) { if (Number(entry.uncertainty) > 0) return Number(entry.uncertainty); const s = ((notes && notes.scans) || []).find((x) => String(x.raster) === String(entry.raster)); return s && Number(s.uncertainty) > 0 ? Number(s.uncertainty) : null; }
    /** A frame in the picture's pixels: left, top, right, bottom. @param {any} place @param {number[][]|null|undefined} corners */
    const framed = (place, corners) => { if (!Array.isArray(corners) || corners.length !== 2) return null; const [a, b] = corners.map((c) => place.toPixel(c)); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };

    /** The map's pixels as finely as it is kept: the original read anew, else the picture the map shows (`shown`). */
    async function pictureOf(map, signal) {
      if (map.kept) {
        try {
          const got = await dsFiles.read(map.id, map.file, 'original'); const raster = await D.ensure(['raster'], () => D.require('data/raster'));
          const r = await raster.readFile(new File([/** @type {BlobPart} */ (got.bytes)], map.file), { side: SIDE, keepPixels: true, signal }); const p = r.meta.preview;
          if (r.pixels && p.bounds && r.pixels.length === p.width * p.height * 4) return { rgba: r.pixels, width: p.width, height: p.height, bounds: p.bounds };
        } catch (err) { if (signal && signal.aborted) throw err; D.log('op-digitise', 'the original could not be read, the picture is', err); }
      }
      return { blob: await previewOf(map), width: map.width, height: map.height, bounds: map.bounds, shown: true };
    }
    /** The original's pixels while colours are pointed out in it, one map at a time and for two minutes after the last. @type {{key: string, picture: Promise<any>}|null} */ let held = null; let letGo = /** @type {any} */ (0);
    /** The map finer than the picture shown, read when it is first asked for; null where there is nothing finer. @param {any} map @returns {Promise<any>} */
    function fine(map) {
      if (!map.kept || !(map.side > 1.05 * Math.max(map.width, map.height))) return Promise.resolve(null);
      const key = keyOf(map); const own = held && held.key === key ? held : { key, picture: pictureOf(map).then((x) => (x.shown ? null : x)) }; held = own;
      clearTimeout(letGo); letGo = setTimeout(() => { if (held === own) held = null; }, 120000); return own.picture;
    }
    /**
     * The municipality's words beside a row's box in the legend, read on this computer, as a proposal. @param {any} map @param {any} row a legend's row, with `at`
     * @param {(picture: Blob, how: any) => Promise<any>} read engines/ocr's @returns {Promise<string>} '' when nothing was read
     */
    async function wordsBeside(map, row, read) {
      let p = await fine(map);
      if (!p) { const image = await createImageBitmap(await previewOf(map)); const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.drawImage(image, 0, 0); image.close(); p = { rgba: g.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height, bounds: map.bounds }; }
      return legendText.read(p, placeOf(p).toPixel(row.at), Object.assign({}, row, row.hatch ? { hatch: Object.assign({}, row.hatch, { gap: row.hatch.gap * p.width / map.width }) } : {}), read);
    }
    /** A square of a picture around a pixel, white outside it. @param {any} picture @param {number} x @param {number} y @param {number} side */
    function cut(picture, x, y, side) {
      const out = new Uint8ClampedArray(side * side * 4).fill(255); const half = (side - 1) / 2; const { rgba, width, height } = picture;
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const [a, b] = [x - half + i, y - half + j]; if (a >= 0 && b >= 0 && a < width && b < height) { const q = (b * width + a) * 4; out.set(rgba.subarray(q, q + 4), (j * side + i) * 4); } }
      return out;
    }
    /**
     * The areas of the map, found by its legend and kept as proposals; those found before are replaced. The plan is not touched.
     * @param {string} planId @param {any} map @param {{least?: number|null, signal?: AbortSignal}} [o] least: the smallest area, in square metres
     * @returns {Promise<any>} the map's notes
     */
    async function find(planId, map, o = {}) {
      const notes = await work.read(planId); const before = entryOf(notes, map); const legend = before.legend;
      if (!legend.some((r) => !r.skip)) throw new Error(t('opdigi.err.nolegend')); if (!legend.every(whole)) throw new Error(t('opdigi.err.untyped'));
      const had = held && held.key === keyOf(map) ? await held.picture : null; held = null; const picture = had || await pictureOf(map, o.signal); if (o.signal && o.signal.aborted) throw new DOMException('stopped', 'AbortError'); const place = placeOf(picture); const least = Number(o.least) > 0 ? Number(o.least) : null;
      const wider = (picture.width || map.width) / map.width;
      const got = await colours.run(Object.assign({}, picture, { bounds: undefined, shown: undefined, legend: legend.map((r) => ({ id: r.id, colour: r.colour, at: place.toPixel(r.at), skip: r.skip, hatch: r.hatch ? Object.assign({}, r.hatch, { gap: r.hatch.gap * wider }, r.hatch.across ? { across: { angle: r.hatch.across.angle, gap: r.hatch.across.gap * wider } } : {}) : undefined })), frame: framed(place, before.frame), least: least ? least / (place.pixel * place.pixel) : undefined }), o.signal);
      const entry = Object.assign({}, before, { width: got.width, height: got.height, bounds: picture.bounds, least, cut: got.cut, small: picture.shown ? reducedOf(notes, map) : null, day: D.require('ui/i18n').formatDate(), areas: got.areas.map((a, i) => ({ id: 'a' + (i + 1), row: a.row, rings: a.rings, area: a.area, clear: a.clear, out: false, as: [] })) });
      await put(planId, entry); return entry;
    }

    /** An area's shape on the ground. @param {any} entry @param {number[][][]} rings @returns {any} a Polygon in WGS 84 */
    function shapeOf(entry, rings) {
      const { toGround } = placeOf(entry);
      return { type: 'Polygon', coordinates: rings.map((r) => { const c = r.map(toGround).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]); if (c.length && (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1])) c.push(c[0].slice()); return c; }).filter((r) => r.length > 3) };
    }
    /** An area's size on the ground, in square metres. @param {any} entry @param {any} a */
    const groundArea = (entry, a) => { const { pixel } = placeOf(entry); return a.area * pixel * pixel; };
    /** Some proposals changed in the notes. @param {string} planId @param {string} key @param {string[]} ids @param {(a: any) => void} change */
    async function mark(planId, key, ids, change) {
      const notes = await work.read(planId);
      return work.write(planId, { found: notes.found.map((f) => (f.key === key ? Object.assign({}, f, { areas: f.areas.map((a) => { if (!ids.includes(a.id)) return a; const b = Object.assign({}, a); change(b); return b; }) }) : f)) });
    }
    /**
     * Proposals approved: each becomes an area of the plan with what the legend says of its colour, in one step.
     * @param {string} planId @param {string} key the map's notes @param {string[]} ids @returns {Promise<string[]>} the areas made
     */
    async function approve(planId, key, ids) {
      const notes = await work.read(planId); const entry = notes.found.find((f) => f.key === key); const chosen = entry ? entry.areas.filter((a) => ids.includes(a.id)) : [];
      if (!chosen.length) throw new Error(t('planfind.err.none'));
      const steps = []; const made = []; const sure = uncertaintyOf(notes, entry);
      for (const a of chosen) {
        const says = entry.legend.find((r) => r.id === a.row); if (!says || says.skip || !whole(says)) throw new Error(t('opdigi.err.untyped'));
        const row = await planEdit.areaRow(planId, { tema: says.tema, innehallstyp: says.typ, precisering: says.heading, geometry: shapeOf(entry, a.rings) });
        row.egenskaper = JSON.stringify(Object.assign(JSON.parse(row.egenskaper || '{}'), says.heading ? { ursprungligRubrik: says.heading } : {}, sure ? { lagesosakerhet: sure } : {}));
        steps.push({ op: 'plan_area_add', params: { row: JSON.stringify(row) } }); made.push([a.id, String(row.objektid)]);
      }
      await planEdit.applyChanges(planId, steps, { tool: 'op-digitise', at: new Date().toISOString() });
      const by = new Map(/** @type {any} */ (made));
      await mark(planId, key, ids, (a) => { if (by.has(a.id)) { a.as = (a.as || []).concat(by.get(a.id)); a.out = false; } });
      return made.map((x) => x[1]);
    }
    /** Proposals left out, or taken back. @param {string} planId @param {string} key @param {string[]} ids @param {boolean} out */
    const leave = (planId, key, ids, out) => mark(planId, key, ids, (a) => { a.out = out; delete a.swept; });
    /**
     * The size under which areas are proposed to be left out together (P-1127): a square of an eightieth of the sheet's longest side, as it is on the ground, and so
     * larger the smaller the map's scale is; a round number of square metres. @param {any} entry @returns {number}
     */
    function smallest(entry) {
      const side = Math.max(entry.width, entry.height) * placeOf(entry).pixel / 80; const v = side * side; if (!(v > 0)) return 0; const ten = 10 ** Math.floor(Math.log10(v));
      return [1, 2, 5, 10].reduce((b, x) => (Math.abs(Math.log(x * ten / v)) < Math.abs(Math.log(b / v)) ? x * ten : b), ten);
    }
    /** The proposals not gone through that are smaller than `m2`, and their share of the size of all that was found. @param {any} entry @param {number} m2 @param {Set<string>} have the plan's objects @returns {{ids: string[], area: number, share: number}} */
    function under(entry, m2, have) {
      const all = entry.areas.map((a) => ({ a, m2: groundArea(entry, a) })); const small = all.filter((x) => x.m2 < m2 && !proposals.stateOf(x.a, have)); const sum = (list) => list.reduce((v, x) => v + x.m2, 0);
      return { ids: small.map((x) => x.a.id), area: sum(small), share: sum(small) / (sum(all) || 1) };
    }
    /** The proposals that were left out together for their size, until each is taken back. @param {any} entry @param {Set<string>} have @returns {string[]} */
    const sweptOf = (entry, have) => entry.areas.filter((a) => a.swept && proposals.stateOf(a, have) === 'out').map((a) => a.id);
    /** Proposals left out together for their size. @param {string} planId @param {string} key @param {string[]} ids */
    const sweep = (planId, key, ids) => mark(planId, key, ids, (a) => { a.out = true; a.swept = true; });
    /** The groups an area found can be of: every one but the plan's own geometry and its underlag. @returns {Array<[string, string]>} */
    const groups = () => Object.entries(plan.OP_CATEGORIES).filter(([k]) => !planEdit.NO_GROUP.has(k));

    return { SURE, maps, keyOf, entryOf, entries, placeOf, fine, pick, wordsBeside, twin, legendRow, whole, hex, keepLegend, keepFrame, keepUncertainty, uncertaintyOf, reducedOf, find, shapeOf, groundArea, approve, leave, smallest, under, sweptOf, sweep, stateOf: proposals.stateOf, groups };
  });
})();
