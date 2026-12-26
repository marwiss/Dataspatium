// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The question before a picture goes to an AI or a program on the computer (P-2861, B-416): the picture itself, what it shows, of which
 * dataset, whom it goes to and how long the yes holds. data/picture-answers decides when it is asked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/picture-ask', ['ui/base', 'ui/overlays', 'ui/whole'], (base, overlays, whole) => {
    const { h, t, i18n } = base;
    /**
     * @param {{image: {mime_type: string, base64: string, width: number, height: number}, shows: string, photo: boolean, to: string, datasets: string[], lasts: boolean, signal?: AbortSignal}} what
     * @returns {Promise<boolean>}
     */
    async function ask(what) {
      const to = whole.seen(what.to || t('pictures.ask.program')); const names = whole.seen(what.datasets.join(', ')); const more = what.datasets.filter((x) => !what.shows.includes(x)).join(', ');
      const body = h('div', { class: 'dm-stack-sm', 'data-picture-ask': what.photo ? 'photo' : 'drawn' },
        h('p', { 'data-picture-to': '' }, h('strong', { text: t('pictures.ask.to', { to }) })),
        h('p', { class: 'dm-wrap-anywhere', 'data-picture-what': '', text: [whole.seen(what.shows), whole.seen(more)].filter(Boolean).join(' · ') }),
        h('img', { class: 'dm-picture-ask', src: `data:${what.image.mime_type};base64,${what.image.base64}`, alt: whole.seen(what.shows) }),
        h('p', { class: 'dm-help dm-small', text: t('pictures.ask.size', { width: i18n.formatNumber(what.image.width), height: i18n.formatNumber(what.image.height) }) }),
        h('p', { class: what.photo ? 'dm-warn dm-small' : 'dm-help dm-small', 'data-picture-lasts': '', text: t(what.photo ? 'pictures.ask.photo' : what.lasts ? 'pictures.ask.lasts' : 'pictures.ask.once', { names }) }));
      // The question goes away with the command: a cancel from the program, Stop, or the control turned off.
      const dialog = overlays.dialog.open({ title: t('pictures.ask.title'), careful: 'picture', size: 'md', body: (/** @type {(v: any) => void} */ done) => { if (what.signal) what.signal.addEventListener('abort', () => done(false), { once: true }); return body; }, actions: [{ label: t('common.cancel'), value: false }, { label: t('pictures.ask.ok'), variant: 'primary', value: true, primary: true }] });
      return (await dialog) === true;
    }
    return { ask };
  });
})();
