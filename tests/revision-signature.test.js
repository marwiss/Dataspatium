// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the server's signature on a container revision's status (Dataregium's ADR 0039, SA-353, api/families/kpl): one key
 * signs two kinds of text, so the kind is checked before anything else. A text of `kind: "container_revision_status"` holds for
 * its revision, its container and its files; a verifikat's check refuses it, and a revision's check refuses a verifikat (a text
 * without `kind`), a text of another version, another revision, another container or other files. Keys made here; nothing goes
 * to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const SKIPPED = 'skipped: this browser has no Ed25519 in WebCrypto';
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ready = () => new Promise((resolve, reject) => D.ensure(['families'], resolve).catch(reject));
  /** A key pair and the server's list of keys, or null without Ed25519. */
  async function server() {
    let pair;
    try { pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); } catch (_e) { return null; }
    const keys = [{ key_id: 'k1', algorithm: 'Ed25519', public_key: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)), active: true }];
    const sign = async (obj) => {
      const text = JSON.stringify(obj);
      return { key_id: 'k1', algorithm: 'Ed25519', signed: text, signature: b64url(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(text))), signed_at: '2026-12-06T08:00:00Z' };
    };
    return { keys, sign };
  }
  const SHA = 'b'.repeat(64);
  const REVISION = { kind: 'container_revision_status', v: 1, server: 'https://cde.example', project_id: 'p1', document_id: 'd1', information_id: 'PRJ-ARK-M-0001', revision_id: 'r2', revision_number: 2, code: 'C01', status: 'A1', state: 'published', version_index: 4, files: [{ file_name: 'ark.ifc', sha256: SHA }], user: { id: 'ansvarig', name: 'Ansvarig' }, key_id: 'k1', signed_at: '2026-12-06T08:00:00Z' };

  test('revision signature: a revision\'s status holds for its revision, container and files; the kind is checked first, so a verifikat and a revision\'s text never stand for each other (ADR 0039)', async (assert) => {
    await ready();
    const kpl = D.require('api/families/kpl');
    const s = await server();
    if (!s) return SKIPPED;
    const expected = { documentId: 'd1', revisionId: 'r2', files: [{ sha256: SHA }] };
    const good = await s.sign(REVISION);
    const ok = await kpl.verifyRevision(good, s.keys, expected);
    assert.equal(ok.state, 'valid', JSON.stringify(ok));
    assert.deepEqual([ok.signed.status, ok.signed.state, ok.signed.user.name], ['A1', 'published', 'Ansvarig'], 'the status, the state and who');
    // The same signature read as a verifikat: refused on its kind.
    const asVerifikat = await kpl.verify(good, s.keys, {});
    assert.deepEqual([asVerifikat.state, asVerifikat.reason], ['invalid', 'kind'], 'a verifikat\'s check refuses a text that names a kind');
    // A verifikat (no kind) read as a revision's status: refused on its kind.
    const verifikat = await s.sign({ comment_guid: 'c1', comment_sha256: SHA, topic_guid: 't1', key_id: 'k1', signed_at: '2026-12-06T08:00:00Z' });
    assert.equal((await kpl.verify(verifikat, s.keys, { commentGuid: 'c1' })).state, 'valid', 'a verifikat still holds as one');
    const asRevision = await kpl.verifyRevision(verifikat, s.keys, expected);
    assert.deepEqual([asRevision.state, asRevision.reason], ['invalid', 'kind'], 'a revision\'s check refuses a verifikat');
    const refused = async (patch, exp, reason, label) => {
      const got = await kpl.verifyRevision(await s.sign(Object.assign({}, REVISION, patch)), s.keys, exp || expected);
      assert.deepEqual([got.state, got.reason], ['invalid', reason], label + ': ' + JSON.stringify(got).slice(0, 200));
    };
    await refused({ kind: 'something_else' }, null, 'kind', 'another kind');
    await refused({ v: 2 }, null, 'form', 'another version of the text');
    await refused({ revision_id: 'r1' }, null, 'revision', 'another revision');
    await refused({ document_id: 'd2' }, null, 'container', 'another container');
    await refused({ files: [{ file_name: 'ark.ifc', sha256: 'c'.repeat(64) }] }, null, 'files', 'other files');
    await refused({ key_id: 'k2' }, null, 'key', 'another key in the text');
    // A changed text after signing, an unknown key and a broken form.
    const tampered = Object.assign({}, good, { signed: good.signed.replace('"A1"', '"A2"') });
    assert.deepEqual([(await kpl.verifyRevision(tampered, s.keys, expected)).state, (await kpl.verifyRevision(tampered, s.keys, expected)).reason], ['invalid', 'signature'], 'a changed status breaks the signature');
    assert.equal((await kpl.verifyRevision(Object.assign({}, good, { key_id: 'k9' }), s.keys, expected)).state, 'unknown-key');
    assert.deepEqual([(await kpl.verifyRevision(await s.sign([1, 2]), s.keys, expected)).state], ['invalid'], 'an array is no text of the server\'s');
    return 'ok';
  });
})();
