// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The eight properties of the Swedish set BIP (bipkoder.se) worked out from IFC's own places (P-1623, B-303). The set is written in a copy only,
 * for the receivers whose tools look there, and never in the model. The places:
 * - TypeID: the type's Name. ObjectID: the element's Tag. SystemID: the Name of the IfcDistributionSystem (or another IfcSystem) it is in, of several the
 *   one with the fewest parts; a part of an assembly has the assembly's.
 * - BSABe and BSABwr: the code of an IfcClassificationReference in an IfcClassification BSAB, a part of a building or a work result by the table's name
 *   above it, else by the code: the first begin with a digit and the second with a letter. AFF: the code of one in an IfcClassification Aff.
 * - BPD: the id of a declaration, an IfcDocumentReference (or IfcDocumentInformation) Byggvarudeklaration, or of a post in an assessment's database, an
 *   IfcLibraryReference in the IfcLibraryInformation of SundaHus or Byggvarubedömningen. BPDStatus: an IfcClassificationReference in the
 *   IfcClassification of the assessment's name.
 * The associations are the element's own, else its type's, else its system's. No code list comes with the app; a code is what the model says.
 * A set BIP that a file has already is read, and `move` puts its facts in the places, where they have one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs in a worker of its own; no outer references. @param {any} step data/step-file's text kit */
  function dataspatiumBipPlacesWorker(step) {
    'use strict';
    const { open, list, ref, plain, quoted, guid, clean } = step;
    const NAMES = ['TypeID', 'SystemID', 'BSABe', 'BSABwr', 'ObjectID', 'AFF', 'BPD', 'BPDStatus']; const NAME = new Map(NAMES.map((n) => [n.toLowerCase(), n]));
    const SET = 'BIP'; const MOST = 255;
    const SYSTEM = /^IFC(SYSTEM|DISTRIBUTIONSYSTEM|DISTRIBUTIONCIRCUIT|BUILDINGSYSTEM|BUILTSYSTEM)$/;
    /** IfcDistributionElement and what is below it, in IFC2X3, IFC4 and IFC 4.3. */
    const FLOW = /^IFC(ACTUATOR|AIRTERMINAL|AIRTERMINALBOX|AIRTOAIRHEATRECOVERY|ALARM|AUDIOVISUALAPPLIANCE|BOILER|BURNER|CABLECARRIERFITTING|CABLECARRIERSEGMENT|CABLEFITTING|CABLESEGMENT|CHILLER|COIL|COMMUNICATIONSAPPLIANCE|COMPRESSOR|CONDENSER|CONTROLLER|CONVEYORSEGMENT|COOLEDBEAM|COOLINGTOWER|DAMPER|DISTRIBUTION(BOARD|CHAMBERELEMENT|CONTROLELEMENT|ELEMENT|FLOWELEMENT)|DUCTFITTING|DUCTSEGMENT|DUCTSILENCER|ELECTRIC(APPLIANCE|DISTRIBUTIONBOARD|DISTRIBUTIONPOINT|FLOWSTORAGEDEVICE|FLOWTREATMENTDEVICE|GENERATOR|MOTOR|TIMECONTROL)|ENERGYCONVERSIONDEVICE|ENGINE|EVAPORATIVECOOLER|EVAPORATOR|FAN|FILTER|FIRESUPPRESSIONTERMINAL|FLOW(CONTROLLER|FITTING|INSTRUMENT|METER|MOVINGDEVICE|SEGMENT|STORAGEDEVICE|TERMINAL|TREATMENTDEVICE)|HEATEXCHANGER|HUMIDIFIER|INTERCEPTOR|JUNCTIONBOX|LAMP|LIGHTFIXTURE|LIQUIDTERMINAL|MEDICALDEVICE|MOBILETELECOMMUNICATIONSAPPLIANCE|MOTORCONNECTION|OUTLET|PIPEFITTING|PIPESEGMENT|PROTECTIVEDEVICE|PROTECTIVEDEVICETRIPPINGUNIT|PUMP|SANITARYTERMINAL|SENSOR|SIGNAL|SOLARDEVICE|SPACEHEATER|STACKTERMINAL|SWITCHINGDEVICE|TANK|TRANSFORMER|TUBEBUNDLE|UNITARYCONTROLELEMENT|UNITARYEQUIPMENT|VALVE|WASTETERMINAL)$/;
    const BASES = [['SundaHus Miljödata', /sunda\s*hus/i], ['Byggvarubedömningen', /byggvarubedömning|(^|[^\p{L}])bvb([^\p{L}]|$)/iu]];
    const DECLARATION = /byggvarudeklaration|(^|[^\p{L}])e?bvd([^\p{L}]|$)|building product declaration/iu; const DECLARED = 'Byggvarudeklaration';
    const baseOf = (/** @type {string} */ s) => { const hit = BASES.find((b) => /** @type {RegExp} */ (b[1]).test(s)); return hit ? String(hit[0]) : ''; };
    /** Where a class is written: the system's name, and the table's above the code. */
    const TABLE = { BSABe: ['BSAB 96', 'Byggdelar'], BSABwr: ['BSAB 96', 'Produktionsresultat'], AFF: ['Aff', ''] };
    const ANSWER = /^[OJN]$/i;

    /** @param {any} f open's */
    function placesIn(f) {
      const type = new Map(); const parts = new Map(); const whole = new Map(); const groups = new Map(); const within = new Map(); const said = new Map(); const owner = f.all('IFCPROJECT')[0] ? f.args(f.all('IFCPROJECT')[0])[1] : '$';
      const add = (map, key, x) => { const own = map.get(key); if (own) own.push(x); else map.set(key, [x]); };
      for (const r of f.all('IFCRELDEFINESBYTYPE')) { const a = f.args(r); for (const x of list(a[4])) { type.set(ref(x), ref(a[5])); add(parts, ref(a[5]), ref(x)); } }
      for (const cls of ['IFCRELAGGREGATES', 'IFCRELNESTS']) for (const r of f.all(cls)) { const a = f.args(r); for (const x of list(a[5])) if (!whole.has(ref(x))) whole.set(ref(x), ref(a[4])); }
      for (const cls of ['IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR']) for (const r of f.all(cls)) { const a = f.args(r); const g = f.get(ref(a[6])); if (g && SYSTEM.test(g.cls)) for (const x of list(a[4])) { add(groups, g.id, ref(x)); add(within, ref(x), g.id); } }
      /** The class a reference is of: the slot and its value. @returns {{slot: string, value: string}|null} */
      function classOf(rel, t) {
        const b = f.args(t); const code = plain(b[1]); const name = plain(b[2]); const above = [plain(f.args(rel)[2])]; let root = ''; const seen = new Set();
        for (let x = f.get(ref(b[3])); x && !seen.has(x.id); x = x.cls === 'IFCCLASSIFICATIONREFERENCE' ? f.get(ref(f.args(x)[3])) : null) { seen.add(x.id); const c = f.args(x); if (x.cls === 'IFCCLASSIFICATION') root = plain(c[3]); else above.push(plain(c[2])); }
        const words = above.concat([root]).join(' '); const value = code || name;
        if (/(^|[^\p{L}])aff([^\p{L}]|$)/iu.test(root)) return { slot: 'AFF', value };
        if (baseOf(root)) return { slot: 'BPDStatus', value: name || code };
        const bsab = /bsab/i.test(root); if (!bsab && !/coclass/i.test(root)) return null;
        if (/produktionsresultat|bsabwr/i.test(words)) return { slot: 'BSABwr', value };
        if (!bsab) return null;
        return /byggdel|bsabe(\s|$)/i.test(words) || /^\d/.test(value) ? { slot: 'BSABe', value } : /^\p{L}/u.test(value) ? { slot: 'BSABwr', value } : null;
      }
      function documentOf(rel, t) {
        const b = f.args(t); const is = t.cls === 'IFCDOCUMENTREFERENCE'; const info = is ? f.get(ref(b[4])) : null; const c = info ? f.args(info) : [];
        const names = [plain(f.args(rel)[2]), plain(is ? b[2] : b[1]), plain(c[1])]; if (!names.some((n) => DECLARATION.test(n))) return null;
        const value = (is ? plain(b[1]) || plain(c[0]) || plain(b[0]) : plain(b[0])); return value ? { slot: 'BPD', value } : null;
      }
      const libraries = new Map(); for (const r of f.all('IFCLIBRARYINFORMATION')) for (const x of list(f.args(r)[4])) libraries.set(ref(x), r);
      function libraryOf(rel, t) {
        const b = f.args(t); const info = t.cls === 'IFCLIBRARYREFERENCE' ? libraries.get(t.id) || f.get(ref(b[5])) : null; const base = baseOf([plain(f.args(rel)[2]), plain(b[2]), info ? plain(f.args(info)[0]) : ''].join(' ')); if (!base || t.cls !== 'IFCLIBRARYREFERENCE') return null;
        const value = plain(b[1]) || plain(b[0]) || plain(b[2]); return value ? { slot: 'BPD', value, base } : null;
      }
      const rels = [];
      for (const [cls, of] of /** @type {Array<[string, (rel: any, t: any) => any]>} */ ([['IFCRELASSOCIATESCLASSIFICATION', (rel, t) => (t.cls === 'IFCCLASSIFICATIONREFERENCE' ? classOf(rel, t) : null)], ['IFCRELASSOCIATESDOCUMENT', documentOf], ['IFCRELASSOCIATESLIBRARY', libraryOf]])) {
        for (const r of f.all(cls)) { const a = f.args(r); const t = f.get(ref(a[5])); const got = t ? of(r, t) : null; if (!got || !got.value) continue; rels.push({ rel: r, target: a[5], ...got }); for (const x of list(a[4])) add(said, ref(x), got); }
      }
      const nameOf = (id) => { const r = f.get(id); return r ? plain(f.args(r)[2]) : ''; };
      const systems = new Map();
      function systemOf(id) {
        const seen = new Set(); for (let x = id; x && !seen.has(x); x = whole.get(x) || 0) { seen.add(x); const own = within.get(x); if (own) return own.slice().sort((a, b) => groups.get(a).length - groups.get(b).length || nameOf(a).localeCompare(nameOf(b), 'sv') || a - b)[0]; }
        return 0;
      }
      const inSystem = (id) => { if (!systems.has(id)) systems.set(id, systemOf(id)); return systems.get(id); };
      /** @param {number} id @returns {{facts: Record<string, string>, base: string, several: boolean}} base: the assessment's database its BPD is in */
      function of(id) {
        const facts = {}; let base = ''; let several = false; const t = type.get(id) || 0; const s = inSystem(id);
        if (nameOf(t)) facts.TypeID = nameOf(t); if (nameOf(s)) facts.SystemID = nameOf(s); const tag = plain(f.args(f.get(id))[7]); if (tag) facts.ObjectID = tag;
        for (const from of [id, t, s]) {
          const here = {}; for (const x of said.get(from) || []) { if (x.base) base = base || x.base; if (facts[x.slot]) continue; if (here[x.slot] && here[x.slot] !== x.value) several = true; else here[x.slot] = x.value; }
          Object.assign(facts, here);
        }
        return { facts, base, several };
      }
      return { owner, type, parts, groups, rels, inSystem, nameOf, of };
    }

    /** The file's own sets BIP: whose they are, the facts and the other properties in them. @param {any} f @param {Map<number, number[]>} parts the types' occurrences */
    function setsIn(f, parts) {
      const sets = new Map(); const own = new Map(); const ofType = new Map();
      for (const r of f.all('IFCPROPERTYSET')) {
        const a = f.args(r); if (plain(a[2]).toUpperCase() !== SET) continue; const values = []; const extras = [];
        for (const x of list(a[4])) { const q = f.get(ref(x)); const b = q && q.cls === 'IFCPROPERTYSINGLEVALUE' ? f.args(q) : null; const name = b && NAME.get(plain(b[0]).toLowerCase()); if (name) values.push({ ref: x, name, value: clean(plain(b[2])) }); else extras.push(x); }
        sets.set(r.id, { set: r, values, extras, rels: [], types: [], users: [] });
      }
      if (!sets.size) return { sets, own, ofType };
      for (const r of f.all('IFCRELDEFINESBYPROPERTIES')) { const a = f.args(r); const s = sets.get(ref(a[5])); if (s) { s.rels.push(r); for (const x of list(a[4])) { s.users.push(ref(x)); own.set(ref(x), (own.get(ref(x)) || []).concat([s])); } } }
      for (const [t, ids] of parts) { const r = f.get(t); if (r) for (const x of list(f.args(r)[5])) { const s = sets.get(ref(x)); if (s) { s.types.push(t); s.users.push(...ids); ofType.set(t, (ofType.get(t) || []).concat([s])); } } }
      return { sets, own, ofType };
    }
    /** What the sets say of an object, its type's first. */
    function saidOf(p, b, id) {
      const facts = {}; const extras = []; for (const s of (b.ofType.get(p.type.get(id)) || []).concat(b.own.get(id) || [])) { for (const x of s.values) if (x.value) facts[x.name] = x.value; extras.push(...s.extras); }
      return { facts, extras };
    }

    /**
     * What the export would hold: the objects, how many lack each property, and what a set of the file's own says besides.
     * @param {any} f @param {{classes: string[]}} o
     */
    function look(f, o) {
      const p = placesIn(f); const b = setsIn(f, p.parts); const lacks = Object.fromEntries(NAMES.map((n) => [n, 0])); const kinds = []; const at = new Map(); const of = {};
      let all = 0; let flows = 0; let loose = 0; let grouped = 0; let differ = 0; let several = 0; let numeric = 0;
      for (const cls of o.classes) for (const r of f.all(cls)) {
        const got = p.of(r.id); const said = saidOf(p, b, r.id).facts; all++; if (got.several) several++; if (/^\d{5,}$/.test(got.facts.ObjectID || '')) numeric++;
        if (Object.keys(said).length) { grouped++; if (NAMES.some((n) => said[n] && got.facts[n] && said[n] !== got.facts[n])) differ++; }
        for (const n of NAMES) if (!got.facts[n] && !said[n]) lacks[n]++;
        if (FLOW.test(cls)) { flows++; if (!got.facts.SystemID && !said.SystemID) loose++; }
        const key = JSON.stringify(got.facts); if (!at.has(key)) { at.set(key, kinds.length); kinds.push(got.facts); } of[r.id] = at.get(key);
      }
      return { schema: f.schema, writes: !/^IFC2X/.test(f.schema), kinds, of, all, flows, loose, lacks, grouped, differ, several, numeric };
    }

    /**
     * The set BIP on every object that has something to say in it. A set the file has is taken in: its other properties go along, and what only it says; where it says
     * something else than the places, the places stand unless `keep`. @param {any} f
     * @param {{classes: string[], bpd?: 'id'|'answer', none?: 'O'|'N', keep?: boolean}} o bpd answer: O, J or N instead of the id, and `none` what is said where nothing is
     */
    function gather(f, o) {
      const p = placesIn(f); const b = setsIn(f, p.parts); const rows = new Map(); const lacks = Object.fromEntries(NAMES.map((n) => [n, 0])); let objects = 0; let all = 0; const loose = [];
      for (const cls of o.classes) for (const r of f.all(cls)) {
        all++; const mine = p.of(r.id).facts; const { facts: said, extras } = saidOf(p, b, r.id); const facts = o.keep ? Object.assign({}, mine, said) : Object.assign({}, said, mine);
        for (const n of NAMES) { if (facts[n] && facts[n].length > MOST) delete facts[n]; if (!facts[n]) lacks[n]++; }
        if (o.bpd === 'answer') facts.BPD = !facts.BPD ? (o.none === 'N' ? 'N' : 'O') : ANSWER.test(facts.BPD) ? facts.BPD.toUpperCase() : 'J';
        const pairs = NAMES.filter((n) => facts[n]).map((n) => [n, facts[n]]); if (!pairs.length && !extras.length) continue;
        objects++; const key = JSON.stringify([pairs, Array.from(new Set(extras))]); const same = rows.get(key); if (same) same.push(r.id); else rows.set(key, [r.id]);
      }
      const taken = new Set(Array.from(rows.values()).flat());
      for (const s of b.sets.values()) {
        for (const r of s.rels) { const a = f.args(r); const rest = list(a[4]).filter((x) => !taken.has(ref(x))); if (rest.length === list(a[4]).length) continue; if (rest.length) { a[4] = `(${rest.join(',')})`; f.set(r, a); } else f.drop(r); }
        for (const t of s.types) if (p.parts.get(t).every((id) => taken.has(id))) unlist(f, t, s);
        loose.push(s.set.id);
      }
      for (const [key, ids] of rows) {
        const [pairs, extras] = JSON.parse(key); const props = pairs.map(([n, v]) => f.put('IFCPROPERTYSINGLEVALUE', [quoted(n), '$', `IFCLABEL(${quoted(v)})`, '$'])).concat(extras);
        const set = f.put('IFCPROPERTYSET', [guid(), p.owner, quoted(SET), '$', `(${props.join(',')})`]); f.put('IFCRELDEFINESBYPROPERTIES', [guid(), p.owner, '$', '$', `(${ids.map((id) => '#' + id).join(',')})`, set]);
      }
      f.sweep(loose); return { objects, all, lacks };
    }
    /** Takes a set off a type. */
    function unlist(f, t, s) { const r = f.get(t); const a = f.args(r); const rest = list(a[5]).filter((x) => ref(x) !== s.set.id); a[5] = rest.length ? `(${rest.join(',')})` : '$'; f.set(r, a); }

    /**
     * Moves the facts of the file's sets BIP to the places. Nothing that stands in a place is written over: a name of a type or a system gives way only when all its objects
     * agree, and is then kept as its description or long name. @param {any} f @returns {{left: any[], written: number}} left: what stays in the set, {name, value, why, n}
     */
    function move(f) {
      const p = placesIn(f); const b = setsIn(f, p.parts); const left = new Map(); let written = 0; const want = new Map(); const now = new Map();
      const leave = (name, value, why) => { const key = [name, value, why].join('|'); const x = left.get(key) || { name, value, why, n: 0 }; x.n++; left.set(key, x); };
      for (const s of b.sets.values()) for (const id of s.users) if (!want.has(id) && f.get(id)) { want.set(id, saidOf(p, b, id).facts); now.set(id, p.of(id)); }
      const asks = (id, name) => want.has(id) && want.get(id)[name] && want.get(id)[name] !== now.get(id).facts[name];

      /** One name for all of a type or a system. */
      const naming = (name, of, members, old) => {
        const by = new Map(); for (const id of want.keys()) if (asks(id, name)) { const at = of(id); if (at) { if (!by.has(at)) by.set(at, []); by.get(at).push(id); } }
        for (const [at, ids] of by) {
          const values = new Set(members(at).map((id) => (want.get(id) || {})[name] || '')); const r = f.get(at); const a = f.args(r); const was = plain(a[2]); const spare = old(r);
          if (values.size !== 1) { for (const id of ids) leave(name, want.get(id)[name], 'one'); continue; }
          const v = want.get(ids[0])[name]; if (was && plain(a[spare]) && plain(a[spare]) !== was) { for (const _id of ids) leave(name, v, 'named'); continue; }
          if (was) a[spare] = a[2]; a[2] = quoted(v); f.set(r, a); written += ids.length;
        }
      };
      naming('TypeID', (id) => { const t = p.type.get(id) || 0; if (!t) leave('TypeID', want.get(id).TypeID, 'notype'); return t; }, (t) => p.parts.get(t), () => 3);
      const standing = new Map(); for (const id of new Set([...Array.from(p.groups.values()).flat(), ...want.keys()])) { const s = f.get(id) ? p.inSystem(id) : 0; if (s && !SYSTEM.test(f.get(id).cls) && !/PORT$/.test(f.get(id).cls)) standing.set(s, (standing.get(s) || []).concat([id])); }
      const alone = new Map();
      naming('SystemID', (id) => { const s = p.inSystem(id); if (s) return s; const v = want.get(id).SystemID; if (!FLOW.test(f.get(id).cls)) leave('SystemID', v, 'nosystem'); else alone.set(v, (alone.get(v) || []).concat([id])); return 0; }, (s) => standing.get(s) || [], (r) => (/^IFCDISTRIBUTION(SYSTEM|CIRCUIT)$|^IFCBUIL(DING|T)SYSTEM$/.test(r.cls) ? 5 : 3));
      for (const [v, ids] of alone) {
        const refs = ids.map((id) => '#' + id); const at = Array.from(['IFCDISTRIBUTIONSYSTEM', 'IFCSYSTEM'].flatMap((c) => f.all(c))).find((r) => plain(f.args(r)[2]) === v); const system = at ? '#' + at.id : f.put('IFCDISTRIBUTIONSYSTEM', [guid(), p.owner, quoted(v), '$', '$', '$', '.NOTDEFINED.']);
        const rel = f.all('IFCRELASSIGNSTOGROUP').find((r) => f.args(r)[6] === system); if (rel) { const a = f.args(rel); a[4] = `(${list(a[4]).concat(refs).join(',')})`; f.set(rel, a); } else f.put('IFCRELASSIGNSTOGROUP', [guid(), p.owner, '$', '$', `(${refs.join(',')})`, '$', system]);
        written += ids.length;
      }
      for (const id of want.keys()) if (asks(id, 'ObjectID')) { const r = f.get(id); const a = f.args(r); const v = want.get(id).ObjectID; if (plain(a[7])) leave('ObjectID', v, 'tag'); else { a[7] = quoted(v); f.set(r, a); written++; } }

      // The associations, on the type when all its objects say the same, else on the object.
      for (const slot of ['BSABe', 'BSABwr', 'AFF', 'BPD', 'BPDStatus']) {
        const groups = new Map();
        for (const id of want.keys()) {
          if (!asks(id, slot)) continue; const v = want.get(id)[slot]; const t = p.type.get(id) || 0; let base = '';
          if (now.get(id).facts[slot]) { leave(slot, v, 'other'); continue; }
          if (slot === 'BPD') { base = baseOf(v) || (DECLARATION.test(v) ? DECLARED : ''); if (!base) { leave(slot, v, ANSWER.test(v) ? 'answer' : 'which'); continue; } }
          if (slot === 'BPDStatus') { base = baseOf(v) || baseOf(want.get(id).BPD || '') || now.get(id).base; if (!base) { leave(slot, v, 'which'); continue; } }
          const together = t && p.parts.get(t).every((x) => (want.get(x) || {})[slot] === v && (slot !== 'BPDStatus' || (want.get(x) || {}).BPD === want.get(id).BPD) && !now.get(x).facts[slot]);
          const key = JSON.stringify([v, base]); if (!groups.has(key)) groups.set(key, { v, base, holders: new Set() }); groups.get(key).holders.add(together ? t : id); written++;
        }
        for (const { v, base, holders } of groups.values()) {
          const refs = Array.from(holders, (id) => '#' + id); const there = p.rels.find((x) => x.slot === slot && x.value === v && (slot === 'BPD' ? (x.base || DECLARED) === base : slot !== 'BPDStatus' || baseOf(rootOf(f, x.target)) === base));
          if (there) { const a = f.args(there.rel); a[4] = `(${Array.from(new Set(list(a[4]).concat(refs))).join(',')})`; f.set(there.rel, a); continue; }
          const rel = slot !== 'BPD' ? 'IFCRELASSOCIATESCLASSIFICATION' : base === DECLARED ? 'IFCRELASSOCIATESDOCUMENT' : 'IFCRELASSOCIATESLIBRARY';
          f.put(rel, [guid(), p.owner, quoted(slot === 'BPD' ? base : slot === 'BPDStatus' ? base : TABLE[slot][1] || TABLE[slot][0]), '$', `(${refs.join(',')})`, make(f, slot, v, base)]);
        }
      }

      // A fact leaves the set when the places say the same of all who have the set.
      const after = placesIn(f); const loose = [];
      for (const s of b.sets.values()) {
        const users = s.users.filter((id) => f.get(id)).map((id) => after.of(id).facts); if (!users.length) continue; const gone = new Set(s.values.filter((x) => !x.value || users.every((u) => u[x.name] === x.value)).map((x) => x.ref)); if (!gone.size) continue;
        const a = f.args(s.set); const rest = list(a[4]).filter((x) => !gone.has(x)); loose.push(...Array.from(gone, ref));
        if (rest.length) { a[4] = `(${rest.join(',')})`; f.set(s.set, a); } else { for (const r of s.rels) f.drop(r); for (const t of s.types) unlist(f, t, s); f.drop(s.set); }
      }
      f.sweep(loose); return { left: Array.from(left.values()), written };
    }
    /** The name of the classification a reference is in. */
    function rootOf(f, target) { const seen = new Set(); let x = f.get(ref(target)); while (x && x.cls === 'IFCCLASSIFICATIONREFERENCE' && !seen.has(x.id)) { seen.add(x.id); x = f.get(ref(f.args(x)[3])); } return x && x.cls === 'IFCCLASSIFICATION' ? plain(f.args(x)[3]) : ''; }
    /** What an association names, found or made. @returns {string} its reference */
    function make(f, slot, v, base) {
      const system = (name) => { const at = f.all('IFCCLASSIFICATION').find((r) => plain(f.args(r)[3]).toLowerCase() === name.toLowerCase()); return at ? '#' + at.id : f.put('IFCCLASSIFICATION', ['$', '$', '$', quoted(name), '$', '$', '$']); };
      if (slot === 'BPDStatus') return f.put('IFCCLASSIFICATIONREFERENCE', ['$', '$', quoted(v), system(base), '$', '$']);
      if (slot !== 'BPD') {
        const [name, table] = TABLE[slot]; const root = system(name); if (!table) return f.put('IFCCLASSIFICATIONREFERENCE', ['$', quoted(v), '$', root, '$', '$']);
        const at = f.all('IFCCLASSIFICATIONREFERENCE').find((r) => { const a = f.args(r); return a[3] === root && !plain(a[1]) && plain(a[2]) === table; }); return f.put('IFCCLASSIFICATIONREFERENCE', ['$', quoted(v), '$', at ? '#' + at.id : f.put('IFCCLASSIFICATIONREFERENCE', ['$', '$', quoted(table), root, '$', '$']), '$', '$']);
      }
      // A document's reference has a name or the document, never both.
      if (base === DECLARED) return f.put('IFCDOCUMENTREFERENCE', ['$', quoted(v), quoted(DECLARED), '$', '$']);
      const info = f.all('IFCLIBRARYINFORMATION').find((r) => baseOf(plain(f.args(r)[0])) === base); return f.put('IFCLIBRARYREFERENCE', ['$', quoted(v), '$', '$', '$', info ? '#' + info.id : f.put('IFCLIBRARYINFORMATION', [quoted(base), '$', '$', '$', '$', '$'])]);
    }

    return {
      read: (text, o) => look(open(text, 0), o),
      write(text, o) { const f = open(text, Number(o.floor) || 0); if (/^IFC2X/.test(f.schema)) throw new Error('ifc2x3'); const got = move(f); const out = f.text(); return Object.assign(got, { text: out, changed: out !== text }); },
      copy(text, o) { const f = open(text, 0); const got = gather(f, o); return Object.assign(got, { text: f.text() }); },
    };
  }

  D.define('data/bip-places', ['data/datasets', 'data/model', 'data/step-file', 'data/bridge-list', 'platform/storage/idb'], (datasets, model, stepFile, bridgeList, idb) => {
    const NAMES = ['TypeID', 'SystemID', 'BSABe', 'BSABwr', 'ObjectID', 'AFF', 'BPD', 'BPDStatus'];
    /** The form BPD is given in, kept in the browser: 'id', or 'answer' for O, J and N. That there is none (N) is chosen for each model and never kept. */
    const SETTING = 'bip.bpd';
    const ask = (type, bytes, options) => stepFile.ask('bip-places', dataspatiumBipPlacesWorker, type, bytes, options).catch((err) => { throw err.message === 'ifc2x3' ? new Error(D.t('bip.old.schema')) : err; });
    /**
     * The eight properties as a file's places say them. @param {Uint8Array} bytes @param {string[]} classes the elements' classes in upper case (data/bridge-list classesOf)
     * @returns {Promise<{schema: string, writes: boolean, kinds: Array<Record<string, string>>, of: Record<string, number>, all: number, flows: number, loose: number, lacks: Record<string, number>, grouped: number, differ: number, several: number, numeric: number}>}
     *   an object's facts are kinds[of[its STEP id]]; lacks: the objects without each; flows and loose: the installations' parts, and those in no system; grouped: those with a set BIP in the file, differ: where it says
     *   something else; several: with more than one class in a slot, the first is taken; numeric: with a Tag of digits only, most often the drawing program's own id
     */
    const read = (bytes, classes) => ask('read', bytes, { classes });
    /** The facts of the file's sets BIP in the places. @param {Uint8Array} bytes @param {number} [floor] @returns {Promise<{bytes: Uint8Array, left: Array<{name: string, value: string, why: string, n: number}>, written: number, changed: boolean}>} */
    const move = (bytes, floor = 0) => ask('write', bytes, { floor });
    /** A copy with the set. @param {Uint8Array} bytes @param {{classes: string[], bpd?: string, none?: string, keep?: boolean}} options @returns {Promise<{bytes: Uint8Array, objects: number, all: number, lacks: Record<string, number>}>} */
    const copy = (bytes, options) => ask('copy', bytes, options);

    async function fileOf(id) { const own = await model.original(id); if (!own) throw new Error(D.t('model.err.nofile')); return own; }
    async function classesFor(id) { const meta = await datasets.get(id); return bridgeList.classesOf(await D.ensure(['issues'], () => D.require('data/ids-lint')).then((m) => m.tables()), String((meta && meta.model && meta.model.schema) || '')); }
    /** What an export of a model would hold. @param {string} id */
    const look = async (id) => read((await fileOf(id)).bytes, await classesFor(id));
    /** Moves a model's set BIP to the places, an undoable step. @param {string} id @returns {Promise<{left: any[], written: number}>} */
    async function apply(id) {
      const meta = await datasets.get(id); const own = await fileOf(id); const got = await move(own.bytes, Number(meta && meta.model && meta.model.maxId) || 0);
      if (got.changed) await stepFile.adopt(id, got.bytes, own.name, D.t('bip.step', { n: got.written }));
      return { left: got.left, written: got.written };
    }
    const form = async () => ((await idb.getSetting(SETTING, 'id')) === 'answer' ? 'answer' : 'id');
    /** The file for Exportera and Dela (io/export-kinds). @param {string} id @param {{bpd?: string, none?: string, keep?: boolean}} [options] @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id, options = {}) {
      const got = await copy((await fileOf(id)).bytes, { classes: await classesFor(id), bpd: options.bpd || await form(), none: options.none, keep: !!options.keep }); if (!got.objects) throw Object.assign(new Error(D.t('bip.none')), { told: true });
      return { blob: await D.require('platform/turns').blob(got.bytes, 'application/x-step'), note: lackText(got) };
    }
    /** How many objects lack each property, in one sentence; '' when none does. @param {{all: number, lacks: Record<string, number>}} got */
    function lackText(got) { const less = NAMES.filter((n) => got.lacks[n]); return less.length ? D.t('bip.lacks', { all: got.all, list: less.map((n) => `${n} ${got.lacks[n]}`).join(', ') }) : ''; }
    return { NAMES, SETTING, read, move, copy, look, apply, form, make, lackText, kernel: () => dataspatiumBipPlacesWorker(stepFile.kit()) };
  });
})();
