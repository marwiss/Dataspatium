// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Checklists on the phone (P-336) and an element's status (P-270), for a form that brings a model's elements with their questions
 * (`form.checklist`, data/site-checklists): the elements in a list that can be searched or opened with their QR label, and an element's
 * questions with one press an answer. A list to measure (data/air-flow-list) has a number in the questions' place, beside what the model says. Each answer is a row of the form, kept at once; *Avvikelse* opens the row for a note and photos.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('mobile/checklist', ['ui/base', 'ui/icons', 'ui/overlays', 'ui/basic', 'data/field-form'], (base, icons, overlays, basic, fieldForm) => {
    const { h, t, i18n, replace } = base;
    const RESULTS = ['ok', 'avvikelse', 'ej_aktuellt'];
    /** Elements drawn at a time; the search finds the others. */
    const SHOWN = 100;
    /** The GlobalId in an element's QR label, a link (data/deep-link) or the GlobalId alone, or null. @param {string} text */
    function elementOfCode(text) {
      // The link's object is written with its ? and & as %3F and %26, so it is taken apart when it has been read back.
      let s = String(text || '').trim(); try { s = decodeURIComponent(s); } catch (_e) { /* not an address */ }
      const m = /[?&]element=([^&\s]+)/.exec(s); const id = m ? m[1] : s;
      return /^[0-9A-Za-z_$]{22}$/.test(id) ? id : null;
    }
    /** An element's own mark on a label is one short line that is no address (ui/share/code-find). @param {string} text */
    const markOf = (text) => { const s = String(text || '').trim(); return s && s.length <= 200 && !/[\r\n]/.test(s) && !/^(www\.|[a-z][a-z0-9+.-]*:)/i.test(s) ? s.toLowerCase() : ''; };
    class SiteChecklist {
      /** @param {any} field the Field of mobile/field */
      constructor(field) { this.field = field; this.element = /** @type {any} */ (null); this.filter = ''; this.saving = Promise.resolve(); /** A flow typed but not kept yet, since the page may be drawn anew under it. @type {{text: string, wrong: boolean}|null} */ this.typed = null; }
      /** The form's checklist, or null for a form of another kind. */
      active() { const c = this.field.form && this.field.form.checklist; return c && Array.isArray(c.elements) ? c : null; }
      questions(e) { const l = (this.active() || {}).lists || {}; return Array.isArray(l[e.typ]) ? l[e.typ] : []; }
      rowOf(e, question) { return this.field.rows.find((r) => r.values && r.values.globalid === e.guid && (r.values.kontroll || '') === question && (question !== '' || r.values.status || typeof r.values.uppmatt_ls === 'number')) || null; }
      /** How many of an element's questions have an answer. */
      answered(e) { return this.questions(e).filter((x) => this.rowOf(e, x)).length; }
      open(e) { this.element = e; this.typed = null; this.field.app.render(); }
      /** Back from an element to the list; false when the list is shown already. */
      back() { if (!this.element) return false; this.element = null; this.field.app.render(); return true; }
      /** What a row's inputs are: the answer and the note, or the status and the note. */
      shows(name, raw) { return !this.active() || name === 'anmarkning' || (this.active().measure ? false : name === (raw.kontroll ? 'resultat' : 'status')); }
      title(e) { return [e.name, e.storey].filter(Boolean).join(' · '); }
      summary(row) {
        const v = row.values || {}; if (this.active().measure) return [v.objekt, v.rum, t('airlist.m.value', { n: i18n.formatNumber(v.uppmatt_ls) })].filter(Boolean).join(' · ');
        const f = (this.field.form.fields.find((x) => x.name === (v.kontroll ? 'resultat' : 'status')) || {}).options || [];
        const value = v.kontroll ? v.resultat : v.status; const o = f.find((x) => String(x.value) === String(value));
        return [v.objekt, v.kontroll, o ? o.label : value].filter(Boolean).join(' · ');
      }
      /**
       * Keep an answer. A question answered again changes its row, as a new revision once it has been sent; a status is a row of its own
       * each time, since the server's journal wants each with its time, and one not sent yet gives way to the new.
       * @param {any} e @param {string} question '' for the status and for what is measured @param {any} value a number for what is measured, in l/s @returns {Promise<any>} the row
       */
      answer(e, question, value) {
        const save = async () => {
          const field = this.field; const now = new Date().toISOString();
          const had = this.rowOf(e, question);
          const values = Object.assign(Object.fromEntries(field.form.fields.map((f) => [f.name, null])), had && question ? had.values : {}, { globalid: e.guid, objekt: e.name, klass: e.typ, plan: e.storey, kontroll: question || null }, question ? { resultat: value } : this.active().measure ? this.measured(e, value, had) : { status: value });
          let row;
          if (had && question) {
            row = Object.assign({}, had, { values, updatedAt: now, sentAt: null });
            if (had.sentAt) row.revision = (Number(had.revision) || 0) + 1;
            field.rows[field.rows.indexOf(had)] = row;
          } else {
            if (had && !had.sentAt) field.rows.splice(field.rows.indexOf(had), 1);
            row = { id: fieldForm.newId('rad'), createdAt: now, updatedAt: now, values, position: null, photos: had && !had.sentAt ? had.photos || [] : [], warnings: [] };
            field.rows.unshift(row);
          }
          await field.keepRows();
          field.app.render();
          return row;
        };
        const next = this.saving.then(save, save);
        this.saving = next.catch(() => undefined);
        return next;
      }
      /** What a measured flow is kept as: the model's own beside it, the difference, and the note of one not sent yet. @param {any} e @param {number} value @param {any} had */
      measured(e, value, had) { const own = typeof e.flow === 'number' ? e.flow : null; return { rum: e.room || null, projekterat_ls: own, uppmatt_ls: value, skillnad_ls: own === null ? null : Math.round((value - own) * 10) / 10, anmarkning: (had && !had.sentAt && had.values.anmarkning) || null }; }
      /** The element of a label, read or typed: its link, its GlobalId or its own mark. @param {string} text @returns {any} */
      find(text) {
        const guid = elementOfCode(text); const mark = markOf(text); const all = this.active().elements;
        return (guid && all.find((e) => e.guid === guid)) || (mark && all.find((e) => (e.marks || []).some((m) => m.toLowerCase() === mark))) || null;
      }
      /** The element a QR label names. */
      async scan() {
        const text = await this.field.app.scanText((x) => !!elementOfCode(x) || !!markOf(x), t('sitecheck.m.scan.hint'));
        if (!text) return;
        const e = this.find(text);
        if (!e) { overlays.toast.show(t('sitecheck.m.unknown'), { kind: 'warn' }); return; }
        this.open(e);
      }
      /** The elements to go through. */
      card() {
        const c = this.active();
        if (!c) return null;
        const app = this.field.app; const list = h('div', { class: 'dm-m-list' }); const more = h('p', { class: 'dm-help' }); const none = h('p', { class: 'dm-help', role: 'status', text: t('sitecheck.m.none') });
        const search = /** @type {any} */ (h('dm-input', { label: t('sitecheck.m.search'), placeholder: t('sitecheck.m.search.placeholder'), 'data-site-search': '' }));
        const itemOf = (e) => { const row = this.rowOf(e, ''); const item = app.item(icons.icon(row ? 'circle-check' : 'square', 20), e.name, [e.room, e.storey, row ? t('airlist.m.value', { n: i18n.formatNumber(row.values.uppmatt_ls) }) : ''].filter(Boolean).join(' · '), () => this.open(e)); item.setAttribute('data-site-element', e.guid); return item; };
        const fill = () => {
          const want = this.filter.trim().toLowerCase();
          const one = want ? this.find(this.filter) : null;
          const hits = one ? [one] : c.elements.filter((e) => !want || [e.name, e.typ, e.storey, e.room || ''].concat(e.marks || []).join(' ').toLowerCase().includes(want));
          none.hidden = hits.length > 0;
          replace(list, hits.slice(0, SHOWN).map((e) => {
            if (c.measure) return itemOf(e);
            const n = this.questions(e).length; const done = this.answered(e);
            const item = app.item(icons.icon(n && done === n ? 'circle-check' : 'square', 20), e.name, [e.typ, e.storey, n ? t('sitecheck.m.done', { done: i18n.formatNumber(done), n: i18n.formatNumber(n) }) : ''].filter(Boolean).join(' · '), () => this.open(e));
            item.setAttribute('data-site-element', e.guid);
            return item;
          }));
          more.textContent = hits.length > SHOWN ? t('sitecheck.m.more', { n: i18n.formatNumber(hits.length - SHOWN) }) : ''; more.hidden = hits.length <= SHOWN;
        };
        search.value = this.filter; search.addEventListener('input', () => { this.filter = String(search.value || ''); fill(); });
        // The keyboard's own Go opens the only one left.
        search.addEventListener('keydown', (ev) => { const left = list.querySelectorAll('[data-site-element]'); if (ev.key === 'Enter' && this.filter.trim() && left.length === 1) { ev.preventDefault(); /** @type {HTMLElement} */ (left[0]).click(); } });
        fill();
        return h('section', { class: 'dm-m-card', 'data-site-elements': '' }, h('h2', { text: t(c.measure ? 'airlist.m.elements' : 'sitecheck.m.elements') }),
          app.canScan() ? h('div', { class: 'dm-m-actions' }, basic.button({ label: t('sitecheck.m.scan'), icon: 'qr-code', title: t('sitecheck.m.scan.hint'), onClick: () => this.scan().catch((err) => app.fail(err)) })) : null,
          c.elements.length > 1 ? search : null, none, list, more);
      }
      /** An element's questions, and its status when the form asks for it. */
      screen() {
        const e = this.element; const c = this.active(); const app = this.field.app;
        const fail = (err) => app.fail(err);
        const cards = [h('section', { class: 'dm-m-card', 'data-site-open': e.guid }, h('h2', { text: e.name }), h('p', { class: 'dm-help', text: [c.measure ? e.room : e.typ, e.storey].filter(Boolean).join(' · ') }))];
        if (c.measure) cards.push(this.flowCard(e));
        if (Array.isArray(c.codes) && c.codes.length) {
          const had = this.rowOf(e, '');
          cards.push(h('section', { class: 'dm-m-card' }, basic.select(t('sitecheck.status'), [{ value: '', label: t('field.choose') }].concat(c.codes.map((x) => ({ value: x.code, label: x.title }))), had ? String(had.values.status) : '', (v) => { if (v) this.answer(e, '', v).catch(fail); }, { 'data-site-status': '' }),
            had ? h('div', { class: 'dm-m-actions' }, basic.button({ label: t('sitecheck.m.note'), icon: 'pencil', variant: 'ghost', title: t('sitecheck.m.note.tip'), onClick: () => this.field.begin(had.id, () => this.field.openRow(had)).catch(fail) })) : null));
        }
        for (const question of this.questions(e)) {
          const row = this.rowOf(e, question); const now = row && row.values.resultat;
          cards.push(h('section', { class: 'dm-m-card', 'data-site-question': question, 'data-site-answer': now || '' }, h('h3', { text: question }),
            h('div', { class: 'dm-m-actions' }, RESULTS.map((r) => basic.button({ label: t('sitecheck.result.' + r), icon: now === r ? 'check' : undefined, variant: now === r ? 'primary' : 'default', title: t('sitecheck.result.' + r + '.tip'), pressed: String(now === r), 'data-site-result': r,
              onClick: () => this.answer(e, question, r).then((made) => { return r === 'avvikelse' ? this.field.begin(made.id, () => this.field.openRow(made)) : undefined; }).catch(fail) }))),
            row && row.values.anmarkning ? h('p', { class: 'dm-help', text: row.values.anmarkning }) : null,
            row ? h('div', { class: 'dm-m-actions' }, basic.button({ label: t('sitecheck.m.note'), icon: 'pencil', variant: 'ghost', title: t('sitecheck.m.note.tip'), onClick: () => this.field.begin(row.id, () => this.field.openRow(row)).catch(fail) })) : null));
        }
        return cards;
      }
      /** An air terminal's flow: what the model says it is designed for, and what is measured. @param {any} e */
      flowCard(e) {
        const app = this.field.app; const row = this.rowOf(e, ''); const own = typeof e.flow === 'number'; const input = /** @type {any} */ (h('dm-input', { type: 'text', inputmode: 'decimal', label: t('airlist.m.measured'), 'data-airlist-value': '' })); if (this.typed) { input.value = this.typed.text; if (this.typed.wrong) input.error = t('airlist.m.err'); } else if (row) input.value = i18n.formatNumber(row.values.uppmatt_ls, { useGrouping: false });
        input.addEventListener('input', () => { this.typed = { text: input.value, wrong: !!input.error }; });
        const keep = () => {
          const got = fieldForm.coerce({ type: 'number' }, input.value); const wrong = got.error || got.value === null || got.value < 0; const said = { text: input.value, wrong: !!wrong }; this.typed = wrong ? said : null; input.error = wrong ? t('airlist.m.err') : ''; if (wrong) return;
          this.answer(e, '', got.value).catch((err) => { if (this.element === e && !this.typed) this.typed = said; app.fail(err); });
        };
        input.addEventListener('keydown', (/** @type {any} */ ev) => { if (ev.key === 'Enter') { ev.preventDefault(); keep(); } });
        return h('section', { class: 'dm-m-card', 'data-airlist-card': row ? String(row.values.uppmatt_ls) : '' }, h('p', { 'data-airlist-designed': own ? String(e.flow) : '', text: own ? t('airlist.m.designed', { n: i18n.formatNumber(e.flow) }) : t('airlist.m.silent') }), input,
          row ? h('p', { class: 'dm-help', role: 'status', 'data-airlist-kept': '', text: t('airlist.m.kept', { n: i18n.formatNumber(row.values.uppmatt_ls) }) + (row.values.skillnad_ls === null ? '' : ' ' + t('airlist.m.diff', { n: (row.values.skillnad_ls > 0 ? '+' : '') + i18n.formatNumber(row.values.skillnad_ls) })) }) : null,
          h('div', { class: 'dm-m-actions' }, basic.button({ label: t('airlist.m.save'), icon: 'check', variant: 'primary', title: t('airlist.m.save.tip'), 'data-airlist-save': '', onClick: keep }),
            row ? basic.button({ label: t('sitecheck.m.note'), icon: 'pencil', variant: 'ghost', title: t('sitecheck.m.note.tip'), onClick: () => this.field.begin(row.id, () => this.field.openRow(row)).catch((err) => app.fail(err)) }) : null));
      }
      /** Over a row being filled in: the element and the question. */
      head(raw) { return this.active() ? h('section', { class: 'dm-m-card', 'data-site-head': raw.globalid }, h('h2', { text: raw.objekt }), h('p', { text: raw.kontroll || t(this.active().measure ? 'airlist.m.measured' : 'sitecheck.status') })) : null; }
    }
    return { SiteChecklist, elementOfCode, markOf };
  });
})();
