// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the server's signatures in open standards (F266 d, SA-363, SA-364, api/jws): a compact JWS with EdDSA over Ed25519 and
 * the server's keys as a JWK set. The header is exactly the agreed one, the key is found by its id, the kind is checked before the
 * rest, and every field the app knows must match. Keys made here; nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const SKIPPED = 'skipped: this browser has no Ed25519 in WebCrypto';
  const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const text = (s) => b64url(new TextEncoder().encode(s));
  const jcs = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(jcs).join(',') + ']' : '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}');
  const ready = () => new Promise((resolve, reject) => D.ensure(['families'], resolve).catch(reject));
  const SHA = 'a'.repeat(64);
  const VERIFIKAT = { v: 1, kind: 'control_plan_verification', server: 'https://cde.example', project_id: 'p1', signed_at: '2026-12-06T10:00:00Z', topic_guid: '11111111-2222-4333-8444-555555555555', comment_guid: '66666666-7777-4888-9999-000000000000', author: 'TE', author_id: 'te', date: '2026-12-06T09:59:00Z', comment_sha256: SHA, viewpoint_guid: null, documents: [{ guid: 'd2', sha256: 'b'.repeat(64) }, { guid: 'd1', sha256: 'c'.repeat(64) }], topic_status: 'Godkänd', labels: ['Kontrollplan'] };

  /** A key pair, its JWK set and a signer of compact JWS, or null without Ed25519. */
  async function server(kid = 'k-2026') {
    let pair;
    try { pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); } catch (_e) { return null; }
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const jwks = { keys: [{ kty: 'OKP', crv: 'Ed25519', x: jwk.x, kid, use: 'sig', alg: 'EdDSA' }] };
    const sign = async (payload, header = { alg: 'EdDSA', kid, typ: 'JOSE', cty: 'application/json' }) => {
      const input = text(jcs(header)) + '.' + text(typeof payload === 'string' ? payload : jcs(payload));
      return input + '.' + b64url(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(input)));
    };
    return { jwks, sign };
  }

  test('jws: a verifikat\'s signature holds with the agreed header, its key and what the app knows; any other header, key, kind or field does not (F266 d)', async (assert) => {
    await ready();
    const jws = D.require('api/jws');
    const s = await server();
    if (!s) return SKIPPED;
    const expected = { kind: 'control_plan_verification', server: 'https://cde.example/bcf/3.0', fields: { project_id: 'p1', topic_guid: VERIFIKAT.topic_guid.toUpperCase(), comment_guid: VERIFIKAT.comment_guid, comment_sha256: SHA, documents: [{ guid: 'd1', sha256: 'c'.repeat(64) }, { guid: 'd2', sha256: 'b'.repeat(64) }] } };
    const good = await s.sign(VERIFIKAT);
    const ok = await jws.verify(good, s.jwks, expected);
    assert.deepEqual([ok.state, ok.kid, ok.payload.author_id], ['valid', 'k-2026', 'te'], JSON.stringify(ok));
    assert.equal((await jws.verify(new TextEncoder().encode(good), s.jwks.keys, expected)).state, 'valid', 'as bytes and with the keys as a list');
    const refused = async (got, reason, label) => { const r = await got; assert.deepEqual([r.state, r.reason], ['invalid', reason], label + ': ' + JSON.stringify([r.state, r.reason])); };
    // The header: exactly the agreed fields, nothing that names another key.
    await refused(jws.verify(await s.sign(VERIFIKAT, { alg: 'EdDSA', kid: 'k-2026', typ: 'JOSE', cty: 'application/json', jku: 'https://elsewhere.example/keys' }), s.jwks, expected), 'header', 'a header naming another key set');
    await refused(jws.verify(await s.sign(VERIFIKAT, { alg: 'none', kid: 'k-2026', typ: 'JOSE', cty: 'application/json' }), s.jwks, expected), 'header', 'alg none');
    // The signature over the first two parts.
    const [h, , sig] = good.split('.');
    await refused(jws.verify(`${h}.${text(jcs(Object.assign({}, VERIFIKAT, { topic_status: 'Ny' })))}.${sig}`, s.jwks, expected), 'signature', 'a changed payload');
    // The kind first: a version's signature never stands for a verifikat.
    await refused(jws.verify(await s.sign(Object.assign({}, VERIFIKAT, { kind: 'container_version' })), s.jwks, expected), 'kind', 'another kind');
    await refused(jws.verify(good, s.jwks, Object.assign({}, expected, { kind: 'container_version' })), 'kind', 'checked as another kind');
    await refused(jws.verify(await s.sign(Object.assign({}, VERIFIKAT, { v: 2 })), s.jwks, expected), 'form', 'another version of the text');
    await refused(jws.verify(await s.sign(Object.assign({}, VERIFIKAT, { server: 'https://elsewhere.example' })), s.jwks, expected), 'server', 'another server');
    await refused(jws.verify(await s.sign(Object.assign({}, VERIFIKAT, { comment_guid: 'x' })), s.jwks, expected), 'comment_guid', 'another comment');
    await refused(jws.verify(await s.sign(Object.assign({}, VERIFIKAT, { comment_sha256: 'd'.repeat(64) })), s.jwks, expected), 'comment_sha256', 'another text');
    await refused(jws.verify(await s.sign(Object.assign({}, VERIFIKAT, { documents: [{ guid: 'd1', sha256: 'e'.repeat(64) }, { guid: 'd2', sha256: 'b'.repeat(64) }] })), s.jwks, expected), 'documents', 'another attachment');
    // An unknown key, a key of another kind, and what is not a JWS.
    const other = await server('k-old');
    assert.equal((await jws.verify(await other.sign(VERIFIKAT), s.jwks, expected)).state, 'unknown-key', 'a key not in the set');
    assert.equal((await jws.verify(good, { keys: [Object.assign({}, s.jwks.keys[0], { crv: 'X25519' })] }, expected)).state, 'unknown-key', 'not an Ed25519 key');
    assert.equal((await jws.verify(good, { keys: other.jwks.keys.concat([Object.assign({}, other.jwks.keys[0], { kid: 'k-2026' })]) }, expected)).reason, 'signature', 'the right id on another key');
    for (const bad of ['', 'a.b', 'a.b.c.d', '!!.??.**', `${h}..${sig}`, `${text('[1]')}.${text('{}')}.${sig}`]) assert.equal((await jws.verify(bad, s.jwks, expected)).reason, 'form', JSON.stringify(bad));
    assert.deepEqual([jws.names.verification('ABC'), jws.names.version('doc-1', 3)], ['abc.jws', 'doc-1-v3.jws']);
    return 'ok';
  }, 30000);

  test('jws: a version\'s signature holds for its kind and project; the retired key in the set still checks an older one', async (assert) => {
    await ready();
    const jws = D.require('api/jws');
    const s = await server('k-new');
    const old = await server('k-old');
    if (!s || !old) return SKIPPED;
    const set = { keys: s.jwks.keys.concat(old.jwks.keys) };
    const version = { v: 1, kind: 'container_version', server: 'https://cde.example', project_id: 'p1', signed_at: '2026-12-06T10:00:00Z', document_id: 'doc-1', version_index: 3, file_sha256: SHA, state: 'shared', previous: null };
    const expected = { kind: 'container_version', server: 'https://cde.example', fields: { project_id: 'p1' } };
    assert.equal((await jws.verify(await s.sign(version), set, expected)).state, 'valid');
    assert.equal((await jws.verify(await old.sign(version), set, expected)).state, 'valid', 'signed with the retired key');
    assert.equal((await jws.verify(await s.sign(Object.assign({}, version, { project_id: 'p2' })), set, expected)).reason, 'project_id');
    return 'ok';
  }, 30000);
})();
