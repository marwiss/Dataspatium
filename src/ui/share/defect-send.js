// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sends a model's defects back to its owner (P-405): the person chooses the defects and, for a model from a CDE server, who in the
 * project gets the issues; the texts go through the review before sharing (ui/share/review); then they become topics in the model's
 * project, or a BCF file to send as one likes. Used by the card Brister (ui/kinds/defects-card).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/defect-send', ['ui/base', 'ui/fields', 'analysis/clash', 'analysis/defect-issues', 'analysis/ids-issues', 'data/bcf-xml', 'platform/tier', 'ui/sign-in'], (base, _fields, clash, issues, idsIssues, bcfXml, tier, signIn) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** Those sent unless the person says otherwise: the grave ones. The clashes go from their own tool, with both elements. */
    const offered = (list) => list.filter((d) => d.source !== 'clash');
    const chosen = (d) => d.severity === 'critical' || d.severity === 'major';

    /** The project on its server that issues go to, for the review; a file goes through ui/share/review `saveBcf`. @param {any} to */
    const goal = (to) => ({ server: to.cde.host || '', project: to.name });
    /** The model's project on its server, signed in, when its issues can go there. */
    async function projectOf(ds) {
      const cde = ds.source && ds.source.cde;
      if (!cde || !cde.connectorId || !cde.projectId || !tier.shows('cde.bcf', { server: cde.connectorId })) return null;
      const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
      const connector = await D.require('api/connectors').get(cde.connectorId);
      return connector ? { cde, opencde, connector, name: cde.projectName || cde.projectId } : null;
    }

    /**
     * The dialog that asks which of a list become issues, where they go and to whom.
     * @param {any} ctx @param {any} to `projectOf` @param {{title: string, help: string, rows: Array<{key: string, label: string, on: boolean}>, mark: string, more?: any[]}} options mark: the name in the attributes
     * @returns {Promise<{how: 'file'|'server', taken: boolean[], ext: any, assignedTo: string}|null>}
     */
    async function ask(ctx, to, { title, help, rows, mark, more = [] }) {
      let ext = null;
      const who = to ? /** @type {any} */ (h('dm-select', { label: t('defects.send.to'), help: t('defects.send.to.help'), 'data-defects-to': '' })) : null;
      // The people of the project are the server's to name, so they are read only when the person is signed in there already.
      if (to && to.opencde.signedIn(to.connector)) ext = await to.opencde.extensions(to.connector, to.cde.projectId).catch(() => null);
      const users = ext && Array.isArray(ext.users) ? ext.users.map(String) : [];
      const picks = rows.map((r) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: r.label, [`data-${mark}-pick`]: r.key }));
        sw.checked = r.on;
        return sw;
      });
      if (who) { who.options = [{ value: '', label: t('defects.send.to.none') }].concat(users.map((u) => ({ value: u, label: u }))); who.value = ''; }
      const how = await ctx.ui.dialog.open({
        title, careful: 'defects.send', help: 'dela#granskning-före-delning',
        body: h('div', { class: 'dm-stack-sm', [`data-${mark}-send-dialog`]: '' }, h('p', { text: help }), h('div', { class: 'dm-stack-xs' }, picks), more, users.length ? who : null),
        actions: [{ label: t('common.cancel'), value: null }, { label: t('defects.send.file'), value: 'file', variant: to ? undefined : 'primary', primary: !to }].concat(to ? [{ label: t('defects.send.server', { project: to.name }), value: 'server', variant: 'primary', primary: true }] : []),
      });
      // Before the review that follows, whose question no empty window may cover.
      if (how === 'server' && to) await signIn.press(to.connector.id, () => signIn.ensure(to.connector.id, to));
      return how === 'file' || how === 'server' ? { how, taken: picks.map((p) => !!p.checked), ext, assignedTo: who && users.length ? who.value : '' } : null;
    }
    /** What issuesFile (analysis/clash) wants for a model's own issues. @param {any} ds @param {string} label @param {string} author as the review lets it leave */
    const fileOptions = (ds, label, author) => ({ t, type: bcfXml.DEFAULT_TYPE, label, projectName: ds.name, author, header: bcfXml.headerOf(ds) });
    /** Signs in when that is needed, and what sendIssues (analysis/clash) wants for the project. @param {any} ctx @param {any} ds @param {any} to @param {{ext: any, assignedTo: string}} asked */
    async function serverOptions(ctx, ds, to, asked) {
      const { opencde, connector, cde } = to;
      await signIn.ensure(connector.id, { opencde, connector });
      const ext = asked.ext || (await opencde.extensions(connector, cde.projectId).catch(() => null)) || {};
      const pick = (values, wanted) => { const l = Array.isArray(values) ? values : []; return l.find((x) => wanted.test(String(x))) || l[0] || null; };
      const file = await opencde.modelFile(connector, cde.projectId, cde, bcfXml.headerOf(ds)[0]).catch(() => null);
      return { type: pick(ext.topic_type, /error|fel|issue|ärende/i), status: pick(ext.topic_status, /open|öppen/i), assignedTo: asked.assignedTo, file, ext,
        onLinkFailed: (err) => ctx.shell.log(t('issues.files.failed', { message: String((err && err.message) || err) }), 'warn') };
    }

    /**
     * The dialog with the defects to choose among, and the way out of it. A failed IDS specification becomes an issue per requirement,
     * the same as the IDS check makes (ui/share/ids-send), so neither makes the other's again.
     * @param {any} ctx @param {any} ds the model dataset's record @param {any} gathered analysis/defects `gather` @returns {Promise<{sent: number, known: number, how: 'file'|'server'}|null>}
     */
    async function open(ctx, ds, gathered) {
      const { ui, shell } = ctx;
      const list = offered(gathered.defects);
      const to = await projectOf(ds);
      const asked = await ask(ctx, to, { title: t('defects.send'), help: t('defects.send.help'), mark: 'defects',
        rows: list.map((d) => ({ key: d.key, label: `${d.source === 'ids' || !d.code ? d.title : [d.title, `(${d.code})`].filter(Boolean).join(' ')} (${fmt(d.count)})`, on: chosen(d) })) });
      if (!asked) return null;
      const take = list.filter((_d, i) => asked.taken[i]);
      if (!take.length) { ui.toast.show(t('defects.send.empty'), { kind: 'info' }); return null; }
      const server = asked.how === 'server' && to;
      const own = await issues.issuesOf(ds, take.filter((d) => d.source !== 'ids'), gathered);
      const all = own.concat(await idsIssues.issuesOfDefects(ds, take)); const names = (gathered.approved || []).map((x) => x.by.who);
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const at = server ? idsIssues.receiverOf(to) : idsIssues.FILE; const was = (await idsIssues.sent(ds.id))[at] || {};
      if (!server) {
        const saved = await review.saveBcf(ctx, { project: ds.name, file: `${ds.name} ${D.inline(t('defects.title'))}`, issues: all, names,
          build: (author, given) => idsIssues.file(given, [], was, fileOptions(ds, t('defects.title'), author)) });
        if (!saved) return null;
        if (all.length > own.length) await idsIssues.keep(ds.id, at, was);
        said(ctx, t('defects.send.saved', { n: all.length, name: saved.name }));
        return { sent: all.length, known: 0, how: 'file' };
      }
      const made = await review.issues(ctx, all, Object.assign({ names }, goal(to)));
      if (!made) return null;
      const [mine, ids] = [made.slice(0, own.length), made.slice(own.length)];
      const options = await serverOptions(ctx, ds, to, asked);
      const { sent, known } = await clash.sendIssues(to.opencde, to.connector, to.cde.projectId, mine, async (x) => x, options);
      const n = ids.length ? await idsIssues.sync(to.opencde, to.connector, to.cde.projectId, ids, [], was, Object.assign({ save: (w) => idsIssues.keep(ds.id, at, w) }, options)) : { made: 0, updated: 0, same: 0 };
      const out = { sent: sent + n.made + n.updated, known: known + n.same };
      said(ctx, t('clash.send.done', { n: fmt(out.sent), project: to.name }));
      if (out.known) shell.log(t('defects.send.known', { n: out.known, project: to.name }), 'info');
      return Object.assign(out, { how: 'server' });
    }
    function said(ctx, text) { ctx.shell.log(text, 'ok'); ctx.ui.toast.show(text, { kind: 'ok' }); }
    return { open, offered, chosen, ask, projectOf, goal, fileOptions, serverOptions };
  });
})();
