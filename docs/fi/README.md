[Svenska](../../README.md) · [Dansk](../da/README.md) · [Norsk bokmål](../nb/README.md) · [Norsk nynorsk](../nn/README.md) · **Suomi** · [Íslenska](../is/README.md) · [English](../en/README.md)

<img src="../../src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE -asiakas

Dataspatium on datan, kaavojen ja rakennusmallien ohjelma, jonka avaat tavallisessa selaimessasi. Tuot taulukon, kartan,
asemakaavan, IFC-mallin tai viranomaisen tilastoja, muokkaat ja tarkistat niitä, teet kaavioita ja raportteja ja jaat tuloksen.
Kaikki tapahtuu omalla tietokoneellasi ilman asennusta, tiliä tai palvelinta, ja sovellus kysyy ennen kuin se käyttää internetiä.
OpenCDE-palvelimen, kuten [Dataregiumin](https://github.com/marwiss/Dataregium), kautta jaat malleja, asiakirjoja ja asioita
rakennushankkeen kanssa.

![Dataspatium Muokkaa-tilassa taulukon kanssa Ruotsin kunnista](../images/bearbeta.png)

## Lataa ja aloita

1. **Lataa.** Hae ZIP-tiedosto kohdasta *Assets* [uusimmassa julkaisussa](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Pura.** Napsauta hiiren oikealla ja valitse *Pura kaikki* (Windows) tai kaksoisnapsauta (macOS). Sovellus ei toimi ZIP-tiedoston
   sisältä.
3. **Avaa.** Kaksoisnapsauta tiedostoa `index.html` ja valitse Edge, Chrome tai Firefox, jos Windows kysyy. Ensimmäisellä kerralla
   valitset kielen, ja sen jälkeen tarjotaan **Peruskurssi**, noin kymmenen minuutin kierros kaikissa tiloissa esimerkkidatalla.
4. **Tuo dataa.** *Nouda*-tilassa pudotat tiedoston pinnalle tai valitset *Example data* ja napsautat *Tuo*. Taulukko näyttää ensin
   rivit ja sitten sarakkeet painikkeella *Seuraava*.
5. **Jatka.** Ylhäällä olevat tilat ovat työn vaiheet: *Hallitse*, *Hae*, *Muokkaa*, *Tarkista*, *Analysoi*, *Visualisoi*, *Vie* ja
   *Jaa*.

Aineistot tallentuvat selaimeen omalle tietokoneellesi. Ota säännöllisesti varmuuskopio kohdassa *Hallitse > Työtila*; se on
ZIP-tiedosto, jonka voi palauttaa samalle tai toiselle tietokoneelle. Sovellus on myös verkossa, <https://marwiss.github.io/Dataspatium/>,
jossa sen voi asentaa omaksi sovellukseksi, ja silloin se toimii ilman verkkoa.

## Mitä tarvitaan

- Edge tai Chrome 120 tai uudempi tai Firefox 128 tai uudempi, Windowsissa, macOS:ssä tai Linuxissa. Safaria ei tueta.
- Noin 300 Mt levytilaa ja 4 Gt muistia (8 Gt suurille malleille). Ei ylläpitäjän oikeuksia.
- Internetiä vain siihen, minkä itse valitset, suostumuksesi jälkeen: avoimet rajapinnat ja kartat, palvelin, GitHub, tekoälypalvelu
  ja tarvittaessa haettavat osat (Python, IfcOpenShell ja lisää R-paketteja).

## Mitä voit tehdä

- **Nouda** tiedostoja yli viidessäkymmenessä muodossa (taulukot, paikkatieto, kaavat, mallit, pistepilvet, asiakirjat ja kuvat),
  tilastoja ja paikkatietoa avoimista rajapinnoista Pohjoismaissa ja Euroopassa, tietokantoja tietokoneen sillan kautta ja dataa
  puhelimesta.
- **Hallitse** aineistoja kansioissa ja tunnisteilla paikoissa selain, kansio tietokoneella ja OpenCDE-palvelin.
- **Hae** ja listaa rivejä ilman koodia.
- **Muokkaa** taulukoita, karttoja, kaavoja, graafeja, malleja, asiakirjoja ja kuvia painikkeilla. Jokainen vaihe tallentuu
  reseptiin, jonka voi perua ja ajaa uudelleen uudelle datalle.
- **Tarkista** taulukot sääntöjä vasten, mallit IFC-skeemaa ja IDS:ää vasten, rakennusosien törmäykset, versioiden erot ja kaavat
  määräyksiä vasten.
- **Analysoi** R:llä, Pythonilla, SQL:llä, säännöllisillä lausekkeilla ja muistikirjoilla tai tilastolomakkeilla, jotka kirjoittavat
  koodin puolestasi.
- **Visualisoi** kaavioilla, kartoilla, koontinäytöillä ja pohjista tehdyillä asiakirjoilla (Word, PDF, HTML, PowerPoint, Markdown ja
  LaTeX).
- **Vie** tiedostoja tietokoneelle ja **Jaa** paketteja, verkkosivuja, GitHubiin, palvelimelle ja puhelimiin, aina henkilötietojen
  tarkistuksen jälkeen.

## Kaavat, rakennukset ja rakentamisprosessi

- **Kaavat:** ruotsalaiset asemakaavat ja yleiskaavat Boverketin määrittelyjen mukaan luetaan, piirretään, muokataan, näytetään 3D:nä
  maastossa ja viedään; myös pohjoismaiset kaavat luetaan.
- **Rakennusmallit:** IFC 3D:nä ominaisuuksineen, määrineen, leikkauksineen ja versioiden vertailuineen. Mallinnat hiirellä
  kerroskohtaisessa pohjakuvanäkymässä (seinät, laatat, ovet, ikkunat ja tyypit), Python-koodilla tai tekoälyllä, ja sovellus
  kirjoittaa natiivia IFC:tä. Jokainen muutos esikatsellaan ja tarkistetaan ennen kuin hyväksyt sen.
- **Tontti ja lupa:** rakennus sijoitetaan kartalle ja tarkistetaan kaavaa vasten mallinnuksen aikana, ja *Ready for a building
  permit* kokoaa tarkistukset ennen hakemusta.
- **Työmaa:** Ruotsin kaavoitus- ja rakennuslain mukainen tarkastussuunnitelma muuttuu mallin tarkastuspisteiksi, ja puhelin lukee
  mallin palvelimelta ja luo työmaalla asioita valokuvineen.
- **Tekoäly:** kysy mallista, anna tekoälyn ehdottaa muutoksia tai rakentaa kuvauksen pohjalta omalla avaimellasi tai omalla
  tietokoneellasi toimivalla mallilla. Tekoäly ehdottaa; sinä hyväksyt.

## Palvelinta vasten

Dataspatium on buildingSMARTin avointen OpenCDE-rajapintojen asiakas ja toimii jokaisen niitä noudattavan palvelimen kanssa:

| Rajapinta | Mitä sovellus tekee |
|---|---|
| Foundation API 1.0 | Kirjautuminen OAuth2:lla ja PKCE:llä sekä palvelimen tarjonta |
| BCF API 3.0 ja 2.1 | Asiat kommentteineen ja 3D-näkymineen |
| Documents API 1.0 | Asiakirjat ja versiot aineistoina sekä uudet versiot takaisin |

[Dataregium](https://github.com/marwiss/Dataregium) on palvelin, joka on rakennettu yhdessä sovelluksen kanssa. Sen laajennukset (ISO
19650:n mukaiset tietosäiliöt, mallien muutosehdotukset, IFC-graafi, paikkatieto, tarkastussuunnitelmat ja hallinta) näytetään vain,
kun palvelin ilmoittaa ne. Palvelimen on sallittava CORS sovelluksen alkuperästä ja rekisteröitävä sovellus julkiseksi asiakkaaksi.

## Tasot ja julkaisut

Sovelluksessa on kolme toisiinsa perustuvaa tasoa: *Documents* (data, analyysi, kaaviot ja asiakirjat), *BIM + GIS* (myös kartat,
kaavat, graafit, mallit ja asiat) ja *Experimental* (myös mallinnus, tekoäly ja uusin). Alempi taso piilottaa toimintoja mutta
säilyttää kaiken datan. Julkaisut ovat saman sarjan beetoja, ja Dataspatium ja Dataregium julkaistaan samana päivänä; saman tason
asiakas ja palvelin toimivat yhdessä. Sovellus kertoo, kun uudempi julkaisu on saatavilla.

## Käsikirja ja ohje

Kaikki sovelluksen käytöstä on sovelluksen käsikirjassa seitsemällä kielellä ja haulla: paina **?** oikeassa yläkulmassa tai **F1**.
Siellä on myös peruskurssi, ja **Ctrl+K** avaa komentopaletin, joka löytää kaiken. Monissa valintaikkunoissa on oma ?-painike oikeaan
kohtaan.

## Tietoturva ja henkilötiedot

- Ei verkkokutsuja ilman toimintaasi ja suostumustasi käyttötarkoitusta kohden. Käynnistys ei koskaan kysy.
- Avaimet ja salalauseet tallennetaan vain salattuina, ei koskaan selväkielisinä.
- Tallentamasi jää selaimeen, kunnes viet tai jaat sen. Kaikki sovelluksesta lähtevä tarkistetaan ensin, ja henkilötiedot voi
  säilyttää, pseudonymisoida tai poistaa kopiosta.
- Uhkamalli ja kontrollit ovat käsikirjassa kohdassa Tietoturva. Haavoittuvuus ilmoitetaan [SECURITY.md](../../SECURITY.md):n mukaan.

## Rajoitukset

- Sovellus on avattava puretusta kansiosta tai verkkopalvelimelta.
- Verkkopalveluihin, jotka eivät salli kutsuja selaimista (CORS), päästään vain sillan kautta.
- Muisti asettaa rajan: pari miljoonaa riviä aineistoa kohden, ja hyvin suuret mallit voivat olla selaimelle liian raskaita.
- Kansiosta avattuna R:ää ja Pythonia ei voi keskeyttää kesken laskennan, vain käynnistää uudelleen.
- Koko sovellus on tehty tietokoneille; puhelimessa on Dataspatium Mobiili, <https://marwiss.github.io/Dataspatium/m/>.

## Virheet ja ehdotukset

Ilmoita virheet ja toiveet *Issues*-kohtaan täällä GitHubissa: selain, Dataspatiumin versio (kohdassa ?) ja mitä teit, mutta ilman
henkilötietoja ja salaisuuksia. Miten osallistumiset otetaan vastaan, kerrotaan tiedostossa [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Kehitys

- Staattinen verkkosovellus ilman käännösvaihetta ja ilman node.js:ää, joka toimii `file://`-osoitteesta tai mistä tahansa
  staattisesta verkkopalvelimesta, esimerkiksi `python -m http.server 8080 --bind 127.0.0.1`.
- Jokainen aineisto on SQLite-tiedosto (sql.js) IndexedDB:ssä. R toimii WebR:ssä ja Python Pyodidessa, molemmat workereissa, ja IFC
  luetaan web-ifc:llä ja IfcOpenShellillä.
- Kaikki sovelluksen oma koodi on klassisia skriptejä tiedoston `src/boot.js` järjestyksessä; kolmannen osapuolen osat haetaan
  komennoilla `python tools/fetch_vendor.py` ja `python tools/wrap_assets.py`.
- Testit ajetaan komennolla `powershell -File tools/run-tests.ps1` tai `tools/run-tests.sh` headless-Edgessä ja -Firefoxissa, eivätkä
  ne koskaan käytä verkkoa.

## Lisenssi

Dataspatiumin oma koodi, dokumentaatio ja esiasetukset on lisensoitu [PolyForm Strict 1.0.0](../../LICENSE) -lisenssillä: vapaita
käyttää ei-kaupallisiin tarkoituksiin myös viranomaisissa ja julkisissa laitoksissa, mutta niitä ei saa muuttaa tai levittää
edelleen ilman kirjallista lupaa. Lisenssinantaja on GitHub-tilin [marwiss](https://github.com/marwiss) takana oleva tekijä.
Asetustiedostolla `dataspatium.config.js` on 0BSD-lisenssi. Hakemiston `vendor/` kolmannen osapuolen osilla on omat lisenssinsä, ks.
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md); R ja GPL-lisensoidut R-paketit levitetään muuttamattomina.
