// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The need of information and an IFC model (P-2660): the elements a requirement holds for, by IfcClass and PredefinedType, and the
 * requirement in the model itself by IFC's own entities. A requirement is an IfcObjective (ObjectiveQualifier REQUIREMENT) with the
 * standard and its designation as ConstraintSource, each aspect as an IfcMetric whose value is the words of the requirement, and
 * IfcRelAssociatesConstraint to the elements. That is the core's create_objective, so nothing is written but as a step in Ändringar. No
 * property set and no level is written, and whether an element meets the requirement is a person's to say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-model', ['data/datasets', 'data/counted-once'], (datasets, once) => {
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** The matrix's aspects and the name of each as an IfcMetric: the terms of ISO 7817-1 in English, as the rest of IFC's words. @type {Array<[string, string]>} */
    const ASPECTS = [['uppbyggnad', 'Breakdown into objects'], ['detaljering', 'Detail'], ['dimensionalitet', 'Dimensionality'], ['lage', 'Location'], ['utseende', 'Appearance'], ['parametrik', 'Parametric behaviour'], ['geometri', 'Geometrical information'], ['egenskap', 'Alphanumerical information'], ['dokument', 'Documentation']];
    /** IfcLabel holds 255 characters. */
    const label = (/** @type {string} */ v) => (v.length > 255 ? v.slice(0, 254) + '…' : v);

    /**
     * The elements of a model a requirement holds for; a PredefinedType is the element's own, else its type's.
     * @param {string} id @param {string} element an IFC class @param {string} [predefined] @returns {Promise<number[]>}
     */
    async function elementsFor(id, element, predefined = '') {
      const cls = str(element).toUpperCase(); if (!/^IFC[A-Z0-9]+$/.test(cls)) return [];
      const { engine } = await datasets.ensureOpen(id); const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const ids = (await all(`select id from data where upper(typ) in ('${cls}', '${cls}STANDARDCASE', '${cls}ELEMENTEDCASE') order by id`)).map((/** @type {any[]} */ r) => Number(r[0]));
      const want = str(predefined).toUpperCase(); if (!want || !ids.length) return ids;
      await D.ensure(['places']); const places = D.require('data/ifc-places'); const meta = await datasets.get(id); const old = /^IFC2X/.test(str(meta && meta.model && meta.model.schema));
      const own = new Set(ids); const type = new Map();
      for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'")) {
        const m = /\(([^()]*)\)\s*,\s*#(\d+)\s*\)?\s*$/.exec(String(text)); if (m) for (const x of m[1].match(/\d+/g) || []) if (own.has(Number(x))) type.set(Number(x), Number(m[2]));
      }
      const said = new Map(); const list = [...new Set([...ids, ...type.values()])];
      for (let i = 0; i < list.length; i += 500) for (const [x, typ, text] of await all(`select id, typ, attribut from _entities where id in (${list.slice(i, i + 500).join(',')})`)) {
        const at = places.predefined(String(typ).toUpperCase(), old); const v = at < 0 ? '' : once.argument(String(text), at); const m = /^\.([A-Z0-9_]+)\.$/i.exec(v); if (m) said.set(Number(x), m[1].toUpperCase());
      }
      const known = (/** @type {string|undefined} */ v) => (v && v !== 'NOTDEFINED' ? v : '');
      return ids.filter((x) => (known(said.get(x)) || known(said.get(type.get(x)))) === want);
    }

    /**
     * The steps that put a requirement in the model: one objective with its aspects, in IFC2X3, where an objective holds one value, one for each aspect. @param {Record<string, any>} row a row of the matrix by its columns @param {number[]} ids @param {boolean} [old] IFC2X3
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(row, ids, old = false) {
      const say = (/** @type {string} */ key) => (str(row[key]) ? `${D.t('loin.matrix.col.' + key)}: ${str(row[key])}` : '');
      const what = str(row.element) + (str(row.predefinedtype) ? '.' + str(row.predefinedtype) : '');
      const source = [row.standard, str(row.beteckning) || str(row.lod)].map(str).filter(Boolean).join(', ');
      const metrics = ASPECTS.filter(([key]) => str(row[key])).map(([key, name]) => ({ name, benchmark: 'EQUALTO', value: str(row[key]) }));
      return (old && metrics.length > 1 ? metrics.map((m) => [m]) : [metrics]).map((list) => ({ tool: 'create_objective', args: { name: label([what, row.syfte, row.skede, source].map(str).filter(Boolean).join(' · ')), description: ['syfte', 'skede', 'leverantor', 'mottagare'].map(say).filter(Boolean).join('\n') || null, source: label(source) || null,
        grade: 'HARD', qualifier: 'REQUIREMENT', ids, metrics: list } }));
    }

    /**
     * The requirements a model states itself: its objectives that name a source or are requirements, whoever wrote them.
     * @param {string} id @returns {Promise<Array<{id: number, name: string, source: string, text: string, aspects: Array<{key: string, name: string, value: string}>, objects: number}>>}
     */
    async function stated(id) {
      const file = await D.require('data/model').original(id); if (!file) return []; await D.ensure(['ai']);
      const got = await D.require('data/model-resources').load(file.bytes); const keys = new Map(ASPECTS.map(([key, name]) => [name.toLowerCase(), key]));
      return got.objectives.filter((/** @type {any} */ o) => o.source || o.qualifier === 'REQUIREMENT').map((/** @type {any} */ o) => ({ id: o.id, name: str(o.name), source: str(o.source), text: str(o.description), objects: o.objects.length,
        aspects: o.metrics.filter((/** @type {any} */ m) => m.value !== null).map((/** @type {any} */ m) => ({ key: keys.get(str(m.name).toLowerCase()) || '', name: str(m.name), value: str(m.value) })) }));
    }
    return { ASPECTS, elementsFor, stepsOf, stated };
  });
})();
