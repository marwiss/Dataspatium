// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Links to an element, a room or a dataset (P-222), for QR codes on labels and drawing sheets: `#/bearbeta/<dataset>?project=<GlobalId>
 * &element=<GlobalId>`. All that says what is meant stands after the #, which a browser never sends to a web server. A link carries no
 * data: it opens what this browser has. The model is found by its short name or id, else by the GlobalId of its IfcProject, else by the
 * element itself, so that a colleague's copy of the same file is found too. The address is that of the page the app runs from, or the
 * published app's when it runs from a file, whose path means nothing on another device. A link to a view (P-431) has beside that how the model was seen (data/view-link).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/deep-link', ['data/datasets', 'data/view-link'], (datasets, viewLink) => {
    const HOME = 'https://marwiss.github.io/Dataspatium/';
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;
    /** The app's address without what follows the #. @param {string} [href] */
    function base(href = String(location.href)) { return /^https?:/i.test(href) ? href.replace(/[?#].*$/, '') : HOME; }
    /** @param {any} ds the dataset's record @param {{element?: string, view?: any, href?: string}} [options] element: an element's GlobalId; view: as data/view-link takes it @returns {string} */
    function linkOf(ds, options = {}) {
      const q = [];
      const project = ds.model && ds.model.projectGuid;
      if (project && GUID.test(project)) q.push('project=' + project);
      if (options.element && GUID.test(options.element)) q.push('element=' + options.element);
      if (options.view) q.push('view=' + viewLink.encode(options.view));
      return `${base(options.href)}#/bearbeta/${encodeURIComponent((ds.shortName || ds.id) + (q.length ? '?' + q.join('&') : ''))}`;
    }
    /**
     * What a scanned text points at, or null when it is no link of the app's. Only what follows the # is read: the address before it is
     * never opened. @param {string} text @returns {{mode: string, object: string}|null}
     */
    function parse(text) {
      const m = /#\/(bearbeta|rita|hantera|visualisera|kontrollera|analysera)\/([^/\s]+)$/.exec(String(text || '').trim());
      if (!m) return null;
      try { return { mode: m[1], object: decodeURIComponent(m[2]) }; } catch (_e) { return null; }
    }
    /** The parts of a link's object. @param {string} object @returns {{ref: string, project: string, element: string, view?: any}|null} null without a GlobalId or a view */
    function partsOf(object) {
      // One part after another, with one way only to read them: a link must not make the search try every division of itself.
      const m = /^([^?]*)\?((?:project|element|view)=[^&]*(?:&(?:project|element|view)=[^&]*)*)&?$/.exec(String(object || ''));
      if (!m) return null;
      /** @type {{ref: string, project: string, element: string, view?: any}} */ const got = { ref: m[1], project: '', element: '' };
      for (const p of m[2].split('&')) { const [k, v] = [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]; if ((k === 'project' || k === 'element') && GUID.test(v)) got[k] = v; else if (k === 'view') { const seen = viewLink.decode(v); if (seen) got.view = seen; } }
      return got.project || got.element || got.view ? got : null;
    }
    /** The STEP id of an element of a model by its GlobalId and, for a storey, its name; or null. @param {string} id @param {string} guid @returns {Promise<{id: number, storey: string}|null>} */
    async function elementIn(id, guid) {
      try {
        const res = await (await datasets.ensureOpen(id)).engine.exec('select id, typ, namn from data where guid = ? limit 1', [guid]);
        const r = res[0] && res[0].values[0];
        return r ? { id: Number(r[0]), storey: r[1] === 'IfcBuildingStorey' ? String(r[2] || '') : '' } : null;
      } catch (_e) { return null; }
    }
    /**
     * What the parts mean among the datasets of this browser. @param {{ref: string, project: string, element: string}} parts @param {any[]} list
     * @returns {Promise<{dataset: any|null, element: number|null, storey?: string}>} element null when none was asked for, or the model has not got it;
     *   storey: its name when the element is a storey, which is shown alone
     */
    async function find(parts, list) {
      const models = list.filter((d) => d.kind === 'model');
      const named = list.find((d) => d.shortName === parts.ref || d.id === parts.ref) || null;
      const ofProject = (d) => !parts.project || !d.model || !d.model.projectGuid || d.model.projectGuid === parts.project;
      // A short name may be another model's on another computer: the project tells them apart.
      const order = [named && ofProject(named) ? named : null, ...models.filter((d) => parts.project && d.model && d.model.projectGuid === parts.project)].filter((d, i, all) => d && all.indexOf(d) === i);
      if (!parts.element) return { dataset: order[0] || null, element: null };
      for (const d of order) { const hit = await elementIn(d.id, parts.element); if (hit) return { dataset: d, element: hit.id, storey: hit.storey }; }
      return { dataset: order[0] || null, element: null };
    }
    return { HOME, base, linkOf, parse, partsOf, find };
  });
})();
