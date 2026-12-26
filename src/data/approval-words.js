// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The words that say that something is approved or signed, in one place (B-406, P-2896). An AI may write none of them as a status: in a
 * model (ai/person-only), in an issue here or on a server (data/commands, data/commands-issues), nor in what a table writes in a model.
 * The words are those of the languages the app and its country packages have. A text that denies the approval, or asks for one, is none:
 * "Not approved", "För godkännande". Code is only looked through for words to show the person (`linesOf`), never refused by them: what
 * code does cannot be read out of its text. `said` reads any other word of a status the same way, such as an issue that is closed or a plan
 * in force, so that "not closed" and "ej antagen" are never read as a yes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/approval-words', [], () => {
    /** The stems, without accents: Swedish, Norwegian and Danish; English; German; Finnish; Icelandic and Faroese. */
    const APPROVE = 'godkann\\w*|godkand\\w*|godkant\\w*|godkjen\\w*|godkend\\w*|approv\\w*|genehm\\w*|freigeb\\w*|freigegeb\\w*|freigab\\w*|hyvaksy\\w*|sam[tþ]h?ykk\\w*|godkenn\\w*';
    const SIGN = 'signed|signerad\\w*|signerat|signeret|signert|undertecknad\\w*|undertecknat|underskrev\\w*|unterschrieb\\w*|unterzeichn\\w*|allekirjoitet\\w*|undirrita\\w*';
    const OTHER = 'accepted|accepterad\\w*|accepterat|akseptert|accepteret|akzeptiert|agreed|authori[sz]ed|ratified|certified|attesterad\\w*|attesterat|fastst[aä]lld\\w*|faststallt|abgenommen';
    const WORD = `(?:${APPROVE}|${SIGN}|${OTHER})`;
    /** What turns a word round, or puts it ahead of the person: not, un-, for, awaiting. */
    const NOT = '(?:not|never|no|non|un|dis|ej|inte|icke|ikke|ikki|ekki|ei|o|utan|without|uden|uten|nicht|nie|kein\\w*|ohne|un)';
    const AHEAD = '(?:for|till|to be|awaiting|awaits|pending|before|needs|requires|requested|vantar pa|invantar|infor|kraver|begar|ska|skall|bor|afventer|avventer|til|zur|zum|vor|wartet auf|ausstehend\\w*|beantragt\\w*)';
    const TURNED = new RegExp(`(?<!\\w)(?:${NOT} ?(?:yet |annu |an |noch |fully |helt )?|${AHEAD} (?:the |an |a |die |der |das |eine )?(?:be |bli |blive |werden )?)${WORD}(?: (?:pending|requested|required|needed|saknas|kravs|vantar|ausstehend))?`, 'g');
    const AFTER = new RegExp(`(?<!\\w)(?:approval|godkannande|genehmigung|freigabe) (?:pending|requested|required|needed|saknas|kravs|vantar|ausstehend|erforderlich|fehlt)`, 'g');
    const SAYS = new RegExp(`(?<!\\w)${WORD}(?!\\w)`);
    const ALONE = new RegExp(`^${WORD}$`);
    /** The same text for every way to write it: without accents and hidden signs, NOT_APPROVED and NotApproved as words. @param {any} v */
    const plain = (v) => String(v).normalize('NFKD').replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    /** Whether a status says that something is approved or signed; one that denies it or waits for it does not. @param {any} v */
    const approves = (v) => typeof v === 'string' && SAYS.test(plain(v).replace(AFTER, ' ').replace(TURNED, ' '));

    /** What turns a word round wherever it stands before it in the same clause, and what does so only next to it. */
    const FAR = /(?<!\w)(?:not|never|cannot|ej|inte|icke|ikke|ikki|ekki|nicht|nie|noch|annu|kein\w*|awaiting|awaits|pending|avventer|afventer|vantar|invantar|wartet|partly|partially|almost|nearly|delvis|nastan|teilweise|fast)(?!\w)/;
    const NEAR = new RegExp(`(?<!\\w)(?:${NOT}|${AHEAD})(?: (?:the|an|a|die|der|das|eine|be|been|being|bli|blive|vara|werden|vunnit|vinner|fatt))*$`);
    const LATER = /^(?:pending|requested|required|needed|saknas|kravs|vantar|ausstehend|erforderlich|fehlt)(?!\w)/;
    /** @type {Map<string, RegExp>} */ const readers = new Map();
    /**
     * Whether a text says one of these words: true when it does, false when each is denied, awaited, half done or asked about ("not yet
     * closed", "unresolved", "ej antagen", "nästan klar", "klar?"), null when it has none of them.
     * @param {any} v @param {string} words a pattern of whole words, in lower case with their accents @returns {boolean|null}
     */
    function said(v, words) {
      let re = readers.get(words); if (!re) { re = new RegExp(`(?<![\\p{L}\\p{N}])(un|o)?(?:${words})(?![\\p{L}\\p{N}])`, 'gu'); readers.set(words, re); }
      let out = /** @type {boolean|null} */ (null);
      for (const clause of String(v === null || v === undefined ? '' : v).normalize('NFC').split(/(?<=\?)|[.,;:()[\]\n]/)) {
        const s = clause.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}?]+/gu, ' ').trim();
        for (const m of s.matchAll(re)) {
          const before = plain(s.slice(0, m.index)); const after = plain(s.slice(m.index + m[0].length));
          if (!m[1] && !s.endsWith('?') && !FAR.test(before) && !NEAR.test(before) && !LATER.test(after)) return true;
          out = false;
        }
      }
      return out;
    }

    /** The names of what holds a status, and of what says by itself that something is approved, by whom and when. */
    const STATUS = /(?<!\p{L})(?:\w*status|state|tillstand|zustand|tilstand|tila)(?!\p{L})/u;
    const NAMED = new RegExp(`(?<!\\w)(?:${APPROVE}|${SIGN})(?!\\w)`);
    /** A type approval is a fact about a product, and what a person has to approve or how is none either. */
    const FACT = /\b(?:typ|type|typen|bauaufsichtliche\w*|ce|product|produkt)\s?(?:godk|approv|genehm|zulass)|(?:required|needs|requires|krav|kraver)\b/;
    const NO = /^(?:|0|false|no|nej|nein|nei|ei|none|null|n a|na|\$)$/;
    /** Whether a field or a property with this name and value says that something is approved or signed. @param {any} name @param {any} value @param {{own?: boolean}} [how] own: the name is the file's own word, so that a word alone in the value says it */
    function field(name, value, how = {}) {
      if (Array.isArray(value)) return value.some((v) => field(name, v, how));
      if (value === null || value === undefined) return false;
      // A value with its type, a list, bounds or a table ({type, value}, {list}, {lower, upper}) says what is in it; its type and unit say nothing.
      if (typeof value === 'object') return Object.entries(value).some(([k, v]) => k !== 'type' && k !== 'unit' && field(name, v, how));
      const n = plain(name); const v = plain(value);
      if (STATUS.test(n)) return approves(String(value)) || (/^(?:true|ja|yes|1)$/.test(v) && NAMED.test(n));
      if (NAMED.test(n.replace(AFTER, ' ').replace(TURNED, ' ')) && !FACT.test(n)) return !NO.test(v) && !(typeof value === 'string' && SAYS.test(v) && !approves(value)) && !/^(?:not|ej|inte|nicht|pending|awaiting|vantar)(?: |$)/.test(v);
      return !!how.own && typeof value === 'string' && ALONE.test(v);
    }
    /** What asks for rows or shows them says nothing about them. */
    const ASKS = new Set(['filter', 'filters', 'where', 'condition', 'conditions', 'code', 'sql', 'description', 'comment']);
    /** Whether something sent, at any depth, sets a field, a property ({name, value}) or an attribute that says so. @param {any} v @returns {boolean} */
    function sets(v) {
      if (Array.isArray(v)) return v.some(sets);
      if (!v || typeof v !== 'object') return false;
      if (typeof v.name === 'string' && 'value' in v && field(v.name, v.value, { own: true })) return true;
      return Object.entries(v).some(([k, x]) => !ASKS.has(k) && (sets(x) || field(k, x)));
    }
    const CODE = new RegExp(`(?<!\\w)(?:${APPROVE}|${SIGN})`);
    /** The lines of code that speak of approving or signing, counted from 1. @param {string} code @returns {number[]} */
    const linesOf = (code) => String(code || '').split('\n').flatMap((line, i) => (CODE.test(plain(line)) || /approval/i.test(line) ? [i + 1] : []));
    return { approves, said, field, sets, linesOf };
  });
})();
