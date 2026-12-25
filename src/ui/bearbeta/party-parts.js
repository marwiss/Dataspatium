// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ansvar per fackområde (P-86, B-176 a): a model divided into parts per discipline, each with the organisation that answers for it. The
 * disciplines are told from the elements' classes and names (analysis/clash-triage, as the clash check's), and an organisation given
 * for one becomes steps of assign_actor (an IfcActor with its role and an IfcRelAssignsToActor) in Ändringar, where they are previewed
 * and approved. An element that has a party of its own keeps it unless the person says that it changes hands. No person is named.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/party-parts', ['ui/base', 'ui/basic', 'ai/write-tools', 'ai/model-ops', 'data/datasets', 'data/model-parties'], (base, basic, writeTools, catalogue, datasets, parties) => {
    const { h, t, i18n } = base;
    const triage = () => D.require('analysis/clash-triage');
    /** The role each discipline's organisation starts with; any other can be chosen. */
    const ROLE = { str: 'STRUCTURALENGINEER', arc: 'ARCHITECT', drn: 'MECHANICALENGINEER', hvac: 'MECHANICALENGINEER', plu: 'MECHANICALENGINEER', mep: 'ENGINEER', fp: 'MECHANICALENGINEER', ele: 'ELECTRICALENGINEER' };
    const ROLES = writeTools.ROLES.filter((r) => r !== 'USERDEFINED');
    /** What is no part of anybody's work. */
    const NOT = new Set(['IfcOpeningElement', 'IfcVirtualElement', 'IfcAnnotation', 'IfcGrid']);
    /** Where the building is and its storeys: no elements, and the file's own party answers for them (G454). A room has its discipline. */
    const PLACE = /^Ifc(Project|Site|Building|BuildingStorey|Facility|FacilityPart|FacilityPartCommon|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart)$/;
    const text = (v) => String(v || '').trim();

    /**
     * The parts of a model per discipline, in the clash check's order, with the parties the elements have of their own.
     * @param {any} ds the model @param {Array<{id: number, typ: string, namn: string}>} elements
     * @returns {Array<{discipline: string, ids: number[], held: Map<string, number[]>}>} held: the elements by the party they have
     */
    function partsOf(ds, elements) {
      const { disciplineOf, DISCIPLINES } = triage();
      const own = new Map();
      for (const g of parties.groupsOf(ds)) if (g.kind === 'party') for (const id of g.ids) if (!own.has(Number(id))) own.set(Number(id), String(g.name));
      const parts = new Map(DISCIPLINES.map((d) => [d, { discipline: d, ids: /** @type {number[]} */ ([]), held: new Map() }]));
      for (const e of elements) {
        if (NOT.has(e.typ) || PLACE.test(e.typ)) continue;
        const part = /** @type {any} */ (parts.get(disciplineOf(e, ds.name))); const id = Number(e.id); const party = own.get(id);
        part.ids.push(id);
        if (party) { if (!part.held.has(party)) part.held.set(party, []); part.held.get(party).push(id); }
      }
      return Array.from(parts.values()).filter((p) => p.ids.length);
    }
    /**
     * The steps that give the parts their organisations: those that change hands leave their old party first.
     * @param {ReturnType<typeof partsOf>} parts @param {Record<string, {organization: string, role: string}>} given by discipline
     * @param {{replace?: boolean, whole?: string}} [o] replace: also elements with a party of their own; whole: the party the file is
     *   assigned to, which answers for what has none and needs no step
     * @returns {{steps: Array<{tool: string, args: any}>, kept: number, given: number}} kept: elements left with the party they have
     */
    function stepsFor(parts, given, o = {}) {
      const most = catalogue.LIMITS.max_ids; const steps = []; let kept = 0; let count = 0;
      const each = (ids, args) => { for (let i = 0; i < ids.length; i += most) steps.push({ tool: 'assign_actor', args: Object.assign({ ids: ids.slice(i, i + most), user_role: null }, args) }); };
      for (const p of parts) {
        const g = given[p.discipline]; const organization = text(g && g.organization);
        if (!organization) continue;
        const stays = new Set();
        for (const [party, ids] of p.held) {
          if (o.replace && party !== organization) { each(ids, { organization: party, role: null, remove: true }); continue; }
          for (const id of ids) stays.add(id);
          if (party !== organization) kept += ids.length;
        }
        const free = p.ids.filter((id) => !stays.has(id));
        // What the file's own party answers for already needs no word of it, unless it comes from another's hands.
        const ids = organization === text(o.whole) ? [] : free;
        each(ids, { organization, role: g.role || null, remove: null });
        count += free.length;
      }
      return { steps, kept, given: count };
    }
    /** The elements of a model, for partsOf. @param {string} id */
    async function elementsOf(id) {
      const r = await (await datasets.ensureOpen(id)).engine.exec('select id, typ, namn from data'); const covers = await D.require('analysis/clash-coverings').read(id);
      return ((r[0] && r[0].values) || []).map((x) => ({ id: Number(x[0]), typ: String(x[1] || ''), namn: String(x[2] || ''), covers: covers.get(Number(x[0])) }));
    }

    /**
     * The dialog: a row per discipline with its number of elements, who answers for it now, and the organisation and role to give.
     * @param {any} ctx shell context @param {any} ds the model's dataset @param {(steps: any[]) => boolean} add the steps to the change set
     * @returns {Promise<boolean>} whether steps were added
     */
    async function open(ctx, ds, add) {
      const parts = partsOf(ds, await elementsOf(ds.id)); const whole = parties.ownOf(ds); const n = i18n.formatNumber;
      const given = /** @type {Record<string, {organization: string, role: string}>} */ ({}); let replace = false;
      const wrong = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-party-parts-error': '' });
      const known = h('datalist', { id: 'dm-party-parts-known' }, parties.listOf([ds]).map((x) => h('option', { value: x.name })));
      const row = (p) => {
        const label = t('clash.discipline.' + p.discipline); const now = Array.from(p.held, ([name, ids]) => t('party.parts.has', { name, n: n(ids.length) }));
        const rest = p.ids.length - Array.from(p.held.values()).reduce((sum, x) => sum + x.length, 0);
        if (rest) now.push(whole ? t('party.parts.has', { name: whole, n: n(rest) }) : t('party.parts.none', { n: n(rest) }));
        const g = given[p.discipline] = { organization: '', role: ROLE[p.discipline] && ROLES.includes(ROLE[p.discipline]) ? ROLE[p.discipline] : '' };
        const org = /** @type {any} */ (h('dm-input', { label: t('party.organization'), inline: '', title: t('party.parts.organization.tip', { what: label }), 'data-party-parts-organization': p.discipline }));
        org.addEventListener('input', () => { g.organization = org.value; });
        return h('fieldset', { class: 'dm-stack-xs dm-field-rows', 'data-party-part': p.discipline, 'data-party-part-count': String(p.ids.length) }, h('legend', { text: `${label} (${n(p.ids.length)})` }),
          h('p', { class: 'dm-help dm-xs', text: now.join(' ') }),
          h('div', { class: 'dm-row-wrap' }, org, basic.select(t('party.role'), [{ value: '', label: t('party.role.none') }].concat(ROLES.map((r) => ({ value: r, label: t('party.role.' + r.toLowerCase()) }))), g.role, (v) => { g.role = v; }, { inline: '', 'data-party-parts-role': p.discipline })));
      };
      const change = /** @type {any} */ (h('dm-switch', { label: t('party.parts.replace'), title: t('party.parts.replace.tip'), 'data-party-parts-replace': '' }));
      change.addEventListener('change', () => { replace = !!change.checked; });
      const body = h('div', { class: 'dm-stack', 'data-party-parts': '' }, h('p', { class: 'dm-help', text: t('party.parts.lead') }), ...parts.map(row), parts.some((p) => p.held.size) ? change : null, known, wrong);
      for (;;) {
        const ok = await ctx.ui.dialog.open({ title: t('party.parts.title'), size: 'md', body,
          actions: [{ label: t('common.cancel'), value: false }, { label: t('model.batch.apply'), title: t('model.batch.apply.tip'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return false;
        const got = stepsFor(parts, given, { replace, whole });
        const why = !Object.values(given).some((g) => text(g.organization)) ? t('party.parts.err.none') : !got.steps.length ? t('party.parts.err.same') : got.steps.length > catalogue.LIMITS.max_steps ? t('party.parts.err.many', { n: n(catalogue.LIMITS.max_steps) }) : '';
        wrong.textContent = why; wrong.hidden = !why;
        if (why) continue;
        if (!add(got.steps)) return false;
        ctx.ui.toast.show([t('party.parts.added', { n: got.given }), got.kept ? t('party.parts.kept', { n: got.kept }) : ''].filter(Boolean).join(' '), { kind: 'ok' });
        return true;
      }
    }
    return { ROLE, partsOf, stepsFor, elementsOf, open };
  });
})();
