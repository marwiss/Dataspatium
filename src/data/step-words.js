// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a command does, in words (G642, G643): for the approval, the assistant's conversation and a flow's steps and log, which
 * otherwise show the command's own name (apply_operation) and its arguments as JSON. An operation of Bearbeta says itself what it
 * does (data/recipes `describe`); every other command has a sentence of its own. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/step-words', [], () => {
    /** The argument each command is named by, for its sentence. */
    const BY = { run_flow: 'flow', run_plan: 'name', create_chart: 'name', create_map: 'name', add_map_layer: 'chart', create_document: 'name', make_document: 'document', cde_create_topic: 'title', cde_comment: 'topic', cde_fetch_file: 'file', describe_operation: 'operation', propose_plan: 'name', run_script: 'script', list_to_dataset: 'list', render_chart: 'chart', dashboard_html: 'dashboard', generate_document: 'document' };
    const object = (v) => { if (v && typeof v === 'object') return v; try { const x = JSON.parse(String(v || '{}')); return x && typeof x === 'object' ? x : {}; } catch (_e) { return {}; } };
    const known = (key) => { const text = D.t(key); return text === key ? '' : text; };
    const shown = (v) => (Array.isArray(v) ? v.map(shown).join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? D.t(v ? 'common.yes' : 'common.no') : String(v));

    /** The command in words. @param {string} command its name @param {any} args its arguments @returns {string} */
    function title(command, args) {
      const a = object(args);
      if (command === 'apply_operation' && a.operation) {
        const op = String(a.operation);
        // A command to approve comes from data/commands, which has loaded data/recipes.
        try { const said = D.has('data/recipes') && D.require('data/recipes').describe(op, object(a.params)); if (said && said !== op) return said; } catch (_e) { /* arguments that are not the operation's: its name is said */ }
        return known('op.' + op) || op;
      }
      if (command === 'change_model') { let n = 0; try { n = JSON.parse(String(a.steps)).length || 0; } catch (_e) { n = 0; } if (n) return D.t('commands.do.change_model', { n }); }
      const text = D.t('commands.do.' + command, { name: BY[command] ? String(a[BY[command]] || '') : '' });
      return text === 'commands.do.' + command ? String(command) : text.replace(/\s+/g, ' ').trim();
    }
    /**
     * The parameters of an operation as [label, value], every one that was given, so that nothing is left out of what is approved;
     * null for a command that is no operation. @param {string} command @param {any} args @returns {string[][]|null}
     */
    function details(command, args) {
      const a = object(args); if (command !== 'apply_operation' || !a.operation) return null;
      return Object.entries(object(a.params)).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([name, v]) => [known(`op.${a.operation}.${name}`) || known('op.param.' + name) || name, shown(v)]);
    }
    return { title, details };
  });
})();
