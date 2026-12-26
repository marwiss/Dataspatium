// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What each check of data/check-register does (F819 a): the same module as its card in Kontrollera, with the arguments for the
 * card's choices, and the answer as data. `RUNS[name](ds, args, ctx)` gives {columns, rows, total, summary, checks, untried, notes},
 * or {absent} when the dataset has nothing the check looks at. Nothing is changed or sent here.
 *
 * The cards with a list of checks (ui/kinds/check-list) answer in analysis/model-health's form, which `listed` turns into rows: the
 * card's own table where it has one, else a row for each finding. A check with the status `unread` or `off` was not tried.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-runs', ['data/datasets', 'data/check-args'], (datasets, answers) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const need = (/** @type {string} */ name) => D.require(name);
    const { given, one, other } = answers;
    const COLUMNS = ['check', 'title', 'severity', 'class', 'name', 'guid', 'id', 'found'];
    const fmt = (/** @type {any} */ n, d = 0) => need('ui/i18n').formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    const left = (/** @type {string} */ why, /** @type {string} */ reason, /** @type {string[]} */ checks = []) => ({ why, reason, checks });

    /**
     * An answer in model health's form as data. @param {string} key the prefix of the card's texts @param {any} r
     * @param {{detail?: (c: any, x: any) => string, table?: {columns: any[], rows: any[][]}, summary?: string, notes?: any[], untried?: any[],
     *   why?: (u: any) => string, off?: (c: any) => string}} [o] why: the words of an entry of r.unread; off: of a check that was not asked for
     */
    function listed(key, r, o = {}) {
      const title = (/** @type {string} */ id) => t(`${key}.${id}`); const words = (/** @type {string[]} */ ids) => ids.map((id) => `${title(id)} (${id})`).join(' · ');
      const untried = (r.unread || []).map((/** @type {any} */ u) => { const ids = u.checks || (u.check ? [u.check] : []); return left(String(u.why || u.key || 'unread'), o.why ? o.why(Object.assign({ list: words(ids) }, u)) : t(`${key}.unread.${u.why || u.key}`, Object.assign({}, u, { n: u.n || 0, list: words(ids) })), ids); }).concat(o.untried || []);
      const told = new Set(untried.flatMap((/** @type {any} */ u) => u.checks));
      for (const status of ['off', 'unread']) {
        const rest = r.checks.filter((/** @type {any} */ c) => c.status === status && !told.has(c.id));
        if (status === 'off' && o.off) for (const c of rest) untried.push(left('off', o.off(c), [c.id])); else if (rest.length) untried.push(left(status === 'off' ? 'absent' : 'unread', t('commands.check.' + (status === 'off' ? 'absent' : 'unread'), { list: words(rest.map((/** @type {any} */ c) => c.id)) }), rest.map((/** @type {any} */ c) => c.id)));
      }
      const found = r.checks.filter((/** @type {any} */ c) => c.status === 'fail' || c.status === 'info'); const rows = /** @type {any[][]} */ ([]);
      if (!o.table) for (const c of found) {
        const named = new Set(); const row = (/** @type {any} */ x, said = '') => [c.id, title(c.id), c.severity, x.typ, x.namn, x.guid, x.id, said];
        for (const x of c.examples) { named.add(x.id); rows.push(row(x, o.detail ? o.detail(c, x) : x.detail || '')); }
        for (const id of c.ids || []) if (!named.has(id) && c.examples.length < c.count) rows.push(row({ id }));
      }
      // Why a finding matters and what mends it, as the card tells it, where the card has the words.
      const meaning = (/** @type {any} */ c) => { const out = /** @type {any} */ ({}); if (c.status !== 'fail' && c.status !== 'info') return out; for (const k of ['why', 'fix']) { const own = `${key}.${c.id}.${k}`; const said = (/^IFC2X3/i.test(r.schema || '') ? [own + '.ifc2x3', own] : [own]).map((x) => [x, t(x)]).find(([x, s]) => s !== x); if (said && !/\{\w+\}/.test(said[1])) out[k] = said[1]; } return out; };
      return { columns: o.table ? o.table.columns : COLUMNS, rows: o.table ? o.table.rows : rows, total: o.table ? 0 : found.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0), summary: o.summary || '',
        checks: r.checks.map((/** @type {any} */ c) => Object.assign({ id: c.id, title: title(c.id), severity: c.severity, status: c.status, count: c.count }, meaning(c))), untried, notes: o.notes || [] };
    }
    /**
     * An answer of checks made here, each {id, title, severity, status, count, rows: [[class, name, guid, id, what was found]]}: a check that was
     * not tried has the status `unread`, and its reason in `o.untried`. @param {any[]} checks @param {{summary?: string, notes?: any[], untried?: any[], table?: any}} [o]
     */
    function plainly(checks, o = {}) {
      const rows = checks.flatMap((c) => (c.rows || []).map((/** @type {any[]} */ r) => [c.id, c.title, c.severity, ...r]));
      return { columns: o.table ? o.table.columns : COLUMNS, rows: o.table ? o.table.rows : rows, total: checks.reduce((n, c) => n + (['fail', 'warn', 'info'].includes(c.status) ? c.count : 0), 0), summary: o.summary || '',
        checks: checks.map((c) => ({ id: c.id, title: c.title, severity: c.severity, status: c.status, count: c.count, ...(c.next ? { why: c.why, fix: c.fix, next: c.next } : {}) })), untried: o.untried || [], notes: o.notes || [] };
    }
    /** Findings that say that something could not be tried, and those that only say what it was tried against. */
    const NOT_TRIED = /^(op\.(rules\.untried|sections\.(none|no))|xplan\.(check\.(untried|unknown)|cover\.\w+)|plan\.(force\.unsure|status\.empty)|graph\.alike\.untried)$/; const SAID = /^op\.(catalog\.version|sections\.(later|origin)$)/;
    /** The checks of a kind that is no table or model (data/kind-checks) as an answer. @param {any} ds @param {string} checker @param {any[]} [untried] */
    async function kindly(ds, checker, untried = []) {
      const sections = await need('data/kind-checks').run(ds, checker); const checks = /** @type {any[]} */ ([]); const notes = /** @type {string[]} */ ([]); const seen = new Map();
      for (const f of sections.flatMap((/** @type {any} */ s) => s.findings)) {
        const key = f.key.replace('kindcheck.', ''); const said = t(f.key, Object.fromEntries(Object.entries(f.params).map(([k, v]) => [k, typeof v === 'number' && k !== 'n' ? fmt(v, 2) : v]))); if (SAID.test(key)) { notes.push(said); continue; }
        const base = key + (f.params.rule ? ' ' + f.params.rule : ''); const times = (seen.get(base) || 0) + 1; seen.set(base, times); const id = times > 1 ? `${base} ${times}` : base; const no = NOT_TRIED.test(key);
        if (no && key === 'op.rules.untried' && !f.params.rules) continue; if (no) untried.push(left('unread', said, [id]));
        const law = (f.requirements || []).join(', '); const bad = !no && f.status !== 'ok';
        checks.push({ id, title: said, severity: f.status === 'fail' ? 'major' : f.status === 'warn' ? 'minor' : 'info', status: no ? 'unread' : f.status === 'ok' ? 'pass' : f.status, count: bad ? f.count || 1 : 0,
          rows: !bad ? [] : f.objects.length ? f.objects.map((/** @type {any} */ o) => [null, o.label, null, o.objektid || o.id || null, law]) : [[null, null, null, null, law]] });
      }
      // A German plan's own file (data/xplan-check): each finding with its object, property and value, and what was changed since it was read in.
      const file = (sections.find((/** @type {any} */ s) => s.file) || {}).file; const answer = plainly(checks, { notes, untried, summary: ds.name });
      if (file) answer.details = { version: file.version, findings: file.findings, more: file.more, cover: file.cover, unknown: file.unknown, changes: await D.require('data/xplan-ops').changes(ds.id) };
      return { sections, answer };
    }
    /** The counts of a report the wheel makes ({count, examples}) as checks. @param {any} r @param {string[]} keys @param {string} prefix @param {(x: any) => string} said @param {boolean} [bare] nothing to try */
    const counted = (r, keys, prefix, said, bare = false) => keys.map((k) => { const c = r[k] || { count: 0, examples: [] }; const n = Number(c.count) || 0; return { id: k, title: t(prefix + k), severity: 'minor', status: n ? 'warn' : bare || !r[k] ? 'unread' : 'pass', count: n, rows: (c.examples || []).map((/** @type {any} */ x) => [x.ifc_class, x.name, x.guid, x.id, said(x)]) }; });
    /** What a check left as `unread` was not tried for. @param {any[]} checks @param {string} reason */
    const bareOf = (checks, reason) => { const ids = checks.filter((c) => c.status === 'unread').map((c) => c.id); return ids.length ? [left('absent', reason, ids)] : []; };
    const same = (/** @type {Array<string>} */ names) => Object.fromEntries(names.map((n) => [n, n]));
    /** A line of the model by its name or GlobalId. @param {any[]} lines @param {string|undefined} ref */
    const lineBy = (lines, ref) => (ref ? one(lines, ref, ['key', 'guid', 'name'], 'line') : null);

    /** @type {Record<string, (ds: any, args: any, ctx: any) => Promise<any>>} */
    const RUNS = {
      async health(ds) {
        const m = need('analysis/model-health'); const r = await m.run(ds.id);
        return listed('modelhealth', r, { detail: m.detailOf, summary: t('modelhealth.summary', { n: fmt(r.parts), schema: r.schema || '?', unit: r.unit || '?', s: fmt(r.seconds) }), notes: [t('modelhealth.H11.elsewhere')] });
      },
      async design(ds, args) {
        const m = need('analysis/design-checks'); const r = await m.run(ds.id, Object.assign(m.limitsNow(), { headroom: m.headroomNow() }, args));
        return listed('designcheck', r, { detail: m.detailOf, summary: t('designcheck.summary', { rooms: fmt(r.rooms), doors: fmt(r.doors), stairs: fmt(r.stairs), floors: fmt(r.floors), s: fmt(r.seconds) }), notes: [r.unswung && r.unswung < r.doors ? t('designcheck.unswung', { n: r.unswung }) : '', t('designcheck.judge')] });
      },
      async rooms(ds, args) {
        const m = need('analysis/room-checks'); const r = await m.run(ds.id, Object.assign({ differ: 0, least: 0, only: '' }, args)); if (!r.parts) return { absent: t('roomcheck.none') };
        return listed('roomcheck', r, { detail: m.detailOf, summary: t('roomcheck.summary', { n: r.parts }), off: (c) => t(`roomcheck.${c.id}.off`) });
      },
      async furniture(ds, args) {
        const m = need('analysis/furniture-checks'); const kept = await need('analysis/furniture-rules').read();
        const r = await m.run(ds.id, { rules: kept.rules, front: args.front ?? kept.front ?? m.FRONT, pass: args.pass ?? kept.pass ?? m.PASS });
        return listed('furniture', r, { detail: need('ui/kinds/furniture-card').detail, summary: t('furniture.summary', { n: fmt(r.furniture), fittings: fmt(r.fittings), doors: fmt(r.doors), rooms: fmt(r.rooms), s: fmt(r.seconds) }), notes: [r.ruled ? t('furniture.rules.used', { n: r.ruled }) : '', t('furniture.judge')] });
      },
      async fire_penetrations(ds) {
        const m = need('analysis/fire-penetrations'); const r = await m.run(ds.id); if (!r.hosts) return { absent: t('firepen.none') };
        return listed('firepen', r, { detail: m.detailOf, summary: m.summaryOf(r), why: (/** @type {any} */ u) => t('firepen.unread.' + u.why, { n: u.n }), notes: [t('firepen.judge')] });
      },
      async network(ds, args) {
        const m = need('analysis/network-checks'); if (args.fall > 0 && !args.source) throw new Error(t('commands.check.source', { name: 'fall' }));
        const r = await m.run(ds.id, { least: args.fall > 0 ? { fall: args.fall / 1000, source: String(args.source).trim().slice(0, 200) } : null }); if (!r.parts) return { absent: t('netcheck.none') };
        return listed('netcheck', r, { detail: m.detailOf, summary: r.ports ? t('netcheck.summary', { n: fmt(r.parts), ports: fmt(r.ports), connections: fmt(r.connections) }) : t('netcheck.noports', { n: fmt(r.parts) }), notes: [r.openAtEnds ? t('netcheck.ends', { n: fmt(r.openAtEnds) }) : ''] });
      },
      async import(ds) {
        const m = need('analysis/import-checks'); const r = await m.run(ds.id);
        return listed('importcheck', r, { detail: m.detailOf, summary: t(r.writer ? 'importcheck.summary' : 'importcheck.summary.other', { program: r.writer, application: r.application || '–', s: fmt(r.seconds) }) });
      },
      async suspects(ds) {
        const m = need('analysis/class-suspects'); const r = await m.run(ds.id); const table = m.tableOf(r);
        const got = listed('suspects', r, { table, summary: t('suspects.summary', { n: fmt(r.parts), schema: r.schema, s: fmt(r.seconds) }), untried: r.unread_forms ? [left('form', t('suspects.unread', { n: r.unread_forms }))] : [] });
        return Object.assign(got, { total: r.checks.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0) });
      },
      async drawing(ds, args) {
        const m = need('analysis/drawing-check'); if (!(await m.drawingsOf(ds.id)).length) return { absent: t('drawcheck.none') };
        const r = await m.run(ds.id, given(args, { underlay: 'drawing', storey: 'storey', layers: 'layers', exact_mm: ['exact', 0.001], near_mm: ['near', 0.001] }));
        return Object.assign(listed('drawcheck', r, { table: m.tableOf(r), summary: m.summaryOf(r), notes: m.notesOf(r).concat(t('drawcheck.scope')), why: m.unreadText }), { total: r.checks.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0) });
      },
      async sheet_clashes(ds, args) {
        const m = need('viz/sheet-clashes'); const r = await m.run(ds.id, given(args, { drawing: 'only', depth_mm: 'depth' })); if (r.none) return { absent: t('drawing.err.none') };
        return Object.assign(listed('sheetclash', r, { table: m.tableOf(r), summary: m.summaryOf(r) }), { total: r.checks.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0) });
      },
      async logcheck(ds) {
        const m = need('analysis/logbook-check'); if (!m.offered(ds)) return { absent: t('logbook.event.err.old') }; const r = await m.run(ds.id);
        return listed('logcheck', r, { detail: need('ui/kinds/logbook-card').detail, summary: t('logcheck.summary', { events: fmt(r.events), loads: fmt(r.loads) }) });
      },
      async road_delivery(ds, args) {
        const m = need('analysis/road-delivery'); if (!m.offered(ds)) return { absent: t('commands.check.none.road') }; let ids = null;
        if (args.ids) {
          const own = (await datasets.list()).filter((/** @type {any} */ d) => d.kind === 'ids' && !d.trashed); const presets = need('analysis/ids-presets');
          const preset = own.some((/** @type {any} */ d) => d.id === args.ids || d.name === args.ids) ? null : (await presets.list()).find((/** @type {any} */ p) => p.name === args.ids || p.title === args.ids);
          if (preset) { const p = await presets.load(preset.name); ids = { name: p.name, title: p.title, bytes: p.bytes, pick: p.name }; } else {
            const d = one(own, args.ids, ['id', 'name'], 'dataset'); const bytes = await need('ui/bearbeta/ids-lint-view').originalOf(d.id); if (!bytes) throw new Error(t('ids.err.nofile'));
            ids = { name: (d.source || {}).fileName || d.name, title: d.name, bytes, pick: 'ds:' + d.id };
          }
        }
        const r = await m.run(ds.id, { ids });
        return listed('road.delivery', r, { detail: m.detail, why: (u) => t('road.delivery.unread.' + u.key, { name: u.name }), summary: t('road.delivery.summary', { schema: r.schema || '–', lines: fmt(r.lines), tied: fmt(r.tied), s: fmt(r.seconds, 1) }) });
      },
      async line_report(ds, args) {
        const m = need('data/line-report'); if (!m.offered(ds)) return { absent: t('commands.check.none.line') }; const r = await m.run(ds.id, given(args, { gap: ['gap', 0.001], angle: 'angle' })); const limits = { gap: fmt(r.limits.gap * 1000, 3), angle: fmt(r.limits.angle, 4) };
        return listed('road.report', r, { detail: need('ui/kinds/line-report-card').detail, why: (u) => t('road.report.unread.' + u.key, { name: u.name }), summary: t('road.report.summary', { n: r.lines.length, ...limits, s: fmt(r.seconds, 1) }), notes: [t('road.report.judge', limits)] });
      },
      async road_parts(ds) {
        const m = need('ui/kinds/road-parts-card'); if (!((ds.model && ds.model.facilities) || []).some((/** @type {any} */ x) => x && /^IfcRoad(Part)?$/i.test(x.type))) return { absent: t('commands.check.none.road') };
        const r = await m.run(ds.id); return listed('road.parts', r, { table: m.tableOf(r), summary: t('road.parts.summary', { n: r.parts.length, asked: fmt(r.asked), s: fmt(r.seconds, 1) }), notes: [r.asked ? '' : t('road.parts.none'), t('road.parts.judge')] });
      },
      async line_check(ds, args) {
        const m = need('analysis/line-checks'); if (!m.offered(ds)) return { absent: t('commands.check.none.line.rules') };
        const facts = await m.known(ds.id); const line = lineBy(await need('data/road-reading').linesOf(await need('data/road-reading').sourceOf(ds.id)), args.line); const vr = args.speed || (facts.speeds.length === 1 && need('data/road-rules').SPEEDS.includes(facts.speeds[0]) ? facts.speeds[0] : 0);
        const o = Object.assign({ vr, line: line ? line.id : 0, work: 'new', tilted: true, long: true, lit: false, bus: false }, given(args, same(['work', 'tilted', 'long', 'lit', 'bus']))); const r = await m.run(ds.id, Object.assign(o, { bus: o.long && o.bus }));
        return listed('road.line', r, { table: m.tableOf(r), why: (u) => t('road.line.unread.' + u.key, { name: u.key === 'none' ? `${u.name} ${t('road.line.' + u.name)}` : u.name, v: vr }), summary: t('road.line.summary', { edition: r.edition, vr, n: fmt(r.rows.length), s: fmt(r.seconds, 1) }), notes: [t('road.line.judge')] });
      },
      async cant(ds, args) {
        const m = need('analysis/cant-checks'); if (!m.offered(ds)) return { absent: t('commands.check.none.line.rules') }; const line = lineBy(await need('data/road-reading').linesOf(await need('data/road-reading').sourceOf(ds.id)), args.line);
        const r = await m.run(ds.id, Object.assign({ v: args.speed, category: 2, line: line ? line.id : 0, track: 'main', work: 'new', traffic: 'freight', spike: false }, given(args, same(['category', 'track', 'work', 'traffic', 'spike']))));
        return listed('rail.cant', r, { table: m.tableOf(r), why: (u) => t('rail.cant.unread.' + u.key, { name: u.key === 'none' ? t('rail.cant.' + u.name) : u.name, v: fmt(r.choices.v), category: r.choices.category }), summary: t('rail.cant.summary', { edition: r.edition, for: m.forOf(r.choices), n: fmt(r.rows.length), s: fmt(r.seconds, 1) }), notes: [t('rail.cant.judge')] });
      },
      async buried(ds, args) {
        const m = need('analysis/buried-pipes'); if (!m.offered(ds)) return { absent: t('commands.check.none.pipes') }; const tin = need('analysis/tin-checks'); const limits = given(args, same(Object.values(m.LIMITS))); for (const k of Object.keys(limits)) if (!(limits[k] > 0)) delete limits[k];
        if (Object.keys(limits).length && !args.source) throw new Error(t('commands.check.source', { name: Object.keys(limits).join(', ') }));
        const ground = args.ground ? (await other(args.ground, (d) => d.id !== ds.id && tin.offered(d))).id : ''; const r = await m.run(ds.id, { limits, source: String(args.source || '').trim().slice(0, 200), ground });
        return listed('buried', r, { table: m.tableOf(r), why: (u) => t('buried.unread.' + u.why, { n: u.n || 0, m: fmt(u.m, 1), names: u.names || '' }), summary: t('buried.summary', { list: t('buried.summary.parts', { n: r.parts }), s: fmt(r.seconds, 1) }), notes: [r.together ? t('buried.together', { n: fmt(r.together) }) : '', t('buried.judge')] });
      },
      async terrain(ds, args) {
        const m = need('analysis/tin-checks'); if (!m.offered(ds)) return { absent: t('commands.check.none.terrain') }; const r = await m.run(ds.id, { spike: args.spike || m.SPIKE });
        const got = listed('tincheck', r, { table: m.findingsOf(r), summary: t('tincheck.summary', { n: r.terrains.length, triangles: fmt(r.terrains.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.triangles, 0)), limit: fmt(r.limit, 2), s: fmt(r.seconds, 1) }), notes: [t('tincheck.judge')] });
        return Object.assign(got, { total: r.checks.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0) });
      },
      async cloud(ds, args) {
        const m = need('analysis/cloud-checks'); const cloud = await other(args.cloud, (d) => m.cloudsOf([d]).length > 0); const o = Object.assign({}, m.LIMITS, given(args, { ok: ['ok', 0.001], warn: ['warn', 0.001], reach: ['reach', 0.001] }));
        o.warn = Math.max(o.warn, o.ok); o.reach = Math.max(o.reach, o.warn); const r = await m.run(ds.id, Object.assign({ cloudId: cloud.id }, o));
        // Elements with few points or none are findings of their own check, and were not measured.
        const few = r.checks.find((/** @type {any} */ c) => c.id === 'C03'); return listed('cloudcheck', r, { table: m.tableOf(r), summary: `${ds.name}: ${cloud.name}`, untried: few && few.count ? [left('points', t('cloudcheck.C03.why'), ['C01', 'C02'])] : [], notes: [t('cloudcheck.judge')] });
      },
      async clearance(ds, args) {
        const m = need('analysis/line-clearance'); if (!m.offered(ds)) return { absent: t('commands.check.none.line') }; const { lines } = await m.linesOf(ds.id); const line = lineBy(lines, args.line);
        const r = await m.run(ds.id, Object.assign(given(args, same(['kind', 'need', 'left', 'right', 'beside', 'snow', 'fall', 'way'])), { line: line ? line.key : '' }));
        return listed('clearance', r, { table: m.tableOf(r), untried: [r.cut ? left('profile', t('clearance.cut')) : null, r.bodiless ? left('form', t('clearance.bodiless', { n: fmt(r.bodiless) })) : null].filter(Boolean),
          summary: t('clearance.summary', { line: r.line.name, length: fmt(r.line.length), n: fmt(r.looked), over: fmt(r.passed.length), s: fmt(r.seconds, 1) }), notes: [r.looked ? '' : t('clearance.nothing')] });
      },
      async sight(ds, args) {
        const m = need('analysis/line-sight'); if (!m.offered(ds)) return { absent: t('commands.check.none.line') }; const { lines } = await need('analysis/line-clearance').linesOf(ds.id); const line = lineBy(lines, args.line); const cross = lineBy(lines, args.other);
        const r = await m.run(ds.id, Object.assign(args.kind ? m.heightsOf(args.kind) || {} : {}, given(args, same(['kind', 'speed', 'need', 'eye', 'object', 'left', 'right', 'back', 'every', 'ground', 'parts'])), { line: line ? line.key : '', other: cross ? cross.key : '' }));
        return listed('sight', r, { table: m.tableOf(r), untried: [r.none ? left('speed', t('sight.speed.none')) : null, r.noground ? left('ground', t('sight.noground')) : null, r.untold ? left('end', t('sight.untold', { n: fmt(r.untold) })) : null, r.bodiless ? left('form', t('sight.bodiless', { n: fmt(r.bodiless) })) : null].filter(Boolean),
          summary: t(r.choices.kind === 'crossing' ? 'sight.summary.crossing' : 'sight.summary', { line: r.line.name, other: r.line.other, length: fmt(r.line.length), n: fmt(r.seen.length), s: fmt(r.seconds, 1) }), notes: [r.wider ? t('sight.wider', { m: fmt(Math.ceil(r.wider)) }) : ''] });
      },
      async linedev(ds, args) {
        const m = need('analysis/line-deviation'); if (!need('analysis/line-clearance').offered(ds)) return { absent: t('commands.check.none.line') }; const { lines } = await need('analysis/line-clearance').linesOf(ds.id); const line = lineBy(lines, args.line);
        const cloud = await other(args.cloud, (d) => m.sourcesOf([d]).length > 0); const r = await m.run(ds.id, Object.assign(given(args, { of: 'of', left: 'left', right: 'right', length: 'length', few: 'few', ok: ['ok', 0.001], reach: ['reach', 0.001] }), { cloudId: cloud.id, line: line ? line.key : '' }));
        return listed('linedev', r, { table: m.tableOf(r), untried: [r.checks.some((/** @type {any} */ c) => c.id === 'L02' && c.count) ? left('points', t('linedev.L02'), ['L01']) : null, r.table && r.table.left ? left('rows', t('linedev.unread', { n: r.table.left })) : null].filter(Boolean),
          summary: t('linedev.summary', { line: r.line.name, n: fmt(r.sections.length), used: fmt(r.used), points: fmt(r.points), s: fmt(r.seconds, 1) }), notes: [r.of !== r.choices.of ? t('linedev.nolayers') : ''] });
      },
      async native(ds) {
        const r = await need('data/ifc-ops').nativeReportOf(ds.id); const key = 'kontrollera.native.'; const checks = counted(r, need('ui/modes/kontrollera').NATIVE_CHECKS, key, (x) => [x.found || '', x.native ? '→ ' + x.native : ''].filter(Boolean).join(' '));
        const notes = checks.flatMap((c) => { const x = r[c.id] || {}; return [x.unplaced ? t(`${key}${c.id}.unplaced`, { n: fmt(x.unplaced) }) : '', x.spaces ? t(key + 'structure.spaces', { n: fmt(x.spaces) }) : '', x.header ? t(key + 'people.header', { n: fmt(x.header) }) : '']; });
        return plainly(checks, { summary: ds.name, notes, untried: bareOf(checks, t('commands.check.unread', { list: checks.filter((c) => c.status === 'unread').map((c) => c.title).join(' · ') })) });
      },
      async classes(ds) {
        const r = await need('data/ifc-ops').classReportOf(ds.id); const bare = r.elements === 0;
        const checks = counted(r, need('ui/modes/kontrollera').CLASS_CHECKS, 'kontrollera.classes.', (x) => (x.type ? `${x.predefined_type} / ${x.type.ifc_class} ${x.type.predefined_type}` : (x.type_classes || []).length ? '→ ' + x.type_classes.join(', ') : x.object_type || ''), bare);
        return plainly(checks, { summary: t('kontrollera.classes.summary', { n: fmt(r.elements), schema: String(r.schema || '') }), untried: bareOf(checks, t('modelquality.state.empty')) });
      },
      async basics(ds) {
        const r = await need('data/ifc-ops').basicsOf(ds.id); const key = 'kontrollera.basics.'; const notes = /** @type {string[]} */ ([]);
        const checks = need('ui/modes/kontrollera').BASICS_CHECKS.map((/** @type {string} */ id) => {
          const c = (r.checks || []).find((/** @type {any} */ x) => x && x.key === id); const facts = c ? Object.entries(c.facts || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined) : [];
          if (facts.length) notes.push(`${t(key + id)}: ${facts.map(([k, v]) => `${t(key + 'fact.' + k)} ${v}`).join(' · ')}`);
          const no = !c || (id === 'rooms' && (c.facts || {}).spaces === 0); const faults = no ? [] : c.faults || []; // No room is nothing to try, not a requirement met.
          return { id, title: t(key + id), severity: c && c.status === 'fail' ? 'major' : 'minor', status: no ? 'unread' : c.status === 'ok' ? 'pass' : c.status, count: faults.reduce((/** @type {number} */ n, /** @type {any} */ f) => n + (Number(f.count) || 1), 0),
            rows: faults.flatMap((/** @type {any} */ f) => { const said = t(`${key}fault.${f.code}`, { n: Number(f.count) || 0 }); return (f.examples && f.examples.length ? f.examples : [null]).map((/** @type {any} */ x) => [null, x === null ? null : String(x), null, null, said]); }) };
        });
        return plainly(checks, { summary: t(key + 'summary', { schema: String(r.schema || '') }), notes, untried: bareOf(checks, t('modelquality.state.empty')) });
      },
      async topology(ds) {
        const key = 'kontrollera.topology.'; const got = (await need('data/ifc-ops').topologyOf(ds.id)).filter((/** @type {any} */ s) => s && (s.walls || s.unread)); if (!got.length) return { absent: t(key + 'none') };
        const { FACINGS } = need('ui/modes/kontrollera'); const names = t(key + 'facings').split(','); const notes = /** @type {string[]} */ ([]); const untried = /** @type {any[]} */ ([]);
        const checks = got.map((/** @type {any} */ s, /** @type {number} */ i) => {
          const id = String(i + 1); const title = String(s.storey || id); const ends = s.dangles || []; const out = FACINGS.map((/** @type {string} */ f, /** @type {number} */ k) => [names[k], (s.external || []).filter((/** @type {any} */ w) => w.facing === f).length]).filter((/** @type {any[]} */ x) => x[1]);
          if (out.length) notes.push(t('commands.check.facings', { name: title, list: out.map((/** @type {any[]} */ x) => x.join(' ')).join(' · ') })); if (s.unread) untried.push(left('unread', t('commands.check.storey', { name: title, n: Number(s.unread) }), [id]));
          return { id, title: `${title}: ${t(key + 'rooms')} ${(s.rooms || []).length}`, severity: 'minor', status: !s.walls ? 'unread' : s.closed ? 'pass' : 'fail', count: s.closed ? 0 : Math.max(1, ends.length), rows: s.closed ? [] : ends.length ? ends.map((/** @type {any} */ p) => ['IfcBuildingStorey', title, null, null, `${t(key + 'dangles')} (${fmt(p[0], 2)}; ${fmt(p[1], 2)})`]) : [['IfcBuildingStorey', title, null, null, t(key + 'open')]] };
        });
        return plainly(checks, { summary: ds.name, untried, notes: notes.concat([t(key + 'north.' + (['map', 'true_north'].includes(got[0].north) ? got[0].north : 'model'))]) });
      },
      async georef(ds) {
        const { words } = need('ui/bearbeta/georef-section'); const draw = need('viz/model-draw'); const bounds = await draw.meshesOf(ds.id).then((/** @type {any} */ m) => (m.elements ? draw.boundsOf(m) : null)).catch((/** @type {any} */ err) => { D.log('check-runs', err); return null; });
        const got = await need('data/model-links').georefOf(ds.id, { bounds, extents: true }); if (!got) return { absent: t('model.err.nofile') }; const notes = /** @type {string[]} */ ([]);
        const checks = [{ slot: 0, name: ds.name, d: got.host, c: null }].concat(got.links.map((/** @type {any} */ l, /** @type {number} */ i) => ({ slot: l.slot, name: l.name, d: l.diagnosis, c: got.compare.links[i] }))).map((f) => {
          const n = words.deviations(f.d, f.c); const list = f.d.findings.filter((/** @type {any} */ x) => x.level !== 'info'); const stands = f.c ? words.standing(f.c, ds.name) : null; if (f.c) notes.push(`${f.name}: ${words.sentence(f.d)}`); if (stands) notes.push(`${f.name}: ${stands.textContent}`);
          return { id: String(f.slot), title: f.name, severity: list.some((/** @type {any} */ x) => x.level === 'error') ? 'major' : 'minor', status: n ? 'fail' : 'pass', count: n, rows: !n ? [] : list.map((/** @type {any} */ x) => ['IfcProject', f.name, null, null, x.code === 'no_map_conversion' || x.code.startsWith('map_in_') ? words.sentence(f.d) : words.told(x)]).concat(f.c && f.c.level === 'warn' && f.c.state !== 'mixed' && stands ? [['IfcProject', f.name, null, null, stands.textContent]] : []) };
        });
        return plainly(checks, { summary: words.sentence(got.host), notes, untried: bounds ? [] : [left('form', t('commands.check.extent', { name: ds.name }), ['0'])] });
      },
      async naming(ds) {
        const found = await need('data/naming').run(ds.id); if (!found.length) return { absent: t('commands.check.none.rules') }; const { words } = need('ui/kinds/naming-card'); const untried = /** @type {any[]} */ ([]);
        const checks = found.map((/** @type {any} */ x, /** @type {number} */ i) => {
          const id = String(i + 1); const title = words(x.rule); const no = x.slow || !x.tried; if (no) untried.push(left(x.slow ? 'slow' : 'absent', `${title}: ${t(x.slow ? 'naming.slow.hint' : 'naming.untried')}`, [id])); const named = new Set(x.examples.map((/** @type {any} */ e) => e.id));
          return { id, title, severity: 'minor', status: no ? 'unread' : x.count ? 'fail' : 'pass', count: no ? 0 : x.count, rows: no ? [] : x.examples.map((/** @type {any} */ e) => [e.typ, e.value || null, e.guid, e.id, e.why === 'empty' ? t('naming.empty') : t('naming.why.' + e.why)]).concat(x.ids.filter((/** @type {any} */ n) => !named.has(n)).map((/** @type {any} */ n) => [null, null, null, n, null])) };
        });
        return plainly(checks, { summary: ds.name, untried });
      },
      async designations(ds) {
        const r = await need('data/designations').read(ds.id); const key = 'designations.'; const tried = r.used || r.invalid.length > 0; if (!tried && !r.names) return { absent: t(key + 'summary.none') };
        const of = (/** @type {any} */ e, /** @type {string} */ said) => [e.typ, e.namn, e.guid, e.id, said]; const missing = r.systems.flatMap((/** @type {any} */ s) => s.missing.map((/** @type {any} */ e) => of(e, s.name)));
        const check = (/** @type {string} */ id, /** @type {string} */ title, /** @type {any[][]} */ rows, /** @type {boolean} */ ok = tried, count = rows.length) => ({ id, title, severity: 'minor', status: !ok ? 'unread' : count ? 'fail' : 'pass', count: ok ? count : 0, rows: ok ? rows : [] });
        const checks = [check('invalid', t(key + 'invalid'), r.invalid.map((/** @type {any} */ x) => of(x.element, x.tag))), check('duplicates', t(key + 'duplicates'), r.duplicates.flatMap((/** @type {any} */ x) => x.elements.map((/** @type {any} */ e) => of(e, x.designation)))), check('missing', t('commands.check.undesignated'), missing, r.used && r.systems.length > 0)];
        const n = r.names; if (n) checks.push(check('tags', t(key + 'names.title') + ': ' + t('commands.check.sametag'), n.duplicates.flatMap((/** @type {any} */ x) => x.elements.map((/** @type {any} */ e) => of(e, x.tag))), true), check('unnamed', t(key + 'names.title') + ': ' + t(key + 'names.none'), n.systems.concat(n.types).filter((/** @type {any} */ x) => !x.name).map((/** @type {any} */ x) => [x.cls, null, null, x.id, null]), true));
        return plainly(checks, { summary: t(key + (r.used ? r.findings ? 'summary.findings' : 'summary.ok' : 'summary.none'), { n: r.findings || r.designations.length }), untried: bareOf(checks, t(r.used ? 'commands.check.none.systems' : key + 'summary.none')),
          notes: [r.other ? t(key + 'other', { n: r.other }) : '', n && n.several ? t(key + 'names.several', { n: n.several }) : '', n && n.outside ? t(key + 'names.outside', { n: n.outside }) : '', n && n.untyped ? t(key + 'names.untyped', { n: n.untyped }) : ''] });
      },
      async federated(ds, args) {
        const m = need('analysis/federated'); const ids = [ds.id]; for (const ref of args.against) ids.push((await other(ref, (d) => d.id !== ds.id && d.kind === 'model')).id); const r = await m.run({ datasetIds: ids, threshold: args.overlap ? args.overlap / 100 : undefined });
        // Fewer than two models with a shape leave nothing to try the parts against (G499).
        const bare = r.models.filter((/** @type {any} */ x) => x.elements).length < 2; const key = 'kontrollera.federated.'; const checks = m.KINDS.map((/** @type {string} */ k) => ({ id: k, title: t(key + 'check.' + k), severity: k === 'guid' ? 'major' : 'minor', status: r.counts[k] ? 'fail' : bare ? 'unread' : 'pass', count: r.counts[k] || 0 }));
        return plainly(checks, { table: m.tableOf(r), summary: t(key + 'note', { n: fmt(r.models.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + (x.elements || 0), 0)), models: fmt(r.models.length), pairs: fmt(r.pairs), s: fmt(r.seconds) }), untried: bareOf(checks, t('modelquality.state.empty')).concat(r.missing ? [left('form', t(key + 'missing', { n: r.missing }), ['element'])] : []), notes: [r.shared ? t(key + 'shared', { n: r.shared }) : ''] });
      },
      async plan(ds) {
        if (ds.plan && ds.plan.slag === 'oversiktsplan') return { absent: t('commands.check.none.detailplan') }; const abroad = !!(ds.plan && ds.plan.land && ds.plan.land !== 'SE'); const { sections, answer } = await kindly(ds, 'plan', abroad ? [left('abroad', t('commands.check.abroad'))] : []);
        if (!abroad && !sections.some((/** @type {any} */ s) => s.id === 'catalog')) answer.untried.push(left('catalog', t('commands.check.catalog'))); return answer;
      },
      async comprehensive_plan(ds) {
        if (!ds.plan || ds.plan.slag !== 'oversiktsplan') return { absent: t('commands.check.none.comprehensiveplan') }; const abroad = !!(ds.plan.land && ds.plan.land !== 'SE'); const { sections, answer } = await kindly(ds, 'plan', abroad ? [left('abroad', t('commands.check.abroad'))] : []);
        if (!abroad && !sections.some((/** @type {any} */ s) => s.id === 'catalog')) answer.untried.push(left('catalog', t('commands.check.catalog'))); return answer;
      },
      layers: async (ds) => (await kindly(ds, 'layers')).answer,
      graph: async (ds) => (await kindly(ds, 'graph')).answer,
      document: async (ds) => (await kindly(ds, 'document')).answer,
      images: async (ds) => (await kindly(ds, 'images')).answer,
    };
    return { RUNS, listed, plainly, lineBy, COLUMNS };
  });
})();
