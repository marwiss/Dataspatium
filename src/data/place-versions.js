// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The saved versions of a dataset that lies in a folder on the computer (P-391): each is a file of its own beside the dataset's,
 * `<name>__<id>.version-<n>.dataspatium.sqlite`, and `<name>__<id>.versions.json` says what each is called, when it was saved and
 * what it holds. The files are what counts: a version whose line in the list is missing (another program, a write that was cut
 * off) is still found and gets its number for a name. An app that does not know them leaves them alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/place-versions', ['platform/storage/places'], (places) => {
    const stem = (placeFile) => String(placeFile).slice(0, -places.SUFFIX.length);
    /** @param {string} placeFile the dataset's file @param {number} n */
    const fileFor = (placeFile, n) => `${stem(placeFile)}.version-${n}${places.SUFFIX}`;
    const listFile = (placeFile) => `${stem(placeFile)}.versions.json`;

    /** The list as it is written, by number; null when there is none or it cannot be read. */
    async function written(placeId, placeFile, names) {
      if (!names.has(listFile(placeFile))) return null;
      try {
        const o = JSON.parse(new TextDecoder().decode(await places.read(placeId, listFile(placeFile))));
        return new Map((Array.isArray(o.versions) ? o.versions : []).filter((v) => v && Number.isInteger(v.n)).map((v) => [v.n, v]));
      } catch (err) { D.log('places', 'the list of versions is not readable', err); return null; }
    }
    /**
     * The versions in the folder, by number: `{n, label, ts, byteSize, rowCount, columnCount, facts, file}`.
     * One the list does not name keeps what is `known` of it here. @param {string} placeId @param {string} placeFile
     * @param {any[]} [known] @returns {Promise<any[]>}
     */
    async function list(placeId, placeFile, known = []) {
      const files = await places.list(placeId);
      const lines = await written(placeId, placeFile, new Set(files.map((f) => f.name)));
      const start = `${stem(placeFile)}.version-`;
      const out = [];
      for (const f of files) {
        if (!f.name.startsWith(start) || !f.name.endsWith(places.SUFFIX)) continue;
        const number = f.name.slice(start.length, -places.SUFFIX.length);
        if (!/^[1-9]\d{0,8}$/.test(number)) continue;
        const n = Number(number);
        const v = (lines && lines.get(n)) || known.find((x) => x.file === f.name) || {};
        out.push({
          n, label: String(v.label || D.t('datasets.version.n', { n })), ts: String(v.ts || new Date(f.modified || 0).toISOString()), byteSize: f.size,
          rowCount: v.rowCount, columnCount: v.columnCount, facts: v.facts && typeof v.facts === 'object' ? v.facts : undefined, file: f.name,
          ...(v.cde && typeof v.cde === 'object' ? { cde: v.cde } : {}),
          ...(v.other && typeof v.other === 'object' ? { other: v.other } : {}),
        });
      }
      return out.sort((a, b) => a.n - b.n);
    }
    /**
     * Write the list from what lies in the folder and what is known of it here. It only names the files, so a list that could not
     * be written never fails what was done with them. @param {string} placeId @param {string} placeFile @param {any[]} known
     */
    async function writeList(placeId, placeFile, known) {
      try {
        const mine = new Map(known.filter((v) => v.file).map((v) => [v.n, v]));
        const all = (await list(placeId, placeFile)).map((v) => Object.assign({}, v, mine.get(v.n) || {}));
        await places.write(placeId, listFile(placeFile), new TextEncoder().encode(JSON.stringify({ app: 'Dataspatium', versions: all }, null, 1)));
      } catch (err) { D.log('places', 'the list of versions was not written', err); }
    }
    /**
     * Move the versions' files and their list into the folder's trash with the dataset, or back; one that cannot be moved stays
     * where it is. @param {any} record @param {'trash'|'back'|'purge'} how purge: into the trash and out of it for good
     */
    async function follow(record, how) {
      const files = (record.versions || []).map((v) => v.file).filter(Boolean);
      if (!files.length) return;
      for (const name of files.concat([listFile(record.placeFile)])) {
        try {
          if (how !== 'purge' || !record.trashed) await places.trash(record.place, name, how === 'back');
          if (how === 'purge') await places.purge(record.place, name);
        } catch (err) { D.log('places', 'a version\'s file stayed', name, err); }
      }
    }
    return { fileFor, listFile, list, writeList, follow };
  });
})();
