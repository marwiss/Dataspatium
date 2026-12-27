// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The draft of a model's change set (P-484): the steps in Ändringar that are not approved yet, kept in the browser's database beside
 * the model dataset (platform/storage/idb `changeDrafts`), so that a change of mode or dataset, a reload or a crash loses none. A
 * draft holds the change set's own id, its steps and refs, the SHA-256 of the IFC file they were made on, and the topic they were sent
 * to a server as (`proposed`, G740); never the question to
 * the AI, a provider or a key. A linked file is a dataset of its own, so its draft is its own too, whichever model it was changed in.
 *
 * `open(id)` gives what is kept: `current`, the newest draft made on the file as it is, and `waiting`, the others, whose steps are not
 * to be taken in without asking. `keeper(id)` writes one change set as it changes. Two tabs never write over each other: a draft
 * that another tab has changed since is left, and the steps are kept as a draft of their own.
 *
 * What the database would not take (a full disk) stays in memory here, so that only leaving the page loses it. While something is
 * unwritten, and only then, the page asks before it is left (`beforeunload`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-drafts', ['platform/storage/idb', 'platform/digest', 'data/datasets', 'data/model'], (idb, digest, datasets, model) => {
    /**
     * @typedef {{key: string, rev: string, id: string, ops: any[], refs: number, mode: string, base: string, at: string, proposed?: any}} Draft
     */
    const token = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

    /** What is not in the database: on its way, or refused by it. @type {Map<string, {datasetId: string, draft: Draft|null, failed: string}>} */
    const unwritten = new Map();
    /** The writes on their way, per dataset, which an opening waits for. @type {Map<string, Set<Promise<any>>>} */
    const working = new Map();
    /** The drafts whose steps are being approved: not offered meanwhile, so that they are never made twice. @type {Set<string>} */
    const applying = new Set();

    const ask = (/** @type {BeforeUnloadEvent} */ e) => { e.preventDefault(); e.returnValue = ''; };
    let asking = false;
    /** The page asks before it is left exactly while something is unwritten: a listener kept for good would cost the page its cache. */
    function guard() {
      const want = Array.from(unwritten.values()).some((u) => u.draft);
      if (want === asking) return;
      asking = want;
      if (want) globalThis.addEventListener('beforeunload', ask); else globalThis.removeEventListener('beforeunload', ask);
    }
    /** Whether steps would be lost if the page was left now. */
    const unsafe = () => asking;

    /** A write that the next opening of the model waits for. @template T @param {string} id @param {Promise<T>} work @returns {Promise<T>} */
    function during(id, work) {
      const set = working.get(id) || new Set();
      working.set(id, set);
      set.add(work);
      const done = () => { set.delete(work); if (!set.size && working.get(id) === set) working.delete(id); };
      work.then(done, done);
      return work;
    }

    /** SHA-256 of a file; over plain http, where the browsers have no WebCrypto, two sums of it, taken in slices. @param {Uint8Array} bytes */
    async function sumOf(bytes) {
      if (globalThis.crypto && crypto.subtle) return digest.sha256Hex(bytes);
      let a = 0x811c9dc5; let b = 5381;
      for (let i = 0; i < bytes.length; i++) {
        a = Math.imul(a ^ bytes[i], 0x01000193); b = (Math.imul(b, 33) + bytes[i]) | 0;
        if ((i & 0x3fffff) === 0x3fffff) await new Promise((r) => setTimeout(r, 0));
      }
      return `${bytes.length}-${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}`;
    }
    /** The sum of the model's IFC file as it is now. @param {string} id */
    async function baseOf(id) {
      const file = await model.original(id);
      return file ? sumOf(file.bytes) : '';
    }

    const sound = (d) => !!d && typeof d.key === 'string' && typeof d.id === 'string' && Array.isArray(d.ops) && d.ops.length > 0 && d.ops.every((op) => op && typeof op.tool === 'string');
    /**
     * The drafts of a model, newest first, once what is on its way is written; a waiting one made on the file as it is (another tab's)
     * is `same`.
     * @param {string} id the dataset @returns {Promise<{current: Draft|null, waiting: Array<Draft & {same: boolean}>}>}
     */
    async function open(id) {
      while (working.has(id)) await Promise.allSettled(Array.from(working.get(id) || []));
      const list = new Map((await idb.getDrafts(id).catch((err) => { D.log('model-drafts', 'the drafts were not read', err); return []; })).filter(sound).map((d) => [d.key, d]));
      for (const [key, u] of unwritten) if (u.datasetId === id) { if (u.draft) list.set(key, u.draft); else list.delete(key); }
      for (const key of applying) list.delete(key);
      if (!list.size) return { current: null, waiting: [] };
      const all = Array.from(list.values()).sort((x, y) => (x.at < y.at ? 1 : -1));
      const base = await baseOf(id);
      const current = all.find((d) => d.base === base) || null;
      return { current, waiting: all.filter((d) => d !== current).map((d) => Object.assign({}, d, { same: d.base === base })) };
    }

    /** How many steps of a model are not approved, in all its drafts; the file is not read for it. @param {string} id @returns {Promise<number>} */
    async function count(id) {
      while (working.has(id)) await Promise.allSettled(Array.from(working.get(id) || []));
      const list = new Map((await idb.getDrafts(id).catch(() => [])).filter(sound).map((/** @type {any} */ d) => [d.key, d]));
      for (const [key, u] of unwritten) if (u.datasetId === id) { if (u.draft) list.set(key, u.draft); else list.delete(key); }
      for (const key of applying) list.delete(key);
      return Array.from(list.values()).reduce((n, d) => n + d.ops.length, 0);
    }

    /** The same for the models among several datasets, those that have any, by id. @param {any[]} list @returns {Promise<Map<string, number>>} */
    async function counts(list) {
      const models = list.filter((d) => d.kind === 'model'); const n = await Promise.all(models.map((d) => drafts.count(d.id)));
      return new Map(models.map((d, i) => /** @type {[string, number]} */ ([d.id, n[i]])).filter(([, c]) => c));
    }

    /** A draft taken away. @param {string} id the dataset @param {string} key */
    async function remove(id, key) {
      unwritten.delete(key); guard();
      await during(id, idb.changeDrafts(id, (list) => list.filter((d) => d.key !== key)));
    }

    /**
     * The keeper of one change set of a model: `keep` writes it as it is now, the latest only when several come while one is written,
     * and `keep(null)` takes it away. `onState` hears when the database refuses a write (`failed`, its words) and when it takes one again.
     * @param {string} datasetId @param {(failed: string) => void} [onState]
     */
    function keeper(datasetId, onState) {
      let key = token(); let rev = ''; let base = ''; let baseFor = '';
      let failed = ''; let running = false; let turn = 0;
      /** @type {{id: string, ops: any[], refs: number, mode: string, proposed?: any}|null} */ let latest = null;
      const say = (words) => { if (words === failed) return; failed = words; if (onState) onState(words); };
      async function write() {
        running = true;
        try {
          for (let done = -1; done !== turn;) {
            done = turn;
            const at = new Date().toISOString();
            const now = latest;
            unwritten.set(key, { datasetId, draft: now ? Object.assign({ key, rev, base, at }, now) : null, failed });
            guard();
            try {
              // The file the first step was made on; the steps after it rest on the same, whatever the model has become since.
              if (now && (!base || baseFor !== now.id)) { base = await baseOf(datasetId); baseFor = now.id; }
              const next = token(); let mine = key;
              const kept = now ? Object.assign({}, now, { base, at }) : null;
              const written = await idb.changeDrafts(datasetId, (list) => {
                const i = list.findIndex((d) => d.key === key);
                const theirs = i >= 0 && list[i].rev !== rev;
                if (!kept) return i < 0 || theirs ? list : list.filter((_, n) => n !== i);
                if (theirs) mine = token();
                const draft = Object.assign({ key: mine, rev: next }, kept);
                return i < 0 || theirs ? list.concat([draft]) : list.map((d, n) => (n === i ? draft : d));
              });
              unwritten.delete(key);
              if (written) { key = mine; rev = next; }
              if (!now) { key = token(); rev = ''; base = ''; }
              say('');
            } catch (err) {
              // The dataset was removed meanwhile, and its draft with it: nothing to keep and nothing to warn of.
              if (!(await idb.getDataset(datasetId).catch(() => true))) { unwritten.delete(key); guard(); say(''); continue; }
              const words = String((err && err.message) || (err && err.name) || err);
              D.log('model-drafts', 'the draft was not written', err);
              const held = unwritten.get(key);
              // Nothing to lose in a removal that failed: the draft comes back as a draft, and can be taken away again.
              if (held && held.draft) { held.draft.base = base; held.failed = words; say(words); } else unwritten.delete(key);
            }
            guard();
          }
        } finally { running = false; }
      }
      return {
        /** @param {{id: string, ops: any[], refs: number}|null} cs @param {string} [mode] @param {any} [proposed] the proposal these steps were sent as */
        keep(cs, mode, proposed) {
          latest = cs && cs.ops.length ? { id: cs.id, ops: JSON.parse(JSON.stringify(cs.ops)), refs: cs.refs, mode: mode || 'change' } : null;
          if (latest && proposed) latest.proposed = JSON.parse(JSON.stringify(proposed));
          turn++;
          if (!running) during(datasetId, write());
        },
        /** A draft that `open` gave goes on under this keeper; one the database has refused is tried again. @param {Draft} draft */
        adopt(draft) {
          key = draft.key; rev = draft.rev; base = draft.base; baseFor = draft.id;
          if (unwritten.has(key)) this.keep(draft, draft.mode, draft.proposed);
        },
        /** The steps taken in on the file as it is now, not the one they were made on. */
        rebase() { base = ''; },
        /** Whether the model's file is another than the one the steps were made on, once they are written. @returns {Promise<boolean>} */
        async moved() {
          while (running) await Promise.allSettled(Array.from(working.get(datasetId) || []));
          const now = latest; const was = base;
          if (!now || !was || baseFor !== now.id) return false;
          const at = await baseOf(datasetId);
          return latest === now && base === was && at !== was;
        },
        /** The steps being approved: the draft is not offered until the work is done, and is gone when it was. @template T @param {() => Promise<T>} work @returns {Promise<T>} */
        async approve(work) {
          const mine = key;
          applying.add(mine);
          try { const out = await work(); this.keep(null); return out; } finally { applying.delete(mine); }
        },
        get key() { return key; },
        get failed() { return failed; },
      };
    }

    datasets.subscribe((type, payload) => {
      if (type !== 'deleted' || !payload) return;
      for (const [key, u] of unwritten) if (u.datasetId === payload.id) unwritten.delete(key);
      guard();
    });

    const drafts = { open, count, counts, remove, keeper, unsafe, baseOf, sumOf };
    return drafts;
  });
})();
