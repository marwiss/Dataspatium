// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Minimal GitHub client for keeping the workspace in a repository through the REST API (api.github.com allows calls
 * from the browser). A push writes the changed files as one commit with the Git Data API: blobs, a tree on top of the
 * current one, a commit and a fast-forward of the branch. Files are compared by their git blob hash, so unchanged
 * datasets are not uploaded again. A pull reads the files under the chosen folder at the head of the branch. A proposal
 * (ui/share/github-propose) reads a file at a commit (`fileAt`, `readBlob`), makes a commit on a parent without moving any
 * branch (`commit`), points a new branch at it (`createBranch`) and opens a pull request (`pullRequest`). Files always go up
 * as git blobs, which take files up to GitHub's 100 MB, where the contents API stops at a few.
 *
 * The token is a fine-grained personal access token with read and write access to the repository's contents. The
 * caller passes it (it is kept by api/secrets, never in clear text) and it is only sent to api.github.com. `fetch`
 * can be replaced, which the tests use for an in-memory GitHub.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/github', [], () => {
    const API = 'https://api.github.com';
    const RAW = 'application/vnd.github.raw+json';
    const MAX_FILE = 100 * 1024 * 1024; // GitHub's limit for one file

    /**
     * Owner and repository from "owner/name", "github.com/owner/name" or a clone address; null when not recognised.
     * @param {string} text
     */
    function parseRepo(text) {
      const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(String(text || '').trim());
      return m ? { owner: m[1], repo: m[2] } : null;
    }
    /** @param {string} p */
    const cleanPath = (p) => String(p || '').split(/[\\/]+/).filter(Boolean).join('/');
    const urlPath = (p) => p.split('/').map(encodeURIComponent).join('/');

    function toBase64(bytes) {
      if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
      return btoa(s);
    }

    /**
     * Git's blob hash (SHA-1 of "blob <size>", a zero byte and the content), as GitHub reports it for files.
     * @param {Uint8Array} bytes
     */
    async function blobSha(bytes) {
      const head = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
      const all = new Uint8Array(head.length + bytes.byteLength);
      all.set(head, 0);
      all.set(bytes, head.length);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
      return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    async function failure(res, path) {
      let message = '';
      try { message = String((await res.json()).message || ''); } catch (_e) { /* not JSON */ }
      const key = res.status === 401 ? 'github.err.token'
        : res.status === 403 ? 'github.err.forbidden'
          : res.status === 404 ? 'github.err.notfound'
            : res.status === 422 && /\/git\/refs\//.test(path) ? 'github.err.behind'
              : 'github.err.status';
      const err = /** @type {any} */ (new Error(D.t(key, { status: res.status, message })));
      err.status = res.status;
      err.detail = message;
      return err;
    }

    /** @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg */
    function client(cfg) {
      const doFetch = cfg.fetch || globalThis.fetch.bind(globalThis);
      const base = `${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
      async function request(method, path, body, accept) {
        let res;
        // GitHub is contacted only with the user's consent (asked once, changeable under Hantera).
        await D.require('platform/consent').require('github', { host: 'api.github.com' });
        try {
          const headers = { Authorization: `Bearer ${cfg.token}`, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
          if (body) headers['Content-Type'] = 'application/json';
          res = await doFetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
        } catch (err) {
          D.log('github', 'request failed', err);
          throw new Error(D.t('github.err.network'));
        }
        if (!res.ok) throw await failure(res, path);
        if (accept === RAW) return new Uint8Array(await res.arrayBuffer());
        return res.status === 204 ? null : res.json();
      }
      return { request };
    }

    const refPath = (branch) => `/git/ref/heads/${urlPath(branch)}`;

    /** Head commit of the branch; with `create`, an empty repository gets a first commit and a missing branch is made. */
    async function headOf(api, branch, create) {
      try {
        return (await api.request('GET', refPath(branch))).object.sha;
      } catch (err) {
        if (!create || (err.status !== 404 && err.status !== 409)) throw err;
      }
      const info = await api.request('GET', '');
      let base = null;
      try { base = info.default_branch ? (await api.request('GET', refPath(info.default_branch))).object.sha : null; } catch (err) { if (err.status !== 404 && err.status !== 409) throw err; }
      if (!base) {
        // An empty repository: the contents API makes its first commit (a README at the top).
        await api.request('PUT', '/contents/README.md', { message: D.t('github.init.message'), content: toBase64(new TextEncoder().encode(D.t('github.init.readme') + '\n')), branch });
        return (await api.request('GET', refPath(branch))).object.sha;
      }
      await api.request('POST', '/git/refs', { ref: `refs/heads/${branch}`, sha: base });
      return base;
    }

    /** Files under the folder in a tree: relative path -> {sha, size}. */
    async function treeFiles(api, treeSha, folder) {
      const tree = await api.request('GET', `/git/trees/${treeSha}?recursive=1`);
      if (tree.truncated) throw new Error(D.t('github.err.truncated'));
      const prefix = folder ? folder + '/' : '';
      const out = new Map();
      for (const e of tree.tree || []) if (e.type === 'blob' && e.path.startsWith(prefix)) out.set(e.path.slice(prefix.length), { sha: e.sha, size: e.size });
      return out;
    }

    /**
     * Blobs for the files, a tree on `baseTree` and a commit on `parent`, without moving any branch; a null in place of the
     * bytes removes the path. @param {any} api @param {string} parent @param {string} baseTree
     * @param {Array<[string, Uint8Array|null]>} entries paths from the top of the repository @param {string} message
     * @returns {Promise<string>} the commit's sha
     */
    async function makeCommit(api, parent, baseTree, entries, message) {
      const tree = [];
      for (const [path, bytes] of entries) {
        const sha = bytes ? (await api.request('POST', '/git/blobs', { content: toBase64(bytes), encoding: 'base64' })).sha : null;
        tree.push({ path, mode: '100644', type: 'blob', sha });
      }
      const newTree = await api.request('POST', '/git/trees', { base_tree: baseTree, tree });
      return (await api.request('POST', '/git/commits', { message, tree: newTree.sha, parents: [parent] })).sha;
    }

    /**
     * Commit files to the branch, under the folder: new and changed files are written and the files under the
     * folder that `managed` claims but that are no longer there are removed. Nothing is committed when nothing
     * changed, or when only `volatile` files (such as a manifest with a time stamp) did.
     * @param {{owner: string, repo: string, branch?: string, path?: string, token: string, fetch?: Function}} cfg
     * @param {Record<string, Uint8Array|string>} files paths relative to the folder
     * @param {string} message
     * @param {{managed?: (path: string) => boolean, volatile?: (path: string) => boolean}} [options]
     * @returns {Promise<{commit: string|null, written: number, removed: number, unchanged: number}>}
     */
    async function push(cfg, files, message, options = {}) {
      const api = client(cfg);
      const folder = cleanPath(cfg.path);
      const branch = cfg.branch || 'main';
      const full = (rel) => (folder ? `${folder}/${rel}` : rel);
      const head = await headOf(api, branch, true);
      const commit = await api.request('GET', `/git/commits/${head}`);
      const remote = await treeFiles(api, commit.tree.sha, folder);
      let unchanged = 0;
      const changed = [];
      for (const [rel, data] of Object.entries(files)) {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        if (bytes.byteLength > MAX_FILE) throw new Error(D.t('github.err.toolarge', { path: rel }));
        const known = remote.get(rel);
        if (known && known.sha === (await blobSha(bytes))) { unchanged++; continue; }
        changed.push([rel, bytes]);
      }
      const gone = Array.from(remote.keys()).filter((rel) => !(rel in files) && (!options.managed || options.managed(rel)));
      if (!gone.length && changed.every(([rel]) => options.volatile && options.volatile(rel))) return { commit: null, written: 0, removed: 0, unchanged: unchanged + changed.length };
      const entries = changed.map(([rel, bytes]) => [full(rel), bytes]).concat(gone.map((rel) => [full(rel), null]));
      const sha = await makeCommit(api, head, commit.tree.sha, /** @type {any} */ (entries), message);
      await api.request('PATCH', `/git/refs/heads/${urlPath(branch)}`, { sha, force: false });
      return { commit: sha, written: changed.length, removed: gone.length, unchanged };
    }

    /**
     * The head commit of a branch. @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg
     * @param {string} branch @returns {Promise<string>}
     */
    async function head(cfg, branch) { return headOf(client(cfg), branch, false); }

    /**
     * A file at a commit or at the head of a branch: its blob sha and size, and its bytes with `bytes`; `sha` is null when the
     * path holds no file there. `commit` and `tree` are what was read, so that a commit can be made on them.
     * @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg
     * @param {string} ref a branch name or a commit sha @param {string} path from the top of the repository
     * @param {{bytes?: boolean}} [options]
     * @returns {Promise<{commit: string, tree: string, sha: string|null, size: number, bytes: Uint8Array|null}>}
     */
    async function fileAt(cfg, ref, path, options = {}) {
      const api = client(cfg);
      const sha = /^[0-9a-f]{40}$/i.test(ref) ? ref : await headOf(api, ref, false);
      const commit = await api.request('GET', `/git/commits/${sha}`);
      const clean = cleanPath(path);
      const at = clean.lastIndexOf('/');
      const found = (await treeFiles(api, commit.tree.sha, at > 0 ? clean.slice(0, at) : '')).get(clean.slice(at + 1)) || null;
      const bytes = found && options.bytes ? await api.request('GET', `/git/blobs/${found.sha}`, null, RAW) : null;
      return { commit: sha, tree: commit.tree.sha, sha: found ? found.sha : null, size: found ? found.size : 0, bytes };
    }

    /**
     * A blob's bytes by its sha, as git keeps every version a commit has had.
     * @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg @param {string} sha
     * @returns {Promise<Uint8Array>}
     */
    function readBlob(cfg, sha) { return client(cfg).request('GET', `/git/blobs/${encodeURIComponent(sha)}`, null, RAW); }

    /**
     * One commit with the files on `parent` (a commit sha, with `tree` its tree when known), without moving any branch:
     * createBranch points a branch at it. The files go up as git blobs (up to GitHub's 100 MB per file).
     * @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg @param {string} parent
     * @param {Record<string, Uint8Array|string>} files paths from the top of the repository @param {string} message
     * @param {{tree?: string}} [options]
     * @returns {Promise<string>} the commit's sha
     */
    async function commit(cfg, parent, files, message, options = {}) {
      const api = client(cfg);
      const entries = Object.entries(files).map(([path, data]) => {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
        if (bytes.byteLength > MAX_FILE) throw new Error(D.t('github.err.toolarge', { path }));
        return [cleanPath(path), bytes];
      });
      const tree = options.tree || (await api.request('GET', `/git/commits/${parent}`)).tree.sha;
      return makeCommit(api, parent, tree, /** @type {any} */ (entries), message);
    }

    /**
     * A new branch at a commit (the ref API). A branch of that name already there is an error in words, with `code`
     * 'branch_exists'. @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg @param {string} name
     * @param {string} sha
     */
    async function createBranch(cfg, name, sha) {
      try {
        await client(cfg).request('POST', '/git/refs', { ref: `refs/heads/${name}`, sha });
      } catch (err) {
        if (err.status !== 422) throw err;
        throw Object.assign(new Error(D.t('github.err.branch.exists', { branch: name })), { status: 422, code: 'branch_exists', detail: err.detail });
      }
    }

    /**
     * A pull request from `head` to `base`, with its title and description. A key that may not open pull requests, and a pull
     * request GitHub refuses (one already open for the branch, nothing between the branches), are errors in words.
     * @param {{owner: string, repo: string, token: string, fetch?: Function}} cfg
     * @param {{head: string, base: string, title: string, body?: string}} pr
     * @returns {Promise<{number: number, url: string}>} the number, and the address on github.com
     */
    async function pullRequest(cfg, pr) {
      let res;
      try {
        res = await client(cfg).request('POST', '/pulls', { title: pr.title, head: pr.head, base: pr.base, body: pr.body || '' });
      } catch (err) {
        if (err.status === 403 || err.status === 404) throw Object.assign(new Error(D.t('github.err.forbidden.pulls')), { status: err.status, code: 'forbidden' });
        if (err.status === 422) throw Object.assign(new Error(D.t('github.err.pull', { message: err.detail || '', branch: pr.head })), { status: 422, code: 'refused' });
        throw err;
      }
      const number = Number(res && res.number) || 0;
      return { number, url: `https://github.com/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/pull/${number}` };
    }

    /**
     * The files under the folder at the head of the branch (paths relative to the folder).
     * @param {{owner: string, repo: string, branch?: string, path?: string, token: string, fetch?: Function}} cfg
     * @param {{wanted?: (path: string) => boolean}} [options]
     * @returns {Promise<{commit: string, files: Record<string, Uint8Array>}>}
     */
    async function pull(cfg, options = {}) {
      const api = client(cfg);
      const folder = cleanPath(cfg.path);
      const head = await headOf(api, cfg.branch || 'main', false);
      const commit = await api.request('GET', `/git/commits/${head}`);
      const remote = await treeFiles(api, commit.tree.sha, folder);
      /** @type {Record<string, Uint8Array>} */
      const files = {};
      for (const [rel, e] of remote) {
        if (options.wanted && !options.wanted(rel)) continue;
        files[rel] = await api.request('GET', `/git/blobs/${e.sha}`, null, RAW);
      }
      return { commit: head, files };
    }

    /** Address of a commit or of the folder on github.com, for a link. */
    function webUrl(cfg, commit) {
      const base = `https://github.com/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
      return commit ? `${base}/commit/${commit}` : `${base}/tree/${urlPath(cfg.branch || 'main')}/${urlPath(cleanPath(cfg.path))}`;
    }

    return { parseRepo, blobSha, push, pull, webUrl, head, fileAt, readBlob, commit, createBranch, pullRequest, MAX_FILE };
  });
})();
