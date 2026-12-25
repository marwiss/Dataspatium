// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older detailed plan's provisions read from its documents on this computer (P-1058): the text of a document as it is in the
 * workspace, or a page or a map sheet read as a picture (engines/ocr), divided into provisions with the designation each has, and for
 * each the provisions of today it may be, by the wording the catalogue has from the plan's day and what Boverket says is used instead.
 * Nothing is sent anywhere, and nothing is in the plan's list of provisions before the person has taken it.
 *
 * How sure a proposal is, is said in words, and only what can be tried makes it surer: how like the wordings are, whether the
 * designation is the same, whether the catalogue names one provision or several, and how well the picture could be read. What was read
 * is kept in the plan's notes (data/plan-work `found`, KEY) with where it stands; the proposals are worked out anew each time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-reading', ['data/datasets', 'data/plan-work', 'data/plan-catalog', 'data/plan-scan', 'data/plan-edit', 'data/plan-legend-marks'], (datasets, work, catalog, scan, planEdit, legendMarks) => {
    const KEY = 'read';
    /** The most pages read at a time, the most provisions kept, and the least a wording must be like one of the catalogue's. */
    const PAGES = 40; const MOST = 400; const LEAST = 0.35;
    const LEVELS = Object.freeze(['sure', 'likely', 'unclear']);
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim(); const flat = (v) => str(v).replace(/\s+/g, ' ');

    // ---- the provisions in a text --------------------------------------------------------------------------------------
    /** A designation: B, Bs II, BFII, e1, I, II or III. Not a word. */
    const MARK = '(?:[A-ZÅÄÖ][A-Za-zåäö]{0,2}\\d{0,2}|[a-zåäö]\\d{0,2}|[IVX]{1,4}v?)'; const MANY = `${MARK}(?:(?:\\s*,\\s*|\\s+(?:och|eller|jämte)\\s+|\\s+)${MARK}){0,8}`;
    const NAMED = new RegExp(`(?:^|\\s)med\\s+(${MANY})(?:\\s+och\\s+[a-zåäö-]+prickning)?\\s+(?:be|ut)?(?:teck|märk)[a-zåäö]*`, 'iu');
    const ALONE = new RegExp(`^${MARK}$`, 'u');
    /** Where a provision begins within a paragraph: "Med B betecknat område …", "Å med F betecknat …", "Å tomt som omfattar med …". */
    const BEGINS = /(?<=[.:;]\s+|^)(?=(?:Med|Å|På|Inom|Av|I)\s[^.]{0,90}?\sbeteckna(?:d|de|t|ts)\b)/u;
    /** The paragraph's own number: § 2, 2 §, Mom. 1, 1), a). */
    const NUMBER = /^(?:§+\s*\d{1,3}\s*[a-z]?(?=[\s.:)]|$)|\d{1,3}\s*(?:§|mom(?:ent)?\b)|mom(?:ent)?\.?\s*\d{1,2}|\d{1,2}[.)](?=\s)|[a-z]\)(?=\s))[.:)]?\s*/iu;
    /** A row of the legend: the designation, then what it means. */
    const ROW = new RegExp(`^(${MARK}(?:\\s*[-,]\\s*${MARK}|\\s+[IVX]{1,4}v?)?)\\s*[.:=–-]?\\s+(\\p{L}{4}.*)$`, 'u');
    /** Words that say that something is allowed, required or forbidden. */
    const RULES = /\b(får|få|må|ska|skall|skola|böra?|bör|högst|minst)\b/iu; const BUILDS = /bebygg|byggnad|uppför|använda|anordna|höjd|våning|tomt|tak|hus|mark|område|sätt|stängsel|utfart|ledning|trafik|plantera/iu;
    const plain = (s) => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    /** @param {string} mark @returns {string} the designation without spaces before a comma, or '' for a common word taken for one */
    const markOf = (mark) => { const m = flat(mark).replace(/\s+,/g, ','); return /^(av|en|ett|i|på|är|om|att|den|det|de|vid|se|ej|för|här|som|till|by|ny|nr|mom|kv|st|å|och|med|men|dag|km|år|kr|ha|cm|mm|art|typ)$/iu.test(m) && m !== 'I' ? '' : m; };

    /**
     * The provisions a text has. A provision is a sentence that says what a designation means or what may be done, or a row of the
     * legend. The rest (the reasons for the plan, its background) is left. @param {Array<{text: string, box?: number[], conf?: number, mark?: string, unknown?: boolean}>} paragraphs a page's, in order; mark: a designation read beside it; unknown: a row of the legend that the catalogue does not know
     * @returns {Array<{original: string, mark: string, where: string, row: boolean, unknown?: boolean, box?: number[], conf?: number}>}
     */
    function divide(paragraphs) {
      const out = []; let section = '';
      for (const p of paragraphs || []) {
        let text = flat(p.text); let where = '';
        for (let turn = 0; turn < 3; turn++) { const n = NUMBER.exec(text); if (!n) break; const own = n[0].trim().replace(/[.:]$/, ''); if (/§/.test(own)) { section = own; where = ''; } else where = own; text = text.slice(n[0].length); }
        if (!text) continue; const at = [section, where].filter(Boolean).join(' '); const near = str(p.mark); const more = Object.assign({}, p.box ? { box: p.box } : {}, typeof p.conf === 'number' ? { conf: p.conf } : {}, p.unsure ? { unsure: true } : {}, p.either ? { either: true } : {});
        if (p.unknown) { out.push(Object.assign({ original: text, mark: near, where: '', row: true, unknown: true }, more)); continue; }
        const row = ROW.exec(text);
        if (row && markOf(row[1]) && text.length < 200) { out.push(Object.assign({ original: row[2].trim(), mark: markOf(row[1]), where: '', row: true }, more)); continue; }
        const parts = text.split(BEGINS).map((s) => s.trim()).filter(Boolean);
        for (const s of parts) {
          const named = NAMED.exec(s); const hatched = /prickning|prickad|streckad|triangel|romb/iu.test(s) && /beteckn/iu.test(s);
          const rule = RULES.test(s) && BUILDS.test(s) && s.length > 24; const short = s.length < 90 && !/[.!?]\s*$/.test(s);
          if (named || hatched || rule || short) out.push(Object.assign({ original: s, mark: named ? markOf(named[1]) : near, where: named || rule || hatched ? at : '', row: short && !named && !rule && !hatched }, more));
        }
      }
      return out;
    }

    // ---- what a provision may be today ----------------------------------------------------------------------------------
    const COMMON = new Set(['med', 'beteckna', 'betecknat', 'betecknad', 'betecknade', 'omrade', 'far', 'och', 'eller', 'som', 'den', 'det', 'icke', 'inte', 'endast', 'andamal']);
    /** The words that tell provisions apart: folded, without the designation and the sign's variables. @param {string} s */
    const wordsOf = (s) => Array.from(new Set(plain(str(s).replace(/\[[^\]]*\]/g, ' ')).split(/[^a-z]+/).filter((w) => w.length > 2)));
    const numbersOf = (s) => (str(s).match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    /** Whether two words are the same but for a letter or two that the reading took wrong. @param {string} a @param {string} b */
    function alike(a, b) {
      if (a === b) return true; const most = Math.min(a.length, b.length) >= 9 ? 2 : Math.min(a.length, b.length) >= 5 ? 1 : 0; if (!most || Math.abs(a.length - b.length) > most) return false;
      let was = Array.from({ length: b.length + 1 }, (_x, i) => i);
      for (let i = 1; i <= a.length; i++) { const now = [i]; for (let j = 1; j <= b.length; j++) now[j] = Math.min(was[j] + 1, now[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); was = now; }
      return was[b.length] <= most;
    }
    /** The rows ready to be compared: their words, and how much each word tells. @param {any[]} rows */
    function indexed(rows) {
      const list = rows.map((row) => ({ row, words: wordsOf(row.formulering) })).filter((x) => x.words.length); const n = new Map(); for (const x of list) for (const w of x.words) n.set(w, (n.get(w) || 0) + 1);
      const weight = (w) => { const c = n.get(w) || 0; return (COMMON.has(w) ? 0.2 : 1) * (0.3 + Math.log((1 + list.length) / (1 + c))); };
      return { list, words: Array.from(n.keys()), weight, read: /** @type {Map<string, string>} */ (new Map()) };
    }
    /** How like a text is each row, 0 to 1, best first. @param {string} text @param {ReturnType<typeof indexed>} index @param {number} least */
    function compared(text, index, least) {
      // A word read a little wrong is taken for the catalogue's own.
      const known = (w) => { let k = index.read.get(w); if (k === undefined) { k = index.words.includes(w) ? w : index.words.find((x) => alike(x, w)) || w; index.read.set(w, k); } return k; };
      const own = Array.from(new Set(wordsOf(text).map(known))); const has = new Set(own); const sum = (ws) => ws.reduce((s, w) => s + index.weight(w) ** 2, 0); const mine = sum(own); if (!mine) return [];
      return index.list.map(({ row, words }) => ({ row, score: sum(words.filter((w) => has.has(w))) / Math.sqrt(mine * sum(words)) })).filter((x) => x.score >= least).sort((a, b) => b.score - a.score);
    }
    const markKeys = (mark) => str(mark).split(/[\s,]+/).filter((m) => m && !/^(och|eller|jämte)$/i.test(m));
    /** Whether a row of the catalogue has the designation, 1, has another one, -1, or neither can be told, 0. The case is part of it: Bh is not BH. */
    function sameMark(mark, row) { const has = str(row.beteckning).replace(/#/g, '').replace(/\[[^\]]*\]/g, '').trim(); const own = markKeys(mark); if (!has || !own.length || has.length > 6) return 0; return own.includes(has) ? 1 : -1; }
    /**
     * A designation whose letters look alike as capitals and small ones, and which the sheet's other letters do not tell: as the catalogue writes it for the wording when
     * the wording is that provision's own (Z a use, z a property), else as it was read and not sure (P-1801). @param {{mark: string, conf?: number}} p @param {any[]} options the wording's, from `propose`
     */
    function casedBy(p, options) {
      const has = Array.from(new Set(options.filter((o) => o.score >= 0.9).map((o) => str((o.old || o.entry).beteckning).replace(/#/g, '').trim()).filter((m) => m.toLowerCase() === p.mark.toLowerCase())));
      return has.length === 1 ? { mark: has[0] } : { conf: Math.min(p.conf === undefined ? 100 : p.conf, legendMarks.FAINT) };
    }
    /** The value a wording takes from a text: only when it takes one number, the text has one with a unit, and the height is not over an older zero. @param {string} template @param {string} text */
    function valuesIn(template, text) {
      const vars = planEdit.variablesOf(template); if (vars.length !== 1 || !/tal/i.test(vars[0].type) || /nollplan|\+/.test(text)) return {};
      const got = Array.from(str(text).matchAll(/(\d+(?:[.,]\d+)*)\s*(?:m2|m²|kvm|kvadratmeter|meter|m\b|grader|°|%|procent|våningar)/giu), (m) => m[1]); return got.length === 1 ? { [vars[0].name]: numbersOf(got[0])[0].replace('.', ',') } : {};
    }

    /** A provision of the catalogue in words, as it reads with the values it has; `[höjd]` where one is not known. @param {any} entry @param {Record<string, any>} [values] */
    const saidOf = (entry, values) => [str(entry.beteckning).replace(/#/g, '').replace(/\[[^\]]*\]/g, '').trim(), planEdit.shownTemplate(planEdit.provisionFields(entry, values || {}).formulering)].filter(Boolean).join(' ');

    let last = /** @type {{day: string, index: Promise<ReturnType<typeof indexed>>}|null} */ (null);
    /** The wordings a text is compared with: those of the plan's day, for an older plan those of the catalogue's first day, and without a day today's own. @param {string} day */
    function indexFor(day) {
      if (last && last.day === day) return last.index;
      const make = async () => { if (day) return indexed((await catalog.at(day < catalog.SINCE ? catalog.SINCE : day)).filter((r) => work.KINDS.includes(r.typ))); return indexed((await catalog.load()).rows.filter((r) => catalog.isCurrent(r) && work.KINDS.includes(r.typ) && !catalog.isOlder(r))); };
      const index = make(); last = { day, index }; index.catch(() => { if (last && last.index === index) last = null; }); return index;
    }

    /**
     * The provisions of today for what was read. The wordings are those of the plan's day; for a plan older than the catalogue those of its first day, and
     * without a day today's own, neither of which is ever sure. @param {Array<{original: string, mark: string, conf?: number}>} passages @param {string} day YYYY-MM-DD or ''
     * @returns {Promise<Array<{level: string, early: boolean, options: Array<{entry: any, old: any|null, score: number, among: number, level: string, values: Record<string, string>}>}>>} options: the best first, at most six
     */
    async function propose(passages, day) {
      const early = !!day && day < catalog.SINCE; const dated = !!day; const kinds = (e) => work.KINDS.includes(e.typ);
      const index = await indexFor(day);
      const out = [];
      for (const p of passages) {
        const hits = compared(p.original, index, dated ? LEAST : 0.5).map((x) => { const m = sameMark(p.mark, x.row); return Object.assign(x, { m, rank: x.score + (m > 0 ? 0.15 : m < 0 ? -0.1 : 0) }); }).sort((a, b) => b.rank - a.rank).slice(0, 6); const options = [];
        for (const hit of hits) {
          const ways = catalog.isCurrent(hit.row) ? [{ entry: hit.row, among: 1 }] : (await catalog.suggest(hit.row, p.original)).filter((w) => kinds(w.entry)).sort((a, b) => Number(catalog.isOlder(a.entry)) - Number(catalog.isOlder(b.entry)));
          for (const w of ways.slice(0, 4)) {
            if (options.some((o) => o.entry.uuid === w.entry.uuid)) continue;
            // Other numbers than the wording's own are another provision, unless they are the value it takes.
            const values = valuesIn(w.entry.formulering, p.original); const filled = Object.keys(values).length === planEdit.variablesOf(w.entry.formulering).length; const numbers = numbersOf(hit.row.formulering).join() === numbersOf(p.original).join();
            const sure = dated && !early && hit.score >= 0.93 && hit.m >= 0 && w.among === 1 && numbers && filled && (p.conf === undefined || p.conf >= 80);
            const level = sure ? 'sure' : hit.score >= 0.6 && hit.m >= 0 && dated && (p.conf === undefined || p.conf >= 50) ? 'likely' : 'unclear';
            options.push({ entry: w.entry, old: dated ? hit.row : null, score: Math.round(hit.score * 100) / 100, among: w.among, level, values });
          }
        }
        // Two wordings that are as like, and are different provisions today: the person has to choose.
        if (options.length > 1 && options[0].level === 'sure' && options[1].score >= options[0].score - 0.03 && options[1].old !== options[0].old) options[0].level = 'likely';
        out.push({ level: options.length ? options[0].level : 'unclear', early, options: options.slice(0, 6) });
      }
      return out;
    }

    // ---- the documents --------------------------------------------------------------------------------------------------
    /** The workspace's documents and pictures that can be read. @param {any[]} list the store's datasets @param {string} self the plan's own @returns {Array<{id: string, name: string, kind: 'pdf'|'image'|'text'}>} */
    function sources(list, self) {
      const seen = scan.candidates(list).filter((c) => c.id !== self).map((c) => ({ id: c.id, name: c.name, kind: /** @type {any} */ (c.kind) })); const has = new Set(seen.map((c) => c.id));
      return seen.concat((list || []).filter((d) => d && !d.trashed && d.kind === 'document' && !has.has(d.id)).map((d) => ({ id: d.id, name: d.name, kind: 'text' })));
    }
    /** The pages in "1-3, 5" among `all`; none given is every page. @param {string} said @param {number} all @returns {number[]|null} null when it is no such list */
    function pagesIn(said, all) {
      const s = str(said); if (!s) return Array.from({ length: all }, (_x, i) => i + 1); const out = new Set();
      for (const part of s.split(/[,;]\s*|\s+/).filter(Boolean)) { const m = /^(\d{1,4})(?:[-–](\d{1,4}))?$/.exec(part); if (!m) return null; const [a, b] = [Number(m[1]), Number(m[2] || m[1])]; if (a < 1 || b < a || b > all) return null; for (let i = a; i <= b; i++) out.add(i); }
      return Array.from(out).sort((a, b) => a - b);
    }
    /** A document's text by page, 0 for a document without pages. @param {string} id @param {string} file '' for all @returns {Promise<Map<number, Array<{text: string}>>>} */
    async function textOf(id, file) {
      const names = (await datasets.columns(id)).map((c) => c.name); const at = (n) => names.indexOf(n); const by = new Map(); if (at('text') < 0) return by;
      for (const r of await datasets.allRows(id)) { if (file && at('dokument') >= 0 && str(r[at('dokument')]) !== file) continue; const text = str(r[at('text')]); if (!text) continue; const page = Number(r[at('sida')]) || 0; if (!by.has(page)) by.set(page, []); by.get(page).push({ text }); }
      return by;
    }
    /** Lines as one text, a word divided at the end of a line whole again. @param {Array<{text: string}>} lines */
    const joined = (lines) => lines.reduce((all, l) => (!all ? l.text : /\p{L}-$/u.test(all) && /^\p{Ll}/u.test(l.text) ? all.slice(0, -1) + l.text : all + ' ' + l.text), '');
    /** The words of a picture as lines and paragraphs, those of the same block and paragraph; a row that begins with a designation is one of its own. */
    function grouped(words) {
      const lines = []; for (const w of words) { const last = lines[lines.length - 1]; if (last && last.key === w.line) last.words.push(w); else lines.push({ key: w.line, words: [w] }); }
      const out = []; let para = '';
      for (const l of lines) {
        const key = l.key.split('-').slice(0, 2).join('-'); const text = l.words.map((w) => w.text).join(' '); const last = out[out.length - 1]; const row = ROW.exec(text); const begins = NUMBER.test(text) || (row && markOf(row[1]) && text.length < 120);
        if (last && para === key && !begins) last.push({ text, words: l.words }); else out.push([{ text, words: l.words }]); para = key;
      }
      return out;
    }
    /** Lines as a paragraph, with the box round them as parts of the sides and how sure the reading was. */
    function paragraph(lines, width, height, mark = '') {
      const words = lines.flatMap((l) => l.words); const part = (v, all) => Math.min(1, Math.max(0, v / all));
      return Object.assign({ text: joined(lines), conf: Math.round(words.reduce((s, w) => s + w.confidence, 0) / words.length),
        box: [part(Math.min(...words.map((w) => w.box[0])), width), part(Math.min(...words.map((w) => w.box[1])), height), part(Math.max(...words.map((w) => w.box[0] + w.box[2])), width), part(Math.max(...words.map((w) => w.box[1] + w.box[3])), height)] }, mark ? { mark } : {});
    }
    /** The paragraphs of a picture out of its words. @param {Array<{text: string, confidence: number, box: number[], line: string}>} words @param {number} width @param {number} height */
    const paragraphsOf = (words, width, height) => grouped(words).map((lines) => paragraph(lines, width, height));
    /** How like a wording of the catalogue some lines must be to be a row of the legend, how many lines a row has at most, and how far to its left its designation may stand, in heights of a line. */
    const ROWS = 0.55; const TALL = 4; const BESIDE = 12;
    /**
     * As `paragraphsOf`, for a map sheet, whose legend often has its designations in boxes beside the text (P-1441): the rows then come as one paragraph without designations. Such a
     * paragraph is divided where its lines are most like the catalogue's wordings, and a row without a designation gets the one that stands to its left at the same height.
     * @param {Array<{text: string, confidence: number, box: number[], line: string}>} words @param {number} width @param {number} height @param {string} day the plan's @param {() => boolean} [halted] whether nobody waits for it any more
     * @param {Array<{p: any, left: number, top: number, bottom: number, tall: number}>} [bare] gets the rows of the legend that have no designation, and where their text stands, for data/plan-legend-marks
     * @param {Array<{p: any, lines: any[]}>} [loose] gets the other short texts, whose lines may be rows that the catalogue does not know (P-1694)
     * @returns {Promise<Array<{text: string, conf: number, box: number[], mark?: string}>>}
     */
    async function sheetParagraphs(words, width, height, day, halted = () => false, bare = [], loose = []) {
      const index = await indexFor(day); const out = []; let n = 0; const mean = (list) => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
      const marks = words.filter((w) => w.confidence >= 40 && ALONE.test(w.text) && markOf(w.text));
      const score = async (lines) => { if (++n % 6 === 0) await new Promise((r) => setTimeout(r, 0)); const hit = compared(joined(lines), index, ROWS)[0]; return hit ? hit.score : 0; };
      const beside = (lines) => {
        if (ROW.test(lines[0].text)) return ''; const own = new Set(lines[0].words); const tall = mean(lines[0].words.map((w) => w.box[3])); const left = Math.min(...lines[0].words.map((w) => w.box[0])); const mid = mean(lines[0].words.map((w) => w.box[1] + w.box[3] / 2));
        const near = marks.filter((m) => !own.has(m) && m.box[0] + m.box[2] <= left && left - m.box[0] - m.box[2] <= BESIDE * tall && Math.abs(m.box[1] + m.box[3] / 2 - mid) <= tall).sort((a, b) => b.box[0] - a.box[0])[0]; return near ? markOf(near.text) : '';
      };
      const put = (lines, row) => {
        const mark = row ? beside(lines) : ''; const p = paragraph(lines, width, height, mark); out.push(p); if (!row) loose.push({ p, lines }); else if (!mark && !ROW.test(lines[0].text)) bare.push(Object.assign({ p }, placeOfLines(lines)));
      };
      for (const lines of grouped(words)) {
        if (halted()) break; const all = joined(lines); const prose = /beteckn/iu.test(all) || NUMBER.test(all) || (RULES.test(all) && /[.!?]\s*$/.test(all));
        if (prose || lines.length < 2 || lines.length > 120) { if (!prose && lines.length <= TALL && await score(lines)) put(lines, true); else { const p = paragraph(lines, width, height, prose ? '' : beside(lines)); out.push(p); if (!prose && lines.length <= 120) loose.push({ p, lines }); } continue; }
        // The division that has the most lines in rows like the catalogue's: best[i] for the lines before i. A row's lines stand close under each other: what is further down is another row (P-1801).
        const near = (over, under) => { const [o, u] = [placeOfLines([over]), placeOfLines([under])]; return u.top - o.bottom <= 2 * o.tall; };
        const best = [{ gain: 0, from: 0, row: false }];
        for (let i = 1; i <= lines.length; i++) {
          let way = { gain: best[i - 1].gain, from: i - 1, row: false };
          for (let k = 1; k <= Math.min(TALL, i) && (k === 1 || near(lines[i - k], lines[i - k + 1])); k++) { const s = await score(lines.slice(i - k, i)); const gain = best[i - k].gain + (s - 0.45) * k; if (s && gain > way.gain) way = { gain, from: i - k, row: true }; }
          best.push(way);
        }
        const parts = []; for (let i = lines.length; i > 0; i = best[i].from) parts.unshift({ row: best[i].row, lines: lines.slice(best[i].from, i) });
        const rows = parts.filter((p) => p.row); if (!rows.length || (rows.length === 1 && parts.length > 1 && rows[0].lines.length < lines.length / 4)) { const p = paragraph(lines, width, height, beside(lines)); out.push(p); loose.push({ p, lines }); continue; }
        // Lines between the rows stay together, as they were read.
        for (const p of parts.reduce((/** @type {any[]} */ list, p) => { const was = list[list.length - 1]; if (was && !was.row && !p.row) was.lines = was.lines.concat(p.lines); else list.push(Object.assign({}, p)); return list; }, [])) put(p.lines, p.row);
      }
      return out;
    }
    /** Where some lines stand, in the picture's pixels: the first line's left, top and height, and the last one's bottom. @param {any[]} lines */
    const placeOfLines = (lines) => { const own = lines[0].words; return { left: Math.min(...own.map((w) => w.box[0])), top: Math.min(...own.map((w) => w.box[1])), bottom: Math.max(...lines.flatMap((l) => l.words.map((w) => w.box[1] + w.box[3]))), tall: own.reduce((n, w) => n + w.box[3], 0) / own.length }; };
    /** Whether a line may be a row that the catalogue does not know, and where its text begins: after a designation that was read with it, whose box is looked for beside the rest (P-1721). @param {any} l */
    function maybeRow(l) {
      if (!/\p{L}{4}/u.test(l.text)) return null; const from = ROW.test(l.text) ? l.words.findIndex((w) => /\p{L}{4}/u.test(w.text)) : 0; if (from < 0) return null;
      const words = l.words.slice(from); return { text: words.map((w) => w.text).join(' '), words };
    }
    /** A text's lines divided where one has a designation in a box of its own: that line and at most TALL in all, close under each other, are a row that the catalogue does not know. @param {any[]} lines @param {Array<{mark: string, conf: number}|null>} marks one for each line @param {number} width @param {number} height @param {string} [mark] the one read beside the first line with the rest of the sheet */
    function divided(lines, marks, width, height, mark = '') {
      const out = []; let rest = []; const flush = () => { if (rest.length) out.push(paragraph(rest, width, height, rest[0] === lines[0] ? mark : '')); rest = []; };
      for (let i = 0; i < lines.length;) {
        const m = marks[i]; if (!m) { rest.push(lines[i++]); continue; } flush(); let to = i + 1; const under = (l, was) => { const [a, b] = [placeOfLines([l]), placeOfLines([was])]; return a.top - b.bottom <= b.tall; }; while (to < lines.length && to - i < TALL && !marks[to] && under(lines[to], lines[to - 1])) to++;
        const p = paragraph([maybeRow(lines[i]) || lines[i]].concat(lines.slice(i + 1, to)), width, height, m.mark); out.push(Object.assign(p, { conf: Math.min(p.conf, m.conf), unknown: true }, m.either ? { either: true } : {})); i = to;
      }
      flush(); return out;
    }
    /** A designation that is all there is in a text, or ''. @param {string} text */
    const alone = (text) => { const m = flat(text); return new RegExp(`^${MARK}(?:\\s*[-,]\\s*${MARK}|\\s+[IVX]{1,4}v?)?$`, 'u').test(m) ? markOf(m) : ''; };
    const pictureOf = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'));

    const noteOf = (notes) => ((notes && notes.found) || []).find((f) => f.key === KEY) || { key: KEY, areas: [] };
    const whereOf = (p) => (p ? [p.dataset, p.file || '', p.page || ''].join('|') : '');
    const same = (a, b) => plain(a.original) === plain(b.original) && a.mark === b.mark;
    /**
     * Provisions read out of a document into the plan's notes, a page at a time; what is stopped keeps the pages that were read. A page read again gives its provisions
     * anew, but what the person has answered stays. @param {string} planId @param {{id: string, kind: string}} source @param {{file?: string, pages?: number[], day?: string, signal?: {stop?: boolean, end?: AbortController}, onProgress?: (done: number, all: number) => void, onBox?: (n: number, all: number) => void, read?: (picture: Blob, how?: {line?: boolean}) => Promise<{confidence: number, words?: any[], text?: string}>}} o
     *   signal: `stop` ends it before the next page, and `end` at once, in the middle of a page, whose reading nobody waits for then (P-1497); read: how a picture's text is read, asked for only when a page has no text of its own; line: the picture is a designation cut out by itself; onBox: how many of a sheet's boxes with a designation are read
     * @returns {Promise<{found: number, pages: number, boxesLeft: number}>} boxesLeft: the boxes over the ceiling, which were not read
     */
    async function take(planId, source, o) {
      const file = str(o.file); const written = source.kind === 'image' ? new Map() : await textOf(source.id, source.kind === 'pdf' ? file : ''); const pages = (source.kind === 'pdf' ? o.pages || [1] : [0]).slice(0, PAGES); let found = 0; let done = 0; let boxesLeft = 0; let small = 0;
      const halted = () => !!(o.signal && o.signal.stop); const end = o.signal && o.signal.end; const ended = end ? new Promise((ok) => { end.signal.addEventListener('abort', () => ok(null), { once: true }); }) : null;
      const ofPicture = async (place) => {
        const { canvas, small: less } = await scan.sheet(place); const { read } = o; if (!read) return []; if (less) small = Math.max(small, canvas.width, canvas.height);
        try {
          if (halted()) return []; const got = await read(await pictureOf(canvas)); if (halted()) return []; const bare = []; const loose = []; const [w, h] = [canvas.width, canvas.height]; const out = await sheetParagraphs(got.words || [], w, h, str(o.day), halted, bare, loose);
          // The designations that stand in boxes of their own are read one at a time, and the row is no surer than its designation (P-1495).
          const lines = loose.flatMap((x) => x.lines); const asked = bare.concat(lines.map((l) => { const row = maybeRow(l); return row && Object.assign({ unknown: true }, placeOfLines([row])); }));
          const { marks, unsure, left } = await legendMarks.marks(canvas, asked, (picture) => read(picture, { line: true }), alone, { halted, onStep: o.onBox }); boxesLeft += left; bare.forEach((r, i) => { const m = marks[i]; if (m) Object.assign(r.p, { mark: m.mark, conf: Math.min(r.p.conf, m.conf) }, m.either ? { either: true } : {}); else if (unsure[i]) r.p.unsure = true; });
          let at = bare.length; for (const x of loose) { const own = marks.slice(at, at + x.lines.length); at += x.lines.length; if (own.some(Boolean)) out.splice(out.indexOf(x.p), 1, ...divided(x.lines, own, w, h, x.p.mark)); } return out;
        } finally { canvas.width = 0; }
      };
      for (const page of pages) {
        if (halted()) break; if (o.onProgress) o.onProgress(done, pages.length);
        const place = source.kind === 'text' ? null : Object.assign({ dataset: source.id, kind: source.kind }, file ? { file } : {}, page ? { page } : {}); let paragraphs = source.kind === 'text' ? Array.from(written.values()).flat() : written.get(page) || [];
        if (!paragraphs.length && place && o.read) {
          const got = ofPicture(place); got.catch(() => {}); paragraphs = (await (ended ? Promise.race([got, ended]) : got)) || []; if (halted()) break;
        }
        // A short line that says nothing the catalogue knows is a heading, a street or a name on the map.
        const all = divide(paragraphs); const ways = await propose(all, str(o.day)); all.forEach((p, i) => { if (p.either) Object.assign(p, casedBy(p, ways[i].options)); }); const known = (i) => ways[i].options.length && ways[i].options[0].score >= 0.55; const kept = all.map((p, i) => (p.unknown && known(i) ? Object.assign({}, p, { unknown: false }) : p)).filter((p, i) => !p.row || p.unknown || known(i)); if (halted()) break; done++;
        const mine = Object.assign({}, place || { dataset: source.id, kind: 'text' });
        await work.write(planId, (notes) => {
          const note = noteOf(notes); const answered = note.areas.filter((a) => a.out || a.as || whereOf(a.at) !== whereOf(mine)); const room = kept.filter((p, i) => !answered.some((a) => whereOf(a.at) === whereOf(mine) && same(a, p)) && kept.findIndex((x) => same(x, p)) === i).slice(0, Math.max(0, MOST - answered.length)); found += room.length;
          const next = Object.assign({}, note, { areas: answered.concat(room.map((p, i) => Object.assign({ id: 'r' + Date.now().toString(36) + page + '-' + i, original: p.original, mark: p.mark, where: p.where, at: mine }, p.box ? { box: p.box } : {}, p.conf === undefined ? {} : { conf: p.conf }, p.unknown ? { unknown: true } : {}, p.unsure ? { unsure: true } : {}))) });
          return { found: notes.found.filter((f) => f.key !== KEY).concat([next]) };
        });
      }
      if (o.onProgress) o.onProgress(done, pages.length);
      return Object.assign({ found, pages: done, boxesLeft }, small ? { small } : {});
    }
    /**
     * What an AI service answered (data/plan-ai-read) into the plan's notes: in place of what waited for an answer and says the same, and of what a service said of these pages before.
     * @param {string} planId @param {any[]} items @param {any[]} places the pages asked about @returns {Promise<number>} how many are new
     */
    async function keepAsked(planId, items, places) {
      let added = 0; const asked = new Set(places.map(whereOf));
      await work.write(planId, (notes) => {
        const note = noteOf(notes); const said = (a) => items.some((i) => whereOf(i.place) === whereOf(a.at) && plain(i.original) === plain(a.original)); const kept = note.areas.filter((a) => a.out || a.as || !asked.has(whereOf(a.at)) || (!a.ai && !said(a)));
        const room = items.filter((i) => !kept.some((a) => whereOf(a.at) === whereOf(i.place) && same(a, i))).slice(0, Math.max(0, MOST - kept.length)); added = room.length;
        const next = Object.assign({}, note, { areas: kept.concat(room.map((i, n) => Object.assign({ id: 'a' + Date.now().toString(36) + '-' + n, original: i.original, mark: i.mark, where: '', at: i.place, ai: i.ai }, i.box ? { box: i.box } : {}))) });
        return { found: notes.found.filter((f) => f.key !== KEY).concat([next]) };
      });
      return added;
    }
    /** The proposals for a reading with what the service said: its choice first, and never surer than the service, the catalogue and the page are together. @param {any} got one of `propose`'s @param {any} ai the reading's */
    function withAsked(got, ai) {
      if (!ai) return got; const order = ['unclear', 'likely', 'sure']; const least = (a, b) => (order.indexOf(a) < order.indexOf(b) ? a : b); const first = got.options.find((w) => w.entry.uuid === ai.entry); const top = got.options[0];
      const options = got.options.map((w) => Object.assign({}, w, { level: w === first ? least(w.level, w === top ? ai.level : least(ai.level, 'likely')) : least(w.level, ai.found ? 'likely' : 'unclear'), asked: w === first })); options.sort((a, b) => Number(b.asked) - Number(a.asked));
      return Object.assign({}, got, { options, level: options.length ? options[0].level : 'unclear' });
    }
    /** What was read, with where each stands: '' to be answered, 'ok' taken into the list of provisions, 'out' left out. @param {any} notes */
    function readings(notes) { const have = new Set(((notes && notes.provisions) || []).map((p) => p.id)); return noteOf(notes).areas.map((a) => ({ id: a.id, original: str(a.original), mark: str(a.mark), where: str(a.where), conf: a.conf, at: a.at || null, box: a.box, ai: a.ai || null, unknown: !!a.unknown, unsure: !!a.unsure, state: a.as && have.has(a.as) ? 'ok' : a.out ? 'out' : '' })); }
    /** Where a reading stands, as a provision's place is kept: none for a document that has no picture. @param {any} r */
    const placeOf = (r) => (r.at && r.at.kind !== 'text' ? Object.assign({}, r.at, r.box ? { box: r.box } : {}) : null);
    /** The provision a reading becomes with one of its proposals, or none: the person's list has the same form. @param {string} id @param {any} r @param {any|null} way */
    const provisionOf = (id, r, way) => ({ id, kind: way ? way.entry.typ : 'egenskap', mark: r.mark, original: r.original, choice: way ? (catalog.isOlder(way.entry) ? 'older' : 'current') : '', entry: way ? way.entry.uuid : '', values: way ? way.values : {}, reason: '', turn: way && catalog.isOlder(way.entry) ? 'unread' : way ? (plain(way.entry.formulering) === plain(r.original) ? 'same' : 'reworded') : '', by: r.ai ? 'ai' : 'text', place: placeOf(r) });
    /** Whether a proposal can be taken as it is: every value its wording takes is known. One for a wording that is not interpreted wants the person's reason. @param {any|null} way */
    const whole = (way) => !!way && !catalog.isOlder(way.entry) && planEdit.variablesOf(way.entry.formulering).every((v) => way.values[v.name]);
    /** A provision taken from a reading: in the plan's list, and the reading answered, in one write. @param {string} planId @param {string} id the reading's @param {any} provision */
    const accept = (planId, id, provision) => work.write(planId, (notes) => ({ provisions: notes.provisions.concat([provision]), found: notes.found.map((f) => (f.key === KEY ? Object.assign({}, f, { areas: f.areas.map((a) => (a.id === id ? Object.assign({}, a, { as: provision.id, out: false }) : a)) }) : f)) }));
    /** A reading left out, or taken back. @param {string} planId @param {string} id @param {boolean} out */
    const leave = (planId, id, out) => work.write(planId, (notes) => ({ found: notes.found.map((f) => (f.key === KEY ? Object.assign({}, f, { areas: f.areas.map((a) => (a.id === id ? Object.assign({}, a, { out }) : a)) }) : f)) }));

    return { KEY, LEVELS, MOST_BOXES: legendMarks.MOST, divide, propose, sources, pagesIn, paragraphsOf, sheetParagraphs, take, keepAsked, withAsked, textOf, readings, placeOf, provisionOf, whole, accept, leave, valuesIn, saidOf };
  });
})();
