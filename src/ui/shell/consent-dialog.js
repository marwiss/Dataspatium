// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The question about reaching the internet, in plain words and in one form for every purpose (F692 a, P-2404): what the app wants to
 * do, which service it reaches and what is sent there, always in sight; the address, the size, the technical name and the purpose are
 * under Detaljer. A service is called by its name only when its host is one of NAMES, which is fixed here: what comes with the
 * request (a label, a source from a file or a catalogue) never names the service, and a host that is not known stands as it is. A
 * question asked per host always shows its hosts. What a kept answer covers is said beside the switch. The rules of the consent
 * (which requests ask, what an answer covers) are platform/consent's alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/consent-dialog', ['ui/base', 'ui/overlays', 'platform/consent'], (base, overlays, consent) => {
    const { h, t, i18n } = base;
    /** The services by the host, or by the end of it when it begins with a full stop. */
    const NAMES = {
      'cdn.jsdelivr.net': 'jsDelivr', 'files.pythonhosted.org': 'PyPI', 'pypi.org': 'PyPI', 'repo.r-wasm.org': 'webR', 'marwiss.github.io': 'GitHub Pages',
      'api.github.com': 'GitHub', 'raw.githubusercontent.com': 'GitHub', 'media.githubusercontent.com': 'GitHub', 'tile.openstreetmap.org': 'OpenStreetMap',
      '.boverket.se': 'Boverket', '.lantmateriet.se': 'Lantmäteriet', '.scb.se': 'SCB', '.smhi.se': 'SMHI', '.sgu.se': 'SGU', '.geonorge.no': 'Kartverket', '.kartverket.no': 'Kartverket',
      '.trafikverket.se': 'Trafikverket', '.naturvardsverket.se': 'Naturvårdsverket', '.maanmittauslaitos.fi': 'Lantmäteriverket (Maanmittauslaitos)',
      '.datafordeler.dk': 'Datafordeler', '.geodatenzentrum.de': 'BKG', '.hessen.de': 'Hessen', '.nrw.de': 'Nordrhein-Westfalen', '.niedersachsen.de': 'Niedersachsen', '.sachsen.de': 'Sachsen', '.geobasis-bb.de': 'Brandenburg', 'geodienste.hamburg.de': 'Hamburg', '.rlp.de': 'Rheinland-Pfalz', '.geoportal-th.de': 'Thüringen', '.sachsen-anhalt.de': 'Sachsen-Anhalt', '.geodaten-mv.de': 'Mecklenburg-Vorpommern', '.buildingsmart.org': 'buildingSMART', 'photon.komoot.io': 'Photon (komoot)',
    };
    const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

    /** What the service at a host is called: its name when the host is known, the program on this computer, or the host as it is. @param {string} host */
    function serviceOf(host) {
      const at = String(host || '').trim().toLowerCase();
      if (LOCAL.test(at)) return t('consent.service.local');
      const known = Object.keys(NAMES).find((k) => (k[0] === '.' ? at.endsWith(k) : at === k));
      return known ? NAMES[known] : String(host || '');
    }

    /**
     * The words of a question. Pure.
     * @param {string} purpose
     * @param {{host?: string, hosts?: string[], label?: string, size?: number|null, why?: string, perHost?: boolean, ai?: boolean, sends?: string, thing?: string}} info `ai`: for code that an AI has started; `why`: what
     *   the thing fetched is for; `sends`: another text than the purpose's for what is wanted and sent ('plan': a plan sent to a service);
     *   `thing`: what a component is when it is no part of the app ('model': an example model)
     * @returns {{lead: string, service: string, sends: string, scope: string, details: Array<{label: string, value: string}>}}
     */
    function words(purpose, info = {}) {
      const hosts = info.hosts && info.hosts.length ? info.hosts : info.host ? [info.host] : [];
      const pick = (/** @type {string} */ stem) => [info.ai ? 'ai' : '', info.sends, info.thing, info.perHost ? 'perhost' : ''].filter(Boolean).map((x) => `${stem}.${purpose}.${x}`).find((k) => i18n.has(k)) || `${stem}.${purpose}`;
      const size = info.size ? i18n.formatBytes(info.size) : '';
      const names = Array.from(new Set(hosts.map(serviceOf)));
      const lead = t(pick('consent.lead'), { size: size ? ' (' + size + ')' : '', why: info.why || t('consent.lead.why') });
      return {
        lead,
        service: info.perHost ? info.host || hosts.join(', ') : i18n.listOf(names, 6) || t('consent.service.none'),
        sends: t(pick('consent.sends')),
        scope: info.ai ? t('consent.ai.once', { host: info.host || '' }) : info.perHost ? t('consent.perhost', { host: info.host || hosts.join(', ') }) : t('consent.scope', { purpose: t('consent.purpose.' + purpose) }) + ' ' + t('consent.change.hint'),
        details: [
          { label: t('consent.detail.address'), value: hosts.join(', ') || info.host || '' },
          { label: t('consent.detail.thing'), value: info.label || '' },
          { label: t('consent.detail.size'), value: size },
          { label: t('consent.detail.purpose'), value: t('consent.purpose.' + purpose) + ': ' + t('consent.purpose.' + purpose + '.body') },
          { label: t('consent.detail.seen'), value: t('consent.detail.seen.body') },
        ].filter((x) => x.value),
      };
    }

    /**
     * Ask, and say in the log what was answered.
     * @param {{log: Function}} shell @param {string} purpose @param {any} [info] as platform/consent tells it
     * @returns {Promise<{allow: boolean, remember: boolean}>}
     */
    async function ask(shell, purpose, info = {}) {
      const w = words(purpose, info);
      // A server on this very computer is called that, with what a kept yes covers (P-2430); what is asked and kept is the same.
      const own = !(info.hosts && info.hosts.length) && consent.isOwn(info.host);
      const remember = /** @type {any} */ (h('dm-switch', { label: t('consent.remember') }));
      remember.checked = true;
      const facts = /** @type {any} */ (h('dm-kv', { 'data-consent-facts': '' }));
      facts.items = [{ label: t('consent.service'), value: w.service }, { label: t('consent.sends'), value: w.sends }];
      const more = /** @type {any} */ (h('dm-kv', null));
      more.items = w.details;
      const choice = await overlays.dialog.open({
        title: t(own ? 'consent.title.own' : 'consent.title'), careful: 'consent', help: 'faq#behöver-jag-internet',
        body: h('div', { class: 'dm-stack', 'data-consent-question': purpose },
          h('p', { 'data-consent-lead': '', text: w.lead }), facts,
          own ? h('p', { class: 'dm-help', 'data-consent-own': '', text: t(info.perHost ? 'consent.own.host' : 'consent.own') }) : null,
          h('dm-collapsible', { heading: t('consent.details'), closed: '', 'data-consent-details': '' }, more),
          info.ai ? null : remember, // nothing is kept of an AI's
          h('p', { class: 'dm-help', 'data-consent-perhost': info.perHost ? '' : null, 'data-consent-scope': '', text: w.scope })),
        actions: [{ label: t('consent.deny'), value: false }, { label: t('consent.allow'), variant: 'primary', value: true, primary: true }],
      });
      const allow = choice === true;
      shell.log(t(allow ? 'consent.logged.allow' : 'consent.logged.deny', { purpose: (info.ai ? t('consent.ai.code') : t('consent.purpose.' + purpose)) + (info.host ? ' (' + info.host + ')' : '') }), allow ? 'info' : 'warn');
      return { allow, remember: choice === undefined || info.ai ? false : !!remember.checked };
    }

    return { words, ask, serviceOf, PURPOSES: consent.PURPOSES };
  });
})();
