# Modell ur ofullständigt underlag

Om äldre hus finns ofta bara några foton, en gammal ritning och det någon minns. Här låter du en AI göra ett första utkast till modell av
det, och du bestämmer vad som godtas. Du behöver en AI-leverantör, se [Fråga modellen med AI](fraga-modellen.md#2-lägg-till-en-leverantör).
Alla val förklaras i [Ny byggnad från en uppdragsbeskrivning](cad-bim.md#ny-byggnad-från-en-uppdragsbeskrivning).

## 1. Samla det du har

Skriv en lista med två spalter: det du vet (uppmätt eller läst på en ritning) och det du tror. Den blir både underlag och facit. En
ritning med måttsatta linjer är värd mest. Ett foto visar material, antal våningar och form, men inga säkra mått.

## 2. Skapa modellen

1. Gå till *Inhämta* och välj *Ny byggnadsmodell*.
2. Skriv det du vet i *Beskriv byggnaden (valfritt)*, till exempel "ett bostadshus i tegel från 1920-talet med sadeltak".
3. Tryck på *Skapa modellen* och sedan på *Bygg från uppdragsbeskrivningen med AI*.

## 3. Ge AI:n underlaget

1. Fyll i det du vet under *Byggnadens uppgifter*. Lämna resten tomt eller på *Vet inte*, så frågar AI:n.
2. Välj *Syfte* och *Skede*, här *Befintlig byggnad*. Börja med *Skiss* under *Noggrannhet* när underlaget är tunt.
3. Välj under *Bifoga som* vad bilden är, till exempel *Ritning* eller *Fasad mot norr*, och tryck på *Bifoga bilder
   eller ritningar*. JPEG, PNG och PDF går bra, högst sexton bilder. De skickas till AI-leverantören.
4. Tryck på *Planera och bygg*.

## 4. Svara och granska

- AI:n frågar när något viktigt saknas. Svara det du vet, och skriv "vet inte" hellre än att gissa.
- Läs AI:ns svar till slut: där står också vad som är osäkert. Skriv av det i din lista, för
  modellen själv skiljer inte på uppmätt och antaget.
- Tryck på *Förhandsvisa* och jämför med foton och ritning. Ta bort steg som är fel, eller be om en rättning.
- Tryck på *Godkänn* när du är nöjd. Först då ändras modellen.

Bygg sedan vidare för hand (se [Modellera med musen](cad-bim.md#modellera-med-musen)) eller med *Ändra* i AI-panelen.

## Vad appen inte kan

- Den mäter inte i foton. Mått som inte står i underlaget är AI:ns antaganden eller dina svar.
- En skannad ritning läses som en bild. Kontrollera alltid längd och bredd mot ritningens mått.
- Den ser inte det som är dolt: stomme, isolering och grund bakom ytan.
- Den gör ingen modell av många foton (fotogrammetri). Har du ett [punktmoln](cad-bim.md#punktmoln) kan appen visa det.
- Två försök med samma underlag kan ge olika modeller. Spara underlaget och svaren om du ska jämföra.
