<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../images/banner-da-dark.svg">
    <img src="../images/banner-da-light.svg" width="100%" alt="Dataspatium. Data, planer og bygningsmodeller i din webbrowser. Ingen installation. Forbind til en server, hvis du vil samarbejde.">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/marwiss/Dataspatium/releases/latest"><img src="https://img.shields.io/github/v/release/marwiss/Dataspatium?label=udgave&color=2b6cb0" alt="Seneste udgave"></a>
  <a href="https://github.com/marwiss/Dataspatium/actions/workflows/tests.yml"><img src="https://github.com/marwiss/Dataspatium/actions/workflows/tests.yml/badge.svg?branch=main" alt="Testenes status"></a>
  <img src="https://img.shields.io/badge/browser-Edge%20%C2%B7%20Chrome%20%C2%B7%20Firefox-4b5563" alt="Edge, Chrome og Firefox">
  <img src="https://img.shields.io/badge/IFC-2x3%20%C2%B7%204%20%C2%B7%204.3-4b5563" alt="IFC 2x3, 4 og 4.3">
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/licens-PolyForm%20Strict-4b5563" alt="Licens: PolyForm Strict"></a>
</p>

<p align="center">
  <a href="https://marwiss.github.io/Dataspatium/"><b>Prøv i browseren</b></a> ·
  <a href="https://github.com/marwiss/Dataspatium/releases/latest"><b>Download</b></a> ·
  <a href="#kom-i-gang"><b>Kom i gang</b></a>
</p>

<p align="center">
  <b>Dansk</b> · <a href="../de/README.md">Deutsch</a> · <a href="../en/README.md">English</a> · <a href="../fo/README.md">Føroyskt</a> · <a href="../is/README.md">Íslenska</a> · <a href="../kl/README.md">Kalaallisut</a> · <a href="../nb/README.md">Norsk bokmål</a> · <a href="../nn/README.md">Norsk nynorsk</a> · <a href="../fi/README.md">Suomi</a> · <a href="../../README.md">Svenska</a>
</p>

<p align="center">
  Flere repositories om IFC:<br>
  <a href="https://github.com/marwiss/Dataregium"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/dataregium-dark.svg"><img src="../images/repos/dataregium-light.svg" height="36" alt="Dataregium"></picture></a>
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/dataspatium-dark.svg"><img src="../images/repos/dataspatium-light.svg" height="36" alt="Dataspatium"></picture>
  <a href="https://github.com/marwiss/IFC-3Way-Merge"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-3way-merge-dark.svg"><img src="../images/repos/ifc-3way-merge-light.svg" height="36" alt="IFC-3Way-Merge"></picture></a>
  <a href="https://github.com/marwiss/IFC-DB"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-db-dark.svg"><img src="../images/repos/ifc-db-light.svg" height="36" alt="IFC-DB"></picture></a><br>
  <a href="https://github.com/marwiss/IFC-Examples"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-examples-dark.svg"><img src="../images/repos/ifc-examples-light.svg" height="36" alt="IFC-Examples"></picture></a>
  <a href="https://github.com/marwiss/IFC-Model-Ops"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-model-ops-dark.svg"><img src="../images/repos/ifc-model-ops-light.svg" height="36" alt="IFC-Model-Ops"></picture></a>
  <a href="https://github.com/marwiss/IFC-Schema-Viewer"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-schema-viewer-dark.svg"><img src="../images/repos/ifc-schema-viewer-light.svg" height="36" alt="IFC-Schema-Viewer"></picture></a>
</p>

**Åbn en tabel, en plan eller en IFC-model i din almindelige webbrowser. Tegn, kontrollér, analysér og del.** Alt sker på din egen
computer, og appen spørger, før den bruger internettet.

![En fødereret bygningsmodel i 3D: huset, vejen, broen og terrænet i ti sammenkædede IFC-filer](../images/readme-sv-modell.png)

## Hvad du kan gøre

| | |
|---|---|
| **Bygningsmodeller** | Se, tegn og ændr IFC, i 3D og i plan. Kontrollér mod IFC-standarderne og IDS, find kollisioner, og sammenlign versioner. |
| **Planer og kort** | Tegn og gennemgå svenske detaljplaner og översiktsplaner (svarer til lokalplaner og kommuneplaner), og læg åbne geodata på kortet. |
| **Data og analyse** | Hent filer og åben statistik, rens og kobl med knapper, eller skriv R, Python og SQL. |
| **Resultater** | Lav diagrammer, kort, tegninger og rapporter i åbne formater, og del dem, når personoplysningerne er gennemgået. |

| Detaljplan | Kort |
|---|---|
| ![En detaljplan med boliger, skole, gade og park](../images/readme-sv-plan.png) | ![Befolkning pr. län som kort](../images/readme-sv-karta.png) |

## Kom i gang

1. **Download** ZIP-filen under *Assets* i [den seneste udgave](https://github.com/marwiss/Dataspatium/releases/latest), og pak den ud.
2. **Åbn** `index.html` i Edge, Chrome eller Firefox, og vælg sprog. **Grundkursus** tager omkring ti minutter.
3. **Hent data** i *Hent*: slip en fil og tryk *Næste* og *Importér*, eller vælg *Eksempeldata*.
4. **Arbejd videre** i *Håndter*, *Søg*, *Tegn*, *Bearbejd*, *Kontrollér*, *Analysér*, *Visualisér*, *Eksportér* og *Del*.

Arbejdet gemmes i browseren. Tag en sikkerhedskopi under *Håndter > Arbejdsområde*. **F1** giver hjælp. Det, der endnu ikke er
oversat i appen, vises på engelsk.

## Arbejd sammen

Dataspatium er en OpenCDE-klient. Med en server som [Dataregium](https://github.com/marwiss/Dataregium) deler I modeller, geodata,
dokumenter og sager gennem åbne API'er, fra plan til drift. Serveren er frivillig.
Den kan også stå på din egen computer og tage sig af modeller, der er for tunge til browserens hukommelse.

## Sikkerhed, hjælp og licens

- **Sikkerhed:** intet sendes uden din handling og dit samtykke. Sårbarheder meldes som beskrevet i [SECURITY.md](../../SECURITY.md).
- **Fejl og forslag:** opret en [sag](https://github.com/marwiss/Dataspatium/issues), uden personoplysninger. Appen er i beta.
- **Licens:** fri til ikke-kommerciel brug og for myndigheder efter [PolyForm Strict 1.0.0](../../LICENSE),
  med tilføjelsen at AI ikke må bruges til at kopiere, kortlægge eller træne på appen.
  Tredjepartsdelene har [deres egne licenser](../../THIRD_PARTY_LICENSES.md).

<sub>Modellen på billedet er buildingSMART's Simple-Scene, © buildingSMART International Ltd., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Befolkning og länsgrænser: SCB, CC0. Detaljplanen er opdigtet.</sub>
