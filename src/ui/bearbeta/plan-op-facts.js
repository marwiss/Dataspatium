// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the specification Översiktsplan 1.0 asks of a comprehensive plan and no drawing gives (data/op-model):
 *
 * - `open`: the dialog with the plan's facts (ui/bearbeta/plan-facts opens it): its plan event, its decision (who, when, case
 *   number) and its underlag as a list of documents with their kind, address and day; whether the plan was digital from the start and
 *   how it was digitised are under Fler alternativ. The choices are Boverket's ÖP catalogue's, a word the plan has stays to be chosen.
 *   What is changed is one step in the plan's log (data/plan-edit setFacts);
 * - `areaFields`: the fields of an area for its inspector (ui/bearbeta/plan-edit): its own plan event and day when they are not the
 *   plan's, whether it is to be replaced, and for a riksintresse whose object it is (the external reference).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-op-facts', ['ui/base', 'data/plan-edit', 'data/op-catalog', 'data/op-model'], (base, planEdit, opCatalog, model) => {
    const { h, t } = base;
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const isDay = (v) => { const d = model.dayOf(v); return !!d && d === v && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v; };
    const input = (label, value, attrs = {}) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t(label) }, attrs))); el.value = str(value); return el; };
    const day = (label, value, attrs = {}) => input(label, value, Object.assign({ placeholder: t('plan.facts.date.placeholder') }, attrs));
    /** A choice among `values` ([value, label] or a word), with "Inte angivet" first and a word of one's own kept. */
    function choice(label, value, values, attrs = {}, none = 'plan.facts.none') {
      const el = /** @type {any} */ (h('dm-select', Object.assign({ label: t(label) }, attrs)));
      fill(el, value, values, none);
      return el;
    }
    function fill(el, value, values, none = 'plan.facts.none') {
      const pairs = values.map((v) => (Array.isArray(v) ? v : [v, v])); const own = str(value);
      const same = pairs.find(([v]) => model.fold(v) === model.fold(own));
      el.options = [{ value: '', label: t(none) }].concat((own && !same ? [[own, own]] : []).concat(pairs).map(([v, l]) => ({ value: v, label: l })));
      el.value = same ? same[0] : own;
    }
    const valuesOf = (group, started) => opCatalog.valuesOf(group, started).catch((err) => { D.log('plan-op-facts', 'the catalogue could not be read', err); return []; });
    /** A field's words, with its error shown when it is no day. @returns {boolean} */
    const dayOk = (el) => { const v = str(el.value); el.error = !v || isDay(v) ? '' : t('plan.facts.err.date'); return !el.error; };

    /**
     * The underlag as rows to change: a row per document. @param {any} ui @param {any[]} underlag data/op-model underlagOf @param {string[]} kinds
     * @returns {{el: HTMLElement, value: () => any[], check: () => boolean}}
     */
    function underlagList(ui, underlag, kinds) {
      const box = h('div', { class: 'dm-stack-sm', 'data-plan-underlag': '' });
      /** @type {any[]} */ let rows = [];
      const add = (typ, doc) => {
        const row = { doc: doc || {}, typ: choice('plan.underlag.kind', typ, kinds, { 'data-plan-underlag-kind': '' }), namn: input('common.name', model.labelOf(doc || {}), { 'data-plan-underlag-name': '' }), lank: input('plan.underlag.link', (doc || {}).lank, { 'data-plan-underlag-link': '', placeholder: 'https://' }), dag: day('plan.underlag.day', doc ? model.dayOf(doc.tidsstampel) : D.require('ui/i18n').formatDate(), { 'data-plan-underlag-day': '' }), el: null };
        const gone = ui.button({ label: t('plan.underlag.remove'), icon: 'trash-2', size: 'sm', title: t('plan.underlag.remove.hint'), 'data-plan-underlag-remove': '', onClick: () => { rows = rows.filter((r) => r !== row); row.el.remove(); } });
        row.el = h('fieldset', { class: 'dm-stack-sm', 'data-plan-underlag-row': '' }, row.typ, row.namn, h('details', { class: 'dm-more' }, h('summary', { text: t('plan.underlag.more') }), h('div', { class: 'dm-stack-sm' }, row.lank, row.dag)), h('div', { class: 'dm-row-wrap' }, gone));
        rows.push(row); list.appendChild(row.el);
        return row;
      };
      const list = h('div', { class: 'dm-stack' });
      for (const u of underlag) for (const d of u.dokument.length ? u.dokument : [{}]) add(u.typ, d);
      box.append(list, h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plan.underlag.add'), icon: 'plus', size: 'sm', title: t('plan.underlag.add.hint'), 'data-plan-underlag-add': '', onClick: () => add('', null) })));
      return {
        el: box,
        check: () => rows.map((r) => {
          if (!str(r.typ.value) && !str(r.namn.value)) return true;
          r.namn.error = str(r.namn.value) ? '' : t('plan.underlag.err.name'); r.typ.error = str(r.typ.value) ? '' : t('plan.underlag.err.kind');
          const link = str(r.lank.value); r.lank.error = !link || model.uriOf(link) || link === str(r.doc.lank) ? '' : t('plan.underlag.err.link');
          const fine = dayOk(r.dag) && !r.lank.error;
          if (!fine) r.el.querySelector('details').open = true;
          return fine && !r.namn.error && !r.typ.error;
        }).every(Boolean),
        value: () => {
          const out = new Map();
          for (const r of rows) {
            const typ = str(r.typ.value); const namn = str(r.namn.value);
            if (!typ || !namn) continue;
            const dag = str(r.dag.value);
            const doc = Object.assign({}, r.doc, { namn, lank: str(r.lank.value), tidsstampel: dag === model.dayOf(r.doc.tidsstampel) ? str(r.doc.tidsstampel) : dag });
            if (!out.has(typ)) out.set(typ, { typ, dokument: [] });
            out.get(typ).dokument.push(model.compact(doc));
          }
          return Array.from(out.values());
        },
      };
    }

    /**
     * Open the dialog and keep what was changed. @param {any} ui the app's components @param {{id: string, info: any, missing?: string[]}} o `missing`: the facts asked for
     *   ('digitaltUrsprung', 'underlag'), whose sections are open and the first of which has the focus (G674)
     * @returns {Promise<boolean>} whether anything was changed
     */
    async function open(ui, o) {
      const info = o.info || {}; const started = str(info.datumPaborjat);
      const [events, kinds] = await Promise.all([valuesOf('Planhändelse', started), valuesOf('Underlag', started)]);
      const at = (key) => ({ 'data-plan-fact': key });
      const fields = {
        status: choice('plan.field.planhandelse', info.status, events, at('status')), datumPlanhandelse: day('plan.facts.planhandelse.date', info.datumPlanhandelse, at('datumPlanhandelse')),
        beslutandeOrganisation: input('plan.field.organisation', info.beslutandeOrganisation, Object.assign({ help: t('plan.facts.organisation.help') }, at('beslutandeOrganisation'))), diarienummer: input('plan.field.diarienummer', info.diarienummer, at('diarienummer')),
        datumAntagande: day('plan.field.antagande', info.datumAntagande, at('datumAntagande')), datumLagakraft: day('plan.field.lagakraft', info.datumLagakraft, at('datumLagakraft')),
        anteckning: input('plan.field.note', info.anteckning, Object.assign({ type: 'textarea', rows: '3' }, at('anteckning'))),
        digitaltUrsprung: choice('plan.field.digitalt', info.digitaltUrsprung === true ? 'ja' : info.digitaltUrsprung === false ? 'nej' : '', [['ja', t('common.yes')], ['nej', t('common.no')]], at('digitaltUrsprung')),
        digitaliseringsbeskrivning: input('plan.field.digitalisering', info.digitaliseringsbeskrivning, Object.assign({ type: 'textarea', rows: '3', help: t('plan.facts.digitalisering.help') }, at('digitaliseringsbeskrivning'))),
        datumPaborjat: day('plan.field.paborjat', info.datumPaborjat, at('datumPaborjat')), datumOverklagat: day('plan.field.overklagat', info.datumOverklagat, at('datumOverklagat')),
        beslutsinstans: choice('plan.field.instans', info.beslutsinstans, [[model.COUNCIL, model.COUNCIL.charAt(0).toUpperCase() + model.COUNCIL.slice(1)]], at('beslutsinstans')), beslutandeOrgnr: input('plan.field.orgnr', info.beslutandeOrgnr, at('beslutandeOrgnr')),
      };
      const was = Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, str(el.value)]));
      const had = model.underlagOf(info); const underlag = underlagList(ui, had, kinds); const hadText = JSON.stringify(underlag.value());
      const f = fields;
      const rest = /** @type {any} */ (h('details', { class: 'dm-more', 'data-plan-facts-more': '' }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-stack' }, f.digitaltUrsprung, f.digitaliseringsbeskrivning, f.datumPaborjat, f.beslutsinstans, f.beslutandeOrgnr, f.datumOverklagat)));
      const basis = /** @type {any} */ (h('details', { class: 'dm-more', 'data-plan-facts-underlag': '', open: had.length ? true : null }, h('summary', { text: t('plan.underlag.title') }), h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('plan.underlag.help') }), underlag.el)));
      const check = () => {
        const days = ['datumPlanhandelse', 'datumAntagande', 'datumLagakraft', 'datumPaborjat', 'datumOverklagat'].map((k) => (str(f[k].value) === was[k] ? true : dayOk(f[k])));
        if (!days[3] || !days[4]) rest.open = true;
        const list = underlag.check(); if (!list) basis.open = true;
        return days.every(Boolean) && list;
      };
      const body = h('div', { class: 'dm-stack', 'data-plan-facts': '' }, f.status, f.datumPlanhandelse, f.beslutandeOrganisation, f.diarienummer, f.datumAntagande, f.datumLagakraft, basis, f.anteckning, rest);
      const missing = o.missing || []; if (missing.includes('underlag')) basis.open = true; if (missing.some((k) => rest.querySelector(`[data-plan-fact="${k}"]`))) rest.open = true;
      const first = /** @type {any} */ (missing.length ? body.querySelector(missing[0] === 'underlag' ? '[data-plan-underlag-add]' : `[data-plan-fact="${missing[0]}"]`) : null);
      if (first) setTimeout(() => { if (!first.isConnected) return; const to = first.querySelector('select, input, textarea, button') || first; to.focus(); if (first.scrollIntoView) first.scrollIntoView({ block: 'center' }); }, 0);
      const ok = await ui.dialog.open({ title: t('plan.facts.edit'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true, check }] });
      if (!ok) return false;
      const facts = {};
      for (const [k, el] of Object.entries(fields)) { const v = str(el.value); if (v !== was[k]) facts[k] = k === 'digitaltUrsprung' ? (v ? v === 'ja' : null) : v; }
      const list = underlag.value(); if (JSON.stringify(list) !== hadText) facts.underlag = list;
      if (!Object.keys(facts).length) return false;
      await planEdit.setFacts(o.id, facts);
      return true;
    }

    /** The groups whose content is a riksintresse, which has the reference to its object at the responsible authority (OP-040). */
    const RIKSINTRESSEN = new Set(['riksintressen', 'riksintressenop']);
    const factsOf = (row) => { try { const e = JSON.parse(str(row.egenskaper) || '{}'); return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_err) { return {}; } };
    /**
     * An area's fields for its inspector, and what was changed in them for data/plan-edit editArea (throws on a day that is none).
     * @param {any} row @param {any} info the plan's facts @returns {{els: HTMLElement[], changed: () => Record<string, any>}}
     */
    function areaFields(row, info) {
      const facts = factsOf(row); const plan = info || {};
      const has = plan.status ? t('plan.area.event.plan', { event: String(plan.status) }) : t('plan.facts.none');
      const event = /** @type {any} */ (h('dm-select', { label: t('plan.field.planhandelse'), help: t('plan.area.event.help'), 'data-plan-area-event': '' }));
      const put = (values) => { const keep = event.options && event.options.length ? event.value : row.planhandelse; fill(event, keep, values); event.options = [{ value: '', label: has }].concat(event.options.slice(1)); event.value = event.options.some((x) => x.value === keep) ? keep : event.options.map((x) => x.value).find((v) => model.fold(v) === model.fold(keep)) || ''; };
      put([]);
      const first = { event: str(event.value) };
      valuesOf('Planhändelse', str(plan.datumPaborjat)).then((values) => { const untouched = str(event.value) === first.event; put(values); if (untouched) first.event = str(event.value); });
      const when = day('plan.facts.planhandelse.date', row.planhandelse_datum, { 'data-plan-area-event-day': '' });
      const replaced = choice('plan.prop.underErsattning', facts.underErsattning === true ? 'ja' : facts.underErsattning === false ? 'nej' : '', [['ja', t('common.yes')], ['nej', t('common.no')]], { help: t('plan.area.replaced.help'), 'data-plan-area-replaced': '' });
      // An older plan's area keeps the municipality's own heading and how sure its place is.
      const old = plan.digitaltUrsprung === false || !!facts.ursprungligRubrik || facts.lagesosakerhet !== undefined;
      const heading = input('plan.prop.ursprungligRubrik', facts.ursprungligRubrik, { help: t('plan.area.heading.help'), 'data-plan-area-heading': '' }); const sure = input('plan.prop.lagesosakerhet', facts.lagesosakerhet, { help: t('plan.area.sure.help'), inputmode: 'decimal', 'data-plan-area-sure': '' });
      const ri = RIKSINTRESSEN.has(str(row.tema));
      const refs = (Array.isArray(facts.externReferens) ? facts.externReferens : []).filter((e) => e && typeof e === 'object');
      const ref = refs[0] || (facts.riksintresse ? { identitet: str(facts.riksintresse) } : {});
      const riId = input('plan.prop.riksintresse', ref.identitet, { help: t('plan.area.ri.help'), 'data-plan-area-ri': '' });
      const riDay = day('plan.area.ri.day', model.dayOf(ref.tidsstampel), { 'data-plan-area-ri-day': '' });
      const riLink = input('plan.underlag.link', ref.lank, { placeholder: 'https://', 'data-plan-area-ri-link': '' });
      const was = { when: str(when.value), replaced: str(replaced.value), riId: str(riId.value), riDay: str(riDay.value), riLink: str(riLink.value), heading: str(heading.value), sure: str(sure.value) };
      return {
        els: [event, when, replaced].concat(old ? [heading, sure] : [], ri ? [riId, riDay, riLink] : []),
        changed() {
          const out = {};
          for (const [el, old] of [[when, was.when], [riDay, was.riDay]]) if (str(el.value) !== old && !dayOk(el)) throw new Error(t('plan.facts.err.date'));
          if (str(event.value) !== first.event) out.planhandelse = str(event.value);
          if (str(when.value) !== was.when) out.planhandelse_datum = str(when.value);
          const next = Object.assign({}, facts); let moved = false;
          if (str(replaced.value) !== was.replaced) { moved = true; if (replaced.value) next.underErsattning = replaced.value === 'ja'; else delete next.underErsattning; }
          if (old && str(heading.value) !== was.heading) { moved = true; if (str(heading.value)) next.ursprungligRubrik = str(heading.value); else delete next.ursprungligRubrik; }
          if (old && str(sure.value) !== was.sure) { const v = Number(str(sure.value).replace(',', '.')); if (str(sure.value) && !(v > 0)) throw new Error(t('plan.area.err.sure')); moved = true; if (v > 0) next.lagesosakerhet = v; else delete next.lagesosakerhet; }
          if (ri && (str(riId.value) !== was.riId || str(riDay.value) !== was.riDay || str(riLink.value) !== was.riLink)) {
            moved = true;
            const id = str(riId.value); const link = str(riLink.value);
            if (link && !model.uriOf(link)) throw new Error(t('plan.underlag.err.link'));
            if (id) {
              next.riksintresse = id;
              next.externReferens = [model.compact(Object.assign({}, ref, { identitet: id, producentensIdentitet: id === was.riId ? ref.producentensIdentitet : id, tidsstampel: str(riDay.value) === was.riDay ? ref.tidsstampel : str(riDay.value), avser: str(ref.avser) || 'Riksintresse', lank: link }))].concat(refs.slice(1));
            } else { delete next.riksintresse; if (refs.length > 1) next.externReferens = refs.slice(1); else delete next.externReferens; }
          }
          if (moved) out.egenskaper = Object.keys(next).length ? JSON.stringify(next) : '';
          return out;
        },
      };
    }
    return { open, areaFields, underlagList };
  });
})();
