// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan sent to the national geodata platform (Lantmäteriet NGP) as a producer does (P-1050), after the platform's published interfaces
 * Geodatakatalog Uppladdning and Geodatakatalog Uppdatering, 1.2 and 1.3 (1.3 adds only an MD5 sum in the answer about a file and an optional
 * `collection` for a delivery, which no published document asks of a plan, so none is sent): the documents the plan refers to first, each of which gets the platform's
 * own identity, then the plan with those identities, as a delivery (`mottagning`) with one change, and last its status and the report of its validation.
 *
 * What breaks off on the way never makes two deliveries of one (P-3369): before anything is sent anew the platform is asked what became of the
 * last one, and when no answer came to the plan itself its status tells whether it arrived. An access token that has run out is fetched once more.
 *
 * It is tried against a made-up server that answers as the interfaces say, never against the platform: that takes a municipality with an
 * agreement and a key (P-1051). The interface offers the verification environment only; PROD is the same way in to the real one, for the day it
 * is opened. The key is the person's own (api/secrets), and each host asks for consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/ngp-delivery', ['api/http', 'api/auth'], (http, auth) => {
    const t = (key, params) => D.t(key, params); const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const PATH = '/distribution/geodatakatalog'; const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    /** What a delivery ends as, and what may be sent anew. */
    const DONE = Object.freeze(['publicerad', 'valideringsfel', 'fel']);
    /** An environment of the platform, with the key's place and how it is used: the keys of one do not open the other. @param {string} suffix @param {string} id @param {string} name the key of its name */
    const placeOf = (suffix, id, name) => Object.freeze({
      base: `https://api${suffix}.lantmateriet.se`,
      connector: Object.freeze({ id, get name() { return t(name); }, auth: Object.freeze({ type: 'oauth2_client_credentials', tokenUrl: `https://apimanager${suffix}.lantmateriet.se/oauth2/token`, clientAuth: 'body', get help() { return t('ngpsend.key.help'); }, signupUrl: 'https://www.lantmateriet.se/sv/nationella-geodataplattformen/producent/' }) }),
    });
    const TEST = placeOf('-ver', 'lantmateriet-ngp-producent-ver', 'ngpsend.name'); const PROD = placeOf('', 'lantmateriet-ngp-producent', 'ngpsend.name.prod');

    /** A file's name as a header can carry it, with its extension however long it is. @param {string} name */
    const headerName = (name) => { const s = str(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._ -]/g, '_'); const end = (/\.[A-Za-z0-9]{1,8}$/.exec(s) || [''])[0]; return (s.slice(0, s.length - end.length).slice(0, 150 - end.length) + end) || 'dokument'; };
    /** What a file is when the computer does not say: the platform gives it to those who fetch it as it was told. */
    const MEDIA = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', odt: 'application/vnd.oasis.opendocument.text', tif: 'image/tiff', tiff: 'image/tiff', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
    const mediaOf = (file) => str(file.type) || MEDIA[str(file.name).split('.').pop().toLowerCase()] || 'application/octet-stream';
    /** The fault of each answer that has a remedy of its own. */
    const FAULTS = { 401: 'key', 403: 'right', 404: 'gone', 413: 'size', 415: 'media', 429: 'busy' };
    /**
     * The service's own words for what is wrong: the interfaces' {code, reason, errors}, or the gateway's before them ({code, message,
     * description}, also within `fault`); nothing of a page or anything else. No key or token that it repeats is passed on.
     */
    function wordsOf(text, place) {
      try { const all = JSON.parse(text); const f = (all && all.fault) || all || {}; return auth.mask(place.connector, [str(f.reason) || str(f.message), str(f.description) || str(f.error_description)].concat((Array.isArray(f.errors) ? f.errors : []).map(str)).filter((x, i, l) => x && l.indexOf(x) === i).join('. ')).slice(0, 400); } catch (_e) { return ''; }
    }
    function faultOf(res, what, place) {
      const own = FAULTS[res.status] || (res.status >= 500 ? 'down' : ''); const said = wordsOf(res.text, place);
      return Object.assign(new Error(t('ngpsend.err.' + (own || 'answer'), { what: t('ngpsend.step.' + what), status: res.status, said: said || (own ? '' : http.describeStatus(res.status)) }).trim()), { status: res.status, passing: res.status === 429 || res.status >= 500 });
    }
    const unread = (what) => new Error(t('ngpsend.err.json', { what: t('ngpsend.step.' + what) }));
    const hostOf = (url) => { try { return new URL(url).host; } catch (_e) { return str(url); } };
    /** A request that never got its answer, in words that help: what stopped it, and which addresses must be open. Stop and a no to the network are left as they are. */
    function lostOf(err, what, place) {
      if (!err || err.name !== 'ApiError' || err.kind === 'aborted') return err; const step = t('ngpsend.step.' + what);
      if (err.kind === 'http') return Object.assign(new Error(t(err.status === 400 || err.status === 401 ? 'ngpsend.err.login' : err.status === 429 ? 'ngpsend.err.busy' : err.status >= 500 ? 'ngpsend.err.down' : 'ngpsend.err.answer', { what: step, status: err.status, said: wordsOf(str(err.detail), place) }).trim()), { status: err.status, passing: err.status === 429 || err.status >= 500, login: true });
      if (err.kind === 'auth') return err.code === 'key' ? err : Object.assign(unread(what), { login: true }); if (err.code === 'bridge') return err;
      return Object.assign(new Error(t('ngpsend.err.network', { what: step, hosts: [hostOf(place.base), hostOf(place.connector.auth.tokenUrl)].join(', ') })), { passing: true, lost: true, login: what === 'login' });
    }

    /**
     * The interfaces' calls. @param {{base: string, connector: any}} place @param {AbortSignal} [signal]
     */
    function client(place, signal) {
      const call = async (what, method, path, body, headers = {}) => {
        const url = place.base + PATH + path; const size = typeof body === 'string' ? body.length : body ? Number(body.byteLength) || 0 : 0;
        const once = async () => {
          let req; try { req = await auth.apply(place.connector, { url, method, headers: Object.assign({ Accept: 'application/json' }, headers), body }, { signal }); } catch (err) { throw lostOf(err, 'login', place); }
          // A large file over a slow line has the time it needs: five minutes, and a second for every 50 kB.
          try { return await http.request(Object.assign(req, { signal, rateKey: place.connector.id, perHost: true, sends: 'plan', retries: method === 'GET' ? 2 : 0, timeoutMs: 300000 + size / 50 })); } catch (err) { throw lostOf(err, what, place); }
        };
        let res = await once(); const own = !res.url || res.url === url;
        // The token has run out, or another window with the same key has fetched a new one: once more with one of its own. What was refused so was never taken.
        if (res.status === 401 && own) { auth.clearToken(place.connector.id); res = await once(); }
        if (!res.ok) throw faultOf(res, what, place);
        return res;
      };
      const json = async (...a) => { const res = await call(.../** @type {[string, string, string]} */ (a)); if (res.status === 204 || !res.text) return null; try { return JSON.parse(res.text); } catch (_e) { throw unread(a[0]); } };
      const JSONS = { 'Content-Type': 'application/json' }; const id = (v, what) => { if (!UUID.test(str(v))) throw unread(what); return str(v); };
      const change = (reception, object) => `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}/forandringar/${encodeURIComponent(object)}`;
      return {
        /** A place for a document. @param {string} type @returns {Promise<string>} the platform's identity for it */
        resource: async (type) => id((await json('document', 'POST', '/uppladdning/v1/resurs', JSON.stringify({ informationstyp: type }), JSONS) || {}).referensidentitet, 'document'),
        /** @param {string} ref @param {{name: string, type?: string, bytes: any}} file */
        file: (ref, file) => call('document', 'POST', `/uppladdning/v1/resurs/${encodeURIComponent(ref)}/leverans`, file.bytes, { 'Leverans-Filnamn': headerName(file.name), 'Content-Type': mediaOf(file) }),
        /** The document stays where it is, and the platform points there. @param {string} ref @param {string} href */
        pointer: (ref, href) => call('document', 'POST', `/uppladdning/v1/resurs/${encodeURIComponent(ref)}/eftersandning`, JSON.stringify({ href }), JSONS),
        /** @param {string} type @param {string} provider the municipality's code @returns {Promise<string>} */
        reception: async (type, provider) => id((await json('reception', 'POST', '/uppdatering/v1/mottagning', JSON.stringify({ leveransinfo: { informationstyp: type, provider } }), JSONS) || {}).id, 'reception'),
        /** @param {string} reception @param {string} object */
        announce: (reception, object) => call('reception', 'POST', `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}/forandringar`, JSON.stringify({ forandringar: [{ objektidentitet: object, typ: 'leverans' }] }), JSONS),
        /** The objects a delivery is announced with. @param {string} reception @returns {Promise<string[]>} */
        announced: async (reception) => ((await json('status', 'GET', `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}/forandringar`) || {}).forandringar || []).map((x) => str(x && x.objektidentitet).toLowerCase()),
        /** @param {string} reception @param {string} object @param {string} media @param {string} text */
        object: (reception, object, media, text) => call('object', 'POST', change(reception, object) + '/leverans', text, { 'Content-Type': media }),
        /** @param {string} reception @returns {Promise<{type: string, time: string, said: string}>} */
        status: async (reception) => { const s = (await json('status', 'GET', `/uppdatering/v1/mottagning/${encodeURIComponent(reception)}`) || {}).status || {}; if (!str(s.typ)) throw unread('status'); return { type: str(s.typ), time: str(s.tidsstampel), said: str(s.felmeddelande) }; },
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
    /**
     * The plan's file with the platform's identities for its documents, the file given left as it is. The address goes, and with it the name space of
     * the identity before: an identity and a link that lead to different files stop the plan (BAS-010), and the identity is enough.
     * @param {any} file @param {Record<string, string>} refs by the document's key */
    function withRefs(file, refs) { const out = JSON.parse(JSON.stringify(file)); for (const { ref } of references(out)) { const id = refs[keyOf(ref)]; if (id) { ref.identitet = id; delete ref.lank; delete ref.namnrymd; } } return out; }
    /** What a plan's file is to the platform, or null. @param {any} file @returns {{type: string, media: string, object: string}|null} */
    function subject(file) {
      const f = ((file && file.features) || []).map((x) => x.properties || {}).find((p) => p['feature:typ'] === 'oversiktsplan' || p['feature:typ'] === 'detaljplan'); const object = f ? str(f.objektidentitet) : '';
      return f && UUID.test(object) && str(file['feature:mediatyp']) ? { type: f['feature:typ'], media: str(file['feature:mediatyp']), object } : null;
    }

    /**
     * @typedef {{object: string, reception: string, refs: Record<string, string>, status: string, time: string, sent: boolean, provider?: string, announced?: boolean, begun?: Record<string, string>, unsure?: boolean}} Delivery
     *   what is kept of one, to be read or sent anew. announced: false when the delivery is registered but not yet what is in it; begun: the
     *   places for documents whose file has not arrived; unsure: the plan was sent and no answer came
     */
    /** What came of the delivery before, and whether it takes the plan anew. @returns {Promise<{reuse: boolean, type: string, time: string}>} */
    async function before(api, was, provider, keep) {
      const none = { reuse: false, type: '', time: '' }; if (!was || !was.reception || ((was.status === 'publicerad' || was.status === 'fel') && !was.unsure) || (was.provider && was.provider !== provider && !was.unsure)) return none;
      let s; try { s = await api.status(was.reception); } catch (err) { if (/** @type {any} */ (err).status === 404) return none; throw err; }
      const there = s.type === 'mottagen' || s.type === 'validerad'; const done = s.type === 'publicerad' && !!was.unsure;
      // It is there already: sent once more it would be two deliveries of one.
      if (there || done) { await keep(Object.assign({}, was, { status: s.type, time: s.time, sent: true, unsure: false })); throw new Error(t(done ? 'ngpsend.err.done' : 'ngpsend.err.there')); }
      return { reuse: (s.type === 'registrerad' || s.type === 'valideringsfel') && (!was.provider || was.provider === provider), type: s.type, time: s.time };
    }
    /**
     * Send a plan. What was done is told as it is done (`keep`), so that what is stopped on the way goes on from there: a document that has its identity is not sent twice.
     * @param {{place: {base: string, connector: any}, file: any, provider: string, documents?: Array<{key: string, way: string, href?: string, file?: any, again?: boolean}>, was?: Delivery|null, signal?: AbortSignal, onStep?: (key: string, params: any) => void, onDocument?: (key: string) => void, keep?: (d: Delivery) => Promise<any>|void}} o
     *   documents: `way` 'file' with the file, 'link' with its https address; `again` puts it in the place of the one the platform has; one that is left out keeps the producer's identity.
     *   onDocument: told of each document that has arrived
     * @returns {Promise<Delivery>}
     */
    async function send(o) {
      const what = subject(o.file); if (!what) throw new Error(t('ngpsend.err.subject')); const provider = str(o.provider); if (!/^\d{4}$/.test(provider)) throw new Error(t('ngpsend.err.provider'));
      const api = client(o.place, o.signal); const was = o.was && o.was.object === what.object ? o.was : null; const step = o.onStep || (() => {}); const tell = async (x) => { if (o.keep) await o.keep(x); };
      if (was && was.reception) step('status', {}); const last = await before(api, was, provider, tell);
      // A delivery that was refused or never got its plan takes the plan anew; any other needs one of its own.
      const d = { object: what.object, provider, reception: was && last.reuse ? was.reception : '', announced: !!(was && last.reuse && was.announced !== false), refs: Object.assign({}, was ? was.refs : {}), begun: Object.assign({}, was ? was.begun : {}), status: last.reuse ? last.type : '', time: last.reuse ? last.time : '', sent: false, unsure: false };
      const keep = () => tell(Object.assign({}, d, { refs: Object.assign({}, d.refs), begun: Object.assign({}, d.begun) }));
      const list = (o.documents || []).filter((x) => (x.again || !d.refs[x.key]) && (x.way === 'file' ? x.file : x.way === 'link' && web(x.href))); let n = 0;
      for (const x of list) {
        step('document', { n: ++n, all: list.length });
        const place = async () => { const ref = await api.resource(what.type); d.begun[x.key] = ref; await keep(); return ref; };
        const put = async (ref) => { if (x.way === 'file') await api.file(ref, { name: x.file.name, type: x.file.type, bytes: await x.file.arrayBuffer() }); else await api.pointer(ref, web(x.href)); return ref; };
        const old = (x.again && d.refs[x.key]) || d.begun[x.key]; let ref;
        // A place that nothing refers to may have been cleared away by the platform: then a new one.
        try { ref = await put(old || await place()); } catch (err) { if (!old || /** @type {any} */ (err).status !== 404) throw err; ref = await put(await place()); }
        d.refs[x.key] = ref; delete d.begun[x.key]; await keep(); if (o.onDocument) o.onDocument(x.key);
      }
      step('reception', {}); if (!d.reception) { d.reception = await api.reception(what.type, provider); await keep(); }
      if (!d.announced) { if (!last.reuse || !(await api.announced(d.reception)).includes(what.object.toLowerCase())) await api.announce(d.reception, what.object); d.announced = true; await keep(); }
      // Kept as unsure before it goes: a page that is closed now asks first when it comes back.
      step('object', {}); d.unsure = true; await keep();
      try { await api.object(d.reception, what.object, what.media, JSON.stringify(withRefs(o.file, d.refs))); } catch (err) { await arrived(api, d, last, /** @type {any} */ (err), keep); }
      Object.assign(d, { sent: true, status: 'mottagen', unsure: false }); await keep();
      return d;
    }
    /**
     * After a fault at the plan itself: nothing when it has arrived all the same (the answer was lost, or the way on to its report could not be
     * followed), else the fault, and whether that is known is kept.
     */
    async function arrived(api, d, last, err, keep) {
      const stopped = err && (err.kind === 'aborted' || err.name === 'AbortError'); if (stopped) throw err; if (!err || err.name === 'ConsentError' || err.login || err.kind === 'auth') { d.unsure = false; await keep(); throw err; }
      let s = null; try { s = await api.status(d.reception); } catch (e) { D.log('ngp-delivery', e); }
      if (s && (['mottagen', 'validerad', 'publicerad'].includes(s.type) || (['valideringsfel', 'fel'].includes(s.type) && (s.type !== last.type || s.time !== last.time)))) return;
      const refused = err.status >= 400 && err.status < 500; d.unsure = !s && !refused; if (s) Object.assign(d, { status: s.type, time: s.time }); await keep();
      throw refused || (s && !err.lost) ? err : new Error(t(s ? 'ngpsend.err.cut' : 'ngpsend.err.unsure'));
    }
    /**
     * A delivery's status now, and its report when the validation is over. @param {{base: string, connector: any}} place @param {Delivery} d @param {AbortSignal} [signal]
     * @returns {Promise<{status: string, time: string, said: string, reported: boolean, tests: number, found: Array<{id: string, label: string, status: string, message: string[]}>}>} reported: the report was there to read; found: the tests that did not go through
     */
    async function follow(place, d, signal) {
      const api = client(place, signal); const s = await api.status(d.reception); const over = ['validerad', 'publicerad', 'valideringsfel'].includes(s.type); // What became of the plan is said also when its report cannot be had just now.
      let r = null; if (over) { try { r = await api.report(d.reception, d.object); } catch (err) { if (!err || /** @type {any} */ (err).kind === 'aborted' || /** @type {any} */ (err).name === 'ConsentError') throw err; D.log('ngp-delivery', err); } }
      const cases = r && Array.isArray(r.testcase) ? r.testcase : []; const words = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(str).filter(Boolean);
      return { status: s.type, time: s.time, said: auth.mask(place.connector, s.said), reported: !!r, tests: cases.length || Number(r && r.tests) || 0, found: cases.filter((c) => c && !['OK', 'SKIPPED'].includes(str(c.status))).map((c) => ({ id: str(c.id), label: str(c.label), status: str(c.status), message: words(c.message) })) };
    }
    return { TEST, PROD, DONE, client, documentsOf, withRefs, subject, send, follow, headerName };
  });
})();
