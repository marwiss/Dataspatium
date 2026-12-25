// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A change of a comprehensive plan as a matter of its own (P-1269): PBL 3 kap. 27 § lets the plan be changed for a certain part of the
 * municipality, or by an addition (tillägg) for a certain public interest, with what 1–22 §§ say of a plan, and how the change stands to
 * the plan as a whole and what follows for it told. By 28 § six weeks of granskning are enough for a change of a part; an addition takes
 * the two months of 12 §.
 *
 * The change is a full copy of the plan in force, whose objects keep their identities (OP-045), so that the plan as it becomes can be
 * read, checked and delivered whole all the time. `_meta.plan.andring` says what it is: {av the plan's identity, avNamn and fran the
 * dataset it was made from, grund 'del' or 'tillagg', galler, skede, dagar {stage: day}, diarienummer, samband, konsekvenser, beslutId}.
 *
 * - `compare(base, now)`: areas by identity, sections by document and bookmark; what the matter itself writes (an area's planning event,
 *   its day and decision) and the drawing order are no change of the plan;
 * - `stepsFor(…)`: the areas that differ get the change's planning event and, once it is adopted, its decision; one that no longer
 *   differs gets the plan's own back. The decision is one more in the plan's list, last, and names the areas it changes; the plan's own
 *   decision stays the plan's.
 * Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-change', ['data/datasets', 'data/geo', 'data/plan-links', 'data/plan-edit', 'data/plan-stages', 'data/plan-delivery', 'data/op-model'], (datasets, geo, links, planEdit, stages, delivery, model) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const key = links.key;
    /** The two kinds of change of PBL 3 kap. 27 §, with the time for granskning (28 and 12 §§). */
    const GROUNDS = Object.freeze({ del: 'sixweeks', tillagg: 'twomonths' });
    /** What an area is, column by column; the rest is the matter's own or the drawing's. */
    const FIELDS = ['tema', 'innehallstyp', 'namn', 'precisering', 'anvandningsstatus', 'kompletterande', 'utbyggnadsordning'];
    /** The planning event of an area at each stage, in the words of Boverket's catalogue. */
    const EVENTS = Object.freeze({ samrad: 'Samrådsunderlag färdigställt', granskning: 'Klar för granskning', antagen: 'Antagen', lagakraft: 'Antagen' });
    /** Metres are not told apart below a decimetre's tenth: about 1 cm in degrees. */
    const SAME = 1e-7;
    const adopted = (skede) => skede === 'antagen' || skede === 'lagakraft';

    /** Facts in one form whatever order their keys came in, without what only follows a file. @param {any} v */
    function settled(v) {
      if (Array.isArray(v)) return v.map(settled);
      if (!v || typeof v !== 'object') return v;
      return Object.fromEntries(Object.keys(v).sort().filter((k) => k !== 'versionGiltigFran' && k !== 'objektversion' && v[k] !== null && v[k] !== '').map((k) => [k, settled(v[k])]));
    }
    const factsText = (row) => { const s = str(row.egenskaper); if (!s) return '{}'; try { return JSON.stringify(settled(JSON.parse(s))); } catch (_err) { return s; } };
    /** Whether two shapes are the same but for the rounding of their figures. @param {any} a @param {any} b */
    function sameShape(a, b) {
      if (str(a) === str(b)) return true;
      const x = geo.parseGeometry(a); const y = geo.parseGeometry(b);
      if (!x || !y || x.type !== y.type) return false;
      const like = (p, q) => (typeof p === 'number' ? typeof q === 'number' && Math.abs(p - q) <= SAME : Array.isArray(p) && Array.isArray(q) && p.length === q.length && p.every((v, i) => like(v, q[i])));
      return like(x.coordinates, y.coordinates);
    }
    /** What differs between two rows of one area: columns, 'egenskaper' and 'geometri'. @param {any} a @param {any} b @returns {string[]} */
    const differs = (a, b) => FIELDS.filter((k) => str(a[k]) !== str(b[k])).concat(factsText(a) === factsText(b) ? [] : ['egenskaper'], sameShape(a.geometri, b.geometri) ? [] : ['geometri']);
    /**
     * What a change does to the plan. @param {{rows: any[], sections: any[]}} base the plan in force @param {{rows: any[], sections: any[]}} now
     * @returns {{added: any[], removed: any[], changed: Array<{row: any, was: any, fields: string[]}>, sections: {added: any[], removed: any[], changed: any[]}, same: number, any: boolean}}
     */
    function compare(base, now) {
      const before = new Map(base.rows.filter((r) => key(r.objektid)).map((r) => [key(r.objektid), r])); const seen = new Set();
      const out = { added: /** @type {any[]} */ ([]), removed: /** @type {any[]} */ ([]), changed: /** @type {any[]} */ ([]), sections: { added: /** @type {any[]} */ ([]), removed: /** @type {any[]} */ ([]), changed: /** @type {any[]} */ ([]) }, same: 0, any: false };
      for (const row of now.rows) {
        const k = key(row.objektid); if (!k) continue;
        const was = before.get(k); seen.add(k);
        if (!was) { out.added.push(row); continue; }
        const fields = differs(was, row);
        if (fields.length) out.changed.push({ row, was, fields }); else out.same += 1;
      }
      for (const [k, row] of before) if (!seen.has(k)) out.removed.push(row);
      const id = (s) => str(s.dokument) + '\u0000' + str(s.avsnitt); const text = (s) => str(s.rubrik) + '\u0000' + str(s.text).replace(/\s+/g, ' ');
      const had = new Map(base.sections.map((s) => [id(s), s])); const has = new Set(now.sections.map(id));
      for (const s of now.sections) { const was = had.get(id(s)); if (!was) out.sections.added.push(s); else if (text(was) !== text(s)) out.sections.changed.push(s); }
      out.sections.removed = base.sections.filter((s) => !has.has(id(s)));
      out.any = !!(out.added.length + out.removed.length + out.changed.length + out.sections.added.length + out.sections.removed.length + out.sections.changed.length);
      return out;
    }

    /** The change's facts, or null for a plan that is none. @param {any} info */
    const changeOf = (info) => (info && info.andring && typeof info.andring === 'object' ? info.andring : null);
    const nameOf = (row) => [str(row.innehallstyp), str(row.namn)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' ') || str(row.objektid);
    /**
     * The edits that write the matter into the plan, as one step of its log.
     * @param {any} info the plan's facts @param {any} change its new `andring` @param {any[]} rows the change's areas @param {any[]} base those of the plan in force
     * @param {any} diff `compare` of the two @param {(name: string) => string} [removedText] the words for areas that go
     * @returns {Array<{op: string, params: Record<string, any>}>}
     */
    function stepsFor(info, change, rows, base, diff, removedText = (x) => x) {
      const planId = model.uuidOf(info.objektid) || str(info.objektid); const next = Object.assign({}, change);
      const facts = /** @type {Record<string, any>} */ ({}); const changedRows = diff.added.concat(diff.changed.map((c) => c.row));
      const old = str((changeOf(info) || {}).beslutId) || str(next.beslutId);
      if (adopted(next.skede) && !next.beslutId) next.beslutId = old || model.stableId(planId, 'andring', next.fran, next.galler, new Date().toISOString());
      if (adopted(next.skede) || old) {
        const list = model.decisionsOf(info, planId).filter((d) => model.fold(d.id) !== model.fold(old || next.beslutId)).map((d) => { const o = Object.assign({}, d); if (o.own) facts.beslutId = o.id; delete o.own; return o; });
        // The plan's own decision is named, so that the change's is never taken for it, also where nothing was known of it.
        if (!facts.beslutId) { facts.beslutId = model.stableId(planId, 'beslut'); list.unshift({ id: facts.beslutId, handelse: [] }); }
        if (adopted(next.skede)) {
          const days = next.dagar || {}; const gone = diff.removed.map(nameOf).join(', ');
          list.push(model.compact({ id: next.beslutId, organisation: str(info.beslutandeOrganisation), orgnr: str(info.beslutandeOrgnr), instans: model.COUNCIL, diarienummer: str(next.diarienummer), rubrik: str(next.galler),
            innehall: [str(next.samband), str(next.konsekvenser), gone ? removedText(gone) : ''].filter(Boolean).join('\n'),
            handelse: [['fattat', days.antagen], ['laga kraft', next.skede === 'lagakraft' ? days.lagakraft : '']].filter(([, d]) => str(d)).map(([handelsetyp, datum]) => ({ handelsetyp, datum: str(datum) })),
            paverkar: changedRows.map((r) => ({ identitet: str(r.objektid), objekttyp: 'innehallOP' })) }));
        } else delete next.beslutId;
        facts.beslutslista = list;
      }
      facts.andring = next;
      return [{ op: 'plan_facts_set', params: { facts: JSON.stringify(facts) } }].concat(markSteps(next, rows, base, diff));
    }
    /** The edits of the areas alone: those that lack the change's event and decision, and those that no longer have anything to do with it. */
    function markSteps(change, rows, base, diff) {
      const before = new Map(base.map((r) => [key(r.objektid), r])); const mine = new Set(diff.added.concat(diff.changed.map((c) => c.row)).map((r) => key(r.objektid)));
      const event = EVENTS[change.skede] || ''; const day = str((change.dagar || {})[change.skede === 'lagakraft' ? 'antagen' : change.skede]); const out = [];
      for (const row of rows) {
        const k = key(row.objektid); if (!k) continue;
        const was = before.get(k); const own = { planhandelse: str(was && was.planhandelse), planhandelse_datum: str(was && was.planhandelse_datum), beslut: str(was && was.beslut) };
        const want = mine.has(k) && event ? { planhandelse: event, planhandelse_datum: day, beslut: adopted(change.skede) ? str(change.beslutId) : own.beslut } : own;
        const fields = Object.fromEntries(Object.entries(want).filter(([f, v]) => f in row && str(row[f]) !== v));
        if (Object.keys(fields).length) out.push({ op: 'plan_area_set', params: { objektid: str(row.objektid), fields: JSON.stringify(fields) } });
      }
      return out;
    }

    /** A plan's areas and sections, from the workspace. @param {string} id @returns {Promise<{rows: any[], sections: any[]}>} */
    const read = async (id) => ({ rows: await stages.rowsOf(id), sections: await delivery.sectionsOf(id).catch(() => []) });
    /**
     * A change begun: a copy of the plan in force that says what it is a change of. A plan that is itself a change that has gained legal
     * force is the plan in force, and can be changed again.
     * @param {any} ds the plan's dataset @param {any} info its facts @param {{name: string, grund: string, galler: string}} o @returns {Promise<any>} the copy
     */
    async function begin(ds, info, o) {
      // The matter is written before the copy is shown: the app chooses what is made at once, and an edit in it would meet this one.
      return datasets.duplicate(ds.id, { name: o.name }, (copy) => planEdit.setFacts(copy.id, { andring: { av: str(info.objektid), avNamn: ds.name, fran: ds.id, grund: o.grund, galler: str(o.galler), skede: 'arbete', dagar: {} } }));
    }
    /** Whether a change of the plan can be begun: it is adopted, and no change of it that is still a matter. @param {any} info */
    const canBegin = (info) => adopted(stages.stageOf(info)) && (!changeOf(info) || changeOf(info).skede === 'lagakraft');
    return { GROUNDS, EVENTS, FIELDS, compare, changeOf, adopted, stepsFor, markSteps, read, begin, canBegin, nameOf };
  });
})();
