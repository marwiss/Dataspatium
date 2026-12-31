// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The findings of a change set's preview in the app's language (K46): IfcOpenShell's schema check and the wheel's own check of the
 * relationships write English, the schema check with the whole instance in it. What is met most often is said here as which object
 * and what is wrong with it; a message that matches nothing is shown as it was written, so that nothing is lost.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/finding-words', ['ui/base'], (base) => {
    const { t } = base;
    /** [pattern, key, the names of its groups] @type {[RegExp, string, string[]][]} */
    const PATTERNS = [
      [/IfcGloballyUniqueId base64 validation/, 'finding.guid.invalid', []],
      [/Rule IfcRoot\.UR1/, 'finding.guid.twice', []],
      [/Rule IfcApplication\.UR[12]/, 'finding.application.twice', []],
      [/^Attribute not optional$/, 'finding.attribute.missing', []],
      [/^Invalid attribute value$|^With attribute:/, 'finding.attribute.invalid', []],
      [/^With inverse:/, 'finding.inverse', []],
      [/^Entity (\S+) is abstract$/, 'finding.abstract', ['cls']],
      [/^opening without a host element$/, 'finding.opening', []],
      [/^\S+ without an opening$/, 'finding.filling', []],
      [/^element outside the spatial structure$/, 'finding.container', []],
      [/^\S+ with no (\S+)$/, 'finding.empty', ['attribute']],
      [/^\S+ \S+ has (\d+) sets named (.+)$/, 'finding.sets.twice', ['n', 'set']],
      [/^the global rule (\S+) of (\S+) is broken$/, 'finding.global', ['rule', 'schema']],
    ];
    /** What is wrong, without the object. @param {any} f @returns {string} */
    function wrongOf(f) {
      const message = String((f && f.message) || '').trim();
      const attribute = String((f && f.attribute) || '').split('.').pop() || '';
      for (const [re, key, names] of PATTERNS) {
        const m = re.exec(message); if (!m) continue;
        if (key.startsWith('finding.attribute.') && !attribute) break;
        return t(key, Object.assign({ attribute }, Object.fromEntries(names.map((n, i) => [n, m[i + 1]]))));
      }
      return message;
    }
    /** The GlobalId a merge's finding gives in its message, where it has neither the object's name nor its number. @param {any} f */
    const guidOf = (f) => (/^\S+ ([0-9A-Za-z_$]{22}) has \d+ sets named /.exec(String((f && f.message) || '')) || [])[1] || '';
    /** The object a finding is about: its class and its name, or its number or GlobalId when it has none. @param {any} f @returns {string} */
    const whoOf = (f) => [f && f.ifc_class, f && f.name ? `"${f.name}"` : f && f.id ? '#' + f.id : guidOf(f)].filter(Boolean).join(' ');
    /** A finding as a line of the preview. @param {any} f @param {string} [thing] what it is about; none where that is marked in the drawing @returns {string} */
    function lineOf(f, thing = whoOf(f)) {
      const wrong = wrongOf(f); const known = wrong !== String((f && f.message) || '').trim();
      const attribute = known || !f || !f.attribute || f.attribute === f.rule ? '' : ' ' + f.attribute;
      const who = (thing + attribute).trim();
      return (f && f.rule && !known ? f.rule + ' · ' : '') + (who ? who + ': ' : '') + wrong;
    }
    /** The findings as lines, one said twice (by the schema check and with the schema's rules) once. @param {any[]} list @returns {{line: string, finding: any}[]} */
    function linesOf(list) {
      const seen = new Set(); const out = [];
      for (const finding of list || []) { const line = lineOf(finding); if (!seen.has(line)) { seen.add(line); out.push({ line, finding }); } }
      return out;
    }
    return { wrongOf, lineOf, linesOf };
  });
})();
