// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What Lantmäteriet's schema detaljplan-4.1.json asks of a detailed plan beside its provisions, both ways (P-1099): how the
 * geometries' positions were determined (`geometrimetadata`, required beside every geometry), the documents with their references
 * (`planbeskrivning`, `beslutshandling`), the quality (`kvalitetsbeskrivning`) and the decisions. data/plan reads with it,
 * io/exporters/detaljplan writes with it, and ui/bearbeta/plan-facts has the fields.
 *
 * In the plan (`_meta.plan`): `handlingar` [{roll, namn, lank …}], `kvalitet` as the schema has it, `lagesbestamning`
 * {metod, dag, kartskala, osakerhet} for the geometries drawn here, and `beslutsfakta` the decisions as they were read, so that what
 * the app has no field for is written back. An object's own metadata is in its `egenskaper.geometrimetadata` with a print of the
 * geometry it describes: once the shape is changed, it is no longer said of it.
 *
 * A GeoPackage has them as JSON in columns of the app's own beside Rita's (`packMetadata`), with a mark of the places in centimetres,
 * so that a plan saved in another program keeps what was said of each shape that is still the same.
 *
 * `osakertLage` is never written by the app: the national geodata platform stops a plan that has it (DP-0010).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-exchange', [], () => {
    /** The ways a position is determined in plan that the form offers, as the schema geometrimetadata-2.0.1.json words them. */
    const METHODS = Object.freeze({
      digital: { typ: 'lägesplacering', variant: 'digital karta' },
      orto: { typ: 'lägesplacering', variant: 'ortofoto' },
      skannad: { typ: 'vektorisering av analogt material', variant: 'skannad analog karta, skärmdigitalisering' },
      cad: { typ: 'konvertering', variant: 'CAD-data till geodata, geodetiskt referenssystem' },
      matt: { typ: 'geodetisk detaljmätning', variant: 'okänd' },
      okand: { typ: 'okänd', variant: 'okänd' },
    });
    const PLAN_TYPES = Object.freeze(['detaljplan', 'stadsplan', 'byggnadsplan', 'avstyckningsplan']);
    const BODIES = Object.freeze(['byggnadsnämnd enligt PBL', 'kommunstyrelse', 'kommunfullmäktige']);
    const LEVELS = Object.freeze(['komplett', 'ej komplett']);
    const RELIABILITY = Object.freeze(['god', 'medel', 'låg']);
    /** What a decision document holds; the plan description is a document of its own (`planbeskrivning`). */
    const CONTENTS = Object.freeze(['plankarta', 'beslutsprotokoll', 'övrigt']);
    const DESCRIPTION = 'planbeskrivning';
    /** What Boverket recommends that every digitised plan says; the words are Swedish in every language, as the documents are. */
    const DIGITISED = 'Det digitaliserade materialet ersätter inte originalhandlingen. Den digitaliserade detaljplaneinformationen är enbart en tolkning av den gällande planen. Vid beslut, som exempelvis bygglov, är det originalhandling som är juridiskt gällande.';
    /** Whether a plan dataset is an older plan made into a plan file in the app: its notes have a sheet or a provision of it. @param {any} meta */
    const isDigitised = (meta) => { const w = meta && meta.planWork; return !!(w && ((Array.isArray(w.scans) && w.scans.length) || (Array.isArray(w.provisions) && w.provisions.length))); };
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const asObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

    // ---- references and documents ------------------------------------------------------------------------------------
    /** A reference from what a person writes: a UUID is the document's identity, an address its link; null for anything else. */
    function reference(text) {
      const s = str(text);
      if (UUID.test(s)) return { identitet: s.toLowerCase() };
      if (!/^(https?:\/\/[^\s/]+|urn:[^\s:]+:)\S*$/i.test(s)) return null;
      return { lank: s };
    }
    const refOf = (doc) => { const r = (Array.isArray(doc && doc.referens) ? doc.referens : []).map(asObject).find((x) => x && (x.lank || x.identitet)); return r ? str(r.lank || r.identitet) : ''; };
    /** A document of the schema (`dokumentreferens`) as the plan keeps it; `dokument` holds what has no field here. */
    function readDocument(doc, roll, innehall) {
      const d = asObject(doc) || {};
      const { namn, ...rest } = d;
      return filled({ roll, namn: str(namn), datum: d.datum && DAY.test(str(d.datum.datum)) ? d.datum.datum : '', lank: refOf(d), innehall: innehall && innehall.length > 1 ? innehall : undefined, dokument: Object.keys(rest).length ? rest : undefined });
    }
    /** The document as the schema has it, or null without a name or a reference: both are required, and nothing is made up. */
    function writeDocument(h) {
      const doc = Object.assign({}, asObject(h.dokument));
      if (str(h.lank) !== refOf(doc)) { const r = reference(h.lank); if (r) doc.referens = [r]; else delete doc.referens; }
      if (!str(h.namn) || !refOf(doc)) return null;
      return Object.assign({ namn: str(h.namn) }, doc);
    }
    /** The plan's documents, cleaned; one of an unknown kind counts as other. @param {any} list */
    function documents(list) {
      return (Array.isArray(list) ? list : []).map(asObject).filter((h) => h && (str(h.namn) || str(h.lank))).map((h) => filled({
        roll: str(h.roll).toLowerCase() || 'övrigt', namn: str(h.namn), datum: str(h.datum), lank: str(h.lank), innehall: Array.isArray(h.innehall) ? h.innehall : undefined, dokument: asObject(h.dokument) || undefined,
      }));
    }
    const descriptionOf = (info) => documents(info.handlingar).find((h) => h.roll === DESCRIPTION) || (str(info.planbeskrivning) ? { roll: DESCRIPTION, namn: str(info.planbeskrivning) } : null);
    /** `planbeskrivning` of the exchange model, or null while it has no reference. @param {any} info */
    function writeDescription(info) { const d = descriptionOf(info); const doc = d && writeDocument(d); return doc ? { planbeskrivning: doc } : null; }
    /** `beslutshandling`: the plan's documents but the description, those with a reference. @param {any} info */
    function writeDecisionDocuments(info) {
      return documents(info.handlingar).filter((h) => h.roll !== DESCRIPTION).map((h) => {
        const doc = writeDocument(h); const roll = CONTENTS.includes(h.roll) ? h.roll : 'övrigt';
        return doc ? { innehall: h.innehall && h.innehall.includes(roll) ? h.innehall : [roll], dokument: doc } : null;
      }).filter(Boolean);
    }

    /** The names of the documents a delivery cannot hold, since they have no name or no reference. @param {any} info @returns {string[]} */
    function leftOut(info) {
      const list = documents(info.handlingar); const own = descriptionOf(info);
      if (own && !list.some((h) => h.roll === DESCRIPTION)) list.unshift(own);
      return list.filter((h) => !writeDocument(h)).map((h) => str(h.namn) || str(h.lank));
    }

    // ---- quality ---------------------------------------------------------------------------------------------------
    const yes = (v) => (typeof v === 'boolean' ? v : /^(true|1|ja)$/i.test(str(v)) ? true : /^(false|0|nej)$/i.test(str(v)) ? false : undefined);
    /** A quality description as the schema has it, or null when either of its two required answers is missing. @param {any} v */
    function quality(v) {
      const q = asObject(v);
      const lines = q ? yes(q.korrigeradeGranser) : undefined; const basis = q ? yes(q.kontrolleratPlaneringsunderlag) : undefined;
      if (lines === undefined || basis === undefined) return null;
      const level = str(q.digitaliseringsniva).toLowerCase();
      return Object.assign(LEVELS.includes(level) ? { digitaliseringsniva: level } : {}, str(q.beskrivningNiva) ? { beskrivningNiva: str(q.beskrivningNiva) } : {}, { korrigeradeGranser: lines, kontrolleratPlaneringsunderlag: basis });
    }

    // ---- how the positions were determined -----------------------------------------------------------------------------
    /** The plan's own answer, cleaned, or null: a known method, a day, a map scale, an uncertainty in metres. @param {any} v */
    function position(v) {
      const p = asObject(v);
      if (!p || !Object.prototype.hasOwnProperty.call(METHODS, str(p.metod))) return null;
      const scale = Math.round(Number(p.kartskala)); const off = Number(str(p.osakerhet).replace(',', '.'));
      return Object.assign({ metod: str(p.metod) }, DAY.test(str(p.dag)) ? { dag: str(p.dag) } : {}, scale > 0 ? { kartskala: scale } : {}, off > 0 ? { osakerhet: off } : {}, Array.isArray(p.transformation) && p.transformation.length ? { transformation: p.transformation } : {});
    }
    /** A short print of a geometry's text, which tells whether it is the one the metadata was given with. */
    function print(text) {
      let h = 5381; const s = String(text || '');
      for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
      return s.length.toString(36) + '-' + h.toString(36);
    }
    /**
     * What the file says of an object's geometries, to keep in its facts: the metadata and the uncertainty of each, in order.
     * Undefined when it says nothing. @param {any} descriptions `plangeometri` or `bestammelsegeometri` @param {string|null} geometry the row's geometry text
     */
    function readGeometry(descriptions, geometry) {
      const list = (Array.isArray(descriptions) ? descriptions : []).map(asObject).filter((d) => d && asObject(d.geometri)).map((d) => filled({
        geometrimetadata: asObject(d.geometrimetadata) || undefined, absolutLagesosakerhetPlan: d.geometri.absolutLagesosakerhetPlan, absolutLagesosakerhetHojd: d.geometri.absolutLagesosakerhetHojd,
      }));
      return list.some((d) => Object.keys(d).length) ? { avtryck: print(geometry), beskrivningar: list } : undefined;
    }
    /**
     * An object's geometries with their metadata, as the schema has them: the file's own where the shape is the one it came with,
     * else the plan's answer, else what the app knows (a plan made here is drawn on a digital map; another's method is unknown).
     * @param {any[]} geometries Lantmäteriet's geometry descriptions @param {any} own `egenskaper.geometrimetadata`
     * @param {string} geometry the row's geometry text @param {any} info @param {string} when the plan's last change (ISO)
     */
    function writeGeometry(geometries, own, geometry, info, when) {
      const kept = asObject(own) && own.avtryck === print(geometry) && Array.isArray(own.beskrivningar) ? own.beskrivningar : [];
      const said = position(info.lagesbestamning); const here = info.format === 'detaljplan-ny';
      return geometries.map((g, i) => {
        const k = kept.length === geometries.length ? kept[i] : kept[0];
        if (k && asObject(k.geometrimetadata)) return { geometri: Object.assign({}, g, filled({ absolutLagesosakerhetPlan: k.absolutLagesosakerhetPlan, absolutLagesosakerhetHojd: k.absolutLagesosakerhetHojd })), geometrimetadata: k.geometrimetadata };
        const p = said || { metod: here ? 'digital' : 'okand' };
        const method = Object.assign({}, METHODS[p.metod], p.metod === 'skannad' && p.kartskala ? { kartskala: p.kartskala } : {});
        const day = p.dag ? p.dag + 'T00:00:00Z' : here ? when : '';
        const meta = Object.assign(day ? { tidpunktForLagesbestamning: day } : {}, { lagesbestamningsmetodIPlan: method }, p.transformation ? { inpassningstransformation: p.transformation } : {});
        return { geometri: p.osakerhet ? Object.assign({}, g, { absolutLagesosakerhetPlan: p.osakerhet }) : g, geometrimetadata: meta };
      });
    }
    /**
     * The metadata of an area whose outline a machine found in the plan map and a person approved (P-1057), for `egenskaper.geometrimetadata`.
     * It holds while the shape is that one: redrawn by hand, the object has the plan's own answer. @param {string} geometry the row's geometry text
     * @param {{day: string, scale?: number|null, uncertainty?: number|null, vector?: boolean}} o vector: the page was drawn by a program, and is no scanned paper:
     *   Lantmäteriet's guidance to the specification (4.3) gives every digitised plan a variant of vectorising, and the one whose method and basis are unknown is the
     *   only one that does not say that a paper was scanned (P-1221)
     */
    function machineGeometry(geometry, o) {
      const method = Object.assign({ typ: METHODS.skannad.typ, variant: o.vector ? METHODS.okand.variant : 'skannad analog karta, automatisk tolkning' }, Number(o.scale) > 0 ? { kartskala: Math.round(Number(o.scale)) } : {});
      return { avtryck: print(geometry), beskrivningar: [filled({ geometrimetadata: { tidpunktForLagesbestamning: o.day + 'T00:00:00Z', lagesbestamningsmetodIPlan: method, inpassningstransformation: [{ fransystem: 'egendefinierat', typAvSamband: 'tillfälligt' }] }, absolutLagesosakerhetPlan: Number(o.uncertainty) > 0 ? Number(o.uncertainty) : undefined })] };
    }
    /** JSON read, or undefined for anything that is no object or list. @param {any} text */
    function parsed(text) { try { const v = JSON.parse(str(text)); return v && typeof v === 'object' ? v : undefined; } catch (_e) { return undefined; } }
    /** A geometry's places in metres to the centimetre as a short print, whatever ring or part comes first. @param {any} g */
    function mark(g) {
      const places = new Set(); const walk = (c) => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number') places.add(Math.round(c[0] * 100) + ' ' + Math.round(c[1] * 100)); else c.forEach(walk); };
      walk(g && g.coordinates);
      return print(Array.from(places).sort().join(','));
    }
    /** An object's own metadata for a table's column, with the mark of its shape; null when it is said of another shape. @param {any} own @param {string} geometry the row's geometry text @param {any} metric the geometry in metres */
    const packMetadata = (own, geometry, metric) => (asObject(own) && own.avtryck === print(geometry) && Array.isArray(own.beskrivningar) ? JSON.stringify({ avtryck: mark(metric), beskrivningar: own.beskrivningar }) : null);
    /** The other way: undefined once the shape is another. @param {any} text @param {any} metric @param {string|null} geometry the new row's geometry text */
    function unpackMetadata(text, metric, geometry) {
      const own = asObject(parsed(text));
      return own && Array.isArray(own.beskrivningar) && own.avtryck === mark(metric) ? { avtryck: print(geometry), beskrivningar: own.beskrivningar } : undefined;
    }
    /** An object's own metadata in words: the ways its positions were determined, each once. @param {any} own */
    function methodText(own) {
      const list = asObject(own) && Array.isArray(own.beskrivningar) ? own.beskrivningar : [];
      const words = list.map((d) => (asObject(d.geometrimetadata) || {}).lagesbestamningsmetodIPlan).map(asObject).filter(Boolean).map((m) => [str(m.typ), str(m.variant)].filter(Boolean).join(', '));
      return Array.from(new Set(words)).join('; ');
    }

    // ---- the decisions ---------------------------------------------------------------------------------------------
    /** The fields of a decision the plan has facts of its own for. */
    const DECISION = [['instansInomKommunen', 'instans'], ['diarienummerKommun', 'diarienummer'], ['beslutstyp', 'beslutstyp'], ['datumPaborjat', 'datumPaborjat'], ['datumAntagande', 'datumAntagande'], ['genomforandetidStartar', 'genomforandetidStartar']];
    /** What the schema has room for in a decision; an older file's decision was an object with fields of its own. */
    const DECISION_KEYS = ['instansInomKommunen', 'diarienummerKommun', 'diarienummerFullmaktige', 'beslutstyp', 'beslutshandling', 'grundkarta', 'datumPaborjat', 'datumAntagande', 'datumLagakraft', 'genomforandetid', 'genomforandetidStartar', 'arkividentitetKommun', 'foregaendePlansBeteckning', 'berordDomsMalnummer', 'planbestammelse'];
    /** The decisions as read, but the documents of the one the facts are taken from (they are `handlingar`). @param {any[]} list @param {any} chosen */
    function readDecisions(list, chosen) {
      if (!list.length) return undefined;
      const at = Math.max(0, list.indexOf(chosen));
      return { vald: at, lista: list.map((d, i) => Object.fromEntries(Object.entries(d).filter(([k, v]) => DECISION_KEYS.includes(k) && v !== null && !(i === at && k === 'beslutshandling')))) };
    }
    /**
     * `beslutsinformation`: the decisions read, the chosen one with the plan's facts as they are now. The provisions it decides are
     * those it had that are still in the plan and those that no decision names. @param {any} info @param {string[]} provisions their ids
     */
    function writeDecisions(info, provisions) {
      const kept = asObject(info.beslutsfakta) && Array.isArray(info.beslutsfakta.lista) ? info.beslutsfakta : { vald: 0, lista: [{}] };
      const here = new Set(provisions);
      const idsOf = (d) => (Array.isArray(d.planbestammelse) ? d.planbestammelse.map((x) => str(x).toLowerCase()) : null);
      const named = new Set(kept.lista.flatMap((d) => idsOf(asObject(d) || {}) || []));
      return kept.lista.map((raw, i) => {
        const d = Object.assign({}, asObject(raw));
        const mine = idsOf(d);
        if (mine) d.planbestammelse = mine.filter((x) => here.has(x));
        if (i !== kept.vald) return d;
        for (const [key, fact] of DECISION) if (str(info[fact])) d[key] = str(info[fact]); else delete d[key];
        const force = str(info.datumLagakraft);
        if (!force) delete d.datumLagakraft; else if (!Array.isArray(d.datumLagakraft) || d.datumLagakraft[0] !== force) d.datumLagakraft = [force];
        const months = str(info.genomforandetid) ? Number(info.genomforandetid) : NaN;
        if (Number.isFinite(months)) d.genomforandetid = Math.round(months); else delete d.genomforandetid;
        const papers = writeDecisionDocuments(info);
        if (papers.length) d.beslutshandling = papers; else delete d.beslutshandling;
        if (mine || !asObject(info.beslutsfakta)) d.planbestammelse = (d.planbestammelse || []).concat(provisions.filter((x) => !named.has(x)));
        return d;
      }).filter((d) => Object.keys(d).some((k) => k !== 'planbestammelse'));
    }

    /** The columns a decision has in the GeoPackage, by the schema's names; the rest of it goes as JSON in `uppgifter`. */
    const DECISION_COLUMNS = DECISION.map(([key]) => key).concat('datumLagakraft', 'genomforandetid');
    /**
     * The decisions as rows of the GeoPackage: the one the plan's facts are taken from as they are now, the others as they were read.
     * @param {any} info @returns {Array<{facts: Record<string, any>, chosen: boolean, rest: string|null}>}
     */
    function packDecisions(info) {
      const has = asObject(info.beslutsfakta) && Array.isArray(info.beslutsfakta.lista) && info.beslutsfakta.lista.length > 0;
      const kept = has ? info.beslutsfakta : { vald: 0, lista: [{}] };
      return kept.lista.map((raw, i) => {
        const d = asObject(raw) || {}; const chosen = i === kept.vald; const days = Array.isArray(d.datumLagakraft) ? d.datumLagakraft.map(str) : [];
        const facts = chosen ? Object.fromEntries(DECISION.map(([key, fact]) => [key, info[fact]]).concat([['datumLagakraft', days[0] === str(info.datumLagakraft) ? days.join('; ') : info.datumLagakraft], ['genomforandetid', info.genomforandetid]]))
          : Object.assign({}, d, { datumLagakraft: days.join('; ') });
        return { facts, chosen, rest: has ? JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => !DECISION_COLUMNS.includes(k)))) : null };
      }).filter((x) => x.rest !== null || DECISION_COLUMNS.some((k) => str(x.facts[k])));
    }
    /**
     * The other way about: which of the table's rows the plan's facts are taken from, and `beslutsfakta` for all of them. Rows of another
     * program hold no more than the columns, and the plan's provisions then count to the one chosen.
     * @param {any[]} records by column in lower case @returns {{chosen: any, kept: any}}
     */
    function unpackDecisions(records) {
      const chosen = records.find((r) => Number(r.vald) === 1) || records.find((r) => r.datumantagande || r.datumlagakraft) || records[0] || {};
      const own = records.some((r) => asObject(parsed(r.uppgifter)));
      if (!own && records.length < 2) return { chosen, kept: undefined };
      const list = records.map((r) => {
        const days = str(r.datumlagakraft).split(';').map((x) => x.trim()).filter(Boolean); const months = str(r.genomforandetid) ? Number(r.genomforandetid) : NaN;
        return Object.assign(own ? {} : { planbestammelse: [] }, asObject(parsed(r.uppgifter)), filled(Object.fromEntries(DECISION.map(([key]) => [key, str(r[key.toLowerCase()])]))),
          days.length ? { datumLagakraft: days } : {}, Number.isFinite(months) ? { genomforandetid: Math.round(months) } : {});
      });
      return { chosen, kept: { vald: records.indexOf(chosen), lista: list } };
    }

    // ---- what is missing ---------------------------------------------------------------------------------------------
    /** The statuses the national specification has. */
    const STATUSES = Object.freeze(['påbörjad', 'samråd', 'granskning', 'antagen', 'överklagad', 'tillsyn', 'laga kraft', 'upphävd', 'avslutad']);
    const statusOf = (info) => str(info && info.status).trim().toLowerCase().replace(/\s+/g, ' ');
    /** Words that say outright that a plan has no legal force, and words beside legal force that leave it open. */
    const DENIED = /(inte|ej|icke)\s+(ännu\s+)?(vunnit\s+|fått\s+)?laga\s?kraft/g; const HEDGED = /inte|\bej\b|icke|ännu|före|innan|vänta|beräkn|planera|föresl|delvis|överklag|\?/;
    const EARLIER = /upph[aä]v|ersatt|avslut|antag|[oö]verklag|granskning|utst[aä]ll|samr[aå]d|p[aå]g[aå]ende|p[aå]b[oö]rja|utkast|f[oö]rslag|uppdrag/;
    /**
     * Whether a plan has gained legal force, which is when those requirements are for it: by its status, however it is worded, else
     * by the day of legal force. @param {any} info @param {string} [today] @returns {boolean|null} null when the facts do not tell, or say against each other
     */
    function legalForce(info, today = new Date().toISOString().slice(0, 10)) {
      const status = statusOf(info); const days = /\d{4}-\d{2}-\d{2}/.exec(str(info && info.datumLagakraft)); const day = days ? days[0] : ''; const since = !!day && day <= today;
      if (status === 'laga kraft') return true; if (/upph[aä]v|ersatt|avslut/.test(status)) return false;
      const rest = status.replace(DENIED, ''); const denied = rest !== status;
      if (/laga\s?kraft|lagakraft|g[aä]llande/.test(rest)) return HEDGED.test(rest) || denied || /samr[aå]d|granskning|utst[aä]ll|f[oö]rslag|utkast/.test(rest) || (day && !since) ? null : true;
      if (denied || EARLIER.test(status) || STATUSES.includes(status)) return since ? null : false;
      return day ? since : null;
    }
    /** Whether a plan is known to have legal force. @param {any} info */
    const inForce = (info) => legalForce(info) === true;
    /** The status as the specification words it, when the facts tell; else as it is written. @param {any} info */
    const writtenStatus = (info) => (STATUSES.includes(statusOf(info)) ? statusOf(info) : inForce(info) ? 'laga kraft' : str(info.status));
    /**
     * The facts a Swedish plan in force lacks for a delivery to the national geodata platform, as keys of plan.need.* with the
     * requirement each answers to; none for a plan that is not in force yet. @param {any} info
     * @returns {Array<{key: string, requirement: string}>}
     */
    function missing(info) {
      if (!inForce(info)) return [];
      const out = []; const need = (ok, key, requirement) => { if (!ok) out.push({ key, requirement }); };
      need(str(info.beteckning), 'beteckning', 'DP-0005'); need(writeDescription(info), 'planbeskrivning', 'DP-0005'); need(quality(info.kvalitet), 'kvalitet', 'DP-0005');
      need(writeDecisionDocuments(info).some((d) => d.innehall.includes('plankarta')), 'plankarta', 'DP-0014');
      for (const key of ['diarienummer', 'beslutstyp', 'datumAntagande', 'datumLagakraft', 'genomforandetid', 'genomforandetidStartar']) need(str(info[key]), key, 'DP-0017');
      return out;
    }

    return { METHODS, PLAN_TYPES, BODIES, LEVELS, RELIABILITY, CONTENTS, DESCRIPTION, DIGITISED, STATUSES, legalForce, inForce, writtenStatus, isDigitised, reference, readDocument, documents, descriptionOf, writeDescription, writeDecisionDocuments, leftOut, quality, position, print, readGeometry, writeGeometry, packMetadata, unpackMetadata, machineGeometry, parsed, methodText, readDecisions, writeDecisions, DECISION_COLUMNS, packDecisions, unpackDecisions, missing };
  });
})();
