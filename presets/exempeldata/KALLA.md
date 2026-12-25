# Exempeldata

Exemplen i Inhämta under *Exempeldata*. Översiktsplanen, detaljplanen och huset ligger på samma plats: huset står i
detaljplanens bostadsområde, och planområdet ligger i Lomma kommun, som översiktsplanen omfattar, och i dess
utbyggnadsområde för bostäder i Björreds vångar. Allt utom tabellen byggs av `python -I tools/build_examples.py <mapp>`,
som hämtar källorna till en egen mapp utanför repot, läser dem och skriver filerna här; sedan `python -I tools/wrap_local.py`.

| Fil | Vad | Källa | Licens | Verklig eller exempel |
|---|---|---|---|---|
| `befolkning-kommuner-2024.csv` | Folkmängd 31 december 2024 och landareal 1 januari 2025 per kommun | SCB, Statistikdatabasen (BE0101N1, MI0802) | CC0 | Verklig |
| `lomma-op-2020.geojson` | Översiktsplan 2020 för Lomma kommun, Plankarta 2030, i utbytesformatet Översiktsplan 2.0 | Lomma kommun, öppna data; kommungränsen från SCB | CC0 | Verklig, bearbetad |
| `lomma-dp-bjorreds-vangar.geojson` | Detaljplan för del av Björred 9:1 m.fl. (Björreds vångar etapp I) i Detaljplan 4.1 | Lomma kommun, öppna data (pågående detaljplaner) | CC0 | Planområdet verkligt, bestämmelserna ett exempel |
| `bjorreds-vangar-hus.ifc` | Ett litet enbostadshus i IFC4, placerat på en tomt i detaljplanen | buildingSMART International, Sample-Test-Files | CC BY 4.0 | Verklig exempelmodell, bearbetad |
| `fardigstallda-lagenheter-2024.json` | Färdigställda lägenheter i nybyggda hus 2024 per kommun och hustyp, SCB:s svar i JSON-stat 2.0 | SCB, Statistikdatabasen (BO0101) | CC0 | Verklig |
| `kommungrannar.cypher` | Kommunerna och vilka som gränsar till varandra, som Cypher-skript för Neo4j | Uträknat ur SCB:s Digitala gränser (`presets/geo/kommuner.geojson`) | CC0 | Uträknad |

Kartlagret bland exemplen är *Kommungränser (SCB)* i `presets/geo/` (se `presets/geo/KALLA.md`).

## SCB

Statistikdatabasen, https://www.statistikdatabasen.scb.se/, via API:t https://api.scb.se/OV0104/v1/doris/sv/ssd/:
tabellen BE0101N1 (folkmängden, som tabellen hade sedan tidigare), `MI/MI0802/Areal2025` (landareal i kvadratkilometer,
arealtyp 01, år 2025) och `BO/BO0101/BO0101A/LghReHustypAr` (färdigställda lägenheter, BO0101A5, år 2024). SCB: "Vi
använder licensen CC0 för dessa data". JSON-filen är SCB:s svar som det är, utan svarets kontaktuppgift.

## Lomma kommun

