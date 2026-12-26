// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * STEP-kod: the model's file as its records, read-only, in the model view's centre beside 3D and 2D (B-183, F611 a, UL-130). The
 * records come from data/step-text's worker, one statement per line, and go into a dm-code (CodeMirror 5) a chunk at a time, each in
 * a slice of its own, so that the course house's 172 000 lines open without holding the page; CodeMirror draws only the lines in
 * view. A `#123` is a link: a click (or Enter on it) goes to that record, and Tillbaka (Alt+Vänsterpil) goes back. A click on a
 * record line chooses its element in the model view when it is one (an element with a row in the table), and the elements chosen
 * in 3D, 2D, Tabell or Struktur are scrolled to and marked. Lines carry the change colours (`--dm-change-*`): chosen, added,
 * removed, changed and in conflict. The tools in the view bar: Tillbaka, a search in the text with the previous and next hit,
 * and *Bara markeringen med grannar*, which shows only the chosen records and the records they refer to and that refer to them.
 * *Ändra attribut* (B-184, F612 a; with `add`): a click on an attribute of a record, or F2 at the cursor, opens a box under the line
 * (ui/bearbeta/step-edit) that takes only a value the schema allows, and puts the change into Ändringar as a step of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/step-view', ['ui/base', 'data/step-text', 'ui/code-editor', 'data/step-attr', 'ui/bearbeta/step-edit', 'data/dangling'], (base, stepText, codeEditor, stepAttr, stepEdit, dangling) => {
    const { h, t, i18n } = base;
    /** The change kinds a line can be coloured in, besides the chosen. */
    const KINDS = ['added', 'removed', 'changed', 'conflict'];
    /** The first chunk's lines; later chunks grow or shrink to take about SLICE_MS each. */
    const FIRST_CHUNK = 2000;
    const SLICE_MS = 25;
    const REF = /#(\d+)/g;

    /** The records' colours in the editor: the record's own id, a reference, strings, enumerations, numbers and class names. */
    function defineMode(CodeMirror) {
      if (CodeMirror.modes['ifc-step']) return;
      CodeMirror.defineMode('ifc-step', () => ({
        startState: () => ({ head: true }),
        token(stream, state) {
          if (stream.sol()) state.head = true;
          if (stream.eatSpace()) return null;
          if (stream.match(/^#\d+/)) { const own = state.head; state.head = false; return own ? 'def' : 'link'; }
          state.head = false;
          if (stream.peek() === "'") {
            stream.next();
            while (!stream.eol()) { const ch = stream.next(); if (ch === "'") { if (stream.peek() === "'") { stream.next(); continue; } break; } }
            return 'string';
          }
          if (stream.match(/^\/\*.*?(\*\/|$)/)) return 'comment';
          if (stream.match(/^\.[A-Z_0-9]+\./i)) return 'atom';
          if (stream.match(/^[-+]?(\d+\.?\d*|\.\d+)(E[-+]?\d+)?/i)) return 'number';
          if (stream.match(/^[A-Z_][A-Z0-9_-]*/i)) return 'keyword';
          stream.next();
          return null;
        },
      }));
    }

    /**
     * The view for one model view. `choose(id)` chooses an element in the model view; `isElement(id)` says whether a record is
     * one (it has a row in the table). `add(name, args)` puts a step into Ändringar (the model view's tools'); without it nothing is
     * changed here. `canEdit(id)` gives why a record cannot be changed (one the preview adds), or null; `onAdded` hears each step.
     * @param {any} ctx shell context
     * @param {{choose: (id: number) => any, isElement: (id: number) => Promise<boolean>|boolean, add?: (name: string, args: any) => any,
     *   canEdit?: (id: number) => string|null, onAdded?: (out: any, id: number) => void}} options
     */
    function create(ctx, options) {
      const { ui } = ctx;
      const st = {
        key: /** @type {any} */ (null), reader: /** @type {any} */ (null), count: 0, loaded: 0, done: false, error: '',
        /** The records chosen here: the model's marked elements, or the record a click or a jump went to. */
        focus: /** @type {number[]} */ ([]),
        colors: /** @type {Array<{kind: string, ids: number[]}>} */ ([]),
        near: false, nearIds: /** @type {Int32Array|null} */ (null), nearMap: /** @type {Map<number, number>|null} */ (null),
        back: /** @type {Array<{id: number, line: number}>} */ ([]),
        query: '', hits: /** @type {ArrayLike<number>|null} */ (null), total: 0, hit: -1,
        /** The longest slice the loading took on this thread, in ms (tests). */ maxSlice: 0,
        /** A record to scroll to once it is loaded or the view shows. */ pending: /** @type {number|null} */ (null),
        /** Ändra attribut: whether a click opens the box, and the box open ({id, attr, box}). */
        editing: false, edit: /** @type {any} */ (null),
        /** The references a server refused the file for, and the one shown. */ broken: /** @type {{list: any[], index: number, wait: boolean}|null} */ (null),
      };
      let editSeq = 0;
      /** IFClite's tables for the box, made at the first box and kept until the view goes. @type {any} */ let attrSession = null;
      let seq = 0; let nearSeq = 0; let searchSeq = 0; let searchTimer = 0;
      /** @type {any} */ let fullDoc = null;
      /** The line classes painted per document, to take away before painting again. @type {Map<any, Array<[any, string]>>} */
      const painted = new Map();
      /** @type {any} */ let hitMark = null;

      const codeEl = /** @type {any} */ (h('dm-code', { language: 'ifc-step', readonly: '', wrap: 'off', label: t('step.code.label'), class: 'dm-step-code', 'data-step-code': '' }));
      const noteEl = h('p', { class: 'dm-help dm-small dm-step-note', 'data-step-note': '', 'aria-live': 'polite', hidden: true });
      const brokenEl = h('div', { class: 'dm-row-wrap dm-step-broken', 'data-step-broken': '', role: 'group', 'aria-label': t('dangling.strip'), hidden: true });
      const el = h('div', { class: 'dm-model-host dm-step-host', 'data-step-view': '', role: 'region', 'aria-label': t('step.view') }, brokenEl, noteEl, codeEl);
      // The editor's own change events stay in the view: nothing outside listens to a text that only the view changes.
      el.addEventListener('dm-change', (e) => e.stopPropagation());
      // The mode is defined before the editor is built (both wait for the same library).
      const cmReady = codeEditor.loadCore().then((CodeMirror) => {
        defineMode(CodeMirror);
        return new Promise((resolve) => {
          const done = () => {
            const cm = codeEl.cm;
            if (cm.getOption('mode') !== 'ifc-step') cm.setOption('mode', 'ifc-step');
            cm.setOption('workTime', 20);
            cm.addKeyMap({ 'Alt-Left': () => { back(); }, Enter: () => { enterAt(); }, F2: () => { editAtCursor(); }, 'Ctrl-F': focusSearch, 'Cmd-F': focusSearch, F3: () => { step(1); }, 'Shift-F3': () => { step(-1); } });
            cm.on('mousedown', onMouseDown);
            resolve(cm);
          };
          if (codeEl.cm) done(); else codeEl.addEventListener('dm-ready', done, { once: true });
        });
      });

      // ---- the tools in the view bar ---------------------------------------------------------------------------------------------
      const backBtn = ui.button({ label: t('step.back'), icon: 'chevron-left', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('step.back.tip'), 'data-step-back': '', 'data-bar-overflow': '', disabled: '', onClick: () => back() });
      const search = /** @type {any} */ (h('dm-input', { 'aria-label': t('step.search'), placeholder: t('step.search'), class: 'dm-step-search', 'data-step-search': '', 'data-bar-slim': '' }));
      search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => runSearch(String(search.value || '')), 250); });
      search.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); const q = String(search.value || ''); if (q !== st.query) runSearch(q).then(() => step(e.shiftKey ? -1 : 1)); else step(e.shiftKey ? -1 : 1); }
        else if (e.key === 'Escape') { e.preventDefault(); cmReady.then((cm) => cm.focus()); }
      });
      const prevBtn = ui.button({ label: t('step.search.prev'), icon: 'chevron-up', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('step.search.prev.tip'), 'data-step-prev': '', 'data-bar-overflow': '', onClick: () => step(-1) });
      const nextBtn = ui.button({ label: t('step.search.next'), icon: 'chevron-down', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('step.search.next.tip'), 'data-step-next': '', 'data-bar-overflow': '', onClick: () => step(1) });
      const countEl = h('span', { class: 'dm-small dm-muted dm-step-count', 'data-step-count': '', 'aria-live': 'polite' });
      const nearBtn = ui.button({ label: t('step.near'), icon: 'network', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: 'false', title: t('step.near.tip'), 'data-step-near': '', 'data-bar-overflow': '', onClick: () => setNear(!st.near) });
      const editBtn = options.add ? ui.button({ label: t('step.edit'), icon: 'pencil', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: 'false', title: t('step.edit.tip'), 'data-step-edit-toggle': '', 'data-bar-overflow': '', onClick: () => setEditing(!st.editing) }) : null;
      const tools = h('div', { class: 'dm-step-tools', role: 'group', 'aria-label': t('step.tools'), 'data-step-tools': '' }, backBtn, search, prevBtn, nextBtn, countEl, nearBtn, editBtn);

      function note(text) { noteEl.textContent = text || ''; noteEl.hidden = !text; }
      function syncBack() { backBtn.toggleAttribute('disabled', !st.back.length); }
      const visible = () => el.isConnected && !el.hidden && el.offsetParent !== null;

      // ---- loading ---------------------------------------------------------------------------------------------------------------
      /**
       * Shows a file: `key` names it (the dataset's version, or the preview's candidate), and `bytes` gives it the first time. The
       * same key keeps what is loaded. @param {any} key @param {() => Promise<Uint8Array|null>} bytes
       */
      async function show(key, bytes) {
        if (st.key === key && (st.reader || st.error)) { refresh(); return; }
        const my = ++seq;
        closeEditor();
        if (st.reader) { st.reader.close(); st.reader = null; }
        Object.assign(st, { key, count: 0, loaded: 0, done: false, error: '', hits: null, total: 0, hit: -1, maxSlice: 0 });
        countEl.textContent = '';
        const cm = await cmReady;
        if (my !== seq) return;
        const CodeMirror = /** @type {any} */ (globalThis).CodeMirror;
        fullDoc = new CodeMirror.Doc('', 'ifc-step');
        painted.clear();
        st.nearIds = null; st.nearMap = null;
        cm.swapDoc(st.near ? new CodeMirror.Doc('', 'ifc-step') : fullDoc);
        note(t('step.loading'));
        let reader = null;
        try {
          const file = await bytes();
          if (my !== seq) return;
          if (!file) { st.error = t('model.err.nofile'); note(st.error); return; }
          reader = await stepText.open(file);
        } catch (err) {
          if (my !== seq) return;
          st.error = String((err && err.message) || err); note(st.error); return;
        }
        if (my !== seq) { reader.close(); return; }
        st.reader = reader; st.count = reader.count;
        if (st.near) refreshNear();
        let size = FIRST_CHUNK; let first = true;
        for (;;) {
          let text;
          try { text = await reader.next(size); } catch (err) { if (my === seq) { st.error = String((err && err.message) || err); note(st.error); } return; }
          if (my !== seq) return;
          if (text === null) break;
          const t0 = performance.now();
          const last = fullDoc.lastLine();
          fullDoc.replaceRange(first ? text : '\n' + text, { line: last, ch: fullDoc.getLine(last).length });
          first = false;
          const took = performance.now() - t0;
          st.maxSlice = Math.max(st.maxSlice, took);
          // The next chunk is sized to take about SLICE_MS here.
          size = Math.max(1000, Math.min(40000, Math.round(size * (took > 0 ? SLICE_MS / took : 2))));
          st.loaded = fullDoc.lineCount();
          note(t('step.loading.n', { n: i18n.formatNumber(st.loaded), total: i18n.formatNumber(st.count) }));
          if (st.pending !== null && !st.near && st.reader.lineOf(st.pending) >= 0 && st.reader.lineOf(st.pending) < st.loaded && visible()) scrollToPending(cm);
          await new Promise((r) => setTimeout(r, 0));
          if (my !== seq) return;
        }
        fullDoc.clearHistory();
        st.loaded = fullDoc.lineCount();
        st.done = true;
        note('');
        paint(cm);
        if (st.query) runSearch(st.query);
        if (visible()) scrollToPending(cm);
        if (st.broken && st.broken.wait) void toBroken(st.broken.index); else renderBroken();
        el.dispatchEvent(new CustomEvent('dm-step-loaded', { bubbles: false }));
      }

      // ---- lines and records -----------------------------------------------------------------------------------------------------
      /** The record on a line of the document shown (0 for none). @param {number} line */
      function idAt(line) {
        if (st.nearIds) return line >= 0 && line < st.nearIds.length ? st.nearIds[line] : 0;
        return st.reader && line >= 0 && line < st.loaded ? st.reader.ids[line] : 0;
      }
      /** The line of a record in the document shown, or -1. @param {number} id */
      function lineOf(id) {
        if (st.nearMap) { const l = st.nearMap.get(Number(id)); return l === undefined ? -1 : l; }
        const l = st.reader ? st.reader.lineOf(id) : -1;
        return l >= 0 && l < st.loaded ? l : -1;
      }
      /** The colours of the chosen records and the changes on the document shown. @param {any} cm */
      function paint(cm) {
        const doc = cm.getDoc();
        cm.operation(() => {
          for (const [hd, cls] of painted.get(doc) || []) doc.removeLineClass(hd, 'background', cls);
          const list = [];
          const add = (id, cls) => { const l = lineOf(id); if (l >= 0 && l < doc.lineCount()) list.push([doc.addLineClass(l, 'background', cls), cls]); };
          for (const g of st.colors) for (const id of g.ids) add(id, 'dm-step-' + g.kind);
          for (const id of st.focus) add(id, 'dm-step-chosen');
          painted.set(doc, list);
        });
      }
      /** Puts the cursor on a line and the line in the middle of the view. @param {any} cm @param {number} line */
      function goLine(cm, line) {
        cm.setCursor({ line, ch: 0 }, null, { scroll: false });
        const height = cm.getScrollInfo().clientHeight;
        cm.scrollIntoView({ line, ch: 0 }, Math.max(0, Math.round(height / 2) - cm.defaultTextHeight()));
      }
      function scrollToPending(cm) {
        if (st.pending === null) return;
        const l = lineOf(st.pending);
        if (l < 0) return;
        st.pending = null;
        cm.refresh();
        goLine(cm, l);
      }
      /** The view shown again (its tab chosen): the editor measures anew and goes to what was chosen meanwhile. */
      function refresh() {
        cmReady.then((cm) => { if (!visible()) return; cm.refresh(); scrollToPending(cm); }).catch(() => {});
      }

      /**
       * The model's marked elements, chosen here too: their lines marked, and the last scrolled to unless `scroll` is false.
       * @param {number[]} ids @param {{scroll?: boolean}} [opts]
       */
      function select(ids, opts = {}) {
        st.focus = (ids || []).map(Number).filter((x) => x > 0);
        const last = st.focus.length ? st.focus[st.focus.length - 1] : null;
        if (opts.scroll !== false && last !== null) st.pending = last;
        cmReady.then((cm) => {
          if (st.near) { refreshNear(); return; }
          paint(cm);
          if (visible()) scrollToPending(cm);
        }).catch(() => {});
      }
      /** The record on a line chosen: its element in the model view, or the record alone here. @param {number} line */
      async function chooseLine(line) {
        const id = idAt(line);
        if (!id) return;
        if (await options.isElement(id)) { await options.choose(id); return; }
        st.focus = [id];
        const cm = await cmReady;
        if (st.near) refreshNear(); else paint(cm);
      }
      /** The reference under a place on a line, or null (the record's own id is none). @param {string} text @param {number} ch */
      function refAt(text, ch) {
        REF.lastIndex = 0;
        let m;
        while ((m = REF.exec(text))) {
          if (ch < m.index || ch > m.index + m[0].length) continue;
          // The record's own id: the first, before its '='.
          if (m.index === 0 && /^#\d+\s*=/.test(text)) return null;
          return Number(m[1]);
        }
        return null;
      }
      /** @param {any} cm @param {MouseEvent} e */
      function onMouseDown(cm, e) {
        if (e.button !== 0) return;
        // The box under a line is its own: CodeMirror leaves its clicks alone, and so does the view.
        if (e.target && /** @type {Element} */ (e.target).closest && /** @type {Element} */ (e.target).closest('.dm-step-edit')) return;
        // Below the last line is no line.
        if (e.clientY > cm.heightAtLine(cm.lineCount(), 'window')) return;
        const pos = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window');
        const text = cm.getLine(pos.line) || '';
        if (st.editing && pos.ch < text.length) { e.preventDefault(); void editAt(pos.line, pos.ch); return; }
        const ref = refAt(text, pos.ch);
        if (ref !== null && pos.ch < text.length) { e.preventDefault(); jump(ref); return; }
        void chooseLine(pos.line).catch((err) => D.log('step-view', err));
      }
      function enterAt() {
        cmReady.then((cm) => {
          const pos = cm.getCursor();
          const ref = refAt(cm.getLine(pos.line) || '', pos.ch);
          if (ref !== null) jump(ref); else void chooseLine(pos.line);
        });
      }

      // ---- jumps -----------------------------------------------------------------------------------------------------------------
      /** Goes to a record, remembering where it was for Tillbaka. @param {number} id */
      async function jump(id) {
        const cm = await cmReady;
        const here = cm.getCursor().line;
        const from = { id: idAt(here), line: here };
        const ok = await go(cm, id);
        if (!ok) return false;
        st.back.push(from);
        syncBack();
        return true;
      }
      /** Back to where the last jump came from. */
      async function back() {
        const was = st.back.pop();
        syncBack();
        if (!was) return false;
        const cm = await cmReady;
        if (was.id) return go(cm, was.id);
        if (was.line < cm.lineCount()) goLine(cm, was.line);
        return true;
      }
      /** @param {any} cm @param {number} id */
      async function go(cm, id) {
        const exists = st.reader ? st.reader.lineOf(id) >= 0 : false;
        if (!exists) { ui.toast.show(t('step.ref.missing', { id: '#' + id }), { kind: 'info' }); return false; }
        // Bara markeringen med grannar: the record jumped to is the one whose neighbours show.
        if (st.near && lineOf(id) < 0) { st.focus = [id]; await refreshNear(); }
        const l = lineOf(id);
        if (l < 0) { st.pending = id; note(t('step.loading.wait')); return true; }
        goLine(cm, l);
        return true;
      }

      // ---- Bara markeringen med grannar ------------------------------------------------------------------------------------------
      /** @param {boolean} on */
      async function setNear(on) {
        // With nothing chosen, the record the cursor or the last hit stands on: the empty view has none to click.
        if (on && !st.near && !st.focus.length) { const at = idAt((await cmReady).getCursor().line); if (at) st.focus = [at]; }
        st.near = !!on;
        nearBtn.setAttribute('pressed', String(st.near));
        closeEditor();
        const cm = await cmReady;
        clearHits();
        if (st.near) { await refreshNear(); return; }
        nearSeq++;
        st.nearIds = null; st.nearMap = null;
        if (fullDoc) cm.swapDoc(fullDoc);
        note(st.done || st.error ? st.error : t('step.loading'));
        paint(cm);
        const last = st.focus.length ? st.focus[st.focus.length - 1] : null;
        if (last !== null) { st.pending = last; scrollToPending(cm); }
        if (st.query) runSearch(st.query);
      }
      /** The chosen records and their neighbours one step away, as a document of their own. */
      async function refreshNear() {
        const my = ++nearSeq;
        const cm = await cmReady;
        const CodeMirror = /** @type {any} */ (globalThis).CodeMirror;
        if (!st.reader) return;
        let text = ''; let lines = new Int32Array(0);
        if (st.focus.length) { const got = await st.reader.neighbours(st.focus); text = got.text; lines = got.lines; }
        if (my !== nearSeq || !st.near) return;
        const ids = new Int32Array(lines.length);
        const map = new Map();
        for (let k = 0; k < lines.length; k++) { ids[k] = st.reader.ids[lines[k]]; if (!map.has(ids[k])) map.set(ids[k], k); }
        st.nearIds = ids; st.nearMap = map;
        closeEditor();
        const doc = new CodeMirror.Doc(text, 'ifc-step');
        cm.swapDoc(doc);
        note(st.focus.length ? '' : t('step.near.none'));
        paint(cm);
        const last = st.focus.length ? st.focus[st.focus.length - 1] : null;
        if (last !== null && visible()) goLine(cm, Math.max(0, lineOf(last)));
        if (st.query) runSearch(st.query);
      }

      // ---- search ----------------------------------------------------------------------------------------------------------------
      function clearHits() {
        if (hitMark) { hitMark.clear(); hitMark = null; }
        st.hits = null; st.total = 0; st.hit = -1;
        countEl.textContent = '';
      }
      /** The lines that hold the text: the worker searches the whole file, the neighbours are searched here. @param {string} q */
      async function runSearch(q) {
        const my = ++searchSeq;
        const cm = await cmReady;
        clearHits();
        st.query = q;
        if (!q) return;
        let hits; let total;
        if (st.near) {
          const low = q.toLowerCase(); const list = [];
          cm.getDoc().eachLine((line) => { if (line.text.toLowerCase().includes(low)) list.push(cm.getDoc().getLineNumber(line)); });
          hits = list; total = list.length;
        } else {
          if (!st.reader) return;
          const got = await st.reader.search(q);
          hits = got.lines; total = got.total;
        }
        if (my !== searchSeq) return;
        st.hits = hits; st.total = total; st.hit = -1;
        countEl.textContent = total ? t('step.search.count', { n: i18n.formatNumber(total) }) : t('step.search.none');
      }
      /** The next hit after the cursor (or the one before with -1), marked and in view. @param {number} dir */
      async function step(dir) {
        const cm = await cmReady;
        const hits = st.hits;
        if (!hits || !hits.length) return;
        const n = hits.length;
        const shown = (k) => hits[k] < cm.lineCount();
        const here = cm.getCursor().line;
        let k = -1;
        if (st.hit >= 0 && hits[st.hit] === here) k = (st.hit + dir + n) % n;
        else if (dir > 0) { k = 0; while (k < n && hits[k] <= here) k++; if (k >= n) k = 0; }
        else { k = n - 1; while (k >= 0 && hits[k] >= here) k--; if (k < 0) k = n - 1; }
        if (!shown(k)) { note(t('step.loading.wait')); return; }
        st.hit = k;
        const line = hits[k];
        const text = cm.getLine(line) || '';
        const at = text.toLowerCase().indexOf(st.query.toLowerCase());
        if (hitMark) hitMark.clear();
        hitMark = at >= 0 ? cm.getDoc().markText({ line, ch: at }, { line, ch: at + st.query.length }, { className: 'dm-step-hit' }) : null;
        goLine(cm, line);
        if (at >= 0) cm.setCursor({ line, ch: at }, null, { scroll: false });
        countEl.textContent = t('step.search.at', { i: i18n.formatNumber(k + 1), n: i18n.formatNumber(st.total) });
      }
      function focusSearch() {
        const input = /** @type {HTMLInputElement|null} */ (search.querySelector('input'));
        if (input) { input.focus(); input.select(); }
      }

      // ---- Ändra attribut (F612 a) -------------------------------------------------------------------------------------------
      /** Whether a click on a record's attribute opens the box. @param {boolean} on */
      function setEditing(on) {
        st.editing = !!on && !!options.add;
        if (editBtn) editBtn.setAttribute('pressed', String(st.editing));
        codeEl.classList.toggle('dm-step-editing', st.editing);
        if (!st.editing) closeEditor();
      }
      function editAtCursor() {
        cmReady.then((cm) => { const pos = cm.getCursor(); return editAt(pos.line, pos.ch); }).catch((err) => D.log('step-view', err));
      }
      /**
       * The box for the attribute at a place on a line: none on the record's id and class (which never change here), and none on a
       * line shortened for its length. @param {number} line @param {number} ch
       */
      async function editAt(line, ch) {
        if (!options.add) return null;
        const cm = await cmReady;
        const text = cm.getLine(line) || '';
        const id = idAt(line);
        if (!id) return null;
        const rec = stepAttr.parseRecord(text);
        if (!rec) { ui.toast.show(t('step.edit.long', { id: '#' + id }), { kind: 'info' }); return null; }
        if (ch <= rec.open) { ui.toast.show(t('step.edit.locked.id', { id: '#' + id }), { kind: 'info' }); return null; }
        const index = stepAttr.argAt(rec, ch);
        return index < 0 ? null : edit(id, index);
      }
      /**
       * The box for one attribute of a record, by its place or its name, under the record's line in the document shown; the box
       * open before closes. Null, with why in a message, when the record cannot be changed here.
       * @param {number} id @param {number|string} which
       */
      async function edit(id, which) {
        if (!options.add || !st.reader) return null;
        const cm = await cmReady;
        const line = lineOf(id);
        if (line < 0) { ui.toast.show(t('step.ref.missing', { id: '#' + id }), { kind: 'info' }); return null; }
        const text = cm.getLine(line) || '';
        const rec = stepAttr.parseRecord(text);
        if (!rec) { ui.toast.show(t('step.edit.long', { id: '#' + id }), { kind: 'info' }); return null; }
        const why = options.canEdit ? options.canEdit(id) : null;
        if (why) { ui.toast.show(why, { kind: 'info' }); return null; }
        const release = stepAttr.releaseOf(st.reader.schema);
        if (!release) { ui.toast.show(t('step.edit.noschema', { schema: st.reader.schema || '–' }), { kind: 'info' }); return null; }
        closeEditor();
        const my = ++editSeq;
        const reader = st.reader;
        const was = noteEl.hidden ? '' : String(noteEl.textContent || '');
        note(t('step.edit.loading'));
        let desc = null;
        try {
          if (!attrSession) attrSession = stepAttr.session();
          desc = await attrSession.describe(release, rec.cls);
        } catch (err) { D.log('step-view', err); desc = null; }
        if (my !== editSeq || reader !== st.reader) return null;
        if (noteEl.textContent === t('step.edit.loading')) note(was);
        if (!desc || desc.attrs.length !== rec.args.length) { ui.toast.show(t('step.edit.unknown', { cls: rec.cls, schema: release }), { kind: 'info' }); return null; }
        const index = typeof which === 'number' ? which : desc.attrs.findIndex((a) => a.name === which);
        if (index < 0 || index >= rec.args.length) { ui.toast.show(t('step.edit.noattr', { attr: String(which), cls: desc.name }), { kind: 'info' }); return null; }
        // The line may have moved while the tables came.
        const at = lineOf(id);
        if (at < 0 || cm.getLine(at) !== text) return null;
        const doc = cm.getDoc();
        const a = rec.args[index];
        const mark = doc.markText({ line: at, ch: a.from }, { line: at, ch: Math.max(a.to, a.from + 1) }, { className: 'dm-step-attr' });
        const box = stepEdit.create(ctx, { id, line: text, rec, index, desc, release, fileSchema: reader.schema, reader, session: attrSession, add: options.add,
          onClose: () => {
            if (!st.edit || st.edit.box !== box) return;
            st.edit.widget.clear(); st.edit.mark.clear();
            st.edit = null;
            cm.focus();
          },
          onAdded: (out) => { if (options.onAdded) options.onAdded(out, id); } });
        const widget = doc.addLineWidget(at, box.el, { noHScroll: true });
        st.edit = { id, attr: desc.attrs[index].name, box, widget, mark };
        // The line and its box in view (F2 or a jump may have opened it at the edge).
        cm.scrollIntoView({ line: at, ch: 0 }, cm.defaultTextHeight() * 6);
        box.focus();
        return box;
      }
      // ---- the references a server refused the file for (P-310, data/dangling) -----------------------------------------------------
      /** The references to go through, at one of them; null puts the strip away. @param {any} found @param {number} [index] */
      function setBroken(found, index = 0) {
        st.broken = found && found.list.length ? { list: found.list, index: 0, wait: false } : null;
        renderBroken();
        return st.broken ? toBroken(index) : Promise.resolve(false);
      }
      /** To one of the references: its record in view and its attribute's box open, once the file is read. @param {number} index */
      async function toBroken(index) {
        const b = st.broken;
        if (!b) return false;
        b.index = Math.max(0, Math.min(b.list.length - 1, index));
        renderBroken();
        b.wait = !st.done;
        if (b.wait) return false;
        const cm = await cmReady;
        const x = b.list[b.index];
        if (st.broken !== b || !(await go(cm, x.id))) return false;
        if (stands(x) && x.attribute) await edit(x.id, x.attribute);
        return true;
      }
      /** Whether a reference still stands in the file shown; null while its line is not read. @param {any} x */
      function stands(x) {
        if (!st.done || !fullDoc || !st.reader) return null;
        const line = st.reader.lineOf(x.id);
        return line >= 0 && dangling.standsIn(fullDoc.getLine(line), x);
      }
      function renderBroken() {
        const b = st.broken;
        brokenEl.hidden = !b;
        if (!b) { base.replace(brokenEl); return; }
        const x = b.list[b.index];
        const still = stands(x);
        base.replace(brokenEl,
          h('span', { class: 'dm-grow dm-small', 'aria-live': 'polite', 'data-step-broken-text': '' }, h('strong', { text: t('dangling.at', { n: i18n.formatNumber(b.index + 1), total: i18n.formatNumber(b.list.length) }) }),
            ' ' + t(x.attribute ? 'dangling.line.attribute' : 'dangling.line', { type: x.type, id: '#' + x.id, guid: x.guid ? ' ' + x.guid : '', attribute: x.attribute, missing: '#' + x.missing }) + (still === false ? ' ' + t('dangling.fixed') : '')),
          ui.button({ label: t('dangling.prev'), icon: 'chevron-left', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('dangling.prev'), disabled: b.index > 0 ? null : '', 'data-step-broken-prev': '', onClick: () => toBroken(b.index - 1) }),
          ui.button({ label: t('dangling.next'), icon: 'chevron-right', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('dangling.next'), disabled: b.index < b.list.length - 1 ? null : '', 'data-step-broken-next': '', onClick: () => toBroken(b.index + 1) }),
          ui.button({ label: t('common.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('dangling.close'), 'data-step-broken-close': '', onClick: () => setBroken(null) }));
      }
      function closeEditor() {
        editSeq++;
        if (st.edit) st.edit.box.close();
        st.edit = null;
      }

      /**
       * The change colours on the lines: [{kind: 'added'|'removed'|'changed'|'conflict', ids}].
       * @param {Array<{kind: string, ids: number[]}>} groups
       */
      function setColors(groups) {
        st.colors = (groups || []).filter((g) => g && KINDS.includes(g.kind) && Array.isArray(g.ids) && g.ids.length);
        cmReady.then((cm) => paint(cm)).catch(() => {});
      }

      function destroy() {
        seq++; nearSeq++; searchSeq++; editSeq++;
        clearTimeout(searchTimer);
        closeEditor();
        if (attrSession) { attrSession.close(); attrSession = null; }
        if (st.reader) { st.reader.close(); st.reader = null; }
        el.remove();
      }

      return { el, tools, show, refresh, select, setColors, jump, back, setNear, runSearch, step, chooseLine, destroy, state: st, editor: () => cmReady,
        setEditing, edit, editAt, closeEditor, setBroken };
    }

    return { create, KINDS };
  });
})();
