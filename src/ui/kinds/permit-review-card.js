// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Granska lovmodellen* in Kontrollera (PLAN 28.8, L4; B-106 C3) for a model received as an application's package
 * (io/importers/permit-package): what the package holds and whether every file matches its checksum, what the applicant's report said,
 * the drawings and the report to save, what has changed since an earlier submission of the same application (data/model-diff on
 * GlobalId), and the committee's decision with its case number, kept with the dataset (`source.permit.decision`). The same checks as
 * the applicant's (Redo för bygglov, Pröva mot detaljplanen, Regler med paragraf) are the cards below it on the same version; remarks
 * on elements are issues (BCF). The card marks the steps of the process guide's committee review. Nothing is sent: the decision on the
 * server's version waits for Dataregium.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/permit-review-card', ['ui/base', 'data/model-diff', 'data/datasets', 'data/dataset-files'], (base, modelDiff, datasets, dsFiles) => {
    const { h, t, i18n, replace } = base;
    const OUTCOMES = ['komplettering', 'beviljat', 'avslag'];
    /** Elements named per list. */
    const SHOWN = 5;
    const mark = (id, step, info) => D.require('data/process-guide').mark(id, step, info).catch((err) => D.log('permit-review', err));

    /** True when the dataset came as an application's package. @param {any} ds */
    const isReceived = (ds) => !!(ds && ds.source && ds.source.permit && ds.source.permit.format);

    /** @param {any} ctx @param {any} ds the model dataset @returns {HTMLElement|null} */
    function card(ctx, ds) {
      if (!isReceived(ds)) return null;
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'permit-review' });
      const st = { permit: ds.source.permit, attachments: /** @type {any[]} */ ([]), earlier: /** @type {any[]|null} */ (null), against: '', busy: false, diff: /** @type {any} */ (null), error: '', saved: false };
      async function load() {
        try { st.attachments = await dsFiles.list(ds.id, 'bilaga'); } catch (err) { D.log('permit-review', err); }
        try {
          const all = await datasets.list();
          st.earlier = all.filter((d) => d.id !== ds.id && isReceived(d)).sort((a, b) => String(b.source.permit.received).localeCompare(String(a.source.permit.received)));
          if (!st.against && st.earlier.length) st.against = st.earlier[0].id;
        } catch (err) { st.earlier = []; D.log('permit-review', err); }
        mark(ds.id, 'receive', { ok: !!st.permit.ok });
        draw();
      }
      async function save(a) {
        const got = await dsFiles.read(ds.id, a.name, 'bilaga');
        if (!got) return;
        const files = ctx.services.files;
        const name = a.name.split('/').pop() || a.name;
        files.download(new Blob([got.bytes], { type: got.type }), files.safeName(name.replace(/\.[^.]+$/, ''), (/\.([^.]+)$/.exec(name) || ['', 'bin'])[1]));
      }
      async function compare() {
        if (st.busy || !st.against) return;
        st.busy = true; st.error = ''; st.diff = null; draw();
        try {
          st.diff = await modelDiff.diff(ds.id, { datasetId: st.against });
          mark(ds.id, 'changes', { ok: null });
        } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      async function decide(fields) {
        const decision = { caseNumber: String(fields.caseNumber.value || '').trim().slice(0, 80), outcome: OUTCOMES.includes(fields.outcome.value) ? fields.outcome.value : OUTCOMES[0],
          date: String(fields.date.value || '').trim().slice(0, 10), note: String(fields.note.value || '').trim().slice(0, 2000), at: new Date().toISOString() };
        const permit = Object.assign({}, st.permit, { decision });
        await datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source, { permit }) });
        ds.source = Object.assign({}, ds.source, { permit });
        st.permit = permit; st.saved = true;
        mark(ds.id, 'decision', { ok: decision.outcome === 'beviljat' ? true : decision.outcome === 'avslag' ? false : null });
        draw();
      }
      /** The package's files: all as listed, or each that is not, and the files nobody listed. */
      function filesPart(p) {
        const bad = (p.files || []).filter((f) => !f.ok);
        const rows = bad.map((f) => h('li', { class: 'dm-small dm-error', 'data-permit-review-file': f.path, text: t(f.missing ? 'permitreview.file.missing' : 'permitreview.file.changed', { path: f.path }) }))
          .concat((p.extra || []).map((x) => h('li', { class: 'dm-small dm-error', 'data-permit-review-extra': x, text: t('permitreview.file.extra', { path: x }) })));
        return h('div', { class: 'dm-stack-xs', 'data-permit-review-files': p.ok ? 'ok' : 'fail' },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('permitreview.files') }), h('dm-badge', { text: t(p.ok ? 'permitreview.files.ok' : 'permitreview.files.fail'), kind: p.ok ? 'ok' : 'error' })),
          h('p', { class: 'dm-small', text: p.ok ? t('permitreview.files.all', { n: (p.files || []).length }) : t('permitreview.files.some', { n: bad.length + (p.extra || []).length }) }),
          rows.length ? h('ul', { class: 'dm-stack-xs' }, rows) : null);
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
        sel.options = earlier.map((d) => ({ value: d.id, label: `${d.name} (${String(d.source.permit.received).slice(0, 10)})` }));
        sel.value = st.against;
        sel.addEventListener('change', () => { st.against = sel.value; st.diff = null; draw(); });
        const c = st.diff && st.diff.counts;
        return h('div', { class: 'dm-stack-xs' }, sel,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitreview.changes.run'), icon: 'arrow-right-left', size: 'sm', loading: st.busy, title: t('permitreview.changes.hint'), 'data-permit-review-compare': '', onClick: compare })),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-permit-review-error': '', text: st.error }) : null,
          c ? h('p', { class: 'dm-small', 'data-permit-review-changes': `${c.onlyHere},${c.onlyThere},${c.changed}`, text: c.onlyHere || c.onlyThere || c.changed ? t('asbuilt.value.elements', { added: c.onlyHere, removed: c.onlyThere, changed: c.changed }) : t('permitreview.changes.same') }) : null,
          c ? h('ul', { class: 'dm-stack-xs' }, names(st.diff.onlyHere, 'added'), names(st.diff.onlyThere, 'removed'), names(st.diff.changed, 'changed')) : null);
      }
      function decisionPart(p) {
        const d = p.decision || {};
        const caseNumber = /** @type {any} */ (h('dm-input', { label: t('permitreview.case'), 'data-permit-review-case': '' }));
        caseNumber.value = d.caseNumber || '';
        const outcome = /** @type {any} */ (h('dm-select', { label: t('permitreview.outcome'), 'data-permit-review-outcome': '' }));
        outcome.options = OUTCOMES.map((o) => ({ value: o, label: t('permitreview.outcome.' + o) }));
        outcome.value = d.outcome || OUTCOMES[0];
        const date = /** @type {any} */ (h('dm-input', { label: t('permitreview.date'), placeholder: t('permitreview.date.placeholder'), 'data-permit-review-date': '' }));
        date.value = d.date || new Date().toISOString().slice(0, 10);
        const note = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '2', label: t('permitreview.note'), 'data-permit-review-note': '' }));
        note.value = d.note || '';
        return h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('permitreview.decision') }), caseNumber, outcome, date, note,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitreview.decide'), icon: 'save', size: 'sm', title: t('permitreview.decide.hint'), 'data-permit-review-decide': '', onClick: () => decide({ caseNumber, outcome, date, note }).catch((err) => { st.error = String((err && err.message) || err); draw(); }) })),
          d.at ? h('p', { class: 'dm-help dm-xs', 'data-permit-review-decided': d.outcome, text: t('permitreview.decided', { outcome: t('permitreview.outcome.' + d.outcome), case: d.caseNumber || '–', date: d.date || '–' }) }) : null);
      }
      function draw() {
        const p = st.permit;
        replace(el,
          h('h3', { text: t('permitreview.title') }),
          h('p', { class: 'dm-help', text: t('permitreview.help') }),
          h('p', { class: 'dm-small', 'data-permit-review-facts': '', text: t('permitreview.facts', { kind: t('permitreview.kind.' + p.kind), model: p.model || ds.name, made: p.made || '–', received: String(p.received || '').slice(0, 10) }) }),
          filesPart(p),
          h('p', { class: 'dm-small', 'data-permit-review-ready': String(!!p.ready), text: t(p.ready ? 'permitreview.ready.yes' : 'permitreview.ready.no') }),
          st.attachments.length ? h('div', { class: 'dm-row-wrap' }, st.attachments.map((a) => ui.button({ label: a.name.split('/').pop(), icon: 'download', size: 'sm', variant: 'ghost', title: t('permitreview.attachment.hint'), 'data-permit-review-attachment': a.name, onClick: () => save(a).catch((err) => D.log('permit-review', err)) }))) : null,
          h('p', { class: 'dm-help dm-small', text: t('permitreview.same') }),
          h('strong', { class: 'dm-small', text: t('permitreview.changes') }),
          changesPart(),
          decisionPart(p),
          h('p', { class: 'dm-help dm-xs', text: t('permitreview.support') }));
      }
      draw();
      load();
      return el;
    }
    return { card, isReceived };
  });
})();
