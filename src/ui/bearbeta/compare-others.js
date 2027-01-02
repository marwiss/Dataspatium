// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements that the version shown lacks (P-282), out of Jämför versioner's changes (store `compareChanges`): as rows after the
 * dataset's own in Tabell, and as rows of the tree in Struktur, under their storey where the tree has it. They are read from the
 * comparison only; nothing of them is in the dataset, so they are neither counted, edited nor chosen as its elements are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/compare-others', ['ui/base'], (base) => {
    const { t } = base;
    const TONES = { removed: 'error', changed: 'warn', added: 'ok' };
    const NODE = 'compare-other:';

    /**
     * The other version's elements as rows of the table shown: a value for each column that the comparison read, the rest empty (its
     * STEP id is the other file's, and is left out). Narrowed by the table's search as its own rows are, on what the row shows.
     * @param {any} changes compareChanges @param {string} datasetId @param {any[]} columns the table's own columns @param {string[]} [search] the words, each in some cell of the row
     * @returns {any[][]} rows with the change first, `readonly` and `other` set on each
     */
    function rowsOf(changes, datasetId, columns, search = [], nulls = false) {
      if (!changes || changes.datasetId !== datasetId || !(changes.others || []).length) return [];
      const needles = search.map((w) => w.toLocaleLowerCase('sv'));
      const out = [];
      for (const e of changes.others) {
        const values = Object.assign({ typ: e.typ, namn: e.namn, vaning: e.vaning }, e.values, { guid: e.guid });
        const own = columns.map((c) => (values[c.name] === undefined || values[c.name] === '' ? null : values[c.name]));
        if (!needles.every((w) => own.some((v) => (v === null ? nulls : String(v).toLocaleLowerCase('sv').includes(w))))) continue;
        const row = /** @type {any} */ ([t('compare.kind.label.' + e.kind)].concat(own));
        row.readonly = true; row.other = e;
        out.push(row);
      }
      return out;
    }

    /**
     * Struktur's rows for the elements the version drawn lacks: those of a storey the tree has once under that storey, the rest in a
     * folder of their own last in the tree.
     * @param {any} changes compareChanges @param {string} datasetId @param {{byKey: Map<string, any>}} tree data/model-structure treeOf
     * @returns {{under: Map<string, any[]>, last: any[]}} rows by the storey's key, and those to put last
     */
    function nodesOf(changes, datasetId, tree) {
      const under = new Map(); const rest = [];
      const list = changes && changes.datasetId === datasetId && changes.drawn ? changes.drawn.others : [];
      if (!list.length) return { under, last: [] };
      const storeys = new Map();
      for (const [key, n] of tree.byKey) if (n.c === 'IfcBuildingStorey' && n.n) storeys.set(n.n, storeys.has(n.n) ? null : key);
      for (const e of list) {
        const row = { id: NODE + e.guid, label: e.namn || e.typ, sub: e.namn ? e.typ : '', icon: 'box', badges: [{ text: t('compare.kind.label.' + e.kind), kind: TONES[e.kind] }],
          rowAttrs: { 'data-compare-change': e.kind, 'data-compare-other': e.guid }, data: { n: e.namn, c: e.typ, g: e.guid, other: e } };
        const key = storeys.get(e.vaning);
        if (!key) { rest.push(row); continue; }
        if (!under.has(key)) under.set(key, []);
        under.get(key).push(row);
      }
      return { under, last: rest.length ? [{ id: NODE, label: t('compare.others.folder'), icon: 'folder', count: rest.length, children: rest, rowAttrs: { 'data-compare-others': '' }, data: { group: true } }] : [] };
    }
    /** Whether a tree row's key is one of nodesOf's. @param {any} key */
    const isNode = (key) => String(key).startsWith(NODE);

    return { rowsOf, nodesOf, isNode, TONES };
  });
})();
