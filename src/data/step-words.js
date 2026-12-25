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
    const BY = { compare_saved_version: 'dataset', list_quantities: 'dataset', create_quantity_list: 'dataset', compute_climate: 'dataset', fetch_source: 'source', create_dataset: 'name', update_dataset: 'dataset', copy_dataset: 'dataset', delete_dataset: 'dataset', export_package: 'name', read_section: 'paragraph', search_bsdd: 'text', render_view: 'dataset', render_section: 'dataset', cde_query_graph: 'query', run_flow: 'flow', run_plan: 'name', create_chart: 'name', create_map: 'name', add_map_layer: 'chart', create_document: 'name', cde_create_topic: 'title', cde_add_comment: 'topic', cde_fetch_file: 'file', describe_operation: 'operation', propose_plan: 'name', run_script: 'script', run_list: 'list', render_chart: 'chart', render_dashboard: 'dashboard', generate_document: 'document' };
    const object = (v) => { if (v && typeof v === 'object') return v; try { const x = JSON.parse(String(v || '{}')); return x && typeof x === 'object' ? x : {}; } catch (_e) { return {}; } };
    const known = (key) => { const text = D.t(key); return text === key ? '' : text; };
    const shown = (v) => (Array.isArray(v) ? v.map(shown).join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? D.t(v ? 'common.yes' : 'common.no') : String(v));

    /** An old name or an address as the command it is, once the commands have loaded. @param {string} command @param {any} args @returns {{name: string, args: any}} */
    const today = (command, args) => (D.has('data/command-register') ? D.require('data/command-register').resolve(command, object(args)) : { name: command, args });

    /** The command in words. @param {string} command its name @param {any} args its arguments @returns {string} */
    function title(command, args) {
      const now = today(command, args); command = now.name; const a = object(now.args);
      if (command === 'apply_operation' && a.operation) {
        const op = String(a.operation);
        // A command to approve comes from data/commands, which has loaded data/recipes.
        try { const said = D.has('data/recipes') && D.require('data/recipes').describe(op, object(a.params)); if (said && said !== op) return said; } catch (_e) { /* arguments that are not the operation's: its name is said */ }
        return known('op.' + op) || op;
      }
      if (/^change_(model|plan|layer|drawing)$/.test(command)) { let n = 0; try { n = (Array.isArray(a.steps) ? a.steps : JSON.parse(String(a.steps))).length || 0; } catch (_e) { n = 0; } if (n) return D.t('commands.do.' + command, { n }); }
      if (command === 'run_check' || command === 'run_analysis') {
        // The names of the checks come with the commands (the group flows); before that the address is said.
        const ref = String(a.check || a.analysis || ''); return D.t('commands.do.' + command, { name: D.has('data/check-register') ? D.require('data/check-register').called(ref, command.slice(4)) : ref });
      }
      const text = D.t('commands.do.' + command, { name: BY[command] ? String(a[BY[command]] || '') : '' });
      return text === 'commands.do.' + command ? String(command) : text.replace(/\s+/g, ' ').trim();
    }
    /**
     * The parameters of an operation as [label, value], every one that was given, so that nothing is left out of what is approved;
     * null for a command that is no operation. @param {string} command @param {any} args @returns {string[][]|null}
     */
    function details(command, args) {
      const now = today(command, args); command = now.name; const a = object(now.args); if (command !== 'apply_operation' || !a.operation) return null;
      return Object.entries(object(a.params)).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([name, v]) => [known(`op.${a.operation}.${name}`) || known('op.param.' + name) || name, shown(v)]);
    }
    return { title, details };
  });
})();
