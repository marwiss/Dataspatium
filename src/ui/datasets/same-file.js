// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialog *Samma fil i andra projekt* (P-382, data/same-file): where else the working copy's file is, whether each place has our
 * content, an earlier version of ours or content of its own, and *Skicka som ny version* to the places that can take it. The dataset
 * stays a copy of its own document.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/same-file', ['ui/base', 'ui/basic', 'data/same-file', 'data/work-copies', 'data/datasets'], (base, basic, sameFile, work, datasets) => {
    const { h, t, i18n, replace } = base;
    const KINDS = { current: 'ok', behind: 'warn', differs: 'error', name: null };
    /** The body on its own, so that it can be tried without the dialog. @param {any} ctx @param {any} f the copy's facts (data/work-copies) */
    function body(ctx, f) {
      const s = { rec: /** @type {any} */ (null), busy: '', doing: '', error: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-same-file': f.id });
      async function step(name, fn) {
        if (s.busy) return;
        s.busy = name; s.error = ''; draw();
        try { await fn(); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = ''; s.doing = ''; draw();
      }
      const look = () => step('find', async () => { if (f.connectorId) await D.require('ui/datasets/work-copies').signIn(f.connectorId); s.rec = await sameFile.find(f.id, { onProgress: (words) => { s.doing = words; draw(); } }); });
      const send = (p) => step('send:' + p.documentId, async () => {
        await D.ensure(['cde', 'dela']);
        const sent = await D.require('ui/datasets/server-send').create(ctx).copyTo(await datasets.get(f.id), p);
        if (sent) s.rec = await sameFile.find(f.id);
      });
      function row(p) {
        const can = sameFile.takes(p, s.rec.base, f.steps);
        return h('li', { class: 'dm-row-wrap', 'data-same-place': p.documentId, 'data-same-state': p.state },
          h('span', { class: 'dm-grow dm-stack-xs' }, h('span', { text: p.project }), h('span', { class: 'dm-help dm-xs', text: [p.host, p.title, t('opencde.file.version', { n: p.version })].join(' · ') })),
          h('dm-badge', { kind: KINDS[p.state], text: t('samefile.state.' + p.state, { n: String(p.ours) }) }),
          can ? ctx.ui.button({ label: t('cde.container.version'), icon: 'upload', size: 'sm', title: t('samefile.send.tip'), disabled: !!s.busy, loading: s.busy === 'send:' + p.documentId, 'data-same-send': '', onClick: () => send(p) }) : null);
      }
      function draw() {
        replace(el, h('p', { class: 'dm-help', text: t('samefile.hint') }),
          h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t(s.rec ? 'samefile.again' : 'samefile.find'), icon: 'search', size: 'sm', title: t('samefile.find.tip'), loading: s.busy === 'find', disabled: !!s.busy || !s.read || work.offline(), 'data-same-find': '', onClick: look }),
            s.busy === 'find' && s.doing ? h('span', { class: 'dm-help dm-small', role: 'status', text: s.doing }) : s.rec ? h('span', { class: 'dm-help dm-small', text: t('work.checked', { when: i18n.formatDateTime(s.rec.checkedAt) }) }) : null),
          s.rec ? s.rec.places.length ? h('ul', { class: 'dm-stack-sm' }, s.rec.places.map(row)) : h('p', { 'data-same-none': '', text: t('samefile.none') }) : null,
          s.rec && s.rec.errors.length ? h('p', { class: 'dm-warn dm-small', text: t('samefile.errors', { list: s.rec.errors.slice(0, 5).join('; ') }) }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null);
      }
      // The search may bring the sign-in, whose window opens in the press itself: its button waits for the source to be read (P-1215).
      const source = f.connectorId ? D.require('ui/datasets/work-copies').beforeSignIn([f.connectorId]).catch((err) => { D.log('same-file', err); }).then(() => { s.read = true; draw(); }) : null;
      s.read = !source;
      draw();
      const ready = Promise.resolve(source).then(() => datasets.get(f.id)).then((d) => sameFile.kept(d)).then((rec) => { if (!s.rec) { s.rec = rec; draw(); } });
      return { el, state: s, look, send, ready };
    }
    /** @param {any} ctx @param {any} f */
    async function open(ctx, f) {
      await ctx.ui.dialog.open({ title: t('samefile.title', { name: f.name }), body: body(ctx, f).el, actions: [{ label: t('common.close'), value: true, variant: 'primary', primary: true }] });
    }
    return { open, body };
  });
})();
