# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write src/ai/model-ops.js from ifc-model-ops's catalogue (python/ifc-model-ops/model-ops.json, copied unchanged from its
repository: python/ifc-model-ops/LICENSE), so that the AI's write tools take their tools, limits and value lists from the
catalogue instead of keeping their own (B-106, fas 1 b). src/ai/write-tools.js reads the module; its own checks stay where the
catalogue has no field for them.

The module holds the catalogue's form and version, every limit's value by its name, every value list by its name, the tools as the
providers see them (each operation's AI tool and the catalogue's other tools: name, description and the JSON schema of the
arguments) and each operation's effect, ref, server flag and the version it came in. It also holds the SHA-256 of the catalogue
file, which tests/model-ops.test.js compares with the copy.

It writes the handbook's reference of the operations as well, presets/help/sv/modelloperationer.md and presets/help/en/modelloperationer.md: each
operation with what it does, its effect, its refs, its arguments and its limits. The Swedish summaries are kept here (SV), since the
catalogue is in English; an operation without one stops the tool. Run tools/wrap_local.py afterwards, as after any change to the help.

Usage, from the repository's root:

    python -I tools/model_ops.py            write src/ai/model-ops.js and the two documents
    python -I tools/model_ops.py --check    exit 1 when one of them is not what the catalogue gives
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOGUE = ROOT / "python" / "ifc-model-ops" / "model-ops.json"
OUT = ROOT / "src" / "ai" / "model-ops.js"
DOC = "modelloperationer.md"

