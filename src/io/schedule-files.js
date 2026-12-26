// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Time schedules from planning programs (P-690): Microsoft Project's XML, Primavera P6's XML and a table (CSV, XLSX, ODS) read into one
 * form, and a schedule written as Microsoft Project XML. Only open formats: .mpp and .xer are not read. What the formats say is taken
 * from their published descriptions:
 * - Microsoft Project XML: the Project 2007 XML Data Interchange Schema, mspdi_pj12.xsd (learn.microsoft.com, "XML Schema for the Tasks
 *   Element", "XML Structure" of Project, Task and Calendar elements, "Type Element", "LinkLag Element"): namespace
 *   http://schemas.microsoft.com/project; a Task's UID is its unique ID, OutlineLevel its level; PredecessorLink Type 0=FF, 1=FS, 2=SF,
 *   3=SS; LinkLag in tenths of a minute whatever its LagFormat, whose elapsed units are 4, 6, 8, 10 and 12 (and + 32 when estimated)
 *   and whose percent units are 19, 20, 51 and 52; DayType 1=Sunday to 7=Saturday; ConstraintType 4 = Start No Earlier Than.
 * - Primavera P6 XML: Oracle's P6 EPPM web services and REST reference (Activity, WBS, Relationship, Calendar), the Integration API's
 *   "XML Exporter and Importer" (one file per project after p6apibo.xsd, elements named as the objects' fields) and "Supported Objects
 *   for P6 XML Import" (Relationship directly under the project, WBS in WBS). A lag is counted in the successor's calendar. That lags
 *   are hours follows from the data maps' field names (…_hr_cnt). PercentComplete is 0 to 100 by the reference and 0 to 1 by the API's
 *   class Percent, so the file's own values decide.
 * The XML is untrusted: a document type declaration (and so every entity of its own) is refused, nothing it names is fetched, and size,
 * depth, tasks and links have limits. A lag becomes whole elapsed days, as the model has it: working days are spread over the week.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/schedule-files', ['io/xml-scan', 'data/encoding', 'platform/text'], (xml, encoding, textMod) => {
    const LIMITS = { bytes: 50 * 1024 * 1024, depth: 64, tasks: 10000, links: 50000, projects: 50, text: 200 };
    const ACCEPT = '.xml,.csv,.tsv,.txt,.xlsx,.xlsm,.ods';
    const TYPES = ['FINISH_FINISH', 'FINISH_START', 'START_FINISH', 'START_START'];
    const DAY = 864e5;
    const err = (key, params) => new Error(D.t('schedulefile.err.' + key, params));

    /**
     * @typedef {{uid: string, code: string, name: string, start: string, finish: string, milestone: boolean, done: number|null, actualStart: string, actualFinish: string, type: string,
     *   parent: number|null, summary: boolean, after: Array<{from: number, type: string, lag: number}>}} FileTask
     *   uid and code: what the program names the task by; parent and from: places in the list; days YYYY-MM-DD or ''; lag in whole elapsed days
     * @typedef {{id: string, name: string, tasks: FileTask[], notes: Record<string, number>}} FileProject
     *   notes: how many were read otherwise than they stand: rounded, percent, external, outside, dates, circle, inside, unnamed
     * @typedef {{format: 'mspdi'|'p6'|'table', projects: FileProject[]}} ScheduleFile
     */
    /** A text of the file on one line, without control characters, at most as long as a step takes. */
    // eslint-disable-next-line no-control-regex
    const clean = (v) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, LIMITS.text).trim();
    const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(text + 'T00:00:00Z').toISOString().slice(0, 10) === text;
    const safeDay = (text) => { try { return isDay(text) ? text : ''; } catch (_e) { return ''; } };
    const shift = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
    /** The day of a date and time; a finish at midnight belongs to the day before. @param {any} v @param {boolean} [end] */
    function dayOf(v, end) {
      const m = /^\s*(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}(?::\d{2})?))?/.exec(String(v || ''));
      const day = m ? safeDay(m[1]) : '';
      return day && end && m && /^00:00(:00)?$/.test(m[2] || '') ? shift(day, -1) : day;
    }
    const num = (v) => { const n = Number(String(v === undefined || v === null ? '' : v).trim() || NaN); return Number.isFinite(n) ? n : null; };
    const yes = (v) => /^(1|true)$/i.test(String(v || '').trim());

    // ---- XML as records ----------------------------------------------------------------------------------------------------------------
    /**
     * The elements named in `wanted` as records of their own leaves ({field: text}), handed over as they close with the records they stand
     * in, the nearest last. Nothing else is kept of the file. @param {string} text @param {Record<string, string[]>} wanted
     * @param {(name: string, rec: any, above: Array<{name: string, rec: any}>) => void} hand
     */
    async function records(text, wanted, hand) {
      if (/<!(DOCTYPE|ENTITY)/i.test(text)) throw err('doctype');
      /** @type {Array<{name: string, rec: any, fields: Set<string>|null, text: string|null}>} */ const stack = [];
      const open = [];
      await xml.scan(text, {
        open(full, attrs) {
          if (stack.length >= LIMITS.depth) throw err('depth', { n: LIMITS.depth });
          const name = full.slice(full.indexOf(':') + 1);
          const over = stack[stack.length - 1];
          const fields = Object.prototype.hasOwnProperty.call(wanted, name) ? new Set(wanted[name]) : null;
          const nil = Object.keys(attrs).some((k) => /(^|:)nil$/.test(k) && yes(attrs[k]));
          const at = { name, rec: fields ? Object.create(null) : null, fields, text: !fields && !nil && over && over.fields && over.fields.has(name) ? '' : null };
          stack.push(at);
          if (at.rec) open.push(at);
        },
        close(full) {
          const at = stack.pop();
          if (!at || at.name !== full.slice(full.indexOf(':') + 1)) throw err('xml');
          if (at.rec) { open.pop(); hand(at.name, at.rec, open); return; }
          const over = stack[stack.length - 1];
          if (at.text !== null && over && over.rec && over.rec[at.name] === undefined) over.rec[at.name] = at.text;
        },
        text(v) { const at = stack[stack.length - 1]; if (at && at.text !== null && at.text.length < 4 * LIMITS.text) at.text += v; },
      });
    }

    /** A project's notes, counted. */
    const notesOf = () => { const notes = /** @type {Record<string, number>} */ ({}); return { notes, note: (key) => { notes[key] = (notes[key] || 0) + 1; } }; };
    /** Whole elapsed days of working days when `perWeek` of the week's days are worked. */
    function elapsed(days, perWeek, note) {
      const all = days * (perWeek > 0 && perWeek < 7 ? 7 / perWeek : 1); const whole = Math.round(all);
      if (Math.abs(all - whole) > 0.01) note('rounded');
      return whole + 0;
    }
    /**
     * The links kept: not to itself, not between a task and one it is nested in, not twice, and none that closes a circle.
     * @param {FileTask[]} tasks @param {(key: string) => void} note
     */
    function tidy(tasks, note) {
      const above = (i, j) => { for (let k = tasks[i].parent; k !== null; k = tasks[k].parent) if (k === j) return true; return false; };
      for (const [i, k] of tasks.entries()) {
        const seen = new Set();
        k.after = k.after.filter((a) => {
          if (a.from === i || above(i, a.from) || above(a.from, i)) { note('inside'); return false; }
          if (seen.has(a.from)) return false;
          seen.add(a.from); return true;
        });
      }
      // Depth first over what each task follows, without recursion: a link back to a task on the way closes a circle.
      const state = new Uint8Array(tasks.length);
      for (let i = 0; i < tasks.length; i++) {
        if (state[i]) continue;
        const way = [[i, 0]]; state[i] = 1;
        while (way.length) {
          const top = way[way.length - 1]; const k = tasks[top[0]];
          if (top[1] >= k.after.length) { state[top[0]] = 2; way.pop(); continue; }
          const to = k.after[top[1]].from;
          if (state[to] === 1) { note('circle'); k.after.splice(top[1], 1); continue; }
          top[1]++;
          if (!state[to]) { state[to] = 1; way.push([to, 0]); }
        }
      }
      for (const k of tasks) if (k.parent !== null) tasks[k.parent].summary = true;
    }
    const taskOf = (x) => Object.assign({ uid: '', code: '', name: '', start: '', finish: '', milestone: false, done: null, actualStart: '', actualFinish: '', type: '', parent: null, summary: false, after: [] }, x);
    const share = (v) => (v === null ? null : Math.max(0, Math.min(1, v)));

    // ---- Microsoft Project XML ---------------------------------------------------------------------------------------------------------
    const MSPDI = {
      Project: ['Name', 'Title', 'UID', 'GUID', 'MinutesPerDay', 'MinutesPerWeek'],
      Task: ['UID', 'Name', 'IsNull', 'WBS', 'OutlineLevel', 'Start', 'Finish', 'Milestone', 'Summary', 'ExternalTask', 'PercentComplete', 'ActualStart', 'ActualFinish'],
      PredecessorLink: ['PredecessorUID', 'Type', 'LinkLag', 'LagFormat'],
    };
    /** @param {string} text @param {string} fileName @returns {Promise<FileProject[]>} */
    async function readMsProject(text, fileName) {
      const rows = []; let head = /** @type {any} */ ({}); let links = 0;
      await records(text, MSPDI, (name, rec, above) => {
        const over = above[above.length - 1];
        if (name === 'Project') head = rec;
        else if (name === 'PredecessorLink') { if (over && over.name === 'Task') { if (++links > LIMITS.links) throw err('links', { n: LIMITS.links }); (over.rec.$after = over.rec.$after || []).push(rec); } }
        else { if (rows.length >= LIMITS.tasks) throw err('tasks', { n: LIMITS.tasks }); rows.push(rec); }
      });
      const { notes, note } = notesOf();
      const day = num(head.MinutesPerDay) || 480; const week = (num(head.MinutesPerWeek) || 2400) / day;
      const tasks = /** @type {FileTask[]} */ ([]); const at = new Map(); const way = /** @type {Array<{level: number, i: number}>} */ ([]);
      for (const r of rows) {
        const uid = clean(r.UID); const level = num(r.OutlineLevel);
        // The project's own summary task is the schedule itself, and an empty row is no task.
        if (yes(r.IsNull) || !uid || uid === '0' || level === 0) continue;
        if (yes(r.ExternalTask)) { note('external'); continue; }
        const depth = level === null || level < 1 ? 1 : level;
        while (way.length && way[way.length - 1].level >= depth) way.pop();
        const milestone = yes(r.Milestone);
        const k = taskOf({ uid, code: clean(r.WBS), name: clean(r.Name), milestone, start: dayOf(r.Start), finish: dayOf(r.Finish, !milestone), done: share(num(r.PercentComplete) === null ? null : /** @type {number} */ (num(r.PercentComplete)) / 100),
          actualStart: dayOf(r.ActualStart), actualFinish: dayOf(r.ActualFinish, !milestone), parent: way.length ? way[way.length - 1].i : null, summary: yes(r.Summary) });
        way.push({ level: depth, i: tasks.length }); if (!at.has(uid)) at.set(uid, tasks.length);
        k.after = r.$after || []; tasks.push(k);
      }
      for (const k of tasks) {
        k.after = /** @type {any[]} */ (k.after).flatMap((a) => {
          const from = at.get(clean(a.PredecessorUID));
          if (from === undefined) { note('outside'); return []; }
          const type = num(a.Type); const unit = num(a.LagFormat) || 0; const base = unit > 32 ? unit - 32 : unit;
          let lag = 0; const tenths = num(a.LinkLag) || 0;
          if (tenths && (base === 19 || base === 20)) note('percent');
          else if (tenths) lag = [4, 6, 8, 10, 12].includes(base) ? elapsed(tenths / 14400, 7, note) : elapsed(tenths / 10 / day, week, note);
          return [{ from, type: TYPES[type === null ? 1 : type] || 'FINISH_START', lag }];
        });
      }
      return [done({ id: '', name: clean(head.Title) || clean(String(head.Name || '').replace(/\.(xml|mpp)$/i, '')) || fileName, tasks, notes }, note)];
    }

    // ---- Primavera P6 XML --------------------------------------------------------------------------------------------------------------
    const P6 = {
      Project: ['ObjectId', 'Id', 'Name'], BaselineProject: ['ObjectId'],
      WBS: ['ObjectId', 'ParentObjectId', 'Code', 'Name'],
      Activity: ['ObjectId', 'WBSObjectId', 'CalendarObjectId', 'Id', 'Name', 'Type', 'Status', 'StartDate', 'FinishDate', 'PlannedStartDate', 'PlannedFinishDate', 'ActualStartDate', 'ActualFinishDate', 'PercentComplete'],
      Relationship: ['PredecessorActivityObjectId', 'SuccessorActivityObjectId', 'Type', 'Lag'],
      Calendar: ['ObjectId', 'HoursPerDay', 'HoursPerWeek'],
    };
    /** @param {string} text @param {string} fileName @returns {Promise<FileProject[]>} */
    async function readP6(text, fileName) {
      const projects = /** @type {any[]} */ ([]); const calendars = new Map(); let count = 0; let links = 0;
      await records(text, P6, (name, rec, above) => {
        if (name === 'Calendar') { calendars.set(clean(rec.ObjectId), rec); return; }
        if (name === 'Project') { if (projects.length >= LIMITS.projects) throw err('projects', { n: LIMITS.projects }); projects.push(rec); return; }
        // A baseline is another version of the schedule, not a part of it.
        const project = above.slice().reverse().find((x) => x.name === 'Project' || x.name === 'BaselineProject');
        if (name === 'BaselineProject' || !project || project.name !== 'Project') return;
        const lists = project.rec.$ || (project.rec.$ = { WBS: [], Activity: [], Relationship: [] });
        if (name === 'Relationship') { if (++links > LIMITS.links) throw err('links', { n: LIMITS.links }); } else if (++count > LIMITS.tasks) throw err('tasks', { n: LIMITS.tasks });
        const over = above[above.length - 1];
        if (over && over.name === 'WBS') rec.$over = over.rec;
        lists[name].push(rec);
      });
      // 0 to 1 or 0 to 100: a value over 1 anywhere, or an activity that is completed, tells.
      const percent = projects.flatMap((p) => (p.$ ? p.$.Activity : [])).map((a) => num(a.PercentComplete)).some((v) => v !== null && v > 1) ? 100 : 1;
      return projects.map((p) => {
        const { notes, note } = notesOf();
        const { WBS, Activity, Relationship } = p.$ || { WBS: [], Activity: [], Relationship: [] };
        const wbs = new Map(WBS.map((w) => [clean(w.ObjectId), w])); const inside = new Map(); const roots = [];
        const overOf = (r, key) => { const id = clean(r[key]); return id && wbs.has(id) ? wbs.get(id) : r.$over && r.$over !== r ? r.$over : null; };
        const put = (over, x) => { if (!over) { roots.push(x); return; } if (!inside.has(over)) inside.set(over, []); inside.get(over).push(x); };
        for (const a of Activity) put(overOf(a, 'WBSObjectId'), { a });
        for (const w of WBS) put(overOf(w, 'ParentObjectId'), { w });
        const tasks = /** @type {FileTask[]} */ ([]); const at = new Map(); const seen = new Set();
        const walk = (list, parent, path, depth) => {
          for (const x of list) {
            if (x.w) {
              if (seen.has(x.w) || depth > LIMITS.depth) continue;
              seen.add(x.w);
              // A WBS is named by its own code after its parents'.
              const code = clean([path, clean(x.w.Code)].filter(Boolean).join('.'));
              const i = tasks.push(taskOf({ uid: code || clean(x.w.ObjectId), code, name: clean(x.w.Name), parent, summary: true })) - 1;
              walk(inside.get(x.w) || [], i, code, depth + 1);
              continue;
            }
            const a = x.a; const milestone = /milestone/i.test(String(a.Type || ''));
            const start = dayOf(a.StartDate) || dayOf(a.ActualStartDate) || dayOf(a.PlannedStartDate); const finish = dayOf(a.FinishDate, !milestone) || dayOf(a.ActualFinishDate, !milestone) || dayOf(a.PlannedFinishDate, !milestone);
            const share1 = num(a.PercentComplete);
            at.set(clean(a.ObjectId), tasks.length);
            tasks.push(taskOf({ uid: clean(a.Id), code: clean(a.Id), name: clean(a.Name), milestone, start: milestone && /finish/i.test(a.Type) ? finish || start : start, finish, done: /^completed$/i.test(clean(a.Status)) ? 1 : share(share1 === null ? null : share1 / percent),
              actualStart: dayOf(a.ActualStartDate), actualFinish: dayOf(a.ActualFinishDate, !milestone), parent, $calendar: clean(a.CalendarObjectId) }));
          }
        };
        walk(roots, null, '', 0);
        for (const r of Relationship) {
          const from = at.get(clean(r.PredecessorActivityObjectId)); const to = at.get(clean(r.SuccessorActivityObjectId));
          if (from === undefined || to === undefined) { note('outside'); continue; }
          const m = /^\s*(start|finish) to (start|finish)\s*$/i.exec(String(r.Type || 'Finish to Start'));
          const c = calendars.get(/** @type {any} */ (tasks[to]).$calendar) || {}; const hours = num(c.HoursPerDay) || 8; const lag = num(r.Lag) || 0;
          tasks[to].after.push({ from, type: m ? `${m[1]}_${m[2]}`.toUpperCase() : 'FINISH_START', lag: lag ? elapsed(lag / hours, (num(c.HoursPerWeek) || hours * 5) / hours, note) : 0 });
        }
        for (const k of tasks) delete /** @type {any} */ (k).$calendar;
        return done({ id: clean(p.Id), name: clean(p.Name) || clean(p.Id) || fileName, tasks, notes }, note);
      }).filter((p) => p.tasks.length);
    }

    // ---- a table -----------------------------------------------------------------------------------------------------------------------
    /** What a column may be called, the likeliest first: in Swedish, English, German, Danish and Norwegian, as planning programs export them. */
    const NAMES = {
      code: ['beteckning', 'identification', 'aktivitets-id', 'aktivitetsid', 'activity id', 'activityid', 'aktivitet-id', 'uppgifts-id', 'task id', 'unikt id', 'unique id', 'uid', 'eindeutige id', 'eindeutige nr.', 'eindeutige nr', 'vorgangs-id', 'vorgangsnummer', 'vorgangs-nr.', 'kennung', 'kod', 'code', 'id', 'wbs', 'sbs', 'psp-code', 'psp', 'nr', 'nr.'],
      name: ['namn', 'name', 'uppgiftsnamn', 'task name', 'activity name', 'aktivitetsnamn', 'uppgift', 'task', 'aktivitet', 'activity', 'navn', 'opgavenavn', 'aktivitetsnavn', 'benämning', 'title', 'vorgangsname', 'vorgang', 'bezeichnung', 'aufgabenname', 'aufgabe', 'tätigkeit', 'aktivität'],
      start: ['start', 'startdatum', 'start date', 'planned start', 'planerad start', 'börjar', 'startdato', 'early start', 'anfang', 'beginn', 'geplanter anfang', 'geplanter start', 'anfangsdatum', 'anfangstermin', 'starttermin'],
      finish: ['slut', 'finish', 'slutdatum', 'finish date', 'end', 'end date', 'planned finish', 'planerat slut', 'klar', 'slutdato', 'slutt', 'early finish', 'ende', 'geplantes ende', 'enddatum', 'endtermin', 'fertig stellen', 'fertigstellung'],
      days: ['dagar', 'days', 'varaktighet', 'duration', 'längd', 'original duration', 'varighet', 'dage', 'dager', 'dauer', 'tage', 'dauer (tage)', 'dauer in tagen'],
      level: ['niva', 'nivå', 'level', 'dispositionsnivå', 'outline level', 'dispositionsniveau', 'niveau', 'ebene', 'gliederungsebene', 'stufe'],
      parent: ['del av', 'parent', 'överordnad', 'överordnad uppgift', 'parent id', 'del af', 'teil von', 'übergeordnet', 'übergeordneter vorgang', 'sammelvorgang'],
      after: ['efter', 'after', 'föregående', 'föregående uppgifter', 'föregångare', 'predecessors', 'predecessor', 'foregående opgaver', 'forgjengere', 'nach', 'vorgänger'],
      done: ['fardigt', 'färdigt', '% färdigt', '% complete', 'percent complete', 'complete', 'done', 'klart', '% klart', 'klart i procent', 'activity % complete', '% færdig', '% fullført', '% abgeschlossen', 'abgeschlossen', '% fertig', 'fertig', 'fertig in %', 'fortschritt', 'fertigstellungsgrad'],
      actualStart: ['verklig start', 'faktisk start', 'actual start', 'tatsächlicher anfang', 'tatsächlicher start', 'tatsächlicher beginn', 'ist-anfang', 'ist-start'], actualFinish: ['verkligt slut', 'faktiskt slut', 'actual finish', 'tatsächliches ende', 'ist-ende'],
      type: ['typ', 'type'], milestone: ['milstolpe', 'milestone', 'milepæl', 'milepæl', 'milepel', 'meilenstein'],
    };
    const plainName = (v) => String(v === null || v === undefined ? '' : v).toLowerCase().replace(/[_\s]+/g, ' ').trim();
    /** Which column is which: {code: 0, name: 2 …}. @param {any[]} columns */
    function columnsOf(columns) {
      const names = columns.map(plainName); const out = /** @type {Record<string, number>} */ ({});
      for (const [key, list] of Object.entries(NAMES)) for (const n of list) { const i = names.indexOf(n); if (i >= 0 && !Object.values(out).includes(i)) { out[key] = i; break; } }
      return out;
    }
    /** A day of a cell: a date, 2027-03-01, 1.3.2027 or as German programs write it, Mo 01.03.27; a day written with slashes may be read two ways and is not. */
    function cellDay(v) {
      if (v instanceof Date) { if (Number.isNaN(v.getTime())) return ''; const d = new Date(v.getTime() + 60000); return safeDay(`${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }
      const s = String(v === null || v === undefined ? '' : v).trim();
      const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/.exec(s);
      if (iso) return safeDay(iso[1]);
      const week = /^(?:mo|di|mi|do|fr|sa|so)\.?,?\s+(\d{1,2}\.\d{1,2}\.)(\d{2})?(\d{2})(?:\s|$)/i.exec(s); const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s|$)/.exec(week ? week[1] + (week[2] || '20') + week[3] : s);
      return m ? safeDay(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`) : '';
    }
    const cellNumber = (v) => (typeof v === 'number' ? v : (() => { const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(%|d|days?|dagar|dag|dage|dager|tage?|tagen|tg|at)?\.?\s*\??\s*$/i.exec(String(v === null || v === undefined ? '' : v)); return m ? Number(m[1].replace(',', '.')) : null; })());
    const LINK = /^(.+?)\s*(FS|SS|FF|SF|EA|AA|EE|AE)?\s*([+-]\s*\d+)?\s*(?:d|days?|dagar|dgr|tage?|tg|at)?$/i;
    const SHORT = { FS: 'FINISH_START', SS: 'START_START', FF: 'FINISH_FINISH', SF: 'START_FINISH', EA: 'FINISH_START', AA: 'START_START', EE: 'FINISH_FINISH', AE: 'START_FINISH' };
    /**
     * A table's rows as a schedule: the columns by their names, a level or the task it is a part of, and what it follows as codes with
     * a kind and days, such as "A10; A20FS+2d". @param {any[]} columns @param {any[][]} rows @param {string} fileName @returns {FileProject[]}
     */
    function readTable(columns, rows, fileName) {
      const c = columnsOf(columns);
      if (c.name === undefined || (c.start === undefined && c.finish === undefined && c.after === undefined && c.code === undefined)) throw err('columns');
      if (rows.length > LIMITS.tasks) throw err('tasks', { n: LIMITS.tasks });
      const { notes, note } = notesOf();
      const cell = (r, key) => (c[key] === undefined ? null : r[c[key]]);
      const amount = rows.map((r) => cellNumber(cell(r, 'done'))); const percent = amount.some((v) => v !== null && v > 1) || rows.some((r) => /%/.test(String(cell(r, 'done') || ''))) ? 100 : 1;
      const tasks = /** @type {FileTask[]} */ ([]); const at = new Map(); const raw = []; const way = [];
      // Beside a unique id a column ID is the row's number, which Project's predecessors name.
      const byRow = c.code !== undefined && /^(unikt id|unique id|uid|eindeutige (id|nr\.?))$/.test(plainName(columns[c.code])) ? columns.map(plainName).findIndex((x) => /^(id|nr\.?)$/.test(x)) : -1; const rowAt = new Map();
      rows.forEach((r, n) => {
        const code = clean(cell(r, 'code')); const name = clean(cell(r, 'name')) || code;
        if (!name) return;
        let start = cellDay(cell(r, 'start')); let finish = cellDay(cell(r, 'finish')); const days = cellNumber(cell(r, 'days'));
        for (const [key, got] of [['start', start], ['finish', finish]]) if (!got && String(cell(r, key) === null || cell(r, key) === undefined ? '' : cell(r, key)).trim()) note('dates');
        const milestone = /^(1|true|ja|yes|x|sant|wahr)$/i.test(String(cell(r, 'milestone') === null ? '' : cell(r, 'milestone')).trim()) || days === 0;
        if (days !== null && days > 0 && days < 36500) { if (start && !finish) finish = shift(start, Math.ceil(days) - 1); else if (finish && !start) start = shift(finish, 1 - Math.ceil(days)); }
        const level = cellNumber(cell(r, 'level')); let parent = null;
        if (level !== null && level >= 1) { while (way.length && way[way.length - 1].level >= level) way.pop(); parent = way.length ? way[way.length - 1].i : null; way.push({ level, i: tasks.length }); }
        if (code && !at.has(code)) at.set(code, tasks.length);
        if (byRow >= 0) rowAt.set(clean(r[byRow]), tasks.length);
        raw.push(r);
        tasks.push(taskOf({ uid: code, code, name, start, finish, milestone, actualStart: cellDay(cell(r, 'actualStart')), actualFinish: cellDay(cell(r, 'actualFinish')), done: share(amount[n] === null ? null : /** @type {number} */ (amount[n]) / percent), type: String(cell(r, 'type') || '').trim().toUpperCase(), parent }));
      });
      const named = byRow >= 0 ? rowAt : at;
      raw.forEach((r, i) => {
        const over = clean(cell(r, 'parent'));
        // Only a task above it in the table can hold it, so that nothing holds itself.
        if (over && tasks[i].parent === null) { const j = at.get(over); if (j !== undefined && j < i) tasks[i].parent = j; else note('outside'); }
        for (const part of String(cell(r, 'after') === null || cell(r, 'after') === undefined ? '' : cell(r, 'after')).split(/[;,]/).map(clean).filter(Boolean)) {
          let from = named.get(part); let type = 'FINISH_START'; let lag = 0;
          if (from === undefined) { const m = LINK.exec(part); from = m ? named.get(m[1].trim()) : undefined; if (m && from !== undefined) { type = m[2] ? /** @type {any} */ (SHORT)[m[2].toUpperCase()] : type; lag = Number(String(m[3] || '0').replace(/\s/g, '')) + 0; } }
          if (from === undefined) note('outside'); else tasks[i].after.push({ from, type, lag });
        }
      });
      return [done({ id: '', name: fileName, tasks, notes }, note)];
    }

    /** What every way of reading ends with. @param {FileProject} p @param {(key: string) => void} note @returns {FileProject} */
    function done(p, note) {
      for (const k of p.tasks) { if (!k.name) { k.name = k.code || k.uid; note('unnamed'); } if (k.start && k.finish && k.finish < k.start) k.finish = k.start; if (k.actualStart && k.actualFinish && k.actualFinish < k.actualStart) k.actualFinish = ''; }
      tidy(p.tasks, note);
      return p;
    }
    /** Which planning program's XML a text is, by its root. @param {string} head @returns {'mspdi'|'p6'|''} */
    function sniff(head) {
      const m = /^(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)*<(?:[\w.-]+:)?([\w.-]+)([^>]*)>/.exec(String(head || '').replace(/^\ufeff/, '').slice(0, 65536));
      if (!m) return '';
      if (m[1] === 'APIBusinessObjects' || /xmlns\.oracle\.com\/Primavera\/P6/i.test(m[2])) return 'p6';
      return m[1] === 'Project' && /schemas\.microsoft\.com\/project/i.test(m[2]) ? 'mspdi' : '';
    }
    /** @param {string} text @param {string} [fileName] @returns {Promise<ScheduleFile>} */
    async function readXml(text, fileName = '') {
      // The refusal of a document type declaration comes first: the root cannot be trusted after one.
      if (/<!(DOCTYPE|ENTITY)/i.test(text)) throw err('doctype');
      const format = sniff(text);
      if (!format) throw err('format');
      const projects = await (format === 'p6' ? readP6 : readMsProject)(text, clean(fileName));
      if (!projects.some((p) => p.tasks.length)) throw err('empty');
      return { format, projects };
    }
    /** A file chosen. @param {File} file @returns {Promise<ScheduleFile>} */
    async function read(file) {
      const name = clean(String(file.name || '').replace(/\.[^.]+$/, ''));
      if (/\.(mpp|mpt|xer|plan|pp)$/i.test(file.name)) throw err('closed');
      if (file.size > LIMITS.bytes) throw err('size', { n: Math.round(LIMITS.bytes / 1048576) });
      if (/\.xml$/i.test(file.name)) return readXml((await encoding.readText(file)).text, name);
      const importer = /\.(xlsx|xlsm|xls|ods)$/i.test(file.name) ? 'io/importers/excel' : 'io/importers/csv';
      const got = await D.require(importer).parse(file, { header: true });
      const projects = readTable(got.columns, got.rows, name);
      if (!projects[0].tasks.length) throw err('empty');
      return { format: 'table', projects };
    }

    // ---- Microsoft Project XML written -------------------------------------------------------------------------------------------------
    /** A lag as IFC writes it in days: P2D, -P1W, PT16H; a number is IFC2X3's seconds. Null when it cannot be read. @param {any} lag @returns {number|null} */
    function lagDays(lag) {
      const s = String(lag === null || lag === undefined ? '' : lag).trim();
      if (!s) return 0;
      if (/^-?\d+(\.\d*)?(E[+-]?\d+)?$/i.test(s)) return Number(s) / 86400;
      const m = /^(-)?P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(s);
      if (!m || s.replace(/[-PT]/g, '') === '') return null;
      const n = (i) => Number(m[i] || 0);
      return (m[1] ? -1 : 1) * (n(2) * 7 + n(3) + n(4) / 24 + n(5) / 1440 + n(6) / 86400) + 0;
    }
    /**
     * A schedule of the model as Microsoft Project XML. IFC's days are days of the calendar, so the file's calendar works all seven days,
     * eight hours each: every task keeps its own days, and its start is held (Start No Earlier Than). The tasks' identifications are
     * their WBS, and also their UID when they are whole numbers of their own, so that the file read back finds the same tasks.
     * @param {{name: string, rows: Array<{task: any, depth: number}>, textOf: (day: number) => string}} plan data/model-schedule's rows
     */
    function writeMsProject(plan) {
      // eslint-disable-next-line no-control-regex
      const esc = (v) => textMod.escapeHtml(String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ' '));
      const el = (name, v) => `<${name}>${esc(v)}</${name}>`;
      const uids = new Map(); const used = new Set();
      for (const { task } of plan.rows) { const n = /^[1-9]\d{0,8}$/.test(task.identification) ? Number(task.identification) : 0; if (n && !used.has(n)) { uids.set(task.id, n); used.add(n); } }
      let next = 1;
      for (const { task } of plan.rows) if (!uids.has(task.id)) { while (used.has(next)) next++; uids.set(task.id, next); used.add(next); }
      const counts = /** @type {number[]} */ ([]); const out = []; let first = Infinity; let last = -Infinity;
      plan.rows.forEach(({ task: k, depth }, i) => {
        counts.length = depth + 1; counts[depth] = (counts[depth] || 0) + 1;
        const outline = Array.from(counts, (x) => x || 1).join('.');
        const a = k.start !== null ? k.start : k.finish; const b = k.finish !== null ? k.finish : k.start;
        const point = !!k.milestone && !k.children.length;
        const parts = [el('UID', uids.get(k.id)), el('ID', i + 1), el('Name', (k.name || k.identification || '#' + k.id).slice(0, 512)), el('Type', 1), el('IsNull', 0), el('WBS', k.identification || outline), el('OutlineNumber', outline), el('OutlineLevel', depth + 1)];
        if (a !== null) {
          first = Math.min(first, a); last = Math.max(last, b);
          parts.push(el('Start', plan.textOf(a) + 'T08:00:00'), el('Finish', plan.textOf(point ? a : b) + (point ? 'T08:00:00' : 'T17:00:00')), el('Duration', `PT${point ? 0 : (b - a + 1) * 8}H0M0S`), el('DurationFormat', 7));
        }
        parts.push(el('Milestone', point ? 1 : 0), el('Summary', k.children.length ? 1 : 0));
        if (k.completion !== null && !k.children.length) parts.push(el('PercentComplete', Math.round(Math.max(0, Math.min(1, k.completion)) * 100)));
        if (k.actualStart !== null) parts.push(el('ActualStart', plan.textOf(k.actualStart) + 'T08:00:00'));
        if (k.actualFinish !== null) parts.push(el('ActualFinish', plan.textOf(k.actualFinish) + 'T17:00:00'));
        if (a !== null && !k.children.length) parts.push(el('ConstraintType', 4), el('ConstraintDate', plan.textOf(a) + 'T08:00:00'));
        for (const x of k.after) {
          if (!uids.has(x.id)) continue;
          const type = TYPES.indexOf(x.type);
          parts.push(`<PredecessorLink>${el('PredecessorUID', uids.get(x.id))}${el('Type', type < 0 ? 1 : type)}${el('CrossProject', 0)}${el('LinkLag', Math.round((lagDays(x.lag) || 0) * 4800))}${el('LagFormat', 7)}</PredecessorLink>`);
        }
        out.push(`<Task>${parts.join('')}</Task>`);
      });
      const hours = ['<WorkingTimes>', ...[['08:00:00', '12:00:00'], ['13:00:00', '17:00:00']].map(([a, b]) => `<WorkingTime>${el('FromTime', a)}${el('ToTime', b)}</WorkingTime>`), '</WorkingTimes>'].join('');
      return ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', '<Project xmlns="http://schemas.microsoft.com/project">', el('SaveVersion', 12), el('Name', plan.name.slice(0, 250) + '.xml'), el('Title', plan.name.slice(0, 512)), el('ScheduleFromStart', 1),
        ...(first <= last ? [el('StartDate', plan.textOf(first) + 'T08:00:00'), el('FinishDate', plan.textOf(last) + 'T17:00:00')] : []),
        el('CalendarUID', 1), el('DefaultStartTime', '08:00:00'), el('DefaultFinishTime', '17:00:00'), el('MinutesPerDay', 480), el('MinutesPerWeek', 3360), el('DaysPerMonth', 30), el('DurationFormat', 7),
        '<Calendars><Calendar>', el('UID', 1), el('Name', D.t('schedulefile.calendar')), el('IsBaseCalendar', 1), '<WeekDays>', ...[1, 2, 3, 4, 5, 6, 7].map((d) => `<WeekDay>${el('DayType', d)}${el('DayWorking', 1)}${hours}</WeekDay>`), '</WeekDays></Calendar></Calendars>',
        '<Tasks>', ...out, '</Tasks>', '</Project>', ''].join('\n');
    }
    return { LIMITS, ACCEPT, sniff, read, readXml, readTable, columnsOf, lagDays, writeMsProject };
  });
})();
