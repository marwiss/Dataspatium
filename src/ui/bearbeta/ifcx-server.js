// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC5 model that comes from a server (P-840), in the inspector: the version both have, one's own changes that have not been sent,
 * those that wait for an answer, and the two things to do: fetch what others have made, and send one's own. Only a press sends anything.
 * Where both have changed the same the choices are asked for layer by layer, in the dialog of a change taken in (ui/bearbeta/ifcx-receive).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifcx-server', ['ui/base', 'ui/bearbeta/ifcx-receive'], (base, receive) => {
    const { h, t, i18n } = base;
    const lib = () => D.ensure(['cde', 'ifcx'], () => D.require('api/families/opencde-ifcx'));
    const read = async (id) => (await lib()).state(id);
    let busy = false;

    /** Run it, and again with the choices when both have changed the same. */
    async function through(ctx, id, run) {
      /** @type {any} */ let given;
      // Asked again only when somebody has changed the same once more meanwhile.
      for (;;) try { return await run(given); } catch (err) {
        if (err.code !== 'version_conflict' || !err.meetings) throw err;
        const store = D.require('data/ifcx-store'); /** @type {Record<string, any>} */ const picks = {};
        for (const m of err.meetings) {
          const ids = m.conflicts.flatMap((c) => [c.path].concat(c.part === 'attributes' ? [] : [c.base, c.theirs, c.ours].map((x) => x.value).filter((v) => typeof v === 'string')));
          const chosen = await receive.choose(ctx, await receive.withUnder(id, m.layer, m.conflicts), await store.names(id, ids));
          if (!chosen) return null;
          picks[m.layer] = chosen;
        }
        given = { at: err.at, layers: picks };
      }
    }
    /** @param {{ui: any, shell: any}} ctx @param {string} id @param {(lib: any, picks: any) => Promise<any>} run @param {(got: any) => string} words */
    async function act(ctx, id, run, words) {
      const { ui, shell } = ctx;
      if (busy) return;
      busy = true; let offer = false;
      try {
        const from = await lib(); const got = await through(ctx, id, (picks) => run(from, picks));
        const said = got ? words(got) : t('ifcxserver.not'); ui.toast.show(said, { kind: got ? 'ok' : 'info' }); shell.log(said, got ? 'ok' : 'info');
      } catch (err) {
        const said = String((err && err.message) || err); shell.log(said, 'error');
        // One who may see the layer but not change it can propose the change, where the server takes proposals.
        const can = err.status === 403 ? await from403(id) : null;
        offer = !!(can && can.proposals && await ui.dialog.confirm(`${said} ${t('ifcxserver.propose.ask')}`, { okLabel: t('ifcxserver.propose'), careful: true }));
        if (!can || !can.proposals) ui.toast.show(said, { kind: 'error', timeout: 8000 });
      } finally { busy = false; }
      if (offer) await act(ctx, id, (from, picks) => from.send(id, { picks, proposal: true }), sentWords);
    }
    /** Send one's own, when the review before sharing has let them go. */
    async function sendOwn(ctx, id, server) {
      if (busy) return;
      try {
        const review = await D.ensure(['share'], () => D.require('ui/share/review')); const got = await review.ifcxChanges(ctx, { changes: await (await lib()).outgoing(id), server });
        if (!got) return;
        for (const n of got.silent) await D.require('data/ifcx-store').setMessage(id, n, '');
      } catch (err) { ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 }); return; }
      await act(ctx, id, (from, picks) => from.send(id, { picks }), sentWords);
    }
    const from403 = async (id) => { try { const from = await lib(); const s = await from.state(id); return s && s.connector ? await from.offered(s.connector) : null; } catch (_err) { return null; } };
    const number = (n) => ({ n, shown: i18n.formatNumber(n) });
    const listed = (names) => i18n.listOf(names);
    /**
     * What came of a fetch: versions, and that they are joined with one's own changes (`own`: how many lie after the server's), layers,
     * their order, and layers the server no longer shows.
     */
    const cameWords = (r) => [r.came ? t('ifcxserver.came', number(r.came)) : '', r.came ? (r.own ? t('ifcxserver.merged', { n: i18n.formatNumber(r.own) }) : t('ifcxserver.taken')) : '', r.added ? t('ifcxserver.added', { n: r.added.length, names: listed(r.added) }) : '', r.moved ? t('ifcxserver.moved') : '', r.lost ? t('ifcxserver.lost', { n: r.lost.length, names: listed(r.lost) }) : ''].filter(Boolean).join(' ') || t('ifcxserver.came.none');
    const sentWords = (r) => [r.sent ? t('ifcxserver.sent', number(r.sent)) : '', r.proposed ? t('ifcxserver.proposed', number(r.proposed)) : '', r.came || r.added || r.moved || r.lost ? cameWords(Object.assign({ own: r.sent + (r.proposed || 0) }, r)) : ''].filter(Boolean).join(' ') || t('ifcxserver.sent.none');

    /** When the words about a model's versions were last read from its server, and how long they are as good as new, in ms. @type {Map<string, number>} */
    const readAt = new Map(); const FRESH = 60000;
    /** Versions with what is written about them on the server, as it was last read. @param {string} id @param {any[]} versions */
    const written = (id, versions) => { const words = D.has('api/families/opencde-ifcx') ? D.require('api/families/opencde-ifcx').wordsOf(id) : new Map(); return words.size ? versions.map((v) => (!v.message && words.has(v.version) ? Object.assign({}, v, { message: words.get(v.version) }) : v)) : versions; };
    /**
     * Read them anew, when the history is shown: only from a server the person is signed in to and has let the app speak with, so that nothing
     * is asked. @param {string} id @returns {Promise<boolean>} whether they are read now
     */
    async function listen(id) {
      if (performance.now() - (readAt.has(id) ? Number(readAt.get(id)) : -Infinity) < FRESH) return false;
      const from = await lib(); const s = await from.state(id);
      if (!s || !s.connector || !D.require('api/families/opencde').signedIn(s.connector) || await D.require('platform/consent').state('opencde') !== 'granted') return false;
      readAt.set(id, performance.now());
      try { await from.messages(id); return true; } catch (err) { D.log('ifcx-server', 'the words about the versions were not read', err); return false; }
    }
    /** The section. @param {{state: any, ctx: {ui: any, shell: any}, id: string}} o `state` as api/families/opencde-ifcx gives it */
    function section(o) {
      const { ui } = o.ctx; const s = o.state; const name = s.connector ? s.connector.name : t('ifcxserver.gone');
      return { id: 'server', title: t('ifcxserver.title'), tip: t('ifcxserver.tip'), content: [
        h('p', { class: 'dm-help', text: t('ifcxserver.at', { server: name, n: s.version }) }),
        h('p', { 'data-ifcx-unsent': String(s.unsent.length), text: s.unsent.length ? t('ifcxserver.unsent', number(s.unsent.length)) : t('ifcxserver.unsent.none') }),
        s.proposed.length ? h('p', { 'data-ifcx-proposed': String(s.proposed.length), text: t('ifcxserver.waiting', number(s.proposed.length)) }) : null,
        s.remote.hidden ? h('p', { class: 'dm-help', 'data-ifcx-unseen': String(s.remote.hidden), text: t('ifcxserver.unseen', number(s.remote.hidden)) }) : null,
        (s.remote.lost || []).length ? h('p', { class: 'dm-help', 'data-ifcx-lost': String(s.remote.lost.length), text: t('ifcxserver.lost', { n: s.remote.lost.length, names: listed(s.remote.lost.map((x) => (s.remote.names || {})[x] || x)) }) }) : null,
        s.connector ? h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('ifcxserver.fetch'), icon: 'download', size: 'sm', title: t('ifcxserver.fetch.tip'), 'data-ifcx-server': 'fetch', onClick: () => act(o.ctx, o.id, async (from, picks) => { const r = await from.fetchNew(o.id, picks); const now = r.came ? await from.state(o.id) : null; return Object.assign({}, r, { own: now ? now.unsent.length + now.proposed.length : 0 }); }, cameWords) }),
          ui.button({ label: t('ifcxserver.send'), icon: 'upload', size: 'sm', disabled: !s.unsent.length, title: t('ifcxserver.send.tip'), 'data-ifcx-server': 'send', onClick: () => sendOwn(o.ctx, o.id, name) })) : null] };
    }
    return { read, section, sentWords, cameWords, written, listen };
  });
})();