# What each operation does, in Swedish (the catalogue's summary is English).
SV = {
    "create_storeys_and_grid": "Lägger till våningar, ett rektangulärt rutnät eller båda.",
    "define_type": "Definierar en typ för väggar, bjälklag, tak, beklädnader, pelare, balkar, stänger, fundament, räcken, dörrar, fönster, glasfasader, rör, kanaler, kabelstegar eller kablar.",
    "create_wall": "Lägger till en rak vägg längs en axel på en våning.",
    "create_slab": "Lägger till ett bjälklag med en kontur på en våning, plant eller med lutning.",
    "create_roof": "Lägger till ett sadeltak, valmat tak, pulpettak eller platt tak av takplattor över en rektangel eller en kontur.",
    "create_dormer": "Lägger till en takkupa med sadeltak eller pulpettak på ett takfall, med väggar, hål i taket och fönster.",
    "create_opening": "Tar upp en öppning i en vägg, med en dörr, ett fönster eller tom.",
    "create_element": "Lägger till en byggdel utan eget verktyg, en trappa, en rak ramp, ett räcke eller en glasfasad.",
    "create_spaces": "Gör rummen som väggarna omsluter till utrymmen (IfcSpace).",
    "set_properties": "Sätter egenskaper i en egenskaps- eller mängduppsättning på element eller typer.",
    "add_classification": "Lägger in ett klassifikationssystem i modellen utan att något klassas än.",
    "set_classification": "Klassar element med en klass ur ett namngivet klassifikationssystem.",
    "remove_classification": "Tar bort en klass i ett namngivet klassifikationssystem från element eller typer.",
    "assign": "Flyttar element till en våning, ger dem ett material eller båda.",
    "set_material": "Ger ett material i modellen dess kategori, dess densitet, den resurs i ett bibliotek som det står för, ett nytt namn eller en beskrivning.",
    "edit_element": "Ändrar en vägg, ett bjälklag, en öppning, en dörr, ett fönster, ett tak, en trappa eller terrängen på plats och behåller dess GlobalId.",
    "transform_elements": "Flyttar element en sträcka i våningens plan.",
    "delete_elements": "Tar bort element med det som hänger på dem.",
    "set_site": "Placerar modellen på jorden: platsens läge och kartkonverteringen.",
    "normalize_georeference": "Flyttar platsens vridning och förskjutning till kartomvandlingen, så att byggnaden står rakt i projektet och ligger kvar på kartan.",
    "set_responsible_party": "Anger organisationen som svarar för modellen, med dess roll.",
    "set_document": "Hänvisar element till ett dokument utanför modellen, som detaljplanen platsen ligger i.",
    "set_group": "Samlar rum i en zon, som en lägenhet eller en brandcell, eller element i ett system, som ett värmesystem.",
    "set_approval": "Godkänner eller släpper objekt under ett namn, som ett kontrollområde frisläppt för produktion, med status, nivå och dag.",
    "append_type": "Hämtar en typ ur ett bibliotek till modellen, med dess ursprung.",
    "update_type": "Uppdaterar en typ i modellen från biblioteket den kom ifrån.",
    "change_type": "Ger element en annan typ av deras klass.",
    "purge_unused": "Tar bort typer, materialuppsättningar, material, profiler, portar och relationer som inget använder.",
    "rotate_elements": "Vrider element kring en lodrät linje i våningens plan.",
    "mirror_elements": "Speglar element på plats i en linje i våningens plan.",
    "copy_elements": "Kopierar element med en förskjutning i våningens plan, eller till flera våningar.",
    "lift_type": "Lyfter en typ ur en annan modell till den här modellen, ett typbibliotek.",
    "edit_fill_type": "Ändrar en dörr- eller fönstertyps karm och bågar: öppningssätt eller indelning, karmens djup och tjocklek, bågarnas djup och en dörrs överljus, tröskel och foder.",
    "edit_type": "Ändrar en vägg-, bjälklags-, tak- eller beklädnadstyps skikt, eller en pelar-, balk- eller grundtyps profil och material, dess namn eller fördefinierade typ på plats, och dess element med den.",
    "manage_changeset": "Listar det öppna ändringssetets steg, tar bort det sista eller tömmer det.",
    "set_reference_designation": "Ger element och typer en referensbeteckning enligt IEC 81346 (till exempel =A1-UAA001) i Tag, där Praxi lägger den, eller tar bort den.",
    "split_space": "Ger varje rum sitt eget utrymme när väggar delar ett; den största delen behåller GlobalId, nummer, namn och uppgifter.",
    "fit_spaces": "Anpassar rum till väggarna runt dem som de står nu; rummet behåller GlobalId, namn, uppgifter och höjd.",
    "join_spaces": "Slår ihop rum när väggen mellan dem är borta; det största behåller GlobalId, nummer, namn och uppgifter.",
    "split_wall": "Delar en vägg i två vid ett avstånd från dess början; öppningarna följer den del de ligger i.",
    "set_service_life": "Anger hur många år element väntas hålla, i alla scheman, eller tar bort det.",
    "split_slab": "Delar ett bjälklag i två längs en linje; hål, urtag och det som ligger på det följer den del de hör till.",
    "merge_walls": "Slår ihop två väggar som möts ände mot ände på en linje till den första.",
    "align_walls": "Flyttar väggar i sidled så att deras yta till vänster eller höger om en parallell vägg, eller deras mitt, ligger i linje med den väggens.",
    "extend_walls": "Förlänger väggar upp till undersidan av ett bjälklag ovanför och kopplar dem till det.",
    "create_footings": "Lägger en grundsula under var och en av väggarna, centrerad under väggen med överkanten vid väggens underkant, eller under plattan på mark som väggen står på.",
    "change_class": "Ger byggdelar en annan IFC-klass på plats, som en proxy som blir en dörr, och behåller deras GlobalId och STEP-id.",
    "define_pset_template": "Definierar en egen egenskapsuppsättning för projektet som en mall i projektbiblioteket.",
    "set_attributes": "Sätter namn, beskrivning, långt namn, objekttyp eller tagg på objekt, vart och ett sitt eget, som en tabell hämtad med GlobalId anger dem.",
    "create_assembly": "Samlar element, eller delar av en helhet, till en sammansättning (IfcElementAssembly), som ett bjälklags reglar och skivor.",
    "array_elements": "Upprepar element längs en linje som vanliga kopior, som reglar med ett visst avstånd.",
    "remove_assembly": "Löser upp sammansättningar och lägger tillbaka deras delar i våningen, eller i helheten ovanför.",
    "remove_from_assembly": "Tar en eller flera delar ur helheten de hör till; de ligger kvar där de ligger.",
    "update_alike_assemblies": "Gör de andra sammansättningarna av samma typ lika en av dem, var och en där den står.",
    "release_assemblies": "Lossar sammansättningar från deras typ, så att de inte längre ändras med de andra.",
    "create_coverings": "Ger rum golvbeläggning eller innertak, väggars utsida fasadbeklädnad eller bjälklag isolering eller tätskikt (IfcCovering).",
    "create_slab_opening": "Tar upp en bjälklagsöppning eller ett urtag i ett bjälklag eller en takplatta, som ett trapphål (IfcOpeningElement).",
    "define_type_from_element": "Gör en typ ur ett element, med dess form och material, som elementet sedan får (Bonsais omvandling till typ).",
    "create_separation_line": "Ritar en rumsgränslinje där ingen vägg skiljer två rum åt (IfcVirtualElement).",
    "create_terrain": "Gör tomtens terräng ur ett rutnät av höjder eller ur trianglar (IfcGeographicElement TERRAIN).",
    "cut_terrain": "Skär bort marken under en byggnads fotavtryck i en terräng, eller lägger den plan där med en slänt eller ett band runt om.",
    "grade_terrain": "Formar en terräng under och bredvid en väg längs en linje, med slänter till marken runt om.",
    "create_building": "Lägger till ytterligare en byggnad på tomten, med eget läge och egna våningar (IfcBuilding).",
    "create_existing_building": "Lägger till en befintlig byggnad, som grannens hus, som en enkel volym med sin status (IfcBuildingElementProxy).",
    "create_property_line": "Ritar fastighetsgränsen, en byggnadslinje, som byggnader ska hålla sig bakom, eller ett servitutsområde på tomten (IfcAnnotation).",
    "edit_property_line": "Ritar om en fastighetsgräns, byggnadslinje eller ett servitutsområde på plats; gränsens byggnadslinjer räknas ut på nytt.",
    "copy_building": "Kopierar en byggnad med allt i den till ett nytt läge på tomten, vriden eller speglad (IfcBuilding).",
    "create_site": "Lägger till ytterligare en tomt i projektet, med eget läge (IfcSite).",
    "create_spatial": "Lägger till en tomt, byggnad, våning, ett rum, en zon eller en anläggning under projektet eller en rumslig del, där IFC tillåter det.",
    "set_entity_attributes": "Ändrar attribut på vilken post som helst i filen, med eller utan GlobalId, till värden som schemat tillåter, som STEP-kod gör.",
    "add_to_assembly": "Gör befintliga element till delar av en befintlig sammansättning, ett tak, en trappa eller en annan helhet i dess våning.",
    "create_group": "Skapar en grupp, ett system, en zon, ett distributionssystem eller en krets eller ett byggsystem, med eller utan medlemmar, där IFC tillåter det.",
    "create_port": "Lägger till en port (ett in- eller utlopp) på ett rör, en kanal, en kabel, ett don eller en annan distributionsdel.",
    "edit_port": "Ändrar en port på plats: namn, flödesriktning, slag, systemtyp eller plats, och om så önskas den port den är ansluten till.",
    "change_group_class": "Ger system och grupper en annan klass på plats, som ett IfcSystem som blir ett distributionssystem, med samma GlobalId och medlemmar.",
    "relate_interference": "Säger att två element möts eller korsar varandra (IfcRelInterferesElements), som en vägg och röret genom den, eller tar bort det.",
    "set_measured_air_flow": "Skriver det uppmätta luftflödet vid luftdon, med tid och källa, bredvid det projekterade, som aldrig ändras.",
    "set_performance_history": "Skriver vad en byggnad eller en mätare har använt av el, värme, vatten, bränsle och ånga varje år, med källan (IfcPerformanceHistory).",
    "set_library": "Hänvisar objekt och typer till en post i ett bibliotek utanför modellen, som en produktdatabas (IfcLibraryReference), eller tar bort hänvisningen.",
    "set_library_information": "Säger vad biblioteket som filen är heter, dess version, dag, utgivare, adress och licens, så att filen kan delas som den är.",
    "connect_ports": "Kopplar ihop två portar på två element, från källan till mottagaren, eller tar bort kopplingen.",
    "create_grid": "Lägger till ett rutnät i en tomt, en byggnad eller en våning, rektangulärt eller axel för axel (IfcGrid).",
    "edit_grid": "Flyttar, döper om, lägger till eller tar bort ett rutnäts axlar.",
    "create_pavement": "Samlar en vägs lager (IfcCourse) till en beläggning (IfcPavement) med deras mängder tillsammans.",
    "array_along": "Upprepar ett element längs en linje, som slipers längs ett spår.",
    "create_surface_layer": "Lägger till ett objekt som är lika tjockt överallt under en yta av trianglar, till exempel ett lager i en korsning.",
    "mark_junction": "Märker var en korsning eller cirkulationsplats ligger på de väglinjer som möts i den (IfcReferent).",
    "split_along": "Delar det som sveps längs en linje vid valda avstånd, så att varje sträcka blir ett eget objekt på samma linje.",
    "edit_surface_feature": "Ritar om en vägmarkering eller annat på en yta på plats, som när linjen den följer har ändrats, med samma GlobalId.",
    "edit_sections": "Ger det som sveps längs en linje andra sektioner på plats, som när vägen breddas eller lutar på andra ställen.",
    "edit_surface_layer": "Ger ett lager som följer en yta, som i en korsning, en annan yta på plats, med GlobalId, egenskaper och helhet kvar.",
    "create_surface_feature": "Lägger en vägmarkering eller annat på ytan av ett element (IfcSurfaceFeature).",
    "create_annotation": "Skriver in punkter eller en yta som berättar något, till exempel inmätta punkter eller ytan ett fordon sveper över (IfcAnnotation).",
    "create_line": "Ritar en linje i rummet som berättar något, till exempel vattnets väg (IfcAnnotation).",
    "create_dimension": "Skriver en mätning in i modellen som ett mått som andra program ritar (IfcAnnotation DIMENSION).",
    "remove_psets": "Tar bort egenskapsuppsättningar med givna namn, som ett programs egna när innehållet står på IFC:s sätt.",
    "remove_properties": "Tar bort egenskaper eller mängder med givna namn ur en uppsättning som objekten och typerna har som sin egen.",
    "compute_quantities": "Mäter basmängderna på elementens eller hela modellens geometri och skriver dem i deras Qto_-uppsättningar.",
    "set_quantities": "Skriver mängder efter en egen mätmetod i en egen mängduppsättning på objekten, skilda från basmängderna.",
    "tidy_owner_history": "Slår ihop likadana ägarhistoriker, program, personer och organisationer, och avidentifierar personerna om så önskas.",
    "tidy_relations": "Tar ut delar av ett element ur en egen rumslig behållare, eftersom IFC håller en del i sin helhet.",
    "create_drawing": "Lagrar en plan, sektion eller fasad i modellen på IFC:s sätt: kamera, vyvolym, skala, etiketter, rutnätets axlar och ritningsblad.",
    "update_drawing": "Ändrar en ritning på plats med samma GlobalId: namn, vy, skala, kamera, volym, våning, element, etiketter, rutnätets axlar eller blad.",
    "remove_drawing": "Tar bort en ritning med dess etiketter, grupp, dokument och plats på ett blad; elementen den visar står kvar.",
    "set_material_style": "Ger ett material hur en ritning ritar det där det skärs: konturlinje, skraffering och fyllnad.",
    "set_status": "Markerar element som nya, befintliga, rivs eller tillfälliga, i varje elements egen gemensamma egenskapsuppsättning.",
    "create_phase": "Skapar en fas i arbetet, som rivningen före en ombyggnad, som en aktivitet i projektets tidplan.",
    "assign_phase": "Ger element till en fas, den som bygger eller river dem, eller tar ut dem ur den.",
    "remove_phase": "Tar bort en fas med dess datum, ordningsföljd och tilldelningar; elementen står kvar.",
    "fill_wall_opening": "Sätter igen en öppning i en vägg med en ny väggbit, eller visar väggbiten som sågas ut för öppningen.",
    "attach_fill": "Sätter dörrar, fönster och öppningar som ligger lösa i den vägg, det bjälklag eller det tak de står i.",
    "rebase_coordinates": "Flyttar modellens koordinater nära projektets origo och håller förskjutningen i kartomvandlingen.",
    "merge_storeys": "Slår ihop våningar som egentligen är en till en av dem; allt står kvar där det står.",
    "edit_storey": "Ändrar en vånings namn, beskrivning, långa namn eller nivå på plats.",
    "adopt_guids": "Ger element tillbaka de GlobalId de hade i en tidigare version av modellen.",
    "renew_guids": "Ger nya GlobalId till objekt som delar ett, eller vars GlobalId inte är giltigt.",
    "remove_representation": "Tar formen av element vars delar redan har den, så att inget ritas och räknas två gånger.",
    "rebuild_as_extrusion": "Gör former av ytor som är prismor till extruderingar, som sedan går att ändra.",
    "merge_stacked": "Slår ihop väggar eller pelare som ett program delat per våning till en från fot till topp.",
    "repair_geometry": "Tar bort upprepade punkter, tomma ytor och tomma former som inte ändrar hur något ser ut.",
    "set_group_parent": "Lägger en grupp, en zon eller ett system som finns i en annan, eller tar ut den.",
    "set_asset": "Ger en tillgång eller en inventarieförteckning dess beteckning, ägare, användare, värden och datum.",
    "reference_elements": "Låter element och rum höra även till fler våningar eller andra rumsliga delar än den de ligger i (IfcRelReferencedInSpatialStructure), eller tar bort dem därifrån.",
    "nest_elements": "Fäster komponenter vid ett element (IfcRelNests), som en blandare vid ett tvättställ, eller tar loss dem.",
    "move_spatial": "Flyttar en tomt, en byggnad, en våning, ett rum eller en annan rumslig del till en annan överordnad.",
    "join_walls": "Fogar väggar med gering, rakt eller som ett T och förlänger eller kortar dem till där de möts.",
    "clip_elements": "Klipper element mot ett annat: tar bort det som ligger inuti det, eller behåller det under eller över ett bjälklag eller tak.",
    "create_work_schedule": "Skapar en tidplan för arbetet (IfcWorkSchedule), som en planerad, en referensplan eller den verkliga.",
    "move_task": "Flyttar en uppgift med dess deluppgifter till en annan uppgift, till tidplanens rot eller före en uppgift.",
    "copy_work_schedule": "Kopierar en hel tidplan med uppgifterna och deras ordning, som en referensplan att jämföra med.",
    "create_task": "Lägger till en uppgift eller en milstolpe i en tidplan, med dagar och de uppgifter den följer (IfcTask).",
    "create_action_request": "Skriver vad någon har bett om, som ett fel som anmälts i ett rum (IfcActionRequest).",
    "create_project_order": "Skriver en beställning av arbete, som arbetsordern ett anmält fel leder till (IfcProjectOrder).",
    "set_task_time": "Ger en uppgift dess planerade och verkliga dagar, dess varaktighet och hur mycket som är färdigt.",
    "link_tasks": "Anger ordningen mellan två uppgifter, med fördröjning, eller tar bort den (IfcRelSequence).",
    "create_cost_schedule": "Skapar en kostnadskalkyl, som en budget eller ett anbud (IfcCostSchedule).",
    "create_cost_item": "Lägger till en post i en kostnadskalkyl, med à-priser och mängder (IfcCostItem).",
    "assign_cost": "Ger en kostnadspost elementen den omfattar, och deras mängder, eller tar ut dem.",
    "set_units": "Sätter projektets enheter för längd, area, volym, vinkel och pengar, och räknar om filens tal till dem.",
    "create_context": "Lägger till en representationskontext eller en underkontext i projektet, som en för planer.",
    "set_true_north": "Anger åt vilket håll norr ligger från modellens y-axel (TrueNorth).",
    "assign_actor": "Anger organisationen som svarar för element, som en entreprenör, eller tar ut dem.",
    "create_elements": "Lägger till många byggdelar av samma slag i ett steg, som väggarna ur en ritning, med gemensamma fält och en referens var.",
    "create_geographic_element": "Lägger till en väg, vattenyta, ett träd eller annat i landskapet på tomten (IfcGeographicElement).",
    "edit_curtain_wall": "Ändrar en glasfasads rutnät på plats: flyttar, lägger till eller tar bort linjer och byter paneler.",
    "edit_cost_item": "Ändrar en kostnadsposts namn, beteckning, beskrivning, à-priser, mängder eller plats.",
    "remove_cost_item": "Tar bort en kostnadspost, med eller utan posterna under den; elementen står kvar.",
    "create_work_calendar": "Skapar en arbetskalender med arbetstider och lediga dagar (IfcWorkCalendar).",
    "edit_work_calendar": "Ändrar en arbetskalenders namn, arbetstider eller lediga dagar på plats.",
    "assign_work_calendar": "Ger tidplaner och uppgifter en arbetskalender, eller tar bort den från dem.",
    "assign_layer": "Lägger element på ett lager (IfcPresentationLayerAssignment), eller tar dem från sina lager.",
    "edit_layer": "Byter namn, beskrivning eller identifierare på ett lager, eller slår ihop det med ett annat.",
    "remove_layer": "Tar bort ett lager; det som ligger på det står kvar.",
    "set_face_style": "Ger enskilda ytor hos en triangulerad kropp eller en facetterad brep en egen färg.",
    "create_plan_symbols": "Ger dörrar och fönster de symboler som andra program ritar dem med i plan.",
    "edit_array": "Ändrar antalet eller avstånden i en rad eller ett rutnät av lika element.",
    "set_surface_texture": "Lägger en bild, till exempel ett ortofoto, på en terräng eller en annan triangulerad yta.",
    "move_opening": "Flyttar en öppning med sin dörr eller sitt fönster till en annan vägg.",
    "flip_fill": "Vänder dörrar och fönster: åt vilket håll de öppnas eller på vilken sida gångjärnen sitter.",
    "swap_fill": "Gör om en dörr till fönster eller tvärtom i samma öppning, eller ger den en annan typ.",
    "set_revisions": "Skriver ett blads eller en ritnings revideringar i modellen, också de tidigare.",
    "update_coverings": "Passar in golv, innertak och väggytor efter rummen som de är nu, och en väggs beklädnad efter väggen, och ger isolering runt rör och kanaler en annan tjocklek.",
    "set_clearance": "Anger det fria utrymme som ett element behöver för användning och skötsel, som framför en panna.",
    "set_constituents": "Anger vad ett elements delar är gjorda av, med andelar (IfcMaterialConstituentSet).",
    "set_shape_aspect": "Namnger delar av ett elements form, som karm och glas (IfcShapeAspect).",
    "split_segment": "Delar ett rör, en kanal, en kabelstege eller en kabel i två, med ett mellanrum om det ska vara något mellan dem.",
    "create_run": "Drar en hel rör-, kanal- eller kabelsträcka längs punkter i ett steg, med böjar och anslutna portar.",
    "create_fitting": "Gör en böj, en övergång eller en förgrening mellan rör, kanaler eller kabelstegar och ansluter den till dem.",
    "insert_in_segment": "Sätter in en ventil, ett spjäll, en pump eller något annat i ett rör, en kanal eller en kabelstege och ansluter det.",
    "resize_run": "Ger rör, kanaler eller kabelstegar ett annat tvärsnitt, med böjar, övergångar och avgreningar.",
    "set_run_fall": "Ger rör ett fall mot det ställe dit de rinner.",
    "set_port_sizes": "Ger portarna på rör, kanaler och rördelar de mått som de saknar, så som de är ritade.",
    "append_element": "Kopierar ett element ur en annan öppen fil till modellen, med sin egen form.",
    "append_flat": "Hämtar en lägenhet med rum, väggar, dörrar, fönster och inredning ur en annan öppen fil, och behåller väggar som redan står där.",
    "create_alignment": "Gör en väg- eller spårlinje ur dess designparametrar: plan, profil och rälsförhöjning (IFC 4.3).",
    "edit_alignment": "Ändrar en linjes plan, profil, rälsförhöjning eller namn; det som följer linjen följer med.",
    "set_line_events": "Anger var vägens skevning och bredd ändras längs linjen, och ritar vägens kanter som egna linjer.",
    "set_stationing": "Anger linjens längdmätning: sektionerna på sina avstånd längs linjen, även där mätningen hoppar.",
    "place_along": "Placerar element längs en linje, med avstånd, sidomått och lutning.",
    "compute_space_boundaries": "Skriver rummens avgränsningsytor, på första eller andra nivån.",
    "create_structural_model": "Gör en analysmodell av byggnadens stomme, som den bärande strukturen räknas i.",
    "create_structural_connection": "Gör en knut i analysmodellen, med de upplag som håller den.",
    "create_structural_member": "Gör en stång eller en yta i analysmodellen, efter linje, kontur eller ett element i modellen.",
    "create_load_group": "Gör ett lastfall, en lastgrupp eller en lastkombination med sina faktorer.",
    "create_structural_load": "Lägger en last på en stång, en yta eller en knut, i ett lastfall.",
    "edit_structural_item": "Ändrar en analysmodell eller en del av den: knut, stång, yta, lastgrupp eller last.",
    "create_resource": "Gör en resurs för arbetet: arbetskraft, utrustning, material, produkt, arbetslag eller underentreprenad.",
    "edit_resource": "Ändrar en resurs: namn, arbete, beläggning, mängd eller kostnad.",
    "assign_resource": "Ger resursen till uppgifter i tidplanen, eller tar den från dem.",
    "create_objective": "Gör ett krav med mätbara gränser och ger det till objekten som ska uppfylla det.",
    "edit_objective": "Ändrar ett krav och dess gränser.",
    "assign_objective": "Ger ett krav till fler objekt, eller tar det från dem.",
    "remove_objective": "Tar bort ett krav ur modellen.",
    "create_wall_framing": "Gör en väggs reglar, syll, hammarband och avväxlingar som en sammansatt byggdel.",
    "update_type_from_element": "Gör en typ av delar som en av sina förekomster är nu, och låter de andra förekomsterna följa, eller ger en typ utan form ett objekts form.",
    "create_type": "Skapar en typ som bara har namn och klass och får sin form senare.",
    "move_origin": "Flyttar nollpunkten för en typ eller ett objekt och vrider dess axlar, utan att något flyttas i modellen.",
    "fill_to_parts": "Delar upp en dörrtyps eller fönstertyps form i karm, blad eller bågar, glas, handtag, tröskel och foder.",
    "set_type_solids": "Ritar en typs form fritt, som en eller flera konturer som dras ut från var sitt plan eller vrids runt en axel, och med urtag.",
    "parts_to_fill": "Ritar en dörrtyp eller fönstertyp av delar som en enda form igen.",
    "layers_to_parts": "Bygger upp väggar, bjälklag och tak med skikt i reglar eller bjälkar, isolering, skivor och de andra delar som skikten är.",
    "parts_to_layers": "Gör väggar, bjälklag och tak som är uppbyggda i delar till en kropp med sina skikt igen.",
    "create_reinforcing_bar": "Gör ett armeringsjärn som är bockat längs en bana, ett eller flera med ett avstånd.",
    "create_stirrups": "Gör byglar runt en rak balk, pelare, påle eller annat element med rektangulärt tvärsnitt.",
}
WORDS = {
    "sv": {
        "title": "Modelleringens operationer",
        "intro": [
            "Det här är operationerna som AI-panelen, `dm_changeset` i Analysera och modelleringsverktygen i Rita lägger i ett",
            "ändringsset (se [Modellera](modellera.md) och [Analysera](analysera.md)). De kommer ur katalogen i",
            "[ifc-model-ops](https://github.com/marwiss/IFC-Model-Ops), katalog %(version)s i formen `%(form)s`, och sidan skrivs ur den.",
        ],
        "rules": [
            "Längder är meter och vinklar grader. x och y ligger i våningens plan, och z räknas uppåt från våningen.",
            "Ett element eller en typ pekas ut med sitt GlobalId, sitt id i filen eller en referens `new-1`, `new-2` … som ett tidigare steg i samma ändringsset gav.",
            "Ett ändringsset rymmer högst %(max_steps)d steg. Ett argument som är `null` betyder att det inte anges.",
        ],
        "table": ("Operation", "Gör", "Slag", "Referens"),
        "effect": {"create": "skapar", "change": "ändrar", "delete": "tar bort", "project": "ändrar projektet", "read": "läser"},
        "ref": {"none": "–", "one": "en", "per_item": "en per angiven post"},
        "args": "Argument", "limits": "Gränser", "other": "Ändringssetet självt",
        "unit": {"count": "", "characters": " tecken", "m": " m", "deg": "°"},
    },
    "en": {
        "title": "The modelling operations",
        "intro": [
            "These are the operations that the AI panel, `dm_changeset` in Analyse and the modelling tools in Draw put in a change",
            "set (see [Modelling](modellera.md) and [Analyse](analysera.md)). They come from the catalogue of",
            "[ifc-model-ops](https://github.com/marwiss/IFC-Model-Ops), catalogue %(version)s in the form `%(form)s`, and this page is written from it.",
        ],
        "rules": [
            "Lengths are metres and angles degrees. x and y lie in the storey's plane, and z counts up from the storey.",
            "An element or a type is named by its GlobalId, its id in the file or a ref `new-1`, `new-2` … that an earlier step of the same change set gave.",
            "A change set holds at most %(max_steps)d steps. An argument that is `null` is not given.",
        ],
        "table": ("Operation", "Does", "Effect", "Ref"),
        "effect": {"create": "creates", "change": "changes", "delete": "deletes", "project": "changes the project", "read": "reads"},
        "ref": {"none": "–", "one": "one", "per_item": "one per item listed"},
        "args": "Arguments", "limits": "Limits", "other": "The change set itself",
        "unit": {"count": "", "characters": " characters", "m": " m", "deg": "°"},
    },
}


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(", ", ": "))


