// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The committee's decision from the card *Granska lovmodellen*, written on the server's revision (P-547; Dataregium's F277 a): for a
 * model that is a version of a container on an OpenCDE server, the decision kept with the dataset goes to the revision that version
 * belongs to, on the person's press and after a dialog that says what is written and where. A revision that already has a decision
 * is read instead, and nothing is written; a server keeps one per revision, and signs it. Only a manager of the project may write it,
 * which is said before the question (G744), and the card keeps nothing of a decision that was refused (G743).
 *
 *   permitDecision.onServer(ds) -> boolean      permitDecision.write(ds, decision) -> Promise<kept|null>
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/permit-decision', ['ui/base', 'ui/overlays', 'ui/sign-in'], (base, overlays, signIn) => {
    const { h, t } = base;
    /** The card's outcomes as the server names them. */
    const OUTCOMES = { komplettering: 'supplement_requested', beviljat: 'granted', avslag: 'refused' };

    /** Whether the dataset is a version of a container that a decision can be written on. @param {any} ds */
    const onServer = (ds) => { const c = ds && ds.source && ds.source.cde; return !!(c && c.connectorId && c.projectId && c.documentId && Number(c.versionIndex)); };

    /** What is kept with the dataset of a decision the server has. */
    const keptOf = (got, rev, version) => ({ revision: String(rev.code || 'r' + (rev.number || '')), version, outcome: String(got.outcome || ''), caseNumber: String(got.case_number || '').slice(0, 100), date: String(got.decided_on || '').slice(0, 10), authority: String(got.authority || '').slice(0, 200), recorded: String(got.recorded_at || ''), signed: !!got.signature });

    /**
     * Write the decision on the revision of the dataset's version, or read the one that is there.
     * @param {any} ds the dataset, with `source.cde`
     * @param {{caseNumber: string, outcome: string, date: string, note?: string, authority: string}} decision as the card keeps it
     * @returns {Promise<{kept: any, had: boolean}|null>} what the server has now, and whether it was there before; null when the person cancelled
     */
    async function write(ds, decision) {
      const cde = ds.source.cde;
      const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
      // What is missing is said before anything is asked of the server.
      const body = opencde.decisionBody({ case_number: decision.caseNumber, outcome: OUTCOMES[decision.outcome], decided_on: decision.date, authority: decision.authority, note: decision.note });
      const connector = await signIn.ensure(cde.connectorId, { host: cde.host || '', opencde });
      const version = Number(cde.versionIndex);
      const read = () => Promise.all([opencde.container(connector, cde.projectId, cde.documentId), opencde.containerList(connector, cde.projectId, cde.documentId, 'revisions')]);
      const [box, revisions] = await read();
      if (!revisions) throw new Error(t('cde.decision.none'));
      const rev = revisions.find((r) => Array.isArray(r.version_indexes) && r.version_indexes.map(Number).includes(version));
      if (!rev) throw new Error(t('permitreview.server.norevision', { n: version }));
      if (rev.state === 'wip') throw new Error(t('permitreview.server.wip', { n: version }));
      const found = async () => { const got = await opencde.revisionDecision(connector, cde.projectId, cde.documentId, rev.revision_id); return got ? { kept: keptOf(got, rev, version), had: true } : null; };
      const had = await found();
      if (had) return had;
      // Only a manager records a decision: said here, not after the question (G744).
      if (!(await opencde.manages(connector, cde.projectId).catch(() => true))) throw new Error(t('permitreview.server.who'));
      const which = [rev.code || 'r' + rev.number, rev.status].filter(Boolean).join(' ');
      const facts = t('cde.decision.facts', { outcome: t('cde.decision.outcome.' + body.outcome), case: body.case_number, date: body.decided_on, authority: body.authority });
      const ok = await overlays.dialog.open({
        title: t('cde.decision.title', { name: String((box.data && box.data.title) || ds.name), revision: which }), help: 'anvandarguide#servern-i-hantera',
        body: h('div', { class: 'dm-stack-sm', 'data-permit-decision': String(rev.revision_id) }, h('p', { text: facts }), body.note ? h('p', { text: body.note }) : null,
          h('p', { class: 'dm-help', text: t('permitreview.server.version', { n: version, server: connector.name }) }), h('p', { class: 'dm-help', text: t('cde.decision.hint') })),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('cde.decision.go'), variant: 'primary', value: true, primary: true }],
      });
      if (ok !== true) return null;
      try {
        return { kept: keptOf(await opencde.recordDecision(connector, cde.projectId, cde.documentId, rev.revision_id, body, box.etag), rev, version), had: false };
      } catch (err) {
        // Somebody was first: theirs is the decision, and it is read.
        const theirs = err && err.status === 409 ? await found() : null;
        if (theirs) return theirs;
        if (err && err.status === 412) throw new Error(t('cde.container.stale'));
        throw err;
      }
    }
    return { OUTCOMES, onServer, write };
  });
})();
