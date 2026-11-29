import { create } from 'zustand';
import type {
  AnatomySexConfig,
  AnatomySystem,
  AnatomyVisualizationMode,
  AnatomyStoreData,
  AnatomyStoreState,
  ActivityEntry,
} from '@/types/anatomy';

export const ALL_SYSTEMS: AnatomySystem[] = [
  'skeletal',
  'muscular',
  'nervous',
  'cardiovascular',
  'respiratory',
  'digestive',
  'endocrine',
  'urinary',
  'reproductive',
  'lymphatic',
  'integumentary',
];

const INTERNAL_BODY_SYSTEMS: AnatomySystem[] = [
  'integumentary',
  'skeletal',
  'muscular',
  'nervous',
  'cardiovascular',
  'respiratory',
  'digestive',
  'endocrine',
  'urinary',
  'lymphatic',
];

/**
 * Maps each high-level visualization mode to its enabled systems.
 * Crucial unified-anatomy invariant: selecting any internal system keeps
 * ALL other body systems softly rendered in background context rather than
 * removing the rest of the human body.
 */
export const MODE_SYSTEMS: Record<AnatomyVisualizationMode, AnatomySystem[]> = {
  all: [...INTERNAL_BODY_SYSTEMS],
  external: ['integumentary'],
  skeleton: [...INTERNAL_BODY_SYSTEMS],
  muscular: [...INTERNAL_BODY_SYSTEMS],
  nervous: [...INTERNAL_BODY_SYSTEMS],
  cardiovascular: [...INTERNAL_BODY_SYSTEMS],
  respiratory: [...INTERNAL_BODY_SYSTEMS],
  digestive: [...INTERNAL_BODY_SYSTEMS],
  urinary: [...INTERNAL_BODY_SYSTEMS],
  endocrine: [...INTERNAL_BODY_SYSTEMS],
  lymphatic: [...INTERNAL_BODY_SYSTEMS],
  reproductive: [...INTERNAL_BODY_SYSTEMS, 'reproductive'],
};

const MODE_TO_ACTIVE_SYSTEM: Record<AnatomyVisualizationMode, AnatomySystem | null> = {
  all: null,
  external: 'integumentary',
  skeleton: 'skeletal',
  muscular: 'muscular',
  nervous: 'nervous',
  cardiovascular: 'cardiovascular',
  respiratory: 'respiratory',
  digestive: 'digestive',
  urinary: 'urinary',
  endocrine: 'endocrine',
  lymphatic: 'lymphatic',
  reproductive: 'reproductive',
};

export function visibilityForMode(
  mode: AnatomyVisualizationMode,
): Record<AnatomySystem, boolean> {
  const enabled = new Set(MODE_SYSTEMS[mode]);
  return Object.fromEntries(
    ALL_SYSTEMS.map((s) => [s, enabled.has(s)]),
  ) as Record<AnatomySystem, boolean>;
}

const DEFAULT_DATA: AnatomyStoreData = {
  sexConfig: 'male',
  visualizationMode: 'all',
  activeSystem: null,
  selectedStructure: null,
  selectedPart: null,
  hoveredStructure: null,
  viewMode: 'front',
  systemVisibility: visibilityForMode('all'),
  showLabels: true,
  opacity: 0.96,
  backgroundOpacity: 0.14,
  isolatedPartIds: null,
  hiddenPartIds: [],
  loadingSystems: [],
  audienceMode: 'public',
  cameraResetNonce: 0,
  focusTarget: null,
  pendingFocusPartId: null,
  recentActivity: [],
};

