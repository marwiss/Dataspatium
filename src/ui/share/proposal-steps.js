// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a proposal on the server does, step by step in the app's own words (P-2479), for the one who reads or approves it. The words are
 * made of the proposal's change set as the topic holds it (the BCF snippet DataregiumIfcChangeSet: `ops`, `changes`, `keep_theirs`),
 * field by field, and never of the server's lines, which are English text and stand beside as they came.
 *
 *   proposalSteps.fetch(opencde, connector, projectId, guid) -> the change set, or null
 *   proposalSteps.lines(set, {datasetId, version, original}) -> the lines, at most MOST with how many more there are
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/proposal-steps', ['ui/base', 'ui/thing-words', 'ui/share/change-proposal', 'ui/bearbeta/change-steps', 'ai/write-tools', 'data/element-names'], (base, thingWords, proposal, changeSteps, writeTools, elementNames) => {
    const { t, i18n } = base;
    const OPS_FORM = 'dataspatium-tools/1';
    /** The steps put in words, with room under the 200 lines shown for what is left out and what is kept. */
    const MOST = 198; const LONG = 160; const NAMED = 5;
    /** What cannot be seen or turns the reading direction, written out as its code, so that a line says what it holds. */
    const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
    const seen = (/** @type {string} */ s) => s.replace(HIDDEN, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    const isObject = (/** @type {any} */ x) => !!x && typeof x === 'object' && !Array.isArray(x);

    /** The change set of a proposal's topic; null when it is not one the app can read. @param {any} opencde @param {any} connector @param {string} projectId @param {string} guid */
    async function fetch(opencde, connector, projectId, guid) {
      const set = await opencde.api(connector, `${opencde.bcfBase(connector)}/projects/${encodeURIComponent(projectId)}/topics/${encodeURIComponent(guid)}/snippet`);
      if (!isObject(set) || (set.ops && (!Array.isArray(set.ops) || set.ops_form !== OPS_FORM)) || (set.changes && !Array.isArray(set.changes))) return null;
      return (set.ops || []).length + (set.changes || []).length ? set : null;
    }

    /** A value of an edit: a text in quotation marks, so that it is never taken for the app's words. @param {any} v */
    function valueOf(v) {
      const bare = isObject(v) && v.value !== undefined ? v.value : v;
      const s = typeof bare === 'string' ? '”' + bare + '”' : proposal.conflictValue(v);
      return s.length > LONG ? s.slice(0, LONG - 1) + '…' : s;
    }
    /** What an edit is made to: the thing, the way from it, and the attribute. @param {any} x a row with guid or step_id, path and attribute @param {Map<any, string>} labels */
    function whatOf(x, labels) {
      const id = x.guid || '#' + x.step_id;
      const thing = thingWords.conflictName({ key: id, guid: x.guid, step_id: x.step_id }, labels.get(x.guid || x.step_id) || '');
      return [thing, x.path, x.attribute ? thingWords.attributeWord(String(x.attribute)) : ''].filter(Boolean).join(', ');
    }
    /** One edit of a single attribute, or the removal of an instance. @param {any} x @param {Map<any, string>} labels */
    function editLine(x, labels) {
      const what = whatOf(x, labels); const p = { what, value: valueOf(x.op === 'remove' && x.old !== undefined ? x.old : x.new), old: valueOf(x.old) };
      const kind = x.op === 'set' ? (x.old === undefined ? 'set' : 'change') : x.op === 'remove' && x.old === undefined ? 'remove.at' : x.op;
      if (!['set', 'change', 'add', 'remove', 'remove.at', 'delete'].includes(kind)) return t('proposals.step.unknown', { tool: String(x.op) });
      return thingWords.sentences(t('proposals.step.' + kind, Object.assign(p, { at: i18n.formatNumber(Number(x.index) + 1) })), [x.copy ? t('proposals.step.copy') : '']);
    }
    /** A key the proposer gave up in a collision, `<guid>/<path>.Name` or `#170.NominalValue`, as a row. @param {string} key */
    function keyRow(key) {
      const m = /^(?:#(\d+)|([0-9A-Za-z_$]{22}))(?:\/(.+?))?(?:\.(\w+))?$/.exec(key);
      return m ? { step_id: m[1] ? Number(m[1]) : undefined, guid: m[2], path: m[3], attribute: m[4] } : null;
    }

    /**
     * The change set's steps in the order the server applies them: the operations, then the edits, then what of the latest version is kept
     * in their place. A step the app has no words for is said to be one, and what is left out is counted.
     * @param {any} set @param {{datasetId: string, version: number, original: () => Promise<Uint8Array>}} o `version` the version of the document the
     *   model here is: a number in the file names the same thing only in that very version, so another's are left as numbers
     * @returns {Promise<string[]>}
     */
    async function lines(set, o) {
      const ops = (set.ops || []).filter(isObject).map((/** @type {any} */ x) => Object.assign({}, x)); const edits = (set.changes || []).filter(isObject); const kept = (set.keep_theirs || []).map(String);
      const same = !!o.version && Number(set.base && set.base.version_index) === Number(o.version);
      // The refs of what the steps make, as the server gives them, so that a later step names what an earlier one made.
      try { const cs = { refs: 0 }; for (const op of ops) writeTools.giveRefs(cs, op); } catch (err) { D.log('proposals', 'the refs of the steps were not given', err); }
      const names = changeSteps.namer({ datasetId: o.datasetId, read: (id, keys) => elementNames.read(id, same ? keys : keys.filter((k) => typeof k !== 'number')) });
      const shown = ops.slice(0, MOST);
      try { await names.ready(shown); } catch (err) { D.log('proposals', 'the names were not read', err); }
      const out = shown.map((op) => { let said = ''; try { said = names.text(op, ops); } catch (err) { D.log('proposals', 'a step has no words', err); } return said && said.toLowerCase() !== String(op.tool).toLowerCase() ? said : t('proposals.step.unknown', { tool: String(op.tool) }); });
      const some = edits.slice(0, MOST - out.length); const given = kept.slice(0, NAMED).map(keyRow);
      const rows = some.concat(given.filter(Boolean));
      let labels = /** @type {Map<any, string>} */ (new Map());
      if (rows.length) try { labels = thingWords.recordLabels(new TextDecoder().decode(await o.original()), same ? rows.map((/** @type {any} */ x) => x.step_id) : [], rows.map((/** @type {any} */ x) => x.guid)); } catch (err) { D.log('proposals', 'the names were not read', err); }
      for (const x of some) out.push(editLine(x, labels));
      const left = ops.length + edits.length - out.length;
      if (left > 0) out.push(t('proposals.steps.more', { n: i18n.formatNumber(left) }));
      if (kept.length) out.push(t('proposals.step.kept', { n: i18n.formatNumber(kept.length), names: given.map((x, i) => (x ? whatOf(x, labels) : kept[i])).join('; ') + (kept.length > NAMED ? ' …' : '') }));
      return out.map(seen);
    }
    return { fetch, lines, MOST };
  });
})();
