# Modellera

I *Rita* bygger och ändrar du modeller. Modellen är IFC hela vägen, så den kan öppnas i andra program. Inget ändras förrän du har
godkänt.

## Så börjar du

1. Gå till *Hantera*, tryck på *Ny datamängd* och välj *Ny byggnadsmodell*. Eller öppna en modell du redan har.
2. Gå till *Rita* och välj *2D*.
3. Tryck på *Lägg till* i verktygsraden, välj *Vägg* och klicka där väggen börjar och slutar. Fortsätt runt huset. Esc avslutar.
4. Lägg till dörrar och fönster genom att klicka i väggen, och sedan bjälklag och tak.
5. Titta på stegen under *Ändringar* till höger. Tryck på *Förhandsvisa* och sedan på *Godkänn*.

Förhandsvisningen säger till om det nya står i vägen för en dörr eller ett fönster, eller går in i något annat, till exempel en kanal genom en balk.

## Ändra det som finns

Välj en byggdel och tryck på *Ändra* till höger för namn, mått, material och klass. I verktygsraden finns flytta, kopiera, vrid, förläng och
ta bort. Flyttar du en vägg frågar appen om taket och bjälklaget ska följa med.

*Objekt* visar en del för sig, till exempel en dörr med handtag och lås. Ändrar du en typ ändras alla av samma typ.

## Exakta mått

Skriv måttet med siffror medan du ritar, eller öppna *Exakt inmatning*. *Fästning* gör att punkten hamnar i hörn och på linjer.

## Ur en ritning

1. Hämta ritningen som PDF i *Inhämta* och öppna modellen i *Rita*, *2D*.
2. Öppna *Underlag* och välj sidan under *Lägg till underlag*. Har filen en plan per våning väljer du alternativet med en våning per sida: sidorna läggs på
   varandra efter stomlinjerna, och nivåerna läses ur sektion och fasad.
3. Tryck på *Bygg delar*. Appen föreslår väggar, dörrar, fönster, pelare och rum. Det osäkra är märkt, med skälet.
4. Lägg förslagen i *Ändringar*, förhandsvisa och godkänn. När väggarna finns i modellen kan bjälklag och tak byggas under
   *Ur sektion och fasad*.

Höjderna tas ur sektioner och fasader i samma PDF, och vid varje höjd står sidan den kommer från. Det ingen ritning visar är antaget:
kontrollera det. Hål i bjälklag, golv på olika nivåer, ramper, räcken och takterrasser läses ur planens texter, nivåer och kryss, och hålen jämförs
med sektionen. För trapporna föreslås hål i bjälklaget ovanför.

Ett blad med flera ritningar läses var för sig, i den skala som står vid varje ritning. Är en våning delad på två blad lägger du båda på våningen: appen fogar
ihop dem efter stomlinjer och delningslinje, och säger till om de inte stämmer.

## Bra att veta

- Steg som väntar finns kvar när du stänger appen. *Avvisa* tar bort dem.
- Ett godkänt steg kan ångras.
- Välj typer hellre än att rita varje byggdel för sig. Då kan du ändra alla på en gång.
- Ge modellen läge med *Placera på kartan* tidigt, innan du ritar mycket.
- Vägar, järnvägar och broar ritas efter en linje. De finns i samma meny.
- Kan appen inte göra ett steg säger den varför. Resten av stegen finns kvar.
- Modellen kan också ändras med kod eller med AI. Stegen hamnar då i samma lista, se [AI i appen](ai.md).

## Mer hjälp

[Se en modell](cad-bim.md), [Är IFC-klasserna rätt?](ifc-klasser.md) och listan över [modelloperationer](modelloperationer.md).
