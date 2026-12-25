// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Boverket's catalogue of purposes (Ändamålskatalogen) as a library of classes (PLAN 25 step 9 L1, B9, E13): a building's purpose is
 * a class of it on IFC's own place (set_classification on the IfcBuilding), so that it can be checked against the plan's use, as the
 * national specification Byggnad and the municipalities' building data name it. The catalogue is read through the preset
 * boverket-andamalskatalogen (the endpoint katalog), so the address lives in one place; nothing is fetched before the person chooses
 * the library in Ändra, and api/http asks the consent for the purpose api and the host api.boverket.se (answers with CORS for every
 * origin, tried with curl 2026-12-04). The catalogue is open data; the app names Boverket and Ändamålskatalogen as its source.
 * - `treeOf(raw)`: the catalogue's tree (conceptVersions with narrower) as data/class-library gives a model's classes: one system,
 *   SYSTEM, with the catalogue's date as its edition, and each concept's number as the code, its label as the name and its address
 *   as the class's address, with the concepts above it.
 * - `tree()`: the catalogue, fetched once per session.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/purposes', ['api/connectors'], (connectors) => {
    const CONNECTOR = 'boverket-andamalskatalogen';
    /** The system's name in the model, as Praxi names a table: [system]_[table]. The IDS for building permits asks for it. */
    const SYSTEM = 'Boverket_Andamalskatalogen';
    /** The catalogue's address, the system's own (IfcClassification.Specification). */
    const DICTIONARY = 'https://api.boverket.se/andamalskatalogen/v1';
    /** The most levels read. */
    const DEPTH = 16;
    /** @type {any} */ let override = null;
    /** @type {Promise<any>|null} */ let kept = null;

    /** Another connector instead of the preset (tests point it at a virtual address); null restores the preset. @param {any} connector */
    function setConnector(connector) { override = connector || null; kept = null; }

    /**
     * The catalogue as a library's tree. Pure.
     * @param {any} raw the answer of the endpoint katalog: {catalogueDate, conceptVersions}
     * @returns {{systems: Array<{name: string, edition: string|null, source: string|null, uri: string|null}>, classes: Array<{id: string, code: string|null, name: string|null, uri: string|null, system: number, depth: number, parents: Array<{code: string|null, name: string|null, uri: string|null}>}>}}
     */
    function treeOf(raw) {
      const date = raw && raw.catalogueDate ? String(raw.catalogueDate).slice(0, 10) : null;
      const classes = [];
      const walk = (list, path) => {
        for (const c of Array.isArray(list) ? list : []) {
          if (!c || !c.conceptNumber) continue;
          const own = { code: String(c.conceptNumber), name: c.label ? String(c.label) : null, uri: c.uri ? String(c.uri) : null };
          classes.push({ id: own.code, ...own, system: 0, depth: path.length, parents: path });
          if (path.length < DEPTH) walk(c.narrower, path.concat([own]));
        }
      };
      walk(raw && raw.conceptVersions, []);
      return { systems: [{ name: SYSTEM, edition: date, source: 'Boverket', uri: DICTIONARY }], classes };
    }

    /** The catalogue, fetched once per session through the preset, after the consent. */
    function tree() {
      if (!kept) {
        kept = (async () => {
          const c = override || (await connectors.get(CONNECTOR));
          const ep = c && (c.endpoints || []).find((e) => e.id === 'katalog');
          if (!ep) throw new Error(D.t('purposes.err.noconnector'));
          const runner = await D.ensure(['families'], () => D.require('api/runner'));
          const r = await runner.fetchTable(c, ep, {}, { firstPageOnly: true });
          const out = treeOf(r.meta ? r.meta.firstData : null);
          if (!out.classes.length) throw new Error(D.t('purposes.err.empty'));
          return out;
        })();
        kept.catch(() => { kept = null; });
      }
      return kept;
    }

    return { CONNECTOR, SYSTEM, DICTIONARY, treeOf, tree, setConnector };
  });
})();
