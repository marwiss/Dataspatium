// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The logbook goes on in a new model of the building (P-2006): what differs from the earlier model becomes proposals for events (`proposals`), and the earlier
 * diary's events are written again in the new one (`carry`), linked by GlobalId. The earlier one is another model in the app, or a logbook handed over
 * (analysis/logbook readEarlier). An event carried has the GlobalId of the one it was in its Identification, so that it is never carried twice. What was
 * done of a plan is entered under the same task in the new model's plan, found by its GlobalId or by its kind and a name that only one has (P-2178), else in the diary. What was done to
 * something the new model does not have stands on its storey, or the building, with the thing's name and GlobalId in the text. A proposal has no day: the person
 * gives it. Without a GlobalId in common nothing is proposed. All is pure but `gather`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/logbook-follow', ['data/log-events', 'data/log-steps', 'data/datasets', 'data/guid-moves', 'analysis/schedule'], (logEvents, logSteps, datasets, guidMoves, schedule) => {
    const clean = (v) => String(v === null || v === undefined ? '' : v).trim(); const upper = (v) => clean(v).toUpperCase(); const say = (/** @type {string} */ key, /** @type {any} */ p) => D.require('ui/i18n').t(key, p); const uniq = (list) => Array.from(new Set(list));
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/; const ENTRY = 'LOGBOOKENTRY'; const DOWN = ['REMOVAL', 'DISMANTLE', 'DEMOLITION'];
    /** The order of the proposals: what is new, gone and changed. */ const KINDS = ['INSTALLATION', 'REMOVAL', 'RENOVATION'];
    /** The most characters of a text with what is gone, and the events read from a file. */ const MOST_TEXT = 9000; const MOST_EVENTS = 20000;
    /** The core's unit for the measure an amount is told in. @type {Record<string, string>} */ const UNITS = { kg: 'kg', 'm³': 'm3', 'm²': 'm2', m: 'm', '': 'pcs' };
    /** An address the core takes. */ const ADDRESS = /^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/;

    /**
     * @typedef {{id?: number, guid: string, cls: string, name: string, type: string, storey: string}} FollowPart
     * @typedef {{parts: FollowPart[], places: Array<{guid: string, cls: string, name: string}>, moves?: Record<string, string>, known?: Set<string>}} FollowModel parts: the elements; places: site, buildings and storeys; known: every GlobalId something can be done to; moves: what they were called before
     * @typedef {{key: string, kind: string, cls: string, type: string, before: string, parts: FollowPart[]}} Proposal before: the type it had, when that is what changed
     * @typedef {{key: string, event: any, gone: string[], task: string, events: any}} Carried event: as it was; task: the name of the plan's task it is entered under; gone: what it was done to that the model does not have; events: as data/log-steps takes it
     */
    /** What a model has. @param {string} id its dataset @returns {Promise<FollowModel>} */
    async function gather(id) {
      const { engine } = await datasets.ensureOpen(id); const exec = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const rows = await exec("select id, guid, typ, namn, typnamn, vaning, kategori from data where guid is not null and guid <> ''"); const args = (r) => schedule.argsOf(String(r[1] || ''));
      const places = (await exec("select upper(typ), attribut from _entities where upper(typ) in ('IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY') order by id")).map((r) => { const a = args(r); return { guid: clean(a[0]), cls: String(r[0]), name: clean(a[2]) }; });
      return { parts: rows.filter((r) => r[6] === 'byggdel').map((r) => ({ id: Number(r[0]), guid: clean(r[1]), cls: clean(r[2]), name: clean(r[3]), type: clean(r[4]), storey: clean(r[5]) })), places, known: new Set(rows.map((r) => clean(r[1])).concat(places.map((x) => x.guid))), moves: await guidMoves.of(id) };
    }
    /** An earlier logbook's elements as parts. @param {any} earlier analysis/logbook readEarlier's @returns {FollowPart[]} */
    const partsOf = (earlier) => (earlier.elements || []).map((e) => ({ guid: e.guid, cls: e.cls, name: e.name || '', type: e.product || '', storey: e.storey || '' }));
    /** Finds in the new model what was called something, there or before: its GlobalId, '' when it is not there. @param {FollowModel} now */
    function finder(now) {
      const has = now.known || new Set(now.parts.concat(/** @type {any[]} */ (now.places)).map((x) => x.guid)); const moves = now.moves || {};
      return (/** @type {string} */ guid) => (!guid ? '' : has.has(guid) ? guid : Object.prototype.hasOwnProperty.call(moves, guid) && has.has(moves[guid]) ? moves[guid] : '');
    }
    /** What the steps that wait name. @param {any[]} ops */
    const waiting = (ops) => JSON.stringify((ops || []).filter((op) => op && ['create_task', 'assign_phase', 'set_entity_attributes'].includes(op.tool)));
    const nameOf = (/** @type {{cls: string, name: string, guid: string}} */ x) => `${x.name || x.cls} (${x.guid})`;

    /**
     * What is new, gone or of another type, by class and type, without what the diary or the steps that wait say already. @param {FollowPart[]} was @param {FollowModel} now
     * @param {any} read the new model's diary (data/log-events) @param {any[]} [ops] @returns {{shared: number, list: Proposal[]}} shared: how many elements both have; without any, nothing is proposed
     */
    function proposals(was, now, read, ops = []) {
      const find = finder(now); const to = new Map(now.parts.map((x) => [x.guid, x])); const taken = new Set(); const rows = new Map(); const wait = waiting(ops); let shared = 0;
      const done = logEvents.done(read); const on = (kinds) => new Set(done.filter((e) => kinds.includes(e.kind)).flatMap((e) => e.elements.map((x) => x.guid)));
      const said = { INSTALLATION: on(['INSTALLATION']), RENOVATION: on(['RENOVATION', 'INSTALLATION']) }; const gone = done.filter((e) => DOWN.includes(e.kind)).map((e) => e.about).join(' ');
      const put = (/** @type {string} */ kind, /** @type {FollowPart} */ x, before = '') => {
        if (wait.includes(x.guid) || (kind === 'REMOVAL' ? gone.includes(x.guid) : said[kind].has(x.guid))) return;
        const key = JSON.stringify([kind, upper(x.cls), x.type, before]); if (!rows.has(key)) rows.set(key, { key, kind, cls: x.cls, type: x.type, before, parts: [] }); rows.get(key).parts.push(x);
      };
      for (const x of was) {
        if (!x.guid) continue; const guid = find(x.guid); const own = to.get(guid);
        if (!guid) { put('REMOVAL', x); continue; } if (!own || taken.has(guid)) continue;
        taken.add(guid); shared++; if (own.type !== x.type || upper(own.cls) !== upper(x.cls)) put('RENOVATION', own, x.type || x.cls);
      }
      if (!shared) return { shared, list: [] };
      for (const x of now.parts) if (!taken.has(x.guid)) put('INSTALLATION', x);
      return { shared, list: Array.from(rows.values()).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.parts.length - a.parts.length || a.cls.localeCompare(b.cls) || a.type.localeCompare(b.type)) };
    }
    /** A proposal in words. @param {Proposal} p */
    const proposalText = (p) => say('logbook.follow.' + p.kind, { n: p.parts.length, what: p.type || p.cls, before: p.before });
    /** Texts put together to no more than a description holds. @param {string[]} list @returns {string[]} */
    function packed(list) { const out = ['']; for (const x of list) { const last = out[out.length - 1]; if (last && last.length + x.length + 2 > MOST_TEXT) out.push(x); else out[out.length - 1] = last ? `${last}, ${x}` : x; } return out; }
    /** Where the things stood that the new model does not have: their storeys there, else the building. @param {Array<string>} storeys @param {FollowModel} now @returns {string[]} */
    function placesFor(storeys, now) {
      const by = new Map(now.places.filter((x) => x.cls === 'IFCBUILDINGSTOREY' && x.name).map((x) => [x.name.toLowerCase(), x.guid])); const own = uniq(storeys.map((x) => by.get(clean(x).toLowerCase()) || ''));
      const building = now.places.find((x) => x.cls === 'IFCBUILDING') || now.places[0]; return own.length && own.every(Boolean) ? own : building ? [building.guid] : [];
    }
    /** A proposal as events, on the day the person gives. @param {Proposal} p @param {string} day @param {FollowModel} now @returns {any[]} */
    function eventsOf(p, day, now) {
      const at = logEvents.dayOf(day); if (!at) throw new Error(say('logbook.follow.err.day')); const base = { name: proposalText(p), kind: p.kind, day: at };
      if (p.kind !== 'REMOVAL') return [Object.assign(base, { elements: p.parts.map((x) => x.guid) })];
      return packed(p.parts.map(nameOf)).map((about) => Object.assign({}, base, { about, elements: placesFor(p.parts.map((x) => x.storey), now) }));
    }

    /** What an event is known by from one model to the next: the GlobalId it had first. @param {any} e */
    const keyOf = (e) => { const last = clean(e.ident).split(/\s+/).pop() || ''; return GUID.test(last) ? last : e.guid; };
    /** The task of the new model's plan that an event was done of, null for one in the diary or without its like there. @param {any} e @param {string} key @param {any} read */
    function plannedFor(e, key, read) {
      const plan = e.plan && read.plans[e.plan] ? e.plan : ''; if (!plan) return null; const list = read.events.filter((x) => x.plan === plan && !(x.done && x.parent)); const own = list.find((x) => [e.parent, key].filter(Boolean).some((g) => x.guid === g || keyOf(x) === g)); if (own) return own;
      const name = clean(e.name).toLowerCase(); const like = list.filter((x) => !x.done && name && clean(x.name).toLowerCase() === name && x.kind === e.kind); return like.length === 1 ? like[0] : null;
    }
    /**
     * The events of an earlier diary that the new model does not have, the earliest first, as data/log-steps takes them. @param {any[]} events data/log-events' or a file's @param {FollowPart[]} was the earlier model's elements
     * @param {FollowModel} now @param {any} read the new model's diary @param {any[]} [ops] @returns {{list: Carried[], had: number, undated: number}} had: how many are there already; undated: those without a day, which cannot be carried
     */
    function carry(events, was, now, read, ops = []) {
      const find = finder(now); const wait = waiting(ops); const storeyOf = new Map(was.map((x) => [x.guid, x.storey])); const ROLES = D.require('ai/write-tools').ROLES;
      const count = new Map(); for (const e of events) count.set(keyOf(e), (count.get(keyOf(e)) || 0) + 1); const there = new Set(read.events.filter((e) => e.done).flatMap((e) => [e.guid, keyOf(e)]));
      const list = /** @type {Carried[]} */ ([]); let had = 0; let undated = 0;
      for (const e of events) {
        if (!e.done) continue; let key = keyOf(e); if (/** @type {number} */ (count.get(key)) > 1) key = e.guid; if (!key) continue;
        if (there.has(key) || wait.includes(key)) { had++; continue; } if (!e.day) { undated++; continue; }
        const elements = /** @type {string[]} */ ([]); const lost = /** @type {any[]} */ ([]);
        for (const x of e.elements) {
          const cls = upper(x.cls); const guid = find(x.guid); const same = guid ? null : now.places.find((y) => y.cls === cls && (cls !== 'IFCBUILDINGSTOREY' || (!!x.name && y.name.toLowerCase() === x.name.toLowerCase())));
          if (guid || same) elements.push(guid || /** @type {any} */ (same).guid); else lost.push(x);
        }
        // The day a product was entered says nothing of the building: what is gone is left out, and so is one with nothing left.
        const entry = e.kind === ENTRY; if (entry && !elements.length) continue; const gone = entry ? [] : lost.map(nameOf); if (gone.length) elements.push(...placesFor(lost.map((x) => storeyOf.get(x.guid) || ''), now));
        const amounts = []; const told = []; for (const a of e.amounts) { const unit = UNITS[a.unit]; if (a.value > 0 && unit && (unit !== 'pcs' || Number.isInteger(a.value))) amounts.push({ name: a.name, code: a.code, value: a.value, unit }); else if (a.value !== null) told.push([a.code, a.name, a.value, a.unit].filter((x) => x !== '').join(' ')); }
        const about = [e.about, told.join(', '), gone.length ? say('logbook.follow.gone', { names: packed(gone)[0] }) : ''].filter(Boolean).map((x, i, l) => (i < l.length - 1 && !/[.!?]$/.test(x) ? x + '.' : x)).join(' ').slice(0, MOST_TEXT + 900);
        const task = plannedFor(e, key, read);
        list.push({ key, event: e, gone, task: task ? task.name || logEvents.kindText(task.kind) : '', events: Object.assign(task ? { parent: task.guid } : {}, { name: e.name || logEvents.kindText(e.kind), about, kind: e.kind, day: e.day, from: e.from, identification: clean(e.ident).split(/\s+/).pop() === key ? e.ident : [e.ident, key].filter(Boolean).join(' '), elements: uniq(elements),
          documents: e.documents.map((d) => ({ name: d.name, sum: d.sum, identification: d.identification || (ADDRESS.test(d.location) ? '' : d.location), location: ADDRESS.test(d.location) ? d.location : '', day: d.day, until: d.until, purpose: d.purpose })).filter((d) => d.name || d.identification || d.location),
          actors: e.actors.filter((a) => a.name && !a.person).map((a) => (!a.role || ROLES.includes(a.role) ? { name: a.name, role: a.role } : { name: a.name, userRole: a.role })), codes: e.codes.filter((c) => c.system && (c.name || c.code)).map((c) => ({ system: c.system, code: c.code, name: c.name || c.code, uri: ADDRESS.test(c.uri) ? c.uri : '' })), amounts,
          approval: e.approval && (e.approval.name || e.approval.status) ? { name: e.approval.name, status: e.approval.status, day: e.approval.day } : null }) });
      }
      return { list: list.sort((a, b) => (a.event.day < b.event.day ? -1 : a.event.day > b.event.day ? 1 : 0)), had, undated };
    }
    /** As many of the events as the change set has room for, in order, with their steps. @param {any} read @param {any[]} ops @param {any[]} events @param {number} most the steps a change set holds @returns {{steps: any[], n: number}} */
    function fitting(read, ops, events, most) {
      const room = most - ops.length; let steps = /** @type {any[]} */ ([]); let n = 0;
      while (n < events.length) { const next = logSteps.all(read, ops, events.slice(0, n + 1)); if (next.length > room) break; steps = next; n++; }
      return { steps, n };
    }

    /** The events of a logbook's data file, every field read as what it has to be, as the file can come from anyone. @param {any} given @returns {any[]} */
    function eventsFrom(given) {
      const list = (v, most = 500) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, most) : []); const s = (v, most = 255) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, most) : ''); const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      return list(given, MOST_EVENTS).filter((e) => GUID.test(s(e.guid))).map((e) => {
        const day = logEvents.dayOf(e.day); const from = logEvents.dayOf(e.from);
        return { guid: s(e.guid), ident: s(e.ident, 170), name: s(e.name, 200), about: s(e.about, 5000), kind: s(e.kind, 60).toUpperCase(), plan: s(e.plan, 60).toUpperCase(), parent: GUID.test(s(e.parent)) ? s(e.parent) : '', day, from: from && from < day ? from : '', done: e.done !== false, elements: list(e.elements, MOST_EVENTS).map((x) => ({ guid: s(x.guid), cls: s(x.cls), name: s(x.name) })).filter((x) => GUID.test(x.guid)),
          documents: list(e.documents).map((d) => ({ name: s(d.name), identification: s(d.identification), location: s(d.location, 2000), sum: /^[0-9a-f]{64}$/.test(s(d.sum)) ? s(d.sum) : '', day: logEvents.dayOf(d.day), until: logEvents.dayOf(d.until), purpose: s(d.purpose) })),
          codes: list(e.codes).map((c) => ({ code: s(c.code, 200), name: s(c.name, 200), system: s(c.system, 200), uri: s(c.uri, 2000) })), actors: list(e.actors).map((a) => ({ name: s(a.name), role: s(a.role), person: a.person === true })),
          amounts: list(e.amounts).map((a) => ({ name: s(a.name, 200), code: s(a.code, 200), value: n(a.value), unit: s(a.unit, 20) })), approval: e.approval && typeof e.approval === 'object' ? { name: s(e.approval.name, 200), status: s(e.approval.status, 200), day: logEvents.dayOf(e.approval.day) } : null };
      });
    }
    return { gather, partsOf, proposals, proposalText, eventsOf, keyOf, carry, fitting, eventsFrom };
  });
})();
