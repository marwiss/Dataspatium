// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether there is a newer version of a library of types (P-3048, B-423.1, F331): asked at the address the library's own file gives
 * (IfcLibraryInformation.Location), only when the person presses the button or runs `check_library_version`, and after consent for that host.
 * A Dataregium server gives the version its publisher last opened at https://<server>/open/latest/<uuid>, 404 when none is open, and the
 * file's SHA-256 as ETag. The answer is reckoned from the files: the same sum is the same file, another GlobalId another library, and
 * otherwise what the two files say of themselves stands side by side, which is their own claim and is not checked. `take` puts the file
 * looked at in the library's place, as a step that undo takes back, with the one before kept as a version; no model that has taken types is
 * changed by it (that is *Uppdatera* in the panel Typer, data/type-library stale).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/library-version', ['data/datasets', 'data/model', 'data/type-library', 'platform/digest'], (datasets, model, typeLibrary, digest) => {
    const t = (/** @type {string} */ key, /** @type {any} */ params) => D.t(key, params);
    /** What `ifc_edited` calls a version taken from the library's address. */
    const APP = 'address';
    /** Dataregium's address of the version opened last, whose ETag is the file's SHA-256. */
    const LATEST = /\/open\/latest\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    /** @typedef {{name: string|null, version: string|null, date: string|null, publisher: string|null, license: {id: string|null, name: string|null, location: string|null}|null}} Said */
    /** @typedef {{id: string, name: string, address: string, host: string, state: 'same'|'different'|'other_library'|'none', here: Said, there: Said|null, same_version: boolean, older: boolean, license_changed: boolean, own_changes: number, sum: string, bytes: Uint8Array|null}} Looked */
    /** @param {any} row @returns {Said} */
    const said = (row) => ({ name: row.name, version: row.version, date: row.date, publisher: row.publisher, license: row.license || null });
    const sameLicense = (/** @type {any} */ a, /** @type {any} */ b) => ['id', 'name', 'location'].every((k) => String((a && a[k]) || '') === String((b && b[k]) || ''));

    /** The address a library's file gives for itself, or null: none, several, or one that others cannot open. @param {string} id @returns {Promise<string|null>} */
    async function addressOf(id) {
      if (typeLibrary.isRemote(id)) return null;
      const rows = await typeLibrary.factsOf(id); const at = rows.length === 1 ? String(rows[0].location || '') : '';
      return typeLibrary.ADDRESS.test(at) ? at : null;
    }
    /** The person's own changes to the library since its file was last taken from the address. @param {string} id */
    async function ownChanges(id) {
      const log = await datasets.log(id); const last = log.map((/** @type {any} */ e) => !!(e.details && e.details.op === 'ifc_edited' && e.details.params && e.details.params.app === APP)).lastIndexOf(true);
      return (await D.require('data/ifc-ops').stepsSinceFetch(id, log.slice(last + 1))).descriptions.length;
    }

    /**
     * Asks the address. Changes nothing. @param {string} id the library's dataset
     * @param {{signal?: AbortSignal, view?: object, fetch?: any}} [options] view: where a yes for once holds (platform/consent)
     * @returns {Promise<Looked>}
     */
    async function look(id, options = {}) {
      const meta = await datasets.get(id); const address = await addressOf(id);
      if (!address) throw new Error(t('library.version.err.address', { name: meta.name }));
      const links = await D.ensure(['import'], () => D.require('io/link-import')); const link = links.target(address);
      const own = await model.original(id); const [row] = await typeLibrary.factsOf(id); const sum = await digest.sha256Hex(own.bytes);
      const out = /** @type {Looked} */ ({ id, name: String(meta.name), address, host: link.host, state: 'same', here: said(row), there: null, same_version: false, older: false, license_changed: false, own_changes: await ownChanges(id), sum, bytes: null });
      let promised = '';
      // The server tells the sum before the file: the same file is not fetched again.
      const until = (/** @type {Response} */ res) => { const m = LATEST.test(new URL(link.url).pathname) ? /^"([0-9a-f]{64})"$/i.exec(res.headers.get('etag') || '') : null; promised = m ? m[1].toLowerCase() : ''; return promised === sum; };
      let file;
      try { file = await links.get(link, { signal: options.signal, view: options.view, fetch: options.fetch, until }); } catch (err) {
        const status = err && /** @type {any} */ (err).status; if (status === 404 || status === 410) return Object.assign(out, { state: 'none' }); throw err;
      }
      if (!file) return out;
      const bytes = new Uint8Array(await file.arrayBuffer()); const theirs = await digest.sha256Hex(bytes);
      if (promised && promised !== theirs) throw new Error(t('library.version.err.sum', { host: link.host }));
      if (theirs === sum) return out;
      const got = await D.require('data/ifc-step').types(bytes).catch((/** @type {any} */ err) => { D.log('library-version', err); return null; });
      const rows = (got && got.types && got.types.length && got.libraries) || [];
      if (!rows.length) throw new Error(t('library.version.err.file', { host: link.host }));
      const there = rows.find((/** @type {any} */ x) => x.global_id === row.global_id) || rows[0];
      out.there = said(there);
      if (there.global_id !== row.global_id) return Object.assign(out, { state: 'other_library' });
      const day = (/** @type {any} */ x) => (/^\d{4}-\d\d-\d\d$/.test(String(x.date || '')) ? String(x.date) : '');
      return Object.assign(out, { state: 'different', same_version: !!row.version && row.version === there.version, older: !!day(row) && !!day(there) && day(there) < day(row), license_changed: !sameLicense(row.license, there.license), bytes });
    }

    /**
     * Puts the file looked at in the library's place: the one before is kept as a version, and undo takes the step back.
     * @param {Looked} got @returns {Promise<void>}
     */
    async function take(got) {
      if (got.state !== 'different' || !got.bytes) throw new Error(t('library.facts.same'));
      const own = await model.original(got.id);
      if (!own || await digest.sha256Hex(own.bytes) !== got.sum) throw new Error(t('library.version.err.changed', { name: got.name }));
      const version = (got.there && got.there.version) || '–';
      await D.ensure(['recipes']); await datasets.snapshot(got.id, t('library.version.saved', { version, host: got.host }));
      D.require('data/ifc-ops').hold(got.id, got.bytes, own.name);
      await D.require('data/recipes').apply(got.id, 'ifc_edited', { app: APP, saves: 0 }, { logAction: 'refresh', description: t('library.version.step', { version, host: got.host }) });
      await datasets.save(got.id);
    }

    return { addressOf, look, take };
  });
})();
