// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tools for a Swedish plan's own facts (P-2855), as Ändra uppgifterna has them (ui/bearbeta/plan-facts, plan-op-facts): name, status
 * and dates, a comprehensive plan's decision, the plan's documents, its quality and how its positions were determined. A tool checks what
 * the form checks and adds one step (plan_facts_set) to the change set of ai/plan-tools or ai/dp-tools. `COMPARE` tells a plan's other
 * files in the workspace apart by their stage and compares two of them (P-2859, data/plan-stages); it reads another dataset than the one
 * the person opened to the AI, so it is a command's (data/commands-places) and not the panel's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/plan-fact-tools', ['data/datasets', 'data/plan-exchange', 'data/op-model', 'data/op-catalog', 'data/plan-review', 'data/plan-stages'], (datasets, exchange, model, opCatalog, review, stages) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    const isDay = (/** @type {string} */ v) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(v + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };
    /** The code list beslutstyp of the national schema of detailed plans. */
    const DECISIONS = ['antagande av ny detaljplan', 'antagande om ändring', 'antagande om upphävande', 'beslut om avslut'];
    /** A fact: its name for the AI, the plan's own key, its label for the person, its sort and the words it may have. @typedef {{name: string, key: string, label: string, kind: string, words?: string[], group?: string, own?: string}} Fact */
    const fact = (/** @type {string} */ name, /** @type {string} */ key, /** @type {string} */ label, kind = 'text', /** @type {any} */ more = {}) => /** @type {Fact} */ (Object.assign({ name, key, label, kind }, more));
    const NOTE = fact('note', 'anteckning', 'plan.field.note'); const FORCE = fact('legal_force_date', 'datumLagakraft', 'plan.field.lagakraft', 'day');
    const COMMON = [fact('reference_number', 'diarienummer', 'plan.field.diarienummer'), FORCE, fact('adoption_date', 'datumAntagande', 'plan.field.antagande', 'day'), fact('started_date', 'datumPaborjat', 'plan.field.paborjat', 'day'), NOTE];
    const part = (/** @type {string} */ name, /** @type {string} */ group, /** @type {string} */ own, /** @type {string} */ label, kind = 'text', /** @type {any} */ more = {}) => fact(name, group + '.' + own, label, kind, Object.assign({ group, own }, more));
    const DETAILED = [fact('name', 'namn', 'plan.facts.name'), fact('designation', 'beteckning', 'plan.field.beteckning'), fact('purpose', 'syfte', 'plan.field.syfte'),
      fact('status', 'status', 'plan.field.status', 'word', { words: exchange.STATUSES }), fact('status_date', 'datumStatusforandring', 'plan.facts.status.date', 'day'), fact('implementation_months', 'genomforandetid', 'plan.field.genomforandetid', 'months'),
      fact('implementation_start', 'genomforandetidStartar', 'plan.facts.time.start', 'day'), fact('plan_type', 'typ', 'plan.field.typ', 'word', { words: exchange.PLAN_TYPES }), fact('decision_type', 'beslutstyp', 'plan.field.beslutstyp', 'word', { words: DECISIONS }),
      fact('decided_by', 'instans', 'plan.facts.body', 'word', { words: exchange.BODIES }), fact('reliability', 'anvandbarhet', 'plan.field.anvandbarhet', 'word', { words: exchange.RELIABILITY }), fact('reliability_note', 'beskrivningAnvandbarhet', 'plan.prop.beskrivningAnvandbarhet'),
      part('boundaries_corrected', 'kvalitet', 'korrigeradeGranser', 'plan.facts.quality.lines', 'yes'), part('planning_basis_checked', 'kvalitet', 'kontrolleratPlaneringsunderlag', 'plan.facts.quality.basis', 'yes'),
      part('digitising_level', 'kvalitet', 'digitaliseringsniva', 'plan.facts.quality.level', 'word', { words: exchange.LEVELS }), part('digitising_level_note', 'kvalitet', 'beskrivningNiva', 'plan.facts.quality.level.about'),
      part('position_method', 'lagesbestamning', 'metod', 'plan.facts.position.method', 'word', { words: Object.keys(exchange.METHODS) }), part('position_date', 'lagesbestamning', 'dag', 'plan.facts.position.day', 'day'),
      part('position_map_scale', 'lagesbestamning', 'kartskala', 'plan.facts.position.scale', 'number'), part('position_uncertainty', 'lagesbestamning', 'osakerhet', 'plan.facts.position.off', 'number')].concat(COMMON);
    const COMPREHENSIVE = [fact('status', 'status', 'plan.field.planhandelse', 'word', { list: 'Planhändelse' }), fact('status_date', 'datumPlanhandelse', 'plan.facts.planhandelse.date', 'day'), fact('decided_by', 'beslutandeOrganisation', 'plan.field.organisation'),
      fact('organisation_number', 'beslutandeOrgnr', 'plan.field.orgnr'), fact('decision_body', 'beslutsinstans', 'plan.field.instans'), fact('appealed_date', 'datumOverklagat', 'plan.field.overklagat', 'day'), fact('born_digital', 'digitaltUrsprung', 'plan.field.digitalt', 'yes'),
      fact('digitising_description', 'digitaliseringsbeskrivning', 'plan.field.digitalisering')].concat(COMMON);
    const ABROAD = [fact('status', 'status', 'plan.field.status'), FORCE, NOTE];
    const swedish = (/** @type {any} */ info) => !info.land || info.land === 'SE'; const whole = (/** @type {any} */ info) => info.slag === 'oversiktsplan';
    const factsOf = (/** @type {any} */ info) => (!swedish(info) ? ABROAD : whole(info) ? COMPREHENSIVE : DETAILED);
    const S = () => ({ type: ['string', 'null'] });
    const SAID = 'Only what the person or the plan\'s own documents say, never a guess: these facts follow the plan to the authorities.';
    const READS = [{ name: 'get_plan_facts', description: 'The plan\'s own facts, each with its value, its label in the app and the words it may have (allowed): name, status and dates, the decision, and for a Swedish plan its documents (a comprehensive plan\'s by kind of basis) and its decisions as read.', parameters: { type: 'object', properties: {} } }];
    const WRITES = [
      { name: 'set_plan_facts', description: 'Change the plan\'s own facts: facts is a list of {fact, value} with the names of get_plan_facts. A day is written 2026-12-23, yes and no as true and false, and "" removes a value. A detailed plan\'s new status needs status_date in the same step. ' + SAID,
        parameters: { type: 'object', properties: { facts: { type: 'array', items: { type: 'object', properties: { fact: { type: 'string' }, value: S() } } } } } },
      { name: 'set_plan_document', description: 'Add, change or remove one of the plan\'s documents. kind is, for a detailed plan, planbeskrivning, plankarta, beslutsprotokoll or övrigt, and for a comprehensive plan one of the kinds of basis that get_plan_facts lists; name is the document\'s name, link its web address (for a detailed plan also its UUID) and date its day, null to keep what it has. The document of the same kind and name is changed, or a detailed plan\'s only one of the first three kinds; else one is added. remove true takes it out of the list. ' + SAID,
        parameters: { type: 'object', properties: { kind: { type: 'string' }, name: { type: 'string' }, link: S(), date: S(), remove: { type: ['boolean', 'null'] } } } },
    ];
    const NAMES = new Set(WRITES.map((x) => x.name));
    const COMPARE = { name: 'compare_versions', description: 'The workspace\'s other files of the same Swedish plan (another stage or another version), each with its stage and day, and what differs from one of them: with is its dataset id or exact name, null to list them only. From the earlier to the later: provisions, or a comprehensive plan\'s areas, that were added, removed, changed (another value) or moved (the same words with other areas), with how many there are and their square metres, and the plan\'s facts that differ. It compares by what the plan says and not by the objects\' ids.', parameters: { type: 'object', properties: { with: S() } } };

    const wordsOf = async (/** @type {any} */ f, /** @type {any} */ info) => (f.list ? opCatalog.valuesOf(f.list, str(info.datumPaborjat)).catch(() => []) : f.words || []);
    const value = (/** @type {Fact} */ f, /** @type {any} */ info) => { const v = f.group ? (info[f.group] || {})[/** @type {string} */ (f.own)] : info[f.key]; return typeof v === 'boolean' ? v : str(v) || null; };
    /** The plan's facts with the change set's steps made on them. @param {any} info @param {{steps: any[]}} cs */
    const after = (info, cs) => cs.steps.filter((s) => s.op === 'plan_facts_set').reduce((out, s) => { for (const [k, v] of Object.entries(JSON.parse(s.params.facts))) if (v === null) delete out[k]; else out[k] = v; return out; }, Object.assign({}, info));
    /** The one of `list` that is meant whatever its case, or an error that names them. @param {string[]} list @param {string} v @param {string} what */
    function oneOf(list, v, what) { const hit = list.find((x) => x.toLowerCase() === v.toLowerCase()); if (!hit && list.length) throw new Error(`${what}: one of ${list.join(', ')}`); return hit || v; }

    /** The facts a call changes, checked as the form checks them. @param {string} id @param {any} info as the change set leaves it @param {any[]} list */
    async function changed(id, info, list) {
      if (!Array.isArray(list) || !list.length) throw new Error('facts: a list of {fact, value}');
      const all = factsOf(info); /** @type {Record<string, any>} */ const out = {}; const names = [];
      for (const x of list) {
        const f = all.find((y) => y.name === str(x && x.fact)); if (!f) throw new Error('fact: one of ' + all.map((y) => y.name).join(', '));
        let v = /** @type {any} */ (str(x.value)); const bad = (/** @type {string} */ how) => new Error(`${f.name}: ${how}`);
        if (v && f.kind === 'day' && !isDay(v)) throw bad('a day as 2026-12-23');
        if (v && f.kind === 'yes') { if (!/^(true|false)$/i.test(v)) throw bad('true or false'); v = /^true$/i.test(v); }
        if (v && f.kind === 'word') v = oneOf(await wordsOf(f, info), v, f.name);
        if (v && f.kind === 'number') { const n = Number(v.replace(',', '.')); if (!(n > 0)) throw bad('a number above 0'); v = f.own === 'kartskala' ? Math.round(n) : n; }
        if (f.group) out[f.group] = Object.assign({}, out[f.group] || info[f.group], { [/** @type {string} */ (f.own)]: v === '' ? undefined : v }); else out[f.key] = v === '' && f.kind === 'yes' ? null : v;
        names.push(f.name);
      }
      const now = (/** @type {string} */ k) => str(k in out ? out[k] : info[k]);
      if (all === DETAILED) {
        if (out.status && out.status.toLowerCase() !== str(info.status).toLowerCase() && !out.datumStatusforandring) throw new Error('status_date: the day the plan got its new status');
        const time = out.genomforandetid; if (time && !/^[1-9]\d{0,3}$/.test(time) && !(time === '-1' && now('typ') && now('typ') !== 'detaljplan')) throw new Error('implementation_months: a whole number of months, 60 for five years');
      }
      if (out.kvalitet) {
        const q = out.kvalitet; const any = Object.values(q).some((v) => v !== undefined && v !== ''); if (any && (typeof q.korrigeradeGranser !== 'boolean' || typeof q.kontrolleratPlaneringsunderlag !== 'boolean')) throw new Error('boundaries_corrected and planning_basis_checked: both have to be answered');
        const left = q.digitaliseringsniva === 'komplett' && str((info.kvalitet || {}).digitaliseringsniva) !== 'komplett' ? await review.left(id) : 0; if (left) throw new Error(`digitising_level: ${left} interpretations or areas of the plan are not reviewed by a person yet`);
        out.kvalitet = any ? exchange.quality(q) : null;
      }
      if (out.lagesbestamning) {
        const p = out.lagesbestamning; const any = Object.entries(p).some(([k, v]) => k !== 'transformation' && v !== undefined && v !== ''); if (any && !p.metod) throw new Error('position_method: needed with the other facts about the position');
        if (p.metod !== (info.lagesbestamning || {}).metod) delete p.transformation; out.lagesbestamning = any ? exchange.position(p) : null;
      }
      return { out, names };
    }
    /** The plan's documents with one added, changed or removed. @param {any} info @param {any} a */
    async function papers(info, a) {
      if (!swedish(info)) throw new Error('only a Swedish plan has documents here'); const name = str(a.name); const link = str(a.link); const date = str(a.date); const gone = a.remove === true;
      if (!name) throw new Error('name: the document\'s name'); if (date && !isDay(date)) throw new Error('date: a day as 2026-12-23');
      const same = (/** @type {string} */ x) => x.toLowerCase() === name.toLowerCase(); const none = () => new Error('name: the plan has no document of that kind and name');
      if (whole(info)) {
        const kinds = await opCatalog.valuesOf('Underlag', str(info.datumPaborjat)).catch(() => []); const list = model.underlagOf(info).map((u) => ({ typ: u.typ, dokument: u.dokument.slice() })); const typ = oneOf(kinds.concat(list.map((u) => u.typ)), str(a.kind), 'kind');
        if (!typ) throw new Error('kind: the kind of basis'); if (link && !model.uriOf(link)) throw new Error('link: a whole web address, https://…');
        let group = list.find((u) => model.fold(u.typ) === model.fold(typ)); const at = group ? group.dokument.findIndex((d) => same(model.labelOf(d))) : -1;
        if (gone) { if (!group || at < 0) throw none(); group.dokument.splice(at, 1); } else {
          if (!group) { group = { typ, dokument: [] }; list.push(group); } const doc = model.compact(Object.assign({}, group.dokument[at], { namn: name }, link ? { lank: link } : {}, date ? { tidsstampel: date } : {})); if (at < 0) group.dokument.push(doc); else group.dokument[at] = doc;
        }
        return { out: { underlag: list.filter((u) => u.dokument.length) }, kind: typ, was: at >= 0 };
      }
      const ROLES = [exchange.DESCRIPTION].concat(exchange.CONTENTS); const roll = oneOf(ROLES, str(a.kind) || '?', 'kind'); const ref = link ? exchange.reference(link) : null; if (link && !ref) throw new Error('link: a whole web address, https://…, or the document\'s UUID');
      const list = exchange.documents(info.handlingar); const own = exchange.descriptionOf(info); if (own && !list.some((d) => d.roll === exchange.DESCRIPTION)) list.unshift(own);
      const known = roll === 'övrigt' || gone ? list.findIndex((d) => d.roll === roll && same(str(d.namn))) : list.findIndex((d) => d.roll === roll); if (gone && known < 0) throw none();
      if (gone) list.splice(known, 1); else { const doc = Object.assign({}, list[known], { roll, namn: name }, link ? { lank: link } : {}, date ? { datum: date } : {}); if (known < 0) list.push(doc); else list[known] = doc; }
      return { out: Object.assign({ handlingar: exchange.documents(list) }, roll === exchange.DESCRIPTION ? { planbeskrivning: gone ? '' : name } : {}), kind: roll, was: known >= 0 };
    }

    /**
     * One write tool: the step for the change set, and what it answers. @param {{datasetId: string, steps: any[]}} cs @param {any} info the plan's facts @param {string} name @param {any} args
     * @returns {Promise<{step: any, answer: any}>}
     */
    async function write(cs, info, name, args) {
      const now = after(info, cs); const a = args || {}; const step = (/** @type {any} */ out, /** @type {any} */ note) => ({ op: 'plan_facts_set', params: { facts: JSON.stringify(out) }, note });
      if (name === 'set_plan_facts') { const { out, names } = await changed(cs.datasetId, now, a.facts); return { step: step(out, { kind: 'facts', labels: names.map((n) => /** @type {Fact} */ (factsOf(now).find((f) => f.name === n)).label) }), answer: { facts: names } }; }
      const { out, kind, was } = await papers(now, a); const what = a.remove === true ? 'removed' : was ? 'changed' : 'added';
      return { step: step(out, { kind: 'paper', what, name: str(a.name).slice(0, 80), type: kind }), answer: { kind, name: str(a.name), document: what } };
    }
    /** The step in the person's words. @param {any} s */
    const describe = (s) => { const n = s.note || {}; return n.kind === 'paper' ? t('plan.ai.step.paper.' + n.what, { name: n.name, type: n.type }) : t('plan.ai.step.facts', { fields: (n.labels || []).map((/** @type {string} */ k) => t(k)).join(', ') }); };

    /** The plan's own facts. @param {any} info */
    async function read(info) {
      const list = factsOf(info); const facts = [];
      for (const f of list) { const words = await wordsOf(f, info); facts.push(Object.assign({ fact: f.name, value: value(f, info), label: t(f.label) }, words.length ? { allowed: words } : {})); }
      const papersOf = !swedish(info) ? [] : whole(info) ? model.underlagOf(info).flatMap((u) => u.dokument.map((d) => ({ kind: u.typ, name: model.labelOf(d) || null, link: str(d.lank) || null, date: model.dayOf(d.tidsstampel) || null })))
        : (() => { const own = exchange.descriptionOf(info); const docs = exchange.documents(info.handlingar); return (own && !docs.some((d) => d.roll === exchange.DESCRIPTION) ? [own] : []).concat(docs).map((d) => ({ kind: d.roll, name: str(d.namn) || null, link: str(d.lank) || null, date: str(d.datum) || null })); })();
      return Object.assign({ stage: swedish(info) ? stages.stageOf(info) || null : null, facts, documents: papersOf.slice(0, 200) },
        whole(info) && swedish(info) ? { document_kinds: await opCatalog.valuesOf('Underlag', str(info.datumPaborjat)).catch(() => []), decisions: (Array.isArray(info.beslutslista) ? info.beslutslista : []).slice(0, 50).map((/** @type {any} */ d) => ({ organisation: str(d.organisation) || null, body: str(d.instans) || null, reference_number: str(d.diarienummer) || null, own: !!d.id && d.id === info.beslutId,
          events: (Array.isArray(d.handelse) ? d.handelse : []).map((/** @type {any} */ e) => ({ event: str(e.handelsetyp), date: str(e.datum).slice(0, 10) || null })) })) } : {});
    }
    /** What differs between two files of a plan. @param {string} id @param {any} args @param {(id: string) => boolean} [closed] those that whoever asks may not read */
    async function compare(id, args, closed) {
      const list = (await datasets.list()).filter((d) => !(closed && closed(d.id))); const ds = list.find((d) => d.id === id); const info = (await datasets.ensureOpen(id)).meta.plan || {}; const mine = Object.assign({}, ds, { plan: info });
      if (!swedish(info)) throw new Error('only the files of a Swedish plan are compared');
      const versions = stages.versionsOf(mine, list); const here = stages.stageOf(info); const day = stages.dayOf(info, here); const ref = str(args && args.with); const base = { dataset: id, stage: here || null, day: day || null, versions: versions.map((v) => ({ dataset: v.id, name: v.name, stage: v.stage || null, day: v.day || null })), compared: null };
      if (!ref) return base;
      const hits = list.filter((d) => d.id !== id && d.kind === 'plan' && !d.trashed && (d.id === ref || d.name === ref)); if (hits.length !== 1) throw new Error(hits.length ? 'with: several plans have that name; give the id' : 'with: no other plan of the workspace has that id or name');
      const theirs = (await datasets.ensureOpen(hits[0].id)).meta.plan || {}; if (!swedish(theirs) || whole(theirs) !== whole(info)) throw new Error('with: not the same kind of plan');
      const stage = stages.stageOf(theirs); const rank = (/** @type {string} */ s) => (s === stages.ENDED ? stages.STAGES.length : stages.STAGES.indexOf(s)); const first = rank(stage) !== rank(here) ? rank(stage) < rank(here) : stages.dayOf(theirs, stage) <= day;
      const [a, b] = await Promise.all([stages.rowsOf(id), stages.rowsOf(hits[0].id)]); const r = first ? stages.compare(b, a, info.slag) : stages.compare(a, b, info.slag); const [from, to] = first ? [theirs, info] : [info, theirs];
      const told = (/** @type {any} */ x) => ({ text: x.text, count: x.count, area_m2: x.area }); const two = (/** @type {any} */ x) => ({ from: told(x.from), to: told(x.to) }); const MOST = 100;
      const facts = factsOf(info).map((f) => ({ fact: f.name, from: value(f, from), to: value(f, to) })).filter((x) => x.from !== x.to);
      return Object.assign(base, { compared: { from: first ? hits[0].id : id, to: first ? id : hits[0].id, same_plan: stages.samePlan(info, theirs), same: r.same, facts, added_count: r.added.length, removed_count: r.removed.length, changed_count: r.changed.length, moved_count: r.moved.length,
        added: r.added.slice(0, MOST).map(told), removed: r.removed.slice(0, MOST).map(told), changed: r.changed.slice(0, MOST).map(two), moved: r.moved.slice(0, MOST).map(two) } });
    }
    return { READS, WRITES, COMPARE, has: (/** @type {string} */ name) => NAMES.has(name), write, describe, read, compare };
  });
})();
