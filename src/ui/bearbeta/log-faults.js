// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Felanmälan och arbetsorder (P-2549), a section of Loggbok in Bearbeta: what has been reported in the building and the work ordered for it, with the next step on the row
 * (data/faults): reported, ordered, started, done. *Ny felanmälan* writes one that came by telephone or by word of mouth, *Till telefonen* sends the rooms so that a fault can
 * be reported from a room's QR label, and *Läs in* takes the reports that have come back, from a file or among the app's datasets (data/fault-report). An order is closed only when
 * each of its points is ticked. All of it becomes steps in Ändringar.
 *
 * A text is looked through for personal data before it is written (ui/share/issue-review). Who reported is shown from the file the report came in and never written in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-faults', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'data/faults', 'data/fault-report', 'data/log-files', 'data/datasets', 'data/dataset-files', 'platform/files'], (base, basic, overlays, opForm, faults, report, logFiles, datasets, datasetFiles, files) => {
    const { h, t, i18n, replace } = base; const clean = (/** @type {any} */ v) => String(v === undefined || v === null ? '' : v).trim();
    const BADGE = { reported: 'warn', ordered: null, started: null, done: 'ok', noaction: null }; /** Closed ones shown before they are asked for. */ const CLOSED = 5; const ended = (/** @type {any} */ r) => r.state === 'done' || r.state === 'noaction';
    /** The reports of the BCF files among the datasets, read once per version. @type {Map<string, {at: string, reports: any[]}>} */ const READ = new Map();
    /** @returns {Promise<any[]>} every report that the app has from a file, with its dataset */
    async function known() {
      const out = [];
      for (const d of await datasets.list()) {
        if (!d.source || d.source.format !== 'bcf' || !d.source.fileName) continue; const at = String(d.updatedAt || ''); const had = READ.get(d.id); if (had && had.at === at) { out.push(...had.reports); continue; }
        let reports = /** @type {any[]} */ ([]);
        try { const one = (await datasetFiles.list(d.id, 'original'))[0]; const file = one ? await datasetFiles.read(d.id, one.name) : null; if (file) reports = await report.read(file.bytes); } catch (err) { D.log('log-faults', 'a BCF file was not read', err); }
        READ.set(d.id, { at, reports }); out.push(...reports);
      }
      return out;
    }

    /** @param {{ctx?: any, name?: () => string, datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], picked?: () => number[]}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), rows: /** @type {any[]} */ ([]), known: /** @type {any[]} */ ([]), open: '', row: 0, error: '', busy: '', all: false };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-faults': '' }); let form = /** @type {any} */ (null); let turn = 0;
      const id = () => (options.datasetId ? options.datasetId() : ''); const ops = () => (options.ops ? options.ops() : []); const can = () => !!options.addAll && !!s.read && !s.read.old;
      /** A report or an order that waits in Ändringar is not made twice. */
      const waits = (/** @type {any} */ r) => { const own = [r.request, ...r.orders].filter(Boolean).flatMap((x) => [String(x.id), x.guid]); return ops().some((op) => (op.tool === 'create_project_order' && (op.requests || []).some((/** @type {any} */ x) => own.includes(String(x)))) || (op.tool === 'set_entity_attributes' && own.includes(String(op.id)))); };
      const coming = () => new Set(ops().filter((op) => op.tool === 'create_action_request').map((op) => op.identification));
      /** What has come from the phone and is not in the model nor on its way there. */
      const fresh = (/** @type {any[]} */ list) => { const have = coming(); for (const r of s.read ? s.read.requests || [] : []) have.add(r.ident); const seen = new Set(); return list.filter((x) => !have.has(x.ident) && !seen.has(x.ident) && seen.add(x.ident)); };
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.rows = faults.rowsOf(read); if (s.row && !s.rows.some((r) => r.key === s.row)) shut(); render();
        const list = await known().catch((err) => { D.log('log-faults', err); return []; }); if (my !== turn || s.gone) return; s.known = list; render();
      }
      const put = async (/** @type {any[]} */ steps, /** @type {string} */ said) => { const out = options.addAll ? await options.addAll(steps) : null; if (!out || out.refused) return out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps'); overlays.toast.show(said, { kind: 'ok' }); return ''; };
      function shut() { s.open = ''; s.row = 0; }
      const toggle = (/** @type {string} */ what, row = 0) => () => { const same = s.open === what && s.row === row; shut(); if (!same) { s.open = what; s.row = row; } s.error = ''; render(); };
      const done = (/** @type {string} */ error) => { if (error) return error; shut(); render(); return ''; };
      const field = (/** @type {string} */ key, more = {}) => Object.assign({ key, label: t('logbook.fault.' + key), tip: t(`logbook.fault.${key}.tip`) }, more);
      /** The texts as they may be written: personal data masked unless the person keeps it; null when the person says no. @param {string[]} texts @param {string[]} [names] who reported, taken out of the words */
      async function reviewed(texts, names = []) {
        await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['share'], () => resolve(null))).catch(reject); });
        const ok = await D.require('ui/share/issue-review').issue(options.ctx || null, { texts: Object.fromEntries(texts.map((x, i) => ['t' + i, x])), names, reporter: true, help: t('logbook.fault.review'), file: options.name ? options.name() : '' });
        return ok ? texts.map((_x, i) => ok.texts['t' + i]) : null;
      }
      /** The ids of GlobalIds in this model. @param {string[]} guids */
      async function idsOf(guids) {
        const out = new Map(); if (!guids.length) return out; const { engine } = await datasets.ensureOpen(id()); const r = await engine.exec('select guid, id from data where guid in (select value from json_each(?))', [JSON.stringify(guids)]); for (const x of r[0] ? r[0].values : []) out.set(String(x[0]), Number(x[1]));
        // A storey is no row of the table; it is named by its GlobalId when the file has it.
        const left = guids.filter((g) => !out.has(g)); if (left.length) { const e = await engine.exec("select id, attribut from _entities where upper(typ) in ('IFCBUILDINGSTOREY', 'IFCBUILDING', 'IFCSITE')").catch(() => []); for (const x of e[0] ? e[0].values : []) for (const g of left) if (String(x[1] || '').includes(`'${g}'`)) out.set(g, Number(x[0])); }
        return out;
      }
      /** Takes reports into the model. @param {any[]} reports @returns {Promise<string>} the error, or nothing */
      async function take(reports) {
        const list = fresh(reports); if (!list.length) return t(reports.length ? 'logbook.fault.err.had' : 'logbook.fault.err.empty');
        const words = await reviewed(list.map((x) => x.words), Array.from(new Set(list.map((x) => x.by).filter(Boolean)))); if (!words) return '';
        const ids = await idsOf(Array.from(new Set(list.flatMap((x) => x.places)))); const lost = list.filter((x) => x.places.length && !x.places.some((/** @type {string} */ g) => ids.has(g))).length;
        const photos = list.flatMap((x) => x.photos);
        const error = await logFiles.within(id(), photos, (kept) => { let n = 0; return put(faults.requestSteps(s.read, list.map((x, i) => ({ ident: x.ident, words: words[i], subject: x.subject, day: x.day, ids: x.places.map((/** @type {string} */ g) => ids.get(g)).filter((/** @type {any} */ v) => v !== undefined), documents: x.photos.map(() => kept[n++]) }))), t('logbook.fault.taken', { n: list.length })); });
        if (!error && lost) overlays.toast.show(t('logbook.fault.lost', { n: lost }), { kind: 'warn' }); return error;
      }
      const run = (/** @type {string} */ what, /** @type {() => Promise<string|void>} */ fn) => async () => { if (s.busy) return; s.busy = what; s.error = ''; render(); try { s.error = (await fn()) || ''; } catch (err) { s.error = String((err && /** @type {any} */ (err).message) || err); } s.busy = ''; if (!s.gone) render(); };
      const fromFile = run('file', async () => { const got = []; for (const f of await files.pick({ accept: '.bcf,.bcfzip', multiple: true })) got.push(...await report.read(new Uint8Array(await f.arrayBuffer()), { all: true })); return got.length ? take(got) : ''; });
      /** The rooms to the phone, after a look at what leaves. */
      const toPhone = run('phone', async () => {
        await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['kontrollera'], () => resolve(null))).catch(reject); }); const ctx = options.ctx; const faultForm = D.require('data/fault-form');
        const ds = await datasets.get(id()); const places = await faultForm.placesOf(ds, s.read); if (!places.length) return t('logbook.fault.err.rooms'); const told = new Set(places.flatMap((/** @type {any} */ p) => p.told.map((/** @type {any} */ x) => x.ident))).size;
        const ok = await overlays.dialog.open({ title: t('photo.phone.review.title'), body: h('div', { class: 'dm-stack', 'data-fault-review': '' }, h('p', { text: t('logbook.fault.phone.text', { name: ds.name }) }), h('ul', null, h('li', { text: t('logbook.fault.phone.places', { n: i18n.formatNumber(places.length), names: i18n.listOf(places.map((/** @type {any} */ p) => p.name), 20) }) }), told ? h('li', { text: t('logbook.fault.phone.told', { n: told }) }) : null),
          h('p', { class: 'dm-help', text: t('logbook.fault.phone.back') }), h('p', { class: 'dm-help', text: t('logbook.fault.phone.server') })), actions: [{ label: t('common.cancel'), value: false }, { label: t('field.review.go'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return ''; const made = await faultForm.formOf(ds, places);
        ctx.store.set({ devicesPending: { name: made.pack.name, label: made.form.title, blob: made.pack.blob, kind: 'field-form' }, delaTab: 'devices' }); ctx.shell.log(t('sitecheck.sent', { name: made.form.title }), 'ok'); ctx.shell.activate('dela'); return '';
      });
      const small = (/** @type {string} */ what, /** @type {any} */ r, /** @type {string} */ icon) => { const on = s.open === what && s.row === r.key; return basic.button({ label: t(on ? 'common.cancel' : 'logbook.fault.' + what), icon: on ? 'x' : icon, size: 'sm', variant: 'ghost', title: t(on ? 'logbook.upkeep.cancel.tip' : `logbook.fault.${what}.tip`), ['data-log-fault-' + what]: String(r.key), onClick: toggle(what, r.key) }); };
      /** What comes next, on the row itself. @param {any} r */
      function steps(r) {
        if (waits(r)) return h('span', { class: 'dm-muted dm-small', 'data-log-fault-waits': '', text: t('logbook.fault.waits') });
        return h('div', { class: 'dm-row-wrap' }, r.state === 'reported' ? [small('order', r, 'plus'), small('close', r, 'x')] : r.state === 'ordered' ? [small('start', r, 'chevron-right'), small('done', r, 'check')] : r.state === 'started' ? small('done', r, 'check') : null);
      }
      function formOf(/** @type {any} */ r) {
        const day = i18n.formatDate();
        if (s.open === 'new') return opForm.create({ name: 'log-fault-new', grid: true, label: t('logbook.fault.add'), tip: t('logbook.fault.add.tip'), icon: 'plus', values: { subject: faults.SUBJECTS[0], words: '', how: 'PHONE', day },
          fields: [field('subject', { type: 'select', options: () => faults.SUBJECTS.map((x) => ({ value: x, label: t('fault.subject.' + x) })) }), field('words', { type: 'textarea' }), field('how', { type: 'select', options: () => opForm.choices(faults.WAYS, (x) => t('logbook.fault.how.' + x)) }), field('day', { type: 'date' })],
          go: async (v) => { if (!clean(v.words)) return t('logbook.fault.err.words'); const words = await reviewed([clean(v.words)]); if (!words) return ''; return done(await put(faults.requestSteps(s.read, [{ ident: report.numberOf(crypto.randomUUID()), words: words[0], subject: t('fault.subject.' + v.subject), how: v.how, day: v.day, ids: Array.from(new Set((options.picked ? options.picked() : []).map(Number))) }]), t('logbook.fault.added'))); } });
        if (!r) return null;
        if (s.open === 'order') return opForm.create({ name: 'log-fault-order', grid: true, label: t('logbook.fault.order'), tip: t('logbook.fault.order.go.tip'), icon: 'plus', values: { what: r.name, organisation: '', due: '', urgent: false, points: t('logbook.fault.points.usual') },
          fields: [field('what'), field('organisation'), field('due', { type: 'date' }), field('urgent', { type: 'switch' }), field('points', { type: 'textarea' })],
          go: async (v) => { const texts = await reviewed([clean(v.what), clean(v.points)]); if (!texts) return ''; return done(await put(faults.orderSteps(s.read, ops(), r, Object.assign({}, v, { what: texts[0], points: texts[1] })), t('logbook.fault.ordered', { name: r.name }))); } });
        if (s.open === 'start') return opForm.create({ name: 'log-fault-start', label: t('logbook.fault.start'), tip: t('logbook.fault.start.go.tip'), icon: 'chevron-right', values: { day }, fields: [field('day', { type: 'date' })], go: async (v) => done(await put(faults.startSteps(r, v.day), t('logbook.fault.begun', { name: r.name }))) });
        if (s.open === 'done') return opForm.create({ name: 'log-fault-done', label: t('logbook.fault.done'), tip: t('logbook.fault.done.go.tip'), icon: 'check', values: { day }, fields: [...r.points.map((/** @type {string} */ x, /** @type {number} */ i) => ({ key: 'point' + i, label: x, tip: t('logbook.fault.point.tip'), type: /** @type {any} */ ('switch') })), field('day', { type: 'date' })],
          go: async (v) => done(await put(faults.doneSteps(r, v.day, r.points.map((/** @type {string} */ _x, /** @type {number} */ i) => i).filter((/** @type {number} */ i) => v['point' + i])), t('logbook.fault.finished', { name: r.name }))) });
        if (s.open === 'close') return opForm.create({ name: 'log-fault-close', label: t('logbook.fault.close'), tip: t('logbook.fault.close.go.tip'), icon: 'check', values: {}, fields: [], go: async () => done(await put(faults.closeSteps(r), t('logbook.fault.closed', { name: r.name }))) });
        return null;
      }
      function rowEl(/** @type {any} */ r) {
        const by = r.request ? (s.known.find((x) => x.ident === r.ident) || {}).by : ''; const where = i18n.listOf(r.places.map((/** @type {any} */ p) => p.name || p.cls), 3);
        return h('tr', { 'data-log-fault-row': String(r.key), 'data-log-fault-state': r.state }, h('td', { 'data-tip': r.words || null }, r.name, h('div', { class: 'dm-muted dm-small', text: [r.ident, r.about].filter(Boolean).join(' · ') }), by ? h('div', { class: 'dm-muted dm-small', 'data-log-fault-by': '', 'data-tip': t('logbook.fault.by.tip'), text: t('logbook.fault.by', { name: by }) }) : null), h('td', { text: where || '–' }),
          h('td', null, h('dm-badge', { kind: BADGE[/** @type {'done'} */ (r.state)], text: t('logbook.fault.state.' + r.state) }), r.urgent && !ended(r) ? [' ', h('dm-badge', { kind: 'error', text: t('logbook.fault.urgent') })] : null, r.other ? h('div', { class: 'dm-muted dm-small', text: r.other }) : null),
          h('td', null, r.day && ended(r) ? h('span', { class: 'dm-nowrap', text: r.day }) : r.due ? [h('span', { class: 'dm-nowrap', text: r.due }), r.late ? [' ', h('dm-badge', { kind: 'error', text: t('logbook.upkeep.state.overdue') })] : null] : '–', r.actors.length ? h('div', { class: 'dm-muted dm-small', text: r.actors.join(', ') }) : null), can() ? h('td', null, steps(r)) : null);
      }
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (!s.read) { replace(el); return; }
        const row = s.rows.find((r) => r.key === s.row); if (can()) form = formOf(row); const news = fresh(s.known); const closed = s.rows.filter(ended); const list = s.all ? s.rows : s.rows.filter((r) => !ended(r)).concat(closed.slice(0, CLOSED)); const wait = coming().size;
        const open = (/** @type {string} */ what, /** @type {string} */ icon) => basic.button({ label: t(s.open === what ? 'common.cancel' : 'logbook.fault.' + what), icon: s.open === what ? 'x' : icon, size: 'sm', title: t(s.open === what ? 'logbook.upkeep.cancel.tip' : `logbook.fault.${what}.tip`), ['data-log-fault-' + what]: '', onClick: toggle(what) });
        replace(el, list.length ? h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-log-fault-rows': String(s.rows.length) }, h('thead', null, h('tr', null, ['name', 'place', 'state', 'due'].map((k) => h('th', { scope: 'col', text: t('logbook.fault.col.' + k) })), can() ? h('th', { scope: 'col' }, h('span', { class: 'dm-visually-hidden', text: t('logbook.fault.col.next') })) : null)), h('tbody', null, list.map(rowEl)))) : h('p', { class: 'dm-help dm-small', 'data-log-fault-none': '', text: t(s.read.old ? 'logbook.event.err.old' : 'logbook.fault.none') }),
          closed.length > CLOSED ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(s.all ? 'logbook.fault.fewer' : 'logbook.fault.more', { n: closed.length - CLOSED }), size: 'sm', variant: 'ghost', title: t('logbook.fault.more.tip'), 'data-log-fault-all': '', onClick: () => { s.all = !s.all; render(); } })) : null,
          wait ? h('p', { class: 'dm-help dm-small', 'data-log-fault-coming': String(wait), text: t('logbook.fault.waiting', { n: wait }) }) : null,
          can() && news.length ? h('div', { class: 'dm-row-wrap', 'data-log-fault-news': String(news.length) }, h('p', { class: 'dm-small', text: t('logbook.fault.news', { n: news.length }) }), basic.button({ label: t('logbook.fault.take'), icon: 'download', size: 'sm', loading: s.busy === 'take', title: t('logbook.fault.take.tip'), 'data-log-fault-take': '', onClick: run('take', () => take(news)) })) : null,
          row && form ? h('strong', { class: 'dm-small', text: `${t('logbook.fault.' + s.open)}: ${row.name}` }) : null, form && s.open === 'new' ? h('p', { class: 'dm-help dm-small', text: t('logbook.fault.new.on') }) : null, form ? form.el : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-fault-error': '', text: s.error }) : null,
          can() ? h('div', { class: 'dm-row-wrap' }, open('new', 'plus'), basic.button({ label: t('logbook.fault.file'), icon: 'upload', size: 'sm', loading: s.busy === 'file', title: t('logbook.fault.file.tip'), 'data-log-fault-file': '', onClick: fromFile }), options.ctx ? basic.button({ label: t('sitecheck.phone'), icon: 'smartphone', size: 'sm', loading: s.busy === 'phone', title: t('logbook.fault.phone.tip'), 'data-log-fault-phone': '', onClick: toPhone }) : null) : null);
      }
      return { el, state: s, show, render, take, form: () => form, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'faults', title: 'logbook.fault.title', create };
  });
})();
