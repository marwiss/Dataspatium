// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A change proposal that the server could not approve because the document has moved on and both sides changed the same thing (412 with
 * `conflict_details`), told to the one who approves (P-2431): which building element it is, by the name it has in the model here, what
 * the latest version and the proposal hold, and why. The one who approves is neither side, so the sentences speak of the proposal and
 * not of "you", as those for the proposer do (ui/share/change-proposal). Without details, `conflicts` `["*"]`, the files could not be
 * joined at all, and no element is named.
 *
 *   proposalClash.read(err, original) -> {whole, latest, count, lines}
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/proposal-clash', ['ui/base', 'ui/thing-words', 'ui/share/change-proposal'], (base, thingWords, words) => {
    const { t, i18n } = base;
    /** The rows named before the rest is counted. */
    const SHOWN = 10;

    /** What one side brought, for a tie the merged file would have twice: the thing's class and name, else a value. @param {any} v */
    const sideOf = (v) => (v && typeof v === 'object' && v.entity ? thingWords.wordsOf({ cls: String(v.entity), name: String(v.name || '') }) || String(v.entity) : words.conflictValue(v));

    /**
     * @param {any} err the server's refusal, with `conflicts` and `conflictDetails`
     * @param {() => Promise<Uint8Array>} original the model's file here, for the names
     * @returns {Promise<{whole: boolean, latest: string, count: number, lines: string[]}>}
     */
    async function read(err, original) {
      const keys = Array.isArray(err.conflicts) ? err.conflicts.map(String) : []; const details = Array.isArray(err.conflictDetails) ? err.conflictDetails.filter((/** @type {any} */ x) => x && typeof x === 'object') : [];
      const rows = details.length ? details : keys.filter((x) => x !== '*').map((x) => thingWords.rowOf(x));
      const latest = String((err.merge && err.merge.latestVersionIndex) || (rows[0] && rows[0].version_index) || '');
      if (!rows.length) return { whole: true, latest, count: 0, lines: [] };
      let labels = /** @type {Map<any, string>} */ (new Map());
      try { labels = thingWords.recordLabels(new TextDecoder().decode(await original()), rows.map((/** @type {any} */ x) => x.step_id), rows.map((/** @type {any} */ x) => x.guid)); } catch (error) { D.log('proposals', 'the names were not read', error); }
      const n = latest || '?';
      const line = (/** @type {any} */ x) => {
        const key = thingWords.conflictName(x, labels.get(x.guid) || thingWords.labelOf(x, labels, rows));
        const gone = (/** @type {any} */ v) => v === null || v === undefined;
        const side = gone(x.ours) && !gone(x.theirs) ? 'ours' : gone(x.theirs) && !gone(x.ours) ? 'theirs' : 'either';
        if (x.reason === 'entity_deleted_and_modified' || x.reason === 'required_entity_deleted') return t(`proposals.clash.${x.reason}.${side}`, { key, n });
        if (x.reason === 'class_changed' || x.reason === 'duplicate_global_id') return t('proposals.clash.' + x.reason, { key, n });
        if (x.reason === 'same-tie') return t('proposals.clash.same-tie', { key, n, theirs: sideOf(x.theirs), ours: sideOf(x.ours) });
        return x.base === undefined && x.ours === undefined && x.theirs === undefined ? key : t('proposals.clash.line', { key, n, base: words.conflictValue(x.base), theirs: words.conflictValue(x.theirs), ours: words.conflictValue(x.ours) });
      };
      const lines = rows.slice(0, SHOWN).map(line);
      if (rows.length > SHOWN) lines.push(t('proposals.clash.more', { n: i18n.formatNumber(rows.length - SHOWN) }));
      return { whole: false, latest, count: rows.length, lines };
    }
    return { read, SHOWN };
  });
})();
