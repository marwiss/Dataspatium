// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How an IFC model is divided, for its description (docgen/model-description): the storeys and the parts of bridges and other
 * facilities its elements lie in, told apart by their own records and not by their names, so that two buildings' storeys of one name
 * are two parts (P-1143); and the case numbers the model names, each with the elements it concerns (P-1144): a property whose name says
 * it is one, or that the person has chosen for the model (P-1344, `_meta.caseProperty`), on an element or on the storey, building or part it lies in, and the file's project orders, requests and permits.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/model-parts', ['ui/i18n', 'ui/thing-words'], (i18n, { classWord }) => {
    const { t } = i18n; const text = (v) => (v === null || v === undefined || typeof v === 'object' ? '' : String(v).replace(/\s+/g, ' ').trim());
    const WHOLES = ['IFCBUILDING', 'IFCFACILITY', 'IFCBRIDGE', 'IFCROAD', 'IFCRAILWAY', 'IFCMARINEFACILITY'];
    const FACILITY_PARTS = ['IFCFACILITYPART', 'IFCFACILITYPARTCOMMON', 'IFCBRIDGEPART', 'IFCROADPART', 'IFCRAILWAYPART', 'IFCMARINEPART'];
    const CONTROLS = ['IFCPROJECTORDER', 'IFCACTIONREQUEST', 'IFCPERMIT'];
    /** The relations up from a thing to what holds it: where the held ones and the holder stand among the attributes. @type {Record<string, [number, number]>} */
    const UP = { IFCRELCONTAINEDINSPATIALSTRUCTURE: [4, 5], IFCRELAGGREGATES: [5, 4], IFCRELNESTS: [5, 4] };
    /** The most properties to choose among. */
    const MOST_PROPERTIES = 1000;
    /** The names a property with a case number has, in lower case with letters only. */
    const CASE = new Set(['ärendenummer', 'ärendenr', 'ärendeid', 'ärendebeteckning', 'arendenummer', 'arendenr', 'diarienummer', 'diarienr', 'casenumber', 'casenr', 'caseno', 'caseid', 'casereference', 'sagsnummer', 'saksnummer']);
    /** @param {string} name a property's @returns {boolean} whether its value is a case number */
    const isCase = (name) => CASE.has(String(name).toLowerCase().replace(/[^\p{L}]/gu, ''));

    /**
     * The properties of a model a case number may stand in: whether one is known by its name, and the others by name and set, for the
     * person to choose among. @param {any} engine @returns {Promise<{known: boolean, others: Array<{set: string, name: string}>}>}
     */
    async function propertiesOf(engine) {
      const r = await engine.exec("select distinct uppsattning, namn from _properties where coalesce(varde, '') <> '' and coalesce(namn, '') <> '' order by namn, uppsattning");
      const all = (r[0] ? r[0].values : []).map((x) => ({ set: String(x[0] || ''), name: String(x[1]) }));
      return { known: all.some((x) => isCase(x.name)), others: all.filter((x) => !isCase(x.name)).slice(0, MOST_PROPERTIES) };
    }

    /**
     * @param {any} engine the model's @param {any} facts its `model` facts (data/ifc-step summary) @param {Array<{id: number, storey: string}>} elements its elements and rooms, storey by name
     * @param {{set: string, name: string}|null} [chosen] the property the person has said holds the case numbers; else those known by their names
     * @returns {Promise<{parts: Array<{name: string, facility: boolean, elevation: number|null, list: any[]}>, cases: Array<{number: string, name: string, list: any[], parts: string[]}>, facilities: string[]}>}
     *   the storeys by building, the facilities' parts in the file's order, then what lies in none, with the name ''
     */
    async function read(engine, facts, elements, chosen = null) {
      const { argsOf } = D.require('analysis/schedule');
      const rows = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const up = new Map(); const wholes = new Map(); const places = new Map(); const orders = new Map(); const concerned = [];
      const wanted = WHOLES.concat(FACILITY_PARTS, 'IFCBUILDINGSTOREY', CONTROLS, Object.keys(UP), 'IFCRELASSIGNSTOCONTROL');
      const elevation = new Map((facts.storeys || []).map((s) => [Number(s.id), typeof s.elevation === 'number' ? s.elevation : null]));
      for (const [no, typ, args] of await rows(`select id, typ, attribut from _entities where upper(typ) in (${wanted.map((x) => `'${x}'`).join(', ')}) order by id`)) {
        const cls = String(typ).toUpperCase(); const a = argsOf(String(args || '')); const id = Number(no);
        if (UP[cls]) {
          const [held, holder] = UP[cls]; const to = a[holder] && a[holder].r;
          // What an element is contained in goes before what it is a part of.
          if (to !== undefined && Array.isArray(a[held])) for (const x of a[held]) if (x && x.r !== undefined && (held === 4 || !up.has(x.r))) up.set(x.r, to);
        } else if (cls === 'IFCRELASSIGNSTOCONTROL') { if (a[6] && Array.isArray(a[4])) concerned.push([a[6].r, a[4].filter(Boolean).map((x) => x.r)]); }
        else if (CONTROLS.includes(cls)) orders.set(id, { number: text(a[5]) || text(a[2]), name: text(a[5]) ? text(a[2]) : '' });
        else {
          const facility = cls !== 'IFCBUILDINGSTOREY' && cls !== 'IFCBUILDING'; const kind = FACILITY_PARTS.includes(cls) && a[10] && a[10].e && !/^(NOTDEFINED|USERDEFINED)$/.test(a[10].e) ? ` (${a[10].e})` : '';
          const word = classWord(String(typ)); const name = text(a[2]) || word.charAt(0).toUpperCase() + word.slice(1) + kind;
          const whole = WHOLES.includes(cls); if (whole) wholes.set(id, { name, facility });
          if (cls !== 'IFCBUILDING') places.set(id, { id, name, given: text(a[2]), facility, whole, elevation: elevation.has(id) ? elevation.get(id) : null, list: [] });
        }
      }
      /** The nearest of some things above one, or null. @param {number} id @param {Map<number, any>|Set<number>} among @returns {number|null} */
      const above = (id, among) => { for (let x = up.get(id), guard = 0; x !== undefined && guard < 64; x = up.get(x), guard++) if (among.has(x)) return x; return null; };
      const homeOf = new Map(Array.from(places.keys()).map((id) => [id, wholes.has(id) ? id : above(id, wholes)])); const byName = new Map(); const none = [];
      const fallback = new Map();
      for (const e of elements) {
        let at = places.get(/** @type {number} */ (above(e.id, places)));
        // A part of a whole over several storeys stands in the one the table says (data/ifc-step), which has the same home.
        if (at && e.storey && at.given !== e.storey) {
          const home = homeOf.get(at.id); const key = home + '|' + e.storey;
          if (!byName.has(key)) byName.set(key, Array.from(places.values()).find((p) => p.given === e.storey && homeOf.get(p.id) === home) || null);
          at = byName.get(key) || at;
        }
        if (at) at.list.push(e);
        else if (e.storey) { if (!fallback.has(e.storey)) fallback.set(e.storey, { id: 0, name: e.storey, facility: false, whole: false, elevation: null, list: [] }); fallback.get(e.storey).list.push(e); } else none.push(e);
      }
      const order = Array.from(wholes.keys()); const homeAt = (p) => { const i = order.indexOf(homeOf.get(p.id)); return i < 0 ? order.length : i; };
      const level = (p) => (p.elevation === null ? 0 : p.elevation);
      const parts = Array.from(places.values()).filter((p) => !p.whole || p.list.length)
        .sort((a, b) => Number(a.facility) - Number(b.facility) || homeAt(a) - homeAt(b) || Number(b.whole) - Number(a.whole) || (a.facility ? 0 : level(a) - level(b)) || a.id - b.id).concat(Array.from(fallback.values()));
      // With more than one building or facility each part says which it belongs to; what is still alike gets a number.
      const many = new Set(parts.filter((p) => !p.whole).map((p) => homeOf.get(p.id)).filter(Boolean)).size > 1; const used = new Map(); const label = new Map();
      for (const p of parts) {
        const home = many && !p.whole ? wholes.get(homeOf.get(p.id)) : null; const name = home ? `${p.name}, ${home.name}` : p.name; const k = (used.get(name) || 0) + 1; used.set(name, k);
        label.set(p, k > 1 ? `${name} (${k})` : name);
      }

      const cases = new Map(); const add = (number, name, ids) => {
        const key = number.toLowerCase(); if (!key) return;
        if (!cases.has(key)) cases.set(key, { number, name: '', on: new Set() });
        const c = cases.get(key); if (name && !c.name) c.name = name; for (const id of ids) c.on.add(id);
      };
      const quoted = (x) => `'${String(x).replace(/'/g, "''")}'`; const own = chosen && chosen.name ? chosen : null;
      const names = own ? [own.name] : (await rows('select distinct namn from _properties')).map((r) => String(r[0])).filter(isCase);
      if (names.length) for (const [id, value] of await rows(`select id, varde from _properties where namn in (${names.map(quoted).join(', ')})${own ? ` and coalesce(uppsattning, '') = ${quoted(own.set || '')}` : ''} and coalesce(varde, '') <> ''`)) for (const one of String(value).split(/[;,\n]/)) add(text(one), '', [Number(id)]);
      for (const [order2, ids] of concerned) { const o = orders.get(order2); if (o) add(o.number || t('modeldesc.unnamed'), o.name, ids); }
      for (const o of orders.values()) add(o.number, o.name, []);
      const partOf = new Map(); for (const p of parts) for (const e of p.list) partOf.set(e.id, p);
      const out = Array.from(cases.values()).sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })).map((c) => {
        // On a storey, a building or an assembly it concerns what lies in it.
        const list = c.on.size ? elements.filter((e) => c.on.has(e.id) || above(e.id, c.on) !== null) : []; const within = new Set(list.map((e) => partOf.get(e.id)));
        return { number: c.number, name: c.name, list, parts: parts.filter((p) => within.has(p)).map((p) => /** @type {string} */ (label.get(p))) };
      });
      return { parts: parts.map((p) => ({ name: /** @type {string} */ (label.get(p)), facility: p.facility, elevation: p.elevation, list: p.list })).concat(none.length ? [{ name: '', facility: false, elevation: null, list: none }] : []), cases: out, facilities: Array.from(wholes.values()).filter((w) => w.facility).map((w) => w.name) };
    }
    return { read, isCase, propertiesOf };
  });
})();
