// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A schedule read from a planning program (io/schedule-files) into the model (P-690): what differs between the file and the model's
 * schedule, as steps of the core (create_work_schedule, create_task, set_task_time, link_tasks, move_task, set_entity_attributes). A task is
 * found again by its Identification, which is what the program names it by; one without is found by its name, also when the program has
 * numbered it (P-1538). A task found keeps its
 * GlobalId and the elements it is linked to, and gets the file's name, days, share done, order and place (P-1433). A task that only the
 * model has is told, never removed. A summary task gets no days of its own: it spans its
 * parts. The steps are in such an order that any first part of them can be taken: a change set holds 200, so a large file is read, its
 * steps approved, and then read again for the rest. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/schedule-import', ['data/model-schedule', 'io/schedule-files', 'ai/model-ops', 'data/cost-import'], (schedule, files, catalogue, costImport) => {
    const { ENUMS } = catalogue;
    const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
    /** What a file's task is known by. @param {any} k @param {'uid'|'code'} by */
    const codeOf = (k, by) => (by === 'code' ? k.code || k.uid : k.uid || k.code);
    const keyOf = (code, name) => (clean(code) ? 'id:' + clean(code) : 'name:' + clean(name).toLowerCase());
    /** The tasks of a schedule in the model by key; a key that two have is no key. @param {any} model @param {number|null} target */
    function known(model, target) {
      const out = new Map(); const twice = new Set();
      for (const { task } of model && target !== null ? schedule.rowsOf(model, target) : []) { const key = keyOf(task.identification, task.name); if (out.has(key)) twice.add(key); else out.set(key, task); }
      for (const key of twice) out.delete(key);
      return { tasks: out, twice };
    }
    /** The model's schedule that is a file's project: by its identification, else by its name. @param {any} model @param {any} project @returns {number|null} */
    function targetOf(model, project) {
      const list = model ? model.schedules.filter((s) => s.id) : [];
      const same = (a, b) => !!clean(a) && clean(a).toLowerCase() === clean(b).toLowerCase();
      const got = list.find((s) => same(s.identification, project.id)) || list.find((s) => same(s.name, project.name));
      return got ? got.id : null;
    }
    /** By which of the file's two names the schedule's tasks are known: the one that finds the most, the unique id when they find as many. */
    function byOf(project, model, target) {
      const have = known(model, target).tasks;
      const hits = (by) => project.tasks.filter((k) => have.has(keyOf(codeOf(k, by), k.name)) && codeOf(k, by)).length;
      return hits('code') > hits('uid') ? 'code' : 'uid';
    }

    /**
     * @param {any} project io/schedule-files' @param {any} model data/model-schedule's read
     * @param {{target: number|null, by: 'uid'|'code', name?: string, room: number}} options target: the schedule in the model, null for a new one; room: how many steps the change set has left
     * @returns {{steps: Array<{tool: string, args: any}>, total: number, made: number, changed: number, links: number, unlinked: number, same: number, gone: any[], moved: number, twice: number}}
     *   steps: those there is room for; total: all of them; the counts are of the whole file
     */
    function diff(project, model, options) {
      const { target, by } = options; const old = /^IFC2X/.test(String((model && model.schema) || ''));
      const have = known(model, target); const steps = /** @type {Array<{tool: string, args: any}>} */ ([]);
      const out = { made: 0, changed: 0, links: 0, unlinked: 0, same: 0, gone: /** @type {any[]} */ ([]), moved: 0, twice: 0 };
      let refs = 0; const step = (tool, args) => { steps.push({ tool, args }); return tool.startsWith('create_') ? `new-${++refs}` : ''; };
      const rows = project.tasks; const ids = /** @type {Array<number|string|null>} */ (rows.map(() => null)); const met = new Map(); const skip = new Set();
      const named = new Map(); const nameKey = (/** @type {any} */ k) => keyOf('', k.name); for (const k of rows) named.set(nameKey(k), (named.get(nameKey(k)) || 0) + 1);
      rows.forEach((k, i) => {
        const key = keyOf(codeOf(k, by), k.name);
        if (met.has(key) || have.twice.has(key)) { skip.add(i); out.twice++; return; }
        met.set(key, i);
        // A name key is there only for a task of the model without an Identification.
        const task = have.tasks.get(key) || (named.get(nameKey(k)) === 1 ? have.tasks.get(nameKey(k)) : null);
        if (task) ids[i] = task.id;
      });
      const place = new Map(); ids.forEach((id, i) => { if (id !== null) place.set(id, i); });
      const parentOf = (i) => { let p = rows[i].parent; while (p !== null && skip.has(p)) p = rows[p].parent; return p; };
      // Where each task stands in the model and where it is to stand (cost-import's places): a new one is known by its row until it has its ref.
      const keys = /** @type {Array<number|string|null>} */ (ids.map((id, i) => (id !== null ? id : skip.has(i) ? null : 'row-' + i)));
      const refOf = (/** @type {any} */ key) => (typeof key === 'string' ? ids[Number(key.slice(4))] : key);
      const over = (/** @type {number} */ i) => { const p = parentOf(i); return p === null ? null : keys[p]; };
      const now = /** @type {Map<any, any>} */ (new Map()); const mine = new Map(target === null || !model ? [] : [...model.tasks].filter(([, k]) => k.schedule === target));
      for (const [id, k] of mine) now.set(id, k.parent);
      const goal = new Map(now); const made = keys.flatMap((id, i) => (typeof id === 'string' ? [{ id, parent: over(i) }] : [])); for (const x of made) goal.set(x.id, x.parent);
      const moves = target === null ? [] : costImport.places({ rows: rows.map((_, i) => ({ parent: parentOf(i) })), ids: keys, target, roots: (model.schedules.find((s) => s.id === target) || { roots: [] }).roots, items: mine, met: new Set(place.keys()), made });
      for (const x of moves) goal.set(x.id, x.parent);
      /** Whether one of two tasks is a part of the other in a tree, which the core gives no order. */
      const within = (/** @type {Map<any, any>} */ tree, /** @type {any} */ a, /** @type {any} */ b) => [[a, b], [b, a]].some(([x, y]) => { for (let at = tree.get(x), n = 0; at !== null && at !== undefined && n < 100; at = tree.get(at), n++) if (at === y) return true; return false; });
      /** The order there is after the steps so far: from and to by key. */
      const held = /** @type {Map<string, any>} */ (new Map()); const hold = (/** @type {any} */ x) => held.set(x.from + '>' + x.to, x);
      for (const [id, k] of mine) for (const a of k.after) hold({ from: a.id, to: id, type: a.type || 'FINISH_START', lag: Math.round(files.lagDays(a.lag) || 0), work: !!a.work });
      // The order the file no longer has goes first, so that one turned round closes no circle on the way.
      for (const [id, i] of place) for (const a of model.tasks.get(id).after) if (place.has(a.id) && !rows[i].after.some((x) => ids[x.from] === a.id)) { step('link_tasks', { from: a.id, to: id, remove: true }); held.delete(a.id + '>' + id); out.unlinked++; }
      let into = /** @type {any} */ (target);
      if (target === null) {
        const code = clean(project.id);
        into = step('create_work_schedule', { name: clean(options.name) || clean(project.name) || D.t('schedule4d.title'), identification: code || (old ? clean(options.name) || clean(project.name) || D.t('schedule4d.title') : null), predefined_type: 'PLANNED' });
      }
      const done = new Set(); const waiting = new Map(); const later = new Map();
      // What follows each task from higher up in the file, whose order waits for it.
      rows.forEach((k, i) => { if (!skip.has(i)) for (const a of k.after) if (a.from > i && !skip.has(a.from)) { if (!later.has(a.from)) later.set(a.from, []); later.get(a.from).push([i, a]); } });
      const kept = new Set(); const late = /** @type {Array<[number, any]>} */ ([]);
      /** The order between two tasks both in place, the later of them just made or found. One against what is its whole until the moves waits for them. */
      const link = (to, a) => {
        const is = typeof ids[to] === 'number' && typeof ids[a.from] === 'number' ? model.tasks.get(ids[to]).after.find((x) => x.id === ids[a.from]) : null;
        const lag = is ? files.lagDays(is.lag) : null;
        if (is && (is.type || 'FINISH_START') === a.type && lag !== null && Math.abs(lag - a.lag) < 1e-6) return;
        if (within(goal, keys[to], keys[a.from])) return;
        if (within(now, keys[to], keys[a.from])) { late.push([to, a]); return; }
        step('link_tasks', { from: ids[a.from], to: ids[to], type: a.type, lag: a.lag }); hold({ from: keys[a.from], to: keys[to], type: a.type, lag: a.lag, work: false }); out.links++;
      };
      rows.forEach((k, i) => {
        if (skip.has(i)) return;
        const code = clean(codeOf(k, by)); const task = typeof ids[i] === 'number' ? model.tasks.get(ids[i]) : null;
        const point = k.milestone && !k.summary; const own = !k.summary;
        const start = own ? k.start || k.finish : ''; const finish = own ? k.finish || k.start : '';
        const time = /** @type {any} */ ({});
        if (task) {
          const before = steps.length; const attributes = /** @type {any} */ ({});
          if (clean(task.name) !== k.name) attributes.Name = k.name;
          if (!!task.milestone !== point && own) attributes.IsMilestone = point;
          if (Object.keys(attributes).length) step('set_entity_attributes', { id: task.id, attributes });
          if (own && start && (schedule.dayOf(start) !== task.start || (!point && schedule.dayOf(finish) !== task.finish))) Object.assign(time, point ? { start } : { start, finish });
          if (own && k.done !== null && Math.abs(k.done - (task.completion || 0)) > 1e-6) time.completion = k.done;
          if (own && k.actualStart && schedule.dayOf(k.actualStart) !== task.actualStart) time.actual_start = k.actualStart;
          if (own && k.actualFinish && schedule.dayOf(k.actualFinish) !== task.actualFinish) time.actual_finish = k.actualFinish;
          if (Object.keys(time).length) step('set_task_time', Object.assign({ task: task.id }, time));
          if (steps.length > before) out.changed++; else { out.same++; kept.add(task.id); }
        } else {
          // What it follows straight away and is in place goes into the same step.
          now.set(keys[i], over(i));
          const straight = k.after.filter((a) => done.has(a.from) && ![now, goal].some((tree) => within(tree, keys[i], keys[a.from])) && a.type === 'FINISH_START' && a.lag === 0).slice(0, catalogue.LIMITS.max_ids);
          const parent = refOf(over(i));
          ids[i] = step('create_task', { schedule: parent === null ? into : null, parent, name: k.name, identification: code || (old ? k.name : null), predefined_type: !old && ENUMS.task_types.includes(k.type) ? k.type : null, milestone: point || null,
            start: start || null, finish: point ? null : finish || null, after: straight.length ? straight.map((a) => ids[a.from]) : null });
          out.made++; out.links += straight.length;
          for (const a of straight) { if (!waiting.has(i)) waiting.set(i, new Set()); waiting.get(i).add(a); hold({ from: keys[a.from], to: keys[i], type: a.type, lag: 0, work: false }); }
          if (own && k.done) time.completion = k.done;
          if (own && k.actualStart) time.actual_start = k.actualStart;
          if (own && k.actualFinish) time.actual_finish = k.actualFinish;
          if (Object.keys(time).length) step('set_task_time', Object.assign({ task: ids[i] }, time));
        }
        done.add(i);
        // The order against the tasks in place already, both ways.
        for (const a of k.after) if (done.has(a.from) && !(waiting.get(i) || new Set()).has(a)) link(i, a);
        for (const [to, a] of later.get(i) || []) if (done.has(to)) link(to, a);
      });
      // Then the places. An order that a move would put between a task and its own whole goes before it, and comes back where it is none in the end.
      const again = /** @type {any[]} */ ([]);
      for (const x of moves) {
        now.set(x.id, x.parent);
        for (const [key, l] of held) if (within(now, l.from, l.to)) { step('link_tasks', { from: refOf(l.from), to: refOf(l.to), remove: true }); held.delete(key); if (within(goal, l.from, l.to)) out.unlinked++; else again.push(l); }
        step('move_task', Object.assign({ task: refOf(x.id) }, x.before !== null ? { before: refOf(x.before) } : x.parent !== null ? { parent: refOf(x.parent) } : { schedule: target }));
        if (typeof x.id === 'number') { out.moved++; if (kept.delete(x.id)) out.same--; }
      }
      for (const l of again) step('link_tasks', { from: refOf(l.from), to: refOf(l.to), type: l.type, lag: l.lag, worktime: l.work || null });
      for (const [to, a] of late) link(to, a);
      for (const task of have.tasks.values()) if (!place.has(task.id)) out.gone.push(task);
      const room = Math.max(0, options.room);
      return Object.assign({ steps: steps.slice(0, room), total: steps.length }, out);
    }
    return { diff, targetOf, byOf, known, keyOf };
  });
})();
