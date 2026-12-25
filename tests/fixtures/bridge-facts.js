// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An invented bridge of six objects with Trafikverket's 19 facts in IFC's own places, an IDS file written by hand for them, and the bridge broken in one place at a time, with
 * the specifications ifctester 0.9.0 fails (P-1623): the app's check is to say the same. The last ones are ties that IDS 1.0 cannot follow. Names, numbers and forms are made up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/bridge-facts', [], () => {
    const IFC = String.raw`ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [notYetAssigned]'),'2;1');
FILE_NAME('exempelbro.ifc','2026-12-23T12:00:00',(''),(''),'Exempel','Exempel','');
FILE_SCHEMA(('IFC4X3_ADD2'));
ENDSEC;
DATA;
#1=IFCCARTESIANPOINT((0.,0.,0.));
#2=IFCAXIS2PLACEMENT3D(#1,$,$);
#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#2,$);
#4=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#3,$,.MODEL_VIEW.,$);
#5=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#6=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#7=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);
#8=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);
#9=IFCUNITASSIGNMENT((#5,#6,#7,#8));
#10=IFCPROJECT('0Bro000000000000000001',$,'999123',$,$,'V\X2\00E4\X0\g 999, bro \X2\00F6\X0\ver Exempel\X2\00E5\X0\n',$,(#3),#9);
#11=IFCCARTESIANPOINT((0.000,0.000,0.000));
#12=IFCAXIS2PLACEMENT3D(#11,$,$);
#13=IFCLOCALPLACEMENT($,#12);
#14=IFCSITE('0Bro000000000000000002',$,'Exempelplatsen',$,$,#13,$,$,.ELEMENT.,$,$,$,$,$);
#15=IFCCARTESIANPOINT((0.000,0.000,0.000));
#16=IFCAXIS2PLACEMENT3D(#15,$,$);
#17=IFCLOCALPLACEMENT(#13,#16);
#18=IFCBRIDGE('0Bro000000000000000003',$,'99-9999-1',$,$,#17,$,'Bro \X2\00F6\X0\ver Exempel\X2\00E5\X0\n',.ELEMENT.,.GIRDER.);
#19=IFCRELAGGREGATES('0Bro000000000000000004',$,$,$,#10,(#14));
#20=IFCRELAGGREGATES('0Bro000000000000000005',$,$,$,#14,(#18));
#21=IFCCARTESIANPOINT((0.000,0.000,0.000));
#22=IFCAXIS2PLACEMENT3D(#21,$,$);
#23=IFCLOCALPLACEMENT(#90,#22);
#24=IFCCARTESIANPOINT((0.,0.));
#25=IFCAXIS2PLACEMENT2D(#24,$);
#26=IFCRECTANGLEPROFILEDEF(.AREA.,$,#25,1.000,8.000);
#27=IFCDIRECTION((0.,0.,1.));
#28=IFCEXTRUDEDAREASOLID(#26,#2,#27,4.000);
#29=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#28));
#30=IFCPRODUCTDEFINITIONSHAPE($,$,(#29));
#31=IFCWALL('0Bro000000000000000006',$,'Landf\X2\00E4\X0\ste 1',$,$,#23,#30,$,.NOTDEFINED.);
#32=IFCCARTESIANPOINT((20.000,0.000,0.000));
#33=IFCAXIS2PLACEMENT3D(#32,$,$);
#34=IFCLOCALPLACEMENT(#90,#33);
#35=IFCCARTESIANPOINT((0.,0.));
#36=IFCAXIS2PLACEMENT2D(#35,$);
#37=IFCRECTANGLEPROFILEDEF(.AREA.,$,#36,1.000,8.000);
#38=IFCDIRECTION((0.,0.,1.));
#39=IFCEXTRUDEDAREASOLID(#37,#2,#38,4.000);
#40=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#39));
#41=IFCPRODUCTDEFINITIONSHAPE($,$,(#40));
#42=IFCWALL('0Bro000000000000000007',$,'Landf\X2\00E4\X0\ste 2',$,$,#34,#41,$,.NOTDEFINED.);
#43=IFCCARTESIANPOINT((10.000,0.000,4.200));
#44=IFCAXIS2PLACEMENT3D(#43,$,$);
#45=IFCLOCALPLACEMENT(#96,#44);
#46=IFCCARTESIANPOINT((0.,0.));
#47=IFCAXIS2PLACEMENT2D(#46,$);
#48=IFCRECTANGLEPROFILEDEF(.AREA.,$,#47,21.000,8.000);
#49=IFCDIRECTION((0.,0.,1.));
#50=IFCEXTRUDEDAREASOLID(#48,#2,#49,0.400);
#51=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#50));
#52=IFCPRODUCTDEFINITIONSHAPE($,$,(#51));
#53=IFCSLAB('0Bro000000000000000008',$,'Farbaneplatta',$,$,#45,#52,$,.NOTDEFINED.);
#54=IFCCARTESIANPOINT((10.000,4.200,4.200));
#55=IFCAXIS2PLACEMENT3D(#54,$,$);
#56=IFCLOCALPLACEMENT(#96,#55);
#57=IFCCARTESIANPOINT((0.,0.));
#58=IFCAXIS2PLACEMENT2D(#57,$);
#59=IFCRECTANGLEPROFILEDEF(.AREA.,$,#58,21.000,0.400);
#60=IFCDIRECTION((0.,0.,1.));
#61=IFCEXTRUDEDAREASOLID(#59,#2,#60,0.600);
#62=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#61));
#63=IFCPRODUCTDEFINITIONSHAPE($,$,(#62));
#64=IFCBEAM('0Bro000000000000000009',$,'Kantbalk norr',$,$,#56,#63,$,.EDGEBEAM.);
#65=IFCCARTESIANPOINT((10.000,-4.200,4.200));
#66=IFCAXIS2PLACEMENT3D(#65,$,$);
#67=IFCLOCALPLACEMENT(#96,#66);
#68=IFCCARTESIANPOINT((0.,0.));
#69=IFCAXIS2PLACEMENT2D(#68,$);
#70=IFCRECTANGLEPROFILEDEF(.AREA.,$,#69,21.000,0.400);
#71=IFCDIRECTION((0.,0.,1.));
#72=IFCEXTRUDEDAREASOLID(#70,#2,#71,0.600);
#73=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#72));
#74=IFCPRODUCTDEFINITIONSHAPE($,$,(#73));
#75=IFCBEAM('0Bro000000000000000010',$,'Kantbalk s\X2\00F6\X0\der',$,$,#67,#74,$,.EDGEBEAM.);
#76=IFCCARTESIANPOINT((0.000,0.000,4.000));
#77=IFCAXIS2PLACEMENT3D(#76,$,$);
#78=IFCLOCALPLACEMENT(#90,#77);
#79=IFCCARTESIANPOINT((0.,0.));
#80=IFCAXIS2PLACEMENT2D(#79,$);
#81=IFCRECTANGLEPROFILEDEF(.AREA.,$,#80,0.400,0.400);
#82=IFCDIRECTION((0.,0.,1.));
#83=IFCEXTRUDEDAREASOLID(#81,#2,#82,0.200);
#84=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#83));
#85=IFCPRODUCTDEFINITIONSHAPE($,$,(#84));
#86=IFCBEARING('0Bro000000000000000011',$,'Lager 1',$,$,#78,#85,$,.ELASTOMERIC.);

#88=IFCCARTESIANPOINT((0.,0.,0.));
#89=IFCAXIS2PLACEMENT3D(#88,$,$);
#90=IFCLOCALPLACEMENT(#17,#89);
#91=IFCBRIDGEPART('1SHK8WYjYKe9yON2wDqL70',$,'Underbyggnad',$,$,#90,$,$,.PARTIAL.,.NOTDEFINED.,.SUBSTRUCTURE.);
#92=IFCRELAGGREGATES('3BLL5tUWkvkT5TAjPx487_',$,$,$,#18,(#91));
#93=IFCRELCONTAINEDINSPATIALSTRUCTURE('0mey9BQrbZZtNFIIO5E7T5',$,$,$,(#31,#42,#86),#91);
#94=IFCCARTESIANPOINT((0.,0.,0.));
#95=IFCAXIS2PLACEMENT3D(#94,$,$);
#96=IFCLOCALPLACEMENT(#17,#95);
#97=IFCBRIDGEPART('0gIRh_6S6NU9EPBy81tw1S',$,'\X2\00D6\X0\verbyggnad',$,$,#96,$,$,.PARTIAL.,.NOTDEFINED.,.SUPERSTRUCTURE.);
#98=IFCRELAGGREGATES('0YnPbLPdGyzpg$vgz0ef5w',$,$,$,#18,(#97));
#99=IFCRELCONTAINEDINSPATIALSTRUCTURE('1bX4Ox6KfmJe3SdMQg403t',$,$,$,(#53,#64,#75),#97);
#100=IFCDOCUMENTINFORMATION('TRVAT 2026/0000','Skrivelse',$,$,$,$,$,$,$,$,'2026-10-01T00:00:00',$,$,$,$,$,$);
#101=IFCRELASSOCIATESDOCUMENT('0ngrQH5HJnNimFANvtQoKW',$,'Skrivelse',$,(#31,#42,#53,#64,#75,#86),#100);
#102=IFCDOCUMENTINFORMATION('Exempelbron K','Konstruktionsmodell',$,$,$,$,$,'A',$,$,'2026-11-02T00:00:00','2026-12-01T00:00:00',$,$,$,$,$);
#103=IFCRELASSOCIATESDOCUMENT('27hiqpgxDcNNNAaP3$1ot6',$,'Konstruktionsmodell',$,(#31,#42,#53,#64,#75),#102);
#104=IFCDOCUMENTINFORMATION('Exempelbron K','Konstruktionsmodell',$,$,$,$,$,'-',$,$,'2026-11-02T00:00:00',$,$,$,$,$,$);
#105=IFCRELASSOCIATESDOCUMENT('1JJvv$kOSOEgoIdHg3ESgF',$,'Konstruktionsmodell',$,(#86),#104);
#106=IFCDOCUMENTREFERENCE($,'BMUK-01','BMUK',$,$);
#107=IFCRELASSOCIATESDOCUMENT('3susKPeqXoxNFFURy3WejU',$,'BMUK',$,(#31,#42,#53,#64,#75,#86),#106);
#108=IFCDOCUMENTREFERENCE($,'MB-01','MB',$,$);
#109=IFCRELASSOCIATESDOCUMENT('2fKjdQo9eDPgyHN2gtdWQq',$,'MB',$,(#31,#42,#53,#64,#75,#86),#108);
#110=IFCDOCUMENTREFERENCE('https://exempel.invalid/sb-01',$,'SB',$,$);
#111=IFCRELASSOCIATESDOCUMENT('3QIVj4GGy0Q9qx_$zCnuYB',$,'SB',$,(#31,#42,#53,#64,#75,#86),#110);
#112=IFCLIBRARYREFERENCE('https://exempel.invalid/projekt',$,'Databas',$,$,$);
#113=IFCRELASSOCIATESLIBRARY('0Jlv5kjBQgJ66huO9QQ9Ot',$,'Databas',$,(#31,#42,#53,#64,#75,#86),#112);
#114=IFCCLASSIFICATION('Trafikverket',$,$,'BATMAN',$,$,$);
#115=IFCCLASSIFICATIONREFERENCE($,$,'Konstruktionsdel',#114,$,$);
#116=IFCCLASSIFICATIONREFERENCE($,'1','Exempeldel st\X2\00F6\X0\d',#115,$,$);
#117=IFCRELASSOCIATESCLASSIFICATION('1fyuEcn7F0GjchsMuweEFJ',$,'Konstruktionsdel',$,(#31,#42),#116);
#118=IFCCLASSIFICATIONREFERENCE($,'2','Exempeldel bana',#115,$,$);
#119=IFCRELASSOCIATESCLASSIFICATION('2qOZmHy1i5xqMFDI8wtyNn',$,'Konstruktionsdel',$,(#53,#64,#75),#118);
#120=IFCCLASSIFICATIONREFERENCE($,'3','Exempeldel lager',#115,$,$);
#121=IFCRELASSOCIATESCLASSIFICATION('2tvlBMIqD3eIosvAx2ROA$',$,'Konstruktionsdel',$,(#86),#120);
#122=IFCCLASSIFICATIONREFERENCE($,$,'Konstruktionselement',#114,$,$);
#123=IFCCLASSIFICATIONREFERENCE($,'1.1','Exempelelement mur',#122,$,$);
#124=IFCRELASSOCIATESCLASSIFICATION('3ADFQTE3K8hI1ZBuKC2inc',$,'Konstruktionselement',$,(#31,#42),#123);
#125=IFCCLASSIFICATIONREFERENCE($,'2.1','Exempelelement platta',#122,$,$);
#126=IFCRELASSOCIATESCLASSIFICATION('3iETtMd85HX5WReDEJFhzN',$,'Konstruktionselement',$,(#53),#125);
#127=IFCCLASSIFICATIONREFERENCE($,'2.2','Exempelelement kantbalk',#122,$,$);
#128=IFCRELASSOCIATESCLASSIFICATION('3OB3Iw7P55RChU$22tAuLw',$,'Konstruktionselement',$,(#64,#75),#127);
#129=IFCCLASSIFICATIONREFERENCE($,'3.1','Exempelelement lager',#122,$,$);
#130=IFCRELASSOCIATESCLASSIFICATION('3rCctfR2fkpk0q0CCT3mpZ',$,'Konstruktionselement',$,(#86),#129);
#131=IFCORGANIZATION($,'Exempelkonsult AB',$,$,$);
#132=IFCACTOR('36KoUVIqwcYynBH0y$8IY6',$,'Exempelkonsult AB',$,$,#131);
#133=IFCACTORROLE(.SUPPLIER.,$,$);
#134=IFCRELASSIGNSTOACTOR('0AQa_O8k_g1WTGq$xo2YnZ',$,'Leverant\X2\00F6\X0\r',$,(#31,#42,#53,#64,#75,#86),$,#132,#133);
#135=IFCPERSON($,'Exempel','Anna',$,$,$,$,$);
#136=IFCACTOR('1b$qr5f5gN8C8tvI2nejDO',$,'Skapad av',$,$,#135);
#137=IFCACTORROLE(.USERDEFINED.,'Skapad av',$);
#138=IFCRELASSIGNSTOACTOR('04tI8c8VQWEX0R5nn9n_U0',$,'Skapad av',$,(#31,#42,#53,#64,#75),$,#136,#137);
#139=IFCPERSON($,'Exempel','Bo',$,$,$,$,$);
#140=IFCACTOR('21_x4MFRzHiRdqGPb2SOUQ',$,'Skapad av',$,$,#139);
#141=IFCACTORROLE(.USERDEFINED.,'Skapad av',$);
#142=IFCRELASSIGNSTOACTOR('0i08RkhZUI9uqFUNFB_oB1',$,'Skapad av',$,(#86),$,#140,#141);
#143=IFCAPPROVAL($,'Granskning',$,$,$,$,$,$,#139);
#144=IFCRELASSOCIATESAPPROVAL('2nD5c7IkdIPsNrDvwiVMsJ',$,'Granskning',$,(#31,#42,#53,#64,#75,#86),#143);
#145=IFCPERSON($,'d''Exempel','Cilla',$,$,$,$,$);
#146=IFCAPPROVAL($,'Godk\X2\00E4\X0\nnande',$,$,'Bygghandling',$,$,$,#145);
#147=IFCRELASSOCIATESAPPROVAL('1gbs1AXmdPn05zJn82wXMD',$,'Godk\X2\00E4\X0\nnande',$,(#31,#42,#53,#64,#75,#86),#146);
ENDSEC;
END-ISO-10303-21;
`;
    const IDS = String.raw`<?xml version="1.0" encoding="UTF-8"?>
<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd">
<info><title>De 19 uppgifterna på standardens egna platser</title><description>Exempel. Värdenas former är påhittade.</description></info>
<specifications>
<specification name="Projektnummer" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCPROJECT</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]{6}"/></xs:restriction></value></attribute></requirements></specification>
<specification name="Konstruktionsnummer" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCBRIDGE</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]+-[0-9]+-[0-9]+"/></xs:restriction></value></attribute></requirements></specification>
<specification name="Konstruktionsnummer: varje objekt hör till en bro" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><xs:restriction base="xs:string"><xs:enumeration value="IFCWALL"/><xs:enumeration value="IFCSLAB"/><xs:enumeration value="IFCBEAM"/><xs:enumeration value="IFCBEARING"/><xs:enumeration value="IFCCOLUMN"/><xs:enumeration value="IFCFOOTING"/><xs:enumeration value="IFCPILE"/><xs:enumeration value="IFCMEMBER"/><xs:enumeration value="IFCPLATE"/><xs:enumeration value="IFCRAILING"/></xs:restriction></name></entity></applicability><requirements><partOf cardinality="required"><entity><name><simpleValue>IFCBRIDGE</simpleValue></name></entity></partOf></requirements></specification>
<specification name="Ärendenummer och Ärendedatum" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCDOCUMENTINFORMATION</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Skrivelse</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>Identification</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>CreationTime</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]{4}-[0-9]{2}-[0-9]{2}(T.*)?"/></xs:restriction></value></attribute></requirements></specification>
<specification name="Ärende: skrivelsen är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESDOCUMENT</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Skrivelse</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingDocument</simpleValue></name></attribute></requirements></specification>
<specification name="Status och Godkänd av" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCAPPROVAL</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Godkännande</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>Status</simpleValue></name><value><xs:restriction base="xs:string"><xs:enumeration value="Förslagshandling"/><xs:enumeration value="Bygghandling"/><xs:enumeration value="Relationshandling"/></xs:restriction></value></attribute><attribute cardinality="required"><name><simpleValue>GivingApproval</simpleValue></name></attribute></requirements></specification>
<specification name="Godkännandet är knutet till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESAPPROVAL</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Godkännande</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingApproval</simpleValue></name></attribute></requirements></specification>
<specification name="Granskad av" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCAPPROVAL</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Granskning</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>GivingApproval</simpleValue></name></attribute></requirements></specification>
<specification name="Granskningen är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESAPPROVAL</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Granskning</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingApproval</simpleValue></name></attribute></requirements></specification>
<specification name="Datum och Rev" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCDOCUMENTINFORMATION</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Konstruktionsmodell</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>CreationTime</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]{4}-[0-9]{2}-[0-9]{2}(T.*)?"/></xs:restriction></value></attribute><attribute cardinality="required"><name><simpleValue>Revision</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="-|[A-Z]+"/></xs:restriction></value></attribute></requirements></specification>
<specification name="Rev-datum, när modellen har en revision" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCDOCUMENTINFORMATION</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Konstruktionsmodell</simpleValue></value></attribute><attribute><name><simpleValue>Revision</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="[A-Z]+"/></xs:restriction></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>LastRevisionTime</simpleValue></name><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]{4}-[0-9]{2}-[0-9]{2}(T.*)?"/></xs:restriction></value></attribute></requirements></specification>
<specification name="Utgåvan är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESDOCUMENT</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Konstruktionsmodell</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingDocument</simpleValue></name></attribute></requirements></specification>
<specification name="Brons huvuddel" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><xs:restriction base="xs:string"><xs:enumeration value="IFCWALL"/><xs:enumeration value="IFCSLAB"/><xs:enumeration value="IFCBEAM"/><xs:enumeration value="IFCBEARING"/><xs:enumeration value="IFCCOLUMN"/><xs:enumeration value="IFCFOOTING"/><xs:enumeration value="IFCPILE"/><xs:enumeration value="IFCMEMBER"/><xs:enumeration value="IFCPLATE"/><xs:enumeration value="IFCRAILING"/></xs:restriction></name></entity></applicability><requirements><partOf cardinality="required"><entity><name><simpleValue>IFCBRIDGEPART</simpleValue></name><predefinedType><xs:restriction base="xs:string"><xs:enumeration value="SUBSTRUCTURE"/><xs:enumeration value="SUPERSTRUCTURE"/></xs:restriction></predefinedType></entity></partOf></requirements></specification>
<specification name="Konstruktionsdel" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><xs:restriction base="xs:string"><xs:enumeration value="IFCWALL"/><xs:enumeration value="IFCSLAB"/><xs:enumeration value="IFCBEAM"/><xs:enumeration value="IFCBEARING"/><xs:enumeration value="IFCCOLUMN"/><xs:enumeration value="IFCFOOTING"/><xs:enumeration value="IFCPILE"/><xs:enumeration value="IFCMEMBER"/><xs:enumeration value="IFCPLATE"/><xs:enumeration value="IFCRAILING"/></xs:restriction></name></entity></applicability><requirements><classification cardinality="required"><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]+"/></xs:restriction></value><system><simpleValue>BATMAN</simpleValue></system></classification></requirements></specification>
<specification name="Konstruktionselement" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><xs:restriction base="xs:string"><xs:enumeration value="IFCWALL"/><xs:enumeration value="IFCSLAB"/><xs:enumeration value="IFCBEAM"/><xs:enumeration value="IFCBEARING"/><xs:enumeration value="IFCCOLUMN"/><xs:enumeration value="IFCFOOTING"/><xs:enumeration value="IFCPILE"/><xs:enumeration value="IFCMEMBER"/><xs:enumeration value="IFCPLATE"/><xs:enumeration value="IFCRAILING"/></xs:restriction></name></entity></applicability><requirements><classification cardinality="required"><value><xs:restriction base="xs:string"><xs:pattern value="[0-9]+\.[0-9]+"/></xs:restriction></value><system><simpleValue>BATMAN</simpleValue></system></classification></requirements></specification>
<specification name="BMUK" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCDOCUMENTREFERENCE</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>BMUK</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><xs:restriction base="xs:string"><xs:enumeration value="Identification"/><xs:enumeration value="Location"/></xs:restriction></name></attribute></requirements></specification>
<specification name="MB" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCDOCUMENTREFERENCE</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>MB</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><xs:restriction base="xs:string"><xs:enumeration value="Identification"/><xs:enumeration value="Location"/></xs:restriction></name></attribute></requirements></specification>
<specification name="SB" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCDOCUMENTREFERENCE</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>SB</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><xs:restriction base="xs:string"><xs:enumeration value="Identification"/><xs:enumeration value="Location"/></xs:restriction></name></attribute></requirements></specification>
<specification name="BMUK är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESDOCUMENT</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>BMUK</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingDocument</simpleValue></name></attribute></requirements></specification>
<specification name="MB är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESDOCUMENT</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>MB</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingDocument</simpleValue></name></attribute></requirements></specification>
<specification name="SB är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESDOCUMENT</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>SB</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingDocument</simpleValue></name></attribute></requirements></specification>
<specification name="Databas" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCLIBRARYREFERENCE</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Databas</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>Location</simpleValue></name></attribute></requirements></specification>
<specification name="Databasen är knuten till objekt" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSOCIATESLIBRARY</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Databas</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingLibrary</simpleValue></name></attribute></requirements></specification>
<specification name="Leverantör" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSIGNSTOACTOR</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Leverantör</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingActor</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>ActingRole</simpleValue></name></attribute></requirements></specification>
<specification name="Leverantör: organisationen har ett namn" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCORGANIZATION</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification>
<specification name="Skapad av" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCRELASSIGNSTOACTOR</simpleValue></name></entity><attribute><name><simpleValue>Name</simpleValue></name><value><simpleValue>Skapad av</simpleValue></value></attribute></applicability><requirements><attribute cardinality="required"><name><simpleValue>RelatedObjects</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>RelatingActor</simpleValue></name></attribute><attribute cardinality="required"><name><simpleValue>ActingRole</simpleValue></name></attribute></requirements></specification>
<specification name="Skapad, granskad och godkänd av: personen har ett namn" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCPERSON</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>FamilyName</simpleValue></name></attribute></requirements></specification>
</specifications>
</ids>
`;
    /** What is broken, the lines that are changed (null: gone), and the specifications that fail. @type {Array<[string, Array<[number, string|null]>, string[]]>} */
    const CASES = [
      ["Projektnummer: saknas", [[10, "#10=IFCPROJECT('0Bro000000000000000001',$,$,$,$,'V\\X2\\00E4\\X0\\g 999, bro \\X2\\00F6\\X0\\ver Exempel\\X2\\00E5\\X0\\n',$,(#3),#9);"]], ["Projektnummer"]],
      ["Konstruktionsnummer: saknas", [[18, "#18=IFCBRIDGE('0Bro000000000000000003',$,$,$,$,#17,$,'Bro \\X2\\00F6\\X0\\ver Exempel\\X2\\00E5\\X0\\n',.ELEMENT.,.GIRDER.);"]], ["Konstruktionsnummer"]],
      ["Ärendenummer: tomt", [[100, "#100=IFCDOCUMENTINFORMATION('','Skrivelse',$,$,$,$,$,$,$,$,'2026-10-01T00:00:00',$,$,$,$,$,$);"]], ["Ärendenummer och Ärendedatum"]],
      ["Ärendedatum: saknas", [[100, "#100=IFCDOCUMENTINFORMATION('TRVAT 2026/0000','Skrivelse',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);"]], ["Ärendenummer och Ärendedatum"]],
      ["Status: saknas", [[146, "#146=IFCAPPROVAL($,'Godk\\X2\\00E4\\X0\\nnande',$,$,$,$,$,$,#145);"]], ["Status och Godkänd av"]],
      ["Status: fel ord", [[146, "#146=IFCAPPROVAL($,'Godk\\X2\\00E4\\X0\\nnande',$,$,'Klar',$,$,$,#145);"]], ["Status och Godkänd av"]],
      ["Datum: saknas", [[102, "#102=IFCDOCUMENTINFORMATION('Exempelbron K','Konstruktionsmodell',$,$,$,$,$,'A',$,$,$,'2026-12-01T00:00:00',$,$,$,$,$);"]], ["Datum och Rev"]],
      ["Rev: saknas", [[102, "#102=IFCDOCUMENTINFORMATION('Exempelbron K','Konstruktionsmodell',$,$,$,$,$,$,$,$,'2026-11-02T00:00:00','2026-12-01T00:00:00',$,$,$,$,$);"]], ["Datum och Rev"]],
      ["Rev-datum: saknas", [[102, "#102=IFCDOCUMENTINFORMATION('Exempelbron K','Konstruktionsmodell',$,$,$,$,$,'A',$,$,'2026-11-02T00:00:00',$,$,$,$,$,$);"]], ["Rev-datum, när modellen har en revision"]],
      ["Brons huvuddel: ett objekt utan del", [[93, "#93=IFCRELCONTAINEDINSPATIALSTRUCTURE('0mey9BQrbZZtNFIIO5E7T5',$,$,$,(#31,#42),#91);"]], ["Konstruktionsnummer: varje objekt hör till en bro", "Brons huvuddel"]],
      ["Konstruktionsdel: ett objekt utan kod", [[121, null]], ["Konstruktionsdel"]],
      ["Konstruktionselement: ett objekt utan kod", [[130, null]], ["Konstruktionselement"]],
      ["BMUK: saknas", [[106, null], [107, null]], ["BMUK", "BMUK är knuten till objekt"]],
      ["MB: saknas", [[108, null], [109, null]], ["MB", "MB är knuten till objekt"]],
      ["SB: utan adress", [[110, "#110=IFCDOCUMENTREFERENCE($,$,'SB',$,$);"]], ["SB"]],
      ["Databas: saknas", [[112, null], [113, null]], ["Databas", "Databasen är knuten till objekt"]],
      ["Leverantör: saknas", [[134, null]], ["Leverantör"]],
      ["Skapad av: saknas", [[138, null], [142, null]], ["Skapad av"]],
      ["Granskad av: person saknas", [[143, "#143=IFCAPPROVAL($,'Granskning',$,$,$,$,$,$,$);"]], ["Granskad av"]],
      ["Godkänd av: person saknas", [[146, "#146=IFCAPPROVAL($,'Godk\\X2\\00E4\\X0\\nnande',$,$,'Bygghandling',$,$,$,$);"]], ["Status och Godkänd av"]],
      ["KOPPLING: skrivelsen knuten till fem av sex objekt", [[101, "#101=IFCRELASSOCIATESDOCUMENT('0ngrQH5HJnNimFANvtQoKW',$,'Skrivelse',$,(#31,#42,#53,#64,#75),#100);"]], []],
      ["KOPPLING: lagret utan utgåva (Datum, Rev)", [[104, null], [105, null]], []],
      ["KOPPLING: skrivelsens relation pekar på fel handling", [[101, "#101=IFCRELASSOCIATESDOCUMENT('0ngrQH5HJnNimFANvtQoKW',$,'Skrivelse',$,(#31,#42,#53,#64,#75,#86),#102);"]], []],
      ["KOPPLING: skrivelsen inte knuten alls", [[101, null]], ["Ärende: skrivelsen är knuten till objekt"]],
    ];
    /** The bridge with a case's lines. @param {Array<[number, string|null]>} edits */
    const broken = (edits) => { const by = new Map(edits); return IFC.split('\n').flatMap((l) => { const id = Number((/^#(\d+)=/.exec(l) || [])[1]); const to = by.get(id); return !by.has(id) ? [l] : to ? [to] : []; }).join('\n'); };
    return { IFC, IDS, CASES, broken };
  });
})();
