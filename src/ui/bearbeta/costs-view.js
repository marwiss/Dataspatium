// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kostnader (P-81): the model's cost schedules in a strip under the 3D view: each IfcCostItem in its order and nesting with its
 * quantity, unit, unit price and sum (data/model-costs), and the schedule's sum. A row chosen marks its elements in the view, shows
 * the item in the inspector's card, and lets its unit price be changed. A quantity that differs from what the elements it covers now
 * add up to (their quantities of the same name in the model's table) has a mark that takes the model's value; *Uppdatera mängderna*
 * takes them all. *Läs in kalkyl* holds a spreadsheet against the schedule (P-955, ui/bearbeta/cost-file-form), and *Saknar kostnad* lists
 * the elements no item covers (P-957, ui/bearbeta/cost-coverage-form). *Ny post* makes a cost item, and the schedule a model lacks, and *Ge markerade* lets the item chosen cover the
 * elements marked, with their quantity of a name when one is given (create_cost_schedule, create_cost_item, assign_cost). Every change is a step in Ändringar; *Som tabell* makes a dataset of the schedule, to export or pivot.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/costs-view', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-costs', 'data/datasets', 'ui/bearbeta/op-form', 'ai/model-ops', 'ui/bearbeta/cost-item-form', 'ui/bearbeta/cost-curve', 'data/counted-once'], (base, basic, overlays, costs, datasets, opForm, catalogue, itemForm, costCurve, once) => {
    const { h, t, i18n, replace } = base;
    /** The most rows drawn at once, and the most items a schedule may have to open unfolded. */
    const MOST = 1000; const FOLD_FROM = 200;
    const round = (n, digits) => Math.round(n * Math.pow(10, digits)) / Math.pow(10, digits);
    /** The step that gives an item another unit price: its one value of an amount, times its unit basis. @param {any} item @param {number} rate @returns {{tool: string, args: any}|null} */
    function rateStep(item, rate) {
      const own = item.values.filter((v) => v.amount !== null);
      if (own.length !== 1 || item.values.length !== 1 || !Number.isFinite(rate)) return null;
      return { tool: 'set_entity_attributes', args: { id: own[0].id, attributes: { AppliedValue: { type: 'IfcMonetaryMeasure', value: Number((rate * (own[0].basis ? own[0].basis.value : 1)).toPrecision(12)) } } } };
    }

    /**
     * @param {{name: () => string, folder?: () => string, leadTo?: (made: any) => {label: string, onClick: () => void}, choose: (item: any, ids: number[]) => void, ops?: () => any[], coming?: () => any[], picked?: () => number[], addAll?: (steps: any[]) => Promise<{added: number, refused: any}>, elements?: () => Promise<any[]>, mark?: (ids: number[]) => void, add: (tool: string, args: any) => Promise<any>, onClose: () => void,
     *   quantities: (ids: number[]) => Promise<Array<{id: number, namn: string, varde: number}>>, wholes?: (ids: number[]) => Promise<Map<number, number[]>>, locked?: (item: any) => string|null}} options
     *   addAll: many steps at once, whole or not at all; elements: the model's building elements; mark: elements marked in the view
     *   quantities: the elements' quantities in SI, one per element and name; locked: why an item cannot be changed now;
     *   ops: the change set's steps; coming: those not yet in the file shown, so that no step is added twice
     */
    function create(options) {
      const s = { gone: false, loading: false, error: '', key: /** @type {any} */ (null), model: /** @type {any} */ (null), schedule: 0, item: /** @type {number|null} */ (null), folded: /** @type {Set<number>} */ (new Set()), rate: '',
        now: /** @type {Map<number, any>} */ (new Map()) };
      const el = h('section', { class: 'dm-model-strip', 'aria-label': t('costs5d.title'), 'data-costs5d': '' });
      const headEl = h('div', { class: 'dm-model-strip-head' });
      const bodyEl = h('div', { class: 'dm-model-strip-body', tabindex: '-1' });
      const formEl = h('div', { class: 'dm-model-strip-form', hidden: true });
      el.append(headEl, formEl, bodyEl);
      /** The file shown, for what reads more of it. */
      let file = /** @type {() => Promise<Uint8Array|null>} */ (async () => null);
      /** The form open under the head: {name, view}. */
      let form = /** @type {any} */ (null);
      let turn = 0;
      /** Whether the change set already gives what a step would: the last step on the same record and attribute has the same value. */
      const waits = (step) => {
        const [[name, value]] = Object.entries(step.args.attributes);
        const last = (options.coming || options.ops || (() => []))().filter((op) => op && op.tool === step.tool && Number(op.id) === step.args.id && op.attributes && name in op.attributes).pop();
        return !!last && JSON.stringify(last.attributes[name]) === JSON.stringify(value);
      };
      /** The items whose quantity from the model waits in the change set, as drawn; the strip is drawn again when they change. */
      let drawn = '';
      const waiting = () => Array.from(s.now).filter(([, n]) => n.step && waits(n.step)).map(([id]) => id).join(',');
      function sync() { if (!s.gone && form && form.view.count) form.view.count(); if (!s.gone && s.model && waiting() !== drawn) render(); }
      const number = (v, digits = 2) => (v === null || v === undefined ? '' : i18n.formatNumber(round(v, digits)));

      /** The file shown: read once per version. @param {any} key @param {() => Promise<Uint8Array|null>} bytes */
      async function show(key, bytes) {
        if (s.key === key && !s.error) return;
        const first = s.model === null; const my = ++turn;
        s.key = key; file = bytes; s.loading = true; s.error = ''; render();
        try {
          const file = await bytes();
          if (!file) throw new Error(t('model.structure.nofile'));
          const model = await costs.load(file);
          const ids = [...new Set([...model.items.values()].flatMap((k) => (k.quantities.length === 1 ? k.elements : [])))];
          const rows = ids.length ? await options.quantities(ids).catch(() => []) : [];
          // An item that covers a whole and the parts it is counted in has their quantity once (P-2650).
          const covers = ids.length > 1 && options.wholes ? await options.wholes(ids).catch(() => new Map()) : new Map();
          if (my !== turn || s.gone) return;
          s.model = model;
          const by = new Map();
          for (const r of rows) { const x = by.get(Number(r.id)) || {}; x[r.namn] = Number(r.varde); by.set(Number(r.id), x); }
          s.now = new Map();
          for (const k of model.items.values()) {
            const sums = {};
            // A sum only where every element has the quantity: a part of them says nothing.
            for (const name of k.quantities.map((x) => x.name)) { const left = once.leftOut(k.elements.filter((id) => typeof (by.get(id) || {})[name] === 'number'), covers); const list = k.elements.filter((id) => !left.has(id)).map((id) => (by.get(id) || {})[name]); if (list.length && list.every((v) => typeof v === 'number')) sums[name] = list.reduce((n, v) => n + v, 0); }
            const got = costs.follow(k, sums);
            if (got) s.now.set(k.id, got);
          }
          // A quantity that is an element's own follows the element, and is never written for the item (G476).
          const held = await costs.heldIn(file, [...s.now.values()].filter((x) => x.step).map((x) => x.quantity.id));
          if (my !== turn || s.gone) return;
          for (const x of s.now.values()) if (held.has(x.quantity.id)) { x.step = null; x.held = true; }
          if (!model.schedules.some((x) => x.id === s.schedule)) s.schedule = model.schedules.length ? model.schedules[0].id : 0;
          if (s.item !== null && !model.items.has(s.item)) s.item = null;
          if (first) for (const x of model.schedules) { const all = costs.rowsOf(model, x.id); if (all.length > FOLD_FROM) for (const r of all) if (r.item.children.length) s.folded.add(r.item.id); }
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); s.model = null; }
        s.loading = false; fields(); render();
        if (form && form.name === 'edit') openForm('edit', true);
        if (form && form.view.refresh) void form.view.refresh();
      }
      const itemOf = () => (s.item !== null && s.model ? s.model.items.get(s.item) || null : null);
      const fields = () => { const k = itemOf(); s.rate = k && k.rate !== null ? String(round(k.rate, 6)) : ''; };
      function choose(id) { s.schedule = Number(id); s.item = null; fields(); render(); }
      /** The items of the schedule shown whose quantity the model has another value for. */
      const differing = () => (s.model ? costs.rowsOf(s.model, s.schedule).map((x) => x.item).filter((k) => { const n = s.now.get(k.id); return n && n.step && !waits(n.step) && !(options.locked && options.locked(k)); }) : []);
      function pick(id) {
        s.item = id; fields(); head(); if (form && !['curve', 'file', 'uncosted'].includes(form.name)) openForm(form.name, true);
        for (const row of bodyEl.querySelectorAll('[data-costs5d-item]')) row.setAttribute('aria-current', String(row.getAttribute('data-costs5d-item') === String(id)));
        const k = s.model.items.get(id);
        options.choose(k, k.elements.slice());
      }
      const no = (text) => { overlays.toast.show(text, { kind: 'error' }); return false; };
      const words = opForm.said;
      /** The quantities of items taken from the model, a step each. @param {any[]} items */
      async function update(items) {
        let n = 0;
        for (const k of items) {
          const step = (s.now.get(k.id) || {}).step;
          if (!step || waits(step)) continue;
          const out = (await options.add(step.tool, step.args)) || {};
          if (out.error) return no(words(out.error));
          n++;
        }
        if (n) overlays.toast.show(t('costs5d.updated', { n: i18n.formatNumber(n) }), { kind: 'ok' });
        return n > 0;
      }
      async function setRate() {
        const k = itemOf();
        const value = Number(String(s.rate).replace(/\s/g, '').replace(',', '.'));
        if (!k || !String(s.rate).trim() || !Number.isFinite(value)) return no(t('costs5d.err.rate'));
        const step = rateStep(k, value);
        if (!step) return no(t('costs5d.err.values'));
        if (k.rate !== null && Math.abs(k.rate - value) < 1e-9) return no(t('costs5d.err.same'));
        if (waits(step)) return no(t('costs5d.err.waits'));
        const out = (await options.add(step.tool, step.args)) || {};
        if (out.error) return no(words(out.error));
        overlays.toast.show(t('costs5d.changed', { name: k.name || '#' + k.id }), { kind: 'ok' });
        return true;
      }
      const old = () => /^IFC2X/.test(String((s.model && s.model.schema) || ''));
      const pending = (tool) => (options.ops ? options.ops() : []).filter((op) => op && op.tool === tool && op.ref);
      /** Whether amounts need a currency first: the model has none and no step that waits gives one. */
      const moneyless = () => !(s.model && s.model.currency) && !(options.ops ? options.ops() : []).some((op) => op && ['set_units', 'create_cost_schedule'].includes(op.tool) && op.currency);
      const keyOf = (x) => [x.identification || '', x.name || ''].join('\n');
      const unitText = (u) => (u === 'pcs' ? t('ai.change.cost.pcs') : u.replace(/2$/, '²').replace(/3$/, '³'));
      /** The quantity of the elements that an item counted in a unit most often takes. */
      const USUAL = { 'm²': 'NetSideArea', 'm³': 'NetVolume', m: 'Length', kg: 'GrossWeight' };
      /** The net area by the class where it is not a wall's: a slab has NetArea, a door Area (IFC's Qto_…BaseQuantities). */
      const AREA = /** @type {Array<[RegExp, string]>} */ ([[/^ifc(slab|roof|plate|covering|rampflight)/i, 'NetArea'], [/^ifc(door|window)/i, 'Area'], [/^ifcspace$/i, 'NetFloorArea']]);
      /** The elements marked, without the cost items and schedules themselves (G337). */
      const marked = () => (options.picked ? options.picked() : []).filter((id) => !s.model.items.has(Number(id)) && !s.model.schedules.some((x) => x.id === Number(id)));
      /** Mängd as the marked elements' class names it, when all have the same name and the field stands as it was given (G339). @param {any} view */
      async function areaOf(view) {
        if (!options.elements || view.state.values.quantity !== USUAL['m²']) return;
        const name = await areaName(marked());
        if (view.state.gone || name === USUAL['m²'] || view.state.values.quantity !== USUAL['m²']) return;
        view.state.values.quantity = name; view.render();
      }
      /** What Resurser and Mål och krav take (ui/bearbeta/resource-forms). */
      const aims = () => ({ bytes: () => file(), ops: () => (options.ops ? options.ops() : []), add: options.add, picked: () => (options.picked ? options.picked() : []) });
      /** The elements among these that have no quantity of the name, neither in the file nor from a step that measures them. @param {number[]} ids @param {string} name */
      async function without(ids, name) {
        const has = new Set((await options.quantities(ids)).filter((r) => r.namn === name).map((r) => Number(r.id)));
        for (const op of options.ops ? options.ops() : []) if (op && op.tool === 'compute_quantities') for (const id of op.ids || ids) has.add(Number(id));
        return ids.filter((id) => !has.has(Number(id)));
      }
      /** What a square metre of these elements is by their class: the one name for them all, else a wall's. @param {any[]} list */
      async function areaName(list) {
        const ids = new Set(list.map(Number)); const names = new Set(!ids.size || !options.elements ? [] : (await options.elements()).filter((x) => ids.has(Number(x.id))).map((x) => (AREA.find(([cls]) => cls.test(String(x.typ))) || [null, USUAL['m²']])[1]));
        return names.size === 1 ? [...names][0] : USUAL['m²'];
      }
      /** Elements given to an item with their quantity; one without it gets its base quantities measured on its shape first, a step of its own, else the core refuses the item. @param {number|string} item @param {number[]} ids @param {string|null} quantity @returns {Promise<{error?: any, said: string}>} */
      async function cover(item, ids, quantity) {
        const args = { item, ids, quantity_name: quantity, remove: null }; const bare = quantity ? await without(ids, quantity) : [];
        const steps = []; for (let i = 0; i < bare.length; i += catalogue.LIMITS.max_ids) steps.push({ tool: 'compute_quantities', args: { ids: bare.slice(i, i + catalogue.LIMITS.max_ids) } });
        if (steps.length && options.addAll) { const all = await options.addAll(steps.concat([{ tool: 'assign_cost', args }])); if (all && all.refused) return { error: all.refused.error, said: '' }; } else {
          const out = (await options.add('assign_cost', args)) || {}; if (out.error) return { error: out.error, said: '' };
        }
        return { said: steps.length ? t('costs5d.assign.counted', { name: quantity, n: i18n.formatNumber(bare.length) }) : '' };
      }
      const FORMS = {
        resources: () => D.require('ui/bearbeta/resource-forms').resource(Object.assign({ task: () => null }, aims())),
        objectives: () => D.require('ui/bearbeta/resource-forms').objective(aims()),
        file: () => D.require('ui/bearbeta/cost-file-form').create({ model: () => s.model, schedule: () => s.schedule, ops: () => (options.ops ? options.ops() : []), room: () => Math.max(0, catalogue.LIMITS.max_steps - (options.ops ? options.ops().length : 0)),
          addAll: options.addAll || (() => Promise.resolve({ added: 0, refused: { error: '' } })) }),
        uncosted: () => D.require('ui/bearbeta/cost-coverage-form').create({ bytes: () => file(), elements: options.elements || (() => Promise.resolve([])), coming: () => (options.coming || options.ops || (() => []))(), mark: options.mark || (() => {}) }),
        curve: () => costCurve.create({ bytes: () => file(), cost: s.schedule, name: options.name, folder: options.folder, origin: options.origin, leadTo: options.leadTo, mark: options.mark }),
        item: () => {
          const waiting = new Map(pending('create_cost_item').map((op) => [keyOf(op), op]));
          const label = (x, id) => [x.identification, x.name || id].filter(Boolean).join(' ');
          const parents = () => [{ value: '', label: '–' }].concat(s.model ? costs.rowsOf(s.model, s.schedule).filter((r) => !waiting.has(keyOf(r.item))).slice(0, 500).map(({ item: k }) => ({ value: String(k.id), label: label(k, '#' + k.id) })) : [])
            .concat([...waiting.values()].map((op) => ({ value: op.ref, label: label(op, op.ref) })));
          const shown = s.model && s.schedule ? s.model.schedules.find((x) => x.id === s.schedule) : null;
          const made = pending('create_cost_schedule').find((op) => !shown || op.name === shown.name);
          return opForm.create({ name: 'item', label: t('costs5d.add'), tip: t('costs5d.add.make.tip'), values: { schedule: t('costs5d.title'), currency: (s.model && s.model.currency) || 'SEK', name: '', identification: '', parent: s.item !== null ? String(s.item) : '', amount: '', unit: '', category: '', gives: false },
            fields: [{ key: 'schedule', label: t('costs5d.add.schedule'), tip: t('costs5d.add.schedule.tip'), shown: () => !shown && !made }, { key: 'currency', label: t('costs5d.col.valuta'), tip: t('costs5d.add.currency.tip'), shown: moneyless },
              { key: 'name', label: t('costs5d.col.namn'), tip: t('costs5d.add.name.tip') }, { key: 'identification', label: t('costs5d.col.beteckning'), tip: t('costs5d.add.identification.tip'), shown: () => !old() },
              { key: 'parent', type: 'select', label: t('schedule4d.add.parent'), tip: t('costs5d.add.parent.tip'), options: parents },
              { key: 'amount', type: 'number', label: t('costs5d.rate'), tip: t('costs5d.add.amount.tip') },
              { key: 'unit', type: 'select', label: t('costs5d.add.unit'), tip: t('costs5d.add.unit.tip'), options: () => opForm.choices(catalogue.ENUMS.cost_units.filter((u) => u !== 'pcs'), unitText, t('ai.change.cost.pcs')) },
              { key: 'category', label: t('costs5d.add.category'), tip: t('costs5d.add.category.tip') },
              { key: 'gives', type: 'switch', label: t('costs5d.add.gives'), tip: t('costs5d.add.gives.tip') }],
            go: async (v) => {
              const ids = v.gives ? marked() : []; if (v.gives && !ids.length) return t('costs5d.assign.none');
              const name = String(v.name).trim(); const price = String(v.amount).trim() === '' ? null : opForm.number(v.amount); const category = String(v.category).trim();
              if (!name) return t('costs5d.add.none');
              if (price !== null && !Number.isFinite(price)) return t('costs5d.err.rate');
              let to = made ? made.ref : shown ? shown.id : null;
              const currency = moneyless() ? String(v.currency).trim().toUpperCase() || null : null;
              if (!to) {
                const title = String(v.schedule).trim() || t('costs5d.title');
                const out = (await options.add('create_cost_schedule', { name: title, identification: old() ? title : null, predefined_type: 'ESTIMATE', currency })) || {};
                if (out.error) return out.error;
                to = out.ref;
              } else if (currency && price !== null) {
                const out = (await options.add('set_units', { currency })) || {};
                if (out.error) return out.error;
              }
              const parent = v.parent ? (/^\d+$/.test(v.parent) ? Number(v.parent) : v.parent) : null;
              const values = price === null ? null : [Object.assign({ amount: price }, category || old() ? { category: category || t('costs5d.rate') } : {}, v.unit ? { unit_basis: { value: 1, unit: v.unit } } : {})];
              const out = (await options.add('create_cost_item', { schedule: parent === null ? to : null, parent, name, identification: String(v.identification).trim() || null, values })) || {};
              if (out.error) return out.error;
              const unit = unitText(v.unit || 'pcs'); const given = ids.length ? await cover(out.ref, ids, old() ? null : unit === 'm²' ? await areaName(ids) : /** @type {any} */ (USUAL)[unit] || null) : { said: '' };
              if (given.error) { await options.add('manage_changeset', { action: 'remove_last' }); return given.error; }
              overlays.toast.show([t('costs5d.added', { name }), ids.length ? t('costs5d.assigned', { name, n: i18n.formatNumber(ids.length) }) : '', given.said].filter(Boolean).join(' '), { kind: 'ok' });
              openForm('item', true);
              return '';
            } });
        },
        edit: () => { const k = itemOf(); return k ? itemForm.create({ item: k, model: s.model, old: old(), add: options.add, moneyless }) : null; },
        assign: () => {
          const k = itemOf();
          if (!k) return null;
          const view = opForm.create({ name: 'assign', title: t('costs5d.assign.title', { name: k.name || '#' + k.id }), label: (v) => t(v.remove ? 'costs5d.assign.remove' : 'costs5d.assign'), tip: (v) => t(v.remove ? 'costs5d.assign.remove.tip' : 'costs5d.assign.make.tip'), values: { quantity: k.quantities.length ? '' : USUAL[k.values.length && k.values[0].basis ? k.values[0].basis.unit : ''] || '', remove: false },
            fields: [{ key: 'quantity', label: t('costs5d.assign.quantity'), tip: t('costs5d.assign.quantity.tip'), shown: (v) => !old() && !v.remove }, { key: 'remove', type: 'switch', redraw: true, label: t('costs5d.assign.remove'), tip: t('costs5d.assign.remove.tip'), shown: () => k.elements.length > 0 }],
            go: async (v) => {
              // An item chosen in the list has its elements lit in the view, but what is chosen is the item: it is no element to give (G337).
              const ids = marked();
              if (!ids.length) return t('costs5d.assign.none');
              const quantity = v.remove || old() ? null : String(v.quantity).trim() || null;
              const out = v.remove ? Object.assign({ said: '' }, await options.add('assign_cost', { item: k.id, ids, quantity_name: null, remove: true })) : await cover(k.id, ids, quantity); if (out.error) return out.error;
              overlays.toast.show([t('costs5d.assigned', { name: k.name || '#' + k.id, n: i18n.formatNumber(ids.length) }), out.said].filter(Boolean).join(' '), { kind: 'ok' });
              return '';
            } });
          void areaOf(view).catch((err) => D.log('costs', err));
          return view;
        },
      };
      /** A form opened under the head, or closed when it is open (`keep`: drawn anew). @param {string} name @param {boolean} [keep] */
      function openForm(name, keep) {
        const same = form && form.name === name;
        if (form) form.view.destroy();
        form = null;
        const view = same && !keep ? null : /** @type {any} */ (FORMS)[name]();
        if (view) form = { name, view };
        replace(formEl, view ? view.el : null); formEl.hidden = !view; el.toggleAttribute('data-whole', !!view && name === 'curve');
        head();
      }
      async function table() {
        const { columns, rows } = costs.tableOf(s.model, s.schedule, t);
        const meta = await datasets.create({ name: t('costs5d.table.name', { name: options.name() }), columns, rows, source: { kind: 'derived', tool: 'model:costs5d', read: options.origin ? options.origin() : [] }, folder: options.folder ? options.folder() : '' });
        overlays.toast.show(t('schedule4d.table.made', { name: meta.name }), { kind: 'ok', action: options.leadTo ? options.leadTo(meta) : undefined });
        return meta;
      }
      const icon = (key, name, attr, onClick, attrs) => basic.button(Object.assign({ label: t(key), icon: name, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key + '.tip'), [attr]: '', onClick }, attrs || {}));

      function head() {
        if (s.gone) return;
        const list = s.model ? s.model.schedules : []; const now = list.find((x) => x.id === s.schedule); const k = itemOf(); const n = differing().length;
        const why = k ? (options.locked && options.locked(k)) || (rateStep(k, 0) ? null : t('costs5d.err.values')) : null;
        const rate = k ? /** @type {any} */ (h('dm-input', { type: 'number', step: 'any', 'aria-label': t('costs5d.rate'), value: s.rate, disabled: why ? '' : null, 'data-costs5d-rate': '' })) : null;
        const pressed = (name) => ({ pressed: String(!!form && form.name === name) });
        if (rate) rate.addEventListener('change', () => { s.rate = String(rate.value || ''); });
        replace(headEl,
          h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('costs5d.title') }),
            list.length > 1 ? basic.select('', list.map((x) => ({ value: String(x.id), label: x.name || t(x.id ? 'costs5d.unnamed' : 'costs5d.loose') })), String(s.schedule), choose, { inline: '', 'aria-label': t('costs5d.schedule'), 'data-costs5d-choose': '' }) : now ? h('span', { class: 'dm-muted', text: now.name || '' }) : null,
            now ? h('span', { 'data-costs5d-total': String(now.total), text: t('costs5d.total', { n: number(now.total), currency: s.model.currency }).trim() }) : null,
            now && now.left ? h('span', { class: 'dm-warn dm-small', 'data-costs5d-left': String(now.left), 'data-tip': t('costs5d.left.tip'), text: t('costs5d.left', { n: now.left }) }) : null,
            h('span', { class: 'dm-model-strip-end' }, s.model ? icon('costs5d.add', 'plus', 'data-costs5d-add', () => openForm('item'), pressed('item')) : null,
              now ? basic.button({ label: t('costs5d.update', { n: i18n.formatNumber(n) }), icon: 'refresh-cw', size: 'sm', variant: 'ghost', title: t('costs5d.update.tip'), disabled: n ? null : '', 'data-costs5d-update': String(n), onClick: () => { void update(differing()); } }) : null,
              s.model ? icon('resource', 'package', 'data-resource-open', () => openForm('resources'), pressed('resources')) : null,
              s.model ? icon('objective', 'list-checks', 'data-objective-open', () => openForm('objectives'), pressed('objectives')) : null,
              s.model ? icon('costfile', 'upload', 'data-cost-file-open', () => openForm('file'), pressed('file')) : null,
              s.model ? icon('uncosted', 'circle-alert', 'data-uncosted-open', () => openForm('uncosted'), pressed('uncosted')) : null,
              now ? icon('cashflow', 'chart-line', 'data-cashflow-open', () => openForm('curve'), pressed('curve')) : null,
              now ? icon('costs5d.table', 'table', 'data-costs5d-table', () => { table().catch((err) => no(String((err && err.message) || err))); }) : null),
              icon('costs5d.close', 'x', 'data-costs5d-close', options.onClose, { 'data-strip-close': '' })),
          k ? h('div', { class: 'dm-row-wrap', 'data-costs5d-chosen': String(k.id) }, h('span', { class: 'dm-small', text: k.name || '#' + k.id }), rate,
            basic.button({ label: t('costs5d.change'), size: 'sm', icon: 'plus', title: why || t('costs5d.change.tip'), disabled: why ? '' : null, 'data-costs5d-change': '', onClick: () => { void setRate(); } }),
            icon('costitem.edit', 'pencil', 'data-costs5d-edit', () => openForm('edit'), Object.assign({ disabled: options.locked && options.locked(k) ? '' : null }, pressed('edit'))),
            icon('costs5d.elements', 'link', 'data-costs5d-assign', () => openForm('assign'), Object.assign({ disabled: options.locked && options.locked(k) ? '' : null }, pressed('assign')))) : null);
      }

      function body() {
        if (s.gone) return;
        if (s.loading && !s.model) { replace(bodyEl, h('dm-progress', { indeterminate: true, label: t('costs5d.loading') })); return; }
        if (s.error) { replace(bodyEl, h('p', { class: 'dm-error dm-small', 'data-costs5d-error': '', text: s.error })); return; }
        const rows = s.model ? costs.rowsOf(s.model, s.schedule, s.folded) : [];
        if (!rows.length) { replace(bodyEl, h('dm-empty-state', { icon: 'list', heading: t('costs5d.none'), text: t('costs5d.none.text'), 'data-costs5d-none': '' })); return; }
        const num = { class: 'dm-num' };
        replace(bodyEl, h('table', { class: 'dm-columns-table dm-costs', 'data-costs5d-rows': String(rows.length) },
          h('thead', null, h('tr', null, ['beteckning', 'namn'].map((c) => h('th', { scope: 'col', text: t('costs5d.col.' + c) })), h('th', Object.assign({ scope: 'col', text: t('costs5d.col.mangd') }, num)), h('th', { scope: 'col', text: t('costs5d.col.enhet') }),
            ['a_pris', 'summa', 'element'].map((c) => h('th', Object.assign({ scope: 'col', text: t('costs5d.col.' + c) }, num))))),
          h('tbody', null, rows.slice(0, MOST).map(({ item, depth }) => rowOf(item, depth, num)))),
        rows.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(rows.length - MOST) }) }) : null);
      }
      function rowOf(k, depth, num) {
        const folded = s.folded.has(k.id); const name = k.name || k.identification || '#' + k.id; const now = s.now.get(k.id); const differs = !!now && now.differs;
        const why = differs ? (options.locked && options.locked(k)) || (!now.step ? t(now.held ? 'costs5d.err.held' : 'costs5d.err.shared') : waits(now.step) ? t('costs5d.take.waits', { n: number(now.now, 3), unit: now.quantity.unit }) : null) : null;
        return h('tr', { 'data-costs5d-item': String(k.id), 'aria-current': String(s.item === k.id), 'data-depth': String(depth), 'data-sum': k.children.length ? '' : null },
          h('td', { text: k.identification }),
          h('td', { style: { paddingLeft: `calc(${depth} * var(--dm-s-4))` } }, h('span', { class: 'dm-costs-name' },
            k.children.length ? h('button', { type: 'button', class: 'dm-gantt-fold', 'aria-expanded': String(!folded), 'aria-label': t('schedule4d.fold', { name }), 'data-tip': t('schedule4d.fold.tip'), 'data-costs5d-fold': String(k.id),
              onClick: () => { if (folded) s.folded.delete(k.id); else s.folded.add(k.id); body(); } }, h('dm-icon', { name: folded ? 'chevron-right' : 'chevron-down' })) : h('span', { class: 'dm-gantt-fold' }),
            h('button', { type: 'button', class: 'dm-gantt-label', 'data-number': k.name ? k.identification || null : null, 'data-tip': t('costs5d.pick.tip'), 'data-costs5d-pick': String(k.id), onClick: () => pick(k.id), text: name }))),
          h('td', num, differs ? basic.button({ label: t('costs5d.take'), icon: 'refresh-cw', 'icon-only': true, size: 'sm', variant: 'ghost', disabled: why ? '' : null, 'data-costs5d-take': String(k.id),
            title: why || t('costs5d.take.tip', { n: number(now.now, 3), unit: now.quantity.unit }), onClick: () => { void update([k]); } }) : null,
          // A price per m² without a quantity is in no sum (G477), and what lies under an item with a price of its own is not in its sum (G340).
          h('span', k.unmeasured ? { class: 'dm-muted', 'data-costs5d-unmeasured': '', 'data-tip': t('costs5d.unmeasured.tip', { unit: k.unmeasured }), text: t('costs5d.unmeasured') } : { text: k.quantities.length && k.quantity === null ? t('costs5d.mixed') : number(k.quantity, 3) })),
          h('td', { text: k.unit || k.unmeasured || (costs.counted(k) ? t('ai.change.cost.pcs') : '') }), h('td', Object.assign({ text: number(k.rate) }, num)),
          h('td', Object.assign({ 'data-costs5d-sum': k.total === null ? '' : String(k.total), 'data-costs5d-apart': k.apart ? '' : null, 'data-tip': k.apart ? t('costs5d.apart.tip') : null, text: (k.total === null ? (k.values.length ? t('costs5d.unknown') : '') : number(k.total)) + (k.apart && k.total !== null ? ' ' + t('costs5d.apart') : '') + (k.left && k.total !== null ? ` (${t('costs5d.left', { n: k.left })})` : '') }, num)),
          h('td', Object.assign({ text: k.elements.length ? i18n.formatNumber(k.elements.length) : '' }, num)));
      }
      function render() { drawn = waiting(); head(); body(); }
      render();
      return { el, state: s, show, pick, choose, update, setRate, openForm, table, differing, render, sync, destroy: () => { if (form) form.view.destroy(); s.gone = true; turn++; el.remove(); } };
    }
    return { create, rateStep };
  });
})();
