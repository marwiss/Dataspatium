// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägg på servern in the panel Typer (P-532): a type library of the workspace put on the server the open model came from. The person
 * says whose it becomes (their own, the asset's, the organisation's) and whether it is a new library or the next version of one that
 * is there; a library that is itself a file of the same project can become the project's without being sent again. A file that is sent
 * goes through the review before sharing (ui/share/review), and it is the reviewed copy that goes; without anything to review the file goes
 * byte for byte. What the file says of itself (P-3059) is shown first, and a missing licence is said. `cde_send_library` comes the same way.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/library-send', ['ui/base', 'ui/basic', 'data/datasets', 'data/type-library', 'data/kinds'], (base, basic, datasets, typeLibrary, kinds) => {
    const { h, t, replace } = base;

    /** The library's file as it leaves: the review's choices applied in a copy, or the file as it is. */
    async function bytesOf(ctx, meta, transform) {
      const shareScan = D.require('data/share-scan'); const format = kinds.of(meta).wholeFormat;
      const out = shareScan.changes(transform) ? await shareScan.exportCopy(meta, format, transform, { filename: null }) : await ctx.services.exporter.exportDataset(meta.id, format);
      return new Uint8Array(await out.blob.arrayBuffer());
    }

    /** What the file says of itself, and what it does not, before it goes. @param {any[]} facts @returns {HTMLElement[]} */
    function said(facts) {
      const row = facts.length === 1 ? facts[0] : null; const out = [];
      if (row && (row.version || row.publisher)) out.push(h('p', { class: 'dm-small', 'data-library-send-facts': '', text: t('library.send.facts', { version: row.version || '–', publisher: row.publisher || '–', license: (row.license && row.license.name) || '–' }) }));
      const gone = row ? row.missing : facts.length ? [] : ['license'];
      if (gone.includes('license')) out.push(h('p', { class: 'dm-warn dm-small', 'data-library-send-nolicense': '', text: t('library.send.nolicense') }));
      const rest = gone.filter((/** @type {string} */ k) => k !== 'license' && k !== 'name'); if (rest.length) out.push(h('p', { class: 'dm-help dm-small', 'data-library-send-missing': '', text: t('library.send.missing', { what: rest.map((/** @type {string} */ k) => t('library.facts.' + k).toLowerCase()).join(', ') }) }));
      return out;
    }

    /** The choice in a dialog. @returns {Promise<{home: any, library: string|null, name: string}|null>} */
    async function choose(ctx, meta, homes, server, facts, s) {
      const body = h('div', { class: 'dm-stack-sm', 'data-library-send': '' });
      const label = (x) => t('library.send.to.' + x.level, { name: x.name });
      function draw() {
        const home = homes[s.home];
        const name = /** @type {any} */ (h('dm-input', { label: t('library.send.name'), 'data-library-send-name': '' }));
        name.value = s.name; name.addEventListener('input', () => { s.name = String(name.value || ''); });
        replace(body, h('p', { class: 'dm-help', text: t('library.send.hint', { library: meta.name, server }) }), ...said(facts),
          basic.select(t('library.send.to'), homes.map((x, i) => ({ value: String(i), label: label(x) })), String(s.home), (v) => { s.home = Number(v) || 0; s.library = ''; draw(); }, { 'data-library-send-to': '' }),
          home.level === 'project' ? h('p', { class: 'dm-help dm-small', text: t('library.send.project.hint') })
            : basic.select(t('library.send.as'), [{ value: '', label: t('library.send.new') }].concat(home.kept.map((x) => ({ value: x.id, label: t('library.send.version', { name: x.name, n: String((x.version || 0) + 1) }) }))), s.library, (v) => { s.library = v; draw(); }, { 'data-library-send-as': '' }),
          home.level !== 'project' && !s.library ? name : null);
      }
      draw();
      const ok = await ctx.ui.dialog.open({ title: t('library.send.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('library.send.go'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? { home: homes[s.home], library: s.library || null, name: s.name.trim() || String(meta.name) } : null;
    }

    /**
     * Puts a library of the workspace on the server of the open model. @param {any} ctx @param {string} libraryId the library's dataset
     * @param {string} modelId the open model @returns {Promise<string|null>} what was done, in words, or null when the person cancels
     */
    async function send(ctx, libraryId, modelId) {
      const where = await typeLibrary.serverOf(modelId);
      if (!where) throw new Error(t('model.types.server.none'));
      const r = await to(ctx, libraryId, where, null);
      return r && r.said;
    }
    /** What a command asks for, as the dialog's choice: whose it becomes and which library it is the next version of. @param {any} given @param {any[]} homes @param {any} meta */
    function chosen(given, homes, meta) {
      const home = homes.find((x) => x.level === given.level); if (!home) throw new Error(t('library.send.err.level', { levels: homes.map((x) => x.level).join(', ') }));
      const called = given.library ? home.kept.filter((/** @type {any} */ x) => x.id === given.library || String(x.name).toLowerCase() === String(given.library).toLowerCase()) : [];
      const exact = called.filter((/** @type {any} */ x) => x.id === given.library); const those = exact.length ? exact : called;
      if (given.library && those.length !== 1) throw new Error(t('library.send.err.library', { name: String(given.library), n: those.length }));
      return { home, library: those.length ? those[0].id : null, name: String(given.name || '').trim() || String(meta.name) };
    }
    /**
     * Puts a library on a server. @param {any} ctx @param {string} libraryId @param {{connector: any, project: string}} where
     * @param {{level: string, library?: string|null, name?: string|null}|null} given what a command chose; null asks the person @param {AbortSignal} [signal] a command stopped meanwhile sends nothing
     * @returns {Promise<{said: string, level: string, name: string, library: string|null, version: number|null, same: boolean, missing: string[]}|null>} same: whether the server has the file byte for byte
     */
    async function to(ctx, libraryId, where, given, signal) {
      const opencde = D.require('api/families/opencde'); const libraries = D.require('api/families/opencde-libraries');
      if (!opencde.signedIn(where.connector)) throw new Error(t('model.types.server.signin'));
      const meta = await datasets.get(libraryId);
      const homes = await Promise.all((await libraries.homes(where.connector, where.project)).map(async (home) => Object.assign(home, { kept: await libraries.kept(where.connector, home).catch(() => []) })));
      // The library is a file of the project already: it becomes the project's library where it lies.
      const cde = meta && meta.source && meta.source.cde;
      const container = cde && cde.connectorId === where.connector.id && String(cde.projectId) === where.project && cde.documentId ? String(cde.documentId) : '';
      if (container) homes.unshift(/** @type {any} */ ({ level: 'project', name: String(cde.projectName || ''), url: '', kept: [] }));
      if (!homes.length) throw new Error(t('library.send.nowhere'));
      const facts = await typeLibrary.factsOf(libraryId).catch(() => []); const missing = facts.length === 1 ? facts[0].missing : [];
      const stopped = () => { if (signal && signal.aborted) throw new Error(t('commands.err.cancelled')); };
      /** What the dialog has, also when the review goes back to it (D4). */ const picked = { home: 0, library: '', name: String(meta.name || '') };
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      // A file that is the project's already becomes its library where it lies: nothing leaves, so nothing is reviewed.
      const went = await review.after(async () => { const choice = given ? chosen(given, homes, meta) : await choose(ctx, meta, homes, where.connector.name, facts, picked); stopped(); return choice; },
        (x, back) => (x.home.level === 'project' ? Promise.resolve(true) : review.review(ctx, [libraryId], { to: { kind: `library:${where.connector.id}` }, server: where.connector.id, back: given ? undefined : back })));
      if (!went) return null; const { answer: choice, reviewed } = went;
      // The server's file is made the library, so what was changed here and never sent would be missing in it.
      if (choice.home.level === 'project' && await D.require('data/work-copies').unsent(meta)) throw new Error(t('library.send.err.unsent'));
      if (choice.home.level === 'project') { const made = await libraries.publish(where.connector, where.project, container); return { said: t('library.send.done.project', { name: meta.name }), level: 'project', name: String(meta.name), library: made && made.id ? String(made.id) : null, version: (made && Number(made.version)) || null, same: true, missing }; }
      const tr = reviewed.transform[libraryId] || {}; const shareScan = D.require('data/share-scan');
      const bytes = await bytesOf(ctx, meta, tr); choice.name = await shareScan.inWords(meta, tr, choice.name);
      const fileName = String((meta.model && meta.model.file) || await shareScan.nameOf(meta, tr)).replace(/\.[^.]*$/, '').slice(0, 150) + '.ifc';
      stopped(); const same = !shareScan.changes(tr);
      const made = await libraries.upload(where.connector, choice.home, { name: choice.name, fileName, bytes, library: choice.library });
      const kept = choice.library ? choice.home.kept.find((x) => x.id === choice.library) : null;
      const name = kept ? kept.name : choice.name; const words = t('library.send.done', { name, to: t('library.send.to.' + choice.home.level, { name: choice.home.name }) }) + (same ? '' : ' ' + t('library.send.other'));
      return { said: words, level: choice.home.level, name, library: made && made.id ? String(made.id) : choice.library, version: (made && Number(made.version)) || null, same, missing };
    }
    return { send, to };
  });
})();
