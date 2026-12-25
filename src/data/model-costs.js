// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The cost schedules of a model (P-81): each IfcCostSchedule with its IfcCostItems in their order and nesting (IfcRelAssignsToControl,
 * IfcRelNests), what each costs per unit (CostValues, with their components), its quantities (CostQuantities) and the elements it
 * covers (IfcRelAssignsToControl), read from the file's records (data/step-pick), and the sums. As IFC has it: an item's cost is its
 * value times its quantities added up, once when it has none (but a price per a unit, with no quantity, is not counted at all: `left`
 * tells how many items a sum lacks, G477); a value for a number of units (UnitBasis) is divided by it, and the quantities are
 * counted in its unit: a price per metre on a length in millimetres is not a thousand times too much; and an item
 * whose only value has the category * (or SUM), or that has no value, costs what the items nested in it cost, a value with another
 * category and no amount what their values of that category cost. IFC2X3 gives an item its values by an IfcRelAssociatesAppliedValue
 * and has no quantities. Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-costs', ['data/step-pick', 'data/model-basis'], (stepPick, basis) => {
    const { refsOf, enumOf, plain } = stepPick;
    /** The quantities: the attribute that holds the value, and the kind of unit it counts in. */
    const QUANTITY = { IFCQUANTITYLENGTH: ['LengthValue', 'LENGTHUNIT'], IFCQUANTITYAREA: ['AreaValue', 'AREAUNIT'], IFCQUANTITYVOLUME: ['VolumeValue', 'VOLUMEUNIT'], IFCQUANTITYWEIGHT: ['WeightValue', 'MASSUNIT'],
      IFCQUANTITYTIME: ['TimeValue', 'TIMEUNIT'], IFCQUANTITYCOUNT: ['CountValue', ''], IFCQUANTITYNUMBER: ['NumberValue', ''] };
    const WHAT = { classes: ['IFCCOSTSCHEDULE', 'IFCCOSTITEM', 'IFCRELNESTS', 'IFCPROJECT', 'IFCUNITASSIGNMENT', 'IFCRELASSOCIATESAPPLIEDVALUE'], follow: ['IFCCOSTVALUE', 'IFCAPPLIEDVALUE'].concat(Object.keys(QUANTITY), basis.UNITS), names: ['IFCRELASSIGNSTOCONTROL'] };
    /**
     * @typedef {{id: number, amount: number|null, parts: number, category: string, basis: {value: number, unit: string, kind: string, factor: number|null}|null, error: boolean}} Value
     * @typedef {{id: number, cls: string, name: string, value: number, unit: string, kind: string, factor: number, attribute: string, shared: boolean}} Quantity factor: one of its unit in SI; shared: also another item's
     * @typedef {{id: number, guid: string, name: string, identification: string, description: string, parent: number|null, children: number[], schedule: number, values: Value[], quantities: Quantity[], elements: number[], quantity: number|null, unit: string, factor?: number, rate: number|null, total: number|null, left?: number, unmeasured?: string, apart?: boolean}} Item unit: what the quantity and the price are told in, one of it in SI in `factor`; left: items its sum should hold but which cannot be counted, itself among them
     */
    /** The cost schedules from picked records. @param {any} got @returns {{schema: string, currency: string, schedules: Array<{id: number, guid: string, name: string, type: string, status: string, roots: number[], total: number, left: number}>, items: Map<number, Item>, names: Record<number, any>}} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r])); const of = (cls) => got.records.filter((r) => r[1] === cls);
      const old = String(got.schema).startsWith('IFC2X');
      const text = (v) => { const x = plain(v); return x === null ? '' : String(x); };
      const unit = basis.unitsOf(got.records); const project = basis.assigned(got.records); const byKind = (kind) => project.find((u) => u.kind === kind) || null;
      /** A cost value: an amount, or its components put together by its operator (ADD without one). @returns {Value|null} */
      const valueOf = (id, seen) => {
        const r = byId.get(id);
        if (!r || !/^IFC(COST|APPLIED)VALUE$/.test(r[1]) || seen.has(id)) return null;
        const a = r[2]; const b = refsOf(a[3])[0] ? byId.get(refsOf(a[3])[0]) : null; const u = b ? unit(refsOf(b[2][1])[0]) : null; const per = b ? plain(b[2][0]) : null;
        let amount = typeof plain(a[2]) === 'number' ? plain(a[2]) : null; let error = false;
        const m = amount === null && refsOf(a[2])[0] ? byId.get(refsOf(a[2])[0]) : null;
        if (m && m[1] === 'IFCMEASUREWITHUNIT') amount = typeof plain(m[2][0]) === 'number' ? plain(m[2][0]) : null;
        const parts = old ? [] : refsOf(a[9]).map((x) => valueOf(x, new Set(seen).add(id))).filter(Boolean);
        if (amount === null && parts.length) {
          const n = parts.map((x) => (x && x.amount !== null ? x.amount / (x.basis ? x.basis.value : 1) : null));
          if (n.some((x) => x === null)) error = true;
          else { const op = enumOf(a[8]) || 'ADD'; amount = /** @type {number[]} */ (n).reduce((x, y) => (op === 'SUBTRACT' ? x - y : op === 'MULTIPLY' ? x * y : op === 'DIVIDE' ? x / y : x + y)); if (!Number.isFinite(amount)) { amount = null; error = true; } }
        }
        // Components per one unit put together are a price per that unit.
        const under = amount !== null && !b && parts.length && parts.every((x) => x && x.basis && x.basis.unit === parts[0].basis?.unit) ? /** @type {any} */ (parts[0]).basis : null;
        return { id, amount, parts: parts.length, category: text(a[6]), basis: typeof per === 'number' && per ? { value: per, unit: u ? u.symbol : '', kind: u ? u.kind : '', factor: u ? u.factor : null } : under && Object.assign({}, under, { value: 1 }), error };
      };
      const used = new Map();
      const quantityOf = (id) => {
        const r = byId.get(id); const spec = r ? QUANTITY[r[1]] : null; const value = spec ? plain(r[2][3]) : null;
        if (!spec || typeof value !== 'number') return null;
        const u = refsOf(r[2][2])[0] ? unit(refsOf(r[2][2])[0]) : byKind(spec[1]);
        used.set(id, (used.get(id) || 0) + 1);
        return { id, cls: r[1], name: text(r[2][0]), value, unit: u ? u.symbol : '', kind: (u && u.kind) || spec[1], factor: u && u.factor ? u.factor : 1, attribute: spec[0], shared: false };
      };
      /** @type {Map<number, Item>} */ const items = new Map();
      for (const [id, , a] of of('IFCCOSTITEM')) items.set(id, { id, guid: text(a[0]), name: text(a[2]), identification: old ? '' : text(a[5]), description: text(a[3]), parent: null, children: [], schedule: 0, elements: [], quantity: null, unit: '', rate: null, total: null,
        values: /** @type {any} */ (old ? [] : refsOf(a[7]).map((x) => valueOf(x, new Set())).filter(Boolean)), quantities: /** @type {any} */ (old ? [] : refsOf(a[8]).map(quantityOf).filter(Boolean)) });
      for (const k of items.values()) for (const x of k.quantities) x.shared = used.get(x.id) > 1;
      for (const [, , a] of of('IFCRELASSOCIATESAPPLIEDVALUE')) for (const id of refsOf(a[4])) { const k = items.get(id); const v = k ? valueOf(refsOf(a[5])[0], new Set()) : null; if (k && v) k.values.push(v); }
      for (const [, , a] of of('IFCRELNESTS')) { const top = items.get(refsOf(a[4])[0]); for (const id of top ? refsOf(a[5]) : []) { const k = items.get(id); if (k && k.parent === null && k !== top) { k.parent = top.id; top.children.push(id); } } }
      const schedules = of('IFCCOSTSCHEDULE').map(([id, , a]) => ({ id, guid: text(a[0]), name: text(a[2]), type: enumOf(a[old ? 12 : 6]) || '', status: text(a[old ? 8 : 7]), roots: /** @type {number[]} */ ([]), total: 0, left: 0 }));
      const put = (id, schedule) => { const k = items.get(id); if (!k || k.schedule) return false; k.schedule = schedule; for (const x of k.children) put(x, schedule); return true; };
      for (const [, , a] of of('IFCRELASSIGNSTOCONTROL')) {
        const to = refsOf(a[6])[0]; const s = schedules.find((x) => x.id === to); const item = items.get(to);
        for (const id of refsOf(a[4])) { const k = items.get(id); if (s && k) { if (put(id, s.id) && k.parent === null) s.roots.push(id); } else if (item && !k && !item.elements.includes(id)) item.elements.push(id); }
      }
      const loose = [...items.values()].filter((k) => !k.schedule && k.parent === null);
      if (loose.length) schedules.push({ id: 0, guid: '', name: '', type: '', status: '', roots: loose.map((k) => k.id), total: 0, left: 0 });
      /** What a value is for one of the unit its item counts in: a second price per another unit of the kind is told in the first's. @param {Item} k @param {Value} v */
      const each = (k, v) => /** @type {number} */ (v.amount) / (v.basis ? v.basis.value : 1) * (v.basis && v.basis.factor && k.factor && k.unit !== v.basis.unit && k.quantities.length && k.quantities[0].kind === v.basis.kind ? k.factor / v.basis.factor : 1);
      const all = new Set();
      const count = (id) => {
        const k = /** @type {Item} */ (items.get(id));
        if (all.has(id)) return; all.add(id);
        for (const x of k.children) count(x);
        const own = k.values.filter((v) => v.amount !== null);
        const same = new Set(k.quantities.map((x) => x.unit)); const kinds = new Set(k.quantities.map((x) => x.kind));
        const per = own.map((v) => v.basis).find((x) => x && x.kind && x.factor) || null;
        // Quantities of one unit add up, and those of the price's kind in the price's unit; of several units they say nothing together.
        if (per && kinds.size === 1 && kinds.has(per.kind) && (same.size > 1 || !same.has(per.unit))) {
          k.quantity = Number((k.quantities.reduce((n, x) => n + x.value * x.factor, 0) / /** @type {number} */ (per.factor)).toPrecision(12)); k.unit = per.unit; k.factor = /** @type {number} */ (per.factor);
        } else {
          k.quantity = !k.quantities.length || same.size > 1 ? null : k.quantities.reduce((n, x) => n + x.value, 0);
          k.unit = same.size === 1 ? k.quantities[0].unit : ''; k.factor = same.size === 1 ? k.quantities[0].factor : 1;
        }
        const under = () => (k.children.length ? k.children.reduce((n, x) => n + (/** @type {Item} */ (items.get(x)).total || 0), 0) : null);
        const category = (c) => { const walk = (x) => { const it = /** @type {Item} */ (items.get(x)); return it.values.filter((v) => v.category === c && v.amount !== null).reduce((n, v) => n + each(it, v) * (it.unmeasured ? 0 : it.quantity === null ? 1 : it.quantity), 0) + it.children.reduce((n, y) => n + walk(y), 0); }; return k.children.reduce((n, x) => n + walk(x), 0); };
        const sums = k.values.filter((v) => v.amount === null && !v.error);
        if (own.length) k.rate = own.reduce((n, v) => n + each(k, v), 0);
        // A price per a unit with no quantity to multiply says nothing of what the item costs.
        k.unmeasured = own.length && !k.quantities.length ? own.map((v) => (v.basis ? v.basis.unit : '')).find(Boolean) || '' : '';
        // Nor does a price per square metre of a length.
        const other = !!per && kinds.size === 1 && !kinds.has('') && !kinds.has(per.kind);
        if (k.values.some((v) => v.error) || k.unmeasured || other || (own.length && k.quantities.length && k.quantity === null)) k.total = null;
        else if (own.length) k.total = /** @type {number} */ (k.rate) * (k.quantity === null ? 1 : k.quantity) + sums.reduce((n, v) => n + (/^(\*|SUM|)$/i.test(v.category) ? under() || 0 : category(v.category)), 0);
        else if (sums.length && !sums.some((v) => /^(\*|SUM|)$/i.test(v.category))) k.total = sums.reduce((n, v) => n + category(v.category), 0);
        else k.total = under();
        // What the sum does not say by itself: items with a cost under one whose own price makes its sum, and those that cannot be counted.
        k.apart = own.length > 0 && !!under() && !sums.some((v) => /^(\*|SUM|)$/i.test(v.category));
        k.left = k.total === null ? (k.values.length ? 1 : 0) : own.length && !sums.length ? 0 : lacking(k.children);
      };
      const lacking = (ids) => ids.reduce((n, id) => n + (/** @type {Item} */ (items.get(id)).left || 0), 0);
      for (const s of schedules) { for (const id of s.roots) count(id); s.total = s.roots.reduce((n, id) => n + (/** @type {Item} */ (items.get(id)).total || 0), 0); s.left = lacking(s.roots); }
      const money = byKind('MONETARYUNIT');
      return { schema: got.schema, currency: money ? money.symbol : '', schedules, items, names: got.names };
    }
    /** @param {Uint8Array} bytes */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));

    /**
     * The quantities some elements have in a file, in SI, as model.quantitiesOf has them from the model's table: for a file shown but
     * not saved, whose steps may have changed them (G476). @param {Uint8Array} bytes @param {number[]} ids
     * @returns {Promise<Array<{id: number, namn: string, varde: number}>>}
     */
    async function quantitiesIn(bytes, ids) {
      const got = await stepPick.pick(bytes, { classes: ['IFCRELDEFINESBYPROPERTIES', 'IFCPROJECT', 'IFCUNITASSIGNMENT'], follow: ['IFCELEMENTQUANTITY'].concat(Object.keys(QUANTITY), basis.UNITS) });
      const byId = new Map(got.records.map((r) => [r[0], r])); const unit = basis.unitsOf(got.records); const project = basis.assigned(got.records); const wanted = new Set(ids.map(Number)); const out = new Map();
      for (const [, cls, a] of got.records) {
        if (cls !== 'IFCRELDEFINESBYPROPERTIES') continue;
        const on = refsOf(a[4]).filter((x) => wanted.has(x)); const set = on.length ? byId.get(refsOf(a[5])[0]) : null;
        if (!set || set[1] !== 'IFCELEMENTQUANTITY') continue;
        for (const x of refsOf(set[2][5])) {
          const r = byId.get(x); const spec = r ? QUANTITY[r[1]] : null; const value = spec ? plain(r[2][3]) : null; const name = r ? plain(r[2][0]) : null;
          if (!spec || typeof value !== 'number' || !name) continue;
          const u = refsOf(r[2][2])[0] ? unit(refsOf(r[2][2])[0]) : project.find((p) => p.kind === spec[1]); const si = value * (u && u.factor ? u.factor : 1);
          for (const id of on) { const key = id + '\n' + name; const was = out.get(key); if (!was || was.varde < si) out.set(key, { id, namn: String(name), varde: si }); }
        }
      }
      return [...out.values()];
    }
    /** Which of some quantities an element has as its own (IfcElementQuantity): one written for an item would change the element's. @param {Uint8Array} bytes @param {number[]} ids @returns {Promise<Set<number>>} */
    async function heldIn(bytes, ids) {
      const wanted = new Set(ids); const out = new Set();
      if (wanted.size) for (const [, , a] of (await stepPick.pick(bytes, { classes: ['IFCELEMENTQUANTITY'] })).records) for (const x of refsOf(a[5])) if (wanted.has(x)) out.add(x);
      return out;
    }

    /** A cost schedule's items from the top down with their depth, the items under those in `folded` left out. @param {any} model @param {number} schedule @param {Set<number>} [folded] @returns {Array<{item: Item, depth: number}>} */
    function rowsOf(model, schedule, folded) {
      const s = model.schedules.find((x) => x.id === schedule); const out = []; const seen = new Set();
      const walk = (id, depth) => { const item = model.items.get(id); if (!item || seen.has(id)) return; seen.add(id); out.push({ item, depth }); if (!folded || !folded.has(id)) for (const x of item.children) walk(x, depth + 1); };
      for (const id of s ? s.roots : []) walk(id, 0);
      return out;
    }

    /**
     * An item's quantity against the elements it covers: the sum of their quantities of the same name (`sums` in SI, by name), in the
     * quantity's own unit; null when the item has not one quantity of a name with a sum. A count without a named sum is the elements'
     * number. @param {Item} item @param {Record<string, number>} sums
     * @returns {{quantity: Quantity, now: number, differs: boolean, step: {tool: string, args: any}|null}|null} step: the quantity written
     *   again; null where another item has the same quantity, or an element does (it then follows the element by itself)
     */
    function follow(item, sums) {
      if (item.quantities.length !== 1 || !item.elements.length) return null;
      const q = item.quantities[0];
      const sum = Object.prototype.hasOwnProperty.call(sums, q.name) ? sums[q.name] / q.factor : q.cls === 'IFCQUANTITYCOUNT' ? item.elements.length : null;
      if (sum === null) return null;
      const now = Number(sum.toPrecision(10));
      const differs = Math.abs(now - q.value) > 1e-6 * Math.max(1, Math.abs(now));
      return { quantity: q, now, differs, step: differs && !q.shared ? { tool: 'set_entity_attributes', args: { id: q.id, attributes: { [q.attribute]: now } } } : null };
    }

    /** Whether an item's quantity is a number of things, which the file gives no unit: st. @param {Item} k */
    const counted = (k) => k.quantity !== null && !k.unit && k.quantities.length > 0 && k.quantities.every((x) => x.cls === 'IFCQUANTITYCOUNT');
    /** The schedule as a table's columns and rows. @param {any} model @param {number} schedule @param {(key: string) => string} t */
    function tableOf(model, schedule, t) {
      const columns = [['niva', 'integer'], ['beteckning', 'text'], ['namn', 'text'], ['mangd', 'real'], ['enhet', 'text'], ['a_pris', 'real'], ['summa', 'real'], ['valuta', 'text'], ['element', 'integer'], ['guid', 'text']].map(([name, type]) => ({ name, type, label: t('costs5d.col.' + name) }));
      const rows = rowsOf(model, schedule).map(({ item: k, depth }) => [depth + 1, k.identification || null, k.name || null, k.quantity, k.unit || (counted(k) ? t('ai.change.cost.pcs') : null), k.rate, k.total, model.currency || null, k.elements.length, k.guid || null]);
      return { columns, rows };
    }
    return { WHAT, QUANTITY, read, load, rowsOf, follow, quantitiesIn, heldIn, counted, tableOf };
  });
})();
