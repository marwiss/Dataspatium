# AI i appen

En AI kan svara på frågor om en modell, plan eller karta, föreslå ändringar och bygga ett första utkast. Appen har ingen egen AI. Du väljer
en molntjänst eller en modell på din egen dator. Använder du redan ett AI-program på datorn kan det också
[arbeta i appen](ai-chatt.md).

## Så börjar du

1. Öppna en modell i *Rita* och öppna *Fråga AI* till höger.
2. Tryck på *Leverantörer* och lägg till en, med nyckel om den kräver det.
3. Välj *Läge*, skriv vad du vill och skicka. Appen frågar om lov första gången.
4. Läs svaret och kontrollera det i modellen.

| Läge | Vad AI:n gör |
|---|---|
| *Fråga* | Läser och svarar. Ändrar inget |
| *Ändra* | Föreslår steg, som du förhandsvisar och godkänner |
| *Bygg från beskrivning* | Gör ett utkast ur text, foton och ritningar |
| *Kontrollera* | Jämför modellen med foton och skriver fynd |

AI:n godkänner aldrig något själv. Den kan inte heller publicera eller signera.

## Nyckeln

Nyckeln sparas bara tills du stänger appen, eller krypterad med en lösenfras som du väljer. Den skrivs aldrig i loggar och följer
aldrig med när du delar något.

## Vad som skickas

Din fråga och de delar av modellen som AI:n läser skickas till leverantören du valt. Bilder skickas bara när du bifogar dem. Välj
*Endast lokal* under *Policy* om inget får lämna datorn. Då går det bara att använda en modell på din egen dator.

## Bra att veta

- Ett svar som låter säkert kan vara fel. Titta på vad AI:n slog upp.
- Be om en sak i taget. Säg vilken våning eller vilken byggdel du menar.
- Säg till AI:n att skriva vad den antar, till exempel mått som inte finns i underlaget.
- En lokal modell är oftast sämre än de stora molntjänsterna, särskilt på att ändra.
- AI-assistenten, som styr hela appen, finns i nivån *Experimentell*.
- Medan en AI eller ett program på datorn arbetar i appen står det överst vad som görs och i vilket läge, med *Stopp* bredvid. Vyn följer
  med, om du inte själv skriver eller ritar. Det som ändras märks: `+` nytt, `~` ändrat och `−` borttaget. I rutan där du godkänner syns
  förslaget i vyn bakom.
- Allt som en AI har gjort står i loggen längst ned, under *AI:n*. Därifrån går du till det som ändrades eller ångrar det.

## Mer hjälp

[Låt en AI-chatt styra appen](ai-chatt.md), [Fråga modellen med AI](fraga-modellen.md), [Modell ur ofullständigt underlag](ofullstandigt-underlag.md) och
[Licenser](licenser.md#ai-villkoren).
