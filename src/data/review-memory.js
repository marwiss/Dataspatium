// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the review before sharing (ui/share/review) remembers, per dataset and recipient: the choice for each kind of personal data
 * last time, and what the codes were made with, so that the next version starts on the same choices, the same person gets the same
 * code in the same row and the server's merge sees no change there (P-879, B-237). It lies in the browser's database beside the
 * dataset, never in its file, so that no copy, package or upload can bring it along; the known people are kept as codes, not names.
 * The dataset itself keeps the real names: a version from the server that takes the model's place gets them back (`own`), and a
 * merge in the app sees the rows the codes added on the server as the model's own (`withAdded`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/review-memory', ['platform/storage/idb'], (idb) => {
    const MAX_KNOWN = 5000;
    /** @typedef {{kind: string, connectorId?: string, documentId?: string}} Recipient a server's document, or another way out by its kind */
    /** @typedef {{at: string, version: string, salt: string, choices: Record<string, {choice: string, version: string}>, known: Record<string, string[]>, standIns: Record<string, number>, codes: Record<string, string>}} Entry */
    /** @param {Recipient|null|undefined} to */
    const keyOf = (to) => (!to ? '' : to.kind !== 'server' ? to.kind : to.connectorId && to.documentId ? `server:${to.connectorId}:${to.documentId}` : '');
    /** @param {string} id @returns {Promise<Record<string, Entry>>} */
    const all = async (id) => (await idb.getSetting(idb.REVIEW + id, null)) || {};

    /** @param {string} id @param {Recipient|null|undefined} to @returns {Promise<Entry|null>} */
    async function find(id, to) { const key = keyOf(to); return key ? (await all(id))[key] || null : null; }
    /** Keep what was chosen, once it has gone. @param {string} id @param {Recipient} to @param {Entry} entry */
    async function keep(id, to, entry) {
      const key = keyOf(to);
      // A copy made for the export alone is gone when its review is kept.
      if (!key || !(await idb.getDataset(id))) return;
      await idb.changeSetting(idb.REVIEW + id, {}, (was) => Object.assign({}, was, { [key]: entry }));
    }
    /** @param {string} id @param {Recipient} to */
    async function forget(id, to) {
      await idb.changeSetting(idb.REVIEW + id, {}, (was) => { const rec = Object.assign({}, was); delete rec[keyOf(to)]; return Object.keys(rec).length ? rec : null; });
    }

    /** The code of a value, as dm_hash and the wheel's `_scrub_code` give it. @param {string} salt @param {string} value */
    async function code(salt, value) {
      if (/^(?=[0-9]*[a-f])[0-9a-f]{16}$/.test(value)) return value;
      const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt ? salt + '|' + value : value)));
      return Array.from(sum.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    /** @param {string} salt @param {string[]} values @returns {Promise<string[]>} */
    const codes = (salt, values) => Promise.all(Array.from(new Set(values)).slice(0, MAX_KNOWN).map((v) => code(salt, String(v))));

    /**
     * What an earlier version on the server says when nothing is remembered: 'replaced' when it has codes where names were, or nobody
     * where the model has a person (with the codes by STEP id, so that they stay), 'named' when the model's people are there by name.
     * @param {any} own @param {any} there both as data/ifc-step personal gives them
     * @returns {{state: 'replaced'|'named'|'none', choice: string, codes: Record<string, string>}}
     */
    function prior(own, there) {
      const mine = new Set(own.persons.map((p) => p.id));
      const same = there.coded.filter((p) => mine.has(p.id));
      const codesOf = Object.fromEntries(same.map((p) => [String(p.id), p.code]));
      if (there.coded.length) return { state: 'replaced', choice: 'hash', codes: codesOf };
      if (there.nobody.some((id) => mine.has(id))) return { state: 'replaced', choice: 'remove', codes: {} };
      return { state: there.persons.some((p) => mine.has(p.id)) || there.header.length ? 'named' : 'none', choice: 'keep', codes: {} };
    }

    /**
     * A version from the server on its way to take the model's place, with the model's own names where the server has their codes:
     * the people, the organisations' addresses, the header, the actors and the coded pieces of text. `kept` is how many people were
     * given back, `left` how many of the model's stay as codes. A name written here since the model was fetched never went to the server
     * (P-1900), so it stays in the model too, as was said when the rest was proposed: `changed` is how many, `lost` how many are not in it.
     * @param {string} id @param {any} cde the dataset's source.cde @param {Uint8Array} bytes
     * @param {{base?: () => Promise<Uint8Array>}} [options] base: the version the model was fetched as, asked for when a name differs
     * @returns {Promise<{bytes: Uint8Array, kept: number, left: number, changed?: number, lost?: number}>}
     */
    async function own(id, cde, bytes, options = {}) {
      const mine = await D.require('data/model').original(id).catch(() => null);
      const got = await uncoded(id, cde, bytes, mine);
      return mine && mine.bytes && options.base ? rewritten(mine.bytes, got, options.base) : got;
    }
    /** The names written here since the fetch, in the file that takes the model's place. @param {Uint8Array} mine @param {any} got @param {() => Promise<Uint8Array>} base */
    async function rewritten(mine, got, base) {
      const step = D.require('data/ifc-step');
      const names = async (/** @type {Uint8Array} */ b) => new Map((await step.personal(b)).persons.map((/** @type {any} */ p) => [p.id, p.label]));
      const [own, there] = [await names(mine), await names(got.bytes)];
      const differ = Array.from(own.keys()).filter((x) => own.get(x) !== there.get(x));
      if (!differ.length) return got;
      const was = await base().then(names).catch((err) => { D.log('review-memory', 'the version fetched not read', err); return null; });
      // As it was when fetched: then the difference is the server's. Not known: said as lost, since the person's words may be.
      const here = was ? differ.filter((x) => was.get(x) !== own.get(x)) : differ;
      const ids = was ? here.filter((x) => there.has(x) && was.get(x) === there.get(x)) : [];
      const put = ids.length ? await step.ownNames(got.bytes, mine, { people: {}, ids, strings: {}, leave: [] }) : { bytes: null, ids: [] };
      // The codes that could not be read back are told already (`left`).
      return Object.assign({}, got, { bytes: put.bytes ? new Uint8Array(put.bytes) : got.bytes, changed: put.ids.length, lost: Math.max(0, here.length - put.ids.length - got.left) });
    }
    /** The names that the server has codes for. @param {string} id @param {any} cde @param {Uint8Array} bytes @param {any} mine */
    async function uncoded(id, cde, bytes, mine) {
      const same = { bytes, kept: 0, left: 0 };
      const step = D.require('data/ifc-step');
      if (!mine || !mine.bytes) return same;
      const entry = await find(id, { kind: 'server', connectorId: cde.connectorId, documentId: String(cde.documentId) });
      const [a, b] = [await step.personal(mine.bytes), await step.personal(bytes)];
      const known = !!entry && Object.values(entry.choices).some((c) => c.choice !== 'keep');
      const was = prior(a, b);
      if (!known && was.state !== 'replaced') return same;
      const choice = (part) => (entry && entry.choices['ifc:' + part] ? entry.choices['ifc:' + part].choice : '');
      /** @type {Record<string, number>} */
      const people = {}; /** @type {Record<string, string>} */
      const strings = {};
      if (entry && entry.salt) {
        for (const p of a.persons) people[entry.codes[String(p.id)] || await code(entry.salt, p.key)] = p.id;
        const pieces = a.values.slice();
        if (choice('text') === 'hash') {
          const { parts } = await D.ensure(['share'], () => D.require('data/share-scan').inspect(id));
          for (const p of parts) if (p.id === 'ifc:text') pieces.push(...(p.matches || []));
        }
        for (const v of pieces) strings[await code(entry.salt, v)] = v;
      }
      // By the row's id only when there is no memory to tell whose code it is, or when the person was taken out and no code is left.
      const there = new Map(b.coded.map((p) => [p.id, p.code])); const gone = new Set(b.nobody);
      const ids = a.persons.map((p) => p.id).filter((x) => (entry && entry.salt ? gone.has(x) && choice('persons') === 'remove' : there.has(x) || gone.has(x)));
      const got = await step.ownNames(bytes, mine.bytes, { people, ids, strings, leave: entry ? Object.values(entry.standIns) : [] });
      const back = new Set(got.ids);
      return { bytes: got.bytes ? new Uint8Array(got.bytes) : bytes, kept: got.people, left: a.persons.filter((p) => there.has(p.id) && !back.has(p.id)).length };
    }
    /**
     * A model on its way to the server only to be checked there, before any review (P-1923): the person has been asked nothing yet, so what
     * the review would have asked about goes only when the version the server has says the same. Persons with their addresses, organisations'
     * addresses, the header, and occupants and actors go as codes, each kind whole when one of it differs; of the texts the pieces the app
     * recognises. What cannot be a code is thrown, as is what fails: a building's use over time, a value from an enumeration or of a type with a
     * form of its own, and a text that would grow past the 255 characters of an IfcLabel. Then nothing is sent, and nothing is said to be checked.
     * @param {Uint8Array} bytes @param {() => Promise<Uint8Array|null>} base the version on the server, null when it is not kept here
     * @param {(n: number) => void} [told] how many texts and actors went as codes, whose words a requirement may ask about
     * @returns {Promise<Uint8Array>}
     */
    async function forCheck(bytes, base, told = () => {}) {
      const step = D.require('data/ifc-step'); const PARTS = ['persons', 'organizations', 'header', 'actors'];
      const read = async (/** @type {Uint8Array} */ b) => /** @type {any} */ (await step.personal(b, { prints: true }));
      const mine = await read(bytes);
      if (!mine.texts.length && Object.values(mine.prints).every((/** @type {any} */ x) => !x.length)) return bytes;
      const there = await base().then((b) => (b ? read(b) : null)).catch((err) => { D.log('review-memory', 'the version on the server not read', err); return null; });
      const unknown = (/** @type {any} */ x, /** @type {string} */ part) => { const known = new Set(there ? there.prints[part] : []); return x.prints[part].filter((/** @type {string} */ p) => !known.has(p)); };
      const stop = (/** @type {string} */ why) => { throw new Error(D.t('review.memory.check.' + why)); };
      if (unknown(mine, 'consumption').length) stop('consumption');
      const parts = PARTS.filter((p) => unknown(mine, p).length); const known = new Set(there ? there.texts : []);
      const found = await D.ensure(['share'], () => D.require('data/share-scan').personalPieces(mine.texts.filter((/** @type {string} */ x) => !known.has(x)))); const pieces = found.matches.sort((a, b) => b.length - a.length);
      if (!parts.length && !pieces.length) return bytes;
      const holds = (/** @type {string[]} */ texts) => texts.filter((x) => pieces.some((m) => x.includes(m)));
      if (holds(mine.fixed).length) stop('fixed');
      if (holds(mine.texts).some((x) => x.length <= 255 && pieces.reduce((s, m) => s.split(m).join('0'.repeat(16)), x).length > 255)) stop('long');
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
      // The actors' persons are coded where they are, so that no row is new.
      const choices = Object.fromEntries(parts.concat(parts.includes('actors') ? ['persons'] : [], pieces.length ? ['text'] : []).map((p) => [p, 'hash']));
      // A copy: Python takes the buffer it is given, and the preview is still shown, approved and proposed.
      const { bytes: coded } = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcScrub(bytes.slice(), Object.assign(choices, { matches: pieces, salt })));
      // What was to be a code is looked for in what goes. A code of digits alone is not told from a name by its form, but by not being there before.
      const words = (/** @type {string} */ p) => JSON.parse(p).flat(9).filter((/** @type {any} */ x) => typeof x === 'string' && x); const before = new Set(PARTS.flatMap((p) => mine.prints[p].flatMap(words)));
      const after = await read(coded);
      if (holds(after.texts).length || PARTS.some((p) => choices[p] && after.prints[p].some((/** @type {string} */ x) => words(x).some((/** @type {string} */ w) => before.has(w) || !/^[0-9a-f]{16}$/.test(w))))) stop('left');
      told(holds(mine.texts).length + (choices.actors ? mine.prints.actors.length : 0));
      return coded;
    }
    /** What `own` did, in words for the person; '' when no name was concerned. @param {{kept: number, left: number, changed?: number, lost?: number}|null|undefined} r */
    const words = (r) => (!r ? '' : [r.kept ? D.t('review.memory.own', { n: r.kept }) : '', r.left ? D.t('review.memory.own.left', { n: r.left }) : '',
      r.changed ? D.t('review.memory.own.changed', { n: r.changed }) : '', r.lost ? D.t('review.memory.own.lost', { n: r.lost }) : ''].filter(Boolean).join(' '));

    /**
     * The model's file for a merge in the app, with the rows the codes added on the server (`standIns`): without them the merge takes
     * the model to have deleted what others' new objects point at. @param {string} id @param {any} cde @param {Uint8Array} mine
     * @param {Uint8Array} base the version both build on @returns {Promise<Uint8Array>}
     */
    async function withAdded(id, cde, mine, base) {
      const entry = cde ? await find(id, { kind: 'server', connectorId: cde.connectorId, documentId: String(cde.documentId) }) : null;
      const ids = entry ? Object.values(entry.standIns) : [];
      if (!ids.length) return mine;
      const latin = new TextDecoder('latin1');
      const theirs = latin.decode(base); const text = latin.decode(mine);
      const rows = ids.filter((n) => !new RegExp(`(^|[\\n;])\\s*#${Number(n)}\\s*=`).test(text))
        .map((n) => { const m = new RegExp(`(?:^|[\\n;])\\s*(#${Number(n)}\\s*=(?:[^';]|'[^']*')*;)`).exec(theirs); return m ? m[1] : ''; }).filter(Boolean);
      const end = text.lastIndexOf('ENDSEC');
      if (!rows.length || end < 0) return mine;
      const add = new TextEncoder().encode(rows.join('\n') + '\n');
      const out = new Uint8Array(mine.length + add.length);
      out.set(mine.subarray(0, end)); out.set(add, end); out.set(mine.subarray(end), end + add.length);
      return out;
    }

    return { find, keep, forget, code, codes, prior, own, forCheck, words, withAdded };
  });
})();
