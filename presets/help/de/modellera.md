# Modellieren

In *Zeichnen* bauen und ändern Sie Modelle. Das Modell ist durchgehend IFC und lässt sich daher in anderen Programmen öffnen. Nichts ändert
sich, bevor Sie es freigegeben haben.

## So fangen Sie an

1. Gehen Sie zu *Verwalten*, klicken Sie auf *Neuer Datensatz* und wählen Sie *Neues Gebäudemodell*. Oder öffnen Sie ein vorhandenes Modell.
2. Gehen Sie zu *Zeichnen* und wählen Sie *2D*.
3. Klicken Sie in der Werkzeugleiste auf *Hinzufügen*, wählen Sie *Wand* und klicken Sie auf Anfang und Ende der Wand. Gehen Sie so um das Haus
   herum. Esc beendet.
4. Setzen Sie Türen und Fenster, indem Sie in die Wand klicken, danach Decken und ein Dach.
5. Sehen Sie sich rechts unter *Änderungen* die Schritte an. Klicken Sie auf *Vorschau* und dann auf *Freigeben*.

Die Vorschau meldet, wenn das Neue einer Tür oder einem Fenster im Weg steht oder in etwas anderes hineinragt, etwa ein Kanal durch einen Träger.

## Vorhandenes ändern

Wählen Sie ein Bauteil und klicken Sie rechts auf *Ändern*, um Name, Maße, Material und Klasse zu ändern. In der Werkzeugleiste können Sie
verschieben, kopieren, drehen, verlängern und löschen. Wenn Sie eine Wand verschieben, fragt die App, ob Dach und Decke folgen sollen.

*Objekt* zeigt ein Teil für sich, zum Beispiel eine Tür mit Drücker und Schloss. Wenn Sie einen Typ ändern, ändern sich alle Bauteile dieses
Typs.

## Genaue Maße

Schreiben Sie das Maß beim Zeichnen als Zahl, oder öffnen Sie *Genaue Eingabe*. Der *Objektfang* setzt den Punkt in Ecken und auf Linien.

## Aus einer Zeichnung

1. Holen Sie die Zeichnung als PDF und öffnen Sie das Modell in *Zeichnen*, *2D*.
2. Öffnen Sie *Unterlagen* und wählen Sie die Seite unter *Unterlage hinzufügen*. Enthält die Datei einen Grundriss je Geschoss, wählen Sie
   die Zeile mit einem Geschoss pro Seite: Die Seiten werden nach den Achsen aufeinandergelegt, und die Höhen werden aus Schnitt und Ansicht gelesen.
3. Klicken Sie auf *Bauteile erzeugen*. Die App schlägt Wände, Türen, Fenster, Stützen und Räume vor. Unsicheres ist mit Grund markiert.
4. Fügen Sie die Vorschläge zu *Änderungen* hinzu, sehen Sie die Vorschau an und geben Sie sie frei. Sobald die Wände im Modell sind, lassen
   sich Decken und Dach unter *Aus Schnitt und Ansicht* bauen.

Die Höhen stammen aus den Schnitten und Ansichten derselben PDF, und bei jeder Höhe steht die Seite, aus der sie kommt. Was keine Zeichnung
zeigt, ist angenommen: Prüfen Sie es. Öffnungen in Decken, Böden auf verschiedenen Höhen, Rampen, Geländer und Dachterrassen werden aus den Texten, Höhen und
Kreuzen im Grundriss gelesen, und die Öffnungen werden mit dem Schnitt verglichen. Für die Treppen werden Öffnungen in der Decke darüber vorgeschlagen.

Ein Blatt mit mehreren Zeichnungen wird Zeichnung für Zeichnung gelesen, im jeweils angegebenen Maßstab. Ist ein Geschoss auf zwei Blätter verteilt, legen Sie
beide unter das Geschoss: Die App fügt sie nach Achsen und Anschlusslinie zusammen und meldet, wenn sie nicht zueinander passen.

## Gut zu wissen

- Wartende Schritte bleiben erhalten, wenn Sie die App schließen. *Ablehnen* entfernt sie.
- Ein freigegebener Schritt lässt sich rückgängig machen.
- Wählen Sie lieber Typen, statt jedes Bauteil einzeln zu zeichnen. Dann ändern Sie alle auf einmal.
- Geben Sie dem Modell früh seine Lage mit *Auf der Karte platzieren*, bevor Sie viel zeichnen.
- Straßen, Gleise und Brücken werden entlang einer Linie gezeichnet. Sie stehen im selben Menü.
- Kann die App einen Schritt nicht ausführen, sagt sie, warum. Die anderen Schritte bleiben.
- Das Modell lässt sich auch mit Code oder mit KI ändern. Die Schritte kommen in dieselbe Liste, siehe [KI in der App](ai.md).

## Weitere Hilfe

[Ein Modell ansehen](cad-bim.md), [Stimmen die IFC-Klassen?](ifc-klasser.md) und die Liste der
[Modelloperationen](modelloperationer.md) (auf Englisch).
