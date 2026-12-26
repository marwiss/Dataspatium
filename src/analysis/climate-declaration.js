// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The climate declaration counted as it is handed in (P-860), on top of analysis/climate: per square metre of gross floor area
 * (förordning 2021:789, 6 §), with specific climate data from environmental product declarations (EPD) and with the energy of the
 * building site. The rules of BFS 2021:7:
 *   - 4 §: A1–A3 with generic or specific data; specific data come from a third-party reviewed EPD, so an EPD counts only when the
 *     person has said that it is reviewed;
 *   - 5 §: A4 with generic data, or the project's own transports with the database's values for the fuel (analysis/climate-transport), never
 *     an EPD's; 6 §: the waste of a product (A5) with specific data only where A1–A3 have them, the energy always generic;
 *   - 8 §: the uptake of greenhouse gases is not included, so an EPD counts by its GWP-GHG or GWP-fossil, never by its GWP-total.
 * An EPD comes from the model (IFC's Pset_EnvironmentalImpactIndicators on an element or its type, analysis/element-impact) or is
 * entered for a material. The model's is for the whole element, so its materials share it (P-1235). Its unit must answer to a quantity of the row; otherwise the generic value stays and the row says why.
 * The database's A5.1 is the waste's share of the conservative A1–A3 and of A4, (waste factor − 1) × (A1–A3 + A4), tried on the
 * database's version 02.07.000: the waste of a specific product is counted the same way with the EPD's value.
 * The area is the model's own (Areor) or the person's; without one there is no figure per square metre. A material's EPD is kept with
 * the model (analysis/climate-kept), what is said of a declaration in the model for every model that has it, and the area and the energy
 * per model, in the browser beside the other choices of the tool. No DOM, no network.
 * The declaration is handed in before the final clearance (PBL 10 kap. 34 § 2), when the building stands: the person states whether
 * the model shows what is designed or what is built (never guessed), and `against` sets the figures beside an earlier version's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-declaration', ['data/datasets', 'analysis/climate', 'analysis/climate-form', 'analysis/climate-transport', 'analysis/element-impact', 'analysis/areas', 'analysis/schedule', 'analysis/quantity-diff', 'platform/storage/idb', 'ui/i18n', 'platform/turns', 'analysis/climate-kept'], (datasets, climate, form, transport, impact, areas, schedule, quantityDiff, idb, i18n, turns, keptWith) => {
    const t = (k, p) => D.t(k, p);
    const EPD_KEY = 'klimat:epd';
    const SITE_KEY = 'klimat:byggplats';
    /** What an EPD's value is a measure of: the first two leave the uptake out (BFS 2021:7, 8 §). */
    const INDICATORS = ['GWP-GHG', 'GWP-fossil', 'GWP-total'];
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    const r2 = (v) => Math.round(v * 100) / 100;
    async function exec(id, sql, other = null) { const engine = other || (await datasets.ensureOpen(id)).engine; const r = await engine.exec(sql); return r[0] ? r[0].values : []; }

    // ---- specific climate data -------------------------------------------------------------------------------------------
    /**
     * @typedef {{number: string, name?: string, perUnit: number|null, unitId: string, indicator: string, reviewed: boolean, waste: boolean, phase?: string, from: 'model'|'person'}} Entry
     *   an EPD: its number, kg CO₂e per declared unit (kg, m3, m2 or st), what the value is, whether the person has said it is
     *   reviewed, and whether it is used for the waste too; `generic` a value for the kind of product out of another database (ÖKOBAUDAT), with `margin` per cent added there
     */
    /** The key an EPD of the model is kept under: the same declaration in any model. @param {any} epd element-impact's epdOf */
    const modelKey = (epd) => 'e:' + [epd.source, epd.unitId || epd.unit, finite(epd.perUnit) ? Number(epd.perUnit.toPrecision(12)) : epd.perUnit].join('|');
    /** Key → what the person has confirmed of declarations in models, and entered for the materials of this one. @param {string} [id] @returns {Promise<Record<string, any>>} */
    async function epds(id) { return Object.assign(Object.fromEntries(Object.entries((await idb.getSetting(EPD_KEY, null)) || {}).filter(([k]) => keptWith.isDeclaration(k))), id ? (await keptWith.of(id)).epd : {}); }
    /** Keep an entry for a material of a model (its key) or for a declaration in it; null forgets it. @param {string} id @param {string} key @param {any} entry @returns {Promise<Record<string, any>>} epds() */
    async function setEpd(id, key, entry) {
      if (keptWith.isDeclaration(key)) await idb.changeSetting(EPD_KEY, {}, (was) => { const all = Object.assign({}, was); if (entry) all[key] = entry; else delete all[key]; return all; });
      else await keptWith.set(id, 'epd', key, entry);
      return epds(id);
    }
    /** The rows of the model's declarations, per element in the file's order. @param {string} id @param {any} [engine] @returns {Promise<Map<any, any[]>>} */
    async function epdRows(id, engine) {
      const by = new Map(); const pace = turns.pace(turns.SHORT);
      for (const [eid, uppsattning, namn, varde, tal, enhet, kalla] of await exec(id, `select id, uppsattning, namn, varde, tal, enhet, kalla from _properties where uppsattning in ('${impact.INDICATORS}', '${impact.VALUES}') order by rowid`, engine)) {
        if (pace.due()) await pace.rest();
        if (!by.has(eid)) by.set(eid, []);
        by.get(eid).push({ uppsattning, namn, varde, tal, enhet, kalla });
      }
      return by;
    }
    /** The declarations the model gives its elements: element id → epdOf, of the production when the element has values of several phases. @param {string} id @param {any} [engine] another version's @returns {Promise<Map<number, any>>} */
    async function modelEpds(id, engine) {
      const out = new Map(); const pace = turns.pace(turns.SHORT);
      for (const [eid, rows] of await epdRows(id, engine)) { if (pace.due()) await pace.rest(); const all = impact.phasesOf(rows).map((x) => impact.epdOf(x)).filter(Boolean); const epd = all.find((e) => e.phase === 'PRODUCTION') || all.find((e) => !e.phase) || impact.epdOf(rows); if (epd) out.set(Number(eid), epd); }
      return out;
    }
    /** An EPD of the model with what the person has said of it. @param {any} epd @param {Record<string, any>} kept @returns {Entry} */
    function entryOf(epd, kept) {
      const said = kept[modelKey(epd)] || {};
      return { number: epd.source, perUnit: epd.perUnit, unitId: epd.unitId, phase: epd.phase, indicator: said.indicator || '', reviewed: !!said.reviewed, waste: !!said.waste, from: 'model', generic: !!said.generic, margin: said.margin || 0 };
    }
    /** Whether a generic value out of another country's database counts: the guidance to TEK17 § 17-1 allows it, and the Swedish, Danish and Finnish declarations have databases of their own. */
    const othersCount = () => D.require('data/ruleset-choice').ruledBy('climate', 'NO');
    /** What a generic value is raised by, so that it has the 25 per cent TEK17's guidance asks for with what its source has added (P-1767). @param {any} e an Entry */
    const raiseOf = (e) => (e.generic && e.perUnit > 0 ? Math.max(1, D.require('analysis/climate-source').MARGIN / (1 + (Number(e.margin) || 0) / 100)) : 1);
    /** An EPD's name to show: its number, which often begins with EPD itself. @param {string} number */
    const epdName = (number) => (!number ? t('climate.epd.unnamed') : /^epd/i.test(number) ? number : t('climate.epd.of', { number }));
    /** What of the declared unit a row holds, null when it has no such quantity. @param {any} post @param {any} amount climate.amountOf */
    function amountIn(post, amount, unitId) {
      const v = unitId === 'kg' ? (finite(post.mass) ? post.mass : amount ? amount.mass : null) : unitId === 'm3' ? (post.part && finite(post.volume) ? post.volume * post.part : post.volume) : unitId === 'm2' ? post.area
        // Pieces are counted only for what is one product: an element keyed by its type (a door, a window).
        : unitId === 'st' && String(post.key).startsWith('t:') ? 1 : null;
      return finite(v) ? v : null;
    }
    /**
     * What a row holds of its element's declared unit, null when it cannot be told. The model's declaration is for the whole element, so
     * its materials share the element's area (the largest of theirs) or the one piece it is, by their mass, else their volume, else alike;
     * a mass and a volume are known only when every material's is.
     * @param {any} post @param {any[]} posts the element's @param {string} unitId @param {(post: any) => any} amountFor climate.amountOf with the post's resource
     */
    function shareOf(post, posts, unitId, amountFor) {
      const held = (x, unit) => amountIn(x, amountFor(x), unit);
      /** The sum over the element, null when a material lacks it. */
      const sum = (unit) => { const v = posts.map((x) => held(x, unit)); return v.every((x) => finite(x) && x >= 0) && v.some((x) => x > 0) ? v.reduce((s, x) => s + x, 0) : null; };
      if (unitId === 'kg' || unitId === 'm3') return posts.length > 1 && sum(unitId) === null ? null : held(post, unitId);
      const areas = posts.map((x) => x.area).filter(finite); const whole = unitId === 'st' ? 1 : unitId === 'm2' && areas.length ? Math.max(...areas) : null;
      if (whole === null || posts.length < 2) return whole;
      for (const unit of ['kg', 'm3']) { const all = sum(unit); if (all !== null) return whole * held(post, unit) / all; }
      return whole / posts.length;
    }
    /**
     * Why an EPD does not count for a row, or '' when it does. @param {Entry} e @param {any} post @param {any} amount
     * @param {number|null} [held] what the row holds of the declared unit, when it is a share of the element's
     * @param {string} [basis] 'br18' where the rows are counted in GWP-total, which no other indicator is added to
     * @returns {''|'value'|'phase'|'generic'|'review'|'indicator'|'basis'|'uptake'|'unit'}
     */
    function hinder(e, post, amount, held = amountIn(post, amount, e.unitId), basis = '') {
      if (!finite(e.perUnit)) return 'value';
      if (e.phase && e.phase !== 'PRODUCTION') return 'phase';
      if (e.generic) { if (!othersCount()) return 'generic'; } else if (!e.reviewed) return 'review';
      if (!INDICATORS.includes(e.indicator)) return 'indicator';
      if (basis) { if (e.indicator !== 'GWP-total') return 'basis'; } else if (e.indicator === 'GWP-total' || /** @type {number} */ (e.perUnit) < 0) return 'uptake';
      return held === null ? 'unit' : '';
    }
    /**
     * The function climate.compute asks for a row's specific data (`options.specific`): the element's own EPD before the material's,
     * but where the element has several materials the one the person has entered for a material first.
     * @param {any[]} posts climate.gather().posts @param {Map<number, any>} model modelEpds @param {Record<string, any>} kept epds() @param {string} [basis] hinder's
     */
    function specificOf(posts, model, kept, basis = '') {
      const of = new Map();
      for (const p of posts) { if (!of.has(p.id)) of.set(p.id, []); of.get(p.id).push(p); }
      return (post, amount, resource, amountFor = (x) => climate.amountOf(x, x === post ? resource : null)) => {
        const own = model.get(post.id); const mine = kept[post.key];
        const all = of.get(post.id) || [post]; const several = all.length > 1;
        const list = [own ? entryOf(own, kept) : null, mine ? Object.assign({}, mine, { from: 'person' }) : null].filter(Boolean); if (several) list.reverse();
        let why = null;
        for (const e of /** @type {Entry[]} */ (list)) {
          const held = e.from === 'model' ? shareOf(post, all, e.unitId, amountFor) : amountIn(post, amount, e.unitId); const reason = hinder(e, post, amount, held, basis);
          if (reason) { why = why || { epd: e, reason }; continue; }
          const n = /** @type {number} */ (held); const per = /** @type {number} */ (e.perUnit) * raiseOf(e);
          const share = e.waste && resource && resource.waste >= 1 ? resource.waste - 1 : null;
          return { epd: e, reason: '', whole: several && e.from === 'model', a1a3: n * per, a5: share === null ? null : share * (n * per + (finite(resource.a4) && amount ? amount.amount * resource.a4 : 0)) };
        }
        return why;
      };
    }
    /** `specificOf` for a model dataset. @param {string} id @param {any[]} posts @param {string} [basis] */
    const specificFor = async (id, posts, basis = '') => specificOf(posts, await modelEpds(id), await epds(id), basis);
    /** The EPDs of the model, once each, with their elements and why they do not count (the most common reason, '' when they do). @param {any[]} rows climate.compute @param {Map<number, any>} model @param {Record<string, any>} kept */
    function modelList(rows, model, kept) {
      const by = new Map(); const seen = new Map(); for (const r of rows) seen.set(r.id, (seen.get(r.id) || 0) + 1);
      // An element made of parts is counted in its parts, so an EPD of the whole has no row of its own.
      const whole = Array.from(model.keys()).filter((id) => !seen.has(id)).map((id) => ({ id, epd: { from: 'model' }, epdReason: 'parts' }));
      for (const r of rows.concat(whole)) {
        const epd = model.get(r.id);
        if (!epd) continue;
        const key = modelKey(epd);
        const g = by.get(key) || { key, epd, entry: entryOf(epd, kept), ids: new Set(), several: new Set(), reasons: new Map() };
        g.ids.add(r.id); if (r.specific && r.specific.whole) g.several.add(r.id);
        const why = r.epd && r.epd.from === 'model' ? r.epdReason : 'material';
        g.reasons.set(why, (g.reasons.get(why) || 0) + 1);
        by.set(key, g);
      }
      return Array.from(by.values()).map((g) => ({ key: g.key, epd: g.epd, entry: g.entry, elements: g.ids.size, several: g.several.size, reason: Array.from(g.reasons.entries()).sort((a, b) => b[1] - a[1])[0][0] }));
    }

    // ---- the site: the area and the energy, per model ----------------------------------------------------------------------
    /** What a model shows, as the person says. */
    const STATES = ['designed', 'built'];
    /** @typedef {{area: number|null, areaFrom?: 'person'|'measured', state?: string, form?: any, transports?: any, energy: Array<{resource: string, amount: number|null, unit: string}>, by?: Record<string, {energy?: any, transports?: any}>}} Site `by`: the energy and the transports of another database than Boverket's, whose resources are its own */
    /** A model's as it is kept. @param {any} v @returns {Site} */
    const siteOf = (v) => {
      const s = v || {};
      return { area: finite(s.area) && s.area > 0 ? s.area : null, areaFrom: s.areaFrom === 'measured' ? 'measured' : 'person', state: STATES.includes(s.state) ? s.state : '', form: form.clean(s.form), transports: transport.cleanAll(s.transports), energy: Array.isArray(s.energy) ? s.energy.map((e) => Object.assign({}, e)) : [], ...(s.by ? { by: s.by } : {}) };
    };
    /** What the person has entered for a model; `form` what Boverket's form asks for beside the figures (analysis/climate-form), `transports` the project's own transports per material (analysis/climate-transport). @param {string} id @param {string} [basis] the database, '' for Boverket's @returns {Promise<Site>} */
    async function site(id, basis = '') { const s = ((await idb.getSetting(SITE_KEY, null)) || {})[id]; return siteOf(basis ? Object.assign({}, s, { energy: null, transports: null }, ((s || {}).by || {})[basis]) : s); }
    /** @param {string} id @param {Partial<Site>} patch @param {string} [basis] @returns {Promise<Site>} */
    async function setSite(id, patch, basis = '') {
      await idb.changeSetting(SITE_KEY, {}, (all) => { const was = siteOf((all || {})[id]); if (!basis) return Object.assign({}, all, { [id]: Object.assign(was, patch) });
        const own = Object.fromEntries(Object.entries(patch).filter(([k]) => k === 'energy' || k === 'transports')); const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => own[k] === undefined));
        return Object.assign({}, all, { [id]: Object.assign(was, rest, { by: Object.assign({}, was.by, { [basis]: Object.assign({}, (was.by || {})[basis], own) }) }) }); });
      return site(id, basis);
    }
    /** What climate.compute puts the project's transports in A4 with (`options.transport`). @param {any} s site @param {any} db */
    const transportOf = (s, db) => (rows) => transport.apply(rows, s.transports, db);
    /** `transportOf` for a model dataset. @param {string} id @param {any} db */
    const transportFor = async (id, db) => transportOf(await site(id, (db && db.basis) || ''), db);
    /**
     * The gross floor area the model gives: its storeys' when every storey has one, else the buildings' own; `missing` names the
     * storeys without one, and then `value` is null and `partial` the sum of the others, for the person to judge.
     * @param {string} id @returns {Promise<{value: number|null, from: ''|'storeys'|'building', partial: number|null, missing: string[], storeys: number}>}
     */
    async function modelArea(id) {
      const meta = await datasets.get(id);
      const got = (await areas.areasOf(id, { gross: true })).storeys;
      const have = new Map(got.filter((s) => finite(s.bta) && s.bta > 0).map((s) => [s.name, s.bta]));
      const names = Array.from(new Set(((meta && meta.model && meta.model.storeys) || []).map((s) => String(s.name)).concat(got.map((s) => s.name))));
      const missing = names.filter((x) => !have.has(x));
      const sum = have.size ? r2(Array.from(have.values()).reduce((a, v) => a + v, 0)) : null;
      if (sum !== null && !missing.length) return { value: sum, from: 'storeys', partial: null, missing, storeys: have.size };
      const own = new Map((await exec(id, "select id from _entities where upper(typ) = 'IFCBUILDING'")).map((r) => [Number(r[0]), null]));
      const put = (rows) => { for (const [eid, v] of rows) if (own.has(Number(eid)) && own.get(Number(eid)) === null && Number(v) > 0) own.set(Number(eid), Number(v)); };
      put(await exec(id, "select id, varde from _quantities where namn = 'GrossFloorArea'"));
      put(await exec(id, "select id, varde from _properties where uppsattning = 'Pset_BuildingCommon' and namn = 'GrossPlannedArea'"));
      const all = Array.from(own.values());
      if (all.length && all.every((v) => v !== null)) return { value: r2(all.reduce((a, v) => a + /** @type {any} */ (v), 0)), from: 'building', partial: null, missing: [], storeys: 0 };
      return { value: null, from: '', partial: sum, missing, storeys: have.size };
    }
    /** The area the figures are counted with, and where it comes from. @param {Site} s @param {any} model modelArea @returns {{value: number|null, from: string, text: string}} */
    function areaOf(s, model) {
      const from = s.area !== null ? (s.areaFrom === 'measured' ? 'measured' : 'person') : model.value !== null ? model.from : '';
      return { value: s.area !== null ? s.area : model.value, from, text: t(from ? 'climate.area.from.' + from : 'climate.area.none') };
    }
    const { energyResource, energyFactor } = transport;
    /** The units an energy resource can be entered in: its own, the other of MJ and kWh, and the fuel's (liter, kg). @param {any} r @returns {string[]} */
    const energyUnits = (r) => (r && r.unit !== 'MJ' && r.unit !== 'kWh' ? [r.unit] : r ? [r.unit, r.unit === 'MJ' ? 'kWh' : 'MJ'].concat(r.per && !['MJ', 'kWh'].includes(r.per.unit) ? [r.per.unit] : []) : []);
    /**
     * The energy rows counted with the database's generic values. @param {Site} s @param {any} db
     * @returns {{rows: Array<{resource: any, id: string, amount: number|null, unit: string, gwp: number|null}>, total: number, counted: number}}
     */
    function energyOf(s, db) {
      const rows = s.energy.map((e) => {
        const r = energyResource(db, e.resource); const f = r ? energyFactor(r, e.unit) : null;
        return { resource: r, id: e.resource, amount: finite(e.amount) ? e.amount : null, unit: e.unit, gwp: f !== null && finite(e.amount) && /** @type {number} */ (e.amount) >= 0 ? /** @type {number} */ (e.amount) * f * transport.valueNow(r) : null };
      });
      return { rows, total: rows.reduce((a, r) => a + (r.gwp || 0), 0), counted: rows.filter((r) => r.gwp !== null).length };
    }

    // ---- the builder (lag 2021:787, 7 §; the e-mail address is the form's) ----------------------------------------------------
    const BUILDER = ['number', 'name', 'address', 'email'];
    const builderIn = (v) => Object.fromEntries(BUILDER.map((k) => [k, String((v && v[k]) || '').trim()]));
    /** The builder kept with the model, null when the person has not asked for that. @param {string} id @returns {Promise<any|null>} */
    async function keptBuilder(id) { const v = (await datasets.ensureOpen(id)).meta.builder; return v ? builderIn(v) : null; }
    /**
     * Keep the builder's number, name and addresses with the model, or take them away (null). They may be personal data: the dataset's
     * history gets no line of them, and a copy that leaves the app has them only when the review said so (data/share-scan).
     * @param {string} id @param {any} value
     */
    async function keepBuilder(id, value) { await datasets.updateMeta(id, { builder: value ? builderIn(value) : null }, { quiet: true }); }

    // ---- the building and its property, as the model has them ----------------------------------------------------------------
    /**
     * The names, the addresses and the property designation in the model: IfcProject, IfcSite and IfcBuilding, and the designation in
     * Pset_LandRegistration.LandID or the older LandTitleNumber. @param {string} id
     * @returns {Promise<{project: string, buildings: string[], property: string, address: string}>}
     */
    async function facts(id) {
      const text = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''; };
      const rows = (await exec(id, "select id, upper(typ), attribut from _entities where upper(typ) in ('IFCPROJECT', 'IFCSITE', 'IFCBUILDING') order by id")).map((r) => ({ id: Number(r[0]), typ: String(r[1]), args: schedule.argsOf(String(r[2] || '')) }));
      const of = (typ) => rows.filter((r) => r.typ === typ);
      const nameOf = (r) => [text(r.args[2]), text(r.args[7])].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');
      const refs = (typ, at) => of(typ).map((r) => (r.args[at] && r.args[at].r !== undefined ? Number(r.args[at].r) : null));
      const [own, sites] = [refs('IFCBUILDING', 11), refs('IFCSITE', 13)]; const said = await D.require('data/postal-address').read(id, own.concat(sites));
      const land = await exec(id, "select distinct varde from _properties where uppsattning = 'Pset_LandRegistration' and namn = 'LandID' and varde <> ''");
      const property = land.length ? land.map((r) => String(r[0])) : of('IFCSITE').map((r) => text(r.args[12])).filter(Boolean);
      const project = of('IFCPROJECT')[0];
      return { project: project ? [text(project.args[2]), text(project.args[5])].filter((x, i, all) => x && all.indexOf(x) === i).join(', ') : '', buildings: of('IFCBUILDING').map(nameOf).filter(Boolean), property: property.join(', '),
        address: own.concat(sites).map((x) => said.get(/** @type {any} */ (x))).find(Boolean) || '' };
    }

    /** Which version of the model the figures are counted on: the file, when it was last saved here, and the latest saved version. @param {string} id @returns {Promise<{file: string, saved: string, version: string}>} */
    async function versionOf(id) {
      const meta = await datasets.get(id); const last = (await datasets.listVersions(id)).slice(-1)[0];
      return { file: String((meta && meta.model && meta.model.file) || ''), saved: String((meta && meta.updatedAt) || ''), version: last ? String(last.label || t('datasets.version.n', { n: last.n })) : '' };
    }
    /** The declared rows summed per category, or per category and material with their quantities, as tables analysis/quantity-diff compares. */
    function sumTable(rows, byMaterial) {
      const by = new Map();
      for (const r of rows) {
        if (!climate.DECLARED.includes(r.category)) continue;
        const key = byMaterial ? r.category + '\u0001' + r.key : r.category;
        const g = by.get(key) || { category: r.category, label: r.label, volume: null, area: null, mass: null, total: 0 };
        for (const k of ['volume', 'area', 'mass']) if (finite(r[k])) g[k] = (g[k] || 0) + r[k] * (k === 'volume' && r.part ? r.part : 1);
        g.total += r.gwp ? r.gwp.total : 0; by.set(key, g);
      }
      const list = Array.from(by.values()).sort((a, b) => climate.DECLARED.indexOf(a.category) - climate.DECLARED.indexOf(b.category) || a.label.localeCompare(b.label, i18n.locale()));
      const c = (name, type, label) => ({ name, type, label });
      const gwp = c('totalt', 'number', t('climate.col.totalt')); const kind = c('kategori', 'text', t('climate.col.kategori'));
      if (!byMaterial) return { columns: [kind, gwp], rows: list.map((g) => [t('climate.cat.' + g.category), climate.round(g.total, 1)]) };
      return { columns: [kind, c('material', 'text', t('climate.col.material')), c('volym', 'number', t('climate.quantity.volume')), c('area', 'number', t('climate.quantity.area')), c('massa', 'number', t('climate.quantity.mass')), gwp],
        rows: list.map((g) => [t('climate.cat.' + g.category), g.label, climate.round(g.volume), climate.round(g.area), climate.round(g.mass, 1), climate.round(g.total, 1)]) };
    }
    /**
     * The figures beside an earlier version's, both counted with the same choices: per category, and the quantities that changed.
     * @param {string} id @param {{datasetId: string, snapshot?: number, label?: string}} ref one of data/model-diff `choices` @param {any[]} rows this version's, climate.compute
     * @param {{db: any, choices: any, settled: any, value: any}} o
     * @returns {Promise<{label: string, figures: any, quantities: any, outside: any}>} each as analysis/quantity-diff `compare`; `outside` what is told of IsExternal in the earlier version (climate-external)
     */
    async function against(id, ref, rows, o) {
      const other = await D.require('data/model-diff').openOther(ref);
      try {
        const data = await climate.gather(ref.datasetId, { from: other });
        const specific = specificOf(data.posts, await modelEpds(ref.datasetId, other.engine), await epds(id));
        const decided = await D.require('analysis/climate-external').decide(ref.datasetId, data, o.settled, { read: true, saved: ref.snapshot ? { engine: other.engine, snapshot: ref.snapshot } : null });
        const then = await turns.through(climate.computeSteps(decided.posts, { db: o.db, choices: o.choices, value: o.value, specific, transport: await transportFor(id, o.db) }));
        return { label: ref.label || other.label, figures: quantityDiff.compare(sumTable(then, false), sumTable(rows, false)), quantities: quantityDiff.compare(sumTable(then, true), sumTable(rows, true)), outside: decided.outside };
      } finally { other.release(); }
    }

    // ---- the declaration ---------------------------------------------------------------------------------------------------
    /**
     * Everything the declaration says, from what has been read and counted. Pure.
     * @param {{name: string, facts: any, elements: any[], rows: any[], site: Site, model: any, db: any, value: string, version?: any, against?: any, builder?: any, left?: any, doubts?: number}} o
     *   `elements` climate.decide, `rows` climate.compute, `model` modelArea, `version` versionOf, `against` this module's, when the person has chosen a version, `left` data/element-standing summary, `doubts` how many findings of analysis/climate-doubt wait for an answer
     */
    function build(o) {
      const area = areaOf(o.site, o.model); const energy = energyOf(o.site, o.db);
      const groups = climate.summarize(o.rows, 'category', { area: area.value, energy });
      const counted = o.rows.filter((r) => climate.DECLARED.includes(r.category));
      const total = groups.find((g) => g.group === 'total');
      const waste = counted.filter((r) => r.specific && r.specific.a5).length;
      const noQuantity = counted.filter((r) => !r.basis).length; const noResource = counted.filter((r) => !r.resource).length;
      const uncounted = counted.filter((r) => r.resource && r.basis && !r.gwp).length;
      const keys = (f) => new Set(counted.filter(f).map((r) => r.key)).size;
      const open = [];
      const point = (id, n) => { if (n) open.push({ id, n }); };
      if (!o.db) open.push({ id: 'nodb', n: 0 });
      if (area.value === null) open.push({ id: 'area', n: 0 });
      if (o.site.state !== 'built') open.push({ id: o.site.state === 'designed' ? 'designed' : 'state', n: 0 });
      if (o.db && !(o.db.energy || []).length) open.push({ id: 'olddb', n: 0 });
      if (!energy.rows.length) open.push({ id: 'energy', n: 0 });
      // What Boverket's form asks for beside the figures (P-861).
      const entered = form.clean(o.site.form);
      const figures = form.figures({ rows: counted, energy: energy.counted ? energy.total : null, area: area.value, entered });
      const asked = form.lines({ property: o.facts.property, area: area.value, entered, figures });
      const lacking = form.missing(asked);
      if (lacking.length) open.push({ id: 'form', n: lacking.length, list: lacking.join(', ') });
      if (figures.coverage === null) open.push({ id: entered.coverage === null ? 'coverage' : 'coveragebad', n: 0 });
      if (figures.coverage !== null && !entered.how) open.push({ id: 'coveragehow', n: 0 });
      point('energyrows', energy.rows.length - energy.counted);
      point('undecided', o.elements.filter((e) => e.category === 'oklar').length);
      point('uncertain', o.elements.filter((e) => climate.DECLARED.includes(e.category) && e.uncertain).length);
      point('quantity', noQuantity); point('resource', o.db ? noResource : 0); point('uncounted', uncounted);
      point('proposals', keys((r) => r.resource && !r.chosen));
      point('epd', counted.filter((r) => r.epdReason).length);
      point('transport', counted.filter((r) => r.transportReason).length);
      point('doubts', o.doubts || 0);
      if (o.db && o.value === 'typical') open.push({ id: 'typical', n: 0 });
      // Interior surface layers (7 §): those the app proposes to leave out, and those it cannot tell.
      const surfaces = o.rows.filter((r) => r.surface && !r.surface.choice);
      point('surfacesout', surfaces.filter((r) => r.surface.sure).length); point('surfaces', surfaces.filter((r) => !r.surface.sure).length);
      const builder = builderIn(o.builder);
      if (BUILDER.some((k) => !builder[k])) open.push({ id: 'builder', n: 0 });
      const used = new Map();
      for (const r of counted) if (r.specific) { const e = r.epd; const k = [e.number, e.unitId, e.perUnit, e.indicator, e.waste].join('|'); const u = used.get(k) || { epd: e, rows: 0, a1a3: 0, whole: { ids: new Set(), rows: 0, a1a3: 0 } }; u.rows++; u.a1a3 += r.gwp.a1a3; if (r.specific.whole) { u.whole.ids.add(r.id); u.whole.rows++; u.whole.a1a3 += r.gwp.a1a3; } used.set(k, u); }
      return { name: o.name, version: o.version || { file: '', saved: '', version: '' }, state: o.site.state || '', builder: BUILDER.some((k) => builder[k]) ? builder : null, against: o.against || null, left: o.left || { groups: [], n: 0, unsaid: 0 }, facts: o.facts, area, energy, form: asked, figures, transports: Array.from(transport.byMaterial(counted).entries()).map(([key, x]) => Object.assign({ text: transportText(o.site.transports[key], o.db) }, x)), groups, total, rows: counted.length, noQuantity, noResource, solid: climate.solidOf(counted), uncounted, complete: counted.filter((r) => r.gwp && r.resource).length, waste, value: o.value,
        epds: Array.from(used.values()).map((u) => Object.assign(u, { whole: u.whole.rows ? { elements: u.whole.ids.size, rows: u.whole.rows, a1a3: u.whole.a1a3 } : null })), db: o.db ? { version: o.db.version, published: o.db.published, fetchedAt: o.db.fetchedAt } : null, open };
    }
    const n3 = (v) => (v === null ? '–' : i18n.formatNumber(v, { maximumFractionDigits: 3 }));
    /** A material's transport in words: its legs or its fuel. @param {any} tr @param {any} db */
    function transportText(tr, db) {
      const fuel = (id) => (energyResource(db, id) || {}).name || '–';
      if (tr.way === 'fuel') return t('climate.transport.text.fuel', { fuel: fuel(tr.fuel), amount: n3(tr.amount), unit: tr.unit });
      return tr.legs.map((l) => (l.vehicle ? l.vehicle + ': ' : '') + t('climate.transport.text.leg', { km: n3(l.km), per: n3(l.perTkm), fuel: fuel(l.fuel) })).join('; ');
    }
    const n1 = (v) => i18n.formatNumber(v, { maximumFractionDigits: 1 });
    const words = (p) => t('climate.open.' + p.id, { n: i18n.formatNumber(p.n), list: p.list || '' });
    /** What the model is said to show. @param {any} d build */
    const stateOf = (d) => t('climate.state.' + (d.state || 'unset'));
    /** The model's version in words. @param {any} d build */
    const versionText = (d) => [d.version.file, d.version.saved ? t('climate.version.saved', { date: i18n.formatDateTime(d.version.saved) }) : '', d.version.version ? t('climate.version.latest', { name: d.version.version }) : ''].filter(Boolean).join(' · ');
    /** Where the figures come from, in a sentence. @param {any} d build */
    const sourceOf = (d) => D.require('analysis/climate-source').sourceText(d.db || null, '');
    /** The declaration as a dataset: section, figure, number, unit and text. The builder is in the report only. @param {any} d build */
    function table(d) {
      const col = (name, type, width) => ({ name, type, width, label: t('climate.dcol.' + name) });
      const S = (k) => t('climate.section.' + k); const rows = [];
      const fact = (key, text) => rows.push([S('building'), t('climate.fact.' + key), null, null, text || t('climate.fact.none')]);
      fact('building', d.facts.buildings.join('; ')); fact('property', d.facts.property); fact('address', d.facts.address); fact('project', d.facts.project);
      fact('version', versionText(d)); fact('state', stateOf(d));
      rows.push([S('building'), t('climate.area'), d.area.value, 'm²', d.area.text]);
      for (const g of d.groups.filter((x) => climate.DECLARED.includes(x.group) || x.group === 'energi' || x.group === 'total')) {
        for (const k of g.group === 'energi' ? ['a5'] : ['a1a3', 'a4', 'a5', 'total']) rows.push([S('result'), `${g.label}: ${t('climate.stage.' + k)}`, climate.round(g[k], 1), 'kg CO₂e', null]);
        rows.push([S('result'), `${g.label}: ${t('climate.stage.' + (g.group === 'energi' ? 'a5' : 'total'))}`, climate.round(g.perArea, 2), 'kg CO₂e/m² BTA', g.perArea === null ? t('climate.area.none') : null]);
      }
      // Boverket's form in its own order, with whole numbers; the figures per category above are before the uplift.
      for (const g of d.form) for (const x of g.lines) rows.push([t('climate.section.form') + ': ' + g.label, x.label, x.value, x.unit || null, x.text || null]);
      rows.push([S('data'), t('climate.specific.share'), climate.round(d.total.specificShare, 1), '%', null]);
      for (const u of d.epds) rows.push([S('data'), epdName(u.epd.number), u.epd.perUnit, `kg CO₂e/${t('impact.unit.' + u.epd.unitId)}`, u.epd.indicator + (u.epd.waste ? '; ' + t('climate.epd.waste.used') : '')]);
      for (const u of d.epds) if (u.whole) rows.push([S('data'), t('climate.epd.whole.of', { name: epdName(u.epd.number) }), climate.round(u.whole.a1a3, 1), 'kg CO₂e', t('climate.epd.whole.elements', { n: i18n.formatNumber(u.whole.elements), rows: i18n.formatNumber(u.whole.rows) })]);
      for (const x of d.transports) rows.push([S('data'), t('climate.transport.of', { name: x.label }), climate.round(x.a4, 1), 'kg CO₂e', x.text]);
      for (const e of d.energy.rows) rows.push([S('energy'), e.resource ? e.resource.name : e.id, e.amount, e.unit, e.gwp === null ? t('climate.energy.uncounted') : t('impact.co2', { value: n1(e.gwp) })]);
      for (const [k, v] of [['rows', d.rows], ['complete', d.complete], ['noquantity', d.noQuantity], ['noresource', d.noResource]].concat(d.solid ? [['solid', d.solid]] : [])) rows.push([S('coverage'), t('climate.coverage.' + k), v, null, null]);
      for (const g of d.left.groups) rows.push([t('standing.section'), t('standing.left.' + g.status, { n: i18n.formatNumber(g.n) }), g.n, null, null]);
      if (d.against) for (const r of d.against.figures.rows) rows.push([t('climate.against.title', { name: d.against.label }), quantityDiff.line(r), r[r.length - 2], 'kg CO₂e', null]);
      for (const p of d.open.filter((x) => x.id !== 'builder')) rows.push([S('open'), words(p), null, null, null]);
      rows.push([S('source'), t('climate.builder.reportonly'), null, null, null], [S('source'), sourceOf(d), null, null, null], [S('source'), t('climate.report.keep'), null, null, null], [S('source'), t('climate.report.verify'), null, null, null], [S('source'), t('climate.report.send'), null, null, null]);
      return { columns: [col('avsnitt', 'text', 160), col('uppgift', 'text', 200), col('tal', 'number', 80), col('enhet', 'text', 100), col('text', 'text', 300)], rows };
    }

    return { othersCount, raiseOf, INDICATORS, amountIn, shareOf, modelKey, epds, setEpd, epdRows, modelEpds, entryOf, hinder, specificOf, specificFor, modelList, STATES, site, setSite, transportOf, transportFor, transportText, modelArea, areaOf, epdName, BUILDER, keptBuilder, keepBuilder, energyUnits, energyOf, facts, versionOf, sumTable, against, build, table, words, sourceOf, stateOf, versionText };
  });
})();
