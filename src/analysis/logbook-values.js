// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's computed values in its logbook (P-2010): the mean U-value of the envelope and of its parts, the energy performance number, the climate impact by
 * the stages of its life, and how much of a building that is altered is kept. Each is told with its method, its day, the version of the model and how much it could not
 * count; what is not known is said and never counted as nothing. IFC has no place for the energy and the climate impact of a whole building, so an occasion saved is
 * a user-defined CALCULATION in the diary (an IfcTask on the building, its Identification VALUES, the methods in its Description) with the numbers as a JSON file among the
 * attachments. Two occasions are compared value by value, and only when method and unit agree. All is pure but `compute` and `gather`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-values', ['data/log-events', 'data/log-steps', 'data/log-files', 'data/datasets', 'ui/i18n', 'platform/turns'], (logEvents, logSteps, logFiles, datasets, i18n, turns) => {
    const t = i18n.t; const FORMAT = 'dataspatium-values/1'; const IDENT = 'VALUES'; const MOST = 5 * 1024 * 1024; const finite = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v); const round = (/** @type {number} */ v, n = 6) => Number(v.toPrecision(n));
    const PARTS = ['wall', 'curtainwall', 'window', 'rooflight', 'door', 'roof', 'floor'];
    /**
     * @typedef {{id: string, value: number|null, unit: string, method: string, basis: string, unknown: number, of: number}} OneValue method: what must agree for two to be compared; basis: the same in words; unknown: how many of `of` it could not count
     * @typedef {{day: string, model: {file: string, version: string, saved: string}, values: OneValue[]}} Occasion
     */
    /** A value's name by its id. @param {string} id */
    function nameOf(id) {
      const [group, what] = [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)];
      if (group === 'u') return what === 'mean' ? t('logbook.values.umean') : PARTS.includes(what) ? t('logbook.values.upart', { part: t('energy.part.' + what) }) : id;
      if (group === 'climate') return what === 'total' ? t('logbook.values.climate') : t('logbook.values.stage', { stage: what }); return id === 'energy.etal' ? t('energy.n.etal') : id === 'kept.share' ? t('logbook.values.kept') : id;
    }
    /** @param {string} id @param {number|null} value @param {string} unit @param {string} method @param {string} basis @param {number} unknown @param {number} of @returns {OneValue} */
    const one = (id, value, unit, method, basis, unknown, of) => ({ id, value: finite(value) ? round(/** @type {number} */ (value)) : null, unit, method, basis, unknown, of });

    /** The U-values, by area, without thermal bridges. @param {{elements: any[], unknown: number}} env analysis/energy envelopeOf's @returns {OneValue[]} */
    function uValues(env) {
      const of = (/** @type {string} */ id, /** @type {any[]} */ list, extra = 0) => { const known = list.filter((e) => e.area > 0 && e.u !== null); const area = known.reduce((n, e) => n + e.area, 0);
        return one(id, area > 0 ? known.reduce((n, e) => n + e.u * e.area, 0) / area : null, 'W/m²K', 'u-area-weighted/1', t('logbook.values.basis.u'), list.length - known.length + extra, list.length + extra); };
      if (!env.elements.length && !env.unknown) return []; return [of('u.mean', env.elements, env.unknown)].concat(PARTS.map((part) => ({ part, list: env.elements.filter((e) => e.part === part) })).filter((x) => x.list.length).map((x) => of('u.' + x.part, x.list)));
    }
    /** The energy performance number of what is written in the tool Energi, for a normal year and typical use only: what one household uses may be personal data, and is no value of the building. @param {any} kept analysis/energy-number kept's @param {any} number that module @returns {OneValue[]} */
    function energyValues(kept, number) {
      const told = number.CARRIERS.filter((/** @type {string} */ c) => number.num((kept.energy || {})[c]) !== null); if (!told.length) return [];
      const area = number.num(kept.atemp); const other = kept.other ? number.num(kept.otherArea) || 0 : 0; const out = number.evaluate({ parts: [{ category: kept.category, area: area || 0 }].concat(other ? [{ category: kept.other, area: other }] : []), table: kept.table, fgeo: null, energy: kept.energy, power: kept.power, typical: !!kept.typical });
      return [one('energy.etal', kept.typical ? out.etal : null, 'kWh/m²', `etal/1 ${number.CARRIERS.map((/** @type {string} */ c) => number.WEIGHTS[c]).join(' ')} typical`, t(kept.typical ? 'logbook.values.basis.etal.typical' : 'logbook.values.basis.etal'), out.blank.length, number.CARRIERS.length)];
    }
    /** The climate impact by stage. @param {any} d analysis/climate-life build's @param {{version: string, value: string, years: number, year?: number, margin?: number}} o the database and how it is read @returns {OneValue[]} */
    function climateValues(d, o) {
      const unit = d.area ? 'kg CO₂e/m²' : 'kg CO₂e'; const method = d.basis ? `gwp-total/1 db=${d.basis} ${o.version} ${d.count} ${o.years} ${o.year}` : `gwp/1 db=${o.version} ${o.value} ${d.count} ${o.years}${o.margin ? ' margin=' + o.margin : ''}`; const basis = t('logbook.values.basis.climate' + (d.basis ? '.' + d.basis : o.margin ? '.margin' : ''), { version: o.version, years: o.years }); const own = (/** @type {any} */ x) => (d.area ? x.perArea : x.value);
      const lacks = (/** @type {any[]} */ list) => list.filter((m) => m.status !== 'whole').length; const counted = d.modules.filter((/** @type {any} */ m) => m.group[0] !== 'D');
      return [one('climate.total', own(d.total), unit, method, basis, lacks(counted), counted.length)].concat(d.groups.map((/** @type {any} */ g) => { const list = d.modules.filter((/** @type {any} */ m) => m.group === g.group); return one('climate.' + g.group, own(g), unit, method, basis, lacks(list), list.length); }));
    }
    /**
     * The share that is kept: what is EXISTING of what is EXISTING and DEMOLISH, by mass, or by volume when more is known of that. A part without a status has its whole's.
     * @param {Array<{id: number, parent?: number|null}>} elements @param {Array<{status: string, ids: number[]}>} groups data/model-status' @param {Array<{id: number, mass: number|null, volume: number|null}>} rows the elements' materials @returns {OneValue[]}
     */
    function keptValues(elements, groups, rows) {
      const own = new Map(groups.flatMap((g) => g.ids.map((id) => /** @type {[number, string]} */ ([id, g.status])))); if (!groups.some((g) => g.status === 'EXISTING' || g.status === 'DEMOLISH')) return [];
      const parents = new Map(elements.map((e) => [e.id, e.parent])); const wholes = new Set(Array.from(parents.values())); const statusOf = (/** @type {number} */ id) => { const seen = new Set(); for (let at = /** @type {any} */ (id); at !== null && at !== undefined && !seen.has(at); at = parents.get(at)) { if (own.has(at)) return own.get(at); seen.add(at); } return ''; };
      const by = new Map(); for (const r of rows) by.set(r.id, (by.get(r.id) || []).concat(r)); const list = elements.filter((e) => !wholes.has(e.id) || by.has(e.id)).map((e) => ({ id: e.id, status: statusOf(e.id) }));
      const amount = (/** @type {number} */ id, /** @type {'mass'|'volume'} */ what) => { const l = by.get(id) || []; return l.length && l.every((/** @type {any} */ r) => finite(r[what])) ? l.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + r[what], 0) : null; };
      const old = list.filter((e) => e.status === 'EXISTING' || e.status === 'DEMOLISH'); const known = (/** @type {'mass'|'volume'} */ what) => old.filter((e) => amount(e.id, what) !== null); const what = known('volume').length > known('mass').length ? 'volume' : 'mass';
      const sum = (/** @type {any[]} */ l) => l.reduce((n, e) => n + /** @type {number} */ (amount(e.id, what)), 0); const counted = known(what); const all = sum(counted); const unsaid = list.filter((e) => !e.status).length;
      return [one('kept.share', all > 0 ? (100 * sum(counted.filter((e) => e.status === 'EXISTING'))) / all : null, '%', `kept/1 ${what}`, t('logbook.values.basis.kept.' + what), old.length - counted.length + unsaid, old.length + unsaid)];
    }

    /** The values of the model as it is now; one that fails is left out and said. @param {string} id @returns {Promise<Occasion & {failed: string[]}>} */
    async function compute(id) {
      const failed = /** @type {string[]} */ ([]); const values = /** @type {OneValue[]} */ ([]); const tried = async (/** @type {string} */ what, /** @type {() => Promise<OneValue[]>} */ fn) => { try { values.push(...await fn()); } catch (err) { D.log('logbook-values', what, err); failed.push(t('logbook.values.group.' + what)); } };
      const declaration = D.require('analysis/climate-declaration'); const climate = D.require('analysis/climate');
      await tried('u', async () => uValues(await D.require('analysis/energy').envelopeOf(id)));
      await tried('energy', async () => { const number = D.require('analysis/energy-number'); return energyValues(await number.kept(id), number); });
      await tried('climate', async () => {
        const { basis, db } = await D.require('analysis/climate-source').current(id); if (!db) return []; const life = D.require('analysis/climate-life'); const value = 'conservative';
        const energy = await D.require('analysis/energy-number').kept(id); const [data, settled, choices, site, model, entries, choice, { lives, given }, told, inModel, transport] = await Promise.all([climate.gather(id), climate.settled(id), climate.choices(id, basis), declaration.site(id, basis), declaration.modelArea(id), life.entries(id), life.choice(id, basis), life.livesOf(id), energy.typical ? life.toldOf(id) : {}, life.modelOf(id), declaration.transportFor(id, db)]);
        const decided = await turns.through(climate.decideSteps(data, { settled }), turns.SHORT); const rows = await turns.through(climate.computeSteps(decided.posts, { db, choices: choices || {}, value, specific: await declaration.specificFor(id, data.posts, basis), transport }), turns.SHORT); const parents = new Map(decided.elements.filter((/** @type {any} */ e) => e.parent !== null && e.parent !== undefined).map((/** @type {any} */ e) => [e.id, e.parent]));
        const stands = await life.standing(id, choice, { db, choices: choices || {}, value, settled });
        return climateValues(await turns.through(life.buildSteps({ rows: rows.concat(stands.rows), lives, parents, entries, choice, siteEnergy: declaration.energyOf(site, db), area: declaration.areaOf(site, model).value, db, told, model: inModel, given }), turns.SHORT), { version: String(db.version || ''), value, years: life.YEARS, year: db.year, margin: db.margin });
      });
      await tried('kept', async () => { const { groups } = await D.require('data/model-status').of(id); if (!groups.some((/** @type {any} */ g) => g.status === 'EXISTING' || g.status === 'DEMOLISH')) return []; const inventory = D.require('analysis/inventory'); const built = await turns.through(inventory.buildSteps(await inventory.gather(id), { settled: await climate.settled(id) }), turns.SHORT); return keptValues(built.elements, groups, built.rows); });
      return { day: i18n.formatDate(), model: await declaration.versionOf(id), values, failed };
    }

    /** An occasion as the file it is saved as. @param {Occasion} x */
    const bytesOf = (x) => new TextEncoder().encode(JSON.stringify({ format: FORMAT, day: x.day, model: x.model, values: x.values.map((v) => Object.assign({ name: nameOf(v.id) }, v)) }, null, 1));
    /** An occasion from its file, every field read as what it has to be; null when it is none. @param {Uint8Array} bytes @returns {Occasion|null} */
    function parse(bytes) {
      let got = /** @type {any} */ (null); try { got = JSON.parse(new TextDecoder().decode(bytes)); } catch (_e) { return null; } if (!got || got.format !== FORMAT || !Array.isArray(got.values)) return null;
      const s = (/** @type {any} */ v, most = 300) => (typeof v === 'string' ? v.slice(0, most) : ''); const n = (/** @type {any} */ v) => (Number.isInteger(v) && v >= 0 ? v : 0); const m = got.model || {};
      return { day: logEvents.dayOf(got.day), model: { file: s(m.file), version: s(m.version), saved: s(m.saved) }, values: got.values.slice(0, 200).filter((/** @type {any} */ v) => v && /^[a-z]+\.[\w–-]+$/.test(s(v.id))).map((/** @type {any} */ v) => ({ id: v.id, value: finite(v.value) ? v.value : null, unit: s(v.unit, 40), method: s(v.method), basis: s(v.basis), unknown: n(v.unknown), of: n(v.of) })) };
    }
    /** The occasions the diary has, the latest first; one whose file is not here has none. @param {any} read data/log-events' @param {string} id @returns {Promise<Array<{guid: string, day: string, occasion: Occasion|null}>>} */
    async function saved(read, id) {
      const out = []; for (const e of logEvents.done(read)) { if (e.kind !== 'CALCULATION' || e.ident.split(/\s/)[0] !== IDENT) continue; let occasion = null; for (const d of e.documents) { const f = d.sum && !occasion ? await logFiles.get(id, d.sum) : null; if (f && f.bytes.byteLength <= MOST) occasion = parse(f.bytes); } out.push({ guid: e.guid, day: e.day, occasion }); }
      return out;
    }
    /** The steps that enter an occasion on the building. @param {any} read @param {any[]} ops @param {Occasion} x @param {string} building its GlobalId @param {{name: string, sum: string}|null} file */
    function steps(read, ops, x, building, file) {
      if (!x.values.length) throw new Error(t('logbook.values.err.none')); if (!building) throw new Error(t('logbook.form.err.building'));
      return logSteps.all(read, ops, [{ name: t('logbook.values.event'), kind: 'CALCULATION', identification: IDENT, day: x.day, about: Array.from(new Set(x.values.map((v) => v.basis).filter(Boolean))).join(' '), elements: [building], documents: file ? [{ name: file.name, sum: file.sum, day: x.day }] : [] }]);
    }
    /**
     * Two occasions value by value. `why` says why two are not compared: 'method', 'unit', 'unknown' (one has no number) or 'one' (only one has it). @param {Occasion} was @param {Occasion} now
     * @returns {Array<{id: string, was: OneValue|null, now: OneValue|null, change: number|null, why: string}>}
     */
    function compare(was, now) {
      const a = new Map(was.values.map((v) => [v.id, v])); const b = new Map(now.values.map((v) => [v.id, v]));
      return Array.from(new Set([...b.keys(), ...a.keys()])).map((id) => { const x = a.get(id) || null; const y = b.get(id) || null; const why = !x || !y ? 'one' : x.unit !== y.unit ? 'unit' : x.method !== y.method ? 'method' : x.value === null || y.value === null ? 'unknown' : ''; return { id, was: x, now: y, change: why ? null : round(/** @type {any} */ (y).value - /** @type {any} */ (x).value), why }; });
    }
    /** A value in words. @param {OneValue|null} v */
    const valueText = (v) => (!v ? '–' : v.value === null ? t('logbook.values.unknown') : `${i18n.formatNumber(v.value, { maximumFractionDigits: Math.abs(v.value) < 10 ? 3 : 1 })} ${v.unit}`);
    /** How much a value could not count, in words; the climate counts modules, of which one may be there in part. @param {OneValue} v */
    const lackText = (v) => (v.unknown ? t('logbook.values.lacks' + (v.id.startsWith('climate.') ? '.climate' : ''), { n: v.unknown, of: v.of }) : '');

    /** The building the values are about: the model's first. @param {string} id @returns {Promise<string>} */
    async function buildingOf(id) { const r = await (await datasets.ensureOpen(id)).engine.exec("select attribut from _entities where upper(typ) = 'IFCBUILDING' order by id limit 1"); return r[0] ? String(D.require('analysis/schedule').argsOf(String(r[0].values[0][0] || ''))[0] || '') : ''; }
    const gather = async (/** @type {string} */ id, /** @type {any} */ read) => ({ occasions: read ? (await saved(read, id)).map((x) => x.occasion).filter(Boolean) : [] });
    const col = (/** @type {string} */ key, type = 'text') => ({ name: t('logbook.values.col.' + key), type });
    const tables = (/** @type {any} */ x) => (x.occasions.length ? [{ id: 'values', columns: [col('day'), col('name'), col('value', 'number'), col('unit'), col('lacks'), col('basis'), col('model')], rows: x.occasions.flatMap((/** @type {Occasion} */ o) => o.values.map((v) => [o.day, nameOf(v.id), v.value, v.unit, lackText(v) || null, v.basis || null, [o.model.file, o.model.version].filter(Boolean).join(', ') || null])) }] : []);
    const text = (/** @type {any} */ x) => x.occasions.slice(0, 1).map((/** @type {Occasion} */ o) => ({ title: t('logbook.values.title'), lead: t('logbook.values.lead', { day: o.day, model: [o.model.file, o.model.version].filter(Boolean).join(', ') || '–' }), head: ['name', 'value', 'lacks', 'basis'].map((k) => t('logbook.values.col.' + k)), rows: o.values.map((v) => [nameOf(v.id), valueText(v), lackText(v), v.basis]) }));
    return { id: 'values', IDENT, nameOf, uValues, energyValues, climateValues, keptValues, compute, bytesOf, parse, saved, steps, compare, valueText, lackText, buildingOf, gather, tables, text, missing: () => [] };
  });
})();
