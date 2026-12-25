// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra … in Struktur (P-672): what can be changed of a row that is there already, beside Ny … (ui/bearbeta/structure-new), in the
 * row's snabbmeny and with a form of the same kind: a storey's name and height (edit_storey) and storeys merged (merge_storeys), a
 * spatial element under another parent (move_spatial), the marked elements into a spatial element that is no storey (assign's
 * container), a system's designation and plain words and a class on a system or a type (P-1607), a type's building product declaration (P-1638), or into one beside their own storey (reference_elements, P-971), a group's members by the group itself and its place in another group (set_group, set_group_parent), an asset's facts
 * (set_asset), elements nested in another or taken out (nest_elements) and how a material looks in 3D (set_material_style's surface).
 * Each choice shows only where the core has the operation and the row is one it takes; what needs the model is refused by the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/structure-change', ['ui/base', 'ui/basic', 'data/ifc-structure-rules', 'ai/write-tools', 'ai/model-ops', 'ui/color-chart'], (base, basic, rules, writeTools, catalogue, colorChart) => {
    const { h, t, i18n, replace } = base;
    const PREFIX = 'change-';
    const SPATIAL = /^Ifc(Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatialElement|Facility\w*|Bridge(Part)?|Road(Part)?|Railway(Part)?|Marine(Facility|Part))$/;
    const GROUP = /^Ifc(Group|Zone|System|DistributionSystem|DistributionCircuit|BuildingSystem|BuiltSystem|Asset|Inventory)$/;
    /** The groups that IFC puts in another of their own kind, and the kinds. */
    const KIND = { IfcZone: 'zone', IfcDistributionSystem: 'distribution', IfcDistributionCircuit: 'distribution', IfcBuildingSystem: 'built', IfcBuiltSystem: 'built' };
    /** An asset's facts and amounts, and those of them an inventory has. */
    const FACTS = ['identification', 'owner', 'user', 'date']; const VALUES = ['original_value', 'current_value', 'replacement_value', 'depreciated_value'];
    const INVENTORY = ['owner', 'date', 'original_value', 'current_value'];
    const SYSTEM = /^Ifc(System|DistributionSystem|DistributionCircuit|BuildingSystem|BuiltSystem)$/;
    /** The Name of the reference to a declaration, whatever the app's language: the Swedish word is what it is looked for by. */
    const DECLARATION = 'Byggvarudeklaration';
    /** The name a reference to a declaration has, as data/bip-places looks for it. */
    const DECLARES = /byggvarudeklaration|(^|[^\p{L}])e?bvd([^\p{L}]|$)|building product declaration/iu;

    /**
     * The model's references to documents by their id, as the core finds them (set_document takes the first of the id and writes all its fields), with the change set's steps after.
     * @param {Array<{typ: string, id: number, args: any[]}>} rows IfcDocumentReference and IfcDocumentInformation @param {any[]} [ops] the change set's steps
     * @returns {Map<string, {name: string, link: string, description: string, title: string, info: boolean}>} title: the document's own name; info: it has an IfcDocumentInformation, and then no Name
     */
    function documentsIn(rows, ops = []) {
      const plain = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'string' ? x.trim() : ''; }; const to = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
      const infos = rows.filter((x) => x.typ === 'IFCDOCUMENTINFORMATION'); const out = new Map();
      for (const x of rows.filter((r) => r.typ === 'IFCDOCUMENTREFERENCE').sort((a, b) => a.id - b.id)) {
        // In IFC2X3 the document lists its references instead (DocumentReferences).
        const [link, number, name, description, of] = x.args; const info = infos.find((i) => i.id === to(of) || (Array.isArray(i.args[3]) && i.args[3].some((r) => to(r) === x.id))); const key = plain(number);
        if (key && !out.has(key)) out.set(key, { name: plain(name), link: plain(link), description: plain(description), title: info ? plain(info.args[1]) : '', info: !!info });
      }
      for (const op of ops) if (op.tool === 'set_document' && op.identification && !op.remove) out.set(op.identification, Object.assign({ title: '', info: false }, out.get(op.identification), { name: op.name || '', link: op.location || '', description: op.description || '' }));
      return out;
    }
    /** @param {string} id a model's @returns {Promise<any[]>} the rows documentsIn takes */
    async function documentRows(id) {
      await D.ensure(['model']); const { engine } = await D.require('data/datasets').ensureOpen(id); const got = await engine.exec("select id, upper(typ), attribut from _entities where upper(typ) in ('IFCDOCUMENTREFERENCE', 'IFCDOCUMENTINFORMATION') order by id");
      return (got[0] ? got[0].values : []).map((r) => ({ id: Number(r[0]), typ: String(r[1]), args: D.require('analysis/schedule').argsOf(String(r[2] || '')) }));
    }

    /** The choices: the operation, its icon and the rows that have it. */
    const CHOICES = [
      { id: 'storey', tool: 'edit_storey', icon: 'pencil', of: (c) => c === 'IfcBuildingStorey' },
      { id: 'merge', tool: 'merge_storeys', icon: 'layers', of: (c) => c === 'IfcBuildingStorey' },
      { id: 'move', tool: 'move_spatial', icon: 'arrow-right-left', of: (c) => SPATIAL.test(c) },
      { id: 'hold', tool: 'assign', icon: 'box', of: (c) => SPATIAL.test(c) && !/^Ifc(BuildingStorey|SpatialZone)$/.test(c) },
      { id: 'also', tool: 'reference_elements', icon: 'layers', of: (c) => SPATIAL.test(c) },
      { id: 'named', tool: 'set_entity_attributes', icon: 'pencil', of: (c) => SYSTEM.test(c) },
      { id: 'classify', tool: 'set_classification', icon: 'tags', of: (c, _ifc4, n) => !!n.g && (SYSTEM.test(c) || /^Ifc\w+(Type|Style)$/.test(c)) },
      // Where data/bip-places reads BPD: a reference named Byggvarudeklaration. An id in an assessment's database is an IfcLibraryReference, which the core has no operation for.
      { id: 'declare', tool: 'set_document', icon: 'file-text', of: (c, _ifc4, n) => !!n.g && /^Ifc\w+(Type|Style)$/.test(c) },
      { id: 'members', tool: 'set_group', icon: 'list-checks', of: (c) => GROUP.test(c) },
      { id: 'parent', tool: 'set_group_parent', icon: 'arrow-right-left', of: (c) => GROUP.test(c) },
      { id: 'asset', tool: 'set_asset', icon: 'pencil', of: (c, ifc4) => ifc4 && /^Ifc(Asset|Inventory)$/.test(c) },
      // A part into another whole (P-944): offered by ui/bearbeta/whole-mode, whose form this is.
      { id: 'into', tool: 'add_to_assembly', icon: 'arrow-right-left', of: () => false },
      { id: 'nest', tool: 'nest_elements', icon: 'link', of: (c, ifc4, n) => ifc4 && !!n.x && !/Port$/.test(c) },
      { id: 'surface', tool: 'set_material_style', icon: 'pencil', of: (c, _ifc4, n) => c === 'IfcMaterial' && !!n.n },
    ];
    const is = (choice) => String(choice).startsWith(PREFIX);
    const refOf = (row) => (row.g ? String(row.g) : Number(row.id));
    const nameOf = (n) => (n && (n.n || n.c)) || '';
    /** The marked that a group can hold, as Ny … counts them. @param {any} row @param {any[]} list @param {string|null} schema */
    const fitting = (row, list, schema) => D.require('ui/bearbeta/structure-new').membersFor(row.c, list, schema);
    /** The texts of a choice: an IfcSystem has a designation (Name) but no LongName, so its form promises none. */
    const wordsFor = (id, row) => (id === 'named' && row.c === 'IfcSystem' ? 'named.system' : id);

    /** What a row's Ändra … offers. @param {any} row a node of Struktur @param {{schema?: string|null}} [o] @returns {Array<{id: string, icon: string, label: string, tip: string}>} */
    function choicesFor(row, o = {}) {
      if (!row || !row.c || row.file !== undefined) return [];
      const ifc4 = rules.schemaOf(o.schema || null) !== 'IFC2X3';
      return CHOICES.filter((x) => writeTools.has(x.tool) && x.of(row.c, ifc4, row))
        .map((x) => ({ id: PREFIX + x.id, icon: x.icon, label: t('model.structure.change.' + wordsFor(x.id, row)), tip: t(`model.structure.change.${wordsFor(x.id, row)}.tip`) }));
    }

    /** The rows a choice can put its row in, or merge it into, from Struktur's reading. @param {string} id @param {any} row @param {any} read @returns {any[]} nodes with their id */
    function targetsOf(id, row, read) {
      const nodes = (read && read.nodes) || {}; const own = Number(row.id);
      const all = Object.keys(nodes).map((k) => Object.assign({}, nodes[k], { id: Number(k) })).filter((n) => n.id !== own && n.g && Number.isFinite(n.id));
      if (id === 'parent') return all.filter((n) => n.c === 'IfcGroup' || (KIND[row.c] && KIND[n.c] === KIND[row.c]));
      if (id === 'into') {
        const pairs = ((read && read.structures) || {}).assemblies || []; const mine = new Set([own]);
        for (let n = 0; n !== mine.size;) { n = mine.size; for (const [p, c] of pairs) if (mine.has(p)) mine.add(c); }
        const holds = new Set(pairs.map(([p]) => p)); const over = (pairs.find(([, c]) => c === own) || [])[0];
        return all.filter((n) => (n.c === 'IfcElementAssembly' || holds.has(n.id)) && !mine.has(n.id) && n.id !== over).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      }
      if (id !== 'merge' && id !== 'move') return [];
      const up = new Map(); const down = new Map();
      for (const [p, c, note] of ((read && read.structures) || {}).spatial || []) {
        if (note === 'referenced') continue;
        if (!up.has(c)) up.set(c, p);
        down.set(p, (down.get(p) || []).concat([c]));
      }
      if (id === 'merge') return all.filter((n) => n.c === 'IfcBuildingStorey' && up.get(n.id) === up.get(own)).sort((a, b) => Number(a.z) - Number(b.z));
      const inside = new Set(); const stack = [own];
      while (stack.length) for (const c of down.get(stack.pop()) || []) if (!inside.has(c)) { inside.add(c); stack.push(c); }
      const schema = rules.schemaOf((read && read.schema) || null) || 'IFC4';
      return all.filter((n) => !inside.has(n.id) && n.id !== up.get(own) && rules.allows(schema, n.c, row.c, 'aggregates'));
    }

    /** The first of the marked that is a part of a whole, with the whole: it stands where that does, so only the whole can be put elsewhere (G359). @param {any[]} marked @param {any} read @returns {{part: any, whole: any}|null} */
    function partIn(marked, read) {
      const nodes = (read && read.nodes) || {}; const pairs = ((read && read.structures) || {}).assemblies || [];
      for (const m of marked) { const p = pairs.find(([, c]) => Number(c) === Number(m.id)); if (p && nodes[p[0]]) return { part: m, whole: nodes[p[0]] }; }
      return null;
    }
    const partText = (got) => t('model.structure.change.hold.part', { name: nameOf(got.part), whole: nameOf(got.whole) });
    const number = (v) => { const s = String(v === undefined || v === null ? '' : v).trim().replace(/\s/g, '').replace(',', '.'); return s === '' ? null : Number(s); };
    /** A place's long name, also where it is the same as the name. @param {any} row */
    const longOf = (row) => row.l || (row.same ? row.n : '') || '';
    /**
     * The step of a choice, or an error to show. @param {string} id without the prefix @param {any} row @param {any} v the form's values
     * @param {any[]} marked the objects marked @param {Map<string, any>} [documents] documentsIn's, for a declaration @param {any} [read] Struktur's reading @returns {{tool: string, args: any}|{error: string}}
     */
    function stepFor(id, row, v, marked, documents = new Map(), read = null) {
      const text = (key) => String(v[key] || '').trim();
      const ids = marked.filter((m) => String(m.id) !== String(row.id)).map(refOf);
      if (id === 'storey') {
        const elevation = number(v.elevation);
        if (elevation !== null && !Number.isFinite(elevation)) return { error: t('model.edit.exact.err.number') };
        // What the storey has stands in the fields: only what differs is sent, and a field emptied takes the text away.
        const changed = (k, was) => (v[k] === undefined || text(k) === was ? null : text(k));
        const args = { storey: refOf(row), name: text('name') && text('name') !== (row.n || '') ? text('name') : null, description: v.no_description ? '' : changed('description', row.d || ''), long_name: v.no_long_name ? '' : changed('long_name', longOf(row)),
          elevation, contents: elevation === null ? null : v.contents };
        return args.name || args.description !== null || args.long_name !== null || elevation !== null ? { tool: 'edit_storey', args } : { error: t('model.structure.change.nothing') };
      }
      if (id === 'named') {
        const attributes = /** @type {any} */ ({});
        if (text('name') !== (row.n || '')) attributes.Name = text('name') || null;
        if (row.c !== 'IfcSystem' && text('plain') !== (row.l || '')) attributes.LongName = text('plain') || null;
        return Object.keys(attributes).length ? { tool: 'set_entity_attributes', args: { id: refOf(row), attributes } } : { error: t('model.structure.change.nothing') };
      }
      if (id === 'classify') {
        if (!text('class_system') || !text('class_code')) return { error: t('model.structure.change.classify.needs') };
        return { tool: 'set_classification', args: { ids: [refOf(row)], system: text('class_system'), edition: text('class_edition') || null, source: text('class_source') || null, code: text('class_code'), name: text('class_name') || text('class_code'), uri: null } };
      }
      if (id === 'declare') {
        const link = text('declare_link'); if (!text('declare_id')) return { error: t('model.structure.change.declare.needs') };
        if (link && !v.out && !/^https?:\/\/\S+$/i.test(link)) return { error: t('model.structure.change.declare.link') };
        // The core writes every field of a reference it finds, so what the model's own has goes along, and an empty link takes none away.
        const own = documents.get(text('declare_id'));
        if (own && !v.out && (own.name || own.title) && !DECLARES.test(own.name + ' ' + own.title)) return { error: t('model.structure.change.declare.other', { name: own.name || own.title }) };
        return { tool: 'set_document', args: { ids: [refOf(row)], name: own && (own.name || own.info) ? own.name || null : DECLARATION, identification: text('declare_id'), location: v.out ? null : link || (own && own.link) || null,
          description: (!v.out && own && own.description) || null, remove: v.out ? true : null } };
      }
      if (['merge', 'move', 'parent', 'into'].includes(id)) {
        if (!v.target) return { error: t('model.structure.change.choose.first') };
        if (id === 'into') return { tool: 'add_to_assembly', args: { whole: v.target, ids: marked.some((m) => String(m.id) === String(row.id)) ? marked.map(refOf) : [refOf(row)], move: true } };
        if (id === 'merge') return { tool: 'merge_storeys', args: { ids: [refOf(row)], into: v.target, confirm: true } };
        if (id === 'move') return { tool: 'move_spatial', args: { id: refOf(row), parent: v.target, keep_place: !v.along } };
        return { tool: 'set_group_parent', args: { id: refOf(row), parent: v.target === '-' ? null : v.target, keep: v.target !== '-' && v.keep ? true : null } };
      }
      if (id === 'asset') {
        const args = /** @type {any} */ ({ id: refOf(row) });
        for (const key of FACTS) if (text(key)) args[key] = text(key);
        for (const key of VALUES) {
          const n = number(v[key]);
          if (n !== null && !(n >= 0 && Number.isFinite(n))) return { error: t('model.structure.change.err.amount', { field: t('model.structure.change.' + key) }) };
          if (n !== null) args[key] = n;
        }
        if (text('currency') && VALUES.some((key) => args[key] !== undefined)) args.currency = text('currency');
        return Object.keys(args).length > 1 ? { tool: 'set_asset', args } : { error: t('model.structure.change.nothing') };
      }
      if (id === 'surface') {
        const see = number(v.transparency);
        if (see !== null && !(see >= 0 && see <= 100)) return { error: t('model.structure.change.percent') };
        return { tool: 'set_material_style', args: { material: row.n, surface: { colour: v.colour, transparency: see === null ? null : see / 100, reflectance: v.reflectance || null, roughness: null } } };
      }
      if (id === 'nest' && v.out) return { tool: 'nest_elements', args: { ids: [refOf(row)], host: null } };
      if (!ids.length) return { error: t('model.structure.change.mark') };
      if (id === 'nest') return { tool: 'nest_elements', args: { ids, host: refOf(row) } };
      if (id === 'also') return { tool: 'reference_elements', args: { ids, structures: [refOf(row)], remove: v.out ? true : null } };
      const held = id === 'hold' ? partIn(marked, read) : null; if (held) return { error: partText(held) };
      if (id === 'hold') return { tool: 'assign', args: { ids, storey: null, material: null, container: refOf(row) } };
      return { tool: 'set_group', args: { id: refOf(row), kind: null, name: null, ids, predefined_type: null, long_name: null, remove: v.out ? true : null } };
    }

    /**
     * The form of a choice for a row, of the same shape as ui/bearbeta/structure-new's.
     * @param {{choice: string, row: any, read?: any, marked?: () => any[], add: (name: string, args: any) => any, documents?: () => Promise<Map<string, any>>, onDone?: () => void, onClose?: () => void}} options
     */
    function create(options) {
      const id = options.choice.slice(PREFIX.length); const row = options.row;
      const all = () => (options.marked ? options.marked() || [] : []);
      /** Those of the marked that the choice takes: a zone's or a system's new members are what its class holds. */
      const marked = () => (id === 'members' && !s.values.out ? fitting(row, all(), (options.read && options.read.schema) || null) : all());
      const targets = targetsOf(id, row, options.read);
      const s = { gone: false, error: '', values: /** @type {Record<string, any>} */ ({ name: row.n || '', plain: row.l || '', long_name: longOf(row), description: row.d || '', contents: 'move', target: '', colour: '#c0c0c0', currency: 'SEK' }) };
      const el = h('div', { class: 'dm-stack-sm dm-field-rows', 'data-structure-change': id });
      const key = (k) => 'model.structure.change.' + k;
      /** A refusal is of the values as they were: it goes when one of them is changed. */
      const change = (k, v) => { if (s.values[k] === v) return; s.values[k] = v; s.error = ''; const x = el.querySelector('[data-structure-change-error]'); if (x) x.remove(); };
      const field = (k, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t(key(k)), title: t(key(k) + '.tip'), inline: '', 'data-structure-change-field': k }, attrs || {})));
        input.value = String(s.values[k] === undefined ? '' : s.values[k]);
        const keep = () => { change(k, String(input.value || '')); };
        input.addEventListener('input', keep); input.addEventListener('change', keep);
        return input;
      };
      const amount = (k) => field(k, { inputmode: 'decimal' });
      const choose = (k, list) => basic.select(t(key(k)), list, s.values[k] || '', (v) => { change(k, v); render(); }, { inline: '', title: t(key(k) + '.tip'), 'data-structure-change-field': k });
      const flag = (k, name) => {
        const sw = /** @type {any} */ (h('dm-switch', { label: t(key(k)), title: t(key(k) + '.tip'), 'data-structure-change-field': name }));
        sw.checked = !!s.values[name];
        sw.addEventListener('change', () => { change(name, !!sw.checked); render(); });
        return sw;
      };
      const target = (more = []) => choose('target', [{ value: '', label: t(key('choose')) }].concat(more, targets.map((n) => ({ value: String(n.g), label: nameOf(n) + (n.n ? ` (${n.c})` : '') }))));
      const count = () => marked().filter((m) => String(m.id) !== String(row.id)).length;
      /** What is marked has changed: the count follows, and a refusal for want of it goes. */
      function sync() {
        const x = el.querySelector('[data-structure-change-taken]'); if (!x) return;
        const n = count(); const left = id === 'members' ? all().filter((m) => String(m.id) !== String(row.id)).length - n : 0;
        if (x.getAttribute('data-structure-change-taken') !== `${n} ${left}`) { s.error = ''; render(); }
      }
      const help = (text) => h('p', { class: 'dm-help dm-xs', 'data-structure-change-help': '', text });
      /** The link of a declaration the model has, shown when its id is written; one the person has written stands. */
      let filled = '';
      async function fillLink() {
        const own = options.documents && !s.values.out ? (await options.documents()).get(String(s.values.declare_id || '').trim()) : null; const f = /** @type {any} */ (el.querySelector('[data-structure-change-field="declare_link"]'));
        if (s.gone || !f || String(s.values.declare_link || '') !== filled) return;
        filled = (own && own.link) || ''; change('declare_link', filled); f.value = filled;
      }
      const declareId = () => { const f = field('declare_id'); f.addEventListener('input', () => { fillLink().catch((err) => D.log('structure-change', err)); }); return f; };
      function fields() {
        const n = count(); const left = id === 'members' ? all().filter((m) => String(m.id) !== String(row.id)).length - n : 0;
        const taken = help([n ? t(key('taken'), { n }) : left ? '' : t(key('mark')), left ? t(key('left'), { n: left }) : ''].filter(Boolean).join(' '));
        taken.setAttribute('data-structure-change-taken', `${n} ${left}`);
        if (id === 'storey') {
          return [field('name'), field('long_name'), field('description'), field('elevation', Object.assign({ inputmode: 'decimal' }, Number.isFinite(row.z) ? { placeholder: i18n.formatNumber(row.z) } : {})), choose('contents', ['move', 'stay'].map((x) => ({ value: x, label: t(key('contents.' + x)) }))), help(t(key('storey.empty')))];
        }
        if (id === 'named') return [field('name', { label: t(key('named.name')), title: t(key('named.name.tip')) }), row.c === 'IfcSystem' ? null : field('plain'), help(t(key('named.help')))];
        if (id === 'classify') return [field('class_system'), field('class_code'), field('class_name'), field('class_edition'), field('class_source'), help(t(key('classify.help')))];
        if (id === 'declare') return [declareId(), s.values.out ? null : field('declare_link'), flag('declare.out', 'out'), help(t(key('declare.help')))];
        if (id === 'merge') return targets.length ? [target(), help(t(key('merge.help')))] : [help(t(key('merge.none')))];
        if (id === 'into') return [targets.length ? target() : help(t(key('into.none')))];
        if (id === 'move') return targets.length ? [target(), flag('along', 'along')] : [help(t(key('move.none')))];
        if (id === 'parent') return [target([{ value: '-', label: t(key('parent.out')) }]), s.values.target && s.values.target !== '-' ? flag('keep', 'keep') : null];
        if (id === 'asset') {
          const has = (k) => row.c === 'IfcAsset' || INVENTORY.includes(k);
          return [...FACTS.filter(has).map((k) => field(k, k === 'date' ? { type: 'date' } : {})), ...VALUES.filter(has).map(amount), field('currency', { maxlength: '3' }), help(t(key('empty')))];
        }
        if (id === 'surface') return [field('colour', { type: 'color' }), amount('transparency'), choose('reflectance', [{ value: '', label: t('model.edit.props.unset') }].concat(catalogue.ENUMS.reflectance_methods.map((x) => ({ value: x, label: `${t(key('reflectance.' + x))} (${x})` })))),
          colorChart.create({ value: s.values.colour, onPick: (hex) => { s.values.colour = hex; const f = /** @type {any} */ (el.querySelector('[data-structure-change-field="colour"]')); if (f) f.value = hex; } })];
        if (id === 'nest') return [flag('nest.out', 'out'), s.values.out ? null : taken];
        if (id === 'also') return [flag('also.out', 'out'), taken];
        if (id === 'members') return [flag('members.out', 'out'), taken];
        const held = id === 'hold' ? partIn(marked(), options.read) : null;
        if (held) { taken.textContent = partText(held); taken.setAttribute('data-structure-change-part', ''); }
        return [taken];
      }
      /** The step made, or the refusal shown; a click while the tools load is made once they have come. */
      async function make() {
        let documents;
        if (id === 'declare' && options.documents) {
          try { documents = await options.documents(); } catch (err) { D.log('structure-change', err); s.error = t(key('declare.unread')); render(); return false; }
          if (s.gone) return false;
        }
        const step = stepFor(id, row, s.values, marked(), documents, options.read);
        if ('error' in step) { s.error = step.error; render(); return false; }
        let out = options.add(step.tool, step.args) || {};
        if (out.pending && typeof out.pending.then === 'function') {
          s.error = String(out.error || ''); render();
          await out.pending.catch(() => null);
          if (s.gone) return false;
          out = options.add(step.tool, step.args) || {};
        }
        s.error = !out.error ? '' : D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(out.error)) : String(out.error);
        if (s.error) { render(); return false; }
        if (options.onDone) options.onDone();
        return true;
      }
      function render() {
        if (s.gone) return;
        replace(el, h('h4', { text: t(key(wordsFor(id, row) + '.title'), { name: nameOf(row) }) }), h('div', { class: 'dm-row-wrap' }, ...fields().filter(Boolean)),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t(key('add')), icon: 'plus', size: 'sm', title: t(key('add.tip')), 'data-structure-change-add': '', disabled: ['merge', 'move', 'into'].includes(id) && !targets.length, onClick: () => { make().catch((err) => D.require('ui/overlays').failed(null, err)); } }),
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('model.structure.new.cancel.tip'), 'data-structure-change-cancel': '', onClick: () => { if (options.onClose) options.onClose(); } })),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-structure-change-error': '', text: s.error }) : null);
      }
      render();
      return { el, state: s, make, sync, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { is, choicesFor, targetsOf, stepFor, documentsIn, documentRows, create };
  });
})();
