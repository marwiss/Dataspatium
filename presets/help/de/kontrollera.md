# Prüfen

In *Prüfen* vergleichen Sie, was Sie haben, mit Anforderungen: Tabellen mit Regeln, Modelle mit IDS und gesetzlichen Anforderungen, Pläne mit
dem Katalog des Landes. Sie erhalten eine Liste von Befunden, und jeder Befund lässt sich an seiner Stelle zeigen.

## So fangen Sie an

1. Wählen Sie einen Datensatz und gehen Sie zu *Prüfen*. Bei einem Gebäudemodell stehen oben drei Fragen. Klicken Sie zuerst auf
   *Ist die Datei in Ordnung?*.
2. Öffnen Sie *Alle Prüfungen* und wählen Sie selbst, zum Beispiel *Zustand des Modells*. Dort steht, was in der Datei fehlt oder falsch ist.
3. Wählen Sie einen Befund und zeigen Sie ihn im Modell oder in der Tabelle.
4. Beheben Sie ihn in *Zeichnen* oder *Bearbeiten* und führen Sie die Prüfung erneut aus.

## Prüfungen für Modelle

| Prüfung | Beantwortet |
|---|---|
| *Modell validieren* | Entspricht die Datei dem IFC-Schema und den Anforderungen einer IDS-Datei? |
| *Grundanforderungen* | Gibt es Namen, Geschosse, eine Lage und anderes, was die empfangende Seite braucht? |
| *IFC-Klassen* | Haben die Bauteile die richtige Klasse? Siehe [die Anleitung](ifc-klasser.md) |
| *Kollisionen* | Durchdringen sich zwei Bauteile? |
| *Mängel* | Was ist insgesamt falsch, und was kann die App beheben? |
| *Versionen vergleichen* | Was ist seit der letzten Version neu, geändert und entfernt? |

## Prüfungen für Genehmigungen und Gesetze

Welche Prüfungen es gibt, hängt vom gewählten Land ab, siehe [Land und Regeln](anvandarguide.md#land-und-regeln). Für Schweden gibt es zum
Beispiel *Bereit für den Bauantrag* und *Regeln mit Fundstelle*. Dänemark, Norwegen, Finnland, Island und Deutschland haben ihre eigenen, und die
deutschen erscheinen nur, wenn Deutschland gewählt ist. Jede Antwort nennt die Vorschrift, auf der sie beruht.

## IDS

Eine IDS-Datei ist eine Liste von Informationsanforderungen, die der Computer prüfen kann. Verwenden Sie die Datei der Auftraggeberseite, eine der
Vorlagen der App, oder erstellen Sie eine eigene. Wählen Sie die Datei unter *Modell validieren*. Das Ergebnis zeigt, welche Bauteile die
Anforderung nicht erfüllen und warum.

## Gut zu wissen

- Keine Befunde bedeuten nicht, dass alles stimmt. Sie bedeuten, dass diese Prüfungen nichts gefunden haben.
- Fehlt im Modell eine Angabe, sagt die App, dass sich die Anforderung nicht beurteilen lässt. Sie rät nicht.
- Eine Prüfung ersetzt weder Fachleute noch die Entscheidung einer Behörde.
- Aus einem Befund kann ein Issue für die Person werden, die ihn beheben soll.

## Weitere Hilfe

[Issues und Kontrollplan](arenden.md), [Pläne](planer.md) und [Tabellen bearbeiten](bearbeta.md#regeln).
