// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The analyses of a building model, a drawing and a plan as commands (P-2783, F819 a), added to those of data/analysis-runs: the same
 * modules and the same tables as the tabs Modell and Plan of Analysera (analysis/model-tables, analysis/plan-tables and the panels'
 * own tables). What the person has written in a tool and that is kept with the model holds here too, an argument goes before it, and
 * nothing is kept. An element, a room, a duct or a circuit that could not be reckoned with stands in `untried`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-analysis-runs', ['data/analysis-runs', 'data/datasets', 'data/model', 'data/check-args', 'analysis/model', 'analysis/model-tables', 'analysis/plan-tables', 'data/issues', 'ui/i18n'], (base, datasets, model, answers, analysis, tables, planTables, issues, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const need = (/** @type {string} */ name) => D.require(name); const n = (/** @type {any} */ v, d = 0) => (v === null || v === undefined ? '–' : i18n.formatNumber(v, { maximumFractionDigits: d }));
    const { told } = base; const { left, given, one } = answers; const quiet = { refresh() {}, redraw() {} };
    /** A sentence for untried when there is something to say. @param {any} has @param {string} why @param {string} key @param {any} [p] */
    const lacks = (has, why, key, p) => (has ? left(why, t(key, p)) : null);
    /** The rows without one of the figures asked for: their number, and which figures. @param {any} out @param {string[]} [names] the columns looked at, every figure when left out */
    function gaps(out, names) {
      const at = out.columns.map((/** @type {any} */ c, /** @type {number} */ i) => [c, i]).filter(([c]) => (names ? names.includes(c.name) : /number|integer/.test(c.type))); const none = (/** @type {any} */ v) => v === null || v === undefined || v === '';
      const rows = out.rows.filter((/** @type {any[]} */ r) => at.some(([, i]) => none(r[i]))); const bare = at.filter(([, i]) => rows.some((/** @type {any[]} */ r) => none(r[i]))).map(([c]) => c.label || c.name);
      return lacks(rows.length, 'unread', 'commands.check.gaps', { n: rows.length, list: bare.join(', ') });
    }
    /** For IFC models only: a drawing has none of it. @param {(ds: any, a: any, ctx: any) => Promise<any>} run */
    const ifc = (run) => async (/** @type {any} */ ds, /** @type {any} */ a, /** @type {any} */ ctx) => (model.isDxf(ds) ? { absent: t('commands.check.none.ifc') } : run(ds, a, ctx));
    /** One of IfcOpenShell's tools, in Python. @param {string} tool @param {(a: any) => any} params */
    const python = (tool, params) => ifc(async (ds, a, ctx) => { const out = await analysis.ifcTool(ds.id, tool, params(a), ctx && ctx.signal ? { signal: ctx.signal } : {}); return told(out, { summary: t('model.ifc.note.' + tool, { n: n(out.total) }) }); });
    /** A tool of the plan. @param {string} tool @param {(a: any) => any} [o] */
    const plan = (tool, o = () => ({})) => async (/** @type {any} */ ds, /** @type {any} */ a) => {
      if (!planTables.toolsFor(ds).includes(tool)) return { absent: t('commands.check.abroad.catalog') };
      if (tool === 'catalog' && planTables.slagOf(ds) === 'oversiktsplan') return { absent: t('plan.catalog.notforop') };
      const out = await planTables.create().compute(ds, tool, o(a)); return told(out, { summary: out.note || out.name });
    };
    /** The person's choice for a tool with the arguments before it, and whether a limit is given without its source. @param {any} kept @param {any} a @param {Record<string, any>} names */
    const chosen = (kept, a, names) => Object.assign({}, kept, given(a, names));

    /** @type {Record<string, (ds: any, args: any, ctx: any) => Promise<any>>} */
    const RUNS = {
      model_board: ifc(async (ds) => {
        const board = need('analysis/model-board'); const name = (/** @type {string} */ id) => t('board.card.' + id); const failed = /** @type {any[]} */ ([]);
        const cards = (await Promise.all(board.cardsFor().map((/** @type {string} */ id) => board.card(ds, id, { read: true }).catch((/** @type {any} */ err) => { D.log('model-board', id, err); failed.push(left('error', `${name(id)}: ${String((err && err.message) || err)}`)); return null; })))).filter(Boolean);
        return told(board.tableOf(cards, t), { summary: t('board.note'), untried: failed.concat(cards.filter((/** @type {any} */ c) => c.missing).map((/** @type {any} */ c) => left('absent', `${name(c.id)}: ${t('board.missing.' + c.missing)}`))) });
      }),
      road_quantities: ifc((ds, a) => D.ensure(['road'], async () => {
        const road = need('analysis/road-quantities'); const out = await road.run(ds.id, { step: a.step ?? 20, by: a.by || 'namn', geometry: !!a.measured }); if (!out.objects) return { absent: t('road.qty.none') };
        return told(out, { summary: t('road.qty.note', { n: n(out.objects), m: n(out.measured) }), untried: [lacks(out.skipped, 'shape', 'road.qty.skipped', { n: n(out.skipped) })],
          notes: [out.differs.length ? t('road.qty.differs.n', { n: n(out.differs.length), p: n(road.OFF * 100) }) : '', out.wholes.length ? t('road.qty.wholes.n', { n: n(out.wholes.length) }) : ''] });
      })),
      areas: ifc(async (ds, a) => {
        const by = /** @type {Record<string, string>} */ ({ measured_rooms: 'measuredRooms' })[a.by] || a.by || 'storeys'; if (!tables.areaWays().includes(by)) throw new Error(t('commands.err.national', { name: by }));
        const out = /** @type {any} */ (await tables.areasTable(ds.id, by, a.unheated ? 'none' : 'warm')); return out.rows.length ? told(out, { untried: [gaps(out)] }) : { absent: out.note };
      }),
      energy: ifc(async (ds, a) => {
        const module = need('ui/analysis/energy-panel'); const energy = need('analysis/energy'); const choice = need('data/ruleset-choice'); const dates = need('data/rule-dates'); const by = a.by || 'parts'; const own = energy.ruled() ? ['number'] : module.views();
        if (by !== 'parts' && by !== 'elements' && !own.includes(by)) throw new Error(t('commands.err.national', { name: by }));
        const energies = given(a, { electricity: 'el', district_heating: 'heat', district_cooling: 'cool', biofuel: 'bio', fossil: 'fossil' }); const kept = await need('analysis/energy-number').kept(ds.id);
        const answersGiven = Object.assign(given(a, { bridges: 'bridges', heated_area: 'atemp', category: 'category', municipality: 'municipality', table: 'table', publicly_owned: 'owned', power: 'power' }), Object.keys(energies).length ? { energy: Object.assign({}, kept.energy, energies) } : {});
        const panel = module.create(Object.assign({ given: answersGiven }, quiet));
        if (by === 'number') { const out = await panel.compute(ds); return told(out, { untried: [gaps(out)] }); }
        if (own.includes(by)) { const out = await panel.viewOut(by, ds); return told(out, { untried: [gaps(out)] }); }
        const pick = choice.current('energy'); const from = pick.chosen ? pick.set.key : 'bfs2026'; const { open } = energy.ruled() ? dates.editions('energy', (await dates.dayOf(ds.id)).day) : { open: [from] };
        const out = await panel.umOut(ds, { by, rules: a.edition || (open.includes(from) ? from : open[0]), building: a.building || 'multi' }); if (out.empty) return { absent: out.note };
        return told(out, { untried: [lacks(out.unknown, 'unread', 'commands.check.envelope', { n: out.unknown })] });
      }),
      energy_difference: ifc((ds) => D.ensure(['analysera'], async () => {
        const histories = await need('data/consumption').load(ds.id); const own = need('analysis/logbook-consumption'); const found = need('analysis/energy-difference').compare(histories); if (!found.length) return { absent: t('logbook.difference.none') };
        const rows = found.flatMap((/** @type {any} */ x) => [...x.years.map((/** @type {any} */ y) => [x.name, own.kindText(x.kind), String(y.year), y.measured, y.simulated, y.difference, y.percent, y.counted]), ...x.months.map((/** @type {any} */ m) => [x.name, own.kindText(x.kind), m.month, m.measured, m.simulated, m.difference, m.percent, 1])]);
        const said = (/** @type {any} */ x) => `${x.name}, ${own.kindText(x.kind)}`; const years = found.flatMap((/** @type {any} */ x) => x.years.map((/** @type {any} */ y) => `${said(x)} ${y.year}: ${n(y.difference, 1)} kWh${y.percent === null ? '' : ` (${n(y.percent, 1)} %)`}`));
        const out = found.flatMap((/** @type {any} */ x) => [...x.years.map(own.leftText), own.aloneText(x.alone)].filter(Boolean).map((/** @type {string} */ text) => ({ x, text })));
        return told({ columns: [{ name: 'galler', type: 'text' }, { name: 'slag', type: 'text' }, { name: 'period', type: 'text' }, { name: 'uppmatt_kwh', type: 'number' }, { name: 'simulerat_kwh', type: 'number' }, { name: 'skillnad_kwh', type: 'number' }, { name: 'skillnad_procent', type: 'number' }, { name: 'manader', type: 'integer' }], rows },
          { summary: years.join('. ') || t('logbook.difference.noyear'), facts: [{ name: 'years', value: found.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.years.length, 0) }, { name: 'months', value: found.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.months.length, 0) }],
            notes: [t('logbook.difference.help')], untried: out.map(({ x, text }) => left('unread', `${said(x)}: ${text}`)) });
      })),
      building: ifc(async (ds, a) => {
        const words = given(a, { place: 'place', day: a.kind === 'cooling' ? 'coolDay' : 'sunDay', start: 'sunFrom', end: 'sunTo', use: 'use', occupancy: 'occupancy' }); const figures = given(a, { transmittance: 'tau', indoor: 'indoor', target: 'target', room_height: 'roomHeight', airflow: 'airflow', recovery: 'recovery' });
        const panel = need('ui/analysis/building-panel').create(Object.assign({ given: Object.assign(words, Object.fromEntries(Object.entries(figures).map(([k, v]) => [k, String(v)])), typeof a.sprinklers === 'boolean' ? { sprinkler: a.sprinklers } : {}) }, quiet));
        panel.setKind(a.kind); const out = await panel.compute(ds); if (!out.rows.length) return { absent: out.note };
        return told(out, { summary: out.lead || out.note, notes: out.how || [], untried: [lacks(out.without, 'shape', 'commands.check.shapeless', { n: out.without }), gaps(out, ['df_medel', 'avstand_m', 'behov_ls', 'efterklang_s', 'varde', 'soltimmar'])] });
      }),
      way: ifc((ds, a) => D.ensure(['draw'], async () => {
        const ways = need('analysis/ways'); const place = (/** @type {number[]} */ p) => { if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new Error(t('commands.err.place3')); return { at: p.slice(0, 2), z: p[2] }; };
        const w = await ways.between(ds.id, place(a.start), place(a.end), a.width || ways.WIDTH, { lift: a.lift !== false }); const lifts = w.lifts || { used: [], unknown: [] }; const named = (/** @type {any} */ x) => x.name || t('ways.lift');
        const untried = [lacks(lifts.unknown.length, 'unread', 'ways.lift.unknown', { names: i18n.listOf(lifts.unknown.map(named), 20) })]; if (w.why) return { absent: [t('ways.why.' + w.why), ...untried.filter(Boolean).map((/** @type {any} */ x) => x.reason)].join(' ') };
        const legs = /** @type {any[]} */ (w.legs); const long = (/** @type {number[][]} */ pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0); const width = a.width || ways.WIDTH;
        return told({ columns: [{ name: 'vaning', type: 'text' }, { name: 'langd_m', type: 'number' }, { name: 'vidare', type: 'text' }], rows: legs.map((l, i) => [l.name, Math.round(long(l.pts) * 100) / 100, i === legs.length - 1 ? '' : t(l.goes === 'lift' ? 'ways.lift' : 'ways.stair')]) },
          { summary: [`${t('ways.length')}: ${n(w.length, 1)} m`, ...lifts.used.map((/** @type {any} */ x) => `${t('ways.lift')}: ${t('ways.lift.ride', { name: named(x), from: x.from, to: x.to })}`)].join('. '),
            facts: [{ name: 'length_m', value: w.length }, { name: 'stair_level_m', value: w.level }, { name: 'narrowest_m', value: w.narrow ? w.narrow.width : null }, { name: 'wide_enough', value: w.wide }, { name: 'lifts', value: lifts.used.map(named) }],
            notes: [w.wide ? '' : t('ways.tight', { width: n(width, 2) + ' m' }), lifts.used.length ? t('ways.lift.how') : '', t('ways.nojudge')].filter(Boolean), untried });
      })),
      quantity_list: ifc(async (ds) => { const out = await tables.listTable(ds.id); return out.rows.length ? told(out) : { absent: out.note }; }),
      schedule: ifc(async (ds, a) => {
        const { TEMPLATES } = need('analysis/schedule'); if (a.template && !TEMPLATES[a.template]) throw new Error(t('commands.err.missing', { what: t('model.tool.schedule'), ref: a.template }));
        const out = await tables.scheduleTable(ds, a.definition || tables.templateText(a.template || 'doors')); return told(out, { facts: [{ name: 'definition', value: JSON.stringify(out.definition) }] });
      }),
      waste_inventory: ifc(async (ds, a) => {
        const panel = need('ui/analysis/inventory-panel'); const [data, settled] = await Promise.all([need('analysis/inventory').gather(ds.id), need('analysis/climate').settled(ds.id)]); if (!data.elements.length) return { absent: t('board.missing.elements') };
        const { out, built } = await panel.viewOf(ds, a.view || 'reuse', { per_area: 'perArea' }[a.measure] || a.measure || 'mass', data, settled); const bare = built.rows.filter((/** @type {any} */ r) => r.mass === null).length;
        return told(out, { untried: [lacks(bare, 'unread', 'commands.check.massless', { n: bare })] });
      }),
      service_life: ifc(async (ds, a) => {
        const service = need('analysis/service-life'); const groups = await service.read(ds.id); if (!groups.length) return { absent: t('board.missing.elements') };
        const c = chosen(await service.choice(ds.id), a, { start: 'start', years: 'period' }); const priced = await service.price(ds.id, groups).catch((/** @type {any} */ err) => { D.log('service-life', err); return null; }); const without = groups.filter((/** @type {any} */ g) => service.lifeFor(g, c) === null).length; const by = service.byYear(groups, c);
        return told(service.tableOf(groups, c, priced ? priced.currency : undefined), { summary: t('service.note', { start: String(c.start), period: String(c.period) }), untried: [lacks(without, 'unread', 'service.without', { n: n(without) })], notes: [by.length ? '' : t('service.years.none'), by.some((/** @type {any} */ y) => y.left) ? t('service.once') : ''] });
      }),
      air_flow: ifc((ds, a) => D.ensure(['draw'], async () => {
        const air = need('analysis/air-flow'); const c = chosen(await air.choice(ds.id), a, { velocity: 'velocity', source: 'source' }); const r = await air.read(ds.id, c.velocity); if (!r) return { absent: t('airflow.none') }; if (/^IFC2/i.test(r.schema)) return { absent: t('airflow.old') };
        const has = r.ducts.filter((/** @type {any} */ x) => x.flow !== null).length; const over = r.ducts.filter((/** @type {any} */ x) => x.over).length; const sizeless = r.ducts.filter((/** @type {any} */ x) => x.flow !== null && x.velocity === null).length; const unjudged = r.ducts.filter((/** @type {any} */ x) => x.velocity !== null && !x.limit).length; const unused = r.terminals.filter((/** @type {any} */ x) => x.why).length;
        return told(need('ui/analysis/air-panel').tableOf(r), { summary: [t('airflow.counted', { n: n(has), of: n(r.ducts.length) }), over ? t('airflow.toofast', { n: n(over) }) : ''].filter(Boolean).join('. '), facts: [{ name: 'too_fast', value: over }], notes: [a.velocity && !a.source ? t('airflow.unsourced') : '', r.stale ? t('airflow.stale', { n: n(r.stale) }) : ''],
          untried: [lacks(has < r.ducts.length || !r.ducts.length, 'unread', 'airflow.counted', { n: n(has), of: n(r.ducts.length) }), lacks(sizeless, 'unread', 'airflow.sizeless', { n: n(sizeless) }), lacks(unjudged, 'limit', 'airflow.unjudged', { n: n(unjudged) }), lacks(unused, 'unread', 'airflow.unused', { n: n(unused) })] });
      })),
      pressure_drop: ifc((ds, a) => D.ensure(['draw'], async () => {
        const drop = need('analysis/pressure-drop'); const got = await drop.load(ds.id); const has = (/** @type {RegExp} */ re) => !!got && Array.from(got.net.nodes.values()).some((/** @type {any} */ x) => re.test(x.typ)); const media = [has(/^IFC(DUCT|AIRTERMINAL)/i) ? 'air' : '', has(/^IFCPIPE/i) ? 'water' : ''].filter(Boolean);
        const medium = a.medium || media[0]; if (!media.includes(medium)) return { absent: t('pdrop.none') }; if (/^IFC2/i.test(got.said.schema)) return { absent: t('pdrop.old') };
        const c = chosen(await drop.choice(ds.id, medium), a, { temperature: 'temperature', density: 'density', viscosity: 'viscosity', roughness: 'rough' }); const r = drop.count(got.net, got.said, medium, c, got.more);
        if (!r.roots.length) return { absent: r.noway ? t(`pdrop.noway.${r.noway}.${medium}`, { n: n(r.terminals) }) : t('pdrop.noway') };
        return told(need('ui/analysis/pressure-panel').tableOf(r), { summary: r.roots.map((/** @type {any} */ g) => `${g.root.namn || g.root.typ}: ${t(g.least ? 'pdrop.least' : 'pdrop.total', { n: n(g.total, 1), to: g.paths[0].namn || g.paths[0].typ })}`).join('. '), notes: r.roots.some((/** @type {any} */ g) => !g.sure) ? [t('pdrop.unsure')] : [],
          untried: [lacks(!r.fluid, 'unread', 'pdrop.nofluid'), lacks(r.missing.length, 'unread', 'pdrop.missing.n', { n: n(r.missing.length) }), lacks(r.apart.length, 'unread', 'commands.check.apart', { n: r.apart.length })] });
      })),
      duct_sound: ifc((ds, a) => D.ensure(['draw'], async () => {
        const sound = need('analysis/duct-sound'); const got = await sound.load(ds.id); if (!got) return { absent: t('dsound.none') }; const c = chosen(await sound.choice(ds.id), a, { reverberation: 'time', distance: 'distance', highest: 'limit', source: 'source' }); const r = sound.count(got.net, got.said, c, got.more);
        if (!r.rooms.length) return { absent: t(got.spaces ? 'commands.check.none.airrooms' : 'dsound.nospaces') }; const known = r.rooms.filter((/** @type {any} */ x) => x.level !== null && !x.sign).length; const over = r.rooms.filter((/** @type {any} */ x) => x.verdict === 'over').length;
        return told(need('ui/analysis/sound-panel').tableOf(r), { summary: [t('dsound.rooms', { n: n(r.rooms.length) }), t('dsound.known', { n: n(known) }), c.limit ? t('dsound.overs', { n: n(over), limit: n(c.limit, 1) }) : ''].filter(Boolean).join('. '), facts: c.limit ? [{ name: 'over_limit', value: over }] : [], notes: [t('dsound.method'), a.highest && !a.source ? t('dsound.unsourced', { list: t('dsound.limit') }) : ''],
          untried: [lacks(known < r.rooms.length, 'unread', 'commands.check.part', { n: r.rooms.length - known, of: r.rooms.length }), lacks(!c.time && !got.absorbs, 'unread', 'dsound.noabsorption'), lacks(r.roomless.length, 'absent', 'commands.check.roomless', { n: r.roomless.length }), lacks(!c.limit, 'limit', 'dsound.unjudged')] });
      })),
      electrical_load: ifc((ds, a) => D.ensure(['draw'], async () => {
        const electric = need('analysis/electrical-load'); const got = await electric.load(ds.id); if (!got) return { absent: t('elload.none') }; const c = chosen(await electric.choice(ds.id), a, { voltage: 'voltage', phases: 'phases', outlet: 'outlet', temperature: 'temperature', highest_drop: 'limit', source: 'source' });
        const r = electric.count(got.net, got.said, c, got.lengths); if (!r.circuits.length) return { absent: t('elload.noway') }; const over = r.circuits.filter((/** @type {any} */ k) => k.over.length).length; const open = r.circuits.filter((/** @type {any} */ k) => k.least || k.current === null || k.totalLeast).length;
        return told(need('ui/analysis/electric-panel').tableOf(r), { summary: [t('elload.counted', { n: n(r.circuits.length) }), over ? t('elload.toomuch', { n: n(over) }) : ''].filter(Boolean).join('. '), facts: [{ name: 'too_much', value: over }], notes: [t('elload.how'), a.highest_drop && !a.source ? t('elload.unsourced') : ''],
          untried: [lacks(open, 'unread', 'commands.check.part', { n: open, of: r.circuits.length }), lacks(r.loose.length, 'absent', 'elload.outside', { n: n(r.loose.length) }), lacks(!c.limit && !r.circuits.some((/** @type {any} */ k) => k.most), 'limit', 'elload.unjudged')] });
      })),
      water_way: ifc((ds, a) => D.ensure(['draw'], async () => {
        const runoff = need('analysis/runoff'); const panel = need('ui/analysis/runoff-panel'); const got = await runoff.groundsOf(ds.id); if (!got.terrains.length) return { absent: t(got.unread ? 'runoff.unread' : 'runoff.none', { n: got.unread }) };
        const at = [a.x, a.y].filter((v) => typeof v === 'number'); if (at.length === 1) throw new Error(t('commands.check.wants', { name: typeof a.x === 'number' ? 'y' : 'x', kind: 'water_way' }));
        const ground = a.ground ? one(got.terrains.map((/** @type {any} */ x) => Object.assign({}, x, { id: String(x.id) })), a.ground, ['id', 'name'], 'ground') : got.terrains[0]; const water = await runoff.open(ground, { fill: a.fill ?? runoff.FILL, apart: true });
        try {
          const b = water.build; const area = (/** @type {number} */ v) => panel.areaOf(v); const share = (/** @type {number} */ v) => t('runoff.share', { area: area(v), share: n(b.total ? 100 * v / b.total : 0, 1) });
          const untried = [lacks(b.sums.lost, 'unread', 'runoff.note.lost', { area: area(b.sums.lost) }), lacks(got.unread, 'shape', 'runoff.note.unread', { n: n(got.unread) })]; const notes = [t('runoff.method'), b.notes.upright ? t('runoff.note.upright', { n: n(b.notes.upright) }) : '', b.notes.doubled ? t('runoff.note.doubled', { n: n(b.notes.doubled) }) : ''];
          if (!at.length) return told(Object.assign(panel.basinsOf(b), { total: b.basins.length + b.more }), { summary: t('runoff.sums', { total: area(b.total), low: share(b.sums.low), edge: share(b.sums.edge), flat: share(b.sums.flat) }), untried, notes });
          const way = await water.at(at[0], at[1]); if (!way) return { absent: t('runoff.outside') };
          return told(panel.wayOf(way), { summary: panel.sentence(way), untried, notes, facts: [{ name: 'ends', value: way.ends }, { name: 'length_m', value: Math.round(way.length * 100) / 100 }, { name: 'drop_m', value: Math.round(way.drop * 1000) / 1000 }, { name: 'area_m2', value: Math.round(way.basin.area * 100) / 100 }] });
        } finally { water.close(); }
      })),
      properties: ifc(async (ds, a) => {
        const list = await analysis.propertyNames(ds.id); if (!list.length) return { absent: t('model.properties.none') };
        if (!a.property) { const fill = need('analysis/fill-rate'); const out = await fill.table(ds.id); return told(out, { summary: t('fillrate.note') }); }
        const p = one(list.filter((/** @type {any} */ x) => !a.set || x.set === a.set), a.property, ['name'], 'property'); return told(await analysis.propertyValues(ds.id, p.set, p.name), { summary: `${p.set} · ${p.name}` });
      }),
      entity_types: async (ds) => told(analysis.entityTypes(ds), { summary: t('model.entities.note', { n: n((ds.model || {}).entities || 0) }) }),
      drawing_quantities: async (ds, a) => {
        if (!model.isDxf(ds)) return { absent: t('commands.check.none.drawing') };
        const names = /** @type {Record<string, string>} */ ({ layer: 'lager', type: 'typ' }); return told(await analysis.drawing(ds.id, [names[a.by] || a.by || 'lager', names[a.then] || a.then || '']), { summary: ds.name });
      },
      issue_summary: ifc(async (ds, a, ctx) => {
        const list = issues.tablesFor((await datasets.list()).filter((/** @type {any} */ d) => !d.trashed && !(ctx && ctx.closed && ctx.closed(d.id))), ds); if (!list.length) return { absent: t('model.issues.none') };
        const names = /** @type {Record<string, string>} */ ({ status: 'topic_status', type: 'topic_type', element_type: 'element_typ', storey: 'element_vaning' }); const of = (/** @type {string|undefined} */ v) => (v ? names[v] || v : ''); const out = await tables.issuesTable(a.table ? one(list, a.table, ['id', 'name'], 'dataset') : list[0], [of(a.by) || 'topic_status', of(a.then)]);
        return told(out);
      }),
      spatial_structure: python('structure', () => ({})),
      property_sets: python('psets', (a) => ({ ifc_class: a.ifc_class || 'IfcElement', qtos: !!a.quantities })),
      ifc_selection: python('select', (a) => ({ query: a.query })),
      geometry: python('geometry', (a) => ({ ifc_class: a.ifc_class || 'IfcElement' })),
      ifc_graph: ifc((ds, a) => D.ensure(['families'], async () => {
        const got = await need('data/ifc-local-graph').make(ds.id); const part = a.part || 'nodes'; const m = got.made;
        return told(need('data/graph').toTable(got.graph[part], part), { summary: t('commands.check.graph', { nodes: n(m.nodes.length), edges: n(m.edges.length), schema: m.fileSchema }), facts: [{ name: 'nodes', value: m.nodes.length }, { name: 'edges', value: m.edges.length }], untried: [lacks(m.unknown, 'unread', 'commands.check.unknown.entities', { n: m.unknown })], notes: [m.skipped ? t('commands.check.graph.skipped', { n: m.skipped }) : ''] });
      })),

      plan_summary: plan('summary'), plan_provisions: plan('provisions'), plan_areas: plan('areas'), plan_catalog: plan('catalog'),
      plan_search: plan('search', (a) => ({ query: a.query || '', typ: a.type || '', form: a.land || '', current: !a.expired })),
    };
    return { RUNS: Object.assign({}, base.RUNS, RUNS) };
  });
})();
