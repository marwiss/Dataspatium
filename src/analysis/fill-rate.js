// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How far a model's properties are filled in (P-237): per class and property the number of elements, how many have a value and the
 * share, with the attributes every element has (name, description, type, material, storey …) counted the same way. A property is
 * counted for a class when at least one of the class's elements has it, with or without a value; a value of the element's type
 * counts as its own. A property no element of the class has is not in the model at all, and is what an IDS asks for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/fill-rate', ['data/datasets', 'ui/i18n'], (datasets, i18n) => {
    /** The columns of the element table counted as attributes. */
    const ATTRIBUTES = ['namn', 'beskrivning', 'objekttyp', 'tagg', 'vaning', 'typnamn', 'material', 'klassificering'];
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const filled = (column) => `trim(coalesce(${column}, '')) <> ''`;
    const taken = "kategori <> 'struktur'";

    /**
     * @param {string} id the model dataset
     * @returns {Promise<{columns: any[], rows: any[][], whereMissing: (row: number) => string}>} one row per class and property, the
     *   least filled of each class first; `whereMissing`: the elements of a row that have no value, as a condition on the element table
     */
    async function table(id) {
      const { engine } = await datasets.ensureOpen(id);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const out = []; const totals = new Map();
      for (const r of await all(`select typ, count(*), ${ATTRIBUTES.map((c) => `sum(${filled(c)})`).join(', ')} from data where ${taken} group by typ`)) {
        const typ = String(r[0]); const n = Number(r[1]);
        totals.set(typ, n);
        ATTRIBUTES.forEach((c, i) => out.push({ typ, set: null, name: c, n, with: Number(r[i + 2]) || 0 }));
      }
      for (const r of await all(`select d.typ, p.uppsattning, p.namn, count(distinct case when ${filled('p.varde')} then p.id end) from _properties p join data d on d.id = p.id where d.${taken} group by 1, 2, 3`)) {
        out.push({ typ: String(r[0]), set: String(r[1] || ''), name: String(r[2] || ''), n: totals.get(String(r[0])) || 0, with: Number(r[3]) || 0 });
      }
      out.sort((a, b) => a.typ.localeCompare(b.typ) || a.with / a.n - b.with / b.n || String(a.set || '').localeCompare(String(b.set || '')) || a.name.localeCompare(b.name));
      const col = (name, type) => ({ name, type, label: i18n.t('fillrate.col.' + name) });
      return {
        columns: [col('typ', 'text'), col('uppsattning', 'text'), col('egenskap', 'text'), col('element', 'integer'), col('ifyllda', 'integer'), col('andel_procent', 'number')],
        rows: out.map((x) => [x.typ, x.set === null ? i18n.t('fillrate.attribute') : x.set, x.set === null ? i18n.t('model.col.' + x.name) : x.name, x.n, x.with, Math.round((1000 * x.with) / x.n) / 10]),
        whereMissing: (row) => {
          const x = out[row];
          if (!x || x.with >= x.n) return '';
          return `typ = ${q(x.typ)} and ` + (x.set === null ? `not (${filled(x.name)})` : `id not in (select id from _properties where uppsattning = ${q(x.set)} and namn = ${q(x.name)} and ${filled('varde')})`);
        },
      };
    }
    return { ATTRIBUTES, table };
  });
})();
