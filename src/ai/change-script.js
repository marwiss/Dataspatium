// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A script of the AI's that fills the change set (P-247): forty flats alike are a loop instead of hundreds of calls. The script is
 * Python and gets two things, `elements`, a copy of the model's list of elements, and `step(tool, field=value, …)`, which writes down
 * a step of one of the write tools and gives a name for what the step makes. It changes nothing: the steps come back as data, each is
 * tried as a call of the AI's own (ai/step-writer) and all of them or none go into the change set, which the person previews and
 * approves as always.
 *
 * The code is shown to the person and runs only on their yes, each time. It runs in a Python of its own (engines/python with
 * `closed`), started for the script and stopped after it: a worker without any internet, without the app's storage, and without what
 * the person has in the app's Python. It is never run by the page. The tool is offered only when Python is fetched already, so a
 * script downloads nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/change-script', ['ai/write-tools', 'ai/step-writer', 'ai/many-steps'], (writeTools, stepWriter, many) => {
    const NAME = 'run_script';
    /** The most a script may hold and give. */
    const MAX_CODE = 20000; const MAX_STEPS = 5000; const MAX_TEXT = 5e6; const MAX_ELEMENTS = 20000; const MAX_PRINT = 2000; const MAX_DEPTH = 24;
    /** How long a script may run, in milliseconds, its Python's start not counted. */
    const TIMEOUT = 30000;
    const MAX_RUNS = 5;
    const TOOL = {
      name: NAME,
      description: 'Run a Python script that makes steps in the change set, for work that repeats by a rule (forty flats alike, a stair per storey) and would take many calls. The person sees the code and must approve it each time, so keep it short and say its purpose in their language. The script has elements, a list of {id, guid, ifc_class, name, storey} of the model, and step(tool, field=value, …), which writes down one call of a write tool with the tool\'s own fields and returns a name for what it makes, to give to later steps (name + ".2" for the second of a step that makes several). Give many elements of one kind as plain steps in a row: the app lays them together. The standard library is there, no other packages, no internet and no files. print() comes back to you. All steps are checked as your own calls are, and all or none go into the change set.',
      parameters: { type: 'object', properties: { purpose: { type: 'string', description: 'what the script does, one sentence in the person\'s language' }, code: { type: 'string', description: 'the Python code' } }, required: ['purpose', 'code'], additionalProperties: false },
    };
    const GUIDE = 'For work that repeats by a rule over many storeys or rooms, run_script makes the steps with a short Python loop, which the person reads and approves; for a few elements call the write tools.';
    /** What the script starts from. `_steps` is only the script's own note: what comes out of it is tried as any call. */
    const PRELUDE = [
      'import json as _json',
      'with open("/elements.json", encoding="utf-8") as _f: elements = _json.load(_f)',
      '_steps = []',
      'def step(tool, /, **fields):',
      `    if len(_steps) >= ${MAX_STEPS}: raise RuntimeError("a script makes at most ${MAX_STEPS} steps")`,
      '    _steps.append(_json.dumps([str(tool), fields], allow_nan=False))',
      '    return "@step-%d" % len(_steps)',
    ].join('\n');
    const REF = /^@step-([1-9]\d{0,5})(?:\.([1-9]\d{0,4}))?$/;

    /** Control characters, marks that are invisible or turn the text, and spaces that are no plain space. */
    const HIDDEN = /[^\P{C}\n\t]|[^\P{Z} ]|\p{Default_Ignorable_Code_Point}|\u2800/u;
    /** The longest line and the longest gap of a script, which are to be seen without looking for them. */
    const MAX_LINE = 200; const GAP = /\S[ \t]{40}|^[ \t]{80}|(?:\n[ \t]*){9}/m;
    /**
     * Why a person could read the code otherwise than it runs, or null. Python takes a letter that only looks like another (Cyrillic а,
     * mathematical 𝐚) for a name of its own or for the plain letter, so letters are those of
     * Latin-1 and Latin Extended-A as they are typed, without ı and ĸ; other scripts' digits and joining marks are names' letters too.
     * @param {string} code @returns {string|null}
     */
    function unreadable(code) {
      if (HIDDEN.test(code)) return 'the code has invisible or control characters, which the person cannot read; write them as escapes';
      const text = code.normalize('NFC');
      if (/\p{M}/u.test(text)) return 'the code has loose accents; write them as escapes';
      const odd = (text.match(/[^\x00-\x7f\u00b7]/gu) || []).find((c) => /\p{ID_Continue}/u.test(c) && (c > '\u017f' || c === '\u0131' || c === '\u0138' || c.normalize('NFKC') !== c));
      if (odd) return `the code has the letter U+${/** @type {number} */ (odd.codePointAt(0)).toString(16).toUpperCase().padStart(4, '0')}, which can be taken for another; write it as an escape`;
      if (text.split('\n').some((line) => line.length > MAX_LINE)) return `a line of the code is at most ${MAX_LINE} characters`;
      if (GAP.test(text)) return 'the code has long gaps, after which something could be missed; take them out';
      return null;
    }

    /** Whether a script can run here without fetching anything. */
    async function offered() {
      try { return await D.require('engines/python/catalog').cachedRuntime(); } catch (_err) { return false; }
    }
    /** The model's elements as the script gets them, a copy. @param {string} datasetId @returns {Promise<any[]>} */
    async function elementsOf(datasetId) {
      const { engine } = await D.require('data/datasets').ensureOpen(datasetId);
      const got = await engine.exec(`select id, guid, typ, namn, vaning from data where kategori = 'byggdel' order by vaning, typ, namn limit ${MAX_ELEMENTS}`);
      return (got && got[0] ? got[0].values : []).map(([id, guid, cls, name, storey]) => ({ id, guid, ifc_class: cls, name, storey }));
    }

    /**
     * The code run in a Python of its own: the steps it wrote down, and what it printed.
     * @param {string} code @param {any[]} elements @param {{signal?: AbortSignal, timeoutMs?: number, engine?: any}} [o]
     * @returns {Promise<{steps?: any[], error?: string, printed: string}>}
     */
    async function execute(code, elements, o = {}) {
      const engine = o.engine || new (D.require('engines/python').PythonEngine)({ closed: true });
      let printed = ''; let timer = null; let late = false;
      const hear = (text) => { if (printed.length < MAX_PRINT) printed = (printed + text).slice(0, MAX_PRINT); };
      engine.on('stdout', hear); engine.on('stderr', hear);
      // The stop answers by itself: a run whose answer is lost would otherwise be waited for without end.
      /** @type {(err: Error) => void} */ let give = () => {};
      const stopped = new Promise((_resolve, reject) => { give = reject; }); stopped.catch(() => {});
      const held = (/** @type {Promise<any>} */ p) => Promise.race([p, stopped]);
      const stop = () => { give(new Error('stopped')); engine.close(); };
      if (o.signal) o.signal.addEventListener('abort', stop, { once: true });
      try {
        await held(engine.start({ ask: false }));
        if (o.signal && o.signal.aborted) return { error: 'the person stopped it', printed };
        await held(engine.writeFile('/elements.json', new TextEncoder().encode(JSON.stringify(elements))));
        const ready = await held(engine.run(PRELUDE));
        if (!ready.ok) return { error: String(ready.error), printed };
        timer = setTimeout(() => { late = true; stop(); }, o.timeoutMs || TIMEOUT);
        const ran = await held(engine.run(code));
        if (!ran.ok) return { error: String(ran.error).slice(-MAX_PRINT), printed };
        const text = (await held(engine.request({ type: 'eval', code: '"[" + ",".join(_steps) + "]"' }))).value;
        if (typeof text !== 'string' || text.length > MAX_TEXT) return { error: 'the steps are too much to take in', printed };
        return { steps: JSON.parse(text), printed };
      } catch (err) {
        return { error: late ? `the script was stopped after ${Math.round((o.timeoutMs || TIMEOUT) / 1000)} seconds` : o.signal && o.signal.aborted ? 'the person stopped it' : String((err && err.message) || err).slice(0, MAX_PRINT), printed };
      } finally {
        clearTimeout(timer);
        if (o.signal) o.signal.removeEventListener('abort', stop);
        await engine.close();
      }
    }

    /**
     * The script's steps into the change set, all or none, each as a call of the AI's own.
     * @param {any} cs @param {any} steps what came out of the script, not to be trusted
     * @returns {Promise<{error?: string, ok?: boolean, script_steps?: number, steps?: number, refs?: string, notes?: string[]}>}
     */
    async function apply(cs, steps) {
      if (!Array.isArray(steps) || steps.length > MAX_STEPS) return { error: `a script gives a list of at most ${MAX_STEPS} steps` };
      if (!steps.length) return { error: 'the script made no steps: call step(tool, field=value, …)' };
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        if (!Array.isArray(s) || s.length !== 2 || typeof s[0] !== 'string' || !s[1] || typeof s[1] !== 'object' || Array.isArray(s[1])) return { error: `step ${i + 1} is no step` };
        if (!writeTools.has(s[0]) || s[0] === 'manage_changeset') return { error: `step ${i + 1}: no such write tool` };
      }
      const held = cs.ops; const was = held.slice(); const refsWere = cs.refs; const trial = Object.assign({}, cs, { ops: was.slice() });
      /** The refs of what each step made. */
      const made = []; const notes = new Set(); let breath = performance.now();
      // A step's name for an earlier one's element, as the change set's ref.
      const named = (v, i, depth = 0) => {
        if (depth > MAX_DEPTH) throw new Error(`step ${i + 1} has fields in fields too deep`);
        if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`step ${i + 1} has a number that is too large`);
        if (Array.isArray(v)) return v.map((x) => named(x, i, depth + 1));
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => {
          // A field of this name would be hidden from the checks once the object is copied by assignment.
          if (k === '__proto__') throw new Error(`step ${i + 1} has no such field: __proto__`);
          return [k, named(x, i, depth + 1)];
        }));
        const m = typeof v === 'string' ? REF.exec(v) : null;
        if (!m) return v;
        const refs = made[Number(m[1]) - 1]; const ref = refs && refs[Number(m[2] || 1) - 1];
        if (!ref) throw new Error(`step ${i + 1} names what step ${m[1]} makes, which is ${refs ? 'nothing of that number' : 'not made before it'}`);
        return ref;
      };
      for (let i = 0; i < steps.length;) {
        const tool = steps[i][0]; let end = i + 1;
        // A run of one kind is laid together, each item one ref, so that an item may name one before it.
        const repeated = many.REPEATED.includes(tool);
        if (repeated) while (end < steps.length && steps[end][0] === tool) end++;
        // Many steps of their own are taken a part at a time, so that the page goes on answering.
        if (performance.now() - breath > 30) { await new Promise((resolve) => setTimeout(resolve, 0)); breath = performance.now(); }
        const from = trial.refs; const calls = [];
        try {
          for (let k = i; k < end; k++) { calls.push({ tool, args: named(steps[k][1], k) }); if (repeated) made[k] = many.gives(tool) ? [`new-${from + 1 + k - i}`] : []; }
        } catch (err) { return { error: String(/** @type {any} */ (err).message) }; }
        let at = i; const refs = [];
        for (const c of repeated ? many.gather(calls) : calls) {
          const n = c.tool === many.TOOL && repeated ? c.args.items.length : 1;
          const out = await stepWriter.call(trial, c.tool, c.args);
          if (!out || out.error) return { error: `${n > 1 ? `steps ${at + 1} to ${at + n}` : `step ${at + 1}`} (${tool}): ${(out && out.error) || 'refused'}` };
          refs.push(...(out.refs || (out.ref ? [out.ref] : [])));
          if (out.note && notes.size < 5) notes.add(String(out.note));
          at += n;
        }
        if (!repeated) made[i] = refs;
        else if (refs.join() !== made.slice(i, end).flat().join()) return { error: `the steps ${i + 1} to ${end} could not be laid together` };
        i = end;
      }
      // The person may have worked in the change set meanwhile: then the script is run again on what it is now.
      if (cs.ops !== held || cs.refs !== refsWere || held.length !== was.length || held.some((op, k) => op !== was[k])) return { error: 'the change set was changed while the script ran; run it again' };
      const first = cs.refs + 1; cs.ops = trial.ops; cs.refs = trial.refs;
      return Object.assign({ ok: true, script_steps: steps.length, steps: cs.ops.length }, cs.refs >= first ? { refs: cs.refs > first ? `new-${first} to new-${cs.refs}, in the order of the steps` : `new-${first}` } : {}, notes.size ? { notes: Array.from(notes) } : {});
    }

    /**
     * The AI's call: the person reads the code and says yes, it runs, and its steps go into the change set.
     * @param {{datasetId: string, changeset: any, approve: (script: {purpose: string, code: string, signal?: AbortSignal}) => Promise<boolean>, signal?: AbortSignal, run?: typeof execute}} input
     * @param {any} args @param {{pause: () => void, resume: () => void}} [clock] stands still while the person reads
     */
    async function call(input, args, clock) {
      const purpose = String((args && args.purpose) || '').trim().slice(0, 500); const code = args && typeof args.code === 'string' ? args.code.replace(/\r\n?/g, '\n') : '';
      if (!purpose || !code.trim()) return { error: 'give purpose and code' };
      if (code.length > MAX_CODE) return { error: `the code is at most ${MAX_CODE} characters` };
      const why = unreadable(code) || (HIDDEN.test(purpose) ? 'the purpose has invisible or control characters' : null);
      if (why) return { error: why };
      let yes = false;
      if (clock) clock.pause();
      try { yes = (await input.approve({ purpose, code, signal: input.signal })) === true; } finally { if (clock) clock.resume(); }
      if (!yes || (input.signal && input.signal.aborted)) return { error: 'the person did not let the script run; use the write tools, or ask what they want' };
      const got = await (input.run || execute)(code, await elementsOf(input.datasetId), { signal: input.signal });
      const said = got.printed ? { printed: got.printed } : {};
      if (got.error || !got.steps) return Object.assign({ error: got.error || 'the script gave nothing' }, said);
      return Object.assign(await apply(input.changeset, got.steps), said);
    }
    return { NAME, TOOL, GUIDE, PRELUDE, unreadable, MAX_RUNS, MAX_STEPS, offered, execute, apply, call };
  });
})();
