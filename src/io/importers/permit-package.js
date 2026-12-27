// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for an application's package (PLAN 28.8, L4; data/permit-package, `dataspatium-permit-package/1`) as the building committee
 * receives it: the ZIP is known by its table of contents (a JSON file at the top with the format), every file listed there is checked
 * against its size and SHA-256, and the permit model becomes a model dataset with the package's facts and the checks in its source
 * (`source.permit`), and the drawings and the report kept beside it as attachments (kind `bilaga`). A file that does not match, is
 * missing or is not listed is told, not refused: the committee sees it in Kontrollera's card *Granska lovmodellen*
 * (ui/kinds/permit-review-card). Nothing is sent anywhere.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/permit-package', ['platform/storage/zip', 'platform/digest', 'data/model', 'io/importers/model', 'data/permit-tried'], (zip, digest, model, modelImp, tried) => {
    const FORMAT = 'dataspatium-permit-package/1';
    /** The size of a table of contents that is read at all. */
    const MAX_INDEX = 1048576;
    const isZip = (file) => /\.zip$/i.test(String((file && file.name) || ''));

    /** The table of contents among a ZIP's entries: a JSON file at the top whose format is the package's. */
    function indexOf(entries) {
      for (const [name, bytes] of Object.entries(entries)) {
        if (name.includes('/') || !/\.json$/i.test(name) || !bytes || bytes.length > MAX_INDEX) continue;
        try {
          const index = JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, ''));
          if (index && index.format === FORMAT && Array.isArray(index.files)) return { name, index };
        } catch (_err) { /* another JSON file */ }
      }
      return null;
    }
    /** True when a ZIP is an application's package. @param {File} file */
    async function sniff(file) {
      if (!isZip(file)) return false;
      try { return !!indexOf(await zip.readZip(await file.arrayBuffer())); } catch (_err) { return false; }
    }
    /**
     * The package read and checked: each listed file's size and SHA-256 against the table of contents, the files not listed, and
     * the model (the first listed .ifc file).
     * @param {File} file
     */
    async function read(file) {
      const entries = await zip.readZip(await file.arrayBuffer());
      const found = indexOf(entries);
      if (!found) throw new Error(D.t('permitpkg.err.notpackage'));
      const { index } = found;
      const checks = []; const sums = new Map();
      const sumOf = async (path, bytes) => { if (!sums.has(path)) sums.set(path, await digest.sha256Hex(bytes)); return sums.get(path); };
      for (const f of index.files.map((x) => x || {})) {
        const path = String(f.path || '');
        const bytes = Object.prototype.hasOwnProperty.call(entries, path) ? entries[path] : null;
        if (!bytes) { checks.push({ path, bytes: Number(f.bytes) || 0, sha256: String(f.sha256 || ''), ok: false, missing: true }); continue; }
        const actual = await sumOf(path, bytes);
        checks.push({ path, bytes: bytes.length, sha256: actual, ok: actual === String(f.sha256 || '').toLowerCase() && bytes.length === Number(f.bytes), missing: false });
      }
      const listed = new Set(checks.map((c) => c.path));
      const extra = Object.keys(entries).filter((n) => !n.endsWith('/') && !listed.has(n) && n !== found.name && !(!n.includes('/') && /\.txt$/i.test(n) && n.replace(/\.txt$/i, '') === found.name.replace(/\.json$/i, '')));
      const modelPath = checks.find((c) => /\.ifc$/i.test(c.path) && !c.missing);
      return { index, indexName: found.name, entries, checks, extra, ok: checks.length > 0 && checks.every((c) => c.ok) && !extra.length,
        model: modelPath ? { path: modelPath.path, name: modelPath.path.split('/').pop() || 'modell.ifc', bytes: entries[modelPath.path] } : null };
    }
    /** The parts a package says it could not make (P-1226), of those the app knows. */
    const PARTS = ['drawings', 'siteplan', 'building'];
    /** The package's facts as kept with the dataset. */
    function factsOf(r, file) {
      return { format: FORMAT, kind: r.index.kind === 'notice' ? 'notice' : 'permit', model: String(r.index.model || ''), made: String(r.index.made || ''), ready: r.index.ready === true,
        received: new Date().toISOString(), file: String(file.name || ''), ok: r.ok, files: r.checks, extra: r.extra,
        missing: (Array.isArray(r.index.missing) ? r.index.missing : []).filter((m) => m && PARTS.includes(m.part)).map((m) => ({ part: m.part, why: String(m.why || '').slice(0, 300) })) };
    }
    /** Preview for Inhämta: the model's facts and counts per type, with the package's checks. */
    async function preview(file) {
      const r = await read(file);
      if (!r.model) throw new Error(D.t('permitpkg.err.nomodel'));
      const p = await modelImp.preview(new File([r.model.bytes], r.model.name));
      return Object.assign(p, { permit: factsOf(r, file) });
    }
    /** The package → a model dataset with the checks in its source and the other files as attachments. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const r = await read(file);
      if (!r.model) throw new Error(D.t('permitpkg.err.nomodel'));
      const attachments = r.checks.filter((c) => !c.missing && c.path !== r.model.path).map((c) => ({ name: c.path, bytes: r.entries[c.path], type: /\.pdf$/i.test(c.path) ? 'application/pdf' : /\.txt$/i.test(c.path) ? 'text/plain' : 'application/octet-stream' }));
      const permit = factsOf(r, file);
      const made = await model.createIfcDataset({ name: name || permit.model || r.model.name.replace(/\.ifc$/i, ''), fileName: r.model.name, bytes: r.model.bytes, attachments,
        source: { kind: 'file', fileName: file.name, size: file.size, format: 'permit-package', permit },
        onProgress: (share) => { if (progress) progress({ step: 'read', file: file.name, share }); } });
      await tried.note(made.id, permit, 'files');
      return made;
    }
    return { id: 'permitpackage', kind: 'model', detect: () => false, FORMAT, sniff, read, preview, importFile };
  });
})();
