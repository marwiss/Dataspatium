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
  D.define('data/check-runs', ['data/datasets'], (datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const need = (/** @type {string} */ name) => D.require(name);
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
      return { columns: o.table ? o.table.columns : COLUMNS, rows: o.table ? o.table.rows : rows, total: o.table ? 0 : found.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.count, 0), summary: o.summary || '',
        checks: r.checks.map((/** @type {any} */ c) => ({ id: c.id, title: title(c.id), severity: c.severity, status: c.status, count: c.count })), untried, notes: o.notes || [] };
    }
    /** The arguments given, by the names the module has for them, each times its factor. @param {any} args @param {Record<string, string|[string, number]>} names */
    function given(args, names) {
      const out = /** @type {Record<string, any>} */ ({});
      for (const [from, to] of Object.entries(names)) if (args[from] !== undefined && args[from] !== null) out[Array.isArray(to) ? to[0] : to] = Array.isArray(to) ? args[from] * to[1] : args[from];
      return out;
    }
    const same = (/** @type {Array<string>} */ names) => Object.fromEntries(names.map((n) => [n, n]));
    /** One of a list by its name or one of the other keys, refused in words when none or several are. @param {any[]} list @param {string} ref @param {string[]} keys @param {string} what */
    function one(list, ref, keys, what) {
      const hits = list.filter((x) => keys.some((k) => String(x[k] || '') === ref)); const loose = hits.length ? hits : list.filter((x) => String(x.name || '').toLowerCase() === ref.trim().toLowerCase());
      if (loose.length !== 1) throw new Error(t(loose.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('commands.what.' + what), ref }));
      return loose[0];
    }
    /** Another dataset by id or name. @param {string} ref @param {(d: any) => boolean} fits */
    const other = async (ref, fits) => one((await datasets.list()).filter((/** @type {any} */ d) => !d.trashed && fits(d)), ref, ['id', 'name'], 'dataset');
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
    };
    return { RUNS, listed, given, one, other, lineBy, COLUMNS };
  });
})();
