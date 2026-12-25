// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialog *Ta med utan nät* (P-166, data/take-along): whether a server's model can be opened, changed and later joined with the
 * server's version from what is in this browser, and *Hämta det som saknas*. Opening the dialog asks no server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/take-along', ['ui/base', 'ui/icons', 'data/take-along', 'data/work-copies', 'data/datasets'], (base, icons, along, work, datasets) => {
    const { h, t, replace } = base;
    /** The body on its own, so that it can be tried without the dialog. @param {any} ctx @param {{id: string, name: string}} f */
    function body(ctx, f) {
      const s = { rec: /** @type {any} */ (null), busy: false, doing: '', error: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-take-along': f.id });
      async function fetchMissing() {
        if (s.busy) return;
        s.busy = true; s.error = ''; draw();
        // Signed out: the sign-in comes with this press; stopped or refused, what needs no server is fetched all the same, and the base says why not.
        const from = s.rec && s.rec.parts.find((p) => p.id === 'base' && !p.ok && p.can);
        if (from) { try { await D.require('ui/datasets/work-copies').signIn(from.server); } catch (err) { D.log('take-along', 'the sign-in', err); } }
        try { s.rec = await along.prepare(f.id, { onStep: (words) => { s.doing = words; draw(); } }); s.error = s.rec.errors.join('; '); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; s.doing = ''; draw();
      }
      const row = (p) => h('li', { class: 'dm-row', 'data-take-part': p.id, 'data-take-ok': String(p.ok) }, icons.icon(p.ok ? 'circle-check' : 'triangle-alert', 16),
        h('span', { class: 'dm-grow dm-stack-xs' }, h('span', { text: `${t('takealong.' + p.id)}: ${t(p.ok ? 'takealong.here' : 'takealong.missing')}` }), p.why ? h('span', { class: 'dm-help dm-xs', text: p.why }) : null));
      function draw() {
        const r = s.rec;
        const can = !!r && r.parts.some((p) => !p.ok && p.can);
        replace(el, h('p', { class: 'dm-help', text: t('takealong.hint') }),
          r ? h('ul', { class: 'dm-stack-sm' }, r.parts.map(row)) : h('p', { class: 'dm-help dm-small', role: 'status', text: t('takealong.looking') }),
          r && r.ready ? h('p', { role: 'status', 'data-take-ready': '', text: t('takealong.ready') }) : null,
          can ? h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('takealong.fetch'), icon: 'download', size: 'sm', variant: 'primary', title: t(work.offline() ? 'work.err.offline' : 'takealong.fetch.tip'), disabled: s.busy || work.offline(), loading: s.busy, 'data-take-fetch': '', onClick: fetchMissing }),
            s.doing ? h('span', { class: 'dm-help dm-small', role: 'status', text: s.doing }) : null) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null);
      }
      draw();
      const ready = datasets.get(f.id).then((d) => along.readiness(d)).then(async (rec) => {
        // The source before the button that may bring its sign-in (P-1215).
        const from = rec.parts.find((p) => p.id === 'base' && p.server); if (from) await D.require('ui/datasets/work-copies').beforeSignIn([from.server]).catch((err) => { D.log('take-along', err); });
        if (!s.rec) { s.rec = rec; draw(); }
      }).catch((err) => { s.error = String((err && err.message) || err); draw(); });
      return { el, state: s, ready, fetchMissing };
    }
    /** @param {any} ctx @param {{id: string, name: string}} f */
    async function open(ctx, f) {
      await ctx.ui.dialog.open({ title: t('takealong.title', { name: f.name }), body: body(ctx, f).el, actions: [{ label: t('common.close'), value: true, primary: true }] });
    }
    return { open, body };
  });
})();
