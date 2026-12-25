// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A calculation read from a spreadsheet (io/cost-files) held against the model's cost schedule (P-955): what differs, row by row, and the
 * steps that give the model the file's (create_cost_schedule, create_cost_item, edit_cost_item). An item is found again by its GlobalId,
 * else by its identification, else by its name when no other has it. One found keeps its GlobalId and the elements it covers; its
 * quantity is left alone when it is the elements', and it goes to the place it has in the file with what is nested in it. What only the model has is told, never removed. With `prices` the file is a price
 * list: only the unit prices of the items found change. A change set holds so many steps: a large file is read again for the rest.
 * Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/cost-import', ['data/model-costs'], (costs) => {
    const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim(); const low = (v) => clean(v).toLowerCase();
    const near = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));
    /** The units a file may count in, by the kind of quantity, and how much of the SI unit each is. */
    const SI = { IFCQUANTITYLENGTH: { m: 1 }, IFCQUANTITYAREA: { m2: 1 }, IFCQUANTITYVOLUME: { m3: 1 }, IFCQUANTITYWEIGHT: { kg: 1, t: 1000 }, IFCQUANTITYTIME: { h: 3600, d: 86400 } };
    /** The items of a schedule by one of their names; a name two have is none. @param {any[]} items @param {(k: any) => string} of */
    const indexed = (items, of) => { const out = new Map(); const twice = new Set(); for (const k of items) { const key = of(k); if (!key) continue; if (out.has(key)) twice.add(key); else out.set(key, k); } for (const key of twice) out.delete(key); return out; };
    /** The model's schedule a file is likeliest to be: the one of its name, else the only one, else none. @param {any} model @param {string} name @returns {number|null} */
    function targetOf(model, name) { const list = model ? model.schedules.filter((x) => x.id) : []; const same = list.find((x) => low(x.name) === low(name)); return same ? same.id : list.length === 1 ? list[0].id : null; }

    /** What an item then costs: nothing to say of a price per a unit with no quantity (G477). @param {{rate: number|null, quantity: number|null, unit: string|null}} x */
    const worth = (x) => (x.rate === null || (x.quantity === null && x.unit && x.unit !== 'pcs') ? null : x.rate * (x.quantity === null ? 1 : x.quantity));
    /** What a file's row says a cost is: a price per unit and a quantity, or a price for the whole. @param {any} k @param {boolean} heads whether it has parts, which its sum is of @param {string|null} [has] the unit of the item it is, for a row without one */
    function saidOf(k, heads, has) {
      const as = k.unit === '' ? has || 'pcs' : k.unit;
      const count = as === 'pcs' && k.quantity !== null && !Number.isInteger(k.quantity); const known = as !== null && !count && !(k.quantity < 0);
      let rate = k.rate; if (rate === null && k.total !== null && !heads) rate = k.quantity ? k.total / k.quantity : k.total;
      if (rate === null) return { rate, unit: null, quantity: heads || !known ? null : k.quantity, whole: false };
      // A unit the model's quantities do not have, or half a piece: the price is for the whole.
      if (!known) return { rate: k.quantity === null ? rate : rate * k.quantity, unit: 'pcs', quantity: null, whole: true };
      return { rate: Number(rate.toPrecision(12)), unit: k.unit ? as : null, quantity: k.quantity, whole: false };
    }
    /**
     * The moves that give the items of the model the file's place: under the item the file has them under, and in the file's order there. Those the
     * file lacks keep theirs among the others, and so does one whose own heading the file lacks, or all of them when it has no headings at all.
     * @param {{rows: any[], ids: any[], target: number, roots: number[], items: Map<number, any>, met: Set<number>, made: Array<{id: any, parent: any}>}} at
     *   ids: what each row is in the model, by id or ref; made: the new ones in the order they are made @returns {Array<{id: any, parent: any, before: any}>}
     */
    function places(at) {
      const { rows, ids, items } = at; const kids = /** @type {Map<any, any[]>} */ (new Map([[null, at.roots.slice()]])); const over = new Map();
      for (const k of items.values()) if (k.children.length) kids.set(k.id, k.children.slice()); const of = (/** @type {any} */ p) => { if (!kids.has(p)) kids.set(p, []); return /** @type {any[]} */ (kids.get(p)); };
      for (const x of at.made) of(x.parent).push(x.id); for (const [p, list] of kids) for (const id of list) over.set(id, p);
      const nested = rows.some((/** @type {any} */ k) => k.parent !== null); const wanted = new Map();
      rows.forEach((/** @type {any} */ k, /** @type {number} */ i) => {
        const id = ids[i]; if (id === null || !over.has(id)) return; const is = over.get(id);
        const to = k.parent !== null ? (ids[k.parent] === null ? is : ids[k.parent]) : is !== null && (!nested || (typeof is === 'number' && !at.met.has(is))) ? is : null;
        if (!wanted.has(to)) wanted.set(to, []); wanted.get(to).push(id);
      });
      const out = /** @type {Array<{id: any, parent: any, before: any}>} */ ([]); const within = (/** @type {any} */ p, /** @type {any} */ id) => { for (let x = p, n = 0; x !== null && x !== undefined && n < 1000; x = over.get(x), n++) if (x === id) return true; return false; };
      for (const [p, all] of [...wanted].sort((a, b) => Number(b[0] === null) - Number(a[0] === null))) {
        // The most that can stay where they are: the longest run in the file's order, one of the model before a new one.
        const now = of(p); const list = all.filter((/** @type {any} */ id) => !within(p, id)); const place = new Map(list.map((/** @type {any} */ id, /** @type {number} */ i) => [id, i]));
        const runs = /** @type {any[]} */ ([]); let best = /** @type {any} */ (null);
        for (const id of now) { if (!place.has(id)) continue; const run = { id, at: /** @type {number} */ (place.get(id)), sum: 0, last: /** @type {any} */ (null) }; for (const x of runs) if (x.at < run.at && x.sum > run.sum) { run.sum = x.sum; run.last = x; } run.sum += typeof id === 'number' ? 1.0001 : 1; runs.push(run); if (!best || run.sum > best.sum) best = run; }
        const keep = new Set(); for (let x = best; x; x = x.last) keep.add(x.id);
        for (let i = list.length - 1; i >= 0; i--) {
          const id = list[i]; if (keep.has(id)) continue; const next = i < list.length - 1 ? list[i + 1] : null;
          const from = of(over.get(id)); from.splice(from.indexOf(id), 1); over.set(id, p); now.splice(next === null ? now.length : now.indexOf(next), 0, id); out.push({ id, parent: p, before: next });
        }
      }
      return out;
    }
    /**
     * @param {any} file io/cost-files' @param {any} model data/model-costs' read
     * @param {{target: number|null, name: string, currency: string|null, prices: boolean, room: number, words: {quantity: string, category: string}, fits: (item: any, old: boolean) => {price: boolean}, unitOf: (symbol: string, none: string) => string|null}} o
     *   words: the names a new quantity and IFC2X3's required category get; fits, unitOf: ui/bearbeta/cost-item-form's: what of an item can be changed
     * @returns {{rows: Array<{kind: 'made'|'changed'|'moved', code: string, name: string, was: any, now: any, total: {was: number|null, now: number|null}, to?: {name: string|null}}>, steps: any[], total: number, same: number, moved: number, gone: any[], lost: any[], follows: number, stuck: number, whole: number, twice: number}}
     *   rows: what differs, with rate, quantity and unit before and after, and `to` where it is moved: the item it comes in, null for another place in its own or outermost; lost: rows of a price list the model lacks; follows: quantities that are their elements'; stuck: prices or quantities not of a form that can be changed; whole: rows that became a price for the whole
     */
    function diff(file, model, o) {
      const old = /^IFC2X/.test(String((model && model.schema) || '')); const mine = model && o.target !== null ? costs.rowsOf(model, o.target).map((x) => x.item) : [];
      const byGuid = indexed(mine, (k) => k.guid); const byCode = indexed(mine, (k) => clean(k.identification)); const byName = indexed(mine, (k) => low(k.name));
      const codes = indexed(file.items, (k) => k.code); const names = indexed(file.items, (k) => low(k.name));
      const heads = new Set(file.items.map((k) => k.parent).filter((x) => x !== null)); const met = new Set(); const ids = /** @type {any[]} */ (file.items.map(() => null)); const steps = []; let refs = 0; const made = /** @type {any[]} */ ([]); const rowOf = new Map();
      const out = { rows: /** @type {any[]} */ ([]), same: 0, gone: /** @type {any[]} */ ([]), lost: /** @type {any[]} */ ([]), follows: 0, stuck: 0, whole: 0, twice: 0, moved: 0 };
      const put = (tool, args) => { steps.push({ tool, args }); return tool.startsWith('create_') ? `new-${++refs}` : ''; };
      let into = /** @type {any} */ (o.target);
      if (into === null && !o.prices) into = put('create_cost_schedule', { name: o.name, identification: old ? o.name : null, predefined_type: 'ESTIMATE', currency: o.currency });
      const price = (rate, unit, category) => [Object.assign({ amount: rate }, category || old ? { category: category || o.words.category } : {}, unit && unit !== 'pcs' ? { unit_basis: { value: 1, unit } } : {})];
      file.items.forEach((k, i) => {
        const found = byGuid.get(k.guid) || (k.code && codes.has(k.code) ? byCode.get(k.code) : null) || (names.has(low(k.name)) && (!k.code || old || !clean((byName.get(low(k.name)) || {}).identification)) ? byName.get(low(k.name)) : null) || null;
        if (found && met.has(found.id)) { out.twice++; return; }
        const q = found ? found.quantities[0] : null; const v = found ? found.values[0] : null; const has = q ? o.unitOf(found.unit || q.unit, 'pcs') : v && v.basis ? o.unitOf(v.basis.unit, 'pcs') : null;
        const said = saidOf(k, heads.has(i), has); if (said.whole) out.whole++;
        if (found) {
          met.add(found.id); ids[i] = found.id;
          const can = o.fits(found, old); const args = /** @type {any} */ ({ item: found.id });
          const was = { rate: found.rate, quantity: found.quantity, unit: has };
          // The model may count in the project's unit, square millimetres perhaps: held against the file in the file's.
          const like = q && q.factor && k.unit && k.unit !== has ? (SI[q.cls] || {})[k.unit] : null;
          if (like && was.quantity !== null) { was.quantity = Number((was.quantity * (found.factor || q.factor) / like).toPrecision(10)); was.unit = k.unit; } const now = Object.assign({}, was);
          if (!o.prices && k.name !== clean(found.name)) args.name = k.name;
          if (!o.prices && !old && k.code && k.code !== clean(found.identification)) args.identification = k.code;
          if (said.rate !== null) {
            const per = v && v.basis ? o.unitOf(v.basis.unit, 'pcs') : 'pcs'; const unit = said.unit || per;
            if (!near(said.rate, found.rate) || (found.rate !== null && unit !== per)) { if (can.price) { args.values = price(said.rate, unit, k.category || (v && v.category !== '*' ? v.category : '')); now.rate = said.rate; now.unit = unit || now.unit; } else out.stuck++; }
          }
          if (!o.prices && !old && said.quantity !== null) {
            const unit = said.unit || has || 'pcs'; const differs = !near(said.quantity, was.quantity) || (q && unit !== was.unit);
            const can = !found.elements.length && !found.children.length && (!q || (found.quantities.length === 1 && !q.shared));
            if (differs && found.elements.length && found.quantities.length) out.follows++;
            else if (differs && can) { args.quantities = [{ name: q ? q.name : o.words.quantity, value: said.quantity, unit }]; now.quantity = said.quantity; now.unit = unit; } else if (differs) out.stuck++;
          }
          const same = Object.keys(args).length < 2; if (same) out.same++; else put('edit_cost_item', args);
          rowOf.set(found.id, { kind: same ? 'moved' : 'changed', code: k.code || clean(found.identification), name: k.name, was: Object.assign(was, { name: clean(found.name) }), now, total: { was: found.children.length && found.rate === null ? null : found.total, now: worth(now) } });
          if (same) rowOf.get(found.id).total.now = rowOf.get(found.id).total.was = found.total; else out.rows.push(rowOf.get(found.id));
          return;
        }
        if (o.prices) { if (said.rate !== null) out.lost.push(k); return; }
        // Two rows of one code cannot be told apart when the file is read again.
        if (k.code && !codes.has(k.code) && file.items.findIndex((x) => x.code === k.code) !== i) { out.twice++; return; }
        const parent = k.parent === null ? null : ids[k.parent];
        ids[i] = put('create_cost_item', { schedule: parent === null ? into : null, parent, name: k.name, identification: old ? null : k.code || null, values: said.rate === null ? null : price(said.rate, said.unit, k.category),
          quantities: old || said.quantity === null ? null : [{ name: o.words.quantity, value: said.quantity, unit: said.unit || k.unit || 'pcs' }] });
        made.push({ id: ids[i], parent });
        out.rows.push({ kind: 'made', code: k.code, name: k.name, was: null, now: { rate: said.rate, quantity: said.quantity, unit: said.unit || k.unit }, total: { was: null, now: worth(said) } });
      });
      const names_ = new Map(file.items.map((/** @type {any} */ k, /** @type {number} */ i) => [ids[i], k.name]));
      if (!o.prices && o.target !== null) for (const x of places({ rows: file.items, ids, target: o.target, roots: ((model.schedules || []).find((/** @type {any} */ y) => y.id === o.target) || { roots: [] }).roots, items: new Map(mine.map((k) => [k.id, k])), met, made })) {
        put('edit_cost_item', Object.assign({ item: x.id }, x.before !== null ? { before: x.before } : x.parent !== null ? { parent: x.parent } : { schedule: o.target }));
        const row = rowOf.get(x.id); if (!row) continue;
        // A new one is told by its own row; one of the model that is only moved is no longer the same.
        out.moved++; row.to = { name: x.parent !== null && x.parent !== (/** @type {any} */ (model.items.get(x.id)) || {}).parent ? names_.get(x.parent) || clean((model.items.get(x.parent) || {}).name) : null }; if (row.kind === 'moved') { out.same--; out.rows.push(row); }
      }
      if (!o.prices) out.gone = mine.filter((k) => !met.has(k.id));
      // Amounts need a currency, which a new schedule brings with it.
      if (o.target !== null && o.currency && steps.some((x) => x.args.values)) steps.unshift({ tool: 'set_units', args: { currency: o.currency } });
      const list = out.rows.length ? steps : [];
      return Object.assign({ steps: list.slice(0, Math.max(0, o.room)), total: list.length }, out);
    }
    return { targetOf, saidOf, places, diff };
  });
})();
