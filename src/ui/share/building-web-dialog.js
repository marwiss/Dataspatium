// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building as a website, from Dela → Publicera (P-1474–P-1477; docgen/building-web makes it): a model marked sensitive is stopped, the
 * review before sharing is made on a copy of the model, then one dialog asks what is to be shown, the look and the date and status. What
 * the choice lets through is searched for personal data before anything is written, and the folder is saved as a ZIP.
 *
 * What the person chose is kept in the browser per project (`building-web.<IfcProject GlobalId>`), with the names of the parts that have
 * been out, so that the next version can say what became of a link, and the origin that the views are counted from. Rooms, persons, what
 * tells of alarms and locks, and the IFC file are asked for anew each time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/building-web', ['ui/base', 'data/share-scan', 'ui/share/review', 'platform/storage/idb', 'docgen/plan-web', 'docgen/building-web', 'docgen/building-web-hints', 'data/model'], (base, shareScan, review, idb, planWeb, buildingWeb, hintsOf, modelData) => {
    const { h, t, i18n } = base; const str = (v) => (v === null || v === undefined ? '' : String(v)); const MAX_LOGO = 2 * 1024 * 1024;
    /** The choices that are made anew each time. */
    const ANEW = { rooms: false, persons: false, guard: false, ifcFile: false };
    /** @param {any} ds */
    const keyOf = (ds) => 'building-web.' + ((ds.model && ds.model.projectGuid) || ds.id);
    /** @typedef {{settings?: any, address?: string, known?: Record<string, string[]>, origin?: number[]}} Kept */

    /** What the next version is to know of this one. @param {Kept} kept @param {any} made @param {any} content @param {any} settings @param {string} address @returns {Kept} */
    function remember(kept, made, content, settings, address) {
      const label = made.list.version.label; const known = Object.assign({}, kept.known, Object.fromEntries(Object.entries(made.links.del).map(([k, name]) => [k, [name, label, address]])));
      return { settings: Object.assign({}, settings, ANEW), address, known, origin: content.origin };
    }
    /** The earlier parts, without an address that is this very version's. @param {Kept} kept @param {string} address @returns {Record<string, string[]>} */
    const before = (kept, address) => Object.fromEntries(Object.entries(kept.known || {}).map(([k, v]) => [k, [v[0], v[1], v[2] === address ? '' : v[2]]]));
    /** The settings the dialog starts from. @param {Kept} kept @param {any} model */
    function start(kept, model) {
      const own = buildingWeb.defaults(model); const s = Object.assign({}, own, kept.settings, ANEW, { lang: own.lang, day: own.day });
      // A property set that has come since is not shown unasked.
      if (s.sets) s.sets = s.sets.filter((x) => model.sets.some((y) => y.name === x));
      return s;
    }

    /** The dialog. @param {any} ctx @param {any} ds @param {{settings: any, address: string, model: any}} o @returns {Promise<{settings: any, address: string}|null>} */
    async function ask(ctx, ds, o) {
      const { ui, services } = ctx; const s = o.settings; const fields = /** @type {Record<string, any>} */ ({});
      const input = (id, value, more = {}) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('byggweb.' + id), value: str(value), 'data-byggweb-field': id }, more))); fields[id] = el; el.addEventListener('input', () => { el.error = ''; }); return el; };
      const select = (id, options, value) => { const el = /** @type {any} */ (h('dm-select', { label: t('byggweb.' + id), 'data-byggweb-field': id })); el.options = options; el.value = value; fields[id] = el; return el; };
      const toggle = (id, on) => { const el = /** @type {any} */ (h('dm-switch', { label: t('byggweb.' + id), 'data-byggweb-field': id })); el.checked = !!on; fields[id] = el; const help = i18n.has(`byggweb.${id}.help`) ? h('p', { class: 'dm-help dm-small', text: t(`byggweb.${id}.help`) }) : null; const row = h('div', { class: 'dm-stack-xs' }, el, help); el.row = row; return row; };
      const fold = (id, open, ...kids) => h('dm-collapsible', { heading: t('byggweb.part.' + id), closed: open ? null : '', 'data-byggweb-part': id }, h('div', { class: 'dm-stack-sm' }, ...kids));

      const scope = select('scope', buildingWeb.SCOPES.map((x) => ({ value: x, label: t('byggweb.scope.' + x) })), s.scope); const scopeHelp = h('p', { class: 'dm-help dm-small', 'data-byggweb-help': 'scope' });
      // The property sets: those the scope starts with, until the person has chosen among them.
      let own = !!s.sets; const boxes = o.model.sets.map((x) => { const el = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-byggweb-set': x.name })); el.addEventListener('change', () => { own = true; }); return { name: x.name, el, row: h('label', { class: 'dm-check' }, el, h('span', { text: `${x.name} (${i18n.formatNumber(x.n)})` })) }; });
      const tick = (names) => { const on = new Set(names); for (const b of boxes) b.el.checked = on.has(b.name); };
      const setButton = (key, all) => ui.button({ label: t(key), size: 'sm', title: t(key + '.tip'), 'data-byggweb-sets': all ? 'all' : 'none', onClick: () => { own = true; tick(all ? boxes.map((b) => b.name) : []); } });
      const rows = [toggle('rooms', s.rooms), toggle('guard', s.guard), toggle('ifcFile', s.ifcFile)];
      const byScope = () => { const k = scope.value; scopeHelp.textContent = t(`byggweb.scope.${k}.help`); rows[0].hidden = k === 'outside'; rows[1].hidden = rows[2].hidden = k !== 'whole'; if (!own) tick(buildingWeb.setsFor(k, o.model.sets)); };
      scope.addEventListener('change', byScope); if (own) tick(s.sets);

      const contrast = h('p', { class: 'dm-help dm-small', 'data-byggweb-help': 'colour' }); const colour = input('colour', s.colour, { type: 'color' });
      const told = () => { const l = planWeb.look(colour.value); contrast.textContent = t(l.enough ? 'planweb.colour.enough' : 'planweb.colour.low', { ratio: i18n.formatNumber(l.onWhite, { maximumFractionDigits: 1 }) }); }; colour.addEventListener('input', told);
      let logo = s.logo || null; const logoEl = h('div', { class: 'dm-stack-xs' });
      const drawLogo = () => logoEl.replaceChildren(h('span', { class: 'dm-label', text: t('planweb.logo') }), h('div', { class: 'dm-row-wrap' }, logo ? h('span', { text: t('planweb.logo.there') }) : null,
        ui.button({ label: t('planweb.logo.pick'), icon: 'image', size: 'sm', title: t('planweb.logo.pick.tip'), 'data-byggweb-logo': '', onClick: async () => { const [file] = await services.files.pick({ accept: '.png,.jpg,.jpeg,.gif,.webp,.svg' }); if (!file) return; const bytes = file.size <= MAX_LOGO ? new Uint8Array(await file.arrayBuffer()) : null; if (!bytes || !planWeb.logoOf(bytes)) { ui.toast.show(t('planweb.logo.bad'), { kind: 'warn' }); return; } logo = bytes; drawLogo(); } }),
        logo ? ui.button({ title: t('tip.planweb.logo.remove'), label: t('planweb.logo.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', onClick: () => { logo = null; drawLogo(); } }) : null));

      const read = () => { const whole = scope.value === 'whole'; return { heading: fields.heading.value.trim(), publisher: fields.publisher.value.trim(), contact: fields.contact.value.trim(), colour: colour.value, logo, lang: s.lang, stage: fields.stage.value, day: fields.day.value, scope: scope.value, sets: own ? boxes.filter((b) => b.el.checked).map((b) => b.name) : null,
        basics: !!fields.basics.checked, rooms: scope.value !== 'outside' && !!fields.rooms.checked, persons: !!fields.persons.checked, guard: whole && !!fields.guard.checked, drawings: !!fields.drawings.checked, ifcFile: whole && !!fields.ifcFile.checked }; };
      const address = input('address', o.address, { help: t('byggweb.address.help'), placeholder: 'https://' });
      /** Every fault at its field, its section opened, and the first one said. */
      const check = () => {
        const wrong = buildingWeb.faults(read()); if (address.value.trim() && !planWeb.versionAddress(address.value)) wrong.push('address'); for (const w of wrong) { fields[w].error = t('byggweb.fault.' + w); const part = fields[w].closest('dm-collapsible'); if (part && part.details) part.details.open = true; }
        if (!wrong.length) return true; ui.toast.show(t('byggweb.fault.' + wrong[0]), { kind: 'warn' }); fields[wrong[0]].focus(); return false;
      };
      const body = h('div', { class: 'dm-stack', 'data-byggweb': ds.id }, h('p', { class: 'dm-help dm-small', text: t('byggweb.intro') }),
        fold('scope', true, scope, scopeHelp, rows[0], toggle('drawings', s.drawings), rows[1], rows[2]),
        fold('facts', true, toggle('basics', s.basics), toggle('persons', s.persons), boxes.length ? h('fieldset', { class: 'dm-stack-xs' }, h('legend', { class: 'dm-label', text: t('byggweb.sets') }), h('div', { class: 'dm-row-wrap' }, setButton('byggweb.sets.all', true), setButton('byggweb.sets.none', false)), ...boxes.map((b) => b.row)) : null),
        fold('status', true, select('stage', buildingWeb.STAGES.map((x) => ({ value: x, label: t('byggweb.page.stage.' + x) })), s.stage), input('day', s.day, { type: 'date' })),
        fold('look', true, input('heading', s.heading), input('publisher', s.publisher), input('contact', s.contact, { help: t('byggweb.contact.help') }), colour, contrast, logoEl),
        fold('address', false, address));
      drawLogo(); told(); byScope();
      const ok = await ui.dialog.open({ title: t('byggweb.title', { name: ds.name }), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('byggweb.save'), variant: 'primary', value: true, primary: true, check }] });
      return ok === true ? { settings: read(), address: planWeb.versionAddress(address.value) } : null;
    }
    /** The most findings that are listed; the rest are counted and hidden with a choice of their own. */
    const LISTED = 60;
    /**
     * What the website would tell, for the person to look over: what is surely personal data, masked unless it is to stay, and what only may
     * point out a person, a lock or a safe, each with a box to hide it (P-1528). With the IFC file: what lies in it and not on the page, and
     * whether it is to go along all the same, which it does only when that is chosen here (P-1692).
     * @param {any} ctx @param {{found: number, guess?: number, hints: any[], inner: string[], behind: Array<{kind: string, n: number}>, withFile: boolean}} o @returns {Promise<{mask: boolean, hide: Set<string>, file: boolean}|null>}
     */
    async function askOver(ctx, o) {
      const pick = o.found ? /** @type {any} */ (h('dm-select', { label: t('planweb.personal.do'), 'data-byggweb-field': 'personal' })) : null; if (pick) { pick.options = [{ value: 'mask', label: t('planweb.personal.mask') }, { value: 'keep', label: t('planweb.personal.keep') }]; pick.value = 'mask'; }
      const boxes = o.hints.slice(0, LISTED).map((x) => { const el = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-byggweb-hint': x.id })); const words = x.values.length ? `${x.what}: ${x.values.join(', ')}` : x.what; return { ids: [x.id], el, row: h('label', { class: 'dm-check' }, el, h('span', { text: `${words}${x.n > 1 ? ` (${i18n.formatNumber(x.n)})` : ''} – ${t('byggweb.hint.' + x.why)}` })) }; });
      const rest = o.hints.slice(LISTED); if (rest.length) { const el = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-byggweb-hint-rest': '' })); boxes.push({ ids: rest.map((x) => x.id), el, row: h('label', { class: 'dm-check' }, el, h('span', { text: t('byggweb.hint.rest', { n: i18n.formatNumber(rest.length) }) })) }); }
      const all = (on) => () => { for (const b of boxes) b.el.checked = on; };
      const file = o.behind.length ? /** @type {any} */ (h('dm-select', { label: t('byggweb.file.do'), 'data-byggweb-field': 'file' })) : null; if (file) { file.options = [{ value: 'leave', label: t('byggweb.file.leave') }, { value: 'take', label: t('byggweb.file.take') }]; file.value = 'leave'; }
      const body = h('div', { class: 'dm-stack', 'data-byggweb-over': String(o.hints.length), 'data-byggweb-personal': String(o.found) },
        pick ? h('div', { class: 'dm-stack-sm' }, h('h3', { text: t('byggweb.personal') }), h('p', { class: 'dm-warn dm-small', text: shareScan.withGuess(t('byggweb.personal.found', { n: i18n.formatNumber(o.found) }), o.guess) }), pick) : null,
        boxes.length ? h('div', { class: 'dm-stack-sm' }, h('h3', { text: t('byggweb.hint') }), h('p', { class: 'dm-warn dm-small', text: t('byggweb.hint.help') }), h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('byggweb.hint.all'), size: 'sm', title: t('byggweb.hint.all.tip'), 'data-byggweb-hide': 'all', onClick: all(true) }), ctx.ui.button({ label: t('byggweb.hint.none'), size: 'sm', title: t('byggweb.hint.none.tip'), 'data-byggweb-hide': 'none', onClick: all(false) })), h('div', { class: 'dm-stack-xs' }, boxes.map((b) => b.row))) : null,
        o.inner.length ? h('div', { class: 'dm-stack-sm', 'data-byggweb-inner': String(o.inner.length) }, h('h3', { text: t('byggweb.inner') }), h('p', { class: 'dm-warn dm-small', text: t('byggweb.inner.help', { n: i18n.formatNumber(o.inner.length), names: o.inner.slice(0, 8).join(', ') + (o.inner.length > 8 ? ' …' : '') }) })) : null,
        file ? h('div', { class: 'dm-stack-sm', 'data-byggweb-file': '' }, h('h3', { text: t('byggweb.file') }), h('p', { class: 'dm-warn dm-small', text: t('byggweb.file.help') }), h('ul', { class: 'dm-list dm-small' }, o.behind.map((x) => h('li', { 'data-byggweb-behind': x.kind, text: t('byggweb.file.' + x.kind, { n: i18n.formatNumber(x.n) }) }))), file) : null,
        o.withFile ? h('p', { class: 'dm-help dm-small', text: t('byggweb.personal.file') }) : null);
      const ok = await ctx.ui.dialog.open({ title: t('byggweb.over'), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? { mask: !!pick && pick.value === 'mask', hide: new Set(boxes.filter((b) => b.el.checked).flatMap((b) => b.ids)), file: !file || file.value === 'take' } : null;
    }

    /** The website of a model, from the review to the file. @param {any} ctx @param {any} ds @returns {Promise<any|null>} */
    async function create(ctx, ds) {
      const { services, shell, ui } = ctx;
      // A model marked sensitive is not for the public (ISO 19650-5): it is stopped before anything is read.
      if (ds.sensitivity === 'sensitive') { await ui.dialog.open({ title: t('byggweb.stopped'), body: h('p', { 'data-byggweb-stopped': '', text: t('byggweb.stopped.why', { name: ds.name }) }), actions: [{ label: t('common.close'), value: false, primary: true }] }); return null; }
      const reviewed = await review.review(ctx, [ds.id], { to: { kind: 'site' }, open: true }); if (!reviewed) return null;
      const tr = reviewed.transform[ds.id] || {}; const name = await shareScan.nameOf(ds, tr); shell.log(t('byggweb.reading'));
      const copy = await services.datasets.importBytes(await shareScan.copy(ds.id, tr), { name }, { quiet: true });
      try {
        const model = await buildingWeb.gather(copy.id); const key = keyOf(ds); const kept = /** @type {Kept} */ ((await idb.getSetting(key, null)) || {});
        const answer = await ask(ctx, ds, { settings: start(kept, model), address: kept.address || '', model }); if (!answer) return null;
        shell.log(t('byggweb.building')); const content = await buildingWeb.choose(model, answer.settings, { origin: kept.origin }); const texts = buildingWeb.textsOf(content); const found = await shareScan.personalTexts(Object.fromEntries(texts.map((x, i) => [String(i), x])));
        const hints = hintsOf.of(content);
        const asked = !!content.settings.ifcFile; const behind = asked ? await buildingWeb.behind(model, content) : [];
        if (found.length || hints.length || content.inner.length || behind.length) {
          const what = await askOver(ctx, { found: found.length, guess: found.guess, hints, inner: content.inner, behind, withFile: content.settings.ifcFile && (found.length || hints.length) > 0 }); if (!what) return null; if (!what.file) content.settings = Object.assign({}, content.settings, { ifcFile: false }); hintsOf.hide(content, what.hide);
          if (what.mask) { const instead = new Map(); for (const k of found) instead.set(texts[Number(k)], await shareScan.maskText(texts[Number(k)])); buildingWeb.change(content, instead); }
        }
        const file = content.settings.ifcFile ? await modelData.original(copy.id) : null;
        const made = await buildingWeb.build(content, model, { before: before(kept, answer.address), address: answer.address, ifc: file ? file.bytes : null });
        const zip = services.files.safeName(made.name, 'zip'); services.files.download(made.blob, zip); await idb.setSetting(key, remember(kept, made, content, answer.settings, answer.address));
        const done = [t('byggweb.done', { name: zip, n: i18n.formatNumber(content.parts.length), size: i18n.formatBytes(made.blob.size) }), content.left > 0 ? t('byggweb.done.left', { n: i18n.formatNumber(content.left) }) : '', made.left.length ? t('byggweb.done.drawings', { names: made.left.join(', ') }) : '', asked && !file ? t('byggweb.done.nofile') : ''].filter(Boolean).join(' ');
        shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' }); return made;
      } finally { await services.datasets.remove(copy.id, { quiet: true }); }
    }
    return { create, ask, start, before, remember, keyOf };
  });
})();
