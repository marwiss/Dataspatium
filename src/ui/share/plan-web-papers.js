// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The first dialog of a detailed plan's website (P-1479, P-1480, P-1484): the stage and the way the plan is made, the papers that go with
 * the stage with the section of plan- och bygglagen (2010:900) that asks for them, and the earlier version to compare with. A paper is a file,
 * an address, a chapter of the planbeskrivning, or not in this case; what the law asks for and is not there is told, not stopped. The
 * fastighetsförteckning is stopped, and a file that shows personal data needs the person's word (docgen/plan-web-papers looks).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/plan-web-papers', ['ui/base', 'data/plan-papers', 'data/plan-stages', 'docgen/plan-web', 'docgen/plan-web-papers', 'docgen/word-html', 'docgen/word-clean'], (base, papers, stages, planWeb, look, word, wordClean) => {
    const { h, t, i18n } = base; const str = (v) => (v === null || v === undefined ? '' : String(v)); const STATES = ['', 'file', 'url', 'text', 'none'];
    /** Why a file may not follow, in words. @param {string} stop @param {string} name */
    const stopWords = (stop, name) => (i18n.has('planweb.papers.stop.' + stop) ? t('planweb.papers.stop.' + stop, { name }) : wordClean.stopWords(stop, name));
    const webAddress = (v) => { const a = word.address(str(v).trim()); return /^https?:/i.test(a) ? a : ''; };

    /**
     * @param {any} ctx @param {any} ds the plan @param {{stage: string, papers?: {procedure?: string, states?: Record<string, string>, urls?: Record<string, string>, other?: string, building?: string}}} o what was chosen the last time
     * @returns {Promise<{stage: string, procedure: string, description: any, papers: any[], other: any, building: any, kept: any}|null>} description: the planbeskrivning as a Word file, for the page's text;
     *   other: the version to compare with; building: the model to try against the plan; kept: what the next time starts from
     */
    async function ask(ctx, ds, o) {
      const { ui, services } = ctx; const last = o.papers || {}; const state = /** @type {Record<string, string>} */ (Object.assign({}, last.states)); const urls = /** @type {Record<string, string>} */ (Object.assign({}, last.urls)); const files = new Map();
      // The files of the last time are not kept: they are chosen anew.
      for (const k of Object.keys(state)) if (state[k] === 'file') state[k] = '';
      // The plan's own data may say where its description is.
      const own = ((ds.plan || {}).handlingar || []).find((x) => /planbeskrivning/i.test(str(x.roll)) && webAddress(x.lank)); if (own && !state.planbeskrivning) { state.planbeskrivning = 'url'; urls.planbeskrivning = str(own.lank); }
      const select = (label, id, options, value) => { const el = /** @type {any} */ (h('dm-select', { label, 'data-planpapers-field': id })); el.options = options; el.value = value; return el; };
      const stage = select(t('planweb.stage.which'), 'stage', planWeb.STAGES.map((x) => ({ value: x, label: t('planweb.page.stage.' + x) })), o.stage);
      const procedure = select(t('planweb.papers.procedure'), 'procedure', papers.PROCEDURES.map((x) => ({ value: x, label: t('planweb.procedure.' + x) })), last.procedure || 'standard');
      const versions = stages.versionsOf(ds, ctx.store.get().datasets); const other = versions.length ? select(t('planweb.papers.other'), 'other', [{ value: '', label: t('planweb.papers.other.none') }].concat(versions.map((v) => ({ value: v.id, label: v.name + (v.stage ? ` (${t('planweb.page.stage.' + (planWeb.STAGES.includes(v.stage) ? v.stage : 'lagakraft'))}${v.day ? ' ' + v.day : ''})` : '') }))), versions.some((v) => v.id === last.other) ? last.other : '') : null;
      // A building to try against the plan (P-1483): one with a place on the map, and never one marked sensitive.
      const models = (ctx.store.get().datasets || []).filter((d) => d.kind === 'model' && !(d.model && d.model.format === 'dxf')); const building = models.length ? select(t('planweb.papers.building'), 'building', [{ value: '', label: t('planweb.papers.building.none') }].concat(models.map((d) => ({ value: d.id, label: d.name }))), models.some((d) => d.id === last.building) ? last.building : '') : null;
      const buildingSaid = h('p', { class: 'dm-help dm-small', 'data-planpapers-building': '', role: 'status', text: t('planweb.papers.building.help') }); let barred = '';
      const byBuilding = async () => {
        const id = building ? building.value : ''; const d = models.find((x) => x.id === id); let why = '';
        if (d && d.sensitivity === 'sensitive') why = 'sensitive'; else if (d) { const place = await D.ensure(['kontrollera'], () => D.require('data/plan-check')).then((x) => x.placeOf(id)).catch((err) => { D.log('plan-web', err); return null; }); if (!place) why = 'place'; }
        if (building && building.value !== id) return;
        barred = why; buildingSaid.className = why ? 'dm-warn dm-small' : 'dm-help dm-small'; buildingSaid.dataset.planpapersBuilding = why; buildingSaid.textContent = t('planweb.papers.building.' + (why || 'help'));
      };
      if (building) { building.addEventListener('change', byBuilding); if (building.value) void byBuilding(); }
      // The earlier version's planbeskrivning, to tell what is another in the text (P-1535). It is looked through as every file is.
      const was = h('div', { class: 'dm-stack-xs' }); let wasFile = /** @type {any} */ (null);
      const drawWas = () => {
        was.hidden = !other || !other.value; if (was.hidden) { wasFile = null; return; }
        was.replaceChildren(h('div', { class: 'dm-row-wrap' }, wasFile ? h('span', { class: 'dm-small', 'data-planpapers-name': 'was', text: wasFile.name }) : null, ui.button({ label: t(wasFile ? 'planweb.papers.pick.other' : 'planweb.papers.was.pick'), icon: 'file-text', size: 'sm', title: t('planweb.papers.was.tip'), 'data-planpapers-pick': 'was', onClick: async () => {
          const [file] = await services.files.pick({ accept: '.docx' }); if (!file) return; const got = await look.look(file); const stop = got.stop || (got.ending !== 'docx' ? 'kind' : '');
          if (stop) { ui.toast.show(stopWords(stop, file.name), { kind: 'warn' }); return; } wasFile = got; drawWas();
        } })), h('p', { class: 'dm-help dm-small', text: t('planweb.papers.was.help') }));
      };
      if (other) other.addEventListener('change', () => { wasFile = null; drawWas(); }); drawWas();
      const list = h('div', { class: 'dm-stack', 'data-planpapers-list': '' }); const told = h('div', { class: 'dm-stack-xs', 'data-planpapers-told': '', role: 'status' });
      const stateOf = () => { const out = {}; for (const [k, v] of Object.entries(state)) out[k] = v === 'file' ? (files.has(k) ? 'there' : '') : v === 'url' ? (webAddress(urls[k]) ? 'there' : '') : v; return out; };
      const tell = () => {
        const r = papers.lacking(stage.value, procedure.value, stateOf()); const names = (ids) => ids.map((id) => t('planweb.paper.' + id)).join(', ');
        told.replaceChildren(...[r.missing.length ? h('p', { class: 'dm-warn dm-small', 'data-planpapers-missing': r.missing.join(' '), text: t('planweb.papers.missing', { names: names(r.missing) }) }) : null, r.ask.length ? h('p', { class: 'dm-help dm-small', 'data-planpapers-ask': r.ask.join(' '), text: t('planweb.papers.ask', { names: names(r.ask) }) }) : null,
          !r.missing.length && !r.ask.length && papers.of(stage.value, procedure.value).some((p) => p.ref) ? h('p', { class: 'dm-help dm-small', text: t('planweb.papers.whole') }) : null].filter(Boolean));
      };
      /** One paper: how it is there, its file or its address, and what the file shows. */
      const row = (p) => {
        const id = p.id; const own = h('div', { class: 'dm-stack-xs' }); const need = p.ref ? t('planweb.need.' + p.need) + ' ' + t('planweb.papers.ref', { ref: p.ref }) : t('planweb.need.free');
        const pick = async () => {
          const [file] = await services.files.pick({ accept: '.pdf,.docx,.odt,.png,.jpg,.jpeg' }); if (!file) return; const got = await look.look(file, { odt: true });
          // The planbeskrivning in Word is read for the page and does not go along itself; one in OpenDocument goes along as a paper (P-1743).
          const stop = got.stop || (!(id === 'planbeskrivning' && got.ending === 'docx') && got.cleaned && got.cleaned.stop) || ''; if (stop) { ui.toast.show(stopWords(stop, file.name), { kind: 'warn' }); return; }
          files.set(id, Object.assign(got, { sure: false })); state[id] = 'file'; draw(); tell();
        };
        const draw = () => {
          const f = files.get(id); const s = select(t('planweb.paper.' + id), id, STATES.filter((x) => x !== 'text' || id !== 'planbeskrivning').map((x) => ({ value: x, label: t('planweb.papers.state.' + (x || 'unsaid')) })), state[id] || ''); s.setAttribute('help', need);
          s.addEventListener('change', () => { state[id] = s.value; draw(); tell(); });
          const kids = [s];
          if (state[id] === 'file') kids.push(h('div', { class: 'dm-row-wrap' }, f ? h('span', { class: 'dm-small', 'data-planpapers-name': id, text: f.name }) : null, ui.button({ label: t(f ? 'planweb.papers.pick.other' : 'planweb.papers.pick'), icon: 'file-text', size: 'sm', title: t('planweb.papers.pick.tip'), 'data-planpapers-pick': id, onClick: pick })));
          if (state[id] === 'url') { const el = /** @type {any} */ (h('dm-input', { label: t('planweb.papers.url'), value: str(urls[id]), placeholder: 'https://', 'data-planpapers-url': id })); el.addEventListener('input', () => { urls[id] = el.value; el.error = ''; tell(); }); kids.push(el); }
          // The planbeskrivning as a Word file is the page's own text, which the next dialog looks through and can mask.
          if (state[id] === 'file' && f && !(id === 'planbeskrivning' && f.ending === 'docx')) {
            const said = [f.found ? D.require('data/personal-texts').withGuess(t('planweb.papers.personal', { n: i18n.formatNumber(f.found) }), f.guess) : '', f.author ? t('planweb.papers.author', { name: f.author }) : '', f.remarks ? t('planweb.papers.remarks', { n: f.remarks }) : '', f.unread ? t('planweb.papers.unread') : ''].filter(Boolean);
            if (said.length) { const sure = /** @type {any} */ (h('dm-switch', { label: t('planweb.papers.sure'), 'data-planpapers-sure': id })); sure.checked = f.sure; sure.addEventListener('change', () => { f.sure = !!sure.checked; }); f.asked = true; kids.push(h('p', { class: 'dm-warn dm-small', 'data-planpapers-found': id, text: said.join(' ') }), sure); }
            if (f.cleaned) kids.push(h('p', { class: 'dm-help dm-small', 'data-planpapers-cleaned': id, text: wordClean.told(f.cleaned) }));
          } else if (state[id] === 'file' && f) kids.push(h('p', { class: 'dm-help dm-small', text: t('planweb.papers.text') }));
          own.replaceChildren(...kids);
        };
        draw(); return own;
      };
      const shown = () => papers.of(stage.value, procedure.value).filter((p) => !p.page).concat({ id: 'annat', ref: '', need: 'free' });
      const drawAll = () => { list.replaceChildren(...shown().map(row)); tell(); };
      stage.addEventListener('change', drawAll); procedure.addEventListener('change', drawAll); drawAll();
      /** Every fault at its paper, and the first one said. */
      const check = () => {
        if (barred) { ui.toast.show(t('planweb.papers.building.' + barred), { kind: 'warn' }); building.focus(); return false; }
        for (const p of shown()) {
          if (state[p.id] === 'url' && !webAddress(urls[p.id])) { const el = list.querySelector(`[data-planpapers-url="${p.id}"]`); const words = t('planweb.papers.fault.url'); if (el) { /** @type {any} */ (el).error = words; /** @type {any} */ (el).focus(); } ui.toast.show(words, { kind: 'warn' }); return false; }
          const f = files.get(p.id); if (state[p.id] === 'file' && (!f || (f.asked && !f.sure))) { ui.toast.show(t(f ? 'planweb.papers.fault.sure' : 'planweb.papers.fault.file', { name: t('planweb.paper.' + p.id) }), { kind: 'warn' }); return false; }
        }
        return true;
      };
      const body = h('div', { class: 'dm-stack', 'data-planpapers': ds.id }, h('p', { class: 'dm-help dm-small', text: t('planweb.papers.help') }), stage, procedure, other, other ? h('p', { class: 'dm-help dm-small', text: t('planweb.papers.other.help') }) : null, was, building, building ? buildingSaid : null, h('h3', { text: t('planweb.papers') }), h('p', { class: 'dm-help dm-small', text: t('planweb.papers.list') }), list, told,
        h('p', { class: 'dm-small' }, h('a', { href: papers.LAW, target: '_blank', rel: 'noopener noreferrer', text: t('planweb.papers.law') })));
      const ok = await ui.dialog.open({ title: t('planweb.papers.title', { name: ds.name }), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('planweb.papers.next'), variant: 'primary', value: true, primary: true, check }] });
      if (ok !== true) return null;
      const out = []; let description = null;
      for (const p of shown()) {
        const f = files.get(p.id); if (state[p.id] === 'url') out.push({ sort: p.id, name: '', url: webAddress(urls[p.id]) });
        if (state[p.id] !== 'file' || !f) continue;
        if (p.id === 'planbeskrivning' && f.ending === 'docx') description = { name: f.name, bytes: f.bytes }; else out.push({ sort: p.id, name: f.name, bytes: f.bytes, ending: f.ending });
      }
      const chosen = other && versions.find((v) => v.id === other.value);
      return { stage: stage.value, procedure: procedure.value, description, papers: out, other: chosen ? Object.assign({}, chosen, { description: wasFile ? { name: wasFile.name, bytes: wasFile.bytes } : null }) : null, building: (building && models.find((d) => d.id === building.value)) || null, kept: { procedure: procedure.value, states: state, urls, other: other ? other.value : '', building: building ? building.value : '' } };
    }
    return { ask };
  });
})();
