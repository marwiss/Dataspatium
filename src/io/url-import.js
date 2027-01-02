// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Import from a web address: the response becomes a File named after the URL for the ordinary import
 * wizard, or, when it is a Dataspatium configuration (API connector, chart, dashboard, document template,
 * notebook, flow, recognised by its `format` field), it is added directly, as one dropped in Inhämta is. The server must allow CORS; GitHub raw
 * files and Gists do, as do most open data portals. A file's page on github.com is fetched from its raw address, and
 * `githubOf` tells the repository, branch and path of a GitHub address, which a model remembers (`source.github`) so that a
 * proposal goes back to the same file (ui/share/github-propose). Nothing is fetched without the user's action.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/url-import', [], () => {
    const FORMAT_MODULES = {
      'dataspatium-api/1': { module: 'api/connectors', kind: 'api' },
      'dataspatium-viz/1': { module: 'viz/charts', kind: 'chart' },
      'dataspatium-dash/1': { module: 'viz/dashboards', kind: 'dashboard', group: 'draw' },
      'dataspatium-doc/1': { module: 'docgen/documents', kind: 'document' },
      'dataspatium-notebook/1': { module: 'analysis/notebooks', kind: 'notebook', group: 'notebooks' },
      jupyter: { module: 'analysis/ipynb', kind: 'notebook', group: 'notebooks' },
      'dataspatium-flow/1': { module: 'data/flows', kind: 'flow', group: 'flows' },
    };

    /** A file name from the URL path, with an extension from the content type when the path has none. */
    function fileName(url, contentType) {
      try {
        const u = new URL(url);
        const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
        if (last && /\.[A-Za-z0-9]+$/.test(last)) return last;
        const ct = String(contentType || '').toLowerCase();
        // A content type that says the format gives the extension; otherwise the name stays without one, and the contents decide
        // (io/import recognise, decisions F83 a and F119 a).
        const ext = /json/.test(ct) ? 'json' : /csv/.test(ct) ? 'csv' : /xml/.test(ct) ? 'xml' : /zip/.test(ct) ? 'zip' : /excel|spreadsheet/.test(ct) ? 'xlsx' : /geopackage|sqlite/.test(ct) ? 'gpkg' : '';
        const base = last || D.t('url.file.name');
        return ext ? `${base}.${ext}` : base;
      } catch (_err) { return D.t('url.file.name'); }
    }

    /** A path of an address split in parts, each decoded; null when one cannot be. @param {string} p */
    function parts(p) {
      try { return p.split('/').filter(Boolean).map(decodeURIComponent); } catch (_err) { return null; }
    }

    /**
     * The repository, branch and path of a file's GitHub address: raw.githubusercontent.com/<owner>/<repo>/<ref>/<path> (also
     * with refs/heads/<branch>) or github.com/<owner>/<repo>/blob|raw/<ref>/<path>. A ref of 40 hexadecimal digits is a commit,
     * not a branch (`branch` null, `commit` set). Null for any other address.
     * @param {string} url
     * @returns {{repo: string, branch: string|null, commit: string|null, path: string}|null}
     */
    function githubOf(url) {
      let u;
      try { u = new URL(String(url || '').trim()); } catch (_err) { return null; }
      if (u.protocol !== 'https:') return null;
      const host = u.hostname.toLowerCase();
      let seg = parts(u.pathname);
      if (!seg) return null;
      if (host === 'github.com' || host === 'www.github.com') {
        if (seg.length < 5 || (seg[2] !== 'blob' && seg[2] !== 'raw')) return null;
        seg = [seg[0], seg[1]].concat(seg.slice(3));
      } else if (host !== 'raw.githubusercontent.com') return null;
      if (seg.length < 4) return null;
      let ref = seg[2];
      let rest = seg.slice(3);
      if (ref === 'refs' && rest[0] === 'heads' && rest.length >= 3) { ref = rest[1]; rest = rest.slice(2); }
      if (!/^[A-Za-z0-9-]+$/.test(seg[0]) || !/^[A-Za-z0-9._-]+$/.test(seg[1]) || !rest.length) return null;
      const commit = /^[0-9a-f]{40}$/i.test(ref) ? ref.toLowerCase() : null;
      return { repo: `${seg[0]}/${seg[1]}`, branch: commit ? null : ref, commit, path: rest.join('/') };
    }

    /** The address to fetch: a file's page on github.com becomes its raw address, which allows CORS. @param {string} url */
    function rawUrl(url) {
      const g = githubOf(url);
      if (!g || /^https:\/\/raw\.githubusercontent\.com\//i.test(String(url).trim())) return String(url).trim();
      const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
      return `https://raw.githubusercontent.com/${g.repo}/${encodeURIComponent(g.commit || /** @type {string} */ (g.branch))}/${enc(g.path)}`;
    }

    /**
     * What a dataset fetched from `url` remembers of it: the address, and for a GitHub file the repository, branch, path and
     * the file's git blob hash (`blob`), the base a later proposal merges against.
     * @param {string} url @param {Uint8Array} bytes
     * @returns {Promise<{url: string, github?: any}>}
     */
    async function sourceOf(url, bytes) {
      const clean = String(url || '').trim();
      const g = githubOf(clean);
      if (!g) return { url: clean };
      const blob = await D.require('platform/storage/github').blobSha(bytes);
      return { url: clean, github: { repo: g.repo, branch: g.branch, commit: g.commit, path: g.path, blob, at: new Date().toISOString() } };
    }

    /**
     * Fetch a URL (CORS) and return it as a File. With `perHost` (an address from content: a catalogue post, an ATOM feed)
     * consent is asked for its host (F102 a, F103 a). An answer the browser may not read goes through the bridge when the person
     * has chosen that under Internetåtkomst and a bridge that can fetch is connected (api/bridge); otherwise the error has
     * `kind: 'network'` and the host, so that a view can name the bridge.
     * @param {string} url @param {{perHost?: boolean}} [options]
     */
    async function fetchFile(url, options = {}) {
      const clean = rawUrl(url);
      if (!/^https?:\/\//i.test(clean) && !/^dataspatium-asset:\/\//.test(clean)) throw new Error(D.t('url.err.scheme'));
      D.require('platform/person-addresses').guard(clean);
      const consent = D.require('platform/consent');
      const host = consent.hostOf(clean);
      if (/^https?:\/\//i.test(clean)) await consent.require('url', { host, perHost: !!options.perHost });
      let res;
      try { res = await fetch(clean, { mode: 'cors' }); } catch (err) {
        const bridge = D.require('api/bridge');
        const relay = /^https:/i.test(clean) && await bridge.canRelay().catch(() => false);
        if (!relay) throw Object.assign(new Error(D.t('url.err.fetch', { message: (err && err.message) || err })), { kind: 'network', host });
        try { res = await bridge.relay(clean); } catch (e2) { throw new Error(D.t('api.err.bridge', { host, message: (e2 && e2.message) || String(e2) })); }
      }
      if (!res.ok) throw new Error(D.t('url.err.status', { status: `${res.status}${res.statusText ? ' ' + res.statusText : ''}` }));
      const type = res.headers.get('content-type') || '';
      const blob = await res.blob();
      return new File([blob], fileName(clean, type), { type: type.split(';')[0].trim() });
    }

    /** The Dataspatium format id of a JSON text, or null for ordinary data. */
    function configFormat(text) {
      try { const obj = JSON.parse(String(text).replace(/^﻿/, '')); return !obj ? null : typeof obj.format === 'string' && FORMAT_MODULES[obj.format] ? obj.format : typeof obj.nbformat === 'number' && (obj.cells || obj.worksheets) ? 'jupyter' : null; } catch (_err) { return null; }
    }

    /** The text of a file that is one of the app's own configurations, or '' (its beginning tells, so that large data is not read). @param {File} file */
    async function configText(file) {
      // A Jupyter notebook says what it is at its end; one that is broken is refused as a notebook, not read as text.
      if (/\.ipynb$/i.test(file.name)) return file.text();
      if (/\.\w+$/.test(file.name) && !/\.json$/i.test(file.name)) return '';
      if (!/"format"\s*:\s*"dataspatium-/.test(await file.slice(0, 65536).text()) && !/"nbformat"\s*:/.test(await file.slice(Math.max(0, file.size - 65536)).text())) return '';
      const text = await file.text();
      return configFormat(text) ? text : '';
    }

    /** Add a configuration file through its module. @param {string} text @param {string} [name] the file's name */
    async function importConfig(text, name = '') {
      const format = configFormat(text) || (/\.ipynb$/i.test(name) ? 'jupyter' : null);
      if (!format) throw new Error(D.t('url.err.notconfig'));
      const entry = FORMAT_MODULES[format];
      // A dashboard, a notebook or a flow is read by a module of a group (D.ensure(['draw']), D.ensure(['notebooks']) or D.ensure(['flows']), src/boot.js).
      const record = await D.ensure(entry.group ? [entry.group] : [], () => (format === 'jupyter' ? D.require(entry.module).importJson(text, name) : D.require(entry.module).importJson(text)));
      return { format, kind: entry.kind, record };
    }

    return { fetchFile, configFormat, configText, importConfig, fileName, githubOf, rawUrl, sourceOf, FORMAT_MODULES };
  });
})();
