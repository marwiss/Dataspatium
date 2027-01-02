// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Swedish plan sent to the national geodata platform's test environment, from Dela → Publicera (P-1050; api/ngp-delivery speaks to it). The
 * person sees what the plan lacks, the key and the documents with what becomes of each (a file is looked through for personal data first, P-1493), goes through the review before sharing, and says yes to a list
 * of what is sent and where. Then the delivery's status and the report of the platform's validation stand in the same dialog, and a plan
 * that was refused can be sent anew. The dataset is never changed: the platform's identities are written in the file that is sent and kept beside
 * the plan in this browser (`ngp-delivery.<object identity>`), without the key.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/ngp-dialog', ['ui/base', 'ui/collapsible', 'api/ngp-delivery', 'api/auth', 'ui/api/auth-panel', 'platform/storage/idb', 'data/share-scan', 'ui/share/review'], (base, collapsible, ngp, auth, authPanel, idb, shareScan, review) => {
    const { h, t, i18n, replace } = base; const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** How often the status is asked for, in ms, and how many times before the person asks. */
    const EVERY = 5000; const TURNS = 24;
    /** How many of them in a row may go without an answer. */
    const MISSED = 5;
    /** The largest document sent, in bytes. */
    const MOST = 200 * 1024 * 1024;
    const exporterOf = (ds) => D.require(ds.plan.slag === 'oversiktsplan' ? 'io/exporters/oversiktsplan' : 'io/exporters/detaljplan');

    /**
     * The dialog. @param {any} ctx shell context @param {any} ds the plan
     * @param {{place?: any, every?: number}} [o] another place than the test environment, and how often its status is asked for: the tests' made-up server
     */
    async function open(ctx, ds, o = {}) {
      const { ui, services, shell } = ctx; const place = o.place || ngp.TEST; const file = await exporterOf(ds).build(ds.id); const what = ngp.subject(file); if (!what) throw new Error(t('ngpsend.err.subject'));
      // A plan without an identity gets a new one in every export: the one it was first sent with is kept, so that it is never two plans to the platform.
      const ownKey = 'ngp-identity.' + ds.id; if (!str(ds.plan.objektid)) { const first = str(await idb.getSetting(ownKey, '')); if (first) what.object = first; else await idb.setSetting(ownKey, what.object); }
      // What was sent to one environment is unknown to the other.
      const key = 'ngp-delivery.' + (place === ngp.PROD ? 'prod.' : '') + what.object; const s = { was: /** @type {any} */ (await idb.getSetting(key, null)), busy: /** @type {AbortController|null} */ (null), step: '', error: '', got: /** @type {any} */ (null) };
      const host = (() => { try { return new URL(place.base).host; } catch (_e) { return place.base; } })();
      const lacks = await lacksOf(ds); const documents = ngp.documentsOf(file).map((d) => Object.assign(d, { way: d.href ? 'link' : 'keep', file: /** @type {File|null} */ (null), said: /** @type {string[]} */ ([]), sure: false, clean: /** @type {any} */ (null), asis: false }));
      const has = (d) => !!(s.was && s.was.refs && s.was.refs[d.key]);
      // What the platform has is sent again only when the person chooses it: a new file in the place of the old one.
      for (const d of documents) if (has(d)) d.way = 'keep';
      const code = /** @type {any} */ (h('dm-input', { label: t('ngpsend.provider'), help: t('ngpsend.provider.help'), value: str(ds.plan.kommunkod) || (/^\d{4}$/.test(str(ds.plan.kommun)) ? str(ds.plan.kommun) : ''), inputmode: 'numeric', maxlength: '4', 'data-ngpsend-provider': '' })); code.addEventListener('input', () => { code.error = ''; });
      // A document without an address or an identity has no place in the exchange model, and is not sent: said before, not found out after.
      const leftOut = ds.plan.slag === 'oversiktsplan' ? [] : D.require('data/plan-exchange').leftOut(ds.plan);
      let gone = false; const panel = authPanel.create(place.connector, { quiet: true, onChange: () => draw() }); const below = h('div', { class: 'dm-stack-sm', 'data-ngpsend-state': '' }); const papers = h('div', { class: 'dm-stack-sm', 'data-ngpsend-documents': String(documents.length) });
      const button = (id, icon, on, more = {}) => ui.button(Object.assign({ label: t('ngpsend.' + id), icon, size: 'sm', title: t('ngpsend.' + id), ['data-ngpsend-' + id]: '', onClick: on }, more));
      const small = (text, more = {}) => h('p', Object.assign({ class: 'dm-help dm-small', text }, more));

      function drawPapers() {
        replace(papers, documents.length ? documents.map((d, i) => {
          const sent = has(d); const choice = /** @type {any} */ (h('dm-select', { label: d.name || t('ngpsend.document.noname'), 'data-ngpsend-way': String(i) }));
          choice.options = [{ value: 'keep', label: t(sent ? 'ngpsend.way.there' : 'ngpsend.way.keep') }].concat(d.href ? [{ value: 'link', label: t('ngpsend.way.link') }] : [], [{ value: 'file', label: d.file ? t('ngpsend.way.file.named', { name: d.file.name }) : t(sent ? 'ngpsend.way.replace' : 'ngpsend.way.file') }]); choice.value = d.way;
          choice.addEventListener('change', async () => {
            const want = choice.value; if (want !== 'file') { d.way = want; drawPapers(); return; }
            const [f] = await services.files.pick({}); if (gone) return; if (!f) { drawPapers(); return; } if (f.size > MOST) { ui.toast.show(t('ngpsend.err.big'), { kind: 'warn' }); drawPapers(); return; }
            choice.disabled = true; choice.setAttribute('help', t('ngpsend.document.looking')); const got = await saidOf(f); if (gone) return;
            d.file = f; d.way = 'file'; d.said = got.said; d.clean = got.clean; d.asis = false; d.sure = false; drawPapers();
          });
          if (d.way !== 'file' || (!d.said.length && !(d.clean && d.clean.what))) return choice;
          // A Word file goes as a cleaned copy, unless the person says otherwise once told what it holds (P-1708).
          const asis = /** @type {any} */ (h('dm-switch', { label: t('ngpsend.document.asis'), 'data-ngpsend-asis': String(i) })); asis.checked = d.asis; asis.addEventListener('change', () => { d.asis = !!asis.checked; drawPapers(); });
          const beside = d.clean && d.clean.what ? h('div', { class: 'dm-stack-xs' }, h('p', { class: d.asis ? 'dm-warn dm-small' : 'dm-help dm-small', 'data-ngpsend-clean': String(i), text: t(d.asis ? 'ngpsend.document.whole' : 'ngpsend.document.cleaned', { what: d.clean.what }) }), asis) : null; if (!d.said.length) return h('div', { class: 'dm-stack-xs' }, choice, beside);
          const sure = /** @type {any} */ (h('dm-switch', { label: t(d.clean ? 'ngpsend.document.anyway' : 'ngpsend.document.sure'), 'data-ngpsend-sure': String(i) })); sure.checked = d.sure; sure.addEventListener('change', () => { d.sure = !!sure.checked; });
          return h('div', { class: 'dm-stack-xs' }, choice, beside, h('p', { class: 'dm-warn dm-small', 'data-ngpsend-found': String(i), text: d.said.join(' ') }), sure);
        }) : small(t('ngpsend.documents.none')));
      }
      function draw() {
        if (gone) return; const d = s.was; const ready = auth.hasCredentials(place.connector); const parts = [];
        if (s.busy) parts.push(h('dm-progress', { indeterminate: true, label: s.step || t('ngpsend.step.status') }));
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', 'data-ngpsend-error': '', text: s.error }));
        if (d && (d.unsure ? !s.busy : d.sent)) {
          const kv = /** @type {any} */ (h('dm-kv', { 'data-ngpsend-status': d.status })); const known = [...ngp.DONE, 'registrerad', 'mottagen', 'validerad'].includes(d.status);
          kv.items = [{ label: t('ngpsend.status'), value: d.unsure ? t('ngpsend.status.unsure') : known ? t('ngpsend.status.' + d.status) : d.status || '–' }, { label: t('ngpsend.reception'), value: d.reception }].concat(s.got && s.got.said ? [{ label: t('ngpsend.said'), value: s.got.said }] : []); parts.push(kv);
          const next = s.busy || s.error ? '' : d.unsure ? 'unsure' : ['registrerad', 'mottagen', 'validerad', 'valideringsfel', 'fel'].includes(d.status) ? d.status : ''; if (next) parts.push(h('p', { class: 'dm-help dm-small', 'data-ngpsend-next': next, text: t('ngpsend.next.' + next) }));
          if (s.got && !s.got.tests && d.status === 'valideringsfel') parts.push(small(t('ngpsend.report.none'), { 'data-ngpsend-noreport': '' }));
          if (s.got && s.got.tests) parts.push(small(t('ngpsend.report', { n: s.got.tests, found: s.got.found.length })));
          if (s.got && s.got.found.length) parts.push(h('ul', { class: 'dm-small', 'data-ngpsend-report': String(s.got.found.length) }, s.got.found.slice(0, 50).map((x) => h('li', { text: [x.id, x.label, x.message.slice(0, 5).join('; ')].filter(Boolean).join(' – ') }))));
        }
        parts.push(h('div', { class: 'dm-row-wrap' }, button('send', 'upload', () => { send(); }, { label: t(d && (d.sent || d.unsure) ? 'ngpsend.again' : 'ngpsend.send'), variant: 'primary', disabled: s.busy || !ready ? true : null }),
          s.busy ? button('stop', 'x', () => { if (s.busy) s.busy.abort(); }) : d && d.reception && (d.sent || d.unsure) ? button('check', 'refresh-cw', () => { watch(1); }, { disabled: ready ? null : true }) : null));
        if (!ready) parts.push(small(t('ngpsend.needkey'))); replace(below, parts);
      }
      /** One thing at a time, which Stop ends. @param {(signal: AbortSignal) => Promise<any>} fn */
      async function run(fn) {
        if (s.busy) return; const stop = new AbortController(); s.busy = stop; s.error = ''; s.step = ''; draw();
        try { await fn(stop.signal); } catch (err) { if (!stop.signal.aborted) { s.error = str((err && err.message) || err); shell.log(s.error, 'error'); } } finally { s.busy = null; if (!gone) { drawPapers(); draw(); } }
      }
      const keep = async (d) => { s.was = d; await idb.setSetting(key, d); };
      /** The status until the platform is done, or as many times as told. @param {number} turns */
      const watch = (turns) => run((signal) => follow(turns, signal));
      async function follow(turns, signal) {
        let missed = 0;
        for (let i = 0; i < turns; i++) {
          // A passing fault while the platform works is no end: the plan is there, and it is asked again.
          s.step = t('ngpsend.step.status'); draw(); let got = null; try { got = await ngp.follow(place, s.was, signal); } catch (err) { if (signal.aborted || !err || !(/** @type {any} */ (err).passing) || i === turns - 1 || ++missed > MISSED) throw err; }
          if (got) { missed = 0; s.got = got; await keep(Object.assign({}, s.was, { status: got.status, time: got.time, sent: true, unsure: false })); if (ngp.DONE.includes(got.status) || i === turns - 1) break; }
          await new Promise((ok, no) => { const timer = setTimeout(ok, o.every || EVERY); signal.addEventListener('abort', () => { clearTimeout(timer); no(new Error('stopped')); }, { once: true }); });
        }
        if (ngp.DONE.includes(s.was.status)) { const said = t('ngpsend.status.' + s.was.status); const kind = s.was.status === 'publicerad' ? 'ok' : 'warn'; shell.log(t('ngpsend.name') + ': ' + said, kind); ui.toast.show(said, { kind }); }
      }
      async function send() {
        const provider = str(code.value); if (!/^\d{4}$/.test(provider)) { code.error = t('ngpsend.err.provider'); if (code.focus) code.focus(); return; }
        const unsure = documents.find((d) => d.way === 'file' && d.said.length && !d.sure); if (unsure) { s.error = t('ngpsend.err.sure', { name: unsure.file ? unsure.file.name : unsure.name }); draw(); return; }
        await run(async (signal) => {
          const reviewed = await review.review(ctx, [ds.id], { to: { kind: 'site' }, open: true }); if (!reviewed || signal.aborted) return;
          // What is sent is made of the copy the person reviewed.
          const tr = reviewed.transform[ds.id] || {}; const copy = await services.datasets.importBytes(await shareScan.copy(ds.id, tr), { name: await shareScan.nameOf(ds, tr) }, { quiet: true }); let out;
          // A plan that has no identity of its own has got one in the export: the copy's is the same.
          try { if (str((copy.plan || {}).objektid) !== what.object) await D.require('data/datasets').updateMeta(copy.id, { plan: Object.assign({}, copy.plan, { objektid: what.object }) }, { quiet: true }); out = await exporterOf(ds).build(copy.id); } finally { await services.datasets.remove(copy.id, { quiet: true }); }
          const same = ngp.subject(out); if (!same || same.object !== what.object) throw new Error(t('ngpsend.err.subject'));
          const still = new Set(ngp.documentsOf(out).map((d) => d.key)); const left = documents.filter((d) => still.has(d.key)); const files = left.filter((d) => d.way === 'file' && d.file); const links = left.filter((d) => d.way === 'link');
          if (await askSend(ui, { host, name: ds.name, code: provider, other: str(ds.plan.kommunkod) && str(ds.plan.kommunkod) !== provider ? str(ds.plan.kommunkod) : '', size: JSON.stringify(out).length, files, links }) !== true || signal.aborted) return;
          s.got = null;
          await ngp.send({ place, file: out, provider, documents: files.concat(links).map((d) => ({ key: d.key, way: d.way, href: d.href, again: has(d), file: d.clean && !d.asis && d.file ? new File([d.clean.bytes], d.file.name, { type: d.file.type }) : d.file })), was: s.was, signal, keep, onDocument: (k) => { const d = documents.find((x) => x.key === k); if (d) Object.assign(d, { way: 'keep', file: null, said: [], clean: null, asis: false, sure: false }); }, onStep: (k, p) => { s.step = t('ngpsend.step.' + k) + (p.all ? ` (${p.n}/${p.all})` : ''); draw(); } });
          shell.log(t('ngpsend.sent', { name: ds.name, host }), 'ok'); await follow(TURNS, signal);
        });
      }

      const body = h('div', { class: 'dm-stack', 'data-ngpsend': what.object }, h('p', { class: 'dm-warn dm-small', 'data-ngpsend-trial': '', text: t('ngpsend.trial') }), small(t('ngpsend.note')), code,
        lacksEl('lacks', lacks.stop), lacksEl('remarks', lacks.warning), untriedEl(lacks),
        h('div', { class: 'dm-stack-sm' }, h('h3', { text: t('ngpsend.documents') }), small(t('ngpsend.documents.help')), leftOut.length ? h('p', { class: 'dm-warn dm-small', 'data-ngpsend-left': String(leftOut.length), text: t('plan.dp.export.left', { n: leftOut.length, names: i18n.listOf(leftOut) }) }) : null, papers), panel.el, below);
      drawPapers(); draw();
      try { await ui.dialog.open({ title: t('ngpsend.title', { name: ds.name }), size: 'lg', body, actions: [{ label: t('common.close'), value: true }] }); } finally { gone = true; if (s.busy) s.busy.abort(); panel.destroy(); }
    }
    /** At most this many are listed; the rest are counted. */
    const LISTED = 12;
    const lacksEl = (id, list) => (list.length ? h('div', { class: 'dm-stack-xs', ['data-ngpsend-' + id]: String(list.length) }, h('h3', { text: t('ngpsend.' + id) }), h('ul', { class: 'dm-small' }, list.slice(0, LISTED).map((x) => h('li', { text: x })), list.length > LISTED ? h('li', { text: t('ngpsend.lacks.more', { n: list.length - LISTED }) }) : null)) : null);
    /** The requirements the app does not try, one by one, folded in (P-1651), those it tries only in part with what is left to the person (P-1675), and those for a plan in force when the plan does not tell whether it is (P-1720). */
    const untriedEl = (lacks) => {
      const partly = lacks.partly || []; const unsure = lacks.unsure || []; const n = lacks.untried.length + partly.length + unsure.length; if (!lacks.tried || !n) return null; const said = (r) => `${r.id} (${t('ngpsend.level.' + r.level)}): ${r.text}`;
      return collapsible.create({ heading: t(partly.length ? 'ngpsend.untried.partly' : 'ngpsend.untried'), count: n, closed: true, attrs: { 'data-ngpsend-untried': String(n) } },
        h('p', { class: 'dm-help dm-small', 'data-ngpsend-tried': '', text: t('ngpsend.tried') }), unsure.length ? h('p', { class: 'dm-warn dm-small', 'data-ngpsend-unsure': unsure.map((r) => r.id).join(' '), text: t('ngpsend.unsure', { ids: unsure.map((r) => r.id).join(', ') }) }) : null, h('ul', { class: 'dm-small' }, lacks.untried.concat(unsure).map((r) => h('li', { text: said(r) })),
          partly.map((r) => h('li', { 'data-ngpsend-partly': r.id }, said(r), ' ', h('strong', { text: t('ngpsend.partly.' + r.id) })))));
    };
    const byLevel = (list) => list.filter(Boolean).sort((a, b) => Number(b.level === 'stop') - Number(a.level === 'stop'));
    /**
     * What a chosen file shows that the person must look at before it is sent: personal data, who wrote it, or that it cannot be read or cleaned
     * (docgen/plan-web-papers), and the cleaned copy of a Word file that holds something beside its text. @param {File} file @returns {Promise<{said: string[], clean: {bytes: Uint8Array, what: string}|null}>}
     */
    async function saidOf(file) {
      try {
        await D.ensure(['planweb']); const f = await D.require('docgen/plan-web-papers').look(file, { odt: true }); if (f.stop) return { said: [t(f.stop === 'list' ? 'ngpsend.document.list' : 'ngpsend.document.unread')], clean: null };
        const whole = !f.cleaned || !!f.cleaned.stop; const what = whole ? '' : D.require('docgen/word-clean').listWords(f.cleaned); const who = f.author || (whole ? f.writers : '');
        const marks = whole ? await D.require('data/file-marks').lookAll([{ name: file.name, size: file.size, read: async () => f.bytes }]) : null;
        const said = [f.cleaned && f.cleaned.stop ? t('review.words.stays', { name: file.name }) : '', marks ? D.require('ui/share/review').marksWords(marks) : '', f.found ? t('planweb.papers.personal', { n: i18n.formatNumber(f.found) }) : '', who ? t('planweb.papers.author', { name: who }) : '', f.unread ? t('planweb.papers.unread') : ''].filter(Boolean);
        return { said, clean: whole ? null : { bytes: f.cleaned.bytes, what } };
      } catch (err) { D.log('ngp-dialog', err); return { said: [t('ngpsend.document.unread')], clean: null }; }
    }
    /** What stops a detailed plan, or gives a remark, by the requirements of the national specification that the app's check answers to (P-1493). @param {any} ds */
    async function detailLacks(ds) {
      await D.ensure(['bearbeta']); const natspec = D.require('data/natspec-dp'); const checks = D.require('data/kind-checks'); const day = str(ds.plan.datumPaborjat).slice(0, 10);
      // Those tried in part are for a plan in force only (P-1696).
      const force = D.require('data/plan-exchange').legalForce(ds.plan); const partly = force ? checks.NATSPEC_PARTLY : [];
      // Two pairs of requirements are for plans begun before 2022 and from it: only the plan's own is told when its day is known.
      const other = !/^\d{4}-\d{2}-\d{2}$/.test(day) ? [] : day < '2022-01-01' ? ['DP-Krav-0011', 'DP-0010', 'DP-0012'] : ['DP-Krav-0012'];
      const out = { untried: byLevel(natspec.REQUIREMENTS.filter((r) => !checks.NATSPEC_TRIED.has(r.id) && !other.includes(r.id)).map((r) => natspec.requirement(r.id))), partly: byLevel(partly.map((id) => natspec.requirement(id))), unsure: force === null ? byLevel(checks.NATSPEC_PARTLY.map((id) => natspec.requirement(id))) : [], stop: /** @type {string[]} */ ([]), warning: /** @type {string[]} */ ([]), tried: true };
      for (const f of (await checks.run(ds, 'plan')).flatMap((s) => s.findings)) {
        if (f.status !== 'fail' && f.status !== 'warn') continue; const all = (f.requirements || []).map((id) => natspec.requirement(id)).filter(Boolean); if (!all.length) continue;
        out[all.some((r) => r.level === 'stop') ? 'stop' : 'warning'].push(`${all.map((r) => r.id).join(', ')}: ${t(f.key, f.params)}`);
      }
      return out;
    }
    /** What probably stops a plan at the platform and what it remarks on, by the requirements the app can try, in words. @param {any} ds @returns {Promise<{stop: string[], warning: string[], tried: boolean, untried: any[], partly?: any[], unsure?: any[]}>} */
    async function lacksOf(ds) {
      const none = { stop: [], warning: [], tried: false, untried: [] }; if (ds.plan.slag !== 'oversiktsplan') { try { return await detailLacks(ds); } catch (err) { D.log('ngp-dialog', err); return none; } }
      const check = D.require('data/op-check'); const datasets = D.require('data/datasets');
      try { const got = await check.run(ds, D.require('data/plan').fromRows((await datasets.columns(ds.id)).map((c) => c.name), await datasets.allRows(ds.id))); const stop = ((got && got.found) || []).filter((f) => f.level === 'stop' && !f.as).map((f) => { const r = check.requirement(f.id); return r ? `${r.id}: ${r.text}` : f.id; }); return { stop, warning: [], tried: true, untried: byLevel(((got && got.untried) || []).map((id) => check.requirement(id))) }; } catch (err) { D.log('ngp-dialog', err); return none; }
    }
    /** What is sent and where, once more before it goes. @param {any} ui @param {{host: string, name: string, code: string, other?: string, size: number, files: any[], links: any[]}} what @returns {Promise<any>} */
    function askSend(ui, { host, name, code, other, size, files, links }) {
      const body = h('div', { class: 'dm-stack-sm', 'data-ngpsend-confirm': '' }, h('p', { text: t('ngpsend.confirm', { host }) }), h('ul', {}, h('li', { text: t('ngpsend.confirm.plan', { name, code, size: i18n.formatNumber(Math.ceil(size / 1024)) }) }),
        files.map((d) => h('li', { text: t(d.clean && !d.asis ? 'ngpsend.confirm.file.clean' : 'ngpsend.confirm.file', { name: d.file ? d.file.name : '' }) })), links.map((d) => h('li', { text: t('ngpsend.confirm.link', { name: d.name, href: d.href }) }))), other ? h('p', { class: 'dm-warn dm-small', 'data-ngpsend-other': other, text: t('ngpsend.confirm.other', { code, other }) }) : null, files.length ? h('p', { class: 'dm-warn dm-small', text: t('ngpsend.confirm.files') }) : null);
      return ui.dialog.open({ title: t('ngpsend.confirm.title'), careful: 'ngp.send', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('ngpsend.confirm.yes'), variant: 'primary', value: true, primary: true }] });
    }
    return { open, askSend };
  });
})();
