// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The search among the operations (list_operations with text, P-3087): the words asked for may be Swedish, English or German, one
 * word may hold two (takhöjd, Deckenöffnung), and those whose own name does what is asked for come first.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/operation-search', [], () => {
    /**
     * What is asked for, each as [the words of the operations' names, the words close to them, the beginnings it is written with in the
     * three languages]. A beginning of three letters or fewer counts only with an ending of its own.
     * @type {Array<[string, string, string]>}
     */
    const THINGS = [
      ['wall walls', '', 'wall vägg wand wänd mauer'],
      ['roof', 'covering', 'roof tak dach däch'],
      ['slab', '', 'slab floor bjälklag golv decke bodenplatte platta'],
      ['covering coverings', '', 'covering ceiling cladding innertak undertak beklädnad unterdecke bekleidung'],
      ['spaces space', 'element', 'room space rum raum räum lokal utrymme'],
      ['storey storeys', '', 'storey story våning plan geschoss stockwerk etage'],
      ['opening openings', 'void', 'opening hole öppning hål öffnung loch durchbruch håltagning ursparing urtag aussparung recess'],
      ['fill', 'opening element', 'door window dörr fönster tür fenster'],
      ['height', 'extend storey', 'height tall höjd hög höhe hoch'],
      ['top', 'extend clip', 'top överkant ovansida oberkante oberseite topp'],
      ['bottom', 'base', 'bottom underside underkant undersida unterkante unterseite'],
      ['thickness', 'layer', 'thickness thick tjocklek tjock dicke dick'],
      ['length', 'extend', 'length long längd lång länge'],
      ['width', '', 'width wide bredd bred breite breit'],
      ['stair', 'element', 'stair trapp treppe'],
      ['footings', '', 'footing foundation grund fundament sula'],
      ['terrain', '', 'terrain ground mark terräng gelände'],
      ['dormer', '', 'dormer takkup gaube'],
      ['element elements', '', 'element object byggdel objekt bauteil'],
      ['type', '', 'type typ'],
      ['material', '', 'material'],
      ['layer layers', 'material', 'layer skikt lager schicht'],
      ['properties property pset', 'attributes', 'propert pset egenskap eigenschaft'],
      ['quantities', '', 'quantit mängd menge'],
      ['attributes attribute', 'properties', 'attribut'],
      ['classification class', '', 'classif klassning klassificer klassifi'],
      ['class', 'classification', 'class klass'],
      ['document', '', 'document dokument'],
      ['group', 'assembly', 'group system grupp gruppe'],
      ['assembly assemblies', 'group', 'assembl sammansättning baugruppe'],
      ['work_schedule schedule', 'task', 'schedul tidplan terminplan zeitplan'],
      ['task', 'schedule', 'task aktivitet uppgift vorgang aufgabe'],
      ['cost', '', 'cost price kostnad kosten kalkyl pris'],
      ['drawing', 'annotation', 'drawing sheet ritning zeichnung'],
      ['dimension', '', 'dimension måttsätt bemaßung'],
      ['grid', '', 'grid axis stomnät rutnät raster achse'],
      ['site', 'property_line', 'site plot tomt grundstück'],
      ['building', '', 'building byggnad hus gebäude haus'],
      ['status', '', 'status'],
      ['segment run', 'fitting', 'pipe duct rör kanal rohr'],
      ['port ports', '', 'port anslutning anschluss anslut'],
      ['reinforcing stirrups', '', 'reinforc rebar armer bewehr'],
      ['curtain', '', 'curtain glasparti fasad fassade'],
      ['approval', '', 'approv godkän genehmig freigabe'],
      ['colour style', '', 'colour color färg farbe style stil'],
      ['texture', '', 'texture textur'],
      ['true_north north', '', 'north norr norden'],
      ['georeference coordinates', 'origin', 'georef coordinat koordinat'],
      ['relate_interference interference', '', 'clash interfer krock kollision'],
      ['create append define add', 'insert', 'create new make add skapa ny lägg erstell neu hinzufüg anleg'],
      ['delete remove purge', '', 'delete remove erase ta radera släng lösch entfern'],
      ['edit update change set', 'transform', 'edit change modify update set ändra redigera sätt änder bearbeit setz'],
      ['transform move', 'rebase', 'move flytta förflytta verschieb beweg'],
      ['rotate', 'transform', 'rotat turn rotera vrid dreh'],
      ['copy array', 'mirror', 'copy duplicat kopier'],
      ['mirror', '', 'mirror spegl spiegel'],
      ['split', '', 'split divide dela teil'],
      ['join merge', '', 'join merge förena slå verbind zusammen'],
      ['align', '', 'align rikta ausricht'],
      ['extend', '', 'extend lengthen raise förläng höj verlänger erhöh'],
      ['rename', '', 'rename byt umbenenn'],
      ['column columns', '', 'column kolumn spalte'],
      ['rows row', '', 'row rad zeile'],
      ['replace', '', 'replace ersätt ersetz'],
      ['clip cut', 'opening', 'clip cut kapa skär schneid'],
    ].map((x) => /** @type {[string, string, string]} */ (x));
    /** Words that ask for nothing. */
    const SMALL = new Set('a an the of to in on at for and or with from by as i på till för och eller med från av en ett den det de att om bort upp ner ut der die das den dem ein eine einen und oder mit von zu zum zur im in auf für an'.split(' '));
    const list = (s) => s.split(' ').filter(Boolean);
    const STEMS = THINGS.flatMap(([own, near, stems]) => list(stems).map((stem) => ({ stem, own: list(own), near: list(near) }))).sort((a, b) => b.stem.length - a.stem.length);
    /** What may stand between and after the parts of a word: an ending, or the letter that joins two. */
    const ENDING = /^(s|es|n|en|ens|ns|t|et|ets|er|ern|ers|ar|or|na|arna|erna|orna|a|e|ed|ing|ings|ung|ungen|r|ra|d|y|ies|ity|ities)?$/;
    const low = (/** @type {any} */ s) => String(s === null || s === undefined ? '' : s).toLocaleLowerCase('sv');
    const wordsOf = (/** @type {any} */ s) => low(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    /** A plural and its singular as one. @param {string} w */
    const bare = (w) => (w.length > 3 ? w.replace(/(?<=[a-z]{2})ies$/, 'y').replace(/(?<=[a-z]{3})s$/, '') : w);

    /** The things a word names: its parts when all of it is parts and endings, else none. @param {string} word */
    function thingsIn(word) {
      const go = (/** @type {number} */ at, /** @type {any[]} */ found) => {
        if (at >= word.length) return found;
        for (const x of STEMS) {
          if (!word.startsWith(x.stem, at)) continue;
          const end = at + x.stem.length;
          // The longest ending first left out: a joined word goes on with its next part as soon as there is one.
          for (let to = end; to <= Math.min(word.length, end + 5); to++) {
            if (!ENDING.test(word.slice(end, to)) || (x.stem.length < 4 && word.slice(end, to) === 'e')) continue;
            const got = go(to, found.concat([x])); if (got) return got;
          }
        }
        return null;
      };
      return go(0, []) || [];
    }
    /** The terms of a text: each a word of it, or a part of one, with the words of the names that stand for it. @param {string} text */
    function termsOf(text) {
      const words = wordsOf(text); const telling = words.filter((w) => !SMALL.has(w));
      return (telling.length ? telling : words).flatMap((word) => {
        const things = thingsIn(word);
        if (things.length > 1) return things.map((x) => ({ word: x.stem, own: x.own, near: x.near }));
        return [{ word: bare(word), own: things.length ? things[0].own : [], near: things.length ? things[0].near : [] }];
      });
    }
    /**
     * @typedef {{name: string, title: string, about?: string, args?: string[], said?: string}} Row
     *   name: the address; title: as it is shown; about: all that is told of it, title and all; args: its arguments' names; said: how the app words it
     */
    /** A row read once: its words by where they stand. @param {Row} r */
    function read(r) {
      const own = wordsOf(String(r.name).replace(/^[a-z]+\./, '').replace(/_/g, ' '));
      return { name: own.map(bare), all: low(r.name + ' ' + r.name.replace(/_/g, ' ')), title: wordsOf(r.title).map(bare), args: (r.args || []).flatMap((x) => wordsOf(x.replace(/_/g, ' '))).map(bare), about: wordsOf(r.about).map(bare), said: wordsOf(r.said).map(bare), text: low([r.name.replace(/_/g, ' '), r.title, r.about, r.said, (r.args || []).join(' ')].join(' ')) };
    }
    /** How well a term is met by a row, 0 for not at all. @param {{word: string, own: string[], near: string[]}} term @param {ReturnType<typeof read>} x */
    function met(term, x) {
      const own = term.own.flatMap((w) => w.split('_')).map(bare); const near = term.near.flatMap((w) => w.split('_')).map(bare); const is = (/** @type {string} */ w) => w === term.word || own.includes(w);
      if (x.name.some(is)) return 10;
      if (x.name.some((w) => near.includes(w))) return 7;
      if (term.word.length > 2 && x.all.includes(term.word)) return 7;
      if (x.title.some(is) || x.said.some(is)) return 5;
      if (x.args.some(is)) return 4;
      if (x.title.concat(x.said).some((w) => term.word.length > 3 && w.includes(term.word))) return 4;
      if (x.about.some(is)) return 2;
      return x.text.includes(term.word) ? 1 : 0;
    }
    /**
     * The rows that meet a text, the best first: those with every word, or those with the most of them (partly).
     * @template {Row} R @param {string} text @param {R[]} rows @param {{most?: number}} [o] most: how many when no row has every word @returns {{hits: R[], partly: boolean}}
     */
    function search(text, rows, o = {}) {
      const terms = termsOf(text); if (!terms.length) return { hits: [], partly: false };
      const told = rows.map((row, i) => {
        const x = read(row); const points = terms.map((term) => met(term, x)); const got = points.filter(Boolean).length;
        // The words of its name that nobody asked for count a little against it: create_wall before create_wall_framing.
        const spare = x.name.filter((w) => !terms.some((term) => term.word === w || term.own.concat(term.near).some((k) => k.split('_').map(bare).includes(w)))).length;
        return { row, i, got, score: points.reduce((a, b) => a + b, 0) - spare };
      });
      const top = Math.max(0, ...told.map((x) => x.got)); if (!top) return { hits: [], partly: false };
      const partly = top < terms.length; const hits = told.filter((x) => x.got === top).sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.row);
      return { hits: partly ? hits.slice(0, o.most || 20) : hits, partly };
    }
    /** The operation that does something to any element, by what its name begins with: what is meant by one that does not exist, such as move_wall. @type {Array<[RegExp, string[]]>} */
    const ANY = [[/^(create|add|make|new|insert|place|skapa|erstelle)$/, ['create_element']], [/^(delete|remove|erase)$/, ['delete_elements']], [/^(move|rotate|turn|place)$/, ['transform_elements', 'edit_element']], [/^(edit|change|modify|update|resize|rename|set|raise|lower)$/, ['edit_element']]];
    /**
     * The operations nearest to a name that none has (P-3030), the nearest first: one with the same words in another number or order, those named for
     * the thing, and the one that does it to any element. @param {string} name @param {Row[]} rows @param {number} [most] @returns {string[]} their addresses
     */
    function near(name, rows, most = 3) {
      const asked = wordsOf(String(name).slice(0, 80).replace(/^[a-z]+\./, '').replace(/_/g, ' ')).map(bare); if (!asked.length) return [];
      const read_ = rows.map((row) => ({ row, own: wordsOf(String(row.name).replace(/^[a-z]+\./, '').replace(/_/g, ' ')).map(bare) }));
      const same = read_.filter((x) => x.own.length === asked.length && x.own.every((w) => asked.includes(w))).map((x) => x.row.name);
      const { hits } = search(asked.join(' '), rows, { most: 10 });
      // Named for the thing itself, not only for what is done to it.
      const things = termsOf(asked.slice(1).join(' ')); const named = hits.filter((r) => { const x = read(r); return things.length && things.every((term) => met(term, x) >= 7); }).map((r) => r.name);
      const any = (ANY.find(([re]) => re.test(asked[0])) || [null, []])[1].flatMap((id) => rows.filter((r) => String(r.name).replace(/^[a-z]+\./, '') === id).map((r) => r.name));
      const makes = (/** @type {string} */ n) => /^([a-z]+\.)?(create|add|append|insert)_/.test(n); const change = any.some((n) => /edit_element$/.test(n)) && any.length === 1;
      // What makes a thing of its own goes before the one that makes any element; what moves or takes away any element goes before those of one kind.
      const list = makes(asked[0] + '_') || any.some(makes) ? named.filter(makes).concat(named.some(makes) ? [] : any) : change ? named.filter((n) => /\bedit_/.test(n)).slice(0, 2).concat(any) : any.concat(named.filter((n) => !makes(n)));
      const sure = same.concat(list);
      // Else those that have every word in their name or title; a word found somewhere in a description is no likeness.
      const words = termsOf(asked.join(' ')); const like = () => hits.filter((r) => { const x = read(r); return words.length && words.every((term) => met(term, x) >= 4); }).map((r) => r.name);
      return Array.from(new Set(sure.length ? sure : like())).slice(0, most);
    }
    /** The operations that take all the fields given, the one with the fewest others first. @param {string[]} fields @param {Row[]} rows @param {number} [most] @returns {string[]} */
    const taking = (fields, rows, most = 3) => (fields.length ? rows.filter((r) => fields.every((f) => (r.args || []).includes(f))).sort((a, b) => (a.args || []).length - (b.args || []).length).slice(0, most).map((r) => r.name) : []);
    return { search, termsOf, near, taking };
  });
})();
