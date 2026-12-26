# Die App von einem KI-Chat steuern lassen

Haben Sie ein KI-Programm auf dem Computer, zum Beispiel Claude, Claude Code oder VS Code, kann es in der App arbeiten, während Sie zusehen.
Sie schreiben im Chat, was Sie möchten. Die KI liest in der App sofort, und alles, was etwas ändert, geben Sie zuerst in der App frei.

Es gibt zwei Wege. Für Claude auf dem Computer gibt es eine Erweiterung, die Sie einmal installieren. Andere Programme verbinden sich über
die Brücke, ein kleines Programm, das Sie selbst starten.

## Claude auf dem Computer, mit der Erweiterung

1. Laden Sie [dataspatium.mcpb](https://github.com/MarWiss/Dataspatium/releases/latest/download/dataspatium.mcpb) herunter.
2. Doppelklicken Sie auf die Datei. Claude zeigt, was die Erweiterung ist und was sie darf. Klicken Sie auf „Install“. Öffnet sich nichts,
   wählen Sie in Claude Settings, Extensions, Advanced settings und „Install Extension…“ und dann die Datei.
3. Liegt die App in einem Ordner statt im Web, schreiben Sie den Pfad zu `index.html` in die Einstellung „The app's address“ der Erweiterung.
4. Schreiben Sie im Chat: „Öffne Dataspatium“. Die App öffnet sich im Browser und fragt, ob sie sich verbinden soll. Antworten Sie *Ja,
   verbinden*. Die App fragt auch nach dem Internetzugriff, da sie mit einem Programm auf dem Computer sprechen soll.
5. Bitten Sie um etwas, zum Beispiel „Welche Datensätze habe ich?“

Sonst muss nichts installiert werden. Auf einem Computer, den eine Organisation verwaltet, können Erweiterungen abgeschaltet sein.

## Andere Programme, ohne Erweiterung

1. Gehen Sie zu *Verwalten*, wählen Sie *Arbeitsbereich* und klicken Sie unter *Internetzugriff* auf *KI-Chat verbinden*. Dort steht, was auf
   Ihrem Computer zu tun ist.
2. Starten Sie die Brücke. Unter Windows doppelklicken Sie auf `start-bridge.cmd`. Auf Mac und Linux führen Sie `sh start-bridge.sh` in einem
   Terminal aus; dafür ist Python 3 nötig. Liegt die App in einem Ordner, sind die Dateien in `tools`. Im Web laden Sie sie dort herunter, wo
   die Schaltfläche ist.
3. Die App öffnet sich und fragt. Antworten Sie *Ja, verbinden*. Ist die App schon offen, können Sie stattdessen den Link aus dem Fenster der
   Brücke einfügen.
4. Wählen Sie Ihr KI-Programm, klicken Sie auf *Text kopieren* und fügen Sie den Text dort ein, wo die App es sagt.
5. Bitten Sie im Chat um etwas. Die App meldet, wenn sich ein Programm verbindet.

Lassen Sie das Fenster der Brücke offen, solange Sie arbeiten. Laden Sie die App neu, drücken Sie im Fenster die Eingabetaste für einen neuen
Link. Starten Sie die Brücke neu, bekommt sie einen neuen Schlüssel, und Sie fügen einen neuen Text in das KI-Programm ein.

## Auf dem Tablet oder Telefon, über den Server

Ein Chat auf einem Tablet erreicht keine Brücke auf dem Computer. Er kann stattdessen über einen Dataregium-Server gehen, wenn dessen
Verwaltung das für Ihr Konto eingeschaltet hat. Sonst wird die Wahl nicht angezeigt.

1. Öffnen Sie die App im Web und melden Sie sich in *Importieren* am Server an.
2. Klicken Sie auf *KI-Chat verbinden* und dann auf *Über … einschalten* mit dem Namen des Servers. Sie melden sich noch einmal an, da dies
   eine eigene Berechtigung hat.
3. Bitten Sie im Chat um etwas. Die Verbindung zum Server muss dort hinzugefügt sein. Die App fragt, bevor der Chat etwas lesen darf.

Wonach Claude fragt, geht von der App über den Server an Anthropic. Lassen Sie den Tab neben dem Chat sichtbar. Bricht das Netz ab, verbindet
sich die App von selbst wieder. Es ist immer nur ein Tab verbunden, und *Ausschalten* im selben Fenster trennt ihn.

## Änderungen freigeben

Ein Befehl, der etwas ändert, wartet in der App, bis Sie geantwortet haben. Sie sehen, wer fragt, was getan werden soll und jeden Schritt.
Sagen Sie nein, ändert sich nichts, und die KI erfährt es. Die KI kann nie etwas für Sie freigeben, veröffentlichen oder signieren.

## Sehen, was die KI tut

Während die KI arbeitet, steht in der Leiste oben, was sie tut und in welchem Bereich. Die Ansicht geht dorthin, wo die KI ist, bleibt aber
stehen, während Sie selbst schreiben oder zeichnen. Das schalten Sie mit *Der KI folgen* im Protokoll aus. Was die KI ändern will, zeigt nach
Möglichkeit die Ansicht hinter der Frage, und was sie geändert hat, ist in der Tabelle, auf der Karte und im Modell gekennzeichnet.

- *Stoppen* bricht ab, was gerade läuft, auch einen langen Lauf, und schaltet die Steuerung aus. Was schon geändert ist, bleibt.
- Das Protokoll öffnen Sie mit einem Klick auf den Text in der Leiste oder mit dem Tab *Die KI* in *Protokoll*. Es enthält jeden Befehl mit
  der Zeit, wer darum gebeten hat und was geändert wurde. *Anzeigen* führt dorthin, und *Rückgängig* nimmt die letzte Änderung in einem
  Datensatz zurück.
- Dort steht auch, was Ihr eigener Code, Ihre Abläufe und die KI in einem Modell ausgeführt haben. Passwörter und Schlüssel werden nie
  hineingeschrieben. Das Protokoll bleibt im Browser, und Sie können es speichern oder leeren.

## Ausschalten

- Die Fernsteuerung ist bei jedem Öffnen der App aus. Früher schalten Sie sie mit *Programmen auf diesem Computer erlauben, die App über die
  Brücke zu steuern* in *Verwalten* unter *Internetzugriff* aus. Dort sehen Sie auch, welche Programme verbunden sind.
- *Verbindung trennen* in *Importieren* unter *Datenbank über die Brücke* löst die Brücke ganz.
- Schließen Sie das Fenster der Brücke oder schalten Sie die Erweiterung in Claude ab, dann kann sich nichts verbinden.

## Was gesendet wird

Was die KI in der App liest, geht an das Unternehmen hinter dem KI-Programm, ebenso wie das, was Sie im Chat schreiben. Das gilt für Tabellen,
Modelle und alles andere im Arbeitsbereich. Verbinden Sie beides deshalb nicht, wenn der Arbeitsbereich etwas enthält, das den Computer nicht
verlassen darf. Ein Projekt auf einem Dataregium-Server, das nur eine lokale KI erlaubt, ist für einen Chat von außen geschlossen; ändern kann
das, wer das Projekt auf dem Server verwaltet. Die App, die Brücke und die Erweiterung senden selbst nichts über das Netz.

## Gut zu wissen

- Antworten Sie nur mit Ja, wenn Sie selbst gerade die Brücke gestartet oder Claude gebeten haben, die App zu öffnen.
- Der Name des Programms ist der, den das Programm selbst nennt.
- Dauert ein Befehl länger als etwa 50 Sekunden, bekommt die KI eine Nummer und holt die Antwort später. Bitten Sie sie abzubrechen, wenn Sie
  es sich anders überlegen. Was begonnen hat, wird ganz ausgeführt oder gar nicht.
- Ein Chat, den es nur im Web gibt, erreicht die App nicht über die Brücke, nur über einen Server, auf dem das eingeschaltet ist.
- Die Erweiterung ist neu. Funktioniert sie bei Ihnen nicht, nehmen Sie die Brücke und [schreiben Sie uns](testa.md).

## Weitere Hilfe

[Die Befehle](kommandon.md), die die KI verwenden kann, [KI in der App](ai.md) und [die Sicherheit](sakerhet.md).
