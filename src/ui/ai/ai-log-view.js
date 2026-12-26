// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The log of what an AI does, in the log at the window's bottom (P-2839): a row for each command with when, who, what, where, how it
 * went and what it changed; unfolded, its arguments and the error. From the row the person goes there (Visa) or takes it back (Ångra).
 * The log is saved as a file through the review before sharing and is emptied only here, by the person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/ai/ai-log-view', ['ui/base', 'ui/basic', 'ui/overlays', 'data/ai-log', 'data/ai-marks', 'ui/ai/ai-work', 'platform/files'], (base, basic, overlays, log, marks, work, files) => {
    const { h, t, replace, i18n } = base;
    const PAGE = 100;
    const TONE = { done: 'ok', error: 'error', refused: 'warn', stopped: 'warn', running: 'info', lost: 'warn' };
    const stateOf = (e) => (e.undone ? 'undone' : e.asking ? 'asking' : e.state);
    const pad = (n) => String(n).padStart(2, '0');
    const time = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
    const placeOf = (e) => [e.mode ? t('mode.' + e.mode) : '', e.dataset ? e.dataset.name : ''].filter(Boolean).join(' · ');
    /** What an entry changed, made and reached, in words. @param {any} e */
    function effect(e) {
      const out = []; const c = work.changedWords(e.changed); if (c) out.push(c);
      if ((e.made || []).length) out.push(t('ailog.made', { names: i18n.listOf(e.made.map((x) => x.name), 3) }));
      if ((e.touched || []).length) out.push(t('ailog.touched', { names: i18n.listOf(e.touched.map((x) => x.name), 3) }));
      if (e.image) out.push(e.image.sent ? t(e.image.photo ? 'ailog.image.photo' : 'ailog.image', { width: i18n.formatNumber(e.image.width), height: i18n.formatNumber(e.image.height), names: e.image.datasets.join(', ') }) : e.state === 'running' ? '' : t('ailog.image.not'));
      return out.filter(Boolean).length ? out.filter(Boolean).join('; ') : e.writes ? (e.state === 'done' ? t('ailog.changed.none') : '') : t('ailog.read');
    }

    /** @param {any} shell */
    function create(shell) {
      let limit = PAGE; let entries = /** @type {any[]} */ ([]); let total = 0; let dropped = /** @type {any} */ (null); let shown = false; let timer = 0;
      const open = new Set(); const openSent = new Set(); const rows = new Map();
      const listEl = h('ol', { class: 'dm-ailog-list', 'aria-label': t('ailog.title') }); const foot = h('div', { class: 'dm-ailog-foot' });
      const follow = /** @type {any} */ (h('dm-switch', { label: t('ailog.follow'), title: t('ailog.follow.tip'), 'data-ai-follow': '' }));
      follow.checked = work.follows(); follow.addEventListener('change', () => { work.setFollow(!!follow.checked); });
      const marked = h('div', { class: 'dm-ailog-marked', hidden: true }, basic.button({ label: t('ailog.marks.clear'), title: t('ailog.marks.clear.tip'), icon: 'x', size: 'sm', 'data-ai-log-unmark': '', onClick: () => marks.clear() }));
      const seeMarks = () => { marked.hidden = !marks.ids().length; }; seeMarks(); const unmark = marks.subscribe(() => { if (shell.leftPage()) unmark(); else seeMarks(); });
      const el = h('div', { class: 'dm-ailog', 'data-ai-log': '' }, marked, listEl, foot);

      const list = (/** @type {any[]} */ rows_) => h('dl', { class: 'dm-ailog-more' }, rows_.filter(Boolean).map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }))));
      /** What a row holds: in the app's words first, and the command with its arguments as they were sent under Fler alternativ (P-3117). @param {any} e @returns {HTMLElement[]} */
      function unfolded(e) {
        const sent = [[t('ailog.command'), e.command + (e.operation ? ' · ' + e.operation : '')], ...e.args.filter((/** @type {any} */ x) => !(e.steps && x[0] === 'note'))]; const note = e.steps && e.args.find((/** @type {any} */ x) => x[0] === 'note');
        return [list([[t('ailog.when'), i18n.formatDateTime(e.at) + (e.live ? '' : ' · ' + t('ailog.ms', { s: i18n.formatNumber(e.ms / 1000, { maximumFractionDigits: 1 }) }))],
          e.steps && e.steps.length > 1 ? [t('ailog.steps'), e.steps.map((/** @type {string} */ s, /** @type {number} */ i) => `${i + 1}. ${s}`).join('\n')] : null, note ? [t('approve.arg.note'), note[1]] : null,
          e.approved === null ? null : [t('ailog.approved'), t(e.approved ? 'common.yes' : 'common.no')], e.error ? [t('common.error'), e.error] : null, e.held ? [t('ailog.held'), e.held] : null]),
        h('details', { class: 'dm-more', 'data-ai-sent': '', open: openSent.has(e.id) ? '' : null, ontoggle: (/** @type {any} */ ev) => { if (ev.target.open) openSent.add(e.id); else openSent.delete(e.id); } }, h('summary', { text: t('common.more') }), list(sent))];
      }
      function row(e) {
        const state = stateOf(e); const parts = effect(e);
        const undo = !e.undone && e.state === 'done' && (e.undo || (e.made || []).length) && lastOf(e);
        const li = h('li', { class: 'dm-ailog-row', 'data-ai-entry': e.command, 'data-state': state, 'data-writes': String(!!e.writes), 'data-nested': e.parent ? '' : null },
          h('details', { open: open.has(e.id) ? '' : null, ontoggle: (ev) => { if (ev.target.open) open.add(e.id); else open.delete(e.id); } },
            h('summary', {}, h('time', { datetime: e.at, text: time(e.at) }), h('dm-badge', { kind: state === 'undone' ? 'warn' : TONE[e.state], text: t('ailog.state.' + state) }),
              h('span', { class: 'dm-ailog-what' }, h('strong', { text: e.title }), h('span', { class: 'dm-muted', text: [placeOf(e), work.whoOf(e.by)].filter(Boolean).join(' · ') })),
              h('span', { class: 'dm-ailog-effect', text: parts })),
            ...unfolded(e)),
          h('span', { class: 'dm-ailog-acts' },
            e.dataset || (e.made || []).length || e.mode ? basic.button({ label: t('ailog.show'), title: t('ailog.show.tip'), icon: 'eye', size: 'sm', variant: 'ghost', 'data-ai-show': '', onClick: () => shell.aiWork.show(e, true).catch((err) => overlays.failed(shell, err)) }) : null,
            undo ? basic.button({ label: t(e.undo ? 'common.undo' : 'ailog.trash'), title: t(e.undo ? 'ailog.undo.tip' : 'ailog.trash.tip'), icon: e.undo ? 'undo-2' : 'trash-2', size: 'sm', variant: 'ghost', 'data-ai-undo': '', onClick: () => takeBack(e) }) : null));
        return li;
      }
      /** Only the last change of a dataset can be taken back; what was made can always go to the trash. */
      const lastOf = (e) => !e.undo || !e.dataset || (entries.find((x) => x.undo && !x.undone && x.dataset && x.dataset.id === e.dataset.id) || e).id === e.id;
      async function takeBack(e) {
        try {
          if (await log.undo(e)) { shell.log(t('ailog.line.undone', { what: e.title }), 'ok'); overlays.toast.show(t('ailog.undone', { what: e.title }), { kind: 'ok' }); } else overlays.toast.show(t('ailog.undo.late'), { kind: 'info', timeout: 9000 });
        } catch (err) { overlays.failed(shell, err); }
        await read();
      }
      function draw() {
        const keep = document.activeElement && listEl.contains(document.activeElement) ? document.activeElement.closest('li') : null; const at = keep && [...rows].find(([, x]) => x.li === keep);
        const seen = new Set(); let before = listEl.firstChild;
        for (const e of entries) {
          const mark = JSON.stringify([stateOf(e), e.title, e.changed, e.image, e.made, e.touched, !!e.undo && lastOf(e), e.ms]); seen.add(e.id); let had = rows.get(e.id);
          if (!had || had.mark !== mark) { const li = row(e); if (had) { if (before === had.li) before = li; had.li.replaceWith(li); } had = { li, mark }; rows.set(e.id, had); }
          if (had.li !== before) listEl.insertBefore(had.li, before); else before = before.nextSibling;
        }
        for (const [id, x] of rows) if (!seen.has(id)) { x.li.remove(); rows.delete(id); }
        if (at && !keep.isConnected && rows.has(at[0])) { const b = rows.get(at[0]).li.querySelector('summary'); if (b) b.focus(); }
        replace(foot, !entries.length ? h('p', { class: 'dm-help dm-small', text: t('ailog.empty') }) : null,
          total > entries.length ? basic.button({ label: t('ailog.more', { n: i18n.formatNumber(total - entries.length) }), title: t('ailog.more.tip'), size: 'sm', 'data-ai-log-more': '', onClick: () => { limit += PAGE; void read(); } }) : null,
          dropped ? h('p', { class: dropped.wrote ? 'dm-warn dm-small' : 'dm-help dm-small', 'data-ai-log-dropped': '', text: t('ailog.dropped', { read: i18n.formatNumber(dropped.read), wrote: i18n.formatNumber(dropped.wrote), until: i18n.formatDateTime(dropped.until) }) }) : null);
      }
      async function read() { clearTimeout(timer); timer = 0; const got = await log.list(limit); entries = got.entries; total = got.total; dropped = got.dropped; if (shown) draw(); }
      const unlog = log.subscribe((type) => { if (type === 'far') return; if (shell.leftPage()) { unlog(); clearTimeout(timer); return; } if (shown && !timer) timer = window.setTimeout(() => { read().catch((err) => D.log('ai-log', err)); }, 250); });

      /** The whole log as a file, once its texts have been through the review (personal data masked unless the person keeps it). */
      async function saveFile() {
        const all = (await log.list()).entries.reverse();
        const cell = (v) => { let s = String(v === null || v === undefined ? '' : v); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
        const head = ['time', 'way', 'program', 'command', 'operation', 'what', 'mode', 'dataset', 'arguments', 'writes', 'approved', 'state', 'error', 'added', 'changed', 'removed', 'made', 'undone', 'seconds', 'picture'];
        const lines = all.map((e) => [e.at, e.by.way, e.by.name, e.command, e.operation, e.title, e.mode, e.dataset && e.dataset.name, e.args.map(([k, v]) => k + ': ' + v).join('; '), e.writes, e.approved, e.undone ? 'undone' : e.state, e.error, e.changed && e.changed.added, e.changed && e.changed.changed, e.changed && e.changed.removed, (e.made || []).map((x) => x.name).join(', '), e.undone, e.ms / 1000, e.image ? [e.image.sent ? 'sent' : 'not sent', e.image.photo ? 'photo or page' : 'drawn', e.image.width + 'x' + e.image.height, e.image.datasets.join(', ')].join(' ') : ''].map(cell).join(';'));
        const out = await D.ensure(['share'], () => D.require('ui/share/issue-review').issue(null, { help: t('ailog.save.help'), texts: { log: lines.join('\r\n') } }));
        if (!out) return false;
        files.download(new Blob(['\ufeff' + head.join(';') + '\r\n' + out.texts.log + '\r\n'], { type: 'text/csv;charset=utf-8' }), t('ailog.file') + '.csv');
        return true;
      }
      async function empty() {
        if (!(await overlays.dialog.confirm(t('ailog.clear.text'), { title: t('ailog.clear'), okLabel: t('ailog.clear'), danger: true }))) return;
        await log.clear(); limit = PAGE; open.clear(); openSent.clear(); await read();
      }
      const tools = [follow, basic.button({ label: t('ailog.save'), title: t('ailog.save.tip'), icon: 'download', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-ai-log-save': '', onClick: () => saveFile().catch((err) => overlays.failed(shell, err)) }),
        basic.button({ label: t('ailog.clear'), title: t('ailog.clear.tip'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-ai-log-clear': '', onClick: () => { void empty(); } })];
      return { el, tools, read, saveFile, setShown(on) { shown = !!on; if (shown) { follow.checked = work.follows(); return read(); } return Promise.resolve(); } };
    }
    return { create };
  });
})();
