// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The arguments of a check or an analysis run by a command (F819 a), read alike by all that run them (data/check-runs,
 * data/analysis-runs), and what one of them could not try. Apart from data/check-answer, which comes with the commands.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-args', ['data/datasets'], (datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The arguments given, by the names the module has for them, each times its factor. @param {any} args @param {Record<string, string|[string, number]>} names */
    function given(args, names) {
      const out = /** @type {Record<string, any>} */ ({});
      for (const [from, to] of Object.entries(names)) if (args[from] !== undefined && args[from] !== null) out[Array.isArray(to) ? to[0] : to] = Array.isArray(to) ? args[from] * to[1] : args[from];
      return out;
    }
    /** One of a list by its name or one of the other keys, refused in words when none or several are. @param {any[]} list @param {string} ref @param {string[]} keys @param {string} what */
    function one(list, ref, keys, what) {
      const hits = list.filter((x) => keys.some((k) => String(x[k] || '') === ref)); const loose = hits.length ? hits : list.filter((x) => String(x.name || '').toLowerCase() === ref.trim().toLowerCase());
      if (loose.length !== 1) throw new Error(t(loose.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('commands.what.' + what), ref }));
      return loose[0];
    }
    /** Another dataset by id or name. @param {string} ref @param {(d: any) => boolean} fits */
    const other = async (ref, fits) => one((await datasets.list()).filter((/** @type {any} */ d) => !d.trashed && fits(d)), ref, ['id', 'name'], 'dataset');

    /** A thing not tried. @param {string} why @param {string} reason @param {string[]} [checks] */
    const left = (why, reason, checks = []) => ({ why, reason, checks });
    return { given, one, other, left };
  });
})();
