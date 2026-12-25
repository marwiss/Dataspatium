// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building as a website (P-1474–P-1477): a folder of plain files that a client or a neighbour opens in any browser, also on a
 * telephone and from the disk. The building in 3D (docgen/web-scene), a list of its parts that needs no 3D, its drawings
 * (docgen/building-web-drawings) and a lasting address to each part. It is made from a reviewed copy of the model (ui/share/building-web):
 *
 * - `gather(id)`: the model's meshes, storeys and elements, and which property sets there are to choose among.
 * - `choose(model, settings)`: what the website is to hold, and only that. Everything after it, the scene, the list, the drawings and the
 *   files, is made of what it gives, so that what a choice leaves out is in no file.
 *   With only the outside that is the surfaces seen from outside (docgen/web-outside); rooms, persons and what tells of locks and alarms
 *   come along only by a choice of their own.
 * - `build(content, settings)`: index.html, stil.css, sida.js, modell.js, three.js, qr.js, licenser.txt and paket.json (docgen/web-package).
 *
 * The addresses are #del/<GlobalId>, #ritning/<name> and #vy/<camera, cut and what is hidden>. The camera's places are counted from an
 * origin that the app keeps for the building, so that they hold in the next version and never tell where on the map it stands.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/building-web', ['data/datasets', 'data/model', 'data/model-plans', 'data/photo-plans', 'viz/model-draw', 'platform/text', 'platform/turns', 'ui/i18n', 'docgen/plan-web', 'docgen/plan-web-page', 'docgen/web-package', 'docgen/web-scene', 'docgen/web-outside', 'docgen/building-web-page', 'docgen/building-web-drawings'],
    (datasets, modelData, modelPlans, plansMod, draw, text, turns, i18n, planWeb, planPage, webPackage, scenes, outside, pageFiles, drawings) => {
      const esc = text.escapeHtml; const str = (v) => (v === null || v === undefined ? '' : String(v)); const encode = (s) => new TextEncoder().encode(s);
      /** What is shown: only the outside, what a building permit shows, or everything. */
      const SCOPES = ['outside', 'permit', 'whole'];
      const STAGES = ['draft', 'proposal', 'permit', 'construction', 'asbuilt'];
      const DAY = /^\d{4}-\d{2}-\d{2}$/;
      /** The building itself: its walls, floors, openings, stairs and what stands on its ground, without furniture and installations. */
      const BUILDING = /^Ifc(Wall|CurtainWall|Slab|Roof|Window|Door|Plate|Member|Column|Beam|Stair|Ramp|Railing|Chimney|Covering|ShadingDevice|Footing|Pile|DeepFoundation|BuildingElement|BuiltElement|ElementAssembly|SolarDevice|Site$|GeographicElement|Pavement|Kerb|Course)/;
      /** What tells how a building is guarded, by class and by the name of a property. */
      const GUARD = /^Ifc(Alarm|Sensor|Controller|Actuator|AudioVisualAppliance|CommunicationsAppliance|UnitaryControlElement|ProtectiveDeviceTrippingUnit)/;
      const GUARD_NAME = /[Ss]ecur|[Aa]larm|[Bb]urglar|[Ii]nbrott|(^|[^A-Za-zÅÄÖåäö])([Ll]arm|[Ll]ås|lock)|Larm|Lås|Lock|[Ss]äkerhet|[Ss]akerhet|[Pp]assw|[Ll]ösenord|[Kk]ortläsare|[Pp]orttelefon/;
      const PERSON_NAME = /[Oo]wner(?!ship)|[Pp]erson(?!al)|[Aa]uthor(?!i)|[Cc]reated ?[Bb]y|[Mm]odified ?[Bb]y|[Uu]pphov|(^|[^A-Za-zÅÄÖåäö])[Ää]gare|[Aa]nsvarig|[Kk]ontakt|[Cc]ontact ?[Pp]|[Bb]oende|[Hh]yresg|[Tt]enant|[Oo]ccupant|E-?[Mm]ail|[Ee]-?post|[Pp]hone|[Tt]elefon/;
      const NEVER = /^Ifc(Opening|VoidingFeature|Annotation|Grid|Virtual|Structural|Space|SpatialZone|ExternalSpatial|Port|DistributionPort|LinearElement|Alignment|Referent|Reinforc|Tendon|MechanicalFastener|Fastener)/;
      const ROOM = 'IfcSpace';
      const clsOf = (typ) => str(typ).replace(/(StandardCase|ElementedCase)$/, '');

      // ---- what the model holds ----------------------------------------------------------------------------------------------------
      /** @param {string} id a model (a reviewed copy) */
      async function gather(id) {
        const meta = await datasets.get(id); if (!meta || !modelData.isModel(meta) || modelData.isDxf(meta)) throw new Error(D.t('byggweb.err.kind'));
        const m = await modelPlans.modelOf({ id }); if (!m.meshes || !m.meshes.byElement.size) throw new Error(D.t('byggweb.err.empty'));
        const rows = new Map((await modelData.rowsOf(id, 'select id, guid, typ, namn, typnamn, material, vaning from data')).map((r) => [Number(r.id), r]));
        const count = async (sql) => { try { return await modelData.rowsOf(id, sql); } catch (_e) { return []; } };
        const sets = new Map(); for (const table of ['_properties', '_quantities']) for (const r of await count(`select uppsattning as name, count(distinct id) as n from ${table} where coalesce(uppsattning, '') <> '' group by uppsattning`)) sets.set(str(r.name), Math.max(Number(r.n), sets.get(str(r.name)) || 0));
        const { north } = await modelPlans.northFor({ id });
        return { id, name: meta.name, info: meta.model || {}, meshes: m.meshes, storeys: m.storeys.map((s) => ({ name: s.whole ? '' : s.name, floor: s.floor })).sort((a, b) => a.floor - b.floor), names: m.names, rows, north, sets: Array.from(sets, ([name, n]) => ({ name, n })).sort((a, b) => a.name.localeCompare(b.name)) };
      }
      /** The property sets a choice starts with. @param {string} scope @param {Array<{name: string}>} sets @returns {string[]} */
      const setsFor = (scope, sets) => sets.map((s) => s.name).filter((name) => (scope === 'whole' ? true : scope === 'permit' ? /^Pset_\w*Common$/.test(name) : false));
      /** The settings to start from. @param {any} model */
      function defaults(model) {
        return { heading: str(model.info.building) || str(model.info.project) || str(model.name), publisher: '', contact: '', colour: '#1f4e79', logo: null, lang: i18n.language() === 'sv' ? 'sv' : 'en', stage: 'draft', day: i18n.formatDate(new Date()), scope: 'outside', sets: null, basics: true, rooms: false, persons: false, guard: false, drawings: true, ifcFile: false };
      }
      /** What a choice comes to once it is looked over: what does not go with the scope is off. @param {any} s */
      function settled(s) {
        const inside = s.scope !== 'outside';
        return Object.assign({}, s, { scope: SCOPES.includes(s.scope) ? s.scope : 'outside', rooms: inside && !!s.rooms, guard: s.scope === 'whole' && !!s.guard, ifcFile: s.scope === 'whole' && !!s.ifcFile });
      }
      /** What stops the settings, each as a text key's end. @param {any} s @returns {string[]} */
      const faults = (s) => [!str(s.heading).trim() ? 'heading' : '', !DAY.test(str(s.day)) ? 'day' : ''].filter(Boolean);

      // ---- what the website is to hold ----------------------------------------------------------------------------------------------
      /** The words of a page in its own language. @param {string} lang @returns {(key: string, params?: any) => string} */
      const wordsOf = (lang) => (key, params) => i18n.tIn(lang, 'byggweb.page.' + key, params);
      const capital = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);
      function kindWord(lang, cls) { for (const key of ['byggweb.page.kind.' + cls, 'thing.many.' + cls]) if (i18n.has(key)) return capital(i18n.tIn(lang, key)); return cls.replace(/^Ifc/, '').replace(/([a-z])([A-Z])/g, '$1 $2'); }

      /** One element's surfaces near the origin, a piece a colour. */
      function piecesOf(meshes, id, at) {
        const out = []; const list = meshes.byElement.get(id) || [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const b = meshes.batches[list[i]]; if (!b || b.points || !b.index) continue; const own = new Map(); const pos = []; const index = new Uint32Array(list[i + 2] - (list[i + 2] % 3));
          for (let k = 0; k < index.length; k++) { const v = b.index[list[i + 1] + k]; let n = own.get(v); if (n === undefined) { n = own.size; own.set(v, n); const p = at(b.positions[v * 3], b.positions[v * 3 + 1], b.positions[v * 3 + 2]); pos.push(p[0], p[1], p[2]); } index[k] = n; }
          if (index.length) out.push({ colour: Array.from(b.color || [0.8, 0.8, 0.8, 1]), pos: Float32Array.from(pos), index });
        }
        return out;
      }
      /** Leaves only the triangles of the parts that are seen from outside. @param {any[]} parts @param {any[]} others what only stands in the way */
      async function onlyOutside(parts, others) {
        const pace = turns.pace(); const count = (list) => list.reduce((n, p) => n + p.pieces.reduce((m, x) => m + x.index.length / 3, 0), 0); const solid = count(parts); const all = parts.concat(others); await pace.rest();
        const panes = []; for (const p of all) if (/^Ifc(Window|Door)/.test(p.cls)) { const own = []; for (const x of p.pieces) for (let i = 0; i < x.pos.length; i++) own.push(x.pos[i]); panes.push(outside.pane(own)); if (pace.due()) await pace.rest(); }
        const pos = new Float32Array((solid + count(others)) * 9 + panes.reduce((n, p) => n + p.length, 0)); const body = new Uint32Array(pos.length / 9); let t = 0; await pace.rest();
        for (let i = 0; i < all.length; i++) { for (const x of all[i].pieces) for (let k = 0; k < x.index.length; k += 3) { for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) pos[t * 9 + j * 3 + a] = x.pos[x.index[k + j] * 3 + a]; body[t++] = i; } if (pace.due()) await pace.rest(); }
        for (const p of panes) { pos.set(p, t * 9); for (let k = 0; k < p.length / 9; k++) body[t++] = 0xffffffff; }
        await pace.rest(); const seen = await outside.seen({ pos, body, solid }); await pace.rest(); t = 0;
        for (const p of parts) {
          let any = false; const from = t; for (const x of p.pieces) for (let k = 0; k < x.index.length; k += 3) if (seen[t++]) any = true;
          // A window or a door seen from outside is kept whole: it tells nothing of the rooms, and half a pane would be a hole.
          if (any && /^Ifc(Window|Door)/.test(p.cls)) continue;
          t = from;
          p.pieces = p.pieces.map((x) => { const keep = []; for (let k = 0; k < x.index.length; k += 3) if (seen[t++]) keep.push(x.index[k], x.index[k + 1], x.index[k + 2]); return trimmed(x, keep); }).filter((x) => x.index.length);
          if (pace.due()) await pace.rest();
        }
        return parts.filter((p) => p.pieces.length);
      }
      /** A piece with only some of its triangles, and only their corners. */
      function trimmed(x, keep) {
        const own = new Map(); const pos = []; const index = new Uint32Array(keep.length); keep.forEach((v, k) => { let n = own.get(v); if (n === undefined) { n = own.size; own.set(v, n); pos.push(x.pos[v * 3], x.pos[v * 3 + 1], x.pos[v * 3 + 2]); } index[k] = n; });
        return { colour: x.colour, pos: Float32Array.from(pos), index };
      }

      /**
       * What the website is to hold. @param {any} model what `gather` gave @param {any} settings @param {{origin?: number[]|null}} [options] origin: the one an earlier version was counted from
       * @returns {Promise<any>} {parts: [{id, name, cls, level, facts, sets, pieces, room}], kinds, levels, rooms, sets, origin, north, left}: left the number of elements left out, held: of facts held back, inner: the parts seen from outside that the model says are inside
       */
      async function choose(model, settings, options = {}) {
        const s = settled(settings); if (i18n.loadLanguage && !i18n.loaded().includes(s.lang)) await i18n.loadLanguage(s.lang);
        const w = wordsOf(s.lang); const pace = turns.pace(); const meshes = model.meshes; const toModel = plansMod.affineOf((p) => draw.toIfc(meshes.coordination, p)); const focus = draw.boundsOf(meshes);
        const origin = options.origin && options.origin.length === 3 && options.origin.every(Number.isFinite) ? options.origin : [Math.round((focus.min[0] + focus.max[0]) / 2), Math.round((focus.min[1] + focus.max[1]) / 2), Math.round(model.storeys.length ? model.storeys[0].floor : focus.min[2])];
        const at = (x, y, z) => { const p = toModel(x, y, z); return [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]; };
        await pace.rest();
        const levelAt = new Map(model.storeys.map((l, i) => [l.name.toLowerCase(), i])); const levelOf = (r) => { const i = levelAt.get(str(r.vaning).toLowerCase()); return i === undefined ? -1 : i; };
        const takes = (cls) => !NEVER.test(cls) && (s.guard || !GUARD.test(cls)) && (s.scope === 'whole' || BUILDING.test(cls));
        let parts = []; const others = [];
        for (const id of meshes.byElement.keys()) {
          const r = model.rows.get(id); const cls = clsOf(r ? r.typ : ''); const take = !!r && takes(cls); if (!take && (s.scope !== 'outside' || !r || NEVER.test(cls))) continue;
          const p = { of: id, cls, pieces: piecesOf(meshes, id, at), level: r ? levelOf(r) : -1 }; if (!p.pieces.length) continue; (take ? parts : others).push(p); if (pace.due()) await pace.rest();
        }
        if (s.scope === 'outside') {
          parts = await onlyOutside(parts, others);
          // Behind the glass there is nothing on this page: it is shown as a surface.
          await pace.rest(); for (const p of parts) for (const x of p.pieces) if (x.colour[3] < 0.99) x.colour = [0, 1, 2].map((k) => x.colour[k] * 0.45 + [0.36, 0.45, 0.52][k] * 0.55).concat(1); await pace.rest();
        }
        const rooms = [];
        if (s.rooms) for (const room of await modelPlans.roomsOfModel({ id: model.id }, model.names)) {
          const r = model.rows.get(room.id); if (!r || !room.tris.length) continue; const z = room.z[0] - origin[2] + 0.03; const pos = []; let area = 0; let mx = 0; let my = 0;
          for (let i = 0; i + 5 < room.tris.length; i += 6) { const t = room.tris.slice(i, i + 6); const a = Math.abs((t[2] - t[0]) * (t[5] - t[1]) - (t[4] - t[0]) * (t[3] - t[1])) / 2; area += a; mx += (a * (t[0] + t[2] + t[4])) / 3; my += (a * (t[1] + t[3] + t[5])) / 3; for (let k = 0; k < 6; k += 2) pos.push(t[k] - origin[0], t[k + 1] - origin[1], z); }
          if (!area) continue;
          const words = i18n.formatNumber(area, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m²'; const level = levelOf(r); rooms.push({ part: parts.length, level, name: str(room.name), area: words, at: [mx / area - origin[0], my / area - origin[1]] });
          parts.push({ of: room.id, cls: ROOM, room: true, level, pieces: [{ colour: [0.55, 0.72, 0.86, 1], pos: Float32Array.from(pos), index: Uint32Array.from({ length: pos.length / 3 }, (_v, i) => i) }], area: words });
        }
        if (!parts.length) throw new Error(D.t('byggweb.err.nothing'));

        // What is said of each: its name and class, and of its properties the chosen sets, those that are alike told once.
        const wanted = new Set(s.sets || setsFor(s.scope, model.sets)); const byPart = new Map(parts.map((p) => [p.of, new Map()])); let kept = 0; await pace.rest();
        const tell = (r, value) => { const own = byPart.get(Number(r.id)); if (!own || !value || (!s.guard && GUARD_NAME.test(r.namn + ' ' + r.uppsattning)) || (!s.persons && PERSON_NAME.test(r.namn))) { if (own && value) kept++; return; } const set = str(r.uppsattning); if (!own.has(set)) own.set(set, new Map()); if (!own.get(set).has(r.namn)) own.get(set).set(str(r.namn), value); };
        const number = (v) => i18n.formatNumber(Number(v), { maximumFractionDigits: 3 }); const unit = (v) => (v ? ' ' + v : '');
        if (wanted.size) {
          const names = Array.from(wanted, (x) => "'" + x.replace(/'/g, "''") + "'").join(', ');
          for (const r of await modelData.rowsOf(model.id, `select id, uppsattning, namn, varde, tal, enhet from _properties where uppsattning in (${names}) and coalesce(varde, '') <> '' order by kalla, uppsattning, namn`)) { tell(r, r.varde === 'true' ? w('yes') : r.varde === 'false' ? w('no') : (r.tal !== null && r.tal !== undefined ? number(r.tal) : str(r.varde)) + unit(r.enhet)); if (pace.due()) await pace.rest(); }
          let quantities = []; try { quantities = await modelData.rowsOf(model.id, `select id, uppsattning, namn, varde, enhet from _quantities where uppsattning in (${names}) and varde is not null order by uppsattning, namn`); } catch (_e) { quantities = []; }
          for (const r of quantities) { tell(r, number(r.varde) + unit(r.enhet)); if (pace.due()) await pace.rest(); }
        }
        const sets = []; const setAt = new Map(); const guids = new Set(); const kindAt = new Map();
        const out = []; for (const p of parts) {
          if (pace.due()) await pace.rest();
          const r = model.rows.get(p.of); const id = str(r.guid) && !guids.has(str(r.guid)) ? str(r.guid) : ''; guids.add(id); if (!kindAt.has(p.cls)) kindAt.set(p.cls, kindWord(s.lang, p.cls));
          const own = Array.from(byPart.get(p.of) || [], ([title, values]) => { const set = [title, Array.from(values)]; const key = JSON.stringify(set); let i = setAt.get(key); if (i === undefined) { i = sets.length; setAt.set(key, i); sets.push(set); } return i; });
          const facts = p.room ? [[w('fact.area'), p.area]] : s.basics ? [[w('fact.type'), str(r.typnamn)], [w('fact.material'), str(r.material)]].filter((f) => f[1]) : [];
          out.push({ id, name: (p.room ? str(model.names.get(p.of)) : str(r.namn)) || kindAt.get(p.cls), cls: p.cls, level: p.level, facts, sets: own, pieces: p.pieces, room: !!p.room });
        }
        await pace.rest();
        // What the model itself says is inside, and yet is seen from outside: a roof or a wall may be missing.
        let inner = []; if (s.scope === 'outside') { const mine = new Map(parts.map((p, i) => [p.of, out[i].name])); try { inner = (await modelData.rowsOf(model.id, "select distinct id from _properties where namn = 'IsExternal' and varde = 'false'")).map((r) => mine.get(Number(r.id))).filter(Boolean); } catch (_e) { inner = []; } await pace.rest(); }
        const used = new Set(out.map((p) => p.level)); const levels = []; const levelTo = new Map(); model.storeys.forEach((l, i) => { if (used.has(i)) { levelTo.set(i, levels.length); levels.push({ name: l.name, floor: l.floor - origin[2] }); } });
        for (const p of out) p.level = levelTo.has(p.level) ? levelTo.get(p.level) : -1;
        for (const x of rooms) x.level = levelTo.has(x.level) ? levelTo.get(x.level) : -1;
        return { settings: s, parts: out, kinds: Array.from(kindAt, ([cls, label]) => ({ cls, label })).sort((a, b) => a.label.localeCompare(b.label, s.lang)), levels, rooms, sets, origin, north: model.north, left: meshes.byElement.size - out.filter((p) => !p.room).length, held: kept, inner };
      }
      /**
       * What lies in the reviewed file and yet is not on the page, for the question whether the file is to go along (P-1692): all kinds of it that there are, each with how many.
       * @param {any} model @param {any} c what `choose` gave @returns {Promise<Array<{kind: string, n: number}>>} people (persons, organisations and addresses), persons and guard (properties, and guard's own parts), sets, basics, rooms, parts and inner
       */
      async function behind(model, c) {
        const s = c.settings; const n = { people: 0, persons: 0, guard: 0, sets: 0, basics: 0, rooms: 0, parts: 0, inner: c.inner.length }; const pace = turns.pace(); const wanted = new Set(s.sets || setsFor(s.scope, model.sets));
        n.people = Number((await modelData.rowsOf(model.id, "select count(*) as n from _entities where upper(typ) in ('IFCPERSON', 'IFCORGANIZATION', 'IFCPOSTALADDRESS', 'IFCTELECOMADDRESS')"))[0].n);
        // A property is counted once: as what it tells of, whether its set is chosen or not.
        for (const r of await modelData.rowsOf(model.id, "select uppsattning, namn, count(*) as n from _properties where coalesce(varde, '') <> '' group by uppsattning, namn")) if (!s.guard && GUARD_NAME.test(r.namn + ' ' + r.uppsattning)) n.guard += Number(r.n); else if (!s.persons && PERSON_NAME.test(r.namn)) n.persons += Number(r.n);
        n.sets = model.sets.filter((x) => !wanted.has(x.name)).length; const here = new Set(c.parts.map((p) => p.id));
        for (const r of model.rows.values()) { if (pace.due()) await pace.rest(); if (!s.basics && (str(r.typnamn) || str(r.material))) n.basics++; if (here.has(str(r.guid))) continue; const cls = clsOf(r.typ); if (cls === ROOM) n.rooms++; else if (!s.guard && GUARD.test(cls)) n.guard++; else n.parts++; }
        return Object.entries(n).filter(([, v]) => v > 0).map(([kind, v]) => ({ kind, n: v }));
      }
      /** Every text of the model's that the website would hold, for the search for personal data. @param {any} c what `choose` gave @returns {string[]} */
      const textsOf = (c) => Array.from(new Set(c.parts.flatMap((p) => [p.name].concat(p.facts.map((f) => f[1]))).concat(c.sets.flatMap((x) => [x[0]].concat(x[1].flat())), c.levels.map((l) => l.name), c.rooms.map((r) => r.name)).filter(Boolean)));
      /** Puts other texts in their place; the IFC file, which still has the old ones, then stays behind. @param {any} c @param {Map<string, string>} instead */
      function change(c, instead) {
        const to = (v) => (instead.has(v) ? /** @type {string} */ (instead.get(v)) : v);
        if (instead.size) c.settings = Object.assign({}, c.settings, { ifcFile: false });
        for (const p of c.parts) { p.name = to(p.name); p.facts = p.facts.map((f) => [f[0], to(f[1])]); }
        c.sets = c.sets.map((x) => [to(x[0]), x[1].map((f) => f.map(to))]); for (const x of c.levels.concat(c.rooms)) x.name = to(x.name);
      }

      // ---- the website ---------------------------------------------------------------------------------------------------------------
      // An arrow round, drawn and not a letter: few fonts have one, and the browser looks through them all for it before the page is shown.
      const TURN = (right = false) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path${right ? ' transform="matrix(-1 0 0 1 24 0)"' : ''} d="M4.8 4.5v5.6h5.6M5 10a7.5 7.5 0 1 1 .6 7"/></svg>`;
      /** A list of parts longer than this is printed only when it is asked for, and about how many of them a sheet takes. */
      const PRINTED = 300; const ON_SHEET = 90;
      const hashOf = (kind, id) => `#${kind}/${encodeURIComponent(id)}`;
      /**
       * @param {any} c what `choose` gave @param {{name: string, info: any}} model @param {{before?: Record<string, string[]>, address?: string, today?: string, ifc?: Uint8Array|null, solve?: any}} [options] before: the parts of
       *   earlier versions, {GlobalId: [name, version, address]}; ifc: the reviewed file, taken along only when the settings say so
       * @returns {Promise<{blob: Blob, list: any, entries: Record<string, Uint8Array>, name: string, links: any, left: string[]}>}
       */
      async function build(c, model, options = {}) {
        const s = c.settings; const wrong = faults(s); if (wrong.length) throw new Error(D.t('byggweb.fault.' + wrong[0])); const w = wordsOf(s.lang);
        const entries = /** @type {Record<string, Uint8Array>} */ ({}); const colours = planWeb.look(s.colour); const made = options.today || i18n.formatDate(new Date()); const title = str(s.heading).trim(); const stage = w('stage.' + s.stage);
        const drawn = s.drawings ? await drawings.make(c, { cuts: s.scope !== 'outside', w, slug: (x) => webPackage.slug(x, 'plan'), solve: options.solve }) : { list: [], left: [] }; await turns.next();
        const surfaces = await scenes.encode(c.parts); const kindAt = new Map(c.kinds.map((k, i) => [k.cls, i])); const logo = s.logo ? planWeb.logoOf(s.logo) : null; if (logo) entries[`bilder/logotyp.${logo.ending}`] = logo.bytes;
        const base = webPackage.slug(title, 'byggnad'); if (s.ifcFile && options.ifc) entries[`data/${base}.ifc`] = options.ifc;

        // The list of the parts: by storey and kind, readable without script.
        const levels = c.levels.map((l, i) => ({ i, name: l.name || w('building') })).concat(c.parts.some((p) => p.level < 0) ? [{ i: -1, name: w('nolevel') }] : []);
        const item = (p) => `<li${p.id ? ` id="${esc('del/' + p.id)}"` : ''}>${p.id ? `<a href="${esc(hashOf('del', p.id))}">${esc(p.name)}</a>` : esc(p.name)}${p.facts.length ? ` <span class="liten">${esc(p.facts.map((f) => f[1]).join(', '))}</span>` : ''}</li>`;
        // In turns: a large model has tens of thousands of parts.
        const pace = turns.pace(); const byPlace = new Map(); for (const p of c.parts) { const key = p.level + ' ' + p.cls; if (!byPlace.has(key)) byPlace.set(key, []); byPlace.get(key).push(p); } const rest = async () => { if (pace.due()) await pace.rest(); };
        const listing = []; for (const l of levels) {
          const inside = []; let n = 0; for (const k of c.kinds) { const of = byPlace.get(l.i + ' ' + k.cls); if (!of) continue; n += of.length; inside.push(`<div class="slag"><h3>${esc(k.label)} (${of.length})</h3><ul>`, ...await turns.texts(of, item), '</ul></div>'); await rest(); }
          listing.push(`${listing.length ? '\n' : ''}<details class="vaning"><summary>${esc(l.name)} (${n})</summary>`, ...inside, '</details>');
        }
        const planOf = (i) => drawn.list.find((d) => d.level === i);
        const switches = levels.map((l) => { const plan = planOf(l.i); return `<li><label><input type="checkbox" checked data-vaning="${l.i}">${esc(l.name)}</label><span class="val"><button type="button" class="knapp" data-bara="${l.i}" aria-label="${esc(w('only.this', { name: l.name }))}">${esc(w('only'))}</button>${plan ? `<a class="knapplank" href="${esc(hashOf('ritning', plan.key))}" aria-label="${esc(plan.title)}">${esc(w('openplan'))}</a>` : ''}</span></li>`; }).join('');
        const kinds = c.kinds.map((k, i) => `<li><label><input type="checkbox" checked data-slag="${i}">${esc(k.label)}</label></li>`).join(''); const cuts = s.scope !== 'outside';
        const head = `<!doctype html>\n<html lang="${s.lang}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${webPackage.policy([], true)}"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><title>${esc([title, stage].join(' – '))}</title><link rel="stylesheet" href="stil.css"><script defer src="three.js"></script><script defer src="qr.js"></script><script defer src="modell.js"></script><script defer src="sida.js"></script></head>\n`;
        const about = [str(s.publisher).trim(), str(s.contact).trim()].filter(Boolean);
        const printed = c.parts.length <= PRINTED; const n = (v) => Number(v).toLocaleString(s.lang); const ticks = [drawn.list.length ? ['skrivritningar', w('print.drawings', { n: n(drawn.list.length) }), true] : null, ['skrivdelar', printed ? w('print.parts', { n: n(c.parts.length) }) : w('print.parts.many', { n: n(c.parts.length), sheets: n(Math.ceil(c.parts.length / ON_SHEET)) }), printed]].filter(Boolean);
        const paper = `<section class="bara-skript" id="papper"><details><summary>${esc(w('print'))}</summary><p class="liten">${esc(w('print.how'))}</p><ul class="reglage">${ticks.map(([id, words, on]) => `<li><label><input type="checkbox" id="${id}"${on ? ' checked' : ''}>${esc(words)}</label></li>`).join('')}</ul><p><button type="button" class="knapp" data-skrivut="">${esc(w('print'))}</button></p></details></section>\n`;
        const page = [head + `<body class="byggnad"><a class="hoppa" href="#delar">${esc(w('skip'))}</a>\n<header class="sidhuvud">${logo ? `<img src="bilder/logotyp.${logo.ending}" alt="${esc(s.publisher || w('logo'))}">` : ''}<div>${s.publisher ? `<p>${esc(str(s.publisher).trim())}</p>` : ''}<h1>${esc(title)}</h1></div></header>\n`
          + `<div class="skede" id="skede" role="region" aria-label="${esc(w('stage'))}"><p><strong>${esc(stage)}</strong> ${esc(s.day)}</p><p class="liten">${esc(w('scope.' + s.scope))}</p>${s.contact ? `<p class="liten">${esc(w('contact'))} ${esc(str(s.contact).trim())}</p>` : ''}</div>\n`
          + `<div class="besked" id="meddelande" role="alert" tabindex="-1" hidden></div>\n<div class="delar">\n<section class="kartdel" id="karta" aria-label="${esc(w('model'))}"><div id="kartyta"><p class="not" id="laddar" role="status" hidden>${esc(w('loading'))}</p><noscript><p>${esc(w('noscript'))}</p></noscript></div>`
          + `<div class="kartknappar" id="verktyg"><button type="button" class="knapp" data-kamera="hela">${esc(w('whole'))}</button><button type="button" class="knapp smal" data-kamera="in" aria-label="${esc(w('zoomin'))}">+</button><button type="button" class="knapp smal" data-kamera="ut" aria-label="${esc(w('zoomout'))}">−</button><button type="button" class="knapp smal" data-kamera="vanster" aria-label="${esc(w('left'))}">${TURN()}</button><button type="button" class="knapp smal" data-kamera="hoger" aria-label="${esc(w('right'))}">${TURN(true)}</button><button type="button" class="knapp" data-kamera="ovan">${esc(w('above'))}</button><button type="button" class="knapp" data-vy="">${esc(w('view.copy'))}</button><button type="button" class="knapp" data-qr="vy">${esc(w('qr'))}</button><span class="liten" id="platssvar" role="status"></span></div>`
          + `<div id="valt" role="region" aria-label="${esc(w('chosen'))}" hidden></div></section>\n<main class="text" id="text" tabindex="-1">`
          + `<section class="bara-skript" id="visa"><h2>${esc(w('show'))}</h2><p><button type="button" class="knapp" data-allt="">${esc(w('show.all'))}</button></p><details open><summary>${esc(w('levels'))}</summary><ul class="reglage">${switches}</ul></details><details><summary>${esc(w('kinds'))}</summary><ul class="reglage tva">${kinds}</ul></details>`
          + (cuts ? `<details id="snitt"><summary>${esc(w('cut'))}</summary><p><label for="snittval">${esc(w('cut.way'))}</label> <select id="snittval"><option value="">${esc(w('cut.none'))}</option><option value="2">${esc(w('cut.level'))}</option><option value="1">${esc(w('cut.front'))}</option><option value="0">${esc(w('cut.side'))}</option></select></p><p><label for="snittlage">${esc(w('cut.at'))}</label> <input type="range" id="snittlage" min="0" max="1000" value="500" disabled> <output id="snittsvar" for="snittlage"></output></p><p><button type="button" class="knapp" id="vand" disabled>${esc(w('cut.turn'))}</button></p></details>` : '') + `</section>\n` + paper
          + (drawn.list.length ? `<section id="ritningar"><h2>${esc(w('drawings'))}</h2><p class="liten bara-skript">${esc(w('drawings.how'))}</p>` : ''),
          ...drawn.list.flatMap((d, i) => [`${i ? '\n' : ''}<details class="ritning" id="${esc('ritning/' + d.key)}"><summary>${esc(d.title)}</summary><div class="tabell"><noscript>`, d.svg, '</noscript></div></details>']),
          (drawn.list.length ? '</section>\n' : '') + `<section id="delar"><h2>${esc(w('parts'))}</h2><p>${esc(w('parts.how'))}</p><div class="sok"><label for="sokord">${esc(w('search'))}</label><input type="search" id="sokord" autocomplete="off"><p class="liten" id="traffantal" role="status"></p></div>\n<div id="byggdelar">`, ...listing, `</div></section>\n`
          + (entries[`data/${base}.ifc`] ? `<section id="data"><h2>${esc(w('data'))}</h2><p><a href="data/${base}.ifc" download>${esc(w('data.ifc'))}</a></p></section>` : '')
          + `</main>\n<footer class="liten">${about.length ? `<p>${esc(about.join(', '))}</p>` : ''}<p>${esc(w('guide'))}</p><p>${esc(w('made', { day: made }))} <a href="licenser.txt">${esc(w('licences'))}</a></p></footer>\n</div>\n<dialog id="qrruta" aria-labelledby="qrrubrik"><h2 id="qrrubrik">${esc(w('qr'))}</h2><div id="qrkod"></div><p class="liten" id="qradress"></p><p><button type="button" class="knapp" data-kopiera="">${esc(w('copy'))}</button> <button type="button" class="knapp" data-stang="">${esc(w('close'))}</button></p></dialog></body></html>\n`];
        await turns.next(); entries['index.html'] = await turns.bytes(page); await turns.next(); const here = new Set(c.parts.map((p) => p.id));

        const known = Object.fromEntries(Object.entries(options.before || {}).filter(([k]) => !here.has(k)).map(([k, v]) => [k, [str(v[0]), str(v[1]), planWeb.versionAddress(v[2])]])); const address = planWeb.versionAddress(options.address);
        const texts = {}; for (const k of ['nomodel', 'label', 'close', 'copy', 'copied', 'notcopied', 'qr', 'qr.file', 'zoom', 'drawings.in', 'nopart', 'gone', 'older', 'nodrawing', 'hits', 'hits.some', 'hits.more', 'nohits', 'chosen.is', 'fact.kind', 'fact.level', 'above.level', 'view.copied', 'nofacts']) texts[k] = w(k);
        const data = { texts, mark: '#e8590c', address, lang: s.lang, kinds: c.kinds.map((k) => Object.assign({}, k, drawings.GROUND.test(k.cls) ? { ground: true } : {})), levels: c.levels.map((l) => ({ name: l.name, floor: Math.round(l.floor * 1000) / 1000 })), sets: c.sets, drawings: drawn.list.map((d) => ({ key: d.key, title: d.title, place: d.place })), before: known };
        const { pos, index, ...small } = surfaces; const chunks = (list) => list.map((x, i) => `${i ? ',' : ''}"${x}"`);
        const rows = await turns.texts(c.parts, (p, n) => (n ? ',' : '') + JSON.stringify([p.id, p.name, kindAt.get(p.cls), p.level, p.facts, p.sets])); await turns.next();
        entries['modell.js'] = await turns.bytes([`window.dmBuilding = ${JSON.stringify(data).slice(0, -1)},"surfaces":`, `${JSON.stringify(small).slice(0, -1)},"pos":[`, ...chunks(pos), '],"index":[', ...chunks(index), ']},"parts":[', ...rows, ']};\n']); await turns.next(); entries['three.js'] = encode(await scenes.three()); entries['qr.js'] = encode(await D.assets.loadText('qrcode-generator/qrcode-inline.js'));
        entries['sida.js'] = encode(pageFiles.code(scenes.viewer)); entries['stil.css'] = encode(planPage.css(colours) + pageFiles.css()); entries['licenser.txt'] = encode(pageFiles.LICENCES);

        const label = `${stage} ${s.day}`; const links = { del: Object.fromEntries(c.parts.filter((p) => p.id).map((p) => [p.id, p.name])), ritning: drawn.list.map((d) => d.key) }; await turns.next();
        const version = { slug: webPackage.slug(label, 'version'), label, stage: s.stage, day: s.day, made };
        const { blob, list } = await webPackage.pack(entries, { kind: 'byggnad', id: str(model.info.projectGuid) || base, title, language: s.lang, publisher: str(s.publisher).trim(), version, index: false, hosts: [], links: { del: Object.keys(links.del), ritning: links.ritning } });
        return { blob, list, entries, name: `${base}-${version.slug}`, links, left: drawn.left };
      }
      return { SCOPES, STAGES, gather, defaults, setsFor, settled, faults, choose, behind, textsOf, change, build };
    });
})();
