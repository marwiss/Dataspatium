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
    /** The line Dataregium writes itself, which says no more than the row does; the version's name is the sender's own, such as 1.0. */
    const OWN_SUBJECT = /: (?:version \S.{0,60}|upload on version \d+\b.*|change set on version \d+)$/i;
    /** What the server adds last to the words of a version made of a proposal. */
    const CHANGE_SET = /(?:^|\n)\s*Change set [0-9a-f]{8}-[0-9a-f-]{27}\s*$/i;
    /**
     * The sender's own words in a commit's message: without the subject the message begins with (when it is the server's own line) and
     * without the last paragraph of `Dataregium-` lines. A version made of a proposal begins with the proposal's title, which stays, and the
     * server's line comes after it and its number for the change set last; neither is anybody's words. @param {any} message @param {any} [subject] @returns {string}
     */
    function said(message, subject = '') {
      let text = String(message || '').replace(/\r\n?/g, '\n').trim();
      const first = text.split('\n')[0].trim();
      const headed = !!first && first === String(subject || '').trim(); if (headed) text = text.slice(first.length).trim();
      const at = text.lastIndexOf('\n\n'); const last = text.slice(at < 0 ? 0 : at).trim();
      if (last && last.split('\n').every((line) => /^Dataregium-[A-Za-z-]+:/.test(line.trim()))) text = at < 0 ? '' : text.slice(0, at).trim();
      const [own, ...rest] = text.split('\n');
      if (headed && !OWN_SUBJECT.test(first) && OWN_SUBJECT.test(own.trim())) text = [first, rest.join('\n').replace(CHANGE_SET, '').trim()].filter(Boolean).join('\n\n');
      return text;
    }
    /** What a point says: the sender's words, or its subject when that is more than the server's own line. @param {any} e */
    const words = (e) => said(e.message, e.subject) || (OWN_SUBJECT.test(String(e.subject || '')) ? '' : String(e.subject || ''));

    /**
     * Each point with what it was made on: `builtOn` the version's number (null when the page does not tell), `into` the version a branch
     * became (null for none on the page) and `met` the version it was merged with or, for a settled conflict, the one that conflict was with.
     * @param {any[]} entries @returns {Array<{entry: any, builtOn: number|null, into: number|null, met: number|null}>}
     */
    function told(entries) {
      const by = new Map(entries.map((e) => [e.commit, e]));
      const into = new Map(entries.filter((e) => e.versionIndex).flatMap((e) => (e.parents || []).slice(1).map((/** @type {string} */ p) => /** @type {[string, any]} */ ([p, e]))));
      /** The version at the end of a branch, from one of its points down. @param {any} commit */
      const versionAt = (commit) => { let e = by.get(commit); for (let i = 0; e && e.kind !== 'version' && i < entries.length; i++) e = by.get((e.parents || [])[0]); return e && e.kind === 'version' ? e.versionIndex : null; };
      /** The conflict a version settled: its own second parent, or that of the upload the server merged once more. @param {any} commit */
      const conflictOf = (commit) => { const e = by.get(commit); return !e || e.kind === 'conflict' ? e : by.get((e.parents || [])[1]); };
      return entries.map((entry) => {
        const [first, side] = entry.parents || []; const base = Number(entry.baseVersionIndex) || null; let builtOn = null;
        // A version that settles a conflict names the latest version as its base: its branch tells what the sender had.
        if (entry.kind === 'version' && side) builtOn = (by.has(side) && (versionAt(side) || Number(by.get(side).baseVersionIndex))) || (entry.resolves ? null : base);
        else if (entry.kind === 'version') builtOn = base || versionAt(first);
        else builtOn = versionAt(first) || base;
        const became = entry.kind === 'version' ? null : into.get(entry.commit);
        const settled = entry.resolves && side ? conflictOf(side) : null;
        return { entry, builtOn, into: became ? became.versionIndex : null, met: (settled && settled.mergedWith) || entry.mergedWith || null };
      });
    }

    /**
     * How the branches run through the rows. Lane 0 is the versions' line. For each row: `lane` of its point, `above` and `below` the
     * lanes with a line in the row's upper and lower half, `from` the lanes that leave the version here (upwards) and `to` the lanes that
     * reach it from below; `lanes` is how many there are. `who` names the author each lane's line belongs to above the point, `then` below it.
     * A branch whose points the person does not see, as one outside the document's team, or that began on a version with the same file as
     * the one before, runs to the version it was made on. The line of the versions ends with the first one, whose commit follows those of
     * the project's other documents. `whole`: nothing older than the entries is left on the server, so no line runs on below them.
     * @param {any[]} entries newest first @param {boolean} [whole] @returns {{lanes: number, rows: Array<{lane: number, above: number[], below: number[], from: number[], to: number[], who: Record<number, string>, then: Record<number, string>}>}}
     */
    function graph(entries, whole = false) {
      const by = new Map(entries.map((e) => [e.commit, e]));
      const open = /** @type {Map<number, {until: string, base: number, who: string}>} */ (new Map());
      const free = () => { let k = 1; while (k < MOST_LANES && open.has(k)) k++; return k; };
      /** A lane down to a commit, or to the version it was made on when the commit is not listed; none when it would end nowhere. @param {number} k @param {string} until @param {any} base @param {string} who */
      const start = (k, until, base, who) => { const n = Number(base) || 0; const at = !by.has(until) && entries.some((e) => e.kind === 'version' && e.versionIndex <= n) ? n : 0; if (by.has(until) || at || !whole) open.set(k, { until, base: at, who }); else open.delete(k); return open.has(k); };
      let lanes = 1;
      const rows = entries.map((e, i) => {
        const above = Array.from(open.keys()); const who = /** @type {Record<number, string>} */ ({}); for (const [k, x] of open) who[k] = x.who;
        const from = /** @type {number[]} */ ([]); const to = /** @type {number[]} */ ([]); let lane = 0;
        const [first, side] = e.parents || [];
        if (e.kind === 'version') {
          for (const [k, x] of Array.from(open)) if (k && (x.until === e.commit || e.versionIndex <= x.base)) { open.delete(k); from.push(k); }
          const older = entries.slice(i + 1).some((x) => x.kind === 'version');
          if (first && e.versionIndex !== 1 && (older || !whole)) open.set(0, { until: first, base: 0, who: '' }); else open.delete(0);
          if (side) { const k = free(); const x = by.get(side); if (start(k, side, e.resolves ? 0 : e.baseVersionIndex, (x && x.author) || e.author)) to.push(k); }
        } else {
          const met = Array.from(open).find(([k, x]) => k && x.until === e.commit);
          lane = met ? met[0] : free();
          if (first) start(lane, first, e.baseVersionIndex, e.author); else open.delete(lane);
        }
        lanes = Math.max(lanes, lane + 1, ...Array.from(open.keys(), (k) => k + 1));
        return { lane, above, below: Array.from(open.keys()), from, to, who, then: Object.fromEntries(Array.from(open, ([k, x]) => [k, x.who])) };
      });
      return { lanes, rows };
    }
    /**
     * The points with none above one that was built on it, otherwise as they came: git lists by time, and what is made within the same second
     * may come with the older first. A version stands above every earlier one, also when the one between them is not listed.
     * @param {any[]} entries newest first @returns {any[]}
     */
    function inOrder(entries) {
      const by = new Map(entries.map((e) => [e.commit, e])); const versions = entries.filter((e) => e.kind === 'version' && e.versionIndex).sort((a, b) => a.versionIndex - b.versionIndex);
      const after = /** @type {Map<any, any[]>} */ (new Map(entries.map((e) => [e, []]))); const built = (/** @type {any} */ e, /** @type {any} */ on) => { if (on && on !== e) /** @type {any[]} */ (after.get(on)).push(e); };
      for (const e of entries) {
        for (const p of e.parents || []) built(e, by.get(p));
        if (e.kind !== 'version' && !by.has((e.parents || [])[0])) built(e, versions.filter((v) => v.versionIndex <= (Number(e.baseVersionIndex) || 0)).pop());
      }
      versions.forEach((v, i) => built(v, versions[i - 1]));
      const out = /** @type {any[]} */ ([]); const seen = new Set();
      for (const e of entries) {
        // What was built on it goes first; a stack, since a page holds five hundred.
        const stack = [e];
        while (stack.length) {
          const x = stack[stack.length - 1]; seen.add(x); const next = /** @type {any[]} */ (after.get(x)).find((c) => !seen.has(c));
          if (next) stack.push(next); else { stack.pop(); if (!out.includes(x)) out.push(x); }
        }
      }
      return out;
    }
    return { said, words, told, graph, inOrder, MOST_LANES };
  });
})();
