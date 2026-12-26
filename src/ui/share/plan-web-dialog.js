// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan as a website, from Dela → Publicera (P-1258; docgen/plan-web makes it; a detailed plan's stage and papers are asked for first in
 * ui/share/plan-web-papers, P-1478–P-1484): the review before sharing first, on a copy
 * of the plan, then one dialog with what the text shows of personal data and of what ought to be mended, the look, the stage with the time
 * for comments, the other versions, the background map and the files to download, and last the folder as a ZIP.
 *
 * What the person chose is kept in the browser per plan (`plan-web.<object identity>`), with the names and addresses of the sections and
 * areas that have been out, so that the next version can say what became of a link to one that is gone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/plan-web', ['ui/base', 'data/plan', 'data/share-scan', 'ui/share/review', 'platform/storage/idb', 'docgen/plan-web', 'data/plan-papers', 'data/plan-stages', 'docgen/plan-web-detail', 'ui/share/plan-web-papers', 'docgen/word-html', 'docgen/word-clean'], (base, plan, shareScan, review, idb, planWeb, papers, stages, detail, paperDialog, word, wordClean) => {
    const { h, t, i18n } = base;
    const MAX_LOGO = 2 * 1024 * 1024; const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** @param {any} ds */
    const keyOf = (ds) => 'plan-web.' + (plan.normId((ds.plan || {}).objektid) || ds.id);
    /** @typedef {{settings?: any, address?: string, out?: Array<{label: string, address: string, made: string}>, known?: Record<string, Record<string, string[]>>}} Kept */

    /**
     * What the next version is to know of this one: its name and address, and each section and area as last seen.
     * @param {Kept} kept @param {any} made what `build` gave @param {any} settings @param {string} address @returns {Kept}
     */
    function remember(kept, made, settings, address) {
      const v = made.list.version; const known = Object.assign({}, kept.known);
      // A detailed plan's provisions and areas have a trace beside the name, by which a new identity is known again.
      for (const kind of Object.keys(made.links)) known[kind] = Object.assign({}, known[kind], Object.fromEntries(Object.entries(made.links[kind]).map(([k, name]) => [k, Array.isArray(name) ? [name[0], v.label, address, name[1]] : [name, v.label, address]])));
      const out = (kept.out || []).filter((x) => (address ? x.address !== address : x.label !== v.label)).concat({ label: v.label, address, made: v.made });
      return { settings: Object.assign({}, settings, { wordFiles: false }), address, out: out.slice(-20), known };
    }
    /** The earlier names, without an address that is this very version's. @param {Kept} kept @param {string} address */
    function before(kept, address) {
      const of = (list) => Object.fromEntries(Object.entries(list || {}).map(([k, v]) => [k, [v[0], v[1], v[2] === address ? '' : v[2]].concat(v.slice(3))]));
      return Object.assign({ avsnitt: {}, omrade: {} }, Object.fromEntries(Object.entries(kept.known || {}).map(([kind, list]) => [kind, of(list)])));
    }
    /** The settings a plan's dialog starts from: those kept, with the stage and the other versions as they are now. @param {Kept} kept @param {any} info */
    function start(kept, info) {
      const own = planWeb.defaults(info); const s = Object.assign({}, own, kept.settings || {});
      // The plan has moved on since the last time: its own stage goes before the kept one, and the old dates with it.
      if (kept.settings && kept.settings.planStage !== own.stage) Object.assign(s, { stage: own.stage, day: own.day, from: '', till: '' });
      // Whether the Word files go along is chosen anew each time (P-1704).
      s.wordFiles = false; s.planStage = own.stage; s.versions = (s.versions || []).map((v) => Object.assign({}, v)); s.basemap = Object.assign({}, own.basemap, s.basemap);
      for (const o of kept.out || []) if (o.address && !s.versions.some((v) => v.url === o.address)) s.versions.push({ label: o.label, url: o.address });
      return s;
    }

    /**
     * The dialog. @param {any} ctx @param {any} ds @param {{settings: any, address: string, report: any, found: number, guess?: number, masked: boolean, procedure?: string, detail?: boolean, notes?: string[], many?: boolean, files?: Array<{name: string, got: any, found: number}>}} o   `files`: the Word files as they would go along (docgen/word-clean);  `procedure`: how a detailed plan is made; its stage is then chosen already;
     *   `many`: all of a municipality's plans (ui/share/plan-web-many), which have no stage together
     * @returns {Promise<{settings: any, address: string, mask: boolean}|null>}
     */
    async function ask(ctx, ds, o) {
      const { ui, services } = ctx; const s = o.settings; const r = o.report; const fields = /** @type {Record<string, any>} */ ({}); const n = (v) => i18n.formatNumber(v);
      const input = (id, key, value, more = {}) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('planweb.' + key), value: str(value), 'data-planweb-field': id }, more))); fields[id] = el; el.addEventListener('input', () => { el.error = ''; }); return el; };
      const select = (id, key, options, value) => { const el = /** @type {any} */ (h('dm-select', { label: t('planweb.' + key), 'data-planweb-field': id })); el.options = options; el.value = value; fields[id] = el; return el; };
      const fold = (id, title, open, ...kids) => h('dm-collapsible', { heading: title, closed: open ? null : '', 'data-planweb-part': id }, h('div', { class: 'dm-stack-sm' }, ...kids));
      const help = (words, id) => h('p', { class: 'dm-help dm-small', 'data-planweb-help': id || null, text: words });

      // The look: the colour's contrast is told as it is chosen, and the page mends it by itself.
      const contrastEl = help('', 'colour');
      const colour = input('colour', 'colour', s.colour, { type: 'color' });
      const told = () => { const l = planWeb.look(colour.value); contrastEl.textContent = t(l.enough ? 'planweb.colour.enough' : 'planweb.colour.low', { ratio: i18n.formatNumber(l.onWhite, { maximumFractionDigits: 1 }) }); };
      let logo = s.logo || null; const logoEl = h('div', { class: 'dm-stack-xs' });
      const drawLogo = () => logoEl.replaceChildren(h('span', { class: 'dm-label', text: t('planweb.logo') }), h('div', { class: 'dm-row-wrap' }, logo ? h('span', { text: t('planweb.logo.there') }) : null,
        ui.button({ label: t('planweb.logo.pick'), icon: 'image', size: 'sm', title: t('planweb.logo.pick.tip'), 'data-planweb-logo': '', onClick: async () => { const [file] = await services.files.pick({ accept: '.png,.jpg,.jpeg,.gif,.webp,.svg' }); if (!file) return; const bytes = file.size <= MAX_LOGO ? new Uint8Array(await file.arrayBuffer()) : null; if (!bytes || !planWeb.logoOf(bytes)) { ui.toast.show(t('planweb.logo.bad'), { kind: 'warn' }); return; } logo = bytes; drawLogo(); } }),
        logo ? ui.button({ title: t('tip.planweb.logo.remove'), label: t('planweb.logo.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', onClick: () => { logo = null; drawLogo(); } }) : null));

      // The stage: the dates of the comments only where there are comments.
      const stage = select('stage', 'stage.which', planWeb.STAGES.map((x) => ({ value: x, label: t('planweb.page.stage.' + x) })), s.stage);
      const day = input('day', 'day', s.day, { type: 'date' }); const draft = help(t('planweb.stage.draft'), 'draft');
      const timed = h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-row-wrap' }, input('from', 'from', s.from, { type: 'date' }), input('till', 'till', s.till, { type: 'date', help: t('planweb.till.help') })), input('comments', 'comments', s.comments, { help: t('planweb.comments.help'), placeholder: 'https://' }));
      const byStage = () => { if (o.many) { for (const el of [stage, draft, day, timed]) el.hidden = true; return; } const on = ['samrad', 'granskning'].includes(stage.value); timed.hidden = !on; day.hidden = on; draft.hidden = stage.value !== 'arbete'; };
      stage.addEventListener('change', byStage); if (o.procedure) stage.toggleAttribute('disabled', true);
      // A detailed plan's times by the law: too short a time for comments, and the weeks the papers are to be there.
      const lawful = h('p', { class: 'dm-warn dm-small', 'data-planweb-help': 'law', role: 'status' });
      const byLaw = () => {
        const short = o.procedure ? papers.tooShort(stage.value, o.procedure, fields.from.value, fields.till.value) : null; const last = o.procedure && stage.value === 'antagen' ? papers.threeWeeks(day.value) : '';
        lawful.textContent = short ? t('planweb.law.short', { n: short.days, has: short.has, ref: short.ref }) : last ? t('planweb.law.weeks', { till: last }) : ''; lawful.hidden = !lawful.textContent;
      };
      for (const el of [fields.from, fields.till, day]) { el.addEventListener('input', byLaw); el.addEventListener('change', byLaw); }

      const versions = s.versions.slice(); const versionsEl = h('div', { class: 'dm-stack-sm' });
      const drawVersions = () => versionsEl.replaceChildren(...versions.map((v, i) => {
        const label = /** @type {any} */ (h('dm-input', { label: t('planweb.version.label'), value: v.label, 'data-planweb-version': String(i) })); const url = /** @type {any} */ (h('dm-input', { label: t('planweb.version.url'), value: v.url, placeholder: 'https://', 'data-planweb-version-url': String(i) }));
        label.addEventListener('input', () => { v.label = label.value; }); url.addEventListener('input', () => { v.url = url.value; });
        return h('div', { class: 'dm-row-wrap' }, label, url, ui.button({ label: t('planweb.version.remove'), icon: 'trash-2', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => { versions.splice(i, 1); drawVersions(); } }));
      }));

      const kind = select('basemap', 'basemap.which', ['none', 'osm', 'xyz', 'wms'].map((x) => ({ value: x, label: t('planweb.basemap.' + x) })), s.basemap.kind);
      const url = input('url', 'basemap.url', s.basemap.url, { placeholder: 'https://' }); const layers = input('layers', 'basemap.layers', s.basemap.layers); const attribution = input('attribution', 'basemap.attribution', s.basemap.attribution);
      const terms = help('', 'basemap');
      const byKind = () => {
        const k = kind.value; url.hidden = attribution.hidden = !['xyz', 'wms'].includes(k); layers.hidden = k !== 'wms'; if (!url.hidden) url.setAttribute('help', t('planweb.basemap.url.' + k));
        terms.textContent = k === 'none' ? t('planweb.basemap.none.help') : (k === 'osm' ? t('planweb.basemap.osm.help') + ' ' : '') + t('planweb.basemap.host.help');
      };
      kind.addEventListener('change', byKind);

      const files = /** @type {any} */ (h('dm-switch', { label: t('planweb.files.word'), 'data-planweb-field': 'wordFiles' })); const filesHelp = help('', 'files'); const sent = o.files || [];
      // What was found in each file and taken out of its copy, or why it stays behind.
      const filesTold = h('ul', { class: 'dm-stack-xs', 'data-planweb-files': String(sent.length) }, sent.map((f) => h('li', { class: f.got.stop || f.found ? 'dm-warn dm-small' : 'dm-small', 'data-planweb-file': f.name, 'data-planweb-file-stop': f.got.stop || null, text: f.got.stop ? wordClean.stopWords(f.got.stop, f.name) : `${f.name}: ${wordClean.told(f.got)}${f.found ? ' ' + shareScan.withGuess(t('planweb.files.beside.personal', { n: f.found }), f.guess) : ''}` })));
      const mask = o.found ? select('mask', 'personal.do', [{ value: 'mask', label: t('planweb.personal.mask') }, { value: 'keep', label: t('planweb.personal.keep') }], 'mask') : null;
      const masking = () => o.masked || (!!mask && mask.value === 'mask');
      const byMask = () => { const none = masking() || !sent.some((f) => !f.got.stop); filesTold.hidden = masking(); files.toggleAttribute('disabled', none); if (none) files.checked = false; files.hidden = !!o.detail; filesHelp.textContent = t('planweb.files.word.' + (o.detail ? 'detail' : !sent.length ? 'none' : masking() ? 'masked' : 'help')); };
      if (mask) mask.addEventListener('change', byMask);

      // The land uses by two letters each (P-1573), offered where the plan has any.
      const letters = o.letters ? /** @type {any} */ (h('dm-switch', { label: t('map.codes'), help: t('plan.labels.codes.help'), 'data-planweb-field': 'letters' })) : null; if (letters) letters.checked = !!s.letters;
      const nameLinks = o.names ? /** @type {any} */ (h('dm-switch', { label: t('planweb.names'), help: t('planweb.names.help'), 'data-planweb-field': 'nameLinks' })) : null; if (nameLinks) nameLinks.checked = s.nameLinks !== false;

      // What the map shows while a chapter is read (P-1741): no choice leaves the map as it starts.
      const kinds = o.chapters || { chapters: [], themes: [] }; const offered = kinds.themes.length > 1 && kinds.chapters.length > 0; const picks = offered ? kinds.chapters.map((c) => ({ c, boxes: kinds.themes.map((g) => { const el = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-planweb-theme': g.id })); el.checked = ((s.chapters || {})[c.key] || []).includes(g.id); return { g, el }; }) })) : [];
      const suggested = help('', 'suggest'); suggested.setAttribute('role', 'status');
      // A chapter with nothing to go by keeps what the person has ticked, and how many got a suggestion is told.
      const suggest = () => {
        const got = picks.filter((p) => p.c.themes.length); for (const p of got) for (const b of p.boxes) b.el.checked = p.c.themes.includes(b.g.id);
        suggested.textContent = got.length ? t('planweb.chapters.suggested', { n: got.length, all: picks.length }) : t('planweb.chapters.suggested.none');
      }; const themesRead = () => (offered ? Object.fromEntries(picks.map((p) => [p.c.key, p.boxes.filter((b) => b.el.checked).map((b) => b.g.id)]).filter(([, list]) => list.length)) : s.chapters || {});
      const chaptersEl = offered ? fold('chapters', t('planweb.chapters'), false, help(t('planweb.chapters.help'), 'chapters'), h('div', {}, ui.button({ label: t('planweb.chapters.suggest'), size: 'sm', title: t('planweb.chapters.suggest.tip'), 'data-planweb-suggest': '', onClick: suggest }), suggested),
        ...picks.map((p) => h('fieldset', { 'data-planweb-chapter': p.c.key }, h('legend', { class: 'dm-small', text: p.c.key }), h('div', { class: 'dm-row-wrap' }, p.boxes.map((b) => h('label', { class: 'dm-check' }, b.el, h('span', { text: b.g.label }))))))) : null;

      const mend = [r.bare ? t('planweb.report.bare', { n: n(r.bare) }) : '', r.skipped ? t('planweb.report.skipped', { n: n(r.skipped) }) : '', r.unlinked ? t('planweb.report.unlinked', { n: n(r.unlinked), all: n(r.areas) }) : '',
        r.reasonless ? t('planweb.report.reasonless', { n: n(r.reasonless), all: n(r.provisions) }) : '',
        r.missing.length ? t('planweb.report.missing', { names: r.missing.slice(0, 8).join(', ') + (r.missing.length > 8 ? ' …' : '') }) : ''].concat(o.notes || []).filter(Boolean);
      const address = input('address', 'address', o.address, { help: t('planweb.address.help'), placeholder: 'https://' });
      const read = () => ({ heading: fields.heading.value.trim(), publisher: fields.publisher.value.trim(), colour: colour.value, logo, stage: o.many ? s.stage : stage.value, day: o.many ? s.day : day.hidden ? '' : day.value, from: timed.hidden ? '' : fields.from.value, till: timed.hidden ? '' : fields.till.value,
        comments: fields.comments.value.trim(), contact: fields.contact.value.trim(), versions: versions.filter((v) => v.label.trim() || v.url.trim()).map((v) => ({ label: v.label.trim(), url: v.url.trim() })),
        basemap: { kind: kind.value, url: url.value.trim(), layers: layers.value.trim(), attribution: attribution.value.trim() }, wordFiles: !files.hasAttribute('disabled') && !!files.checked, letters: !!letters && !!letters.checked, nameLinks: nameLinks ? !!nameLinks.checked : s.nameLinks !== false, chapters: themesRead(), planStage: s.planStage });
      const FIELD = { order: 'till', notill: 'till', basemap: 'url' };
      /** Every fault at its field, its section opened, and the first one said. */
      const check = () => {
        const wrong = planWeb.faults(read()); if (address.value.trim() && !planWeb.versionAddress(address.value)) wrong.push('address');
        for (const w of wrong) { const el = fields[FIELD[w] || w]; if (el && 'error' in el) el.error = t('planweb.fault.' + w); const part = el ? el.closest('dm-collapsible') : versionsEl.closest('dm-collapsible'); if (part && part.details) part.details.open = true; }
        if (!wrong.length) return true;
        ui.toast.show(t('planweb.fault.' + wrong[0]), { kind: 'warn' }); const first = fields[FIELD[wrong[0]] || wrong[0]]; if (first && first.focus) first.focus(); return false;
      };
      const body = h('div', { class: 'dm-stack', 'data-planweb': ds.id }, h('p', { class: 'dm-warn dm-small', 'data-planweb-trial': '', text: t('planweb.trial') }),
        mask ? h('div', { class: 'dm-stack-sm', 'data-planweb-personal': String(o.found) }, h('h3', { text: t('planweb.personal') }), h('p', { class: 'dm-warn dm-small', text: shareScan.withGuess(t('planweb.personal.found', { n: n(o.found) }), o.guess) }), mask) : null,
        mend.length ? h('div', { class: 'dm-stack-xs', 'data-planweb-report': '' }, h('h3', { text: t('planweb.report') }), h('ul', { class: 'dm-stack-xs' }, mend.map((x) => h('li', { text: x })))) : null,
        fold('look', t('planweb.look'), true, input('heading', 'heading', s.heading), input('publisher', 'publisher', s.publisher, { help: t('planweb.publisher.help') }), colour, contrastEl, logoEl, letters, nameLinks), chaptersEl,
        fold('stage', t(o.many ? 'planweb.contact.part' : 'planweb.stage'), !o.many, stage, draft, day, timed, lawful, input('contact', 'contact', s.contact)),
        fold('basemap', t('planweb.basemap'), false, kind, url, layers, attribution, terms),
        fold('versions', t('planweb.versions'), false, address, versionsEl, h('div', {}, ui.button({ label: t('planweb.version.add'), icon: 'plus', size: 'sm', title: t('planweb.version.add.tip'), 'data-planweb-version-add': '', onClick: () => { versions.push({ label: '', url: '' }); drawVersions(); } }))),
        o.many ? null : fold('files', t('planweb.files'), false, files, filesHelp, filesTold));
      drawLogo(); drawVersions(); told(); byStage(); byLaw(); byKind(); files.checked = !!s.wordFiles; byMask(); colour.addEventListener('input', told);
      const ok = await ui.dialog.open({ title: t('planweb.title', { name: ds.name }), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('planweb.save'), variant: 'primary', value: true, primary: true, check }] });
      return ok === true ? { settings: read(), address: planWeb.versionAddress(address.value), mask: masking() } : null;
    }

    /** Another version of a detailed plan, to tell what changed: it leaves with the page, so it goes through the review too. @param {any} ctx @param {any} v from stages.versionsOf @returns {Promise<any|null>} */
    async function otherOf(ctx, v) {
      const ds = ctx.store.get().datasets.find((d) => d.id === v.id); const reviewed = await review.review(ctx, [v.id], { to: { kind: 'site' } }); if (!ds || !reviewed) return null;
      const copy = await ctx.services.datasets.importBytes(await shareScan.copy(v.id, reviewed.transform[v.id] || {}), { name: ds.name }, { quiet: true });
      try {
        const m = await detail.gather(copy.id); const stage = planWeb.STAGES.includes(v.stage) ? i18n.tIn('sv', 'planweb.page.stage.' + v.stage) : i18n.tIn('sv', 'planweb.page.dp.earlier');
        return { rows: m.rows, crs: m.crs, doc: v.description ? await word.read(await wordClean.readable(v.description.bytes)) : null, label: [stage, str(v.day).slice(0, 4)].filter(Boolean).join(' ') };
      } finally { await ctx.services.datasets.remove(copy.id, { quiet: true }); }
    }

    /** A building to try against the plan: only its outside leaves, from a copy that has been through the review. @param {any} ctx @param {any} ds the model @param {any} model the plan's, with its heights gathered @returns {Promise<boolean>} false when the person stopped */
    async function buildingFor(ctx, ds, model) {
      if (ds.sensitivity === 'sensitive') throw new Error(t('planweb.papers.building.sensitive'));
      const reviewed = await review.review(ctx, [ds.id], { to: { kind: 'site' } }); if (!reviewed) return false;
      ctx.shell.log(t('planweb.papers.building.reading')); const copy = await ctx.services.datasets.importBytes(await shareScan.copy(ds.id, reviewed.transform[ds.id] || {}), { name: ds.name }, { quiet: true });
      try { await D.require('docgen/plan-web-3d').building(model, copy.id, ctx.store.get().datasets || []); return true; } finally { await ctx.services.datasets.remove(copy.id, { quiet: true }); }
    }

    /** The website of a plan, from the review to the file. @param {any} ctx @param {any} ds @returns {Promise<any|null>} */
    async function create(ctx, ds) {
      const { services, shell, ui } = ctx;
      const reviewed = await review.review(ctx, [ds.id], { to: { kind: 'site' }, open: true });
      if (!reviewed) return null;
      const tr = reviewed.transform[ds.id] || {}; const name = await shareScan.nameOf(ds, tr);
      shell.log(t('planweb.reading'));
      const copy = await services.datasets.importBytes(await shareScan.copy(ds.id, tr), { name }, { quiet: true });
      try {
        const model = await planWeb.gather(copy.id); const key = keyOf(ds); const kept = /** @type {Kept} */ ((await idb.getSetting(key, null)) || {}); const settings = start(kept, model.info); const notes = []; let own = /** @type {any} */ (null);
        if (model.kind === 'detaljplan') {
          own = await paperDialog.ask(ctx, ds, { stage: settings.stage, papers: settings.papers }); if (!own) return null;
          if (own.stage !== settings.stage) Object.assign(settings, { stage: own.stage, day: stages.dayOf(model.info, own.stage), from: '', till: '' });
          const said = await detail.describe(model, own.description); model.papers = own.papers;
          if (said.other) notes.push(t('planweb.note.other')); if (said.linked === 'words') notes.push(t('planweb.note.words')); if (own.description && said.linked === 'none') notes.push(t('planweb.note.unlinked'));
          if (own.other) { model.other = await otherOf(ctx, own.other); if (!model.other) return null; }
          // The plan in 3D, on the terrain that has been read for the plan itself (P-1482), and a building tried against it (P-1483).
          await D.ensure(['planweb3d'], () => null); await D.require('docgen/plan-web-3d').gather(model, { groundAt: D.require('viz/plan-3d').groundOf(ds.id) });
          if (own.building && !(await buildingFor(ctx, own.building, model))) return null;
        }
        const texts = planWeb.textsOf(model);
        // The Word files hold more than the sections the review saw: chapters without a bookmark, tables, notes.
        const found = await shareScan.personalTexts(Object.fromEntries(texts.map((x, i) => [String(i), x])));
        const sent = /** @type {any[]} */ ([]); for (const f of model.kind === 'detaljplan' ? [] : await planWeb.wordFiles(model)) { const beside = await shareScan.personalTexts(Object.fromEntries(f.got.beside.map((x, i) => [String(i), x]))); sent.push(Object.assign({ found: beside.length, guess: beside.guess }, f)); }
        const masked = !!(tr.side && tr.side._sections === 'mask');
        const named = planWeb.chaptersOf(model); const answer = await ask(ctx, ds, { settings, files: sent, procedure: own ? own.procedure : '', detail: model.kind === 'detaljplan', notes, address: kept.address || '', report: planWeb.report(model), letters: planWeb.lettered(model), names: planWeb.nameable(model), chapters: named, found: masked ? 0 : found.length, guess: found.guess, masked });
        if (!answer) return null;
        if (answer.mask && found.length) { const instead = new Map(); for (const k of found) instead.set(texts[Number(k)], await shareScan.maskText(texts[Number(k)])); planWeb.change(model, instead); }
        // A heading that was masked is another key in the page than in what was chosen.
        const heads = planWeb.chaptersOf(model).chapters; const chosen = answer.settings.chapters || {}; const chapters = heads.length === named.chapters.length ? Object.fromEntries(named.chapters.map((c, i) => [heads[i].key, chosen[c.key] || []])) : chosen;
        shell.log(t('planweb.building'));
        const made = await planWeb.build(model, Object.assign({}, answer.settings, { chapters }), { before: before(kept, answer.address), address: answer.address });
        const file = services.files.safeName(made.name, 'zip'); services.files.download(made.blob, file);
        await idb.setSetting(key, remember(kept, made, Object.assign({}, answer.settings, own ? { papers: own.kept } : {}), answer.address));
        const done = t('planweb.done', { name: file }) + (made.unplaced ? ' ' + t('planweb.unplaced', { n: i18n.formatNumber(made.unplaced) }) : '') + (made.left && made.left.length ? ' ' + t('planweb.done.left', { names: made.left.join(', ') }) : '');
        shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
        return made;
      } finally { await services.datasets.remove(copy.id, { quiet: true }); }
    }
    return { create, ask, start, before, remember, keyOf };
  });
})();
