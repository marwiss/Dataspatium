// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The failures of an IDS check as issues, one per requirement (P-988, analysis/ids-issues): the button beside the check's table in
 * Kontrollera, the dialog that says which are new, changed or as before, and the way out through the review before sharing, to the
 * model's project on its server or to a BCF file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/ids-send', ['ui/base', 'data/approvals', 'analysis/ids-issues', 'ui/share/defect-send'], (base, approvals, idsIssues, sending) => {
    const { h, t, i18n } = base;

    /**
     * The button for a check's issues; null when nothing fails and nothing sent before is met by now.
     * @param {any} ctx @param {any} ds the model dataset's record @param {any} out the check's table @param {string} file the IDS file's name
     */
    async function button(ctx, ds, out, file) {
      const { failed, met } = idsIssues.groups(out, await approvals.approvals(ds.id));
      const waiting = Object.values(await idsIssues.sent(ds.id)).some((was) => idsIssues.metNow(was, met).length);
      if (!failed.length && !waiting) return null;
      return ctx.ui.button({ label: t('idsissues.make'), icon: 'upload', size: 'sm', title: t('idsissues.make.hint'), 'data-ids-issues': String(failed.length), onClick: async () => {
        try { await open(ctx, ds, out, file); } catch (err) { const msg = String((err && err.message) || err); ctx.shell.log(msg, 'error'); ctx.ui.toast.show(msg, { kind: 'error' }); }
      } });
    }

    /**
     * The dialog and what it leads to. @param {any} ctx @param {any} ds @param {any} out @param {string} file
     * @returns {Promise<{made: number, updated: number, same: number, met: number, closed: number, how: 'file'|'server'}|null>}
     */
    async function open(ctx, ds, out, file) {
      const { failed, met } = idsIssues.groups(out, await approvals.approvals(ds.id));
      const list = await idsIssues.issuesOf(ds, failed, { file });
      const to = await sending.projectOf(ds); const before = await idsIssues.sent(ds.id);
      const wasOf = (server) => before[server ? idsIssues.receiverOf(to) : idsIssues.FILE] || {};
      const shown = wasOf(!!to); const over = idsIssues.metNow(shown, met);
      const asked = await sending.ask(ctx, to, { title: t('idsissues.make'), help: t('idsissues.help'), mark: 'ids-issues',
        rows: list.map((x) => ({ key: x.key, label: `${x.title.replace(/^IDS: /, '')}${x.count ? ` (${i18n.formatNumber(x.count)})` : ''} · ${t('idsissues.state.' + idsIssues.stateOf(shown[x.key], x))}`, on: true })),
        more: over.length ? [h('p', { class: 'dm-small', 'data-ids-issues-met': String(over.length), text: t('idsissues.met.n', { n: over.length }) })] : [] });
      if (!asked) return null;
      const server = asked.how === 'server'; const at = server ? idsIssues.receiverOf(to) : idsIssues.FILE; const was = wasOf(server);
      const take = list.filter((_x, i) => asked.taken[i]); const done = [];
      for (const g of idsIssues.metNow(was, met)) done.push({ key: g.key, topic: await idsIssues.topicOf(ds, g.key), title: idsIssues.titleOf(g) });
      if (!take.length && !done.length) { ctx.ui.toast.show(t('idsissues.empty'), { kind: 'info' }); return null; }
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const all = take.concat(/** @type {any} */ (done.map((g) => Object.assign({ description: '' }, g))));
      const parted = (texts) => [texts.slice(0, take.length), texts.slice(take.length)];
      let n;
      if (server) {
        const texts = await review.issues(ctx, all, sending.goal(to)); if (!texts) return null;
        const [made, gone] = parted(texts);
        const options = await sending.serverOptions(ctx, ds, to, asked);
        n = await idsIssues.sync(to.opencde, to.connector, to.cde.projectId, made, gone, was, Object.assign({ save: (w) => idsIssues.keep(ds.id, at, w) }, options));
      } else {
        const saved = await review.saveBcf(ctx, { project: ds.name, file: `${ds.name} IDS`, issues: all, build: (author, texts) => {
          const [made, gone] = parted(texts); const states = made.map((x) => idsIssues.stateOf(was[x.key], x)); const count = (s) => states.filter((x) => x === s).length;
          n = { made: count('new'), updated: count('changed'), same: count('same'), met: gone.length, closed: 0 };
          return idsIssues.file(made, gone, was, sending.fileOptions(ds, 'IDS', author));
        } });
        if (!saved) return null;
        await idsIssues.keep(ds.id, at, was);
      }
      const words = t('idsissues.done', { made: i18n.formatNumber(n.made), updated: i18n.formatNumber(n.updated), same: i18n.formatNumber(n.same), met: i18n.formatNumber(n.met) });
      ctx.shell.log(words, 'ok'); ctx.ui.toast.show(words, { kind: 'ok' });
      if (n.closed) ctx.shell.log(t('idsissues.closed', { n: n.closed, project: to.name }), 'warn');
      return Object.assign(n, { how: asked.how });
    }
    return { button, open };
  });
})();
