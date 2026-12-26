// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a document's history on a server tells (P-3094, P-3060): which version each point was made on, which branch it stands on and how
 * the branches run between the rows, and the words the sender wrote. The entries are those of api/families/opencde `history`, newest
 * first. The versions stand on the main line; an upload as it came, a conflict and a proposal's trial stand on a branch of their own,
 * from the version they were made on up to the version they became. Used by the list in Jämför versioner (ui/bearbeta/history-list) and
 * by the command cde_list_versions, so that both say the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/version-history', [], () => {
    /** At most so many branches beside each other; those above share the outermost. */
    const MOST_LANES = 6;
    /** The subject Dataregium writes itself, which says no more than the row does. */
    const OWN_SUBJECT = /: (?:version \d+|upload on version \d+\b.*)$/i;
    /**
     * The sender's own words in a commit's message: without the subject the message begins with (when it is the server's own line) and
     * without the last paragraph of `Dataregium-` lines. @param {any} message @param {any} [subject] @returns {string}
     */
    function said(message, subject = '') {
      let text = String(message || '').replace(/\r\n?/g, '\n').trim();
      const first = text.split('\n')[0].trim();
      if (first && first === String(subject || '').trim()) text = text.slice(text.indexOf(first) + first.length).trim();
      const at = text.lastIndexOf('\n\n'); const last = text.slice(at < 0 ? 0 : at).trim();
      if (last && last.split('\n').every((line) => /^Dataregium-[A-Za-z-]+:/.test(line.trim()))) text = at < 0 ? '' : text.slice(0, at).trim();
      return text;
    }
    /** What a point says: the sender's words, or its subject when that is more than the server's own line. @param {any} e */
    const words = (e) => said(e.message, e.subject) || (OWN_SUBJECT.test(String(e.subject || '')) ? '' : String(e.subject || ''));

    /**
     * Each point with what it was made on: `builtOn` the version's number (null when the page does not tell), `into` the version a branch
     * became (null for none on the page). @param {any[]} entries @returns {Array<{entry: any, builtOn: number|null, into: number|null}>}
     */
    function told(entries) {
      const by = new Map(entries.map((e) => [e.commit, e]));
      const into = new Map(entries.filter((e) => e.kind === 'version').flatMap((e) => (e.parents || []).slice(1).map((/** @type {string} */ p) => /** @type {[string, any]} */ ([p, e]))));
      /** The version at the end of a branch, from one of its points down. @param {any} commit */
      const versionAt = (commit) => { let e = by.get(commit); for (let i = 0; e && e.kind !== 'version' && i < entries.length; i++) e = by.get((e.parents || [])[0]); return e && e.kind === 'version' ? e.versionIndex : null; };
      return entries.map((entry) => {
        const [first, side] = entry.parents || []; const base = Number(entry.baseVersionIndex) || null; let builtOn = null;
        // A version that settles a conflict names the latest version as its base: its branch tells what the sender had.
        if (entry.kind === 'version' && side) builtOn = by.has(side) ? versionAt(side) || base : entry.resolves ? null : base;
        else if (entry.kind === 'version') builtOn = base || versionAt(first);
        else builtOn = versionAt(first) || base;
        const became = entry.kind === 'version' ? null : into.get(entry.commit);
        return { entry, builtOn, into: became ? became.versionIndex : null };
      });
    }

    /**
     * How the branches run through the rows. Lane 0 is the versions' line. For each row: `lane` of its point, `above` and `below` the
     * lanes with a line in the row's upper and lower half, `from` the lanes that leave the version here (upwards) and `to` the lanes that
     * reach it from below; `lanes` is how many there are. `who` names the author each lane's line belongs to above the point, `then` below it.
     * @param {any[]} entries newest first @returns {{lanes: number, rows: Array<{lane: number, above: number[], below: number[], from: number[], to: number[], who: Record<number, string>, then: Record<number, string>}>}}
     */
    function graph(entries) {
      const by = new Map(entries.map((e) => [e.commit, e]));
      const open = /** @type {Map<number, {until: string, who: string}>} */ (new Map());
      const free = () => { let k = 1; while (k < MOST_LANES && open.has(k)) k++; return k; };
      let lanes = 1;
      const rows = entries.map((e) => {
        const above = Array.from(open.keys()); const who = /** @type {Record<number, string>} */ ({}); for (const [k, x] of open) who[k] = x.who;
        const from = /** @type {number[]} */ ([]); const to = /** @type {number[]} */ ([]); let lane = 0;
        const [first, side] = e.parents || [];
        if (e.kind === 'version') {
          for (const [k, x] of Array.from(open)) if (k && x.until === e.commit) { open.delete(k); from.push(k); }
          if (first) open.set(0, { until: first, who: '' }); else open.delete(0);
          if (side) { const k = free(); const x = by.get(side); open.set(k, { until: side, who: (x && x.author) || e.author }); to.push(k); }
        } else {
          const met = Array.from(open).find(([k, x]) => k && x.until === e.commit);
          lane = met ? met[0] : free();
          if (first) open.set(lane, { until: first, who: e.author }); else open.delete(lane);
        }
        lanes = Math.max(lanes, lane + 1, ...Array.from(open.keys(), (k) => k + 1));
        return { lane, above, below: Array.from(open.keys()), from, to, who, then: Object.fromEntries(Array.from(open, ([k, x]) => [k, x.who])) };
      });
      return { lanes, rows };
    }
    return { said, words, told, graph, MOST_LANES };
  });
})();
