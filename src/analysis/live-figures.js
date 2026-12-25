// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two or three key figures of a model while it is drawn in (P-990): the areas of floors and walls and the volume, measured on the
 * model's parts with the steps of Ändringar done on them (data/plan-draft; a shown preview's file when there is one), and the cost and
 * the climate. Those two are the model's own: what its cost items and the climate choices give each element, kept in proportion to
 * the element's measure (a wall's side, a slab's plan, else the volume). New openings are taken off their wall or slab, and the rooms' area is the model's own (P-1104). An element added has what its type costs per measure in the
 * model; one whose type has no figure is counted in `without`, never guessed. Nothing is written, nothing is fetched. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/live-figures', ['data/datasets', 'data/model', 'data/plan-meter', 'data/plan-draft', 'platform/storage/idb', 'ai/many-steps', 'data/arc-outline', 'platform/turns'], (datasets, model, meter, draft, idb, many, arcs, turns) => {
    const FIGURES = ['floor', 'wall', 'volume', 'room', 'cost', 'climate'];
    const MOST = 3; const SETTING = 'model.live-figures';
    /** Which figures are shown, one to three, for every model. @returns {Promise<string[]>} */
    async function chosen() { const v = await idb.getSetting(SETTING, null); const list = Array.isArray(v) ? FIGURES.filter((x) => v.includes(x)).slice(0, MOST) : []; return list.length ? list : ['floor', 'wall', 'volume']; }
    /** @param {string[]} list */
    const choose = (list) => idb.setSetting(SETTING, FIGURES.filter((x) => list.includes(x)).slice(0, MOST));

    /** @type {WeakMap<number[], {plan: number, side: number, volume: number}>} */ const measured = new WeakMap();
    /**
     * One side of a part that bends, along its middle line, or 0 for one that does not (G385): its upright faces are two sides and two ends,
     * 2S + 2th, and its volume St, so that S follows from both. It bends when much of its sides looks neither along nor across it.
     * @param {number[]} tris @param {number} twice the double of the upright faces' area @param {number} volume @param {number} xx @param {number} xy @param {number} yy
     */
    function along(tris, twice, volume, xx, xy, yy) {
      const a = Math.atan2(2 * xy, xx - yy) / 2; const [c, s] = [Math.cos(a), Math.sin(a)]; let askew = 0; let low = Infinity; let high = -Infinity;
      for (let i = 0; i + 8 < tris.length; i += 9) {
        const [ux, uy, uz, vx, vy, vz] = [3, 4, 5, 6, 7, 8].map((k) => tris[i + k] - tris[i + k % 3]); low = Math.min(low, tris[i + 2], tris[i + 5], tris[i + 8]); high = Math.max(high, tris[i + 2], tris[i + 5], tris[i + 8]);
        const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const l = Math.hypot(nx, ny); if (l > 0 && Math.min(Math.abs(nx * c + ny * s), Math.abs(ny * c - nx * s)) > 0.05 * l) askew += l;
      }
      if (!(askew > 0.3 * twice)) return 0;
      const t2 = twice / 4; const under = t2 * t2 - 4 * volume * (high - low); return under > 0 ? (t2 + Math.sqrt(under)) / 2 : 0;
    }
    /** A part's area from above, one side of its main upright faces and its volume, as the engine measures them (engines/ifc). @param {number[]} tris */
    function measure(tris) {
      const had = measured.get(tris); if (had) return had;
      let plan = 0; let xx = 0; let xy = 0; let yy = 0; let volume = 0; const [ox, oy, oz] = tris;
      for (let i = 0; i + 8 < tris.length; i += 9) {
        const ax = tris[i] - ox; const ay = tris[i + 1] - oy; const az = tris[i + 2] - oz; const bx = tris[i + 3] - ox; const by = tris[i + 4] - oy; const bz = tris[i + 5] - oz; const cx = tris[i + 6] - ox; const cy = tris[i + 7] - oy; const cz = tris[i + 8] - oz;
        const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay); const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        plan += Math.abs(nz) / 4; const l = Math.hypot(nx, ny); if (l > 0) { xx += nx * nx / l; xy += nx * ny / l; yy += ny * ny / l; }
        volume += (ax * nx + ay * ny + az * nz) / 6;
      }
      const out = { plan, side: along(tris, xx + yy, Math.abs(volume), xx, xy, yy) || ((xx + yy) / 2 + Math.hypot((xx - yy) / 2, xy)) / 4, volume: Math.abs(volume) };
      measured.set(tris, out); return out;
    }
    /** What the volume of the building elements is of: a zone or an outdoor room is none of them (G747). */ const isElement = (p) => !/^Ifc(Spatial\w*|ExternalSpatial\w*)$/i.test(p.kind);
    const isWall = (p) => /^IfcWall/i.test(p.kind); const isFloor = (p) => /^IfcSlab/i.test(p.kind) && !p.roof;
    /** A part's measures with its new openings taken off (data/plan-draft: `holes`, `dug`). @param {any} p */
    function sized(p) {
      const m = measure(p.tris); if (!p.holes && !p.dug) return m;
      const by = isWall(p) ? 'side' : 'plan'; const holes = Math.min(p.holes || 0, m[by]);
      return Object.assign({}, m, { [by]: m[by] - holes, volume: Math.max(0, m.volume * (m[by] > 0 ? 1 - holes / m[by] : 1) - (p.dug || 0)) });
    }
    /** The measure an element's cost and climate go by. */
    const basis = (p) => { const m = sized(p); return isWall(p) ? m.side : /^IfcSlab/i.test(p.kind) ? m.plan : m.volume; };

    /** The types of a file: each element's type, and the types by GlobalId. @param {Uint8Array} bytes */
    async function typesOf(bytes) {
      const got = await D.ensure(['ai'], () => D.require('data/step-pick').pick(bytes, { names: ['IFCRELDEFINESBYTYPE'] }));
      const of = new Map(); const byGuid = new Map(); const refs = D.require('data/step-pick').refsOf;
      for (const [, , a] of got.records) { const type = refs(a[5])[0]; if (type === undefined) continue; for (const id of refs(a[4])) of.set(id, type); const n = got.names[type]; if (n && n[1]) byGuid.set(n[1], type); }
      return { of, byGuid };
    }
    /** @typedef {{of: Map<number, number>, missing?: string, unit: string, rest: number, name?: string, source?: string}} Shares what each element has of a figure, and what is no element's */
    /** What the first cost schedule with a sum gives each element. @param {Uint8Array} bytes @param {Map<any, any>} parts @param {any} types @returns {Promise<Shares>} */
    async function costShares(bytes, parts, types) {
      const got = await D.ensure(['ai'], () => D.require('data/model-costs').load(bytes)); const schedule = got.schedules.find((s) => s.total);
      if (!schedule) return { of: new Map(), missing: 'cost', unit: '', rest: 0 };
      const of = new Map(); let given = 0;
      for (const k of got.items.values()) {
        if (k.schedule !== schedule.id || k.rate === null || !k.total) continue;
        const ids = Array.from(new Set(k.elements.flatMap((id) => (parts.has(id) ? [id] : Array.from(types.of).filter((x) => x[1] === id).map((x) => x[0]))))).filter((id) => parts.has(id));
        const sum = ids.reduce((n, id) => n + basis(parts.get(id)), 0); if (!(sum > 0)) continue;
        for (const id of ids) of.set(id, (of.get(id) || 0) + k.total * basis(parts.get(id)) / sum);
        given += k.total;
      }
      return { of, unit: got.currency, rest: schedule.total - given, name: schedule.name };
    }
    /**
     * What the first cost schedule with a sum gives each element of a model as it is (P-1105), or null when it has none.
     * @param {string} id @returns {Promise<{of: Map<number, number>, currency: string, name: string}|null>}
     */
    async function elementCosts(id) {
      const file = await model.original(id); if (!file) return null;
      const got = await D.ensure(['ai'], () => D.require('data/model-costs').load(file.bytes)); if (!got.schedules.some((s) => s.total)) return null;
      const it = await read(id); if (!it.types) it.types = await typesOf(file.bytes);
      const shares = await costShares(file.bytes, it.parts, it.types); return shares.missing ? null : { of: shares.of, currency: shares.unit, name: shares.name || '' };
    }
    /** What the climate choices give each element, in tonnes. @param {string} id @param {Map<any, any>} parts @returns {Promise<Shares>} */
    async function climateShares(id, parts) {
      return D.ensure(['analysera'], async () => {
        const from = D.require('analysis/climate-source'); const { basis, db, missing } = await from.current(id); if (!db) return { of: new Map(), missing, unit: '', rest: 0 };
        const climate = D.require('analysis/climate'); const [choices, settled, data] = await Promise.all([climate.choices(id, basis), climate.settled(id), climate.gather(id)]);
        const declaration = D.require('analysis/climate-declaration'); const [specific, transport] = await Promise.all([declaration.specificFor(id, data.posts, basis), declaration.transportFor(id, db)]);
        const of = new Map(); let rest = 0; let any = false; const decided = await turns.through(climate.decideSteps(data, { settled }));
        const standing = D.require('data/element-standing'); const s = standing.summary(decided.left, decided.elements);
        for (const r of await turns.through(climate.computeSteps(decided.posts, { db, choices, specific, transport }))) { if (!r.gwp) continue; any = true; const v = r.gwp.total / 1000; if (parts.has(r.id)) of.set(r.id, (of.get(r.id) || 0) + v); else rest += v; }
        return any ? { of, unit: 't CO₂e', rest, source: [from.shortText(db), s.n ? D.t('standing.head', { n: D.require('ui/i18n').formatNumber(s.n) }) : ''].filter(Boolean).join('. ') } : { of, missing: 'resources', unit: '', rest };
      });
    }

    /** @type {{key: string, base: any, parts: Map<any, any>, bytes: Uint8Array|null, types: any, fresh?: any, rooms?: Map<number, {value: number}>, shares: Record<string, Promise<Shares>>}|null} */ let kept = null;
    async function read(id) {
      const key = id + ':' + String(await datasets.version(id).catch(() => null));
      if (kept && kept.key === key) return kept;
      const base = await meter.partsOf(id, null, { unplaced: true, all: true }); const file = await model.original(id);
      kept = { key, base, parts: new Map(base.parts.map((p) => [p.id, p])), bytes: file ? file.bytes : null, types: null, shares: {} };
      return kept;
    }
    /**
     * A figure shared out on the elements, with the elements as they are now. Pure. @param {Shares} shares @param {Map<any, any>} before
     * @param {any[]} now @param {(p: any) => any} typeOf @param {Map<any, any>} types @param {any[]} [fills] doors and windows added without a shape yet: each costs what one of its type does on average
     * @returns {{value: number, without: number}}
     */
    function follow(shares, before, now, typeOf, types, fills = []) {
      const by = new Map(); let value = shares.rest; let without = 0;
      for (const [id, v] of shares.of) { const type = types.get(id); if (type === undefined) continue; const x = by.get(type) || [0, 0, 0]; x[0] += v; x[1] += basis(before.get(id)); x[2]++; by.set(type, x); }
      for (const p of now) {
        const from = before.has(p.id) ? p.id : p.from; const was = before.get(from);
        // One that has got another type has what that type costs, not what it had itself.
        const type = before.has(p.id) && p !== was ? typeOf(p) : undefined;
        if (was && shares.of.has(from) && type !== undefined && types.has(from) && type !== types.get(from)) { const rate = by.get(type); if (rate && rate[1] > 0) value += basis(p) * rate[0] / rate[1]; else without++; continue; }
        if (was && shares.of.has(from)) { const b = basis(was); value += shares.of.get(from) * (p === was || !(b > 0) ? 1 : basis(p) / b); continue; }
        // An element of the model that had no figure is the estimate's to tell of; one added is told of here.
        if (before.has(p.id)) continue;
        const rate = by.get(typeOf(p)); if (rate && rate[1] > 0) value += basis(p) * rate[0] / rate[1]; else without++;
      }
      for (const p of fills) { const rate = by.get(typeOf(p)); if (rate) value += rate[0] / rate[2]; else without++; }
      return { value, without };
    }
    /** The rooms' area with the steps: those deleted, drawn by their outline or given another; `left` the steps only a preview counts. Pure. @param {Map<number, {value: number}>} rooms @param {any[]} ops @param {Map<string, number>} guids */
    function roomsAfter(rooms, ops, guids) {
      const now = new Map(Array.from(rooms, ([id, r]) => /** @type {[string, number]} */ ([String(id), r.value]))); const left = []; let done = 0; let made = 0;
      const key = (id) => { const g = guids.get(String(id)); return g === undefined ? String(id) : String(g); };
      const area = (line) => { const ring = arcs.chords(line); return Math.abs(ring.reduce((n, p, i) => { const q = ring[(i + 1) % ring.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2; };
      for (const op of ops) {
        if (op.tool === 'create_spaces') {
          if (!op.rooms || op.rooms.some((r) => !r.outline)) { left.push(op.tool); continue; }
          op.rooms.forEach((r, i) => now.set(String((op.refs || [])[i] || 'room-' + ++made), area(r.outline))); done++;
        } else if (op.tool === 'delete_elements') {
          let any = false; for (const id of op.ids || []) any = now.delete(key(id)) || any;
          if (any) done++;
        } else if (op.tool === 'edit_element' && now.has(key(op.id)) && Array.isArray(op.outline)) { now.set(key(op.id), area(op.outline)); done++; }
      }
      return { value: Array.from(now.values()).reduce((n, v) => n + v, 0), left, done };
    }

    /**
     * The figures asked for, with the steps of the change set.
     * @param {string} id the model @param {string[]} list of FIGURES @param {{ops?: any[], storeys?: any[], candidate?: Uint8Array|null}} [o]
     * @returns {Promise<{figures: Array<{id: string, value: number|null, before: number|null, unit: string, missing?: string, without?: number, name?: string}>, drafted: number, left: string[]}>}
     */
    async function of(id, list, o = {}) {
      const it = await read(id); const seen = o.candidate ? await meter.partsOf(id, o.candidate, { unplaced: true, all: true }) : null;
      const done = seen ? { parts: seen.parts, drafted: (o.ops || []).length, left: [], openings: { done: 0, left: [], fills: [] } } : draft.apply(it.base, o.ops || [], o.storeys || []);
      const { openings } = done; let drafted = done.drafted + openings.done; const left = done.left.concat(openings.left);
      const sum = (parts, pick, by) => parts.reduce((n, p) => n + (pick(p) ? sized(p)[by] : 0), 0);
      const plain = { floor: [isFloor, 'plan', 'm²'], wall: [isWall, 'side', 'm²'], volume: [isElement, 'volume', 'm³'] };
      const figures = [];
      for (const f of list) {
        if (plain[f]) { const [pick, by, unit] = plain[f]; figures.push({ id: f, value: sum(done.parts, pick, by), before: sum(it.base.parts, pick, by), unit }); continue; }
        if (f === 'room') {
          if (!it.rooms) it.rooms = await meter.roomAreasOf(id);
          const total = Array.from(it.rooms.values()).reduce((n, r) => n + r.value, 0); let value = total;
          if (o.candidate) value = Array.from((await meter.roomAreasOf(id, o.candidate)).values()).reduce((n, r) => n + r.value, 0);
          else { const got = roomsAfter(it.rooms, many.each(o.ops || []), it.base.guids); value = got.value; drafted += got.done; left.push(...got.left); }
          figures.push(it.rooms.size || value ? { id: f, value, before: total, unit: 'm²' } : { id: f, value: null, before: null, unit: '', missing: 'rooms' }); continue;
        }
        if (!it.bytes) { figures.push({ id: f, value: null, before: null, unit: '', missing: 'file' }); continue; }
        if (!it.types) it.types = await typesOf(it.bytes);
        // The choices for the materials and the database are not in the model: the figure is read anew when they change.
        if (f === 'climate') { const now = await stamp(id); if (it.stamp !== now) { delete it.shares.climate; it.stamp = now; } }
        if (!it.shares[f]) it.shares[f] = f === 'cost' ? costShares(it.bytes, it.parts, it.types) : climateShares(id, it.parts);
        const shares = await it.shares[f];
        if (shares.missing) { delete it.shares[f]; figures.push({ id: f, value: null, before: null, unit: '', missing: shares.missing }); continue; }
        if (o.candidate && (!it.fresh || it.fresh.bytes !== o.candidate)) it.fresh = { bytes: o.candidate, types: await typesOf(o.candidate) };
        const fresh = o.candidate ? it.fresh.types : null;
        const typeOf = (p) => (fresh ? fresh.of.get(p.id) : p.from !== undefined ? it.types.of.get(p.from) : typeof p.type === 'number' || /^\d+$/.test(String(p.type)) ? Number(p.type) : it.types.byGuid.get(String(p.type)));
        const got = follow(shares, it.parts, done.parts, typeOf, it.types.of, openings.fills); const total = Array.from(shares.of.values()).reduce((n, v) => n + v, shares.rest);
        figures.push({ id: f, value: got.value, before: total, unit: shares.unit, without: got.without, name: shares.name, source: shares.source });
      }
      return { figures, drafted, left };
    }
    /** What the climate figure rests on beside the model (analysis/climate-source). @param {string} id @returns {Promise<string>} */
    const stamp = (id) => D.ensure(['analysera'], () => D.require('analysis/climate-source').stamp(id));
    /** The climate read anew the next time: the choices for the materials are not in the model. */
    const forget = () => { if (kept) delete kept.shares.climate; };
    return { FIGURES, MOST, chosen, choose, measure, sized, follow, roomsAfter, elementCosts, of, stamp, forget };
  });
})();
