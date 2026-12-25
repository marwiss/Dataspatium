# Daten abrufen

In *Importieren* öffnen Sie Dateien und rufen Daten von Behörden, Datenbanken und Servern ab. Alles, was Sie abrufen, wird ein Datensatz in
Ihrem Arbeitsbereich.

## So fangen Sie an

1. Gehen Sie zu *Importieren* und legen Sie eine Datei auf der Fläche ab. Zum Ausprobieren wählen Sie links *Beispieldaten* oder
   *Beispielmodelle*.
2. Sehen Sie sich die Vorschau an. Prüfen Sie bei einer Tabelle auch die Typen der Spalten.
3. Klicken Sie auf *Importieren*.

Offene Daten einer Behörde rufen Sie so ab:

1. Wählen Sie links *Offene APIs*, suchen Sie die Quelle und klicken Sie auf *Hinzufügen*.
2. Wählen Sie eine Tabelle und Variablen und klicken Sie auf *Als Datensatz speichern*.
3. Später rufen Sie dieselbe Tabelle mit einem Klick unter *Gespeicherte Abrufe* in *Verwalten* erneut ab.

## Woher Sie Daten abrufen können

| Quelle | Wofür |
|---|---|
| *Dateien*, *Einfügen*, *Webadresse* | Eine Datei oder Tabelle, die Sie schon haben |
| *Offene APIs* | Statistiken und Register von Behörden in den nordischen Ländern und der EU |
| *Geodatenquelle*, *Geodataportalen* | Kartenebenen aus offenen Diensten |
| *Grenzen für Karten* | Gemeinden und Regionen, die mit der App kommen |
| *Externe Datenbank* | Eine Datenbank, die unter einer Webadresse antwortet |
| *Datenbank über die Brücke* | Access, Excel, SQL Server, PostgreSQL und andere Datenbanken auf Ihrem Computer |
| *OpenCDE* | Modelle, Dokumente und Issues auf einem Projektserver, siehe [Der Server](server.md) |
| *Telefon* | Was Sie mit dem Telefon erhoben haben, siehe [Vor Ort erheben](insamling.md) |

Die Brücke ist ein kleines Skript, das Sie selbst auf dem Computer starten. Sie ist nötig, weil der Browser keine Datenbanken öffnen darf. Das
Formular zeigt, was Sie schreiben müssen. Die Brücke antwortet nur Ihrem eigenen Computer, verlangt einen Code und ändert nichts, wenn Sie es
nicht erlauben.

## Gut zu wissen

- Manche Dienste lassen sich nicht von einem Browser lesen. Dann laden Sie die Datei selbst herunter oder gehen über die Brücke.
- Ein Schlüssel bleibt nur erhalten, bis Sie die App schließen, oder verschlüsselt mit einer Passphrase, die Sie wählen.
- Eine eigene API fügen Sie mit *API aus Datei* hinzu. Am sichersten ist es, eine vorhandene Quelle zu exportieren und zu ändern.

## Weitere Hilfe

[Formate](format.md), [Karten](kartor.md) und [Fragen und Antworten](faq.md).
