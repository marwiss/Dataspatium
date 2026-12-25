# Das Modell mit KI befragen

Hier stellen Sie Fragen zu einem Gebäudemodell in gewöhnlichen Worten und prüfen die Antwort im Modell. Die KI liest das Modell, ändert aber
nichts. Was der Bereich sonst noch kann, steht in [KI zum Modell fragen](cad-bim.md#ask-ai-about-the-model) (auf Englisch).

## Was Sie brauchen

Die App hat keine eigene KI. Sie brauchen einen Schlüssel für einen Cloud-Dienst oder ein KI-Modell, das auf Ihrem eigenen Computer läuft, zum
Beispiel mit Ollama. Ein Cloud-Dienst berechnet meist jede Frage, und Ihre Frage und die Teile des Modells, die die KI liest, werden dorthin
gesendet. Wählen Sie *Nur lokal* unter *Richtlinie*, wenn nichts den Computer verlassen darf.

## 1. Beispiel öffnen

Gehen Sie zu *Importieren*, wählen Sie *Beispielmodelle* und klicken Sie bei AC20-FZK-Haus (KIT) auf *Importieren*. Gehen Sie dann zu
*Bearbeiten*.

## 2. Anbieter hinzufügen

1. Öffnen Sie oben im rechten Bereich *KI fragen* und klicken Sie auf *Anbieter*. In einem schmalen Fenster ist der Bereich geschlossen: Öffnen
   Sie ihn oben rechts mit *Eigenschaften ein- oder ausblenden*.
2. Klicken Sie auf *Anbieter hinzufügen*. Wählen Sie den Dienst in *Ausgehen von*, geben Sie den *API-Schlüssel* ein und klicken Sie auf
   *Schlüssel testen*.
3. Klicken Sie auf *Speichern*. Wo der Schlüssel bleibt, steht in [Der Schlüssel und das Modell](cad-bim.md#the-key-and-the-model) (auf Englisch).

## 3. Fragen und prüfen

1. Lassen Sie *Modus* auf *Fragen*, schreiben Sie die Frage und klicken Sie auf *Fragen*. Beim ersten Mal bittet die App um Ihre Einwilligung.
2. Lesen Sie die Antwort und die Zeilen darunter. Sie zeigen, was die KI im Modell nachgeschlagen hat. Eine Antwort ohne Nachschlagen ist
   geraten.
3. Klicken Sie auf *5 Bauteile markieren* (die Zahl richtet sich nach der Antwort), und die 3D-Ansicht zeigt, wovon die Antwort handelt. Fehlt
   die Schaltfläche, verlassen Sie sich nicht auf die Antwort.

Fragen für den Anfang und die richtigen Antworten für das Beispiel:

| Frage | Richtige Antwort |
|---|---|
| Wie viele Türen hat das Modell? | 5 |
| Wie viele Fenster hat das Modell? | 11 |
| Wie viele Räume hat das Modell? | 7 |
| Welchen Feuerwiderstand haben die Türen? | Das Modell sagt es nicht: Das Feld FireRating ist da, aber leer |

## Messen, wie oft die Antworten stimmen

Unter *Anbieter* hat jeder Anbieter die Schaltfläche *Fragensatz*. Sie stellt mehrmals Fragen mit bekannten Antworten zu demselben Beispielhaus
und zählt richtige, falsche und verweigerte Antworten. Vorher sagt sie, wie viele Aufrufe es werden.

## Was die App nicht kann

- Sie kann nicht garantieren, dass die Antwort stimmt. Stellen Sie wichtige Fragen noch einmal mit anderen Worten, und zählen Sie selbst in
  *Tabelle* nach.
- Die KI weiß nur, was im Modell steht. Fehlt etwas, soll sie es sagen, aber sie kann trotzdem raten.
- Lange Antworten werden gekürzt. Fragen Sie dann nach einem Geschoss oder einer Klasse auf einmal.
- Nicht jedes KI-Modell sieht Bilder. Eines, das keine sieht, antwortet nur aus den Daten des Modells.
- Eine Frage prüft das Modell nicht gegen Gesetze oder Anforderungen. Das tun [die Prüfungen](cad-bim.md#validate-the-model).
