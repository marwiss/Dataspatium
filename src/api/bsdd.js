// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * buildingSMART Data Dictionary (bSDD, decision F41 a): the open read methods of its REST API, for the project profile, the AI's tool
 * search_bsdd, the requirements (data/bsdd-ids, data/bsdd-check) and Ändra's classes and properties (data/bsdd-class). Every call goes through api/http, which asks the person's consent for the host once (purpose api) and never
 * runs before an action of theirs. The answers are normalised to small objects, since the service's forms vary between versions;
 * the base address can be replaced for tests. The service limits how often it may be asked, so what it has answered is kept while the
 * page is open. Without a sign-in it takes about ten requests in a moment and then answers 429 with Retry-After: 1 (seen 2026-12-25),
 * so such an answer is waited out twice (api/http) before it is said in words.
 *
 * The service lets in only websites whose address buildingSMART has registered (its documentation, "Secure APIs": "we need your
 * website's URL to allow CORS"). A request with any other Origin, `null` included, gets 200 with an empty body and no CORS headers,
 * while the same request without an Origin gets the full answer (checked 2026-12-22). A browser always sends the Origin, so the
 * requests carry CORS: api/http then fetches through the bridge on this computer when the person has turned that on, and otherwise
 * the error says why there is no answer and how the bridge fetches it. The test service
 * (test.bsdd.buildingsmart.org) answers every origin, but buildingSMART advises against showing its content to users.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/bsdd', ['api/http'], (http) => {
    const DEFAULT_BASE = 'https://api.bsdd.buildingsmart.org';
    const HOST = 'api.bsdd.buildingsmart.org';
    /** What was measured for the service (api/reach): a browser can read it neither from a folder nor from a website. */
    const CORS = Object.freeze({ file: false, web: false });
    /**
     * The dictionaries the AI's search_bsdd may search (decision B-59.1): only those whose licence was read at the licence URL the
     * service gives for it, and that may be used without a fee or an agreement. bSDD's own licence field is not enough, see
     * EXCLUDED_DICTIONARIES. Add an entry only after reading the licence at its licence URL, and write the day it was read.
     */
    const OPEN_DICTIONARIES = Object.freeze([
      { uri: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3', name: 'IFC', version: '4.3', source: 'buildingSMART International', license: 'CC BY-ND 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-nd/4.0/legalcode', read: '2026-11-12' },
      { uri: 'https://identifier.buildingsmart.org/uri/nbs/uniclass2015/1', name: 'Uniclass 2015', version: '1', source: 'NBS', license: 'CC BY-ND 4.0', licenseUrl: 'https://technical.buildingsmart.org/services/bsdd/license/', read: '2026-11-12' },
      { uri: 'https://identifier.buildingsmart.org/uri/etim/etim/10.1', name: 'ETIM', version: '10.1', source: 'ETIM International', license: 'ODC-By', licenseUrl: 'https://opendatacommons.org/licenses/by/1-0/', read: '2026-11-12' },
    ].map((d) => Object.freeze(d)));
    /** Dictionaries kept out on purpose, with the reason, so that nobody adds them to OPEN_DICTIONARIES on bSDD's label alone. */
    const EXCLUDED_DICTIONARIES = Object.freeze([
      Object.freeze({ uri: 'https://identifier.buildingsmart.org/uri/molio/cciconstruction/1.0', name: 'CCI Construction', reason: 'bSDD labels it MIT, but its licence URL is Molio\'s restrictive end-user licence' }),
    ]);
    /** Whether an address (a dictionary's, or that of something in it) belongs to a dictionary kept out, in any edition of it. @param {string} uri */
    const lockedBy = (uri) => EXCLUDED_DICTIONARIES.find((d) => String(uri || '').toLowerCase().startsWith(d.uri.replace(/[^/]+$/, '').toLowerCase())) || null;
    /** The classes that say what an IFC entity is, its attributes among them (propertySet "Attributes"). */
    const IFC_DICTIONARY = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3';
    let base = DEFAULT_BASE;
    /** What the service has answered while the page is open, by the address asked. @type {Map<string, any>} */
    const kept = new Map();
    /** Another base address (tests); null restores the service's. @param {string|null} url */
    function setBase(url) { base = String(url || DEFAULT_BASE).replace(/\/+$/, ''); kept.clear(); }
    const text = (v) => (v === null || v === undefined ? '' : String(v));

    /** A GET with query parameters; a list is sent as the parameter repeated, which is how the service reads a list. */
    async function get(path, params = {}, options = {}) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (Array.isArray(v)) { for (const item of v) if (item !== undefined && item !== null && item !== '') q.append(k, String(item)); } else if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
      }
      const qs = q.toString(); const key = path + '?' + qs;
      if (kept.has(key)) return kept.get(key);
      let res;
      try {
        res = await http.request({ url: base + path + (qs ? '?' + qs : ''), method: 'GET', headers: { Accept: 'application/json' }, signal: options.signal, retries: 2, timeoutMs: 30000, cors: CORS });
      } catch (err) {
        // Short enough for the AI's tool answer (ai/model-tools cuts an error at 300 characters).
        if (err && err.code === 'cors') throw Object.assign(new Error(D.t('bsdd.err.origin', { host: HOST })), { code: 'cors' });
        throw err;
      }
      if (res.status === 429) throw Object.assign(new Error(D.t('bsdd.err.limit')), { status: 429 });
      if (!res.ok) throw Object.assign(new Error(D.t('bsdd.err.http', { status: res.status })), { status: res.status });
      if (!String(res.text || '').trim()) throw new Error(D.t('bsdd.err.empty'));
      let out;
      try { out = JSON.parse(res.text); } catch (_e) { throw new Error(D.t('bsdd.err.empty')); }
      kept.set(key, out);
      return out;
    }
    /**
     * The dictionaries the service lists, or with `uri` the one of that address: uri, name, organisation, version, license, status (active,
     * preview or inactive), the languages it has and its own, and whether it is the latest edition.
     * @param {{signal?: AbortSignal, uri?: string}} [options]
     */
    async function dictionaries(options = {}) {
      const out = await get('/api/Dictionary/v1', options.uri ? { Uri: options.uri } : { IncludeTestDictionaries: false, Limit: 1000 }, options);
      const list = Array.isArray(out) ? out : (out && (out.dictionaries || out.items)) || [];
      return list.map((d) => ({ uri: text(d.uri), name: text(d.name), organization: text(d.organizationNameOwner || d.organizationCodeOwner), version: text(d.version), license: text(d.license), licenseUrl: text(d.licenseUrl), status: text(d.status).toLowerCase(), latest: d.isLatestVersion !== false, language: text(d.defaultLanguageCode), languages: Array.isArray(d.availableLanguages) ? d.availableLanguages.map((l) => text(l && typeof l === 'object' ? l.code || l.isoCode : l)) : [] })).filter((d) => d.uri);
    }
    /**
     * Classes whose names match a text, in the given dictionaries or all: uri, name, code, description, dictionary. The service reads
     * the dictionaries as the parameter DictionaryUris repeated; joined by commas it ignored them (2026-11-12). TextSearch/v2 names
     * the dictionaries in a list of their own, and leaves out those in preview unless asked: IFC 4.3 and Uniclass 2015 are. An
     * inactive dictionary is searched only when the person has chosen dictionaries.
     * @param {string} query @param {{dictionaries?: string[], limit?: number, signal?: AbortSignal}} [options]
     */
    async function search(query, options = {}) {
      const limit = Math.max(1, Math.min(100, Number(options.limit) || 20));
      /** @type {Record<string, any>} */
      const params = { SearchText: String(query || '').trim(), TypeFilter: 'Class', IncludePreview: true, Limit: limit };
      if (options.dictionaries && options.dictionaries.length) { params.DictionaryUris = options.dictionaries.slice(); params.IncludeInactive = true; }
      const out = (await get('/api/TextSearch/v2', params, options)) || {};
      const dicts = Array.isArray(out.dictionaries) ? out.dictionaries : [];
      const names = new Map(dicts.map((d) => [text(d.uri), text(d.name)]));
      const classes = Array.isArray(out.classes) ? out.classes : [];
      return classes.slice(0, limit).map((c) => ({ uri: text(c.uri), name: text(c.name), code: text(c.code || c.referenceCode), description: text(c.description || c.definition), dictionary: names.get(text(c.dictionaryUri)) || '', dictionaryUri: text(c.dictionaryUri) })).filter((c) => c.uri);
    }
    /**
     * The open dictionary a class of a search belongs to, or null: its uri lies under the dictionary's, and the dictionary the
     * service names for it, if any, is that one.
     * @param {{uri: string, dictionaryUri?: string}} cls
     */
    function openDictionaryOf(cls) {
      const uri = text(cls && cls.uri);
      const d = OPEN_DICTIONARIES.find((x) => uri.startsWith(x.uri + '/'));
      if (!d || (cls.dictionaryUri && cls.dictionaryUri !== d.uri) || EXCLUDED_DICTIONARIES.some((x) => x.uri === d.uri)) return null;
      return d;
    }
    const list = (v) => (Array.isArray(v) ? v : []);
    const number = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    /**
     * A class's property as the app reads it: its name, set and data type, whether the class asks for it, its unit and what its
     * value may be: `value` (the one it must have), `values` (the ones allowed), a `pattern` and `bounds`.
     */
    function propertyOf(p) {
      const bounds = {};
      for (const k of ['minInclusive', 'maxInclusive', 'minExclusive', 'maxExclusive']) if (number(p[k]) !== null) bounds[k] = number(p[k]);
      return { name: text(p.name), code: text(p.propertyCode || p.code), propertySet: text(p.propertySet), dataType: text(p.dataType), ifcType: text(p.ifcDataType), valueKind: text(p.propertyValueKind), uri: text(p.propertyUri || p.uri), description: text(p.description || p.definition),
        required: p.isRequired === true, unit: text(list(p.units)[0]), value: text(p.predefinedValue), values: list(p.allowedValues).map((v) => text(v && typeof v === 'object' ? v.value || v.code : v)).filter(Boolean), pattern: text(p.pattern), bounds };
    }
    /**
     * A class's properties, at most `limit` from `offset` on, with how many it has. The service advises against asking for them with the
     * class (IncludeClassProperties), which it limits hard.
     * @param {string} uri @param {{offset?: number, limit?: number, signal?: AbortSignal}} [options]
     */
    async function propertiesOf(uri, options = {}) {
      const out = (await get('/api/Class/Properties/v1', { ClassUri: uri, Offset: options.offset || 0, Limit: options.limit || 1000 }, options)) || {};
      const properties = list(out.classProperties).map(propertyOf);
      return { properties, total: number(out.totalCount) || properties.length };
    }
    /**
     * Classes of a text, `limit` from `offset` on with how many there are: in one dictionary, whose names are in `language` where it has
     * them and which gives all its classes without a text, or in several. `ifc` keeps those the dictionary relates to one of the IFC
     * classes, `type` those of a kind (Class, GroupOfProperties, Material), in one dictionary only.
     * @param {{dictionaries: string[], query?: string, ifc?: string[], type?: string, language?: string, offset?: number, limit?: number, signal?: AbortSignal}} o
     */
    async function classes(o) {
      const page = { SearchText: String(o.query || '').trim(), RelatedIfcEntities: o.ifc || [], Offset: o.offset || 0, Limit: o.limit || 50 };
      const one = o.dictionaries.length === 1;
      const out = (await (one ? get('/api/Dictionary/v1/Classes', Object.assign({ Uri: o.dictionaries[0], ClassType: o.type || '', languageCode: o.language || '' }, page), o)
        : get('/api/Class/Search/v1', Object.assign({ DictionaryUris: o.dictionaries }, page), o))) || {};
      const found = list(out.classes).map((c) => ({ uri: text(c.uri), code: text(c.code || c.referenceCode), name: text(c.name), type: text(c.classType), description: text(c.descriptionPart || c.description),
        dictionaryUri: text(c.dictionaryUri) || (one ? o.dictionaries[0] : ''), dictionary: text(c.dictionaryName) || (one ? text(out.name) : '') })).filter((c) => c.uri && !lockedBy(c.uri));
      return { classes: found, total: number(one ? out.classesTotalCount : out.totalCount) || found.length };
    }
    /** Properties of a text in the dictionaries, as the service finds them. @param {{dictionaries: string[], query: string, limit?: number, signal?: AbortSignal}} o */
    async function properties(o) {
      const out = (await get('/api/TextSearch/v2', { SearchText: String(o.query || '').trim(), TypeFilter: 'Property', DictionaryUris: o.dictionaries, IncludePreview: true, IncludeInactive: true, Limit: o.limit || 50 }, o)) || {};
      const names = new Map(list(out.dictionaries).map((d) => [text(d.uri), text(d.name)]));
      return list(out.properties).map((p) => ({ uri: text(p.uri), code: text(p.code), name: text(p.name), description: text(p.description), dictionaryUri: text(p.dictionaryUri), dictionary: names.get(text(p.dictionaryUri)) || '' })).filter((p) => p.uri && !lockedBy(p.uri));
    }
    /**
     * A property by its address, once per property set the classes give it in, the sets of the most classes first; one without a set when none does.
     * @param {string} uri @param {{signal?: AbortSignal}} [options]
     */
    async function propertyIn(uri, options = {}) {
      const p = (await get('/api/Property/v5', { uri }, options)) || {};
      const out = (await get('/api/Property/Classes/v1', { PropertyUri: uri, Limit: 1000 }, options)) || {};
      const sets = new Map();
      for (const c of list(out.propertyClasses)) if (text(c.propertySet)) sets.set(text(c.propertySet), (sets.get(text(c.propertySet)) || 0) + 1);
      const named = Array.from(sets).sort((a, b) => b[1] - a[1]).map(([name]) => name);
      return (named.length ? named : ['']).map((propertySet) => propertyOf(Object.assign({}, p, { propertySet, propertyUri: p.uri || uri })));
    }
    /**
     * The classes a class is related to, both ways: {type, uri, name, dictionaryUri}.
     * @param {string} uri @param {{language?: string, signal?: AbortSignal}} [options]
     */
    async function relationsOf(uri, options = {}) {
      const out = new Map();
      for (const reverse of [false, true]) {
        const got = (await get('/api/Class/Relations/v1', { ClassUri: uri, GetReverseRelations: reverse, Limit: 200, languageCode: options.language || '' }, options)) || {};
        for (const r of list(got.classRelations)) if (text(r.classUri) && !out.has(text(r.classUri))) out.set(text(r.classUri), { type: text(r.relationType), uri: text(r.classUri), name: text(r.className), dictionaryUri: text(r.dictionaryUri), reverse });
      }
      return Array.from(out.values());
    }
    /**
     * One class by its uri, with the IFC classes it is related to, the classes above it and its properties (left out with
     * `properties: false`), its name and definition in `language` where the dictionary has them.
     * @param {string} uri @param {{signal?: AbortSignal, properties?: boolean, language?: string}} [options]
     */
    async function classOf(uri, options = {}) {
      const out = (await get('/api/Class/v1', { Uri: uri, languageCode: options.language || '' }, options)) || {};
      // A class the service has under no name is none, and has no properties to ask for.
      const own = list(out.classProperties); const known = !!(out.name || out.code || out.referenceCode);
      const properties = own.length ? own.map(propertyOf) : options.properties === false || !known ? [] : (await propertiesOf(uri, options)).properties;
      return { uri: text(out.uri || uri), name: text(out.name), code: text(out.code || out.referenceCode), definition: text(out.definition || out.description), dictionary: text(out.dictionaryName || (out.dictionary && out.dictionary.name)),
        dictionaryUri: text(out.dictionaryUri || (/^(.*)\/class\//.exec(text(out.uri || uri)) || [])[1]), status: text(out.status), ifc: list(out.relatedIfcEntityNames).map(text).filter(Boolean),
        parents: list(out.hierarchy).map((x) => ({ code: text(x.code) || null, name: text(x.name) || null, uri: text(x.uri) || null })).filter((x) => x.uri !== text(out.uri || uri) && (x.code || x.name)), properties };
    }
    return { DEFAULT_BASE, HOST, CORS, OPEN_DICTIONARIES, EXCLUDED_DICTIONARIES, IFC_DICTIONARY, lockedBy, setBase, dictionaries, search, classes, properties, propertyIn, propertiesOf, relationsOf, openDictionaryOf, classOf };
  });
})();
