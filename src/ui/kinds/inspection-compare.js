// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Jämför inspektioner* (P-231) from Kontrollera's card of a table of findings: the person chooses another inspection of the building,
 * and every element is shown with what happened to it and the condition, date and photo of both beside each other
 * (docgen/finding-compare). Saved, the comparison is a table of findings that the maintenance plan and a report of its own are made of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/inspection-compare', ['ui/base', 'ui/basic', 'ui/overlays', 'data/dataset-files', 'docgen/findings', 'docgen/finding-compare'], (base, basic, overlays, dsFiles, findings, comparing) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { worse: 'error', new: 'warn', better: 'ok', removed: 'accent' };
    /** The rows drawn at once; the rest on a press. */
    const PAGE = 50;
    const word = (c) => t('inspcompare.change.' + c);
    /** The dialog's body on its own, so that it can be tried without the dialog. @param {any} ctx @param {any} ds a table of findings */
    function body(ctx, ds) {
      const s = { choices: /** @type {any[]} */ ([]), other: '', got: /** @type {any} */ (null), show: '', most: PAGE, busy: 'choices', error: '', saved: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack', 'data-inspection-compare': ds.id }); let gone = false; let turn = 0;
      const fail = (err) => { s.error = String((err && err.message) || err); };
      async function start() { try { s.choices = await comparing.choices(ds); } catch (err) { fail(err); } finally { s.busy = ''; draw(); } }
      /** @param {string} id the other inspection */
      async function choose(id) {
        const mine = ++turn; s.other = id; s.got = null; s.saved = null; s.error = ''; s.show = ''; s.most = PAGE; s.busy = id ? 'compare' : ''; draw();
        if (!id) return;
        try { const got = await comparing.compare(ds.id, id); if (mine === turn) s.got = got; } catch (err) { if (mine === turn) fail(err); } finally { if (mine === turn) { s.busy = ''; draw(); } }
      }
      async function save() {
        if (s.busy || !s.got) return null;
        s.busy = 'save'; s.error = ''; draw();
        try {
          s.saved = await comparing.save(s.got);
          const said = t('inspcompare.saved', { name: s.saved.name });
          ctx.shell.log(said, 'ok'); ctx.ui.toast.show(said, { kind: 'ok' });
          return s.saved;
        } catch (err) { fail(err); return null; } finally { s.busy = ''; draw(); }
      }
      /**
       * What an inspection is told by: its day, or the finding's; two of one day, which it does not tell apart, also by the table's name, and by when it
       * was saved where the names are alike too (G820). @param {any} inspection @param {any} [f]
       */
      function whenOf(inspection, f) {
        const { was, now } = s.got; const day = (f && f.date) || inspection.date || '–';
        if (was.date !== now.date) return day;
        return [day, inspection.meta.name, was.meta.name === now.meta.name ? t('inspcompare.made', { when: i18n.formatDateTime(inspection.meta.createdAt) }) : ''].filter(Boolean).join(', ');
      }
      /** One inspection's side of an element: its photo, day, condition and words. */
      function side(which, inspection, f) {
        const name = f && f.photo; const label = t('inspcompare.' + which, { date: whenOf(inspection, f) });
        const box = h('figure', { class: 'dm-inspection-side', ['data-inspection-' + which]: f ? f.condition || '' : null });
        const said = !f ? t('inspcompare.nofinding') : [t('ai.check.badge.condition', { condition: f.condition ? t('ai.check.condition.' + f.condition) : '–' }), f.title, f.action ? t('ai.check.action', { action: f.action }) : ''].filter(Boolean).join(' · ');
        const caption = h('figcaption', { class: 'dm-small' }, h('strong', { text: label }), h('span', { text: ' ' + said }));
        const none = () => replace(box, caption, h('p', { class: 'dm-help dm-xs', text: t('inspcompare.nophoto') })); // the days of the two sides stay in line
        if (!name) { if (f) none(); else replace(box, caption); return box; }
        const img = h('img', { alt: t('viz.pdf.alt', { name }), loading: 'lazy' });
        replace(box, img, caption);
        dsFiles.url(inspection.id, name).then((u) => { if (u) /** @type {HTMLImageElement} */ (img).src = u; else none(); }).catch(none);
        return box;
      }
      function item(r) {
        const what = [r.cls, r.name, r.storey].filter(Boolean).join(' · ') || (r.guid ? t('inspcompare.element', { guid: r.guid }) : t('inspcompare.noelement'));
        return h('li', { class: 'dm-inspection-compared dm-stack-sm', 'data-inspection-change': r.change, 'data-inspection-guid': r.guid || '' },
          h('div', { class: 'dm-row-wrap' }, h('dm-badge', { text: word(r.change), kind: BADGE[r.change] || null }), h('strong', { class: 'dm-small', text: what }),
            r.how && r.how !== 'guid' ? h('span', { class: 'dm-help dm-xs', 'data-inspection-how': r.how, text: t('inspcompare.how.' + r.how) }) : null),
          h('div', { class: 'dm-inspection-pair' }, side('was', s.got.was, r.was), side('now', s.got.now, r.now)));
      }
      function draw() {
        if (gone) return;
        const off = !!s.busy; const got = s.got;
        const labelOf = (/** @type {any} */ c) => [c.name, String(c.name).includes(c.date) ? '' : c.date, c.same ? '' : t('inspcompare.other', { name: c.model || '–' })].filter(Boolean).join(' · ');
        // Tables saved before with one name and one day are told apart by when they were saved (K26).
        const twins = (/** @type {any} */ c) => s.choices.filter((x) => labelOf(x) === labelOf(c)).length > 1 || (c.name === ds.name && c.made);
        const options = [{ value: '', label: t('inspcompare.choose.none') }].concat(s.choices.map((c) => ({ value: c.id, label: labelOf(c) + (twins(c) ? ' · ' + t('inspcompare.made', { when: i18n.formatDateTime(c.made) }) : '') })));
        const rows = got ? got.rows.filter((r) => !s.show || r.change === s.show) : [];
        const shown = got ? findings.CHANGES.filter((c) => got.counts[c]) : [];
        replace(el, h('p', { class: 'dm-help', text: t('inspcompare.hint') }), h('p', { class: 'dm-small', 'data-inspection-own': '', text: t('inspcompare.own', { name: ds.name }) }),
          s.choices.length ? basic.select(t('inspcompare.choose'), options, s.other, (v) => { choose(v); }, { 'data-inspection-other': '', disabled: s.busy === 'save' ? '' : null }) : s.busy ? null : h('p', { class: 'dm-warn dm-small', 'data-inspection-alone': '', text: t('inspcompare.none') }),
          off && s.busy !== 'save' ? h('p', { class: 'dm-help dm-small', role: 'status', text: t('inspcompare.busy') }) : null,
          got ? h('p', { class: 'dm-small', 'data-inspection-counts': '', text: t('inspcompare.counts', { was: whenOf(got.was), now: whenOf(got.now), counts: shown.map((c) => `${D.inline(word(c))} ${i18n.formatNumber(got.counts[c])}`).join(', ') }) }) : null,
          got ? h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('inspcompare.save'), icon: 'table', variant: 'primary', title: t('inspcompare.save.tip'), disabled: off || !!s.saved || !got.rows.length, loading: s.busy === 'save', 'data-inspection-compare-save': '', onClick: () => save() }),
            shown.length > 1 ? basic.select(t('inspcompare.show'), [{ value: '', label: t('inspcompare.show.all') }].concat(shown.map((c) => ({ value: c, label: `${word(c)} (${i18n.formatNumber(got.counts[c])})` }))), s.show, (v) => { s.show = v; s.most = PAGE; draw(); }, { 'data-inspection-show': '' }) : null) : null,
          s.saved ? h('p', { class: 'dm-help dm-small', 'data-inspection-compared-saved': '', text: t('inspcompare.saved.next', { name: s.saved.name }) }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : null,
          rows.length ? h('ul', { class: 'dm-inspection-list' }, rows.slice(0, s.most).map(item)) : null,
          rows.length > s.most ? basic.button({ label: t('inspcompare.more', { n: i18n.formatNumber(rows.length - s.most) }), size: 'sm', title: t('inspcompare.more.tip'), onClick: () => { s.most += PAGE; draw(); } }) : null);
      }
      draw();
      return { el, state: s, start, choose, save, destroy: () => { gone = true; turn++; } };
    }
    /** @param {any} ctx @param {any} ds a table of findings */
    async function open(ctx, ds) {
      const b = body(ctx, ds); b.start();
      try { await overlays.dialog.open({ title: t('inspcompare.title'), size: 'lg', body: b.el, actions: [{ label: t('common.close'), value: true }] }); } finally { b.destroy(); }
      if (b.state.saved) ctx.store.set({ selectedId: b.state.saved.id });
    }
    return { body, open };
  });
})();
