// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The content policy of the HTML pages the app makes for others (P-1098), as a meta tag, so that it follows the file and holds from
 * file:// as from a server. A page may use what it holds: pictures as data, styles, and the scripts that the app itself wrote into it,
 * told by a number used once per page. A script that got in with the data does not run, and nothing is fetched except from the hosts
 * that the page's own maps name. The mark `script` writes is random for each start of the app, so no data can hold it beforehand.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/page-policy', [], () => {
    const number = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    const MARK = 'dm-' + number();
    const HOST = /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i;

    /** The host of an address or of an address template ({s} as the pages read it), as a policy names it, or null. @param {string} address */
    function hostOf(address) {
      try { const o = new URL(String(address).replace(/\{s\}/g, 'a')).origin; return HOST.test(o) ? o : null; } catch (_e) { return null; }
    }
    /** One of the app's own scripts for a page. @param {string} code @param {string[]} [addresses] what it fetches from: addresses, templates or host names */
    function script(code, addresses = []) {
      const hosts = Array.from(new Set(addresses.map((a) => hostOf(/^https?:/i.test(a) ? a : 'https://' + a)).filter(Boolean)));
      return `<script nonce="${MARK}"${hosts.length ? ` data-hosts="${hosts.join(' ')}"` : ''}>${code.replace(/<\/script/gi, '<\\/script')}</script>`;
    }
    /** @param {{nonce?: string, hosts?: string[]}} [o] @returns {string} the policy */
    function policy(o = {}) {
      const hosts = o.hosts && o.hosts.length ? ' ' + o.hosts.join(' ') : '';
      return `default-src 'none'; img-src data: blob:${hosts}; style-src 'unsafe-inline'; font-src data:; `
        + (o.nonce ? `script-src 'nonce-${o.nonce}'; worker-src blob:; connect-src data: blob:${hosts}; ` : '') + "base-uri 'none'; form-action 'none'";
    }
    /** The meta tag, to stand first in the head after the character set. @param {{nonce?: string, hosts?: string[]}} [o] */
    const meta = (o) => `<meta http-equiv="Content-Security-Policy" content="${policy(o)}">`;
    /** A finished page given its policy: a number of its own for the app's scripts, and the hosts they name. @param {string} html @returns {string} */
    function seal(html) {
      const own = new RegExp(`<script nonce="${MARK}"(?: data-hosts="([^"]*)")?`, 'g'); const hosts = new Set(); let scripts = 0;
      for (const [, list] of html.matchAll(own)) { scripts++; for (const x of (list || '').split(' ')) if (HOST.test(x)) hosts.add(x); }
      const nonce = scripts ? number() : '';
      const page = scripts ? html.replace(own, () => `<script nonce="${nonce}"`) : html;
      const tag = meta({ nonce, hosts: Array.from(hosts) });
      if (!page.includes('<meta charset="utf-8">')) throw new Error('page without a character set');
      return page.replace('<meta charset="utf-8">', (m) => m + tag);
    }
    return { script, policy, meta, seal, hostOf };
  });
})();
