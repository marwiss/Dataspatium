// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Checklistor på bygget* (P-336) in Kontrollera's page of a model: the questions per class to change, the elements to send to the phone
 * as a form after a look at what leaves, and what came back: the answers as a table, the deviations as issues, and the statuses to the
 * model's server on a press (P-270). `toPhone` is the form for the elements marked in the model view too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/site-checklist', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/site-checklists', 'data/element-status', 'ui/bearbeta/element-status', 'ui/kinds/air-flow-list'], (base, basic, overlays, datasets, checklists, status, statusView, air) => {
    const { h, t, i18n, replace } = base;
    const { dialog, toast } = overlays;

    /** The lists per class, one question a line. @returns {Promise<void>} */
    async function edit() {
      let all = await checklists.lists(); let cls = Object.keys(all)[0] || 'IfcDoor';
      const own = /** @type {any} */ (h('dm-input', { label: t('sitecheck.class'), help: t('sitecheck.class.help'), 'data-site-class': '' }));
      const text = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '10', label: t('sitecheck.questions'), help: t('sitecheck.questions.help', { n: checklists.MAX_QUESTIONS }), 'data-site-questions': '' }));
      const error = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: '' }); const pick = h('div');
      const show = () => {
        own.value = cls; text.value = checklists.listFor(all, cls).join('\n');
        replace(pick, basic.select(t('sitecheck.lists'), Object.keys(all).sort().map((c) => ({ value: c, label: `${c} (${all[c].length})` })), all[cls] ? cls : '', async (v) => { if (await keep()) { cls = v; show(); } else show(); }, { 'data-site-lists': '' }));
      };
      /** What is written is kept when the class changes and when the dialog is done. */
      async function keep() {
        try { all = await checklists.setList(String(own.value || '').trim(), String(text.value || '')); error.hidden = true; return true; } catch (err) { error.textContent = String((err && err.message) || err); error.hidden = false; return false; }
      }
      show();
      await dialog.open({ title: t('sitecheck.edit'), size: 'md',
        body: (finish) => h('div', { class: 'dm-stack', 'data-site-edit': '' }, h('p', { class: 'dm-help', text: t('sitecheck.edit.hint') }), pick, own, text, error,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.save'), icon: 'check', variant: 'primary', title: t('sitecheck.edit.save.tip'), 'data-site-save': '', onClick: async () => { if (await keep()) finish(true); } }),
            basic.button({ label: t('sitecheck.edit.reset'), icon: 'undo-2', variant: 'ghost', title: t('sitecheck.edit.reset.tip'), onClick: async () => { if (!(await dialog.confirm(t('sitecheck.edit.reset.ask'), { title: t('sitecheck.edit.reset'), okLabel: t('sitecheck.edit.reset'), danger: true }))) return; await checklists.reset(); all = await checklists.lists(); cls = Object.keys(all)[0]; error.hidden = true; show(); } }))),
        actions: [{ label: t('common.cancel'), value: false }] });
    }

    /**
     * Till telefonen: what leaves is shown, then the form waits in Enheter in Dela. A model from a server may ask each element's status,
     * for which the server is asked for its statuses only when the person switches it on; one without a server asks with the person's own
     * list, which is changed here (P-3335).
     * @param {any} ctx @param {any} ds the model @param {any[]} [marked] elements chosen already @param {boolean} [own] the person's own statuses asked for from the start @returns {Promise<any|null>}
     */
    async function toPhone(ctx, ds, marked, own = false) {
      const classes = marked ? [] : await checklists.classesOf(ds.id);
      if (!marked && !classes.length) { toast.show(t('sitecheck.err.noclass'), { kind: 'warn' }); return null; }
      const all = await checklists.lists();
      const types = Array.from(new Set(classes.map((x) => x.typ))).sort(); const storeys = Array.from(new Set(classes.map((x) => x.storey))).filter(Boolean);
      const s = { types: new Set(types), storey: '', codes: /** @type {any[]} */ ([]), chosen: marked || [] };
      const says = h('div', { class: 'dm-stack-xs', role: 'status', 'data-site-leaves': '' });
      let asked = 0;
      const count = async () => {
        const mine = ++asked;
        const got = marked || await checklists.elementsOf(ds.id, Array.from(s.types), s.storey);
        if (mine !== asked) return;
        s.chosen = got.slice(0, checklists.MAX_ELEMENTS);
        const questions = new Set(s.chosen.flatMap((e) => checklists.listFor(all, e.typ)));
        replace(says, h('p', { text: t('sitecheck.leaves', { n: s.chosen.length }) }), h('p', { class: 'dm-help dm-small', text: t('sitecheck.leaves.questions', { n: questions.size }) }),
          got.length > checklists.MAX_ELEMENTS ? h('p', { class: 'dm-warn dm-small', text: t('sitecheck.many', { n: i18n.formatNumber(checklists.MAX_ELEMENTS) }) }) : null);
      };
      const box = (label, on, change, attrs) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label }, attrs))); el.checked = on; el.addEventListener('change', () => change(!!el.checked, el)); return el; };
      const statusError = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: '' });
      const askStatus = async (on, el) => {
        s.codes = []; statusError.hidden = true;
        if (!on) return;
        try { s.codes = (await statusView.connected(ds)).codes; } catch (err) { el.checked = false; statusError.textContent = status.refusal(err); statusError.hidden = false; }
      };
      // Without a server the statuses are the person's own, one a line.
      const server = !!status.from(await datasets.get(ds.id)); let asks = own && !server; const words = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '6', label: t('sitecheck.statuses'), help: t('sitecheck.statuses.help'), 'data-site-statuses': '' }));
      if (!server) { words.value = (await checklists.statusList()).map((x) => x.title).join('\n'); words.hidden = !asks; }
      await count();
      const ok = await dialog.open({ title: t('sitecheck.phone'), size: 'md',
        body: h('div', { class: 'dm-stack', 'data-site-phone': '' }, h('p', { class: 'dm-help', text: t('sitecheck.phone.hint') }),
          marked ? null : h('div', { class: 'dm-stack-xs' }, types.map((x) => box(`${x} (${i18n.formatNumber(classes.filter((c) => c.typ === x).reduce((n, c) => n + c.n, 0))})`, true, (on) => { if (on) s.types.add(x); else s.types.delete(x); count(); }, { 'data-site-type': x }))),
          marked || storeys.length < 2 ? null : basic.select(t('sitecheck.storey'), [{ value: '', label: t('sitecheck.storey.all') }].concat(storeys.map((x) => ({ value: x, label: x }))), '', (v) => { s.storey = v; count(); }, { 'data-site-storey': '' }),
          server ? box(t('sitecheck.askstatus'), false, askStatus, { 'data-site-askstatus': '' }) : box(t('sitecheck.askstatus.own'), asks, (on) => { asks = on; words.hidden = !on; }, { 'data-site-askstatus-own': '' }), server ? null : words, statusError, says),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('field.review.go'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      if (asks) { await checklists.keepStatuses(String(words.value || '')); s.codes = await checklists.statusList(); }
      const made = await checklists.formOf(ds, s.chosen, s.codes);
      ctx.store.set({ devicesPending: { name: made.pack.name, label: made.form.title, blob: made.pack.blob, kind: 'field-form' } });
      ctx.shell.log(t('sitecheck.sent', { name: made.form.title }), 'ok');
      ctx.store.set({ delaTab: 'devices' });
      ctx.shell.activate('dela');
      return made;
    }

    /** @param {any} ctx shell context @param {any} ds the chosen model @returns {{el: HTMLElement, state: any, refresh: () => Promise<void>}} */
    function create(ctx, ds) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'site-checklist' });
      const s = { rows: /** @type {any[]} */ ([]), statuses: /** @type {any[]} */ ([]), open: /** @type {any[]} */ ([]), server: false, air: /** @type {any} */ ({ has: false, rows: [] }), busy: '', said: '', error: '' };
      const work = async (what, fn) => {
        if (s.busy) return;
        s.busy = what; s.said = ''; s.error = ''; draw();
        try { await fn(); } catch (err) { s.error = status.refusal(err); ctx.shell.log(s.error, 'error'); } finally { s.busy = ''; draw(); }
      };
      async function read() { s.server = !!status.from(await datasets.get(ds.id)); s.rows = await checklists.results(ds.id); s.statuses = await checklists.statuses(s.rows); s.open = await checklists.deviations(s.rows); s.air = await air.read(ds.id); }
      const refresh = () => read().then(() => draw(), (err) => D.log('site-checklist', err));
      /** Skicka status: what the server's journal lacks, one by one. */
      const sendStatuses = () => work('status', async () => {
        const link = await statusView.connected(ds);
        let model = link.models[0].id;
        if (link.models.length > 1) {
          const choice = basic.select(t('elstatus.model'), link.models.map((m) => ({ value: m.id, label: m.name })), model, (v) => { model = v; }, { 'data-site-model': '' });
          if ((await dialog.open({ title: t('sitecheck.status.send', { n: s.statuses.length }), body: h('div', { class: 'dm-stack' }, choice), actions: [{ label: t('common.cancel'), value: false }, { label: t('elstatus.send'), variant: 'primary', value: true, primary: true }] })) !== true) return;
        }
        const journal = await link.server.opencde.elementStatus(link.server.connector, link.server.cde.projectId, model);
        const list = status.missing(s.statuses, journal ? journal.entries : []);
        const got = await status.send(link.server, model, list);
        s.said = list.length ? t('elstatus.done', { n: got.done.length }) : t('sitecheck.status.none');
        ctx.shell.log(s.said, 'ok');
        if (got.error) throw got.error;
      });
      /** Avvikelser till ärenden: a local BCF dataset, each deviation once. */
      const issues = () => work('issues', async () => {
        const rows = s.open;
        const name = t('sitecheck.issues.name', { name: ds.name });
        const blob = await checklists.issuesFile(ds, rows);
        const importer = await D.ensure(['cde'], () => D.require('io/importers/bcf'));
        const meta = await importer.importFile(new File([blob], D.require('platform/files').safeName(name, 'bcfzip'), { type: 'application/zip' }), {}, name);
        // Every new dataset is chosen by the app: the checklist, whose card this is, stays the one that is open.
        ctx.store.set({ selectedId: ds.id });
        await checklists.markIssued(rows); await read();
        s.said = t('sitecheck.issues.done', { n: rows.length, name: meta.name });
        ctx.shell.log(s.said, 'ok');
      });
      /** What each element is now, by the phone's own statuses. */
      function nowPart() {
        const list = checklists.latest(s.rows); if (!list.length) return null; const said = (/** @type {string} */ x) => (i18n.has('elstatus.code.' + x) ? t('elstatus.code.' + x) : x);
        const by = new Map(); for (const r of list) by.set(said(r.status), (by.get(said(r.status)) || 0) + 1); const day = (/** @type {any} */ r) => String(r.insamlad || '').slice(0, 10);
        return h('details', { class: 'dm-more', 'data-site-now': String(list.length) }, h('summary', { text: t('sitecheck.now', { n: list.length, by: Array.from(by, ([x, n]) => `${x} ${i18n.formatNumber(n)}`).join(', ') }) }),
          h('div', { class: 'dm-stack-xs' }, h('ul', { class: 'dm-stack-xs' }, list.slice(0, 100).map((r) => h('li', { class: 'dm-row-wrap', 'data-site-now-of': r.globalid }, h('span', { class: 'dm-grow dm-small', text: [r.objekt || r.klass, r.plan].filter(Boolean).join(' · ') }), h('span', { class: 'dm-help dm-xs', text: [said(r.status), day(r), r.anmarkning].filter(Boolean).join(' · ') })))),
          list.length > 100 ? h('p', { class: 'dm-help dm-small', text: t('elstatus.more', { n: list.length - 100 }) }) : null));
      }
      function draw() {
        const n = (r) => i18n.formatNumber(s.rows.filter((x) => x.resultat === r).length);
        const answers = s.rows.filter((x) => x.resultat).length;
        const button = (o) => basic.button(Object.assign({ size: 'sm', disabled: !!s.busy }, o));
        replace(el, h('h3', { text: t('sitecheck.title') }), h('p', { class: 'dm-help', text: t('sitecheck.help') }),
          h('div', { class: 'dm-row-wrap' }, button({ label: t('sitecheck.phone'), icon: 'smartphone', title: t('sitecheck.phone.tip'), 'data-site-tophone': '', onClick: () => work('phone', () => toPhone(ctx, ds)) }),
            s.air.has ? button({ label: t('airlist.phone'), icon: 'ruler', title: t('airlist.phone.tip'), loading: s.busy === 'air', 'data-airlist-tophone': '', onClick: () => work('air', () => air.toPhone(ctx, ds)) }) : null,
            button({ label: t('sitecheck.edit'), icon: 'list-checks', variant: 'ghost', title: t('sitecheck.edit.tip'), 'data-site-editlists': '', onClick: () => edit().catch((err) => D.require('ui/overlays').failed(ctx.shell, err)) })),
          answers ? h('p', { 'data-site-summary': '', text: t('sitecheck.summary', { n: answers, ok: n('ok'), bad: n('avvikelse'), none: n('ej_aktuellt') }) }) : null,
          s.rows.length ? h('div', { class: 'dm-row-wrap' }, button({ label: t('sitecheck.answers'), icon: 'table', variant: 'ghost', title: t('sitecheck.answers.tip'), 'data-site-answers': '', onClick: () => { D.require('data/open-in').open(ctx, s.rows[0].tableId); } }),
            s.open.length ? button({ label: t('sitecheck.issues', { n: s.open.length }), icon: 'message-square', title: t('sitecheck.issues.tip'), loading: s.busy === 'issues', 'data-site-issues': '', onClick: issues }) : null,
            s.server && s.statuses.length ? button({ label: t('sitecheck.status.send', { n: s.statuses.length }), icon: 'upload', title: t('sitecheck.status.tip'), loading: s.busy === 'status', 'data-site-status-send': '', onClick: sendStatuses }) : null) : null,
          nowPart(), air.part(ctx, ds, s.air, draw),
          s.said ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-site-said': '', text: s.said }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-site-error': '', text: s.error }) : null);
      }
      draw(); refresh();
      return { el, state: s, refresh, sendStatuses, issues };
    }
    return { edit, toPhone, create };
  });
})();
