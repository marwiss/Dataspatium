// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building right meter (byggrättsmätaren, PLAN 25 step 8 P1 c, B-106 A5 item 23): the building of a model with the steps of its
 * change set, measured as the card *Pröva mot detaljplanen* measures it (data/plan-check), so that a breach shows while it is drawn.
 * The model's elements are read once per version of the dataset from the 3D view's meshes (the card reads them the same way,
 * `partsOf`). With a preview the candidate file is measured instead, which has every step (P-338); before one the steps are done on
 * the parts by data/plan-draft, and those only a preview can count are named (`left`). Against a detailed plan or
 * area regulations the meter gives the building area, the height and the plan's limits for them, whether the building stands on
 * prickmark or outside kvartersmark, and the least distance from the building to the plan's boundary and to prickmark; without a
 * plan (a comprehensive plan only, or none) the numbers without limits. The distances are in SWEREF 99 TM, so to the plan's
 * drawn lines, not to a surveyed boundary. Nothing is fetched: the terrain is used only when the plan's 3D view has read it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-meter', ['ui/i18n', 'data/datasets', 'data/model', 'data/plan', 'data/plan-catalog', 'data/plan-geometry', 'data/plan-check', 'data/photo-plans', 'viz/model-draw', 'viz/plan-3d', 'data/geo', 'data/site-layers', 'engines/ifc-said', 'data/plan-draft', 'data/step-scan', 'platform/turns'],
    (i18n, datasets, model, plan, catalog, pg, planCheck, photoPlans, draw, plan3d, geo, siteLayers, ifc, planDraft, scan, turns) => {
      const { t } = i18n;
      /** The kinds of element that are no part of the building's body. */
      const LEFT_OUT = ['IfcSite', 'IfcSpace', 'IfcOpeningElement', 'IfcGeographicElement', 'IfcAnnotation', 'IfcGrid', 'IfcVirtualElement'];
      /** What an element may be drawn as without being one: a line (IfcAlignment) is a tube in 3D, and a space kept free is a body of air. The table of a model has no rows of them (G747). */
      const NO_ELEMENT = /^Ifc(Alignment\w*|Referent|VirtualElement|Annotation|Grid|DistributionPort|Opening\w*|Asset|Structural\w*)$/i;
      const r2 = (v) => Math.round(v * 100) / 100;
      /** The parts of a model per dataset, kept for its version. @type {Map<string, {v: any, p: any}>} */
      const cache = new Map();
      /** The candidate measured last and its parts. @type {{bytes: any, p: any}|null} */
      let kept = null;

      /**
       * A model's elements as parts for data/plan-check.buildingOf, in its own coordinates, with its placement. Throws with words a
       * person can act on when the model has no file, no georeference or no elements.
       * Also the dormers and frontispieces each part belongs to (data/plan-check.risesOf), the model's own terrain (IfcGeographicElement:
       * the finished ground, utredning rule 11) and the storeys' floor levels (IfcBuildingStorey's elevation in the model's heights).
       * What belongs to each element (`wholes`) and the GlobalIds (`guids`) are what data/plan-draft moves, copies and deletes by.
       * With `candidate`, the file a change set's preview made, that file is read instead: the dataset's table names the elements it
       * has, and the file itself the new ones (data/plan-draft.structureIn).
       * @param {string} id @param {Uint8Array|null} [candidate] @param {{unplaced?: boolean, all?: boolean, signal?: AbortSignal, onProgress?: (n: number) => void}} [o] signal and onProgress as viz/model-draw's meshesOf; all: with what is no part of a building (a road's layers, its line, earthworks), which is else left out; unplaced: a model without a georeference is
       *   read too, with `place` null (data/site-trial sets it down itself)
       * @returns {Promise<{parts: Array<{id: number, tris: number[], roof: boolean, ceiling: boolean, storey: string, kind: string, rise: number|null}>, place: any, terrain: number[], levels: Array<{name: string, elevation: number|null}>, wholes: Map<number, number[]>, guids: Map<string, number>}>}
       */
      async function partsOf(id, candidate = null, o = {}) {
        const p = await readParts(id, candidate, o);
        if (o.all) return p;
        // Kept with what was read, so that the same reading gives the same list.
        if (!p.built) { const parts = planCheck.builtOf(p.parts); p.built = parts.length === p.parts.length ? p : Object.assign({}, p, { parts }); }
        return p.built;
      }
      async function readParts(id, candidate, o) {
        if (candidate && kept && kept.bytes === candidate) return kept.p;
        const v = await datasets.version(id).catch(() => null);
        const hit = cache.get(id);
        if (!candidate && hit && v !== null && hit.v === v) { if (!hit.p.place && !o.unplaced) throw new Error(t('plancheck.err.place')); return hit.p; }
        const file = candidate ? { bytes: candidate } : await model.original(id);
        if (!file) throw new Error(t('plancheck.err.file'));
        // All of the file whatever its size, a large one in a worker (P-1429, P-1444): its place, its roofs and what belongs to what.
        const links = D.require('data/model-links');
        const place = planCheck.placementOf(candidate ? await links.headOfBytes(candidate) : await links.headOf(id));
        if (!place && !o.unplaced) throw new Error(t('plancheck.err.place'));
        const meshes = await draw.meshesOf(id, candidate ? { bytes: candidate.slice() } : { signal: o.signal, onProgress: o.onProgress });
        const handle = await datasets.ensureOpen(id);
        const engine = handle.engine;
        const r = await engine.exec('select id, typ, vaning, guid from data');
        const kinds = ((r[0] && r[0].values) || []);
        const guids = new Map(kinds.map((row) => [String(row[3] || ''), Number(row[0])]));
        const wanted = planDraft.structureParts(!!candidate);
        const got = await scan.read(file.bytes, { ...wanted, keep: wanted.keep.concat(['IFCROOF', 'IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCSLABELEMENTEDCASE', 'IFCCOVERING']), named: planCheck.RISING },
          { own: [planDraft.structureIn, !!candidate], roofs: [planCheck.roofIdsOf], ceilings: [planCheck.ceilingIdsOf], rises: [planCheck.risesOf] });
        const own = await planDraft.structureFrom(got.own, turns.pace());
        if (candidate) {
          const known = new Set(kinds.map((row) => Number(row[0])));
          for (const el of meshes.byElement.keys()) if (!known.has(el)) kinds.push([el, prettyOf(own.kindOf(el)), own.storeyOf(el), '']);
          // An instance number that is another class in the candidate (a file numbered anew) is the candidate's element.
          for (const row of kinds) { const k = own.kindOf(Number(row[0])); if (k && String(row[1] || '').replace(/^Ifc/i, '').toUpperCase() !== k) { row[1] = prettyOf(k); row[2] = own.storeyOf(Number(row[0])); } }
        }
        // Each element's storey and kind, so that the building area can be told per storey and building part (F170 c).
        const about = new Map(kinds.map((row) => [Number(row[0]), { kind: String(row[1] || ''), storey: String(row[2] || '') }]));
        const skip = new Set(kinds.filter((row) => LEFT_OUT.includes(String(row[1])) || NO_ELEMENT.test(String(row[1]))).map((row) => Number(row[0])));
        if (!candidate) for (const el of meshes.byElement.keys()) if (!about.has(Number(el))) skip.add(el);
        const { roofs, rises, ceilings } = got;
        const grounds = new Set(kinds.filter((row) => String(row[1]) === 'IfcGeographicElement').map((row) => Number(row[0])));
        const terrain = [];
        for (const row of kinds) if (String(row[1]) === 'IfcRoof') roofs.add(Number(row[0]));
        const [mx, my, mz] = photoPlans.affineOf((p) => draw.toIfc(meshes.coordination, p)).rows;
        const parts = []; const pace = turns.pace();
        for (const [el, list] of meshes.byElement) {
          if (skip.has(el) && !grounds.has(el)) continue;
          const info = about.get(el) || { kind: '', storey: '' };
          const xyz = grounds.has(el) ? terrain : [];
          if (!grounds.has(el)) parts.push({ id: el, tris: xyz, roof: roofs.has(el), ceiling: ceilings.has(el), storey: info.storey, kind: info.kind, rise: rises.has(el) ? /** @type {number} */ (rises.get(el)) : null });
          for (let k = 0; k < list.length; k += 3) {
            const b = meshes.batches[list[k]];
            if (!b || b.points) continue;
            const pos = b.positions; const index = b.index; const end = list[k + 1] + list[k + 2];
            // By the clock, also within an element of very many corners (P-1906).
            for (let i = list[k + 1]; i < end;) {
              for (const stop = Math.min(end, i + 3000); i < stop; i++) {
                const v = index[i] * 3; const x = pos[v]; const y = pos[v + 1]; const z = pos[v + 2];
                xyz.push(mx[0] * x + mx[1] * y + mx[2] * z + mx[3], my[0] * x + my[1] * y + my[2] * z + my[3], mz[0] * x + mz[1] * y + mz[2] * z + mz[3]);
              }
              if (pace.due()) await pace.rest();
            }
          }
        }
        const storeys = (handle.meta && handle.meta.model && Array.isArray(handle.meta.model.storeys)) ? handle.meta.model.storeys : [];
        const levels = storeys.map((st) => ({ name: String(st.name || ''), elevation: st.frame && Array.isArray(st.frame.origin) && Number.isFinite(Number(st.frame.origin[2])) ? Number(st.frame.origin[2]) : Number.isFinite(st.elevation) ? Number(st.elevation) : null }));
        const p = { parts, place, terrain, levels, wholes: own.wholes, guids };
        if (candidate) kept = { bytes: candidate, p }; else if (v !== null) cache.set(id, { v, p });
        return p;
      }
      /** A class as written in a file (capitals) with IFC's own letters where data/plan-check tells classes apart. */
      const PRETTY = new Map(LEFT_OUT.concat(['IfcStairFlight', 'IfcRampFlight', 'IfcCommunicationsAppliance', 'IfcDuctSegment', 'IfcDuctFitting', 'IfcAirTerminal', 'IfcFlowTerminal', 'IfcUnitaryEquipment', 'IfcBuildingElementProxy', 'IfcCurtainWall', 'IfcWallStandardCase'])
        .map((x) => [x.slice(3).toUpperCase(), x]));
      const prettyOf = (k) => PRETTY.get(k) || (k ? 'Ifc' + k[0] + k.slice(1).toLowerCase() : '');
      /** A room's area from above, of its faces as engines/ifc.spaces gives them. @param {number[]} tris */
      function floorOf(tris) {
        let a = 0;
        for (let k = 0; k + 5 < tris.length; k += 6) a += Math.abs((tris[k + 2] - tris[k]) * (tris[k + 5] - tris[k + 1]) - (tris[k + 4] - tris[k]) * (tris[k + 3] - tris[k + 1])) / 2;
        return a;
      }
      /** The areas the model says of its elements, net before gross. @param {(sql: string) => Promise<any[]>} rowsOf @returns {Promise<Map<number, {name: string, value: number}>>} */
      async function saidAreas(rowsOf) {
        const areas = new Map();
        for (const [el, name, value] of await rowsOf("select id, namn, varde from _quantities where slag = 'area' and namn in ('NetFloorArea', 'GrossFloorArea')")) {
          if (!(value > 0)) continue;
          const had = areas.get(Number(el));
          if (!had || (name === 'NetFloorArea' && had.name !== 'NetFloorArea')) areas.set(Number(el), { name, value: Number(value) });
        }
        return areas;
      }
      /**
       * Every room (IfcSpace) of a model with its area (P-1104): its NetFloorArea, else GrossFloorArea, else its shape from above. In the
       * file of a preview a room whose shape is as it was keeps the area the model says; one new or changed has its shape's.
       * @param {string} id @param {Uint8Array|null} [candidate] the preview's file
       * @returns {Promise<Map<number, {value: number, shape: number|null}>>} by the room's STEP id
       */
      async function roomAreasOf(id, candidate = null) {
        const engine = (await datasets.ensureOpen(id)).engine; const rowsOf = async (sql) => { const r = await engine.exec(sql); return (r[0] && r[0].values) || []; };
        const own = (await rowsOf("select id from data where typ = 'IfcSpace'")).map((r) => Number(r[0])); const said = await saidAreas(rowsOf);
        const file = candidate || own.some((x) => !said.has(x)) ? await model.original(id) : null;
        const shapes = async (bytes) => new Map((await ifc.spaces(bytes)).map((r) => /** @type {[number, number]} */ ([Number(r.id), floorOf(r.tris)])));
        const before = file ? await shapes(file.bytes) : new Map(); const out = new Map();
        const put = (x, shape) => { const s = said.get(x); if (s || shape !== undefined) out.set(x, { value: s ? s.value : shape, shape: shape === undefined ? null : shape }); };
        if (!candidate) { for (const x of own) put(x, before.get(x)); return out; }
        const known = new Set(own);
        for (const [x, shape] of await shapes(candidate)) { if (known.has(x) && before.has(x) && Math.abs(before.get(x) - shape) < 0.01) put(x, shape); else out.set(x, { value: shape, shape }); }
        return out;
      }
      const yes = (v) => ['true', 't', '.t.', '1'].includes(String(v === null || v === undefined ? '' : v).trim().toLowerCase());
      /**
       * The open area (öppenarea, OPA) as the model tells it (L2): the spaces on the building's storeys that the model calls
       * external, by their PredefinedType (data/plan-check.externalSpacesOf) or Pset_SpaceCommon.IsExternal (the occurrence's
       * value before its type's). Each counts with its Qto NetFloorArea, else GrossFloorArea, else its shape seen from above.
       * Which spaces are open area is the modeller's call: a balcony drawn only as a slab is not one.
       * @param {string} id @returns {Promise<{value: number, count: number, measured: number, storeys: Array<{name: string, value: number}>}|null>}
       *   null when the model has no external space on a storey
       */
      async function openAreaOf(id) {
        const engine = (await datasets.ensureOpen(id)).engine;
        const rowsOf = async (sql) => { const r = await engine.exec(sql); return (r[0] && r[0].values) || []; };
        const spaces = await rowsOf("select id, vaning from data where typ = 'IfcSpace' and vaning is not null and vaning != ''");
        if (!spaces.length) return null;
        const file = await model.original(id);
        const external = file ? (await scan.read(file.bytes, { keep: ['IFCSPACE'] }, { ids: [planCheck.externalSpacesOf] })).ids : new Set();
        const said = new Map();
        for (const [el, value, source] of await rowsOf("select id, varde, kalla from _properties where namn = 'IsExternal' and uppsattning = 'Pset_SpaceCommon'")) {
          if (!said.has(Number(el)) || source === 'objekt') said.set(Number(el), yes(value));
        }
        const open = spaces.filter(([el]) => (said.has(Number(el)) ? said.get(Number(el)) : external.has(Number(el))));
        if (!open.length) return null;
        const areas = await saidAreas(rowsOf);
        const missing = open.filter(([el]) => !areas.has(Number(el)));
        // The rooms' faces seen from above as the IFC engine gives them (engines/ifc.spaces): those not edge-on, facing one way.
        const floors = new Map();
        if (missing.length && file) {
          for (const r of await ifc.spaces(file.bytes)) {
            floors.set(Number(r.id), floorOf(r.tris));
          }
        }
        const storeys = new Map(); let total = 0; let measured = 0;
        for (const [el, storey] of open) {
          const q = areas.get(Number(el));
          const value = q ? q.value : (floors.get(Number(el)) || 0);
          if (!q) measured++;
          total += value;
          storeys.set(String(storey), (storeys.get(String(storey)) || 0) + value);
        }
        return { value: r2(total), count: open.length, measured, storeys: Array.from(storeys, ([name, value]) => ({ name, value: r2(value) })) };
      }

      /**
       * The steps of a change set as parts of their own, in the model's own coordinates (data/plan-draft), without the model's: a step
       * on a storey the model lacks, or on an element that is not drafted, is left out.
       * @param {any[]} ops the change set's operations @param {Array<{name: string, elevation?: number|null, frame?: any}>} storeys data/ifc-step's
       * @returns {Array<{tris: number[], roof: boolean, storey: string, kind: string}>}
       */
      const draftParts = (ops, storeys) => planDraft.apply({ parts: [] }, ops, storeys).parts;

      /** A plan's rows and the catalogue's entries (their symbols). @param {string} id */
      async function planOf(id) {
        const names = (await datasets.columns(id)).map((c) => c.name);
        const handle = await datasets.ensureOpen(id);
        const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ${plan.orderOf(names)}`);
        const rows = plan.fromRows(names, r[0] ? r[0].values : []);
        const cat = await catalog.load().catch(() => null);
        const facts = (handle.meta && handle.meta.plan) || {};
        return { rows, entryOf: (row) => (row.katalogreferens && cat ? cat.byId.get(String(row.katalogreferens).toLowerCase()) || null : null), regulation: planCheck.isRegulation(facts), facts };
      }
      /** The least distance between two closed rings' edges (metres), 0 where they cross, or null. */
      const edgeDistance = planCheck.edgeDistance;
      /** As edgeDistance, but 0 when either ring has a corner inside the other (they overlap). */
      const ringDistance = (a, b) => (a.some((p) => pg.inRing(p[0], p[1], b)) || b.some((p) => pg.inRing(p[0], p[1], a)) ? 0 : edgeDistance(a, b));
      /**
       * The least distance from a building's outline to the plan's boundary (inward, the building inside it) and to prickmark, in
       * metres, or null for what the plan does not have. @param {any} building planCheck.buildingOf @param {any[]} rows
       * @param {(row: any) => any} [entryOf] @returns {{boundary: number|null, prick: number|null}}
       */
      function distancesOf(building, rows, entryOf = () => null) {
        const ring = (building && building.ring) || [];
        if (ring.length < 4) return { boundary: null, prick: null };
        const areas = (rows || []).filter((r) => r.objekttyp === 'planomrade' || r.objekttyp === 'egenskap').map(planCheck.areaOf).filter(Boolean);
        const least = (list) => {
          let best = null;
          for (const a of list) for (const rings of a.polys) for (const outline of rings) {
            const d = a.row.objekttyp === 'planomrade' ? edgeDistance(ring, outline) : ringDistance(ring, outline);
            if (d !== null && (best === null || d < best)) best = d;
          }
          return best === null ? null : r2(best);
        };
        return { boundary: least(areas.filter((a) => a.row.objekttyp === 'planomrade')), prick: least(areas.filter((a) => a.row.objekttyp === 'egenskap' && pg.patternOf(a.row, entryOf(a.row)) === 'prick')) };
      }
      /**
       * The meter's numbers from a building and, with a plan, its findings and distances: the building area and the least limit
       * on it, the height over the ground and the least limit, whether it stands on prickmark, outside the plan (wholly or `partly`; `offuse` when the plan's boundary is not in the data), off kvartersmark or where the plan has no use, and the
       * distances. A status is 'ok' or 'fail' only where the plan gives a limit, else null.
       * @param {any} building @param {{findings: any[], ground: any}|null} checked @param {{boundary: number|null, prick: number|null}|null} distances
       */
      function summaryOf(building, checked, distances) {
        const find = (check) => (checked ? checked.findings.filter((f) => f.check === check) : []);
        const tightest = (list) => list.reduce((m, f) => (m === null || f.limit < m.limit || (f.limit === m.limit && f.status === 'fail') ? f : m), null);
        // The meter's height is the highest one allowed (P3: a least or exact height is the card's to tell), its status fail when
        // one fails and ok only when all were met (a building height over its limit is unknown).
        const heights = find('height').filter((f) => !f.bound || f.bound === 'max');
        const area = tightest(find('area')); const height = tightest(heights);
        const verdict = (list) => (list.some((f) => f.status === 'fail') ? 'fail' : list.every((f) => f.status === 'ok') ? 'ok' : null);
        const placed = checked ? (find('prick').length ? 'prick' : find('outside').length ? (!find('outside')[0].bounded ? 'offuse' : find('outside')[0].share > 0.99 ? 'outside' : 'partly') : find('use').some((f) => f.status === 'fail') ? 'use' : find('nouse').length ? 'nouse' : 'ok') : null;
        const ground = checked ? checked.ground.from : building.ground.from;
        const over = checked && checked.ground.from === 'terrain' && building.topAbs !== null ? r2(building.topAbs - checked.ground.height) : building.height;
        return {
          area: { value: area ? area.value : building.area, limit: area ? area.limit : null, status: area ? verdict(find('area')) : null },
          height: { value: height && height.value !== null ? height.value : over < 0 ? building.height : over, limit: height ? height.limit : null, status: height ? verdict(heights) : null, ground },
          placed, boundary: distances ? distances.boundary : null, prick: distances ? distances.prick : null,
        };
      }

      /**
       * The property boundaries of the workspace's map layers near the model (data/site-layers: the layers fetched in Inhämta), in
       * SWEREF 99 TM, with the largest accuracy their sources give, null when one does not give it; null without boundaries (P3).
       * @param {any} place the model's placement @param {any[]} list the workspace's datasets
       */
      async function parcelsOf(place, list) {
        const rings = []; const sources = []; let accuracy = 0; let told = true;
        for (const c of await siteLayers.candidatesIn(list)) {
          // The outlines of a map of plans are no property boundaries (P-715).
          if (siteLayers.themeOf(c.name) || await D.require('data/plan-maps').isPlanMap(c.id).catch(() => false)) continue;
          const layer = await siteLayers.layerOf(c.id, place).catch((err) => { D.log('plan-meter', err); return null; });
          const items = layer ? layer.items.filter((i) => i.kind !== 'building') : [];
          if (!items.length) continue;
          for (const it of items) for (const r of it.rings) rings.push(r.map((p) => place.toTM(p[0], p[1])));
          sources.push(layer.name);
          if (layer.accuracy && layer.accuracy.max !== null) accuracy = Math.max(accuracy, layer.accuracy.max); else told = false;
        }
        return rings.length ? { rings, accuracy: told ? accuracy : null, sources } : null;
      }
      /**
       * The building of a model with the draft of its change set, measured against a plan when one is given. The property
       * boundaries of the workspace (`o.list`) are read only when the plan sets a distance to them. With `o.candidate`, the file the
       * change set's preview made (`o.steps` steps), that file is measured, else the steps are done on the model's parts and `left`
       * names the tools of those only a preview counts.
       * @param {string} modelId @param {string|null} planId a detailed plan or area regulations, or null
       * @param {{ops?: any[], storeys?: any[], list?: any[], candidate?: Uint8Array|null, steps?: number}} [o] the change set's
       *   operations not yet previewed, data/ifc-step's storeys and the workspace's datasets
       */
      async function measure(modelId, planId, o = {}) {
        const base = await partsOf(modelId, o.candidate || null);
        const done = o.candidate ? { parts: base.parts, drafted: Number(o.steps) || 0, left: [] } : planDraft.apply(base, o.ops || [], o.storeys || []);
        const parts = planCheck.builtOf(done.parts);
        if (!parts.some((p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
        const { groundAt, finished } = groundsOf(base, planId);
        const building = await planCheck.buildingOf(parts, base.place, { groundAt, turn: turns.next, levels: base.levels });
        let checked = null; let distances = null;
        if (planId) {
          const { rows, entryOf, regulation, facts } = await planOf(planId);
          const parcels = o.list && planCheck.needsParcels(rows, facts) ? await parcelsOf(base.place, o.list) : null;
          checked = planCheck.check(building, rows, { entryOf, groundAt, parcels, regulation, plan: facts, finished });
          distances = distancesOf(building, rows, entryOf);
        }
        return { building, checked, distances, drafted: done.drafted, left: done.left, summary: summaryOf(building, checked, distances) };
      }

      /**
       * The ground a model's heights are measured from (utredning rule 11): the finished ground the model draws itself where it has
       * one (data/plan-check.groundOfTerrain), else the plan's terrain as its 3D view read it, else none.
       * @param {{place: any, terrain?: number[]}} base partsOf @param {string|null} planId
       * @returns {{groundAt: ((e: number, n: number) => number|null)|null, finished: boolean}}
       */
      function groundsOf(base, planId) {
        const ground = planId ? plan3d.groundOf(planId) : null;
        const existing = ground ? (e, n) => { const ll = geo.swerefToWgs84(e, n); return ground(ll[0], ll[1]); } : null;
        const own = planCheck.groundOfTerrain(base.terrain || [], base.place);
        if (!own) return { groundAt: existing, finished: false };
        return { groundAt: (e, n) => { const z = own(e, n); return z !== null ? z : existing ? existing(e, n) : null; }, finished: true };
      }
      /** The most triangles of a model drawn with its own shape in a plan's 3D view; a larger one stands as its raised footprint. */
      const MAX_SHAPE = 300000;
      /**
       * A model's elements as triangles for a plan's 3D view (P4, B-106 A5 item 26): each corner turned into the view's own metres by
       * `toLocal` (from degrees), its height above `base`, the building's lowest point in the model's heights (data/plan-check
       * buildingOf), so that it stands where the checked building stood. Null when the model has no triangles or more than MAX_SHAPE.
       * @param {string} id @param {number} base @param {(p: number[]) => number[]} toLocal @returns {Promise<Float32Array|null>}
       */
      async function shapeOf(id, base, toLocal) {
        const { parts, place } = await partsOf(id);
        const n = parts.reduce((m, p) => m + p.tris.length - (p.tris.length % 9), 0);
        if (!n || n / 9 > MAX_SHAPE) return null;
        const out = new Float32Array(n);
        let k = 0; const pace = turns.pace();
        for (const p of parts) {
          const v = p.tris; const end = v.length - (v.length % 9);
          for (let i = 0; i < end; i += 3) {
            const tm = place.toTM(v[i], v[i + 1]);
            const q = toLocal(geo.swerefToWgs84(tm[0], tm[1]));
            out[k++] = q[0]; out[k++] = q[1]; out[k++] = v[i + 2] - base;
            if (k % 3000 === 0 && pace.due()) await pace.rest();
          }
        }
        return out;
      }
      return { LEFT_OUT, WALL: planDraft.WALL, SLAB: planDraft.SLAB, MAX_SHAPE, partsOf, openAreaOf, roomAreasOf, draftParts, planOf, distancesOf, summaryOf, parcelsOf, groundsOf, measure, shapeOf };
    });
})();
