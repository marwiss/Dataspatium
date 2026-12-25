// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The formula of a schedule's calculated column (P-135): numbers with a decimal point, the identifiers of the columns before it,
 * + - * / and parentheses, and round(x, decimals), abs(x), sqrt(x), min(a, b, …) and max(a, b, …). Parsed into a tree and counted
 * from it, never run as code. A formula with a value missing (or that is no number), or divided by zero, gives no value.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/formula', [], () => {
    const MAX_LENGTH = 500;
    const MAX_DEPTH = 50;
    /** The functions with the fewest and the most arguments they take. */
    const FUNCTIONS = new Map([
      ['round', { min: 1, max: 2, run: (v) => { const k = 10 ** Math.min(6, Math.max(0, Math.round(v[1] || 0))); return Math.round(v[0] * k) / k; } }],
      ['abs', { min: 1, max: 1, run: (v) => Math.abs(v[0]) }],
      ['sqrt', { min: 1, max: 1, run: (v) => Math.sqrt(v[0]) }],
      ['min', { min: 1, max: 20, run: (v) => Math.min(...v) }],
      ['max', { min: 1, max: 20, run: (v) => Math.max(...v) }],
    ]);
    const fail = (formula, at) => new Error(D.t('schedule.err.formula', { formula: String(formula).slice(0, 100), at: at || D.t('schedule.err.formula.end') }));

    /**
     * A formula parsed. Throws where it cannot be read or names a column that is not known.
     * @param {string} text @param {(name: string) => boolean} known whether a column of that identifier stands before this one
     * @returns {{refs: string[], run: (values: Map<string, any>) => number|null}}
     */
    function parse(text, known) {
      const s = String(text === null || text === undefined ? '' : text).trim();
      if (!s || s.length > MAX_LENGTH) throw fail(s, s ? s.slice(0, 10) : '');
      const tokens = [];
      const re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/(),]))/y;
      for (let i = 0; i < s.length;) {
        re.lastIndex = i;
        const m = re.exec(s);
        if (!m) { if (!s.slice(i).trim()) break; throw fail(s, s.slice(i).trim().slice(0, 10)); }
        tokens.push(m[1] !== undefined ? { n: Number(m[1]), t: m[1] } : m[2] !== undefined ? { id: m[2], t: m[2] } : { op: m[3], t: m[3] });
        i = re.lastIndex;
      }
      let p = 0; const refs = new Set();
      const peek = (op) => !!tokens[p] && tokens[p].op === op;
      const take = (op) => { if (!peek(op)) throw fail(s, tokens[p] && tokens[p].t); p++; };
      const deeper = (d) => { if (d > MAX_DEPTH) throw fail(s, tokens[p] && tokens[p].t); return d + 1; };
      function sum(d) {
        let a = product(deeper(d));
        while (peek('+') || peek('-')) { const op = tokens[p++].op; a = { op, a, b: product(d + 1) }; }
        return a;
      }
      function product(d) {
        let a = unary(d);
        while (peek('*') || peek('/')) { const op = tokens[p++].op; a = { op, a, b: unary(d) }; }
        return a;
      }
      function unary(d) {
        if (peek('-')) { p++; return { op: 'neg', a: unary(deeper(d)) }; }
        const x = tokens[p];
        if (!x) throw fail(s, '');
        if (x.n !== undefined) { p++; return { n: x.n }; }
        if (x.id !== undefined) {
          p++;
          if (peek('(')) {
            const fn = FUNCTIONS.get(x.id.toLowerCase());
            if (!fn) throw fail(s, x.id);
            p++;
            const args = [sum(d)];
            while (peek(',')) { p++; args.push(sum(d)); }
            take(')');
            if (args.length < fn.min || args.length > fn.max) throw fail(s, x.id);
            return { fn, args };
          }
          if (!known(x.id)) throw fail(s, x.id);
          refs.add(x.id);
          return { ref: x.id };
        }
        take('(');
        const inner = sum(d);
        take(')');
        return inner;
      }
      const tree = sum(0);
      if (p < tokens.length) throw fail(s, tokens[p].t);
      function value(x, values) {
        if (x.n !== undefined) return x.n;
        if (x.ref) { const v = values.get(x.ref); return typeof v === 'number' ? v : NaN; }
        if (x.fn) return x.fn.run(x.args.map((a) => value(a, values)));
        const a = value(x.a, values);
        if (x.op === 'neg') return -a;
        const b = value(x.b, values);
        return x.op === '+' ? a + b : x.op === '-' ? a - b : x.op === '*' ? a * b : b === 0 ? NaN : a / b;
      }
      return { refs: Array.from(refs), run: (values) => { const v = value(tree, values); return Number.isFinite(v) ? v : null; } };
    }
    return { parse, FUNCTIONS: Array.from(FUNCTIONS.keys()) };
  });
})();
