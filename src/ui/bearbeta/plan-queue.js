// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Äldre planer* (P-1060): the older plans of the workspace in one list, each with the step it stands at, what waits for an answer,
 * its documents and its reviewer, and what lies wrong to its neighbours (data/plan-progress). From here a plan is opened, plans are
 * made out of a table's rows, and the areas of the plan maps are looked for in the plans chosen, one plan at a time, until the person
 * stops it. What is found is approved in each plan, never here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-queue', ['ui/base', 'ui/basic', 'data/datasets', 'data/plan-progress', 'data/plan-exchange'], (base, basic, datasets, progress, exchange) => {
    const { h, t, i18n, replace } = base;
    /** Rows of a table shown to choose among at once. */
    const SHOWN = 200;
    const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const square = (v) => t('planfind.area', { m2: i18n.formatNumber(v, { maximumFractionDigits: 0 }) });

    /** The list in a dialog; settled when it is closed. @param {any} ctx shell context @returns {Promise<any>} */
    function open(ctx) {
      const { ui, shell, store } = ctx;
      const s = { plans: /** @type {any[]} */ ([]), near: /** @type {any[]} */ ([]), chosen: new Set(), reading: true, busy: /** @type {AbortController|null} */ (null), at: '', part: 0, from: false, table: '', by: /** @type {Record<string, string>} */ ({}), columns: /** @type {any[]} */ ([]), rows: /** @type {any[]} */ ([]), picked: new Set(), kind: 'old', words: '', kommunkod: '', places: /** @type {any[]} */ ([]) };
      const el = h('div', { class: 'dm-stack', 'data-plan-queue': '' }); let gone = false; let turn = 0; let finish = /** @type {(v?: any) => void} */ (() => {});
      const failed = (err) => { const m = String((err && err.message) || err); D.log('plan-queue', err); shell.log(m, 'error'); ui.toast.show(m, { kind: 'error', timeout: 9000 }); };
      const guard = (fn) => () => { Promise.resolve().then(fn).catch(failed); };
      const button = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('planlist.' + id), icon, size: 'sm', title: t('planlist.' + id), ['data-planlist-' + id]: '', onClick: guard(on) }, more));
      const say = (key, params, attr = key) => h('p', { class: 'dm-help dm-small', 'data-planlist-note': attr, text: t('planlist.' + key, params) });

      /** The plans read again, one after another, and how they lie to each other and to the workspace's other plans in force. */
      async function read() {
        const my = ++turn; s.reading = true; draw(); const all = (await datasets.list()).filter((d) => d.kind === 'plan' && d.plan && d.plan.slag === 'detaljplan' && String(d.plan.status) === 'laga kraft'); const plans = []; const others = []; let drawnAt = performance.now();
        for (const d of all) { try {
          // A plan opened only to be read is let go of again: each open one has an engine and a worker of its own (P-1291).
          const was = datasets.isOpen(d.id); const p = await progress.read(d.id); if (!was && store.get().selectedId !== d.id && !datasets.holds(d.id) && !datasets.changing(d.id)) datasets.close(d.id); if (my !== turn || gone) return;
          if (progress.isOld(d)) { plans.push(p); s.plans = plans.slice(); if (plans.length === 1 || performance.now() - drawnAt > 300) { draw(); drawnAt = performance.now(); } } else others.push(p); } catch (err) { D.log('plan-queue', err); } }
        s.plans = plans; const near = await progress.neighbours(plans.concat(others)); if (my !== turn || gone) return;
        const mine = new Set(plans.map((p) => p.id)); s.near = near.filter((x) => mine.has(x.a.id) || mine.has(x.b.id)); s.reading = false; for (const id of Array.from(s.chosen)) if (!mine.has(id)) s.chosen.delete(id); draw();
      }
      /** What a pair of plans means for one of them. */
      function nearLine(x, id) {
        const me = x.a.id === id; const other = me ? x.b : x.a; const kind = x.rough ? 'rough.' + x.kind : x.kind !== 'overlap' ? x.kind : !(x.a.day && x.b.day && x.a.day !== x.b.day) ? 'overlap' : me ? 'replaced' : 'replaces';
        return h('p', { class: 'dm-small' + (kind === 'replaced' || kind === 'replaces' || x.rough ? '' : ' dm-warn'), 'data-planlist-near': kind, text: t('planlist.' + kind, { name: other.name, day: other.day, area: square(x.area), share: i18n.formatNumber(Math.max(1, Math.round(x.share * 100))), m: i18n.formatNumber(x.distance, { minimumFractionDigits: 1, maximumFractionDigits: kind === 'gap' ? 2 : 1 }) }) });
      }
      async function show(id) { finish(); store.set({ selectedId: id }); await shell.activate('bearbeta'); }
      function planItem(p) {
        const next = progress.next(p); const st = next ? progress.stateOf(next, p) : null; const asks = progress.questions(p); const papers = exchange.writeDecisionDocuments(p.info).length + (exchange.writeDescription(p.info) ? 1 : 0); const box = /** @type {any} */ (h('input', { type: 'checkbox', 'aria-label': t('planlist.choose', { name: p.name }), 'data-planlist-choose': p.id }));
        box.checked = s.chosen.has(p.id); box.disabled = !!s.busy; box.addEventListener('change', () => { if (box.checked) s.chosen.add(p.id); else s.chosen.delete(p.id); draw(); });
        const facts = [p.info.beteckning, p.info.typ ? big(String(p.info.typ)) : '', progress.dayOf(p.info)].filter(Boolean).join(' · ');
        return h('div', { class: 'dm-stack-xs', 'data-planlist-plan': p.id, 'data-step': next || 'done' },
          h('div', { class: 'dm-row' }, box, h('button', { type: 'button', class: 'dm-list-item dm-grow', 'data-planlist-open': p.id, 'data-tip': t('planlist.open'), onclick: guard(() => show(p.id)) }, h('span', { class: 'dm-list-main' }, h('span', { text: p.name }), facts ? h('span', { class: 'dm-list-sub', text: facts }) : null,
            h('span', { class: 'dm-list-sub', 'data-planlist-step': '', text: next ? t('planlist.step', { i: progress.STEPS.indexOf(next) + 1, all: progress.STEPS.length, name: t('plandig.step.' + next) }) + (st && st.text ? ': ' + st.text : '') : t('planlist.finished') }),
            h('span', { class: 'dm-list-sub', text: [t('planlist.papers', { n: papers }), p.notes.reviewer ? t('planlist.reviewer', { name: p.notes.reviewer }) : t('planlist.noreviewer')].join(' · ') })),
          asks ? h('dm-badge', { kind: 'warn', text: t('planlist.questions', { n: asks }), 'data-planlist-asks': String(asks) }) : null)),
          ...s.near.filter((x) => x.a.id === p.id || x.b.id === p.id).map((x) => nearLine(x, p.id)));
      }

      // ---- the machine, one plan at a time ----
      async function machine() {
        const ids = s.plans.map((p) => p.id).filter((id) => s.chosen.has(id)); if (!ids.length || s.busy) return; const stop = new AbortController(); s.busy = stop; draw();
        try {
          const got = await progress.run(ids, { signal: stop.signal, onStep: (x) => { s.at = (s.plans.find((p) => p.id === x.id) || { name: '' }).name; s.part = x.at / x.all; draw(); } }); const nameOf = (id) => (s.plans.find((p) => p.id === id) || { name: id }).name;
          for (const x of got.failed) shell.log(`${nameOf(x.id)}: ${x.error}`, 'error');
          const said = [t(got.stopped ? 'planlist.stopped' : 'planlist.ran', { n: got.done.length }), got.none.length ? t('planlist.nosheet', { n: got.none.length }) : '', got.failed.length ? t('planlist.failed', { n: got.failed.length }) : ''].filter(Boolean).join(' '); const kind = got.failed.length ? 'warn' : 'ok'; shell.log(said, kind); if (!gone) ui.toast.show(said, { kind, timeout: 9000 });
        } finally { s.busy = null; s.at = ''; if (!gone) await read(); }
      }

      // ---- plans out of a table ----
      const tables = () => (store.get().datasets || []).filter((d) => !d.trashed && (!d.kind || d.kind === 'table') && d.rowCount > 0);
      async function table(id) {
        s.table = id; s.picked.clear(); s.rows = []; s.columns = id ? await datasets.columns(id) : []; s.by = progress.guess(s.columns); if (!s.by.typ) s.kind = 'all'; await listed();
      }
      async function listed() { const id = s.table; const rows = id && (s.by.beteckning || s.by.namn) ? await progress.listed(id, s.by) : []; if (gone || id !== s.table) return; s.rows = rows; s.picked.clear(); draw(); }
      const matching = () => { const w = s.words.toLowerCase().trim(); return s.rows.filter((r) => (s.kind === 'all' || (s.kind === 'old' ? r.typ && r.typ !== 'detaljplan' : r.typ === s.kind)) && (!w || (r.beteckning + ' ' + r.namn).toLowerCase().includes(w))); };
      const select = (attr, label, options, value, change) => { const x = /** @type {any} */ (h('dm-select', { label, ['data-planlist-' + attr]: '' })); x.options = options; x.value = value; x.addEventListener('change', () => { Promise.resolve(change(x.value)).catch(failed); }); return x; };
      async function make() {
        const list = s.rows.filter((r) => s.picked.has(r)); if (!list.length || s.busy) return; const stop = new AbortController(); s.busy = stop; s.part = 0; draw();
        try {
          const got = await progress.make(list, { kommunkod: s.kommunkod, signal: stop.signal, onStep: (n, all) => { s.part = n / all; draw(); } }); await shell.reloadDatasets();
          const said = [t('planlist.made', { n: got.made.length }), got.had.length ? t('planlist.had', { n: got.had.length }) : ''].filter(Boolean).join(' '); shell.log(said, 'ok'); if (!gone) ui.toast.show(said, { kind: 'ok', timeout: 7000 }); s.picked.clear(); s.from = false;
        } finally { s.busy = null; if (!gone) await read(); }
      }
      function tablePart() {
        const list = tables(); if (!list.length) return [say('notable')];
        const out = [say('table.note'), select('table', t('planlist.table'), [{ value: '', label: t('planlist.table.none') }].concat(list.map((d) => ({ value: d.id, label: d.name }))), s.table, table)]; if (!s.table) return out;
        out.push(h('div', { class: 'dm-row-wrap' }, ...progress.FIELDS.map((f) => select('col-' + f, t('planlist.col.' + f), [{ value: '', label: '–' }].concat(s.columns.map((c) => ({ value: c.name, label: c.label || c.name }))), s.by[f] || '', (v) => { s.by[f] = v; if (f === 'typ' && !v) s.kind = 'all'; return listed(); }))));
        if (!s.rows.length) { out.push(say('norows')); return out; }
        if (s.rows.unplaced) out.push(h('p', { class: 'dm-warn dm-small', 'data-planlist-unplaced': String(s.rows.unplaced), text: t('planlist.unplaced', { n: s.rows.unplaced }) }));
        const undated = s.rows.filter((r) => r.undated).length; if (undated) out.push(h('p', { class: 'dm-warn dm-small', 'data-planlist-undated': String(undated), text: t('planlist.undated.n', { n: undated }) }));
        const words = /** @type {any} */ (h('dm-input', { label: t('planlist.search'), type: 'search', 'data-planlist-search': '' })); words.value = s.words; words.addEventListener('input', () => { s.words = words.value; fill(); });
        out.push(h('div', { class: 'dm-row-wrap' }, words, select('kind', t('plan.field.typ'), [{ value: 'old', label: t('planlist.kind.old') }, { value: 'all', label: t('planlist.kind.all') }].concat(exchange.PLAN_TYPES.map((x) => ({ value: x, label: big(x) }))), s.kind, (v) => { s.kind = v; draw(); }),
          select('kommun', t('newplan.kommun'), [{ value: '', label: t('newplan.kommun.none') }].concat(s.places.map((m) => ({ value: m.code, label: `${m.name} (${m.code})` }))), s.kommunkod, (v) => { s.kommunkod = v; })));
        const box = h('div', { class: 'dm-stack-xs' }); const foot = h('div', { class: 'dm-row-wrap' });
        const count = () => replace(foot, button('make', 'plus', make, { label: t('planlist.make', { n: s.picked.size }), variant: 'primary', disabled: s.picked.size && s.picked.size <= progress.MOST && !s.busy ? null : true }), s.picked.size > progress.MOST ? h('span', { class: 'dm-warn dm-small', text: t('planlist.err.most', { n: progress.MOST }) }) : null);
        const fill = () => {
          const some = matching(); replace(box, say('matches', { n: some.length, all: s.rows.length }), ...some.slice(0, SHOWN).map((r) => { const c = /** @type {any} */ (h('input', { type: 'checkbox', 'data-planlist-row': r.beteckning || r.namn })); c.checked = s.picked.has(r); c.addEventListener('change', () => { if (c.checked) s.picked.add(r); else s.picked.delete(r); count(); }); return h('label', { class: 'dm-row dm-small' }, c, h('span', { text: [r.beteckning, r.namn, r.typ ? big(r.typ) : '', r.lagakraft, r.undated ? t('planlist.undated', { text: r.undated }) : ''].filter(Boolean).join(' · ') })); }), some.length > SHOWN ? say('more', { n: SHOWN }) : null);
        };
        fill(); count(); out.push(box, foot); return out;
      }

      function draw() {
        if (gone) return; const focus = /** @type {any} */ (document.activeElement); const held = focus && el.contains(focus) ? focus.closest('[data-planlist-choose], dm-button, dm-select') : null; const mark = held ? Array.from(held.attributes).find((a) => /^data-planlist-/.test(a.name)) : null;
        const parts = [say('note')]; const all = s.plans.length && s.plans.every((p) => s.chosen.has(p.id));
        if (s.plans.length) parts.push(h('div', { class: 'dm-list', 'data-planlist-plans': String(s.plans.length) }, ...s.plans.map(planItem))); else if (!s.reading) parts.push(say('none'));
        if (s.reading) parts.push(h('dm-progress', { indeterminate: true, said: true, label: t('planlist.reading') }));
        if (s.busy) { const bar = /** @type {any} */ (h('dm-progress', { said: true, label: s.at ? t('planlist.at', { name: s.at }) : t('planlist.making'), value: String(Math.round(s.part * 100)) })); parts.push(bar, h('div', { class: 'dm-row-wrap' }, button('stop', 'x', () => { if (s.busy) s.busy.abort(); }))); }
        else parts.push(h('div', { class: 'dm-row-wrap' }, s.plans.length ? button(all ? 'unchoose' : 'chooseall', all ? 'square' : 'square-check-big', () => { s.chosen = new Set(all ? [] : s.plans.map((p) => p.id)); draw(); }, { variant: 'ghost', 'data-planlist-all': '' }) : null,
          s.plans.length ? button('run', 'scan-line', machine, { title: t('planlist.run.tip'), disabled: s.chosen.size && !s.reading ? null : true }) : null, button('from', 'table', async () => { s.from = !s.from; draw(); if (s.from && !s.places.length) { s.places = await D.require('data/plan-new').municipalities(); draw(); } }, { pressed: s.from ? 'true' : 'false' })));
        if (s.from && !s.busy) parts.push(h('div', { class: 'dm-stack-sm', 'data-planlist-table-part': '' }, ...tablePart()));
        replace(el, ...parts);
        if (mark) { const again = /** @type {any} */ (el.querySelector(`[${mark.name}="${CSS.escape(mark.value)}"]`)); const to = again && (again.matches('input') ? again : again.querySelector('button, select')); if (to && !to.disabled) to.focus(); }
      }
      draw(); read().catch(failed);
      return ui.dialog.open({ title: t('planlist.title'), help: 'planer', size: 'lg', body: (/** @type {any} */ done) => { finish = done; return el; }, actions: [{ label: t('common.close'), value: null }] }).finally(() => { gone = true; turn++; if (s.busy) s.busy.abort(); });
    }
    return { open };
  });
})();
