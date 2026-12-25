// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's review of what a requirement list asks of an object (P-2663, B-381, B-382): each aspect of each requirement by itself, for one object
 * or for all of a type. The app gives the facts it can read (measures, parts, layers, what information is there); the person answers, with a
 * reason. No answers are weighed together and none is computed.
 *
 * The answers lie with the approved findings in the model's own SQLite file (data/approvals): the day, the name the person may give and why, travelling with the model,
 * under the review's care of names when it leaves the app, and never in the IFC file. IFC's IfcApproval could hold an answer, but not
 * tie it to the IfcObjective it answers (IfcResourceApprovalRelationship, which the core does not write). An answer about one object stands before the one about its
 * type, and says so when what the app reads has changed since.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-review', ['data/datasets', 'data/approvals', 'data/loin-model'], (datasets, approvals, inModel) => {
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** Before every key here, so that the lists of approved findings know these are none. */
    const PREFIX = 'loin/';
    const ANSWERS = ['yes', 'no', 'na'];
    /** What makes a requirement the same one. */
    const SAME = ['element', 'predefinedtype', 'klassifikation', 'standard', 'beteckning', 'skede', 'syfte', 'leverantor', 'mottagare'];
    /** Aspects whose facts are an object's own, so that one answer cannot hold for a whole type. */
    const OWN = new Set(['lage']);
    const aspectsOf = (/** @type {any} */ row) => inModel.ASPECTS.map(([key]) => key).filter((key) => str(row[key]));
    /** @param {any} row the requirement @param {string} aspect @param {string} guid the object's or the type's */
    const keyOf = (row, aspect, guid) => `${PREFIX}${approvals.sum(JSON.stringify(SAME.map((k) => str(row[k])).concat(str(row[aspect]))))}/${aspect}/${guid}`;

    const rows = async (/** @type {string} */ id, /** @type {string} */ sql, /** @type {any[]} */ params = []) => { const r = await (await datasets.ensureOpen(id)).engine.exec(sql, params); return r[0] ? r[0].values : []; };
    /** The types of a model's elements and every GlobalId needed, kept for the version read. @type {Map<string, {at: string, types: Map<number, number>, guids: Map<number, string>}>} */
    const kept = new Map();
    async function links(/** @type {string} */ id) {
      const at = str((await datasets.get(id) || {}).updatedAt); const was = kept.get(id); if (was && was.at === at) return was;
      const types = await inModel.typesOf(id); const guids = new Map((await rows(id, "select id, guid from data where guid is not null and guid <> ''")).map((/** @type {any[]} */ r) => [Number(r[0]), String(r[1])]));
      const wanted = Array.from(new Set(types.values()));
      for (const [x, text] of await rows(id, 'select id, attribut from _entities where id in (select value from json_each(?))', [JSON.stringify(wanted)])) { const m = /'([0-9A-Za-z_$]{22})'/.exec(String(text)); if (m) guids.set(Number(x), m[1]); }
      const out = { at, types, guids }; kept.clear(); kept.set(id, out); return out;
    }

    /**
     * What the app reads of an object. @param {string} id the model @param {number} element @param {any} shape data/ifc-step shape's answer, null when it has none
     * @param {any[]} list the requirements, for the information they ask for
     */
    async function factsOf(id, element, shape, list) {
      const n = Number(element); const [row] = await rows(id, 'select vaning, material from data where id = ?', [n]); const type = (await links(id)).types.get(n) || 0;
      const wanted = Array.from(new Set(list.flatMap((r) => str(r.egenskap).split(/[;\n]/).map(str).filter(Boolean))));
      const has = new Map();
      if (wanted.length) for (const table of ['_properties', '_quantities']) for (const [set, name, v] of await rows(id, `select uppsattning, namn, varde from ${table} where id = ?`, [n])) has.set(`${set}.${name}`.toLowerCase(), str(v));
      const about = async (/** @type {string} */ cls) => (await rows(id, 'select attribut from _entities where upper(typ) = ?', [cls])).filter((/** @type {any[]} */ r) => { const m = /\(([^()]*)\)/.exec(String(r[0]).replace(/'(?:[^']|'')*'/g, "''")); return !!m && (m[1].match(/\d+/g) || []).some((x) => Number(x) === n || Number(x) === type); }).length;
      const plain = (/** @type {any} */ x) => (x && x.kind === 'mapped' ? x.items : [x]).filter(Boolean);
      const items = ((shape && shape.items) || []).flatMap(plain); let styled = 0;
      for (const it of items.slice(0, 200)) if ((await rows(id, "select 1 from _entities where upper(typ) = 'IFCSTYLEDITEM' and (attribut like ? or attribut like ?) limit 1", [`#${Number(it.id)},%`, `(#${Number(it.id)},%`])).length) styled++;
      const parts = (shape && shape.parts) || []; const classes = parts.length ? await rows(id, 'select typ, count(*) from data where id in (select value from json_each(?)) group by typ order by typ', [JSON.stringify(parts)]) : [];
      return {
        parts: parts.length, kinds: classes.map((/** @type {any[]} */ r) => ({ cls: String(r[0]), n: Number(r[1]) })), layers: ((shape && shape.layerRows) || []).map((/** @type {any} */ l) => ({ name: str(l.name), thickness: Number(l.thickness) || 0 })),
        body: items.map((/** @type {any} */ it) => { const base = it.kind === 'boolean' && it.first ? it.first : it; const p = base.profile; return { kind: String(it.kind), base: String(base.kind), sizes: sizesOf(p), depth: Number(base.depth) || 0, cuts: (it.cuts || []).length, faces: Number(it.faces) || 0 }; }),
        openings: Number(shape && shape.openings) || 0, storey: str(row && row[0]), at: shape && shape.placement ? shape.placement.o.map(Number) : null, material: str(row && row[1]), styled,
        properties: wanted.map((name) => ({ name, value: has.get(name.toLowerCase()) || '' })), documents: list.some((r) => str(r.dokument)) ? await about('IFCRELASSOCIATESDOCUMENT') : 0,
      };
    }
    /** A profile's width and depth in metres, or its diameter. @param {any} p @returns {number[]} */
    function sizesOf(p) {
      if (!p) return []; const s = p.sizes || {}; if (s.radius) return [s.radius * 2]; if (s.x && s.y) return [s.x, s.y]; if (p.round) return [p.round.radius * 2];
      const ring = p.ring || []; if (ring.length < 3) return []; const side = (/** @type {number} */ k) => { const v = ring.map((/** @type {number[]} */ q) => q[k]); return Math.max(...v) - Math.min(...v); }; return [side(0), side(1)];
    }
    /** The facts of an aspect as an approval's value; for a type only what its objects share. @param {string} aspect @param {any} f @param {any} row @param {boolean} [type] */
    function printOf(aspect, f, row, type = false) {
      const m = approvals.measure; const s = approvals.sum;
      const body = () => f.body.flatMap((/** @type {any} */ b) => [s(b.kind + '|' + b.base)].concat(type ? [] : b.sizes.concat(b.depth).map(m), type ? [] : [String(b.cuts)])).concat(type ? [] : [String(f.openings)]);
      if (aspect === 'uppbyggnad') return f.kinds.flatMap((/** @type {any} */ k) => [s(k.cls), String(k.n)]).concat(f.layers.flatMap((/** @type {any} */ l) => [s(l.name), m(l.thickness)])).join(' ') || '0';
      if (aspect === 'lage') return [s(f.storey)].concat((f.at || []).map(m)).join(' ');
      if (aspect === 'utseende') return [s(f.material), String(f.styled ? 1 : 0)].join(' ');
      if (aspect === 'egenskap') { const mine = new Set(str(row.egenskap).split(/[;\n]/).map(str)); return f.properties.filter((/** @type {any} */ p) => mine.has(p.name)).map((/** @type {any} */ p) => s(p.name + '=' + (type ? !!p.value : p.value))).join(' ') || '0'; }
      if (aspect === 'dokument') return String(f.documents);
      return body().join(' ') || '0';
    }

    /** An answer as it is kept, read apart. @param {any} x @returns {{answer: string, print: string, at: string, who: string, why: string}|null} */
    function readAnswer(x) { const m = x && /^=(yes|no|na) ?(.*)$/.exec(x.value); return m ? { answer: m[1], print: m[2], at: x.at, who: x.who, why: x.why } : null; }
    /** Every answer given for a model, by key. @param {string} id @returns {Promise<Map<string, any>>} */
    async function answers(id) { return new Map(Array.from(await approvals.approvals(id)).filter(([key]) => key.startsWith(PREFIX)).map(([key, x]) => /** @type {[string, any]} */ ([key, readAnswer(x)])).filter(([, x]) => x)); }
    /**
     * What holds for an aspect of an object: the answer about it, else about its type. @param {Map<string, any>} given answers' @param {any} row @param {string} aspect
     * @param {string} guid @param {string} [typeGuid] @param {any} [facts] what is read now, to tell whether it has changed
     * @returns {{answer: string, at: string, who: string, why: string, type: boolean, changed: boolean, key: string}|null}
     */
    function answerOf(given, row, aspect, guid, typeGuid = '', facts = null) {
      for (const [g, type] of /** @type {Array<[string, boolean]>} */ ([[guid, false], [OWN.has(aspect) ? '' : typeGuid, true]])) {
        const key = g ? keyOf(row, aspect, g) : ''; const x = key ? given.get(key) : null; if (!x) continue;
        return { answer: x.answer, at: x.at, who: x.who, why: x.why, type, key, changed: !!facts && !approvals.holds(x.print, printOf(aspect, facts, row, type)) };
      }
      return null;
    }
    /**
     * Answers an aspect of an object, or of its type. @param {string} id @param {{row: any, aspect: string, guid: string, type: boolean, facts: any, answer: string, why: string, who: string}} o guid: the type's when `type`
     */
    async function give(id, o) {
      if (!ANSWERS.includes(o.answer) || !o.guid || (o.type && OWN.has(o.aspect))) throw new Error(D.t('loin.review.err.answer'));
      if (!str(o.why)) throw new Error(D.t('loin.review.err.why'));
      await approvals.approve(id, [{ key: keyOf(o.row, o.aspect, o.guid), value: `=${o.answer} ${printOf(o.aspect, o.facts, o.row, o.type)}` }], true, { who: o.who, why: o.why, action: 'loin_review', words: D.t('loin.review.log') });
    }
    /** Takes an answer back. @param {string} id @param {string} key */
    const takeBack = (id, key) => approvals.approve(id, [{ key }], false, { action: 'loin_review', words: D.t('loin.review.log.back') });

    /**
     * How far the review of each requirement has come: objects with every aspect answered, those with one answered no, and the next left: the first, or the
     * first after an object shown, from the start again when none follows. Counted, not weighed.
     * @param {string} id @param {any[]} list @param {number} [after] the object shown, never its own next @returns {Promise<Array<{of: number, done: number, no: number, next: number|null}>>}
     */
    async function progress(id, list, after = 0) {
      const given = await answers(id); const { types, guids } = await links(id); const out = [];
      for (const row of list) {
        const aspects = aspectsOf(row); const ids = aspects.length ? await inModel.elementsFor(id, row.element, row.predefinedtype) : []; const s = { of: ids.length, done: 0, no: 0, next: /** @type {number|null} */ (null) }; const from = ids.indexOf(after);
        for (const x of ids.slice(from + 1).concat(ids.slice(0, from + 1))) { const got = aspects.map((a) => answerOf(given, row, a, guids.get(x) || '', guids.get(types.get(x) || -1) || '')); if (got.every(Boolean)) s.done++; else if (s.next === null && x !== after) s.next = x; if (got.some((a) => a && a.answer === 'no')) s.no++; }
        out.push(s);
      }
      return out;
    }
    /** The requirements that hold for an element. @param {string} id @param {any[]} list @param {number} element */
    async function forElement(id, list, element) { const out = []; for (const row of list) if (aspectsOf(row).length && (await inModel.elementsFor(id, row.element, row.predefinedtype)).includes(Number(element))) out.push(row); return out; }
    return { PREFIX, ANSWERS, OWN, aspectsOf, keyOf, links, factsOf, printOf, answers, answerOf, give, takeBack, progress, forElement };
  });
})();
