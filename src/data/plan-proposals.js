// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas found by machine in an older plan's map sheets (P-1057, data/plan-trace), as proposals beside the plan until a person approves
 * them. `find` reads a sheet that has its place (data/plan-scan) and keeps what it finds in the plan's working notes (data/plan-work
 * `found`), in the sheet's own pixels, so that the proposals follow when the sheet is placed anew. `approve` is the one way into
 * the plan: the areas chosen become the plan boundary, or uses or property areas with a provision that the person has decided, as one step
 * that is undone as any other, with how the position was determined.
 *
 * What a proposal says of itself is what was measured: how much of its outline is drawn on the sheet. It is no promise that it is right.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-proposals', ['data/datasets', 'data/plan-scan', 'data/plan-work', 'data/plan-trace', 'data/plan-edit', 'data/plan-exchange', 'data/pdf-lines', 'data/underlays', 'data/geo', 'data/clip-shapes', 'data/scan-lines'], (datasets, scan, work, trace, planEdit, exchange, pdfLines, underlays, geo, clipShapes, scanLines) => {
    const LINES = Object.freeze(['all', 'wide', 'none']);
    /** Colours nearer each other than this are the same on the sheet. */
    const ALIKE = 26;
    const t = (key, params) => D.t(key, params);
    const areaOf = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const [p, q] = [r[i], r[(i + 1) % r.length]]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
    const within = (p, ring) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) on = !on; } return on; };

    async function turfOf() { const g = /** @type {any} */ (globalThis); if (!g.turf) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); if (!g.turf) throw new Error(t('geo.err.load')); return clipShapes.safe(g.turf, 1e-5); }
    /** The lines and the texts a program has drawn on a page, in the picture's pixels; null for a page that is a picture. */
    async function drawnOn(item, width, signal) {
      const got = await underlays.bytesOf(item, 'original'); const pdf = D.require('engines/pdf'); const doc = await pdf.open(got.bytes);
      try {
        const page = await doc.getPage(Math.min(Math.max(1, item.page || 1), doc.numPages)); const lib = await pdf.load(); const config = await doc.getOptionalContentConfig().catch(() => null);
        const drawing = await pdfLines.read(page, config, { ops: lib.OPS, pen: (mm, c) => mm + ' ' + c, fill: (c) => c, arcs: (l) => l, text: 'text', known: () => '', alive: () => !(signal && signal.aborted) });
        if (!drawing) throw new DOMException('stopped', 'AbortError');
        if (drawing.scanned || !drawing.items.some((x) => x.kind !== 'text')) return null;
        const k = width / drawing.size[0];
        return { segments: trace.segmentsOf(drawing, width), texts: drawing.items.filter((x) => x.kind === 'text' && x.c && x.text).map((x) => ({ at: [x.c[0] * k, (drawing.size[1] - x.c[1]) * k], text: String(x.text).trim() })) };
      } finally { await doc.destroy(); }
    }
    /**
     * The areas of a sheet, found and kept as proposals; those found on it before are replaced, with the designations read on a scanned
     * sheet (`readMarks`) put into the new areas (P-1496). The plan is not touched.
     * @param {string} planId @param {any} kept the sheet's notes (data/plan-work `scans`) @param {{lines?: string, least?: number, signal?: AbortSignal}} [o] least: square metres on the ground
     * @returns {Promise<any>} the notes' `found` for the sheet
     */
    async function find(planId, kept, o = {}) {
      const { rgba, width, height, dpi, small } = await scan.read(kept, o.signal); const per = dpi || kept.dpi; const own = kept.kind === 'pdf' ? await drawnOn(kept, width, o.signal) : null;
      if (o.signal && o.signal.aborted) throw new DOMException('stopped', 'AbortError');
      const mm = Number(per) > 0 ? Number(per) / 25.4 : null; const pixel = kept.pixel || scan.fit(scan.pairsOf(kept, { width, height }), kept.transform).pixel;
      const lines = LINES.includes(String(o.lines)) ? String(o.lines) : 'all'; const side = mm || Math.max(width, height) / 600;
      const got = await trace.run({ rgba, width, height, mm, lines, least: Number(o.least) > 0 ? Number(o.least) / (pixel * pixel) / (side * side) : undefined, segments: own ? own.segments : undefined }, o.signal);
      const inside = (rings) => (own ? Array.from(new Set(own.texts.filter((x) => x.text && x.text.length <= 16 && within(x.at, rings[0]) && !rings.slice(1).some((r) => within(x.at, r))).map((x) => x.text))).slice(0, 4) : []);
      const areas = got.areas.map((a, i) => ({ id: 'a' + (i + 1), rings: a.rings, area: a.area, colour: a.colour, seen: a.seen, sign: a.sign, ...(a.hatch && a.hatch.across ? { across: true } : {}), ...(a.part ? { part: true } : {}), texts: inside(a.rings), out: false, as: [] }));
      if (got.boundary) areas.unshift({ id: 'plan', rings: got.boundary.rings, area: Math.abs(areaOf(got.boundary.rings[0])), colour: '', seen: got.boundary.seen, sign: '', texts: [], out: false, as: [] });
      const found = { key: scan.keyOf(kept), width, height, lines, least: Number(o.least) > 0 ? Number(o.least) : null, vector: !!own, cut: got.cut, ...(small ? { small: Math.max(width, height) } : {}), day: D.require('ui/i18n').formatDate(), areas };
      await work.write(planId, (notes) => {
        const was = notes.found.find((f) => f.key === found.key);
        if (!own && was && Array.isArray(was.marks)) marked(found, was.marks.map((m) => ({ at: [m.at[0] * width / was.width, m.at[1] * height / was.height], text: m.text })));
        return { found: notes.found.filter((f) => f.key !== found.key).concat([found]) };
      });
      return found;
    }

    // ---- the designations on a scanned sheet (P-1441) ---------------------------------------------------------------------
    const SIGN = /^(?:[A-ZÅÄÖ][A-Za-zåäö]{0,2}\d{0,2}|[a-zåäö]\d{1,2}|[IVX]{1,4}v?)$/u;
    /** A text on the map as a designation, or '' when it is none: a name, a house's number. The strokes of II and III are often read as l or 1. @param {string} text */
    function designation(text) {
      const parts = String(text || '').replace(/[.,:;()]/g, ' ').trim().split(/\s+/).map((p) => (/^[Il|1]{2,4}$/.test(p) && !/^1+$/.test(p) ? 'I'.repeat(p.length) : p));
      return parts.length <= 4 && parts.every((p) => SIGN.test(p)) ? parts.join(' ') : '';
    }
    /** Each designation in the smallest area it stands in, the plan's whole outline and hatched parts aside. @param {any[]} areas @param {Array<{at: number[], text: string}>} texts in the areas' own pixels @returns {Map<string, string[]>} by the area's id */
    function placed(areas, texts) {
      const by = new Map(); const list = areas.filter((a) => a.id !== 'plan' && !a.part).sort((a, b) => a.area - b.area);
      for (const x of texts) { const text = designation(x.text); if (!text) continue; const a = list.find((y) => within(x.at, y.rings[0]) && !y.rings.slice(1).some((r) => within(x.at, r))); if (!a) continue; const has = by.get(a.id) || []; if (!has.includes(text)) by.set(a.id, has.concat(text).slice(0, 6)); }
      return by;
    }
    /** The texts read on a sheet kept with it, and in the areas they stand in. @param {any} found changed @param {Array<{at: number[], text: string}>} texts in its own pixels @returns {Map<string, string[]>} by the area's id */
    function marked(found, texts) { const by = placed(found.areas, texts); for (const a of found.areas) if (a.id !== 'plan' && !a.part) a.texts = by.get(a.id) || []; found.marks = texts.map((x) => ({ at: x.at, text: designation(x.text) })).filter((x) => x.text); return by; }
    /** The most areas read one by one after the sheet as a whole, the largest first, and the longest side of such a picture in pixels. */
    const MOST_READ = 60; const AREA_SIDE = 1400;
    /** The designations that stand in one area, read in a picture of it alone. @param {any} canvas the sheet @param {number[]} size the areas' pixels @param {any} a @param {(picture: Blob) => Promise<{words?: any[]}>} reading */
    async function inArea(canvas, size, a, reading) {
      const ring = a.rings[0]; const [xs, ys] = [ring.map((c) => c[0]), ring.map((c) => c[1])]; const [x, y] = [Math.min(...xs), Math.min(...ys)]; const [w, v] = [Math.max(...xs) - x, Math.max(...ys) - y]; if (!(w > 6 && v > 6)) return [];
      const f = canvas.width / size[0]; const k = Math.min(4 * f, AREA_SIDE / Math.max(w, v)); const pad = 12;
      const cut = document.createElement('canvas'); cut.width = Math.round(w * k) + 2 * pad; cut.height = Math.round(v * k) + 2 * pad; const g = /** @type {CanvasRenderingContext2D} */ (cut.getContext('2d'));
      // What is outside is as the area's own ground, so that its edge is no stroke.
      g.fillStyle = a.colour || 'white'; g.fillRect(0, 0, cut.width, cut.height); g.imageSmoothingQuality = 'high'; g.translate(pad, pad); g.scale(k, k); g.translate(-x, -y); g.beginPath();
      for (const r of a.rings) { r.forEach((c, i) => (i ? g.lineTo(c[0], c[1]) : g.moveTo(c[0], c[1]))); g.closePath(); }
      g.clip('evenodd'); g.drawImage(canvas, 0, 0, size[0], size[1]);
      const blob = await new Promise((ok, no) => cut.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/png')); cut.width = 0;
      return scanLines.phrases((await reading(/** @type {Blob} */ (blob))).words || []).filter((q) => designation(q.text)).map((q) => ({ at: [x + (q.box[0] + q.box[2] / 2 - pad) / k, y + (q.box[1] + q.box[3] / 2 - pad) / k], text: q.text }));
    }
    /**
     * The designations of a scanned sheet read and kept with the areas they stand in. What is proposed of them is still the person's to approve.
     * @param {string} planId @param {any} found from the notes @param {(picture: Blob) => Promise<{words?: any[]}>} reading engines/ocr's, for words here and there @param {AbortSignal} [signal]
     * @returns {Promise<{texts: number, areas: number}>} the designations that stand in an area, and those areas
     */
    async function readMarks(planId, found, reading, signal) {
      const notes = await work.read(planId); const kept = notes.scans.find((x) => scan.keyOf(x) === found.key); if (!kept) throw new Error(t('planfind.err.noplace'));
      const { canvas } = await scan.sheet(kept); const size = [found.width, found.height]; let read = /** @type {Array<{at: number[], text: string}>} */ ([]);
      // The reading itself cannot be stopped, but nobody waits for it then.
      const stopped = new Promise((_ok, no) => { if (signal) signal.addEventListener('abort', () => no(new DOMException('stopped', 'AbortError')), { once: true }); }); stopped.catch(() => {}); let by = new Map(); const asked = (picture) => Promise.race([reading(picture), stopped]);
      try {
        read = (await scanLines.texts(canvas, size, asked, signal)).map((x) => ({ at: [x.c[0], size[1] - x.c[1]], text: x.text }));
        // An area where nothing was found is read by itself, larger and without what lies round it (G625).
        const had = placed(found.areas, read); const left = found.areas.filter((a) => a.id !== 'plan' && !a.part && !had.has(a.id)).sort((a, b) => b.area - a.area).slice(0, MOST_READ);
        for (const a of left) read.push(...await inArea(canvas, size, a, asked));
      } finally { canvas.width = 0; }
      await work.write(planId, (now) => ({ found: now.found.map((f) => { if (f.key !== found.key) return f; const next = Object.assign({}, f, { areas: f.areas.map((a) => Object.assign({}, a)) }); by = marked(next, read); return next; }) }));
      return { texts: Array.from(by.values()).reduce((n, l) => n + l.length, 0), areas: by.size };
    }
    /** The provision whose designation stands in an area, or null: with several, the longest one (B II before B), and none when two are as long. @param {any} a @param {any[]} provisions with `mark` */
    function named(a, provisions) {
      const texts = (a.texts || []).map(designation).filter(Boolean); const all = new Set(texts.flatMap((x) => x.split(' '))); const whole = new Set(texts.map((x) => x.replace(/ /g, '')));
      const hits = provisions.map((p) => ({ p, mark: designation(p.mark) })).filter((x) => x.mark && (whole.has(x.mark.replace(/ /g, '')) || x.mark.split(' ').every((m) => all.has(m)))).map((x) => ({ p: x.p, n: x.mark.replace(/ /g, '').length })).sort((x, y) => y.n - x.n);
      return hits.length && (hits.length === 1 || hits[0].n > hits[1].n) ? hits[0].p : null;
    }

    /** What has become of a proposal: 'ok' while the plan has an object made of it, 'out' when the person left it out, else ''. @param {any} a @param {Set<string>} ids the plan's objects */
    const stateOf = (a, ids) => ((a.as || []).some((id) => ids.has(id)) ? 'ok' : a.out ? 'out' : '');
    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    /** Whether two proposals have the same colour on the sheet, or both none. @param {any} a @param {any} b */
    function sameColour(a, b) { if (!a.colour || !b.colour) return a.colour === b.colour; const [p, q] = [rgb(a.colour), rgb(b.colour)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= ALIKE; }

    /**
     * Areas that lie together made one: the lines between them fall away, which is exact as neighbours have the same points on
     * them. Areas apart stay apart. @param {number[][][][]} shapes each area's rings @returns {number[][][][]} the rings of each area made
     */
    function joined(shapes) {
      const key = (p) => p[0] + ' ' + p[1]; const edges = new Map();
      for (const rings of shapes) for (const r of rings) for (let i = 0; i < r.length; i++) {
        const [a, b] = [r[i], r[(i + 1) % r.length]]; const [ka, kb] = [key(a), key(b)]; if (ka === kb) continue;
        if (edges.has(kb + '|' + ka)) edges.delete(kb + '|' + ka); else edges.set(ka + '|' + kb, [a, b]);
      }
      const from = new Map(); for (const e of edges.values()) { const k = key(e[0]); if (from.has(k)) from.get(k).push(e); else from.set(k, [e]); }
      const take = (k, d) => {
        const list = from.get(k); if (!list || !list.length) return null; let best = 0;
        // Where two corners touch, the sharpest turn to the right keeps the areas apart.
        if (list.length > 1 && d) { let most = -Infinity; list.forEach((e, i) => { const v = [e[1][0] - e[0][0], e[1][1] - e[0][1]]; const turn = Math.atan2(d[0] * v[1] - d[1] * v[0], d[0] * v[0] + d[1] * v[1]); if (turn > most) { most = turn; best = i; } }); }
        return list.splice(best, 1)[0];
      };
      const rings = [];
      for (const k of from.keys()) for (let e = take(k, null); e; e = take(k, null)) { const ring = [e[0]]; const start = k; while (key(e[1]) !== start) { const next = take(key(e[1]), [e[1][0] - e[0][0], e[1][1] - e[0][1]]); if (!next) break; ring.push(next[0]); e = next; } if (ring.length > 2) rings.push(ring); }
      const outer = rings.filter((r) => areaOf(r) > 0).sort((a, b) => areaOf(a) - areaOf(b)).map((r) => [r]);
      for (const r of rings) if (areaOf(r) < 0) { const o = outer.find((x) => within([(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2], x[0])); if (o) o.push(r); }
      return outer;
    }
    /** The function from a sheet's pixels, as the proposals have them, to the plan's geometry (WGS 84). @param {any} kept the sheet's notes @param {any} found */
    function placer(kept, found) {
      const f = scan.fit(scan.pairsOf(kept, found), kept.transform); if (!f.ok) throw new Error(t('planfind.err.noplace'));
      const point = (p) => { const [e, n] = scan.forward(f.m, p[0], p[1]); return [Math.round(e * 1000) / 1000, Math.round(n * 1000) / 1000]; };
      /** @param {number[][][]} rings @returns {any} a Polygon */
      return (rings) => geo.toWgs84({ type: 'Polygon', coordinates: rings.map((r) => { const c = r.map(point).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]); if (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1]) c.push(c[0].slice()); return c.reverse(); }).filter((r) => r.length > 3) }, 'EPSG:' + kept.crs);
    }
    /** An area's size on the ground, in square metres. @param {any} kept @param {any} a */
    const groundArea = (kept, a) => a.area * kept.pixel * kept.pixel;

    /**
     * Proposals approved: they become objects of the plan, in one step.
     * @param {string} planId @param {any} found from the notes @param {string[]} ids the proposals @param {{kind: string, entry?: any, values?: any, facts?: any, fields?: any}} spec what they become: `planomrade`, or
     *   a use or property area with its provision (data/plan-work `specOf`) @param {{join?: boolean}} [o] join: areas that lie together become one
     * @returns {Promise<{ids: string[], cut: number}>} the objects, and how many areas were cut at the plan boundary
     */
    async function approve(planId, found, ids, spec, o = {}) {
      const notes = await work.read(planId); const kept = notes.scans.find((s) => scan.keyOf(s) === found.key); if (!kept) throw new Error(t('planfind.err.noplace'));
      const mine = notes.found.find((f) => f.key === found.key); let chosen = mine ? mine.areas.filter((a) => ids.includes(a.id)) : []; if (!chosen.length) throw new Error(t('planfind.err.none'));
      const to = placer(kept, found); const whole = spec.kind === 'planomrade';
      // The outline of the whole plan lies over the areas: it is either that or they.
      if (chosen.length > 1) { const all = chosen.filter((a) => a.id === 'plan'); if (all.length) chosen = whole ? all : chosen.filter((a) => a.id !== 'plan'); }
      // A hatched part lies over the areas: made one with them it is theirs already.
      if ((whole || o.join) && chosen.some((a) => !a.part)) chosen = chosen.filter((a) => !a.part);
      const parts = whole || o.join ? joined(chosen.map((a) => a.rings)) : chosen.map((a) => a.rings);
      if (whole && parts.length !== 1) throw new Error(t('planfind.err.apart'));
      const rows = await rowsOf(planId); const boundary = rows.find((r) => r.objekttyp === 'planomrade' && geo.parseGeometry(r.geometri));
      let shapes = parts.map((r) => to(whole ? r.slice(0, 1) : r)); let cut = 0;
      if (!whole && boundary) {
        // What lies outside the plan's boundary is no part of the plan (a boundary drawn outside the area that was confirmed, moved in).
        const turf = await turfOf(); const edge = turf.feature(geo.parseGeometry(boundary.geometri)); const next = [];
        for (const g of shapes) {
          const got = turf.intersect(turf.featureCollection([turf.feature(g), edge])); const list = got ? turf.flatten(got).features.map((f) => f.geometry) : []; const size = list.reduce((s, x) => s + turf.area(x), 0); const was = turf.area(g);
          if (was - size <= 0.01 * was && was - size < 1) { next.push(g); continue; }
          // Slivers narrower than half a metre are the two outlines missing each other, no areas.
          cut++; for (const x of list) if (turf.area(x) >= 1 && 2 * turf.area(x) / Math.max(1, turf.length(turf.polygonToLine(turf.feature(x)), { units: 'meters' })) >= 0.5) next.push(x);
        }
        shapes = next; if (!shapes.length) throw new Error(t('planfind.err.outside'));
      }
      const facts = (g) => exchange.machineGeometry(JSON.stringify(g), { day: D.require('ui/i18n').formatDate(), scale: kept.scale, uncertainty: kept.uncertainty, vector: found.vector });
      const withFacts = (text, g) => { let e = {}; try { e = JSON.parse(text || '{}') || {}; } catch (_err) { /* none */ } return JSON.stringify(Object.assign(e, { geometrimetadata: facts(g) })); };
      const steps = []; const made = [];
      for (const raw of shapes) {
        const g = planEdit.checkGeometry(raw);
        if (whole && boundary) {
          steps.push({ op: 'plan_area_geometry', params: { objektid: String(boundary.objektid), geometri: JSON.stringify(g) } }, { op: 'plan_area_set', params: { objektid: String(boundary.objektid), fields: JSON.stringify({ egenskaper: withFacts(boundary.egenskaper, g) }) } });
          made.push(String(boundary.objektid)); continue;
        }
        const row = await planEdit.provisionRow(planId, { objekttyp: spec.kind, geometry: g, entry: spec.entry || null, values: spec.values, facts: spec.facts, fields: spec.fields });
        row.egenskaper = withFacts(row.egenskaper, g); steps.push({ op: 'plan_area_add', params: { row: JSON.stringify(row) } }); made.push(String(row.objektid));
      }
      await planEdit.applyChanges(planId, steps, { tool: 'plan-proposals', at: new Date().toISOString() });
      await mark(planId, found.key, chosen.map((a) => a.id), (a) => { a.as = (a.as || []).concat(made); a.out = false; });
      return { ids: made, cut };
    }
    /** The plan's rows as objects. @param {string} id */
    async function rowsOf(id) { const names = (await datasets.columns(id)).map((c) => c.name); return (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(names.map((n, i) => [n, r[i]])))); }
    /** Some proposals changed in the notes. @param {string} planId @param {string} key the sheet's @param {string[]} ids @param {(a: any) => void} change */
    async function mark(planId, key, ids, change) {
      const notes = await work.read(planId);
      return work.write(planId, { found: notes.found.map((f) => (f.key === key ? Object.assign({}, f, { areas: f.areas.map((a) => { if (!ids.includes(a.id)) return a; const b = Object.assign({}, a); change(b); return b; }) }) : f)) });
    }
    /** Proposals left out, or taken back. @param {string} planId @param {string} key @param {string[]} ids @param {boolean} out */
    const leave = (planId, key, ids, out) => mark(planId, key, ids, (a) => { a.out = out; });

    return { LINES, find, stateOf, sameColour, joined, placer, groundArea, approve, leave, designation, placed, readMarks, named };
  });
})();
