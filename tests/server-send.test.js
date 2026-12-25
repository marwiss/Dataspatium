// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for writing to a pinned OpenCDE server from Hantera (ui/datasets/server-send, the containers of api/families/opencde):
 * a dataset dropped on a folder of a server with information containers becomes a new container at that path, through the review,
 * with its file in the Documents API's parts and the person's token; the row's snabbmeny follows the container's actions; a change of
 * the metadata and a revision's move go under If-Match, a stale ETag is refused; the dataset goes back as the next version built on
 * the one it was fetched as; a server without containers uses the Documents API's own page. Against a mocked server under
 * D.net.virtual; the requests themselves are seen through a spy on api/http. The boundary list per team, the decision on a revision
 * and the status per element (PLAN 11) against the forms Dataregium gave (SA-388). Nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const places = D.require('platform/storage/places');
  const datasets = D.require('data/datasets');
  const http = D.require('api/http');
  const BASE = 'dataspatium-asset://serverwrite/one';
  const BASE2 = 'dataspatium-asset://serverwrite-plain/two';
  const P1 = 'bbbbbbbb-1111-4222-8333-555555555555';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const made = []; const pinned = []; const conns = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const fakePopup = (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const json = (data, extra) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {});
  /** The requests to the servers, in order; the provider reads the last one for its method, headers and body. */
  const seen = [];
  const last = () => seen[seen.length - 1] || { method: 'GET', headers: {}, body: '' };
  const bodyOf = (req) => { try { return JSON.parse(String(req.body || '{}')); } catch (_e) { return {}; } };
  const srv = { n: 0, containers: new Map(), parts: [], models: new Map(), reqs: new Map(), applies: new Map(), orgReqs: new Map(), handover: { state: 'open', actions: ['close'], etag: 1 } };
  const ext = { enabled: true, parts: ['list', 'template', 'update', 'create', 'versions', 'transitions', 'revisions', 'journal', 'information_models', 'requirements', 'organisations', 'handover', 'requirement_ids'], states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', template_url: '/documents/1.0/projects/{project_id}/container-template', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}', requirements_url: '/documents/1.0/projects/{project_id}/information-requirements', requirement_url: '/documents/1.0/projects/{project_id}/information-requirements/{requirement_id}', container_requirements_url: '/documents/1.0/projects/{project_id}/containers/{document_id}/requirements', organisations_url: '/documents/1.0/organisations', organisation_url: '/documents/1.0/organisations/{organisation_id}', organisation_requirements_url: '/documents/1.0/organisations/{organisation_id}/information-requirements', organisation_requirement_url: '/documents/1.0/organisations/{organisation_id}/information-requirements/{requirement_id}', organisation_requirement_ids_url: '/documents/1.0/organisations/{organisation_id}/information-requirements/{requirement_id}/ids', project_organisation_url: '/documents/1.0/projects/{project_id}/organisation', handover_url: '/documents/1.0/projects/{project_id}/handover', asset_information_url: '/documents/1.0/organisations/{organisation_id}/assets/{asset_id}/information', revision_signature: true, revision_signature_url: '/documents/1.0/projects/{project_id}/containers/{document_id}/revisions/{revision_id}/signature', signing_key_url: '/documents/1.0/signing-key' };
  /** The server's signing key (ADR 0039): Ed25519 where this browser has it in WebCrypto, otherwise none, and a signature of zeros. */
  const signer = { pair: undefined, sigs: new Map() };
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function keyPair() {
    if (signer.pair === undefined) { try { signer.pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); } catch (_e) { signer.pair = null; } }
    return signer.pair;
  }
  /** The server signs a revision's status as ADR 0039 has it: the kind first, the revision, its files and the user. */
  async function signRevision(c) {
    const pair = await keyPair();
    const text = JSON.stringify({ kind: 'container_revision_status', v: 1, server: 'serverwrite', project_id: P1, document_id: c.document_id, information_id: c.information_id, revision_id: 'r1', revision_number: 1, code: c.revision.code, status: 'S2', state: c.revision.state, version_index: c.latest_version ? c.latest_version.version_index : null, files: [{ file_name: 'rum.csv', sha256: 'a'.repeat(64) }], user: { id: 'provare', name: 'Provare' }, key_id: 'k1', signed_at: '2026-12-06T08:00:00Z' });
    const signature = pair ? b64url(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(text))) : b64url(new Uint8Array(64));
    return { key_id: 'k1', algorithm: 'Ed25519', signed: text, signature, signed_at: '2026-12-06T08:00:00Z' };
  }
  const qetagOf = (q) => `"q${q.etag}"`;
  const metagOf = (m) => `"m${m.etag}"`;
  const template = { identifier: { delimiter: '-', fields: [{ name: 'project', title: 'Projekt', codes: [{ code: 'PRJ', title: 'Provprojektet' }] }, { name: 'type', title: 'Typ', codes: [{ code: 'T', title: 'Tabell' }] }, { name: 'number', title: 'Number', digits: 4 }] }, status_codes: [], container_types: [] };
  const etagOf = (c) => `"e${c.etag}"`;
  const uploadOf = (id) => ({ documents_to_upload: [{ session_file_id: 'file', upload_file_parts: [{ url: `${BASE}/up/${id}/part`, http_method: 'PUT', include_authorization: true, content_range_start: 0, content_range_end: 999999 }], upload_completion: { url: `${BASE}/up/${id}/done` } }] });
  function server(base, withContainers) {
    return (url) => {
      const req = last();
      const rest = url.startsWith(base) ? url.slice(base.length) : new URL(url).pathname;
      const path = rest.split('?')[0] || '/';
      const method = String(req.method || 'GET').toUpperCase();
      const ifMatch = (req.headers || {})['If-Match'];
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: base + '/foundation/oauth2/auth', oauth2_token_url: base + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/.well-known/dataregium') return Promise.resolve(withContainers ? json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: ext } }) : json({ message: 'Not Found' }, { status: 404 }));
      if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: P1, name: 'Skrivprojektet' }]));
      if (!withContainers && path === '/documents/1.0/document-versions') return Promise.resolve(srv.plainLatest ? json({ versions: [{ document_id: 'doc77', version_index: srv.plainLatest, version_number: String(srv.plainLatest) }] }) : json({ message: 'Not Found' }, { status: 404 }));
      if (!withContainers) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
      // Organisations (Dataregium's d3): the person's, and one's OIR and AIR under If-Match.
      if (path === '/documents/1.0/organisations') return Promise.resolve(json([{ organisation_id: 'o1', name: 'Fastighetsbolaget', description: '', role: 'manager', assets: [{ asset_id: 'a1', name: 'Kvarteret Linden', description: '' }], actions: ['requirements'] }]));
      if (path === '/documents/1.0/organisations/o1/information-requirements' && method === 'POST') {
        const b = bodyOf(req);
        // An organisation's IDS requirement holds its own file (SA-376): naming a container is refused, the file comes after.
        if (b.check && b.check.kind === 'ids' && b.check.ids_document_id) return Promise.resolve(json({ code: 'invalid', field: 'check', message: 'no ids container' }, { status: 400 }));
        if (b.check && b.check.kind === 'ids') b.check = { kind: 'ids', ids_file: null };
        const q = Object.assign({ requirement_id: 'o' + (srv.orgReqs.size + 1), organisation: { organisation_id: 'o1', name: 'Fastighetsbolaget' }, asset: b.asset_id ? { asset_id: b.asset_id, name: 'Kvarteret Linden' } : null, file_types: ['ifc'], retired_at: null, actions: ['update', 'retire'], etag: 1 }, b);
        srv.orgReqs.set(q.requirement_id, q);
        return Promise.resolve(json(q, { status: 201, headers: { ETag: qetagOf(q) } }));
      }
      // What the asset a1 has been handed over (K17), and its file.
      if (path === '/documents/1.0/organisations/o1/assets/a1/information') return Promise.resolve(json([{ project: { project_id: P1, name: 'Skrivprojektet', closed_at: '2026-12-05T02:00:00Z' }, document_id: 'h1', information_id: 'PRJ-T-001', title: 'Rumstabell', container_type: 'T', revision_number: 1, code: 'P01', version_index: 1, handed_over_at: '2026-12-05T02:00:00Z', file: { file_name: 'rum.csv', size_in_bytes: 14, sha256: 'x' }, links: { download: 'https://elsewhere.example/x' } }]));
      if (path === '/documents/1.0/organisations/o1/assets/a1/information/h1/download') return Promise.resolve({ kind: 'text', data: 'rum,yta\nA,12\n' });
      if (path === '/documents/1.0/organisations/o1/information-requirements') return Promise.resolve(json(Array.from(srv.orgReqs.values()).filter((q) => !q.retired_at)));
      const oi = path.match(/^\/documents\/1\.0\/organisations\/o1\/information-requirements\/([^/]+)\/ids$/);
      if (oi) {
        const q = srv.orgReqs.get(oi[1]);
        if (!q) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
        if (method === 'GET') return Promise.resolve(q.idsBytes ? { kind: 'text', data: q.idsBytes } : json({ message: 'no IDS file' }, { status: 404 }));
        if (ifMatch !== qetagOf(q)) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: ifMatch ? 412 : 428 }));
        q.idsBytes = new TextDecoder().decode(req.body);
        const cd = String((req.headers || {})['Content-Disposition'] || ''); const star = cd.match(/filename\*=UTF-8''([^;]+)/);
        q.check = { kind: 'ids', ids_file: { name: star ? decodeURIComponent(star[1]) : (cd.match(/filename="([^"]*)"/) || [])[1], sha256: 'ab', size: req.body.byteLength, uploaded_at: '2026-12-07T12:00:00Z' } };
        q.etag++;
        return Promise.resolve(json(q, { headers: { ETag: qetagOf(q) } }));
      }
      const oq = path.match(/^\/documents\/1\.0\/organisations\/o1\/information-requirements\/([^/]+)$/);
      if (oq) {
        const q = srv.orgReqs.get(oq[1]);
        if (!q) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
        if (method === 'GET') return Promise.resolve(json(q, { headers: { ETag: qetagOf(q) } }));
        if (ifMatch !== qetagOf(q)) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: ifMatch ? 412 : 428 }));
        if (method === 'PATCH') { Object.assign(q, bodyOf(req)); q.etag++; return Promise.resolve(json(q, { headers: { ETag: qetagOf(q) } })); }
        if (method === 'DELETE') { q.retired_at = '2026-12-03T12:00:00Z'; return Promise.resolve({ kind: 'text', data: '', status: 204 }); }
      }
      const root = `/documents/1.0/projects/${P1}/`;
      // The closing and handover to operation (Dataregium's 10 e, K17): GET with its ETag, POST by a manager under If-Match.
      if (path === root + 'handover') {
        const hv = srv.handover;
        const view = () => json(Object.assign({ closed_at: null, closed_by: null, retain_until: null, reason: null, asset_id: 'a1', model_id: null, handed_over: [], not_handed_over: [] }, hv), { headers: { ETag: '"h' + hv.etag + '"' } });
        if (method === 'POST') {
          if (!ifMatch) return Promise.resolve(json({ code: 'precondition_required', message: 'If-Match' }, { status: 428 }));
          if (ifMatch !== '"h' + hv.etag + '"') return Promise.resolve(json({ code: 'precondition_failed', field: 'If-Match', message: 'stale' }, { status: 412 }));
          const b = bodyOf(req);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.retain_until)) || String(b.retain_until) < '2026-01-01') return Promise.resolve(json({ code: 'validation_error', field: 'retain_until', message: 'date' }, { status: 400 }));
          const all = Array.from(srv.containers.values());
          const pub = all.filter((c) => c.revision && c.revision.state === 'published');
          Object.assign(hv, { state: 'closed', closed_at: '2026-12-05T02:00:00Z', closed_by: 'forvaltaren', retain_until: b.retain_until, reason: b.reason || null, model_id: b.model_id || null, actions: [], etag: hv.etag + 1,
            handed_over: pub.map((c) => ({ document_id: c.document_id, information_id: c.information_id, title: c.title, revision_number: c.revision.number, code: c.revision.code })),
            not_handed_over: all.filter((c) => !pub.includes(c)).map((c) => ({ document_id: c.document_id, information_id: c.information_id, title: c.title, state: c.revision ? c.revision.state : 'wip' })) });
          for (const c of all) c.handover_state = 'closed';
        }
        return Promise.resolve(view());
      }
      if (path === root + 'container-template') return Promise.resolve(json(template, { headers: { ETag: '"t1"' } }));
      if (path === root + 'containers' && method === 'POST') {
        const b = bodyOf(req);
        const id = 'c' + (++srv.n);
        const f = b.fields || {};
        const c = { document_id: id, information_id: f.project ? [f.project, f.type, f.number].join('-') : null, fields: f, title: b.title, description: '', path: b.path || '/', team: null, latest_version: null, revision: { revision_id: 'r1', number: 1, code: '', status: '', state: 'wip' }, actions: ['update', 'upload', 'share'], etag: 1 };
        srv.containers.set(id, c);
        return Promise.resolve(json({ container: c, upload: b.file ? uploadOf(id) : undefined }, { status: 201 }));
      }
      if (path === root + 'containers') return Promise.resolve(json(Array.from(srv.containers.values())));
      // Information requirements (Dataregium's step 10 d2): the project's list, one under If-Match, and a container's.
      if (path === root + 'information-requirements' && method === 'POST') {
        const b = bodyOf(req);
        if (Array.from(srv.reqs.values()).some((q) => q.code === b.code)) return Promise.resolve(json({ code: 'conflict', field: 'code', message: 'taken' }, { status: 409 }));
        const q = Object.assign({ requirement_id: 'q' + (srv.reqs.size + 1), team: null, description: '', file_types: ['ifc'], container_types: [], classifications: [], retired: false, actions: ['update', 'retire'], etag: 1 }, b);
        srv.reqs.set(q.requirement_id, q);
        return Promise.resolve(json(q, { status: 201, headers: { ETag: qetagOf(q) } }));
      }
      if (path === root + 'information-requirements') return Promise.resolve(json(Array.from(srv.reqs.values()).filter((q) => !q.retired)));
      const rq = path.match(/^\/documents\/1\.0\/projects\/[^/]+\/information-requirements\/([^/]+)$/);
      if (rq) {
        const q = srv.reqs.get(rq[1]);
        if (!q) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
        if (method === 'GET') return Promise.resolve(json(q, { headers: { ETag: qetagOf(q) } }));
        if (ifMatch !== qetagOf(q)) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: ifMatch ? 412 : 428 }));
        if (method === 'PATCH') { Object.assign(q, bodyOf(req)); q.etag++; return Promise.resolve(json(q, { headers: { ETag: qetagOf(q) } })); }
        if (method === 'DELETE') { q.retired = true; return Promise.resolve({ kind: 'text', data: '', status: 204 }); }
      }
      const cr = path.match(/^\/documents\/1\.0\/projects\/[^/]+\/containers\/([^/]+)\/requirements(?:\/([^/]+))?$/);
      if (cr) {
        const c = srv.containers.get(cr[1]);
        const view = () => json({ revision: { number: c.revision.number, code: c.revision.code, state: c.revision.state }, frozen: c.revision.state !== 'wip', requirements: Array.from(srv.reqs.values()).filter((q) => !q.retired).map((q) => { const a = srv.applies.get(c.document_id + q.requirement_id); return { requirement_id: q.requirement_id, level: q.level, code: q.code, title: q.title, check: q.check, source: 'scope', applies: a ? a.applies : true, reason: a ? a.reason : null, status: 'failed', detail: q.check && q.check.kind === 'detaljplan_natspec' ? 'stop: DP-Krav-0002 (an object); warning: DP-Krav-0013 (9f0c1d2e-0000-4000-8000-000000000001); and 3 more' : '2 issues', version_index: 2 }; }) }, { headers: { ETag: '"r' + c.etag + '"' } });
        if (method === 'GET') return Promise.resolve(view());
        if (ifMatch !== etagOf(c)) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: ifMatch ? 412 : 428 }));
        if (c.revision.state !== 'wip') return Promise.resolve(json({ code: 'conflict', message: 'not wip', state: c.revision.state }, { status: 409 }));
        const b = bodyOf(req);
        if (b.applies === false && !b.reason) return Promise.resolve(json({ code: 'validation_error', message: 'reason' }, { status: 400 }));
        srv.applies.set(c.document_id + cr[2], b); c.etag++;
        return Promise.resolve(Object.assign(view(), { headers: { ETag: etagOf(c) } }));
      }
      // Information models (Dataregium's step 10 d1): a list, a model with its members, members under If-Match, and the journal.
      if (path === root + 'information-models' && method === 'POST') {
        const b = bodyOf(req);
        if (Array.from(srv.models.values()).some((m) => m.name === b.name)) return Promise.resolve(json({ code: 'conflict', field: 'name', message: 'taken' }, { status: 409 }));
        const m = { model_id: 'm' + (srv.models.size + 1), name: b.name, description: b.description || '', team: null, actions: ['update', 'add', 'remove', 'delete'], members: [], journal: [{ at: '2026-12-03T10:00:00Z', username: 'provare', action: 'created' }], etag: 1 };
        srv.models.set(m.model_id, m);
        return Promise.resolve(json(m, { status: 201, headers: { ETag: metagOf(m) } }));
      }
      if (path === root + 'information-models') return Promise.resolve(json(Array.from(srv.models.values()).map((m) => ({ model_id: m.model_id, name: m.name, description: m.description, team: m.team, member_count: m.members.length, actions: m.actions }))));
      const mm = path.match(/^\/documents\/1\.0\/projects\/[^/]+\/information-models\/([^/]+)(?:\/(journal)|\/members\/([^/]+))?$/);
      if (mm) {
        const m = srv.models.get(mm[1]);
        if (!m) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
        if (mm[2]) return Promise.resolve(json(m.journal));
        const view = () => json(Object.assign({}, m, { members: m.members.map((id) => srv.containers.get(id)) }), { headers: { ETag: metagOf(m) } });
        if (method === 'GET') return Promise.resolve(view());
        if (!ifMatch) return Promise.resolve(json({ code: 'precondition_required', message: 'If-Match' }, { status: 428 }));
        if (ifMatch !== metagOf(m)) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: 412 }));
        if (mm[3] && method === 'PUT') { if (!m.members.includes(mm[3])) { m.members.push(mm[3]); m.etag++; m.journal.push({ at: '2026-12-03T10:01:00Z', username: 'provare', action: 'added', document_id: mm[3] }); } return Promise.resolve(view()); }
        if (mm[3] && method === 'DELETE') { m.members = m.members.filter((x) => x !== mm[3]); m.etag++; m.journal.push({ at: '2026-12-03T10:02:00Z', username: 'provare', action: 'removed', document_id: mm[3] }); return Promise.resolve(view()); }
        if (method === 'PATCH') { Object.assign(m, bodyOf(req)); m.etag++; return Promise.resolve(view()); }
        if (method === 'DELETE') { srv.models.delete(m.model_id); return Promise.resolve({ kind: 'text', data: '', status: 204 }); }
      }
      if (path === '/documents/1.0/signing-key') return keyPair().then(async (pair) => json({ keys: [{ key_id: 'k1', algorithm: 'Ed25519', public_key: pair ? b64url(await crypto.subtle.exportKey('raw', pair.publicKey)) : 'AAAA', active: true, created_at: '2026-12-01T00:00:00Z' }] }));
      const sg = path.match(/^\/documents\/1\.0\/projects\/[^/]+\/containers\/([^/]+)\/revisions\/([^/]+)\/signature$/);
      if (sg) {
        const c = srv.containers.get(sg[1]);
        const key = sg[1] + '|' + sg[2];
        if (method === 'POST') {
          if (signer.sigs.has(key)) return Promise.resolve(json({ code: 'conflict', message: 'signed in this state' }, { status: 409 }));
          return signRevision(c).then((sig) => { signer.sigs.set(key, sig); return json(sig, { status: 201 }); });
        }
        return Promise.resolve(signer.sigs.has(key) ? json(signer.sigs.get(key)) : json({ message: 'Not Found' }, { status: 404 }));
      }
      const one = path.match(/^\/documents\/1\.0\/projects\/[^/]+\/containers\/([^/]+)(\/versions|\/transitions|\/revisions|\/journal)?$/);
      if (one) {
        const c = srv.containers.get(one[1]);
        if (!c) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
        if (one[2] === '/revisions') return Promise.resolve(json([{ revision_id: 'r1', number: 1, code: c.revision.code, state: c.revision.state, status: 'S2' }]));
        if (one[2] === '/journal') return Promise.resolve(json([{ at: '2026-12-03T09:00:00Z', username: 'provare', action: 'transition', from_state: 'wip', to_state: 'shared', reason: c.reason || '' }]));
        if (method === 'GET') return Promise.resolve(json(c, { headers: { ETag: etagOf(c) } }));
        if (!ifMatch) return Promise.resolve(json({ code: 'precondition_required', message: 'If-Match' }, { status: 428 }));
        if (ifMatch !== etagOf(c)) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: 412 }));
        const b = bodyOf(req);
        if (!one[2] && method === 'PATCH') { Object.assign(c, b); c.etag++; return Promise.resolve(json(c, { headers: { ETag: etagOf(c) } })); }
        if (one[2] === '/versions') { c.base = b.base_version_index; return Promise.resolve(json({ upload: uploadOf(c.document_id) }, { headers: { ETag: etagOf(c) } })); }
        if (one[2] === '/transitions') {
          if (b.to === 'shared' && !c.latest_version) return Promise.resolve(json({ code: 'conflict', message: 'no version', state: c.revision.state }, { status: 409 }));
          c.revision = Object.assign({}, c.revision, { state: b.to, code: b.to === 'shared' ? 'P01' : c.revision.code });
          c.reason = b.reason; c.actions = ['revise', 'publish']; c.etag++;
          return Promise.resolve(json(c, { headers: { ETag: etagOf(c) } }));
        }
      }
      const up = path.match(/^\/up\/([^/]+)\/(part|done)$/);
      if (up) {
        const c = srv.containers.get(up[1]);
        if (up[2] === 'part') { srv.parts.push({ id: up[1], auth: String((req.headers || {}).Authorization || '') }); return Promise.resolve({ kind: 'text', data: '' }); }
        const index = (c.latest_version ? c.latest_version.version_index : 0) + 1;
        c.latest_version = { version_index: index, commit: 'abc' + index, files: [{ file_name: 'rum.csv', size_in_bytes: 10 }] };
        c.etag++;
        return Promise.resolve(json({ document_id: c.document_id, version_index: index, title: c.title }));
      }
      if (/^\/documents\/1\.0\/documents\/c\d+\/versions\/\d+\/download$/.test(path)) return Promise.resolve({ kind: 'text', data: 'rum,yta\nA,12\n' });
      return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
    };
  }
  D.net.virtual('serverwrite/one/', server(BASE, true));
  D.net.virtual('serverwrite-plain/two/', server(BASE2, false));

  /** Answer the dialog of `kind`: `fill` sets its fields, then the button with `label` is pressed. */
  async function answer(kind, label, fill) {
    const body = await waitFor(() => document.querySelector(`dialog[open] [data-server-dialog="${kind}"]`), 8000, 'the dialog ' + kind);
    if (fill) fill(body);
    const dlg = /** @type {HTMLElement} */ (body.closest('dialog'));
    const btn = await waitFor(() => Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label), 3000, label);
    /** @type {HTMLElement} */ (btn.querySelector('button')).click();
  }
  const setField = (body, sel, v) => { /** @type {any} */ (body.querySelector(sel)).value = v; };

  test('server send: a dataset dropped on a folder becomes a container there, then edit, share and a new version under If-Match', async (assert) => {
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    conns.push(connector);
    await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
    const pl = await places.pinServer(connector); pinned.push(pl.id);
    const ctx = await appCtx();
    const meta = await ctx.services.importer.run(new File(['rum,yta\nA,12\nB,30\n'], 'rum.csv', { type: 'text/csv' }), {}, null, 'Rumstabell');
    made.push(meta.id);
    await waitFor(() => ctx.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset in the store');
    const writer = D.require('ui/datasets/server-send').create(ctx);
    const realRequest = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE) || String(req.url).startsWith(BASE2)) seen.push(req); return realRequest(req); };
    try {
      const key = 's:' + pl.id;
      // Dropped on /Modeller: the dialog with the template's fields, then POST …/containers and the parts with the token.
      const sending = writer.send({ id: key + '|p|' + P1 + '|f|/Modeller' }, [meta.id]);
      // The identifier takes every part or none (K1, K2): what is missing is said at its field, and nothing goes.
      const partOf = (body, name) => /** @type {any} */ (body.querySelector(`[data-server-field="${name}"]`));
      const saidOf = (body) => body.querySelector('[data-server-identifier]').textContent;
      await answer('create', t('cde.container.new.send'), (body) => {
        assert.equal(saidOf(body), t('cde.container.identifier.none'));
        assert.deepEqual(['project', 'number'].map((x) => partOf(body, x).getAttribute('label')), ['Projekt', t('cde.container.id.number')], 'the project\'s own words, and the app\'s for the server\'s own (G731)');
        partOf(body, 'project').value = 'PRJ'; partOf(body, 'number').value = '7x';
        partOf(body, 'number').dispatchEvent(new Event('input', { bubbles: true }));
        assert.equal(saidOf(body), t('cde.container.identifier.part', { id: 'PRJ-\u2026-7x' }));
      });
      await waitFor(() => { const body = document.querySelector('dialog[open] [data-server-dialog="create"]'); return body && partOf(body, 'type').error === t('cde.container.identifier.missing') && partOf(body, 'number').error === t('cde.container.identifier.digits', { n: 4 }) && !partOf(body, 'project').error; }, 8000, 'the parts told at their fields');
      assert.ok(!seen.some((r) => r.method === 'POST' && /\/containers$/.test(r.url)), 'nothing went');
      await answer('create', t('cde.container.new.send'), (body) => {
        assert.equal(/** @type {any} */ (body.querySelector('[data-server-path]')).value, '/Modeller', 'the path of the folder dropped on');
        setField(body, '[data-server-field="project"]', 'PRJ'); setField(body, '[data-server-field="type"]', 'T'); setField(body, '[data-server-field="number"]', '7');
        setField(body, '[data-server-message]', 'Första versionen');
      });
      assert.deepEqual(await sending, [meta.id], 'what went');
      const post = seen.find((r) => r.method === 'POST' && /\/containers$/.test(r.url));
      const b = bodyOf(post);
      assert.equal(b.title, 'Rumstabell'); assert.equal(b.path, '/Modeller');
      assert.deepEqual(b.fields, { project: 'PRJ', type: 'T', number: '0007' });
      assert.ok(b.file && /\.csv$/.test(b.file.file_name) && b.file.size_in_bytes > 0, JSON.stringify(b.file));
      assert.equal(b.message, 'Första versionen');
      assert.ok(srv.parts.length === 1 && srv.parts[0].auth === 'Bearer token-for-the-test', 'the part with the person\'s own token');
      let ds = (await datasets.list()).find((d) => d.id === meta.id);
      assert.equal(ds.source.cde.documentId, 'c1'); assert.equal(ds.source.cde.versionIndex, 1, 'the dataset follows the version it became');
      // The row in the tree, and its snabbmeny from the container's actions.
      const serverPlace = D.require('ui/datasets/server-place');
      serverPlace.hooks.datasets = () => ctx.store.get().datasets;
      await waitFor(() => (ctx.store.get().datasets.find((d) => d.id === meta.id) || {}).source?.cde, 5000, 'the store knows the source');
      const rowOf = async () => {
        const top = await serverPlace.loadChildren({ id: key });
        const project = top.find((r) => r.id.endsWith('|p|' + P1));
        const rows = await serverPlace.loadChildren(project);
        // The container under its path, wherever the edit has moved it.
        const find = (list) => { for (const r of list || []) { if (r.id.endsWith('|d|c1')) return r; const inside = find(r.children); if (inside) return inside; } return null; };
        return find(rows);
      };
      let row = await rowOf();
      assert.ok(row && row.sub.includes('PRJ-T-0007') && row.data.datasetId === meta.id, 'the container under its folder, marked as fetched');
      assert.deepEqual(writer.menu(row).map((i) => i.id), ['server-version', 'server-edit', 'server-share', 'server-reject', 'server-journal', 'server-requirements', 'server-to-model']);
      assert.ok(row.draggable, 'a container\'s row can be dragged onto a model');
      // Ändra uppgifter: the path changes under If-Match with the ETag just read.
      const editing = writer.edit(row);
      await answer('edit', t('common.save'), (body) => setField(body, '[data-server-path]', '/Modeller/Arkitekt'));
      await editing;
      const patch = seen.filter((r) => r.method === 'PATCH').pop();
      assert.ok(patch && patch.headers['If-Match'] === '"e2"', 'If-Match: ' + (patch && patch.headers['If-Match']));
      assert.deepEqual(bodyOf(patch), { path: '/Modeller/Arkitekt' }, 'only what changed');
      // A stale ETag is refused, and the message says to read again.
      const stale = await opencde.updateContainer(connector, P1, 'c1', { title: 'x' }, '"e1"').catch((e) => e);
      assert.equal(stale.status, 412);
      // Dela: the revision to shared, with its reason.
      row = { id: key + '|p|' + P1 + '|d|c1', label: 'Rumstabell', data: row.data };
      const sharing = writer.move(row, 'shared');
      await answer('move', t('cde.container.move.go.shared'), (body) => setField(body, '[data-server-reason]', 'Klar för samordning'));
      await sharing;
      const moved = seen.filter((r) => /\/transitions$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(moved), { to: 'shared', reason: 'Klar för samordning' });
      assert.equal(srv.containers.get('c1').revision.code, 'P01');
      // A new version, built on version 1 the dataset follows.
      const versioning = writer.newVersion(Object.assign({}, row, { data: Object.assign({}, row.data, { container: true }) }));
      await answer('version', t('cde.container.new.send'), (body) => setField(body, '[data-server-message]', 'Andra versionen'));
      await versioning;
      const asked = seen.filter((r) => /\/versions$/.test(r.url) && r.method === 'POST').pop();
      assert.equal(bodyOf(asked).base_version_index, 1); assert.equal(bodyOf(asked).message, 'Andra versionen'); assert.ok(asked.headers['If-Match']);
      ds = (await datasets.list()).find((d) => d.id === meta.id);
      assert.equal(ds.source.cde.versionIndex, 2, 'and now follows version 2');
      // A part on another host (a storage's signed address) never gets the token.
      D.net.virtual('serverwrite-elsewhere/', () => Promise.resolve({ kind: 'text', data: '' }));
      const before = seen.length;
      const elsewhere = [];
      const spied = http.request;
      http.request = (req) => { if (String(req.url).startsWith('dataspatium-asset://serverwrite-elsewhere/')) elsewhere.push(req); return spied(req); };
      try {
        await opencde.uploadParts(connector, { upload_file_parts: [{ url: 'dataspatium-asset://serverwrite-elsewhere/c1/part', http_method: 'PUT', include_authorization: true, content_range_start: 0, content_range_end: 3 }], upload_completion: { url: `${BASE}/up/c1/done` } }, new File(['abcd'], 'rum.csv'));
        // Several parts, cut out in turns, with and without a form (P-2017): together they are the file.
        const whole = new Uint8Array(9 * 1024 * 1024 + 5); for (let i = 0; i < whole.length; i += 997) whole[i] = i % 251; whole[whole.length - 1] = 7; const cut = 5 * 1024 * 1024 + 3;
        const part = (from, to, more = {}) => Object.assign({ url: 'dataspatium-asset://serverwrite-elsewhere/c1/part', http_method: 'PUT', include_authorization: false, content_range_start: from, content_range_end: to }, more);
        await opencde.uploadParts(connector, { upload_file_parts: [part(0, cut - 1), part(cut, whole.length - 1, { multipart_form_data: { prefix: 'A', suffix: 'Ö' } })], upload_completion: { url: `${BASE}/up/c1/done` } }, new File([whole], 'rummen.csv'));
        const [, first, second] = elsewhere; assert.ok(first.body instanceof ArrayBuffer && first.body.byteLength === cut, 'the first part as bytes'); assert.ok(second.body instanceof Blob, 'the form as a Blob');
        const sent = new Uint8Array(await new Blob([first.body, second.body.slice(1, second.body.size - 2)]).arrayBuffer());
        assert.ok(sent.length === whole.length && sent.every((x, i) => x === whole[i]), 'the parts are the file'); assert.equal(await second.body.slice(0, 1).text() + await second.body.slice(second.body.size - 2).text(), 'AÖ', 'and the form round it'); elsewhere.length = 1;
      } finally { http.request = spied; }
      assert.ok(elsewhere.length === 1 && !elsewhere[0].headers.Authorization, 'no token to another host');
      assert.ok(seen.length > before, 'the completion on the server itself');

      // The tree says when the server has a newer version than the one fetched.
      srv.containers.get('c1').latest_version.version_index = 5;
      row = await rowOf();
      assert.equal(row.rowAttrs['data-server-newer'], '5', 'version 5 on the server, 2 in the browser');
      srv.containers.get('c1').latest_version.version_index = 2;
      // The revisions and the journal of the container, in a dialog.
      const reading = writer.journal(row);
      const jbody = await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="journal"]'), 8000, 'the journal');
      assert.equal(jbody.querySelector('[data-server-revisions]').getAttribute('data-server-revisions'), '1');
      assert.ok(jbody.querySelector('[data-server-journal]').textContent.includes('Klar för samordning'), 'the reason in the journal');
      // The shared revision's status is not signed yet; a manager asks the server to sign it, and the app checks the signature (ADR 0039).
      await waitFor(() => jbody.querySelector('[data-server-signature-of="r1"] [data-server-signature="none"]'), 5000, 'no signature yet');
      /** @type {HTMLElement} */ (jbody.querySelector('[data-server-sign="r1"] button')).click();
      const checked = await waitFor(() => { const el = jbody.querySelector('[data-server-signature-of="r1"] [data-server-signature]'); const s = el && el.getAttribute('data-server-signature'); return s === 'valid' || s === 'unsupported' || s === 'invalid' ? el : null; }, 8000, 'the signature checked');
      assert.ok(seen.some((r) => r.method === 'POST' && /\/containers\/c1\/revisions\/r1\/signature$/.test(r.url)), 'the server was asked to sign revision r1');
      assert.equal(checked.getAttribute('data-server-signature'), (await keyPair()) ? 'valid' : 'unsupported', 'the signature holds (or this browser says it cannot check it): ' + checked.textContent);
      if (await keyPair()) assert.ok(checked.textContent.includes('S2') && checked.textContent.includes('Provare'), 'the status and who: ' + checked.textContent);
      assert.equal(jbody.querySelector('[data-server-sign="r1"]'), null, 'no second sign button');
      await answer('journal', t('common.close'));
      await reading;

      // Information models: the row first in the project, a new model, a container dropped on it, its members, the journal and out again.
      const projectRow = key + '|p|' + P1;
      const top = await serverPlace.loadChildren({ id: projectRow, label: 'Skrivprojektet' });
      const modelsRow = top[0];
      assert.equal(modelsRow.id, projectRow + '|m', 'the information models come first');
      assert.deepEqual(writer.menu(modelsRow).map((i) => i.id), ['server-model-new']);
      const creating = writer.newModel(modelsRow);
      await answer('model-new', t('common.save'), (body) => setField(body, '[data-server-model-name]', 'Detaljplan'));
      await creating;
      const posted = seen.filter((r) => r.method === 'POST' && /\/information-models$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(posted), { name: 'Detaljplan' });
      const taken = await opencde.createModel(connector, P1, { name: 'Detaljplan' }).catch((e) => e);
      assert.ok(taken.status === 409 && taken.field === 'name', 'a name the project has is refused with its field');
      const modelRow = (await serverPlace.loadChildren(modelsRow)).find((r) => r.label === 'Detaljplan');
      assert.ok(modelRow && modelRow.id === projectRow + '|m|m1' && modelRow.droppable, 'the model takes containers');
      assert.deepEqual(writer.menu(modelRow).map((i) => i.id), ['server-model-edit', 'server-model-publish', 'server-model-journal', 'server-model-delete']);
      const c1Row = projectRow + '|d|c1';
      assert.ok(writer.canAdd(c1Row, modelRow.id), 'a container onto a model of its project');
      assert.ok(!writer.canAdd(c1Row, modelsRow.id) && !writer.canAdd(modelRow.id, modelRow.id), 'not onto the models row, and a model is no container');
      assert.ok(!writer.canAdd(c1Row, 's:' + pl.id + '|p|other|m|m1'), 'not into another project');
      await writer.addTo(modelRow.id, c1Row);
      const put = seen.filter((r) => r.method === 'PUT' && /\/members\/c1$/.test(r.url)).pop();
      assert.ok(put && put.headers['If-Match'] === '"m1"', 'PUT of the member under If-Match: ' + (put && put.headers['If-Match']));
      const members = await serverPlace.loadChildren(modelRow);
      assert.ok(members.length === 1 && members[0].id === modelRow.id + '|d|c1' && members[0].data.member, 'the container under its model');
      // Its file can be dragged to a folder of the browser (P-323), but a member's row is never added to a model.
      assert.ok(members[0].draggable && serverPlace.canBring(members[0].id) && !writer.canAdd(members[0].id, modelRow.id), 'dragged only to be fetched');
      assert.deepEqual(writer.menu(members[0]).map((i) => i.id), ['server-model-remove', 'server-journal']);
      const mjournal = writer.journal(modelRow);
      const mbody = await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="journal"]'), 8000, 'the model\'s journal');
      assert.equal(mbody.querySelector('[data-server-journal]').getAttribute('data-server-journal'), '2', 'created and added');
      const lines = Array.from(mbody.querySelectorAll('[data-server-journal] li')).map((x) => x.textContent);
      assert.ok(lines.some((x) => x.includes('Rum')) && !lines.some((x) => /\bc1\b/.test(x)), 'the container by its name, not by the server\'s id (J108): ' + lines.join(' | '));
      await answer('journal', t('common.close'));
      await mjournal;
      await writer.member(members[0], false);
      // The same without dragging (G714): from the container's own menu, with the model chosen.
      const puts = () => seen.filter((r) => r.method === 'PUT' && /\/members\/c1$/.test(r.url)).length; const had = puts();
      const into = writer.menu({ id: c1Row, data: row.data, label: row.label }).find((i) => i.id === 'server-to-model');
      into.onSelect();
      await answer('into-model', t('cde.model.add.ok'), (body) => { assert.equal(body.querySelector('[data-server-into-model]').value, 'm1', 'the project\'s model to choose'); });
      await waitFor(() => puts() === had + 1, 8000, 'the container put in the model');
      await waitFor(async () => (await serverPlace.loadChildren(modelRow)).length === 1, 8000, 'and under it');
      const tag = `"m${srv.models.get('m1').etag}"`; await writer.member((await serverPlace.loadChildren(modelRow))[0], false);
      const del = seen.filter((r) => r.method === 'DELETE' && /\/members\/c1$/.test(r.url)).pop();
      assert.ok(del && del.headers['If-Match'] === tag, `DELETE of the member with the new ETag ${tag}: ${del && del.headers['If-Match']}`);
      assert.equal(srv.models.get('m1').members.length, 0);
      // The dataset's own card sends it as the container's next version.
      const ds3 = await waitFor(() => { const d = ctx.store.get().datasets.find((x) => x.id === meta.id); return d && d.source && d.source.cde && d.source.cde.versionIndex === 2 ? d : null; }, 5000, 'the store follows version 2');
      const fromCard = writer.newVersionOf(ds3);
      await answer('version', t('cde.container.new.send'));
      await fromCard;
      const asked3 = seen.filter((r) => /\/containers\/c1\/versions$/.test(r.url) && r.method === 'POST').pop();
      assert.ok(asked3 !== asked && bodyOf(asked3).base_version_index === 2, 'built on version 2 from the card');
      // The same file in another project (P-382): what the dataset holds goes up on the version found there, and it stays its own document's copy.
      const other = await ctx.services.importer.run(new File(['rum,yta\nA,14\n'], 'rum.csv', { type: 'text/csv' }), {}, null, 'Rum i annat projekt');
      await waitFor(() => ctx.store.get().datasets.some((d) => d.id === other.id), 5000, 'the other dataset in the store');
      const copying = writer.copyTo(other, { connectorId: connector.id, projectId: P1, project: 'Skrivprojektet', documentId: 'c1', title: 'Rumstabell', version: 3, container: true });
      await answer('version', t('cde.container.new.send'));
      assert.equal(await copying, true, 'a version was made there');
      const askedCopy = seen.filter((r) => /\/containers\/c1\/versions$/.test(r.url) && r.method === 'POST').pop();
      assert.ok(askedCopy !== asked3 && bodyOf(askedCopy).base_version_index === 3 && askedCopy.headers['If-Match'], 'on the version found there, under If-Match');
      const otherNow = await datasets.get(other.id);
      assert.ok(!(otherNow.source && otherNow.source.cde), 'the dataset does not become the other document');
      await datasets.remove(other.id);

      // Information requirements: the row beside the models, a new PIR, its menu, a container's requirements with the switch.
      const reqsRow = top[1];
      assert.equal(reqsRow.id, projectRow + '|r', 'the requirements beside the models');
      assert.deepEqual(writer.menu(reqsRow).map((i) => i.id), ['server-req-new']);
      const making = writer.newRequirement(reqsRow);
      await answer('req-new', t('common.save'), (body) => { setField(body, '[data-server-req-code]', 'K1'); setField(body, '[data-server-req-title]', 'IFC-schemat'); });
      await making;
      const madeReq = seen.filter((r) => r.method === 'POST' && /\/information-requirements$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(madeReq), { level: 'PIR', code: 'K1', title: 'IFC-schemat', check: { kind: 'ifc_schema' } });
      const dup = await opencde.createRequirement(connector, P1, { level: 'PIR', code: 'K1', title: 'x', check: { kind: 'step' } }).catch((e) => e);
      assert.ok(dup.status === 409 && dup.field === 'code', 'a code the project has is refused with its field');
      const reqRow = (await serverPlace.loadChildren(reqsRow))[0];
      assert.ok(reqRow && reqRow.label === 'K1 IFC-schemat' && reqRow.sub.startsWith('PIR'), 'the requirement with its level: ' + (reqRow && reqRow.sub));
      assert.deepEqual(writer.menu(reqRow).map((i) => i.id), ['server-req-edit', 'server-req-retire']);
      // The server's own checks (check_kinds), the geodata module's with their options: the layers one a line (PLAN 24 5 d4).
      ext.check_kinds = { ifc_schema: ['ifc', 'ifczip'], ids: ['ifc', 'ifczip'], geodata_readable: ['gpkg', 'geojson'], geodata_crs: ['gpkg', 'geojson'], geodata_layers: ['gpkg', 'geojson'], detaljplan_natspec: ['geojson'] };
      await opencde.capabilities(connector, { force: true });
      const geoMaking = writer.newRequirement(reqsRow);
      await answer('req-new', t('common.save'), (body) => {
        const kind = /** @type {any} */ (body.querySelector('[data-server-req-kind]'));
        assert.deepEqual(kind.options.map((o) => o.value), Object.keys(ext.check_kinds), 'the server\'s checks, no more');
        assert.ok(kind.options.find((o) => o.value === 'detaljplan_natspec').label.includes('(geojson)'), 'with the file types');
        const layers = /** @type {any} */ (body.querySelector('[data-server-req-layers]'));
        assert.ok(layers.hidden, 'the layers only for their check');
        kind.value = 'geodata_layers'; kind.dispatchEvent(new Event('change'));
        assert.ok(!layers.hidden && /** @type {any} */ (body.querySelector('[data-server-req-crs]')).hidden, 'the layers shown, the system not');
        setField(body, '[data-server-req-code]', 'G1'); setField(body, '[data-server-req-title]', 'Planens lager');
        setField(body, '[data-server-req-layers]', 'plangrans: id\n\n anvandningsgrans : id, beteckning \negenskapsgrans');
      });
      await geoMaking;
      const madeGeo = seen.filter((r) => r.method === 'POST' && /\/information-requirements$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(madeGeo).check, { kind: 'geodata_layers', layers: [{ name: 'plangrans', fields: ['id'] }, { name: 'anvandningsgrans', fields: ['id', 'beteckning'] }, { name: 'egenskapsgrans', fields: [] }] });
      const geoRow = (await serverPlace.loadChildren(reqsRow)).find((r) => r.label.startsWith('G1'));
      assert.ok(geoRow && geoRow.sub.includes(t('cde.req.check.geodata_layers') + ' (plangrans, anvandningsgrans, egenskapsgrans)'), 'the check named with its layers: ' + (geoRow && geoRow.sub));
      srv.reqs.delete(geoRow.data.requirement);
      delete ext.check_kinds;
      await opencde.capabilities(connector, { force: true });
      const c1 = srv.containers.get('c1');
      c1.revision.state = 'wip'; c1.actions = ['update', 'upload', 'share', 'requirements']; c1.requirements_summary = { passed: 1, failed: 1, not_checked: 0, not_applicable: 0 };
      row = await rowOf();
      assert.ok(row.sub.includes(t('places.server.requirements.met', { n: 1, of: 2 })), 'the row counts what is met: ' + row.sub);
      assert.ok(writer.menu(row).some((i) => i.id === 'server-requirements'));
      // A detailed plan's check (Dataregium's d5): its findings in the specification's words (data/natspec-dp).
      const dpReq = (await opencde.createRequirement(connector, P1, { level: 'PIR', code: 'DP1', title: 'Detaljplanen', check: { kind: 'detaljplan_natspec', version: '4.1' } })).data;
      const checking = writer.containerRequirements(row);
      const rbody = await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="requirements"] [data-server-req="q1"]'), 8000, 'the container\'s requirements');
      assert.equal(rbody.getAttribute('data-server-req-status'), 'failed');
      assert.ok(rbody.textContent.includes('2 issues'), 'why it failed');
      const dpLi = await waitFor(() => document.querySelector('dialog[open] [data-server-req="' + dpReq.requirement_id + '"] [data-server-req-findings]'), 8000, 'the plan\'s findings');
      const natspec = D.require('data/natspec-dp');
      const stop = dpLi.querySelector('[data-server-req-finding="DP-Krav-0002"]');
      assert.ok(stop && stop.getAttribute('data-level') === 'stop' && stop.textContent.includes(natspec.REQUIREMENTS.find((r) => r.id === 'DP-Krav-0002').sv) && stop.textContent.includes('(an object)'), 'a stop in its words: ' + (stop && stop.textContent));
      assert.ok(dpLi.querySelector('[data-server-req-finding="DP-Krav-0013"][data-level="warning"]') && dpLi.textContent.includes(t('cde.req.findings.more', { n: 3 })), 'a warning, and how many more');
      srv.reqs.delete(dpReq.requirement_id);
      const sw = /** @type {any} */ (rbody.querySelector('[data-server-req-applies]'));
      sw.checked = false; sw.dispatchEvent(new Event('change'));
      await answer('req-reason', t('common.save'));
      await waitFor(() => { const el = document.querySelector('dialog[open] [data-server-dialog="req-reason"] [data-server-reason]'); return el && el.getAttribute('error') === t('cde.req.reason.empty'); }, 5000, 'the reason asked for');
      await answer('req-reason', t('common.save'), (body) => setField(body, '[data-server-reason]', 'Ingen IFC i containern'));
      await waitFor(() => document.querySelector('dialog[open] [data-server-req="q1"][data-server-req-status="removed"]'), 8000, 'the requirement removed');
      const putReq = seen.filter((r) => r.method === 'PUT' && /\/requirements\/q1$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(putReq), { applies: false, reason: 'Ingen IFC i containern' });
      assert.ok(putReq.headers['If-Match'] && putReq.headers['If-Match'].startsWith('"e'), 'under the container\'s If-Match');
      await answer('requirements', t('common.close'));
      await checking;
      // Who may not change them is told who may (J111).
      c1.actions = ['update']; const lookedAt = writer.containerRequirements(await rowOf());
      const told = await waitFor(() => { const d = document.querySelector('dialog[open] [data-server-dialog="requirements"]'); return d && d.querySelector('[data-server-req="q1"]') ? d : null; }, 8000, 'the requirements again');
      assert.ok(told.textContent.includes(t('cde.req.open.others', { n: c1.revision.number })) && !told.querySelector('[data-server-req-applies]'), told.textContent);
      await answer('requirements', t('common.close')); await lookedAt; c1.actions = ['update', 'upload', 'share', 'requirements'];
      const retiring = writer.retireRequirement(reqRow);
      await answer('req-retire', t('cde.req.retire'));
      await retiring;
      assert.ok(srv.reqs.get('q1').retired, 'retired under If-Match');

      // The closing and handover to operation (Dataregium's 10 e, K17): from the project's row, under If-Match; then all reads.
      const projNode = (await serverPlace.loadChildren({ id: key })).find((r) => r.id === projectRow);
      assert.deepEqual(writer.menu(projNode).map((i) => i.id), ['server-teams', 'server-template', 'server-template-lists', 'server-template-check', 'server-handover', 'server-view', 'server-view-path', 'server-view-state', 'server-view-status', 'server-view-classification', 'server-view-type', 'server-view-team'], 'the project closes from its row');
      const staleClose = await opencde.closeProject(connector, P1, { retain_until: '2036-12-05' }, '"h0"').catch((e) => e);
      assert.ok(staleClose.status === 412, 'a stale ETag is refused: ' + staleClose.status);
      const closing = writer.projectHandover(projNode);
      await answer('handover', t('cde.handover.close'), (body) => {
        assert.ok(body.querySelector('[data-server-handover-model]'), 'an information model may be handed over alone');
        setField(body, '[data-server-handover-retain]', '2036-12-05'); setField(body, '[data-server-handover-reason]', 'Klart');
      });
      await closing;
      const closedReq = seen.filter((r) => r.method === 'POST' && /\/handover$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(closedReq), { retain_until: '2036-12-05', reason: 'Klart' });
      assert.equal(closedReq.headers['If-Match'], '"h1"', 'under the ETag just read');
      const after = await serverPlace.loadChildren({ id: projectRow, label: 'Skrivprojektet' });
      assert.ok(after.some((r) => r.rowAttrs && r.rowAttrs['data-server-info'] === 'closed'), 'the tree says the project is closed');
      const closedView = writer.projectHandover(projNode);
      const shown = await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="handover"][data-server-handover-state="closed"]'), 8000, 'the closed project');
      assert.ok(shown.querySelector('[data-server-handover-handed-over]') || shown.querySelector('[data-server-handover-not-handed-over]'), 'what was and was not handed over');
      assert.ok(shown.textContent.includes('2036-12-05') && shown.textContent.includes('Klart'), 'the retention and the reason');
      await answer('handover', t('common.close'));
      await closedView;
      srv.handover = { state: 'open', actions: ['close'], etag: 1 };
      for (const c of srv.containers.values()) delete c.handover_state;

      // Organisations: a row before the projects, an organisation with its role and asset, a new AIR, change and retire it.
      const placeTop = await serverPlace.loadChildren({ id: key });
      const orgsRow = placeTop[0];
      assert.equal(orgsRow.id, key + '|o', 'the organisations before the projects');
      const orgRow = (await serverPlace.loadChildren(orgsRow))[0];
      assert.ok(orgRow && orgRow.label === 'Fastighetsbolaget' && orgRow.sub.includes('Kvarteret Linden') && orgRow.sub.includes(t('places.server.organisations.role.manager')), 'the organisation: ' + (orgRow && orgRow.sub));
      assert.deepEqual(writer.menu(orgRow).map((i) => i.id), ['server-req-new'], 'a manager makes requirements');
      assert.deepEqual(writer.menu(Object.assign({}, orgRow, { data: Object.assign({}, orgRow.data, { actions: [] }) })), [], 'a member does not');
      const ids = await opencde.createRequirement(connector, { organisation: 'o1' }, { level: 'OIR', code: 'X', title: 'x', check: { kind: 'ids', ids_document_id: 'd' } }).catch((e) => e);
      assert.ok(ids.status === 400 && ids.field === 'check', 'no IDS container for an organisation');
      const makingOrg = writer.newRequirement(orgRow);
      await answer('req-new', t('common.save'), (body) => {
        const level = /** @type {any} */ (body.querySelector('[data-server-req-level]')); const asset = /** @type {any} */ (body.querySelector('[data-server-req-asset]'));
        assert.ok(level.value === 'OIR' && asset.hidden, 'an OIR has no asset (J109)');
        level.value = 'AIR'; level.dispatchEvent(new Event('change'));
        assert.ok(!asset.hidden, 'an AIR has one');
        setField(body, '[data-server-req-code]', 'A1'); setField(body, '[data-server-req-title]', 'Förvaltningens IFC');
      });
      await makingOrg;
      const madeOrg = seen.filter((r) => r.method === 'POST' && /\/organisations\/o1\/information-requirements$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(madeOrg), { level: 'AIR', code: 'A1', title: 'Förvaltningens IFC', check: { kind: 'ifc_schema' }, asset_id: 'a1' });
      const orgKids = await serverPlace.loadChildren(orgRow);
      // The asset's handed-over information before the requirements (K17), fetched from the server's own path, not the answer's link.
      const assetRow = orgKids.find((r) => r.rowAttrs && r.rowAttrs['data-server-asset'] === 'a1');
      assert.ok(assetRow && assetRow.label === t('places.server.asset.information', { name: 'Kvarteret Linden' }), 'the asset\'s row');
      const handed = (await serverPlace.loadChildren(assetRow))[0];
      assert.ok(handed && handed.label === 'Rumstabell' && handed.sub.includes('Skrivprojektet') && handed.sub.includes('P01'), 'what was handed over: ' + (handed && handed.sub));
      const seenBefore = seen.length;
      /** @type {HTMLElement} */ (handed.trailing.querySelector('button') || handed.trailing).click();
      const got = await waitFor(() => ctx.store.get().datasets.find((d) => d.source && d.source.cde && d.source.cde.documentId === 'h1'), 8000, 'the handed-over file fetched'); made.push(got.id);
      assert.ok(got && seen.slice(seenBefore).some((r) => /\/assets\/a1\/information\/h1\/download$/.test(r.url)) && !seen.slice(seenBefore).some((r) => /elsewhere/.test(r.url)), 'from the server\'s own path');
      const orgReqRow = orgKids.filter((r) => !(r.rowAttrs && r.rowAttrs['data-server-asset']))[0];
      assert.ok(orgReqRow && orgReqRow.label === 'A1 Förvaltningens IFC' && orgReqRow.sub.startsWith('AIR · Kvarteret Linden'), 'the AIR with its asset: ' + (orgReqRow && orgReqRow.sub));
      assert.deepEqual(writer.menu(orgReqRow).map((i) => i.id), ['server-req-edit', 'server-req-retire']);
      const editingOrg = writer.editRequirement(orgReqRow);
      await answer('req-edit', t('common.save'), (body) => setField(body, '[data-server-req-types]', 'M3'));
      await editingOrg;
      const patched = seen.filter((r) => r.method === 'PATCH' && /\/organisations\/o1\/information-requirements\/o1$/.test(r.url)).pop();
      assert.ok(patched && patched.headers['If-Match'] === '"q1"' && JSON.stringify(bodyOf(patched)) === '{"container_types":["M3"]}', 'changed under If-Match');
      const retiringOrg = writer.retireRequirement(orgReqRow);
      await answer('req-retire', t('cde.req.retire'));
      await retiringOrg;
      assert.ok(srv.orgReqs.get('o1').retired_at, 'the AIR retired');

      // An OIR whose IDS check holds its own file (SA-376): made with the file, which goes up under If-Match with its name.
      const makingIds = writer.newRequirement(orgRow);
      await answer('req-new', t('common.save'), (body) => {
        const kind = /** @type {any} */ (body.querySelector('[data-server-req-kind]')); kind.value = 'ids'; kind.dispatchEvent(new Event('change'));
        const field = /** @type {any} */ (body.querySelector('[data-server-req-idsfile]'));
        assert.ok(field && !field.hidden, 'the IDS file is asked for');
        field.file = new File(['<ids:ids>förvaltning</ids:ids>'], 'förvaltning.ids', { type: 'application/xml' });
        setField(body, '[data-server-req-code]', 'O9'); setField(body, '[data-server-req-title]', 'Förvaltningens IDS');
      });
      await makingIds;
      const madeIds = seen.filter((r) => r.method === 'POST' && /\/organisations\/o1\/information-requirements$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(madeIds), { level: 'OIR', code: 'O9', title: 'Förvaltningens IDS', check: { kind: 'ids' } }, 'no container is named');
      const putIds = seen.filter((r) => r.method === 'PUT' && /\/organisations\/o1\/information-requirements\/o2\/ids$/.test(r.url)).pop();
      assert.ok(putIds && putIds.headers['If-Match'] === '"q1"' && putIds.headers['Content-Type'] === 'application/xml' && putIds.headers['Content-Disposition'] === 'attachment; filename="f_rvaltning.ids"; filename*=UTF-8\'\'f%C3%B6rvaltning.ids' && !putIds.headers['X-File-Name'], 'the file under If-Match with its name in Content-Disposition: ' + JSON.stringify(putIds && putIds.headers));
      assert.equal(srv.orgReqs.get('o2').idsBytes, '<ids:ids>förvaltning</ids:ids>', 'the file\'s bytes');
      const idsRow = (await serverPlace.loadChildren(orgRow)).find((r) => r.rowAttrs && r.rowAttrs['data-server-requirement'] === 'o2');
      assert.ok(idsRow && idsRow.sub.includes('förvaltning.ids'), 'the row names the file: ' + (idsRow && idsRow.sub));
      assert.deepEqual(writer.menu(idsRow).map((i) => i.id), ['server-req-edit', 'server-req-ids', 'server-req-retire'], 'a manager may replace the file');
      const back = await opencde.requirementIdsFile(connector, { organisation: 'o1', requirementId: 'o2', name: 'förvaltning.ids' });
      assert.ok(back && back.name === 'förvaltning.ids' && (await back.text()) === '<ids:ids>förvaltning</ids:ids>', 'the file comes back from the organisation');
      assert.equal(opencde.dispositionOf('a "b"\\(1).ids'), 'attachment; filename="a _b__(1).ids"; filename*=UTF-8\'\'a%20%22b%22%5C%281%29.ids', 'quotes and backslashes kept out of filename, all of it in filename*');
    } finally { http.request = realRequest; }
    return 'ok';
  }, 60000);

  test('server send: a server without containers sends through the Documents API\'s page, and a row of a file has no container menu', async (assert) => {
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const connector = (await families.createConnector('opencde', { baseUrl: BASE2, clientId: 'dataspatium', clientSecret: '' })).connector;
    conns.push(connector);
    await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
    const pl = await places.pinServer(connector); pinned.push(pl.id);
    const ctx = await appCtx();
    const meta = await ctx.services.importer.run(new File(['a,b\n1,2\n'], 'ab.csv', { type: 'text/csv' }), {}, null, 'AB');
    made.push(meta.id);
    await waitFor(() => ctx.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset in the store');
    const writer = D.require('ui/datasets/server-send').create(ctx);
    const realUpload = opencde.uploadDocument;
    const calls = [];
    opencde.uploadDocument = async (c, file, options) => { calls.push({ c, file, options }); return { document_id: 'doc77', version_index: 1, title: file.name }; };
    try {
      const sending = writer.send({ id: 's:' + pl.id + '|p|' + P1 }, [meta.id]);
      await answer('document', t('cde.container.new.send'));
      await sending;
      assert.equal(calls.length, 1, 'the Documents API upload');
      assert.ok(calls[0].c.id === connector.id && /\.csv$/.test(calls[0].file.name) && !calls[0].options.documentId);
      const ds = (await datasets.list()).find((d) => d.id === meta.id);
      assert.equal(ds.source.cde.documentId, 'doc77');
      const row = { id: 's:' + pl.id + '|p|' + P1 + '|d|doc77', label: 'ab.csv', data: { datasetId: meta.id, connectorId: connector.id, container: false, actions: null } };
      assert.deepEqual(writer.menu(row).map((i) => i.id), ['server-version'], 'a new version only');
      // The next version merged by the server with one that came between: the stored version becomes the dataset's (adoptStored).
      const realAdopt = opencde.adoptStored;
      const adopted = [];
      opencde.uploadDocument = async (c, file, options) => { calls.push({ c, file, options }); return { document_id: 'doc77', version_index: 3, version_number: '3', title: file.name, merged: { withVersion: 2 } }; };
      opencde.adoptStored = async (c, id, version) => { adopted.push({ id, index: version.version_index }); return datasets.get(id); };
      try {
        // This server does not look at the version a file builds on: a later one, or one that cannot be read, stops the sending (P-166).
        for (const [latest, why] of /** @type {any[]} */ ([[2, 'cde.guard.merge'], [0, 'cde.guard.unread']])) {
          srv.plainLatest = latest;
          const stopped = writer.newVersion(row);
          const told = await waitFor(() => document.querySelector('dialog[open] [data-version-guard="stop"]'), 5000, 'told why');
          assert.ok(told.textContent.includes(t(why, { latest: '2', base: '1', detail: '\u0000' }).split(' (')[0]), told.textContent);
          const buttons = await waitFor(() => { const found = Array.from(/** @type {HTMLElement} */ (told.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button')); return found.length && found.every((b) => b.querySelector('button')) ? found : null; }, 3000, 'its buttons');
          assert.deepEqual(buttons.map((b) => b.textContent.trim()), [t('common.close')], 'no way to send over it');
          /** @type {HTMLElement} */ (buttons[0].querySelector('button')).click();
          await stopped;
          assert.equal(calls.length, 1, 'nothing went up');
        }
        srv.plainLatest = 1;
        const versioning = writer.newVersion(row);
        await answer('version', t('cde.container.new.send'));
        await versioning;
        assert.equal(calls[1].options.baseVersionIndex, 1, 'built on version 1');
        assert.deepEqual(adopted, [{ id: meta.id, index: 3 }], 'the merged version adopted');
      } finally { opencde.adoptStored = realAdopt; }
    } finally { opencde.uploadDocument = realUpload; }
    return 'ok';
  }, 60000);

  /** The app's ctx: the running shell's, or one started for the test. */
  let started = null;
  async function appCtx() {
    if (started) return started.ctx;
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    started = { root, shell: await D.require('app').start(root) };
    started.ctx = started.shell.ctx;
    return started.ctx;
  }

  test('server send: a project\'s containers are searched on the server, and a container is locked, renewed and released; someone else\'s lock is shown and refuses with 423', async (assert) => {
    const BASE3 = 'dataspatium-asset://serverwrite-lock/three';
    const P3 = 'cccccccc-1111-4222-8333-555555555555';
    const later = (min) => new Date(Date.now() + min * 60000).toISOString();
    const lsrv = { asked: [], containers: new Map() };
    const add = (c) => lsrv.containers.set(c.document_id, Object.assign({ description: '', path: '/', team: null, latest_version: { version_index: 1, files: [{ file_name: c.title + '.ifc', size_in_bytes: 10 }] }, lock: null, etag: 1 }, c));
    add({ document_id: 'k1', title: 'Fasad', information_id: 'PRJ-A-0001', fields: { project: 'PRJ', type: 'A', number: '0001' }, revision: { number: 1, code: '', status: '', state: 'wip' } });
    add({ document_id: 'k2', title: 'Stomme', information_id: 'PRJ-K-0002', fields: { project: 'PRJ', type: 'K', number: '0002' }, revision: { number: 1, code: 'P01', status: 'S1', state: 'shared' } });
    // The server's view for the person: the actions of one who may write, none while someone else holds the lock.
    const view = (c) => Object.assign({}, c, { actions: c.lock && !c.lock.mine ? [] : ['update', 'upload', 'lock'].concat(c.lock ? ['unlock'] : []) });
    const lext = { enabled: true, parts: ['list', 'template', 'update', 'search', 'lock', 'journal'], states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', template_url: '/documents/1.0/projects/{project_id}/container-template', lock_url: '/documents/1.0/projects/{project_id}/containers/{document_id}/lock' };
    const ltemplate = { identifier: { delimiter: '-', fields: [{ name: 'project', title: 'Projekt', codes: [{ code: 'PRJ', title: 'Provprojektet' }] }, { name: 'type', title: 'Typ', codes: [{ code: 'A', title: 'Arkitekt' }, { code: 'K', title: 'Konstruktör' }] }, { name: 'number', title: 'Nummer', digits: 4 }] }, status_codes: [{ code: 'S1', title: 'För samordning' }], container_types: [] };
    const lseen = [];
    const locked = (c) => json({ code: 'locked', field: 'lock', held_by: c.lock.held_by, until: c.lock.until, message: 'locked' }, { status: 423 });
    D.net.virtual('serverwrite-lock/three/', (url) => {
      const req = lseen[lseen.length - 1] || { method: 'GET', headers: {}, body: '' };
      const u = new URL(url);
      const path = url.slice(BASE3.length).split('?')[0] || '/';
      const method = String(req.method || 'GET').toUpperCase();
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE3 + '/foundation/oauth2/auth', oauth2_token_url: BASE3 + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: lext } }));
      if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: P3, name: 'Låsprojektet' }]));
      const root = `/documents/1.0/projects/${P3}/`;
      if (path === root + 'container-template') return Promise.resolve(json(ltemplate, { headers: { ETag: '"t1"' } }));
      if (path === root + 'containers') {
        // All the conditions together, as Dataregium's search (ADR 0035).
        const p = u.searchParams;
        lsrv.asked.push(u.search);
        const q = (p.get('q') || '').toLowerCase();
        const fields = p.getAll('field').map((f) => f.split(':'));
        const list = Array.from(lsrv.containers.values()).filter((c) => (!q || [c.title, c.description, c.information_id].some((x) => String(x || '').toLowerCase().includes(q)))
          && (!p.get('state') || c.revision.state === p.get('state')) && (!p.get('status') || c.revision.status === p.get('status')) && (!p.get('revision') || c.revision.code === p.get('revision'))
          && fields.every(([n, code]) => c.fields[n] === code));
        return Promise.resolve(json(list.map(view)));
      }
      const one = path.match(/^\/documents\/1\.0\/projects\/[^/]+\/containers\/([^/]+)(\/lock)?$/);
      if (one) {
        const c = lsrv.containers.get(one[1]);
        if (!c) return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
        const answer = () => json(view(c), { headers: { ETag: `"l${c.etag}"` } });
        if (method === 'GET') return Promise.resolve(answer());
        // Someone else's lock refuses every write before If-Match is looked at.
        if (c.lock && !c.lock.mine && Date.parse(c.lock.until) > Date.now()) return Promise.resolve(locked(c));
        if (one[2] && method === 'PUT') { const b = bodyOf(req); c.lock = { held_by: 'provare', since: new Date().toISOString(), until: later(b.minutes || 240), note: b.note || null, mine: true }; c.etag++; return Promise.resolve(answer()); }
        if (one[2] && method === 'DELETE') { c.lock = null; c.etag++; return Promise.resolve(answer()); }
        if (method === 'PATCH') { Object.assign(c, bodyOf(req)); c.etag++; return Promise.resolve(answer()); }
      }
      return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
    });
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    // The query's parameters: what is empty is left out, the fields as name:code.
    assert.equal(opencde.searchParams({ q: ' fas ', state: '', status: 'S1', fields: { type: 'A', number: '' } }), 'q=fas&status=S1&field=type%3AA');
    assert.equal(opencde.searchParams({ q: '  ', fields: {} }), '');
    assert.equal(opencde.lockOf({ lock: { held_by: 'x', until: '2000-01-01T00:00:00Z' } }), null, 'a lock whose time has passed binds no one');
    const realRequest = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE3)) lseen.push(req); return realRequest(req); };
    try {
      const connector = (await families.createConnector('opencde', { baseUrl: BASE3, clientId: 'dataspatium', clientSecret: '' })).connector;
      conns.push(connector);
      await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
      const pl = await places.pinServer(connector); pinned.push(pl.id);
      const ctx = await appCtx();
      const writer = D.require('ui/datasets/server-send').create(ctx);
      const serverPlace = D.require('ui/datasets/server-place');
      const key = 's:' + pl.id;
      const projectRow = (await serverPlace.loadChildren({ id: key })).find((r) => r.id.endsWith('|p|' + P3));
      assert.deepEqual(writer.menu(projectRow).map((i) => i.id), ['server-search', 'server-teams', 'server-template', 'server-template-lists', 'server-template-check', 'server-view', 'server-view-path', 'server-view-state', 'server-view-status', 'server-view-classification', 'server-view-type', 'server-view-team'], 'a server that searches offers it on the project');
      const docs = async () => (await serverPlace.loadChildren(projectRow)).filter((r) => r.rowAttrs && r.rowAttrs['data-server-doc']);
      assert.deepEqual((await docs()).map((r) => r.rowAttrs['data-server-doc']), ['k1', 'k2']);

      // Sök containrar: the text and a field of the identifier, and the project lists only what matches under a line that clears it.
      const searching = writer.search(projectRow);
      await answer('search', t('cde.search.go'), (body) => {
        assert.ok(body.querySelector('[data-server-search-status]').options, 'the template\'s status codes to choose from');
        setField(body, '[data-server-search-q]', 'fas'); setField(body, '[data-server-field="type"]', 'A');
      });
      await searching;
      let rows = await serverPlace.loadChildren(projectRow);
      assert.equal(lsrv.asked[lsrv.asked.length - 1], '?q=fas&field=type%3AA&$top=1000&$skip=0', 'the search on the server: ' + lsrv.asked[lsrv.asked.length - 1]);
      assert.ok(rows[0].rowAttrs['data-server-info'] === 'search' && rows[0].label.includes('"fas"') && rows[0].label.includes('type: A'), rows[0].label);
      assert.deepEqual(rows.filter((r) => r.rowAttrs['data-server-doc']).map((r) => r.rowAttrs['data-server-doc']), ['k1']);
      serverPlace.setQuery(projectRow.id, { q: 'finns inte' });
      rows = await serverPlace.loadChildren(projectRow);
      assert.equal(rows[rows.length - 1].label, t('places.server.search.none'), 'nothing matches, and the row says so');
      serverPlace.setQuery(projectRow.id, null);
      assert.equal((await docs()).length, 2, 'all again without the search');

      // Lås: for an hour with a note; the row says it is the person's own lock, and the menu renews and releases it.
      let k1 = (await docs()).find((r) => r.rowAttrs['data-server-doc'] === 'k1');
      assert.ok(writer.menu(k1).some((i) => i.id === 'server-lock') && !writer.menu(k1).some((i) => i.id === 'server-unlock'));
      const locking = writer.lock(k1);
      await answer('lock', t('cde.lock.take.go'), (body) => { setField(body, '[data-server-lock-minutes]', '60'); setField(body, '[data-server-lock-note]', 'Ritar fasaden'); });
      await locking;
      const put = lseen.filter((r) => r.method === 'PUT' && /\/lock$/.test(r.url)).pop();
      assert.deepEqual(bodyOf(put), { minutes: 60, note: 'Ritar fasaden' });
      k1 = (await docs()).find((r) => r.rowAttrs['data-server-doc'] === 'k1');
      assert.equal(k1.rowAttrs['data-server-locked'], 'mine');
      assert.ok(k1.sub.includes(t('places.server.locked.mine', { until: '' }).trim().split(' ')[0]), k1.sub);
      const mine = writer.menu(k1);
      assert.ok(mine.find((i) => i.id === 'server-lock').label === t('cde.lock.renew') && mine.some((i) => i.id === 'server-unlock'), mine.map((i) => i.id).join());

      // Someone else's lock: shown with who and until when, no writes in the menu, and a write refused with 423 in the person's words.
      lsrv.containers.get('k2').lock = { held_by: 'annan', since: new Date().toISOString(), until: later(90), note: 'Samordning', mine: false };
      const k2 = (await docs()).find((r) => r.rowAttrs['data-server-doc'] === 'k2');
      assert.ok(k2.rowAttrs['data-server-locked'] === 'other' && k2.sub.includes('annan'), k2.sub);
      assert.ok(!writer.menu(k2).some((i) => ['server-edit', 'server-lock', 'server-unlock', 'server-version'].includes(i.id)), writer.menu(k2).map((i) => i.id).join());
      const refused = await opencde.updateContainer(connector, P3, 'k2', { title: 'x' }, '"l1"').catch((e) => e);
      assert.equal(refused.status, 423); assert.equal(refused.heldBy, 'annan'); assert.ok(refused.until);
      assert.ok(String(refused.message).includes(t('opencde.err.locked', { who: 'annan', until: D.require('ui/i18n').formatDateTime(refused.until) })), refused.message);
      // When its time has passed it binds no one.
      lsrv.containers.get('k2').lock.until = '2000-01-01T00:00:00Z';
      assert.ok(!(await docs()).find((r) => r.rowAttrs['data-server-doc'] === 'k2').rowAttrs['data-server-locked'], 'an old lock is not shown');

      // Lås upp: one's own lock goes without asking.
      await writer.unlock(k1);
      assert.ok(lseen.some((r) => r.method === 'DELETE' && /\/k1\/lock$/.test(r.url)));
      assert.equal(lsrv.containers.get('k1').lock, null);
      assert.ok(!(await docs()).find((r) => r.rowAttrs['data-server-doc'] === 'k1').rowAttrs['data-server-locked']);
      // The journal's new actions have words.
      for (const k of ['cde.journal.locked', 'cde.journal.unlocked', 'cde.journal.outcome.released', 'cde.journal.outcome.overridden']) assert.ok(D.require('ui/i18n').has(k), k);
    } finally { http.request = realRequest; }
    return 'ok';
  }, 60000);

  test('server send: every dataset goes up in its own format: a model as its IFC file, a table read from a workbook as XLSX', async (assert) => {
    const ctx = await appCtx();
    const writer = D.require('ui/datasets/server-send').create(ctx);
    const model = await writer.choiceFields({ id: 'x-model', name: 'Hus', kind: 'model', model: { format: 'ifc' } });
    const [what, format] = /** @type {any[]} */ (model.els);
    assert.equal(what.value, 'original', "the model's IFC file, not a table of its elements");
    assert.ok(format.hidden, 'no file format for the original');
    assert.equal(model.value().what, 'original');
    what.value = 'dataset'; what.dispatchEvent(new Event('change'));
    assert.ok(!format.hidden, 'an export asks for its format');
    const csv = await writer.choiceFields({ id: 'x-table', name: 'Rum', kind: 'table', source: { kind: 'file', format: 'csv', fileName: 'rum.csv' } });
    assert.deepEqual(csv.value(), { what: 'dataset', format: 'csv' }, 'a CSV goes back as CSV');
    const xlsx = await writer.choiceFields({ id: 'x-book', name: 'Bok', kind: 'table', source: { kind: 'file', format: 'excel', fileName: 'Bok.XLSX' } });
    assert.deepEqual(xlsx.value(), { what: 'dataset', format: 'xlsx' }, 'a workbook as XLSX');
    const made = await writer.choiceFields({ id: 'x-new', name: 'Ny', kind: 'table' });
    assert.deepEqual(made.value(), { what: 'dataset', format: 'csv' }, 'a table made in the app as CSV');
    const exporter = D.require('io/export');
    assert.deepEqual(exporter.ownChoice({ kind: 'table', source: { format: 'geojson', fileName: 'punkter.geojson' } }, { geometry: true }), { what: 'dataset', format: 'geojson' }, 'a GeoJSON layer as GeoJSON');
    assert.deepEqual(exporter.ownChoice({ kind: 'table', source: { format: 'geojson', fileName: 'punkter.geojson' } }, { geometry: false }), { what: 'dataset', format: 'csv' }, 'not without geometry');
    assert.deepEqual(exporter.ownChoice({ kind: 'graph', source: { format: 'graph', fileName: 'natet.graphml' } }), { what: 'dataset', format: 'graphml' }, 'a graph as GraphML');
    assert.deepEqual(exporter.ownChoice({ kind: 'table', source: { format: 'mif', fileName: 'lager.mif' } }, { geometry: true }), { what: 'dataset', format: 'geojson' }, 'a map layer in a format the app does not write: GeoJSON');
    return 'ok';
  });

  test('server send: the boundary list per team and the status per element as tables, without asking the server (PLAN 11, SA-388)', async (assert) => {
    const lists = D.require('data/cde-lists');
    const cs = [
      { document_id: 'a', information_id: 'PRJ-A-0001', title: 'Arkitekt', team_id: 't1', team_name: 'Arkitekterna', latest_version: { version_index: 3 }, revision: { code: 'P02', status: 'BH', state: 'wip' } },
      { document_id: 'k', information_id: 'PRJ-K-0001', title: 'Stomme', team: { team_id: 't2', name: 'Konstruktörerna' }, latest_version: { version_index: 2 }, revision: { code: 'P01', status: 'BH', state: 'published' } },
      { document_id: 'x', information_id: 'PRJ-X-0001', title: 'Utan lag', latest_version: { version_index: 1 }, revision: { code: '', status: '', state: 'wip' } },
    ];
    const revs = { a: [{ state: 'published', version_indexes: [1, 2] }, { state: 'wip', version_indexes: [3] }], k: [{ state: 'published', version_indexes: [1, 2] }], x: [] };
    const rows = lists.boundaryRows(cs, (id) => revs[id] || null);
    assert.deepEqual(rows.map((r) => [r[0], r[2], r[7], r[8], r[9]]), [['Arkitekterna', 'PRJ-A-0001', 3, 2, 'ja'], ['Konstruktörerna', 'PRJ-K-0001', 2, 2, 'nej'], ['', 'PRJ-X-0001', 1, null, 'okänt']], 'per team, those without last: ' + JSON.stringify(rows));
    assert.deepEqual(lists.teamsOf(rows).map((x) => [x.id, x.containers, x.changed]), [['t1', 1, 1], ['t2', 1, 0], ['', 1, 0]]);
    assert.equal(rows[0].length, lists.BOUNDARY.length, 'a value per column');
    const g = (c) => c.repeat(22);
    const st = lists.statusRows([{ global_id: g('A'), status: 'STARTED', at: '2026-12-01T08:00:00Z', by: 'snickare', team_id: 't1' }, { global_id: g('B'), status: 'DONE', at: '2026-12-02T08:00:00Z' },
      { global_id: g('A'), status: 'DONE', at: '2026-12-03T08:00:00Z', note: 'Klar' }, { global_id: 'kort', status: 'DONE' }, { global_id: g('A'), status: 'CHECKED', at: '2026-12-02T09:00:00Z' }]);
    assert.deepEqual(st.map((r) => [r[0].slice(0, 1), r[1], r[5], r[6]]), [['A', 'DONE', 'Klar', 3], ['B', 'DONE', '', 1]], 'the latest per GlobalId, with how many: ' + JSON.stringify(st));
    return 'ok';
  });

  test('server send: a decision on a revision is read, refused when bad, recorded under If-Match once, and the status journal is read page by page (PLAN 11, L4, T5)', async (assert) => {
    const BASE4 = 'dataspatium-asset://serverwrite-decision/four';
    const P4 = 'dddddddd-1111-4222-8333-555555555555';
    const dseen = [];
    const dsrv = { actions: /** @type {string[]|null} */ (null), decision: null, etag: 1, statusPages: 0 };
    const g = (c) => c.repeat(22);
    const dext = { enabled: true, parts: ['list', 'revisions', 'decision', 'information_models', 'element_status'], states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}' };
    const box = () => ({ document_id: 'm1', title: 'Lovmodellen', information_id: 'PRJ-A-0001', team_id: 't1', team_name: 'Arkitekterna', path: '/', latest_version: { version_index: 2, files: [{ file_name: 'hus.ifc' }] }, revision: { revision_id: 'rv1', number: 1, code: 'P01', status: 'BL', state: 'published' }, actions: [] });
    D.net.virtual('serverwrite-decision/four/', (url) => {
      const req = dseen[dseen.length - 1] || { method: 'GET', headers: {}, body: '' };
      const u = new URL(url);
      const path = url.slice(BASE4.length).split('?')[0] || '/';
      const method = String(req.method || 'GET').toUpperCase();
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE4 + '/foundation/oauth2/auth', oauth2_token_url: BASE4 + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: dext } }));
      if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: P4, name: 'Lovprojektet' }]));
      const root = `/documents/1.0/projects/${P4}/`;
      if (path === '/bcf/3.0/projects/' + P4 && dsrv.actions) return Promise.resolve(json({ project_id: P4, name: 'Lovprojektet', authorization: { project_actions: dsrv.actions } }));
      if (path === root + 'containers') return Promise.resolve(json([box()]));
      if (path === root + 'containers/m1') return Promise.resolve(json(box(), { headers: { ETag: `"d${dsrv.etag}"` } }));
      if (path === root + 'containers/m1/revisions') return Promise.resolve(json([{ revision_id: 'rv1', number: 1, state: 'published', version_indexes: [1, 2] }]));
      if (path === root + 'containers/m1/revisions/rv1/decision') {
        if (method === 'GET') return Promise.resolve(dsrv.decision ? json(dsrv.decision) : json({ message: 'Not Found' }, { status: 404 }));
        if ((req.headers || {})['If-Match'] !== `"d${dsrv.etag}"`) return Promise.resolve(json({ code: 'precondition_failed', message: 'stale' }, { status: 412 }));
        if (dsrv.decision) return Promise.resolve(json({ code: 'conflict', message: 'decided' }, { status: 409 }));
        dsrv.decision = Object.assign(bodyOf(req), { decided_by: 'handlaggare', recorded_at: '2026-12-15T10:00:00Z', signature: { kind: 'container_revision_decision', v: 1, signature: 'x' } });
        dsrv.etag++;
        return Promise.resolve(json(dsrv.decision, { status: 201 }));
      }
      if (path === root + 'information-models') return Promise.resolve(json([{ model_id: 'im1', name: 'Huset', member_count: 1, actions: [] }]));
      if (path === root + 'information-models/im1/element-status') {
        if (method === 'POST') return Promise.resolve(json(Object.assign(bodyOf(req), { by: 'snickare', recorded_at: '2026-12-15T11:00:00Z', team_id: 't1' }), { status: 201 }));
        dsrv.statusPages++;
        const since = u.searchParams.get('since');
        if (!since) return Promise.resolve(json({ items: [{ global_id: g('A'), status: 'STARTED', at: '2026-12-10T08:00:00Z' }, { global_id: g('B'), status: 'DONE', at: '2026-12-10T09:00:00Z' }], next: 'c2' }));
        if (since === 'c2') return Promise.resolve(json({ items: [{ global_id: g('A'), status: 'DONE', at: '2026-12-11T08:00:00Z' }], next: 'c3' }));
        return Promise.resolve(json({ items: [], next: 'c3' }));
      }
      return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
    });
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    let bad = null;
    try { opencde.decisionBody({ case_number: 'BN 2026-123', outcome: 'granted', decided_on: '15/12/2026', authority: 'Byggnadsnämnden' }); } catch (err) { bad = err; }
    assert.ok(bad && bad.field === 'decided_on' && bad.message === t('cde.decision.err.decided_on'), 'a date not YYYY-MM-DD is refused in the person\'s words');
    assert.deepEqual(opencde.decisionBody({ case_number: ' BN 2026-123 ', outcome: 'refused', decided_on: '2026-12-15', authority: 'Byggnadsnämnden', note: '' }), { case_number: 'BN 2026-123', outcome: 'refused', decided_on: '2026-12-15', authority: 'Byggnadsnämnden' }, 'trimmed, an empty note left out');
    const realRequest = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE4)) dseen.push(req); return realRequest(req); };
    try {
      const connector = (await families.createConnector('opencde', { baseUrl: BASE4, clientId: 'dataspatium', clientSecret: '' })).connector;
      conns.push(connector);
      await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
      assert.equal(await opencde.revisionDecision(connector, P4, 'm1', 'rv1'), null, 'none yet');
      const pl = await places.pinServer(connector); pinned.push(pl.id);
      const ctx = await appCtx();
      const writer = D.require('ui/datasets/server-send').create(ctx);
      const serverPlace = D.require('ui/datasets/server-place');
      const projectRow = (await serverPlace.loadChildren({ id: 's:' + pl.id })).find((r) => r.id.endsWith('|p|' + P4));
      assert.ok(writer.menu(projectRow).some((i) => i.id === 'server-teams'), 'the boundary list on the project');
      const doc = (await serverPlace.loadChildren(projectRow)).find((r) => r.rowAttrs && r.rowAttrs['data-server-doc'] === 'm1');
      assert.ok(doc.sub.includes('Arkitekterna'), 'the team from team_name: ' + doc.sub);
      assert.ok(writer.menu(doc).some((i) => i.id === 'server-decision'), 'a published revision offers its decision');

      // One who may not write it is told so in the menu and before any form (P-2378); the project's manager gets the form.
      assert.equal(writer.menu(doc).find((i) => i.id === 'server-decision').tip, t('permitreview.server.who'));
      dsrv.actions = ['createTopic', 'createDocument']; const asking = writer.decision(doc);
      const whoAsked = await waitFor(() => document.querySelector('dialog[open] [data-server-decision-who]'), 8000, 'who may write it');
      assert.ok(whoAsked.textContent.includes(t('permitreview.server.who')) && whoAsked.textContent.includes(t('cde.decision.notyet')) && !document.querySelector('[data-server-decision-case]'), whoAsked.textContent);
      /** @type {any} */ (whoAsked.closest('dialog')).close(); await asking; assert.ok(!dseen.some((r) => r.method === 'POST' && /\/decision$/.test(r.url)), 'nothing sent');
      dsrv.actions = ['update', 'createTopic', 'createDocument'];

      // Beslut på revisionen: the form, sent under the container's ETag; the second time it is read back with its signature.
      const deciding = writer.decision(doc);
      await answer('decision', t('cde.decision.go'), (body) => { setField(body, '[data-server-decision-case]', 'BN 2026-123'); setField(body, '[data-server-decision-outcome]', 'supplement_requested'); setField(body, '[data-server-decision-authority]', 'Byggnadsnämnden'); });
      await deciding;
      const post = dseen.filter((r) => r.method === 'POST' && /\/decision$/.test(r.url)).pop();
      assert.ok(post && post.headers['If-Match'] === '"d1"', 'under If-Match');
      const sent = bodyOf(post);
      assert.ok(sent.case_number === 'BN 2026-123' && sent.outcome === 'supplement_requested' && /^\d{4}-\d{2}-\d{2}$/.test(sent.decided_on) && sent.authority === 'Byggnadsnämnden' && !('note' in sent), JSON.stringify(sent));
      const reading = writer.decision(doc);
      const shown = await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="decision"][data-server-decision]'), 8000, 'the decision shown');
      assert.ok(shown.getAttribute('data-server-decision') === 'supplement_requested' && shown.textContent.includes('BN 2026-123') && shown.textContent.includes(t('cde.decision.signed')), shown.textContent);
      /** @type {any} */ (shown.closest('dialog')).close();
      await reading;
      const again = await opencde.recordDecision(connector, P4, 'm1', 'rv1', { case_number: 'BN 2', outcome: 'granted', decided_on: '2026-12-16', authority: 'Nämnden' }).catch((e) => e);
      assert.equal(again.status, 409, 'one decision per revision');

      // Gränsdragningslista per lag: a table with the team and whether the container changed since its published revision.
      await writer.teamList(projectRow);
      const teams = await waitFor(() => ctx.store.get().datasets.find((d) => d.name === t('cde.teams.name', { project: projectRow.label })), 5000, 'the boundary list');
      made.push(teams.id);
      const trows = await datasets.query(teams.id, {});
      assert.ok(trows.length === 1 && trows[0][0] === 'Arkitekterna' && trows[0][9] === 'nej' && Number(trows[0][8]) === 2, JSON.stringify(trows));

      // Status per element: the journal page by page until it stops, the latest per GlobalId.
      const modelsRow = (await serverPlace.loadChildren(projectRow)).find((r) => r.rowAttrs && r.rowAttrs['data-server-models']);
      const model = (await serverPlace.loadChildren(modelsRow)).find((r) => r.rowAttrs && r.rowAttrs['data-server-model'] === 'im1');
      assert.ok(writer.menu(model).some((i) => i.id === 'server-model-status'), 'a model offers its status');
      await writer.statusTable(model);
      const status = await waitFor(() => ctx.store.get().datasets.find((d) => d.name === t('cde.status.name', { model: model.label })), 5000, 'the status table');
      made.push(status.id);
      // The table says where it came from: the server, the project and the model (J136).
      const from = status.source.cdeList;
      assert.deepEqual([from.connectorName, from.projectName, from.modelName, from.what], [connector.name, 'Lovprojektet', model.label, 'element_status']);
      const srows = await datasets.query(status.id, {});
      assert.deepEqual(srows.map((r) => [String(r[0]).slice(0, 1), r[1], Number(r[6])]), [['A', 'DONE', 2], ['B', 'DONE', 1]], JSON.stringify(srows));
      assert.equal(dsrv.statusPages, 3, 'three pages, the last empty');
      const posted = await opencde.addElementStatus(connector, P4, 'im1', { global_id: g('C'), status: 'STARTED', note: 'Påbörjad' });
      assert.ok(posted.team_id === 't1' && /^[0-9a-f-]{36}$/.test(bodyOf(dseen.filter((r) => r.method === 'POST').pop()).client_id), 'a status sent with its own id');
      const refused = await opencde.addElementStatus(connector, P4, 'im1', { global_id: 'kort', status: 'DONE' }).catch((e) => e);
      assert.equal(refused.field, 'global_id', 'a GlobalId of 22 characters');
    } finally { http.request = realRequest; }
    return 'ok';
  }, 60000);

  test('server send: in a project with teams the team is asked for when there is a choice, kept for the next time, and changed by a manager (P-172)', async (assert) => {
    const BASE4 = 'dataspatium-asset://serverwrite-teams/four';
    const P4 = 'dddddddd-1111-4222-8333-555555555555';
    const NAMES = { a: 'Arkitektur', k: 'Konstruktion', v: 'VVS' };
    /** The person's role and teams, and what the server holds; `list` is the managers' list of teams (null: the scope is missing). */
    const w = { role: 'editor', mine: ['a', 'k'], n: 0, containers: new Map(), models: [], scope: '', posts: 0 };
    const tseen = [];
    const teamOf = (id) => (id ? { team_id: id, name: NAMES[id] } : null);
    const insider = (c) => w.role === 'manager' || !c.team || w.mine.includes(c.team.team_id);
    const view = (c) => Object.assign({}, c, { actions: insider(c) ? ['update', 'upload', 'share'] : [] });
    /** Dataregium's rule for what is new (`_team`): the refusal, or the team. */
    const given = (b) => {
      if (b.team_id) return w.role !== 'manager' && !w.mine.includes(b.team_id) ? { no: json({ message: 'Only a manager gives a container to a team the uploader is not in' }, { status: 403 }) } : { team: teamOf(b.team_id) };
      return w.mine.length === 1 ? { team: teamOf(w.mine[0]) } : { no: json({ code: 'validation_error', message: "name the container's team with team_id: you are in " + (w.mine.length ? 'several' : 'no team') }, { status: 400 }) };
    };
    D.net.virtual('serverwrite-teams/four/', (url) => {
      const req = tseen[tseen.length - 1] || { method: 'GET', headers: {} };
      const path = (url.startsWith(BASE4) ? url.slice(BASE4.length) : new URL(url).pathname).split('?')[0];
      const method = String(req.method || 'GET').toUpperCase();
      const root = `/documents/1.0/projects/${P4}/`;
      const reply = (data, extra) => Promise.resolve(json(data, extra));
      if (path === '/foundation/versions') return reply({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return reply({ oauth2_auth_url: BASE4 + '/foundation/oauth2/auth', oauth2_token_url: BASE4 + '/foundation/oauth2/token', supported_oauth2_flows: ['authorization_code_grant'] });
      if (path === '/foundation/oauth2/token') return reply(Object.assign({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }, w.scope ? { scope: w.scope } : {}));
      if (path === '/.well-known/dataregium') return reply({ server: { name: 'Dataregium' }, apis: {}, extensions: { project_administration: { enabled: true, url: '/manage/1.0/projects', teams_url: '/manage/1.0/projects/{project_id}/teams', scope: 'project' },
        containers: { enabled: true, team_visibility: true, parts: ['list', 'update', 'create', 'information_models'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}' } } });
      if (path === '/bcf/3.0/projects') return reply([{ project_id: P4, name: 'Teamprojektet' }]);
      if (path === '/bcf/3.0/projects/' + P4) return reply(Object.assign({ project_id: P4, name: 'Teamprojektet' }, /[?&]includeAuthorization=true/.test(url) ? { authorization: { project_actions: w.role === 'manager' ? ['update', 'createTopic', 'createDocument'] : ['createTopic', 'createDocument'] } } : {}));
      if (path === `/manage/1.0/projects/${P4}/teams`) return w.role === 'manager' && /project/.test(w.scope) ? reply({ items: Object.keys(NAMES).map(teamOf), total: 3 }) : reply({ code: 'forbidden', message: 'no' }, { status: 403 });
      if (path === root + 'containers' && method === 'POST') {
        w.posts++;
        const b = bodyOf(req); const g = given(b);
        if (g.no) return Promise.resolve(g.no);
        const c = { document_id: 'n' + (++w.n), information_id: null, fields: {}, title: b.title, description: '', path: b.path || '/', team: g.team, latest_version: null, revision: { revision_id: 'r1', number: 1, code: '', status: '', state: 'wip' }, etag: 1 };
        w.containers.set(c.document_id, c);
        return reply({ container: view(c) }, { status: 201 });
      }
      if (path === root + 'containers') return reply(Array.from(w.containers.values()).map(view));
      if (path === root + 'information-models' && method === 'POST') {
        const b = bodyOf(req); const g = given(b);
        if (g.no) return Promise.resolve(g.no);
        const m = { model_id: 'm1', name: b.name, description: b.description || '', team: g.team, actions: ['update'] };
        w.models.push(m);
        return reply(m, { status: 201 });
      }
      if (path === root + 'information-models') return reply(w.models);
      const one = path.match(/\/containers\/([^/]+)$/);
      const c = one && w.containers.get(one[1]);
      if (!c) return reply({ message: 'Not Found' }, { status: 404 });
      if (method === 'PATCH') { const b = bodyOf(req); if ('team_id' in b) { c.team = teamOf(b.team_id); delete b.team_id; } Object.assign(c, b); c.etag++; }
      return reply(view(c), { headers: { ETag: `"n${c.etag}"` } });
    });
    const seed = (id, team) => w.containers.set(id, { document_id: id, title: id, information_id: null, fields: {}, description: '', path: '/', team: teamOf(team), latest_version: null, revision: null, etag: 1 });
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const realRequest = http.request; const realKept = localStorage.getItem('dataspatium.cde.team');
    localStorage.removeItem('dataspatium.cde.team');
    http.request = (req) => { if (String(req.url).startsWith(BASE4)) tseen.push(req); return realRequest(req); };
    try {
      const connector = (await families.createConnector('opencde', { baseUrl: BASE4, clientId: 'dataspatium', clientSecret: '' })).connector;
      conns.push(connector);
      await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
      const pl = await places.pinServer(connector); pinned.push(pl.id);
      const ctx = await appCtx();
      const table = await ctx.services.importer.run(new File(['rum,yta\nA,12\n'], 'team.csv', { type: 'text/csv' }), {}, null, 'Teamtabell');
      made.push(table.id);
      await waitFor(() => ctx.store.get().datasets.some((d) => d.id === table.id), 5000, 'the dataset in the store');
      const writer = D.require('ui/datasets/server-send').create(ctx);
      const target = { id: 's:' + pl.id + '|p|' + P4 };
      const sendText = t('cde.container.new.send');
      const teamEl = (body) => /** @type {any} */ (body.querySelector('[data-server-team]'));
      const shown = (body) => !!teamEl(body) && !teamEl(body).closest('[hidden]');
      const labels = (body) => teamEl(body).options.map((o) => o.label);
      const lastPost = (re) => bodyOf(tseen.filter((r) => r.method === 'POST' && re.test(r.url)).pop());
      const toasts = () => Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join('|');

      // An editor in two teams, of which the containers show one: the server asks, and the same dialog comes again with the question.
      seed('x1', 'a'); seed('x2', 'v');
      let sending = writer.send(target, [table.id]);
      await answer('create', sendText, (body) => { assert.ok(!shown(body), 'no question while the app knows of no choice'); setField(body, '[data-server-title]', 'Rummen'); });
      await waitFor(() => w.posts === 1, 8000, 'the first try');
      await answer('create', sendText, (body) => {
        assert.ok(shown(body), 'the team asked for');
        assert.equal(body.querySelector('[data-server-team-note]').textContent, t('cde.team.ask.several'));
        assert.equal(/** @type {any} */ (body.querySelector('[data-server-title]')).value, 'Rummen', 'what was written is kept');
        assert.deepEqual(labels(body), [t('cde.team.choose'), 'Arkitektur', 'VVS'], 'the person\'s own team first');
        teamEl(body).value = 'v';
      });
      await waitFor(() => w.posts === 2, 8000, 'the second try');
      // A team the person is not in: said, and asked again.
      await answer('create', sendText, (body) => { assert.equal(body.querySelector('[data-server-team-note]').textContent, t('cde.team.err.foreign')); teamEl(body).value = 'a'; });
      await sending;
      assert.equal(lastPost(/\/containers$/).team_id, 'a');
      assert.equal(w.containers.get('n1').team.name, 'Arkitektur');
      // The next time the question is there at once, with the team last chosen.
      sending = writer.send(target, [table.id]);
      await answer('create', sendText, (body) => assert.ok(shown(body) && teamEl(body).value === 'a', 'the last team chosen'));
      await sending;
      assert.ok(w.posts === 4 && lastPost(/\/containers$/).team_id === 'a', 'one try was enough');
      // A new information model goes the same way.
      const creating = writer.newModel({ id: target.id + '|m' });
      await answer('model-new', t('common.save'), (body) => { assert.equal(teamEl(body).value, 'a'); setField(body, '[data-server-model-name]', 'Huset'); });
      await creating;
      assert.deepEqual(lastPost(/\/information-models$/), { name: 'Huset', team_id: 'a' });
      // Neither may an editor change a container's team.
      const row = { id: target.id + '|d|n1', label: 'Rummen' };
      let editing = writer.edit(row);
      await answer('edit', t('common.cancel'), (body) => assert.ok(!teamEl(body), 'no team for an editor'));
      await editing;

      // In no team: only a manager can answer, so an editor is told whom to ask.
      localStorage.removeItem('dataspatium.cde.team'); w.mine = []; w.containers.clear(); w.models.length = 0; seed('x1', 'a'); seed('x2', 'v');
      sending = writer.send(target, [table.id]);
      await answer('create', sendText);
      await sending;
      assert.ok(toasts().includes(t('cde.team.err.none')), toasts());

      // A manager chooses among the teams at once, and changes a container's team where its details are.
      w.role = 'manager'; w.scope = 'profile bcf documents project'; w.mine = ['k'];
      await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
      sending = writer.send(target, [table.id]);
      await answer('create', sendText, (body) => {
        assert.ok(shown(body) && teamEl(body).value === '', 'the server\'s own choice until another is made');
        assert.deepEqual(labels(body).sort(), ['Arkitektur', 'Konstruktion', 'VVS', t('cde.team.own')].sort(), 'all the project\'s teams');
      });
      await sending;
      assert.ok(!('team_id' in lastPost(/\/containers$/)) && w.containers.get('n3').team.team_id === 'k', 'the manager\'s one team, by the server');
      const mrow = { id: target.id + '|d|n3', label: 'Teamtabell' };
      editing = writer.edit(mrow);
      await answer('edit', t('common.save'), (body) => { assert.equal(teamEl(body).value, 'k'); teamEl(body).value = 'v'; });
      await editing;
      const patch = tseen.filter((r) => r.method === 'PATCH').pop();
      assert.ok(patch.headers['If-Match'] === '"n1"' && JSON.stringify(bodyOf(patch)) === '{"team_id":"v"}', 'only the team, under If-Match: ' + patch.body);
      editing = writer.edit(mrow);
      await answer('edit', t('common.save'), (body) => { teamEl(body).value = ''; });
      await editing;
      assert.equal(w.containers.get('n3').team, null, 'no team: the whole project\'s');
    } finally {
      http.request = realRequest; D.net.unvirtual('serverwrite-teams/four/');
      if (realKept === null) localStorage.removeItem('dataspatium.cde.team'); else localStorage.setItem('dataspatium.cde.team', realKept);
    }
    return 'ok';
  }, 90000);

  test('server send: a server that lists its teams gives a list with the person\'s own first, and a 400 with a field is told by that field in the app\'s words (P-570, P-571)', async (assert) => {
    const BASE5 = 'dataspatium-asset://serverwrite-teamlist/five';
    const P5 = 'eeeeeeee-1111-4222-8333-555555555555';
    const NAMES = { a: 'Arkitektur', k: 'Konstruktion', v: 'VVS' };
    /** The person's role and teams; the project's teams; the refusal the next POST or PATCH gets; whether the list fails. */
    const w = { role: 'editor', mine: ['k'], teams: ['a', 'k', 'v'], refuse: /** @type {any} */ (null), broken: false, n: 0, containers: new Map() };
    const lseen = [];
    const BAD = '<img src=x onerror="globalThis.dmTeamXss = 1">';
    const bad = (field) => json({ code: 'validation_error', message: 'Invalid request. ' + BAD, field }, { status: 400 });
    D.net.virtual('serverwrite-teamlist/five/', (url) => {
      const req = lseen[lseen.length - 1] || { method: 'GET', headers: {} };
      const path = (url.startsWith(BASE5) ? url.slice(BASE5.length) : new URL(url).pathname).split('?')[0];
      const method = String(req.method || 'GET').toUpperCase();
      const root = `/documents/1.0/projects/${P5}/`;
      const reply = (data, extra) => Promise.resolve(json(data, extra));
      if (path === '/foundation/versions') return reply({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return reply({ oauth2_auth_url: BASE5 + '/foundation/oauth2/auth', oauth2_token_url: BASE5 + '/foundation/oauth2/token', supported_oauth2_flows: ['authorization_code_grant'] });
      if (path === '/foundation/oauth2/token') return reply({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 });
      if (path === '/.well-known/dataregium') return reply({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: { enabled: true, team_visibility: true, parts: ['list', 'update', 'create', 'information_models', 'requirements', 'teams'], teams_url: '/documents/1.0/projects/{project_id}/teams',
        list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}', requirements_url: '/documents/1.0/projects/{project_id}/information-requirements' } } });
      if (path === '/bcf/3.0/projects') return reply([{ project_id: P5, name: 'Teamlistan' }]);
      if (path === '/bcf/3.0/projects/' + P5) return reply(Object.assign({ project_id: P5, name: 'Teamlistan' }, /[?&]includeAuthorization=true/.test(url) ? { authorization: { project_actions: w.role === 'manager' ? ['update', 'createTopic', 'createDocument'] : ['createTopic', 'createDocument'] } } : {}));
      if (path === root + 'teams') return w.broken ? reply({ message: 'no' }, { status: 403 }) : reply({ items: w.teams.map((id) => ({ team_id: id, name: NAMES[id], mine: w.mine.includes(id) })), total: w.teams.length });
      if ((method === 'POST' || method === 'PATCH') && w.refuse) { const field = w.refuse; w.refuse = null; return Promise.resolve(bad(field)); }
      if (path === root + 'containers' && method === 'POST') {
        const b = bodyOf(req);
        if (b.team_id && !w.teams.includes(b.team_id)) return reply({ code: 'validation_error', message: 'the project has no such team', field: 'team_id' }, { status: 400 });
        const c = { document_id: 'n' + (++w.n), information_id: null, fields: {}, title: b.title, description: '', path: b.path || '/', team: b.team_id ? { team_id: b.team_id, name: NAMES[b.team_id] } : null, latest_version: null, revision: null, etag: 1, actions: ['update'] };
        w.containers.set(c.document_id, c);
        return reply({ container: c }, { status: 201 });
      }
      if (path === root + 'containers') return reply(Array.from(w.containers.values()));
      if (path === root + 'information-models' && method === 'POST') return reply(Object.assign({ model_id: 'm1' }, bodyOf(req)), { status: 201 });
      if (path === root + 'information-requirements' && method === 'POST') return reply(Object.assign({ requirement_id: 'q1' }, bodyOf(req)), { status: 201 });
      if (path === root + 'information-models' || path === root + 'information-requirements') return reply([]);
      const one = path.match(/\/containers\/([^/]+)$/);
      const c = one && w.containers.get(one[1]);
      if (!c) return reply({ message: 'Not Found' }, { status: 404 });
      if (method === 'PATCH') { Object.assign(c, bodyOf(req)); c.etag++; }
      return reply(c, { headers: { ETag: `"n${c.etag}"` } });
    });
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const realRequest = http.request; const realKept = localStorage.getItem('dataspatium.cde.team');
    localStorage.removeItem('dataspatium.cde.team');
    http.request = (req) => { if (String(req.url).startsWith(BASE5)) lseen.push(req); return realRequest(req); };
    try {
      const connector = (await families.createConnector('opencde', { baseUrl: BASE5, clientId: 'dataspatium', clientSecret: '' })).connector;
      conns.push(connector);
      await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
      const pl = await places.pinServer(connector); pinned.push(pl.id);
      const ctx = await appCtx();
      const table = await ctx.services.importer.run(new File(['rum,yta\nA,12\n'], 'teamlista.csv', { type: 'text/csv' }), {}, null, 'Listtabell');
      made.push(table.id);
      await waitFor(() => ctx.store.get().datasets.some((d) => d.id === table.id), 5000, 'the dataset in the store');
      const writer = D.require('ui/datasets/server-send').create(ctx);
      const target = { id: 's:' + pl.id + '|p|' + P5 };
      const go = t('cde.container.new.send');
      const teamEl = (body) => /** @type {any} */ (body.querySelector('[data-server-team]'));
      const noteOf = (body) => { const el = body.querySelector('[data-server-team-note]'); return el.hidden ? '' : el.textContent; };
      const optionsOf = (body) => Array.from(teamEl(body).querySelectorAll('option')).map((/** @type {any} */ o) => [o.parentElement.label || '', o.textContent, o.disabled]);
      const errorOf = (body, sel) => { const el = body.querySelector(sel); return el.getAttribute('error') ? el.querySelector('.dm-field-error').textContent : ''; };
      const posts = (re) => lseen.filter((r) => r.method === 'POST' && re.test(r.url)).map(bodyOf);
      const again = (n) => waitFor(() => posts(/\/containers$/).length === n, 8000, 'try ' + n);
      const listReads = () => lseen.filter((r) => /\/teams$/.test(r.url)).length;
      const toasts = () => Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join('|');

      assert.equal(listReads(), 0, 'the teams are not read before the person sends something');
      // In one team: it is chosen, first in the list; the others are only a manager's to take.
      let sending = writer.send(target, [table.id]);
      await answer('create', go, (body) => {
        assert.equal(teamEl(body).value, 'k', 'the one team chosen beforehand');
        assert.deepEqual(optionsOf(body), [[t('cde.team.group.own'), 'Konstruktion', false], [t('cde.team.group.managers'), 'Arkitektur', true], [t('cde.team.group.managers'), 'VVS', true]], 'the own team first');
        w.refuse = 'title';
      });
      await again(1);
      assert.equal(listReads(), 1);
      assert.equal(lseen.find((r) => /\/teams$/.test(r.url)).headers.Authorization, 'Bearer token-for-the-test', 'with the sign-in of the rest');
      assert.ok(!lseen.some((r) => r.method === 'GET' && /\/(containers|information-models|information-requirements)$/.test(String(r.url).split('?')[0])), 'nothing else is read to guess the teams');
      // The title refused: the same dialog again, the error by the title in the app's words, and what was chosen is kept.
      await answer('create', go, (body) => {
        assert.equal(errorOf(body, '[data-server-title]'), t('cde.field.title'));
        assert.ok(!body.closest('dialog').textContent.includes('Invalid request') && !body.querySelector('img'), 'none of the server\'s words');
        assert.equal(errorOf(body, '[data-server-path]'), '', 'only by the field that was wrong');
        assert.equal(teamEl(body).value, 'k');
        setField(body, '[data-server-title]', 'Rummen'); w.refuse = 'path';
      });
      await again(2);
      await answer('create', go, (body) => {
        assert.ok(errorOf(body, '[data-server-title]') === '' && errorOf(body, '[data-server-path]') === t('cde.field.path'), 'the old error is gone, the new one is by the path');
      });
      await sending;
      assert.ok(posts(/\/containers$/).length === 3 && posts(/\/containers$/)[2].team_id === 'k' && posts(/\/containers$/)[2].title === 'Rummen');
      // A field the dialog does not have is told at the top of the form, as text, and what was written is kept (P-665).
      w.refuse = 'unknown_field';
      sending = writer.send(target, [table.id]);
      await answer('create', go, (body) => setField(body, '[data-server-title]', 'Rummen igen'));
      const note = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="create"] [data-server-form-note]'), 8000, 'the form again'));
      assert.ok(note.textContent.includes('Invalid request') && !note.querySelector('img') && /** @type {any} */ (globalThis).dmTeamXss === undefined && note.parentElement.firstElementChild === note, 'the server\'s words as text, first: ' + note.textContent);
      await answer('create', t('common.cancel'), (body) => assert.equal(/** @type {any} */ (body.querySelector('[data-server-title]')).value, 'Rummen igen'));
      await sending;

      // In two: one has to be chosen, and nothing goes before that.
      w.mine = ['k', 'v']; localStorage.removeItem('dataspatium.cde.team');
      const before = posts(/\/containers$/).length;
      sending = writer.send(target, [table.id]);
      await answer('create', go, (body) => assert.ok(teamEl(body).value === '' && noteOf(body) === '', 'none chosen for the person'));
      await waitFor(() => { const b = document.querySelector('dialog[open] [data-server-dialog="create"]'); return b && noteOf(b); }, 8000, 'the team asked for');
      assert.equal(posts(/\/containers$/).length, before, 'nothing sent without a team');
      // The team is taken away between the list and the sending: told by the list, which is read again.
      await answer('create', go, (body) => { assert.equal(noteOf(body), t('cde.team.ask.several')); teamEl(body).value = 'v'; w.teams = ['a', 'k']; w.mine = ['k']; });
      await again(before + 1);
      await answer('create', go, (body) => { assert.equal(noteOf(body), t('cde.team.err.gone')); assert.equal(teamEl(body).value, 'k'); });
      await sending;
      assert.equal(posts(/\/containers$/).pop().team_id, 'k');

      // An information model: a refused name by the name; an empty one never leaves.
      const creating = writer.newModel({ id: target.id + '|m' });
      await answer('model-new', t('common.save'));
      await waitFor(() => { const b = document.querySelector('dialog[open] [data-server-dialog="model-new"]'); return b && errorOf(b, '[data-server-model-name]') === t('cde.field.name.empty'); }, 8000, 'a name asked for');
      await answer('model-new', t('common.save'), (body) => { setField(body, '[data-server-model-name]', 'Huset'); w.refuse = 'name'; });
      await waitFor(() => { const b = document.querySelector('dialog[open] [data-server-dialog="model-new"]'); return b && errorOf(b, '[data-server-model-name]') === t('cde.field.name'); }, 8000, 'the name refused');
      await answer('model-new', t('common.save'));
      await creating;
      assert.deepEqual(posts(/\/information-models$/).pop(), { name: 'Huset', team_id: 'k' });

      // In none, and no manager: told before anything is written.
      w.mine = [];
      const count = posts(/\/containers$/).length;
      await writer.send(target, [table.id]);
      assert.ok(toasts().includes(t('cde.team.err.none')) && posts(/\/containers$/).length === count, toasts());

      // A manager may take any; the requirement's team comes from the same list, and a refused team is told by it.
      w.role = 'manager'; w.mine = ['k']; w.teams = ['a', 'k', 'v'];
      sending = writer.send(target, [table.id]);
      await answer('create', go, (body) => { assert.ok(teamEl(body).value === 'k' && optionsOf(body).every((o) => !o[2]), 'all to choose from'); teamEl(body).value = 'a'; });
      await sending;
      assert.equal(posts(/\/containers$/).pop().team_id, 'a');
      const requiring = writer.newRequirement({ id: target.id + '|r' });
      await answer('req-new', t('common.save'), (body) => {
        const team = /** @type {any} */ (body.querySelector('[data-server-req-team]'));
        assert.deepEqual(team.options.map((o) => o.label), ['Konstruktion', 'Arkitektur', 'VVS']);
        assert.ok(team.hidden, 'PIR has no team');
        setField(body, '[data-server-req-level]', 'EIR');
        body.querySelector('[data-server-req-level]').dispatchEvent(new Event('change', { bubbles: true }));
        assert.ok(!team.hidden, 'EIR has one');
         setField(body, '[data-server-req-code]', 'K1'); setField(body, '[data-server-req-title]', 'Krav'); w.refuse = 'team_id';
      });
      await waitFor(() => { const b = document.querySelector('dialog[open] [data-server-dialog="req-new"]'); return b && errorOf(b, '[data-server-req-team]') === t('cde.team.err.gone'); }, 8000, 'the team refused');
      await answer('req-new', t('common.save'), (body) => setField(body, '[data-server-req-team]', 'v'));
      await requiring;
      assert.equal(posts(/\/information-requirements$/).pop().team_id, 'v');
      // A change of a container: the field, and the same ETag on the next try.
      const editing = writer.edit({ id: target.id + '|d|n1', label: 'Rummen' });
      await answer('edit', t('common.save'), (body) => { setField(body, '[data-server-description]', 'x'); w.refuse = 'description'; });
      await waitFor(() => { const b = document.querySelector('dialog[open] [data-server-dialog="edit"]'); return b && errorOf(b, '[data-server-description]') === t('cde.field.text'); }, 8000, 'the description refused');
      await answer('edit', t('common.save'));
      await editing;
      assert.equal(w.containers.get('n1').description, 'x');

      // The list cannot be read: as with an older server, no list and the server decides.
      w.broken = true; w.role = 'editor'; w.containers.clear(); localStorage.removeItem('dataspatium.cde.team');
      sending = writer.send(target, [table.id]);
      await answer('create', go, (body) => assert.ok(!!teamEl(body).closest('[hidden]'), 'no list'));
      await sending;
      assert.ok(!('team_id' in posts(/\/containers$/).pop()));
    } finally {
      http.request = realRequest; D.net.unvirtual('serverwrite-teamlist/five/');
      if (realKept === null) localStorage.removeItem('dataspatium.cde.team'); else localStorage.setItem('dataspatium.cde.team', realKept);
    }
    return 'ok';
  }, 90000);

  test('server send: cleanup', async (assert) => {
    for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
    for (const id of pinned) await places.forget(id).catch(() => {});
    await datasets.flushSaves();
    for (const id of made) await datasets.remove(id).catch(() => {});
    for (const c of conns) { await D.require('api/secrets').forget(c.id); await D.require('api/connectors').remove(c.id).catch(() => {}); }
    if (started) { started.root.remove(); history.replaceState(null, '', location.pathname + location.search); }
    assert.ok(true);
    return 'ok';
  }, 30000);
})();
