// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Granska lovmodellen* in Kontrollera (PLAN 28.8, L4; B-106 C3) for a model received as an application's package
 * (io/importers/permit-package): what the package holds and whether every file matches its checksum, what the applicant's report said,
 * the drawings and the report to save, what has changed since an earlier submission of the same application (data/model-diff on
 * GlobalId), and the committee's decision with its case number, kept with the dataset (`source.permit.decision`). The same checks as
 * the applicant's (Redo för bygglov, Pröva mot detaljplanen, Regler med paragraf) are the cards below it on the same version; remarks
 * on elements are issues (BCF). What is missing goes into a draft of the order to complete the application (ui/kinds/permit-request), and the last day to decide is counted
 * from the days of the case (ui/kinds/permit-time). The card marks the steps of the process guide's committee review. Nothing is sent by itself: when the
 * model is a version on an OpenCDE server the decision is written there on the person's press (ui/kinds/permit-decision).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/permit-review-card', ['ui/base', 'data/model-diff', 'ui/bearbeta/compare-progress', 'data/datasets', 'data/dataset-files', 'ui/kinds/permit-decision', 'ui/kinds/permit-request', 'ui/kinds/permit-time', 'ui/sign-in', 'data/permit-tried'], (base, modelDiff, compareProgress, datasets, dsFiles, permitDecision, permitRequest, permitTime, signIn, permitTried) => {
    const { h, t, i18n, replace } = base;
    const OUTCOMES = ['komplettering', 'beviljat', 'avslag', 'avvisning'];
    /** Elements named per list. */
    const SHOWN = 5;
    const mark = (id, step, info) => D.require('data/process-guide').mark(id, step, info).catch((err) => D.log('permit-review', err));

    /** Points of a model whose places on the map tell whether it is moved or turned (its own metres). */
    const PROBES = [[0, 0], [20, 0], [0, 20]];
    /**
     * How far a model lies from where the other one lies, in plan and in height (metres), from their georeferences: the elements are
     * the same when only the conversion to the map has changed, but the building is not where it was. Null when one has no place.
     * @param {string} id @param {string} other @returns {Promise<{plan: number, height: number|null}|null>}
     */
    async function movedOf(id, other) {
      const links = D.require('data/model-links'); const planCheck = D.require('data/plan-check');
      const [a, b] = (await Promise.all([links.headOf(id), links.headOf(other)])).map((head) => (head ? planCheck.placementOf(head) : null));
      if (!a || !b) return null;
      const plan = Math.max(...PROBES.map(([x, y]) => { const p = a.toTM(x, y); const q = b.toTM(x, y); return Math.hypot(p[0] - q[0], p[1] - q[1]); }));
      return Number.isFinite(plan) ? { plan, height: a.z0 !== null && b.z0 !== null ? a.z0 - b.z0 : null } : null;
    }

    /** True when the dataset came as an application's package. @param {any} ds */
    const isReceived = (ds) => !!(ds && ds.source && ds.source.permit && ds.source.permit.format);

    /** @param {any} ctx @param {any} ds the model dataset @returns {HTMLElement|null} */
    function card(ctx, ds) {
      if (!isReceived(ds)) return null;
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'permit-review' }); const progress = compareProgress.create();
      const st = { permit: ds.source.permit, attachments: /** @type {any[]} */ ([]), earlier: /** @type {any[]|null} */ (null), against: '', busy: false, diff: /** @type {any} */ (null), moved: /** @type {{plan: number, height: number|null}|null} */ (null), error: '', saved: false, sending: false, noCase: false, serverError: '', serverNote: '', asked: '',
        /** What this app has tried on this computer, and not only what the dataset's file says (data/permit-tried); null until it is read. @type {{files: boolean, decision: boolean}|null} */ tried: null };
      /** The decision that was saved here. */
      const decidedHere = () => (st.tried && st.tried.decision && st.permit.decision) || null;
      /** What was tried here, read once; what the person presses before it is known waits for it. @type {Promise<void>} */
      const known = permitTried.of(ds).catch((err) => { D.log('permit-review', err); return { files: false, decision: false }; }).then((got) => { st.tried = got; showDecision(); });
      async function load() {
        try { st.attachments = await dsFiles.list(ds.id, 'bilaga'); } catch (err) { D.log('permit-review', err); }
        try {
          const all = await datasets.list();
          st.earlier = all.filter((d) => d.id !== ds.id && isReceived(d)).sort((a, b) => String(b.source.permit.received).localeCompare(String(a.source.permit.received)));
          if (!st.against && st.earlier.length) st.against = st.earlier[0].id;
        } catch (err) { st.earlier = []; D.log('permit-review', err); }
        await known;
        if (st.tried.files) mark(ds.id, 'receive', { ok: !!st.permit.ok });
        timing.draw();
        draw();
      }
      async function save(a) {
        const got = await dsFiles.read(ds.id, a.name, 'bilaga');
        if (!got) return;
        const files = ctx.services.files;
        const name = a.name.split('/').pop() || a.name;
        files.download(await D.require('platform/turns').blob(got.bytes, got.type), files.safeName(name.replace(/\.[^.]+$/, ''), (/\.([^.]+)$/.exec(name) || ['', 'bin'])[1]));
      }
      async function compare() {
        if (st.busy || !st.against) return;
        const before = { diff: st.diff, moved: st.moved }; const signal = progress.begin(); progress.say(t('compare.reading'));
        st.busy = true; st.error = ''; st.diff = null; st.moved = null; draw();
        try {
          st.diff = await modelDiff.diff(ds.id, { datasetId: st.against }, { signal, onProgress: progress.tell });
          st.moved = await movedOf(ds.id, st.against).catch((err) => { D.log('permit-review', err); return null; });
          mark(ds.id, 'changes', { ok: null });
        } catch (err) { if (signal.aborted) Object.assign(st, before); else st.error = String((err && err.message) || err); }
        progress.end(); st.busy = false; draw();
      }
      /** *Spara beslutet*: without a case number it is asked for first, and saved without one when the person says so (G518). */
      async function press(anyway) {
        await known;
        if (!anyway && !String(fields.caseNumber.value || '').trim()) { st.noCase = true; draw(); fields.caseNumber.focus(); return; }
        await decide(decisionOf());
      }
      /** The decision as it stands in the fields. */
      function decisionOf() {
        const had = decidedHere() || {};
        const decision = { caseNumber: String(fields.caseNumber.value || '').trim().slice(0, 80), outcome: OUTCOMES.includes(fields.outcome.value) ? fields.outcome.value : OUTCOMES[0],
          date: String(fields.date.value || '').trim().slice(0, 10), note: String(fields.note.value || '').trim().slice(0, 2000), at: new Date().toISOString() };
        const authority = fields.authority ? String(fields.authority.value || '').trim().slice(0, 200) : String(had.authority || '');
        return Object.assign(decision, authority ? { authority } : {}, had.server ? { server: had.server } : {});
      }
      /** Keeps the committee's decision with the model. @param {any} decision */
      async function decide(decision) {
        st.noCase = false;
        await keep({ decision });
        await permitTried.note(ds.id, st.permit, 'decision');
        st.tried = { files: !!(st.tried && st.tried.files), decision: true };
        timing.draw();
        st.saved = true; st.serverError = ''; st.serverNote = '';
        mark(ds.id, 'decision', { ok: decision.outcome === 'beviljat' ? true : decision.outcome === 'komplettering' ? null : false });
        draw();
      }
      let kept = Promise.resolve();
      /** The decision or the days in the dataset's own source as it is now, which a version sent or fetched meanwhile has changed; one at a time. */
      const keep = (/** @type {any} */ part) => { const next = kept.then(() => keepNow(part)); kept = next.catch(() => {}); return next; };
      async function keepNow(part) {
        const source = Object.assign({}, ((await datasets.get(ds.id)) || ds).source);
        source.permit = Object.assign({}, source.permit || st.permit, part);
        // What the card itself writes does not draw Kontrollera anew: its fields stay open and where they are.
        el.setAttribute('data-card-writes', 'now');
        try { el.setAttribute('data-card-writes', String((await datasets.updateMeta(ds.id, { source })).updatedAt)); } catch (err) { el.removeAttribute('data-card-writes'); throw err; }
        ds.source = source; st.permit = source.permit;
      }
      /**
       * The decision as it stands in the fields, written on the server's revision (ui/kinds/permit-decision) and kept here with it. What
       * the server or the question before it refuses is not kept, so that no step counts as done by it (G743).
       */
      async function decideOnServer() {
        if (st.sending) return;
        st.sending = true; st.noCase = false; st.serverError = ''; st.serverNote = ''; draw();
        let out = /** @type {any} */ (null);
        try {
          await known;
          const decision = decisionOf();
          out = await permitDecision.write(ds, decision);
          if (out) {
            await decide(Object.assign(decision, { server: out.kept }));
            st.serverNote = t(out.had ? 'permitreview.server.had' : 'permitreview.server.done');
          }
        } catch (err) { st.serverError = String((err && err.message) || err) + (out ? '' : ' ' + t('permitreview.server.unsaved')); D.log('permit-review', err); }
        st.sending = false; draw();
      }
      /** *Föreläggande om komplettering*: the draft from what the fields say now. */
      async function askForMore() {
        st.asked = '';
        try {
          await known;
          const made = await permitRequest.open(ctx, ds, { permit: st.tried && st.tried.files ? st.permit : Object.assign({}, st.permit, { files: [], missing: [] }), time: timing.days(), note: fields.note.value, caseNumber: fields.caseNumber.value, date: fields.date.value, authority: fields.authority ? fields.authority.value : '' });
          if (made) { st.asked = t('completion.saved', { name: made.name }); await timing.set({ received: made.received, changed: made.changed, order: made.order, completed: '' }); }
        } catch (err) { st.error = String((err && err.message) || err); D.log('permit-review', err); }
        draw();
      }
      /** The package's files: all as listed, or each that is not, and the files nobody listed. */
      function filesPart(p) {
        if (!st.tried) return null;
        const bad = (p.files || []).filter((f) => !f.ok);
        const rows = bad.map((f) => h('li', { class: 'dm-small dm-error', 'data-permit-review-file': f.path, text: t(f.missing ? 'permitreview.file.missing' : 'permitreview.file.changed', { path: f.path }) }))
          .concat((p.extra || []).map((x) => h('li', { class: 'dm-small dm-error', 'data-permit-review-extra': x, text: t('permitreview.file.extra', { path: x }) })));
        return h('div', { class: 'dm-stack-xs', 'data-permit-review-files': !st.tried.files ? 'untried' : p.ok ? 'ok' : 'fail' },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('permitreview.files') }), h('dm-badge', st.tried.files ? { text: t(p.ok ? 'permitreview.files.ok' : 'permitreview.files.fail'), kind: p.ok ? 'ok' : 'error' } : { text: t('permitreview.files.untried'), kind: 'warn' })),
          st.tried.files ? null : h('p', { class: 'dm-warn dm-small', 'data-permit-review-untried': '', text: t('permitreview.untried') }),
          st.tried.files ? null : h('p', { class: 'dm-small', text: t(p.ok ? 'permitreview.untried.ok' : 'permitreview.untried.fail') }),
          !st.tried.files ? null : h('p', { class: 'dm-small', text: p.ok ? t('permitreview.files.all', { n: (p.files || []).length }) : t('permitreview.files.some', { n: bad.length + (p.extra || []).length }) }),
          rows.length ? h('ul', { class: 'dm-stack-xs' }, rows) : null,
          (p.missing || []).map((m) => h('p', { class: m.part === 'drawings' ? 'dm-warn dm-small' : 'dm-help dm-small', 'data-permit-review-lacks': m.part, text: t('permitreview.lacks.' + m.part) + (m.why ? ' ' + t('permitpkg.why', { message: m.why }) : '') })));
      }
      function names(list, key) {
        const shown = (list || []).slice(0, SHOWN);
        if (!shown.length) return null;
        return h('li', { class: 'dm-small', 'data-permit-review-list': key, text: t('asbuilt.list.' + key) + ': ' + shown.map((e) => `${e.typ}${e.namn ? ' ' + e.namn : ''} (${e.guid})`).join(', ') + (list.length > SHOWN ? ' …' : '') });
      }
      function changesPart() {
        const earlier = st.earlier || [];
        if (st.earlier && !earlier.length) return h('p', { class: 'dm-help dm-small', 'data-permit-review-noearlier': '', text: t('permitreview.changes.none') });
        if (!st.earlier) return null;
        const sel = /** @type {any} */ (h('dm-select', { label: t('permitreview.changes.against'), 'data-permit-review-against': '' }));
        sel.options = earlier.map((d) => ({ value: d.id, label: `${d.name} (${D.require('ui/i18n').formatDate(d.source.permit.received)})` }));
        sel.value = st.against; sel.disabled = st.busy;
        sel.addEventListener('change', () => { st.against = sel.value; st.diff = null; draw(); });
        const c = st.diff && st.diff.counts;
        const metres = (v) => i18n.formatNumber(Math.abs(v), { minimumFractionDigits: 1, maximumFractionDigits: 2 });
        const moved = st.moved;
        return h('div', { class: 'dm-stack-xs' }, sel,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitreview.changes.run'), icon: 'arrow-right-left', size: 'sm', loading: st.busy, title: t('permitreview.changes.hint'), 'data-permit-review-compare': '', onClick: compare })),
          st.busy ? progress.row() : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-permit-review-error': '', text: st.error }) : null,
          c ? h('p', { class: 'dm-small', 'data-permit-review-changes': `${c.onlyHere},${c.onlyThere},${c.changed}`, text: c.onlyHere || c.onlyThere || c.changed ? t('asbuilt.value.elements', { added: c.onlyHere, removed: c.onlyThere, changed: c.changed }) : t('permitreview.changes.same') }) : null,
          moved && moved.plan >= 0.01 ? h('p', { class: 'dm-warn dm-small', 'data-permit-review-moved': moved.plan.toFixed(2), text: t('permitreview.changes.moved', { m: metres(moved.plan) }) }) : null,
          moved && moved.height !== null && Math.abs(moved.height) >= 0.01 ? h('p', { class: 'dm-warn dm-small', 'data-permit-review-raised': moved.height.toFixed(2), text: t(moved.height > 0 ? 'permitreview.changes.raised' : 'permitreview.changes.lowered', { m: metres(moved.height) }) }) : null,
          c ? h('ul', { class: 'dm-stack-xs' }, names(st.diff.onlyHere, 'added'), names(st.diff.onlyThere, 'removed'), names(st.diff.changed, 'changed')) : null);
      }
      /**
       * The decision's fields, made once and never drawn again, so that what the person writes while the card reads its files, compares
       * or saves stays, with the focus. The committee's field is shown when the model is a version on a server.
       */
      const fields = (() => {
        const caseNumber = /** @type {any} */ (h('dm-input', { label: t('permitreview.case'), 'data-permit-review-case': '' }));
        const outcome = /** @type {any} */ (h('dm-select', { label: t('permitreview.outcome'), 'data-permit-review-outcome': '' }));
        outcome.options = OUTCOMES.map((o) => ({ value: o, label: t('permitreview.outcome.' + o) }));
        outcome.value = OUTCOMES[0];
        const date = /** @type {any} */ (h('dm-input', { type: 'date', label: t('permitreview.date'), 'data-permit-review-date': '' }));
        date.value = D.require('ui/i18n').formatDate();
        const note = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', label: t('permitreview.note'), 'data-permit-review-note': '' }));
        // The order to complete the application is offered while that is the outcome chosen (an application's, 9 kap. 91 § PBL).
        outcome.addEventListener('change', () => draw());
        return { caseNumber, outcome, date, note, authority: /** @type {any} */ (null) };
      })();
      const blank = { caseNumber: '', outcome: fields.outcome.value, date: fields.date.value, note: '' };
      /** The decision saved here in its fields, but for what the person has written meanwhile; one that only the file tells of is no start for ours. */
      function showDecision() {
        const d = decidedHere(); if (!d) return;
        for (const [k, v] of Object.entries(blank)) if (d[k] && String(fields[k].value || '') === v) fields[k].value = d[k];
        if (fields.authority && d.authority && !String(fields.authority.value || '')) fields.authority.value = d.authority;
      }
      const timing = permitTime.section(st.permit, (time) => keep({ time }), () => { const d = decidedHere(); return d && d.outcome !== 'komplettering' && d.date ? d.date : i18n.formatDate(); });
      const parts = { files: h('div', {}), attachments: h('div', { class: 'dm-row-wrap' }), changes: h('div', { class: 'dm-stack-xs' }), decided: h('div', { class: 'dm-stack-xs' }) };
      const fill = (part, children) => { const list = children.filter(Boolean); replace(part, ...list); part.hidden = !list.length; };
      /** What follows the decision's fields: the buttons and what was kept and written. */
      function decidedPart(p) {
        const d = decidedHere() || {}; const claimed = st.tried && !st.tried.decision && p.decision && p.decision.outcome ? p.decision : null;
        const server = permitDecision.onServer(ds);
        if (server && !fields.authority) {
          fields.authority = /** @type {any} */ (h('dm-input', { label: t('cde.decision.authority'), 'data-permit-review-authority': '' }));
          fields.authority.value = d.authority || '';
          fields.date.after(fields.authority);
        }
        const on = d.server; const failed = (err) => { st.error = String((err && err.message) || err); draw(); };
        return [
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitreview.decide'), icon: 'save', size: 'sm', title: t('permitreview.decide.hint'), 'data-permit-review-decide': '', onClick: () => press(false).catch(failed) })),
          st.noCase ? h('div', { class: 'dm-stack-xs', role: 'status', 'data-permit-review-nocase': '' }, h('p', { class: 'dm-warn dm-small', text: t('permitreview.nocase') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitreview.nocase.save'), icon: 'save', size: 'sm', variant: 'ghost', title: t('permitreview.nocase.save.hint'), 'data-permit-review-nocase-save': '', onClick: () => press(true).catch(failed) }))) : null,
          fields.outcome.value === 'komplettering' ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('completion.open'), icon: 'file-text', size: 'sm', title: t('completion.open.hint'), 'data-permit-review-request': '', onClick: askForMore })) : null,
          fields.outcome.value === 'avvisning' ? h('p', { class: 'dm-help dm-small', 'data-permit-review-dismiss': '', text: t('permitreview.dismiss.help') + (server ? ' ' + t('permitreview.dismiss.server') : '') }) : null,
          st.asked ? h('p', { class: 'dm-help dm-small', 'data-permit-review-requested': '', text: st.asked }) : null,
          claimed ? h('p', { class: 'dm-warn dm-small', 'data-permit-review-claimed': '', text: t('permitreview.decided.claimed', { facts: t('permitreview.decided', { outcome: OUTCOMES.includes(claimed.outcome) ? t('permitreview.outcome.' + claimed.outcome) : String(claimed.outcome).slice(0, 80), case: String(claimed.caseNumber || t('permitreview.decided.nocase')).slice(0, 80), date: String(claimed.date || '–').slice(0, 10) }) }) + (claimed.server ? ' ' + t('permitreview.decided.claimed.server') : '') }) : null,
          d.at ? h('p', { class: 'dm-help dm-xs', 'data-permit-review-decided': d.outcome, text: t('permitreview.decided', { outcome: t('permitreview.outcome.' + d.outcome), case: d.caseNumber || t('permitreview.decided.nocase'), date: d.date || '–' }) }) : null,
          d.at && d.outcome === 'beviljat' ? h('p', { class: 'dm-help dm-xs', 'data-permit-review-next': '', text: t(p.kind === 'notice' ? 'permitreview.next.notice' : 'permitreview.next') }) : null,
          server && fields.outcome.value !== 'avvisning' ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitreview.server.write'), icon: 'upload', size: 'sm', loading: st.sending, title: t('permitreview.server.write.hint'), 'data-permit-review-server': '', onClick: signIn.onPress(ds.source.cde.connectorId, () => decideOnServer()) })) : null,
          server && fields.outcome.value !== 'avvisning' && !on ? h('p', { class: 'dm-help dm-xs', 'data-permit-review-who': '', text: t('permitreview.server.who') }) : null,
          on ? h('p', { class: 'dm-small', 'data-permit-review-onserver': on.outcome, text: t('permitreview.server.kept', { revision: on.revision, n: on.version, facts: t('cde.decision.facts', { outcome: t('cde.decision.outcome.' + on.outcome), case: on.caseNumber, date: on.date, authority: on.authority }) }) + ' ' + t(on.signed ? 'cde.decision.signed' : 'cde.decision.unsigned') }) : null,
          st.serverNote ? h('p', { class: 'dm-help dm-small', 'data-permit-review-servernote': '', text: st.serverNote }) : null,
          st.serverError ? h('p', { class: 'dm-error dm-small', 'data-permit-review-servererror': '', text: st.serverError }) : null];
      }
      /** What the card has read or done since it was made; the decision's fields are left as they are. */
      function draw() {
        fill(parts.files, [filesPart(st.permit)]);
        fill(parts.attachments, st.attachments.map((a) => ui.button({ label: a.name.split('/').pop(), icon: 'download', size: 'sm', variant: 'ghost', title: t('permitreview.attachment.hint'), 'data-permit-review-attachment': a.name, onClick: () => save(a).catch((err) => D.require('ui/overlays').failed(null, err)) })));
        fill(parts.changes, [changesPart()]);
        fill(parts.decided, decidedPart(st.permit));
      }
      function build() {
        const p = st.permit;
        // The report is the text beside the table of contents (data/permit-package); the models and drawings lie in folders (G517).
        const reported = (p.files || []).some((f) => /^[^/]+\.txt$/i.test(f.path) && !f.missing);
        replace(el,
          h('h3', { text: t('permitreview.title') }),
          h('p', { class: 'dm-help', text: t('permitreview.help') }),
          h('p', { class: 'dm-small', 'data-permit-review-facts': '', text: t('permitreview.facts', { kind: t('permitreview.kind.' + p.kind), model: p.model || ds.name, made: p.made || '–', received: String(p.received || '').slice(0, 10) }) }),
          parts.files,
          h('p', { class: 'dm-small', 'data-permit-review-ready': p.ready ? 'true' : reported ? 'false' : 'none', text: t(p.ready ? 'permitreview.ready.yes' : reported ? 'permitreview.ready.no' : 'permitreview.ready.none') }),
          h('p', { class: 'dm-help dm-small', 'data-permit-review-own': '', text: t('permitreview.own') }),
          parts.attachments,
          h('p', { class: 'dm-help dm-small', text: t('permitreview.same') }),
          h('strong', { class: 'dm-small', text: t('permitreview.changes') }),
          parts.changes,
          timing.el,
          h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('permitreview.decision') }), fields.caseNumber, fields.outcome, fields.date, fields.note, parts.decided),
          h('p', { class: 'dm-help dm-xs', text: t('permitreview.support') }));
      }
      build();
      draw();
      load();
      return el;
    }
    return { card, isReceived };
  });
})();