def module(raw):
    cat = json.loads(raw)
    sha = hashlib.sha256(raw).hexdigest()
    tools = [{"name": op["name"], "description": op["description"], "parameters": op["tool"]} for op in cat["operations"]]
    tools += [{"name": t["name"], "description": t["description"], "parameters": t["tool"]} for t in cat.get("tools", [])]
    summaries = {x["name"]: x["summary"] for x in cat["operations"] + cat.get("tools", []) if x.get("summary")}
    operations = {op["name"]: {"since": op["since"], "effect": op["effect"], "ref": op["ref"], "server": op["server"],
                               "limits": op.get("limits", [])} for op in cat["operations"]}
    lines = [
        "// @ts-check",
        "// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0",
        "/**",
        " * ifc-model-ops's catalogue of the modelling operations, for the AI's write tools (src/ai/write-tools.js). Written by",
        " * tools/model_ops.py from python/ifc-model-ops/model-ops.json (catalogue %s, form %s); do not edit, run the tool." % (cat["catalogue"], cat["form"]),
        " */",
        "(function () {",
        "  'use strict';",
        "  const D = globalThis.Dataspatium;",
        "  D.define('ai/model-ops', [], () => {",
        "    const SHA256 = %s;" % dump(sha),
        "    const FORM = %s;" % dump(cat["form"]),
        "    const VERSION = %s;" % dump(cat["catalogue"]),
        "    /** Each limit's value by its name, in the catalogue's unit (count, characters, m or deg). */",
        "    const LIMITS = {",
    ]
    lines += ["      %s: %s," % (name, dump(v["value"])) for name, v in cat["limits"].items()]
    lines += ["    };", "    /** Each value list by its name. */", "    const ENUMS = {"]
    lines += ["      %s: %s," % (name, dump(v["values"])) for name, v in cat["enums"].items()]
    lines += ["    };", "    /** Each operation's effect, the refs it gives, whether a server runs it, and the version it came in. */",
              "    const OPERATIONS = {"]
    lines += ["      %s: %s," % (name, dump(v)) for name, v in operations.items()]
    lines += ["    };", "    /** What each does, in one whole sentence, for the lists. @type {Record<string, string>} */", "    const SUMMARIES = {"]
    lines += ["      %s: %s," % (name, dump(v)) for name, v in summaries.items()]
    lines += ["    };", "    /** The tools as the providers see them: the operations' AI tools, then the catalogue's other tools. */",
              "    const TOOLS = ["]
    lines += ["      %s," % dump(t) for t in tools]
    lines += ["    ];",
              "    return { SHA256, FORM, VERSION, LIMITS, ENUMS, OPERATIONS, SUMMARIES, TOOLS };",
              "  });",
              "})();",
              ""]
    return "\n".join(lines)


