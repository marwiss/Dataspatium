// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas of a model (Areor in Analysera, G8, B-143): what the model says about its rooms' and storeys' areas, read and summed,
 * never measured by a standard. Each room (IfcSpace) has its net floor area from its quantities (Qto_SpaceBaseQuantities'
 * NetFloorArea, else another floor area), else the plan area of its body; its category from a zone it belongs to (IfcZone through
 * IfcRelAssignsToGroup), its classification, a property named like an area category (Areatyp, AreaCategory …) or, for a room the
 * model calls external, OPA. The known categories are Sweden's (SS 21054: BOA, BIA, LOA, OPA, BRA) and Norway's (NS 3940: BRA-i,
 * BRA-e, BRA-b, BRA-s). Per storey: the gross area (BTA) from the rooms of the kind GFA, IFC's room for a storey's gross area, else
 * Pset_BuildingStoreyCommon.GrossPlannedArea; the net area (NTA) of the other rooms that are not external; and each category's sum.
 * Measuring by SS 21054 or NS 3940 (heights under 1.90 m, sloping ceilings, sloping sites) is a person's judgement: the tool says
 * where each number comes from (underlag/areor.md, UL-125).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/areas', ['data/datasets', 'analysis/schedule', 'data/model', 'engines/ifc-said'], (datasets, schedule, model, ifc) => {
    /** The categories recognised, longest first so that BRA-I is not read as BRA. */
    const CATEGORIES = ['BRA-I', 'BRA-E', 'BRA-B', 'BRA-S', 'BOA', 'BIA', 'LOA', 'OPA', 'BRA'];
    /** Swedish words for the categories, as rooms and zones are often named. */
    const WORDS = [[/^boarea$|^boyta$/i, 'BOA'], [/^biarea$|^biyta$/i, 'BIA'], [/^lokalarea$/i, 'LOA'], [/^(ö|o)ppenarea$/i, 'OPA'], [/^bruksarea$/i, 'BRA']];
    /** A property that names a room's area category. */
    const PROPERTY = /^(area|areal)\s*[-_ ]?\s*(type|typ|category|kategori|class|klass)$|^areatyp$|^areakategori$|^arealtype$|^arealkategori$/i;
    /** The floor areas of a room's quantities, the most fitting first. */
    const FLOOR = ['NetFloorArea', 'GrossFloorArea', 'FloorArea', 'Area', 'NetArea'];
    const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
    const text = (v) => { const p = v && typeof v === 'object' ? (v.e !== undefined ? v.e : (v.t !== undefined ? v.v : null)) : v; return typeof p === 'string' || typeof p === 'number' ? String(p) : ''; };

    /**
     * The area category a name stands for ('' for none): a whole word BOA, BIA, LOA, OPA, BRA, BRA-i, BRA-e, BRA-b or BRA-s, or
     * one of the Swedish words. @param {string} name @returns {string}
     */
    function categoryOf(name) {
      const s = String(name || '').trim();
      if (!s) return '';
      for (const [re, cat] of WORDS) if (re.test(s)) return cat;
      const up = s.toUpperCase();
      for (const cat of CATEGORIES) if (new RegExp(`(^|[^A-Z0-9-])${cat.replace('-', '\\-')}($|[^A-Z0-9-])`).test(up)) return cat === 'BRA-I' || cat === 'BRA-E' || cat === 'BRA-B' || cat === 'BRA-S' ? 'BRA-' + cat.slice(4).toLowerCase() : cat;
      return '';
    }

    /** The area of triangles seen from above (x, y pairs, as engines/ifc's spaces gives them), in m². @param {number[]} tris */
    function planArea(tris) {
      let sum = 0;
      for (let i = 0; i + 5 < tris.length; i += 6) sum += Math.abs((tris[i + 2] - tris[i]) * (tris[i + 5] - tris[i + 1]) - (tris[i + 4] - tris[i]) * (tris[i + 3] - tris[i + 1])) / 2;
      return sum;
    }

    async function exec(engine, sql, params) {
      try { const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; } catch (_e) { return []; }
    }

    /**
     * The rooms and storeys of a model with their areas, as above.
     * @param {string} id the model dataset @param {{gross?: boolean}} [options] `gross`: only the gross areas are wanted, so no other room is measured on its body
     * @returns {Promise<{rooms: Array<{id: number, name: string, longName: string, storey: string, kind: string, external: boolean, category: string, categoryFrom: string, net: number|null, gross: number|null, from: string}>,
     *   storeys: Array<{name: string, bta: number|null, btaFrom: string, nta: number, categories: Record<string, number>}>, categories: string[]}>}
     */
    async function areasOf(id, options = {}) {
      const meta = await datasets.get(id);
      const { engine } = await datasets.ensureOpen(id);
      const rows = await exec(engine, "select id, namn, vaning, klassificering from data where typ = 'IfcSpace' order by id");
      const ids = rows.map((r) => Number(r[0]));
      const list = ids.join(',') || '-1';
      const attrs = new Map((await exec(engine, `select id, attribut from _entities where id in (${list})`)).map((r) => [Number(r[0]), schedule.argsOf(String(r[1]))]));
      // The rooms' floor areas, by the most fitting name.
      const areas = new Map();
      for (const r of await exec(engine, `select id, namn, varde from _quantities where slag = 'area' and id in (${list})`)) {
        const k = FLOOR.indexOf(String(r[1]));
        if (k < 0 || !Number.isFinite(Number(r[2]))) continue;
        const a = areas.get(Number(r[0])) || {};
        a[r[1]] = Number(r[2]);
        areas.set(Number(r[0]), a);
      }
      const props = new Map();
      for (const r of await exec(engine, `select id, uppsattning, namn, varde from _properties where id in (${list})`)) {
        const p = props.get(Number(r[0])) || [];
        p.push({ set: String(r[1] || ''), name: String(r[2] || ''), value: String(r[3] === null || r[3] === undefined ? '' : r[3]) });
        props.set(Number(r[0]), p);
      }
      // The zones each room belongs to, by their names.
      const zones = new Map((await exec(engine, "select id, attribut from _entities where upper(typ) = 'IFCZONE'")).map((r) => { const a = schedule.argsOf(String(r[1])); return [Number(r[0]), [text(a[2]), text(a[5]), text(a[4])]]; }));
      const zonesOf = new Map();
      if (zones.size) {
        for (const r of await exec(engine, "select attribut from _entities where upper(typ) = 'IFCRELASSIGNSTOGROUP'")) {
          const a = schedule.argsOf(String(r[0]));
          const group = a[6] && a[6].r;
          if (!zones.has(group)) continue;
          for (const m of Array.isArray(a[4]) ? a[4] : []) if (m && m.r) { const z = zonesOf.get(m.r) || []; z.push(group); zonesOf.set(m.r, z); }
        }
      }
      // A room without a floor area is measured on its body seen from above.
      const missing = ids.filter((i) => { const a = areas.get(i); return (!a || !FLOOR.some((k) => a[k] !== undefined)) && (!options.gross || text((attrs.get(i) || [])[9]).toUpperCase() === 'GFA'); });
      const shapes = new Map();
      if (missing.length) {
        try { const file = await model.original(id); if (file) for (const r of await ifc.spaces(file.bytes)) shapes.set(Number(r.id), planArea(r.tris)); } catch (err) { D.log('areas', err); }
      }

      const rooms = rows.map((r) => {
        const rid = Number(r[0]); const a = attrs.get(rid) || []; const q = areas.get(rid) || {};
        const kind = text(a[9]).toUpperCase();
        const own = props.get(rid) || [];
        const ext = own.find((p) => p.name === 'IsExternal' && /^Pset_SpaceCommon$/i.test(p.set));
        const external = ext ? /^(true|\.?t\.?|1|ja|yes)$/i.test(ext.value) : kind === 'EXTERNAL';
        let category = ''; let categoryFrom = '';
        for (const z of zonesOf.get(rid) || []) { for (const n of zones.get(z) || []) { category = categoryOf(n); if (category) { categoryFrom = 'zone'; break; } } if (category) break; }
        if (!category) { category = categoryOf(String(r[3] || '').split(/[;,|]/).map((x) => x.trim()).find((x) => categoryOf(x)) || ''); if (category) categoryFrom = 'classification'; }
        if (!category) { const p = own.find((x) => PROPERTY.test(x.name) && categoryOf(x.value)); if (p) { category = categoryOf(p.value); categoryFrom = 'property'; } }
        if (!category && external) { category = 'OPA'; categoryFrom = 'external'; }
        // Bruttoarea drawn in Bearbeta (ui/bearbeta/build-tools): the area its outline has, where no quantity says it.
        const planned = kind === 'GFA' ? Number((own.find((p) => p.name === 'GrossPlannedArea' && /^Pset_SpaceCommon$/i.test(p.set)) || {}).value) || null : null;
        const name = FLOOR.find((k) => q[k] !== undefined && k !== 'GrossFloorArea') || (q.GrossFloorArea !== undefined ? 'GrossFloorArea' : '');
        const shape = !name && !planned && shapes.get(rid) > 0 ? /** @type {number} */ (shapes.get(rid)) : null;
        return { id: rid, name: String(r[1] || ''), longName: text(a[7]), storey: String(r[2] || ''), kind, external, category, categoryFrom, zones: (zonesOf.get(rid) || []).map((z) => ({ id: z, names: zones.get(z) || [] })),
          net: r2(name ? q[name] : planned !== null ? planned : shape), gross: r2(q.GrossFloorArea !== undefined ? q.GrossFloorArea : null), from: name || (planned !== null ? 'GrossPlannedArea' : '') || (shape !== null ? 'geometry' : '') };
      });
      // The storeys in the model's order, their gross planned areas by name.
      const order = ((meta && meta.model && meta.model.storeys) || []).map((s) => String(s.name));
      for (const r of rooms) if (r.storey && !order.includes(r.storey)) order.push(r.storey);
      const planned = new Map();
      for (const r of await exec(engine, "select e.attribut, p.varde from _properties p join _entities e on e.id = p.id where upper(e.typ) = 'IFCBUILDINGSTOREY' and p.uppsattning = 'Pset_BuildingStoreyCommon' and p.namn = 'GrossPlannedArea'")) {
        const v = Number(r[1]); if (Number.isFinite(v)) planned.set(text(schedule.argsOf(String(r[0]))[2]), v);
      }
      const categories = CATEGORIES.map((c) => (c.startsWith('BRA-') ? 'BRA-' + c.slice(4).toLowerCase() : c)).filter((c) => rooms.some((r) => r.category === c));
      const storeys = order.map((name) => {
        const here = rooms.filter((r) => r.storey === name);
        const gfa = here.filter((r) => r.kind === 'GFA');
        const gfaArea = gfa.reduce((s, r) => s + (r.gross !== null ? r.gross : r.net || 0), 0);
        const bta = gfa.length ? r2(gfaArea) : planned.has(name) ? r2(planned.get(name)) : null;
        const btaFrom = gfa.length ? 'gfa' : planned.has(name) ? 'planned' : '';
        const net = here.filter((r) => r.kind !== 'GFA' && !r.external);
        const sums = {};
        for (const c of categories) sums[c] = r2(here.filter((r) => r.kind !== 'GFA' && r.category === c).reduce((s, r) => s + (r.net || 0), 0));
        return { name, bta, btaFrom, nta: r2(net.reduce((s, r) => s + (r.net || 0), 0)), categories: sums };
      }).filter((s) => s.bta !== null || rooms.some((r) => r.storey === s.name));
      return { rooms, storeys, categories };
    }

    /**
     * The areas as a table: per storey (with a row for the whole building) or per room. Column labels are given by `label`.
     * @param {any} got areasOf's result @param {'storeys'|'rooms'} by @param {(key: string, p?: any) => string} t
     * @returns {{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}}
     */
    function tableOf(got, by, t) {
      if (by === 'rooms') {
        const columns = [['vaning', 'text'], ['namn', 'text'], ['langt_namn', 'text'], ['kategori', 'text'], ['kategori_ur', 'text'], ['nta_m2', 'number'], ['area_ur', 'text'], ['slag', 'text']]
          .map(([name, type]) => ({ name, type, label: t('areas.col.' + name) }));
        return { columns, rows: got.rooms.map((r) => [r.storey, r.name, r.longName, r.category, r.categoryFrom ? t('areas.from.' + r.categoryFrom) : '', r.net,
          r.from ? (r.from === 'geometry' ? t('areas.from.geometry') : r.from) : '', r.kind || '']) };
      }
      const columns = [['vaning', 'text'], ['bta_m2', 'number'], ['bta_ur', 'text'], ['nta_m2', 'number']].concat(got.categories.map((c) => [c.toLowerCase().replace('-', '_') + '_m2', 'number', c]))
        .map(([name, type, label]) => ({ name, type, label: label ? `${label} (m²)` : t('areas.col.' + name) }));
      const rows = got.storeys.map((s) => [s.name, s.bta, s.btaFrom ? t('areas.from.' + s.btaFrom) : '', s.nta].concat(got.categories.map((c) => s.categories[c])));
      if (got.storeys.length > 1) {
        const sum = (f) => r2(got.storeys.reduce((a, s) => a + (f(s) || 0), 0));
        const allBta = got.storeys.every((s) => s.bta !== null);
        rows.push([t('areas.total'), allBta ? sum((s) => s.bta) : null, '', sum((s) => s.nta)].concat(got.categories.map((c) => sum((s) => s.categories[c]))));
      }
      return { columns, rows };
    }

    return { CATEGORIES, categoryOf, planArea, areasOf, tableOf };
  });
})();
