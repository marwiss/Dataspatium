// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The last steps of *Digitalisera äldre plan* for a comprehensive plan (P-1130, P-1131), drawn by ui/bearbeta/plan-op-digitise: the text
 * taken in from a document at its headings, the links from text to area gone through as proposals (data/op-text), the description of how
 * the plan was digitised, and the review of each area against the original (data/op-review). The AI is asked only when the person opens its
 * panel and presses its button there; what it proposes is tried and approved in that panel.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-op-finish', ['ui/base', 'ui/basic', 'data/op-digitise', 'data/op-text', 'data/op-review', 'data/plan', 'data/plan-edit'], (base, basic, op, text, review, plan, planEdit) => {
    const { h, t, i18n } = base;
    const STEPS = Object.freeze(['text', 'links', 'describe', 'review']);
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** How many sections a dialog lists at once. */
    const MOST = 400;

    /**
     * @param {any} ctx shell context
     * @param {{id: () => string, notes: () => any, rows: () => any[], info: () => any, reload: () => Promise<void>, changed: () => void, draw: () => void, mark: () => void, look: (rows: any[]) => void, guard: (fn: () => Promise<any>) => () => Promise<void>, saving: () => boolean, tell: (message: string, kind?: string) => void, askAi?: (o: {mode: string, brief: string}) => void}} o
     */
    function create(ctx, o) {
      const { ui } = ctx;
      const s = { id: '', rows: /** @type {any} */ (null), sections: /** @type {any[]} */ ([]), loading: false, link: '', outs: false, area: '', unsure: false };
      const datasets = () => ctx.store.get().datasets || [];
      const small = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('opdigi.' + id), icon, size: 'sm', title: t('opdigi.' + id), ['data-opdigi-' + id.replace(/\./g, '-')]: '', onClick: on }, on.guarded && o.saving() ? { disabled: true } : {}, more));
      /** The two arrows that go through a list. @param {(d: number) => void} go */
      const arrows = (go) => ['prev', 'next'].map((id, i) => small(id, i ? 'chevron-right' : 'chevron-left', () => go(i ? 1 : -1), { label: t('planfind.' + id), title: t('planfind.' + id), variant: 'ghost', 'icon-only': true }));
      const note = (key, params) => h('p', { class: 'dm-help dm-small', 'data-opdigi-note': key, text: t('opdigi.' + key, params) });
      /** The plan's sections, read anew when the plan has changed. */
      function refresh() {
        const id = o.id(); const rows = o.rows(); if (!id || s.loading || (s.id === id && s.rows === rows)) return; if (s.id !== id) Object.assign(s, { sections: [], link: '', outs: false, area: '', unsure: false });
        s.loading = true; s.id = id; s.rows = rows;
        text.sectionsOf(id).then((list) => { s.loading = false; if (o.id() !== id) { refresh(); return; } s.sections = list; o.draw(); if (s.rows !== o.rows()) refresh(); }).catch((err) => { s.loading = false; D.log('plan-op-finish', err); });
      }
      /** After a change of the plan made here. */
      async function after() { s.rows = null; await o.reload(); refresh(); o.changed(); }

      // ---- the text -----------------------------------------------------------------------------------------------------
      const takeText = (id) => o.guard(async () => {
        const docs = await text.read(id); const all = docs.flatMap((d) => d.sections.map((x) => Object.assign({ doc: d.name }, x))); if (!all.length) throw new Error(t('opdigi.text.err.none'));
        const list = all.slice(0, MOST); const boxes = list.map((x, i) => { const b = /** @type {any} */ (h('input', { type: 'checkbox', 'data-opdigi-pick': String(i) })); b.checked = true; return b; });
        const typ = /** @type {any} */ (h('dm-select', { label: t('opdigi.text.type'), help: t('opdigi.text.type.help'), 'data-opdigi': 'section-type' })); typ.options = [{ value: '', label: t('opdigi.text.type.none') }].concat((await D.require('data/op-catalog').valuesOf('Avsnittstyp').catch(() => [])).map((v) => ({ value: v, label: v }))); typ.value = '';
        const none = basic.button({ label: t('opdigi.text.toggle'), size: 'sm', title: t('opdigi.text.toggle'), 'data-opdigi-toggle': '', onClick: () => { const on = !boxes.some((b) => b.checked); boxes.forEach((b) => { b.checked = on; }); } });
        const body = h('div', { class: 'dm-stack', 'data-opdigi-sections': String(list.length) }, h('p', { class: 'dm-help dm-small', text: t('opdigi.text.pick') }), all.length > MOST ? h('p', { class: 'dm-warn dm-small', text: t('opdigi.text.most', { n: MOST, all: all.length }) }) : null, typ, h('div', { class: 'dm-row-wrap' }, none),
          h('div', { class: 'dm-stack-xs' }, ...list.map((x, i) => h('label', { class: 'dm-row dm-small' }, boxes[i], h('span', { class: 'dm-grow', text: x.rubrik }), h('span', { class: 'dm-help dm-xs', text: x.page ? t('planfind.page', { n: x.page }) : '' })))));
        if (await ui.dialog.open({ title: t('opdigi.text.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('opdigi.text.take'), value: true, variant: 'primary' }] }) !== true) return;
        const chosen = list.filter((_x, i) => boxes[i].checked); let n = 0; for (const name of new Set(chosen.map((x) => x.doc))) n += await text.take(o.id(), name, chosen.filter((x) => x.doc === name), typ.value);
        o.tell(t('opdigi.text.taken', { n })); await after();
      });
      function textParts() {
        const docs = text.documents(datasets()); const out = [note('text.note')]; if (!docs.length) { out.push(note('text.nodocs')); return out; }
        const which = /** @type {any} */ (h('dm-select', { label: t('opdigi.text.document'), 'data-opdigi': 'document' })); which.options = docs.map((d) => ({ value: d.id, label: d.name })); which.value = docs[0].id;
        out.push(which, h('div', { class: 'dm-row-wrap' }, small('text.read', 'file-text', Object.assign(() => takeText(which.value)(), { guarded: true }))));
        return out;
      }

      // ---- text to area ---------------------------------------------------------------------------------------------------
      const links = () => text.proposals(s.sections, o.rows(), o.notes()).filter((p) => p.out === s.outs);
      /** Where a proposal or an area is in its list, by its id: the lists are read anew at each question, so the object itself is never in the next one. @param {any[]} list @param {any} one @param {string} by */
      const placeIn = (list, one, by) => list.findIndex((x) => str(x[by]) === str(one[by]));
      const link = () => { const all = links(); return all.find((p) => p.id === s.link) || all[0] || null; };
      const goLink = (d) => { const all = links(); const now = link(); if (!now) return; s.link = all[(placeIn(all, now, 'id') + d + all.length) % all.length].id; o.mark(); o.look(areas('links')); o.draw(); };
      function linkParts() {
        const areasLeft = o.rows().some((r) => text.isContent(r)); if (!s.sections.length || !areasLeft) return [note(s.sections.length ? 'links.noareas' : 'links.notext')].concat(aiPart());
        const all = links(); const now = link(); const outs = text.proposals(s.sections, o.rows(), o.notes()).filter((p) => p.out).length; const parts = [note('links.note')];
        if (outs || s.outs) { const sw = /** @type {any} */ (h('dm-switch', { label: t('planfind.showout'), 'data-opdigi-linkouts': '' })); sw.checked = s.outs; sw.addEventListener('change', () => { s.outs = sw.checked; s.link = ''; o.mark(); o.draw(); }); parts.push(sw); }
        if (!now) return parts.concat(note(s.outs ? 'links.noneout' : 'links.none')).concat(aiPart());
        const kv = /** @type {any} */ (h('dm-kv')); kv.items = [{ label: t('opdigi.links.section'), value: now.rubrik }, now.page ? { label: t('opdigi.links.page'), value: String(now.page) } : null, { label: t('opdigi.links.areas'), value: `${now.label} (${i18n.formatNumber(now.ids.length)})` }, { label: t('opdigi.links.why'), value: t('opdigi.links.why.' + now.why) }].filter(Boolean);
        const done = (fn) => o.guard(async () => { const at = placeIn(all, now, 'id'); const next = all[at + 1] || all[at - 1]; await fn(); s.link = next ? next.id : ''; });
        parts.push(h('div', { class: 'dm-stack-sm', 'data-opdigi-link': now.why }, h('div', { class: 'dm-row-wrap' }, h('strong', { 'data-opdigi-place': '', text: t('planfind.one', { n: placeIn(all, now, 'id') + 1, all: all.length }) }), ...arrows(goLink)), kv, h('blockquote', { class: 'dm-small', 'data-opdigi-quote': '', text: now.quote }),
          h('div', { class: 'dm-row-wrap' }, s.outs ? small('links.back', 'undo-2', done(async () => { await text.leave(o.id(), now.id, false); await o.reload(); }))
            : small('links.approve', 'check', done(async () => { await text.approve(o.id(), now); o.tell(t('opdigi.links.approved', { n: now.ids.length, name: now.rubrik })); await after(); }), { variant: 'primary' }), s.outs ? null : small('links.leave', 'eye-off', done(async () => { await text.leave(o.id(), now.id, true); await o.reload(); })))));
        return parts.concat(aiPart());
      }
      /** The way to the AI: its panel opened with the question written, nothing sent. */
      const aiPart = () => { const ask = o.askAi; return ask && s.sections.length ? [h('div', { class: 'dm-row-wrap' }, small('links.ai', 'cpu', () => ask({ mode: 'change', brief: t('opdigi.links.brief') }))), note('links.ai.note')] : []; };

      // ---- how it was done ----------------------------------------------------------------------------------------------
      const nameOf = (id) => { const d = datasets().find((x) => x.id === id); return d ? d.name : ''; };
      const how = () => str((o.info() || {}).digitaliseringsbeskrivning);
      const writeHow = o.guard(async () => {
        const area = /** @type {any} */ (h('dm-input', { label: t('opdigi.papers.how'), rows: '9', 'data-opdigi': 'how' })); const own = review.describe(o.notes(), o.rows(), nameOf); area.value = how() || own;
        const body = h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help dm-small', text: t('opdigi.describe.help') }), area, how() && how() !== own ? h('div', { class: 'dm-row-wrap' }, small('describe.again', 'refresh-cw', () => { area.value = own; })) : null);
        if (await ui.dialog.open({ title: t('opdigi.papers.how'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), value: true, variant: 'primary' }] }) !== true || str(area.value) === how()) return;
        await planEdit.setFacts(o.id(), { digitaliseringsbeskrivning: str(area.value) }); await after();
      });

      // ---- the review ---------------------------------------------------------------------------------------------------------
      /** The areas gone through: those not looked at, or those marked as unsure. */
      const toReview = () => review.areasOf(o.rows()).filter((r) => review.said(o.notes(), r).state === (s.unsure ? 'unsure' : ''));
      const area = () => { const all = toReview(); return all.find((r) => str(r.objektid) === s.area) || all[0] || null; };
      const goArea = (d) => { const all = toReview(); const now = area(); if (!now) return; s.area = str(all[(placeIn(all, now, 'objektid') + d + all.length) % all.length].objektid); o.mark(); o.look(areas('review')); o.draw(); };
      function reviewParts() {
        const sum = review.summary(o.notes(), o.rows()); if (!sum.all) return [note('review.noareas')];
        const parts = [note('review.note'), h('p', { class: 'dm-small', 'data-opdigi-reviewed': '', text: t('opdigi.review.count', { ok: sum.ok, all: sum.all, unsure: sum.unsure.length }) })];
        const rest = [sum.proposals ? t('opdigi.review.proposals', { n: sum.proposals }) : '', sum.open.length ? t('opdigi.review.open', { names: sum.open.join(', ') }) : '', sum.bare ? t('opdigi.review.bare', { n: sum.bare }) : '', sum.vague ? t('opdigi.review.vague', { n: sum.vague }) : ''].filter(Boolean);
        if (rest.length) parts.push(h('ul', { class: 'dm-help dm-small', 'data-opdigi-rest': '' }, ...rest.map((x) => h('li', { text: x }))));
        if (sum.unsure.length || s.unsure) { const sw = /** @type {any} */ (h('dm-switch', { label: t('opdigi.review.showunsure'), 'data-opdigi-showunsure': '' })); sw.checked = s.unsure; sw.addEventListener('change', () => { s.unsure = sw.checked; s.area = ''; o.mark(); o.draw(); }); parts.push(sw); }
        const all = toReview(); const now = area(); if (!now) return parts.concat(note(s.unsure ? 'review.nounsure' : 'review.all'));
        const facts = text.factsOf(now); const said = review.said(o.notes(), now); const alike = all.filter((r) => text.headingOf(r) === text.headingOf(now) && r.innehallstyp === now.innehallstyp && r.tema === now.tema); const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('opdigi.heading'), value: text.headingOf(now) || t('opdigi.noheading') }, { label: t('opdigi.becomes'), value: `${now.innehallstyp || t('opdigi.what.none')} (${plan.OP_CATEGORIES[now.tema] || now.tema})` }, now.namn ? { label: t('common.name'), value: now.namn } : null, { label: t('plan.prop.lagesosakerhet'), value: Number(facts.lagesosakerhet) > 0 ? `${i18n.formatNumber(facts.lagesosakerhet)} m` : t('plan.facts.none') },
          { label: t('opdigi.review.from'), value: t(review.byColour(o.notes())(now) ? 'opdigi.review.colour' : 'opdigi.review.hand') }, said.why ? { label: t('opdigi.review.why'), value: said.why } : null].filter(Boolean);
        const say = (rows, state) => o.guard(async () => {
          let why = '';
          if (state === 'unsure') { const f = /** @type {any} */ (h('dm-input', { label: t('opdigi.review.why'), rows: '3', 'data-opdigi': 'why' })); f.value = said.why; const check = () => { f.error = str(f.value) ? '' : t('opdigi.review.err.why'); return !f.error; }; if (await ui.dialog.open({ title: t('opdigi.review.unsure'), body: f, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), value: true, variant: 'primary', check }] }) !== true) return; why = str(f.value); }
          const next = all.slice(placeIn(all, now, 'objektid') + 1).find((r) => !rows.includes(r)); await review.say(o.id(), rows, state, why); s.area = next ? str(next.objektid) : ''; await o.reload(); o.mark(); o.look(areas('review'));
        });
        parts.push(h('div', { class: 'dm-stack-sm', 'data-opdigi-review': str(now.objektid) }, h('div', { class: 'dm-row-wrap' }, h('strong', { 'data-opdigi-place': '', text: t('planfind.one', { n: placeIn(all, now, 'objektid') + 1, all: all.length }) }), ...arrows(goArea)), kv,
          h('div', { class: 'dm-row-wrap' }, small('review.ok', 'check', say([now], 'ok'), { variant: 'primary' }), small('review.unsure', 'circle-help', say([now], 'unsure')), alike.length > 1 && !s.unsure ? small('review.alike', 'square-check-big', say(alike, 'ok'), { label: t('opdigi.review.alike', { n: alike.length }) }) : null)));
        return parts;
      }

      /** The areas an open step is about, for the map. @param {string} step @returns {any[]} */
      function areas(step) {
        if (step === 'links') { const p = link(); const ids = new Set(p ? p.ids : []); return o.rows().filter((r) => r.geometri && ids.has(str(r.objektid))); }
        if (step === 'review') { const r = area(); return r ? [r] : []; } return [];
      }
      /** @param {string} step @returns {{state: ''|'done'|'warn', text: string}} */
      function stateOf(step) {
        if (step === 'text') return s.sections.length ? { state: 'done', text: t('opdigi.text.count', { n: s.sections.length }) } : { state: '', text: '' };
        if (step === 'links') { if (!s.sections.length || !o.rows().some((r) => text.isContent(r))) return { state: '', text: '' }; const n = text.proposals(s.sections, o.rows(), o.notes()).filter((p) => !p.out).length; return n ? { state: '', text: t('opdigi.links.left', { n }) } : { state: 'done', text: '' }; }
        if (step === 'describe') return { state: how() ? 'done' : '', text: '' };
        const x = review.summary(o.notes(), o.rows()); return !x.all ? { state: '', text: '' } : { state: x.unsure.length ? 'warn' : x.ok === x.all ? 'done' : '', text: t('opdigi.review.count', { ok: x.ok, all: x.all, unsure: x.unsure.length }) };
      }
      /** @param {string} step @returns {any[]} */
      const parts = (step) => (step === 'text' ? textParts() : step === 'links' ? linkParts() : step === 'review' ? reviewParts() : [note('describe.note'), how() ? h('p', { class: 'dm-small', 'data-opdigi-how': '', text: how() }) : null, h('div', { class: 'dm-row-wrap' }, small(how() ? 'describe.change' : 'describe.write', 'pencil', writeHow))]);
      return { parts, stateOf, areas, refresh, state: s };
    }
    return { create, STEPS };
  });
})();
