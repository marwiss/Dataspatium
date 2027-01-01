// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Field collection on the computer: a dataset's columns and rules become a form for the phone (kept in `_meta.field`), and
 * the rows that come back are added as a new version. Photos become an image collection with the rows' positions, so they
 * can be drawn on a map beside the table's own position columns. A package can arrive twice; rows are recognised by their
 * id. Only what the user has seen in the editor leaves the computer: columns, labels, choices and rules, and rows only when the form is to
 * have them (`form.prefill`), whose personal data the person then decides about (`look`).
 * Several phones may collect into one table (IB-17): each row the computer has updated keeps how many times and from which phone
 * (`_meta.field.changes`), a row sent to a phone carries that count (`base`), and a change from a phone that had not seen another
 * phone's later change is kept as a conflict for the person to choose (`_meta.field.conflicts`) instead of being lost or overwriting.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/field-collect', ['data/datasets', 'data/rules', 'data/field-form', 'data/operations', 'data/dataset-files', 'data/types', 'viz/leaflet'],
    (datasets, rules, fieldForm, ops, dsFiles, types, leaflet) => {
      const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
      const SYSTEM = new Set([fieldForm.ID_COLUMN, 'noggrannhet_m', 'foto', 'insamlad', 'insamlad_av'].concat(fieldForm.PLACE_COLUMNS.map((c) => c[0])));
      const LONG_TEXT = /anteckn|kommentar|beskriv|notering|note|comment|descr/i;
      const KNOWN_TYPES = ['text', 'integer', 'number', 'date', 'datetime', 'boolean'];
      /** Rules about the whole table cannot say anything about one row; a reference rule needs another dataset. */
      const ON_COMPUTER = new Set(['completeness', 'reference']);

      const labelOf = (option) => (option.label === undefined || option.label === null || option.label === '' ? String(option.value) : String(option.label));

      /** The field a column gives by default; value labels become the choices. */
      function fieldFromColumn(column) {
        const labels = column.valueLabels && Array.isArray(column.valueLabels.labels) ? column.valueLabels.labels : [];
        return {
          name: column.name, label: column.label || column.name, description: column.description || '',
          type: KNOWN_TYPES.includes(column.type) ? column.type : 'text',
          include: true, required: false, sticky: false, long: column.type === 'text' && LONG_TEXT.test(column.name),
          options: labels.map((pair) => ({ value: pair[0], label: pair[1] })),
        };
      }
      function collectable(columns) {
        const geometry = leaflet.geometryColumn(columns);
        const coordinates = leaflet.coordinateColumns(columns);
        const position = coordinates ? [coordinates.lat, coordinates.lon] : [];
        return columns.filter((c) => !SYSTEM.has(c.name) && c.name !== geometry && !position.includes(c.name));
      }
      /** @param {any} handle @returns {any} the form a dataset starts from */
      function defaultForm(handle) {
        const coordinates = leaflet.coordinateColumns(handle.columns);
        return {
          id: fieldForm.newId('form'), datasetId: handle.meta.id, datasetName: handle.meta.name, title: handle.meta.name, instructions: '',
          position: 'optional', photo: 'optional', photoTime: false, maxPhotos: 5, photoMaxSide: 2048,
          positionColumns: coordinates ? { lat: coordinates.lat, lon: coordinates.lon } : { lat: 'lat', lon: 'lon' },
          fields: collectable(handle.columns).map(fieldFromColumn),
        };
      }
      /**
       * The dataset's form, kept in step with its columns: a new column joins the form switched off, a removed one leaves.
       * @param {string} id @returns {Promise<any>}
       */
      async function formFor(id) {
        const handle = await datasets.ensureOpen(id);
        const stored = handle.meta.field && handle.meta.field.form;
        if (!stored) return defaultForm(handle);
        const columns = collectable(handle.columns);
        const known = new Map(stored.fields.map((f) => [f.name, f]));
        const fields = columns.map((c) => Object.assign({}, known.get(c.name) || Object.assign(fieldFromColumn(c), { include: false }), { type: KNOWN_TYPES.includes(c.type) ? c.type : 'text' }));
        return Object.assign({}, stored, { datasetId: id, datasetName: handle.meta.name, fields });
      }
      async function persist(handle) {
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['field', JSON.stringify(handle.meta.field || {})]);
        await datasets.save(handle.meta.id);
      }
      /** @param {string} id @param {any} form */
      async function save(id, form) {
        const handle = await datasets.ensureOpen(id);
        handle.meta.field = Object.assign({}, handle.meta.field, { form: Object.assign({}, form, { datasetId: id, datasetName: handle.meta.name }) });
        await persist(handle);
        return handle.meta.field.form;
      }
      const ruleColumns = (rule) => Array.from(new Set([rule.column, rule.column2].concat(rule.columns || []).filter(Boolean)));

      /**
       * What the phone gets: the chosen fields and the rules it can check itself. The rest is listed in `leftToComputer`.
       * @param {string} id @param {any} form @returns {Promise<any>}
       */
      async function compile(id, form) {
        const handle = await datasets.ensureOpen(id);
        const fields = form.fields.filter((f) => f.include !== false).map((f) => {
          const copy = Object.assign({}, f);
          delete copy.include;
          copy.options = (f.options || []).map((o) => ({ value: o.value, label: labelOf(o) }));
          return copy;
        });
        const base = Object.assign({}, form, { datasetId: id, datasetName: handle.meta.name, fields, compiledAt: new Date().toISOString() });
        const names = new Set(fields.map((f) => f.name).concat(fieldForm.systemColumns(base).map((c) => c.name)));
        const compiled = []; const left = [];
        for (const rule of await rules.list(id)) {
          const text = rules.describe(rule, D.require('data/column-names').readerOf(handle.columns, handle.meta));
          const columns = ruleColumns(rule);
          if (ON_COMPUTER.has(rule.type) || columns.some((c) => !names.has(c))) { left.push(text); continue; }
          const field = fields.find((f) => f.name === rule.column);
          if (rule.type === 'notnull') { if (field) field.required = true; continue; }
          if (rule.type === 'inset' && field && !field.options.length) field.options = rules.splitValues(rule.values).map((v) => ({ value: v, label: v }));
          // One that takes too long here would hold the phone too: it is tried on the computer, where it is told of.
          let ready = null; try { ready = await rules.prepare(rule, handle); } catch (/** @type {any} */ err) { if (err.code !== 'slow') throw err; left.push(text); continue; }
          const v = rules.violation(rule, handle.columns, ready);
          compiled.push({ id: rule.id, text, columns, sql: v.sql, params: v.params });
        }
        return Object.assign(base, { rules: compiled, leftToComputer: left });
      }
      /** A time of the table's, which stands in UTC, as the instant the phone shows on its own clock. @param {any} v @returns {string|null} */
      const instantOf = (v) => { const s = String(v || '').trim(); return !s ? null : /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(s) ? s.replace(' ', 'T') + 'Z' : s; };
      /** At most this many of the table's rows go to the phone with a form (`form.prefill`). */
      const PREFILL_MAX = 2000;
      /**
       * The table's rows for the phone to complete (`form.prefill`): each with its id in falt_id, its values in the form's fields
       * and its position. A row without an id gets one here (logged), so that the phone's answer comes back to the same row.
       * @param {string} id @param {any} form compiled @returns {Promise<any[]>}
       */
      async function prefillRows(id, form) {
        const handle = await datasets.ensureOpen(id);
        await ensureColumns(handle, form);
        const idCol = q(fieldForm.ID_COLUMN);
        const missing = await handle.engine.exec(`select rowid from data where ${idCol} is null or ${idCol} = '' limit ${PREFILL_MAX}`);
        const rowids = missing[0] ? missing[0].values.map((r) => r[0]) : [];
        for (const rowid of rowids) await handle.engine.run(`update data set ${idCol} = ? where rowid = ?`, [fieldForm.newId('rad'), rowid]);
        if (rowids.length) { await datasets.appendLog(handle, 'field', { ids: rowids.length }); await datasets.save(id); }
        const p = fieldForm.positionNames(form);
        const withPos = form.position !== 'off' && handle.columns.some((c) => c.name === p.lat) && handle.columns.some((c) => c.name === p.lon);
        const names = form.fields.map((f) => f.name).filter((n) => handle.columns.some((c) => c.name === n));
        const cols = [fieldForm.ID_COLUMN].concat(names, withPos ? [p.lat, p.lon] : [], handle.columns.some((c) => c.name === 'insamlad') ? ['insamlad'] : []);
        const res = await handle.engine.exec(`select ${cols.map(q).join(', ')} from data where ${idCol} is not null and ${idCol} != '' order by rowid limit ${PREFILL_MAX}`);
        const changes = (handle.meta.field && handle.meta.field.changes) || {};
        return (res[0] ? res[0].values : []).map((r) => {
          const at = (n) => r[cols.indexOf(n)];
          const change = changes[String(at(fieldForm.ID_COLUMN))];
          const values = {};
          for (const n of names) { const v = at(n); if (v !== null && v !== undefined) values[n] = v; }
          const lat = withPos ? Number(at(p.lat)) : NaN; const lon = withPos ? Number(at(p.lon)) : NaN;
          return { id: String(at(fieldForm.ID_COLUMN)), createdAt: cols.includes('insamlad') ? instantOf(at('insamlad')) : null, values, position: withPos && at(p.lat) !== null && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null, photos: [], prefilled: true, base: change ? change.n : 0 };
        });
      }
      /**
       * What would go to the phone, read without touching the dataset (K38, K40): the form as it is compiled, and with `form.prefill` how
       * many of the table's rows, the fields among them that hold personal data, and the columns that the rows need to come back.
       * @param {string} id @param {any} form @returns {Promise<{form: any, rows: number, total: number, positions: boolean, personal: Array<{column: string, kind: string, n: number, start: string}>, adds: string[]}>}
       */
      async function look(id, form) {
        const compiled = await compile(id, form); const handle = await datasets.ensureOpen(id);
        const out = { form: compiled, rows: 0, total: 0, positions: false, personal: /** @type {any[]} */ ([]), adds: /** @type {string[]} */ ([]) };
        if (!form.prefill) return out;
        const have = (n) => handle.columns.some((c) => c.name === n);
        const count = async (sql) => { const r = await handle.engine.exec(sql); return Number(r[0] && r[0].values[0] ? r[0].values[0][0] : 0) || 0; };
        out.total = await count('select count(*) from data'); out.rows = Math.min(PREFILL_MAX, out.total);
        const p = fieldForm.positionNames(compiled);
        if (form.position !== 'off' && have(p.lat) && have(p.lon)) out.positions = !!(await count(`select count(*) from data where ${q(p.lat)} is not null and ${q(p.lon)} is not null`));
        out.adds = compiled.fields.concat(fieldForm.systemColumns(compiled)).map((c) => c.name).filter((n) => !have(n));
        const names = compiled.fields.map((f) => f.name).filter(have); const shareScan = await D.ensure(['share'], () => D.require('data/share-scan'));
        for (const f of await shareScan.columnFindings(id)) if (names.includes(f.column) && f.kind !== 'position') out.personal.push({ column: f.column, kind: f.kind, n: 0, start: shareScan.columnChoices(f).start === 'keep' ? 'keep' : 'drop' });
        for (const n of names) {
          if (out.personal.some((x) => x.column === n) || handle.columns.find((c) => c.name === n).type !== 'text') continue;
          const hits = await count(`select count(*) from data where dm_has_personal(${q(n)}) = 1`);
          if (hits) out.personal.push({ column: n, kind: 'text', n: hits, start: 'drop' });
        }
        return out;
      }
      /**
       * The form as it leaves. Only now are the columns the rows need added (once the person has approved, K38). `leave` names fields that
       * stay at home: they are in neither the form nor its rows, and a row that comes back leaves them as they are.
       * @param {string} id @param {any} form @param {{leave?: string[]}} [o] @returns {Promise<{blob: Blob, name: string, form: any}>}
       */
      async function packageForm(id, form, o = {}) {
        await save(id, form);
        const leave = new Set(o.leave || []);
        const compiled = await compile(id, leave.size ? Object.assign({}, form, { fields: form.fields.map((f) => (leave.has(f.name) ? Object.assign({}, f, { include: false }) : f)) }) : form);
        if (form.prefill) compiled.prefilled = await prefillRows(id, compiled);
        // What the phone's rows are told apart with; it goes with the form to the phone and never with what comes back (data/field-form sealOf).
        const handle = await datasets.ensureOpen(id);
        if (!handle.meta.field.key) { handle.meta.field.key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join(''); await persist(handle); }
        compiled.key = handle.meta.field.key;
        return Object.assign(await fieldForm.packForm(compiled), { form: compiled });
      }

      /**
       * Columns from one per line: "name" or "name: type". Type names are the UI's or the internal ones, so "antal: heltal" and
       * "antal: integer" mean the same; the names are cleaned as an import cleans them. Empty lines are left out.
       * @param {string} text @returns {Array<{name: string, type: string}>}
       */
      function parseColumns(text) {
        const names = new Map(KNOWN_TYPES.flatMap((type) => [[type, type], [D.t('type.' + type).toLowerCase(), type]]));
        const columns = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
          const at = line.lastIndexOf(':');
          const typeName = at > 0 ? line.slice(at + 1).trim().toLowerCase() : '';
          const known = at > 0 && names.has(typeName);
          return { name: known ? line.slice(0, at).trim() : line, type: known ? names.get(typeName) : 'text' };
        });
        const cleaned = types.cleanColumnNames(columns.map((c) => c.name));
        return columns.map((c, i) => ({ name: cleaned[i], type: c.type }));
      }
      /**
       * Refuses a line whose last part is no known type ("antal: hltal"), which would be a text column named after the whole line.
       * @param {string} text
       */
      function checkTypes(text) {
        const names = new Set(KNOWN_TYPES.flatMap((type) => [type, D.t('type.' + type).toLowerCase()]));
        for (const line of String(text || '').split('\n').map((x) => x.trim()).filter(Boolean)) {
          const at = line.lastIndexOf(':');
          if (at > 0 && !names.has(line.slice(at + 1).trim().toLowerCase())) throw new Error(D.t('field.err.type', { line, types: KNOWN_TYPES.map((type) => D.inline(D.t('type.' + type))).join(', ') }));
        }
      }
      /**
       * An empty dataset to collect into (or to fill in by hand, Inhämta's Ny tabell), from one column per line (parseColumns).
       * @param {string} name @param {string} text @param {{source?: any, description?: string}} [options] @returns {Promise<any>}
       */
      async function createEmpty(name, text, options = {}) {
        checkTypes(text);
        const columns = parseColumns(text);
        if (!columns.length) throw new Error(D.t('field.err.nocolumns'));
        return datasets.create({ name, columns, rows: [], source: options.source || null, description: options.description || '' });
      }

      /**
       * What a package of rows would do: which dataset it belongs to, which rows are new, what they bring.
       * @param {{manifest: any, entries: Record<string, Uint8Array>}} pack @returns {Promise<any>}
       */
      async function plan(pack) {
        const m = pack.manifest;
        let target = await datasets.get(m.datasetId);
        if (!target) target = (await datasets.list()).find((d) => d.name === m.datasetName) || null;
        const seen = new Set();
        let missing = [];
        // A row the phone changed after it was sent, or a prefilled row filled in, comes back with a higher revision than the one
        // the table has: it updates its row instead of being skipped.
        let revisions = {}; let changes = {}; let received = {}; let current = new Map(); /** @type {any} */ let seal = null;
        if (target) {
          const handle = await datasets.ensureOpen(target.id);
          if (handle.columns.some((c) => c.name === fieldForm.ID_COLUMN)) {
            const res = await handle.engine.exec(`select ${q(fieldForm.ID_COLUMN)} from data where ${q(fieldForm.ID_COLUMN)} is not null`);
            for (const row of (res[0] ? res[0].values : [])) seen.add(String(row[0]));
          }
          revisions = (handle.meta.field && handle.meta.field.revisions) || {};
          changes = (handle.meta.field && handle.meta.field.changes) || {};
          missing = m.form.fields.filter((f) => !handle.columns.some((c) => c.name === f.name)).map((f) => f.name);
          received = (handle.meta.field && handle.meta.field.received) || {};
          // The memory of a phone is read with this table's own key, or not at all.
          if (m.mark) { const own = await fieldForm.sealOf(handle.meta.field && handle.meta.field.key); if (own && (await own('mark')) === m.mark) seal = own; }
          current = await valuesOf(handle, m, (m.rows || []).filter((r) => r.was || (changes[String(r.id)] && changes[String(r.id)].device !== (m.device || ''))));
        }
        const rows = (m.rows || []).filter((r) => !seen.has(String(r.id)));
        const updates = []; const conflicts = [];
        for (const r of (m.rows || []).filter((x) => seen.has(String(x.id)) && (Number(x.revision) || 0) > 0)) {
          const id = String(r.id);
          const change = changes[id]; const told = received[id] || [];
          // The phone says what it had been given: each value is compared with that, and with what the table says now (P-2595).
          const base = (seal && Array.isArray(r.was) ? r.was : []).filter((w) => !w.stamp || told.includes(w.stamp)).pop();
          if (base) {
            const late = change && change.device === (m.device || '') && (Number(r.revision) || 0) <= (Number(revisions[id]) || 0) && !base.stamp;
            if (late || told.includes(fieldForm.stampOf(r))) continue;
            const part = await compared(m, r, base, current.get(id) || {}, seal);
            if (Object.keys(part.write).length) updates.push(Object.assign({}, r, { write: part.write, said: part.said }));
            if (Object.keys(part.clash).length) conflicts.push(Object.assign({}, r, { values: part.clash, said: part.said }));
            continue;
          }
          // Another phone changed the row after this one got it: the table keeps its values, and this phone's differing ones wait.
          if (change && change.device !== (m.device || '') && (Number(r.base) || 0) < change.n) {
            if (differs(m, r, current.get(id))) conflicts.push(r);
          } else if (change && change.device !== (m.device || '')) updates.push(r);
          else if ((Number(r.revision) || 0) > (Number(revisions[id]) || 0)) updates.push(r);
        }
        const known = new Set(rows.concat(updates, conflicts).map((r) => String(r.id)));
        const photos = rows.concat(updates).flatMap((r) => (r.photos || []).filter((p) => pack.entries[fieldForm.PHOTO_DIR + p.name]));
        return {
          pack, manifest: m, target, rows, updates, conflicts, missing, photos, touched: known.size, duplicates: (m.rows || []).length - known.size,
          positions: rows.filter((r) => r.position).length, flagged: rows.filter((r) => r.warnings && r.warnings.length).length,
        };
      }

      /** The table's values in the columns a package has, for some of its rows, by row id. */
      async function valuesOf(handle, m, list) {
        const out = new Map();
        const names = fieldForm.toTable(m, []).columns.filter((n) => n !== fieldForm.ID_COLUMN && handle.columns.some((c) => c.name === n));
        if (!list.length || !names.length) return out;
        const ids = list.map((r) => String(r.id));
        const res = await handle.engine.exec(`select ${[fieldForm.ID_COLUMN].concat(names).map(q).join(', ')} from data where ${q(fieldForm.ID_COLUMN)} in (${ids.map(() => '?').join(', ')})`, ids);
        for (const row of (res[0] ? res[0].values : [])) out.set(String(row[0]), Object.fromEntries(names.map((n, i) => [n, row[i + 1]])));
        return out;
      }
      /** True when a phone's row says something else than the table's values (compared as the table would store them). */
      function differs(m, row, have) {
        if (!have) return true;
        const said = cellsOf(m, row);
        return m.form.fields.some((f) => f.name in have && !same(said[f.name], have[f.name]));
      }
      /** A row's cells by column. */
      const cellsOf = (m, row) => { const table = fieldForm.toTable(m, [row]); return Object.fromEntries(table.columns.map((n, i) => [n, table.rows[0][i]])); };
      /** True for two values the table would store alike. @param {any} a @param {any} b */
      const same = (a, b) => fieldForm.canon(a) === fieldForm.canon(b);
      /**
       * A changed row against what the phone had been given and what the table says now (P-2595): what the phone did not change stays as
       * the table has it, a change of a value nobody else has touched is written, and one of a value changed here too waits for a choice.
       * @param {any} m @param {any} row @param {any} base what the phone had been given, sealed (data/field-form) @param {Record<string, any>} have the table's @param {(text: string) => Promise<string>} seal
       * @returns {Promise<{write: Record<string, any>, clash: Record<string, any>, said: string[]}>} said: the columns the phone has spoken of
       */
      async function compared(m, row, base, have, seal) {
        const phone = cellsOf(m, row); const sums = base.sums || {}; /** @type {Record<string, boolean[]>} */ const kept = {};
        /** Whether the phone's value, and the table's, is the one the phone had been given. */
        for (const n of Object.keys(sums)) kept[n] = await Promise.all([phone[n], have[n]].map(async (v) => (await seal(fieldForm.cellText(row.id, n, v))) === sums[n]));
        const given = (/** @type {string} */ n, /** @type {number} */ whose) => !!(kept[n] && kept[n][whose]); const p = fieldForm.positionNames(m.form);
        /** @type {{write: Record<string, any>, clash: Record<string, any>, said: string[]}} */ const out = { write: {}, clash: {}, said: [] };
        const judge = (/** @type {string[]} */ names) => {
          if (names.every((n) => given(n, 0))) return '';
          out.said.push(...names);
          if (names.every((n) => same(phone[n], have[n]))) return '';
          const to = names.every((n) => given(n, 1)) ? 'write' : 'clash';
          for (const n of names) out[to][n] = phone[n];
          return to;
        };
        const alone = new Set([fieldForm.ID_COLUMN, 'insamlad', 'insamlad_av', 'foto', 'noggrannhet_m', p.lat, p.lon]);
        // A place is its two coordinates, and its accuracy goes with them.
        if (p.lat in phone && judge([p.lat, p.lon]) === 'write' && 'noggrannhet_m' in phone) out.write.noggrannhet_m = phone.noggrannhet_m;
        for (const n of Object.keys(phone)) if (!alone.has(n)) judge([n]);
        if ('foto' in phone && !given('foto', 0)) {
          // The photos the table has from elsewhere stay beside the phone's.
          const list = (v) => String(v || '').split('; ').filter(Boolean); const mine = list(phone.foto); const before = base.photos || []; const there = [];
          for (const n of list(have.foto)) if (!mine.includes(n) && !before.includes(await seal(fieldForm.cellText(row.id, '', n)))) there.push(n);
          const foto = there.concat(mine).join('; ') || null;
          if (!same(foto, have.foto)) out.write.foto = foto;
        }
        return out;
      }

      /** The columns a package needs that the dataset does not have yet. */
      async function ensureColumns(handle, form) {
        const wanted = form.fields.map((f) => ({ name: f.name, type: f.type, label: f.label })).concat(fieldForm.systemColumns(form).map((c) => ({ name: c.name, type: c.type, label: c.label || c.name })));
        const ctx = ops.makeContext(handle.engine, handle.columns);
        for (const col of wanted) {
          if (ctx.column(col.name)) continue;
          await handle.engine.run(`alter table data add column ${q(col.name)} ${types.sqlType(col.type)}`);
          ctx.addColumn(col);
        }
        if (ctx.columnsChanged) await datasets.writeColumns(handle, ctx.columns);
        // A table from before the time said which clock it stands in; a label the person wrote stays.
        const said = fieldForm.systemColumns(form).find((c) => c.name === 'insamlad');
        if (said && handle.columns.some((c) => c.name === 'insamlad' && (!c.label || c.label === c.name))) await datasets.writeColumns(handle, handle.columns.map((c) => (c.name === 'insamlad' ? Object.assign({}, c, { label: said.label }) : c)));
      }

      /** A phone's instant as the field table has it: in UTC, without the T and the Z. @param {any} v @returns {string|null} */
      const utcOf = (v) => (v ? String(v).replace(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?Z$/, '$1 $2') : null);
      /** A photo has its camera's own time, and one without it the row's: the column says that this one is in UTC. @param {any[]} columns */
      const photoColumns = (columns) => columns.map((c) => (c.name === 'datum' && (!c.label || c.label === c.name) ? Object.assign({}, c, { label: D.t('field.photo.utc') }) : c));
      /** One row per photo in the format of an image collection, with the position and time of the row it belongs to. */
      async function photoEntry(images, row, photo, bytes, device, original) {
        const file = new File([bytes], photo.name, { type: photo.type || 'image/jpeg' });
        const img = await images.readImage(file);
        const at = (name) => images.COLUMNS.findIndex((c) => c.name === name);
        const out = img.row.slice();
        if (out[at('datum')] === null || out[at('datum')] === undefined) out[at('datum')] = utcOf(row.createdAt);
        if (!out[at('kamera')] && device) out[at('kamera')] = device;
        if (row.position && (out[at('lon')] === null || out[at('lon')] === undefined)) { out[at('lon')] = row.position.lon; out[at('lat')] = row.position.lat; }
        return {
          row: out,
          files: [{ name: photo.name, kind: 'preview', type: img.preview.type, bytes: img.preview.bytes }, { name: photo.name, kind: 'thumb', type: img.thumb.type, bytes: img.thumb.bytes }]
            .concat(original ? [{ name: photo.name, kind: 'original', type: photo.type || 'image/jpeg', bytes }] : []),
        };
      }
      /**
       * The rows' photos as a new image collection, or added to the one earlier deliveries made. A row changed on the phone brings the photos
       * it had once more: those the collection has already, known by their names, stay as they are (G808).
       */
      async function addPhotos(result, handle, onProgress) {
        const { pack, manifest } = result;
        const rows = result.rows.concat(result.updates || []);
        if (!result.photos.length) return { id: (handle.meta.field && handle.meta.field.imagesId) || null, count: 0, skipped: [] };
        // The image importer loads with the group 'import' (src/boot.js) when a package brings photos.
        const images = await D.ensure(['import'], () => D.require('io/importers/images'));
        const device = manifest.device || '';
        // A photo placed in a model keeps its original beside the preview: its lens and full resolution go into the BCF issue (PLAN 13).
        const original = !!(manifest.form && (manifest.form.photoModel || manifest.form.controlPlan));
        // A collection in the trash is left there: the photos that come make a new one.
        const kept = handle.meta.field && handle.meta.field.imagesId ? await datasets.get(handle.meta.field.imagesId) : null; const existing = kept && !kept.trashed ? kept : null;
        const album = existing ? await datasets.ensureOpen(existing.id) : null;
        const have = new Set();
        if (album) { const r = await album.engine.exec(`select ${q('fil')} from data where ${q('fil')} is not null`); for (const row of (r[0] ? r[0].values : [])) have.add(String(row[0])); }
        const collected = []; const skipped = [];
        let index = 0; const total = result.photos.length;
        for (const row of rows) {
          for (const photo of row.photos || []) {
            const bytes = pack.entries[fieldForm.PHOTO_DIR + photo.name];
            if (!bytes || have.has(photo.name)) continue;
            have.add(photo.name);
            if (onProgress) onProgress({ index: index++, total });
            try { collected.push(await photoEntry(images, row, photo, bytes, device, original)); }
            catch (err) { D.log('field', 'photo not read', photo.name, err); skipped.push(photo.name); }
          }
        }
        if (!collected.length) return { id: (handle.meta.field && handle.meta.field.imagesId) || null, count: 0, skipped };
        const names = images.COLUMNS.map((c) => c.name);
        if (existing && album) {
          // Files without a row are what a delivery that was cut short left behind.
          if (await dsFiles.hasTable(album.engine)) for (const c of collected) await album.engine.run('delete from _files where name = ?', [c.files[0].name]);
          await dsFiles.put(album, collected.flatMap((c) => c.files));
          await album.engine.insertRows('data', names, collected.map((c) => c.row));
          album.meta.images = Object.assign({}, album.meta.images, { count: ((album.meta.images && album.meta.images.count) || 0) + collected.length });
          await album.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['images', JSON.stringify(album.meta.images)]);
          await datasets.writeColumns(album, photoColumns(album.columns));
          await datasets.refreshCounts(album);
          await datasets.save(existing.id);
          return { id: existing.id, count: collected.length, skipped };
        }
        const created = await dsFiles.createDataset({
          name: D.t('field.images.name', { name: handle.meta.name }), kind: 'images', columns: photoColumns(images.COLUMNS), rows: collected.map((c) => c.row),
          files: collected.flatMap((c) => c.files), source: { kind: 'field', format: 'images', formId: manifest.formId, device },
          meta: { images: { count: collected.length, preview: images.PREVIEW, thumb: images.THUMB, skipped } },
          importOptions: { format: 'images' },
        });
        return { id: created.id, count: collected.length, skipped };
      }

      /**
       * Add the new rows of a package: a version of the table as it was, the rows, the photos, and the rules run on the result.
       * @param {any} result from plan() @param {{name?: string, onProgress?: Function}} [options]
       * @returns {Promise<{datasetId: string, rows: number, skipped: number, photos: number, photosSkipped: string[], imagesId: string|null, broken: number}>}
       */
      async function apply(result, options = {}) {
        const m = result.manifest;
        let id = result.target ? result.target.id : null;
        if (!id) {
          const columns = m.form.fields.map((f) => ({ name: f.name, type: f.type, label: f.label })).concat(fieldForm.systemColumns(m.form));
          const created = await datasets.create({ name: options.name || m.datasetName || m.name, columns, rows: [] });
          id = created.id;
        }
        const handle = await datasets.ensureOpen(id);
        if (handle.meta.rowCount > 0) await datasets.snapshot(id, D.t('field.version.before', { device: m.device || '', date: D.require('ui/i18n').formatDateTime(new Date().toISOString()) }));
        await ensureColumns(handle, m.form);
        // The photos first: they are what may fail, and then no row has been changed (G808).
        const album = await addPhotos(result, handle, options.onProgress);
        if (album.id) handle.meta.field = Object.assign({}, handle.meta.field, { imagesId: album.id });
        const added = result.rows.length ? await datasets.appendRows(id, fieldForm.toTable(m, result.rows), { mode: 'append', dedupeKeys: [fieldForm.ID_COLUMN], decimal: 'point' }) : { rows: 0, skipped: 0 };
        // Rows changed on the phone: their values replace the row's, found by its id; who and when it was first collected stays.
        const updates = result.updates || [];
        const revisions = Object.assign({}, (handle.meta.field && handle.meta.field.revisions) || {});
        const changes = Object.assign({}, (handle.meta.field && handle.meta.field.changes) || {});
        if (updates.length) {
          const table = fieldForm.toTable(m, updates);
          const keep = new Set([fieldForm.ID_COLUMN, 'insamlad', 'insamlad_av']);
          const cols = table.columns.filter((c) => !keep.has(c) && handle.columns.some((x) => x.name === c));
          const typeOf = new Map(handle.columns.map((c) => [c.name, c.type]));
          for (let i = 0; i < updates.length; i++) {
            const write = updates[i].write; const mine = write ? cols.filter((c) => c in write) : cols;
            const values = mine.map((c) => { const v = write ? write[c] : table.rows[i][table.columns.indexOf(c)]; return typeOf.get(c) === 'boolean' && typeof v === 'boolean' ? (v ? 1 : 0) : v; });
            if (mine.length) await handle.engine.run(`update data set ${mine.map((c) => `${q(c)} = ?`).join(', ')} where ${q(fieldForm.ID_COLUMN)} = ?`, values.concat([String(updates[i].id)]));
            revisions[String(updates[i].id)] = Number(updates[i].revision) || 0;
            const was = changes[String(updates[i].id)];
            changes[String(updates[i].id)] = { n: (was ? was.n : 0) + 1, device: m.device || '' };
          }
          await datasets.appendLog(handle, 'field', { device: m.device || '', updated: updates.length });
        }
        const previous = handle.meta.field || {};
        // Which sendings of a row have come, so that the phone's memory of them is what its next change is compared with.
        const received = Object.assign({}, previous.received);
        for (const r of result.rows.concat(updates, result.conflicts || [])) { const stamp = fieldForm.stampOf(r); const had = received[String(r.id)] || []; if (stamp && !had.includes(stamp)) received[String(r.id)] = had.concat([stamp]).slice(-RECEIVED_MAX); }
        // A phone's changed row that conflicts with a change made here or on another phone waits, newest last, one per row and phone. What
        // the phone has not spoken of again goes on waiting as it was.
        const mine = (c, r) => String(r.id) === c.id && (m.device || '') === c.device; const clashes = result.conflicts || [];
        const older = (r) => { const c = (previous.conflicts || []).find((x) => mine(x, r)); return c && r.said ? Object.fromEntries(Object.entries(c.values || {}).filter(([n]) => !r.said.includes(n))) : {}; };
        const waiting = (previous.conflicts || []).filter((c) => !clashes.some((r) => mine(c, r)))
          .map((c) => { const r = updates.find((x) => x.said && mine(c, x)); return r ? Object.assign({}, c, { values: older(r) }) : c; }).filter((c) => Object.keys(c.values || {}).length)
          .concat(clashes.map((r) => ({ id: String(r.id), device: m.device || '', at: r.updatedAt || new Date().toISOString(), values: Object.assign(older(r), r.values), base: Number(r.base) || 0 })))
          .slice(-CONFLICTS_MAX);
        handle.meta.field = Object.assign({}, previous, {
          revisions, changes, received, conflicts: waiting,
          imagesId: album.id || previous.imagesId || null,
          imports: (previous.imports || []).concat([{ at: new Date().toISOString(), device: m.device || '', rows: added.rows, updated: updates.length, conflicts: (result.conflicts || []).length, skipped: added.skipped + result.duplicates, photos: album.count }]).slice(-50),
        });
        await persist(handle);
        await datasets.appendLog(handle, 'field', { device: m.device || '', rows: added.rows, photos: album.count, flagged: result.flagged });
        const list = await rules.list(id);
        const check = list.length ? await rules.run(id, list) : null;
        await datasets.save(id);
        return { datasetId: id, rows: added.rows, updated: updates.length, conflicts: (result.conflicts || []).length, skipped: added.skipped + result.duplicates, photos: album.count, photosSkipped: album.skipped, imagesId: album.id, broken: check ? check.summary.failed : 0 };
      }

      /** At most this many conflicts wait in a dataset; the oldest go first. */
      const CONFLICTS_MAX = 200;
      /** At most this many sendings are remembered of a row. */
      const RECEIVED_MAX = 20;
      /** The columns that are the app's own in a conflict: the photo's place in the model may be chosen as any value may. */
      const FIXED = new Set([...SYSTEM].filter((n) => !fieldForm.PLACE_COLUMNS.some((c) => c[0] === n)));
      /**
       * The conflicts that wait, in what a person recognises: the row by its place in the table and its first text, and each value that
       * differs, the phone's and the table's (P-2608). @param {string} id dataset
       * @returns {Promise<Array<{id: string, device: string, at: string, row: number|null, name: string, values: Array<{label: string, type: string, phone: any, table: any}>}>>}
       *   `row` null when the row is gone; a value that is one of the field's choices is given as its label
       */
      async function conflictsOf(id) {
        const handle = await datasets.ensureOpen(id); const field = handle.meta.field || {}; const list = field.conflicts || [];
        if (!list.length) return [];
        const own = handle.columns.filter((c) => !FIXED.has(c.name)); const idCol = q(fieldForm.ID_COLUMN);
        const choices = new Map(((field.form && field.form.fields) || []).map((f) => [f.name, new Map((f.options || []).map((o) => [String(o.value), labelOf(o)]))]));
        const names = new Map(((field.form && field.form.fields) || []).map((f) => [f.name, f.label]));
        const said = (c, v) => { const known = v === null || v === undefined ? undefined : (choices.get(c.name) || new Map()).get(String(v)); return known === undefined ? v : known; };
        const out = [];
        for (const c of list) {
          const r = await handle.engine.exec(`select (select count(*) from data d where d.rowid <= data.rowid), ${own.map((x) => q(x.name)).join(', ') || 'null'} from data where ${idCol} = ? limit 1`, [c.id]);
          const got = r[0] && r[0].values[0] ? r[0].values[0] : null; const have = new Map(own.map((x, i) => [x.name, got ? got[i + 1] : null]));
          const first = own.find((x) => x.type === 'text' && String(have.get(x.name) || '').trim());
          out.push({ id: c.id, device: c.device, at: c.at, row: got ? Number(got[0]) : null, name: first ? String(said(first, have.get(first.name))).trim() : '',
            values: own.filter((x) => c.values && x.name in c.values && !same(c.values[x.name], have.get(x.name)))
              .map((x) => ({ label: names.get(x.name) || x.label || x.name, type: x.type, phone: said(x, c.values[x.name]), table: said(x, have.get(x.name)) })) });
        }
        return out;
      }
      /**
       * Settle a conflict: `take` writes the phone's values into the row (a new version first, the change counted as that phone's);
       * otherwise the table's values stay. Either way the conflict is gone.
       * @param {string} id dataset @param {{id: string, device: string}} which @param {boolean} take
       */
      async function settle(id, which, take) {
        const handle = await datasets.ensureOpen(id);
        const field = handle.meta.field || {};
        const c = (field.conflicts || []).find((x) => x.id === which.id && x.device === which.device);
        if (!c) return false;
        if (take) {
          await datasets.snapshot(id, D.t('field.version.conflict', { device: c.device || D.t('p2p.device.phone') }));
          const typeOf = new Map(handle.columns.map((col) => [col.name, col.type]));
          const cols = Object.keys(c.values).filter((n) => typeOf.has(n) && !FIXED.has(n));
          const values = cols.map((n) => { const v = c.values[n]; return typeof v === 'boolean' ? (v ? 1 : 0) : (v === undefined ? null : v); });
          if (cols.length) await handle.engine.run(`update data set ${cols.map((n) => `${q(n)} = ?`).join(', ')} where ${q(fieldForm.ID_COLUMN)} = ?`, values.concat([c.id]));
          const was = (field.changes || {})[c.id];
          field.changes = Object.assign({}, field.changes, { [c.id]: { n: (was ? was.n : 0) + 1, device: c.device } });
        }
        field.conflicts = (field.conflicts || []).filter((x) => x !== c);
        handle.meta.field = field;
        await persist(handle);
        await datasets.appendLog(handle, 'field', { conflict: c.id, device: c.device, taken: !!take });
        await datasets.save(id);
        return true;
      }

      return { defaultForm, formFor, conflictsOf, settle, CONFLICTS_MAX, save, compile, look, packageForm, prefillRows, PREFILL_MAX, createEmpty, parseColumns, checkTypes, plan, apply, fieldFromColumn };
    });
})();
