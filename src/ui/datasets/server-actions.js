// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What can be done with a document on an OpenCDE server, as buttons in a dialog (P-2435): share, publish, a new revision, its requirements
 * and its journal. The same choices as the row's menu in Hantera's tree (ui/datasets/server-send `menu`), for one who presses the row, and
 * for one whose project is not pinned in Hantera: from the project's files in Inhämta, from the dataset fetched, and from the command
 * palette, where the server, the project and the document are chosen first.
 *
 *   serverActions.open(ctx, writer, node)   the dialog for a row of the tree
 *   serverActions.openFor(ctx, {connectorId, projectId, documentId})   for a document named by its ids, read from the server first
 *   serverActions.pick(ctx, {what})   the document chosen among those of the servers; what: 'documents' or 'requirements'
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-actions', ['ui/base', 'ui/basic', 'ui/overlays', 'api/connectors', 'api/families/opencde', 'ui/datasets/server-place', 'ui/sign-in'], (base, basic, overlays, connectors, opencde, serverPlace, signIn) => {
    const { h, t, i18n, replace } = base;
    const HELP = 'anvandarguide#servern-i-hantera';
    /** The choices the person most often comes for, shown first and as the main ones. */
    const MAIN = ['server-share', 'server-publish'];
    /** The documents listed before the filter has to be used. */
    const LISTED = 100;
    const say = (/** @type {any} */ err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' });

    /** @param {any} ctx @param {any} writer ui/datasets/server-send @param {any} node the row, or one made by `nodeFor` */
    async function open(ctx, writer, node) {
      const items = writer.menu(node); const data = node.data || {};
      const main = items.filter((/** @type {any} */ x) => MAIN.includes(x.id)); const rest = items.filter((/** @type {any} */ x) => !MAIN.includes(x.id));
      let chosen = /** @type {any} */ (null);
      const button = (/** @type {any} */ x, /** @type {(v: any) => void} */ finish) => basic.button({ label: x.label, icon: x.icon, variant: x === main[0] ? 'primary' : undefined, title: x.label.replace(/…$/, ''), 'data-server-action': x.id, onClick: () => { chosen = x; finish(true); } });
      await overlays.dialog.open({
        title: node.label, help: HELP,
        body: (/** @type {(v: any) => void} */ finish) => h('div', { class: 'dm-stack', 'data-server-dialog': 'actions', 'data-server-state': data.state || '' },
          node.sub ? h('p', { class: 'dm-help', text: node.sub }) : null,
          main.length ? null : h('p', { class: 'dm-help', 'data-server-action-none': '', text: t(data.state === 'published' ? 'cde.actions.published' : 'cde.actions.none') }),
          main.length ? h('div', { class: 'dm-row-wrap' }, main.map((/** @type {any} */ x) => button(x, finish))) : null,
          rest.length ? h('div', { class: 'dm-row-wrap' }, rest.map((/** @type {any} */ x) => button(x, finish))) : null),
        actions: [{ label: t('common.close'), value: false }],
      });
      if (chosen) await chosen.onSelect();
    }

    /** A container as a row that is in no tree, with its place written on it. @param {any} ctx @param {any} connector @param {string} projectId @param {any} c @param {string[]} parts */
    function nodeFor(ctx, connector, projectId, c, parts) {
      const e = serverPlace.entryOf(c, parts, opencde.lockOf);
      const own = ctx.store.get().datasets.filter((/** @type {any} */ d) => d.source && d.source.cde && d.source.cde.connectorId === connector.id && d.source.cde.documentId === e.key)
        .sort((/** @type {any} */ x, /** @type {any} */ y) => (Number(y.source.cde.versionIndex) || 0) - (Number(x.source.cde.versionIndex) || 0))[0];
      return { id: '', label: e.label, sub: e.sub.filter(Boolean).join(' · '),
        at: { pl: { id: '', connectorId: connector.id }, project: projectId, owner: projectId, path: e.path, projectRow: 'unpinned', doc: e.key, models: false, model: '', reqs: false, requirement: '', org: '', orgRow: '' },
        data: { datasetId: own ? own.id : '', connectorId: connector.id, container: true, actions: e.actions, parts, state: e.state, lock: e.lock } };
    }
    /** The writer for rows that are in no tree: what is read again is the project where it is drawn, if it is. */
    function writerFor(ctx, connectorId, projectId) {
      const writer = D.require('ui/datasets/server-send').create(ctx);
      writer.setReload(() => serverPlace.changed(connectorId, projectId));
      return writer;
    }
    /** The parts of the server's containers; throws, in words, for a server that keeps no revisions. @param {any} connector @returns {Promise<string[]>} */
    async function partsOf(connector) {
      const caps = await opencde.containersOf(connector);
      if (!caps || !caps.parts.includes('transitions')) throw new Error(t('cde.actions.unsupported', { name: connector.name }));
      return caps.parts;
    }

    /** @param {any} ctx @param {{connectorId: string, projectId: string, documentId: string}} at call it in the press: it may sign in */
    async function openFor(ctx, at) {
      try {
        await signIn.press(at.connectorId, async () => {
          await signIn.ensure(at.connectorId, {});
          const connector = await connectors.get(at.connectorId);
          const parts = await partsOf(connector);
          const one = await opencde.container(connector, at.projectId, at.documentId);
          await open(ctx, writerFor(ctx, at.connectorId, at.projectId), nodeFor(ctx, connector, at.projectId, one.data, parts));
        });
      } catch (err) { say(err); }
    }

    /** The server, the project and the document chosen in a dialog. @param {any} ctx @param {{what?: 'documents'|'requirements'}} [options] */
    async function pick(ctx, options = {}) {
      const servers = (await connectors.list()).filter((/** @type {any} */ c) => opencde.isOpenCde(c));
      if (!servers.length) { overlays.toast.show(t('cmd.server.off'), { kind: 'warn' }); return; }
      const s = { connector: servers.find((/** @type {any} */ c) => opencde.signedIn(c)) || servers[0], projects: /** @type {any[]|null} */ (null), projectId: '', rows: /** @type {any[]|null} */ (null), needs: /** @type {any[]|null} */ (null), filter: '', busy: false, error: '', parts: /** @type {string[]} */ ([]) };
      for (const c of servers) signIn.prepare(c.id);
      const body = h('div', { class: 'dm-stack', 'data-server-dialog': 'pick' }); let turn = 0; let finish = /** @type {(v: any) => void} */ (() => {}); let chosen = /** @type {any} */ (null);
      const run = async (/** @type {(here: () => boolean) => Promise<void>} */ work) => {
        const mine = ++turn; const here = () => mine === turn; s.busy = true; s.error = ''; draw();
        try { await work(here); } catch (err) { if (here()) s.error = String((err && /** @type {any} */ (err).message) || err); }
        if (here()) { s.busy = false; draw(); }
      };
      const readProject = (/** @type {() => boolean} */ here) => (async () => {
        s.rows = null; s.needs = null; if (!s.projectId) return;
        const project = s.projectId; const caps = await opencde.containersOf(s.connector);
        if (options.what === 'requirements') {
          if (!caps || !caps.parts.includes('requirements')) throw new Error(t('cde.actions.norequirements', { name: s.connector.name }));
          const list = await opencde.informationRequirements(s.connector, project); if (here()) s.needs = list; return;
        }
        const parts = await partsOf(s.connector); const list = await opencde.containersIn(s.connector, project);
        if (here()) { s.parts = parts; s.rows = list.map((/** @type {any} */ c) => nodeFor(ctx, s.connector, project, c, parts)).sort((/** @type {any} */ a, /** @type {any} */ b) => a.label.localeCompare(b.label, i18n.locale())); }
      })();
      const readServer = () => run(async (here) => {
        s.projects = null; s.rows = null; s.needs = null; if (!opencde.signedIn(s.connector)) return;
        const list = await opencde.projects(s.connector); if (!here()) return;
        s.projects = list; if (!list.some((/** @type {any} */ p) => p.project_id === s.projectId)) s.projectId = list.length ? list[0].project_id : '';
        draw(); await readProject(here);
      });
      const select = (/** @type {string} */ label, /** @type {any[]} */ list, /** @type {string} */ value, /** @type {string} */ attr, /** @type {(v: string) => void} */ change) => { const el = /** @type {any} */ (h('dm-select', { label, [attr]: '' })); el.options = list; el.value = value; el.addEventListener('change', () => change(el.value)); return el; };
      function listEl() {
        const words = s.filter.trim().toLocaleLowerCase(i18n.locale()); const hits = (s.rows || []).filter((x) => !words || (x.label + ' ' + x.sub).toLocaleLowerCase(i18n.locale()).includes(words));
        return h('div', { class: 'dm-stack-xs', 'data-server-pick-list': String(hits.length) },
          hits.slice(0, LISTED).map((x) => basic.button({ label: x.label, icon: 'file', variant: 'ghost', title: x.sub || x.label, 'data-server-pick-doc': x.at.doc, onClick: () => { chosen = x; finish(true); } })),
          hits.length > LISTED ? h('p', { class: 'dm-help dm-small', text: t('cde.actions.more', { n: i18n.formatNumber(hits.length - LISTED) }) }) : null,
          s.rows && !hits.length ? h('p', { class: 'dm-help', text: t(s.rows.length ? 'cde.actions.nohit' : 'opencde.files.none') }) : null);
      }
      function draw() {
        const signed = opencde.signedIn(s.connector); const held = h('div');
        const filter = /** @type {any} */ (h('dm-input', { label: t('cde.actions.filter'), 'data-server-pick-filter': '' })); filter.value = s.filter; filter.addEventListener('input', () => { s.filter = String(filter.value || ''); replace(held, listEl()); });
        if (s.rows) replace(held, listEl());
        replace(body,
          h('p', { class: 'dm-help', text: t(options.what === 'requirements' ? 'cde.actions.pick.requirements' : 'cde.actions.pick.hint') }),
          servers.length > 1 ? select(t('issues.source'), servers.map((/** @type {any} */ c) => ({ value: c.id, label: c.name })), s.connector.id, 'data-server-pick-server', (v) => { s.connector = servers.find((/** @type {any} */ c) => c.id === v); s.projectId = ''; s.filter = ''; void readServer(); }) : null,
          signed ? null : h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('places.server.signin'), icon: 'key-round', variant: 'primary', title: t('places.server.signin.tip', { name: s.connector.name }), 'data-server-pick-signin': '', onClick: () => signIn.press(s.connector.id, () => signIn.ensure(s.connector.id, {})).then(readServer, (/** @type {any} */ err) => { s.error = String((err && err.message) || err); draw(); }) })),
          signed && s.projects ? (s.projects.length ? select(t('opencde.project'), s.projects.map((p) => ({ value: p.project_id, label: p.name || p.project_id })), s.projectId, 'data-server-pick-project', (v) => { s.projectId = v; s.filter = ''; void run(readProject); }) : h('p', { class: 'dm-help', text: t('opencde.projects.none') })) : null,
          s.rows && s.rows.length > 10 ? filter : null, held,
          s.needs ? (s.needs.length ? h('ul', { class: 'dm-list', 'data-server-pick-requirements': String(s.needs.length) }, s.needs.map((r) => h('li', { text: [[r.code, r.title].filter(Boolean).join(' '), r.level, r.team && r.team.name ? r.team.name : '', r.check && r.check.kind ? serverPlace.checkText(r.check) : ''].filter(Boolean).join(' · ') }))) : h('p', { class: 'dm-help', text: t('places.server.requirements.none') })) : null,
          s.busy ? h('dm-progress', { indeterminate: true, label: t('cde.send.reading') }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null);
      }
      const answer = overlays.dialog.open({ title: t(options.what === 'requirements' ? 'cmd.server.requirements' : 'cmd.server.container'), help: HELP, body: (/** @type {(v: any) => void} */ f) => { finish = f; return body; }, actions: [{ label: t('common.close'), value: false }] });
      void readServer();
      await answer; turn++;
      if (chosen) await open(ctx, writerFor(ctx, s.connector.id, s.projectId), chosen);
    }

    return { open, openFor, pick, nodeFor };
  });
})();
