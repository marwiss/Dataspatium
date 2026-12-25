# App ausprobieren und beurteilen

Für alle, die ausprobieren möchten, was Dataspatium kann, etwa in Forschung oder Lehre, und uns mitteilen, was funktioniert und was nicht.
Die App ist im Beta-Stadium. Sie läuft im Browser und braucht keine Installation, siehe [Erste Schritte](kom-igang.md).

## Was Sie ausprobieren können

- **Die Klassen eines Modells**: [Stimmen die IFC-Klassen?](ifc-klasser.md)
- **Eine KI, die ein Modell liest**: [Das Modell mit KI befragen](fraga-modellen.md)
- **Ein Modell aus Fotos, alten Zeichnungen und einer Beschreibung**: [Ein Modell aus unvollständigen Unterlagen](ofullstandigt-underlag.md)
- **Ein Modell gegen Anforderungen**: [IDS und Schema](cad-bim.md#validate-the-model),
  [Grundanforderungen](cad-bim.md#basic-requirements) und [Kollisionen](cad-bim.md#clash-check)
- **Tabellen, Karten und Statistik**: [die Modi](lagen.md), [Karten](kartor.md) und [R](r-guide.md)

Einige Funktionen erscheinen erst in einer höheren Stufe, siehe [Stufen](anvandarguide.md#tiers). Die ausführlichen Seiten der Hilfe gibt es
bisher nur auf Englisch.

## Beispieldateien

Alle stehen in *Importieren* unter *Weitere Quellen*. Die Schaltfläche *Importieren* macht aus dem Beispiel einen Datensatz.

| Beispiel | Zu finden unter | Geeignet für |
|---|---|---|
| Haus in Björreds vångar | *Beispieldaten* | ein kleines Haus mit drei Bauteilen, die keine eigene Klasse haben |
| AC20-FZK-Haus (KIT) | *Beispielmodelle* | ein Haus mit Typen, Räumen und Mengen, und Fragen mit bekannten Antworten |
| IfcOpenHouse | *Beispielmodelle* | ein Haus ohne Typen und Räume |
| Chesapeake Bay Bridge-Tunnel | *Beispielmodelle* | ein großes Modell mit absichtlichen Fehlern in den Daten |

Die ersten beiden kommen mit der App. Die anderen beiden werden nach Ihrer Einwilligung von GitHub abgerufen. Ihre eigenen Dateien bleiben
auf Ihrem Computer.

### Eine Beispieldatei mit einem Link teilen

Hängen Sie `#/inhamta?hamta=<https-Adresse>` an die Adresse der App an. Der Link öffnet in *Importieren* eine Karte mit Host und Name der
Datei sowie Größe und Lizenz, soweit bekannt. Abgerufen wird erst, wenn Sie auf „Datei abrufen“ klicken und den Host zulassen. Geben Sie die
direkte https-Adresse der Datei an, kodiert mit `encodeURIComponent`: Weiterleitungen werden nicht verfolgt, und der Host muss den Abruf aus
dem Browser erlauben (CORS).

## Damit sich ein Versuch leicht wiederholen lässt

Notieren Sie die Version (sie steht ganz unten in der Hilfe), den Browser, das Beispiel oder die Datei und die Schritte in ihrer Reihenfolge.
Probieren Sie dieselben Schritte nach Möglichkeit in einem zweiten Browser. Bei einer KI gehören auch der Anbieter und der Name des Modells
dazu, und dieselbe Frage kann verschiedene Antworten ergeben.

## Rückmeldung geben

Fehler, Vorschläge und Wünsche kommen in dasselbe Formular:

1. Öffnen Sie die Hilfe mit **?** oder F1 und klicken Sie unten auf *Rückmeldung geben*.
2. Wählen Sie *Fehler*, *Vorschlag* oder *Wunsch* und schreiben Sie eine *Beschreibung*. Bei einem Fehler: was Sie getan haben, was geschah und
   was Sie erwartet haben.
3. Lesen Sie das Feld *Dies kommt mit, und sonst nichts*. Version und Browser sind ausgefüllt und lassen sich ändern.
4. Klicken Sie auf *Formular auf GitHub öffnen*. Es öffnet sich ausgefüllt in einem neuen Tab, wo Sie Dateien anhängen und es senden. Dafür
   brauchen Sie ein GitHub-Konto. Ohne Konto klicken Sie auf *Text kopieren* und senden ihn auf anderem Weg.

Die App selbst sendet nichts, und aus Ihren Datensätzen kommt nichts mit. Das Issue wird öffentlich:
Schreiben Sie keine personenbezogenen Daten, und teilen Sie nur Dateien, die Sie teilen dürfen. Packen Sie IFC-Dateien vorher in eine
ZIP-Datei, höchstens 25 MB. Eine Sicherheitslücke wird stattdessen vertraulich gemeldet, siehe
[Sicherheit](sakerhet.md#reporting-a-vulnerability).

Ein erfundenes Beispiel für eine gute Beschreibung: „Ich habe AC20-FZK-Haus in Prüfen geöffnet und auf ‚IFC-Klassen prüfen‘ geklickt. Die Liste
der Bauteile ohne Typ war leer. Ich hatte die Treppe erwartet, die keinen Typ hat.“

## Was die Lizenz erlaubt

Menschen dürfen die App für nichtkommerzielle Forschung, Studium und Lehre frei verwenden, auch an Hochschulen und Behörden. Was Sie mit der
App erstellen, gehört Ihnen. Die App weiterzugeben oder zu ändern ist nicht erlaubt.

Für KI gilt außerdem:

- Ohne Einwilligung darf eine KI weder die App noch ihren Code systematisch erfassen, und kein KI-Modell darf damit trainiert oder daran
  bewertet werden.
- Soll in Ihrer Studie eine KI Modelle bauen oder ändern, lassen Sie sie [ifc-model-ops](https://github.com/marwiss/ifc-model-ops)
  verwenden, nicht die Oberfläche der App. Es ist derselbe Modellierkern wie in der App, zu bedienen über die Befehlszeile, in Python oder über
  MCP, und er hat eine eigene offene Lizenz (AGPL-3.0-or-later).
- Die KI-Funktionen der App dürfen Sie verwenden, und Sie dürfen eine KI um Hilfe zur App bitten.

Die vollständigen Bedingungen stehen unter [Lizenzen](licenser.md#the-ai-terms).
