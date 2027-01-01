// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * <dm-table>: virtualised data grid for large tables.
 *
 * Rows are fetched in blocks from an async provider, so only the visible window is in the DOM and
 * the dataset itself can stay in SQLite:
 *   table.setData({
 *     columns: [{key, label, type, width?}],
 *     rowCount: 120000,
 *     rowProvider: async (start, count, sort) => rows,   // rows: any[][] in column order
 *     sort: {key, dir: 'asc'|'desc'} | null,
 *   });
 * A provider that takes no `sort` leaves the sorting to the table, up to OWN_SORT rows: `index` in the events is then still the row's
 * place at the provider. A larger one of that kind does not sort.
 * Events: `dm-sort` {sort}, `dm-row` {index, row}, `dm-column` {column}; with `deletable`, `dm-row-delete` {index} for the Delete key and
 * `dm-row-menu` {index, x, y, key, text} for a right click, a long press or the menu key on a row (P-2393), with the cell's column and what it shows when it is on one (B3).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/table', ['ui/base', 'ui/icons'], (base, icons) => {
    const { h, DmElement, define, t, i18n } = base;
    const ROW_HEIGHT = 30;
    const BLOCK = 200;
    const OVERSCAN = 8;
    /** The most rows the table reads and sorts itself. */
    const OWN_SORT = 20000;
    const DEFAULT_WIDTH = { text: 180, integer: 110, number: 120, date: 120, datetime: 160, boolean: 90 };

    /** A cell without a value shows a faint word in its place, drawn by the stylesheet so that the cell's own text stays empty. */
    const markEmpty = (cell) => { cell.classList.add('dm-null'); cell.setAttribute('data-empty', t('table.cell.empty')); };

    class DmTable extends DmElement {
      constructor() {
        super();
        this.columns = [];
        this.rowCount = 0;
        this.rowProvider = null;
        this.sort = null;
        this.blocks = new Map();
        this.loading = new Map();
        this.rows = new Map();
        /** Rows as they were, shown until those read anew have come. @type {Set<HTMLElement>} */ this.stale = new Set();
        this.selectedIndex = -1;
        this.generation = 0;
        this.showRowNumbers = true;
        /** Set `editable = true` to allow in-place editing (double-click or Enter); emits dm-cell-commit. */
        this.editable = false;
        this.deletable = false;
        /** Set `writes = true` (with `editable`) where the cells are written one after another: a press makes the cell a field, and Enter goes on to the next row. */
        this.writes = false;
        /** Set `picks = true` where a column pressed shows something (its statistics): the heading then only chooses it, and an arrow beside it sorts. */
        this.picks = false; /** @type {string|null} */ this._picked = null;
        this.activeCol = -1;
        this.editing = null;
      }
      connectedCallback() {
        // Moved, also to a window of its own (P-243): only the size is watched anew.
        if (this.scroller) { this.observer.observe(this.scroller); this.render(); return; }
        this.head = h('div', { class: 'dm-table-head', role: 'row' });
        this.body = h('div', { class: 'dm-table-body' });
        this.scroller = h('div', { class: 'dm-table-scroll', tabindex: '0', role: 'grid' }, this.head, this.body);
        this.footInfo = h('span');
        this.footNote = h('span', { class: 'dm-row' });
        this.foot = h('div', { class: 'dm-table-foot' }, this.footInfo, this.footNote);
        this.append(this.scroller, this.foot);
        let frame = 0;
        this.scroller.addEventListener('scroll', () => { if (!frame) frame = (this.ownerDocument.defaultView || window).requestAnimationFrame(() => { frame = 0; this.render(); }); });
        this.scroller.addEventListener('keydown', (e) => this.onKey(e));
        this.scroller.addEventListener('contextmenu', (e) => this.onRowMenu(e));
        // The browser leaves a heading that is partly in view where it is: the keyboard's stop shall be whole in sight.
        this.head.addEventListener('focusin', (e) => {
          const th = /** @type {any} */ (e.target).closest('.dm-th:not(.dm-rownum)');
          if (th && /** @type {any} */ (e.target).matches(':focus-visible')) this.showHead(th);
        });
        this.observer = new ResizeObserver(() => this.render());
        this.observer.observe(this.scroller);
        this.renderHead();
        this.render();
      }
      // Taken away while a cell is written in (another dataset chosen, an import done): what was typed is kept. Not every browser sends blur then.
      disconnectedCallback() { this.observer?.disconnect(); this.editing?.finish(true, false); }

      /** Replace the data source. */
      setData({ columns, rowCount, rowProvider, sort }) {
        this.columns = columns || [];
        this.rowCount = rowCount || 0;
        this.rowProvider = rowProvider || null;
        this.sort = sort || null;
        this.selectedIndex = -1;
        this.reset();
        if (this.scroller) { this.scroller.scrollTop = 0; this.renderHead(); this.render(); }
      }
      /** Reload rows and columns but keep the scroll position and selection (after edits). */
      updateData({ columns, rowCount, rowProvider }) {
        const same = !columns || JSON.stringify(columns.map((c) => c.key)) === JSON.stringify(this.columns.map((c) => c.key));
        if (columns) this.columns = columns;
        if (rowCount !== undefined) this.rowCount = rowCount;
        if (rowProvider) this.rowProvider = rowProvider;
        if (this.sort && !this.columns.some((c) => c.key === this.sort.key)) this.sort = null;
        if (this.selectedIndex >= this.rowCount) this.selectedIndex = -1;
        if (this.activeCol >= this.columns.length) this.activeCol = -1;
        // While a save or a long question holds the dataset, the rows would be gone for as long as it takes.
        this.reset(same);
        if (this.scroller) { this.renderHead(); this.render(); }
      }
      /** Bring a column into view, when it is not whole in it. @param {string} key */
      showColumn(key) {
        const i = this.columns.findIndex((c) => c.key === key);
        const th = i >= 0 && this.scroller ? this.scroller.querySelectorAll('.dm-th:not(.dm-rownum)')[i] : null;
        if (th) this.showHead(th);
      }
      /** Scroll sideways until a heading is whole in view. @param {Element} th */
      showHead(th) {
        const box = this.scroller.getBoundingClientRect(); const r = th.getBoundingClientRect();
        if (r.right > box.left + this.scroller.clientWidth) this.scroller.scrollLeft += Math.ceil(r.right - box.left - this.scroller.clientWidth);
        else if (r.left < box.left) this.scroller.scrollLeft -= Math.ceil(box.left - r.left);
      }
      /** More rows found of the same data (a filter still counting): those drawn, the place and the row chosen stay. */
      growTo(rowCount) {
        this.rowCount = rowCount;
        // Sorted here, the rows are read and ordered anew.
        if (this.sort && this.sortsItself()) { this.refresh(); return; }
        // A block that was the last one, and short, is read again.
        for (const [b, rows] of this.blocks) if (rows.length < Math.min(BLOCK, rowCount - b * BLOCK)) this.blocks.delete(b);
        if (this.body) { this.body.style.height = (rowCount * ROW_HEIGHT) + 'px'; this.render(); }
      }
      /**
       * A word in the table's foot on what goes on (a count), with a button that ends it, or does what `label` says; null takes it away.
       * @param {{text: string, stop?: () => void, label?: string}|null} note
       */
      setNote(note) {
        if (!this.footNote) return;
        const button = this.footNote.querySelector('[data-table-stop]');
        // Only the text changes while the button stands, so that a press on it is not lost.
        if (note && note.stop && button && button.word === (note.label || '')) { this.footNote.firstChild.textContent = note.text; button.stop = note.stop; return; }
        this.footNote.replaceChildren(...(note ? [h('span', { text: note.text })] : []));
        if (!note || !note.stop) return;
        const el = /** @type {any} */ (h('dm-button', { label: note.label || t('common.cancel'), size: 'sm', variant: 'ghost', 'data-table-stop': '', onclick: () => el.stop() }));
        el.stop = note.stop; el.word = note.label || '';
        this.footNote.appendChild(el);
      }
      /** Drop cached rows (after edits or sort changes) and redraw. @param {boolean} [keep] those drawn stay in sight until the new ones have come */
      reset(keep = false) {
        this.editing?.finish(true, false);
        this.generation++;
        this.blocks.clear(); this.loading.clear();
        this.sorted = null; this.order = null; this.told(false);
        if (keep) for (const el of this.rows.values()) this.stale.add(el);
        else { for (const el of this.rows.values()) el.remove(); this.rows.clear(); this.stale.clear(); }
        if (this.body) this.body.style.height = (this.rowCount * ROW_HEIGHT) + 'px';
      }
      /** What would draw the rows anew waits while a cell is written in. @param {() => void} fn @returns {boolean} whether it waits */
      whenWritten(fn) { if (!this.editing) return false; this.waiting = fn; return true; }
      refresh() { this.reset(); this.render(); }

      /** The width given, or the type's, wide enough for the title up to a limit. */
      widthOf(col) { return col.width || Math.max(DEFAULT_WIDTH[col.type] || DEFAULT_WIDTH.text, Math.min(TITLE_MAX, String(col.label || col.key || '').length * 7.5 + 24 + this.arrowRoom())); }
      /** The place the sorting takes in a heading: the sign alone, or the arrow to press, of a finger's size where fingers press. Kept from the heads drawn last, so that cells and heads agree. */
      arrowRoom() { return this.picks ? this.arrow || 32 : 16; }


      renderHead() {
        const cells = [];
        this.arrow = matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches ? 44 : 32;
        // Drawn anew, the heads keep the keyboard's place.
        const at = Array.from(this.head.querySelectorAll('button')).indexOf(/** @type {any} */ (this.ownerDocument.activeElement));
        if (this.showRowNumbers) cells.push(h('div', { class: 'dm-th dm-rownum', role: 'columnheader', style: { width: '56px', flex: '0 0 56px' }, text: '#' }));
        for (const col of this.columns) {
          const sorted = this.sort && this.sort.key === col.key ? this.sort.dir : null;
          const name = col.label || col.key;
          const sign = sorted ? icons.icon(sorted === 'asc' ? 'arrow-up' : 'arrow-down', 12) : null;
          const head = {
            class: 'dm-th', role: 'columnheader', style: { width: this.widthOf(col) + 'px', flex: `0 0 ${this.widthOf(col)}px` },
            'aria-sort': sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : null,
            // Tooltip: label, type and unit on the first line, the column description below.
            title: [`${name} (${t('type.' + (col.type || 'text'))}${col.unit ? ', ' + col.unit : ''})`, col.description || ''].filter(Boolean).join('\n'),
            onclick: (e) => { this.emit('dm-column', { column: col }); if (!this.picks && !e.shiftKey) this.sortBy(col); }, // with Shift: only looked at
          };
          const label = h('span', { class: 'dm-th-label', text: name });
          if (!this.picks) { cells.push(h('button', { type: 'button', ...head }, label, sign)); continue; }
          const tip = t(!sorted ? 'table.sort.by' : sorted === 'asc' ? 'table.sort.turn' : 'table.sort.none', { column: name });
          const th = /** @type {any} */ (h('div', { ...head, 'data-picks': '', 'aria-label': name }, h('button', { type: 'button', class: 'dm-th-pick' }, label),
            this.canSort() ? h('button', { type: 'button', class: 'dm-th-sort', 'aria-label': tip, 'data-tip': tip, onclick: (e) => { e.stopPropagation(); this.sortBy(col); } }, sign || icons.icon('arrow-up-down', 12)) : null)); th.column = col.key; cells.push(th);
        }
        this.head.replaceChildren(...cells); if (this.picks) this.markPicked();
        if (at >= 0) this.head.querySelectorAll('button')[at]?.focus({ preventScroll: true });
        this.body.style.height = (this.rowCount * ROW_HEIGHT) + 'px';
        const total = this.columns.reduce((s, c) => s + this.widthOf(c), 0) + (this.showRowNumbers ? 56 : 0);
        this.body.style.width = total + 'px';
        this.head.style.width = total + 'px';
      }

      /** The column chosen, by its key: its heading shows it, and a screen reader hears it. Nothing is drawn anew, so the keyboard keeps its place. @param {string|null} key */
      set picked(key) { this._picked = key || null; if (this.head) this.markPicked(); }
      get picked() { return this._picked; }
      markPicked() { this.head.querySelectorAll('.dm-th[data-picks]').forEach((/** @type {any} */ th) => { const on = !!this._picked && th.column === this._picked; th.toggleAttribute('data-picked', on); if (on) th.firstChild.setAttribute('aria-current', 'true'); else th.firstChild.removeAttribute('aria-current'); }); }
      /** Whether the rows can be sorted: a larger table the provider does not sort is not read whole for a press. */
      canSort() { return !this.sortsItself() || this.rowCount <= OWN_SORT; }
      /** Sort by a column: ascending, then descending, then as the rows came. */
      sortBy(col) {
        if (!this.canSort()) return;
        const own = this.sortsItself();
        // The row chosen stays chosen where the sorting takes it.
        const was = own ? this.sourceIndex(this.selectedIndex) : -1;
        let dir = 'asc';
        if (this.sort && this.sort.key === col.key) dir = this.sort.dir === 'asc' ? 'desc' : (this.sort.dir === 'desc' ? null : 'asc');
        this.sort = dir ? { key: col.key, dir } : null;
        this.renderHead();
        this.reset();
        if (own) { this.selectedIndex = this.sort ? -1 : was; if (this.sort && was >= 0) this.ownRows().then(() => { if (this.order) { this.selectedIndex = this.order.indexOf(was); this.selectRowShown(); } }); }
        this.emit('dm-sort', { sort: this.sort });
        this.render();
      }

      /** Whether the table sorts, for a provider that does not. */
      sortsItself() { return !!this.rowProvider && this.rowProvider.length < 3; }
      /** Where a row shown stands at the provider. @param {number} index */
      sourceIndex(index) { return this.order && index >= 0 ? this.order[index] : index; }
      /** Every row in the order asked for, read once until the data or the sorting changes. @returns {Promise<any[][]>} */
      ownRows() {
        if (this.sorted) return this.sorted;
        const gen = this.generation; const i = this.columns.findIndex((c) => c.key === this.sort.key); const down = this.sort.dir === 'desc';
        this.sorted = Promise.resolve(this.rowProvider(0, this.rowCount, null)).then((rows) => {
          const empty = (v) => v === null || v === undefined || v === '';
          const order = rows.map((_r, n) => n).sort((a, b) => {
            const x = rows[a][i]; const y = rows[b][i];
            if (empty(x) || empty(y)) return empty(x) && empty(y) ? a - b : empty(x) ? 1 : -1;
            const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), i18n.locale(), { numeric: true });
            return (down ? -d : d) || a - b;
          });
          if (gen === this.generation) this.order = order;
          return order.map((n) => rows[n]);
        });
        return this.sorted;
      }
      /** Marks the chosen row among those drawn. */
      selectRowShown() { for (const [i, el] of this.rows) { if (i === this.selectedIndex) el.setAttribute('aria-selected', 'true'); else el.removeAttribute('aria-selected'); } }

      /** A menu asked for on a row chooses the row; text that is marked keeps the browser's own menu, for copying. */
      onRowMenu(e) {
        if (!this.deletable || this.editing || String(window.getSelection() || '')) return;
        const at = /** @type {Element} */ (e.target).closest('.dm-tr');
        const index = at ? [...this.rows].filter(([, el]) => el === at).map(([i]) => i)[0] : e.target === this.scroller ? this.selectedIndex : -1; const row = this.rows.get(index);
        if (!row || row.hasAttribute('data-readonly')) return;
        e.preventDefault(); this.selectRow(index, false);
        const off = this.showRowNumbers ? 1 : 0; const cell = at ? /** @type {Element} */ (e.target).closest('.dm-td') : row.children[this.activeCol + off];
        const c = cell && !cell.classList.contains('dm-rownum') ? Array.from(row.children).indexOf(cell) - off : -1; const col = c >= 0 && (at || this.activeCol >= 0) ? this.columns[c] : null; if (col && at) { this.activeCol = c; this.markActiveCell(); }
        const box = row.getBoundingClientRect(); this.emit('dm-row-menu', { key: col ? col.key : '', text: col ? cell.textContent : '', index: this.sourceIndex(index), x: at && e.clientX ? e.clientX : box.left + 16, y: at && e.clientY ? e.clientY : box.bottom });
      }

      onKey(e) {
        if (!this.rowCount || this.editing) return;
        if (e.key === 'Delete' && this.deletable && this.selectedIndex >= 0) { e.preventDefault(); this.emit('dm-row-delete', { index: this.sourceIndex(this.selectedIndex) }); return; }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          this.activeCol = Math.max(0, Math.min(this.columns.length - 1, (this.activeCol < 0 ? 0 : this.activeCol) + (e.key === 'ArrowRight' ? 1 : -1)));
          this.markActiveCell();
          return;
        }
        if ((e.key === 'Enter' || e.key === 'F2') && this.editable && this.selectedIndex >= 0) {
          e.preventDefault();
          this.startEdit(this.selectedIndex, this.activeCol < 0 ? 0 : this.activeCol);
          return;
        }
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? 20 : e.key === 'PageUp' ? -20 : e.key === 'Home' ? -Infinity : e.key === 'End' ? Infinity : 0;
        if (!step) return;
        e.preventDefault();
        const next = Math.max(0, Math.min(this.rowCount - 1, (this.selectedIndex < 0 ? 0 : this.selectedIndex) + step));
        this.selectRow(next, true);
      }

      markActiveCell() {
        for (const el of this.body.querySelectorAll('.dm-td-active')) el.classList.remove('dm-td-active');
        const row = this.rows.get(this.selectedIndex);
        if (!row || this.activeCol < 0) return;
        const cell = row.children[this.activeCol + (this.showRowNumbers ? 1 : 0)];
        if (cell) cell.classList.add('dm-td-active');
      }

      /** Raw value of a loaded cell, or undefined when its block is not loaded. */
      cellValue(rowIndex, colIndex) {
        const block = this.blocks.get(Math.floor(rowIndex / BLOCK));
        const row = block && block[rowIndex % BLOCK];
        return row ? row[colIndex] : undefined;
      }

      /** Update a loaded cell in place (after a successful edit) without refetching. */
      setCell(rowIndex, colIndex, value) {
        const block = this.blocks.get(Math.floor(rowIndex / BLOCK));
        if (block && block[rowIndex % BLOCK]) block[rowIndex % BLOCK][colIndex] = value;
        const row = this.rows.get(rowIndex); const at = this.editing;
        // Another cell of the row is written in by now (Tab): only the one that changed is drawn.
        if (row && at && at.rowIndex === rowIndex) { const td = row.children[colIndex + (this.showRowNumbers ? 1 : 0)]; if (td && td !== at.cell) this.fillCell(td, value, this.columns[colIndex]); return; }
        if (row) { row.remove(); this.rows.delete(rowIndex); this.render(); }
      }

      /** Open an inline editor for a cell. */
      startEdit(rowIndex, colIndex) {
        if (!this.editable || this.editing) return;
        const row = this.rows.get(rowIndex);
        const col = this.columns[colIndex];
        // A column the table adds (readonly: Jämför versioner's Ändring) is not the dataset's and is not edited.
        if (!row || this.stale.has(row) || !col || col.readonly || row.hasAttribute('data-readonly')) return;
        const cell = row.children[colIndex + (this.showRowNumbers ? 1 : 0)];
        if (!cell) return;
        const current = this.cellValue(rowIndex, colIndex);
        // Yes and no are chosen in the words the cell shows, never written as the 1 and 0 that are kept (B6).
        const choice = col.type === 'boolean'; const label = col.label || col.key;
        const input = /** @type {HTMLInputElement} */ (choice ? h('select', { class: 'dm-cell-editor', 'aria-label': label }, [['', ''], ['1', t('common.yes')], ['0', t('common.no')]].map(([value, text]) => h('option', { value, text, 'aria-label': text || t('table.cell.empty') }))) : h('input', { class: 'dm-cell-editor', type: 'text', 'aria-label': label }));
        // A number is written as it is shown and read (data/operations cellDecimal): 1.234 with a point would be taken for a thousand and more.
        const written = current === null || current === undefined ? '' : choice ? (formatCell(current, 'boolean') === t('common.yes') ? '1' : '0') : col.type === 'number' && i18n.language() !== 'en' && /^-?\d+\.\d+$/.test(String(current)) ? String(current).replace('.', ',') : String(current);
        input.value = written;
        cell.textContent = '';
        cell.appendChild(input);
        this.editing = { rowIndex, colIndex, cell, input, original: current };
        let done = false;
        const finish = (commit, stay = true) => {
          if (done) return; done = true;
          this.editing = null;
          const value = input.value;
          cell.textContent = formatCell(current, col.type, col);
          if (current === null || current === undefined) markEmpty(cell);
          if (commit && value !== written) {
            this.emit('dm-cell-commit', { rowIndex: this.sourceIndex(rowIndex), colIndex, column: col, value, original: current });
          }
          // Left for another field, that one has the focus.
          if (stay) this.scroller.focus();
          const next = this.waiting; this.waiting = null; if (next) setTimeout(next, 0);
        };
        this.editing.finish = finish;
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); if (this.writes && rowIndex + 1 < this.rowCount) { this.selectRow(rowIndex + 1, true); this.activeCol = colIndex; this.render(); this.startEdit(rowIndex + 1, colIndex); } }
          else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
          else if (e.key === 'Tab') { e.preventDefault(); finish(true); const next = Math.min(this.columns.length - 1, colIndex + (e.shiftKey ? -1 : 1)); this.activeCol = next; this.markActiveCell(); setTimeout(() => this.startEdit(rowIndex, next), 0); }
          e.stopPropagation();
        });
        input.addEventListener('blur', () => finish(true, false));
        // A choice pressed is made; one stepped to with the arrows waits for Enter, Tab or another field, as a text does.
        if (choice) { let keys = false; input.addEventListener('keydown', () => { keys = true; }); input.addEventListener('pointerdown', () => { keys = false; }); input.addEventListener('change', () => { if (!keys) finish(true); }); }
        input.focus();
        if (!choice) input.select();
      }

      selectRow(index, scrollIntoView) {
        const prev = this.rows.get(this.selectedIndex);
        if (prev) prev.removeAttribute('aria-selected');
        this.selectedIndex = index;
        const el = this.rows.get(index);
        if (el) el.setAttribute('aria-selected', 'true');
        if (scrollIntoView) {
          const top = index * ROW_HEIGHT; const headH = this.head.offsetHeight;
          if (top < this.scroller.scrollTop) this.scroller.scrollTop = top;
          else if (top + ROW_HEIGHT > this.scroller.scrollTop + this.scroller.clientHeight - headH) this.scroller.scrollTop = top + ROW_HEIGHT + headH - this.scroller.clientHeight;
        }
        const block = this.blocks.get(Math.floor(index / BLOCK));
        this.emit('dm-row', { index: this.sourceIndex(index), row: block ? block[index % BLOCK] : null });
      }

      async ensureBlock(b) {
        if (this.blocks.has(b) || this.loading.has(b) || !this.rowProvider) return;
        const gen = this.generation;
        const wanted = Math.min(BLOCK, this.rowCount - b * BLOCK);
        const read = this.sort && this.sortsItself() ? this.ownRows().then((rows) => rows.slice(b * BLOCK, b * BLOCK + wanted)) : Promise.resolve(this.rowProvider(b * BLOCK, wanted, this.sort));
        const p = read.then((rows) => {
          if (gen !== this.generation) return;
          this.loading.delete(b); this.told(false);
          // The table can have grown while the rows were read (growTo): they are shown, and the block is read again.
          this.blocks.set(b, rows); this.render();
          if (rows.length === wanted && wanted < Math.min(BLOCK, this.rowCount - b * BLOCK)) { this.blocks.delete(b); this.render(); }
        }, (err) => { if (gen === this.generation) { this.loading.delete(b); for (const [i, el] of this.rows) if (this.stale.has(el)) { el.remove(); this.rows.delete(i); } this.stale.clear(); this.told(true); } console.error('[dm-table] row provider failed', err); });
        this.loading.set(b, p);
      }

      /** Say in the table that its rows could not be read, or take the words away. @param {boolean} failed */
      told(failed) {
        if (!failed) { if (this.failedEl) { this.failedEl.remove(); this.failedEl = null; } return; }
        if (this.failedEl || !this.body) return;
        this.failedEl = h('div', { class: 'dm-table-empty', role: 'alert', 'data-table-failed': '', text: t('table.failed') });
        this.failedEl.style.width = this.scroller.clientWidth + 'px';
        this.body.appendChild(this.failedEl);
      }

      render() {
        if (!this.scroller) return;
        const headH = this.head.offsetHeight || 34;
        const top = this.scroller.scrollTop; const height = this.scroller.clientHeight - headH;
        const first = Math.max(0, Math.floor(top / ROW_HEIGHT) - OVERSCAN);
        const last = Math.min(this.rowCount - 1, Math.ceil((top + height) / ROW_HEIGHT) + OVERSCAN);
        const needed = new Set();
        for (let i = first; i <= last; i++) needed.add(i);
        if (this.editing) needed.add(this.editing.rowIndex);
        for (const [i, el] of this.rows) if (!needed.has(i)) { el.remove(); this.rows.delete(i); this.stale.delete(el); }
        if (this.rowCount === 0) {
          if (!this.emptyEl) { this.emptyEl = h('div', { class: 'dm-table-empty', text: t('table.empty') }); this.body.appendChild(this.emptyEl); }
          // In what is seen of a table wider than its place.
          this.emptyEl.style.width = this.scroller.clientWidth + 'px';
          this.footInfo.textContent = t('common.rows', { n: 0 });
          return;
        }
        if (this.emptyEl) { this.emptyEl.remove(); this.emptyEl = null; }
        for (let b = Math.floor(first / BLOCK); b <= Math.floor(last / BLOCK); b++) this.ensureBlock(b);
        for (let i = first; i <= last; i++) {
          const block = this.blocks.get(Math.floor(i / BLOCK)); const old = this.rows.get(i);
          if (!block || (old && !this.stale.has(old))) continue;
          if (old) { old.remove(); this.rows.delete(i); this.stale.delete(old); }
          const row = block[i % BLOCK];
          if (!row) continue;
          const el = this.drawRow(i, row);
          // In the order of the rows, which a screen reader reads them in: a row drawn anew after a change stands where it stood.
          let after = -1; for (const k of this.rows.keys()) if (k > i && (after < 0 || k < after)) after = k;
          this.body.insertBefore(el, after < 0 ? null : this.rows.get(after)); this.rows.set(i, el);
        }
        const firstVisible = Math.min(this.rowCount, Math.floor(top / ROW_HEIGHT) + 1);
        const lastVisible = Math.min(this.rowCount, Math.ceil((top + height) / ROW_HEIGHT));
        this.footInfo.textContent = t('table.range', { from: i18n.formatNumber(firstVisible), to: i18n.formatNumber(lastVisible), total: i18n.formatNumber(this.rowCount) });
      }

      /** What a cell shows. @param {any} td @param {any} v @param {any} col */
      fillCell(td, v, col) {
        td.classList.remove('dm-null', 'dm-num'); for (const a of ['title', 'data-empty', 'data-tone']) td.removeAttribute(a);
        if (v === null || v === undefined) { markEmpty(td); return; }
        const text = formatCell(v, col.type, col);
        td.textContent = text; td.title = text;
        if (col.type === 'integer' || col.type === 'number') td.classList.add('dm-num');
        // A column's tones by value (`tones`: ok, warn or error), as a dot of that colour before the text.
        if (col.tones && col.tones[text]) td.setAttribute('data-tone', col.tones[text]);
      }

      drawRow(index, values) {
        const cells = [];
        if (this.showRowNumbers) cells.push(h('div', { class: 'dm-td dm-rownum', role: 'rowheader', style: { width: '56px', flex: '0 0 56px' }, text: i18n.formatNumber(index + 1) }));
        this.columns.forEach((col, c) => {
          const v = values[c];
          const td = h('div', { class: 'dm-td', role: 'gridcell', style: { width: this.widthOf(col) + 'px', flex: `0 0 ${this.widthOf(col)}px` } });
          this.fillCell(td, v, col);
          // What an AI has just changed in the row (`changed`: the columns' keys).
          if (values.changed && values.changed.includes(col.key)) td.setAttribute('data-change', 'changed');
          if (index === this.selectedIndex && c === this.activeCol) td.classList.add('dm-td-active');
          const writes = this.writes && this.editable && !col.readonly && !values.readonly; if (writes) td.setAttribute('data-writes', '');
          td.addEventListener('click', () => { this.activeCol = c; this.markActiveCell(); if (writes && !this.editing && !this.stale.has(tr)) { this.selectRow(index, false); this.startEdit(index, c); } });
          if (this.editable && !this.writes) td.addEventListener('dblclick', () => { if (this.stale.has(tr)) return; this.selectRow(index, false); this.activeCol = c; this.startEdit(index, c); });
          cells.push(td);
        });
        // A row that is not the dataset's (`readonly`: what only the other version of a model has) is not edited.
        const tr = h('div', { class: 'dm-tr', role: 'row', 'data-readonly': values.readonly ? '' : null, 'data-change': values.change || null, style: { top: (index * ROW_HEIGHT) + 'px' }, 'aria-selected': index === this.selectedIndex ? 'true' : null, onclick: () => { if (!this.stale.has(tr)) this.selectRow(index, false); } }, cells);
        return tr;
      }
    }

    const YEAR_LIKE = /^(ar|år|year|period|tid|arstal|årtal|manad|månad|vecka|kvartal)$/i;
    /** Format a cell value for display using Swedish conventions; year-like integer columns skip grouping. */
    function formatCell(v, type, col) {
      if (v === null || v === undefined) return '';
      switch (type) {
        case 'integer': return i18n.formatNumber(v, { maximumFractionDigits: 0, useGrouping: !(col && YEAR_LIKE.test(col.key || '')) });
        case 'number': return i18n.formatNumber(v);
        case 'boolean': return v === 1 || v === true || v === 'true' ? t('common.yes') : t('common.no');
        default: return String(v);
      }
    }

    /** The widest a column becomes for its title alone. */
    const TITLE_MAX = 280;
    /** The widths a fitted column stays between. */
    const FIT_MIN = 70;
    const FIT_MAX = 480;
    /**
     * Columns with widths after what the first rows hold, so that a long value is read whole and numbers do not push others out of
     * sight. A column that has a width keeps it.
     * @param {Array<{key: string, label?: string, type?: string, width?: number}>} columns
     * @param {any[][]} rows in column order @param {number} [most] the widest a column becomes for its values
     */
    function fitWidths(columns, rows, most = FIT_MAX) {
      const some = rows.slice(0, BLOCK); const letter = 7.5 * (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1); // The text size chosen widens the letters.
      return columns.map((c, i) => {
        if (c.width) return c;
        const title = Math.min(TITLE_MAX, String(c.label || c.key || '').length * letter + 40);
        const longest = some.reduce((n, r) => Math.max(n, formatCell(r[i], c.type || 'text', c).length), 0);
        return Object.assign({}, c, { width: Math.round(Math.max(FIT_MIN, title, Math.min(most, longest * letter + 28))) });
      });
    }

    define('dm-table', DmTable);
    return { DmTable, formatCell, fitWidths, ROW_HEIGHT, BLOCK };
  });
})();
