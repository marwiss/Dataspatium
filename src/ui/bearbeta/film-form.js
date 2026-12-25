// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Spela in in Tidplan (P-693): the construction sequence in 3D as a film, or as pictures in a ZIP (viz/film). What was made is shown
 * with its name and size, and is saved on the computer only when the person presses Spara.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/film-form', ['ui/base', 'ui/basic', 'platform/files'], (base, basic, files) => {
    const { h, t, i18n, replace } = base;
    /**
     * @param {{span: () => [number, number]|null, frame: (day: number) => Promise<{image: any, text: string, name?: string}>, before: () => void, after: () => void, name: () => string, ride?: {rate: number, tip?: string, faster?: string, steps: (most: number) => {steps: number[], faster: number}}}} o
     *   frame: a day drawn in the view, with its picture and text; before, after: round the recording, to keep and give back the day shown;
     *   ride: a film of a ride at its own speed (viz/line-drive) instead of days: its pictures a second, and where they are taken when there are at most so many; tip, faster: the keys of its own words
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', as: 'film', by: '1', pace: '4', at: 0, of: 0, made: /** @type {any} */ (null), film: false, ready: false };
      const el = h('div', { class: 'dm-stack-xs', 'data-film': '' });
      let signal = { cancelled: false }; let url = ''; let bar = /** @type {any} */ (null); const said = h('span', { class: 'dm-small', 'data-film-at': '' });
      const drop = () => { if (url) URL.revokeObjectURL(url); url = ''; s.made = null; };
      const kit = () => D.ensure(['draw'], () => D.require('viz/film'));
      const ready = kit().then((film) => { if (s.gone) return; s.film = !!film.typeOf(); if (!s.film) s.as = 'pictures'; s.ready = true; render(); }).catch((err) => { s.error = String((err && err.message) || err); render(); });
      async function record() {
        const span = o.span();
        if (s.busy || (!span && !o.ride)) return null;
        drop(); s.busy = true; s.error = ''; s.at = 0; s.of = 0; signal = { cancelled: false }; render();
        const mine = signal;
        try {
          const film = await kit(); const steps = o.ride ? o.ride.steps(film.LIMITS.frames).steps : film.stepsOf(/** @type {any} */ (span)[0] - 1, /** @type {any} */ (span)[1] + 1, Number(s.by));
          o.before();
          try {
            const got = await film.make(steps, o.frame, { as: s.as, ms: 1000 / (o.ride ? o.ride.rate : Number(s.pace)), signal: mine, onStep: (n, of) => { s.at = n; s.of = of; if (bar) { const at = t('film.at', { n: i18n.formatNumber(n), of: i18n.formatNumber(of) }); bar.setAttribute('value', String((100 * n) / of)); bar.setAttribute('label', at); said.textContent = at; } } });
            if (got && !s.gone) { s.made = Object.assign(got, { name: files.safeName(o.name(), got.ext) }); if (got.ext !== 'zip') url = URL.createObjectURL(got.blob); }
          } finally { if (!s.gone) o.after(); }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; render();
        return s.made;
      }
      function save() { if (s.made) files.download(s.made.blob, s.made.name); }
      function render() {
        if (s.gone) return;
        bar = null;
        if (!s.ready && !s.error) { replace(el, h('dm-progress', { indeterminate: true, label: t('film.loading') })); return; }
        if (s.busy) {
          bar = h('dm-progress', { value: '0', label: t('film.at', { n: '0', of: '…' }) });
          said.textContent = '';
          replace(el, bar, h('div', { class: 'dm-row-wrap' }, said, basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', title: t('film.cancel.tip'), 'data-film-cancel': '', onClick: () => { signal.cancelled = true; } })), h('p', { class: 'dm-help dm-small', text: t('film.keep') }));
          return;
        }
        const pick = (key, values, label) => basic.select(t('film.' + key), values.map((v) => ({ value: v, label: label(v) })), /** @type {any} */ (s)[key], (v) => { /** @type {any} */ (s)[key] = v; drop(); render(); }, { inline: '', title: t('film.' + key + '.tip'), 'data-film-field': key });
        const m = s.made; const ride = o.ride && s.film ? o.ride.steps(D.require('viz/film').LIMITS.frames) : null;
        replace(el, ...[h('div', { class: 'dm-row-wrap' }, s.film ? pick('as', ['film', 'pictures'], (v) => t('film.as.' + v)) : h('span', { class: 'dm-small', 'data-film-none': '', text: t('film.none') }),
          o.ride ? null : pick('by', ['1', '7', '30'], (v) => t('film.by.' + v)), s.as === 'film' && !o.ride ? pick('pace', ['1', '2', '4', '10'], (v) => t('film.pace.n', { n: Number(v) })) : null,
          basic.button({ label: t(s.as === 'film' ? 'film.record' : 'film.take'), icon: 'play', size: 'sm', title: t(o.ride ? o.ride.tip || 'linedrive.film.record.tip' : 'film.record.tip'), 'data-film-record': '', onClick: () => { void record(); } })),
        ride && ride.faster > 1.01 && s.as === 'film' ? h('p', { class: 'dm-help dm-small', 'data-film-faster': '', text: t((o.ride && o.ride.faster) || 'linedrive.film.faster', { n: i18n.formatNumber(ride.faster, { maximumFractionDigits: 1 }) }) }) : null,
        m ? h('div', { class: 'dm-stack-xs', 'data-film-made': m.ext, 'data-size': String(m.blob.size) },
          h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-small', role: 'status', text: t('film.made', { name: m.name, size: i18n.formatBytes(m.blob.size), n: i18n.formatNumber(m.frames) }) }),
            basic.button({ label: t('film.save'), icon: 'save', size: 'sm', title: t('film.save.tip'), 'data-film-save': '', onClick: save })),
          url ? h('video', { class: 'dm-film', src: url, controls: '', 'aria-label': m.name }) : null) : null,
        h('p', { class: 'dm-error dm-small', role: 'alert', 'data-film-error': '', hidden: s.error ? null : true, text: s.error })].filter(Boolean));
      }
      render();
      return { el, state: s, ready, record, save, destroy: () => { s.gone = true; signal.cancelled = true; drop(); el.remove(); } };
    }
    return { create };
  });
})();
