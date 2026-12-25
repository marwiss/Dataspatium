// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Planbeskrivningen as data (IB-14 c, F548 a): a Word file (.docx) made after Lantmäteriet's specification Planbeskrivning 2.0
 * carries a custom XML part (`Planbeskrivning` in the namespace …/geodatakatalog/planbeskrivning/v2) whose extents (`Omfattning`)
 * tie a bookmarked part of the text to a place: a GML geometry (Lantmäteriet's lmg:Punkt, Linje, Yta, Kropp), a plan object, a
 * provision or the whole plan area, sorted by theme, group and subgroup after BFS 2020:8. The file becomes a table with a row per
 * place of each extent and the bookmarked text beside it, so that the description shows on the map and can be joined to the plan by
 * its references, and with what Boverket says the extent's place in the sorting holds (`beskrivning_boverket`, data/plan-themes;
 * empty where the file's words are not Boverket's); the text is read as the ÖP delivery reads its bookmarks (data/plan-delivery). Word files without that part are
 * documents as before.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/planbeskrivning', ['io/archive', 'io/importers/gml', 'data/plan-delivery', 'data/plan-themes'], (archive, gml, delivery, themes) => {
    const NS = /namespace\.lantmateriet\.se\/distribution\/geodatakatalog\/planbeskrivning\/v\d/;
    const GML = 'http://www.opengis.net/gml/3.2';
    const MAX_PART = 20 * 1024 * 1024;
    const COLUMNS = ['omfattning', 'rubrik', 'tema', 'grupp', 'undergrupp', 'beskrivning_boverket', 'text', 'objektreferens', 'planbestammelsereferens', 'planomrade', 'detaljplansreferens', 'geometry_type', 'geometry'];
    const cache = new WeakMap();

    /** Never by its name alone: a .docx is a document unless sniff() finds the part. */
    function detect() { return false; }
    /** The custom XML part that is a planbeskrivning, as text, or null. @param {File} file */
    async function partOf(file) {
      if (!/\.docx$/i.test(file.name || '')) return null;
      let list;
      try { list = await archive.entries(file); } catch (_err) { return null; }
      for (const e of list.filter((x) => /^customXml\/item\d+\.xml$/i.test(x.path) && x.size < MAX_PART && !x.encrypted)) {
        const text = await (await archive.entryFile(file, e)).text();
        if (NS.test(text.slice(0, 4096)) && /Planbeskrivning\b/.test(text.slice(0, 4096))) return text;
      }
      return null;
    }
    /** True when a Word file carries a planbeskrivning. @param {File} file */
    async function sniff(file) { return !!(await partOf(file)); }

    const kids = (el, name) => Array.from(el.children).filter((c) => c.localName === name);
    const textOf = (el, name) => { const k = kids(el, name)[0]; return k ? (k.textContent || '').trim() : ''; };
    /** The geometry inside a Lage as GeoJSON with its system, through the GML reader. */
    async function geometryOf(lage) {
      const g = Array.from(lage.getElementsByTagNameNS(GML, '*')).find((el) => el.parentElement && el.parentElement.namespaceURI !== GML);
      if (!g) return null;
      let srs = '';
      for (let el = g; el && !srs; el = el.parentElement) srs = el.getAttribute('srsName') || '';
      const xml = `<gml:FeatureCollection xmlns:gml="${GML}"><gml:featureMember><x:Lage xmlns:x="urn:dataspatium:lage">${new XMLSerializer().serializeToString(g)}</x:Lage></gml:featureMember></gml:FeatureCollection>`;
      const got = await gml.read(xml, { srsName: srs });
      const f = got.features[0];
      return f && f.geometry ? { geometry: f.geometry, crs: got.crs } : null;
    }

    /**
     * The planbeskrivning of a Word file: {ref, archive, crs, rows} with a row per place of each extent.
     * @param {File} file
     */
    async function read(file) {
      if (cache.has(file)) return cache.get(file);
      const part = await partOf(file);
      if (!part) throw new Error(D.t('import.err.planbeskrivning'));
      const doc = new DOMParser().parseFromString(part.replace(/^﻿/, ''), 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error(D.t('import.err.planbeskrivning'));
      const root = Array.from(doc.getElementsByTagNameNS('*', 'Planbeskrivning'))[0];
      if (!root) throw new Error(D.t('import.err.planbeskrivning'));
      // The text of each extent is the bookmark of its name, read as the ÖP delivery reads its Word file (data/plan-delivery).
      const marks = new Map((await delivery.readDocx(new Uint8Array(await file.arrayBuffer()))).map((b) => [b.name, b]));
      const ref = textOf(root, 'detaljplansreferens');
      let crs = '';
      const rows = [];
      const list = await themes.load().catch((err) => { D.log('planbeskrivning', err); return []; });
      for (const om of kids(root, 'Omfattning')) {
        const id = textOf(om, 'identitet');
        const div = kids(om, 'Indelning');
        const join = (name) => Array.from(new Set(div.map((d) => textOf(d, name)).filter(Boolean))).join('; ');
        const about = Array.from(new Set(div.map((d) => themes.describe(list, { tema: textOf(d, 'tema'), grupp: textOf(d, 'grupp'), undergrupp: textOf(d, 'undergrupp') }).text).filter(Boolean))).join('\n');
        for (const lage of kids(om, 'Lage')) {
          const g = await geometryOf(lage);
          if (g && g.crs && !crs) crs = g.crs;
          const area = textOf(lage, 'planomrade');
          const mark = marks.get(id);
          rows.push({ omfattning: id, rubrik: mark ? mark.rubrik : '', tema: join('tema'), grupp: join('grupp'), undergrupp: join('undergrupp'), beskrivning_boverket: about, text: mark ? mark.text : '', objektreferens: textOf(lage, 'objektreferens'), planbestammelsereferens: textOf(lage, 'planbestammelsereferens'), planomrade: area === 'true' ? 1 : (area === 'false' ? 0 : null), detaljplansreferens: ref, geometry_type: g ? g.geometry.type : null, geometry: g ? JSON.stringify(g.geometry) : null });
        }
      }
      const out = { ref, archive: textOf(root, 'arkividentitetKommun'), crs, rows };
      cache.set(file, out);
      return out;
    }
    const table = (r) => ({ columns: COLUMNS, rows: r.rows.map((row) => COLUMNS.map((c) => (row[c] === undefined ? null : row[c]))) });
    /** @param {File} file @param {{previewRows?: number}} [options] */
    async function preview(file, options = {}) {
      const r = await read(file);
      const t = table(r);
      return Object.assign({ kind: 'planbeskrivning', header: true, columns: t.columns, dataRows: t.rows.slice(0, options.previewRows || 100), totalRows: t.rows.length }, r.crs ? { crs: r.crs } : {});
    }
    /** @param {File} file */
    async function parse(file) {
      const r = await read(file);
      const t = table(r);
      return { columns: t.columns, rows: t.rows, meta: Object.assign({ format: 'planbeskrivning', detaljplansreferens: r.ref }, r.crs ? { crs: r.crs } : {}) };
    }

    return { id: 'planbeskrivning', detect, sniff, read, preview, parse };
  });
})();
