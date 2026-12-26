// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The words of a requirement of Lantmäteriet's national specifications (data/natspec-dp and data/natspec-op) in the app's language.
 * The two lists have the same form as Dataregium's and hold Swedish and English; the German stands here, by the requirement's id, so
 * that they stay alike. What has no German is said in English. The names in Swedish are the specification's own values.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/natspec-words', ['ui/i18n'], (i18n) => {
    /** @type {Record<string, string>} */
    const DE = {
      'DP-Krav-0002': 'Jeder Bebauungsplan hat eine Geometrie.',
      'DP-Krav-0003': 'Jede Festsetzung hat eine Geometrie.',
      'DP-Krav-0004': 'Die Objekte haben die Form des Informationsmodells: Pflichtangaben sind vorhanden und haben den richtigen Typ.',
      'DP-Krav-0005': 'Die Objekte folgen den Regeln des Informationsmodells: Eine Festsetzung gehört zu einem Bebauungsplan der Lieferung.',
      'DP-Krav-0006': 'Die Werte gehören zu den Codelisten, auch die Bezugssysteme (EPSG:3006–3018, Höhe EPSG:5613).',
      'DP-Krav-0011': 'Festsetzungen eines nach dem 31.12.2021 begonnenen Plans liegen nicht 0,1–0,4 m voneinander entfernt.',
      'DP-Krav-0012': 'Festsetzungen eines vor dem 1.1.2022 begonnenen Plans liegen nicht 0,1–1,9 m voneinander entfernt.',
      'DP-Krav-0013': 'Flächen von Festsetzungen eines nach dem 31.12.2021 begonnenen Plans überlappen sich nicht um weniger als 5 m².',
      'DP-Krav-0014': 'Flächen von Festsetzungen eines vor dem 1.1.2022 begonnenen Plans überlappen sich nicht um weniger als 5 m².',
      'DP-Krav-0017': 'Der Wortlaut der Festsetzung stimmt mit dem Katalog von Boverket überein.',
      'DP-Krav-0018': 'Keine Grenzlinie schneidet sich selbst.',
      'BAS-005': 'Die Lieferung enthält keine historischen Versionen (kein „Version gültig bis“).',
      'BAS-006': 'Kein Text ist leer oder besteht nur aus Leerzeichen.',
      'BAS-010': 'Ein Verweis hat eine Kennung oder einen Link.',
      'BAS-011': 'Der Beginn eines Zeitraums liegt vor seinem Ende.',
      'DP-0002': 'Das ganze Plangebiet ist auf 10 cm genau von Festsetzungen bedeckt.',
      'DP-0003': 'Keine Festsetzung liegt mehr als 10 cm außerhalb des Plangebiets.',
      'DP-0004': 'Die Geometrie des Plans ist eine Fläche oder ein Körper.',
      'DP-0005': 'Ein rechtskräftiger Plan hat eine Bezeichnung, Qualitätsbeschreibungen, eine Planbeschreibung und mindestens eine Festsetzung.',
      'DP-0009': 'Ein Wert einer Festsetzung vom Typ Dezimalzahl hat einen Werttyp und eine Einheit.',
      'DP-0010': 'Nach dem 31.12.2021 begonnene Pläne nennen Zeitpunkt und Methode der Lagebestimmung; eine unsichere Lage wird nicht angegeben.',
      'DP-0012': 'Eine Festsetzung eines rechtskräftigen, nach dem 31.12.2021 begonnenen Plans hat eine Beschreibung.',
      'DP-0014': 'Ein rechtskräftiger Plan hat ein Beschlussdokument mit der Plankarte.',
      'DP-0015': 'Eine vertikale Abgrenzung steht nur bei Festsetzungen mit Punkt, Linie oder Fläche.',
      'DP-0016': 'Eine vertikale Abgrenzung steht nur bei Plänen mit einer Fläche.',
      'DP-0017': 'Ein rechtskräftiger Plan hat Angaben zum Beschluss mit Aktenzeichen, Beschlussart, Beschlussdokument, den Daten und der Umsetzungsfrist.',
      'DP-0018': 'Die Geometrie einer Festsetzung ist ein Punkt, eine Linie, eine Fläche oder ein Körper, keine Multigeometrie.',
      'DP-0019': 'Eine technische Anlage wird mit der allgemeinen Festsetzung „Tekniska anläggningar“ angegeben.',
      'DP-0020': 'Die Begründung einer technischen Anlage ist nur „Tekniska anläggningar“.',
      'DP-0021': 'Der Wortlaut einer technischen Anlage ist nur „Tekniska anläggningar“.',
      'DP-0022': 'Variablen in einem Wortlaut aus dem Katalog werden als Werte der Festsetzung angegeben, und keine anderen.',
      'DP-0023': 'Eine ursprüngliche Geometrie nennt weder Format noch Typ.',
      'ÖP-X01': 'Der Plan, die Beschlüsse und der Inhalt haben die Angaben, die das Schema verlangt.',
      'OP-JSON-001': 'Die Datei enthält genau einen Flächennutzungsplan.',
      'OP-JSON-002': 'Die Datei enthält nur den Flächennutzungsplan, seinen Inhalt und seine Beschlüsse.',
      'OP-JSON-003': 'Die Textmarke eines Abschnitts beginnt mit A–Z und hat nur A–Z, Ziffern und Unterstriche, höchstens 40 Zeichen.',
      'OP-JSON-004': 'Der Gemeindecode hat vier Ziffern.',
      'OP-JSON-005': 'Ein Beschluss betrifft entweder den Flächennutzungsplan oder Inhalt darin, nie beides.',
      'OP-JSON-006': 'Die Werte stehen im ÖP-Katalog von Boverket.',
      'OP-JSON-032': 'Ein nicht digital entstandener Plan hat eine Grundlage der Art Översiktsplan und eine einzige Plangeometrie.',
      'OP-JSON-034': 'Die Plangeometrie ist auf der Karte gezeichnet.',
      'OP-JSON-036': 'Ein nicht digital entstandener Plan hat in der Datei weder Beschlüsse noch Verknüpfungen mit dem Text.',
      'OP-JSON-038': 'Inhalt vom Typ Område ist auf der Karte gezeichnet.',
      'OP-JSON-042': 'Ein beschlossener Plan hat die Stellungnahme der Provinzialregierung (länsstyrelsen) und die Umweltprüfung als Grundlage.',
      'OP-JSON-044': 'Ein beschlossener, digital entstandener Plan hat mindestens einen Beschluss.',
      'OP-JSON-060': 'Der Inhaltstyp Energiproduktion wird als Teknisk infrastruktur geschrieben.',
      'OP-JSON-061': 'Teknisk infrastruktur, Sjöfart, Vägtrafik, Järnväg und Luftfart haben weder eine Präzisierung noch einen ergänzenden Inhaltstyp.',
      'OP-JSON-062': 'Die Grundlagen sind nur die Stellungnahme der Provinzialregierung (länsstyrelsen), die Umweltprüfung und der Flächennutzungsplan.',
      'OP-040': 'Ein nationales Interesse (riksintresse) verweist extern auf das Objekt der zuständigen Behörde.',
      'OP-045': 'Der Plan, der Inhalt und die Beschlüsse behalten ihre Kennungen über die ganze Lebensdauer des Plans.',
      'OP-046': 'Ein beschlossener, digital entstandener Plan hat eine Plangeometrie, Boden- und Wassernutzung und eine Entwicklungsrichtung.',
      'OP-047': 'Die Gemeinde hat nur einen Flächennutzungsplan mit demselben Planereignis und derselben Kennung.',
      'OP-048': 'In einem beschlossenen Plan sind die meisten Arten von Inhalt mit einem Abschnitt vom Typ Ställningstagande verknüpft.',
      'OP-049': 'Die Gemeinde hat höchstens einen Flächennutzungsplan mit dem Planereignis Fastställd som aktuell.',
      'OP-050': 'In einem beschlossenen Plan sind nationale Interessen, Auswirkungen und einige andere Arten von Inhalt mit einem Abschnitt vom Typ Beskrivning verknüpft.',
      'OP-051': 'In einem beschlossenen Plan ändern sich nur das Planereignis und die Version.',
      'OP-052': 'Ein nach dem 31.12.2026 begonnener Plan ist digital entstanden.',
      'OP-053': 'Ein digital entstandener Plan hat eine Beschreibung der Digitalisierung. Das Austauschmodell sagt das Gegenteil: dass sie zu Plänen gehört, die es nicht sind.',
      'OP-054': 'Plangeometri und Område sind Flächen.',
      'OP-055': 'Die Boden- und Wassernutzung liegt innerhalb der Plangeometrie.',
      'OP-056': 'Ein nationales Interesse ist eine Fläche, eine Linie oder ein Punkt, nicht mehrere in einem Objekt.',
      'OP-057': 'Von mehreren Inhalten desselben Typs ist mindestens einer auf der Karte gezeichnet.',
      'OP-058': 'Der Inhalt hat nur, was die Regeln für seinen Inhaltstyp nennen.',
      'ÖP-X04': 'Keine Linie schneidet sich selbst.',
      'ÖP-X05': 'Keine Linie hat Spitzen von 12 Grad oder weniger.',
      'ÖP-X07': 'Das Textdokument liegt im Word-Format vor (Office Open XML).',
    };
    /** A requirement's words in the app's language. @param {{id: string, sv: string, en: string}} r @returns {string} */
    const wordsOf = (r) => i18n.inWords({ sv: r.sv, en: r.en, de: DE[r.id] });
    return { DE, wordsOf };
  });
})();
