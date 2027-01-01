// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sound from the units and the fans through the ducts to the rooms (P-1613), in octave bands from 63 to 8000 Hz and as dB(A). Counted from
 * the model each time and written nowhere, since IFC has no place for a counted level in a room.
 *
 * What IFC has for each value, and what is used of it:
 * - Sound power: Pset_SoundGeneration.SoundCurve (IFC4, IFC 4.3), octave bands with decibels over one picowatt, on the part or its type; in
 *   IFC2X3 IfcSoundProperties that does not attenuate, unweighted from dB(A). Not Pset_EnvironmentalEmissions.NoiseEmissions, which is one figure
 *   without bands, nor a damper's RegeneratedSoundCurve and the Sound of a Pset_…PHistory, which are pressures or measurements.
 * - Attenuation: IfcSoundProperties with IsAttenuating in IFC2X3. IFC4 and IFC 4.3 have no place for that of a duct, a bend or a silencer, and
 *   HasSoundAttenuator says only that there is one. The person gives it with its source, from the maker's data.
 * - The room of a terminal: the IfcSpace it is contained in, else the one it stands in or hangs above. Volume and absorption: analysis/building-analysis.
 * - Pset_SoundAttenuation is on an IfcAnnotation, a level in a point as a time series: a measurement, and not read.
 *
 * How it is counted, by physics alone: where the duct divides, the sound divides as the areas do; a part takes what the person says of it, a duct by
 * the metre; levels are added as power; and in the room the level is that of the power in a diffuse field, 10 lg 4/A, with the direct sound from a
 * half sphere at the distance the person gives. Nothing is assumed: an attenuation nobody has given makes the level at most so high, a sound
 * nobody has given makes it at least so high, and with both missing no level is said.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/duct-sound', ['data/model', 'data/ifc-step', 'engines/ifc-said', 'analysis/network-checks', 'analysis/flow-balance', 'analysis/run-measures', 'analysis/building-analysis', 'platform/storage/idb'], (model, ifcStep, ifc, network, balance, measures, building, idb) => {
    const BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
    /** Why a level is not whole: an attenuation that is missing makes it at most so high, a sound that is missing at least. */
    const LOW = ['loss', 'nosize', 'length', 'taps']; const HIGH = ['fan', 'own', 'nofan']; const BOTH = ['ring']; const WHY = [...HIGH, ...LOW, ...BOTH, 'noroom', 'noabsorption'];
    const AIR = balance.AIR; const MOVES = /^IFC(FAN|FLOWMOVINGDEVICE|UNITARYEQUIPMENT|COMPRESSOR)$/i; const QUIET = /^IFC((DUCT|FLOW)(SEGMENT|FITTING)|DUCTSILENCER|FILTER)$/i;
    const db = (/** @type {number} */ p) => 10 * Math.log10(p); const power = (/** @type {number} */ l) => 10 ** (l / 10);
    /** Levels added as power, band by band; null for none. @param {number[][]} list */
    const add = (list) => (list.length ? BANDS.map((_f, i) => db(list.reduce((s, l) => s + power(l[i]), 0))) : null);
    /** The A-weighting of a frequency in dB, by its formula of four poles, nought at 1000 Hz. @param {number} f */
    const weight = (f) => { const q = f * f; const r = (/** @type {number} */ x) => { const y = x * x; return 12194 ** 2 * y * y / ((y + 20.6 ** 2) * Math.sqrt((y + 107.7 ** 2) * (y + 737.9 ** 2)) * (y + 12194 ** 2)); }; return 20 * Math.log10(r(Math.sqrt(q)) / r(1000)); };
    const WEIGHTS = BANDS.map(weight);
    /** @param {number[]|null} l bands @returns {number|null} dB(A) */
    const inA = (l) => (l ? db(l.reduce((s, v, i) => s + power(v + WEIGHTS[i]), 0)) : null);
    /** Eight figures as a person writes them, 63 Hz first; one alone is for every band. @param {string} s @returns {number[]|null} */
    const bandsOf = (s) => { const v = String(s || '').trim().split(/[\s;]+/).filter(Boolean).map((x) => Number(x.replace(',', '.').replace(/^[−–]/, '-'))); return v.some((x) => !Number.isFinite(x)) ? null : v.length === 8 ? v : v.length === 1 ? BANDS.map(() => v[0]) : null; };

    /** @typedef {{parts: Record<string, {bands: number[], source: string}>, distance: number|null, time: number|null, limit: number|null, source: string}} Choice by keyOf dB (a duct's per metre) or a sound power; m, s and dB(A) */
    /** @returns {Choice} */
    const empty = () => ({ parts: {}, distance: null, time: null, limit: null, source: '' });

    /**
     * @param {any} net network-checks' networkOf @param {Map<number, any>} said data/ifc-step soundValues @param {Choice} c
     * @param {{runs?: Map<number, any>|null, sizes?: Map<number, any>|null, rooms?: Map<number, {id: number, name: string, absorption: number|null, volume: number|null}>}} [more] rooms by terminal
     */
    function count(net, said, c, more = {}) {
      const own = (n) => said.get(n.id) || {}; const what = (n) => own(n).what || n.typ.toUpperCase(); const runs = more.runs || new Map(); const sizes = more.sizes || new Map();
      const duct = (p) => !!p.owner && (p.kind ? p.kind === AIR.port : AIR.self.test(what(p.owner))); const at = new Map(Array.from(net.nodes.values()).map((n) => [n, n.ports.filter((p) => duct(p) || p.to.some(duct))]).filter(([, l]) => l.length));
      const facts = (n) => ({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn }); const section = (n) => balance.sectionOf(runs.get(n.id), n.ports.map((p) => sizes.get(p.id)));
      const sectionAt = (p) => balance.sectionOf(null, [sizes.get(p.id)]) || p.to.map((o) => (o.owner && AIR.segment.test(what(o.owner)) ? section(o.owner) : balance.sectionOf(null, [sizes.get(o.id)]))).find(Boolean) || null;
      const long = measures.measure({ nodes: new Map(Array.from(at.keys()).filter((n) => /SEGMENT$/.test(what(n))).map((n) => [n.id, n])) }, sizes, runs);
      const asked = new Map();
      /** What the person says of a part, asked for by its kind: `side` 'own' for the sound it makes, 'loss' for what it takes. */
      const given = (n, side) => {
        const x = own(n); const name = x.typeName || (/SEGMENT$/.test(what(n)) ? (long.get(n.id) || {}).size : '') || ''; const key = [side, what(n), x.kind || '', name].join('|');
        const a = asked.get(key) || { key, side, typ: what(n), kind: x.kind || '', name, metre: side === 'loss' && /SEGMENT$/.test(what(n)), attenuator: !!x.has, odd: !!x.odd, ids: new Set() }; a.ids.add(n.id); asked.set(key, a);
        return c.parts[key] ? c.parts[key].bands : null;
      };
      const soundOf = (n) => own(n).sound || given(n, 'own'); const lossOf = (n) => own(n).damp || given(n, 'loss');
      const terminals = new Map(Array.from(at.keys()).filter((n) => AIR.terminal.test(what(n))).map((n) => [n, { n, came: /** @type {any[]} */ ([]), why: new Set() }]));
      // Each part that makes a sound, or should, sends it out through its ports.
      for (const [n, ports] of at) {
        const moves = MOVES.test(what(n)); if (terminals.has(n) || (QUIET.test(what(n)) && !own(n).sound)) continue; const level = soundOf(n);
        // Only what may make a sound is asked for it; a fan that says none leaves what it reaches at least so loud.
        const seen = new Set([n]); let ring = false; const met = /** @type {any[]} */ ([]);
        const queue = ports.flatMap((p) => p.to.filter((o) => o.owner).map((o) => ({ by: o, level: level || BANDS.map(() => 0), why: /** @type {string[]} */ ([]), path: /** @type {any[]} */ ([]) })));
        while (queue.length) {
          const it = /** @type {any} */ (queue.pop()); const o = it.by.owner; if (seen.has(o)) { ring = true; continue; } seen.add(o); const all = at.get(o) || [];
          if (terminals.has(o)) { const loss = lossOf(o); const l = loss ? it.level.map((v, i) => v - loss[i]) : it.level; met.push({ t: terminals.get(o), level: l, why: loss ? it.why : [...it.why, 'loss'], path: [...it.path, { n: o, level: l, why: loss ? '' : 'loss' }] }); continue; }
          if (MOVES.test(what(o))) continue;
          const outs = all.filter((p) => p !== it.by); if (!outs.length) continue; const run = /SEGMENT$/.test(what(o)); const parts = outs.length > 1 && /FITTING$/.test(what(o)); let l = it.level; let why = '';
          // Only a fitting is a mere division: through a heat exchanger or a box of several ports the sound goes on in each, less what the person says.
          if (outs.length < 2 || !(run || parts)) { const loss = lossOf(o); const m = run ? (long.get(o.id) || {}).length : 1; if (!loss) why = 'loss'; else if (!m) why = 'length'; else l = l.map((v, i) => v - loss[i] * m); } else if (run) why = 'taps';
          const areas = parts ? outs.map(sectionAt) : []; const whole = areas.length && areas.every(Boolean) ? areas.reduce((s, a) => s + a.area, 0) : 0; if (areas.length && !whole) why = why || 'nosize';
          outs.forEach((p, i) => { const share = whole ? db(areas[i].area / whole) : 0; const next = share ? l.map((v) => v + share) : l; for (const q of p.to) if (q.owner) queue.push({ by: q, level: next, why: why ? [...it.why, why] : it.why, path: [...it.path, { n: o, level: next, why }] }); });
        }
        for (const x of met) { if (ring) x.why = [...x.why, 'ring']; if (level) x.t.came.push(Object.assign(x, { from: n })); else x.t.why.add(moves ? 'fan' : 'own'); if (moves) x.t.fan = true; }
      }
      const out = Array.from(terminals.values()).map((x) => {
        const self = soundOf(x.n); const why = x.why; if (!self) why.add('own'); if (!x.fan) why.add('nofan'); for (const a of x.came) for (const w of a.why) why.add(w);
        const came = add(x.came.map((a) => a.level)); const room = (more.rooms || new Map()).get(x.n.id) || null; if (!room) why.add('noroom'); const loud = x.came.slice().sort((a, b) => /** @type {number} */ (inA(b.level)) - /** @type {number} */ (inA(a.level)))[0];
        return Object.assign(facts(x.n), { came, self, level: add([came, self].filter(Boolean)), why, room, path: loud ? [{ n: loud.from, level: soundOf(loud.from), why: '' }, ...loud.path].map((p) => Object.assign(facts(p.n), { level: inA(p.level), why: p.why })) : [] });
      });
      const rooms = new Map(); for (const x of out) if (x.room) { const r = rooms.get(x.room.id); if (r) r.terminals.push(x); else rooms.set(x.room.id, Object.assign({}, x.room, { terminals: [x] })); }
      const list = Array.from(rooms.values()).map((r) => {
        const why = new Set(r.terminals.flatMap((x) => Array.from(x.why))); const area = c.time ? (r.volume ? 0.161 * r.volume / c.time : null) : r.absorption; if (!area) why.add('noabsorption');
        // The field of the room, and from each terminal what comes straight.
        const gain = area ? db(4 / area + (c.distance ? 2 / (4 * Math.PI * c.distance ** 2) : 0)) : null; const inRoom = (l) => (l && gain !== null ? l.map((v) => v + gain) : null);
        const bands = inRoom(add(r.terminals.map((x) => x.level).filter(Boolean))); const low = LOW.some((w) => why.has(w)); const high = HIGH.some((w) => why.has(w)); const unsure = BOTH.some((w) => why.has(w)) || (low && high); const level = inA(bands);
        const verdict = !c.limit || level === null || unsure ? '' : level > c.limit + 1e-6 ? (low ? '' : 'over') : high ? '' : 'within';
        return { id: r.id, name: r.name, volume: r.volume, absorption: area, terminals: r.terminals, bands, level: unsure ? null : level, counted: level, sign: unsure ? '?' : low ? '≤' : high ? '≥' : '', came: inA(inRoom(add(r.terminals.map((x) => x.came).filter(Boolean)))), self: inA(inRoom(add(r.terminals.map((x) => x.self).filter(Boolean)))), verdict, why: WHY.filter((w) => why.has(w)) };
      }).sort((a, b) => Number(b.verdict === 'over') - Number(a.verdict === 'over') || (b.counted === null ? -1e9 : b.counted) - (a.counted === null ? -1e9 : a.counted) || a.id - b.id);
      return { rooms: list, terminals: out, roomless: out.filter((x) => !x.room), asked: Array.from(asked.values()).map((a) => Object.assign(a, { ids: Array.from(a.ids) })).sort((a, b) => a.key.localeCompare(b.key)) };
    }

    /**
     * The room a point is in, or hangs less than a metre above: a line straight down through the rooms' bodies. @param {number[]} p in metres
     * @param {Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>} bodies @returns {number|null}
     */
    function roomAt(p, bodies) {
      let best = null; let gap = 1;
      for (const b of bodies) {
        const hits = [];
        for (let i = 0; i + 2 < b.ix.length; i += 3) {
          const [q, r, s] = [0, 1, 2].map((k) => { const j = b.ix[i + k] * 3; return [b.pos[j], b.pos[j + 1], b.pos[j + 2]]; }); const d = (r[0] - q[0]) * (s[1] - q[1]) - (s[0] - q[0]) * (r[1] - q[1]); if (Math.abs(d) < 1e-12) continue;
          const u = ((p[0] - q[0]) * (s[1] - q[1]) - (s[0] - q[0]) * (p[1] - q[1])) / d; const v = ((r[0] - q[0]) * (p[1] - q[1]) - (p[0] - q[0]) * (r[1] - q[1])) / d; if (u < 0 || v < 0 || u + v > 1) continue;
          hits.push(q[2] + u * (r[2] - q[2]) + v * (s[2] - q[2]));
        }
        if (!hits.length) continue; const [low, high] = [Math.min(...hits), Math.max(...hits)]; if (p[2] < low - 0.01) continue; const above = Math.max(0, p[2] - high); if (above < gap || (above === 0 && best === null)) { best = b.id; gap = above; if (!above) return best; }
      }
      return best;
    }

    /** @param {string} id @returns {Promise<Choice>} */
    async function choice(id) { return Object.assign(empty(), await idb.getSetting('duct-sound.' + id, null) || {}); }
    /** @param {string} id @param {Choice} c */
    const keep = (id, c) => idb.setSetting('duct-sound.' + id, c);

    /** What count needs of a model dataset, read once; null without air terminals or its file. @param {string} id */
    async function load(id) {
      const { ds, net, places, runs, sizes } = await network.read(id, true); const file = net.nodes.size ? await model.original(id) : null; if (!file) return null; const bytes = async () => file.bytes;
      const said = new Map(await ifcStep.soundValues(id + ':' + ((ds && ds.updatedAt) || '') + D.require('data/datasets').waits(id), bytes, Array.from(net.nodes.keys())));
      for (const x of said.values()) if (x.heavy) x.sound = x.sound.map((/** @type {number} */ v, /** @type {number} */ i) => v - WEIGHTS[i]);
      const ends = Array.from(net.nodes.values()).filter((n) => AIR.terminal.test((said.get(n.id) || {}).what || n.typ)); if (!ends.length) return null;
      const got = await building.run(id, 'reverberation', await building.kept(id)).catch((/** @type {any} */ err) => { D.log('duct-sound', err); return { rooms: [] }; }); const known = new Map(got.rooms.map((/** @type {any} */ r) => [r.id, r]));
      const loose = ends.filter((n) => !known.has((said.get(n.id) || {}).space)); const bodies = loose.length && known.size ? (await ifc.bodies(await bytes(), ['IFCSPACE'])).filter((/** @type {any} */ b) => known.has(b.id) && b.ix.length > 2) : [];
      const rooms = new Map(); const spot = (/** @type {any} */ n) => { const p = [n.guid, ...n.ports.map((/** @type {any} */ x) => x.guid)].map((g) => places && places[g]).find(Boolean); return p ? p.slice(0, 3) : null; };
      for (const n of ends) { const p = spot(n); const r = known.get((said.get(n.id) || {}).space) || (p && known.get(roomAt(p, bodies))); if (r) rooms.set(n.id, { id: r.id, name: [r.name, r.longName].filter(Boolean).join(' '), absorption: r.absorption || null, volume: r.volume || null }); }
      return { net, said, more: { runs, sizes, rooms }, spaces: known.size, absorbs: got.rooms.some((/** @type {any} */ r) => r.absorption) };
    }
    return { BANDS, WHY, weight, add, inA, bandsOf, empty, count, roomAt, load, choice, keep };
  });
})();
