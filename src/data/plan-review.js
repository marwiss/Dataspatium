// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The review of an older plan being digitised (P-1059): what a reviewer says of one provision or one area, kept in the plan's notes
 * (data/plan-work `reviews`), and what the plan file has room for written on the plan's objects, in one step that can be undone: how
 * usable the interpretation is (`anvandbarhet`), why (`beskrivningAnvandbarhet`) and its quality (`kvalitetsbeskrivning`). An
 * uncertain boundary is told that way and by the uncertainty of its position; `osakertLage` is never written, since the national
 * geodata platform stops a plan that has it (DP-0010).
 *
 * What is said of a provision goes to every area drawn with it, now or later, but for those that have an answer of their own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-review', ['data/plan-work', 'data/plan-exchange', 'data/plan-scan', 'data/plan-edit', 'data/geo', 'data/datasets'], (work, exchange, scan, planEdit, geo, datasets) => {
    const KEYS = Object.freeze(['anvandbarhet', 'beskrivningAnvandbarhet', 'kvalitetsbeskrivning']);
    const pick = (o) => work.facts(Object.fromEntries(KEYS.map((k) => [k, o[k]])));

    /** The usability and the quality an item has now. The plan boundary's are the plan's own. @param {any} item @param {any} info `_meta.plan` */
    function factsOf(item, info) {
      if (item.type === 'provision') return pick(item.provision.facts);
      const own = work.factsOf(item.row); if (item.row.objekttyp !== 'planomrade') return pick(own);
      const i = info || {}; const of = (k, was) => (i[k] === undefined ? was : i[k]);
      return pick({ anvandbarhet: of('anvandbarhet', own.anvandbarhet), beskrivningAnvandbarhet: of('beskrivningAnvandbarhet', own.beskrivningAnvandbarhet), kvalitetsbeskrivning: of('kvalitet', own.kvalitetsbeskrivning) });
    }
    /**
     * What is wrong in an answer, as field → key of planreview.err.*; empty when it can be kept.
     * @param {any} item @param {{state: string, line?: string, anvandbarhet?: string, beskrivningAnvandbarhet?: string, lines?: string, basis?: string}} v `lines` and `basis` '' | 'true' | 'false'
     * @returns {Record<string, string>}
     */
    function wrong(item, v) {
      /** @type {Record<string, string>} */ const out = {};
      if (v.lines && !v.basis) out.basis = 'quality'; if (v.basis && !v.lines) out.lines = 'quality';
      if (v.line === 'corrected' && v.lines !== 'true') out.lines = 'corrected';
      if (v.state === 'unsure') {
        if (!String(v.beskrivningAnvandbarhet || '').trim()) out.beskrivningAnvandbarhet = 'why';
        // What is left out of the plan has no object to mark.
        if ((item.type === 'area' || item.provision.choice !== 'out') && !(v.anvandbarhet === 'medel' || v.anvandbarhet === 'låg')) out.anvandbarhet = 'unsure';
      }
      return out;
    }
    const same = (a, b) => JSON.stringify(a === undefined ? '' : a) === JSON.stringify(b === undefined ? '' : b);
    /** The row's facts with the answer instead of what they had, or null when nothing changes. */
    function changed(row, before, next, own) {
      const had = work.factsOf(row); const out = Object.assign({}, had); const now = pick(had);
      // An area with an answer of its own keeps it when its provision is reviewed.
      for (const k of KEYS) { if (!own && now[k] !== undefined && !same(now[k], before[k])) continue; if (next[k] === undefined) delete out[k]; else out[k] = next[k]; }
      return same(had, out) ? null : { op: 'plan_area_set', params: { objektid: String(row.objektid), fields: JSON.stringify({ egenskaper: Object.keys(out).length ? JSON.stringify(out) : '' }) } };
    }
    /**
     * An item reviewed: what was said kept, and the plan's objects given what the plan file has room for.
     * @param {string} planId @param {any} item from data/plan-work reviews @param {{state: 'ok'|'unsure', who?: string, line?: string, turn?: string, anvandbarhet?: string, beskrivningAnvandbarhet?: string, lines?: string, basis?: string}} v
     * @returns {Promise<{changed: number}>} how many of the plan's objects were changed
     */
    async function finish(planId, item, v) {
      const bad = Object.values(wrong(item, v))[0]; if (bad) throw new Error(D.t('planreview.err.' + bad));
      const notes = await work.read(planId); const info = (await datasets.ensureOpen(planId)).meta.plan || {}; const rows = await rowsOf(planId);
      const before = factsOf(item, info); const seen = { state: v.state, who: v.who || '', day: D.require('ui/i18n').formatDate() };
      // A level that was stated before is kept; the review asks for the two answers the schema requires.
      const quality = v.lines ? Object.assign({}, before.kvalitetsbeskrivning, { korrigeradeGranser: v.lines, kontrolleratPlaneringsunderlag: v.basis }) : undefined;
      const next = work.facts({ anvandbarhet: v.anvandbarhet, beskrivningAnvandbarhet: v.beskrivningAnvandbarhet, kvalitetsbeskrivning: quality });
      const reviewer = v.who === undefined ? notes.reviewer : v.who;
      if (item.type === 'provision') {
        const p = notes.provisions.find((x) => x.id === item.id); if (!p) throw new Error(D.t('planreview.err.gone'));
        const steps = work.drawn(rows, p).map((r) => changed(r, before, next, false)).filter(Boolean);
        if (steps.length) await planEdit.applyChanges(planId, steps, { tool: 'plan-review', at: new Date().toISOString() });
        await work.write(planId, { reviewer, provisions: notes.provisions.map((x) => (x.id === p.id ? Object.assign({}, p, { facts: next, seen }, v.turn === undefined ? {} : { turn: v.turn }) : x)) });
        return { changed: steps.length };
      }
      const row = rows.find((r) => String(r.objektid) === item.id); if (!row) throw new Error(D.t('planreview.err.gone'));
      let n = 0;
      if (row.objekttyp === 'planomrade') {
        const facts = {}; const as = { anvandbarhet: 'anvandbarhet', beskrivningAnvandbarhet: 'beskrivningAnvandbarhet', kvalitetsbeskrivning: 'kvalitet' };
        for (const k of KEYS) if (!same(before[k], next[k])) facts[as[k]] = next[k] === undefined ? (k === 'kvalitetsbeskrivning' ? null : '') : next[k];
        if (Object.keys(facts).length) { await planEdit.setFacts(planId, facts); n = 1; }
      } else {
        const step = changed(row, before, next, true);
        if (step) { await planEdit.applyChanges(planId, [step], { tool: 'plan-review', at: new Date().toISOString() }); n = 1; }
      }
      await work.write(planId, { reviewer, areas: Object.assign({}, notes.areas, { [item.id]: { line: v.line || '', print: work.print(row), seen } }) });
      return { changed: n };
    }
    /** The plan's rows as objects. @param {string} id */
    async function rowsOf(id) { const names = (await datasets.columns(id)).map((c) => c.name); return (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(names.map((n, i) => [n, r[i]])))); }

    /** Every ring, line or point of a geometry, as lists of positions. @param {any} g @returns {number[][][]} */
    const listsOf = (g) => (!g ? [] : g.type === 'GeometryCollection' ? (g.geometries || []).flatMap(listsOf) : g.type === 'Point' ? [[g.coordinates]] : g.type === 'MultiPoint' || g.type === 'LineString' ? [g.coordinates] : g.type === 'Polygon' || g.type === 'MultiLineString' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []);
    /**
     * Where an area is on the map sheet it was drawn from: the box round it and its lines, as parts of the sheet's sides. The sheet
     * that holds most of its corners; null when none holds any. @param {any} row @param {any} notes
     * @returns {{dataset: string, kind: string, file?: string, page?: number, box: number[], lines: number[][][]}|null}
     */
    function placeOf(row, notes) {
      const lists = listsOf(geo.parseGeometry(row.geometri)); let best = null; let most = 0;
      for (const kept of notes.scans) {
        const f = scan.fit(kept.pairs || [], kept.transform); if (!f.ok || !(kept.width > 0) || !(kept.height > 0)) continue;
        const back = scan.backward(f.m);
        const lines = lists.map((l) => l.map((c) => { const p = geo.fromWgs84(c[0], c[1], Number(kept.crs)); const q = back(p[0], p[1]); return [q[0] / kept.width, q[1] / kept.height]; }));
        const all = lines.flat(); const held = all.filter((q) => q[0] >= 0 && q[0] <= 1 && q[1] >= 0 && q[1] <= 1).length;
        if (held <= most) continue;
        const clip = (x) => Math.min(1, Math.max(0, x)); const xs = all.map((q) => clip(q[0])); const ys = all.map((q) => clip(q[1])); most = held;
        best = Object.assign({ dataset: kept.dataset, kind: kept.kind }, kept.file ? { file: kept.file } : {}, kept.kind === 'pdf' ? { page: kept.page || 1 } : {}, { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], lines });
      }
      return best;
    }
    /** How much of a plan being digitised nobody has reviewed. @param {string} planId */
    async function left(planId) { const notes = await work.read(planId); return work.begun(notes) ? work.reviews(notes, await rowsOf(planId)).filter((x) => !x.state).length + notes.provisions.filter((p) => !p.choice).length : 0; }
    return { factsOf, wrong, finish, placeOf, left };
  });
})();
