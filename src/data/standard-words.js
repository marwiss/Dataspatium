// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Swedish and German words for the properties of IFC's standard sets (P-1336), for the requirements of a sheet (data/requirement-sheet): each line is
 * the names a property has in the releases, the likeliest first, and the words people write for it. The names are buildingSMART's own;
 * the words are the app's (ß as ss). Which of the names a class has is told by the standard's sets, never here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/standard-words', [], () => {
    const LINES = `
SpaceTemperatureMin TemperatureMin SpaceTemperatureWinterMin: lägsta temperatur|lägsta rumstemperatur|minsta temperatur|min temperatur|minimitemperatur|mindesttemperatur|mindestraumtemperatur|minimale temperatur
SpaceTemperatureMax TemperatureMax SpaceTemperatureSummerMax: högsta temperatur|högsta rumstemperatur|max temperatur|maxtemperatur|maximal temperatur|höchsttemperatur|maximale raumtemperatur|maximale temperatur
TemperatureSetPoint SpaceTemperature SpaceTemperatureMin SpaceTemperatureMax TemperatureMin TemperatureMax TemperatureRange OperationTemperatureRange OperationalTemperatureRange: temperatur|rumstemperatur|börvärde temperatur|temperaturområde|raumtemperatur|solltemperatur|temperaturbereich
OperationTemperatureRange OperationalTemperatureRange TemperatureRange: driftstemperatur|drifttemperatur|arbetstemperatur|omgivningstemperatur|betriebstemperatur|umgebungstemperatur
TemperatureRating: temperaturklass|temperaturtålighet|temperaturklasse|temperaturbeständigkeit
WaterInletTemperatureRange: inloppstemperatur|temperatur inlopp|returtemperatur|eintrittstemperatur|rücklauftemperatur
OutletTemperatureRange: utloppstemperatur|temperatur utlopp|framledningstemperatur|austrittstemperatur|vorlauftemperatur
ColorTemperature ColourTemperature: färgtemperatur|farbtemperatur
SpaceHumidity HumiditySetPoint HumidityMax: luftfuktighet|relativ luftfuktighet|rf|luftfeuchtigkeit|luftfeuchte|relative luftfeuchtigkeit|relative luftfeuchte
Illuminance: belysningsstyrka|belysning|ljusnivå|beleuchtungsstärke|beleuchtung
ArtificialLighting: artificiell belysning|elbelysning|künstliche beleuchtung|kunstlicht
ContributedLuminousFlux: ljusflöde|lichtstrom
MechanicalVentilation: mekanisk ventilation|mechanische lüftung
MechanicalVentilationRate: luftomsättning|luftomsättningar|luftwechsel|luftwechselrate|luftwechselzahl
NaturalVentilation: naturlig ventilation|självdrag|natürliche lüftung
AirConditioning: luftkonditionering|komfortkyla|klimatisierung|klimaanlage
NominalAirFlowRate AirFlowRateRange AirflowRateRange AirFlowrateRange AirFlowRate DesignAirFlow: luftflöde|nominellt luftflöde|projekterat luftflöde|luftvolumenstrom|volumenstrom|nennluftvolumenstrom
FlowRateRange Flowrate: flöde|vätskeflöde|vattenflöde|durchfluss|durchflussmenge
OutsideAirPerPerson: uteluft per person|uteluftsflöde per person|aussenluft je person|aussenluft pro person
NominalStaticPressure: statiskt tryck|statischer druck
NominalTotalPressure: totaltryck|gesamtdruck
WorkingPressure MaximumWorkingPressure: arbetstryck|drifttryck|högsta arbetstryck|betriebsdruck|arbeitsdruck
TestPressure: provtryck|provningstryck|prüfdruck
PressureClass PressureRating: tryckklass|druckstufe|druckklasse
PressureRange: tryckområde|druckbereich
MaximumPressureLoss PressureDrop: tryckfall|druckverlust|druckabfall
NominalDiameter NominalDiameterOrWidth: nominell diameter|dimension|dn|nenndurchmesser|nennweite
InnerDiameter InsideDiameter: innerdiameter|invändig diameter|innendurchmesser
OuterDiameter OutsideDiameter: ytterdiameter|utvändig diameter|aussendurchmesser
Diameter NominalDiameter: diameter|durchmesser
ConnectionSize InletConnectionSize: anslutning|anslutningsdimension|anslutningsstorlek|anschluss|anschlussgrösse
MaterialThickness NominalThickness TotalThickness WallThickness: godstjocklek|materialtjocklek|materialdicke|materialstärke
TotalThickness: total tjocklek|totaltjocklek|gesamtdicke|gesamtstärke
RatedVoltage NominalVoltage: märkspänning|spänning|nominell spänning|nennspannung|bemessungsspannung|spannung
RatedCurrent NominalCurrent: märkström|ström|nominell ström|nennstrom|bemessungsstrom|stromstärke
Power NominalPower ElectricalDeviceNominalPower TotalWattage NominalPowerRate: effekt|märkeffekt|eleffekt|nominell effekt|leistung|nennleistung|elektrische leistung
TotalWattage: total effekt|installerad effekt|gesamtleistung|installierte leistung
OutputCapacity HeatOutput: värmeeffekt|avgiven effekt|wärmeleistung|heizleistung
NominalFrequencyRange NominalFrequency: frekvens|märkfrekvens|frequenz|nennfrequenz
PowerFactor: effektfaktor|leistungsfaktor
NumberOfPoles: antal poler|anzahl pole|polzahl
IP_Code: kapslingsklass|ip klass|ip klassning|ip schutzart|schutzart|ip klasse
IK_Code: slagtålighet|ik klass|ik klasse|stossfestigkeit|stossfestigkeitsgrad
InsulationStandardClass: isolationsklass|elektrisk skyddsklass|isolationsklasse|elektrische schutzklasse
HasProtectiveEarth: skyddsjordad|skyddsjord|jordad|schutzleiter|geerdet
EnergySource: energikälla|energislag|bränsle|energieträger|energiequelle|brennstoff
NominalEfficiency ThermalEfficiency: verkningsgrad|wirkungsgrad
NominalRotationSpeed: varvtal|drehzahl|nenndrehzahl
ClearWidth: fri bredd|fritt breddmått|lichte breite|lichte durchgangsbreite|durchgangsbreite
ClearHeight: fritt höjdmått|lichtes höhenmass
ClearDepth: fritt djup|lichte tiefe
MinimumHeadroom RequiredHeadroom Headroom: fri höjd|fri rumshöjd|lägsta takhöjd|takhöjd|lichte höhe|lichte raumhöhe|mindestraumhöhe
CapacityPeople: antal personer i hissen|personkapacitet|personenkapazität
CapacityWeight: märklast|lyftkapacitet|maxlast|nennlast|traglast|tragkraft
FireFightingLift: räddningshiss|brandbekämpningshiss|feuerwehraufzug
OccupancyType: verksamhet|verksamhetsklass|användning|användningssätt|nutzung|nutzungsart
OccupancyNumberPeak: högsta antal personer|max antal personer|maximale personenzahl|höchste personenzahl
AreaPerOccupant: area per person|yta per person|fläche je person|fläche pro person
Category: kategori|rumskategori|kategorie|raumkategorie
MainFireUse: brandteknisk verksamhetsklass|verksamhetsklass brand
SprinklerProtectionAutomatic: automatisk sprinkler|automatische sprinkleranlage
FlammableStorage: brandfarlig vara|förvaring av brandfarlig vara|lagerung brennbarer stoffe
AirPressurization: trycksatt|övertryckssatt|überdruckbelüftung|überdruck
GrossPlannedArea GrossAreaPlanned: planerad bruttoarea|programmerad bruttoarea|geplante bruttofläche|geplante brutto grundfläche
NetPlannedArea NetAreaPlanned: planerad nettoarea|programarea|programyta|geplante nettofläche|geplante netto raumfläche|programmfläche
SkirtingBoard: golvsockel|sockel|sockellist|sockelleiste|fussleiste
ConcealedCeiling: dolt undertak
ConcealedFlooring: installationsgolv|dolt golv|doppelboden|installationsboden
NumberOfStoreys: antal våningar|våningsantal|anzahl geschosse|anzahl der geschosse|geschosszahl|geschossanzahl
YearOfConstruction: byggår|nybyggnadsår|baujahr
YearOfLastRefurbishment: ombyggnadsår|renoveringsår|sanierungsjahr|jahr der letzten sanierung|modernisierungsjahr
IsLandmarked: byggnadsminne|skyddad byggnad|denkmalschutz|denkmalgeschützt|baudenkmal
ConstructionMethod: byggmetod|produktionsmetod|bauweise|bauverfahren
FireProtectionClass: byggnadsklass|brandteknisk byggnadsklass|gebäudeklasse
EntranceLevel: entréplan|entrévåning|eingangsebene|eingangsgeschoss
AboveGround: ovan mark|oberirdisch
LoadBearingCapacity: bärförmåga|nyttig last|tragfähigkeit|nutzlast
HasDrive: motordriven|dörrautomatik|motordrift|kraftbetätigt|motorisch betrieben|türantrieb
HasSillExternal: utvändigt fönsterbleck|fönsterbleck|aussenfensterbank
HasSillInternal: fönsterbänk|invändig fönsterbänk|innenfensterbank
DurabilityRating: beständighetsklass|dauerhaftigkeitsklasse|dauerhaftigkeit
MechanicalLoadRating: mekanisk hållfasthet|mechanische festigkeit
HasNonSkidSurface: halkfri|halkskydd|halkskyddad|rutschhemmend|rutschfest
HasAntiStaticSurface: antistatisk|antistatiskt golv|antistatisch
FragilityRating: genomtrampningsskydd|durchsturzsicherheit|durchtrittsicherheit
GlassLayers: antal glas|glasskikt|anzahl der scheiben|anzahl scheiben|scheibenanzahl
FillGas: gasfyllning|gasfüllung
IsTempered: härdat glas|härdat|einscheibensicherheitsglas|esg|vorgespannt
IsLaminated: laminerat glas|laminerat|verbundsicherheitsglas|vsg|verbundglas
IsWired: trådglas|drahtglas
SolarHeatGainTransmittance: g värde|solfaktor|g wert|gesamtenergiedurchlassgrad
VisibleLightTransmittance: ljustransmittans|dagsljustransmittans|lichttransmissionsgrad|lichtdurchlässigkeit
NosingLength: stegnos|trappnos
ConcreteCover ConcreteCoverAtMainBars: täckskikt|täckande betongskikt|betondeckung|betonüberdeckung
ConcreteCoverAtLinks: täckskikt byglar|betondeckung der bügel
StructuralClass: konstruktionsklass|anforderungsklasse
CastingMethod ConstructionType: gjutmetod|platsgjuten eller prefab|herstellungsart|ortbeton oder fertigteil
ReinforcementStrengthClass: armeringskvalitet|armeringsklass|betonstahlgüte|betonstahlsorte
DimensionalAccuracyClass: toleransklass|måttnoggrannhet|toleranzklasse|massgenauigkeit
ModelReference: modellnummer|produktnummer
ProductionYear: tillverkningsår|herstellungsjahr|produktionsjahr
GlobalTradeItemNumber: gtin|ean
BarCode: streckkod|strichcode|barcode
BatchReference: batchnummer|tillverkningsparti|chargennummer
AcquisitionDate: inköpsdatum|kaufdatum|anschaffungsdatum
InstallationDate: installationsdatum|monteringsdatum|einbaudatum|montagedatum
AssemblyPlace: monteringsplats|montageort
WarrantyStartDate: garantistart|garantins start|garantiebeginn|gewährleistungsbeginn
WarrantyEndDate: garantislut|garantins slut|garantieende|gewährleistungsende
WarrantyPeriod: garantitid|garantiperiod|garantiezeit|garantiedauer|gewährleistungsfrist
WarrantyIdentifier: garantinummer|garantienummer
ServiceLifeDuration ExpectedServiceLife ServiceLife: livslängd|förväntad livslängd|teknisk livslängd|lebensdauer|nutzungsdauer|technische lebensdauer
AssessmentCondition: tillstånd|skick|statusbedömning|zustand|zustandsbewertung
AssessmentDate: besiktningsdatum|inventeringsdatum|besichtigungsdatum|inspektionsdatum
Colour Color FinishColour FinishColor GlassColour GlassColor: färg|kulör|farbe
MountingType AirTerminalMountingType LightFixtureMountingType FanMountingType Mounting: montage|monteringssätt|montagesätt|montageart|befestigungsart
Weight UnitWeight BodyMass: egenvikt|nettovikt|eigengewicht|nettogewicht
HasThermalInsulation: isolerad|värmeisolerad|gedämmt|wärmegedämmt
HasSoundAttenuator HasSoundAttenuation: ljuddämpare|har ljuddämpare|schalldämpfer
NumberOfSources: antal ljuskällor|anzahl lichtquellen|anzahl der leuchtmittel|anzahl leuchtmittel
MaintenanceFactor: bibehållningsfaktor|wartungsfaktor`;
    /** @type {Map<string, string[]>} */
    const words = new Map();
    for (const line of LINES.trim().split('\n')) {
      const [names, said] = line.split(': ');
      for (const w of said.split('|')) words.set(w, (words.get(w) || []).concat(names.split(' ')));
    }
    /** The names a word may stand for, the likeliest first. @param {string} word in lower case, without punctuation @returns {string[]} */
    const namesOf = (word) => words.get(word) || [];
    /** Every name the words lead to. @returns {string[]} */
    const names = () => Array.from(new Set(Array.from(words.values()).flat()));
    return { namesOf, names };
  });
})();
