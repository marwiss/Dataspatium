// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What does not come along when a model's shapes are exported (P-920): under the form in Exportera, what a file of the format holds and
 * what it leaves out, with the rooms and the grids and drawing marks the model has, and, when the file is written, the building
 * elements that had no shape to write. The rooms and the elements can be marked in the model. Nothing is left out in silence.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/shape-losses', ['ui/base', 'ui/basic', 'data/datasets', 'data/selection'], (base, basic, datasets, selection) => {
    const { h, t, i18n } = base;
    /** What is drawn in the app but is no body: left out of every file of shapes, and no rows of the model's table (data/ifc-step), so they are counted among its entities. */
    const LINES = ['IfcGrid', 'IfcAnnotation', 'IfcAlignment', 'IfcReferent', 'IfcVirtualElement'];
    const rowsOf = (res) => (res[0] ? res[0].values : []);
    /** The app's own writers, which take the shapes that the 3D view draws; the others' shapes come from IfcOpenShell. */
    const OWN = ['model-glb', 'model-stl', 'model-usdz', 'model-3mf'];

    /** The rooms, and the grids and marks, of a model. @param {string} id @returns {Promise<{rooms: number[], lines: number[]}>} */
    async function before(id) {
      const { engine } = await datasets.ensureOpen(id);
      const of = async (sql) => rowsOf(await engine.exec(sql)).map((r) => Number(r[0]));
      return { rooms: await of("select id from data where typ = 'IfcSpace'"), lines: await of(`select id from _entities where upper(typ) in (${LINES.map((x) => `'${x.toUpperCase()}'`).join(', ')})`) };
    }
    /** The building elements without a shape of their own or in their parts. @param {string} id @param {Map<any, any>} drawn the meshes' elements @returns {Promise<number[]>} */
    async function bare(id, drawn) {
      const { engine } = await datasets.ensureOpen(id); const has = new Set(Array.from(drawn.keys(), Number)); const parts = new Map();
      for (const [a] of rowsOf(await engine.exec("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'"))) {
        const m = /#(\d+)\s*,\s*\(([^()]*)\)\s*\)?\s*$/.exec(String(a || '')); if (m) parts.set(Number(m[1]), (parts.get(Number(m[1])) || []).concat((m[2].match(/\d+/g) || []).map(Number)));
      }
      const shaped = (x, depth = 0) => has.has(x) || (depth < 20 && (parts.get(x) || []).some((k) => shaped(k, depth + 1)));
      return rowsOf(await engine.exec(`select id from data where kategori = 'byggdel' and typ not in ('IfcOpeningElement', 'IfcOpeningStandardCase', ${LINES.map((x) => `'${x}'`).join(', ')})`)).map((r) => Number(r[0])).filter((x) => !shaped(x));
    }

    /**
     * @param {any} ctx shell context @param {any} ds the dataset @param {string} format one of ui/share/mesh-choices'
     * @returns {{el: HTMLElement, written: () => Promise<void>}} written: the file of the whole model is written, so its shapes are known
     */
    function create(ctx, ds, format) {
      const list = h('ul', { class: 'dm-stack-xs' }); const shown = new Set();
      const mark = async (ids, text) => { const made = await selection.setFromWhere(ds.id, `id in (${ids.join(', ')})`, [], text); if (!made) return; D.require('data/open-in').open(ctx, ds.id); };
      const line = (what, ids) => {
        if (!ids.length || shown.has(what)) return;
        shown.add(what); const text = t('export.lost.' + what, { n: i18n.formatNumber(ids.length) });
        list.append(h('li', { class: 'dm-row-wrap', 'data-lost': what, 'data-lost-n': String(ids.length) }, h('span', { class: 'dm-small', text }),
          what === 'lines' ? null : basic.button({ label: t('export.lost.mark'), icon: 'scan-line', size: 'sm', variant: 'ghost', title: t('modelhealth.mark.hint'), onClick: () => mark(ids, text).catch((err) => D.require('ui/overlays').failed(null, err)) })));
      };
      before(ds.id).then((got) => { line('rooms', got.rooms); line('lines', got.lines); }).catch((err) => D.log('shape-losses', err));
      const el = h('div', { class: 'dm-stack-xs', 'data-shape-losses': format }, h('p', { class: 'dm-small', text: t('export.lost.has.' + format) }), h('p', { class: 'dm-small', text: t('export.lost.never') }), list);
      return { el, written: async () => { if (OWN.includes(format)) line('bare', await bare(ds.id, (await (await D.ensure(['draw'], () => D.require('viz/model-draw'))).meshesOf(ds.id)).byElement)); } };
    }
    return { create, before, bare };
  });
})();
