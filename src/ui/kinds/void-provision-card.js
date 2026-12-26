// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Hålförslag in Kontrollera (M9, analysis/void-provisions): the provisions for void of a model and its linked models, tried against
 * what goes through them and what they lie in as these are now. One that was approved and no longer fits comes first and is told of. The
 * answer (approved, refused, another size) and the hole itself open as steps in Ändringar in the file that has the element; the
 * list goes out as BCF, or as issues in the model's project on its server, and the answers are read back from there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/void-provision-card', ['ui/base', 'ui/fields', 'ui/collapsible', 'data/selection', 'analysis/void-provisions', 'analysis/clash', 'ui/kinds/check-memory', 'ui/analysis/void-proposal', 'ui/share/defect-send', 'ui/sign-in', 'platform/tier', 'platform/storage/idb', 'ui/consent-way', 'data/model-approvals', 'ui/approval-person'], (base, _fields, _collapsible, selection, voids, clash, memory, proposal, defectSend, signIn, tier, idb, consentWay, approvals, people) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 100; const FIRM = 'voidprovFirm';
    const fmt = (n) => i18n.formatNumber(Number(n) || 0); const mm = (v) => String(Math.round((Number(v) || 0) * 1000));
    const nameOf = (x) => [x.typ, x.namn].filter(Boolean).join(' ') || x.guid || '#' + x.id;
    const BADGE = { approved: 'ok', refused: null, changed: 'accent', asked: 'warn' };
    const statusOf = (p) => (p.answer && p.answer.kind) || 'asked';
    const isCut = (p) => !!p.found && p.found.open === 'open';
    /** Those to look at first: approved ones that no longer fit, then those with something against them, those without an answer, the rest. */
    const rank = (p) => (p.outdated ? 0 : p.troubles.some((x) => x !== 'uncut') ? 1 : statusOf(p) === 'asked' || statusOf(p) === 'changed' ? 2 : !isCut(p) && statusOf(p) === 'approved' ? 3 : 4);
    /** How many ask for something: no longer fitting, or cut without an approval, or unread, and holes left behind. @param {any} r */
    const badOf = (r) => r.provisions.filter((p) => p.outdated || p.troubles.some((x) => x !== 'uncut')).length + (r.holes || []).length;

    /** The answers read and not yet in their models, by the model chosen (G570): laying one file's answers leaves the other's. @type {Map<string, {file: string, firms: any, persons: any, list: any[]}>} */
    const unread = new Map();
    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'void-provisions' });
      const s = { busy: '', error: '', firm: '', firms: /** @type {Object<string, string>} */ ({}), person: people.blank(), persons: /** @type {Object<string, any>} */ ({}), result: /** @type {any} */ (null), answers: /** @type {any[]|null} */ (null), file: '' };
      const said = (err) => String((err && err.message) || err);

      async function run() {
        if (s.busy) return;
        s.busy = 'run'; s.error = ''; s.result = null; s.answers = null; draw();
        try {
          s.firm = s.firm || String((await idb.getSetting(FIRM, '')) || ''); s.result = await voids.run(ds.id); waiting(); memo.keep(); const bad = badOf(s.result);
          shell.log(t('voidprov.done', { n: fmt(s.result.provisions.length), bad: fmt(bad) }), bad ? 'warn' : 'ok');
        } catch (err) { s.error = said(err); shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      }
      /** Opens steps in the model that has the element. @param {string} datasetId @param {any[]|Promise<any[]>} made */
      async function open(datasetId, made) {
        try {
          const steps = await made; if (!steps.length) { ui.toast.show(t('clash.remedy.hole.cannot'), { kind: 'warn' }); return; }
          D.require('data/open-in').open({ store, shell }, datasetId, { openModelAi: { datasetId, mode: 'change', steps } });
        } catch (err) { ui.toast.show(said(err), { kind: 'error' }); }
      }
      async function mark(p) {
        const made = await selection.setFromWhere(p.datasetId, `id = ${Number(p.id)}`, [], p.namn || p.guid); if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        D.require('data/open-in').open({ store, shell }, p.datasetId);
      }
      /** The provisions as a BCF file, an issue each, through the review before sharing. */
      async function saveBcf() {
        try {
          const bcfXml = D.require('data/bcf-xml'); const known = (id) => (store.get().datasets || []).find((d) => d.id === id);
          const header = (issue) => Array.from(new Set(issue.sides.map((x) => x.datasetId))).flatMap((id) => bcfXml.headerOf(known(id)));
          const made = []; for (const p of s.result.provisions) if (p.guid) made.push(await voids.issueOf(p, { t }));
          const saved = await (await D.ensure(['share'], () => D.require('ui/share/review'))).saveBcf(ctx, { project: ds.name, file: `${ds.name} ${D.inline(t('voidprov.title'))}`, issues: made,
            build: (author, issues) => voids.bcfFile(issues, { t, projectName: ds.name, author, header }) });
          if (saved) shell.log(t('voidprov.bcf.saved', { n: fmt(made.length), name: saved.name }), 'ok');
        } catch (err) { ui.toast.show(said(err), { kind: 'error' }); }
      }
      const project = () => { const c = ds.source && ds.source.cde; return c && c.connectorId && c.projectId && tier.shows('cde.bcf', { server: c.connectorId }) ? c : null; };
      /** Work with the model's project on its server, signed in. @param {string} busy @param {(to: any) => Promise<void>} fn */
      async function atServer(busy, fn) {
        if (s.busy) return; s.busy = busy; draw();
        try { const to = await defectSend.projectOf(ds); if (to) { await signIn.ensure(to.connector.id, { opencde: to.opencde, connector: to.connector }); await fn(to); } } catch (err) { shell.log(said(err), 'error'); ui.toast.show(said(err), { kind: 'error' }); }
        s.busy = ''; draw();
      }
      /** The provisions to the project as issues, through the review before sharing. */
      const send = () => atServer('send', async (to) => {
        const list = s.result.provisions.filter((p) => p.guid); if (!(await ui.dialog.confirm(t('voidprov.send.confirm', { n: fmt(list.length), project: to.name, host: to.cde.host || '' }), { okLabel: t('clash.send'), careful: true }))) return;
        const made = []; for (const p of list) made.push(await voids.issueOf(p, { t }));
        const issues = await (await D.ensure(['share'], () => D.require('ui/share/review'))).issues(ctx, made, { server: to.cde.host || '', project: to.name }); if (!issues) return;
        const options = await defectSend.serverOptions(ctx, ds, to, { ext: null, assignedTo: '' }); const types = (options.ext && options.ext.topic_type) || [];
        const n = await voids.send(to.opencde, to.connector, to.cde.projectId, issues, Object.assign(options, { type: types.find((x) => /void|hål|opening|request|begäran/i.test(String(x))) || options.type }));
        const done = t('voidprov.send.done', { sent: fmt(n.sent), updated: fmt(n.updated), same: fmt(n.same), project: to.name }); shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
      });
      const fetchAnswers = () => atServer('fetch', async (to) => { took(await voids.answersAt(to.opencde, to.connector, to.cde.projectId, s.result.provisions), to.name); });
      /** The answers that wait, on the provisions as they are now; one that its provision already has is done with. */
      function waiting() {
        const was = unread.get(ds.id); if (!was || !s.result) return;
        const left = was.list.map((x) => Object.assign({}, x, { p: s.result.provisions.find((p) => p.guid === x.p.guid && p.datasetId === x.p.datasetId) })).filter((x) => x.p && statusOf(x.p) !== x.kind);
        if (!left.length) { unread.delete(ds.id); s.answers = null; return; }
        s.answers = left; s.file = was.file; s.firms = was.firms; s.persons = was.persons;
      }
      /** The answers read, with the organisation each person's issues agree on filled in (G502). @param {any[]} answers @param {string} file */
      function took(answers, file) {
        s.answers = answers; s.file = file; if (answers.length) unread.set(ds.id, { file, firms: s.firms, persons: s.persons, list: answers }); else unread.delete(ds.id);
        for (const who of new Set(answers.map((x) => x.who))) { const firms = Array.from(new Set(answers.filter((x) => x.who === who).map((x) => x.firm || ''))); if (firms.length === 1 && firms[0] && !s.firms[who]) s.firms[who] = firms[0]; }
      }
      /** The answers of a BCF file, which wait for the person's button. @param {File} file */
      async function readAnswers(file) {
        try { took(await voids.answersIn(new Uint8Array(await file.arrayBuffer()), s.result.provisions), file.name); } catch (err) { ui.toast.show(said(err), { kind: 'error' }); return; }
        draw();
      }
      function answersPart() {
        if (!s.answers) return null;
        const files = Array.from(new Set(s.answers.map((x) => x.p.datasetId)));
        return h('dm-collapsible', { heading: t('voidprov.answers.heading', { file: s.file }), 'data-voidprov-answers': String(s.answers.length) }, h('div', { class: 'dm-stack-xs', role: 'status' },
          h('p', { class: 'dm-small', text: t(s.answers.length ? 'voidprov.answers' : 'voidprov.answers.none', { n: s.answers.length, file: s.file }) }),
          h('ul', { class: 'dm-stack-xs' }, s.answers.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', text: [x.p.namn || x.p.guid, t('voidprov.status.' + x.kind), x.note, x.firm, x.who].filter(Boolean).join(' · ') }))),
          Array.from(new Set(s.answers.map((x) => x.who))).slice(0, SHOWN).map(firmOf),
          files.map((id) => { const mine = s.answers.filter((x) => x.p.datasetId === id); const f = s.result.files.find((x) => x.datasetId === id);
            return h('div', { class: 'dm-row-wrap' }, ui.button({ label: files.length > 1 ? t('voidprov.answers.open.in', { name: f ? f.name : '' }) : t('clash.remedy.open'), icon: 'message-square', size: 'sm', title: t('voidprov.answers.open.hint'), 'data-voidprov-answers-open': id,
              onClick: () => open(id, mine.flatMap((x) => voids.answer(x.p, x.kind, { note: x.note, date: x.date, by: (x.who in s.firms ? String(s.firms[x.who] || '') : x.firm || '').trim(), person: s.persons[x.who] || null }))) })); })));
      }
      const fileOf = (id) => ((s.result.files.find((x) => x.datasetId === id) || {}).name || '');
      /** What becomes of the hole that is made when the proposal moves or gets another size: it goes along, or lies where the person must see to it (G500). @param {any} p @param {boolean} moves */
      function holeLine(p, moves) {
        const whose = voids.holeOf(p); if (!whose || (whose === 'own' && !moves)) return null;
        return h('p', { class: whose === 'own' ? 'dm-help dm-small' : 'dm-small', 'data-voidprov-hole': whose, text: t('voidprov.hole.' + whose, { name: p.hole.namn || p.hole.guid, file: fileOf(p.hole.datasetId) }) });
      }
      /** The holes left behind: made for a proposal, with nothing through them and no proposal any more (G500). */
      function holesPart() {
        const r = s.result; const left = (r && r.holes) || []; const unheld = (r && r.unheld) || 0;
        return [left.length ? h('dm-collapsible', { heading: t('voidprov.holes'), count: fmt(left.length), 'data-voidprov-holes': String(left.length) }, h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-small', text: t('voidprov.holes.help') }),
          left.slice(0, SHOWN).map((x) => h('div', { class: 'dm-row-wrap', 'data-voidprov-left': x.guid }, h('span', { class: 'dm-grow dm-small', text: [x.namn, t('voidprov.in', { name: nameOf(x.host) }), r.files.length > 1 ? fileOf(x.datasetId) : ''].filter(Boolean).join(' · ') }),
            ui.button({ label: t('voidprov.unhole'), icon: 'trash-2', size: 'sm', title: t('voidprov.unhole.tip'), 'data-voidprov-unhole': x.guid, onClick: () => open(x.datasetId, voids.unhole(x)) }))),
          left.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(left.length - SHOWN) }) }) : null)) : null,
        unheld ? h('p', { class: 'dm-help dm-small', 'data-voidprov-unheld': String(unheld), text: t('voidprov.unheld', { n: unheld }) }) : null];
      }
      /** One provision with what stands against it and what can be done. */
      function item(p) {
        const status = statusOf(p); const f = p.found; const now = voids.nowOf(p); const small = f && f.needed && p.troubles.includes('small'); let round = voids.isRound(p);
        const field = (key, v) => { const i = /** @type {any} */ (h('dm-input', { type: 'number', min: '10', step: '10', label: t('voidprov.' + key), 'data-voidprov-field': key })); i.value = v; return i; };
        const least = (key) => mm(small ? Math.max(f.needed[key], now[key]) : now[key]); const width = field('width', least('width')); const height = field('height', least('height')); const diameter = field('diameter', least('diameter'));
        const note = /** @type {any} */ (h('dm-input', { label: t('voidprov.note'), maxlength: '200', 'data-voidprov-field': 'note' })); const sizes = h('div', { class: 'dm-row-end' });
        const drawSizes = () => replace(sizes, proposal.forms(round, (v) => { round = v; drawSizes(); }), round ? diameter : [width, height]); drawSizes();
        const words = () => ({ note: String(note.value || '').trim(), by: s.firm, person: s.person }); const fits = !!f && !p.troubles.some((x) => ['gone', 'empty', 'small', 'short'].includes(x)); const apart = voids.mayFollow(p) ? voids.apart(p) : null;
        const act = (o) => ui.button(Object.assign({ size: 'sm' }, o));
        const resize = () => {
          const got = (round ? [['diameter', diameter]] : [['width', width], ['height', height]]).map(([key, i]) => { const v = Number(i.value) / 1000; i.error = v > 0 ? '' : t('voidprov.err.size'); return [key, v]; });
          if (got.every(([, v]) => v > 0)) open(p.datasetId, voids.resize(s.result, p, Object.assign(words(), Object.fromEntries(got))));
        };
        return h('dm-collapsible', { heading: `${p.namn || p.guid || '#' + p.id} · ${t(isCut(p) && status === 'approved' ? 'voidprov.status.cut' : 'voidprov.status.' + status)}`, closed: rank(p) < 2 ? null : '', 'data-voidprov': p.guid, 'data-voidprov-status': status, 'data-voidprov-troubles': p.troubles.join(' ') },
          h('div', { class: 'dm-stack-xs' },
            p.outdated ? h('p', { class: 'dm-error dm-small', 'data-voidprov-outdated': '', text: p.answer.date ? t('voidprov.outdated', { date: i18n.formatDate(p.answer.date) }) : t('voidprov.outdated.undated') }) : null,
            p.troubles.filter((x) => x !== 'uncut').map((x) => h('p', { class: 'dm-small', text: t('voidprov.trouble.' + x) + (x === 'small' && f.needed ? ' ' + t('voidprov.needed', { size: voids.sizeText(p, f.needed, t) }) : '') })),
            apart === null || (!p.near && apart <= 0.0015) ? null : h('p', { class: 'dm-small', 'data-voidprov-apart': mm(apart), text: p.near ? t(f.own ? 'voidprov.meant' : 'voidprov.near', { name: nameOf(p.near), mm: mm(apart) }) : t('voidprov.apart', { mm: mm(apart) }) }),
            holeLine(p, apart !== null),
            h('p', { class: 'dm-help dm-small', text: [voids.sizeText(p, now, t), p.host ? t('voidprov.in', { name: nameOf(p.host) }) : '', p.through.length ? t('voidprov.for', { names: p.through.slice(0, 3).map(nameOf).join(', ') + (p.through.length > 3 ? ' …' : '') }) : '', p.vaning].filter(Boolean).join(' · ') }),
            h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: BADGE[status], text: t('voidprov.status.' + status) }), p.answer ? h('span', { class: 'dm-help dm-small', text: [p.answer.kind ? '' : p.answer.status, p.answer.date ? i18n.formatDate(p.answer.date) : '', [approvals.personText(p.answer.giver || p.answer.giverPerson ? p.answer.giverPerson : p.answer.askerPerson), p.answer.giver || p.answer.asker || ''].filter(Boolean).join(', '), p.answer.note].filter(Boolean).join(' · ') }) : null),
            note, sizes,
            h('div', { class: 'dm-row-wrap' },
              status !== 'approved' && fits ? act({ label: t('voidprov.approve'), icon: 'circle-check', title: t('voidprov.approve.tip'), 'data-voidprov-do': 'approved', onClick: () => open(p.datasetId, voids.answer(p, 'approved', words())) }) : null,
              status !== 'refused' ? act({ label: t('voidprov.refuse'), icon: 'x', title: t('voidprov.refuse.tip'), 'data-voidprov-do': 'refused', onClick: () => open(p.datasetId, voids.answer(p, 'refused', words())) }) : null,
              act({ label: t('voidprov.resize'), icon: 'ruler', title: t('voidprov.resize.tip'), 'data-voidprov-do': 'changed', onClick: resize }),
              apart === null ? null : act({ label: t('voidprov.follow'), icon: 'move', title: t('voidprov.follow.tip'), 'data-voidprov-do': 'follow', onClick: () => open(p.datasetId, voids.follow(s.result, p, s.firm, s.person)) }),
              status === 'approved' && fits && !isCut(p) ? act({ label: t('voidprov.cut'), icon: 'square-dashed', title: t('voidprov.cut.tip'), 'data-voidprov-do': 'cut', onClick: () => open(p.host.datasetId, voids.cut(s.result, p)) }) : null,
              act({ label: t('modelhealth.mark'), icon: 'scan-line', variant: 'ghost', title: t('modelhealth.mark.hint'), 'data-voidprov-do': 'mark', onClick: () => mark(p) }))));
      }
      /** The organisation of one who answered on the server or in the file, which neither says: written in the approvals, the person is not. @param {string} who */
      function firmOf(who) {
        const i = /** @type {any} */ (h('dm-input', { label: who ? t('voidprov.firm.of', { who }) : t('voidprov.firm'), help: t('voidprov.firm.hint'), maxlength: '200', 'data-voidprov-firm-of': who })); i.value = s.firms[who] || '';
        i.addEventListener('input', () => { s.firms[who] = String(i.value || ''); });
        const named = people.fields(s.persons[who] = s.persons[who] || people.blank(), 'given_by', who); return named ? h('div', { class: 'dm-stack-xs' }, i, named) : i;
      }
      /** The organisation that answers, written in the approval (IfcOrganization), kept in the browser for the next answer. A person beside it is written each time, and never kept. */
      function firmField() {
        const i = /** @type {any} */ (h('dm-input', { label: t('voidprov.firm'), help: t('voidprov.firm.hint'), maxlength: '200', 'data-voidprov-firm': '' })); i.value = s.firm;
        i.addEventListener('input', () => { s.firm = String(i.value || '').trim(); }); i.addEventListener('change', () => { idb.setSetting(FIRM, s.firm).catch(() => null); });
        const named = people.fields(s.person, 'given_by'); return named ? h('div', { class: 'dm-stack-xs' }, i, named) : i;
      }
      function draw() {
        const r = s.result; const to = project(); const list = r ? r.provisions.map((p, i) => [rank(p), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]) : []; const late = list.filter((p) => p.outdated).length;
        const input = /** @type {any} */ (h('input', { type: 'file', accept: '.bcf,.bcfzip', hidden: '', 'aria-label': t('voidprov.read'), 'data-voidprov-input': '' })); input.addEventListener('change', () => { if (input.files && input.files[0]) readAnswers(input.files[0]); });
        const count = (k) => list.filter((p) => statusOf(p) === k).length;
        replace(el,
          h('h3', { text: t('voidprov.title') }),
          h('p', { class: 'dm-help', text: t('voidprov.help') }),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('voidprov.run'), icon: 'square-dashed', size: 'sm', loading: s.busy === 'run', title: t('voidprov.run.hint'), 'data-voidprov-run': '', onClick: run }),
            list.length ? ui.button({ label: t('clash.bcf'), icon: 'download', size: 'sm', title: t('voidprov.bcf.hint'), 'data-voidprov-bcf': '', onClick: saveBcf }) : null,
            list.length ? ui.button({ label: t('voidprov.read'), icon: 'upload', size: 'sm', title: t('voidprov.read.hint'), 'data-voidprov-read': '', onClick: () => input.click() }) : null, list.length ? input : null,
            list.length && to ? ui.button({ label: t('clash.send'), icon: 'upload', size: 'sm', loading: s.busy === 'send', title: t('voidprov.send.hint'), 'data-voidprov-send': '', onClick: signIn.onPress(to.connectorId, send) }) : null,
            list.length && to ? ui.button({ label: t('voidprov.fetch'), icon: 'download', size: 'sm', loading: s.busy === 'fetch', title: t('voidprov.fetch.hint'), 'data-voidprov-fetch': '', onClick: signIn.onPress(to.connectorId, fetchAnswers) }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-voidprov-error': '', text: s.error }) : null, consentWay.button(s.error, run),
          r ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-voidprov-summary': String(list.length), text: list.length ? t('voidprov.summary', { n: list.length }) : t('voidprov.none') }) : null,
          r && !list.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('clash.card.open'), icon: 'scan-line', size: 'sm', title: t('validation.local.clash.run.hint'), 'data-voidprov-clash': '', onClick: () => { store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); shell.activate('kontrollera'); } })) : null,
          list.length ? h('div', { class: 'dm-row-wrap' }, late ? h('dm-badge', { kind: 'error', 'data-voidprov-late': String(late), text: t('voidprov.late', { n: late }) }) : null, ['asked', 'changed', 'approved', 'refused'].filter(count).map((k) => h('dm-badge', { kind: BADGE[k], text: `${t('voidprov.status.' + k)} ${fmt(count(k))}` }))) : null,
          holesPart(),
          answersPart(),
          list.length ? h('dm-collapsible', { heading: t('voidprov.mine'), 'data-voidprov-mine': '' }, h('div', { class: 'dm-stack-xs' }, firmField())) : null,
          list.slice(0, SHOWN).map(item),
          list.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: fmt(list.length - SHOWN) }) }) : null,
          list.length ? h('p', { class: 'dm-help dm-xs', text: t('voidprov.judge') }) : null);
      }
      draw();
      const memo = memory.of(el, ds, 'void-provisions', { run, get: () => s.result, error: () => s.error, found: (r) => memory.counted(badOf(r), { tried: r.provisions.length + (r.holes || []).length, left: r.unheld || 0 }), set: (r) => { if (!s.busy) { s.result = r; waiting(); draw(); } } });
      return { el, state: s, run };
    }
    return { create, badOf };
  });
})();
