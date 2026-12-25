// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What it costs to rewrite an IFC file in a later schema (the core's migrate_schema in Python), said before it is begun (P-2684): about
 * how long it takes, by the file's instances, and that the file probably has no room in Python's memory. The figures are measured with
 * tests/perf-work.js (`[perf-large=upgrade-<n>]`) on GitHub's machines, on walls of 63 bytes an instance, and stand in COST alone, so
 * that a faster way in the core (P-2683) changes them there. A larger file rewritten on this computer tells its own speed, which is
 * kept for this version of the app and goes before the measured one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/upgrade-cost', ['ui/i18n', 'data/model-size'], (i18n, sizes) => {
    /**
     * By browser: milliseconds for an instance of IFC4 (to IFC4X3) and of an older file (`old`), seconds for the start, and the most instances
     * for Python's 4 GB. Measured on 2026-12-25 with the core 1.135.0 at 10, 41 and 104 MB. From IFC2X3 to IFC4: Edge 0.16, 0.15 and 0.12 ms,
     * Firefox 0.11, 0.14 and 0.10 ms. From IFC4 to IFC4X3 (P-2717): Edge 0.11, 0.09 and 0.07 ms, Firefox 0.06, 0.05 and 0.04 ms. The memory
     * grows by 0.9 kB an instance, and 5.2 million were too many.
     */
    const COST = {
      chromium: { each: 0.11, old: 0.16, start: 10, most: 4e6 },
      firefox: { each: 0.06, old: 0.14, start: 10, most: 4e6 },
    };
    const KEY = 'dataspatium.upgrade.speed';
    /** The fewest instances that tell a speed, and how many times larger a file it is taken for. */
    const TELLS = { from: 50000, times: 10 };
    /** Whether a file is older than IFC4, or not known to be IFC4: the longer time is said then. @param {string} [from] its schema */
    const isOld = (from) => !/^IFC4/i.test(String(from || ''));
    const keyFor = (/** @type {string|undefined} */ from) => KEY + (isOld(from) ? '' : '.ifc4');
    /** The speed of the last larger file from a schema on this computer, null before one or with another version of the app. @param {string} [from] @returns {{version: string, instances: number, each: number}|null} */
    function known(from) {
      try { const x = JSON.parse(localStorage.getItem(keyFor(from)) || 'null'); return x && x.version === D.version && x.instances > 0 && x.each > 0 ? x : null; } catch (_err) { return null; }
    }
    /** What a rewriting took, without the start. @param {number} instances @param {number} ms @param {string} [from] the file's schema */
    function learn(instances, ms, from) {
      if (!(instances >= TELLS.from && ms > 0)) return;
      try { localStorage.setItem(keyFor(from), JSON.stringify({ version: D.version, instances, each: ms / instances })); } catch (_err) { /* not kept: private mode */ }
    }
    /**
     * @param {number} instances the file's instances @param {string} [from] its schema @param {{firefox?: boolean}} [here] the browser, for the tests
     * @returns {{seconds: number, full: boolean}} full: probably more than Python's memory holds
     */
    function expected(instances, from, here = { firefox: !!(D.capabilities && D.capabilities.isFirefox) }) {
      const c = here.firefox ? COST.firefox : COST.chromium;
      const own = known(from); const each = own && instances <= own.instances * TELLS.times ? own.each : isOld(from) ? c.old : c.each;
      return { seconds: c.start + (instances * each) / 1000, full: instances > c.most };
    }
    /** A time to wait in words, no more exact than it is known. @param {number} seconds */
    function time(seconds) {
      if (seconds < 50) return D.t('upgrade.time.short');
      const minutes = Math.round(seconds / 60); const near = minutes < 10 ? minutes : Math.round(minutes / 5) * 5;
      if (near < 90) return D.t('upgrade.time.minutes', { n: near });
      return D.t('upgrade.time.hours', { n: i18n.formatNumber(Math.round(near / 30) / 2) });
    }
    /**
     * What is said before the rewriting, the warnings after the time; empty when the file's instances are not known.
     * @param {number|undefined} instances @param {number} [bytes] the IFC file @param {string} [from] its schema @param {{firefox?: boolean}} [here]
     * @returns {Array<{kind: 'info'|'warn', text: string}>}
     */
    function words(instances, bytes = 0, from, here) {
      const max = sizes.LIMITS.python;
      if (bytes > max) return [{ kind: 'warn', text: D.t('upgrade.large', { size: i18n.formatBytes(bytes), max: i18n.formatBytes(max) }) }];
      if (!instances) return [];
      const e = expected(instances, from, here);
      const out = [{ kind: /** @type {'info'|'warn'} */ ('info'), text: D.t('upgrade.time', { n: i18n.formatNumber(instances), time: time(e.seconds) }) }];
      if (e.full) out.push({ kind: 'warn', text: D.t('upgrade.full') });
      return out;
    }
    /**
     * How far a rewriting has come, for the bar that shows it: `tell` takes {done, total} from Python, `bar` gives an element that follows,
     * drawn anew where the form is. Without a word from Python, and while the file is written at the end, the bar only moves.
     * @returns {{tell: (info: {done: number, total: number}) => void, bar: (label: string) => HTMLElement}}
     */
    function follow() {
      let at = /** @type {{done: number, total: number}|null} */ (null); let show = () => {};
      return {
        tell(info) { at = info; show(); },
        bar(label) {
          const { h } = D.require('ui/base'); const bar = h('dm-progress', { indeterminate: true, label }); const line = h('p', { class: 'dm-help dm-small', 'data-upgrade-progress': '', text: label });
          show = () => {
            if (!at) return; const share = Math.min(100, Math.floor((at.done / at.total) * 100)); const last = at.done >= at.total;
            bar.toggleAttribute('indeterminate', last); bar.setAttribute('value', String(share)); line.textContent = last ? D.t('upgrade.writing') : D.t('upgrade.share', { what: label, n: share });
          };
          show();
          return h('div', { class: 'dm-stack-xs' }, bar, line);
        },
      };
    }
    return { KEY, COST, learn, expected, time, words, follow };
  });
})();
