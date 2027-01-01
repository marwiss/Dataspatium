// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How large an IFC model the browser holds (P-1094): a model that cannot be read is refused before it is read, with what the person can
 * do about it, and an engine that runs out of memory says the same. Measured on 2026-12-24 with tests/perf-large.js in Edge on a computer
 * with 16 GB: 700 MB was read, drawn and kept; 990 MB was not, since the dataset's file is 2.55 times the model's and no file over 2 GB
 * can be handed between the page and its workers. Python, which can have
 * 4.3 GB, was given the IFC file alone (P-2040, P-2087): changes of 400 MB took 3.7 to 4.05 GB with 66 bytes an instance and 4.2 GB with 53,
 * and 500 MB was too much. That is 6.2 bytes for each of the file's and 166 for each instance, so a file of 45 bytes an instance is held to
 * about 380 MB: hence 350. The model tools (IDS, schema, elements, measures) are
 * held to the same: they took 2.2 GB at 350 MB, 2.4 GB with 53 bytes an instance, and 2.9 GB at 400 MB; the schema check of 350 MB took 14
 * minutes (P-2142, P-2168). Its jobs with two models or a file from outside are not measured above 300 MB.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-size', ['ui/i18n'], (i18n) => {
    /** The most bytes of an IFC file that are read, that Python is given of a model of the workspace, as its IFC file alone, and that it is given in its other jobs. */
    const LIMITS = { read: 750e6, change: 350e6, python: 300e6 };
    /** What an engine or the browser says when the memory is out or a file is larger than it takes. */
    const FULL = /string or blob too big|out of memory|exceeds the supported range|allocation failed|allocation size overflow|memory access out of bounds|cannot enlarge memory|invalid (typed )?array (buffer )?length|MemoryError|Unable to open file for reading/i;
    /** What the app's Python says of a file with the same STEP id on two rows, which IfcOpenShell refuses as it does one too large. */
    const TWICE = /The STEP id #(\d+) stands on more than one row/;
    /** What IfcOpenShell says of a file in an edition of IFC that it has not. */
    const UNKNOWN = /Unsupported schema: (\S+)/;
    const size = (/** @type {number} */ n) => i18n.formatBytes(n);

    /** The mark of a job too large for Python here, which the model's server may do (ui/share/server-run). @param {Error} err */
    const large = (err) => Object.assign(err, { code: 'model.large' });
    /** The gigabytes of memory the browser needs while a model is read. @param {number} bytes */
    const needs = (bytes) => 1.7 + (bytes / 1e9) * 15;
    /** A model too large to be read is refused. @param {number} bytes the IFC file, unpacked */
    function read(bytes) {
      if (Number(bytes) > LIMITS.read) throw new Error(D.t('model.err.large', { size: size(bytes), max: size(LIMITS.read) }));
    }
    /** A model too large for Python is refused before Python starts. @param {number} bytes the IFC file @param {number} [most] @param {number} [beside] the files it takes from, opened with it */
    function python(bytes, most = LIMITS.python, beside = 0) {
      if (Number(bytes) > most) throw large(new Error(D.t('model.err.large.python', { size: size(bytes), max: size(most) })));
      if (Number(bytes) + beside > most) throw large(new Error(D.t('model.err.large.beside', { size: size(bytes), beside: size(beside), max: size(most) })));
    }
    /**
     * The error to show: an engine's own words for a memory that is out become words the person can act on, any other stays.
     * @param {any} err @param {number} [bytes] the IFC file
     */
    function told(err, bytes) {
      const said = String((err && err.message) || err);
      const twice = TWICE.exec(said);
      if (twice) return Object.assign(new Error(D.t('model.err.twice', { id: '#' + twice[1] })), { cause: err });
      const unknown = UNKNOWN.exec(said);
      if (unknown) return Object.assign(new Error(D.t('model.err.schema', { name: unknown[1] })), { cause: err });
      if (!FULL.test(said)) return err;
      return Object.assign(large(new Error(bytes ? D.t('model.err.memory', { size: size(bytes) }) : D.t('model.err.memory.python'))), { cause: err });
    }
    /**
     * A word before the import when the model may be more than the computer has memory for, else ''.
     * @param {number} bytes @param {number|undefined} [memory] the computer's gigabytes; not every browser tells
     */
    function warning(bytes, memory = /** @type {any} */ (navigator).deviceMemory) {
      const need = needs(bytes); if (need <= (memory || 4)) return '';
      const words = { size: size(bytes), need: i18n.formatNumber(Math.round(need)) };
      return memory ? D.t('model.import.heavy', Object.assign({ have: i18n.formatNumber(memory) }, words)) : D.t('model.import.heavy.unknown', words);
    }
    /** The gigabytes a model may need in Firefox to be started ahead: 8 less a margin of 1.5. */
    const FIREFOX = 6.5;
    /**
     * Whether Python and a model of that size may be started before anything asks for them: never on a phone or a tablet or with 4 GB or less. Firefox does not
     * tell: 77 % of its computers have 8 GB or more and 16 % have 6 GB or less (Mozilla's Firefox Public Data Report, 2026-12-21), so one is taken to have 8 GB, less a margin
     * (FIREFOX): up to 320 MB. The model is open by then, which is what takes the most memory. A Firefox of 32 bits, and Safari, are taken to have 4 GB, as `warning` does. @param {number} bytes @param {any} [nav] the browser's navigator
     */
    const roomAhead = (bytes, nav = navigator) => needs(bytes) <= memoryOf(nav);
    /** The gigabytes that an AI's own Python or R is given beside the person's (data/ai-engines): more than the 0.5 to 1.2 measured on 2027-01-01 (P-3206). */
    const BESIDE = 1.5;
    /** Whether a second Python or R may start beside the one there is: never on a phone or a tablet or with 4 GB or less, a browser that does not tell among them. @param {number} bytes the model that the code opens, 0 for none @param {any} [nav] */
    const roomBeside = (bytes, nav = navigator) => memoryOf(nav) > 4 && needs(bytes) + BESIDE <= memoryOf(nav);
    /** The gigabytes that may be counted on, as `roomAhead` says: 0 on a phone or a tablet, and where the browser says 4 or less. @param {any} nav @returns {number} */
    function memoryOf(nav) {
      if (/iPhone|iPad|iPod|Android|Mobile/.test(nav.userAgent || '') || (/Macintosh/.test(nav.userAgent || '') && nav.maxTouchPoints > 1)) return 0;
      const firefox = /Firefox\//.test(nav.userAgent || '') && /Win64|Linux (x86_64|aarch64)|Macintosh/.test(nav.userAgent || '');
      return nav.deviceMemory <= 4 ? 0 : nav.deviceMemory || (firefox ? FIREFOX : 4);
    }
    return { LIMITS, needs, read, python, told, warning, roomAhead, roomBeside };
  });
})();
