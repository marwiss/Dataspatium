// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands about places and plans that no change set holds (P-2793, P-2808; B-404): find_place asks the country's own service where
 * a place is, as Sök ort on an empty map does, and check_plan_merge and merge_plans make two edited copies of one plan one, as Slå ihop två
 * kopior does (data/plan-merge). Three propose steps and change nothing (P-2857, P-2860): generate_site_steps the site of an area on the
 * map (data/site-steps), compute_georeference a model's place from points measured on the map (data/georef), generate_plan_steps the
 * provisions a volume study would need (data/plan-proposal). What they answer as `steps` is what change_model or change_plan takes, and the
 * person approves it there. Long steps, such as a terrain's points, are kept here and answered as a reference (`kept:`) that
 * change_model and check_model_changes take in their place. data/commands calls `add` with its own `define`; the posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-proposals', ['data/datasets'], (datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The most of what is taken, and of the conflicts, that an answer tells one by one. */
    const MOST = 200;

    /** Steps longer than this are answered as a reference; so many sets are kept, the latest. */
    const LONG = 20000; const KEPT = 4;
    /** @type {Map<string, string>} */ const kept = new Map(); let made = 0;
    /** The steps as an answer gives them, each with its arguments beside the tool. @param {any[]} steps @returns {string} */
    function given(steps) {
      const text = JSON.stringify(steps.map((s) => (s.args && !('tool' in s.args) ? Object.assign({ tool: s.tool }, s.args) : s))); if (text.length <= LONG) return text;
      const ref = `kept:${++made}`; kept.set(ref, text); while (kept.size > KEPT) kept.delete(Array.from(kept.keys())[0]);
      return ref;
    }
    /** The steps a reference stands for; what is no reference, or one that is no longer kept, comes back as it is. @param {any} text */
    const stepsOf = (text) => (typeof text === 'string' && kept.get(text)) || text;
    const isKept = (/** @type {any} */ text) => /^kept:\d+$/.test(String(text));
    /** An argument that is JSON as text. @param {any} text @param {string} says what is said when it is not */
    function listOf(text, says) { let v; try { v = JSON.parse(text || '[]'); } catch (_e) { v = null; } if (!Array.isArray(v)) throw new Error(says); return v; }

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      // ---------------------------------------------------------------------------- a place by its name
      define({
        name: 'find_place',
        async run(a) {
          const text = String(a.text || '').trim(); if (!text) throw new Error(t('commands.err.place.empty'));
          const search = await D.ensure(['bearbeta'], () => D.require('api/place-search')); const service = search.service();
          if (!service) throw new Error(t('commands.err.place.service'));
          // The words go to a service on the net: an address is what it is for, but no e-mail address, phone or identity number.
          if ((await D.ensure(['share'], () => D.require('data/personal-texts').personalTexts({ text }))).length) throw new Error(t('commands.err.place.personal'));
          const found = await D.require('platform/consent').during(() => search.located(text));
          const round = (/** @type {number} */ x) => Math.round(x * 1e6) / 1e6;
          return {
            places: found.map((/** @type {any} */ p) => {
              const [w, s, e, n] = p.extent.map(round);
              return { name: p.name, detail: p.detail || null, longitude: round((w + e) / 2), latitude: round((s + n) / 2), extent: w === e && s === n ? null : [w, s, e, n], source: p.credit || service.credit };
            }),
            addresses: service.addresses,
          };
        },
      });

      // ---------------------------------------------------------------------------- two copies of a plan
      /** The words a conflict is settled by: its key without the sign that parts a section's document from its bookmark. */
      const said = (/** @type {string} */ key) => key.replace(/\u0000/g, '|');
      /** The merge asked for, made but not written. @param {any} a the command's arguments */
      async function merged(a) {
        const pm = await D.ensure(['bearbeta'], () => D.require('data/plan-merge')); const stages = D.require('data/plan-stages');
        const ours = await dataset(a.dataset); const copy = await dataset(a.copy); const list = await datasets.list();
        for (const d of [ours, copy]) if (d.kind !== 'plan') throw new Error(t('commands.err.plan', { name: d.name }));
        const same = stages.versionsOf(ours, list);
        if (!same.some((/** @type {any} */ v) => v.id === copy.id)) throw new Error(t('commands.err.merge.copy', { name: copy.name, list: same.map((/** @type {any} */ v) => v.name).join(', ') || '–' }));
        const [mine, theirs] = [await pm.stateOfDataset(ours.id), await pm.stateOfDataset(copy.id)];
        const bases = await pm.bases(ours.id, copy.id, list); if (!bases.length) throw new Error(t('planmerge.nobase'));
        const base = a.base ? bases.find((/** @type {any} */ b) => b.id === a.base) : bases[0];
        if (!base) throw new Error(t('commands.err.merge.base', { name: String(a.base), list: bases.map((/** @type {any} */ b) => b.id).join(', ') }));
        let given; try { given = JSON.parse(a.choices || '{}'); } catch (_e) { throw new Error(t('commands.err.json')); }
        if (!given || typeof given !== 'object' || Array.isArray(given)) throw new Error(t('commands.err.json'));
        const open = pm.merge(base.state, mine, theirs).conflicts; const choices = /** @type {Record<string, string>} */ ({});
        for (const c of open) { const side = given[said(c.key)] || a.others; if (side) choices[c.key] = String(side); }
        const wrong = Object.keys(given).filter((k) => !['ours', 'theirs'].includes(given[k]) || !open.some((/** @type {any} */ c) => said(c.key) === k));
        if (wrong.length) throw new Error(t('commands.err.merge.choice', { list: wrong.slice(0, 5).join(', ') }));
        return { pm, ours, copy, mine, theirs, bases, base, result: pm.merge(base.state, mine, theirs, choices) };
      }
      const line = (/** @type {any} */ x) => t('planmerge.op.' + x.op, { text: x.text });
      const conflictOf = (/** @type {any} */ c) => ({ key: said(c.key), what: c.what, label: c.label, part: c.fact || c.group, base: c.base || null, ours: c.gone === 'ours' ? null : c.ours || '', theirs: c.gone === 'theirs' ? null : c.theirs || '', choice: c.choice || null });
      /** What both the command that tries and the one that merges answer. @param {any} m */
      const told = (m) => ({
        base: m.base.id, taken: m.result.taken.slice(0, MOST).map(line), taken_more: Math.max(0, m.result.taken.length - MOST),
        conflicts: m.result.conflicts.slice(0, MOST).map(conflictOf), conflicts_more: Math.max(0, m.result.conflicts.length - MOST), open: m.result.open,
      });
      define({
        name: 'check_plan_merge',
        async run(a) {
          const m = await merged(a);
          return Object.assign({ bases: m.bases.map((/** @type {any} */ b) => ({ id: b.id, kind: b.kind, dataset: b.name, label: b.label || null, saved: b.day || null })) }, told(m));
        },
      });
      define({
        name: 'merge_plans',
        /** What the merge takes and how each conflict is settled, for the one who approves it. */
        async explain(a) {
          const m = await merged(a);
          const steps = m.result.taken.map((/** @type {any} */ x) => ({ title: line(x), args: {} })).concat(m.result.conflicts.map((/** @type {any} */ c) => {
            const { label, part, base, ours, theirs, choice } = conflictOf(c); const title = `${label}: ${part}`;
            return choice ? { title: title + ' · ' + t(choice === 'ours' ? 'cde.merge.choice.ours' : 'planmerge.choice.theirs'), args: { base, ours, theirs } } : { title, error: t('commands.err.merge.open'), args: { base, ours, theirs } };
          }));
          return steps.length ? { steps: steps.map((s, i) => Object.assign({ n: String(i + 1) }, s)) } : null;
        },
        async run(a) {
          const m = await merged(a);
          // Nothing is written before every conflict has its side, nor when the copy has nothing that the plan lacks.
          if (m.result.open || (!m.result.taken.length && !m.result.conflicts.length)) return Object.assign({ done: false, rows: 0 }, told(m));
          const done = await m.pm.apply(m.ours.id, m.mine, m.result, { id: m.copy.id, name: m.copy.name, state: m.theirs });
          return Object.assign({ done: true, rows: done.rows }, told(m));
        },
      });

      // ---------------------------------------------------------------------------- the site, from the map
      /** The area as a ring in WGS 84: its four sides, or its points. @param {any} text */
      function ringOf(text) {
        const says = t('commands.err.site.area'); const v = listOf(text, says); const point = (/** @type {any} */ p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
        if (v.length === 4 && v.every(Number.isFinite)) { const [w, s, e, n] = v; if (w < e && s < n && point([w, s]) && point([e, n])) return [[w, s], [e, s], [e, n], [w, n]]; }
        if (v.length >= 3 && v.every(point)) return v;
        throw new Error(says);
      }
      /** The layers, each a kind and its dataset. @param {any} text */
      async function layersOf(text) {
        const parts = D.require('data/site-parts'); const seen = new Set(); const out = [];
        for (const l of listOf(text, t('commands.err.json'))) {
          if (!l || !parts.KINDS.includes(l.kind) || seen.has(l.kind) || !l.dataset) throw new Error(t('commands.err.site.layer', { list: parts.KINDS.join(', ') }));
          seen.add(l.kind); const cloud = l.heights ? await dataset(String(l.heights)) : null;
          if (cloud && !D.require('data/site-heights').usable(cloud)) throw new Error(t('commands.err.site.cloud', { name: cloud.name }));
          out.push(Object.assign({ kind: l.kind, id: (await dataset(String(l.dataset))).id }, cloud ? { heights: cloud.id } : {}, l.most > 0 ? { most: Math.round(l.most) } : {}));
        }
        return out;
      }
      define({
        name: 'generate_site_steps',
        async run(a) {
          const ring = ringOf(a.area); await D.ensure(['kontrollera', 'model-new', 'ai']);
          const site = D.require('data/site-model'); const steps = D.require('data/site-steps'); const layers = await layersOf(a.layers); const terrain = a.terrain !== false;
          const into = a.dataset ? await modelDataset(a.dataset) : null; const place = into ? await steps.placeOf(into.id) : null;
          if (into && (!place || place.from !== 'map')) throw new Error(t('commands.err.site.place', { name: into.name }));
          if (into && !terrain && !layers.length) throw new Error(t('sitemodel.err.nothing'));
          let plan = site.planOf(ring, a.cell || 1); if (!plan) throw new Error(t('commands.err.site.area'));
          const municipality = await site.municipalityAt(plan.longitude, plan.latitude);
          // Without a cell asked for, the finest that the terrain's most points allow.
          plan = site.planOf(ring, a.cell || (plan.fits <= site.COARSEST ? plan.fits : 1), municipality ? municipality.code : undefined);
          if (plan.over) throw new Error(t('sitemodel.err.many', { n: plan.points, most: plan.most }) + ' ' + (plan.fits > site.COARSEST ? t('sitemodel.err.smaller') : t('sitemodel.err.cell', { cell: plan.fits })));
          const got = await D.require('platform/consent').during(() => steps.build({ plan, into: into ? { id: into.id, place } : null, terrain, layers, height: a.building_height || undefined, width: a.road_width || undefined }));
          const { name, siteOnly, ...fields } = steps.newModel(steps.nameOf(plan, municipality ? municipality.name : ''), municipality ? municipality.name : '');
          return {
            dataset: into ? into.name : null, new_model: into ? null : { kind: 'model', name, values: JSON.stringify(Object.assign(fields, { site_only: siteOnly })) }, area_m2: Math.round(plan.area), cell_m: plan.used, municipality: municipality ? municipality.name : null, crs: into ? null : plan.crs, elevation: got.elevation,
            layers: got.layers.map((/** @type {any} */ l) => ({ kind: l.kind, dataset: l.name, count: l.count, left_out: l.left, truncated: !!l.truncated, estimated: l.estimated === undefined ? null : l.estimated })),
            step_count: got.steps.length, steps: given(got.steps),
          };
        },
      });
      define({
        name: 'compute_georeference',
        async run(a) {
          const georef = await D.ensure(['draw'], () => D.require('data/georef'));
          const pairs = listOf(a.points, t('commands.err.georef.points')); const keys = ['x', 'y', 'east', 'north'];
          if (pairs.some((p) => !p || typeof p !== 'object' || keys.some((k) => !Number.isFinite(p[k])))) throw new Error(t('commands.err.georef.points'));
          const crs = String(a.crs).trim().toUpperCase().replace(/^(\d+)$/, 'EPSG:$1'); const f = georef.fit(pairs.map((p) => ({ x: p.x, y: p.y, e: p.east, n: p.north })));
          if (!f) throw new Error(t('place.fit.none'));
          const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000; const at = { eastings: mm(f.eastings), northings: mm(f.northings), rotation: Math.round(f.rotation * 1e6) / 1e6 };
          const args = georef.siteArgs(crs, at, a.height); if (!args) throw new Error(t('place.err.crs', { crs }));
          return Object.assign({ crs }, at, { latitude: args.latitude, longitude: args.longitude, scale: Math.round(f.scale * 1e6) / 1e6, residuals_m: f.residuals.map(mm), rms_m: mm(f.rms), checked: pairs.length > 2, steps: given([{ tool: 'set_site', args }]) });
        },
      });

      // ---------------------------------------------------------------------------- the provisions, from a volume study
      define({
        name: 'generate_plan_steps',
        async run(a) {
          const d = await modelDataset(a.dataset); const plan = a.plan ? await dataset(a.plan) : null;
          await D.ensure(['kontrollera', 'ai']); const card = D.require('ui/kinds/plan-check-card'); const proposal = D.require('data/plan-proposal'); const tools = D.require('ai/plan-tools');
          if (plan && !card.plansIn([plan]).length) throw new Error(t('commands.err.plan.detailed', { name: plan.name }));
          const result = await card.run(d.id, plan ? plan.id : '', await datasets.list()); const items = proposal.proposalOf(result);
          if (!items.length) throw new Error(t('commands.err.plan.study', { name: d.name }));
          const info = plan ? (await datasets.ensureOpen(plan.id)).meta.plan || {} : { crs: 'EPSG:3006' }; const code = tools.crsOf(info);
          const { boundary, footprint } = proposal.shapesOf(result.building); const wkt = (/** @type {any} */ g) => tools.wktOf(tools.toGrid(g, code));
          const catalog = D.require('data/plan-catalog'); const planEdit = D.require('data/plan-edit'); const none = { lower: null, upper: null, label: null, copy_from: null };
          const steps = /** @type {any[]} */ (plan ? [] : [Object.assign({ tool: 'add_provision', kind: 'planomrade', catalogue_id: null, values: null, geometry_wkt: wkt(boundary) }, none)]);
          for (const it of items) {
            const entry = await catalog.get(it.row.katalogreferens); const [variable] = entry ? planEdit.variablesOf(entry.formulering) : [];
            if (!variable) throw new Error(t('commands.err.plan.catalogue', { text: it.row.formulering }));
            steps.push(Object.assign({ tool: 'add_provision', kind: 'egenskap', catalogue_id: it.row.katalogreferens, values: [{ name: variable.name, value: proposal.swedish(it.value) }], geometry_wkt: wkt(footprint) }, none));
          }
          return {
            dataset: d.name, plan: plan ? plan.name : null, crs: 'EPSG:' + code, ground: result.ground && result.ground.from === 'terrain' ? 'terrain' : 'model',
            provisions: items.map((it) => ({ limits: { nock: 'ridge_height', total: 'total_height', area: 'building_area', pitch: 'roof_pitch' }[it.key], wording: it.row.formulering, value: it.value, measured: it.measured, unit: it.row.enhet })),
            step_count: steps.length, steps: given(steps),
          };
        },
      });
    }
    return { add, stepsOf, isKept };
  });
})();
