// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC's other written forms on the page's side (P-431): ifcXML and ifcJSON translated to a STEP file and back in a worker of their
 * own (engines/ifc-forms-worker), started for one file and stopped after it. The reports say what could not be read or written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('engines/ifc-forms', ['engines/ifc-forms-worker'], (forms) => {
    const KNOWN = { notifcxml: 'forms.err.notxml', notifcjson: 'forms.err.notjson', notifc: 'model.err.notifc' };
    /** @param {string} code what the worker could not do @returns {string} */
    function message(code) {
      if (KNOWN[code]) return D.t(KNOWN[code]);
      const schema = /^schema:(.*)$/.exec(code);
      return schema ? D.t('forms.err.schema', { schema: schema[1] || '?' }) : D.t('forms.err.read', { message: code });
    }
    /** One job in a worker of its own. @param {string} job @param {Blob|null} blob @param {any} info @param {(share: number) => void} [onProgress] @param {{source: () => string}} [more] another part's worker, on top of this one's @returns {Promise<any>} */
    async function run(job, blob, info, onProgress, more = forms) {
      const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + more.source();
      const worker = D.workers.create({ namespace: 'ifc-forms', source, name: 'ifc-forms' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onerror = (ev) => reject(new Error(message(String((ev && ev.message) || 'worker'))));
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) worker.postMessage({ job, blob, info });
            else if (msg.progress !== undefined) { if (onProgress) onProgress(msg.progress); } else if (msg.ok) resolve(msg.result);
            else if (msg.ok === false) reject(new Error(message(String(msg.error || ''))));
          };
        });
      } finally { worker.terminate(); }
    }
    const info = (name) => ({ name, created: new Date().toISOString().slice(0, 19), app: 'Dataspatium ' + (D.version || '') });
    /**
     * An ifcXML or ifcJSON file as an IFC file. @param {Blob} blob @param {'xml'|'json'} form
     * @param {{name: string, onProgress?: (share: number) => void}} options the IFC file's name
     * @returns {Promise<{bytes: Uint8Array, facts: any, release: string, version: string}>}
     */
    const toIfc = (blob, form, options) => run('read-' + form, blob, info(options.name), options.onProgress);
    /**
     * An IFC file as ifcXML or ifcJSON. @param {Uint8Array} bytes @param {'xml'|'json'} form @param {{name: string}} options
     * @returns {Promise<{blob: Blob, facts: any, schema: string}>}
     */
    const fromIfc = async (bytes, form, options) => run('write-' + form, await D.require('platform/turns').blob(bytes), info(options.name));

    const listed = (counts) => {
      const all = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]);
      return all.slice(0, 8).map(([name, n]) => `${name} (${n})`).join(', ') + (all.length > 8 ? ' …' : '');
    };
    /** What a job left out, in words; empty when everything went over. @param {any} facts the worker's @returns {string} */
    function report(facts) {
      const lines = [];
      for (const [key, counts] of [['forms.left.classes', facts.skipped], ['forms.left.attributes', facts.attributes], ['forms.left.values', facts.values || facts.lost]]) {
        if (counts && typeof counts === 'object' && Object.keys(counts).length) lines.push(D.t(key, { list: listed(counts) }));
      }
      if (facts.dangling) lines.push(D.t('forms.left.dangling', { n: facts.dangling }));
      if (facts.incomplete) lines.push(D.t('forms.left.incomplete', { n: facts.incomplete }));
      if (facts.guids) lines.push(D.t('forms.left.guids', { n: facts.guids }));
      return lines.join(' ');
    }
    return { toIfc, fromIfc, report, run, info };
  });
})();
