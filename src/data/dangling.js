// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The references of an IFC file to records it lacks, as a server refused them (Dataregium's 422 `dangling_reference` with `dangling`,
 * F287 a; P-310): read from the answer, and kept per dataset while the app is open, so that the person can go from one to the next in
 * STEP-kod, put each right and come back to the list (ui/share/dangling-list, ui/bearbeta/step-view). Nothing is stored or sent.
 *
 *   dangling.read(json)          -> {list: [{id, type, guid, attribute, missing, why}], count, origin: 'upload'|'merge'} or null
 *   dangling.keep(datasetId, x)  dangling.of(datasetId)  dangling.clear(datasetId)
 *   dangling.standsIn(line, x)   -> whether the record's line still refers to what is missing
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/dangling', [], () => {
    /** The most references read from an answer: what Dataregium names at most. */
    const MAX = 1000;
    /** @type {Map<string, any>} */
    const kept = new Map();
    const text = (v) => (v === null || v === undefined ? '' : String(v));
    const whole = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);
    /** Where the record missed is, as far as the server knows: in the version built on, only in the latest, or in neither. */
    function whyOf(x) {
      if (x.in_base === true) return x.in_latest === false ? 'gone' : 'base';
      if (x.in_latest === true) return 'latest';
      return x.in_base === false || x.in_latest === false ? 'none' : '';
    }
    /** @param {any} data the refusal's body */
    function read(data) {
      if (!data || !Array.isArray(data.dangling)) return null;
      const list = data.dangling.slice(0, MAX).filter((x) => x && typeof x === 'object').map((x) => ({ id: whole(x.step_id), type: text(x.entity), guid: text(x.guid), attribute: text(x.attribute), missing: whole(x.missing), why: whyOf(x) }))
        .filter((x) => x.id && x.missing);
      return list.length ? { list, count: Math.max(data.dangling.length, whole(data.dangling_count)), origin: data.origin === 'merge' ? 'merge' : 'upload' } : null;
    }
    /** Whether the record's line still has the reference; a line that is not there has none. Strings are no references. */
    function standsIn(line, x) {
      const at = text(line).indexOf('=');
      return new RegExp('#' + x.missing + '(?!\\d)').test(text(line).slice(at + 1).replace(/'[^']*'/g, "''"));
    }
    return { MAX, read, standsIn, keep: (id, found) => { if (id && found) kept.set(String(id), found); }, of: (id) => kept.get(String(id)) || null, clear: (id) => { kept.delete(String(id)); } };
  });
})();
