// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Redo för bygglov* in Kontrollera for an IFC model (PLAN 25 step 9 L1, B9): on the person's press data/permit-ready checks
 * the model against the IDS for building permits, the schema, the georeference and the place, and the card shows the verdict,
 * each failed requirement with what to do, and what applies at the place. It always says that it is a support and not a decision,
 * and outside a detailed plan that the board tries the location. Nothing in the model changes. With a report the card saves the
 * application's package (data/permit-package, PLAN 28.8 L3): the model, its drawings, the report and their checksums in one ZIP, after
 * the review before sharing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/permit-card', ['ui/base', 'data/permit-ready', 'data/permit-package'], (base, permit, pkg) => {
    const { h, t, i18n, replace } = base;
    const num = (v, d = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });
    const BADGE = { pass: 'ok', fail: 'error', na: null };

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'permit' });
      const st = { busy: false, error: '', report: /** @type {any} */ (null), pkgBusy: false, pkgSaved: '' };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.report = null; draw();
        try {
          st.report = await permit.run(ds.id);
          D.require('data/process-guide').mark(ds.id, 'permit', { ok: !!st.report.ready }).catch((err) => D.log('process-guide', err));
        } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      /**
       * The application's package (L3): after the review (the model leaves as it is), the model, its drawings (viz/model-sheets)
       * and the report with their checksums, saved as one ZIP. Nothing is sent.
       */
      async function savePackage() {
        const r = st.report;
        if (!r || st.pkgBusy) return;
        const review = await D.ensure(['share'], () => D.require('ui/share/review'));
        if (!(await review.warn(ctx, [ds.id]))) return;
        st.pkgBusy = true; st.pkgSaved = ''; st.error = ''; draw();
        try {
          const file = await D.require('data/model').original(ds.id);
          if (!file) throw new Error(t('model.err.nofile'));
          const drawings = await D.require('viz/model-sheets').pdfOf(ds.id).catch((err) => { D.log('permit-package', 'drawings', err); return null; });
          const got = await pkg.build({ model: { name: file.name, bytes: file.bytes }, drawings, report: r, facts: { model: ds.name, date: new Date().toISOString().slice(0, 10) } });
          const files = ctx.services.files;
          files.download(got.blob, files.safeName(got.name.replace(/\.zip$/, ''), 'zip'));
          st.pkgSaved = t(drawings ? 'permitpkg.saved' : 'permitpkg.saved.nodrawings', { n: got.files.length });
          D.require('data/process-guide').mark(ds.id, 'package', {}).catch((err) => D.log('process-guide', err));
        } catch (err) { st.error = String((err && err.message) || err); D.log('permit-package', err); }
        st.pkgBusy = false; draw();
      }
      /** One requirement of the IDS: its name and status, and when it failed, what to do and a few of the elements. */
      function requirement(x) {
        return h('div', { class: 'dm-stack-xs', 'data-permit-spec': x.identifier || x.name, 'data-permit-status': x.status },
          h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-small', text: x.name }),
            h('dm-badge', { text: t('permit.status.' + x.status) + (x.failed ? ' ' + num(x.failed, 0) : ''), kind: BADGE[x.status] })),
          x.status === 'fail' && x.instructions ? h('p', { class: 'dm-help dm-xs', text: x.instructions }) : null,
          x.status === 'fail' && x.examples.length ? h('ul', { class: 'dm-stack-xs' }, x.examples.map((e) => h('li', { class: 'dm-xs', text: e }))) : null);
      }
      /** The place: its basis, the plan and its limits, or what the board tries where there is none. */
      function placePart(p) {
        const lines = [];
        if (!p.georeferenced) lines.push(h('p', { class: 'dm-error dm-small', 'data-permit-place': 'nogeo', text: t('permit.place.nogeo') }));
        else {
          lines.push(h('p', { class: 'dm-small', 'data-permit-place': p.basis, text: t('permit.place.' + p.basis, { plan: p.plan || '' }) }));
          const l = p.limits || {};
          const limits = [l.height !== null && l.height !== undefined ? t('permit.limit.height', { v: num(l.height) }) : null,
            l.area ? t('permit.limit.area', { v: num(l.area, 0) }) : null, l.coverage ? t('permit.limit.coverage', { v: num(l.coverage * 100, 0) }) : null].filter(Boolean);
          if (limits.length) lines.push(h('p', { class: 'dm-help dm-xs', 'data-permit-limits': '', text: limits.join(' · ') }));
          if (p.land) lines.push(h('p', { class: 'dm-help dm-xs', text: t('permit.place.land', { land: p.land }) }));
          const op = Array.isArray(p.overview) && p.overview[0] ? p.overview[0] : null;
          if (op && p.basis !== 'detaljplan') lines.push(h('p', { class: 'dm-help dm-xs', text: t('permit.place.overview', { use: [op.namn, op.tema].filter(Boolean).join(', ') }) }));
        }
        return h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('permit.place') }), lines);
      }
      function draw() {
        const r = st.report;
        const parts = [h('h3', { text: t('permit.title') }), h('p', { class: 'dm-help', text: t('permit.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permit.run'), icon: 'circle-check', size: 'sm', loading: st.busy, title: t('permit.run.hint'), 'data-permit-run': '', onClick: run }))];
        if (st.error) parts.push(h('p', { class: 'dm-error dm-small', 'data-permit-error': '', text: st.error }));
        if (r) {
          parts.push(h('div', { class: 'dm-row', 'data-permit-ready': String(r.ready), 'data-permit-missing': String(r.missing) },
            h('strong', { class: 'dm-grow', text: r.ready ? t('permit.ready') : t('permit.notready', { n: r.missing }) }),
            h('dm-badge', { text: r.ready ? t('permit.ready.badge') : t('permit.notready.badge'), kind: r.ready ? 'ok' : 'warn' })));
          parts.push(h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('permit.ids') }), r.ids.map(requirement)));
          if (r.schema) {
            parts.push(h('div', { class: 'dm-stack-xs', 'data-permit-schema': String(r.schema.errors) },
              h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('permit.schema') }),
                h('dm-badge', { text: r.schema.errors ? t('permit.schema.errors', { n: num(r.schema.errors, 0) }) : t('permit.status.pass'), kind: r.schema.errors ? 'error' : 'ok' })),
              r.schema.warnings ? h('p', { class: 'dm-help dm-xs', text: t('permit.schema.warnings', { n: num(r.schema.warnings, 0) }) }) : null,
              r.schema.examples.length ? h('ul', { class: 'dm-stack-xs' }, r.schema.examples.map((e) => h('li', { class: 'dm-xs', text: e }))) : null));
          }
          if (r.georef) {
            const faults = r.georef.faults.filter((f) => f.count);
            parts.push(h('div', { class: 'dm-stack-xs', 'data-permit-georef': r.georef.status },
              h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('permit.georef') }),
                h('dm-badge', { text: t('kontrollera.basics.status.' + r.georef.status), kind: r.georef.status === 'ok' ? 'ok' : r.georef.status === 'fail' ? 'error' : 'warn' })),
              faults.map((f) => h('p', { class: f.level === 'fail' ? 'dm-small dm-error' : 'dm-help dm-xs', text: t('kontrollera.basics.fault.' + f.code, { n: num(f.count, 0) }) }))));
          }
          parts.push(placePart(r.place));
          parts.push(h('p', { class: 'dm-help dm-xs', 'data-permit-support': '', text: t('permit.support') }));
          parts.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('permitpkg.save.' + pkg.kindOf(r)), icon: 'package', size: 'sm', variant: 'ghost', loading: st.pkgBusy, title: t('permitpkg.save.hint'), 'data-permit-package': '', onClick: savePackage })));
          if (st.pkgSaved) parts.push(h('p', { class: 'dm-help dm-xs', 'data-permit-package-saved': '', text: st.pkgSaved }));
        }
        replace(el, ...parts);
      }
      draw();
      return el;
    }
    return { card };
  });
})();
