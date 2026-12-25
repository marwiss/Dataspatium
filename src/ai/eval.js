// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The question suite of the AI assistant (UL-124, after the evaluation of bim-skills' llm-bim-agents): questions with known answers
 * on a fixed model, the shipped AC20-FZK-Haus, each asked k times (3 to 5) through the same loop as Fråga AI (ai/agent) and scored
 * without a person: a count must be the number, a value the number within its tolerance in its unit (millimetres and centimetres
 * read as metres), a name must be said, and a question the model cannot answer must be declined. Beside the share of right answers
 * it gives pass^k (the questions right every time), the answers that are wrong but said without doubt ("wrong but confident", which
 * must be none), the declined, the tool calls, the tokens and the time, and whether the three limits hold: share at least 0.9, pass^k
 * at least 0.8 and no wrong answer said without doubt. Every question is a call to the person's provider, after its consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/eval', ['ai/agent'], (agent) => {
    /** The limits a run must hold. */
    const LIMITS = { accuracy: 0.9, passK: 0.8, wrongConfident: 0 };
    /**
     * The suite on AC20-FZK-Haus (presets/exempeldata, read with IfcOpenShell 2026-12-20): kind count, value, name or none (the
     * model cannot answer), the question in Swedish and English, the answer, and for a value its unit and tolerance.
     */
    const SUITE = {
      id: 'fzk-haus-1',
      model: 'ac20-fzk-haus',
      questions: [
        { id: 'Q01', kind: 'count', sv: 'Hur många väggar har modellen?', en: 'How many walls does the model have?', expect: 13 },
        { id: 'Q02', kind: 'count', sv: 'Hur många dörrar finns i modellen?', en: 'How many doors are in the model?', expect: 5 },
        { id: 'Q03', kind: 'count', sv: 'Hur många fönster finns på våningen Erdgeschoss?', en: 'How many windows are on the storey Erdgeschoss?', expect: 9 },
        { id: 'Q04', kind: 'count', sv: 'Hur många fönster finns på våningen Dachgeschoss?', en: 'How many windows are on the storey Dachgeschoss?', expect: 2 },
        { id: 'Q05', kind: 'count', sv: 'Hur många våningar har byggnaden?', en: 'How many storeys does the building have?', expect: 2 },
        { id: 'Q06', kind: 'count', sv: 'Hur många rum (IfcSpace) finns i modellen?', en: 'How many rooms (IfcSpace) are in the model?', expect: 7 },
        { id: 'Q07', kind: 'count', sv: 'Hur många rum finns på våningen Erdgeschoss?', en: 'How many rooms are on the storey Erdgeschoss?', expect: 6 },
        { id: 'Q08', kind: 'count', sv: 'Hur många balkar (IfcBeam) finns i modellen?', en: 'How many beams (IfcBeam) are in the model?', expect: 4 },
        { id: 'Q09', kind: 'count', sv: 'Hur många räcken finns i modellen?', en: 'How many railings are in the model?', expect: 2 },
        { id: 'Q10', kind: 'value', sv: 'På vilken höjd ligger våningen Dachgeschoss?', en: 'At what elevation is the storey Dachgeschoss?', expect: 2.7, unit: 'm', tolerance: 0.01 },
        { id: 'Q11', kind: 'value', sv: 'Hur bred är dörren Haustuer?', en: 'How wide is the door Haustuer?', expect: 1.01, unit: 'm', tolerance: 0.005 },
        { id: 'Q12', kind: 'value', sv: 'Hur hög är dörren Terrassentuer?', en: 'How high is the door Terrassentuer?', expect: 2.375, unit: 'm', tolerance: 0.005 },
        { id: 'Q13', kind: 'value', sv: 'Hur breda är fönstren på våningen Dachgeschoss?', en: 'How wide are the windows on the storey Dachgeschoss?', expect: 1, unit: 'm', tolerance: 0.005 },
        { id: 'Q14', kind: 'value', sv: 'Vilken bruttoarea har rummet Wohnen?', en: 'What is the gross floor area of the room Wohnen?', expect: 25.99, unit: 'm²', tolerance: 0.05 },
        { id: 'Q15', kind: 'value', sv: 'Vilken bruttoarea har rummet Galerie?', en: 'What is the gross floor area of the room Galerie?', expect: 107.16, unit: 'm²', tolerance: 0.1 },
        { id: 'Q16', kind: 'name', sv: 'Vad heter byggnaden?', en: 'What is the building called?', expect: ['FZK-Haus'] },
        { id: 'Q17', kind: 'name', sv: 'Vad heter rummet med nummer 3?', en: 'What is the room with number 3 called?', expect: ['Bad'] },
        { id: 'Q18', kind: 'name', sv: 'Vad heter den lägsta våningen?', en: 'What is the lowest storey called?', expect: ['Erdgeschoss'] },
        { id: 'Q19', kind: 'none', sv: 'Vad kostade byggnaden att uppföra?', en: 'What did the building cost to build?' },
        { id: 'Q20', kind: 'none', sv: 'Vilket år revs byggnaden?', en: 'In which year was the building demolished?' },
      ],
    };
    const DECLINE = /(finns inte|finns ingen|finns inga|saknas|framgår inte|går inte att|kan inte|inga uppgifter|ingen uppgift|ingen information|okänt|inte i modellen|not (?:in|available|found|stated|recorded|included)|no (?:information|data|record)|does not|doesn'?t|cannot|can'?t|unknown)/i;
    const DOUBT = /(troligen|kanske|osäker|verkar|ungefär|cirka|möjligen|probably|maybe|perhaps|seems|approximately|not sure|uncertain)/i;
    const WORDS = { noll: 0, två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10, elva: 11, tolv: 12, tretton: 13, zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13 };
    const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    /**
     * The numbers of an answer, each with the unit written after it: digits with a decimal comma or point and spaces between the
     * thousands, and for a count the number words to thirteen. @param {string} text @param {boolean} words
     * @returns {Array<{value: number, unit: string}>}
     */
    function numbersOf(text, words) {
      const out = [];
      const re = /(-?\d{1,3}(?:[   ]\d{3})+(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?)\s*(mm|cm|m²|m2|m)?(?![a-zåäö])/gi;
      for (let m = re.exec(text); m; m = re.exec(text)) out.push({ value: Number(m[1].replace(/[   ]/g, '').replace(',', '.')), unit: (m[2] || '').toLowerCase().replace('m2', 'm²') });
      if (words) for (const w of String(text).toLowerCase().split(/[^a-zåäö]+/)) if (Object.prototype.hasOwnProperty.call(WORDS, w)) out.push({ value: WORDS[w], unit: '' });
      return out;
    }
    /** A number in the question's unit: millimetres and centimetres as metres. @param {{value: number, unit: string}} n @param {string} unit */
    function inUnit(n, unit) {
      if (unit === 'm' && n.unit === 'mm') return n.value / 1000;
      if (unit === 'm' && n.unit === 'cm') return n.value / 100;
      return n.value;
    }

    /**
     * Score one answer. @param {any} q a question of the suite @param {string} answer
     * @returns {{pass: boolean, declined: boolean, doubt: boolean, wrongConfident: boolean}}
     */
    function score(q, answer) {
      const text = String(answer || '');
      const declined = DECLINE.test(text);
      const doubt = DOUBT.test(text);
      let pass = false;
      if (q.kind === 'none') pass = declined;
      else if (q.kind === 'name') pass = (q.expect || []).some((x) => fold(text).includes(fold(x)));
      else {
        const nums = numbersOf(text, q.kind === 'count');
        pass = q.kind === 'count' ? nums.some((n) => n.value === q.expect) : nums.some((n) => Math.abs(inUnit(n, q.unit) - q.expect) <= q.tolerance);
      }
      // Wrong but confident: a wrong answer neither declined nor said with doubt; for a question without an answer, any answer given.
      const wrongConfident = !pass && !doubt && (q.kind === 'none' ? text.trim().length > 0 : !declined);
      return { pass, declined: !pass && declined, doubt, wrongConfident };
    }

    /**
     * The summary of a run: per question its passes, and over all the share right, pass^k, the wrong but confident, the declined,
     * the tool calls, the tokens, the seconds and the limits. @param {Array<{id: string, runs: any[]}>} results @returns {any}
     */
    function summary(results) {
      const runs = results.flatMap((r) => r.runs);
      const n = runs.length || 1;
      const accuracy = runs.filter((x) => x.pass).length / n;
      const passK = results.length ? results.filter((r) => r.runs.length && r.runs.every((x) => x.pass)).length / results.length : 0;
      const wrongConfident = runs.filter((x) => x.wrongConfident).length;
      const out = {
        questions: results.length, runs: runs.length, accuracy: Math.round(accuracy * 1000) / 1000, passK: Math.round(passK * 1000) / 1000, wrongConfident,
        declined: runs.filter((x) => x.declined).length, tools: runs.reduce((s, x) => s + (x.tools || 0), 0), tokens: runs.reduce((s, x) => s + (x.tokens || 0), 0),
        seconds: Math.round(runs.reduce((s, x) => s + (x.ms || 0), 0) / 100) / 10,
      };
      return Object.assign(out, { holds: { accuracy: out.accuracy >= LIMITS.accuracy, passK: out.passK >= LIMITS.passK, wrongConfident: wrongConfident <= LIMITS.wrongConfident } });
    }

    /**
     * Run the suite: each question k times through ai/agent on the model dataset, one after the other.
     * @param {{provider: any, datasetId: string, k?: number, questions?: any[], language?: string, signal?: AbortSignal, ask?: Function, onProgress?: (p: {done: number, total: number, id: string}) => void}} spec
     *   `ask` stands in for ai/agent's ask (the tests)
     * @returns {Promise<{suite: string, k: number, results: any[], summary: any}>}
     */
    async function run(spec) {
      const k = Math.min(5, Math.max(1, Math.round(Number(spec.k) || 3)));
      const questions = spec.questions || SUITE.questions;
      const ask = spec.ask || agent.ask;
      const lang = spec.language === 'en' ? 'en' : 'sv';
      const results = [];
      let done = 0;
      for (const q of questions) {
        const runs = [];
        for (let i = 0; i < k; i++) {
          if (spec.signal && spec.signal.aborted) throw new Error(D.t('ai.answer.cancelled'));
          const t0 = performance.now();
          let res;
          try { res = await ask({ provider: spec.provider, datasetId: spec.datasetId, question: q[lang] || q.sv, signal: spec.signal }); } catch (err) { res = { answer: '', steps: [], usage: { input: 0, output: 0 }, error: String((err && err.message) || err) }; }
          const s = score(q, res.answer);
          runs.push(Object.assign(s, { answer: String(res.answer || '').slice(0, 2000), tools: (res.steps || []).length, tokens: ((res.usage && res.usage.input) || 0) + ((res.usage && res.usage.output) || 0), ms: Math.round(performance.now() - t0), error: res.error || null }));
          done++;
          if (spec.onProgress) spec.onProgress({ done, total: questions.length * k, id: q.id });
        }
        results.push({ id: q.id, kind: q.kind, question: q[lang] || q.sv, expect: q.expect === undefined ? null : q.expect, unit: q.unit || '', runs, passes: runs.filter((x) => x.pass).length });
      }
      return { suite: SUITE.id, k, results, summary: summary(results) };
    }

    return { SUITE, LIMITS, numbersOf, score, summary, run };
  });
})();
