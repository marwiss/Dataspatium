// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Connector configuration format (`*.api.json`, format id "dataspatium-api/1") and a small validator.
 * The schema object doubles as documentation (see presets/help/sv/api-konfiguration.md). Only the subset of
 * JSON Schema that the format needs is implemented: type, required, properties, additionalProperties,
 * enum, items, pattern, minimum, minItems.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/schema', [], () => {
    const FORMAT_ID = 'dataspatium-api/1';
    // oauth2_pkce: the user signs in through the server's authorization code flow (OpenCDE); the app holds a client id only.
    // jwt: a sign-in with user name and password at tokenUrl (ArangoDB's /_open/auth) gives a token sent as Bearer until it expires.
    const AUTH_TYPES = ['none', 'apiKey', 'basic', 'bearer', 'jwt', 'oauth2_client_credentials', 'oauth2_pkce'];
    const PARAM_TYPES = ['string', 'number', 'boolean', 'enum', 'multi', 'date', 'text', 'querylines', 'bbox'];
    const PARAM_IN = ['path', 'query', 'header', 'body', 'template', 'option'];
    // cursor-id: the next batch is asked for at the first address plus the cursor's id (ArangoDB's PUT /_api/cursor/{id}).
    const PAGINATION_TYPES = ['none', 'page', 'offset', 'next-url', 'cursor', 'cursor-id', 'link-header', 'link-rel'];
    const FORMATS = ['json', 'jsonstat', 'sdmx', 'csv', 'geojson', 'gml', 'xml', 'entryscape', 'text', 'graphql', 'sparql', 'influx-csv', 'geonetwork', 'surrealdb', 'shapefile'];
    /** The query languages api/read-only checks for an endpoint's `readOnly`. */
    const READ_ONLY_LANGUAGES = ['aql', 'surrealql'];
    // geodata: a geodata service (family.kind wfs, ogcapi or arcgis) whose layers are discovered on demand; geoportal: a catalogue search.
    // opencde: a buildingSMART OpenCDE server (BCF API, Documents API) browsed after an OAuth2 sign-in.
    const FAMILIES = ['pxweb', 'socialstyrelsen', 'statbank', 'fhi', 'geodata', 'geoportal', 'neo4j', 'opencde'];
    /** Countries and regions a connector can belong to (the filter in Inhämta); labels are i18n keys country.<code>. */
    const COUNTRIES = ['SE', 'DK', 'NO', 'FI', 'IS', 'FO', 'GL', 'AX', 'DE', 'NORDIC', 'EU', 'INT'];
    const ID = { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]*$' };

    const paramSchema = {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' },
        in: { type: 'string', enum: PARAM_IN },
        label: { type: 'string' },
        help: { type: 'string' },
        type: { type: 'string', enum: PARAM_TYPES },
        required: { type: 'boolean' },
        hidden: { type: 'boolean' },
        raw: { type: 'boolean' },
        default: {},
        example: {},
        template: { type: 'string' },
        enum: { type: 'array' },
        options: { type: 'array', items: { type: 'object', required: ['value'], properties: { value: {}, label: { type: 'string' } } } },
        // What an optional choice left empty means, in its list (otherwise a dash).
        emptyLabel: { type: 'string' },
        optionsFrom: { type: 'object', required: ['endpoint', 'value'], properties: { endpoint: { type: 'string' }, value: { type: 'string' }, label: { type: 'string' }, params: { type: 'object' } } },
        join: { type: 'string' },
        style: { type: 'string', enum: ['join', 'repeat'] },
        min: { type: 'number' },
        max: { type: 'number' },
        crs: { type: 'string' },
        bboxFormat: { type: 'string', enum: ['comma', 'pairs'] },
        // The system named after the four numbers (WFS 2.0: bbox=…,urn:ogc:def:crs:OGC:1.3:CRS84), so that a service whose own system
        // is another one (deegree, Kartverket) reads the box in WGS 84.
        bboxCrs: { type: 'string' },
      },
    };

    const endpointSchema = {
      type: 'object',
      required: ['id', 'name'],
      properties: {
        id: ID,
        name: { type: 'string' },
        description: { type: 'string' },
        method: { type: 'string', enum: ['GET', 'POST'] },
        path: { type: 'string' },
        headers: { type: 'object' },
        params: { type: 'array', items: paramSchema },
        body: {},
        bodyType: { type: 'string', enum: ['json', 'form', 'text', 'xml'] },
        // The parameter that holds the user's own query, which api/read-only checks before the request is built.
        readOnly: { type: 'object', required: ['language', 'param'], properties: { language: { type: 'string', enum: READ_ONLY_LANGUAGES }, param: { type: 'string' } } },
        pagination: {
          type: 'object', required: ['type'],
          properties: { type: { type: 'string', enum: PAGINATION_TYPES }, in: { type: 'string', enum: ['query', 'body'] }, param: { type: 'string' }, sizeParam: { type: 'string' }, size: { type: 'number' }, sizeEnd: { type: 'boolean' }, shrink: { type: 'boolean' }, start: { type: 'number' }, path: { type: 'string' }, more: { type: 'string' }, method: { type: 'string', enum: ['GET', 'POST', 'PUT'] }, totalPath: { type: 'string' }, totalPagesPath: { type: 'string' }, rel: { type: 'string' }, maxPages: { type: 'number' },
            // Query parameters of a page carried onto the next page's address when the server's link leaves them out (`version`).
            keep: { type: 'array', items: { type: 'string' } } },
        },
        response: {
          type: 'object',
          properties: {
            format: { type: 'string', enum: FORMATS },
            path: { type: 'string' },
            explode: { type: 'string' },
            lift: { type: 'string' },
            // "json": nested objects and lists stay one column each, as JSON text, instead of a column per nested field.
            nested: { type: 'string', enum: ['json'] },
            constants: { type: 'object' },
            rename: { type: 'object' },
            convert: { type: 'object' },
            drop: { type: 'array', items: { type: 'string' } },
            // Records left out, by how a field begins (CouchDB's _design documents hold views, not data).
            omit: { type: 'object', required: ['field', 'prefix'], properties: { field: { type: 'string' }, prefix: { type: 'string' } } },
            recordTag: { type: 'string' },
            geometry: { type: 'object', required: ['path'], properties: { path: { type: 'string' }, crs: { type: 'string' } } },
            errorPath: { type: 'string' },
            options: { type: 'object' },
          },
        },
        attribution: { type: 'string' },
        dataset: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' }, keys: { type: 'array', items: { type: 'string' } } } },
      },
    };

    const schema = {
      $id: 'https://dataspatium.local/schema/api-connector.json',
      title: 'Dataspatium API connector',
      type: 'object',
      required: ['format', 'id', 'name', 'baseUrl'],
      properties: {
        format: { type: 'string', enum: [FORMAT_ID] },
        id: ID,
        name: { type: 'string', minLength: 1 },
        publisher: { type: 'string' },
        description: { type: 'string' },
        docs: { type: 'string' },
        license: { type: 'object', properties: { name: { type: 'string' }, url: { type: 'string' } } },
        // Whom to credit, as the terms ask: said in the description of what is fetched and kept in its source.
        attribution: { type: 'string' },
        // Licences and credits of their own for some of a service's data, by the value of the parameter that chooses it.
        licenses: { type: 'object', required: ['param', 'values'], properties: { param: { type: 'string' }, values: { type: 'object' } } },
        level: { type: 'number', enum: [1, 2] },
        country: { type: 'string', enum: COUNTRIES },
        // Translations of name, publisher, description, notes and endpoint/parameter texts per UI language:
        // { "en": { "name": "...", "endpoints": { "<id>": { "name": "...", "params": { "<name>": { "label": "..." } } } } } }
        i18n: { type: 'object' },
        baseUrl: { type: 'string', pattern: '^(https?://|dataspatium-asset://|neo4j(\\+s|\\+ssc)?://|bolt(\\+s|\\+ssc)?://)' },
        headers: { type: 'object' },
        auth: {
          type: 'object', required: ['type'],
          properties: { type: { type: 'string', enum: AUTH_TYPES }, in: { type: 'string', enum: ['header', 'query', 'body'] }, name: { type: 'string' }, prefix: { type: 'string' }, tokenUrl: { type: 'string' }, authUrl: { type: 'string' }, revocationUrl: { type: 'string' }, clientId: { type: 'string' }, scope: { type: 'string' }, help: { type: 'string' }, signupUrl: { type: 'string' },
            // How OAuth2 client credentials reach the token URL: a Basic header (the default) or the form body (client_secret_post).
            clientAuth: { type: 'string', enum: ['header', 'body'] },
            // oauth2_pkce through another source: the OpenCDE source whose sign-in this source uses (the project's geodata on the CDE).
            via: { type: 'string' },
            // The page of a server on this computer that the client is registered to come back to when the app is opened as a file.
            fileReturn: { type: 'string' } },
        },
        // What was measured for the service's CORS from a folder (file://, origin null) and from the web version (api/reach).
        cors: { type: 'object', properties: { file: { type: 'boolean' }, web: { type: 'boolean' } } },
        // A preset kept out of every list until something outside the app is settled ('licence': the owner's answer; 'terms': the terms
        // accepted): it is not offered, and the parts of the app that read it stay away (api/connectors). Taking the field out offers it.
        held: { type: 'string', enum: ['licence', 'terms'] },
        // A source whose address came from content (a catalogue post in Geodataportalen): every request asks consent for its host
        // (F102 a, F103 a), not for the purpose.
        perHost: { type: 'boolean' },
        // A column of file addresses in the result (STAC assets), the hosts that may receive the connector's key with them, and
        // those that also take a user name and password (Basic) when they refuse the key (api/auth fileLogin).
        files: { type: 'object', required: ['column'], properties: { column: { type: 'string' }, hosts: { type: 'array', items: { type: 'string' } }, basic: { type: 'array', items: { type: 'string' } } } },
        rateLimit: { type: 'object', required: ['requests', 'perSeconds'], properties: { requests: { type: 'number', minimum: 1 }, perSeconds: { type: 'number', minimum: 0.1 } } },
        // urls: one service root per UI language (API v1 puts the language in the URL); langs: the UI languages the
        // service's `lang` parameter accepts, as a list or as a map from UI code to the service's own code.
        family: { type: 'object', required: ['type'], properties: { type: { type: 'string', enum: FAMILIES }, kind: { type: 'string', enum: ['wfs', 'ogcapi', 'stac', 'arcgis'] }, plans: { type: 'string', enum: ['plandata', 'skipulag', 'sosi', 'ngp'] }, version: { type: 'number' }, lang: { type: 'string' }, maxCells: { type: 'number' }, urls: { type: 'object' }, langs: {}, clientId: { type: 'string' }, database: { type: 'string' }, bcfVersion: { type: 'string' }, bcfVersions: {}, bcfBases: { type: 'object' }, documents: { type: 'boolean' },
          // An OpenCDE server's other addresses, why its answers could not be used, and what the person typed instead (login, versions).
          bases: { type: 'object' }, problem: { type: 'object' }, typed: { type: 'string' },
          // geoOnly: a Dataregium of the geodata module alone; cde: the OpenCDE source and project a geodata source belongs to.
          geoOnly: { type: 'boolean' }, cde: { type: 'object', required: ['connectorId', 'projectId'], properties: { connectorId: { type: 'string' }, projectId: { type: 'string' }, projectName: { type: 'string' }, host: { type: 'string' } } } } },
        endpoints: { type: 'array', items: endpointSchema },
        notes: { type: 'string' },
      },
    };

    function typeOf(v) {
      if (v === null) return 'null';
      if (Array.isArray(v)) return 'array';
      return typeof v;
    }

    function check(value, node, path, errors) {
      if (!node || typeof node !== 'object') return;
      if (node.type) {
        const t = typeOf(value);
        const ok = node.type === 'integer' ? (t === 'number' && Number.isInteger(value)) : t === node.type;
        if (!ok) { errors.push(D.t('api.schema.type', { path: path || D.t('api.schema.root'), expected: node.type, actual: t })); return; }
      }
      if (node.enum && !node.enum.some((e) => e === value)) errors.push(D.t('api.schema.enum', { path, value: JSON.stringify(value), allowed: node.enum.map((e) => JSON.stringify(e)).join(', ') }));
      if (typeof value === 'string') {
        if (node.pattern && !new RegExp(node.pattern).test(value)) errors.push(D.t('api.schema.pattern', { path, value, pattern: node.pattern }));
        if (node.minLength !== undefined && value.length < node.minLength) errors.push(D.t('api.schema.empty', { path }));
      }
      if (typeof value === 'number' && node.minimum !== undefined && value < node.minimum) errors.push(D.t('api.schema.minimum', { path, minimum: node.minimum }));
      if (Array.isArray(value)) {
        if (node.minItems !== undefined && value.length < node.minItems) errors.push(D.t('api.schema.minitems', { path, n: node.minItems }));
        if (node.items) value.forEach((item, i) => check(item, node.items, `${path}[${i}]`, errors));
      }
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const key of node.required || []) if (value[key] === undefined) errors.push(D.t('api.schema.required', { path: `${path ? path + '.' : ''}${key}` }));
        if (node.properties) {
          for (const [key, sub] of Object.entries(node.properties)) if (value[key] !== undefined) check(value[key], sub, path ? `${path}.${key}` : key, errors);
          if (node.additionalProperties === false) for (const key of Object.keys(value)) if (!node.properties[key]) errors.push(D.t('api.schema.unknown', { path: `${path}.${key}` }));
        }
      }
    }

    /**
     * Validate a connector object. Returns an array of Swedish error messages (empty when valid).
     * @param {any} obj
     */
    function validate(obj) {
      const errors = [];
      check(obj, schema, '', errors);
      if (errors.length) return errors;
      const auth = obj.auth || { type: 'none' };
      if (auth.type === 'apiKey' && !auth.name) errors.push(D.t('api.schema.auth.name'));
      if ((auth.type === 'oauth2_client_credentials' || auth.type === 'jwt') && !auth.tokenUrl) errors.push(D.t('api.schema.auth.tokenurl'));
      const ids = new Set();
      for (const ep of obj.endpoints || []) {
        if (ids.has(ep.id)) errors.push(D.t('api.schema.endpoint.dup', { id: ep.id }));
        ids.add(ep.id);
        const names = new Set();
        for (const p of ep.params || []) {
          if (names.has(p.name)) errors.push(D.t('api.schema.param.dup', { id: ep.id, name: p.name }));
          names.add(p.name);
          if (p.optionsFrom && !(obj.endpoints || []).some((e) => e.id === p.optionsFrom.endpoint)) errors.push(D.t('api.schema.optionsfrom', { id: ep.id, name: p.name, endpoint: p.optionsFrom.endpoint }));
        }
        const pag = ep.pagination;
        if (pag && (pag.type === 'page' || pag.type === 'offset') && !pag.param) errors.push(D.t('api.schema.pagination.param', { id: ep.id }));
        if (pag && (pag.type === 'next-url' || pag.type === 'cursor' || pag.type === 'cursor-id' || pag.type === 'link-rel') && !pag.path) errors.push(D.t('api.schema.pagination.path', { id: ep.id }));
        if (ep.readOnly && !(ep.params || []).some((p) => p.name === ep.readOnly.param)) errors.push(D.t('api.schema.readonly.param', { id: ep.id, name: ep.readOnly.param }));
        if (pag && pag.type === 'cursor' && !pag.param) errors.push(D.t('api.schema.pagination.param', { id: ep.id }));
      }
      if (!obj.family && !(obj.endpoints && obj.endpoints.length)) errors.push(D.t('api.schema.need.endpoint'));
      return errors;
    }

    return { schema, validate, FORMAT_ID, AUTH_TYPES, PARAM_TYPES, PARAM_IN, PAGINATION_TYPES, FORMATS, FAMILIES, COUNTRIES, READ_ONLY_LANGUAGES };
  });
})();
