// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The review before sharing: everything in a dataset that may be personal data is listed (data/share-scan), and for each
 * the user chooses what happens in the copy that leaves the app. The datasets themselves are never changed. In an IFC model the
 * review looks inside the file; changing it there needs the app's Python with IfcOpenShell, so without Python running the dialog
 * offers to keep or to stop, says why, and can start Python. A change proposal's values (changeSet) are kept or left out, not pseudonymised.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/review', ['ui/base', 'data/share-scan'], (base, shareScan) => {
    const { h, t, i18n } = base;
    const SEP = '\u0000';

    /**
     * Column findings for one dataset.
     * @param {string} id @returns {Promise<any[]>}
     */
    const findings = (id) => shareScan.columnFindings(id);

    /** What each dataset would bring: a Map of id to findings, only for datasets with something to show. */
    async function scan(ids) {
      const map = new Map();
      for (const id of ids) {
        try {
          const found = await shareScan.inspect(id);
          if (found.columns.length || found.parts.length) map.set(id, found);
        } catch (err) { D.log('review', 'scan failed', id, err); }
      }
      return map;
    }
    function partLabel(p) {
      const n = i18n.formatNumber(p.count);
      const names = (p.names || []).join(', ');
      switch (p.kind) {
        case 'text': return t('review.part.text', { column: p.column, n });
        case 'side': return i18n.has('review.part.side.' + p.table) ? t('review.part.side.' + p.table, { n }) : t('review.part.side', { table: p.table, n });
        default: return t('review.part.' + p.kind, { n, names });
      }
    }
    function picker(label, choices, start, onChange, attrs) {
      const sel = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs || {})));
      sel.options = choices.map((c) => ({ value: c, label: t('review.choice.' + c) }));
      sel.value = start;
      sel.addEventListener('change', () => onChange(sel.value));
      return sel;
    }

    /**
     * Why an IFC model's parts can only be kept, with the button that starts Python (the person's action); once it runs, the
     * pickers get all their choices and start where they would have. @param {Array<{sel: any, key: string, part: any}>} pickers
     * @param {Map<string, string>} choices
     */
    function pythonBlock(pickers, choices) {
      const note = h('p', { class: 'dm-help dm-small', 'data-review-ifc-python': '', text: t('review.ifc.python') });
      const btn = /** @type {any} */ (D.require('ui/basic').button({ label: t('review.ifc.start'), icon: 'play', size: 'sm', title: t('review.ifc.start.hint'), 'data-review-ifc-start': '',
        onClick: async () => {
          if (btn.loading) return;
          btn.loading = true;
          try {
            await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.start());
            for (const { sel, key, part } of pickers) {
              sel.options = part.withPython.choices.map((c) => ({ value: c, label: t('review.choice.' + c) }));
              sel.value = part.withPython.start;
              choices.set(key, part.withPython.start);
            }
            note.textContent = t('review.ifc.started');
            btn.remove();
          } catch (err) {
            D.log('review', 'python start failed', err);
            note.textContent = t('review.ifc.start.failed', { error: String((err && err.message) || err) });
            btn.loading = false;
          }
        } }));
      return h('div', { class: 'dm-stack-xs' }, note, h('div', null, btn));
    }

    /**
     * The datasets marked sensitive (ISO 19650-5; data/datasets SENSITIVITIES) among those on their way out, and with `open` (a way
     * to anyone, as a published site) the internal ones too: [{id, name, level}].
     * @param {any} ctx @param {string[]} ids @param {boolean} [open] @returns {Array<{id: string, name: string, level: string}>}
     */
    function marked(ctx, ids, open) {
      const st = ctx.store && ctx.store.get ? ctx.store.get() : {};
      const byId = new Map((st.datasets || []).concat(st.trash || []).map((d) => [d.id, d]));
      return ids.map((id) => byId.get(id)).filter((d) => d && (d.sensitivity === 'sensitive' || (open && d.sensitivity === 'internal')))
        .map((d) => ({ id: d.id, name: d.name, level: d.sensitivity }));
    }
    /** The block that names the marked datasets, first in the dialog. */
    function markedBlock(list, open) {
      return h('div', { class: 'dm-stack-xs', 'data-review-sensitive': String(list.length) },
        h('h4', { text: t('review.sensitivity.title') }),
        h('p', { class: 'dm-warn dm-small', text: t(open ? 'review.sensitivity.help.open' : 'review.sensitivity.help') }),
        h('ul', { class: 'dm-stack-xs' }, list.map((d) => h('li', { 'data-review-sensitive-id': d.id, text: `${d.name}: ${t('sensitivity.' + d.level)}` }))));
    }

    /**
     * The dialog. Resolves with { transform, extras, findings } (transform may be empty) or null when the user cancelled.
     * Nothing is shown when no dataset holds anything to decide on or is marked sensitive (`marked`). With `options.include` (a
     * bundle) the charts, dashboards, notebooks, templates and scripts that would follow are scanned too, and `extras` maps their
     * paths to the choices. With `options.open` the way out reaches anyone (a published site), and internal datasets are named too.
     * @param {any} ctx @param {string[]} ids @param {{include?: any, open?: boolean}} [options]
     */
    async function review(ctx, ids, options = {}) {
      const found = await scan(ids);
      let others = [];
      if (options.include) { try { others = await shareScan.extras(ids, options.include); } catch (err) { D.log('review', 'extras failed', err); } }
      const sensitive = marked(ctx, ids, options.open);
      if (!found.size && !others.length && !sensitive.length) return { transform: {}, extras: {}, findings: found };
      const names = new Map(ctx.store.get().datasets.concat(ctx.store.get().trash || []).map((d) => [d.id, d.name]));
      /** @type {Map<string, string>} */
      const choices = new Map();
      /** The parts by key, for what a choice carries along (the pieces of a model's free text). */
      const partsByKey = new Map();
      const ifcPickers = [];
      const rows = [];
      for (const [id, list] of found) {
        rows.push(h('h4', { text: names.get(id) || id }));
        for (const f of list.columns) {
          const key = id + SEP + 'column' + SEP + f.column;
          const offer = shareScan.columnChoices(f);
          choices.set(key, offer.start);
          rows.push(picker(`${t('review.kind.' + f.kind)}: ${f.column}`, offer.choices, offer.start, (v) => choices.set(key, v)));
        }
        for (const p of list.parts) {
          const key = id + SEP + 'part' + SEP + p.id;
          choices.set(key, p.start);
          partsByKey.set(key, p);
          const sel = picker(partLabel(p), p.choices, p.start, (v) => choices.set(key, v), p.kind.startsWith('ifc.') ? { 'data-review-ifc': p.id.slice(4) } : null);
          if (p.needsPython) ifcPickers.push({ sel, key, part: p });
          rows.push(sel);
        }
      }
      if (ifcPickers.length) rows.push(pythonBlock(ifcPickers, choices));
      /** @type {Record<string, string>} */
      const extras = {};
      if (others.length) {
        rows.push(h('h4', { text: t('review.extras') }));
        for (const x of others) {
          extras[x.path] = x.start;
          rows.push(picker(t('review.extra.' + x.kind, { name: x.name, n: i18n.formatNumber(x.count) }), x.choices, x.start, (v) => { extras[x.path] = v; }));
        }
      }
      const body = h('div', { class: 'dm-stack' },
        sensitive.length ? markedBlock(sensitive, options.open) : null,
        rows.length ? h('p', { class: 'dm-help', text: t('review.help') }) : null,
        rows.length ? h('div', { class: 'dm-stack-sm' }, rows) : null,
        h('p', { class: 'dm-help dm-small', text: t('review.note') }),
        h('p', { class: 'dm-help dm-small', text: t('review.note.log') }),
        h('p', { class: 'dm-help dm-small', text: t('review.note.extras') }));
      const ok = await ctx.ui.dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t(sensitive.length ? 'review.sensitivity.continue' : 'review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const transform = {};
      for (const [key, choice] of choices) {
        if (choice === 'keep') continue;
        const [id, type, what] = key.split(SEP);
        const tr = transform[id] || (transform[id] = { drop: [], hash: [], mask: [], side: {} });
        if (type === 'column') { tr[choice].push(what); continue; }
        const at = what.indexOf(':');
        const group = at > 0 ? what.slice(0, at) : what;
        const name = at > 0 ? what.slice(at + 1) : '';
        if (group === 'text') tr[choice === 'drop' ? 'drop' : 'mask'].push(name);
        else if (group === 'side') tr.side[name] = choice;
        else if (group === 'ifc') {
          const ifc = tr.ifc || (tr.ifc = {});
          ifc[name] = choice;
          const part = partsByKey.get(key);
          if (part && part.matches) ifc.matches = part.matches;
        }
        else tr[group] = true;
      }
      return { transform, extras, findings: found };
    }

    /**
     * Whether to go on when nothing can be changed in what leaves, as when a workspace is pushed to GitHub: a pseudonymised
     * copy could not be fetched back. Shows what is there, and the datasets marked sensitive; nothing to show means yes.
     * @param {any} ctx @param {string[]} ids @param {{open?: boolean}} [options] @returns {Promise<boolean>}
     */
    async function warn(ctx, ids, options = {}) {
      const found = await scan(ids);
      const sensitive = marked(ctx, ids, options.open);
      if (!found.size && !sensitive.length) return true;
      const names = new Map(ctx.store.get().datasets.concat(ctx.store.get().trash || []).map((d) => [d.id, d.name]));
      const body = h('div', { class: 'dm-stack' },
        sensitive.length ? markedBlock(sensitive, options.open) : null,
        found.size ? h('p', { text: t('review.warn.help') }) : null,
        found.size ? h('ul', { class: 'dm-stack-xs' }, Array.from(found, ([id, list]) => h('li', { text: `${names.get(id) || id}: ${list.columns.map((f) => f.column).concat(list.parts.map(partLabel)).join(', ')}` }))) : null);
      const ok = await ctx.ui.dialog.open({ title: t('review.warn.title'), help: 'dela#granskning-före-delning', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t(sensitive.length ? 'review.sensitivity.continue' : 'review.continue'), variant: 'primary', value: true, primary: true }] });
      return ok === true;
    }

    /**
     * The material behind a building model on its way to the model's server (decision F43 b, step 5): what leaves, the reminder
     * that people and number plates on the pictures are personal data, and the choice for the pictures' positions and times
     * (dropped from the copy unless the person keeps them: the brief's lines and the files' EXIF). Resolves with
     * { places: 'keep' | 'drop' } or null when the person cancels.
     * With `kind: 'findings'` the same review is for a check's findings on their way to the server as issues with their photos.
     * @param {any} ctx @param {{pictures: number, places: number, server: string, project: string, kind?: 'material'|'findings'}} info
     */
    function placesPicker(label, start, onChange) {
      const sel = /** @type {any} */ (h('dm-select', { label, 'data-review-material-places': '' }));
      sel.options = [{ value: 'drop', label: t('review.material.remove') }, { value: 'keep', label: t('review.choice.keep') }];
      sel.value = start;
      sel.addEventListener('change', () => onChange(sel.value));
      return sel;
    }
    async function material(ctx, info) {
      let places = 'drop';
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const body = h('div', { class: 'dm-stack', 'data-review-material': '' },
        h('p', { text: t(info.kind === 'findings' ? 'review.findings.help' : 'review.material.help', { n: i18n.formatNumber(info.pictures || 0), project: String(info.project || ''), server: String(info.server || '') }) }),
        h('p', { class: 'dm-help dm-small', text: t('review.material.people') }),
        info.places ? placesPicker(t('review.material.places', { n: i18n.formatNumber(info.places) }), places, (v) => { places = v === 'keep' ? 'keep' : 'drop'; }) : null,
        info.places ? h('p', { class: 'dm-help dm-small', text: t('review.material.places.help') }) : null);
      const ok = await dialog.open({ title: t(info.kind === 'findings' ? 'review.findings.title' : 'review.material.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? { places } : null;
    }

    /**
     * A change proposal on its way to the model's server (decision F123 a): the changes whose new value holds personal data are
     * counted, and the person keeps them or takes them out of the proposal. A value cannot be pseudonymised there, since it becomes the
     * model's on the server when the proposal is approved. Nothing is shown when no value holds any. Resolves with the changes to
     * send and how many were taken out, or null when the person cancels.
     * @param {any} ctx @param {{changes: any[], server: string, project: string}} info
     * @returns {Promise<{changes: any[], dropped: number}|null>}
     */
    async function changeSet(ctx, info) {
      const changes = info.changes || [];
      const flagged = await shareScan.personalChanges(changes);
      if (!flagged.length) return { changes, dropped: 0 };
      let choice = 'drop';
      const sel = /** @type {any} */ (h('dm-select', { label: t('review.changes.choice', { n: i18n.formatNumber(flagged.length) }), 'data-review-changes': String(flagged.length) }));
      sel.options = [{ value: 'drop', label: t('review.changes.drop') }, { value: 'keep', label: t('review.choice.keep') }];
      sel.value = choice;
      sel.addEventListener('change', () => { choice = sel.value === 'keep' ? 'keep' : 'drop'; });
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const body = h('div', { class: 'dm-stack', 'data-review-changeset': '' },
        h('p', { text: t('review.changes.help', { n: i18n.formatNumber(changes.length), server: String(info.server || ''), project: String(info.project || '') }) }),
        sel,
        h('p', { class: 'dm-help dm-small', text: t('review.changes.note') }));
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      if (choice === 'keep') return { changes, dropped: 0 };
      const out = changes.filter((_c, i) => !flagged.includes(i));
      return { changes: out, dropped: changes.length - out.length };
    }

    /**
     * A control plan on its way out of the app (ui/kinds/control-plan), to a CDE server or as a BCF file: what leaves, the names
     * under "who" (pseudonymised by default), personal data in the free texts (masked by default) and the pictures of the views,
     * which go along unread (kept or removed). The choices apply to copies of the points; the stored points are never changed.
     * Resolves with the copies to send, or null when the person cancels.
     * With `organisation` (a document or the exchange file of the whole plan) the names of the organisation are a choice too, kept
     * by default since a plan to the committee names its people; the cleaned copy is the result's `organisation`.
     * @param {any} ctx @param {{points: any[], server?: string, project?: string, organisation?: any[]}} info
     * @returns {Promise<any[]|null>}
     */
    async function points(ctx, info) {
      const list = info.points || [];
      const found = await shareScan.pointFindings(list);
      const choices = { who: 'hash', texts: 'mask', pictures: 'keep', organisation: 'keep' };
      const people = Array.isArray(info.organisation) ? info.organisation.filter((x) => x && (x.name || x.initials)) : null;
      const sel = (key, label, offer, attr) => { const s = picker(label, offer, choices[key], (v) => { choices[key] = v; }, { 'data-review-points': attr }); return s; };
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const names = Array.from(new Set(list.map((p) => String(p.who || '').trim()).filter(Boolean)));
      const body = h('div', { class: 'dm-stack', 'data-review-controlplan': '' },
        h('p', { text: info.server ? t('review.points.help.cde', { n: i18n.formatNumber(list.length), server: String(info.server), project: String(info.project || '') }) : t('review.points.help.file', { n: i18n.formatNumber(list.length) }) }),
        found.who ? sel('who', t('review.points.who', { n: i18n.formatNumber(found.who), names: names.slice(0, 5).join(', ') }), ['hash', 'drop', 'keep'], 'who') : null,
        found.texts ? sel('texts', t('review.points.texts', { n: i18n.formatNumber(found.texts) }), ['mask', 'keep'], 'texts') : null,
        found.pictures ? sel('pictures', t('review.points.pictures', { n: i18n.formatNumber(found.pictures) }), ['keep', 'remove'], 'pictures') : null,
        found.pictures ? h('p', { class: 'dm-help dm-small', 'data-review-points-unread': '', text: t('review.points.pictures.unread') }) : null,
        people && people.length ? sel('organisation', t('review.points.organisation', { n: i18n.formatNumber(people.length), names: people.slice(0, 5).map((x) => x.name || x.initials).join(', ') }), ['keep', 'hash', 'drop'], 'organisation') : null,
        h('p', { class: 'dm-help dm-small', text: t('review.points.note') }));
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const out = /** @type {any} */ (await shareScan.cleanPoints(list, { who: found.who ? choices.who : 'keep', texts: found.texts ? choices.texts : 'keep', pictures: found.pictures ? choices.pictures : 'keep' }));
      if (people) out.organisation = await shareScan.cleanOrganisation(info.organisation, choices.organisation);
      return out;
    }

    /**
     * What the issues panel writes to a CDE server (ui/bearbeta/model-issues: a new issue, a comment, a viewpoint, a new status): the
     * typed texts with personal data are masked (the default) or kept, and the snapshot of the view, which is not read, goes along or
     * is left out. Nothing is shown when no text holds personal data and no picture goes, as for a new status, whose words come from
     * the project's own list. Resolves with the texts to send and whether the snapshot goes, or null when the person cancels.
     * @param {any} ctx @param {{texts?: Record<string, string>, snapshot?: boolean, server?: string, project?: string}} info
     * @returns {Promise<{texts: Record<string, string>, snapshot: boolean}|null>}
     */
    async function issue(ctx, info) {
      const texts = Object.assign({}, info.texts || {});
      const hits = await shareScan.personalTexts(texts);
      if (!hits.length && !info.snapshot && !info.photo) return { texts, snapshot: false, photo: false };
      const choices = { texts: 'mask', snapshot: 'keep', photo: 'keep' };
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const body = h('div', { class: 'dm-stack', 'data-review-issue': '' },
        h('p', { text: t('review.issue.help', { server: String(info.server || ''), project: String(info.project || '') }) }),
        hits.length ? picker(t('review.issue.texts', { n: i18n.formatNumber(hits.length) }), ['mask', 'keep'], choices.texts, (v) => { choices.texts = v; }, { 'data-review-issue-texts': '' }) : null,
        info.snapshot ? picker(t('review.issue.snapshot'), ['keep', 'remove'], choices.snapshot, (v) => { choices.snapshot = v; }, { 'data-review-issue-snapshot': '' }) : null,
        // A photo from the site always leaves without its metadata (where, when and with what it was taken; data/exif.strip).
        info.photo ? picker(t('review.issue.photo'), ['keep', 'remove'], choices.photo, (v) => { choices.photo = v; }, { 'data-review-issue-photo': '' }) : null,
        info.photo ? h('p', { class: 'dm-help dm-small', text: t('review.issue.photo.exif') }) : null,
        info.snapshot || info.photo ? h('p', { class: 'dm-help dm-small', text: t('review.points.pictures.unread') }) : null);
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      if (choices.texts === 'mask') for (const k of hits) texts[k] = await shareScan.maskText(texts[k]);
      return { texts, snapshot: !!info.snapshot && choices.snapshot === 'keep', photo: !!info.photo && choices.photo === 'keep' };
    }

    /** A short line for the log: what was changed in the copy. */
    function summary(transform) {
      let hash = 0; let drop = 0; let other = 0;
      for (const tr of Object.values(transform || {})) {
        hash += (tr.hash || []).length; drop += (tr.drop || []).length;
        other += (tr.mask || []).length + Object.keys(tr.side || {}).length + ['originals', 'pictures', 'positions', 'comments', 'authors', 'attribution'].filter((k) => tr[k]).length;
        other += shareScan.IFC_PARTS.filter((k) => tr.ifc && (tr.ifc[k] === 'hash' || tr.ifc[k] === 'remove')).length;
      }
      if (!hash && !drop && !other) return '';
      return other ? `${t('review.applied', { hash, drop })} ${t('review.applied.more', { n: other })}` : t('review.applied', { hash, drop });
    }

    return { findings, scan, marked, review, warn, material, changeSet, points, issue, summary, PHONE_NAME: shareScan.PHONE_NAME };
  });
})();
