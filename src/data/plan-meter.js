// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building right meter (byggrättsmätaren, PLAN 25 step 8 P1 c, B-106 A5 item 23): the building of a model with the walls and
 * slabs of its change set not yet previewed, measured as the card *Pröva mot detaljplanen* measures it (data/plan-check), so that a
 * breach shows while it is drawn. The model's elements are read once per version of the dataset from the 3D view's meshes (the
 * card reads them the same way, `partsOf`); a draft wall is a box along its axis as thick and high as given (else 0.2 m and 3 m), a
 * draft slab its outline with its top at the storey (else 0.25 m thick), both in the storey's own plane. Against a detailed plan or
 * area regulations the meter gives the building area, the height and the plan's limits for them, whether the building stands on
 * prickmark or outside kvartersmark, and the least distance from the building to the plan's boundary and to prickmark; without a
 * plan (a comprehensive plan only, or none) the numbers without limits. The distances are in SWEREF 99 TM, so to the plan's
 * drawn lines, not to a surveyed boundary. Nothing is fetched: the terrain is used only when the plan's 3D view has read it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-meter', ['ui/i18n', 'data/datasets', 'data/model', 'data/plan', 'data/plan-catalog', 'data/plan-geometry', 'data/plan-check', 'data/photo-plans', 'viz/model-draw', 'viz/plan-3d', 'data/geo', 'data/mesh-model', 'data/site-layers', 'engines/ifc'],
    (i18n, datasets, model, plan, catalog, pg, planCheck, photoPlans, draw, plan3d, geo, meshModel, siteLayers, ifc) => {
      const { t } = i18n;
      /** The kinds of element that are no part of the building's body. */
      const LEFT_OUT = ['IfcSite', 'IfcSpace', 'IfcOpeningElement', 'IfcGeographicElement', 'IfcAnnotation', 'IfcGrid', 'IfcVirtualElement'];
      /** The file read for the georeference: the whole up to 64 MB, else its first 16 MB, where exporters write it. */
      const WHOLE = 64 * 1024 * 1024; const HEAD = 16 * 1024 * 1024;
      /** A draft wall's thickness and height, and a draft slab's thickness, when the step leaves them to a type (metres). */
      const WALL = { thickness: 0.2, height: 3 }; const SLAB = 0.25;
      const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
      const r2 = (v) => Math.round(v * 100) / 100;
      /** The parts of a model per dataset, kept for its version. @type {Map<string, {v: any, p: any}>} */
      const cache = new Map();

      /**
       * A model's elements as parts for data/plan-check.buildingOf, in its own coordinates, with its placement. Throws with words a
       * person can act on when the model has no file, no georeference or no elements.
       * Also the dormers and frontispieces each part belongs to (data/plan-check.risesOf), the model's own terrain (IfcGeographicElement:
       * the finished ground, utredning rule 11) and the storeys' floor levels (IfcBuildingStorey's elevation in the model's heights).
       * @param {string} id @returns {Promise<{parts: Array<{tris: number[], roof: boolean, storey: string, kind: string, rise: number|null}>, place: any, terrain: number[], levels: Array<{name: string, elevation: number|null}>}>}
       */
      async function partsOf(id) {
        const v = await datasets.version(id).catch(() => null);
        const hit = cache.get(id);
        if (hit && v !== null && hit.v === v) return hit.p;
        const file = await model.original(id);
        if (!file) throw new Error(t('plancheck.err.file'));
        const bytes = file.bytes.length > WHOLE ? file.bytes.subarray(0, HEAD) : file.bytes;
        const text = new TextDecoder('latin1').decode(bytes);
        const place = planCheck.placementOf(text);
        if (!place) throw new Error(t('plancheck.err.place'));
        const meshes = await draw.meshesOf(id);
        const handle = await datasets.ensureOpen(id);
        const engine = handle.engine;
        const r = await engine.exec('select id, typ, vaning from data');
        const kinds = ((r[0] && r[0].values) || []);
        // Each element's storey and kind, so that the building area can be told per storey and building part (F170 c).
        const about = new Map(kinds.map((row) => [Number(row[0]), { kind: String(row[1] || ''), storey: String(row[2] || '') }]));
        const skip = new Set(kinds.filter((row) => LEFT_OUT.includes(String(row[1]))).map((row) => Number(row[0])));
        const roofs = planCheck.roofIdsOf(text);
        const rises = planCheck.risesOf(text);
        const grounds = new Set(kinds.filter((row) => String(row[1]) === 'IfcGeographicElement').map((row) => Number(row[0])));
        const terrain = [];
        for (const row of kinds) if (String(row[1]) === 'IfcRoof') roofs.add(Number(row[0]));
        const toModel = photoPlans.affineOf((p) => draw.toIfc(meshes.coordination, p));
        const parts = [];
        let n = 0;
        for (const [el, list] of meshes.byElement) {
          if (skip.has(el) && !grounds.has(el)) continue;
          const info = about.get(el) || { kind: '', storey: '' };
          const xyz = grounds.has(el) ? terrain : [];
          if (!grounds.has(el)) parts.push({ tris: xyz, roof: roofs.has(el), storey: info.storey, kind: info.kind, rise: rises.has(el) ? /** @type {number} */ (rises.get(el)) : null });
          for (let k = 0; k < list.length; k += 3) {
            const b = meshes.batches[list[k]];
            if (!b || b.points) continue;
            const pos = b.positions; const index = b.index;
            for (let i = list[k + 1]; i < list[k + 1] + list[k + 2]; i++) {
              const q = toModel(pos[index[i] * 3], pos[index[i] * 3 + 1], pos[index[i] * 3 + 2]);
              xyz.push(q[0], q[1], q[2]);
            }
            if (++n % 200 === 0) await turn();
          }
        }
        const storeys = (handle.meta && handle.meta.model && Array.isArray(handle.meta.model.storeys)) ? handle.meta.model.storeys : [];
        const levels = storeys.map((st) => ({ name: String(st.name || ''), elevation: st.frame && Array.isArray(st.frame.origin) && Number.isFinite(Number(st.frame.origin[2])) ? Number(st.frame.origin[2]) : Number.isFinite(st.elevation) ? Number(st.elevation) : null }));
        const p = { parts, place, terrain, levels };
        if (v !== null) cache.set(id, { v, p });
        return p;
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
        const external = file ? planCheck.externalSpacesOf(new TextDecoder('latin1').decode(file.bytes.length > WHOLE ? file.bytes.subarray(0, HEAD) : file.bytes)) : new Set();
        const said = new Map();
        for (const [el, value, source] of await rowsOf("select id, varde, kalla from _properties where namn = 'IsExternal' and uppsattning = 'Pset_SpaceCommon'")) {
          if (!said.has(Number(el)) || source === 'objekt') said.set(Number(el), yes(value));
        }
        const open = spaces.filter(([el]) => (said.has(Number(el)) ? said.get(Number(el)) : external.has(Number(el))));
        if (!open.length) return null;
        const areas = new Map();
        for (const [el, name, value] of await rowsOf("select id, namn, varde from _quantities where slag = 'area' and namn in ('NetFloorArea', 'GrossFloorArea')")) {
          if (!(value > 0)) continue;
          const had = areas.get(Number(el));
          if (!had || (name === 'NetFloorArea' && had.name !== 'NetFloorArea')) areas.set(Number(el), { name, value: Number(value) });
        }
        const missing = open.filter(([el]) => !areas.has(Number(el)));
        // The rooms' faces seen from above as web-ifc gives them (engines/ifc.spaces): those not edge-on, facing one way.
        const floors = new Map();
        if (missing.length && file) {
          for (const r of await ifc.spaces(file.bytes)) {
            let a = 0;
            for (let k = 0; k + 5 < r.tris.length; k += 6) a += Math.abs((r.tris[k + 2] - r.tris[k]) * (r.tris[k + 5] - r.tris[k + 1]) - (r.tris[k + 4] - r.tris[k]) * (r.tris[k + 3] - r.tris[k + 1])) / 2;
            floors.set(Number(r.id), a);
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

      /** A point of a storey's plane in the model's own coordinates. @param {{origin: number[], angle: number}} f @param {number[]} q @param {number} z */
      const toWorld = (f, q, z) => { const c = Math.cos(f.angle); const s = Math.sin(f.angle); return [f.origin[0] + c * q[0] - s * q[1], f.origin[1] + s * q[0] + c * q[1], f.origin[2] + z]; };
      /** A storey's plane as data/ifc-step gives it. */
      const frameOf = (st) => (st && st.frame && Array.isArray(st.frame.origin) ? { origin: st.frame.origin.map(Number), angle: Number(st.frame.angle) || 0 } : { origin: [0, 0, Number(st && st.elevation) || 0], angle: 0 });
      /** A closed prism's triangles: a ring of the plane (counter-clockwise or not) from z0 to z1. @param {number[][]} ring @param {any} f */
      function prism(ring, f, z0, z1) {
        const out = [];
        const idx = meshModel.triangulate([ring.map((q) => [q[0], q[1], 0])]);
        const lo = ring.map((q) => toWorld(f, q, z0)); const hi = ring.map((q) => toWorld(f, q, z1));
        for (let i = 0; i + 2 < idx.length; i += 3) for (const set of [lo, hi]) for (const k of [idx[i], idx[i + 1], idx[i + 2]]) out.push(...set[k]);
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length;
          out.push(...lo[i], ...lo[j], ...hi[j], ...lo[i], ...hi[j], ...hi[i]);
        }
        return out;
      }
      /**
       * The walls and slabs of a change set as parts, in the model's own coordinates: create_wall and create_slab steps whose points
       * are given, on their storey (else the lowest). A step on a storey the model lacks is left out.
       * @param {any[]} ops the change set's operations @param {Array<{name: string, elevation?: number|null, frame?: any}>} storeys data/ifc-step's
       * @returns {Array<{tris: number[], roof: boolean, storey: string, kind: string}>}
       */
      function draftParts(ops, storeys) {
        const list = (storeys || []).filter((x) => x && x.name);
        const lowest = list.slice().sort((a, b) => frameOf(a).origin[2] - frameOf(b).origin[2])[0];
        const out = [];
        for (const op of ops || []) {
          const wall = op && op.tool === 'create_wall' && Array.isArray(op.start) && Array.isArray(op.end);
          const slab = op && op.tool === 'create_slab' && Array.isArray(op.outline) && op.outline.length >= 3;
          if (!wall && !slab) continue;
          const st = op.storey ? list.find((x) => x.name === op.storey) : lowest;
          if (!st) continue;
          const f = frameOf(st);
          if (wall) {
            const a = op.start.map(Number); const b = op.end.map(Number);
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (!(l > 1e-6)) continue;
            const w = (Number(op.thickness) > 0 ? Number(op.thickness) : WALL.thickness) / 2;
            const n = [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w];
            const ring = [[a[0] + n[0], a[1] + n[1]], [a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]]];
            out.push({ tris: prism(ring, f, 0, Number(op.height) > 0 ? Number(op.height) : WALL.height), roof: false, storey: st.name, kind: 'IfcWall' });
          } else {
            const th = Number(op.thickness) > 0 ? Number(op.thickness) : SLAB;
            out.push({ tris: prism(op.outline.map((q) => [Number(q[0]), Number(q[1])]), f, -th, 0), roof: false, storey: st.name, kind: 'IfcSlab' });
          }
        }
        return out;
      }

      /** A plan's rows and the catalogue's entries (their symbols). @param {string} id */
      async function planOf(id) {
        const names = (await datasets.columns(id)).map((c) => c.name);
        const handle = await datasets.ensureOpen(id);
        const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ordning, rowid`);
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
       * on it, the height over the ground and the least limit, whether it stands on prickmark or off kvartersmark, and the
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
        const placed = checked ? (find('prick').length ? 'prick' : find('outside').length ? 'outside' : find('use').some((f) => f.status === 'fail') ? 'use' : 'ok') : null;
        const ground = checked ? checked.ground.from : building.ground.from;
        const over = checked && checked.ground.from === 'terrain' && building.topAbs !== null ? r2(building.topAbs - checked.ground.height) : building.height;
        return {
          area: { value: area ? area.value : building.area, limit: area ? area.limit : null, status: area ? (find('area').some((f) => f.status === 'fail') ? 'fail' : 'ok') : null },
          height: { value: height ? height.value : over, limit: height ? height.limit : null, status: height ? verdict(heights) : null, ground },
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
          if (siteLayers.themeOf(c.name)) continue;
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
       * boundaries of the workspace (`o.list`) are read only when the plan sets a distance to them.
       * @param {string} modelId @param {string|null} planId a detailed plan or area regulations, or null
       * @param {{ops?: any[], storeys?: any[], list?: any[]}} [o] the change set's operations not yet previewed, data/ifc-step's
       *   storeys and the workspace's datasets
       */
      async function measure(modelId, planId, o = {}) {
        const base = await partsOf(modelId);
        const extra = draftParts(o.ops || [], o.storeys || []);
        const parts = base.parts.concat(extra);
        if (!parts.some((p) => p.tris.length)) throw new Error(t('plancheck.err.empty'));
        const { groundAt, finished } = groundsOf(base, planId);
        const building = await planCheck.buildingOf(parts, base.place, { groundAt, turn, levels: base.levels });
        let checked = null; let distances = null;
        if (planId) {
          const { rows, entryOf, regulation, facts } = await planOf(planId);
          const parcels = o.list && planCheck.needsParcels(rows, facts) ? await parcelsOf(base.place, o.list) : null;
          checked = planCheck.check(building, rows, { entryOf, groundAt, parcels, regulation, plan: facts, finished });
          distances = distancesOf(building, rows, entryOf);
        }
        return { building, checked, distances, drafted: extra.length, summary: summaryOf(building, checked, distances) };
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
        let k = 0;
        for (const p of parts) {
          const v = p.tris; const end = v.length - (v.length % 9);
          for (let i = 0; i < end; i += 3) {
            const tm = place.toTM(v[i], v[i + 1]);
            const q = toLocal(geo.swerefToWgs84(tm[0], tm[1]));
            out[k++] = q[0]; out[k++] = q[1]; out[k++] = v[i + 2] - base;
            if (k % 30000 === 0) await turn();
          }
        }
        return out;
      }
      return { LEFT_OUT, WALL, SLAB, MAX_SHAPE, partsOf, openAreaOf, draftParts, planOf, distancesOf, summaryOf, parcelsOf, groundsOf, measure, shapeOf };
    });
})();
