// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a model's records are called, by STEP id or GlobalId: the name, else the type's name, with the class and the storey. The
 * elements are read from the dataset's rows and the rest (storeys, types, groups, relationships, materials) from its _entities.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-names', ['data/model'], (model) => {
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/; const AT_ONCE = 400;
    /** @typedef {{id: number, guid: string, cls: string, name: string, type: string, storey: string, kind?: string}} Fact kind: PROVISIONFORVOID for a proposed hole, whose class says something else */
    /**
     * @param {string} datasetId @param {Array<number|string>} keys STEP ids and GlobalIds @returns {Promise<Map<number|string, Fact>>}
     *   those found, by the key asked for
     */
    async function read(datasetId, keys) {
      /** @type {Map<number|string, Fact>} */ const out = new Map();
      const text = (v) => (typeof v === 'string' ? v.trim() : '');
      const keep = (fact) => { for (const key of [fact.id, fact.guid]) if (asked.has(key) && !out.has(key)) out.set(key, fact); };
      const asked = new Set(keys.filter((k) => (typeof k === 'number' ? Number.isInteger(k) : GUID.test(k))));
      const left = () => Array.from(asked).filter((k) => !out.has(k));
      const inTurns = async (list, ask) => { for (let i = 0; i < list.length; i += AT_ONCE) await ask(list.slice(i, i + AT_ONCE)); };
      // The numbers are whole and the texts are GlobalIds, so neither can say more than that in the question.
      await inTurns(left(), async (some) => {
        const ids = some.filter((k) => typeof k === 'number'); const guids = some.filter((k) => typeof k === 'string').map((k) => `'${k}'`);
        for (const r of await model.rowsOf(datasetId, `select id, guid, typ, namn, typnamn, vaning from data where id in (${ids.join(',') || 'null'}) or guid in (${guids.join(',') || 'null'})`)) {
          keep({ id: Number(r.id), guid: text(r.guid), cls: text(r.typ), name: text(r.namn), type: text(r.typnamn), storey: text(r.vaning) });
        }
      });
      const holes = Array.from(out.values()).filter((x) => /^Ifc(VirtualElement|BuildingElementProxy)$/i.test(x.cls));
      await inTurns(holes, async (some) => {
        const found = new Set((await model.rowsOf(datasetId, `select id from _entities where id in (${some.map((x) => x.id).join(',')}) and attribut like '%.PROVISIONFORVOID.%'`)).map((r) => Number(r.id)));
        for (const x of some) if (found.has(x.id)) x.kind = 'PROVISIONFORVOID';
      });
      if (left().length) {
        const { argsOf } = D.require('analysis/schedule');
        await inTurns(left(), async (some) => {
          const ids = some.filter((k) => typeof k === 'number'); const guids = some.filter((k) => typeof k === 'string').map((k) => `'''${k}'''`);
          for (const r of await model.rowsOf(datasetId, `select id, typ, attribut from _entities where id in (${ids.join(',') || 'null'}) or substr(attribut, 1, 24) in (${guids.join(',') || 'null'})`)) {
            const a = argsOf(String(r.attribut || '')); const rooted = GUID.test(text(a[0]));
            keep({ id: Number(r.id), guid: rooted ? text(a[0]) : '', cls: text(r.typ), name: text(rooted ? a[2] : a[0]), type: '', storey: '' });
          }
        });
      }
      // A requirement (IfcObjective, IfcMetric) is not among the rows: it is read from the file, by its name (G480).
      const rest = left().filter((k) => typeof k === 'number');
      const own = rest.length ? await model.original(datasetId).catch(() => null) : null;
      if (own && own.bytes) for (const [id, cls, attributes] of await D.require('data/ifc-step').entities(own.bytes, rest)) {
        const name = /^IFC(OBJECTIVE|METRIC)$/i.test(cls) ? text(D.require('analysis/schedule').argsOf(attributes)[0]) : ''; if (name) keep({ id, guid: '', cls: /^IFCO/i.test(cls) ? 'IfcObjective' : 'IfcMetric', name, type: '', storey: '' });
      }
      return out;
    }
    /** The project's unit of a kind, from its file. @param {string} datasetId @param {string} kind @returns {Promise<any>} */
    async function unitOf(datasetId, kind) {
      const own = await model.original(datasetId).catch(() => null); if (!own || !own.bytes) return null;
      return (await D.ensure(['draw'], () => D.require('data/model-basis').load(own.bytes))).units.find((/** @type {any} */ u) => u.kind === kind) || null;
    }
    /** The currency of the project's units, '' without one. @param {string} datasetId @returns {Promise<string>} */
    const currency = async (datasetId) => { const money = await unitOf(datasetId, 'MONETARYUNIT'); return money ? money.symbol : ''; };
    /**
     * What one of the unit of speed is in metres a second, null when the file does not say: the project's, and that of each road part, whose
     * property may have a unit of its own (data/ifc-details roadparts). @param {string} datasetId
     * @returns {Promise<{unit: number|null, own: Map<number|string, number|null>}>} own: by STEP id and by GlobalId
     */
    async function speed(datasetId) {
      const ds = await D.require('data/datasets').get(datasetId); const step = await D.ensure(['model'], () => D.require('data/ifc-step'));
      const got = await step.details('roadparts', `${datasetId}:${(ds && ds.updatedAt) || ''}${D.require('data/datasets').waits(datasetId)}`, async () => { const file = await model.original(datasetId); return file ? (file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes)) : null; }); const own = new Map();
      for (const x of got.parts) for (const key of [Number(x.id), x.guid]) own.set(key, x.speedUnit);
      return { unit: got.speedUnit, own };
    }
    return { read, currency, speed };
  });
})();
