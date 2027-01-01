// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's commands (data/commands) from the person's own Python and R: dm_run, dm_commands and dm_help (P-2764). The rules are those
 * of the bridge and the AI assistant, and nothing the code says can go round them:
 * - only a run that somebody started as code opens a session (the console, a notebook's cell, a saved script, run_python and run_r); a
 *   step of a recipe, a chart's code and the app's own jobs have none, so what they ask for is refused, whoever wrote them;
 * - a command that changes something is approved by the person in the app's own dialog, each one; after a no the run's further changing
 *   commands are refused unasked, and in a run that nobody watches (a flow at start) all of them are;
 * - code an AI started may no more than the AI itself (`ai`), so it never approves or signs in a model;
 * - after an AI's code the person's own runs in the same session may no more than an AI either, until the engine has started anew: the
 *   bridge remembers it (`aiRan`) and says so here (`after`), and nothing of it is told to the code. The run's entries tell the person;
 * - the name is looked up and the arguments are checked in data/commands; no text from the worker is ever run here;
 * - one command at a time, and with the end of the run what still waits is cancelled.
 * Python awaits the answer. R is stopped at the command and evaluates its expression again with the answer (r/dataspatium.R).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/code-commands', [], () => {
    /** At most this much text from the code in one question. */
    const MAX_ARGS = 8 * 1024 * 1024;
    const LANGUAGES = { python: 'Python', r: 'R' };
    const commandsOf = () => D.ensure(['flows'], () => D.require('data/commands'));
    /** @type {{approve?: (cmd: any, args: any, options: any) => Promise<boolean>, log?: (text: string, kind?: string) => void}|null} */
    let asker = null;
    /** The shell gives the approval dialog and the log. @param {any} fns */
    function setAsker(fns) { asker = fns || null; }

    /**
     * Arguments as the schema wants them: a list or an object where a command takes JSON as text (params, steps, arguments) becomes that
     * text, and one value where it takes a list becomes a list of it, since R does not tell the two apart.
     * @param {any} schema @param {any} args
     */
    function fitted(schema, args) {
      const out = Object.assign({}, args);
      for (const [name, value] of Object.entries(out)) {
        const type = ((schema && schema.properties && schema.properties[name]) || {}).type; if (!type || value === null || value === undefined) continue;
        const kinds = [].concat(type);
        if (typeof value === 'object') { if (kinds.every((x) => x === 'string' || x === 'null')) out[name] = JSON.stringify(value); }
        else if (kinds.every((x) => x === 'array' || x === 'null')) out[name] = [value];
      }
      return out;
    }
    /** The commands for dm_commands(): name, whether it changes something, and what it does in the app's language. */
    const listed = (commands) => commands.list().map((c) => ({ name: c.name, writes: c.writes, what: (c.summary && D.require('ui/i18n').inWords(c.summary)) || c.description }));
    /**
     * What dm_help(name) prints: the command's part of the help page Kommandon, which is written from the register, with the example of
     * the language that asks; an operation by its address, from describe_operation; without a name, what there is.
     * @param {any} commands @param {string|null} name @param {string} language python or r @returns {Promise<string>}
     */
    async function help(commands, name, language) {
      if (!name) return listed(commands).map((c) => `${c.name}${c.writes ? ' *' : ''}\n    ${c.what}`).concat(D.t('code.help.more')).join('\n');
      const cmd = commands.get(name); const at = /^(table|model|check|analysis)\./.test(name);
      if (at) {
        const told = await commands.run('describe_operation', { operation: name });
        if (!told.ok) throw new Error(told.error);
        const o = told.result; const given = Object.entries((o.parameters && o.parameters.properties) || {});
        const must = (o.parameters && o.parameters.required) || [];
        return [name, o.title || '', o.help && o.help !== o.title ? o.help : '', '- dataset', ...given.map(([k, v]) => `- ${k} (${[].concat(v.type || 'any').join('|')}${must.includes(k) ? '' : ', ' + D.t('code.help.may')})${v.description ? ': ' + v.description : ''}`), o.parts ? D.t('code.help.parts', { list: o.parts.join(', ') }) : ''].filter(Boolean).join('\n');
      }
      if (!cmd) throw new Error(D.t('commands.err.unknown', { name }));
      const lang = D.require('ui/i18n').language() === 'sv' ? 'sv' : 'en';
      const page = await D.assets.loadText(`docs/${lang}/kommandon.md`);
      const from = page.indexOf(`\n### ${cmd.name}\n`); if (from < 0) return `${cmd.name}\n\n${cmd.description}`;
      const rest = page.slice(from + 1); const end = rest.slice(4).search(/^#{2,3} /m);
      const part = (end < 0 ? rest : rest.slice(0, end + 4)).replace(/^### /, '');
      // The page is in Swedish and English: another language has at least what the command does. Of the examples only the one of the language that asks.
      return part.replace(cmd.summary ? cmd.summary[lang] : '\u0000', () => D.require('ui/i18n').inWords(cmd.summary)).replace(/^```(\w+)\n([\s\S]*?)^```\n/gm, (_m, kind, code) => (kind === language ? code : '')).replace(/`([^`\n]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
    }
    const failed = (error, refused) => Object.assign({ ok: false, error: String(error) }, refused ? { refused: true } : {});

    /**
     * The way to the commands for one run of code. `ask` never throws; `around` is told of each command, so that the engine can hand over
     * what the code has written before it and take in what it changed after it.
     * @param {{unattended?: boolean, ai?: boolean, who?: string, after?: () => boolean, language?: string, around?: (run: () => Promise<any>, writes: boolean) => Promise<any>}} [options] after: whether an AI's code has run in the engine since it started, asked for each command
     * @returns {{ask: (name: string, text: string) => Promise<any>, end: () => Promise<void>, told: () => any[]}} end cancels what waits and is done when nothing of it goes on; told: the entry for the person when something was held back because of `after`
     */
    function session(options = {}) {
      const controller = new AbortController(); const signal = controller.signal;
      let line = Promise.resolve(); let refused = false; let held = false; const language = LANGUAGES[String(options.language)];
      const stopped = new Promise((resolve) => { signal.addEventListener('abort', () => resolve(failed(D.t('commands.err.cancelled'))), { once: true }); });
      const around = options.around || ((run) => run());
      async function answer(name, text) {
        if (signal.aborted) return failed(D.t('commands.err.cancelled'));
        if (String(text || '').length > MAX_ARGS) return failed(D.t('commands.err.json'));
        let args; try { args = JSON.parse(text || '{}'); } catch (_e) { return failed(D.t('commands.err.json')); }
        if (!args || typeof args !== 'object' || Array.isArray(args)) return failed(D.t('commands.err.json'));
        const after = !options.ai && !!options.after && options.after(); const ai = !!options.ai || after;
        const commands = await commandsOf();
        if (name === '?commands') return { ok: true, result: listed(commands) };
        if (name === '?help') return { ok: true, result: await help(commands, args.name ? String(args.name) : null, String(options.language)) };
        const cmd = commands.get(name);
        // An operation by its address has its own arguments, which its description tells.
        const told = cmd && /^(table|model|check|analysis)\./.test(name) ? await commands.run('describe_operation', { operation: name }) : null;
        if (cmd) args = fitted(told ? told.ok && told.result.parameters : cmd.parameters, args);
        const approve = options.unattended || !asker || !asker.approve ? undefined : async (c, a) => {
          if (refused || signal.aborted) return false;
          const yes = (await /** @type {any} */ (asker).approve(c, a, { source: 'code', language, after, signal })) === true;
          if (!yes) refused = true;
          return yes && !signal.aborted;
        };
        const out = await around(() => commands.run(name, args, Object.assign({ approve, signal, unattended: !!options.unattended, ai }, options.ai ? { who: options.who } : { by: Object.assign({ way: 'code', name: language }, after ? { after } : {}) })), !!(cmd && cmd.writes));
        if (after && (out.person || out.held || out.error === D.t('commands.err.approval.file'))) held = true;
        if (asker && asker.log) asker.log(out.ok ? D.t('code.command.done', { name, language }) : D.t('code.command.failed', { name, language, error: String(out.error || '') }), out.ok ? 'info' : 'warn');
        return out;
      }
      return {
        ask(name, text) {
          const mine = line.then(() => answer(String(name || ''), text)).catch((err) => { D.log('code-commands', name, err); return failed((err && err.message) || err); });
          line = mine.then(() => {});
          // Code that is stopped does not stand waiting for a dialog.
          return Promise.race([mine, stopped]);
        },
        end() { controller.abort(); return line; },
        told: () => (held ? [restarts(options.language, 'code.session.person')] : []),
      };
    }
    /** An entry that says why an AI's code earlier in the session matters now, with the engine that is to start anew. @param {any} language @param {string} [key] */
    const restarts = (language, key = 'code.session.ai') => ({ kind: 'stderr', text: D.t(key, { language: LANGUAGES[String(language)] }) + '\n', restart: String(language) });
    /** Why a run failed, in the words of its error and, when it is so, of an AI's code before it. @param {any[]} entries @param {string} text */
    const why = (entries, text) => [text, ...entries.filter((e) => e.restart).map((e) => e.text.trim())].join('\n');
    return { setAsker, session, fitted, restarts, why };
  });
})();
