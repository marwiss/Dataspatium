// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialog with a plan's facts (`_meta.plan`), those nothing else in the app sets: a Swedish detailed plan's designation, case
 * number, purpose, status, dates, decision and genomförandetid (PBL 4 kap. 21 §), another plan's status and day of legal force (a
 * Swedish comprehensive plan's are in ui/bearbeta/plan-op-facts). The statuses are chosen among the values the
 * national specification Detaljplan 4.1 has, since a word of one's own stops the delivery
 * (DP-Krav-0006, OP-JSON-006); a word the plan already has stays to be chosen. What is changed is kept as a step in the plan's log
 * (data/plan-edit setFacts), so it can be undone. A new status of a detailed plan asks for the day it changed
 * (datumStatusforandring), since the old status's day no longer holds and the delivery carries it.
 *
 * Folded, what a delivery of a plan in force also asks for (data/plan-exchange, P-1099): the documents with their references, the
 * quality, and how the positions were determined.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-facts', ['ui/base', 'data/plan-edit', 'data/plan-exchange', 'ui/bearbeta/plan-op-facts', 'data/plan-review'], (base, planEdit, exchange, opFacts, review) => {
    const { h, t } = base;
    /** The code lists planstatus and beslutstyp of Lantmäteriet's schema detaljplan-4.1.json. */
    const STATUSES = exchange.STATUSES;
    const DECISIONS = Object.freeze(['antagande av ny detaljplan', 'antagande om ändring', 'antagande om upphävande', 'beslut om avslut']);
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const isDay = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return false; const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };

    /** The documents the form has fields for; the plan's others are kept as they are. */
    const PAPERS = Object.freeze(['planbeskrivning', 'plankarta', 'beslutsprotokoll']);
    /**
     * The folded groups of a Swedish detailed plan: its documents, its quality, how the positions were determined. Their fields are
     * `<group>.<name>` in `fields`. @param {any} info @param {Record<string, any>} fields @param {number} left what of a digitised plan nobody has reviewed
     * @returns {{groups: Array<{key: string, els: any[]}>, check: (valueOf: (key: string) => string) => Record<string, string>, facts: (valueOf: (key: string) => string) => Record<string, any>}}
     */
    function delivery(info, fields, left) {
      const papers = exchange.documents(info.handlingar);
      const description = exchange.descriptionOf(info);
      const paperOf = (roll) => (roll === exchange.DESCRIPTION ? description : papers.find((d) => d.roll === roll)) || {};
      const quality = exchange.quality(info.kvalitet) || {}; const place = exchange.position(info.lagesbestamning) || {};
      /** @type {Record<string, string>} */ const was = {};
      const field = (key, label, value, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label, 'data-plan-fact': key }, attrs)));
        was[key] = str(value); el.value = was[key]; fields[key] = el; return el;
      };
      const choice = (key, label, value, options, help) => {
        const el = /** @type {any} */ (h('dm-select', Object.assign({ label, 'data-plan-fact': key }, help ? { help } : {})));
        el.options = [{ value: '', label: t('plan.facts.none') }].concat(options);
        was[key] = str(value); el.value = was[key]; fields[key] = el; return el;
      };
      const yesNo = [{ value: 'true', label: t('common.yes') }, { value: 'false', label: t('common.no') }];
      const words = (list) => list.map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) }));
      const groups = [
        { key: 'papers', els: PAPERS.flatMap((roll) => [field(`${roll}.namn`, t('plan.facts.paper.' + roll), paperOf(roll).namn),
          field(`${roll}.lank`, t('plan.facts.paper.link'), paperOf(roll).lank, roll === PAPERS[0] ? { help: t('plan.facts.paper.link.help') } : {})]) },
        { key: 'quality', els: [choice('kvalitet.korrigeradeGranser', t('plan.facts.quality.lines'), quality.korrigeradeGranser, yesNo), choice('kvalitet.kontrolleratPlaneringsunderlag', t('plan.facts.quality.basis'), quality.kontrolleratPlaneringsunderlag, yesNo, t('plan.facts.quality.basis.help')),
          choice('kvalitet.digitaliseringsniva', t('plan.facts.quality.level'), quality.digitaliseringsniva, words(exchange.LEVELS)), field('kvalitet.beskrivningNiva', t('plan.facts.quality.level.about'), quality.beskrivningNiva)] },
        { key: 'position', els: [choice('lage.metod', t('plan.facts.position.method'), place.metod, Object.keys(exchange.METHODS).map((k) => ({ value: k, label: t('plan.facts.position.' + k) })), t('plan.facts.position.method.help')),
          field('lage.dag', t('plan.facts.position.day'), place.dag, { placeholder: t('plan.facts.date.placeholder') }), field('lage.kartskala', t('plan.facts.position.scale'), place.kartskala, { inputmode: 'numeric', help: t('plan.facts.position.scale.help') }),
          field('lage.osakerhet', t('plan.facts.position.off'), place.osakerhet === undefined ? '' : str(place.osakerhet).replace('.', ','), { inputmode: 'decimal', help: t('plan.facts.position.off.help') })] },
      ];
      const changedIn = (valueOf, prefix) => Object.keys(was).some((k) => k.startsWith(prefix) && valueOf(k) !== was[k].trim());
      return {
        groups,
        check(valueOf) {
          /** @type {Record<string, string>} */ const wrong = {};
          for (const roll of PAPERS) {
            const [name, link] = [valueOf(`${roll}.namn`), valueOf(`${roll}.lank`)];
            wrong[`${roll}.namn`] = link && !name ? t('plan.facts.err.paper.name') : '';
            wrong[`${roll}.lank`] = link && link !== str(was[`${roll}.lank`]).trim() && !exchange.reference(link) ? t('plan.facts.err.paper.link') : '';
          }
          const [lines, basis] = [valueOf('kvalitet.korrigeradeGranser'), valueOf('kvalitet.kontrolleratPlaneringsunderlag')];
          const any = lines || basis || valueOf('kvalitet.digitaliseringsniva') || valueOf('kvalitet.beskrivningNiva');
          wrong['kvalitet.korrigeradeGranser'] = any && !lines ? t('plan.facts.err.quality') : ''; wrong['kvalitet.kontrolleratPlaneringsunderlag'] = any && !basis ? t('plan.facts.err.quality') : '';
          // A plan is not complete while an interpretation or an area of it is a proposal.
          wrong['kvalitet.digitaliseringsniva'] = left && valueOf('kvalitet.digitaliseringsniva') === 'komplett' && was['kvalitet.digitaliseringsniva'] !== 'komplett' ? t('plan.facts.err.review', { n: left }) : '';
          const [day, scale, off] = [valueOf('lage.dag'), valueOf('lage.kartskala'), valueOf('lage.osakerhet')];
          wrong['lage.metod'] = !valueOf('lage.metod') && (day || scale || off) ? t('plan.facts.err.position') : '';
          wrong['lage.dag'] = day && !isDay(day) ? t('plan.facts.err.date') : '';
          wrong['lage.kartskala'] = scale && !/^[1-9]\d{0,6}$/.test(scale) ? t('plan.facts.err.scale') : '';
          wrong['lage.osakerhet'] = off && !(Number(off.replace(',', '.')) > 0) ? t('plan.facts.err.off') : '';
          return wrong;
        },
        facts(valueOf) {
          /** @type {Record<string, any>} */ const out = {};
          if (PAPERS.some((roll) => changedIn(valueOf, roll + '.'))) {
            const own = PAPERS.map((roll) => Object.assign({}, paperOf(roll), { roll, namn: valueOf(`${roll}.namn`), lank: valueOf(`${roll}.lank`) }));
            const firsts = PAPERS.map(paperOf);
            out.handlingar = exchange.documents(own.concat(papers.filter((d) => !firsts.includes(d))));
            if (valueOf('planbeskrivning.namn') !== str(info.planbeskrivning).trim()) out.planbeskrivning = valueOf('planbeskrivning.namn');
          }
          if (changedIn(valueOf, 'kvalitet.')) out.kvalitet = exchange.quality(Object.fromEntries(['korrigeradeGranser', 'kontrolleratPlaneringsunderlag', 'digitaliseringsniva', 'beskrivningNiva'].map((k) => [k, valueOf('kvalitet.' + k)])));
          if (changedIn(valueOf, 'lage.')) out.lagesbestamning = exchange.position({ metod: valueOf('lage.metod'), dag: valueOf('lage.dag'), kartskala: valueOf('lage.kartskala'), osakerhet: valueOf('lage.osakerhet'), transformation: valueOf('lage.metod') === place.metod ? place.transformation : undefined });
          return out;
        },
      };
    }

    /**
     * Open the dialog and keep what was changed. @param {any} ui the app's components
     * @param {{id: string, slag: string, info: any}} o @returns {Promise<boolean>} whether anything was changed
     */
    async function open(ui, o) {
      const info = o.info || {};
      const swedish = !info.land || info.land === 'SE';
      if (swedish && o.slag === 'oversiktsplan') return opFacts.open(ui, o);
      const dp = swedish && o.slag === 'detaljplan';
      /** @type {Record<string, any>} */ const fields = {};
      const add = (key, label, attrs = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t(label), 'data-plan-fact': key }, attrs)));
        el.value = str(info[key]); fields[key] = el; return el;
      };
      const pick = (key, label, values) => {
        const el = /** @type {any} */ (h('dm-select', { label: t(label), 'data-plan-fact': key }));
        const own = str(info[key]).trim();
        // The same word in another case is the list's own; another word stays among the choices.
        const same = values.find((v) => v.toLowerCase() === own.toLowerCase());
        el.options = [{ value: '', label: t('plan.facts.none') }].concat((own && !same ? [own] : []).concat(values).map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) })));
        el.value = same || own; fields[key] = el; return el;
      };
      const day = (key, label) => add(key, label, { placeholder: t('plan.facts.date.placeholder') });
      const more = (key, label, ...els) => /** @type {any} */ (h('details', { class: 'dm-more', 'data-plan-facts-more': key }, h('summary', { text: t(label) }), h('div', { class: 'dm-stack' }, ...els)));
      /** @type {any[]} */ let folded = []; let parts; /** @type {ReturnType<typeof delivery>|null} */ let extra = null;
      const note = () => add('anteckning', 'plan.field.note', { type: 'textarea', rows: '3' });
      if (dp) {
        parts = [add('namn', 'plan.facts.name'), add('beteckning', 'plan.field.beteckning'), add('diarienummer', 'plan.field.diarienummer'), add('syfte', 'plan.field.syfte', { type: 'textarea', rows: '3' }),
          pick('status', 'plan.field.status', STATUSES), day('datumStatusforandring', 'plan.facts.status.date'), day('datumLagakraft', 'plan.field.lagakraft'), add('genomforandetid', 'plan.field.genomforandetid', { inputmode: 'numeric', help: t('plan.facts.time.help') }), note()];
        // The day belongs to the status it was given with: another status empties it, the plan's own one brings it back.
        fields.status.addEventListener('change', () => {
          const own = str(info.datumStatusforandring); const el = fields.datumStatusforandring;
          if (moved()) { if (valueOf('datumStatusforandring') === own) el.value = ''; } else if (!valueOf('datumStatusforandring')) el.value = own;
        });
        extra = delivery(info, fields, await review.left(o.id));
        folded = [more('', 'plan.facts.group.decision', pick('typ', 'plan.field.typ', exchange.PLAN_TYPES), day('datumPaborjat', 'plan.field.paborjat'), pick('beslutstyp', 'plan.field.beslutstyp', DECISIONS), pick('instans', 'plan.facts.body', exchange.BODIES),
          day('datumAntagande', 'plan.field.antagande'), day('genomforandetidStartar', 'plan.facts.time.start'))].concat(extra.groups.map((g) => more(g.key, 'plan.facts.group.' + g.key, ...g.els,
          ...(g.key === 'quality' ? [pick('anvandbarhet', 'plan.field.anvandbarhet', exchange.RELIABILITY), add('beskrivningAnvandbarhet', 'plan.prop.beskrivningAnvandbarhet', { type: 'textarea', rows: '2' })] : []))));
      } else parts = [add('status', 'plan.field.status'), day('datumLagakraft', 'plan.field.lagakraft'), note()];
      const valueOf = (key) => str(fields[key].value).trim();
      const changed = (key) => valueOf(key) !== str(info[key]).trim();
      /** Another status than the plan's, not only its spelling. */
      const moved = () => valueOf('status').toLowerCase() !== str(info.status).trim().toLowerCase();
      // What the plan map and the export read as a day and a number is refused here, in the field, instead of left out there.
      const own = Object.keys(fields).filter((k) => !k.includes('.'));
      const check = () => {
        let ok = true; const others = extra ? extra.check(valueOf) : {};
        for (const [key, el] of Object.entries(fields)) {
          const v = valueOf(key);
          const wrong = key.includes('.') ? others[key] || '' : key === 'datumStatusforandring' && !v && moved() && valueOf('status') ? t('plan.facts.err.status.date') : !v || !changed(key) ? '' : /^datum|Startar$/.test(key) && !isDay(v) ? t('plan.facts.err.date') : key === 'genomforandetid' && !/^[1-9]\d{0,3}$/.test(v) && !(v === '-1' && valueOf('typ') && valueOf('typ') !== 'detaljplan') ? t('plan.facts.err.time') : '';
          if (key.includes('.') || /^datum|^genomforandetid/.test(key)) el.error = wrong;
          if (wrong) { ok = false; const at = folded.find((d) => d.contains(el)); if (at) at.open = true; }
        }
        return ok;
      };
      const ok = await ui.dialog.open({ title: t(dp ? 'plan.facts.edit' : 'plan.status.edit'), body: h('div', { class: 'dm-stack', 'data-plan-facts': '' }, ...parts, ...folded),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true, check }] });
      if (!ok) return false;
      const facts = Object.assign(Object.fromEntries(own.filter(changed).map((k) => [k, valueOf(k)])), extra ? extra.facts(valueOf) : {});
      if (!Object.keys(facts).length) return false;
      await planEdit.setFacts(o.id, facts);
      return true;
    }
    return { STATUSES, DECISIONS, open };
  });
})();
