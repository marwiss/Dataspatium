// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's approvals before and after what an AI did to it (P-2900). The words and the steps of an AI are tried before they run
 * (ai/person-only, data/approval-words); code can still write in the model's file itself. So the file that comes out is compared with
 * the one that went in, wherever an AI's change becomes a model: the new version of a dataset (data/model replaceOriginal) and a model
 * that code left behind (the bridges to Python and R). An approval, or a tie of one to a thing, a person or another approval, that was
 * not there is refused, and so is one that is gone while what it approved still stands. What is compared is what they say, since the
 * numbers in a file may change: an approval by its attributes and those who asked and answered, a thing by its GlobalId, and a thing
 * without one by its number and class, or by what it holds. Whether an approved thing was itself changed is not looked at. A change set
 * may hold steps of the person's own beside the AI's: what those approve is theirs, and all else is compared as before (P-2920).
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
     * The person's own steps among an AI's (set_approval, or an approval's attributes set by hand), as the guard reads them.
     * @typedef {{key: string, status: string|null, remove: boolean, ids: Set<string>, anew: boolean, party: boolean, tie: boolean}} Own
     * @param {any[]} steps @returns {{steps: Own[], entities: Set<string>}} entities: those whose attributes the person set, by number or GlobalId
     */
    function ownOf(steps) {
      const out = /** @type {Own[]} */ ([]); const entities = /** @type {Set<string>} */ (new Set()); const text = (/** @type {any} */ v) => String(v === null || v === undefined ? '' : v).trim();
      for (const op of steps) {
        if (op.tool === 'set_entity_attributes') { entities.add(text(op.id).replace(/^#/, '')); continue; }
        if (!text(op.identifier) && !text(op.name)) continue;
        const list = (Array.isArray(op.ids) ? op.ids : []).map((/** @type {any} */ x) => (x && typeof x === 'object' ? 'new' : text(x).replace(/^#/, ''))); const known = list.filter((/** @type {string} */ x) => /^\d+$/.test(x) || x.length === 22);
        out.push({ key: text(op.identifier) ? 'id:' + text(op.identifier) : 'name:' + text(op.name), status: text(op.status) || null, remove: !!op.remove, ids: new Set(known), anew: known.length < list.length,
          party: ['requested_by', 'given_by', 'requested_by_person', 'given_by_person'].some((k) => op[k] !== null && op[k] !== undefined), tie: op.objective !== null && op.objective !== undefined });
      }
      return { steps: out, entities };
    }
    /**
     * What a file says of approvals: each by what it says, and every tie of one to something. @param {Record<string, [string, string]>} got
     * @param {{steps: Own[], entities: Set<string>}} [own] the person's own steps: an approval of theirs is known by its name alone
     * @returns {{approvals: Set<string>, status: Map<string, string>, ties: {approval: string, keys: string[], at: string, ref: string, cls: string, mine: boolean}[]}} keys: the ways the tie is known by; at: the
     *   thing by GlobalId, or number and class; ref: its number; mine: a tie whose attributes the person set; status: what the person's approvals say
     */
    function facts(got, own = { steps: [], entities: new Set() }) {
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
      const status = /** @type {Map<string, string>} */ (new Map());
      /** An approval as it is compared: by all it says, or by its name when a step of the person's own is about it. @param {string} id */
      function label(id) {
        if (own.entities.has(id)) return 'own:#' + id; if (!own.steps.length) return told(id);
        const a = split(got[id][1]).map((x) => { const v = x.trim(); return v[0] === "'" ? said(v).trim() : ''; }); const old = a.length < 8; // IFC2X3 has them in another order
        const names = ['id:' + a[old ? 6 : 0], 'name:' + a[old ? 5 : 1]]; const step = own.steps.find((x) => names.includes(x.key)); if (!step) return told(id);
        status.set('own:' + step.key, a[old ? 2 : 4]); return 'own:' + step.key;
      }
      const refsOf = (/** @type {string} */ s) => (s.replace(/'(?:[^']|'')*'/g, '').match(/#\d+/g) || []).map((r) => r.slice(1));
      const approvals = /** @type {Set<string>} */ (new Set()); const ties = /** @type {any[]} */ ([]);
      for (const [id, [cls, args]] of Object.entries(got)) {
        if (cls === APPROVAL) { approvals.add(label(id)); continue; }
        if (!/^IFC\w*APPROVAL/.test(cls)) continue;
        const guidOf = /^\s*'([^']{22})'/.exec(args); const mine = own.entities.has(id) || !!(guidOf && own.entities.has(guidOf[1]));
        const all = split(args); if (cls.startsWith('IFCREL')) all.splice(0, 2); // its own GlobalId and who made it
        const words = all.map((a) => (refsOf(a).length ? '' : a.replace(/'(?:[^']|'')*'/g, (m) => JSON.stringify(said(m))))).join('|');
        const members = all.flatMap((a, i) => refsOf(a).map((ref) => ({ i, ref, x: got[ref] })));
        for (const a of members) {
          if (!a.x || a.x[0] !== APPROVAL) continue;
          const others = members.filter((m) => m !== a && !(m.i === a.i && m.x && m.x[0] === APPROVAL)); const head = `${cls}|${words}|${a.i}:${label(a.ref)}|`;
          for (const m of others) {
            const guid = m.x && /^\s*'([^']{22})'/.exec(m.x[1]); const at = guid ? guid[1] : `#${m.ref}:${m.x ? m.x[0] : ''}`;
            ties.push({ approval: label(a.ref), at, ref: m.ref, cls: m.x ? m.x[0] : '', mine, keys: (guid ? [guid[1]] : [at, told(m.ref)]).map((k) => `${head}${m.i}:${k}`) });
          }
        }
      }
      return { approvals, status, ties };
    }
    /** @param {Uint8Array} bytes @param {{steps: Own[], entities: Set<string>}} [own] @returns {Promise<ReturnType<typeof facts>>} */
    const read = async (bytes, own) => facts(await onParts(bytes, dataspatiumApprovalParts), own);
    /** A function that stands alone, on a file's parts: here for a small file, in a worker for a large one. @param {Uint8Array} bytes @param {Function} fn @param {any[]} [more] */
    const onParts = (bytes, fn, more = []) => (bytes.length <= scan.HERE ? Promise.resolve(fn([new TextDecoder('latin1').decode(bytes)], ...more)) : scan.inWorker(bytes, `(parts) => (${fn})(parts, ...${JSON.stringify(more)})`));

    /**
     * Whether an AI may have made a file out of others. @param {Uint8Array|null} was the model as it was, or null when it is made anew @param {Uint8Array} now
     * @param {() => Promise<Uint8Array[]>} [sources] the models it may have come from, read only when it holds an approval
     * @param {any[]} [steps] the person's own steps in the change @returns {Promise<boolean>}
     */
    async function kept(was, now, sources, steps = []) {
      const own = ownOf(steps); let next; try { next = await read(now, own); } catch (err) { D.log('approval-guard', err); return false; }
      const before = was ? await read(was, own) : null;
      if (!next.approvals.size && !next.ties.length && !(before && (before.approvals.size || before.ties.length))) return true;
      const from = before ? [before] : []; if (sources) for (const b of await sources()) from.push(await read(b));
      const approvals = new Set(from.flatMap((f) => [...f.approvals])); const ties = new Set(from.flatMap((f) => f.ties.flatMap((t) => t.keys)));
      const byPerson = (/** @type {string} */ label) => own.steps.filter((x) => 'own:' + x.key === label);
      /** Whether a step of the person's own reaches this tie: a thing it names, one made in the same change, or who asked, answered or is to be answered. */
      const reached = (/** @type {any} */ t, /** @type {boolean} */ gone) => t.mine || t.approval.startsWith('own:#') || byPerson(t.approval).some((x) => (!gone || x.remove ? x.ids.has(t.at) || x.ids.has(t.ref) : false)
        || (gone && x.remove && t.at[0] === '#') || (x.party && /^IFC(PERSON|ORGANIZATION|PERSONANDORGANIZATION|ACTORROLE)$/.test(t.cls)) || (x.tie && /^IFC(OBJECTIVE|METRIC)$/.test(t.cls)));
      if ([...next.approvals].some((a) => !approvals.has(a) && !byPerson(a).some((x) => !x.remove))) return false;
      // What the person's approval says now is what they wrote, or what it said before.
      for (const [a, now_] of next.status) { const told = byPerson(a).filter((x) => x.status && !x.remove); if (told.length ? !told.some((x) => x.status === now_) : now_ !== ((before && before.status.get(a)) || '')) return false; }
      const more = next.ties.filter((t) => !t.keys.some((k) => ties.has(k)) && !reached(t, false)); if (more.some((t) => !byPerson(t.approval).some((x) => x.anew))) return false;
      if (more.length && was && (await onParts(was, dataspatiumStillThere, [[...new Set(more.map((t) => t.at))]])).length) return false;
      if (!before) return true;
      // Gone, while what it was about still stands: taken away. With the thing itself it goes as it should.
      const has = new Set(next.ties.flatMap((t) => t.keys)); const gone = before.ties.filter((t) => !t.keys.some((k) => has.has(k)) && !reached(t, true));
      if (gone.length && (await onParts(now, dataspatiumStillThere, [[...new Set(gone.map((t) => t.at))]])).length) return false;
      return [...before.approvals].every((a) => next.approvals.has(a) || a.startsWith('own:#') || byPerson(a).some((x) => x.remove) || gone.some((t) => t.approval === a));
    }
    /** Refuses a new version of a model that an AI made. @param {Uint8Array} was @param {Uint8Array} now @param {any[]} [steps] the person's own steps in it @returns {Promise<void>} */
    async function version(was, now, steps) { if (!(await kept(was, now, undefined, steps))) throw refused(); }
    /** Refuses a model that an AI's code made. @param {Uint8Array} bytes @param {(string|null|undefined)[]} ids the datasets the code was given @returns {Promise<void>} */
    async function made(bytes, ids) {
      const sources = async () => {
        const out = []; for (const id of new Set(ids)) { const meta = id ? await D.require('data/datasets').get(id) : null; const file = meta && model.isModel(meta) && !model.isDxf(meta) ? await model.original(String(id)) : null; if (file) out.push(file.bytes); }
        return out;
      };
      if (!(await kept(null, bytes, sources))) throw refused();
    }
    /**
     * A dataset that an AI's code left as a file of its own, with a model's file or a delivery plan in it: one that may not be is taken away again.
     * @param {any} meta @param {(string|null|undefined)[]} ids as for `made` @returns {Promise<boolean>} whether it stays
     */
    async function stays(meta, ids) {
      // A delivery plan says in its table what is approved.
      if (meta.kind !== 'model' && await D.ensure(['recipes'], () => D.require('data/delivery-marks').approvals(meta.id))) { await D.require('data/datasets').remove(meta.id); return false; }
      const file = await model.original(meta.id); if (!file || !/^\s*ISO-10303-21/.test(new TextDecoder('latin1').decode(file.bytes.slice(0, 64)))) return true;
      try { await made(file.bytes, ids); return true; } catch (_err) { await D.require('data/datasets').remove(meta.id); return false; }
    }
    /** What the person and the AI read of what was not taken. @param {any} meta */
    const words = (meta) => D.t(meta.kind === 'model' ? 'python.model.person' : 'python.table.person', { name: meta.name });
    return { kept, version, made, stays, words, facts, read };
  });
})();
