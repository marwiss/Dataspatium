// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Help inside the app (the handbook): the guides in presets/help/<lang>/, the licences and the security from docs/, embedded per language by
 * tools/wrap_local.py as presets/help/<lang>.js and shown in a dialog with a table of contents, search over
 * sections and links between the documents. No network and no browser tab; the language follows the app.
 * Dialogs opened with `help: 'doc#section'` get a ? button that opens that section. Sections are named by
 * their Swedish heading slug and found by heading position in the other languages. New documents and sections are
 * written in Swedish and English only (F49 a): a document missing in the active language is shown in English (then
 * Swedish), and so is a section asked for in a translation that lacks it (fewer headings than the Swedish document).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/help', ['ui/base', 'ui/basic', 'ui/overlays', 'docgen/markdown', 'ui/tree', 'ui/help/feedback'], (base, basic, overlays, markdown, tree, feedback) => {
    const { h, t, i18n, replace } = base;
    /** Documents in reading order (file names without .md; the name of a text is docs/<lang>/<name>.md wherever its file lies). */
    const DOCS = ['kom-igang', 'testa', 'ifc-klasser', 'fraga-modellen', 'ai-chatt', 'ofullstandigt-underlag', 'anvandarguide', 'lagen', 'kallor', 'format', 'soka', 'bearbeta', 'analysera', 'visualisera', 'grafer', 'dokument', 'floden', 'insamling', 'kartor', 'planer', 'cad-bim', 'modellera', 'kontrollera', 'mangder', 'ai', 'arenden', 'dela', 'server', 'faq', 'kommandon', 'modelloperationer', 'licenser', 'sakerhet'];
    /** Modes with a document of their own; the others open the chapter of docs/lagen.md that carries the mode's name. */
    const MODE_DOCS = { inhamta: 'kallor', soka: 'soka', rita: 'modellera', bearbeta: 'bearbeta', kontrollera: 'kontrollera', analysera: 'analysera', visualisera: 'visualisera', dela: 'dela' };
    /** What is seen and changed has a document by its kind (G767): in Bearbeta a building is looked at, in Rita it is changed. */
    const KIND_DOCS = /** @type {Record<string, string>} */ ({ model: 'cad-bim', plan: 'planer' });
    /** So many hits are shown at first, the best ones, and so long an excerpt of each at the most. */
    const BEST = 5; const EXCERPT = 200;
    const REPO = 'https://github.com/marwiss/Dataspatium/blob/main/';
    /** @type {Map<string, Promise<any>>} language code -> loaded handbook */
    const cache = new Map();
    /** The open panel, if any (one at a time). */
    let panel = null;

    /** Heading text to an anchor: lower case, letters and digits of any script kept, spaces to hyphens. */
    function slug(text) {
      return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
    }

    /** 'doc#section' -> {doc, section}. */
    function parseRef(ref) {
      const [doc, section] = String(ref || '').split('#');
      return { doc: doc || undefined, section: section || undefined };
    }

    /** A path relative to a document's folder, normalised to a repository path such as docs/images/x.png. */
    function resolvePath(lang, href) {
      const segs = ['docs', lang];
      for (const part of String(href).split('/')) {
        if (part === '..') segs.pop();
        else if (part && part !== '.') segs.push(part);
      }
      return segs.join('/');
    }

    /**
     * Where a link leads: another embedded document (opened in the panel) or a URL (opened in a new tab).
     * @param {string} lang @param {string} href
     * @returns {{doc?: string, section?: string, url?: string}}
     */
    function resolveLink(lang, href) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return { url: href };
      if (href.startsWith('#')) return { section: decodeURIComponent(href.slice(1)) };
      const [path, hash] = href.split('#');
      const section = hash ? decodeURIComponent(hash) : undefined;
      const full = resolvePath(lang, path);
      const m = full.match(/^docs\/([a-z]{2})\/([a-z0-9-]+)\.md$/);
      if (m && DOCS.includes(m[2]) && m[1] === lang) return { doc: m[2], section };
      return { url: REPO + full + (hash ? '#' + hash : '') };
    }

    /** Plain text of a block, for search: a paragraph, each item of a list and each row of a table by itself. @returns {string[]} */
    function blockTexts(b) {
      if (b.type === 'paragraph') return [markdown.plain(b.runs)];
      if (b.type === 'list') return b.items.map((it) => markdown.plain(it));
      if (b.type === 'table') return [b.columns, ...b.rows].map((row) => row.map((c) => markdown.plain(markdown.inline(String(c)))).join(' '));
      if (b.type === 'code') return [b.text];
      if (b.type === 'image') return b.alt ? [b.alt] : [];
      return [];
    }

    /**
     * The whole sentence of a section that has the most of the words, where one begins before inside another; one longer than an
     * excerpt ends (and, for the word's sake, begins) between two words.
     * @param {{text: string, texts?: string[]}} section @param {string[]} words @param {RegExp[]} begins the words at a beginning
     */
    function excerpt(section, words, begins) {
      const sentences = (section.texts || [section.text]).flatMap((x) => x.split(/(?<=[.!?][”"’')]?)\s+(?=[^\p{Ll}])/u)).filter(Boolean);
      let found = sentences[0] || ''; let most = 0;
      for (const x of sentences) { const low = x.toLowerCase(); const n = words.reduce((sum, w, i) => sum + (begins[i].test(low) ? 2 : low.includes(w) ? 1 : 0), 0); if (n > most) { found = x; most = n; } }
      if (found.length <= EXCERPT) return found;
      const low = found.toLowerCase(); const word = words.find((_w, i) => begins[i].test(low)) || words.find((w) => low.includes(w)) || '';
      const end = low.indexOf(word) + word.length;
      const from = end > EXCERPT ? found.indexOf(' ', end - EXCERPT) + 1 : 0;
      const cut = found.length - from > EXCERPT ? Math.max(found.lastIndexOf(' ', from + EXCERPT), end) : found.length;
      return (from ? '… ' : '') + found.slice(from, cut) + (cut < found.length ? ' …' : '');
    }

    /**
     * Markdown to blocks and sections. Fenced code, image lines and blockquote markers are handled here, the rest
     * by docgen/markdown. Every heading gets a slug (unique within the document); a section's text is the plain
     * text up to the next heading.
     * @param {string} text
     * @returns {{title: string, blocks: any[], sections: Array<{slug: string, title: string, level: number, text: string, texts: string[]}>}}
     */
    function compile(text) {
      const blocks = [];
      let pending = []; let fence = null;
      const flush = () => { if (pending.length) { blocks.push(...markdown.parse(pending.join('\n')).blocks); pending = []; } };
      for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
        if (fence) {
          if (/^\s*```/.test(raw)) { blocks.push({ type: 'code', lang: fence.lang, text: fence.lines.join('\n') }); fence = null; } else fence.lines.push(raw);
          continue;
        }
        const open = raw.match(/^\s*```\s*([\w-]*)\s*$/);
        if (open) { flush(); fence = { lang: open[1], lines: [] }; continue; }
        const image = raw.match(/^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/);
        if (image) { flush(); blocks.push({ type: 'image', alt: image[1], src: image[2] }); continue; }
        pending.push(raw.replace(/^>\s?/, ''));
      }
      if (fence) blocks.push({ type: 'code', lang: fence.lang, text: fence.lines.join('\n') });
      flush();
      const sections = []; const used = new Set(); let title = '';
      for (const b of blocks) {
        if (b.type === 'heading') {
          const name = markdown.plain(b.runs);
          const baseSlug = slug(name) || 'avsnitt';
          let s = baseSlug; let n = 2;
          while (used.has(s)) s = baseSlug + '-' + n++;
          used.add(s); b.slug = s;
          if (!title) title = name;
          sections.push({ slug: s, title: name, level: b.level, text: '', texts: [] });
        } else if (sections.length) {
          sections[sections.length - 1].texts.push(...blockTexts(b));
        }
      }
      for (const s of sections) s.text = s.texts.join(' ');
      return { title, blocks, sections };
    }

    /**
     * The language a document is shown in: the first of the language, English and Swedish (ui/i18n chain) that
     * tools/wrap_local.py embedded it in.
     * @param {string} code @param {string} id
     * @returns {string}
     */
    function docLanguage(code, id) {
      const codes = i18n.chain(code);
      return codes.find((c) => !!D.assets.info(`docs/${c}/${id}.md`)) || codes[0];
    }

    /**
     * The handbook in a language (default: the app's), loaded once per language. Each document carries the language
     * it is shown in (`lang`), which differs from the handbook's when the translation is missing.
     * @param {string} [lang]
     * @returns {Promise<{lang: string, docs: Array<{id: string, lang: string, title: string, blocks: any[], sections: any[]}>, byId: Map<string, any>}>}
     */
    function load(lang) {
      const code = lang || i18n.language();
      if (!cache.has(code)) {
        const p = (async () => {
          const docs = [];
          for (const id of DOCS) {
            const shown = docLanguage(code, id);
            const c = compile(await D.assets.loadText(`docs/${shown}/${id}.md`));
            docs.push({ id, lang: shown, title: c.title || id, blocks: c.blocks, sections: c.sections });
          }
          return { lang: code, docs, byId: new Map(docs.map((d) => [d.id, d])) };
        })();
        p.catch(() => cache.delete(code));
        cache.set(code, p);
      }
      return cache.get(code);
    }

    /** The handbook if it is already loaded in the app's language, otherwise null. */
    function loaded() { return cache.has(i18n.language()) ? cache.get(i18n.language()) : null; }

    /**
     * A section given by its Swedish slug, in the handbook's language: the same slug when it exists, otherwise the
     * heading at the same position as in the Swedish document, when the translation has as many headings (it shares
     * the structure; one with fewer lacks sections that were added later).
     * @returns {Promise<string|null>}
     */
    async function resolveSection(bundle, docId, section) {
      const doc = bundle.byId.get(docId);
      if (!doc || !section) return null;
      if (doc.sections.some((s) => s.slug === section)) return section;
      if (doc.lang === 'sv') return null;
      const sv = (await load('sv')).byId.get(docId);
      const i = sv ? sv.sections.findIndex((s) => s.slug === section) : -1;
      return i >= 0 && sv.sections.length === doc.sections.length ? doc.sections[i].slug : null;
    }

    /**
     * The document and heading to show for a section: the handbook's own when it has the section, else the English
     * document's, else the Swedish one's; without a section (or when none has it) the handbook's own document.
     * @returns {Promise<{doc: any, slug: string|null}>}
     */
    async function locate(bundle, docId, section) {
      const own = bundle.byId.get(docId);
      const slug = await resolveSection(bundle, docId, section);
      if (slug || !section) return { doc: own, slug };
      for (const code of i18n.chain(bundle.lang).slice(1)) {
        const other = await load(code);
        const doc = other.byId.get(docId);
        if (!doc || doc.lang !== code) continue;
        const found = await resolveSection(other, docId, section);
        if (found) return { doc, slug: found };
      }
      return { doc: own, slug: null };
    }

    /**
     * Sections containing every word of the query, those with the words whole first, each with the sentence that has the most of them. Those whose heading has the words come
     * first: the words as written, then every word, then as much of the words as the heading has (a word counts where one begins, so
     * that "en" in "ta bort en rad" lifts nothing by standing inside another).
     * @returns {Array<{doc: any, section: any, inTitle: boolean, snippet: string}>}
     */
    function search(bundle, query) {
      const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      const phrase = words.join(' ');
      const begins = words.map((w) => new RegExp('(^|[^\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u'));
      const wholes = begins.map((r) => new RegExp(r.source + '(?![\\p{L}\\p{N}])', 'u'));
      const hits = [];
      const letters = words.reduce((n, w) => n + w.length, 0);
      /** A section with every word whole goes before one where a word is only the beginning of another; then the words in the heading weigh before anything in the text, however much of it there is. */
      const rankOf = (title, body) => {
        const got = words.filter((_w, i) => begins[i].test(title)).reduce((n, w) => n + w.length, 0);
        return (wholes.every((r) => r.test(title) || r.test(body)) ? 8 : 0) + (title.includes(phrase) ? 4 : 0) + (got === letters ? 2 : got / letters) + (words.length > 1 && body.includes(phrase) ? 0.1 : 0);
      };
      for (const doc of bundle.docs) {
        for (const section of doc.sections) {
          const title = section.title.toLowerCase(); const body = section.text.toLowerCase();
          if (!words.every((w) => title.includes(w) || body.includes(w))) continue;
          hits.push({ doc, section, inTitle: words.some((w) => title.includes(w)), snippet: excerpt(section, words, begins), rank: rankOf(title, body) });
        }
      }
      return hits.sort((a, b) => b.rank - a.rank);
    }

    /**
     * Blocks to DOM. Links to other documents of the handbook open in the panel, everything else in a new tab.
     * @param {any} bundle @param {any} doc @param {(doc: string, section?: string) => void} onLink
     */
    function render(bundle, doc, onLink) {
      const lang = doc.lang || bundle.lang;
      const link = (r) => {
        const target = resolveLink(lang, r.link);
        if (target.url) return h('a', { href: target.url, target: '_blank', rel: 'noopener' }, r.text);
        const docId = target.doc || doc.id;
        return h('a', { href: '#', 'data-doc': docId, 'data-section': target.section || null, onclick: (e) => { e.preventDefault(); onLink(docId, target.section); } }, r.text);
      };
      const runs = (list) => list.map((r) => {
        let node = r.link ? link(r) : document.createTextNode(r.text);
        if (r.code) node = h('code', null, node);
        if (r.bold) node = h('strong', null, node);
        if (r.italic) node = h('em', null, node);
        return node;
      });
      const cells = (row, tag, numeric) => row.map((c, i) => h(tag, { class: numeric[i] ? 'dm-num' : null }, runs(markdown.inline(c))));
      return doc.blocks.map((b) => {
        switch (b.type) {
          case 'heading': return h('h' + Math.min(6, b.level + 1), { class: 'dm-help-heading', 'data-section': b.slug }, runs(b.runs));
          case 'paragraph': return h('p', null, runs(b.runs));
          case 'list': return h(b.ordered ? 'ol' : 'ul', null, b.items.map((it) => h('li', null, runs(it))));
          case 'table': return h('div', { class: 'dm-help-table' }, h('table', null, h('thead', null, h('tr', null, cells(b.columns, 'th', b.numeric))), h('tbody', null, b.rows.map((r) => h('tr', null, cells(r, 'td', b.numeric))))));
          case 'rule': return h('hr', null);
          case 'code': return h('pre', { class: 'dm-help-code' }, h('code', { text: b.text }));
          case 'image': return h('figure', { class: 'dm-help-figure' }, h('img', { src: (globalThis.DATASPATIUM_BASE || '') + resolvePath(lang, b.src).replace(/^docs\/images\//, 'presets/help/images/'), alt: b.alt, loading: 'lazy' }), b.alt ? h('figcaption', { text: b.alt }) : null);
          default: return null;
        }
      });
    }

    /**
     * Open the handbook (one panel at a time; a second call navigates the open one).
     * @param {{doc?: string, section?: string, query?: string, lang?: string}} [where]
     * @returns {Promise<{el: HTMLElement, state: any, show: Function, search: Function, close: Function}>}
     */
    async function open(where = {}) {
      // Asked for again while the handbook is read: the one dialog, shown at what was asked for last.
      if (opening) await opening.catch(() => null);
      if (panel) { await panel.show(where.doc, where.section, where.query); return panel; }
      if (opening) return open(where);
      opening = make(where);
      try { return await opening; } finally { opening = null; }
    }
    /** @type {Promise<any>|null} */
    let opening = null;
    /** @param {{doc?: string, section?: string, query?: string, lang?: string}} where */
    async function make(where) {
      const bundle = await load(where.lang);
      const state = { doc: null, section: null, lang: bundle.lang, query: '', hits: /** @type {any} */ ([]), all: false, before: null };
      const nav = h('nav', { class: 'dm-help-nav', 'aria-label': t('help.contents') });
      const content = h('div', { class: 'dm-help-content dm-prose', tabindex: '-1' });
      const searchInput = /** @type {any} */ (h('dm-input', { type: 'search', placeholder: t('help.search.placeholder'), 'aria-label': t('help.search'), inline: true }));
      /** On a phone the contents lie behind this row, which says where in the handbook one is (J1); wider, they stand beside the text and the row is away. */
      const whereText = h('span', { class: 'dm-truncate' });
      const whereBtn = h('button', { type: 'button', class: 'dm-help-where', 'aria-expanded': 'false', 'data-help-where': '', onclick: () => unfold(whereBtn.getAttribute('aria-expanded') !== 'true') }, D.require('ui/icons').icon('list', 16), whereText);
      /** The contents in place of the text, or the text again. @param {boolean} on */
      function unfold(on) {
        if (on === (whereBtn.getAttribute('aria-expanded') === 'true')) return;
        whereBtn.setAttribute('aria-expanded', String(on)); body.toggleAttribute('data-contents', on); if (!on) return;
        renderNav(); const at = /** @type {HTMLElement|null} */ (nav.querySelector('.dm-list-item[aria-current="true"]') || nav.querySelector('.dm-list-item')); if (at) at.focus();
      }
      /** The document, and the chapter at the top of what is seen. */
      function sayWhere() {
        const doc = state.doc && bundle.byId.get(state.doc); let chapter = '';
        if (doc) { const top = content.getBoundingClientRect().top + content.clientHeight / 4; for (const x of content.querySelectorAll('h3.dm-help-heading')) { if (x.getBoundingClientRect().top > top) break; chapter = x.textContent || ''; }
          // The end of a document cannot be scrolled to the top: there the chapter asked for is the one meant.
          const own = state.section && content.scrollTop + content.clientHeight >= content.scrollHeight - 2 ? content.querySelector(`h3[data-section="${CSS.escape(state.section)}"]`) : null; if (own) chapter = own.textContent || ''; }
        const said = doc ? [doc.title, chapter].filter(Boolean).join(' › ') : t('help.contents'); if (said === whereText.textContent) return;
        whereText.textContent = said; whereBtn.setAttribute('aria-label', doc ? t('help.contents') + ': ' + said : said);
      }
      let saying = 0; content.addEventListener('scroll', () => { if (!saying) saying = requestAnimationFrame(() => { saying = 0; sayWhere(); }); }, { passive: true });
      let timer = 0;
      /** What the command palette can do, collected at the first search: the few that match are offered above the hits. @type {any[]|null} */
      let actions = null; let collecting = false;
      const matching = (query) => {
        const palette = D.shell && D.shell.palette;
        if (!palette || !actions || !query.trim()) return [];
        return actions.map((c) => ({ c, s: palette.score(c, query) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.c);
      };
      const collectActions = async () => {
        const palette = D.shell && D.shell.palette;
        if (!palette || actions || collecting) return;
        collecting = true;
        try { actions = (await palette.collect()).filter((c) => !c.off && !/^(help|dataset):/.test(c.id)); } catch (err) { actions = []; console.error(err); }
        if (el.isConnected && state.query) drawActions();
      };
      searchInput.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => runSearch(searchInput.value), 150); });
      // The update check: only on this click, and with the consent for GitHub (platform/updates).
      const result = h('span', { class: 'dm-help dm-small', role: 'status', 'data-help-update': '' }); let asking = false;
      const checkUpdate = async () => {
        if (asking) return; asking = true; result.textContent = t('update.checking');
        try {
          const res = await D.require('platform/updates').check();
          result.textContent = res.newer ? t('update.available', { version: res.latest }) + ' ' : t('update.latest', { version: res.current });
          if (res.newer) result.appendChild(h('a', { href: res.url, target: '_blank', rel: 'noopener', text: t('update.download') }));
        } catch (err) { result.textContent = String((err && err.message) || err); }
        asking = false;
      };
      const version = /** @type {any} */ (h('dm-menu-button', { label: t('app.version', { version: D.version }), title: t('help.version.tip'), icon: 'chevron-down', size: 'sm', variant: 'ghost', 'data-help-version': '' }));
      version.items = () => [{ id: 'update', label: t('update.check'), icon: 'refresh-cw', hint: t('tip.update.check'), onSelect: checkUpdate },
        { id: 'docs', label: t('shell.help.docs.link'), icon: 'external-link', onSelect: () => { window.open(i18n.docsUrl(bundle.lang), '_blank', 'noopener'); } }];
      const body = h('div', { class: 'dm-help-body' }, whereBtn, nav, content);
      const el = h('div', { class: 'dm-help-panel' },
        searchInput, body,
        h('div', { class: 'dm-help-foot dm-row-wrap' },
          D.shell && D.shell.course ? basic.button({ label: t('course.title'), title: t('course.open.hint'), size: 'sm', variant: 'ghost', icon: 'graduation-cap', 'data-help-course': '', onClick: () => { panel.close(); D.shell.course.open(); } }) : null,
          basic.button({ label: t('feedback.title'), title: t('feedback.tip'), size: 'sm', variant: 'ghost', icon: 'external-link', 'data-help-feedback': '', onClick: () => feedback.open() }),
          version, result));

      function renderNav() {
        const nodes = bundle.docs.map((d) => {
          const chapters = d.sections.filter((s) => s.level === 2);
          return { id: d.id, label: d.title, icon: false, opens: true, children: chapters.length ? chapters.map((s) => ({ id: d.id + '#' + s.slug, label: s.title, icon: false, data: { doc: d.id, section: s.slug } })) : undefined, data: { doc: d.id } };
        });
        const own = state.doc + '#' + state.section;
        contents.update({ nodes, activeId: state.doc ? (nodes.some((n) => (n.children || []).some((c) => c.id === own)) ? own : state.doc) : null });
        const at = nav.querySelector('.dm-list-item[aria-current="true"]'); if (at) at.scrollIntoView({ block: 'nearest' });
      }
      /** The documents with their chapters: the one shown is unfolded, the others as the reader leaves them. */
      const unfolded = new Set();
      const contents = tree.create({ label: t('help.contents'), nodes: [], simple: true, wrap: true,
        expansion: { isOpen: (id) => unfolded.has(id), setOpen: (id, on) => { if (on) unfolded.add(id); else unfolded.delete(id); } },
        onActivate: (node) => { const behind = whereBtn.getAttribute('aria-expanded') === 'true'; show(node.data.doc, node.data.section).then(() => { if (behind) content.focus({ preventScroll: true }); }); return true; } });
      nav.appendChild(contents.el);
      /** Show a document, scrolled to a section (a Swedish slug or one of the document's own); a query searches instead. */
      async function show(docId, section, query, back, all) {
        clearTimeout(timer); // a search on its way does not take the place of what was chosen after it
        if (query) { searchInput.value = query; runSearch(query, all); return; }
        const doc = bundle.byId.get(docId) || bundle.byId.get(state.doc || state.before) || bundle.docs[0];
        const { doc: shown, slug: resolved } = await locate(bundle, doc.id, section);
        state.doc = doc.id; state.section = resolved; state.lang = shown.lang; state.query = ''; state.hits = []; const wasAll = state.all;
        unfolded.add(doc.id); unfold(false);
        searchInput.value = '';
        // From a hit there is a way back to the others.
        replace(content, back ? h('p', { class: 'dm-help-back' }, basic.button({ label: t('help.back', { query: back }), title: t('help.back.tip'), icon: 'chevron-left', size: 'sm', variant: 'ghost', 'data-help-back': '', onClick: () => show(null, undefined, back, undefined, wasAll) })) : null, render(bundle, shown, (d, s) => show(d, s)));
        renderNav();
        const target = resolved ? content.querySelector(`[data-section="${CSS.escape(resolved)}"]`) : null;
        if (target) target.scrollIntoView({ block: 'start' }); else content.scrollTop = 0;
        sayWhere();
      }
      /** The best hits for a query, or all of them. @param {string} query @param {boolean} [all] */
      function runSearch(query, all = false) {
        state.query = query; state.hits = search(bundle, query); state.all = all || state.hits.length <= BEST;
        // An emptied search goes back to the document that was read.
        if (state.doc) state.before = state.doc;
        if (!query.trim()) { show(state.before || bundle.docs[0].id); return; }
        state.doc = null; unfold(false); renderNav(); sayWhere();
        const row = (x) => h('li', null, h('button', { type: 'button', class: 'dm-help-hit', onclick: () => show(x.doc.id, x.section.slug, '', query).then(() => content.focus({ preventScroll: true })) }, h('strong', { text: x.doc.title + ' › ' + x.section.title }), h('span', { text: x.snippet })));
        const list = h('ul', { class: 'dm-help-hits' }, (state.all ? state.hits : state.hits.slice(0, BEST)).map(row));
        // The rest is put below those already read, and the focus on the first of them.
        const more = state.all ? null : basic.button({ label: t('help.hits.all', { n: state.hits.length }), title: t('help.hits.all.tip'), icon: 'chevron-down', size: 'sm', 'data-help-all': '', onClick: () => {
          state.all = true; const rest = state.hits.slice(BEST).map(row); list.append(...rest); more.remove(); rest[0].querySelector('button').focus({ preventScroll: true });
        } });
        replace(content,
          h('p', { class: 'dm-help', text: state.hits.length ? t('help.hits', { n: state.hits.length }) : t('help.nohits') }),
          h('div', { class: 'dm-help-actions', 'data-help-actions': '' }), list, more ? h('div', null, more) : null);
        content.scrollTop = 0; drawActions();
        collectActions();
      }
      function drawActions() {
        const box = content.querySelector('[data-help-actions]'); if (!box) return;
        const list = matching(state.query);
        replace(box, list.length ? [h('span', { class: 'dm-help', text: t('help.actions') }), h('div', { class: 'dm-row-wrap' }, list.map((c) => basic.button({ label: c.label, title: t('help.actions.tip'), icon: c.icon || 'chevron-right', size: 'sm', 'data-help-action': c.id, onClick: () => { panel.close(); D.shell.palette.run(c); } })))] : null);
      }
      panel = { el, state, show, search: runSearch, checkUpdate, close: () => { const dlg = el.closest('dialog'); if (dlg) dlg.close(); } };
      overlays.dialog.open({ title: t('help.title'), size: 'lg', body: el, actions: [] })
        .then(() => { panel = null; });
      await show(where.doc || bundle.docs[0].id, where.section, where.query);
      return panel;
    }

    /** The chapter for a mode: in Rita and Bearbeta that of the kind of dataset chosen, else the mode's own document, or the chapter of docs/lagen.md with the mode's (Swedish) name. */
    async function openForMode(mode, kind = '') {
      if (mode === 'bearbeta' && KIND_DOCS[kind] || mode === 'rita' && kind === 'plan') return open({ doc: KIND_DOCS[kind] });
      if (MODE_DOCS[mode]) return open({ doc: MODE_DOCS[mode] });
      // Only the active language's dictionary is loaded at the start; the Swedish mode name comes on demand.
      await i18n.loadLanguage('sv');
      return open({ doc: 'lagen', section: slug(i18n.tIn('sv', 'mode.' + mode)) });
    }

    /** Palette commands: one per document of the handbook. */
    async function commands() {
      const bundle = await load();
      return bundle.docs.map((d) => ({ id: 'help:' + d.id, label: t('help.palette', { title: d.title }), group: t('help.title'), icon: 'circle-help', keywords: [t('shell.help')], place: 100, run: () => open({ doc: d.id }) }))
        .concat([{ id: 'help:feedback', label: t('feedback.title'), group: t('help.title'), icon: 'external-link', keywords: t('feedback.words').split(' '), run: () => feedback.open() }]);
    }

    return { DOCS, slug, parseRef, compile, docLanguage, load, loaded, resolveSection, locate, search, open, openForMode, commands, current: () => panel };
  });
})();
