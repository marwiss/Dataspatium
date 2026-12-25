# Graphen

Ein Graph besteht aus Punkten (Knoten) mit Verbindungen (Kanten), zum Beispiel wer mit wem arbeitet oder wie die Teile eines Gebäudes
zusammenhängen.

## So fangen Sie an

1. Legen Sie einen Graphen in *Importieren* ab: GraphML, GEXF, JSON oder Cypher. Wenn Sie zwei Tabellen haben, wählen Sie eine davon in *Verwalten*
   und klicken Sie auf *Graph aus Tabellen erstellen*.
2. Gehen Sie zu *Bearbeiten*. Ein großer Graph erscheint zuerst als Übersicht mit einer Gruppe je Art.
3. Öffnen Sie eine Gruppe mit einem Doppelklick. *Nachbarn anzeigen* zeigt, was mit dem gewählten Knoten verbunden ist.
4. Klicken Sie auf einen Knoten, um rechts seine Angaben zu sehen.

*Analysieren* hat zwei Tabs für Graphen. *Graph* rechnet ohne Code, zum Beispiel welche Knoten die wichtigsten sind und welcher Weg zwischen zweien
der kürzeste ist. *Cypher* stellt Fragen in der Sprache Cypher.

## Das IFC-Modell als Graph

Ein Gebäudemodell lässt sich auch als Graph zeigen: Bauteile, Räume, Systeme und Eigenschaften und wie sie zusammenhängen. Dies gehört zur Stufe
*Experimentell* und steht unter *Graph* in der Ansicht des Modells. Liegt das Modell auf einem Dataregium-Server, können Sie den Graphen des Servers
auf dieselbe Weise abfragen.

## Gut zu wissen

- Sie können den Graphen in *Bearbeiten* ändern: Knoten hinzufügen, verbinden und löschen. Jede Änderung lässt sich rückgängig machen.
- Von einem großen Graphen wird immer nur ein Teil gezeichnet. Die Berechnungen umfassen den ganzen Graphen.
- Wo die Knoten liegen, hat meist keine Bedeutung. Es kommt auf die Verbindungen an.
- Neo4j ist eine Quelle in *Importieren*. Abfragen von dort lesen nur.

## Weitere Hilfe

[Suchen](soka.md) und [Befehle](kommandon.md) (auf Englisch).
