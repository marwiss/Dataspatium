// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the work of an IFC model takes and what is aimed at (P-765), read from the file's records (data/step-pick) in the shape of the
 * core's resource_facts and objective_facts: the resources with their hours, usage, quantity, unit costs and tasks, and the objectives
 * with their metrics and the objects they hold for. An objective has no GlobalId in IFC: its id is the STEP id. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-resources', ['data/step-pick', 'data/model-basis'], (stepPick, basis) => {
    const { refsOf, enumOf, plain } = stepPick;
    /** The kinds as the steps name them. */
    const KINDS = { IFCLABORRESOURCE: 'labor', IFCCONSTRUCTIONEQUIPMENTRESOURCE: 'equipment', IFCCONSTRUCTIONMATERIALRESOURCE: 'material', IFCCONSTRUCTIONPRODUCTRESOURCE: 'product', IFCCREWRESOURCE: 'crew', IFCSUBCONTRACTRESOURCE: 'subcontract' };
    /** The steps' units: the kind and one of it in SI. */
    const UNITS = { m: ['LENGTHUNIT', 1], m2: ['AREAUNIT', 1], m3: ['VOLUMEUNIT', 1], kg: ['MASSUNIT', 1], t: ['MASSUNIT', 1000], h: ['TIMEUNIT', 3600], d: ['TIMEUNIT', 86400] };
    const QUANTITY = { IFCQUANTITYLENGTH: 'm', IFCQUANTITYAREA: 'm2', IFCQUANTITYVOLUME: 'm3', IFCQUANTITYWEIGHT: 'kg', IFCQUANTITYTIME: 'h' };
    const WHAT = { classes: ['IFCPROJECT', 'IFCUNITASSIGNMENT', 'IFCTASK', 'IFCRELNESTS', 'IFCRELASSIGNSTOPROCESS', 'IFCOBJECTIVE', 'IFCEXTERNALREFERENCERELATIONSHIP'].concat(Object.keys(KINDS)),
      follow: ['IFCRESOURCETIME', 'IFCCOSTVALUE', 'IFCAPPLIEDVALUE', 'IFCQUANTITYCOUNT', 'IFCQUANTITYNUMBER', 'IFCMETRIC', 'IFCREFERENCE', 'IFCORGANIZATION', 'IFCPERSONANDORGANIZATION', 'IFCDOCUMENTREFERENCE', 'IFCDOCUMENTINFORMATION'].concat(Object.keys(QUANTITY), basis.UNITS), names: ['IFCRELASSOCIATESCONSTRAINT'] };
    const tidy = (v) => Number(v.toPrecision(12)) + 0;
    /** An ISO 8601 duration in hours; null for one with years or months. @param {any} text */
    function hoursOf(text) {
      const got = /^P(?:([\d.]+)W)?(?:([\d.]+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?)?$/.exec(String(text || ''));
      return got && got.slice(1).some(Boolean) ? tidy([168, 24, 1, 1 / 60, 1 / 3600].reduce((n, k, i) => n + (Number(got[i + 1]) || 0) * k, 0)) : null;
    }
    /**
     * @typedef {{id: string, name: string|null, identification: string|null, description: string|null, kind: string, predefined_type: string|null, parent: string|null, tasks: string[], work: number|null, usage: number|null, actual_work: number|null, completion: number|null, quantity: {value: number, unit: string|null}|null, costs: any[]}} Resource
     * @typedef {{id: number, name: string|null, description: string|null, source: string|null, grade: string|null, qualifier: string|null, aggregator: string|null, intent: string|null, creating_actor: string|null, standard: {identification: string|null, name: string|null, edition: string|null, location: string|null, status: string|null}|null, metrics: any[], objects: string[]}} Objective
     */
    /** The resources and the objectives of picked records. @param {any} got @returns {{schema: string, currency: string, resources: Resource[], own: Record<string, {step: number, start: string|null, finish: string|null}>, objectives: Objective[], tasks: Array<{id: string, name: string}>, names: Record<string, {id: number, name: string}>}} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r])); const of = (cls) => got.records.filter((r) => r[1] === cls);
      const old = String(got.schema).startsWith('IFC2X'); const unit = basis.unitsOf(got.records); const project = basis.assigned(got.records);
      const text = (v) => { const x = plain(v); return x === null || x === '' ? null : String(x); }; const num = (v) => (typeof plain(v) === 'number' ? plain(v) : null);
      const rec = (v) => byId.get(refsOf(v)[0]) || null;
      const named = (u) => (u && u.factor !== null ? Object.keys(UNITS).find((k) => UNITS[k][0] === u.kind && Math.abs(UNITS[k][1] - u.factor) <= 1e-9 * u.factor) || null : null);
      /** An IfcMeasureWithUnit as {value, unit}. */
      const measure = (r) => ({ value: plain(r[2][0]), unit: named(unit(refsOf(r[2][1])[0])) });
      const quantityOf = (r) => {
        if (!r) return null;
        if (r[1] === 'IFCMEASUREWITHUNIT') return measure(r);
        if (r[1] === 'IFCQUANTITYCOUNT') return { value: num(r[2][3]) || 0, unit: 'pcs' };
        const name = QUANTITY[r[1]];
        if (!name) return null;
        const u = refsOf(r[2][2]).length ? unit(refsOf(r[2][2])[0]) : project.find((x) => x.kind === UNITS[name][0]);
        return { value: tidy((num(r[2][3]) || 0) * (u && u.factor ? u.factor : 1) / UNITS[name][1]), unit: name };
      };
      const records = got.records.filter((r) => KINDS[r[1]]);
      const parents = new Map(); const tasks = new Map();
      for (const [, , a] of of('IFCRELNESTS')) for (const id of refsOf(a[5])) parents.set(id, refsOf(a[4])[0]);
      for (const [, , a] of of('IFCRELASSIGNSTOPROCESS')) { const t = rec(a[6]); if (t && t[1] === 'IFCTASK') for (const id of refsOf(a[4])) tasks.set(id, (tasks.get(id) || []).concat(text(t[2][0]))); }
      const resources = records.map(([id, cls, a]) => {
        const time = old ? null : rec(a[7]); const parent = byId.get(parents.get(id));
        return { id: text(a[0]) || '', name: text(a[2]), identification: text(a[5]), description: text(a[3]), kind: KINDS[cls], predefined_type: old ? null : enumOf(a[10]), parent: parent ? text(parent[2][0]) : null, tasks: tasks.get(id) || [],
          work: time ? hoursOf(plain(time[2][3])) : null, usage: time ? num(time[2][4]) : null, actual_work: time ? hoursOf(plain(time[2][11])) : null, completion: time ? num(time[2][17]) : null, quantity: quantityOf(rec(a[old ? 8 : 9])),
          costs: (old ? [] : refsOf(a[8])).map((x) => byId.get(x)).filter(Boolean).map((v) => { const b = rec(v[2][3]); return { amount: num(v[2][2]), category: text(v[2][6]), unit_basis: b ? measure(b) : null }; }) };
      });
      /** The set and the property a metric's IfcReference names. */
      const property = (r) => {
        const names = {};
        for (let x = r, i = 0; x && i < 10; x = rec(x[2][4]), i++) names[String(plain(x[2][0]))] = text(x[2][2]);
        return names.IfcRelDefinesByProperties && names.IfcPropertySet ? { set: names.IfcRelDefinesByProperties, name: names.IfcPropertySet } : null;
      };
      const objects = new Map(); const names = {};
      for (const [, , a] of of('IFCRELASSOCIATESCONSTRAINT')) for (const id of refsOf(a[4])) {
        const n = got.names[id] || (byId.get(id) ? [byId.get(id)[1], text(byId.get(id)[2][0]), text(byId.get(id)[2][2])] : null);
        if (n && n[1] && n[0] !== 'IFCPROJECT') { objects.set(refsOf(a[6])[0], (objects.get(refsOf(a[6])[0]) || []).concat(n[1])); names[n[1]] = { id, name: n[2] || n[0] }; }
      }
      /** What an objective is for, not when it only repeats its name, as IFC2X3 requires; the first where several are said. @param {number} id @param {string|null} name */
      const intentOf = (id, name) => of('IFCRELASSOCIATESCONSTRAINT').filter(([, , a]) => refsOf(a[6])[0] === id).sort((x, y) => x[0] - y[0]).map(([, , a]) => (text(a[5]) || '').trim()).find((x) => x && x !== name) || null;
      /** The organisation that set it; a person's name is never told. @param {any} v */
      const actorOf = (v) => { let r = rec(v); if (r && r[1] === 'IFCPERSONANDORGANIZATION') r = rec(r[2][1]); return r && r[1] === 'IFCORGANIZATION' ? text(r[2][1]) : null; };
      /** Its document: of the reference's own, else the reference. @param {number} id */
      const standardOf = (id) => {
        const rel = of('IFCEXTERNALREFERENCERELATIONSHIP').filter(([, , a]) => refsOf(a[3]).includes(id) && (rec(a[2]) || [])[1] === 'IFCDOCUMENTREFERENCE').sort((x, y) => x[0] - y[0])[0]; if (!rel) return null;
        const ref = rec(rel[2][2]); const doc = rec(ref[2][4]); const a = (doc || ref)[2];
        return doc ? { identification: text(a[0]), name: text(a[1]), edition: text(a[7]), location: text(a[3]), status: enumOf(a[16]) } : { identification: text(a[1]), name: text(a[2]), edition: null, location: text(a[0]), status: null };
      };
      const objectives = of('IFCOBJECTIVE').map(([id, , a]) => ({ id, name: text(a[0]), description: text(a[1]), source: text(a[3]), grade: enumOf(a[2]), qualifier: enumOf(a[9]), aggregator: old ? null : enumOf(a[8]), intent: intentOf(id, text(a[0])), creating_actor: actorOf(a[4]), standard: old ? null : standardOf(id),
        metrics: refsOf(a[7]).map((x) => byId.get(x)).filter((m) => m && m[1] === 'IFCMETRIC').map((m) => {
          const v = m[2][9]; const with_ = rec(v); let value = plain(v); let u = v && v.t === 'IFCCOUNTMEASURE' ? 'pcs' : null;
          if (with_ && with_[1] === 'IFCMEASUREWITHUNIT') { const x = measure(with_); u = x.unit; value = u ? x.value : null; }
          return { name: text(m[2][0]), benchmark: enumOf(m[2][7]), value, unit: u, source: text(m[2][8]), property: old ? null : property(rec(m[2][10])) };
        }), objects: objects.get(id) || [] }));
      /** The STEP ids of each objective's metrics, in the same order: the core's facts have none. */
      const metricIds = Object.fromEntries(of('IFCOBJECTIVE').map(([id, , a]) => [id, refsOf(a[7]).filter((x) => { const m = byId.get(x); return !!m && m[1] === 'IFCMETRIC'; })]));
      const money = project.find((u) => u.kind === 'MONETARYUNIT');
      /** What the core's facts do not say of a resource: its STEP id, and the days it is to work itself (data/resource-load). */
      const own = Object.fromEntries(records.map(([id, , a]) => { const time = old ? null : rec(a[7]); return [text(a[0]) || '', { step: id, start: time ? text(time[2][5]) : null, finish: time ? text(time[2][6]) : null }]; }));
      return { schema: got.schema, currency: money ? money.symbol : '', resources, own, metricIds, objectives, tasks: of('IFCTASK').map(([, , a]) => ({ id: text(a[0]) || '', name: text(a[2]) || text(a[5]) || '' })), names };
    }
    /** @param {Uint8Array} bytes */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));
    return { WHAT, KINDS, UNITS, read, load, hoursOf };
  });
})();
