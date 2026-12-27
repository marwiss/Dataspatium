// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC model's checks in Kontrollera as one list in groups (P-1231): each check with its latest state, its day and whether it was
 * made of an older version of the model (data/ifc-validation), a box for the checks that run on their own, and *Kör de valda*, which
 * runs them one after another. The check chosen shows its card in the inspector; a card that needs the width, such as the control
 * plan's table, takes the work area with a way back to the list. The IDS files tried, or in the workspace, have a row each (P-1255).
 * The groups start folded but for those with findings, and a field finds a check by the words a person uses (P-3195).
 * The mode (ui/modes/kontrollera) gives the entries; which cards a model has, and how they are made, is its to say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/model-checks', ['ui/base', 'ui/tree', 'ui/find-words', 'ui/find-field', 'data/ifc-validation', 'docgen/model-quality', 'ui/kinds/check-memory', 'data/ruleset-choice'], (base, tree, words, findField, validation, quality, _memory, choice) => {
    const { h, t, i18n, replace } = base;
    const KIND = { ok: 'ok', info: null, warn: 'warn', unknown: 'warn', untried: 'warn', partly: null, empty: null, none: null, measured: null, exempt: 'accent' };
    /** The states from the one a row tells of first. */
    const WORST = ['warn', 'unknown', 'untried', 'partly', 'exempt', 'info', 'ok', 'measured', 'empty', 'none'];
    /** The groups in the list's order. */
    const GROUPS = ['overview', 'file', 'model', 'road', 'names', 'law', 'versions', 'site'];
    /** What the row of the card Validera modellen tells of. */
    const FILE_CHECKS = ['schema', 'server', 'injection'];
    /**
     * Vad vill du veta? (P-2400): a person's questions, each with the check that answers it. The answer begins with a word of its own where
     * the state is yes or no; `tool` is the check's own tool, opened where the check cannot run by its card.
     */
    const ASKS = [{ id: 'rules', check: 'rules', icon: 'house' }, { id: 'file', check: 'health', icon: 'list-checks' }, { id: 'clash', check: 'clash', icon: 'scan-line', tool: 'clash' }];
    /** An IDS file's name without its extension, as a dataset of it is called. @param {any} name */
    const bare = (name) => String(name || '').replace(/\.(ids|xml)$/i, '').trim().toLocaleLowerCase('sv');

    /**
     * @typedef {{id: string, group: string, title: string, make: () => any, wide?: boolean, help?: string, run?: boolean|(() => Promise<any>), untried?: boolean}} Entry
     *   `make` gives the card ({el} or an element, null for none); `wide`: shown in the work area; `run`: it can run with the others, by its card
     *   (its `check`, ui/kinds/check-memory) or by a function of its own; `untried`: one that runs in a tool of its own, and says so when it has not
     */
    /**
     * The IDS files of a model's list: those tried, and those of the workspace.
     * @param {any} all the results kept @param {any[]} datasets @returns {Array<{id: string, name: string, dataset: any, result: any}>}
     */
    function idsRows(all, datasets) {
      const files = datasets.filter((d) => d.kind === 'ids').map((d) => ({ id: 'ids:' + d.id, name: d.name, dataset: d, result: /** @type {any} */ (null) }));
      for (const r of validation.idsFilesOf(all)) {
        // By its name in the workspace, or by the file it was read from (J142).
        const own = files.find((f) => bare(f.name) === bare(r.file)) || files.find((f) => f.dataset && bare((f.dataset.source || {}).fileName) === bare(r.file));
        if (own) { if (!own.result) own.result = r; } else files.push({ id: 'ids:' + r.file, name: r.file || 'IDS', dataset: null, result: r });
      }
      return files;
    }

    /**
     * @param {any} ctx shell context @param {any} ds the model
     * @param {{entries: Entry[], head: Node, notice?: Node|null, keep: {open: string, checked: Set<string>, top: number, side: number}, right: (parts: any[]|null, key: string) => void}} o
     *   `keep` is the person's place in the list, which the mode keeps; `right` shows parts in the inspector, null for the hint
     */
    function create(ctx, ds, o) {
      const { ui, store, shell } = ctx;
      const keep = o.keep;
      /** @type {Map<string, any>} the cards made, each kept while the list is shown */
      const cards = new Map();
      const cardOf = (e) => { if (!cards.has(e.id)) { const made = e.make(); cards.set(e.id, made && made.nodeType ? { el: made } : made); } return cards.get(e.id); };
      const s = { all: /** @type {any} */ ({}), sum: '', run: /** @type {{at: number, of: number, id: string, name: string, stop: boolean}|null} */ (null), failed: /** @type {Map<string, string>} */ (new Map()), said: '' };
      const el = h('div', { class: 'dm-stack', 'data-kontrollera-model': '' });
      const wide = h('div', { class: 'dm-stack', 'data-check-wide': '', hidden: '' });
      const bar = h('div', { class: 'dm-stack-xs' }); const ask = h('div', { class: 'dm-card dm-stack-sm dm-asks', role: 'group', 'aria-label': t('checks.ask'), 'data-check-asks': '' }); const line = h('p', { class: 'dm-help dm-xs' }); const rule = h('p', { class: 'dm-help dm-xs' });
      let gone = false; let read = false;

      /** The rows of the list now: the entries, and the IDS files after the file's own checks. */
      function entries() {
        const list = o.entries.slice(); const at = list.findIndex((e) => e.id === 'validation') + 1;
        list.splice(at, 0, ...idsRows(s.all, store.get().datasets).map((f) => ({ id: f.id, group: 'file', title: t('checks.ids', { name: f.name }), make: () => idsPart(f.id), run: f.dataset ? () => D.require('data/version-checks').one(f.id, ds.id) : undefined })));
        return list;
      }
      /** A check's latest results: one for most, several for the file's, and an IDS file's own. @param {string} id @returns {Array<{check: string, r: any}>} */
      function resultsOf(id) {
        if (id === 'validation') return FILE_CHECKS.map((check) => ({ check, r: validation.latestOf(s.all, check) })).filter((x) => x.r && (x.check !== 'server' || x.r.status));
        if (id.startsWith('ids:')) { const f = idsRows(s.all, store.get().datasets).find((x) => x.id === id); return f && f.result ? [{ check: 'ids', r: f.result }] : []; }
        const r = validation.latestOf(s.all, id);
        return r ? [{ check: id, r }] : [];
      }
      /** A row's state: the worst of its results, the last day, and whether any was made of an older version. */
      function stateOf(id) {
        const got = resultsOf(id).map((x) => Object.assign({ name: x.check, rules: x.r.rules || null, at: String(x.r.at || ''), old: validation.isOld(x.r, s.sum, ds.updatedAt) }, quality.outcome(x.check, x.r)));
        if (!got.length) return null;
        const state = WORST.find((w) => got.some((x) => x.state === w)) || 'none';
        return { state, at: got.map((x) => x.at).sort().pop() || '', old: got.some((x) => x.old), rules: got[0].rules, other: got.some((x) => x.rules && choice.changed(x.rules).length), text: got.map((x) => (got.length > 1 ? t('modelquality.check.' + x.name) + ': ' : '') + x.text.replace(/\.$/, '')).join(' · ') };
      }
      const tried = (x) => t('checks.tried', { date: i18n.formatDateTime(x.at) }) + (x.old ? ' · ' + t('checks.old') : '') + (x.other ? ' · ' + t('checks.rules.old') : '');
      /** Whether a check has something to tell of: a finding, or that it could not run. @param {string} id */
      const finds = (id) => s.failed.has(id) || (stateOf(id) || { state: '' }).state === 'warn';
      /** The checks that answer what is written, null while nothing is. @type {Map<string, {score: number, by: string[]}>|null} */
      let found = null;
      function seek(/** @type {string} */ query) {
        const list = entries(); const got = findField.hits(query, list.map((e) => ({ name: e.title, words: words.of('cmd', 'check.' + e.id.split(':')[0]).concat(words.of('check', e.id)), more: t('checks.group.' + e.group) })));
        found = query ? new Map(list.map((e, i) => [e.id, got[i]]).filter((x) => x[1].score)) : null;
      }
      /**
       * Which groups stand open: those the person has opened, and those with findings that the person has not folded. What the person did is
       * remembered (`g:<group>` folded, as before, and `open:g:<group>` opened); a group opened by a finding or for a check asked for stands so as long as the list does.
       */
      const kept = tree.memory('kontrollera.checks', (id) => !id.startsWith('open:')); const shown = /** @type {Set<string>} */ (new Set()); let asks = false;
      const folds = {
        views: kept.views,
        isOpen: (/** @type {string} */ id) => shown.has(id) || (kept.isOpen(id) && kept.isOpen('open:' + id)),
        setOpen: (/** @type {string} */ id, /** @type {boolean} */ open) => {
          if (asks) { if (open) shown.add(id); return; }
          if (found) return; // every group with a hit stands open while something is written
          shown.delete(id); kept.setOpen(id, open); kept.setOpen('open:' + id, open);
        },
      };
      /** A group with a finding opens when the finding comes, unless the person has folded it. */
      const openFound = () => { for (const e of entries()) { const g = 'g:' + e.group; if (kept.isOpen(g) && finds(e.id)) shown.add(g); } };
      function nodes() {
        const list = entries();
        return GROUPS.map((g) => ({
          id: 'g:' + g, label: t('checks.group.' + g), icon: false, checkable: list.some((e) => e.group === g && e.run && (!found || found.has(e.id))) ? undefined : false, rowAttrs: { 'data-check-group': g },
          children: list.filter((e) => e.group === g).map((e) => {
            const x = stateOf(e.id); const fault = s.failed.get(e.id); const why = found && found.has(e.id) ? words.why(/** @type {any} */ (found.get(e.id)).by) : '';
            return {
              id: e.id, icon: false, label: e.title, checkable: e.run ? undefined : false,
              sub: [why, fault ? fault : x ? [x.text, tried(x)].join(' · ') : e.run || e.untried ? t('modelquality.state.none') : ''].filter(Boolean).join(' · ') || undefined,
              badges: fault ? [{ kind: 'error', text: t('checks.failed') }] : x ? [{ kind: KIND[x.state], text: t('modelquality.state.' + x.state) }] : [],
              rowAttrs: { 'data-check-row': e.id, 'data-check-state': fault ? 'failed' : x ? x.state : '', 'data-check-old': x && x.old ? '1' : null }, mainAttrs: { 'data-check-open': e.id }, data: e,
            };
          }),
        })).filter((g) => g.children.length);
      }
      const view = tree.create({ label: t('checks.list'), nodes: nodes(), expansion: folds, match: (n) => !!found && found.has(n.id), guides: true, wrap: true, checkable: true, checked: Array.from(keep.checked), activeId: keep.open || null,
        onCheckedChange: (ids) => { keep.checked = new Set(ids); drawBar(); },
        onActivate: (node) => { if (!node.data) return false; open(node.id, true); return true; } });
      const find = findField.create({ label: t('checks.find'),
        onFind: (query) => { seek(query); view.update({ nodes: nodes(), filter: query }); return found ? found.size : 0; },
        onEnter: () => { const only = found && found.size === 1 ? Array.from(found.keys())[0] : ''; if (only) open(only, true); } });
      function refresh() { if (gone) return; openFound(); if (found) { seek(find.query()); find.tell(/** @type {any} */ (found).size); } view.update({ nodes: nodes() }); drawLine(); drawAsk(); }
      /** The results kept, read anew. */
      async function load() {
        const [all, sum] = await Promise.all([validation.results(ds.id), s.sum || validation.fileSum(ds.id), kept.ready]);
        s.all = all; s.sum = sum; read = true; refresh(); if (asked && !gone) { const id = asked; asked = ''; if (keep.open === id && !el.hidden) show(id); }
      }
      /** The questions, each with what its check said last; pressed, one is answered: the check is run where it has no answer of this version. */
      function drawAsk() {
        const known = entries(); const running = s.run;
        replace(ask, h('h2', { class: 'dm-who-title', text: t('checks.ask') }),
          h('div', { class: 'dm-draw-start-ways' }, ASKS.map((q) => ({ q, e: known.find((x) => x.id === q.check) })).filter((x) => x.e).map(({ q, e }) => {
            const x = stateOf(q.check); const fault = s.failed.get(q.check); const word = x && !fault && i18n.has(`checks.ask.${q.id}.${x.state}`) ? t(`checks.ask.${q.id}.${x.state}`) : '';
            // A question that has its own word for a clean answer needs no more than that; why one failed stands in its check, not here in a program's words (P-3184).
            const text = fault ? t('checks.ask.failed') : (!x ? t('checks.ask.none') : word && x.state === 'ok' ? word : [word, x.text].filter(Boolean).join(' '));
            return h('div', { class: 'dm-stack-xs', 'data-check-asked': q.id, 'data-check-answer': fault ? 'failed' : x ? x.state : '' },
              h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('checks.ask.' + q.id), icon: q.icon, loading: !!(running && running.id === q.check), disabled: !!running, title: t('checks.ask.' + q.id + '.tip'), 'data-check-ask': q.id, onClick: () => { answer(q, e); } })),
              h('p', { class: fault ? 'dm-error dm-small' : 'dm-help dm-small', 'data-check-said': q.id, text: [text.replace(/([^.!?])$/, '$1.'), x && !fault ? tried(x) : ''].filter(Boolean).join(' ') }));
          })));
      }
      /** @param {any} q the question @param {any} e its check */
      async function answer(q, e) {
        const x = stateOf(q.check); const fresh = x && !x.old && !x.other && !s.failed.has(q.check);
        if (!fresh && q.tool) { store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: q.tool, run: true } }); shell.activate('kontrollera'); return; }
        open(q.check, true);
        if (!fresh) await runThese([e]);
      }
      const chosen = () => entries().filter((e) => e.run && keep.checked.has(e.id));
      function drawBar() {
        const n = chosen().length; const r = s.run;
        replace(bar,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: n ? t('checks.run.n', { n }) : t('checks.run'), icon: 'play', variant: 'primary', loading: !!r, disabled: !n, title: t('checks.run.tip'), 'data-checks-run': '', onClick: () => { runChosen(); } }),
            r ? ui.button({ label: t('checks.stop'), icon: 'octagon-x', variant: 'ghost', disabled: r.stop, title: t('checks.stop.tip'), 'data-checks-stop': '', onClick: () => { r.stop = true; drawBar(); } }) : null),
          r ? h('p', { class: 'dm-help dm-small', role: 'status', text: t('checks.running', { at: r.at, of: r.of, name: r.name }) }) : null,
          r ? h('dm-progress', { value: String(Math.round(100 * (r.at - 1) / r.of)), label: t('checks.run'), 'data-checks-progress': '' }) : null,
          !r && s.said ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-checks-done': '', text: s.said }) : null);
      }
      /** The checks chosen, one after another; what fails is told in its row, and the rest go on. */
      // Brister gathers what the others found, so it comes last.
      const runChosen = () => runThese(chosen().sort((a, b) => Number(a.id === 'defects') - Number(b.id === 'defects')));
      /** @param {Entry[]} list */
      async function runThese(list) {
        if (!list.length || s.run) return;
        const run = s.run = { at: 0, of: list.length, id: '', name: '', stop: false }; let done = 0; let faults = 0;
        for (const e of list) {
          if (run.stop || gone) break;
          run.at++; run.id = e.id; run.name = e.title; drawBar(); drawAsk();
          let fault = '';
          try {
            if (typeof e.run === 'function') await e.run();
            else { const card = cardOf(e); const check = card && /** @type {any} */ (card.el).check; if (check) { await check.ready; fault = await check.run(); } }
          } catch (err) { fault = String((err && err.message) || err); D.log('checks', err); }
          if (fault) { s.failed.set(e.id, fault); faults++; refresh(); } else if (s.failed.delete(e.id)) refresh();
          done++;
        }
        s.run = null; s.said = t(faults ? 'checks.done.faults' : 'checks.done', { n: done, faults });
        shell.log(`${ds.name}: ${s.said}`, faults ? 'warn' : 'ok');
        if (!gone) { drawBar(); drawAsk(); load().catch((err) => D.log('checks', err)); }
      }

      /** An IDS file's latest check: how its specifications went, and the ways on. @param {string} id */
      function idsPart(id) {
        const part = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'ids-file' }); const p = { busy: false, error: '' };
        const draw = () => {
          const f = idsRows(s.all, store.get().datasets).find((x) => x.id === id); if (!f) return;
          const r = f.result; const specs = (r && r.specifications) || [];
          const run = async () => { p.busy = true; p.error = ''; draw(); try { await D.require('data/version-checks').one(id, ds.id); s.failed.delete(id); await load(); } catch (err) { p.error = String((err && err.message) || err); } p.busy = false; draw(); };
          replace(part, h('h3', { text: f.name }),
            r ? h('p', { class: 'dm-small', 'data-ids-file-result': '', text: quality.outcome('ids', r).text }) : h('p', { class: 'dm-help dm-small', text: t('modelquality.state.none') }),
            specs.length ? h('ul', { class: 'dm-stack-xs' }, specs.map((x) => h('li', { class: 'dm-row', 'data-ids-file-spec': x.name }, h('span', { class: 'dm-grow dm-small', text: x.name || t('ids.spec.unnamed') }),
              h('dm-badge', { kind: x.fail ? 'warn' : x.pass ? 'ok' : null, text: `${i18n.formatNumber(x.pass)} / ${i18n.formatNumber(x.pass + x.fail)}`, title: t('checks.ids.pass') })))) : null,
            h('div', { class: 'dm-row-wrap' },
              f.dataset ? ui.button({ label: t('checks.ids.run'), icon: 'play', size: 'sm', loading: p.busy, title: t('checks.ids.run.tip'), 'data-ids-file-run': '', onClick: run }) : null,
              ui.button({ label: t('validation.local.ids.run'), icon: 'list-checks', size: 'sm', variant: 'ghost', title: t('validation.local.ids.run.hint'), 'data-ids-file-open': '',
                onClick: () => { store.set({ selectedId: ds.id, openModelTool: Object.assign({ datasetId: ds.id, tool: 'ids' }, f.dataset ? { ids: f.dataset.id } : { file: f.name }) }); shell.activate('kontrollera'); } })),
            p.error ? h('p', { class: 'dm-error dm-small', text: p.error }) : null);
        };
        draw();
        return { el: part, draw };
      }

      /** The line that says when the check shown was tried, and of which version. */
      const drawLine = () => still(writeLine);
      /**
       * Safari does not keep what is read in its place when a line comes above it, as Edge and Firefox do (overflow-anchor): the lines shown when
       * a check has just been kept pushed its last button out of the window (P-2760). There the panel is scrolled as far as the card moved.
       * @param {() => void} write
       */
      function still(write) {
        const card = /** @type {HTMLElement|null} */ (line.parentElement && rule.nextElementSibling); let box = card && card.parentElement;
        while (box && !(box.scrollTop > 0)) box = box.parentElement;
        const before = card && box ? card.getBoundingClientRect().top : 0; write();
        if (card && box && /** @type {any} */ (getComputedStyle(box)).overflowAnchor !== 'auto') box.scrollTop += card.getBoundingClientRect().top - before;
      }
      function writeLine() {
        const x = keep.open ? stateOf(keep.open) : null;
        line.hidden = !x; line.textContent = x ? tried(x) : '';
        line.className = x && x.old ? 'dm-warn dm-xs' : 'dm-help dm-xs';
        line.setAttribute('data-check-kept', x ? keep.open : ''); line.toggleAttribute('data-check-old', !!(x && x.old));
        // The rules the check is held against, or those the kept result rests on; a result from before they were kept says none (P-1503).
        const kept = x ? x.rules : choice.USES[keep.open] ? choice.stamp(choice.USES[keep.open]) : null; const other = x && kept ? choice.changedOf(kept, t) : '';
        rule.hidden = !kept; rule.textContent = kept ? [choice.lineOf(kept, t), other].filter(Boolean).join(' ') : '';
        rule.className = other ? 'dm-warn dm-xs' : 'dm-help dm-xs'; rule.setAttribute('data-check-rules', kept ? keep.open : ''); rule.toggleAttribute('data-check-rules-old', !!other);
      }
      /**
       * Shows a check. @param {string} id @param {boolean} [pressed] by the person: the inspector comes forward where it is folded away
       * @returns {HTMLElement|null} the card, null when the model has no such check
       */
      function open(id, pressed) {
        const e = entries().find((x) => x.id === id); const card = e ? cardOf(e) : null;
        if (!e || !card || !card.el) return null;
        keep.open = id; view.update({ activeId: id }); drawLine();
        const side = !e.wide;
        // In the inspector the panel is the card's frame.
        card.el.classList.toggle('dm-card', !side);
        el.hidden = !side; wide.hidden = side;
        if (side) { replace(wide); o.right([line, rule, card.el], id); if (pressed && shell.showInspector) shell.showInspector(); } else {
          if (pressed && shell.closeSheets) shell.closeSheets(); // a sheet would lie over the wide card
          replace(wide, h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('kontrollera.checks.back'), icon: 'chevron-left', size: 'sm', variant: 'ghost', title: t('checks.back.tip'), 'data-check-back': '', onClick: close }), line), rule,
            // The page has the check's name as its heading: the card's own, else this one (J140).
            card.el.querySelector('h2, h3') ? null : h('h2', { 'data-check-title': id, text: e.title }), card.el);
          o.right(null, id);
        }
        look(id); if (typeof card.shown === 'function') card.shown();
        return card.el;
      }
      /** The row of a check asked for from elsewhere comes into view, its group open; again once the results are read, as they make rows higher. */
      let asked = '';
      function bring(id) { every.reveal(); if (found && !found.has(id)) find.clear(); asks = true; try { view.reveal(id); } finally { asks = false; } }
      function show(id) {
        bring(id); const row = el.querySelector(`[data-check-row="${CSS.escape(id)}"]`); if (row) row.scrollIntoView({ block: 'center' });
      }
      function reveal(id) { asked = read ? '' : id; show(id); }
      /** A card without an answer shows the one another card has kept meanwhile (native IFC tried from Brister). @param {string} id */
      function look(id) { const c = cards.get(id); const check = c && c.el && c.el.check; if (check && check.look) check.look(); }
      /** From a wide card back to the list, at its row. */
      function close() { const was = keep.open; keep.open = ''; replace(wide); wide.hidden = true; el.hidden = false; view.update({ activeId: null }); o.right(null, '');
        bring(was); const row = /** @type {any} */ (el.querySelector(`[data-check-open="${CSS.escape(was)}"]`)); if (row) row.focus();
      }

      const stop = validation.subscribe((id) => { if (id === ds.id && !gone) load().then(() => { look(keep.open); const c = cards.get(keep.open); if (c && c.draw && keep.open.startsWith('ids:')) c.draw(); }).catch((err) => D.log('checks', err)); });
      drawBar(); drawAsk();
      /** Every check, folded under the questions (P-3165): opened by its heading, which is remembered, and when a row in it is asked for or left. */
      const every = /** @type {any} */ (h('dm-collapsible', { heading: t('kontrollera.checks.back'), memory: 'kontrollera.every', fold: 'all', closed: '', 'data-checks-every': '' }, h('div', { class: 'dm-stack-sm' }, bar, find.el, view.el)));
      el.append(ask, every); if (o.notice) el.append(o.notice);
      load().catch((err) => D.log('checks', err));
      return { el: [o.head, el, wide], open, reveal, close, load, runChosen, refresh, has: (id) => entries().some((e) => e.id === id), card: (id) => cards.get(id) || null, destroy: () => { gone = true; stop(); for (const c of cards.values()) if (c && c.el && c.el.release) c.el.release(); if (view.destroy) view.destroy(); } };
    }
    return { GROUPS, create, idsRows };
  });
})();
