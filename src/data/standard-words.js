// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Swedish words for the properties of IFC's standard sets (P-1336), for the requirements of a sheet (data/requirement-sheet): each line is
 * the names a property has in the releases, the likeliest first, and the words people write for it. The names are buildingSMART's own;
 * the words are the app's. Which of the names a class has is told by the standard's sets, never here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/standard-words', [], () => {
    const LINES = `
SpaceTemperatureMin TemperatureMin SpaceTemperatureWinterMin: lägsta temperatur|lägsta rumstemperatur|minsta temperatur|min temperatur|minimitemperatur
SpaceTemperatureMax TemperatureMax SpaceTemperatureSummerMax: högsta temperatur|högsta rumstemperatur|max temperatur|maxtemperatur|maximal temperatur
TemperatureSetPoint SpaceTemperature SpaceTemperatureMin SpaceTemperatureMax TemperatureMin TemperatureMax TemperatureRange OperationTemperatureRange OperationalTemperatureRange: temperatur|rumstemperatur|börvärde temperatur|temperaturområde
OperationTemperatureRange OperationalTemperatureRange TemperatureRange: driftstemperatur|drifttemperatur|arbetstemperatur|omgivningstemperatur
TemperatureRating: temperaturklass|temperaturtålighet
WaterInletTemperatureRange: inloppstemperatur|temperatur inlopp|returtemperatur
OutletTemperatureRange: utloppstemperatur|temperatur utlopp|framledningstemperatur
ColorTemperature ColourTemperature: färgtemperatur
SpaceHumidity HumiditySetPoint HumidityMax: luftfuktighet|relativ luftfuktighet|rf
Illuminance: belysningsstyrka|belysning|ljusnivå
ArtificialLighting: artificiell belysning|elbelysning
ContributedLuminousFlux: ljusflöde
MechanicalVentilation: mekanisk ventilation
MechanicalVentilationRate: luftomsättning|luftomsättningar
NaturalVentilation: naturlig ventilation|självdrag
AirConditioning: luftkonditionering|komfortkyla
NominalAirFlowRate AirFlowRateRange AirflowRateRange AirFlowrateRange AirFlowRate DesignAirFlow: luftflöde|nominellt luftflöde|projekterat luftflöde
FlowRateRange Flowrate: flöde|vätskeflöde|vattenflöde
OutsideAirPerPerson: uteluft per person|uteluftsflöde per person
NominalStaticPressure: statiskt tryck
NominalTotalPressure: totaltryck
WorkingPressure MaximumWorkingPressure: arbetstryck|drifttryck|högsta arbetstryck
TestPressure: provtryck|provningstryck
PressureClass PressureRating: tryckklass
PressureRange: tryckområde
MaximumPressureLoss PressureDrop: tryckfall
NominalDiameter NominalDiameterOrWidth: nominell diameter|dimension|dn
InnerDiameter InsideDiameter: innerdiameter|invändig diameter
OuterDiameter OutsideDiameter: ytterdiameter|utvändig diameter
Diameter NominalDiameter: diameter
ConnectionSize InletConnectionSize: anslutning|anslutningsdimension|anslutningsstorlek
MaterialThickness NominalThickness TotalThickness WallThickness: godstjocklek|materialtjocklek
TotalThickness: total tjocklek|totaltjocklek
RatedVoltage NominalVoltage: märkspänning|spänning|nominell spänning
RatedCurrent NominalCurrent: märkström|ström|nominell ström
Power NominalPower ElectricalDeviceNominalPower TotalWattage NominalPowerRate: effekt|märkeffekt|eleffekt|nominell effekt
TotalWattage: total effekt|installerad effekt
OutputCapacity HeatOutput: värmeeffekt|avgiven effekt
NominalFrequencyRange NominalFrequency: frekvens|märkfrekvens
PowerFactor: effektfaktor
NumberOfPoles: antal poler
IP_Code: kapslingsklass|ip klass|ip klassning
IK_Code: slagtålighet|ik klass
InsulationStandardClass: isolationsklass|elektrisk skyddsklass
HasProtectiveEarth: skyddsjordad|skyddsjord|jordad
EnergySource: energikälla|energislag|bränsle
NominalEfficiency ThermalEfficiency: verkningsgrad
NominalRotationSpeed: varvtal
ClearWidth: fri bredd|fritt breddmått
ClearHeight: fritt höjdmått
ClearDepth: fritt djup
MinimumHeadroom RequiredHeadroom Headroom: fri höjd|fri rumshöjd|lägsta takhöjd|takhöjd
CapacityPeople: antal personer i hissen|personkapacitet
CapacityWeight: märklast|lyftkapacitet|maxlast
FireFightingLift: räddningshiss|brandbekämpningshiss
OccupancyType: verksamhet|verksamhetsklass|användning|användningssätt
OccupancyNumberPeak: högsta antal personer|max antal personer
AreaPerOccupant: area per person|yta per person
Category: kategori|rumskategori
MainFireUse: brandteknisk verksamhetsklass|verksamhetsklass brand
SprinklerProtectionAutomatic: automatisk sprinkler
FlammableStorage: brandfarlig vara|förvaring av brandfarlig vara
AirPressurization: trycksatt|övertryckssatt
GrossPlannedArea GrossAreaPlanned: planerad bruttoarea|programmerad bruttoarea
NetPlannedArea NetAreaPlanned: planerad nettoarea|programarea|programyta
SkirtingBoard: golvsockel|sockel|sockellist
ConcealedCeiling: dolt undertak
ConcealedFlooring: installationsgolv|dolt golv
NumberOfStoreys: antal våningar|våningsantal
YearOfConstruction: byggår|nybyggnadsår
YearOfLastRefurbishment: ombyggnadsår|renoveringsår
IsLandmarked: byggnadsminne|skyddad byggnad
ConstructionMethod: byggmetod|produktionsmetod
FireProtectionClass: byggnadsklass|brandteknisk byggnadsklass
EntranceLevel: entréplan|entrévåning
AboveGround: ovan mark
LoadBearingCapacity: bärförmåga|nyttig last
HasDrive: motordriven|dörrautomatik|motordrift
HasSillExternal: utvändigt fönsterbleck|fönsterbleck
HasSillInternal: fönsterbänk|invändig fönsterbänk
DurabilityRating: beständighetsklass
MechanicalLoadRating: mekanisk hållfasthet
HasNonSkidSurface: halkfri|halkskydd|halkskyddad
HasAntiStaticSurface: antistatisk|antistatiskt golv
FragilityRating: genomtrampningsskydd
GlassLayers: antal glas|glasskikt
FillGas: gasfyllning
IsTempered: härdat glas|härdat
IsLaminated: laminerat glas|laminerat
IsWired: trådglas
SolarHeatGainTransmittance: g värde|solfaktor
VisibleLightTransmittance: ljustransmittans|dagsljustransmittans
NosingLength: stegnos|trappnos
ConcreteCover ConcreteCoverAtMainBars: täckskikt|täckande betongskikt
ConcreteCoverAtLinks: täckskikt byglar
StructuralClass: konstruktionsklass
CastingMethod ConstructionType: gjutmetod|platsgjuten eller prefab
ReinforcementStrengthClass: armeringskvalitet|armeringsklass
DimensionalAccuracyClass: toleransklass|måttnoggrannhet
ModelReference: modellnummer|produktnummer
ProductionYear: tillverkningsår
GlobalTradeItemNumber: gtin|ean
BarCode: streckkod
BatchReference: batchnummer|tillverkningsparti
AcquisitionDate: inköpsdatum
InstallationDate: installationsdatum|monteringsdatum
AssemblyPlace: monteringsplats
WarrantyStartDate: garantistart|garantins start
WarrantyEndDate: garantislut|garantins slut
WarrantyPeriod: garantitid|garantiperiod
WarrantyIdentifier: garantinummer
ServiceLifeDuration ExpectedServiceLife ServiceLife: livslängd|förväntad livslängd|teknisk livslängd
AssessmentCondition: tillstånd|skick|statusbedömning
AssessmentDate: besiktningsdatum|inventeringsdatum
Colour Color FinishColour FinishColor GlassColour GlassColor: färg|kulör
MountingType AirTerminalMountingType LightFixtureMountingType FanMountingType Mounting: montage|monteringssätt|montagesätt
Weight UnitWeight BodyMass: egenvikt|nettovikt
HasThermalInsulation: isolerad|värmeisolerad
HasSoundAttenuator HasSoundAttenuation: ljuddämpare|har ljuddämpare
NumberOfSources: antal ljuskällor
MaintenanceFactor: bibehållningsfaktor`;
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
