// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How IFC writes its classes' names (P-1703). A STEP file has them in capitals only; the capitals and small letters come from the schemas
 * the app carries (IFC2X3, IFC4 and IFC 4.3), never from a guess. Models read before 2026-12-23 hold guessed names, some of them wrong
 * (IfcSpaceHeatEr), and so may what a person has saved about them: filters, colours, views, recipes, notebooks. Both are put right as
 * they are read, here and nowhere else: a dataset's file when it is opened (engines/sqlite), which leaves it unchanged until it is next
 * saved, and what the browser keeps when it is fetched (platform/storage/idb).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Also the first lines of the STEP reader's worker (source()), so it uses nothing outside itself. */
  function dataspatiumIfcNames() {
    // The three schemas' classes without Ifc, written by tools/ifc_names.py from vendor/ifc-lite-validate; do not edit them by hand.
    // <names>
    var NAMES = '2DCompositeCurve ActionRequest Actor ActorRole Actuator ActuatorType Address AdvancedBrep AdvancedBrepWithVoids '
      + 'AdvancedFace AirTerminal AirTerminalBox AirTerminalBoxType AirTerminalType AirToAirHeatRecovery AirToAirHeatRecoveryType '
      + 'Alarm AlarmType Alignment AlignmentCant AlignmentCantSegment AlignmentHorizontal AlignmentHorizontalSegment '
      + 'AlignmentParameterSegment AlignmentSegment AlignmentVertical AlignmentVerticalSegment AngularDimension Annotation '
      + 'AnnotationCurveOccurrence AnnotationFillArea AnnotationFillAreaOccurrence AnnotationOccurrence AnnotationSurface '
      + 'AnnotationSurfaceOccurrence AnnotationSymbolOccurrence AnnotationTextOccurrence Application AppliedValue '
      + 'AppliedValueRelationship Approval ApprovalActorRelationship ApprovalPropertyRelationship ApprovalRelationship '
      + 'ArbitraryClosedProfileDef ArbitraryOpenProfileDef ArbitraryProfileDefWithVoids Asset AsymmetricIShapeProfileDef '
      + 'AudioVisualAppliance AudioVisualApplianceType Axis1Placement Axis2Placement2D Axis2Placement3D Axis2PlacementLinear '
      + 'BSplineCurve BSplineCurveWithKnots BSplineSurface BSplineSurfaceWithKnots Beam BeamStandardCase BeamType Bearing '
      + 'BearingType BezierCurve BlobTexture Block Boiler BoilerType BooleanClippingResult BooleanResult Borehole '
      + 'BoundaryCondition BoundaryCurve BoundaryEdgeCondition BoundaryFaceCondition BoundaryNodeCondition '
      + 'BoundaryNodeConditionWarping BoundedCurve BoundedSurface BoundingBox BoxedHalfSpace Bridge BridgePart Building '
      + 'BuildingElement BuildingElementComponent BuildingElementPart BuildingElementPartType BuildingElementProxy '
      + 'BuildingElementProxyType BuildingElementType BuildingStorey BuildingSystem BuiltElement BuiltElementType BuiltSystem '
      + 'Burner BurnerType CShapeProfileDef CableCarrierFitting CableCarrierFittingType CableCarrierSegment '
      + 'CableCarrierSegmentType CableFitting CableFittingType CableSegment CableSegmentType CaissonFoundation '
      + 'CaissonFoundationType CalendarDate CartesianPoint CartesianPointList CartesianPointList2D CartesianPointList3D '
      + 'CartesianTransformationOperator CartesianTransformationOperator2D CartesianTransformationOperator2DnonUniform '
      + 'CartesianTransformationOperator3D CartesianTransformationOperator3DnonUniform CenterLineProfileDef ChamferEdgeFeature '
      + 'Chiller ChillerType Chimney ChimneyType Circle CircleHollowProfileDef CircleProfileDef CivilElement CivilElementType '
      + 'Classification ClassificationItem ClassificationItemRelationship ClassificationNotation ClassificationNotationFacet '
      + 'ClassificationReference ClosedShell Clothoid Coil CoilType ColourRgb ColourRgbList ColourSpecification Column '
      + 'ColumnStandardCase ColumnType CommunicationsAppliance CommunicationsApplianceType ComplexProperty '
      + 'ComplexPropertyTemplate CompositeCurve CompositeCurveOnSurface CompositeCurveSegment CompositeProfileDef Compressor '
      + 'CompressorType Condenser CondenserType Condition ConditionCriterion Conic ConnectedFaceSet ConnectionCurveGeometry '
      + 'ConnectionGeometry ConnectionPointEccentricity ConnectionPointGeometry ConnectionPortGeometry ConnectionSurfaceGeometry '
      + 'ConnectionVolumeGeometry Constraint ConstraintAggregationRelationship ConstraintClassificationRelationship '
      + 'ConstraintRelationship ConstructionEquipmentResource ConstructionEquipmentResourceType ConstructionMaterialResource '
      + 'ConstructionMaterialResourceType ConstructionProductResource ConstructionProductResourceType ConstructionResource '
      + 'ConstructionResourceType Context ContextDependentUnit Control Controller ControllerType ConversionBasedUnit '
      + 'ConversionBasedUnitWithOffset ConveyorSegment ConveyorSegmentType CooledBeam CooledBeamType CoolingTower '
      + 'CoolingTowerType CoordinateOperation CoordinateReferenceSystem CoordinatedUniversalTimeOffset CosineSpiral CostItem '
      + 'CostSchedule CostValue Course CourseType Covering CoveringType CraneRailAShapeProfileDef CraneRailFShapeProfileDef '
      + 'CrewResource CrewResourceType CsgPrimitive3D CsgSolid CurrencyRelationship CurtainWall CurtainWallType Curve '
      + 'CurveBoundedPlane CurveBoundedSurface CurveSegment CurveStyle CurveStyleFont CurveStyleFontAndScaling '
      + 'CurveStyleFontPattern CylindricalSurface Damper DamperType DateAndTime DeepFoundation DeepFoundationType DefinedSymbol '
      + 'DerivedProfileDef DerivedUnit DerivedUnitElement DiameterDimension DimensionCalloutRelationship DimensionCurve '
      + 'DimensionCurveDirectedCallout DimensionCurveTerminator DimensionPair DimensionalExponents Direction '
      + 'DirectrixCurveSweptAreaSolid DirectrixDerivedReferenceSweptAreaSolid DiscreteAccessory DiscreteAccessoryType '
      + 'DistributionBoard DistributionBoardType DistributionChamberElement DistributionChamberElementType DistributionCircuit '
      + 'DistributionControlElement DistributionControlElementType DistributionElement DistributionElementType '
      + 'DistributionFlowElement DistributionFlowElementType DistributionPort DistributionSystem DocumentElectronicFormat '
      + 'DocumentInformation DocumentInformationRelationship DocumentReference Door DoorLiningProperties DoorPanelProperties '
      + 'DoorStandardCase DoorStyle DoorType DraughtingCallout DraughtingCalloutRelationship DraughtingPreDefinedColour '
      + 'DraughtingPreDefinedCurveFont DraughtingPreDefinedTextFont DuctFitting DuctFittingType DuctSegment DuctSegmentType '
      + 'DuctSilencer DuctSilencerType EarthworksCut EarthworksElement EarthworksFill Edge EdgeCurve EdgeFeature EdgeLoop '
      + 'ElectricAppliance ElectricApplianceType ElectricDistributionBoard ElectricDistributionBoardType '
      + 'ElectricDistributionPoint ElectricFlowStorageDevice ElectricFlowStorageDeviceType ElectricFlowTreatmentDevice '
      + 'ElectricFlowTreatmentDeviceType ElectricGenerator ElectricGeneratorType ElectricHeaterType ElectricMotor '
      + 'ElectricMotorType ElectricTimeControl ElectricTimeControlType ElectricalBaseProperties ElectricalCircuit '
      + 'ElectricalElement Element ElementAssembly ElementAssemblyType ElementComponent ElementComponentType ElementQuantity '
      + 'ElementType ElementarySurface Ellipse EllipseProfileDef EnergyConversionDevice EnergyConversionDeviceType '
      + 'EnergyProperties Engine EngineType EnvironmentalImpactValue EquipmentElement EquipmentStandard EvaporativeCooler '
      + 'EvaporativeCoolerType Evaporator EvaporatorType Event EventTime EventType ExtendedMaterialProperties ExtendedProperties '
      + 'ExternalInformation ExternalReference ExternalReferenceRelationship ExternalSpatialElement '
      + 'ExternalSpatialStructureElement ExternallyDefinedHatchStyle ExternallyDefinedSurfaceStyle ExternallyDefinedSymbol '
      + 'ExternallyDefinedTextFont ExtrudedAreaSolid ExtrudedAreaSolidTapered Face FaceBasedSurfaceModel FaceBound FaceOuterBound '
      + 'FaceSurface FacetedBrep FacetedBrepWithVoids Facility FacilityPart FacilityPartCommon FailureConnectionCondition Fan '
      + 'FanType Fastener FastenerType FeatureElement FeatureElementAddition FeatureElementSubtraction FillAreaStyle '
      + 'FillAreaStyleHatching FillAreaStyleTileSymbolWithStyle FillAreaStyleTiles Filter FilterType FireSuppressionTerminal '
      + 'FireSuppressionTerminalType FixedReferenceSweptAreaSolid FlowController FlowControllerType FlowFitting FlowFittingType '
      + 'FlowInstrument FlowInstrumentType FlowMeter FlowMeterType FlowMovingDevice FlowMovingDeviceType FlowSegment '
      + 'FlowSegmentType FlowStorageDevice FlowStorageDeviceType FlowTerminal FlowTerminalType FlowTreatmentDevice '
      + 'FlowTreatmentDeviceType FluidFlowProperties Footing FootingType FuelProperties FurnishingElement FurnishingElementType '
      + 'Furniture FurnitureStandard FurnitureType GasTerminalType GeneralMaterialProperties GeneralProfileProperties '
      + 'GeographicCRS GeographicElement GeographicElementType GeometricCurveSet GeometricRepresentationContext '
      + 'GeometricRepresentationItem GeometricRepresentationSubContext GeometricSet Geomodel Geoslice GeotechnicalAssembly '
      + 'GeotechnicalElement GeotechnicalStratum GradientCurve Grid GridAxis GridPlacement Group HalfSpaceSolid HeatExchanger '
      + 'HeatExchangerType Humidifier HumidifierType HygroscopicMaterialProperties IShapeProfileDef ImageTexture '
      + 'ImpactProtectionDevice ImpactProtectionDeviceType IndexedColourMap IndexedPolyCurve IndexedPolygonalFace '
      + 'IndexedPolygonalFaceWithVoids IndexedPolygonalTextureMap IndexedTextureMap IndexedTriangleTextureMap Interceptor '
      + 'InterceptorType IntersectionCurve Inventory IrregularTimeSeries IrregularTimeSeriesValue JunctionBox JunctionBoxType '
      + 'Kerb KerbType LShapeProfileDef LaborResource LaborResourceType LagTime Lamp LampType LibraryInformation LibraryReference '
      + 'LightDistributionData LightFixture LightFixtureType LightIntensityDistribution LightSource LightSourceAmbient '
      + 'LightSourceDirectional LightSourceGoniometric LightSourcePositional LightSourceSpot Line LinearDimension LinearElement '
      + 'LinearPlacement LinearPositioningElement LiquidTerminal LiquidTerminalType LocalPlacement LocalTime Loop '
      + 'ManifoldSolidBrep MapConversion MapConversionScaled MappedItem MarineFacility MarinePart Material '
      + 'MaterialClassificationRelationship MaterialConstituent MaterialConstituentSet MaterialDefinition '
      + 'MaterialDefinitionRepresentation MaterialLayer MaterialLayerSet MaterialLayerSetUsage MaterialLayerWithOffsets '
      + 'MaterialList MaterialProfile MaterialProfileSet MaterialProfileSetUsage MaterialProfileSetUsageTapering '
      + 'MaterialProfileWithOffsets MaterialProperties MaterialRelationship MaterialUsageDefinition MeasureWithUnit '
      + 'MechanicalConcreteMaterialProperties MechanicalFastener MechanicalFastenerType MechanicalMaterialProperties '
      + 'MechanicalSteelMaterialProperties MedicalDevice MedicalDeviceType Member MemberStandardCase MemberType Metric '
      + 'MirroredProfileDef MobileTelecommunicationsAppliance MobileTelecommunicationsApplianceType MonetaryUnit MooringDevice '
      + 'MooringDeviceType MotorConnection MotorConnectionType Move NamedUnit NavigationElement NavigationElementType Object '
      + 'ObjectDefinition ObjectPlacement Objective Occupant OffsetCurve OffsetCurve2D OffsetCurve3D OffsetCurveByDistances '
      + 'OneDirectionRepeatFactor OpenCrossProfileDef OpenShell OpeningElement OpeningStandardCase OpticalMaterialProperties '
      + 'OrderAction Organization OrganizationRelationship OrientedEdge OuterBoundaryCurve Outlet OutletType OwnerHistory '
      + 'ParameterizedProfileDef Path Pavement PavementType Pcurve PerformanceHistory PermeableCoveringProperties Permit Person '
      + 'PersonAndOrganization PhysicalComplexQuantity PhysicalQuantity PhysicalSimpleQuantity Pile PileType PipeFitting '
      + 'PipeFittingType PipeSegment PipeSegmentType PixelTexture Placement PlanarBox PlanarExtent Plane Plate PlateStandardCase '
      + 'PlateType Point PointByDistanceExpression PointOnCurve PointOnSurface PolyLoop PolygonalBoundedHalfSpace '
      + 'PolygonalFaceSet Polyline PolynomialCurve Port PositioningElement PostalAddress PreDefinedColour PreDefinedCurveFont '
      + 'PreDefinedDimensionSymbol PreDefinedItem PreDefinedPointMarkerSymbol PreDefinedProperties PreDefinedPropertySet '
      + 'PreDefinedSymbol PreDefinedTerminatorSymbol PreDefinedTextFont PresentationItem PresentationLayerAssignment '
      + 'PresentationLayerWithStyle PresentationStyle PresentationStyleAssignment Procedure ProcedureType Process Product '
      + 'ProductDefinitionShape ProductRepresentation ProductsOfCombustionProperties ProfileDef ProfileProperties Project '
      + 'ProjectLibrary ProjectOrder ProjectOrderRecord ProjectedCRS ProjectionCurve ProjectionElement Property '
      + 'PropertyAbstraction PropertyBoundedValue PropertyConstraintRelationship PropertyDefinition '
      + 'PropertyDependencyRelationship PropertyEnumeratedValue PropertyEnumeration PropertyListValue PropertyReferenceValue '
      + 'PropertySet PropertySetDefinition PropertySetTemplate PropertySingleValue PropertyTableValue PropertyTemplate '
      + 'PropertyTemplateDefinition ProtectiveDevice ProtectiveDeviceTrippingUnit ProtectiveDeviceTrippingUnitType '
      + 'ProtectiveDeviceType Proxy Pump PumpType QuantityArea QuantityCount QuantityLength QuantityNumber QuantitySet '
      + 'QuantityTime QuantityVolume QuantityWeight RadiusDimension Rail RailType Railing RailingType Railway RailwayPart Ramp '
      + 'RampFlight RampFlightType RampType RationalBSplineCurveWithKnots RationalBSplineSurfaceWithKnots RationalBezierCurve '
      + 'RectangleHollowProfileDef RectangleProfileDef RectangularPyramid RectangularTrimmedSurface RecurrencePattern Reference '
      + 'ReferencesValueDocument Referent RegularTimeSeries ReinforcedSoil ReinforcementBarProperties '
      + 'ReinforcementDefinitionProperties ReinforcingBar ReinforcingBarType ReinforcingElement ReinforcingElementType '
      + 'ReinforcingMesh ReinforcingMeshType RelAdheresToElement RelAggregates RelAssigns RelAssignsTasks RelAssignsToActor '
      + 'RelAssignsToControl RelAssignsToGroup RelAssignsToGroupByFactor RelAssignsToProcess RelAssignsToProduct '
      + 'RelAssignsToProjectOrder RelAssignsToResource RelAssociates RelAssociatesAppliedValue RelAssociatesApproval '
      + 'RelAssociatesClassification RelAssociatesConstraint RelAssociatesDocument RelAssociatesLibrary RelAssociatesMaterial '
      + 'RelAssociatesProfileDef RelAssociatesProfileProperties RelConnects RelConnectsElements RelConnectsPathElements '
      + 'RelConnectsPortToElement RelConnectsPorts RelConnectsStructuralActivity RelConnectsStructuralElement '
      + 'RelConnectsStructuralMember RelConnectsWithEccentricity RelConnectsWithRealizingElements RelContainedInSpatialStructure '
      + 'RelCoversBldgElements RelCoversSpaces RelDeclares RelDecomposes RelDefines RelDefinesByObject RelDefinesByProperties '
      + 'RelDefinesByTemplate RelDefinesByType RelFillsElement RelFlowControlElements RelInteractionRequirements '
      + 'RelInterferesElements RelNests RelOccupiesSpaces RelOverridesProperties RelPositions RelProjectsElement '
      + 'RelReferencedInSpatialStructure RelSchedulesCostItems RelSequence RelServicesBuildings RelSpaceBoundary '
      + 'RelSpaceBoundary1stLevel RelSpaceBoundary2ndLevel RelVoidsElement Relationship Relaxation '
      + 'ReparametrisedCompositeCurveSegment Representation RepresentationContext RepresentationItem RepresentationMap Resource '
      + 'ResourceApprovalRelationship ResourceConstraintRelationship ResourceLevelRelationship ResourceTime RevolvedAreaSolid '
      + 'RevolvedAreaSolidTapered RibPlateProfileProperties RightCircularCone RightCircularCylinder RigidOperation Road RoadPart '
      + 'Roof RoofType Root RoundedEdgeFeature RoundedRectangleProfileDef SIUnit SanitaryTerminal SanitaryTerminalType '
      + 'ScheduleTimeControl SchedulingTime SeamCurve SecondOrderPolynomialSpiral SectionProperties '
      + 'SectionReinforcementProperties SectionedSolid SectionedSolidHorizontal SectionedSpine SectionedSurface Segment '
      + 'SegmentedReferenceCurve Sensor SensorType ServiceLife ServiceLifeFactor SeventhOrderPolynomialSpiral ShadingDevice '
      + 'ShadingDeviceType ShapeAspect ShapeModel ShapeRepresentation ShellBasedSurfaceModel Sign SignType Signal SignalType '
      + 'SimpleProperty SimplePropertyTemplate SineSpiral Site Slab SlabElementedCase SlabStandardCase SlabType '
      + 'SlippageConnectionCondition SolarDevice SolarDeviceType SolidModel SoundProperties SoundValue Space SpaceHeater '
      + 'SpaceHeaterType SpaceProgram SpaceThermalLoadProperties SpaceType SpatialElement SpatialElementType '
      + 'SpatialStructureElement SpatialStructureElementType SpatialZone SpatialZoneType Sphere SphericalSurface Spiral '
      + 'StackTerminal StackTerminalType Stair StairFlight StairFlightType StairType StructuralAction StructuralActivity '
      + 'StructuralAnalysisModel StructuralConnection StructuralConnectionCondition StructuralCurveAction '
      + 'StructuralCurveConnection StructuralCurveMember StructuralCurveMemberVarying StructuralCurveReaction StructuralItem '
      + 'StructuralLinearAction StructuralLinearActionVarying StructuralLoad StructuralLoadCase StructuralLoadConfiguration '
      + 'StructuralLoadGroup StructuralLoadLinearForce StructuralLoadOrResult StructuralLoadPlanarForce '
      + 'StructuralLoadSingleDisplacement StructuralLoadSingleDisplacementDistortion StructuralLoadSingleForce '
      + 'StructuralLoadSingleForceWarping StructuralLoadStatic StructuralLoadTemperature StructuralMember StructuralPlanarAction '
      + 'StructuralPlanarActionVarying StructuralPointAction StructuralPointConnection StructuralPointReaction '
      + 'StructuralProfileProperties StructuralReaction StructuralResultGroup StructuralSteelProfileProperties '
      + 'StructuralSurfaceAction StructuralSurfaceConnection StructuralSurfaceMember StructuralSurfaceMemberVarying '
      + 'StructuralSurfaceReaction StructuredDimensionCallout StyleModel StyledItem StyledRepresentation SubContractResource '
      + 'SubContractResourceType Subedge Surface SurfaceCurve SurfaceCurveSweptAreaSolid SurfaceFeature SurfaceOfLinearExtrusion '
      + 'SurfaceOfRevolution SurfaceReinforcementArea SurfaceStyle SurfaceStyleLighting SurfaceStyleRefraction '
      + 'SurfaceStyleRendering SurfaceStyleShading SurfaceStyleWithTextures SurfaceTexture SweptAreaSolid SweptDiskSolid '
      + 'SweptDiskSolidPolygonal SweptSurface SwitchingDevice SwitchingDeviceType SymbolStyle System SystemFurnitureElement '
      + 'SystemFurnitureElementType TShapeProfileDef Table TableColumn TableRow Tank TankType Task TaskTime TaskTimeRecurring '
      + 'TaskType TelecomAddress Tendon TendonAnchor TendonAnchorType TendonConduit TendonConduitType TendonType TerminatorSymbol '
      + 'TessellatedFaceSet TessellatedItem TextLiteral TextLiteralWithExtent TextStyle TextStyleFontModel '
      + 'TextStyleForDefinedFont TextStyleTextModel TextStyleWithBoxCharacteristics TextureCoordinate TextureCoordinateGenerator '
      + 'TextureCoordinateIndices TextureCoordinateIndicesWithVoids TextureMap TextureVertex TextureVertexList '
      + 'ThermalMaterialProperties ThirdOrderPolynomialSpiral TimePeriod TimeSeries TimeSeriesReferenceRelationship '
      + 'TimeSeriesSchedule TimeSeriesValue TopologicalRepresentationItem TopologyRepresentation ToroidalSurface TrackElement '
      + 'TrackElementType Transformer TransformerType TransportElement TransportElementType TransportationDevice '
      + 'TransportationDeviceType TrapeziumProfileDef TriangulatedFaceSet TriangulatedIrregularNetwork TrimmedCurve TubeBundle '
      + 'TubeBundleType TwoDirectionRepeatFactor TypeObject TypeProcess TypeProduct TypeResource UShapeProfileDef UnitAssignment '
      + 'UnitaryControlElement UnitaryControlElementType UnitaryEquipment UnitaryEquipmentType Valve ValveType Vector Vehicle '
      + 'VehicleType Vertex VertexBasedTextureMap VertexLoop VertexPoint VibrationDamper VibrationDamperType VibrationIsolator '
      + 'VibrationIsolatorType VirtualElement VirtualGridIntersection VoidingFeature Wall WallElementedCase WallStandardCase '
      + 'WallType WasteTerminal WasteTerminalType WaterProperties WellKnownText Window WindowLiningProperties '
      + 'WindowPanelProperties WindowStandardCase WindowStyle WindowType WorkCalendar WorkControl WorkPlan WorkSchedule WorkTime '
      + 'ZShapeProfileDef Zone';
    // </names>
    var by = new Map(NAMES.split(' ').map(function (n) { return ['IFC' + n.toUpperCase(), 'Ifc' + n]; }));
    return {
      /** The name of a class given in any letters, or '' when no schema has it. @param {any} name @returns {string} */
      of: function (name) { return by.get(String(name).toUpperCase()) || ''; },
      /** A text with the class names in it as IFC writes them; those in capitals are STEP's and stay. @param {string} text @returns {string} */
      right: function (text) {
        return text.indexOf('Ifc') < 0 ? text : text.replace(/\bIfc[A-Za-z0-9]+\b/g, function (m) { return by.get(m.toUpperCase()) || m; });
      },
    };
  }

  D.define('data/ifc-names', [], () => {
    const names = dataspatiumIfcNames();
    /** Tables beside data whose texts are the model's own or a person's words, and not the app's names of classes. */
    const LEFT = new Set(['_files', '_properties', '_quantities', '_comments', '_opinions', '_changes', '_large', '_layers', '_edges', '_layout']);
    /** The mark in _meta that a file's names are right, so that they are looked through once. */
    const MARK = 'ifcNames';
    const quoted = (/** @type {any} */ x) => '"' + String(x).replace(/"/g, '""') + '"';

    /** What the browser kept, with the names put right in its texts and keys; the value itself is changed. @template T @param {T} value @returns {T} */
    function rightIn(value) {
      if (typeof value === 'string') return /** @type {any} */ (names.right(value));
      if (!value || typeof value !== 'object') return value;
      const o = /** @type {any} */ (value);
      if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { const v = o[i]; if (typeof v === 'string' || (v && typeof v === 'object')) o[i] = rightIn(v); } return value; }
      if (Object.getPrototypeOf(o) !== Object.prototype) return value;  // bytes, dates, maps
      let moved = false;
      for (const key of Object.keys(o)) { o[key] = rightIn(o[key]); if (key.startsWith('Ifc') && names.right(key) !== key) moved = true; }
      if (moved) { const all = Object.entries(o); for (const [key] of all) delete o[key]; for (const [key, v] of all) { const to = names.right(key); if (to === key || !(to in o)) o[to] = v; } }
      return value;
    }

    /**
     * Put the names right in an opened model's tables. Only the opened copy is changed, so the dataset is as it was, with its time and its
     * undo; the next save writes them. @param {{exec: Function, run: Function}} engine
     */
    async function heal(engine) {
      const rows = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const tables = (await rows("select name from sqlite_master where type = 'table'")).map((/** @type {any[]} */ r) => String(r[0]));
      if (!tables.includes('_meta') || !tables.includes('_entities') || (await rows(`select 1 from _meta where key = '${MARK}'`)).length) return;
      for (const table of tables.filter((x) => x === 'data' || (x.startsWith('_') && !LEFT.has(x)))) {
        const columns = (await rows(`pragma table_info(${quoted(table)})`)).filter((/** @type {any[]} */ c) => /text/i.test(String(c[2]))).map((/** @type {any[]} */ c) => String(c[1])).filter((/** @type {string} */ c) => (table !== 'data' && table !== '_entities') || c === 'typ');
        for (const c of columns) {
          const wrong = (await rows(`select distinct ${quoted(c)} from ${quoted(table)} where ${quoted(c)} glob '*Ifc*'`)).map((/** @type {any[]} */ r) => r[0]).filter((/** @type {any} */ v) => typeof v === 'string' && names.right(v) !== v);
          for (const v of wrong) await engine.run(`update ${quoted(table)} set ${quoted(c)} = ? where ${quoted(c)} = ?`, [names.right(v), v]);
        }
      }
      await mark(engine);
    }
    /** Say in a model's file that its names are right. @param {{run: Function}} engine */
    const mark = (engine) => engine.run('insert or replace into _meta (key, value) values (?, ?)', [MARK, '1']);

    return { of: names.of, right: names.right, rightIn, heal, mark, source: () => 'var dataspatiumIfcNames = (' + dataspatiumIfcNames.toString() + ')();\n' };
  });
})();
