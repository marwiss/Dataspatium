// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the HTTP source families share: a JSON request with the connector's authentication, rate limit and abort signal, and the
 * cell limit per fetch. PxWeb, Statistics Denmark, FHI and Socialstyrelsen build on these.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/common', ['api/http', 'api/auth', 'api/secrets'], (http, auth, secrets) => {
    /**
     * Sends a request with the connector's authentication, rate limit and signal; answers with the parsed JSON or throws an error
     * in the user's words.
     * @param {any} connector @param {any} req {url, method, headers, body?} @param {{signal?: AbortSignal, ask?: boolean, onRequest?: (request: {url: string, status: number, ms: number, rows: number}) => void}} options `ask: false`:
     *   a refresh by a flow at start, which asks for nothing; `onRequest`: told of the answered request, as api/runner tells of its own
     */
    async function jsonRequest(connector, req, options) {
      const send = async (r) => http.request(Object.assign(await auth.apply(connector, r, { ask: options.ask }), { rateKey: connector.id, rateLimit: connector.rateLimit, cors: connector.cors, perHost: !!connector.perHost, signal: options.signal, ask: options.ask }));
      let res = await send(req);
      // A service that gives its JSON only under another media type answers 406 to the one asked for (Lantmäteriet's NGP search):
      // ask once more for anything, and read the answer as JSON.
      if (res.status === 406 && req.headers && req.headers.Accept !== '*/*') res = await send(Object.assign({}, req, { headers: Object.assign({}, req.headers, { Accept: '*/*' }) }));
      if (!res.ok) throw http.httpError(res, connector.name);
      try {
        const data = JSON.parse(res.text);
        if (options.onRequest) options.onRequest({ url: secrets.mask(req.url, connector.id), status: res.status, ms: Math.round(res.ms || 0), rows: data && Array.isArray(data.features) ? data.features.length : 0 });
        return data;
      } catch (_e) { throw new Error(D.t('api.err.notjson', { name: connector.name })); }
    }
    /**
     * GET as JSON. `options.accept` names a JSON media type of the service's own (Lantmäteriet's application/vnd.lm.detaljplan.v4+json).
     * @param {any} connector @param {string} url @param {{signal?: AbortSignal, accept?: string, onRequest?: any}} [options]
     */
    function getJson(connector, url, options = {}) {
      return jsonRequest(connector, { url, method: 'GET', headers: { Accept: options.accept || 'application/json' } }, options);
    }
    /**
     * POST a JSON body. `options.contentType` is for services whose CORS preflight refuses application/json (PxWeb v1 takes the
     * same body as text/plain, which needs no preflight).
     * `options.accept` as for getJson (GeoJSON from a search).
     * @param {any} connector @param {string} url @param {any} body @param {{signal?: AbortSignal, contentType?: string, accept?: string, onRequest?: any}} [options]
     */
    function postJson(connector, url, body, options = {}) {
      return jsonRequest(connector, { url, method: 'POST', headers: { Accept: options.accept || 'application/json', 'Content-Type': options.contentType || 'application/json' }, body: JSON.stringify(body) }, options);
    }
    /** The cell limit per fetch: the connector's own, or the family's default. @param {any} connector @param {number} fallback */
    function maxCells(connector, fallback) { return (connector.family && connector.family.maxCells) || fallback; }
    return { getJson, postJson, maxCells };
  });
})();
