// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lämna förslag (P-2724): a fault, a suggestion or a wish written in the app and handed to the project's form on GitHub
 * (.github/ISSUE_TEMPLATE/feedback.yml), filled in. The dialog shows the whole text that goes along before anything opens: what was
 * written, the app's version and the browser, and nothing from the datasets, the log or the address of the page. The app makes no call
 * itself: the person opens the form in a new tab, and sends it there. Whoever has no account copies the text instead.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/help/feedback', ['ui/base', 'ui/basic', 'ui/overlays', 'platform/files'], (base, basic, overlays, files) => {
    const { h, t } = base;
    const FORM = 'https://github.com/marwiss/Dataspatium/issues/new';
    /** The form's own words for its choices, which a filled-in address must give to the letter. @type {Record<string, string>} */
    const KINDS = { fault: 'Fault / Fel', suggestion: 'Suggestion / Förslag', wish: 'Wish / Önskemål' };
    /** The longest address handed over: GitHub refuses one much longer. */
    const LONGEST = 7000;

    /** The browser's name and main version, and nothing more of what it says of itself. @param {string} [agent] */
    function browserOf(agent = navigator.userAgent) {
      const names = /** @type {Array<[string, RegExp]>} */ ([['Edge', /Edg(?:A|iOS)?\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+)[\d.]*.*Safari/]]);
      for (const [name, re] of names) { const m = re.exec(agent); if (m) return `${name} ${m[1]}`; }
      return '';
    }
    const versionLine = () => [D.version, browserOf()].filter(Boolean).join(', ');

    /**
     * The address of the form with its fields filled in. A description that would make it too long is left out (`whole` false), and the
     * person pastes it. @param {{kind: string, description: string, version: string}} said @returns {{url: string, whole: boolean}}
     */
    function linkOf(said) {
      const make = (/** @type {string} */ description) => FORM + '?' + Object.entries({ template: 'feedback.yml', kind: KINDS[said.kind] || KINDS.fault, version: said.version, description })
        .filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
      const url = make(said.description);
      return url.length <= LONGEST ? { url, whole: true } : { url: make(''), whole: false };
    }
    /** The same as text, to copy. @param {{kind: string, description: string, version: string}} said */
    const textOf = (said) => [KINDS[said.kind] || KINDS.fault, said.version, '', said.description].join('\n').trim();

    /** Opens an address in a tab of its own, which learns nothing of this one. @param {string} url */
    const browse = { to: (url) => { const a = h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }); document.body.appendChild(a); a.click(); a.remove(); } };

    /** The dialog. @returns {Promise<any>} */
    function open() {
      const said = { kind: 'fault', description: '', version: versionLine() };
      const shown = h('pre', { class: 'dm-help-code', tabindex: '0', 'aria-label': t('feedback.all'), 'data-feedback-all': '' });
      const wrong = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-feedback-error': '' });
      const told = h('p', { class: 'dm-help', role: 'status', 'data-feedback-told': '' });
      const people = h('p', { class: 'dm-help', role: 'status', 'data-feedback-personal': '' });
      let timer = 0;
      const draw = () => {
        shown.textContent = textOf(said); wrong.textContent = '';
        clearTimeout(timer);
        timer = window.setTimeout(async () => {
          const asked = said.description;
          const found = await D.ensure(['share'], () => D.require('data/personal-texts').personalTexts({ text: asked })).catch((err) => { D.log('feedback', 'not looked through for personal data', err); return []; });
          if (asked === said.description) people.textContent = found.length ? t('feedback.personal') + (/** @type {any} */ (found).guess ? ' ' + t('review.guess.text') : '') : '';
        }, 400);
      };
      const kind = basic.select(t('feedback.kind'), Object.keys(KINDS).map((k) => ({ value: k, label: t('feedback.kind.' + k) })), said.kind, (v) => { said.kind = v; draw(); }, { 'data-feedback-kind': '' });
      const field = (/** @type {'description'|'version'} */ key, /** @type {any} */ more) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('feedback.' + key), help: t('feedback.' + key + '.help'), ['data-feedback-' + key]: '', value: said[key] }, more)));
        el.addEventListener('input', () => { said[key] = String(el.value || '').trim(); draw(); });
        return el;
      };
      const description = field('description', { type: 'textarea', rows: '6' }); const version = field('version', {});
      /** Whether there is something to hand over. */
      const written = () => { if (said.description) return true; wrong.textContent = t('feedback.empty'); description.focus(); return false; };
      const copy = (/** @type {string} */ done) => files.copyText(textOf(said)).then(() => { told.textContent = done; }, () => { told.textContent = t('feedback.copy.failed'); });
      draw();
      return overlays.dialog.open({
        title: t('feedback.title'), size: 'md', help: 'testa#lämna-förslag',
        body: h('div', { class: 'dm-stack-sm' }, h('p', { text: t('feedback.public') }), kind, description, version, wrong, people,
          h('p', { class: 'dm-help', text: t('feedback.files') }), h('strong', { text: t('feedback.all') }), shown, told),
        actions: [
          { label: t('common.close'), value: undefined },
          { label: t('feedback.copy'), title: t('feedback.copy.tip'), attrs: { 'data-feedback-copy': '' }, check: () => { if (written()) copy(t('feedback.copied')); return false; } },
          { label: t('feedback.open'), title: t('feedback.open.tip'), variant: 'primary', attrs: { 'data-feedback-open': '' }, check: () => {
            if (!written()) return false;
            const link = linkOf(said); told.textContent = t('feedback.opened');
            if (!link.whole) copy(t('feedback.long'));
            browse.to(link.url); return false;
          } },
        ],
      }).then((v) => { clearTimeout(timer); return v; });
    }
    return { KINDS, LONGEST, browserOf, versionLine, linkOf, textOf, browse, open };
  });
})();
