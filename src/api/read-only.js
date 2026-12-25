// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The read-only check of the database families whose endpoints take the user's own query (ArangoDB's AQL, SurrealDB's SurrealQL),
 * as the bridge checks SQL: a query with a word that writes, outside strings, comments and quoted names, is not sent. It is a guard
 * and not a guarantee; a user with read access only in the database is (presets/help/sv/kallor.md says so). api/request runs it for an
 * endpoint with `readOnly: {language, param}`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/read-only', [], () => {
    /**
     * Per language: what is left out before the words are looked for (strings, quoted names and comments, matched from the left so that
     * a quote inside a comment or a comment sign inside a string counts as neither), and the words. A word after a dot, `$` or `@` is an
     * attribute, a parameter or a bind variable, not a statement.
     */
    const LANGUAGES = {
      // AQL's data-modification operations.
      aql: {
        skip: /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|´(?:[^´\\]|\\.)*´|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
        words: /(?<![.\w$@])(insert|update|replace|remove|upsert)\b/i,
      },
      // SurrealQL's statements that change data, the schema, access or live queries, and the functions that may write (the
      // database's own fn::) or reach other services (http::, api::).
      surrealql: {
        skip: /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|⟨[^⟩]*⟩|(?:--|\/\/|#)[^\n]*|\/\*[\s\S]*?\*\//g,
        words: /(?<![.\w$])(create|insert|update|upsert|delete|relate|define|remove|alter|rebuild|kill|live|access)\b|(?<![.\w$])(fn|http|api)::/i,
      },
    };
    /**
     * The first word that makes a query write, in capitals (`FN::` for a function), or null when it only reads.
     * @param {string} language 'aql' or 'surrealql' @param {any} text @returns {string|null}
     */
    function writes(language, text) {
      const lang = LANGUAGES[language];
      if (!lang) throw new Error('read-only: unknown language ' + language);
      const bare = String(text === undefined || text === null ? '' : text).replace(lang.skip, ' ');
      const m = lang.words.exec(bare);
      return m ? (m[1] || m[2] + '::').toUpperCase() : null;
    }
    /**
     * Throw, in the user's words, when a query would write. @param {string} language @param {any} text
     */
    function check(language, text) {
      const word = writes(language, text);
      if (word) throw new Error(D.t('families.err.readonly', { word }));
    }
    return { LANGUAGES, writes, check };
  });
})();
