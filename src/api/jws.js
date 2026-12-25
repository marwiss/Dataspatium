// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The server's signatures in open standards (F266 d, KPL-18, SA-363, SA-364): a JSON Web Signature (RFC 7515) in its compact form with
 * the payload attached, signed with EdDSA over Ed25519 (RFC 8037), and the server's keys as a JSON Web Key Set (RFC 7517). The
 * payload is JSON in RFC 8785's canonical form; it is read here as JSON, and what it says is compared with what the app knows.
 *
 * The form agreed with Dataregium:
 * - the protected header is exactly `{"alg":"EdDSA","cty":"application/json","kid":"<key id>","typ":"JOSE"}`, nothing more;
 * - the payload has `v: 1`, `kind`, `server`, `project_id` and `signed_at`, and the fields of its kind:
 *   `control_plan_verification` (a verifikat, a comment on a topic labelled Kontrollplan): `topic_guid`, `comment_guid`, `author`,
 *   `author_id`, `date`, `comment_sha256`, `viewpoint_guid`, `documents` [{guid, sha256}], `topic_status`, `labels`;
 *   `container_version` (a version of the model with its control plan): `document_id`, `version_index`, `file_sha256`, `state`,
 *   `previous`;
 *   `ifcx_version` (a shared version of an IFC5 model, P-841; proposed, not yet made by a server): `model_id`, `version`, `chain`;
 * - the keys: `{kty: "OKP", crv: "Ed25519", x, kid, use: "sig", alg: "EdDSA"}`; a retired key stays in the list.
 * The kind is checked before anything else, so that a signature over one kind of text never stands for another.
 */
Dataspatium.define('api/jws', [], function () {
  'use strict';

  /** The header's fields, sorted: no other may be there (no `crit`, no `jku`, no `x5u`: nothing that names another key). */
  const HEADER_KEYS = ['alg', 'cty', 'kid', 'typ'];
  const MAX = 1 << 20;
  const KINDS = ['control_plan_verification', 'container_version', 'ifcx_version'];

  /** @param {string} s */
  function fromB64url(s) {
    if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('base64url');
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(b, (c) => c.charCodeAt(0));
  }
  const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  /**
   * A compact JWS taken apart, or null when it is not one: three base64url parts, a header and a payload that are JSON objects.
   * @param {string|Uint8Array|ArrayBuffer} input
   * @returns {{header: any, payload: any, input: Uint8Array, signature: Uint8Array}|null}
   */
  function parse(input) {
    let text = input;
    try { if (typeof text !== 'string') text = utf8(text instanceof Uint8Array ? text : new Uint8Array(text)); } catch (_e) { return null; }
    text = String(text).trim();
    if (!text || text.length > MAX) return null;
    const parts = text.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    try {
      const header = JSON.parse(utf8(fromB64url(parts[0])));
      const payload = JSON.parse(utf8(fromB64url(parts[1])));
      if (!object(header) || !object(payload)) return null;
      return { header, payload, input: new TextEncoder().encode(parts[0] + '.' + parts[1]), signature: fromB64url(parts[2]) };
    } catch (_e) { return null; }
  }

  /** The key of a set by its id, only an Ed25519 key for signing. @param {any} jwks @param {string} kid */
  function keyOf(jwks, kid) {
    const keys = Array.isArray(jwks) ? jwks : jwks && Array.isArray(jwks.keys) ? jwks.keys : [];
    return keys.find((k) => object(k) && k.kid === kid && k.kty === 'OKP' && k.crv === 'Ed25519' && typeof k.x === 'string' && (!k.alg || k.alg === 'EdDSA') && (!k.use || k.use === 'sig')) || null;
  }

  /** Two values the same: a GUID in any case, a list of documents in any order, else as JSON. */
  function same(a, b) {
    if (typeof a === 'string' && typeof b === 'string') return a === b || (/^[0-9a-f-]{32,36}$/i.test(a) && a.toLowerCase() === b.toLowerCase());
    if (Array.isArray(a) && Array.isArray(b)) {
      const key = (x) => (object(x) ? `${String(x.guid || '').toLowerCase()}|${x.sha256 || ''}` : JSON.stringify(x));
      return a.length === b.length && a.map(key).sort().join('\n') === b.map(key).sort().join('\n');
    }
    return JSON.stringify(a) === JSON.stringify(b);
  }

  /**
   * Whether a JWS holds: the header exactly as agreed, the key by its id in the server's set, EdDSA over the first two parts, and the
   * payload about what the app knows: its version, its kind, the server's origin and each field in `expected.fields`.
   * 'valid', 'invalid' (with why: form, header, signature, kind, server, or the field's name), 'unknown-key', or 'unsupported' when
   * the browser has no Ed25519 in WebCrypto.
   * @param {string|Uint8Array|ArrayBuffer} text
   * @param {any} jwks the server's key set ({keys: [...]}) or its keys
   * @param {{kind: string, server?: string, fields?: Object<string, any>}} expected
   * @returns {Promise<{state: 'valid'|'invalid'|'unknown-key'|'unsupported', reason?: string, kid?: string, payload?: any}>}
   */
  async function verify(text, jwks, expected) {
    const jws = parse(text);
    if (!jws) return { state: 'invalid', reason: 'form' };
    const h = jws.header;
    if (Object.keys(h).sort().join(',') !== HEADER_KEYS.join(',') || h.alg !== 'EdDSA' || h.typ !== 'JOSE' || h.cty !== 'application/json' || typeof h.kid !== 'string' || !h.kid) return { state: 'invalid', reason: 'header' };
    const kid = h.kid;
    const key = keyOf(jwks, kid);
    if (!key) return { state: 'unknown-key', kid };
    let cryptoKey;
    try { cryptoKey = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: key.x }, { name: 'Ed25519' }, false, ['verify']); } catch (_e) { return { state: 'unsupported', kid }; }
    let ok = false;
    try { ok = await crypto.subtle.verify({ name: 'Ed25519' }, cryptoKey, jws.signature, jws.input); } catch (_e) { return { state: 'unsupported', kid }; }
    if (!ok) return { state: 'invalid', reason: 'signature', kid };
    const p = jws.payload;
    // The kind first, then the rest.
    if (!expected || p.kind !== expected.kind || !KINDS.includes(p.kind)) return { state: 'invalid', reason: 'kind', kid, payload: p };
    if (p.v !== 1 || typeof p.project_id !== 'string' || typeof p.signed_at !== 'string') return { state: 'invalid', reason: 'form', kid, payload: p };
    if (expected.server) {
      let a = '', b = '';
      // The scheme and the host, also for an address whose origin the URL standard leaves opaque.
      const where = (u) => { const x = new URL(String(u)); return x.protocol + '//' + x.host; };
      try { a = where(p.server); b = where(expected.server); } catch (_e) { a = ''; }
      if (!a || a !== b) return { state: 'invalid', reason: 'server', kid, payload: p };
    }
    for (const [field, want] of Object.entries(expected.fields || {})) {
      if (want === undefined) continue;
      if (!same(p[field], want)) return { state: 'invalid', reason: field, kid, payload: p };
    }
    return { state: 'valid', kid, payload: p };
  }

  /** The name of a verifikat's signature document, and of a version's (F268 a). */
  const names = {
    verification: (commentGuid) => `${String(commentGuid).toLowerCase()}.jws`,
    version: (documentId, versionIndex) => `${documentId}-v${versionIndex}.jws`,
  };

  return { parse, verify, keyOf, names, HEADER_KEYS, KINDS };
});
