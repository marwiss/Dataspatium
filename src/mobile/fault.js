// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Faults reported on the phone (P-2549), for a form that brings a model's rooms (`form.faults`, data/fault-form): the room's QR label is scanned, or the room found in the
 * list, then what it is about, the words and the photos. A report is a row of the form like any other (mobile/field): a draft from the first change, kept on the phone,
 * without a network. What has been reported in the room already is told with its state, as it was when the form was sent. What leaves the phone is a BCF file, after
 * the review of its texts, its photos and who reports (ui/share/issue-review). Stands in for mobile/remark in the field, with the same methods.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('mobile/fault', ['ui/base', 'ui/icons', 'ui/basic', 'ui/overlays', 'data/fault-report', 'data/field-form', 'platform/files', 'ui/share/issue-review', 'mobile/checklist'], (base, icons, basic, overlays, report, fieldForm, files, issueReview, checklist) => {
    const { h, t, i18n, replace } = base; /** Rooms drawn at a time; the search finds the others. */ const SHOWN = 50;
    class FaultReport {
      /** @param {any} field the Field of mobile/field */
      constructor(field) { this.field = field; this.filter = ''; this.error = /** @type {any} */ (null); }
      active() { const f = this.field.form && this.field.form.faults; return !!(f && Array.isArray(f.places)); }
      places() { return this.field.form.faults.places; }
      /** The form's own words where a report has other than a row. @param {string} key @param {any} [params] */
      say(key, params) { const own = 'fault.' + key; return i18n.has(own) ? t(own, params) : t(key, params); }
      /** The room of a label, read or typed: its link, its GlobalId or its own number. @param {string} text @returns {any} */
      find(text) {
        const guid = checklist.elementOfCode(text); const mark = checklist.markOf(text); const all = this.places();
        const own = mark ? all.filter((/** @type {any} */ p) => p.marks.some((/** @type {string} */ m) => m.toLowerCase() === mark)) : [];
        return (guid && all.find((/** @type {any} */ p) => p.guid === guid)) || (own.length === 1 ? own[0] : null);
      }
      placeOf(/** @type {any} */ p) { return { guid: p.guid, name: p.name, typ: p.typ, storey: p.storey }; }
      /** A report about a place: a new one from the form's page, or the one being written moved there. @param {any} p */
      async choose(p) {
        const field = this.field; if (!field.edit) await field.begin(null, () => field.newRow());
        // The person kept the draft of another report instead.
        if (!field.edit) return;
        field.edit.place = this.placeOf(p); await field.changed(); field.app.render();
      }
      async scan() {
        const text = await this.field.app.scanText((/** @type {string} */ x) => !!checklist.elementOfCode(x) || !!checklist.markOf(x), t('fault.scan.hint')); if (!text) return;
        const p = this.find(text); if (!p) { overlays.toast.show(t('fault.unknown', { name: this.field.form.faults.name }), { kind: 'warn' }); return; }
        await this.choose(p);
      }
      scanButton(/** @type {string} */ variant) { return this.field.app.canScan() ? h('div', { class: 'dm-m-actions' }, basic.button({ label: t('fault.scan'), icon: 'qr-code', variant, title: t('fault.scan.hint'), 'data-fault-scan': '', onClick: () => this.scan().catch((/** @type {any} */ err) => this.field.app.fail(err)) })) : null; }
      told(/** @type {any} */ p) { return p && p.told && p.told.length ? h('div', { class: 'dm-stack-xs', 'data-fault-told': String(p.told.length) }, h('p', { class: 'dm-help', text: t('fault.told', { day: i18n.formatDate(this.field.form.compiledAt) }) }), h('ul', null, p.told.map((/** @type {any} */ x) => h('li', { class: 'dm-help', text: `${x.name} (${t('logbook.fault.state.' + x.state)})` })))) : null; }
      /** On the form's page: scan the room, or find it. */
      card() {
        if (!this.active()) return null; const all = this.places(); const app = this.field.app;
        const list = h('div', { class: 'dm-m-list' }); const more = h('p', { class: 'dm-help' }); const search = /** @type {any} */ (h('dm-input', { label: t('fault.search'), placeholder: t('fault.search.placeholder'), 'data-fault-search': '' }));
        const fill = () => {
          const want = this.filter.trim().toLowerCase(); const one = want ? this.find(this.filter) : null; const hits = one ? [one] : all.filter((/** @type {any} */ p) => !want || [p.name, p.storey].join(' ').toLowerCase().includes(want));
          replace(list, hits.slice(0, SHOWN).map((/** @type {any} */ p) => { const open = p.told.filter((/** @type {any} */ x) => x.state !== 'done').length; const item = app.item(icons.icon('map-pin', 20), p.name, [p.storey, open ? t('fault.open', { n: open }) : ''].filter(Boolean).join(' · '), () => this.choose(p).catch((err) => app.fail(err))); item.setAttribute('data-fault-place', p.guid); return item; }));
          more.textContent = !hits.length ? t('fault.none') : hits.length > SHOWN ? t('fault.more', { n: i18n.formatNumber(hits.length - SHOWN) }) : ''; more.hidden = !more.textContent;
        };
        search.value = this.filter; search.addEventListener('input', () => { this.filter = String(search.value || ''); fill(); }); fill();
        return h('section', { class: 'dm-m-card', 'data-fault-card': '' }, h('h2', { text: t('fault.where') }), this.scanButton(this.field.draft ? 'default' : 'primary'), all.length > 1 ? search : null, list, more);
      }
      /** On a report's page: the room, and what has been reported there. @param {any} e */
      section(e) {
        const at = e.place && this.places().find((/** @type {any} */ p) => p.guid === e.place.guid); this.error = h('p', { class: 'dm-field-error', role: 'alert', hidden: '' }); const all = this.places().map((/** @type {any} */ p) => ({ value: p.guid, label: [p.name, p.storey].filter(Boolean).join(' · ') }));
        return h('section', { class: 'dm-m-card', 'data-fault-row': e.place ? e.place.guid : '' }, basic.select(t('fault.place'), (e.place ? [] : [{ value: '', label: t('field.choose') }]).concat(at || !e.place ? [] : [{ value: e.place.guid, label: e.place.name }], all), e.place ? e.place.guid : '', (/** @type {string} */ v) => { const p = this.places().find((/** @type {any} */ x) => x.guid === v); if (p) this.choose(p).catch((err) => this.field.app.fail(err)); }, { 'data-fault-where': '' }),
          this.error, this.scanButton('ghost'), this.told(at));
      }
      showError(/** @type {string} */ message) { if (this.error) { this.error.textContent = message; this.error.hidden = !message; } }
      leave() { this.error = null; }
      /**
       * The reports as BCF files, a file for as much as may go at once, after the review; none when the person says no.
       * @param {any[]} rows @param {any} form @param {(name: string) => Promise<ArrayBuffer|null>} readPhoto @returns {Promise<any[]>}
       */
      async packages(rows, form, readPhoto) {
        if (!rows.length) return []; const texts = /** @type {Record<string, string>} */ ({}); rows.forEach((r, i) => { texts['words' + i] = report.textsOf(r).words; });
        const byOf = (/** @type {any} */ r) => String((r.values && r.values.anmalare) || '').trim(); const people = rows.map(byOf).filter(Boolean);
        const ok = await issueReview.issue(null, { texts, people, photo: rows.some((r) => (r.photos || []).length), file: t('fault.send.filename'), project: form.faults.name }); if (!ok) return [];
        const at = new Map(rows.map((r, i) => [r.id, i])); const out = []; const parts = fieldForm.batches(rows); const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'); const places = new Map(form.faults.places.map((/** @type {any} */ p) => [p.guid, p]));
        for (let n = 0; n < parts.length; n++) {
          const items = [];
          for (const row of parts[n]) {
            const photos = []; for (const p of ok.photo ? row.photos || [] : []) { const bytes = await readPhoto(p.name); if (bytes) photos.push({ name: p.name, type: p.type || 'image/jpeg', bytes: new Uint8Array(bytes) }); }
            // A name taken out in the review leaves nothing behind: a number would only look like somebody.
            const by = byOf(row); const kept = by && ok.personOf(by) === by ? by : ''; items.push(await report.itemOf(form.faults, row, { words: ok.texts['words' + at.get(row.id)], by: kept, photos, box: (places.get((row.place || {}).guid) || {}).box || null }));
          }
          out.push({ id: fieldForm.newId('fb'), name: files.safeName(`${form.title} ${stamp}${parts.length > 1 ? '-' + (n + 1) : ''}`, 'bcfzip'), type: 'application/zip', data: await report.write(form.faults, items), kind: 'file', rows: parts[n].map((r) => ({ id: r.id, updatedAt: r.updatedAt, revision: Number(r.revision) || 0 })) });
        }
        return out;
      }
    }
    return { FaultReport };
  });
})();
