# Fragen und Antworten

## Wo sind meine Daten?

Im Browser auf Ihrem Computer, in dem Browser und Profil, die Sie verwenden. Nichts wird gesendet. Wenn Sie die Browserdaten löschen, ist alles weg.
Erstellen Sie deshalb eine Sicherungskopie, siehe [Speichern und sichern](anvandarguide.md#speichern-und-sichern).

## Brauche ich das Internet?

Für das meiste nicht. Das Netz ist nötig, wenn Sie offene Daten, Hintergrundkarten und einige Ergänzungen wie Python abrufen. Die App fragt beim ersten
Mal, und Ihre Antwort ändern Sie in *Verwalten* unter *Arbeitsbereich* und *Internetzugriff*. Ergänzungen werden gespeichert und funktionieren danach
ohne Netz.

## Darf ich die App bei der Arbeit verwenden?

Ja, wenn die Nutzung nicht kommerziell ist, zum Beispiel in einer Behörde, einer Gemeinde, einer Schule oder einem gemeinnützigen Verein. Kommerzielle
Nutzung braucht eine Erlaubnis. Siehe [Lizenzen](licenser.md) (auf Englisch).

## Wie aktualisiere ich?

Laden Sie die neue ZIP-Datei herunter und entpacken Sie sie in einen neuen Ordner. Ihre Daten bleiben, denn sie sind im Browser. *Nach Aktualisierungen
suchen* in der Hilfe sagt, ob es eine neue Version gibt. Im Web erhalten Sie die neue Version von selbst. Bittet die App Sie, die Seite neu zu laden,
tun Sie es.

## Warum ist der Arbeitsbereich leer?

Der Browser speichert Daten je Adresse. Die App in einem Ordner, die App im Web und die App in einem anderen Browser haben jeweils einen eigenen
Arbeitsbereich. Mit einer Sicherungskopie ziehen Sie um.

## Worin unterscheidet sich Firefox von Edge und Chrome?

Den portablen Ordner und verknüpfte Dateien gibt es nur in Edge und Chrome. Alles andere funktioniert in allen dreien.

## Wie große Dateien verträgt die App?

Der Arbeitsspeicher des Computers setzt die Grenze. Einige Millionen Zeilen gehen in Edge und Chrome gut. Schließen Sie andere Tabs, wenn Sie ein großes
Modell öffnen.

## Warum funktioniert eine API nicht?

Meist, weil der Dienst die Antwort nicht von einem Browser lesen lässt (CORS). Laden Sie die Datei von Hand oder über die Brücke herunter, siehe
[Daten abrufen](kallor.md). Manche Dienste verlangen auch einen Schlüssel.

## Warum brauchen R und Python beim ersten Mal so lange?

Sie werden beim ersten Mal entpackt oder heruntergeladen. Danach geht es schneller. Hängenden Code stoppen Sie mit *R neu starten*.

## Kann ich die App in mehreren Tabs öffnen?

Ja, aber ändern Sie denselben Datensatz nicht gleichzeitig in zwei Tabs. Was zuletzt gespeichert wird, gilt.

## Kann eine andere Datei auf dem Computer meine Daten lesen?

In Edge und Chrome teilen sich alle HTML-Dateien, die Sie vom Computer öffnen, denselben Speicher. Öffnen Sie deshalb keine unbekannten HTML-Dateien, wenn
Sie sensible Daten in der App haben. Schlüssel sind immer verschlüsselt. Siehe [Sicherheit](sakerhet.md) (auf Englisch).

## Warum stimmen Maße oder Lage des Modells nicht?

Die Datei kann die falsche Einheit haben, oder ihr fehlt die Lage. Messen Sie etwas Bekanntes. Die Lage berichtigen Sie mit *Auf der Karte platzieren* in
*Zeichnen*. Eine Zeichnung in DXF hat oft keine Einheit.

## Kann die App von einem eigenen Webserver laufen?

Ja. Legen Sie den Ordner unverändert auf einen statischen Webserver. Mit https lässt sich die App auch installieren und R-Code unterbrechen.

## Wie richte ich die App für eine Organisation ein?

Ändern Sie die Datei `dataspatium.config.js` neben `index.html`:

```js
globalThis.DATASPATIUM_CONFIG = {
  tier: 'bim-gis',
  language: 'de',
  server: { baseUrl: 'https://cde.example.org', name: 'Unser Dataregium' },
};
```

- `tier` ist die höchste Stufe, die wählbar ist: `documents`, `bim-gis` oder `experimental`.
- `language` ist die Sprache, bevor eine gewählt wurde.
- `server` wird beim ersten Mal als Quelle hinzugefügt. Er wird erst angesprochen, wenn ihn jemand öffnet.

Heben Sie eine Kopie der Datei auf. Eine neue Version der App hat eine neue Datei ohne Ihre Einstellungen.

## Steht die Antwort hier nicht?

Fragen Sie über [Rückmeldung geben](testa.md#rückmeldung-geben).
