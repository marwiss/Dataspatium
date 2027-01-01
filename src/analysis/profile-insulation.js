// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The insulation that a pipe, a duct or a bend of one only has in its material (P-1772, P-1808): an IfcMaterialProfile named Insulation, as IFC
 * has it, wider than the element's other profiles, or an IfcMaterialLayer of that name with its thickness, which then lies outside the others;
 * in the set of the element or of its type. The clash check reckons with it (engines/ifc/profile-reach). An element whose insulation is an element of its own (IfcCovering) has that instead.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/profile-insulation', ['data/datasets', 'data/ifc-step', 'analysis/schedule', 'analysis/clash-coverings', 'engines/ifc-said', 'engines/ifc/profile-reach', 'data/step-pick'], (datasets, step, schedule, coverings, ifc, profileReach, stepPick) => {
    const TAKES = /^IFC(PIPE|DUCT|FLOW)(SEGMENT|FITTING)$/; const NAMED = /^\s*(insulation|isolering)/i;
    const rowsOf = (/** @type {any} */ res) => (res[0] ? res[0].values : []);

    const FORMS = ['IFCCIRCLEPROFILEDEF', 'IFCCIRCLEHOLLOWPROFILEDEF', 'IFCRECTANGLEPROFILEDEF', 'IFCRECTANGLEHOLLOWPROFILEDEF', 'IFCROUNDEDRECTANGLEPROFILEDEF'];
    /** A profile's size across, as [width, height] of a rectangle or [diameter] of a circle, and its wall; null for another form. @param {string} typ @param {any[]} a */
    function sizeOf(typ, a) {
      const n = (/** @type {number} */ i) => (typeof a[i] === 'number' && a[i] > 0 ? a[i] : null); const wall = /HOLLOW/.test(typ);
      if (/^IFCCIRCLE(HOLLOW)?PROFILEDEF$/.test(typ) && n(3)) return { across: [2 * a[3]], wall: wall ? n(4) : null };
      if (/^IFC(ROUNDED)?RECTANGLE(HOLLOW)?PROFILEDEF$/.test(typ) && n(3) && n(4)) return { across: [a[3], a[4]], wall: wall ? n(5) : null };
      return null;
    }
    /**
     * How far the insulation of a set of profiles goes outside the rest. @param {Array<{name: string, size: ReturnType<typeof sizeOf>}>} profiles
     * @returns {{out: number, full: number, bare: number}|null} out: outside the pipe; full: the insulation's size across, corner to corner; bare: the pipe's own; null without insulation outside
     */
    function reachOf(profiles) {
      const own = profiles.filter((p) => NAMED.test(p.name)); const rest = profiles.filter((p) => !NAMED.test(p.name));
      if (!own.length || profiles.some((p) => !p.size)) return null;
      const widest = (/** @type {any[]} */ list) => list.map((p) => p.size).sort((x, y) => y.across[0] - x.across[0])[0]; const ins = widest(own);
      if (rest.length && widest(rest).across.length !== ins.across.length) return null;
      // Without the pipe's own profile the insulation's wall says how thick it is.
      const out = rest.length ? Math.min(...ins.across.map((/** @type {number} */ v, /** @type {number} */ i) => (v - widest(rest).across[i]) / 2)) : ins.wall || 0;
      return out > 0 ? { out, full: Math.hypot(...ins.across), bare: Math.hypot(...(rest.length ? widest(rest).across : ins.across.map((/** @type {number} */ v) => v - 2 * out))) } : null;
    }

    const PARTS = ['IFCPIPESEGMENT', 'IFCDUCTSEGMENT', 'IFCFLOWSEGMENT', 'IFCPIPEFITTING', 'IFCDUCTFITTING', 'IFCFLOWFITTING'];
    /** What a proposal's file has of what is asked for below, which no table holds. @param {Uint8Array} bytes */
    async function picked(bytes) {
      const got = await stepPick.pick(bytes, { classes: ['IFCMATERIALPROFILE', 'IFCMATERIALLAYER', 'IFCMATERIALLAYERWITHOFFSETS', 'IFCMATERIAL', 'IFCMATERIALPROFILESET', 'IFCMATERIALLAYERSET', 'IFCMATERIALPROFILESETUSAGE', 'IFCMATERIALPROFILESETUSAGETAPERING', 'IFCMATERIALLAYERSETUSAGE', 'IFCRELASSOCIATESMATERIAL', 'IFCRELDEFINESBYTYPE',
        'IFCPIPEFITTINGTYPE', 'IFCDUCTFITTINGTYPE', 'IFCCOVERING', 'IFCRELCOVERSBLDGELEMENTS', 'IFCRELAGGREGATES', ...PARTS], follow: FORMS });
      const by = new Map(); for (const [id, typ, a] of got.records) { const list = by.get(typ); if (list) list.push({ id, typ, a }); else by.set(typ, [{ id, typ, a }]); } const of = (/** @type {string[]} */ list) => list.flatMap((typ) => by.get(typ) || []);
      const wool = new Set(of(['IFCCOVERING']).map((x) => x.id)); const covered = new Set(of(['IFCRELCOVERSBLDGELEMENTS', 'IFCRELAGGREGATES']).filter((r) => (r.a[5] || []).some((/** @type {any} */ x) => wool.has(x.r)) && r.a[4]).map((r) => r.a[4].r));
      return { of, covered, forms: new Map(of(FORMS).map((x) => [x.id, x])), parts: of(PARTS).map((x) => [x.id, x.typ]) };
    }

    /** With `proposal` the bytes are a proposal's file, read instead of the model's tables. @param {string} datasetId @param {Uint8Array|(() => Promise<Uint8Array>)} bytes the model's file, which alone has the profiles' forms, or how it is read when it is needed @returns {Promise<Map<number, {out: number, full: number, bend?: number}>>} by the element's id, in metres; full 0 when only the thickness is told, bend for a bend the pipe's own size, 0 when it is not told */
    async function read(datasetId, bytes, proposal = false) {
      const from = proposal ? await picked(typeof bytes === 'function' ? await bytes() : bytes) : null;
      const { engine, meta } = await datasets.ensureOpen(datasetId); const out = new Map();
      const all = async (/** @type {string[]} */ ...classes) => (from ? from.of(classes) : rowsOf(await engine.exec(`select id, upper(typ), attribut from _entities where upper(typ) in (${classes.map((x) => `'${x}'`).join(', ')})`)).map((/** @type {any} */ r) => ({ id: Number(r[0]), typ: String(r[1]), a: schedule.argsOf(String(r[2] || '')) })));
      const nameOf = (/** @type {any} */ p) => [p.a[0], p.a[5]].map((x) => String(x || '')).find((x) => NAMED.test(x)) || '';
      const profiles = await all('IFCMATERIALPROFILE');
      const layers = await all('IFCMATERIALLAYER', 'IFCMATERIALLAYERWITHOFFSETS'); const material = new Map((layers.length ? await all('IFCMATERIAL') : []).map((/** @type {any} */ m) => [m.id, [m.a[0], m.a[2]]]));
      const wool = new Map(layers.filter((/** @type {any} */ l) => typeof l.a[1] === 'number' && l.a[1] > 0 && [l.a[3], l.a[5], ...((l.a[0] && material.get(l.a[0].r)) || [])].some((x) => NAMED.test(String(x || '')))).map((/** @type {any} */ l) => [l.id, l.a[1]]));
      if (!profiles.some(nameOf) && !wool.size) return out;
      const factor = schedule.LABELS[String((((meta && meta.model) || {}).units || {}).LENGTHUNIT || 'm')] || 1; const by = new Map(profiles.map((/** @type {any} */ p) => [p.id, p]));
      const forms = new Map(); const wanted = Array.from(new Set(profiles.map((/** @type {any} */ p) => p.a[3] && p.a[3].r).filter(Boolean)));
      if (from) for (const id of wanted) { const x = from.forms.get(id); if (x) forms.set(id, sizeOf(x.typ, x.a)); }
      for (const [id, typ, text] of wanted.length && !from ? await step.entities(typeof bytes === 'function' ? await bytes() : bytes, wanted) : []) forms.set(id, sizeOf(typ, schedule.argsOf(text)));
      const sets = new Map();
      for (const s of await all('IFCMATERIALPROFILESET')) {
        const reach = reachOf((s.a[2] || []).map((/** @type {any} */ r) => by.get(r.r)).filter(Boolean).map((/** @type {any} */ p) => ({ name: nameOf(p), size: (p.a[3] && forms.get(p.a[3].r)) || null })));
        if (reach) sets.set(s.id, { out: reach.out * factor, full: reach.full * factor, bare: reach.bare * factor });
      }
      // Layers have no size across: what is told is how thick the insulation is.
      if (wool.size) for (const s of await all('IFCMATERIALLAYERSET')) { const thick = (s.a[0] || []).reduce((/** @type {number} */ sum, /** @type {any} */ l) => sum + (wool.get(l.r) || 0), 0); if (thick) sets.set(s.id, { out: thick * factor, full: 0, bare: 0 }); }
      if (!sets.size) return out;
      for (const u of await all('IFCMATERIALPROFILESETUSAGE', 'IFCMATERIALPROFILESETUSAGETAPERING', 'IFCMATERIALLAYERSETUSAGE')) if (u.a[0] && sets.has(u.a[0].r)) sets.set(u.id, sets.get(u.a[0].r));
      // What an element has itself goes before what its type has, also when that is another material without insulation.
      const said = new Map(); for (const r of await all('IFCRELASSOCIATESMATERIAL')) for (const x of r.a[4] || []) if (r.a[5]) said.set(x.r, r.a[5].r);
      const types = new Map(); for (const r of await all('IFCRELDEFINESBYTYPE')) for (const x of r.a[4] || []) if (r.a[5]) types.set(x.r, r.a[5].r);
      const covered = from ? from.covered : new Set(Array.from((await coverings.read(datasetId)).values(), (h) => h.id));
      const kinds = new Map((await all('IFCPIPEFITTING', 'IFCDUCTFITTING', 'IFCPIPEFITTINGTYPE', 'IFCDUCTFITTINGTYPE')).map((/** @type {any} */ x) => { const e = x.a[/TYPE$/.test(x.typ) ? 9 : 8]; return [x.id, (e && e.e) || '']; }));
      /** What a fitting is called by itself or by its type: of these only a bend has one size all along. @param {number} id */
      const isBend = (id) => { const own = kinds.get(id); return (own && own !== 'NOTDEFINED' ? own : kinds.get(types.get(id))) === 'BEND'; };
      for (const [n, typ] of from ? from.parts : rowsOf(await engine.exec("select id, upper(typ) from data where upper(typ) like 'IFC%SEGMENT' or upper(typ) like 'IFC%FITTING'"))) {
        const id = Number(n); if (!TAKES.test(String(typ)) || covered.has(id)) continue;
        const reach = sets.get(said.has(id) ? said.get(id) : said.get(types.get(id))); if (!reach) continue; const fitting = /FITTING$/.test(String(typ)); if (fitting && !isBend(id)) continue;
        out.set(id, Object.assign({ out: reach.out, full: reach.full }, fitting ? { bend: reach.bare } : {}));
      }
      return out;
    }
    /** How many parts' insulation is drawn in 3D at most. */
    const MOST_SHELLS = 5000;
    /**
     * The insulation as bodies, for the 3D view (P-1809): each part's own body as wide as its insulation, in the model's coordinates; none for one whose body has it
     * already. The file is only read when the model has such insulation. @param {string} datasetId @param {Uint8Array|null} [proposal] a proposal's file, drawn instead of the model's @returns {Promise<Array<{id: number, pos: Float64Array, ix: Uint32Array}>>}
     */
    async function shells(datasetId, proposal = null) {
      const file = async () => { if (proposal) return proposal; const got = await D.require('data/model').original(datasetId); if (!got) throw new Error(D.t('model.err.nofile')); return got.bytes; };
      const reach = await read(datasetId, file, !!proposal); if (!reach.size) return []; const bytes = await file();
      const ids = Array.from(reach.keys()).slice(0, MOST_SHELLS); const { widen } = profileReach.core();
      const bodies = await ifc.bodies(bytes, PARTS, { ids }); const out = []; let turn = performance.now();
      for (const b of bodies) {
        const r = reach.get(b.id); if (r && widen([{ pos: b.pos, idx: b.ix }], r.out, r.full, r.bend)) out.push({ id: b.id, pos: b.pos, ix: b.ix });
        if (performance.now() - turn > 30) { await new Promise((go) => setTimeout(go, 0)); turn = performance.now(); }
      }
      return out;
    }
    return { read, shells, reachOf, sizeOf };
  });
})();
