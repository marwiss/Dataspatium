# Stimmen die IFC-Klassen?

In einem IFC-Modell sagt die Klasse, was ein Bauteil ist: IfcWall ist eine Wand und IfcDoor eine Tür. Eine falsche Klasse verfälscht Mengen,
Prüfungen und Suchen. Hier prüfen Sie die Klassen eines Beispielhauses und berichtigen eine davon. Den Hintergrund erklärt
[Die richtige IFC-Klasse](cad-bim.md#the-right-ifc-class) (auf Englisch).

## 1. Beispiel öffnen

Gehen Sie zu *Importieren*, wählen Sie *Beispieldaten* und klicken Sie bei Haus in Björreds vångar auf *Importieren*. Ein eigenes Haus geht
auch: Legen Sie die IFC-Datei unter *Dateien* ab.

## 2. Prüfung ausführen

Gehen Sie zu *Prüfen*, wählen Sie in der Liste der Prüfungen *IFC-Klassen* und klicken Sie auf *IFC-Klassen prüfen*. Beim ersten Mal fragt die
App, ob sie Python abrufen darf, das das Modell liest. Die Karte zählt fünf Dinge und zeigt zu jedem Beispiele:

| Befund | Was er bedeutet |
|---|---|
| *Proxy-Bauteile (IfcBuildingElementProxy)* | Das Bauteil hat eine Klasse, die „etwas anderes“ bedeutet |
| *USERDEFINED ohne Namen* | Eine eigene Art von Bauteil, die niemand benannt hat |
| *Bauteile ohne Typ* | Das Bauteil gehört zu keinem Typ, etwa einem Türtyp |
| *PredefinedType sowohl am Typ als auch am Bauteil* | Die Art steht an zwei Stellen und kann sich widersprechen |
| *Außerhalb der räumlichen Struktur* | Das Bauteil gehört zu keinem Geschoss |

## 3. Befunde beurteilen

Ein Befund ist eine Frage, nicht immer ein Fehler. Das Beispiel hat drei Proxy-Bauteile:

- `sand bedding` ist die Sandschicht unter dem Boden, ein wirklicher Teil der Bodenkonstruktion. Sie kann eine Klasse erhalten, die das sagt.
  Die Datei ist in IFC4, dort passt IfcBuildingElementPart, der Teil eines Bauteils. IFC 4.3 hat mehr Klassen für Boden und Auffüllung.
- `origin` und `geo-reference` sind Zeichen für den Nullpunkt des Modells. Sie sind keine Bauteile und können bleiben.

## 4. Vermutlich falsche Klassen suchen

*IFC-Klassen* liest, was in der Datei steht. Eine weitere Prüfung in derselben Liste liest auch Form und Lage der Bauteile und vergleicht sie
mit der Klasse.

1. Wählen Sie *Vermutlich falsche Klasse* und klicken Sie auf *Nach vermutlich falschen Klassen suchen*.
2. Öffnen Sie einen Befund. Er sagt, warum die Klasse falsch sein kann und wie sicher die Vermutung ist: *wahrscheinlich*, *naheliegend* oder
   *unsicher*.
3. Klicken Sie auf *Im Modell markieren* und sehen Sie selbst nach. Der Befund kann falsch sein, und manche Befunde betreffen eine Stelle und
   kein Bauteil.
4. Wenn Sie zustimmen: Haken Sie den Vorschlag an und klicken Sie auf *In die Änderungen des Modells legen*. Nichts ändert sich, bevor Sie es
   freigeben.
5. Um die Befunde zu behalten: Klicken Sie auf *Datensatz erstellen*. Sie erhalten eine Tabelle mit einer Zeile je Befund.

Diese Prüfung erkennt vier Arten von Fehlern:

- **Öffnungen:** etwas sitzt in der Öffnung einer Wand, ist aber weder Tür noch Fenster, oder eine Tür sitzt, wo ein Fenster sitzt, und
  umgekehrt.
- **Lage:** eine Decke, die steht, eine Wand, die liegt, ein Balken, der steht, und eine Stütze, die liegt.
- **Räume:** ein massiver Körper, so groß wie ein Raum, eine Stelle zwischen Wänden ohne Raum und ein Raum an falscher Stelle.
- **Namen:** ein Name, der eine andere Klasse nennt, etwa eine Wand mit dem Namen „Innentür“.

## 5. Klasse ändern

1. Gehen Sie zu *Zeichnen*, wo sich das Modell ändern lässt. Öffnen Sie links *Struktur*, schreiben Sie `sand bedding` in *Struktur
   durchsuchen* und wählen Sie das Bauteil.
2. Klicken Sie rechts auf *Ändern* und gehen Sie zu *IFC-Klasse suchen*. Schreiben Sie ein Wort, hier `element part`.
3. Wählen Sie IfcBuildingElementPart in *Klasse ändern* und USERDEFINED in *Vordefinierter Typ*, denn IFC4 hat keine Art für Sand. Schreiben Sie
   `Sandbett` in *Objekttyp*.
4. Klicken Sie auf *Zu Änderungen hinzufügen*. Noch ist nichts geändert.
5. Klicken Sie auf *Vorschau*. Die App führt die Änderung an einer Kopie aus und sagt, was geschah. Klicken Sie dann auf *Freigeben*.

Führen Sie *IFC-Klassen* noch einmal aus: Jetzt sind es zwei Proxy-Bauteile. Was bei einem Wechsel der Klasse mitgeht, steht in
[Ein Bauteil ändern](cad-bim.md#changing-an-element) (auf Englisch).

## Was die App nicht kann

- *Vermutlich falsche Klasse* sieht nur, was auf eine der vier Arten abweicht. Eine Fundamentplatte mit der Klasse IfcSlab statt IfcFooting
  liegt wie eine Decke und ergibt keinen Befund. Eine Liste ohne Befunde bedeutet also nicht, dass alle Klassen stimmen.
- Rohre, Kanäle und Geräte werden nicht geprüft. Geländer und Möbel werden nur am Namen geprüft, und die Teile eines zusammengesetzten Bauteils
  werden nicht nach ihrer Form beurteilt.
- Namen werden auf Schwedisch, Dänisch, Norwegisch, Englisch und Deutsch verstanden. Der Name eines Proxy-Bauteils wird nicht geprüft,
  `sand bedding` müssen Sie also selbst beurteilen.
- Ohne Wände im Modell lässt sich die Lage der Räume nicht prüfen. Die Karte sagt es, und auch, wie viele Formen sich nicht lesen ließen.
- Die App ändert nie von selbst eine Klasse. Sie können auch [eine KI fragen](fraga-modellen.md), aber sie kann sich irren.
- Die Karten zeigen höchstens fünf Beispiele je Befund.
- Die Prüfungen sagen nichts über Eigenschaften und Anforderungen. Prüfen Sie diese gegen eine [IDS-Datei](cad-bim.md#the-apps-ids-files).

Stimmt ein Befund nicht mit Ihrem eigenen Urteil überein? Teilen Sie es uns mit [Rückmeldung geben](testa.md#rückmeldung-geben) mit.
