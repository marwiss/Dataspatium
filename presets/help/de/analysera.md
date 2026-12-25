# Analysieren

In *Analysieren* werten Sie Ihre Daten aus. R und Python laufen im Browser, es muss also nichts installiert werden, und nichts wird gesendet. Es
gibt auch Werkzeuge ohne Code.

## So fangen Sie an

1. Wählen Sie einen Datensatz, gehen Sie zu *Analysieren* und öffnen Sie den Tab *R*, *Python* oder *SQL*.
2. Schreiben Sie den Code. Einen Datensatz erreichen Sie über seinen Kurznamen, der links unter dem Namen steht.
3. Klicken Sie auf *Ausführen*. Diagramme und Tabellen erscheinen unter dem Code.
4. Speichern Sie ein Ergebnis als neuen Datensatz mit `dm_write` oder mit der Schaltfläche unter einer SQL-Abfrage.

| Sprache | Lesen | Speichern |
|---|---|---|
| R | `df <- dm_read("population")` | `dm_write(df, "Ergebnis")` |
| Python | `df = dm_read("population")` | `dm_write(df, "Ergebnis")` |
| SQL | `select * from population` | Die Schaltfläche *Als Datensatz speichern* |

`dm_list()` zeigt, welche Datensätze es gibt. In Python liest `dm_ifc("haus")` ein Gebäudemodell mit IfcOpenShell.

## Werkzeuge ohne Code

- *Statistik*: Vergleiche, Zusammenhänge und Modelle, mit dem Code daneben, damit Sie sie nachprüfen können.
- *Regex*: ein Suchmuster an einer Spalte ausprobieren.
- *Geo*: Flächen, Entfernungen und Punkte in Flächen.
- *Text* und *Bilder*: Wörter, Schlüsselwörter und Angaben zu Bildern.
- *Modell*: Mengen und Prüfungen eines Gebäudemodells, siehe [Mengen, Kosten und Klima](mangder.md).
- *Notizbuch*: Text, Code und Ergebnisse im selben Dokument, das sich als Webseite speichern lässt.

## Gut zu wissen

- R braucht einige Sekunden zum Starten. Python wird beim ersten Mal heruntergeladen, nachdem Sie zugestimmt haben, und bleibt dann erhalten.
- Die gängigsten R-Pakete kommen mit der App. Andere werden heruntergeladen, wenn der Code sie verwendet, sofern es sie für den Browser gibt.
- Hängt R, klicken Sie auf *R neu starten*. Die Datensätze bleiben unberührt.
- Führen Sie nur Code aus, dem Sie vertrauen. Er erreicht alle Daten im Arbeitsbereich.

## Weitere Hilfe

Die Befehle, die Code verwenden kann, stehen unter [Befehle](kommandon.md), die der Modelle unter
[Modelloperationen](modelloperationer.md). Beide Seiten gibt es nur auf Englisch.
