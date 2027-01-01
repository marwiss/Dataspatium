// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two IFC files held against each other object by object, for the test that a change leaves the rest alone (P-3242). It reads the files' own
 * text and nothing of the app or its core, so that it does not repeat a fault of theirs. An object is what has a GlobalId and is neither a
 * relation nor a set of properties; what is said of it is its attributes, its place, its shape with styles and layers, its sets of properties and
 * quantities, and each relation it is in with what stands on the other side. The owner history is left out, since a change writes who made it.
 * The order of the numbers in the file does not matter, nor how a number is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/ifc-same', [], () => {
    const TOKEN = /'(?:[^']|'')*'|#\d+|-?\d+\.?\d*(?:[eE][-+]?\d+)?|[^'#\d-]+|-/g;
    /** Every content seen, by a number of its own: equal numbers are equal contents, in both files. @type {Map<string, number>} */ const known = new Map();
    const sum = (/** @type {string} */ s) => { let n = known.get(s); if (n === undefined) { n = known.size; known.set(s, n); } return n; };
    /** The arguments of a record, apart at the outer commas. @param {string} text */
    function split(text) {
      const out = []; let depth = 0; let from = 0; let quoted = false;
      for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === "'") quoted = !quoted; else if (quoted) continue; else if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { out.push(text.slice(from, i)); from = i + 1; } }
      out.push(text.slice(from)); return out;
    }
    const refs = (/** @type {string} */ arg) => (arg.match(/'(?:[^']|'')*'|#\d+/g) || []).filter((x) => x[0] === '#').map((x) => Number(x.slice(1)));
    const SET = /^IFC(PROPERTYSET|ELEMENTQUANTITY|DOORLININGPROPERTIES|DOORPANELPROPERTIES|WINDOWLININGPROPERTIES|WINDOWPANELPROPERTIES)$/;

    /**
     * @param {string} text the file
     * @returns {{objects: Map<string, {cls: string, name: string, says: Map<string, string>}>, spell: (guid: string, key: string) => string, origin: (guid: string) => number[]}} what is said of every object by GlobalId;
     *   one of its words written out with all it names; and where its own placement stands, in the file's unit
     */
    function read(text) {
      /** @type {Map<number, {cls: string, args: string[], guid: string}>} */ const rows = new Map(); const line = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(((?:[^';]|'(?:[^']|'')*')*)\)\s*;/g; line.lastIndex = Math.max(0, text.indexOf('DATA;'));
      for (let m = line.exec(text); m; m = line.exec(text)) { const args = split(m[3].replace(/\s*[\r\n]+\s*/g, '')).map((a) => a.trim()); const g = /^'([0-3][0-9A-Za-z_$]{21})'$/.exec(args[0]); rows.set(Number(m[1]), { cls: m[2], args, guid: g && args.length > 3 && !/^IFC(PERSON|ORGANIZATION|ACTOR)/.test(m[2]) ? g[1] : '' }); }
      // What points at a shape or a material from outside: colours and layers.
      /** @type {Map<number, number[]>} */ const beside = new Map(); const lay = (/** @type {number} */ on, /** @type {number} */ what) => { const l = beside.get(on); if (l) l.push(what); else beside.set(on, [what]); };
      /** @type {Map<number, number>} */ const memo = new Map();
      const word = (/** @type {string} */ arg) => arg.replace(TOKEN, (x) => (x[0] === '#' ? '#' + whole(Number(x.slice(1))) : /^-?\d/.test(x) ? String(Number(Number(x).toPrecision(12))) : x));
      /** The content of a record with all it names; an object is only its GlobalId there. @param {number} id @returns {number} */
      function whole(id) {
        const had = memo.get(id); if (had !== undefined) return had; const r = rows.get(id); let n;
        if (!r) n = sum('missing'); else if (r.cls === 'IFCOWNERHISTORY') n = sum('owner'); else if (r.guid && !SET.test(r.cls)) n = sum('@' + r.guid);
        else n = sum(r.cls + '(' + (r.guid ? [r.args[0]].concat(r.args.slice(2).map(word)) : r.args.map(word)).join(',') + ')' + (beside.get(id) || []).slice().sort((a, b) => a - b).map((x) => '+' + x).join(''));
        memo.set(id, n); return n;
      }
      for (const r of rows.values()) {
        if (r.cls === 'IFCSTYLEDITEM' && r.args[0] !== '$') lay(refs(r.args[0])[0], sum('style ' + r.args.slice(1).map(word).join(',')));
        else if (/^IFCPRESENTATIONLAYER/.test(r.cls)) for (const on of refs(r.args[2])) lay(on, sum('layer ' + r.args[0]));
      }
      memo.clear();
      /** @type {Map<string, Map<string, number[]>>} */ const names = new Map(); const point = (/** @type {string} */ guid, /** @type {string} */ key, /** @type {number[]} */ to) => { const m = names.get(guid) || new Map(); names.set(guid, m); m.set(key, (m.get(key) || []).concat(to)); };
      /** @type {Map<string, {cls: string, name: string, says: Map<string, string>}>} */ const out = new Map(); const at = (/** @type {number} */ id) => { const r = rows.get(id); return r && r.guid && !SET.test(r.cls) && !/^IFCREL/.test(r.cls) ? out.get(r.guid) : undefined; };
      for (const r of rows.values()) {
        if (!r.guid || SET.test(r.cls) || /^IFCREL/.test(r.cls)) continue; const says = new Map(); const type = /TYPE$/.test(r.cls);
        r.args.forEach((a, i) => { if (i < 2) return; const first = rows.get(refs(a)[0]); const c = first ? first.cls : ''; const key = i === 2 ? 'name' : i === 3 ? 'description' : /PLACEMENT$/.test(c) ? 'place' : /^IFCPRODUCTDEFINITIONSHAPE$|^IFCREPRESENTATIONMAP$/.test(c) ? 'shape' : type && i === 5 ? 'psets' : 'attribute ' + i; says.set(key, word(a)); point(r.guid, key, refs(a)); });
        if (out.has(r.guid)) says.set('twice', r.cls); out.set(r.guid, { cls: r.cls, name: r.args[2], says });
      }
      for (const r of rows.values()) {
        if (!/^IFCREL/.test(r.cls)) continue; const alone = (/** @type {string} */ a) => a[0] !== '(';
        r.args.forEach((a, i) => { if (i < 4) return; for (const id of refs(a)) {
          const o = at(id); const own = rows.get(id); if (!o || !own) continue; const others = r.args.map((b, k) => (k < 4 || k === i || !alone(b) ? '' : word(b))).join('|'); const set = r.args.slice(4).map((b) => rows.get(refs(b)[0])).find((x) => x && SET.test(x.cls));
          const key = set ? (set.cls === 'IFCELEMENTQUANTITY' ? 'quantities ' : 'pset ') + set.args[2].slice(1, -1) : r.cls; o.says.set(key, (o.says.has(key) ? String(o.says.get(key)).split('\n') : []).concat(i + ':' + others).sort().join('\n')); point(own.guid, key, r.args.flatMap((b, k) => (k < 4 || k === i || !alone(b) ? [] : refs(b))));
        } });
      }
      const written = (/** @type {number} */ id, /** @type {Set<number>} */ seen) => { const r = rows.get(id); if (!r || seen.has(id)) return ''; seen.add(id); if (r.guid && !SET.test(r.cls)) return '@' + r.guid + ' '; return `${r.cls}(${r.args.join(',')}) ` + r.args.flatMap(refs).map((x) => written(x, seen)).join(''); };
      const spell = (/** @type {string} */ guid, /** @type {string} */ key) => { const o = out.get(guid); const seen = new Set(); const to = (names.get(guid) || new Map()).get(key) || []; return to.length ? to.map((/** @type {number} */ x) => written(x, seen)).join('') : (o && o.says.get(key)) || ''; };
      const origin = (/** @type {string} */ guid) => { const [p] = (names.get(guid) || new Map()).get('place') || []; const axis = rows.get(refs((rows.get(p) || { args: ['', ''] }).args[1])[0]); const at0 = axis && rows.get(refs(axis.args[0])[0]); return at0 ? at0.args[0].slice(1, -1).split(',').map(Number) : []; };
      return { objects: out, spell, origin };
    }

    /** @param {ReturnType<typeof read>} a @param {ReturnType<typeof read>} b @returns {{made: Array<{guid: string, cls: string}>, gone: Array<{guid: string, cls: string}>, changed: Array<{guid: string, cls: string, name: string, what: string[]}>}} */
    function compare(a, b) {
      const made = []; const gone = []; const changed = [];
      for (const [guid, o] of b.objects) if (!a.objects.has(guid)) made.push({ guid, cls: o.cls });
      for (const [guid, o] of a.objects) {
        const p = b.objects.get(guid); if (!p) { gone.push({ guid, cls: o.cls }); continue; }
        const what = Array.from(new Set([...o.says.keys(), ...p.says.keys()])).filter((k) => o.says.get(k) !== p.says.get(k)); if (o.cls !== p.cls) what.push('class'); if (what.length) changed.push({ guid, cls: o.cls, name: o.name, what: what.sort() });
      }
      return { made, gone, changed };
    }
    return { read, compare };
  });
})();
