/**
 * Comprehensive TypeScript types for the MEDNEXUS Anatomy Studio.
 *
 * Covers body-system metadata, hierarchical anatomical structures,
 * 3D view state, asset licensing metadata, pain-location tracking,
 * and UI navigation.
 */

/** Union of every human body system the studio visualizes. */
export type AnatomySystem =
  | 'skeletal'
  | 'muscular'
  | 'nervous'
  | 'cardiovascular'
  | 'respiratory'
  | 'digestive'
  | 'endocrine'
  | 'urinary'
  | 'reproductive'
  | 'lymphatic'
  | 'integumentary';

/** Scalable biological hierarchy levels supported by MEDNEXUS. */
export type AnatomicalHierarchyLevel =
  | 'body'
  | 'system'
  | 'organ'
  | 'structure'
  | 'tissue'
  | 'cell'
  | 'molecular';

/** Audience perspective for educational vs clinical depth. */
export type AudienceMode = 'public' | 'professional';

/** Display-level metadata for a single body system. */
export interface AnatomySystemInfo {
  id: AnatomySystem;
  name: string;
  description: string;
  color: string;
  icon: string;
  structureCount: number;
}

/** Reference to a 3D mesh or glTF node for future Z-Anatomy / BodyParts3D integration. */
export interface GeometryReference {
  source: 'procedural-prototype' | 'z-anatomy' | 'bodyparts3d' | 'custom-glb';
  glbUrl?: string;
  nodeName?: string;
  terminologiaAnatomicaId?: string;
  fmaId?: string;
}

/** A single anatomical structure with clinical, hierarchical, and 3D-positioning data. */
export interface AnatomicalStructure {
  id: string;
  name: string;
  latinName?: string;
  system: AnatomySystem;
  hierarchyLevel?: AnatomicalHierarchyLevel;
  description: string;
  location: string;
  parentId?: string;
  childIds: string[];
  relatedIds: string[];
  functions: string[];
  clinicalSignificance?: string;
  simpleExplanation: string;
  professionalInfo?: string;
  medicalReferences?: string[];
  geometryRef?: GeometryReference;
  meshPosition: [number, number, number];
  meshScale?: [number, number, number];
}

/** Preset visualization modes in Anatomy Studio. */
export type AnatomyVisualizationMode =
  | 'external'
  | 'skeleton'
  | 'muscular'
  | 'organs'
  | 'nervous'
  | 'cardiovascular'
  | 'respiratory'
  | 'digestive'
  | 'all';

/** Individual selectable anatomical part from BodyParts3D catalog. */
export interface CatalogPart {
  id: string;
  conceptIndex: number;
  name: string;
  englishRaw: string;
  group: string;
  system: AnatomySystem;
  side: 'Left' | 'Right' | '';
  color: string;
}

/** Anatomical concept grouping one or more bilateral/sub-part meshes. */
export interface CatalogConcept {
  index: number;
  name: string;
  group: string;
  description: string;
  facts: [string, string][];
  system: AnatomySystem;
}

/** System entry inside catalog.json. */
export interface CatalogSystem {
  id: AnatomySystem;
  shortKey: string;
  name: string;
  description: string;
  color: string;
  layer: number;
  glbUrl: string;
}

/** Full catalog.json structure loaded lazily in Anatomy Studio. */
export interface AnatomyCatalog {
  systems: CatalogSystem[];
  concepts: CatalogConcept[];
  parts: CatalogPart[];
}

/** Enriched info for any selected 3D mesh part in the BodyParts3D atlas. */
export interface SelectedPartInfo {
  id: string;
  conceptIndex: number;
  name: string;
  group: string;
  system: AnatomySystem;
  side: 'Left' | 'Right' | '';
  color: string;
  description: string;
  facts: [string, string][];
  relatedPartIds: string[];
}

/** Preset camera angles available in the 3D viewport. */
export type ViewMode = 'front' | 'back' | 'left' | 'right' | 'top';

