// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A copy of an IFC4 model after one of buildingSMART's model views (P-1515, B-285, F659 a; Exportera's formats model-view-reference and
 * model-view-transfer), made by the core's to_view in Python. The plain IFC file is what is chosen when nobody says otherwise, and names no
 * view. In the Reference View the holes are cut out of the bodies and the openings' own shapes are only a reference, so whoever reads it
 * is not to take them away again; the net and gross quantities say the same in both copies. The header names a view only when all of the
 * file is within the view's classes, and what became of the rest is told. The model in the app is never changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/model-view', ['ui/i18n'], (i18n) => {
    const t = (key, params) => D.t(key, params);
    /** Exportera's formats and the core's name of each view. @type {Record<string, string>} */
    const VIEWS = { 'model-view-reference': 'ReferenceView', 'model-view-transfer': 'DesignTransferView' };
    /** What the core counts that is no class of IFC, as keys of `export.view.kind.*`. @type {Record<string, string>} */
    const KINDS = {
      cut: 'cut', 'opening shape': 'opening', profile: 'profile', tessellated: 'triangles', layers: 'layers', materials: 'materials', quantities: 'quantities', 'wrong quantities': 'wrong', 'room extruded': 'room', 'room as triangles': 'room.triangles', class: 'class', 'grid axis': 'grid',
      'colour of a material': 'colour', context: 'context', 'texture or external style': 'texture', shape: 'shape', 'net volume': 'net', footprint: 'footprint', 'property sets': 'psets', steps: 'steps', unit: 'unit', 'other unit': 'nounit', 'value type': 'value', IfcSpecularRoughness: 'gloss',
    };
    /** One of the report's counts in words: a class of IFC keeps its name. @param {{kind: string, n: number}} row @returns {string} */
    function line(row) {
      const shape = /^representation (.+?)( in the plan)?$/.exec(row.kind); const uncut = row.kind === 'opening';
      const what = shape ? t('export.view.kind.representation', { name: shape[1] }) : uncut ? t('export.view.kind.uncut') : KINDS[row.kind] ? t('export.view.kind.' + KINDS[row.kind]) : row.kind;
      return `${what}: ${i18n.formatNumber(row.n)}`;
    }
    /** The elements whose net volume could not be reckoned, as their bodies are not closed, so that the file's own stands. @param {string[]} unchecked @returns {string} */
    function openText(unchecked) {
      const n = unchecked.map((x) => /^the net volumes that the file gives (\d+) elements/.exec(x)).find(Boolean); return n ? t('export.view.quantities.open', { n: n[1] }) : '';
    }
    const MOST = 5;
    /** The base quantities the file had wrong (core 1.88.0): how many, the first of them with what each was and is, and those left as they are, of another method. @param {any[]} rows @returns {string} */
    function wrongText(rows) {
      const num = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 3 });
      return [[true, 'export.view.quantities'], [false, 'export.view.quantities.kept']].map(([written, key]) => {
        const list = rows.filter((r) => !!r.written === written); if (!list.length) return '';
        const said = list.slice(0, MOST).map((r) => t('export.view.quantities.row', { name: r.name || '#' + r.id, quantity: r.quantity, was: num(r.was), now: num(r.now) })).join('; ');
        return t(String(key), { n: list.length, list: list.length > MOST ? t('export.view.quantities.more', { list: said, n: list.length - MOST }) : said });
      }).filter(Boolean).join(' ');
    }
    /**
     * What became of the model, in words: what the header says and why, what was turned, left out or could not be turned, and what nobody
     * has checked. @param {any} report the core's to_view report @returns {string}
     */
    function told(report) {
      const all = (key, rows) => (rows && rows.length ? t(key, { list: rows.map(line).join(', ') }) : '');
      const net = (report.left || []).filter((x) => x.kind === 'net volume'); const left = (report.left || []).filter((x) => x.kind !== 'net volume');
      return [
        !report.why ? t('export.view.header', { header: report.header }) : report.view === 'DesignTransferView' ? t('export.view.header.draft') : t('export.view.header.none'),
        wrongText(report.quantities || []),
        all('export.view.left', left), all('export.view.changed', report.changed), all('export.view.removed', report.removed), all('export.view.net', net),
        t(report.view === 'DesignTransferView' ? 'export.view.unchecked.draft' : 'export.view.unchecked'), openText(report.unchecked || []),
      ].filter(Boolean).join(' ');
    }
    /**
     * The file for Exportera and Dela. @param {string} id @param {string} format one of VIEWS
     * @returns {Promise<{blob: Blob, note: string, report: any}>} the copy, what to tell of it, and the core's report
     */
    async function make(id, format) {
      const model = await D.ensure(['model'], () => D.require('data/model')); const file = await model.original(id);
      if (!file) throw new Error(t('model.err.nofile'));
      let made;
      try { made = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcView(file.bytes, VIEWS[format], file.name)); } catch (err) {
        // The core's own refusal in the app's words; any other error as it is.
        if (!/\bModelOpsError\b/.test(String((err && err.message) || err))) throw err;
        const said = await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(String((err && err.message) || err))).catch(() => '');
        throw said ? Object.assign(new Error(said), { told: true }) : err;
      }
      return { blob: await D.require('platform/turns').blob(made.bytes, 'application/x-step'), note: told(made.info), report: made.info };
    }
    return { VIEWS, told, make };
  });
})();
