# Kontrollera

I *Kontrollera* prövar du det du har mot krav: tabeller mot regler, modeller mot IDS och lagkrav, planer mot landets katalog. Du får
en lista med fynd, och varje fynd kan visas där det finns.

## Så börjar du

1. Välj en datamängd och gå till *Kontrollera*. För en byggnadsmodell finns tre frågor överst. Tryck på *Är filen hel?* först.
2. Öppna *Alla kontroller* och välj själv, till exempel *Modellhälsa*, som visar vad som saknas eller är fel i filen.
3. Välj ett fynd och visa det i modellen eller tabellen.
4. Rätta i *Rita* eller *Bearbeta* och kör kontrollen igen.

## Kontroller för modeller

| Kontroll | Svarar på |
|---|---|
| *Validera modellen* | Följer filen IFC-schemat och kraven i en IDS-fil? |
| *Grunduppgifter* | Finns namn, våningar, läge och annat som mottagaren behöver? |
| *IFC-klasser* | Har byggdelarna rätt klass? Se [guiden](ifc-klasser.md) |
| *Krockar* | Går två byggdelar in i varandra? |
| *Brister* | Vad är fel, samlat, och vad kan appen rätta? |
| *Jämför versioner* | Vad är nytt, ändrat och borttaget sedan förra versionen? |

## Kontroller för lov och lag

Vilka kontroller som finns beror på landet du har valt, se [Land och regler](anvandarguide.md#land-och-regler). Med Sverige valt finns till
exempel *Redo för bygglov* och *Regler med paragraf*. Danmark, Norge, Finland, Island och Tyskland har sina egna, och de tyska visas bara
för den som har valt Tyskland. Varje svar anger vilken paragraf det bygger på.

## IDS

En IDS-fil är en lista med informationskrav som datorn kan pröva. Använd beställarens fil, en av appens mallar eller gör en egen. Välj
filen under *Validera modellen*. Resultatet visar vilka byggdelar som inte klarar kravet och varför.

## Bra att veta

- Inga fynd betyder inte att allt är rätt. Det betyder att just de kontrollerna inte hittade något.
- Saknas en uppgift i modellen säger appen att kravet inte går att bedöma. Den gissar inte.
- En kontroll ersätter inte en sakkunnig eller ett beslut från en myndighet.
- Ett fynd kan bli ett ärende till den som ska rätta det.

## Mer hjälp

[Ärenden och kontrollplan](arenden.md), [Planer](planer.md) och [Bearbeta tabeller](bearbeta.md#regler).
