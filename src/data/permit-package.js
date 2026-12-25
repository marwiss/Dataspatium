// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The application's package (PLAN 28.8, L3; B-106 C3): what a building model brings to an application for a building permit, or for
 * an advance notice (förhandsbesked) where there is no detailed plan, as one ZIP to attach to the municipality's e-service. It holds
 * the permit model (the IFC file as it is), its drawings (viz/model-sheets: a floor plan per storey and two sections), its site plan
 * (ui/kinds/site-plan-sheet, P-480), the building as map data by the national specification Byggnad (io/exporters/building, P-1089), or
 * the reason why it is not there (as for the drawings and the site plan, P-1226), the report of
 * *Redo för bygglov* (data/permit-ready) as text, and a table of contents with every file's SHA-256, so that the board can see that the
 * drawings and the report were made from the model they came with. Nothing is sent: the card saves the file after the review before
 * sharing (ui/share/review.warn), since the model leaves the app as it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/permit-package', ['platform/storage/zip', 'platform/digest', 'ui/i18n'], (zip, digest, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    const num = (v, d = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });
    /** A file name without the characters a ZIP or the receiving system may refuse. */
    const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'modell';

    /** What the package applies for: a building permit, or where no detailed plan holds the place, also an advance notice. */
    const kindOf = (report) => (report && report.place && report.place.basis === 'ingen' ? 'notice' : 'permit');

    /**
     * The report of *Redo för bygglov* as plain text, as the card shows it: the verdict, the IDS's requirements, the schema, the
     * georeference and the place, and that it is a support and not a decision. @param {any} r data/permit-ready.run's report
     * @param {{model: string, date: string}} facts @returns {string}
     */
    function reportText(r, facts) {
      const out = [`${t('permit.title')}: ${facts.model}`, t('permitpkg.made', { date: facts.date }), '', r.ready ? t('permit.ready') : t('permit.notready', { n: r.missing }), '', t('permit.ids')];
      for (const x of r.ids || []) {
        out.push(`- ${x.name}: ${t('permit.status.' + x.status)}${x.failed ? ' ' + num(x.failed, 0) : ''}`);
        if (x.status === 'fail' && x.instructions) out.push(`  ${x.instructions}`);
        for (const e of x.status === 'fail' ? x.examples || [] : []) out.push(`  · ${e}`);
      }
      if (r.schema) out.push('', `${t('permit.schema')}: ${r.schema.errors ? t('permit.schema.errors', { n: num(r.schema.errors, 0) }) : t('permit.status.pass')}`, ...(r.schema.warnings ? [t('permit.schema.warnings', { n: num(r.schema.warnings, 0) })] : []));
      if (r.georef) {
        out.push('', `${t('permit.georef')}: ${t('kontrollera.basics.status.' + r.georef.status)}`);
        for (const f of (r.georef.faults || []).filter((x) => x.count)) out.push(`- ${t('kontrollera.basics.fault.' + f.code, { n: num(f.count, 0) })}`);
      }
      const p = r.place || {};
      out.push('', t('permit.place'), p.georeferenced === false ? t('permit.place.nogeo') : t('permit.place.' + (p.basis || 'okand'), { plan: p.plan || '' }));
      if (p.land) out.push(t('permit.place.land', { land: p.land }));
      out.push('', t('permit.support'));
      return out.join('\r\n') + '\r\n';
    }

    /**
     * The package: the files with their names in the ZIP, and the table of contents with each file's size and SHA-256 (as text for
     * a person and as JSON for a machine). What could not be made is told in both, with `why`, the reason per part; the table of
     * contents names the drawings first, as an application lacks something the law asks for without them (9 kap. 86 § PBL).
     * @param {{model: {name: string, bytes: Uint8Array}, drawings: Blob|null, sitePlan?: Blob|null, why?: {drawings?: string, sitePlan?: string}, building?: {blob?: Blob, note?: string, error?: string}|null, report: any, facts: {model: string, date: string}}} o
     * @returns {Promise<{blob: Blob, name: string, files: Array<{path: string, bytes: number, sha256: string}>, missing: Array<{part: string, why: string}>, kind: string}>}
     */
    async function build(o) {
      const base = safe(o.facts.model);
      const kind = kindOf(o.report);
      /** @type {Array<[string, Uint8Array]>} */
      const parts = [[`${t('permitpkg.folder.model')}/${safe(o.model.name.replace(/\.ifc$/i, ''))}.ifc`, o.model.bytes]];
      if (o.drawings) parts.push([`${t('permitpkg.folder.drawings')}/${t('drawing.title')} ${base}.pdf`, new Uint8Array(await o.drawings.arrayBuffer())]);
      if (o.sitePlan) parts.push([`${t('permitpkg.folder.drawings')}/${t('siteplan.title')} ${base}.pdf`, new Uint8Array(await o.sitePlan.arrayBuffer())]);
      const building = o.building || {};
      if (building.blob) parts.push([`${t('permitpkg.folder.geodata')}/${t('permitpkg.building.file', { model: base })}.geojson`, new Uint8Array(await building.blob.arrayBuffer())]);
      parts.push([`${t('permit.title')} ${base}.txt`, new TextEncoder().encode('﻿' + reportText(o.report, o.facts))]);
      const files = [];
      for (const [path, bytes] of parts) files.push({ path, bytes: bytes.length, sha256: await digest.sha256Hex(bytes) });
      const why = o.why || {};
      const missing = [o.drawings ? null : { part: 'drawings', why: why.drawings || '' }, o.sitePlan ? null : { part: 'siteplan', why: why.sitePlan || '' }, building.blob ? null : { part: 'building', why: building.error || '' }].filter((x) => x !== null);
      const reason = (text) => (text ? ' ' + t('permitpkg.why', { message: text }) : '');
      const title = t('permitpkg.title.' + kind, { model: o.facts.model });
      const lines = [title, t('permitpkg.made', { date: o.facts.date }), '', t('permitpkg.contents'), ...files.map((f) => `- ${f.path} (${num(f.bytes, 0)} B)\r\n  SHA-256 ${f.sha256}`), '', ...(o.drawings ? [] : [t('permitpkg.drawings.none') + reason(why.drawings)]), ...(kind === 'notice' ? [t('permitpkg.note.notice')] : []), t(o.drawings ? 'permitpkg.note.made' : 'permitpkg.note.made.report'), ...(o.sitePlan ? [] : [t('permitpkg.siteplan') + reason(why.sitePlan)]),
        ...(building.blob ? [t('permitpkg.building') + (building.note ? ' ' + building.note : '')] : building.error ? [t('permitpkg.building.none', { message: building.error })] : []), t('permit.support')];
      const index = { format: 'dataspatium-permit-package/1', kind, model: o.facts.model, made: o.facts.date, ready: !!(o.report && o.report.ready), files, missing };
      /** @type {Record<string, Uint8Array|string>} */
      const entries = {};
      entries[`${t('permitpkg.index')}.txt`] = '﻿' + lines.join('\r\n') + '\r\n';
      entries[`${t('permitpkg.index')}.json`] = JSON.stringify(index, null, 2) + '\n';
      for (const [path, bytes] of parts) entries[path] = bytes;
      const blob = await zip.createZip(entries);
      return { blob, name: `${title}.zip`.replace(/[\\/:*?"<>|]+/g, ' '), files, missing, kind };
    }

    return { kindOf, reportText, build };
  });
})();
