# Modelleringens operationer

Det här är operationerna som AI-panelen, `dm_changeset` i Analysera och modelleringsverktygen i Bearbeta lägger i ett
ändringsset (se [CAD och BIM](cad-bim.md) och [Python](python.md)). De kommer ur katalogen i
[ifc-model-ops](https://github.com/marwiss/ifc-model-ops), katalog 1.35.0 i formen `dataspatium-tools/1`, och sidan skrivs ur den.

- Längder är meter och vinklar grader. x och y ligger i våningens plan, och z räknas uppåt från våningen.
- Ett element eller en typ pekas ut med sitt GlobalId, sitt id i filen eller en referens `new-1`, `new-2` … som ett tidigare steg i samma ändringsset gav.
- Ett ändringsset rymmer högst 200 steg. Ett argument som är `null` betyder att det inte anges.

| Operation | Gör | Slag | Referens |
|---|---|---|---|
| [`create_storeys_and_grid`](#createstoreysandgrid) | Lägger till våningar, ett rektangulärt rutnät eller båda. | skapar | – |
| [`define_type`](#definetype) | Definierar en typ för väggar, bjälklag, tak, beklädnader, pelare, balkar, fundament, räcken, dörrar, fönster eller glasfasader. | skapar | en |
| [`create_wall`](#createwall) | Lägger till en rak vägg längs en axel på en våning. | skapar | en |
| [`create_slab`](#createslab) | Lägger till ett bjälklag med en kontur på en våning, plant eller med lutning. | skapar | en |
| [`create_roof`](#createroof) | Lägger till ett sadeltak, valmat tak, pulpettak eller platt tak av takplattor över en rektangel eller en kontur. | skapar | en |
| [`create_opening`](#createopening) | Tar upp en öppning i en vägg, med en dörr, ett fönster eller tom. | skapar | en |
| [`create_element`](#createelement) | Lägger till en byggdel utan eget verktyg, en trappa, en rak ramp, ett räcke eller en glasfasad. | skapar | en |
| [`create_spaces`](#createspaces) | Gör rummen som väggarna omsluter till utrymmen (IfcSpace). | skapar | en per angiven post |
| [`set_properties`](#setproperties) | Sätter egenskaper i en egenskaps- eller mängduppsättning på element eller typer. | ändrar | – |
| [`set_classification`](#setclassification) | Klassar element med en klass ur ett namngivet klassifikationssystem. | ändrar | – |
| [`remove_classification`](#removeclassification) | Tar bort en klass i ett namngivet klassifikationssystem från element eller typer. | ändrar | – |
| [`assign`](#assign) | Flyttar element till en våning, ger dem ett material eller båda. | ändrar | – |
| [`set_material`](#setmaterial) | Ger ett material i modellen dess kategori, dess densitet, den resurs i ett bibliotek som det står för, ett nytt namn eller en beskrivning. | ändrar | – |
| [`edit_element`](#editelement) | Ändrar en vägg, ett bjälklag, en öppning eller ett tak på plats och behåller dess GlobalId. | ändrar | – |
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
| [`copy_elements`](#copyelements) | Kopierar element med en förskjutning i våningens plan. | skapar | en per angiven post |
| [`lift_type`](#lifttype) | Lyfter en typ ur en annan modell till den här modellen, ett typbibliotek. | skapar | en |
| [`edit_fill_type`](#editfilltype) | Ändrar en dörr- eller fönstertyps karm och bågar: öppningssätt eller indelning, karmens djup och tjocklek och bågarnas djup. | ändrar | – |
| [`create_dormer`](#createdormer) | Lägger till en takkupa med sadeltak eller pulpettak på ett takfall, med väggar, hål i taket och fönster. | skapar | en |
| [`set_reference_designation`](#setreferencedesignation) | Ger element och typer en referensbeteckning enligt IEC 81346 (till exempel =A1-UAA001) i Tag, där Praxi lägger den, eller tar bort den. | ändrar | – |
| [`split_wall`](#splitwall) | Delar en vägg i två vid ett avstånd från dess början; öppningarna följer den del de ligger i. | skapar | en |
| [`merge_walls`](#mergewalls) | Slår ihop två väggar som möts ände mot ände på en linje till den första. | ändrar | – |
| [`align_walls`](#alignwalls) | Flyttar väggar i sidled så att deras yta till vänster eller höger om en parallell vägg, eller deras mitt, ligger i linje med den väggens. | ändrar | – |
| [`extend_walls`](#extendwalls) | Förlänger väggar upp till undersidan av ett bjälklag ovanför och kopplar dem till det. | ändrar | – |
| [`create_footings`](#createfootings) | Lägger en grundsula under var och en av väggarna, centrerad under väggen med överkanten vid väggens underkant. | skapar | en per angiven post |
| [`change_class`](#changeclass) | Ger byggdelar en annan IFC-klass på plats, som en proxy som blir en dörr, och behåller deras GlobalId och STEP-id. | ändrar | – |
| [`define_pset_template`](#definepsettemplate) | Definierar en egen egenskapsuppsättning för projektet som en mall i projektbiblioteket. | ändrar projektet | – |
| [`set_attributes`](#setattributes) | Sätter namn, beskrivning, långt namn, objekttyp eller tagg på objekt, vart och ett sitt eget, som en tabell hämtad med GlobalId anger dem. | ändrar | – |
| [`create_assembly`](#createassembly) | Samlar element i en våning till en sammansättning (IfcElementAssembly), som ett bjälklags reglar och skivor. | skapar | en |
| [`array_elements`](#arrayelements) | Upprepar element längs en linje som vanliga kopior, som reglar med ett visst avstånd. | skapar | en per angiven post |
| [`remove_assembly`](#removeassembly) | Löser upp sammansättningar och lägger tillbaka deras delar i våningen. | ändrar | – |
| [`create_coverings`](#createcoverings) | Ger rum golvbeläggning eller innertak, väggars utsida fasadbeklädnad eller bjälklag isolering eller tätskikt (IfcCovering). | skapar | en per angiven post |
| [`create_slab_opening`](#createslabopening) | Tar upp en bjälklagsöppning eller ett urtag i ett bjälklag eller en takplatta, som ett trapphål (IfcOpeningElement). | skapar | en |
| [`define_type_from_element`](#definetypefromelement) | Gör en typ ur ett element, med dess form och material, som elementet sedan får (Bonsais omvandling till typ). | skapar | en |
| [`create_separation_line`](#createseparationline) | Ritar en rumsgränslinje där ingen vägg skiljer två rum åt (IfcVirtualElement). | skapar | en |
| [`create_terrain`](#createterrain) | Gör tomtens terräng ur ett rutnät av höjder eller ur trianglar (IfcGeographicElement TERRAIN). | skapar | en |
| [`cut_terrain`](#cutterrain) | Skär bort marken under en byggnads fotavtryck i en terräng, eller lägger den plan där med en slänt eller ett band runt om. | ändrar | – |
| [`create_building`](#createbuilding) | Lägger till ytterligare en byggnad på tomten, med eget läge och egna våningar (IfcBuilding). | skapar | en |
| [`create_existing_building`](#createexistingbuilding) | Lägger till en befintlig byggnad, som grannens hus, som en enkel volym med sin status (IfcBuildingElementProxy). | skapar | en |
| [`create_property_line`](#createpropertyline) | Ritar fastighetsgränsen eller en byggnadslinje, som byggnader ska hålla sig bakom, på tomten (IfcAnnotation). | skapar | en |
| [`copy_building`](#copybuilding) | Kopierar en byggnad med allt i den till ett nytt läge på tomten, vriden eller speglad (IfcBuilding). | skapar | en |
| [`remove_psets`](#removepsets) | Tar bort egenskapsuppsättningar med givna namn, som ett programs egna när innehållet står på IFC:s sätt. | tar bort | – |
| [`tidy_owner_history`](#tidyownerhistory) | Slår ihop likadana ägarhistoriker, program, personer och organisationer, och avidentifierar personerna om så önskas. | ändrar | – |
| [`tidy_relations`](#tidyrelations) | Tar ut delar av ett element ur en egen rumslig behållare, eftersom IFC håller en del i sin helhet. | ändrar | – |
| [`create_drawing`](#createdrawing) | Lagrar en plan, sektion eller fasad i modellen på IFC:s sätt: kamera, vyvolym, skala, etiketter och ritningsblad. | skapar | en |
| [`update_drawing`](#updatedrawing) | Ändrar en ritning på plats med samma GlobalId: namn, vy, skala, kamera, volym, våning, element, etiketter eller blad. | ändrar | – |
| [`remove_drawing`](#removedrawing) | Tar bort en ritning med dess etiketter, grupp, dokument och plats på ett blad; elementen den visar står kvar. | tar bort | – |
| [`set_material_style`](#setmaterialstyle) | Ger ett material hur en ritning ritar det där det skärs: konturlinje, skraffering och fyllnad. | ändrar | – |
| [`set_status`](#setstatus) | Markerar element som nya, befintliga, rivs eller tillfälliga, i varje elements egen gemensamma egenskapsuppsättning. | ändrar | – |
| [`create_phase`](#createphase) | Skapar en fas i arbetet, som rivningen före en ombyggnad, som en aktivitet i projektets tidplan. | skapar | en |
| [`assign_phase`](#assignphase) | Ger element till en fas, den som bygger eller river dem, eller tar ut dem ur den. | ändrar | – |
| [`remove_phase`](#removephase) | Tar bort en fas med dess datum, ordningsföljd och tilldelningar; elementen står kvar. | tar bort | – |

## create_storeys_and_grid

Lägger till våningar, ett rektangulärt rutnät eller båda.

Argument: `storeys` (lista med objekt | null), `building` (text | heltal | null), `grid` (objekt | null).

Gränser: `text_length` 200 tecken, `grid_max_bays` 100.

## define_type

Definierar en typ för väggar, bjälklag, tak, beklädnader, pelare, balkar, fundament, räcken, dörrar, fönster eller glasfasader.

Argument: `kind` (text), `name` (text), `layers` (lista med objekt | null), `predefined_type` (text | null), `material` (text | null), `material_category` (text | null), `operation` (text | null), `partitioning` (text | null), `width` (tal | null), `height` (tal | null), `lining_depth` (tal | null), `panel_material` (text | null), `member_width` (tal | null), `member_depth` (tal | null), `transom_width` (tal | null), `transom_depth` (tal | null), `panel_thickness` (tal | null), `profile` (objekt | null).

Gränser: `text_length` 200 tecken, `max_layers` 20, `max_layers_thickness` 5 m, `fill_min_size` 0,3 m, `fill_max_size` 20 m, `lining_min_depth` 0,05 m, `lining_max_depth` 2 m, `member_min_width` 0,02 m, `member_max_width` 0,5 m, `member_min_depth` 0,02 m, `member_max_depth` 1 m, `panel_min_thickness` 0,004 m.

## create_wall

Lägger till en rak vägg längs en axel på en våning.

Argument: `storey` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (tal | null), `height` (tal | null), `name` (text | null), `type` (heltal | text | null), `base` (tal | null), `partition` (sant eller falskt | null), `load_bearing` (sant eller falskt | null), `status` (text | null).

Gränser: `text_length` 200 tecken, `min_wall_length` 0,01 m, `type_tolerance` 0,0005 m.

## create_slab

Lägger till ett bjälklag med en kontur på en våning, plant eller med lutning.

Argument: `storey` (text | null), `outline` (lista med [x, y] | null), `thickness` (tal | null), `name` (text | null), `type` (heltal | text | null), `load_bearing` (sant eller falskt | null), `status` (text | null), `slope` (objekt | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `type_tolerance` 0,0005 m, `slab_max_slope` 60°.

## create_roof

Lägger till ett sadeltak, valmat tak, pulpettak eller platt tak av takplattor över en rektangel eller en kontur.

Argument: `storey` (text | null), `shape` (text), `outline` (lista med [x, y] | null), `pitch` (tal | null), `overhang` (tal | null), `thickness` (tal | null), `ridge` (text | null), `base` (tal | null), `name` (text | null), `type` (heltal | text | null), `status` (text | null), `lower_pitch` (tal | null), `break` (tal | null), `direction` (tal | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `roof_max_pitch` 75°, `roof_min_span` 0,1 m, `type_tolerance` 0,0005 m.

## create_opening

Tar upp en öppning i en vägg, med en dörr, ett fönster eller tom.

Argument: `wall_id` (heltal | text), `offset` (tal | null), `width` (tal | null), `height` (tal | null), `sill` (tal | null), `fill` (text | null), `name` (text | null), `type` (heltal | text | null), `side` (text | null), `depth` (tal | null).

Gränser: `text_length` 200 tecken, `type_tolerance` 0,0005 m.

## create_element

Lägger till en byggdel utan eget verktyg, en trappa, en rak ramp, ett räcke eller en glasfasad.

Argument: `storey` (text | null), `ifc_class` (text), `predefined_type` (text | null), `object_type` (text | null), `type` (heltal | text | null), `name` (text | null), `at` ([x, y] | null), `z` (tal | null), `rotation` (tal | null), `shape` (objekt | null), `stair` (objekt | null), `curtain` (objekt | null), `ramp` (objekt | null), `railing` (objekt | null), `part_of` (heltal | text | null), `host` (heltal | text | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `max_outline` 500, `max_depth` 200 m, `type_tolerance` 0,0005 m, `min_risers` 2, `max_risers` 60, `max_ramp_length` 100 m, `max_railing_height` 3 m, `curtain_min_length` 0,3 m, `curtain_max_height` 200 m, `curtain_max_bays` 100, `curtain_max_rows` 40, `curtain_max_panels` 200, `curtain_min_panel` 0,05 m, `part_name_length` 60 tecken.

## create_spaces

Gör rummen som väggarna omsluter till utrymmen (IfcSpace).

Argument: `storey` (text | null), `rooms` (lista med objekt | null), `height` (tal | null).

Gränser: `text_length` 200 tecken, `max_rooms` 200, `room_number_length` 60 tecken.

## set_properties

Sätter egenskaper i en egenskaps- eller mängduppsättning på element eller typer.

Argument: `ids` (lista med heltal | text), `pset` (text), `properties` (lista med objekt).

Gränser: `max_ids` 500, `text_length` 200 tecken, `property_value_length` 1000 tecken.

## set_classification

Klassar element med en klass ur ett namngivet klassifikationssystem.

Argument: `ids` (lista med heltal | text), `materials` (lista med text | null), `profiles` (lista med text | null), `system` (text), `name` (text), `code` (text | null), `uri` (text | null), `edition` (text | null), `source` (text | null), `dictionary_uri` (text | null), `parents` (lista med objekt | null).

Gränser: `max_ids` 500, `max_parents` 16, `text_length` 200 tecken.

## remove_classification

Tar bort en klass i ett namngivet klassifikationssystem från element eller typer.

Argument: `ids` (lista med heltal | text), `materials` (lista med text | null), `profiles` (lista med text | null), `system` (text), `code` (text | null), `name` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## assign

Flyttar element till en våning, ger dem ett material eller båda.

Argument: `ids` (lista med heltal | text), `storey` (text | null), `material` (text | null), `category` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## set_material

Ger ett material i modellen dess kategori, dess densitet, den resurs i ett bibliotek som det står för, ett nytt namn eller en beskrivning.

Argument: `material` (text), `category` (text | null), `density` (tal | null), `resource` (objekt | null), `rename` (text | null), `description` (text | null).

Gränser: `text_length` 200 tecken.

## edit_element

Ändrar en vägg, ett bjälklag, en öppning eller ett tak på plats och behåller dess GlobalId.

Argument: `id` (heltal | text), `name` (text | null), `start` ([x, y] | null), `end` ([x, y] | null), `thickness` (tal | null), `height` (tal | null), `type` (heltal | text | null), `outline` (lista med [x, y] | null), `offset` (tal | null), `width` (tal | null), `sill` (tal | null), `pitch` (tal | null), `overhang` (tal | null), `base` (tal | null).

Gränser: `text_length` 200 tecken, `min_outline_corners` 3, `min_wall_length` 0,01 m, `roof_max_pitch` 75°, `type_tolerance` 0,0005 m.

## transform_elements

Flyttar element en sträcka i våningens plan.

Argument: `ids` (lista med heltal | text), `dx` (tal | null), `dy` (tal | null), `dz` (tal | null).

Gränser: `max_ids` 500.

## delete_elements

Tar bort element med det som hänger på dem.

Argument: `ids` (lista med heltal | text), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500.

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

Argument: `ids` (lista med heltal | text), `name` (text | null), `identification` (text | null), `location` (text | null), `description` (text | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500, `document_text_length` 255 tecken, `location_length` 2000 tecken.

## set_group

Samlar rum i en zon, som en lägenhet eller en brandcell, eller element i ett system, som ett värmesystem.

Argument: `kind` (text), `name` (text), `ids` (lista med heltal | text), `predefined_type` (text | null), `long_name` (text | null), `remove` (sant eller falskt | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## set_approval

Godkänner eller släpper objekt under ett namn, som ett kontrollområde frisläppt för produktion, med status, nivå och dag.

Argument: `name` (text), `identifier` (text | null), `status` (text | null), `level` (text | null), `description` (text | null), `date` (text | null), `ids` (lista med heltal | text), `remove` (sant eller falskt | null).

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

Argument: `ids` (lista med heltal | text), `angle` (tal), `about` ([x, y]).

Gränser: `max_ids` 500.

## mirror_elements

Speglar element på plats i en linje i våningens plan.

Argument: `ids` (lista med heltal | text), `start` ([x, y]), `end` ([x, y]).

Gränser: `max_ids` 500.

## copy_elements

Kopierar element med en förskjutning i våningens plan.

Argument: `ids` (lista med heltal | text), `dx` (tal | null), `dy` (tal | null), `dz` (tal | null), `angle` (tal | null), `about` ([x, y] | null).

Gränser: `max_ids` 500.

## lift_type

Lyfter en typ ur en annan modell till den här modellen, ett typbibliotek.

Argument: `library` (text), `type` (text).

Gränser: `library_length` 2000 tecken, `text_length` 200 tecken.

## edit_fill_type

Ändrar en dörr- eller fönstertyps karm och bågar: öppningssätt eller indelning, karmens djup och tjocklek och bågarnas djup.

Argument: `type` (heltal | text), `operation` (text | null), `partitioning` (text | null), `lining_depth` (tal | null), `lining_thickness` (tal | null), `frame_depth` (tal | null), `width` (tal | null), `height` (tal | null).

## create_dormer

Lägger till en takkupa med sadeltak eller pulpettak på ett takfall, med väggar, hål i taket och fönster.

Argument: `roof_id` (heltal | text), `side` (text), `center` (tal | null), `shape` (text | null), `width` (tal | null), `height` (tal | null), `setback` (tal | null), `pitch` (tal | null), `overhang` (tal | null), `thickness` (tal | null), `wall_thickness` (tal | null), `window_width` (tal | null), `window_height` (tal | null), `sill` (tal | null), `name` (text | null), `status` (text | null).

Gränser: `text_length` 200 tecken, `roof_max_pitch` 75°.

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

Lägger en grundsula under var och en av väggarna, centrerad under väggen med överkanten vid väggens underkant.

Argument: `ids` (lista med heltal | text), `width` (tal | null), `depth` (tal | null), `name` (text | null), `type` (heltal | text | null).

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

Samlar element i en våning till en sammansättning (IfcElementAssembly), som ett bjälklags reglar och skivor.

Argument: `ids` (lista med heltal | text), `name` (text | null), `predefined_type` (text | null), `object_type` (text | null), `type_name` (text | null).

Gränser: `max_ids` 500, `text_length` 200 tecken.

## array_elements

Upprepar element längs en linje som vanliga kopior, som reglar med ett visst avstånd.

Argument: `ids` (lista med heltal | text), `count` (heltal), `dx` (tal | null), `dy` (tal | null), `dz` (tal | null), `assembly` (heltal | text | null).

Gränser: `max_ids` 500, `max_array` 200.

## remove_assembly

Löser upp sammansättningar och lägger tillbaka deras delar i våningen.

Argument: `ids` (lista med heltal | text).

Gränser: `max_ids` 500.

## create_coverings

Ger rum golvbeläggning eller innertak, väggars utsida fasadbeklädnad eller bjälklag isolering eller tätskikt (IfcCovering).

Argument: `ids` (lista med heltal | text), `predefined_type` (text | null), `type` (heltal | text | null), `thickness` (tal | null), `height` (tal | null), `side` (text | null), `name` (text | null), `base` (tal | null), `top` (tal | null).

Gränser: `max_ids` 500, `max_layers_thickness` 5 m, `max_depth` 200 m, `text_length` 200 tecken.

## create_slab_opening

Tar upp en bjälklagsöppning eller ett urtag i ett bjälklag eller en takplatta, som ett trapphål (IfcOpeningElement).

Argument: `slab_id` (heltal | text), `outline` (lista med [x, y] | null), `at` ([x, y] | null), `width` (tal | null), `length` (tal | null), `depth` (tal | null), `side` (text | null), `name` (text | null).

Gränser: `max_outline` 500, `text_length` 200 tecken.

## define_type_from_element

Gör en typ ur ett element, med dess form och material, som elementet sedan får (Bonsais omvandling till typ).

Argument: `id` (heltal | text), `name` (text | null).

Gränser: `text_length` 200 tecken.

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

Argument: `id` (heltal | text), `outline` (lista med [x, y]), `level` (tal | null), `slope` (tal | null), `margin` (tal | null), `within` (lista med [x, y] | null), `keep` (lista med lista med [x, y] | null).

Gränser: `max_outline` 500, `max_terrain_slope` 10 ratio, `max_depth` 200 m, `max_keep` 100.

## create_building

Lägger till ytterligare en byggnad på tomten, med eget läge och egna våningar (IfcBuilding).

Argument: `name` (text), `long_name` (text | null), `description` (text | null), `at` ([x, y] | null), `elevation` (tal | null), `rotation` (tal | null).

Gränser: `text_length` 200 tecken.

## create_existing_building

Lägger till en befintlig byggnad, som grannens hus, som en enkel volym med sin status (IfcBuildingElementProxy).

Argument: `name` (text), `outline` (lista med [x, y] | null), `base` (tal | null), `height` (tal | null), `top` (tal | null), `status` (text | null), `building` (sant eller falskt | text | heltal | null), `roof` (objekt | null), `mesh` (objekt | null).

Gränser: `text_length` 200 tecken, `max_outline` 500, `max_depth` 200 m, `max_mesh_points` 20000, `max_mesh_triangles` 40000.

## create_property_line

Ritar fastighetsgränsen eller en byggnadslinje, som byggnader ska hålla sig bakom, på tomten (IfcAnnotation).

Argument: `outline` (lista med [x, y] | null), `points` (lista med [x, y] | null), `kind` (text | null), `name` (text | null), `land_id` (text | null).

Gränser: `text_length` 200 tecken, `max_outline` 500.

## copy_building

Kopierar en byggnad med allt i den till ett nytt läge på tomten, vriden eller speglad (IfcBuilding).

Argument: `id` (heltal | text), `name` (text), `at` ([x, y] | null), `elevation` (tal | null), `rotation` (tal | null), `mirror` (sant eller falskt | null).

Gränser: `text_length` 200 tecken, `max_depth` 200 m.

## remove_psets

Tar bort egenskapsuppsättningar med givna namn, som ett programs egna när innehållet står på IFC:s sätt.

Argument: `ids` (lista med heltal | text | null), `psets` (lista med text), `confirm` (sant eller falskt | null).

Gränser: `max_ids` 500, `max_psets` 50, `text_length` 200 tecken.

## tidy_owner_history

Slår ihop likadana ägarhistoriker, program, personer och organisationer, och avidentifierar personerna om så önskas.

Argument: `anonymise` (sant eller falskt | null), `confirm` (sant eller falskt | null).

## tidy_relations

Tar ut delar av ett element ur en egen rumslig behållare, eftersom IFC håller en del i sin helhet.

Argument: `confirm` (sant eller falskt | null).

## create_drawing

Lagrar en plan, sektion eller fasad i modellen på IFC:s sätt: kamera, vyvolym, skala, etiketter och ritningsblad.

Argument: `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (tal | null), `camera` (objekt | null), `volume` (objekt | null), `storey` (text | null), `members` (lista med heltal | text | null), `labels` (lista med objekt | null), `sheet` (objekt | null).

Gränser: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_ids` 500, `text_length` 200 tecken.

## update_drawing

Ändrar en ritning på plats med samma GlobalId: namn, vy, skala, kamera, volym, våning, element, etiketter eller blad.

Argument: `id` (heltal | text | null), `name` (text | null), `identification` (text | null), `target_view` (text | null), `target_scale` (tal | null), `camera` (objekt | null), `volume` (objekt | null), `storey` (text | null), `members` (lista med heltal | text | null), `labels` (lista med objekt | null), `sheet` (objekt | null).

Gränser: `max_drawing_scale` 100000 ratio, `max_drawing_extent` 10000 m, `max_labels` 500, `max_ids` 500, `text_length` 200 tecken.

## remove_drawing

Tar bort en ritning med dess etiketter, grupp, dokument och plats på ett blad; elementen den visar står kvar.

Argument: `id` (heltal | text), `confirm` (sant eller falskt | null).

## set_material_style

Ger ett material hur en ritning ritar det där det skärs: konturlinje, skraffering och fyllnad.

Argument: `material` (text | null), `target_view` (text | null), `target_scale` (tal | null), `curve` (objekt | null), `hatching` (lista med objekt | null), `fill` (text | null), `remove` (sant eller falskt | null).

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

## manage_changeset

Ändringssetet självt. Listar det öppna ändringssetets steg, tar bort det sista eller tömmer det.

Argument: `action` (text).
