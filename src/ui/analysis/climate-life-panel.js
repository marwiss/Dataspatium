// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The view *Hela livscykeln (underlag)* of the climate tool (P-1091, analysis/climate-life): a line per module with its value, what it
 * rests on and how much is counted; the materials with the values and the service life of an EPD or a published default; the energy in
 * use and the energy given away; the person's own figures for the whole building; and what cannot be counted yet. Nothing is fetched here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/climate-life-panel', ['ui/base', 'ui/basic', 'analysis/climate', 'analysis/climate-declaration', 'analysis/climate-life', 'docgen/climate-report', 'docgen/climate-life-report', 'analysis/climate-limits', 'platform/turns'], (base, basic, climate, declaration, life, climateReport, report, limits, turns) => {
    const { h, t, i18n, replace } = base;
    const num = { class: 'dm-num' };
    const number = (v, d = 1) => (v === null || v === undefined ? '–' : i18n.formatNumber(v, { maximumFractionDigits: d }));
    const read = (el) => { const v = String(el.value === null || el.value === undefined ? '' : el.value).trim().replace(/[\s\u00a0]/g, '').replace(',', '.').replace('−', '-'); const n = v ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
    const FORMAT = { docx: 'Word (DOCX)', pdf: 'PDF', html: 'HTML' };
    /** The report's format, as last chosen, and whether one is being written. */
    let format = 'docx'; let writing = false;
    const BADGE = { missing: 'warn', part: 'accent', whole: 'ok' };

    /**
     * @param {any} ctx @param {any} ds @param {HTMLElement} host
     * @param {{decided: any, rows: any[], site: any, area: number|null, db: any, standing?: any}} from the climate panel's: decide (with what is left out), compute, the site, the area and the database
     * @param {{isCurrent: () => boolean, refresh: () => void, refocus: (selector: string) => void, createDataset: (out: any) => void}} hooks
     */
    async function show(ctx, ds, host, from, hooks) {
      const { ui, store, shell } = ctx; const basis = (from.db && from.db.basis) || ''; const wording = (/** @type {string} */ id, /** @type {string} */ otherwise) => t(basis ? `climate.${basis}.${id}` : otherwise);
      const [all, choice, { lives, given }, told, inModel] = await Promise.all([life.entries(ds.id), life.choice(ds.id, basis), life.livesOf(ds.id), life.toldOf(ds.id), life.modelOf(ds.id)]);
      if (!hooks.isCurrent()) return;
      const stands = await life.standing(ds.id, choice, from.standing || {}); if (!hooks.isCurrent()) return;
      const parents = new Map(from.decided.elements.concat(stands.elements).filter((e) => e.parent !== null && e.parent !== undefined).map((e) => [e.id, e.parent]));
      const input = { rows: from.rows.concat(stands.rows), lives, parents, entries: all, choice, siteEnergy: declaration.energyOf(from.site, from.db), area: from.area, db: from.db, told, model: inModel, given };
      const d = /** @type {any} */ (await turns.through(life.buildSteps(input))); if (!hooks.isCurrent()) return;
      const held = limits.current(); const judged = held ? limits.judge(Object.assign({ elements: from.decided.elements.concat(stands.elements) }, input), held.values, choice.limit) : null; if (held) d.limit = limits.lines(held, judged);
      const standing = D.require('data/element-standing'); const notNew = standing.lines(standing.summary(from.decided.left, from.decided.elements));
      const rows = from.rows.filter(life.inScope); const materials = climate.materialsOf(rows);
      // The fields still shown are read from the same choice, so a second change before the redraw keeps the first.
      const change = async (patch, focus) => { Object.assign(choice, patch); await life.keep(ds.id, patch, basis); hooks.refresh(); if (focus) hooks.refocus(focus); };
      const field = (label, value, put, more) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, more || {}))); el.value = value === null ? '' : String(value); el.addEventListener('change', () => put(el)); return el; };
      const card = (title, ...children) => h('div', { class: 'dm-card dm-stack-sm' }, h('h4', { text: title }), children);
      const why = (reason) => (reason ? h('dm-badge', { kind: 'warn', text: t('climate.life.why.' + reason), 'data-life-why': reason }) : null);

      // ---- the modules
      const line = (m) => h('tr', { 'data-life-module': m.id, 'data-status': m.status, 'data-value': m.value === null ? '' : String(climate.round(m.value, 3)) },
        h('td', { text: life.nameOf(m.id) }), h('td', Object.assign({ text: number(m.value) }, num)), h('td', Object.assign({ text: number(m.perArea, 2) }, num)),
        h('td', null, h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: BADGE[m.status], text: m.status === 'part' && m.rows < m.of ? t('climate.life.of', { n: i18n.formatNumber(m.rows), of: i18n.formatNumber(m.of) }) : t('climate.life.status.' + m.status) }), m.status === 'missing' ? null : h('span', { text: life.basisOf(m) }))));
      const heading = (text) => h('tr', null, h('th', { colspan: '4', scope: 'colgroup', text }));
      const beside = d.modules.filter((m) => m.group[0] === 'D');
      const result = card(t('climate.life.section.modules'), h('p', { class: 'dm-help dm-small', text: t('climate.life.modules.help') }),
        h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table', 'data-life-table': choice.count }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('climate.life.col.module') }), h('th', Object.assign({ scope: 'col', text: t('climate.life.col.total') }, num)), h('th', Object.assign({ scope: 'col', text: t('climate.life.col.area') }, num)),
          h('th', { scope: 'col', text: t('climate.life.col.basis') }))),
        h('tbody', null, d.modules.filter((m) => !beside.includes(m)).map(line),
          h('tr', { 'data-life-sum': d.total.value === null ? '' : String(climate.round(d.total.value, 3)) }, h('td', null, h('strong', { text: t('climate.life.sum') })), h('td', Object.assign({ text: number(d.total.value) }, num)), h('td', Object.assign({ text: number(d.total.perArea, 2) }, num)), h('td', { text: d.total.whole ? '' : t('climate.life.notwhole') })),
          heading(t('climate.life.section.beside')), beside.map(line)))),
        h('h4', { text: t('climate.life.section.groups') }), h('p', { class: 'dm-small', 'data-life-groups': '', text: d.groups.map((g) => `${g.group}: ${number(g.perArea, 2)}${g.whole ? '' : ' *'}`).join(' · ') }), h('p', { class: 'dm-help dm-small', text: t('climate.life.groups.help') }));

      // ---- the country's limits, where its law has them (P-1628), for one use or several (P-1667)
      const limitPart = () => { const L = /** @type {any} */ (held); const { uses, storeys } = limits.picked(L.values, choice.limit); const kinds = Object.keys(L.values.limits); const names = limits.storeysOf(rows);
        const put = (list, focus, floors = storeys) => change({ limit: { uses: list, storeys: floors } }, focus);
        const useLine = (u, i) => h('div', { class: 'dm-row-end', 'data-life-limit-use': u.kind },
          basic.select(t('climate.limit.kind'), (u.kind ? [] : [{ value: '', label: t('climate.limit.kind.choose') }]).concat(kinds.filter((k) => k === u.kind || !uses.some((x) => x.kind === k)).map((k) => ({ value: k, label: limits.kindName(L.set, k) }))), u.kind,
            (v) => put(uses.length ? uses.map((x, k) => (k === i ? { kind: v, area: x.area } : x)) : [{ kind: v, area: u.area }], `[data-life-limit-kind="${i}"]`, Object.fromEntries(Object.entries(storeys).map(([s, k]) => [s, k === u.kind ? v : k]))), { 'data-life-limit-kind': String(i), title: t('climate.limit.kind.tip') }),
          u.kind ? field(t(L.values.net ? 'climate.limit.area.net' : 'climate.limit.area'), u.area, (el) => put(uses.map((x, k) => (k === i ? { kind: x.kind, area: read(el) } : x)), `[data-life-limit-area="${i}"]`), { type: 'number', min: '0', step: 'any', 'data-life-limit-area': String(i), placeholder: uses.length === 1 && !L.values.net && from.area ? String(climate.round(from.area, 1)) : '' }) : null,
          uses.length > 1 ? ui.button({ label: t('climate.limit.use.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('climate.limit.use.remove'), 'data-life-limit-remove': String(i), onClick: () => put(uses.filter((x) => x !== u), '[data-life-limit-add]') }) : null);
        const free = kinds.find((k) => !uses.some((x) => x.kind === k));
        return h('div', { class: 'dm-card dm-stack-sm', 'data-life-limit': L.set.id }, h('h4', { text: limits.heading(L) }), (uses.length ? uses : [{ kind: '', area: null }]).map(useLine),
          uses.length && free ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.limit.use.add'), icon: 'plus', size: 'sm', title: t('climate.limit.use.add.tip'), 'data-life-limit-add': '', onClick: () => put(uses.concat([{ kind: free, area: null }]), `[data-life-limit-kind="${uses.length}"]`) })) : null,
          uses.length > 1 && L.values.apart && names.length ? [h('p', { class: 'dm-help dm-small', text: t('climate.limit.storeys.help') }), h('div', { class: 'dm-row-end' }, names.map((s) => basic.select(s, [{ value: '', label: t('climate.limit.storeys.none') }].concat(uses.map((u) => ({ value: u.kind, label: limits.kindName(L.set, u.kind) }))), storeys[s] || '', (v) => put(uses, `[data-life-limit-storey="${CSS.escape(s)}"]`, Object.assign({}, storeys, { [s]: v })), { 'data-life-limit-storey': s })))] : null,
          judged ? judged.lines.map((x) => h('div', { class: 'dm-stack-xs dm-state-row', 'data-life-limit-line': x.id, 'data-kind': x.kind, 'data-state': x.state }, x.kind ? h('strong', { class: 'dm-small', text: limits.kindName(L.set, x.kind) }) : null, h('span', { text: limits.figure(x) }), h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: { over: 'warn', within: 'ok' }[x.state] || 'accent', text: t('climate.limit.badge.' + x.state) }), h('span', { class: 'dm-small', text: limits.verdict(x) })))) : null,
          judged && judged.uses.length > 1 && !L.values.apart ? h('p', { class: 'dm-help dm-small', text: t('climate.limit.weighted') }) : null,
          h('p', { class: 'dm-help dm-small', text: limits.note(L.set, basis) })); };
      const limitCard = held ? limitPart() : null;

      // ---- the materials
      const yearsOf = (key) => { const own = all[key] && all[key].life; const list = own ? [own] : Array.from(new Set(rows.filter((r) => r.key === key).map((r) => lives.get(r.id) || lives.get(/** @type {any} */ (parents.get(r.id))) || null))).sort((a, b) => Number(a) - Number(b));
        const known = list.filter(Boolean); return !known.length ? t('climate.life.life.none') : t('climate.life.life.years', { list: known.map((v) => number(v)).join(', ') }) + (known.length < list.length ? ' ' + t('climate.life.life.some') : ''); };
      const material = (m) => { const e = all[m.key]; const values = e ? Object.keys(e.values) : []; const reason = d.reasons.get(m.key) || '';
        return h('div', { class: 'dm-row-wrap dm-state-row', 'data-life-material-row': m.key },
          h('div', { class: 'dm-grow dm-stack-xs' }, h('span', { text: `${m.label} · ${t('climate.material.elements', { n: i18n.formatNumber(m.elements) })} · ${yearsOf(m.key)}` }),
            values.length ? h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: reason ? 'warn' : 'ok', text: reason ? t('climate.life.why.' + reason) : t('climate.life.has', { kind: t('climate.life.kind.' + e.kind), list: values.map((k) => life.nameOf(k).split(',')[0]).join(', ') }), 'data-life-state': reason || 'ok' })) : null),
          ui.button({ label: e && e.source ? e.source : t('climate.life.values'), icon: 'file-text', size: 'sm', variant: 'ghost', title: t('climate.life.values.tip'), 'data-life-material': m.key, onClick: () => openEntry(m) })); };
      /** Whether what stands already counts too, where the country's method has it and the model has such parts. */
      const standsBox = () => { const n = from.decided.left.filter((/** @type {any} */ e) => e.status === 'EXISTING').length; if (!n || !life.mayStand()) return null; const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-life-stands': String(n) })); box.checked = !!choice.stays; box.addEventListener('change', () => change({ stays: box.checked }, '[data-life-stands]'));
        return h('label', { class: 'dm-check', 'data-tip': t('climate.life.stands.tip') }, box, h('span', { text: t('climate.life.stands', { n: i18n.formatNumber(n) }) })); };
      const lifeCard = card(t('climate.life.section.data'), h('p', { class: 'dm-help dm-small', text: wording('data.help', 'climate.life.data.help') }),
        h('div', { class: 'dm-row-end' }, basic.select(t('climate.life.count'), life.COUNTS.map((c) => ({ value: c, label: t('climate.life.count.' + c) })), choice.count, (v) => change({ count: v }, '[data-life-count]'), { 'data-life-count': '', title: t('climate.life.count.tip') }), standsBox(),
          ui.button({ label: t('model.tool.service'), icon: 'calendar-days', size: 'sm', title: t('climate.life.service.tip'), 'data-life-service': '', onClick: () => { store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'service' } }); shell.activate('analysera', { redraw: true }); } })),
        materials.map(material));

      // ---- the model's own declarations of the later phases: what the value measures is the person's to say, as in the climate declaration
      const said = async (g, patch, focus) => { all[g.key] = Object.assign({}, g.entry, all[g.key] || {}, patch, { source: g.epd.source, unitId: g.epd.unitId }); await life.setEntry(ds.id, g.key, all[g.key]); hooks.refresh(); hooks.refocus(focus); };
      const modelLine = (g) => { const at = `[data-life-model="${CSS.escape(g.key)}"]`; const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-life': 'nobio' })); box.checked = g.entry.noBio; box.addEventListener('change', () => said(g, { noBio: box.checked }, `${at} [data-life="nobio"]`));
        return h('div', { class: 'dm-stack-xs dm-state-row', 'data-life-model': g.key, 'data-module': g.module }, h('div', { class: 'dm-row-end' },
          h('span', { class: 'dm-grow', text: [declaration.epdName(g.epd.source), `${life.nameOf(g.module)} (${g.epd.phase || t('climate.life.fromfile')})`, t('impact.epd.per', { value: number(g.epd.perUnit, 4), unit: g.epd.unitId ? t('impact.unit.' + g.epd.unitId) : g.epd.unit || '–' }), t('climate.material.elements', { n: i18n.formatNumber(g.elements) }), g.several ? t('climate.epd.several', { n: i18n.formatNumber(g.several) }) : ''].filter(Boolean).join(' · ') }),
          basic.select(t('climate.epd.indicator'), [{ value: '', label: t('climate.epd.indicator.choose') }].concat(declaration.INDICATORS.map((x) => ({ value: x, label: x }))), g.entry.indicator, (v) => said(g, { indicator: v }, `${at} [data-life="indicator"]`), { 'data-life': 'indicator' })),
        g.entry.indicator === 'GWP-total' && !basis ? h('label', { class: 'dm-check' }, box, h('span', { text: t('climate.life.nobio') })) : null,
        h('div', { class: 'dm-row-wrap' }, why(g.reason) || h('dm-badge', { kind: 'ok', text: t('climate.life.counts'), 'data-life-why': '' }))); };
      const modelCard = d.inModel.length ? card(t('climate.life.section.model'), h('p', { class: 'dm-help dm-small', text: t('climate.life.model.help') }), d.inModel.map(modelLine)) : null;

      // ---- the energy in use
      const sources = ((from.db && from.db.energy) || []).filter((r) => r.unit === 'kWh' || r.unit === 'MJ').map((r) => ({ value: r.id, label: r.name }));
      const energyLine = (e, i) => { const put = (patch, what) => change({ energy: choice.energy.map((x, k) => (k === i ? Object.assign({}, x, patch) : x)) }, `[data-life-energy="${i}"] [data-life="${what}"]`); const counted = d.energy[i];
        return h('div', { class: 'dm-stack-xs dm-state-row', 'data-life-energy': String(i) }, h('div', { class: 'dm-row-end' },
          e.carrier ? h('span', { class: 'dm-grow', 'data-life-carrier': e.carrier, text: `${t('energy.n.carrier.' + e.carrier)}: ${number(counted.kwh)} ${t('climate.life.kwh')}, ${t('climate.life.energy.from')}` }) : basic.select(t('climate.life.energy.use'), ['in', 'out'].map((v) => ({ value: v, label: t('climate.life.energy.' + v) })), e.out ? 'out' : 'in', (v) => put({ out: v === 'out' }, 'use'), { 'data-life': 'use' }),
          basic.select(t('climate.energy.resource'), sources.concat([{ value: '', label: t('climate.life.energy.own') }]), e.resource, (v) => put({ resource: v }, 'resource'), { 'data-life': 'resource' }),
          e.carrier ? null : field(t('climate.life.kwh'), e.kwh, (el) => put({ kwh: read(el) }, 'kwh'), { type: 'number', min: '0', step: 'any', 'data-life': 'kwh' }),
          ui.button({ label: t('climate.energy.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('climate.energy.remove'), 'data-life': 'remove', onClick: () => change({ energy: choice.energy.filter((_x, k) => k !== i) }, '[data-life-energy-add]') })),
        e.resource ? null : h('div', { class: 'dm-row-end' }, e.carrier ? null : field(t('climate.life.energy.name'), e.name, (el) => put({ name: String(el.value || '') }, 'name'), { 'data-life': 'name' }), field('kg CO₂e/kWh', e.factor, (el) => put({ factor: read(el) }, 'factor'), { inputmode: 'decimal', 'data-life': 'factor' }),
          field(t('climate.life.source'), e.source, (el) => put({ source: String(el.value || '') }, 'source'), { 'data-life': 'source' })),
        h('div', { class: 'dm-row-wrap' }, why(counted.reason) || h('span', { class: 'dm-small', text: t('impact.co2', { value: number(counted.gwp) }) }))); };
      // What the tool Energi has and is not here yet; the climate value of each is the person's choice.
      const left = Object.keys(told).filter((c) => !choice.energy.some((e) => e.carrier === c));
      const energyCard = card(t('climate.life.section.energy'), h('p', { class: 'dm-help dm-small', text: wording('energy.help', 'climate.life.energy.help') }), choice.energy.map(energyLine),
        h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.energy.add'), icon: 'plus', size: 'sm', title: t('climate.life.energy.add.tip'), 'data-life-energy-add': '',
          onClick: () => change({ energy: choice.energy.concat([{ out: false, resource: sources.length ? sources[0].value : '', name: '', kwh: null, factor: null, source: '' }]) }, `[data-life-energy="${choice.energy.length}"] [data-life="resource"]`) }),
          left.length ? ui.button({ label: t('climate.life.energy.fetch'), icon: 'download', size: 'sm', title: t('climate.life.energy.fetch.tip', { list: left.map((c) => t('energy.n.carrier.' + c)).join(', ') }), 'data-life-energy-fetch': left.join(' '),
            onClick: () => change({ energy: choice.energy.concat(left.map((carrier) => ({ out: false, carrier, resource: '', name: '', kwh: null, factor: null, source: '' }))) }, `[data-life-energy="${choice.energy.length}"] [data-life="resource"]`) }) : null,
          ui.button({ label: t('climate.life.energy.open'), icon: 'ruler', size: 'sm', variant: 'ghost', title: t('climate.life.energy.open.tip'), 'data-life-energy-open': '', onClick: () => { store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy', by: 'number' } }); shell.activate('analysera', { redraw: true }); } })));

      // ---- figures for the whole building
      const ownLine = (o, i) => { const put = (patch, what) => change({ own: choice.own.map((x, k) => (k === i ? Object.assign({}, x, patch) : x)) }, `[data-life-own="${i}"] [data-life="${what}"]`);
        return h('div', { class: 'dm-stack-xs dm-state-row', 'data-life-own': String(i) }, h('div', { class: 'dm-row-end' },
          basic.select(t('climate.life.col.module'), life.OWN.map((m) => ({ value: m, label: life.nameOf(m) })), o.module, (v) => put({ module: v }, 'module'), { 'data-life': 'module' }),
          field(t('climate.life.amount'), o.amount, (el) => put({ amount: read(el) }, 'amount'), { inputmode: 'decimal', 'data-life': 'amount' }),
          basic.select(t('climate.col.enhet'), [{ value: 'all', label: 'kg CO₂e' }, { value: 'm2', label: 'kg CO₂e/m² BTA' }], o.per, (v) => put({ per: v }, 'per'), { 'data-life': 'per' }),
          basic.select(t('climate.life.kind'), ['default', 'own'].map((v) => ({ value: v, label: t('climate.life.kind.' + v) })), o.kind, (v) => put({ kind: v }, 'kind'), { 'data-life': 'kind' }),
          field(t('climate.life.source'), o.source, (el) => put({ source: String(el.value || '') }, 'source'), { 'data-life': 'source' }),
          ui.button({ label: t('climate.energy.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('climate.energy.remove'), 'data-life': 'remove', onClick: () => change({ own: choice.own.filter((_x, k) => k !== i) }, '[data-life-own-add]') })), h('div', { class: 'dm-row-wrap' }, why(d.own[i].reason))); };
      const free = life.OWN.find((m) => ['missing'].includes(d.modules.find((x) => x.id === m).status) && !choice.own.some((o) => o.module === m)) || 'c1';
      const ownCard = card(t('climate.life.section.own'), h('p', { class: 'dm-help dm-small', text: t('climate.life.own.help') }), choice.own.map(ownLine),
        h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.life.own.add'), icon: 'plus', size: 'sm', title: t('climate.life.own.add.tip'), 'data-life-own-add': '', onClick: () => change({ own: choice.own.concat([{ module: free, amount: null, per: 'm2', kind: 'default', source: '' }]) }, `[data-life-own="${choice.own.length}"] [data-life="module"]`) })));

      // ---- the values per heated area, in the Danish and the Finnish file; of those that stand for the same thing (`one`) only one counts
      const standards = (from.db && from.db.standards) || []; const std = () => choice.standard || { ids: [], area: null }; const now = std();
      const standardCard = standards.length ? card(wording('standard', ''), h('p', { class: 'dm-help dm-small', text: wording('standard.help', '') }),
        h('div', { class: 'dm-row-end' }, field(wording('heated', ''), now.area, (el) => change({ standard: { ids: std().ids, area: read(el) } }, '[data-life-heated]'), { type: 'number', min: '0', step: 'any', 'data-life-heated': '' })),
        h('div', { class: 'dm-stack-xs' }, standards.map((x) => { const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-life-standard': x.id })); box.checked = now.ids.includes(x.id); const counted = d.standard.find((y) => y.id === x.id);
          box.addEventListener('change', () => change({ standard: { ids: box.checked ? std().ids.filter((y) => !x.one || !standards.some((z) => z.id === y && z.one === x.one)).concat([x.id]) : std().ids.filter((y) => y !== x.id), area: std().area } }, `[data-life-standard="${CSS.escape(x.id)}"]`));
          return h('div', { class: 'dm-row-wrap' }, h('label', { class: 'dm-check' }, box, h('span', { text: x.name })), counted ? why(counted.reason) || h('span', { class: 'dm-small', text: t('impact.co2', { value: number(counted.gwp) }) }) : null); }))) : null;

      const ruled = () => { const c = D.require('data/ruleset-choice'); return c.basis(c.figures('lifecycle'), 'lifecycle', t); };
      const openCard = card(t('climate.life.section.open'), h('ul', { class: 'dm-stack-xs' }, life.open(d).map((p) => h('li', { class: 'dm-small', 'data-life-open': p.id, text: p.text }))));
      replace(host, h('div', { class: 'dm-stack', 'data-climate-result': 'life' },
        h('p', { class: 'dm-help', text: t('climate.life.about') }), h('p', { class: 'dm-help dm-small', 'data-rule-basis': 'lifecycle', text: ruled() }),
        h('div', { class: 'dm-row-end' }, basic.select(t('climate.report.format'), climateReport.FORMATS.map((v) => ({ value: v, label: FORMAT[v] })), format, (v) => { format = v; }, { 'data-life-format': '' }),
          ui.button({ label: t('climate.report.save'), icon: 'file-text', size: 'sm', title: t('climate.report.save.tip'), 'data-life-report': '', onClick: saveReport }),
          ui.button({ label: t('text.create.dataset'), title: t('tip.dataset'), icon: 'table', size: 'sm', 'data-life-save': '', onClick: () => hooks.createDataset(Object.assign(life.table(d, from.db, all, materials), { name: `${ds.name}: ${t('climate.view.life')}`, note: [t('climate.life.about'), notNew.join(' '), ruled()].filter(Boolean).join(' '), rules: judged ? D.require('data/ruleset-choice').stamp(['lifecycle', 'climate'], { climate: /** @type {any} */ (held).set.id }) : D.require('data/ruleset-choice').stamp(['lifecycle']) })) })),
        result, limitCard, openCard, modelCard, lifeCard, standardCard, energyCard, ownCard));

      /** The basis as a document to the person's own computer. */
      async function saveReport() {
        if (writing) return;
        writing = true;
        try {
          const o = { name: ds.name, d, db: from.db, entries: all, materials, left: notNew }; const name = ctx.services.files.safeName(report.title(o), format);
          ctx.services.files.download(await report.toBlob(o, format), name); shell.log(t('climate.report.saved', { name }), 'ok');
        } catch (err) { const msg = String((err && err.message) || err); shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' }); }
        writing = false;
      }
      /** The dialog of a material's values: the source, the unit, what they are a measure of, the service life and a value per module. */
      async function openEntry(m) {
        const had = all[m.key] || null; const now = life.cleanEntry(had);
        const input = (id, label, value, more) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label, 'data-life-entry': id }, more || {}))); el.value = value === null || value === undefined ? '' : String(value); return el; };
        const pick = (id, label, options, value) => { const el = /** @type {any} */ (h('dm-select', { label, 'data-life-entry': id })); el.options = options; el.value = value; return el; };
        const f = { kind: pick('kind', t('climate.life.kind'), life.KINDS.map((k) => ({ value: k, label: t('climate.life.kind.' + k) })), now.kind), source: input('source', t('climate.life.source'), now.source),
          unitId: pick('unit', t('climate.epd.unit'), life.UNITS.map((u) => ({ value: u, label: t('impact.unit.' + u) })), now.unitId), life: input('life', t('climate.life.life.field'), now.life, { type: 'number', min: '1', max: '999', step: '1' }),
          indicator: pick('indicator', t('climate.epd.indicator'), [{ value: '', label: t('climate.epd.indicator.choose') }].concat(declaration.INDICATORS.map((x) => ({ value: x, label: x }))), now.indicator) };
        const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-life-entry': 'nobio' })); box.checked = now.noBio;
        const values = Object.fromEntries(life.FIELDS.map((k) => [k, input(k, life.nameOf(k), had && had.values[k], { inputmode: 'decimal' })]));
        const wrong = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-life-error': '' });
        /** What is wrong with the fields, or ''. */
        const bad = () => { const typed = (el) => String(el.value === null || el.value === undefined ? '' : el.value).trim();
          if (Object.values(values).some((el) => typed(el) && read(el) === null)) return 'number'; const any = Object.values(values).some(typed);
          if (!any && !typed(f.life)) return 'none'; if (typed(f.life) && life.cleanEntry({ life: read(f.life) }).life === null) return 'life'; if (!typed(f.source)) return 'source'; return any && !f.indicator.value ? 'indicator' : ''; };
        const actions = /** @type {any[]} */ ([{ label: t('common.cancel'), value: false }]);
        if (had) actions.push({ label: t('climate.life.remove'), value: 'remove' });
        actions.push({ label: t('common.save'), variant: 'primary', primary: true, value: true, check: () => { const b = bad(); wrong.hidden = !b; wrong.textContent = b ? t('climate.life.err.' + b) : ''; if (b) wrong.scrollIntoView({ block: 'nearest' }); return !b; } });
        const got = await ui.dialog.open({ title: t('climate.life.title', { name: m.label }), size: 'md', body: h('div', { class: 'dm-stack', 'data-life-dialog': '' }, h('p', { class: 'dm-help', text: t('climate.life.values.help') }),
          h('div', { class: 'dm-form-grid' }, f.kind, f.source, f.unitId, f.indicator, f.life), basis ? h('p', { class: 'dm-help dm-small', text: wording('basis.help', '') }) : [h('label', { class: 'dm-check' }, box, h('span', { text: t('climate.life.nobio') })), h('p', { class: 'dm-help dm-small', text: t('climate.life.nobio.help') })],
          h('div', { class: 'dm-form-grid' }, Object.values(values)), h('p', { class: 'dm-help dm-small', text: t('climate.life.fields.help') }), wrong), actions });
        if (got !== true && got !== 'remove') return;
        await life.setEntry(ds.id, m.key, got === 'remove' ? null : { kind: f.kind.value, source: f.source.value, unitId: f.unitId.value, indicator: f.indicator.value, noBio: box.checked, life: read(f.life), values: Object.fromEntries(Object.entries(values).map(([k, el]) => [k, read(el)])) });
        hooks.refresh(); hooks.refocus(`[data-life-material="${CSS.escape(m.key)}"]`);
      }
    }
    return { show };
  });
})();
