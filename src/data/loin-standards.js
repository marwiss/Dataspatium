// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The standards and scales a need of information can be stated against (P-2659, B-382): facts and links only. No text, table or level of
 * a standard is here, since most may not be passed on, and the app has no scale of its own; a designation is written as its source has it.
 * Each fact is read at the source on the day in `READ`; what could not be read there is left out. A person's own standard is a table of
 * the workspace marked with what its columns are (P-2661), kept in the dataset's `requirementTable`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-standards', ['data/datasets'], (datasets) => {
    const READ = '2026-12-25';
    /**
     * @typedef {{id: string, name: string, edition: string, publisher: string, country: string, covers: string, state: 'valid'|'draft'|'replaced', terms: string, url: string}} Standard
     * country: ISO 3166, '' for an international one. covers: need, form, information, maturity or accuracy. terms: sold, reserved, a
     * Creative Commons licence, or unstated on the page read.
     */
    /** @type {Standard[]} */
    const LIST = [
      { id: 'iso-7817-1', name: 'ISO 7817-1', edition: '2024', publisher: 'ISO', country: '', covers: 'need', state: 'valid', terms: 'sold', url: 'https://www.iso.org/standard/82914.html' },
      { id: 'en-17412-1', name: 'EN 17412-1', edition: '2020', publisher: 'CEN', country: '', covers: 'need', state: 'replaced', terms: 'sold', url: 'https://www.iso.org/standard/82914.html' },
      { id: 'iso-7817-2', name: 'ISO 7817-2', edition: '', publisher: 'ISO', country: '', covers: 'need', state: 'draft', terms: 'sold', url: 'https://www.iso.org/standard/89075.html' },
      { id: 'iso-7817-3', name: 'ISO 7817-3', edition: '', publisher: 'ISO', country: '', covers: 'need', state: 'draft', terms: 'sold', url: 'https://www.iso.org/standard/89077.html' },
      { id: 'dtu-loin', name: 'DTU Level of Information Need', edition: '1.2', publisher: 'Danmarks Tekniske Universitet', country: 'DK', covers: 'form', state: 'valid', terms: 'CC BY-NC-SA 4.0', url: 'https://dtu.dk/-/media/522b5251b3264d5ab07897cac6ff23ee.pdf' },
      { id: 'rava', name: 'RAVA3.5', edition: '3.5.3', publisher: 'RAVA3.5', country: 'FI', covers: 'information', state: 'valid', terms: 'unstated', url: 'https://kirahub.org/rava3pro/' },
      { id: 'bim-base-ids', name: 'BIM base IDS', edition: '2', publisher: 'digiGO', country: 'NL', covers: 'information', state: 'valid', terms: 'unstated', url: 'https://www.digigo.nu/en/?p=13079' },
      { id: 'simba', name: 'SIMBA', edition: '2.1', publisher: 'Statsbygg', country: 'NO', covers: 'form', state: 'valid', terms: 'unstated', url: 'https://simba.statsbygg.no/kravene/geometrikrav' },
      { id: 'mmi', name: 'MMI', edition: '2018', publisher: 'EBA, RIF, Arkitektbedriftene', country: 'NO', covers: 'maturity', state: 'valid', terms: 'unstated', url: 'https://www.focus.no/wp-content/uploads/2020/06/mmi-modell-modenhets-indeks.pdf' },
      { id: 'mmi-samferdsel', name: 'MMI for samferdsel', edition: '2020', publisher: 'MEF, RIF, EBA', country: 'NO', covers: 'maturity', state: 'valid', terms: 'unstated', url: 'https://www.eba.no/siteassets/bilder/rapporter-og-publikasjoner/mmi-for-samferdsel.pdf' },
      { id: 'loin-konzept', name: 'BIM-Handbuch, Arbeitshilfe LOIN-Konzept', edition: '', publisher: 'BIM für Bundesbauten', country: 'DE', covers: 'need', state: 'valid', terms: 'unstated', url: 'https://fib-bund.de/Inhalt/Themen/BIM_fuer_Bundesbauten/BIM_AH_LOIN-Konzept.pdf' },
      { id: 'bimforum-2025', name: 'BIMForum LOD Specification', edition: '2025', publisher: 'BIMForum', country: 'US', covers: 'form', state: 'valid', terms: 'reserved', url: 'https://bimforum.org/LOD/' },
      { id: 'bimforum-2026', name: 'BIMForum LOD Specification', edition: '2026', publisher: 'BIMForum', country: 'US', covers: 'form', state: 'draft', terms: 'reserved', url: 'https://bimforum.org/LOD/' },
      { id: 'usibd-loa', name: 'USIBD Level of Accuracy', edition: '3.1', publisher: 'U.S. Institute of Building Documentation', country: 'US', covers: 'accuracy', state: 'valid', terms: 'unstated', url: 'https://usibd.org/level-of-accuracy/' },
    ];
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** A standard by its name and edition, as a requirement is written against it. @param {{name: string, edition?: string}} x */
    const nameOf = (x) => [x.name, x.edition].map(str).filter(Boolean).join(' ');
    /** A person's own says that it is, wherever the requirement goes. @param {{name: string, edition?: string}} x */
    const ownName = (x) => D.t('loin.own.mark', { name: nameOf(x) });

    /** Whether a requirement's standard is this own one: the mark is in the language it was written in. @param {{name: string, edition?: string, value: string}} x @param {string} said */
    const isOf = (x, said) => said === x.value || said.startsWith(nameOf(x) + ' (');

    /**
     * The document a requirement comes from, as the core's `standard` takes it (IfcDocumentInformation): the register's or an own one's name, edition,
     * address and status, and of another the words the requirement has. A replaced standard gives no address: the register's leads to what replaced it.
     * @param {any} said a requirement's standard @param {ReturnType<typeof own>} [mine] @returns {{identification: string, name: string, edition?: string, location?: string, status?: string}|null}
     */
    function documentOf(said, mine = []) {
      const text = str(said); if (!text) return null; const x = LIST.find((y) => nameOf(y) === text); const o = x ? null : mine.find((y) => isOf(y, text)); const name = x ? x.name : o ? o.name : text;
      const edition = str(x ? x.edition : o ? o.edition : ''); const now = !!x && x.state !== 'replaced';
      return Object.assign({ identification: name, name }, edition ? { edition } : {}, now ? { location: x.url, status: x.state === 'draft' ? 'DRAFT' : 'FINAL' } : {});
    }

    /**
     * The tables marked as a person's own standards. @param {any[]} list the workspace's datasets
     * @returns {Array<{id: string, value: string, name: string, edition: string, element: string, designation: string, text: string}>}
     */
    const own = (list) => list.filter((d) => !d.trashed && d.requirementTable && str(d.requirementTable.name)).map((d) => Object.assign({ id: d.id, value: ownName(d.requirementTable), edition: '', element: '', text: '' }, d.requirementTable));
    /** What of a table's columns is likely what, to begin with. @param {Array<{name: string, label?: string, sourceName?: string}>} columns */
    function guess(columns) {
      const find = (/** @type {RegExp} */ re, /** @type {string[]} */ not = []) => (columns.find((c) => !not.includes(c.name) && re.test([c.label, c.sourceName, c.name].join(' '))) || { name: '' }).name;
      const element = find(/ifc|element|entit|klass|class|byggdel|bygningsdel|object|objekt/i); const designation = find(/beteckn|designat|level|niv|lod\b|log\b|loin|grad/i, [element]);
      return { element, designation, text: find(/text|beskriv|descr|krav|require|inneh/i, [element, designation]) };
    }
    /**
     * Mark a table as an own standard, or with null take the mark off.
     * @param {string} id @param {{name: string, edition?: string, element?: string, designation: string, text?: string}|null} x
     */
    async function mark(id, x) {
      if (x && !str(x.name)) throw new Error(D.t('loin.own.err.name'));
      if (x && !str(x.designation)) throw new Error(D.t('loin.own.err.designation'));
      await datasets.updateMeta(id, { requirementTable: x ? { name: str(x.name), edition: str(x.edition), element: str(x.element), designation: str(x.designation), text: str(x.text) } : null });
    }
    /** An IFC class without its case, and a PredefinedType after a point. @param {any} v */
    const plain = (v) => str(v).toLowerCase();
    /**
     * The designations an own table has, for a class if its rows say one: a row without a class holds for all.
     * @param {ReturnType<typeof own>[number]} x @param {string} [element] @returns {Promise<Array<{designation: string, text: string}>>}
     */
    async function designations(x, element = '') {
      const names = (await datasets.columns(x.id)).map((c) => c.name); const at = (/** @type {string} */ n) => (n ? names.indexOf(n) : -1);
      const [e, d, txt] = [at(x.element), at(x.designation), at(x.text)]; if (d < 0) return [];
      const out = new Map();
      for (const r of await datasets.allRows(x.id)) {
        const designation = str(r[d]); if (!designation) continue;
        if (element && e >= 0 && str(r[e]) && plain(r[e]).split('.')[0] !== plain(element)) continue;
        if (!out.has(designation)) out.set(designation, new Set());
        if (txt >= 0 && str(r[txt])) out.get(designation).add(str(r[txt]));
      }
      return [...out].map(([designation, texts]) => ({ designation, text: [...texts].join('\n') }));
    }
    return { READ, LIST, nameOf, ownName, isOf, documentOf, own, guess, mark, designations };
  });
})();