/** Locally recorded user activity entry for the dashboard. */
export interface ActivityEntry {
  id: string;
  label: string;
  detail: string;
  timestamp: string;
  href: string;
}

/** Data fields stored in the Anatomy Studio Zustand store. */
export interface AnatomyStoreData {
  visualizationMode: AnatomyVisualizationMode;
  activeSystem: AnatomySystem | null;
  selectedStructure: AnatomicalStructure | null;
  selectedPart: SelectedPartInfo | null;
  hoveredStructure: string | null;
  viewMode: ViewMode;
  systemVisibility: Record<AnatomySystem, boolean>;
  showLabels: boolean;
  opacity: number;
  isolatedPartIds: string[] | null;
  hiddenPartIds: string[];
  loadingSystems: AnatomySystem[];
  audienceMode: AudienceMode;
  cameraResetNonce: number;
  recentActivity: ActivityEntry[];
}

/** Full Zustand store interface combining state data and actions. */
export interface AnatomyStoreState extends AnatomyStoreData {
  setVisualizationMode: (mode: AnatomyVisualizationMode) => void;
  setActiveSystem: (system: AnatomySystem | null) => void;
  selectStructure: (structure: AnatomicalStructure | null) => void;
  selectPart: (part: SelectedPartInfo | null) => void;
  setHoveredStructure: (structureId: string | null) => void;
  setViewMode: (mode: ViewMode) => void;
  toggleSystemVisibility: (system: AnatomySystem) => void;
  setShowLabels: (show: boolean) => void;
  setOpacity: (opacity: number) => void;
  isolateParts: (partIds: string[] | null) => void;
  hidePart: (partId: string) => void;
  restoreAllParts: () => void;
  setLoadingSystems: (systems: AnatomySystem[]) => void;
  setAudienceMode: (mode: AudienceMode) => void;
  recordActivity: (entry: Omit<ActivityEntry, 'id' | 'timestamp'>) => void;
  resetView: () => void;
}

/** Type of pain as described by the user. */
export type PainType =
  | 'sharp'
  | 'dull'
  | 'burning'
  | 'throbbing'
  | 'aching'
  | 'stabbing'
  | 'cramping';

export type PainOnset = 'sudden' | 'gradual' | 'intermittent' | 'constant';

export type PainFrequency = 'once' | 'occasional' | 'daily' | 'constant';

/** A user-reported pain observation stored locally on the device. */
export interface PainLocation {
  id: string;
  bodyRegion: string;
  structureId?: string;
  position: [number, number, number];
  severity: number;
  type: PainType;
  duration: string;
  onset: PainOnset;
  frequency: PainFrequency;
  triggers: string[];
  radiationPath: string;
  notes: string;
  createdAt: string;
}

/** Tissue-level characterization for Phase 3 multi-scale hierarchy. */
export interface TissueProfile {
  name: string;
  category: string;
  simpleExplanation: string;
  histologyNotes: string;
}

/** Cellular-level characterization for Phase 3 multi-scale hierarchy. */
export interface CellProfile {
  name: string;
  role: string;
  simpleExplanation: string;
}

/** Molecular-level component linked to UniProt / Reactome concepts. */
export interface MolecularComponent {
  name: string;
  category: 'protein' | 'enzyme' | 'receptor' | 'channel' | 'mineral' | 'pathway';
  function: string;
  referenceSource?: string;
}

/** Multi-scale biological drill-down attached to an anatomical structure or system. */
export interface BiologicalHierarchyProfile {
  tissues: TissueProfile[];
  cells: CellProfile[];
  molecules: MolecularComponent[];
}

/** Verified open-source dataset or 3D asset catalog entry. */
export interface OpenSourceAssetRecord {
  id: string;
  name: string;
  category: '3d-anatomy' | 'ontology' | 'textbook' | 'molecular-cellular';
  license: string;
  commercialUseAllowed: boolean;
  shareAlikeRequired: boolean;
  attributionRequired: string;
  assetFormat: string;
  completenessNotes: string;
  integrationStatus: 'integrated' | 'planned-adapter' | 'reference-evaluated';
  url: string;
}
