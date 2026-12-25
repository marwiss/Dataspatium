// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The IDS file (IDS 1.0) that tries Trafikverket's 19 facts in IFC's own places (data/bridge-places, P-1582). A specification may be of any class of IFC,
 * so the documents, the approvals, the library and the relationships to the actors are tried as the objects are: that each is in the file under the name the
 * app gives it, that it says what it should and that it is tied to objects. A value is tried for being there and a date for being one. The project's
 * and the bridge's number stand where others have a name, so there a number is asked for as data/bridge-places knows one: a digit and no space (P-1367). No other form is.
 * What IDS cannot follow is the tie from one object to what is said of it (`partOf` knows only parts, groups, places, nests and voids): that is tried in the
 * card, by the object, from the places. The project, the bridge, its parts and the classification are tried on the objects themselves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bridge-ids', ['data/bridge-list'], (list) => {
    const simple = (v) => `<simpleValue>${v}</simpleValue>`;
    const oneOf = (values) => `<xs:restriction base="xs:string">${values.map((v) => `<xs:enumeration value="${v}"/>`).join('')}</xs:restriction>`;
    const pattern = (v) => `<xs:restriction base="xs:string"><xs:pattern value="${v}"/></xs:restriction>`;
    /** An IfcDateTime or an IfcDate. */ const DAY = pattern(list.DATE + '(T.*)?');
    /** A number or a key and not a word, where a name may stand instead. */ const NUMBER = pattern('[^ ]*[0-9][^ ]*');
    /** A revision that is more than a dash, whose date is asked for. */ const REVISED = pattern('[^\\-–—]|.{2,}');
    const entity = (name) => `<entity><name>${name}</name></entity>`;
    const attribute = (name, value, card = '') => `<attribute${card}><name>${name}</name>${value ? `<value>${value}</value>` : ''}</attribute>`;
    const need = (name, value) => attribute(name[0] === '<' ? name : simple(name), value, ' cardinality="required"');
    const named = (cls, name, more = '') => entity(simple(cls)) + attribute(simple('Name'), simple(name)) + more;
    const PERSON = oneOf(['FamilyName', 'GivenName', 'Identification']); const ADDRESS = oneOf(['Identification', 'Location']);

    /**
     * The specifications: [name, what it is of, what is asked, whether there must be one]. The names begin with the fact's own. @param {{schema: string, classes: string[], names?: boolean}} o
     * @returns {Array<[string, string, string[], boolean]>}
     */
    function specsOf(o) {
      const bridges = list.versionOf(o.schema) === 'IFC4X3_ADD2'; const objects = entity(oneOf(o.classes)); const part = (cls) => `<partOf cardinality="required">${entity(simple(cls))}</partOf>`;
      const tied = (fact, rel, word, to) => /** @type {[string, string, string[], boolean]} */ ([fact, named(rel, word), [need('RelatedObjects'), need(to)], true]);
      const built = bridges ? 'IFCBRIDGE' : 'IFCBUILDING'; const T = (fact, key) => `${fact}: ${D.t('bridgelist.ids.spec.' + key)}`; const DOCUMENT = 'IFCRELASSOCIATESDOCUMENT';
      /** @type {Array<[string, string, string[], boolean]>} */ const out = [
        ['Projektnummer', entity(simple('IFCPROJECT')), [need('Name', NUMBER)], true],
        ['Konstruktionsnummer', entity(simple(built)), [need('Name', NUMBER)], true], [T('Konstruktionsnummer', 'inside'), objects, [part(built)], true],
        ['Ärendenummer', named('IFCDOCUMENTINFORMATION', 'Skrivelse'), [need('Identification')], true], ['Ärendedatum', named('IFCDOCUMENTINFORMATION', 'Skrivelse'), [need('CreationTime', DAY)], true], tied(T('Ärendenummer', 'tied'), DOCUMENT, 'Skrivelse', 'RelatingDocument'),
        ['Status', named('IFCAPPROVAL', 'Godkännande'), [need('Status')], true], tied(T('Status', 'tied'), 'IFCRELASSOCIATESAPPROVAL', 'Godkännande', 'RelatingApproval'),
        ['Datum', named('IFCDOCUMENTINFORMATION', 'Konstruktionsmodell'), [need('CreationTime', DAY)], true], ['Rev', named('IFCDOCUMENTINFORMATION', 'Konstruktionsmodell'), [need('Revision')], true],
        ['Rev-datum', named('IFCDOCUMENTINFORMATION', 'Konstruktionsmodell', attribute(simple('Revision'), REVISED)), [need('LastRevisionTime', DAY)], false], tied(T('Datum', 'tied'), DOCUMENT, 'Konstruktionsmodell', 'RelatingDocument'),
        // IFC4 has no part of a bridge; there the part is a zone, which IDS cannot follow from the object.
        bridges ? ['Brons huvuddel', objects, [part('IFCBRIDGEPART')], true] : ['Brons huvuddel', entity(simple('IFCSPATIALZONE')) + attribute(simple('ObjectType'), simple('Huvuddel')), [need('Name')], true],
        [T('Konstruktionsdel', 'class'), objects, [`<classification cardinality="required"><system>${simple('BATMAN')}</system></classification>`], true],
        ...['Konstruktionsdel', 'Konstruktionselement'].map((n) => tied(n, 'IFCRELASSOCIATESCLASSIFICATION', n, 'RelatingClassification')),
        ...['BMUK', 'MB', 'SB'].flatMap((n) => /** @type {Array<[string, string, string[], boolean]>} */ ([[n, named('IFCDOCUMENTREFERENCE', n), [need(ADDRESS)], true], tied(T(n, 'tied'), DOCUMENT, n, 'RelatingDocument')])),
        ['Databas', named('IFCLIBRARYREFERENCE', 'Databas'), [need(ADDRESS)], true], tied(T('Databas', 'tied'), 'IFCRELASSOCIATESLIBRARY', 'Databas', 'RelatingLibrary'),
        tied('Leverantör', 'IFCRELASSIGNSTOACTOR', 'Leverantör', 'RelatingActor'),
      ];
      // The empty names of persons are accepted when the person has said so.
      if (!o.names) out.push(tied('Skapad av', 'IFCRELASSIGNSTOACTOR', 'Skapad av', 'RelatingActor'), ['Granskad av', named('IFCAPPROVAL', 'Granskning'), [need('GivingApproval')], true], tied(T('Granskad av', 'tied'), 'IFCRELASSOCIATESAPPROVAL', 'Granskning', 'RelatingApproval'),
        ['Godkänd av', named('IFCAPPROVAL', 'Godkännande'), [need('GivingApproval')], true], [D.t('bridgelist.ids.spec.person'), entity(simple('IFCPERSON')), [need(PERSON)], true]);
      return out;
    }
    /** @param {any} ids data/bsdd-ids, which writes IDS files @param {{schema: string, classes: string[], names?: boolean, date?: string}} o @returns {string} */
    function make(ids, o) {
      const specs = specsOf(o).map(([name, applies, requires, required], i) => ids.specification({ name, identifier: 'P' + String(i + 1).padStart(2, '0'), versions: [list.versionOf(o.schema)], applies, requires, required }));
      return ids.file({ title: D.t('bridgelist.ids.places.title'), description: `${list.SOURCE}, ${D.t('bridgelist.annex')}. ${D.t('bridgelist.ids.places.about')}`, date: o.date, specs });
    }
    return { make };
  });
})();
