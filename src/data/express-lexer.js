// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * EXPRESS (ISO 10303-11) read into tokens, for the schema's rules in STEP-kod's box (P-99). tokenize is IFC-Schema-Viewer's
 * src/express/lexer.js (marwiss/IFC-Schema-Viewer, commit 857dd96): remarks are skipped, and each token is {t, v, s, e}, its kind
 * (id, num, str, op), its text, and its start and end offset in the source. rulePieces says which of a rule's names are attributes
 * of the record itself. The rules' texts are those IFClite's tables carry (vendor/ifc-lite-validate).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/express-lexer', [], () => {
    const OPERATORS = [":<>:", ":=:", ":=", "<=", ">=", "<>", "<*", "||", "**"];
    const SINGLE = new Set(";:,()[]{}.=<>+-*/\\|?#$&@^!%~`'\"");

    function isIdStart(c) {
      return (c >= "A" && c <= "Z") || (c >= "a" && c <= "z") || c === "_";
    }

    function isIdPart(c) {
      return isIdStart(c) || (c >= "0" && c <= "9");
    }

    function isDigit(c) {
      return c >= "0" && c <= "9";
    }

    /** Split EXPRESS source text into tokens; throws only on an unterminated remark or string. */
    function tokenize(text) {
      const tokens = [];
      const n = text.length;
      let i = 0;
      while (i < n) {
        const c = text[i];
        if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v") {
          i++;
          continue;
        }
        if (c === "(" && text[i + 1] === "*") {
          let depth = 1;
          const start = i;
          i += 2;
          while (i < n && depth > 0) {
            if (text[i] === "(" && text[i + 1] === "*") {
              depth++;
              i += 2;
            } else if (text[i] === "*" && text[i + 1] === ")") {
              depth--;
              i += 2;
            } else {
              i++;
            }
          }
          if (depth > 0) throw new SyntaxError(`unterminated remark at offset ${start}`);
          continue;
        }
        if (c === "-" && text[i + 1] === "-") {
          while (i < n && text[i] !== "\n") i++;
          continue;
        }
        if (c === "'") {
          const start = i;
          i++;
          for (;;) {
            if (i >= n) throw new SyntaxError(`unterminated string at offset ${start}`);
            if (text[i] === "'") {
              if (text[i + 1] === "'") {
                i += 2;
                continue;
              }
              i++;
              break;
            }
            i++;
          }
          tokens.push({ t: "str", v: text.slice(start, i), s: start, e: i });
          continue;
        }
        if (c === '"') {
          const start = i;
          const end = text.indexOf('"', i + 1);
          if (end < 0) throw new SyntaxError(`unterminated encoded string at offset ${start}`);
          i = end + 1;
          tokens.push({ t: "str", v: text.slice(start, i), s: start, e: i });
          continue;
        }
        if (isDigit(c)) {
          const start = i;
          while (i < n && isDigit(text[i])) i++;
          if (text[i] === "." && isDigit(text[i + 1] ?? "")) {
            i++;
            while (i < n && isDigit(text[i])) i++;
          }
          if ((text[i] === "E" || text[i] === "e") && /[+\-0-9]/.test(text[i + 1] ?? "")) {
            i++;
            if (text[i] === "+" || text[i] === "-") i++;
            while (i < n && isDigit(text[i])) i++;
          }
          tokens.push({ t: "num", v: text.slice(start, i), s: start, e: i });
          continue;
        }
        if (isIdStart(c)) {
          const start = i;
          while (i < n && isIdPart(text[i])) i++;
          tokens.push({ t: "id", v: text.slice(start, i), s: start, e: i });
          continue;
        }
        const op = OPERATORS.find((o) => text.startsWith(o, i));
        if (op) {
          tokens.push({ t: "op", v: op, s: i, e: i + op.length });
          i += op.length;
          continue;
        }
        if (SINGLE.has(c)) {
          tokens.push({ t: "op", v: c, s: i, e: i + 1 });
          i++;
          continue;
        }
        // Any other character (outside ASCII, for instance) is kept as an operator so that the parser can report it.
        tokens.push({ t: "op", v: c, s: i, e: i + 1 });
        i++;
      }
      return tokens;
    }

    /**
     * A rule's text cut into pieces {text, attr}: `attr` is the record's own attribute the piece names (Axis in Axis.Dim, ObjectType
     * in SELF\IfcObject.ObjectType), never another record's (Dim in Axis.Dim). A text that cannot be read is one piece.
     * @param {string} source @param {string[]} attributes the record's attributes' names @returns {Array<{text: string, attr: string|null}>}
     */
    function rulePieces(source, attributes) {
      const names = new Map(attributes.map((a) => [a.toUpperCase(), a]));
      let tokens = [];
      try { tokens = tokenize(source); } catch (_e) { return [{ text: source, attr: null }]; }
      const is = (i, v) => i >= 0 && tokens[i].v.toUpperCase() === v;
      // Behind a point only SELF's own: SELF.X, or SELF\IfcClass.X.
      const own = (i) => (is(i - 1, '.') ? is(i - 2, 'SELF') || (is(i - 3, '\\') && is(i - 4, 'SELF')) : !is(i - 1, '\\'));
      const out = []; let at = 0;
      tokens.forEach((k, i) => {
        const attr = k.t === 'id' && own(i) ? names.get(k.v.toUpperCase()) : undefined;
        if (!attr) return;
        if (k.s > at) out.push({ text: source.slice(at, k.s), attr: null });
        out.push({ text: k.v, attr });
        at = k.e;
      });
      if (at < source.length) out.push({ text: source.slice(at), attr: null });
      return out;
    }
    return { tokenize, rulePieces };
  });
})();
