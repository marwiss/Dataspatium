// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan's exchange file tried against Lantmäteriet's schemas (detaljplan-4.1.json, geometri-2.0.json and
 * geometrimetadata-2.0.1.json), told in our own short form: what each object must have, may have and may say; and against the
 * requirements that stop a delivery and that the attributes alone can break, as Dataregium's check detaljplan_natspec judges them
 * (opencde/geo/detaljplan.py). `faults(document)` gives what is wrong, `stops(document)` the requirements' ids.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/detaljplan-schema', [], () => {
    const text = 'text'; const whole = 'whole'; const number = 'number'; const bool = 'bool';
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/; const day = /^\d{4}-\d{2}-\d{2}$/;
    const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/; const uri = /^[a-z][a-z0-9+.-]*:\S+$/i;
    const some = (of) => ({ list: of, min: 1 }); const any = (of) => ({ list: of, min: 0 }); const one = (...values) => ({ one: values });
    /** An object: `must` its required fields, `may` the others, `open` when fields of other names are let through. */
    const object = (must, may = {}, open = false) => ({ must, may, open });
    const reference = object({}, { namnrymd: uri, identitet: uuid, lank: uri });
    const documentRef = object({ namn: text, referens: some(reference) }, { kortnamn: text, datum: object({ datum: day, handelse: one('skapad', 'publicerad', 'reviderad') }), specifikReferens: any(text) });
    const quality = object({ korrigeradeGranser: bool, kontrolleratPlaneringsunderlag: bool }, { digitaliseringsniva: one('komplett', 'ej komplett'), beskrivningNiva: text });
    const method = object({ typ: text }, { variant: text, kartskala: whole }, true);
    const metadata = object({}, { tidpunktForLagesbestamning: time, tidpunktForKontrollAvGeometri: time, lagesbestamningsmetodIPlan: method, lagesbestamningsmetodIHojd: method,
      osakertLage: one('skymt läge vid inmätning', 'lägesplacering i ungefärligt läge', 'lägesplacering i illustrativt läge'),
      inpassningstransformation: any(object({ fransystem: text, typAvSamband: one('fördefinierat', 'okänd', 'tillfälligt') }, { tillsystem: text, berakningshandling: any(documentRef), beskrivningAvTransformationssamband: any(documentRef) })) }, true);
    const geometry = object({ typ: one('punkt', 'linje', 'yta', 'kropp', 'multipunkt', 'multilinje', 'multiyta', 'multikropp', 'multigeometri'), koordinatsystemPlan: /^EPSG:30(0[6-9]|1[0-8])$/, dimension: one(2, 3) },
      { position: object({ type: text }, {}, true), hojdsystem: one('EPSG:5613'), absolutLagesosakerhetPlan: number, absolutLagesosakerhetHojd: number }, true);
    const shapes = some(object({ geometri: geometry, geometrimetadata: metadata }));
    const other = some(object({}, { alternativGeometri: text, beskrivningAvFormat: text, format: text, referens: reference, typ: text }));
    const exchanged = { objektidentitet: uuid, versionGiltigFran: time };
    const common = { objektversion: whole, versionGiltigTill: time, kvalitetsbeskrivning: quality, anvandbarhet: one('god', 'medel', 'låg'), beskrivningAnvandbarhet: text, vertikalAvgransning: one('uppåt', 'nedåt'), ursprungligGeometri: other };
    const decision = object({}, { instansInomKommunen: one('byggnadsnämnd enligt PBL', 'kommunstyrelse', 'kommunfullmäktige'), diarienummerKommun: text, diarienummerFullmaktige: text,
      beslutstyp: one('antagande av ny detaljplan', 'antagande om ändring', 'antagande om upphävande', 'beslut om avslut'),
      beslutshandling: any(object({ innehall: some(one('plankarta', 'beslutsprotokoll', 'övrigt')), dokument: documentRef })), grundkarta: any(reference), datumPaborjat: day, datumAntagande: day, datumLagakraft: any(day), genomforandetid: whole,
      genomforandetidStartar: day, arkividentitetKommun: text, foregaendePlansBeteckning: any(text), berordDomsMalnummer: any(text), planbestammelse: any(uuid) });
    const planObject = object(Object.assign({ 'feature:typ': one('detaljplan'), kommun: text, namn: text, syfte: text, status: one('påbörjad', 'samråd', 'granskning', 'antagen', 'överklagad', 'tillsyn', 'laga kraft', 'upphävd', 'avslutad'),
      typ: one('avstyckningsplan', 'byggnadsplan', 'detaljplan', 'stadsplan'), plangeometri: shapes, beslutsinformation: some(decision) }, exchanged),
    Object.assign({ beteckning: text, datumStatusforandring: day, planbeskrivning: object({ planbeskrivning: documentRef }), planeringsunderlag: any(object({ huvudomrade: one('kommunala', 'utredningar', 'regionala', 'annat'), underlag: documentRef }, { underlagstyp: text })) }, common), true);
    const value = object({ datatyp: one('text', 'decimaltal'), variabelvarde: text, beskrivning: text }, { vardetyp: one('min', 'max', 'exakt'), enhet: one('meter', 'kvadratmeter', 'kubikmeter', 'procent', 'grader', 'antal', 'år', 'dB(A)') });
    const provision = object(Object.assign({ 'feature:typ': one('användningsbestämmelse', 'administrativ bestämmelse', 'egenskapsbestämmelse'), detaljplan: uuid, planbestammelsekatalogreferens: uuid, bestammelseformulering: text, bestammelsegeometri: shapes }, exchanged),
      Object.assign({ ursprungligBestammelseformulering: text, bestammelsevarde: any(value), planbestammelsebeskrivning: object({ motiv: text }), giltighetstid: whole, borjarGallaEfter: whole, sekundarEgenskapsgrans: bool, reglerarAnvandningsbestammelse: any(uuid), reglerarDetaljplan: uuid }, common), true);

    /** Try a value against a form; each fault is its place and what is wrong. */
    function check(v, form, at, out) {
      const wrong = (what) => { out.push(`${at}: ${what}`); };
      if (form instanceof RegExp) { if (typeof v !== 'string' || !form.test(v)) wrong('not ' + form.source.slice(0, 24)); return; }
      if (typeof form === 'string') { const ok = form === text ? typeof v === 'string' : form === whole ? Number.isInteger(v) : form === number ? Number.isFinite(v) : typeof v === 'boolean'; if (!ok) wrong('not ' + form); return; }
      if (form.one) { if (!form.one.includes(v)) wrong('not a value of the list: ' + JSON.stringify(v)); return; }
      if (form.list) { if (!Array.isArray(v) || v.length < form.min) wrong('not a list'); else v.forEach((x, i) => check(x, form.list, `${at}[${i}]`, out)); return; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) { wrong('not an object'); return; }
      for (const k of Object.keys(form.must)) if (v[k] === undefined) out.push(`${at}.${k}: missing`);
      for (const [k, x] of Object.entries(v)) { const f = form.must[k] || form.may[k]; if (f) check(x, f, `${at}.${k}`, out); else if (!form.open) out.push(`${at}.${k}: not in the schema`); }
    }
    const isPlan = (f) => f.properties['feature:typ'] === 'detaljplan';
    /** What the schemas find wrong with a file. @param {any} file @returns {string[]} */
    function faults(file) {
      const out = [];
      if (file.type !== 'FeatureCollection' || file['feature:mediatyp'] !== 'application/vnd.lm.detaljplan.v4+json') out.push('the file: its kind');
      file.features.forEach((f, i) => { if (f.type !== 'Feature' || f.geometry !== null) out.push(`[${i}]: no feature of the kind`); check(f.properties, isPlan(f) ? planObject : provision, `[${i}]`, out); });
      return out;
    }
    /** The requirements of the attributes that stop a delivery, each once. @param {any} file @returns {string[]} */
    function stops(file) {
      const out = new Set(faults(file).length ? ['DP-Krav-0004'] : []);
      const blank = (v) => (typeof v === 'string' ? !v.trim() : !!v && typeof v === 'object' && Object.values(v).some(blank));
      const plan = file.features.filter(isPlan)[0].properties; const info = plan.beslutsinformation || []; const force = plan.status === 'laga kraft';
      const recent = info.some((d) => String(d.datumPaborjat || '') > '2021-12-31');
      for (const { properties: p } of file.features) {
        if (blank(p)) out.add('BAS-006');
        const shapesOf = p.plangeometri || p.bestammelsegeometri || [];
        for (const g of shapesOf) {
          const m = g.geometrimetadata || {};
          if (m.osakertLage !== undefined || (recent && (!m.tidpunktForLagesbestamning || !m.lagesbestamningsmetodIPlan))) out.add('DP-0010');
          if (/^multi/.test(g.geometri.typ) || (p === plan && !/^(yta|kropp)$/.test(g.geometri.typ))) out.add(p === plan ? 'DP-0004' : 'DP-0018');
        }
        if (force && !p.kvalitetsbeskrivning) out.add('DP-0005');
        if (p !== plan && force && recent && !p.planbestammelsebeskrivning) out.add('DP-0012');
        if ((p.bestammelsevarde || []).some((v) => v.datatyp === 'decimaltal' && (!v.vardetyp || !v.enhet))) out.add('DP-0009');
      }
      if (force) {
        if (!plan.beteckning || !plan.planbeskrivning || file.features.length < 2) out.add('DP-0005');
        if (!info.some((d) => (d.beslutshandling || []).some((x) => x.innehall.includes('plankarta')))) out.add('DP-0014');
        if (!info.some((d) => ['diarienummerKommun', 'beslutstyp', 'beslutshandling', 'datumAntagande', 'datumLagakraft', 'genomforandetid', 'genomforandetidStartar'].every((k) => d[k] !== undefined && String(d[k])))) out.add('DP-0017');
      }
      return Array.from(out).sort();
    }
    return { faults, stops };
  });
})();
