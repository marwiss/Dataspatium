// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Status på bygget* (P-270) in the model view's data menu: the marked elements' status at the server the model came from, with who set
 * it and when, and a new status for them all, chosen among the project's own. The server is asked when the dialog opens, on the person's
 * press, and gets a status only when *Sätt status* is pressed. `connected` signs in and finds the information model, for the checklists too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/element-status', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/element-status', 'ui/sign-in'], (base, basic, overlays, datasets, status, signIn) => {
    const { h, t, i18n, replace } = base;
    /**
     * The model's server, signed in, with its information models and statuses.
     * @param {any} ds @returns {Promise<{server: any, models: any[], codes: any[]}>}
     */
    async function connected(ds) {
      const server = await status.serverOf(await datasets.get(ds.id));
      if (!server) throw new Error(t('elstatus.err.noserver'));
      await signIn.ensure(server.connector.id, server);
      return Object.assign({ server }, await status.connect(server));
    }
    /** The marked elements with a GlobalId. @param {string} id @param {number[]} ids */
    async function rowsOf(id, ids) {
      const wanted = ids.slice(0, status.MAX).map(Number).filter(Number.isFinite);
      if (!wanted.length) return [];
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec(`select guid, typ, namn, vaning from data where guid is not null and id in (${wanted.map(() => '?').join(', ')}) order by vaning, namn, id`, wanted);
      return (r[0] ? r[0].values : []).map((x) => ({ guid: String(x[0]), typ: String(x[1] || ''), name: String(x[2] || ''), storey: String(x[3] || '') }));
    }
    /** The dialog's body on its own, so that it can be tried without the dialog. @param {any} ctx @param {any} ds @param {any[]} rows of rowsOf */
    function body(ctx, ds, rows) {
      const el = h('div', { class: 'dm-stack', 'data-element-status': ds.id });
      const s = { link: /** @type {any} */ (null), model: '', code: '', note: '', journal: /** @type {any[]} */ ([]), busy: '', error: '', said: '', left: /** @type {any[]} */ ([]) };
      let gone = false;
      const work = async (what, fn) => {
        if (s.busy) return;
        s.busy = what; s.error = ''; s.said = ''; draw();
        try { await fn(); } catch (err) { s.error = status.refusal(err); s.nomodel = !!(err && err.code === 'nomodel'); D.log('element-status', err); } finally { s.busy = ''; draw(); }
      };
      async function journal() {
        const got = await s.link.server.opencde.elementStatus(s.link.server.connector, s.link.server.cde.projectId, s.model);
        s.journal = got ? got.entries : [];
      }
      const load = () => work('load', async () => { s.link = await connected(ds); s.model = s.link.models[0].id; s.code = ''; await journal(); });
      const set = () => work('set', async () => {
        // What was left by a refusal goes with its own ids, so that nothing is recorded twice.
        const at = new Date().toISOString();
        const list = s.left.length ? s.left : await Promise.all(rows.map(async (r) => Object.assign({ global_id: r.guid, status: s.code, at, client_id: await status.idOf([r.guid, s.code, at, s.note.trim()]) }, s.note.trim() ? { note: s.note.trim() } : {})));
        const got = await status.send(s.link.server, s.model, list, (n, now) => { if (progress) progress.textContent = t('elstatus.sending', { i: n + now, n: list.length }); return !gone; });
        s.left = got.left; s.journal = s.journal.concat(got.done);
        if (got.done.length) { s.said = t('elstatus.done', { n: got.done.length }); ctx.shell.log(s.said, 'ok'); }
        if (got.error) throw got.error;
        s.note = '';
      });
      let progress = /** @type {HTMLElement|null} */ (null);
      function draw() {
        if (gone) return;
        progress = h('span', { class: 'dm-help dm-small', role: 'status', text: s.busy === 'load' ? t('elstatus.loading') : '' });
        const title = (code) => { const c = s.link && s.link.codes.find((x) => x.code === code); return c ? c.title : code; };
        const latest = status.latest(s.journal);
        const note = /** @type {any} */ (h('dm-input', { label: t('elstatus.note'), help: t('elstatus.note.help'), 'data-element-status-note': '' }));
        note.toggleAttribute('disabled', !!s.left.length); note.value = s.note; note.addEventListener('input', () => { s.note = String(note.value || ''); });
        replace(el, h('p', { class: 'dm-help', text: t('elstatus.hint', { n: rows.length }) }),
          s.error ? h('p', { class: 'dm-error', role: 'alert', 'data-element-status-error': '', text: s.error }) : null,
          !s.link ? h('div', { class: 'dm-row-wrap' }, s.busy ? progress : basic.button({ label: t('elstatus.retry'), icon: 'refresh-cw', title: t('elstatus.retry.tip'), 'data-element-status-load': '', onClick: signIn.onPress(ds.source && ds.source.cde ? ds.source.cde.connectorId : '', load) }),
            s.nomodel && ctx.shell && ctx.shell.activate ? basic.button({ label: t('elstatus.manage'), icon: 'folder', title: t('elstatus.manage.tip', { add: t('cde.model.add') }), 'data-element-status-manage': '', onClick: () => { const dlg = el.closest('dialog'); if (dlg) dlg.close(); ctx.shell.activate('hantera'); } }) : null) : null,
          s.link && s.link.models.length > 1 ? basic.select(t('elstatus.model'), s.link.models.map((m) => ({ value: m.id, label: m.name })), s.model, (v) => { s.model = v; s.left = []; work('load', journal); }, { 'data-element-status-model': '' }) : null,
          s.link ? h('ul', { class: 'dm-stack-xs' }, rows.slice(0, 100).map((r) => {
            const e = latest.get(r.guid);
            return h('li', { class: 'dm-row-wrap', 'data-element-status-of': r.guid }, h('span', { class: 'dm-grow dm-small', text: [r.name || r.typ, r.storey].filter(Boolean).join(' · ') }),
              h('span', { class: 'dm-help dm-xs', text: e ? [title(e.status), [e.by, e.team_name].filter(Boolean).join(', '), e.at ? i18n.formatDateTime(e.at) : '', e.note || ''].filter(Boolean).join(' · ') : t('elstatus.unset') }));
          })) : null,
          s.link && rows.length > 100 ? h('p', { class: 'dm-help dm-small', text: t('elstatus.more', { n: rows.length - 100 }) }) : null,
          s.link ? basic.select(t('elstatus.new'), [{ value: '', label: t('elstatus.choose') }].concat(s.link.codes.map((c) => ({ value: c.code, label: c.title }))), s.code, (v) => { s.code = v; s.left = []; draw(); }, { 'data-element-status-code': '' }) : null,
          s.link ? note : null,
          s.link ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: s.left.length ? t('elstatus.rest', { n: s.left.length }) : t('elstatus.set', { n: rows.length }), icon: 'upload', variant: 'primary', title: t('elstatus.set.tip'), disabled: !s.code || !!s.busy, loading: s.busy === 'set', 'data-element-status-set': '', onClick: set }), progress,
            s.said ? h('span', { class: 'dm-help dm-small', role: 'status', 'data-element-status-done': '', text: s.said }) : null) : null);
      }
      draw();
      return { el, state: s, load, set, destroy: () => { gone = true; } };
    }
    /** @param {any} ctx @param {any} ds the model @param {number[]} ids the marked elements' STEP ids */
    async function open(ctx, ds, ids) {
      const rows = await rowsOf(ds.id, ids);
      if (!rows.length) { overlays.toast.show(t('elstatus.nothing'), { kind: 'warn' }); return; }
      if (ids.length > status.MAX) overlays.toast.show(t('elstatus.many', { n: i18n.formatNumber(status.MAX) }), { kind: 'warn' });
      const b = body(ctx, ds, rows);
      // Signed in already, the statuses are read at once; otherwise the person presses first, which the sign-in's window needs.
      status.serverOf(await datasets.get(ds.id)).then((server) => { if (!server || server.opencde.signedIn(server.connector)) b.load(); }, () => b.load());
      try {
        const answer = await overlays.dialog.open({ title: t('elstatus.title'), size: 'md', body: b.el, actions: [{ label: t('sitecheck.phone'), value: 'phone' }, { label: t('common.close'), value: false }] });
        if (answer === 'phone') await (await D.ensure(['kontrollera'], () => D.require('ui/kinds/site-checklist'))).toPhone(ctx, ds, rows);
      } finally { b.destroy(); }
    }
    /** The marked elements to the phone, to be given a status there from the person's own list (P-3335). @param {any} ctx @param {any} ds the model @param {number[]} ids the marked elements' STEP ids */
    async function toPhone(ctx, ds, ids) {
      const rows = await rowsOf(ds.id, ids); if (!rows.length) { overlays.toast.show(t('elstatus.nothing'), { kind: 'warn' }); return null; }
      return (await D.ensure(['kontrollera'], () => D.require('ui/kinds/site-checklist'))).toPhone(ctx, ds, rows, true);
    }
    return { connected, rowsOf, body, open, toPhone };
  });
})();
