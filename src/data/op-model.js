// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a comprehensive plan holds besides its areas, in one form whether it was read from GeoJSON or a GeoPackage or made here
 * (Lantmäteriet's Översiktsplan 1.0, schema oversiktsplan-2.0.json; Boverket's template 1.0): `_meta.plan` has
 *
 * - `beslutslista`: the decisions, [{id, organisation, orgnr, instans, diarienummer, handelse: [{handelsetyp, datum}], paverkar, dokument,
 *   underlagsmaterial, rubrik, innehall, arkividentitet, versionGiltigFran}], `beslutId` the plan's own. The plan's own words about
 *   its decision (diarienummer, datumAntagande, datumOverklagat, datumLagakraft, beslutandeOrganisation, beslutandeOrgnr,
 *   beslutsinstans) are what the person sees and changes; `decisionsOf` puts them into the plan's own decision;
 * - `underlag`: [{typ, dokument: [reference]}] and `dokumentreferenser`: the documents the sections are in. A reference is flat:
 *   {id?, namn, kortnamn, specifikReferens, identitet, producentensIdentitet, tidsstampel, avser, namnrymd, lank}.
 *
 * The identities are the same through the plan's whole life (OP-045): one that is no UUID, or a decision that has none, gets the UUID
 * `stableId` makes of the plan's own and its words, the same at every export.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-model', ['data/approval-words'], (statusWords) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const fold = (v) => str(v).replace(/\s+/g, ' ').toLowerCase();
    const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    /** The planning events of a plan that is adopted, or was (the rules that say "med någon av planhändelse Antagen …"). */
    const ADOPTED = Object.freeze(['antagen', 'fastställd som aktuell', 'fastställd som inaktuell', 'angivet innehåll fastställt som inaktuellt', 'ersatt av ny plan']);
    const adopted = (status) => ADOPTED.includes(fold(status));
    /** The kinds of underlag that may go with the file (OP-JSON-062). */
    const SENT_UNDERLAG = Object.freeze(['Länsstyrelsens granskningsyttrande', 'Miljökonsekvensbeskrivning', 'Översiktsplan']);
    const sentUnderlag = (typ) => SENT_UNDERLAG.some((x) => fold(x) === fold(typ));
    /** The content types written without precision or complementing type (OP-JSON-061), and the one written as another (OP-JSON-060). */
    const BARE_TYPES = Object.freeze(['Teknisk infrastruktur', 'Sjöfart', 'Vägtrafik', 'Järnväg', 'Luftfart']);
    const ENERGY = 'Energiproduktion'; const TECHNICAL = 'Teknisk infrastruktur';
    const bareType = (typ) => BARE_TYPES.some((x) => fold(x) === fold(typ));
    /** The events of a decision, and the plan's fact that has each one's day. */
    const EVENTS = Object.freeze([['fattat', 'datumAntagande'], ['överklagat', 'datumOverklagat'], ['laga kraft', 'datumLagakraft']]);
    /** Lantmäteriet's only word for the body that decides (the schema's `instans`). */
    const COUNCIL = 'kommunfullmäktige';

    const UUID = /^\{?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\}?$/i;
    /** A UUID in lower case without braces, or ''. @param {any} v @returns {string} */
    const uuidOf = (v) => { const m = UUID.exec(str(v)); return m ? m[1].toLowerCase() : ''; };
    /** A UUID made of words, always the same for the same words (version 8, RFC 9562). @param {...any} words @returns {string} */
    function stableId(...words) {
      const text = words.map(str).join('\u0000');
      let hex = '';
      for (let seed = 1; seed <= 4; seed++) {
        let a = 0x9e3779b1 ^ seed; let b = 0x85ebca77 ^ (seed * 7919);
        for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); a ^= a >>> 15; }
        a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
        hex += (a >>> 0).toString(16).padStart(8, '0');
      }
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${'89ab'[parseInt(hex[16], 16) % 4]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    }
    /** An identity as the exchange model takes it: the UUID it is, else one made of the plan's and it. @param {string} planId @param {any} v */
    const idFor = (planId, v) => uuidOf(v) || (str(v) ? stableId(planId, v) : '');

    /** A day (2026-06-01), or '' for what is none. @param {any} v */
    const dayOf = (v) => { const m = /^\d{4}-\d{2}-\d{2}/.exec(str(v)); return m && !Number.isNaN(Date.parse(m[0])) ? m[0] : ''; };
    /** A time as the schema takes it (RFC 3339); a day is its first moment in UTC. '' for what is none. @param {any} v */
    function timeOf(v) {
      const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(str(v));
      if (!m || !dayOf(m[1])) return '';
      const zone = !m[4] ? 'Z' : /^z$/i.test(m[4]) ? 'Z' : m[4].replace(/^([+-]\d{2}):?(\d{2})$/, '$1:$2');
      return `${m[1]}T${m[2] || '00:00'}${m[3] || ':00'}${zone}`;
    }
    /** A web or urn address, or '' (a GeoPackage can have a file's name in its place). @param {any} v */
    const uriOf = (v) => { const s = str(v); if (!/^[a-z][a-z0-9+.-]+:/i.test(s)) return ''; try { return new URL(s).href; } catch (_err) { return ''; } };
    const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));

    // ---- references -------------------------------------------------------------------------------------------
    const EXTERN = ['identitet', 'producentensIdentitet', 'tidsstampel', 'avser', 'namnrymd', 'lank'];
    /** An externReferensOP, flat. @param {any} e */
    const externFrom = (e) => compact(Object.fromEntries(EXTERN.map((k) => [k, str((e || {})[k])])));
    /** A dokumentreferensOP, flat. @param {any} d */
    const referenceFrom = (d) => compact(Object.assign({ namn: str((d || {}).namn), kortnamn: str((d || {}).kortnamn), specifikReferens: str((d || {}).specifikReferens) }, externFrom((d || {}).externReferens)));
    /** A row of the template's dokumentreferens_op (keys in lower case), flat, with the id the links use. @param {any} r */
    const referenceFromRow = (r) => compact({ id: str(r.dokumentreferens_id || r.referens_id), namn: str(r.namn), kortnamn: str(r.kortnamn), specifikReferens: str(r.specifik_referens), datumangivelse: str(r.datumangivelse), identitet: str(r.identitet), producentensIdentitet: str(r.producentens_identitet), tidsstampel: str(r.tidsstampel).replace(/\.0+(?=Z|[+-]\d|$)/, ''), avser: str(r.avser), namnrymd: str(r.namespace), lank: str(r.lank) });
    /** What a reference is called. @param {any} d */
    const labelOf = (d) => (isObject(d) ? str(d.namn) || str(d.kortnamn) || str(d.producentensIdentitet) || str(d.lank) || str(d.identitet) || str(d.id) : str(d));
    /** Underlag as read by the app before this form: its documents were only names. @param {any} info @returns {Array<{typ: string, dokument: any[]}>} */
    const underlagOf = (info) => (Array.isArray((info || {}).underlag) ? info.underlag : []).filter(isObject).map((u) => ({ typ: str(u.typ), dokument: (Array.isArray(u.dokument) ? u.dokument : []).map((d) => (isObject(d) ? d : { namn: str(d) })) }));
    const plainName = (v) => { const s = str(v).split(/[?#]/)[0].split(/[\\/]/).pop() || ''; try { return decodeURIComponent(s); } catch (_err) { return s; } };
    /** The reference that names a document of the plan (its name or its file's, with or without its ending), or null. @param {any} info @param {string} name */
    function referenceTo(info, name) {
      const want = fold(plainName(name)); const bare = want.replace(/\.[a-z0-9]{2,5}$/, '');
      if (!want) return null;
      const all = (Array.isArray((info || {}).dokumentreferenser) ? info.dokumentreferenser : []).filter(isObject);
      const names = (d) => [d.namn, d.lank, d.producentensIdentitet, d.kortnamn].map((x) => fold(plainName(x))).filter(Boolean);
      return all.find((d) => names(d).includes(want)) || all.find((d) => names(d).some((n) => n.replace(/\.[a-z0-9]{2,5}$/, '') === bare)) || null;
    }

    // ---- decisions --------------------------------------------------------------------------------------------
    /** A decision from the properties of a beslutOP. @param {any} p */
    const decisionFrom = (p) => compact({
      id: uuidOf(p.objektidentitet) || str(p.objektidentitet), organisation: str((p.beslutandeOrganisation || {}).organisationsnamn), orgnr: str((p.beslutandeOrganisation || {}).organisationsnummer), instans: str(p.beslutandeInstans), diarienummer: str(p.diarienummer),
      handelse: (Array.isArray(p.handelse) ? p.handelse : []).filter(isObject).map((e) => ({ handelsetyp: str(e.handelsetyp), datum: str(e.datum) })), paverkar: (Array.isArray(p.paverkar) ? p.paverkar : []).filter(isObject).map((x) => ({ identitet: str(x.identitet), objekttyp: str(x.objekttyp) })),
      dokument: (Array.isArray(p.beslutsdokument) ? p.beslutsdokument : []).map(referenceFrom), underlagsmaterial: (Array.isArray(p.underlagsmaterial) ? p.underlagsmaterial : []).map(referenceFrom),
      rubrik: str(p.rubrik), innehall: str(p.innehall), arkividentitet: str(p.arkividentitet), versionGiltigFran: str(p.versionGiltigFran),
    });
    /** The kind of an event in any spelling ("Laga kraft", "laga_kraft"), as the schema has it; '' for another and for one that is denied. @param {any} v */
    const eventOf = (v) => { const says = (/** @type {string} */ words) => statusWords.said(v, words) === true; return says('laga ?kraft\\p{L}*') ? 'laga kraft' : says('överklag\\p{L}*') ? 'överklagat' : says('\\p{L}*fattat|antag\\p{L}*') ? 'fattat' : ''; };
    /** The plan's own decision of a list: the one it names, else one that is about the plan, else the first. @param {any[]} list @param {string} own @param {string} planId */
    const ownDecision = (list, own, planId) => (own && list.find((d) => fold(d.id) === fold(own))) || list.find((d) => (d.paverkar || []).some((x) => planId && fold(x.identitet) === fold(planId))) || list[0] || null;
    /** The plan's words about its own decision, from the list. @param {any[]} list @param {string} own @param {string} planId */
    function decisionFacts(list, own, planId) {
      const d = ownDecision(list, own, planId);
      if (!d) return {};
      const day = (kind) => { const e = (d.handelse || []).find((x) => eventOf(x.handelsetyp) === kind && str(x.datum)); return e ? str(e.datum) : ''; };
      return compact(Object.assign({ beslutId: str(d.id), diarienummer: str(d.diarienummer), beslutandeOrganisation: str(d.organisation), beslutandeOrgnr: str(d.orgnr), beslutsinstans: str(d.instans) }, Object.fromEntries(EVENTS.map(([kind, key]) => [key, day(kind)]))));
    }
    /**
     * The decisions as they are now: the list that was read, with what the person has changed of the plan's own decision put into it;
     * a plan without a list has one when it has any word about a decision. @param {any} info `_meta.plan` @param {string} planId @returns {any[]}
     */
    function decisionsOf(info, planId) {
      const p = info || {};
      const list = (Array.isArray(p.beslutslista) ? p.beslutslista : []).filter(isObject).map((d) => Object.assign({}, d));
      const facts = { diarienummer: str(p.diarienummer), organisation: str(p.beslutandeOrganisation), orgnr: str(p.beslutandeOrgnr), instans: str(p.beslutsinstans) };
      let own = ownDecision(list, str(p.beslutId), planId);
      if (!own) {
        if (!facts.diarienummer && !facts.organisation && !facts.orgnr && !EVENTS.some(([, key]) => str(p[key]))) return list;
        own = { id: stableId(planId, 'beslut'), handelse: [] };
        list.unshift(own);
      }
      own.own = true;
      Object.assign(own, facts);
      let events = (own.handelse || []).slice();
      for (const [kind, key] of EVENTS) {
        const now = str(p[key]); const at = events.findIndex((e) => eventOf(e.handelsetyp) === kind && str(e.datum));
        if (at >= 0 && !now) events = events.filter((e) => eventOf(e.handelsetyp) !== kind);
        else if (at >= 0 && str(events[at].datum) !== now) events[at] = { handelsetyp: kind, datum: now };
        else if (at < 0 && now) events.push({ handelsetyp: kind, datum: now });
      }
      own.handelse = events;
      return list;
    }

    /**
     * The decisions that are taken: all of them, but for a case number alone on a plan that is not adopted. The case has a number from the day
     * the work begins, and who decided and when is not known until somebody has. @param {any} info `_meta.plan` @param {string} planId @returns {any[]}
     */
    function decisionsTaken(info, planId) {
      const list = decisionsOf(info, planId); if (adopted((info || {}).status)) return list;
      const bare = (d) => !str(d.organisation) && !str(d.orgnr) && !['handelse', 'dokument', 'underlagsmaterial', 'paverkar'].some((k) => (d[k] || []).length) && !['instans', 'rubrik', 'innehall', 'arkividentitet'].some((k) => str(d[k]));
      return list.filter((d) => !bare(d));
    }

    return { ADOPTED, adopted, SENT_UNDERLAG, sentUnderlag, BARE_TYPES, bareType, ENERGY, TECHNICAL, EVENTS, COUNCIL, uuidOf, stableId, idFor, dayOf, timeOf, uriOf, compact, externFrom, referenceFrom, referenceFromRow, labelOf, underlagOf, plainName, referenceTo, decisionFrom, eventOf, ownDecision, decisionFacts, decisionsOf, decisionsTaken, fold };
  });
})();
