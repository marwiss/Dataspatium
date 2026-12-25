// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card in Inhämta for a file that a link to the app names (P-2735; io/link-import): the host, the file's name, its size and licence as
 * far as they are known, and the address. Nothing is fetched when the card is shown: the person asks the host for the size and the licence,
 * or fetches the file, and the consent for the host is asked then. The file goes on in the import's ordinary steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/link-card', ['ui/base', 'ui/basic', 'io/link-import'], (base, basic, links) => {
    const { h, t, i18n } = base;
    /**
     * @param {{address: string, fetch?: Function, onFile: (url: string, file: File, license: {name: string, url: string}|null) => void, onClose: () => void}} o
     * @returns {{el: HTMLElement, stop: () => void}}
     */
    function create(o) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-link-card': '' });
      /** @type {any} */ let link = null; let error = ''; let busy = ''; let got = 0; let asked = false; /** @type {AbortController|null} */ let under = null;
      try { link = links.target(o.address); } catch (err) { error = /** @type {any} */ (err).message; }
      async function run(/** @type {string} */ what) {
        if (busy) return;
        busy = what; error = ''; got = 0; under = new AbortController(); const mine = under; draw();
        const options = { fetch: o.fetch, view: el, signal: mine.signal, onProgress: (/** @type {number} */ n) => { got = n; const line = el.querySelector('[data-link-got]'); if (line) line.textContent = told(); } };
        try {
          if (what === 'ask') { Object.assign(link, await links.ask(link, options)); asked = true; } else {
            const file = await links.get(link, options); if (mine.signal.aborted) return;
            busy = ''; o.onFile(link.url, file, link.license); return;
          }
        } catch (err) { if (mine.signal.aborted) return; error = String((err && /** @type {any} */ (err).message) || err); }
        busy = ''; draw();
      }
      const told = () => t('link.got', { size: i18n.formatBytes(got) });
      const unknown = (/** @type {string} */ key) => t(asked ? key + '.none' : key + '.unasked');
      function draw() {
        const fact = (/** @type {string} */ id, /** @type {any} */ value) => [h('dt', { text: t('link.' + id) }), h('dd', { 'data-link-fact': id }, value)];
        base.replace(el,
          h('h2', { text: t('link.title') }), h('p', { class: 'dm-help', text: t(link ? 'link.lead' : 'link.refused') }),
          link ? h('dl', { class: 'dm-graph-card-facts' }, ...fact('host', link.host), ...fact('name', link.name), ...fact('size', link.size ? i18n.formatBytes(link.size) : unknown('link.size')),
            ...fact('license', !link.license ? unknown('link.license') : link.license.url ? h('a', { href: link.license.url, target: '_blank', rel: 'noopener noreferrer', text: link.license.name }) : link.license.name), ...fact('address', link.url)) : null,
          error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null,
          busy === 'get' ? h('p', { class: 'dm-help', 'data-link-got': '', text: told() }) : null,
          h('div', { class: 'dm-row-wrap' },
            link ? basic.button({ label: t('link.fetch'), icon: 'download', variant: 'primary', title: t('link.fetch.tip', { host: link.host }), loading: busy === 'get', disabled: !!busy, 'data-link-fetch': '', onClick: () => run('get') }) : null,
            link && !asked && !(link.size && link.license) ? basic.button({ label: t('link.ask'), icon: 'info', title: t('link.ask.tip', { host: link.host }), loading: busy === 'ask', disabled: !!busy, 'data-link-ask': '', onClick: () => run('ask') }) : null,
            basic.button({ label: t(link ? 'common.cancel' : 'common.close'), title: t('link.close.tip'), 'data-link-close': '', onClick: () => { stop(); o.onClose(); } })));
      }
      /** Break off what is on its way; the card can begin again. */
      function stop() { if (under) under.abort(); if (busy) { busy = ''; draw(); } }
      draw();
      return { el, stop };
    }
    return { create };
  });
})();
