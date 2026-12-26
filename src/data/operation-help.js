// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The help of an operation as an AI and the person's own code are told it (P-3026; describe_operation, list_operations, dm_help): what holds
 * now, without the versions of the catalogue in which it came, and for the long ones a part for each kind of building element, by an address
 * of its own such as model.create_element.stair. The catalogue of ifc-model-ops is the core's and the server's too, and is never changed here:
 * nothing of it is left out but the versions, and every sentence stands in the common part or in one of the kinds. Also the examples of the
 * building's logbook and of reuse, which no operation has in its name (P-3052). Pure: no DOM, no data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/operation-help', [], () => {
    const SINCE = '(?:(?:since )?catalogue|since) \\d+\\.\\d+\\.\\d+';
    /** What says only when something came, each with what stays of it. @type {Array<[RegExp, string]>} */
    const VERSIONS = [
      // (since catalogue 1.58.0; before, it listed …) and (…; it was left as drawn before): what it did once goes too.
      [new RegExp(`\\s*\\(${SINCE}; (?:before,[^()]*|[^()]*\\bbefore)\\)`, 'gi'), ''],
      [new RegExp(`\\s*\\(${SINCE}\\)`, 'gi'), ''],
      [new RegExp(`\\(${SINCE}[;:,] `, 'gi'), '('],
      [new RegExp(`[;,] ${SINCE}(?=[;)])`, 'gi'), ''],
      // (1.24.0) after another version, and "made since catalogue 1.89.0".
      [/\s*\(\d+\.\d+\.\d+\)/g, ''],
      [new RegExp(`\\b(or|and), ${SINCE},`, 'gi'), '$1'],
      [new RegExp(`, ${SINCE},`, 'gi'), ','],
      [new RegExp(`(\\w) ?,?(?: made)? ${SINCE}(?=[.,;:)])`, 'gi'), '$1'],
      [new RegExp(` made ${SINCE}`, 'gi'), ''],
    ];
    const LEAD = new RegExp(`(^|[.:;(] )${SINCE}(?: too)?[,:.]? (\\S+)`, 'gi'); const INSIDE = new RegExp(`\\b${SINCE},? ?`, 'gi');
    /** A word that is a name (path, shape.path, part_of, ifc_class) keeps its small letter at the head of a sentence. @param {string} word @param {Set<string>} names */
    const head = (word, names) => (names.has(word.replace(/[^\w.].*$/, '')) || /[._]\w/.test(word) || !/^[a-z]/.test(word) ? word : word[0].toUpperCase() + word.slice(1));

    /**
     * A description as it holds now, without the versions of the catalogue. @param {any} text @param {string[]} [names] the arguments' names @returns {string}
     */
    function now(text, names = []) {
      let s = String(text === null || text === undefined ? '' : text); if (!/\d+\.\d+\.\d+/.test(s)) return s; const known = new Set(names);
      for (const [re, to] of VERSIONS) s = s.replace(re, to);
      s = s.replace(LEAD, (_m, before, word) => before + (before === '' || before === '. ' ? head(word, known) : word));
      return s.replace(INSIDE, '').replace(/ {2,}/g, ' ').replace(/\( /g, '(').trim();
    }
    /** Every argument's name in a schema, those inside others too. @param {any} schema @returns {string[]} */
    function namesIn(schema) {
      if (!schema || typeof schema !== 'object') return [];
      return Object.entries(schema).flatMap(([k, v]) => (k === 'properties' && v && typeof v === 'object' ? Object.keys(v) : []).concat(namesIn(v)));
    }
    /** A schema with its descriptions as they hold now. The catalogue's own is not touched. @param {any} schema @param {string[]} [names] @returns {any} */
    function nowSchema(schema, names = namesIn(schema)) {
      if (Array.isArray(schema)) return schema.map((x) => nowSchema(x, names));
      if (!schema || typeof schema !== 'object') return schema;
      return Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, k === 'description' && typeof v === 'string' ? now(v, names) : nowSchema(v, names)]));
    }

    /** The sentences of a text: a stop outside brackets with a space after it. @param {string} text @returns {string[]} */
    function sentences(text) {
      const out = []; let depth = 0; let from = 0;
      for (let i = 0; i < text.length; i++) {
        const c = text[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
        else if (c === '.' && text[i + 1] === ' ' && !depth && !/\b(?:e\.g|i\.e|etc)$/.test(text.slice(from, i))) { out.push(text.slice(from, i + 1).trim()); from = i + 2; }
      }
      const rest = text.slice(from).trim(); return rest ? out.concat(rest) : out;
    }

    /** The kinds of building element an operation is told by: its key in the address, what its sentences speak of, and the arguments that are its own. @type {Array<[string, RegExp, string[]]>} */
    const KINDS = [
      ['stair', /\b(?:IfcStair\w*|stairs?|risers?|treads?|nosings?|stringers?|winders?|winds|spirals?|landings?|half-turn|quarter-turn|quarter turn|flights?|Blondel\w*|STAIR)\b/, ['stair']],
      ['ramp', /\b(?:IfcRamp\w*|ramps?)\b/, ['ramp']],
      ['railing', /\b(?:IfcRailing|railings?|handrails?|balustrades?)\b/i, ['railing']],
      ['curtain_wall', /\b(?:IfcCurtainWall|curtain(?: wall)?|façades?|mullions?|transoms?|glazed)\b/i, ['curtain']],
      ['pipe', /\b(?:IfcPipe\w*|IfcDuct\w*|IfcFlow\w*|IfcCable\w*|IfcJunctionBox\w*|pipes?|ducts?|cables?|ports?|pipe_\w+|duct_\w+|cable_\w+|junction_box)\b/, ['ports']],
      ['alignment', /\b(?:alignments?|IfcAlignment\w*|IfcRoad\w*|IfcRail(?:way)?\w*|facility|facilities|cant)\b/, []],
      ['bent_profile', /\b(?:shape\.path|polyline|mitres?)\b/, []],
      ['opening', /\b(?:openings?|recess|IfcDoor\w*|IfcWindow\w*|doors?|windows?|lining|casings?|threshold\w*|partitioning)\b/i, []],
      ['wall', /\b(?:IfcWall\w*|walls?)\b/, []],
      ['roof', /\b(?:IfcRoof|roofs?|pitch(?:es)?|eaves|dormers?)\b/, []],
      ['slab', /\b(?:IfcSlab\w*|slabs?|drains?)\b/, []],
      ['terrain', /\b(?:terrain|boreholes?|strata)\b/i, []],
      ['room', /\b(?:rooms?|IfcSpace)\b/, []],
    ];
    /** The operations whose help is told in parts, each with the kinds it has. */
    const PARTED = { create_element: ['stair', 'ramp', 'railing', 'curtain_wall', 'pipe', 'alignment', 'bent_profile'], edit_element: ['stair', 'ramp', 'railing', 'curtain_wall', 'pipe', 'alignment', 'opening', 'roof', 'slab', 'wall', 'terrain', 'room'], define_type: ['opening', 'curtain_wall'] };
    /** Where a sentence goes whose words say another kind than it is about, by how it begins: the kinds, or none for the common part. @type {Record<string, Array<[RegExp, string[]]>>} */
    const PLACED = {
      create_element: [[/^(?:along x lays|A covering with a type|shape\.outline takes)/, []], [/^(?:A flight is made|The stair or ramp they)/, ['stair', 'ramp']], [/^(?:start and end, at the stair|Whether the openings|get_parameters reads)/, ['railing']], [/^(?:storey may then name|A rail, a ballast)/, ['alignment']]],
      edit_element: [[/^(?:A profile that is its type|follow also gives)/, []], [/^(?:Its walls, ceiling|When a slab is made or moved)/, ['room']], [/^(?:through on a straight|follow true takes|get_parameters gives the most|A height above the highest)/, ['wall']]],
      define_type: [[/^A column or beam type/, []]],
    };
    /** What a sentence speaks of itself: not what it names as an example or in brackets. @param {string} s */
    const plain = (s) => s.replace(/\([^()]*\)/g, ' ').replace(/,? such as [^,;:.]*(?:, [^,;:.]*)*(?=[;:.]|$)/g, ' ');
    /** @type {Map<string, {of: string, common: string, parts: Array<{key: string, text: string, own: string[]}>}>} */ const read = new Map();
    /**
     * An operation's help in its common part and one for each kind. A sentence goes to the kind it speaks of first; one that speaks of none goes where the one
     * before it went when it goes on with it (It, Its, With, Of, The …), else to the common part. @param {string} name @param {string} description @param {string[]} [names]
     */
    function told(name, description, names = []) {
      const kinds = PARTED[/** @type {keyof typeof PARTED} */ (name)]; const all = now(description, names); if (!kinds) return { of: description, common: all, parts: [] };
      const kept = read.get(name); if (kept && kept.of === description) return kept;
      const use = KINDS.filter(([key]) => kinds.includes(key)); const bins = new Map(); let last = ''; const common = /** @type {string[]} */ ([]);
      sentences(all).forEach((s, i) => {
        const body = plain(s); let key = ''; let at = Infinity;
        for (const [k, re] of use) { const m = re.exec(body); if (m && m.index < at) { at = m.index; key = k; } }
        if (!key && i && last && /^(?:It|Its|They|With|Without|Of|The|A|An|Each|Whether|From|Only|Leave|Give|start and end|angle|turn)\b/.test(s)) key = last;
        // The first sentence says what the operation does, and an argument of all elements is told of in common.
        if (!i || /^(?:part_of|nested_in|host|predefined_type|name|kind|layers|ids?|Answers)\b/.test(s)) key = '';
        const put = (PLACED[name].find(([re]) => re.test(s)) || [null, key ? [key] : []])[1];
        for (const k of put) bins.set(k, (bins.get(k) || []).concat(s)); if (!put.length) common.push(s);
        last = put[put.length - 1] || '';
      });
      const made = { of: description, common: common.join(' '), parts: use.filter(([key]) => bins.has(key)).map(([key, , own]) => ({ key, text: bins.get(key).join(' '), own })) };
      read.set(name, made); return made;
    }
    /** The arguments that are another kind's own, which a kind's help leaves out. @param {string} name @param {string} key @returns {string[]} */
    const others = (name, key) => KINDS.filter(([k]) => k !== key && (PARTED[/** @type {keyof typeof PARTED} */ (name)] || []).includes(k)).flatMap((x) => x[2]);

    /**
     * What a person calls something that no operation has in its name, with the operations for it in the order they are used and an example that is whole
     * (P-3052). words: beginnings, met anywhere in a word, so that byggnadsloggbok is one too.
     * @type {Array<{id: string, words: string[], operations: string[], steps: any[]}>}
     */
    const HOW = [
      { id: 'logbook', words: ['logbook', 'loggbok', 'loggböck', 'logbok', 'logbog', 'dagbok', 'dagböck', 'diary', 'diaries', 'logbuch', 'logbüch', 'tagebuch', 'tagebüch'],
        operations: ['model.create_work_schedule', 'model.create_task', 'model.set_task_time', 'model.set_entity_attributes', 'model.assign_phase', 'model.set_document', 'model.read_element', 'check.logcheck'],
        steps: [{ tool: 'create_work_schedule', name: 'Logbook', identification: 'LOGBOOK', predefined_type: 'ACTUAL' }, { tool: 'create_task', schedule: 'new-1', name: 'Filter changed', predefined_type: 'MAINTENANCE' },
          { tool: 'set_task_time', task: 'new-2', actual_finish: '2026-12-01', completion: 1 }, { tool: 'set_entity_attributes', id: 'new-2', attributes: { Status: 'COMPLETED' } }, { tool: 'assign_phase', ids: ['GlobalId'], phase: 'new-2' }] },
      { id: 'reuse', words: ['reuse', 'reusing', 'reusab', 'salvag', 'återbruk', 'återanvänd', 'ombruk', 'genbrug', 'wiederverwend'],
        operations: ['model.create_group', 'model.set_group', 'model.set_properties', 'model.set_status', 'analysis.waste_inventory'],
        steps: [{ tool: 'create_group', ifc_class: 'IfcInventory', name: 'Reuse', ids: ['GlobalId'] }, { tool: 'set_properties', ids: ['GlobalId'], pset: 'Pset_Condition', properties: [{ name: 'AssessmentDate', value: '2026-12-01' }, { name: 'AssessmentCondition', value: 'Good' }] }] },
    ];
    /** What is asked for, when it is one of these. @param {any} text */
    const how = (text) => { const s = String(text || '').toLocaleLowerCase('sv').replace(/[-\u00ad]/g, '').replace(/\blog book/g, 'logbook'); return HOW.find((x) => x.words.some((w) => s.includes(w))) || null; };

    return { now, nowSchema, namesIn, sentences, told, others, how, HOW, PARTED };
  });
})();
