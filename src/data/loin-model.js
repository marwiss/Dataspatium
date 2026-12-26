// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The need of information and an IFC model (P-2660): the elements a requirement holds for, by IfcClass and PredefinedType, and the
 * requirement in the model itself by IFC's own entities. A requirement is an IfcObjective (ObjectiveQualifier REQUIREMENT) with the
 * standard and its designation as ConstraintSource, each aspect as an IfcMetric whose value is the words of the requirement, and
 * IfcRelAssociatesConstraint to the elements with the purpose as its Intent; the organisation that sets it is its CreatingActor and the
 * standard its document (IfcDocumentInformation), which IFC2X3 cannot tie to an objective. That is the core's create_objective, so nothing is written but as a step in Ändringar. No
 * property set and no level is written, and whether an element meets the requirement is a person's to say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-model', ['data/datasets', 'data/counted-once'], (datasets, once) => {
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** The matrix's aspects and the name of each as an IfcMetric: the terms of ISO 7817-1 in English, as the rest of IFC's words. @type {Array<[string, string]>} */
    const ASPECTS = [['uppbyggnad', 'Breakdown into objects'], ['detaljering', 'Detail'], ['dimensionalitet', 'Dimensionality'], ['lage', 'Location'], ['utseende', 'Appearance'], ['parametrik', 'Parametric behaviour'], ['geometri', 'Geometrical information'], ['egenskap', 'Alphanumerical information'], ['dokument', 'Documentation']];
    /** The core keeps 200 characters of a name, a text and a source, and cuts the rest without a word: cut here, it shows, and `holds` compares with what the file has. */
    const label = (/** @type {string} */ v) => (v.length > 200 ? v.slice(0, 199) + '…' : v);

    /** The type of each element that has one. @param {string} id @returns {Promise<Map<number, number>>} */
    async function typesOf(id) {
      const out = new Map(); const r = await (await datasets.ensureOpen(id)).engine.exec("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'");
      for (const [text] of r[0] ? r[0].values : []) { const m = /\(([^()]*)\)\s*,\s*#(\d+)\s*\)?\s*$/.exec(String(text)); if (m) for (const x of m[1].match(/\d+/g) || []) out.set(Number(x), Number(m[2])); }
      return out;
    }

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
      const type = await typesOf(id); const said = new Map(); const list = [...new Set([...ids, ...ids.filter((x) => type.has(x)).map((x) => Number(type.get(x)))])];
      for (let i = 0; i < list.length; i += 500) for (const [x, typ, text] of await all(`select id, typ, attribut from _entities where id in (${list.slice(i, i + 500).join(',')})`)) {
        const at = places.predefined(String(typ).toUpperCase(), old); const v = at < 0 ? '' : once.argument(String(text), at); const m = /^\.([A-Z0-9_]+)\.$/i.exec(v); if (m) said.set(Number(x), m[1].toUpperCase());
      }
      const known = (/** @type {string|undefined} */ v) => (v && v !== 'NOTDEFINED' ? v : '');
      return ids.filter((x) => (known(said.get(x)) || known(said.get(type.get(x)))) === want);
    }

    /**
     * The steps that put a requirement in the model: one objective with its aspects, in IFC2X3, where an objective holds one value, one for each aspect. @param {Record<string, any>} row a row of the matrix by its columns @param {number[]} ids @param {boolean} [old] IFC2X3
     * @param {string[]} [taken] the names of the model's objectives: the core has no two with one name
     * @param {{actor?: string, standard?: any}} [more] the organisation that sets it, never a person, and the standard as loin-standards.documentOf has it
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(row, ids, old = false, taken = [], more = {}) {
      const say = (/** @type {string} */ key) => (str(row[key]) ? `${D.t('loin.matrix.col.' + key)}: ${str(row[key])}` : '');
      const what = str(row.element) + (str(row.predefinedtype) ? '.' + str(row.predefinedtype) : '');
      const source = [row.standard, str(row.beteckning) || str(row.lod)].map(str).filter(Boolean).join(', ');
      const names = new Set(taken);
      const free = (/** @type {string} */ name) => { let out = label(name); for (let n = 2; names.has(out); n++) out = `${name.slice(0, 190)} (${n})`; names.add(out); return out; };
      const aim = Object.assign({}, str(row.syfte) ? { intent: label(str(row.syfte)) } : {}, str(more.actor) ? { creating_actor: str(more.actor) } : {}, more.standard && !old ? { standard: more.standard } : {});
      const metrics = ASPECTS.filter(([key]) => str(row[key])).map(([key, name]) => ({ name, benchmark: 'EQUALTO', value: str(row[key]) }));
      return (old && metrics.length > 1 ? metrics.map((m) => [m]) : [metrics]).map((list) => ({ tool: 'create_objective', args: Object.assign({ name: free([what, row.syfte, row.skede, source, old && metrics.length > 1 ? list[0].name : row.egenskap].map(str).filter(Boolean).join(' · ')), description: label(['syfte', 'skede', 'leverantor', 'mottagare', 'ursprung'].map(say).filter(Boolean).join('\n')) || null, source: label(source) || null,
        grade: 'HARD', qualifier: 'REQUIREMENT', ids, metrics: list }, aim) }));
    }

    /**
     * The requirements a model states itself: its objectives that name a source or are requirements, whoever wrote them.
     * @param {string} id @returns {Promise<Array<{id: number, name: string, source: string, text: string, intent: string, actor: string, document: {name: string, url: string, status: string}|null, aspects: Array<{id: number, key: string, name: string, value: string}>, objects: number}>>}
     */
    async function stated(id) {
      const file = await D.require('data/model').original(id); if (!file) return []; await D.ensure(['ai']);
      const got = await D.require('data/model-resources').load(file.bytes); const keys = new Map(ASPECTS.map(([key, name]) => [name.toLowerCase(), key]));
      const own = got.metricIds || {};
      return got.objectives.filter((/** @type {any} */ o) => o.source || o.qualifier === 'REQUIREMENT').map((/** @type {any} */ o) => ({ id: o.id, name: str(o.name), source: str(o.source), text: str(o.description), objects: o.objects.length, intent: str(o.intent), actor: str(o.creating_actor), document: documentOf(o.standard),
        aspects: o.metrics.map((/** @type {any} */ m, /** @type {number} */ i) => ({ m, id: Number((own[o.id] || [])[i]) || 0 })).filter((/** @type {any} */ x) => x.m.value !== null).map((/** @type {any} */ { m, id: at }) => ({ id: at, key: keys.get(str(m.name).toLowerCase()) || '', name: str(m.name), value: str(m.value) })) }));
    }
    /** A document of the model as it is told: its name with the edition, and an address only when it is a web page's. @param {any} x */
    function documentOf(x) {
      if (!x) return null; const name = [str(x.name) || str(x.identification), str(x.edition)].filter(Boolean).join(' '); const url = /^https?:\/\/\S+$/i.test(str(x.location)) ? str(x.location) : '';
      return name || url ? { name: name || url, url, status: ['DRAFT', 'FINALDRAFT', 'FINAL', 'REVISION'].includes(str(x.status)) ? str(x.status) : '' } : null;
    }
    /** A text the model has against one to be written: the same, or the same cut at 200 characters by an earlier core or app. @param {string} has @param {string} want */
    const same = (has, want) => has === want || (has.length === 200 && want.length > 200 && want.startsWith(has.endsWith('…') ? has.slice(0, 199) : has));
    /** Whether the model states a requirement already, each of its aspects included. @param {Awaited<ReturnType<typeof stated>>} list @param {ReturnType<typeof stepsOf>} steps */
    const holds = (list, steps) => steps.every(({ args }) => list.some((o) => o.source === str(args.source) && same(o.text, str(args.description)) && o.name.startsWith(args.name.replace(/ \(\d+\)$/, '').slice(0, 190)) && JSON.stringify(o.aspects.map((a) => a.value)) === JSON.stringify(args.metrics.map((/** @type {any} */ m) => m.value))));
    return { ASPECTS, holds, typesOf, elementsFor, stepsOf, stated };
  });
})();
