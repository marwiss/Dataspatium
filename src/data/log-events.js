// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What has happened to the building, as the model itself says it (P-2001): the events of its diary, an IfcWorkSchedule of the type ACTUAL
 * with the identification LOGBOOK, and the tasks of its plans for the waste (WASTE) and the upkeep (MAINTENANCE), both PLANNED. A schedule
 * is known by its identification and type, never by its name, which is in the person's language. An event is an IfcTask with its days
 * (IfcTaskTime), what it was done to (IfcRelAssignsToProcess), its documents, codes, organisations, quantities and approval. What was done
 * of a plan is a task nested under the plan's own. An IfcEvent of another program with an actual day is read too. A person's name is never
 * read: an actor who is a person alone comes without one. What has been asked for (IfcActionRequest) and ordered (IfcProjectOrder) is read with what it
 * is about, the orders that answer a request and the tasks that carry an order out, each with its points (IfcProcedure; data/faults says what it means). Everything is read from the file's records (data/step-pick); what is not
 * there is empty and never guessed. IFC2X3 can hold the diary but no steps can be written to it (`old`), and its days are not read.
 * Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/log-events', ['data/step-pick'], (stepPick) => {
    const { refsOf, enumOf, plain, repeatOf } = stepPick;
    const DIARY = 'LOGBOOK'; const PLANS = ['WASTE', 'MAINTENANCE'];
    const RESOURCES = ['IFCCONSTRUCTIONMATERIALRESOURCE', 'IFCCONSTRUCTIONPRODUCTRESOURCE']; /** What work a task takes: the competence it asks for (P-2136). */ const LABOR = 'IFCLABORRESOURCE';
    /** The measure each quantity is told in. */
    const QUANTITIES = { IFCQUANTITYWEIGHT: ['kg', 'MASSUNIT'], IFCQUANTITYVOLUME: ['m³', 'VOLUMEUNIT'], IFCQUANTITYAREA: ['m²', 'AREAUNIT'], IFCQUANTITYLENGTH: ['m', 'LENGTHUNIT'], IFCQUANTITYCOUNT: ['', ''] };
    /** The groups that are systems, and what puts a member in a group. */
    const SYSTEMS = ['IFCSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCBUILTSYSTEM', 'IFCBUILDINGSYSTEM']; const GROUPED = ['IFCRELASSIGNSTOGROUP', 'IFCRELASSIGNSTOGROUPBYFACTOR'];
    const WHAT = {
      classes: ['IFCWORKSCHEDULE', 'IFCTASK', 'IFCTASKTIME', 'IFCTASKTIMERECURRING', 'IFCEVENT', 'IFCEVENTTIME', 'IFCACTIONREQUEST', 'IFCPROJECTORDER', 'IFCPROCEDURE', 'IFCRELNESTS', 'IFCRELASSOCIATESDOCUMENT', 'IFCRELASSOCIATESCLASSIFICATION', 'IFCRELASSOCIATESAPPROVAL',
        'IFCRELASSIGNSTOACTOR', 'IFCUNITASSIGNMENT', 'IFCOBJECTIVE', 'IFCRELAGGREGATES', ...SYSTEMS, 'IFCINVENTORY', ...GROUPED, 'IFCRELCONNECTSWITHREALIZINGELEMENTS', ...RESOURCES, LABOR],
      follow: ['IFCDOCUMENTINFORMATION', 'IFCDOCUMENTREFERENCE', 'IFCCLASSIFICATIONREFERENCE', 'IFCCLASSIFICATION', 'IFCAPPROVAL', 'IFCACTOR', 'IFCACTORROLE', 'IFCORGANIZATION', 'IFCPERSONANDORGANIZATION',
        ...Object.keys(QUANTITIES), 'IFCSIUNIT', 'IFCCONVERSIONBASEDUNIT', 'IFCMETRIC', 'IFCRECURRENCEPATTERN', 'IFCMECHANICALFASTENER', 'IFCFASTENER'],
      names: ['IFCRELASSIGNSTOPROCESS', 'IFCRELASSIGNSTOPRODUCT', 'IFCRELASSIGNSTOCONTROL'] };
    /** The metric of the goal for the waste (data/waste-log METRIC). */ const GOAL = 'WasteRecoveryShare';
    const PREFIXES = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 100, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9 };
    const SUM = /^sha256:([0-9a-f]{64})$/i;
    const text = (v) => { const x = plain(v); return x === null ? '' : String(x); };
    /** A day that exists as YYYY-MM-DD, '' for anything else. @param {any} v @returns {string} */
    function dayOf(v) {
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(String(v || '').trim()); if (!m) return '';
      const at = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === m[0].slice(0, 10) ? m[0].slice(0, 10) : '';
    }
    /**
     * What a work schedule is to the logbook: LOGBOOK, WASTE, MAINTENANCE, or '' for any other. Takes a schedule as data/model-schedule reads it, as the core's
     * phase_facts gives it, or a create_work_schedule step. @param {any} s @returns {string}
     */
    function roleOf(s) {
      const id = String((s && s.identification) || '').trim().toUpperCase(); const type = String((s && (s.predefined_type || s.type)) || '').toUpperCase();
      return (id === DIARY && type === 'ACTUAL') || (PLANS.includes(id) && type === 'PLANNED') ? id : '';
    }
    /** @param {any} s */ const isDiary = (s) => roleOf(s) === DIARY;

    /**
     * @typedef {{name: string, identification: string, location: string, sum: string, day: string, until: string, purpose: string}} LogDocument sum: the file's SHA-256 when it lies in the app (data/log-files)
     * @typedef {{id: number, guid: string, ident: string, name: string, about: string, kind: string, day: string, from: string, due: string, done: boolean, plan: string, parent: string, status: string, start?: string, repeat?: {type: string, interval: number, months: number[], days: number[], occurrences: number|null},
     *   elements: Array<{id: number, guid: string, cls: string, name: string}>, documents: LogDocument[], codes: Array<{code: string, name: string, system: string, uri: string}>,
     *   actors: Array<{name: string, role: string, person: boolean}>, amounts: Array<{name: string, code: string, value: number|null, unit: string}>, skills?: string[], approval: {name: string, status: string, day: string}|null}} LogEvent
     *   ident: the task's Identification; kind: its type, or its own when it is user defined; day: when it was done, from: when it began if that was another day, due: when a plan has it; plan: the plan it belongs to, '' in the diary; parent: the GlobalId of the task it is a part of
     *   start: the first day a plan has it, repeat: how it comes back (IfcRecurrencePattern), both only on a plan's own
     * @typedef {LogDocument & {count: number, on: number[]}} LogPaper a document on anything, with how many it is on and which
     * @typedef {{id: number, guid: string, cls: string, name: string, kind: string, members: number[]}} LogGroup a system or a stock (IfcInventory), with its own members only
     * @typedef {{id: number, guid: string, name: string, plan: string, started: string, due: string, day: string, done: boolean, status: string, points: string[]}} OrderTask a task that carries an order out, in whatever schedule it is; day: when it was done; points: what must be done before it is closed
     * @typedef {{id: number, guid: string, ident: string, name: string, about: string, words: string, kind: string, status: string, places: Array<{id: number, guid: string, cls: string, name: string}>, orders: number[], tasks: OrderTask[], documents: LogDocument[], actors: any[], codes: any[], approval: any}} Asked a request or an order; about: its Description, words: its LongDescription; orders: those that answer a request
     * @typedef {{schema: string, old: boolean, requests?: Asked[], orders?: Asked[], papers?: LogPaper[], groups?: LogGroup[], joints?: Map<number, Array<{cls: string, kind: string}>>, wholes?: Map<number, number>, diary: {id: number, guid: string, name: string}|null, plans: Record<string, {id: number, guid: string, name: string}>, names: string[], goal: {name: string, share: number}|null, events: LogEvent[]}} LogRead wholes: the whole each part is aggregated in; joints: what holds each element where it is, by the fasteners the model has or what it says of the joint; names: those of every work schedule; goal: the share of the waste to be recovered, 0 to 1
     */
    /** The events from picked records, the latest first and those without a day last. @param {any} got @returns {LogRead} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r])); const of = (...cls) => got.records.filter((r) => cls.includes(r[1]));
      const old = String(got.schema).startsWith('IFC2X');
      const one = (v, ...cls) => { const r = v && v.r ? byId.get(v.r) : null; return r && (!cls.length || cls.includes(r[1])) ? r : null; };
      const out = /** @type {LogRead} */ ({ schema: String(got.schema || ''), old, diary: null, plans: {}, names: [], goal: null, events: [] });

      const roles = new Map();
      for (const [id, , a] of of('IFCWORKSCHEDULE')) {
        const s = { id, guid: text(a[0]), name: text(a[2]), identification: text(a[5]), type: enumOf(a[13]) || '' }; const role = roleOf(s);
        out.names.push(s.name); if (!role) continue;
        roles.set(id, role); const own = { id, guid: s.guid, name: s.name };
        if (role === DIARY) { if (!out.diary) out.diary = own; } else if (!out.plans[role]) out.plans[role] = own;
      }
      const tasks = new Map(of('IFCTASK').concat(of('IFCEVENT')).map((r) => [r[0], r]));
      const parent = new Map(); const first = new Map();
      for (const [, , a] of of('IFCRELNESTS')) { const top = refsOf(a[4])[0]; if (tasks.has(top)) for (const id of refsOf(a[5])) if (tasks.has(id) && id !== top && !parent.has(id)) parent.set(id, top); }
      for (const [, , a] of of('IFCRELASSIGNSTOCONTROL')) { const role = roles.get(refsOf(a[6])[0]); if (role) for (const id of refsOf(a[4])) if (tasks.has(id) && !first.has(id)) first.set(id, role); }
      /** The schedule a task is in is its whole's, however deep. */
      const roleFor = (id) => { const seen = new Set(); for (let at = id; at !== undefined && !seen.has(at); at = parent.get(at)) { if (first.has(at)) return first.get(at); seen.add(at); } return ''; };

      /** @type {Map<number, any>} */ const events = new Map();
      for (const [id, [, cls, a]] of tasks) {
        const role = roleFor(id); const apart = cls === 'IFCEVENT';
        const time = old ? null : apart ? one(a[10], 'IFCEVENTTIME') : one(a[11], 'IFCTASKTIME', 'IFCTASKTIMERECURRING'); const x = time ? time[2] : [];
        const began = apart ? '' : dayOf(text(x[16])); const ended = dayOf(text(x[apart ? 3 : 17]));
        if (!role && !(apart && ended)) continue;
        const type = old ? '' : enumOf(a[apart ? 7 : 12]) || ''; const status = apart ? '' : text(a[old ? 6 : 7]);
        const day = ended || began; const plan = role === DIARY ? '' : role;
        events.set(id, { id, guid: text(a[0]), ident: old || apart ? '' : text(a[5]), name: text(a[2]), about: text(a[3]) || (old ? '' : text(a[6])), kind: type === 'USERDEFINED' || !type ? text(a[4]).trim().toUpperCase() : type === 'NOTDEFINED' ? '' : type,
          day, from: began && began !== day ? began : '', due: apart ? '' : dayOf(text(x[6])) || dayOf(text(x[5])), done: !plan || !!ended || status.trim().toUpperCase() === 'COMPLETED', plan, parent: parent.has(id) ? text(tasks.get(parent.get(id))[2][0]) : '', status,
          elements: [], documents: [], codes: [], actors: [], amounts: [], skills: [], approval: null });
        const start = plan && !apart ? dayOf(text(x[5])) : ''; if (start) events.get(id).start = start; const p = plan && time && time[1] === 'IFCTASKTIMERECURRING' ? one(x[20], 'IFCRECURRENCEPATTERN') : null; if (p) events.get(id).repeat = repeatOf(p[2]);
      }

      out.wholes = new Map(); for (const [, , a] of of('IFCRELAGGREGATES')) for (const id of refsOf(a[5])) out.wholes.set(id, refsOf(a[4])[0]);

      const groups = new Map(of(...SYSTEMS, 'IFCINVENTORY').map(([id, cls, a]) => [id, { id, guid: text(a[0]), cls, name: text(a[2]), kind: enumOf(a[5]) || enumOf(a[6]) || '', members: [] }]));
      for (const [, , a] of of(...GROUPED)) { const g = groups.get(refsOf(a[6])[0]); if (g) g.members = Array.from(new Set(g.members.concat(refsOf(a[4])))); } out.groups = Array.from(groups.values());
      out.joints = new Map();
      for (const [, , a] of of('IFCRELCONNECTSWITHREALIZINGELEMENTS')) {
        const by = refsOf(a[7]).map((id) => byId.get(id)).filter((r) => r && /FASTENER$/.test(r[1])).map((r) => { const kind = enumOf(r[2][r[1] === 'IFCFASTENER' ? 8 : 10]) || ''; return { cls: r[1], kind: kind === 'NOTDEFINED' || kind === 'USERDEFINED' ? text(r[2][4]) : kind }; });
        const said = by.length || !text(a[8]) ? by : [{ cls: '', kind: text(a[8]) }]; for (const id of [...refsOf(a[5]), ...refsOf(a[6])]) out.joints.set(id, (out.joints.get(id) || []).concat(said));
      }

      const units = new Map();
      const scaleOf = (r) => {
        if (!r || r[1] !== 'IFCSIUNIT') return null;
        const name = enumOf(r[2][3]) || ''; const by = PREFIXES[enumOf(r[2][2]) || ''] || 1;
        return name === 'GRAM' ? by / 1000 : name === 'CUBIC_METRE' ? by ** 3 : name === 'SQUARE_METRE' ? by ** 2 : name === 'METRE' ? by : null;
      };
      for (const [, , a] of of('IFCUNITASSIGNMENT')) for (const id of refsOf(a[0])) { const r = byId.get(id); const kind = r ? enumOf(r[2][1]) : null; if (kind && !units.has(kind)) units.set(kind, r); }
      /** A resource's quantity in the measure's own unit; in another it keeps the unit's name, and without any the unit is not known. */
      const amountOf = ([, , a]) => {
        const amount = { name: text(a[2]), code: text(a[5]), value: /** @type {number|null} */ (null), unit: '' };
        const r = one(a[9]); const how = r ? QUANTITIES[r[1]] : null; const value = r ? plain(r[2][3]) : null;
        if (!how || typeof value !== 'number') return amount;
        amount.value = value; if (!how[1]) return amount;
        const unit = one(r[2][2]) || units.get(how[1]) || null; const by = scaleOf(unit);
        if (by !== null) { amount.value = Number((value * by).toPrecision(12)); amount.unit = how[0]; } else if (unit && unit[1] === 'IFCCONVERSIONBASEDUNIT') amount.unit = text(unit[2][2]);
        return amount;
      };
      /** Someone or something given to a task is what it is done with, not what it is done to. */
      const aside = (cls) => /RESOURCE$|^IFC(ACTOR|OCCUPANT|COSTITEM|TASK|EVENT|PROCEDURE)$/i.test(cls);
      const give = (task, ids) => {
        const e = events.get(task); if (!e) return;
        for (const id of ids) {
          const r = byId.get(id); if (r && RESOURCES.includes(r[1])) { e.amounts.push(amountOf(r)); continue; } if (r && r[1] === LABOR) { const s = text(r[2][2]) || text(r[2][4]) || enumOf(r[2][10]) || ''; if (s && s !== 'NOTDEFINED' && !e.skills.includes(s)) e.skills.push(s); continue; }
          const own = groups.get(id); const n = own ? [own.cls, own.guid, own.name] : (got.names || {})[id]; if (!n || aside(String(n[0])) || e.elements.some((x) => x.id === id)) continue;
          e.elements.push({ id, guid: n[1] || '', cls: String(n[0]), name: n[2] || '' });
        }
      };
      for (const [, , a] of of('IFCRELASSIGNSTOPROCESS')) give(refsOf(a[6])[0], refsOf(a[4]));
      for (const [, , a] of of('IFCRELASSIGNSTOPRODUCT')) for (const id of refsOf(a[4])) give(id, refsOf(a[6]));

      // What has been asked for and ordered: a request controls what it is about and its orders, an order what it is about and its tasks.
      const points = new Map(); for (const [, , a] of of('IFCRELNESTS')) { const top = refsOf(a[4])[0]; for (const id of tasks.has(top) ? refsOf(a[5]) : []) { const p = byId.get(id); if (p && p[1] === 'IFCPROCEDURE') points.set(top, (points.get(top) || []).concat(text(p[2][2]))); } }
      const orderTask = (/** @type {number} */ id) => {
        const a = tasks.get(id)[2]; const x = old ? null : one(a[11], 'IFCTASKTIME', 'IFCTASKTIMERECURRING'); const at = (/** @type {number} */ i) => (x ? dayOf(text(x[2][i])) : ''); const status = text(a[old ? 6 : 7]); const day = at(17);
        return { id, guid: text(a[0]), name: text(a[2]), plan: roleFor(id), started: at(16), due: at(6) || at(5), day, done: !!day || status.trim().toUpperCase() === 'COMPLETED', status, points: points.get(id) || [] };
      };
      const asked = new Map(of('IFCACTIONREQUEST', 'IFCPROJECTORDER').map(([id, cls, a]) => [id, { id, order: cls === 'IFCPROJECTORDER', guid: text(a[0]), ident: text(a[5]), name: text(a[2]), about: text(a[3]), words: old ? '' : text(a[8]), kind: enumOf(a[6]) || '', status: text(a[7]),
        places: [], orders: [], tasks: [], documents: [], actors: [], codes: [], approval: null }]));
      for (const [, , a] of of('IFCRELASSIGNSTOCONTROL')) {
        const r = /** @type {any} */ (asked.get(refsOf(a[6])[0])); if (!r) continue;
        for (const id of refsOf(a[4])) {
          const other = asked.get(id); if (other) { if (!r.order && other.order && !r.orders.includes(id)) r.orders.push(id); continue; }
          const task = byId.get(id); if (task && task[1] === 'IFCTASK') { if (!r.tasks.some((/** @type {any} */ x) => x.id === id)) r.tasks.push(orderTask(id)); continue; }
          const own = groups.get(id); const n = own ? [own.cls, own.guid, own.name] : (got.names || {})[id]; if (n && !aside(String(n[0])) && !r.places.some((/** @type {any} */ x) => x.id === id)) r.places.push({ id, guid: n[1] || '', cls: String(n[0]), name: n[2] || '' });
        }
      }
      out.requests = Array.from(asked.values()).filter((r) => !r.order); out.orders = Array.from(asked.values()).filter((r) => r.order);

      const documentOf = (v) => {
        const r = one(v); if (!r) return null; const a = r[2];
        const said = (name, identification, location, more) => ({ name, identification, location, sum: ((SUM.exec(identification) || [])[1] || '').toLowerCase(), day: '', until: '', purpose: '', ...more });
        if (r[1] === 'IFCDOCUMENTINFORMATION') return said(text(a[1]), text(a[0]), old ? '' : text(a[3]), old ? {} : { day: dayOf(text(a[10])), until: dayOf(text(a[14])), purpose: text(a[4]) });
        if (r[1] !== 'IFCDOCUMENTREFERENCE') return null;
        const whole = !old && a[4] && a[4].r ? documentOf(a[4]) : null;
        return said(text(a[2]) || (whole ? whole.name : ''), text(a[1]) || (whole ? whole.identification : ''), text(a[0]) || (whole ? whole.location : ''), whole ? { day: whole.day, until: whole.until, purpose: whole.purpose } : {});
      };
      const papers = new Map(); for (const [, , a] of of('IFCRELASSOCIATESDOCUMENT')) { const key = a[5] && a[5].r; const x = papers.get(key) || Object.assign({ on: new Set() }, documentOf(a[5])); if (!key || x.name === undefined || x.name === 'StepIdGuard') continue; for (const id of refsOf(a[4])) x.on.add(id); papers.set(key, x); }
      out.papers = Array.from(papers.values()).map(({ on, ...x }) => Object.assign(x, { count: on.size, on: Array.from(on) }));
      const codeOf = (v) => {
        const r = one(v, 'IFCCLASSIFICATIONREFERENCE'); if (!r) return null;
        let up = one(r[2][3]); for (let n = 0; up && up[1] === 'IFCCLASSIFICATIONREFERENCE' && n < 20; n++) up = one(up[2][3]);
        return { code: text(r[2][1]), name: text(r[2][2]), system: up && up[1] === 'IFCCLASSIFICATION' ? text(up[2][3]) : '', uri: text(r[2][0]) };
      };
      const approvalOf = (v) => { const r = one(v, 'IFCAPPROVAL'); if (!r) return null; const a = r[2]; return old ? { name: text(a[5]), status: text(a[2]), day: '' } : { name: text(a[1]) || text(a[0]), status: text(a[4]), day: dayOf(text(a[3])) }; };
      const link = (cls, what) => { for (const [, , a] of of(cls)) { const on = refsOf(a[4]).filter((id) => events.has(id) || asked.has(id)); const x = on.length ? what(a) : null; if (x) for (const id of on) x(events.get(id) || asked.get(id)); } };
      link('IFCRELASSOCIATESDOCUMENT', (a) => { const x = documentOf(a[5]); return x && ((e) => e.documents.push(x)); });
      link('IFCRELASSOCIATESCLASSIFICATION', (a) => { const x = codeOf(a[5]); return x && ((e) => e.codes.push(x)); });
      link('IFCRELASSOCIATESAPPROVAL', (a) => { const x = approvalOf(a[5]); return x && ((e) => { e.approval = x; }); });
      const roleName = (v) => { const r = one(v, 'IFCACTORROLE'); return r ? (enumOf(r[2][0]) === 'USERDEFINED' ? text(r[2][1]) : enumOf(r[2][0]) || '') : ''; };
      link('IFCRELASSIGNSTOACTOR', (a) => {
        const actor = one(a[6], 'IFCACTOR'); const who = actor ? one(actor[2][5]) : null; const org = who && who[1] === 'IFCPERSONANDORGANIZATION' ? one(who[2][1]) : who;
        const x = { name: org && org[1] === 'IFCORGANIZATION' ? text(org[2][1]) : '', role: roleName(a[7]), person: !(org && org[1] === 'IFCORGANIZATION') };
        return actor && ((e) => e.actors.push(x));
      });
      if (!old) for (const [, , a] of of('IFCOBJECTIVE')) for (const id of refsOf(a[7])) { const m = byId.get(id); const v = m && m[1] === 'IFCMETRIC' && text(m[2][0]) === GOAL ? plain(m[2][9]) : null; if (typeof v === 'number' && v > 0 && v <= 1 && !out.goal) out.goal = { name: text(a[0]), share: v }; }
      out.events = Array.from(events.values()).sort((a, b) => (a.day === b.day ? b.id - a.id : !a.day ? 1 : !b.day ? -1 : a.day < b.day ? 1 : -1));
      return out;
    }
    /** @param {Uint8Array} bytes @returns {Promise<LogRead>} */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));
    /** What has been done, in the diary and of the plans. @param {LogRead} got */ const done = (got) => got.events.filter((e) => e.done);
    /** The events of one element, storey, building or site, by its GlobalId or its id in the file. @param {LogRead} got @param {string|number} key */
    const of = (got, key) => got.events.filter((e) => e.elements.some((x) => (typeof key === 'number' ? x.id === key : !!key && x.guid === key)));
    /** A kind in words; one of another program as it is written. @param {string} kind */
    function kindText(kind) {
      const i18n = D.require('ui/i18n'); const key = ['logbook.event.kind.', 'model.phase.type.'].map((x) => x + kind).find((x) => kind && i18n.has(x));
      return key ? i18n.t(key) : kind || i18n.t('logbook.event.kind.none');
    }
    return { DIARY, PLANS, SYSTEMS, WHAT, dayOf, roleOf, isDiary, read, load, done, of, kindText };
  });
})();
