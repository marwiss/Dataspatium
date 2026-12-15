// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tables made from what an OpenCDE server with information containers says (PLAN 11, SA-388), without asking it anything:
 * - the boundary list per team (T4, T6): each container under the team the server holds for it (`team_id` and `team_name`, or a
 *   `team` object; set only by a project's manager, so it can be relied on), with its identifier, latest revision and version, the last
 *   version of its latest published revision and whether the container has changed since (changed since the last construction issue,
 *   per team). A team's containers are its part of the model: the part-IFC per contract is the container's own file;
 * - the status per element and zone (T5): the latest entry per GlobalId of a model's element-status journal, which only grows.
 * The rows are plain values for data/datasets.create; the server's words (titles, codes, notes) are kept as text and never as markup.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/cde-lists', [], () => {
    /** The boundary list's columns. */
    const BOUNDARY = [{ name: 'lag', type: 'text' }, { name: 'lag_id', type: 'text' }, { name: 'beteckning', type: 'text' }, { name: 'titel', type: 'text' },
      { name: 'revision', type: 'text' }, { name: 'status', type: 'text' }, { name: 'tillstand', type: 'text' }, { name: 'senaste_version', type: 'number' },
      { name: 'publicerad_version', type: 'number' }, { name: 'andrad', type: 'text' }, { name: 'document_id', type: 'text' }];
    /** The status list's columns. */
    const STATUS = [{ name: 'global_id', type: 'text' }, { name: 'status', type: 'text' }, { name: 'tid', type: 'text' }, { name: 'av', type: 'text' },
      { name: 'lag_id', type: 'text' }, { name: 'anteckning', type: 'text' }, { name: 'poster', type: 'number' }];
    const text = (v) => (v === null || v === undefined ? '' : String(v));
    const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);

    /** The team a container belongs to, from either form the server gives. @param {any} c @returns {{id: string, name: string}} */
    function teamOf(c) {
      const t = c && c.team && typeof c.team === 'object' ? c.team : null;
      const id = text(t ? t.team_id : c && c.team_id);
      const name = text(t ? t.name || t.team_name : c && c.team_name);
      return { id, name: name || id };
    }

    /**
     * The last version of a container's latest published revision, or null. @param {any[]|null} revisions the container's revisions
     * (`state`, `version_indexes`), or null when the server keeps none
     */
    function publishedVersion(revisions) {
      if (!Array.isArray(revisions)) return null;
      let best = null;
      for (const r of revisions) {
        if (!r || r.state !== 'published' || !Array.isArray(r.version_indexes)) continue;
        const last = Math.max(-Infinity, ...r.version_indexes.map(Number).filter(Number.isFinite));
        if (Number.isFinite(last) && (best === null || last > best)) best = last;
      }
      return best;
    }

    /**
     * The boundary list: a row per container, sorted by team (those without last) and identifier; `andrad` is ja when the latest
     * version is newer than the latest published revision's, nej when it is that version, and okänt without a published revision.
     * @param {any[]} containers the project's containers as its list gives them
     * @param {(documentId: string) => any[]|null} [revisionsOf] a container's revisions, when they were read
     * @returns {any[][]}
     */
    function boundaryRows(containers, revisionsOf) {
      const rows = (containers || []).filter((c) => c && c.document_id).map((c) => {
        const team = teamOf(c);
        const rev = c.revision || {};
        const latest = num(c.latest_version && c.latest_version.version_index);
        const published = revisionsOf ? publishedVersion(revisionsOf(c.document_id)) : (rev.state === 'published' ? latest : null);
        const changed = published === null || latest === null ? 'okänt' : latest > published ? 'ja' : 'nej';
        return [team.name, team.id, text(c.information_id), text(c.title), text(rev.code), text(rev.status), text(rev.state), latest, published, changed, text(c.document_id)];
      });
      const order = (r) => (r[1] ? '0' : '1') + r[0].toLocaleLowerCase();
      return rows.sort((a, b) => order(a).localeCompare(order(b)) || a[2].localeCompare(b[2]) || a[3].localeCompare(b[3]));
    }

    /** How many containers per team, and how many have changed since their published revision. @param {any[][]} rows boundaryRows */
    function teamsOf(rows) {
      const by = new Map();
      for (const r of rows) {
        const k = r[1] || '';
        const x = by.get(k) || { id: k, name: r[0], containers: 0, changed: 0 };
        x.containers++; if (r[9] === 'ja') x.changed++;
        by.set(k, x);
      }
      return Array.from(by.values());
    }

    /**
     * The status per element and zone: the latest entry per GlobalId (by `at`, then by the order the journal gives), with how many
     * entries it has. @param {any[]} entries the journal's entries @returns {any[][]}
     */
    function statusRows(entries) {
      const by = new Map();
      (entries || []).forEach((e, i) => {
        if (!e || typeof e.global_id !== 'string' || e.global_id.length !== 22) return;
        const at = Date.parse(e.at || e.recorded_at || '');
        const was = by.get(e.global_id);
        const n = was ? was.n + 1 : 1;
        if (!was || !(Number.isFinite(was.at) && Number.isFinite(at) && at < was.at)) by.set(e.global_id, { e, at, i, n });
        else was.n = n;
      });
      return Array.from(by.values()).sort((a, b) => a.e.global_id.localeCompare(b.e.global_id))
        .map(({ e, n }) => [e.global_id, text(e.status), text(e.at || e.recorded_at), text(e.by), text(e.team_id), text(e.note), n]);
    }

    return { BOUNDARY, STATUS, teamOf, publishedVersion, boundaryRows, teamsOf, statusRows };
  });
})();
