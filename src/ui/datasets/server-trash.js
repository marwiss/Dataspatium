// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The trash for documents on a pinned Dataregium (P-2741; `trash` among the containers' parts): a project's manager puts a document that
 * ended up in the wrong place there, sees what lies in it and takes a document back, with its versions and journal as they were. Nobody
 * finds it on the server meanwhile. What is published, decided on, handed over or checked against stays, and the server says so. Removal
 * for good is the server's administrator's and is not done here. The dataset fetched from a document stays in the browser. A document is
 * named by its id and never by a commit, since the server writes the project's history anew when a document is removed for good.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-trash', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    /** What keeps a document out of the trash, by the server's `reason`. */
    const STAYS = ['published', 'decided', 'handed_over', 'in_use'];
    /** Why the server said no, in the app's words; '' for what is told as any other error. @param {any} err @param {boolean} [back] taking back */
    function why(err, back = false) {
      if (!err) return '';
      if (err.status === 403) return t('cde.trash.manager');
      if (back && err.status === 404) return t('cde.trash.gone');
      if (back && err.status === 409 && err.field === 'information_id') return t('cde.trash.taken');
      return !back && err.status === 409 && STAYS.includes(err.reason) ? t('cde.trash.stays.' + err.reason) : '';
    }
    /**
     * @param {{ctx: any, whereOf: (node: any) => any, signedIn: (at: any) => Promise<any>, ask: Function, toast: Function, fail: (err: any) => void, reload: (id: string) => void}} host
     *   lent by ui/datasets/server-send
     */
    function create(host) {
      const { ctx, whereOf, signedIn, ask, toast, fail, reload } = host; const { ui } = ctx;
      /** @param {any} node a container's row */
      async function put(node) {
        const at = whereOf(node); const c = at && await signedIn(at); if (!c) return;
        const reason = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', label: t('cde.trash.reason'), maxlength: '1000', 'data-server-trash-reason': '' }));
        const note = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-server-trash-refused': '' });
        try {
          const { etag } = await c.opencde.container(c.connector, at.project, at.doc);
          const done = await ask({
            title: t('cde.trash.put.title', { name: node.label }), help: 'anvandarguide#servern-i-hantera',
            body: h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'trash' }, h('p', { text: t('cde.trash.put.what') }), node.data && node.data.datasetId ? h('p', { class: 'dm-help', text: t('cde.trash.put.copy') }) : null, reason, note),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.trash.put.go'), variant: 'primary', value: true, primary: true }],
          }, { reason }, async () => {
            note.hidden = true;
            try { await c.opencde.trashContainer(c.connector, at.project, at.doc, { etag, reason: String(reason.value || '').trim() }); } catch (err) { const said = why(err); if (!said) throw err; note.textContent = said; note.hidden = false; return false; }
          });
          if (!done) return;
          toast(t('cde.trash.put.done', { name: node.label }));
        } catch (err) { fail(err); }
        reload(at.projectRow);
      }

      /** What lies in the project's trash, with the way back for each. @param {any} node the project's row */
      async function list(node) {
        const at = whereOf(node); const c = at && await signedIn(at); if (!c) return;
        const body = h('div', { class: 'dm-stack-sm', 'data-server-dialog': 'trash-list' }); let rows = /** @type {any[]} */ ([]); let busy = ''; let error = ''; let back = false;
        const read = async () => { rows = await c.opencde.trashOf(c.connector, at.project); };
        const nameOf = (/** @type {any} */ x) => [x.information_id, x.title || x.file_name].filter(Boolean).join(' ') || x.document_id;
        const line = (/** @type {any} */ x) => [x.file_name && x.file_name !== x.title ? x.file_name : '', t('cde.trash.versions', { n: Number(x.versions) || 0 }), i18n.formatBytes(Number(x.size_in_bytes) || 0), t('cde.trash.when', { when: i18n.formatDateTime(x.trashed_at), who: x.trashed_by || '?' })].filter(Boolean).join(' · ');
        async function restore(/** @type {any} */ x) {
          if (busy) return; busy = x.document_id; error = ''; draw();
          try { await c.opencde.restoreContainer(c.connector, at.project, x.document_id); back = true; toast(t('cde.trash.back.done', { name: nameOf(x) })); } catch (err) { error = why(err, true) || String((err && /** @type {any} */ (err).message) || err); D.log('server-trash', err); }
          try { await read(); } catch (err) { error = error || String((err && /** @type {any} */ (err).message) || err); }
          busy = ''; draw();
        }
        function draw() {
          base.keepFocus(body, () => base.replace(body, h('p', { class: 'dm-help', text: t(rows.length ? 'cde.trash.lead' : 'cde.trash.empty') }), error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null,
            rows.length ? h('ul', { class: 'dm-list', 'data-server-trash-list': String(rows.length) }, rows.map((x) => h('li', { class: 'dm-row', 'data-server-trash-doc': x.document_id },
              h('div', { class: 'dm-grow dm-stack-xs' }, h('strong', { text: nameOf(x) }), h('span', { class: 'dm-help dm-small', text: line(x) }), x.reason ? h('span', { class: 'dm-small', text: x.reason }) : null),
              ui.button({ label: t('datasets.trash.restore'), icon: 'history', size: 'sm', title: t('cde.trash.back.tip', { name: nameOf(x) }), loading: busy === x.document_id, disabled: !!busy, 'data-server-trash-back': x.document_id, onClick: () => restore(x) })))) : null));
        }
        try { await read(); } catch (err) { const said = why(err); if (said) toast(said, 'error'); else fail(err); return; }
        draw();
        await ui.dialog.open({ title: t('cde.trash.title', { name: node.label || at.project }), help: 'anvandarguide#servern-i-hantera', body, actions: [{ label: t('common.close'), value: false, primary: true }] });
        if (back) reload(at.projectRow);
      }
      return { put, list };
    }
    return { create, why };
  });
})();
