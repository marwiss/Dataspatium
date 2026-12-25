// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Take-offs from a model dataset. Quantities per group come from the file's quantity sets, with one value per element
 * and kind (net before plain, so that a wall is not counted twice; gross only of an element without openings, P-1516), or are measured on the triangles of
 * the geometry when the file has none (or from the file and the rest from the geometry, analysis/element-quantities). Also a list of every quantity name, the values of a property, and the counts
 * of entity types. For a DXF drawing: count, length and area per layer and type. SQL does the work in the engine's
 * worker; measuring on the geometry runs engines/ifc in its worker. The check against the schema runs IFClite's validation in a worker
 * (data/ifc-step), or IfcOpenShell in Python when that is chosen; the check against an IDS runs without Python too (data/ids-check).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/model', ['data/datasets', 'data/model', 'viz/model-draw', 'data/ifc-step', 'analysis/element-quantities', 'data/counted-once'], (datasets, model, draw, ifcStep, quantities, once) => {
    const IFC_GROUPS = ['typ', 'vaning', 'material', 'typnamn', 'klassificering'];
    const DXF_GROUPS = ['lager', 'typ'];
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const col = (name, type, label) => ({ name, type, label: label || name });
    const round = (v, d = 3) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * Math.pow(10, d)) / Math.pow(10, d) : null);

    async function exec(id, sql, engine) {
      const res = await (engine || (await datasets.ensureOpen(id)).engine).exec(sql);
      return res[0] ? res[0].values : [];
    }
    const cleanGroups = (groups, allowed) => Array.from(new Set((groups || []).filter((g) => allowed.includes(g))));

    /**
     * Elements' quantities from the file's quantity sets, per group; the gross volume, before the openings, beside the net one. Provisions for void are no elements to count.
     * @param {string} id @param {{groups: string[], category?: string, engine?: any}} options `engine`: a saved version of the model, opened
     */
    async function fromFile(id, options) {
      const groups = cleanGroups(options.groups, IFC_GROUPS);
      const select = groups.map(q);
      const engine = options.engine || (await datasets.ensureOpen(id)).engine; const summed = await quantities.summedOf(engine);
      const where = `where d.id not in (${Array.from(await quantities.provisionsOf(engine)).join(',')})${options.category ? ` and d.kategori = '${String(options.category).replace(/'/g, "''")}'` : ''}`;
      const KINDS = ['langd', 'area', 'volym', 'brutto', 'vikt']; const left = /** @type {Record<string, number[]>} */ ({});
      // A whole and the parts it is counted in are not both in a group's sum (P-2650).
      const covers = await quantities.wholesOf(id, { engine });
      if (covers.size) {
        const members = Array.from(new Set(Array.from(covers).flat(2))); const by = new Map();
        for (const r of await exec(id, `with ${quantities.pickedOf(`id in (${members.join(',')}) and `)} select d.id, ${KINDS.map((k) => 'p.' + k).concat(select.map((g) => 'd.' + g)).join(', ')} from data d join picked p on p.id = d.id ${where} and d.id in (${members.join(',')})`, engine)) {
          const key = JSON.stringify(r.slice(KINDS.length + 1)); if (!by.has(key)) by.set(key, []); by.get(key).push(r);
        }
        KINDS.forEach((k, i) => { left[k] = Array.from(by.values()).flatMap((list) => Array.from(once.leftOut(list.filter((/** @type {any[]} */ r) => typeof r[i + 1] === 'number').map((/** @type {any[]} */ r) => Number(r[0])), covers))); });
      }
      const sum = (/** @type {string} */ k) => (left[k] && left[k].length ? `sum(case when d.id in (${left[k].join(',')}) then null else p.${k} end)` : `sum(p.${k})`);
      const sql = `with ${quantities.PICKED}
        select ${select.map((g) => 'd.' + g).concat(['count(*)'].concat(KINDS.map(sum))).join(', ')}
        from data d left join picked p on p.id = d.id${summed.size ? ` and d.id not in (${Array.from(summed).join(',')})` : ''} ${where}
        ${groups.length ? 'group by ' + groups.map((_g, i) => i + 1).join(', ') + ' order by ' + groups.map((_g, i) => i + 1).join(', ') : ''}`;
      const rows = await exec(id, sql, options.engine);
      return {
        columns: groups.map((g) => col(g, 'text')).concat([col('antal', 'integer'), col('langd_m', 'number'), col('area_m2', 'number'), col('volym_m3', 'number', quantities.labelOf('volym_m3')), col('volym_brutto_m3', 'number'), col('vikt_kg', 'number')]),
        rows: rows.map((r) => r.slice(0, groups.length + 1).concat(r.slice(groups.length + 1).map((v) => round(v)))),
      };
    }
    /**
     * Quantities measured on the geometry, per group: surface area and volume of the triangles, whose openings are cut, and the gross
     * volume of the bodies before that.
     * @param {string} id @param {{groups: string[], category?: string, onProgress?: (n: number) => void}} options
     */
    async function fromGeometry(id, options) {
      const groups = cleanGroups(options.groups, IFC_GROUPS);
      const meshes = await draw.meshesOf(id, { onProgress: options.onProgress });
      const where = options.category ? ` where kategori = '${String(options.category).replace(/'/g, "''")}'` : '';
      const asked = await quantities.provisionsOf((await datasets.ensureOpen(id)).engine);
      const rows = (await exec(id, `select id${groups.map((g) => ', ' + q(g)).join('')} from data${where}`)).filter((r) => !asked.has(Number(r[0])));
      const holes = await quantities.voidsOf(id);
      const before = await quantities.some(id, rows.map((r) => Number(r[0])).filter((x) => holes.has(x) && meshes.stats.has(x)), { gross: true });
      let cut = 0; const covers = await quantities.wholesOf(id, { measure: true }); const drawn = new Map(); const of = (/** @type {any[]} */ r) => JSON.stringify(r.slice(1));
      for (const r of covers.size ? rows : []) if (meshes.stats.has(Number(r[0]))) { if (!drawn.has(of(r))) drawn.set(of(r), []); drawn.get(of(r)).push(Number(r[0])); }
      // A whole and the parts it is counted in are not both in a group's sum (P-2650).
      const left = new Set(Array.from(drawn.values()).flatMap((/** @type {number[]} */ list) => Array.from(once.leftOut(list, covers))));
      const out = new Map();
      for (const r of rows) {
        const key = JSON.stringify(r.slice(1));
        let e = out.get(key);
        if (!e) { e = { group: r.slice(1), count: 0, area: 0, volume: 0, gross: 0, drawn: 0, length: 0, side: 0, plan: 0, height: 0 }; out.set(key, e); }
        e.count++;
        const st = meshes.stats.get(Number(r[0]));
        if (st) {
          const whole = before.get(Number(r[0]));
          e.drawn++;
          if (whole && Math.abs(whole.volume - st.volume) < 1e-3 * st.volume) cut++;
          if (left.has(Number(r[0]))) continue;
          e.area += st.area; e.volume += st.volume; e.gross += whole ? whole.volume : st.volume; e.length += st.length || 0; e.side += st.side || 0; e.plan += st.plan || 0; e.height += st.height || 0;
        }
      }
      const sorted = Array.from(out.values()).sort((a, b) => String(a.group).localeCompare(String(b.group)));
      return {
        columns: groups.map((g) => col(g, 'text')).concat([col('antal', 'integer'), col('med_geometri', 'integer'), col('langd_m', 'number'), col('hojd_m', 'number'),
          col('sidoyta_m2', 'number'), col('planyta_m2', 'number'), col('yta_m2', 'number'), col('volym_m3', 'number', quantities.labelOf('volym_m3')), col('volym_brutto_m3', 'number')]),
        rows: sorted.map((e) => e.group.concat([e.count, e.drawn, round(e.length), round(e.height), round(e.side), round(e.plan), round(e.area), round(e.volume), round(e.gross)])),
        gross: { used: 0, only: 0, cut, differs: [] },
      };
    }
    /** Every quantity name in the file, per element type; those of the provisions for void are left out, and `provisions` says how many have any (P-2426). */
    async function quantityList(id) {
      const asked = Array.from(await quantities.provisionsOf((await datasets.ensureOpen(id)).engine));
      const rows = await exec(id, 'select d.typ, q.uppsattning, q.namn, q.slag, q.enhet, count(*), sum(q.varde) from _quantities q join data d on d.id = q.id' + ` where d.id not in (${asked.join(',')}) group by 1, 2, 3, 4, 5 order by 1, 2, 3`);
      const provisions = asked.length ? Number((await exec(id, `select count(distinct id) from _quantities where id in (${asked.join(',')})`))[0][0]) : 0;
      return {
        columns: [col('typ', 'text'), col('uppsattning', 'text'), col('namn', 'text'), col('slag', 'text'), col('enhet', 'text'), col('antal', 'integer'), col('summa', 'number')],
        rows: rows.map((r) => r.slice(0, 6).concat([round(r[6])])), provisions,
      };
    }
    /** The properties in the file with how many elements have them. */
    async function propertyNames(id) {
      const rows = await exec(id, 'select uppsattning, namn, count(*) from _properties group by 1, 2 order by 1, 2');
      return rows.map((r) => ({ set: r[0], name: r[1], count: Number(r[2]) }));
    }
    /** One property's values with the number of elements per element type and value. */
    async function propertyValues(id, set, name) {
      const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
      const rows = await exec(id, `select d.typ, p.varde, p.enhet, count(*) from _properties p join data d on d.id = p.id where p.uppsattning = ${esc(set)} and p.namn = ${esc(name)} group by 1, 2, 3 order by 1, 4 desc, 2`);
      return { columns: [col('typ', 'text'), col('varde', 'text'), col('enhet', 'text'), col('antal', 'integer')], rows };
    }
    /** Count, length and area of a DXF drawing per layer and type. */
    async function drawing(id, groups) {
      const list = cleanGroups(groups, DXF_GROUPS);
      const by = list.length ? list : ['lager'];
      const rows = await exec(id, `select ${by.map(q).join(', ')}, count(*), sum(langd), sum(area) from data group by ${by.map((_g, i) => i + 1).join(', ')} order by ${by.map((_g, i) => i + 1).join(', ')}`);
      return {
        columns: by.map((g) => col(g, 'text')).concat([col('antal', 'integer'), col('langd', 'number'), col('area', 'number')]),
        rows: rows.map((r) => r.slice(0, by.length + 1).concat(r.slice(by.length + 1).map((v) => round(v)))),
      };
    }
    /** Tools that run in Python with IfcOpenShell (python/dataspatium.py `_ifc_tool`), in the order of the tab. */
    const IFC_TOOLS = ['validate', 'ids', 'structure', 'psets', 'select', 'geometry'];
    /**
     * One of IfcOpenShell's tools on the model: validate {express}, ids {ids: a path in Python's file system}, structure, psets {ifc_class, qtos}, select {query},
     * elements {ifc_class}, geometry {ifc_class}. Python starts and the wheels are fetched (after consent) the first time.
     * @returns {Promise<{columns: any[], rows: any[][], total: number}>}
     */
    /** ifctester's reasons (0.9.0, facet.py) and the words data/ids-check has for the same, with the values in order. */
    const IDS_REASONS = /** @type {Array<[RegExp, string, string[]]>} */ ([
      [/^The entity class "(.*)" does not meet the required IFC class$/, 'class', ['v']],
      [/^The predefined type "(.*)" does not meet the required type$/, 'type', ['v']],
      [/^(?:The required attribute did not exist|An invalid attribute name was specified in the IDS)$/, 'attribute.none', []],
      [/^The attribute value ".*" is empty$/, 'attribute.empty', []],
      [/^The (?:attribute|property) values? "([^]*)" do(?:es)? not match the requirements?$/, 'value', ['v']],
      [/^The entity has no classification$/, 'classification.none', []],
      [/^The references "([^]*)" do not match the requirements$/, 'value', ['v']],
      [/^The systems "([^]*)" do not match the requirements$/, 'system', ['v']],
      [/^The entity has no relationship$/, 'part.none', []],
      [/^The entity has a relationship with incorrect entities: "([^]*)"$/, 'part.other', ['v']],
      [/^The entity has a relationship with incorrect predefined type: "([^]*)"$/, 'part.type', ['v']],
      [/^The required property set does not exist$/, 'set.none', []],
      [/^The property set does not contain the required property$/, 'property.none', []],
      [/^The property's data type "(.*)" does not match the required data type of "(.*)"$/, 'datatype', ['v', 'want']],
      [/^The entity has no material$/, 'material.none', []],
      [/^The material names and categories of "([^]*)" does not match the requirement$/, 'value', ['v']],
      [/^The .* should not have met the requirement$/, 'prohibited', []],
    ]);
    /** Why an element failed a requirement, from ifctester's English in the person's language; another text as it is. @param {any} reason @returns {string} */
    function idsReason(reason) {
      const text = String(reason);
      for (const [re, key, names] of IDS_REASONS) { const m = re.exec(text); if (m) return D.t('ids.check.why.' + key, Object.fromEntries(names.map((n, i) => [n, m[i + 1]]))); }
      return text;
    }
    const QUOTED = String.raw`(?:'(?:[^'\\]|\\[^])*'|"(?:[^"\\]|\\[^])*")`; const GIVEN = `(?:${QUOTED}|\\[(?:${QUOTED}(?:, )?)*\\]|[\\d.]+)`;
    const RESTRICTION = new RegExp(`\\{${QUOTED}: ${GIVEN}(?:, ${QUOTED}: ${GIVEN})*\\}`, 'g'); const ENTRY = new RegExp(`(${QUOTED}): (${GIVEN})`, 'g');
    /**
     * A requirement as ifctester labels it (data/ids-check gives the same), with its restrictions in the person's words: a pattern, the
     * choices, the bounds and the lengths (as io/importers/ids says them) instead of `{'pattern': …}`. @param {any} label @returns {string}
     */
    function idsNeed(label) {
      const ESCAPES = /** @type {Record<string, string>} */ ({ n: '\n', r: '\r', t: '\t' }); const bare = (s) => s.slice(1, -1).replace(/\\([^])/g, (_m, c) => ESCAPES[c] || c);
      const signs = /** @type {Record<string, string>} */ ({ minInclusive: '≥ ', minExclusive: '> ', maxInclusive: '≤ ', maxExclusive: '< ', length: '', minLength: '≥ ', maxLength: '≤ ' });
      return String(label).replace(RESTRICTION, (whole) => Array.from(whole.matchAll(ENTRY), ([, name, given]) => {
        const kind = bare(name); const values = /^\[/.test(given) ? Array.from(given.matchAll(new RegExp(QUOTED, 'g')), (m) => bare(m[0])) : [/^['"]/.test(given) ? bare(given) : given];
        if (kind === 'enumeration') return values.join(' | ');
        return values.map((v) => (kind === 'pattern' ? D.t('ids.value.pattern', { p: v }) : !(kind in signs) ? `${kind} ${v}` : /ength$/.test(kind) ? D.t('ids.value.length', { n: signs[kind] + v }) : signs[kind] + v)).join(', ');
      }).join(', '));
    }
    /** A model tool of Python (data/python-bridge). @param {string} id @param {string} tool @param {Record<string, any>} [params] @param {{signal?: AbortSignal, onProgress?: (info: {done: number, total: number}) => void}} [options] */
    async function ifcTool(id, tool, params = {}, options = {}) {
      const res = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.ifcTool(id, tool, params, options));
      const at = tool === 'ids' ? (res.columns || []).findIndex((c) => c.name === 'orsak') : -1;
      const need = at < 0 ? -1 : res.columns.findIndex((c) => c.name === 'krav');
      const rows = at < 0 ? res.rows || [] : (res.rows || []).map((r) => r.map((v, i) => (!v ? v : i === at ? idsReason(v) : i === need ? idsNeed(v) : v)));
      return { columns: (res.columns || []).map((c) => col(String(c.name), String(c.type || 'text'))), rows, total: Number(res.total) || 0, summary: res.summary || null };
    }
    /** Counts per entity type in the file (geometry too). */
    function entityTypes(meta) {
      const list = (meta && meta.model && meta.model.types) || [];
      return { columns: [col('typ', 'text'), col('antal', 'integer')], rows: list.map((x) => [x.name, x.count]) };
    }
    /** The engines of the check against the schema: IFClite's validation in the browser first, IfcOpenShell in Python. */
    const VALIDATORS = ['ifclite', 'ifcopenshell'];
    /**
     * The model's file against its schema with IFClite's validation, without Python, in the columns of IfcOpenShell's (niva, typ, id,
     * guid, attribut, meddelande) and with the finding's category and rule. `rules` also tries every WHERE, UNIQUE and global rule.
     * @param {string} id @param {{rules?: boolean}} [params]
     * @returns {Promise<{columns: any[], rows: any[][], total: number, summary: any}>}
     */
    async function schemaCheck(id, params = {}) {
      const file = await model.original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const rep = await ifcStep.validate(file.bytes, { rules: !!params.rules });
      if (rep.schema === 'unsupported') throw new Error(D.t('model.validate.err.schema', { schema: rep.identifiers.join(', ') || '?' }));
      return {
        columns: [col('niva', 'text'), col('kategori', 'text'), col('regel', 'text'), col('typ', 'text'), col('id', 'integer'), col('guid', 'text'),
          col('attribut', 'text'), col('meddelande', 'text')],
        rows: rep.findings.map((f) => [f.category === 'evaluation_error' ? 'warning' : 'error', f.category, f.rule, f.entity, f.id, f.guid, f.attribute || f.rule, f.message]),
        total: rep.total,
        summary: { schema: rep.schema, file: String(rep.identifiers[0] || '').toUpperCase(), instances: rep.instances, shown: rep.findings.length },
      };
    }
    /** The engines of the IDS check: the app's own without Python first (data/ids-check), ifctester in Python. */
    const IDS_ENGINES = ['app', 'ifctester'];
    /**
     * The model's file checked against an IDS file without Python, in the table and summary of ifctester's check (P-352).
     * @param {string} id @param {Uint8Array} ids the IDS file's bytes
     * @returns {Promise<{columns: any[], rows: any[][], total: number, summary: any}>}
     */
    async function idsCheck(id, ids) {
      const file = await model.original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const out = await D.ensure(['import'], () => D.require('data/ids-check').run(file.bytes, new TextDecoder().decode(ids)));
      const need = out.columns.findIndex((c) => c.name === 'krav');
      return Object.assign(out, { columns: out.columns.map((c) => col(c.name, c.type)), rows: out.rows.map((r) => r.map((v, i) => (i === need && v ? idsNeed(v) : v))) });
    }
    return { IFC_GROUPS, DXF_GROUPS, IFC_TOOLS, VALIDATORS, IDS_ENGINES, idsCheck, idsReason, idsNeed, fromFile, fromGeometry, quantityList, propertyNames, propertyValues, drawing, entityTypes, ifcTool, schemaCheck };
  });
})();
