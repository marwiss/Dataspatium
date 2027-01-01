// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The geometry of a detailed plan's map, for any map library (B-90: the plan map in OpenLayers, the list of provisions beside it):
 * the plan's rows as areas in the map's metric grid, the boundary lines of BFS 2020:6 (3.1–3.4) with their hierarchy, and the
 * designation blocks that a paper plan map keeps together (B-85). Pure logic; the drawing is viz/plan-symbols.
 *
 * An area is {id, part, kind, row, rows, code, symbol, block, rings} (`rows` the uses of a use area with several, else the row) where kind is 'plan' (the plan area), 'use' (användningsområde),
 * 'prop' (egenskapsområde or administrative area, with egenskapsgräns) or 'sec' (with sekundär egenskapsgräns), the rings are
 * closed and in the map's coordinates (metres), `symbol` a pattern (prick, kors, ring) and `block` the designation drawn on the map:
 * {big?: 'B', rows?: ['e₁ f₁'], height?: '+12,0'}. A row without a designation and without a pattern has no block: a provision
 * that holds in the whole plan area is never marked with a dash.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-geometry', ['data/geo', 'data/plan-xplan'], (geo, xplan) => {
    const GERMAN = new Set(Object.values(xplan.HEADINGS));
    /** A Bebauungsplan's row, whose designation is written as it is: no index of the app's own (o, WA), and its words together (GRZ 0,4). @param {any} row */
    const asWritten = (row) => !!row && GERMAN.has(row.kategori);
    const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
    /** A designation with its index written below the line, as BFS 2020:6 2.3 shows it ('e1' → 'e₁', 'GATA1' → 'GATA₁'); a number after anything but a letter is
     * no index (the plan's own number 2024-05, G650). @param {any} code */
    function subscript(code) {
      const s = String(code === null || code === undefined ? '' : code).replace(/#/g, '').trim();
      return s.replace(/(\p{L})(\d+)(?=$|[\s,)\]])/gu, (_m, pre, digits) => pre + digits.split('').map((d) => SUB[d]).join(''));
    }
    const round3 = (v) => Math.round(v * 1000) / 1000;
    /** Property designations on one line of a use's block at most. */
    const BLOCK_ROW = 5;
    const DIGIT = Object.fromEntries(Object.entries(SUB).map(([d, s]) => [s, d]));
    /** Designations in the order of their letters, then of their indices (e₂ before e₁₀). @param {string} a @param {string} b */
    function byDesignation(a, b) {
      const split = (s) => { const m = /^(.*?)([₀-₉]*)$/.exec(s) || ['', s, '']; return [m[1], Number(m[2].split('').map((c) => DIGIT[c]).join('')) || 0]; };
      const [la, na] = split(a); const [lb, nb] = split(b);
      return la.localeCompare(lb, 'sv') || na - nb;
    }
    /**
     * The designations as the plan map writes them: a property or administrative provision whose designation is letters without
     * an index gets one (BFS 2020:6 2.3: 'e' → 'e₁'), numbered per letter in the order of the wordings, the same wording the same
     * number, an index the plan has already used skipped; every other designation as `subscript` writes it. Sundsvall's NGP layers,
     * for one, give 'e' where the plan map says e₁. A use whose designation stands for several wordings in the plan is told apart
     * the same way (GATA₁ Huvudgata, GATA₂ Lokalgata), the wording that is only the use's own name (C Centrum beside C₁) left as
     * it is, as the municipalities' plan maps have them. The rows are not changed. @param {any[]} rows @returns {Map<any, string>}
     */
    function designations(rows) {
      const out = new Map();
      const bare = /^[a-zåäö]+$/;
      const bareUse = /^[A-ZÅÄÖ]+$/;
      const text = (v) => String(v === null || v === undefined ? '' : v).trim();
      const used = new Map();
      const wanting = new Map();
      const uses = new Map();
      const want = (into, raw, r) => {
        if (!into.has(raw)) into.set(raw, new Map());
        const w = text(r.formulering);
        if (!into.get(raw).has(w)) into.get(raw).set(w, []);
        into.get(raw).get(w).push(r);
      };
      for (const r of rows || []) {
        const raw = text(r.beteckning).replace(/#/g, '');
        if (r.objekttyp === 'planomrade') { out.set(r, raw); continue; }
        const m = /^([a-zåäöA-ZÅÄÖ]+)(\d+)$/.exec(raw);
        if (m) { if (!used.has(m[1])) used.set(m[1], new Set()); used.get(m[1]).add(Number(m[2])); }
        if (asWritten(r)) { out.set(r, subscript(raw)); continue; }
        if ((r.objekttyp === 'egenskap' || r.objekttyp === 'administrativ') && bare.test(raw)) want(wanting, raw, r);
        else if (r.objekttyp === 'anvandning' && bareUse.test(raw)) want(uses, raw, r);
        else out.set(r, subscript(raw));
      }
      const number = (letter, wordings, byWording) => {
        const taken = used.get(letter) || new Set();
        let n = 0;
        for (const w of wordings.sort((a, b) => a.localeCompare(b, 'sv'))) {
          do n++; while (taken.has(n));
          for (const r of byWording.get(w)) out.set(r, subscript(letter + n));
        }
      };
      for (const [letter, byWording] of wanting) number(letter, Array.from(byWording.keys()), byWording);
      for (const [code, byWording] of uses) {
        const wordings = Array.from(byWording.keys());
        // The wording that is the use's own name (its category) keeps the bare designation.
        const own = wordings.filter((w) => wordings.length < 2 || byWording.get(w).some((r) => w.toLocaleLowerCase('sv') === text(r.kategori).toLocaleLowerCase('sv')));
        for (const w of own) for (const r of byWording.get(w)) out.set(r, code);
        if (own.length < wordings.length) number(code, wordings.filter((w) => !own.includes(w)), byWording);
      }
      return out;
    }
    const keyOf = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3);

    // ---- the plan's rows as areas ---------------------------------------------------------------------------------------
    /** The pattern of a provision (BFS 2020:6: prickmark, korsmark, ringmark), from the catalogue's symbol or its wording. */
    function patternOf(row, entry) {
      const words = [entry && entry.symbol, row.symbol, row.underkategori, row.formulering].filter(Boolean).join(' ').toLowerCase();
      if (/prickmark|får inte förses med (byggnad|byggnadsverk)/.test(words)) return 'prick';
      if (/endast förses med byggnadsverk under mark|ringmark/.test(words)) return 'ring';
      if (/korsmark|endast förses med (viss typ av byggnadsverk|komplementbyggnad|uthus)/.test(words)) return 'kors';
      return '';
    }
    /** The symbol a provision draws on its line or point (BFS 2020:6: utfart, stängsel, höjd över nollplanet), or ''. */
    function lineSymbolOf(row, entry) {
      const words = [entry && entry.symbol, row.symbol, row.underkategori, row.formulering].filter(Boolean).join(' ').toLowerCase();
      if (/utfart får inte finnas|utfartsförbud/.test(words)) return 'utfart';
      if (/stängsel ska finnas/.test(words)) return 'stangsel';
      if (/höjd över nollplanet/.test(words)) return 'nollplan';
      return '';
    }
    /** The facts kept as JSON in `egenskaper`, or {}. */
    function factsOf(row) {
      if (!row || !row.egenskaper) return {};
      if (typeof row.egenskaper === 'object') return row.egenskaper;
      try { const v = JSON.parse(row.egenskaper); return v && typeof v === 'object' ? v : {}; } catch (_e) { return {}; }
    }
    /** The kind of boundary an object of the plan has, or '' for objects without one. */
    function kindOf(row) {
      const typ = String((row && row.objekttyp) || '');
      if (typ === 'planomrade') return 'plan';
      if (typ === 'anvandning') return 'use';
      if (typ === 'egenskap' || typ === 'administrativ') return factsOf(row).sekundarEgenskapsgrans === true ? 'sec' : 'prop';
      return '';
    }
    /** A height of a provision as the plan map writes it (+12,0), when it has one. */
    function heightOf(row) {
      const v = row.overkant !== null && row.overkant !== undefined && row.overkant !== '' ? row.overkant : null;
      if (v === null || !Number.isFinite(Number(v))) return '';
      return '+' + Number(v).toFixed(1).replace('.', ',');
    }
    // ---- an area with several uses (BFS 2020:6 allmänt råd 2.5) ------------------------------------------------------------
    /** A row's geometry as compared: its GeoJSON's type and coordinates as text (key order and spacing aside), or '' without one. */
    function geometryKey(row) {
      const g = geo.parseGeometry(row && row.geometri);
      return g && g.type ? JSON.stringify({ type: g.type, coordinates: g.coordinates || null }) : '';
    }
    /**
     * The area a row belongs to: the uses (objekttyp anvandning) with the same geometry are one use area with several uses, a
     * combination such as BD (each use stays its own provision, a row of its own); every other row is an object of its own.
     * @param {any} row @returns {string}
     */
    function areaKey(row) {
      const g = row && row.objekttyp === 'anvandning' ? geometryKey(row) : '';
      return g ? 'anvandning\u0000' + g : 'row\u0000' + String(row && (row.objektid || row._i));
    }
    /** The rows of the same area as `row` among `rows` (itself first when alone), in the plan's order. @param {any[]} rows @param {any} row */
    function areaRows(rows, row) {
      const k = areaKey(row);
      const same = (rows || []).filter((r) => areaKey(r) === k);
      return same.length ? same : [row];
    }
    /** The plan's rows by area, in the order of their first rows: [{key, rows}]. @param {any[]} rows */
    function groupAreas(rows) {
      const out = new Map();
      for (const r of rows || []) { const k = areaKey(r); if (!out.has(k)) out.set(k, { key: k, rows: [] }); out.get(k).rows.push(r); }
      return Array.from(out.values());
    }
    const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    /** Whether a use is delimited vertically (BFS 2020:5 3 kap. 2 §): it has a lower or an upper height. @param {any} row */
    const vertical = (row) => !!row && (known(row.underkant) || known(row.overkant));
    /** The heights a provision holds between [lower, upper], the open sides infinite. @param {any} row @returns {number[]} */
    const heightRange = (row) => [known(row.underkant) ? Number(row.underkant) : -Infinity, known(row.overkant) ? Number(row.overkant) : Infinity];
    /** Whether two provisions' heights meet (a use up to +5 and one from +5 do not). @param {any} a @param {any} b */
    function heightsMeet(a, b) {
      const [a0, a1] = heightRange(a); const [b0, b1] = heightRange(b);
      return a0 < b1 && b0 < a1;
    }
    /**
     * The designation of a use area as the plan map writes it: its uses' designations in alphabetical order, as the list has them,
     * each once, without a space ('D' and 'B' → 'BD'); a use delimited vertically in parentheses (BFS 2020:6 3.5: '(B)'). @param {any[]} rows @param {(row: any) => string} [codeOf] a row's designation (designations), else as subscript writes it
     */
    function combinedCode(rows, codeOf = (r) => subscript(r.beteckning)) {
      const seen = new Set(); let out = '';
      for (const r of inCodeOrder(rows, codeOf)) {
        const c = codeOf(r);
        if (!c || seen.has(c)) continue;
        seen.add(c);
        out += vertical(r) ? '(' + c + ')' : c;
      }
      return out;
    }

    /**
     * A use area's uses in the order its designation names them (BD: B, then D); the first is the one whose colour fills the area
     * (BFS 2020:6 allmänt råd 2.5). @param {any[]} rows @param {(row: any) => string} [codeOf]
     */
    function inCodeOrder(rows, codeOf = (r) => subscript(r.beteckning)) {
      return (rows || []).slice().sort((a, b) => codeOf(a).localeCompare(codeOf(b), 'sv', { numeric: true }));
    }

    // ---- which uses a property provision applies to (BFS 2020:5 2 kap. 7 §) ------------------------------------------------
    /** Metres within which a line or point on a use's border counts as on it. */
    const BORDER = 0.05;
    /** A row's geometry in SWEREF 99 TM: its polygons (rings), lines and points; null without one. @param {any} row */
    function metric(row) {
      const g = geo.parseGeometry(row && row.geometri);
      if (!g) return null;
      const p = (c) => geo.wgs84ToSweref(c[0], c[1]);
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      const points = g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates : [];
      return { polys: polys.map((rings) => rings.map((r) => r.map(p))), lines: lines.map((l) => l.map(p)), points: points.map(p) };
    }
    /** Inside one of the polygons by more than `margin` metres (a negative margin takes in the border). */
    const within = (polys, x, y, margin) => polys.some((rings) => distance(x, y, rings) > margin);
    /**
     * Whether a provision's geometry lies in or overlaps a use's area: an area shares some of its inside (sampled), a line or a
     * point lies in it or on its border. @param {any} use a row of a use @param {any} row the provision
     */
    function meets(use, row) {
      const u = metric(use); const s = metric(row);
      if (!u || !s || !u.polys.length) return false;
      if (s.points.some((p) => within(u.polys, p[0], p[1], -BORDER))) return true;
      for (const l of s.lines) for (let i = 0; i < l.length; i++) {
        if (within(u.polys, l[i][0], l[i][1], -BORDER)) return true;
        if (i + 1 < l.length && within(u.polys, (l[i][0] + l[i + 1][0]) / 2, (l[i][1] + l[i + 1][1]) / 2, -BORDER)) return true;
      }
      if (!s.polys.length) return false;
      // Areas: a point of the common part of their boxes inside both.
      const a = extentOf([{ rings: u.polys.map((rings) => rings[0]) }]); const b = extentOf([{ rings: s.polys.map((rings) => rings[0]) }]);
      const box = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
      if (!(box[2] - box[0] > BORDER && box[3] - box[1] > BORDER)) return false;
      const n = 16;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = box[0] + ((i + 0.5) * (box[2] - box[0])) / n; const y = box[1] + ((j + 0.5) * (box[3] - box[1])) / n;
        if (within(u.polys, x, y, BORDER) && within(s.polys, x, y, BORDER)) return true;
      }
      return false;
    }
    /** The use provisions (rows of uses) whose areas a provision lies in or overlaps, in the plan's order. @param {any[]} rows @param {any} row */
    function usesOf(rows, row) {
      const out = [];
      for (const g of groupAreas((rows || []).filter((r) => r.objekttyp === 'anvandning'))) if (meets(g.rows[0], row)) out.push(...g.rows);
      return out;
    }
    /** The ids of the use provisions a property provision is linked to (`reglerarAnvandningsbestammelse`), as given. @param {any} row @returns {string[]} */
    function linksOf(row) {
      const v = factsOf(row).reglerarAnvandningsbestammelse;
      return (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x)).filter(Boolean);
    }
    /**
     * The uses a property provision is linked to that are only some of a use area's several (it applies to B of BD): those uses,
     * for the inspector and the list of provisions to say so (BFS 2020:6 2.5); none when it applies to whole areas.
     * @param {any[]} rows the plan's @param {any} prop
     */
    function partOf(rows, prop) {
      const keys = new Set(linksOf(prop).map(idKey));
      const out = [];
      if (!keys.size) return out;
      for (const g of groupAreas((rows || []).filter((r) => r.objekttyp === 'anvandning'))) {
        if (g.rows.length < 2) continue;
        const mine = g.rows.filter((r) => keys.has(idKey(r.objektid)));
        if (mine.length && mine.length < g.rows.length) out.push(...mine);
      }
      return out;
    }
    /** An id as compared: without braces, in lower case. @param {any} v */
    const idKey = (v) => String(v === null || v === undefined ? '' : v).trim().replace(/[{}"]/g, '').toLowerCase();

    /**
     * The plan's rows as areas in the map's grid: polygons (each part of a multipolygon an area), with their kind, pattern and
     * designation. The uses on the same geometry are one area (`rows` all of them, `row` the one its designation names first,
     * whose colour fills it, and `code` their designations together, BFS 2020:6 allmänt råd 2.5), whatever order the rows have. `project([lon, lat])` gives a point in the map's metric
     * grid; points are rounded to the millimetre, so that neighbours that share a vertex in the file share it exactly here.
     * @param {any[]} rows the plan's rows (geometry in WGS 84 in `geometri`)
     * @param {(p: number[]) => number[]} project
     * @param {(row: any) => any} [entryOf] the catalogue's entry of a row (its symbol), when known
     * @returns {{areas: any[], lines: any[]}} the areas, and the lines and points with a symbol of their own
     */
    /** The place a designation was put by hand ([lon, lat], `egenskaper.beteckningLage`) of the first of rows that has one, or null. */
    function labelPlaceOf(rows) {
      for (const r of rows || []) {
        let facts = null;
        try { facts = r && r.egenskaper ? JSON.parse(r.egenskaper) : null; } catch (_e) { facts = null; }
        const at = facts && facts.beteckningLage;
        if (Array.isArray(at) && at.length === 2 && at.every(Number.isFinite)) return at;
      }
      return null;
    }
    function featuresOf(rows, project, entryOf) {
      const areas = []; const lines = [];
      const codes = designations(rows);
      const codeOf = (row) => (codes.has(row) ? codes.get(row) : subscript(row.beteckning));
      const conv = (ring) => ring.map((p) => { const q = project(p); return [round3(q[0]), round3(q[1])]; });
      // The uses on one geometry are drawn once, as one area.
      const byArea = new Map();
      for (const g of groupAreas(rows)) for (const r of g.rows) byArea.set(r, g.rows);
      for (const row of rows || []) {
        const g = geo.parseGeometry(row.geometri);
        if (!g) continue;
        const entry = entryOf ? entryOf(row) : null;
        const kind = kindOf(row);
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : g.type === 'GeometryCollection' ? (g.geometries || []).filter((x) => x.type === 'Polygon').map((x) => x.coordinates) : [];
        if (polys.length && kind) {
          const together = kind === 'use' ? byArea.get(row) || [row] : [row];
          if (together[0] !== row) continue;
          // A use added later can come first in the designation (D, then B: BD), and then its colour fills the area.
          const lead = kind === 'use' ? inCodeOrder(together, codeOf)[0] : row;
          const pattern = kind === 'prop' || kind === 'sec' ? patternOf(row, entry) : '';
          const code = kind === 'use' ? combinedCode(together, codeOf) : codeOf(row);
          const height = kind === 'prop' || kind === 'sec' ? heightOf(row) : '';
          let block = null;
          if (kind === 'use' && code) block = { big: code };
          else if ((kind === 'prop' || kind === 'sec') && (code || height) && !pattern) block = Object.assign(code ? { rows: [code] } : {}, height ? { height } : {});
          // The designation's own place, where it was put by hand (B-129), for the part it lies in.
          const own = labelPlaceOf(together);
          const labelAt = own ? conv([own])[0] : null;
          polys.forEach((rings, part) => {
            const r = rings.map(conv).filter((x) => x.length >= 4);
            if (r.length) areas.push(Object.assign({ id: String(row.objektid || row._i), part, kind, row: lead, rows: together, code, symbol: pattern, block, rings: r }, labelAt && inPolygon(labelAt[0], labelAt[1], r) ? { labelAt } : {}));
          });
          continue;
        }
        const symbol = lineSymbolOf(row, entry);
        const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
        for (const c of parts) if (c.length >= 2) lines.push({ id: String(row.objektid || row._i), kind: 'line', row, symbol, code: codeOf(row), coords: conv(c) });
        const points = g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates : [];
        for (const p of points) lines.push({ id: String(row.objektid || row._i), kind: 'point', row, symbol, code: codeOf(row), height: heightOf(row), coords: conv([p]) });
      }
      return { areas, lines };
    }

    // ---- noding and the boundaries ---------------------------------------------------------------------------------------
    /**
     * Insert into every ring each vertex of any ring that lies on one of its edges (within `tol` metres), in place, so that a
     * T-junction becomes a shared vertex. Returns the number inserted.
     * @param {Array<{rings: number[][][]}>} features @param {number} [tol]
     */
    function node(features, tol = 1e-3) {
      const cell = 25;
      const grid = new Map();
      const seen = new Set();
      for (const f of features) for (const r of f.rings) for (const p of r) {
        const k = keyOf(p); if (seen.has(k)) continue; seen.add(k);
        const g = Math.floor(p[0] / cell) + ':' + Math.floor(p[1] / cell);
        if (!grid.has(g)) grid.set(g, []); grid.get(g).push(p);
      }
      let added = 0;
      for (const f of features) {
        f.rings = f.rings.map((ring) => {
          const out = [ring[0]];
          for (let i = 0; i < ring.length - 1; i++) {
            const a = ring[i]; const b = ring[i + 1];
            const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len2 = dx * dx + dy * dy;
            const hits = [];
            if (len2 > 0) {
              const gx0 = Math.floor((Math.min(a[0], b[0]) - tol) / cell); const gx1 = Math.floor((Math.max(a[0], b[0]) + tol) / cell);
              const gy0 = Math.floor((Math.min(a[1], b[1]) - tol) / cell); const gy1 = Math.floor((Math.max(a[1], b[1]) + tol) / cell);
              for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
                for (const p of grid.get(gx + ':' + gy) || []) {
                  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
                  if (t <= 1e-9 || t >= 1 - 1e-9) continue;
                  const qx = a[0] + t * dx - p[0]; const qy = a[1] + t * dy - p[1];
                  if (qx * qx + qy * qy <= tol * tol) hits.push([t, p]);
                }
              }
            }
            hits.sort((u, v) => u[0] - v[0]);
            for (const [, p] of hits) if (keyOf(p) !== keyOf(out[out.length - 1])) { out.push(p); added++; }
            out.push(b);
          }
          return out;
        });
      }
      return added;
    }

    /**
     * Put points into a ring or a line where they lie on one of its edges (within `tol`) and are not already its vertices, in place,
     * so that a vertex snapped onto a neighbour's edge (a T-junction) becomes a vertex the two share and moves in both later.
     * @param {number[][]} coords a ring (closed) or a line, changed in place @param {number[][]} points @param {number} [tol]
     * @returns {number} how many points were put in
     */
    function insertOnEdges(coords, points, tol = 1e-3) {
      if (!Array.isArray(coords) || coords.length < 2 || !points.length) return 0;
      const have = new Set(coords.map(keyOf));
      let added = 0;
      for (let i = 0; i < coords.length - 1; i++) {
        const a = coords[i]; const b = coords[i + 1];
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len2 = dx * dx + dy * dy;
        if (!len2) continue;
        const x0 = Math.min(a[0], b[0]) - tol; const x1 = Math.max(a[0], b[0]) + tol; const y0 = Math.min(a[1], b[1]) - tol; const y1 = Math.max(a[1], b[1]) + tol;
        const hits = [];
        for (const p of points) {
          if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1 || have.has(keyOf(p))) continue;
          // A point near a vertex is that vertex (Snap put it there), not a new one.
          if (Math.hypot(p[0] - a[0], p[1] - a[1]) <= tol || Math.hypot(p[0] - b[0], p[1] - b[1]) <= tol) continue;
          const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
          if (t <= 0 || t >= 1) continue;
          const qx = a[0] + t * dx - p[0]; const qy = a[1] + t * dy - p[1];
          if (qx * qx + qy * qy <= tol * tol) hits.push([t, p]);
        }
        if (!hits.length) continue;
        hits.sort((u, v) => u[0] - v[0]);
        const put = [];
        for (const [, p] of hits) { const k = keyOf(p); if (have.has(k)) continue; have.add(k); put.push([p[0], p[1]]); }
        coords.splice(i + 1, 0, ...put);
        i += put.length;
        added += put.length;
      }
      return added;
    }

    /** The bits of the kinds of boundary that lie on an edge. */
    const BIT = { plan: 1, use: 2, prop: 4, sec: 8 };
    /** The line types, highest first (viz/plan-symbols draws them). */
    const LINE_ORDER = ['plan', 'use', 'prop', 'sec', 'both'];
    /**
     * The type of line drawn where boundaries of these kinds lie (the hierarchy of BFS 2020:6, 3.2–3.4): a plan area boundary hides
     * a use boundary, a use boundary hides both property boundaries, and the two property boundaries together have a line of their
     * own. @param {number} mask @returns {string|null}
     */
    function typeOf(mask) {
      if (mask & BIT.plan) return 'plan';
      if (mask & BIT.use) return 'use';
      if ((mask & BIT.prop) && (mask & BIT.sec)) return 'both';
      if (mask & BIT.prop) return 'prop';
      if (mask & BIT.sec) return 'sec';
      return null;
    }
    /**
     * The boundary lines of a plan: every edge of every area, noded, with the kinds that lie on it, the one line type drawn there,
     * and the edges of one type joined into chains (so that a dash pattern runs on across vertices).
     * @param {Array<{kind: string, rings: number[][][]}>} areas
     * @returns {{chains: Array<{type: string, coords: number[][]}>, length: Record<string, number>, types: string[], segments: number}}
     */
    function boundaries(areas) {
      const copy = areas.map((f) => ({ kind: f.kind, rings: f.rings.map((r) => r.slice()) }));
      node(copy);
      const segs = new Map();
      for (const f of copy) {
        const bit = BIT[f.kind]; if (!bit) continue;
        for (const r of f.rings) for (let i = 0; i < r.length - 1; i++) {
          const a = r[i]; const b = r[i + 1]; const ka = keyOf(a); const kb = keyOf(b);
          if (ka === kb) continue;
          const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
          const s = segs.get(k);
          if (s) s.mask |= bit; else segs.set(k, { a: ka < kb ? a : b, b: ka < kb ? b : a, ka: ka < kb ? ka : kb, kb: ka < kb ? kb : ka, mask: bit });
        }
      }
      const length = { plan: 0, use: 0, prop: 0, sec: 0, both: 0 };
      const byType = new Map();
      for (const s of segs.values()) {
        s.type = typeOf(s.mask);
        length[s.type] += Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
        if (!byType.has(s.type)) byType.set(s.type, []);
        byType.get(s.type).push(s);
      }
      const chains = [];
      for (const [type, list] of byType) {
        const at = new Map();
        for (const s of list) for (const k of [s.ka, s.kb]) { if (!at.has(k)) at.set(k, []); at.get(k).push(s); }
        const used = new Set();
        const walk = (startKey, first) => {
          const coords = [startKey === first.ka ? first.a : first.b];
          let s = first; let k = startKey;
          for (;;) {
            used.add(s);
            const nk = k === s.ka ? s.kb : s.ka;
            coords.push(k === s.ka ? s.b : s.a);
            k = nk;
            const next = at.get(k);
            if (next.length !== 2) break;
            const other = next[0] === s ? next[1] : next[0];
            if (used.has(other)) break;
            s = other;
          }
          return coords;
        };
        // Chains start where three or more edges of the type meet (or one ends); rings left over are walked from anywhere.
        for (const [k, l] of at) if (l.length !== 2) for (const s of l) if (!used.has(s)) chains.push({ type, coords: walk(k, s) });
        for (const s of list) if (!used.has(s)) chains.push({ type, coords: walk(s.ka, s) });
      }
      return { chains, length, types: LINE_ORDER.filter((x) => length[x] > 0), segments: segs.size };
    }

    // ---- areas and anchors -----------------------------------------------------------------------------------------------
    /**
     * The use form of a row (BFS 2020:6: allmän plats 'allman', kvartersmark 'kvarter', vattenområde 'vatten'), from the file or its
     * designation: a designation in capitals of two letters or more (GATA, PARK) is allmän plats, W a water area, the rest kvartersmark.
     * @param {any} row @returns {'allman'|'kvarter'|'vatten'}
     */
    function formOf(row) {
      const f = String(row.anvandningsform || '').toLowerCase();
      if (/allm/.test(f)) return 'allman';
      if (/vatten/.test(f)) return 'vatten';
      if (/kvarter|bygg/.test(f)) return 'kvarter';
      // A Norwegian plan says it by the group of its purpose (arealformål), not by capitals: BBB1 is housing and o_SV1 a road (G812).
      const group = String(row.kategori || '').toLowerCase();
      if (/^(samferdsel|offentlige trafikkområder|grønnstruktur|friområder)/.test(group)) return 'allman';
      if (/^bruk og vern av sjø|^wasserflächen/.test(group)) return 'vatten';
      // A German plan's headings are the Planzeichenverordnung's (data/plan-xplan).
      if (/^(verkehrsflächen|grünflächen)/.test(group)) return 'allman';
      if (/^(art|maß) der baulichen nutzung|^bauweise, baulinien|^flächen für /.test(group)) return 'kvarter';
      if (/^(bebyggelse og anlegg|byggeområder|landbruks|forsvaret|fareområder|spesialområder|fellesområder|fornyelsesområder)/.test(group)) return 'kvarter';
      const code = String(row.beteckning || '').replace(/[#\d\s]/g, '');
      if (/^W/.test(code) && row.objekttyp === 'anvandning') return 'vatten';
      return /^[A-ZÅÄÖ-]{2,}$/.test(code) ? 'allman' : 'kvarter';
    }
    function ringArea(r) { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; }
    /** As data/geo's inRing, without a point made for each call: labels and grids ask it for every cell. */
    function inRing(x, y, r) {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const xi = r[i][0]; const yi = r[i][1]; const xj = r[j][0]; const yj = r[j][1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
    /** @param {number} x @param {number} y @param {number[][][]} rings */
    const inPolygon = (x, y, rings) => inRing(x, y, rings[0]) && !rings.slice(1).some((hole) => inRing(x, y, hole));
    /** Signed distance from a point to a polygon's outline (positive inside). */
    function distance(x, y, rings) {
      let min = Infinity;
      for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
        const a = r[i]; const b = r[i + 1];
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
        let t = l2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
        const ex = a[0] + t * dx - x; const ey = a[1] + t * dy - y;
        min = Math.min(min, ex * ex + ey * ey);
      }
      return (inPolygon(x, y, rings) ? 1 : -1) * Math.sqrt(min);
    }
    /**
     * The pole of inaccessibility: the inside point farthest from the outline, found by subdividing cells (the method of Mapbox's
     * polylabel, written from its description), to `precision` in the rings' units. @param {number[][][]} rings @returns {number[]}
     */
    function pole(rings, precision = 1) {
      const r = rings[0];
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (const p of r) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const w = x1 - x0; const h = y1 - y0; const size = Math.min(w, h);
      if (!size) return [x0, y0];
      const cell = (x, y, half) => { const d = distance(x, y, rings); return { x, y, half, d, max: d + half * Math.SQRT2 }; };
      const heap = [];
      const push = (c) => { heap.push(c); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].max >= heap[i].max) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const popMax = () => {
        const top = heap[0]; const last = heap.pop();
        if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1; const rr = l + 1; let m = i; if (l < heap.length && heap[l].max > heap[m].max) m = l; if (rr < heap.length && heap[rr].max > heap[m].max) m = rr; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
        return top;
      };
      for (let x = x0; x < x1; x += size) for (let y = y0; y < y1; y += size) push(cell(x + size / 2, y + size / 2, size / 2));
      let best = cell(x0 + w / 2, y0 + h / 2, 0);
      let n = 0;
      while (heap.length && n++ < 600) {
        const c = popMax();
        if (c.d > best.d) best = c;
        // No inside point lies farther than half the box's smaller side from the outline: close to that is the answer (long strips
        // such as streets would otherwise be searched along their whole length).
        if (c.max - best.d <= precision || best.d >= 0.98 * size / 2) break;
        const hh = c.half / 2;
        push(cell(c.x - hh, c.y - hh, hh)); push(cell(c.x + hh, c.y - hh, hh)); push(cell(c.x - hh, c.y + hh, hh)); push(cell(c.x + hh, c.y + hh, hh));
      }
      return [best.x, best.y];
    }
    /** Bounding box [minX, minY, maxX, maxY] of areas. @param {Array<{rings: number[][][]}>} areas */
    function extentOf(areas) {
      const e = [Infinity, Infinity, -Infinity, -Infinity];
      for (const f of areas) for (const r of f.rings) for (const p of r) { e[0] = Math.min(e[0], p[0]); e[1] = Math.min(e[1], p[1]); e[2] = Math.max(e[2], p[0]); e[3] = Math.max(e[3], p[1]); }
      return e;
    }
    /**
     * The designation blocks of a plan (B-85): one per area with a designation, at the area's pole; a property area that holds the
     * pole of a use area is written in that use area's block (the use large, the properties in rows under it, the height in its
     * romb), as on a paper plan map. Returns [{id, ids, block, rings, anchor, area, box}] in the map's coordinates.
     * @param {any[]} areas
     */
    function labelBlocks(areas, precision = 0.5) {
      const out = [];
      const props = areas.filter((f) => (f.kind === 'prop' || f.kind === 'sec') && f.block);
      const merged = new Set();
      const CELL = 100; const grid = new Map();
      for (const p of props) {
        const e = extentOf([p]);
        for (let gx = Math.floor(e[0] / CELL); gx <= Math.floor(e[2] / CELL); gx++) for (let gy = Math.floor(e[1] / CELL); gy <= Math.floor(e[3] / CELL); gy++) {
          const k = gx + ':' + gy; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p);
        }
      }
      const boxOf = (rings) => extentOf([{ rings }]);
      for (const f of areas.filter((x) => x.kind === 'use' && x.block)) {
        const anchor = f.labelAt || pole(f.rings, precision);
        const block = { big: f.block.big, rows: [] };
        const ids = [f.id];
        const row = []; const whole = /** @type {string[]} */ ([]);
        for (const p of grid.get(Math.floor(anchor[0] / CELL) + ':' + Math.floor(anchor[1] / CELL)) || []) {
          if (merged.has(p) || p.kind !== 'prop' || !p.block) continue;
          if (!inPolygon(anchor[0], anchor[1], p.rings) || !inPolygon(anchor[0], anchor[1], f.rings)) continue;
          if (p.block.rows) (asWritten(p.row) ? whole : row).push(...p.block.rows);
          if (p.block.height) block.height = p.block.height;
          merged.add(p); ids.push(p.id);
        }
        // The property designations of one area side by side, as on the plan map (f₁f₂ b₁): in the order of their letters and
        // indices, each once, at most five to a line.
        const tokens = Array.from(new Set(row.flatMap((r) => String(r).split(/\s+/)).filter(Boolean))).sort(byDesignation);
        for (let i = 0; i < tokens.length; i += BLOCK_ROW) block.rows.push(tokens.slice(i, i + BLOCK_ROW).join(' '));
        // A German plan's in the plan's own order, two to a line.
        const said = Array.from(new Set(whole)); for (let i = 0; i < said.length; i += 2) block.rows.push(said.slice(i, i + 2).join('  '));
        out.push({ id: f.id, ids, block, rings: f.rings, anchor, area: Math.abs(ringArea(f.rings[0])), box: boxOf(f.rings) });
      }
      for (const p of props) if (!merged.has(p)) out.push({ id: p.id, ids: [p.id], block: p.block, rings: p.rings, anchor: p.labelAt || pole(p.rings, precision), area: Math.abs(ringArea(p.rings[0])), box: boxOf(p.rings) });
      return out;
    }

    return { labelPlaceOf, subscript, designations, formOf, patternOf, lineSymbolOf, factsOf, kindOf, heightOf, featuresOf, geometryKey, areaKey, areaRows, groupAreas, vertical, heightRange, heightsMeet, combinedCode, meets, usesOf, linksOf, partOf, idKey, node, insertOnEdges, BIT, LINE_ORDER, typeOf, boundaries, keyOf, ringArea, inRing, inPolygon, distance, pole, extentOf, labelBlocks };
  });
})();
