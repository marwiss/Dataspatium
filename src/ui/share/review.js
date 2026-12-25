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
  D.define('ui/share/review', ['ui/base', 'data/share-scan', 'data/review-memory', 'data/file-marks', 'data/word-files', 'docgen/word-clean', 'data/server-privacy'], (base, shareScan, memory, fileMarks, wordFiles, wordClean, privacy) => {
    const { h, t, i18n } = base;
    const SEP = '\u0000';
    /** So many datasets at a time may be left open. */
    const MANY = 8;
    /** The app's own name as a BCF file's author (data/bcf-xml): it names nobody, so it needs no question. */
    const TOOL_AUTHOR = 'Dataspatium';
    /** Whether a sender's name names somebody. @param {any} name */
    const signs = (name) => !!String(name || '').trim() && String(name).trim() !== TOOL_AUTHOR;

    /**
     * Column findings for one dataset.
     * @param {string} id @returns {Promise<any[]>}
     */
    const findings = (id) => shareScan.columnFindings(id);

    /**
     * What each dataset would bring: `found`, a Map of id to findings, only for datasets with something to show, and `unread`, the
     * ids of those that could not be looked through. They are named in the dialog: a dataset never leaves unreviewed unseen.
     * @param {string[]} ids @param {{words?: boolean, model?: {id: string, bytes: Uint8Array}}} [o] words: they go to outsiders; model: the file that goes in the place of a model's own @returns {Promise<{found: Map<string, any>, unread: string[]}>}
     */
    async function scan(ids, o) {
      const map = new Map();
      /** @type {string[]} */
      const unread = [];
      for (const id of ids) {
        try {
          const look = () => shareScan.inspect(id, o);
          // A few are kept open, for they are read again when they leave; many are let go of one by one.
          const found = await (ids.length > MANY ? D.require('data/datasets').borrow(id, look) : look());
          if (found.columns.length || found.parts.length) map.set(id, found);
        } catch (err) { D.log('review', 'scan failed', id, err); unread.push(id); }
      }
      return { found: map, unread };
    }
    /** A page made of a dataset (docgen/viewers) carries its table and views, never its original files: nothing to choose about them. @param {Map<string, any>} found */
    function withoutFiles(found) {
      for (const [id, list] of Array.from(found)) {
        list.parts = list.parts.filter((p) => p.id !== 'originals' && p.id !== 'attached');
        if (!list.columns.length && !list.parts.length) found.delete(id);
      }
    }
    /** The block that names what the review could not read; null when it read everything. @param {string[]} names */
    function unreadBlock(names) {
      if (!names.length) return null;
      return h('div', { class: 'dm-stack-xs', 'data-review-unread': String(names.length) },
        h('h4', { text: t('review.unread.title') }),
        h('p', { class: 'dm-warn dm-small', text: t('review.unread.help') }),
        h('ul', { class: 'dm-stack-xs' }, names.map((n) => h('li', { text: n }))));
    }
    /** The parts that a copy leaves out unless it is told to keep them (data/share-scan copy). */
    const LEFT_OUT = new Set(['builder', 'reasons']);
    function partLabel(p) {
      const n = i18n.formatNumber(p.count);
      const names = p.kind === 'originals' ? i18n.listOf(p.names || [], 5, p.count) : i18n.listOf(p.names || []);
      switch (p.kind) {
        case 'text': return t('review.part.text', { column: p.column, n });
        case 'side': return i18n.has('review.part.side.' + p.table) ? t('review.part.side.' + p.table, { n }) : t('review.part.side', { table: p.table, n });
        case 'builder': return names ? t('review.part.builder', { names }) : t('review.part.builder.unnamed');
        default: return t('review.part.' + p.kind, { n, names });
      }
    }
    /** Where what leaves reaches others than the person and the project's own places: there a Word file goes as a cleaned copy (P-1708). A page and a website carry no files of a dataset, but for a plan's, whose maker cleans them itself (docgen/plan-web). */
    const OUTSIDE = new Set(['menu', 'bundle', 'icdd', 'logbook']);
    /**
     * The Word files on their way to outsiders: a cleaned copy unless the person says otherwise, and file by file what is there. The choice is
     * not remembered. @param {any} words from data/word-files @param {(choice: string) => void} onChange
     */
    function wordsBlock(words, onChange) {
      const list = h('div', { class: 'dm-stack-xs' });
      const draw = (choice) => {
        const own = choice === 'clean'; const said = (f) => (f.stop ? (own ? wordClean.stopWords(f.stop, f.name) : t('review.words.stays', { name: f.name })) : `${f.name}: ${[f.what ? f.what + '.' : '', f.still].filter(Boolean).join(' ')}`);
        list.replaceChildren(h('p', { class: own ? 'dm-help dm-small' : 'dm-warn dm-small', text: t('review.words.' + choice) }),
          h('ul', { class: 'dm-small dm-stack-xs' }, words.files.slice(0, 20).map((f) => h('li', { class: f.stop && own ? 'dm-warn' : '', 'data-review-word': f.name, text: said(f) })), words.files.length > 20 ? h('li', { text: t('review.words.more', { n: words.files.length - 20 }) }) : null),
          words.unread ? h('p', { class: 'dm-warn dm-small', text: t('review.words.unread', { n: words.unread }) }) : '');
      };
      draw('clean'); return h('div', { class: 'dm-stack-xs', 'data-review-words': String(words.n) }, picker(t('review.part.words', { n: words.n }), ['clean', 'asis'], 'clean', (v) => { draw(v); onChange(v); }), list);
    }
    /** What Word and PDF files that go along as they are hold beside their text (P-1704). @param {any} m from data/file-marks */
    function marksWords(m) {
      const what = ['comments', 'changes'].filter((k) => m[k]).map((k) => t('review.marks.' + k, { n: m[k] })).join(', ');
      return [what ? t('review.marks', { what, files: i18n.listOf(m.files, 5) }) : '', m.names.length ? t('review.marks.names', { names: i18n.listOf(m.names, 5) }) : '', m.unread ? t('review.marks.unread', { n: m.unread }) : ''].filter(Boolean).join(' ');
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
     * pickers get all their choices and start where they would have. @param {Array<{sel: any, key: string, part: any, start: string|null, was: boolean}>} pickers
     * @param {Map<string, string>} choices
     */
    function pythonBlock(pickers, choices) {
      const again = pickers.some((p) => p.start && p.start !== 'keep');
      const note = h('p', { class: 'dm-help dm-small', 'data-review-ifc-python': again ? 'again' : '', text: t(!again ? 'review.ifc.python' : pickers.some((p) => p.was) ? 'review.ifc.python.again' : 'review.ifc.python.first') });
      const btn = /** @type {any} */ (D.require('ui/basic').button({ label: t('review.ifc.start'), icon: 'play', size: 'sm', title: t('review.ifc.start.hint'), 'data-review-ifc-start': '',
        onClick: async () => {
          if (btn.loading) return;
          btn.loading = true;
          try {
            await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.start());
            for (const { sel, key, part, start } of pickers) {
              sel.options = part.withPython.choices.map((c) => ({ value: c, label: t('review.choice.' + c) }));
              sel.value = start || part.withPython.start;
              choices.set(key, sel.value);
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

    /** What kind of personal data a finding is, for the answer about a server (data/server-privacy). @param {any} f a column's finding */
    const columnKind = (f) => 'column.' + f.kind;
    /** @param {any} p a part */
    const partKind = (p) => (p.kind === 'side' ? 'side.' + p.table : p.kind) + (p.marks ? '.marks' : '');
    /** @param {Map<string, any>} found @returns {string[]} */
    const kindsOf = (found) => Array.from(new Set(Array.from(found.values()).flatMap((list) => list.columns.map(columnKind).concat(list.parts.map(partKind)))));
    /**
     * The question about names and other personal data on a server, and the answer given before (P-2410, B-357), over the findings it is about.
     * `rows` are the findings with their choices: an answer sets them all, and one changed by hand makes the answer another for some.
     * @param {{address: string, label: string}} server @param {any} answer from data/server-privacy, or null @param {Array<{kind: string, label: string, set: (v: string) => void, value: () => string, replaced: string}>} rows
     */
    function serverQuestion(server, answer, rows) {
      const news = new Set(privacy.unanswered(answer, rows.map((r) => r.kind))); const asked = news.size > 0;
      let now = asked ? '' : answer.answer; let touched = false;
      const wrong = h('p', { class: 'dm-error', role: 'alert' });
      const sel = /** @type {any} */ (h('dm-select', { label: t('review.server.choice'), 'data-review-server-choice': '' }));
      const offer = () => { sel.options = [...(now ? [] : [{ value: '', label: t('review.server.choose') }]), ...['keep', 'replace', 'own'].map((v) => ({ value: v, label: t('review.server.' + v) }))]; sel.value = now; };
      /** What each finding gets under an answer. @param {string} v */
      const set = (v) => { for (const r of rows) r.set(v === 'keep' ? 'keep' : r.replaced); };
      sel.addEventListener('change', () => { now = sel.value; touched = true; wrong.textContent = ''; if (now === 'keep' || now === 'replace') set(now); offer(); });
      offer();
      const known = rows.filter((r) => news.has(r.kind)).map((r) => r.label);
      const el = h('div', { class: 'dm-stack-sm', 'data-review-server': asked ? (answer ? 'again' : 'first') : 'known' },
        h('p', { text: !asked ? t('review.server.known', { server: server.label }) : answer ? t('review.server.again', { server: server.label, list: i18n.listOf(Array.from(new Set(known)), 5) }) : t('review.server.first', { server: server.label }) }), sel, wrong);
      // What was answered of a kind stands, also while a new kind is asked about.
      for (const r of rows) if (!news.has(r.kind)) r.set(answer.kinds[r.kind] === 'keep' ? 'keep' : r.replaced);
      return {
        el, asked,
        /** A finding was chosen about by hand. */ byHand: () => { now = 'own'; touched = true; wrong.textContent = ''; offer(); },
        /** Whether there is an answer; what is missing is said. */ check: () => { if (now) return true; wrong.textContent = t('review.server.missing'); return false; },
        /** Kept once the person goes on, when it is new or another than before. @param {boolean} [again] */
        async keep(again) {
          if (!asked && !touched && !again) return;
          /** @type {Record<string, 'keep'|'replace'>} */ const kinds = {};
          for (const r of rows) { const v = r.value(); const as = now === 'keep' || now === 'replace' ? (again && v !== (now === 'keep' ? 'keep' : r.replaced) ? 'replace' : now) : v === 'keep' && v !== r.replaced ? 'keep' : 'replace'; kinds[r.kind] = kinds[r.kind] === 'replace' ? 'replace' : as; }
          await privacy.keep(server.address, now === 'keep' ? 'keep' : now === 'replace' ? 'replace' : 'own', kinds);
        },
      };
    }
    /** Nothing was asked: what the answer did is said, with the way to change it. @param {any} ctx @param {string} connectorId @param {{label: string}} server @param {string[]} given the answers that were used */
    function saidAnswer(ctx, connectorId, server, given) {
      const how = given.every((x) => x === 'keep') ? 'keep' : given.some((x) => x === 'keep') ? 'own' : 'replace'; const text = t('review.server.used.' + how, { server: server.label });
      if (ctx.shell && ctx.shell.log) ctx.shell.log(text, 'info');
      D.require('ui/overlays').toast.show(text, { kind: 'info', action: { label: t('review.server.change'), title: t('review.server.setting'), onClick: () => { void D.require('ui/share/server-answer').open(connectorId, server.label); } } });
    }

    /**
     * The dialog. Resolves with { transform, extras, findings } (transform may be empty) or null when the user cancelled.
     * Nothing is shown when no dataset holds anything to decide on or is marked sensitive (`marked`). With `options.include` (a
     * bundle) the charts, dashboards, notebooks, templates and scripts that would follow are scanned too, and `extras` maps their
     * paths to the choices. With `options.open` the way out reaches anyone (a published site), and internal datasets are named too.
     * With `options.to` (data/review-memory Recipient) the review starts on what was chosen for the same recipient last time and gives
     * the same codes; who is new since then is named, and to keep what was replaced before is asked about once more. The choices are
     * kept when they are made, or for a server's document by the sender through the result's `remember(to, version)`, once it is there.
     * With `options.server` (the id of the source it goes to) the first time asks whether names and other personal data are kept there or
     * replaced with codes, and nothing goes without an answer. The answer is kept for the server's address and used without a question from
     * then on, until a kind of personal data comes that was not there when it was given (P-2410, B-357).
     * With `options.versionOf` (the ids of models that go as the next version of the server document they came from) and nothing
     * remembered, that version decides (`options.base` reads it): replaced there, replaced here; there by name, the people, the owner
     * history and the header start kept, since the earlier versions hold them already.
     * With `options.versions` (how many saved versions would follow, to a folder on the computer) the dialog says that they are not
     * looked through and asks whether they go too: the answer is the result's `versions`.
     * With `options.strict` (a building handed over, P-2006) nothing is remembered from before or for the next time: every choice starts on taking personal data out, also
     * in a model whose cleaning needs Python that is not started yet.
     * With `options.author` (the name the app writes as the sender in what is made: a package's, a container's) the dialog asks about it
     * too, also when nothing else is found; the result's `author` is '' unless the person keeps it (P-1897).
     * @param {any} ctx @param {string[]} ids @param {{include?: any, open?: boolean, versionOf?: string[], versions?: number, to?: any, strict?: boolean, author?: string, server?: string|null, base?: () => Promise<Uint8Array|null>}} [options]
     */
    /**
     * The datasets under a share-alike licence (the BIM4LCA sample models, CC BY-SA 4.0) among those leaving, as a block that says
     * the copy goes on under the same licence with the credit; null when there are none. @param {any} ctx @param {string[]} ids
     */
    function shareAlike(ctx, ids) {
      const set = new Set(ids);
      const list = ctx.store.get().datasets.filter((d) => set.has(d.id) && d.source && d.source.shareAlike);
      if (!list.length) return null;
      return h('div', { class: 'dm-stack-xs', 'data-review-share-alike': String(list.length) }, list.map((d) => h('p', { class: 'dm-warn dm-small', text: t('license.sharealike', { name: d.name, license: String(d.source.license || ''), attribution: String(d.source.attribution || d.source.publisher || '') }) })));
    }
    /**
     * What is remembered of a dataset for the recipient, and what the review adds to it: `was(key)` the choice last time, `start` the
     * one to begin with, `news` those who were not there then. @param {string} id @param {any} list its findings @param {any} options
     */
    async function remembered(id, list, options) {
      const versionOf = (options.versionOf || []).includes(id);
      const ifc = list.parts.filter((p) => p.kind.startsWith('ifc.'));
      let entry = options.strict ? null : await memory.find(id, options.to);
      let before = null;
      if (!entry && versionOf && ifc.length && options.base) {
        try {
          const bytes = await options.base();
          const own = bytes ? await shareScan.peopleOf(id) : null;
          if (own) before = memory.prior(own, await D.require('data/ifc-step').personal(bytes));
        } catch (err) { D.log('review', 'the version on the server not read', err); }
      }
      const ds = await D.require('data/datasets').get(id).catch(() => null);
      const cde = ds && ds.source && ds.source.cde;
      const to = options.to;
      const m = {
        entry, before, own: !!(to && cde && to.kind === 'server' && to.connectorId === cde.connectorId && String(to.documentId) === String(cde.documentId)),
        salt: entry ? entry.salt : shareScan.randomSalt(), standIns: Object.assign({}, entry && entry.standIns), codes: Object.assign({}, entry ? entry.codes : before ? before.codes : {}),
        version: entry ? entry.version : before && cde ? String(cde.versionIndex || '') : '',
        /** @param {string} key @returns {{choice: string, version: string}|null} */
        was: (key) => (m.entry ? m.entry.choices[key] || null : m.before && m.before.state === 'replaced' && (key === 'ifc:persons' || key === 'ifc:owner') ? { choice: key === 'ifc:persons' ? m.before.choice : 'hash', version: m.version } : null),
        /** @param {string} key @param {string[]} choices @param {string} normal */
        start(key, choices, normal) {
          const was = m.was(key);
          if (was && choices.includes(was.choice)) return was.choice;
          const kept = m.entry && ifc.length && Object.entries(m.entry.choices).filter(([k]) => k.startsWith('ifc:')).every(([, c]) => c.choice === 'keep');
          return key.startsWith('ifc:') && versionOf && choices.includes('keep') && (kept || (m.before && m.before.state === 'named')) ? 'keep' : normal;
        },
        /** @param {string} key @param {string[]} who @returns {Promise<string[]>} */
        async news(key, who) {
          const known = m.entry && m.entry.known[key];
          if (!known) return [];
          const had = new Set(known); const out = [];
          for (const w of Array.from(new Set(who))) if (!had.has(await memory.code(m.salt, w))) out.push(w);
          return out;
        },
      };
      return m;
    }
    async function review(ctx, ids, options = {}) {
      const { found, unread } = await scan(ids, { words: !!options.to && OUTSIDE.has(options.to.kind), model: options.model });
      const server = found.size && !options.strict ? await privacy.serverOf(options.server) : null;
      const answer = server ? await privacy.get(server.address) : null;
      /** The findings with their choices, for the answer about the server. @type {Array<{kind: string, label: string, set: (v: string) => void, value: () => string, replaced: string}>} */ const asks = [];
      /** @type {any} */ let question = null;
      const byHand = () => { if (question) question.byHand(); };
      if (options.to && options.to.kind === 'page') withoutFiles(found);
      let others = [];
      let extrasUnread = false;
      if (options.include) { try { others = await shareScan.extras(ids, options.include); } catch (err) { D.log('review', 'extras failed', err); extrasUnread = true; } }
      const sensitive = marked(ctx, ids, options.open);
      const alike = shareAlike(ctx, ids);
      const signed = signs(options.author); let sender = signed ? 'unnamed' : 'keep';
      const author = () => (sender === 'keep' ? String(options.author || '').trim() : '');
      if (!found.size && !others.length && !unread.length && !extrasUnread && !sensitive.length && !alike && !options.versions && !signed) return { transform: {}, extras: {}, findings: found, author: author() };
      const names = new Map(ctx.store.get().datasets.concat(ctx.store.get().trash || []).map((d) => [d.id, d.name]));
      /** @type {Map<string, string>} */
      const choices = new Map();
      /** The parts by key, for what a choice carries along (the pieces of a model's free text). */
      const partsByKey = new Map();
      const ifcPickers = [];
      const rows = [];
      let keptForVersion = false;
      /** @type {Map<string, any>} */
      const memories = new Map();
      /** Who each part names, by key, for what is kept. @type {Map<string, string[]>} */
      const whoOf = new Map();
      const newRow = async (m, key, what, who) => {
        whoOf.set(key, who);
        const news = await m.news(what, who);
        if (news.length) rows.push(h('p', { class: 'dm-help dm-small', 'data-review-new': what, text: t('review.memory.new', { n: news.length, since: since(m.version), names: news.slice(0, 5).join(', ') }) }));
      };
      for (const [id, list] of found) {
        rows.push(h('h4', { class: 'dm-own-name', text: names.get(id) || id }));
        const m = await remembered(id, list, options);
        memories.set(id, m);
        const resets = [];
        if (m.entry || (m.before && m.before.state === 'replaced')) rows.push(memoryBlock(id, m, options.to, resets));
        for (const f of list.columns) {
          const key = id + SEP + 'column' + SEP + f.column;
          const offer = shareScan.columnChoices(f);
          const start = m.start('column:' + f.column, offer.choices, offer.start);
          choices.set(key, start);
          const sel = picker(`${t('review.kind.' + f.kind)}: ${f.column}`, offer.choices, start, (v) => { choices.set(key, v); byHand(); }, { 'data-review-column': f.column });
          asks.push({ kind: columnKind(f), label: `${t('review.kind.' + f.kind)}: ${f.column}`, value: () => String(choices.get(key)), set: (v) => { sel.value = v; choices.set(key, v); },
            replaced: (m.was('column:' + f.column) || { choice: 'keep' }).choice !== 'keep' && offer.choices.includes(m.was('column:' + f.column).choice) ? m.was('column:' + f.column).choice : f.kind === 'person.maybe' ? 'hash' : offer.start });
          resets.push(() => { sel.value = offer.start; choices.set(key, offer.start); });
          rows.push(sel);
          if (options.to && f.kind !== 'position') await newRow(m, key, 'column:' + f.column, await shareScan.columnValues(id, f.column));
        }
        for (const p of list.parts) {
          const key = id + SEP + 'part' + SEP + p.id;
          if (p.kind === 'words') { choices.set(key, 'clean'); partsByKey.set(key, p); rows.push(wordsBlock(p.words, (v) => choices.set(key, v))); continue; }
          // What was replaced last time is so again also when Python does not run yet: it is started when the person goes on.
          // A model that names people starts on pseudonymising them, also then (K33).
          const again = p.needsPython && (m.was(p.id) || {}).choice ? m.was(p.id).choice !== 'keep' : p.needsPython && (!!(m.entry || m.before) || !!options.strict || list.parts.some((x) => x.id === 'ifc:persons')) && m.start(p.id, p.withPython.choices, p.withPython.start) !== 'keep';
          const offer = again ? p.withPython : p;
          const start = m.start(p.id, offer.choices, offer.start);
          if (start === 'keep' && p.kind.startsWith('ifc.') && m.before && m.before.state === 'named') keptForVersion = true;
          choices.set(key, start);
          partsByKey.set(key, p);
          const sel = picker(partLabel(p), offer.choices, start, (v) => { choices.set(key, v); byHand(); }, p.kind.startsWith('ifc.') ? { 'data-review-ifc': p.id.slice(4) } : null);
          resets.push(() => { sel.value = offer.start; choices.set(key, offer.start); });
          const later = p.needsPython ? { sel, key, part: p, start: again || m.entry || options.strict || (m.before && m.before.state === 'named') ? start : null, was: !!m.was(p.id) } : null;
          if (later) ifcPickers.push(later);
          // What it is replaced by when the answer is codes: as before, else as the review itself begins. Python starts when the person goes on.
          const full = p.needsPython ? p.withPython : p; const was = (m.was(p.id) || { choice: 'keep' }).choice;
          asks.push({ kind: partKind(p), label: partLabel(p), value: () => String(choices.get(key)), replaced: was !== 'keep' && full.choices.includes(was) ? was : full.start,
            set: (v) => { if (v !== 'keep' && !p.choices.includes(v)) sel.options = full.choices.map((/** @type {string} */ c) => ({ value: c, label: t('review.choice.' + c) })); sel.value = v; choices.set(key, v); if (later) later.start = v; } });
          rows.push(sel);
          if (p.marks) rows.push(h('p', { class: 'dm-warn dm-small', 'data-review-marks': `${p.marks.comments} ${p.marks.changes}`, text: marksWords(p.marks) }));
          if (p.who) await newRow(m, key, p.id, p.who);
        }
      }
      if (keptForVersion) rows.push(h('p', { class: 'dm-help dm-small', 'data-review-ifc-version': '', text: t('review.ifc.version') }));
      if (server) { question = serverQuestion(server, answer, asks); for (const m of memories.values()) m.forgotten = byHand; }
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
      const bySender = signed ? picker(t('review.sender', { name: String(options.author).trim() }), ['unnamed', 'keep'], sender, (v) => { sender = v; }, { 'data-review-sender': '' }) : null;
      let versions = 'follow';
      if (options.versions) {
        rows.push(picker(t('review.versions', { n: i18n.formatNumber(options.versions) }), ['follow', 'stay'], versions, (v) => { versions = v; }, { 'data-review-versions': String(options.versions) }));
        rows.push(h('p', { class: 'dm-help dm-small', text: t('review.versions.help') }));
      }
      const body = h('div', { class: 'dm-stack' },
        sensitive.length ? markedBlock(sensitive, options.open) : null,
        unreadBlock(unread.map((id) => names.get(id) || id).concat(extrasUnread ? [t('review.extras')] : [])),
        alike,
        question ? question.el : null,
        rows.length ? h('p', { class: 'dm-help', text: t('review.help') }) : null,
        rows.length ? h('div', { class: 'dm-stack-sm' }, rows) : null,
        bySender,
        h('p', { class: 'dm-help dm-small', text: t('review.note') }),
        h('p', { class: 'dm-help dm-small', text: t('review.note.log') }),
        h('p', { class: 'dm-help dm-small', text: t('review.note.extras') }));
      // Answered before, for every kind there is: it goes as answered. What else the person is to see is shown all the same.
      const quiet = !!question && !question.asked && !sensitive.length && !unread.length && !extrasUnread && !alike && !others.length && !options.versions && !signed;
      const ok = quiet || await ctx.ui.dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t(sensitive.length || unread.length || extrasUnread ? 'review.sensitivity.continue' : 'review.continue'), variant: 'primary', value: true, primary: true, check: question ? question.check : undefined }] });
      if (ok !== true) return null;
      const memoryKey = (key) => { const [, type, what] = key.split(SEP); return type === 'column' ? 'column:' + what : what; };
      // Names that were taken out before and would now go: asked about once, and what is chosen then holds the next time.
      const back = Array.from(choices).filter(([key, choice]) => { const w = memories.get(key.split(SEP)[0]).was(memoryKey(key)); return choice === 'keep' && w && w.choice !== 'keep'; }).map(([key]) => key);
      if (back.length) {
        const list = back.map((key) => { const w = memories.get(key.split(SEP)[0]).was(memoryKey(key)); const p = partsByKey.get(key); return t('review.memory.back.item', { what: p ? partLabel(p) : key.split(SEP)[2], since: since(w.version) }); });
        const again = await ctx.ui.dialog.open({ title: t('review.memory.back.title'), help: 'dela#granskning-före-delning',
          body: h('div', { class: 'dm-stack', 'data-review-back': String(back.length) }, h('p', { class: 'dm-warn', text: t('review.memory.back.text') }), h('ul', { class: 'dm-stack-xs' }, list.map((x) => h('li', { text: x })))),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('review.memory.back.send'), value: 'send' }, { label: t('review.memory.back.replace'), variant: 'primary', value: 'replace', primary: true }] });
        if (again !== 'send' && again !== 'replace') return null;
        if (again === 'replace') for (const key of back) choices.set(key, memories.get(key.split(SEP)[0]).was(memoryKey(key)).choice);
      }
      if (Array.from(choices).some(([key, choice]) => choice !== 'keep' && key.includes(SEP + 'part' + SEP + 'ifc:')) && !shareScan.pythonRuns()) {
        try { await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.start()); } catch (err) {
          D.log('review', 'python start failed', err);
          await ctx.ui.dialog.open({ title: t('review.title'), body: h('p', { class: 'dm-error', text: t('review.ifc.start.stopped', { error: String((err && err.message) || err) }) }), actions: [{ label: t('common.close'), value: false, primary: true }] });
          return null;
        }
      }
      if (question) {
        // An answer that cannot be kept holds for this time, and the question comes again.
        await question.keep(back.length > 0).catch((/** @type {any} */ err) => D.log('review', 'the answer was not kept', err));
        if (quiet) saidAnswer(ctx, String(options.server), /** @type {any} */ (server), asks.map((r) => (r.value() === 'keep' ? 'keep' : 'replace')));
      }
      const transform = {};
      for (const [key, choice] of choices) {
        const [id, type, what] = key.split(SEP);
        // What stays needs no word, but for the builder and the reasons of a climate declaration: a copy that is not told to keep them leaves them out.
        if (choice === 'asis' || (choice === 'keep' && !(type === 'part' && LEFT_OUT.has(what)))) continue;
        const m = memories.get(id);
        // Always what the copy is made with, also when the recipient is known only once it has gone (a new document).
        const tr = transform[id] || (transform[id] = Object.assign({ drop: [], hash: [], mask: [], side: {} }, { salt: m.salt, standIns: m.standIns, codes: m.codes, leaveCodes: m.own }));
        put(tr, type, what, choice, partsByKey.get(key));
      }
      /** Keep the choices and the codes for the next time. @param {any} to @param {string|number} [version] the version they went in */
      const remember = async (to, version) => {
        for (const [id, m] of memories) {
          const n = String(version || '');
          const entry = { at: new Date().toISOString(), version: n || (m.entry ? m.entry.version : ''), salt: m.salt, choices: Object.assign({}, m.entry && m.entry.choices), known: Object.assign({}, m.entry && m.entry.known), standIns: m.standIns, codes: m.codes };
          for (const [key, choice] of choices) {
            if (key.split(SEP)[0] !== id) continue;
            const what = memoryKey(key); if (what === 'words') continue;
            // A proposal has no version yet: the one where the same was chosen last still tells.
            const was = entry.choices[what];
            entry.choices[what] = { choice, version: n || (was && was.choice === choice ? was.version : '') };
            if (whoOf.has(key)) entry.known[what] = Array.from(new Set((entry.known[what] || []).concat(await memory.codes(m.salt, whoOf.get(key) || []))));
          }
          await memory.keep(id, to, entry).catch((err) => D.log('review', 'the choices were not kept', err));
        }
      };
      if (options.to && options.to.kind !== 'server' && !options.strict) await remember(options.to);
      return { transform, extras, findings: found, versions, remember, author: author() };
    }
    /** A choice other than keeping, written into what a copy is made with (data/share-scan copy). @param {any} tr {drop, hash, mask, side} @param {string} type column or part @param {string} what the column's name or the part's id @param {string} choice @param {any} [part] */
    function put(tr, type, what, choice, part) {
      if (type === 'column') { tr[choice].push(what); return; }
      const at = what.indexOf(':');
      const group = at > 0 ? what.slice(0, at) : what;
      const name = at > 0 ? what.slice(at + 1) : '';
      if (group === 'text') tr[choice === 'drop' ? 'drop' : 'mask'].push(name);
      else if (group === 'side') tr.side[name] = choice;
      else if (group === 'ifc') {
        const ifc = tr.ifc || (tr.ifc = {});
        ifc[name] = choice;
        if (part && part.matches) ifc.matches = part.matches;
      } else tr[group] = group === 'clashes' || LEFT_OUT.has(group) ? choice : true;
    }
    /** @param {string} version */
    const since = (version) => (version ? t('review.memory.version', { n: version }) : t('review.memory.last'));
    /** What the review builds on, with the button that forgets it. @param {string} id @param {any} m @param {any} to @param {Array<() => void>} resets */
    function memoryBlock(id, m, to, resets) {
      const note = h('p', { class: 'dm-help dm-small', text: t(m.entry ? 'review.memory.used' : 'review.memory.found', { since: since(m.version) }) });
      const el = h('div', { class: 'dm-stack-xs', 'data-review-memory': m.entry ? 'kept' : 'found' }, note);
      if (!m.entry) return el;
      const btn = D.require('ui/basic').button({ label: t('review.memory.forget'), icon: 'rotate-ccw', size: 'sm', title: t('review.memory.forget.hint'), 'data-review-forget': '', onClick: async () => {
        await memory.forget(id, to);
        Object.assign(m, { entry: null, salt: shareScan.randomSalt(), codes: {}, version: '' });
        for (const k of Object.keys(m.standIns)) delete m.standIns[k];
        for (const fn of resets) fn();
        if (m.forgotten) m.forgotten();
        for (const x of Array.from((el.parentElement || el).querySelectorAll('[data-review-new]'))) x.remove();
        note.textContent = t('review.memory.forgotten'); btn.remove();
      } });
      el.append(h('div', null, btn));
      return el;
    }

    /**
     * Whether to go on when nothing can be changed in what leaves, as when a workspace is pushed to GitHub: a pseudonymised
     * copy could not be fetched back. Shows what is there, and the datasets marked sensitive; nothing to show means yes.
     * @param {any} ctx @param {string[]} ids @param {{open?: boolean, to?: any, server?: string|null}} [options] @returns {Promise<boolean>}
     */
    async function warn(ctx, ids, options = {}) {
      const { found, unread } = await scan(ids);
      const sensitive = marked(ctx, ids, options.open);
      const alike = shareAlike(ctx, ids);
      if (!found.size && !unread.length && !sensitive.length && !alike) return true;
      // Kept is what was answered for the server, of every kind there is: the file goes as it is, and what is shown otherwise says so.
      const server = found.size && !unread.length && !sensitive.length && !alike ? await privacy.serverOf(options.server) : null; const answer = server ? await privacy.get(server.address) : null;
      if (server && answer && kindsOf(found).every((k) => Object.prototype.hasOwnProperty.call(answer.kinds, k) && answer.kinds[k] === 'keep')) { saidAnswer(ctx, String(options.server), server, ['keep']); return true; }
      const names = new Map(ctx.store.get().datasets.concat(ctx.store.get().trash || []).map((d) => [d.id, d.name]));
      const body = h('div', { class: 'dm-stack' },
        sensitive.length ? markedBlock(sensitive, options.open) : null,
        unreadBlock(unread.map((id) => names.get(id) || id)),
        alike,
        found.size ? h('p', { 'data-review-warn': options.to ? 'server' : '', text: options.to ? t(options.to.project ? 'review.warn.server' : 'review.warn.server.only', options.to) : t('review.warn.help') }) : null,
        found.size ? h('ul', { class: 'dm-stack-xs' }, Array.from(found, ([id, list]) => h('li', { text: `${names.get(id) || id}: ${list.columns.map((f) => f.column).concat(list.parts.map((p) => partLabel(p) + (p.marks ? `. ${marksWords(p.marks)}` : ''))).join(', ')}` }))) : null);
      const ok = await ctx.ui.dialog.open({ title: t('review.warn.title'), help: 'dela#granskning-före-delning', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t(sensitive.length || unread.length ? 'review.sensitivity.continue' : 'review.continue'), variant: 'primary', value: true, primary: true }] });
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
     * With `ops` the steps go as well, and the server makes them before the changes: a value taken out of the changes alone would go in
     * its step all the same. Then the steps, the changes' new values and the words are reviewed as one (`steps`), and what is coded has
     * the same code in all of them (P-2499). Without steps the words of the issue are reviewed after the changes.
     * @param {any} ctx @param {{changes: any[], server: string, project: string, ops?: any[], words?: Record<string, string>, datasetId?: string, connectorId?: string, documentId?: string}} info
     * @returns {Promise<{changes: any[], dropped: number, ops?: any[], words: Record<string, string>}|null>}
     */
    async function changeSet(ctx, info) {
      const changes = info.changes || []; const whose = { datasetId: String(info.datasetId || ''), connectorId: String(info.connectorId || ''), documentId: String(info.documentId || ''), server: info.server };
      if (info.ops) {
        const out = await steps(ctx, Object.assign({ ops: [info.ops, changes.map((c) => (c && c.new !== undefined ? c.new : null))], words: info.words }, whose)); if (!out) return null;
        return { changes: out.coded ? changes.map((c, i) => (c && c.new !== undefined ? Object.assign({}, c, { new: out.ops[1][i] }) : c)) : changes, dropped: 0, ops: out.ops[0], words: out.words };
      }
      const left = await fewer(ctx, info, changes); if (!left) return null;
      const said = await words(ctx, Object.assign({ words: info.words || {} }, whose)); return said ? Object.assign(left, { words: said }) : null;
    }
    /** The changes without steps: those whose new value holds personal data, kept or taken out. @param {any} ctx @param {any} info @param {any[]} changes @returns {Promise<{changes: any[], dropped: number}|null>} */
    async function fewer(ctx, info, changes) {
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
     * The title and the description of an issue that goes to the model's server, reviewed by themselves (P-2499).
     * @param {any} ctx @param {{words: Record<string, string>, datasetId: string, connectorId: string, documentId: string, server?: string}} info
     * @returns {Promise<Record<string, string>|null>} the words to send, or null when the person cancels
     */
    async function words(ctx, info) { const out = await steps(ctx, Object.assign({ ops: [], about: 'words' }, info)); return out && out.words; }

    /** A text of a step that is no words: a GlobalId, a ref of the change set's own, a number. */
    const NO_WORDS = /^([0-3][0-9A-Za-z_$]{21}|new-\d+|[\d.,\s-]*)$/;
    /**
     * The steps of a change set on their way to the model's server to be run there (P-2108, ui/share/server-run), with the words of an issue
     * that carries them: identity numbers, e-mail addresses and telephone numbers in their texts are kept or go as codes, as was answered for
     * the server, which is asked about the first time (P-2410). A code is made as the model's own review makes them for the document, so
     * that the same value has the same code. Persons whom a step names by a field of its own are taken out before (ai/write-tools forServer).
     * @param {any} ctx
     * @param {{ops: any[], words?: Record<string, string>, datasetId: string, connectorId: string, documentId: string, server?: string, salt?: string, about?: 'steps'|'words'}} info server: its name; about: what the question speaks of; salt: what an earlier run of the same steps was coded with
     * @returns {Promise<{ops: any[], words: Record<string, string>, coded: number, salt: string}|null>} copies to send, or null when the person cancels
     */
    async function steps(ctx, info) {
      const words = Object.assign({}, info.words || {}); const texts = new Set();
      /** Every text of a step, given to `fn`, whose answer stands in its place. @param {any} v @param {(x: string) => string} fn @param {string} [key] @returns {any} */
      const each = (v, fn, key) => (typeof v === 'string' ? (key === 'tool' || NO_WORDS.test(v) ? v : fn(v)) : Array.isArray(v) ? v.map((x) => each(x, fn)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, each(x, fn, k)])) : v);
      each([info.ops, words], (x) => { texts.add(x); return x; });
      const entry = await memory.find(info.datasetId, { kind: 'server', connectorId: info.connectorId, documentId: info.documentId });
      const salt = info.salt || (entry && entry.salt) || shareScan.randomSalt();
      const { matches } = await shareScan.personalPieces(Array.from(texts));
      if (!matches.length) return { ops: info.ops, words, coded: 0, salt };
      const server = await privacy.serverOf(info.connectorId); const answer = server ? await privacy.get(server.address) : null;
      let choice = 'hash'; /** @type {any} */ let question = null;
      const about = info.about === 'words' ? 'topic' : 'steps'; const label = t(`review.${about}.found`, { n: matches.length });
      const sel = picker(label, ['hash', 'keep'], choice, (v) => { choice = v; if (question) question.byHand(); }, { 'data-review-steps': String(matches.length) });
      if (server) question = serverQuestion(server, answer, [{ kind: 'ifc.text', label, value: () => choice, set: (v) => { choice = v === 'keep' ? 'keep' : 'hash'; sel.value = choice; }, replaced: 'hash' }]);
      const quiet = !!question && !question.asked;
      const body = h('div', { class: 'dm-stack', 'data-review-steps-dialog': '' }, h('p', { text: t(`review.${about}.help`, { server: server ? server.label : String(info.server || '') }) }), question ? question.el : null, sel, h('p', { class: 'dm-help dm-small', text: t(`review.${about}.note`) }));
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const ok = quiet || await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true, check: question ? question.check : undefined }] });
      if (ok !== true) return null;
      if (question) {
        await question.keep().catch((/** @type {any} */ err) => D.log('review', 'the answer was not kept', err));
        if (quiet) saidAnswer(ctx || {}, info.connectorId, /** @type {any} */ (server), [choice === 'keep' ? 'keep' : 'replace']);
      }
      if (choice === 'keep') return { ops: info.ops, words, coded: 0, salt };
      const pieces = matches.sort((a, b) => b.length - a.length); const codes = await memory.codes(salt, pieces); const code = new Map(pieces.map((p, i) => [p, codes[i]]));
      const coded = (/** @type {string} */ x) => pieces.reduce((said, p) => said.split(p).join(String(code.get(p))), x);
      return { ops: each(info.ops, coded), words: each(words, coded), coded: matches.length, salt };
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
      const choices = { who: 'hash', texts: 'mask', pictures: 'keep', organisation: 'keep', words: 'clean' };
      const [inWord, others] = [true, false].map((yes) => list.flatMap((p) => p.verifications || []).flatMap((v) => v.files || []).filter((f) => f.bytes && wordFiles.isWord(String(f.name || '')) === yes).map((f) => ({ name: String(f.name || ''), size: f.bytes.byteLength, read: async () => f.bytes })));
      const marks = await fileMarks.lookAll(others); const words = await wordFiles.lookAll(inWord);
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
        marks.comments || marks.changes || marks.names.length || marks.unread ? h('p', { class: 'dm-warn dm-small', 'data-review-marks': `${marks.comments} ${marks.changes}`, text: marksWords(marks) }) : null,
        words ? wordsBlock(words, (v) => { choices.words = v; }) : null,
        people && people.length ? sel('organisation', t('review.points.organisation', { n: i18n.formatNumber(people.length), names: people.slice(0, 5).map((x) => x.name || x.initials).join(', ') }), ['keep', 'hash', 'drop'], 'organisation') : null,
        h('p', { class: 'dm-help dm-small', text: t('review.points.note') }));
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const numbered = shareScan.numberedNames(info.organisation || []);
      const out = /** @type {any} */ (await shareScan.cleanPoints(list, { who: found.who ? choices.who : 'keep', texts: found.texts ? choices.texts : 'keep', pictures: found.pictures ? choices.pictures : 'keep', words: choices.words }, numbered));
      if (people) out.organisation = await shareScan.cleanOrganisation(info.organisation, choices.organisation, numbered);
      return out;
    }

    /**
     * What the issues panel writes to a CDE server (ui/bearbeta/model-issues: a new issue, a comment, a viewpoint, a new status): the
     * typed texts with personal data are masked (the default) or kept, and the snapshot of the view, which is not read, goes along or
     * is left out. Nothing is shown when no text holds personal data and no picture goes, as for a new status, whose words come from
     * the project's own list. `names` are people whom the texts name because the app wrote them there (who approved a finding, P-908):
     * a plain name is not recognised as personal data, so they are given, and are taken out unless the person keeps them. Resolves with the texts to send and whether the snapshot goes, or null when the person cancels.
     * @param {any} ctx @param {{texts?: Record<string, string>, snapshot?: boolean, server?: string, project?: string, names?: string[], people?: string[], file?: string, author?: string}} info `people`: those the issues' own fields name (who made, changed, answers for and commented them), numbered unless the person keeps them (`personOf` of the result gives each one's word); `file`: they go into a file to the person, not to a server; `author`: the name a BCF file is to have as its author (data/bcf-xml authorOf), taken out unless the person keeps it; the app's own name needs no question
     * @returns {Promise<{texts: Record<string, string>, snapshot: boolean, photo: boolean, author: string, personOf: (x: any) => any}|null>} author: '' when it is taken out
     */
    async function issue(ctx, info) {
      const texts = Object.assign({}, info.texts || {});
      const hits = await shareScan.personalTexts(texts);
      const named = Array.from(new Set(info.names || [])).filter((x) => x && Object.values(texts).some((text) => shareScan.withoutNames(String(text), [x], '') !== String(text)));
      const author = String(info.author || '').trim(); const signed = signs(author);
      const people = Array.from(new Set((info.people || []).map((x) => String(x || '').trim()).filter(signs)));
      if (!hits.length && !named.length && !signed && !people.length && !info.snapshot && !info.photo) return { texts, snapshot: false, photo: false, author, personOf: (/** @type {any} */ x) => x };
      const choices = { texts: 'mask', snapshot: 'keep', photo: 'keep', names: 'unnamed', author: 'unnamed', people: 'hash' };
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const body = h('div', { class: 'dm-stack', 'data-review-issue': '' },
        h('p', { text: info.file ? t('review.issue.help.file', { file: String(info.file), project: String(info.project || '') }) : t('review.issue.help', { server: String(info.server || ''), project: String(info.project || '') }) }),
        hits.length ? picker(t(info.file ? 'review.issue.texts.file' : 'review.issue.texts', { n: i18n.formatNumber(hits.length) }), ['mask', 'keep'], choices.texts, (v) => { choices.texts = v; }, { 'data-review-issue-texts': '' }) : null,
        named.length ? picker(t('review.issue.names', { names: named.slice(0, 5).join(', ') + (named.length > 5 ? ' …' : '') }), ['unnamed', 'keep'], choices.names, (v) => { choices.names = v; }, { 'data-review-issue-names': '' }) : null,
        people.length ? picker(t('review.issue.people', { names: people.slice(0, 5).join(', ') + (people.length > 5 ? ' …' : '') }), ['hash', 'keep'], choices.people, (v) => { choices.people = v; }, { 'data-review-issue-people': String(people.length) }) : null,
        signed ? picker(t('review.issue.author', { name: author }), ['unnamed', 'keep'], choices.author, (v) => { choices.author = v; }, { 'data-review-issue-author': '' }) : null,
        info.snapshot ? picker(t('review.issue.snapshot'), ['keep', 'remove'], choices.snapshot, (v) => { choices.snapshot = v; }, { 'data-review-issue-snapshot': '' }) : null,
        // A photo from the site always leaves without its metadata (where, when and with what it was taken; data/exif.strip).
        info.photo ? picker(t('review.issue.photo'), ['keep', 'remove'], choices.photo, (v) => { choices.photo = v; }, { 'data-review-issue-photo': '' }) : null,
        info.photo ? h('p', { class: 'dm-help dm-small', text: t('review.issue.photo.exif') }) : null,
        info.snapshot || info.photo ? h('p', { class: 'dm-help dm-small', text: t('review.points.pictures.unread') }) : null);
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      // The people the issues name in their fields get the same number in the texts.
      const numbered = shareScan.numberedNames(); const numbers = new Map(choices.people === 'hash' ? people.map((x) => [x, numbered(x)]) : []);
      for (const [name, number] of Array.from(numbers).sort((a, b) => b[0].length - a[0].length)) for (const k of Object.keys(texts)) texts[k] = shareScan.withoutNames(String(texts[k] || ''), [name], number);
      if (choices.names === 'unnamed') for (const k of Object.keys(texts)) texts[k] = shareScan.withoutNames(String(texts[k]), named, t('review.issue.someone'));
      if (choices.texts === 'mask') for (const k of hits) texts[k] = await shareScan.maskText(texts[k]);
      return { texts, snapshot: !!info.snapshot && choices.snapshot === 'keep', photo: !!info.photo && choices.photo === 'keep', author: signed && choices.author === 'unnamed' ? '' : author, personOf: (/** @type {any} */ x) => numbers.get(String(x || '').trim()) || x };
    }

    /**
     * The author of a BCF file whose words need no review of their own, as the person lets it leave (P-1879).
     * @param {any} ctx @param {string} name data/bcf-xml authorOf's @param {string} project what the file is about @returns {Promise<string|null>} '' for the app's name, null when the person cancels
     */
    async function author(ctx, name, project) { const ok = await issue(ctx, { author: name, file: t('defects.send.filename'), project }); return ok ? ok.author : null; }

    /**
     * The only way a BCF file leaves the app for the person's computer: whose name it gets as its author is found here (the identity on
     * the model's server when signed in there, else the name given with comments), the review asks about it and about the rest that names
     * people, and the file is made and saved with what the person let through. A place that wants a BCF file says what goes in it and
     * gets no name of its own to forget (tests/personal-ways.test.js looks for others).
     * - `issues`: the app's own issues (`issues` above), with `names` of people their texts name;
     * - `items`: BCF items as they came from a server (data/bcf-xml write), whose texts and people are reviewed, and with `pictures` whether their pictures go along;
     * - neither: only the author is asked about.
     * @param {any} ctx
     * @param {{project: string, file: string|((made: any) => string), who?: string|null, cde?: any, issues?: any[], names?: string[], items?: any[], pictures?: boolean,
     *   build: (author: string, given: any) => Promise<Blob|{blob: Blob}>}} o file: the name without its ending; who: the identity on a server when the place knows it; cde: else the model's `source.cde`; build: gets the author ('' for the app's name) and the issues or items as they may leave
     * @returns {Promise<{blob: Blob, name: string, made: any, given: any}|null>} null when the person cancels
     */
    async function saveBcf(ctx, o) {
      const bcfXml = await D.ensure(['issues'], () => D.require('data/bcf-xml'));
      let who = o.who || null;
      if (!who && o.cde && o.cde.connectorId) {
        const connector = await D.require('api/connectors').get(o.cde.connectorId).catch(() => null);
        const opencde = connector ? await D.ensure(['cde'], () => D.require('api/families/opencde')) : null;
        if (opencde && opencde.isOpenCde(connector)) who = await opencde.identity(connector);
      }
      const info = { file: t('defects.send.filename'), project: o.project, author: bcfXml.authorOf(who, await D.require('data/comments').author()) };
      let given = null; let by = null;
      if (o.issues) { given = await issues(ctx, o.issues, Object.assign({ names: o.names || [] }, info)); by = given && given.author; }
      else if (o.items) { const ok = await topicItems(ctx, o.items, info, !!o.pictures); given = ok && ok.items; by = ok && ok.author; }
      else by = await author(ctx, info.author, o.project);
      if (by === null || by === undefined) return null;
      const made = await o.build(by, given);
      const blob = made instanceof Blob ? made : made.blob;
      const files = (ctx && ctx.services && ctx.services.files) || D.require('platform/files');
      const name = files.safeName(typeof o.file === 'function' ? o.file(made) : o.file, 'bcfzip');
      files.download(blob, name);
      return { blob, name, made, given };
    }
    /** The fields of a topic and of a comment that hold who made, changed and has it. */
    const PEOPLE_OF = { topic: ['creation_author', 'modified_author', 'assigned_to'], comment: ['author', 'modified_author'] };
    /** BCF items through `issue`: copies whose people are numbered (Person 1 …) and whose texts are masked, as the person chooses. @param {any} ctx @param {any[]} items @param {any} info @param {boolean} pictures @returns {Promise<{items: any[], author: string}|null>} */
    async function topicItems(ctx, items, info, pictures) {
      const texts = {}; const people = [];
      items.forEach((x, i) => {
        for (const k of ['title', 'description']) if (x.topic[k]) texts[`${i}.${k}`] = String(x.topic[k]);
        (x.comments || []).forEach((c, j) => { if (c.comment) texts[`${i}.${j}.comment`] = String(c.comment); for (const k of PEOPLE_OF.comment) people.push(c[k]); });
        for (const k of PEOPLE_OF.topic) people.push(x.topic[k]);
      });
      const ok = await issue(ctx, Object.assign({}, info, { texts, people, snapshot: pictures && items.some((x) => (x.viewpoints || []).some((v) => v.snapshot)) }));
      if (!ok) return null;
      const who = (part, keys) => { for (const k of keys) if (part[k]) part[k] = ok.personOf(part[k]); return part; };
      return { author: ok.author, items: items.map((x, i) => {
        const topic = who(Object.assign({}, x.topic), PEOPLE_OF.topic);
        for (const k of ['title', 'description']) if (x.topic[k]) topic[k] = ok.texts[`${i}.${k}`];
        return Object.assign({}, x, { topic, comments: (x.comments || []).map((c, j) => Object.assign(who(Object.assign({}, c), PEOPLE_OF.comment), c.comment ? { comment: ok.texts[`${i}.${j}.comment`] } : {})),
          viewpoints: (x.viewpoints || []).map((v) => (ok.snapshot || !pictures ? v : Object.assign({}, v, { snapshot: null }))) });
      }) };
    }

    /**
     * What the person has made on its way into a library file (P-1897): personal data in the texts of each entry, and the name the app
     * would write as their author. Nothing is shown when there is neither. @param {any} ctx
     * @param {Array<{kind: string, name: string, description?: string, content: any}>} items @param {{author?: string, name: string}} info
     * @returns {Promise<{items: any[], author: string}|null>} the entries as they leave; null when the person cancels
     */
    async function entries(ctx, items, info) {
      const found = [];
      for (const item of items) { const count = await shareScan.personalCount(JSON.stringify(item)); if (count) found.push({ item, count, choice: 'mask' }); }
      const name = String(info.author || '').trim(); const signed = signs(name);
      if (!found.length && !signed) return { items, author: name };
      let sender = 'unnamed';
      const body = h('div', { class: 'dm-stack', 'data-review-entries': String(found.length) },
        h('p', { text: t('review.entries.help', { name: info.name }) }),
        found.map((x) => picker(i18n.has('review.extra.' + x.item.kind) ? t('review.extra.' + x.item.kind, { name: x.item.name, n: x.count }) : t('review.extra.other', { name: x.item.name, n: x.count }),
          x.item.kind === 'notebook' ? ['mask', 'strip', 'omit', 'keep'] : ['mask', 'omit', 'keep'], x.choice, (v) => { x.choice = v; }, { 'data-review-entry': x.item.name })),
        signed ? picker(t('review.sender', { name }), ['unnamed', 'keep'], sender, (v) => { sender = v; }, { 'data-review-sender': '' }) : null,
        h('p', { class: 'dm-help dm-small', text: t('review.note') }));
      const ok = await ctx.ui.dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const out = [];
      for (const item of items) {
        const x = found.find((f) => f.item === item);
        if (!x || x.choice === 'keep') { out.push(item); continue; }
        if (x.choice === 'omit') continue;
        const words = JSON.parse(await shareScan.cleanJson(JSON.stringify({ name: item.name, description: item.description || '' }), 'mask'));
        out.push(Object.assign({}, item, words, { content: JSON.parse(await shareScan.cleanJson(JSON.stringify(item.content), x.choice)) }));
      }
      return { items: out, author: signed && sender === 'unnamed' ? '' : name };
    }

    /**
     * A document made for a handover (Modellbeskrivning, Kravdokument; `doc.context`) before it leaves, wherever it is made from
     * (P-1142): contact data in its texts, the template's own too, is masked (the default) or kept, the people it names are taken out (the
     * default) or kept, and so are the names that can be a company's as well, the
     * other parties, a role or an organisation, are kept (the default) or taken out, and the person writes the names that stand in
     * running texts, since those are not recognised. It is always shown, for the same reason. Another document needs none.
     * @param {any} ctx @param {any} doc the template @param {string} id the dataset @param {any} [options] docgen/generate's
     * @returns {Promise<any|null>} the options with `reviewed` for docgen/generate, or null when the person cancels
     */
    async function handover(ctx, doc, id, options = {}) {
      if (!doc.context) return options;
      await D.ensure(['docgen']);
      // The pictures of a large model take a while the first time; then they are kept for the document.
      const found = await D.require('ui/overlays').dialog.waiting({ title: t('review.title'), label: t('review.document.reading', { name: String(doc.name || '') }) }, async (signal, onProgress) => {
        const got = await D.require('data/handover-texts').scan(doc.context, id, Object.assign({}, options, { signal, onProgress }), doc.body); if (signal.aborted) throw new Error('stopped'); return got;
      });
      if (!found) return null;
      const choices = { texts: 'mask', people: 'unnamed', unsure: 'unnamed', parties: 'keep' };
      const some = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? ' …' : '');
      const more = /** @type {any} */ (h('dm-input', { label: t('review.document.more'), help: t('review.document.more.help'), 'data-review-document-more': '' }));
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const body = h('div', { class: 'dm-stack', 'data-review-document': '' },
        h('p', { text: t('review.document.help', { name: String(doc.name || '') }) }),
        found.texts ? picker(t('review.document.texts', { n: i18n.formatNumber(found.texts) }), ['mask', 'keep'], choices.texts, (v) => { choices.texts = v; }, { 'data-review-document-texts': '' }) : null,
        found.people.length ? picker(t('review.document.people', { names: some(found.people) }), ['unnamed', 'keep'], choices.people, (v) => { choices.people = v; }, { 'data-review-document-people': '' }) : null,
        found.unsure.length ? picker(t('review.document.unsure', { names: some(found.unsure) }), ['unnamed', 'keep'], choices.unsure, (v) => { choices.unsure = v; }, { 'data-review-document-unsure': '' }) : null,
        found.parties.length ? picker(t('review.document.parties', { names: some(found.parties) }), ['keep', 'unnamed'], choices.parties, (v) => { choices.parties = v; }, { 'data-review-document-parties': '' }) : null,
        more);
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const own = String(more.value || '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
      return Object.assign({}, options, { reviewed: { texts: choices.texts, names: own.concat(choices.people === 'unnamed' ? found.people : [], choices.unsure === 'unnamed' ? found.unsure : [], choices.parties === 'unnamed' ? found.parties : []) } });
    }

    /**
     * Issues made by the app (a model's defects, its clashes) through `issue`, each with its title and description.
     * @param {any} ctx @param {any[]} list @param {{server?: string, project?: string, names?: string[], file?: string, author?: string}} info @returns {Promise<any|null>} the issues, with the file's `author` as the person lets it leave; null when the person cancels
     */
    async function issues(ctx, list, info) {
      const texts = {};
      list.forEach((x, i) => { texts['title' + i] = x.title; texts['description' + i] = x.description; });
      const ok = await issue(ctx, Object.assign({}, info, { texts }));
      return ok ? Object.assign(list.map((x, i) => Object.assign({}, x, { title: ok.texts['title' + i], description: ok.texts['description' + i] })), { author: ok.author }) : null;
    }

    /**
     * One's own changes of an IFC5 model on their way to its server (P-840): the versions whose values hold personal data are named, and
     * what the person wrote about a version with such data is taken away (the default) or goes along. A value cannot be masked there, since
     * the change is sent as it was made; it is undone in the model instead. Nothing is shown when nothing holds any.
     * @param {any} ctx @param {{changes: Array<{version: number, message: string, texts: string[]}>, server: string}} info
     * @returns {Promise<{silent: number[]}|null>} the versions whose words are to be taken away; null when the person cancels
     */
    async function ifcxChanges(ctx, info) {
      const values = []; const words = [];
      for (const c of info.changes) {
        if ((await shareScan.personalTexts(Object.fromEntries(c.texts.map((x, i) => [i, x])))).length) values.push(c.version);
        if (c.message && (await shareScan.personalTexts({ message: c.message })).length) words.push(c.version);
      }
      if (!values.length && !words.length) return { silent: [] };
      let choice = 'remove';
      const dialog = (ctx && ctx.ui && ctx.ui.dialog) || D.require('ui/overlays').dialog;
      const about = words.length ? picker(t('review.ifcx.words', { list: words.join(', ') }), ['remove', 'keep'], choice, (v) => { choice = v; }, { 'data-review-ifcx-words': words.join(' ') }) : null;
      // There is no copy here: the words go from the model's own history.
      if (about) { about.options = [{ value: 'remove', label: t('review.ifcx.remove') }, { value: 'keep', label: t('review.choice.keep') }]; about.value = choice; }
      const body = h('div', { class: 'dm-stack', 'data-review-ifcx': '' },
        values.length ? h('p', { 'data-review-ifcx-values': values.join(' '), text: t('review.ifcx.values', { list: values.join(', '), server: String(info.server || '') }) }) : null,
        about);
      const ok = await dialog.open({ title: t('review.title'), help: 'dela#granskning-före-delning', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('review.continue'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? { silent: choice === 'keep' ? [] : words } : null;
    }

    /** A short line for the log: what was changed in the copy. */
    function summary(transform) {
      let hash = 0; let drop = 0; let other = 0;
      for (const tr of Object.values(transform || {})) {
        hash += (tr.hash || []).length; drop += (tr.drop || []).length;
        other += (tr.mask || []).length + Object.keys(tr.side || {}).length + ['originals', 'pictures', 'positions', 'comments', 'clashes', 'authors', 'signers', 'attribution', 'attached', 'surfaces', 'logbookfiles', 'camera', 'filenames', 'filename', 'words'].filter((k) => tr[k]).length + (tr.builder === 'remove' ? 1 : 0);
        other += shareScan.IFC_PARTS.filter((k) => tr.ifc && (tr.ifc[k] === 'hash' || tr.ifc[k] === 'remove')).length;
      }
      if (!hash && !drop && !other) return '';
      return other ? `${t('review.applied', { hash, drop })} ${t('review.applied.more', { n: other })}` : t('review.applied', { hash, drop });
    }

    return { put, partLabel, marksWords, findings, scan, marked, review, warn, material, changeSet, steps, words, points, issue, issues, author, saveBcf, entries, handover, ifcxChanges, summary, PHONE_NAME: shareScan.PHONE_NAME };
  });
})();
