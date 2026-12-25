// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What can be reused, as a part of the building's logbook (P-2005; analysis/logbook-parts), in pure IFC: the elements that are to be taken down, lie in a stock
 * (IfcInventory) or have had their condition assessed (Pset_Condition), each with its size (Qto_…), what holds it (IfcRelConnectsWithRealizingElements with its
 * fasteners), the hazardous substances the model names, those a person suspects or has looked for without finding, and its photos.
 *
 * Nothing is graded: IFC and the rules have no scale for how well a thing can be reused, so the condition, the fastening and the substances stand each for
 * itself, and what the model does not say is said to be unknown. A suspicion is an inspection in the diary whose IfcTask has the identification SUSPECTED, and a
 * search without a find NOTFOUND. `rowsOf`, the steps and the part's words are pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/reuse', ['data/datasets', 'analysis/inventory', 'analysis/climate', 'data/model-status', 'data/log-events', 'data/log-steps', 'ui/i18n'], (datasets, inventory, climate, modelStatus, logEvents, logSteps, i18n) => {
    const t = i18n.t; const clean = (v) => String(v === null || v === undefined ? '' : v).trim(); const uniq = (list) => Array.from(new Set(list.filter(Boolean)));
    const STOCK = 'IFCINVENTORY'; const PSET = 'Pset_Condition'; const CONDITION = { AssessmentCondition: 'condition', AssessmentDate: 'day', AssessmentDescription: 'about' };
    /** What an inspection says of a hazardous substance, by its IfcTask's Identification. */ const HAZARD = { suspected: 'SUSPECTED', notfound: 'NOTFOUND' };
    const PICTURE = /\.(jpe?g|png|webp|heic|heif|gif|tiff?)$/i; const SIZES = ['Length', 'Width', 'Height', 'Depth', 'Thickness']; const LOOSE = ['GLUE', 'MORTAR', 'WELD'];

    /** A joint in words: by a fastener's kind, or by its class when it has none. @param {{cls: string, kind: string}} j */
    function jointText(j) {
      const kind = clean(j.kind); if (!j.cls) return kind; const word = kind && i18n.has('logbook.reuse.joint.' + kind) ? t('logbook.reuse.joint.' + kind) : kind;
      return word || t(j.cls === 'IFCMECHANICALFASTENER' ? 'logbook.reuse.joint.mechanical' : 'logbook.reuse.joint.other');
    }
    /** Whether a joint is made by screws and the like, by glue, mortar or welds, or not known. @param {{cls: string, kind: string}} j @returns {'mechanical'|'bonded'|''} */
    const heldBy = (j) => (j.cls === 'IFCMECHANICALFASTENER' ? 'mechanical' : j.cls === 'IFCFASTENER' && LOOSE.includes(j.kind) ? 'bonded' : '');

    /**
     * @typedef {{id: number, guid: string, cls: string, name: string, type: string, storey: string, stock: string, demolish: boolean, condition: string, day: string, about: string, sizes: Array<{name: string, value: number, unit: string}>, joints: string[], held: string[],
     *   hazards: string[], suspected: string[], notfound: string[], photos: Array<{name: string, sum: string, location: string}>, maker: string, model: string, gtin: string}} ReuseRow held: mechanical or bonded, for what is known
     * @typedef {{elements: Array<{id: number, guid: string, cls: string, name: string, type: string, storey: string}>, demolish: number[], conditions: Map<number, any>, sizes: Map<number, any[]>, hazards: Map<number, string[]>, products: Map<number, any>}} ReuseData
     */
    /** The rows, by stock and then by class and name. @param {any} read data/log-events' @param {ReuseData} data @returns {ReuseRow[]} */
    function rowsOf(read, data) {
      const stock = new Map(); for (const g of stocksOf(read)) for (const id of g.members) stock.set(id, uniq([stock.get(id), g.name]).join('; ')); const down = new Set(data.demolish);
      const papers = new Map(); for (const p of (read && read.papers) || []) for (const id of p.on || []) papers.set(id, (papers.get(id) || []).concat(p)); const events = new Map();
      for (const e of (read && read.events) || []) if (e.kind === 'INSPECTION' && e.done) for (const x of e.elements) events.set(x.id, (events.get(x.id) || []).concat(e));
      return data.elements.filter((x) => stock.has(x.id) || down.has(x.id) || data.conditions.has(x.id)).map((x) => {
        const c = data.conditions.get(x.id) || {}; const own = events.get(x.id) || []; const p = data.products.get(x.id) || {}; const joints = (read && read.joints && read.joints.get(x.id)) || [];
        const photos = new Map(); for (const d of (papers.get(x.id) || []).concat(own.flatMap((e) => e.documents))) if (PICTURE.test(d.name) || PICTURE.test(d.location.split(/[?#]/)[0])) photos.set(d.sum || d.location || d.name, { name: d.name, sum: d.sum, location: d.location });
        const said = (ident) => uniq(own.filter((e) => e.ident.split(/\s/)[0] === ident).map((e) => e.name));
        return { ...x, stock: stock.get(x.id) || '', demolish: down.has(x.id), condition: c.condition || '', day: logEvents.dayOf(c.day), about: c.about || '', sizes: data.sizes.get(x.id) || [], joints: uniq(joints.map(jointText)), held: uniq(joints.map(heldBy)),
          hazards: data.hazards.get(x.id) || [], suspected: said(HAZARD.suspected), notfound: said(HAZARD.notfound), photos: Array.from(photos.values()), maker: p.manufacturer || '', model: p.model || '', gtin: p.gtin || '' };
      }).sort((a, b) => Number(!a.stock) - Number(!b.stock) || a.stock.localeCompare(b.stock) || a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
    }
    /** The model's stocks. @param {any} read @returns {any[]} */
    const stocksOf = (read) => ((read && read.groups) || []).filter((g) => g.cls === STOCK);

    /** What the rows are made of. The whole inventory is read only when some element is in question. @param {string} id @param {any} read @returns {Promise<ReuseData>} */
    async function basisOf(id, read) {
      const { engine } = await datasets.ensureOpen(id); const exec = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const demolish = (await modelStatus.of(id)).groups.filter((g) => g.status === 'DEMOLISH').flatMap((g) => g.ids); const conditions = new Map();
      for (const [eid, name, value] of await exec(`select id, namn, varde from _properties where uppsattning = '${PSET}' and varde is not null and varde <> '' order by kalla`)) { const key = CONDITION[name]; const own = conditions.get(eid) || {}; if (key && own[key] === undefined) { own[key] = clean(value); conditions.set(eid, own); } }
      const out = /** @type {ReuseData} */ ({ elements: [], demolish, conditions, sizes: new Map(), hazards: new Map(), products: new Map() }); const on = new Set([...demolish, ...conditions.keys(), ...stocksOf(read).flatMap((g) => g.members)]); if (!on.size) return out;
      out.elements = (await exec('select id, guid, typ, namn, typnamn, vaning from data')).filter((r) => on.has(r[0])).map((r) => ({ id: r[0], guid: clean(r[1]), cls: clean(r[2]), name: clean(r[3]), type: clean(r[4]), storey: clean(r[5]) }));
      for (const [eid, name, value, unit] of await exec(`select id, namn, varde, enhet from _quantities where uppsattning like 'Qto%' and namn in (${SIZES.map((x) => `'${x}'`).join(', ')}) and varde > 0`)) if (on.has(eid) && !(out.sizes.get(eid) || []).some((x) => x.name === name)) out.sizes.set(eid, (out.sizes.get(eid) || []).concat({ name, value: Number(value), unit: clean(unit) }));
      for (const list of out.sizes.values()) list.sort((a, b) => SIZES.indexOf(a.name) - SIZES.indexOf(b.name));
      const [all, settled] = await Promise.all([inventory.gather(id), climate.settled(id)]); const built = inventory.build(all, { settled }); out.products = all.products;
      const put = (eid, what) => { if (on.has(eid)) out.hazards.set(eid, uniq((out.hazards.get(eid) || []).concat(what))); };
      for (const [eid, list] of all.hazards) for (const h of list) put(eid, `${h.name}: ${h.value}`);
      for (const r of inventory.hazardTable(built.elements, built.rows, all.hazards).rows) put(r[0], `${r[7]}: ${r[8]}`);
      return out;
    }

    const upright = (read) => { if (read.old) throw new Error(t('logbook.event.err.old')); }; const most = logSteps.MOST_IDS; const pieces = (ids) => Array.from({ length: Math.ceil(ids.length / most) }, (_x, i) => ids.slice(i * most, (i + 1) * most));
    /**
     * The steps that put elements in a stock, one there is or a new one, and the move in the diary when it has a day. @param {any} read @param {any[]} ops the change set's steps
     * @param {{stock: string, name?: string, day?: string, about?: string}} v stock: its GlobalId, '' for a new one named `name` @param {number[]} ids
     */
    function stockSteps(read, ops, v, ids) {
      upright(read); const has = stocksOf(read).find((g) => g.guid === v.stock); const name = has ? has.name : clean(v.name); if (!name) throw new Error(t('logbook.reuse.err.name'));
      const same = (x) => clean(x).toLowerCase() === name.toLowerCase();
      if (!has && (stocksOf(read).some((g) => same(g.name)) || ops.some((op) => op.tool === 'create_group' && op.ifc_class === 'IfcInventory' && same(op.name)))) throw new Error(t('logbook.reuse.err.taken', { name }));
      const steps = clean(v.day) ? logSteps.all(read, ops, [{ name: t('logbook.reuse.moved', { name }), kind: 'MOVE', day: v.day, about: v.about, elements: ids }]) : []; const [first, ...rest] = pieces(ids);
      // A new stock is made with its first members, and named by its ref for the rest.
      let at = has ? has.guid : ''; if (!has) { at = 'new-' + (logSteps.refsIn(steps) + 1); steps.push({ tool: 'create_group', args: { ifc_class: 'IfcInventory', name, ids: first } }); }
      for (const some of has ? [first, ...rest] : rest) steps.push({ tool: 'set_group', args: { ids: some, id: at, kind: null, name: null } });
      return steps;
    }
    /**
     * The steps that take elements out of a stock, and the move in the diary when it has a day. Those that do not lie in it are passed over. @param {any} read @param {any[]} ops
     * @param {{stock: string, day?: string, about?: string}} v stock: its GlobalId; about: where they go @param {number[]} ids
     */
    function takeSteps(read, ops, v, ids) {
      upright(read); const from = stocksOf(read).find((g) => g.guid === v.stock); const inside = new Set(from ? from.members : []); const own = ids.filter((x) => inside.has(x)); if (!from || !own.length) throw new Error(t('logbook.reuse.err.none', { name: from ? from.name : '' }));
      // Where the parts go stands in the event's name, which the steps and the diary's lists say; a long text is its description alone.
      const to = clean(v.about).length <= 80 ? clean(v.about) : '';
      const steps = clean(v.day) ? logSteps.all(read, ops, [{ name: to ? t('logbook.reuse.taken.to', { name: from.name, to }) : t('logbook.reuse.taken', { name: from.name }), kind: 'MOVE', day: v.day, about: v.about, elements: own }]) : [];
      return steps.concat(pieces(own).map((some) => ({ tool: 'set_group', args: { ids: some, id: from.guid, kind: null, name: null, remove: true } })));
    }
    /**
     * The steps that write the elements' condition, as it stands and as an inspection in the diary, so that the earlier ones stay there, and what was suspected or not found. @param {any} read @param {any[]} ops
     * @param {{condition?: string, day: string, about?: string, hazard?: string, substance?: string, organisation?: string}} v hazard: a key of HAZARD, '' for none @param {number[]} ids @param {Array<{name: string, sum: string}>} files kept beside the model (data/log-files)
     */
    function conditionSteps(read, ops, v, ids, files) {
      upright(read); const condition = clean(v.condition); const day = logEvents.dayOf(v.day); const what = v.hazard ? clean(v.substance) : ''; if (!day) throw new Error(t('logbook.event.err.day'));
      if (!condition && !v.hazard) throw new Error(t('logbook.reuse.err.condition')); if (v.hazard && !what) throw new Error(t('logbook.reuse.err.substance'));
      const documents = files.map((f) => ({ name: f.name, sum: f.sum, day })); const actors = clean(v.organisation) ? [{ name: clean(v.organisation) }] : []; const events = [];
      if (condition) events.push({ name: t('logbook.reuse.assessed', { condition }), about: v.about, documents });
      if (v.hazard) events.push({ name: t('logbook.reuse.' + v.hazard, { name: what }), about: condition ? '' : v.about, identification: HAZARD[v.hazard], documents: condition ? [] : documents });
      const steps = logSteps.all(read, ops, events.map((e) => Object.assign({ kind: 'INSPECTION', day, elements: ids, actors }, e)));
      if (condition) for (const some of pieces(ids)) steps.push({ tool: 'set_properties', args: { ids: some, pset: PSET, properties: [{ name: 'AssessmentDate', value: day }, { name: 'AssessmentCondition', value: condition }].concat(clean(v.about) ? [{ name: 'AssessmentDescription', value: clean(v.about) }] : []) } });
      return steps;
    }

    /** What a size is called to a person: the standard's Width of a wall, a slab or a covering is its thickness, and a slab's Depth its width (G709). @param {string} cls @param {string} name */
    const sizeName = (cls, name) => (name === 'Width' && /^Ifc(Wall|Slab|Roof|Covering|CurtainWall|Plate)/i.test(cls) ? 'Thickness' : name === 'Depth' && /^Ifc(Slab|Roof)/i.test(cls) ? 'Width' : name);
    const sizeText = (/** @type {ReuseRow} */ r) => r.sizes.map((x) => `${t('logbook.reuse.size.' + sizeName(r.cls, x.name))} ${i18n.formatNumber(Number(x.value.toPrecision(6)))}\u00a0${x.unit}`.trim()).join(', ');
    const jointsText = (/** @type {ReuseRow} */ r) => r.joints.join(', ') || t('logbook.reuse.unknown');
    /** What is known of hazardous substances, and by whom. Silence is not a clean bill. @param {ReuseRow} r */
    const hazardText = (r) => [r.hazards.join('; '), r.suspected.join('; '), r.notfound.join('; ')].filter(Boolean).join(' · ') || t('logbook.reuse.unsaid');
    const COLUMNS = ['class', 'name', 'type', 'storey', 'stock', 'status', 'condition', 'day', 'about', 'sizes', 'joints', 'hazards', 'suspected', 'notfound', 'photos', 'maker', 'model', 'gtin'];
    /** The rows as a table, which has the elements' GlobalId. @param {ReuseRow[]} rows */
    const table = (rows) => ({ columns: [{ name: 'guid', type: 'text' }].concat(COLUMNS.map((k) => ({ name: t('logbook.reuse.col.' + k), type: 'text' }))),
      rows: rows.map((r) => [r.guid, r.cls, r.name, r.type, r.storey, r.stock, r.demolish ? t('model.edit.props.status.DEMOLISH') : '', r.condition, r.day, r.about, sizeText(r), jointsText(r), r.hazards.join('; '), r.suspected.join('; '), r.notfound.join('; '), r.photos.map((p) => p.name).join('; '), r.maker, r.model, r.gtin].map((x) => x || null)) });

    const gather = async (/** @type {string} */ id, /** @type {any} */ read) => ({ rows: rowsOf(read, await basisOf(id, read)) });
    const tables = (/** @type {{rows: ReuseRow[]}} */ x) => (x.rows.length ? [Object.assign({ id: 'reuse' }, table(x.rows))] : []);
    const text = (/** @type {{rows: ReuseRow[]}} */ x) => (x.rows.length ? [{ title: t('logbook.reuse.title'), lead: t('logbook.reuse.lead'), head: ['name', 'stock', 'condition', 'sizes', 'joints', 'hazards'].map((k) => t('logbook.reuse.col.' + k)),
      rows: x.rows.map((r) => [r.name || r.cls, r.stock || '–', [r.condition, r.day].filter(Boolean).join(', ') || t('logbook.reuse.unknown'), sizeText(r) || '–', jointsText(r), hazardText(r)]) }] : []);
    const missing = (/** @type {{rows: ReuseRow[]}} */ x) => { const own = x.rows.filter((r) => r.stock); const say = (code, list) => (list.length ? [{ code, n: list.length, of: own.length, examples: list.slice(0, 5).map((r) => r.name || r.guid) }] : []);
      return say('reusecondition', own.filter((r) => !r.condition)).concat(say('reusejoint', own.filter((r) => !r.joints.length))); };
    return { id: 'reuse', HAZARD, jointText, heldBy, stocksOf, rowsOf, stockSteps, takeSteps, conditionSteps, sizeText, jointsText, hazardText, table, gather, tables, text, missing };
  });
})();
