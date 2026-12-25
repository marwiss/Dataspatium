// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What names a single element beyond its drawing (P-435), so that it can be found again when it is taken down, stored and used anew, in
 * IFC's own places and no others: IfcElement.Tag (the project's mark), Pset_ManufacturerOccurrence's BarCode and SerialNumber (the one
 * thing) and Pset_ManufacturerTypeInformation's GlobalTradeItemNumber (the product, GTIN). The GlobalId is always there, but names the
 * element in the model, not the thing. Nothing here writes: ui/bearbeta/elements-batch does, as steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-ids', ['data/datasets'], (datasets) => {
    const OCCURRENCE = 'Pset_ManufacturerOccurrence'; const PRODUCT = 'Pset_ManufacturerTypeInformation';
    /** What a label can carry, the most lasting first. */
    const KINDS = ['barcode', 'serial', 'tag', 'gtin', 'guid'];
    const PROPERTIES = { barcode: [OCCURRENCE, 'BarCode'], serial: [OCCURRENCE, 'SerialNumber'], gtin: [PRODUCT, 'GlobalTradeItemNumber'] };

    /** Whether a text is a GTIN: 8, 12, 13 or 14 digits whose last is GS1's check digit. @param {string} text */
    function gtinOk(text) {
      const s = String(text || '').replace(/[\s-]/g, '');
      if (!/^(\d{8}|\d{12,14})$/.test(s)) return false;
      const sum = Array.from(s.slice(0, -1)).reverse().reduce((n, d, i) => n + Number(d) * (i % 2 ? 1 : 3), 0);
      return (10 - (sum % 10)) % 10 === Number(s[s.length - 1]);
    }
    /**
     * Elements of a model with what names them; an element's own property goes before its type's.
     * @param {string} id the model @param {Array<number>} ids its elements
     * @returns {Promise<Array<{id: number, guid: string, cls: string, name: string, storey: string, type: string, tag: string, barcode: string, serial: string, gtin: string}>>}
     *   in the order given
     */
    async function read(id, ids) {
      const { engine } = await datasets.ensureOpen(id);
      const list = Array.from(new Set(ids.map(Number).filter(Number.isInteger)));
      const out = new Map();
      for (let i = 0; i < list.length; i += 500) {
        const part = list.slice(i, i + 500).join(',');
        const rows = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
        for (const r of await rows(`select id, guid, typ, namn, vaning, typnamn, tagg from data where id in (${part})`)) out.set(Number(r[0]), Object.assign({ id: Number(r[0]), barcode: '', serial: '', gtin: '' }, Object.fromEntries(['guid', 'cls', 'name', 'storey', 'type', 'tag'].map((k, n) => [k, String(r[n + 1] ?? '')]))));
        const wanted = Object.entries(PROPERTIES).map(([, [set, name]]) => `(uppsattning = '${set}' and namn = '${name}')`).join(' or ');
        for (const r of await rows(`select id, uppsattning, namn, varde, kalla from _properties where id in (${part}) and (${wanted}) order by case when kalla = 'typ' then 0 else 1 end`)) {
          const e = out.get(Number(r[0])); const k = Object.keys(PROPERTIES).find((x) => PROPERTIES[x][0] === r[1] && PROPERTIES[x][1] === r[2]);
          if (e && k && r[3] !== null && String(r[3]).trim()) e[k] = String(r[3]).trim();
        }
      }
      return list.map((x) => out.get(x)).filter(Boolean);
    }
    return { KINDS, PROPERTIES, OCCURRENCE, PRODUCT, gtinOk, read };
  });
})();
