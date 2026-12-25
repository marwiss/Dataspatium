// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tool Materialinventering among the model tools in Analysera (ui/analysis/model-panel): a basis for the waste management
 * plan (avfallshanteringsplan) of PBL 10 kap. 8 a §, in the provision's order. Point 1, the building products that can be
 * reused: the elements with a type and their product identities. Point 2, the waste: the sums per waste fraction of
 * avfallsförordningen 3 kap. 19 § and per layer of the building and fraction (for high-quality recycling), and the hazardous
 * substances the model names (for their safe handling); a rebuilding's materials before, demolished, kept, new and after
 * (P-2547, analysis/material-flow), which no provision asks for; and every element and material with its quantity, fraction and rule.
 * Nothing is fetched: the model's file is read in the browser. The logic lives in analysis/inventory; every view can be saved as a
 * dataset through the model panel, and a button opens IDS-kontroll with the app's IDS for the inventory.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/inventory-panel', ['ui/base', 'ui/basic', 'analysis/inventory', 'analysis/climate', 'data/ruleset-choice', 'platform/turns', 'analysis/climate-kept', 'ui/analysis/climate-sources', 'analysis/material-flow', 'ui/analysis/material-flow-card', 'analysis/climate-declaration'], (base, basic, inventory, climate, choice, turns, climateKept, sources, flows, flowCard, declaration) => {
    const { h, t, i18n, replace } = base;
    /** Whether the Swedish provision holds: its points, its IDS and its words are shown only then (B-289). */
    const swedish = () => choice.ruledBy('waste', 'SE');
    /** A view's name, without the provision's number elsewhere. @param {string} v */
    const viewName = (v) => (swedish() ? t('inventory.view.' + v) : t('inventory.view.' + v).replace(/^\d( [a-z])?\. /, ''));
    const VIEWS = ['reuse', 'fractions', 'layers', 'hazards', 'flow', 'elements'];
    /** The app's IDS for the inventory (presets/ids). */
    const IDS = 'presets/ids/SE-Dataspatium_Avfallshantering.ids';

    const n = (v) => i18n.formatNumber(v);
    const basis = () => choice.basis(choice.figures('waste'), 'waste', t);
    /** What the view rests on: the basis, what the view holds, and what is missing or left to the person. */
    function notes(data, built, extra) {
      const out = swedish() ? [t('inventory.note.basis'), extra] : [t('inventory.note.plain')];
      if (!data.hasFile) out.push(t('climate.note.nofile'));
      if (data.containers) out.push(t('climate.note.containers', { n: n(data.containers) }));
      const rows = built.rows;
      const down = data.elements.filter((e) => e.status === 'DEMOLISH' && !e.hasParts).length; if (down) out.push(t('inventory.note.demolish', { n: n(down) }));
      const none = rows.filter((r) => r.volume === null && r.area === null && r.mass === null).length;
      if (none) out.push(t('inventory.note.noquantity', { n: n(none) }));
      const noMass = rows.filter((r) => r.mass === null && typeof r.volume === 'number').length;
      if (noMass) out.push(t('inventory.note.nodensity', { n: n(noMass) }));
      const open = rows.filter((r) => r.fraction === 'ovrigt').length;
      if (open) out.push(t('inventory.note.open', { n: n(open) }));
      const hazards = new Set(rows.filter((r) => r.hazards.length).map((r) => r.id)).size + Array.from(data.hazards.keys()).filter((id) => !rows.some((r) => r.id === id)).length;
      out.push(hazards ? t('inventory.note.hazards', { n: n(hazards) }) : t('inventory.note.nohazards'));
      out.push(basis());
      return out.filter(Boolean).join(' ');
    }

    /**
     * A view's table, for the panel and the command analysis.waste_inventory. @param {any} ds @param {string} view one of VIEWS @param {string} measure the flow's
     * @param {any} data inventory.gather's @param {any} settled climate.settled's @returns {Promise<{out: any, built: any, flow: any}>}
     */
    async function viewOf(ds, view, measure, data, settled) {
      const built = await turns.through(inventory.buildSteps(data, { settled }));
      let out; /** @type {any} */ let flow = null;
      if (view === 'flow') {
        let area = null;
        if (measure === 'perArea') { const [site, model] = await Promise.all([declaration.site(ds.id), declaration.modelArea(ds.id)]); area = declaration.areaOf(site, model); }
        flow = flows.build(built.elements, built.rows, measure, area && area.value);
        out = Object.assign(flows.table(flow), { note: [t('flow.note')].concat(flows.words(flow, { area }), data.hasFile ? [] : [t('climate.note.nofile')]).join(' ') });
      } else if (view === 'reuse') {
        out = inventory.reuseTable(built.elements, built.rows, data.products);
        const withData = out.rows.filter((r) => r[9] || r[10] || r[11] || r[13] || r[14]).length;
        out.note = notes(data, built, t('inventory.note.reuse', { n: n(out.rows.length), data: n(withData) }));
      } else if (view === 'fractions') out = Object.assign(inventory.fractionTable(built.rows), { note: notes(data, built, t('inventory.note.fractions')) });
      else if (view === 'layers') out = Object.assign(inventory.layerTable(built.rows), { note: notes(data, built, t('inventory.note.layers')) });
      else if (view === 'hazards') {
        out = inventory.hazardTable(built.elements, built.rows, data.hazards);
        out.note = [t(swedish() ? 'inventory.note.basis' : 'inventory.note.plain'), out.rows.length && !swedish() ? '' : t(out.rows.length ? 'inventory.note.hazardlist' : 'inventory.note.nohazards'), basis()].filter(Boolean).join(' ');
      } else out = Object.assign(inventory.elementTable(built.rows), { note: notes(data, built, t('inventory.note.elements', { n: n(built.rows.length) })) });
      out.name = `${ds.name}: ${viewName(view)}`; if (view !== 'flow') out.rules = choice.stamp(['waste']);
      return { out, built, flow };
    }

    /**
     * @param {any} ctx shell context
     * @param {{refresh?: () => void, openIds?: (name: string) => void}} [options] refresh draws the fields and the result again;
     *   openIds opens IDS-kontroll with an IDS file of the app
     */
    function create(ctx, options = {}) {
      const { ui, shell } = ctx;
      const s = { view: 'reuse', measure: /** @type {'mass'|'volume'|'perArea'} */ ('mass') };
      /** The model's facts, per dataset and version: {key, promise}. @type {{key: string, promise: Promise<any>}|null} */ let gathered = null;
      const refresh = () => { if (options.refresh) options.refresh(); };
      const keyOf = (ds) => ds.id + ':' + (ds.updatedAt || '');

      /** The model's facts, read once per version. */
      function dataOf(ds) {
        const key = keyOf(ds);
        if (!gathered || gathered.key !== key) {
          const promise = inventory.gather(ds.id);
          gathered = { key, promise };
          promise.catch(() => { if (gathered && gathered.promise === promise) gathered = null; });
        }
        return gathered.promise;
      }

      /** What to show, and the app's IDS for the inventory. */
      async function fields() {
        return [h('div', { class: 'dm-row-wrap' },
          basic.select(t('inventory.view'), VIEWS.map((v) => ({ value: v, label: viewName(v) })), s.view, (v) => { s.view = v; refresh(); }, { 'data-inventory-view': '' }),
          s.view === 'flow' ? basic.select(t('flow.measure'), flows.MEASURES.map((v) => ({ value: v, label: t('flow.measure.' + v) })), s.measure, (v) => { s.measure = /** @type {any} */ (v); refresh(); }, { 'data-flow-measure': '' }) : null,
          options.openIds && swedish() && s.view !== 'flow' ? ui.button({ label: t('inventory.ids'), icon: 'circle-check', size: 'sm', variant: 'ghost', title: t('inventory.ids.hint'), 'data-inventory-ids': '', onClick: () => { if (options.openIds) options.openIds(IDS); } }) : null)];
      }

      /**
       * Draw the chosen view into the result area. @param {any} ds @param {HTMLElement} resultEl
       * @param {{isCurrent: () => boolean, showTable: (out: any) => void}} hooks the model panel's table
       */
      async function run(ds, resultEl, hooks) {
        replace(resultEl, h('dm-progress', { indeterminate: true, label: t('climate.loading') }));
        let data; let settled;
        try { [data, settled] = await Promise.all([dataOf(ds), climate.settled(ds.id)]); } catch (err) {
          if (!hooks.isCurrent()) return;
          const msg = String((err && err.message) || err);
          replace(resultEl, h('p', { class: 'dm-error dm-small', text: msg }));
          shell.log(msg, 'error');
          return;
        }
        if (!hooks.isCurrent()) return;
        const got = await viewOf(ds, s.view, s.measure, data, settled); if (!hooks.isCurrent()) return; const { out, built, flow } = got;
        hooks.showTable(out);
        const head = resultEl.firstElementChild;
        if (head) head.setAttribute('data-inventory-result', s.view);
        const missing = flow ? flowCard.card(ctx, ds, flow) : null; if (missing) resultEl.append(missing);
        // What was settled for every model is told of here too, since it says what an element is counted as.
        const guids = built.elements.map((/** @type {any} */ e) => e.guid).filter(Boolean); const earlier = await climateKept.earlier(ds.id, [], '', guids);
        if (earlier.elements && hooks.isCurrent()) resultEl.prepend(sources.earlierCard(ctx, ds, earlier, { materials: [], db: null, basis: '', guids }, refresh));
      }

      /** The provision, the fractions and the limits, for the inspector. */
      function inspector() {
        if (!swedish()) return [{ id: 'inventory-limits', title: t('inventory.inspector.limits.title'), content: [h('p', { class: 'dm-help dm-small', text: t('inventory.inspector.limits.plain') })] }];
        const explain = (k) => h('p', { class: 'dm-help dm-small', text: t('inventory.inspector.' + k) });
        return [
          { id: 'inventory-law', title: t('inventory.inspector.law.title'), content: [explain('law'), explain('fractions')] },
          { id: 'inventory-limits', title: t('inventory.inspector.limits.title'), content: [explain('limits'), explain('ids')] },
        ];
      }

      return { fields, run, inspector, state: s };
    }
    return { create, viewOf, VIEWS, IDS };
  });
})();
