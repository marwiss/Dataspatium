// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The 19 facts of Trafikverket's bridge list (data/bridge-list) in IFC's own places (P-1582): read from them, written to them, and gathered
 * in the annex's one group in a copy only. No property set of the app's own is written in the model. The places, in IFC4 and IFC 4.3:
 * - Projektnummer: IfcProject.Name, which IfcContext calls a key or number, with the full name in LongName. Konstruktionsnummer: the Name of
 *   the IfcBridge the object stands in; IFC4 has no bridge, and there it is the IfcBuilding's.
 * - Brons huvuddel: the outermost IfcBridgePart the object stands in; in IFC4 an IfcSpatialZone (ObjectType Huvuddel) that references it.
 * - Konstruktionsdel and Konstruktionselement: an IfcClassificationReference with the code and its text, under a reference with the table's name
 *   in the IfcClassification BATMAN.
 * - Ärendenummer and Ärendedatum: the IfcDocumentInformation Skrivelse (Identification, CreationTime). Datum, Rev and Rev-datum: the
 *   IfcDocumentInformation Konstruktionsmodell the object was issued in (CreationTime, Revision, LastRevisionTime).
 * - BMUK, MB and SB: an IfcDocumentReference each of that Name. Databas: an IfcLibraryReference.
 * - Status and Godkänd av: the IfcApproval Godkännande (Status, GivingApproval); Granskad av: the IfcApproval Granskning.
 * - Leverantör and Skapad av: an IfcActor by IfcRelAssignsToActor, in the role SUPPLIER and in one of the name Skapad av. A person is an IfcPerson, which
 *   the review before sharing finds; the actor's own name is never the person's.
 * What many objects share is written once, with one relationship. IFC2X3 is only read: its approvals, dates and roles have other forms.
 * The STEP text is changed in a worker, and all that is not changed stays character for character.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs in a worker of its own; no outer references. @param {any} step data/step-file's text kit */
  function dataspatiumBridgePlacesWorker(step) {
    'use strict';
    const { open, list, ref, plain, quoted, guid, clean } = step;
    const DASH = /^[-–—]$/; const DAY = /^\d{4}-\d\d-\d\d$/;
    /** The facts that share a target, by the slot. */
    const SLOTS = { letter: ['Ärendenummer', 'Ärendedatum'], issue: ['Datum', 'Rev', 'Rev-datum'], BMUK: ['BMUK'], MB: ['MB'], SB: ['SB'], library: ['Databas'], part: ['Konstruktionsdel'], element: ['Konstruktionselement'],
      supplier: ['Leverantör'], creator: ['Skapad av'], review: ['Granskad av'], approval: ['Status', 'Godkänd av'] };
    const SLOT_OF = Object.fromEntries(Object.entries(SLOTS).flatMap(([slot, names]) => names.map((n) => [n, slot])));
    /** The names the targets and the relationships carry, by which they are found again. */
    const WORD = { letter: 'Skrivelse', issue: 'Konstruktionsmodell', BMUK: 'BMUK', MB: 'MB', SB: 'SB', library: 'Databas', part: 'Konstruktionsdel', element: 'Konstruktionselement', supplier: 'Leverantör', creator: 'Skapad av', review: 'Granskning', approval: 'Godkännande' };
    const REL = { IFCRELASSOCIATESDOCUMENT: 5, IFCRELASSOCIATESLIBRARY: 5, IFCRELASSOCIATESCLASSIFICATION: 5, IFCRELASSOCIATESAPPROVAL: 5, IFCRELASSIGNSTOACTOR: 6 };
    const REL_OF = { letter: 'IFCRELASSOCIATESDOCUMENT', issue: 'IFCRELASSOCIATESDOCUMENT', BMUK: 'IFCRELASSOCIATESDOCUMENT', MB: 'IFCRELASSOCIATESDOCUMENT', SB: 'IFCRELASSOCIATESDOCUMENT', library: 'IFCRELASSOCIATESLIBRARY', part: 'IFCRELASSOCIATESCLASSIFICATION', element: 'IFCRELASSOCIATESCLASSIFICATION',
      supplier: 'IFCRELASSIGNSTOACTOR', creator: 'IFCRELASSIGNSTOACTOR', review: 'IFCRELASSOCIATESAPPROVAL', approval: 'IFCRELASSOCIATESAPPROVAL' };
    // ---- the places ----------------------------------------------------------------------------------------------------------
    /** A date of an IfcDateTime. */ const dayOf = (raw) => plain(raw).slice(0, 10);
    const timeOf = (v) => (DAY.test(v) ? `'${v}T00:00:00'` : '$');
    /** Whether a name is a number or a key and not a word: IfcProject and the bridge often have their name there. */
    const isNumber = (v) => /\d/.test(v) && !/\s/.test(v);

    /** @param {any} f open's */
    function placesIn(f) {
      const old = /^IFC2X/.test(f.schema); const bridges = /^IFC4X/.test(f.schema);
      const project = f.all('IFCPROJECT')[0] || null; const owner = project ? f.args(project)[1] : '$';
      /** Who has whom: containment, aggregation and nesting, by the part. */
      const inside = new Map(); const whole = new Map(); const type = new Map();
      for (const r of f.all('IFCRELCONTAINEDINSPATIALSTRUCTURE')) { const a = f.args(r); for (const x of list(a[4])) inside.set(ref(x), { rel: r, by: ref(a[5]) }); }
      for (const cls of ['IFCRELAGGREGATES', 'IFCRELNESTS']) for (const r of f.all(cls)) { const a = f.args(r); for (const x of list(a[5])) if (!whole.has(ref(x))) whole.set(ref(x), ref(a[4])); }
      for (const r of f.all('IFCRELDEFINESBYTYPE')) { const a = f.args(r); for (const x of list(a[4])) type.set(ref(x), ref(a[5])); }
      const up = (id) => { const c = inside.get(id); return c ? c.by : whole.get(id) || 0; };
      /** What the object stands in, from the nearest: records. */
      const chain = (id) => { const out = []; const seen = new Set([id]); for (let x = up(id); x && !seen.has(x) && f.get(x); x = up(x)) { seen.add(x); out.push(f.get(x)); } return out; };
      const homeOf = (id) => chain(id).find((r) => (bridges ? /^IFC(BRIDGE|FACILITY)$/ : /^IFCBUILDING$/).test(r.cls)) || null;
      const numberOf = (r) => { const v = r ? plain(f.args(r)[2]) : ''; return isNumber(v) ? v : ''; };
      const nameOf = (r) => { const a = f.args(r); return plain(a[7]) || plain(a[2]); };

      function person(id) {
        const r = f.get(id); if (!r) return ''; const a = f.args(r);
        if (r.cls === 'IFCPERSON') return [...list(a[4]).map(plain), plain(a[2]), ...list(a[3]).map(plain), plain(a[1]), ...list(a[5]).map(plain)].filter(Boolean).join(' ') || plain(a[0]);
        if (r.cls === 'IFCPERSONANDORGANIZATION') return person(ref(a[0]));
        return r.cls === 'IFCORGANIZATION' ? plain(a[1]) : '';
      }
      /** The slot a relationship is of and the facts of its target, or null for one that has none of them; `loose` one that is not the app's own form, read when there is no other and never changed. */
      function read1(rel) {
        const a = f.args(rel); const t = f.get(ref(a[REL[rel.cls]])); if (!t) return null; const b = f.args(t); const said = plain(a[2]); const name = plain(b[2]); const is = (slot, v) => v.toLowerCase() === WORD[slot].toLowerCase();
        if (t.cls === 'IFCDOCUMENTINFORMATION') {
          const title = plain(b[1]);
          if (is('letter', title) || /^TRVAT\b/i.test(plain(b[0]))) return { slot: 'letter', facts: { 'Ärendenummer': plain(b[0]), 'Ärendedatum': dayOf(b[10]) }, loose: !is('letter', title) };
          if (is('issue', title)) { const rev = plain(b[7]); return { slot: 'issue', facts: { Datum: dayOf(b[10]), Rev: rev, 'Rev-datum': dayOf(b[11]) || (DASH.test(rev) ? rev : '') } }; }
          const kind = ['BMUK', 'MB', 'SB'].find((s) => is(s, title) || is(s, said)); return kind ? { slot: kind, facts: { [kind]: plain(b[0]) || plain(b[3]) } } : null;
        }
        if (t.cls === 'IFCDOCUMENTREFERENCE') { const kind = ['BMUK', 'MB', 'SB'].find((s) => is(s, name) || is(s, said)); return kind ? { slot: kind, facts: { [kind]: plain(b[1]) || plain(b[0]) } } : null; }
        if (t.cls === 'IFCLIBRARYREFERENCE') return is('library', name) || is('library', said) ? { slot: 'library', facts: { Databas: plain(b[1]) || plain(b[0]) } } : null;
        if (t.cls === 'IFCLIBRARYINFORMATION') return is('library', said) ? { slot: 'library', facts: { Databas: plain(b[4]) || plain(b[0]) } } : null;
        if (t.cls === 'IFCCLASSIFICATIONREFERENCE') {
          let slot = ['part', 'element'].find((s) => is(s, said)) || ''; let root = false; const seen = new Set();
          for (let x = f.get(ref(b[3])); x && !seen.has(x.id); x = x.cls === 'IFCCLASSIFICATIONREFERENCE' ? f.get(ref(f.args(x)[3])) : null) { seen.add(x.id); const c = f.args(x); if (x.cls === 'IFCCLASSIFICATION') root = /batman/i.test(plain(c[3])); else if (!slot) slot = ['part', 'element'].find((s) => is(s, plain(c[2]))) || ''; }
          return root && slot ? { slot, facts: { [SLOTS[slot][0]]: [plain(b[1]), name].filter(Boolean).join(' ') } } : null;
        }
        if (t.cls === 'IFCAPPROVAL') { const n = plain(b[1]) || said; const who = person(ref(b[8])); return /^(gransk|review)/i.test(n) ? { slot: 'review', facts: { 'Granskad av': who }, loose: !is('review', n) } : /^(godk|approv)/i.test(n) ? { slot: 'approval', facts: { Status: plain(b[4]), 'Godkänd av': who }, loose: !is('approval', n) } : null; }
        if (t.cls === 'IFCACTOR') {
          const r = f.get(ref(a[7])); const c = r ? f.args(r) : []; const role = c[0] === '.USERDEFINED.' ? plain(c[1]) : c[0] || '';
          if (is('creator', role) || is('creator', said)) return { slot: 'creator', facts: { 'Skapad av': person(ref(b[5])) } };
          return is('supplier', said) || role === '.SUPPLIER.' ? { slot: 'supplier', facts: { 'Leverantör': person(ref(b[5])) }, loose: !is('supplier', said) } : null;
        }
        return null;
      }
      /** The slots' relationships, and what each object has by them. */
      const rels = []; const has = new Map();
      if (!old) for (const cls of Object.keys(REL)) for (const r of f.all(cls)) {
        const got = read1(r); if (!got) continue; const a = f.args(r); rels.push({ rel: r, slot: got.slot, facts: got.facts, target: a[REL[cls]], key: keyOf(got.slot, got.facts), loose: got.loose });
        for (const x of list(a[4])) { const id = ref(x); let own = has.get(id); if (!own) { own = {}; has.set(id, own); } if (!own[got.slot] || (own[got.slot].loose && !got.loose)) own[got.slot] = got; }
      }
      const mine = rels.filter((x) => !x.loose);
      const zones = new Map();
      if (!bridges && !old) for (const r of f.all('IFCRELREFERENCEDINSPATIALSTRUCTURE')) { const a = f.args(r); const z = f.get(ref(a[5])); if (z && z.cls === 'IFCSPATIALZONE' && plain(f.args(z)[4]).toLowerCase() === 'huvuddel') for (const x of list(a[4])) if (!zones.has(ref(x))) zones.set(ref(x), { rel: r, zone: z }); }
      /** The facts an object has in the places. @param {number} id @returns {Record<string, string>} */
      function factsOf(id) {
        const out = {}; if (old) return out; const own = Object.assign({}, has.get(type.get(id) || 0), has.get(id));
        for (const slot of Object.keys(own)) for (const [n, v] of Object.entries(own[slot].facts)) if (v) out[n] = v;
        const number = numberOf(project); if (number) out.Projektnummer = number;
        const built = numberOf(homeOf(id)); if (built) out.Konstruktionsnummer = built;
        const main = bridges ? chain(id).filter((r) => /^IFC(BRIDGE|FACILITY)PART(COMMON)?$/.test(r.cls)).pop() : (zones.get(id) || {}).zone; const said = main ? nameOf(main) : ''; if (said) out['Brons huvuddel'] = said;
        return out;
      }
      return { old, bridges, project, owner, inside, whole, chain, homeOf, type, zones, rels: mine, factsOf, nameOf };
    }
    function keyOf(slot, facts) { return slot + '|' + SLOTS[slot].map((n) => clean(facts[n]).toLowerCase()).join('|'); }

    /** The property sets that hold the facts: those of the name, and those with five of them or more. @param {any} f @param {string[]} names @param {string} [group] */
    function setsOf(f, names, group) {
      const known = new Set(names); const sets = new Map(); const by = new Map();
      for (const r of f.all('IFCPROPERTYSET')) {
        const a = f.args(r); const values = list(a[4]).map((x) => { const p = f.get(ref(x)); const b = p && p.cls === 'IFCPROPERTYSINGLEVALUE' ? f.args(p) : null; return { ref: x, name: b ? plain(b[0]) : '', value: b ? plain(b[2]) : '' }; }).filter((x) => known.has(x.name));
        if (values.length && (plain(a[2]) === group || values.length >= 5)) sets.set(r.id, { set: r, name: plain(a[2]), values, users: [], rels: [] });
      }
      for (const r of f.all('IFCRELDEFINESBYPROPERTIES')) { const a = f.args(r); const s = sets.get(ref(a[5])); if (s) { s.rels.push(r); for (const x of list(a[4])) { const id = ref(x); s.users.push(id); by.set(id, (by.get(id) || []).concat([s])); } } }
      return { sets, by };
    }
    /** Takes facts out of a property set, and the set with its relationships when nothing is left in it. */
    function strip(f, s, gone) {
      const a = f.args(s.set); const take = new Set(s.values.filter((x) => gone(x.name)).map((x) => x.ref)); if (!take.size) return []; const left = list(a[4]).filter((x) => !take.has(x));
      if (left.length) { a[4] = `(${left.join(',')})`; f.set(s.set, a); } else { for (const r of s.rels) f.drop(r); f.drop(s.set); }
      return Array.from(take, ref);
    }

    /**
     * Writes facts in the places. @param {any} f @param {{changes: Array<{ids: number[], facts: Record<string, string>}>, names: string[], title: string, from?: string}} o
     *   title: what the issued model is called in its register; from: the group whose facts go once they are in the places
     * @returns {{left: any[], written: number}} left: what found no place, {name, value, why, n}
     */
    function write(f, o) {
      const p = placesIn(f); const want = new Map(); const left = new Map(); let written = 0; const loose = [];
      const leave = (_id, name, value, why) => { const key = [name, value, why].join('|'); const x = left.get(key) || { name, value, why, n: 0 }; x.n++; left.set(key, x); };
      for (const c of o.changes) for (const id of c.ids) if (f.get(id)) want.set(id, Object.assign(want.get(id) || {}, c.facts));
      const has = (id, name) => Object.prototype.hasOwnProperty.call(want.get(id), name);

      // One value for all: the project's number, and the bridge's.
      const naming = (name, of) => {
        const by = new Map();
        for (const id of want.keys()) if (has(id, name)) { const r = of(id); const v = clean(want.get(id)[name]); if (!r) { if (v) leave(id, name, v, 'bridge'); continue; } if (!by.has(r)) by.set(r, []); by.get(r).push([id, v]); }
        for (const [r, all] of by) {
          const a = f.args(r); const was = plain(a[2]); const long = 'IFCPROJECT' === r.cls ? 5 : 7; const count = new Map(); for (const [, v] of all) count.set(v, (count.get(v) || 0) + 1);
          const value = Array.from(count).sort((x, y) => y[1] - x[1])[0][0];
          for (const [id, v] of all) if (v !== value) leave(id, name, v, 'one');
          if (value === (isNumber(was) ? was : '')) continue;
          if (!isNumber(value)) { for (const [id, v] of all) if (v === value) leave(id, name, v, 'number'); continue; }
          if (was && !isNumber(was) && !plain(a[long])) a[long] = a[2];
          a[2] = quoted(value); f.set(r, a); written += all.length;
        }
      };
      naming('Projektnummer', () => p.project); naming('Konstruktionsnummer', p.homeOf);

      // The bridge's part: where the object stands (IFC 4.3), or the zone that names it (IFC4).
      const moves = new Map();
      for (const id of want.keys()) if (has(id, 'Brons huvuddel')) {
        const v = clean(want.get(id)['Brons huvuddel']); if (v === (p.factsOf(id)['Brons huvuddel'] || '')) continue; const home = p.homeOf(id);
        if (!home) { leave(id, 'Brons huvuddel', v, 'bridge'); continue; }
        if (p.bridges && !p.inside.has(id)) { const top = p.whole.get(id); const lead = top && want.get(top); if (!lead || clean(lead['Brons huvuddel']) !== v) leave(id, 'Brons huvuddel', v, 'whole'); else written++; continue; }
        const key = home.id + '|' + v; if (!moves.has(key)) moves.set(key, { home, v, ids: [] }); moves.get(key).ids.push(id);
      }
      for (const { home, v, ids } of moves.values()) {
        const relOf = (id) => (p.bridges ? p.inside.get(id) : p.zones.get(id)); const cls = p.bridges ? 'IFCRELCONTAINEDINSPATIALSTRUCTURE' : 'IFCRELREFERENCEDINSPATIALSTRUCTURE';
        for (const id of ids) { const was = relOf(id); if (was) { const a = f.args(was.rel); const rest = list(a[4]).filter((x) => ref(x) !== id); if (rest.length) { a[4] = `(${rest.join(',')})`; f.set(was.rel, a); } else f.drop(was.rel); } }
        written += ids.length; let target = p.bridges ? '#' + home.id : '';
        if (v) {
          const same = (r) => p.nameOf(r).toLowerCase() === v.toLowerCase(); const part = f.all(p.bridges ? 'IFCBRIDGEPART' : 'IFCSPATIALZONE').find((r) => same(r) && (p.bridges ? p.chain(r.id)[0] === home || (p.whole.get(r.id) === home.id) : plain(f.args(r)[4]).toLowerCase() === 'huvuddel'));
          if (part) target = '#' + part.id;
          else if (p.bridges) {
            const on = f.args(home)[5]; const origin = f.put('IFCAXIS2PLACEMENT3D', [f.put('IFCCARTESIANPOINT', ['(0.,0.,0.)']), '$', '$']); const place = f.put('IFCLOCALPLACEMENT', [on, origin]);
            target = f.put('IFCBRIDGEPART', [guid(), p.owner, quoted(v), '$', '$', place, '$', '$', '.PARTIAL.', '.NOTDEFINED.', /^underbyggnad$/i.test(v) ? '.SUBSTRUCTURE.' : /^överbyggnad$/i.test(v) ? '.SUPERSTRUCTURE.' : '.NOTDEFINED.']); f.put('IFCRELAGGREGATES', [guid(), p.owner, '$', '$', '#' + home.id, `(${target})`]); p.whole.set(ref(target), home.id);
            // The new part lies where the bridge does, so what was placed from the bridge is placed from the part and stays where it stands.
            for (const id of ids) { const l = f.get(ref(f.args(f.get(id))[5])); if (l && l.cls === 'IFCLOCALPLACEMENT') { const a = f.args(l); if (a[0] === on && on !== '$') { a[0] = place; f.set(l, a); } } }
          } else {
            target = f.put('IFCSPATIALZONE', [guid(), p.owner, quoted(v), '$', "'Huvuddel'", '$', '$', '$', '.USERDEFINED.']); f.put(cls, [guid(), p.owner, '$', '$', `(${target})`, '#' + home.id]);
          }
        }
        if (!target) continue;
        const there = f.all(cls).find((r) => f.args(r)[5] === target); const refs = ids.map((id) => '#' + id);
        if (there) { const a = f.args(there); a[4] = `(${list(a[4]).concat(refs).join(',')})`; f.set(there, a); } else f.put(cls, [guid(), p.owner, '$', '$', `(${refs.join(',')})`, target]);
      }

      // The slots: the objects leave what they had and join what they are to have, found or made.
      for (const slot of Object.keys(SLOTS)) {
        const groups = new Map(); const leaving = new Set();
        for (const id of want.keys()) {
          if (!SLOTS[slot].some((n) => has(id, n))) continue; const now = p.factsOf(id); const next = {}; let same = true;
          for (const n of SLOTS[slot]) { next[n] = has(id, n) ? clean(want.get(id)[n]) : now[n] || ''; }
          for (const n of SLOTS[slot]) if (/datum$/i.test(n) && next[n] && !DAY.test(next[n]) && !(n === 'Rev-datum' && DASH.test(next[n]) && DASH.test(next.Rev))) { if (has(id, n)) leave(id, n, next[n], 'date'); next[n] = now[n] || ''; }
          if (slot === 'letter' && next['Ärendedatum'] && !next['Ärendenummer']) { if (has(id, 'Ärendedatum')) leave(id, 'Ärendedatum', next['Ärendedatum'], 'letter'); next['Ärendedatum'] = ''; }
          for (const n of SLOTS[slot]) if (next[n] !== (now[n] || '')) { same = false; written++; }
          if (same) continue; leaving.add(id); if (!SLOTS[slot].some((n) => next[n])) continue;
          const key = keyOf(slot, next); if (!groups.has(key)) groups.set(key, { facts: next, ids: [] }); groups.get(key).ids.push(id);
        }
        if (!leaving.size) continue;
        for (const x of p.rels) if (x.slot === slot && f.get(x.rel.id)) {
          const a = f.args(x.rel); const all = list(a[4]); const rest = all.filter((y) => !leaving.has(ref(y))); if (rest.length === all.length) continue;
          if (rest.length) { a[4] = `(${rest.join(',')})`; f.set(x.rel, a); } else { f.drop(x.rel); loose.push(ref(x.target)); if (x.rel.cls === 'IFCRELASSIGNSTOACTOR') loose.push(ref(a[7])); }
        }
        for (const [key, { facts, ids }] of groups) {
          const there = p.rels.find((x) => x.key === key && f.get(x.rel.id)); const refs = ids.map((id) => '#' + id);
          if (there) { const a = f.args(there.rel); a[4] = `(${Array.from(new Set(list(a[4]).concat(refs))).join(',')})`; f.set(there.rel, a); continue; }
          const made = p.rels.find((x) => x.key === key); const target = made ? made.target : make(f, p, slot, facts, o); const head = [guid(), p.owner, quoted(WORD[slot]), '$', `(${refs.join(',')})`];
          if (REL_OF[slot] === 'IFCRELASSIGNSTOACTOR') f.put(REL_OF[slot], head.concat(['$', target, f.put('IFCACTORROLE', slot === 'supplier' ? ['.SUPPLIER.', '$', '$'] : ['.USERDEFINED.', quoted(WORD.creator), '$'])]));
          else f.put(REL_OF[slot], head.concat([target]));
        }
      }

      if (o.from) {
        // A fact leaves the set when the places say the same of all who have it; what found no place, or stands there otherwise, stays.
        const { sets } = setsOf(f, o.names, o.from); const now = placesIn(f); const bare = (v) => clean(v).replace(/\s+/g, ' ');
        // A set of a type speaks for the type's objects, and leaves the type with its last fact (P-1367).
        const types = new Map(); for (const [id, t] of now.type) if (f.get(t)) for (const x of list(f.args(f.get(t))[5])) { const s = sets.get(ref(x)); if (!s) continue; if (!types.has(s)) types.set(s, new Set()); types.get(s).add(t); s.users.push(id); }
        for (const s of sets.values()) if (s.name === o.from && s.users.length) {
          const all = s.users.map((id) => now.factsOf(id)); const said = Object.fromEntries(s.values.map((x) => [x.name, bare(x.value)]));
          loose.push(...strip(f, s, (name) => !said[name] || all.every((x) => bare(x[name]) === said[name])));
          if (!f.get(s.set.id)) for (const t of types.get(s) || []) { const r = f.get(t); const a = f.args(r); const rest = list(a[5]).filter((x) => ref(x) !== s.set.id); a[5] = rest.length ? `(${rest.join(',')})` : '$'; f.set(r, a); }
        }
      }
      f.sweep(loose);
      return { left: Array.from(left.values()), written };
    }
    /** A new target of a slot. @returns {string} its reference */
    function make(f, p, slot, facts, o) {
      const v = clean(facts[SLOTS[slot][0]]); const web = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(v);
      const whoIs = (name) => { const words = name.split(/\s+/); const family = words.pop() || ''; const given = words.join(' '); const at = f.all('IFCPERSON').find((r) => { const a = f.args(r); return plain(a[1]) === family && plain(a[2]) === given && !plain(a[0]) && a.slice(3).every((x) => x === '$'); }); return at ? '#' + at.id : f.put('IFCPERSON', ['$', quoted(family), quoted(given), '$', '$', '$', '$', '$']); };
      if (slot === 'letter') return f.put('IFCDOCUMENTINFORMATION', [quoted(v), quoted(WORD.letter), ...Array(8).fill('$'), timeOf(facts['Ärendedatum']), ...Array(6).fill('$')]);
      if (slot === 'issue') return f.put('IFCDOCUMENTINFORMATION', [quoted(clean(o.title) || WORD.issue), quoted(WORD.issue), '$', '$', '$', '$', '$', quoted(facts.Rev), '$', '$', timeOf(facts.Datum), timeOf(facts['Rev-datum']), '$', '$', '$', '$', '$']);
      if (slot === 'BMUK' || slot === 'MB' || slot === 'SB') return f.put('IFCDOCUMENTREFERENCE', [web ? quoted(v) : '$', web ? '$' : quoted(v), quoted(WORD[slot]), '$', '$']);
      if (slot === 'library') return f.put('IFCLIBRARYREFERENCE', [web ? quoted(v) : '$', web ? '$' : quoted(v), quoted(WORD.library), '$', '$', '$']);
      if (slot === 'part' || slot === 'element') {
        const system = f.all('IFCCLASSIFICATION').find((r) => /batman/i.test(plain(f.args(r)[3]))); const root = system ? '#' + system.id : f.put('IFCCLASSIFICATION', [quoted('Trafikverket'), '$', '$', quoted('BATMAN'), '$', '$', '$']);
        const table = f.all('IFCCLASSIFICATIONREFERENCE').find((r) => { const a = f.args(r); return a[3] === root && !plain(a[1]) && plain(a[2]) === WORD[slot]; }); const under = table ? '#' + table.id : f.put('IFCCLASSIFICATIONREFERENCE', ['$', '$', quoted(WORD[slot]), root, '$', '$']);
        const m = /^(\S*\d\S*)\s+(\S[\s\S]*)$/.exec(v); return f.put('IFCCLASSIFICATIONREFERENCE', ['$', m ? quoted(m[1]) : '$', quoted(m ? m[2] : v), under, '$', '$']);
      }
      if (slot === 'supplier') {
        const org = f.all('IFCORGANIZATION').find((r) => plain(f.args(r)[1]).toLowerCase() === v.toLowerCase()); const own = org ? '#' + org.id : f.put('IFCORGANIZATION', ['$', quoted(v), '$', '$', '$']);
        const actor = f.all('IFCACTOR').find((r) => f.args(r)[5] === own); return actor ? '#' + actor.id : f.put('IFCACTOR', [guid(), p.owner, quoted(v), '$', '$', own]);
      }
      if (slot === 'creator') return f.put('IFCACTOR', [guid(), p.owner, quoted(WORD.creator), '$', '$', whoIs(v)]);
      const who = clean(facts[slot === 'review' ? 'Granskad av' : 'Godkänd av']);
      return f.put('IFCAPPROVAL', ['$', quoted(WORD[slot]), '$', '$', quoted(clean(facts.Status)), '$', '$', '$', who ? whoIs(who) : '$']);
    }

    /**
     * The annex's group on every object with a fact: what the places say, and what only a property set says. The facts leave the sets they were in.
     * @param {any} f @param {{group: string, names: string[], classes: string[]}} o @returns {{objects: number, whole: number, all: number}}
     */
    function gather(f, o) {
      const p = placesIn(f); const { sets, by } = setsOf(f, o.names, o.group); const rows = new Map(); let objects = 0; let whole = 0; let all = 0; const loose = [];
      const ofType = (id) => { const t = f.get(p.type.get(id) || 0); return t ? list(f.args(t)[5]).map((x) => sets.get(ref(x))).filter(Boolean) : []; };
      for (const cls of o.classes) for (const r of f.all(cls)) {
        all++; const facts = {}; for (const s of ofType(r.id).concat(by.get(r.id) || [])) for (const x of s.values) if (x.value) facts[x.name] = x.value;
        Object.assign(facts, p.factsOf(r.id)); const said = o.names.filter((n) => facts[n]).map((n) => [n, facts[n]]); if (!said.length) continue;
        objects++; if (said.length === o.names.length) whole++; const key = JSON.stringify(said); const same = rows.get(key); if (same) same.push(r.id); else rows.set(key, [r.id]);
      }
      const taken = new Set(Array.from(rows.values()).flat());
      for (const s of sets.values()) {
        if (!s.users.length) continue; if (s.users.every((id) => taken.has(id))) { loose.push(...strip(f, s, () => true)); continue; }
        // One that others have too stays theirs, and the objects of the list leave it.
        if (s.values.length === list(f.args(s.set)[4]).length) for (const r of s.rels) { const a = f.args(r); const rest = list(a[4]).filter((x) => !taken.has(ref(x))); if (rest.length) { a[4] = `(${rest.join(',')})`; f.set(r, a); } else f.drop(r); }
      }
      for (const [key, ids] of rows) {
        const props = JSON.parse(key).map(([n, v]) => f.put('IFCPROPERTYSINGLEVALUE', [quoted(n), '$', `${v.length > 255 ? 'IFCTEXT' : 'IFCLABEL'}(${quoted(v)})`, '$']));
        const set = f.put('IFCPROPERTYSET', [guid(), p.owner, quoted(o.group), '$', `(${props.join(',')})`]); f.put('IFCRELDEFINESBYPROPERTIES', [guid(), p.owner, '$', '$', `(${ids.map((id) => '#' + id).join(',')})`, set]);
      }
      f.sweep(loose); return { objects, whole, all };
    }

    const kernel = {
      /** What the places say of the objects of the classes, equal ones once. */
      read(text, o) {
        const f = open(text, 0); const p = placesIn(f); const kinds = []; const at = new Map(); const of = {}; const homes = {};
        for (const cls of o.classes) for (const r of f.all(cls)) { const facts = p.factsOf(r.id); const key = JSON.stringify(facts); if (!at.has(key)) { at.set(key, kinds.length); kinds.push(facts); } of[r.id] = at.get(key); const home = p.homeOf(r.id); homes[r.id] = home ? home.id : 0; }
        return { schema: f.schema, writes: !p.old, kinds, of, homes };
      },
      write(text, o) { const f = open(text, Number(o.floor) || 0); if (/^IFC2X/.test(f.schema)) throw new Error('ifc2x3'); const got = write(f, o); const out = f.text(); return Object.assign(got, { text: out, changed: out !== text }); },
      copy(text, o) { const f = open(text, 0); const got = gather(f, o); return Object.assign(got, { text: f.text() }); },
    };
    return kernel;
  }

  D.define('data/bridge-places', ['data/datasets', 'data/model', 'data/step-file'], (datasets, model, stepFile) => {
    const ask = (type, bytes, options) => stepFile.ask('bridge-places', dataspatiumBridgePlacesWorker, type, bytes, options).catch((err) => { throw err.message === 'ifc2x3' ? new Error(D.t('bridgelist.old.schema')) : err; });
    /** @param {Uint8Array} bytes @param {string[]} classes @returns {Promise<{schema: string, writes: boolean, kinds: Array<Record<string, string>>, of: Record<string, number>, homes: Record<string, number>}>} */
    const read = (bytes, classes) => ask('read', bytes, { classes });
    /** @param {Uint8Array} bytes @param {{changes: Array<{ids: number[], facts: Record<string, string>}>, names: string[], title: string, from?: string, floor?: number}} options @returns {Promise<{bytes: Uint8Array, left: Array<{name: string, value: string, why: string, n: number}>, written: number, changed: boolean}>} */
    const write = (bytes, options) => ask('write', bytes, options);
    /** @param {Uint8Array} bytes @param {{group: string, names: string[], classes: string[]}} options @returns {Promise<{bytes: Uint8Array, objects: number, whole: number, all: number}>} */
    const copy = (bytes, options) => ask('copy', bytes, options);

    /**
     * Writes facts in the model's places: an undoable step (`ifc_facts`, in the history but in no recipe, for the facts may be names).
     * @param {string} id @param {Array<{ids: number[], facts: Record<string, string>}>} changes @param {{names: string[], from?: string}} options @returns {Promise<{left: any[], written: number}>}
     */
    async function apply(id, changes, options) {
      const meta = await datasets.get(id); const own = await model.original(id); if (!own || !meta) throw new Error(D.t('model.err.nofile'));
      const got = await write(own.bytes, { changes, names: options.names, from: options.from, title: String(meta.name || ''), floor: Number(meta.model && meta.model.maxId) || 0 });
      if (got.changed) await stepFile.adopt(id, got.bytes, own.name, D.t('bridgelist.step', { n: new Set(changes.flatMap((c) => c.ids)).size }));
      return { left: got.left, written: got.written };
    }
    return { read, write, copy, apply, kernel: () => dataspatiumBridgePlacesWorker(stepFile.kit()) };
  });
})();
