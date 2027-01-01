// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan sent to the national geodata platform (Lantmäteriet NGP) as a producer does (P-1050), after the platform's published interfaces
 * Geodatakatalog Uppladdning and Geodatakatalog Uppdatering, 1.2 and 1.3 (1.3 adds only an MD5 sum in the answer about a file and an optional
 * `collection` for a delivery, which no published document asks of a plan, so none is sent): the documents the plan refers to first, each of which gets the platform's
 * own identity, then the plan with those identities, as a delivery (`mottagning`) with one change, and last its status and the report of its validation.
 *
 * Only the verification environment is here. It is tried against a made-up server that answers as the interfaces say, never against the platform:
 * that takes a municipality with an agreement and a key (P-1051). The key is the person's own (api/secrets), and each host asks for consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/ngp-delivery', ['api/http', 'api/auth'], (http, auth) => {
    const t = (key, params) => D.t(key, params); const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const PATH = '/distribution/geodatakatalog'; const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    /** What a delivery ends as, and what may be sent anew. */
    const DONE = Object.freeze(['publicerad', 'valideringsfel', 'fel']);
    /** The verification environment, with the key's place and how it is used. */
    const TEST = Object.freeze({
      base: 'https://api-ver.lantmateriet.se',
      connector: Object.freeze({ id: 'lantmateriet-ngp-producent-ver', get name() { return t('ngpsend.name'); }, auth: Object.freeze({ type: 'oauth2_client_credentials', tokenUrl: 'https://apimanager-ver.lantmateriet.se/oauth2/token', clientAuth: 'body', get help() { return t('ngpsend.key.help'); }, signupUrl: 'https://www.lantmateriet.se/sv/nationella-geodataplattformen/producent/' }) }),
    });

    /** A file's name as a header can carry it. @param {string} name */
    const headerName = (name) => str(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 150) || 'dokument';
    /** The service's own words for what is wrong ({code, reason, errors}). */
    function faultOf(res, what) {
      let said = ''; try { const f = JSON.parse(res.text); said = [str(f.reason)].concat((Array.isArray(f.errors) ? f.errors : []).map(str)).filter(Boolean).join('. ').slice(0, 400); } catch (_e) { /* no such answer */ }
      return Object.assign(new Error(t('ngpsend.err.' + (res.status === 401 || res.status === 403 ? 'key' : 'answer'), { what: t('ngpsend.step.' + what), status: res.status, said: said || http.describeStatus(res.status) })), { status: res.status });
    }

    /**
     * The interfaces' calls. @param {{base: string, connector: any}} place @param {AbortSignal} [signal]
     */
    function client(place, signal) {
      const call = async (what, method, path, body, headers = {}) => {
        const url = place.base + PATH + path; const req = await auth.apply(place.connector, { url, method, headers: Object.assign({ Accept: 'application/json' }, headers), body }, { signal });
        const res = await http.request(Object.assign(req, { signal, rateKey: place.connector.id, perHost: true, sends: 'plan', retries: method === 'GET' ? 2 : 0, timeoutMs: 300000 }));
        // An uploaded object is answered with a way on to its report, which the browser follows by itself and which may not be there yet.
        if (!res.ok && !(what === 'object' && res.url && res.url !== url)) throw faultOf(res, what);
        return res;
      };
      const json = async (...a) => { const res = await call(.../** @type {[string, string, string]} */ (a)); if (res.status === 204 || !res.text) return null; try { return JSON.parse(res.text); } catch (_e) { throw new Error(t('ngpsend.err.json', { what: t('ngpsend.step.' + a[0]) })); } };
      const JSONS = { 'Content-Type': 'application/json' }; const id = (v, what) => { if (!UUID.test(str(v))) throw new Error(t('ngpsend.err.json', { what: t('ngpsend.step.' + what) })); return str(v); };
      const change = (reception, object) => `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}/forandringar/${encodeURIComponent(object)}`;
      return {
        /** A place for a document. @param {string} type @returns {Promise<string>} the platform's identity for it */
        resource: async (type) => id((await json('document', 'POST', '/uppladdning/v1/resurs', JSON.stringify({ informationstyp: type }), JSONS) || {}).referensidentitet, 'document'),
        /** @param {string} ref @param {{name: string, type?: string, bytes: any}} file */
        file: (ref, file) => call('document', 'POST', `/uppladdning/v1/resurs/${encodeURIComponent(ref)}/leverans`, file.bytes, { 'Leverans-Filnamn': headerName(file.name), 'Content-Type': str(file.type) || 'application/octet-stream' }),
        /** The document stays where it is, and the platform points there. @param {string} ref @param {string} href */
        pointer: (ref, href) => call('document', 'POST', `/uppladdning/v1/resurs/${encodeURIComponent(ref)}/eftersandning`, JSON.stringify({ href }), JSONS),
        /** @param {string} type @param {string} provider the municipality's code @returns {Promise<string>} */
        reception: async (type, provider) => id((await json('reception', 'POST', '/uppdatering/v1/mottagning', JSON.stringify({ leveransinfo: { informationstyp: type, provider } }), JSONS) || {}).id, 'reception'),
        /** @param {string} reception @param {string} object */
        announce: (reception, object) => call('reception', 'POST', `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}/forandringar`, JSON.stringify({ forandringar: [{ objektidentitet: object, typ: 'leverans' }] }), JSONS),
        /** @param {string} reception @param {string} object @param {string} media @param {string} text */
        object: (reception, object, media, text) => call('object', 'POST', change(reception, object) + '/leverans', text, { 'Content-Type': media }),
        /** @param {string} reception @returns {Promise<{type: string, time: string, said: string}>} */
        status: async (reception) => { const s = (await json('status', 'GET', `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}`) || {}).status || {}; return { type: str(s.typ), time: str(s.tidsstampel), said: str(s.felmeddelande) }; },
        /** The report of the validation, null while there is none. @param {string} reception @param {string} object @returns {Promise<any|null>} */
        report: (reception, object) => json('status', 'GET', change(reception, object) + '/leverans'),
      };
    }

    // ---- the plan's documents ---------------------------------------------------------------------------------------------
    /** The references of a plan's file to documents, in both exchange models: an object with a name and `externReferens` (Översiktsplan 2.0) or `referens` (Detaljplan 4.1). */
    function references(file) {
      const out = []; const walk = (v) => {
        if (Array.isArray(v)) { v.forEach(walk); return; } if (!v || typeof v !== 'object') return;
        const own = v.externReferens && !Array.isArray(v.externReferens) ? [v.externReferens] : Array.isArray(v.referens) && typeof v.namn === 'string' ? v.referens : [];
        for (const ref of own) if (ref && typeof ref === 'object') out.push({ ref, name: str(v.namn) || str(ref.avser) });
        for (const [k, x] of Object.entries(v)) if (k !== 'geometri' && k !== 'geometry' && k !== 'externReferens' && k !== 'referens') walk(x);
      };
      for (const f of (file && file.features) || []) walk(f.properties); return out;
    }
    const keyOf = (ref) => [str(ref.producentensIdentitet) || str(ref.identitet), str(ref.lank)].join('|');
    const web = (v) => { try { const u = new URL(str(v)); return u.protocol === 'https:' ? u.href : ''; } catch (_e) { return ''; } };
    /** The documents a plan's file refers to, each once. @param {any} file @returns {Array<{key: string, name: string, href: string}>} href: its https address, '' without one */
    function documentsOf(file) { const by = new Map(); for (const { ref, name } of references(file)) { const key = keyOf(ref); if (!by.has(key)) by.set(key, { key, name, href: web(ref.lank) }); } return Array.from(by.values()); }
    /** The plan's file with the platform's identities for its documents, the file given left as it is. @param {any} file @param {Record<string, string>} refs by the document's key */
    function withRefs(file, refs) { const out = JSON.parse(JSON.stringify(file)); for (const { ref } of references(out)) { const id = refs[keyOf(ref)]; if (id) ref.identitet = id; } return out; }
    /** What a plan's file is to the platform, or null. @param {any} file @returns {{type: string, media: string, object: string}|null} */
    function subject(file) {
      const f = ((file && file.features) || []).map((x) => x.properties || {}).find((p) => p['feature:typ'] === 'oversiktsplan' || p['feature:typ'] === 'detaljplan'); const object = f ? str(f.objektidentitet) : '';
      return f && UUID.test(object) && str(file['feature:mediatyp']) ? { type: f['feature:typ'], media: str(file['feature:mediatyp']), object } : null;
    }

    /**
     * @typedef {{object: string, reception: string, refs: Record<string, string>, status: string, time: string, sent: boolean}} Delivery what is kept of one, to be read or sent anew
     */
    /**
     * Send a plan. What was done is told as it is done (`keep`), so that what is stopped on the way goes on from there: a document that has its identity is not sent twice.
     * @param {{place: {base: string, connector: any}, file: any, provider: string, documents?: Array<{key: string, way: string, href?: string, file?: any}>, was?: Delivery|null, signal?: AbortSignal, onStep?: (key: string, params: any) => void, keep?: (d: Delivery) => Promise<any>|void}} o
     *   documents: `way` 'file' with the file, 'link' with its https address; one that is left out keeps the producer's identity
     * @returns {Promise<Delivery>}
     */
    async function send(o) {
      const what = subject(o.file); if (!what) throw new Error(t('ngpsend.err.subject')); const provider = str(o.provider); if (!/^\d{4}$/.test(provider)) throw new Error(t('ngpsend.err.provider'));
      const api = client(o.place, o.signal); const was = o.was && o.was.object === what.object ? o.was : null; const step = o.onStep || (() => {}); const keep = async () => { if (o.keep) await o.keep(Object.assign({}, d, { refs: Object.assign({}, d.refs) })); };
      // A delivery whose plan was refused takes the plan anew; any other needs one of its own.
      const d = { object: what.object, reception: was && was.status === 'valideringsfel' ? was.reception : '', refs: Object.assign({}, was ? was.refs : {}), status: '', time: '', sent: false };
      const list = (o.documents || []).filter((x) => !d.refs[x.key] && (x.way === 'file' ? x.file : x.way === 'link' && web(x.href))); let n = 0;
      for (const x of list) {
        step('document', { n: ++n, all: list.length }); const ref = await api.resource(what.type);
        if (x.way === 'file') await api.file(ref, { name: x.file.name, type: x.file.type, bytes: await x.file.arrayBuffer() }); else await api.pointer(ref, web(x.href));
        d.refs[x.key] = ref; await keep();
      }
      step('reception', {}); if (!d.reception) { const id = await api.reception(what.type, provider); await api.announce(id, what.object); d.reception = id; await keep(); }
      step('object', {}); await api.object(d.reception, what.object, what.media, JSON.stringify(withRefs(o.file, d.refs))); Object.assign(d, { sent: true, status: 'mottagen' }); await keep();
      return d;
    }
    /**
     * A delivery's status now, and its report when the validation is over. @param {{base: string, connector: any}} place @param {Delivery} d @param {AbortSignal} [signal]
     * @returns {Promise<{status: string, time: string, said: string, tests: number, found: Array<{id: string, label: string, status: string, message: string[]}>}>} found: the tests that did not go through
     */
    async function follow(place, d, signal) {
      const api = client(place, signal); const s = await api.status(d.reception); const over = ['validerad', 'publicerad', 'valideringsfel'].includes(s.type); const r = over ? await api.report(d.reception, d.object) : null;
      const cases = r && Array.isArray(r.testcase) ? r.testcase : []; const words = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(str).filter(Boolean);
      return { status: s.type, time: s.time, said: s.said, tests: cases.length || Number(r && r.tests) || 0, found: cases.filter((c) => c && !['OK', 'SKIPPED'].includes(str(c.status))).map((c) => ({ id: str(c.id), label: str(c.label), status: str(c.status), message: words(c.message) })) };
    }
    return { TEST, DONE, client, documentsOf, withRefs, subject, send, follow, headerName };
  });
})();
