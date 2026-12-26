// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A server with one project and one IFC document, in the page's memory, as Dataregium answers a client: the versions with their files,
 * an upload on an older version merged with the latest by the app's own IfcMerge or refused with its conflicts, the history as
 * commits, the difference of two sides and going back to an older version. Nothing goes to the network. Every address in `bases` is
 * the same server for a person of its own, so that two people can work against it in one page.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/version-server', ['api/http'], (http) => {
    const PROJECT = 'p-versions'; const DOC = 'doc-versions'; const FILE = 'hus.ifc';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const API = '/documents/1.0/documents/' + DOC;
    const enc = new TextEncoder(); const dec = new TextDecoder();
    const json = (data, status, headers) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, status ? { status } : {}, headers ? { headers } : {});
    /** The walls of a file, by GlobalId: their names and their whole records. @param {string} text */
    const walls = (text) => new Map(Array.from(text.matchAll(/^#(\d+)=\s*IFCWALL(?:STANDARDCASE)?\(\s*'([^']{22})'\s*,\s*[^,]*,\s*'((?:[^']|'')*)'/gm)).map((m) => [m[2], { step: Number(m[1]), name: m[3] }]));
    /** @param {Record<string, string>} bases the person's name by the address @param {{settles?: boolean, strict?: boolean, stale?: boolean}} [options] stale: it goes through its own merges for stale quantities, a version's `said` being the metadata it has written; strict: it refuses for another field; settles: the server takes the conflict a version settles (Dataregium 0.5.0) */
    function create(bases, options = {}) {
      const at = Object.keys(bases);
      const w = { moved: 0, retry: false, asks: /** @type {any[]|null} */ (null), versions: /** @type {any[]} */ ([]), history: /** @type {any[]} */ ([]), requests: /** @type {any[]} */ ([]), session: /** @type {any} */ (null), commits: new Map(), sides: /** @type {any[]} */ ([]) };
      const commit = (bytes) => { const id = (w.commits.size + 1).toString(16).padStart(8, '0') + 'c'.repeat(32); w.commits.set(id, bytes); return id; };
      const latest = () => w.versions[w.versions.length - 1];
      const version = (base, v) => ({ document_id: DOC, version_index: v.index, version_number: String(v.index), title: FILE, creation_date: v.date, file_description: { name: FILE, size_in_bytes: v.bytes.length },
        links: { document_version_download: { url: `${base}${API}/versions/${v.index}/download` } } });
      /** A version's whole commit message, as Dataregium writes it: its heading, the sender's words and its own lines. @param {any} v */
      const whole = (v) => `Versionshuset: version ${v.index}\n\n${v.message ? v.message + '\n\n' : ''}Dataregium-Document: ${DOC}\nDataregium-Version: ${v.index}`;
      /** A version stored: its file, who, on what, and what it was merged with. */
      function store(bytes, author, message, built, merged, settled, side) {
        const v = { index: w.versions.length + 1, bytes, author, message, built, merged, side: settled ? settled.commit : null, commit: commit(bytes), date: new Date(Date.UTC(2026, 11, 1, 8, w.versions.length)).toISOString() };
        const before = latest();
        w.versions.push(v);
        w.history.unshift({ commit: v.commit, parents: (before ? [before.commit] : []).concat(settled ? [settled.commit] : side ? [side] : []), kind: 'version', version_index: v.index, base_version_index: built, merged_with_version_index: merged, resolves_conflict: settled ? true : undefined, author, date: v.date, subject: 'Versionshuset: version ' + v.index, message: whole(v) });
        // The upload as it came, on the version it was made on, when the server merged it.
        if (side) w.history.splice(1, 0, { commit: side, parents: [w.versions[built - 1].commit], kind: 'upload', version_index: v.index, author, date: v.date, subject: `Versionshuset: upload on version ${built}`, message: `Versionshuset: upload on version ${built}` });
        // The conflict settled stays for good.
        if (settled) delete settled.expires_at;
        return v;
      }
      const conflictOf = (code, extra) => json(Object.assign({ code, message: 'The document has a newer version' }, extra), 412);
      /** The upload complete: a new document, a version on the latest, or one merged with what came between. */
      async function complete(base) {
        const s = w.session; const who = bases[base]; const built = s.entry.base_version_index;
        if (!w.versions.length) return json(version(base, store(s.bytes, who, '', null, null)));
        const last = latest();
        const settled = w.history.find((/** @type {any} */ e) => e.kind === 'conflict' && e.commit === s.entry.resolves_conflict_commit);
        if (built === last.index) return json(version(base, store(s.bytes, who, s.entry.message, built, settled ? settled.merged_with_version_index : null, settled)));
        // Another version stored while this one was merged (`moved`, so many times): refused without a word of what collides, and with `retry` where the
        // parts are kept for the same completion (Dataregium after 0.5.1), which they are not before it.
        if (w.moved > 0) { w.moved--; if (!w.retry) s.bytes = null; return conflictOf('version_conflict', w.retry ? { retry: true } : {}); }
        // What the server asks about once, whatever the merge says of it.
        if (w.asks) { const asks = w.asks; w.asks = null; const id = commit(s.bytes); const ends = new Date(Date.now() + 14 * 86400000).toISOString(); w.history.unshift({ commit: id, parents: [w.versions[built - 1].commit], kind: 'conflict', merged_with_version_index: last.index, expires_at: ends, author: who, date: new Date().toISOString(), subject: 'Upload that did not merge', message: '' });
          return conflictOf('version_conflict', { conflicts: asks.map((/** @type {any} */ x) => x.key), conflict_details: asks, merge: { base_version_index: built, latest_version_index: last.index }, conflict_commit: id, conflict_expires_at: ends }); }
        const merge = D.require('data/ifc-merge');
        const r = await merge.merge(w.versions[built - 1].bytes, s.bytes, last.bytes);
        if (r.ok) return json(version(base, store(r.bytes, who, s.entry.message, built, last.index, undefined, commit(s.bytes))));
        const details = merge.details(r.conflicts, { versionIndex: last.index }).map((x) => ({ key: x.key, guid: x.guid, path: x.path, step_id: x.step_id, attribute: x.attribute, op: x.op, base: x.base, theirs: x.theirs, ours: x.ours, version_index: last.index }));
        const kept = commit(s.bytes); const until = new Date(Date.now() + 14 * 86400000).toISOString();
        w.history.unshift({ commit: kept, parents: [w.versions[built - 1].commit], kind: 'conflict', merged_with_version_index: last.index, expires_at: until, author: who, date: new Date().toISOString(), subject: 'Upload that did not merge', message: s.entry.message || '' });
        return conflictOf('version_conflict', { conflicts: details.map((x) => x.key), conflict_details: details, merge: { base_version_index: built, latest_version_index: last.index }, conflict_commit: kept, conflict_expires_at: until });
      }
      /** What two sides of the document differ in, each a version's index or a commit. */
      function difference(a, b) {
        const of = (x) => (w.commits.has(x) ? w.commits.get(x) : (w.versions[Number(x) - 1] || {}).bytes);
        w.sides.push([a, b]);
        if (!of(a) || !of(b)) return json({ message: 'Not Found', code: 'not_found' }, 404);
        const one = walls(dec.decode(of(a))); const two = walls(dec.decode(of(b)));
        const line = (guid, x) => ({ guid, type: 'IfcWall', name: x.name, storey: null });
        const both = Array.from(one).filter(([g]) => two.has(g));
        const changed = both.filter(([g, x]) => two.get(g).name !== x.name).map(([g, x]) => Object.assign(line(g, two.get(g)), { attributes: [{ path: 'Name', old: x.name, new: two.get(g).name }] }));
        return json({ by: 'guid', added: Array.from(two).filter(([g]) => !one.has(g)).map(([g, x]) => line(g, x)), removed: Array.from(one).filter(([g]) => !two.has(g)).map(([g, x]) => line(g, x)), changed, same: both.length - changed.length, truncated: false });
      }
      async function answer(url) {
        const base = /** @type {string} */ (at.find((b) => url.startsWith(b)));
        const path = url.slice(base.length).split('?')[0]; const q = new URL(url).searchParams;
        const req = w.requests.slice().reverse().find((r) => r.url === url) || {};
        const body = () => { try { return JSON.parse(String(req.body)); } catch (_e) { return {}; } };
        if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium', version: '0.8.3' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, scopes: ['profile', 'bcf', 'documents'], extensions: {
          ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', sides_url: '/documents/1.0/documents/{document_id}/ifc-diff?a={a}&b={b}' },
          git: { enabled: true, ifcmerge: true, resolves_conflicts: options.settles === true ? true : undefined, stale_values: options.stale === true ? true : undefined, max_message: 2000, history_url: '/documents/1.0/documents/{document_id}/history', commit_url: '/documents/1.0/documents/{document_id}/versions/{version_index}/commit' },
          revert: { enabled: true, url: '/documents/1.0/documents/{document_id}/revert' } } });
        if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
        if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: base + '/foundation/oauth2/auth', oauth2_token_url: base + '/foundation/oauth2/token' });
        if (path === '/foundation/oauth2/token') return json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600, scope: 'profile bcf documents' });
        if (path === '/foundation/1.0/current-user') return json({ id: bases[base], name: bases[base] });
        if (path === '/bcf/3.0/projects') return json([{ project_id: PROJECT, name: 'Versionshuset' }]);
        if (path === `/bcf/3.0/projects/${PROJECT}`) return json({ project_id: PROJECT, name: 'Versionshuset', authorization: { project_actions: ['createTopic', 'createDocument'] } });
        if (path === `/bcf/3.0/projects/${PROJECT}/extensions`) return json({ topic_type: ['Issue'], topic_status: ['Open'], project_actions: ['createTopic', 'createDocument'] });
        if (path === `/bcf/3.0/projects/${PROJECT}/topics`) return json([]);
        if (path === `/bcf/3.0/projects/${PROJECT}/files_information`) return json(w.versions.length ? [{ display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }], file: { filename: FILE, date: latest().date, reference: `${base}${API}/versions/${latest().index}/download` } }] : []);
        if (path === '/documents/1.0/document-versions') return json({ versions: w.versions.map((v) => version(base, v)).reverse() });
        if (path === '/documents/1.0/upload-documents' && 'resolves_conflict_commit' in body().files[0]) {
          const named = body().files[0].resolves_conflict_commit;
          if (!options.settles || !w.history.some((e) => e.kind === 'conflict' && e.commit === named)) return json({ message: options.settles ? 'The conflict is no longer kept' : 'Unknown field', code: 'validation_error', field: options.settles && !options.strict ? 'resolves_conflict_commit' : 'message' }, 400);
        }
        if (path === '/documents/1.0/upload-documents') { w.session = { entry: body().files[0], bytes: null }; return json({ upload_ui_url: base + '/ui', expires_in: 600, max_size_in_bytes: 0 }); }
        if (path === '/documents/1.0/upload-instructions') { const size = Number(body().files[0].size_in_bytes); return json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: base + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: size - 1 }], upload_completion: { url: base + '/complete' } }] }); }
        if (path === '/part') { w.session.bytes = new Uint8Array(await new Response(req.body).arrayBuffer()); return { kind: 'text', data: '' }; }
        if (path === '/complete') return complete(base);
        if (path === API + '/history') { const skip = Number(q.get('$skip')) || 0; const top = Number(q.get('$top')) || 100; return json(w.history.slice(skip, skip + top), 200, { 'X-Total-Count': String(w.history.length) }); }
        if (path === API + '/ifc-diff') return difference(q.get('a'), q.get('b'));
        if (path === API + '/revert') {
          const b = body();
          if (b.base_version_index !== latest().index) return conflictOf('version_conflict', {});
          return json(version(base, store(w.versions[b.version_index - 1].bytes, bases[base], b.message, b.base_version_index, null)), 201);
        }
        const one = /\/versions\/(\d+)\/(metadata|download|commit)$/.exec(path);
        const v = one && path.startsWith(API) ? w.versions[Number(one[1]) - 1] : null;
        if (one && v) {
          if (one[2] === 'download') return { kind: 'text', data: dec.decode(v.bytes) };
          if (one[2] === 'commit') return json({ commit: v.commit, parents: [], author: v.author, committer: v.author, date: v.date, message: whole(v), base_version_index: v.built, merged_with_version_index: v.merged, side_commit: v.side || undefined, resolves_conflict: v.side ? true : undefined });
          // The highest STEP id the document has had up to the version, which a client's new instances go above.
          const top = w.versions.slice(0, v.index).reduce((n, y) => Math.max(n, ...Array.from(dec.decode(y.bytes).matchAll(/^#(\d+)=/gm), (m) => Number(m[1]))), 0);
          return json({ metadata: [{ name: 'ifc_max_step_id', value: [String(top)], data_type: 'integer32' }].concat(v.merged ? [{ name: 'merged_with_version_index', value: [String(v.merged)], data_type: 'integer32' }].concat(v.side ? [] : [{ name: 'ifc_merge_resolved', value: ['1'], data_type: 'integer32' }]) : []).concat(v.said || []) });
        }
        return json({ message: 'Not Found' }, 404);
      }
      const names = at.map((b) => b.replace('dataspatium-asset://', '') + '/');
      for (const n of names) D.net.virtual(n, answer);
      const real = http.request;
      http.request = (req) => { if (at.some((b) => String(req.url).startsWith(b))) w.requests.push({ url: String(req.url), method: req.method, body: req.body }); return real(req); };
      const stop = () => { http.request = real; for (const n of names) D.net.unvirtual(n); };
      /** The server's sign-in page and its upload page, answered at once. */
      const signIn = (url) => { const q = new URL(url).searchParams; return Promise.resolve(`${q.get('redirect_uri')}?code=abc&state=${q.get('state')}`); };
      const uploadPage = (url) => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(at.find((b) => url.startsWith(b)) + '/documents/1.0/upload-instructions')}`);
      return Object.assign(w, { names: (n) => Array.from(walls(dec.decode(w.versions[n - 1].bytes)).values()).map((x) => x.name), signIn, uploadPage, stop, store });
    }
    return { create, walls, PROJECT, DOC, REDIRECT, bytes: (text) => enc.encode(text) };
  });
})();
