// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the person sees while an AI works in the app (P-2840, B-413): in the top bar who is at work, in which mode, with which command
 * in words, and Stop, which ends it and closes its way in; afterwards what it changed, until the marks are taken away. With Följ AI:n
 * the view goes to the mode and the dataset a command is about, but never from under what the person is doing: an open dialog, a field
 * they have written in, something half drawn, or a press in the last seconds keeps the view, and the log leads there instead. Many
 * commands in a row are said as one, at a pace that can be read, and what only reads is shown quietly.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/ai/ai-work', ['ui/base', 'ui/basic', 'ui/icons', 'ui/overlays', 'data/ai-log', 'data/ai-marks', 'data/open-in', 'data/datasets'], (base, basic, icons, overlays, log, marks, openIn, datasets) => {
    const { h, t, replace, i18n } = base;
    const FOLLOW = 'dataspatium.ai.follow';
    const tuning = { say: 400, linger: 4000, move: 1200, hands: 2500, speak: 3000 };
    /** What only reads but has a page of its own to be seen on. */
    const SEEN = /^(run_check|check_ids|check_schema|find_clashes|compare_versions|suspect_classes|run_analysis|compute_climate|compute_climate_life_cycle|list_quantities)$/;
    const follows = () => { try { return localStorage.getItem(FOLLOW) !== 'off'; } catch (_e) { return true; } };
    function setFollow(on) { try { localStorage.setItem(FOLLOW, on ? 'on' : 'off'); } catch (_e) { /* storage may be blocked */ } }

    /** Who an entry is from, in words; `after` is in entries from before an AI's code had a session of its own. @param {any} by */
    function whoOf(by) {
      if (by && by.way === 'code') return t(by.after ? 'ailog.who.code.after' : 'ailog.who.code', { language: by.name });
      if (by && by.way === 'flow') return t('ailog.who.flow', { name: by.name });
      if (by && by.way === 'panel') return [t('ailog.who.panel'), by.name].filter(Boolean).join(' · ');
      if (by && by.name) return by.name + (by.way === 'bridge' && by.version ? ' ' + by.version : '');
      return t(by && by.way === 'relay' ? 'ailog.who.relay' : by && by.way === 'bridge' ? 'ailog.who.bridge' : by && by.way === 'assistant' ? 'ailog.who.assistant' : 'ailog.who.program');
    }
    /** What was changed, in words ("3 nya, 2 ändrade, 1 borttaget objekt"). @param {{added: number, changed: number, removed: number, columns?: string[]}|null} c */
    function changedWords(c) {
      if (!c) return '';
      return ['added', 'changed', 'removed'].filter((k) => c[k]).map((k) => t('ailog.n.' + k, { n: i18n.formatNumber(c[k]) })).concat(c.columns && c.columns.length ? [t('ailog.n.columns', { names: i18n.listOf(c.columns, 3) })] : []).join(', ');
    }

    /** @param {any} shell */
    function create(shell) {
      const store = shell.store; const ctx = { store, shell };
      const text = h('span', { class: 'dm-tb-ai-text' });
      const main = h('button', { type: 'button', class: 'dm-tb-btn dm-tb-ai-main', 'data-tip': t('ailog.open.tip'), 'aria-label': t('ailog.open.tip'), 'data-ai-open': '', onclick: () => shell.showAiLog() }, icons.icon('sparkles', 16), text);
      const stop = basic.button({ label: t('ailog.stop'), title: t('ailog.stop.tip'), icon: 'octagon-x', size: 'sm', class: 'dm-tb-ai-stop', 'data-ai-stop': '', onClick: () => stopNow() });
      const drop = basic.button({ label: t('ailog.marks.clear'), title: t('ailog.marks.clear.tip'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-ai-marks-clear': '', onClick: () => marks.clear() });
      const back = basic.button({ label: t('common.undo'), title: t('ailog.undo.tip'), icon: 'undo-2', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-ai-undo-last': '', onClick: () => undoLast() });
      const el = h('div', { class: 'dm-tb-ai', hidden: true, role: 'group', 'aria-label': t('ailog.at.work'), 'data-ai-work': 'idle' }, main, stop, back, drop);
      const spoken = h('div', { class: 'dm-visually-hidden', 'aria-live': 'polite', 'data-ai-spoken': 'live' });
      /** The words where the top bar has no room for them: a line of its own between the workspace and the tool row, so that they cover nothing and what is above stands still. */
      const line = h('div', { class: 'dm-ai-line', hidden: true, 'aria-hidden': 'true', 'data-ai-line': '' });
      shell.topbar.querySelector('.dm-topbar-right').prepend(el); shell.el.append(line, spoken);

      /** The run of commands shown as one: until nothing has come for a while. */
      let burst = /** @type {any} */ (null); let sayTimer = 0; let endTimer = 0; let saidAt = 0; let speakTimer = 0; let spokeAt = 0; let kept = false; let width = 0;
      /** The last command that changed something, which the top bar's Ångra takes back. @type {any} */ let last = null;
      async function undoLast() {
        const e = last; if (!e) return;
        try { if (await log.undo(e)) overlays.toast.show(t('ailog.undone', { what: e.title }), { kind: 'ok' }); else overlays.toast.show(t('ailog.undo.late'), { kind: 'info', timeout: 9000 }); } catch (err) { overlays.failed(shell, err); }
        last = (await log.list(100)).entries.find((x) => x.undo && !x.undone && !x.own) || null; draw();
      }
      const top = () => { const all = log.running(); return all.find((e) => e.asking) || all[all.length - 1] || null; };
      function draw() {
        saidAt = performance.now(); clearTimeout(sayTimer); sayTimer = 0;
        const now = top(); const n = marks.ids().reduce((s, id) => { const m = /** @type {any} */ (marks.of(id)).n; return { added: s.added + m.added, changed: s.changed + m.changed, removed: s.removed + m.removed }; }, { added: 0, changed: 0, removed: 0 });
        const some = n.added + n.changed + n.removed > 0; const e = now || (burst && burst.last); const about = e && e.dataset && !e.title.includes(e.dataset.name) ? e.dataset.name : '';
        const state = now ? (now.asking ? 'asking' : now.writes ? 'writing' : 'reading') : burst ? 'between' : some ? 'marks' : 'idle';
        const was = el.hidden; el.hidden = state === 'idle'; el.setAttribute('data-ai-work', state);
        /** @type {any} */ (stop).hidden = !(now || burst); /** @type {any} */ (drop).hidden = !(some && !now); /** @type {any} */ (back).hidden = !(some && !now && last && last.undo && !last.undone);
        const mode = e && e.mode ? t('mode.' + e.mode) : '';
        const what = state === 'marks' || (state === 'between' && some) ? t('ailog.changed', { what: changedWords(n) }) : e ? [mode, state === 'asking' ? t('ailog.asking', { what: e.title }) : e.title, about, now && now.far ? i18n.formatNumber(Math.floor(now.far * 100)) + ' %' : ''].filter(Boolean).join(' · ') : '';
        const count = Object.entries({ added: '+', changed: '~', removed: '\u2212' }).filter(([k]) => n[k]).map(([k, sign]) => h('span', { 'data-change': k, text: sign + i18n.formatNumber(n[k]) }));
        replace(text, some && (state === 'marks' || state === 'between') ? h('span', { class: 'dm-tb-ai-counts' }, count) : state === 'idle' ? null : h('span', { class: 'dm-tb-ai-words', text: what })); const worded = !!text.querySelector('.dm-tb-ai-words') && !!what; if (line.textContent !== (worded ? what : '')) line.textContent = worded ? what : ''; line.hidden = !worded; const tip = e && state !== 'marks' ? `${whoOf(e.by)}: ${what}${kept ? '. ' + t('ailog.kept') : ''}` : (what ? what + '. ' : '') + t('ailog.open.tip');
        // Without words, or with numbers alone (+3 ~2), its name is what the tip says; else the words that are seen.
        main.setAttribute('data-tip', tip); main.setAttribute('aria-label', what && text.querySelector('.dm-tb-ai-words') ? what : tip);
        for (const b of shell.modeNav.children) b.toggleAttribute('data-ai-here', !!now && b.getAttribute('data-mode') === now.mode);
        const wide = el.offsetWidth; if (was !== el.hidden || Math.abs(wide - width) > 1) { shell.fitTopbar(); width = el.offsetWidth; }
      }
      const say = () => { if (sayTimer) return; const left = tuning.say - (performance.now() - saidAt); if (left <= 0) draw(); else sayTimer = window.setTimeout(draw, left); };
      /** For screen readers: what changes something, and how it all ended, never every reading. */
      function speak(words) { clearTimeout(speakTimer); speakTimer = window.setTimeout(() => { spokeAt = performance.now(); spoken.textContent = words; }, Math.max(0, tuning.speak - (performance.now() - spokeAt))); }

      function ended() {
        const b = burst; burst = null; kept = false; draw();
        if (b) speak(t('ailog.spoken.done', { n: i18n.formatNumber(b.n), w: i18n.formatNumber(b.wrote) }));
      }
      const unlog = log.subscribe((type, e) => {
        // The person's own code and flows are only written down.
        if (gone() || (e && e.own)) return;
        if (type === 'begin') {
          clearTimeout(endTimer);
          if (!burst) burst = { n: 0, wrote: 0, last: e };
          burst.n++; burst.last = e; if (e.writes) speak(t('ailog.spoken.now', { who: whoOf(e.by), what: e.title, mode: e.mode ? t('mode.' + e.mode) : '' }));
          if (!e.parent || e.writes) go(e);
        } else if (type === 'end') {
          if (burst && e.writes && e.state === 'done') burst.wrote++;
          if (e.state !== 'done') shell.log(t(e.state === 'refused' ? 'ailog.line.refused' : e.state === 'stopped' ? 'ailog.line.stopped' : 'ailog.line.failed', { who: whoOf(e.by), what: e.title, error: e.error }), e.state === 'error' ? 'warn' : 'info');
          else if (e.writes) shell.log(t('ailog.line.done', { who: whoOf(e.by), what: e.title }), 'info');
          if (!log.running().length) { clearTimeout(endTimer); endTimer = window.setTimeout(ended, tuning.linger); }
        } else if (type === 'change') { if (e.undo && !e.undone && !e.live) last = e; } else if (type === 'dropped' && e.now) shell.log(t('ailog.line.dropped', { n: i18n.formatNumber(e.now), until: i18n.formatDateTime(e.until) }), 'warn');
        say();
      });
      /** Marks from when the app was open last (P-3054): the last change can be taken back as before. */
      let recalled = false;
      function recall() { if (recalled || last || !marks.any() || log.running().length) return; recalled = true; log.list(100).then((got) => { last = last || got.entries.find((/** @type {any} */ x) => x.undo && !x.undone && !x.own && x.dataset && marks.of(x.dataset.id)) || null; if (!gone()) draw(); }).catch((err) => D.log('ai-work', err)); }
      const unmark = marks.subscribe(() => { if (!gone()) { recall(); publish(); say(); } });
      /** The marks of the model chosen for its table and its structure, which name a change as they do Jämför versioner's (store `compareChanges`), unless those are shown. */
      function publish() {
        const now = store.get(); const m = marks.of(now.selectedId); const shown = now.compareChanges;
        if (shown && !shown.ai) return;
        if (!m || m.by !== 'elements') { if (shown) store.set({ compareChanges: null }); return; }
        if (shown && shown.ai === m.seq && shown.datasetId === now.selectedId) return;
        const others = m.removed.map((x) => Object.assign({}, x, { kind: 'removed' }));
        store.set({ compareChanges: { ai: m.seq, datasetId: now.selectedId, from: 'there', kinds: m.kinds, others, drawn: { kinds: m.kinds, others } } });
      }
      const unstore = store.subscribe((_state, changed) => { if (changed.includes('selectedId') || changed.includes('compareChanges')) publish(); });
      // A change that no AI makes ends the marks: they would say that the AI did it.
      const undata = datasets.subscribe((type, x) => { if (type === 'dirty' && x && marks.of(x.id) && !log.running().some((e) => e.writes)) marks.clear(x.id); if ((type === 'deleted' || type === 'trashed') && x) for (const id of x.ids || [x.id]) marks.clear(id); });
      /** A shell that has left the page does nothing more. */
      function gone() { if (!shell.leftPage()) return false; unlog(); unmark(); undata(); unstore(); clearTimeout(sayTimer); clearTimeout(endTimer); clearTimeout(speakTimer); clearTimeout(moveTimer); return true; }

      function stopNow() {
        log.stop(); clearTimeout(endTimer); burst = null; draw();
        overlays.toast.show(t('ailog.stopped'), { kind: 'info' }); speak(t('ailog.stopped'));
      }

      // ---------------------------------------------------------------------------- following
      /** What fields held when the person came to them, and those they have written in. */
      const first = new WeakMap(); const written = new Set(); let handsAt = -Infinity;
      const mine = (node) => node instanceof Node && (shell.slots.center.contains(node) || shell.slots.right.contains(node));
      const valueOf = (f) => ('value' in f ? String(f.value) : f.textContent || '');
      const fieldOf = (e) => { const f = e.composedPath()[0]; return f instanceof Element && mine(f) && f.matches('input, textarea, select, [contenteditable]') ? f : null; };
      shell.el.addEventListener('focusin', (e) => { const f = fieldOf(e); if (f && !first.has(f)) first.set(f, valueOf(f)); }, true);
      shell.el.addEventListener('input', (e) => { const f = fieldOf(e); if (f) { handsAt = performance.now(); written.add(f); } }, true);
      for (const type of ['pointerdown', 'keydown', 'wheel']) shell.el.addEventListener(type, (e) => { if (mine(e.target)) handsAt = performance.now(); }, { capture: true, passive: true });
      /** Why the view is left as it is, or '' when it may be changed. */
      function busy() {
        if (document.querySelector('dialog[open]')) return 'dialog';
        for (const f of written) { if (!f.isConnected) written.delete(f); else if (f.closest('.CodeMirror') || valueOf(f) !== (first.get(f) || '')) return 'written'; }
        const at = document.activeElement; if (at && at.matches && mine(at) && at.matches('input:not([type=checkbox]), textarea, [contenteditable]') && valueOf(/** @type {any} */ (at))) return 'written';
        if (shell.active && shell.active.begun && shell.active.begun()) return 'begun';
        return performance.now() - handsAt < tuning.hands ? 'hands' : '';
      }
      let moveTimer = 0; let movedAt = -Infinity;
      /** Goes to where a command is at work, the last one of several. @param {any} e */
      function go(e) {
        clearTimeout(moveTimer);
        if (!follows() || !e.mode || !(e.writes || SEEN.test(e.command))) return;
        const left = tuning.move - (performance.now() - movedAt);
        if (left > 0) { moveTimer = window.setTimeout(() => go(e), left); return; }
        kept = !!busy(); if (kept) { say(); return; }
        movedAt = performance.now(); void show(e, false);
      }
      /** The mode and the dataset of an entry; `asked` by a press, which also points out what was changed. @param {any} e @param {boolean} asked */
      async function show(e, asked) {
        const list = store.get().datasets; const own = e.dataset && list.find((d) => d.id === e.dataset.id); const made = (e.made || []).map((x) => list.find((d) => d.id === x.id)).filter(Boolean)[0]; const ds = own || made;
        if (asked && !ds && !e.mode) { overlays.toast.show(t('ailog.show.none'), { kind: 'info' }); return; }
        if (asked && !ds && e.dataset) { overlays.toast.show(t('shell.link.missing', { name: e.dataset.name }), { kind: 'warn' }); return; }
        const mode = !own && made && asked ? openIn.modeFor('look', made) : e.mode || openIn.modeFor('look', ds);
        if (asked && own && e.focus && (mode === 'rita' || mode === 'bearbeta')) {
          await openIn.open(ctx, own.id, e.changed && e.changed.unit === 'objects' ? { openElement: { datasetId: own.id, id: e.focus[0], ids: e.focus } } : openIn.isLayer(own) || own.kind === 'plan' ? {} : { openRow: { datasetId: own.id, rowid: e.focus[0] } }, mode === 'rita' ? 'draw' : 'look'); return;
        }
        // A panel laid over the workspace would hide what is shown.
        shell.closeSheets(); if (ds && store.get().selectedId !== ds.id) store.set({ selectedId: ds.id });
        if (store.get().mode !== mode) await shell.activate(mode);
      }
      draw();
      recall();
      return { el, tuning, busy, show, stop: stopNow, draw, follows, setFollow, spoken };
    }
    return { create, whoOf, changedWords, follows, setFollow };
  });
})();
