// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Krav till IDS (P-1110): the card in Kontrollera of a table that lists requirements, and the dialog where its rows become an IDS file
 * (data/requirement-sheet). The columns are chosen by the app and changed by the person; each row shows what it was read as, a row read
 * with a guess waits for approval, and any row is corrected in its own words and read again. What is approved becomes a dataset of the
 * kind IDS, and the rows that did not follow a table of their own with why. A property outside the app's own list is looked up among the
 * standard's sets when the person asks for it (P-1149), which starts Python. No AI is asked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /* loaded only: ui/collapsible */
  D.define('ui/kinds/requirement-sheet-card', ['ui/base', 'ui/basic', 'ui/overlays', 'data/requirement-sheet', 'ui/consent-way', 'ui/collapsible'], (base, basic, overlays, sheet, consentWay) => {
    const { h, t, i18n, replace } = base;
    const SHOWN = 50;
    const UNITS = { m2: 'm²', kvm: 'm²', m3: 'm³', kbm: 'm³', cm2: 'cm²', mm2: 'mm²', dm3: 'dm³', 'w/m2k': 'W/(m²·K)', 'm3/s': 'm³/s', 'm3/h': 'm³/h', rad: 'rad', w: 'W', kw: 'kW', pa: 'Pa', kpa: 'kPa', mpa: 'MPa', lux: 'lx', v: 'V', kv: 'kV', a: 'A', ma: 'mA', hz: 'Hz', khz: 'kHz', k: 'K', kelvin: 'K', c: '°C', grader: '°C', graderc: '°C', gradercelsius: '°C', celsius: '°C', degc: '°C', degreesc: '°C', degreescelsius: '°C' };
    const words = (err) => String((err && err.message) || err);
    const fmt = (n) => i18n.formatNumber(n, { maximumFractionDigits: 4 });
    const nameOf = (c) => c.label || c.sourceName || c.name;
    const rowsOf = async (id, limit) => { const datasets = D.require('data/datasets'); return { columns: await datasets.columns(id), rows: await datasets.query(id, { limit }) }; };
    const guessed = (at) => at.element >= 0 && (at.property >= 0 || !!(at.matrix && at.matrix.length));

    /** The app's own words for the classes, in the languages loaded, as more words to know a part by. @returns {Map<string, string>} */
    function classWords() {
      const out = new Map();
      for (const code of i18n.loaded()) for (const place of ['ai.change.cls.', 'meshifc.class.']) for (const key of i18n.keys(code)) {
        const cls = key.startsWith(place) ? key.slice(place.length) : ''; if (!/^Ifc(?!Rel|Property|Material|Project$|Task|Opening)[A-Za-z]+$/.test(cls)) continue;
        const word = sheet.fold(i18n.tIn(code, key)); if (word && !out.has(word)) out.set(word, cls);
      }
      return out;
    }
    /** A rule in words. @param {any} r */
    function ruleText(r) {
      const factor = r.unit && sheet.KINDS[r.kind] && sheet.KINDS[r.kind].units ? sheet.KINDS[r.kind].units[r.unit] : 1; const unit = r.unit ? '\u00a0' + (UNITS[r.unit] || r.unit) : '';
      const n = (v) => (/^1:/.test(r.unit) ? r.unit : fmt(Number(((v - sheet.zeroOf(r.kind, r.unit)) / (factor || 1)).toPrecision(10))) + unit);
      if (r.form === 'exists') return t('reqsheet.rule.exists');
      if (r.said) return t('reqsheet.rule.' + r.said.form, { value: r.said.value });
      if (r.form === 'pattern') return t('reqsheet.rule.pattern', { pattern: r.pattern });
      if (r.form === 'range') return t('reqsheet.rule.range', { min: n(r.min), max: n(r.max) });
      if (r.form !== 'values') return t('reqsheet.rule.' + r.form, { value: n(r[r.form]) });
      const list = r.values.map((v) => (r.kind === 'bool' ? t(v === 'true' ? 'common.yes' : 'common.no') : sheet.KINDS[r.kind].units ? n(Number(v)) : v));
      return list.length > 1 ? t('reqsheet.rule.values', { list: list.slice(0, -1).join(', '), last: list[list.length - 1] }) : list[0];
    }
    /** What a row was read as: one line for each class. @param {any} x @returns {string[]} */
    function readAs(x) {
      return x.requires.map((q, i) => {
        const c = x.classes[i]; const where = c.filter.map((f) => `${f.name} = ${t(f.value ? 'common.yes' : 'common.no')}`).concat(c.where ? [t('reqsheet.where.said', c.where)] : []).join(', ');
        const what = q.type === 'property' ? `${q.set}.${q.name}` : t('reqsheet.what.' + q.type, { name: q.name });
        return `${c.name}${c.predefined ? '.' + c.predefined : ''}${where ? ` (${where})` : ''}: ${what}, ${ruleText(q.rule)}`;
      });
    }

    /**
     * The card of a table whose columns look like requirements; `found` is told whether it does.
     * @param {any} ctx @param {any} ds @param {(yes: boolean) => void} found
     */
    function card(ctx, ds, found) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'requirement-sheet' }); el.hidden = true;
      rowsOf(ds.id, sheet.LIMITS.sample).then(({ columns, rows }) => {
        const yes = guessed(sheet.guess(columns.map(nameOf), rows)); found(yes); if (!yes) return; el.hidden = false;
        replace(el, h('h3', { text: t('reqsheet.title') }), h('p', { class: 'dm-help', text: t('reqsheet.card') }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('reqsheet.open'), icon: 'list-checks', size: 'sm', title: t('reqsheet.open.tip'), 'data-reqsheet-open': '', onClick: () => dialog(ctx, ds) })));
      }).catch((err) => { D.log('requirement-sheet', err); found(false); });
      return el;
    }

    /**
     * The dialog. @param {any} ctx @param {any} ds the table
     * @returns {Promise<any>} the dataset of the IDS, or null
     */
    async function dialog(ctx, ds) {
      const body = h('div', { class: 'dm-stack-sm', 'data-reqsheet': '' }); const extra = classWords();
      const s = { at: /** @type {any} */ ({}), tables: /** @type {any} */ (null), columns: /** @type {any[]} */ ([]), rows: /** @type {any[][]} */ ([]), list: /** @type {any[]} */ ([]), title: ds.name, error: '', reading: false, refused: /** @type {any} */ (null), draft: /** @type {any} */ (null), editing: '', shown: /** @type {Record<string, number>} */ ({}), folded: /** @type {Record<string, boolean>} */ ({}) };
      const again = () => { s.list = guessed(s.at) ? sheet.read(s.rows, s.at, s.tables, extra, s.columns.map(nameOf)) : []; s.editing = ''; };
      const reading = (async () => {
        const [tables, got] = await Promise.all([D.require('data/ids-lint').tables(), rowsOf(ds.id, sheet.LIMITS.rows)]);
        s.tables = tables; s.columns = got.columns; s.rows = got.rows; s.at = sheet.guess(s.columns.map(nameOf), s.rows); again();
      })().catch((err) => { s.error = words(err); }).then(() => draw());
      /** The classes whose standard sets have not been read. @param {any[]} list rows */
      const unread = (list) => Array.from(new Set(list.flatMap((x) => x.classes.map(sheet.standardKey)))).filter((k) => !sheet.kept[k]);
      /** Whether the standard's sets may tell what a row's property is: unknown, without a place, or a name the app does not know in a set of the standard (J169). @param {any} x */
      const toLookUp = (x) => (x.state === 'none' ? ['property', 'place', 'setname'].includes(x.why) : x.notes.includes('setname'));
      /** Read the standard's sets for the classes of the sheet, and the rows without a property once more. @param {string} [at] the row to come back to */
      async function lookUp(more = /** @type {any[]} */ ([]), at = '') {
        if (s.reading) return; s.reading = true; s.refused = null; draw(at);
        try {
          await sheet.standard(unread(s.list.concat(more)));
          for (const x of s.list) if (toLookUp(x) && !x.edited) { const got = sheet.readRow(x.texts, s.tables, { extra, cell: x.cell, noValue: !x.cell && !(s.at.value >= 0) }); Object.assign(x, got, { on: got.state === 'ok' }); }
        } catch (err) { s.refused = err; D.log('requirement-sheet', err); }
        if (s.at.matrix) {
          // A heading may name a property of the sets just read: its cells join, and what the person has changed stands.
          const had = new Map(s.list.map((x) => [x.key, x])); s.at.matrix = sheet.matrixOf(s.columns.map(nameOf), s.at.element); const editing = s.editing; again(); s.editing = editing; s.list = s.list.map((x) => had.get(x.key) || x);
        }
        s.reading = false; draw(at);
      }
      /** The way to the standard's sets: the button, what is going on, and what went wrong. @param {any[]} list @param {string} [at] @param {() => void} [keep] called first */
      const lookUpRow = (list, at = '', keep = () => {}) => (!unread(list).length ? null : h('div', { class: 'dm-stack-xs', 'data-reqsheet-lookup': '' },
        s.reading ? h('dm-progress', { indeterminate: true, label: t('reqsheet.standard.reading') }) : h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('reqsheet.standard'), icon: 'search', size: 'sm', title: t('reqsheet.standard.tip'), 'data-reqsheet-standard': '', onClick: () => { keep(); void lookUp(list, at); } }), s.refused ? consentWay.button(s.refused, () => { keep(); return lookUp(list, at); }) : null),
        s.refused ? h('p', { class: 'dm-error dm-small', role: 'alert', text: words(s.refused) }) : null));
      const field = (key, texts) => { const x = /** @type {any} */ (h('dm-input', { label: t('reqsheet.col.' + key), 'data-reqsheet-edit': key })); x.value = texts[key]; return x; };

      /** The four texts of a row, read again as they are changed. */
      function editor(x) {
        const texts = Object.assign({}, x.texts); if (texts.set) { texts.property = `${texts.set}.${texts.property}`; texts.set = ''; } let now = x;
        const again1 = () => { now = Object.assign({}, x, { texts: Object.assign({}, texts) }, sheet.readRow(texts, s.tables, { extra, cell: x.cell })); };
        // What was written before the standard's sets were read stands.
        if (s.draft) { Object.assign(texts, s.draft); again1(); }
        s.draft = null;
        const said = h('div', { class: 'dm-stack-xs', role: 'status', 'data-reqsheet-now': '' });
        const tell = () => replace(said, ...(now.state === 'none' ? [h('p', { class: 'dm-warn dm-small', text: t('reqsheet.why.' + now.why) })] : readAs(now).map((line) => h('p', { class: 'dm-small', text: line }))), ...notesOf(now), ...tellsOf(now)); const choice = h('div', { class: 'dm-stack-xs' });
        const inputs = ['element', 'property', 'value', 'unit'].map((key) => { const f = field(key, texts); f.addEventListener('input', () => { texts[key] = f.value; again1(); tell(); if (key === 'element') offer(); }); return f; });
        const narrow = whereRow(() => texts.where || (now.classes[0] || {}).where || null, () => now.left, (w) => { texts.where = w; again1(); tell(); });
        const offer = () => replace(choice, standardList(now, (name) => { texts.property = name; inputs[1].value = name; inputs[1].dispatchEvent(new Event('input', { bubbles: true })); }) || lookUpRow([now], x.key, () => { s.draft = texts; }));
        const done = () => { if (now !== x) { Object.assign(x, now, { on: now.state !== 'none', edited: true }); } s.editing = ''; draw(x.key); };
        tell(); offer();
        return h('div', { class: 'dm-stack-xs', 'data-reqsheet-editor': x.key }, h('div', { class: 'dm-row-wrap' }, inputs), h('p', { class: 'dm-help dm-xs', text: t('reqsheet.edit.help') }), narrow, choice, said,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('reqsheet.edit.done'), icon: 'check', size: 'sm', title: t('reqsheet.edit.done.tip'), 'data-reqsheet-done': '', onClick: done }), basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), size: 'sm', variant: 'ghost', onClick: () => { s.editing = ''; draw(x.key); } })));
      }
      /** What the part is narrowed by: an attribute of its elements and the words it holds (P-1150). @param {() => any} now @param {() => string} left the words that could not be used @param {(w: {attr: string, text: string}) => void} take */
      function whereRow(now, left, take) {
        const had = now(); const w = { attr: had ? had.attr : '', text: had ? had.text : '' };
        const text = /** @type {any} */ (h('dm-input', { label: t('reqsheet.where.text'), 'data-reqsheet-where-text': '' })); text.value = w.text; text.hidden = !w.attr; text.addEventListener('input', () => { w.text = text.value; take(Object.assign({}, w)); });
        const pick = basic.select(t('reqsheet.where'), [{ value: '', label: t('reqsheet.where.all') }].concat(sheet.WHERE.map((a) => ({ value: a, label: t('reqsheet.where.' + a) }))), w.attr, (v) => {
          w.attr = v; if (v && !w.text) { w.text = left().replace(/^(?:mot|i|till|på|av|för|to|in|of|for|on)\s+/, ''); text.value = w.text; }
          text.hidden = !v; take(Object.assign({}, w));
        }, { title: t('reqsheet.where.tip'), 'data-reqsheet-where': '' });
        return h('div', { class: 'dm-row-wrap' }, pick, text);
      }
      const notesOf = (x) => x.notes.map((n) => h('p', { class: 'dm-help dm-xs', 'data-reqsheet-note': n, text: t('reqsheet.note.' + n, { left: x.left, unit: x.requires.length ? UNITS[x.requires[0].rule.unit] || x.requires[0].rule.unit : '', set: x.requires.length ? x.requires[0].set : '', name: x.requires.length ? x.requires[0].name : '', list: (x.alts || []).slice(0, 4).join(', '), room: ((x.classes.find((c) => c.where) || {}).where || {}).text || '' }) }));
      const tellsOf = (x) => (x.state === 'none' ? [] : x.tells).map((n) => h('p', { class: 'dm-help dm-xs', 'data-reqsheet-tell': n.key, text: t('reqsheet.tell.' + n.key, { what: n.what }) }));
      /** The standard's properties of the row's class to choose among, when its sets have been read. @param {any} x @param {(name: string) => void} take */
      function standardList(x, take) {
        const c = x.classes[0]; const sets = c && sheet.kept[sheet.standardKey(c)]; if (!sets || !Object.keys(sets).length) return null;
        const options = Object.keys(sets).sort().flatMap((set) => Object.keys(sets[set]).sort().map((name) => ({ value: `${set}.${name}`, label: `${name} (${set})` })));
        return basic.select(t('reqsheet.standard.pick', { cls: c.name }), [{ value: '', label: t('reqsheet.standard.none') }].concat(options), '', (v) => { if (v) take(v); }, { title: t('reqsheet.standard.pick.tip'), 'data-reqsheet-pick': '' });
      }
      function row(x) {
        const source = [t('reqsheet.row', { n: x.row }), x.texts.element, x.texts.set, x.texts.property, x.texts.value, x.texts.unit].filter(Boolean).join(' · ');
        const lines = x.state === 'none' ? [] : readAs(x); let first;
        if (lines.length) { const sw = /** @type {any} */ (h('dm-switch', { label: lines[0], title: t('reqsheet.use.tip'), 'data-reqsheet-use': '' })); sw.checked = x.on; sw.addEventListener('change', () => { x.on = !!sw.checked; count(); }); first = sw; } else first = h('strong', { class: 'dm-small', text: t('reqsheet.why.' + x.why) });
        return h('li', { class: 'dm-stack-xs', 'data-reqsheet-row': x.key, 'data-state': x.state },
          h('div', { class: 'dm-row' }, h('div', { class: 'dm-grow dm-stack-xs' }, first, lines.slice(1).map((l) => h('p', { class: 'dm-small', text: l })), h('p', { class: 'dm-help dm-xs', text: source }), ...(s.editing === x.key ? [] : [...notesOf(x), ...tellsOf(x)])),
            s.editing === x.key ? null : basic.button({ label: t('reqsheet.edit'), icon: 'pencil', size: 'sm', variant: 'ghost', title: t('reqsheet.edit.tip'), 'data-reqsheet-fix': x.key, onClick: () => { s.editing = x.key; draw(x.key); } })),
          s.editing === x.key ? editor(x) : null);
      }
      function section(state) {
        const list = s.list.filter((x) => x.state === state); if (!list.length) return null; const most = s.shown[state] || SHOWN;
        const attrs = Object.assign({ heading: t('reqsheet.state.' + state), count: i18n.formatNumber(list.length), tip: t('reqsheet.state.' + state + '.tip'), 'data-reqsheet-state': state }, (s.folded[state] === undefined ? state === 'ok' && s.list.length > 8 && s.list.some((x) => x.state !== 'ok') : s.folded[state]) ? { closed: '' } : {});
        const all = state === 'check' ? basic.button({ label: t('reqsheet.all'), icon: 'check', size: 'sm', variant: 'ghost', title: t('reqsheet.all.tip'), 'data-reqsheet-all': '', onClick: () => { for (const x of list) x.on = true; draw(); } }) : null;
        const way = list.some(toLookUp) ? lookUpRow(list.filter(toLookUp)) : null;
        const box = h('dm-collapsible', attrs, way, all ? h('div', { class: 'dm-row-wrap' }, all) : null, h('ul', { class: 'dm-stack-sm' }, list.slice(0, most).map(row)),
          list.length > most ? basic.button({ title: t('tip.more'), label: t('reqsheet.show', { n: list.length - most }), size: 'sm', variant: 'ghost', onClick: () => { s.shown[state] = most + 200; draw(); } }) : null);
        box.addEventListener('toggle', (ev) => { const d = /** @type {any} */ (ev.target); if (d && typeof d.open === 'boolean') s.folded[state] = !d.open; }, true);
        return box;
      }
      const tally = h('p', { class: 'dm-small', role: 'status', 'data-reqsheet-count': '' });
      function count() { const on = s.list.filter((x) => x.on).length; tally.setAttribute('data-reqsheet-count', String(on)); tally.textContent = t('reqsheet.count', { n: on, all: i18n.formatNumber(s.list.length) }); }
      /** The columns of a matrix, and those that name nothing known. */
      function matrixLine() {
        if (!s.at.matrix) return null; const names = (list) => list.map((c) => nameOf(c)).join(', '); const others = s.columns.filter((_c, i) => i !== s.at.element && !s.at.matrix.includes(i));
        return h('div', { class: 'dm-stack-xs', 'data-reqsheet-matrix': String(s.at.matrix.length) }, h('p', { class: 'dm-small', text: t(s.at.matrix.length ? 'reqsheet.matrix' : 'reqsheet.matrix.none', { list: names(s.columns.filter((_c, i) => s.at.matrix.includes(i))) }) }),
          others.length ? h('p', { class: 'dm-help dm-xs', 'data-reqsheet-matrix-others': '', text: t('reqsheet.matrix.others', { list: names(others) }) }) : null,
          others.length ? lookUpRow(s.rows.map((r) => ({ classes: sheet.classesOf(String(r[s.at.element] ?? ''), s.tables, extra) }))) : null);
      }
      /** @param {string} [row] the row whose button or first field gets the focus */
      function draw(row) {
        if (!s.tables) { replace(body, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : h('dm-progress', { indeterminate: true, label: t('reqsheet.reading') })); return; }
        const pick = (role) => basic.select(t('reqsheet.col.' + role), [{ value: '-1', label: t('reqsheet.col.none') }].concat(role === 'property' ? [{ value: '-2', label: t('reqsheet.col.each') }] : [], s.columns.map((c, i) => ({ value: String(i), label: nameOf(c) }))), String(s.at[role]), (v) => { s.at[role] = Number(v); if (s.at.property === -2) s.at.matrix = sheet.matrixOf(s.columns.map(nameOf), s.at.element); else delete s.at.matrix; again(); draw(); }, { title: t(`reqsheet.col.${role}.tip`), 'data-reqsheet-col': role });
        const title = /** @type {any} */ (h('dm-input', { label: t('reqsheet.name'), 'data-reqsheet-title': '' })); title.value = s.title; title.addEventListener('input', () => { s.title = title.value; });
        count();
        replace(body, h('p', { class: 'dm-help dm-small', text: t('reqsheet.help') }), h('div', { class: 'dm-row-wrap' }, sheet.ROLES.filter((role) => !s.at.matrix || role === 'element' || role === 'property').map(pick)), matrixLine(),
          (ds.rowCount || 0) > sheet.LIMITS.rows ? h('p', { class: 'dm-warn dm-small', text: t('reqsheet.most', { n: i18n.formatNumber(sheet.LIMITS.rows) }) }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-reqsheet-error': '', text: s.error }) : null,
          s.list.length ? tally : h('p', { class: 'dm-help dm-small', 'data-reqsheet-empty': '', text: t(guessed(s.at) ? 'reqsheet.empty' : 'reqsheet.choose') }),
          section('check'), section('none'), section('ok'), title);
        if (row) { const x = /** @type {any} */ (body.querySelector(`[data-reqsheet-editor="${row}"] dm-input, [data-reqsheet-fix="${row}"]`)); const f = x && (x.querySelector('input, button') || x); if (f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'nearest' }); } }
      }
      draw(); void reading;
      for (;;) {
        const ok = await overlays.dialog.open({ title: t('reqsheet.title'), body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('reqsheet.make'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return null;
        await reading; s.error = '';
        try { return await write(ctx, ds, s); } catch (err) { s.error = words(err); draw(); }
      }
    }
    /** The approved rows as an IDS dataset and the others as a table. @param {any} ctx @param {any} ds @param {any} s */
    async function write(ctx, ds, s) {
      const title = s.title.trim() || ds.name;
      const out = sheet.make(s.list, s.tables, { title, describe: (rows) => t('reqsheet.from', { name: ds.name, rows: rows.slice(0, 20).join(', ') + (rows.length > 20 ? ' …' : '') }) });
      if (!out.xml) throw new Error(t('reqsheet.err.none'));
      const rest = s.list.filter((x) => !x.on || x.state === 'none'); let left = null;
      if (rest.length) {
        const col = (name, type = 'text') => ({ name, type });
        left = await D.require('data/datasets').create({ name: t('reqsheet.rest', { name: title }), description: t('reqsheet.rest.about', { name: ds.name }), columns: [col('rad', 'integer'), col('byggdel'), col('uppgift'), col('varde'), col('enhet'), col('varfor')],
          rows: rest.map((x) => [x.row, x.texts.element, [x.texts.set, x.texts.property].filter(Boolean).join('.'), x.texts.value, x.texts.unit, x.state === 'none' ? t('reqsheet.why.' + x.why) : t('reqsheet.why.notapproved')]), source: { kind: 'derived', from: [ds.id] } });
      }
      const meta = await D.require('io/import').run(new File([out.xml], title.replace(/[\\/:*?"<>|]+/g, '-') + '.ids', { type: 'application/xml' }), { format: 'ids' }, null, title);
      const said = t('reqsheet.done', { name: meta.name, n: s.list.length - rest.length }) + (left ? ' ' + t('reqsheet.done.rest', { n: rest.length, name: left.name }) : '');
      ctx.shell.log(said, 'ok');
      // The new file opens in Kontrollera, where the lint of the file stands first.
      ctx.store.set({ datasets: await D.require('data/datasets').list('all'), selectedId: meta.id }); await ctx.shell.activate('kontrollera');
      overlays.toast.show(said, Object.assign({ kind: left ? 'info' : 'ok' }, left ? { action: { label: t('reqsheet.rest.show'), onClick: () => ctx.store.set({ selectedId: left.id }) } } : {}));
      return meta;
    }
    return { card, dialog, readAs, classWords };
  });
})();
