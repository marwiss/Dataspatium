// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building envelope's average thermal transmittance from a model (Energi in Analysera, G8, B-143): Um = Σ U·A / Σ A over the
 * envelope's walls, windows, doors, curtain walls, roofs and floors, compared with Sweden's requirement (BFS 2026:9 bilaga 2 tabell
 * 4, or BBR 29 tabell 9:2a while it may still be applied, before 1 October 2027), and each part's U with the values for an alteration
 * (tabell 6, or BBR 9:92). An element belongs to the envelope when the model calls it external (Pset_*Common.IsExternal, the
 * occurrence's before its type's); a base slab or a roof slab does unless the model says it is not. U is Pset_*Common's
 * ThermalTransmittance; the area the element's base quantity (NetSideArea, Area, NetArea …), else one side of its body, and for a curtain
 * wall that is only the sum of its parts one side of its panes (analysis/curtain-parts, P-1905). The rules
 * measure the inside area and add the thermal bridges, which no IFC property holds and the person writes: the tool's Um is an estimate that says where its
 * numbers come from and never replaces the energy calculation (underlag/energi.md, UL-126).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/energy', ['data/datasets', 'analysis/schedule', 'viz/model-draw', 'data/rulesets', 'data/ruleset-choice', 'data/part-cases', 'analysis/curtain-parts', 'platform/turns', 'data/element-standing'], (datasets, schedule, draw, rulesets, choice, partCases, curtain, turns, standing) => {
    /** The envelope's parts in the order shown; those against the ground only where the act tells them apart (analysis/envelope-sides), and so with those to an unheated room. */
    const PARTS = ['wall', 'curtainwall', 'window', 'rooflight', 'door', 'roof', 'floor', 'groundwall', 'groundfloor', 'innerwall', 'innerfloor', 'innerdoor'];
    /** The rules by edition (data/rulesets): Um's limit per kind of building (null: the rules do not apply) and U's per part for an alteration. */
    const RULES = Object.fromEntries(rulesets.list('SE', 'energy').map((s) => { const v = rulesets.valuesOf(s.id); return [s.key, { source: s.name, um: v.um, alter: v.alter }]; }));
    const BUILDINGS = ['house1', 'house2', 'multi', 'premises', 'small'];
    /** The base quantities that are an element's area, the most fitting first. */
    const AREA = { wall: ['NetSideArea', 'GrossSideArea'], curtainwall: ['GrossSideArea', 'NetSideArea', 'Area'], window: ['Area'], door: ['Area'], roof: ['NetArea', 'GrossArea'], floor: ['NetArea', 'GrossArea'] };
    const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
    const r3 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
    const bool = (v) => (/^(true|\.?t\.?|1|ja|yes|sant)$/i.test(String(v).trim()) ? true : /^(false|\.?f\.?|0|nej|nein|no|falskt)$/i.test(String(v).trim()) ? false : null);
    const text = (v) => { const p = v && typeof v === 'object' ? (v.e !== undefined ? v.e : (v.t !== undefined ? v.v : null)) : v; return typeof p === 'string' || typeof p === 'number' ? String(p) : ''; };

    async function exec(engine, sql) {
      try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; }
    }

    /** The part of the envelope an element of a class would be, with its PredefinedType; '' for none. */
    function partOf(cls, predefined) {
      const c = String(cls || '').toUpperCase();
      if (c === 'IFCWALL' || c === 'IFCWALLSTANDARDCASE' || c === 'IFCWALLELEMENTEDCASE') return 'wall';
      if (c === 'IFCCURTAINWALL') return 'curtainwall';
      if (c === 'IFCWINDOW' || c === 'IFCWINDOWSTANDARDCASE') return 'window';
      if (c === 'IFCDOOR' || c === 'IFCDOORSTANDARDCASE') return 'door';
      if (c === 'IFCROOF') return 'roof';
      if (c === 'IFCSLAB' || c === 'IFCSLABSTANDARDCASE' || c === 'IFCSLABELEMENTEDCASE') return predefined === 'ROOF' ? 'roof' : 'floor';
      return '';
    }

    /**
     * The envelope of a model as above.
     * @param {string} id the model dataset
     * @returns {Promise<{elements: Array<{id: number, name: string, cls: string, storey: string, part: string, area: number|null, areaFrom: string, u: number|null, external: string}>,
     *   unknown: number, unsaid: number[], gone: number, inside: any[]}>} `external` 'property' (IsExternal) or 'kind' (a base or roof slab); `unknown` the elements that could be
     *   part of the envelope but do not say whether they are external, `unsaid` which they are; `gone` how many are left out since they are to be demolished or are temporary;
     *   `inside` the same of those that are not said to be external, their area only by a quantity
     */
    const envelopeOf = (id) => datasets.whole(id, () => envelopeOfNow(id));
    async function envelopeOfNow(id) {
      const { engine } = await datasets.ensureOpen(id); const pace = turns.pace(turns.SHORT);
      const down = await standing.among((sql) => exec(engine, sql), standing.GONE); let gone = 0;
      const every = await exec(engine, "select id, typ, namn, vaning from data where upper(typ) in ('IFCWALL','IFCWALLSTANDARDCASE','IFCWALLELEMENTEDCASE','IFCCURTAINWALL','IFCWINDOW','IFCWINDOWSTANDARDCASE','IFCDOOR','IFCDOORSTANDARDCASE','IFCROOF','IFCSLAB','IFCSLABSTANDARDCASE','IFCSLABELEMENTEDCASE') order by id");
      // What is to be demolished, or is temporary, does not keep the finished building warm (P-2484).
      const rows = every.filter((r) => { if (!down.has(Number(r[0]))) return true; gone++; return false; });
      const list = rows.map((r) => Number(r[0])).join(',') || '-1';
      const kinds = new Map(); for (const r of await exec(engine, `select id, attribut from _entities where id in (${list})`)) { if (pace.due()) await pace.rest(); kinds.set(Number(r[0]), text(schedule.argsOf(String(r[1]))[8]).toUpperCase()); }
      // IsExternal and ThermalTransmittance of the element's Pset_*Common, the occurrence's before its type's.
      const props = new Map();
      for (const [eid, name, value, number, source] of await exec(engine, `select id, namn, varde, tal, kalla from _properties where namn in ('IsExternal', 'ThermalTransmittance') and uppsattning like 'Pset%Common' and id in (${list})`)) {
        if (pace.due()) await pace.rest();
        const p = props.get(Number(eid)) || {};
        const own = source === 'objekt';
        if (p[name] === undefined || (own && !p[name + ':own'])) { p[name] = name === 'IsExternal' ? bool(value) : (Number.isFinite(Number(number)) && number !== null ? Number(number) : Number(value)); p[name + ':own'] = own; }
        props.set(Number(eid), p);
      }
      const qtos = new Map();
      for (const [eid, name, value] of await exec(engine, `select id, namn, varde from _quantities where slag = 'area' and id in (${list})`)) {
        if (pace.due()) await pace.rest();
        const q = qtos.get(Number(eid)) || {};
        if (Number.isFinite(Number(value)) && q[name] === undefined) q[name] = Number(value);
        qtos.set(Number(eid), q);
      }
      const roofSlabs = rows.some((r) => partOf(r[1], kinds.get(Number(r[0]))) === 'roof' && String(r[1]).toUpperCase() !== 'IFCROOF');
      /** @type {number[]} */ const unsaid = [];
      const chosen = []; const inside = /** @type {any[]} */ ([]);
      for (const r of rows) {
        if (pace.due()) await pace.rest();
        const eid = Number(r[0]); const cls = String(r[1]); const predefined = kinds.get(eid) || '';
        const part = partOf(cls, predefined);
        // A roof made of roof slabs is counted in its slabs.
        if (!part || (cls.toUpperCase() === 'IFCROOF' && roofSlabs)) continue;
        const p = props.get(eid) || {};
        const byKind = predefined === 'BASESLAB' || part === 'roof';
        const external = p.IsExternal === true ? 'property' : p.IsExternal === false ? '' : byKind ? 'kind' : null;
        if (external === null) unsaid.push(eid);
        const q = qtos.get(eid) || {};
        const name = AREA[part].find((k) => q[k] > 0) || '';
        const u = Number.isFinite(p.ThermalTransmittance) && p.ThermalTransmittance > 0 ? p.ThermalTransmittance : null;
        (external ? chosen : inside).push({ id: eid, name: String(r[2] || ''), cls, storey: String(r[3] || ''), part, area: name ? q[name] : null, areaFrom: name, u, external: external || '' });
      }
      // An element without an area quantity is measured on its body: one side of a wall, window, door or curtain wall, the plan of a
      // roof or floor (engines/ifc's take-off measures).
      if (chosen.some((e) => e.area === null)) {
        try {
          const meshes = await draw.meshesOf(id);
          for (const e of chosen) {
            if (e.area !== null) continue;
            const s = meshes.stats.get(e.id);
            const v = s ? (e.part === 'roof' || e.part === 'floor' ? s.plan : s.side) : null;
            if (v > 0) { e.area = v; e.areaFrom = 'geometry'; }
          }
          const bare = chosen.filter((e) => e.area === null && e.part === 'curtainwall');
          if (bare.length) {
            const { area } = await curtain.partsOf(id, bare.map((e) => e.id));
            for (const e of bare) if (/** @type {number} */ (area.get(e.id)) > 0) { e.area = /** @type {number} */ (area.get(e.id)); e.areaFrom = 'panes'; }
          }
        } catch (err) { D.log('energy', err); }
      }
      return { elements: chosen, unknown: unsaid.length, unsaid, gone, inside };
    }

    /**
     * The envelope summed per part and as a whole, with Um and the requirements of the rules for a kind of building.
     * The thermal bridges' loss (W/K, linear and point ones together) belongs to Um (BFS 2026:9 1 kap. 14 §); a building without it told,
     * or with elements that do not say whether they are external, is never said to be within the limit.
     * @param {{elements: any[], unknown: number}} env envelopeOf's result @param {'bfs2026'|'bbr29'} rules @param {string} building @param {number|null} [bridges] @param {string} [kase] what the case is, where a country's parts go by that (data/part-cases) @param {string} [day] the case's, where a country's editions go by that
     * @returns {{parts: Array<{part: string, count: number, area: number, u: number|null, ua: number, withoutU: number, withoutArea: number, alter: number|null, alterOk: boolean|null, knownArea: number, untold: any[], bare: any[], names: string[], strict?: number, judge?: boolean}>,
     *   area: number, ua: number, um: number|null, limit: number|null, verdict: 'pass'|'fail'|'incomplete'|'open'|'none'|'measured'|'empty', bridges: number|null, missing: string[], withoutU: number, withoutArea: number, source: string}}
     */
    function summary(env, rules, building, bridges = null, kase = '', day = undefined) {
      // The person's own figures (data/ruleset-choice) go before the edition's.
      const f = choice.figures('energy', day); const set = f.set && f.set.values; const std = ruled() ? RULES[rules] || RULES.bfs2026 : { source: Object.keys(f.own).length || !set ? f.source : f.set.name, um: (set && set.um) || {}, alter: (partCases.pick(kase, day) || set || {}).alter || {} }; const own = f.own; const mine = (group) => Object.assign({}, std[group], ...Object.keys(own).filter((k) => k.startsWith(group + '.')).map((k) => ({ [k.slice(group.length + 1)]: own[k] })));
      const rule = { source: std.source, um: mine('um'), alter: mine('alter') }; const held = ruled() ? {} : /** @type {any} */ (partCases.pick(kase, day)) || {}; const strict = held.strict || {};
      // A person's own figure for windows holds for the roof lights too.
      if (own['alter.window'] !== undefined && rule.alter.rooflight !== undefined) rule.alter.rooflight = own['alter.window'];
      const parts = PARTS.map((part) => {
        const here = env.elements.filter((e) => e.part === part);
        const measured = here.filter((e) => e.area > 0);
        const known = measured.filter((e) => e.u !== null);
        const knownArea = known.reduce((s, e) => s + e.area, 0);
        const ua = known.reduce((s, e) => s + e.u * e.area, 0);
        const u = knownArea > 0 ? ua / knownArea : null;
        const alter = rule.alter[part] === undefined ? null : rule.alter[part];
        // Each element's U is held to the limit, also one whose area is not known; a part with an element without U is never said to pass.
        const told = here.filter((e) => e.u !== null); const untold = here.filter((e) => e.u === null); const bare = here.filter((e) => !(e.area > 0));
        const worst = told.length ? Math.max(...told.map((e) => e.u)) : null; const passes = worst !== null && alter !== null && worst <= alter + 1e-9;
        // Between the two limits of a part the model does not say which one holds (data/part-cases).
        const judge = strict[part] !== undefined && own['alter.' + part] === undefined && worst !== null && worst > strict[part] + 1e-9 && worst <= alter + 1e-9;
        // A part may lie a little over while the whole keeps its loss (13.3.1 in Iceland, § 284 stk. 2 for a Danish holiday home), which the whole answers.
        const most = typeof held.slack === 'number' ? alter * held.slack : (held.slack || {})[part];
        const slack = most !== undefined && own['alter.' + part] === undefined && worst !== null && alter !== null && worst > alter + 1e-9 && worst <= most + 1e-9;
        return { part, count: here.length, area: measured.reduce((s, e) => s + e.area, 0), u, ua, withoutU: measured.length - known.length, withoutArea: here.length - measured.length, alter, alterOk: alter === null || worst === null || judge || slack || (passes && untold.length) ? null : passes, knownArea, untold, bare, names: here.map((e) => String(e.name || '')), ...(judge ? { judge, strict: strict[part] } : slack ? { judge: true, slack } : {}) };
      }).filter((p) => p.count);
      const area = parts.reduce((s, p) => s + p.area, 0);
      const ua = parts.reduce((s, p) => s + p.ua, 0);
      const withoutU = parts.reduce((s, p) => s + p.withoutU, 0);
      const withoutArea = parts.reduce((s, p) => s + p.withoutArea, 0);
      const knownArea = parts.reduce((s, p) => s + (p.u !== null ? p.ua / p.u : 0), 0);
      const um = knownArea > 0 ? (ua + (bridges || 0)) / knownArea : null;
      const missing = (bridges === null ? ['bridges'] : []).concat(env.unknown ? ['unknown'] : []);
      const limit = Object.prototype.hasOwnProperty.call(rule.um, building) ? rule.um[building] : rule.um.multi === undefined ? null : rule.um.multi;
      const verdict = !env.elements.length ? 'empty' : limit === null ? (ruled() ? 'none' : 'measured') : um === null || withoutU || withoutArea ? 'incomplete' : um > limit + 1e-9 ? 'fail' : missing.length ? 'open' : 'pass';
      return { parts, area, ua, um, limit, verdict, bridges, missing, withoutU, withoutArea, source: rule.source };
    }

    /** Whether the app's own editions are those of the country in effect; without them Um is counted and held against the person's own figures alone. */
    const ruled = () => choice.ruledBy('energy', 'SE');
    /** What the comparison rests on, in a sentence: the edition counted by, and the person's own figures. @param {string} rules @param {(key: string, p?: any) => string} t @param {string} [day] the case's */
    function basis(rules, t, day) {
      const f = choice.figures('energy', day); const set = (ruled() && rulesets.list('SE', 'energy').find((s) => s.key === rules)) || f.set;
      return choice.basis(Object.assign({}, f, { set, chosen: f.chosen && f.set === set }), 'energy', t);
    }

    /**
     * What the parts lack, in words: which elements have no U-value or no area, and what U and U·A then rest on; '' when nothing lacks.
     * @param {ReturnType<typeof summary>} sum @param {(key: string, p?: any) => string} t @param {(v: number, d?: number) => string} n
     */
    function lacking(sum, t, n) {
      // Elements of the part that share a name are told apart by their number in the file, also when only one of them lacks something.
      const named = (list, all) => { const name = (e) => String(e.name || ''); const twice = (e) => !name(e) || all.filter((x) => x === name(e)).length > 1; return list.slice(0, 5).map((e) => (twice(e) && e.id !== undefined ? `${name(e)} #${e.id}`.trim() : name(e) || '–')).join(', ') + (list.length > 5 ? t('energy.x.lacks.more', { n: n(list.length - 5) }) : ''); };
      return sum.parts.flatMap((p) => { const what = t('energy.part.' + p.part); const say = (key, list) => (list.length ? t('energy.x.lacks.' + key, { what, n: n(list.length), count: n(p.count), names: named(list, p.names) }) : '');
        return [say('u', p.untold), say('area', p.bare), p.withoutU && p.knownArea > 0 ? t('energy.x.lacks.rest', { known: n(p.knownArea, 1), area: n(p.area, 1) }) : '']; }).filter(Boolean).join(' ');
    }

    /**
     * The envelope as a table: per part with a row for the whole, or per element. Column labels are given by `t`.
     * @param {{elements: any[]}} env @param {ReturnType<typeof summary>} sum @param {'parts'|'elements'} by @param {(key: string, p?: any) => string} t
     * @returns {{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}}
     */
    function tableOf(env, sum, by, t) {
      const cols = (list) => list.map(([name, type]) => ({ name, type, label: t('energy.col.' + name) }));
      if (by === 'elements') {
        return { columns: cols([['del', 'text'], ['namn', 'text'], ['klass', 'text'], ['vaning', 'text'], ['area_m2', 'number'], ['area_ur', 'text'], ['u', 'number'], ['ua', 'number'], ['yttre_ur', 'text']]),
          rows: env.elements.map((e) => [t('energy.part.' + e.part), e.name, e.cls, e.storey, r2(e.area), e.areaFrom === 'geometry' || e.areaFrom === 'panes' ? t('energy.from.' + e.areaFrom) : e.areaFrom, r3(e.u), e.u !== null && e.area ? r2(e.u * e.area) : null, t('energy.external.' + e.external)]) };
      }
      const yes = (ok) => (ok === null ? '' : ok ? t('energy.ok') : t('energy.notok'));
      const rows = sum.parts.map((p) => [t('energy.part.' + p.part), p.count, r2(p.area), r3(p.u), p.u === null ? null : r2(p.ua), p.withoutU + p.withoutArea, p.alter, p.judge ? t('energy.judge') : p.alterOk === null && p.alter !== null ? t('energy.open') : yes(p.alterOk)]);
      if (sum.bridges !== null && sum.parts.length) rows.push([t('energy.bridges'), null, null, null, r2(sum.bridges), null, null, '']);
      if (sum.parts.length) rows.push([t('energy.total'), sum.parts.reduce((s, p) => s + p.count, 0), r2(sum.area), r3(sum.um), sum.um === null ? null : r2(sum.ua + (sum.bridges || 0)), sum.withoutU + sum.withoutArea, sum.limit, sum.verdict === 'pass' ? t('energy.ok') : sum.verdict === 'fail' ? t('energy.notok') : sum.verdict === 'incomplete' || sum.verdict === 'open' ? t('energy.open') : '']);
      return { columns: cols([['del', 'text'], ['antal', 'number'], ['area_m2', 'number'], ['u', 'number'], ['ua', 'number'], ['saknar', 'number'], ['krav', 'number'], ['klarar', 'text']]), rows };
    }

    return { ruled, basis, PARTS, RULES, BUILDINGS, partOf, envelopeOf, summary, lacking, tableOf };
  });
})();
