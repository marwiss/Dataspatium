// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Digitalisera äldre plan* in a detailed plan's inspector (P-1056): the way from a paper plan to a plan file, step by step, by hand.
 * The steps are a list with where each stands; none locks the next, and each has its own actions: the plan's documents and facts
 * (ui/bearbeta/plan-facts), the map sheet put in its place (ui/bearbeta/plan-scan), the old provisions read from the
 * documents (ui/bearbeta/plan-reading) or written, and decided one by one,
 * the areas a machine finds in the sheet gone through as proposals (ui/bearbeta/plan-proposals),
 * then the plan boundary, the uses and the property areas drawn with them (ui/bearbeta/plan-edit `drawWith`), the interpretation
 * reviewed one thing at a time (ui/bearbeta/plan-review), and the check.
 *
 * Of each old provision the person decides: today's provision, an interpretation provision (one whose code ends in Aldre) with the
 * old text and the reason, or left out with the reason. The catalogue's way from the provisions of the plan's day to today's is shown
 * as proposals, never as an answer, and says when it turns to another matter on the way. The notes are kept with the plan
 * (data/plan-work); what is drawn gets the old wording as its original wording.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-digitise', ['ui/base', 'ui/basic', 'data/plan-work', 'data/plan-catalog', 'data/plan-edit', 'data/plan-shapes', 'data/geo', 'ui/bearbeta/plan-proposals', 'ui/bearbeta/plan-review', 'ui/bearbeta/plan-reading', 'data/plan-progress', 'data/plan-reading', 'ui/bearbeta/plan-step-place', 'platform/tier', 'ui/settings/tier'], (base, basic, work, catalog, planEdit, shapes, geo, proposals, review, reading, progress, planReading, stepPlace, tier, tierUi) => {
    const { h, t, i18n, replace } = base;
    const { STEPS, TICKED } = progress;
    /** Plans adopted before the plan and building act of 1987 have rules outside the plan: 39 § byggnadsstadgan. */
    const PBL = '1987-07-01';
    const isArea = (r) => /Polygon$/.test(String((geo.parseGeometry(r.geometri) || {}).type || ''));
    const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const label = planReading.saidOf;

    /**
     * @param {any} ctx shell context
     * @param {{ds: () => any, rows: () => any[], info: () => any, picked: () => any[], editor: any, crs: () => number, openScan: () => void, scanning: () => boolean,
     *   editFacts: () => Promise<void>, changed: () => void, ready: () => void, map: () => any, before: () => void, hinted: () => void, show: (row: any|null) => void}} o changed: the plan changed; ready: the notes are read, or changed;
     *   map, before and hinted as in ui/bearbeta/plan-proposals; show: an area marked on the map and in view, null for none
     */
    function create(ctx, o) {
      const { ui, shell } = ctx;
      const el = h('div', { class: 'dm-stack-sm', 'data-plan-digitise': '' });
      const s = { id: '', notes: work.normalize(null), open: '', read: false };
      const guard = (fn) => async () => { try { await fn(); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); shell.log(String((err && err.message) || err), 'error'); } };
      const finder = proposals.create(ctx, { ds: o.ds, rows: o.rows, map: o.map, notes: () => s.notes, specOf: (p) => specOf(p), before: o.before, changed: o.changed, reload: () => api.reload(), hinted: o.hinted });
      const names = new Map();
      const reviewer = review.create(ctx, { ds: o.ds, rows: o.rows, info: o.info, notes: () => s.notes, became: (p) => (names.has(p.entry) ? label(names.get(p.entry), p.values) : ''), changed: o.changed, reload: () => api.reload(), show: o.show, place: (p) => placeProvision(p) });
      /** The catalogue's words for the provisions decided, read once. */
      async function readNames(notes) { const want = notes.provisions.filter((p) => p.entry && !names.has(p.entry)); if (!want.length) return; const cat = await catalog.load(); for (const p of want) { const e = cat.byId.get(p.entry); if (e) names.set(p.entry, e); } }
      const day = () => { const i = o.info() || {}; const v = String(i.datumAntagande || i.datumLagakraft || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; };
      const reader = reading.create(ctx, { ds: o.ds, notes: () => s.notes, day, newId, edit: (p) => provisionDialog(p), reload: () => api.reload() });
      async function load(id) {
        s.id = id; s.read = false; s.open = '';
        const notes = await work.read(id); await readNames(notes);
        if (s.id !== id) return;
        s.notes = notes; s.read = true; o.ready();
      }
      async function save(patch) { const id = s.id; const notes = await work.write(id, patch); await readNames(notes); if (s.id !== id) return; s.notes = notes; o.ready(); }

      // ---- where each step stands ---------------------------------------------------------------------------------
      const boundary = () => o.rows().find((r) => r.objekttyp === 'planomrade' && isArea(r)) || null;
      const kept = (kind) => s.notes.provisions.filter((p) => p.kind === kind && p.choice && p.choice !== 'out');
      const stateOf = (id) => progress.stateOf(id, { notes: s.notes, rows: o.rows(), info: o.info() });

      // ---- the old provisions ---------------------------------------------------------------------------------------
      /** An old provision written, or its decision changed; null when the person lets it go. @param {any} was */
      async function provisionDialog(was) {
        const p = Object.assign({ id: newId(), kind: 'anvandning', mark: '', original: '', choice: '', entry: '', values: {}, reason: '', turn: '' }, was || {});
        const cat = await catalog.load(); let entry = p.entry ? cat.byId.get(p.entry) || null : null; const when = day();
        const input = (key, attrs) => { const x = /** @type {any} */ (h('dm-input', Object.assign({ label: t('plandig.p.' + key), 'data-plandig': key }, attrs || {}))); x.value = p[key]; return x; };
        const select = (key, values) => { const x = /** @type {any} */ (h('dm-select', { label: t('plandig.p.' + key), 'data-plandig': key })); x.options = values; x.value = p[key]; return x; };
        const original = input('original', { type: 'textarea', rows: '3', help: t('plandig.p.original.help') }); const mark = input('mark', { help: t('plandig.p.mark.help') });
        const kind = select('kind', work.KINDS.map((k) => ({ value: k, label: t('plan.type.' + k) })));
        const choice = select('choice', [{ value: '', label: t('plandig.choice.none') }].concat(work.CHOICES.map((k) => ({ value: k, label: t('plandig.choice.' + k) }))));
        // What the interpretation did to the provision: told from the words until the person says something else.
        const turn = select('turn', [{ value: '', label: t('plandig.choice.none') }].concat(work.TURNS.map((k) => ({ value: k, label: t('planreview.turn.' + k) })))); let turned = !!p.turn; turn.addEventListener('change', () => { turned = true; });
        const plain = (v) => String(v).toLowerCase().replace(/[\s.]+/g, ' ').trim();
        const reason = input('reason', { type: 'textarea', rows: '2' }); const query = /** @type {any} */ (h('dm-input', { type: 'search', label: t('plan.dp.search.label'), 'data-plandig': 'query' }));
        const proposals = h('div', { class: 'dm-stack-sm', 'data-plandig-proposals': '' }); const list = h('div', { class: 'dm-list', 'data-plandig-results': '' }); const chosen = h('div', { class: 'dm-stack-sm', 'data-plandig-chosen': '' });
        const picker = h('div', { class: 'dm-stack-sm' }, chosen, query, list);
        /** @type {Array<{name: string, el: any}>} */ let vars = [];
        const take = (e, /** @type {{values?: Record<string, string>}} */ o2 = {}) => { entry = e; if (e) { kind.value = e.typ; choice.value = catalog.isOlder(e) ? 'older' : 'current'; } choice.error = ''; if (o2.values) p.values = o2.values; show(); };
        const item = (e, sub, badge, on, attr, values = {}) => h('button', { type: 'button', class: 'dm-list-item', [attr]: e.uuid, onclick: on }, h('span', { class: 'dm-list-main' }, h('span', { text: label(e, values) }), h('span', { class: 'dm-list-sub', text: sub })), badge);
        let asked = 0; let looked = 0;
        async function propose() {
          const my = ++asked; const text = original.value.trim();
          if (!text) { replace(proposals); return; }
          if (!when || when < catalog.SINCE) { replace(proposals, h('p', { class: 'dm-help dm-small', 'data-plandig-noday': '', text: t(when ? 'plandig.propose.before' : 'plandig.propose.noday') })); return; }
          const found = [];
          for (const old of catalog.alike(text, await catalog.at(when), 6)) for (const to of (await catalog.suggest(old, text)).slice(0, 6)) if (!found.some((f) => f.to.entry.uuid === to.entry.uuid)) found.push({ old, to });
          if (my !== asked) return;
          // The values stand in the old words: 8 metres is proposed, and not [höjd].
          const values = (e) => planReading.valuesIn(e.formulering, text);
          replace(proposals, h('h4', { text: t('plandig.propose', { day: when }) }), found.length ? h('div', { class: 'dm-list' }, ...found.slice(0, 8).map((f) => item(f.to.entry, t('plandig.propose.from', { text: planEdit.shownTemplate(f.old.formulering) }), f.to.among > 1 ? h('dm-badge', { text: t('plandig.propose.among', { n: f.to.among }) }) : null, () => take(f.to.entry, { values: values(f.to.entry) }), 'data-plandig-proposal', values(f.to.entry))))
            : h('p', { class: 'dm-help dm-small', text: t('plandig.propose.none') }));
        }
        async function search() {
          const older = choice.value === 'older'; const words = query.value.trim(); const my = ++looked;
          const hits = words || older ? (await catalog.search(words, { typ: kind.value, current: true, limit: 2000 })).filter((e) => catalog.isOlder(e) === older).slice(0, 40) : [];
          if (my !== looked) return;
          replace(list, ...hits.map((e) => item(e, [e.form, e.kategori, e.underkategori].filter(Boolean).join(' · '), null, () => take(e, { values: {} }), 'data-plandig-result')));
        }
        function show() {
          const c = choice.value; picker.hidden = c !== 'current' && c !== 'older'; reason.hidden = c !== 'older' && c !== 'out';
          reason.setAttribute('label', t(c === 'out' ? 'plandig.p.reason.out' : 'plandig.p.reason')); if (c === 'older') reason.setAttribute('help', t('plandig.p.reason.help')); else reason.removeAttribute('help');
          if (entry && (entry.typ !== kind.value || catalog.isOlder(entry) !== (c === 'older'))) entry = null;
          turn.hidden = c !== 'current' && c !== 'older';
          if (!turned) turn.value = c === 'older' ? 'unread' : c === 'current' && entry ? (plain(entry.formulering) === plain(original.value) ? 'same' : 'reworded') : '';
          // The old text and the reason are written above; the other variables have fields of their own.
          vars = (entry ? planEdit.variablesOf(entry.formulering) : []).filter((v) => !(c === 'older' && (v.name === 'äldre bestämmelse' || v.name === 'orsak'))).map((v) => { const x = /** @type {any} */ (h('dm-input', { label: planEdit.variableLabel(entry.formulering, v), 'data-plandig-value': v.name })); x.value = p.values[v.name] || ''; return { name: v.name, type: v.type, el: x }; });
          replace(chosen, entry ? h('p', { class: 'dm-small', 'data-plandig-entry': entry.uuid }, h('strong', { text: label(entry) })) : h('p', { class: 'dm-help dm-small', text: t('plandig.p.entry.none') }), ...vars.map((v) => v.el));
          replace(list); if (c === 'older' || query.value.trim()) search().catch((err) => D.log('plan-digitise', err));
        }
        let wait = 0; const later = (fn) => { clearTimeout(wait); wait = window.setTimeout(() => fn().catch((err) => D.log('plan-digitise', err)), 200); };
        original.addEventListener('input', () => { original.error = ''; later(propose); }); query.addEventListener('input', () => later(search));
        choice.addEventListener('change', () => { choice.error = ''; show(); }); kind.addEventListener('change', show); reason.addEventListener('input', () => { reason.error = ''; });
        const read = () => ({ id: p.id, kind: kind.value, mark: mark.value.trim(), original: original.value.trim(), choice: choice.value, entry: entry && choice.value !== 'out' ? entry.uuid : '', values: Object.fromEntries(vars.map((v) => [v.name, v.el.value.trim()])), reason: reason.hidden ? '' : reason.value.trim(), turn: turn.hidden ? '' : turn.value, by: p.by, place: p.place, facts: p.facts });
        const check = () => {
          const v = read(); original.error = v.original ? '' : t('plandig.err.original');
          choice.error = (v.choice === 'current' || v.choice === 'older') && !v.entry ? t('plandig.err.entry') : ''; reason.error = (v.choice === 'older' || v.choice === 'out') && !v.reason ? t('plandig.err.reason') : '';
          for (const x of vars) x.el.error = planEdit.valueError(x, x.el.value);
          const bad = [original, choice, reason, ...vars.map((x) => x.el)].find((x) => x.error); if (bad) bad.focus(); return !bad;
        };
        const body = h('div', { class: 'dm-stack', 'data-plandig-dialog': '' }, original, h('div', { class: 'dm-row-wrap' }, mark, kind), proposals, choice, picker, turn, reason);
        show(); propose().catch((err) => D.log('plan-digitise', err));
        const ok = await ui.dialog.open({ title: t(was ? 'plandig.p.edit' : 'plandig.p.add'), help: 'planer', size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), value: true, variant: 'primary', check }] });
        clearTimeout(wait);
        return ok === true ? work.normalize({ form: work.FORM, provisions: [read()] }).provisions[0] : null;
      }
      async function edit(p) {
        const next = await provisionDialog(p); if (!next) return;
        // A review holds for what was reviewed.
        if (p && JSON.stringify(Object.assign({}, p, { seen: null })) === JSON.stringify(next)) next.seen = p.seen;
        const list = s.notes.provisions; const areas = p ? work.drawn(o.rows(), p) : [];
        // What is drawn with it follows the decision, as one step of the plan's log.
        if (p && areas.length && JSON.stringify(p) !== JSON.stringify(next)) {
          if (next.choice !== 'current' && next.choice !== 'older') throw new Error(t('plandig.err.drawn', { n: areas.length }));
          if (next.kind !== p.kind) throw new Error(t('plandig.err.kind'));
          const spec = await specOf(next);
          await planEdit.applyChanges(s.id, areas.map((r) => {
            const facts = Object.assign({}, next.facts, JSON.parse(r.egenskaper || '{}'), { ursprungligBestammelseformulering: next.original });
            return { op: 'plan_area_set', params: { objektid: String(r.objektid), fields: JSON.stringify(Object.assign(planEdit.provisionFields(spec.entry, spec.values, facts), spec.fields)) } };
          }), {});
          o.changed();
        }
        await save({ provisions: p ? list.map((x) => (x.id === p.id ? next : x)) : list.concat([next]) });
      }
      async function split(p) { const i = s.notes.provisions.findIndex((x) => x.id === p.id); const list = s.notes.provisions.slice(); list.splice(i, 1, Object.assign({}, p, p.choice && p.choice !== 'out' ? { turn: 'split', seen: null } : {}), Object.assign({}, p, { id: newId(), choice: '', entry: '', values: {}, reason: '', turn: 'split', facts: {}, seen: null })); await save({ provisions: list }); }
      /** Where the provision stands in the plan's documents. @param {any} p */
      async function placeProvision(p) {
        const id = s.id; const last = s.notes.provisions.slice().reverse().find((x) => x.place); const was = p.place || (last ? Object.assign({}, last.place, { box: undefined }) : null);
        const got = await review.choosePlace(ctx, { self: id, was, pages: reviewer.pages }); if (s.open !== 'review') reviewer.pages.drop();
        if (got !== undefined && s.id === id) await save({ provisions: s.notes.provisions.map((x) => (x.id === p.id ? Object.assign({}, x, { place: got }) : x)) });
      }
      async function remove(p) {
        const n = work.drawn(o.rows(), p).length; if (n) throw new Error(t('plandig.err.drawn', { n }));
        if (await ui.dialog.confirm(t('plandig.p.remove.confirm'), { okLabel: t('common.delete'), danger: true })) await save({ provisions: s.notes.provisions.filter((x) => x.id !== p.id) });
      }
      /** What the plan gets of a decided provision. @param {any} p */
      async function specOf(p) {
        const entry = await catalog.get(p.entry); if (!entry) throw new Error(t('plandig.err.entry'));
        const spec = work.specOf(p, entry); return Object.assign({ label: label(Object.assign({}, entry, { beteckning: spec.fields.beteckning }), spec.values).replace(/\.$/, '') }, spec);
      }
      /** The provision on the use area chosen on the map: a use beside those it has, or a property provision over the whole of it. */
      async function onChosen(p) {
        const area = o.picked().find((r) => isArea(r) && r.objekttyp === 'anvandning'); if (!area) return;
        const spec = await specOf(p);
        if (p.kind === 'anvandning') await planEdit.addUse(s.id, area.objektid, spec.entry, spec.values, spec); else await planEdit.addProvision(s.id, Object.assign({ objekttyp: 'egenskap', geometry: area.geometri }, spec));
        ui.toast.show(t('plandig.placed', { name: spec.label }), { kind: 'ok' }); o.changed();
      }
      const small = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('plandig.' + id), icon, size: 'sm', title: t('plandig.' + id), ['data-plandig-' + id.replace(/\./g, '-')]: '', onClick: guard(on) }, more));
      const iconic = { variant: 'ghost', 'icon-only': true };
      function provisionItem(p, drawing) {
        const n = work.drawn(o.rows(), p).length; const what = p.choice ? t('plandig.choice.' + p.choice) : t('plandig.choice.none');
        const chosen = drawing && o.picked().some((r) => isArea(r) && r.objekttyp === 'anvandning');
        return h('div', { class: 'dm-stack-sm', 'data-plandig-provision': p.id }, h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-small', text: [p.mark, p.original].filter(Boolean).join(' ') }),
          h('dm-badge', { 'data-plandig-state': '', text: drawing ? t('plandig.areas', { n }) : what, kind: !drawing && !p.choice ? 'warn' : null })),
        h('div', { class: 'dm-row-wrap' }, ...(drawing
          ? [small('draw', 'pencil', async () => o.editor.drawWith(await specOf(p))), chosen ? small('chosen', 'copy', () => onChosen(p)) : null]
          : [small('p.edit', 'pencil', () => edit(p), iconic), small('p.split', 'scissors', () => split(p), iconic), small('p.place', 'map-pin', () => placeProvision(p), Object.assign({ pressed: p.place ? 'true' : 'false' }, iconic)), small('p.remove', 'trash-2', () => remove(p), iconic)])));
      }

      // ---- the plan boundary ------------------------------------------------------------------------------------------
      async function moveIn() {
        const row = boundary(); if (!row) return;
        const g = /** @type {any} */ (geo.parseGeometry(row.geometri)); const one = g.type === 'MultiPolygon' && g.coordinates.length === 1 ? { type: 'Polygon', coordinates: g.coordinates[0] } : g;
        const next = shapes.inset(one, s.notes.outside.distance, o.crs()); if (!next) throw new Error(t('plandig.err.inset'));
        await planEdit.setGeometry(s.id, row.objektid, next);
        await save({ outside: Object.assign({}, s.notes.outside, { moved: true }) });
        ui.toast.show(t('plandig.boundary.done', { m: s.notes.outside.distance }), { kind: 'ok' }); o.changed();
      }
      function boundaryParts() {
        const out = s.notes.outside; const ask = /** @type {any} */ (h('dm-select', { label: t('plandig.boundary.ask'), help: t('plandig.boundary.ask.help'), 'data-plandig-outside': '' }));
        ask.options = ['', 'no', 'yes'].map((v) => ({ value: v, label: t('plandig.boundary.' + (v || 'none')) })); ask.value = out.drawn;
        ask.addEventListener('change', guard(() => save({ outside: { drawn: ask.value, distance: out.distance, moved: false } })));
        const far = out.drawn === 'yes' ? /** @type {any} */ (h('dm-input', { label: t('plandig.boundary.distance'), inputmode: 'decimal', 'data-plandig-distance': '' })) : null;
        if (far) { far.value = i18n.formatNumber(out.distance); far.addEventListener('change', guard(async () => { const v = Number(String(far.value).replace(',', '.')); if (!(v > 0 && v <= 100)) { far.error = t('planscan.typed.err'); return; } await save({ outside: Object.assign({}, out, { distance: v }) }); })); }
        return [h('div', { class: 'dm-row-wrap' }, small('boundary.draw', 'pencil', () => o.editor.drawWith(null))), ask, far,
          far && boundary() ? h('div', { class: 'dm-row-wrap' }, out.moved ? h('dm-badge', { kind: 'ok', text: t('plandig.boundary.moved') }) : small('boundary.move', 'square-dashed', moveIn)) : null];
      }

      // ---- the list ---------------------------------------------------------------------------------------------------
      const note = (key, params) => h('p', { class: 'dm-help dm-small', 'data-plandig-note': key, text: t('plandig.' + key, params) });
      function bodyOf(id) {
        const list = s.notes.provisions; const old = day() && day() < PBL;
        if (id === 'papers') return [note('papers.note'), h('div', { class: 'dm-row-wrap' }, small('facts.open', 'file-text', () => o.editFacts()))];
        if (id === 'read') return [note('read.note')];
        // The sheet in its place is a raster: at a tier without rasters the steps that need it say so, and the rest is done by hand.
        if ((id === 'sheet' || id === 'find') && !tier.shows('kind:raster')) return [note(id + '.tier'), tierUi.notice(ctx, 'kind:raster')];
        if (id === 'sheet') return [note('sheet.note'), h('div', { class: 'dm-row-wrap' }, small('sheet.open', 'map-pin', async () => o.openScan(), { disabled: o.scanning() ? true : null }))];
        if (id === 'provisions') return [note('provisions.note'), old ? note('provisions.39') : null, reader.el, h('div', { class: 'dm-stack-sm' }, ...list.map((p) => provisionItem(p, false))), h('div', { class: 'dm-row-wrap' }, small('p.add', 'plus', () => edit(null)))];
        if (id === 'find') return [finder.el];
        if (id === 'boundary') return boundaryParts();
        if (id === 'uses' || id === 'properties') {
          const mine = kept(id === 'uses' ? 'anvandning' : 'egenskap');
          return [note(mine.length ? id + '.note' : 'none.note'), ...mine.map((p) => provisionItem(p, true))];
        }
        if (id === 'review') return [reviewer.el];
        if (id === 'facts') return [note('facts.note'), h('div', { class: 'dm-row-wrap' }, small('facts.open', 'file-text', () => o.editFacts()))];
        return [note('check.note'), h('div', { class: 'dm-row-wrap' }, small('check.open', 'list-checks', async () => { await shell.activate('kontrollera'); }))];
      }
      function draw() {
        if (!s.read) { finder.show(false); reviewer.show(false); reader.show(false); replace(el); return; }
        const states = STEPS.map(stateOf); const first = STEPS[states.findIndex((x, i) => x.state !== 'done' && STEPS[i] !== 'find')] || STEPS[0]; const open = s.open || first; finder.show(open === 'find'); reviewer.show(open === 'review'); reader.show(open === 'provisions');
        const others = small('all', 'list', () => D.require('ui/bearbeta/plan-queue').open(ctx), { variant: 'ghost', title: t('plandig.all.tip') });
        replace(el, h('div', { class: 'dm-row-wrap' }, others), ...STEPS.map((id, i) => {
          const st = states[i]; const on = id === open; const text = t('plandig.step.' + id);
          const tick = on && TICKED.includes(id) ? /** @type {any} */ (h('dm-switch', { label: t('plandig.done'), 'data-plandig-tick': id })) : null;
          if (tick) { tick.checked = st.state === 'done'; tick.addEventListener('change', guard(() => save({ steps: Object.assign({}, s.notes.steps, { [id]: tick.checked }) }))); }
          return h('div', { class: 'dm-stack-sm', 'data-plandig-step': id, 'data-state': st.state || 'left' },
            h('button', { type: 'button', class: 'dm-list-item', 'aria-expanded': String(on), onclick: () => { s.open = on ? 'none' : id; draw(); } }, h('span', { class: 'dm-list-main' }, h('span', { text: `${i + 1}. ${text}` }), st.text ? h('span', { class: 'dm-list-sub', text: st.text }) : null),
              st.state ? h('dm-badge', { kind: st.state === 'done' ? 'ok' : 'warn', text: t('plandig.state.' + st.state) }) : null),
            on ? h('div', { class: 'dm-stack-sm dm-plandig-body' }, ...bodyOf(id).filter(Boolean), tick) : null);
        }));
        place.keep();
      }
      const place = stepPlace.create(el, 'data-plandig-step');
      const api = {
        el, state: s, draw, finder, reviewer, reader, place,
        /** The section for the plan shown now, its notes read when it is another plan. */
        refresh() { const id = o.ds().id; if (s.id !== id) load(id).catch((err) => D.log('plan-digitise', err)); draw(); return el; },
        /** The notes read again (the sheet was placed). */
        async reload() { const id = s.id; if (!id) return; const notes = await work.read(id); await readNames(notes); if (s.id !== id) return; s.notes = notes; o.ready(); },
        get begun() { return s.read && work.begun(s.notes); },
        stateOf, provisionDialog, destroy: () => { place.destroy(); finder.destroy(); reviewer.destroy(); reader.destroy(); },
      };
      return api;
    }
    return { create, STEPS };
  });
})();
