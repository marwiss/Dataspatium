// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataregium's project administration (its OB-41, an extension outside the OpenCDE specifications): a project's manager lists the
 * members, adds one by user name, changes a role and removes a member, with a token that holds the scope the capabilities name
 * (`project`) and belongs to a manager of the project. The server refuses a change that would leave the project without a manager
 * (409). Renaming goes through the BCF API's PUT of the project, as in the specification; projects are never deleted here. With
 * Dataregium's step 7 a manager also mirrors the project's repository to a forge (GET, PUT and DELETE of the project's `remote`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-manage', ['api/families/opencde', 'api/secrets', 'api/connectors'], (opencde, secrets, connectors) => {
    const DEFAULT = { url: '/manage/1.0/projects', scope: 'project', roles: ['viewer', 'contributor', 'editor', 'manager'] };
    const enc = encodeURIComponent;

    /** The extension as the capabilities document announces it, or null. @param {any} connector */
    async function extension(connector) {
      const caps = await opencde.capabilities(connector);
      if (!opencde.hasExtension(caps, 'project_administration')) return null;
      const ext = caps.extensions.project_administration || {};
      // teams_url (Dataregium 3.0.0): the teams of a project, whose parts of the model an IDS document marks.
      return { teamsUrl: ext.teams_url ? String(ext.teams_url).replace(/\/+$/, '') : null, url: String(ext.url || DEFAULT.url).replace(/\/+$/, ''), scope: String(ext.scope || DEFAULT.scope), roles: Array.isArray(ext.roles) && ext.roles.length ? ext.roles.map(String) : DEFAULT.roles };
    }
    /** Whether the session's token carries the scope. @param {any} connector @param {string} scope */
    function hasScope(connector, scope) {
      const creds = secrets.get(connector.id) || {};
      if (!creds.token) return false;
      return String(creds.scope || (connector.auth && connector.auth.scope) || '').split(/\s+/).includes(scope);
    }
    /**
     * Sign in with the project scope added to the connector's scopes (kept, so later sign-ins ask for it too).
     * @param {any} connector @param {string} scope @param {{popup?: Function, redirectUri?: string, window?: Window|null}} [options]
     */
    async function signIn(connector, scope, options = {}) {
      // The window opens before the scope is kept, while the click still counts, as opencde-admin's does.
      if (!options.popup && options.window === undefined) options = Object.assign({}, options, { window: opencde.openLoginWindow(connector) });
      const scopes = String((connector.auth && connector.auth.scope) || opencde.SCOPES).split(/\s+/).filter(Boolean);
      if (!scopes.includes(scope)) {
        scopes.push(scope);
        connector.auth = Object.assign({}, connector.auth, { scope: scopes.join(' ') });
        if (connector.id) { try { await connectors.save(connector); } catch (err) { D.log('opencde-manage', 'could not keep the scope', err); } }
      }
      return opencde.login(connector, options);
    }
    /** A list answer as {items, total}. */
    const listOf = (data) => (Array.isArray(data) ? { items: data, total: data.length } : { items: (data && Array.isArray(data.items)) ? data.items : [], total: Number(data && data.total) || 0 });
    /** The projects the caller manages. @param {any} connector @param {{url: string}} ext */
    async function projects(connector, ext) { return listOf(await opencde.api(connector, ext.url)); }
    /** A project's members with their roles. */
    async function members(connector, ext, projectId) { return listOf(await opencde.api(connector, `${ext.url}/${enc(projectId)}/members`)); }
    /** Adds a member by exact user name, or sets the role of one who is already a member. */
    const addMember = (connector, ext, projectId, username, role) => opencde.api(connector, `${ext.url}/${enc(projectId)}/members`, { method: 'POST', json: { username: String(username).trim(), role } });
    const setRole = (connector, ext, projectId, userId, role) => opencde.api(connector, `${ext.url}/${enc(projectId)}/members/${enc(userId)}`, { method: 'PUT', json: { role } });
    const removeMember = (connector, ext, projectId, userId) => opencde.api(connector, `${ext.url}/${enc(projectId)}/members/${enc(userId)}`, { method: 'DELETE' });
    /** Renames the project through the BCF API (3.0 and 2.1 alike). */
    const rename = (connector, projectId, name) => opencde.api(connector, `${opencde.bcfBase(connector)}/projects/${enc(projectId)}`, { method: 'PUT', json: { name: String(name).trim() } });

    /** The address of a project's teams, from the extension's template. */
    const teamsUrl = (ext, projectId) => String(ext.teamsUrl || `${ext.url}/{project_id}/teams`).replace('{project_id}', enc(projectId));
    /** A project's teams: team_id, name, responsible and members (user names) and the IDS document whose specifications mark the part. */
    async function teams(connector, ext, projectId) { return listOf(await opencde.api(connector, teamsUrl(ext, projectId))); }
    /**
     * The project's teams as every member may read them (Dataregium's F289 a, `teams` among the containers' parts): `mine` says whether
     * the person is in the team or answers for it, and nothing says who else is. Null from a server without the list, or when the list
     * could not be read, so that the caller falls back on what an older server shows.
     * @param {any} connector @param {string} projectId @returns {Promise<Array<{id: string, name: string, mine: boolean}>|null>} own first
     */
    async function memberTeams(connector, projectId) {
      const c = await opencde.containersOf(connector);
      if (!c || !c.parts.includes('teams')) return null;
      try {
        return listOf(await opencde.api(connector, c.url('teams', projectId))).items.filter((x) => x && x.team_id)
          .map((x) => ({ id: String(x.team_id), name: String(x.name || x.team_id), mine: x.mine === true }))
          .sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name));
      } catch (err) { D.log('opencde-manage', 'the project\'s teams were not read', err); return null; }
    }
    /** What a container's or a model's `actions` hold only for its team and the managers (Dataregium's `_actions`). */
    const TEAM_ACTIONS = ['update', 'upload', 'lock', 'share', 'revise', 'add', 'delete'];
    /**
     * The teams a container can be given to, as far as this person sees them. A server with the list for every member gives them all,
     * with the person's own (`listed`). From an older server a manager signed in with the project's scope gets the
     * project's teams, and anyone else those that the project's containers, information models and requirements name, since that server
     * lists its teams for the managers alone, and `mine` are the teams whose containers or models the person may change, so the person is
     * in them or a manager. The person's own are first in the list. `outsider` says the server told that the person is no manager, who
     * alone gives something to a team one is not in. Null when the server has no containers with teams (unless `force`, after its
     * own answer asked for a team).
     * @param {any} connector @param {string} projectId @param {{force?: boolean}} [options]
     * @returns {Promise<{teams: Array<{id: string, name: string}>, mine: string[], manager: boolean, outsider: boolean, listed: boolean, all: boolean}|null>}
     */
    async function containerTeams(connector, projectId, options = {}) {
      const c = await opencde.containersOf(connector);
      if (!c || (!c.teamVisibility && !options.force)) return null;
      const quiet = (promise) => Promise.resolve(promise).catch((err) => { D.log('opencde-manage', 'the teams were not read', err); return null; });
      const listed = await memberTeams(connector, projectId);
      // The server tells what the person may do in the project only when it is asked for it (BCF 3.1.2).
      const project = await quiet(opencde.api(connector, `${opencde.bcfBase(connector)}/projects/${enc(projectId)}?includeAuthorization=true`));
      const may = project && project.authorization && Array.isArray(project.authorization.project_actions) ? project.authorization.project_actions : null;
      const manager = !!may && may.includes('update');
      const outsider = !!may && !manager;
      if (listed) return { teams: listed.map((x) => ({ id: x.id, name: x.name })), mine: listed.filter((x) => x.mine).map((x) => x.id), manager, outsider, listed: true, all: true };
      const ext = manager ? await quiet(extension(connector)) : null;
      const managed = manager && ext && ext.teamsUrl && hasScope(connector, ext.scope) ? await quiet(teams(connector, ext, projectId)) : null;
      const names = new Map(); const mine = new Set();
      const note = (team) => { if (team && team.team_id && !names.has(String(team.team_id))) names.set(String(team.team_id), String(team.name || team.team_id)); };
      for (const team of managed ? managed.items : []) note(team);
      const list = (part, what) => (c.parts.includes(part) ? quiet(opencde.api(connector, c.url(what, projectId), { page: true })) : null);
      const pages = await Promise.all([list('list', 'list'), list('information_models', 'models'), managed ? null : list('requirements', 'requirements')]);
      for (const page of pages) {
        for (const x of page && Array.isArray(page.data) ? page.data : []) {
          if (!x || !x.team) continue;
          note(x.team);
          if (page !== pages[2] && Array.isArray(x.actions) && x.actions.some((a) => TEAM_ACTIONS.includes(a))) mine.add(String(x.team.team_id));
        }
      }
      const all = Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || a.name.localeCompare(b.name));
      return { teams: all, mine: all.filter((x) => mine.has(x.id)).map((x) => x.id), manager, outsider, listed: false, all: !!managed };
    }
    /** The body the server wants: user names for the responsible and the members, the IDS document by id. */
    const teamBody = (team) => ({ name: String(team.name || '').trim(), responsible: String(team.responsible || '').trim(), members: (team.members || []).map((x) => String(x).trim()).filter(Boolean), ids_document_id: String(team.ids_document_id || '').trim() });
    const addTeam = (connector, ext, projectId, team) => opencde.api(connector, teamsUrl(ext, projectId), { method: 'POST', json: teamBody(team) });
    const setTeam = (connector, ext, projectId, teamId, team) => opencde.api(connector, `${teamsUrl(ext, projectId)}/${enc(teamId)}`, { method: 'PUT', json: teamBody(team) });
    const removeTeam = (connector, ext, projectId, teamId) => opencde.api(connector, `${teamsUrl(ext, projectId)}/${enc(teamId)}`, { method: 'DELETE' });

    // ---- the project's repository mirrored to a forge (Dataregium's step 7, its ADR 0032)
    const MIB = 1024 * 1024;
    const REMOTE = '/manage/1.0/projects/{project_id}/remote';
    const REMOTE_STATES = ['waiting', 'pushed', 'changed', 'error'];
    /**
     * The mirror as the capabilities announce it (`extensions.git.remote`, off unless the server's administrator turned it on): the
     * path of a project's mirror and the forges' hosts it allows; null when it is off. Only a path is taken, so the token goes to the
     * source's own server. @param {any} connector
     */
    async function remoteExtension(connector) {
      const caps = await opencde.capabilities(connector);
      const git = opencde.hasExtension(caps, 'git') ? caps.extensions.git : null;
      const r = git && git.remote && git.remote.enabled ? git.remote : null;
      if (!r) return null;
      const url = typeof r.url === 'string' && r.url.startsWith('/') && !r.url.startsWith('//') ? r.url : REMOTE;
      return { url, hosts: Array.isArray(r.hosts) ? r.hosts.map((x) => String(x).toLowerCase()) : [] };
    }
    const remoteUrl = (ext, projectId) => String(ext.url).replace('{project_id}', enc(projectId));
    /** A mirror's status as the server gives it, with the state known to the app. */
    function remoteStatus(data) {
      if (!data || typeof data !== 'object') return null;
      return { url: String(data.url || ''), maxFileBytes: Number(data.max_file_bytes) || 0, connectedAt: data.connected_at || null, expiresAt: data.expires_at || null,
        status: REMOTE_STATES.includes(data.status) ? data.status : 'waiting', error: data.error ? String(data.error) : '', pushedAt: data.pushed_at || null,
        pushed: Array.isArray(data.pushed) ? data.pushed.map(String) : [], leftOut: Array.isArray(data.left_out) ? data.left_out : [] };
    }
    /** The project's mirror, or null when it has none (404). @param {any} connector @param {{url: string}} ext @param {string} projectId */
    async function remote(connector, ext, projectId) {
      try { return remoteStatus(await opencde.api(connector, remoteUrl(ext, projectId))); } catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /**
     * The form's values as the server takes them, or the reason they cannot go (a key of the UI's texts): an https address on one of
     * the allowed hosts, a token of 8 to 512 printable characters without spaces, a date within a year, a file limit of 1 to 5120 MiB.
     * @param {{url: string, token: string, expires?: string, maxFileMib?: number|string}} v @param {{hosts: string[]}} ext
     * @returns {{body: any}|{error: string}}
     */
    function remoteBody(v, ext) {
      let url = null;
      try { url = new URL(String(v.url || '').trim()); } catch (_e) { return { error: 'manage.remote.err.url' }; }
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return { error: 'manage.remote.err.url' };
      if (ext.hosts.length && !ext.hosts.includes(url.hostname.toLowerCase())) return { error: 'manage.remote.err.host' };
      const token = String(v.token || '');
      if (!/^[\x21-\x7e]{8,512}$/.test(token)) return { error: 'manage.remote.err.token' };
      const body = { url: url.href, token, acknowledged: true };
      if (v.expires) {
        const at = new Date(String(v.expires) + 'T23:59:59Z');
        if (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now() || at.getTime() > Date.now() + 366 * 86400000) return { error: 'manage.remote.err.expires' };
        body.expires_at = at.toISOString();
      }
      if (v.maxFileMib !== undefined && v.maxFileMib !== '') {
        const n = Number(v.maxFileMib);
        if (!Number.isFinite(n) || n < 1 || n > 5120) return { error: 'manage.remote.err.size' };
        body.max_file_bytes = Math.round(n * MIB);
      }
      return { body };
    }
    /** Connects the mirror; the token goes once, in the body, never in the log, and the app keeps no copy. */
    async function setRemote(connector, ext, projectId, body) { return remoteStatus(await opencde.api(connector, remoteUrl(ext, projectId), { method: 'PUT', json: body, secret: true })); }
    const removeRemote = (connector, ext, projectId) => opencde.api(connector, remoteUrl(ext, projectId), { method: 'DELETE' });

    return { DEFAULT, extension, hasScope, signIn, projects, members, addMember, setRole, removeMember, rename, teamsUrl, teams, memberTeams, containerTeams, addTeam, setTeam, removeTeam, MIB, remoteExtension, remote, remoteBody, setRemote, removeRemote };
  });
})();
