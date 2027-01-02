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
    const BY = { find_place: 'text', list_deliveries: 'dataset', change_delivery: 'dataset', check_plan_merge: 'dataset', merge_plans: 'dataset', export_logbook: 'dataset', export_logbook_calendar: 'dataset', export_ventilation_basis: 'dataset', generate_plan_steps: 'dataset', generate_site_steps: 'dataset', list_climate_materials: 'dataset', list_costs: 'dataset', change_climate_data: 'dataset', change_climate_life_cycle: 'dataset', compare_model_groups: 'b', create_model_dashboard: 'dataset', create_height_profile: 'dataset', compare_inspections: 'dataset', create_inspection_comparison: 'dataset', list_linked_files: 'dataset', fetch_linked_files: 'dataset', list_design_questions: 'dataset', create_design_question: 'question', update_design_question: 'question', delete_design_question: 'question', create_coordination_model: 'dataset', update_coordination_model: 'coordination', apply_coordination_model: 'coordination', list_logbook_files: 'dataset', add_logbook_file: 'dataset', delete_logbook_file: 'dataset', list_control_points: 'dataset', add_control_point: 'title', change_control_point: 'point', delete_control_point: 'point', create_setting_out_points: 'dataset', compare_setting_out: 'dataset', list_schedule_rules: 'dataset', update_schedule_rules: 'dataset', change_map: 'chart', create_placed_scan: 'sheet', find_scan_areas: 'plan', read_provisions: 'source', render_sheet: 'sheet', render_map: 'dataset', render_page: 'dataset', read_picture_text: 'dataset', update_sheet: 'sheet', delete_sheet: 'sheet', add_underlay: 'drawing', compare_saved_version: 'dataset', compute_earthworks: 'dataset', create_earthworks_layer: 'dataset', create_layer_from_drawing: 'dataset', create_grouped_table: 'dataset', create_joined_table: 'left', find_similar_values: 'column', list_table_rules: 'dataset', add_table_rule: 'dataset', delete_table_rule: 'dataset', check_table_rules: 'dataset', create_failing_rows_table: 'dataset', create_issue: 'title', change_issue: 'issue', cde_read_topic: 'topic', cde_list_versions: 'file', list_versions: 'dataset', create_version: 'dataset', restore_version: 'dataset', list_quantities: 'dataset', create_quantity_list: 'dataset', compute_climate: 'dataset', compute_climate_life_cycle: 'dataset', fetch_source: 'source', create_dataset: 'name', update_dataset: 'dataset', copy_dataset: 'dataset', delete_dataset: 'dataset', export_package: 'name', read_section: 'paragraph', search_bsdd: 'text', render_view: 'dataset', render_section: 'dataset', cde_query_graph: 'query', run_flow: 'flow', create_flow: 'name', create_dashboard: 'name', run_plan: 'name', create_chart: 'name', create_map: 'name', add_map_layer: 'chart', create_document: 'name', cde_create_topic: 'title', cde_add_comment: 'topic', cde_fetch_file: 'file', cde_update_dataset: 'dataset', cde_merge_dataset: 'dataset', cde_check_quantities: 'dataset', cde_compute_quantities: 'dataset', cde_send_library: 'library', check_library_version: 'library', describe_operation: 'operation', propose_plan: 'name', run_script: 'script', run_list: 'list', render_chart: 'chart', render_dashboard: 'dashboard', generate_document: 'document' };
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
      if (command === 'cde_fetch_file' && a.version) return D.t('commands.do.cde_fetch_file.version', { name: String(a.file || ''), version: String(a.version) });
      const text = D.t('commands.do.' + command, { name: BY[command] ? String(a[BY[command]] || '') : '' });
      return text === 'commands.do.' + command ? String(command) : text.replace(/\s+/g, ' ').trim();
    }
    /**
     * The parameters of an operation as [label, value], every one that was given, so that nothing is left out of what is approved;
     * null for a command that is no operation. A flow to be made, or a plan to be run, is told step by step, with every argument and
     * which steps ask when they run (P-2807). @param {string} command @param {any} args @returns {string[][]|null}
     */
    function details(command, args) {
      const now = today(command, args); command = now.name; const a = object(now.args);
      if (command === 'create_flow' || command === 'run_plan' || (command === 'run_flow' && a.steps)) return stepList(a, command === 'create_flow' || !!a.asks, command !== 'run_plan');
      if (command !== 'apply_operation' || !a.operation) return null;
      return Object.entries(object(a.params)).filter(([, v]) => v !== null && v !== undefined).map(([name, v]) => [known(`op.${a.operation}.${name}`) || known('op.param.' + name) || name, v === '' ? '""' : shown(v)]);
    }
    /** Every step of a flow with its place as the log writes it (2, 2.1), those under Annars after those under Då. @param {any[]} steps @param {(step: any, at: string, branch: string) => void} fn */
    function walk(steps, fn, path = '', branch = '') {
      (Array.isArray(steps) ? steps : []).forEach((s, i) => { if (!s) return; const at = path ? path + '.' + (i + 1) : String(i + 1); fn(s, at, branch); for (const b of ['steps', 'otherwise']) walk(s[b], fn, at, b); });
    }
    /**
     * Whether a step asks when it runs though the whole was approved (F821 a): it sends something out of the app, or changes something
     * with arguments that an earlier step fills in, which nobody has seen. @param {any} step @returns {boolean}
     */
    function asksAlone(step) {
      if (step.type !== 'command' || !D.has('data/command-register')) return false;
      const p = step.params || {}; const cmd = D.require('data/command-register').entry(today(p.command, p.args).name);
      return !!cmd && (!!cmd.sends || (!!cmd.writes && /\{\{/.test(typeof p.args === 'string' ? p.args : JSON.stringify(p.args || {}))));
    }
    /** The steps of a flow as [place, what it does] and a row for each argument; null when they do not read. @param {any} a @param {boolean} every whether every step that changes something asks, or only what asks alone @param {boolean} goesOn whether to tell what an error does @returns {string[][]|null} */
    function stepList(a, every, goesOn) {
      let steps = a.steps; if (typeof steps === 'string') { try { steps = JSON.parse(steps); } catch (_e) { return null; } } if (!Array.isArray(steps)) return null;
      const out = /** @type {string[][]} */ ([]); const register = D.has('data/command-register') ? D.require('data/command-register') : null;
      if (a.description) out.push([D.t('flows.description'), String(a.description)]);
      if (goesOn) out.push([D.t('flows.continue'), shown(!!a.continue_on_error)]);
      walk(steps, (/** @type {any} */ s, /** @type {string} */ at, /** @type {string} */ branch) => {
        const p = s.params || {}; const place = branch === 'otherwise' ? `${at} (${D.t('flows.branch.otherwise')})` : at;
        if (s.type !== 'command') { out.push([place, D.t('flows.step.' + s.type)]); for (const [k, v] of Object.entries(p)) if (v !== null && v !== '') out.push([`${at} ${known('flows.field.' + k) || k}`, shown(v)]); return; }
        const is = today(p.command, p.args); const cmd = register && register.entry(is.name);
        out.push([place, title(p.command, p.args) + ((every && cmd && cmd.writes) || asksAlone(s) ? ' · ' + D.t('flows.step.asks') : '')]);
        const own = object(is.args); const told = details(p.command, p.args);
        if (own.dataset) out.push([`${at} ${known('op.param.dataset') || 'dataset'}`, shown(own.dataset)]);
        for (const [k, v] of told || Object.entries(own).filter(([n, v]) => n !== 'dataset' && v !== null && v !== '').map(([n, v]) => [n, shown(v)])) out.push([`${at} ${k}`, v]);
      });
      return out;
    }
    return { title, details, walk, asksAlone };
  });
})();
