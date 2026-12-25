// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The insulation of installations (P-1580): each IfcCovering that covers a pipe, a duct or another part of the installations, with what
 * it covers. IFC says it with IfcRelCoversBldgElements or, as the app's core writes it from IFC4 on, by the covering being a part of the
 * pipe (IfcRelAggregates). Such a covering belongs to the installations and not to the architecture, and never clashes with its own
 * pipe, which it lies around.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-coverings', ['data/datasets', 'analysis/clash-triage'], (datasets, triage) => {
    const SERVICES = new Set(['drn', 'hvac', 'plu', 'mep', 'fp', 'ele']);
    const rowsOf = (res) => (res[0] ? res[0].values : []);

    /**
     * The coverings of a model's installations. @param {string} datasetId
     * @returns {Promise<Map<number, {id: number, typ: string, namn: string}>>} by the covering's id, what it covers
     */
    async function read(datasetId) {
      const { engine } = await datasets.ensureOpen(datasetId); const out = new Map();
      const coverings = new Set(rowsOf(await engine.exec("select id from data where upper(typ) = 'IFCCOVERING'")).map((r) => Number(r[0])));
      if (!coverings.size) return out;
      const pairs = [];
      for (const [text] of rowsOf(await engine.exec("select attribut from _entities where upper(typ) in ('IFCRELCOVERSBLDGELEMENTS', 'IFCRELAGGREGATES')"))) {
        // Both end with the whole and the list of its parts.
        const m = /#(\d+)\s*,\s*\(([#\d,\s]+)\)\s*$/.exec(String(text || ''));
        if (m) for (const x of m[2].match(/\d+/g) || []) if (coverings.has(Number(x))) pairs.push([Number(x), Number(m[1])]);
      }
      const hosts = Array.from(new Set(pairs.map((p) => p[1]))); const found = new Map();
      for (let i = 0; i < hosts.length; i += 500) {
        for (const r of rowsOf(await engine.exec(`select id, typ, namn from data where id in (${hosts.slice(i, i + 500).join(', ')})`))) {
          const host = { id: Number(r[0]), typ: String(r[1] || ''), namn: String(r[2] || '') };
          if (SERVICES.has(triage.disciplineOf({ typ: host.typ }))) found.set(host.id, host);
        }
      }
      for (const [covering, host] of pairs) if (found.has(host)) out.set(covering, found.get(host));
      return out;
    }
    /** Whether two elements of one model are a pipe and its own insulation. @param {Map<number, {id: number}>} covers read's @param {number} a @param {number} b */
    const isOwn = (covers, a, b) => { const x = covers.get(a); const y = covers.get(b); return (!!x && x.id === b) || (!!y && y.id === a); };
    return { read, isOwn };
  });
})();
