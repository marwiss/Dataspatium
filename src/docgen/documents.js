// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Document templates: five built-in templates (report, codebook, per-group summary, and the inspection report and the
 * maintenance plan of a table of findings, docgen/findings) and the user's own templates in IndexedDB (table `documents`),
 * shareable as `*.doc.json` files. A template marked `findings` gets the context of a table of findings, as `codebook` gets the
 * codebook's, and one with `context` that of the module docgen/<context>.
 * A template that has come from a file, a library, GitHub or a workspace is marked `received`: it reads other datasets than the one it is used
 * with only after a yes, kept with it as `others` (docgen/generate, P-3226). Those imported before the mark cannot be told from one's own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/documents', ['platform/storage/idb', 'platform/sync', 'platform/tier'], (idb, sync, tier) => {
    const FORMAT = 'dataspatium-doc/1';
    const listeners = new Set();
    function notify() { for (const fn of listeners) { try { fn(); } catch (err) { console.error(err); } } }
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    const BUILTINS = [
      { id: 'builtin-rapport', name: D.t('doc.builtin.rapport.name'), builtin: true, body: D.t('doc.builtin.rapport.body'), description: D.t('doc.builtin.rapport.description') },
      { id: 'builtin-kodbok', name: D.t('doc.builtin.kodbok.name'), builtin: true, codebook: true, body: D.t('doc.builtin.kodbok.body'), description: D.t('doc.builtin.kodbok.description') },
      { id: 'builtin-grupp', name: D.t('doc.builtin.grupp.name'), builtin: true, body: D.t('doc.builtin.grupp.body'), description: D.t('doc.builtin.grupp.description') },
      { id: 'builtin-besiktning', name: D.t('doc.builtin.besiktning.name'), builtin: true, findings: true, body: D.t('doc.builtin.besiktning.body'), description: D.t('doc.builtin.besiktning.description') },
      { id: 'builtin-underhall', name: D.t('doc.builtin.underhall.name'), builtin: true, findings: true, body: D.t('doc.builtin.underhall.body'), description: D.t('doc.builtin.underhall.description') },
      { id: 'builtin-besiktningsjamforelse', name: D.t('doc.builtin.jamforelse.name'), builtin: true, findings: true, body: D.t('doc.builtin.jamforelse.body'), description: D.t('doc.builtin.jamforelse.description') },
      // The control plan of a model in the column forms of the municipal templates (KPL-4, docgen/control-plan-doc).
      { id: 'builtin-kontrollplan-kalmar', name: D.t('doc.builtin.kp.kalmar.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.kalmar.body'), description: D.t('doc.builtin.kp.kalmar.description') },
      { id: 'builtin-kontrollplan-knivsta', name: D.t('doc.builtin.kp.knivsta.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.knivsta.body'), description: D.t('doc.builtin.kp.knivsta.description') },
      { id: 'builtin-kontrollplan-haninge', name: D.t('doc.builtin.kp.haninge.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.haninge.body'), description: D.t('doc.builtin.kp.haninge.description') },
      // For the technical consultation (10 kap. 14-21 §§ PBL): the agenda, and the minutes the committee keeps, both as drafts.
      { id: 'builtin-kontrollplan-dagordning', name: D.t('doc.builtin.kp.agenda.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.agenda.body'), description: D.t('doc.builtin.kp.agenda.description') },
      { id: 'builtin-kontrollplan-protokoll', name: D.t('doc.builtin.kp.minutes.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.minutes.body'), description: D.t('doc.builtin.kp.minutes.description') },
      // For the final consultation (KPL-11): the summary of every check, and a draft of the controlling official's statement.
      { id: 'builtin-kontrollplan-sammanstallning', name: D.t('doc.builtin.kp.summary.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.summary.body'), description: D.t('doc.builtin.kp.summary.description') },
      { id: 'builtin-kontrollplan-utlatande', name: D.t('doc.builtin.kp.statement.name'), builtin: true, controlplan: true, body: D.t('doc.builtin.kp.statement.body'), description: D.t('doc.builtin.kp.statement.description') },
      // How a model is divided, its status, its drawings and what is revised (P-1092, docgen/model-description), and what a client asks for in a procurement (P-1095, docgen/requirements-doc).
      { id: 'builtin-modellbeskrivning', name: D.t('doc.builtin.modellbeskrivning.name'), builtin: true, context: 'model-description', body: D.t('doc.builtin.modellbeskrivning.body'), description: D.t('doc.builtin.modellbeskrivning.description') },
      { id: 'builtin-kravdokument', name: D.t('doc.builtin.kravdokument.name'), builtin: true, context: 'requirements-doc', body: D.t('doc.builtin.kravdokument.body'), description: D.t('doc.builtin.kravdokument.description') },
      // What the whole building is made of, for whoever takes it over or keeps its materials (P-2443, docgen/material-passport).
      { id: 'builtin-materialpass', name: D.t('doc.builtin.materialpass.name'), builtin: true, context: 'material-passport', body: D.t('doc.builtin.materialpass.body'), description: D.t('doc.builtin.materialpass.description') },
    ];
    /** The contexts of their own a template may ask for, each a module docgen/<name> with `context(datasetId, options)`. */
    const CONTEXTS = ['model-description', 'requirements-doc', 'material-passport'];
    const contextOf = (v) => (CONTEXTS.includes(v) ? v : '');

    /**
     * The templates: the built-in ones and the user's. The reports of findings (Besiktningsrapport, Underhållsplan; DS-55) are the
     * model's and listed where the tier shows models (platform/tier), the control plan's only in the Swedish package (data/country);
     * get() still finds them for a flow saved earlier.
     */
    async function list() { return BUILTINS.filter((b) => (!(b.findings || b.controlplan || b.context) || tier.shows('kind:model')) && D.require('data/country').shows('template:' + b.id)).map((b) => Object.assign({}, b)).concat(await idb.listDocuments()); }
    async function get(id) { return BUILTINS.find((b) => b.id === id) || idb.getDocument(id); }
    async function save(doc) {
      const now = new Date().toISOString();
      // The mark and the answer are the kept template's: a copy that has been open since before the question must not lose them.
      const was = doc.id && !String(doc.id).startsWith('builtin-') ? await idb.getDocument(doc.id) : null; const received = !!(doc.received || (was && was.received));
      const record = { ...(received ? { received, others: was ? was.others : doc.others } : {}), id: doc.id && !String(doc.id).startsWith('builtin-') ? doc.id : 'doc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: (doc.name || '').trim() || D.t('doc.untitled'), body: String(doc.body || ''), codebook: !!doc.codebook, findings: !!doc.findings, controlplan: !!doc.controlplan, context: contextOf(doc.context), description: doc.description || '', createdAt: doc.createdAt || now, updatedAt: now };
      await idb.putDocument(record);
      notify();
      sync.broadcast('documents', 'saved', { id: record.id, name: record.name });
      return record;
    }
    /** The answer to whether a received template may read other datasets; undefined asks again. @param {string} id @param {boolean|undefined} yes */
    async function others(id, yes) {
      const record = await idb.getDocument(id); if (!record || !record.received) return;
      await idb.putDocument(Object.assign({}, record, { others: yes })); notify(); sync.broadcast('documents', 'saved', { id, name: record.name });
    }
    async function remove(id) { if (String(id).startsWith('builtin-')) return; await idb.deleteDocument(id); notify(); sync.broadcast('documents', 'deleted', { id }); }
    sync.on((msg) => { if (msg.kind === 'documents') notify(); });
    function create(name, body) { return { id: null, name: name || '', body: body || D.t('doc.builtin.rapport.body'), codebook: false, description: '' }; }
    /** The template as a file. Its time is the template's own, so that a sync with GitHub writes no commit when nothing has changed. @param {any} doc */
    function exportJson(doc) { return JSON.stringify({ format: FORMAT, name: doc.name, codebook: !!doc.codebook, findings: !!doc.findings, controlplan: doc.controlplan ? true : undefined, context: contextOf(doc.context) || undefined, description: doc.description || '', body: doc.body, app: 'Dataspatium', version: D.version, created: doc.updatedAt || doc.createdAt || new Date().toISOString() }, null, 2) + '\n'; }
    async function importJson(text) {
      let obj;
      try { obj = JSON.parse(String(text).replace(/^﻿/, '')); } catch (_e) { throw new Error(D.t('err.invalid.json')); }
      if (obj.format !== FORMAT || typeof obj.body !== 'string') throw new Error(D.t('doc.err.format', { format: FORMAT }));
      return save({ received: true, name: obj.name || D.t('doc.imported.name'), body: obj.body, codebook: !!obj.codebook, findings: !!obj.findings, controlplan: !!obj.controlplan, context: contextOf(obj.context), description: obj.description || '' });
    }

    return { list, get, save, others, remove, create, exportJson, importJson, subscribe, BUILTINS, CONTEXTS, FORMAT };
  });
})();
