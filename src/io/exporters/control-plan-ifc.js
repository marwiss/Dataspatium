// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's control plan in IFC (PLAN 28.8, B-126, KPL-15 and KPL-16; underlag/kontrollplan-plan.md 3.3): written into a copy of the
 * model's IFC file, and read back from one, so that the plan, its points, controls and results can go between the parties as a new
 * version of the model through OpenCDE, on IFC's own places.
 * - The plan is an IfcWorkPlan (PLANNED, ObjectType ControlPlan) that aggregates an IfcWorkSchedule, declared to the IfcProject; its
 *   start and end the project's. The permit (case number, action) is an IfcPermit (BUILDING) that controls the plan.
 * - The organisation are IfcActors assigned to the plan (IfcRelAssignsToActor) with their role as IfcActorRole: an IfcPerson
 *   (initials as Identification, the name as given and family names, telephone and e-mail as IfcTelecomAddress), with the company
 *   as IfcOrganization in an IfcPersonAndOrganization.
 * - Each row is an IfcTask: a control point INSPECTION, or TESTING when it is checked by test or pressure test (IFC4: USERDEFINED
 *   with the word in ObjectType); a site visit an ATTENDANCE milestone; a notice a milestone; a deviation a task nested in its
 *   point. Name the title; Description the requirement (a deviation's: what is to be done); LongDescription the requirement's text;
 *   Status and WorkMethod the row's status and method in fixed English words; Identification the row's number; TaskTime the due
 *   date. The rows of a stage are nested in a summary task with the stage's name, which the schedule controls.
 * - Who does it: IfcRelAssignsToActor with the actor and the row's role, Description the words the plan has. The elements:
 *   IfcRelAssignsToProcess. The property requirements of PBL 8 kap. 4 §: IfcClassificationReference. The requirement from the
 *   statute book: IfcDocumentReference with IfcDocumentInformation (the regulation, in force from, last changed). The basis, the
 *   documentation to be made and the IDS specification: IfcDocumentReference. The waste fraction: its code from the list of waste as
 *   IfcClassificationReference, and the planned mass as the BaseQuantity (IfcQuantityWeight) of an IfcConstructionMaterialResource
 *   (ObjectType Waste) assigned to the task: the standard keeps a task's quantities on its resources. A requirement the rule
 *   library has as a number (data/rule-library: the same regulation
 *   and section) is also an IfcObjective (CODECOMPLIANCE, HARD) with the limit as an IfcMetric (LESSTHANOREQUALTO a maximum,
 *   GREATERTHANOREQUALTO a minimum; a slope as IfcRatioMeasure, a length in metres as IfcMeasureWithUnit), associated with the
 *   tasks through IfcRelAssociatesConstraint: one objective per rule, Name the section, Description the section's words.
 * - Each verification is an IfcApproval on its task: Identifier its guid, Status the result, TimeOfApproval the day, Qualifier the
 *   method, Description the note, GivingApproval who; the measured value an IfcMetric (IfcResourceConstraintRelationship), with its
 *   unit as IfcContextDependentUnit; each attachment an IfcDocumentReference (its guid, name, type and SHA-256; the bytes go as a
 *   document of their own) through IfcExternalReferenceRelationship.
 * - Each IfcDocumentInformation, the regulations and the attachments, is also associated with the IfcProject (IfcRelAssociatesDocument named
 *   ControlPlan), where other programs list a file's documents (P-2668; ifcopenshell.api.document writes them so, and Bonsai shows no others).
 * - The day of the technical consultation is an IfcEvent (INTERMEDIATEEVENT, ObjectType TechnicalConsultation) that the schedule
 *   controls, the day the ScheduleDate of its IfcEventTime. The day of the application is one too (STARTEVENT, ObjectType
 *   PermitApplication), the day the ActualDate.
 * - The property is Pset_LandRegistration.LandID on the file's IfcSite, the standard's place for it, when the file has one site and
 *   the model does not say it itself; the relationship's Name (ControlPlan) says that the set came with the plan.
 * - The risk assessment is an IfcObjective on the plan per property requirement: Name the point of PBL 8 kap. 4 §, UserDefinedGrade
 *   Critical or Not critical, Description why, CreationTime the day.
 * - An actor's certificate is an IfcDocumentReference on the IfcActor; what they designed a role of the person's own (IfcPerson.Roles,
 *   Designer) with the words as its Description.
 * - No property sets of the app's own (P-377, F667). Files written before that have them (SE-Dataspatium-KPL_*), and are still read.
 * - Every GlobalId is made from what it stands for (data/ifc-step globalIdOf: a task's is its row's BCF guid compressed), so that two
 *   exports can be compared and merged, and so that reading back finds the rows again (F526 a).
 * The new entities go just before the DATA section's ENDSEC, after the file's highest STEP id; the model's dataset is untouched. A
 * file that already holds a control plan gets the new one in its place (KPL-17): the old plan's entities are taken out, and an
 * entity with a GlobalId the old plan had keeps its STEP id, so that what refers to it from outside the plan still does; what
 * something outside refers to and the new plan lacks stays.
 * IFC2X3 is refused (its IfcTask has another form). Asks nothing, fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/control-plan-ifc', ['data/control-plan', 'data/ifc-step', 'data/model', 'data/datasets', 'data/rule-library', 'data/waste-codes'], (controlPlan, ifcStep, model, datasets, rules, wasteCodes) => {
    const t = (key, vars) => D.t(key, vars);
    /** The short name of a point's waste: its fraction when the code covers the whole of it, a material the app proposes a code for, else the code's own text. @param {any} w */
    const wasteName = (w) => {
      if (w.code === wasteCodes.WHOLE[w.fraction]) return t('inventory.fraction.' + w.fraction);
      const key = 'controlplan.waste.code.' + w.code.replace(/ /g, '');
      return D.require('ui/i18n').has(key) ? t(key) : wasteCodes.textOf(w.code, D.require('ui/i18n').language());
    };
    /** The methods that make a control point a test rather than an inspection. */
    const TESTS = new Set(['test', 'pressure']);
    /** A row's status and a verification's result in IFC, in fixed words that read back. */
    const STATUS_IFC = { open: 'Open', done: 'Approved', deviation: 'Deviation', fixed: 'Corrected', void: 'Cancelled' };
    const RESULT_IFC = { pass: 'Approved', fail: 'Not approved', held: 'Carried out' };
    /** The roles of the organisation as IfcRoleEnum, or USERDEFINED with a word of the app's own. */
    const ROLE_IFC = { client: ['CLIENT', ''], contractor: ['CONTRACTOR', ''], ka: ['USERDEFINED', 'ControllingOfficial'], designer: ['USERDEFINED', 'Designer'], expert: ['USERDEFINED', 'Expert'],
      ventilation: ['USERDEFINED', 'VentilationInspector'], body: ['USERDEFINED', 'CertificationBody'], assessor: ['USERDEFINED', 'Assessor'] };
    /** The property sets of the app's own that files written before P-377 have: read, never written. */
    const PSET = { plan: 'SE-Dataspatium-KPL_Plan', risk: 'SE-Dataspatium-KPL_Risk', actor: 'SE-Dataspatium-KPL_Actor', point: 'SE-Dataspatium-KPL_Point', waste: 'SE-Dataspatium-KPL_Waste' };
    /** The classifications: the property requirements of the planning and building act, and the waste codes of the waste ordinance. */
    const PBL = { source: 'Sveriges riksdag', edition: 'SFS 2010:900', name: 'PBL 8 kap. 4 §', location: 'https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/plan-och-bygglag-2010900_sfs-2010-900/' };
    const WASTE = { source: 'Sveriges riksdag', edition: 'SFS 2020:614', name: 'Avfallsförordningen bilaga 3', location: 'https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/avfallsforordning-2020614_sfs-2020-614/' };
    /** What a document reference on a task is, as its relationship's Name. */
    const DOCS = { requirement: 'Requirement', basis: 'Basis', ids: 'IDS', documentation: 'Documentation' };
    /** What a document reference on an actor is, likewise. */
    const CERTIFICATE = 'Certificate';
    /** What the events of the technical consultation and of the application are, as their ObjectType. */
    const CONSULTATION = 'TechnicalConsultation';
    const APPLICATION = 'PermitApplication';
    /** What the resource with the planned mass of waste is, as its ObjectType. */
    const WASTE_RESOURCE = 'Waste';
    /** The grade of a property requirement in the risk assessment. */
    const GRADE = { critical: 'Critical', not: 'Not critical' };
    const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));

    /** A date or date and time as IfcDateTime (YYYY-MM-DDThh:mm:ss), or null. @param {any} v */
    function dateTime(v) {
      const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?)?/.exec(String(v || '').trim());
      return m ? `${m[1]}T${m[2] || '00:00'}:${m[3] || '00'}` : null;
    }
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
    /** IfcTask's PredefinedType and ObjectType for a row, in the file's schema. @param {any} p @param {boolean} x3 */
    function typeOf(p, x3) {
      const word = p.kind === 'visit' ? 'ATTENDANCE' : p.kind === 'point' ? (TESTS.has(p.method) ? 'TESTING' : 'INSPECTION') : '';
      if (word === 'ATTENDANCE' || (word && x3)) return { predefined: `.${word}.`, objectType: null };
      return { predefined: '.USERDEFINED.', objectType: word || (p.kind === 'notice' ? 'NOTICE' : 'DEVIATION') };
    }

    /**
     * A copy of an IFC file with a control plan in it.
     * @param {Uint8Array} bytes the model's IFC file
     * @param {{schema: string, maxId: number, project: number|null, found: Object<string, number>, site?: number|null}} anchors as data/ifc-step anchors gives them
     * @param {any[]} points the rows of the plan, as data/control-plan list gives them
     * @param {{name?: string, now?: Date, key?: string, info?: any, hashes?: Object<string, string>, replace?: any, planGuid?: string}} [options]
     *   the plan's name, the time of the export, what names the plan's own GlobalIds (the model dataset's id: the same plan gives the
     *   same GlobalIds in every export, F526 a), the project, organisation and risk assessment (data/control-plan info), the SHA-256
     *   of the attachments by guid, the plan already in the file (data/ifc-step controlPlan `owned`) and its GlobalId, to keep
     * @returns {{bytes: Uint8Array, tasks: number, approvals: number, assigned: number, actors: number, objectives: number}}
     */
    function build(bytes, anchors, points, options = {}) {
      if (!/^IFC4/.test(anchors.schema)) throw new Error(t('controlplan.ifc.err.schema', { schema: anchors.schema || '?' }));
      if (!anchors.project) throw new Error(t('controlplan.ifc.err.project'));
      const x3 = /^IFC4X3/.test(anchors.schema);
      const str = (v, max = 255) => ifcStep.stepString(v, max);
      const opt = (v, max = 255) => (v === null || v === undefined || String(v).trim() === '' ? '$' : str(v, max));
      const own = options.key || 'control-plan';
      const gid = (key) => `'${ifcStep.globalIdOf(key)}'`;
      const refs = (ids) => `(${ids.map((i) => '#' + i).join(',')})`;
      let next = Math.max(0, Number(anchors.maxId) || 0) + 1;
      const lines = [];
      // An entity whose GlobalId the plan in the file had keeps that entity's STEP id.
      const reuse = (options.replace && options.replace.ids) || {};
      const emitted = new Set();
      const add = (body) => {
        const g = (/^[A-Z0-9]+\('([0-9A-Za-z_$]{22})'/.exec(body) || [])[1];
        let id;
        if (g && reuse[g] !== undefined && !emitted.has(g)) id = reuse[g]; else id = next++;
        if (g) emitted.add(g);
        lines.push(`#${id}=${body};`);
        return id;
      };
      const once = new Map();
      const shared = (key, body) => { if (!once.has(key)) once.set(key, add(body)); return once.get(key); };
      const info = options.info || {};
      const project = info.project || {};
      const now = dateTime((options.now || new Date()).toISOString()) || '';
      const rows = points.filter(Boolean);
      const dues = rows.filter((p) => p.status !== 'void').map((p) => dateTime(p.due)).filter(Boolean).sort();
      // The plan says only what the person has said: IFC wants a StartTime, so a plan without a start has the time it was written, as its
      // CreationDate, which the reader takes as no start (data/ifc-step controlPlan, G729). The schedule spans its own rows.
      const said = { start: dateTime(project.start) || now, finish: dateTime(project.end) };
      const start = dateTime(project.start) || dues[0] || now;
      const finish = said.finish || dues[dues.length - 1] || null;

      // The plan, its schedule, its permit.
      const name = options.name || t('controlplan.ifc.plan');
      const plan = add(`IFCWORKPLAN(${options.planGuid ? `'${options.planGuid}'` : gid(own + ':plan')},$,${str(name)},$,'ControlPlan',$,'${now}',$,${str(t('controlplan.ifc.purpose'))},$,$,'${said.start}',${said.finish ? `'${said.finish}'` : '$'},.PLANNED.)`);
      const schedule = add(`IFCWORKSCHEDULE(${gid(own + ':schedule')},$,${str(name)},$,$,$,'${now}',$,$,$,$,'${start}',${finish ? `'${finish}'` : '$'},.PLANNED.)`);
      add(`IFCRELAGGREGATES(${gid(own + ':aggregates')},$,$,$,#${plan},(#${schedule}))`);
      add(`IFCRELDECLARES(${gid(own + ':declares')},$,$,$,#${anchors.project},(#${plan}))`);
      // The property on the site; not when the model says it itself, for an object has a property set once.
      if (anchors.site && String(project.property || '').trim()) {
        const set = add(`IFCPROPERTYSET(${gid(own + ':land')},$,'Pset_LandRegistration',$,(#${add(`IFCPROPERTYSINGLEVALUE('LandID',$,IFCIDENTIFIER(${str(project.property)}),$)`)}))`);
        add(`IFCRELDEFINESBYPROPERTIES(${gid(own + ':land:defines')},$,'ControlPlan',$,(#${anchors.site}),#${set})`);
      }
      if (String(project.caseNumber || '').trim() || String(project.action || '').trim()) {
        const permit = add(`IFCPERMIT(${gid(own + ':permit')},$,${opt(project.action)},$,$,${opt(project.caseNumber)},.BUILDING.,$,$)`);
        add(`IFCRELASSIGNSTOCONTROL(${gid(own + ':permit:control')},$,$,$,(#${plan}),$,#${permit})`);
      }
      // The committee's adoption of the plan (in the start notice, PBL 10 kap. 23-24 §§) as an IfcApproval on the plan: the decision's
      // number (else the case number), the day and the committee as the giver (KPL-18).
      const adopted = dateTime(project.adopted);
      if (adopted) {
        const committee = String(project.committee || '').trim() ? add(`IFCORGANIZATION($,${str(project.committee)},$,$,$)`) : 0;
        const approval = add(`IFCAPPROVAL(${opt(project.decision || project.caseNumber, 255)},${str(t('controlplan.ifc.adopted'))},$,'${adopted}','Approved',$,$,$,${committee ? '#' + committee : '$'})`);
        add(`IFCRELASSOCIATESAPPROVAL(${gid(own + ':adopted')},$,$,$,(#${plan}),#${approval})`);
      }
      const risk = info.risk || {};
      for (const n of controlPlan.PROPERTIES.filter((x) => risk[x])) {
        const at = dateTime(risk[n].at);
        const graded = add(`IFCOBJECTIVE(${str(`${PBL.name} ${n}`)},${opt(risk[n].reason, 4000)},.USERDEFINED.,${str(PBL.edition)},$,${at ? `'${at}'` : '$'},${str(risk[n].critical ? GRADE.critical : GRADE.not)},$,$,.CODECOMPLIANCE.,$)`);
        add(`IFCRELASSOCIATESCONSTRAINT(${gid(`${own}:risk:${n}`)},$,$,$,(#${plan}),$,#${graded})`);
      }

      const document = (key, rel, target, body) => add(`IFCRELASSOCIATESDOCUMENT(${gid(key)},$,${str(rel)},$,(#${target}),#${add(body)})`);
      /** A document of the project, by the key its relationship's GlobalId is made from. */
      const known = (key, body) => shared('document:' + key, body) && shared('document:' + key + ':rel', `IFCRELASSOCIATESDOCUMENT(${gid(`${own}:document:${key}`)},$,'ControlPlan',$,(#${anchors.project}),#${once.get('document:' + key)})`) && once.get('document:' + key);
      // The organisation, and the parties a row or a verification names that are not in it.
      const roleOf = (key) => {
        const r = ROLE_IFC[key];
        return r ? shared('role:' + key, `IFCACTORROLE(.${r[0]}.,${r[1] ? str(r[1]) : '$'},$)`) : null;
      };
      const parties = new Map();
      const keyOf = (v) => String(v || '').trim().toLowerCase();
      let actors = 0;
      (info.organisation || []).forEach((x) => {
        const words = String(x.name || '').trim().split(/\s+/).filter(Boolean);
        const family = words.length ? words.pop() : String(x.initials || '');
        const tel = x.phone || x.email ? add(`IFCTELECOMADDRESS($,$,$,${x.phone ? `(${str(x.phone, 60)})` : '$'},$,$,${x.email ? `(${str(x.email)})` : '$'},$,$)`) : null;
        const designs = String(x.designed || '').trim() ? add(`IFCACTORROLE(.${ROLE_IFC.designer[0]}.,${str(ROLE_IFC.designer[1])},${str(x.designed, 4000)})`) : null;
        const person = add(`IFCPERSON(${opt(x.initials, 20)},${opt(family)},${opt(words.join(' '))},$,$,$,${designs ? `(#${designs})` : '$'},${tel ? `(#${tel})` : '$'})`);
        const party = x.company ? add(`IFCPERSONANDORGANIZATION(#${person},${'#' + add(`IFCORGANIZATION($,${str(x.company)},$,$,$)`)},$)`) : person;
        let key = `${own}:actor:${x.role}:${x.initials || x.name}`;
        while (once.has('actor:' + key)) key += '+';
        const actor = shared('actor:' + key, `IFCACTOR(${gid(key)},$,${opt(x.name || x.initials)},$,$,#${party})`);
        const role = roleOf(x.role);
        add(`IFCRELASSIGNSTOACTOR(${gid(key + ':plan')},$,$,$,(#${plan}),$,#${actor},${role ? '#' + role : '$'})`);
        if (String(x.certificate || '').trim()) document(key + ':certificate', CERTIFICATE, actor, `IFCDOCUMENTREFERENCE($,$,${str(x.certificate)},$,$)`);
        const found = { actor, party, role: x.role };
        for (const k of [keyOf(x.initials), keyOf(x.name)]) if (k && !parties.has(k)) parties.set(k, found);
        actors++;
      });
      const partyOf = (who) => {
        const k = keyOf(who);
        if (!k) return null;
        if (!parties.has(k)) {
          const person = add(`IFCPERSON(${str(who)},${str(who)},$,$,$,$,$,$)`);
          parties.set(k, { actor: add(`IFCACTOR(${gid(`${own}:who:${k}`)},$,${str(who)},$,$,#${person})`), party: person, role: '' });
        }
        return parties.get(k);
      };
      const byRole = (role) => {
        for (const p of parties.values()) if (p.role === role) return p;
        const party = add(`IFCORGANIZATION($,${str(ROLE_IFC[role][1] || ROLE_IFC[role][0])},$,$,$)`);
        const found = { actor: add(`IFCACTOR(${gid(`${own}:role:${role}`)},$,${str(t('controlplan.role.' + role))},$,$,#${party})`), party, role };
        parties.set('role:' + role, found);
        return found;
      };

      // The classifications and the documents, made when first needed.
      const system = (s) => shared('system:' + s.name, `IFCCLASSIFICATION(${str(s.source)},${str(s.edition)},$,${str(s.name)},$,${str(s.location)},$)`);
      const classified = new Map();
      const classify = (s, code, words, task) => {
        const ref = shared(`class:${s.name}:${code}`, `IFCCLASSIFICATIONREFERENCE($,${str(code)},${opt(words)},#${system(s)},$,$)`);
        if (!classified.has(ref)) classified.set(ref, { key: `${own}:class:${s.name}:${code}`, tasks: [] });
        classified.get(ref).tasks.push(task);
      };
      const kg = () => shared('kg', 'IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.)');
      // A requirement with a number in the rule library, as an objective the tasks resting on it share (not one with an "unless" or
      // a "when", such as the lifts, which a metric cannot say).
      const real = (x) => { const v = String(Number(x)).toUpperCase(); return v.includes('.') ? v : v.replace(/^(-?\d+)/, '$1.'); };
      const objectives = new Map();
      const objective = (rule, task) => {
        if (!objectives.has(rule.id)) {
          const max = rule.max !== undefined;
          const limit = max ? rule.max : rule.min;
          const data = rule.unit === 'm' ? `#${add(`IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(${real(limit)}),#${shared('metre', 'IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')})`)}` : `IFCRATIOMEASURE(${real(limit)})`;
          const grade = rule.advice ? 'ADVISORY' : 'HARD'; // advice and guidance: another solution may do
          const metric = add(`IFCMETRIC(${str(rule.id)},$,.${grade}.,$,$,$,$,.${max ? 'LESSTHANOREQUALTO' : 'GREATERTHANOREQUALTO'}.,$,${data},$)`);
          const id = add(`IFCOBJECTIVE(${str(rules.reference(rule))},${opt(rule.quote)},.${grade}.,${str(rule.regulation.forfattning)},$,$,$,(#${metric}),$,.CODECOMPLIANCE.,$)`);
          objectives.set(rule.id, { id, tasks: [] });
        }
        objectives.get(rule.id).tasks.push(task);
      };
      const unitOf = (u) => shared('unit:' + u, `IFCCONTEXTDEPENDENTUNIT(#${shared('dimensions', 'IFCDIMENSIONALEXPONENTS(0,0,0,0,0,0,0)')},.USERDEFINED.,${str(u, 40)})`);
      const numeric = (v) => /^-?\d+(\.\d+)?$/.test(v) && String(Number(v)) === v;

      // The rows.
      let approvals = 0; let assigned = 0;
      const taskOf = new Map(); const taskAt = [];
      rows.forEach((p, i) => {
        const type = typeOf(p, x3);
        const due = dateTime(p.due);
        const time = due ? add(`IFCTASKTIME($,$,$,$,$,$,'${due}',$,$,$,$,$,$,$,$,$,$,$,$,$)`) : null;
        const milestone = p.kind === 'visit' || p.kind === 'notice' ? '.T.' : '.F.';
        const row = p.guid ? String(p.guid) : `${own}:row:${i}`;
        const deviation = p.kind === 'deviation';
        const task = add(`IFCTASK(${gid(row)},$,${str(p.title || t('controlplan.ifc.task'))},${opt(deviation ? p.action : p.requirement, 4000)},${type.objectType ? str(type.objectType) : '$'},'${i + 1}',${deviation ? '$' : opt(p.requirementText, 4000)},${str(STATUS_IFC[p.status] || STATUS_IFC.open)},${opt(p.method)},${milestone},$,${time ? '#' + time : '$'},${type.predefined})`);
        taskAt[i] = task;
        if (p.guid) taskOf.set(String(p.guid), task);
        const elements = Array.from(new Set((p.elements || []).map((g) => anchors.found[String(g)]).filter((x) => Number.isInteger(x))));
        if (elements.length) { add(`IFCRELASSIGNSTOPROCESS(${gid(row + ':assign')},$,$,$,${refs(elements)},$,#${task},$)`); assigned += elements.length; }
        // Who does it, and in what role.
        const who = String(p.who || '').trim();
        const party = who ? partyOf(who) : p.role && ROLE_IFC[p.role] ? byRole(p.role) : null;
        if (party) { const role = roleOf(p.role); add(`IFCRELASSIGNSTOACTOR(${gid(row + ':actor')},$,$,${str(who)},(#${task}),$,#${party.actor},${role ? '#' + role : '$'})`); }
        for (const n of p.properties || []) classify(PBL, String(n), t('controlplan.property.' + n), task);
        const req = p.requirementRef;
        if (req && req.regulation) {
          const doc = known(`regulation:${req.regulation}:${req.id}:${req.updated}:${req.inForce}:${req.abbreviation}`,
            `IFCDOCUMENTINFORMATION(${str(req.regulation)},${str(req.abbreviation || req.regulation)},${opt(req.id)},$,$,$,$,$,$,$,$,${dateTime(req.updated) ? `'${dateTime(req.updated)}'` : '$'},$,${day(req.inForce) ? `'${req.inForce}'` : '$'},$,$,$)`);
          document(row + ':requirement', DOCS.requirement, task, `IFCDOCUMENTREFERENCE(${opt(req.link, 500)},${opt(req.paragraph)},$,${opt(req.heading)},#${doc})`);
          const rule = deviation ? null : rules.ruleFor(req, p.requirementText);
          if (rule && !rule.unless && !rule.when && !rule.also) objective(rule, task);
        }
        if (String(p.basis || '').trim()) document(row + ':basis', DOCS.basis, task, `IFCDOCUMENTREFERENCE($,$,${str(p.basis)},${p.basis.length > 255 ? str(p.basis, 4000) : '$'},$)`);
        if (p.idsRef) document(row + ':ids', DOCS.ids, task, `IFCDOCUMENTREFERENCE(${opt(p.idsRef.file)},${opt(p.idsRef.identifier)},${str(p.idsRef.name)},$,$)`);
        if (p.wasteRef) {
          classify(WASTE, p.wasteRef.code, wasteName(p.wasteRef), task);
          // The model's own waste plan has the mass of a point taken into it (data/waste-log): it is not told twice.
          if (Number.isFinite(p.wasteRef.massKg) && !(options.inLog && options.inLog.has(row.toLowerCase()))) {
            const mass = add(`IFCQUANTITYWEIGHT('Mass',$,#${kg()},${real(p.wasteRef.massKg)},$)`);
            const waste = add(`IFCCONSTRUCTIONMATERIALRESOURCE(${gid(row + ':waste:resource')},$,${str(wasteName(p.wasteRef))},$,'${WASTE_RESOURCE}',${opt(p.wasteRef.code)},$,$,$,#${mass},.USERDEFINED.)`);
            add(`IFCRELASSIGNSTOPROCESS(${gid(row + ':waste:assign')},$,$,$,(#${waste}),$,#${task},$)`);
          }
        }
        if (String(p.documentation || '').trim()) document(row + ':documentation', DOCS.documentation, task, `IFCDOCUMENTREFERENCE($,$,${str(p.documentation)},$,$)`);
        // The verifications.
        for (const v of p.verifications || []) {
          const by = String(v.who || '').trim() ? partyOf(v.who) : null;
          const when = dateTime(v.date) || dateTime(v.ts);
          const approval = add(`IFCAPPROVAL(${opt(v.guid)},${str(t('controlplan.ifc.approval'))},${opt(v.note, 4000)},${when ? `'${when}'` : '$'},${str(RESULT_IFC[v.result] || RESULT_IFC.pass)},$,${opt(v.method)},$,${by ? '#' + by.party : '$'})`);
          add(`IFCRELASSOCIATESAPPROVAL(${gid((v.guid ? String(v.guid) : `${row}:v:${approvals}`) + ':approval')},$,$,$,(#${task}),#${approval})`);
          const value = String(v.value === null || v.value === undefined ? '' : v.value).trim();
          if (value) {
            const measure = numeric(value) ? `IFCREAL(${value.includes('.') ? value : value + '.'})` : `IFCTEXT(${str(value)})`;
            const data = v.unit ? `#${add(`IFCMEASUREWITHUNIT(${measure},#${unitOf(String(v.unit))})`)}` : measure;
            add(`IFCRESOURCECONSTRAINTRELATIONSHIP($,$,#${add(`IFCMETRIC(${str(t('controlplan.ifc.value'))},$,.NOTDEFINED.,$,$,$,$,.EQUALTO.,$,${data},$)`)},(#${approval}))`);
          }
          // The attachments here and those read from a model and not fetched yet (`remote`), with their address on the server.
          for (const f of (v.files || []).concat(v.remote || [])) {
            const hash = options.hashes && options.hashes[f.guid];
            const doc = known(`file:${f.guid}`, `IFCDOCUMENTINFORMATION(${str(f.guid)},${str(f.name || 'bilaga')},$,$,$,$,$,$,$,$,$,$,${opt(f.type, 120)},$,$,$,$)`);
            add(`IFCEXTERNALREFERENCERELATIONSHIP($,$,#${add(`IFCDOCUMENTREFERENCE(${opt(f.location, 2000)},${str(f.guid)},$,${hash ? str('SHA-256 ' + hash) : '$'},#${doc})`)},(#${approval}))`);
          }
          // The server's signature of the verifikat (F266 d, SA-364): its BCF document's address, the document's guid, its name and
          // `JWS EdDSA kid=<key>`, so that the other parties can fetch it and check it. One that failed its check is not named.
          const sig = v.server && v.server.jws;
          if (sig && sig.location && sig.document && sig.state !== 'invalid') {
            add(`IFCEXTERNALREFERENCERELATIONSHIP($,$,#${add(`IFCDOCUMENTREFERENCE(${opt(sig.location, 2000)},${str(sig.document)},${opt(sig.name, 120)},${str('JWS EdDSA kid=' + String(sig.kid || ''))},$)`)},(#${approval}))`);
          }
          approvals++;
        }
      });
      for (const [ref, c] of classified) add(`IFCRELASSOCIATESCLASSIFICATION(${gid(c.key)},$,$,$,${refs(c.tasks)},#${ref})`);
      for (const [rule, o] of objectives) add(`IFCRELASSOCIATESCONSTRAINT(${gid(`${own}:objective:${rule}`)},$,$,$,${refs(o.tasks)},$,#${o.id})`);

      // Deviations in their points, the rest by stage; the schedule controls what is not nested.
      const byStage = new Map(); const byPoint = new Map(); const loose = [];
      rows.forEach((p, i) => {
        const task = taskAt[i];
        const parent = p.kind === 'deviation' && p.related ? taskOf.get(String(p.related)) : undefined;
        if (parent !== undefined) { if (!byPoint.has(p.related)) byPoint.set(p.related, []); byPoint.get(p.related).push(task); return; }
        const stage = String(p.stage || '').trim();
        if (stage) { if (!byStage.has(stage)) byStage.set(stage, []); byStage.get(stage).push(task); } else loose.push(task);
      });
      for (const [point, tasks] of byPoint) add(`IFCRELNESTS(${gid(point + ':deviations')},$,$,$,#${taskOf.get(String(point))},${refs(tasks)})`);
      const roots = loose.slice();
      for (const [stage, tasks] of byStage) {
        const summary = add(`IFCTASK(${gid(`${own}:stage:${stage}`)},$,${str(stage)},$,$,$,$,$,$,.F.,$,$,.NOTDEFINED.)`);
        add(`IFCRELNESTS(${gid(`${own}:stage:${stage}:nests`)},$,$,$,#${summary},${refs(tasks)})`);
        roots.push(summary);
      }
      // The day of the application, which says which wording of the law the plan follows: an IfcEvent in the schedule, its time the day
      // the application came.
      const applied = dateTime(project.applied);
      if (applied) roots.push(add(`IFCEVENT(${gid(own + ':applied')},$,${str(t('controlplan.field.applied'))},$,'${APPLICATION}',$,$,.STARTEVENT.,.EVENTMESSAGE.,$,#${add(`IFCEVENTTIME($,$,$,'${applied}',$,$,$)`)})`));
      // The day of the technical consultation (PBL 10 kap. 14 §): an IfcEvent in the schedule, its time the day it is set for.
      const consulted = dateTime(project.consultation);
      if (consulted) {
        const time = add(`IFCEVENTTIME($,$,$,$,$,$,'${consulted}')`);
        roots.push(add(`IFCEVENT(${gid(own + ':consultation')},$,${str(t('controlplan.field.consultation'))},$,'${CONSULTATION}',$,$,.INTERMEDIATEEVENT.,.EVENTTIME.,$,#${time})`));
      }
      if (roots.length) add(`IFCRELASSIGNSTOCONTROL(${gid(own + ':control')},$,$,$,${refs(roots)},$,#${schedule})`);
      // The old plan out (what something outside refers to and the new plan lacks stays), and the new lines just before the DATA
      // section's ENDSEC, the last one in the file.
      if (options.replace) {
        const referenced = new Set(options.replace.referenced || []);
        const drop = (options.replace.ranges || []).filter((r) => !(r[2] && referenced.has(r[2]) && !emitted.has(r[2])));
        const parts = []; let at = 0;
        for (const [from, to] of drop) { if (from >= at) { parts.push(bytes.subarray(at, from)); at = to; } }
        parts.push(bytes.subarray(at));
        const kept = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
        let o = 0; for (const x of parts) { kept.set(x, o); o += x.length; }
        bytes = kept;
      }
      const textOf = new TextDecoder('latin1').decode(bytes);
      const end = textOf.lastIndexOf('ENDSEC;');
      if (end < 0) throw new Error(t('model.err.notifc'));
      const added = new TextEncoder().encode(lines.join('\n') + '\n');
      const out = new Uint8Array(end + added.length + bytes.length - end);
      out.set(bytes.subarray(0, end), 0); out.set(added, end); out.set(bytes.subarray(end), end + added.length);
      return { bytes: out, tasks: rows.length + byStage.size, approvals, assigned, actors, objectives: objectives.size };
    }

    /**
     * The control plan of a file in IFC's terms (data/ifc-step controlPlan) as the app's: {info: {project, organisation, risk},
     * points} with each point's verifications and their attachments (guid, name, type and SHA-256; no bytes). @param {any} facts
     * @returns {{info: any, points: any[]}}
     */
    /** The server's signature an IfcApproval names (F266 d): `JWS EdDSA kid=<key>` in the document reference's description. */
    const JWS = /^JWS EdDSA kid=/;
    function signatureOf(files) {
      const f = (files || []).find((x) => JWS.test(x.description) && x.location);
      return f ? { location: f.location, document: f.identification, name: f.name, kid: f.description.slice(14) } : null;
    }
    function fromFacts(facts) {
      const status = invert(STATUS_IFC); const result = invert(RESULT_IFC);
      const roleKey = (r) => (r ? Object.keys(ROLE_IFC).find((k) => ROLE_IFC[k][0] === r.role && (r.role !== 'USERDEFINED' || ROLE_IFC[k][1] === r.userDefined)) || '' : '');
      const nameOf = (person) => (!person ? '' : person.family === person.identification && !person.given ? '' : [person.given, person.family].filter(Boolean).join(' '));
      const whoOf = (party) => (!party ? '' : party.person ? party.person.identification || nameOf(party.person) : party.organization || '');
      const sets = facts.sets || {};
      const planSet = sets[PSET.plan] || {};
      const permit = facts.permit || {};
      const eventOf = (type, at) => ((facts.events || []).find((e) => e.objectType === type && e[at]) || { [at]: '' })[at];
      const adoption = (facts.approvals || []).find((a) => a.status === 'Approved' && /^\d{4}-\d{2}-\d{2}/.test(a.time || ''));
      const project = { property: planSet.Property || facts.land || '', caseNumber: permit.identification || '', action: permit.name || '', applied: eventOf(APPLICATION, 'actual') || planSet.Applied || '', start: facts.start || '', end: facts.finish || '', consultation: eventOf(CONSULTATION, 'scheduled'),
        adopted: adoption ? adoption.time.slice(0, 10) : '', decision: adoption ? adoption.identifier || '' : '', committee: adoption && adoption.giver ? adoption.giver.organization || '' : '' };
      const organisation = (facts.organisation || []).map((o) => {
        const party = o.actor.party || {}; const person = party.person || { identification: '', family: '', given: '', phones: [], emails: [] };
        const own = o.actor.sets[PSET.actor] || {};
        const certificate = (o.actor.documents || []).find((d) => d.rel === CERTIFICATE);
        const designs = (person.roles || []).find((r) => roleKey(r) === 'designer' && r.description);
        return { role: roleKey(o.role), name: nameOf(person), initials: person.identification || '', company: party.organization || '', phone: person.phones[0] || '', email: person.emails[0] || '',
          certificate: certificate ? certificate.name : own.Certificate || '', designed: designs ? designs.description : own.Designed || '' };
      });
      const riskSet = sets[PSET.risk] || {};
      const risk = {};
      for (const n of controlPlan.PROPERTIES) if (riskSet[`Critical${n}`] !== undefined) risk[n] = { critical: riskSet[`Critical${n}`] === true, reason: riskSet[`Reason${n}`] || '', at: riskSet.AssessedOn || '' };
      for (const o of facts.objectives || []) {
        const n = o.name.startsWith(PBL.name + ' ') ? Number(o.name.slice(PBL.name.length + 1)) : 0;
        if (controlPlan.PROPERTIES.includes(n) && Object.values(GRADE).includes(o.userGrade)) risk[n] = { critical: o.userGrade === GRADE.critical, reason: o.description, at: o.created };
      }
      const tasks = facts.tasks || [];
      const byGuid = new Map(tasks.map((x) => [x.guid, x]));
      const summary = (x) => x && x.nested && !x.identification;
      const points = tasks.filter((x) => !summary(x) && ifcStep.uuidOf(x.guid)).map((x) => {
        const parent = x.parent ? byGuid.get(x.parent) : null;
        const kind = parent && !summary(parent) ? 'deviation' : x.predefined === 'ATTENDANCE' ? 'visit' : ['INSPECTION', 'TESTING'].includes(x.predefined) || ['INSPECTION', 'TESTING'].includes(x.objectType) ? 'point'
          : x.objectType === 'NOTICE' ? 'notice' : x.objectType === 'DEVIATION' ? 'deviation' : 'point';
        const deviation = kind === 'deviation';
        const doc = (rel) => x.documents.find((d) => d.rel === rel) || null;
        const req = doc(DOCS.requirement); const basis = doc(DOCS.basis); const ids = doc(DOCS.ids);
        const waste = x.classifications.find((c) => c.source === WASTE.name && wasteCodes.get(c.identification));
        const resource = (x.resources || []).find((r) => r.objectType === WASTE_RESOURCE);
        const mass = resource ? resource.quantity : (x.sets[PSET.waste] || {}).Mass;
        const made = doc(DOCS.documentation);
        return {
          guid: ifcStep.uuidOf(x.guid), kind, title: x.name, status: status[x.status] || 'open', method: x.workMethod, due: x.finish,
          stage: parent && summary(parent) ? parent.name : '', related: deviation && parent && !summary(parent) ? ifcStep.uuidOf(parent.guid) : '',
          requirement: deviation ? (parent ? parent.description : '') : x.description, action: deviation ? x.description : '', requirementText: deviation ? '' : x.longDescription,
          properties: x.classifications.filter((c) => c.source === PBL.name).map((c) => Number(c.identification)).filter((n) => controlPlan.PROPERTIES.includes(n)).sort((m, n) => m - n),
          who: x.actor ? (typeof x.actor.description === 'string' ? x.actor.description : whoOf(x.actor.actor && x.actor.actor.party)) : '', role: x.actor ? roleKey(x.actor.role) : '',
          documentation: made ? made.name : (x.sets[PSET.point] || {}).Documentation || '', basis: basis ? basis.description || basis.name : '',
          requirementRef: req && req.info ? { regulation: req.info.identification, abbreviation: req.info.name !== req.info.identification ? req.info.name : '', id: req.info.description, paragraph: req.identification,
            heading: req.description, inForce: req.info.validFrom, updated: req.info.lastRevision, link: req.location, fetched: '' } : null,
          idsRef: ids ? { idsId: '', file: ids.location, name: ids.name, identifier: ids.identification } : null,
          wasteRef: waste ? { fraction: wasteCodes.fractionOf(waste.identification), code: wasteCodes.get(waste.identification).code, massKg: typeof mass === 'number' ? mass : null } : null,
          elements: x.elements.slice(),
          verifications: x.approvals.filter((a) => a.identifier).map((a) => ({ guid: a.identifier, result: result[a.status] || 'pass', value: a.metric ? a.metric.value : '', unit: a.metric ? a.metric.unit : '',
            method: a.qualifier, note: a.description, who: whoOf(a.giver), date: String(a.time || '').slice(0, 10),
            files: a.files.filter((f) => !JWS.test(f.description)).map((f) => ({ guid: f.identification, name: f.info ? f.info.name : '', type: f.info ? f.info.format : '', sha256: /^SHA-256 [0-9a-f]{64}$/.test(f.description) ? f.description.slice(8) : '', location: f.location || '' })),
            signature: signatureOf(a.files) })),
        };
      });
      return { info: { project, organisation, risk }, points };
    }

    /** The SHA-256 of every attachment of the plan, by its guid. @param {any[]} points @returns {Promise<Object<string, string>>} */
    async function hashesOf(points) {
      const out = {};
      for (const p of points) for (const v of p.verifications || []) for (const f of (v.files || []).concat(v.remote || [])) {
        if (!f.bytes && /^[0-9a-f]{64}$/.test(f.sha256 || '')) { out[f.guid] = f.sha256; continue; }
        if (!f.bytes || !crypto.subtle) continue;
        out[f.guid] = await D.require('platform/digest').sha256Hex(f.bytes);
      }
      return out;
    }

    /**
     * A model's control plan in a copy of its IFC file, for Exportera and for the CDE (KPL-17). The plan's own GlobalIds are named
     * by the model dataset whatever the options, so that every copy carries the same.
     * @param {string} id the model dataset
     * @param {{bytes?: Uint8Array, points?: any[], info?: any}} [options] in place of the model's own: its file (a reviewed copy), the
     *   points and the project, organisation and risk assessment (the copies the review let go)
     * @returns {Promise<Blob>}
     */
    async function toIfc(id, options = {}) {
      const points = options.points || await controlPlan.list(id);
      if (!points.some((p) => p.status !== 'void')) throw new Error(t('controlplan.ifc.err.none'));
      const file = options.bytes ? { bytes: options.bytes } : await model.original(id);
      if (!file) throw new Error(t('model.err.nofile'));
      const guids = Array.from(new Set(points.flatMap((p) => (p.elements || []).map(String))));
      const mine = ifcStep.globalIdOf(`${id}:plan`);
      const anchors = await ifcStep.anchors(file.bytes, guids);
      // A file that already holds a control plan (this one, or one read in from another party) gets the new one in its place.
      const old = await ifcStep.controlPlan(file.bytes, mine, { owned: true });
      const logged = points.some((p) => p.wasteRef) ? (await D.require('data/log-events').load(file.bytes)).events.filter((e) => e.plan === 'WASTE' && e.ident).map((e) => e.ident.toLowerCase()) : [];
      const meta = await datasets.get(id);
      const name = t('controlplan.ifc.name', { model: meta ? meta.name : '' });
      const out = build(file.bytes, anchors, points, { name, key: id, info: options.info || await controlPlan.info(id), hashes: await hashesOf(points), replace: old ? old.owned : null, planGuid: old ? old.guid : '', inLog: new Set(logged) });
      return D.require('platform/turns').blob(out.bytes, 'application/x-step');
    }

    /**
     * The control plan in an IFC file, read into a model's (KPL-16): merged per guid (data/control-plan merge). Throws with words a
     * person can act on when the file has none. @param {string} id the model dataset @param {Uint8Array} [bytes] the file; the
     * model's own when left out @returns {Promise<{added: number, updated: number, verifications: number, missingFiles: number}>}
     */
    async function fromIfc(id, bytes) {
      let data = bytes;
      if (!data) { const file = await model.original(id); if (!file) throw new Error(t('model.err.nofile')); data = file.bytes; }
      const facts = await ifcStep.controlPlan(data, ifcStep.globalIdOf(`${id}:plan`));
      if (!facts) throw new Error(t('controlplan.ifc.err.notfound'));
      const got = fromFacts(facts);
      // A mass that stands in the model's own waste plan alone, which `toIfc` does not write twice (P-2135).
      if (got.points.some((p) => p.wasteRef && p.wasteRef.massKg === null)) {
        const planned = await D.ensure(['draw'], async () => new Map(D.require('data/waste-log').rowsOf(await D.require('data/log-events').load(data)).filter((r) => r.key && r.planned !== null).map((r) => [r.key.toLowerCase(), r.planned])));
        for (const p of got.points) if (p.wasteRef && p.wasteRef.massKg === null && planned.has(p.guid.toLowerCase())) p.wasteRef.massKg = planned.get(p.guid.toLowerCase());
      }
      return controlPlan.merge(id, got);
    }

    return { build, toIfc, fromIfc, fromFacts, dateTime, STATUS_IFC, RESULT_IFC, ROLE_IFC, PSET };
  });
})();