function makeActivityEntry(
  entry: Omit<ActivityEntry, 'id' | 'timestamp'>,
): ActivityEntry {
  return {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export const useAnatomyStore = create<AnatomyStoreState>((set) => ({
  ...DEFAULT_DATA,

  setSexConfig: (sex: AnatomySexConfig) =>
    set((state) => {
      if (state.sexConfig === sex) return state;
      const clearSexSpecificSelection =
        state.selectedPart?.sex === 'male' ||
        state.selectedPart?.sex === 'female';
      return {
        sexConfig: sex,
        isolatedPartIds: null,
        hiddenPartIds: [],
        selectedPart: clearSexSpecificSelection ? null : state.selectedPart,
        selectedStructure: null,
        pendingFocusPartId: null,
        recentActivity: [
          makeActivityEntry({
            label: `Switched model: ${sex === 'female' ? 'Female Anatomy' : 'Male Anatomy'}`,
            detail: 'Dual-sex anatomy switch',
            href: '/anatomy',
          }),
          ...state.recentActivity.slice(0, 7),
        ],
      };
    }),

  setVisualizationMode: (mode) =>
    set((state) => ({
      visualizationMode: mode,
      activeSystem: MODE_TO_ACTIVE_SYSTEM[mode],
      systemVisibility: visibilityForMode(mode),
      isolatedPartIds: null,
      selectedPart: null,
      selectedStructure: null,
      opacity: mode === 'all' ? 0.96 : 1.0,
      recentActivity: [
        makeActivityEntry({
          label: `Focused system: ${mode}`,
          detail: 'Unified Anatomy Studio',
          href: '/anatomy',
        }),
        ...state.recentActivity.slice(0, 7),
      ],
    })),

  setActiveSystem: (system) =>
    set(() => {
      if (!system) {
        return {
          activeSystem: null,
          visualizationMode: 'all',
          systemVisibility: visibilityForMode('all'),
          selectedPart: null,
          selectedStructure: null,
        };
      }
      const nextMode: AnatomyVisualizationMode =
        system === 'integumentary'
          ? 'external'
          : system === 'skeletal'
            ? 'skeleton'
            : (system as AnatomyVisualizationMode);
      return {
        activeSystem: system,
        visualizationMode: nextMode,
        systemVisibility: visibilityForMode(nextMode),
        selectedPart: null,
        selectedStructure: null,
        opacity: 1.0,
      };
    }),

  selectStructure: (structure) =>
    set((state) => ({
      selectedStructure: structure,
      recentActivity: structure
        ? [
            makeActivityEntry({
              label: `Inspected ${structure.name}`,
              detail: `${structure.system} system`,
              href: `/anatomy?structure=${encodeURIComponent(structure.id)}`,
            }),
            ...state.recentActivity
              .filter((item) => item.label !== `Inspected ${structure.name}`)
              .slice(0, 7),
          ]
        : state.recentActivity,
    })),

  selectPart: (part) =>
    set((state) => ({
      selectedPart: part,
      recentActivity: part
        ? [
            makeActivityEntry({
              label: `Inspected ${part.name}`,
              detail: `${part.system} system${part.side ? ` • ${part.side}` : ''}`,
              href: `/anatomy?part=${encodeURIComponent(part.id)}`,
            }),
            ...state.recentActivity
              .filter((item) => item.label !== `Inspected ${part.name}`)
              .slice(0, 7),
          ]
        : state.recentActivity,
    })),

  setHoveredStructure: (id) => set({ hoveredStructure: id }),

  setViewMode: (mode) => set({ viewMode: mode, focusTarget: null }),

  toggleSystemVisibility: (system) =>
    set((state) => ({
      systemVisibility: {
        ...state.systemVisibility,
        [system]: !state.systemVisibility[system],
      },
    })),

  setShowLabels: (show) => set({ showLabels: show }),

  setOpacity: (opacity) =>
    set({ opacity: Math.max(0.1, Math.min(1, opacity)) }),

  setBackgroundOpacity: (backgroundOpacity) =>
    set({ backgroundOpacity: Math.max(0.03, Math.min(0.6, backgroundOpacity)) }),

  isolateParts: (partIds) => set({ isolatedPartIds: partIds }),

  hidePart: (partId) =>
    set((state) => ({
      hiddenPartIds: state.hiddenPartIds.includes(partId)
        ? state.hiddenPartIds
        : [...state.hiddenPartIds, partId],
      selectedPart: state.selectedPart?.id === partId ? null : state.selectedPart,
    })),

  restoreAllParts: () =>
    set({
      isolatedPartIds: null,
      hiddenPartIds: [],
    }),

  setLoadingSystems: (systems) => set({ loadingSystems: systems }),

  setAudienceMode: (mode) => set({ audienceMode: mode }),

  setFocusTarget: (target) => set({ focusTarget: target }),

  requestFocusPart: (partId) => set({ pendingFocusPartId: partId }),

  recordActivity: (entry) =>
    set((state) => ({
      recentActivity: [
        makeActivityEntry(entry),
        ...state.recentActivity.slice(0, 7),
      ],
    })),

  resetView: () =>
    set((state) => ({
      ...DEFAULT_DATA,
      sexConfig: state.sexConfig,
      systemVisibility: visibilityForMode('all'),
      audienceMode: state.audienceMode,
      recentActivity: state.recentActivity,
      cameraResetNonce: state.cameraResetNonce + 1,
    })),
}));
