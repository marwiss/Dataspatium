// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Provisions for void in pure IFC (M9, decision F673 a): who draws a pipe or a duct asks for a hole, who has the wall or the slab
 * answers, and the hole is cut. Each step is IFC's own:
 * - the provision is an IfcVirtualElement in IFC 4.3 and an IfcBuildingElementProxy in IFC4, both PROVISIONFORVOID, with its measures in the
 *   standard's set (Pset_ProvisionForVoid, in IFC4 and IFC2X3 Pset_BuildingElementProxyProvisionForVoid);
 * - the answer is an IfcApproval with the provision's GlobalId as its identifier, its status and its day;
 * - the hole is an IfcOpeningElement in the wall or the slab (analysis/clash-remedy holeIn).
 * Every step goes into Ändringar in the file that has the element; nothing is changed here. `run` tries the provisions of a model and its linked
 * models against the bodies as they are (analysis/void-provision-core), so a pipe or a wall changed after the approval shows.
 * As BCF each provision is one issue whose identity comes from its GlobalId, so an answer given in another program is found again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/void-provisions', ['data/datasets', 'data/model', 'data/model-links', 'data/model-approvals', 'analysis/clash', 'analysis/clash-remedy', 'analysis/schedule', 'engines/ifc-said', 'data/ifc-step', 'data/bcf-xml', 'analysis/void-provision-core', 'platform/worker-parts', 'data/ifc-places', 'analysis/clash-wholes', 'data/approval-words'],
    (datasets, model, links, approvals, clash, remedy, schedule, ifc, ifcStep, bcfXml, core, workerParts, places, wholes, approvalWords) => {
      const SETS = ['Pset_ProvisionForVoid', 'Pset_BuildingElementProxyProvisionForVoid'];
      const CLASSES = ['IfcVirtualElement', 'IfcBuildingElementProxy'];
      /** What a hole is made in, and what never goes through one: the building's own parts and what fills or furnishes it. */
      const HOST = /^Ifc(Wall|Slab|Roof|Plate|Covering)/; const SOLID = /^Ifc(Wall|Slab|Roof|Plate|CurtainWall)/;
      const NOT_THROUGH = /^Ifc(Wall|Slab|Roof|Plate|CurtainWall|Door|Window|Stair|Ramp|Railing|Furni|SystemFurniture|Opening|Virtual|Space|Annotation|Grid|Geographic|Building|Reinforcing|Element)/;
      /** What a run of pipe, duct or cable is made of, one part after the other. */ const LINE = /(Segment|Fitting)$/i;
      const KINDS = ['approved', 'refused', 'changed']; const GAP = 0.05; const OPENINGS = ['IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE'];
      const q = (s) => `'${String(s).replace(/'/g, "''")}'`; const rowsOf = (res) => (res && res[0] ? res[0].values : []);
      const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      const mm = (v) => Math.round(v * 1000) / 1000 + 0;

      /** What an answer's words mean, in the app's own and in those other programs write. @param {string} words @returns {string} one of KINDS, or '' for none */
      function kindOf(words) {
        const s = String(words || '').trim().toLowerCase();
        if (/^(ej|inte|icke|not|un|nicht)[\s_-]*(godkän|approv|accept|freigegeb|genehmig|akzept)|abgelehn|zurückgewies|avslag|avvis|avböj|refus|reject|declin|denied/.test(s)) return 'refused';
        if (/(?<!oför)ändra|(?<!unver)änder|(?<!un)chang|revis|modif|amend/.test(s)) return 'changed';
        // One that denies or awaits it, such as "not yet approved", is no approval.
        return approvalWords.said(words, 'godkän(?:d|da|t|ts)|approved|accepted|accepterad|accepterat|released|freigegeben|genehmigt|akzeptiert') && (approvalWords.approves(String(words)) || /released/.test(s)) ? 'approved' : '';
      }
      /** The names the app gives a proposal say its size, in the language it was made in. */
      const NAMED = [/^(Hål|Hole) (\d+) × (\d+) (för|for) ([^]+)$/, /^(Runt hål|Round hole) Ø (\d+) (för|for) ([^]+)$/, /^(Durchbruch) (\d+) × (\d+) (für) ([^]+)$/, /^(Runder Durchbruch) Ø (\d+) (für) ([^]+)$/];
      const isNamed = (name) => NAMED.some((x) => x.test(String(name || '')));
      /** The name with the size it now has, where the name is the app's own; one of the person's own stands. @param {string} name @param {boolean} round @param {any} size {width, height} or {diameter} */
      function renamed(name, round, size) {
        const m = NAMED.map((x) => x.exec(String(name || ''))).find(Boolean); if (!m) return name;
        const say = /^(Hål|Runt)/.test(m[1]) ? ['Runt hål', 'Hål', 'för'] : /^(Durch|Runder)/.test(m[1]) ? ['Runder Durchbruch', 'Durchbruch', 'für'] : ['Round hole', 'Hole', 'for']; const what = m[m.length - 1]; const s = (v) => String(Math.round(Number(v) * 1000));
        return (round ? `${say[0]} Ø ${s(size.diameter)} ` : `${say[1]} ${s(size.width)} × ${s(size.height)} `) + say[2] + ' ' + what;
      }
      const bytesOf = async (id) => { const own = await model.original(id); if (!own) { const meta = await datasets.get(id); throw new Error(D.t('clash.err.nofile', { name: meta ? meta.name : id })); } return own.bytes instanceof Uint8Array ? own.bytes : new Uint8Array(own.bytes); };

      /**
       * The provisions of one model with their measures and the latest answer. @param {string} datasetId
       * @returns {Promise<Array<{datasetId: string, id: number, guid: string, typ: string, namn: string, vaning: string, measures: Record<string, any>, answer: {kind: string, status: string, date: string, note: string}|null}>>}
       */
      async function read(datasetId) {
        const { engine } = await datasets.ensureOpen(datasetId); const all = async (sql) => rowsOf(await engine.exec(sql));
        const rows = (await all(`select id, guid, typ, namn, vaning, objekttyp from data where typ in (${CLASSES.map(q).join(', ')})`)); if (!rows.length) return [];
        const said = new Set(); const list = CLASSES.map((c) => q(c.toUpperCase())).join(', ');
        for (const [id, cls, text] of await all(`select id, upper(typ), attribut from _entities where upper(typ) in (${list})`)) if (places.predefinedOf(cls, schedule.argsOf(String(text || ''))) === 'PROVISIONFORVOID') said.add(Number(id));
        const measures = new Map();
        for (const [id, name, value, number] of await all(`select id, namn, varde, tal from _properties where uppsattning in (${SETS.map(q).join(', ')})`)) { if (!measures.has(Number(id))) measures.set(Number(id), {}); measures.get(Number(id))[name] = number === null || number === undefined ? value : Number(number); }
        const own = rows.filter((r) => said.has(Number(r[0])) || measures.has(Number(r[0])) || /provision\s*for\s*void/i.test(String(r[5] || ''))); if (!own.length) return [];
        const held = approvals.byElement((await approvals.read(datasetId)).approvals.map((x) => Object.assign({}, x, { elements: x.ids })));
        // What the file says each is for: the other element of an IfcRelInterferesElements, whichever way round it was written.
        const meant = new Map(); const mine = new Set(own.map((r) => Number(r[0])));
        for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELINTERFERESELEMENTS'")) {
          const a = schedule.argsOf(String(text || '')); const [x, y] = [a[4], a[5]].map((v) => (v && v.r !== undefined ? Number(v.r) : 0)); if (!x || !y) continue;
          for (const [p, other] of [[x, y], [y, x]]) if (mine.has(p) && !mine.has(other)) meant.set(p, (meant.get(p) || []).concat(other));
        }
        return own.map((r) => {
          const a = held.get(Number(r[0]));
          return { datasetId, id: Number(r[0]), guid: String(r[1] || ''), typ: String(r[2] || ''), namn: String(r[3] || ''), vaning: String(r[4] || ''), measures: measures.get(Number(r[0])) || {},
            answer: a ? { kind: kindOf(a.status), status: a.status, date: a.date, note: a.description, asker: a.asker || '', giver: a.giver || '', askerPerson: a.askerPerson || null, giverPerson: a.giverPerson || null } : null, meant: meant.get(Number(r[0])) || [] };
        });
      }

      /** A body carried into the first file's coordinates by its file's place (column-major, Y up), as the clash check does. */
      function placed(pos, m) {
        if (!m) return pos; const out = new Float64Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i]; const y = pos[i + 2]; const z = -pos[i + 1];
          out[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; out[i + 1] = -(m[2] * x + m[6] * y + m[10] * z + m[14]); out[i + 2] = m[1] * x + m[5] * y + m[9] * z + m[13];
        }
        return out;
      }
      const compute = (items, ask) => workerParts.compute('void-provisions', core.source, 'dataspatiumVoidProvisionCore', { items, ask: ask || null }, items.flatMap((x) => [x.pos.buffer, x.ix.buffer]));
      /** The classes a model has that may go through a wall. @param {string} datasetId */
      const typesOf = async (datasetId) => rowsOf(await (await datasets.ensureOpen(datasetId)).engine.exec("select distinct typ from data where kategori = 'byggdel'")).map((r) => String(r[0]));

      /**
       * The hole a clash needs, with what lies around the pipe: null where nothing goes through a wall or a slab.
       * @param {any} result analysis/clash's, made here @param {any} c one of its clashes @returns {Promise<{host: any, through: any, opening: any, already: string}|null>} the two sides, the place in the host's coordinates, and the provision that lies there already
       */
      async function measure(result, c) {
        const sides = sidesOf({ a: await clash.solidOf(c.a), b: await clash.solidOf(c.b) }); if (!sides) return null;
        const { host, through } = sides; const items = []; const held = [];
        // A wall made of parts is as thick as all of them (P-2637).
        const tree = await wholes.read(host.datasetId); const parts = new Set(wholes.partsOf(tree, Number(host.id))); const kinds = Array.from(parts, (x) => String(tree.cls.get(x))); const layers = [];
        try {
          for (const f of result.files) {
            const mine = f.datasetId === host.datasetId; const its = f.datasetId === through.datasetId; if (!mine && !its) continue;
            const asked = new Map((await read(f.datasetId)).map((p) => [p.id, p]));
            // What goes on from a pipe or a duct at its end counts with it, and what lies around them (G495).
            const beside = its ? (await typesOf(f.datasetId)).filter((x) => x === 'IfcCovering' || (LINE.test(through.typ) && LINE.test(x))) : [];
            const types = Array.from(new Set((mine ? [host.typ].concat(kinds) : []).concat(its ? [through.typ] : [], beside).concat(Array.from(asked.values(), (p) => p.typ)))).map((x) => x.toUpperCase());
            for (const b of await ifc.bodies(await bytesOf(f.datasetId), types)) {
              if (asked.has(b.id)) { held.push({ p: asked.get(b.id), pos: placed(b.pos, f.placed.matrix) }); continue; }
              if (mine && (b.id === host.id || parts.has(b.id))) { layers.push({ pos: placed(b.pos, f.placed.matrix), ix: b.ix }); continue; }
              const is = its && (b.id === through.id || b.type === 'IFCCOVERING') ? 'other' : its && LINE.test(through.typ) && LINE.test(b.type) ? 'line' : null;
              if (is) items.push({ key: f.datasetId + ':' + b.id, role: is, whole: b.type === 'IFCCOVERING', pos: placed(b.pos, f.placed.matrix), ix: b.ix });
            }
          }
        } finally { ifc.release(); }
        const key = (x) => x.datasetId + ':' + x.id; if (layers.length) items.push(Object.assign({ key: key(host), role: 'host', whole: false }, wholes.oneBody(layers))); const got = await compute(items, { host: key(host), through: key(through), gap: GAP });
        if (!got.opening) return null; const at = got.opening.centre;
        const there = held.find((x) => x.p.answer?.kind !== 'refused' && [0, 1, 2].every((k) => { let low = Infinity; let high = -Infinity; for (let i = k; i < x.pos.length; i += 3) { low = Math.min(low, x.pos[i]); high = Math.max(high, x.pos[i]); } return at[k] >= low && at[k] <= high; }));
        return { host, through, opening: got.opening, already: there ? there.p.namn || there.p.guid : '' };
      }
      /** The wall or the slab and what goes through it among a clash's two, or null. @param {any} c @returns {{host: any, through: any}|null} */
      function sidesOf(c) {
        // What lies around a pipe stands for the pipe (analysis/clash-coverings).
        const [a, b] = [c.a, c.b].map((x) => (x.covers ? Object.assign({}, x, { guid: '' }, x.covers) : x));
        // A stair or a ramp that was hit in one slab, its landing, has the hole in that (analysis/clash, solidOf).
        const solid = (/** @type {any} */ x) => SOLID.test(x.typ) || !!x.slab;
        return solid(a) && goes(b.typ) ? { host: a, through: b } : solid(b) && goes(a.typ) ? { host: b, through: a } : null;
      }
      const goes = (typ) => !NOT_THROUGH.test(typ) && typ !== 'IfcCovering';

      /** The name of the system an element belongs to, or ''. @param {string} datasetId @param {number} id */
      async function systemOf(datasetId, id) {
        const { engine } = await datasets.ensureOpen(datasetId); const groups = [];
        for (const [text] of rowsOf(await engine.exec(`select attribut from _entities where upper(typ) = 'IFCRELASSIGNSTOGROUP' and attribut like '%#${Number(id)}%'`))) { const a = schedule.argsOf(String(text || '')); if (Array.isArray(a[4]) && a[4].some((x) => x && Number(x.r) === Number(id)) && a[6] && a[6].r !== undefined) groups.push(Number(a[6].r)); }
        if (!groups.length) return '';
        const row = rowsOf(await engine.exec(`select attribut from _entities where id in (${groups.join(', ')}) and upper(typ) in ('IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCSYSTEM') limit 1`))[0];
        const name = row ? schedule.argsOf(String(row[0] || ''))[2] : ''; return typeof name === 'string' ? name : '';
      }

      /**
       * The steps that put a provision in a file. Pure but for reading the file's storeys.
       * @param {Uint8Array} bytes the file's @param {number[]|null} matrix its place @param {string} schema @param {any} opening measure's @param {{storey?: string, name: string, system?: string, round?: boolean}} o
       * @returns {Promise<Array<{tool: string, args: any}>>}
       */
      async function proposalIn(bytes, matrix, schema, opening, o) {
        const c = remedy.inFile(opening.centre, matrix); const plan = await ifcStep.plan(bytes);
        const low = c[2] - (opening.flat ? opening.depth : opening.height) / 2; const below = plan.storeys.filter((s) => s.frame && zOf(s) <= low + 0.3);
        const storey = plan.storeys.find((s) => s.frame && s.name === o.storey) || below[below.length - 1] || plan.storeys.find((s) => s.frame);
        if (!storey) throw new Error(D.t('voidprov.err.storey'));
        const { at, z, turn } = inPlan(c, storey); const size = o.round ? Object.assign({}, opening, { height: opening.diameter }) : opening;
        const way = remedy.inStorey(opening.flat ? opening.across : opening.normal, matrix, turn); const angle = Math.atan2(way.dy, way.dx); const back = opening.flat ? 0 : opening.depth / 2;
        const pure = /^IFC4X3/i.test(schema); const old = /^IFC2X/i.test(schema);
        return [
          { tool: 'create_element', args: { storey: storey.name, ifc_class: pure ? 'IfcVirtualElement' : 'IfcBuildingElementProxy', predefined_type: old ? null : 'PROVISIONFORVOID', object_type: old ? 'ProvisionForVoid' : null, type: null, name: o.name,
            at: [mm(at[0] - Math.cos(angle) * back), mm(at[1] - Math.sin(angle) * back)], z: mm(opening.flat ? z - opening.depth / 2 : z), rotation: Math.round(angle * 180 / Math.PI * 1e4) / 1e4 + 0,
            shape: Object.assign({ outline: null, wall: null, flange: null, fillet: null, section: null, depth: opening.depth, along: opening.flat ? 'z' : 'x' }, o.round ? { profile: 'circle', x: null, y: null, radius: size.diameter / 2 } : { profile: 'rectangle', x: size.width, y: size.height, radius: null }), stair: null, part_of: null, host: null } },
          { tool: 'set_properties', args: { ids: ['new-1'], pset: pure ? SETS[0] : SETS[1], properties: sizesOf(pure, o.round, opening).concat([{ name: 'Depth', value: opening.depth }], o.system ? [{ name: 'System', value: o.system }] : []) } },
        ].concat(o.through && !old ? [{ tool: 'relate_interference', args: { element: 'new-1', other: o.through, interference_type: 'ProvisionForVoid', implied_order: null } }] : []);
      }
      const zOf = (s) => (s.frame && s.frame.origin.length > 2 ? s.frame.origin[2] : s.elevation || 0);
      /** A point of the file in a storey's own plane, and its height above it. @param {number[]} c @param {any} storey of ifc-step's plan */
      function inPlan(c, storey) {
        const turn = storey.frame.angle; const x = c[0] - storey.frame.origin[0]; const y = c[1] - storey.frame.origin[1];
        return { at: [x * Math.cos(turn) + y * Math.sin(turn), -x * Math.sin(turn) + y * Math.cos(turn)], z: c[2] - zOf(storey), turn };
      }
      /** The form and its measures in the standard's own words. @param {boolean} pure @param {boolean} [round] @param {any} [o] */
      const sizesOf = (pure, round, o = {}) => [{ name: pure ? 'VoidShape' : 'Shape', value: round ? 'Round' : 'Rectangle' }].concat(round ? [{ name: 'Diameter', value: o.diameter }] : [{ name: 'Width', value: o.width }, { name: 'Height', value: o.height }]);
      /** proposalIn for a clash: in the file of what goes through. @param {any} result @param {{through: any, opening: any}} m measure's @param {boolean} [round] a round hole */
      async function propose(result, m, round = false) {
        const f = result.files.find((x) => x.datasetId === m.through.datasetId); const system = await systemOf(m.through.datasetId, m.through.id); const bytes = await bytesOf(m.through.datasetId);
        const what = system || m.through.namn || m.through.typ; const said = (v) => String(Math.round(v * 1000));
        const name = (round ? D.t('voidprov.name.round', { d: said(m.opening.diameter), what }) : D.t('voidprov.name', { w: said(m.opening.width), h: said(m.opening.height), what })).slice(0, 200);
        return proposalIn(bytes, f ? f.placed.matrix : null, (await approvals.read(m.through.datasetId)).schema || await schemaOf(bytes), m.opening, { storey: m.through.vaning, name, system, round, through: m.through.guid || m.through.id });
      }
      const schemaOf = async (bytes) => (/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 20000))) || ['', 'IFC4'])[1];

      const isPure = (p) => p.typ === 'IfcVirtualElement';
      const setOf = (p) => (isPure(p) ? SETS[0] : SETS[1]);
      const isRound = (p) => (p.found && p.found.host ? !!p.found.round : ((m) => /round|circ|rund/i.test(String(m.Shape || m.VoidShape || '')) || (!!m.Diameter && !m.Width))(p.measures || {}));
      /** The steps that give a provision another size or form, its middle where it is. @param {any} p @param {boolean} round @param {any} size {width, height} or {diameter} */
      function sized(p, round, size) {
        const name = renamed(p.namn, round, size); const id = p.guid || p.id; const gone = (round ? ['Width', 'Height'] : ['Diameter']).filter((n) => p.measures && p.measures[n] !== undefined);
        const form = round === isRound(p) ? {} : { profile: round ? 'circle' : 'rectangle' };
        return [{ tool: 'edit_element', args: Object.assign({ id, shape: Object.assign(form, round ? { radius: size.diameter / 2 } : { x: size.width, y: size.height }) }, name === p.namn ? {} : { name }) }]
          .concat(gone.length ? [{ tool: 'remove_properties', args: { ids: [id], pset: setOf(p), properties: gone, confirm: true } }] : [])
          .concat([{ tool: 'set_properties', args: { ids: [id], pset: setOf(p), properties: form.profile ? sizesOf(isPure(p), round, size) : sizesOf(isPure(p), round, size).slice(1) } }]);
      }
      /** An answer as an approval, with the organisation that gives it, or asks for it anew: one that gave the answer before is not left on the new one. */
      const approvalOf = (p, kind, o = {}) => {
        const asks = kind === 'asked'; const was = p.answer || {};
        const roles = Object.assign(approvals.roleArgs('requested_by', asks ? o.by || '' : '', asks ? o.person : null, { person: asks && o.by ? was.askerPerson : null }),
          approvals.roleArgs('given_by', asks ? '' : o.by || '', asks ? null : o.person, { firm: was.giver, person: was.giverPerson }));
        return { tool: 'set_approval', args: Object.assign(roles, { name: D.t('voidprov.approval', { name: p.namn || p.guid }).slice(0, 200), identifier: p.guid || null, status: D.t('voidprov.status.' + kind), level: null, description: (o.note || '').slice(0, 200) || null, date: o.date || today(), ids: [p.guid || p.id] }) };
      };
      /**
       * The steps of an answer. @param {any} p a provision @param {string} kind one of KINDS @param {{note?: string, date?: string, by?: string, person?: {given: string, family: string}|null, width?: number, height?: number, diameter?: number}} [o] the size it is changed to, in metres: width and height, or the diameter of a round one
       * @returns {Array<{tool: string, args: any}>}
       */
      function answer(p, kind, o = {}) {
        const d = Number(o.diameter) || 0; const w = Number(o.width) || 0; const h = Number(o.height) || 0; const steps = kind !== 'changed' ? [] : d > 0 ? sized(p, true, { diameter: d }) : w > 0 && h > 0 ? sized(p, false, { width: w, height: h }) : [];
        return steps.concat([approvalOf(steps.length ? Object.assign({}, p, { namn: renamed(p.namn, d > 0, { width: w, height: h, diameter: d }) }) : p, kind, o)]);
      }
      /** Whose the hole made at a provision is: 'own' the proposal's, in its own file; 'file' in another file; 'other' an opening somebody else made; '' none. @param {any} p of run's */
      const holeOf = (p) => (!p.hole ? '' : !(p.hole.namn === p.namn || isNamed(p.hole.namn)) ? 'other' : p.hole.datasetId === p.datasetId ? 'own' : 'file');
      /**
       * The steps that take the proposal's own hole along to another place or size: changed where it is, or taken away and made anew where its form or its place cannot be changed (G500).
       * @param {any} result run's @param {any} p @param {any} opening the place and size the proposal gets @param {boolean} round @returns {Promise<Array<{tool: string, args: any}>>}
       */
      async function holeSteps(result, p, opening, round) {
        if (holeOf(p) !== 'own') return []; const id = p.hole.guid || p.hole.id; const name = renamed(p.namn, round, opening);
        const next = Object.assign({}, p, { namn: name, found: Object.assign({}, p.found, { round, opening: round ? Object.assign({}, opening, { width: opening.diameter, height: opening.diameter }) : opening }) });
        const [made] = await cut(result, next); const gone = { tool: 'delete_elements', args: { ids: [id], confirm: true } };
        if (!made) return [gone];
        if (round !== isRound(p) || (round && made.tool === 'create_slab_opening')) return [gone, made];
        const a = made.args; const wall = made.tool === 'create_opening';
        return [{ tool: 'edit_element', args: Object.assign({ id }, name === p.hole.namn ? {} : { name }, !wall ? { outline: a.outline } : Object.assign({ offset: a.offset, sill: a.sill }, round ? { diameter: a.diameter } : { width: a.width, height: a.height })) }];
      }
      /** An answer with another size, and the proposal's own hole along with it. @param {any} result run's @param {any} p @param {any} o as answer's */
      async function resize(result, p, o) {
        const round = Number(o.diameter) > 0; const steps = answer(p, 'changed', o); if (!p.found || !p.found.host) return steps;
        return steps.concat(await holeSteps(result, p, Object.assign({}, p.found.opening, round ? { diameter: Number(o.diameter) } : { width: Number(o.width), height: Number(o.height) }), round));
      }
      /** The step that takes away a hole with nothing through it and no proposal. @param {any} hole of run's `holes` @returns {Array<{tool: string, args: any}>} */
      const unhole = (hole) => [{ tool: 'delete_elements', args: { ids: [hole.guid || hole.id], confirm: true } }];
      /** How far a provision lies from where what goes through it is now, in metres; null where that is not known. @param {any} p of run's */
      const apart = (p) => (p.found && p.found.fit ? Math.hypot(...p.found.fit.centre.map((v, i) => v - p.found.opening.centre[i])) : null);
      /** Whether following would change anything: another place, or a wall or a slab of another thickness. @param {any} p of run's */
      const mayFollow = (p) => { const far = apart(p); return far !== null && (far > 0.0015 || p.troubles.some((x) => x === 'small' || x === 'short')); };
      /**
       * The steps that lay a provision round what goes through it where that is now, through the whole of the wall or the slab as it is, no
       * smaller than it was; an answer already given falls, for it was of another hole. A hole of its own that is made goes along (G500). @param {any} result run's @param {any} p @param {string} [by] the organisation that asks @param {{given: string, family: string}|null} [person] the one who asks there @returns {Promise<Array<{tool: string, args: any}>>}
       */
      async function follow(result, p, by, person = null) {
        const { fit, opening: now } = p.found; const f = result.files.find((x) => x.datasetId === p.datasetId); const matrix = f ? f.placed.matrix : null; const round = isRound(p); const id = p.guid || p.id;
        const plan = await ifcStep.plan(await bytesOf(p.datasetId)); const storey = plan.storeys.find((s) => s.frame && s.name === p.vaning); if (!storey) throw new Error(D.t('voidprov.err.storey'));
        const size = { width: Math.max(now.width, fit.width), height: Math.max(now.height, fit.height), diameter: Math.max(now.diameter, fit.diameter) }; const grown = round ? size.diameter > now.diameter + 1e-4 : size.width > now.width + 1e-4 || size.height > now.height + 1e-4;
        const c = inPlan(remedy.inFile(fit.centre, matrix), storey); const steps = [];
        if (now.flat) {
          const was = inPlan(remedy.inFile(now.centre, matrix), storey); const [dx, dy] = [0, 1].map((k) => mm(c.at[k] - was.at[k]));
          if (dx || dy) steps.push({ tool: 'transform_elements', args: { ids: [id], dx, dy, dz: 0 } });
          steps.push({ tool: 'edit_element', args: { id, base: mm(c.z - fit.depth / 2), shape: { depth: fit.depth } } });
        } else {
          const way = remedy.inStorey(fit.normal, matrix, c.turn); const l = Math.hypot(way.dx, way.dy); const end = (k) => [mm(c.at[0] + way.dx / l * k * fit.depth / 2), mm(c.at[1] + way.dy / l * k * fit.depth / 2)];
          steps.push({ tool: 'edit_element', args: { id, start: end(-1), end: end(1), base: mm(c.z) } });
        }
        if (grown) steps.push(...sized(p, round, size));
        steps.push({ tool: 'set_properties', args: { ids: [id], pset: setOf(p), properties: [{ name: 'Depth', value: fit.depth }] } });
        if (p.answer) steps.push(approvalOf(grown ? Object.assign({}, p, { namn: renamed(p.namn, round, size) }) : p, 'asked', { note: D.t('voidprov.moved'), by, person }));
        return steps.concat(await holeSteps(result, p, Object.assign({}, fit, size), round));
      }

      /**
       * What stands against a provision. @param {any} p with its `found` (the core's) @returns {string[]} 'gone' no wall or slab there, 'empty' nothing goes through it, 'small' what goes through has not room,
       *   'short' it no longer goes through the whole thickness, 'uncut' approved and not cut, 'early' cut without an approval
       */
      function troubles(p) {
        const f = p.found; const out = []; if (!f) return ['unread']; const kind = p.answer ? p.answer.kind : ''; if (kind === 'refused') return f.host && f.open === 'open' ? ['early'] : [];
        if (!f.host) return ['gone']; if (f.margin === null) out.push('empty'); else if (f.margin < -0.0005) out.push('small'); if (f.short) out.push('short');
        if (kind === 'approved' && f.open !== 'open') out.push('uncut'); if (kind !== 'approved' && f.open === 'open') out.push('early'); return out;
      }
      /** Whether an approved provision no longer fits: the pipe or the wall was changed after the approval. */
      const outdated = (p) => !!p.answer && p.answer.kind === 'approved' && p.troubles.some((x) => ['gone', 'empty', 'small', 'short'].includes(x));

      /** The openings of a model that nothing fills, in what a hole is made in. @param {string} datasetId @returns {Promise<any[]>} */
      async function holesIn(datasetId) {
        const { engine } = await datasets.ensureOpen(datasetId); const of = new Map(); const filled = new Set();
        for (const [typ, text] of rowsOf(await engine.exec("select upper(typ), attribut from _entities where upper(typ) in ('IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT')"))) {
          const a = schedule.argsOf(String(text || '')); const [x, y] = [a[4], a[5]].map((v) => (v && v.r !== undefined ? Number(v.r) : 0)); if (typ === 'IFCRELFILLSELEMENT') filled.add(x); else if (x && y) of.set(y, x);
        }
        const ids = Array.from(of.keys()).filter((id) => !filled.has(id)); if (!ids.length) return [];
        const hosts = await clash.infoOf(datasetId, Array.from(new Set(ids.map((id) => of.get(id))))); const out = [];
        // An opening is no row of the model's table: its name and GlobalId are read from the file's own line.
        for (const [no, typ, text] of rowsOf(await engine.exec(`select id, typ, attribut from _entities where upper(typ) in (${OPENINGS.map(q).join(', ')})`))) {
          const id = Number(no); if (!of.has(id) || filled.has(id) || !SOLID.test((hosts.get(of.get(id)) || { typ: '' }).typ)) continue;
          const a = schedule.argsOf(String(text || '')); out.push({ id, guid: String(a[0] || ''), typ: String(typ), namn: String(a[2] || ''), vaning: hosts.get(of.get(id)).vaning, datasetId });
        }
        return out;
      }
      /** Whether an opening is the hole of a provision: the same middle and size in the same wall or slab. @param {any} hole the core's @param {any} found the provision's */
      function sameHole(hole, found) {
        const [a, b] = [hole.opening, found.opening]; const like = (x, y) => Math.abs(x - y) <= 0.005 + 0.02 * y;
        return hole.host === found.host && Math.hypot(...a.centre.map((v, i) => v - b.centre[i])) <= 0.005 && ((like(a.width, b.width) && like(a.height, b.height)) || (b.flat && like(a.width, b.height) && like(a.height, b.width)));
      }

      /**
       * The provisions of a model and its linked models, tried against the bodies as they are. @param {string} datasetId
       * @returns {Promise<{provisions: any[], files: any[], holes: any[], unheld: number, seconds: number}>} each provision with `found`, `troubles`, `outdated`, and `host`, `through` and the `hole` made for it as elements;
       *   `holes`: those made for a proposal that no proposal has and nothing goes through; `unheld`: how many such could not be tried, since no pipe, duct or cable is in the models
       */
      async function run(datasetId) {
        const t0 = performance.now(); const files = await clash.filesOf(datasetId, [datasetId].concat(await links.read(datasetId))); const provisions = [];
        for (const f of files) provisions.push(...await read(f.id));
        const out = { provisions, files: files.map((f) => ({ datasetId: f.id, name: f.name, placed: f.placed })), holes: /** @type {any[]} */ ([]), unheld: 0, seconds: 0 };
        const holes = new Map(); for (const f of files) for (const x of await holesIn(f.id)) holes.set(f.id + ':' + x.id, x);
        const names = new Set(provisions.map((p) => p.namn).filter(Boolean)); const made = (x) => isNamed(x.namn) || names.has(x.namn); let lines = 0;
        if (provisions.length || Array.from(holes.values()).some(made)) {
          const own = new Map(provisions.map((p) => [p.datasetId + ':' + p.id, p])); const items = [];
          try {
            for (const f of files) {
              const bytes = await bytesOf(f.id); const places = provisions.some((p) => p.datasetId === f.id) ? await ifcStep.placements(bytes) : {}; const types = (await typesOf(f.id)).filter((x) => HOST.test(x) || goes(x)).concat(CLASSES); const wanted = Array.from(new Set(types)).map((x) => x.toUpperCase());
              const tree = await wholes.read(f.id); const layers = new Map();
              // What the walls without a body of their own are made of.
              const inWalls = Array.from(new Set(Array.from(tree.up.keys()).filter((x) => { const w = wholes.hostOf(tree, x); return w !== null && !tree.body.has(w); }).map((x) => String(tree.cls.get(x)))));
              for (const b of await ifc.bodies(bytes, Array.from(new Set(wanted.concat(inWalls))).concat(Array.from(holes.values()).some((x) => x.datasetId === f.id) ? OPENINGS : []))) {
                const key = f.id + ':' + b.id; const name = types.find((x) => x.toUpperCase() === b.type) || '';
                // The boards and the insulation of a wall are the wall, and nothing that goes through one (P-2637).
                const wall = own.has(key) || holes.has(key) ? null : wholes.hostOf(tree, b.id);
                if (wall !== null) { if (!tree.body.has(wall)) { const l = layers.get(wall) || []; l.push({ pos: placed(b.pos, f.placed.matrix), ix: b.ix }); layers.set(wall, l); } continue; }
                if (!own.has(key) && !holes.has(key) && !name && !OPENINGS.includes(b.type)) continue;
                if (LINE.test(name)) lines++;
                const role = own.has(key) ? 'provision' : OPENINGS.includes(b.type) ? (holes.has(key) ? 'hole' : null) : SOLID.test(name) ? 'host' : name === 'IfcVirtualElement' ? null : 'other';
                // The way of a provision's own width, which a hole in a slab does not show by itself.
                const m = role === 'provision' ? places[own.get(key).guid] : null; const [o, x] = m ? [[0, 0, 0], [m[3], m[4], m[5]]].map((v) => placed(v, f.placed.matrix)) : [];
                if (role) items.push({ key, role, across: o ? [0, 1, 2].map((k) => x[k] - o[k]) : undefined, whole: name === 'IfcCovering', wants: role === 'provision' ? own.get(key).meant.map((x2) => f.id + ':' + x2) : undefined, pos: placed(b.pos, f.placed.matrix), ix: b.ix });
              }
              for (const [id, l] of layers) items.push(Object.assign({ key: f.id + ':' + id, role: 'host', whole: false }, wholes.oneBody(l)));
            }
          } finally { ifc.release(); }
          const got = await compute(items); const by = new Map(got.found.map((x) => [x.key, x])); const infos = new Map();
          for (const f of files) { const ids = got.found.flatMap((x) => [x.host, x.near].concat(x.through)).filter((k) => k && k.startsWith(f.id + ':')).map((k) => Number(k.slice(f.id.length + 1))); infos.set(f.id, await clash.infoOf(f.id, Array.from(new Set(ids)))); }
          const elementOf = (key) => { const i = key.lastIndexOf(':'); const id = Number(key.slice(i + 1)); const from = key.slice(0, i); return Object.assign({ id, guid: '', typ: '', namn: '', vaning: '' }, (infos.get(from) || new Map()).get(id) || {}, { datasetId: from }); };
          const tried = Array.from(holes.values()).map((x) => ({ x, found: by.get(x.datasetId + ':' + x.id) })).filter((y) => y.found && y.found.host);
          for (const p of provisions) { const found = by.get(p.datasetId + ':' + p.id) || null; Object.assign(p, { found, host: found && found.host ? elementOf(found.host) : null, through: found ? found.through.map(elementOf) : [], near: found && found.near ? elementOf(found.near) : null });
            const at = found && found.host ? tried.find((y) => sameHole(y.found, found)) : null; if (at) { /** @type {any} */ (p).hole = at.x; at.x.held = true; } }
          // A hole made for a proposal, which none has any more and nothing goes through (G500). Without a pipe or a duct in the models nothing can be said of it.
          const left = tried.filter((y) => made(y.x) && !y.x.held && y.found.open === 'open');
          if (!lines) out.unheld = left.length; else out.holes = left.filter((y) => !y.found.through.length).map((y) => Object.assign({}, y.x, { found: y.found, host: elementOf(y.found.host) }));
        }
        for (const p of /** @type {any[]} */ (provisions)) { p.troubles = troubles(p); p.outdated = outdated(p); }
        out.seconds = Math.round((performance.now() - t0) / 100) / 10; return out;
      }
      /** The steps that cut an approved provision's hole, in the file of the wall or the slab; none where the core cannot. @param {any} result run's @param {any} p */
      async function cut(result, p) {
        const f = result.files.find((x) => x.datasetId === p.host.datasetId); const o = p.found.opening; const steps = await remedy.holeIn(await bytesOf(p.host.datasetId), f ? f.placed.matrix : null, p.host, o);
        for (const s of steps) {
          s.args.name = p.namn || null; if (!isRound(p)) continue;
          if (s.tool === 'create_opening') { s.args.diameter = o.diameter; s.args.width = null; s.args.height = null; continue; }
          s.args.at = [0, 1].map((k) => mm(s.args.outline.reduce((sum, q) => sum + q[k], 0) / s.args.outline.length)); s.args.outline = null; s.args.diameter = o.diameter;
        }
        return steps;
      }

      // ---- BCF ---------------------------------------------------------------------------------------------------------
      /** A provision's size: its body's, or what its set says. @param {any} p */
      const nowOf = (p) => (p.found && p.found.opening.width ? p.found.opening : { width: p.measures.Width || p.measures.Diameter || 0, height: p.measures.Height || p.measures.Diameter || 0, diameter: p.measures.Diameter || 0 });
      /** @param {any} p @param {any} size @param {Function} t @param {boolean} [round] */
      const sizeText = (p, size, t, round = isRound(p)) => { const s = (v) => String(Math.round(v * 1000)); return round ? t('voidprov.size.round', { d: s(size.diameter) }) : t('voidprov.size', { w: s(size.width), h: s(size.height) }); };
      /** Where its middle lies, in the model's coordinates: a provision moved is told of anew, though its size is the same. */
      const placeOf = (p) => (p.found ? p.found.opening.centre.map((v) => v.toFixed(3)).join('; ') : '');
      const topicOf = (p) => bcfXml.guidOf('dataspatium', 'provision-for-void', p.guid);
      /** What a provision is called with the size it has now: a name of the app's own that says another size is not repeated (G501). @param {any} p */
      const nameOf = (p) => { const size = nowOf(p); return (isRound(p) ? size.diameter : size.width && size.height) ? renamed(p.namn, isRound(p), size) : p.namn; };
      const oneLine = (v) => String(v || '').replace(/\s+/g, ' ').trim();
      /** The organisation an issue says gave its answer, in a line the app writes (G502); '' when the line is about another answer. @param {string[]} texts the latest first @param {string} kind */
      const firmIn = (texts, kind) => { for (const text of texts) { const m = /^(?:Svar|Answer): ([^,\n]+), (.+)$/m.exec(String(text || '')); if (m) return kindOf(m[1]) === kind ? m[2].trim().slice(0, 200) : ''; } return ''; };
      /** A provision as an issue of analysis/clash's form. @param {any} p of run's @param {{t: Function, colors?: any}} o */
      async function issueOf(p, o) {
        const { t } = o; const kind = (p.answer && p.answer.kind) || ''; const topic = await topicOf(p); const size = nowOf(p); const who = (x) => [x.typ, x.namn, x.guid].filter(Boolean).join(' ');
        const viewpoint = p.found ? clash.viewpointOf({ a: p, b: p.host || { guid: '' }, point: p.found.opening.centre, extent: Math.max(size.width, size.height, size.diameter) }, o.colors) : null;
        if (viewpoint) viewpoint.components.selection.push(...p.through.filter((x) => x.guid).map((x) => ({ ifc_guid: x.guid, originating_system: 'Dataspatium' })));
        return { kind, title: t('voidprov.bcf.title', { name: nameOf(p) || p.guid }).slice(0, 255), status: p.answer && p.answer.kind ? t('voidprov.status.' + p.answer.kind) : t('voidprov.status.asked'),
          description: [sizeText(p, size, t), p.found ? t('voidprov.at', { at: placeOf(p) }) : '', p.host ? t('voidprov.in', { name: who(p.host) }) : '', p.through.length ? t('voidprov.for', { names: p.through.map(who).join(', ') }) : '', p.guid]
            .concat(p.troubles.filter((x) => x !== 'uncut').map((x) => t('voidprov.trouble.' + x)), p.answer && p.answer.note ? [`${t('voidprov.note')}: ${p.answer.note}`] : [], p.answer && p.answer.kind && p.answer.giver ? [t('voidprov.bcf.answer', { status: t('voidprov.status.' + p.answer.kind), firm: oneLine(p.answer.giver) })] : []).filter(Boolean).join('\n'),
          guids: { topic, viewpoint: await bcfXml.guidOf(topic, 'viewpoint') }, viewpoint, sides: [p].concat(p.host || [], p.through) };
      }
      /** @param {any[]} issues @param {any} o as clash.issuesFile's @returns {Promise<Blob>} */
      const bcfFile = (issues, o) => clash.issuesFile(issues, Object.assign({ type: o.t('voidprov.bcf.type'), label: o.t('voidprov.bcf.type') }, o));
      /**
       * The answers in a BCF file to these provisions: a topic with a provision's identity, or with only that provision among what it shows.
       * @param {Uint8Array} bytes @param {any[]} provisions @returns {Promise<Array<{p: any, kind: string, note: string, date: string, who: string, firm: string}>>} only those that say something else than the model does; firm: the organisation the issue names; who: the one
       *   who answered, by the name the server or the file has, for the list and never for the model
       */
      async function answersIn(bytes, provisions) {
        return answersOf(await bcfXml.read(bytes), provisions);
      }
      /** The same of what was read, from a file or a server. @param {{topics: any[], comments: any[], components: any[]}} got @param {any[]} provisions */
      async function answersOf(got, provisions) {
        const by = new Map(); const of = new Map(provisions.filter((p) => p.guid).map((p) => [p.guid, p])); const out = new Map();
        for (const p of of.values()) by.set(String(await topicOf(p)).toLowerCase(), p);
        for (const topic of got.topics) {
          const shown = Array.from(new Set(got.components.filter((c) => c.topic_guid === topic.guid && of.has(c.ifc_guid)).map((c) => c.ifc_guid))); const p = by.get(topic.guid) || (shown.length === 1 ? of.get(shown[0]) : null); const kind = kindOf(topic.topic_status);
          if (!p || !kind || (p.answer && p.answer.kind === kind)) continue;
          // What the app itself wrote there names the provision's GlobalId and is no reason of the one who answers.
          const last = got.comments.filter((c) => c.topic_guid === topic.guid && !String(c.comment || '').includes(p.guid)).sort((a, b) => (String(a.date) < String(b.date) ? 1 : -1))[0]; const day = String((last && last.date) || topic.modified_date || topic.creation_date || '').slice(0, 10);
          if (p.answer && !p.answer.kind && day && day < p.answer.date) continue; // an answer from before the provision was moved
          const told = got.comments.filter((c) => c.topic_guid === topic.guid).sort((a, b) => (String(a.date) < String(b.date) ? 1 : -1)).map((c) => c.comment).concat(topic.description);
          out.set(p, { p, kind, firm: firmIn(told, kind), note: (last ? String(last.comment || '') : (/^(?:Motivering|Reason): (.+)$/m.exec(String(topic.description || '')) || ['', ''])[1]).trim().slice(0, 200), date: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today(),
            who: String(topic.modified_author || (last && (last.modified_author || last.author)) || '').trim().slice(0, 200) });
        }
        return Array.from(out.values());
      }
      /** Whether a topic says a text already, in its description or a comment. @param {any} topic @param {any[]} comments @param {string} text */
      const toldOf = (topic, comments, text) => { const flat = (v) => String(v || '').replace(/\s+/g, ' ').trim(); return [topic.description].concat(comments.map((c) => c.comment)).some((v) => flat(v) === flat(text)); };
      /**
       * The provisions as issues of a project on a CDE server. One sent before has the same identity: what is new is said in a comment, and a status is given
       * only to one the project has not answered. @param {any} opencde api/families/opencde @param {any} connector @param {string} projectId @param {any[]} issues issueOf's, reviewed, each with its provision's `kind`
       * @param {any} options analysis/clash sendIssues' @returns {Promise<{sent: number, updated: number, same: number}>}
       */
      async function send(opencde, connector, projectId, issues, options) {
        const n = { sent: 0, updated: 0, same: 0 }; const statuses = options.ext && Array.isArray(options.ext.topic_status) ? options.ext.topic_status.map(String) : [];
        for (const x of issues) {
          const topic = await opencde.oneTopic(connector, projectId, x.guids.topic);
          const other = statuses.find((v) => kindOf(v) === x.kind); const status = x.kind ? other : null;
          if (!topic) { await clash.sendIssues(opencde, connector, projectId, [x], async (y) => y, Object.assign({}, options, status ? { status } : {})); n.sent++; continue; }
          const told = toldOf(topic, await opencde.comments(connector, projectId, x.guids.topic), x.description); let changed = false;
          if (!told) {
            const seen = x.viewpoint ? await opencde.createViewpoint(connector, projectId, x.guids.topic, Object.assign({ guid: bcfXml.newGuid() }, x.viewpoint)) : null;
            await opencde.createComment(connector, projectId, x.guids.topic, Object.assign({ comment: x.description }, seen && seen.guid ? { viewpoint_guid: seen.guid } : {})); changed = true;
          }
          // An answer of the project's own stands, but one of the hole before it was moved is asked for anew.
          const next = !kindOf(topic.topic_status) ? status : !x.kind && !told ? statuses.find((v) => /open|öppen|begär|request|granskning|review/i.test(v)) || other : null;
          // The title of an issue the app made follows the size; one that somebody has worded stands (G501).
          const title = String(topic.title || '') !== x.title && NAMED.some((r) => new RegExp(r.source.slice(1)).test(String(topic.title || ''))) ? x.title : null;
          if (next || title) {
            const { guid, server_assigned_id, creation_author, creation_date, modified_author, modified_date, authorization, ...body } = topic;
            try { await opencde.updateTopic(connector, projectId, x.guids.topic, Object.assign(body, next ? { topic_status: next } : {}, title ? { title } : {})); changed = true; } catch (err) { if (!err || err.status !== 403) throw err; }
          }
          if (changed) n.updated++; else n.same++;
        }
        return n;
      }
      /** The answers given in the project to the provisions sent there, as answersIn's. @param {any} opencde @param {any} connector @param {string} projectId @param {any[]} provisions */
      async function answersAt(opencde, connector, projectId, provisions) {
        const got = { topics: /** @type {any[]} */ ([]), comments: /** @type {any[]} */ ([]), components: [] };
        for (const p of provisions) {
          if (!p.guid) continue; const guid = await topicOf(p); const topic = await opencde.oneTopic(connector, projectId, guid); if (!topic || !kindOf(topic.topic_status)) continue;
          const comments = await opencde.comments(connector, projectId, guid);
          // Moved here and not sent anew: the answer there is of the hole before.
          if (p.answer && !p.answer.kind && ![topic.description].concat(comments.map((c) => c.comment)).some((v) => String(v || '').includes(p.guid) && String(v).includes(placeOf(p)))) continue;
          got.topics.push(Object.assign({}, topic, { guid: String(topic.guid || guid).toLowerCase() })); for (const c of comments) got.comments.push(Object.assign({}, c, { topic_guid: String(topic.guid || guid).toLowerCase() }));
        }
        return answersOf(got, provisions);
      }
      return { KINDS, SETS, renamed, holeOf, resize, unhole, follow, mayFollow, apart, isRound, nowOf, sizeText, send, answersAt, kindOf, read, measure, propose, proposalIn, answer, troubles, outdated, run, cut, issueOf, bcfFile, answersIn, goes, sidesOf, SOLID, OPENINGS, placed, bytesOf, typesOf };
    });
})();
