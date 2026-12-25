// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether a model's tables hold all that its file has. Two IFC files read at the same time used to get each other's rows, and nothing was said;
 * they no longer do (data/step-worker), but the rows are counted all the same: when a file is taken in, against what the reader says that the file
 * has (`check`), and when a model is opened, against its facts (`lacks`), since one read before 0.1.1 may have been saved like that. Such a model
 * can be read anew from its own IFC file (`readAgain`), which is a step that can be undone, and is done only when the person asks for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-whole', ['data/datasets', 'data/dataset-files', 'data/model-size'], (datasets, files, sizes) => {
    /** What is counted: the fact in `_meta.model`, and the table. */
    const PARTS = [['elements', 'rows', 'data'], ['properties', 'properties', '_properties'], ['quantities', 'quantities', '_quantities'], ['entities', 'records', '_entities']];
    const values = async (/** @type {any} */ engine, /** @type {string} */ sql) => { const [r] = await engine.exec(sql); return r ? r.values : []; };
    /** The rows of each table. @param {any} engine @param {(table: string) => string} [at] where it is, when it is beside the one it will replace (data/whole-tables) @returns {Promise<Record<string, number>>} */
    async function count(engine, at = (table) => table) {
      const [row] = await values(engine, `select ${PARTS.map((p) => `(select count(*) from ${at(p[2])})`).join(', ')}`);
      return Object.fromEntries(PARTS.map((p, i) => [p[0], Number(row[i])]));
    }
    /** @typedef {{part: string, found: number, told: number|null}} Off `told` null when the facts do not say how many */
    /** The parts whose number is not the one the file has. @param {Record<string, number>} found @param {any} facts @returns {Off[]} */
    const off = (found, facts) => PARTS.filter((p) => Number.isInteger(facts[p[1]]) && facts[p[1]] !== found[p[0]]).map((p) => ({ part: p[0], found: found[p[0]], told: facts[p[1]] }));
    /** In words. @param {Off[]} list */
    const words = (list) => { const n = D.require('ui/i18n').formatNumber; return list.map((x) => (x.told === null ? D.t('modelwhole.part.some') : D.t('modelwhole.part.' + x.part, { found: n(x.found), told: n(x.told) }))).join(', '); };
    /** Refuses what did not come whole. @param {Record<string, number>} found @param {any} facts the reader's summary of the file */
    function check(found, facts) {
      const list = off(found, facts);
      if (list.length) throw Object.assign(new Error(D.t('modelwhole.err', { what: words(list) })), { code: 'model.part' });
    }
    /** The same for what now stands in a dataset's tables. @param {any} engine @param {any} facts @param {(table: string) => string} [at] */
    const checkTables = async (engine, facts, at) => check(await count(engine, at), facts);

    /**
     * What a model that is opened lacks beside its facts; null when nothing does, or when it was not read from an IFC file. Rows taken away in the
     * table by the person, or tables left out of a shared copy, are no fault. Only counts are asked for.
     * @param {string} id @returns {Promise<{name: string, what: string, original: 'kept'|'none'|'large', size: number}|null>}
     */
    async function lacks(id) {
      const { engine, meta } = await datasets.ensureOpen(id); const facts = meta.model;
      if (meta.kind !== 'model' || !facts || facts.format !== 'ifc' || facts.geometry || !Number.isInteger(facts.rows)) return null;
      if ((await values(engine, "select count(*) from sqlite_master where type = 'table' and name in ('_properties', '_quantities', '_entities')"))[0][0] !== 3) return null;
      const found = await count(engine); let list = off(found, facts);
      // Facts from before 0.1.1 do not say how many entities are kept, but how many there are of each class: the relationships are all kept.
      if (!Number.isInteger(facts.records) && found.entities && Array.isArray(facts.types)) {
        const has = new Map((await values(engine, "select lower(typ), count(*) from _entities where typ like 'IfcRel%' group by 1")).map((/** @type {any[]} */ r) => [String(r[0]), Number(r[1])]));
        if (facts.types.some((/** @type {any} */ x) => x && /^ifcrel/i.test(x.name) && has.get(String(x.name).toLowerCase()) !== x.count)) list.push({ part: 'entities', found: found.entities, told: null });
      }
      const meant = (/** @type {Off} */ x) => (x.part === 'elements' ? x.found > 0 : x.found === 0);
      if (list.every(meant)) list = [];
      if (!list.length) return null;
      const [file] = await files.hasTable(engine) ? await values(engine, "select size, length(bytes) from _files where kind = 'original' order by name limit 1") : [];
      const size = file ? Number(file[0]) || 0 : 0; const whole = !!file && Number(file[1]) > 0 && Number(file[1]) >= size;
      return { name: meta.name, what: words(list), original: !whole ? 'none' : size > sizes.LIMITS.read ? 'large' : 'kept', size };
    }

    /** The model read anew from its own file, as a step that can be undone. @param {string} id @returns {Promise<any>} the dataset */
    async function readAgain(id) {
      await D.ensure(['recipes']);
      const own = await D.require('data/model').original(id); if (!own) throw new Error(D.t('model.err.nofile'));
      D.require('data/ifc-ops').hold(id, own.bytes, own.name);
      await D.require('data/recipes').apply(id, 'ifc_edited', { app: 'dataspatium', saves: 0 }, { logAction: 'refresh', description: D.t('modelwhole.step') });
      await datasets.save(id); return datasets.get(id);
    }
    return { count, check, checkTables, lacks, readAgain };
  });
})();
