// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An environmental product declaration out of a file (data/epd-file) laid on a type or a material of a building model (P-2444), in
 * IFC's own places and nowhere else: Pset_EnvironmentalImpactIndicators per declared unit, Pset_EnvironmentalImpactValues for each whole
 * element, and an IfcDocumentReference to the declaration (names after IFC 4.3, standards.buildingsmart.org, read 2026-12-25).
 *
 * What IFC holds decides what is written. A set is there once on an object (IfcObject.UniquePropertySetNames), and it has one phase, so
 * the file gets A1–A3 as PRODUCTION; the later stages are kept with the model in the app (analysis/climate-kept) and said to be. Both sets are an element's or its type's, never a material's: a material's declaration is written where the material is all an
 * element is made of. An indicator is written only where IFC's own means the same and in the same substance: acidification, ozone and
 * eutrophication as +A1 counts them, not as +A2 does. A value that is missing is not written.
 *
 * The declared unit is met by what the elements hold: the same unit first, else m³, m², kg or pieces by way of a density, a thickness or
 * a weight that the file, the model or the person gives; without one, nothing is converted and it is said what is needed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/epd-fit', ['data/epd-file', 'analysis/climate', 'analysis/climate-declaration', 'analysis/element-impact', 'data/datasets', 'platform/turns'], (file, climate, declaration, impact, datasets, turns) => {
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    const num = (v, digits = 10) => Number(v.toPrecision(digits));
    /** The units a row of a model can hold, in the order they are tried. */
    const UNITS = ['m3', 'm2', 'kg', 'st'];
    const IDS = 500; const GROUPS = 150; const TEXT = 255;
    /** IFC's indicator → the declaration's code, the set it must be of ('' for any) and the measure it is written in. */
    const MAP = [['TotalPrimaryEnergyConsumption', '', '', 'energy'], ['WaterConsumption', 'FW', '', 'volume'], ['HazardousWaste', 'HWD', '', 'mass'], ['NonHazardousWaste', 'NHWD', '', 'mass'], ['RadioactiveWaste', 'RWD', '', 'mass'],
      ['RenewableEnergyConsumption', 'PERT', '', 'energy'], ['NonRenewableEnergyConsumption', 'PENRT', '', 'energy'], ['ResourceDepletion', 'ADPE', '', 'mass'], ['StratosphericOzoneLayerDestruction', 'ODP', '', 'mass'],
      ['AtmosphericAcidification', 'AP', 'A1', 'mass'], ['Eutrophication', 'EP', 'A1', 'mass'], ['PhotochemicalOzoneFormation', 'POCP', 'A1', 'mass']];

    // ---- the declared unit and what the elements hold ------------------------------------------------------------------------------
    /**
     * How much of a unit the declaration's reference flow is. @param {any} epd @param {string} unitId
     * @param {{unit?: {id: string, amount: number}|null, density?: number|null, thickness?: number|null, piece?: number|null, from?: Record<string, string>}} [given] what the file does not say; `from` who says each ('model', else the person)
     * @returns {{amount: number, via: Array<{key: string, value: number, from: string}>}|null} null when it cannot be told
     */
    function amountOf(epd, unitId, given = {}) {
      const base = epd.unit || given.unit; if (!base || !(base.amount > 0)) return null;
      const material = epd.material || {}; const said = (key) => { const own = material[key]; const x = /** @type {any} */ (given)[key]; return own > 0 ? { value: own, from: 'file' } : x > 0 ? { value: x, from: (given.from || {})[key] || 'person' } : null; };
      /** @type {Map<string, {amount: number, via: any[]}>} */ const known = new Map([[base.id, { amount: base.amount, via: [] }]]);
      const put = (id, from, key, f) => { const a = known.get(from); const by = said(key); if (!a || !by || known.has(id)) return; known.set(id, { amount: f(a.amount, by.value), via: a.via.concat({ key, value: by.value, from: by.from }) }); };
      if (epd.unit) for (const x of epd.others) if (!known.has(x.unit)) known.set(x.unit, { amount: x.amount, via: [{ key: 'flow', value: x.amount, from: 'file' }] });
      const into = (a, k) => a * k; const by = (a, k) => a / k;
      put('kg', base.id, 'toKg', by);
      for (let i = 0; i < 4; i++) { put('kg', 'm', 'linear', into); put('kg', 'm2', 'grammage', into); put('kg', 'st', 'piece', into); put('kg', 'm3', 'density', into); put('m3', 'm2', 'thickness', into); put('m3', 'kg', 'density', by); put('m2', 'm3', 'thickness', by); put('m2', 'kg', 'grammage', by); put('st', 'kg', 'piece', by); }
      return known.get(unitId) || null;
    }
    /** What each element holds of each unit, null where it cannot be told: the sum of its materials, the area they share, the one piece it is. @param {any[]} posts one element's */
    const heldOf = (posts) => Object.fromEntries(UNITS.map((u) => { const v = posts.map((p) => declaration.shareOf(p, posts, u, () => null)); return [u, v.length && v.every(finite) ? num(v.reduce((s, x) => s + x, 0), 12) : null]; }));
    /**
     * The unit a declaration is laid in and how many of it the reference flow is.
     * @param {any} epd @param {Array<Record<string, number|null>>} held heldOf each element @param {any} given amountOf's
     * @returns {{unitId: string, amount: number, via: any[], held: boolean, needs: string[]}} `needs` what must be given first: 'unit', 'density', 'thickness', 'piece' or 'quantity'
     */
    function fit(epd, held, given) {
      const base = epd.unit || given.unit; const none = { unitId: '', amount: 0, via: [], held: false };
      if (!base || !(base.amount > 0)) return Object.assign(none, { needs: ['unit'] });
      const all = (u) => held.length > 0 && held.every((x) => finite(x[u]) && /** @type {number} */ (x[u]) > 0);
      for (const u of [base.id].concat(UNITS.filter((x) => x !== base.id))) { const a = all(u) ? amountOf(epd, u, given) : null; if (a) return { unitId: u, amount: a.amount, via: a.via, held: true, needs: [] }; }
      for (const lack of [['density'], ['thickness'], ['density', 'thickness'], ['piece']]) {
        const tried = Object.assign({}, given, Object.fromEntries(lack.map((k) => [k, given[k] || 1])));
        if (UNITS.some((u) => all(u) && amountOf(epd, u, tried))) return Object.assign(none, { needs: lack.filter((k) => !given[k]) });
      }
      return Object.assign(none, { unitId: base.id, amount: base.amount, needs: ['quantity'] });
    }

    // ---- the model ------------------------------------------------------------------------------------------------------------------
    /** The file's units of mass and energy: how many kilograms and megajoules one is; energy null when the file has none this can be read from. @param {any} engine */
    async function unitsOf(engine) {
      const rows = await engine.exec("select attribut from _entities where upper(typ) = 'IFCSIUNIT' and (attribut like '%MASSUNIT%' or attribut like '%ENERGYUNIT%')").catch(() => []);
      const texts = (rows[0] ? rows[0].values : []).map((r) => String(r[0])); const of = (kind) => texts.filter((x) => new RegExp('\\b' + kind + '\\b').test(x));
      const P = { KILO: 1e3, MEGA: 1e6, GIGA: 1e9 }; const prefix = (x) => { const m = /\b(KILO|MEGA|GIGA)\b/.exec(x); return m ? P[/** @type {'KILO'} */ (m[1])] : 1; };
      const mass = of('MASSUNIT').filter((x) => /GRAM/.test(x)); const energy = of('ENERGYUNIT').filter((x) => /JOULE/.test(x));
      return { mass: mass.length === 1 ? prefix(mass[0]) / 1000 : 1, energy: energy.length === 1 ? prefix(energy[0]) / 1e6 : null };
    }
    /**
     * What a declaration can be laid on in a model. @param {string} id the dataset
     * @returns {Promise<{id: string, schema: string, mass: number, energy: number|null, types: any[], materials: any[], held: Map<number, any>, entities: any[], own: Map<number, Set<string>>, typed: Map<number, Set<string>>}>}
     *   a target: {key, kind, name, cls, ids, target: ids the sets are written on, held: elements with quantities, mixed: elements of several materials, density}
     */
    async function read(id) {
      const { engine } = await datasets.ensureOpen(id); const schedule = D.require('analysis/schedule'); const meta = await datasets.get(id); const data = await climate.gather(id); const pace = turns.pace(turns.SHORT);
      const ask = async (names) => { const r = await engine.exec(`select id, typ, attribut from _entities where upper(typ) in (${names.map((x) => `'${x}'`).join(',')})`).catch(() => []); return (r[0] ? r[0].values : []).map((x) => ({ id: Number(x[0]), typ: String(x[1]), args: schedule.argsOf(String(x[2] || '')) })); };
      const entities = await ask(['IFCRELDEFINESBYTYPE', 'IFCRELASSOCIATESDOCUMENT', 'IFCDOCUMENTREFERENCE', 'IFCDOCUMENTINFORMATION']);
      const posts = new Map(); for (const p of data.posts) { const l = posts.get(p.id); if (l) l.push(p); else posts.set(p.id, [p]); }
      const held = new Map(); for (const [eid, list] of posts) { if (pace.due()) await pace.rest(); held.set(eid, heldOf(list)); }
      const elements = new Map(data.elements.map((e) => [e.id, e])); const ref = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
      const density = new Map(); for (const r of data.materialProps || []) if (r[2] === 'MassDensity' && finite(r[3]) && r[3] > 0) density.set(r[0], r[3]);
      const densityOf = (ids) => { const all = new Set(ids.flatMap((x) => (posts.get(x) || []).map((p) => density.get(p.material) || 0))); const one = Array.from(all); return one.length === 1 && one[0] ? one[0] : null; };
      // The types, by their own names, with the elements that are of them.
      const byType = new Map(); for (const rel of entities) if (/^IFCRELDEFINESBYTYPE$/i.test(rel.typ)) { const type = ref(rel.args[5]); const of = (Array.isArray(rel.args[4]) ? rel.args[4] : []).map(ref).filter((x) => x !== null && elements.has(x)); if (type !== null && of.length) byType.set(type, (byType.get(type) || []).concat(of)); }
      const named = byType.size ? (await engine.exec(`select id, typ, attribut from _entities where id in (${Array.from(byType.keys()).join(',')})`))[0] : null;
      const types = (named ? named.values : []).map((x) => { const tid = Number(x[0]); const args = schedule.argsOf(String(x[2] || '')); const ids = byType.get(tid); const text = (v) => { const y = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof y === 'string' ? y.trim() : ''; };
        return { key: 'type:' + tid, kind: 'type', name: text(args[2]) || elements.get(ids[0]).typnamn || '', cls: String(x[1]), ids, target: [text(args[0]) || tid], of: tid, mixed: [], density: densityOf(ids) }; });
      // The materials: written on the elements that are nothing else, or on their type when that holds for all of it.
      const byMaterial = new Map(); for (const p of data.posts) if (String(p.key).startsWith('m:')) { const m = byMaterial.get(p.key) || { key: p.key, kind: 'material', name: p.name || p.label, cls: 'IfcMaterial', all: new Set() }; m.all.add(p.id); byMaterial.set(p.key, m); }
      const typeOf = new Map(); for (const x of types) for (const e of x.ids) typeOf.set(e, x);
      const materials = Array.from(byMaterial.values()).map((m) => {
        const pure = new Set(Array.from(m.all).filter((e) => (posts.get(e) || []).every((p) => p.key === m.key))); const whole = new Set(Array.from(pure).map((e) => typeOf.get(e)).filter((x) => x && x.ids.every((e) => pure.has(e))));
        const target = Array.from(whole).flatMap((x) => x.target).concat(Array.from(pure).filter((e) => !whole.has(typeOf.get(e))).map((e) => elements.get(e).guid || e));
        const ids = Array.from(pure); return { key: m.key, kind: 'material', name: m.name, cls: m.cls, ids, target, of: null, mixed: Array.from(m.all).filter((e) => !pure.has(e)), density: densityOf(ids.length ? ids : []) };
      });
      // The sets that are there already, an element's own and its type's.
      const own = new Map(); const typed = new Map(); const sets = await engine.exec(`select distinct id, uppsattning, kalla from _properties where uppsattning in ('${impact.INDICATORS}', '${impact.VALUES}')`).catch(() => []);
      for (const [eid, set, from] of sets[0] ? sets[0].values : []) { const into = from === 'typ' ? typed : own; if (!into.has(Number(eid))) into.set(Number(eid), new Set()); into.get(Number(eid)).add(String(set)); }
      const byName = (a, b) => a.name.localeCompare(b.name); const guid = (e) => elements.get(e).guid || e;
      return { id, schema: String((meta && meta.model && meta.model.schema) || ''), ...(await unitsOf(engine)), types: types.sort(byName), materials: materials.sort(byName), held, posts, guid, entities, own, typed };
    }

    // ---- the steps ------------------------------------------------------------------------------------------------------------------
    /**
     * The values of A1–A3 IFC has a place for, for the whole reference flow, in kilograms, megajoules and cubic metres.
     * @param {any} epd @param {{indicator: string, picked?: Record<string, string>}} choice `indicator` the code of the climate indicator
     * @returns {Array<{name: string, value: number, measure: string}>}
     */
    function valuesOf(epd, choice) {
      const of = (code, set) => file.valueOf(epd, set ? file.byCode(epd, code, set) : file.byCode(epd, code), 'A1-A3', choice.picked);
      const out = []; const gwp = of(choice.indicator, ''); if (gwp !== null) out.push({ name: 'ClimateChange', value: gwp, measure: 'mass' });
      for (const [name, code, set, measure] of MAP) {
        const parts = code ? [of(code, set)] : [of('PERT', ''), of('PENRT', '')];
        if (parts.every((v) => v !== null)) out.push({ name, value: parts.reduce((s, v) => s + v, 0), measure });
      }
      return out;
    }
    const chunks = (list) => { const out = []; for (let i = 0; i < list.length; i += IDS) out.push(list.slice(i, i + IDS)); return out; };
    /**
     * The steps in Ändringar, one change set and so one version to undo. @param {any} epd @param {any} model read()'s @param {any} target one of its types or materials
     * @param {{unitId: string, amount: number, held: boolean}} fitted @param {{indicator: string, picked?: Record<string, string>, whole?: boolean, about?: string}} choice
     *   `whole` the elements' own values too, `about` the document's description
     * @returns {{steps: any[], perUnit: number|null, left: string[], replaced: number, hidden: number, groups: number}} `left` the values left out since the file has no energy unit,
     *   `replaced` how many have a declaration that is replaced, `hidden` elements whose own set goes before the type's, `groups` 0 when the elements' values are not written
     */
    function stepsOf(epd, model, target, fitted, choice) {
      const steps = []; const left = []; const unit = impact.unitProperty(model.schema); const number = String(epd.number || epd.uuid).slice(0, TEXT); let groups = 0; let replaced = 0; let hidden = 0; let perUnit = null;
      const inFile = (x, amount) => (x.measure === 'mass' ? num(x.value * amount / model.mass) : x.measure === 'energy' ? (model.energy ? num(x.value * amount / model.energy) : null) : num(x.value * amount));
      if (unit && target.target.length) {
        const values = valuesOf(epd, choice); const written = values.map((x) => ({ x, value: inFile(x, 1 / fitted.amount) }));
        for (const w of written) if (w.value === null) left.push(w.x.name);
        const properties = [{ name: 'FunctionalUnitReference', value: number }, { name: unit, value: fitted.unitId }, { name: 'LifeCyclePhase', value: 'PRODUCTION' }].concat(/** @type {any[]} */ (written.filter((w) => w.value !== null).map((w) => ({ name: w.x.name + 'PerUnit', value: w.value }))));
        const gwp = written.find((w) => w.x.name === 'ClimateChange'); perUnit = gwp && gwp.value !== null ? num(gwp.value * model.mass, 12) : null;
        // What an earlier declaration left on the same objects goes first: the sets would otherwise be a mix of two.
        const ids = target.ids; const setsOn = (e, set) => { const x = model.own.get(e); return !!x && x.has(set); }; const typeHad = (set) => ids.some((e) => { const x = model.typed.get(e); return !!x && x.has(set); });
        const oldOwn = ids.filter((e) => setsOn(e, impact.VALUES) || (target.kind === 'material' && setsOn(e, impact.INDICATORS)));
        if (target.kind === 'type') hidden = ids.filter((e) => setsOn(e, impact.INDICATORS)).length;
        const both = [impact.INDICATORS, impact.VALUES]; const onTypes = target.kind === 'type' ? target.target : target.target.filter((x) => !ids.some((e) => model.guid(e) === x));
        if (onTypes.length && (typeHad(both[0]) || typeHad(both[1]))) { const had = onTypes; for (const some of chunks(had)) steps.push({ tool: 'remove_psets', args: { ids: some, psets: both, confirm: true } }); replaced += had.length; }
        if (oldOwn.length) { for (const some of chunks(oldOwn.map(model.guid))) steps.push({ tool: 'remove_psets', args: { ids: some, psets: target.kind === 'type' ? [impact.VALUES] : both, confirm: true } }); replaced += oldOwn.length; }
        for (const some of chunks(target.target)) steps.push({ tool: 'set_properties', args: { ids: some, pset: impact.INDICATORS, properties } });
        // The whole element's: the value per unit times what it holds, the elements that hold alike together.
        if (choice.whole && fitted.held) {
          const by = new Map(); for (const e of ids) { const v = (model.held.get(e) || {})[fitted.unitId]; if (!finite(v) || !(v > 0) || (target.kind === 'type' && setsOn(e, impact.INDICATORS))) continue; const k = String(v); if (!by.has(k)) by.set(k, { v, ids: [] }); by.get(k).ids.push(model.guid(e)); }
          if (by.size <= GROUPS) { groups = by.size; for (const g of by.values()) for (const some of chunks(g.ids)) steps.push({ tool: 'set_properties', args: { ids: some, pset: impact.VALUES, properties: values.map((x) => ({ name: x.name, value: inFile(x, g.v / fitted.amount) })).filter((p) => p.value !== null) } }); }
        }
      }
      // The declaration as a document; one with another number on the same objects is taken off them.
      if (target.target.length) {
        const old = new Map(); for (const e of [target.of].concat(target.kind === 'material' ? target.ids : []).filter((x) => x !== null)) for (const d of impact.epdDocuments(model.entities, e)) if (d.number && d.number !== number && !d.fromType) old.set(d.number, (old.get(d.number) || new Set()).add(target.kind === 'type' ? target.target[0] : model.guid(e)));
        for (const [had, on] of old) for (const some of chunks(Array.from(on))) steps.push({ tool: 'set_document', args: { ids: some, identification: had, remove: true } });
        const name = (/^epd/i.test(epd.name) || epd.kind === 'generic' ? epd.name : 'EPD ' + epd.name).slice(0, TEXT);
        for (const some of chunks(target.target)) steps.push({ tool: 'set_document', args: Object.assign({ ids: some, name, identification: number }, epd.link ? { location: epd.link } : {}, choice.about ? { description: choice.about.slice(0, TEXT) } : {}) });
      }
      return { steps, perUnit, left, replaced, hidden, groups };
    }

    // ---- the climate calculation ---------------------------------------------------------------------------------------------------
    /** The later stages the climate calculation takes from a declaration, and the module each is there. */
    const LATER = { C1: 'c1', C2: 'c2', C3: 'c3', C4: 'c4', D: 'd1' };
    /** The later stages per unit. @param {any} epd @param {{amount: number}} fitted @param {{indicator: string, picked?: Record<string, string>}} choice @returns {Record<string, number>} */
    function laterOf(epd, fitted, choice) {
      const x = file.byCode(epd, choice.indicator); const out = /** @type {Record<string, number>} */ ({});
      for (const [stage, module] of Object.entries(LATER)) { const v = file.valueOf(epd, x, stage, choice.picked); if (v !== null) out[module] = num(v / fitted.amount); }
      return out;
    }
    /**
     * Keep what the climate tools need beside the IFC file: which indicator the value is and that the person has said it is reviewed, the later
     * stages, and for a material in elements of several its own entries. @param {string} id the model's dataset @param {any} epd @param {any} target @param {{unitId: string, amount: number}} fitted
     * @param {{indicator: string, as: string, picked?: Record<string, string>, reviewed: boolean, shared?: boolean}} choice `as` what the climate tools count the value as, `shared` for the material in elements of several too
     * @param {number|null} perUnit stepsOf's
     */
    async function keep(id, epd, target, fitted, choice, perUnit) {
      const life = D.require('analysis/climate-life'); const number = String(epd.number || epd.uuid).slice(0, TEXT); const later = laterOf(epd, fitted, choice);
      if (perUnit === null) return;
      const made = epd.kind === 'generic' ? { generic: true, margin: epd.margin || 0 } : {};
      const key = declaration.modelKey({ source: number, unitId: fitted.unitId, unit: fitted.unitId, perUnit });
      if (target.target.length) { await declaration.setEpd(id, key, Object.assign({ indicator: choice.as, reviewed: choice.reviewed, waste: false }, made)); await life.keepLater(id, key, Object.keys(later).length ? { indicator: choice.as, values: later } : null); }
      if (choice.shared && target.kind === 'material' && target.mixed.length) {
        await declaration.setEpd(id, target.key, Object.assign({ file: true, number, name: epd.name, perUnit, unitId: fitted.unitId, indicator: choice.as, reviewed: choice.reviewed, waste: false }, made));
        const had = (await life.entries(id))[target.key] || null;
        if (Object.keys(later).length) await life.setEntry(id, target.key, { source: number, kind: 'epd', unitId: fitted.unitId, indicator: choice.as, noBio: !!(had && had.noBio), life: had ? had.life : null, values: later });
      }
    }
    return { UNITS, MAP, LATER, amountOf, heldOf, fit, unitsOf, read, valuesOf, stepsOf, laterOf, keep };
  });
})();
