// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for a dataset's saved versions, a model's quantities and its climate impact (P-2765, B-404). data/commands
 * calls `add` with its own `define` and references; the posts are in data/command-register. Each asks the module that the interface
 * asks, and none starts Python or the net. The elements of two model datasets are compared by the core (compare_versions), what stands
 * beside them, as groups and costs, by compare_model_groups (P-2890); here a dataset of any kind
 * is held against a version saved of itself, and its kind says what is told beside the rows and columns: the elements, groups,
 * schedules and costs of a model (data/model-diff), what the kind counts of the others (data/version-diff). What has no figure is told
 * as lacking, never as nought.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-figures', ['data/datasets', 'data/model'], (datasets, model) => {
    const t = (k, p) => D.t(k, p);
    /** The most lines of a list when nothing is asked for. */
    const MAX = 200;
    const GROUPS = { type: 'typ', storey: 'vaning', material: 'material', type_name: 'typnamn', classification: 'klassificering' };
    const LAYER = 'layer'; const CATEGORY = 'category';

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>,
     *   fileAt: (a: any) => Promise<{opencde: any, connector: any, file: any}>}} own fileAt: a project's file on a signed-in server */
    function add({ define, dataset, modelDataset, fileAt }) {
      const some = (list, most) => ({ list: list.slice(0, most), more: Math.max(0, list.length - most) });
      const element = (e) => ({ guid: e.guid, ifc_class: e.typ || '', name: e.namn || null, storey: e.vaning || null });
      const fieldsOf = (e) => (e.fields || []).map((f) => ({ name: f.name, then: f.there === undefined || f.there === null ? null : String(f.there), now: f.here === undefined || f.here === null ? null : String(f.here) }));
      /** A comparison of data/model-diff or data/group-diff as then and now: here is now. */
      const told = (d, most) => {
        const lists = { added: some(d.onlyHere, most), removed: some(d.onlyThere, most), changed: some(d.changed, most) };
        const n = d.counts ? { added: d.counts.onlyHere, removed: d.counts.onlyThere, changed: d.counts.changed } : { added: d.onlyHere.length, removed: d.onlyThere.length, changed: d.changed.length };
        return { counts: n, added: lists.added.list.map(element), removed: lists.removed.list.map(element), changed: lists.changed.list.map((e) => Object.assign(element(e), { fields: fieldsOf(e) })),
          truncated: n.added > lists.added.list.length || n.removed > lists.removed.list.length || n.changed > lists.changed.list.length };
      };

      // ---------------------------------------------------------------------------- the versions
      const about = (v) => ({ number: v.n, label: v.label || t('datasets.version.n', { n: v.n }), saved_at: v.ts || null });
      /** A saved version by its number, or the latest. */
      const versionOf = (d, saved, n) => {
        if (!saved.length) throw new Error(t('commands.err.version.none', { name: d.name })); const v = n ? saved.find((x) => x.n === n) : saved.reduce((x, y) => (y.n > x.n ? y : x));
        if (!v) throw new Error(t('commands.err.version', { n, list: saved.map((x) => x.n).join(', ') })); return v;
      };
      /** What a version holds, in its kind's units; those from before 2.19 only know their rows. */
      const holding = (v) => Object.assign(about(v), { holds: v.facts ? D.require('data/kinds').summary(v.facts) : t('common.rows', { n: v.rowCount || 0 }), bytes: v.byteSize || 0 });
      const ownHistory = (d) => !!D.require('data/kinds').of(d).ownHistory;
      define({
        name: 'list_versions',
        async run(a) { const d = await dataset(a.dataset); return { dataset: d.name, versions: (await datasets.lookVersions(d.id)).slice().sort((x, y) => y.n - x.n).map(holding) }; },
      });
      define({
        name: 'create_version',
        async run(a) {
          const d = await dataset(a.dataset); if (ownHistory(d)) throw new Error(t('versions.own.history'));
          return { dataset: d.name, version: holding(await datasets.snapshot(d.id, String(a.label || '').trim())) };
        },
      });
      define({
        name: 'restore_version',
        async run(a, ctx = {}) {
          const d = await dataset(a.dataset); const v = versionOf(d, await datasets.lookVersions(d.id, true), a.version);
          // A delivery plan with what the person has approved is theirs to take back (data/delivery-marks).
          if (ctx.ai && (!d.kind || d.kind === 'table') && await D.require('data/delivery-marks').approvals(d.id)) throw new Error(t('commands.err.person'));
          const waiting = d.kind === 'model' && D.has('data/model-drafts') ? await D.require('data/model-drafts').count(d.id).catch(() => 0) : 0;
          // What it was is kept as a version: going back is no step of the recipe, and undo does not take it back.
          const was = ownHistory(d) ? null : await datasets.snapshot(d.id, t('commands.version.before', { label: about(v).label })); const kept = was && about(was);
          await datasets.restoreVersion(d.id, v.n);
          // Nor does an AI bring back approvals that the person has taken away since.
          if (ctx.ai && was && (!d.kind || d.kind === 'table') && await D.require('data/delivery-marks').approvals(d.id)) { await datasets.restoreVersion(d.id, was.n); await datasets.deleteVersion(d.id, was.n); throw new Error(t('commands.err.person')); }
          return { dataset: d.name, version: holding(v), kept, waiting_steps: waiting };
        },
      });
      define({
        name: 'compare_saved_version',
        async run(a, ctx = {}) {
          const d = await dataset(a.dataset); const saved = await datasets.lookVersions(d.id); const most = a.limit || MAX;
          const v = versionOf(d, saved, a.version);
          const c = await datasets.compareVersion(d.id, v.n);
          const out = { dataset: d.name, kind: d.kind || 'table', version: about(v), versions: saved.map(about), rows: { then: c.rowsThen, now: c.rowsNow },
            columns: { added: c.added, removed: c.removed, retyped: c.retyped.map((x) => ({ name: x.name, then: x.from, now: x.to })) } };
          if (!model.isModel(d) || model.isDxf(d)) {
            return Object.assign(out, { parts: (c.own || []).map((x) => ({ what: t(x.label), then: x.then, now: x.now, added: x.added, removed: x.removed, more_added: x.moreAdded, more_removed: x.moreRemoved })) });
          }
          const diff = await D.ensure(['bearbeta'], () => D.require('data/model-diff').diff(d.id, { datasetId: d.id, snapshot: v.n }, { signal: ctx.signal }));
          Object.assign(out, { elements: told(diff, most), new_guids: some(diff.renewed || [], most).list.map((e) => Object.assign(element(e), { was: e.guidThere, sure: !!e.sure, why: e.why })) });
          if (diff.groups) Object.assign(out, { groups: told(diff.groups, most) }, Object.fromEntries(Object.entries(diff.plans || {}).map(([k, x]) => [k, told(x, most)])));
          // What could not be compared is said, so that silence is not taken for sameness.
          const unread = (diff.shapes ? [] : ['shapes']).concat(diff.groups ? [] : ['groups', 'templates', 'schedules', 'costs']);
          return Object.assign(out, { shapes_unsure: diff.shapes ? diff.shapes.unsure : null, not_compared: unread.concat((diff.apart || []).map((x) => x.kind)) });
        },
      });

      // Who an actor is may be a person, and so may what an owner history names: neither leaves the app in an answer.
      const ACTOR = /^Ifc(Actor|Occupant)$/i; const PERSONS = /OwnerHistory|Person|Owning(User|Application)|Actor/;
      define({
        name: 'cde_compare_versions',
        async run(a, ctx = {}) {
          const { opencde, connector, file } = await fileAt(a); const [then, now] = [Number(a.a), Number(a.b)]; const most = a.limit || MAX;
          if (then === now) throw new Error(t('commands.err.cde.same')); if (!file.documentId) throw new Error(t('compare.server.nodiff'));
          // The later version is this side and the earlier the other, as Jämför versioner asks for the version that is open.
          const json = await opencde.whenReady(() => opencde.versionDiff(connector, file.documentId, now, then, { signal: ctx.signal }), { signal: ctx.signal }); if (!json) throw new Error(t('compare.server.nodiff'));
          const held = (await datasets.list()).find((d) => { const c = d.source && d.source.cde; return c && c.connectorId === connector.id && c.documentId === file.documentId && Number(c.versionIndex) === now && model.isModel(d); }) || null;
          const diff = await D.ensure(['bearbeta'], () => D.require('data/model-diff')); const moves = held ? await D.require('data/guid-moves').of(held.id) : {};
          const d = await diff.fromServer(held ? (await datasets.ensureOpen(held.id)).engine : null, json, String(then), {}, moves, ((held && held.model && held.model.units) || {}).LENGTHUNIT);
          let withheld = 0; const plain = (e) => { const out = element(e); if (ACTOR.test(out.ifc_class) && out.name) { out.name = null; withheld += 1; } return out; };
          const fields = (e) => (e.fields || []).filter((f) => { const no = PERSONS.test(f.name) || ACTOR.test(String(e.typ || '')); if (no) withheld += 1; return !no; }).map((f) => Object.assign(fieldsOf({ fields: [f] })[0], { by: f.by || null }));
          const count = (x) => (x ? x.count : 0); const renewed = d.renewed.concat((d.renamed || []).map((e) => Object.assign({}, e, { sure: true, why: 'known' })));
          const lists = { added: some(d.onlyHere, most), removed: some(d.onlyThere, most), changed: some(d.changed, most), again: some(renewed, most) };
          return { file: file.filename, document_id: file.documentId, a: then, b: now, counts: { added: d.counts.onlyHere, removed: d.counts.onlyThere, changed: d.counts.changed },
            added: lists.added.list.map(plain), removed: lists.removed.list.map(plain),
            changed: lists.changed.list.map((e) => Object.assign(plain(e), { host: e.host || null, host_name: e.host && e.hostName !== e.host ? e.hostName : null, fields: fields(e), more_fields: e.moreFields || 0 })),
            new_guids: lists.again.list.map((e) => Object.assign(plain(e), { was: e.guidThere, sure: !!e.sure, why: e.why })), apart: { unplaced: count(d.unplaced), shared: count(d.shared), dangling: count(d.dangling) },
            withheld, truncated: d.truncated || Object.values(lists).some((x) => x.more > 0) };
        },
      });

      define({
        name: 'compare_model_groups',
        async run(a, ctx = {}) {
          const [then, now] = [await building(a.a), await building(a.b)]; if (then.id === now.id) throw new Error(t('commands.err.beside.same')); const most = a.limit || MAX;
          const diff = await D.ensure(['bearbeta'], () => D.require('data/model-diff').diff(now.id, { datasetId: then.id }, { signal: ctx.signal, beside: true }));
          if (!diff.groups || !diff.plans) throw new Error(t('commands.err.beside.unread', { a: then.name, b: now.name }));
          return { a: then.name, b: now.name, new_guids: !!diff.remade, groups: told(diff.groups, most), templates: told(diff.plans.templates, most), schedules: told(diff.plans.schedules, most), costs: told(diff.plans.costs, most),
            not_compared: (diff.apart || []).map((x) => ({ what: x.kind, then: x.there, now: x.here })) };
        },
      });

      // ---------------------------------------------------------------------------- the quantities
      /** What a take-off is asked by, as the tool Mängder keeps it. */
      function settingsOf(a) {
        const groups = Array.from(new Set(a.groups || ['type']));
        if (groups.length > 2) throw new Error(t('commands.err.quantities.groups'));
        return { groups: groups.map((g) => GROUPS[g]), category: a.category || '', source: a.source || 'file' };
      }
      /** Refuses a category that no element of the model has: an empty list would look like a model without them. @param {any} d @param {any} a */
      async function categoryOf(d, a) {
        if (!a.category) return; const has = (await model.rowsOf(d.id, 'select distinct kategori from data where kategori is not null order by kategori')).map((r) => String(r.kategori));
        if (!has.includes(a.category)) throw new Error(t('commands.err.among', { what: a.category, name: d.name, list: has.join(', ') || '–' }));
      }
      /** The model, refused when it is a drawing: its lengths and areas are of layers, not of elements. */
      async function building(ref) {
        const d = await modelDataset(ref);
        if (model.isDxf(d)) throw new Error(t('commands.err.quantities.drawing', { name: d.name }));
        return d;
      }
      define({
        name: 'list_quantities',
        async run(a) {
          const d = await building(a.dataset); const settings = settingsOf(a); await categoryOf(d, a); const most = a.limit || MAX;
          const lists = await D.ensure(['draw'], () => D.require('analysis/quantity-list'));
          const table = (out) => { const rows = some(out.rows, most); return { columns: out.columns.map((c) => ({ name: c.name, type: c.type })), rows: rows.list, more: rows.more }; };
          if (a.against) {
            const refs = await D.ensure(['bearbeta'], () => D.require('data/model-diff').choices(d.id));
            const ref = /^\d+$/.test(a.against) ? refs.find((x) => x.datasetId === d.id && x.snapshot === Number(a.against)) : { datasetId: (await building(a.against)).id };
            if (!ref || (ref.datasetId === d.id && !ref.snapshot)) throw new Error(t('commands.err.version', { n: a.against, list: refs.filter((x) => x.snapshot).map((x) => x.snapshot).join(', ') || '–' }));
            const out = await D.require('analysis/quantity-diff').against(d.id, ref, settings);
            // A saved version has its file's quantities only, so that both sides are then of the files.
            return Object.assign({ dataset: d.name, source: out.fromFile ? 'file' : settings.source }, table(out), { differences: out.counts });
          }
          const out = await lists.compute(d.id, settings); const c = out.coverage;
          return Object.assign({ dataset: d.name, source: settings.source }, table(out), { elements: c.elements, measured: c.calculated, without: c.without, coverage: D.require('analysis/quantity-coverage').lines(c) });
        },
      });
      define({
        name: 'create_quantity_list',
        async run(a) {
          const d = await building(a.dataset); const settings = settingsOf(a); await categoryOf(d, a);
          const lists = await D.ensure(['draw'], () => D.require('analysis/quantity-list'));
          const made = await lists.create(d.id, settings, String(a.name || '').trim() || t('commands.quantities.name', { name: d.name }));
          return { id: made.id, name: made.name, rows: made.rowCount || 0, without: made.source.coverage.without, coverage: D.require('analysis/quantity-coverage').lines(made.source.coverage) };
        },
      });

      // ---------------------------------------------------------------------------- the costs
      define({
        name: 'list_costs',
        async run(a) {
          const d = await building(a.dataset); const file = await model.original(d.id); if (!file || !file.bytes) throw new Error(t('model.err.nofile')); const most = a.limit || MAX;
          const [costs, coverage, standing] = await D.ensure(['ai'], () => [D.require('data/model-costs'), D.require('data/cost-coverage'), D.require('data/element-standing')]);
          const read = await coverage.load(file.bytes); const money = read.money; const named = (/** @type {any} */ s) => s.guid === a.schedule || s.name === a.schedule;
          if (a.schedule && money.schedules.filter(named).length !== 1) throw new Error(t('commands.err.among', { what: a.schedule, name: d.name, list: money.schedules.map((s) => s.name || s.guid || '–').join(', ') || '–' }));
          const shown = money.schedules.filter((s) => !a.schedule || named(s)); const guid = (id) => (money.items.get(id) ? money.items.get(id).guid : null);
          const items = some(shown.flatMap((s) => costs.rowsOf(money, s.id).map((x) => ({ s, k: x.item }))), most);
          const [rows, there] = await Promise.all([model.rowsOf(d.id, "select id, typ, typnamn, namn from data where kategori = 'byggdel'"), datasets.ensureOpen(d.id).then((o) => standing.among(standing.askOf(o.engine), ['EXISTING']))]);
          const got = coverage.of(read, rows.map((r) => (there.has(Number(r.id)) ? Object.assign({ status: 'EXISTING' }, r) : r))); const groups = (list) => coverage.groups(list).slice(0, most).map((g) => ({ ifc_class: g.typ, type_name: g.typnamn || null, elements: g.ids.length }));
          const said = (/** @type {any} */ s) => s.total !== 0 || s.roots.some((id) => (money.items.get(id) || {}).total !== null);
          return { dataset: d.name, currency: money.currency || null,
            schedules: shown.map((s) => ({ guid: s.guid || null, name: s.name || null, type: s.type || null, status: s.status || null, total: said(s) ? s.total : null, items: costs.rowsOf(money, s.id).length, items_without_cost: s.left })),
            items: items.list.map(({ s, k }) => ({ guid: k.guid, schedule: s.guid || null, parent: k.parent === null ? null : guid(k.parent), identification: k.identification || null, name: k.name || null, price: k.rate, quantity: k.quantity, unit: k.unit || k.unmeasured || null, total: k.total, elements: k.elements.length })), more: items.more,
            elements: { counted: got.count, without_item: groups(got.missing), without_price: groups(got.unpriced), existing: got.existing } };
        },
      });

      // ---------------------------------------------------------------------------- the climate
      /** Why a row has no figure, or '' when it has one. */
      const lacks = (r, choices) => (r.gwp && r.gwp.a1a3 !== null ? '' : choices[r.key] === '' ? 'none_chosen' : r.asks === 'grade' ? 'strength_class' : r.asks === 'lambda' ? 'thermal_conductivity' : r.asks ? 'count' : !r.resource ? 'no_resource' : !r.gwp ? 'no_quantity' : 'no_value');
      const climateKit = () => D.ensure(['analysera'], () => ({ climate: D.require('analysis/climate'), figures: D.require('analysis/climate-figures'), source: D.require('analysis/climate-source'), declaration: D.require('analysis/climate-declaration'), choice: D.require('data/ruleset-choice'), standing: D.require('data/element-standing'), turns: D.require('platform/turns'), kept: D.require('analysis/climate-kept'), composite: D.require('analysis/climate-composite') }));
      /** The database a model is counted with, the person's choices, and every row counted, as Klimatpåverkan does. @param {any} kit @param {string} id @param {string} asked conservative or typical */
      async function figuresOf({ figures, source, declaration }, id, asked) {
        // The values are fetched, or taken in from the authority's file, by the person: without them there is no figure to give.
        const now = await figures.of(id, { value: asked, read: true }); if (!now.db) throw new Error(t('commands.err.climate.source', { why: source.sourceText(null, now.basis) }));
        const [area, site] = await Promise.all([declaration.modelArea(id), declaration.site(id, now.basis)]); return Object.assign(now, { area, site });
      }
      /** The source of the values, as every climate command gives it. */
      const sourceOf = ({ source }, { db, basis }) => ({ text: source.sourceText(db, basis), indicator: source.shortText(db), version: db.version === undefined ? null : String(db.version), year: db.year === undefined ? null : Number(db.year), fetched_at: db.fetchedAt || null });
      define({
        name: 'compute_climate',
        async run(a, ctx = {}) {
          const d = await building(a.dataset); const most = a.limit || MAX;
          const kit = await climateKit(); const { climate, declaration, choice, standing } = kit;
          const swedish = choice.ruledBy('climate', 'SE'); const by = a.by || (swedish ? CATEGORY : LAYER);
          if (by === CATEGORY && !swedish) throw new Error(t('commands.err.climate.category'));
          const now = await figuresOf(kit, d.id, a.value || 'conservative'); const { db, choices, area, site, decided, rows, value } = now;
          if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
          const per = declaration.areaOf(site, area).value; const energy = declaration.energyOf(site, db); const inSum = (r) => by === LAYER || climate.DECLARED.includes(r.category);
          const round = (v) => climate.round(v, 1); const keyOf = (r) => (by === LAYER ? (r.layer ? String(r.layer) : '') : r.category);
          /** A sum over the rows that have a figure; null when none has. */
          const sum = (list, k) => { const has = list.filter((r) => r.gwp && r.gwp[k] !== null); return has.length ? round(has.reduce((n, r) => n + r.gwp[k], 0)) : null; };
          const of = (list) => { const counted = list.filter((r) => !lacks(r, choices || {})); return { total_kg: sum(counted, 'total'), a1_a3_kg: sum(counted, 'a1a3'), a4_kg: sum(counted, 'a4'), a5_kg: sum(counted, 'a5'), rows: list.length, counted: counted.length }; };
          const names = new Map(climate.summarize(rows, by).map((g) => [g.group, g.label]));
          const groups = Array.from(names.keys()).filter((g) => g !== 'total').map((g) => { const mine = rows.filter((r) => keyOf(r) === g); return Object.assign({ group: g || 'unknown', label: String(names.get(g)), in_total: by === LAYER || climate.DECLARED.includes(g), elements: new Set(mine.map((r) => r.id)).size }, of(mine)); }).filter((g) => g.rows);
          const declared = rows.filter(inSum); const total = of(declared);
          // The building site's energy is a part of the Swedish declaration's sum, when the person has entered any.
          const siteEnergy = by === CATEGORY && energy.rows.length ? { total_kg: energy.counted ? round(energy.total) : null, rows: energy.rows.length, counted: energy.counted } : null;
          const all = total.total_kg === null && !(siteEnergy && siteEnergy.counted) ? null : round((total.total_kg || 0) + ((siteEnergy && siteEnergy.total_kg) || 0));
          const missing = new Map();
          for (const r of declared) { const why = lacks(r, choices || {}); if (!why) continue; const k = r.key + '|' + why; const m = missing.get(k) || { material: r.label, reason: why, ids: new Set() }; m.ids.add(r.id); missing.set(k, m); }
          const lacking = some(Array.from(missing.values()).map((m) => ({ material: m.material, reason: m.reason, elements: m.ids.size })).sort((x, y) => y.elements - x.elements), most);
          const counted = declared.filter((r) => !lacks(r, choices || {}));
          return {
            dataset: d.name, by, source: sourceOf(kit, now), value,
            total_kg: all, complete: !missing.size && !!declared.length && decided.elements.every((e) => e.category !== 'oklar' || by === LAYER) && !(siteEnergy && siteEnergy.counted < siteEnergy.rows),
            area_m2: per === null ? null : round(per), per_m2_kg: all === null || !per ? null : climate.round(all / per, 2), groups, site_energy: siteEnergy,
            rows: total.rows, counted: total.counted, lacking: lacking.list, lacking_more: lacking.more,
            without_a4: counted.filter((r) => r.gwp.a4 === null).length, without_a5: counted.filter((r) => r.gwp.a5 === null).length, proposed: counted.filter((r) => !r.chosen && !r.specific).length,
            is_external: decided.outside, undecided: decided.elements.filter((e) => e.category === 'oklar').length, uncertain: decided.elements.filter((e) => e.uncertain).length, left_out: standing.text(standing.summary(decided.left, decided.elements)) || null,
          };
        },
      });

      define({
        name: 'compute_climate_life_cycle',
        async run(a, ctx = {}) {
          const d = await building(a.dataset); const kit = await climateKit(); const { climate, figures, standing } = kit; const life = D.require('analysis/climate-life'); const limits = D.require('analysis/climate-limits');
          const now = await figuresOf(kit, d.id, a.value || 'conservative'); if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
          // What a household uses may be personal data: the energy of the tool Energi counts here only when it is of typical use, as in the logbook.
          const { built, input, elements, choice, outside, withheld } = await figures.wholeLife(d.id, now, { household: false }); const held = limits.current(); const judged = held ? limits.judge(Object.assign({ elements }, input), held.values, choice.limit) : null;
          const kg = (v) => climate.round(v, 1); const per = (v) => climate.round(v, 2);
          return {
            dataset: d.name, source: sourceOf(kit, now), value: now.value, years: life.YEARS, replacements: built.count, area_m2: built.area === null || built.area === undefined ? null : kg(built.area),
            total_kg: kg(built.total.value), per_m2_kg: per(built.total.perArea), complete: built.total.whole && !built.undecided,
            modules: built.modules.map((m) => ({ module: m.id, name: life.nameOf(m.id), group: m.group, in_total: m.group[0] !== 'D', kg: kg(m.value), per_m2_kg: per(m.perArea), state: m.status, counted: m.rows, of: m.of, rests_on: Object.entries(m.kinds).map(([kind, n]) => ({ kind, n })) })),
            groups: built.groups.map((g) => ({ group: g.group, kg: kg(g.value), per_m2_kg: per(g.perArea), complete: g.whole })),
            limits: judged && held ? judged.lines.map((x) => ({ rules: held.set.name, from: held.from || null, use: x.kind ? limits.kindName(held.set, x.kind) : null, modules: x.modules, value: x.value, limit: x.limit, per_year: x.yearly, state: x.state, text: limits.verdict(x) })) : [],
            open: life.open(built).map((x) => x.text), energy_withheld: withheld, is_external: outside, left_out: standing.text(standing.summary(now.decided.left, now.decided.elements)) || null,
          };
        },
      });

      /** The model's materials with what each is counted with, one of them by its key or its label. @param {any} kit @param {string} id */
      async function materials(kit, id) {
        const now = await figuresOf(kit, id, 'conservative'); const list = kit.climate.materialsOf(now.decided.posts); const picked = kit.climate.resolve(list, now.db, now.choices);
        const why = new Map(); for (const r of now.rows) { const w = lacks(r, now.choices); if (w && !why.has(r.key)) why.set(r.key, w); }
        return Object.assign(now, { list, picked, why, own: new Set(now.rows.filter((r) => r.specific).map((r) => r.key)) });
      }
      const resourceOf = (r) => ({ id: String(r.id), name: String(r.name), category: r.category || null, unit: String(r.unit) });
      define({
        name: 'list_climate_materials',
        async run(a) {
          const d = await building(a.dataset); const kit = await climateKit(); const now = await materials(kit, d.id); const most = a.limit || MAX; const { climate, source } = kit;
          const words = String(a.text || '').toLocaleLowerCase('sv').split(/\s+/).filter(Boolean); const resources = now.db.resources;
          const shown = some(now.list.filter((m) => !a.lacking || now.why.has(m.key)).sort((x, y) => y.elements - x.elements), most);
          const hits = some(words.length ? resources.filter((r) => words.every((w) => `${r.name} ${r.nameEn || ''} ${r.synonyms || ''} ${r.category || ''}`.toLocaleLowerCase('sv').includes(w))) : [], most);
          return {
            dataset: d.name, source: { text: source.sourceText(now.db, now.basis), version: now.db.version === undefined ? null : String(now.db.version) },
            materials: shown.list.map((m) => {
              const pick = now.picked.get(m.key) || { resource: null, chosen: false };
              return { key: m.key, material: m.label, category: m.category || null, elements: m.elements, quantities: m.kinds, resource: pick.resource ? resourceOf(pick.resource) : null, chosen: !!pick.chosen, own_declaration: now.own.has(m.key), lacks: now.why.get(m.key) || null,
                proposals: climate.suggest(m.name, resources, m.kinds, 5, m.category, m.uses).map(resourceOf) };
            }),
            more: shown.more, resources: hits.list.map(resourceOf), resources_more: hits.more,
          };
        },
      });
      /** The resources asked for, each checked against the material's quantities. @param {any} a the command's arguments */
      async function asked(a) {
        const d = await building(a.dataset); const kit = await climateKit(); const now = await materials(kit, d.id);
        let given; try { given = JSON.parse(a.resources || '{}'); } catch (_e) { given = null; }
        if (!given || typeof given !== 'object' || Array.isArray(given) || !Object.keys(given).length) throw new Error(t('commands.err.climate.resources'));
        const changes = Object.entries(given).map(([ref, id]) => {
          const named = now.list.filter((m) => m.key === ref); const m = named.length ? named[0] : now.list.filter((x) => x.label === ref).length === 1 ? now.list.find((x) => x.label === ref) : null;
          if (!m) throw new Error(t('commands.err.climate.material', { name: ref }));
          const r = id === null || id === '' ? null : now.db.resources.find((x) => String(x.id) === String(id));
          if (r === undefined) throw new Error(t('commands.err.climate.resource', { id: String(id) }));
          if (r && !kit.climate.compatible(r, m.kinds)) throw new Error(t('commands.err.climate.unit', { name: r.name, material: m.label, unit: r.unit, has: m.kinds.join(', ') || '–' }));
          const was = now.picked.get(m.key); const from = was && was.resource ? was.resource.name : null;
          return { m, id: id === null ? null : r ? String(r.id) : '', from, to: r ? r.name : null, said: r ? r.name : t(id === null ? 'climate.choice.proposal' : 'climate.resource.none') };
        });
        return { d, kit, now, changes };
      }
      define({
        name: 'change_climate_data',
        /** Each material with the resource it gets and the one it had, for the one who approves it. */
        async explain(a) { const { changes } = await asked(a); return { steps: changes.map((c, i) => ({ n: String(i + 1), title: t('commands.climate.material', { material: c.m.label, to: c.said, from: c.from || t('climate.resource.none') }), args: {} })) }; },
        async run(a) {
          const { d, kit, now, changes } = await asked(a);
          // A count given for the resource before (so many storeys, kW or kWh) goes with it, as in the panel.
          const picks = Object.fromEntries(changes.flatMap((c) => [[c.m.key, c.id], [kit.composite.timesKeyOf(c.m.key), null]]));
          await kit.figures.choose(d.id, { basis: now.basis, db: now.db, choices: now.choices, posts: now.decided.posts }, picks);
          const after = await materials(kit, d.id);
          return { dataset: d.name, changed: changes.map((c) => { const p = after.picked.get(c.m.key); return { key: c.m.key, material: c.m.label, from: c.from, to: p && p.resource ? p.resource.name : null, lacks: after.why.get(c.m.key) || null }; }), lacking: after.why.size };
        },
      });
      /** What the life cycle is told, each part read out of its JSON and tried as the views try it, in the order it was given. @param {any} a the command's arguments */
      async function lifeAsked(a) {
        const d = await building(a.dataset); const kit = await climateKit(); const now = await materials(kit, d.id); const life = D.require('analysis/climate-life'); const service = D.require('analysis/service-life'); const { declaration } = kit; const { basis } = now;
        const has = (x) => !!x && typeof x === 'object' && !Array.isArray(x); const wrong = (name, key, p) => { throw new Error(`${name}: ${t(key, p)}`); };
        const parts = ['declarations', 'materials', 'lives', 'building'].map((k) => { let v = {}; if (a[k]) try { v = JSON.parse(a[k]); } catch (_e) { v = null; } if (!has(v)) throw new Error(t('commands.err.climate.life.empty')); return Object.entries(v); }); const [declared, entered, lived, whole] = parts;
        if (!parts.some((x) => x.length)) throw new Error(t('commands.err.climate.life.empty'));
        const materialOf = (ref) => { const list = now.list.filter((m) => m.key === ref); const by = list.length ? list : now.list.filter((m) => m.label === ref); if (by.length !== 1) throw new Error(t('commands.err.climate.material', { name: ref })); return by[0]; };
        const num = (v, digits = 6) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: digits }); const none = t('commands.climate.life.none'); const text = (v) => String(v === null || v === undefined ? '' : v).trim(); const words = (...list) => list.filter(Boolean).join(', ');
        const unitOf = (name, v) => { const u = v === undefined || v === null ? 'kg' : String(v); if (!life.UNITS.includes(u)) wrong(name, 'commands.err.climate.life.unit', { list: life.UNITS.join(', ') }); return u; };
        const indicatorOf = (name, v) => (declaration.INDICATORS.includes(v) ? v : wrong(name, 'commands.err.climate.life.indicator', { list: declaration.INDICATORS.join(', ') })); const years = (n) => t('commands.climate.life.years', { n: num(n) });
        const saidOf = { epd: (e) => (e ? words(e.number, e.perUnit === null || e.perUnit === undefined ? '' : `${life.nameOf('a1a3')} ${num(e.perUnit)} kg CO₂e/${e.unitId}`, e.indicator) : none),
          life: (e) => (e ? words(e.source, ...Object.entries(e.values).map(([k, v]) => `${life.nameOf(k)} ${num(v)} kg CO₂e/${e.unitId}`), e.indicator, e.life ? years(e.life) : '') : none),
          lives: (e) => (e ? words(years(e.life), e.source) : none), building: (rows) => (rows && rows.length ? rows.map((o) => words(`${o.amount === null ? '–' : num(o.amount)} kg CO₂e${o.per === 'm2' ? '/m²' : ''}`, o.source)).join('; ') : none) };
        const changes = /** @type {any[]} */ ([]); const put = (part, key, name, from, to) => { if (changes.some((c) => c.part === part && c.key === key)) throw new Error(t('commands.err.climate.life.twice', { name })); changes.push({ part, key, name, to, from: saidOf[part](from), said: saidOf[part](to) }); };
        const [epds, entries, service_, choice] = await Promise.all([declaration.epds(d.id), life.entries(d.id), service.choice(d.id), life.choice(d.id, basis)]);
        for (const [ref, v] of declared) {
          const m = materialOf(ref); if (v === null) { put('epd', m.key, m.label, epds[m.key], null); continue; }
          if (!has(v) || !text(v.number)) wrong(m.label, 'climate.epd.err.number'); if (!Number.isFinite(v.value)) wrong(m.label, 'climate.epd.err.value');
          // That a declaration has been reviewed is the person's own word, which they give in Klimatpåverkan.
          put('epd', m.key, m.label, epds[m.key], { number: text(v.number), perUnit: v.value, unitId: unitOf(m.label, v.unit), indicator: indicatorOf(m.label, v.indicator), reviewed: false, waste: v.for_waste === true });
        }
        for (const [ref, v] of entered) {
          const m = materialOf(ref); if (v === null) { put('life', m.key, m.label, entries[m.key], null); continue; }
          if (!has(v)) wrong(m.label, 'climate.life.err.none'); const values = has(v.values) ? v.values : {}; const lives = v.service_life !== null && v.service_life !== undefined;
          for (const [k, x] of Object.entries(values)) { if (!life.FIELDS.includes(k)) wrong(m.label, 'commands.err.climate.life.module', { name: k, list: life.FIELDS.join(', ') }); if (!Number.isFinite(x)) wrong(m.label, 'climate.life.err.number'); }
          const any = Object.keys(values).length > 0; if (!any && !lives) wrong(m.label, 'climate.life.err.none'); if (lives && !service.lifeOf(v.service_life)) wrong(m.label, 'climate.life.err.life'); if (!text(v.source)) wrong(m.label, 'climate.life.err.source');
          put('life', m.key, m.label, entries[m.key], life.cleanEntry({ kind: v.kind, source: v.source, unitId: unitOf(m.label, v.unit), indicator: any ? indicatorOf(m.label, v.indicator) : '', noBio: v.no_biogenic === true, life: v.service_life, values }));
        }
        if (lived.length) {
          const groups = await service.read(d.id); const nameOf = (g) => g.typnamn || g.typ;
          for (const [ref, v] of lived) {
            const list = groups.filter((g) => g.key === ref); const by = list.length ? list : groups.filter((g) => nameOf(g) === ref); if (by.length !== 1) throw new Error(t('commands.err.climate.life.group', { name: ref, list: groups.slice(0, 20).map(nameOf).join(', ') }));
            const [g] = by; const was = service_.lives[g.key] ? { life: service_.lives[g.key], source: service.sourceOf(g, service_) } : null; if (v === null) { put('lives', g.key, nameOf(g), was, null); continue; }
            if (!has(v) || !service.lifeOf(v.years)) wrong(nameOf(g), 'climate.life.err.life'); if (!text(v.source)) wrong(nameOf(g), 'climate.life.err.source'); put('lives', g.key, nameOf(g), was, { life: v.years, source: text(v.source) });
          }
        }
        for (const [module, v] of whole) {
          if (!life.OWN.includes(module)) throw new Error(t('commands.err.climate.life.module', { name: module, list: life.OWN.join(', ') })); const name = life.nameOf(module); const was = choice.own.filter((o) => o.module === module); if (v === null) { put('building', module, name, was, null); continue; }
          if (!has(v) || !Number.isFinite(v.kg)) wrong(name, 'climate.life.err.number'); if (!text(v.source)) wrong(name, 'climate.life.err.source');
          put('building', module, name, was, [{ module, amount: v.kg, per: v.per_m2 === true ? 'm2' : 'all', kind: v.kind === 'default' ? 'default' : 'own', source: text(v.source) }]);
        }
        return { d, kit, now, changes };
      }
      const lineOf = (c) => t('commands.climate.life.line', { part: t('commands.climate.life.' + c.part), name: c.name, to: c.said, from: c.from });
      define({
        name: 'change_climate_life_cycle',
        /** Each value with its source, and what was there before, for the one who approves it. */
        async explain(a) { const { changes } = await lifeAsked(a); return { steps: changes.map((c, i) => ({ n: String(i + 1), title: lineOf(c), args: {} })) }; },
        async run(a) {
          const { d, kit, now, changes } = await lifeAsked(a); const by = /** @type {Record<string, Record<string, any>>} */ ({}); for (const c of changes) (by[c.part] = by[c.part] || {})[c.key] = c.to;
          await kit.figures.keep(d.id, by, t('commands.climate.life.step', { list: changes.map(lineOf).join('; ') }).slice(0, 2000), now.basis);
          const figures = await figuresOf(kit, d.id, 'conservative'); const after = await kit.figures.wholeLife(d.id, figures, { household: false });
          /** Why a declaration that was given does not count, or null: under the rules it may have to be reviewed, or measure something else. */ const noteOf = (c) => { const r = c.part === 'epd' && c.to ? figures.rows.find((x) => x.key === c.key && x.epdReason) : null; return r ? t('climate.epd.why.' + r.epdReason) : null; };
          return { dataset: d.name, changed: changes.map((c) => ({ part: { epd: 'declarations', life: 'materials' }[c.part] || c.part, name: c.name, from: c.from, to: c.said, note: noteOf(c) })), open: D.require('analysis/climate-life').open(after.built).map((x) => x.text) };
        },
      });
    }
    return { add, GROUPS };
  });
})();
