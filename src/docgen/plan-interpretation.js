// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The interpretation of an older plan as an annex in Word (P-1059): each provision as the old plan has it beside what it became,
 * what kind of interpretation that is and why, where it stands in the document, who proposed it and who reviewed it; then each
 * area with where its outline comes from, its usability and its quality. It holds what the plan file has no room for. The words are
 * Swedish in every language of the app, since the document is a Swedish municipality's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-interpretation', ['docgen/markdown', 'data/plan-exchange'], (markdown, exchange) => {
    const lit = (v) => markdown.literal(String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim()) || '–';
    const TURN = { same: 'Oförändrad', reworded: 'Språkligt ändrad', split: 'Delad', adjusted: 'Justerad', unread: 'Otolkad' };
    const BY = { person: 'Människa', lines: 'Linjesökning', ai: 'AI' };
    const LINE = { map: 'Ritad efter plankartan', property: 'Tagen från fastighetsgräns', corrected: 'Justerad till förbättrad fastighetsgräns' };
    const KIND = { planomrade: 'Plangräns', anvandning: 'Användning', egenskap: 'Egenskap' };
    const STATE = { ok: 'Granskad', unsure: 'Osäker', '': 'Inte granskad' };
    const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''];
    const review = (x) => [STATE[x.state], [x.who, x.day].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    /** A place in words: the document, the page and how far down it. @param {any} place @param {(id: string) => string} nameOf */
    function placeText(place, nameOf) {
      if (!place) return '';
      const box = place.box ? `${Math.round(place.box[0] * 100)}–${Math.round(place.box[2] * 100)} % från vänster, ${Math.round(place.box[1] * 100)}–${Math.round(place.box[3] * 100)} % uppifrån` : '';
      return [place.file || nameOf(place.dataset), place.page ? `sidan ${place.page}` : '', box].filter(Boolean).join(', ');
    }
    const quality = (q) => (q ? `Korrigerade gränser: ${q.korrigeradeGranser ? 'ja' : 'nej'}. Kontrollerat planeringsunderlag: ${q.kontrolleratPlaneringsunderlag ? 'ja' : 'nej'}.` : '');
    /**
     * @param {any} info the plan's facts @param {any[]} items from data/plan-work reviews @param {{nameOf: (id: string) => string, factsOf: (item: any) => any, placeOf: (row: any) => any, became: (p: any) => string, open?: any[]}} o
     *   open: provisions nobody has decided
     */
    function toMarkdown(info, items, o) {
      const provisions = items.filter((x) => x.type === 'provision'); const areas = items.filter((x) => x.type === 'area'); const left = items.filter((x) => !x.state).length;
      const name = String((info && (info.namn || info.beteckning)) || '');
      return ['# Tolkningsbilaga', '', name ? `**${lit(name)}**` : '', '', exchange.DIGITISED, '',
        left || (o.open || []).length ? `Arbetet är inte klart: ${left} av ${items.length} tolkningar och ytor är inte granskade, och ${(o.open || []).length} bestämmelser är inte avgjorda.` : 'Alla tolkningar och ytor är granskade.', '',
        '## Bestämmelser', '', ...(provisions.length ? table(['I planen', 'Tolkning', 'Slag', 'Orsak', 'Plats i handlingen', 'Förslag av', 'Granskning'], provisions.map((x) => {
          const p = x.provision; const f = o.factsOf(x);
          return [lit([p.mark, p.original].filter(Boolean).join(' ')), p.choice === 'out' ? 'Tas inte med' : lit(o.became(p)), TURN[p.turn] || '–', lit(p.reason), lit(placeText(p.place, o.nameOf)), BY[p.by], lit([review(x), f.beskrivningAnvandbarhet].filter(Boolean).join('. '))];
        })) : ['Inga bestämmelser är avgjorda.', '']),
        ...((o.open || []).length ? ['Inte avgjorda:', '', ...(o.open || []).map((p) => `- ${lit([p.mark, p.original].filter(Boolean).join(' '))}`), ''] : []),
        '## Gränser och ytor', '', ...(areas.length ? table(['Yta', 'Gräns', 'Förslag av', 'Plats i plankartan', 'Användbarhet', 'Kvalitet', 'Granskning'], areas.map((x) => {
          const f = o.factsOf(x);
          return [lit([KIND[x.row.objekttyp], x.row.objekttyp === 'planomrade' ? '' : [x.row.beteckning, x.row.formulering].filter(Boolean).join(' ')].filter(Boolean).join(': ')), LINE[x.line] || '–', BY[x.by], lit(placeText(o.placeOf(x.row), o.nameOf)), lit([f.anvandbarhet, f.beskrivningAnvandbarhet].filter(Boolean).join('. ')), lit(quality(f.kvalitetsbeskrivning)), lit(review(x))];
        })) : ['Inga ytor är ritade.', ''])].join('\n');
    }
    /** @param {string} id the plan's dataset @param {any} meta @param {any[]} rows @returns {Promise<Blob>} */
    async function toDocx(id, meta, rows) {
      await D.ensure(['bearbeta']);
      const work = D.require('data/plan-work'); const review_ = D.require('data/plan-review'); const cat = await D.require('data/plan-catalog').load(); const datasets = D.require('data/datasets');
      const notes = await work.read(id); const names = new Map(); const items = work.reviews(notes, rows);
      const places = notes.provisions.map((p) => p.place).concat(notes.scans).filter(Boolean);
      for (const p of places) if (!names.has(p.dataset)) { const ds = await datasets.get(p.dataset); names.set(p.dataset, ds ? ds.name : ''); }
      const became = (p) => { const e = p.entry && cat.byId.get(p.entry); const drawn = work.drawn(rows, p)[0]; return drawn ? [drawn.beteckning, drawn.formulering].filter(Boolean).join(' ') : e ? [String(e.beteckning || '').replace(/#/g, ''), e.formulering].filter(Boolean).join(' ') : ''; };
      const text = toMarkdown(meta.plan || {}, items, { nameOf: (x) => names.get(x) || '', factsOf: (x) => review_.factsOf(x, meta.plan), placeOf: (row) => review_.placeOf(row, notes), became, open: notes.provisions.filter((p) => !p.choice) });
      return D.require('docgen/builders-office').toDocx(markdown.parse(text), { title: `Tolkningsbilaga ${meta.name}` });
    }
    return { toMarkdown, toDocx, placeText };
  });
})();
