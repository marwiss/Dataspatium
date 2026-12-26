// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a record of an IFC model is called to a person: its name with the class in the person's language, for the steps in Ändringar
 * (ui/bearbeta/change-steps) and a server's conflicts in Dela (ui/share/cde-send); and an attribute's word.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/thing-words', ['ui/i18n'], (i18n) => {
    const { t } = i18n; const PLACES = ['ai.change.cls.', 'model.name.', 'meshifc.class.'];
    /** The keys of the class words by their lower case, for a class as a STEP file writes it (IFCWALL). @type {{of: string, map: Map<string, string>}|null} */ let words = null;
    /** The first letter small. @param {string} word */ const first = (word) => word.charAt(0).toLowerCase() + word.slice(1);
    function keyOf(plain) {
      const key = PLACES.map((x) => x + plain).find((x) => i18n.has(x));
      if (key || plain !== plain.toUpperCase()) return key || '';
      const codes = i18n.loaded(); const of = codes.join();
      if (!words || words.of !== of) { words = { of, map: new Map() }; for (const place of PLACES.slice().reverse()) for (const code of codes) for (const k of i18n.keys(code)) if (k.startsWith(place)) words.map.set(k.slice(place.length).toLowerCase(), k); }
      return words.map.get(plain.toLowerCase()) || '';
    }
    /** A class in the person's language, and as it is written where the app has no word for it. @param {string} cls @returns {string} */
    function classWord(cls) {
      const plain = cls.replace(/(StandardCase|ElementedCase)$/i, ''); const key = keyOf(plain);
      if (key) return D.inline(t(key), first);
      if (/^IfcRel(?!axation)/.test(plain)) return t('ai.change.cls.rel', { cls: plain });
      return /^Ifc\w+(Type|Style)$/.test(plain) ? t('ai.change.cls.type', { cls: classWord(plain.replace(/(Type|Style)$/, '')) }) : plain;
    }
    /** How many there are of a class, in words ("3 väggar"): the class's word alone where it has none for several. @param {number} n @param {string} cls */
    function countOf(n, cls) {
      const key = n === 1 ? '' : keyOf(cls.replace(/(StandardCase|ElementedCase)$/i, '')); const many = key && 'thing.many.' + key.slice(key.lastIndexOf('.') + 1);
      return `${i18n.formatNumber(n)} ${many && i18n.has(many) ? t(many) : classWord(cls)}`;
    }
    /** What a thing is called: its name or its type's, with the class where the name does not say it, else the class and the storey. @param {{name: string, cls: string, type?: string, storey?: string, kind?: string}} x */
    function wordsOf(x) {
      const word = x.cls ? kindOf(x.cls, x.kind) : ''; const name = x.name || x.type || '';
      if (name) return !word || name.toLowerCase().includes(word.toLowerCase()) ? name : `${name} (${word})`;
      return x.storey ? t('ai.change.thing.on', { cls: word, storey: x.storey }) : word;
    }
    /** The places a predefined type has words, some with IFC's value after ("Stolpe (POST)"), which is left out here. */
    const KINDS = ['thing.kind.', 'model.typemaker.predefined.', 'model.edit.assembly.type.', 'model.structure.system.', 'model.edit.pipe.system.'];
    /** The kinds whose word says a property of the thing and not the thing: "Rör (böjlig)". */
    const SAYS = /^(RIGIDSEGMENT|FLEXIBLESEGMENT|DATA|POWER|CONNECTOR|TRANSITION|JUNCTION|ENTRY|EXIT|CROSS|BEND|REDUCER|TEE|OBSTRUCTION)$/;
    const lower = (/** @type {string} */ word) => (/^\p{Lu}(?!\p{Lu}|-)/u.test(word) ? D.inline(word, first) : word);
    /** A predefined type in the person's language, '' where the app has no word for it. @param {string} value @param {string} [cls] its class, whose own words come first */
    function kindWord(value, cls) {
      const key = (cls ? [`model.structure.predefined.${cls}.`] : []).concat(KINDS).map((x) => x + value).find((x) => i18n.has(x));
      return key ? lower(t(key).replace(/ \([A-Z_]+\)$/, '')) : '';
    }
    /** What a class with its predefined type is called: the kind's word where it names the thing ("stolpe"), else the class's, with the kind where that tells more. @param {string} cls @param {string|null|undefined} value */
    function kindOf(cls, value) {
      const word = classWord(cls); const kind = value ? kindWord(value, cls) : ''; if (!kind || kind === word) return word;
      return SAYS.test(String(value)) || /(System|Zone|Group)$/.test(cls) ? `${word} (${kind})` : kind;
    }
    /** A property or a quantity of a standard set in the person's language, '' where the app has no word for it. @param {string} name */
    const propertyWord = (name) => (i18n.has('ifcvalue.' + name) ? lower(t('ifcvalue.' + name)) : '');
    /** A property's value in the person's language: yes, no and the standard's fixed values, '' for what is said as it is. @param {string} name @param {any} v */
    function valueWord(name, v) {
      if (typeof v === 'boolean') return t(v ? 'common.yes' : 'common.no').toLowerCase();
      const key = (name === 'Status' ? 'model.edit.props.status.' : 'ifcvalue.is.') + v; return /^[A-Z][A-Z_]+$/.test(String(v)) && i18n.has(key) ? lower(t(key)) : '';
    }
    /** A standard set in the person's language, by the class it is common for: '' for any other, which has only its name. @param {string} name */
    function setWord(name) {
      const m = /^(?:Pset_(\w+)Common|Qto_(\w+)BaseQuantities)$/.exec(name || ''); if (!m) return '';
      const cls = 'Ifc' + (m[1] || m[2]); const word = classWord(cls); return word === cls ? '' : t(m[1] ? 'ai.change.pset.common' : 'ai.change.qto.base', { cls: word });
    }
    /** A kind of value in the person's language, '' where the app has no word for it. @param {string} type IfcLengthMeasure */
    function measureWord(type) {
      const key = ['model.psettemplate.measure.', 'thing.measure.'].map((x) => x + type).find((x) => i18n.has(x)); return key ? lower(t(key).replace(/ \(Ifc\w+\)$/, '')) : '';
    }
    /** A thing of a list: as wordsOf, with its number where it has no name. @param {{typ?: string, namn?: string, id?: any}} x a row of a model's table */
    const rowWords = (x) => { const said = wordsOf({ cls: x.typ || '', name: x.namn || '' }); return x.namn ? said : `${said} #${x.id}`.trim(); };
    /** An attribute in the person's language where the app names it, else by its IFC name. @param {string} name */
    const attributeWord = (name) => (i18n.has('record.attr.' + name) ? t('record.attr.' + name) : name);
    /**
     * A conflict's thing and attribute for its row, or its key when nothing is known of the record. @param {any} x a row of the server's
     * conflict_details @param {string} label the record as Dela reads it, its class and name ("IFCWALL Wall 3"), '' when unknown
     * @param {string} [on] what a property or a quantity says something of, by its name
     */
    function conflictName(x, label, on = '') {
      const key = String(x.key || ''); const m = /^(IFC\w+)\s*(.*)$/i.exec(label || '');
      // A property's or a quantity's value goes by the property's own word and the thing it says something of.
      if (m && key !== '*' && ISPROP.test(m[1]) && VALUE.test(String(x.attribute || ''))) { const name = propertyName(x, label); if (name) { const word = titleOf(name); return on ? t('cde.merge.value.on', { name: word, element: on }) : word; } }
      // A property's or a quantity's label says its value too, which the sides give.
      if (m && /^IFC(PROPERTY|QUANTITY)/i.test(m[1])) m[2] = m[2].replace(/ = .*$/, '');
      if (!m || !key || key === '*') return key;
      const known = classWord(m[1]) !== m[1].replace(/(StandardCase|ElementedCase)$/i, '');
      // A class without a word keeps the file's order, and a record without a name its number.
      const thing = m[2] ? (known ? wordsOf({ cls: m[1], name: m[2] }) : `${m[1]} ${m[2]}`) : `${classWord(m[1])} ${typeof x.step_id === 'number' ? '#' + x.step_id : x.guid || ''}`.trim();
      const said = x.attribute ? attributeWord(String(x.attribute)) : (/\/([A-Za-z][\w ]*)$/.exec(key) || ['', ''])[1];
      return said ? `${thing}, ${said}` : thing;
    }
    /**
     * The same for a conflict of the app's own merge (data/ifc-merge details), which says the record's class and the objects it lies
     * in: the object itself by its name, and a property or a shape with the one object it is part of. @param {any} x
     */
    function mergeName(x) {
      if (x.section === 'header' || !x.entity) return String(x.key || '');
      const objects = Array.isArray(x.elements) ? x.elements : []; const own = x.guid ? objects.find((e) => e.guid === x.guid) : null;
      const name = plain(String((own ? own.name : x.record) || ''));
      if (!own && name && ISPROP.test(x.entity) && VALUE.test(String(x.attribute || ''))) return conflictName(x, `${x.entity} ${name}`, namesOf(objects, x.elementsTotal));
      const said = conflictName(x, name ? `${x.entity} ${name}` : labelOf(x, null, [x]));
      return !own && objects.length === 1 && Number(x.elementsTotal) < 2 && objects[0].name ? `${said} (${plain(objects[0].name)})` : said;
    }
    /** The objects a property is about, at most three by name. @param {any[]} objects @param {any} total */
    function namesOf(objects, total) { const names = objects.slice(0, 3).map((e) => plain(String(e.name || '')) || wordsOf({ cls: String(e.type || ''), name: '' })).filter(Boolean); return names.join(', ') + (Math.max(objects.length, Number(total) || 0) > names.length && names.length ? ' …' : ''); }
    /** The records that hold a property's or a quantity's value, and the attributes it stands in. */
    const ISPROP = /^IFC(PROPERTY(?!SET)|QUANTITY)/i; const VALUE = /^(NominalValue|EnumerationValues|ListValues|(Length|Area|Volume|Weight|Time|Count|Number)Value)$/;
    /** IfcValue's simple types and measures: `IFCLABEL('EI 60')` is a value, `IFCMATERIAL('Trä')` a whole record. */
    const TYPED = /^IFC(\w+MEASURE|LABEL|TEXT|IDENTIFIER|REAL|INTEGER|POSITIVEINTEGER|BOOLEAN|LOGICAL|BINARY|DATE|DATETIME|DURATION|TIME|TIMESTAMP|URIREFERENCE)$/i;
    /** A property's name in a title, "Brandklass", else as the file has it. @param {string} name */
    const titleOf = (name) => (i18n.has('ifcvalue.' + name) ? t('ifcvalue.' + name) : name);
    /** A property's name as the file has it, from the merge or from the record's label. @param {any} x @param {string} [label] */
    const propertyName = (x, label = '') => plain(String(x.record || (/^IFC\w+\s+(.*?)(?: = .*)?$/i.exec(label) || ['', ''])[1]));
    /**
     * The value a side of a conflict holds, as a STEP file writes it or as Dataregium's conflict_details do, taken apart; null for what is
     * not a value: a record, a reference, or a list of them. @param {any} v @param {boolean} [many] a list of values is one, as a property's is
     * @returns {Array<{v: any, type: string, bare?: boolean}>|null} none: no value
     */
    function valuesIn(v, many = false) {
      if (v === null || v === undefined) return [];
      const all = (/** @type {any[]} */ list) => { if (list.length > 1 && !many) return null; const got = list.map((x) => valuesIn(x)); return got.every((x) => x && x.length < 2) ? got.flatMap((x) => /** @type {any[]} */ (x)) : null; };
      if (Array.isArray(v)) return all(v);
      if (typeof v === 'object') {
        if (v.enum !== undefined) return [{ v: String(v.enum), type: '' }];
        if (v.value === null) return []; if (v.value === undefined || typeof v.value === 'object') return null;
        return [{ v: v.value, type: String(v.type || '').toUpperCase() }];
      }
      if (typeof v !== 'string') return [{ v, type: '' }];
      let s = v.trim(); let type = ''; const typed = /^(IFC[A-Z0-9_]+)\s*\(([^]*)\)$/i.exec(s);
      if (typed) { if (!TYPED.test(typed[1])) return null; type = typed[1].toUpperCase(); s = typed[2].trim(); }
      if (s === '$' || s === '*' || s === '') return [];
      if (/^\([^]*\)$/.test(s)) { const inner = s.slice(1, -1).trim(); return type ? null : inner ? all(topLevel(inner)) : []; }
      if (/^#\d+$/.test(s)) return null;
      const text = /^'((?:[^']|'')*)'$/.exec(s); if (text) return [{ v: plain(text[1].replace(/''/g, "'")), type }];
      const word = /^\.([A-Z0-9_]+)\.$/i.exec(s);
      if (word) return [/^[TF]$/i.test(word[1]) ? { v: word[1].toUpperCase() === 'T', type } : /^U$/i.test(word[1]) ? { v: null, type: 'IFCLOGICAL' } : { v: word[1], type }];
      if (/^[-+]?\d+\.\d*(E[-+]?\d+)?$/i.test(s) || (type && /^[-+]?\d+$/.test(s))) return [{ v: Number(s), type }];
      return [{ v: plain(s), type }];
    }
    /** Which of the project's units a value goes by (LENGTHUNIT), '' for none. @param {string} type the value's @param {string} cls the record's @param {string} attribute */
    function unitKind(type, cls, attribute) {
      const m = /^IFC(?:POSITIVE|NONNEGATIVE)?(\w+)MEASURE$/i.exec(type) || /^IFCQUANTITY(LENGTH|AREA|VOLUME|WEIGHT|TIME)$/i.exec(cls); const word = m ? m[1].toUpperCase() : '';
      if (word) return /RATIO$|^(COUNT|NUMERIC|DESCRIPTIVE|CONTEXTDEPENDENT|PH)$/.test(word) ? '' : ({ WEIGHT: 'MASS', THERMALCONDUCTIVITY: 'THERMALCONDUCTANCE' }[word] || word) + 'UNIT';
      return !type && /^(Overall(Height|Width|Depth)|Elevation(OfRefHeight|OfTerrain|WithFlooring)?|LayerThickness|[XY]Dim|Depth|Radius|(Wall|Web|Flange)Thickness)$/.test(attribute) ? 'LENGTHUNIT' : '';
    }
    /**
     * The three values of a conflict about one value, in words: text without the file's quotes and codes, numbers in the person's language with their
     * unit (`x.unit`, tellUnits), yes and no, the standard's fixed values; null for a record, a reference, a shape or anything a sentence of three values
     * cannot carry. @param {any} x an entry of data/ifc-merge details or of the server's conflict_details @param {string} [label] the record's, as conflictName takes it
     * @returns {{base: string, ours: string, theirs: string}|null}
     */
    function valuesOf(x, label = '') {
      if (!x || x.table || !x.attribute || x.section === 'header' || (x.kind && x.kind !== 'attribute') || (x.ours === undefined && x.theirs === undefined)) return null;
      const prop = ISPROP.test(label || String(x.entity || '')) || VALUE.test(String(x.attribute)); const sides = [x.base, x.ours, x.theirs].map((v) => valuesIn(v, prop));
      if (sides.some((s) => !s) || !sides.some((s) => s && s.length)) return null;
      const name = prop && VALUE.test(String(x.attribute)) ? propertyName(x, label) : String(x.attribute); const cls = String(x.entity || '').replace(/^IFC(?=[A-Z])/, 'Ifc');
      const word = (/** @type {{v: any, type: string}} */ p, /** @type {boolean} */ exact) => {
        if (p.v === null) return t('cde.merge.value.unknown'); if (typeof p.v === 'string') return valueWord(name, p.v) || (name === 'PredefinedType' && kindWord(p.v, cls)) || p.v;
        if (typeof p.v !== 'number') return valueWord(name, p.v);
        return i18n.formatNumber(p.v, exact ? { maximumSignificantDigits: 15 } : Math.abs(p.v) >= 0.001 || !p.v ? { maximumFractionDigits: 6 } : { maximumSignificantDigits: 6 }) + (x.unit ? (x.unit === '°' ? '' : ' ') + x.unit : '');
      };
      const say = (/** @type {boolean} */ exact) => sides.map((s) => { const text = /** @type {any[]} */ (s).map((p) => word(p, exact)).join(', '); return !text ? t('cde.merge.value.none') : text.length > 80 ? text.slice(0, 77) + '…' : text; });
      // Two numbers that differ are not said as the same.
      const raw = sides.map((s) => JSON.stringify(s)); let said = say(false); if ([[0, 1], [0, 2], [1, 2]].some(([a, b]) => raw[a] !== raw[b] && said[a] === said[b])) said = say(true);
      return { base: said[0], ours: said[1], theirs: said[2] };
    }
    /** "Brandklass på I1-Bathroom: EI 30 från början, EI 90 (din), EI 60 (version 3)", '' where valuesOf has none. @param {any} x @param {string} side the other side's name @param {string} [label] @param {string} [on] both as conflictName takes them */
    function valueLine(x, side, label = '', on = '') { const v = valuesOf(x, label); return v ? t('cde.merge.value', Object.assign({ what: x.entity && !label ? mergeName(x) : conflictName(x, label, on), side }, v)) : ''; }
    /**
     * The unit's symbol on each conflict whose value goes by one (`unit`): the property's own, else the project's. What cannot be read is left out.
     * @param {any[]} rows @param {() => Promise<Uint8Array|null>} read a file that has the records, read only when a value goes by a unit @param {(x: any) => string} [labelIn] the record's label, for the server's rows
     */
    async function tellUnits(rows, read, labelIn = () => '') {
      const want = rows.slice(0, 500).flatMap((x) => {
        if (!x || x.table || x.section === 'header' || (x.kind && x.kind !== 'attribute')) return []; const cls = String(x.entity || (/^IFC\w+/i.exec(labelIn(x)) || [''])[0]);
        const held = [x.ours, x.theirs, x.base].map((v) => valuesIn(v, true)).find((s) => s && s.some((p) => typeof p.v === 'number')); const kind = held ? unitKind(held[0].type, cls, String(x.attributeName || x.attribute || '')) : '';
        return kind ? [{ x, kind, id: ISPROP.test(cls) ? Number(x.step_id === undefined ? x.id : x.step_id) || 0 : 0 }] : [];
      });
      if (!want.length) return;
      try {
        const bytes = await read(); if (!bytes || !bytes.byteLength) return;
        const { basis, pick, entities } = await D.ensure(['draw', 'model'], () => ({ basis: D.require('data/model-basis'), pick: D.require('data/step-pick').pick, entities: D.require('data/ifc-step').entities }));
        const { records } = await pick(bytes, { classes: basis.WHAT.classes.concat(basis.UNITS) }); const unit = basis.unitsOf(records); const project = basis.assigned(records);
        const ids = want.map((w) => w.id).filter(Boolean); const own = new Map((ids.length ? await entities(bytes, ids) : []).map((/** @type {any[]} */ e) => [e[0], e]));
        for (const w of want) {
          const e = own.get(w.id); const at = e && ISPROP.test(e[1]) ? /^#(\d+)$/.exec(topLevel(String(e[2]).replace(/^\(([^]*)\)$/, '$1'))[/^IFCQUANTITY/i.test(e[1]) ? 2 : 3] || '') : null;
          const u = (at && unit(Number(at[1]))) || project.find((/** @type {any} */ y) => y.kind === w.kind); if (u && u.symbol) w.x.unit = /^degree$/i.test(u.symbol) ? '°' : u.symbol;
        }
      } catch (err) { D.log('thing-words', 'the units were not read', err); }
    }
    /** A line and the sentences that follow it, with a full stop between. @param {string} text @param {Array<string|null|undefined>} more */
    function sentences(text, more) {
      const rest = more.filter(Boolean); if (!rest.length) return text;
      return `${/[.!?…]$/.test(text) ? text : text + '.'} ${rest.join(' ')}`;
    }
    /** A record's attributes at its top level, split at the commas outside strings and parentheses. @param {string} text */
    function topLevel(text) {
      const out = []; let depth = 0; let from = 0; let inStr = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inStr) { if (c === "'") { if (text[i + 1] === "'") i++; else inStr = false; } continue; }
        if (c === "'") inStr = true;
        else if (c === '(') depth++;
        else if (c === ')') depth--;
        else if (c === ',' && depth === 0) { out.push(text.slice(from, i).trim()); from = i + 1; }
      }
      out.push(text.slice(from).trim());
      return out;
    }
    /** Text as a STEP file writes it with its escapes of characters outside ASCII as the characters (ISO 10303-21 \X2\, \X4\ and \X\). @param {string} s @returns {string} */
    function plain(s) {
      return s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (_m, hex) => { let o = ''; for (let i = 0; i + 4 <= hex.length; i += 4) o += String.fromCharCode(parseInt(hex.substr(i, 4), 16)); return o; })
        .replace(/\\X4\\([0-9A-Fa-f]+)\\X0\\/g, (_m, hex) => { let o = ''; for (let i = 0; i + 8 <= hex.length; i += 8) { const p = parseInt(hex.slice(i, i + 8), 16); o += p <= 0x10ffff ? String.fromCodePoint(p) : '\ufffd'; } return o; })
        .replace(/\\X\\([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
    /** A value of a conflict in brief: a typed value, a reference, a list or STEP text (Dataregium's conflict_details). */
    function brief(v) {
      if (v === null || v === undefined || v === '') return '–';
      if (typeof v === 'object' && !Array.isArray(v) && v.entity && typeof v.step_id === 'number') {
        // A side of a merge that ties an object twice (op "tie", SA-439): the related record by its class and name, and a set by
        // its first values ("Status = NEW"), the rest counted.
        const name = v.name === null || v.name === undefined ? '' : String(v.name);
        const values = Array.isArray(v.values) ? v.values.map(String) : null;
        const more = values && typeof v.values_count === 'number' && v.values_count > values.length ? ` (+${v.values_count - values.length})` : '';
        const s = values && values.length ? `${name}: ${values.join(', ')}${more} #${v.step_id}`
          : `${String(v.entity).toUpperCase()}${name ? ` '${name}'` : ''} #${v.step_id}`;
        return s.length > 80 ? s.slice(0, 77) + '…' : s;
      }
      if (typeof v === 'object') {
        // A reference to another instance, as the server's details give it ({"step_id": n}), is #n as in the file; a list of them too.
        const ref = (x) => (x && typeof x === 'object' && !Array.isArray(x) && typeof x.step_id === 'number' ? '#' + x.step_id : null);
        const s = ref(v) || (Array.isArray(v) && v.length && v.every(ref) ? '(' + v.map(ref).join(', ') + ')' : JSON.stringify(v));
        return s.length > 80 ? s.slice(0, 77) + '…' : s;
      }
      let s = String(v);
      // A typed value (`IFCLABEL('EI 60')`) is said by its value, not by its type.
      const typed = /^(IFC[A-Z0-9_]+)\s*\([^]*\)$/i.exec(s); const held = typed && TYPED.test(typed[1]) ? valuesIn(s) : null;
      if (held) { const one = held[0]; s = !one ? '–' : one.v === null ? t('cde.merge.value.unknown') : typeof one.v === 'number' ? i18n.formatNumber(one.v) : typeof one.v === 'boolean' ? valueWord('', one.v) : String(one.v); return s.length > 80 ? s.slice(0, 77) + '…' : s; }
      // A whole record (an instance deleted or replaced on one side): its class and name rather than its STEP text.
      const rec = /^(IFC[A-Z0-9_]+)\s*\((.*)\)$/i.exec(s);
      if (rec) {
        const type = rec[1].toUpperCase();
        // A property or a quantity has no GlobalId: its name first and its value (a property's third attribute, a quantity's fourth).
        const measured = /^IFC(PROPERTYSINGLEVALUE|QUANTITY[A-Z]+)$/.exec(type);
        const parts = measured ? topLevel(rec[2]) : null;
        if (parts && /^'/.test(parts[0])) {
          const raw = parts[measured[1] === 'PROPERTYSINGLEVALUE' ? 2 : 3] || '$';
          const value = raw === '$' ? '–' : raw.replace(/^IFC[A-Z0-9_]+\((.*)\)$/i, '$1').replace(/^'((?:[^']|'')*)'$/, (_m, x) => x.replace(/''/g, "'"));
          s = `${type} ${parts[0].slice(1, -1).replace(/''/g, "'")} = ${value}`;
        } else {
          const name = /^'(?:[^']|'')*'\s*,\s*[^,]*,\s*'((?:[^']|'')*)'/.exec(rec[2]);
          s = type + (name ? ' ' + name[1].replace(/''/g, "'") : '');
        }
      }
      s = plain(s);
      return s.length > 80 ? s.slice(0, 77) + '…' : s;
    }
    /**
     * The records of a model's STEP text by their ids, each as its class and name (brief), for the rows of a conflict report.
     * @param {string} text @param {any[]} ids @param {any[]} [guids] objects by their GlobalIds too, which are then their keys @returns {Map<number|string, string>}
     */
    function recordLabels(text, ids, guids = []) {
      const out = new Map(); const wanted = Array.from(new Set(guids.filter((x) => /^[0-9A-Za-z_$]{22}$/.test(String(x || ''))))).slice(0, 200);
      if (wanted.length) for (const m of text.matchAll(new RegExp(`^#\\d+\\s*=\\s*(IFC[A-Z0-9_]+\\s*\\(\\s*'(${wanted.map((x) => x.replace(/\$/g, '\\$')).join('|')})'.*\\))\\s*;`, 'gmi'))) out.set(m[2], brief(m[1]));
      for (const id of new Set(ids.filter((x) => typeof x === 'number'))) {
        const m = new RegExp('^#' + id + '\\s*=\\s*(IFC[A-Z0-9_]+\\s*\\(.*\\))\\s*;', 'mi').exec(text);
        if (m) out.set(id, brief(m[1]));
      }
      // What a property or a quantity says something of: the objects its set is tied to, under "on <id>".
      const props = Array.from(new Set(ids)).filter((id) => ISPROP.test(String(out.get(id) || ''))).slice(0, 200); if (!props.length) return out;
      const refs = (/** @type {string} */ s) => Array.from(s.replace(/'(?:[^']|'')*'/g, '').matchAll(/#(\d+)/g), (m) => Number(m[1])); const wantedIds = new Set(props); /** @type {Map<number, number[]>} */ const sets = new Map(); /** @type {Map<number, number[]>} */ const on = new Map();
      for (const m of text.matchAll(/^#(\d+)\s*=\s*IFC(?:PROPERTYSET|ELEMENTQUANTITY)\s*\((.*)\)\s*;/gmi)) { const mine = refs(m[2]).filter((r) => wantedIds.has(r)); if (mine.length) sets.set(Number(m[1]), mine); }
      if (sets.size) for (const m of text.matchAll(/^#\d+\s*=\s*IFCRELDEFINESBYPROPERTIES\s*\((.*)\)\s*;/gmi)) {
        const list = refs(topLevel(m[1])[4] || ''); for (const set of refs(topLevel(m[1])[5] || '')) for (const id of sets.get(set) || []) on.set(id, (on.get(id) || []).concat(list));
      }
      for (const [id, list] of on) {
        const objects = list.slice(0, 3).map((o) => { const m = new RegExp('^#' + o + '\\s*=\\s*(IFC[A-Z0-9_]+)\\s*\\((.*)\\)\\s*;', 'mi').exec(text); const a = m ? topLevel(m[2]) : []; const own = (/** @type {string} */ s) => (/^'((?:[^']|'')*)'$/.exec(s || '') || ['', ''])[1].replace(/''/g, "'"); return m ? { type: m[1].toUpperCase(), name: (/^IFCSPACE$/i.test(m[1]) && own(a[7])) || own(a[2]) } : null; }).filter(Boolean);
        out.set('on ' + id, namesOf(objects, list.length));
      }
      return out;
    }
    /** What a property of a row says something of, from recordLabels. @param {any} x @param {Map<any, string>|null|undefined} labels */
    const thingOn = (x, labels) => (labels && typeof x.step_id === 'number' && labels.get('on ' + x.step_id)) || '';
    /**
     * recordLabels of a file for a server's rows, with the units of their values told on them. @param {Uint8Array} bytes @param {any[]} rows
     * @param {boolean} [unsure] the file may have other numbers than the server's: a record is named only when it says what the row's own side says @returns {Promise<Map<any, string>>}
     */
    async function readLabels(bytes, rows, unsure = false) {
      const text = new TextDecoder().decode(bytes); let mine = rows;
      if (unsure) { const own = recordsOf(text, rows.map((x) => x.step_id)); mine = rows.filter((x) => says(own.get(x.step_id), x)); }
      const labels = recordLabels(text, mine.map((x) => x.step_id), rows.map((x) => x.guid));
      await tellUnits(mine, async () => bytes, (x) => labels.get(x.step_id) || ''); return labels;
    }
    /** The attributes of records by their numbers, as they are written. @param {string} text @param {any[]} ids @returns {Map<number, string[]>} */
    function recordsOf(text, ids) {
      const wanted = new Set(ids.filter((x) => typeof x === 'number')); const out = new Map();
      if (wanted.size) for (const m of text.matchAll(/^#(\d+)\s*=\s*IFC[A-Z0-9_]+\s*\((.*)\)\s*;/gmi)) if (wanted.has(Number(m[1]))) out.set(Number(m[1]), topLevel(m[2]));
      return out;
    }
    /** Whether a record is the one a server's row is about: it has the row's GlobalId, or the value the row gives as this side's. @param {string[]|undefined} args @param {any} x */
    function says(args, x) {
      if (!args) return false; if (x.guid && !x.path && args[0] === `'${x.guid}'`) return true;
      const told = (/** @type {any} */ v) => { const list = valuesIn(v, true); return list ? (list.length ? JSON.stringify(list.map((/** @type {any} */ p) => p.v)) : '') : v && typeof v === 'object' && typeof v.step_id === 'number' ? '#' + v.step_id : typeof v === 'string' && /^#\d+$/.test(v) ? v : ''; };
      const want = x.attribute ? told(x.ours) : ''; return !!want && args.some((a) => told(a) === want);
    }
    /**
     * The record of a conflict's row, its class and name: the model's own, else as a side of the record's own row gives it, else its class.
     * @param {any} x @param {Map<number, string>|null|undefined} labels recordLabels of the model here @param {any[]} details all the rows
     */
    function labelOf(x, labels, details) {
      const own = labels && typeof x.step_id === 'number' ? labels.get(x.step_id) : ''; if (own) return own;
      for (const y of details) if (!y.attribute && y.step_id === x.step_id) for (const v of [y.ours, y.theirs, y.base]) if (typeof v === 'string' && /^IFC\w+\s*\(.*\)$/i.test(v)) return brief(v);
      return x.entity ? String(x.entity).toUpperCase() : '';
    }
    /** A bare key of a conflict (`#170.NominalValue`) as a row, for a server that gives the keys alone. @param {string} key */
    function rowOf(key) { const m = /^#(\d+)(?:\.(\w+))?$/.exec(key); return m ? { key, step_id: Number(m[1]), attribute: m[2] || null } : { key }; }
    return { classWord, kindWord, kindOf, propertyWord, valueWord, setWord, measureWord, countOf, wordsOf, rowWords, attributeWord, conflictName, mergeName, sentences, plain, brief, recordLabels, labelOf, rowOf, valuesOf, valueLine, tellUnits, thingOn, readLabels };
  });
})();
