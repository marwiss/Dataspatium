// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rita om efter linjen under Väg och spår (P-2203, P-2206, core 1.119.0): when a line has got another course, other widths or other
 * crossfalls, the road's layers, kerbs, railings, signs and markings are drawn anew in place, as one change that can be undone. What
 * follows and what does not is listed before it is done (data/road-redraw). The saved file tells how the line and the road were, and the
 * steps what the line has become; a line changed in an earlier session is found by the road not being as the line says, and the markings it
 * left behind are looked for in the copies from before (data/marking-past). What a change does not hold is given in rounds, with what is
 * left remembered until the file has it (P-2244, data/redraw-rounds). A junction the line goes through is drawn anew in place with it, and what
 * stops at it, along both its roads, ends where it does now (P-2277, data/junction-redraw); a roundabout's circle comes with it (P-2329). What `line-tools` lends it: its fields and how a line is drawn.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-redraw-form', ['ui/base', 'ui/basic', 'data/alignment', 'data/road-marking', 'data/road-redraw', 'ai/model-ops', 'data/redraw-rounds', 'data/marking-past', 'data/ifc-step', 'data/line-events'], (base, basic, alignment, marking, redraw, catalogue, rounds, markingPast, ifcStep, lineEvents) => {
    const { h, t, i18n } = base;
    const STATE = () => ({ line: '', whole: false });
    /** The most versions fetched from a server at a time: each is a whole file. */
    const FAR = 10;
    /** How many of what does not follow are named one by one. */
    const NAMED = 12;
    const MOST = catalogue.LIMITS.max_steps;
    const CHANGES = ['edit_alignment', 'set_line_events'];
    const KINDS = ['layer', 'side', 'junction', 'placed', 'marking', 'turnout'];

    /** What the steps have done with the elements since a line's last change. @param {any[]} ops @param {string[]} names the line's */
    function since(ops, names) {
      const last = ops.reduce((n, op, i) => (CHANGES.includes(op.tool) && names.includes(String(op.id)) ? i : n), -1); const [done, cut, gone] = [new Set(), new Set(), new Set()]; const set = new Map();
      ops.forEach((op, i) => {
        if (i > last && (op.tool === 'edit_sections' || op.tool === 'edit_surface_feature')) done.add(String(op.id)); if (i > last && op.tool === 'place_along') for (const id of op.ids) done.add(String(id));
        if (op.tool === 'edit_sections') set.set(String(op.id), { from: op.sections[0].distance, to: op.sections[op.sections.length - 1].distance });
        if (op.tool === 'split_along') cut.add(String(op.id)); if (op.tool === 'delete_elements') for (const id of op.ids) gone.add(String(id));
      });
      return { changed: last >= 0, done, cut, gone, set };
    }

    /** @param {any} kit build-tools' @param {any} lent line-tools': st, ops, linesOf, old, blocked, rise, fmt */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.lineredraw; const { fmt } = lent;
      const at = (/** @type {string} */ key, more = {}) => Object.assign({ 'data-model-tools-build': 'lineredraw.' + key }, more); const note = (/** @type {string} */ key, /** @type {string} */ text) => h('span', { class: 'dm-help dm-xs', ...at(key), text });
      let file = /** @type {any} */ ({ key: '', busy: false, lines: [], things: new Map(), past: new Map(), junctions: [], look: '', far: '' }); let made = /** @type {any} */ ({ key: '', got: null });
      const source = () => (kit.options.alongLine ? kit.options.alongLine() : null);
      /** Reads the saved file's lines and what lies along each, once for each version of it. */
      function load() {
        const src = source(); const key = src ? src.key : ''; if (key === file.key) return;
        const mine = file = { key, busy: !!src, lines: /** @type {any[]} */ ([]), things: new Map(), past: new Map(), junctions: /** @type {any[]} */ ([]), look: '', far: '' }; if (!src) return;
        void (async () => {
          try { const all = await src.lines(); for (const a of all) { mine.things.set(a.id, await src.things(a.id)); await rounds.recall(key, a.guid); } mine.junctions = await crossings(src, mine.things); mine.lines = all; } catch (err) { D.log('line-redraw', err); if (file === mine) s.error = String((err && /** @type {any} */ (err).message) || err); }
          mine.busy = false; if (file === mine) kit.render();
        })();
      }
      /** The junctions the lines go through, each once with its marks' ids. @param {any} src @param {Map<number, any>} things */
      async function crossings(src, things) {
        const marks = Array.from(things.values()).flatMap((x) => x.junctions || []); if (!src.crossing || !marks.length) return []; await D.ensure(['junction'], () => null); const by = new Map();
        for (const m of marks) { const read = await src.crossing(m.id); if (!read || !read.part) continue; const had = by.get(read.part.id); if (had) had.of.push(String(m.id)); else by.set(read.part.id, Object.assign({}, read, { of: [String(m.id)] })); }
        return Array.from(by.values());
      }
      /** Each of the file's lines with what its change asks for. @returns {Array<{ref: any, name: string, changed: boolean, now: any, plan: any}>} */
      function all() {
        load(); const ops = lent.ops(); const steps = ops.filter((/** @type {any} */ op) => CHANGES.concat('edit_sections', 'edit_surface_feature', 'place_along', 'split_along', 'delete_elements', 'set_properties', 'remove_properties', 'edit_surface_layer', 'mark_junction').includes(op.tool)); const key = `${file.key}|${file.busy}|${file.look}|${file.far}|${o.whole}|${JSON.stringify(steps)}`;
        if (made.key === key) return made.got; const out = /** @type {any[]} */ ([]); const lines = new Map();
        for (const a of file.lines.filter((/** @type {any} */ y) => y.horizontal.length)) {
          const x = lent.linesOf([a], steps.filter((/** @type {any} */ op) => CHANGES.includes(op.tool)))[0]; const what = since(steps, x.names); let was = null; try { was = alignment.lineOf(a); } catch (_err) { /* a line that cannot be drawn */ }
          if (was && x.line) lines.set(a.id, { ref: x.ref, name: x.name, was, now: x.line, draft: x.draft, changed: what.changed, what, a });
        }
        for (const [id, x] of lines) {
          const swept = file.things.get(id).swept.filter((/** @type {any} */ y) => !x.what.gone.has(String(y.id))); x.events = x.draft.events || []; const road = redraw.roadOf(swept); const to = redraw.saidOf(x.events);
          Object.assign(x, { swept, road, before: x.a.events || [], said: (/** @type {number} */ d) => { const was = road(d); return was ? to(d, was) : null; }, turned: redraw.lineChanged(x.was, x.now), unsaid: ['LEFT', 'RIGHT'].some((side) => !!lineEvents.unsaid(x.events, side)) });
        }
        const junctions = file.junctions.length ? D.require('data/junction-redraw').plans(file.junctions, (/** @type {number} */ id) => lines.get(id) || null, steps) : []; const stands = new Map(junctions.flatMap((/** @type {any} */ j) => j.read.of.map((/** @type {string} */ m) => [m, j.why])));
        const plans = new Map(); const thingsOf = new Map();
        for (const [id, x] of lines) {
          const ends = new Map(); for (const j of junctions) for (const [key, end] of j.ends.get(id) || []) ends.set(key, Object.assign({}, ends.get(key), end)); const things = file.things.get(id); x.ends = ends; thingsOf.set(id, things);
          plans.set(id, redraw.plan({ ref: x.ref, was: x.was, now: x.now, before: x.a.events || [], events: x.events, things, ends, set: x.what.set, junctions: stands, done: x.what.done, cut: x.what.cut, gone: x.what.gone, id, lineAt: (/** @type {number} */ n) => lines.get(n) || null, whole: o.whole, past: file.past.get(x.a.guid) }));
        }
        // A junction is drawn anew with whichever of its roads is taken first, and with it the ends of the other road that stop there.
        const own = new Map(Array.from(plans, ([id, p]) => [id, { steps: p.steps.slice(), follows: p.follows.slice() }]));
        for (const j of junctions) {
          const on = j.read.marks.map((/** @type {any} */ m) => m.line); const at = { layers: j.read.layers, marks: [{ id: j.read.part.id, guid: j.read.part.guid, at: j.read.marks.map((/** @type {any} */ m) => m.at) }] };
          for (const id of on) {
            const plan = plans.get(id); if (!plan) continue; const had = thingsOf.get(id); const others = on.filter((/** @type {number} */ y) => y !== id && lines.has(y)); const circles = Array.from(new Set((j.read.swept || []).map((/** @type {any} */ y) => y.line))).filter((y) => file.things.has(y));
            thingsOf.set(id, Object.assign({}, had, { swept: had.swept.concat(others.concat(circles).flatMap((/** @type {number} */ y) => file.things.get(y).swept)), layers: (had.layers || []).concat(at.layers), marks: (had.marks || []).concat(at.marks) })); if (plan.error) continue;
            const add = (/** @type {any[]} */ to, /** @type {any[]} */ from) => { for (const y of from) if (!to.includes(y)) to.push(y); }; add(plan.steps, j.steps); if (j.steps.length) plan.follows.push({ kind: 'junction', name: j.read.part.name, id: j.read.part.guid });
            for (const y of others) { const ended = (/** @type {any} */ v) => lines.get(y).ends.has(String(v)); add(plan.steps, own.get(y).steps.filter((/** @type {any} */ s) => s.tool === 'edit_sections' && ended(s.args.id))); add(plan.follows, own.get(y).follows.filter((/** @type {any} */ s) => ended(s.id))); }
          }
        }
        for (const [id, x] of lines) {
          const [things, plan] = [thingsOf.get(id), plans.get(id)]; const { events } = x;
          out.push({ ref: x.ref, guid: x.a.guid, name: x.name, changed: x.changed, now: x.now, events, things, swept: x.swept, plan: rounds.resumed({ key: file.key, guid: x.a.guid, plan, things, now: x.now, events, ops: steps }) });
        }
        made = { key, got: out }; return out;
      }
      const asks = (/** @type {any} */ x) => x.plan.steps.length || x.plan.error || (x.changed && x.plan.stays.length);
      /** The lines with something to draw anew, and the one chosen: a line that the steps have changed before others. */
      const waiting = () => all().filter(asks).sort((a, b) => Number(b.changed) - Number(a.changed));
      const now = () => { const list = waiting(); return list.find((x) => String(x.ref) === o.line) || list[0] || null; };
      function go() {
        s.error = ''; if (lent.blocked()) return; const x = now(); if (!x) { s.error = t('model.edit.lineredraw.' + (file.busy ? 'reading' : 'nothing')); return; }
        if (x.plan.error) { s.error = t('model.edit.lineredraw.why.' + x.plan.error, { d: x.plan.distance === null ? '' : fmt(x.plan.distance) }); return; } if (!x.plan.steps.length) return;
        const n = x.plan.steps.length; const free = room(); if (!free) { s.error = t('model.edit.lineredraw.room', { n: i18n.formatNumber(n), max: i18n.formatNumber(MOST) }); return; }
        // The road that is redrawn is what tells the rest how it was, so all of it is reckoned now and what does not fit is remembered.
        if (n > free) rounds.remember({ key: file.key, guid: x.guid, plan: x.plan, things: x.things, now: x.now, events: x.events }); kit.addAll(x.plan.steps.slice(0, free));
      }
      /** How many steps Ändringar still holds. */
      const room = () => Math.max(0, MOST - (kit.options.ops ? (kit.options.ops() || []).length : 0));
      /** The lines whose markings may have been left behind by a change in an earlier session. */
      const painted = () => file.lines.filter((/** @type {any} */ a) => a.horizontal.length && file.things.get(a.id).features.some((/** @type {any} */ y) => y.faces));
      /** Looks for them in the copies from before: this computer's, or the server's. @param {'look'|'far'} [where] */
      async function look(where = 'look') {
        const src = source(); const mine = file; const from = src && (where === 'far' ? src.serverCopies : src.copies); if (!from || mine[where]) return; mine[where] = 'busy'; kit.render();
        try {
          const lines = painted().flatMap((/** @type {any} */ a) => { try { return [{ guid: a.guid, line: alignment.lineOf(a), features: mine.things.get(a.id).features }]; } catch (_err) { return []; } });
          const got = await markingPast.find(lines, await from(), (what, key, bytes, id) => ifcStep.details(what, key, bytes, id), { stopped: () => file !== mine, most: where === 'far' ? FAR : undefined }); if (!got) return;
          for (const [guid, some] of got.past) mine.past.set(guid, new Map(Array.from(mine.past.get(guid) || []).concat(Array.from(some)))); mine[where] = !got.looked ? 'nocopies' : Array.from(got.past.values()).some((x) => x.size) ? 'found' : 'none';
        } catch (err) { D.log('line-redraw', err); mine[where] = ''; s.error = String((err && /** @type {any} */ (err).message) || err); }
        if (file === mine) kit.render();
      }
      const why = (/** @type {any} */ y) => t('model.edit.lineredraw.stay', { name: y.name, why: t('model.edit.lineredraw.why.' + y.why, { d: y.distance === null ? '' : fmt(y.distance) }) });
      /** The lines along the road's new edges, from the sections of the course that has the surface. @param {any} x */
      function edges(x) {
        const layers = x.plan.follows.filter((/** @type {any} */ y) => y.kind === 'layer').map((/** @type {any} */ y) => String(y.id)); const top = x.plan.steps.find((/** @type {any} */ y) => y.tool === 'edit_sections' && x.swept.some((/** @type {any} */ z) => [String(z.id), z.guid].includes(String(y.args.id)) && (layers.includes(String(z.id)) || layers.includes(z.guid)))); if (!top) return []; const list = top.args.sections; const [from, to] = [list[0].distance, list[list.length - 1].distance]; const step = Math.max(0.5, (to - from) / 200);
        const far = list.map((/** @type {any} */ y) => y.distance); for (let d = from + step; d < to; d += step) far.push(d); far.sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
        return [Math.max, Math.min].map((most) => ({ high: true, pts: far.map((/** @type {number} */ d) => {
          const i = Math.max(1, list.findIndex((/** @type {any} */ y) => y.distance >= d)); const [a, b] = [list[i - 1], list[i]]; const k = Math.min(1, Math.max(0, (d - a.distance) / (b.distance - a.distance || 1))); const w = [a, b].map((y) => most(...y.outline.map((/** @type {number[]} */ p) => p[0])));
          const f = marking.frame(x.now, d); const side = w[0] + (w[1] - w[0]) * k; return lent.rise({ x: f.x - f.uy * side, y: f.y + f.ux * side, z: f.z });
        }) }));
      }
      /** Whether a line that the steps have changed has something to draw anew. */
      const waits = () => { const src = source(); return !!src && (rounds.any(src.key) || lent.ops().some((/** @type {any} */ op) => CHANGES.includes(op.tool))) && all().some((x) => (x.changed || x.plan.left) && asks(x)); };
      function fields() {
        const old = lent.old(); if (old) return old; const list = waiting(); const x = now(); const src = source();
        const past = file.busy || !src || !src.copies || !painted().length ? [] : file.look && file.look !== 'busy' ? [note('look.said', t('model.edit.lineredraw.look.' + file.look))]
          : [basic.button({ label: t('model.edit.lineredraw.look'), icon: 'history', size: 'sm', title: t('model.edit.lineredraw.look.tip'), disabled: file.look ? '' : null, 'data-long': '', 'data-model-tools-build': 'lineredraw.look', onClick: () => { void look(); } }), file.look ? note('look.said', t('model.edit.lineredraw.look.busy')) : null].filter(Boolean);
        // The server is asked by a press of its own, once this computer's copies have been gone through.
        if (past.length && file.look && file.look !== 'busy' && src.serverCopies) past.push(file.far && file.far !== 'busy' ? note('far.said', t(file.far === 'nocopies' ? 'model.edit.lineredraw.far.nocopies' : 'model.edit.lineredraw.look.' + file.far))
          : basic.button({ label: t('model.edit.lineredraw.far'), icon: 'download', size: 'sm', title: t('model.edit.lineredraw.far.tip', { n: FAR }), loading: file.far === 'busy', disabled: file.far ? '' : null, 'data-long': '', 'data-model-tools-build': 'lineredraw.far', onClick: () => { void look('far'); } }));
        if (!x) return [note('nothing', t('model.edit.lineredraw.' + (file.busy ? 'reading' : 'nothing')))].concat(past); o.line = String(x.ref);
        const { plan } = x; const pick = list.length > 1 ? basic.select(t('model.edit.lineredraw.line'), list.map((y) => ({ value: String(y.ref), label: y.name })), o.line, (/** @type {string} */ v) => { o.line = v; s.error = ''; kit.render(); }, at('line', { inline: '', title: t('model.edit.lineredraw.line.tip') })) : note('of', x.name);
        if (plan.error) return [pick, note('error', t('model.edit.lineredraw.why.' + plan.error, { d: plan.distance === null ? '' : fmt(plan.distance) }))].concat(past);
        const rows = (/** @type {string} */ key, /** @type {string[]} */ said) => h('div', { class: 'dm-help dm-xs', ...at(key) }, t('model.edit.lineredraw.' + key), h('ul', null, said.map((text) => h('li', { text }))));
        const names = (/** @type {any[]} */ of) => { const unique = Array.from(new Set(of.map((y) => y.name))); return unique.slice(0, 6).join(', ') + (unique.length > 6 ? ' …' : ''); };
        const follows = KINDS.map((kind) => plan.follows.filter((/** @type {any} */ y) => y.kind === kind)).filter((of) => of.length).map((of) => t('model.edit.lineredraw.kind.' + of[0].kind, { n: of.length, names: names(of) }));
        // A diverging track that goes on elsewhere comes along only when it is asked for.
        const goesOn = o.whole || plan.stays.some((/** @type {any} */ y) => y.why === 'turnout.long'); const whole = goesOn ? /** @type {any} */ (h('dm-switch', { label: t('model.edit.lineredraw.whole'), title: t('model.edit.lineredraw.whole.tip'), ...at('whole') })) : null; if (whole) { whole.checked = o.whole; whole.addEventListener('change', () => { o.whole = !!whole.checked; kit.render(); }); }
        const stays = plan.stays.slice(0, NAMED).map(why).concat(plan.stays.length > NAMED ? [t('model.edit.lineredraw.more', { n: i18n.formatNumber(plan.stays.length - NAMED) })] : []);
        const n = plan.steps.length; const free = room(); const split = n > free && !free ? t('model.edit.lineredraw.room', { n: i18n.formatNumber(n), max: i18n.formatNumber(MOST) }) : n > free ? t('model.edit.lineredraw.rounds', { n: i18n.formatNumber(n), max: i18n.formatNumber(MOST), now: i18n.formatNumber(free) }) : plan.left ? t('model.edit.lineredraw.rest', { n: i18n.formatNumber(n) }) : '';
        return [pick, split ? note('rounds', split) : null, follows.length ? rows('follows', follows) : null, stays.length ? rows('stays', stays) : null, whole, note('about', t('model.edit.lineredraw.about')),
          basic.button({ label: t('model.edit.lineredraw.go'), icon: 'check', size: 'sm', title: t('model.edit.lineredraw.go.tip'), disabled: plan.steps.length ? null : '', 'data-model-tools-build': 'lineredraw.go', onClick: () => { go(); kit.render(); } })].concat(past).filter(Boolean);
      }
      return {
        place() { s.error = t('model.edit.lineredraw.press'); },
        end() { go(); },
        sketch() { const x = now(); return x && !x.plan.error ? edges(x) : []; },
        waits,
        /** The list and the button beside the tool that changes a line, once a line changed has something to draw anew. */
        beside: () => (waits() ? [note('hint', t('model.edit.lineredraw.hint'))].concat(fields()) : []),
        fields,
        step: () => (now() ? 'model.edit.lineredraw.press' : file.busy ? 'model.edit.lineredraw.reading' : 'model.edit.lineredraw.nothing'),
        choices: () => { const x = now(); return x ? [x.name] : []; },
      };
    }
    return { create, STATE, since };
  });
})();
