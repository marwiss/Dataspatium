// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The cards of Hantera's page Servrar about one's own work (P-168, P-355): *Ditt arbete*, every working copy of a server's document
 * with the version it builds on and how it stands (data/work-copies), which also shows without the net; *Hämta in det senaste* joins a
 * model with the server's latest version, and conflicts open in Jämför versioner; and *Nytt på servern*, the notices of new versions and
 * answers (data/server-watch), with the switch per server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/work-copies', ['ui/base', 'ui/basic', 'ui/icons', 'data/work-copies', 'data/server-watch', 'data/datasets', 'api/families/opencde', 'ui/sign-in'], (base, basic, icons, work, serverWatch, datasets, opencde, signing) => {
    const { h, t, i18n, replace } = base;
    const KINDS = { conflict: 'error', both: 'warn', newer: 'warn', changed: 'info', same: 'ok', unchecked: null };

    /** Reads the sources whose sign-in may come with a press (ui/sign-in), when the page or dialog with the button is drawn. Nothing is asked. @param {string[]} ids */
    const beforeSignIn = async (ids) => { for (const id of new Set(ids)) await signing.prepare(id, true); };
    /**
     * The sign-in at the press that needs it (P-166): called first in the click. Nothing happens when the person is signed in already.
     * @param {string} connectorId @param {string} [host] the server's name, for the message when its source is gone
     */
    async function signIn(connectorId, host = '') {
      if (opencde.signedIn({ id: connectorId })) return;
      if (work.offline()) throw new Error(t('work.err.offline'));
      await signing.press(connectorId, () => signing.ensure(connectorId, { host }));
    }

    /**
     * Join a copy with the server's latest and say what came of it; what a table needs the person for is asked on the way
     * (ui/datasets/table-join). @param {any} ctx @param {string} id @param {string} name @param {string} [document] the other home's, joined without changing home (P-2302) @returns {Promise<any>} data/work-copies join's answer
     */
    async function joinHere(ctx, id, name, document) {
      let r = await work.join(id, document ? { document } : {});
      if (r.table) r = await D.require('ui/datasets/table-join').settle(ctx, id, name, r);
      tell(ctx, name, r, id, document);
      return r;
    }
    /**
     * What a join gave, said to the person; conflicts open Jämför versioner. @param {any} ctx @param {string} name @param {any} r of data/work-copies join @param {string} id @param {string} [document]
     */
    function tell(ctx, name, r, id, document) {
      const key = r.state === 'key' ? (r.keys.length ? 'tablejoin.stopped' : 'tablejoin.nokey') : r.table && r.state === 'conflicts' ? 'tablejoin.conflicts' : 'work.join.' + r.state;
      const words = t(key, { name, n: r.conflicts.length, from: String(r.from), to: String(r.to) }) + (r.state === 'joined' && r.drafts ? ' ' + t('work.join.drafts') : '') + (r.note ? ' ' + r.note : '') + (r.saved ? ' ' + t('work.join.saved', { name: r.saved }) : '');
      ctx.ui.toast.show(words, { kind: r.state === 'joined' || r.state === 'same' ? 'ok' : 'warn', timeout: 10000 });
      ctx.shell.log(`${name}: ${words}`, r.state === 'joined' || r.state === 'same' ? 'ok' : 'warn');
      if (r.state === 'conflicts' && !r.table) openConflicts(ctx, id, { to: r.to, details: r.conflicts, picks: r.picks }, document);
    }
    /** Jämför versioner on the conflicts of a copy; a table's in a dialog of their own. @param {any} ctx @param {string} id @param {{to: number, details: any[], picks?: Record<string, string>}} conflict @param {string} [document] */
    async function openConflicts(ctx, id, conflict, document) {
      if (/** @type {any} */ (conflict).table) {
        const name = String(((await datasets.get(id)) || {}).name || '');
        const r = await D.require('ui/datasets/table-join').open(ctx, id, name);
        if (r) tell(ctx, name, r, id);
        return;
      }
      D.require('data/open-in').open(ctx, id, { openModelCompare: { datasetId: id, conflict: { join: true, latest: conflict.to, clashes: conflict.details, picks: conflict.picks || {}, ...(document ? { document } : {}) } } });
    }

    /**
     * The server's latest version in the model's place, an undoable step: steps not sent are told first, and the model with them is
     * kept as a version (P-166). @param {any} ctx @param {any} connector @param {any} ds @param {any} version a DocumentVersion
     * @returns {Promise<boolean>} false when the person kept the model as it is
     */
    async function takeLatest(ctx, connector, ds, version) {
      const n = String(version.version_number || version.version_index);
      const f = await work.facts((await datasets.get(ds.id)) || ds);
      const steps = f ? f.steps + f.drafts : 0;
      if (steps) {
        if (!(await ctx.ui.dialog.confirm(t('work.adopt.confirm', { n, steps }), { okLabel: t('cde.adopt.version', { n }) }))) return false;
        await datasets.snapshot(ds.id, t('work.saved.adopt', { version: n }));
      }
      const { ownNames = '' } = await opencde.adoptStored(connector, ds.id, version) || {};
      const text = [t('cde.adopted.version', { n }), ownNames].filter(Boolean).join(' ');
      ctx.shell.log(text, 'ok'); ctx.ui.toast.show(text, { kind: 'ok' });
      return true;
    }

    /** A copy's state as a badge. @param {any} f data/work-copies facts */
    const badge = (f) => h('dm-badge', { kind: KINDS[f.state], text: t('work.state.' + f.state, { n: f.state === 'conflict' ? f.seen.conflict.n : f.seen ? f.seen.number || String(f.seen.latest) : '' }) });
    /** What has been done here since the copy was fetched. @param {any} f */
    const stepsText = (f) => [f.steps ? t('work.steps', { n: f.steps }) : '', f.drafts ? t('work.drafts', { n: f.drafts }) : ''].filter(Boolean).join(' · ');

    /** @param {any} ctx shell context @returns {{el: HTMLElement, load: () => Promise<void>, state: any}} */
    function create(ctx) {
      const { ui, store, shell } = ctx;
      const s = { copies: /** @type {any[]} */ ([]), news: /** @type {any[]} */ ([]), busy: '', error: '', loaded: false };
      const el = h('div', { class: 'dm-stack', 'data-work': '' });
      const mine = () => store.get().datasets.filter((d) => work.documentOf(d));
      async function load() {
        // The sources first: no button stands here before its sign-in window can open in the press itself (P-1215).
        const reading = beforeSignIn(mine().map((d) => String(work.documentOf(d).connectorId))).catch((err) => { D.log('work-copies', err); });
        const [copies, news] = await Promise.all([work.list(mine()), serverWatch.pending(), reading]);
        s.copies = copies; s.news = news; s.loaded = true; draw();
      }
      async function step(name, fn) {
        if (s.busy) return;
        s.busy = name; s.error = ''; draw();
        try { await fn(); } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        s.busy = '';
        await load();
      }
      const check = () => step('check', async () => {
        // Signed in on one of the servers is enough to ask it; the others are then named.
        const ids = Array.from(new Set(mine().map((d) => String(work.documentOf(d).connectorId))));
        if (ids.length && !ids.some((id) => opencde.signedIn({ id }))) await signIn(ids[0]);
        const r = await work.check(mine()); if (r.errors.length) throw new Error(Array.from(new Set(r.errors)).join(' ')); });
      const join = (f) => step('join:' + f.id, async () => { await signIn(f.connectorId); await joinHere(ctx, f.id, f.name); });
      const send = (f) => step('send:' + f.id, async () => {
        await signIn(f.connectorId);
        await D.ensure(['cde', 'dela']);
        await D.require('ui/datasets/server-send').create(ctx).newVersionOf(await datasets.get(f.id));
      });

      function row(f) {
        const net = !work.offline();
        const facts = [f.host, f.project, t('work.base', { n: String(f.base) }) + (f.seen && f.seen.commit ? ` (${f.seen.commit.slice(0, 12)})` : ''),
          stepsText(f),
          f.seen && f.seen.checkedAt ? t('work.checked', { when: i18n.formatDateTime(f.seen.checkedAt) }) : ''].filter(Boolean).join(' · ');
        const newer = f.state === 'both' || f.state === 'newer';
        return h('li', { class: 'dm-row-wrap', 'data-work-copy': f.id, 'data-work-state': f.state },
          h('span', { class: 'dm-grow dm-stack-xs' }, h('span', { text: f.name }), h('span', { class: 'dm-help dm-xs', text: facts }), f.seen && f.seen.error ? h('span', { class: 'dm-warn dm-xs', text: f.seen.error }) : null),
          badge(f),
          f.state === 'conflict' ? ui.button({ label: t('work.conflicts'), icon: 'git-branch', size: 'sm', title: t('work.conflicts.tip'), 'data-work-conflicts': '', onClick: async () => { await openConflicts(ctx, f.id, f.seen.conflict); if (f.table) await load(); } }) : null,
          newer && f.mergeable ? ui.button({ label: t('work.join'), icon: 'combine', size: 'sm', title: t('work.join.tip'), disabled: !net || !!s.busy, loading: s.busy === 'join:' + f.id, 'data-work-join': '', onClick: () => join(f) }) : null,
          f.state === 'changed' ? ui.button({ label: t('cde.container.version'), icon: 'upload', size: 'sm', title: t(net ? 'cde.container.version.tip' : 'work.err.offline'), disabled: !net || !!s.busy, loading: s.busy === 'send:' + f.id, 'data-work-send': '', onClick: () => send(f) }) : null,
          f.mergeable && !f.table ? ui.button({ label: t('takealong.open'), icon: 'package', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('takealong.open.tip'), 'data-work-take': '', onClick: () => D.require('ui/datasets/take-along').open(ctx, f) }) : null,
          ui.button({ label: t('samefile.open'), icon: 'copy', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('samefile.open.tip'), 'data-work-same': '', onClick: async () => { await D.require('ui/datasets/same-file').open(ctx, f); await load(); } }),
          ui.button({ title: t('tip.open.dataset'), label: t('servers.dataset.open'), icon: 'chevron-right', size: 'sm', variant: 'ghost', onClick: () => store.set({ selectedId: f.id }) }));
      }
      function newsRow(n) {
        const where = n.kind !== 'answer' ? null : store.get().datasets.find((d) => d.kind === 'model' && d.source && d.source.cde && d.source.cde.connectorId === n.connectorId && d.source.cde.projectId === n.projectId);
        const words = n.kind === 'changed' ? t('work.news.changed', { name: n.name }) : n.kind === 'version' ? t('work.news.version', { name: n.name, number: String(n.number || n.version) }) : t('work.news.answer', { name: n.name, who: String(n.author || '?'), when: i18n.formatDateTime(n.at) });
        return h('li', { class: 'dm-row-wrap', 'data-work-news': n.id }, icons.icon(n.kind === 'version' ? 'history' : n.kind === 'changed' ? 'upload' : 'message-square', 16), h('span', { class: 'dm-grow', text: words }),
          n.kind !== 'answer' ? ui.button({ title: t('tip.open.dataset'), label: t('servers.dataset.open'), icon: 'chevron-right', size: 'sm', variant: 'ghost', onClick: () => store.set({ selectedId: n.datasetId }) }) : null,
          where ? ui.button({ label: t('issues.title'), icon: 'message-square', size: 'sm', title: t('cde.issues.hint'), 'data-work-issue': '', onClick: () => { D.require('data/open-in').open({ store, shell }, where.id, { openModelIssues: { datasetId: where.id } }); } }) : null,
          ui.button({ label: t('work.news.done'), icon: 'check', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('work.news.done'), 'data-work-news-done': '', onClick: async () => { await serverWatch.dismiss(n.id); await load(); } }));
      }
      function draw() {
        const net = !work.offline();
        replace(el,
          s.news.length ? h('div', { class: 'dm-card dm-stack-sm', 'data-work-newscard': '' }, h('h3', { text: t('work.news.title') }), h('ul', { class: 'dm-stack-xs' }, s.news.map(newsRow))) : null,
          s.copies.length ? h('div', { class: 'dm-card dm-stack-sm', 'data-work-card': '' },
            h('div', { class: 'dm-row-wrap' }, h('h3', { class: 'dm-grow', text: t('work.title') }), ui.button({ label: t('cde.check'), icon: 'refresh-cw', size: 'sm', title: t(net ? 'work.check.tip' : 'work.err.offline'), disabled: !net || !!s.busy, loading: s.busy === 'check', 'data-work-check': '', onClick: check })),
            net ? null : h('p', { class: 'dm-warn dm-small', role: 'status', 'data-work-offline': '', text: t('work.offline') }),
            h('ul', { class: 'dm-stack-sm' }, s.copies.map(row)),
            s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null) : null);
      }
      // The net comes or goes while the page shows: the buttons follow, and nothing is asked of a server by itself.
      const net = () => { if (el.isConnected) draw(); else { globalThis.removeEventListener('online', net); globalThis.removeEventListener('offline', net); } };
      globalThis.addEventListener('online', net); globalThis.addEventListener('offline', net);
      return { el, load, state: s };
    }
    /** The switch *Säg till* of one server. @param {any} ctx @param {any} connector @returns {HTMLElement} */
    function watchSwitch(ctx, connector) {
      const el = /** @type {any} */ (h('dm-switch', { label: t('work.watch'), title: t('work.watch.tip'), 'data-server-watch': connector.id }));
      serverWatch.isOn(connector.id).then((on) => { el.checked = on; });
      el.addEventListener('change', async () => {
        const on = !!el.checked;
        try { await serverWatch.setOn(connector, on); } catch (err) { el.checked = !on; ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      });
      return el;
    }
    return { create, watchSwitch, beforeSignIn, signIn, joinHere, takeLatest, tell, openConflicts, badge, stepsText };
  });
})();
