// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the server's own merge left behind (P-3109): one side raised a wall and the other measured it on the form it had, so the merged
 * version says a volume that is not the wall's, though nothing collided. Dataregium goes through the versions it has merged itself, afterwards
 * and in the background, and writes in the version's metadata how many quantities and room boundaries do not follow the forms
 * (`ifc_stale_values`), which elements and rooms (`ifc_stale_elements`, at most 50 GlobalIds) or why it could not try (`ifc_stale_untried`),
 * and how many elements and rooms have something it could not measure (`ifc_stale_untried_count`, only when there are any). Only a
 * server that says `extensions.git.stale_values` does it: without that a missing field says nothing. What is found is left to be done with the model
 * as what the app's own merge leaves is (data/merge-rooms): Räkna om in Dela, a step that can be undone, and a question before the model is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/stale-values', ['data/datasets', 'data/merge-rooms', 'data/work-copies', 'api/families/opencde'], (datasets, mergeRooms, work, opencde) => {
    /** The most GlobalIds the server names. */
    const NAMED = 50;
    /** The words the server gives for why it could not try that have a sentence of their own. */
    const WHY = ['many', 'unread', 'limits'];
    /** What metadata, a list of {name, value}, says of a name, or null. @param {any[]} metadata @param {string} name @returns {string[]|null} */
    const said = (metadata, name) => { const x = (metadata || []).find((m) => m && m.name === name); return !x || x.value === null || x.value === undefined ? null : (Array.isArray(x.value) ? x.value : [x.value]).map(String); };
    /**
     * What a version's metadata says of the quantities and boundaries that a merge left. @param {any[]} metadata @param {boolean} able whether the server does the reading (opencde.findsStale)
     * @returns {{state: 'fits'|'partly'|'stale'|'untried'|'pending'|'unasked', count: number, guids: string[], why: string, untried: number}}
     *   unasked: the server does no such reading, or did not merge the version itself; pending: it is not over; untried: it could not tell, for `why`;
     *   partly: nothing is stale among what could be tried, but `untried` elements and rooms have something that could not
     */
    function of(metadata, able) {
      const count = said(metadata, 'ifc_stale_values'); const n = count ? Number(count[0]) : NaN; const why = said(metadata, 'ifc_stale_untried');
      const rest = Number((said(metadata, 'ifc_stale_untried_count') || [])[0]); const untried = Number.isInteger(rest) && rest > 0 ? rest : 0;
      const out = (/** @type {any} */ state, more = {}) => Object.assign({ state, count: 0, guids: [], why: '', untried }, more);
      if (Number.isInteger(n) && n > 0) return out('stale', { count: n, guids: (said(metadata, 'ifc_stale_elements') || []).flatMap((x) => x.split(/[\s,;]+/)).filter((x) => /^[0-9A-Za-z_$]{22}$/.test(x)).slice(0, NAMED) });
      if (why && why[0]) return out('untried', { why: /^[a-z_]{1,20}$/.test(why[0]) ? why[0] : '' });
      if (n === 0) return out(untried ? 'partly' : 'fits');
      return out(able && said(metadata, 'merged_with_version_index') ? 'pending' : 'unasked');
    }
    /** What was said of the version a dataset stands on, kept in its source; null when nothing was, or of another version. @param {any} meta the dataset's record */
    function kept(meta) {
      const cde = (meta && meta.source && meta.source.cde) || null; const had = meta && meta.source && meta.source.staleValues;
      return cde && had && had.documentId === String(cde.documentId) && had.version === Number(cde.versionIndex) ? had : null;
    }
    /**
     * Keep what the server said with the dataset, and leave what is stale to be worked out (merge-rooms `due`) with what a merge here left already.
     * @param {string} id @param {any} cde the version it was said of @param {any} told `of`'s @returns {Promise<any>} told, with `left`: what is to be worked out, null when nothing is
     */
    async function keep(id, cde, told) {
      const meta = await datasets.get(id); const now = meta && meta.source && meta.source.cde;
      if (!now || String(now.documentId) !== String(cde.documentId) || Number(now.versionIndex) !== Number(cde.versionIndex)) return Object.assign({ left: null }, told);
      const version = Number(cde.versionIndex);
      await datasets.updateMeta(id, { source: Object.assign({}, meta.source, { staleValues: { documentId: String(cde.documentId), version, state: told.state, count: told.count, named: told.guids.length, why: told.why, untried: told.untried } }) });
      if (told.state !== 'stale' || !told.guids.length) return Object.assign({ left: null }, told);
      const { engine } = await datasets.ensureOpen(id);
      const r = await engine.exec(`select id, guid, typ, namn from data where guid in (${told.guids.map((/** @type {string} */ g) => `'${g}'`).join(',')})`);
      const list = []; let nameless = 0;
      for (const [row, guid, type, name] of (r[0] && r[0].values) || []) {
        const room = /^IfcSpace$/i.test(String(type));
        // The core goes through a room's boundaries when it is named what it is called already, so one without a name only has its quantities measured.
        if (room && !name) nameless++;
        list.push(Object.assign({ id: Number(row), guid: String(guid), name: String(name || '#' + row), measure: true }, room && name ? { bounds: true } : {}));
      }
      for (const x of await mergeRooms.due(id)) if (!list.some((y) => y.guid === x.guid)) list.push(/** @type {any} */ (x));
      const left = list.length ? { rooms: list, nameless, through: [], state: 'due', detail: '' } : null;
      if (left) await mergeRooms.keepDue(id, left, version);
      return Object.assign({ left }, told);
    }
    /**
     * Ask the server of the version a model stands on, and keep the answer. The consent is asked for as with any request to the server.
     * @param {string} id @returns {Promise<any>} `keep`'s
     */
    async function ask(id) {
      const d = await datasets.get(id); const cde = work.documentOf(d);
      if (!cde) return Object.assign({ left: null }, of([], false));
      const connector = await work.sourceOf(cde); const able = await opencde.findsStale(connector);
      return keep(id, cde, of(await opencde.versionMetadata(connector, String(cde.documentId), Number(cde.versionIndex)), able));
    }
    /** Whether the server may be asked by itself about a dataset: nothing final is known of its version yet. @param {any} meta */
    const open = (meta) => { const had = kept(meta); return !!(meta && meta.source && meta.source.cde && /\.ifc$/i.test(String(meta.source.cde.fileName || meta.source.fileName || '.ifc'))) && (!had || had.state === 'pending'); };
    /** How many could not be tried, in words; '' when all were. @param {any} x `of`'s or `kept`'s @returns {string} */
    const rest = (x) => (x && x.untried ? D.t('stalevalues.rest', { n: x.untried }) : '');
    /** How it stands, in words; '' where there is nothing to say. @param {any} x `of`'s or `kept`'s @returns {string} */
    function words(x) {
      const t = D.t; if (!x || x.state === 'unasked') return '';
      if (x.state === 'untried') return t('stalevalues.untried', { why: t('stalevalues.why.' + (WHY.includes(x.why) ? x.why : 'rows')) });
      if (x.state === 'stale') return t('stalevalues.stale', { n: x.count }) + ((x.guids ? x.guids.length : x.named) >= NAMED ? ' ' + t('stalevalues.first', { n: NAMED }) : '') + (x.untried ? ' ' + rest(x) : '');
      if (x.state === 'partly') return t('stalevalues.partly') + ' ' + rest(x);
      return t('stalevalues.' + x.state);
    }
    return { NAMED, of, kept, keep, ask, open, rest, words };
  });
})();
