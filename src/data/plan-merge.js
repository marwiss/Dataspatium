// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Three-way merge of two edited copies of one plan, comprehensive or detailed (P-378 a): what each copy changed since the version both
 * came from is taken from both, and what both changed differently is a conflict the person settles. Two whole plans are never joined.
 *
 * - Objects are matched by the plan's own identities where they are unique, the rest by kind and geometry (with the designation first,
 *   so that several uses on one area keep apart). An object that has another id in a copy is written with the id it has in ours, also
 *   where the copy's facts and links name it.
 * - Fields merge in groups that only hold together: a provision's wording, value and catalogue entry are one, so that no provision is
 *   half of each. The facts in `egenskaper` merge one by one. An object removed on one side and changed on the other is a conflict.
 * - The plan description's sections merge as the objects do, by document and bookmark; the links between text and areas as a set.
 *   The plan's own facts (status, dates, name) merge one by one; its counts and files stay ours. A comprehensive plan's decisions,
 *   underlag and references merge as records (data/plan-merge-op).
 * - A use added on an area whose shape the other side moved follows it, as uses on one area share its shape.
 *
 * `merge` is pure. `bases` lists the versions the copies may both come from, the nearest first: of ours' versions the one that is
 * nearest theirs, and the other way round, since a copy moves away from every version it does not come from. `apply` keeps a version of
 * the plan as it was and writes the merge as one step of the log (data/plan-edit `plan_rows`), undone at once. It keeps a version of
 * the copy too, and ours' facts say which (MERGED), so that the next merge of the two starts from there; the fact is undone with the
 * merge. A choice of ours in every conflict changes no row but is a merge all the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-merge', ['data/datasets', 'data/geo', 'data/plan', 'data/plan-links', 'data/plan-edit', 'data/plan-stages', 'data/dataset-files', 'engines/sqlite', 'data/plan-merge-op'], (datasets, geo, plan, links, planEdit, stages, dsFiles, sqlite, opLists) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const key = links.key;
    /** Columns that hold together: one of them changed on each side is one conflict. The rest merge one by one. */
    const GROUPS = {
      provision: ['beteckning', 'formulering', 'katalogreferens', 'kod', 'kategori', 'underkategori', 'anvandningsform', 'varde', 'vardetyp', 'enhet'],
      heights: ['underkant', 'overkant'],
      content: ['tema', 'innehallstyp', 'lager'],
      geometry: ['geometri', 'geometrityp'],
      event: ['planhandelse', 'planhandelse_datum', 'beslut'],
      sort: ['objekttyp'],
    };
    const GROUP_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, cols]) => cols.map((c) => [c, g])));
    /** Written with their group, never a difference of their own: a detailed plan's colour follows the provision. A comprehensive plan's is the municipality's choice and merges by itself (P-1633). */
    const FOLLOWS = { farg: ['provision'] };
    /** Never compared: identity and order, and the file a row came in. */
    const LEFT = new Set(['objektid', 'ordning', 'fil', 'farg', 'egenskaper', '_rowid']);
    /** The fact that says which version of each copy is merged in: {copy's id: version}. */
    const MERGED = 'sammanslagna';
    /** The plan's facts that are the dataset's own, not the plan's. */
    const OWN_FACTS = new Set(['antal', 'lager', 'leverans', 'arkivpaket', 'format', 'slag', 'crs', 'objektid', 'land']);
    /** The facts that say which sections name an area; they follow the links (data/plan-edit). */
    const DOCUMENT = 'dokument';
    const USES = 'reglerarAnvandningsbestammelse';
    /** At most this many versions of each copy are measured. */
    const MOST = 12;

    // ---- values ------------------------------------------------------------------------------------------------------
    const near = (n) => Math.round(n * 1e7) / 1e7;
    /** A ring from its least point and in one direction, so that the same area drawn from another corner is the same. */
    function ringText(ring) {
      const pts = ring.slice(0, -1).map((p) => [near(p[0]), near(p[1])]);
      if (!pts.length) return '';
      let at = 0; let area = 0;
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; if (p[0] < pts[at][0] || (p[0] === pts[at][0] && p[1] < pts[at][1])) at = i; });
      const turned = pts.slice(at).concat(pts.slice(0, at));
      return JSON.stringify(area < 0 ? [turned[0], ...turned.slice(1).reverse()] : turned);
    }
    const shapes = new Map();
    /** A geometry as compared: to a centimetre. @param {any} v the row's text */
    function shapeOf(v) {
      const text = str(v);
      if (!text) return '';
      const hit = shapes.get(text);
      if (hit !== undefined) return hit;
      const g = geo.parseGeometry(text);
      const round = (c) => (Array.isArray(c) ? c.map(round) : typeof c === 'number' ? near(c) : c);
      const poly = (rings) => [ringText(rings[0] || []), ...rings.slice(1).map(ringText).sort()].join('/');
      const out = !g ? text : g.type === 'Polygon' ? poly(g.coordinates) : g.type === 'MultiPolygon' ? g.coordinates.map(poly).sort().join('+') : g.type + JSON.stringify(round(g.coordinates || g.geometries));
      if (shapes.size > 20000) shapes.clear();
      shapes.set(text, out);
      return out;
    }
    /** The most two corners of one shape lie apart, in metres: what a move to another coordinate system and back rounds off (G682). */
    const APART = 0.01;
    const apart = (p, q) => { const deg = Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; return Math.hypot((p[0] - q[0]) * (deg ? 111320 * Math.cos(p[1] * Math.PI / 180) : 1), (p[1] - q[1]) * (deg ? 111320 : 1)) <= APART; };
    /** Whether two rings go through the same corners, from any of them and in any direction. */
    function ringNear(a, b) {
      const [p, q] = [a.slice(0, -1), b.slice(0, -1)]; const n = p.length; if (n !== q.length) return false; if (!n) return true;
      for (let at = 0; at < n; at++) if (apart(p[0], q[at])) for (const way of [1, -1]) if (p.every((c, i) => apart(c, q[(((at + way * i) % n) + n) % n]))) return true;
      return false;
    }
    /** Whether each of a list is one of the other's, one to one. @param {any[]} a @param {any[]} b @param {(x: any, y: any) => boolean} is */
    const pairs = (a, b, is) => { if (a.length !== b.length) return false; const left = b.slice(); return a.every((x) => { const i = left.findIndex((y) => is(x, y)); if (i < 0) return false; left.splice(i, 1); return true; }); };
    const polyNear = (a, b) => ringNear(a[0] || [], b[0] || []) && pairs(a.slice(1), b.slice(1), ringNear);
    /** Whether two geometries, as text, are one shape to a centimetre. @param {any} a @param {any} b */
    function sameShape(a, b) {
      if (shapeOf(a) === shapeOf(b)) return true; const [g, k] = [a, b].map((v) => (str(v) ? geo.parseGeometry(str(v)) : null)); if (!g || !k) return false;
      const polys = (x) => (x.type === 'Polygon' ? [x.coordinates] : x.type === 'MultiPolygon' ? x.coordinates : null); const [p, q] = [polys(g), polys(k)]; if (p && q) return pairs(p, q, polyNear);
      const near2 = (x, y) => (Array.isArray(x) && Array.isArray(y) ? (typeof x[0] === 'number' ? typeof y[0] === 'number' && apart(x, y) : x.length === y.length && x.every((v, i) => near2(v, y[i]))) : false); return g.type === k.type && !!g.coordinates && near2(g.coordinates, k.coordinates);
    }
    const factsOf = (row) => { try { const e = JSON.parse(str(row.egenskaper) || '{}'); return e && typeof e === 'object' && !Array.isArray(e) ? e : { '': row.egenskaper }; } catch (_err) { return { '': row.egenskaper }; } };
    /** Facts as text with their keys in order, so that the order they were written in is no difference. */
    const stable = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
    /** One value as compared: a number however it is written, a shape to a centimetre. */
    function same(col, a, b) {
      if (col === 'geometri') return sameShape(a, b);
      const x = str(a).trim(); const y = str(b).trim();
      return x === y || (x !== '' && y !== '' && Number(x) === Number(y));
    }

    // ---- objects matched ---------------------------------------------------------------------------------------------
    const kindOf = (r) => str(r.objekttyp || r.tema);
    /** The ways two rows are known to be one, the surest first; '' where a row has nothing to be known by. */
    const WAYS = [
      (r) => key(r.objektid),
      (r) => (r.geometri ? [kindOf(r), shapeOf(r.geometri), str(r.beteckning || r.namn), str(r.formulering || r.innehallstyp)].join('|') : ''),
      (r) => (r.geometri ? [kindOf(r), shapeOf(r.geometri), str(r.beteckning || r.namn)].join('|') : ''),
      (r) => (r.geometri ? [kindOf(r), shapeOf(r.geometri)].join('|') : ''),
    ];
    /**
     * Which of `b` each of `a` is: matched only where it is one of its sort on both sides, never guessed.
     * @param {any[]} a @param {any[]} b @param {Array<(r: any) => string>} ways @returns {Map<any, any>}
     */
    function matched(a, b, ways) {
      const out = new Map(); const used = new Set();
      for (const way of ways) {
        const index = (rows, gone) => { const m = new Map(); for (const r of rows) { if (gone(r)) continue; const k = way(r); if (k) m.set(k, m.has(k) ? null : r); } return m; };
        const ia = index(a, (r) => out.has(r)); const ib = index(b, (r) => used.has(r));
        for (const [k, r] of ia) { const other = ib.get(k); if (r && other) { out.set(r, other); used.add(other); } }
      }
      return out;
    }
    /** The records of the three sides: {base, ours, theirs}, each the row or null. */
    function triples(base, ours, theirs, ways) {
      const toOurs = matched(base, ours, ways); const toTheirs = matched(base, theirs, ways);
      const inOurs = new Set(toOurs.values()); const inTheirs = new Set(toTheirs.values());
      const newOurs = ours.filter((r) => !inOurs.has(r)); const newTheirs = theirs.filter((r) => !inTheirs.has(r));
      const twice = matched(newOurs, newTheirs, ways); const both = new Set(twice.values());
      return base.map((r) => ({ base: r, ours: toOurs.get(r) || null, theirs: toTheirs.get(r) || null }))
        .concat(newOurs.map((r) => ({ base: null, ours: r, theirs: twice.get(r) || null })), newTheirs.filter((r) => !both.has(r)).map((r) => ({ base: null, ours: null, theirs: r })));
    }
    /** A row with the ids it names (its own, and those in its facts) as `ids` has them. */
    function renamed(row, ids) {
      const swap = (v) => (typeof v === 'string' ? ids.get(key(v)) || v : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
      const out = Object.assign({}, row, { objektid: swap(str(row.objektid)) });
      if (row.egenskaper) { const e = factsOf(row); if (!('' in e)) out.egenskaper = JSON.stringify(swap(e)); }
      return out;
    }

    // ---- one record --------------------------------------------------------------------------------------------------
    /** The parts of a row that merge one by one: [{group, cols}] and [{group, fact}]; `alone`: every column by itself (the plan's facts). */
    function partsOf(cols, rows, alone = false) {
      const groups = new Map();
      for (const c of cols) { if (LEFT.has(c) && !(c === 'farg' && cols.includes('tema'))) continue; const g = alone ? c : GROUP_OF[c] || c; groups.set(g, (groups.get(g) || []).concat(c)); }
      const out = Array.from(groups).map(([group, list]) => ({ group, cols: list, fact: '' }));
      if (!cols.includes('egenskaper')) return out;
      const facts = new Set(rows.filter(Boolean).flatMap((r) => Object.keys(factsOf(r))));
      facts.delete(DOCUMENT);
      return out.concat(Array.from(facts).map((fact) => ({ group: 'egenskaper', cols: [], fact })));
    }
    const alike = (part, a, b) => (part.cols.length ? part.cols.every((c) => a[c] === undefined || b[c] === undefined || same(c, a[c], b[c])) : stable(factsOf(a)[part.fact]) === stable(factsOf(b)[part.fact]));
    /** Take one part of a row from another. */
    function take(part, to, from) {
      if (part.cols.length) {
        for (const c of part.cols) if (from[c] !== undefined) to[c] = from[c];
        for (const [c, groups] of Object.entries(FOLLOWS)) if (groups.includes(part.group) && from[c] !== undefined) to[c] = from[c];
        return;
      }
      const e = factsOf(to); const v = factsOf(from)[part.fact];
      if (v === undefined) delete e[part.fact]; else e[part.fact] = v;
      to.egenskaper = '' in e ? str(e['']) : Object.keys(e).length ? JSON.stringify(e) : '';
    }
    const saidOf = (part, r, show = (/** @type {string} */ v) => v) => (!r ? '' : part.fact || !part.cols.length ? str(typeof factsOf(r)[part.fact] === 'object' ? JSON.stringify(factsOf(r)[part.fact]) : factsOf(r)[part.fact])
      : part.group === 'geometry' ? '' : part.cols.includes('formulering') ? [r.beteckning, r.formulering].map(str).filter(Boolean).join(' ') : part.cols.map((c) => show(str(r[c]))).filter(Boolean).join(' – '));

    /**
     * Merge the records of one table.
     * @param {any[]} list triples @param {string[]} cols @param {any} o `what` (area, section or fact), `idOf`, `labelOf`, `choices`, `alone` (every column by itself), `show` (a value in words)
     * @returns {{rows: any[], conflicts: any[], taken: any[]}} rows: those kept, ours' first with their `_rowid`; taken: what theirs gave
     */
    function mergeTable(list, cols, o) {
      const rows = []; const conflicts = []; const taken = [];
      const told = (op, r, /** @type {any} */ more = {}) => taken.push(Object.assign({ what: o.what, op, text: o.labelOf(r) }, more));
      for (const x of list) {
        const { base, ours, theirs } = x;
        const any = ours || theirs || base;
        const conflict = (part, say) => {
          const c = Object.assign({ key: [o.what, o.idOf(any), part ? part.group + (part.fact ? '.' + part.fact : '') : 'whole'].join(':'), what: o.what, label: o.labelOf(any), group: part ? part.group : 'whole', fact: part ? part.fact : '', base: say(base), ours: say(ours), theirs: say(theirs),
            gone: !ours ? 'ours' : !theirs ? 'theirs' : '', geometry: { ours: ours ? ours.geometri : null, theirs: theirs ? theirs.geometri : null } }, { choice: '' });
          c.choice = o.choices[c.key] || '';
          conflicts.push(c);
          return c.choice;
        };
        const parts = partsOf(cols, [base, ours, theirs], o.what === 'fact' || !!o.alone);
        // A base without the column (another program's file) says nothing of who changed it.
        const tells = (part) => !!base && part.cols.every((c) => base[c] !== undefined);
        if (ours && theirs) {
          const out = Object.assign({}, ours); let changed = false; const said = /** @type {any[]} */ ([]);
          for (const part of parts) {
            if (alike(part, ours, theirs) || (tells(part) && alike(part, base, theirs))) continue;
            if (tells(part) && alike(part, base, ours)) { if (o.what === 'fact') said.push({ key: part.group, from: str(ours[part.group]), to: str(theirs[part.group]) }); take(part, out, theirs); changed = true; continue; }
            if (conflict(part, (r) => saidOf(part, r, o.show)) === 'theirs') take(part, out, theirs);
          }
          if (changed) told('change', out, said.length ? { facts: said } : {});
          rows.push(out);
        } else if (base && ours) {
          if (parts.every((part) => alike(part, base, ours))) { told('delete', ours); continue; }
          if (conflict(null, (r) => (r ? o.labelOf(r) : '')) !== 'theirs') rows.push(Object.assign({}, ours));
        } else if (base && theirs) {
          if (!parts.every((part) => alike(part, base, theirs)) && conflict(null, (r) => (r ? o.labelOf(r) : '')) === 'theirs') rows.push(Object.assign({}, theirs, { _rowid: 0 }));
        } else if (ours) rows.push(Object.assign({}, ours));
        else if (theirs) { const row = Object.assign({}, theirs, { _rowid: 0 }); rows.push(row); told('add', row); }
      }
      return { rows, conflicts, taken };
    }

    // ---- the whole plan ----------------------------------------------------------------------------------------------
    const areaLabel = (r) => [r.beteckning, plan.shownTemplate(r.formulering || r.namn), !r.beteckning && !r.formulering && r.innehallstyp].map((v) => str(v || '')).filter(Boolean).join(' ') || str(r.innehallstyp || r.objekttyp || r.objektid);
    const sectionKey = (s) => str(s.dokument) + '\u0000' + str(s.avsnitt).toLowerCase();
    const linkKey = (l) => sectionKey(l) + '\u0000' + key(l.objektid);

    /**
     * Merge what theirs changed since the base into ours.
     * @param {any} base @param {any} ours @param {any} theirs states as `stateOf` reads them: {columns, areas, sections, links, facts}
     * @param {Record<string, string>} [choices] a side (ours or theirs) by a conflict's key
     * @returns {{columns: string[], conflicts: any[], open: number, taken: any[], areas: any[], sections: any[], links: any[], facts: any}}
     *   columns: ours', with the one for colours when it gets one; conflicts: each with its choice; one without a choice stands as in ours and counts in `open`, and then nothing is to be written
     */
    function merge(base, ours, theirs, choices = {}) {
      // A copy without a plan description (its map alone) has not removed it.
      if (!theirs.sections.length) theirs = Object.assign({}, theirs, { sections: base.sections, links: base.links });
      // A plan read before the app kept the municipality's colours has no column for them: it gets one when the other copy has a colour (P-1649).
      const lacks = (s) => !s.columns.includes('farg'); const bare = (s) => (lacks(s) ? Object.assign({}, s, { areas: s.areas.map((r) => Object.assign({ farg: '' }, r)) }) : s);
      let columns = ours.columns;
      if (!lacks(theirs) && columns.includes('tema') && theirs.areas.some((r) => str(r.farg))) { base = bare(base); if (lacks(ours)) { ours = bare(ours); columns = columns.concat('farg'); } }
      const list = triples(base.areas, ours.areas, theirs.areas, WAYS);
      // The ids of ours stand, then the base's; the other sides' rows, facts and links are read with them.
      const ids = { base: new Map(), theirs: new Map() };
      for (const x of list) {
        const id = str((x.ours || x.base || x.theirs).objektid);
        if (!id) continue;
        if (x.base && key(x.base.objektid) !== key(id)) ids.base.set(key(x.base.objektid), id);
        if (x.theirs && key(x.theirs.objektid) !== key(id)) ids.theirs.set(key(x.theirs.objektid), id);
      }
      const isOp = (ours.facts || {}).slag === 'oversiktsplan';
      const op = isOp ? opLists.merge(base.facts || {}, ours.facts, theirs.facts || {}, { triples, mergeTable, choices }) : { facts: {}, conflicts: [], taken: [], ids: { base: new Map(), theirs: new Map() } };
      const decided = (r, map, k) => (r && map.has(key(r[k])) ? Object.assign({}, r, { [k]: map.get(key(r[k])) }) : r);
      for (const x of list) { if (x.base) x.base = decided(renamed(x.base, ids.base), op.ids.base, 'beslut'); if (x.theirs) x.theirs = decided(renamed(x.theirs, ids.theirs), op.ids.theirs, 'beslut'); }
      const areas = mergeTable(list, columns, { what: 'area', idOf: (r) => key(r.objektid) || shapeOf(r.geometri), labelOf: areaLabel, choices });
      followShapes(list, areas.rows);

      const sectionRows = triples(base.sections, ours.sections, theirs.sections, [sectionKey]);
      const sections = mergeTable(sectionRows, ['rubrik', 'text', 'typ'], { what: 'section', idOf: sectionKey, labelOf: (s) => str(s.rubrik || s.avsnitt), choices });
      const factKeys = Array.from(new Set([base, ours, theirs].flatMap((s) => Object.keys(s.facts || {})))).filter((k) => !OWN_FACTS.has(k) && !(isOp && k === 'beslut') && [base, ours, theirs].every((s) => typeof (s.facts || {})[k] !== 'object'));
      const pick = (s) => Object.fromEntries(factKeys.map((k) => [k, str((s.facts || {})[k])]));
      const facts = mergeTable([{ base: decided(pick(base), op.ids.base, 'beslutId'), ours: pick(ours), theirs: decided(pick(theirs), op.ids.theirs, 'beslutId') }], factKeys, { what: 'fact', idOf: () => 'plan', labelOf: () => D.t('plan.about'), choices });

      const merged = mergeLinks(base, ours, theirs, ids, areas.rows, sections.rows);
      wholeUses([base, ours, theirs], ids, areas.rows);
      documentsOf(ours, merged, sections.rows, areas.rows);
      const conflicts = facts.conflicts.concat(op.conflicts, areas.conflicts, sections.conflicts);
      // A yes or a number is written as what it was, not as a word.
      const typed = (k, v) => { const s = [theirs, base].find((x) => str((x.facts || {})[k]) === v); return s ? s.facts[k] === undefined ? null : s.facts[k] : v; };
      const changedFacts = Object.fromEntries(factKeys.filter((k) => str(facts.rows[0][k]) !== str((ours.facts || {})[k])).map((k) => [k, typed(k, facts.rows[0][k])]));
      return { columns, conflicts, open: conflicts.filter((c) => !c.choice).length, taken: facts.taken.concat(op.taken, areas.taken, sections.taken), areas: areas.rows, sections: sections.rows, links: merged, facts: Object.assign(changedFacts, op.facts) };
    }
    /** A use one side added on an area the other side reshaped takes the new shape. */
    function followShapes(list, rows) {
      const isUse = (r) => r && r.objekttyp === 'anvandning';
      const out = new Map(rows.map((r) => [key(r.objektid), r]));
      for (const [mine, other] of [['ours', 'theirs'], ['theirs', 'ours']]) {
        const moved = new Map();
        for (const x of list) if (isUse(x.base) && isUse(x[other]) && !sameShape(x.base.geometri, x[other].geometri)) moved.set(shapeOf(x.base.geometri), x[other].geometri);
        for (const x of list) {
          if (x.base || x[other] || !isUse(x[mine])) continue;
          const row = out.get(key(x[mine].objektid)); const to = moved.get(shapeOf(x[mine].geometri));
          if (row && to) row.geometri = to;
        }
      }
    }
    /** The links of both: ours without those theirs removed, and those theirs added, between what the merge kept. */
    function mergeLinks(base, ours, theirs, ids, areas, sections) {
      const as = (rows, map) => rows.map((l) => Object.assign({}, l, { objektid: map.get(key(l.objektid)) || l.objektid }));
      const was = new Set(as(base.links, ids.base).map(linkKey)); const other = as(theirs.links, ids.theirs);
      const has = new Set(other.map(linkKey)); const mine = new Set(ours.links.map(linkKey));
      const known = new Set(areas.map((r) => key(r.objektid))); const texts = new Set(sections.map((s) => str(s.avsnitt).toLowerCase()));
      const lost = new Set([base.areas, ours.areas, other].flat().map((r) => key(r.objektid)).filter((k) => k && !known.has(k)));
      const kept = ours.links.filter((l) => !(was.has(linkKey(l)) && !has.has(linkKey(l))));
      return kept.concat(other.filter((l) => !was.has(linkKey(l)) && !mine.has(linkKey(l))).map((l) => Object.assign({}, l, { _rowid: 0 })))
        .filter((l) => !lost.has(key(l.objektid)) && texts.has(str(l.avsnitt).toLowerCase()));
    }
    /** No property provision stays linked to a use the merge took away (BFS 2020:5 2 kap. 7 §). */
    function wholeUses(sides, ids, rows) {
      const known = new Set(rows.map((r) => key(r.objektid)));
      const maps = [ids.base, new Map(), ids.theirs];
      const gone = new Set(sides.flatMap((s, i) => s.areas.map((r) => key(maps[i].get(key(r.objektid)) || r.objektid))).filter((k) => k && !known.has(k)));
      if (!gone.size) return;
      for (const r of rows) {
        if (!str(r.egenskaper).includes(USES)) continue;
        const e = factsOf(r);
        if (!Array.isArray(e[USES])) continue;
        const left = e[USES].filter((x) => !gone.has(key(x)));
        if (left.length === e[USES].length) continue;
        if (left.length) e[USES] = left; else delete e[USES];
        r.egenskaper = Object.keys(e).length ? JSON.stringify(e) : '';
      }
    }
    /** The sections an area's facts name, as its links now say, for the areas whose links the merge changed. */
    function documentsOf(ours, merged, sections, rows) {
      const by = (list) => { const m = new Map(); for (const l of list) if (key(l.objektid)) m.set(key(l.objektid), (m.get(key(l.objektid)) || []).concat(sectionKey(l))); return m; };
      const before = by(ours.links); const after = by(merged);
      const heads = new Map(sections.map((s, i) => [sectionKey(s), { text: str(s.rubrik || s.avsnitt), at: i }]));
      for (const r of rows) {
        const k = key(r.objektid); const now = after.get(k) || [];
        if (stable((before.get(k) || []).slice().sort()) === stable(now.slice().sort())) continue;
        const e = factsOf(r);
        if ('' in e) continue;
        const names = now.map((x) => heads.get(x)).filter(Boolean).sort((a, b) => a.at - b.at).map((x) => x.text);
        if (names.length) e[DOCUMENT] = Array.from(new Set(names)); else delete e[DOCUMENT];
        r.egenskaper = Object.keys(e).length ? JSON.stringify(e) : '';
      }
    }

    // ---- what is written ---------------------------------------------------------------------------------------------
    const TABLES = [['data', 'areas'], [planEdit.SECTIONS, 'sections'], [planEdit.LINKS, 'links']];
    /**
     * The rows to write for the merge: [{table, rowid, row}] with row null for one removed; a new row gets the next rowid and order.
     * @param {any} ours @param {any} result merge's
     */
    function patchOf(ours, result) {
      const out = [];
      for (const [table, name] of TABLES) {
        const before = new Map(ours[name].map((r) => [r._rowid, r]));
        let next = Math.max(0, ...before.keys()); let order = Math.max(0, ...ours[name].map((r) => Number(r.ordning) || 0));
        const cols = table === 'data' ? result.columns || ours.columns : table === planEdit.SECTIONS ? ['avsnitt', 'dokument', 'rubrik', 'text', 'typ', 'ordning'] : ['avsnitt', 'objektid', 'dokument', 'typ', 'kalla'];
        const plain = (r) => Object.fromEntries(cols.map((c) => [c, r[c] === undefined || r[c] === '' ? null : r[c]]));
        for (const r of result[name]) {
          if (!r._rowid) { next += 1; order += 1; out.push({ table, rowid: next, row: plain(Object.assign({}, r, cols.includes('ordning') ? { ordning: order } : {})) }); continue; }
          const was = before.get(r._rowid); before.delete(r._rowid);
          if (cols.some((c) => str(was[c]) !== str(r[c]))) out.push({ table, rowid: r._rowid, row: plain(r) });
        }
        for (const rowid of before.keys()) out.push({ table, rowid, row: null });
      }
      return out;
    }

    // ---- reading -----------------------------------------------------------------------------------------------------
    const rowsIn = async (engine, table, cols) => {
      const r = await engine.exec(`select rowid, ${cols.map((c) => '"' + c.replace(/"/g, '""') + '"').join(', ')} from ${table} order by ${cols.includes('ordning') ? 'ordning, ' : ''}rowid`);
      return (r[0] ? r[0].values : []).map((v) => Object.assign({ _rowid: Number(v[0]) }, Object.fromEntries(cols.map((c, i) => [c, v[i + 1] === null ? '' : v[i + 1]]))));
    };
    const colsOf = async (engine, table) => { const r = await engine.exec(`pragma table_info(${table})`); return (r[0] ? r[0].values : []).map((v) => String(v[1])); };
    /** A plan's state from its SQLite engine. @param {any} engine */
    async function stateOf(engine) {
      const columns = await colsOf(engine, 'data');
      const side = async (table, cols) => { const has = await colsOf(engine, table); return has.length ? (await rowsIn(engine, table, cols.filter((c) => has.includes(c)))).map((r) => Object.assign(Object.fromEntries(cols.map((c) => [c, ''])), r)) : []; };
      const r = await engine.exec("select value from _meta where key = 'plan'");
      let facts = {};
      try { facts = JSON.parse(r[0].values[0][0]) || {}; } catch (_err) { facts = {}; }
      return { columns, areas: await rowsIn(engine, 'data', columns), sections: await side(planEdit.SECTIONS, ['avsnitt', 'dokument', 'rubrik', 'text', 'typ', 'ordning']), links: await side(planEdit.LINKS, ['avsnitt', 'objektid', 'dokument', 'typ', 'kalla']), facts };
    }
    const stateOfDataset = async (id) => stateOf((await datasets.ensureOpen(id)).engine);
    /** The state of a kept version. @param {string} id @param {number} n */
    async function stateOfVersion(id, n) {
      const bytes = await D.require('platform/storage/idb').loadBlob(`ds:${id}:v${n}`);
      if (!bytes) throw new Error(D.t('datasets.version.gone'));
      const engine = new sqlite.SqliteEngine();
      await engine.start();
      try { await engine.open(bytes); return await stateOf(engine); } finally { engine.terminate(); }
    }
    /** The plan as it was in the file it was read from, or null when the file is not one plan in one file. @param {string} id */
    async function stateOfOriginal(id) {
      const f = (await dsFiles.list(id)).find((x) => x.kind === 'original' && /\.(geo)?json$/i.test(x.name));
      if (!f) return null;
      const got = await dsFiles.read(id, f.name, f.kind);
      const r = await D.require('io/importers/detaljplan').read(new File([got.bytes], f.name));
      const columns = (r.plan.slag === 'oversiktsplan' ? plan.OP_COLUMNS : plan.DP_COLUMNS).map((c) => c.name);
      return { columns, areas: plan.toRows(r.rows, columns.map((name) => ({ name }))).map((v, i) => Object.assign({ _rowid: i + 1 }, Object.fromEntries(columns.map((c, k) => [c, v[k] === null ? '' : v[k]])))), sections: [], links: [], facts: r.plan };
    }

    /** How much two states differ: the objects, sections and links one has and the other has not, or has otherwise. */
    function distance(a, b) {
      let n = 0;
      for (const [x, y] of [[a.areas, b.areas], [a.sections, b.sections]]) {
        const isArea = x === a.areas; const cols = isArea ? a.columns : ['rubrik', 'text', 'typ'];
        const m = matched(x, y, isArea ? WAYS : [sectionKey]);
        n += x.length + y.length - 2 * m.size;
        for (const [r, s] of m) n += partsOf(cols, [r, s]).filter((p) => !alike(p, r, s)).length;
      }
      const la = new Set(a.links.map(linkKey)); const lb = new Set(b.links.map(linkKey));
      return n + Array.from(la).filter((k) => !lb.has(k)).length + Array.from(lb).filter((k) => !la.has(k)).length;
    }
    /**
     * The versions both copies may come from, the likeliest first: each copy's kept versions, the file it was read from, and the
     * workspace's other files of the plan.
     * @param {string} oursId @param {string} theirsId @param {any[]} list the workspace's datasets
     * @returns {Promise<Array<{id: string, kind: 'version'|'file'|'plan', name: string, label: string, day: string, ts: string, distance: number, state: any}>>}
     */
    async function bases(oursId, theirsId, list) {
      const now = { [oursId]: await stateOfDataset(oursId), [theirsId]: await stateOfDataset(theirsId) };
      const nameOf = (id) => { const d = (list || []).find((x) => x.id === id); return d ? str(d.name) : ''; };
      const out = [];
      // The copy as it was when it was last merged in is the one common version, whichever way the last merge went.
      const last = /** @type {{id: string, n: number, ts: string}[]} */ ([]);
      for (const [mine, other] of [[oursId, theirsId], [theirsId, oursId]]) {
        const n = Number((now[mine].facts[MERGED] || {})[other]);
        const v = n ? (await datasets.listVersions(other)).find((x) => x.n === n) : null;
        if (v) last.push({ id: `v:${other}:${n}`, n, ts: str(v.ts) });
      }
      const joined = last.sort((a, b) => b.ts.localeCompare(a.ts))[0];
      const add = async (id, kind, name, label, day, read, others) => {
        try {
          const state = await read();
          if (state && state.areas.length) out.push({ id, kind, name, label, day: str(day).slice(0, 16).replace('T', ' '), ts: str(day), distance: Math.max(...others.map((o) => distance(state, now[o]))), state });
        } catch (err) { D.log('plan-merge', id, err); }
      };
      for (const [mine, other] of [[oursId, theirsId], [theirsId, oursId]]) {
        for (const v of (await datasets.listVersions(mine)).filter((x, i, all) => i >= all.length - MOST || (joined && joined.id === `v:${mine}:${x.n}`)).reverse()) await add(`v:${mine}:${v.n}`, 'version', nameOf(mine), str(v.label), v.ts, () => stateOfVersion(mine, v.n), [other]);
        await add('f:' + mine, 'file', nameOf(mine), '', '', () => stateOfOriginal(mine), [other]);
      }
      const ours = (list || []).find((d) => d.id === oursId);
      for (const v of ours ? stages.versionsOf(ours, list) : []) if (v.id !== theirsId) await add('d:' + v.id, 'plan', v.name, '', v.day, () => stateOfDataset(v.id), [oursId, theirsId]);
      // Of two as near, the older: a later one may have a change of its own, which then would be written over without a word.
      const rank = (b) => (joined && b.id === joined.id ? 0 : 1);
      return out.sort((a, b) => rank(a) - rank(b) || a.distance - b.distance || a.ts.localeCompare(b.ts));
    }

    /**
     * Write a settled merge: a version of the plan as it was and one of the copy, then the merge as one step of the log.
     * @param {string} id ours @param {any} ours the state the merge was made of @param {any} result merge's
     * @param {{id: string, name: string, state: any}} other the copy, with the state the merge was made of
     * @returns {Promise<{rows: number}>}
     */
    async function apply(id, ours, result, other) {
      if (result.open) throw new Error(D.t('planmerge.err.open', { n: result.open }));
      const now = await stateOfDataset(id);
      if (stable(now) !== stable(ours) || stable(await stateOfDataset(other.id)) !== stable(other.state)) throw new Error(D.t('planmerge.err.changed'));
      const patch = patchOf(ours, result);
      const mine = await datasets.get(id);
      if (patch.length || Object.keys(result.facts).length) await datasets.snapshot(id, D.t('planmerge.version', { name: other.name }));
      const kept = await datasets.snapshot(other.id, D.t('planmerge.version.copy', { name: str(mine && mine.name) }));
      const facts = Object.assign({}, result.facts, { [MERGED]: Object.assign({}, now.facts[MERGED], { [other.id]: kept.n }) });
      // In the history but not in the recipe: the rows are this plan's own.
      const done = await D.require('data/recipes').apply(id, 'plan_rows', { patch: JSON.stringify(patch), facts: JSON.stringify(facts) }, { logAction: 'refresh', description: D.t('planmerge.step', { name: other.name }) });
      await datasets.flushSaves();
      return { rows: Number(done.rows) || 0 };
    }

    return { GROUPS, merge, patchOf, distance, stateOf, stateOfDataset, bases, apply };
  });
})();
