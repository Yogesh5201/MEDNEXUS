import { create } from 'zustand';
import type {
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

export const MODE_SYSTEMS: Record<AnatomyVisualizationMode, AnatomySystem[]> = {
  external: ['integumentary'],
  skeleton: ['skeletal'],
  muscular: ['muscular', 'skeletal'],
  organs: [
    'cardiovascular',
    'respiratory',
    'digestive',
    'urinary',
    'endocrine',
    'lymphatic',
  ],
  nervous: ['nervous'],
  cardiovascular: ['cardiovascular'],
  respiratory: ['respiratory'],
  digestive: ['digestive'],
  all: [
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
  ],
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
  visualizationMode: 'external',
  activeSystem: null,
  selectedStructure: null,
  selectedPart: null,
  hoveredStructure: null,
  viewMode: 'front',
  systemVisibility: visibilityForMode('external'),
  showLabels: true,
  opacity: 1.0,
  isolatedPartIds: null,
  hiddenPartIds: [],
  loadingSystems: [],
  audienceMode: 'public',
  cameraResetNonce: 0,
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

  setVisualizationMode: (mode) =>
    set((state) => ({
      visualizationMode: mode,
      activeSystem:
        mode === 'skeleton'
          ? 'skeletal'
          : mode === 'muscular'
            ? 'muscular'
            : mode === 'nervous'
              ? 'nervous'
              : mode === 'cardiovascular'
                ? 'cardiovascular'
                : mode === 'respiratory'
                  ? 'respiratory'
                  : mode === 'digestive'
                    ? 'digestive'
                    : null,
      systemVisibility: visibilityForMode(mode),
      isolatedPartIds: null,
      selectedPart: null,
      selectedStructure: null,
      opacity: mode === 'all' ? 0.92 : 1.0,
      recentActivity: [
        makeActivityEntry({
          label: `Switched view: ${mode}`,
          detail: 'Anatomy Studio mode',
          href: '/anatomy',
        }),
        ...state.recentActivity.slice(0, 7),
      ],
    })),

  setActiveSystem: (system) =>
    set((state) => ({
      activeSystem: system,
      selectedPart: null,
      selectedStructure: null,
      systemVisibility: system
        ? { ...state.systemVisibility, [system]: true }
        : state.systemVisibility,
    })),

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

  setViewMode: (mode) => set({ viewMode: mode }),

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
      systemVisibility: visibilityForMode('external'),
      audienceMode: state.audienceMode,
      recentActivity: state.recentActivity,
      cameraResetNonce: state.cameraResetNonce + 1,
    })),
}));
