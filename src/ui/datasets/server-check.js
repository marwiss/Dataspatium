// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A delivery to an OpenCDE server that comes while the file is being checked there (P-2427). Dataregium answers a container's move, a
 * version's publication and an information model's with 409, `reason` `checking` and Retry-After, and starts the check against the
 * project's IDS documents itself (`checks` with `ids`). The app says so, waits and asks again, until the person stops it.
 *
 * A check changes what the server counts of the requirements, and with it the container's ETag. Before each new try the containers are
 * therefore read again, and the new ETag is taken only when nothing else has changed since the person saw them: anything else keeps the old
 * ETag, which the server refuses. Requirements that turned out not to be met are never passed over: the delivery stops, and the person decides.
 *
 *   serverCheck.run(ui, opencde, { name, seen, read, sleep }, go) -> what go() gave, or an error whose words are for the person
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-check', ['ui/base', 'ui/i18n'], (base, i18n) => {
    const { t } = base;
    /** What the server says of a container but its requirements' count, for telling whether the check is all that has changed. @param {any} c */
    const face = (c) => JSON.stringify(c || null, (key, value) => (key === 'requirements_summary' ? undefined : value));
    const failedOf = (c) => Number(c && c.requirements_summary && c.requirements_summary.failed) || 0;
    const nameOf = (c) => String(c.information_id || c.title || c.document_id);

    /**
     * @param {any} ui the app's components (toast) @param {any} opencde the family
     * @param {{name: string, seen?: Array<{etag: string, data: any}>, read?: (documentId: string) => Promise<{etag: string, data: any}>, sleep?: any}} what
     *   `seen` the containers as the person saw them, whose ETags are put right here; `read` reads one of them again
     * @param {() => Promise<any>} go sends the delivery, under the ETags of `seen`
     */
    async function run(ui, opencde, what, go) {
      const stop = new AbortController(); const seen = what.seen || [];
      let told = /** @type {any} */ (null); let tries = 0;
      const again = async () => {
        const worse = [];
        for (const one of seen) {
          if (!what.read || !one.data) continue;
          const now = await what.read(one.data.document_id);
          if (face(now.data) !== face(one.data)) continue;
          if (failedOf(now.data) > failedOf(one.data)) worse.push(t('cde.check.unmet.item', { name: nameOf(now.data), n: failedOf(now.data) }));
          one.etag = now.etag; one.data = now.data;
        }
        if (worse.length) throw Object.assign(new Error(t('cde.check.unmet', { list: worse.join('; ') })), { kind: 'unmet' });
      };
      try {
        return await opencde.whenReady(async () => {
          if (tries++) await again();
          return go();
        }, {
          signal: stop.signal, sleep: what.sleep, only: (/** @type {any} */ err) => err.reason === 'checking',
          slow: (/** @type {number} */ n) => t('cde.check.slow', { name: what.name, n }),
          onAgain: (/** @type {any} */ err) => {
            if (told) return;
            told = ui.toast.show(t((err.checks || []).includes('ids') ? 'cde.check.waiting.ids' : 'cde.check.waiting', { name: what.name }),
              { kind: 'info', timeout: 0, action: { label: t('cde.check.stop'), title: t('cde.check.stop.tip'), onClick: () => stop.abort() } });
            told.setAttribute('data-server-check', '');
          },
        });
      } catch (err) {
        throw stop.signal.aborted ? Object.assign(new Error(t('cde.check.stopped', { name: what.name })), { kind: 'aborted' }) : err;
      } finally { if (told) told.remove(); }
    }

    /** Why the server refused a delivery (409 with `reason`), in the person's words; '' for another refusal. @param {any} err */
    function why(err) {
      if (!err || err.status !== 409 || !err.reason) return '';
      const checks = Array.isArray(err.checks) ? err.checks : [];
      if (err.reason === 'checking') return t(checks.includes('ids') ? 'cde.publication.err.checking.ids' : 'cde.publication.err.checking');
      if (err.reason === 'issues') {
        const names = checks.map((/** @type {string} */ x) => (i18n.has('cde.check.of.' + x) ? t('cde.check.of.' + x) : String(x)));
        return t('cde.publication.err.issues') + (names.length ? ' ' + t('cde.check.failed', { list: names.join(', ') }) : '');
      }
      return err.reason === 'already_published' ? t('cde.publication.err.already') : err.reason === 'unknown' ? t('cde.publication.err.unknown') : '';
    }
    return { run, why };
  });
})();
