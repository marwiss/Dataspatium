// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Fortsätt från en tidigare loggbok (P-2006), a section of Loggbok in Bearbeta: another model of the building in the app, or a logbook that was handed over, is
 * compared with the model shown (data/logbook-follow). Its events can be carried over, with the files that lie beside it, and what is new, gone or of another type
 * can be entered as events on the day the person gives. Nothing is chosen beforehand, and all of it becomes steps in Ändringar, as many as a change set holds.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-follow', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'ui/bearbeta/log-timeline', 'data/log-events', 'data/log-files', 'data/datasets', 'data/model', 'platform/files', 'platform/digest', 'ai/model-ops'], (base, basic, overlays, opForm, logTimeline, logEvents, logFiles, datasets, model, files, digest, modelOps) => {
    const { h, t, i18n, replace } = base; const MOST = 200;
    /** The files of a container by their sums, for the sums asked for. @param {Uint8Array} bytes @param {Set<string>} sums @returns {Promise<Map<string, {name: string, bytes: Uint8Array}>>} */
    async function inside(bytes, sums) {
      const out = new Map(); if (!sums.size || bytes[0] !== 0x50 || bytes[1] !== 0x4B) return out;
      const got = await D.require('platform/storage/zip').readZip(bytes, { filter: (/** @type {any} */ e) => !/\.(json|rdf|csv|ifc)$/i.test(e.name) && e.originalSize <= logFiles.MOST });
      for (const [name, own] of Object.entries(got)) { const sum = await digest.sha256Hex(own); if (sums.has(sum)) out.set(sum, { name: String(name.split('/').pop()), bytes: own }); }
      return out;
    }
    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], mark?: (ids: number[]) => void}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), models: /** @type {Array<{id: string, name: string}>} */ ([]), chosen: '', busy: false, error: '', source: /** @type {any} */ (null), now: /** @type {any} */ (null),
        events: /** @type {Set<string>} */ (new Set()), days: /** @type {Map<string, string>} */ (new Map()), rows: /** @type {Set<string>} */ (new Set()), found: /** @type {any} */ (null), said: '' };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-follow': '' }); let turn = 0; const own = () => D.require('data/logbook-follow'); const id = () => (options.datasetId ? options.datasetId() : ''); const ops = () => (options.ops ? options.ops() : []); const can = () => !!options.addAll && !!s.read && !s.read.old;
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.now = null;
        try { const list = await datasets.list(); if (my !== turn || s.gone) return; s.models = list.filter((/** @type {any} */ d) => d.id !== id() && model.isModel(d) && !model.isDxf(d)).map((/** @type {any} */ d) => ({ id: d.id, name: d.name })); } catch (err) { D.log('log-follow', err); }
        if (s.source) await look(); else render();
      }
      /** What the earlier one says against the model shown. */
      async function look() {
        const my = turn; s.busy = true; s.error = ''; render();
        try { const now = s.now || await D.ensure(['analysera'], () => own().gather(id())); if (my !== turn || s.gone) return; s.now = now; find(); } catch (err) { if (my !== turn) return; s.error = String((err && err.message) || err); }
        s.busy = false; render();
      }
      function find() {
        const from = s.source; s.found = Object.assign({ changes: own().proposals(from.parts, s.now, s.read, ops()) }, { carried: own().carry(from.events, from.parts, s.now, s.read, ops()) });
        const keys = new Set(s.found.carried.list.map((/** @type {any} */ x) => x.key)); const rows = new Set(s.found.changes.list.map((/** @type {any} */ x) => x.key)); s.events = new Set(Array.from(s.events).filter((k) => keys.has(k))); s.rows = new Set(Array.from(s.rows).filter((k) => rows.has(k)));
      }
      const start = (/** @type {any} */ source) => { s.source = source; s.events = new Set(); s.rows = new Set(); s.days = new Map(); s.found = null; s.said = ''; };
      /** Another model in the app. @param {string} from */
      async function fromModel(from) {
        s.chosen = from; start(null); if (!from) { render(); return; } s.busy = true; s.error = ''; render();
        try {
          const file = await model.original(from); if (!file) throw new Error(t('model.structure.nofile'));
          const [had, parts] = await Promise.all([logEvents.load(file.bytes), D.ensure(['analysera'], () => own().gather(from))]); if (s.gone || s.chosen !== from) return;
          start({ name: (s.models.find((x) => x.id === from) || { name: '' }).name, date: '', parts: parts.parts, events: logEvents.done(had), files: async (/** @type {Set<string>} */ sums) => { const out = new Map(); for (const sum of sums) { const f = await logFiles.get(from, sum); if (f) out.set(sum, f); } return out; } });
        } catch (err) { s.busy = false; s.error = String((err && err.message) || err); render(); return; }
        await look();
      }
      /** A logbook handed over: its container or its data file. @param {File} file */
      async function fromFile(file) {
        s.chosen = ''; start(null); s.busy = true; s.error = ''; render();
        try {
          const got = await D.ensure(['analysera'], () => D.require('analysis/logbook').readEarlier(file)); if (s.gone) return;
          start({ name: got.name || file.name, date: got.date, parts: own().partsOf(got), events: own().eventsFrom(got.events), files: async (/** @type {Set<string>} */ sums) => inside(new Uint8Array(await file.arrayBuffer()), sums) });
        } catch (err) { s.busy = false; s.error = String((err && err.message) || err); render(); return; }
        await look();
      }
      /** What is chosen becomes steps, with the files of the events that go. @returns {Promise<boolean>} */
      async function go() {
        if (s.busy || !s.found) return false; s.busy = true; s.error = ''; s.said = ''; render();
        try {
          const carried = s.found.carried.list.filter((/** @type {any} */ x) => s.events.has(x.key)).map((/** @type {any} */ x) => x.events);
          const events = carried.concat(s.found.changes.list.filter((/** @type {any} */ x) => s.rows.has(x.key)).flatMap((/** @type {any} */ x) => own().eventsOf(x, s.days.get(x.key) || '', s.now))); if (!events.length) throw new Error(t('logbook.follow.err.none'));
          const { steps, n } = own().fitting(s.read, ops(), events, modelOps.LIMITS.max_steps); if (!n) throw new Error(t('logbook.follow.err.room'));
          const sums = new Set(events.slice(0, n).flatMap((/** @type {any} */ e) => (e.documents || []).map((/** @type {any} */ d) => d.sum)).filter(Boolean)); const kept = sums.size ? await s.source.files(sums) : new Map();
          const error = await logFiles.within(id(), Array.from(kept.values()), async () => { const out = options.addAll ? await options.addAll(steps) : null; return !out || out.refused ? (out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps')) : ''; });
          if (error) throw new Error(error); s.busy = false; s.said = [t('logbook.follow.done', { n }), events.length > n ? t('logbook.follow.more', { n: events.length - n }) : '', sums.size > kept.size ? t('logbook.follow.nofiles', { n: sums.size - kept.size }) : ''].filter(Boolean).join(' ');
          find(); render(); overlays.toast.show(t('logbook.follow.done', { n }), { kind: 'ok' }); return true;
        } catch (err) { s.busy = false; s.error = String((err && err.message) || err); render(); return false; }
      }
      const tick = (/** @type {Set<string>} */ set, /** @type {string} */ key, /** @type {string} */ label, /** @type {Record<string, any>} */ attrs) => { const box = /** @type {HTMLInputElement} */ (h('input', Object.assign({ type: 'checkbox', 'aria-label': label }, attrs))); box.checked = set.has(key); box.addEventListener('change', () => { if (box.checked) set.add(key); else set.delete(key); s.error = ''; }); return box; };
      const table = (/** @type {string} */ key, /** @type {string[]} */ heads, /** @type {any[]} */ rows) => h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table dm-check-table', ['data-log-follow-' + key]: String(rows.length) }, h('thead', null, h('tr', null, heads.map((x) => h('th', { scope: 'col', text: x ? t(x) : '' })))), h('tbody', null, rows.slice(0, MOST))));
      const more = (/** @type {number} */ n) => (n > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(n - MOST) }) }) : null);
      const all = (/** @type {Set<string>} */ set, /** @type {any[]} */ list, /** @type {string} */ key) => basic.button({ label: t(set.size === list.length ? 'logbook.follow.nothing' : 'logbook.follow.all'), size: 'sm', variant: 'ghost', title: t('logbook.follow.all.tip'), ['data-log-follow-all-' + key]: '', onClick: () => { if (set.size === list.length) set.clear(); else for (const x of list) set.add(x.key); render(); } });
      function dayField(/** @type {any} */ p) {
        const input = /** @type {any} */ (h('dm-input', { type: 'date', 'aria-label': t('logbook.event.col.day'), title: t('logbook.follow.day.tip'), 'data-log-follow-day': p.key })); input.value = s.days.get(p.key) || '';
        // A day given means that the row goes along.
        const keep = () => { const v = String(input.value || ''); s.days.set(p.key, v); if (v && !s.rows.has(p.key)) { s.rows.add(p.key); const box = /** @type {HTMLInputElement|null} */ (input.closest('tr').querySelector('input[type="checkbox"]')); if (box) box.checked = true; } }; input.addEventListener('input', keep); input.addEventListener('change', keep); return input;
      }
      function foundEl() {
        const { changes, carried } = s.found; const said = (/** @type {string} */ key, /** @type {any} */ p) => h('p', { class: 'dm-help dm-small', text: t(key, p) });
        const gone = (/** @type {string[]} */ list) => (list.length ? h('span', { class: 'dm-muted', 'data-tip': i18n.listOf(list, 5), text: ' ' + t('logbook.follow.goneshort', { n: list.length }) }) : null);
        return [h('p', { class: changes.shared ? 'dm-small' : 'dm-warn dm-small', 'data-log-follow-shared': String(changes.shared), text: changes.shared ? t('logbook.follow.shared', { n: changes.shared, name: s.source.name }) : t('logbook.changes.other') }),
          changes.shared ? h('strong', { class: 'dm-small', text: t('logbook.follow.events') }) : null,
          !changes.shared ? null : carried.list.length ? [table('events', ['', 'logbook.event.col.day', 'logbook.event.col.kind', 'logbook.event.col.name'], carried.list.map((/** @type {any} */ x) => h('tr', { 'data-log-follow-event': x.key }, h('td', null, tick(s.events, x.key, x.events.name, {})), h('td', { text: logTimeline.days(x.event) }), h('td', { text: logEvents.kindText(x.event.kind) }), h('td', { 'data-tip': x.event.about || null }, x.events.name, gone(x.gone), x.event.plan ? h('span', { class: 'dm-muted', 'data-log-follow-plan': x.task ? 'plan' : 'diary', text: ' ' + t(x.task ? 'logbook.follow.inplan' : 'logbook.follow.indiary') }) : null)))), more(carried.list.length), h('div', { class: 'dm-row-wrap' }, all(s.events, carried.list, 'events'))] : said('logbook.follow.noevents', {}),
          changes.shared && carried.had ? said('logbook.follow.had', { n: carried.had }) : null, changes.shared && carried.undated ? said('logbook.follow.undated', { n: carried.undated }) : null,
          changes.shared ? h('strong', { class: 'dm-small', text: t('logbook.follow.changes') }) : null,
          !changes.shared ? null : changes.list.length ? [said('logbook.follow.changes.help', {}), table('changes', ['', 'logbook.event.col.what', 'logbook.event.col.day'], changes.list.map((/** @type {any} */ p) => { const words = own().proposalText(p); const ids = p.parts.map((/** @type {any} */ x) => x.id).filter(Number.isInteger);
            return h('tr', { 'data-log-follow-change': p.kind }, h('td', null, tick(s.rows, p.key, words, {})), h('td', null, ids.length && p.kind !== 'REMOVAL' ? h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('logbook.event.pick.tip'), onClick: () => { if (options.mark) options.mark(ids); }, text: words }) : words), h('td', null, dayField(p))); })), more(changes.list.length)] : said('logbook.follow.nochanges', {})];
      }
      function render() {
        if (s.gone) return; if (!s.read) { replace(el); return; } if (s.read.old) { replace(el, h('p', { class: 'dm-help dm-small', 'data-log-follow-old': '', text: t('logbook.event.err.old') })); return; } if (!can()) { replace(el); return; }
        const some = s.found && s.found.changes.shared && (s.found.carried.list.length || s.found.changes.list.length);
        replace(el, h('p', { class: 'dm-help dm-small', text: t('logbook.follow.help') }), h('div', { class: 'dm-row-wrap' },
          s.models.length ? basic.select(t('logbook.follow.model'), [{ value: '', label: t('logbook.follow.model.none') }].concat(s.models.map((x) => ({ value: x.id, label: x.name }))), s.chosen, (/** @type {string} */ v) => { void fromModel(v); }, { inline: '', title: t('logbook.follow.model.tip'), 'data-log-follow-model': '' }) : null,
          basic.button({ label: t('logbook.follow.file'), icon: 'upload', size: 'sm', title: t('logbook.earlier.pick.tip'), 'data-log-follow-file': '', onClick: async () => { const [f] = await files.pick({ accept: '.icdd,.zip,.json' }); if (f) await fromFile(f); } })),
        s.busy ? h('dm-progress', { indeterminate: true, label: t('logbook.follow.reading') }) : null, s.found && !s.busy ? foundEl() : null, s.said ? h('p', { class: 'dm-small', role: 'status', 'data-log-follow-said': '', text: s.said }) : null, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-follow-error': '', text: s.error }) : null,
        some && !s.busy ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('logbook.follow.go'), icon: 'plus', size: 'sm', title: t('logbook.follow.go.tip'), 'data-log-follow-go': '', onClick: () => { void go(); } })) : null);
      }
      return { el, state: s, show, render, fromModel, fromFile, go, destroy: () => { s.gone = true; turn++; } };
    }
    return { id: 'follow', title: 'logbook.follow.title', create, inside };
  });
})();
