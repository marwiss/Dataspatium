// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Boverket's ÖP-katalogen in all its published versions (presets/plan/op-katalogen.json, built by tools/op_catalog.py; CC0).
 *
 * New versions come up to twice a year, and a plan may go on in the version that was in force when the work on it began
 * (datumPaborjat). So a comprehensive plan's content types are checked against that version, not the newest: a type the version
 * lacks is named, with what the type is called in that version when a later version renamed it (found by the category's UUID,
 * since names do not carry across versions), or the version it first appears in. Names are compared folded (case, spaces and
 * the numbering "01. " of the first versions do not count).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-catalog', [], () => {
    const ASSET = 'presets/plan/op-katalogen.json';
    /** @type {Promise<any>|null} */ let loading = null;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** A name as it is compared: lower case, single spaces, without a leading number. */
    const fold = (v) => str(v).toLowerCase().replace(/^\s*\d+\.\s*/, '').replace(/\s+/g, ' ').trim();

    /**
     * The catalogue: its versions oldest first, and each category with its name per version.
     * @returns {Promise<{versions: Array<{id: number, version: string, published: string}>, rows: Array<{uuid: string, parent: string, level: number, names: string[]}>, source: string, license: string}>}
     */
    async function load() {
      if (!loading) {
        loading = (async () => {
          const raw = JSON.parse(await D.assets.loadText(ASSET));
          const rows = raw.rows.map((r) => ({ uuid: r[0], parent: r[1], level: r[2], names: r[3] }));
          return { versions: raw.versions, rows, source: raw.source, license: raw.license };
        })().catch((err) => { loading = null; throw err; });
      }
      return loading;
    }
    /**
     * The index of the version in force on a day: the last one published on or before it. Before the first version, the first;
     * without a day, the newest. @param {Array<{published: string}>} versions @param {string} [date] @returns {number}
     */
    function versionAt(versions, date) {
      const day = str(date).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return versions.length - 1;
      let at = 0;
      versions.forEach((v, i) => { if (v.published <= day) at = i; });
      return at;
    }
    /**
     * The day whose version of the catalogue a plan is told in: when the work began, but '' (the newest) for a plan that was not digital from
     * the start, since its content types are today's interpretation of an older plan. @param {any} info `_meta.plan` @returns {string}
     */
    const startOf = (info) => (info && info.digitaltUrsprung === false ? '' : str(info && info.datumPaborjat));
    /**
     * Check a comprehensive plan's content types against the version in force when it began.
     * @param {any[]} rows the plan's rows (data/plan fromRows) @param {string} [started] datumPaborjat
     * @returns {Promise<{version: string, published: string, byDate: boolean, newest: string, checked: number, unknown: Array<{row: any, renamed: string, later: string}>}>}
     */
    async function check(rows, started) {
      const cat = await load();
      const at = versionAt(cat.versions, started);
      const inVersion = new Set(cat.rows.map((r) => fold(r.names[at])).filter(Boolean));
      const byName = new Map();
      for (const r of cat.rows) r.names.forEach((n, i) => { const k = fold(n); if (k && !byName.has(k)) byName.set(k, []); if (k) byName.get(k).push({ row: r, index: i }); });
      const unknown = [];
      let checked = 0;
      for (const row of rows) {
        const name = fold(row.innehallstyp);
        if (!name) continue;
        checked++;
        if (inVersion.has(name)) continue;
        const hits = byName.get(name) || [];
        // The same category under the name it has in the plan's version (a later version renamed it).
        const same = hits.map((h) => h.row.names[at]).find(Boolean) || '';
        const first = hits.length ? cat.versions[Math.min(...hits.map((h) => h.index))].version : '';
        unknown.push({ row, renamed: same, later: !same && first ? first : '' });
      }
      const v = cat.versions[at];
      return { version: v.version, published: v.published, byDate: /^\d{4}-\d{2}-\d{2}/.test(str(started)), newest: cat.versions[cat.versions.length - 1].version, checked, unknown };
    }
    /**
     * How a value of the catalogue is written in the exchange model: `varde` with its identity in the catalogue (`vardereferens`) and
     * `grupp` with its own (`gruppreferens`), which must match each other (Lantmäteriet, Nationell specifikation Översiktsplan 2.0,
     * the datatype opKatalogen and rule OP-JSON-006). The value is looked for under its group in the version in force on `started`,
     * then in the others, newest first; one the catalogue lacks keeps its words and gets no identity.
     * @param {{versions: any[], rows: any[]}} cat from load() @param {string} [started] datumPaborjat
     * @returns {(value: any, group?: string) => {varde: string, vardereferens?: string, grupp?: string, gruppreferens?: string}}
     */
    function writer(cat, started) {
      const at = versionAt(cat.versions, started);
      const order = [at, ...cat.versions.map((_, i) => i).reverse().filter((i) => i !== at)];
      const byId = new Map(cat.rows.map((r) => [r.uuid, r]));
      const rootOf = (r) => { let x = r; while (x.parent && byId.has(x.parent)) x = byId.get(x.parent); return x; };
      // The name in the newest spelling: the first versions number theirs ("04. Bostadsbebyggelse").
      const spelled = (r, name) => r.names.filter((n) => fold(n) === name).pop();
      const groupsOf = (name) => cat.rows.filter((r) => !r.parent && r.names.some((n) => fold(n) === name));
      return (value, group) => {
        const plainForm = Object.assign({ varde: str(value) }, group ? { grupp: group } : {});
        const name = fold(value);
        const roots = group ? groupsOf(fold(group)) : [];
        if (!name || (group && !roots.length)) return plainForm;
        for (const i of order) {
          const hits = cat.rows.filter((r) => fold(r.names[i]) === name && (!group || roots.includes(rootOf(r))));
          if (!hits.length || (!group && hits.length > 1)) continue;
          const root = rootOf(hits[0]);
          return { varde: spelled(hits[0], name), vardereferens: hits[0].uuid, grupp: group || spelled(root, fold(root.names[i])), gruppreferens: root.uuid };
        }
        return plainForm;
      };
    }
    /**
     * The values of a group (*Planhändelse*) in the version in force on `started`, as they are spelled now; the newest version's when
     * that one does not have the group. @param {string} group @param {string} [started] datumPaborjat @returns {Promise<string[]>}
     */
    async function valuesOf(group, started) {
      const cat = await load();
      const root = cat.rows.find((r) => !r.parent && r.names.some((n) => fold(n) === fold(group)));
      if (!root) return [];
      const last = cat.versions.length - 1; const at = versionAt(cat.versions, started);
      const use = root.names[at] ? at : last;
      return cat.rows.filter((r) => r.parent === root.uuid && r.names[use]).map((r) => r.names[last] || r.names[use]).sort((a, b) => a.localeCompare(b, 'sv'));
    }
    return { ASSET, load, versionAt, startOf, check, writer, valuesOf, fold };
  });
})();
