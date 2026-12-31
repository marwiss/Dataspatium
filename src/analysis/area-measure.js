// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's areas measured on its geometry (P-386; Areor in Analysera, Mätt ur geometrin): the gross area (BTA) of what can be
 * counted, the usable area (BRA), the dwelling and side areas (BOA, BIA) and other categories, and the temperature-controlled area
 * (Atemp), storey by storey, from the rooms' and walls' bodies in analysis/area-core. analysis/areas still says what the model itself
 * states; this says what its geometry measures, and it is an estimate.
 *
 * Sources, read 2026-12-23:
 * - BFS 2026:9 (decided 2026-08-25, in force 2026-10-01) 1 kap. 5 §: Atemp is the area of all storeys, attics and basements of
 *   temperature-controlled spaces meant to be heated to more than 10 °C, bounded by the envelope's inside.
 * - Boverket's Konsekvensutredning BFS 2026:9 (August 2026), 5.2.3: inner walls, openings for stairs, shafts and the like still
 *   count, and no difference is made between a garage and other surfaces; BBR 29 (BFS 2011:6 as of BFS 2020:4) 9:12 left out a garage.
 * - SS 21054:2020 for BTA, BRA, BOA and BIA: a licensed standard, whose measures are used and whose text is not repeated
 *   (underlag/matbegrepp). What the app does not judge: whether a room can be reached, dwellings below ground (6.00 m from a wall
 *   where the floor is level with the ground), fully glazed balconies, and glazing measured to its frame.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/area-measure', ['data/datasets', 'data/model', 'engines/ifc-said', 'analysis/areas', 'analysis/area-core', 'analysis/schedule', 'data/ruleset-choice', 'data/rulesets', 'data/element-standing'], (datasets, model, ifc, areas, core, schedule, choice, rulesets, standing) => {
    const WALLS = ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE', 'IFCCURTAINWALL', 'IFCCOLUMN', 'IFCCOLUMNSTANDARDCASE'];
    /** What a glass façade or a wall of elements is made of: read as wall only when it is a part of one. */
    const PARTS = ['IFCPLATE', 'IFCPLATESTANDARDCASE', 'IFCMEMBER', 'IFCMEMBERSTANDARDCASE', 'IFCBUILDINGELEMENTPART', 'IFCBUILDINGELEMENTPROXY'];
    /** And of a wall built up in parts alone (P-2643): its finishes and lintels. */
    const FACED = ['IFCCOVERING', 'IFCBEAM'];
    /** What § 3 of Germany's WoFlV leaves out beside walls and stairs, or needs to be told by (analysis/living-area). */
    const POSTS = ['IFCCOLUMN', 'IFCCOLUMNSTANDARDCASE', 'IFCCHIMNEY'];
    const DOORS = ['IFCDOOR', 'IFCDOORSTANDARDCASE'];
    const SLABS = ['IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCSLABELEMENTEDCASE'];
    const STAIRS = ['IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT', 'IFCTRANSPORTELEMENT'];
    /** The heating a room is meant for: IFC's own properties for the lowest temperature, the winter's first. */
    const TEMPERATURE = ['TemperatureWinterMin', 'SpaceTemperatureWinterMin', 'TemperatureMin', 'SpaceTemperatureMin', 'SpaceTemperature', 'TemperatureSetPoint'];
    /** More than this many degrees Celsius makes a space temperature-controlled (BFS 2026:9 1 kap. 5 §). */
    const WARM = rulesets.valuesOf('se-energy-bfs2026').warm;
    /** Rooms that are never assumed to be heated: a garage counts only when the model gives its temperature. */
    const COLD = /garage|garasje|carport|kall(förråd|vind|källare)|kalt(raum|dach|keller)|unbeheizt|(^|[^a-zåäö])(cold|unheated|ouppvärm)/i;
    const BEDROOM = /sovrum|bedroom|(schlaf|kinder)zimmer/i;
    const DWELLING = /(^|[^a-zåäö])(sovrum|kök|vardagsrum|allrum|matplats|badrum|dusch|bad|wc|toalett|hall|entré|klädkammare|klk|kapprum|bedroom|kitchen|living ?room|bathroom|toilet|dining ?room|wardrobe|hallway|(wohn|schlaf|kinder|gäste|ess|bade)zimmer|(wohn)?küche|flur|diele|ankleide)([^a-zåäöüß]|$)/i;
    const SIDE = /garage|garasje|pannrum|soprum|cykelrum|boiler room|heiz(ungs)?raum|müllraum|fahrrad(raum|keller)/i;
    const UNIT = /lägenhet|lgh|bostad|bruksenhet|lokal|enhet|wohnung|einheit|apartment|dwelling|flat|unit/i;
    const r1 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);

    /** Degrees Celsius of a value that may be in kelvin; null for none. @param {any} number @param {any} text @returns {number|null} */
    function celsius(number, text) {
      const m = number === null || number === undefined || number === '' ? /-?\d+(?:[.,]\d+)?/.exec(String(text === null || text === undefined ? '' : text)) : null;
      const v = m ? Number(m[0].replace(',', '.')) : number === null || number === undefined || number === '' ? NaN : Number(number);
      if (!Number.isFinite(v)) return null;
      return v > 200 ? Math.round((v - 273.15) * 100) / 100 : v;
    }

    /**
     * What is assumed of the rooms that do not say it themselves: the category from the room's name (only in a model with a bedroom,
     * which makes it a dwelling) and the heating.
     * @param {Array<any>} rooms analysis/areas' rooms, each with `temperature` @param {'warm'|'none'} assume rooms without a temperature
     * @returns {Array<{id: number, use: string, useFrom: string, warm: boolean, warmFrom: 'temperature'|'assumed'|'none', unit: string}>}
     */
    function judge(rooms, assume) {
      const dwelling = rooms.some((r) => !r.external && BEDROOM.test(`${r.name} ${r.longName}`));
      return rooms.map((r) => {
        const words = `${r.name} ${r.longName}`;
        let use = r.category === 'OPA' || r.category === 'BRA' || String(r.category).startsWith('BRA-') ? '' : r.category; let useFrom = use ? r.categoryFrom : '';
        if (!use && dwelling) { use = SIDE.test(words) ? 'BIA' : DWELLING.test(words) ? 'BOA' : ''; if (use) useFrom = 'name'; }
        const given = typeof r.temperature === 'number';
        const cold = COLD.test(words) || r.kind === 'PARKING';
        const zone = (r.zones || []).find((z) => z.names.some((n) => UNIT.test(n)));
        return { id: r.id, use, useFrom, warm: given ? r.temperature > WARM : assume === 'warm' && !cold, warmFrom: given ? 'temperature' : assume === 'warm' && !cold ? 'assumed' : 'none', unit: zone ? String(zone.id) : '', unitName: zone ? zone.names.filter(Boolean).join(' ') : '' };
      });
    }

    /** The core in a worker of its own, which ends with the answer. @param {any} input @param {ArrayBuffer[]} transfer @returns {Promise<any>} */
    function compute(input, transfer) {
      const source = `${core.source}\nself.onmessage = function (ev) { var r; try { r = { ok: true, result: dataspatiumAreaCore(ev.data) }; } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; } self.postMessage(r); };`;
      const worker = D.workers.create({ namespace: 'area-measure', source, name: 'area-measure', net: 'none' });
      return new Promise((resolve, reject) => {
        worker.onmessage = (ev) => { const m = ev.data || {}; if (m.ok === undefined) return; worker.terminate(); if (m.ok) resolve(m.result); else reject(new Error(m.error)); };
        worker.onerror = (ev) => { worker.terminate(); reject(new Error(String((ev && ev.message) || 'worker'))); };
        worker.postMessage(input, transfer);
      });
    }

    /**
     * Measure a model's areas.
     * @param {string} id the model dataset @param {{assume?: 'warm'|'none', gross?: boolean, living?: boolean}} [options] whether a room that gives no temperature is heated (a garage never is),
     *   and whether the gross area without a rule of height is measured too (analysis/area-core `gross`); `living`: each room's floor by its clear height,
     *   the rooms outside too (balconies), which are in no storey's sums (analysis/living-area)
     * @returns {Promise<{storeys: any[], rooms: any[], empty: string[], categories: string[], warm: number, bta: number|null, assumedWarm: number, unheated: number, assumedUse: number, withoutUse: number,
     *   withoutShape: number, below: string[], cell: number}>} `storeys` as analysis/area-core gives them; `rooms` with what is measured and
     *   assumed; `below`: storeys under the zero level that have BOA; `cell`: the coarsest grid in metres
     */
    async function measure(id, options = {}) {
      const assume = options.assume === 'none' ? 'none' : 'warm';
      const got = await areas.areasOf(id);
      const inner = got.rooms.filter((r) => r.kind !== 'GFA' && (options.living || !r.external));
      const { engine } = await datasets.ensureOpen(id);
      const list = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const names = TEMPERATURE.map((n) => `'${n}'`).join(',');
      const temps = new Map();
      for (const [eid, name, value, number] of await list(`select id, namn, varde, tal from _properties where namn in (${names}) and uppsattning like 'Pset_Space%'`)) {
        const c = celsius(number, value); const rank = TEMPERATURE.indexOf(String(name)); const had = temps.get(Number(eid));
        if (c !== null && (!had || rank < had.rank)) temps.set(Number(eid), { c, rank });
      }
      const external = new Map();
      for (const [eid, value] of await list("select id, varde from _properties where namn = 'IsExternal' and uppsattning like 'Pset%Common' order by coalesce(kalla, '') = 'objekt'")) external.set(Number(eid), /^(true|t|1|sant|ja|\.t\.)$/i.test(String(value)));
      // A wall may have its shape in its parts alone (IfcRelAggregates): part → the wall.
      const owners = new Set((await list(`select id from _entities where upper(typ) in (${WALLS.map((c) => `'${c}'`).join(',')})`)).map((r) => Number(r[0])));
      const wallOf = new Map(); const refOf = (v) => (v && v.r !== undefined ? Number(v.r) : null);
      for (const [text] of await list("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) {
        const a = schedule.argsOf(String(text || '')); const owner = refOf(a[4]);
        if (owner !== null && owners.has(owner)) for (const x of Array.isArray(a[5]) ? a[5] : []) wallOf.set(refOf(x), owner);
      }
      const outsideOf = (eid) => (external.has(eid) ? external.get(eid) : external.has(wallOf.get(eid)) ? external.get(wallOf.get(eid)) : null);
      const rooms = inner.map((r) => Object.assign({}, r, { temperature: temps.has(r.id) ? temps.get(r.id).c : null }));
      const judged = new Map(judge(rooms, assume).map((j) => [j.id, j]));
      const none = { empty: [], storeys: [], rooms: [], categories: [], warm: 0, bta: null, assumedWarm: 0, unheated: 0, assumedUse: 0, withoutUse: 0, withoutShape: 0, below: [], cell: 0, gone: 0 };
      const original = rooms.length ? await model.original(id) : null;
      if (!original) return none;
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const down = await standing.among(list, standing.GONE); let gone = 0;
      // A wall that is to be demolished, or is temporary, bounds nothing in the finished building (P-2484).
      const bodies = (await ifc.bodies(bytes, ['IFCSPACE', ...WALLS, ...STAIRS, ...(wallOf.size ? PARTS.concat(FACED) : []), ...(options.living ? ['IFCCHIMNEY', ...DOORS, ...SLABS] : [])])).filter((b) => { if (b.type === 'IFCSPACE' || !down.has(b.id)) return true; gone++; return false; });
      const shapes = new Map(bodies.filter((b) => b.type === 'IFCSPACE').map((b) => [b.id, b]));
      const shaped = new Set(bodies.filter((b) => owners.has(b.id) && b.ix.length > 2).map((b) => b.id));
      const walls = bodies.filter((b) => WALLS.includes(b.type) || (PARTS.includes(b.type) && wallOf.has(b.id)) || (FACED.includes(b.type) && wallOf.has(b.id) && !shaped.has(wallOf.get(b.id)))).map((b) => Object.assign({ pos: b.pos, ix: b.ix, external: outsideOf(b.id) }, POSTS.includes(b.type) ? { post: true } : {}));
      const stairs = bodies.filter((b) => STAIRS.includes(b.type)).map((b) => ({ pos: b.pos, ix: b.ix }));
      const beside = options.living ? { posts: bodies.filter((b) => POSTS.includes(b.type)), doors: bodies.filter((b) => DOORS.includes(b.type)), slabs: bodies.filter((b) => SLABS.includes(b.type)) } : {};
      const order = got.storeys.map((s) => s.name);
      for (const r of rooms) if (!order.includes(r.storey)) order.push(r.storey);
      const input = { gross: !!options.gross, bands: !!options.living, measures: rulesets.measuresOf('se-area-ss21054'), storeys: order.map((name) => ({ name, walls, stairs, ...beside,
        rooms: rooms.filter((r) => r.storey === name && !r.external && shapes.has(r.id)).map((r) => { const j = judged.get(r.id); const b = shapes.get(r.id); return { id: r.id, pos: b.pos, ix: b.ix, warm: j.warm, use: j.use, unit: j.unit }; }) })).filter((s) => s.rooms.length) };
      // A balcony is outside the walls: measured by itself, or the storey's own areas would reach out over it.
      const apart = rooms.filter((r) => r.external && shapes.has(r.id)).map((r) => { const b = shapes.get(r.id); return { name: '', out: true, walls: [], stairs: [], rooms: [{ id: r.id, pos: b.pos, ix: b.ix, warm: false, use: '', unit: '' }] }; });
      input.storeys.push(...apart);
      const heights = options.gross ? walls.map((w) => { let a = Infinity; let b = -Infinity; for (let i = 2; i < w.pos.length; i += 3) { a = Math.min(a, w.pos[i]); b = Math.max(b, w.pos[i]); } return [a, b]; }) : [];
      const transfer = Array.from(new Set(bodies.flatMap((b) => [b.pos.buffer, b.ix.buffer])));
      const out = input.storeys.length ? await compute(input, /** @type {ArrayBuffer[]} */ (transfer)) : { storeys: [], rooms: [] };
      if (apart.length) out.storeys = out.storeys.slice(0, -apart.length);
      const measured = new Map(out.rooms.map((r) => [r.id, r]));
      const all = rooms.map((r) => Object.assign({}, r, judged.get(r.id), { measured: measured.has(r.id) ? measured.get(r.id).net : null, low: measured.has(r.id) ? measured.get(r.id).low : null, bands: (measured.get(r.id) || {}).bands || null }));
      const meta = await datasets.get(id);
      const levels = new Map(((meta && meta.model && meta.model.storeys) || []).map((s) => [String(s.name), s.elevation]));
      // With `gross`: storeys that walls stand on but no room is measured in, so that nobody takes the building for whole.
      const empty = [];
      if (options.gross) {
        for (const s of out.storeys) s.elevation = levels.get(s.name);
        for (const [name, z] of levels) if (Number.isFinite(z) && !out.storeys.some((s) => s.name === name) && heights.some(([a, b]) => Math.abs(a - z) < 0.5 && b > z + 1.2)) empty.push(name);
      }
      const sum = (key) => out.storeys.reduce((a, s) => a + s[key], 0);
      return {
        storeys: out.storeys, rooms: all, empty, categories: areas.CATEGORIES.filter((c) => out.storeys.some((s) => s.uses[c] !== undefined)),
        warm: sum('warm'), bta: out.storeys.length && out.storeys.every((s) => s.bta !== null) ? sum('bta') : null,
        assumedWarm: all.filter((r) => r.warmFrom === 'assumed').length, unheated: all.filter((r) => r.warmFrom === 'none').length,
        assumedUse: all.filter((r) => r.useFrom === 'name').length, withoutUse: all.filter((r) => !r.use).length, withoutShape: all.filter((r) => r.measured === null).length,
        below: out.storeys.filter((s) => s.uses.BOA > 0 && levels.get(s.name) < 0).map((s) => s.name), cell: Math.max(0, ...out.storeys.map((s) => s.cell)), gone,
      };
    }

    /**
     * The measured areas as a table: per storey with a row for the whole building, or per room.
     * @param {Awaited<ReturnType<typeof measure>>} got @param {'measured'|'measuredRooms'} by @param {(key: string, p?: any) => string} t
     * @returns {{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}}
     */
    function tableOf(got, by, t) {
      const col = ([name, type]) => ({ name, type, label: t('areas.col.' + name) });
      if (by === 'measuredRooms') {
        return { columns: [['vaning', 'text'], ['namn', 'text'], ['langt_namn', 'text'], ['matvard_m2', 'number'], ['lag_m2', 'number'], ['kategori', 'text'], ['kategori_ur', 'text'], ['temperatur_c', 'number'], ['uppvarmt', 'text']].map(col),
          rows: got.rooms.map((r) => [r.storey, r.name, r.longName, r1(r.measured), r1(r.low), r.use, r.useFrom ? t('areas.from.' + r.useFrom) : '', r.temperature, t('areas.warm.' + (r.warmFrom === 'temperature' ? (r.warm ? 'yes' : 'no') : r.warmFrom))]) };
      }
      const columns = [['vaning', 'text'], ['bta_matvard_m2', 'number'], ['bra_m2', 'number'], ['nta_m2', 'number']].map(col)
        .concat(got.categories.map((c) => ({ name: c.toLowerCase() + '_m2', type: 'number', label: `${c} (m²)` })))
        .concat([['atemp_m2', 'number'], ['atemp_lag_m2', 'number'], ['ej_matvard_m2', 'number'], ['tomrum_m2', 'number']].map(col));
      const row = (name, s) => [name, r1(s.bta), r1(s.bra), r1(s.net), ...got.categories.map((c) => r1(s.uses[c] || 0)), r1(s.warm), r1(s.warmLow), r1(s.low), r1(s.voids)];
      const rows = got.storeys.map((s) => row(s.name, s));
      if (got.storeys.length > 1) {
        const sum = (f) => got.storeys.reduce((a, s) => a + (f(s) || 0), 0);
        const uses = {}; for (const c of got.categories) uses[c] = sum((s) => s.uses[c]);
        rows.push(row(t('areas.total'), { bta: got.bta, bra: sum((s) => s.bra), net: sum((s) => s.net), uses, warm: got.warm, warmLow: sum((s) => s.warmLow), low: sum((s) => s.low), voids: sum((s) => s.voids) }));
      }
      return { columns, rows };
    }

    /** The sources: the Swedish ones in Sweden; elsewhere that the measures are not the country's own (P-1503). @param {(key: string, p?: any) => string} t */
    function sourceOf(t) {
      if (choice.ruledBy('area', 'SE')) return t('areas.m.source');
      const { set } = choice.current('area'); const name = set ? `${set.name} (${t('country.' + set.country)})` : '';
      return t(name ? 'areas.m.source.other' : 'areas.m.source.none', { name });
    }
    /** What the table's numbers rest on and what is missing, then the sources. @param {Awaited<ReturnType<typeof measure>>} got @param {(key: string, p?: any) => string} t @param {(n: number) => string} num @returns {string} */
    function noteOf(got, t, num) {
      if (!got.storeys.length) return t('areas.none');
      return [t('areas.m.note'), got.assumedWarm ? t('areas.m.assumed.warm', { n: num(got.assumedWarm) }) : '', got.unheated ? t('areas.m.unheated', { n: num(got.unheated) }) : '',
        got.assumedUse ? t('areas.m.assumed.use', { n: num(got.assumedUse) }) : '', got.withoutUse ? t('areas.m.nouse', { n: num(got.withoutUse) }) : '',
        got.withoutShape ? t('areas.m.noshape', { n: num(got.withoutShape) }) : '', got.below.length ? t('areas.m.below', { names: got.below.join(', ') }) : '',
        got.bta === null ? t('areas.m.nobta') : '', standing.goneText(got.gone), sourceOf(t)].filter(Boolean).join(' ');
    }

    return { WARM, TEMPERATURE, sourceOf, celsius, judge, measure, tableOf, noteOf, NAMES: { COLD, BEDROOM, DWELLING, SIDE, UNIT } };
  });
})();
