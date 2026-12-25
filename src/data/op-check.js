// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Swedish comprehensive plan tried against the national specification Översiktsplan 1.0 before it is delivered (the requirements
 * are data/natspec-op's): each rule the plan breaks, with the objects it is about. What the exporter puts right by itself on the way
 * out (io/exporters/oversiktsplan) is information, and so is what only an adopted plan has to have while this one is not. What the
 * file would lack of the schema's mandatory fields is asked of the exporter itself, so that a plan without a stop here gives a file
 * the schema takes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-check', ['data/datasets', 'data/dataset-files', 'data/plan', 'data/geo', 'data/op-model', 'data/op-catalog', 'data/op-sections-check', 'data/natspec-op', 'viz/op-symbols'], (datasets, dsFiles, plan, geo, model, opCatalog, opSections, spec, opSymbols) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const factsOf = (r) => { try { const e = JSON.parse(str(r.egenskaper) || '{}'); return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_e) { return {}; } };
    const listOf = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
    const BOOKMARK = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
    /** Spikes: two parts of a line that turn back on themselves by this many degrees or less (ÖP-X05). */
    const SPIKE = 12;
    const turn = () => new Promise((r) => setTimeout(r, 0));
    const BY_ID = new Map(spec.requirements.map((r) => [r.id, r]));
    /** A requirement with its words in the UI language, or null. @param {string} id @returns {{id: string, level: string, checked: boolean, text: string}|null} */
    function requirement(id) {
      const r = BY_ID.get(id); if (!r) return null;
      return { id: r.id, level: r.level, checked: r.checked, text: String(D.require('ui/i18n').language()) === 'sv' ? r.sv : r.en };
    }

    // ---- lines ------------------------------------------------------------------------------------------------
    /** The lines of a geometry in metres: [{points, ring}], a repeated point left out. */
    function linesOf(g) {
      const out = [];
      const take = (coords, ring) => {
        const pts = [];
        for (const c of coords || []) { const p = geo.wgs84ToSweref(c[0], c[1]); const last = pts[pts.length - 1]; if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.001) pts.push(p); }
        if (ring && pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.001) pts.pop();
        if (pts.length > 1) out.push({ points: pts, ring });
      };
      const c = g.coordinates;
      if (g.type === 'LineString') take(c, false);
      else if (g.type === 'MultiLineString') c.forEach((l) => take(l, false));
      else if (g.type === 'Polygon') c.forEach((r) => take(r, true));
      else if (g.type === 'MultiPolygon') c.forEach((p) => p.forEach((r) => take(r, true)));
      return out;
    }
    /** Whether a line (or a ring) crosses itself. @param {{points: number[][], ring: boolean}} line */
    function crossing({ points, ring }) {
      const n = points.length; const parts = [];
      for (let i = 0; i + (ring ? 0 : 1) < n; i++) { const a = points[i]; const b = points[(i + 1) % n]; parts.push({ i, a, b, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); }
      parts.sort((p, q) => p.x0 - q.x0);
      const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
      for (let k = 0; k < parts.length; k++) {
        const p = parts[k];
        for (let m = k + 1; m < parts.length && parts[m].x0 <= p.x1; m++) {
          const q = parts[m];
          if (q.y0 > p.y1 || q.y1 < p.y0) continue;
          const d = Math.abs(p.i - q.i);
          if (d <= 1 || (ring && d === n - 1)) continue;
          if (side(p.a, p.b, q.a) * side(p.a, p.b, q.b) < 0 && side(q.a, q.b, p.a) * side(q.a, q.b, p.b) < 0) return true;
        }
      }
      return false;
    }
    /** Whether a line (or a ring) has a spike. @param {{points: number[][], ring: boolean}} line */
    function spiked({ points, ring }) {
      const n = points.length;
      if (n < 3) return false;
      const least = Math.cos(SPIKE * Math.PI / 180);
      for (let i = ring ? 0 : 1; i < (ring ? n : n - 1); i++) {
        const b = points[i]; const a = points[(i + n - 1) % n]; const c = points[(i + 1) % n];
        const u = [a[0] - b[0], a[1] - b[1]]; const v = [c[0] - b[0], c[1] - b[1]];
        if ((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1])) >= least) return true;
      }
      return false;
    }

    /** Two corners nearer each other than this are one, and a corner this near a line lies on it (metres). */
    const NEAR = 0.01;
    /**
     * Why an area is not valid, so that other programs may refuse it or measure it wrong (P-1347): 'few' (a ring without three corners, or without an area),
     * 'crossed' (a ring that crosses itself or comes back to one of its corners), 'between' (two of its rings cross or share a side); '' when it is valid
     * or no area. @param {any} g GeoJSON in degrees @returns {''|'few'|'crossed'|'between'}
     */
    function invalid(g) {
      if (!g || !/Polygon$/.test(g.type)) return '';
      const rings = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates || []).flat(); const parts = []; let flat = false;
      for (let r = 0; r < rings.length; r++) {
        const one = linesOf({ type: 'Polygon', coordinates: [rings[r]] })[0]; const p = one ? one.points : []; const n = p.length; if (n < 3) return 'few';
        let area = 0; let round = 0; for (let i = 0; i < n; i++) { const a = p[i]; const b = p[(i + 1) % n]; area += (a[0] - p[0][0]) * (b[1] - p[0][1]) - (b[0] - p[0][0]) * (a[1] - p[0][1]); round += Math.hypot(b[0] - a[0], b[1] - a[1]); parts.push({ r, i, n, a, b, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); }
        if (Math.abs(area) < 0.001 * round) flat = true;
      }
      const off = (p, q, c) => { const d = ((q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]); return Math.abs(d) <= NEAR ? 0 : Math.sign(d); };
      const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= NEAR; let between = false;
      parts.sort((p, q) => p.x0 - q.x0);
      for (let k = 0; k < parts.length; k++) {
        const p = parts[k];
        for (let m = k + 1; m < parts.length && parts[m].x0 <= p.x1; m++) {
          const q = parts[m]; if (q.y0 > p.y1 || q.y1 < p.y0) continue;
          const own = p.r === q.r; if (own && between) continue;
          const d = Math.abs(p.i - q.i); if (own && (d === 1 || d === p.n - 1)) continue;
          const cross = off(p.a, p.b, q.a) * off(p.a, p.b, q.b) < 0 && off(q.a, q.b, p.a) * off(q.a, q.b, p.b) < 0;
          if (own) { if (cross || same(p.a, q.a)) return 'crossed'; } else if (cross || (same(p.a, q.a) && same(p.b, q.b)) || (same(p.a, q.b) && same(p.b, q.a))) between = true;
        }
      }
      return flat ? 'few' : between ? 'between' : '';
    }

    // ---- the rules ----------------------------------------------------------------------------------------------
    /**
     * What a rule says of the plan: null when the plan follows it or it is not about this plan, else {rows (the objects), what (words
     * beside the rule), as: 'later' (only an adopted plan has to), 'written' (the exporter puts it right) or 'info'}.
     * @type {Record<string, (x: any) => any>}
     */
    const TRIED = {
      'ÖP-X01': (x) => (x.missing.length ? { rows: x.content.filter((r) => (!str(r.planhandelse) && !str(x.info.status)) || (!model.dayOf(r.planhandelse_datum) && !model.dayOf(x.info.datumPlanhandelse))), what: x.missing.map((m) => D.t('op.export.field.' + m.field)).join(', ') } : null),
      'OP-JSON-003': (x) => { const bad = x.links.filter((l) => !BOOKMARK.test(l.avsnitt)); return bad.length ? { rows: x.rowsOf(bad.map((l) => l.objektid)), what: Array.from(new Set(bad.map((l) => l.avsnitt))).slice(0, 5).join(', ') } : null; },
      'OP-JSON-004': (x) => (str(x.info.kommunkod) && !/^\d{4}$/.test(str(x.info.kommunkod)) ? { what: str(x.info.kommunkod) } : null),
      'OP-JSON-006': (x) => (x.unknown.size ? { rows: x.unknownRows, what: Array.from(x.unknown).slice(0, 5).join(', ') } : null),
      'OP-JSON-032': (x) => (x.info.digitaltUrsprung !== false ? null : !x.has('Översiktsplan') || !x.group('plangeometri').length ? {} : x.content.length > 1 ? { as: 'written' } : null),
      'OP-JSON-034': (x) => x.some(x.group('plangeometri').filter((r) => !x.shape(r))),
      'OP-JSON-036': (x) => (x.info.digitaltUrsprung === false && (x.decisions.length || x.links.length) ? { as: 'written' } : null),
      'OP-JSON-038': (x) => x.some(x.group('omrade').filter((r) => !x.shape(r))),
      'OP-JSON-042': (x) => (x.has('Länsstyrelsens granskningsyttrande') && x.has('Miljökonsekvensbeskrivning') ? null : { as: x.adopted ? '' : 'later' }),
      'OP-JSON-044': (x) => (x.info.digitaltUrsprung !== true || x.decisions.length ? null : { as: x.adopted ? '' : 'later' }),
      'OP-JSON-060': (x) => x.some(x.content.filter((r) => model.fold(r.innehallstyp) === model.fold(model.ENERGY)), 'written'),
      'OP-JSON-061': (x) => x.some(x.content.filter((r) => model.bareType(r.innehallstyp) && (str(r.precisering) || str(r.kompletterande))), 'written'),
      'OP-JSON-062': (x) => { const other = Array.from(new Set(x.underlag.map((u) => u.typ).filter((k) => k && !model.sentUnderlag(k)))); return other.length ? { as: 'written', what: other.join(', ') } : null; },
      'OP-040': (x) => x.some(x.group('riksintressen').concat(x.group('riksintressenop')).filter((r) => { const f = factsOf(r); return !str(f.riksintresse) && !listOf(f.externReferens).length; })),
      'OP-046': (x) => (x.info.digitaltUrsprung !== true || ['plangeometri', 'markochvattenanvandning', 'utvecklingsinriktning'].every((k) => x.group(k).length) ? null : { as: x.adopted ? '' : 'later' }),
      'OP-052': (x) => (model.dayOf(x.info.datumPaborjat) > '2026-12-31' && x.info.digitaltUrsprung === false ? {} : null),
      'OP-053': (x) => (x.info.digitaltUrsprung === true && !str(x.info.digitaliseringsbeskrivning) ? { as: 'info' } : null),
      'OP-054': (x) => x.some(x.group('plangeometri').concat(x.group('omrade')).filter((r) => { const g = x.shape(r); return g && !/Polygon$/.test(g.type); })),
      'OP-056': (x) => x.some(x.group('riksintressen').concat(x.group('riksintressenop')).filter((r) => { const g = x.shape(r); return g && /^Multi/.test(g.type) && g.coordinates.length > 1; })),
      'OP-057': (x) => {
        const kinds = new Map();
        for (const r of x.content) { const k = [opSymbols.groupOf(r), model.fold(r.innehallstyp), model.fold(r.kompletterande)].join('\u0000'); kinds.set(k, (kinds.get(k) || []).concat(r)); }
        return x.some(Array.from(kinds.values()).filter((l) => l.length > 1 && !l.some((r) => x.shape(r))).flat());
      },
      'ÖP-X04': (x) => x.some(x.crossed),
      'ÖP-X05': (x) => x.some(x.spikes),
      'ÖP-X07': (x) => { const bad = x.files.filter((f) => f.kind === 'textdokument' && !/\.(docx|docm)$/i.test(f.name)); return bad.length ? { what: bad.map((f) => f.name).join(', ') } : null; },
    };
    /** What the app sees to by how it writes the file: one plan, a decision about the plan or its content, the ids kept. */
    const KEPT = new Set(['OP-JSON-001', 'OP-JSON-002', 'OP-JSON-005', 'OP-045']);
    /** Tried by their own checks, which have their own findings in Kontrollera. */
    const ELSEWHERE = new Set(['OP-048', 'OP-050', 'OP-055']);

    /** The values the ÖP catalogue lacks, as the file would have them (the content types are the catalogue check's own). */
    async function unknownIn(x) {
      const written = opCatalog.writer(await opCatalog.load(), opCatalog.startOf(x.info));
      const ask = (value, group, row) => { if (str(value) && !written(value, group).vardereferens) { x.unknown.add(str(value)); if (row && !x.unknownRows.includes(row)) x.unknownRows.push(row); } };
      ask(x.info.status, 'Planhändelse');
      for (const u of x.underlag) if (model.sentUnderlag(u.typ)) ask(u.typ, 'Underlag');
      for (const r of x.content) {
        const grupp = plan.OP_CATEGORIES[r.tema] || str(r.tema);
        ask(str(r.innehallstyp) || grupp, grupp, r); ask(r.planhandelse, 'Planhändelse', r);
        if (str(r.kompletterande) && !model.bareType(r.innehallstyp) && !written(r.kompletterande, 'Kompletterande mark- och vattenanvändning').vardereferens) ask(r.kompletterande, undefined, r);
        for (const v of listOf(factsOf(r).sambandsniva)) ask(v, 'Sambandsnivå', r);
      }
      for (const l of x.links) ask(plan.sectionType(l.typ), 'Avsnittstyp');
    }
    /**
     * Try a plan of the workspace. Null for one the specification is not about.
     * @param {any} meta the dataset @param {any[]} rows its rows (data/plan fromRows)
     * @returns {Promise<{found: Array<{id: string, level: string, as: string, rows: any[], what: string}>, kept: string[], untried: string[]}|null>}
     *   found: the rules the plan breaks; kept: those it follows; untried: those the app cannot try
     */
    async function run(meta, rows) {
      const info = (meta && meta.plan) || null;
      if (!info || info.slag !== 'oversiktsplan' || (info.land && info.land !== 'SE')) return null;
      const content = rows.filter((r) => str(r.tema) !== 'underlag');
      const shapes = new Map(); const shape = (r) => { if (!shapes.has(r)) shapes.set(r, r.geometri ? geo.parseGeometry(r.geometri) : null); return shapes.get(r); };
      const exported = await D.ensure(['export'], () => D.require('io/exporters/oversiktsplan').make(meta.id));
      const underlag = model.underlagOf(info);
      const x = {
        info, content, shape, underlag, missing: exported.missing, adopted: model.adopted(info.status), links: (await opSections.linksOf(meta.id)).filter((l) => l.avsnitt), decisions: model.decisionsTaken(info, plan.normId(info.objektid)), files: await dsFiles.list(meta.id),
        group: (id) => content.filter((r) => opSymbols.groupOf(r) === id), has: (typ) => underlag.some((u) => model.fold(u.typ) === model.fold(typ) && u.dokument.length),
        rowsOf: (ids) => { const want = new Set(ids.map(plan.normId)); return content.filter((r) => want.has(plan.normId(r.objektid))); }, some: (list, as = '') => (list.length ? { rows: list, as } : null),
        unknown: new Set(), unknownRows: [], crossed: [], spikes: [],
      };
      await unknownIn(x);
      let k = 0;
      for (const r of content) {
        const g = shape(r); if (!g) continue;
        const lines = linesOf(g);
        if (lines.some(crossing)) x.crossed.push(r);
        if (lines.some(spiked)) x.spikes.push(r);
        if (++k % 50 === 0) await turn();
      }
      const found = []; const kept = []; const untried = [];
      for (const q of spec.requirements) {
        if (ELSEWHERE.has(q.id)) continue;
        if (!q.checked) { untried.push(q.id); continue; }
        const hit = KEPT.has(q.id) ? null : TRIED[q.id](x);
        if (hit) found.push({ id: q.id, level: q.level, as: hit.as || '', rows: hit.rows || [], what: hit.what || '' }); else kept.push(q.id);
      }
      return { found, kept, untried };
    }
    return { TRIED, KEPT, ELSEWHERE, requirement, run, crossing, spiked, invalid };
  });
})();
