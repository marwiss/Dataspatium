// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The review of an issue before it leaves the app: its texts, the people it names, its author and its pictures. A part of ui/share/review,
 * which the app goes through; alone here because the phone page (mobile/remark) has none of the datasets the rest of the review reads.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/issue-review', ['ui/base', 'data/personal-texts'], (base, personal) => {
    const { h, t, i18n } = base;
    /** The app's own name as a BCF file's author (data/bcf-xml): it names nobody, so it needs no question. */
    const TOOL_AUTHOR = 'Dataspatium';
    /** Whether a sender's name names somebody. @param {any} name */
    const signs = (name) => !!String(name || '').trim() && String(name).trim() !== TOOL_AUTHOR;
    function picker(label, choices, start, onChange, attrs) {
      const sel = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs || {})));
      sel.options = choices.map((c) => ({ value: c, label: t('review.choice.' + c) }));
      sel.value = start;
      sel.addEventListener('change', () => onChange(sel.value));
      return sel;
    }

    /**
     * What the issues panel writes to a CDE server (ui/bearbeta/model-issues: a new issue, a comment, a viewpoint, a new status): the
     * typed texts with personal data are masked (the default) or kept, and the snapshot of the view, which is not read, goes along or
     * is left out. Nothing is shown when no text holds personal data and no picture goes, as for a new status, whose words come from
     * the project's own list. `names` are people whom the texts name because the app wrote them there (who approved a finding, P-908):
     * a plain name is not recognised as personal data, so they are given, and are taken out unless the person keeps them. Resolves with the texts to send and whether the snapshot goes, or null when the person cancels.
     * @param {any} ctx @param {{help?: string, reporter?: boolean, texts?: Record<string, string>, snapshot?: boolean, server?: string, project?: string, names?: string[], people?: string[], file?: string, author?: string}} info `help`: what is said first when the texts go somewhere else than a file or a server, such as into the model; `reporter`: `names` are those who reported; `people`: those the issues' own fields name (who made, changed, answers for and commented them), numbered unless the person keeps them (`personOf` of the result gives each one's word); `file`: they go into a file to the person, not to a server; `author`: the name a BCF file is to have as its author (data/bcf-xml authorOf), taken out unless the person keeps it; the app's own name needs no question
     * @returns {Promise<{texts: Record<string, string>, snapshot: boolean, photo: boolean, author: string, personOf: (x: any) => any}|null>} author: '' when it is taken out
     */
    async function issue(ctx, info) {
      const texts = Object.assign({}, info.texts || {});
      const hits = await personal.personalTexts(texts);
      const named = Array.from(new Set(info.names || [])).filter((x) => x && Object.values(texts).some((text) => personal.withoutNames(String(text), [x], '') !== String(text)));
      const author = String(info.author || '').trim(); const signed = signs(author);
      const people = Array.from(new Set((info.people || []).map((x) => String(x || '').trim()).filter(signs)));
      if (!hits.length && !named.length && !signed && !people.length && !info.snapshot && !info.photo) return { texts, snapshot: false, photo: false, author, personOf: (/** @type {any} */ x) => x };
      const choices = { texts: 'mask', snapshot: 'keep', photo: 'keep', names: 'unnamed', author: 'unnamed', people: 'hash' };
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const body = h('div', { class: 'dm-stack', 'data-review-issue': '' },
        h('p', { text: info.help || (info.file ? t('review.issue.help.file', { file: String(info.file), project: String(info.project || '') }) : t('review.issue.help', { server: String(info.server || ''), project: String(info.project || '') })) }),
        hits.length ? picker(personal.withGuess(t(info.file ? 'review.issue.texts.file' : 'review.issue.texts', { n: i18n.formatNumber(hits.length) }), hits.guess), ['mask', 'keep'], choices.texts, (v) => { choices.texts = v; }, { 'data-review-issue-texts': '' }) : null,
        named.length ? picker(t(info.reporter ? 'logbook.fault.review.names' : 'review.issue.names', { names: named.slice(0, 5).join(', ') + (named.length > 5 ? ' …' : '') }), ['unnamed', 'keep'], choices.names, (v) => { choices.names = v; }, { 'data-review-issue-names': '' }) : null,
        people.length ? picker(t('review.issue.people', { names: people.slice(0, 5).join(', ') + (people.length > 5 ? ' …' : '') }), ['hash', 'keep'], choices.people, (v) => { choices.people = v; }, { 'data-review-issue-people': String(people.length) }) : null,
        signed ? picker(t('review.issue.author', { name: author }), ['unnamed', 'keep'], choices.author, (v) => { choices.author = v; }, { 'data-review-issue-author': '' }) : null,
        info.snapshot ? picker(t('review.issue.snapshot'), ['keep', 'remove'], choices.snapshot, (v) => { choices.snapshot = v; }, { 'data-review-issue-snapshot': '' }) : null,
        // A photo from the site always leaves without its metadata (where, when and with what it was taken; data/exif.strip).
        info.photo ? picker(t('review.issue.photo'), ['keep', 'remove'], choices.photo, (v) => { choices.photo = v; }, { 'data-review-issue-photo': '' }) : null,
        info.photo ? h('p', { class: 'dm-help dm-small', text: t('review.issue.photo.exif') }) : null,
        info.snapshot || info.photo ? h('p', { class: 'dm-help dm-small', text: t('review.points.pictures.unread') }) : null);
      const ok = await dialog.open({ careful: 'review.issue', title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      // The people the issues name in their fields get the same number in the texts.
      const numbered = personal.numberedNames(); const numbers = new Map(choices.people === 'hash' ? people.map((x) => [x, numbered(x)]) : []);
      for (const [name, number] of Array.from(numbers).sort((a, b) => b[0].length - a[0].length)) for (const k of Object.keys(texts)) texts[k] = personal.withoutNames(String(texts[k] || ''), [name], number);
      if (choices.names === 'unnamed') for (const k of Object.keys(texts)) texts[k] = personal.withoutNames(String(texts[k]), named, t('review.issue.someone'));
      if (choices.texts === 'mask') for (const k of hits) texts[k] = await personal.maskText(texts[k]);
      return { texts, snapshot: !!info.snapshot && choices.snapshot === 'keep', photo: !!info.photo && choices.photo === 'keep', author: signed && choices.author === 'unnamed' ? '' : author, personOf: (/** @type {any} */ x) => numbers.get(String(x || '').trim()) || x };
    }

    return { issue, picker, signs };
  });
})();
