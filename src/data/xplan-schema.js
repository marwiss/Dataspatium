// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German plan's file against the schema files the person has (P-2825): the XSD files of XPlanGML and of what they import (GML and more),
 * as files, a folder or a ZIP. None of them is in the app, and none is fetched: an address in them is looked for among the files chosen
 * (xmlschema in Python, python/dataspatium.py `_xsd_check`). What was missing or could not be read is told, and then the answer is only
 * partly tried; even a whole one says only that the file is built as the schemas say, never that the plan is valid. The files are held in
 * memory until the page is closed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-schema', ['data/xplan-ops', 'io/importers/xplan-archive'], (ops, archive) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** At most this many schema files, and this much in all. XPlanGML with GML and ISO 19139 is about 200 files of 5 MB. */
    const LIMITS = { files: 1500, bytes: 60 * 1048576 };
    /** @typedef {{path: string, bytes: Uint8Array}} Xsd */
    /** The schema files last chosen. @type {{list: Xsd[], name: string}|null} */
    let kept = null;

    /** The schema files among those chosen: .xsd files with their place in the folder, and those of each ZIP. @param {File[]} files @returns {Promise<Xsd[]>} */
    async function filesOf(files) {
      const out = new Map(); let size = 0; const large = () => new Error(t('xplan.schema.err.large', { n: LIMITS.files, max: LIMITS.bytes / 1048576 }));
      const put = (/** @type {string} */ path, /** @type {Uint8Array} */ bytes) => { const at = archive.placeOf(path); if (!at || out.has(at)) return; size += bytes.length; if (out.size >= LIMITS.files || size > LIMITS.bytes) throw large(); out.set(at, bytes); };
      for (const f of files) {
        if (/\.zip$/i.test(f.name)) {
          let n = 0; let told = 0; const got = await D.require('platform/storage/zip').readZip(f, { filter: (/** @type {any} */ e) => { if (!/\.xsd$/i.test(e.name) || /(^|\/)(__MACOSX\/|\._)/.test(e.name)) return false; n++; told += Number(e.originalSize) || 0; if (n > LIMITS.files || told > LIMITS.bytes) throw large(); return true; } });
          for (const [path, bytes] of Object.entries(got)) put(path, bytes);
        } else if (/\.xsd$/i.test(f.name)) { if (f.size > LIMITS.bytes) throw large(); put(/** @type {any} */ (f).webkitRelativePath || f.name, new Uint8Array(await f.arrayBuffer())); }
      }
      if (!out.size) throw new Error(t('xplan.schema.err.none')); return Array.from(out, ([path, bytes]) => ({ path, bytes }));
    }

    /**
     * Try a plan's file as it is now. @param {string} id @param {Xsd[]} files @param {{limit?: number}} [o]
     * @returns {Promise<{status: 'fail'|'follows'|'partly'|'untried', namespace: string, main: string[], used: number, missing: Array<{address: string, namespace: string}>, bad: string[], open: string[], findings: Array<{id: string, cls: string, path: string, reason: string}>, more: boolean}>}
     *   fail: something differs from the schemas; follows: nothing does, and all was tried; partly: nothing does in what could be tried; untried: no file describes the plan's version
     */
    async function run(id, files, o = {}) {
      const file = await ops.fileOf(id); const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const got = await bridge.runXsd(file.bytes.slice(), files, o.limit || 500); const { whole, ...rest } = got;
      return Object.assign({ status: !got.main.length ? 'untried' : got.findings.length ? 'fail' : whole ? 'follows' : 'partly' }, rest);
    }
    /** The answer in a sentence. @param {any} r */
    const said = (r) => (r.status === 'untried' ? t('xplan.schema.untried', { ns: r.namespace }) : r.status === 'fail' ? t('xplan.schema.fail' + (r.more ? '.more' : ''), { n: r.findings.length }) : t('xplan.schema.' + r.status, { n: r.used }));
    /** Why it is only partly tried, in sentences. @param {any} r @returns {string[]} */
    const gaps = (r) => (r.status === 'untried' ? [] : [r.missing.length ? t('xplan.schema.missing', { n: r.missing.length }) : '', r.bad.length ? t('xplan.schema.bad', { n: r.bad.length }) : '', r.open.length && !r.missing.length ? t('xplan.schema.open') : ''].filter(Boolean));
    return { LIMITS, filesOf, run, said, gaps, keep: (/** @type {Xsd[]} */ list, /** @type {string} */ name) => { kept = { list, name }; }, kept: () => kept, forget: () => { kept = null; } };
  });
})();
