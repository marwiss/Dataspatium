// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the building analyses read alike (analysis/building-analysis, analysis/cooling): the numbers a model states about its elements,
 * its glass and what stands in the light's way, the sun over a day, and the geometry core (analysis/room-core) in a worker of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/building-model', ['data/datasets', 'data/sun', 'analysis/energy-number', 'analysis/room-core', 'analysis/schedule', 'data/element-standing'], (datasets, sunAt, number, core, schedule, standing) => {
    const SOLIDS = ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE', 'IFCCURTAINWALL', 'IFCPLATE', 'IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCSLABELEMENTEDCASE', 'IFCROOF', 'IFCCOVERING', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCRAMPFLIGHT',
      'IFCCOLUMN', 'IFCCOLUMNSTANDARDCASE', 'IFCBEAM', 'IFCBEAMSTANDARDCASE', 'IFCDOOR', 'IFCDOORSTANDARDCASE', 'IFCBUILDINGELEMENTPROXY', 'IFCSITE', 'IFCGEOGRAPHICELEMENT', 'IFCCHIMNEY', 'IFCSHADINGDEVICE'];
    const WINDOWS = ['IFCWINDOW', 'IFCWINDOWSTANDARDCASE'];
    const DOORS = ['IFCDOOR', 'IFCDOORSTANDARDCASE'];
    /** A material of glass, not of glass fibre or glass wool. */
    const GLASS = /gla[sz](?!s?[ -]?(fib|ull|wool))/i;
    /**
     * What a room is for by its name, in the languages of the countries the app holds rules for: `STAY` rooms where people stay more than
     * briefly (company, cooking, meals, sleep and rest), and of them the living rooms and the bedrooms; `STORE` rooms for storage; `UNIT` a zone that is a dwelling.
     */
    const ROOMS = {
      STAY: /sovrum|vardagsrum|allrum|storstuga|kök|matplats|matrum|kokvrå|gästrum|soverom|oppholdsrom|opholdsrum|alrum|makuuhuone|olohuone|keittiö|ruokailu|svefnherbergi|eldhús|(?<!wasch)küche|(wohn|schlaf|kinder|ess|gäste|arbeits)zimmer|(wohn|schlaf|ess|aufenthalts)raum|(wohn|ess|koch|schlaf)bereich|(^|[^a-zåäöæø])((?<!(?:bad|wc|dusche|flur)[ -]*)(wohnen|schlafen|kochen|essen|kind|gast)(?![a-zäöüß]|[ -]*(?:wc|bad|dusche))|bed ?room|living|kitchen|dining|lounge|family room|studio|(dag|daglig|hage|kjeller|tv-?)?stue|kj?økken|(sove|gæste|børne)?værelse|stofa)/i,
      LIVING: /vardagsrum|allrum|storstuga|alrum|olohuone|wohnzimmer|wohnraum|wohnküche|wohnbereich|(^|[^a-zåäöæø])(wohnen(?![a-zäöüß])|living|lounge|family room|studio|(dag|daglig)?stue|stofa)/i,
      BED: /sovrum|gästrum|soverom|makuuhuone|svefnherbergi|(schlaf|kinder|gäste)zimmer|schlafraum|schlafbereich|(^|[^a-zåäöæø])((?<!(?:bad|wc|dusche|flur)[ -]*)(schlafen|kind|gast)(?![a-zäöüß]|[ -]*(?:wc|bad|dusche))|bed ?room|(sove|gæste|børne)?værelse)/i,
      STORE: /(^|[^a-zåäöæø])[a-zåäöæø]*bod(?![a-zåäöæø])|förråd|oppbevaring|opbevaring|varasto|geymsla|storage|(abstell|vorrats)(raum|kammer)|speisekammer|kellerabteil/i,
      WORK: /büro|konferenzraum|arbeitsraum|arbeitsplatz|werkst[aä]tt|werkhalle|labor(?:atori|(?![a-zäöüß]))|empfang(?![a-zäöüß])|besprechung|sekretariat|kontor|arbetsrum|(^|[^a-zåäöæø])(office|workshop|meeting room)/i,
      UNIT: /lägenhet|lgh|bostad|bruksenhet|boenhet|leilighet|bolig|lejlighed|asunto|huoneisto|íbúð|wohnung|wohneinheit|apartment|dwelling|flat/i,
    };
    /** The heat a litre of air per second takes up per degree, in watts. */
    const AIR = 1.2;
    const num = number.num;

    const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    /**
     * The sun over a day in steps of five minutes, between two times of the computer's clock, while it is up: the way to it in the
     * model's axes, the step's length `m` and its times in minutes of the day. @param {any} place data/sun placeOf's
     * @param {{sunDay: string, sunFrom: string, sunTo: string}} v an empty time is the whole day's
     * @returns {Array<{v: number[], m: number, from: number, to: number}>}
     */
    function sunsOf(place, v) {
      const day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(v.sunDay || '')); const at = (x, d) => { const m = /^(\d\d?):(\d\d)/.exec(String(x || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : d; };
      if (!day) throw new Error(D.t('banalys.sun.err.day'));
      const from = at(v.sunFrom, 0); const to = at(v.sunTo, 1440); if (to <= from) throw new Error(D.t('banalys.sun.err.time'));
      const out = [];
      for (let m = from; m < to; m += 5) {
        const long = Math.min(5, to - m); const stands = sunAt.position(new Date(new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 0, m).getTime() + long * 30000), place.lat, place.lon);
        if (stands.altitude > 0) out.push({ v: sunAt.towards(stands, place), m: long, from: m, to: m + long });
      }
      return out;
    }

    /** The core in a worker of its own, which ends with the answer. @param {any} input @returns {Promise<any>} */
    function compute(input) {
      const source = `${core.source}\nself.onmessage = function (ev) { var r; try { r = { ok: true, result: dataspatiumRoomCore(ev.data) }; } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; } self.postMessage(r); };`;
      const worker = D.workers.create({ namespace: 'room-core', source, name: 'room-core', net: 'none' });
      return new Promise((resolve, reject) => {
        worker.onmessage = (ev) => { const m = ev.data || {}; if (m.ok === undefined) return; worker.terminate(); if (m.ok) resolve(m.result); else reject(new Error(m.error)); };
        worker.onerror = (ev) => { worker.terminate(); reject(new Error(String((ev && ev.message) || 'worker'))); };
        worker.postMessage(input);
      });
    }
    async function rowsOf(id, sql) { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; }
    /** Numbers the model states about its elements, by the property's name; the element's own go before its type's. @param {string} id @param {string[]} names @returns {Promise<Map<number, Record<string, number>>>} */
    async function stated(id, names) {
      const out = new Map();
      for (const [eid, name, value, n] of await rowsOf(id, `select id, namn, varde, tal from _properties where namn in (${names.map((x) => `'${x}'`).join(',')}) order by coalesce(kalla, '') = 'typ' desc`)) {
        const v = n !== null && n !== '' && Number.isFinite(Number(n)) ? Number(n) : num(value);
        if (v !== null) out.set(Number(eid), Object.assign(out.get(Number(eid)) || {}, { [name]: v }));
      }
      return out;
    }
    /**
     * The glass of a model and what stands in its way. A door is glass by its GlazingAreaFraction only. A plate is when it is of glass, or
     * a curtain wall's panel without a material; a curtain wall with a body and no parts is taken whole. Its bars shade, and so do the shading devices (`shades`) as they stand in the model.
     * @param {string} id @param {any[]} bodies @param {Record<string, any>} v
     */
    async function glassOf(id, bodies, v) {
      const glass = await stated(id, ['GlazingAreaFraction', 'VisibleLightTransmittance']); const part = (x) => (x > 1 ? x / 100 : x);
      const ref = (x) => (x && x.r !== undefined ? Number(x.r) : 0); const wall = new Set((await rowsOf(id, "select id from data where upper(typ) = 'IFCCURTAINWALL'")).map((r) => Number(r[0]))); const partOf = new Map();
      if (wall.size) for (const [, text] of await rowsOf(id, "select id, attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) { const a = schedule.argsOf(String(text || '')); if (wall.has(ref(a[4]))) for (const x of [a[5]].flat()) partOf.set(ref(x), ref(a[4])); }
      const of = new Map((await rowsOf(id, "select id, material from data where upper(typ) in ('IFCPLATE', 'IFCPLATESTANDARDCASE', 'IFCCURTAINWALL')")).map((r) => [Number(r[0]), String(r[1] || '')]));
      const gone = await standing.among((sql) => rowsOf(id, sql), standing.GONE);
      const shaped = bodies.filter((b) => b.ix.length > 2 && !gone.has(b.id)); const split = new Set(shaped.map((b) => partOf.get(b.id)).filter(Boolean));
      const got = { windows: /** @type {any[]} */ ([]), solids: /** @type {any[]} */ ([]), own: 0, count: 0, doors: 0, panels: 0, unsaid: 0, guessed: 0, shades: shaped.filter((b) => b.type === 'IFCSHADINGDEVICE').length };
      const pane = (b, fraction, more) => { const g = glass.get(b.id) || {}; got.windows.push(Object.assign({ id: b.id, pos: b.pos, ix: b.ix, tau: part(g.VisibleLightTransmittance || num(v.tau) || 0) * part(g.GlazingAreaFraction || fraction), light: part(g.VisibleLightTransmittance || num(v.tau) || 0), glass: part(g.GlazingAreaFraction || fraction), own: g.GlazingAreaFraction ? part(g.GlazingAreaFraction) : b.type.startsWith('IFCPLATE') ? 1 : null, wall: partOf.get(b.id) || null }, more)); };
      for (const b of shaped) {
        const g = glass.get(b.id) || {};
        if (WINDOWS.includes(b.type)) { if (g.GlazingAreaFraction || g.VisibleLightTransmittance) got.own++; got.count++; pane(b, num(v.glazing) || 0); }
        else if (DOORS.includes(b.type)) { if (g.GlazingAreaFraction > 0) { got.doors++; pane(b, 1); } else { if (g.GlazingAreaFraction === undefined) got.unsaid++; got.solids.push(b); } }
        else if (b.type === 'IFCCURTAINWALL') { if (split.has(b.id)) continue; const m = of.get(b.id); if (m && !GLASS.test(m)) got.solids.push(b); else { got.panels++; if (!m) got.guessed++; pane(b, num(v.glazing) || 0, { whole: true }); } }
        else if (/^IFCPLATE/.test(b.type)) { const m = of.get(b.id); if (m ? GLASS.test(m) : partOf.has(b.id)) { got.panels++; if (!m) got.guessed++; pane(b, 1); } else got.solids.push(b); }
        else if (/^IFCMEMBER/.test(b.type)) { if (partOf.has(b.id)) got.solids.push(b); } else if (SOLIDS.includes(b.type)) got.solids.push(b);
      }
      return Object.assign(got, { partOf });
    }
    return { SOLIDS, WINDOWS, ROOMS, AIR, clock, sunsOf, compute, rowsOf, stated, glassOf };
  });
})();
