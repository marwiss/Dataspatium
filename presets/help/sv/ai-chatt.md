# Låt en AI-chatt styra appen

Har du ett AI-program på datorn, till exempel Claude, Claude Code eller VS Code, kan det arbeta i appen medan du ser på. Du skriver i
chatten vad du vill. AI:n läser i appen direkt, och allt som ändrar något godkänner du i appen först.

Det går på två sätt. Till Claude på datorn finns ett tillägg som du installerar en gång. Andra program ansluter genom bryggan, ett litet
program som du själv startar.

## Claude på datorn, med tillägget

1. Hämta [dataspatium.mcpb](https://github.com/MarWiss/Dataspatium/releases/latest/download/dataspatium.mcpb).
2. Dubbelklicka på filen. Claude visar vad tillägget är och vad det får göra. Tryck på "Install". Öppnas inget väljer du i Claude
   Settings, Extensions, Advanced settings och "Install Extension…" och pekar ut filen.
3. Har du appen i en mapp i stället för på webben skriver du sökvägen till `index.html` i tilläggets inställning "The app's address".
4. Skriv i chatten: "Öppna Dataspatium". Appen öppnas i webbläsaren och frågar om den ska kopplas ihop. Svara *Ja, koppla ihop*. Appen
   frågar också om internetåtkomst, eftersom den ska tala med ett program på datorn.
5. Be om det du vill, till exempel "Vilka datamängder har jag?"

Inget annat behöver installeras. På en dator som sköts av en organisation kan administratören ha stängt av tillägg.

## Andra program, utan tillägg

1. Gå till *Hantera*, välj *Arbetsyta* och tryck på *Koppla en AI-chatt* under *Internetåtkomst*. Där står hur du gör på din dator.
2. Starta bryggan. I Windows dubbelklickar du på `start-bridge.cmd`. På Mac och Linux kör du `sh start-bridge.sh` i en terminal, och då
   behövs Python 3. Har du appen i en mapp ligger filerna i `tools`. På webben hämtar du dem där knappen sitter.
3. Appen öppnas och frågar. Svara *Ja, koppla ihop*. Har du redan appen öppen kan du i stället klistra in länken från bryggans fönster.
4. Välj ditt AI-program, tryck på *Kopiera texten* och klistra in den där appen säger.
5. Be om något i chatten. Appen säger till när ett program ansluter.

Låt bryggans fönster stå öppet så länge du arbetar. Laddar du om appen trycker du Enter i fönstret för en ny länk. Startar du om bryggan
får den en ny nyckel, och då klistrar du in en ny text i AI-programmet.

## På surfplatta och telefon, genom servern

En chatt på en surfplatta når inte en brygga på datorn. Den kan i stället gå genom en Dataregium-server, om den som sköter servern har
slagit på det för ditt konto. Annars syns inget val.

1. Öppna appen från webben och logga in på servern i *Inhämta*.
2. Tryck på *Koppla en AI-chatt* och sedan på *Slå på genom* med serverns namn. Du loggar in en gång till, eftersom det här har en egen
   behörighet.
3. Be om något i chatten. Anslutningen till servern ska vara tillagd där. Appen frågar innan chatten får läsa något.

Det Claude frågar efter går från appen genom servern till Anthropic. Låt fliken vara synlig bredvid chatten. Bryts nätet ansluter appen
igen av sig själv. Chatten får sitt svar när ändringen är sparad i webbläsaren. Bara en flik åt gången är kopplad, och *Stäng av* i samma ruta kopplar från.

## Godkänn det som ändras

Ett kommando som ändrar något stannar i appen tills du har svarat. Du ser vem som frågar, vad som ska göras och varje steg. Säger du nej
ändras inget, och AI:n får veta det. AI:n kan aldrig godkänna, publicera eller signera något åt dig.

## Se vad AI:n gör

Medan AI:n arbetar står det i raden överst vad den gör och i vilket läge. Vyn går dit AI:n är, men står kvar medan du själv skriver eller
ritar. Slå av det med *Följ AI:n* i loggen. Det AI:n vill ändra visas i vyn bakom frågan när det går, och det den har ändrat märks ut i
tabellen, på kartan och i modellen.

- *Stopp* avbryter det som pågår, även en lång körning, och slår av styrningen. Det som redan är ändrat står kvar.
- Loggen öppnar du genom att trycka på texten i raden, eller med fliken *AI:n* i *Logg*. Där står varje kommando med tid, vem som bad om det
  och vad som ändrades. *Visa* tar dig dit, och *Ångra* tar tillbaka den senaste ändringen i en datamängd.
- Där står också det som din egen kod, dina flöden och AI:n i en modell har kört. Lösenord och nycklar skrivs aldrig in. Loggen ligger
  bara i webbläsaren, och du kan spara eller rensa den.

## Stäng av

- Styrningen är av varje gång du öppnar appen. Slå av den tidigare med *Låt program på datorn styra appen via bryggan* i *Hantera*,
  under *Internetåtkomst*. Där ser du också vilka program som är anslutna.
- *Koppla från* i *Inhämta*, under *Databas via bryggan*, släpper bryggan helt.
- Stäng bryggans fönster, eller stäng av tillägget i Claude, så kan inget ansluta.

## Vad som skickas

Det AI:n läser i appen går till företaget bakom AI-programmet, precis som det du skriver i chatten. Det gäller tabeller, modeller och allt
annat du har i arbetsytan. Koppla därför inte ihop dem när arbetsytan har något som inte får lämna datorn. Ett projekt på en
Dataregium-server som bara tillåter lokal AI är stängt för en chatt utifrån, och det är den som förvaltar projektet på servern som kan ändra
det. Appen, bryggan och tillägget skickar själva inget över nätet.

## Bra att veta

- Svara bara ja om det är du som just har startat bryggan eller bett Claude öppna appen.
- Namnet på programmet är det som programmet själv uppger.
- Tar ett kommando mer än ungefär 50 sekunder får AI:n ett nummer och hämtar svaret senare. Be den avbryta om du ångrar dig. Det som är
  påbörjat blir helt klart eller inte alls.
- En chatt som bara finns på webben når inte appen genom bryggan, bara genom en server som har det påslaget.
- Tillägget är nytt. Fungerar det inte hos dig, använd bryggan och [skriv till oss](testa.md).

## Mer hjälp

[Kommandona](kommandon.md) som AI:n kan använda, [AI i appen](ai.md) och [säkerheten](sakerhet.md).
