// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's approvals before and after what an AI did to it (P-2900). The words and the steps of an AI are tried before they run
 * (ai/person-only, data/approval-words); code can still write in the model's file itself. So the file that comes out is compared with
 * the one that went in, wherever an AI's change becomes a model: the new version of a dataset (data/model replaceOriginal) and a model
 * that code left behind (the bridges to Python and R). An approval, or a tie of one to a thing, a person or another approval, that was
 * not there is refused, and so is one that is gone while what it approved still stands. What is compared is what they say, since the
 * numbers in a file may change: an approval by its attributes and those who asked and answered, a thing by its GlobalId, and a thing
 * without one by its number and class, or by what it holds. Whether an approved thing was itself changed is not looked at.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/approval-guard', ['data/step-scan', 'data/model'], (scan, model) => {
    /** What an AI is told, and the person sees. */
    const refused = () => new Error(D.t('commands.err.approval.file'));

    /**
     * The approvals of a file, what ties them and what both point at, as {id: [class, arguments]}. It stands alone: a worker gets it as
     * text. A file with more words for an approval than statements of one is not read, as something hides there.
     * @param {string[]} parts @returns {Record<string, [string, string]>}
     */
    function dataspatiumApprovalParts(parts) {
      /** @type {Record<string, [string, string]>} */ const got = {}; const WORD = /IFC\w*APPROVAL/i;
      if (!parts.some((p) => WORD.test(p))) return got;
      const bare = (/** @type {string} */ s) => s.replace(/'(?:[^']|'')*'|\/\*[\s\S]*?\*\//g, (m) => (m[0] === "'" ? m : ' '));
      const text = parts.map((p) => (p.includes('/*') ? bare(p) : p));
      /** Every statement that is asked for, by its id and its class. */
      const each = (/** @type {(id: string, cls: string) => boolean} */ take) => {
        for (const p of text) {
          const re = /'(?:[^']|'')*'|#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(/g;
          for (let m = re.exec(p); m; m = re.exec(p)) {
            if (!m[1] || !take(m[1], m[2].toUpperCase())) continue;
            const from = re.lastIndex; const inner = /'(?:[^']|'')*'|;/g; inner.lastIndex = from; let end = p.length;
            for (let k = inner.exec(p); k; k = inner.exec(p)) if (k[0] === ';') { end = k.index; break; }
            got[m[1]] = [m[2].toUpperCase(), p.slice(from, end).replace(/\)\s*$/, '')]; re.lastIndex = end;
          }
        }
      };
      each((_id, cls) => WORD.test(cls));
      const words = text.reduce((n, p) => n + (p.match(/'(?:[^']|'')*'|IFC\w*APPROVAL\w*/gi) || []).filter((m) => m[0] !== "'").length, 0);
      if (words !== Object.keys(got).length) throw new Error('an approval in the file cannot be read');
      const refs = (/** @type {string} */ s) => (s.replace(/'(?:[^']|'')*'/g, "''").match(/#\d+/g) || []).map((r) => r.slice(1));
      let want = new Set(Object.values(got).flatMap((x) => refs(x[1])));
      for (let depth = 0; depth < 4; depth++) {
        want = new Set([...want].filter((id) => !got[id])); if (!want.size) break;
        const found = /** @type {string[]} */ ([]); each((id) => want.has(id) && !got[id] && !!found.push(id));
        // What has a GlobalId is known by it, and an address says nothing of who approved.
        want = new Set(found.filter((id) => !/^\s*'[^']{22}'/.test(got[id][1]) && !/ADDRESS$|^IFCOWNERHISTORY$/.test(got[id][0])).flatMap((id) => refs(got[id][1])));
      }
      return got;
    }
    /** Which of some GlobalIds, and of some numbers with their class, still are in a file. Stands alone as well. @param {string[]} parts @param {string[]} ids @returns {string[]} */
    function dataspatiumStillThere(parts, ids) {
      const left = new Set(ids); const out = [];
      for (const p of parts) {
        const re = /#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(\s*(?:'([^']{22})')?/g;
        for (let m = re.exec(p); m; m = re.exec(p)) for (const k of [m[3], `#${m[1]}:${m[2].toUpperCase()}`]) if (k && left.delete(k)) out.push(k);
      }
      return out;
    }

    /** The bytes of the letters that browsers read otherwise than by their number (`latin1` is Windows-1252 to them). */
    const BYTES = new Map(Array.from({ length: 32 }, (_x, i) => [new TextDecoder('latin1').decode(Uint8Array.of(128 + i)), 128 + i]));
    /** STEP's text as it reads: one program writes a letter as it is, another as its code. @param {string} s */
    function said(s) {
      let v = s.slice(1, -1).replace(/''/g, "'").replace(/\\P[A-I]?\\/g, '');
      if (/[^\x00-\x7f]/.test(v)) { try { v = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(v, (c) => BYTES.get(c) || c.charCodeAt(0))); } catch (_e) { /* one byte a letter */ } }
      return v.replace(/\\X2\\([0-9A-F]*)\\X0\\/gi, (_m, h) => (h.match(/.{4}/g) || []).map((x) => String.fromCharCode(parseInt(x, 16))).join(''))
        .replace(/\\X4\\([0-9A-F]*)\\X0\\/gi, (_m, h) => (h.match(/.{8}/g) || []).map((x) => String.fromCodePoint(Math.min(parseInt(x, 16), 0x10ffff))).join(''))
        .replace(/\\X\\([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\S\\(.)/g, (_m, c) => String.fromCharCode(c.charCodeAt(0) + 128)).replace(/\\\\/g, '\\');
    }
    /** A statement's arguments at the top. @param {string} s @returns {string[]} */
    function split(s) {
      const out = ['']; let deep = 0;
      for (const m of s.match(/'(?:[^']|'')*'|[^']/g) || []) {
        if (m === ',' && !deep) { out.push(''); continue; }
        if (m === '(') deep++; else if (m === ')') deep--;
        if (m.length > 1 || !/\s/.test(m)) out[out.length - 1] += m;
      }
      return out;
    }
    const APPROVAL = 'IFCAPPROVAL';
    /**
     * What a file says of approvals: each by what it says, and every tie of one to something. @param {Record<string, [string, string]>} got
     * @returns {{approvals: Set<string>, ties: {approval: string, keys: string[], at: string}[]}} keys: the ways the tie is known by; at: the thing by GlobalId, or number and class
     */
    function facts(got) {
      const known = /** @type {Map<string, string>} */ (new Map());
      /** @param {string} id @param {number} [deep] @returns {string} */
      function told(id, deep = 0) {
        const x = got[id]; if (!x) return '?';
        if (known.has(id)) return /** @type {string} */ (known.get(id));
        if (/ADDRESS$|^IFCOWNERHISTORY$/.test(x[0])) return ''; const guid = /^\s*'([^']{22})'/.exec(x[1]); if (guid && x[0] !== APPROVAL) return x[0] + guid[1];
        if (deep > 5) return x[0];
        const out = x[0] + '(' + x[1].replace(/'(?:[^']|'')*'|#\d+|\s+/g, (m) => (m[0] === "'" ? JSON.stringify(said(m)) : m[0] === '#' ? told(m.slice(1), deep + 1) : '')) + ')';
        known.set(id, out); return out;
      }
      const refsOf = (/** @type {string} */ s) => (s.replace(/'(?:[^']|'')*'/g, '').match(/#\d+/g) || []).map((r) => r.slice(1));
      const approvals = /** @type {Set<string>} */ (new Set()); const ties = /** @type {any[]} */ ([]);
      for (const [id, [cls, args]] of Object.entries(got)) {
        if (cls === APPROVAL) { approvals.add(told(id)); continue; }
        if (!/^IFC\w*APPROVAL/.test(cls)) continue;
        const all = split(args); if (cls.startsWith('IFCREL')) all.splice(0, 2); // its own GlobalId and who made it
        const words = all.map((a) => (refsOf(a).length ? '' : a.replace(/'(?:[^']|'')*'/g, (m) => JSON.stringify(said(m))))).join('|');
        const members = all.flatMap((a, i) => refsOf(a).map((ref) => ({ i, ref, x: got[ref] })));
        for (const a of members) {
          if (!a.x || a.x[0] !== APPROVAL) continue;
          const others = members.filter((m) => m !== a && !(m.i === a.i && m.x && m.x[0] === APPROVAL)); const head = `${cls}|${words}|${a.i}:${told(a.ref)}|`;
          for (const m of others) {
            const guid = m.x && /^\s*'([^']{22})'/.exec(m.x[1]); const at = guid ? guid[1] : `#${m.ref}:${m.x ? m.x[0] : ''}`;
            ties.push({ approval: told(a.ref), at, keys: (guid ? [guid[1]] : [at, told(m.ref)]).map((k) => `${head}${m.i}:${k}`) });
          }
        }
      }
      return { approvals, ties };
    }
    /** @param {Uint8Array} bytes @returns {Promise<{approvals: Set<string>, ties: any[]}>} */
    const read = async (bytes) => facts(await onParts(bytes, dataspatiumApprovalParts));
    /** A function that stands alone, on a file's parts: here for a small file, in a worker for a large one. @param {Uint8Array} bytes @param {Function} fn @param {any[]} [more] */
    const onParts = (bytes, fn, more = []) => (bytes.length <= scan.HERE ? Promise.resolve(fn([new TextDecoder('latin1').decode(bytes)], ...more)) : scan.inWorker(bytes, `(parts) => (${fn})(parts, ...${JSON.stringify(more)})`));

    /**
     * Whether an AI may have made a file out of others. @param {Uint8Array|null} was the model as it was, or null when it is made anew @param {Uint8Array} now
     * @param {() => Promise<Uint8Array[]>} [sources] the models it may have come from, read only when it holds an approval
     * @returns {Promise<boolean>}
     */
    async function kept(was, now, sources) {
      let next; try { next = await read(now); } catch (err) { D.log('approval-guard', err); return false; }
      const before = was ? await read(was) : null;
      if (!next.approvals.size && !next.ties.length && !(before && (before.approvals.size || before.ties.length))) return true;
      const from = before ? [before] : []; if (sources) for (const b of await sources()) from.push(await read(b));
      const approvals = new Set(from.flatMap((f) => [...f.approvals])); const ties = new Set(from.flatMap((f) => f.ties.flatMap((t) => t.keys)));
      if ([...next.approvals].some((a) => !approvals.has(a)) || next.ties.some((t) => !t.keys.some((k) => ties.has(k)))) return false;
      if (!before) return true;
      // Gone, while what it was about still stands: taken away. With the thing itself it goes as it should.
      const has = new Set(next.ties.flatMap((t) => t.keys)); const gone = before.ties.filter((t) => !t.keys.some((k) => has.has(k)));
      if (gone.length && (await onParts(now, dataspatiumStillThere, [[...new Set(gone.map((t) => t.at))]])).length) return false;
      return [...before.approvals].every((a) => next.approvals.has(a) || gone.some((t) => t.approval === a));
    }
    /** Refuses a new version of a model that an AI made. @param {Uint8Array} was @param {Uint8Array} now @returns {Promise<void>} */
    async function version(was, now) { if (!(await kept(was, now))) throw refused(); }
    /** Refuses a model that an AI's code made. @param {Uint8Array} bytes @param {(string|null|undefined)[]} ids the datasets the code was given @returns {Promise<void>} */
    async function made(bytes, ids) {
      const sources = async () => {
        const out = []; for (const id of new Set(ids)) { const meta = id ? await D.require('data/datasets').get(id) : null; const file = meta && model.isModel(meta) && !model.isDxf(meta) ? await model.original(String(id)) : null; if (file) out.push(file.bytes); }
        return out;
      };
      if (!(await kept(null, bytes, sources))) throw refused();
    }
    /**
     * A dataset that an AI's code left as a file of its own, with a model's file in it: one that may not be is taken away again.
     * @param {any} meta @param {(string|null|undefined)[]} ids as for `made` @returns {Promise<boolean>} whether it stays
     */
    async function stays(meta, ids) {
      const file = await model.original(meta.id); if (!file || !/^\s*ISO-10303-21/.test(new TextDecoder('latin1').decode(file.bytes.slice(0, 64)))) return true;
      try { await made(file.bytes, ids); return true; } catch (_err) { await D.require('data/datasets').remove(meta.id); return false; }
    }
    return { kept, version, made, stays, facts, read };
  });
})();