Lomma kommuns öppna data (https://catalog.lomma.se/, även på dataportal.se), båda under CC0 1.0 enligt katalogen:

- *Översiktsplan 2020 – Plankarta 2030* (https://catalog.lomma.se/store/1/resource/159), GeoPackage i SWEREF 99 13 30,
  hämtad från https://catalog.lomma.se/store/1/resource/164 den 28 november 2026 (SHA-256 `eae62e88fabe9fedff587f211e5725217931866a156c7e49bf767c2735188b53`).
- *Pågående detaljplaner i Lomma kommun* (https://catalog.lomma.se/store/1/resource/198), GeoPackage i WGS 84, hämtad från
  https://catalog.lomma.se/store/1/resource/201 samma dag (SHA-256 `60692fc82925a40d20256d68bc12a1fbdab1d1c75129993d845b868f21244906`).

Bearbetning av översiktsplanen: Lommas 23 lager har förts in i kategorier i Boverkets ÖP-katalog 2.3 (till exempel
*Utbyggnadsområde bostäder* som Mark- och vattenanvändning, Bostadsbebyggelse; *Ekologisk korridor* som Utvecklingsinriktning,
Grön- och blåstruktur; *Översvämningsområde* som Klimatrelaterade risker, Risk för översvämning). Placeringen i katalogen
är exemplets, inte kommunens. Delar med samma text är sammanslagna till ett objekt, linjerna förenklade till en meter, ytor som då skulle korsa eller ligga på
varandra sammanslagna och flisor under två kvadratmeter borttagna (Respekt landsbygd och Respekt kustzon), spetsar under tolv
grader avskurna där de är smalare än fem meter (Respekt landsbygd, Respekt kustzon och Omvandlingskompensation, sammanlagt cirka 1 300
kvadratmeter av 56 kvadratkilometer),
lägen utanför kommunen (ett fel i källan) borttagna, och kommungränsen ur SCB:s Digitala gränser (CC0, förenklad) är planens
geometri. Planens datum och underlag är ur kommunens eget dokument (https://lomma.se/download/18.1d612326194d82b988323dfd/1740401279519/%C3%96versiktsplan.pdf): antagen av kommunfullmäktige den
3 mars 2022, länsstyrelsens granskningsyttrande den 28 oktober 2021 (dnr 401-32036-2021, sidan 227 i filen).
Kommunen har upprättat en miljökonsekvensbeskrivning; exemplet hänvisar till den sammanfattning som står i samma fil, sidorna 222–226, för hela
beskrivningen har inte hittats på kommunens webbplats (sökt 23 december 2026). Teknisk infrastruktur och Järnväg har i utbytesformatet
varken precisering eller kompletterande innehållstyp (OP-JSON-061); kommunens beskrivningar av fördröjningsdammarna, skyddsområdena,
tågstationerna och upplagen är därför utelämnade och finns i källan. Planen är inte digital från början, och en sådan levereras med bara
sin plangeometri (OP-JSON-032): exemplet har ändå områdena, för att visa dem, och exporten utelämnar dem. Arbetet
började i juni 2016; dagen anges inte och är satt till den första i månaden. När planen fick laga kraft är inte utrett.

Bearbetning av detaljplanen: planområdet, namnet, syftet, diarienumret (SBN 2022:388.214) och samrådet i december 2022 är
kommunens. Användningarna B (bostäder), GATA och NATUR och egenskapsbestämmelserna (högsta nockhöjd 9 meter, största
byggnadsarea 250 m² per fastighet och prickmark mot gatan) är ett exempel som Dataspatium har ritat inne i planområdet
med bestämmelser ur Boverkets planbestämmelsekatalog (`presets/plan/`); de är inte kommunens planförslag.

## buildingSMART

*Building-Architecture.ifc* ur Sample-Test-Files (https://github.com/buildingSMART/Sample-Test-Files), mappen
`IFC 4.0.2.1 (IFC 4 ADD2 TC1)/Simple-Scene`, commit `8832bddc04d8597d69e6a414e5f67a65e8b3b626` (SHA-256
`8790a1e193e82b8e7e7f337ec2633cd40f2120590317a1443503a25b079e2e80`). Licens: CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). Källangivelse: "© buildingSMART International Ltd.".

Ändringar av Dataspatium: filen heter `bjorreds-vangar-hus.ifc`; personen i ägarhistoriken är ersatt med appens neutrala
användare (inget namn); `IfcProjectedCRS` är SWEREF 99 13 30 + RH 2000 (EPSG:3008) och `IfcMapConversion` placerar modellen
utan vridning på en tomt i detaljplanens bostadsområde, som appens `set_site` skriver det; platsernas latitud, longitud och
höjd och byggnadens höjd är satta. Höjden, 10 meter över havet, är ungefärlig. Geometrin är oförändrad.

## Kommungrannar

Två kommuner är grannar när deras ytor i `presets/geo/kommuner.geojson` delar minst en sträcka av gränsen; att bara mötas
i en punkt räcker inte. Gränsens längd är summan av de gemensamma sträckorna i kilometer. Gränserna är förenklade för
tematiska kartor och följer land, så kommuner som bara består av öar (Ekerö, Gotland, Lidingö, Tjörn och Öckerö) får
inga grannar, och grannar som bara möts över vatten saknas. Skriptet följer APOC:s exportform (`UNIQUE IMPORT ID` är
kommunkoden) och går att köra i Neo4j.

## Exempelmodeller

Exempelmodellerna i Inhämta under *Exempelmodeller* (beslut F580, F581 a, F582 a). Katalogen är `sampleModels` i
`presets/presets.js`. De fem som följer med appen byggs av `python -I tools/build_sample_models.py <mapp>`, som hämtar
originalen till en egen mapp utanför repot, kontrollerar deras SHA-256 och skriver filerna här; sedan
`python -I tools/wrap_local.py`. De övriga hämtas av appen vid behov, oförändrade, efter samtycke till Komponenter, från en
fast commit, och kontrolleras mot sin SHA-256 innan de används. Allt lästes och kontrollerades 2026-12-19.

### Följer med appen

| Fil | Källa | Licens | SHA-256 för originalet | SHA-256 i appen |
|---|---|---|---|---|
| `ac20-fzk-haus.ifc` | KIT, http://www.ifcwiki.org/images/e/e3/AC20-FZK-Haus.ifc | fri användning med källangivelse | `70cc8ff245fc0894201d96496c031005a5cbd7a96b22d8a1b87c5a883fb77994` | samma (oförändrad) |
| `simple-scene-building-structural.ifc` | Sample-Test-Files, Simple-Scene, Building-Structural | CC BY 4.0 | `db64895488aad4eab082c8292f5632145b0fc864c0642d4fe667404882bacf27` | `05a5e65373c616a48103d2574c82240e7fd313f8ea5fa5886fb316cd4030ad3e` |
| `simple-scene-building-hvac.ifc` | Sample-Test-Files, Simple-Scene, Building-Hvac | CC BY 4.0 | `22891586f153793d098811caec8a510cd404f6c2f1979fb329eeeebc3f475642` | `d240c5523fbca11b7e5761211c901c30dda09def539cc540125e8c81609a603b` |
| `simple-scene-infra-road.ifc` | Sample-Test-Files, Simple-Scene, Infra-Road | CC BY 4.0 | `a3cb29433d7176bd31ff7535a596b5d7cd4eb7f2fb0eb6eee451612063c1f167` | `5df3d7a8ab0c9b7f28ba86b106e8aa4f3b3ccefd5ad6117cf2fc5c8642301f0c` |
| `simple-scene-infra-bridge.ifc` | Sample-Test-Files, Simple-Scene, Infra-Bridge | CC BY 4.0 | `97e84cb93e07bfbedbc1bdc57aef161f4998e09accd77175dd0561af2ab4ffab` | `d363ce5d1c28708cbdb4e0879e959e3fbee1ae04490fc257445d415bfb6690a3` |

KIT (Karlsruher Institut für Technologie), https://www.ifcwiki.org/index.php?title=KIT_IFC_Examples. Villkoren i
https://www.ifcwiki.org/index.php?title=Template:Example-Source: "These examples are made by the Institute for Applied
Computer Science (IAI) at the Karlsruhe Institute of Technology (KIT), and are for unrestricted use. If you use these examples
for publications, please provide the following source: Institute for Automation and Applied Informatics (IAI) / Karlsruhe
Institute of Technology (KIT) or Institut für Automation und angewandte Information / Karlsruher Institut für Technologie".
Filen är oförändrad byte för byte, också radsluten (CRLF; `.gitattributes` låter den vara).

buildingSMART International, Sample-Test-Files (https://github.com/buildingSMART/Sample-Test-Files), mappen
`IFC 4.3.2.0 (IFC 4.3 ADD2)/Simple-Scene`, commit `5030f652e85d3e679b392fcb38bfa3328d6d9f79`. Licens
(`LICENSE` i samma commit): "(C) buildingSMART International Ltd. This work is licensed under the Creative Commons Attribution
4.0 International License." Källangivelse: "(C) buildingSMART International Ltd.".

Ändringar av Dataspatium i de fyra Simple-Scene-filerna: personen i IfcPerson (#3) är ersatt med appens neutrala användare
(`IFCPERSON('user','User',$,$,$,$,$,$)`, inget namn), och FILE_DESCRIPTION har fått raden `Comment [Changed by Dataspatium:
the person in IfcPerson replaced with a neutral user without a name; nothing else changed]`. Alla andra rader är originalets
byte för byte; skriptet vägrar om något mer skulle ändras.

### Hämtas vid behov

Adresserna börjar med en fast commit:

- Simple-Scene: `https://raw.githubusercontent.com/buildingSMART/Sample-Test-Files/5030f652e85d3e679b392fcb38bfa3328d6d9f79/IFC%204.3.2.0%20(IFC%204.3%20ADD2)/Simple-Scene/`
- Community: `https://media.githubusercontent.com/media/buildingsmart-community/Community-Sample-Test-Files/9246c02f479e39f928ce11545f89c9b53023a932/` (Git LFS)
- IfcOpenHouse: `https://raw.githubusercontent.com/cvillagrasa/IfcOpenHouse/de9f2b725ed4b804e9c6ecab87d2b88a2ea0f2fd/`
- Dataspatiums spegel: `https://raw.githubusercontent.com/marwiss/dataspatium-exempelmodeller/ff8e7f4a402c0a82208b8dc504b246ecb93745b9/`

Alla fyra svarar med `Access-Control-Allow-Origin: *`, också för `Origin: null` (file://).

| Modell | Sökväg | Byte | SHA-256 | Licens |
|---|---|---|---|---|
| Simple-Scene Building-Architecture | `Building-Architecture.ifc` | 141 965 | `96e7103812b15b65eb1fd7802d36b9962833485dce5ead4f440bbf529530881d` | CC BY 4.0 |
| Simple-Scene Building-Landscaping | `Building-Landscaping.ifc` | 1 073 991 | `93253acebf6c2d9bfeb1300c3c8d2fdf663ea24746e5cddb8392aaf50f9a0ca8` | CC BY 4.0 |
| Simple-Scene Infra-Rail | `Infra-Rail.ifc` | 161 670 | `c9073051e17796b8b59f96cf268207f4011c08eedeaa791774480c33e9defbb3` | CC BY 4.0 |
| Simple-Scene Infra-Plumbing | `Infra-Plumbing.ifc` | 350 835 | `a6ac7a0f4c80c91f04a1a66b73899be064f9c3992b2e886c92f0e3145c0ca50f` | CC BY 4.0 |
| Simple-Scene Infra-Electrical | `Infra-Electrical.ifc` | 120 043 | `39eebb4612c303e5db5adbab54cdf31ab5f04e02b1887ee49953257fa903a544` | CC BY 4.0 |
| Simple-Scene Infra-Landscaping | `Infra-Landscaping.ifc` | 2 348 837 | `378f25564c4fc969225370e322e8ec0d16ce52239e68dd5572e4681879e33fca` | CC BY 4.0 |
| Old Faithful Interchange | `IFC 4.3.2.0 (IFC 4.3)/old_faithful_interchange/old_faithful_interchange_4x3.ifc` | 2 536 696 | `481e161508c1f145f23ae0aed9857564b9b494c25c9e831e998b93908f1b1239` | MIT |
| Chesapeake Bay Bridge-Tunnel | `IFC 4.3.2.0 (IFC 4.3)/Chesapeake Bay Bridge-Tunnel IFC Model/chesapeake_bay_bridge_tunnel_4x3.ifc` | 26 280 215 | `b7fcf20aa8f977aa66ea38e0d11ef982967103f76312841d9fe0ccd5f5d1158f` | MIT |
| Gymzaal Amersfoort | `IFC 4.0.2.1 (IFC 4)/Example project location/example project location.ifc` | 2 959 580 | `2c12c00c675e43fb872af8bec583c29e887e75a40c614d8585abcc2baf7590ed` | CC BY 4.0 |
| IfcOpenHouse | `ifc/IfcOpenHouse.ifc` | 1 016 090 | `6e3bb9e0074b1c098c0074b4f8ea6036a5198b93deeb036df7c99ea73f1f0932` | Apache-2.0 |
| AC20-Institute-Var-2 (KIT) | `kit/AC20-Institute-Var-2.ifc` | 10 934 237 | `cfb2124497b25d9a72101075e84be0feb44ff669cb1bd3251be11efebeea945c` | KIT, som ovan |
| AC-20-Smiley-West (KIT) | `kit/AC-20-Smiley-West-10-Bldg.ifc` | 6 109 213 | `26734e67bdc0fd2ab30cb560bddc279a0a4f23eb4d28861509524e4bbe201c48` | KIT, som ovan |
| BIM4LCA ARK bostadshus i trä | `bim4lca/ARK_NordicLCA_Housing_Timber_As-built_Archicad.ifc` | 11 469 393 | `4ee7ebc8a960ffb930349d14fb6c47fa912000781b469e45d17618ecbb31732d` | CC BY-SA 4.0 |
| BIM4LCA STRUC bostadshus i trä | `bim4lca/STRUC_NordicLCA_Housing_Timber_BuildingPermit.ifc` | 1 926 780 | `26aad2086dc1b7328f2dfde9f088f35d4db743aef5346a7d8e921e5e2d37904f` | CC BY-SA 4.0 |
| BIM4LCA ELE bostadshus i trä | `bim4lca/ELE_NordicLCA_Housing_Timber_BuildingPermit.ifc` | 1 440 329 | `f9d60d9facd0d3bfbb3066e0797fce16763134bcadb4510f3f66a4ac44ef915d` | CC BY-SA 4.0 |
| BIM4LCA STRUC kontor i betong | `bim4lca/STRUC_NordicLCA_Office_Concrete_BuildingPermit.ifc` | 3 244 855 | `c36f33de483c6c0aa9917d281dbbdff0727ca051c586922463277e59fd59801b` | CC BY-SA 4.0 |
| BIM4LCA STRUC kontor i trä | `bim4lca/STRUC_NordicLCA_Office_Timber_BuildingPermit.ifc` | 2 459 650 | `3beff5c872c55184e0747e5c5faf17bbb5cd6877d8a26a653c4be98a3bf7c25d` | CC BY-SA 4.0 |
| BIM4LCA ARK kontorets terräng | `bim4lca/ARK_NordicLCA_Office_Terrain_Concrete_BuildingPermit_Archicad.ifc` | 190 787 | `525511ba8c6fab0df2c6eca302cffd85320da1806180c2d3d7eeb5d4ec37f5b1` | CC BY-SA 4.0 |

Villkoren:

- buildingSMART Community Sample Test Files: README: "These samples are NOT official buildingSMART examples [...] Be aware
  that you are publishing under the Creative Commons Attribution 4.0 International License." Gymzaals readme: "(C)
  buildingSMART International Ltd. This work is licensed under the Creative Commons Attribution 4.0 International License."
  Filhuvudet har upphovspersonens namn och e-post som utgivaren publicerat dem.
- Old Faithful Interchange, README: "This project is licensed under the **MIT License**. Underlying public-domain and open-data
  sources (USGS 3DEP, FHWA NBI, OpenStreetMap) remain subject to their respective terms and attributions." Modellen är
  genererad med IfcOpenShell; huvudet anger National Park Service som upphov, och appen säger att modellen är påhittad.
- Chesapeake Bay Bridge-Tunnel, `LICENSE`: MIT, "Copyright (c) 2026 buildingSMART Community Projects". README: "This is a
  synthetic model, not an as-built record [...] It was not produced, reviewed or endorsed by the Chesapeake Bay Bridge and Tunnel
  District, VDOT or FHWA." Den har avsiktliga datafel ("Known issues") och passar för Kontrollera.
- IfcOpenHouse, `LICENSE` i commiten: Apache License 2.0. Den IfcPerson som skriptet skrev har upphovspersonens förnamn.
- KIT:s spegelfiler: villkoren som för FZK-Haus ovan. ifcwiki.org svarar utan CORS-rubrik, så appen hämtar dem från spegeln,
  där de ligger oförändrade.
- BIM4LCA (https://www.nordicsustainableconstruction.com/knowledge/2024/august/bim4lca-files): "They are free for anyone to
  use under the Creative Commons license (CC BY-SA 4.0). BIM4LCA BIM Files © 2024 by Nordic Innovation an organisation under
  the Nordic Council of Ministry is licensed under CC BY-SA 4.0." Formgivare Huvila Oy (A), Gravicon (K) och Granlund (VVS
  och el); VTT ledde projektet. Filerna finns hos utgivaren bara i stora zip-arkiv och ligger oförändrade i spegeln. Namnet
  och e-postadressen i ELE-filens ModelAuthorAndLicenseData är påhittade (F584 a). Share-alike: en bearbetad modell får bara
  delas under CC BY-SA 4.0 med en notering om vad som har ändrats; datamängdens källa har `shareAlike`.

Filerna som hämtas oförändrade kan ha namn på personer som utgivaren publicerat; granskningen före delning (`ui/share/review`)
visar dem. Inte med: KIT-Bridge och KIT-Simple-Road (förhandsscheman), BIM4LCA:s VVS-modeller (96–404 MB), GNI-arkiven och
IFC2X3-modellerna (F580).
