// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The groups of two versions of a model held against each other for Jämför versioner (G533): IfcGroup, IfcZone, the systems, assets and
 * inventories, which are no elements and have no row in the model's table. Read from the files' own records (data/step-pick), one file
 * at a time, and matched on GlobalId, else on class and name found once in each. A group differs in its name, description, object type,
 * long name or PredefinedType, or in its members (IfcRelAssignsToGroup). `compare` takes the templates, schedules and costs of data/plan-diff too (P-2093).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/group-diff', ['data/step-pick'], (stepPick) => {
    /** The classes with the attributes each has after ObjectType. */
    const CLASSES = /** @type {Record<string, [string, string[]]>} */ ({ IFCGROUP: ['IfcGroup', []], IFCZONE: ['IfcZone', ['LongName']], IFCSYSTEM: ['IfcSystem', []], IFCDISTRIBUTIONSYSTEM: ['IfcDistributionSystem', ['LongName', 'PredefinedType']],
      IFCDISTRIBUTIONCIRCUIT: ['IfcDistributionCircuit', ['LongName', 'PredefinedType']], IFCBUILDINGSYSTEM: ['IfcBuildingSystem', ['PredefinedType', 'LongName']], IFCBUILTSYSTEM: ['IfcBuiltSystem', ['PredefinedType', 'LongName']],
      IFCELECTRICALCIRCUIT: ['IfcElectricalCircuit', []], IFCASSET: ['IfcAsset', []], IFCINVENTORY: ['IfcInventory', []] });
    const RELATIONS = ['IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR'];
    /** What is picked of a file (data/step-pick). */
    const WHAT = { classes: Object.keys(CLASSES), names: RELATIONS };
    /** So many members are named in a change; the rest are counted. */
    const NAMED = 10;
    const text = (v) => { const x = v && v.e ? v.e : stepPick.plain(v); return x === null || x === undefined || x === '' ? null : String(x); };

    /**
     * @param {any} got picked records (`WHAT`, alone or with more classes)
     * @returns {Map<string, {guid: string, typ: string, namn: string|null, fields: Record<string, string|null>, lists: {members: Map<string, string>}}>} by GlobalId; members: GlobalId → class and name
     */
    function read(got) {
      const byId = new Map(); const out = new Map(); const records = new Map(got.records.map((r) => [r[0], r]));
      for (const [id, cls, a] of got.records) {
        const def = CLASSES[cls]; const guid = def ? stepPick.plain(a[0]) : null;
        if (!def || typeof guid !== 'string' || out.has(guid)) continue;
        const fields = /** @type {Record<string, string|null>} */ ({ namn: text(a[2]), beskrivning: text(a[3]), objekttyp: text(a[4]) });
        def[1].forEach((name, i) => { fields[name] = text(a[5 + i]); });
        const g = { guid, typ: def[0], namn: fields.namn, fields, lists: { members: new Map() } }; byId.set(id, g); out.set(guid, g);
      }
      for (const [, cls, a] of got.records) {
        if (!RELATIONS.includes(cls)) continue;
        for (const to of stepPick.refsOf(a[6])) for (const id of stepPick.refsOf(a[4])) {
          // A member that is picked itself, such as a task, is among the records and not among the names.
          const g = byId.get(to); const own = byId.get(id); const r = records.get(id); const named = r ? [r[1], stepPick.plain(r[2][0]), stepPick.plain(r[2][2])] : got.names[id];
          if (g && own) g.lists.members.set(own.guid, [own.typ, own.namn].filter(Boolean).join(' '));
          else if (g && named) g.lists.members.set(String(named[1] || '#' + id), String(named[2] || named[0]));
        }
      }
      return out;
    }
    /** What stands once in a version, by class and name. @param {any[]} list @returns {Map<string, any>} */
    function once(list) {
      const out = new Map();
      for (const g of list) if (g.namn) { const k = g.typ + '\u0000' + g.namn; out.set(k, out.has(k) ? null : g); }
      return out;
    }
    /** The lists that lead to elements: a change in one tells their GlobalIds (`guids`), so that they can be shown (P-2098). */
    const LEADS = ['members', 'assigned', 'products'];
    const names = (list) => (list.length ? list.slice(0, NAMED).join(', ') + (list.length > NAMED ? ` … (${list.length})` : '') : null);

    /**
     * @param {Map<string, any>} a this version's groups @param {Map<string, any>} b the other's; `lists` have no order, `order` ([GlobalId, name] of what is nested) has one
     * @param {{remade?: boolean, strict?: boolean}} [how] remade: the files' elements have new GlobalIds, so that members are told by class and name; strict: matched on GlobalId only
     * @returns {{here: number, there: number, onlyHere: any[], onlyThere: any[], changed: any[]}}
     */
    function compare(a, b, how = {}) {
      const pairs = /** @type {Array<[any, any]>} */ ([]); const mine = new Set(); const theirs = new Set();
      const pair = (x, y) => { pairs.push([x, y]); mine.add(x); theirs.add(y); };
      for (const [guid, x] of a) if (b.has(guid)) pair(x, b.get(guid));
      if (!how.strict) {
        const left = once(Array.from(a.values()).filter((x) => !mine.has(x))); const right = once(Array.from(b.values()).filter((y) => !theirs.has(y)));
        for (const [k, x] of left) if (x && right.get(k)) pair(x, right.get(k));
      }
      const none = new Map(); const listOf = (g, name) => g.lists[name] || none;
      const led = (guids) => (guids.length ? { guids } : {});
      const tell = (g, fields) => Object.assign({ id: 0, guid: g.guid, typ: g.typ, namn: g.namn || '', vaning: '' }, fields ? {} : led(LEADS.flatMap((k) => Array.from(listOf(g, k).keys()))), g.lists.under && g.lists.under.size ? { within: Array.from(g.lists.under.values()).join(', ') } : {}, fields ? { fields, moreFields: 0 } : {});
      const lacks = (list, other) => { const has = new Set(how.remade ? other.values() : other.keys()); return Array.from(list).filter(([guid, name]) => !has.has(how.remade ? name : guid)); };
      /** What both nest, in the order of the first. */
      const ordered = (g, other) => { const has = new Set(other.map((x) => x[how.remade ? 1 : 0])); return g.filter((x) => has.has(x[how.remade ? 1 : 0])); };
      const changed = [];
      for (const [x, y] of pairs) {
        const fields = /** @type {any[]} */ ([]);
        for (const name of new Set(Object.keys(x.fields).concat(Object.keys(y.fields)))) if ((x.fields[name] || null) !== (y.fields[name] || null)) fields.push({ name, here: x.fields[name] || null, there: y.fields[name] || null });
        for (const name of new Set(Object.keys(x.lists).concat(Object.keys(y.lists)))) {
          const here = lacks(listOf(x, name), listOf(y, name)); const there = lacks(listOf(y, name), listOf(x, name));
          const lead = (list) => led(LEADS.includes(name) ? list.map(([guid]) => guid) : []); const said = (list) => names(list.map(([, x]) => x));
          if (here.length) fields.push(Object.assign({ name: name + '.here', here: said(here), there: null }, lead(here)));
          if (there.length) fields.push(Object.assign({ name: name + '.there', here: null, there: said(there) }, lead(there)));
        }
        if (x.order && y.order) {
          const here = ordered(x.order, y.order); const there = ordered(y.order, x.order);
          // Told from the first that stands elsewhere, so that a long list shows its difference.
          const from = here.length === there.length ? here.findIndex((v, i) => v[how.remade ? 1 : 0] !== there[i][how.remade ? 1 : 0]) : -1;
          if (from >= 0) fields.push({ name: 'order', here: names(here.slice(from).map((v) => v[1])), there: names(there.slice(from).map((v) => v[1])) });
        }
        if (fields.length) changed.push(tell(x, fields));
      }
      return { here: a.size, there: b.size, onlyHere: Array.from(a.values()).filter((x) => !mine.has(x)).map((x) => tell(x)), onlyThere: Array.from(b.values()).filter((y) => !theirs.has(y)).map((y) => tell(y)), changed };
    }
    /** @param {Uint8Array} bytes */
    const groupsOf = async (bytes) => read(await stepPick.pick(bytes, WHAT));
    return { WHAT, read, groupsOf, compare };
  });
})();
