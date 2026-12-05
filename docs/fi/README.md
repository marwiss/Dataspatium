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

## Digitaaliset kaavat

![Digitaalinen yleiskaava Muokkaa-tilassa: alueet kartalla ja kaavan tasot vieressä](../images/oversiktsplan.png)

- **Ruotsalaiset asemakaavat** kansallisen määrittelyn 4.1 mukaan haetaan Lantmäteriet-viraston paikkatietoalustalta, kunnan
  WFS-palvelusta tai tiedostosta, ja ne näytetään kaavakarttana Boverketin väreillä, merkinnöillä ja selitteellä. Määräykset luetaan
  Boverketin kaavamääräysluetteloa vasten.
- **Uusi asemakaava:** piirrä kaavan raja, käyttötarkoitusalueet ja ominaisuusalueet kohdistuksella ja tarkoilla mitoilla, valitse
  määräykset luettelosta ja vie kaava toimituksena.
- **Kaava 3D:nä:** jokaisesta alueesta tulee tilavuus suurimpaan sallittuun korkeuteen asti, Lantmäterietin korkeusmallilla ja
  maastossa ortokuvan tai taustakartan kanssa. Muita aineistoja voi asettaa maastoon, ja alueita valitaan suorakulmiolla.
- **Yleiskaavat** Boverketin mallin mukaan: GeoPackage, kaavaselostus ja metatiedot pidetään yhdessä yhtenä kaavana. Valitse
  kannanotto, niin sen alueet korostuvat, ja napsauta aluetta, niin siellä pätevät kannanotot näytetään. Uuden yleiskaavan voi
  rakentaa tekoälyllä kuvauksen pohjalta.
- **Tarkista** kaava määrittelyn vaatimuksia ja luetteloa vasten sovelluksessa ja palvelimella, ja avaa se QGIS:ssä sovelluksen
  tyyleillä. Myös muiden Pohjoismaiden kaavat luetaan.

![Asemakaava kaavakarttana Boverketin väreillä ja merkinnöillä](../images/detaljplan.png)

## Rakennusmallit ja BIM

![IFC-malli 3D:nä Muokkaa-tilassa tarkastimen ja mallinnustyökalujen kanssa](../images/byggnadsmodell.png)

- **Näe ja ymmärrä:** IFC2X3, IFC4 ja IFC4X3 3D:nä kerroksineen, ominaisuuksineen, määrineen, luokituksineen, leikkauksineen,
  näkymäkuutioineen ja kävelyineen rakennuksen läpi, sekä suodattimet järjestelmän, vastuullisen osapuolen ja tilan mukaan. Myös
  DXF-piirustukset luetaan.
- **Mallinna:** seinät, laatat, ovet, ikkunat ja kerroksiset tyypit piirretään kerroskohtaisessa pohjakuvanäkymässä kohdistuksella,
  tarkoilla mitoilla ja vaihe vaiheelta peruttavina. Tarkastin muuttaa ominaisuuksia, materiaaleja ja luokitusta. Samat operaatiot
  ovat Pythonissa (`dm_changeset`) ja tekoälyn käytössä. Jokainen muutos esikatsellaan, tarkistetaan ja hyväksytään sinun toimestasi,
  ja sovellus kirjoittaa natiivia IFC:tä IfcOpenShellillä.
- **Tarkista:** IFC-skeemaa, IDS:ää ja buildingSMARTin sääntöjä vasten, rakennusosien törmäykset ja versioiden erot.
- **Tontti ja lupa:** sijoita rakennus kartalle, tarkista se kaavaa vasten mallinnuksen aikana (sijainti, korkeus ja rakennusala) ja
  kokoa aineisto toiminnolla *Ready for a building permit*.
- **Koko rakentamisprosessi:** ilmastoselvitys ja materiaali-inventaario mallista, Ruotsin kaavoitus- ja rakennuslain mukainen
  tarkastussuunnitelma mallin tarkastuspisteinä ja puhelin työmaalla. Mallin voi avata FreeCADissa tai Bonsaissa ja yhdistää takaisin.
- **Tekoäly:** kysy mallista, anna tekoälyn ehdottaa muutoksia tai rakentaa kuvauksen pohjalta omalla avaimellasi tai omalla
  tietokoneellasi toimivalla mallilla. Tekoäly ehdottaa; sinä hyväksyt.

## Dataregium ja OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) on palvelin, johon rakennushanke kokoaa mallinsa, asiakirjansa ja asiansa, ja se on
rakennettu yhdessä sovelluksen kanssa. Sen avulla:

- hankkeen ISO 19650:n mukaiset tietosäiliöt näkyvät *Hallitse*-tilassa tunnuksen, tilan, revision ja vaiheen kanssa. Haet version,
  työskentelet sovelluksen kopiossa ja lähetät takaisin uuden version tai muutosehdotuksen, jonka palvelin yhdistää;
- osoitat ongelmat 3D:nä asioina, ja puhelin luo työmaalla asioita valokuvineen;
- mallit ja kaavat tarkistetaan hankkeen tietovaatimuksia vasten, ja tarkastussuunnitelmat allekirjoitetaan palvelimella;
- teet kyselyjä palvelimen IFC-graafiin, haet hankkeen paikkatiedot ja päätät hankkeen luovutukseen ylläpitoon.

Sovellus noudattaa buildingSMARTin avoimia OpenCDE-rajapintoja ja toimii jokaisen niitä noudattavan palvelimen kanssa:

| Rajapinta | Mitä sovellus tekee |
|---|---|
| Foundation API 1.0 | Kirjautuminen OAuth2:lla ja PKCE:llä sekä palvelimen tarjonta |
| BCF API 3.0 ja 2.1 | Asiat kommentteineen ja 3D-näkymineen |
| Documents API 1.0 | Asiakirjat ja versiot aineistoina sekä uudet versiot takaisin |

Dataregiumin laajennukset näytetään vain, kun palvelin ilmoittaa ne. Palvelimen on sallittava CORS sovelluksen alkuperästä ja
rekisteröitävä sovellus julkiseksi asiakkaaksi.

## Tasot ja julkaisut

Sovelluksessa on kolme toisiinsa perustuvaa tasoa: *Documents* (data, analyysi, kaaviot ja asiakirjat), *BIM + GIS* (myös kartat,
kaavat, graafit, mallit ja asiat) ja *Experimental* (myös mallinnus, tekoäly ja uusin). Alempi taso piilottaa toimintoja mutta
säilyttää kaiken datan. Julkaisut ovat saman sarjan beetoja, ja Dataspatium ja Dataregium julkaistaan samana päivänä; saman tason
asiakas ja palvelin toimivat yhdessä. Sovellus kertoo, kun uudempi julkaisu on saatavilla.

## Ohje, virheet ja ehdotukset

Kaikki sovelluksen käytöstä on sovelluksen käsikirjassa seitsemällä kielellä ja haulla: paina **?** oikeassa yläkulmassa tai **F1**.
Siellä on myös peruskurssi, ja **Ctrl+K** avaa komentopaletin, joka löytää kaiken. Monissa valintaikkunoissa on oma ?-painike oikeaan
kohtaan.

Ilmoita virheet ja toiveet *Issues*-kohtaan täällä GitHubissa: selain, Dataspatiumin versio (kohdassa ?) ja mitä teit, mutta ilman
henkilötietoja ja salaisuuksia. Miten osallistumiset otetaan vastaan, kerrotaan tiedostossa [CONTRIBUTING.md](../../CONTRIBUTING.md).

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
