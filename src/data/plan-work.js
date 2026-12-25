// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The working notes of an older plan being digitised (P-1055, P-1056), kept with the plan in its `_meta` under `planWork`: the map
 * sheets placed with control points (data/plan-scan), what the person decided of each of the old plan's provisions
 * (ui/bearbeta/plan-digitise), the areas found by machine in the sheets (`found`, data/plan-proposals), the steps ticked off, and
 * whether the plan boundary is drawn outside what was confirmed, and the control points of a sheet not placed yet (`drafts`, P-1187). They are notes, never part of the plan: no file the plan is
 * exported to has them, and an undo of the plan leaves them (data/datasets).
 *
 * The review (P-1059): each provision has what kind of interpretation it is, who proposed it and its place in the document, and
 * each provision and each area (`areas`, by the object's id) what the reviewer said of it. An area's review holds while the area has
 * the shape and the provision it was reviewed with. What the plan file has room for is written there as well (data/plan-review).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-work', ['data/datasets', 'data/plan-exchange'], (datasets, exchange) => {
    const FORM = 'dataspatium-plan-work/1';
    /** What the person decided of an old provision: today's provision, an interpretation provision with the old text, or left out. */
    const CHOICES = Object.freeze(['current', 'older', 'out']);
    const KINDS = Object.freeze(['anvandning', 'egenskap']);
    /** What the interpretation did to a provision. A change of what it means is none of them: that takes a new plan. */
    const TURNS = Object.freeze(['same', 'reworded', 'split', 'adjusted', 'unread']);
    /** Who made a proposal: a person, the search for lines and colours, the reading of the documents' text, an AI service. */
    const MAKERS = Object.freeze(['person', 'lines', 'text', 'ai']);
    /** Where an area's outline comes from: the plan map, a property boundary, or a better property boundary the plan meant to follow. */
    const LINES = Object.freeze(['map', 'property', 'corrected']);
    const AREAS = Object.freeze(['planomrade', 'anvandning', 'egenskap']);
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const text = (v, max = 4000) => String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, max);

    /** What a reviewer said: sure or unsure, who and when; null while nobody has. @param {any} v */
    function seen(v) { const o = obj(v); return o.state === 'ok' || o.state === 'unsure' ? { state: o.state, who: text(o.who, 120), day: text(o.day, 10) } : null; }
    /** Where in the document something stands: the dataset, its file or page, and a box as parts of the page's sides; null for nowhere. @param {any} v */
    function place(v) {
      const o = obj(v); if (!text(o.dataset, 100)) return null; const page = Math.round(Number(o.page));
      const box = Array.isArray(o.box) && o.box.length === 4 && o.box.every((x) => typeof x === 'number' && x >= 0 && x <= 1) && o.box[2] > o.box[0] && o.box[3] > o.box[1] ? { box: o.box.map((x) => Math.round(x * 1e5) / 1e5) } : {};
      return Object.assign({ dataset: text(o.dataset, 100), kind: text(o.kind, 20) }, text(o.file, 400) ? { file: text(o.file, 400) } : {}, page > 0 ? { page } : {}, box);
    }
    /** Usability, its motive and the quality as an object of the plan has them; empty ones left out. @param {any} v */
    function facts(v) {
      const o = obj(v); const use = text(o.anvandbarhet, 20).toLowerCase(); const why = text(o.beskrivningAnvandbarhet, 2000).replace(/\s+/g, ' '); const q = exchange.quality(o.kvalitetsbeskrivning);
      return Object.assign({}, exchange.RELIABILITY.includes(use) ? { anvandbarhet: use } : {}, why ? { beskrivningAnvandbarhet: why } : {}, q ? { kvalitetsbeskrivning: q } : {});
    }

    /** @param {any} p @returns {any|null} an old provision as it is kept; null without its text */
    function provision(p) {
      const v = obj(p);
      if (!text(v.id, 64) || !text(v.original)) return null;
      return { id: text(v.id, 64), kind: KINDS.includes(v.kind) ? v.kind : 'egenskap', mark: text(v.mark, 40), original: text(v.original), choice: CHOICES.includes(v.choice) ? v.choice : '',
        entry: text(v.entry, 64).toLowerCase(), values: Object.fromEntries(Object.entries(obj(v.values)).map(([k, x]) => [k, text(x, 400)]).filter((e) => e[1])), reason: text(v.reason, 1000),
        turn: TURNS.includes(v.turn) ? v.turn : '', by: MAKERS.includes(v.by) ? v.by : 'person', place: place(v.place), facts: facts(v.facts), seen: seen(v.seen) };
    }
    /** The points of a sheet that has not been placed since they were pointed out, with the size of the picture they were pointed out on. @param {any} v */
    function draft(v) {
      const o = obj(v); const num = (x) => (Number(x) > 0 ? Number(x) : null);
      const pairs = (Array.isArray(o.pairs) ? o.pairs : []).filter((p) => p && [p.u, p.v, p.e, p.n].every((x) => typeof x === 'number' && Number.isFinite(x))).slice(0, 200).map((p) => Object.assign({ u: p.u, v: p.v, e: p.e, n: p.n }, p.out ? { out: true } : {}));
      return num(o.crs) && num(o.width) && num(o.height) ? { crs: Number(o.crs), pairs, transform: o.transform === 'affine' ? 'affine' : 'helmert', scale: num(o.scale), dpi: num(o.dpi), width: Number(o.width), height: Number(o.height) } : null;
    }
    /** The plan's area as an open list has it (P-1292), a rough outline in WGS 84, or null: only its polygons, at most 20 000 corners. */
    function outline(v) {
      const g = obj(v); const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null; if (!Array.isArray(polys)) return null;
      const at = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; let n = 0;
      const whole = polys.length > 0 && polys.every((rings) => Array.isArray(rings) && rings.length > 0 && rings.every((r) => Array.isArray(r) && r.length > 3 && r.every(at) && (n += r.length) <= 20000));
      return whole ? { type: 'MultiPolygon', coordinates: polys.map((rings) => rings.map((r) => r.map((p) => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7]))) } : null;
    }
    /** @param {any} value `_meta.planWork` @returns {{form: string, outline: any, drafts: Record<string, any>, scans: any[], provisions: any[], found: any[], areas: Record<string, any>, reviewer: string, steps: Record<string, boolean>, outside: {drawn: string, distance: number, moved: boolean}}} */
    function normalize(value) {
      const v = obj(value && value.form === FORM ? value : {});
      const o = obj(v.outside); const far = Number(o.distance);
      return {
        form: FORM, outline: outline(v.outline), drafts: Object.fromEntries(Object.entries(obj(v.drafts)).map(([k, d]) => [k, draft(d)]).filter((e) => e[1])), scans: (Array.isArray(v.scans) ? v.scans : []).filter((s) => s && s.dataset), provisions: (Array.isArray(v.provisions) ? v.provisions : []).map(provision).filter(Boolean),
        found: (Array.isArray(v.found) ? v.found : []).filter((f) => f && f.key && Array.isArray(f.areas)),
        areas: Object.fromEntries(Object.entries(obj(v.areas)).map(([id, a]) => [id, { line: LINES.includes(obj(a).line) ? a.line : '', print: text(obj(a).print, 80), seen: seen(obj(a).seen) }]).filter((e) => e[1].seen)),
        reviewer: text(v.reviewer, 120),
        steps: Object.fromEntries(Object.entries(obj(v.steps)).filter((e) => e[1] === true)),
        outside: { drawn: o.drawn === 'yes' || o.drawn === 'no' ? o.drawn : '', distance: far > 0 && far <= 100 ? far : 3, moved: o.drawn === 'yes' && !!o.moved },
      };
    }
    /** @param {string} id the plan's dataset */
    async function read(id) { await writing.get(id); return now(id); }
    const now = async (id) => normalize((await datasets.ensureOpen(id)).meta.planWork);
    /** The write going on for each plan: one waits for the one before, so that none loses what the other wrote. @type {Map<string, Promise<any>>} */
    const writing = new Map();
    /** Some of the notes changed, the others kept; quietly, since nothing in the plan changes. @param {string} id @param {any} patch an object, or a function of the notes as they are that gives it */
    async function write(id, patch) {
      const before = writing.get(id);
      const mine = (async () => {
        await before; const next = normalize(Object.assign({}, await now(id), typeof patch === 'function' ? patch(await now(id)) : patch));
        await datasets.updateMeta(id, { planWork: next }, { quiet: true });
        return next;
      })();
      const done = mine.catch(() => null); writing.set(id, done); done.then(() => { if (writing.get(id) === done) writing.delete(id); });
      return mine;
    }
    /**
     * What an old provision becomes in the plan (data/plan-edit provisionRow): the catalogue's row with its variables, the plan's own
     * wording as the original, and for an interpretation provision the old text, the reason and the old designation.
     * @param {any} p @param {any} entry the catalogue's row
     */
    function specOf(p, entry) {
      const older = p.choice === 'older'; const mark = older && p.mark ? p.mark : String(entry.beteckning || '').replace(/#/g, '').trim();
      const values = Object.assign(older ? { 'äldre bestämmelse': p.original.replace(/\s+/g, ' '), orsak: p.reason.replace(/[.\s]+$/, '') } : {}, p.values);
      return { kind: p.kind, entry, values, facts: Object.assign({ ursprungligBestammelseformulering: p.original }, p.facts), fields: { beteckning: /\[/.test(mark) ? p.mark : mark } };
    }
    /** The plan's objects drawn with an old provision as it stands. @param {any[]} rows @param {any} p */
    function drawn(rows, p) {
      if (!p.entry || p.choice === 'out' || !p.choice) return [];
      return (rows || []).filter((r) => {
        if (r.objekttyp !== p.kind || String(r.katalogreferens || '').toLowerCase() !== p.entry) return false;
        try { return JSON.parse(r.egenskaper || '{}').ursprungligBestammelseformulering === p.original; } catch (_e) { return false; }
      });
    }
    const factsOf = (row) => { try { return obj(JSON.parse(row.egenskaper || '{}')); } catch (_e) { return {}; } };
    /** What an area was when it was reviewed: its shape and its provision. @param {any} row */
    const print = (row) => exchange.print([row.geometri, row.objekttyp, row.katalogreferens, row.beteckning, row.formulering].map((v) => String(v || '')).join('\n'));
    /**
     * What there is to review of a plan being digitised, in order: the plan boundary, the decided provisions, then the areas.
     * `state`: '' not reviewed, `ok`, or `unsure` reviewed and marked as unsure. @param {any} notes from normalize @param {any[]} rows the plan's rows
     * @returns {Array<{type: 'provision'|'area', id: string, state: ''|'ok'|'unsure', by: string, line: string, who: string, day: string, provision?: any, row?: any}>}
     */
    function reviews(notes, rows) {
      const machine = new Set(notes.found.flatMap((f) => f.areas.flatMap((a) => a.as || [])).map(String));
      const said = (x) => ({ state: x ? x.state : '', who: x ? x.who : '', day: x ? x.day : '' });
      const areas = (rows || []).filter((r) => AREAS.includes(r.objekttyp) && r.geometri).map((r) => {
        const id = String(r.objektid); const kept = notes.areas[id]; const holds = kept && kept.print === print(r) ? kept : null; const own = obj(factsOf(r).geometrimetadata);
        return Object.assign({ type: /** @type {'area'} */ ('area'), id, row: r, by: machine.has(id) && own.avtryck === exchange.print(r.geometri) ? 'lines' : 'person', line: holds ? holds.line : '' }, said(holds && holds.seen));
      });
      const provisions = notes.provisions.filter((p) => p.choice).map((p) => Object.assign({ type: /** @type {'provision'} */ ('provision'), id: p.id, provision: p, by: p.by, line: '' }, said(p.seen)));
      const rank = (a) => AREAS.indexOf(a.row.objekttyp);
      return /** @type {any[]} */ (areas.filter((a) => !rank(a))).concat(provisions, areas.filter(rank).sort((a, b) => rank(a) - rank(b)));
    }
    /** Whether the plan is being digitised: it has notes that say so. @param {any} notes from normalize */
    const begun = (notes) => !!(notes.scans.length || notes.provisions.length || notes.outside.drawn || Object.keys(notes.drafts).length);

    return { outline, specOf, drawn, begun, reviews, print, factsOf, facts, FORM, CHOICES, KINDS, TURNS, LINES, normalize, read, write };
  });
})();
