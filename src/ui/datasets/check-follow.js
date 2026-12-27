// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A version that the server took in but has not checked in full yet (P-2679). Dataregium from 0.1.1 lets a clear change to a large model in
 * after a quick check, with `ifc_validation_status` `pending`, and the whole check may find errors afterwards. Such a version is never shown
 * as checked, and the person is told when errors were found. The server sends no word of it, so its metadata is asked sparsely: the first
 * time after about as long as the check takes (two seconds a megabyte), then with growing gaps up to a limit, only while the view that wants
 * to know is there and the page is seen, only with the consent kept for good and while signed in. Following never asks the person. Where the
 * yes was given for one time, the person gets a button to ask with instead (P-2714).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/check-follow', ['ui/base', 'data/ifc-validation', 'data/datasets', 'platform/consent', 'api/http'], (base, validation, datasets, consent, http) => {
    const { t, i18n } = base;
    /** In seconds: per megabyte, the first wait's least and most, the longest wait, how each grows, and when the app stops asking. */
    const LIMITS = { perMegabyte: 2, least: 5, first: 60, longest: 300, grows: 1.6, most: 2 * 3600 };
    /** The versions followed now, each once however many views want to know. @type {Map<string, {views: Set<any>, over: Promise<string>}>} */
    const followed = new Map();
    /** The first wait for a file, less what has gone already. @param {number} size bytes @param {number} [gone] seconds */
    const firstWait = (size, gone = 0) => Math.max(LIMITS.least, Math.min(LIMITS.first, (Number(size) || 0) / 1048576 * LIMITS.perMegabyte) - gone);
    /** Until the page is seen. */
    const seen = () => new Promise((resolve) => {
      if (!document.hidden) { resolve(true); return; }
      const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); resolve(true); } };
      document.addEventListener('visibilitychange', on);
    });

    /** Keeps what the server said with the dataset, when it still stands on that version. @param {string} datasetId @param {any} cde @param {any} said */
    async function keep(datasetId, cde, said) {
      const ds = datasetId ? await datasets.get(datasetId).catch(() => null) : null;
      const now = ds && ds.source && ds.source.cde;
      if (now && String(now.documentId) === String(cde.documentId) && Number(now.versionIndex) === Number(cde.versionIndex)) await validation.record(datasetId, 'server', said);
    }
    /** The result in words. @param {any} what @param {any} said */
    const words = (what, said) => (said.status === 'issues' ? t('validation.follow.issues', { name: what.name, version: String(what.cde.versionIndex), n: Number(said.issues) || 0 })
      : t('validation.follow.over', { name: what.name, version: String(what.cde.versionIndex), status: said.status ? t('validation.status.' + said.status, { n: i18n.formatNumber(said.issues || 0) }) : t('validation.status.none') }) + (said.reason ? ' ' + validation.reasonWords(said.reason) : ''));
    /** Errors are told until the person puts the word away; a check without them goes to the log. @param {any} ctx @param {any} what @param {any} said */
    function tell(ctx, what, said) {
      const text = words(what, said); const bad = said.status === 'issues';
      ctx.shell.log(text, bad ? 'warn' : 'info');
      if (!bad) return;
      const el = ctx.ui.toast.show(text, { kind: 'warn', timeout: 0, action: what.datasetId ? { label: t('validation.follow.show'), title: t('validation.follow.show.tip'), onClick: () => { ctx.store.set({ selectedId: what.datasetId, openCheck: { datasetId: what.datasetId, check: 'validation' } }); ctx.shell.activate('kontrollera'); } } : undefined });
      if (el && el.setAttribute) el.setAttribute('data-check-follow', 'issues');
    }

    /**
     * Follow a version's check until it is over. Two views that want the same are one follower, and it is told once.
     * @param {any} ctx @param {any} opencde @param {any} connector
     * @param {{cde: {documentId: string, versionIndex: number}, name: string, datasetId?: string, size?: number, since?: string, alive: () => boolean, onOver?: (said: any, words: string) => void, sleep?: any}} what
     *   `alive` whether the view is still there, `since` when the check was first seen going, `sleep` for tests
     * @returns {Promise<string>} the status it ended with, or why the asking stopped: `gone`, `late`, `signin` or `refused`
     */
    function follow(ctx, opencde, connector, what) {
      const key = `${connector.id}|${what.cde.documentId}|${what.cde.versionIndex}`; const had = followed.get(key);
      if (had) { had.views.add(what); return had.over; }
      const views = new Set([what]); const sleep = what.sleep || http.sleep;
      const run = async () => {
        const begun = Date.now(); let waited = 0;
        let wait = firstWait(what.size || 0, what.since ? Math.max(0, (begun - Date.parse(what.since)) / 1000) || 0 : 0);
        for (;;) {
          await sleep(wait * 1000); waited += wait;
          await seen();
          for (const v of views) if (!v.alive()) views.delete(v);
          if (!views.size) return 'gone';
          if (waited > LIMITS.most) return 'late';
          if ((await consent.state('opencde')) !== 'granted' || !opencde.signedIn(connector)) return 'signin';
          let said = null;
          try { said = await validation.askServer(opencde, connector, what.cde); } catch (err) {
            D.log('check-follow', err);
            if (err && [401, 403, 404].includes(err.status)) return 'refused';
          }
          if (said && said.status !== 'pending') {
            await keep(String(what.datasetId || ''), what.cde, said);
            tell(ctx, what, said);
            for (const v of views) if (v.onOver) { try { v.onOver(said, words(what, said)); } catch (err) { D.log('check-follow', err); } }
            return String(said.status || 'none');
          }
          wait = Math.min(LIMITS.longest, wait * LIMITS.grows);
        }
      };
      const over = run().finally(() => { followed.delete(key); });
      followed.set(key, { views, over });
      return over;
    }

    /** Whether the app asks again by itself: the consent is kept for good and the person is signed in. @param {any} opencde @param {any} connector */
    const byItself = async (opencde, connector) => (await consent.state('opencde')) === 'granted' && opencde.signedIn(connector);
    /**
     * Asks the server once, at the person's press; the consent is asked for as with any other request. What is still going on stays waiting.
     * @param {any} ctx @param {any} opencde @param {any} connector @param {any} what as follow's @returns {Promise<{status: string, text: string}>}
     */
    async function askOnce(ctx, opencde, connector, what) {
      const said = await consent.during(() => validation.askServer(opencde, connector, what.cde));
      if (said.status === 'pending') return { status: 'pending', text: t('validation.follow.still') };
      await keep(String(what.datasetId || ''), what.cde, said);
      tell(ctx, what, said);
      return { status: String(said.status || ''), text: words(what, said) };
    }
    /** The word and the button in a notice that stays, for a view without a place of its own for them. @param {any} ctx @param {any} opencde @param {any} connector @param {any} what @param {string} text */
    function offer(ctx, opencde, connector, what, text) {
      const ask = async () => {
        try {
          const got = await askOnce(ctx, opencde, connector, what);
          if (got.status === 'pending') offer(ctx, opencde, connector, what, got.text); else if (got.status !== 'issues') ctx.ui.toast.show(got.text, { kind: 'info', timeout: 8000 });
        } catch (err) { D.log('check-follow', err); offer(ctx, opencde, connector, what, text + ' ' + String((err && /** @type {any} */ (err).message) || err)); }
      };
      const el = ctx.ui.toast.show(text, { kind: 'info', timeout: 0, action: { label: t('validation.follow.ask'), title: t('validation.follow.ask.tip'), onClick: () => { void ask(); } } });
      if (el && el.setAttribute) el.setAttribute('data-check-follow', 'ask');
    }

    /**
     * After a version went up: one the server has not checked in full is kept as waiting and followed.
     * @param {any} ctx @param {any} opencde @param {any} connector @param {any} version what the upload gave (`checking` {size}) @param {any} what as follow's, `cde.documentId` as known
     * @returns {Promise<string>} the sentence that says so, '' when nothing waits
     */
    async function sent(ctx, opencde, connector, version, what) {
      if (!version || !version.checking) return '';
      const cde = { documentId: String((what.cde && what.cde.documentId) || version.document_id || ''), versionIndex: Number(version.version_index) || 1 };
      await keep(String(what.datasetId || ''), cde, { status: 'pending', issues: null, idsUntried: 0, of: validation.versionOf(cde) });
      follow(ctx, opencde, connector, Object.assign({}, what, { cde, size: version.checking.size })).catch((err) => D.log('check-follow', err));
      return t('validation.follow.waits');
    }
    return { LIMITS, firstWait, follow, sent, byItself, askOnce, offer, following: (/** @type {any} */ connector, /** @type {any} */ cde) => followed.has(`${connector.id}|${cde.documentId}|${cde.versionIndex}`) };
  });
})();
