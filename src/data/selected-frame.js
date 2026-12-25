// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dataset chosen as `df` in the R and Python consoles (P-1519, G67): code that uses `df` without making it itself gets the dataset
 * marked in the list. A `df` that the person has made or changed is never replaced (r/dataspatium.R .dm_offer_df, python _offer_df).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/selected-frame', [], () => {
    /** The code without its strings and comments. @param {string} code */
    const bare = (code) => String(code).replace(/"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g, (m) => (m[0] === '#' ? '' : '""'));
    /** `df` as a name of its own: not a column (`x$df`, `x.df`), not R's function df(). */
    const NAME = /(^|[^\w.$@])df(?![\w(]|\s*\()/;
    /**
     * Whether the code reads `df` before it has given it a value: `df <- subset(df, …)` does, `df <- dm_read("x")` does not.
     * @param {string} code @returns {boolean}
     */
    function wants(code) {
      const text = bare(code);
      const m = NAME.exec(text);
      if (!m) return false;
      const rest = text.slice(m.index + m[0].length);
      const set = /^\s*(<<?-|=(?!=))/.exec(rest);
      if (!set) return !(/->>?\s*$/.test(text.slice(0, m.index + m[1].length)));
      return NAME.test(rest.slice(set[0].length).split(/[;\n]/)[0]);
    }
    return { wants };
  });
})();
