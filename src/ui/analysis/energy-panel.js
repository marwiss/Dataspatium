// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The inputs of the tool Energi among the model tools in Analysera (ui/analysis/model-panel): the thermal bridges for Um, and for
 * the energy performance number and the electric power (P-387) the building's category, municipality, Atemp and the delivered energy
 * per carrier. Atemp is measured on the model (analysis/area-measure) until the person writes it. What is written is kept in the
 * browser for the model. The arithmetic lives in analysis/energy-number.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/energy-panel', ['ui/base', 'ui/basic', 'analysis/energy-number', 'analysis/area-measure', 'ui/analysis/energy-frame-panel', 'ui/analysis/heat-loss-panel', 'ui/analysis/summer-panel', 'ui/analysis/envelope-panel', 'data/part-cases', 'analysis/part-checks', 'data/rule-dates', 'data/ruleset-choice'], (base, basic, number, areaMeasure, framePanel, lossPanel, summerPanel, envelopePanel, partCases, partChecks, dates, choice) => {
    const { h, t, i18n } = base;
    /** What the figures of another country's energy rules are for, in a sentence, or '' (P-1504). */
    const countryWord = () => { const set = choice.figures('energy').set; const key = set && !D.require('analysis/energy').ruled() ? 'energy.country.' + set.country : ''; return key && i18n.has(key) ? t(key) : ''; };
    /**
     * @param {{refresh: () => void, redraw: () => void, given?: Record<string, any>}} options refresh counts and shows the result again, the fields staying as they are; redraw draws them again;
     *   given: answers that hold over those kept with the model, for a command, which keeps nothing
     */
    function create(options) {
      /** What is kept for the model shown. @type {{id: string, v: any}|null} */ let now = null;
      /** The model's Atemp, per dataset and version. @type {{key: string, promise: Promise<any>}|null} */ let measured = null;
      async function values(ds) { if (!now || now.id !== ds.id) { const v = Object.assign({}, await number.kept(ds.id), options.given || {}); if (!now || now.id !== ds.id) now = { id: ds.id, v }; } return now.v; }
      /** The day of the case, where a country's editions of the parts go by that (data/part-cases); undefined elsewhere. @type {string|undefined} */ let day;
      async function onDay(ds) { day = partCases.dated() ? (await dates.dayOf(ds.id)).day : undefined; return day; }
      function change(ds, v, patch) { Object.assign(v, patch); number.keep(ds.id, v).catch((err) => D.log('energy', err)); options.refresh(); }
      function measure(ds) {
        const key = ds.id + ':' + (ds.updatedAt || '');
        if (!measured || measured.key !== key) { const promise = areaMeasure.measure(ds.id); measured = { key, promise }; promise.catch(() => { if (measured && measured.promise === promise) measured = null; }); }
        return measured.promise;
      }
      /** A number to write, taken when the person leaves the field or presses Enter. */
      function field(ds, v, key, attrs, read = () => v[key], write = (value) => ({ [key]: value })) {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ inputmode: 'decimal', label: attrs.label || t('energy.n.field.' + key), ['data-energy-' + key.toLowerCase()]: '' }, attrs)));
        el.value = read() || '';
        el.addEventListener('change', () => { const ok = el.value.trim() === '' || number.num(el.value, key === 'groundLevel') !== null; el.error = ok ? '' : t('energy.n.err.number'); if (ok) change(ds, v, write(el.value)); });
        return el;
      }

      /** What the case is, where the limits of the parts go by that; null elsewhere. @param {any} ds @param {any} v */
      function caseField(ds, v) {
        const c = partCases.current(day); if (!c) return null; const now = /** @type {any} */ (partCases.pick((v.partCase || {})[c.country], day)).id;
        return basic.select(t('energy.case'), c.ids.map((id) => ({ value: id, label: t('energy.case.' + id) })), now, (x) => { change(ds, v, { partCase: Object.assign({}, v.partCase, { [c.country]: x }) }); if (Object.values(c.cases).some((k) => k.openings || k.linear)) setTimeout(options.redraw, 0); }, { 'data-energy-case': '', title: t('energy.case.tip') });
      }
      /** The case itself, or null. @param {any} v */
      function picked(v) { const c = partCases.current(day); return c && partCases.pick((v.partCase || {})[c.country], day); }
      /** The heated floor, where the case holds the windows and doors to a share of it. @param {any} ds @param {any} v */
      function heatedField(ds, v) { const c = partCases.current(); const k = picked(v); return c && k && (k.openings || (k.whole || {}).of) ? field(ds, v, 'heated', { label: t('energy.x.heated'), title: t('energy.x.heated.tip.' + c.country) }) : null; }
      /** The loss of the old facade that an extension covers, where it raises the limit. @param {any} ds @param {any} v */
      function oldField(ds, v) { const c = partCases.current(); const k = picked(v); return c && k && (k.whole || {}).old ? field(ds, v, 'oldFacade', { label: t('energy.x.old'), title: t('energy.x.old.tip.' + c.country) }) : null; }
      /** The ground's height at the house, where the act tells the parts against the ground apart (P-2772). @param {any} ds @param {any} v */
      function groundField(ds, v) { const k = picked(v); return k && k.sides ? field(ds, v, 'groundLevel', { label: t('energy.x.ground'), title: t('energy.x.ground.tip') }) : null; }
      /** What is written of the joints, where the case says what they may lose. @param {any} v @returns {Record<string, {psi: number|null, length: number|null}>} */
      function joints(v) { const k = picked(v); return Object.fromEntries((k && k.linear ? partChecks.JOINTS.filter((id) => k.linear[id]) : []).map((id) => { const x = (v.joints || {})[id] || {}; return [id, { psi: number.num(x.psi), length: number.num(x.length) }]; })); }
      /** The joints' fields: the loss of each, and its length where the whole is counted. @param {any} ds @param {any} v */
      function jointFields(ds, v) {
        const k = picked(v); if (!k || !k.linear) return null; const written = v.joints || {};
        const one = (id, key) => field(ds, v, 'joint-' + id + '-' + key, { label: `${t('energy.x.joint.' + id)}, ${t('energy.x.joint.f.' + key)}`, title: t('energy.x.joint.tip.' + key) }, () => (written[id] || {})[key], (value) => ({ joints: Object.assign({}, v.joints, { [id]: Object.assign({}, (v.joints || {})[id], { [key]: value }) }) }));
        const shown = partChecks.JOINTS.filter((id) => k.linear[id]); const keys = k.whole ? ['psi', 'length'] : ['psi'];
        return h('details', { class: 'dm-more', open: shown.some((id) => keys.some((key) => (written[id] || {})[key])), 'data-energy-joints': '' }, h('summary', { text: t('energy.x.joints') }), h('div', { class: 'dm-row-wrap' }, ...shown.flatMap((id) => keys.map((key) => one(id, key)))));
      }
      /** The envelope with its roof lights apart, where the case asks for that. @param {any} ds @param {any} env */
      async function partEnv(ds, env) { await onDay(ds); const v = await values(ds); return partChecks.split(ds.id, env, picked(v), number.num(v.groundLevel, true)); }
      /** What the case asks beside each part's U-value. @param {any} ds @param {any} env partEnv's @param {any} sum energy.summary's @returns {Promise<{rows: any[][], note: string}>} */
      async function partExtra(ds, env, sum) { const v = await values(ds); await onDay(ds); const c = partCases.current(day); return partChecks.extra(env, sum, D.require('analysis/energy').ruled() ? null : picked(v) || {}, c ? c.country : '', number.num(v.heated), t, (x, d = 0) => i18n.formatNumber(x, { minimumFractionDigits: d === 2 ? 2 : 0, maximumFractionDigits: d }), joints(v), number.num(v.oldFacade)); }
      /** The case chosen, with what it rests on in words. @param {any} ds @returns {Promise<{id: string, note: string}>} */
      async function partCase(ds) {
        await onDay(ds); const c = partCases.current(day); if (!c) return { id: '', note: '' }; const got = /** @type {any} */ (partCases.pick(((await values(ds)).partCase || {})[c.country], day)); const more = `energy.case.note.${c.country}.${got.id}`;
        return { id: got.id, note: [t('energy.case.source' + (got.means ? '.means' : got.reference || got.loss ? '.reference' : Object.keys(got.alter).length ? '' : '.none'), { what: D.inline(t('energy.case.' + got.id), (s) => s.charAt(0).toLowerCase() + s.slice(1)), source: got.source }), i18n.has(more) ? t(more) : ''].filter(Boolean).join(' ') };
      }

      /** The thermal bridges' field, for Um. @param {any} ds @returns {Promise<any[]>} */
      async function bridgeFields(ds) { const v = await values(ds); await onDay(ds); const kind = caseField(ds, v); return [day ? await D.require('ui/analysis/rule-date').abroad(ds, 'energy', () => { options.redraw(); options.refresh(); }) : null, kind ? h('div', { class: 'dm-row-top' }, kind, heatedField(ds, v), oldField(ds, v), groundField(ds, v)) : null, h('div', { class: 'dm-row-wrap' }, field(ds, v, 'bridges', { title: t('energy.n.bridges.hint'), help: t(D.require('analysis/energy').ruled() ? 'energy.n.bridges.help' : 'energy.n.bridges.help.plain') })), jointFields(ds, v)].filter(Boolean); }
      /** The thermal bridges' loss in W/K: the sum written, else that of the joints written; null when not told. @param {any} ds @returns {Promise<number|null>} */
      async function bridges(ds) { const v = await values(ds); const told = number.num(v.bridges); return told === null ? partChecks.jointsLoss(joints(v)) : told; }

      /** The fields of Etal and Pel. @param {any} ds @returns {Promise<any[]>} */
      async function fields(ds) {
        const v = await values(ds); const tables = await number.tables();
        const names = Object.keys(tables.fgeo).sort((a, b) => a.localeCompare(b, 'sv'));
        const categories = number.CATEGORIES.map((c) => ({ value: c, label: t('energy.n.category.' + c) }));
        const typical = /** @type {any} */ (h('dm-switch', { label: t('energy.n.typical'), 'data-energy-typical': '', title: t('energy.n.typical.hint') }));
        typical.checked = !!v.typical;
        typical.addEventListener('change', () => change(ds, v, { typical: typical.checked }));
        const owned = /** @type {any} */ (h('dm-switch', { label: t('energy.n.owned'), 'data-energy-owned': '', title: t('energy.n.owned.hint') }));
        owned.checked = !!v.owned; owned.addEventListener('change', () => change(ds, v, { owned: owned.checked }));
        return [
          h('div', { class: 'dm-row-wrap' },
            basic.select(t('energy.n.table'), [1, 2, 3, 7].map((n) => ({ value: String(n), label: t('energy.n.table.' + n) })), String(v.table), (x) => change(ds, v, { table: Number(x) }), { 'data-energy-table': '' }),
            basic.select(t('energy.n.municipality'), [{ value: '', label: t('energy.n.municipality.none') }].concat(names.map((n) => ({ value: n, label: n }))), v.municipality, (x) => change(ds, v, { municipality: x }), { 'data-energy-municipality': '' }),
            basic.select(t('energy.n.category'), categories, v.category, (x) => change(ds, v, { category: x }), { 'data-energy-category': '' }),
            field(ds, v, 'atemp', { placeholder: t('energy.n.atemp.measured'), title: t('energy.n.atemp.hint') }),
            basic.select(t('energy.n.other'), [{ value: '', label: t('energy.n.other.none') }].concat(categories), v.other, (x) => change(ds, v, { other: x }), { 'data-energy-other': '', title: t('energy.n.other.hint') }),
            field(ds, v, 'otherArea', {})),
          h('div', { class: 'dm-row-wrap' },
            ...number.CARRIERS.map((c) => field(ds, v, 'carrier-' + c, { label: `${t('energy.n.carrier.' + c)} (kWh)` }, () => v.energy[c], (value) => ({ energy: Object.assign({}, v.energy, { [c]: value }) }))),
            field(ds, v, 'power', { title: t('energy.n.power.hint') })),
          h('div', { class: 'dm-row-wrap' }, typical, owned),
        ];
      }

      /** Etal and Pel counted for a model. @param {any} ds @returns {Promise<any>} as the model panel's `out` */
      async function compute(ds) {
        const v = await values(ds); const tables = await number.tables();
        const typed = number.num(v.atemp); const got = typed === null ? await measure(ds) : null;
        const other = v.other ? number.num(v.otherArea) || 0 : 0;
        // The other category's area is a part of the measured whole, and beside the one written.
        const first = typed === null ? Math.max(0, got.warm - other) : typed;
        const day = (await dates.dayOf(ds.id)).day; const asked = Number(v.table) || 1; const owned = !!v.owned;
        const input = { parts: [{ category: v.category, area: first }].concat(other ? [{ category: v.other, area: other }] : []), table: number.tableOn({ table: asked, owned }, day), asked, owned, day, fgeo: tables.fgeo[v.municipality] || null,
          municipality: v.municipality, energy: v.energy, power: v.power, typical: !!v.typical, atempFrom: typed === null ? 'model' : 'typed' };
        const result = number.evaluate(input);
        const out = /** @type {any} */ (number.tableOf(input, result, t));
        const sun = number.solarOf(input, day);
        out.note = [sun ? t('energy.n.solar.' + sun.state, { area: i18n.formatNumber(sun.area, { maximumFractionDigits: 0 }), limit: i18n.formatNumber(sun.limit), act: sun.act || '' }) : '', number.noteOf(input, result, t, (x, d) => (x === null ? '–' : i18n.formatNumber(x, { maximumFractionDigits: d }))),
          got && got.assumedWarm ? t('areas.m.assumed.warm', { n: i18n.formatNumber(got.assumedWarm) }) : '', got && got.unheated ? t('areas.m.unheated', { n: i18n.formatNumber(got.unheated) }) : ''].filter(Boolean).join(' ');
        return Object.assign(out, { rules: choice.stamp(['energy'], { energy: 'se-energy-bfs2026' }) });
      }
      /** Um against the rules, by part or by element. @param {any} ds @param {{by: string, rules: string, building: string}} o @returns {Promise<any>} */
      async function umOut(ds, o) {
        const energy = D.require('analysis/energy');
        const kase = await partCase(ds); const env = await partEnv(ds, await energy.envelopeOf(ds.id));
        const sum = energy.summary(env, o.rules, o.building, await bridges(ds), kase.id, await onDay(ds)); const extra = await partExtra(ds, env, sum);
        const out = /** @type {any} */ (energy.tableOf(env, sum, o.by === 'elements' ? 'elements' : 'parts', t)); const day = await onDay(ds); const held = choice.current('energy', day).set; if (held || !day) out.rules = choice.stamp(['energy'], energy.ruled() ? { energy: 'se-energy-' + o.rules } : day && held ? { energy: held.id } : {}); if (o.by !== 'elements') out.rows.push(...extra.rows);
        const num = (v, d) => (v === null ? '' : i18n.formatNumber(v, { maximumFractionDigits: d }));
        out.note = [t('energy.verdict.' + (sum.um !== null ? sum.verdict : /** @type {Record<string, string>} */ ({ incomplete: 'unknown', measured: 'measured.unknown' })[sum.verdict] || sum.verdict), { um: num(sum.um, 3), limit: num(sum.limit, 2), source: sum.source, building: t('energy.building.' + o.building), n: i18n.formatNumber(sum.withoutU + sum.withoutArea), missing: sum.missing.map((m) => t('energy.missing.' + m)).join(', ') }), extra.note,
          env.unknown ? t('energy.unknown', { n: i18n.formatNumber(env.unknown) }) : '', D.require('data/element-standing').goneText(env.gone), sum.verdict === 'empty' ? '' : !energy.ruled() ? t('energy.caveat.measured') : t(sum.bridges === null ? 'energy.caveat' : 'energy.caveat.bridges'), energy.basis(o.rules, t, day), countryWord(), kase.note].filter(Boolean).join(' ');
        return Object.assign(out, { empty: sum.verdict === 'empty', unknown: sum.withoutU + sum.withoutArea + (env.unknown || 0) });
      }
      const own = { values, refresh: options.refresh, redraw: options.redraw }; const frame = framePanel.create(own); const loss = lossPanel.create(own); const summer = summerPanel.create(own, loss); const envelope = envelopePanel.create(own, loss);
      /** The fields and the result of each view that rests on another country's rules. @type {Record<string, [(ds: any) => Promise<any[]>, (ds: any) => Promise<any>]>} */
      const by = { frame: [frame.frameFields, frame.frame], windows: [frame.windowFields, frame.windows], loss: [loss.lossFields, loss.lossOut], change: [loss.changeFields, loss.changeOut], summer: [summer.summerFields, summer.summerOut], transmission: [envelope.transmissionFields, envelope.transmissionOut], measures: [envelope.measureFields, envelope.measureOut], supply: [envelope.supplyFields, envelope.supplyOut] };
      /** A Danish holiday home is held to the parts alone (BR18 § 283 stk. 2). @param {string} view @param {any} ds */
      async function viewOut(view, ds) { const out = await by[view][1](ds); if (out) { out.rules = choice.stamp(['energy']); out.note = [out.note, choice.basis(choice.figures('energy'), 'energy', t)].join(' '); } const c = await partCase(ds); return out && c.id === 'cabin' && ['frame', 'windows', 'transmission'].includes(view) ? Object.assign(out, { note: [t('energy.case.exempt'), out.note].filter(Boolean).join(' ') }) : out; }
      return { fields, bridgeFields, bridges, partCase, partEnv, partExtra, compute, measure, values, onDay, viewFields: (/** @type {string} */ view, /** @type {any} */ ds) => by[view][0](ds), viewOut, umOut };
    }
    return { create, views: () => framePanel.views().concat(lossPanel.views(), summerPanel.views(), envelopePanel.views()), VIEWS: ['frame', 'windows', 'loss', 'change', 'summer', 'transmission', 'measures', 'supply'] };
  });
})();
