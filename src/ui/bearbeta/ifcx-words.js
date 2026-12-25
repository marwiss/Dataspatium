// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How what an IFC5 model says is shown (G521): a property by its own name and not its whole path in the schema, a class as IfcWall and not
 * as JSON. What the file says word for word stands in the tip.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifcx-words', ['ui/base'], (base) => {
    const { t } = base;
    const CLASS = 'bsi::ifc::class';
    const last = (name) => (name === CLASS ? t('ifcxgraph.edit.class') : String(name).split('::').pop() || String(name));
    /** A property's name. Where two in the same list would be called the same, each keeps its whole name. @param {string} name @param {Iterable<string>} [among] the names beside it */
    function nameOf(name, among = []) {
      const short = last(name);
      for (const other of among) if (other !== name && last(other) === short) return name;
      return short;
    }
    /** A value: what has a code (a class, a material) is its code. @param {any} value */
    function valueOf(value) {
      if (!value || typeof value !== 'object') return String(value);
      return typeof value.code === 'string' && value.code ? value.code : JSON.stringify(value);
    }
    /** What the file says word for word, where that is not what is shown. @param {string} name @param {any} value @param {string} label */
    function rawOf(name, value, label) {
      const coded = !!value && typeof value === 'object' && valueOf(value) !== JSON.stringify(value);
      return label === name && !coded ? undefined : coded ? `${name}: ${JSON.stringify(value)}` : name;
    }
    return { nameOf, valueOf, rawOf };
  });
})();
