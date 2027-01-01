// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rooms of a model tried (P-236): a room without a number or with another room's, one whose floor area is zero, one without a
 * stated floor area, one on no storey, and one whose net area or volume is above its gross. Read from the tables of the model's
 * dataset, without Python and without geometry; the answer has the form of model health (analysis/model-health), so the same list
 * shows both. A number is IfcSpace.Name and is unique within its building, as the card Grunduppgifter counts it. A room for a storey's
 * gross area (PredefinedType GFA) holds the others and needs no number of its own; a room outside the building may lie on the site.
 * The areas and volumes compared are the pairs of Qto_SpaceBaseQuantities and Pset_SpaceCommon's planned areas.
 *
 * R07 (P-813) holds the room programme against the drawing: NetPlannedArea against the net floor area, or GrossPlannedArea against the
 * gross when only that is planned, with the difference the person lets pass; R08 finds the rooms smaller than an area the person
 * types. Neither has a limit of the app's own. A room without a stated area is measured on its form, seen from above.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/room-checks', ['data/datasets', 'analysis/schedule', 'analysis/model-health', 'ui/i18n', 'data/model', 'engines/ifc-said', 'analysis/areas'], (datasets, schedule, health, i18n, model, ifc, areas) => {
    const CHECKS = [
      { id: 'R01', severity: 'major' }, { id: 'R02', severity: 'major' }, { id: 'R03', severity: 'major' },
      { id: 'R04', severity: 'minor' }, { id: 'R05', severity: 'major' }, { id: 'R06', severity: 'major' },
      { id: 'R07', severity: 'minor' }, { id: 'R08', severity: 'minor' },
    ];
    const EXAMPLES = 20;
    /** The names a room's floor area goes by (analysis/areas), and the pairs of net and gross, each with its unit. */
    const FLOOR = ['NetFloorArea', 'GrossFloorArea', 'FloorArea', 'Area', 'NetArea'];
    const PAIRS = [['NetFloorArea', 'GrossFloorArea', 'm²'], ['NetWallArea', 'GrossWallArea', 'm²'], ['NetCeilingArea', 'GrossCeilingArea', 'm²'], ['NetVolume', 'GrossVolume', 'm³'], ['NetPlannedArea', 'GrossPlannedArea', 'm²']];
    /** Net above gross by more than rounding: a tenth of a per cent and 0.01. @param {number} net @param {number} gross */
    const above = (net, gross) => net > gross * 1.001 + 0.01;
    /** An area differs from what is planned by more than a sum rounded to a tenth of a square metre does. */
    const ROUNDED = 0.05;
    /** Square metres of a planned area, a property in the file's own unit (the quantities are in SI already). */
    const SQUARE = { 'mm²': 1e-6, 'cm²': 1e-4, 'dm²': 1e-2, 'square foot': 0.09290304, 'square inch': 0.00064516 };
    const metres = (v, unit) => v * (SQUARE[String(unit || '')] || 1);
    const valueOf = (r, names) => { for (const k of names) for (const v of r.values) if (v[k] > 0) return v[k]; return null; };
    /** The areas of a room that R07 and R08 read: the drawn net and gross, the net from the form when the file states none. @param {any} r */
    const drawn = (r) => ({ net: valueOf(r, ['NetFloorArea', 'FloorArea', 'Area', 'NetArea']) || r.shape || valueOf(r, ['GrossFloorArea']), gross: valueOf(r, ['GrossFloorArea']) || r.shape || null });
    /** What is planned for a room and what is drawn of it, null for a room without either. @param {any} r @returns {{planned: number, area: number, gross: boolean}|null} */
    function programme(r) {
      const net = valueOf(r, ['NetPlannedArea']); const gross = net ? null : valueOf(r, ['GrossPlannedArea']); const area = drawn(r)[net ? 'net' : 'gross'];
      return r.kind !== 'GFA' && (net || gross) && area ? { planned: net || gross || 0, area, gross: !net } : null;
    }
    /** The person's limits as numbers. @param {any} o @returns {{differ: number, least: number, only: string}} */
    const limitsOf = (o) => ({ differ: Math.max(0, Number(o && o.differ) || 0), least: Math.max(0, Number(o && o.least) || 0), only: String((o && o.only) || '').trim().toLowerCase() });
    const refOf = (v) => (v && v.r !== undefined ? Number(v.r) : null);
    const enumOf = (v) => (v && v.e !== undefined ? String(v.e).toUpperCase() : '');

    /**
     * The checks of rooms as read. @param {Array<{id: number, guid: string, number: string, name: string, storey: string|null, building: number|null,
     *   kind: string, form: boolean, shape?: number, values: Record<string, number>[]}>} rooms `values`: the areas and volumes by name, one per set;
     *   `shape`: the floor area of the form, where the file states none
     * @param {{differ?: number, least?: number, only?: string}} [options] differ: per cent that a drawn area may differ from the planned;
     *   least: the smallest area in m², 0 for none; only: a part of the names of the rooms that has it, '' for every room
     * @returns {{parts: number, checks: Record<string, any>}} as the worker of model health answers
     */
    function check(rooms, options = {}) {
      const limits = limitsOf(options);
      const checks = Object.fromEntries(CHECKS.map((c) => [c.id, { count: 0, examples: [], ids: [], found: [] }]));
      const put = (id, r, more) => {
        const c = checks[id]; c.count++; c.ids.push(r.id);
        c.found.push(Object.assign({ id: r.id, guid: r.guid, typ: 'IfcSpace', namn: [r.number, r.name].filter(Boolean).join(' ') }, more));
        if (c.examples.length < EXAMPLES) c.examples.push(c.found[c.found.length - 1]);
      };
      const seen = new Map();
      for (const r of rooms) {
        if (r.kind !== 'GFA') {
          if (!r.number) put('R01', r);
          else { const key = `${r.building === null ? '' : r.building}|${r.number.toLowerCase()}`; const l = seen.get(key); if (l) l.push(r); else seen.set(key, [r]); }
        }
        const floors = r.values.flatMap((v) => FLOOR.filter((k) => v[k] !== undefined).map((k) => v[k]));
        if (floors.some((v) => v <= 0)) put('R03', r);
        else if (!floors.length) put(r.form ? 'R04' : 'R03', r, r.form ? {} : { detail: 'form' });
        if (r.storey === null && r.kind !== 'EXTERNAL') put('R05', r);
        const worst = r.values.flatMap((v) => PAIRS.filter(([net, gross]) => v[net] !== undefined && v[gross] !== undefined && above(v[net], v[gross]))
          .map(([net, gross, unit]) => ({ name: net, net: v[net], gross: v[gross], unit })))[0];
        if (worst) put('R06', r, worst);
        const p = programme(r);
        if (p && Math.abs(p.area - p.planned) > Math.max(ROUNDED, (p.planned * limits.differ) / 100)) put('R07', r, p);
        const area = r.kind === 'GFA' || r.kind === 'EXTERNAL' ? null : drawn(r).net;
        if (limits.least && area && area < limits.least - 0.005 && `${r.number} ${r.name}`.toLowerCase().includes(limits.only)) put('R08', r, { area, least: limits.least });
      }
      for (const list of seen.values()) if (list.length > 1) for (const r of list) put('R02', r, { others: list.length - 1 });
      if (checks.R04.count) checks.R04.level = 'info';
      return { parts: rooms.length, checks };
    }

    /** The rooms of a model dataset. @param {string} id @returns {Promise<any[]>} */
    async function roomsOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const rooms = new Map((await all("select id, guid, namn, vaning from data where typ = 'IfcSpace' order by id")).map((r) => [Number(r[0]),
        { id: Number(r[0]), guid: String(r[1] || ''), number: String(r[2] || '').trim(), name: '', storey: r[3] === null || r[3] === undefined ? null : String(r[3]), building: /** @type {number|null} */ (null), kind: '', form: false, values: /** @type {any[]} */ ([]) }]));
      if (!rooms.size) return [];
      const parent = new Map(); const buildings = new Set();
      for (const r of await all("select id, upper(typ), attribut from _entities where upper(typ) in ('IFCSPACE', 'IFCBUILDING', 'IFCRELAGGREGATES')")) {
        const eid = Number(r[0]);
        if (r[1] === 'IFCBUILDING') { buildings.add(eid); continue; }
        const a = schedule.argsOf(String(r[2] || ''));
        if (r[1] === 'IFCRELAGGREGATES') { for (const x of Array.isArray(a[5]) ? a[5] : []) if (!parent.has(refOf(x))) parent.set(refOf(x), refOf(a[4])); continue; }
        const room = rooms.get(eid);
        // IFC2X3 has InteriorOrExteriorSpace where the later schemas have PredefinedType.
        if (room) { room.form = refOf(a[6]) !== null; room.name = typeof a[7] === 'string' ? a[7].trim() : ''; room.kind = enumOf(a[9]).startsWith('EXTERNAL') ? 'EXTERNAL' : enumOf(a[9]); }
      }
      for (const room of rooms.values()) {
        let at = parent.get(room.id);
        for (let i = 0; i < 32 && at !== undefined && at !== null && !buildings.has(at); i++) at = parent.get(at);
        room.building = at !== undefined && at !== null && buildings.has(at) ? at : null;
      }
      const sets = new Map();
      const value = (rid, set, name, v) => {
        const room = rooms.get(Number(rid));
        if (!room || v === null || v === undefined || !Number.isFinite(Number(v))) return;
        const key = rid + '|' + set; let s = sets.get(key);
        if (!s) { s = {}; sets.set(key, s); room.values.push(s); }
        s[String(name)] = Number(v);
      };
      const names = PAIRS.flatMap((p) => p.slice(0, 2)).concat(FLOOR).map((n) => `'${n}'`).join(', ');
      for (const r of await all(`select q.id, q.uppsattning, q.namn, q.varde from _quantities q join data d on d.id = q.id where d.typ = 'IfcSpace' and q.namn in (${names})`)) value(r[0], r[1], r[2], r[3]);
      for (const r of await all("select p.id, p.uppsattning, p.namn, p.tal, p.enhet from _properties p join data d on d.id = p.id where d.typ = 'IfcSpace' and p.uppsattning = 'Pset_SpaceCommon' and p.namn in ('NetPlannedArea', 'GrossPlannedArea')")) value(r[0], r[1], r[2], r[3] === null ? null : metres(Number(r[3]), r[4]));
      return Array.from(rooms.values());
    }

    /**
     * The floor areas of the forms of the rooms that state none, where R07 or R08 asks for them. @param {string} id @param {any[]} rooms @param {{least: number}} limits
     */
    async function measure(id, rooms, limits) {
      const asked = rooms.filter((r) => r.form && !valueOf(r, FLOOR) && (limits.least || valueOf(r, ['NetPlannedArea', 'GrossPlannedArea'])));
      const file = asked.length ? await model.original(id) : null;
      if (!file) return;
      const byId = new Map(asked.map((r) => [r.id, r]));
      for (const s of await ifc.spaces(file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes))) { const r = byId.get(Number(s.id)); if (r) r.shape = Math.round(areas.planArea(s.tris) * 100) / 100; }
    }

    /**
     * Try a model dataset's rooms. @param {string} datasetId @param {{differ?: number, least?: number, only?: string}} [options] as `check`
     * @returns {Promise<any>} as model health's `run`, with `planned`: how many rooms have a planned area and a drawn one; a model
     *   without rooms has every check unread, and R07 without a planned area and R08 without a least one are `off`
     */
    async function run(datasetId, options = {}) {
      const ds = await datasets.get(datasetId);
      const t0 = performance.now();
      const rooms = await roomsOf(datasetId);
      await measure(datasetId, rooms, limitsOf(options));
      const raw = check(rooms, options); const planned = rooms.filter(programme).length;
      const out = health.resultOf(raw, { datasetId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
      if (!raw.parts) for (const c of out.checks) c.status = 'unread';
      else for (const c of out.checks) if ((c.id === 'R07' && !planned) || (c.id === 'R08' && !limitsOf(options).least)) c.status = 'off';
      return Object.assign(out, { planned });
    }

    /** What a check found in a room, in words. @param {{id: string}} c @param {any} x @returns {string} */
    function detailOf(c, x) {
      const n = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
      if (c.id === 'R02' && x.others) return i18n.t('roomcheck.R02.others', { n: x.others });
      if (c.id === 'R03' && x.detail === 'form') return i18n.t('roomcheck.R03.form');
      if (c.id === 'R06' && x.name) return i18n.t('roomcheck.R06.found', { name: x.name, net: n(x.net), gross: n(x.gross), unit: x.unit });
      if (c.id === 'R07' && x.planned) return i18n.t(`roomcheck.R07.${x.area < x.planned ? 'short' : 'over'}`, { area: n(x.area), planned: n(x.planned), differ: n(Math.abs(x.area - x.planned)) });
      if (c.id === 'R08' && x.least) return i18n.t('roomcheck.R08.found', { area: n(x.area), least: n(x.least) });
      return '';
    }
    return { CHECKS, check, roomsOf, run, detailOf };
  });
})();
