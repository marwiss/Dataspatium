// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two inspections of the same building compared, element by element (P-231): what is new, gone, worse, better or as before, with both
 * conditions, dates and photos. The inspections are tables of findings (docgen/findings), the one with the latest finding being the
 * later. An element is followed on its GlobalId, over the GlobalIds the model has given anew (data/guid-moves), and into another version
 * of the model as the comparison of models does (data/model-diff: on Tag, then on class, name and storey, when the GlobalIds look
 * remade). `save` makes a table of findings of it, with the later inspection in the columns the maintenance plan and the report read,
 * and the earlier in columns of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/finding-compare', ['docgen/findings', 'data/datasets', 'data/dataset-files', 'data/model-diff', 'data/guid-moves'], (findings, datasets, dsFiles, modelDiff, guidMoves) => {
    const t = (k, p) => D.t(k, p);
    const { CHANGES } = findings;
    /** How an element was followed from the earlier inspection to the later. */
    const FOLLOWED = ['guid', 'moved', 'tag', 'name'];
    const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const rank = (c) => { const i = findings.CONDITIONS.indexOf(c); return i < 0 ? findings.CONDITIONS.length : i; };

    /** The latest day of a table's findings, '' without any. @param {string} id @returns {Promise<string>} */
    async function dayOf(id) {
      if (!(await datasets.columns(id)).some((c) => c.name === 'datum')) return '';
      const r = await (await datasets.ensureOpen(id)).engine.exec("select max(substr(datum, 1, 10)) from data where datum like '____-__-__%'");
      return text(r[0] && r[0].values[0] && r[0].values[0][0]);
    }
    /** The other tables of findings that one can be compared with, those of the same model or building first. @param {any} ds @returns {Promise<Array<{id: string, name: string, date: string, model: string, same: boolean}>>} */
    async function choices(ds) {
      const all = await datasets.list(); const out = [];
      const building = (d) => text(d.source && d.source.building && d.source.building.byggnad);
      for (const d of all) {
        if (d.id === ds.id || !findings.isInspection(d)) continue;
        const from = all.find((m) => m.id === d.source.from);
        out.push({ id: d.id, name: d.name, made: d.createdAt || '', date: await dayOf(d.id).catch(() => ''), model: from ? from.name : text(d.source.building && d.source.building.modell), same: d.source.from === ds.source.from || (building(d) !== '' && building(d) === building(ds)) });
      }
      return out.sort((a, b) => Number(b.same) - Number(a.same) || b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
    }

    /** One inspection: its findings by element, those without an element, and its model's elements when the model is here. @param {string} id */
    async function inspectionOf(id) {
      const meta = await datasets.get(id);
      if (!findings.isInspection(meta)) throw new Error(t('inspcompare.err.table'));
      const names = (await datasets.columns(id)).map((c) => c.name);
      const from = await datasets.get(meta.source.from).catch(() => null);
      const model = from && from.kind === 'model' ? from : null;
      const elements = model ? await modelDiff.elementsOf((await datasets.ensureOpen(model.id)).engine) : null;
      const moves = model ? await guidMoves.of(model.id) : {};
      /** @type {Map<string, any[]>} */ const byElement = new Map(); const apart = [];
      for (const row of await datasets.allRows(id)) {
        const r = Object.fromEntries(names.map((n, i) => [n, row[i]]));
        const f = { row: r, condition: findings.levelOf(r.skick, 'condition'), priority: findings.levelOf(r.prioritet, 'priority'), date: text(r.datum).slice(0, 10) };
        let guid = text(r.element_guid);
        // The model may have given the element another GlobalId since.
        if (elements && !elements.has(guid) && elements.has(moves[guid])) guid = moves[guid];
        if (!guid) apart.push(f); else if (byElement.has(guid)) /** @type {any[]} */ (byElement.get(guid)).push(f); else byElement.set(guid, [f]);
      }
      return { id, meta, model, elements, moves, byElement, apart, date: await dayOf(id) };
    }
    /** The findings of one element as one: the worst condition with its day and photo, and every observation and measure. @param {any[]|undefined} list */
    function summed(list) {
      if (!list || !list.length) return null;
      const order = list.slice().sort((a, b) => rank(a.condition) - rank(b.condition) || b.date.localeCompare(a.date)); const worst = order[0];
      const join = (name, by) => Array.from(new Set(order.map((f) => text(f.row[name])).filter(Boolean))).join(by) || null;
      const photo = order.find((f) => text(f.row.foto));
      const soon = findings.PRIORITIES.find((p) => order.some((f) => f.priority === p)) || null;
      return { row: worst.row, condition: worst.condition, priority: soon, date: worst.date, title: join('titel', '; '), description: join('beskrivning', ' '), action: join('atgard', '; '), photo: photo ? text(photo.row.foto) : null, count: list.length };
    }
    /** Where the earlier inspection's elements are in the later's model: {earlier GlobalId: [later GlobalId, how]}. @param {any} was @param {any} now */
    async function follow(was, now) {
      /** @type {Map<string, [string, string]>} */ const out = new Map(); const taken = new Set(); const left = [];
      const has = (g) => (now.elements ? now.elements.has(g) : now.byElement.has(g));
      const moved = new Set(); for (const list of [was, now]) for (const [g, fs] of list.byElement) if (fs.some((f) => text(f.row.element_guid) !== g)) moved.add(g);
      const put = (g, to, how) => { if (taken.has(to)) return; taken.add(to); out.set(g, [to, how]); };
      for (const g of was.byElement.keys()) if (has(g) || now.byElement.has(g)) put(g, g, moved.has(g) ? 'moved' : 'guid'); else left.push(g);
      const rest = [];
      for (const g of left) { const to = now.moves[g]; if (to && has(to)) put(g, to, 'moved'); else rest.push(g); }
      if (!rest.length || !now.elements) return out;
      if (was.elements && was.model.id !== now.model.id) {
        const { pairs } = await modelDiff.paired(now.elements, was.elements, now.moves);
        const to = new Map(pairs.map((p) => [p[2], p]));
        for (const g of rest) { const p = to.get(g); if (p) put(g, String(p[0]), String(p[4])); }
        return out;
      }
      // The earlier version of the model is not here, and most of its GlobalIds are not in this one: what the findings say of the element.
      if (out.size >= modelDiff.REMADE * was.byElement.size) return out;
      const key = (cls, name, storey) => (text(cls) && text(name) ? `${text(cls)}|${text(name)}|${text(storey)}`.toLowerCase() : '');
      const once = (entries) => { const m = new Map(); const twice = new Set(); for (const [k, g] of entries) { if (!k) continue; if (m.has(k)) twice.add(k); m.set(k, g); } twice.forEach((k) => m.delete(k)); return m; };
      const here = once(Array.from(now.elements, ([g, e]) => [key(e.fields.typ, e.fields.namn, e.fields.vaning), g]));
      const there = once(rest.map((g) => { const r = was.byElement.get(g)[0].row; return [key(r.ifc_klass, r.element_namn, r.vaning), g]; }));
      for (const [k, g] of there) if (here.has(k)) put(g, here.get(k), 'name');
      return out;
    }
    /** What happened to an element, from its worst condition in each inspection. */
    function changeOf(was, now, there) {
      if (!was) return 'new';
      if (!now) return there ? 'gone' : 'removed';
      if (!was.condition || !now.condition) return 'unsure';
      const d = rank(now.condition) - rank(was.condition);
      return d < 0 ? 'worse' : d > 0 ? 'better' : 'same';
    }
    /**
     * Two inspections compared. @param {string} one @param {string} other tables of findings, in any order
     * @returns {Promise<{was: any, now: any, rows: any[], counts: Record<string, number>}>} `rows` in the order of findings.CHANGES: {change,
     * how, guid, id, cls, name, storey, layer, was, now}, with an inspection's findings summed or null
     */
    async function compare(one, other) {
      const pair = [await inspectionOf(one), await inspectionOf(other)];
      pair.sort((a, b) => a.date.localeCompare(b.date) || text(a.meta.createdAt).localeCompare(text(b.meta.createdAt)));
      const [was, now] = pair; const map = await follow(was, now); const rows = [];
      const add = (change, how, guid, w, n) => {
        const r = (n || w).row; const e = guid && now.elements ? now.elements.get(guid) : null;
        // An id of the earlier version may be another element in this one.
        rows.push({ change, how, guid, id: e ? e.id : n && r.element_id !== undefined ? r.element_id : null, cls: text(r.ifc_klass), name: text(e && e.fields.namn) || text(r.element_namn), storey: text(e && e.fields.vaning) || text(r.vaning), layer: r.byggdel === undefined ? null : r.byggdel, was: w, now: n });
      };
      const seen = new Set();
      for (const [g, list] of was.byElement) {
        const to = map.get(g); const w = summed(list); const n = to ? summed(now.byElement.get(to[0])) : null;
        if (to) seen.add(to[0]);
        add(changeOf(w, n, !!to || !now.elements), to ? to[1] : null, to ? to[0] : g, w, n);
      }
      for (const [g, list] of now.byElement) if (!seen.has(g)) add('new', null, g, null, summed(list));
      // Without an element nothing says that two findings are about the same place.
      for (const f of now.apart) add('apart', null, null, null, summed([f]));
      for (const f of was.apart) add('apart', null, null, summed([f]), null);
      const at = (r) => CHANGES.indexOf(r.change); const worst = (r) => rank((r.now || r.was).condition);
      rows.sort((a, b) => at(a) - at(b) || worst(a) - worst(b));
      return { was, now, rows, counts: Object.fromEntries(CHANGES.map((c) => [c, rows.filter((r) => r.change === c).length])) };
    }

    /**
     * A comparison as a table of findings of the later inspection's model, with the photos of both. What only the earlier has gets no
     * condition or priority, so that the maintenance plan gives it no year, and what still stands is to be checked.
     * @param {any} got compare's @returns {Promise<any>} the dataset
     */
    async function save(got) {
      const { was, now, rows } = got; const files = []; const used = new Set(); const kept = new Map();
      /** The photo among the new table's files; two photos with one name get a number. */
      async function photo(side, name) {
        if (!name) return null;
        const key = side.id + '/' + name;
        if (kept.has(key)) return kept.get(key);
        const file = await dsFiles.read(side.id, name); let as = name;
        for (let i = 2; used.has(as); i++) as = name.replace(/(\.[^.]*)?$/, (end) => ` (${i})${end}`);
        used.add(as); kept.set(key, as);
        if (file) files.push({ name: as, kind: 'original', type: file.type, bytes: file.bytes });
        return as;
      }
      const labels = (codes, prefix) => ({ values: 'codes', labels: codes.map((c) => [c, t(prefix + c)]) });
      const columns = findings.columns().concat([{ name: 'forandring', type: 'text', valueLabels: labels(CHANGES, 'inspcompare.change.') }, { name: 'antal', type: 'integer' },
        { name: 'forra_skick', type: 'text', valueLabels: labels(findings.CONDITIONS.slice().reverse(), 'ai.check.condition.') }, { name: 'forra_datum', type: 'date' }, { name: 'forra_titel', type: 'text' }, { name: 'forra_atgard', type: 'text' },
        { name: 'forra_foto', type: 'text' }, { name: 'forra_guid', type: 'text' }, { name: 'foljd', type: 'text', valueLabels: labels(FOLLOWED, 'inspcompare.how.') }]);
      const out = [];
      for (const r of rows) {
        const w = r.was; const n = r.now;
        const still = w && !n && r.change !== 'removed' && (w.condition !== 'good' || w.action);
        out.push([n ? await photo(now, n.photo) : null, r.id, r.guid, n ? n.title : w.title, n ? n.description : null, n ? n.condition : null, n ? n.priority : null,
          n ? n.action : still ? t('inspcompare.check', { date: w.date || was.date || '–' }) : null, (n && n.date) || null, n ? n.row.lat : null, n ? n.row.lon : null, r.cls || null, r.name || null, r.storey || null, r.layer,
          r.change, n ? n.count : null, w ? w.condition : null, (w && w.date) || null, w ? w.title : null, w ? w.action : null, w ? await photo(was, w.photo) : null, w ? text(w.row.element_guid) || null : null, r.how]);
      }
      const building = now.meta.source.building || was.meta.source.building; const name = now.model ? now.model.name : now.meta.name;
      return dsFiles.createDataset({ name: t('inspcompare.table.name', { name }), kind: 'table', description: t('inspcompare.table.description', { was: was.meta.name, wasDate: was.date || '–', now: now.meta.name, nowDate: now.date || '–' }), columns, rows: out, files,
        source: Object.assign({ kind: 'derived', from: now.meta.source.from, tool: 'inspection-compare', compared: [was.id, now.id] }, building ? { building } : {}) });
    }
    return { FOLLOWED, choices, compare, save };
  });
})();
