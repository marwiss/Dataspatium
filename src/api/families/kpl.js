// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataregium's control-plan extension `/kpl/1.0` (KPL-5 and KPL-6, SA-271), as the server announces it in its capabilities
 * (`extensions.kpl {enabled, version, projects_url, properties_url, signature_url, signing_key_url, templates, roles}`):
 * - the caller's projects with its role in each (viewer, commenter, performer, contributor, editor, manager) and the template a
 *   project was made from;
 * - a control point's fields that BCF has no place for, read with their ETag and replaced with If-Match (412 when they changed
 *   meanwhile): measured value and unit, certificate number, plan version, the property requirements 1–11, the requirement
 *   references, method, stage, basis and documentation;
 * - the server's signature on a verifikat (a comment), made once by its author: Ed25519 over the `signed` text (RFC 8785's canonical
 *   JSON), checked here with WebCrypto against the server's published keys (`signing-key`, also retired ones). The check also
 *   compares what the text says with what the app sent: the comment, its SHA-256, the topic and the key. A browser without Ed25519 in
 *   WebCrypto says so instead of guessing.
 * - the server's signature on a container revision's status (Dataregium's ADR 0039, SA-353, `containers.revision_signature`): the
 *   same key signs a text of `kind: "container_revision_status"`, made by a manager once the revision is shared or published, and
 *   checked here the same way against the revision, its state and its files. One key signs two kinds of text, so the kind is checked
 *   before anything else: a text without `kind` is a verifikat (v1), and a verifikat's check refuses a text that names one.
 * Every request goes through api/families/opencde, with its token and the consent for the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/kpl', ['api/families/opencde'], (opencde) => {
    const DEFAULTS = {
      projects_url: '/kpl/1.0/projects',
      properties_url: '/kpl/1.0/projects/{project_id}/topics/{topic_id}/properties',
      signature_url: '/kpl/1.0/projects/{project_id}/topics/{topic_id}/comments/{comment_id}/signature',
      signing_key_url: '/kpl/1.0/signing-key',
    };
    const TEMPLATE = 'kontrollplan-pbl';
    const t = (k, p) => D.t(k, p);
    /** The roles a member may have; `performer` reaches only the topics assigned to it. */
    const ROLES = ['viewer', 'commenter', 'performer', 'contributor', 'editor', 'manager'];

    /** The extension when the server has it on, else null. @param {any} connector */
    async function extension(connector) {
      const caps = await opencde.capabilities(connector);
      const ext = caps && caps.extensions && caps.extensions.kpl;
      return ext && ext.enabled ? ext : null;
    }
    /** An address of the extension with its values filled in; only a path on the server itself. */
    function path(ext, field, values = {}) {
      const raw = ext && typeof ext[field] === 'string' && ext[field].startsWith('/') && !ext[field].startsWith('//') ? ext[field] : DEFAULTS[field];
      let out = raw;
      for (const [k, v] of Object.entries(values)) out = out.split('{' + k + '}').join(encodeURIComponent(String(v)));
      return out;
    }
    /**
     * The caller's projects and its role in each. @param {any} connector
     * @returns {Promise<{user: any, projects: Array<{project_id: string, name: string, role: string, template: string|null}>}>}
     */
    async function projects(connector) {
      const ext = await extension(connector);
      if (!ext) return { user: null, projects: [] };
      const data = await opencde.api(connector, path(ext, 'projects_url'));
      return { user: (data && data.user) || null, projects: Array.isArray(data && data.projects) ? data.projects : [] };
    }
    /** The caller's role in a project, or '' when the server has no extension or the project is not listed. */
    async function roleIn(connector, projectId) {
      const list = (await projects(connector)).projects;
      const hit = list.find((p) => p.project_id === projectId);
      return hit && ROLES.includes(hit.role) ? hit.role : '';
    }
    /**
     * A control point's fields on the server, with the ETag to replace them with. @param {any} connector @param {string} projectId @param {string} topicGuid
     * @returns {Promise<{properties: any, etag: string|null}|null>} null without the extension
     */
    async function properties(connector, projectId, topicGuid) {
      const ext = await extension(connector);
      if (!ext) return null;
      const got = await opencde.api(connector, path(ext, 'properties_url', { project_id: projectId, topic_id: topicGuid }), { withEtag: true });
      return { properties: (got.data && got.data.properties) || {}, etag: got.etag };
    }
    /**
     * Replace a control point's fields; `etag` from `properties`, so that a change made meanwhile is not overwritten (412).
     * @param {any} connector @param {string} projectId @param {string} topicGuid @param {any} props @param {string|null} etag
     */
    async function putProperties(connector, projectId, topicGuid, props, etag) {
      const ext = await extension(connector);
      if (!ext) return null;
      return opencde.api(connector, path(ext, 'properties_url', { project_id: projectId, topic_id: topicGuid }), { method: 'PUT', json: { properties: props }, headers: etag ? { 'If-Match': etag } : {} });
    }
    /**
     * The server signs a comment for its author, once (201; 403 for another, 409 when signed already). A server that signs a
     * comment on a topic labelled Kontrollplan when it comes in (SA-365) answers 409 at once: its signature is then read.
     */
    async function sign(connector, projectId, topicGuid, commentGuid) {
      const ext = await extension(connector);
      if (!ext) return null;
      const url = path(ext, 'signature_url', { project_id: projectId, topic_id: topicGuid, comment_id: commentGuid });
      try { return await opencde.api(connector, url, { method: 'POST' }); } catch (err) {
        if (err && err.status === 409) { const held = await signature(connector, projectId, topicGuid, commentGuid); if (held) return held; }
        throw err;
      }
    }
    /** A comment's signature, for every member; null while it is unsigned (404). */
    async function signature(connector, projectId, topicGuid, commentGuid) {
      const ext = await extension(connector);
      if (!ext) return null;
      try { return await opencde.api(connector, path(ext, 'signature_url', { project_id: projectId, topic_id: topicGuid, comment_id: commentGuid })); } catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /** The server's public signing keys, the retired ones too. @returns {Promise<Array<{key_id: string, algorithm: string, public_key: string, active: boolean}>>} */
    async function keys(connector) {
      const ext = await extension(connector);
      if (!ext) return [];
      const data = await opencde.api(connector, path(ext, 'signing_key_url'));
      return Array.isArray(data && data.keys) ? data.keys : [];
    }

    // ---- the fields of a control point ---------------------------------------------------------------------------------------
    const clip = (v, n) => String(v === null || v === undefined ? '' : v).trim().slice(0, n);
    /**
     * A row of the plan (data/control-plan) as the server's control point fields, only those with a value; the measured value from
     * the latest verification whose value is a number, and the certificate of the person who checks (the organisation).
     * @param {any} p @param {any[]} [organisation] @param {(key: string) => string} [word] a code in words (method, documentation)
     */
    function propertiesOf(p, organisation = [], word = (k) => k) {
      const out = {};
      if (p.properties && p.properties.length) out.requirements = p.properties.slice(0, 11);
      if (p.requirementRef) out.requirement_refs = [{ source: clip(p.requirementRef.regulation, 200), section: clip(String(p.requirementRef.paragraph || '').replace(/[_-]/g, ':'), 200), version: clip(p.requirementRef.inForce, 100) }];
      else if (p.requirement) out.requirement_refs = [{ source: clip(p.requirement, 200), section: '', version: '' }];
      if (p.method) out.method = clip(word('method:' + p.method), 200);
      if (p.stage) out.stage = clip(p.stage, 200);
      if (p.basis) out.basis = clip(p.basis, 4000);
      if (p.documentation) out.documentation = clip(word('doc:' + p.documentation), 4000);
      const measured = (p.verifications || []).slice().reverse().find((v) => v.value && Number.isFinite(Number(String(v.value).replace(',', '.'))));
      if (measured) out.measured_value = { value: Number(String(measured.value).replace(',', '.')), unit: clip(measured.unit, 40) };
      const norm = (s) => String(s || '').trim().toLowerCase();
      const person = organisation.find((x) => x.certificate && p.who && (norm(x.name) === norm(p.who) || (x.initials && norm(x.initials) === norm(p.who))));
      if (person) out.certificate_number = clip(person.certificate, 200);
      return out;
    }

    // ---- the signature ------------------------------------------------------------------------------------------------------
    const fromB64url = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(s).length % 4)) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
    const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    /** The SHA-256 of a text's UTF-8 bytes, in hex. @param {string} text */
    async function sha256(text) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)))); }
    /**
     * Whether a signature holds: the server's key by its id, Ed25519 over the `signed` text, and the text about what the app sent
     * (`expected`: the comment's guid and SHA-256, the topic). 'valid', 'invalid' (with why), 'unknown-key', or 'unsupported' when the
     * browser has no Ed25519 in WebCrypto.
     * @param {{key_id: string, algorithm: string, signed: string, signature: string}} sig @param {any[]} keyList
     * `expected.kind` names the kind of text; without it the text must be a verifikat, which names none.
     * @param {{kind?: string, commentGuid?: string, commentSha256?: string, topicGuid?: string}} [expected]
     * @returns {Promise<{state: 'valid'|'invalid'|'unknown-key'|'unsupported', reason?: string, signed?: any}>}
     */
    async function verify(sig, keyList, expected = {}) {
      if (!sig || sig.algorithm !== 'Ed25519' || typeof sig.signed !== 'string' || typeof sig.signature !== 'string') return { state: 'invalid', reason: 'form' };
      const key = keyList.find((k) => k.key_id === sig.key_id && k.algorithm === 'Ed25519');
      if (!key) return { state: 'unknown-key' };
      let cryptoKey;
      try { cryptoKey = await crypto.subtle.importKey('raw', fromB64url(key.public_key), { name: 'Ed25519' }, false, ['verify']); } catch (_err) { return { state: 'unsupported' }; }
      let ok = false;
      try { ok = await crypto.subtle.verify({ name: 'Ed25519' }, cryptoKey, fromB64url(sig.signature), new TextEncoder().encode(sig.signed)); } catch (_err) { return { state: 'unsupported' }; }
      if (!ok) return { state: 'invalid', reason: 'signature' };
      let signed;
      try { signed = JSON.parse(sig.signed); } catch (_err) { return { state: 'invalid', reason: 'form' }; }
      if (!signed || typeof signed !== 'object' || Array.isArray(signed)) return { state: 'invalid', reason: 'form' };
      // The kind first: a signature over another kind of text never counts as this one (ADR 0039).
      if ((expected.kind || null) !== (signed.kind === undefined ? null : signed.kind)) return { state: 'invalid', reason: 'kind', signed };
      if (signed.key_id !== sig.key_id) return { state: 'invalid', reason: 'key', signed };
      if (expected.commentGuid && String(signed.comment_guid).toLowerCase() !== String(expected.commentGuid).toLowerCase()) return { state: 'invalid', reason: 'comment', signed };
      if (expected.topicGuid && String(signed.topic_guid).toLowerCase() !== String(expected.topicGuid).toLowerCase()) return { state: 'invalid', reason: 'topic', signed };
      if (expected.commentSha256 && signed.comment_sha256 !== expected.commentSha256) return { state: 'invalid', reason: 'text', signed };
      return { state: 'valid', signed };
    }

    // ---- a container revision's status, signed (ADR 0039) ----------------------------------------------------------------------
    const REVISION_KIND = 'container_revision_status';
    /**
     * Whether the server signs container revisions, and where its keys are: {url(project, doc, revision), keysUrl}, or null.
     * @param {any} connector
     */
    async function revisionSigning(connector) {
      const c = await opencde.containersOf(connector);
      if (!c || !c.revisionSignature) return null;
      const keysUrl = String(c.signingKeyUrl || DEFAULTS.signing_key_url);
      // Only a path from the capabilities, never another server.
      if (!keysUrl.startsWith('/') || keysUrl.startsWith('//')) return null;
      // The address the capabilities name (revision_signature_url), else the container's own followed by the revision.
      const url = (project, doc, revision) => (c.revisionSignatureUrl ? c.url('revisionSignature', project, doc).replace('{revision_id}', encodeURIComponent(revision))
        : `${c.url('one', project, doc)}/revisions/${encodeURIComponent(revision)}/signature`);
      return { keysUrl, url };
    }
    /** A manager has the server sign a shared or published revision's status (201; 403 for another, 409 when signed in that state). */
    async function signRevision(connector, project, documentId, revisionId) {
      const s = await revisionSigning(connector);
      if (!s) throw new Error(t('cde.signature.none'));
      return opencde.api(connector, s.url(project, documentId, revisionId), { method: 'POST' });
    }
    /** A revision's latest signature, for every member who sees it; null while unsigned (404) or on a server that does not sign. */
    async function revisionSignature(connector, project, documentId, revisionId) {
      const s = await revisionSigning(connector);
      if (!s) return null;
      try { return await opencde.api(connector, s.url(project, documentId, revisionId)); } catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /** The keys that sign the revisions (the same as the verifikat's), the retired ones too. */
    async function revisionKeys(connector) {
      const s = await revisionSigning(connector);
      if (!s) return [];
      const data = await opencde.api(connector, s.keysUrl);
      return Array.isArray(data && data.keys) ? data.keys : [];
    }
    /**
     * Whether a revision's signature holds: the key, Ed25519, the kind and its version, and the text about the revision the app
     * reads (`expected`: the container, the revision and, when given, its files' SHA-256 in order). The state it signed is in
     * `signed.state`, the status in `signed.status`.
     * @param {any} sig @param {any[]} keyList @param {{documentId?: string, revisionId?: string, files?: Array<{sha256: string}>}} [expected]
     */
    async function verifyRevision(sig, keyList, expected = {}) {
      const got = await verify(sig, keyList, { kind: REVISION_KIND });
      if (got.state !== 'valid') return got;
      const s = got.signed;
      if (s.v !== 1) return { state: 'invalid', reason: 'form', signed: s };
      if (expected.documentId && String(s.document_id) !== String(expected.documentId)) return { state: 'invalid', reason: 'container', signed: s };
      if (expected.revisionId && String(s.revision_id) !== String(expected.revisionId)) return { state: 'invalid', reason: 'revision', signed: s };
      if (Array.isArray(expected.files) && expected.files.length) {
        const theirs = Array.isArray(s.files) ? s.files.map((f) => String((f && f.sha256) || '').toLowerCase()) : [];
        const ours = expected.files.map((f) => String((f && f.sha256) || '').toLowerCase());
        if (ours.some((x) => x && !theirs.includes(x))) return { state: 'invalid', reason: 'files', signed: s };
      }
      return { state: 'valid', signed: s };
    }

    return { TEMPLATE, ROLES, REVISION_KIND, extension, projects, roleIn, properties, putProperties, sign, signature, keys, propertiesOf, sha256, verify, revisionSigning, signRevision, revisionSignature, revisionKeys, verifyRevision };
  });
})();
