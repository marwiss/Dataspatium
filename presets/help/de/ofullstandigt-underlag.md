# Ein Modell aus unvollständigen Unterlagen

Von älteren Häusern gibt es oft nur einige Fotos, eine alte Zeichnung und das, woran sich jemand erinnert. Hier lassen Sie eine KI daraus einen
ersten Entwurf eines Modells machen, und Sie entscheiden, was übernommen wird. Sie brauchen einen KI-Anbieter, siehe
[Das Modell mit KI befragen](fraga-modellen.md#2-anbieter-hinzufügen). Jede Auswahl ist in
[Ein neues Gebäude nach einer Beschreibung](cad-bim.md#a-new-building-from-a-brief) erklärt (auf Englisch).

## 1. Sammeln, was Sie haben

Schreiben Sie eine Liste mit zwei Spalten: was Sie wissen (gemessen oder aus einer Zeichnung abgelesen) und was Sie vermuten. Sie dient als
Unterlage und später zum Vergleich. Am meisten wert ist eine Zeichnung mit Maßen. Ein Foto zeigt Materialien, Zahl der Geschosse und Form, aber
keine sicheren Maße.

## 2. Modell erstellen

1. Gehen Sie zu *Importieren* und wählen Sie *Neues Gebäudemodell*.
2. Schreiben Sie unter *Gebäude beschreiben (freiwillig)*, was Sie wissen, zum Beispiel „ein Backsteinhaus aus den 1920er Jahren mit Satteldach“.
3. Klicken Sie auf *Modell erstellen* und danach auf *Mit KI nach der Beschreibung bauen*.

## 3. Der KI die Unterlagen geben

1. Füllen Sie unter *Angaben zum Gebäude* aus, was Sie wissen. Lassen Sie das Übrige leer oder auf *Unbekannt*, dann fragt die KI.
2. Wählen Sie *Zweck* und *Stadium*, hier *Bestandsgebäude*. Beginnen Sie mit *Skizze* unter *Detaillierungsgrad*, wenn die Unterlagen dünn sind.
3. Wählen Sie unter *Anhängen als*, was das Bild ist, zum Beispiel *Zeichnung* oder *Nordfassade*, und klicken Sie auf *Bilder oder Zeichnungen
   anhängen*. JPEG, PNG und PDF sind möglich, höchstens sechzehn Bilder. Sie werden an den KI-Anbieter gesendet.
4. Klicken Sie auf *Planen und bauen*.

## 4. Antworten und durchsehen

- Die KI fragt, wenn etwas Wichtiges fehlt. Antworten Sie, was Sie wissen, und schreiben Sie lieber „weiß ich nicht“, als zu raten.
- Lesen Sie die Antwort der KI am Ende: Sie sagt auch, was unsicher ist. Übernehmen Sie das in Ihre Liste, denn das Modell selbst unterscheidet
  nicht zwischen gemessen und angenommen.
- Klicken Sie auf *Vorschau* und vergleichen Sie mit den Fotos und der Zeichnung. Entfernen Sie falsche Schritte, oder bitten Sie um eine
  Berichtigung.
- Klicken Sie auf *Freigeben*, wenn Sie zufrieden sind. Erst dann ändert sich das Modell.

Bauen Sie danach von Hand weiter (siehe [Mit der Maus modellieren](cad-bim.md#modelling-with-the-mouse), auf Englisch) oder mit *Ändern* im
KI-Bereich.

## Was die App nicht kann

- Sie misst nicht in Fotos. Maße, die nicht in den Unterlagen stehen, sind Annahmen der KI oder Ihre Antworten.
- Eine gescannte Zeichnung wird als Bild gelesen. Prüfen Sie Länge und Breite immer an den Maßen der Zeichnung.
- Sie sieht nicht, was verborgen ist: Tragwerk, Dämmung und Fundament hinter der Oberfläche.
- Sie macht kein Modell aus vielen Fotos (Photogrammetrie). Eine [Punktwolke](cad-bim.md#point-clouds) kann die App anzeigen, wenn Sie eine haben.
- Zwei Versuche mit denselben Unterlagen können verschiedene Modelle ergeben. Heben Sie Unterlagen und Antworten auf, wenn Sie vergleichen möchten.
