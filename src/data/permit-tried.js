// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What this app has itself tried of an application's package, on this computer: that its files matched the table of contents, and the
 * committee's decision saved here. The dataset's file says so too (`source.permit`), but a file from somebody else says what its maker
 * wrote, so what was tried is kept beside the datasets, in this browser, by a checksum of what was said. It holds for the dataset it was
 * said in while no bytes from outside have come in its place, and else only while the model is the one the package's list names.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/permit-tried', ['platform/storage/idb', 'platform/digest'], (idb, digest) => {
    const KEY = 'permit.tried';
    /** Statements remembered, the latest first to stay. */
    const MOST = 5000;
    const said = (/** @type {any} */ source) => (source && source.permit && source.permit.format ? source.permit : null);
    /** The same text for the same content, whatever the order of its keys. @param {any} v @returns {string} */
    const steady = (v) => (Array.isArray(v) ? `[${v.map(steady).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + steady(v[k])).join(',')}}` : JSON.stringify(v === undefined ? null : v));
    const sum = (/** @type {any} */ v) => digest.sha256Hex(new TextEncoder().encode(steady(v)));
    /** The checksums of what a package's facts say: the checks, and the decision on them ('' without one). @param {any} permit */
    async function marksOf(permit) {
      const checks = Object.assign({}, permit); delete checks.decision; delete checks.time;
      const files = await sum(checks);
      return { files, decision: permit.decision ? await sum({ files, decision: permit.decision }) : '' };
    }
    /** What is kept: `known`, the checksums said here with their times, and `here`, for each dataset the parts it had of them here; `begun` when what was here before has been read. @param {(now: any) => void} work */
    const change = (work) => idb.changeSetting(KEY, null, (/** @type {any} */ was) => {
      const now = { begun: !!(was && was.begun), known: Object.assign({}, was && was.known), here: Object.assign({}, was && was.here) }; work(now);
      const all = Object.entries(now.known); if (all.length > MOST) now.known = Object.fromEntries(all.sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, MOST));
      return now;
    });
    let first = /** @type {Promise<any>|null} */ (null);
    /**
     * What lies here from before this was kept is taken for tried here, but for what its log says was received. It is read the first time it
     * is asked for; what has come in from outside since stands in `here` already, without a part.
     */
    const ready = () => first || (first = begin().catch((err) => { first = null; throw err; }));
    async function begin() {
      const was = await idb.getSetting(KEY, null); if (was && was.begun) return;
      const datasets = D.require('data/datasets'); const found = /** @type {Array<{id: string, marks: {files: string, decision: string}}>} */ ([]);
      for (const d of (await idb.listDatasets()).filter((/** @type {any} */ x) => said(x.source) && !(was && was.here[x.id]))) {
        try { if (!(await datasets.log(d.id)).some((/** @type {any} */ e) => e.action === 'received')) found.push({ id: d.id, marks: await marksOf(d.source.permit) }); } catch (err) { D.log('permit-tried', err); }
      }
      await change((now) => {
        now.begun = true;
        for (const { id, marks } of found) if (!now.here[id]) { now.here[id] = { files: true, decision: true }; for (const m of [marks.files, marks.decision]) if (m) now.known[m] = new Date().toISOString(); }
      });
    }
    /** The app has tried this here: the package's files as it came in, or the decision as it was saved. @param {string} id @param {any} permit @param {'files'|'decision'} part */
    async function note(id, permit, part) {
      const marks = await marksOf(permit);
      await change((now) => { now.known[marks[part]] = new Date().toISOString(); now.here[id] = Object.assign({}, now.here[id], { [part]: true }); });
    }
    /** Bytes from outside stand under this id now. @param {string} id @param {any} source what they say they come from */
    async function outside(id, source) { if (said(source)) await change((now) => { now.here[id] = {}; }); }
    /** What of a dataset's facts was tried here. @param {any} ds @returns {Promise<{files: boolean, decision: boolean}>} */
    async function of(ds) {
      const permit = said(ds && ds.source); if (!permit) return { files: false, decision: false };
      await ready();
      const marks = await marksOf(permit); const now = await idb.getSetting(KEY, null); const own = now.here[ds.id] || {};
      const files = !!now.known[marks.files]; const decision = !!(marks.decision && now.known[marks.decision]);
      const same = (files && !own.files) || (decision && !own.decision) ? await listed(ds.id, permit) : false;
      return { files: files && (!!own.files || same), decision: decision && (!!own.decision || same) };
    }
    /** Whether the model is, byte for byte, the one in the package's list. @param {string} id @param {any} permit */
    async function listed(id, permit) {
      const file = (permit.files || []).find((/** @type {any} */ f) => /\.ifc$/i.test(f.path) && !f.missing); if (!file) return false;
      try { const got = await (await D.ensure(['model'], () => D.require('data/model'))).original(id); return !!(got && got.bytes) && (await digest.sha256Hex(got.bytes)) === file.sha256; } catch (err) { D.log('permit-tried', err); return false; }
    }
    return { note, outside, of, marksOf };
  });
})();
