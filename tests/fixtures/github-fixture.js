// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An in-memory GitHub for tests/github.test.js and tests/github-propose.test.js, with one repository "test/data" and the same rules
 * as the REST API: blobs, trees, commits and branch refs (blob hashes as in git, fast-forward only, raw blob downloads, a ref that is
 * there already refused with 422), the contents API for the first commit of an empty repository, and pull requests. Nothing goes on
 * the net: the store's `fetch` is replaced with `fake.fetch`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/github', ['platform/storage/github'], (github) => {
    /**
     * @param {{empty?: boolean, reject?: boolean, forbidPulls?: boolean, onCommit?: (fake: any) => Promise<void>|void}} [options]
     *   empty: no commits; reject: every fast-forward refused; forbidPulls: 403 on a pull request; onCommit: called before each new
     *   commit is made (a test moves a branch there)
     */
    function fake(options = {}) {
      const blobs = new Map(); const trees = new Map(); const commits = new Map(); const refs = new Map();
      const calls = []; const hosts = new Set(); const pulls = [];
      let n = 0;
      const id = () => (++n).toString(16).padStart(40, '0');
      const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      function commitFiles(files, message, parent) {
        const tree = id(); trees.set(tree, new Map(files));
        const sha = id(); commits.set(sha, { tree, message, parents: parent ? [parent] : [] });
        return sha;
      }
      if (!options.empty) refs.set('main', commitFiles([['README.md', 'r0']], 'Initial', null));
      blobs.set('r0', new TextEncoder().encode('# test\n'));
      const self = { fetch: handle, head, commits, refs, trees, blobs, calls, hosts, pulls, setReject(v) { options.reject = v; }, setForbidPulls(v) { options.forbidPulls = v; }, commitTo, text, fileOn };
      async function handle(url, init) {
        const method = (init && init.method) || 'GET';
        const headers = (init && init.headers) || {};
        const body = init && init.body ? JSON.parse(init.body) : null;
        const u = new URL(url);
        calls.push(`${method} ${u.pathname}`);
        hosts.add(u.host);
        if (headers.Authorization !== 'Bearer good') return json(401, { message: 'Bad credentials' });
        const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(u.pathname);
        if (!m || `${m[1]}/${m[2]}` !== 'test/data') return json(404, { message: 'Not Found' });
        const path = m[3] || '';
        let r;
        if (method === 'GET' && path === '') return json(200, { full_name: 'test/data', default_branch: 'main', size: refs.size ? 1 : 0 });
        if ((r = /^\/git\/ref\/heads\/(.+)$/.exec(path)) && method === 'GET') {
          if (!refs.size) return json(409, { message: 'Git Repository is empty.' });
          return refs.has(r[1]) ? json(200, { ref: `refs/heads/${r[1]}`, object: { sha: refs.get(r[1]) } }) : json(404, { message: 'Not Found' });
        }
        if ((r = /^\/git\/commits\/(\w+)$/.exec(path)) && method === 'GET') return commits.has(r[1]) ? json(200, { sha: r[1], tree: { sha: commits.get(r[1]).tree }, parents: commits.get(r[1]).parents.map((sha) => ({ sha })) }) : json(404, { message: 'Not Found' });
        if ((r = /^\/git\/trees\/(\w+)$/.exec(path)) && method === 'GET') {
          const tree = trees.get(r[1]);
          return json(200, { sha: r[1], truncated: false, tree: Array.from(tree, ([p, sha]) => ({ path: p, type: 'blob', mode: '100644', sha, size: blobs.get(sha).byteLength })) });
        }
        if ((r = /^\/git\/blobs\/(\w+)$/.exec(path)) && method === 'GET') return blobs.has(r[1]) ? new Response(blobs.get(r[1]), { status: 200 }) : json(404, { message: 'Not Found' });
        if (path === '/git/blobs' && method === 'POST') {
          const bytes = fromB64(body.content);
          const sha = await github.blobSha(bytes);
          blobs.set(sha, bytes);
          return json(201, { sha });
        }
        if (path === '/git/trees' && method === 'POST') {
          const tree = new Map(trees.get(body.base_tree));
          for (const e of body.tree) { if (e.sha === null) tree.delete(e.path); else tree.set(e.path, e.sha); }
          const sha = id(); trees.set(sha, tree);
          return json(201, { sha });
        }
        if (path === '/git/commits' && method === 'POST') {
          if (options.onCommit) await options.onCommit(self);
          const sha = id(); commits.set(sha, { tree: body.tree, message: body.message, parents: body.parents });
          return json(201, { sha });
        }
        if ((r = /^\/git\/refs\/heads\/(.+)$/.exec(path)) && method === 'PATCH') {
          const parent = commits.get(body.sha).parents[0];
          if (options.reject || parent !== refs.get(r[1])) return json(422, { message: 'Update is not a fast forward' });
          refs.set(r[1], body.sha);
          return json(200, { object: { sha: body.sha } });
        }
        if (path === '/git/refs' && method === 'POST') {
          const name = body.ref.replace('refs/heads/', '');
          if (refs.has(name)) return json(422, { message: 'Reference already exists' });
          if (!commits.has(body.sha)) return json(422, { message: 'Object does not exist' });
          refs.set(name, body.sha);
          return json(201, { ref: body.ref, object: { sha: body.sha } });
        }
        if ((r = /^\/contents\/(.+)$/.exec(path)) && method === 'PUT') {
          const bytes = fromB64(body.content);
          const sha = await github.blobSha(bytes);
          blobs.set(sha, bytes);
          const base = refs.get(body.branch);
          const files = base ? Array.from(trees.get(commits.get(base).tree)) : [];
          refs.set(body.branch, commitFiles(files.concat([[r[1], sha]]), body.message, base || null));
          return json(201, {});
        }
        if (path === '/pulls' && method === 'POST') {
          if (options.forbidPulls) return json(403, { message: 'Resource not accessible by personal access token' });
          if (!refs.has(body.head) || !refs.has(body.base)) return json(422, { message: 'Validation Failed' });
          const number = pulls.length + 1;
          pulls.push({ number, title: body.title, body: body.body, head: body.head, base: body.base });
          return json(201, { number, html_url: `https://github.com/test/data/pull/${number}`, state: 'open' });
        }
        return json(404, { message: 'Not Found: ' + method + ' ' + path });
      }
      /** Files of a branch's head (or of a commit) as path -> blob sha. */
      function head(branch = 'main') { return trees.get(commits.get(refs.has(branch) ? refs.get(branch) : branch).tree); }
      /** A commit on the branch with these files (path -> text or bytes) besides those it has; its sha. */
      async function commitTo(branch, files, message = 'Change') {
        const parent = refs.get(branch);
        const tree = new Map(parent ? trees.get(commits.get(parent).tree) : []);
        for (const [path, data] of Object.entries(files)) {
          const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
          const sha = await github.blobSha(bytes);
          blobs.set(sha, bytes); tree.set(path, sha);
        }
        const sha = commitFiles(Array.from(tree), message, parent || null);
        refs.set(branch, sha);
        return sha;
      }
      /** The text of a blob. */
      function text(sha) { return new TextDecoder().decode(blobs.get(sha)); }
      /** The text of a file on a branch or at a commit, or null. */
      function fileOn(branch, path) { const sha = head(branch).get(path); return sha ? text(sha) : null; }
      return self;
    }
    return { fake };
  });
})();
