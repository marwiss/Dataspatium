// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Trafikverkets brolista in Kontrollera (P-1109, data/bridge-list): every object of the model on a row with the 19 facts,
 * a cell filled in by itself and the facts of *Fyll i många* on all the objects shown, or on those marked in the model. What is filled
 * in is kept here until *Skriv i modellen* writes it in IFC's own places (data/bridge-places, P-1582), as one step that can be undone; what
 * found no place stays filled in and is told. A model that has the facts in a group of its own is read with it, and they can be moved to the places.
 * What cannot be right is told, a fact at a time. *Pröva med IDS* tries the model, with what is filled in, against an IDS of the
 * facts in IFC's places (data/bridge-ids), or the copy for Trafikverket against one of the group; either can be saved. That each object is tied to its facts is beyond IDS and is tried
 * here from the places, and *Exportera till Trafikverket* writes that copy, after the review before sharing. *Visa i modellen* marks the row's object, or all shown.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/bridge-list-card', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/table', 'ui/thing-words', 'data/bridge-list', 'data/bridge-places', 'data/bridge-ids', 'data/selection', 'platform/files', 'platform/storage/idb'], (base, basic, _collapsible, _table, things, list, places, bridgeIds, selection, files, idb) => {
    const { h, t, i18n, replace } = base;
    const SETTING = list.SETTING;
    /** The columns before the facts. */
    const LEAD = ['object', 'class', 'storey', 'missing'];
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** What is filled in and not yet handed over, by the model, while the page is open. @type {Map<string, Map<number, Record<string, string>>>} */
    const kept = new Map();
    /** What found no place at the last writing, by the model: the page is drawn anew when the model has changed, with a card of its own. @type {Map<string, any[]>} */
    const unplaced = new Map();
    /** The group that each model's facts were moved from: what found no place is still there. @type {Map<string, string>} */
    const moved = new Map();
    /** The card last drawn of each model, which is told when a writing begun in the one before it is done. @type {Map<string, (rows: any[], from: string) => void>} */
    const latest = new Map();
    /** The models whose list has been read: it is there again when the person comes back from Ändringar. @type {Set<string>} */
    const used = new Set();
    /** The try with an IDS that is going on, by the model, and the card it was begun in: one drawn in that card's place asks anew. @type {Map<string, {card: any, of: string}>} */
    const trying = new Map();

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    function create(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'bridge-list' });
      const s = { rows: /** @type {any[]|null} */ (null), writes: true, from: '', classes: /** @type {string[]} */ ([]), group: '', of: 'places', names: false, show: 'all', cls: '', target: 'shown', over: false, form: /** @type {Record<string, string>} */ ({}), chosen: -1, busy: '', error: '', ids: /** @type {any} */ (null) };
      const filled = () => { let m = kept.get(ds.id); if (!m) { m = new Map(); kept.set(ds.id, m); } return m; };
      const schema = () => String((ds.model && ds.model.schema) || '');
      const factsOf = (row) => Object.assign({}, row.facts, filled().get(row.id));
      const missing = (row) => list.missing(factsOf(row), s);
      const odd = (row) => list.problems(factsOf(row));
      const shown = () => (s.rows || []).filter((r) => (!s.cls || r.cls === s.cls) && (s.show === 'all' || (s.show === 'missing' ? missing(r).length : s.show === 'odd' ? odd(r).length : missing(r).includes(s.show))));
      const fail = (err) => { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); };
      const doing = async (what, fn) => { if (s.busy) return; s.busy = what; s.error = ''; draw(); try { await fn(); } catch (err) { fail(err); } s.busy = ''; draw(); };

      const run = () => doing('read', async () => {
        const said = await idb.getSetting(SETTING, null); if (said) s.names = !!said.names;
        s.classes = list.classesOf(await D.ensure(['issues'], () => D.require('data/ids-lint')).then((m) => m.tables()), schema());
        s.group = s.group || (said && said.group) || list.GROUP; s.from = await list.groupOf(ds.id, moved.get(ds.id));
        const got = await list.read(ds.id, s.from, s.classes); s.rows = got.rows; s.writes = got.writes; if (!s.writes) s.of = 'group'; s.chosen = -1; s.ids = null; used.add(ds.id);
      });
      const keep = () => idb.setSetting(SETTING, { group: s.group, names: s.names }).catch((err) => D.log('bridge-list', err));
      /** The group's name in the copy. */
      function rename(name) {
        const next = name.trim(); s.error = ''; if (!next || next === s.group) return;
        if (/^(pset|qto)_/i.test(next)) s.error = t('bridgelist.err.group'); else { s.group = next; s.ids = null; keep(); }
        draw();
      }
      /** The objects a fact is shared with: all for the project's number, and those of the same bridge for the bridge's. */
      const sharing = (row, name) => (list.SHARED[name] === 'project' ? s.rows || [] : list.SHARED[name] === 'bridge' && row.home ? (s.rows || []).filter((r) => r.home === row.home) : [row]);
      /** One fact of one object, or of all that share it; the value the model has already takes the filling away. */
      function put(row, name, value) { for (const r of sharing(row, name)) put1(r, name, value); }
      function put1(row, name, value) {
        const own = Object.assign({}, filled().get(row.id)); const v = String(value).trim();
        if (v === String(row.facts[name] || '')) delete own[name]; else own[name] = v;
        if (Object.keys(own).length) filled().set(row.id, own); else filled().delete(row.id);
      }
      /** The objects Fyll i många writes on. */
      async function targets() {
        if (s.target !== 'marked') return shown();
        const w = selection.whereOf(ds.id); if (!w) return [];
        const r = await (await D.require('data/datasets').ensureOpen(ds.id)).engine.exec(`select id from data where ${w.sql}`, w.params); const ids = new Set((r[0] ? r[0].values : []).map((x) => Number(x[0])));
        return (s.rows || []).filter((x) => ids.has(x.id));
      }
      async function fill() {
        const given = Object.entries(s.form).filter(([, v]) => v.trim()); s.error = '';
        const rows = given.length ? await targets() : []; let n = 0;
        if (!rows.length) { s.error = t(given.length ? 'bridgelist.err.nobody' : 'bridgelist.err.nothing'); draw(); return; }
        for (const row of rows) for (const [name, value] of given) if (s.over || !factsOf(row)[name]) { put(row, name, value); n++; }
        ui.toast.show(t('bridgelist.filled', { n }), { kind: n ? 'ok' : 'info' }); draw();
      }
      const took = (rows, from) => { s.rows = rows; s.from = from; s.chosen = -1; s.ids = null; draw(); };
      /** What found no place and still has none: filled in, or said by the group alone. */
      const told = () => (unplaced.get(ds.id) || []).filter((x) => (s.rows || []).some((r) => factsOf(r)[x.name] === x.value && (r.grouped.includes(x.name) || (filled().get(r.id) || {})[x.name] !== undefined)));
      /** The model's places take the facts; what found none is told, and is still here to be mended. @param {any[]} rows @param {{from?: string}} [options] */
      const writing = (what, rows, options = {}) => doing(what, async () => {
        const got = await places.apply(ds.id, list.changesOf(rows), { names: list.NAMES, from: options.from }); unplaced.set(ds.id, got.left); if (options.from) moved.set(ds.id, options.from);
        const were = filled(); const from = await list.groupOf(ds.id, moved.get(ds.id)); const now = await list.read(ds.id, from, s.classes);
        for (const row of now.rows) { const own = Object.fromEntries(Object.entries(were.get(row.id) || {}).filter(([n, v]) => v !== (row.facts[n] || ''))); if (Object.keys(own).length) were.set(row.id, own); else were.delete(row.id); }
        took(now.rows, from); const other = latest.get(ds.id); if (other && other !== took) other(now.rows, from);
        ui.toast.show(t('bridgelist.written', { n: got.written }), { kind: got.left.length ? 'warn' : 'ok' });
      });
      const writeAll = () => writing('write', Array.from(filled(), ([id, facts]) => ({ id, facts })));
      const move = () => writing('move', list.movesOf(s.rows || []), { from: s.from });
      /** The copy for Trafikverket as a file, from the reviewed copy when the review changed anything. */
      const send = () => doing('send', async () => {
        if (filled().size) throw new Error(t('bridgelist.err.pending'));
        const reviewed = await (await D.ensure(['share'], () => D.require('ui/share/review'))).review(ctx, [ds.id], { to: { kind: 'menu' } }); if (!reviewed) return;
        const scan = D.require('data/share-scan'); const tr = reviewed.transform[ds.id];
        const got = await (scan.changes(tr) ? scan.exportCopy(ds, 'model-trafikverket', tr) : D.require('io/export').exportDataset(ds.id, 'model-trafikverket'));
        files.download(got.blob, got.filename); shell.log(t('export.done', { name: got.filename }), 'ok'); ui.toast.show([t('export.done', { name: got.filename }), got.note].filter(Boolean).join(' '), { kind: got.note ? 'warn' : 'ok' });
      });
      const xml = async () => { const ids = await D.ensure(['ai-tools'], () => D.require('data/bsdd-ids')); return s.of === 'places' ? bridgeIds.make(ids, { schema: schema(), classes: s.classes, names: s.names }) : list.idsOf(ids, { group: s.group, schema: schema(), classes: s.classes, names: s.names }); };
      const save = () => doing('save', async () => { files.download(new Blob([await xml()], { type: 'application/xml' }), s.of === 'places' ? 'SE-Trafikverket_Brolista_IFC.ids' : 'SE-Trafikverket_Brolista.ids'); });
      const tryIds = () => doing('ids', async () => {
        trying.set(ds.id, { card: s, of: s.of }); try { await tryNow(); } finally { const now = trying.get(ds.id); if (now && now.card === s) trying.delete(ds.id); }
      });
      const tryNow = async () => {
        const text = await xml(); const filledIn = s.writes ? filled().size : 0; let bytes = await list.bytesOf(ds.id);
        if (filledIn) bytes = (await places.write(bytes, { changes: list.changesOf(Array.from(filled(), ([id, facts]) => ({ id, facts }))), names: list.NAMES, title: ds.name })).bytes;
        const own = s.of === 'places'; let loose = 0;
        if (own) { const there = await places.read(bytes, s.classes); loose = Object.values(there.of).filter((k) => list.missing(there.kinds[k], s).length).length; } else bytes = (await list.copyOf(ds.id, { bytes, group: s.group, classes: s.classes })).bytes;
        const out = await D.ensure(['import'], () => D.require('data/ids-check').run(bytes, text));
        const failed = new Map(); for (const r of out.rows) if (r[2] === 'underkänd') failed.set(r[0], (failed.get(r[0]) || 0) + 1);
        // What is not in the file at all has no row that fails.
        for (const x of out.summary.specs) if (!x.status && !failed.has(x.name)) failed.set(x.name, 0);
        s.ids = { own, loose, pass: out.summary.specifications_pass, all: out.summary.specifications, failed: Array.from(failed), with: filledIn };
        shell.log(t(own ? 'bridgelist.ids.places.done' : 'bridgelist.ids.done', { n: fmt(s.ids.pass), all: fmt(s.ids.all) }), failed.size ? 'warn' : 'ok');
      };
      async function mark() {
        const one = shown()[s.chosen]; const rows = one ? [one] : shown();
        const made = rows.length ? await selection.setFromWhere(ds.id, `id in (${rows.map((r) => r.id).join(', ')})`, [], t('bridgelist.title')) : null;
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        store.set({ selectedId: ds.id }); shell.activate('bearbeta');
      }

      const sums = h('div', { class: 'dm-stack-xs' }); const jump = h('span', { class: 'dm-row' });
      /** What follows a cell filled in: the counts and what can be handed over, without the table drawn anew under the hand. */
      function drawSums() {
        const rows = s.rows || []; const n = filled().size; const facts = Array.from(filled().values()).reduce((sum, x) => sum + Object.keys(x).length, 0); const left = rows.filter((r) => missing(r).length).length; const out = told();
        const wrong = new Map(); for (const r of rows) for (const p of odd(r)) { const key = p.name + '|' + p.code; const x = wrong.get(key) || { ...p, n: 0, value: factsOf(r)[p.name] }; x.n++; wrong.set(key, x); }
        replace(sums,
          h('div', { class: 'dm-row-wrap', 'data-bridgelist-missing': String(left) }, h('dm-badge', { kind: left ? 'warn' : 'ok', text: left ? t('bridgelist.left', { n: left, all: fmt(rows.length) }) : t('bridgelist.whole', { n: rows.length }) })),
          wrong.size ? h('dm-collapsible', { heading: t('bridgelist.odd', { n: wrong.size }), 'data-bridgelist-odd': String(wrong.size) }, h('ul', { class: 'dm-small' }, Array.from(wrong.values(), (x) => h('li', { 'data-bridgelist-wrong': x.name, text: t('bridgelist.odd.' + x.code, { name: x.name, value: x.value, objects: t('bridgelist.objects', { n: x.n }) }) })))) : null,
          out.length ? h('dm-collapsible', { heading: t('bridgelist.unplaced', { n: out.length }), open: true, 'data-bridgelist-unplaced': String(out.length) }, h('ul', { class: 'dm-small' }, out.map((x) => h('li', { 'data-bridgelist-why': x.why, text: t('bridgelist.why.' + x.why, { name: x.name, value: x.value, objects: t('bridgelist.objects', { n: x.n }) }) })))) : null,
          s.writes && s.from ? oldGroup() : null,
          n ? h('div', { class: 'dm-row-wrap', 'data-bridgelist-filled': String(facts) }, h('span', { class: 'dm-small dm-grow', text: t('bridgelist.pending', { n: facts, objects: t('bridgelist.objects', { n }) }) }),
            ui.button({ label: t('bridgelist.write'), icon: 'check', size: 'sm', loading: s.busy === 'write', title: t('bridgelist.write.tip'), 'data-bridgelist-write': '', onClick: writeAll }),
            ui.button({ label: t('bridgelist.undo'), icon: 'x', size: 'sm', variant: 'ghost', title: t('bridgelist.undo.tip'), 'data-bridgelist-undo': '', onClick: () => { kept.delete(ds.id); unplaced.delete(ds.id); draw(); } })) : null);
      }
      /** A model that has the facts in a property set of its own: the offer to move them to IFC's places. */
      function oldGroup() {
        const n = (s.rows || []).filter((r) => r.grouped.length || r.own.length).length; if (!n) return null;
        return h('div', { class: 'dm-row-wrap', 'data-bridgelist-group-has': String(n) }, h('span', { class: 'dm-small dm-grow', text: t('bridgelist.has', { n, group: s.from }) }),
          ui.button({ label: t('bridgelist.move'), icon: 'folder-input', size: 'sm', loading: s.busy === 'move', title: t('bridgelist.move.tip'), 'data-bridgelist-move': '', onClick: move }));
      }
      function drawJump() { const one = shown()[s.chosen]; replace(jump, ui.button({ label: one ? t('bridgelist.jump', { name: one.name || '#' + one.id }) : t('bridgelist.jump.all'), icon: 'scan-line', size: 'sm', title: t('modelhealth.mark.hint'), 'data-bridgelist-jump': '', onClick: mark })); }
      const line = (row) => { const f = factsOf(row); return [row.name || '#' + row.id, things.classWord(row.cls), row.storey || null, missing(row).length, ...list.NAMES.map((n) => f[n] || null)]; };
      function table() {
        const rows = shown(); let order = rows;
        const grid = /** @type {any} */ (h('dm-table', { class: 'dm-table-tall', 'aria-label': t('bridgelist.title'), 'data-bridgelist-table': String(rows.length) }));
        grid.editable = s.writes;
        grid.setData({ columns: LEAD.map((k) => ({ key: k, label: t('bridgelist.col.' + k), type: k === 'missing' ? 'integer' : 'text', readonly: true, width: k === 'object' ? 200 : 110 })).concat(list.NAMES.map((n) => /** @type {any} */ ({ key: n, label: n, type: 'text', width: 150 }))),
          rowCount: rows.length,
          rowProvider: async (start, count, sort) => {
            const at = sort ? LEAD.concat(list.NAMES).indexOf(sort.key) : -1;
            order = at < 0 ? rows : rows.slice().sort((a, b) => { const x = line(a)[at]; const y = line(b)[at]; return (sort.dir === 'desc' ? -1 : 1) * (typeof x === 'number' ? x - Number(y) : String(x || '').localeCompare(String(y || ''), 'sv', { numeric: true })); });
            return order.slice(start, start + count).map(line);
          } });
        grid.addEventListener('dm-row', (e) => { s.chosen = rows.indexOf(order[e.detail.index]); drawJump(); });
        grid.addEventListener('dm-cell-commit', (e) => {
          const row = order[e.detail.rowIndex]; put(row, e.detail.column.key, e.detail.value); s.ids = null; if (list.SHARED[e.detail.column.key]) { draw(); return; }
          grid.setCell(e.detail.rowIndex, LEAD.indexOf('missing'), missing(row).length); grid.setCell(e.detail.rowIndex, e.detail.colIndex, factsOf(row)[e.detail.column.key] || null); drawSums();
        });
        return grid;
      }
      function form() {
        const field = (f) => { const i = /** @type {any} */ (h('dm-input', { label: f.name, type: f.date ? 'date' : 'text', 'data-bridgelist-fact': f.name })); i.value = s.form[f.name] || ''; i.addEventListener('input', () => { s.form[f.name] = i.value; }); i.addEventListener('change', () => { s.form[f.name] = i.value; }); return i; };
        const over = /** @type {any} */ (h('dm-switch', { label: t('bridgelist.over'), title: t('bridgelist.over.tip'), 'data-bridgelist-over': '' })); over.checked = s.over; over.addEventListener('change', () => { s.over = over.checked; });
        const marked = selection.whereOf(ds.id); if (!marked && s.target === 'marked') s.target = 'shown';
        return h('dm-collapsible', { heading: t('bridgelist.many'), 'data-bridgelist-many': '' }, h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-field-grid' }, list.FACTS.map(field)),
          h('div', { class: 'dm-row-wrap' }, basic.select(t('bridgelist.on'), [{ value: 'shown', label: t('bridgelist.on.shown', { n: fmt(shown().length) }) }].concat(marked ? [{ value: 'marked', label: t('bridgelist.on.marked') }] : []), s.target, (v) => { s.target = v; }, { 'data-bridgelist-on': '' }), over,
            ui.button({ label: t('bridgelist.fill'), icon: 'pencil', size: 'sm', title: t('bridgelist.fill.tip'), 'data-bridgelist-fill': '', onClick: () => { fill().catch((err) => { fail(err); draw(); }); } }))));
      }
      function setup() {
        const name = /** @type {any} */ (h('dm-input', { label: t('bridgelist.group'), title: t('bridgelist.group.tip'), help: t('bridgelist.group.help'), 'data-bridgelist-group': '' })); name.value = s.group; name.addEventListener('change', () => rename(name.value));
        const names = /** @type {any} */ (h('dm-switch', { label: t('bridgelist.names'), title: t('bridgelist.names.tip'), 'data-bridgelist-names': '' })); names.checked = s.names; names.addEventListener('change', () => { s.names = names.checked; s.ids = null; keep(); draw(); });
        const of = basic.select(t('bridgelist.ids.of'), ['places', 'group'].filter((v) => s.writes || v === 'group').map((v) => ({ value: v, label: t('bridgelist.ids.of.' + v) })), s.of, (v) => { s.of = v; s.ids = null; draw(); }, { 'data-bridgelist-ids-of': '', title: t('bridgelist.ids.of.tip') });
        return h('div', { class: 'dm-row-wrap' }, of, name, names);
      }
      function draw() {
        const ready = s.rows && s.rows.length; const classes = Array.from(new Set((s.rows || []).map((r) => r.cls))).sort(); const again = (fn) => (v) => { fn(v); s.chosen = -1; draw(); };
        replace(el, h('h3', { text: t('bridgelist.title') }), h('p', { class: 'dm-help', text: t('bridgelist.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('bridgelist.run'), icon: 'table', size: 'sm', loading: s.busy === 'read', title: t('bridgelist.run.tip'), 'data-bridgelist-run': '', onClick: run }),
            ready ? ui.button({ label: t('bridgelist.ids'), icon: 'circle-check', size: 'sm', loading: s.busy === 'ids', title: t('bridgelist.ids.tip'), 'data-bridgelist-ids': '', onClick: tryIds }) : null,
            ready ? ui.button({ label: t('bridgelist.ids.save'), icon: 'download', size: 'sm', loading: s.busy === 'save', title: t('bridgelist.ids.save.tip'), 'data-bridgelist-save': '', onClick: save }) : null,
            ready ? ui.button({ label: t('bridgelist.export'), icon: 'file-output', size: 'sm', loading: s.busy === 'send', title: t('bridgelist.export.tip'), 'data-bridgelist-export': '', onClick: send }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-bridgelist-error': '', text: s.error }) : null,
          s.rows && !s.rows.length ? h('p', { class: 'dm-help', 'data-bridgelist-none': '', text: t('bridgelist.none') }) : null,
          // In the places a fact has up to three checks: it is named once.
          s.ids ? h('div', { class: 'dm-stack-xs', 'data-bridgelist-result': `${s.ids.pass}/${s.ids.all}` }, h('p', { class: 'dm-small', text: t(s.ids.own ? 'bridgelist.ids.places.done' : 'bridgelist.ids.done', { n: fmt(s.ids.pass), all: fmt(s.ids.all) }) + (s.ids.with ? ' ' + t('bridgelist.ids.with') : '') }),
            s.ids.failed.length ? h('p', { class: 'dm-help dm-small', text: t('bridgelist.ids.failed', { list: (s.ids.own ? Array.from(new Set(s.ids.failed.map(([name]) => name.split(':')[0]))) : s.ids.failed.map(([name, n]) => (n ? `${name} (${fmt(n)})` : name))).join(', ') }) }) : null,
            s.ids.own ? h('p', { class: 'dm-help dm-small', 'data-bridgelist-tied': String(s.ids.loose), text: t('bridgelist.ids.tied') + ' ' + (s.ids.loose ? t('bridgelist.ids.loose', { objects: t('bridgelist.objects', { n: s.ids.loose }) }) : t('bridgelist.ids.whole')) }) : null) : null,
          ready ? [s.writes ? null : h('p', { class: 'dm-help dm-small', 'data-bridgelist-schema': '', text: t('bridgelist.old.schema') }), setup(), sums, s.writes ? form() : null, h('div', { class: 'dm-row-wrap' },
            basic.select(t('bridgelist.show'), [{ value: 'all', label: t('bridgelist.show.all') }, { value: 'missing', label: t('bridgelist.show.missing') }, { value: 'odd', label: t('bridgelist.show.odd') }].concat(list.NAMES.map((n) => ({ value: n, label: t('bridgelist.show.fact', { name: n }) }))), s.show, again((v) => { s.show = v; }), { 'data-bridgelist-show': '' }),
            basic.select(t('bridgelist.class'), [{ value: '', label: t('bridgelist.class.all') }].concat(classes.map((c) => ({ value: c, label: things.classWord(c) }))), s.cls, again((v) => { s.cls = v; }), { 'data-bridgelist-class': '' }), jump), table()] : null);
        if (ready) { drawSums(); drawJump(); }
      }
      latest.set(ds.id, took); draw(); const asked = trying.get(ds.id); if (used.has(ds.id)) run().then(() => { if (asked && s.rows) { s.of = asked.of; tryIds(); } });
      return { el, state: s, run };
    }
    return { create, SETTING };
  });
})();
