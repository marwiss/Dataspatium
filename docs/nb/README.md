<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../images/banner-nb-dark.svg">
    <img src="../images/banner-nb-light.svg" width="100%" alt="Dataspatium. Data, planer og bygningsmodeller i nettleseren din. Ingen installasjon. Koble til en server hvis du vil samarbeide.">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/marwiss/Dataspatium/releases/latest"><img src="https://img.shields.io/github/v/release/marwiss/Dataspatium?label=utgave&color=2b6cb0" alt="Siste utgave"></a>
  <a href="https://github.com/marwiss/Dataspatium/actions/workflows/tests.yml"><img src="https://github.com/marwiss/Dataspatium/actions/workflows/tests.yml/badge.svg?branch=main" alt="Status for testene"></a>
  <img src="https://img.shields.io/badge/nettleser-Edge%20%C2%B7%20Chrome%20%C2%B7%20Firefox-4b5563" alt="Edge, Chrome og Firefox">
  <img src="https://img.shields.io/badge/IFC-2x3%20%C2%B7%204%20%C2%B7%204.3-4b5563" alt="IFC 2x3, 4 og 4.3">
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/lisens-PolyForm%20Strict-4b5563" alt="Lisens: PolyForm Strict"></a>
</p>

<p align="center">
  <a href="https://marwiss.github.io/Dataspatium/"><b>Prøv i nettleseren</b></a> ·
  <a href="https://github.com/marwiss/Dataspatium/releases/latest"><b>Last ned</b></a> ·
  <a href="#kom-i-gang"><b>Kom i gang</b></a>
</p>

<p align="center">
  <a href="../da/README.md">Dansk</a> · <a href="../de/README.md">Deutsch</a> · <a href="../en/README.md">English</a> · <a href="../fo/README.md">Føroyskt</a> · <a href="../is/README.md">Íslenska</a> · <a href="../kl/README.md">Kalaallisut</a> · <b>Norsk bokmål</b> · <a href="../nn/README.md">Norsk nynorsk</a> · <a href="../fi/README.md">Suomi</a> · <a href="../../README.md">Svenska</a>
</p>

<p align="center">
  Flere repoer om IFC:<br>
  <a href="https://github.com/marwiss/Dataregium"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/dataregium-dark.svg"><img src="../images/repos/dataregium-light.svg" height="36" alt="Dataregium"></picture></a>
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/dataspatium-dark.svg"><img src="../images/repos/dataspatium-light.svg" height="36" alt="Dataspatium"></picture>
  <a href="https://github.com/marwiss/IFC-3Way-Merge"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-3way-merge-dark.svg"><img src="../images/repos/ifc-3way-merge-light.svg" height="36" alt="IFC-3Way-Merge"></picture></a>
  <a href="https://github.com/marwiss/IFC-DB"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-db-dark.svg"><img src="../images/repos/ifc-db-light.svg" height="36" alt="IFC-DB"></picture></a><br>
  <a href="https://github.com/marwiss/IFC-Examples"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-examples-dark.svg"><img src="../images/repos/ifc-examples-light.svg" height="36" alt="IFC-Examples"></picture></a>
  <a href="https://github.com/marwiss/IFC-Model-Ops"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-model-ops-dark.svg"><img src="../images/repos/ifc-model-ops-light.svg" height="36" alt="IFC-Model-Ops"></picture></a>
  <a href="https://github.com/marwiss/IFC-Schema-Viewer"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/repos/ifc-schema-viewer-dark.svg"><img src="../images/repos/ifc-schema-viewer-light.svg" height="36" alt="IFC-Schema-Viewer"></picture></a>
</p>

**Åpne en tabell, en plan eller en IFC-modell i den vanlige nettleseren din. Tegn, kontroller, analyser og del.** Alt skjer på din
egen datamaskin, og appen spør før den bruker internett.

![En føderert bygningsmodell i 3D: huset, veien, broen og terrenget i ti sammenkoblede IFC-filer](../images/readme-sv-modell.png)

## Hva du kan gjøre

| | |
|---|---|
| **Bygningsmodeller** | Se, tegn og endre IFC, i 3D og i plan. Kontroller mot IFC-standardene og IDS, finn kollisjoner og sammenlign versjoner. |
| **Planer og kart** | Tegn og gå gjennom svenske detaljplaner og översiktsplaner (tilsvarer reguleringsplaner og kommuneplaner), og legg åpne geodata på kartet. |
| **Data og analyse** | Hent filer og åpen statistikk, rens og koble med knapper, eller skriv R, Python og SQL. |
| **Resultater** | Lag diagrammer, kart, tegninger og rapporter i åpne formater, og del dem når personopplysningene er gjennomgått. |

| Detaljplan | Kart |
|---|---|
| ![En detaljplan med boliger, skole, gate og park](../images/readme-sv-plan.png) | ![Folketall per län som kart](../images/readme-sv-karta.png) |

## Kom i gang

1. **Last ned** ZIP-filen under *Assets* i [den siste utgaven](https://github.com/marwiss/Dataspatium/releases/latest), og pakk den ut.
2. **Åpne** `index.html` i Edge, Chrome eller Firefox, og velg språk. **Grunnkurs** tar omtrent ti minutter.
3. **Hent data** i *Hent*: slipp en fil og trykk *Neste* og *Importer*, eller velg *Eksempeldata*.
4. **Arbeid videre** i *Håndter*, *Søk*, *Tegn*, *Bearbeid*, *Kontroller*, *Analyser*, *Visualiser*, *Eksporter* og *Del*.

Arbeidet lagres i nettleseren. Ta en sikkerhetskopi under *Håndter > Arbeidsområde*. **F1** gir hjelp. Det som ennå ikke er
oversatt i appen, vises på engelsk.

## Arbeid sammen

Dataspatium er en OpenCDE-klient. Med en server som [Dataregium](https://github.com/marwiss/Dataregium) deler dere modeller, geodata,
dokumenter og saker gjennom åpne API-er, fra plan til forvaltning. Serveren er frivillig.
Den kan også stå på din egen datamaskin og ta seg av modeller som er for tunge for nettleserens minne.

## Sikkerhet, hjelp og lisens

- **Sikkerhet:** ingenting sendes uten din handling og ditt samtykke. Sårbarheter meldes som beskrevet i [SECURITY.md](../../SECURITY.md).
- **Feil og forslag:** opprett en [sak](https://github.com/marwiss/Dataspatium/issues), uten personopplysninger. Appen er i beta.
- **Lisens:** fri for ikke-kommersiell bruk og for myndigheter etter [PolyForm Strict 1.0.0](../../LICENSE),
  med tillegget at KI ikke får brukes til å kopiere, kartlegge eller trene på appen.
  Tredjepartsdelene har [egne lisenser](../../THIRD_PARTY_LICENSES.md).

<sub>Modellen på bildet er buildingSMARTs Simple-Scene, © buildingSMART International Ltd., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Folketall og länsgrenser: SCB, CC0. Detaljplanen er oppdiktet.</sub>
