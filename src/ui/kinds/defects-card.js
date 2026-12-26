// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Brister in Kontrollera (P-406): the defects of a model from every check in one list (analysis/defects), the gravest first,
 * each folded with where it comes from, why it matters, the advice for the program that wrote the model, examples, and the way to its
 * elements or its tool; those the person chooses go back to the model's owner as issues (ui/share/defect-send, P-405). What the app
 * can mend has its button on the row (P-89, analysis/defect-mends): the steps go to the model's change set in Bearbeta, and the
 * list is made anew when the person comes back. A check not made of the model, or made before the model changed, is said.
 * A finding can be approved with a reason, by name and time (P-908): it leaves the open ones and stands under Godkända, where it can be
 * opened again, and it comes back by itself, with what was said then, when the check measures something else (analysis/findings).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/defects-card', ['ui/base', 'ui/collapsible', 'data/selection', 'analysis/defects', 'analysis/defect-mends', 'analysis/model-health', 'ui/share/defect-send', 'analysis/findings', 'data/approvals', 'data/clash-store', 'ui/kinds/approve-dialog', 'ui/kinds/check-memory', 'ui/consent-way'], (base, _collapsible, selection, defects, mends, health, sending, findings, approvals, clashes, approving, memory, consentWay) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 5;
    /** The findings one more press shows. */
    const MORE = 20;
    const BADGE = { critical: 'error', major: 'warn', minor: 'accent', info: null };
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);

    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'defects' });
      const s = { busy: '', error: '', result: /** @type {any} */ (null), show: 'open', open: new Set(), shown: new Map() };

      /** @param {boolean} [again] what was gathered last will do when it still holds */
      async function run(again) {
        if (s.busy) return;
        s.busy = 'health'; s.error = ''; s.result = null; s.again = run; draw();
        try {
          s.result = (again === true && await defects.latest(ds.id)) || await defects.gather(ds.id, { onStep: (step) => { s.busy = step; draw(); } });
          shell.log(t('defects.done', { n: s.result.defects.length }), s.result.defects.length ? 'warn' : 'ok');
          memo.keep();
        } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      }
      async function mark(d) {
        const made = await selection.setFromWhere(ds.id, d.where, [], titleOf(d));
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: fmt(made.rowids.length) }), { kind: 'ok' });
        D.require('data/open-in').open({ store, shell }, ds.id);
      }
      async function send() {
        try { await sending.open(ctx, ds, s.result); } catch (err) { const msg = String((err && err.message) || err); shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' }); }
      }
      /** Hand the steps that mend these defects to the change set; coming back here makes the list anew. */
      function mend(list) {
        const { steps, left } = mends.stepsOf(list); if (!steps.length) return;
        if (left) ui.toast.show(t('defects.mend.left', { n: fmt(left) }), { kind: 'info' });
        D.require('data/open-in').open({ store, shell }, ds.id, { openModelDefects: { datasetId: ds.id }, openModelAi: { datasetId: ds.id, mode: 'change', steps } });
      }
      async function native() {
        if (s.busy) return;
        s.busy = 'native'; s.error = ''; s.again = native; draw();
        try { s.result = await defects.withNative(ds.id, s.result); memo.keep(); } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      }
      /** What only the person can say has its own place in the app: on the map, far from the origin, who answers for the model. */
      const WAYS = /** @type {Record<string, any>} */ ({
        place: { label: 'place.button', icon: 'map-pin', tip: 'georef.fix.place.tip', go: () => place() },
        georef: { label: 'defects.georef', icon: 'move', tip: 'defects.georef.tip', go: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelDefects: { datasetId: ds.id }, openModelGeoref: { datasetId: ds.id } }); } },
        party: { label: 'party.set', icon: 'building-2', tip: 'party.button.hint', go: () => { store.set({ openModelDefects: { datasetId: ds.id } }); D.require('ui/bearbeta/party').open(ctx, ds).catch((err) => D.require('ui/overlays').failed(shell, err)); } },
      });
      // What is to be drawn has its tool in Rita (P-3068).
      for (const [tool, icon] of [['door', 'panel-left'], ['stair', 'trending-up'], ['covering', 'layers'], ['slab', 'square'], ['extend', 'arrow-up']]) {
        WAYS[tool] = { label: 'model.edit.tool.' + tool, icon, tip: 'defects.way.tip', go: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelDefects: { datasetId: ds.id }, openModelBuild: { datasetId: ds.id, tool } }); } };
      }
      /** The button that mends a defect, null for one that is mended elsewhere. */
      function mendButton(d, name) {
        if (d.mend) return ui.button({ label: t('defects.mend.of', { name }), short: t('defects.mend'), icon: 'check', size: 'sm', title: t(d.mend.apart ? 'defects.mend.apart.tip' : 'defects.mend.tip', { n: d.mend.steps.length }), 'data-defect-mend': d.key, onClick: () => mend([d]) });
        const way = s.result.other ? null : WAYS[mends.PLACES[d.key]];
        return way ? ui.button({ label: t(way.label), icon: way.icon, size: 'sm', title: t(way.tip, { name: t(way.label) }), ['data-defect-' + mends.PLACES[d.key]]: '', onClick: way.go }) : null;
      }
      const place = () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelPlace: { datasetId: ds.id } }); };
      const openTool = (tool) => { store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool } }); shell.activate('kontrollera'); };
      const titleOf = (d) => (d.source === 'ids' || !d.code ? d.title : [d.title, `(${d.code})`].filter(Boolean).join(' '));
      /** Approves findings or opens them again; the list is parted anew without a check being made again. */
      async function approve(list, on, said) {
        try {
          for (const [store2, own] of [[clashes, true], [approvals, false]]) { const mine = list.filter((x) => (x.key.startsWith('clash/') && x.key !== 'clash/clash') === own); if (mine.length) await store2.approve(ds.id, mine, on, said); }
          s.result = await defects.settled(ds.id, s.result); memo.keep();
          if (!s.result.approved.length) s.show = 'open';
          ui.toast.show(t(on ? 'approve.done' : 'approve.undone', { n: list.length }), { kind: 'ok' });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        draw();
        // The button pressed is gone with its finding: the keyboard goes on from the list's choice.
        const next = /** @type {any} */ (el.querySelector('[data-defects-show] select') || el.querySelector('[data-defects-run] button')); if (next && document.activeElement === document.body) next.focus({ preventScroll: true });
      }
      async function ask(d, list) {
        const said = await approving.ask(list.length === 1 ? [titleOf(d), line(list[0])].filter(Boolean).join(': ') : t('approve.many', { n: list.length, name: titleOf(d) }));
        if (said) await approve(list, true, said);
      }
      /** The findings of a list, the first few and more on a press. @param {string} key @param {any[]} list @param {(f: any) => any} row */
      function rows(key, list, row) {
        const n = s.shown.get(key) || SHOWN; const left = list.length - n;
        return [h('ul', { class: 'dm-stack-xs' }, list.slice(0, n).map(row)),
          left > 0 ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('analysis.more', { n: fmt(Math.min(MORE, left)) }), size: 'sm', variant: 'ghost', title: t('approve.more.tip'), 'data-defects-more': key, onClick: () => { s.shown.set(key, n + MORE); draw(); } })) : null];
      }
      const openRow = (d) => (f) => h('li', { class: 'dm-row', 'data-finding': f.key }, h('div', { class: 'dm-grow dm-stack-xs' }, h('span', { class: 'dm-small', text: line(f) || t('approve.whole') }),
        f.before ? h('span', { class: 'dm-help dm-xs', 'data-finding-changed': '', text: `${t('approve.changed')} ${findings.saidOf(f.before)}` }) : null),
      ui.button({ label: t('approve.do'), icon: 'circle-check', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('approve.tip'), 'data-finding-approve': f.key, onClick: () => ask(d, [f]) }));
      const approvedRow = ({ defect, finding, by }) => h('li', { class: 'dm-row', 'data-finding-approved': finding.key }, h('div', { class: 'dm-grow dm-stack-xs' }, h('strong', { class: 'dm-small', text: titleOf(defect) }),
        h('span', { class: 'dm-small', text: line(finding) || t('approve.whole') }), h('span', { class: 'dm-help dm-xs', text: findings.saidOf(by) })),
      ui.button({ label: t('approve.undo'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('approve.undo.tip'), 'data-finding-reopen': finding.key, onClick: () => approve([finding], false) }));
      const line = (x) => [x.typ, x.namn, x.guid || (x.id !== null ? '#' + x.id : ''), x.detail].filter(Boolean).join(' · ');
      function one(d) {
        const name = titleOf(d);
        // The checks' workers keep the first few thousand of a check's elements, so there can be more than are listed.
        const unlisted = d.count - d.open.reduce((n, f) => n + f.n, 0);
        const box = /** @type {any} */ (h('dm-collapsible', { heading: name, count: fmt(d.count), closed: s.open.has(d.key) ? null : '', 'data-defect': d.key, 'data-defect-severity': d.severity },
          h('div', { class: 'dm-stack-xs' },
            h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: BADGE[d.severity], text: t('modelhealth.severity.' + d.severity) }), h('dm-badge', { text: t('defects.from.' + d.source) }),
              d.stale ? h('dm-badge', { kind: 'warn', 'data-defect-stale': '', text: t('defects.stale') }) : null),
            h('p', { class: 'dm-help dm-xs', text: d.why }),
            h('p', { class: 'dm-small', 'data-defect-advice': '', text: defects.adviceFor(d.fix, s.result.program, { app: d.source !== 'import' }) }),
            rows(d.key, d.open, openRow(d)),
            unlisted > 0 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(unlisted) }) }) : null,
            d.mend && d.mend.rows.length ? [h('strong', { class: 'dm-small', text: t('importcheck.proposals') }), h('ul', { class: 'dm-stack-xs', 'data-defect-proposals': d.key }, d.mend.rows.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', text: x }))),
              d.mend.rows.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(d.mend.rows.length - SHOWN) }) }) : null, d.source === 'import' ? h('p', { class: 'dm-help dm-xs', text: t('defects.mend.rows') }) : null] : null,
            d.left && d.left.length ? h('p', { class: 'dm-help dm-small', 'data-defect-left': d.key, text: `${t('defects.mend.unsure')} ${d.left.join(' ')}` }) : null,
            d.where || d.tool || d.open.length > 1 ? h('div', { class: 'dm-row-wrap' },
              d.where ? ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', size: 'sm', title: t('modelhealth.mark.hint'), 'data-defect-mark': d.key, onClick: () => mark(d) }) : null,
              d.tool ? ui.button({ label: t('defects.open'), icon: 'list-checks', size: 'sm', title: t('defects.open.hint'), 'data-defect-open': d.key, onClick: () => openTool(d.tool) }) : null,
              d.open.length > 1 ? ui.button({ label: t('approve.all', { n: fmt(d.open.length) }), icon: 'circle-check', size: 'sm', title: t('approve.all.tip'), 'data-defect-approve': d.key, onClick: () => ask(d, d.open) }) : null) : null)));
        box.addEventListener('dm-toggle', (e) => { if (e.target === box) { if (box.open) s.open.add(d.key); else s.open.delete(d.key); } });
        box.actions = [mendButton(d, name)];
        return box;
      }
      /** Which findings the card lists: the open or the approved. */
      function showing(r) {
        const sel = /** @type {any} */ (h('dm-select', { label: t('clash.status'), 'data-defects-show': '' }));
        sel.options = [{ value: 'open', label: t('approve.show.open', { n: fmt(r.defects.reduce((n, d) => n + d.count, 0)) }) }, { value: 'approved', label: t('approve.show.approved', { n: fmt(r.approved.length) }) }];
        sel.value = s.show; sel.addEventListener('change', () => { s.show = sel.value; draw(); });
        return sel;
      }
      function draw() {
        const r = s.result; const can = r ? r.defects.filter((d) => d.mend && !d.mend.apart) : [];
        const sends = !!r && sending.offered(r.defects).length > 0; const button = (o) => (on) => ui.button(Object.assign({ size: 'sm' }, on ? {} : { variant: 'ghost' }, o));
        const run1 = button({ label: t('defects.run'), icon: 'list-checks', loading: !!s.busy, title: t('defects.run.hint'), 'data-defects-run': '', onClick: () => run() });
        const send1 = sends ? button({ label: t('defects.send'), icon: 'upload', title: t('defects.send.hint'), 'data-defects-send': '', onClick: send }) : null;
        const mend1 = can.length > 1 ? button({ label: t('defects.mend.all'), icon: 'check', title: t('defects.mend.all.tip'), disabled: !!s.busy, 'data-defects-mend-all': String(can.length), onClick: () => mend(can) }) : null;
        const native1 = r && r.never.includes('native') ? button({ label: t('defects.native.run'), icon: 'sparkles', title: t('defects.native.run.tip'), disabled: !!s.busy, 'data-defects-native': '', onClick: native }) : null;
        const marks1 = r && r.defects.length ? button({ label: t('findingmarks.show'), icon: 'box', title: t('findingmarks.show.tip'), 'data-defects-marks': '', onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelFindings: { datasetId: ds.id } }); } }) : null;
        // The next thing to do stands first and alone with a frame (P-1488): mend, else send another's model back, else gather.
        const lead = mend1 || (r && r.other && send1) || run1;
        replace(el,
          h('h3', { text: t('defects.title') }),
          h('p', { class: 'dm-help', text: t('defects.help') }),
          h('div', { class: 'dm-row-wrap', 'data-defects-actions': '' }, lead(true), [mend1, run1, marks1, send1, native1].filter((x) => x && x !== lead).map((x) => /** @type {any} */ (x)(false))),
          D.has('ui/import/model-intake-form') ? D.require('ui/import/model-intake-form').repairsLeft(ds, () => run()) : null,
          s.busy ? h('dm-progress', { indeterminate: true, label: t('defects.busy.' + s.busy) }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null, consentWay.button(s.error, () => s.again()),
          r ? h('div', { class: 'dm-row-wrap', 'data-defects-counts': health.SEVERITIES.map((x) => r.counts[x]).join(',') },
            health.SEVERITIES.filter((x) => r.counts[x]).map((x) => h('dm-badge', { kind: BADGE[x], text: `${t('modelhealth.severity.' + x)} ${fmt(r.counts[x])}` })),
            r.defects.length || r.failed.length || r.unread.length ? null : h('dm-badge', { kind: r.never.length ? null : 'ok', text: t(r.never.length ? 'modelquality.clean.part' : 'defects.none') })) : null,
          r ? r.failed.map((f) => h('p', { class: 'dm-error dm-small', 'data-defects-failed': f.source, text: t('defects.failed', { name: t('defects.from.' + f.source), message: f.message }) })) : null,
          r && r.other ? h('p', { class: 'dm-help dm-small', 'data-defects-other': '', text: t('defects.other') }) : null,
          r && r.approved.length ? showing(r) : null,
          r && s.show === 'approved' ? h('div', { class: 'dm-stack-xs', 'data-defects-approved': String(r.approved.length) }, h('p', { class: 'dm-help dm-small', text: t('approve.list.help') }), rows('approved', r.approved, approvedRow)) : null,
          r && s.show === 'open' ? r.defects.map(one) : null,
          r ? r.unread.map((u) => { const key = u.of || 'designcheck'; return h('p', { class: 'dm-help dm-small', text: t(`${key}.unread.${u.why}`, { n: u.n || 0, list: u.checks.map((id) => (i18n.has(`${key}.${id}`) ? `${t(`${key}.${id}`)} (${id})` : id)).join(', ') }) }); }) : null,
          r && r.never.length ? h('p', { class: 'dm-help dm-small', 'data-defects-never': r.never.join(','), text: t('defects.never', { list: r.never.map((k) => t('defects.from.' + k)).join(', ') }) }) : null);
      }
      draw();
      // The import's Kontrollera modellen, and the person who comes back from mending, get the list at once; asked until it is shown,
      // since the page may be drawn anew while it is made.
      const asked = store.get && store.get().openModelDefects;
      if (asked && asked.datasetId === ds.id) run(true).then(() => { if (el.isConnected) store.set({ openModelDefects: null }); });
      // What was gathered is kept by the defects themselves (analysis/defects latest), with the approvals as they are now.
      const memo = memory.of(el, ds, 'defects', { run: () => run(), get: () => s.result, error: () => s.error, found: (r) => memory.counted(r.defects.length, { left: r.never.length + (r.failed || []).length + new Set(r.unread.flatMap((u) => u.checks)).size }),
        set: async () => { const now = await defects.latest(ds.id); if (now && !s.busy && !s.result) { s.result = now; draw(); } } });
      return { el, state: s, run: () => run() };
    }
    return { create };
  });
})();
