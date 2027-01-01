// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A file named by a link to the app, `#/inhamta?hamta=<https address>` (P-2735): what the address says of it, what its host says when
 * asked, and the fetch. Whoever wrote the link chose the host, so nothing here is called before the person has pressed a button, and
 * consent is asked for that host (`perHost`), as for all that content chooses. Only https, without a user name or password in the address;
 * no cookies and no referrer are sent, a redirect is not followed (the browser does not say where it leads until it has been there), and a
 * file over MAX_BYTES is broken off. An address is a claim and not a promise: the file is then read as any file is, and looked at before it
 * is imported.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/link-import', ['io/url-import', 'platform/consent', 'presets'], (urlImport, consent, presets) => {
    const t = (/** @type {string} */ key, /** @type {any} */ params) => D.t(key, params);
    const MAX_BYTES = 500 * 1024 * 1024; const MAX_ADDRESS = 4000; const MAX_LICENSE = 200 * 1024;
    /** Where a repository keeps its licence. */
    const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'];
    /** Control and direction characters could make a name look like another one. @param {string} s */
    const plain = (s) => String(s).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 200);

    /**
     * The address of a link's query, as written: encoded (encodeURIComponent), or as it is, and then all that follows.
     * @param {string} query what stands after `?`
     */
    function addressIn(query) {
      const m = /(?:^|&)hamta=([^]*)$/.exec(String(query || '')); if (!m) return '';
      if (/^https?:\/\//i.test(m[1])) return m[1];
      const v = m[1].split('&')[0]; try { return decodeURIComponent(v); } catch (_err) { return v; }
    }

    /**
     * What an address says by itself; nothing is asked of the net. Throws with the reason when the app does not fetch from it.
     * @param {string} address
     * @returns {{url: string, host: string, name: string, repo: string, size: number|null, license: {name: string, url: string}|null}}
     */
    function target(address) {
      const text = String(address || '').trim();
      if (text.length > MAX_ADDRESS) throw new Error(t('link.err.long'));
      let u; try { u = new URL(text); } catch (_err) { throw new Error(t('link.err.address')); }
      if (u.protocol !== 'https:') throw new Error(t('link.err.https'));
      if (u.username || u.password) throw new Error(t('link.err.login'));
      u.hash = '';
      const github = urlImport.githubOf(u.href); const url = urlImport.rawUrl(u.href);
      const known = (presets.sampleModels || []).find((/** @type {any} */ p) => p.remote && p.remote.url === url); const s = known && known.source;
      return { url, host: consent.hostOf(url), name: plain(urlImport.fileName(url, '')) || t('url.file.name'), repo: github ? github.repo : '', size: known && known.size ? known.size : null, license: s && s.license ? { name: s.license, url: s.licenseUrl || '' } : null };
    }

    /**
     * One request to the link's host, after its consent. @param {string} url @param {any} options `fetch` (tests), `view` where a yes for once
     * holds, `signal`, `silence` (tests: how long nothing may come, platform/downloads) @param {string} [method] @param {string} [name] what is fetched, for an error
     */
    async function request(url, options, method = 'GET', name = consent.hostOf(url)) {
      const host = consent.hostOf(url);
      await consent.require('url', { host, perHost: true, openView: options.view });
      let res; const own = new AbortController(); const stop = () => own.abort();
      if (options.signal) { if (options.signal.aborted) stop(); else options.signal.addEventListener('abort', stop, { once: true }); }
      try { res = await D.downloads.heard((options.fetch || fetch)(url, { method, mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'manual', signal: own.signal }), { name, stop, silence: options.silence, alone: true }); } catch (err) {
        if (err && /** @type {any} */ (err).silent) throw err;
        if (err && /** @type {any} */ (err).name === 'AbortError') throw err;
        D.log('link-import', host, err); throw Object.assign(new Error(t('link.err.cors', { host })), { kind: 'network', host });
      }
      if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) throw new Error(t('link.err.redirect', { host }));
      return res;
    }
    /** The number of bytes a response says that it has, or null. @param {Response} res */
    const lengthOf = (res) => { const n = Number(res.headers.get('content-length')); return Number.isFinite(n) && n > 0 ? n : null; };
    const tooLarge = () => new Error(t('link.err.size', { max: D.require('ui/i18n').formatBytes(MAX_BYTES) }));
    /** The body, broken off past `max`. @param {Response} res @param {number} max @param {((n: number) => void)|null} [onBytes] @param {{name?: string, silence?: number}} [spec] @returns {Promise<Blob>} */
    async function bodyOf(res, max, onBytes, spec = {}) {
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      if (!reader) { const b = await res.blob(); if (b.size > max) throw tooLarge(); return b; }
      const parts = []; let n = 0;
      for (;;) {
        const { done, value } = await D.downloads.heard(reader.read(), { name: spec.name || t('url.file.name'), silence: spec.silence, alone: true, stop: () => { reader.cancel().catch(() => {}); } }); if (done) return new Blob(parts);
        n += value.byteLength; if (n > max) { reader.cancel().catch(() => {}); throw tooLarge(); }
        parts.push(value); if (onBytes) onBytes(n);
      }
    }

    /**
     * Ask the host for the size, and a GitHub repository for its licence, without the file. A host that does not answer the question about
     * the size leaves it unknown; one that refuses the browser is an error, as the fetch would be.
     * @param {ReturnType<typeof target>} link @param {any} [options]
     * @returns {Promise<{size: number|null, license: {name: string, url: string}|null}>}
     */
    async function ask(link, options = {}) {
      const res = await request(link.url, options, 'HEAD');
      if (res.status === 404 || res.status === 410) throw new Error(t('url.err.status', { status: String(res.status) }));
      const size = (res.ok && lengthOf(res)) || link.size;
      let license = link.license; const at = license || !link.repo ? null : /^(https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(?:refs\/heads\/)?[^/]+)\//.exec(link.url);
      for (const file of at ? LICENSE_FILES : []) {
        const url = `${/** @type {any} */ (at)[1]}/${file}`; const r = await request(url, options).catch((err) => { if (err && err.name === 'AbortError') throw err; return null; });
        if (!r || !r.ok) continue;
        const said = (await (await bodyOf(r, MAX_LICENSE)).text()).split(/\r?\n/).map((l) => plain(l.replace(/^[#\s*=-]+/, ''))).find(Boolean);
        if (said) license = { name: said.slice(0, 120), url }; break;
      }
      return { size, license };
    }

    /**
     * Fetch the file. An answer with an error has its `status` on the error.
     * @param {ReturnType<typeof target>} link @param {any} [options] `onProgress(bytes, total)`; `until(response)` true once the headers are enough
     * @returns {Promise<any>} the File, or null when `until` was content with the headers
     */
    async function get(link, options = {}) {
      if (link.size && link.size > MAX_BYTES) throw tooLarge();
      const res = await request(link.url, options, 'GET', link.name);
      if (!res.ok) throw Object.assign(new Error(t('url.err.status', { status: `${res.status}${res.statusText ? ' ' + res.statusText : ''}` })), { status: res.status });
      if (options.until && options.until(res)) { if (res.body) res.body.cancel().catch(() => {}); return null; }
      const type = (res.headers.get('content-type') || '').split(';')[0].trim(); const total = lengthOf(res);
      const name = plain(urlImport.fileName(link.url, type)) || link.name;
      if (/^text\/html$/i.test(type) && !/\.html?$/i.test(name)) throw new Error(t('link.err.page', { host: link.host }));
      if (total && total > MAX_BYTES) { if (res.body) res.body.cancel().catch(() => {}); throw tooLarge(); }
      const blob = await bodyOf(res, MAX_BYTES, options.onProgress && ((n) => options.onProgress(n, total)), { name: link.name, silence: options.silence });
      return new File([blob], name, { type });
    }
    return { MAX_BYTES, addressIn, target, ask, get };
  });
})();
