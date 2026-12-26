// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a dataset would bring along if it left the app, all of it: not only the columns of the main table but running text,
 * side tables (graph edges, model properties), original files, pictures with their positions, comments and authors in the
 * metadata. inspect() lists it with the choices that make sense, copy() applies the choices to a copy. The dataset itself
 * is never changed. In an IFC model the file is the model, so the review looks inside it (people, addresses, owner history,
 * the header, actors and free text) and IfcOpenShell in the app's Python cleans the copy's file, from which its tables are built
 * anew; without Python running the choice is to keep or to stop. A pseudonymised copy holds no change log, because the log can hold the original values, and it is
 * vacuumed, because SQLite otherwise keeps old values in free pages of the file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/share-scan', ['data/datasets', 'data/rules', 'data/exif', 'data/kinds', 'data/file-marks', 'data/word-files', 'data/personal-texts'], (datasets, rules, exif, kinds, fileMarks, wordFiles, personal) => {
    const { withoutNames, scratchEngine, maskText, personalTexts, withGuess, numberedNames } = personal;
    const PHONE_NAME = /telefon|mobil(?!itet)|phone|puhelin|s[ií]mi|^tlf$|\btel\b|^gsm$|farsimi|handy|rufnummer|fernsprech/i;
    /** Columns that by their name hold who someone is: observers in species data, authors, who made, changed and has an issue (BCF), first and last names. */
    const PERSON_NAME = /^(recordedby|reportedby|observer|observerade|observatoer|observator|rapportor|reporter|inventerare|insamlare|fotograf|photographer|author|creationauthor|modifiedauthor|assignedto|assignee|forfattare|personnamn|firstname|lastname|fornamn|efternamn|fullname|etunimi|sukunimi|fornavn|etternavn|efternavn|godkandav|vorname|vornamen|nachname|familienname|vollername|personenname|benutzername|(verfasser|autor|bearbeiter|sachbearbeiter|ansprechpartner|beobachter|erfasser|prufer|melder)(in)?|(erstellt|geandert|gepruft|gezeichnet|bearbeitet|freigegeben|erfasst)(von|durch))$/;
    /** A column called just Namn (in the app's languages): a person's name as often as a thing's. */
    const NAME_COLUMN = /^(namn|name|names|navn|nafn|nimi|personens?namn|kontakt(person)?|contact(person)?|agare|owner|fornamnochefternamn|foroch?efternamn|vorundnachname|(eigentumer|besitzer|inhaber|bauherr)(in)?)$/;
    /** Given names common in the Nordic countries and Germany, without marks: with them two capitalised words are told from a place or a firm (K33). */
    const GIVEN = new Set(('aada aase achim adam agnes agneta agnete aino aleksi alex alexander alexandra alf alfred alice alina alva amanda anders andre andrea andreas anette angelika anita anja anke ann anna anne annegret anneli anneliese annett annette anni annika antje antonia antti ari arja armin arne aron arvid asa asbjorn asgeir astrid august axel babett barbara barbro beate bengt benjamin bent bente berit bernd bernhard bernt bettina birger birgit birgitta birgitte birte bjarne bjorn bo borje brigitte brita britt camilla carin carina carl carolin caroline carsten cecilia charlotte christa christel christer christian christiane christina christine christoph claes clara claudia claus clemens conny corinna cornelia dag dagny daniel daniela david detlef diana dieter dietmar dietrich dirk dominik doris dorothea ebba eberhard eckhard edeltraud edith edvard egil einar eino eirik elena elfriede eli elias elin elina elisabet elisabeth elke ella ellen elmar elsa else emelie emil emilia emily emma erich erik erika erkki ernst erwin ester eugen eva evelina fabian felix filip finja finn flemming florian frank franz franziska fredrik frida friedrich fritz frode gabi gabriel gabriele geir georg gerald gerd gerhard gertrud gisela gitte goran gosta gottfried gregor grete gudmundur gudrun gudula gun gunilla gunnar gunter gunther gunvor gustaf gustav hakan halvor hanna hannah hanne hannelore hannu hans hansjurgen harald harri hartmut heidi heike heikki heiko heiner heinrich heinz helen helena helene helga helge helle helmut henning henrik henrike henry herbert hermann hilde hildegard hilma holger horst hubert hugo ida ilkka ilona ilse imke ines inga inge ingeborg ingegerd inger ingrid ingvar irene iris irmgard isabel isabella isak ivar jaakko jacob jakob jan jana jane janne jannik jari jarl jenny jens jesper jesse jessica joachim joakim jochen joel johan johanna johannes john johnny jon jonas jonathan jorg jorgen jorma josef josefin josefine joseph jouni juha juhani jukka julia julian julius jurgen jussi jutta jytte kaare kai kaisa kalevi kalle kare karen kari karin karl karlheinz karolina karsten kasper katarina katharina katharine kathrin katja katri katrin kenneth kent kerstin kerttu kevin kim kirsi kirsten kirsti kjell klara klas klaus knut konrad kristian kristiina kristin kristina kristine kristoffer kurt lars lasse laura lauri lea leena leif lena lennart leo leon leonie liam lieselotte lilian lilly lina linda line linnea linus lisa lisbeth liselott liv lone lorenz lothar lotta louise lovisa lucas ludvig ludwig luisa lukas lutz maarit madeleine magdalena magne magnus maj maja malin manfred manuel manuela marcel marco mareike margareta margaretha margit margot margret margrethe maria marianne marie marika marion marit marita marius marja marjatta mark markku marko markus marlene marlies martin martina martti mary mathias mathilde matias mats matthias matti mattias maud max maximilian melanie merete merja mette mia michael michaela mika mikael mikko minna mira miriam mirko moa mogens mohammed mona monica monika moritz morten nadine nadja nanna natalie nele nicklas nico nicole niels niklas nils nina noah noel noora norbert ola olaf olav ole oliver olivia olof olov ortwin oscar oskar otmar otto outi paivi pal par patric patrik paul paula pauli peder pekka per pernilla pernille peter petra petri petter philipp pia pirjo poul preben ragnar ragnhild raija raimo rainer ralf ralph rasmus rebecka reidar reidun reiner reinhard reinhold renate riitta rikard ritva robert robin roger roland rolf ronny rosemarie roswitha roy ruben rudiger rudolf runa rune ruth saara sabine sabrina sami samuel sandra sanna sara sari sascha satu sebastian seppo siegbert siegfried signe sigrid sigrun sigurd sigurdur silje silke silvia simon simone sirpa siv sofia sofie solveig sonja soren stefan stefanie steffen steffi steinar stellan sten stephan stephanie stig stina stine sture sune susann susanna susanne svante svein sven svend svenja sverre sybille tabea tanja tapio tarja teemu terje thea theodor theresa therese thilo thomas thor thorben thorsten tiina tilda tim timo tina tobias tom tomas tommy tone tor tora torbjorn tord tore torgny torill torsten tove traudl trine trond trygve tuula tuva udo ulf ulla ulrich ulrik ulrika ulrike unni urban urpo ursula uta ute uwe vagn vanessa vera verena veronica victor victoria vidar viggo viktor viktoria ville vilma vivi volker volkmar waldemar walter waltraud wenche werner wiebke wilfried wilhelm william wilma winfried wolf wolfgang wolfram yngve yvonne').split(' '));
    /** Two to four words with capitals, with von and af between them, or the family name first: Anna Lind, Bo af Ek, Lind, Anna. */
    const FULL_NAME = /^\p{Lu}[\p{L}'’.-]*,?(?:\s+(?:\p{Lu}[\p{L}'’.-]*|a[fv]|von|van|de[rn]?|la)){0,2}\s+\p{Lu}[\p{L}'’-]+$/u;
    /** A German place that holds a given name: Am Tor, Zur Katharina. Kept narrow, since Alter, Neue and Im are also family names; with a comma it is a family name: Zur Linden, Anna. */
    const PLACE = /^(?:am|beim|vom|zum|zur) [^,]+$/i;
    /** How the values of a column look like people's names: the shares that are written as one and that hold a common given name. @param {string[]} values @returns {{full: number, given: number}} */
    function nameShares(values) {
      const list = values.map((v) => String(v).trim()).filter(Boolean);
      if (!list.length) return { full: 0, given: 0 };
      const share = (fn) => list.filter(fn).length / list.length;
      return { full: share((v) => v.length <= 60 && FULL_NAME.test(v) && !PLACE.test(v)), given: share((v) => v.length <= 60 && !PLACE.test(v) && v.split(/[\s,-]+/).some((w) => /^\p{Lu}/u.test(w) && GIVEN.has(plain(w)))) };
    }
    const plain = (/** @type {string} */ s) => String(s).toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').normalize('NFKD').replace(/[^a-z]/g, '');
    const FILES = '_files';
    /** What a model's checks kept (data/clash-store, data/approvals), which has a part of its own: the names of those who approved, their reasons and elements' names. */
    const CLASHES = ['_clash_checks', '_clash_found', '_clash_parts', '_clash_approved', '_approved'];
    /** The two tables with approvals: every check's, and the clashes' own in a file from before (data/approvals moves them in). */
    const APPROVED = ['_approved', '_clash_approved'];
    /** The files of the model's diary (data/log-files), which have a part of their own. */ const LOG_FILES = '_logbook_files';
    /** Tables with their own part, or without free text. */
    const NOT_SCANNED = new Set(['data', '_columns', '_meta', '_log', FILES, '_layout', '_comments', '_clash_tests', LOG_FILES, ...CLASHES]);
    /** An IFC5 model's layers say what its files say, so they stay or go with the originals (data/ifcx-store). */
    const layered = (meta) => !!(meta && meta.kind === 'ifcx');
    const layerStore = () => D.ensure(['ifcx'], () => D.require('data/ifcx-store'));
    const POSITION_COLUMNS = ['lon', 'lat', 'altitud'];
    /** The column of a raster's table that holds its files' Copyright text, which is also the raster's attribution (data/raster). */
    const CREDIT_COLUMN = 'kalla';
    /** What the review finds inside an IFC model, in the order the dialog shows it (ifcParts). */
    const IFC_PARTS = ['persons', 'organizations', 'owner', 'header', 'actors', 'consumption', 'text'];
    /** The tables of an IFC model that are built from its file. */
    const IFC_TABLES = new Set(['_properties', '_quantities', '_entities']);
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const number = (res) => (res[0] && res[0].values[0] ? Number(res[0].values[0][0]) || 0 : 0);

    async function tablesIn(engine) {
      const r = await engine.exec("select name from sqlite_master where type = 'table'");
      return r[0] ? r[0].values.map((row) => String(row[0])) : [];
    }
    async function textColumnsOf(engine, table) {
      const r = await engine.exec(`pragma table_info(${q(table)})`);
      return (r[0] ? r[0].values : []).filter((row) => /text|char|clob|^$/i.test(String(row[2] || ''))).map((row) => String(row[1]));
    }

    /**
     * Columns that look like personal data as a whole. Collected rows also say who collected them and where.
     * @param {string} id @returns {Promise<Array<{column: string, kind: string, detail?: string}>>}
     */
    async function columnFindings(id) {
      const out = [];
      const columns = await datasets.columns(id);
      const seen = (name) => out.some((f) => f.column === name);
      for (const r of await rules.suggest(id)) {
        if (r.type === 'identifier' && !seen(r.column)) out.push({ column: r.column, kind: 'identifier', detail: r.kind });
        else if (r.type === 'format' && r.format === 'email' && !seen(r.column)) out.push({ column: r.column, kind: 'email' });
      }
      for (const c of columns) {
        if (c.type === 'text' && PHONE_NAME.test(c.name) && !seen(c.name)) out.push({ column: c.name, kind: 'phone' });
        else if (c.type === 'text' && PERSON_NAME.test(String(c.name).toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '')) && !seen(c.name)) out.push({ column: c.name, kind: 'person' });
      }
      const handle = await datasets.ensureOpen(id);
      // Numbers kept as numbers: by the column's name, and by the values alone when every one of at least five is a German tax number. The check
      // digit of the Steuernummer fits up to four in ten numbers taken at random, so without the name it is told as a guess.
      for (const c of columns) {
        if (seen(c.name) || !['text', 'integer', 'number'].includes(c.type)) continue;
        if (c.type !== 'text' && rules.ID_NAME.test(c.name)) { const kind = await rules.likelyIdKind(id, c.name); if (kind) { out.push({ column: c.name, kind: 'identifier', detail: kind }); continue; } }
        const v = `cast(${q(c.name)} as text)`; const r = await handle.engine.exec(`select count(distinct ${v}), min(${v} regexp '^([0-9]{10,11}|[0-9]{13})$' and not dm_valid_id(${v}, 'se_orgnr')), min(dm_valid_id(${v}, 'de_idnr')), min(dm_valid_id(${v}, 'de_stnr')) from (select ${q(c.name)} from data where ${q(c.name)} is not null limit 2000)`);
        const [n, plainDigits, idnr, stnr] = r[0] ? r[0].values[0].map(Number) : [0];
        if (n >= 5 && plainDigits && (idnr || stnr)) out.push({ column: c.name, kind: idnr ? 'identifier' : 'identifier.maybe', detail: idnr ? 'de_idnr' : 'de_stnr' });
      }
      // A column whose values are written as first and last names, whatever it is called, and one called Namn in a table: a name there can be a thing's too, so when the values do not say it is named and kept (K33).
      const table = !handle.meta.kind || handle.meta.kind === 'table';
      for (const c of columns) {
        if (c.type !== 'text' || seen(c.name)) continue;
        const r = await handle.engine.exec(`select distinct cast(${q(c.name)} as text) from data where ${q(c.name)} is not null and trim(cast(${q(c.name)} as text)) != '' limit 300`);
        const values = r[0] ? r[0].values.map((x) => String(x[0])) : [];
        const like = nameShares(values); const called = NAME_COLUMN.test(plain(c.name));
        if (like.given >= 0.25 && (like.full >= 0.6 || called)) out.push({ column: c.name, kind: 'person' });
        else if (called && table && values.length) out.push({ column: c.name, kind: 'person.maybe', detail: like.full >= 0.6 ? 'full' : '' });
      }
      if (handle.meta.field) {
        const positions = handle.meta.field.form && handle.meta.field.form.positionColumns ? Object.values(handle.meta.field.form.positionColumns) : ['lat', 'lon'];
        for (const c of columns) {
          if (c.name === 'insamlad_av' && !seen(c.name)) out.push({ column: c.name, kind: 'collector' });
          else if (positions.includes(c.name) && !seen(c.name)) out.push({ column: c.name, kind: 'position' });
        }
      }
      return out;
    }

    /** The different texts of a column, at most 2000, for the review to tell whom it has not seen before. @param {string} id @param {string} column @returns {Promise<string[]>} */
    async function columnValues(id, column) {
      const name = '"' + String(column).replace(/"/g, '""') + '"';
      const r = await (await datasets.ensureOpen(id)).engine.exec(`select distinct cast(${name} as text) from data where ${name} is not null limit 2000`);
      return (r[0] ? r[0].values : []).map((x) => String(x[0]));
    }
    /** What an IFC model's file holds of people (data/ifc-step-client personal), or null for another dataset. @param {string} id */
    async function peopleOf(id) {
      const file = await D.require('data/model').original(id).catch(() => null);
      return file && file.bytes ? D.require('data/ifc-step').personal(file.bytes) : null;
    }

    /** The choices a column finding offers, and the one to start from: every column that points out a person, an address or a number to reach them by too (P-2383), starts on codes; only one that may just as well name things is kept. */
    function columnChoices(finding) {
      if (finding.kind === 'position') return { choices: ['keep', 'drop'], start: 'keep' };
      return { choices: ['keep', 'hash', 'drop'], start: finding.kind === 'person.maybe' && finding.detail !== 'full' ? 'keep' : 'hash' };
    }

    /**
     * Everything that would follow the dataset out of the app.
     * @param {string} id @param {{words?: boolean, model?: {id: string, bytes: Uint8Array}}} [o] model: the file that goes in the place of the model's own; words: the dataset goes to outsiders, so its Word files are a part of their own (data/word-files, P-1708)
     * @returns {Promise<{columns: any[], parts: Array<{id: string, kind: string, count: number, column?: string, table?: string, names?: string[], choices: string[], start: string, marks?: any}>}>} marks: what the files hold beside their text (data/file-marks)
     */
    async function inspect(id, o = {}) {
      const handle = await datasets.ensureOpen(id);
      const engine = handle.engine;
      // In an IFC model the tables show what the file holds: the file is what is reviewed, and cleaning it cleans them (ifcParts).
      const ifc = await ifcOriginal(handle);
      const derived = new Set(ifc ? D.require('data/model').IFC_COLUMNS.map((c) => c.name) : []);
      const columns = (await columnFindings(id)).filter((f) => !derived.has(f.column));
      const parts = [];
      const flagged = new Set(columns.map((f) => f.column));
      for (const c of handle.columns) {
        if (c.type !== 'text' || flagged.has(c.name) || derived.has(c.name)) continue;
        const n = number(await engine.exec(`select count(*) from data where dm_has_personal(${q(c.name)}) = 1`));
        if (n) parts.push({ id: 'text:' + c.name, kind: 'text', column: c.name, count: n, guess: number(await engine.exec(`select count(*) from data where dm_personal_guess(${q(c.name)}) = 1`)), choices: ['keep', 'mask', 'drop'], start: 'mask' });
      }
      // A raster's attribution is its files' Copyright text, as their column `kalla` is (data/raster), and follows the choice for that
      // column. When only the attribution holds personal data (the column was edited since), it gets a choice of its own.
      const credit = handle.meta.raster && typeof handle.meta.raster.attribution === 'string' ? handle.meta.raster.attribution : '';
      if (credit && !flagged.has(CREDIT_COLUMN) && !parts.some((p) => p.column === CREDIT_COLUMN) && number(await engine.exec('select dm_has_personal(?)', [credit]))) {
        parts.push({ id: 'attribution', kind: 'attribution', count: 1, names: [credit], choices: ['mask', 'keep'], start: 'mask' });
      }
      const tables = await tablesIn(engine);
      const own = layered(handle.meta) ? (await layerStore()).TABLES : [];
      for (const table of tables) {
        if (NOT_SCANNED.has(table) || own.includes(table) || (ifc && IFC_TABLES.has(table))) continue;
        const cols = await textColumnsOf(engine, table);
        if (!cols.length) continue;
        const hit = cols.map((c) => `dm_has_personal(${q(c)}) = 1`).join(' or ');
        const n = number(await engine.exec(`select count(*) from ${q(table)} where ${hit}`));
        if (n) parts.push({ id: 'side:' + table, kind: 'side', table, count: n, guess: number(await engine.exec(`select count(*) from ${q(table)} where ${cols.map((c) => `dm_personal_guess(${q(c)}) = 1`).join(' or ')}`)), choices: ['keep', 'mask', 'remove'], start: 'mask' });
      }
      // The names of the files that go along, and what the pictures say of who took them and with what.
      if (tables.includes(FILES)) {
        const named = await engine.exec(`select distinct name from ${FILES} where dm_has_personal(name) = 1 order by name`);
        const names = named[0] ? named[0].values.map((row) => String(row[0])) : [];
        if (names.length) parts.push({ id: 'filenames', kind: 'filenames', count: names.length, names: names.slice(0, 5), choices: ['mask', 'keep'], start: 'mask' });
        const camera = await cameraIn(engine);
        if (camera.count) parts.push({ id: 'camera', kind: camera.who.length ? 'camera' : 'camera.unnamed', count: camera.count, names: camera.who.slice(0, 5), choices: ['remove', 'keep'], start: 'remove' });
      }
      if (kinds.of(handle.meta).files === 'pictures') {
        const names = handle.columns.map((c) => c.name);
        if (names.includes('lon')) {
          const n = number(await engine.exec('select count(*) from data where lon is not null'));
          if (n) parts.push({ id: 'positions', kind: 'positions', count: n, choices: ['keep', 'remove'], start: 'remove' });
        }
        const pictures = tables.includes(FILES) ? number(await engine.exec(`select count(distinct name) from ${FILES}`)) : 0;
        if (pictures) parts.push({ id: 'pictures', kind: 'pictures', count: pictures, choices: ['keep', 'remove'], start: 'keep' });
      } else if (tables.includes(FILES) && !ifc) {
        // The originals in every role a plan delivery gives them (data/dataset-files ORIGINAL_KINDS), not only 'original'.
        const kindsIn = D.require('data/dataset-files').ORIGINAL_KINDS.concat(D.require('data/dataset-files').CHANGED).map((k) => `'${k}'`).join(', ');
        const r = await engine.exec(`select distinct name from ${FILES} where kind in (${kindsIn}, '${D.require('data/dataset-files').ARCHIVE}')`);
        const names = r[0] ? r[0].values.map((row) => String(row[0])) : [];
        // A raster's TIFF files can carry tags that name a person (data/raster keeps only which tags they are): those files are
        // named first, with their tags.
        const tagged = new Map(((handle.meta.raster && Array.isArray(handle.meta.raster.files)) ? handle.meta.raster.files : [])
          .filter((f) => f && f.kept === 'original' && f.tags && Array.isArray(f.tags.personal) && f.tags.personal.length).map((f) => [String(f.name), f.tags.personal.map(String)]));
        const shown = names.filter((n) => tagged.has(n)).concat(names.filter((n) => !tagged.has(n))).slice(0, 5).map((n) => (tagged.has(n) ? `${n} (${tagged.get(n).join(', ')})` : n));
        // A cleaned table beside the untouched original would be no protection at all.
        if (names.length) parts.push({ id: 'originals', kind: 'originals', count: names.length, names: shown, choices: ['keep', 'remove'], start: columns.length || parts.length || names.some((n) => tagged.has(n)) || (own.length && await (await layerStore()).personal(engine)) ? 'remove' : 'keep', marks: await marksIn(engine, kindsIn, !!o.words) });
        // BCF topics whose file holds pictures (a placed photo, snapshots): the pictures can show people, and taking them out takes
        // the file out of the copy, as for an image collection.
        const bcf = handle.meta.source && handle.meta.source.format === 'bcf' && handle.meta.source.bcf ? Number(handle.meta.source.bcf.pictures) || 0 : 0;
        if (names.length && bcf) parts.push({ id: 'pictures', kind: 'pictures', count: bcf, choices: ['keep', 'remove'], start: 'keep' });
      }
      const words = o.words ? await wordFiles.look(engine) : null; if (words) parts.push({ id: 'words', kind: 'words', count: words.n, choices: ['clean', 'asis'], start: 'clean', words });
      if (tables.includes('_comments')) {
        const r = await engine.exec('select count(*), group_concat(distinct author), sum(dm_has_personal(text)) from _comments');
        const row = r[0] ? r[0].values[0] : [0, '', 0];
        if (Number(row[0])) parts.push({ id: 'comments', kind: 'comments', count: Number(row[0]), names: String(row[1] || '').split(',').filter(Boolean).slice(0, 5), choices: ['keep', 'remove'], start: Number(row[2]) ? 'remove' : 'keep' });
      }
      const given = APPROVED.filter((x) => tables.includes(x));
      if (given.length) {
        const r = await engine.exec(given.map((x) => `select vem, count(*) from ${x} where vem != '' group by vem`).join(' union all '));
        const named = r[0] ? r[0].values : [];
        if (named.length) parts.push({ id: 'clashes', kind: 'clashes', count: named.reduce((n, x) => n + Number(x[1]), 0), names: Array.from(new Set(named.map((x) => String(x[0])))).slice(0, 5), choices: ['keep', 'hash', 'remove'], start: 'hash' });
      }
      const authors = Array.from(new Set((handle.meta.documents || []).map((d) => d.author).filter(Boolean)));
      if (authors.length) parts.push({ id: 'authors', kind: 'authors', count: authors.length, names: authors.slice(0, 5), choices: ['keep', 'remove'], start: 'remove' });
      // Who has drawn the model's sheets and answers for them (data/title-block): they stand on the sheets because the person wrote them there.
      const signers = [...new Set([((handle.meta.drawings || {}).block || {}).drawn, ((handle.meta.drawings || {}).block || {}).responsible].filter(Boolean).map(String))];
      if (signers.length) parts.push({ id: 'signers', kind: 'signers', count: signers.length, names: signers, choices: ['keep', 'remove'], start: 'keep' });
      // The builder of a climate declaration, kept with the model only when the person asked for it (analysis/climate-declaration).
      const builder = handle.meta.builder;
      if (builder) parts.push({ id: 'builder', kind: 'builder', count: 1, names: [builder.name].filter(Boolean), choices: ['remove', 'keep'], start: 'remove' });
      // The person's reasons that a climate figure is right (analysis/climate-kept): those with personal data in them.
      const reasons = await personalReasons(engine); if (reasons.length) parts.push({ id: 'reasons', kind: 'reasons', count: reasons.length, choices: ['remove', 'keep'], start: 'remove' });
      // The name of the file it came from, and the dataset's own name, follow in the package's list.
      const source = handle.meta.source || {};
      const labels = Array.from(new Set([handle.meta.name, source.fileName, source.name, handle.meta.description].concat(handle.columns.flatMap((c) => [c.label, c.description])).filter((x) => typeof x === 'string' && x)));
      const flags = labels.length ? await engine.exec('select dm_has_personal(value) from json_each(?)', [JSON.stringify(labels)]) : null;
      const named = labels.filter((_x, i) => flags && flags[0] && Number(flags[0].values[i][0]));
      if (named.length) parts.push({ id: 'filename', kind: 'filename', count: 1, names: named.slice(0, 2).map((x) => (x.length > 80 ? x.slice(0, 79) + '…' : x)), choices: ['mask', 'keep'], start: 'mask' });
      if (ifc) parts.push(...(await ifcParts(handle, ifc, o.model && o.model.id === id ? o.model.bytes : null)));
      // The pictures of a model's surfaces (data/model-surfaces) lie beside its file and go with the copy.
      if (handle.meta.kind === 'model' && tables.includes(FILES)) {
        const r = await engine.exec(`select name from ${FILES} where kind = 'texture' order by name`);
        const names = r[0] ? r[0].values.map((row) => String(row[0])) : [];
        if (names.length) parts.push({ id: 'surfaces', kind: 'surfaces', count: names.length, names: names.slice(0, 5), choices: ['keep', 'remove'], start: 'keep' });
      }
      if (tables.includes(LOG_FILES)) {
        // A receipt or a protocol says who signed it, which its name seldom tells: those whose name does are named first, and then the start is to leave them out.
        const r = await engine.exec(`select namn, dm_has_personal(namn) as p from ${LOG_FILES} order by p desc, namn`); const rows = r[0] ? r[0].values : [];
        if (rows.length) parts.push({ id: 'logbookfiles', kind: 'logbookfiles', count: rows.length, names: rows.slice(0, 5).map((x) => String(x[0])), choices: ['keep', 'remove'], start: rows.some((x) => Number(x[1])) ? 'remove' : 'keep' });
      }
      const form = ifc ? await formAttached(handle) : null;
      if (form) {
        const named = form.named || parts.some((p) => p.kind.startsWith('ifc.'));
        parts.push({ id: 'attached', kind: named ? 'attached.named' : 'attached', count: form.names.length, names: form.names.slice(0, 5), choices: ['keep', 'remove'], start: named ? 'remove' : 'keep' });
      }
      return { columns, parts };
    }

    /** The findings of analysis/climate-doubt whose answer, free text, has personal data in it. @param {any} engine @returns {Promise<string[]>} */
    async function personalReasons(engine) {
      const right = Object.entries(climateValues(await engine.exec(CLIMATE_VALUES)).right || {}); const out = [];
      for (const [k, x] of right) if (Number((await engine.exec('select dm_has_personal(?)', [String((x && x.reason) || '')]))[0].values[0][0])) out.push(k);
      return out;
    }
    const CLIMATE_VALUES = "select value from _meta where key = 'climateValues'";
    /** @param {any} got @returns {any} */
    function climateValues(got) { try { const v = JSON.parse(String(got[0].values[0][0])); return v && typeof v === 'object' ? v : {}; } catch (_err) { return {}; } }

    /** Whether the app's Python runs now, so that IfcOpenShell can clean a model's copy (it starts only on the person's action). */
    function pythonRuns() {
      // Python runs only once its group 'engines' (src/boot.js) has loaded.
      if (!D.groups.loaded('engines')) return false;
      try { const state = D.require('data/python-bridge').bridge.state; return state === 'ready' || state === 'busy'; } catch (_err) { return false; }
    }
    /** The original file of an IFC model (not a DXF drawing, not a model drawn from its server): {name, size}, or null. */
    async function ifcOriginal(handle) {
      const meta = handle.meta || {};
      if (meta.kind !== 'model' || (meta.model && meta.model.format === 'dxf')) return null;
      if (!(await tablesIn(handle.engine)).includes(FILES)) return null;
      const r = await handle.engine.exec(`select name, size from ${FILES} where kind = 'original' order by name limit 1`);
      const row = r[0] && r[0].values[0];
      return row ? { name: String(row[0]), size: Number(row[1]) || 0 } : null;
    }
    /** The attachments that are the file a model was read from: its ifcXML or ifcJSON file, or its IFCX files. @param {any} from the model's `converted` */
    async function formNames(engine, from) {
      if (!from || !/^ifc(xml|json|x)$/.test(from.from)) return [];
      const r = await engine.exec(`select name from ${FILES} where kind = 'bilaga' and ${from.from === 'ifcx' ? "lower(name) like '%.ifcx'" : 'name = ?'} order by name`, from.from === 'ifcx' ? [] : [String(from.file)]);
      return r[0] ? r[0].values.map((row) => String(row[0])) : [];
    }
    /**
     * Those files' names, and whether one of them names people or holds personal data. They are not cleaned with the model's IFC file,
     * so they go as they are or stay (P-431).
     */
    async function formAttached(handle) {
      const names = await formNames(handle.engine, handle.meta.model && handle.meta.model.converted);
      const PIECE = 1 << 20; let named = false;
      for (const name of names) {
        if (named) break;
        const r = await handle.engine.exec(`select bytes from ${FILES} where kind = 'bilaga' and name = ? limit 1`, [name]);
        const bytes = r[0] && r[0].values[0] ? r[0].values[0][0] : new Uint8Array(0);
        // In pieces that overlap, so that nothing on a border is missed.
        for (let at = 0; at < bytes.length && !named; at += PIECE) {
          const text = new TextDecoder().decode(bytes.subarray(Math.max(0, at - 300), at + PIECE));
          named = /((family|given)name|"author)"?\s*[:=]\s*"[^"]/i.test(text) || /<(\w+:)?author>\s*[^<\s]/i.test(text) || !!number(await handle.engine.exec('select dm_has_personal(?)', [text]));
        }
      }
      return names.length ? { names, named } : null;
    }
    async function originalBytes(engine) {
      const r = await engine.exec(`select bytes from ${FILES} where kind = 'original' order by name limit 1`);
      return r[0] && r[0].values[0] ? r[0].values[0][0] : null;
    }
    /**
     * What an IFC file holds that can be personal data (data/ifc-step `personal`), with the free texts confirmed by the app's own
     * detectors on the given engine (dm_has_personal), and the pieces they recognise (dm_personal_matches) for IfcOpenShell.
     * @param {any} engine @param {Uint8Array} bytes @returns {Promise<{raw: any, texts: string[], matches: string[]}>}
     */
    async function ifcScan(engine, bytes) {
      const raw = await D.require('data/ifc-step').personal(bytes);
      return Object.assign({ raw }, await piecesIn(engine, raw.texts));
    }
    /** The texts among those given that hold personal data, and the pieces that do. @param {any} engine @param {string[]} all @returns {Promise<{texts: string[], matches: string[], guess: number}>} guess: the texts with a number that is only guessed to be one */
    async function piecesIn(engine, all) {
      let guess = 0; const texts = []; const matches = new Set();
      for (let i = 0; i < all.length; i += 20000) {
        const r = await engine.exec('select value, dm_personal_matches(value), dm_personal_guess(value) from json_each(?) where dm_has_personal(value) = 1', [JSON.stringify(all.slice(i, i + 20000))]);
        for (const row of r[0] ? r[0].values : []) { texts.push(String(row[0])); guess += Number(row[2]); for (const m of JSON.parse(String(row[1] || '[]'))) matches.add(m); }
      }
      return { texts, matches: Array.from(matches), guess };
    }
    /** The same with no dataset at hand (data/review-memory forCheck). @param {string[]} all */
    const personalPieces = async (all) => (all.length ? piecesIn(await scratchEngine(), all) : { texts: [], matches: [], guess: 0 });
    /** The last scans, by dataset and version: a review opens often, and the file only changes with a new version. */
    const ifcScans = new Map();
    /**
     * The parts of an IFC model's review. With Python running each can be kept, pseudonymised (codes; the same value gives the same
     * code) or removed in the copy; without it only kept, and `needsPython` says why (the dialog starts Python: ui/share/review).
     * @param {any} handle @param {{name: string, size: number}} file @param {Uint8Array|null} [instead] the bytes that go in the place of the model's own file
     */
    async function ifcParts(handle, file, instead = null) {
      const key = `${handle.meta.id}|${datasets.changedAt(handle.meta)}|${file.size}`;
      let found = instead ? await ifcScan(handle.engine, instead) : ifcScans.get(key);
      if (!found) {
        const bytes = await originalBytes(handle.engine);
        if (!bytes) return [];
        found = await ifcScan(handle.engine, bytes);
        if (ifcScans.size > 8) ifcScans.clear();
        ifcScans.set(key, found);
      }
      const { raw, texts, matches, guess } = found;
      const python = pythonRuns();
      const all = ['keep', 'hash', 'remove'];
      const part = (name, count, names, start, extra) => (count ? Object.assign({ id: 'ifc:' + name, kind: 'ifc.' + name, count, names: names.filter(Boolean).slice(0, 5),
        choices: python ? all : ['keep'], start: python ? start : 'keep', withPython: { choices: all, start }, needsPython: !python, who: names }, extra || {}) : null);
      return [
        part('persons', raw.persons.length, raw.persons.map((p) => p.label), 'hash'),
        part('organizations', raw.organizations.reduce((n, o) => n + (o.addresses || 1), 0), raw.organizations.map((o) => o.label), 'remove'),
        part('owner', raw.owner.users.length, raw.owner.users.concat(raw.owner.applications), 'hash'),
        part('header', raw.header.length, raw.header, 'remove'),
        part('actors', raw.actors.length, raw.actors.map((a) => a.label), 'hash'),
        // What one home uses each year may be personal data (P-2011, P-2155): it is kept or taken out, as there is no name to write a code for.
        part('consumption', raw.consumption || 0, [], 'remove', { choices: python ? ['keep', 'remove'] : ['keep'], withPython: { choices: ['keep', 'remove'], start: 'remove' } }),
        part('text', texts.length, [], 'remove', { matches, who: matches, guess }),
      ].filter(Boolean);
    }
    /** The IFC parts to change in the copy ({persons: 'hash', ...}), or null when everything is kept. */
    function ifcScrubs(choices) {
      if (!choices) return null;
      const out = {};
      for (const k of IFC_PARTS) if (choices[k] === 'hash' || choices[k] === 'remove') out[k] = choices[k];
      return Object.keys(out).length ? out : null;
    }
    /**
     * An IFC model's file cleaned in the copy by IfcOpenShell (data/python-bridge `runIfcScrub`), before the columns are hashed or
     * dropped: the tables are built anew from the cleaned file (data/model.replaceOriginal), GlobalIds and the model's parts stay,
     * and rows chosen by rowid follow their elements. The pieces of free text come from the review, or are found again here.
     */
    async function scrubModel(engine, work, scrub) {
      if (!(await tablesIn(engine)).includes(FILES)) return;
      const r = await engine.exec(`select name, bytes from ${FILES} where kind = 'original' order by name limit 1`);
      const row = r[0] && r[0].values[0];
      if (!row || !row[1]) return;
      let matches = work.ifc && Array.isArray(work.ifc.matches) ? work.ifc.matches : null;
      if (scrub.text && !matches) matches = (await ifcScan(engine, row[1])).matches;
      const valuesOf = async (sql) => { const res = await engine.exec(sql); return res[0] ? res[0].values.map((x) => x[0]) : []; };
      const ids = work.only && work.only.length ? await valuesOf(`select id from data where rowid in (${work.only.map(Number).join(',')})`) : null;
      const given = await D.require('data/model').forPython(engine);
      const res = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcScrub(given, Object.assign({}, scrub, { matches: matches || [], salt: work.salt || '', standIns: work.standIns || {}, codes: work.codes || {} })));
      // The ids of what was added are given back through the review's own object (data/review-memory), for the next version.
      if (work.standIns && res.info && res.info.standIns) Object.assign(work.standIns, res.info.standIns);
      await D.require('data/model').replaceOriginal({ engine }, res.bytes, String(row[0]));
      if (ids) work.only = await valuesOf(`select rowid from data where id in (${ids.map(Number).join(',') || 'null'})`);
    }
    const randomSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

    /** Whether a set of choices changes anything in the copy. */
    function changes(tr) {
      if (!tr) return false;
      return !!(ifcScrubs(tr.ifc) || tr.filename || (tr.only || []).length || (tr.drop || []).length || (tr.hash || []).length || (tr.mask || []).length || Object.keys(tr.side || {}).length || tr.originals || tr.pictures || tr.positions || tr.comments || tr.clashes || tr.authors || tr.signers || tr.attribution || tr.attached || tr.surfaces || tr.logbookfiles || tr.camera || tr.filenames || tr.words);
    }

    async function metaValue(engine, key) {
      const r = await engine.exec('select value from _meta where key = ?', [key]);
      if (!r[0] || !r[0].values.length) return null;
      try { return JSON.parse(String(r[0].values[0][0])); } catch (_err) { return null; }
    }
    async function setMeta(engine, key, value) {
      await engine.run('insert or replace into _meta (key, value) values (?, ?)', [key, JSON.stringify(value)]);
    }
    /** A value of `_meta` as it is stored, for the keys kept as plain text (the kind). */
    async function rawMeta(engine, key) {
      const r = await engine.exec('select value from _meta where key = ?', [key]);
      return r[0] && r[0].values.length ? String(r[0].values[0][0]) : null;
    }

    /** What the Word and PDF files among the originals hold beside their text (data/file-marks), or null when there is nothing to tell. @param {any} engine @param {string} kindsIn @param {boolean} words whether the Word files are told of elsewhere */
    async function marksIn(engine, kindsIn, words) {
      const r = await engine.exec(`select rowid, name, size from ${FILES} where kind in (${kindsIn}) order by name`); const rows = (r[0] ? r[0].values : []).filter((x) => fileMarks.reads(String(x[1])) && !(words && wordFiles.isWord(String(x[1])))); if (!rows.length) return null;
      const got = await fileMarks.lookAll(rows.map(([id, name, size]) => ({ name: String(name), size: Number(size) || 0, read: async () => { const b = await engine.exec(`select bytes from ${FILES} where rowid = ?`, [id]); const raw = b[0] && b[0].values[0] && b[0].values[0][0]; return raw ? (raw instanceof Uint8Array ? raw : new Uint8Array(raw)) : null; } })));
      return got.comments || got.changes || got.names.length || got.unread ? got : null;
    }
    /** The pictures that hold metadata of who took them and with what (data/exif told): how many, and the names and cameras. */
    async function cameraIn(engine) {
      const ids = await engine.exec(`select rowid, name from ${FILES} where kind in ('preview', 'original')`);
      const pictures = new Set(); const who = new Set();
      for (const [rowid, name] of (ids[0] ? ids[0].values : [])) {
        const r = await engine.exec(`select substr(bytes, 1, ${exif.HEAD}) from ${FILES} where rowid = ? and hex(substr(bytes, 1, 2)) in ('FFD8', '8950', '5249')`, [rowid]);
        const head = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
        const said = head instanceof Uint8Array ? exif.told(head) : null;
        if (!said) continue;
        pictures.add(String(name)); for (const w of said.who) who.add(w);
      }
      return { count: pictures.size, who: Array.from(who) };
    }
    /** A value with every text in `names` (a Map of old to new) replaced, whole texts only. */
    function renamed(value, names) {
      if (typeof value === 'string') return names.has(value) ? names.get(value) : value;
      if (Array.isArray(value)) return value.map((v) => renamed(v, names));
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renamed(v, names)]));
      return value;
    }
    /** The files with personal data in their names get masked names in the copy, the same everywhere the names stand. */
    async function maskFileNames(engine) {
      const r = await engine.exec(`select distinct name, dm_has_personal(name) from ${FILES} order by name`);
      const all = r[0] ? r[0].values : []; const taken = new Set(all.filter((x) => !Number(x[1])).map((x) => String(x[0])));
      const names = new Map();
      for (const [old] of all.filter((x) => Number(x[1]))) {
        const plain = await maskText(String(old), engine); let name = plain;
        for (let k = 2; taken.has(name); k++) name = /\.[^.]+$/.test(plain) ? plain.replace(/(\.[^.]+)$/, (ext) => ` (${k})${ext}`) : `${plain} (${k})`;
        taken.add(name); names.set(String(old), name);
      }
      if (!names.size) return;
      const info = await engine.exec('pragma table_info(data)');
      const columns = (info[0] ? info[0].values : []).map((row) => String(row[1])).filter((c) => c === 'fil' || c === 'dokument');
      for (const [old, name] of names) {
        await engine.run(`update ${FILES} set name = ? where name = ?`, [name, old]);
        for (const c of columns) await engine.run(`update data set ${q(c)} = ? where ${q(c)} = ?`, [name, old]);
      }
      const meta = await engine.exec('select key, value from _meta');
      for (const [key, text] of (meta[0] ? meta[0].values : [])) {
        let value; try { value = JSON.parse(String(text)); } catch (_err) { if (names.has(String(text))) await engine.run('update _meta set value = ? where key = ?', [names.get(String(text)), key]); continue; }
        const next = JSON.stringify(renamed(value, names));
        if (next !== JSON.stringify(value)) await engine.run('update _meta set value = ? where key = ?', [next, key]);
      }
      if (layered({ kind: await rawMeta(engine, 'kind') })) await (await layerStore()).rename(engine, names);
    }
    /** The column that names the object of a comment, by the start of its target's key (ui/kinds/comment-block targetOf). */
    const TARGETS = { element: ['id'], node: ['id'], plan: ['objektid'], image: ['fil'], page: ['dokument', 'fil'] };
    /**
     * The comments that stay behind with what they are about: rows outside the selection (`only`) and the objects those rows are, and
     * columns that are dropped. Read before the rows are taken out. @param {any} engine @param {any} tr @returns {Promise<string[]>} their ids
     */
    async function leftComments(engine, tr) {
      const only = (tr && tr.only) || []; const drop = (tr && tr.drop) || [];
      if ((!only.length && !drop.length) || !(await tablesIn(engine)).includes('_comments')) return [];
      const info = await engine.exec('pragma table_info(data)'); const columns = (info[0] ? info[0].values : []).map((row) => String(row[1]));
      const known = await engine.exec('pragma table_info(_comments)');
      const targeted = (known[0] ? known[0].values : []).some((row) => row[1] === 'target');
      const r = await engine.exec(`select id, column_name, ${targeted ? 'target' : 'null'} from _comments`);
      const kept = new Set(only.map(Number)); const out = [];
      for (const [id, column, text] of (r[0] ? r[0].values : [])) {
        if (column && drop.includes(String(column))) { out.push(String(id)); continue; }
        let key = ''; try { key = String((JSON.parse(String(text || 'null')) || {}).key || ''); } catch (_err) { /* no target */ }
        const m = /^([a-z]+):([\s\S]+)$/.exec(key);
        if (!m || !only.length) continue;
        if (m[1] === 'row') { if (!kept.has(Number(m[2]))) out.push(String(id)); continue; }
        // A name column that was pseudonymised no longer says which object it was: the comment then stays behind too.
        const name = (TARGETS[m[1]] || []).find((c) => columns.includes(c));
        const value = m[1] === 'page' ? m[2].replace(/#[^#]*$/, '') : m[2];
        if (name && !number(await engine.exec(`select count(*) from data where cast(${q(name)} as text) = ? and rowid in (${only.map(Number).join(',')})`, [value]))) out.push(String(id));
      }
      return out;
    }

    /** Metadata removed from the pictures that keep their bytes (scaled copies were drawn anew and hold none). */
    async function stripPictures(engine) {
      // The originals too: a photo placed in a model keeps its original (data/field-collect), whose EXIF holds the GPS position.
      const ids = await engine.exec(`select rowid from ${FILES} where kind in ('preview', 'original')`);
      for (const row of (ids[0] ? ids[0].values : [])) {
        const r = await engine.exec(`select bytes from ${FILES} where rowid = ?`, [row[0]]);
        const bytes = r[0] ? r[0].values[0][0] : null;
        if (!bytes) continue;
        const clean = exif.strip(bytes);
        if (clean.byteLength !== bytes.byteLength) await engine.run(`update ${FILES} set bytes = ?, size = ? where rowid = ?`, [clean, clean.byteLength, row[0]]);
      }
    }

    /** Only the given rows, and what belongs to them: a graph's edges between them, the files they name. */
    async function keepOnly(engine, tables, rowids) {
      await engine.run(`delete from data where rowid not in (${rowids.map(Number).join(',')})`);
      const r = await engine.exec('pragma table_info(data)');
      const names = (r[0] ? r[0].values : []).map((row) => String(row[1]));
      if (tables.includes('_edges') && names.includes('id')) await engine.run('delete from _edges where kalla not in (select id from data) or mal not in (select id from data)');
      const fileColumn = names.includes('fil') ? 'fil' : names.includes('dokument') ? 'dokument' : null;
      if (tables.includes(FILES) && fileColumn) await engine.run(`delete from ${FILES} where name not in (select ${q(fileColumn)} from data)`);
    }

    /**
     * A raster's copy holds only the files its table still lists, since the table is the list of files (B-64): a row deleted or left
     * out of the selection takes its file's original, preview and thumbnail along, and `_meta.raster` (with its count and extent)
     * and the source name only the files left. Nothing is pruned when `fil` was changed or dropped in the copy, whose names then no
     * longer say which file a row is.
     * @param {any} engine the copy's @param {any} [tr]
     */
    async function pruneRaster(engine, tr = {}) {
      const raster = await metaValue(engine, 'raster');
      if (!raster || !Array.isArray(raster.files)) return;
      if ((tr.drop || []).concat(tr.hash || [], tr.mask || []).includes('fil')) return;
      const info = await engine.exec('pragma table_info(data)');
      if (!(info[0] ? info[0].values : []).some((row) => String(row[1]) === 'fil')) return;
      const r = await engine.exec('select distinct fil from data where fil is not null');
      const names = new Set((r[0] ? r[0].values : []).map((row) => String(row[0])));
      if ((await tablesIn(engine)).includes(FILES)) await engine.run(`delete from ${FILES} where name not in (select fil from data where fil is not null)`);
      const files = raster.files.filter((f) => f && names.has(String(f.name)));
      if (files.length === raster.files.length) return;
      await setMeta(engine, 'raster', Object.assign({}, raster, { files, count: files.length, extent: kinds.rasterExtent(files) }));
      const source = await metaValue(engine, 'source');
      if (source && Array.isArray(source.files)) await setMeta(engine, 'source', Object.assign({}, source, { files: source.files.filter((f) => f && names.has(String(f.name))) }));
    }

    /**
     * What a model's checks kept, in the copy: with the choice for the approvals' names pseudonymised (the same name gives the same
     * code) or everything removed, and always without personal data in the elements' names and in the reasons. With the names away, a
     * reason that names one of them has it taken out too. A selection of rows leaves it all.
     */
    async function applyClashes(engine, tr) {
      const there = await tablesIn(engine);
      if (tr.clashes === 'remove' || (tr.only && tr.only.length)) { for (const table of CLASHES.filter((x) => there.includes(x))) await engine.run(`delete from ${table}`); await engine.run('drop table if exists _clash_tests'); return; }
      if (there.includes('_approved')) {
        if (tr.clashes === 'hash') {
          const names = await engine.exec("select distinct vem from _approved where vem != ''"); const list = names[0] ? names[0].values.map((x) => String(x[0])) : [];
          const said = await engine.exec("select nyckel, skal from _approved where skal != ''");
          for (const [key, text] of said[0] ? said[0].values : []) { const next = withoutNames(String(text), list, '…'); if (next !== text) await engine.run('update _approved set skal = ? where nyckel = ?', [next, key]); }
        }
        await engine.run('update _approved set skal = dm_mask_personal(skal) where dm_has_personal(skal) = 1');
      }
      if (tr.clashes === 'hash') { const salt = tr.salt || randomSalt(); for (const table of APPROVED.filter((x) => there.includes(x))) await engine.run(`update ${table} set vem = dm_hash(vem, ?, 8) where vem != ''`, [salt]); }
      if (there.includes('_clash_found')) for (const c of ['a_namn', 'b_namn']) await engine.run(`update _clash_found set ${c} = dm_mask_personal(${c}) where dm_has_personal(${c}) = 1`);
      if (there.includes('_clash_parts')) await engine.run('update _clash_parts set namn = dm_mask_personal(namn) where dm_has_personal(namn) = 1');
    }
    /** Whether the copy's columns have descriptions (files from before them have none). */
    async function describedColumns(engine) { const r = await engine.exec('pragma table_info(_columns)'); return (r[0] ? r[0].values : []).some((row) => row[1] === 'description'); }
    /** The choices outside the columns of the main table, on the engine of the copy. */
    async function applyParts(engine, tr) {
      const tables = await tablesIn(engine);
      for (const id of tr.leftComments || await leftComments(engine, tr)) await engine.run('delete from _comments where id = ?', [id]);
      if (tr.only && tr.only.length) await keepOnly(engine, tables, tr.only);
      await pruneRaster(engine, tr);
      if (tr.filenames && tables.includes(FILES)) await maskFileNames(engine);
      for (const name of tr.mask || []) await engine.run(`update data set ${q(name)} = dm_mask_personal(${q(name)}) where dm_has_personal(${q(name)}) = 1`);
      for (const [table, choice] of Object.entries(tr.side || {})) {
        if (!tables.includes(table)) continue;
        if (choice === 'remove') { await engine.run(`delete from ${q(table)}`); continue; }
        for (const c of await textColumnsOf(engine, table)) await engine.run(`update ${q(table)} set ${q(c)} = dm_mask_personal(${q(c)}) where dm_has_personal(${q(c)}) = 1`);
      }
      if (tables.includes(FILES) && (tr.originals || tr.pictures)) {
        // The pictures the app made itself from the originals (a raster's previews, data/kinds `derived`) stay when only the
        // originals are left behind, and the copy's facts say why there is none.
        const derived = tr.originals && !tr.pictures ? kinds.of(await rawMeta(engine, 'kind')).derived : null;
        if (derived) {
          await engine.run(`delete from ${FILES} where kind = 'original'`);
          const raster = await metaValue(engine, 'raster');
          if (raster && Array.isArray(raster.files)) await setMeta(engine, 'raster', Object.assign({}, raster, { files: raster.files.map((f) => (f && f.kept === 'original' ? Object.assign({}, f, { kept: 'none', skipped: 'shared' }) : f)) }));
        } else await engine.run(`delete from ${FILES}`);
      }
      if (tr.originals && layered({ kind: await rawMeta(engine, 'kind') })) await (await layerStore()).forget(engine);
      if (tr.surfaces && tables.includes(FILES)) await engine.run(`delete from ${FILES} where kind = 'texture'`);
      if (tr.logbookfiles && tables.includes(LOG_FILES)) await engine.run(`delete from ${LOG_FILES}`);
      if (tr.attached && tables.includes(FILES)) {
        for (const name of await formNames(engine, ((await metaValue(engine, 'model')) || {}).converted)) await engine.run(`delete from ${FILES} where kind = 'bilaga' and name = ?`, [name]);
      }
      if (tr.words) await wordFiles.apply(engine);
      // The archive a plan came in holds the same files, uncleaned: it stays behind when they are cleaned, and the copy says what it lacks.
      if (tables.includes(FILES) && (tr.words || tr.originals)) {
        await engine.run(`delete from ${FILES} where kind = ?`, [D.require('data/dataset-files').ARCHIVE]);
        const source = await metaValue(engine, 'source');
        if (source && (source.archive || (tr.originals && /xplan$/.test(source.planFormat || '')))) await setMeta(engine, 'source', Object.assign({}, source, { archive: false }, tr.originals ? { original: false } : {}));
      }
      if (tr.positions) {
        const r = await engine.exec('pragma table_info(data)');
        const present = (r[0] ? r[0].values : []).map((row) => String(row[1]));
        const clear = POSITION_COLUMNS.filter((c) => present.includes(c));
        if (clear.length) await engine.run(`update data set ${clear.map((c) => `${q(c)} = null`).join(', ')}`);
      }
      if ((tr.positions || tr.camera) && tables.includes(FILES) && !tr.pictures) await stripPictures(engine);
      if (tr.comments && tables.includes('_comments')) await engine.run('delete from _comments');
      if (CLASHES.some((x) => tables.includes(x))) await applyClashes(engine, tr);
      if (tr.filename) {
        // The short name is made of the name; without one the receiver makes a new one of the masked name.
        await engine.run("delete from _meta where key = 'shortName'");
        for (const k of ['name', 'description']) { const v = await rawMeta(engine, k); if (v) await engine.run('update _meta set value = ? where key = ?', [await maskText(v, engine), k]); }
        await engine.run('update _columns set label = dm_mask_personal(label) where dm_has_personal(label) = 1');
        if (await describedColumns(engine)) await engine.run('update _columns set description = dm_mask_personal(description) where dm_has_personal(description) = 1');
        const source = await metaValue(engine, 'source');
        if (source && typeof source === 'object') {
          const out = Object.assign({}, source);
          for (const k of ['fileName', 'name', 'url']) if (typeof out[k] === 'string') out[k] = await maskText(out[k], engine);
          await setMeta(engine, 'source', out);
        }
      }
      if (tr.signers) {
        const drawings = await metaValue(engine, 'drawings');
        if (drawings && drawings.block) await setMeta(engine, 'drawings', Object.assign({}, drawings, { block: Object.assign({}, drawings.block, { drawn: undefined, responsible: undefined }) }));
      }
      if (tr.authors) {
        const documents = await metaValue(engine, 'documents');
        if (Array.isArray(documents)) await setMeta(engine, 'documents', documents.map((d) => Object.assign({}, d, { author: null })));
      }
      // A raster's attribution is the same text as its column `kalla`: masked with it, gone when the column is pseudonymised or
      // dropped (a name in it is not recognised, so masking would leave it), and masked on its own choice. Read after the originals,
      // whose change to `_meta.raster` it keeps.
      const credit = await metaValue(engine, 'raster');
      if (credit && credit.attribution) {
        const gone = (tr.drop || []).includes(CREDIT_COLUMN) || (tr.hash || []).includes(CREDIT_COLUMN);
        const masked = (tr.mask || []).includes(CREDIT_COLUMN) || !!tr.attribution;
        if (gone || masked) await setMeta(engine, 'raster', Object.assign({}, credit, { attribution: gone ? null : await maskText(credit.attribution, engine) }));
      }
      // The log and the rules can hold the values that were just removed; who delivered what is not for others either.
      const changed = (tr.drop || []).concat(tr.hash || [], tr.mask || []);
      await engine.run('delete from _log');
      const list = await metaValue(engine, 'rules');
      if (Array.isArray(list)) await setMeta(engine, 'rules', list.filter((rule) => ![rule.column, rule.column2].concat(rule.columns || []).some((c) => changed.includes(c))));
      const field = await metaValue(engine, 'field');
      if (field && (field.imports || field.changes)) await setMeta(engine, 'field', Object.assign({}, field, { imports: [], changes: Object.fromEntries(Object.entries(field.changes || {}).map(([k, v]) => [k, Object.assign({}, v, { device: '' })])) }));
    }

    /** A dataset's name as the review lets it leave: in file names, in lists and on pages. @param {any} ds @param {any} [tr] @returns {Promise<string>} */
    async function nameOf(ds, tr) { const name = String((ds && ds.name) || ''); return tr && tr.filename && name ? maskText(name) : name; }
    /** A text with the dataset's name (a title's default holds it) as the review lets the name leave. @param {any} ds @param {any} tr @param {string} text @returns {Promise<string>} */
    async function inWords(ds, tr, text) { const name = String((ds && ds.name) || ''); return tr && tr.filename && name ? String(text).split(name).join(await nameOf(ds, tr)) : String(text); }
    /** Every string in a JSON value, in the order a walk meets them. */
    function stringsOf(value, out = []) {
      if (typeof value === 'string') out.push(value);
      else if (Array.isArray(value)) for (const v of value) stringsOf(v, out);
      else if (value && typeof value === 'object') for (const v of Object.values(value)) stringsOf(v, out);
      return out;
    }
    /** The same value with each string replaced by the next from `next()`. */
    function replaceStrings(value, next) {
      if (typeof value === 'string') return next();
      if (Array.isArray(value)) return value.map((v) => replaceStrings(v, next));
      if (value && typeof value === 'object') { const out = {}; for (const [k, v] of Object.entries(value)) out[k] = replaceStrings(v, next); return out; }
      return value;
    }
    /** How many strings of a JSON text hold personal data, or with dm_personal_guess a number only guessed to be. @param {any} text @param {'dm_has_personal'|'dm_personal_guess'} [fn] */
    async function personalCount(text, fn = 'dm_has_personal') {
      let data;
      try { data = JSON.parse(String(text)); } catch (_err) { return 0; }
      const list = stringsOf(data);
      if (!list.length) return 0;
      const e = await scratchEngine();
      const r = await e.exec(`select coalesce(sum(${fn}(value)), 0) from json_each(?)`, [JSON.stringify(list)]);
      return number(r);
    }
    /** The texts of a change set's value (a scalar, a typed value's `value` or a list of them); type names and references are not texts. */
    function valueTexts(v, out = []) {
      if (typeof v === 'string') out.push(v);
      else if (Array.isArray(v)) for (const x of v) valueTexts(x, out);
      else if (v && typeof v === 'object' && v.value !== undefined) valueTexts(v.value, out);
      return out;
    }
    /**
     * The changes of a change proposal whose new value holds personal data (identity numbers, e-mail addresses, phone numbers, as
     * in the review's columns), by their place in the list.
     * @param {any[]} changes in Dataregium's form (`new` per change) @returns {Promise<number[] & {guess?: number}>} guess: how many of them hold a number that is only guessed to be one
     */
    async function personalChanges(changes) {
      const texts = []; const owner = [];
      (changes || []).forEach((c, i) => { for (const text of valueTexts(c && c.new)) { texts.push(text); owner.push(i); } });
      if (!texts.length) return [];
      const e = await scratchEngine();
      const r = await e.exec('select key, dm_has_personal(value), dm_personal_guess(value) from json_each(?)', [JSON.stringify(texts)]);
      const hit = new Set(); const guess = new Set();
      for (const row of (r[0] ? r[0].values : [])) { if (Number(row[1])) hit.add(owner[Number(row[0])]); if (Number(row[2])) guess.add(owner[Number(row[0])]); }
      return Object.defineProperty(Array.from(hit).sort((a, b) => a - b), 'guess', { value: guess.size });
    }
    /** The free texts of a control point (data/control-plan) that the review reads for personal data. */
    const POINT_TEXTS = ['title', 'requirement', 'stage', 'basis', 'action'];
    /** The free texts of a point's waste (data/control-plan WASTE_TEXTS): the companies and the places. */
    const WASTE_TEXTS = ['transporter', 'receiver', 'from', 'to'];
    /** The verifications of a point (data/control-plan), none for a point from before they existed. */
    const verifsOf = (p) => (Array.isArray(p.verifications) ? p.verifications : []);
    /**
     * What a control plan would bring out of the app (ui/share/review `points`): the names under "who" of the points and of their
     * verifications (every one, since a name alone is not recognised as personal data), the points whose free texts or verification
     * notes hold personal data, and the pictures and attachments, which are not read.
     * @param {any[]} points @returns {Promise<{who: number, texts: number, guess: number, pictures: number}>} guess: how many of the texts hold a number that is only guessed to be personal data
     */
    async function pointFindings(points) {
      const list = points || [];
      const texts = list.map((p) => POINT_TEXTS.map((k) => String(p[k] || '')).concat(WASTE_TEXTS.map((k) => String((p.wasteRef && p.wasteRef[k]) || '')), verifsOf(p).map((v) => String(v.note || ''))).join('\n'));
      let hits = 0; let guess = 0;
      if (texts.some(Boolean)) {
        const e = await scratchEngine();
        const r = await e.exec('select coalesce(sum(dm_has_personal(value)), 0), coalesce(sum(dm_personal_guess(value)), 0) from json_each(?)', [JSON.stringify(texts)]); [hits, guess] = r[0].values[0].map(Number);
      }
      const named = (x) => !!String(x.who || '').trim();
      return { who: list.filter((p) => named(p) || verifsOf(p).some(named)).length, texts: hits, guess, pictures: list.filter((p) => p.snapshot || verifsOf(p).some((v) => (v.files || []).length)).length };
    }
    /**
     * Copies of control points with the review's choices applied, their verifications too; the points themselves are never changed.
     * `who`: keep, hash (the same name gives the same code within one call) or drop; `texts`: keep or mask; `pictures`: keep or remove
     * (the snapshots and the attachments).
     * @param {any[]} points @param {{who?: string, texts?: string, pictures?: string}} choices
     * @param {(name: string) => string} [numbered] numberedNames(), shared with the organisation's names @returns {Promise<any[]>}
     */
    async function cleanPoints(points, choices, numbered = numberedNames()) {
      const e = await scratchEngine();
      const who = async (name) => {
        if (!name) return name;
        if (choices.who === 'drop') return '';
        if (choices.who === 'hash') return numbered(name);
        return name;
      };
      const out = [];
      for (const p of points || []) {
        const c = Object.assign({}, p);
        c.who = await who(c.who);
        if (choices.texts === 'mask') for (const k of POINT_TEXTS) if (c[k]) c[k] = await maskText(c[k], e);
        if (choices.texts === 'mask' && p.wasteRef) { c.wasteRef = Object.assign({}, p.wasteRef); for (const k of WASTE_TEXTS) if (c.wasteRef[k]) c.wasteRef[k] = await maskText(c.wasteRef[k], e); }
        if (choices.pictures === 'remove') c.snapshot = null;
        const verifs = [];
        for (const v of verifsOf(p)) {
          const x = Object.assign({}, v, { who: await who(v.who) });
          if (choices.texts === 'mask' && x.note) x.note = await maskText(x.note, e);
          x.files = choices.pictures === 'remove' ? [] : choices.words === 'clean' ? await wordFiles.cleaned(v.files || []) : (v.files || []).slice();
          x.remote = choices.pictures === 'remove' ? [] : (v.remote || []).slice();
          verifs.push(x);
        }
        c.verifications = verifs;
        out.push(c);
      }
      return out;
    }
    /**
     * Copies of a control plan's organisation (data/control-plan `info`) with the review's choice: keep, hash (names and initials
     * pseudonymised, phone and e-mail left out) or drop (only the role and the company stay).
     * @param {any[]} people @param {string} choice @param {(name: string) => string} [numbered] numberedNames(), shared with the points' names @returns {Promise<any[]>}
     */
    async function cleanOrganisation(people, choice, numbered = numberedNames(people)) {
      if (choice !== 'hash' && choice !== 'drop') return (people || []).map((x) => Object.assign({}, x));
      const out = [];
      for (const x of people || []) {
        const c = Object.assign({}, x, { phone: '', email: '' });
        if (choice === 'drop') { c.name = ''; c.initials = ''; c.certificate = ''; c.certificateUntil = ''; } else { const who = c.name || c.initials; c.name = who ? numbered(who) : ''; c.initials = c.initials ? c.name : ''; }
        out.push(c);
      }
      return out;
    }
    /**
     * A JSON text with the review's choice applied: `mask` puts [***] where personal data was, `strip` also empties a notebook's
     * saved outputs. Returns the new text.
     * @param {string} text @param {string} choice
     */
    async function cleanJson(text, choice) {
      let data = JSON.parse(String(text));
      if (choice === 'strip' && Array.isArray(data.cells)) data = Object.assign({}, data, { cells: data.cells.map((c) => Object.assign({}, c, { outputs: [] })) });
      const list = stringsOf(data);
      if (!list.length) return JSON.stringify(data, null, 2) + '\n';
      const e = await scratchEngine();
      const r = await e.exec('select dm_mask_personal(value) from json_each(?)', [JSON.stringify(list)]);
      const masked = (r[0] ? r[0].values : []).map((row) => (row[0] === null ? '' : String(row[0])));
      let i = 0;
      return JSON.stringify(replaceStrings(data, () => (i < masked.length ? masked[i++] : '')), null, 2) + '\n';
    }
    /**
     * What a bundle of these datasets carries besides them (charts, dashboards, notebooks, templates, scripts) and holds personal
     * data: one entry per file with the choices for it. Notebooks can also leave their saved outputs behind.
     * @param {string[]} ids @param {any} [include] @returns {Promise<Array<{path: string, kind: string, name: string, count: number, guess: number, choices: string[], start: string}>>}
     */
    async function extras(ids, include) {
      const out = [];
      for (const item of await D.require('data/workspace').bundleExtras(ids, include)) {
        const count = await personalCount(item.text);
        if (!count) continue;
        const choices = item.kind === 'notebook' ? ['mask', 'strip', 'omit', 'keep'] : ['mask', 'omit', 'keep'];
        out.push({ path: item.path, kind: item.kind, name: item.name, count, guess: await personalCount(item.text, 'dm_personal_guess'), choices, start: 'mask' });
      }
      return out;
    }

    /**
     * The bytes that leave the app. Without choices this is the dataset as it is, vacuumed, so that rows deleted earlier
     * do not follow in the free pages of the file, nor the files of a raster's deleted rows.
     * @param {string} id @param {any} [tr] from the review @param {{model?: {bytes: Uint8Array, name?: string}}} [options]
     * @returns {Promise<Uint8Array>}
     */
    async function copy(id, tr = {}, options = {}) {
      // The model's file is cleaned first, with the salt the hashed columns use, so that a name gives the same code in both.
      const scrub = ifcScrubs(tr.ifc);
      const work = scrub ? Object.assign({}, tr, { salt: tr.salt || randomSalt() }) : tr;
      // A model file in place of the dataset's own (an AI's candidate, decision F124 a): the copy's tables are built from it first,
      // so that the review's choices apply to the file that leaves.
      const model = options.model && options.model.bytes ? options.model : null;
      // One that Python cannot hold is refused before the copy is made.
      if (scrub) { const sizes = D.require('data/model-size'); sizes.python(model ? model.bytes.length : (await D.require('data/model').fileOf((await datasets.ensureOpen(id)).engine)).size, sizes.LIMITS.change); }
      const before = scrub || model ? async (engine) => {
        if (model) await D.require('data/model').replaceOriginal({ engine }, model.bytes, String(model.name || 'model.ifc'));
        if (scrub) await scrubModel(engine, work, scrub);
      } : null;
      // Without changes, a raster's copy still leaves out the files its table no longer lists.
      // The names people let stand at the history's steps (data/datasets appendLog) stay in the dataset: a copy that leaves has none.
      // Nor who it was once shared by or received from (P-1897), nor what the log holds of comments that are no longer there.
      const unname = async (engine) => {
        await engine.run("update _log set details = json_remove(details, '$.by') where json_valid(details) and json_extract(details, '$.by') is not null");
        await engine.run("update _log set details = json_remove(details, '$.author') where action in ('shared', 'received') and json_valid(details)");
        const kept = (await tablesIn(engine)).includes('_comments') ? " and coalesce(json_extract(details, '$.id'), '') not in (select id from _comments)" : '';
        await engine.run(`delete from _log where action = 'comment' and json_valid(details)${kept}`);
      };
      const after = changes(work) ? (engine) => applyParts(engine, work) : (engine) => pruneRaster(engine);
      // The builder's number, name and address follow only when the review said so: a copy made without it has none.
      const unbuild = async (engine) => { if (work.builder !== 'keep') await engine.run("delete from _meta where key = 'builder'"); };
      // A clash check saved by name has the person's words and the model's values: one with personal data in them stays behind.
      const untest = async (engine) => { if ((await engine.exec("select 1 from sqlite_master where type = 'table' and name = '_clash_tests'"))[0]) await engine.run('delete from _clash_tests where dm_has_personal(namn) = 1 or dm_has_personal(val) = 1'); };
      // A reason with personal data in it follows only when the review said so; without it the finding waits for an answer in the copy.
      const unreason = async (engine) => {
        const gone = work.reasons === 'keep' ? [] : await personalReasons(engine); if (!gone.length) return;
        const all = climateValues(await engine.exec(CLIMATE_VALUES)); for (const k of gone) delete all.right[k];
        await engine.run("update _meta set value = ? where key = 'climateValues'", [JSON.stringify(all)]);
      };
      return datasets.exportBytesTransformed(id, Object.assign({}, work, { before, after: async (engine) => { await after(engine); await unname(engine); await unbuild(engine); await untest(engine); await unreason(engine); } }));
    }

    /** The rows' elements as an IFC file of their own. @param {string} id @param {number[]} rowids @returns {Promise<{bytes: Uint8Array, name: string}>} */
    async function partOf(id, rowids) {
      const [file, step] = await D.ensure(['model'], async () => [await D.require('data/model').original(id), D.require('data/ifc-step')]);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const res = await (await datasets.ensureOpen(id)).engine.exec(`select id from data where rowid in (${rowids.map(Number).join(',')})`);
      const part = await step.part(file.bytes, res[0] ? res[0].values.map((r) => Number(r[0])) : []);
      if (!part.bytes) throw new Error(D.t('selection.none'));
      return { bytes: part.bytes, name: file.name };
    }

    /**
     * A dataset in a file format, written from a copy with the given changes. The copy exists only for that moment and never
     * shows in the list. `options.model` ({bytes, name}) puts another model file in the copy before the changes (see copy); the
     * other options go to the exporter. A format made from the model's file (`fromFile`: glTF, OBJ, the drawings) reads no rows, so
     * a selection (`tr.only`) cuts the copy's file to its elements (data/ifc-step part), with the storeys they stand on.
     * @param {any} ds @param {string} format @param {any} tr @param {any} [options] @returns {Promise<{blob: Blob, filename: string}>}
     */
    async function exportCopy(ds, format, tr, options = {}) {
      const exporter = D.require('io/export');
      // The file as it came is named by what the copy still has of it (io/export).
      const fmt = exporter.FORMATS.find((f) => f.id === format) || {}; if (format === 'plan-original' || format === 'plan-xplan') options = Object.assign({ filename: null }, options);
      const { model, ...rest } = options;
      // The name goes in the file's name and inside many formats: masked with the file name.
      const name = await nameOf(ds, tr);
      const part = fmt.fromFile && !model && tr && (tr.only || []).length && exporter.takesSelection(fmt, ds) ? await partOf(ds.id, tr.only) : null;
      const temp = await datasets.importBytes(await copy(ds.id, part ? Object.assign({}, tr, { only: undefined }) : tr, { model: part || model }), { name }, { quiet: true });
      try { return await exporter.exportDataset(temp.id, format, Object.assign({ filename: D.require('platform/files').safeName(exporter.nameOf(fmt, name), fmt.ext) }, rest)); }
      finally { await datasets.remove(temp.id, { quiet: true }); }
    }

    /** Whether a dataset is an IFC model with its file, whose review looks inside the file. @param {string} id */
    async function isIfc(id) { return !!(await ifcOriginal(await datasets.ensureOpen(id))); }

    return { columnValues, peopleOf, randomSalt, personalTexts, withGuess, personalPieces, pointFindings, cleanPoints, cleanOrganisation, numberedNames, PHONE_NAME, IFC_PARTS, nameShares, columnFindings, columnChoices, inspect, changes, copy, exportCopy, extras, cleanJson, personalCount, personalChanges, leftComments, inWords, maskText, withoutNames, nameOf, pythonRuns, isIfc };
  });
})();
