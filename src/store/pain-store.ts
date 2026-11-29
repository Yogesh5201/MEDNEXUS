import { create } from 'zustand';
import type {
  PainLocation,
  PainType,
  PainOnset,
  PainFrequency,
  ViewMode,
} from '@/types/anatomy';

const STORAGE_KEY = 'mednexus_pain_observations_v1';

/**
 * Infers an understandable anatomical body region from a 3D hit coordinate
 * on the normalized human body model (facing +Z, +X = anatomical left).
 */
export function inferBodyRegion([x, y, z]: [number, number, number]): string {
  const isPosterior = z < -0.03;
  const side = x > 0.045 ? 'Left ' : x < -0.045 ? 'Right ' : '';

  if (y >= 0.72) {
    return isPosterior ? 'Back of Head (Occipital)' : 'Head / Face';
  }
  if (y >= 0.58) {
    return isPosterior ? 'Back of Neck (Cervical)' : 'Front of Neck / Throat';
  }
  if (Math.abs(x) >= 0.2) {
    if (y >= 0.48) return `${side}Shoulder`;
    if (y >= 0.26) return `${side}Upper Arm`;
    if (y >= 0.04) return `${side}Forearm`;
    return `${side}Hand / Wrist`;
  }
  if (y >= 0.34) {
    return isPosterior ? `${side}Upper Back (Thoracic)` : `${side}Chest`;
  }
  if (y >= 0.14) {
    return isPosterior ? `${side}Mid / Lower Back` : `${side}Upper Abdomen`;
  }
  if (y >= -0.04) {
    return isPosterior ? `${side}Lower Back / Gluteus` : `${side}Lower Abdomen / Pelvis`;
  }
  if (y >= -0.4) {
    return isPosterior ? `${side}Posterior Thigh` : `${side}Thigh`;
  }
  if (y >= -0.74) {
    return isPosterior ? `${side}Calf` : `${side}Shin / Lower Leg`;
  }
  return `${side}Ankle / Foot`;
}

export interface NewPainObservationInput {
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
}

interface PainStoreState {
  entries: PainLocation[];
  hydrated: boolean;
  selectedEntryId: string | null;
  draftPosition: [number, number, number] | null;
  draftRegion: string;
  viewMode: ViewMode;
  cameraResetNonce: number;

  hydrate: () => void;
  setDraftPoint: (position: [number, number, number], region?: string) => void;
  setDraftRegion: (region: string) => void;
  clearDraftPoint: () => void;
  addEntry: (input: NewPainObservationInput) => PainLocation;
  removeEntry: (id: string) => void;
  clearAllEntries: () => void;
  selectEntry: (id: string | null) => void;
  setViewMode: (mode: ViewMode) => void;
  resetCamera: () => void;
}

function saveToStorage(entries: PainLocation[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota or storage restriction errors cleanly
  }
}

export const usePainStore = create<PainStoreState>((set, get) => ({
  entries: [],
  hydrated: false,
  selectedEntryId: null,
  draftPosition: null,
  draftRegion: '',
  viewMode: 'front',
  cameraResetNonce: 0,

  hydrate: () => {
    if (get().hydrated || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PainLocation[];
        if (Array.isArray(parsed)) {
          set({ entries: parsed, hydrated: true });
          return;
        }
      }
    } catch {
      // Ignore malformed stored JSON
    }
    set({ hydrated: true });
  },

  setDraftPoint: (position, region) =>
    set({
      draftPosition: position,
      draftRegion: region ?? inferBodyRegion(position),
      selectedEntryId: null,
    }),

  setDraftRegion: (region) => set({ draftRegion: region }),

  clearDraftPoint: () => set({ draftPosition: null, draftRegion: '' }),

  addEntry: (input) => {
    const newEntry: PainLocation = {
      ...input,
      id: `pain-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    const updated = [newEntry, ...get().entries];
    saveToStorage(updated);
    set({
      entries: updated,
      selectedEntryId: newEntry.id,
      draftPosition: null,
      draftRegion: '',
    });
    return newEntry;
  },

  removeEntry: (id) => {
    const updated = get().entries.filter((item) => item.id !== id);
    saveToStorage(updated);
    set((state) => ({
      entries: updated,
      selectedEntryId: state.selectedEntryId === id ? null : state.selectedEntryId,
    }));
  },

  clearAllEntries: () => {
    saveToStorage([]);
    set({ entries: [], selectedEntryId: null });
  },

  selectEntry: (id) => set({ selectedEntryId: id }),

  setViewMode: (mode) => set({ viewMode: mode }),

  resetCamera: () =>
    set((state) => ({
      viewMode: 'front',
      cameraResetNonce: state.cameraResetNonce + 1,
    })),
}));
