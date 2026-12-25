// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Fastighetsgräns's other two ways (P-983), on ui/bearbeta/model-tools' state, fields and sketch:
 *
 * - Byggnadslinje from the property boundary: a closed boundary, the change set's or the model's own, with a distance the person types
 *   for all its sides and, where a side has another, for that side. The line is shown as it will be, with the area inside it and
 *   whether the walls of the storey keep the distances, and made create_property_line of the kind setback, which names its boundary
 *   (core 1.77.0): the line is worked out anew when the boundary moves or is drawn anew. Distances that leave several areas give one
 *   line round them all (core 1.81.0, P-1354).
 * - Servitut: a line clicked and a width typed give a strip, a closed line of the kind easement.
 *
 * A line there is, of any of the three kinds, can be drawn anew in place too (edit_property_line): Rita names it, and the next line drawn
 * is its. A setback line drawn by hand belongs to no boundary any more; one worked out from distances belongs to the boundary chosen.
 *
 * The geometry is data/setback-lines'.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/setback-tool', ['ui/base', 'ui/basic', 'data/setback-lines', 'data/clip-shapes', 'viz/ol-storey', 'data/arc-outline'], (base, basic, lines, clipShapes, olStorey, arcs) => {
    const { h, t, i18n } = base;
    const WAYS = ['draw', 'distance'];
    const LIES = ['centre', 'left', 'right'];
    /** What of a storey stands at the building line. */
    const STANDS = /^Ifc(Wall|CurtainWall|Column)/i;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return x ? Number(x) : NaN; };
    const two = (v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    /** The outlines of one boundary drawn twice, in the change set and in the file its preview made, are one. */
    const same = (a, b) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.002));

    let turfLoading = null;
    /** Turf (vendor/turf), on first use. @returns {Promise<any>} */
    function ensureTurf() {
      if (!turfLoading) turfLoading = (/** @type {any} */ (globalThis).turf ? Promise.resolve() : D.assets.loadVendorScript('vendor/turf/turf.min.js')).then(() => { if (!(/** @type {any} */ (globalThis).turf)) throw new Error(t('geo.err.load')); return clipShapes.safe(/** @type {any} */ (globalThis).turf); }).catch((err) => { turfLoading = null; throw err; });
      return turfLoading;
    }

    /** The change set's lines of a kind, but for one made another line of by a later step. @param {any[]} ops @param {string} kind */
    function linesOf(ops, kind) {
      const other = new Set(ops.filter((op) => op && op.tool === 'set_attributes').flatMap((op) => op.items || []).filter((x) => x && x.object_type).map((x) => String(x.id)));
      return ops.filter((op) => op && op.tool === 'create_property_line' && op.ref && (op.kind || 'boundary') === kind && !other.has(String(op.ref)))
        .map((op) => drawnAnew(ops, op.ref, op));
    }
    /** The property boundaries among the change set's steps, the closed ones, their arcs in straight pieces. @param {any[]} ops */
    const boundariesOf = (ops) => arcs.flat(linesOf(ops, 'boundary').filter((op) => Array.isArray(op.outline)));
    /** A line as the change set last draws it anew (edit_property_line). @param {any[]} ops @param {any} id its ref or id @param {any} line {outline, name} */
    const drawnAnew = (ops, id, line) => ops.filter((x) => x && x.tool === 'edit_property_line' && String(x.id) === String(id)).reduce((now, x) => Object.assign({}, now, x.outline ? { outline: x.outline, points: null, further_outlines: x.further_outlines || null } : x.points ? { outline: null, points: x.points, further_outlines: null } : {}, x.name ? { name: x.name } : {}), line);

    /**
     * @param {any} kit s: the tools' state, options: model-tools' own, plot: the tool's fields {kind, land_id, name}, and from
     *   model-tools add, addAll, optionalNumber, render, card (the prompt anew), draw (the sketch anew), world and toStorey (between the storey's plane and
     *   the project's plan), inPlane, storey, keyOf, storeyArg
     */
    function create(kit) {
      const { s, options, plot } = kit;
      Object.assign(plot, { way: 'draw', from: '', again: '', all: '', sides: {}, width: '', lies: 'centre' });
      /** The model's own boundaries, read once per file: {key, list}. */
      let read = { key: '', list: /** @type {any[]} */ ([]) };
      let turf = null; let busy = false; let failed = false; let shown = { key: '', rings: /** @type {number[][][]} */ ([]), error: '' }; let status = /** @type {HTMLElement|null} */ (null);
      const mine = () => s.tool === 'propertyline';
      const derived = () => mine() && plot.kind === 'setback' && plot.way === 'distance';
      const easement = () => mine() && plot.kind === 'easement';
      const width = () => numberOf(plot.width);
      /** The lines of the kind chosen that can be drawn anew: {key, name, rings, open}. */
      function drawn() {
        if (plot.kind === 'boundary') return boundaries().map((x) => ({ key: x.key, name: x.name, rings: [x.outline], open: false }));
        const ops = (options.ops ? options.ops() : []) || []; const pair = (p) => [Number(p[0]), Number(p[1])];
        const of = (key, name, x) => ({ key, name, rings: (x.outline ? [x.outline].concat(x.further_outlines || []) : [x.points || []]).map((r) => arcs.chords(r, !!x.outline).map(pair)), open: !x.outline });
        const own = linesOf(ops, plot.kind).map((op) => of(String(op.ref), op.name || String(op.ref), op));
        const model = read.list.filter((x) => x.kind === plot.kind).map((x) => { const y = drawnAnew(ops, x.key.slice(1), { name: x.name, outline: x.open ? null : x.rings[0], points: x.open ? x.rings[0] : null, further_outlines: x.open ? null : x.rings.slice(1) }); return of(x.key, y.name, y); });
        return own.concat(model.filter((x) => !own.some((y) => same(x.rings[0], y.rings[0])))).filter((x) => x.rings[0].length > 1);
      }
      /** The line that is drawn anew, or null for a new one. */
      const again = () => (mine() && plot.again ? drawn().find((x) => x.key === plot.again) || null : null);
      /** A line as a step names it: its ref, or its id in the file. @param {any} x */
      const nameOf = (x) => (x.key.startsWith('#') ? Number(x.key.slice(1)) : x.key);

      /** Every closed boundary there is: {key, name, corners, outline}, the change set's first; the corners have the arcs, the outline is them in straight pieces. */
      function boundaries() {
        const ops = (options.ops ? options.ops() : []) || [];
        const of = (/** @type {string} */ key, /** @type {string} */ name, /** @type {any[]} */ ring) => { const corners = ring.map((p) => p.map(Number)); return { key, name, corners, outline: arcs.chords(corners) }; };
        const own = linesOf(ops, 'boundary').filter((op) => Array.isArray(op.outline)).map((op) => of(String(op.ref), op.name || op.land_id || String(op.ref), op.outline));
        return own.concat(read.list.filter((x) => !x.kind).map((x) => drawnAnew(ops, x.key.slice(1), x)).filter((x) => x.outline).map((x) => of(x.key, x.name, x.outline)).filter((x) => !own.some((y) => same(x.outline, y.outline))));
      }
      const chosen = () => { const list = boundaries(); return list.find((x) => x.key === plot.from) || list[0] || null; };
      /** Reads the model's lines when the tool is chosen, and Turf when distances are. */
      async function prepare() {
        const src = options.propertyLines ? options.propertyLines() : null;
        const reads = !!src && src.key !== read.key;
        const wants = derived() && !turf;
        if (busy || failed || (!wants && !reads)) return;
        busy = true;
        if (reads) read = { key: src.key, list: [] };
        try {
          const [lib, list] = await Promise.all([wants ? ensureTurf() : null, reads ? src.read() : null]);
          turf = lib || turf;
          if (list && src.key === read.key) read.list = list.map((x) => ({ key: '#' + x.id, name: x.name || '#' + x.id, outline: x.outline, kind: x.kind || null, rings: x.rings || null, open: !!x.open }));
        } catch (err) { s.error = String((err && err.message) || err); D.log('setback-tool', err); failed = !turf && !reads; } finally { busy = false; }
        if (mine()) { kit.draw(); kit.render(); }
      }

      /** What is typed for each side: its own distance, or the one for all; NaN where there is none. @param {any} from @param {any[]} sides */
      const distancesOf = (from, sides) => { const own = plot.sides[from.key] || {}; return sides.map((x) => { const v = numberOf(own[x.no]); return Number.isFinite(v) ? v : numberOf(plot.all); }); };
      /** The boundary chosen with its sides, distances and the line they give. */
      function result() {
        const from = chosen(); if (!from) return null;
        const sides = lines.sidesOf(from.corners); const distances = distancesOf(from, sides); const asked = distances.some((v) => v > 0);
        const key = JSON.stringify([from.corners, distances]);
        if (asked && turf && shown.key !== key) {
          shown = { key, rings: [], error: '' };
          try { shown.rings = lines.setback(turf, from.corners, distances); } catch (err) { shown.error = String((err && err.message) || err); D.log('setback-tool', err); }
        }
        return { from, sides, distances, asked, rings: asked && turf ? shown.rings : [], error: asked && turf ? shown.error : '' };
      }

      /** The outlines, in the project's plan, of the walls and columns on the storey, the change set's with them. */
      function building() {
        const plan = options.planOf && kit.storey() ? options.planOf(kit.keyOf(kit.storey())) : null; const ops = (options.pending || options.ops || (() => []))() || [];
        const gone = new Set(((options.ops ? options.ops() : []) || []).filter((op) => op.tool === 'delete_elements').flatMap((op) => op.ids.map(String)));
        const rings = plan ? (kit.inPlane(plan).outlines || []).filter((x) => STANDS.test(x.type) && !gone.has(String(x.id))).map((x) => x.rings[0]) : [];
        for (const op of ops) {
          if (gone.has(String(op.ref)) || (op.storey || null) !== kit.storeyArg() || !(op.tool === 'create_wall' || STANDS.test(op.ifc_class || op.class || ''))) continue;
          for (const x of olStorey.draftOf(op)) { const ring = x.part || x.outline || (x.pts ? lines.strip(x.pts, x.width || 0.2).outline : null); if (ring) rings.push(ring); }
        }
        return rings.filter((r) => r && r.length > 1).map((r) => r.map(kit.world));
      }
      /** What the line gives, said under the fields. @returns {Array<[string, string]>} each a kind and its text */
      function said() {
        const got = result();
        if (!got || !got.asked) return [];
        if (!turf) return [['wait', t('model.edit.setback.wait')]];
        if (got.error) return [['error', got.error]];
        const out = /** @type {Array<[string, string]>} */ ([got.rings.length ? ['area', t('model.edit.setback.area', { inside: two(got.rings.reduce((sum, r) => sum + lines.areaOf(r), 0)), plot: two(lines.areaOf(got.from.corners)) }) + (got.rings.length > 1 ? ' ' + t('model.edit.setback.parts', { n: got.rings.length }) : '')] : ['none', t('model.edit.setback.nothing')]]);
        const walls = building();
        if (!walls.length) return out;
        const at = lines.standing(got.from.corners, walls); const storey = String(kit.storey().name || '');
        const close = got.sides.flatMap((x, i) => (got.distances[i] > 0 && at.distances[i] < got.distances[i] - 0.0015 ? [t('model.edit.setback.close.side', { no: x.no, has: two(at.distances[i]), asked: two(got.distances[i]) })] : []));
        if (at.beyond) out.push(['beyond', t('model.edit.setback.beyond', { storey })]);
        if (close.length) out.push(['close', t('model.edit.setback.close', { storey, sides: close.join('; ') })]);
        else if (!at.beyond) out.push(['keeps', t('model.edit.setback.keeps', { storey })]);
        return out;
      }
      function tell() { if (status) status.replaceChildren(...said().map(([kind, text]) => h('p', { class: 'dm-xs ' + (['keeps', 'area', 'wait'].includes(kind) ? 'dm-help' : 'dm-warn'), 'data-setback-said': kind, text }))); }

      /** The building line written, one line round every area of it: a new one, or the one drawn anew. */
      function write() {
        s.error = ''; const got = result();
        if (!got) s.error = t('model.edit.setback.noboundary');
        else if (!got.asked) s.error = t('model.edit.setback.err.distance');
        else if (!turf) s.error = t('model.edit.setback.wait');
        else if (got.error || !got.rings.length) s.error = got.error || t('model.edit.setback.nothing');
        else {
          const line = { outline: got.rings[0], points: null, further_outlines: got.rings.length > 1 ? got.rings.slice(1) : null, boundary: nameOf(got.from) };
          if (again()) redraw(line); else kit.addAll([{ tool: 'create_property_line', args: Object.assign({ kind: 'setback', name: plot.name.trim() || null, land_id: null }, line) }]);
        }
        kit.draw(); kit.render();
      }

      /** The easement along the points clicked, in the storey's plane; false when it was not made. @param {number[][]} chain */
      function strip(chain) {
        const got = /** @type {any} */ (lines.strip(chain, width(), plot.lies));
        if (got.error) { s.error = t('model.edit.easement.err.' + got.error); return false; }
        if (again()) return redraw({ outline: got.outline.map(kit.world), points: null });
        return kit.addAll([{ tool: 'create_property_line', args: { outline: got.outline.map(kit.world), points: null, kind: 'easement', name: plot.name.trim() || t('model.edit.easement.name'), land_id: null } }]);
      }
      /** The line chosen drawn anew; the next line is a new one. @param {{outline: number[][]|null, points: number[][]|null, further_outlines?: number[][][]|null, boundary?: any}} line */
      function redraw(line) {
        const x = again(); if (!x || !kit.addAll([{ tool: 'edit_property_line', args: Object.assign({ id: nameOf(x), name: plot.name.trim() || null }, plot.kind === 'setback' ? { boundary: '' } : {}, line) }])) return false;
        plot.again = ''; return true;
      }
      /** Why a click gives no point: the line comes of the boundary, or the easement has no width yet. '' when it does. */
      const refused = () => (derived() ? t('model.edit.setback.click') : easement() && !(width() > 0) ? t('model.edit.easement.err.width') : '');

      /** @returns {Array<HTMLElement|null>} */
      function fields() {
        status = null;
        const change = (input) => { input.addEventListener('change', () => { s.error = ''; tell(); kit.card(); kit.draw(); }); return input; };
        const notLess = (v) => v >= 0;
        if (!mine()) return [];
        void prepare(); const list = drawn(); if (plot.again && !list.some((x) => x.key === plot.again)) plot.again = '';
        const which = list.length ? basic.select(t('model.edit.propertyline.again'), [{ value: '', label: t('model.edit.propertyline.again.none') }].concat(list.map((x) => ({ value: x.key, label: x.name }))), plot.again, (v) => { plot.again = v; s.error = ''; kit.draw(); kit.render(); },
          { inline: '', title: t(plot.kind === 'boundary' ? 'model.edit.propertyline.again.tip' : 'model.edit.propertyline.again.tip.' + plot.kind), 'data-plot-again': '' }) : null;
        if (plot.kind === 'boundary') return [which];
        if (easement()) {
          return [which, change(kit.optionalNumber(t('model.edit.easement.width'), plot, 'width', { title: t('model.edit.easement.width.tip'), 'data-easement-width': '' }, (v) => v > 0)),
            basic.select(t('model.edit.easement.lies'), LIES.map((v) => ({ value: v, label: t('model.edit.easement.lies.' + v) })), plot.lies, (v) => { plot.lies = v; kit.draw(); }, { inline: '', title: t('model.edit.easement.lies.tip'), 'data-easement-lies': '' })];
        }
        const way = basic.select(t('model.edit.setback.way'), WAYS.map((v) => ({ value: v, label: t('model.edit.setback.way.' + v) })), plot.way, (v) => { plot.way = v; failed = false; s.chain = []; s.error = ''; kit.draw(); kit.render(); }, { inline: '', title: t('model.edit.setback.way.tip'), 'data-setback-way': '' });
        if (!derived()) return [which, way];
        const all = boundaries(); const from = chosen();
        if (!from) return [which, way, h('p', { class: 'dm-help dm-xs', 'data-setback-none': '', text: t('model.edit.setback.noboundary') })];
        const own = plot.sides[from.key] || (plot.sides[from.key] = {}); const sides = lines.sidesOf(from.corners);
        for (const x of sides) if (own[x.no] === undefined) own[x.no] = '';
        status = h('div', { class: 'dm-stack-sm', role: 'status', 'data-setback-status': '' }); tell();
        return [which, way,
          all.length > 1 ? basic.select(t('model.edit.setback.from'), all.map((x) => ({ value: x.key, label: x.name })), from.key, (v) => { plot.from = v; kit.draw(); kit.render(); }, { inline: '', 'data-setback-from': '' }) : null,
          change(kit.optionalNumber(t('model.edit.setback.all'), plot, 'all', { title: t('model.edit.setback.all.tip'), 'data-setback-all': '' }, notLess)),
          ...sides.map((x) => change(kit.optionalNumber(t('model.edit.setback.side', { no: x.no, length: two(x.length) }), own, String(x.no), { title: t('model.edit.setback.side.tip'), 'data-setback-side': String(x.no) }, notLess))),
          basic.button({ label: t(plot.again ? 'model.edit.setback.redraw' : 'model.edit.setback.make'), icon: 'check', size: 'sm', title: t('model.edit.setback.make.tip'), 'data-setback-make': '', onClick: write }),
          status];
      }
      /** The way that is chosen, drawn in the storey's plane: the boundary with its sides numbered and the line, or the strip. */
      function sketch() {
        const closed = (r) => r.concat([r[0]]); const was = again();
        const old = was ? was.rings.map((r) => ({ pts: was.open ? r.map(kit.toStorey) : closed(r.map(kit.toStorey)) })) : [];
        if (easement() && s.chain.length && width() > 0) {
          const got = /** @type {any} */ (lines.strip(s.hover ? s.chain.concat([s.hover]) : s.chain, width(), plot.lies));
          return got.outline ? old.concat([{ pts: closed(got.outline) }]) : old;
        }
        const got = derived() ? result() : null;
        if (!got) return old;
        return got.sides.map((/** @type {any} */ x) => { const pts = x.points.map(kit.toStorey); const i = Math.floor((pts.length - 1) / 2); return { pts, label: t('model.edit.setback.side.short', { no: x.no }), at: [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2] }; })
          .concat(/** @type {any[]} */ (old), /** @type {any[]} */ (got.rings.map((r) => ({ pts: closed(arcs.chords(r).map(kit.toStorey)) }))));
      }
      /** The key of what to do next, '' where model-tools' own says it. */
      const hint = () => (derived() ? (chosen() ? 'model.edit.setback.hint' : 'model.edit.setback.noboundary') : easement() && !(width() > 0) ? 'model.edit.easement.err.width' : '');

      return { derived, easement, again, redraw, refused, strip, fields, sketch, hint, write, result };
    }
    return { create, boundariesOf };
  });
})();