TYPES = {
    "sv": {"string": "text", "number": "tal", "integer": "heltal", "boolean": "sant eller falskt", "object": "objekt", "array": "lista",
           "list of": "lista med %s"},
    "en": {"string": "text", "number": "number", "integer": "whole number", "boolean": "true or false", "object": "object",
           "array": "list", "list of": "list of %s"},
}


def kind(schema, lang):
    """An argument's type in short: text, number, [x, y], a list, an object … with '| null' when it may be left out."""
    names = TYPES[lang]
    types = schema.get("type", [])
    types = types if isinstance(types, list) else [types]
    named = [t for t in types if t != "null"]
    if named == ["array"]:
        items = schema.get("items", {})
        shown = "[x, y]" if items.get("type") == "number" else names["list of"] % kind(items, lang) if "type" in items else names["array"]
    else:
        shown = " | ".join(names.get(t, t) for t in named) or "–"
    return shown + (" | null" if "null" in types else "")


# What the app takes beside the core's fields, by operation (src/ai/write-tools.js), as the handbook tells it.
OWN = {"delete_elements": {
    "sv": "Appens eget argument: `opening` (text | null). Hålet i väggen tas bort med dörren eller fönstret som ensamt fyllde det, på alla vägar in i "
          "appen, och svaret säger det. `keep` låter hålet vara kvar, `delete` eller null tar bort det. Andra hål rörs aldrig. Kärnan har inte "
          "argumentet: där blir hålet kvar om öppningen inte står bland `ids`.",
    "en": "The app's own argument: `opening` (text | null). The hole in the wall is deleted with the door or the window that alone filled it, on every way into "
          "the app, and the answer says so. `keep` leaves the hole, `delete` or null takes it. Other holes are never touched. The core does not have "
          "the argument: there the hole stays unless the opening is among `ids`.",
}}


