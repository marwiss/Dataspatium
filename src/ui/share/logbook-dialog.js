// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Byggnadens loggbok* (P-1093, B-260): what the owner is handed of a building model, as the files the person chooses: documents, Excel, CSV and
 * JSON (io/exporters/logbook) and a linked container (io/exporters/icdd, ISO 21597), of the same logbook. The dialog says what the logbook holds and what is missing
 * before anything is made. What leaves goes through the review (ui/share/review): the datasets, the model among them when it goes
 * along, and the control plan's points. The container holds the document, the logbook's tables, the model, the datasets and the
 * control plan's and the diary's attachments, with the tables' rows and the attachments linked to the model's elements by GlobalId.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/logbook', ['ui/base', 'data/datasets', 'data/kinds', 'data/share-scan', 'ui/share/review', 'ui/share/icdd', 'io/exporters/icdd'], (base, datasets, kinds, shareScan, review, icddDialog, icdd) => {
    const { h, t, i18n, replace } = base;
    const n = (v) => i18n.formatNumber(v);
    /** The files to choose among, and those chosen from the start. */ const FORMATS = ['docx', 'pdf', 'html', 'xlsx', 'csv', 'json', 'icdd']; const FIRST = ['docx', 'icdd']; const HANDOVER = ['docx', 'json', 'icdd'];
    const DOCUMENTS = ['docx', 'pdf', 'html']; const ICONS = { xlsx: 'table', csv: 'table', json: 'braces', icdd: 'package' };

    /**
     * The logbook's free texts as the review lets them leave. The model's people and contact details go only when the model goes
     * along and the person keeps them; else they are taken out here too.
     * @param {any} L @param {string} id @param {any} tr the review's choices for the model, null when it was not reviewed
     */
    async function cleaned(L, id, tr) {
      const ifc = (tr && tr.ifc) || {};
      // The consumption taken out of the model in the review leaves the lists too (P-2155).
      if (ifc.consumption === 'remove') L = Object.assign({}, L, { parts: (L.parts || []).filter((p) => p.id !== 'consumption'), missing: (L.missing || []).filter((m) => m.code !== 'consumptionfiner') });
      const mask = !tr || !!ifc.text || !!tr.filename; const unnamed = !tr || !!ifc.persons;
      const people = unnamed ? await shareScan.peopleOf(id).catch(() => null) : null;
      const names = people ? Array.from(new Set(people.persons.map((p) => String(p.label || '')).filter((x) => x.length > 2))) : [];
      if (!mask && !names.length) return L;
      return D.require('analysis/logbook').texts(L, async (list) => {
        let out = list.slice();
        if (mask) {
          const hits = await shareScan.personalTexts(Object.fromEntries(list.map((x, i) => [String(i), x])));
          for (const k of hits) out[Number(k)] = await shareScan.maskText(list[Number(k)]);
        }
        if (names.length) out = out.map((x) => shareScan.withoutNames(x, names, '[***]'));
        return out;
      });
    }

    /** The diary's files as the review lets them leave: those the person keeps, the Word files cleaned. @param {string} id @param {any} tr @returns {Promise<Array<{sum: string, name: string, bytes: Uint8Array}>>} */
    async function diaryFiles(id, tr) {
      if (tr.logbookfiles) return [];
      const files = D.require('data/log-files'); const out = [];
      for (const f of await files.list(id)) { const got = await files.get(id, f.sum); if (got) out.push(got); }
      return tr.words ? D.require('data/word-files').cleaned(out) : out;
    }

    /**
     * The files. @param {{ctx: any, model: any, name: string, formats: string[], raw: any, source: any, withModel: boolean, reviewed: boolean, ids: string[], points: any[]|null, transform: Record<string, any>, author?: string, earlier?: any}} o
     *   `withModel`: the model lies in the container; `reviewed`: the review was of the model too, else the lists are masked; `author`: the container's, as the review lets it leave; `earlier`: the logbook it follows (analysis/logbook readEarlier)
     */
    async function make(o) {
      const logbook = D.require('analysis/logbook'); const report = D.require('docgen/logbook-report'); const writer = D.require('io/exporters/logbook'); const digest = D.require('platform/digest');
      const { services } = o.ctx; const safe = (name, ext) => services.files.safeName(name, ext); const boxed = o.formats.includes('icdd'); const withModel = boxed && o.withModel;
      // Without a container the datasets are only named in the lists, and are not written out.
      const sent = boxed ? await icddDialog.documentsOf(o.ctx, (withModel ? [o.model.id] : []).concat(o.ids), o.transform) : { documents: [], metas: await Promise.all(o.ids.map((id) => datasets.get(id))), pictures: [] };
      const given = []; for (const m of sent.metas) if (m.id !== o.model.id) given.push({ id: m.id, name: await shareScan.nameOf(m, o.transform[m.id] || {}), about: kinds.summary(m), kinds: await logbook.kindsIn(m) });
      const copy = sent.documents.find((d) => d.key === o.model.id); const sum = copy ? await digest.sha256Hex(copy.bytes) : '';
      const source = Object.assign({}, o.source, sum && sum !== o.source.sum ? { sent: sum } : {});
      const L = logbook.build(o.raw, { name: o.name, date: i18n.formatDate(), points: o.points, attached: await logbook.attached(o.points), seen: await logbook.seen(o.model.id), datasets: given, source });
      const out = await cleaned(L, o.model.id, o.reviewed ? o.transform[o.model.id] || {} : null);
      // Compared as both left the app: names taken out of the earlier one are taken out here too.
      if (o.earlier) { logbook.follow(out, o.earlier); out.changes = logbook.compare(o.earlier, out); }
      const files = [];
      for (const format of o.formats.filter((x) => x !== 'icdd')) { const got = await writer.write(out, format); files.push({ format, blob: got.blob, name: safe(report.title(out), got.ending) }); }
      if (!boxed) return { logbook: out, files, container: null, pictures: [] };
      const doc = files.find((x) => DOCUMENTS.includes(x.format)) || { blob: (await writer.write(out, 'docx')).blob, name: safe(report.title(out), 'docx') };
      const documents = [{ key: 'logbook', name: report.title(out), file: doc.name, bytes: new Uint8Array(await doc.blob.arrayBuffer()), description: t('logbook.doc.what') }];
      const links = []; const model = withModel ? o.model.id : '';
      const have = new Set(o.raw.elements.map((e) => e.guid));
      if (model) links.push([{ key: 'logbook' }, { key: model }]);
      for (const d of given) links.push([{ key: 'logbook' }, { key: d.id }]);
      links.push(...await icddDialog.linksOf(sent.metas, o.transform));
      // The attachments, each linked to the elements its control point is about.
      let k = 0;
      for (const p of o.points || []) for (const v of p.verifications) for (const f of v.files || []) {
        const key = `attachment:${k++}`; const own = model ? (p.elements || []).filter((g) => have.has(g)) : [];
        documents.push({ key, name: f.name, file: f.name, bytes: f.bytes, description: p.title });
        if (own.length) for (const g of own) links.push([{ key }, { key: model, id: g, field: 'GlobalId' }]); else links.push([{ key: 'logbook' }, { key }]);
      }
      // The diary's own, each linked to what its events were about.
      if (model) for (const f of await diaryFiles(model, o.transform[model] || {})) {
        const key = 'diary:' + f.sum; documents.push({ key, name: f.name, file: f.name, bytes: f.bytes, description: t('logbook.diary') }); links.push([{ key: 'logbook' }, { key }]);
        const about = new Set((o.raw.read ? o.raw.read.events : []).filter((e) => e.documents.some((d) => d.sum === f.sum)).flatMap((e) => e.elements.map((x) => x.guid)));
        for (const g of about) if (have.has(g)) links.push([{ key }, { key: model, id: g, field: 'GlobalId' }]);
      }
      for (const table of logbook.tables(out)) {
        const label = t('logbook.table.' + table.id);
        documents.push({ key: 'table:' + table.id, name: label, file: safe(label, 'csv'), bytes: new Uint8Array(await (await D.require('io/export').csvOf(table.columns, table.rows)).arrayBuffer()), description: '' });
        const at = table.columns.findIndex((c) => c.name === 'guid');
        if (model && at >= 0) for (const g of new Set(table.rows.map((r) => r[at]))) if (have.has(g)) links.push([{ key: 'table:' + table.id, id: g, field: 'guid' }, { key: model, id: g, field: 'GlobalId' }]);
      }
      // The logbook as data, for other programs and for the next logbook, which reads the days and the changes from it.
      documents.push({ key: 'data', name: t('logbook.data'), file: safe(t('logbook.data'), 'json'), bytes: new TextEncoder().encode(JSON.stringify(logbook.dataOf(out))), description: t('logbook.data.what') });
      links.push([{ key: 'logbook' }, { key: 'data' }]);
      const container = await icdd.build({ name: report.title(out), description: t('logbook.doc.what'), creator: o.author || '', documents: documents.concat(sent.documents), links, note: t('icdd.readme'), ontologies: icddDialog.ontologies() });
      files.push({ format: 'icdd', blob: container.blob, name: safe(report.title(out), 'icdd') });
      return { logbook: out, files, container, pictures: sent.pictures };
    }

    /** What a logbook is made of: the model's own, its control plan's points and its source. @param {string} id */
    async function read(id) {
      const logbook = D.require('analysis/logbook'); const plan = D.require('data/control-plan');
      const [raw, points, source, drafts] = await Promise.all([logbook.gather(id), plan.has(id).then((yes) => (yes ? plan.list(id) : null)), D.require('io/exporters/logbook').sourceOf(id), D.require('data/model-drafts').open(id)]);
      return { raw, points, source, waiting: drafts.current ? drafts.current.ops : [] };
    }
    /** The parts without the consumption by the year and by the month, unless each is taken along: that of one home may be personal data (P-2011, P-2178). @param {any} raw @param {{consumption?: boolean, months?: boolean}} pick */
    const taking = (raw, pick) => Object.assign({}, raw, { parts: (raw.parts || []).flatMap((p) => { if (p.id !== 'consumption') return [p]; const x = p.x ? D.require('analysis/logbook-consumption').chosen(p.x, { years: !!pick.consumption, months: !!pick.months }) : null; return x ? [Object.assign({}, p, { x })] : []; }) });
    /**
     * The files once the person has gone through what they hold; null when they said no.
     * @param {any} ctx @param {any} model @param {{name: string, formats: string[], raw: any, source: any, points: any[]|null, ids: string[], withModel: boolean, strict?: boolean, earlier?: any, back?: any}} o back: from the review's `after`, whose 'back' is then an answer too
     */
    async function reviewed(ctx, model, o) {
      const boxed = o.formats.includes('icdd'); const withModel = o.withModel && boxed;
      // The lists are the model's own words, so without a container the review is of the model; one that stays out of the container has them masked instead.
      const leaving = (withModel || !boxed ? [model.id] : []).concat(o.ids);
      const said = await review.review(ctx, leaving, { to: { kind: 'logbook' }, strict: o.strict, author: await D.require('data/comments').author(), back: o.back });
      if (!said || said === 'back') return said;
      // Its file stays, but the lists are made from it: a model marked sensitive is asked about all the same.
      if (!leaving.includes(model.id) && model.sensitivity === 'sensitive' && !(await review.warn(ctx, [model.id]))) return null;
      let released = /** @type {any[]|null} */ (null);
      if (o.points && o.points.length) { released = await review.points(ctx, { points: o.points }); if (!released) return null; }
      return make({ ctx, model, name: o.name, formats: FORMATS.filter((f) => o.formats.includes(f)), raw: o.raw, source: o.source, withModel, reviewed: leaving.includes(model.id), ids: o.ids, points: o.points ? released || [] : null, transform: said.transform, author: said.author, earlier: o.earlier });
    }

    /** What the logbook holds, and what it lacks. @param {any} L */
    function summary(L) {
      const kv = /** @type {any} */ (h('dm-kv', { 'data-logbook-facts': '' }));
      kv.items = [['products', L.products.length], ['materials', L.materials.length], ['hazards', L.hazards.length], ['documents', L.documents.length]].concat(L.controls ? [['control', L.controls.length]] : []).map(([k, v]) => ({ label: t('logbook.section.' + k), value: n(v) }));
      const words = D.require('analysis/logbook').words;
      return [kv, h('h4', { text: t('logbook.section.missing') }), L.missing.length
        ? h('ul', { class: 'dm-stack-xs dm-small', 'data-logbook-missing': String(L.missing.length) }, L.missing.map((m) => h('li', { 'data-logbook-lacks': m.code, text: words(m) })))
        : h('p', { class: 'dm-help dm-small', text: t('logbook.doc.nomissing') })];
    }

    /** @param {any} ctx the mode's context @param {any} model the model's dataset @returns {Promise<any|null>} what was made */
    async function create(ctx, model) {
      const { ui, store, shell } = ctx;
      const fail = (err) => { const said = String((err && err.message) || err); shell.log(said, 'error'); ui.toast.show(said, { kind: 'error' }); return null; };
      const name = /** @type {any} */ (h('dm-input', { label: t('logbook.name'), 'data-logbook-name': '' })); name.value = model.name;
      const toggle = (label, on, attrs, change) => { const sw = /** @type {any} */ (h('dm-switch', Object.assign({ label }, attrs))); sw.checked = on; sw.addEventListener('change', () => change(!!sw.checked)); return sw; };
      const pick = { formats: new Set(FIRST), model: true, control: true, consumption: false, months: false, handover: false, ids: new Set(), earlier: /** @type {any} */ (null) };
      const others = store.get().datasets.filter((d) => d.id !== model.id);
      // A dataset made from the model is about the building; the others are the person's to choose.
      for (const d of others) if (icddDialog.originsOf(d).includes(model.id)) pick.ids.add(d.id);
      const logbookOf = () => D.require('analysis/logbook');
      const taken = () => taking(raw, pick);
      let raw = /** @type {any} */ (null); let source = /** @type {any} */ (null); let seen = {}; let waiting = /** @type {any[]} */ ([]); let points = /** @type {any[]|null} */ (null);
      const holds = h('div', { class: 'dm-stack-sm', 'data-logbook-holds': '' }, h('dm-progress', { indeterminate: true, label: t('logbook.reading') }));
      /** What each document dataset holds, read once. @type {Map<string, string[]>} */ const inside = new Map();
      let turn = 0;
      const show = () => draw().catch((err) => { D.log('logbook', err); replace(holds, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); });
      const draw = async () => {
        const mine = ++turn; if (!raw) return;
        for (const d of others) if (pick.ids.has(d.id) && !inside.has(d.id)) inside.set(d.id, await logbookOf().kindsIn(d));
        const attached = pick.control ? await logbookOf().attached(points) : {};
        if (mine !== turn) return;
        const L = logbookOf().build(taken(), { name: model.name, date: i18n.formatDate(), points: pick.control ? points : null, attached, seen, datasets: others.filter((d) => pick.ids.has(d.id)).map((d) => ({ id: d.id, name: d.name, about: '', kinds: inside.get(d.id) })) });
        if (pick.earlier) logbookOf().follow(L, pick.earlier);
        const blank = pick.control ? logbookOf().scanned(points) : [];
        replace(holds, summary(L), days(L), blank.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('logbook.read'), icon: 'scan-line', size: 'sm', title: t('logbook.read.tip'), 'data-logbook-read': String(blank.length), onClick: () => readScans(blank) })) : null); follows(L);
      };
      /** The days of entry the model lacks, and the steps that write them there. @param {any} L */
      function days(L) {
        const list = raw.read ? logbookOf().entries(L, i18n.formatDate()) : [];
        const wait = waiting.length ? h('p', { class: 'dm-warn dm-small', 'data-logbook-waiting': String(waiting.length), text: t('logbook.waiting', { n: waiting.length }) }) : null;
        if (!list.length) return wait ? [wait] : [];
        if (raw.read.old) return [wait, h('p', { class: 'dm-help dm-small', text: t('logbook.enter.old') })];
        const entered = waiting.some((op) => op.tool === 'create_task' && op.name === list[0].name);
        const button = ui.button({ label: t('logbook.enter'), icon: 'pencil', size: 'sm', title: t('logbook.enter.tip'), 'data-logbook-enter': String(list.length), onClick: () => {
          try {
            const steps = D.require('data/log-steps').all(raw.read, waiting, list); const dialog = button.closest('dialog'); if (dialog) dialog.close();
            D.require('data/open-in').open(ctx, model.id, { openModelAi: { datasetId: model.id, mode: 'change', steps } });
          } catch (err) { fail(err); }
        } });
        return [wait, entered ? null : h('p', { class: 'dm-help dm-small', text: t('logbook.enter.help') }), entered ? null : h('div', { class: 'dm-row-wrap' }, button)];
      }
      /** The scanned attachments read by machine, when the person asks for it (P-1430). @param {any[]} files */
      async function readScans(files) {
        const ocr = await D.ensure(['import', 'ocr'], () => D.require('ui/kinds/ocr-dialog'));
        const got = await ocr.open(ctx, { title: t('logbook.read'), lead: t('logbook.read.lead', { n: n(files.length), names: i18n.listOf(files.map((f) => f.name), 5) }),
          progress: (done, total) => t('logbook.read.progress', { done: n(done), total: n(total) }), run: (o) => logbookOf().readScanned(files, o) });
        if (got && got.read) ui.toast.show(t('logbook.read.done', { n: n(got.read), known: n(got.known) }), { kind: 'ok' });
        await show();
      }
      // The logbook it follows (P-1163, P-1164): the days products were entered come from it, and the document says what has changed.
      const input = /** @type {HTMLInputElement} */ (h('input', { type: 'file', accept: '.icdd,.zip,.json', hidden: '', 'data-logbook-earlier-file': '' }));
      const told = h('div', { class: 'dm-stack-xs', 'aria-live': 'polite' });
      const follows = (L) => {
        if (!pick.earlier) return replace(told);
        const c = logbookOf().compare(pick.earlier, L); const g = pick.earlier;
        return replace(told, h('p', { class: 'dm-small', 'data-logbook-earlier': String(c.rows.length), text: t('logbook.earlier.is', { name: g.name, date: g.date || t('logbook.unsaid') }) }),
          h('p', { class: c.shared ? 'dm-small' : 'dm-warn dm-small', 'data-logbook-shared': String(c.shared), text: logbookOf().elementWords(c) }),
          ui.button({ label: t('logbook.earlier.drop'), icon: 'x', size: 'sm', variant: 'ghost', title: t('logbook.earlier.drop.tip'), 'data-logbook-earlier-drop': '', onClick: () => { pick.earlier = null; input.value = ''; show(); } }));
      };
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0]; if (!file) return;
        try { await reading; pick.earlier = await logbookOf().readEarlier(file); await show(); }
        catch (err) { pick.earlier = null; replace(told, h('p', { class: 'dm-error dm-small', role: 'alert', 'data-logbook-earlier-error': '', text: String((err && err.message) || err) })); }
        input.value = '';
      });
      /** The categories chosen before that do not count (P-2533). */ const chosen = h('div');
      const controlRow = h('div'); const consumptionRow = h('div', { class: 'dm-stack-sm' });
      const formatSwitches = new Map(FORMATS.map((f) => [f, toggle(t('logbook.format.' + f), pick.formats.has(f), { 'data-logbook-format': f }, (on) => { if (on) pick.formats.add(f); else pick.formats.delete(f); })]));
      const modelSwitch = toggle(t('logbook.with.model'), true, { 'data-logbook-model': '' }, (on) => { pick.model = on; });
      /** A handover to the next owner (P-2006): the document, the data and the container with the model, without the consumption, and reviewed from the start. @param {boolean} on */
      const handOver = (on) => {
        pick.handover = on; if (!on) return; pick.formats = new Set(HANDOVER); for (const [f, sw] of formatSwitches) sw.checked = pick.formats.has(f); pick.model = true; modelSwitch.checked = true;
        for (const sw of /** @type {any} */ (consumptionRow.querySelectorAll('dm-switch'))) sw.checked = false; if (pick.consumption || pick.months) { pick.consumption = false; pick.months = false; show(); }
      };
      const reading = D.ensure(['draw', 'bearbeta', 'analysera', 'issues', 'docgen', 'export'], async () => {
        const [got, had] = await Promise.all([read(model.id), logbookOf().seen(model.id)]); ({ raw, points, source, waiting } = got); seen = had;
        // The browser's days have done their work once the model has them all.
        await logbookOf().settle(model.id, logbookOf().build(raw, { name: model.name, date: i18n.formatDate() })).catch((err) => D.log('logbook', 'the browser\'s days were not taken away', err));
        if (points) replace(controlRow, toggle(t('logbook.with.control', { n: n(points.length) }), true, { 'data-logbook-control': '' }, (on) => { pick.control = on; show(); }));
        const used = (raw.parts || []).find((p) => p.id === 'consumption');
        if (used && used.x && (used.x.rows.length || used.x.months.length)) replace(consumptionRow, used.x.rows.length ? toggle(t('logbook.with.consumption'), false, { 'data-logbook-consumption': '' }, (on) => { pick.consumption = on; show(); }) : null,
          used.x.months.length ? toggle(t('logbook.with.consumptionmonths'), false, { 'data-logbook-consumption-months': '' }, (on) => { pick.months = on; show(); }) : null, h('p', { class: 'dm-help dm-small', text: t('logbook.with.consumption.help') }));
        replace(chosen, D.require('ui/analysis/climate-sources').told(ui, model.id, {}, () => { logbookOf().gather(model.id).then((now) => { raw = now; return show(); }).catch(fail); }));
        show();
      });
      reading.catch((err) => replace(holds, h('p', { class: 'dm-error', text: String((err && err.message) || err) })));
      const body = h('div', { class: 'dm-stack', 'data-logbook': '' }, h('p', { class: 'dm-help', text: t('logbook.help') }), name, h('h4', { text: t('logbook.format') }), h('div', { class: 'dm-form-grid' }, Array.from(formatSwitches.values())), toggle(t('logbook.handover'), false, { 'data-logbook-handover': '' }, handOver), h('p', { class: 'dm-help dm-small', text: t('logbook.handover.help') }), chosen, holds,
        h('h4', { text: t('logbook.earlier') }), h('p', { class: 'dm-help dm-small', text: t('logbook.earlier.help') }), h('div', { class: 'dm-row-wrap' }, input, ui.button({ label: t('logbook.earlier.pick'), icon: 'upload', size: 'sm', title: t('logbook.earlier.pick.tip'), 'data-logbook-earlier-pick': '', onClick: () => input.click() })), told,
        h('h4', { text: t('logbook.with') }), h('p', { class: 'dm-help dm-small', text: t('logbook.with.help') }), h('div', { class: 'dm-stack-sm' }, modelSwitch, controlRow, consumptionRow,
          others.map((d) => toggle(`${d.name} (${kinds.summary(d)})`, pick.ids.has(d.id), { 'data-logbook-dataset': d.id }, (on) => { if (on) pick.ids.add(d.id); else pick.ids.delete(d.id); show(); }))),
        h('h4', { text: t('icdd.ontology.title') }), icddDialog.ontologyField(ui));
      const ask = async () => (await ui.dialog.open({ title: t('logbook.title'), size: 'lg', body,
        actions: [{ label: t('common.cancel'), value: false }, { label: t('logbook.create'), variant: 'primary', value: true, primary: true, check: () => { if (pick.formats.size) return true; ui.toast.show(t('logbook.format.none'), { kind: 'warn' }); return false; } }] })) === true;
      try {
        const went = await review.after(ask, async (_ok, back) => {
          await reading;
          const ids = others.map((d) => d.id).filter((id) => pick.ids.has(id));
          const formats = FORMATS.filter((f) => pick.formats.has(f)); const withModel = pick.model && pick.formats.has('icdd');
          return reviewed(ctx, model, { name: String(name.value || '').trim() || model.name, formats, raw: taken(), source, points: pick.control ? points : null, ids, withModel, strict: pick.handover, earlier: pick.earlier, back });
        });
        if (!went) return null; const made = went.reviewed;
        const box = made.container; const missing = made.logbook.missing.length;
        const said = box ? t('logbook.done', { name: made.logbook.name, documents: n(box.files.length), links: n(box.links), missing: n(missing) }) : t('logbook.done.files', { name: made.logbook.name, missing: n(missing) });
        shell.log(said, 'ok');
        const save = (file, i) => ui.button({ label: t('logbook.save', { format: t('logbook.format.' + file.format) }), icon: ICONS[file.format] || 'file-text', variant: i ? undefined : 'primary', title: file.name, 'data-logbook-save': file.format, onClick: () => { ctx.services.files.download(file.blob, file.name); shell.log(t('logbook.saved', { name: file.name }), 'ok'); } });
        // Each file is saved by its own press, as a browser may stop the second of two downloads.
        await ui.dialog.open({ title: t('logbook.made'), size: 'md', body: h('div', { class: 'dm-stack', 'data-logbook-made': '' }, h('p', { text: said }),
          box && box.left ? h('p', { class: 'dm-warn dm-small', text: t('icdd.left', { n: n(box.left) }) }) : null,
          made.pictures.length ? h('p', { class: 'dm-warn dm-small', text: t('icdd.pictures', { names: i18n.listOf(made.pictures, 5) }) }) : null,
          h('div', { class: 'dm-row-wrap' }, made.files.map(save)), box && icddDialog.lacking() ? h('p', { class: 'dm-help dm-small', text: t('icdd.ontology.without') }) : null), actions: [{ label: t('common.close'), value: true, primary: true }] });
        return made;
      } catch (err) { return fail(err); }
    }
    return { create, make, cleaned, read, taking, reviewed, FORMATS };
  });
})();
