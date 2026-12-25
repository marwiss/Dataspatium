// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A large facility model (P-1094), made when it is asked for and never kept in the repository: a kilometre of road that the core makes
 * (IfcRoad with its part, courses, kerbs, signs and railings, each with property sets), about 3,7 MB, and then as many such roads beside
 * each other as the size asks for, with ids and GlobalIds of their own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/facility', [], () => {
    /** The core's steps for one road under the site `site`. @param {string} site @returns {any[]} */
    function steps(site) {
      const ops = /** @type {any[]} */ ([{ tool: 'create_spatial', ifc_class: 'IfcRoad', parent: site, name: 'Väg 1', at: [0, 0], elevation: 0, rotation: 0 },
        { tool: 'create_spatial', ifc_class: 'IfcRoadPart', parent: 'new-1', name: 'Körbana', predefined_type: 'CARRIAGEWAY', usage_type: 'LONGITUDINAL' }]);
      let made = 2; const all = /** @type {string[]} */ ([]);
      const many = (/** @type {string} */ ifc_class, /** @type {string} */ name, /** @type {number} */ count, /** @type {(i: number) => any} */ of) => {
        ops.push({ tool: 'create_elements', operation: 'create_element', common: { storey: 'new-2', ifc_class }, items: Array.from({ length: count }, (_x, i) => { all.push('new-' + (++made)); return Object.assign({ name: `${name} ${i + 1}`, z: 0, rotation: 0 }, of(i)); }) });
      };
      const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ depth) => ({ profile: 'rectangle', x, y, depth, along: 'z' });
      many('IfcCourse', 'Bärlager', 200, (i) => ({ at: [i * 5, 0], z: -0.5, shape: box(5, 7, 0.4) }));
      many('IfcCourse', 'Slitlager', 200, (i) => ({ at: [i * 5, 0], z: -0.1, shape: { profile: 'polygon', outline: [[i * 5 - 2.5, -3.5], [i * 5 + 2.5, -3.5], [i * 5 + 2.5, 3.5], [i * 5 - 2.5, 3.5]], depth: 0.1, along: 'z' } }));
      many('IfcKerb', 'Kantsten', 400, (i) => ({ at: [Math.floor(i / 2) * 5, i % 2 ? -3.6 : 3.6], shape: box(5, 0.15, 0.3) }));
      many('IfcSign', 'Skylt', 100, (i) => ({ at: [i * 10, 5], shape: { profile: 'circle', radius: 0.05, depth: 3, along: 'z' } }));
      many('IfcRailing', 'Räcke', 100, (i) => ({ at: [i * 10, -5], shape: box(10, 0.1, 0.8) }));
      for (let i = 0; i < all.length; i += 100) for (let p = 1; p <= 3; p++) ops.push({ tool: 'set_properties', ids: all.slice(i, i + 100), pset: `SE-PROV-1_Data${p}`, properties: Object.fromEntries(Array.from({ length: 10 }, (_x, j) => [`Uppgift${j + 1}`, j % 2 ? `Värde ${i} ${j}` : i + j * 0.5])) });
      return ops;
    }
    const LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    /** What every road shares although the core made it with the first one. */
    const ONCE = /^IFC(APPLICATION|ORGANIZATION|PERSON|PERSONANDORGANIZATION|OWNERHISTORY|ACTORROLE)$/;
    /**
     * The model of one road as a file of many, in pieces, so that it is never one text. @param {string} text the model of one road
     * @param {number} megabytes @param {number} [first] the number of the first copy: another gives other GlobalIds and another place
     * @returns {{parts: Blob[], roads: number}}
     */
    function many(text, megabytes, first = 1) {
      const from = text.indexOf('DATA;') + 5; const to = text.lastIndexOf('ENDSEC;'); const lines = text.slice(from, to).split(/;\r?\n/).map((x) => x.trim()).filter(Boolean);
      const rows = lines.map((x) => { const m = /** @type {RegExpExecArray} */ (/^#(\d+)\s*=\s*([A-Z0-9]+)\s*\(([^]*)$/.exec(x)); return { id: Number(m[1]), type: m[2], rest: m[3] }; });
      const byId = new Map(rows.map((r) => [r.id, r])); const refs = (/** @type {string} */ s) => Array.from(s.replace(/'[^']*'/g, '').matchAll(/#(\d+)/g), (m) => Number(m[1]));
      const road = /** @type {any} */ (rows.find((r) => r.type === 'IFCROAD')); const start = rows.find((r) => r.type === 'IFCPROJECT'); const site = rows.find((r) => r.type === 'IFCSITE');
      // The project and the site with what they name, and the relationship between them.
      const shared = new Set(rows.filter((r) => ONCE.test(r.type)).map((r) => r.id)); const queue = [/** @type {any} */ (start).id, /** @type {any} */ (site).id, ...rows.filter((r) => /SUBCONTEXT$/.test(r.type)).map((r) => r.id), ...shared, ...rows.filter((r) => r.type === 'IFCRELAGGREGATES' && !refs(r.rest).includes(road.id) && refs(r.rest).includes(/** @type {any} */ (start).id)).map((r) => r.id)];
      while (queue.length) { const id = /** @type {number} */ (queue.pop()); shared.add(id); for (const x of refs((byId.get(id) || { rest: '' }).rest)) if (!shared.has(x)) queue.push(x); }
      // Where the road stands: its own point, moved sideways for each copy.
      const at = /** @type {any} */ (byId.get(refs(/** @type {any} */ (byId.get(refs(road.rest).find((x) => /** @type {any} */ (byId.get(x)).type === 'IFCLOCALPLACEMENT') || 0)).rest).find((x) => /** @type {any} */ (byId.get(x)).type === 'IFCAXIS2PLACEMENT3D') || 0)); const point = refs(at.rest)[0];
      if (shared.has(point)) throw new Error('the road has no point of its own');
      const top = rows.reduce((n, r) => Math.max(n, r.id), 0); const words = /** @type {Array<string|number>} */ ([]);
      // The text as fixed words with the ids between them; -1 is where a GlobalId is told apart and -2 the point's place.
      const put = (/** @type {string} */ s) => { let last = 0; for (const m of s.matchAll(/'[^']*'|#(\d+)/g)) { if (!m[1]) continue; const i = /** @type {number} */ (m.index); if (shared.has(Number(m[1]))) continue; words.push(s.slice(last, i) + '#', Number(m[1])); last = i + m[0].length; } words.push(s.slice(last) + ';\n'); };
      for (const r of rows) {
        if (shared.has(r.id)) continue;
        words.push('#', r.id);
        if (r.id === point) { words.push(`=${r.type}((0.,`, -2, '.,0.));\n'); continue; }
        const guid = /^'([0-9A-Za-z_$]{22})'/.exec(r.rest);
        if (guid) { words.push(`=${r.type}('${guid[1].slice(0, 10)}`, -1); put(guid[1].slice(14) + r.rest.slice(23)); } else put(`=${r.type}(${r.rest}`);
      }
      const copy = (/** @type {number} */ k) => { const own = [0, 1, 2, 3].map((n) => LETTERS[Math.floor(k / 64 ** n) % 64]).join(''); const out = []; for (const w of words) out.push(typeof w === 'string' ? w : w === -1 ? own : w === -2 ? String((k - 1) * 30) : String(w + (k - first) * top)); return out.join(''); };
      const head = text.slice(0, from) + '\n' + rows.filter((r) => shared.has(r.id)).map((r) => `#${r.id}=${r.type}(${r.rest};\n`).join(''); const parts = [new Blob([head])]; let size = head.length; let roads = 0;
      while (size < megabytes * 1e6) { const b = new Blob([copy(first + roads)]); parts.push(b); size += b.size; roads++; }
      parts.push(new Blob([text.slice(to)])); return { parts, roads };
    }
    /**
     * The road with short instances, as a program that writes every body as surfaces gives it: each kerb's body becomes a prism of `sides`
     * sides, a line for each point, loop, bound and face (P-2087). @param {string} text @param {number} [sides]
     */
    function dense(text, sides = 256) {
      const bodies = new Set(); let top = 0; for (const m of text.matchAll(/^#(\d+)\s*=/gm)) top = Math.max(top, Number(m[1]));
      const byId = new Map(Array.from(text.matchAll(/^#(\d+)\s*=\s*([A-Z0-9]+)\s*\((.*)\);\r?$/gm), (m) => [Number(m[1]), { type: m[2], rest: m[3] }])); const refs = (/** @type {string} */ s) => Array.from(s.matchAll(/#(\d+)/g), (m) => Number(m[1]));
      for (const { type, rest } of byId.values()) if (type === 'IFCKERB') for (const a of refs(rest)) { const shape = byId.get(a); if (shape && shape.type === 'IFCPRODUCTDEFINITIONSHAPE') for (const r of refs(shape.rest)) bodies.add(r); }
      if (!bodies.size) throw new Error('the road has no kerbs'); const more = /** @type {string[]} */ ([]); const add = (/** @type {string} */ s) => { more.push(`#${++top}=${s};\n`); return '#' + top; }; const num = (/** @type {number} */ n) => { const s = String(Math.round(n * 1e4) / 1e4); return s.includes('.') ? s : s + '.'; };
      const brep = () => {
        const ring = (/** @type {number} */ z) => Array.from({ length: sides }, (_x, i) => add(`IFCCARTESIANPOINT((${num(2.5 * Math.cos(2 * Math.PI * i / sides))},${num(0.08 * Math.sin(2 * Math.PI * i / sides))},${num(z)}))`)); const low = ring(0); const high = ring(0.3);
        const face = (/** @type {string[]} */ p) => add(`IFCFACE((${add(`IFCFACEOUTERBOUND(${add(`IFCPOLYLOOP((${p.join()}))`)},.T.)`)}))`); const faces = [face(low.slice().reverse()), face(high)]; for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; faces.push(face([low[i], low[j], high[j], high[i]])); }
        return add(`IFCFACETEDBREP(${add(`IFCCLOSEDSHELL((${faces.join()}))`)})`);
      };
      const out = text.replace(/^#(\d+)(\s*=\s*IFCSHAPEREPRESENTATION\s*\(#\d+,'Body',)'[^']*',\([^)]*\)\)/gm, (s, id, head) => (bodies.has(Number(id)) ? `#${id}${head}'Brep',(${brep()}))` : s));
      if (!more.length) throw new Error('no body was replaced'); const end = out.lastIndexOf('ENDSEC;'); return out.slice(0, end) + more.join('') + out.slice(end);
    }
    /** The road with long texts full of Swedish letters, each written with \\X2\\ as IFC has it (P-2087). @param {string} text */
    function texts(text) {
      const long = Array.from({ length: 12 }, () => 'B\\X2\\00E4\\X0\\rlager f\\X2\\00F6\\X0\\r k\\X2\\00F600720062\\X0\\ana p\\X2\\00E5\\X0\\ v\\X2\\00E400670065006E\\X0\\ ').join('');
      const out = text.replace(/(IFCPROPERTYSINGLEVALUE\('[^']*',[^,]*,)IFC[A-Z]+\([^()]*\)/g, (_s, head) => `${head}IFCTEXT('${long}')`); if (out === text) throw new Error('no text was replaced'); return out;
    }
    /** One road made by the core, as text: a new site model with the steps above, previewed as a person's own change set is. @returns {Promise<string>} */
    async function road() {
      const { dataset } = await D.require('data/ifc-new').create({ name: 'Anläggning', site: 'Mark', schema: 'IFC4X3_ADD2', siteOnly: true });
      try {
        const got = await D.require('data/ifc-ops').previewChangeset(dataset.id, steps('Mark')); if (got.report.errors) throw new Error(JSON.stringify(got.report.findings).slice(0, 600));
        return new TextDecoder().decode(got.bytes);
      } finally { D.require('data/ifc-ops').forgetPreview(); await D.require('data/datasets').remove(dataset.id).catch(() => {}); }
    }
    return { steps, many, road, dense, texts };
  });
})();
