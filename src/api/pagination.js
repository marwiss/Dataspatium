// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pagination strategies: page number, offset/limit, next URL in the body, cursor in the body, a cursor id that names the next
 * batch's address (ArangoDB), RFC 8288 Link header and STAC/HAL-style link arrays. `start` prepares the first request, `next`
 * returns the following request or null when the last page has been read; `keep` names parameters that every page carries.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/pagination', ['api/parsers', 'api/http'], (parsers, http) => {
    function setParam(url, name, value) { const u = new URL(url); u.searchParams.set(name, String(value)); return u.toString(); }

    /**
     * What the size parameter of an offset page carries: the size, or with `sizeEnd` the end of the page (offset + size), as
     * Naturvårdsregistret's WFS reads `count` (startIndex=500&count=1000 gives features 500 to 999, count=500 gives none).
     */
    const sizeValue = (spec, state) => (spec.sizeEnd ? state.offset + state.size : state.size);
    /** The offset and page size as values for a request body (`in: "body"`). */
    const bodyPage = (spec, state) => Object.assign({ [spec.param]: state.offset }, spec.sizeParam && spec.size ? { [spec.sizeParam]: sizeValue(spec, state) } : {});
    /**
     * @param {any} spec @param {any} req the first request, changed in place
     * @param {(extra: Record<string, any>) => any} [rebuild] builds the request again with extra values: an offset in the body
     *   (`in: "body"`, as Trafikverket's skip and limit) cannot be set in the address
     */
    function start(spec, req, rebuild) {
      const state = { page: spec.start === undefined ? 1 : spec.start, offset: spec.start || 0, size: spec.size || 0, seen: new Set([req.url]), rebuild: rebuild || null, first: req.url };
      if (spec.type === 'offset' && spec.in === 'body') {
        if (!rebuild) throw new Error('pagination: an offset in the body needs rebuild');
        Object.assign(req, rebuild(bodyPage(spec, state)));
        return state;
      }
      if (spec.type === 'page') {
        req.url = setParam(req.url, spec.param, state.page);
        if (spec.sizeParam && spec.size) req.url = setParam(req.url, spec.sizeParam, spec.size);
      } else if (spec.type === 'offset') {
        req.url = setParam(req.url, spec.param, state.offset);
        if (spec.sizeParam && spec.size) req.url = setParam(req.url, spec.sizeParam, sizeValue(spec, state));
      }
      return state;
    }

    function upgrade(url, from) {
      // Some APIs (Socialstyrelsen) return http:// links although they are served over https.
      if (/^http:\/\//.test(url) && /^https:\/\//.test(from)) return 'https://' + url.slice('http://'.length);
      return url;
    }

    /**
     * @param {any} spec pagination spec
     * @param {any} state from start()
     * @param {{request: any, response: any, data: any, table: {rows: any[][]}}} last
     * @returns {any|null} next request (same shape as the last) or null
     */
    function next(spec, state, last) {
      const type = spec.type || 'none';
      // The records the page had, also those that the response leaves out (`omit`).
      const read = last.table && last.table.meta ? last.table.meta.read : undefined;
      const rows = read !== undefined ? read : last.table ? last.table.rows.length : 0;
      let url = null;
      if (type === 'none') return null;
      if (type === 'page') {
        const totalPages = spec.totalPagesPath ? Number(parsers.resolvePath(last.data, spec.totalPagesPath)) : NaN;
        if (rows === 0 || (state.size && rows < state.size) || (Number.isFinite(totalPages) && state.page >= totalPages)) return null;
        state.page++;
        url = setParam(last.request.url, spec.param, state.page);
      } else if (type === 'offset') {
        const total = spec.totalPath ? Number(parsers.resolvePath(last.data, spec.totalPath)) : NaN;
        state.offset += state.size || rows;
        if (rows === 0 || (state.size && rows < state.size) || (Number.isFinite(total) && state.offset >= total)) return null;
        if (spec.in === 'body') return state.rebuild(bodyPage(spec, state));
        url = setParam(last.request.url, spec.param, state.offset);
        if (spec.sizeEnd && spec.sizeParam && spec.size) url = setParam(url, spec.sizeParam, sizeValue(spec, state));
      } else if (type === 'next-url') {
        const v = parsers.resolvePath(last.data, spec.path);
        if (!v || typeof v !== 'string') return null;
        url = upgrade(new URL(v, last.request.url).toString(), last.request.url);
      } else if (type === 'cursor') {
        const v = parsers.resolvePath(last.data, spec.path);
        if (v === undefined || v === null || v === '' || rows === 0) return null;
        url = setParam(last.request.url, spec.param, v);
      } else if (type === 'cursor-id') {
        // While `more` says so, the batch after is at the first address plus the cursor's id, asked for with `method` and no body
        // (ArangoDB: POST /_api/cursor gives {result, hasMore, id}, PUT /_api/cursor/{id} the next batch). The address is the same
        // for every batch, so the pages seen are not looked at; `maxPages` ends a cursor that never runs out.
        const id = parsers.resolvePath(last.data, spec.path);
        if ((spec.more && !parsers.resolvePath(last.data, spec.more)) || id === undefined || id === null || id === '') return null;
        const u = new URL(state.first);
        u.pathname = u.pathname.replace(/\/+$/, '') + '/' + encodeURIComponent(String(id));
        u.search = '';
        return Object.assign({}, last.request, { url: u.toString(), method: spec.method || last.request.method, body: undefined });
      } else if (type === 'link-header') {
        const v = http.linkHeader(last.response && last.response.headers ? last.response.headers.get('Link') : null, spec.rel || 'next');
        if (!v) return null;
        url = upgrade(new URL(v, last.request.url).toString(), last.request.url);
      } else if (type === 'link-rel') {
        const links = parsers.resolvePath(last.data, spec.path);
        const link = Array.isArray(links) ? links.find((l) => l && l.rel === (spec.rel || 'next') && l.href) : null;
        if (!link) return null;
        url = upgrade(new URL(link.href, last.request.url).toString(), last.request.url);
      }
      if (url && Array.isArray(spec.keep)) url = kept(url, last.request.url, spec.keep);
      if (!url || state.seen.has(url)) return null;
      state.seen.add(url);
      return Object.assign({}, last.request, { url });
    }
    /**
     * The next page's address with the named parameters of the last page that it leaves out (`keep`: a version of a layer stays
     * the version on every page). @param {string} url @param {string} from @param {string[]} names
     */
    function kept(url, from, names) {
      try {
        const u = new URL(url); const before = new URL(from).searchParams;
        for (const name of names) if (before.has(name) && !u.searchParams.has(name)) u.searchParams.set(name, String(before.get(name)));
        return u.toString();
      } catch (_e) { return url; }
    }

    /** The smallest page that `shrink` asks for. */
    const SHRINK_MIN = 10;
    /** Whether a failed page may be asked for again, smaller (`shrink`: offset pages with the size in the address). */
    const canShrink = (spec, state) => !!(spec && spec.shrink && spec.type === 'offset' && spec.sizeParam && spec.in !== 'body' && state.size > SHRINK_MIN);
    /**
     * The same page again a quarter as large, at least SHRINK_MIN, or null when it cannot shrink. For a service that fails on a page
     * too heavy for it: an ArcGIS layer of large polygons answers 500 to a thousand features and gives a hundred (Skogsstyrelsen).
     * The following pages keep the smaller size.
     * @param {any} spec @param {any} state from start() @param {any} req the request that failed
     */
    function shrink(spec, state, req) {
      if (!canShrink(spec, state)) return null;
      state.size = Math.max(SHRINK_MIN, Math.ceil(state.size / 4));
      return Object.assign({}, req, { url: setParam(req.url, spec.sizeParam, sizeValue(spec, state)) });
    }

    return { start, next, setParam, canShrink, shrink };
  });
})();
