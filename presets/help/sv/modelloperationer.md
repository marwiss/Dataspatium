# Modelleringens operationer

Det här är operationerna som AI-panelen, `dm_changeset` i Analysera och modelleringsverktygen i Rita lägger i ett
ändringsset (se [Modellera](modellera.md) och [Analysera](analysera.md)). De kommer ur katalogen i
[ifc-model-ops](https://github.com/marwiss/IFC-Model-Ops), katalog 1.146.0 i formen `dataspatium-tools/1`, och sidan skrivs ur den.

- Längder är meter och vinklar grader. x och y ligger i våningens plan, och z räknas uppåt från våningen.
- Ett element eller en typ pekas ut med sitt GlobalId, sitt id i filen eller en referens `new-1`, `new-2` … som ett tidigare steg i samma ändringsset gav.
- Ett ändringsset rymmer högst 200 steg. Ett argument som är `null` betyder att det inte anges.

| Operation | Gör | Slag | Referens |
|---|---|---|---|
| [`create_storeys_and_grid`](#createstoreysandgrid) | Lägger till våningar, ett rektangulärt rutnät eller båda. | skapar | – |
| [`define_type`](#definetype) | Definierar en typ för väggar, bjälklag, tak, beklädnader, pelare, balkar, stänger, fundament, räcken, dörrar, fönster, glasfasader, rör, kanaler, kabelstegar eller kablar. | skapar | en |
| [`create_wall`](#createwall) | Lägger till en rak vägg längs en axel på en våning. | skapar | en |
| [`create_slab`](#createslab) | Lägger till ett bjälklag med en kontur på en våning, plant eller med lutning. | skapar | en |
| [`create_roof`](#createroof) | Lägger till ett sadeltak, valmat tak, pulpettak eller platt tak av takplattor över en rektangel eller en kontur. | skapar | en |
| [`create_opening`](#createopening) | Tar upp en öppning i en vägg, med en dörr, ett fönster eller tom. | skapar | en |
| [`create_element`](#createelement) | Lägger till en byggdel utan eget verktyg, en trappa, en rak ramp, ett räcke eller en glasfasad. | skapar | en |
| [`create_spaces`](#createspaces) | Gör rummen som väggarna omsluter till utrymmen (IfcSpace). | skapar | en per angiven post |
| [`split_space`](#splitspace) | Ger varje rum sitt eget utrymme när väggar delar ett; den största delen behåller GlobalId, nummer, namn och uppgifter. | skapar | en per angiven post |
| [`join_spaces`](#joinspaces) | Slår ihop rum när väggen mellan dem är borta; det största behåller GlobalId, nummer, namn och uppgifter. | ändrar | – |
| [`fit_spaces`](#fitspaces) | Anpassar rum till väggarna runt dem som de står nu; rummet behåller GlobalId, namn, uppgifter och höjd. | ändrar | – |
| [`set_properties`](#setproperties) | Sätter egenskaper i en egenskaps- eller mängduppsättning på element eller typer. | ändrar | – |
| [`set_classification`](#setclassification) | Klassar element med en klass ur ett namngivet klassifikationssystem. | ändrar | – |
| [`remove_classification`](#removeclassification) | Tar bort en klass i ett namngivet klassifikationssystem från element eller typer. | ändrar | – |
| [`assign`](#assign) | Flyttar element till en våning, ger dem ett material eller båda. | ändrar | – |
| [`set_material`](#setmaterial) | Ger ett material i modellen dess kategori, dess densitet, den resurs i ett bibliotek som det står för, ett nytt namn eller en beskrivning. | ändrar | – |
| [`edit_element`](#editelement) | Ändrar en vägg, ett bjälklag, en öppning, en dörr, ett fönster, ett tak, en trappa eller terrängen på plats och behåller dess GlobalId. | ändrar | – |
| [`transform_elements`](#transformelements) | Flyttar element en sträcka i våningens plan. | ändrar | – |
| [`delete_elements`](#deleteelements) | Tar bort element med det som hänger på dem. | tar bort | – |
| [`set_site`](#setsite) | Placerar modellen på jorden: platsens läge och kartkonverteringen. | ändrar projektet | – |
| [`set_responsible_party`](#setresponsibleparty) | Anger organisationen som svarar för modellen, med dess roll. | ändrar projektet | – |
| [`set_document`](#setdocument) | Hänvisar element till ett dokument utanför modellen, som detaljplanen platsen ligger i. | ändrar | – |
| [`set_group`](#setgroup) | Samlar rum i en zon, som en lägenhet eller en brandcell, eller element i ett system, som ett värmesystem. | ändrar | – |
| [`set_approval`](#setapproval) | Godkänner eller släpper objekt under ett namn, som ett kontrollområde frisläppt för produktion, med status, nivå och dag. | ändrar | – |
| [`append_type`](#appendtype) | Hämtar en typ ur ett bibliotek till modellen, med dess ursprung. | skapar | en |
| [`update_type`](#updatetype) | Uppdaterar en typ i modellen från biblioteket den kom ifrån. | ändrar | – |
| [`change_type`](#changetype) | Ger element en annan typ av deras klass. | ändrar | – |
| [`purge_unused`](#purgeunused) | Tar bort typer, materialuppsättningar, material, profiler, portar och relationer som inget använder. | tar bort | – |
| [`rotate_elements`](#rotateelements) | Vrider element kring en lodrät linje i våningens plan. | ändrar | – |
| [`mirror_elements`](#mirrorelements) | Speglar element på plats i en linje i våningens plan. | ändrar | – |
| [`copy_elements`](#copyelements) | Kopierar element med en förskjutning i våningens plan, eller till flera våningar. | skapar | en per angiven post |
| [`lift_type`](#lifttype) | Lyfter en typ ur en annan modell till den här modellen, ett typbibliotek. | skapar | en |
| [`edit_fill_type`](#editfilltype) | Ändrar en dörr- eller fönstertyps karm och bågar: öppningssätt eller indelning, karmens djup och tjocklek, bågarnas djup och en dörrs överljus, tröskel och foder. | ändrar | – |
| [`create_dormer`](#createdormer) | Lägger till en takkupa med sadeltak eller pulpettak på ett takfall, med väggar, hål i taket och fönster. | skapar | en |
| [`set_reference_designation`](#setreferencedesignation) | Ger element och typer en referensbeteckning enligt IEC 81346 (till exempel =A1-UAA001) i Tag, där Praxi lägger den, eller tar bort den. | ändrar | – |
| [`split_wall`](#splitwall) | Delar en vägg i två vid ett avstånd från dess början; öppningarna följer den del de ligger i. | skapar | en |
| [`merge_walls`](#mergewalls) | Slår ihop två väggar som möts ände mot ände på en linje till den första. | ändrar | – |
| [`align_walls`](#alignwalls) | Flyttar väggar i sidled så att deras yta till vänster eller höger om en parallell vägg, eller deras mitt, ligger i linje med den väggens. | ändrar | – |
| [`extend_walls`](#extendwalls) | Förlänger väggar upp till undersidan av ett bjälklag ovanför och kopplar dem till det. | ändrar | – |
| [`create_footings`](#createfootings) | Lägger en grundsula under var och en av väggarna, centrerad under väggen med överkanten vid väggens underkant, eller under plattan på mark som väggen står på. | skapar | en per angiven post |
| [`change_class`](#changeclass) | Ger byggdelar en annan IFC-klass på plats, som en proxy som blir en dörr, och behåller deras GlobalId och STEP-id. | ändrar | – |
| [`define_pset_template`](#definepsettemplate) | Definierar en egen egenskapsuppsättning för projektet som en mall i projektbiblioteket. | ändrar projektet | – |
| [`set_attributes`](#setattributes) | Sätter namn, beskrivning, långt namn, objekttyp eller tagg på objekt, vart och ett sitt eget, som en tabell hämtad med GlobalId anger dem. | ändrar | – |
| [`create_assembly`](#createassembly) | Samlar element, eller delar av en helhet, till en sammansättning (IfcElementAssembly), som ett bjälklags reglar och skivor. | skapar | en |
| [`array_elements`](#arrayelements) | Upprepar element längs en linje som vanliga kopior, som reglar med ett visst avstånd. | skapar | en per angiven post |
| [`remove_assembly`](#removeassembly) | Löser upp sammansättningar och lägger tillbaka deras delar i våningen, eller i helheten ovanför. | ändrar | – |
| [`create_coverings`](#createcoverings) | Ger rum golvbeläggning eller innertak, väggars utsida fasadbeklädnad eller bjälklag isolering eller tätskikt (IfcCovering). | skapar | en per angiven post |
| [`create_slab_opening`](#createslabopening) | Tar upp en bjälklagsöppning eller ett urtag i ett bjälklag eller en takplatta, som ett trapphål (IfcOpeningElement). | skapar | en |
| [`define_type_from_element`](#definetypefromelement) | Gör en typ ur ett element, med dess form och material, som elementet sedan får (Bonsais omvandling till typ). | skapar | en |
| [`update_type_from_element`](#updatetypefromelement) | Gör en typ av delar som en av sina förekomster är nu, och låter de andra förekomsterna följa, eller ger en typ utan form ett objekts form. | ändrar | – |
| [`create_separation_line`](#createseparationline) | Ritar en rumsgränslinje där ingen vägg skiljer två rum åt (IfcVirtualElement). | skapar | en |
| [`create_terrain`](#createterrain) | Gör tomtens terräng ur ett rutnät av höjder eller ur trianglar (IfcGeographicElement TERRAIN). | skapar | en |
| [`cut_terrain`](#cutterrain) | Skär bort marken under en byggnads fotavtryck i en terräng, eller lägger den plan där med en slänt eller ett band runt om. | ändrar | – |
| [`grade_terrain`](#gradeterrain) | Formar en terräng under och bredvid en väg längs en linje, med slänter till marken runt om. | ändrar | – |
| [`create_building`](#createbuilding) | Lägger till ytterligare en byggnad på tomten, med eget läge och egna våningar (IfcBuilding). | skapar | en |
| [`create_existing_building`](#createexistingbuilding) | Lägger till en befintlig byggnad, som grannens hus, som en enkel volym med sin status (IfcBuildingElementProxy). | skapar | en |
| [`create_property_line`](#createpropertyline) | Ritar fastighetsgränsen, en byggnadslinje, som byggnader ska hålla sig bakom, eller ett servitutsområde på tomten (IfcAnnotation). | skapar | en |
| [`copy_building`](#copybuilding) | Kopierar en byggnad med allt i den till ett nytt läge på tomten, vriden eller speglad (IfcBuilding). | skapar | en |
| [`remove_properties`](#removeproperties) | Tar bort egenskaper eller mängder med givna namn ur en uppsättning som objekten och typerna har som sin egen. | tar bort | – |
| [`set_quantities`](#setquantities) | Skriver mängder efter en egen mätmetod i en egen mängduppsättning på objekten, skilda från basmängderna. | ändrar | – |
| [`remove_psets`](#removepsets) | Tar bort egenskapsuppsättningar med givna namn, som ett programs egna när innehållet står på IFC:s sätt. | tar bort | – |
| [`compute_quantities`](#computequantities) | Mäter basmängderna på elementens eller hela modellens geometri och skriver dem i deras Qto_-uppsättningar. | ändrar | – |
| [`tidy_owner_history`](#tidyownerhistory) | Slår ihop likadana ägarhistoriker, program, personer och organisationer, och avidentifierar personerna om så önskas. | ändrar | – |
| [`tidy_relations`](#tidyrelations) | Tar ut delar av ett element ur en egen rumslig behållare, eftersom IFC håller en del i sin helhet. | ändrar | – |
| [`create_drawing`](#createdrawing) | Lagrar en plan, sektion eller fasad i modellen på IFC:s sätt: kamera, vyvolym, skala, etiketter, rutnätets axlar och ritningsblad. | skapar | en |
| [`update_drawing`](#updatedrawing) | Ändrar en ritning på plats med samma GlobalId: namn, vy, skala, kamera, volym, våning, element, etiketter, rutnätets axlar eller blad. | ändrar | – |
| [`set_revisions`](#setrevisions) | Skriver ett blads eller en ritnings revideringar i modellen, också de tidigare. | ändrar | – |
| [`remove_drawing`](#removedrawing) | Tar bort en ritning med dess etiketter, grupp, dokument och plats på ett blad; elementen den visar står kvar. | tar bort | – |
| [`set_material_style`](#setmaterialstyle) | Ger ett material hur en ritning ritar det där det skärs: konturlinje, skraffering och fyllnad. | ändrar | – |
| [`set_status`](#setstatus) | Markerar element som nya, befintliga, rivs eller tillfälliga, i varje elements egen gemensamma egenskapsuppsättning. | ändrar | – |
| [`create_phase`](#createphase) | Skapar en fas i arbetet, som rivningen före en ombyggnad, som en aktivitet i projektets tidplan. | skapar | en |
| [`assign_phase`](#assignphase) | Ger element till en fas, den som bygger eller river dem, eller tar ut dem ur den. | ändrar | – |
| [`remove_phase`](#removephase) | Tar bort en fas med dess datum, ordningsföljd och tilldelningar; elementen står kvar. | tar bort | – |
| [`edit_type`](#edittype) | Ändrar en vägg-, bjälklags-, tak- eller beklädnadstyps skikt, eller en pelar-, balk- eller grundtyps profil och material, dess namn eller fördefinierade typ på plats, och dess element med den. | ändrar | – |
| [`create_site`](#createsite) | Lägger till ytterligare en tomt i projektet, med eget läge (IfcSite). | skapar | en |
| [`create_grid`](#creategrid) | Lägger till ett rutnät i en tomt, en byggnad eller en våning, rektangulärt eller axel för axel (IfcGrid). | skapar | en |
| [`edit_grid`](#editgrid) | Flyttar, döper om, lägger till eller tar bort ett rutnäts axlar. | ändrar | – |
| [`create_dimension`](#createdimension) | Skriver en mätning in i modellen som ett mått som andra program ritar (IfcAnnotation DIMENSION). | skapar | en |
| [`create_spatial`](#createspatial) | Lägger till en tomt, byggnad, våning, ett rum, en zon eller en anläggning under projektet eller en rumslig del, där IFC tillåter det. | skapar | en |
| [`set_entity_attributes`](#setentityattributes) | Ändrar attribut på vilken post som helst i filen, med eller utan GlobalId, till värden som schemat tillåter, som STEP-kod gör. | ändrar | – |
| [`add_to_assembly`](#addtoassembly) | Gör befintliga element till delar av en befintlig sammansättning, ett tak, en trappa eller en annan helhet i dess våning. | ändrar | – |
| [`create_group`](#creategroup) | Skapar en grupp, ett system, en zon, ett distributionssystem eller en krets eller ett byggsystem, med eller utan medlemmar, där IFC tillåter det. | skapar | en |
| [`create_port`](#createport) | Lägger till en port (ett in- eller utlopp) på ett rör, en kanal, en kabel, ett don eller en annan distributionsdel. | skapar | en |
| [`connect_ports`](#connectports) | Kopplar ihop två portar på två element, från källan till mottagaren, eller tar bort kopplingen. | ändrar | – |
| [`normalize_georeference`](#normalizegeoreference) | Flyttar platsens vridning och förskjutning till kartomvandlingen, så att byggnaden står rakt i projektet och ligger kvar på kartan. | ändrar projektet | – |
| [`attach_fill`](#attachfill) | Sätter dörrar, fönster och öppningar som ligger lösa i den vägg, det bjälklag eller det tak de står i. | ändrar | – |
| [`rebase_coordinates`](#rebasecoordinates) | Flyttar modellens koordinater nära projektets origo och håller förskjutningen i kartomvandlingen. | ändrar projektet | – |
| [`merge_storeys`](#mergestoreys) | Slår ihop våningar som egentligen är en till en av dem; allt står kvar där det står. | ändrar | – |
| [`edit_storey`](#editstorey) | Ändrar en vånings namn, beskrivning, långa namn eller nivå på plats. | ändrar | – |
| [`adopt_guids`](#adoptguids) | Ger element tillbaka de GlobalId de hade i en tidigare version av modellen. | ändrar | – |
| [`renew_guids`](#renewguids) | Ger nya GlobalId till objekt som delar ett, eller vars GlobalId inte är giltigt. | ändrar | – |
| [`remove_representation`](#removerepresentation) | Tar formen av element vars delar redan har den, så att inget ritas och räknas två gånger. | ändrar | – |
| [`rebuild_as_extrusion`](#rebuildasextrusion) | Gör former av ytor som är prismor till extruderingar, som sedan går att ändra. | ändrar | – |
| [`merge_stacked`](#mergestacked) | Slår ihop väggar eller pelare som ett program delat per våning till en från fot till topp. | ändrar | – |
| [`repair_geometry`](#repairgeometry) | Tar bort upprepade punkter, tomma ytor och tomma former som inte ändrar hur något ser ut. | ändrar | – |
| [`set_group_parent`](#setgroupparent) | Lägger en grupp, en zon eller ett system som finns i en annan, eller tar ut den. | ändrar | – |
| [`set_asset`](#setasset) | Ger en tillgång eller en inventarieförteckning dess beteckning, ägare, användare, värden och datum. | ändrar | – |
| [`nest_elements`](#nestelements) | Fäster komponenter vid ett element (IfcRelNests), som en blandare vid ett tvättställ, eller tar loss dem. | ändrar | – |
| [`move_spatial`](#movespatial) | Flyttar en tomt, en byggnad, en våning, ett rum eller en annan rumslig del till en annan överordnad. | ändrar | – |
| [`join_walls`](#joinwalls) | Fogar väggar med gering, rakt eller som ett T och förlänger eller kortar dem till där de möts. | ändrar | – |
| [`clip_elements`](#clipelements) | Klipper element mot ett annat: tar bort det som ligger inuti det, eller behåller det under eller över ett bjälklag eller tak. | ändrar | – |
| [`create_work_schedule`](#createworkschedule) | Skapar en tidplan för arbetet (IfcWorkSchedule), som en planerad, en referensplan eller den verkliga. | skapar | en |
| [`create_task`](#createtask) | Lägger till en uppgift eller en milstolpe i en tidplan, med dagar och de uppgifter den följer (IfcTask). | skapar | en |
| [`set_task_time`](#settasktime) | Ger en uppgift dess planerade och verkliga dagar, dess varaktighet och hur mycket som är färdigt. | ändrar | – |
| [`link_tasks`](#linktasks) | Anger ordningen mellan två uppgifter, med fördröjning, eller tar bort den (IfcRelSequence). | ändrar | – |
| [`move_task`](#movetask) | Flyttar en uppgift med dess deluppgifter till en annan uppgift, till tidplanens rot eller före en uppgift. | ändrar | – |
| [`create_cost_schedule`](#createcostschedule) | Skapar en kostnadskalkyl, som en budget eller ett anbud (IfcCostSchedule). | skapar | en |
| [`create_cost_item`](#createcostitem) | Lägger till en post i en kostnadskalkyl, med à-priser och mängder (IfcCostItem). | skapar | en |
| [`assign_cost`](#assigncost) | Ger en kostnadspost elementen den omfattar, och deras mängder, eller tar ut dem. | ändrar | – |
| [`set_units`](#setunits) | Sätter projektets enheter för längd, area, volym, vinkel och pengar, och räknar om filens tal till dem. | ändrar projektet | – |
| [`create_context`](#createcontext) | Lägger till en representationskontext eller en underkontext i projektet, som en för planer. | skapar | en |
| [`set_true_north`](#settruenorth) | Anger åt vilket håll norr ligger från modellens y-axel (TrueNorth). | ändrar projektet | – |
| [`assign_actor`](#assignactor) | Anger organisationen som svarar för element, som en entreprenör, eller tar ut dem. | ändrar | – |
| [`create_elements`](#createelements) | Lägger till många byggdelar av samma slag i ett steg, som väggarna ur en ritning, med gemensamma fält och en referens var. | skapar | en per angiven post |
| [`create_geographic_element`](#creategeographicelement) | Lägger till en väg, vattenyta, ett träd eller annat i landskapet på tomten (IfcGeographicElement). | skapar | en |
| [`edit_curtain_wall`](#editcurtainwall) | Ändrar en glasfasads rutnät på plats: flyttar, lägger till eller tar bort linjer och byter paneler. | ändrar | – |
| [`edit_cost_item`](#editcostitem) | Ändrar en kostnadsposts namn, beteckning, beskrivning, à-priser, mängder eller plats. | ändrar | – |
| [`remove_cost_item`](#removecostitem) | Tar bort en kostnadspost, med eller utan posterna under den; elementen står kvar. | tar bort | – |
| [`create_work_calendar`](#createworkcalendar) | Skapar en arbetskalender med arbetstider och lediga dagar (IfcWorkCalendar). | skapar | en |
| [`edit_work_calendar`](#editworkcalendar) | Ändrar en arbetskalenders namn, arbetstider eller lediga dagar på plats. | ändrar | – |
| [`assign_work_calendar`](#assignworkcalendar) | Ger tidplaner och uppgifter en arbetskalender, eller tar bort den från dem. | ändrar | – |
| [`move_opening`](#moveopening) | Flyttar en öppning med sin dörr eller sitt fönster till en annan vägg. | ändrar | – |
| [`flip_fill`](#flipfill) | Vänder dörrar och fönster: åt vilket håll de öppnas eller på vilken sida gångjärnen sitter. | ändrar | – |
| [`swap_fill`](#swapfill) | Gör om en dörr till fönster eller tvärtom i samma öppning, eller ger den en annan typ. | ändrar | – |
| [`update_coverings`](#updatecoverings) | Passar in golv, innertak och väggytor efter rummen som de är nu, och en väggs beklädnad efter väggen, och ger isolering runt rör och kanaler en annan tjocklek. | ändrar | – |
| [`set_constituents`](#setconstituents) | Anger vad ett elements delar är gjorda av, med andelar (IfcMaterialConstituentSet). | ändrar | – |
| [`set_clearance`](#setclearance) | Anger det fria utrymme som ett element behöver för användning och skötsel, som framför en panna. | ändrar | – |
| [`set_shape_aspect`](#setshapeaspect) | Namnger delar av ett elements form, som karm och glas (IfcShapeAspect). | ändrar | – |
| [`set_surface_texture`](#setsurfacetexture) | Lägger en bild, till exempel ett ortofoto, på en terräng eller en annan triangulerad yta. | ändrar | – |
| [`create_plan_symbols`](#createplansymbols) | Ger dörrar och fönster de symboler som andra program ritar dem med i plan. | ändrar | – |
| [`edit_array`](#editarray) | Ändrar antalet eller avstånden i en rad eller ett rutnät av lika element. | ändrar | – |
| [`assign_layer`](#assignlayer) | Lägger element på ett lager (IfcPresentationLayerAssignment), eller tar dem från sina lager. | ändrar | – |
| [`edit_layer`](#editlayer) | Byter namn, beskrivning eller identifierare på ett lager, eller slår ihop det med ett annat. | ändrar | – |
| [`remove_layer`](#removelayer) | Tar bort ett lager; det som ligger på det står kvar. | ändrar | – |
| [`set_face_style`](#setfacestyle) | Ger enskilda ytor hos en triangulerad kropp eller en facetterad brep en egen färg. | ändrar | – |
| [`split_segment`](#splitsegment) | Delar ett rör, en kanal, en kabelstege eller en kabel i två, med ett mellanrum om det ska vara något mellan dem. | skapar | en |
| [`create_fitting`](#createfitting) | Gör en böj, en övergång eller en förgrening mellan rör, kanaler eller kabelstegar och ansluter den till dem. | skapar | en |
| [`insert_in_segment`](#insertinsegment) | Sätter in en ventil, ett spjäll, en pump eller något annat i ett rör, en kanal eller en kabelstege och ansluter det. | skapar | en |
| [`resize_run`](#resizerun) | Ger rör, kanaler eller kabelstegar ett annat tvärsnitt, med böjar, övergångar och avgreningar. | ändrar | – |
| [`set_run_fall`](#setrunfall) | Ger rör ett fall mot det ställe dit de rinner. | ändrar | – |
| [`set_port_sizes`](#setportsizes) | Ger portarna på rör, kanaler och rördelar de mått som de saknar, så som de är ritade. | ändrar | – |
| [`append_element`](#appendelement) | Kopierar ett element ur en annan öppen fil till modellen, med sin egen form. | skapar | en |
| [`append_flat`](#appendflat) | Hämtar en lägenhet med rum, väggar, dörrar, fönster och inredning ur en annan öppen fil, och behåller väggar som redan står där. | skapar | en per angiven post |
| [`create_wall_framing`](#createwallframing) | Gör en väggs reglar, syll, hammarband och avväxlingar som en sammansatt byggdel. | skapar | en |
| [`layers_to_parts`](#layerstoparts) | Bygger upp väggar, bjälklag och tak med skikt i reglar eller bjälkar, isolering, skivor och de andra delar som skikten är. | ändrar | – |
| [`parts_to_layers`](#partstolayers) | Gör väggar, bjälklag och tak som är uppbyggda i delar till en kropp med sina skikt igen. | ändrar | – |
| [`fill_to_parts`](#filltoparts) | Delar upp en dörrtyps eller fönstertyps form i karm, blad eller bågar, glas, handtag, tröskel och foder. | ändrar | – |
| [`parts_to_fill`](#partstofill) | Ritar en dörrtyp eller fönstertyp av delar som en enda form igen. | ändrar | – |
| [`create_reinforcing_bar`](#createreinforcingbar) | Gör ett armeringsjärn som är bockat längs en bana, ett eller flera med ett avstånd. | skapar | en |
| [`create_stirrups`](#createstirrups) | Gör byglar runt en rak balk, pelare, påle eller annat element med rektangulärt tvärsnitt. | skapar | en |
| [`create_alignment`](#createalignment) | Gör en väg- eller spårlinje ur dess designparametrar: plan, profil och rälsförhöjning (IFC 4.3). | skapar | en |
| [`edit_alignment`](#editalignment) | Ändrar en linjes plan, profil, rälsförhöjning eller namn; det som följer linjen följer med. | ändrar | – |
| [`set_stationing`](#setstationing) | Anger linjens längdmätning: sektionerna på sina avstånd längs linjen, även där mätningen hoppar. | ändrar | – |
| [`place_along`](#placealong) | Placerar element längs en linje, med avstånd, sidomått och lutning. | ändrar | – |
| [`compute_space_boundaries`](#computespaceboundaries) | Skriver rummens avgränsningsytor, på första eller andra nivån. | ändrar | – |
| [`create_structural_model`](#createstructuralmodel) | Gör en analysmodell av byggnadens stomme, som den bärande strukturen räknas i. | skapar | en |
| [`create_structural_connection`](#createstructuralconnection) | Gör en knut i analysmodellen, med de upplag som håller den. | skapar | en |
| [`create_structural_member`](#createstructuralmember) | Gör en stång eller en yta i analysmodellen, efter linje, kontur eller ett element i modellen. | skapar | en |
| [`create_load_group`](#createloadgroup) | Gör ett lastfall, en lastgrupp eller en lastkombination med sina faktorer. | skapar | en |
| [`create_structural_load`](#createstructuralload) | Lägger en last på en stång, en yta eller en knut, i ett lastfall. | skapar | en |
| [`edit_structural_item`](#editstructuralitem) | Ändrar en analysmodell eller en del av den: knut, stång, yta, lastgrupp eller last. | ändrar | – |
| [`create_resource`](#createresource) | Gör en resurs för arbetet: arbetskraft, utrustning, material, produkt, arbetslag eller underentreprenad. | skapar | en |
| [`edit_resource`](#editresource) | Ändrar en resurs: namn, arbete, beläggning, mängd eller kostnad. | ändrar | – |
| [`assign_resource`](#assignresource) | Ger resursen till uppgifter i tidplanen, eller tar den från dem. | ändrar | – |
| [`create_objective`](#createobjective) | Gör ett krav med mätbara gränser och ger det till objekten som ska uppfylla det. | skapar | en |
| [`edit_objective`](#editobjective) | Ändrar ett krav och dess gränser. | ändrar | – |
| [`assign_objective`](#assignobjective) | Ger ett krav till fler objekt, eller tar det från dem. | ändrar | – |
| [`remove_objective`](#removeobjective) | Tar bort ett krav ur modellen. | tar bort | – |
| [`add_classification`](#addclassification) | Lägger in ett klassifikationssystem i modellen utan att något klassas än. | skapar | en |
| [`remove_from_assembly`](#removefromassembly) | Tar en eller flera delar ur helheten de hör till; de ligger kvar där de ligger. | ändrar | – |
| [`update_alike_assemblies`](#updatealikeassemblies) | Gör de andra sammansättningarna av samma typ lika en av dem, var och en där den står. | ändrar | – |
| [`release_assemblies`](#releaseassemblies) | Lossar sammansättningar från deras typ, så att de inte längre ändras med de andra. | ändrar | – |
| [`split_slab`](#splitslab) | Delar ett bjälklag i två längs en linje; hål, urtag och det som ligger på det följer den del de hör till. | skapar | en |
| [`reference_elements`](#referenceelements) | Låter element och rum höra även till fler våningar eller andra rumsliga delar än den de ligger i (IfcRelReferencedInSpatialStructure), eller tar bort dem därifrån. | ändrar | – |
| [`set_performance_history`](#setperformancehistory) | Skriver vad en byggnad eller en mätare har använt av el, värme, vatten, bränsle och ånga varje år, med källan (IfcPerformanceHistory). | ändrar | – |
| [`set_measured_air_flow`](#setmeasuredairflow) | Skriver det uppmätta luftflödet vid luftdon, med tid och källa, bredvid det projekterade, som aldrig ändras. | ändrar | – |
| [`set_service_life`](#setservicelife) | Anger hur många år element väntas hålla, i alla scheman, eller tar bort det. | ändrar | – |
| [`copy_work_schedule`](#copyworkschedule) | Kopierar en hel tidplan med uppgifterna och deras ordning, som en referensplan att jämföra med. | skapar | en |
| [`edit_property_line`](#editpropertyline) | Ritar om en fastighetsgräns, byggnadslinje eller ett servitutsområde på plats; gränsens byggnadslinjer räknas ut på nytt. | ändrar | – |
| [`edit_port`](#editport) | Ändrar en port på plats: namn, flödesriktning, slag, systemtyp eller plats, och om så önskas den port den är ansluten till. | ändrar | – |
| [`change_group_class`](#changegroupclass) | Ger system och grupper en annan klass på plats, som ett IfcSystem som blir ett distributionssystem, med samma GlobalId och medlemmar. | ändrar | – |
| [`relate_interference`](#relateinterference) | Säger att två element möts eller korsar varandra (IfcRelInterferesElements), som en vägg och röret genom den, eller tar bort det. | ändrar | – |
| [`set_library`](#setlibrary) | Hänvisar objekt och typer till en post i ett bibliotek utanför modellen, som en produktdatabas (IfcLibraryReference), eller tar bort hänvisningen. | ändrar | – |
| [`set_library_information`](#setlibraryinformation) | Säger vad biblioteket som filen är heter, dess version, dag, utgivare, adress och licens, så att filen kan delas som den är. | ändrar | – |
| [`create_line`](#createline) | Ritar en linje i rummet som berättar något, till exempel vattnets väg (IfcAnnotation). | skapar | en |
| [`set_line_events`](#setlineevents) | Anger var vägens skevning och bredd ändras längs linjen, och ritar vägens kanter som egna linjer. | ändrar | – |
| [`create_surface_feature`](#createsurfacefeature) | Lägger en vägmarkering eller annat på ytan av ett element (IfcSurfaceFeature). | skapar | en |
| [`create_pavement`](#createpavement) | Samlar en vägs lager (IfcCourse) till en beläggning (IfcPavement) med deras mängder tillsammans. | skapar | en |
| [`split_along`](#splitalong) | Delar det som sveps längs en linje vid valda avstånd, så att varje sträcka blir ett eget objekt på samma linje. | skapar | en per angiven post |
| [`array_along`](#arrayalong) | Upprepar ett element längs en linje, som slipers längs ett spår. | skapar | en per angiven post |
| [`create_surface_layer`](#createsurfacelayer) | Lägger till ett objekt som är lika tjockt överallt under en yta av trianglar, till exempel ett lager i en korsning. | skapar | en |
| [`mark_junction`](#markjunction) | Märker var en korsning eller cirkulationsplats ligger på de väglinjer som möts i den (IfcReferent). | ändrar | – |
| [`edit_surface_feature`](#editsurfacefeature) | Ritar om en vägmarkering eller annat på en yta på plats, som när linjen den följer har ändrats, med samma GlobalId. | ändrar | – |
| [`edit_sections`](#editsections) | Ger det som sveps längs en linje andra sektioner på plats, som när vägen breddas eller lutar på andra ställen. | ändrar | – |
| [`edit_surface_layer`](#editsurfacelayer) | Ger ett lager som följer en yta, som i en korsning, en annan yta på plats, med GlobalId, egenskaper och helhet kvar. | ändrar | – |
| [`create_annotation`](#createannotation) | Skriver in punkter eller en yta som berättar något, till exempel inmätta punkter eller ytan ett fordon sveper över (IfcAnnotation). | skapar | en |
| [`fill_wall_opening`](#fillwallopening) | Sätter igen en öppning i en vägg med en ny väggbit, eller visar väggbiten som sågas ut för öppningen. | skapar | en |
| [`create_action_request`](#createactionrequest) | Skriver vad någon har bett om, som ett fel som anmälts i ett rum (IfcActionRequest). | skapar | en |
| [`create_project_order`](#createprojectorder) | Skriver en beställning av arbete, som arbetsordern ett anmält fel leder till (IfcProjectOrder). | skapar | en |
| [`create_type`](#createtype) | Skapar en typ som bara har namn och klass och får sin form senare. | skapar | en |
| [`move_origin`](#moveorigin) | Flyttar nollpunkten för en typ eller ett objekt och vrider dess axlar, utan att något flyttas i modellen. | ändrar | – |
| [`set_type_solids`](#settypesolids) | Ritar en typs form fritt, som en eller flera konturer som dras ut från var sitt plan eller vrids runt en axel, och med urtag. | ändrar | – |
| [`create_run`](#createrun) | Drar en hel rör-, kanal- eller kabelsträcka längs punkter i ett steg, med böjar och anslutna portar. | skapar | en per angiven post |

## create_storeys_and_grid

Lägger till våningar, ett rektangulärt rutnät eller båda.

Argument: `storeys` (lista med objekt | null), `building` (text | heltal | null), `grid` (objekt | null).

Gränser: `text_length` 200 tecken, `grid_max_bays` 100.

## define_type

Definierar en typ för väggar, bjälklag, tak, beklädnader, pelare, balkar, stänger, fundament, räcken, dörrar, fönster, glasfasader, rör, kanaler, kabelstegar eller kablar.

Argument: `kind` (text), `name` (text), `layers` (lista med objekt | null), `predefined_type` (text | null), `material` (text | null), `material_category` (text | null), `operation` (text | null), `partitioning` (text | null), `width` (tal | null), `height` (tal | null), `transom_offset` (tal | null), `transom_thickness` (tal | null), `threshold_depth` (tal | null), `threshold_thickness` (tal | null), `casing_depth` (tal | null), `casing_thickness` (tal | null), `leaf_gap` (tal | null), `lining_depth` (tal | null), `panel_material` (text | null), `member_width` (tal | null), `member_depth` (tal | null), `transom_width` (tal | null), `transom_depth` (tal | null), `panel_thickness` (tal | null), `profile` (objekt | null).

Gränser: `text_length` 200 tecken, `max_layers` 20, `max_layers_thickness` 5 m, `fill_min_size` 0,3 m, `fill_max_size` 20 m, `lining_min_depth` 0,05 m, `lining_max_depth` 2 m, `member_min_width` 0,02 m, `member_max_width` 0,5 m, `member_min_depth` 0,02 m, `member_max_depth` 1 m, `panel_min_thickness` 0,004 m.

## create_wall

Lägger till en rak vägg längs en axel på en våning.

Argument: `storey` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (tal | null), `height` (tal | null), `name` (text | null), `type` (heltal | text | null), `base` (tal | null), `partition` (sant eller falskt | null), `load_bearing` (sant eller falskt | null), `status` (text | null), `slant` (tal | null), `through` ([x, y] | null), `like` (heltal | text | null).

Gränser: `text_length` 200 tecken, `min_wall_length` 0,01 m, `type_tolerance` 0,0005 m, `wall_max_slant` 45°, `wall_max_arc_radius` 1000 m.

## create_slab

Lägger till ett bjälklag med en kontur på en våning, plant eller med lutning.

Argument: `storey` (text | null), `outline` (lista med [x, y] | null), `thickness` (tal | null), `name` (text | null), `type` (heltal | text | null), `load_bearing` (sant eller falskt | null), `status` (text | null), `part_of` (heltal | text | null), `slope` (objekt | null), `falls` (objekt | null), `top` (tal | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `type_tolerance` 0,0005 m, `slab_max_slope` 60°, `slab_max_drains` 50.

## create_roof

Lägger till ett sadeltak, valmat tak, pulpettak eller platt tak av takplattor över en rektangel eller en kontur.

Argument: `storey` (text | null), `shape` (text), `outline` (lista med [x, y] | null), `pitch` (tal | null), `overhang` (tal | null), `thickness` (tal | null), `ridge` (text | null), `base` (tal | null), `name` (text | null), `type` (heltal | text | null), `status` (text | null), `lower_pitch` (tal | null), `break` (tal | null), `direction` (tal | null), `pitches` (lista med tal | null | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `roof_max_pitch` 75°, `roof_min_span` 0,1 m, `type_tolerance` 0,0005 m, `roof_max_sides` 100.

## create_opening

Tar upp en öppning i en vägg, med en dörr, ett fönster eller tom.

Argument: `wall_id` (heltal | text), `offset` (tal | null), `width` (tal | null), `height` (tal | null), `sill` (tal | null), `fill` (text | null), `name` (text | null), `type` (heltal | text | null), `side` (text | null), `depth` (tal | null), `diameter` (tal | null), `operation` (text | null).

Gränser: `text_length` 200 tecken, `type_tolerance` 0,0005 m.

## create_element

Lägger till en byggdel utan eget verktyg, en trappa, en rak ramp, ett räcke eller en glasfasad.

Argument: `storey` (text | null), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `type` (heltal | text | null), `name` (text | null), `at` ([x, y] | null), `z` (tal | null), `rotation` (tal | null), `shape` (objekt | null), `stair` (objekt | null), `curtain` (objekt | null), `ramp` (objekt | null), `railing` (objekt | null), `part_of` (heltal | text | null), `host` (heltal | text | null), `nested_in` (heltal | text | null), `ports` (objekt | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `max_outline` 500, `max_depth` 200 m, `type_tolerance` 0,0005 m, `min_risers` 2, `max_risers` 60, `max_ramp_length` 100 m, `max_railing_height` 3 m, `curtain_min_length` 0,3 m, `curtain_max_height` 200 m, `curtain_max_bays` 100, `curtain_max_rows` 40, `curtain_max_panels` 200, `curtain_min_panel` 0,05 m, `part_name_length` 60 tecken, `path_max_points` 100, `max_cross_sections` 500, `max_section_holes` 20.

## create_spaces

Gör rummen som väggarna omsluter till utrymmen (IfcSpace).

Argument: `storey` (text | null), `rooms` (lista med objekt | null), `height` (tal | null).

Gränser: `text_length` 200 tecken, `max_rooms` 200, `room_number_length` 60 tecken, `max_outline` 500.

## split_space

Ger varje rum sitt eget utrymme när väggar delar ett; den största delen behåller GlobalId, nummer, namn och uppgifter.

Argument: `id` (heltal | text), `rooms` (lista med objekt | null).

Gränser: `text_length` 200 tecken, `max_rooms` 200, `room_number_length` 60 tecken.

## join_spaces

Slår ihop rum när väggen mellan dem är borta; det största behåller GlobalId, nummer, namn och uppgifter.

Argument: `ids` (lista med heltal | text).

Gränser: `max_ids` 500.

## fit_spaces

Anpassar rum till väggarna runt dem som de står nu; rummet behåller GlobalId, namn, uppgifter och höjd.

Argument: `ids` (lista med heltal | text).

Gränser: `max_ids` 500.

## set_properties

Sätter egenskaper i en egenskaps- eller mängduppsättning på element eller typer.

Argument: `ids` (lista med heltal | text), `materials` (lista med text | heltal | null), `profiles` (lista med text | heltal | null), `pset` (text), `properties` (lista med objekt).

Gränser: `max_ids` 500, `text_length` 200 tecken, `property_value_length` 1000 tecken, `max_property_values` 250.

## set_classification

Klassar element med en klass ur ett namngivet klassifikationssystem.

Argument: `ids` (lista med heltal | text), `materials` (lista med text | null), `profiles` (lista med text | null), `system` (text), `name` (text), `code` (text | null), `uri` (text | null), `edition` (text | null), `source` (text | null), `dictionary_uri` (text | null), `parents` (lista med objekt | null), `system_description` (text | null), `description` (text | null).

Gränser: `max_ids` 500, `max_parents` 16, `text_length` 200 tecken.

## remove_classification

Tar bort en klass i ett namngivet klassifikationssystem från element eller typer.

Argument: `ids` (lista med heltal | text), `materials` (lista med text | null), `profiles` (lista med text | null), `system` (text), `code` (text | null), `name` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## assign

Flyttar element till en våning, ger dem ett material eller båda.

Argument: `ids` (lista med heltal | text), `storey` (text | null), `material` (text | null), `category` (text | null), `container` (text | heltal | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## set_material

Ger ett material i modellen dess kategori, dess densitet, den resurs i ett bibliotek som det står för, ett nytt namn eller en beskrivning.

Argument: `material` (text), `category` (text | null), `density` (tal | null), `resource` (objekt | null), `rename` (text | null), `description` (text | null).

Gränser: `text_length` 200 tecken.

## edit_element

Ändrar en vägg, ett bjälklag, en öppning, en dörr, ett fönster, ett tak, en trappa eller terrängen på plats och behåller dess GlobalId.

Argument: `id` (heltal | text), `name` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (tal | null), `height` (tal | null), `type` (heltal | text | null), `outline` (lista med [x, y] | null), `offset` (tal | null), `width` (tal | null), `sill` (tal | null), `pitch` (tal | null), `overhang` (tal | null), `lower_pitch` (tal | null), `break` (tal | null), `base` (tal | null), `slant` (tal | null), `through` ([x, y] | null), `pitches` (lista med tal | null | null), `slope` (objekt | null), `depth` (tal | null), `diameter` (tal | null), `stair` (objekt | null), `heights` (lista med [x, y] | null), `top` (tal | null), `shape` (objekt | null), `falls` (objekt | null), `level` (sant eller falskt | null), `follow` (sant eller falskt | null), `straight` (sant eller falskt | null), `uncut` (sant eller falskt | null), `railing` (objekt | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `min_wall_length` 0,01 m, `roof_max_pitch` 75°, `type_tolerance` 0,0005 m, `wall_max_slant` 45°, `wall_max_arc_radius` 1000 m, `roof_max_sides` 100, `slab_max_slope` 60°, `max_outline` 500, `terrain_max_heights` 100, `max_depth` 200 m, `slab_max_drains` 50.

## transform_elements

Flyttar element en sträcka i våningens plan.

Argument: `ids` (lista med heltal | text), `dx` (tal | null), `dy` (tal | null), `dz` (tal | null), `follow` (sant eller falskt | null).

Gränser: `max_ids` 500.

## delete_elements

Tar bort element med det som hänger på dem.

Argument: `ids` (lista med heltal | text), `confirm` (sant eller falskt | null), `contents` (text | null), `container` (text | heltal | null).

Appens eget argument: `opening` (text | null). Hålet i väggen tas bort med dörren eller fönstret som ensamt fyllde det, på alla vägar in i appen, och svaret säger det. `keep` låter hålet vara kvar, `delete` eller null tar bort det. Andra hål rörs aldrig. Kärnan har inte argumentet: där blir hålet kvar om öppningen inte står bland `ids`.

Gränser: `max_ids` 500, `text_length` 200 tecken.

## set_site

Placerar modellen på jorden: platsens läge och kartkonverteringen.

Argument: `latitude` (tal), `longitude` (tal), `elevation` (tal | null), `crs` (text | null), `eastings` (tal | null), `northings` (tal | null), `rotation` (tal | null), `site_name` (text | null), `vertical_datum` (text | null).

Gränser: `text_length` 200 tecken, `max_latitude` 90°, `max_longitude` 180°, `vertical_datum_length` 60 tecken.

## set_responsible_party

Anger organisationen som svarar för modellen, med dess roll.

Argument: `organization` (text), `role` (text | null), `user_role` (text | null), `designation` (text | null), `contact_role` (text | null).

Gränser: `party_text_length` 255 tecken.

## set_document

Hänvisar element till ett dokument utanför modellen, som detaljplanen platsen ligger i.

Argument: `ids` (lista med heltal | text), `name` (text | null), `identification` (text | null), `location` (text | null), `description` (text | null), `revision` (text | null), `created` (text | null), `revised` (text | null), `valid_from` (text | null), `valid_until` (text | null), `purpose` (text | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500, `document_text_length` 255 tecken, `location_length` 2000 tecken.

## set_group

Samlar rum i en zon, som en lägenhet eller en brandcell, eller element i ett system, som ett värmesystem.

Argument: `kind` (text | null), `name` (text | null), `ids` (lista med heltal | text), `predefined_type` (text | null), `long_name` (text | null), `remove` (sant eller falskt | null), `id` (heltal | text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## set_approval

Godkänner eller släpper objekt under ett namn, som ett kontrollområde frisläppt för produktion, med status, nivå och dag.

Argument: `name` (text), `identifier` (text | null), `status` (text | null), `level` (text | null), `description` (text | null), `date` (text | null), `requested_by` (text | null), `given_by` (text | null), `objective` (heltal | text | null), `metric` (heltal | text | null), `ids` (lista med heltal | text), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## append_type

Hämtar en typ ur ett bibliotek till modellen, med dess ursprung.

Argument: `library` (text), `type` (text).

Gränser: `library_length` 2000 tecken, `text_length` 200 tecken.

## update_type

Uppdaterar en typ i modellen från biblioteket den kom ifrån.

Argument: `id` (heltal | text), `library` (text).

Gränser: `library_length` 2000 tecken.

## change_type

Ger element en annan typ av deras klass.

Argument: `ids` (lista med heltal | text), `type` (heltal | text).

Gränser: `max_ids` 500.

## purge_unused

Tar bort typer, materialuppsättningar, material, profiler, portar och relationer som inget använder.

Argument: `confirm` (sant eller falskt | null).

## rotate_elements

Vrider element kring en lodrät linje i våningens plan.

Argument: `ids` (lista med heltal | text), `angle` (tal), `about` ([x, y]), `follow` (sant eller falskt | null).

Gränser: `max_ids` 500.

## mirror_elements

Speglar element på plats i en linje i våningens plan.

Argument: `ids` (lista med heltal | text), `start` ([x, y]), `end` ([x, y]).

Gränser: `max_ids` 500.

## copy_elements

Kopierar element med en förskjutning i våningens plan, eller till flera våningar.

Argument: `ids` (lista med heltal | text), `dx` (tal | null), `dy` (tal | null), `dz` (tal | null), `angle` (tal | null), `about` ([x, y] | null), `storeys` (lista med text | heltal | null).

Gränser: `max_ids` 500.

## lift_type

Lyfter en typ ur en annan modell till den här modellen, ett typbibliotek.

Argument: `library` (text), `type` (text).

Gränser: `library_length` 2000 tecken, `text_length` 200 tecken.

## edit_fill_type

Ändrar en dörr- eller fönstertyps karm och bågar: öppningssätt eller indelning, karmens djup och tjocklek, bågarnas djup och en dörrs överljus, tröskel och foder.

Argument: `type` (heltal | text), `operation` (text | null), `partitioning` (text | null), `lining_depth` (tal | null), `lining_thickness` (tal | null), `frame_depth` (tal | null), `transom_offset` (tal | null), `transom_thickness` (tal | null), `threshold_depth` (tal | null), `threshold_thickness` (tal | null), `casing_depth` (tal | null), `casing_thickness` (tal | null), `leaf_gap` (tal | null), `width` (tal | null), `height` (tal | null).

## create_dormer

Lägger till en takkupa med sadeltak eller pulpettak på ett takfall, med väggar, hål i taket och fönster.

Argument: `roof_id` (heltal | text), `side` (text), `center` (tal | null), `shape` (text | null), `width` (tal | null), `height` (tal | null), `setback` (tal | null), `pitch` (tal | null), `overhang` (tal | null), `thickness` (tal | null), `wall_thickness` (tal | null), `window_width` (tal | null), `window_height` (tal | null), `sill` (tal | null), `name` (text | null), `part_names` (objekt | null), `status` (text | null).

Gränser: `text_length` 200 tecken, `roof_max_pitch` 75°, `part_name_length` 60 tecken.

## set_reference_designation

Ger element och typer en referensbeteckning enligt IEC 81346 (till exempel =A1-UAA001) i Tag, där Praxi lägger den, eller tar bort den.

Argument: `designations` (lista med objekt).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## split_wall

Delar en vägg i två vid ett avstånd från dess början; öppningarna följer den del de ligger i.

Argument: `id` (heltal | text), `at` (tal).

Gränser: `min_wall_length` 0,01 m.

## merge_walls

Slår ihop två väggar som möts ände mot ände på en linje till den första.

Argument: `ids` (lista med heltal | text).

## align_walls

Flyttar väggar i sidled så att deras yta till vänster eller höger om en parallell vägg, eller deras mitt, ligger i linje med den väggens.

Argument: `ids` (lista med heltal | text), `to` (heltal | text), `side` (text).

Gränser: `max_ids` 500.

## extend_walls

Förlänger väggar upp till undersidan av ett bjälklag ovanför och kopplar dem till det.

Argument: `ids` (lista med heltal | text), `to` (heltal | text).

Gränser: `max_ids` 500, `min_wall_length` 0,01 m.

## create_footings

Lägger en grundsula under var och en av väggarna, centrerad under väggen med överkanten vid väggens underkant, eller under plattan på mark som väggen står på.

Argument: `ids` (lista med heltal | text), `width` (tal | null), `depth` (tal | null), `below` (tal | null), `name` (text | null), `type` (heltal | text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## change_class

Ger byggdelar en annan IFC-klass på plats, som en proxy som blir en dörr, och behåller deras GlobalId och STEP-id.

Argument: `ids` (lista med heltal | text), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `detach` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## define_pset_template

Definierar en egen egenskapsuppsättning för projektet som en mall i projektbiblioteket.

Argument: `name` (text), `description` (text | null), `applicable_entity` (lista med text | null), `template_type` (text | null), `library` (text | null), `properties` (lista med objekt).

Gränser: `text_length` 200 tecken, `template_properties` 100.

## set_attributes

Sätter namn, beskrivning, långt namn, objekttyp eller tagg på objekt, vart och ett sitt eget, som en tabell hämtad med GlobalId anger dem.

Argument: `items` (lista med objekt).

Gränser: `max_ids` 500, `attribute_length` 255 tecken.

## create_assembly

Samlar element, eller delar av en helhet, till en sammansättning (IfcElementAssembly), som ett bjälklags reglar och skivor.

Argument: `ids` (lista med heltal | text), `name` (text | null), `predefined_type` (text | null), `object_type` (text | null), `type_name` (text | null), `storey` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## array_elements

Upprepar element längs en linje som vanliga kopior, som reglar med ett visst avstånd.

Argument: `ids` (lista med heltal | text), `count` (heltal), `dx` (tal | null), `dy` (tal | null), `dz` (tal | null), `assembly` (heltal | text | null).

Gränser: `max_ids` 500, `max_array` 200.

## remove_assembly

Löser upp sammansättningar och lägger tillbaka deras delar i våningen, eller i helheten ovanför.

Argument: `ids` (lista med heltal | text).

Gränser: `max_ids` 500.

## create_coverings

Ger rum golvbeläggning eller innertak, väggars utsida fasadbeklädnad eller bjälklag isolering eller tätskikt (IfcCovering).

Argument: `ids` (lista med heltal | text), `predefined_type` (text | null), `type` (heltal | text | null), `thickness` (tal | null), `height` (tal | null), `side` (text | null), `name` (text | null), `base` (tal | null), `top` (tal | null).

Gränser: `max_ids` 500, `max_layers_thickness` 5 m, `max_depth` 200 m, `text_length` 200 tecken.

## create_slab_opening

Tar upp en bjälklagsöppning eller ett urtag i ett bjälklag eller en takplatta, som ett trapphål (IfcOpeningElement).

Argument: `slab_id` (heltal | text), `outline` (lista med [x, y] | null), `at` ([x, y] | null), `width` (tal | null), `length` (tal | null), `depth` (tal | null), `side` (text | null), `name` (text | null), `stair` (heltal | text | null), `clear_height` (tal | null), `margin` (tal | null), `diameter` (tal | null).

Gränser: `max_outline` 500, `text_length` 200 tecken.

## define_type_from_element

Gör en typ ur ett element, med dess form och material, som elementet sedan får (Bonsais omvandling till typ).

Argument: `id` (heltal | text), `name` (text | null).

Gränser: `text_length` 200 tecken.

## update_type_from_element

Gör en typ av delar som en av sina förekomster är nu, och låter de andra förekomsterna följa, eller ger en typ utan form ett objekts form.

Argument: `id` (heltal | text), `type` (heltal | text | null).

## create_separation_line

Ritar en rumsgränslinje där ingen vägg skiljer två rum åt (IfcVirtualElement).

Argument: `storey` (text | null), `start` ([x, y]), `end` ([x, y]), `name` (text | null).

Gränser: `text_length` 200 tecken, `min_wall_length` 0,01 m.

## create_terrain

Gör tomtens terräng ur ett rutnät av höjder eller ur trianglar (IfcGeographicElement TERRAIN).

Argument: `grid` (objekt | null), `points` (lista med [x, y] | null), `triangles` (lista med lista med heltal | null), `name` (text | null).

Gränser: `max_terrain_points` 100000, `max_terrain_triangles` 200000, `text_length` 200 tecken.

## cut_terrain

Skär bort marken under en byggnads fotavtryck i en terräng, eller lägger den plan där med en slänt eller ett band runt om.

Argument: `id` (heltal | text), `outline` (lista med [x, y]), `level` (tal | null), `slope` (tal | null), `margin` (tal | null), `within` (lista med [x, y] | null), `keep` (lista med lista med [x, y] | null), `earthworks` (sant eller falskt | null).

Gränser: `max_outline` 500, `max_terrain_slope` 10 ratio, `max_depth` 200 m, `max_keep` 100.

## grade_terrain

Formar en terräng under och bredvid en väg längs en linje, med slänter till marken runt om.

Argument: `id` (heltal | text), `alignment` (heltal | text | null), `path` (lista med [x, y] | null), `from` (tal | null), `to` (tal | null), `section` (lista med [x, y] | null), `sections` (lista med objekt | null), `slope` (tal), `earthworks` (sant eller falskt | null).

Gränser: `max_outline` 500, `max_terrain_section` 50, `max_cross_sections` 500, `max_terrain_slope` 10 ratio, `max_terrain_points` 100000, `max_terrain_triangles` 200000.

## create_building

Lägger till ytterligare en byggnad på tomten, med eget läge och egna våningar (IfcBuilding).

Argument: `name` (text), `long_name` (text | null), `description` (text | null), `at` ([x, y] | null), `elevation` (tal | null), `rotation` (tal | null), `site` (text | heltal | null).

Gränser: `text_length` 200 tecken.

## create_existing_building

Lägger till en befintlig byggnad, som grannens hus, som en enkel volym med sin status (IfcBuildingElementProxy).

Argument: `name` (text), `outline` (lista med [x, y] | null), `base` (tal | null), `height` (tal | null), `top` (tal | null), `status` (text | null), `building` (sant eller falskt | text | heltal | null), `roof` (objekt | null), `mesh` (objekt | null).

Gränser: `text_length` 200 tecken, `max_outline` 500, `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## create_property_line

Ritar fastighetsgränsen, en byggnadslinje, som byggnader ska hålla sig bakom, eller ett servitutsområde på tomten (IfcAnnotation).

Argument: `outline` (lista med [x, y] | null), `points` (lista med [x, y] | null), `further_outlines` (lista med lista med [x, y] | null), `boundary` (heltal | text | null), `distances` ([x, y] | null), `kind` (text | null), `name` (text | null), `land_id` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500.

## copy_building

Kopierar en byggnad med allt i den till ett nytt läge på tomten, vriden eller speglad (IfcBuilding).

Argument: `id` (heltal | text), `name` (text), `at` ([x, y] | null), `elevation` (tal | null), `rotation` (tal | null), `mirror` (sant eller falskt | null).

Gränser: `text_length` 200 tecken, `max_depth` 200 m.

## remove_properties

Tar bort egenskaper eller mängder med givna namn ur en uppsättning som objekten och typerna har som sin egen.

Argument: `ids` (lista med heltal | text), `materials` (lista med text | heltal | null), `profiles` (lista med text | heltal | null), `pset` (text), `properties` (lista med text), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500, `max_properties` 50, `text_length` 200 tecken.

## set_quantities

Skriver mängder efter en egen mätmetod i en egen mängduppsättning på objekten, skilda från basmängderna.

Argument: `ids` (lista med heltal | text), `qto` (text), `method` (text), `quantities` (objekt).

Gränser: `max_ids` 500, `max_quantities` 50, `text_length` 200 tecken.

## remove_psets

Tar bort egenskapsuppsättningar med givna namn, som ett programs egna när innehållet står på IFC:s sätt.

Argument: `ids` (lista med heltal | text | null), `materials` (lista med text | heltal | null), `profiles` (lista med text | heltal | null), `psets` (lista med text), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500, `max_psets` 50, `text_length` 200 tecken.

## compute_quantities

Mäter basmängderna på elementens eller hela modellens geometri och skriver dem i deras Qto_-uppsättningar.

Argument: `ids` (lista med heltal | text | null).

Gränser: `max_ids` 500.

## tidy_owner_history

Slår ihop likadana ägarhistoriker, program, personer och organisationer, och avidentifierar personerna om så önskas.

Argument: `anonymise` (sant eller falskt | null), `confirm` (sant eller falskt | null).

## tidy_relations

Tar ut delar av ett element ur en egen rumslig behållare, eftersom IFC håller en del i sin helhet.

Argument: `confirm` (sant eller falskt | null).

## create_drawing

Lagrar en plan, sektion eller fasad i modellen på IFC:s sätt: kamera, vyvolym, skala, etiketter, rutnätets axlar och ritningsblad.

Argument: `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (tal | null), `camera` (objekt | null), `volume` (objekt | null), `storey` (text | null), `members` (lista med heltal | text | null), `labels` (lista med objekt | null), `axes` (lista med objekt | null), `annotations` (lista med objekt | null), `sheet` (objekt | null).

Gränser: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_drawing_axes` 500, `max_drawing_annotations` 500, `max_annotation_points` 500, `max_annotation_lines` 20, `max_dimension_points` 100, `max_ids` 500, `text_length` 200 tecken.

## update_drawing

Ändrar en ritning på plats med samma GlobalId: namn, vy, skala, kamera, volym, våning, element, etiketter, rutnätets axlar eller blad.

Argument: `id` (heltal | text | null), `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (tal | null), `camera` (objekt | null), `volume` (objekt | null), `storey` (text | null), `members` (lista med heltal | text | null), `labels` (lista med objekt | null), `axes` (lista med objekt | null), `annotations` (lista med objekt | null), `sheet` (objekt | null).

Gränser: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_drawing_axes` 500, `max_drawing_annotations` 500, `max_annotation_points` 500, `max_annotation_lines` 20, `max_dimension_points` 100, `max_ids` 500, `text_length` 200 tecken.

## set_revisions

Skriver ett blads eller en ritnings revideringar i modellen, också de tidigare.

Argument: `document` (text), `revisions` (lista med objekt), `adopt` (sant eller falskt | null).

Gränser: `max_revisions` 50, `text_length` 200 tecken.

## remove_drawing

Tar bort en ritning med dess etiketter, grupp, dokument och plats på ett blad; elementen den visar står kvar.

Argument: `id` (heltal | text), `confirm` (sant eller falskt | null).

## set_material_style

Ger ett material hur en ritning ritar det där det skärs: konturlinje, skraffering och fyllnad.

Argument: `material` (text | null), `target_view` (text | null), `target_scale` (tal | null), `curve` (objekt | null), `hatching` (lista med objekt | null), `fill` (text | null), `remove` (sant eller falskt | null), `surface` (objekt | null), `remove_surface` (sant eller falskt | null).

Gränser: `max_drawing_scale` 100000 ratio, `text_length` 200 tecken.

## set_status

Markerar element som nya, befintliga, rivs eller tillfälliga, i varje elements egen gemensamma egenskapsuppsättning.

Argument: `ids` (lista med heltal | text), `status` (text).

Gränser: `max_ids` 500.

## create_phase

Skapar en fas i arbetet, som rivningen före en ombyggnad, som en aktivitet i projektets tidplan.

Argument: `name` (text), `identification` (text | null), `description` (text | null), `schedule` (text | null), `predefined_type` (text), `start` (text | null), `finish` (text | null), `sequence_after` (heltal | text | null).

Gränser: `text_length` 200 tecken.

## assign_phase

Ger element till en fas, den som bygger eller river dem, eller tar ut dem ur den.

Argument: `ids` (lista med heltal | text), `phase` (heltal | text), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## remove_phase

Tar bort en fas med dess datum, ordningsföljd och tilldelningar; elementen står kvar.

Argument: `id` (heltal | text), `confirm` (sant eller falskt | null).

Gränser: `text_length` 200 tecken.

## edit_type

Ändrar en vägg-, bjälklags-, tak- eller beklädnadstyps skikt, eller en pelar-, balk- eller grundtyps profil och material, dess namn eller fördefinierade typ på plats, och dess element med den.

Argument: `id` (heltal | text), `name` (text | null), `predefined_type` (text | null), `layers` (lista med objekt | null), `profile` (objekt | null), `material` (text | null), `material_category` (text | null).

Gränser: `text_length` 200 tecken, `max_layers` 20, `max_layers_thickness` 5 m.

## create_site

Lägger till ytterligare en tomt i projektet, med eget läge (IfcSite).

Argument: `name` (text), `long_name` (text | null), `description` (text | null), `at` ([x, y] | null), `elevation` (tal | null), `rotation` (tal | null).

Gränser: `text_length` 200 tecken.

## create_grid

Lägger till ett rutnät i en tomt, en byggnad eller en våning, rektangulärt eller axel för axel (IfcGrid).

Argument: `name` (text), `container` (text | heltal), `storeys` (lista med text | heltal | null), `rectangular` (objekt | null), `radial` (objekt | null), `u_axes` (lista med objekt | null), `v_axes` (lista med objekt | null), `origin` ([x, y] | null), `rotation` (tal | null).

Gränser: `text_length` 200 tecken, `grid_max_bays` 100, `max_grid_axes` 101, `max_ids` 500.

## edit_grid

Flyttar, döper om, lägger till eller tar bort ett rutnäts axlar.

Argument: `grid` (text | heltal), `changes` (lista med objekt), `extend` (sant eller falskt | null).

Gränser: `text_length` 200 tecken, `max_grid_axes` 101.

## create_dimension

Skriver en mätning in i modellen som ett mått som andra program ritar (IfcAnnotation DIMENSION).

Argument: `container` (text | heltal), `points` (lista med [x, y]), `name` (text | null), `description` (text | null), `drawing` (text | heltal | null).

Gränser: `text_length` 200 tecken, `max_dimension_points` 100.

## create_spatial

Lägger till en tomt, byggnad, våning, ett rum, en zon eller en anläggning under projektet eller en rumslig del, där IFC tillåter det.

Argument: `ifc_class` (text), `parent` (text | heltal | null), `name` (text), `long_name` (text | null), `description` (text | null), `predefined_type` (text | null), `object_type` (text | null), `usage_type` (text | null), `at` ([x, y] | null), `elevation` (tal | null), `rotation` (tal | null), `outline` (lista med [x, y] | null), `height` (tal | null).

Gränser: `text_length` 200 tecken.

## set_entity_attributes

Ändrar attribut på vilken post som helst i filen, med eller utan GlobalId, till värden som schemat tillåter, som STEP-kod gör.

Argument: `id` (heltal | text), `attributes` (objekt).

Gränser: `attribute_length` 255 tecken, `entity_text_length` 10000 tecken, `max_entity_values` 10000, `rule_instances` 20000.

## add_to_assembly

Gör befintliga element till delar av en befintlig sammansättning, ett tak, en trappa eller en annan helhet i dess våning.

Argument: `whole` (heltal | text), `ids` (lista med heltal | text), `move` (sant eller falskt | null).

Gränser: `max_ids` 500.

## create_group

Skapar en grupp, ett system, en zon, ett distributionssystem eller en krets eller ett byggsystem, med eller utan medlemmar, där IFC tillåter det.

Argument: `ifc_class` (text | null), `name` (text), `description` (text | null), `object_type` (text | null), `long_name` (text | null), `predefined_type` (text | null), `ids` (lista med heltal | text | null), `parent` (heltal | text | null), `spatial` (text | heltal | null), `origin_port` (heltal | text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## create_port

Lägger till en port (ett in- eller utlopp) på ett rör, en kanal, en kabel, ett don eller en annan distributionsdel.

Argument: `element` (heltal | text), `name` (text), `flow_direction` (text | null), `predefined_type` (text | null), `system_type` (text | null), `object_type` (text | null), `at` ([x, y] | null).

Gränser: `text_length` 200 tecken, `max_depth` 200 m.

## connect_ports

Kopplar ihop två portar på två element, från källan till mottagaren, eller tar bort kopplingen.

Argument: `port` (heltal | text), `other` (heltal | text), `realizing_element` (heltal | text | null), `remove` (sant eller falskt | null).

## normalize_georeference

Flyttar platsens vridning och förskjutning till kartomvandlingen, så att byggnaden står rakt i projektet och ligger kvar på kartan.

Argument: `crs` (text | null), `eastings` (tal | null), `northings` (tal | null), `height` (tal | null), `rotation` (tal | null).

Gränser: `text_length` 200 tecken.

## attach_fill

Sätter dörrar, fönster och öppningar som ligger lösa i den vägg, det bjälklag eller det tak de står i.

Argument: `ids` (lista med heltal | text), `host` (heltal | text | null).

Gränser: `max_ids` 500.

## rebase_coordinates

Flyttar modellens koordinater nära projektets origo och håller förskjutningen i kartomvandlingen.

Argument: `point` ([x, y] | null), `conversion` (text | null), `crs` (text | null), `confirm` (sant eller falskt | null).

Gränser: `text_length` 200 tecken, `rebase_far` 1000 m.

## merge_storeys

Slår ihop våningar som egentligen är en till en av dem; allt står kvar där det står.

Argument: `ids` (lista med heltal | text), `into` (text | heltal), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## edit_storey

Ändrar en vånings namn, beskrivning, långa namn eller nivå på plats.

Argument: `storey` (text | heltal), `name` (text | null), `description` (text | null), `long_name` (text | null), `elevation` (tal | null), `contents` (text | null).

Gränser: `text_length` 200 tecken.

## adopt_guids

Ger element tillbaka de GlobalId de hade i en tidigare version av modellen.

Argument: `pairs` (lista med objekt | null), `library` (text | null), `by` (text | null), `distance` (tal | null), `ids` (lista med heltal | text | null), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## renew_guids

Ger nya GlobalId till objekt som delar ett, eller vars GlobalId inte är giltigt.

Argument: `ids` (lista med heltal | text | null), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500.

## remove_representation

Tar formen av element vars delar redan har den, så att inget ritas och räknas två gånger.

Argument: `ids` (lista med heltal | text), `identifier` (text | null), `empty` (sant eller falskt | null), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## rebuild_as_extrusion

Gör former av ytor som är prismor till extruderingar, som sedan går att ändra.

Argument: `ids` (lista med heltal | text), `tolerance` (tal | null), `openings` (sant eller falskt | null), `first_layer` (text | null).

Gränser: `max_ids` 500, `max_prism_tolerance` 0,05 m, `max_prism_triangles` 50000.

## merge_stacked

Slår ihop väggar eller pelare som ett program delat per våning till en från fot till topp.

Argument: `ids` (lista med heltal | text), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500.

## repair_geometry

Tar bort upprepade punkter, tomma ytor och tomma former som inte ändrar hur något ser ut.

Argument: `ids` (lista med heltal | text | null), `tolerance` (tal | null).

Gränser: `max_ids` 500, `max_repair_tolerance` 0,001 m.

## set_group_parent

Lägger en grupp, en zon eller ett system som finns i en annan, eller tar ut den.

Argument: `id` (heltal | text), `parent` (heltal | text | null), `keep` (sant eller falskt | null).

## set_asset

Ger en tillgång eller en inventarieförteckning dess beteckning, ägare, användare, värden och datum.

Argument: `id` (heltal | text), `identification` (text | null), `owner` (text | null), `user` (text | null), `date` (text | null), `original_value` (tal | null), `current_value` (tal | null), `replacement_value` (tal | null), `depreciated_value` (tal | null), `currency` (text | null).

Gränser: `text_length` 200 tecken.

## nest_elements

Fäster komponenter vid ett element (IfcRelNests), som en blandare vid ett tvättställ, eller tar loss dem.

Argument: `ids` (lista med heltal | text), `host` (heltal | text | null).

Gränser: `max_ids` 500.

## move_spatial

Flyttar en tomt, en byggnad, en våning, ett rum eller en annan rumslig del till en annan överordnad.

Argument: `id` (text | heltal), `parent` (text | heltal | null), `keep_place` (sant eller falskt | null).

## join_walls

Fogar väggar med gering, rakt eller som ett T och förlänger eller kortar dem till där de möts.

Argument: `ids` (lista med heltal | text), `join` (text), `ends` (lista med text | null | null), `corners` (lista med objekt | null).

Gränser: `max_ids` 500, `min_wall_length` 0,01 m.

## clip_elements

Klipper element mot ett annat: tar bort det som ligger inuti det, eller behåller det under eller över ett bjälklag eller tak.

Argument: `ids` (lista med heltal | text), `by` (heltal | text | null), `keep` (text | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500.

## create_work_schedule

Skapar en tidplan för arbetet (IfcWorkSchedule), som en planerad, en referensplan eller den verkliga.

Argument: `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `start` (text | null), `finish` (text | null), `plan` (text | null).

Gränser: `text_length` 200 tecken.

## create_task

Lägger till en uppgift eller en milstolpe i en tidplan, med dagar och de uppgifter den följer (IfcTask).

Argument: `schedule` (heltal | text | null), `parent` (heltal | text | null), `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `milestone` (sant eller falskt | null), `start` (text | null), `finish` (text | null), `duration` (heltal | null), `worktime` (sant eller falskt | null), `after` (lista med heltal | text | null), `procedures` (lista med text | null).

Gränser: `text_length` 200 tecken, `max_ids` 500, `max_days` 36500.

## set_task_time

Ger en uppgift dess planerade och verkliga dagar, dess varaktighet och hur mycket som är färdigt.

Argument: `task` (heltal | text), `start` (text | null), `finish` (text | null), `duration` (heltal | null), `worktime` (sant eller falskt | null), `completion` (tal | null), `actual_start` (text | null), `actual_finish` (text | null), `recurrence` (objekt | null).

Gränser: `text_length` 200 tecken, `max_days` 36500.

## link_tasks

Anger ordningen mellan två uppgifter, med fördröjning, eller tar bort den (IfcRelSequence).

Argument: `from` (heltal | text), `to` (heltal | text), `type` (text | null), `lag` (heltal | null), `worktime` (sant eller falskt | null), `remove` (sant eller falskt | null).

Gränser: `text_length` 200 tecken, `max_days` 36500.

## move_task

Flyttar en uppgift med dess deluppgifter till en annan uppgift, till tidplanens rot eller före en uppgift.

Argument: `task` (heltal | text), `parent` (heltal | text | null), `schedule` (heltal | text | null), `before` (heltal | text | null).

Gränser: `text_length` 200 tecken.

## create_cost_schedule

Skapar en kostnadskalkyl, som en budget eller ett anbud (IfcCostSchedule).

Argument: `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `status` (text | null), `currency` (text | null).

Gränser: `text_length` 200 tecken.

## create_cost_item

Lägger till en post i en kostnadskalkyl, med à-priser och mängder (IfcCostItem).

Argument: `schedule` (heltal | text | null), `parent` (heltal | text | null), `name` (text), `identification` (text | null), `description` (text | null), `values` (lista med objekt | null), `quantities` (lista med objekt | null).

Gränser: `text_length` 200 tecken, `max_cost_values` 50, `max_quantities` 50.

## assign_cost

Ger en kostnadspost elementen den omfattar, och deras mängder, eller tar ut dem.

Argument: `item` (heltal | text), `ids` (lista med heltal | text), `quantity_name` (text | null), `remove` (sant eller falskt | null).

Gränser: `text_length` 200 tecken, `max_ids` 500.

## set_units

Sätter projektets enheter för längd, area, volym, vinkel och pengar, och räknar om filens tal till dem.

Argument: `length` (text | null), `area` (text | null), `volume` (text | null), `angle` (text | null), `pressure` (text | null), `currency` (text | null), `convert` (sant eller falskt | null).

## create_context

Lägger till en representationskontext eller en underkontext i projektet, som en för planer.

Argument: `type` (text), `identifier` (text | null), `target_view` (text | null), `parent` (heltal | text | null), `precision` (tal | null).

Gränser: `text_length` 200 tecken.

## set_true_north

Anger åt vilket håll norr ligger från modellens y-axel (TrueNorth).

Argument: `angle` (tal | null).

## assign_actor

Anger organisationen som svarar för element, som en entreprenör, eller tar ut dem.

Argument: `ids` (lista med heltal | text), `organization` (text), `role` (text | null), `user_role` (text | null), `remove` (sant eller falskt | null).

Gränser: `party_text_length` 255 tecken, `max_ids` 500.

## create_elements

Lägger till många byggdelar av samma slag i ett steg, som väggarna ur en ritning, med gemensamma fält och en referens var.

Argument: `operation` (text), `common` (objekt | null), `items` (lista med objekt).

Gränser: `max_ids` 500.

## create_geographic_element

Lägger till en väg, vattenyta, ett träd eller annat i landskapet på tomten (IfcGeographicElement).

Argument: `name` (text | null), `description` (text | null), `object_type` (text | null), `predefined_type` (text | null), `points` (lista med [x, y] | null), `triangles` (lista med lista med heltal | null), `outline` (lista med [x, y] | null), `path` (lista med [x, y] | null), `width` (tal | null), `tree` (objekt | null).

Gränser: `text_length` 200 tecken, `max_terrain_points` 100000, `max_terrain_triangles` 200000, `max_outline` 500.

## edit_curtain_wall

Ändrar en glasfasads rutnät på plats: flyttar, lägger till eller tar bort linjer och byter paneler.

Argument: `id` (heltal | text), `lines` (lista med objekt | null), `panels` (lista med objekt | null).

Gränser: `curtain_max_bays` 100, `curtain_max_rows` 40, `curtain_max_panels` 200, `curtain_min_panel` 0,05 m.

## edit_cost_item

Ändrar en kostnadsposts namn, beteckning, beskrivning, à-priser, mängder eller plats.

Argument: `item` (heltal | text), `parent` (heltal | text | null), `schedule` (heltal | text | null), `before` (heltal | text | null), `name` (text | null), `identification` (text | null), `description` (text | null), `values` (lista med objekt | null), `quantities` (lista med objekt | null).

Gränser: `text_length` 200 tecken, `max_cost_values` 50, `max_quantities` 50.

## remove_cost_item

Tar bort en kostnadspost, med eller utan posterna under den; elementen står kvar.

Argument: `item` (heltal | text), `nested` (text | null), `confirm` (sant eller falskt).

## create_work_calendar

Skapar en arbetskalender med arbetstider och lediga dagar (IfcWorkCalendar).

Argument: `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `work_times` (lista med objekt), `days_off` (lista med objekt | null).

Gränser: `text_length` 200 tecken, `max_work_times` 200, `max_day_periods` 24.

## edit_work_calendar

Ändrar en arbetskalenders namn, arbetstider eller lediga dagar på plats.

Argument: `calendar` (heltal | text), `name` (text | null), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `work_times` (lista med objekt | null), `days_off` (lista med objekt | null).

Gränser: `text_length` 200 tecken, `max_work_times` 200, `max_day_periods` 24.

## assign_work_calendar

Ger tidplaner och uppgifter en arbetskalender, eller tar bort den från dem.

Argument: `calendar` (heltal | text), `ids` (lista med heltal | text), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500.

## move_opening

Flyttar en öppning med sin dörr eller sitt fönster till en annan vägg.

Argument: `id` (heltal | text), `wall_id` (heltal | text), `offset` (tal | null), `sill` (tal | null).

## flip_fill

Vänder dörrar och fönster: åt vilket håll de öppnas eller på vilken sida gångjärnen sitter.

Argument: `ids` (lista med heltal | text), `flip` (text).

Gränser: `max_ids` 500.

## swap_fill

Gör om en dörr till fönster eller tvärtom i samma öppning, eller ger den en annan typ.

Argument: `id` (heltal | text), `fill` (text | null), `type` (heltal | text | null), `width` (tal | null), `height` (tal | null), `sill` (tal | null), `side` (text | null), `name` (text | null), `operation` (text | null).

Gränser: `text_length` 200 tecken, `type_tolerance` 0,0005 m.

## update_coverings

Passar in golv, innertak och väggytor efter rummen som de är nu, och en väggs beklädnad efter väggen, och ger isolering runt rör och kanaler en annan tjocklek.

Argument: `ids` (lista med heltal | text), `height` (tal | null), `under_slab` (sant eller falskt | null), `from_foot` (sant eller falskt | null), `thickness` (tal | null).

Gränser: `max_ids` 500, `max_depth` 200 m.

## set_constituents

Anger vad ett elements delar är gjorda av, med andelar (IfcMaterialConstituentSet).

Argument: `set` (heltal | text | null), `name` (text | null), `description` (text | null), `constituents` (lista med objekt | null), `ids` (lista med heltal | text | null).

Gränser: `max_constituents` 50, `max_ids` 500, `text_length` 200 tecken.

## set_clearance

Anger det fria utrymme som ett element behöver för användning och skötsel, som framför en panna.

Argument: `id` (heltal | text), `box` (objekt | null), `name` (text | null).

Gränser: `max_depth` 200 m, `text_length` 200 tecken.

## set_shape_aspect

Namnger delar av ett elements form, som karm och glas (IfcShapeAspect).

Argument: `id` (heltal | text), `name` (text), `description` (text | null), `items` (lista med heltal | null), `remove` (sant eller falskt | null).

Gränser: `text_length` 200 tecken.

## set_surface_texture

Lägger en bild, till exempel ett ortofoto, på en terräng eller en annan triangulerad yta.

Argument: `id` (heltal | text), `image` (text | null), `extent` (objekt | null), `coordinates` (lista med [x, y] | null), `repeat` (sant eller falskt | null), `remove` (sant eller falskt | null).

Gränser: `max_terrain_points` 100000.

## create_plan_symbols

Ger dörrar och fönster de symboler som andra program ritar dem med i plan.

Argument: `ids` (lista med heltal | text | null), `replace` (sant eller falskt | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500.

## edit_array

Ändrar antalet eller avstånden i en rad eller ett rutnät av lika element.

Argument: `id` (heltal | text), `count` (heltal | null), `step` ([x, y] | null), `rows` (objekt | null), `confirm` (sant eller falskt | null).

Gränser: `max_array` 200, `max_ids` 500.

## assign_layer

Lägger element på ett lager (IfcPresentationLayerAssignment), eller tar dem från sina lager.

Argument: `ids` (lista med heltal | text), `name` (text | null), `description` (text | null), `identifier` (text | null).

Gränser: `max_ids` 500.

## edit_layer

Byter namn, beskrivning eller identifierare på ett lager, eller slår ihop det med ett annat.

Argument: `layer` (text), `name` (text | null), `description` (text | null), `identifier` (text | null), `merge` (sant eller falskt | null).

## remove_layer

Tar bort ett lager; det som ligger på det står kvar.

Argument: `layer` (text).

## set_face_style

Ger enskilda ytor hos en triangulerad kropp eller en facetterad brep en egen färg.

Argument: `id` (heltal | text), `faces` (lista med heltal | null), `colour` (text | null), `transparency` (tal | null), `remove` (sant eller falskt | null).

Gränser: `max_faces` 100000.

## split_segment

Delar ett rör, en kanal, en kabelstege eller en kabel i två, med ett mellanrum om det ska vara något mellan dem.

Argument: `id` (heltal | text), `at` (tal), `gap` (tal | null).

Gränser: `max_depth` 200 m.

## create_fitting

Gör en böj, en övergång eller en förgrening mellan rör, kanaler eller kabelstegar och ansluter den till dem.

Argument: `kind` (text), `segments` (lista med heltal | text), `radius` (tal | null), `length` (tal | null), `end` (text | null), `name` (text | null), `type` (heltal | text | null), `predefined_type` (text | null).

Gränser: `max_depth` 200 m.

## insert_in_segment

Sätter in en ventil, ett spjäll, en pump eller något annat i ett rör, en kanal eller en kabelstege och ansluter det.

Argument: `id` (heltal | text), `at` (tal), `element` (heltal | text), `reverse` (sant eller falskt | null).

Gränser: `max_depth` 200 m.

## resize_run

Ger rör, kanaler eller kabelstegar ett annat tvärsnitt, med böjar, övergångar och avgreningar.

Argument: `ids` (lista med heltal | text), `shape` (objekt), `extent` (text | null), `radius` (tal | null), `length` (tal | null).

Gränser: `max_ids` 500, `max_depth` 200 m.

## set_run_fall

Ger rör ett fall mot det ställe dit de rinner.

Argument: `outlet` (heltal | text | null), `per_mille` (tal), `ids` (lista med heltal | text | null).

Gränser: `max_ids` 500.

## set_port_sizes

Ger portarna på rör, kanaler och rördelar de mått som de saknar, så som de är ritade.

Argument: `ids` (lista med heltal | text | null).

Gränser: `max_ids` 500.

## append_element

Kopierar ett element ur en annan öppen fil till modellen, med sin egen form.

Argument: `library` (text), `element` (text), `storey` (text | null), `at` ([x, y] | null), `z` (tal | null), `rotation` (tal | null), `name` (text | null).

Gränser: `text_length` 200 tecken, `max_ids` 500.

## append_flat

Hämtar en lägenhet med rum, väggar, dörrar, fönster och inredning ur en annan öppen fil, och behåller väggar som redan står där.

Argument: `library` (text), `rooms` (lista med text), `storey` (text | null), `at` ([x, y] | null), `anchor` ([x, y] | null), `rotation` (tal | null), `name` (text | null).

Gränser: `text_length` 200 tecken, `max_ids` 500.

## create_wall_framing

Gör en väggs reglar, syll, hammarband och avväxlingar som en sammansatt byggdel.

Argument: `id` (heltal | text), `spacing` (tal | null), `thickness` (tal | null), `layer` (heltal | null), `top_plates` (heltal | null), `header` (tal | null), `name` (text | null), `material` (text | null), `material_category` (text | null).

Gränser: `max_frame_parts` 500.

## layers_to_parts

Bygger upp väggar, bjälklag och tak med skikt i reglar eller bjälkar, isolering, skivor och de andra delar som skikten är.

Argument: `ids` (lista med heltal | text), `layers` (lista med objekt | null).

Gränser: `max_frame_parts` 500.

## parts_to_layers

Gör väggar, bjälklag och tak som är uppbyggda i delar till en kropp med sina skikt igen.

Argument: `ids` (lista med heltal | text), `lose` (sant eller falskt | null).

## fill_to_parts

Delar upp en dörrtyps eller fönstertyps form i karm, blad eller bågar, glas, handtag, tröskel och foder.

Argument: `type` (heltal | text).

## parts_to_fill

Ritar en dörrtyp eller fönstertyp av delar som en enda form igen.

Argument: `type` (heltal | text), `lose` (sant eller falskt | null).

## create_reinforcing_bar

Gör ett armeringsjärn som är bockat längs en bana, ett eller flera med ett avstånd.

Argument: `storey` (text | null), `path` (lista med [x, y]), `diameter` (tal), `mandrel` (tal | null), `mark` (text | null), `shape_code` (text | null), `parameters` ([x, y] | null), `count` (heltal | null), `spacing` (tal | null), `direction` ([x, y] | null), `surface` (text | null), `predefined_type` (text | null), `material` (text | null), `part_of` (heltal | text | null), `name` (text | null).

Gränser: `path_max_points` 100, `max_bars` 500.

## create_stirrups

Gör byglar runt en rak balk, pelare, påle eller annat element med rektangulärt tvärsnitt.

Argument: `id` (heltal | text), `spacing` (tal), `diameter` (tal), `mandrel` (tal | null), `mark` (text | null), `shape_code` (text | null), `parameters` ([x, y] | null), `cover` (tal | null), `hook` (tal | null), `start` (tal | null), `end` (tal | null), `surface` (text | null), `predefined_type` (text | null), `material` (text | null), `part_of` (heltal | text | null), `name` (text | null).

Gränser: `max_bars` 500.

## create_alignment

Gör en väg- eller spårlinje ur dess designparametrar: plan, profil och rälsförhöjning (IFC 4.3).

Argument: `name` (text), `description` (text | null), `start` ([x, y]), `direction` (tal | null), `horizontal` (lista med objekt), `start_height` (tal | null), `vertical` (lista med objekt | null), `cant` (lista med objekt | null), `rail_head_distance` (tal | null), `start_station` (tal | null).

Gränser: `max_alignment_segments` 500, `max_alignment_length` 1000000 m, `min_alignment_radius` 1 m.

## edit_alignment

Ändrar en linjes plan, profil, rälsförhöjning eller namn; det som följer linjen följer med.

Argument: `id` (heltal | text), `name` (text | null), `description` (text | null), `start` ([x, y] | null), `direction` (tal | null), `horizontal` (lista med objekt | null), `start_height` (tal | null), `vertical` (lista med objekt | null), `cant` (lista med objekt | null), `rail_head_distance` (tal | null).

Gränser: `max_alignment_segments` 500, `max_alignment_length` 1000000 m, `min_alignment_radius` 1 m.

## set_stationing

Anger linjens längdmätning: sektionerna på sina avstånd längs linjen, även där mätningen hoppar.

Argument: `id` (heltal | text), `referents` (lista med objekt).

Gränser: `max_referents` 1000.

## place_along

Placerar element längs en linje, med avstånd, sidomått och lutning.

Argument: `ids` (lista med heltal | text), `alignment` (heltal | text), `distance` (tal | null), `station` (tal | null), `spacing` (tal | null), `offset_lateral` (tal | null), `offset_vertical` (tal | null), `rotation` (tal | null), `follow` (text | null).

Gränser: `max_ids` 500.

## compute_space_boundaries

Skriver rummens avgränsningsytor, på första eller andra nivån.

Argument: `spaces` (lista med heltal | text | null), `level` (heltal | null).

Gränser: `max_ids` 500.

## create_structural_model

Gör en analysmodell av byggnadens stomme, som den bärande strukturen räknas i.

Argument: `name` (text), `description` (text | null), `predefined_type` (text | null), `building` (heltal | text | null).

## create_structural_connection

Gör en knut i analysmodellen, med de upplag som håller den.

Argument: `model` (heltal | text | null), `name` (text | null), `description` (text | null), `at` ([x, y]), `support` (objekt | null), `members` (lista med heltal | text | null).

Gränser: `max_ids` 500.

## create_structural_member

Gör en stång eller en yta i analysmodellen, efter linje, kontur eller ett element i modellen.

Argument: `model` (heltal | text | null), `name` (text | null), `description` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `axis` ([x, y] | null), `start_release` (lista med text | null), `end_release` (lista med text | null), `outline` (lista med [x, y] | null), `thickness` (tal | null), `predefined_type` (text | null), `element` (heltal | text | null), `node_names` (lista med text | null | null).

Gränser: `max_outline` 500, `max_depth` 200 m.

## create_load_group

Gör ett lastfall, en lastgrupp eller en lastkombination med sina faktorer.

Argument: `model` (heltal | text | null), `name` (text), `description` (text | null), `type` (text | null), `action_type` (text | null), `action_source` (text | null), `coefficient` (tal | null), `purpose` (text | null), `self_weight` ([x, y] | null), `groups` (lista med objekt | null).

Gränser: `max_ids` 500.

## create_structural_load

Lägger en last på en stång, en yta eller en knut, i ett lastfall.

Argument: `on` (heltal | text), `group` (heltal | text), `name` (text | null), `description` (text | null), `force` ([x, y] | null), `end_force` ([x, y] | null), `moment` ([x, y] | null), `distance` (tal | null), `coordinates` (text | null), `projected` (sant eller falskt | null).

## edit_structural_item

Ändrar en analysmodell eller en del av den: knut, stång, yta, lastgrupp eller last.

Argument: `id` (heltal | text), `name` (text | null), `description` (text | null), `at` ([x, y] | null), `support` (objekt | null), `predefined_type` (text | null), `axis` ([x, y] | null), `start_release` (lista med text | null), `end_release` (lista med text | null), `thickness` (tal | null), `element` (heltal | text | null), `force` ([x, y] | null), `end_force` ([x, y] | null), `moment` ([x, y] | null), `distance` (tal | null), `coordinates` (text | null), `projected` (sant eller falskt | null), `group` (heltal | text | null), `action_type` (text | null), `action_source` (text | null), `coefficient` (tal | null), `purpose` (text | null), `self_weight` ([x, y] | null), `groups` (lista med objekt | null).

Gränser: `max_ids` 500, `max_depth` 200 m.

## create_resource

Gör en resurs för arbetet: arbetskraft, utrustning, material, produkt, arbetslag eller underentreprenad.

Argument: `name` (text), `kind` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `parent` (heltal | text | null), `tasks` (lista med heltal | text | null), `work` (tal | null), `usage` (tal | null), `quantity` (objekt | null), `costs` (lista med objekt | null).

Gränser: `max_ids` 500, `max_cost_values` 50.

## edit_resource

Ändrar en resurs: namn, arbete, beläggning, mängd eller kostnad.

Argument: `resource` (heltal | text), `name` (text | null), `identification` (text | null), `description` (text | null), `work` (tal | null), `usage` (tal | null), `quantity` (objekt | null), `costs` (lista med objekt | null).

Gränser: `max_cost_values` 50.

## assign_resource

Ger resursen till uppgifter i tidplanen, eller tar den från dem.

Argument: `resource` (heltal | text), `tasks` (lista med heltal | text), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500.

## create_objective

Gör ett krav med mätbara gränser och ger det till objekten som ska uppfylla det.

Argument: `name` (text), `description` (text | null), `source` (text | null), `grade` (text | null), `qualifier` (text | null), `aggregator` (text | null), `intent` (text | null), `creating_actor` (text | null), `standard` (objekt | null), `metrics` (lista med objekt | null), `ids` (lista med heltal | text | null).

Gränser: `max_metrics` 50, `max_ids` 500.

## edit_objective

Ändrar ett krav och dess gränser.

Argument: `objective` (heltal | text), `name` (text | null), `description` (text | null), `source` (text | null), `grade` (text | null), `qualifier` (text | null), `aggregator` (text | null), `intent` (text | null), `creating_actor` (text | null), `standard` (objekt | null), `metrics` (lista med objekt | null).

Gränser: `max_metrics` 50.

## assign_objective

Ger ett krav till fler objekt, eller tar det från dem.

Argument: `objective` (heltal | text), `ids` (lista med heltal | text), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500.

## remove_objective

Tar bort ett krav ur modellen.

Argument: `objective` (heltal | text), `confirm` (sant eller falskt).

## add_classification

Lägger in ett klassifikationssystem i modellen utan att något klassas än.

Argument: `system` (text), `edition` (text | null), `source` (text | null), `dictionary_uri` (text | null), `system_description` (text | null).

Gränser: `text_length` 200 tecken.

## remove_from_assembly

Tar en eller flera delar ur helheten de hör till; de ligger kvar där de ligger.

Argument: `ids` (lista med heltal | text), `to` (text | null).

Gränser: `max_ids` 500.

## update_alike_assemblies

Gör de andra sammansättningarna av samma typ lika en av dem, var och en där den står.

Argument: `id` (heltal | text), `ids` (lista med heltal | text | null), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500.

## release_assemblies

Lossar sammansättningar från deras typ, så att de inte längre ändras med de andra.

Argument: `ids` (lista med heltal | text).

Gränser: `max_ids` 500.

## split_slab

Delar ett bjälklag i två längs en linje; hål, urtag och det som ligger på det följer den del de hör till.

Argument: `id` (heltal | text), `line` (lista med [x, y]), `across` (text | null), `drains` (lista med [x, y] | null).

## reference_elements

Låter element och rum höra även till fler våningar eller andra rumsliga delar än den de ligger i (IfcRelReferencedInSpatialStructure), eller tar bort dem därifrån.

Argument: `ids` (lista med heltal | text), `structures` (lista med heltal | text | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500.

## set_performance_history

Skriver vad en byggnad eller en mätare har använt av el, värme, vatten, bränsle och ånga varje år, med källan (IfcPerformanceHistory).

Argument: `name` (text), `ids` (lista med heltal | text | null), `identification` (text | null), `description` (text | null), `life_cycle_phase` (text | null), `consumption` (lista med objekt | null), `source` (objekt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken, `document_text_length` 255 tecken, `location_length` 2000 tecken, `max_history_years` 200.

## set_measured_air_flow

Skriver det uppmätta luftflödet vid luftdon, med tid och källa, bredvid det projekterade, som aldrig ändras.

Argument: `readings` (lista med objekt), `unit` (text), `source` (objekt | null), `life_cycle_phase` (text | null).

Gränser: `max_readings` 2000, `text_length` 200 tecken, `document_text_length` 255 tecken, `location_length` 2000 tecken.

## set_service_life

Anger hur många år element väntas hålla, i alla scheman, eller tar bort det.

Argument: `ids` (lista med heltal | text), `years` (heltal | null), `source` (text | null).

Gränser: `max_ids` 500.

## copy_work_schedule

Kopierar en hel tidplan med uppgifterna och deras ordning, som en referensplan att jämföra med.

Argument: `schedule` (heltal | text), `name` (text), `identification` (text | null), `description` (text | null), `predefined_type` (text | null), `progress` (sant eller falskt | null).

Gränser: `text_length` 200 tecken.

## edit_property_line

Ritar om en fastighetsgräns, byggnadslinje eller ett servitutsområde på plats; gränsens byggnadslinjer räknas ut på nytt.

Argument: `id` (heltal | text), `outline` (lista med [x, y] | null), `points` (lista med [x, y] | null), `further_outlines` (lista med lista med [x, y] | null), `boundary` (heltal | text | null), `distances` ([x, y] | null), `name` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500.

## edit_port

Ändrar en port på plats: namn, flödesriktning, slag, systemtyp eller plats, och om så önskas den port den är ansluten till.

Argument: `port` (heltal | text), `name` (text | null), `flow_direction` (text | null), `predefined_type` (text | null), `system_type` (text | null), `object_type` (text | null), `at` ([x, y] | null), `connected` (sant eller falskt | null), `along` (sant eller falskt | null).

Gränser: `text_length` 200 tecken.

## change_group_class

Ger system och grupper en annan klass på plats, som ett IfcSystem som blir ett distributionssystem, med samma GlobalId och medlemmar.

Argument: `ids` (lista med heltal | text), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## relate_interference

Säger att två element möts eller korsar varandra (IfcRelInterferesElements), som en vägg och röret genom den, eller tar bort det.

Argument: `element` (heltal | text), `other` (heltal | text), `interference_type` (text | null), `implied_order` (sant eller falskt | null), `name` (text | null), `description` (text | null), `remove` (sant eller falskt | null).

Gränser: `text_length` 200 tecken.

## set_library

Hänvisar objekt och typer till en post i ett bibliotek utanför modellen, som en produktdatabas (IfcLibraryReference), eller tar bort hänvisningen.

Argument: `ids` (lista med heltal | text), `library` (text), `identification` (text | null), `name` (text | null), `location` (text | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500, `document_text_length` 255 tecken, `location_length` 2000 tecken.

## set_library_information

Säger vad biblioteket som filen är heter, dess version, dag, utgivare, adress och licens, så att filen kan delas som den är.

Argument: `name` (text | null), `description` (text | null), `version` (text | null), `date` (text | null), `publisher` (text | null), `location` (text | null), `license` (objekt | null), `project_library` (text | null).

Gränser: `document_text_length` 255 tecken, `location_length` 2000 tecken, `description_length` 2000 tecken.

## create_line

Ritar en linje i rummet som berättar något, till exempel vattnets väg (IfcAnnotation).

Argument: `name` (text), `points` (lista med [x, y]), `element` (heltal | text | null), `description` (text | null), `object_type` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500.

## set_line_events

Anger var vägens skevning och bredd ändras längs linjen, och ritar vägens kanter som egna linjer.

Argument: `id` (heltal | text), `superelevation` (lista med objekt | null), `width` (lista med objekt | null), `edges` (lista med objekt | null).

Gränser: `max_referents` 1000.

## create_surface_feature

Lägger en vägmarkering eller annat på ytan av ett element (IfcSurfaceFeature).

Argument: `name` (text), `element` (heltal | text), `kind` (text), `faces` (lista med lista med [x, y]), `length` (tal | null), `object_type` (text | null), `description` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500, `max_feature_faces` 5000.

## create_pavement

Samlar en vägs lager (IfcCourse) till en beläggning (IfcPavement) med deras mängder tillsammans.

Argument: `ids` (lista med heltal | text), `name` (text), `kind` (text | null), `object_type` (text | null), `description` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## split_along

Delar det som sveps längs en linje vid valda avstånd, så att varje sträcka blir ett eget objekt på samma linje.

Argument: `id` (heltal | text), `at` ([x, y]).

Gränser: `max_ids` 500.

## array_along

Upprepar ett element längs en linje, som slipers längs ett spår.

Argument: `id` (heltal | text), `alignment` (heltal | text), `count` (heltal), `spacing` (tal), `distance` (tal | null), `station` (tal | null), `offset_lateral` (tal | null), `offset_vertical` (tal | null), `rotation` (tal | null), `follow` (text | null), `outer_offset` (tal | null).

Gränser: `max_along` 2000.

## create_surface_layer

Lägger till ett objekt som är lika tjockt överallt under en yta av trianglar, till exempel ett lager i en korsning.

Argument: `storey` (text | null), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `name` (text), `surface` (objekt), `underside` (lista med [x, y] | null), `thickness` (tal), `length` (tal | null), `description` (text | null).

Gränser: `text_length` 200 tecken, `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## mark_junction

Märker var en korsning eller cirkulationsplats ligger på de väglinjer som möts i den (IfcReferent).

Argument: `part` (heltal | text), `lines` (lista med objekt).

## edit_surface_feature

Ritar om en vägmarkering eller annat på en yta på plats, som när linjen den följer har ändrats, med samma GlobalId.

Argument: `id` (heltal | text), `faces` (lista med lista med [x, y]), `length` (tal | null), `name` (text | null), `description` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500, `max_feature_faces` 5000.

## edit_sections

Ger det som sveps längs en linje andra sektioner på plats, som när vägen breddas eller lutar på andra ställen.

Argument: `id` (heltal | text), `sections` (lista med objekt).

Gränser: `max_outline` 500, `max_cross_sections` 500, `max_section_holes` 20.

## edit_surface_layer

Ger ett lager som följer en yta, som i en korsning, en annan yta på plats, med GlobalId, egenskaper och helhet kvar.

Argument: `id` (heltal | text), `surface` (objekt), `thickness` (tal | null), `underside` (lista med [x, y] | null), `length` (tal | null).

Gränser: `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## create_annotation

Skriver in punkter eller en yta som berättar något, till exempel inmätta punkter eller ytan ett fordon sveper över (IfcAnnotation).

Argument: `name` (text), `kind` (text | null), `points` (lista med [x, y] | null), `faces` (lista med lista med [x, y] | null), `element` (heltal | text | null), `description` (text | null), `object_type` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500, `max_feature_faces` 5000, `max_survey_points` 5000.

## fill_wall_opening

Sätter igen en öppning i en vägg med en ny väggbit, eller visar väggbiten som sågas ut för öppningen.

Argument: `id` (heltal | text), `status` (text), `type` (heltal | text | null), `load_bearing` (sant eller falskt | null), `name` (text | null).

Gränser: `text_length` 200 tecken.

## create_action_request

Skriver vad någon har bett om, som ett fel som anmälts i ett rum (IfcActionRequest).

Argument: `name` (text), `identification` (text | null), `description` (text | null), `long_description` (text | null), `predefined_type` (text | null), `status` (text | null), `ids` (lista med heltal | text | null).

Gränser: `text_length` 200 tecken, `entity_text_length` 10000 tecken, `max_ids` 500.

## create_project_order

Skriver en beställning av arbete, som arbetsordern ett anmält fel leder till (IfcProjectOrder).

Argument: `name` (text), `identification` (text | null), `description` (text | null), `long_description` (text | null), `predefined_type` (text | null), `status` (text | null), `ids` (lista med heltal | text | null), `requests` (lista med heltal | text | null), `tasks` (lista med heltal | text | null).

Gränser: `text_length` 200 tecken, `entity_text_length` 10000 tecken, `max_ids` 500.

## create_type

Skapar en typ som bara har namn och klass och får sin form senare.

Argument: `name` (text), `ifc_class` (text | null), `predefined_type` (text | null), `object_type` (text | null), `description` (text | null).

Gränser: `text_length` 200 tecken.

## move_origin

Flyttar nollpunkten för en typ eller ett objekt och vrider dess axlar, utan att något flyttas i modellen.

Argument: `id` (heltal | text), `point` ([x, y] | null), `x_axis` ([x, y] | null), `z_axis` ([x, y] | null).

## set_type_solids

Ritar en typs form fritt, som en eller flera konturer som dras ut från var sitt plan eller vrids runt en axel, och med urtag.

Argument: `type` (heltal | text), `solids` (lista med objekt).

Gränser: `max_type_solids` 200, `max_type_cuts` 50, `max_outline` 500, `max_section_holes` 20, `max_depth` 200 m.

## create_run

Drar en hel rör-, kanal- eller kabelsträcka längs punkter i ett steg, med böjar och anslutna portar.

Argument: `storey` (text | null), `ifc_class` (text), `path` (lista med [x, y]), `shape` (objekt), `bend` (tal | null), `type` (heltal | text | null), `bend_type` (heltal | text | null), `predefined_type` (text | null), `object_type` (text | null), `name` (text | null), `flow` (text | null), `system_type` (text | null), `from_port` (heltal | text | null), `to_port` (heltal | text | null).

Gränser: `min_bend_angle` 0,5°, `path_max_points` 100, `max_depth` 200 m, `text_length` 200 tecken.

## manage_changeset

Ändringssetet självt. Listar det öppna ändringssetets steg, tar bort det sista eller tömmer det.

Argument: `action` (text).
