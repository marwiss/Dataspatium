// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rest of Kontrollera's checks of a model as commands (P-2783, F819 a), beside data/check-runs, whose helpers they use: the lists of
 * what is known of a model (defects, quality), the voids, the classes against bSDD and against another edition, and the checks against
 * a plan, a permit and the building rules of a country. Each uses the module and the words of its card. What the person says on the card
 * is an argument here, with what the card has kept as its default, and nothing is written: not to the model, and not to the card.
 *
 * A thing the app cannot judge is `unread` with its reason, never a clean answer: a plan's provision without a measure, a rule without
 * a value, a place no plan holds. The decision is a person's, which every answer says in its notes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-law-runs', ['data/datasets', 'data/check-args', 'data/check-runs'], (datasets, { given, one, other, left }, base) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const need = (/** @type {string} */ name) => D.require(name);
    const { plainly } = base;
    const fmt = (/** @type {any} */ n, d = 0) => need('ui/i18n').formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    const model = (/** @type {any} */ d) => d.kind === 'model'; const words = (/** @type {any} */ err) => String((err && err.message) || err);
    const TRIED = /** @type {Record<string, string>} */ ({ ok: 'pass', fail: 'fail', warn: 'warn', unknown: 'unread' });

    /** Ids of their own for checks that share one: the second is `height 2`. @param {any[]} checks */
    function numbered(checks) {
      const seen = new Map(); return checks.map((c) => { const n = (seen.get(c.id) || 0) + 1; seen.set(c.id, n); return n > 1 ? Object.assign({}, c, { id: `${c.id} ${n}` }) : c; });
    }
    /** The checks left unread as one entry each of `untried`, with what each says of itself. @param {any[]} checks each with `why` */
    const unreadOf = (checks) => checks.filter((c) => c.status === 'unread').map((c) => left('unread', c.why || t('commands.check.unread', { list: c.title }), [c.id]));
    /** What stops a building from being measured is told as nothing to try: no file, no place on the map, no shapes. @param {() => Promise<any>} fn */
    async function measured(fn) {
      try { return await fn(); } catch (err) {
        if (['plancheck.err.file', 'plancheck.err.place', 'plancheck.err.empty', 'germany.err.place', 'norway.boundary.err.place'].some((k) => t(k) === words(err))) return { absent: words(err) };
        throw err;
      }
    }
    /** A finding of the plan check as a check, in the card's words. @param {any} f */
    function planned(f) {
      const w = need('ui/kinds/plan-check-card').wordsOf(f); const said = [f.text, w.said].concat(w.parts, w.assumed || []).filter(Boolean).join(' '); const status = TRIED[f.status] || 'unread'; const bad = status === 'fail' || status === 'warn';
      return { id: f.check, title: w.title, severity: 'major', status, count: bad ? 1 : 0, why: `${w.title}: ${said}`, rows: bad ? [['IfcBuilding', null, null, null, said]] : [], said };
    }
    /** What the site's layers say, as notes. @param {any[]} conditions */
    const conditionsOf = (conditions) => (conditions || []).filter((c) => c.inside || c.hole || c.distance !== null).map((c) => `${t('plancheck.cond.theme.' + c.theme)}: ` + (c.inside ? (c.labels.length ? t('plancheck.cond.inside.labels', { labels: c.labels.join(', ') }) : t('plancheck.cond.inside')) : c.hole ? t('plancheck.cond.hole') : t('plancheck.cond.near', { distance: fmt(c.distance) })) + ' ' + c.layer);
    const listOf = async (/** @type {any} */ ctx) => (await datasets.list()).filter((/** @type {any} */ d) => !d.trashed && !(ctx && ctx.closed && ctx.closed(d.id)));
    /** Findings of a country's card, each with lines that have a status of their own. @param {any[]} findings @param {{titleOf: (f: any) => string, linesOf: (f: any) => any[], asked: (f: any) => boolean, whyOf: (f: any) => string}} o asked: a requirement, not only a freedom from the permit */
    const national = (findings, o) => numbered(findings.map((f) => {
      const lines = o.linesOf(f); const bad = lines.filter((l) => l.status === 'fail'); const status = f.status !== 'fail' ? TRIED[f.status] || 'unread' : o.asked(f) ? 'fail' : 'info'; const count = status === 'fail' || status === 'info' ? Math.max(1, bad.length) : 0; const title = o.titleOf(f);
      return { id: f.check, title, severity: status === 'info' ? 'info' : 'major', status, count, why: [title + ':', ...lines.filter((l) => l.status !== 'ok').map((l) => l.said), o.whyOf(f)].filter(Boolean).join(' '), rows: !count ? [] : (bad.length ? bad : [{ said: o.whyOf(f) || title }]).map((l) => ['IfcBuilding', null, null, null, l.said]) };
    }));

    /** @type {Record<string, (ds: any, args: any, ctx: any) => Promise<any>>} */
    const RUNS = {
      async defects(ds) {
        const r = await need('analysis/defects').gather(ds.id); const i18n = need('ui/i18n'); const from = (/** @type {string} */ s) => t('defects.from.' + s); const checks = /** @type {any[]} */ ([]);
        for (const d of r.defects) checks.push({ id: d.key, title: `${from(d.source)}: ${d.title}${d.code && d.source !== 'ids' ? ` (${d.code})` : ''}${d.stale ? ` (${t('defects.stale')})` : ''}`, severity: d.severity, status: d.severity === 'info' ? 'info' : 'fail', count: d.count, rows: d.open.map((/** @type {any} */ f) => [f.typ, f.namn, f.guid, f.id, f.detail || '']), ...(need('analysis/defect-mends').nextOf(d) ? { why: d.why, fix: d.fix, next: need('analysis/defect-mends').nextOf(d) } : {}) });
        const failed = new Set(r.failed.map((/** @type {any} */ f) => f.source)); const unread = new Set(r.unread.map((/** @type {any} */ u) => u.of || 'designcheck'));
        // A check that was made and found nothing is said to be so, not left out.
        for (const [source, key] of [['health', 'modelhealth'], ['import', 'importcheck'], ['design', 'designcheck'], ['rooms', 'roomcheck'], ['network', 'netcheck']]) if (!failed.has(source) && !unread.has(key) && !r.defects.some((/** @type {any} */ d) => d.source === source)) checks.push({ id: source, title: from(source), severity: 'minor', status: 'pass', count: 0 });
        const never = r.never.map((/** @type {string} */ k) => { checks.push({ id: k, title: from(k), severity: 'minor', status: 'unread', count: 0 }); return left('notrun', t('defects.never', { list: from(k) }), [k]); });
        const untried = r.failed.map((/** @type {any} */ f) => left('failed', t('defects.failed', { name: from(f.source), message: f.message }))).concat(never,
          r.unread.map((/** @type {any} */ u) => { const key = u.of || 'designcheck'; return left(u.why, t(`${key}.unread.${u.why}`, { n: u.n || 0, list: (u.checks || []).map((/** @type {string} */ id) => (i18n.has(`${key}.${id}`) ? `${t(`${key}.${id}`)} (${id})` : id)).join(', ') })); }));
        return plainly(checks, { summary: t('defects.done', { n: r.defects.length }), untried, notes: [r.approved.length ? t('commands.check.approved', { n: r.approved.length }) : ''] });
      },
      async quality(ds) {
        const m = need('docgen/model-quality'); const r = await m.summary(ds.id); const STATUS = /** @type {Record<string, string>} */ ({ ok: 'pass', partly: 'pass', warn: 'warn', info: 'info', exempt: 'info', measured: 'pass' });
        const checks = numbered(r.rows.map((/** @type {any} */ x) => { const status = x.old ? 'unread' : STATUS[x.state] || 'unread'; const said = [x.text, x.old ? t('modelquality.old') : ''].filter(Boolean).join(' '); return { id: x.id, title: x.name, severity: status === 'info' ? 'info' : 'minor', status, count: status === 'warn' || status === 'info' ? 1 : 0, why: `${x.name}: ${said}`, part: x.state === 'partly' || x.state === 'measured', rows: status === 'warn' || status === 'info' ? [[null, null, null, null, said]] : [] }; }));
        return plainly(checks, { summary: m.summaryLine(r), untried: unreadOf(checks).concat(checks.filter((/** @type {any} */ c) => c.part && c.status === 'pass').map((/** @type {any} */ c) => left('partly', c.why, [c.id]))) });
      },
      async void_provisions(ds) {
        const m = need('analysis/void-provisions'); const r = await m.run(ds.id); if (!r.provisions.length && !(r.holes || []).length) return { absent: t('voidprov.none') }; const nameOf = (/** @type {any} */ x) => [x.typ, x.namn].filter(Boolean).join(' ') || x.guid;
        const kinds = ['gone', 'empty', 'small', 'short', 'early', 'unread']; const row = (/** @type {any} */ p) => [p.typ || 'IfcBuildingElementProxy', p.namn, p.guid, p.id, [t('voidprov.status.' + ((p.answer && p.answer.kind) || 'asked')), p.outdated ? t('commands.check.outdated') : '', p.host ? t('voidprov.in', { name: nameOf(p.host) }) : ''].filter(Boolean).join(' · ')];
        const checks = kinds.map((k) => { const list = r.provisions.filter((/** @type {any} */ p) => p.troubles.includes(k)); const no = k === 'unread'; return { id: k, title: t('voidprov.trouble.' + k), severity: k === 'early' ? 'minor' : 'major', status: !list.length ? r.provisions.length ? 'pass' : 'unread' : no ? 'unread' : 'fail', count: no ? 0 : list.length, rows: no ? [] : list.map(row), why: r.provisions.length ? t('voidprov.trouble.' + k) + (no ? ' ' + list.map(nameOf).join(', ') : '') : t('voidprov.none') }; });
        const holes = r.holes || []; checks.push(/** @type {any} */ ({ id: 'holes', title: t('voidprov.holes'), severity: 'minor', status: holes.length ? 'fail' : r.unheld ? 'unread' : 'pass', count: holes.length, why: r.unheld ? t('voidprov.unheld', { n: r.unheld }) : '', rows: holes.map((/** @type {any} */ x) => ['IfcOpeningElement', x.namn, x.guid, x.id, x.host ? t('voidprov.in', { name: nameOf(x.host) }) : '']) }));
        const bad = r.provisions.filter((/** @type {any} */ p) => p.outdated || p.troubles.some((/** @type {string} */ x) => x !== 'uncut')).length + holes.length;
        return plainly(checks, { summary: t('voidprov.done', { n: fmt(r.provisions.length), bad: fmt(bad) }), untried: unreadOf(checks) });
      },
      async bsdd(ds, args) {
        const dictionaries = /** @type {Record<string, string>} */ ({}); for (const x of args.dictionaries || []) { const i = x.indexOf('='); if (i < 1 || !/^https:\/\//.test(x.slice(i + 1).trim())) throw new Error(t('commands.check.dictionary', { value: x })); dictionaries[x.slice(0, i).trim()] = x.slice(i + 1).trim(); }
        const m = await D.ensure(['ai-tools'], () => need('data/bsdd-check')); const r = await m.run(ds.id, { dictionaries }); if (!r.classes.length) return { absent: t('bsddcheck.none') }; const looked = r.classes.filter((/** @type {any} */ c) => c.state !== 'noaddress');
        const checks = ['missing', 'inactive', 'name'].map((k) => { const list = looked.filter((/** @type {any} */ c) => c.state === k); return { id: 'class.' + k, title: t('bsddcheck.state.' + k), severity: k === 'name' ? 'info' : 'major', status: !looked.length ? 'unread' : !list.length ? 'pass' : k === 'name' ? 'info' : 'fail', count: list.length }; })
          .concat(['entity', 'value', 'missing'].map((k) => { const list = r.findings.filter((/** @type {any} */ f) => f.kind === k); return { id: k, title: t('bsddcheck.kind.' + k), severity: 'major', status: list.length ? 'fail' : r.tried ? 'pass' : 'unread', count: list.length }; }));
        const no = checks.filter((c) => c.status === 'unread').map((c) => c.id);
        return plainly(checks, { table: m.tableOf(r), summary: t('bsddcheck.summary', { classes: fmt(looked.length), elements: fmt(r.elements), tried: fmt(r.tried) }), untried: [r.unread.length ? left('address', t('bsddcheck.unread', { list: r.unread.join(', ') }), looked.length ? [] : no) : null, looked.length && no.length ? left('absent', t('commands.check.bsdd.nothing'), no) : null, r.untried ? left('python', t('bsddcheck.untried', { n: r.untried })) : null, r.more ? left('more', t('bsddcheck.more', { n: fmt(r.more) })) : null].filter(Boolean) });
      },
      async class_edition(ds, args) {
        const { m, tables } = await D.ensure(['ai'], async () => ({ m: need('data/class-edition'), tables: await need('data/class-tables').list() })); const systems = await m.systems(ds.id); if (!systems.length) return { absent: t('classedition.none') };
        if (!args.system && systems.length > 1) throw new Error(t('commands.check.which', { name: 'system', list: systems.map((/** @type {any} */ s) => s.name).join(', ') }));
        const system = args.system ? one(systems, args.system, ['key', 'name'], 'system') : systems[0]; const table = one(tables, args.edition, ['id', 'name'], 'dataset'); const r = await m.run(ds.id, system.key, table.id);
        const checks = ['reused', 'gone', 'moved', 'name'].map((k) => { const n = r.classes.filter((/** @type {any} */ c) => c.state === k).length; return { id: k, title: t('classedition.state.' + k), severity: k === 'reused' || k === 'gone' ? 'major' : 'minor', status: n ? 'fail' : 'pass', count: n }; });
        const whole = m.tableOf(r, r.classes.map((/** @type {any} */ c) => c.to)); return plainly(checks, { table: { columns: whole.columns, rows: whole.rows.filter((/** @type {any} */ _x, /** @type {number} */ i) => r.classes[i].state !== 'ok') }, summary: t('classedition.summary', { all: fmt(r.classes.length), ok: fmt(r.counts.ok), name: fmt(r.counts.name + r.counts.reused), moved: fmt(r.counts.moved), gone: fmt(r.counts.gone) }) });
      },
      async ventilation(ds, args) {
        const m = need('data/ventilation-control'); for (const k of ['last', 'due', 'later']) if (args[k] && !/^\d{4}-\d\d-\d\d$/.test(args[k])) throw new Error(t('commands.check.day', { name: k }));
        const { kept, systems: all, made } = await m.whole(ds.id); const hint = await m.hint(ds.id); const asked = String(args.named || '').trim().toLowerCase(); const some = asked ? all.filter((/** @type {any} */ s) => [s.guid, s.name].some((x) => x.toLowerCase() === asked)) : all;
        if (asked && !some.length) throw new Error(t('ovk.command.unknown', { name: args.named }));
        const many = some.length > 1; const notes = /** @type {string[]} */ ([]); const say = (/** @type {any} */ s, /** @type {string} */ x) => { const line = many && x ? `${s.name}: ${x}` : x; if (line && !notes.includes(line)) notes.push(line); }; const badges = /** @type {string[]} */ ([]);
        const checks = (some.length ? some : [null]).map((/** @type {any} */ s) => {
          const own = s ? s.parts.filter((/** @type {number} */ x) => hint.units.includes(x)).length : hint.recovery; say(s, own ? t(s ? 'ovk.hint.system' : 'ovk.hint.recovery', { n: own }) : '');
          const r = m.judge(Object.assign(m.factsOf(kept, s ? s.guid : '', made), given(args, { building: 'building', system: 'system', last: 'last', due: 'due', later: 'later' }))); const check = { id: s && many ? s.guid : 'control', title: s ? `${t('ovk.title')}: ${s.name}` : t('ovk.title'), severity: 'major' };
          if (!r) return Object.assign(check, { status: 'unread', count: 0, why: t('ovk.waiting'), rows: [], bare: true });
          badges.push((many ? s.name + ': ' : '') + t(r.needed === 'no' ? 'ovk.is.no' : r.needed === 'first' ? 'ovk.is.first' : r.overdue ? 'ovk.is.overdue' : 'ovk.is.yes', { n: r.years || 0 })); const next = r.needed === 'yes' ? (r.next ? t('ovk.next.' + r.from, { date: r.next }) : t('ovk.next.none')) : '';
          for (const x of [t('ovk.why.' + r.why), r.made ? t('ovk.made', { day: r.last }) : '', next, r.until > r.next ? t('ovk.made.until', { date: r.until, next: r.next }) : '', r.certificate ? t('ovk.certificate.' + r.certificate) : '']) say(s, x); if (r.needed !== 'no' && !notes.includes(t('ovk.duties'))) notes.push(t('ovk.duties'));
          return Object.assign(check, { status: r.overdue ? 'fail' : r.needed === 'no' || r.next ? 'pass' : 'unread', count: r.overdue ? 1 : 0, why: next || t('ovk.why.' + r.why), rows: r.overdue ? [[s ? 'IfcDistributionSystem' : 'IfcBuilding', s ? s.name : null, s ? s.guid : null, null, next]] : [] });
        });
        if (checks.every((/** @type {any} */ c) => c.bare)) return { absent: [t('ovk.waiting'), ...notes].join(' ') };
        return plainly(checks, { summary: badges.join(' · '), untried: unreadOf(checks), notes });
      },
      async plan_fit(ds, args, ctx) {
        const m = need('ui/kinds/plan-check-card'); const list = await listOf(ctx); let plan = args.plan ? await other(args.plan, (d) => m.plansIn([d]).length > 0) : null;
        return measured(async () => {
          if (!plan) { const at = await m.originOf(ds.id); if (at) plan = (await need('data/plan-basis').basisOf(ds.id, at, list)).plans[0] || null; }
          const r = await m.run(ds.id, plan ? plan.id : '', list, { complement: args.complement === true }); const checks = numbered(r.findings.map(planned)); const untried = unreadOf(checks);
          if (!plan) untried.unshift(left('plan', t('permit.place.okand'))); else if (!checks.length) untried.push(left('absent', t('commands.check.provisions', { name: plan.name || '' })));
          const near = r.neighbours; return plainly(checks, { summary: [ds.name, plan ? plan.name || plan.namn : ''].filter(Boolean).join(': '), untried, notes: conditionsOf(r.conditions).concat([near ? t('plancheck.neighbours.count', { near: near.near, around: near.around, nearDist: need('data/site-facts').NEIGHBOURS.near, aroundDist: need('data/site-facts').NEIGHBOURS.around }) : '', checks.some((c) => c.status === 'fail') ? m.allowed() : '', t('commands.check.board')]) });
        });
      },
      async site_trial(ds, args, ctx) {
        const { CANNOT } = need('ui/kinds/site-trial-card'); return measured(async () => {
          const r = await need('data/site-trial').run(ds.id, { e: args.east, n: args.north, turn: args.turn || 0 }, await listOf(ctx)); const v = r.verdict; const checks = numbered(r.findings.map(planned));
          const inside = v.conditions.map((/** @type {string} */ k) => t('plancheck.cond.theme.' + k)); if (inside.length) checks.push({ id: 'conditions', title: t('plancheck.conditions'), severity: 'major', status: 'warn', count: inside.length, rows: inside.map((/** @type {string} */ x) => ['IfcBuilding', null, null, null, x]) });
          if (r.neighbours && r.neighbours.overlapping) checks.push({ id: 'overlapping', title: t('plancheck.neighbours'), severity: 'major', status: 'warn', count: r.neighbours.overlapping, rows: [['IfcBuilding', null, null, null, t('plancheck.neighbours.overlapping', { n: r.neighbours.overlapping })]] });
          const silent = r.conditions.filter((/** @type {any} */ c) => !c.inside && !c.hole && c.distance === null); const untried = unreadOf(checks); if (!r.plan) untried.unshift(left('plan', t(`sitetrial.verdict.${v.key}.help`))); else if (v.key === 'proposal') untried.unshift(left('proposal', t('sitetrial.verdict.proposal.help')));
          if (r.missing.length) untried.push(left('layers', t('sitetrial.cannot.layers', { list: r.missing.map((/** @type {string} */ k) => t('plancheck.cond.theme.' + k)).join(', ') }))); if (silent.length) untried.push(left('silent', t('sitetrial.cannot.silent', { list: silent.map((/** @type {any} */ c) => c.layer).join(', ') }))); if (!r.neighbours) untried.push(left('buildings', t('sitetrial.cannot.buildings')));
          return plainly(checks, { summary: [t('sitetrial.verdict.' + v.key), r.plan ? r.plan.name || r.plan.namn : ''].filter(Boolean).join(': '), untried, notes: [t('sitetrial.building', { area: fmt(r.building.area), height: fmt(r.building.height, 1) })].concat(conditionsOf(r.conditions), CANNOT.map((/** @type {string} */ k) => t('sitetrial.cannot.' + k))) });
        });
      },
      async rules(ds) {
        const m = need('data/rule-library'); const measures = await m.measure(ds.id); let results = m.evaluate(measures);
        // A building without a lift is only wrong by what it is, which the person says on the card (P-366): until then it is to judge.
        results = m.restated(results, 'level-lift', (/** @type {any} */ x) => (x.status === 'fail' ? 'warn' : null)); const { valueOf } = need('ui/kinds/rules-card');
        const checks = results.map((/** @type {any} */ r) => {
          const bad = r.items.filter((/** @type {any} */ x) => x.status === 'fail' || x.status === 'warn'); const title = m.titleOf(r.rule); const ref = r.rule.bare ? '' : m.reference(r.rule); const status = bad.length ? r.items.some((/** @type {any} */ x) => x.status === 'fail') ? 'fail' : 'warn' : r.status === 'ok' ? 'pass' : 'unread'; const unknown = r.items.filter((/** @type {any} */ x) => x.status === 'unknown').length;
          return { id: r.rule.id, title: [title, ref].filter(Boolean).join(', '), severity: status === 'fail' ? 'major' : 'minor', status, count: bad.length, unknown, of: r.status, rows: (r.rule.bare ? r.items : bad).map((/** @type {any} */ x) => [null, x.label, x.guid || null, null, valueOf(r.rule, x.value, x.also)]) };
        });
        const named = (/** @type {any[]} */ list) => list.map((c) => c.title).join(' · '); const of = (/** @type {string} */ s) => checks.filter((/** @type {any} */ c) => c.of === s); const none = of('none'); const bare = of('measured'); const lacks = checks.filter((/** @type {any} */ c) => c.unknown);
        const tried = results.filter((/** @type {any} */ r) => !['none', 'measured'].includes(r.status)); const met = tried.filter((/** @type {any} */ r) => r.status === 'ok').length;
        return plainly(checks, { summary: tried.length ? t('rulelib.met', { n: met, of: fmt(tried.length) }) : ds.name, untried: [measures.geometry_error ? left('form', t('rulelib.geometry.none', { reason: String(measures.geometry_error) })) : null, none.length ? left('absent', t('commands.check.absent', { list: named(none) }), none.map((/** @type {any} */ c) => c.id)) : null,
          bare.length ? left('norules', t('commands.check.norules', { list: named(bare) }), bare.map((/** @type {any} */ c) => c.id)) : null, lacks.length ? left('unknown', t('commands.check.novalue', { list: lacks.map((/** @type {any} */ c) => `${c.title} (${fmt(c.unknown)})`).join(' · ') }), lacks.map((/** @type {any} */ c) => c.id)) : null].filter(Boolean),
        notes: [results.some((/** @type {any} */ r) => r.rule.id === 'level-lift' && !r.rule.bare && r.items.some((/** @type {any} */ x) => x.status === 'warn')) ? t('commands.check.lift') : '', tried.length ? t('rulelib.support') : ''] });
      },
      async permit(ds) {
        const r = await need('data/permit-ready').run(ds.id, { keep: false }); const STATUS = /** @type {Record<string, string>} */ ({ pass: 'pass', fail: 'fail', na: 'unread' });
        const checks = numbered(r.ids.map((/** @type {any} */ x) => ({ id: x.identifier || x.name, title: x.name, severity: 'major', status: STATUS[x.status], count: x.status === 'fail' ? Math.max(1, x.failed) : 0, why: `${x.name}: ${t('permit.status.na')}`, rows: x.status !== 'fail' ? [] : (x.examples.length ? x.examples : [x.instructions || t('permit.status.fail')]).map((/** @type {string} */ e) => [null, null, null, null, e]) })));
        const s = r.schema; checks.push({ id: 'schema', title: t('permit.schema'), severity: 'major', status: !s ? 'unread' : s.errors ? 'fail' : 'pass', count: s ? s.errors : 0, why: t('commands.check.unread', { list: t('permit.schema') }), rows: s && s.errors ? s.examples.map((/** @type {string} */ e) => [null, null, null, null, e]) : [] });
        const g = r.georef; const key = 'kontrollera.basics.'; checks.push({ id: 'georef', title: t('permit.georef'), severity: 'major', status: !g ? 'unread' : g.status === 'fail' ? 'fail' : g.status === 'ok' ? 'pass' : 'warn', count: g && g.status !== 'ok' ? Math.max(1, g.faults.length) : 0, why: t('commands.check.unread', { list: t('permit.georef') }), rows: g && g.status !== 'ok' ? g.faults.map((/** @type {any} */ f) => ['IfcProject', null, null, null, t(`${key}fault.${f.code}`, { n: f.count })]) : [] });
        const p = r.place; if (!p.georeferenced) checks.push({ id: 'place', title: t('permit.place'), severity: 'major', status: 'fail', count: 1, rows: [['IfcProject', null, null, null, t('permit.place.nogeo')]] });
        const place = p.georeferenced ? t('permit.place.' + p.basis, { plan: p.plan || '' }) : ''; return plainly(checks, { summary: r.ready ? t('permit.ready') : ds.name, untried: unreadOf(checks).concat(p.georeferenced && p.basis === 'okand' ? [left('plan', place)] : []), notes: [p.basis === 'okand' ? '' : place, s && s.warnings ? t('permit.schema.warnings', { n: s.warnings }) : '', t('commands.check.board')] });
      },
      async received_package(ds) {
        if (!need('ui/kinds/permit-review-card').isReceived(ds)) return { absent: t('commands.check.none.package') }; const p = ds.source.permit; const files = p.files || [];
        // What the dataset's file says of the files, without this app having tried them, is no check of theirs (data/permit-tried).
        const own = (await need('data/permit-tried').of(ds)).files; const file = (/** @type {any} */ f) => [null, f.path || f, null, null]; const row = (/** @type {any} */ f, /** @type {string} */ k) => [...file(f), t('permitreview.file.' + k, { path: f.path || f })];
        const of = (/** @type {string} */ id, /** @type {any[]} */ list) => ({ id, title: t('commands.check.package.' + id), severity: 'major', status: !own || !files.length ? 'unread' : list.length ? 'fail' : 'pass', count: own ? list.length : 0, rows: own ? list.map((f) => row(f, id)) : [], why: t(own ? 'commands.check.package.none' : 'permitreview.untried') });
        const checks = [of('missing', files.filter((/** @type {any} */ f) => f.missing)), of('changed', files.filter((/** @type {any} */ f) => !f.ok && !f.missing)), of('extra', p.extra || [])]; const bad = checks.reduce((n, c) => n + c.count, 0);
        return plainly(checks, { summary: !own ? t('permitreview.untried') : bad ? t('permitreview.files.some', { n: bad }) : t('permitreview.files.all', { n: files.length }), untried: unreadOf(checks), notes: (p.missing || []).map((/** @type {any} */ m) => t('permitreview.lacks.' + m.part) + (m.why ? ' ' + t('permitpkg.why', { message: m.why }) : '')) });
      },
      async control_plan(ds) {
        const m = need('data/control-plan'); const findings = m.check(await m.list(ds.id), await m.info(ds.id), undefined, need('data/country').is('SE')); const say = (/** @type {any} */ f) => t('controlplan.check.' + f.code, f.params); const told = findings.filter((/** @type {any} */ f) => f.level === 'info'); const by = new Map();
        for (const f of findings) if (f.level !== 'info') { const c = by.get(f.code) || { id: f.code, title: say(f), severity: f.level === 'error' ? 'major' : 'minor', status: f.level === 'error' ? 'fail' : 'warn', count: 0, rows: [] }; c.count++; c.rows.push([null, (f.params && f.params.title) || null, f.guid || null, null, say(f)]); by.set(f.code, c); }
        const checks = by.size ? Array.from(by.values()) : [{ id: 'plan', title: t('controlplan.title'), severity: 'minor', status: 'pass', count: 0 }]; const first = need('data/country').is('SE') ? await need('data/ventilation-control').planPoint(ds.id, await m.list(ds.id)) : null;
        return plainly(checks, { summary: `${t('controlplan.title')}: ${ds.name}`, notes: told.map(say).concat(first ? [t('ovk.plan.suggest', { title: first.title })] : []) });
      },
      async as_built(ds, args) {
        const m = need('ui/kinds/as-built-card'); const granted = await other(args.approved, (d) => d.id !== ds.id && model(d)); const { result, notes, diff } = await m.compare(ds.id, granted.id, { signal: args.signal });
        const checks = result.rows.map((/** @type {any} */ r) => {
          const said = m.said(r); const list = r.check !== 'elements' || !diff ? [] : [['added', diff.onlyHere], ['removed', diff.onlyThere], ['changed', diff.changed]].flatMap(([k, l]) => (l || []).map((/** @type {any} */ e) => [e.typ, e.namn, e.guid, null, t('asbuilt.list.' + k)])); const status = r.status === 'ok' ? 'pass' : r.status === 'changed' ? 'fail' : 'unread';
          return { id: r.check, title: t('asbuilt.check.' + r.check), severity: 'major', status, count: status === 'fail' ? (r.check === 'elements' ? r.added + r.removed + r.changed : 1) : 0, why: `${t('asbuilt.check.' + r.check)}: ${said}`, rows: status !== 'fail' ? [] : list.length ? list : [['IfcBuilding', null, null, null, said]] };
        });
        return plainly(checks, { summary: `${ds.name}: ${granted.name}`, untried: unreadOf(checks), notes: notes.concat([t('asbuilt.support')]) });
      },
      norway: (ds, args, ctx) => measured(async () => {
        const m = need('ui/kinds/norway-check-card'); const r = await m.run(ds.id, { fetch: args.fetch === true, list: await listOf(ctx) }); const whyOf = (/** @type {any} */ f) => f.assume.filter((/** @type {string} */ a) => a !== 'sunk').map((/** @type {string} */ a) => t('norway.assume.' + a)).join(' ');
        // What a building may be without an application is a freedom: one that is larger needs an application, and is no fault.
        const checks = national(r.findings, { titleOf: m.titleOf, linesOf: m.linesOf, whyOf, asked: (f) => ['height', 'plan', 'distance'].includes(f.check) });
        return plainly(checks, { summary: `${t('norway.title')}: ${ds.name}`, untried: unreadOf(checks).concat((r.plansHere || []).length ? [] : [left('plan', t('norway.noplan'))]), notes: [r.measures.sunk ? t('norway.assume.sunk') : '', r.terrain ? `${t('norway.terrain')}: ${r.terrain}` : '', t('norway.support')] });
      }),
      germany: (ds, args, ctx) => measured(async () => {
        const m = need('ui/kinds/germany-check-card'); const kept = (await m.factsOf(ds.id)) || {}; const facts = Object.assign({ plot: kept.plot || null, side: kept.side ?? null, zone: kept.zone || '', law: kept.law || '' }, given(args, { plot: 'plot', side: 'side', zone: 'zone', law: 'law', day: 'day' })); const r = await m.run(ds.id, Object.assign({ fetch: args.fetch === true, list: await listOf(ctx) }, facts));
        const checks = national(r.findings, { titleOf: m.titleOf, linesOf: (f) => f.lines.map((/** @type {any} */ x) => ({ status: x.status, said: m.saidOf(x) + (x.text ? ` "${x.text}"` : '') })), whyOf: m.assumedOf, asked: () => true });
        return plainly(checks, { summary: `${t('germany.name')}: ${ds.name}`, untried: unreadOf(checks).concat(r.plans.length ? [] : [left('plan', t(r.placed ? 'germany.noplan' : 'germany.noplace'))], r.othersLeft ? [left('others', t('germany.others.left', { n: r.othersLeft }))] : []).concat(r.housesLeft ? [left('others', r.housesLeft > 0 ? t('germany.houses.left', { n: r.housesLeft }) : t('germany.houses.wide'))] : []), notes: (r.credit ? [r.credit] : []).concat((r.housesMay || []).map((/** @type {string} */ x) => t('germany.houses.may.' + x, { distance: fmt(r.housesApart, 1) + '\u00a0m' })), [r.terrain ? `${t('germany.m.terrain')}: ${r.terrain}` : '', t('germany.support')]) });
      }),
      async floor_area(ds, args) {
        const country = need('data/country'); const codes = ['DK', 'FI', 'AX', 'FO', 'GL'].filter((c) => country.shows('card:floor-area-' + c.toLowerCase())); const code = args.country || (codes.length === 1 ? codes[0] : ''); if (!codes.includes(code)) throw new Error(t('commands.check.which', { name: 'country', list: codes.join(', ') })); const key = code.toLowerCase();
        const m = need('ui/kinds/floor-area-card'); const facts = await need('data/floor-area-check').read(ds.id, code); Object.assign(facts, given(args, { kind: 'kind', plot: 'plot', allowed: 'limit', others: 'others', homes: 'homes' })); if (!facts.plot && code !== 'FI' && code !== 'GL') facts.plot = await m.plotOf(ds.id); if (code === 'GL' && facts.kind !== 'etage') facts.kind = 'other';
        const r = await m.run(ds.id, code, facts); const says = t('floorarea.says.' + r.status + (r.status === 'plot' || (r.status === 'limit' && code !== 'GL') ? '' : '.' + key)); const span = (/** @type {any} */ x, /** @type {string} */ unit) => (x.low === x.high ? fmt(x.low, 1) : `${fmt(x.low, 1)}–${fmt(x.high, 1)}`) + ' ' + unit; const byRatio = !!need('data/floor-area-check').BY_RATIO[code];
        const got = [r.status === 'none' ? '' : span(r, 'm²'), r.ratio ? span(r.ratio, '%') : '', r.limit ? `${t('floorarea.may.' + r.limitFrom)}: ${fmt(r.limit, 1)} ${byRatio ? '%' : 'm²'}` : ''].filter(Boolean).join(' · '); const STATUS = /** @type {Record<string, string>} */ ({ ok: 'pass', fail: 'fail', whole: 'warn' }); const status = STATUS[r.status] || 'unread'; const bad = status === 'fail' || status === 'warn';
        const checks = [{ id: 'area', title: t('floorarea.title.' + key), severity: 'major', status, count: bad ? 1 : 0, why: [says, got].filter(Boolean).join(' '), rows: bad ? [['IfcBuilding', null, null, null, `${says} ${got}`]] : [] }]; const metres = (/** @type {any} */ v) => (v === null ? t('norway.none') : fmt(v, 2) + ' m');
        for (const x of (r.right && r.right.measures) || []) { const said = t('floorarea.right.' + x.what, x.what === 'storeys' ? { value: x.value, limit: x.limit } : { value: metres(x.value), limit: metres(x.limit) }); const s = STATUS[x.status] || 'unread'; checks.push({ id: x.what, title: said, severity: 'major', status: s, count: s === 'pass' || s === 'unread' ? 0 : 1, why: `${said}: ${t('floorarea.status.' + x.status)}`, rows: s === 'pass' || s === 'unread' ? [] : [['IfcBuilding', null, null, null, said]] }); }
        return plainly(checks, { summary: [says, got].filter(Boolean).join(' '), untried: unreadOf(checks).concat(r.unmeasured.length ? [left('rooms', t('floorarea.unmeasured', { names: r.unmeasured.join(', ') }))] : [], r.missing ? [left('form', t('floorarea.missing', { n: r.missing }))] : []), notes: r.storeys.map((/** @type {any} */ s) => `${s.name}: ${span(s, 'm²')}`).concat([t('floorarea.left.' + key), t('floorarea.support')]) });
      },
      async bridge_list(ds) {
        const m = need('data/bridge-list'); const said = (await need('platform/storage/idb').getSetting(m.SETTING, null)) || {}; const tables = await D.ensure(['issues'], () => need('data/ids-lint').tables()); const r = await m.read(ds.id, await m.groupOf(ds.id), m.classesOf(tables, String((ds.model && ds.model.schema) || ''))); if (!r.rows.length) return { absent: t('bridgelist.none') };
        const lacks = new Map(r.rows.map((/** @type {any} */ x) => [x.id, new Set(m.missing(x.facts, { names: !!said.names }))])); const wrong = r.rows.flatMap((/** @type {any} */ x) => m.problems(x.facts).map((/** @type {any} */ p) => Object.assign({ row: x }, p))); const row = (/** @type {any} */ x, /** @type {string} */ text) => [x.cls, x.name, null, x.id, text];
        const checks = m.NAMES.map((/** @type {string} */ name) => { const list = r.rows.filter((/** @type {any} */ x) => /** @type {Set<string>} */ (lacks.get(x.id)).has(name)); const odd = wrong.filter((/** @type {any} */ p) => p.name === name); const n = list.length + odd.length; return { id: name, title: name, severity: 'major', status: n ? 'fail' : 'pass', count: n, rows: list.map((/** @type {any} */ x) => row(x, t('bridgelist.show.fact', { name }))).concat(odd.map((/** @type {any} */ p) => row(p.row, t('bridgelist.odd.' + p.code, { name, value: p.row.facts[name], objects: t('bridgelist.objects', { n: 1 }) })))) }; });
        return plainly(checks, { summary: `${m.SOURCE}: ${t('bridgelist.objects', { n: r.rows.length })}` });
      },
    };
    return { RUNS: Object.assign({}, base.RUNS, RUNS) };
  });
})();
