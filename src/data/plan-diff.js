// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What two versions of a model say beside their elements and groups, for Jämför versioner (P-2093): the property set templates with
 * their property templates (IfcPropertySetTemplate), the work schedules with their tasks (IfcWorkSchedule, IfcTask) and the cost
 * schedules with their items (IfcCostSchedule, IfcCostItem). Read from the file's own records (data/step-pick) into the form that
 * data/group-diff compares: attributes as text, and lists that have no order (what is assigned, what a task follows, what a thing lies
 * under). Only a nesting (IfcRelNests) has an order in IFC, and is compared with it when one relation holds it. `apart` counts what a file
 * holds of planning that is not compared: work plans, calendars, resources, and baselines held against their schedules (P-2098).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-diff', ['data/step-pick', 'data/model-costs', 'data/model-basis', 'data/group-diff', 'ui/i18n'], (stepPick, costs, basis, groups, i18n) => {
    const { refsOf, enumOf, plain } = stepPick;
    /** The kinds in the order they are told, with their classes. */
    const KINDS = /** @type {Record<string, Record<string, string>>} */ ({
      templates: { IFCPROPERTYSETTEMPLATE: 'IfcPropertySetTemplate', IFCSIMPLEPROPERTYTEMPLATE: 'IfcSimplePropertyTemplate', IFCCOMPLEXPROPERTYTEMPLATE: 'IfcComplexPropertyTemplate' },
      schedules: { IFCWORKSCHEDULE: 'IfcWorkSchedule', IFCTASK: 'IfcTask' },
      costs: { IFCCOSTSCHEDULE: 'IfcCostSchedule', IFCCOSTITEM: 'IfcCostItem' } });
    const ASSIGN = ['IFCRELASSIGNSTOCONTROL', 'IFCRELASSIGNSTASKS', 'IFCRELASSIGNSTOPROCESS', 'IFCRELASSIGNSTOPRODUCT'];
    const WHAT = {
      classes: Array.from(new Set(Object.values(KINDS).flatMap((x) => Object.keys(x)).concat(costs.WHAT.classes, ['IFCRELSEQUENCE', 'IFCSCHEDULETIMECONTROL']))),
      follow: Array.from(new Set(costs.WHAT.follow.concat(['IFCTASKTIME', 'IFCTASKTIMERECURRING', 'IFCLAGTIME', 'IFCPROPERTYENUMERATION', 'IFCDATEANDTIME', 'IFCCALENDARDATE', 'IFCLOCALTIME']))), names: ASSIGN };
    /** The attributes compared, by their place in the record; IFC2X3 has others. @type {Record<string, Record<number, string>>} */
    const NOW = {
      IFCPROPERTYSETTEMPLATE: { 4: 'TemplateType' }, IFCCOMPLEXPROPERTYTEMPLATE: { 4: 'UsageName', 5: 'TemplateType' },
      IFCSIMPLEPROPERTYTEMPLATE: { 4: 'TemplateType', 5: 'PrimaryMeasureType', 6: 'SecondaryMeasureType', 10: 'Expression', 11: 'AccessState' },
      IFCWORKSCHEDULE: { 4: 'objekttyp', 5: 'Identification', 6: 'CreationDate', 8: 'Purpose', 9: 'Duration', 10: 'TotalFloat', 11: 'StartTime', 12: 'FinishTime', 13: 'PredefinedType' },
      IFCTASK: { 4: 'objekttyp', 5: 'Identification', 6: 'LongDescription', 7: 'Status', 8: 'WorkMethod', 9: 'IsMilestone', 10: 'Priority', 12: 'PredefinedType' },
      IFCCOSTSCHEDULE: { 4: 'objekttyp', 5: 'Identification', 6: 'PredefinedType', 7: 'Status', 8: 'SubmittedOn', 9: 'UpdateDate' }, IFCCOSTITEM: { 4: 'objekttyp', 5: 'Identification', 6: 'PredefinedType' } };
    /** @type {Record<string, Record<number, string>>} */
    const OLD = { IFCWORKSCHEDULE: NOW.IFCWORKSCHEDULE, IFCTASK: { 4: 'objekttyp', 5: 'Identification', 6: 'Status', 7: 'WorkMethod', 8: 'IsMilestone', 9: 'Priority' },
      IFCCOSTSCHEDULE: { 4: 'objekttyp', 7: 'SubmittedOn', 8: 'Status', 10: 'UpdateDate', 11: 'Identification', 12: 'PredefinedType' }, IFCCOSTITEM: { 4: 'objekttyp' } };
    /** A task's times: IfcTaskTime, and IFC2X3's IfcScheduleTimeControl. @type {Record<number, string>} */
    const TIME = { 4: 'ScheduleDuration', 5: 'ScheduleStart', 6: 'ScheduleFinish', 7: 'EarlyStart', 8: 'EarlyFinish', 9: 'LateStart', 10: 'LateFinish', 11: 'FreeFloat', 12: 'TotalFloat', 13: 'IsCritical', 14: 'StatusTime', 15: 'ActualDuration', 16: 'ActualStart', 17: 'ActualFinish', 18: 'RemainingTime', 19: 'Completion' };
    /** @type {Record<number, string>} */
    const OLDTIME = { 5: 'ActualStart', 6: 'EarlyStart', 7: 'LateStart', 8: 'ScheduleStart', 9: 'ActualFinish', 10: 'EarlyFinish', 11: 'LateFinish', 12: 'ScheduleFinish', 13: 'ScheduleDuration', 14: 'ActualDuration', 15: 'RemainingTime', 16: 'FreeFloat', 17: 'TotalFloat', 18: 'IsCritical', 19: 'StatusTime', 22: 'Completion' };
    /** What a file may hold of planning and is not compared, by the classes that are counted (P-2098). */
    const APART = { workplans: ['IFCWORKPLAN'], calendars: ['IFCWORKCALENDAR'],
      resources: ['IFCLABORRESOURCE', 'IFCCONSTRUCTIONEQUIPMENTRESOURCE', 'IFCCONSTRUCTIONMATERIALRESOURCE', 'IFCCONSTRUCTIONPRODUCTRESOURCE', 'IFCCREWRESOURCE', 'IFCSUBCONTRACTRESOURCE'] };
    /** A number without what a computation adds in its last digits. @param {number} n */
    const number = (n) => String(Number(n.toPrecision(12)));
    const two = (n) => String(Math.trunc(Number(n) || 0)).padStart(2, '0');

    /**
     * @typedef {{guid: string, typ: string, namn: string|null, fields: Record<string, string|null>, lists: Record<string, Map<string, string>>, order: Array<[string, string]>|null}} Entry lists: GlobalId → name
     * @param {any} got picked records (`WHAT`) @returns {{templates: Map<string, Entry>, schedules: Map<string, Entry>, costs: Map<string, Entry>, apart: Record<string, number>}} by GlobalId
     */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r])); const old = String(got.schema).startsWith('IFC2X'); const unit = basis.unitsOf(got.records);
      const record = (v) => { const r = refsOf(v)[0]; return r === undefined ? null : byId.get(r) || null; };
      /** IFC2X3's date, a record of its own, as IFC4 writes one. */
      const dateOf = (r) => {
        const day = r[1] === 'IFCCALENDARDATE' ? r : record(r[2][0]); const time = r[1] === 'IFCDATEANDTIME' ? record(r[2][1]) : null;
        if (!day || day[1] !== 'IFCCALENDARDATE') return null;
        return `${String(day[2][2]).padStart(4, '0')}-${two(day[2][1])}-${two(day[2][0])}` + (time && time[1] === 'IFCLOCALTIME' && time[2].slice(0, 3).some((x) => Number(x)) ? ` ${two(time[2][0])}:${two(time[2][1])}` : '');
      };
      const text = (v) => {
        if (v && v.r) { const r = byId.get(v.r); return r && /^IFC(DATEANDTIME|CALENDARDATE)$/.test(r[1]) ? dateOf(r) : null; }
        const x = v && v.e ? v.e : v && v.t && v.v && v.v.e ? v.v.e : plain(v);
        if (v && (v.e === 'T' || v.e === 'F')) return i18n.t(v.e === 'T' ? 'common.yes' : 'common.no');
        if (x === null || x === undefined || x === '') return null;
        if (typeof x === 'number') return number(x);
        const time = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(:\d\d(?:\.\d+)?)?(.*)$/.exec(x);
        if (!time) return x;
        const sec = time[3] && !/^:00(\.0+)?$/.test(time[3]) ? time[3] : '';
        return time[1] + (time[2] === '00:00' && !sec && !time[4] ? '' : ` ${time[2]}${sec}${time[4]}`);
      };
      const out = { templates: new Map(), schedules: new Map(), costs: new Map(), apart: /** @type {Record<string, number>} */ ({}) }; /** @type {Map<number, {kind: string, cls: string, e: Entry}>} */ const mine = new Map();
      for (const [kind, classes] of Object.entries(KINDS)) for (const cls of Object.keys(classes)) for (const [id, c, a] of got.records) {
        const guid = c === cls ? plain(a[0]) : null;
        if (typeof guid !== 'string' || !guid || out[kind].has(guid)) continue;
        const fields = /** @type {Record<string, string|null>} */ ({ namn: text(a[2]), beskrivning: text(a[3]) });
        for (const [i, name] of Object.entries((old ? OLD : NOW)[cls] || {})) fields[name] = text(a[i]);
        const e = /** @type {Entry} */ ({ guid, typ: classes[cls], namn: fields.namn || fields.Identification || null, fields, lists: { under: new Map() }, order: null });
        mine.set(id, { kind, cls, e }); out[kind].set(guid, e);
      }
      /** What a reference leads to: its GlobalId, and its name or class. @returns {[string, string]} */
      const named = (id) => {
        const own = mine.get(id); if (own) return [own.e.guid, own.e.namn || own.e.typ];
        const r = byId.get(id); const n = r ? [r[1], plain(r[2][0]), plain(r[2][2])] : (got.names || {})[id] || [];
        return [String(n[1] || '#' + id), String(n[2] || n[0] || '#' + id)];
      };
      const put = (e, list, [guid, name]) => { (e.lists[list] = e.lists[list] || new Map()).set(guid, name); };
      const nests = new Map();
      for (const [id, cls, a] of got.records) {
        const own = mine.get(id);
        if (cls === 'IFCPROPERTYSETTEMPLATE' && own) {
          own.e.fields.ApplicableEntity = Array.from(new Set(String(text(a[5]) || '').split(',').map((x) => x.trim()).filter(Boolean))).sort().join(', ') || null;
          for (const x of refsOf(a[6])) { const p = mine.get(x); if (p) put(p.e, 'under', named(id)); }
        } else if (cls === 'IFCCOMPLEXPROPERTYTEMPLATE' && own) { for (const x of refsOf(a[6])) { const p = mine.get(x); if (p) put(p.e, 'under', named(id)); } }
        else if (cls === 'IFCSIMPLEPROPERTYTEMPLATE' && own) {
          const values = record(a[7]); own.e.fields.Enumerators = values && Array.isArray(values[2][1]) ? values[2][1].map(text).filter(Boolean).join(', ') || null : null;
          for (const [i, name] of [[8, 'PrimaryUnit'], [9, 'SecondaryUnit']]) { const u = refsOf(a[i]).length ? unit(refsOf(a[i])[0]) : null; own.e.fields[name] = u ? u.symbol || u.kind : null; }
        } else if (cls === 'IFCTASK' && own && !old) { const time = record(a[11]); for (const [i, name] of Object.entries(TIME)) own.e.fields[name] = time ? text(time[2][i]) : null; }
        else if (cls === 'IFCRELNESTS') {
          const whole = refsOf(a[4])[0]; const top = mine.get(whole); const under = top ? refsOf(a[5]).filter((x) => { const k = mine.get(x); return !!k && k.kind === top.kind; }) : [];
          if (!top || !under.length) continue;
          for (const x of under) put(/** @type {any} */ (mine.get(x)).e, 'under', named(whole));
          nests.set(whole, (nests.get(whole) || 0) + 1); top.e.order = nests.get(whole) === 1 ? under.map(named) : null;
        } else if (cls === 'IFCRELSEQUENCE') {
          const to = mine.get(refsOf(a[5])[0]); const from = refsOf(a[4])[0];
          if (!to || !mine.has(from)) continue;
          const lag = record(a[6]); const [guid, name] = named(from); const how = [text(a[7]), lag ? text(lag[2][3]) : text(a[6]), lag && enumOf(lag[2][4]) === 'WORKTIME' ? 'WORKTIME' : null].filter(Boolean).join(' ');
          put(to.e, 'after', [guid + ' ' + how, name + (how ? ` (${how})` : '')]);
        } else if (cls === 'IFCRELASSIGNSTOPRODUCT') { for (const x of refsOf(a[4])) { const k = mine.get(x); if (k) for (const p of refsOf(a[6])) put(k.e, 'products', named(p)); } }
        else if (ASSIGN.includes(cls)) {
          const to = refsOf(a[6])[0]; const top = mine.get(to); const time = cls === 'IFCRELASSIGNSTASKS' ? record(a[7]) : null;
          for (const x of refsOf(a[4])) {
            const k = mine.get(x);
            if (k && time && time[1] === 'IFCSCHEDULETIMECONTROL') for (const [i, name] of Object.entries(OLDTIME)) k.e.fields[name] = text(time[2][i]);
            if (!top) continue;
            // A task in its schedule and an item in its own lie under it; anything else is assigned.
            if (k && k.kind === top.kind && /SCHEDULE$/.test(top.cls)) put(k.e, 'under', named(to)); else put(top.e, 'assigned', named(x));
          }
        }
      }
      // The amounts as the cost view has them (data/model-costs): a price per unit, the quantities, and what they make.
      const sums = costs.read(got); const money = (n) => (n === null || n === undefined ? null : number(n) + (sums.currency ? ' ' + sums.currency : ''));
      for (const [id, k] of sums.items) {
        const own = mine.get(id); if (!own) continue;
        const values = k.values.filter((v) => v.amount !== null);
        own.e.fields.CostValues = k.values.map((v) => [v.amount === null ? '' : money(v.amount) + (v.basis ? ` / ${v.basis.value === 1 ? '' : number(v.basis.value) + ' '}${v.basis.unit}` : ''), v.category ? `(${v.category})` : ''].filter(Boolean).join(' ')).filter(Boolean).sort().join(' + ') || null;
        own.e.fields.CostQuantities = k.quantities.map((q) => [q.name, number(q.value), q.unit].filter(Boolean).join(' ')).sort().join(' + ') || null;
        own.e.fields.Cost = values.length ? money(k.total) : null;
      }
      for (const s of sums.schedules) { const own = mine.get(s.id); if (own) own.e.fields.Total = s.roots.length ? money(s.total) : null; }
      for (const [kind, classes] of Object.entries(APART)) out.apart[kind] = classes.reduce((n, c) => n + ((got.counts || {})[c] || 0), 0);
      out.apart.baselines = Array.from(out.schedules.values()).filter((e) => e.typ === 'IfcWorkSchedule' && e.fields.PredefinedType === 'BASELINE').length;
      return out;
    }
    /** @param {Uint8Array} bytes */
    const plansOf = async (bytes) => read(await stepPick.pick(bytes, WHAT));
    const both = (/** @type {'classes'|'names'} */ k) => Array.from(new Set(WHAT[k].concat(groups.WHAT[k]))); const ALL = { classes: both('classes'), follow: WHAT.follow, names: both('names') };
    /** The groups and the plans of a file, read through once for both (P-2184). @param {Uint8Array} bytes */
    async function allOf(bytes) { const got = await stepPick.pick(bytes, ALL); return { groups: groups.read(got), plans: read(got) }; }
    return { KINDS: Object.keys(KINDS), WHAT, read, plansOf, allOf };
  });
})();