def document(cat, lang):
    """The handbook's reference of the operations in one language, as Markdown."""
    w = WORDS[lang]
    missing = [op["name"] for op in cat["operations"] + cat.get("tools", []) if op["name"] not in SV]
    if missing:
        raise SystemExit("tools/model_ops.py: no Swedish summary (SV) for %s" % ", ".join(missing))
    values = {"version": cat["catalogue"], "form": cat["form"], "max_steps": cat["limits"]["max_steps"]["value"]}
    out = ["# %s" % w["title"], ""]
    out += [line % values for line in w["intro"]] + [""]
    out += ["- %s" % (line % values) for line in w["rules"]] + [""]
    out += ["| %s |" % " | ".join(w["table"]), "|---|---|---|---|"]
    summary = (lambda op: SV[op["name"]]) if lang == "sv" else (lambda op: op["summary"])
    for op in cat["operations"]:
        # The help's anchors keep letters, digits and hyphens (ui/help slug): create_wall is #createwall.
        out.append("| [`%s`](#%s) | %s | %s | %s |" % (op["name"], op["name"].replace("_", ""), summary(op),
                                                       w["effect"].get(op["effect"], op["effect"]), w["ref"].get(op["ref"], op["ref"])))
    for op in cat["operations"]:
        out += ["", "## %s" % op["name"], "", summary(op)]
        if lang == "en":
            out += ["", op["description"]]
        args = op["tool"].get("properties", {})
        out += ["", "%s: %s." % (w["args"], ", ".join("`%s` (%s)" % (name, kind(schema, lang)) for name, schema in args.items()))]
        if op["name"] in OWN:
            out += ["", OWN[op["name"]][lang]]
        if op.get("limits"):
            shown = []
            for name in op["limits"]:
                limit = cat["limits"][name]
                value = str(limit["value"]).replace(".", ",") if lang == "sv" else str(limit["value"])  # 0,3 m in Swedish
                shown.append("`%s` %s%s" % (name, value, w["unit"].get(limit.get("unit"), " " + str(limit.get("unit") or ""))))
            out += ["", "%s: %s." % (w["limits"], ", ".join(shown))]
    for tool in cat.get("tools", []):
        out += ["", "## %s" % tool["name"], "", "%s. %s" % (w["other"], SV[tool["name"]] if lang == "sv" else tool["summary"])]
        args = tool["tool"].get("properties", {})
        out += ["", "%s: %s." % (w["args"], ", ".join("`%s` (%s)" % (name, kind(schema, lang)) for name, schema in args.items()))]
    return "\n".join(out) + "\n"


def outputs():
    raw = CATALOGUE.read_bytes()
    cat = json.loads(raw)
    files = {OUT: module(raw)}
    for lang in WORDS:
        files[ROOT / "presets" / "help" / lang / DOC] = document(cat, lang)
    return files


def main(argv):
    files = outputs()
    if "--check" in argv:
        stale = [path for path, text in files.items() if not path.exists() or path.read_text(encoding="utf-8") != text]
        for path in stale:
            print("%s is not what %s gives: run python -I tools/model_ops.py" % (path.relative_to(ROOT).as_posix(), CATALOGUE.relative_to(ROOT).as_posix()))
        if not stale:
            print("%s hold" % ", ".join(path.relative_to(ROOT).as_posix() for path in files))
        return 1 if stale else 0
    for path, text in files.items():
        path.write_text(text, encoding="utf-8", newline="\n")
        print("wrote %s" % path.relative_to(ROOT).as_posix())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
