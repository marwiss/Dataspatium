// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The approval of a writing command in the app's own dialog: the AI assistant's, the bridge's (styrning utifrån, DS-26) and the
 * person's own Python and R. It is in the start list, so that the bridge's approval, which belongs to Dokument, needs neither the
 * assistant's group (Experimentell) nor a network; an installed app under a lower ceiling never loads that group.
 *
 * Nothing that is approved is cut or hidden (P-2795): how many steps there are stands first, each step has a line in words with all it
 * holds under it, and code stands in its lines with their number. What is too much to lay out at once comes as the person scrolls
 * (ui/whole); Approve is not taken before all of it has been laid out, and says so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/approve', ['ui/base', 'ui/overlays', 'ui/whole'], (base, overlays, whole) => {
    const { h, t, i18n, replace } = base;
    const CODE = ['code', 'sql'];

    /** Whether a step holds a text its line in words shortens, or one of several lines. @param {any} v @returns {boolean} */
    const tooLong = (v) => (typeof v === 'string' ? v.length > 79 || v.includes('\n') : !!v && typeof v === 'object' && Object.values(v).some(tooLong));
    /** Whether a step holds a value that its words do not say: a number, a yes, or a text that is no id, class or word of the operation's own. @param {any} args @param {string} words */
    function unsaid(args, words) {
      const low = words.toLowerCase(); const numbers = (words.replace(/[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '').replace(/\u2212/g, '-').match(/-?\d+(?:[.,]\d+)?/g) || []).map((x) => Math.abs(Number(x.replace(',', '.'))));
      const near = (/** @type {number} */ n) => [1, 100, 1000].some((k) => numbers.some((x) => Math.abs(x - n * k) <= Math.max(0.006, n * k * 0.002)));
      const OPEN = /^(value|name|text|description|long_name|title|purpose|identification|source|location)$/;
      const walk = (/** @type {any} */ v, /** @type {string} */ key) => {
        if (typeof v === 'number') return v !== 0 && !near(Math.abs(v));
        if (typeof v === 'string') return !!v.trim() && !low.includes(v.toLowerCase()) && !/^(new-\d+|[0-3][0-9A-Za-z_$]{21})$/.test(v) && (OPEN.test(key) || !/^([a-z][a-z0-9_]*|[A-Z][A-Z0-9_]*|Ifc\w+|[PQ]set_\w+|Qto_\w+)$/.test(v));
        if (v === true) return key !== 'confirm';
        if (Array.isArray(v)) return v.some((x) => walk(x, key));
        return !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => !/^(ids?|ref|\w+_ids?)$/.test(k) && walk(x, k));
      };
      // set_properties says each property of a standard set and its value in the app's words, so neither the name nor a yes is looked for as it was sent.
      const { properties, ...rest } = args && typeof args === 'object' ? args : /** @type {any} */ ({}); const said = properties && rest.ids && /^Pset_/.test(rest.pset || '');
      return walk(said ? rest : args, '');
    }
    /** The steps of a command as they were sent, for when nobody can say them in words. @param {any} args */
    function sent(args) {
      let list = args && args.steps; if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_e) { return null; } }
      return Array.isArray(list) ? { steps: list.map((s, i) => { const { tool = null, ...rest } = s && typeof s === 'object' && !Array.isArray(s) ? s : { value: s }; return { n: String(i + 1), title: String(tool || (s && s.type) || ''), args: rest }; }) } : null;
    }
    /** What a command holds: its steps, or its code (data/commands `explain`). @param {{name: string}} cmd @param {any} args @returns {Promise<{steps?: Array<{n: string, title: string, error?: string, things?: Array<{text: string, id: string}>, args: any}>, code?: string, error?: string}>} `error`: why it cannot be said in words, or done */
    async function holds(cmd, args) {
      let said = null; let error = '';
      if (D.has('data/commands')) { try { said = await D.require('data/commands').explain(cmd.name, args); } catch (err) { D.log('approve', err); error = String((err && err.message) || err); } }
      return said || Object.assign({ error }, sent(args));
    }

    /**
     * Ask the person to approve a writing command; `source` names who asks ('bridge' for a program on the computer, 'relay' for one that comes by the person's server, named in `server`, 'flow' for a step of a flow that runs, 'code' for Python or R, named in `language`, `after` an AI's code in the same session).
     * @param {{name: string}} cmd @param {any} args @param {{source?: string, language?: string, after?: boolean, client?: {name: string, version: string}, server?: string, signal?: AbortSignal}} [options] `signal`: the question goes away when the one who asks has stopped @returns {Promise<boolean>}
     */
    async function approve(cmd, args, options = {}) {
      const given = args && typeof args === 'object' ? args : {};
      const words = D.require('data/step-words'); const said = words.title(cmd.name, args); const has = await holds(cmd, given); const steps = has.steps || null;
      const ref = given.dataset ? String(given.dataset) : ''; let where = ref;
      if (ref) { try { const ds = await D.require('data/datasets').get(ref); if (ds) where = ds.name; } catch (_e) { where = ref; } }
      const note = h('p', { class: 'dm-row-stuck dm-small', role: 'status', 'data-approve-left': '' }); note.hidden = true;
      const flow = whole.flow((left) => { if (left) note.hidden = false; else if (note.dataset.approveLeft !== 'unread') note.hidden = true; if (!left) { if (note.textContent && note.dataset.approveLeft !== 'unread') note.textContent = ''; } else note.textContent = t('approve.left'); });
      const body = h('div', { class: 'dm-stack-sm', 'data-assistant-approve': cmd.name },
        h('p', { text: t(options.source === 'relay' ? 'relay.approve' : options.source === 'bridge' ? (options.client && options.client.name ? 'remote.approve.client' : 'remote.approve.text') : options.source === 'flow' ? 'approve.flow' : options.source === 'code' ? (options.after ? 'approve.from.code.after' : 'approve.from.code') : 'assistant.approve.text', { language: options.language || '', server: whole.seen(options.server || ''), name: whole.seen((options.client && options.client.name) || '') }) }),
        h('p', { class: 'dm-wrap-anywhere', 'data-approve-words': '' }, h('strong', { text: whole.seen(said) }), where ? h('span', { text: ' · ' + whole.seen(t('commands.do.in', { name: where })) }) : null));

      if (has.error) body.append(h('p', { class: 'dm-error dm-small dm-wrap-anywhere', 'data-approve-error': '', text: whole.seen(has.error) }));
      // Every argument with its value: an operation's by its own labels, the others by their names. Steps and code have their own places.
      const own = steps ? null : words.details(cmd.name, args);
      const rows = own && own.length ? own : Object.entries(given).filter(([k, v]) => k !== 'dataset' && !(steps && k === 'steps') && !(CODE.includes(k) && typeof v === 'string') && v !== undefined && v !== null);
      if (rows.length) {
        const list = h('ul', { class: 'dm-stack-xs' }); body.append(list);
        for (const [label, value] of rows) { const text = whole.valueText(value); const li = h('li', { class: 'dm-small dm-wrap-anywhere' }); flow.add(0, () => { const key = 'approve.arg.' + label; li.append(whole.seen(own || !i18n.has(key) ? label : t(key)) + ': '); list.append(li); }); flow.text(li, text); }
      }
      if (steps) {
        body.append(h('p', { 'data-approve-count': String(steps.length) }, h('strong', { text: t('approve.steps', { n: steps.length }) })));
        const list = h('ul', { class: 'dm-stack-sm', 'data-approve-steps': '' }); body.append(list);
        for (const s of steps) {
          const text = whole.linesOf(s.args); const pre = text ? h('pre', { class: 'dm-help-code dm-wrap-anywhere' }) : null;
          // What was sent stands under Fler alternativ (P-3117), and open where the words above cannot carry it: a fault, a long text or code. Values they leave out are told of.
          const long = !!s.error || !s.said || tooLong(s.args); const more = pre ? h('details', { class: 'dm-more', 'data-approve-sent': '', open: long ? '' : null }, h('summary', { text: t('common.more') }), pre) : null;
          const less = more && !long && unsaid(s.args, `${s.title} ${s.note || ''} ${(s.things || []).map((/** @type {any} */ x) => x.text).join(' ')}`) ? h('p', { class: 'dm-warn dm-small', 'data-approve-unsaid': '', text: t('approve.more.not') }) : null;
          // What the step is about, each with its name and then its ids (P-3051).
          const about = s.things && s.things.length ? h('p', { class: 'dm-help dm-small', 'data-approve-things': String(s.things.length) }) : null;
          flow.add(200, () => { list.append(h('li', { class: 'dm-small dm-wrap-anywhere', 'data-approve-step': s.n }, h('strong', { text: `${s.n}. ${whole.seen(s.title)}` }), s.error ? h('p', { class: 'dm-error dm-small', text: whole.seen(s.error) }) : null, about, s.note ? h('p', { class: 'dm-warn dm-small dm-wrap-anywhere', 'data-approve-note': '', text: whole.seen(s.note) }) : null, less, more)); });
          if (about) flow.text(about, s.things.map((/** @type {any} */ x) => `${whole.seen(x.text)} (${x.id})`).join('; '));
          if (pre) flow.text(pre, text);
        }
      }
      const codes = CODE.filter((k) => typeof given[k] === 'string').map((k) => given[k]).concat(has.code ? [has.code] : []);
      // Code that speaks of approving or signing is told of first: what it does cannot be stopped once it runs (data/approval-words).
      const spoken = D.require('data/approval-words').linesOf; const inSteps = (steps || []).filter((s) => s.args && typeof s.args === 'object' && Object.values(s.args).some((v) => typeof v === 'string' && (v.includes('\n') || CODE.some((k) => s.args[k] === v)) && spoken(v).length > 0)).map((s) => s.n);
      const lines = codes.length === 1 ? spoken(codes[0]) : codes.flatMap(spoken);
      if (lines.length || inSteps.length) {
        const text = lines.length ? t('approve.code.approves', { n: lines.length, lines: lines.slice(0, 12).join(', ') + (lines.length > 12 ? ' …' : '') }) : t('approve.steps.approve', { n: inSteps.length, steps: inSteps.slice(0, 12).join(', ') + (inSteps.length > 12 ? ' …' : '') });
        body.insertBefore(h('p', { class: 'dm-error', role: 'alert', 'data-approve-approves': (lines.length ? lines : inSteps).join(',') }, h('strong', { text })), body.children[2] || null);
      }
      for (const code of codes) {
        const text = whole.seen(code); const pre = h('pre', { class: 'dm-help-code dm-wrap-anywhere', tabindex: '0', 'data-approve-code': '' });
        body.append(h('p', { class: 'dm-help dm-small', text: t('approve.code', { n: text.split('\n').length }) }), pre); flow.text(pre, text);
      }
      // The command and its arguments as they were sent, laid out when it is unfolded; all it holds stands above.
      const raw = h('pre', { class: 'dm-help-code dm-wrap-anywhere' }); let shown = ''; try { shown = whole.seen(JSON.stringify(args, null, 2) || ''); } catch (_e) { shown = whole.seen(args); }
      const more = h('details', { class: 'dm-more', 'data-approve-whole': '' }, h('summary', { text: t(steps ? 'approve.more.whole' : 'common.more') }), h('p', { class: 'dm-help dm-small', text: t('commands.do.command', { name: cmd.name }) }), raw);
      if (shown.length <= 4000) raw.append(shown); else more.addEventListener('toggle', () => { if (/** @type {any} */ (more).open && !raw.firstChild) raw.append(shown); });
      body.append(h('div', {}, flow.end, more), h('p', { class: 'dm-help dm-small', text: t(cmd.name === 'start_python' ? 'approve.python.hint' : 'assistant.approve.hint') }), note);

      // What it would change is marked in the view behind (data/ai-marks) once it has been tried, and the dialog moves aside for it.
      const marks = D.require('data/ai-marks'); const line = h('p', { class: 'dm-tb-ai-counts', role: 'status', 'data-approve-proposal': '' }); line.hidden = true; body.insertBefore(line, body.children[2] || null);
      // A few of a table's cells as they are and as they would be.
      const few = h('ul', { class: 'dm-small', 'data-approve-cells': '' }); few.hidden = true; line.after(few); const cell = (/** @type {any} */ v) => { const s = v === null || v === undefined ? t('approve.proposal.empty') : typeof v === 'number' ? i18n.formatNumber(v, { maximumFractionDigits: 9 }) : String(v); return s.length > 80 ? s.slice(0, 79) + '…' : s; };
      // What the change does to the ways into the rooms (analysis/room-reach), as soon as it has been worked out.
      const warned = h('ul', { class: 'dm-warn dm-small', role: 'status', 'data-approve-warnings': '' }); warned.hidden = true; few.after(warned);
      // The top bar's Stopp cannot be reached while the question stands, so it is here too.
      const aiLog = D.has('data/ai-log') ? D.require('data/ai-log') : null; const atWork = !!aiLog && aiLog.running().length > 0;
      let of = '';
      const aside = (/** @type {string} */ id) => {
        const p = marks.proposal(id); if (!p && id !== of) return; of = p ? id : '';
        const dlg = body.closest('dialog'); if (dlg) dlg.toggleAttribute('data-beside', !!p);
        line.hidden = !p; if (p) line.replaceChildren(h('span', { text: t('approve.proposal') }), ...Object.entries({ added: '+', changed: '~', removed: '\u2212' }).filter(([k]) => p.n[k]).map(([k, sign]) => h('span', { 'data-change': k, text: sign + ' ' + t('ailog.n.' + k, { n: i18n.formatNumber(p.n[k]) }) })), p.columns.length ? t('ailog.n.columns', { names: i18n.listOf(p.columns.map(whole.seen), 3) }) : '', (p.gone || []).length ? t('approve.proposal.gone', { names: i18n.listOf(p.gone.map(whole.seen), 3) }) : '');
        replace(few, p && p.samples && p.samples.length ? p.samples.map((/** @type {any} */ s) => h('li', { class: 'dm-wrap-anywhere', text: whole.seen(t('approve.proposal.cell', { row: s.row, column: s.column, from: cell(s.from), to: cell(s.to) })) })) : null); few.hidden = !few.firstChild;
        replace(warned, p && p.warnings ? p.warnings.map((/** @type {any} */ w) => h('li', { class: 'dm-wrap-anywhere', text: whole.seen(w.text) })) : null); warned.hidden = !warned.firstChild;
      };
      if (options.signal && options.signal.aborted) return false;
      const unmarks = marks.subscribe(aside); const gone = () => { const dlg = body.closest('dialog'); if (dlg) dlg.close(); };
      if (options.signal) options.signal.addEventListener('abort', gone, { once: true });
      const yes = await overlays.dialog.open({
        title: t('assistant.approve.title'), careful: 'approve', size: steps || codes.length ? 'lg' : 'md', body: () => { flow.start(); setTimeout(() => marks.proposals().forEach(aside), 0); return body; },
        actions: [...(atWork ? [{ label: t('ailog.stop.ai'), title: t('ailog.stop.tip'), value: 'stop', attrs: { 'data-approve-stop': '' } }] : []), { label: t('common.cancel'), value: false }, { label: t('assistant.approve.ok'), variant: 'primary', value: true, primary: true,
          // Not everything has been laid out: the rest is, where the person was, and the press after that approves.
          check: async () => {
            if (!flow.left()) return true;
            const next = flow.end.previousElementSibling; const last = next && (next.lastElementChild || next); await flow.all();
            note.dataset.approveLeft = 'unread'; note.hidden = false; note.textContent = t('approve.unread'); if (last) last.scrollIntoView({ block: 'center' }); return false;
          } }],
      });
      unmarks(); if (options.signal) options.signal.removeEventListener('abort', gone); if (yes === 'stop' && aiLog) aiLog.stop();
      return yes === true;
    }

    return { approve };
  });
})();
