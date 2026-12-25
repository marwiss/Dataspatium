// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A project's own template for information containers (Dataregium's `container-template`, K1–K5) in the app, without asking the server
 * anything: its code lists as text with a code and its meaning on each line, as they are written or pasted from a sheet, a field's key
 * from its title, and what a container lacks under the template: the identifier, its values among the lists, the status of what is
 * shared, the classification, the type and the team. The server holds new values to the template; what was there before it, or came
 * through the Documents API, is what the check finds.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/container-template', ['data/cde-lists'], (cdeLists) => {
    /** A code as the server takes it in a list. */
    const CODE = /^[A-Za-z0-9]{1,20}$/;
    const TYPE = /^[a-z][a-z0-9_]{0,39}$/;
    const LIMITS = { fields: 12, codes: 2000, status: 100, types: 50, title: 200 };
    const DELIMITERS = ['-', '_', '.'];
    const text = (v) => (v === null || v === undefined ? '' : String(v));
    const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && x.code) : []);

    /** A code list as text, one code on each line. @param {any[]} codes */
    const format = (codes) => listOf(codes).map((x) => (x.title ? `${x.code} – ${x.title}` : String(x.code))).join('\n');
    /**
     * The codes of a text: on each line the code first, then its meaning after a space, a tab, a semicolon or a dash. The first line that
     * is no code is told: `code`, `twice`, `long` (its meaning) or `many`.
     * @param {string} value @param {number} [max] @returns {{codes: Array<{code: string, title: string}>, error: null|{line: number, why: string, code: string}}}
     */
    function parse(value, max = LIMITS.codes) {
      const codes = []; const had = new Set(); const lines = text(value).split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const m = /** @type {RegExpMatchArray} */ (line.match(/^([^\s;]+)(?:\s*;\s*|\s+[–-]\s+|\s+)?(.*)$/) || [line, line, '']);
        const [, code, title] = m; const bad = (why) => ({ codes, error: { line: i + 1, why, code } });
        if (!CODE.test(code)) return bad('code');
        if (had.has(code)) return bad('twice');
        if (title.length > LIMITS.title) return bad('long');
        if (codes.length >= max) return bad('many');
        had.add(code); codes.push({ code, title: title.trim() });
      }
      return { codes, error: null };
    }
    /** The container types of a text, by line or comma, and the first that is no name the server takes. @param {string} value */
    function parseTypes(value) {
      const types = Array.from(new Set(text(value).split(/[\n,]/).map((x) => x.trim()).filter(Boolean)));
      return { types, bad: types.find((x) => !TYPE.test(x)) || '' };
    }
    /** A field's key in the containers, from its title: small letters, digits and _, and none of `taken`. @param {string} title @param {string[]} taken */
    function keyOf(title, taken) {
      const plain = text(title).toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'o').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 36) || 'field';
      let key = plain;
      for (let i = 2; taken.includes(key); i++) key = plain + '_' + i;
      return key;
    }

    /** Whether a value stands in a field of the identifier. @param {any} field @param {any} value */
    function takes(field, value) {
      const v = text(value);
      return Number(field.digits) ? v.length === Number(field.digits) && /^[0-9]+$/.test(v) : listOf(field.codes).some((x) => String(x.code) === v);
    }
    /**
     * What a container lacks under the template, each as an id (the words `cde.gap.<id>`) and what it is about.
     * @param {any} template or null, and then nothing is said @param {any} c the container as the server gives it
     * @param {{teams?: boolean}} [o] `teams`: the project's containers have teams, so that one without is told
     * @returns {Array<{id: string, detail: string}>}
     */
    function gaps(template, c, o = {}) {
      if (!template || !c) return [];
      const out = []; const say = (id, detail = '') => { out.push({ id, detail }); };
      const fields = template.identifier && Array.isArray(template.identifier.fields) ? template.identifier.fields : [];
      if (fields.length && !c.information_id) say('identifier');
      else if (fields.length) {
        const has = c.fields && typeof c.fields === 'object' ? c.fields : {};
        const bad = fields.filter((f) => !takes(f, has[f.name])).map((f) => `${f.title || f.name}: ${text(has[f.name]) || '–'}`)
          .concat(Object.keys(has).filter((k) => !fields.some((f) => f.name === k)).map((k) => `${k}: ${text(has[k])}`));
        if (bad.length) say('fields', bad.join(', '));
      }
      const rev = c.revision || {}; const codes = listOf(template.status_codes);
      if (codes.length && rev.status && !codes.some((x) => String(x.code) === String(rev.status))) say('status.unknown', String(rev.status));
      else if (codes.length && !rev.status && (rev.state === 'shared' || rev.state === 'published')) say('status');
      const system = template.classification && template.classification.system; const classes = listOf(system && template.classification.codes);
      if (system && !c.classification) say('classification', String(system));
      else if (system && classes.length && !classes.some((x) => String(x.code) === String(c.classification))) say('classification.unknown', String(c.classification));
      const types = Array.isArray(template.container_types) ? template.container_types.map(String) : [];
      if (types.length && !c.container_type) say('type');
      else if (types.length && !types.includes(String(c.container_type))) say('type.unknown', String(c.container_type));
      if (o.teams && !cdeLists.teamOf(c).id) say('team');
      return out;
    }

    /** The columns of the project's containers held against its template. */
    const CHECK = ['beteckning', 'titel', 'sokvag', 'lag', 'revision', 'tillstand', 'status', 'klassificering', 'typ', 'brister', 'saknas', 'document_id'].map((name) => ({ name, type: name === 'brister' ? 'number' : 'text' }));
    /**
     * A row per container, those that lack most first. @param {any} template @param {any[]} containers @param {(gap: {id: string, detail: string}) => string} words
     * @returns {{rows: any[][], lacking: number}}
     */
    function checkRows(template, containers, words) {
      const list = (containers || []).filter((c) => c && c.document_id); const teams = list.some((c) => cdeLists.teamOf(c).id);
      const rows = list.map((c) => {
        const found = gaps(template, c, { teams }); const rev = c.revision || {};
        return [text(c.information_id), text(c.title), text(c.path) || '/', cdeLists.teamOf(c).name, text(rev.code), text(rev.state), text(rev.status), text(c.classification), text(c.container_type), found.length, found.map(words).join('; '), text(c.document_id)];
      }).sort((a, b) => b[9] - a[9] || a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
      return { rows, lacking: rows.filter((r) => r[9]).length };
    }

    return { LIMITS, DELIMITERS, CHECK, format, parse, parseTypes, keyOf, gaps, checkRows };
  });
})();
