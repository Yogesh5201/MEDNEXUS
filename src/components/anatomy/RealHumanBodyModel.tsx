'use client';

import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  buildSelectedPartInfo,
  getModelKeysForSex,
  isPartActiveForSex,
  loadAnatomyCatalog,
  loadModelFile,
} from './anatomy-loader';
import {
  getAnatomicalMaterial,
  HOVER_HIGHLIGHT_MATERIAL,
  SELECTED_HIGHLIGHT_MATERIAL,
} from './anatomy-materials';
import { useAnatomyStore } from '@/store/anatomy-store';
import type {
  AnatomyCatalog,
  AnatomySexConfig,
  AnatomySystem,
  CatalogPart,
  FocusTarget,
} from '@/types/anatomy';

const BODY_ROOT_OFFSET: [number, number, number] = [-0.0006, -0.82, -0.0965];

/**
 * Male-only BodyParts3D pelvic bones & lower urinary tract meshes replaced in Female mode
 * by HuBMAP VH_Female meshes (female_pelvis & female_bladder) at identical coordinates.
 */
const FEMALE_REPLACED_PART_IDS = new Set([
  'FMA16202', // Male Sacrum
  'FMA16586', // Male Left Hip bone
  'FMA16587', // Male Right Hip bone
  'FMA15900', // Male Urinary bladder
  'FMA19667', // Male Urethra (prostatic + spongy penile segment)
]);

const THIN_MEMBRANE_PART_IDS = new Set([
  'VH_F_broad_ligament',
  'VH_F_uterovesical_pouch',
  'VH_F_mesosalpinx_L',
  'VH_F_mesosalpinx_R',
  'VH_F_mesovarium_L',
  'VH_F_mesovarium_R',
]);

function syncLoadedModels(
  loadedModels: Record<string, THREE.Group>,
  activeModelKeys: string[],
  sexConfig: AnatomySexConfig,
  partsById: Map<string, CatalogPart>,
  systemVisibility: Record<AnatomySystem, boolean>,
  activeSystem: AnatomySystem | null,
  visualizationMode: string,
  opacity: number,
  backgroundOpacity: number,
  selectedPartId: string | null,
  hoveredPartId: string | null,
  isolatedPartIds: string[] | null,
  hiddenPartIds: string[],
) {
  const isolatedSet = isolatedPartIds ? new Set(isolatedPartIds) : null;
  const hiddenSet = new Set(hiddenPartIds);

  for (const modelKey of activeModelKeys) {
    const group = loadedModels[modelKey];
    if (!group) continue;

    group.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const partId = partsById.has(mesh.name)
        ? mesh.name
        : mesh.parent && partsById.has(mesh.parent.name)
          ? mesh.parent.name
          : null;
      if (!partId) return;

      const part = partsById.get(partId)!;
      mesh.userData.partId = part.id;

      // Never show sex-incompatible parts or male meshes replaced in Female mode
      if (!isPartActiveForSex(part, sexConfig)) {
        mesh.visible = false;
        return;
      }
      if (sexConfig === 'female' && FEMALE_REPLACED_PART_IDS.has(part.id)) {
        mesh.visible = false;
        return;
      }

      const isVisible = isolatedSet
        ? isolatedSet.has(part.id)
        : Boolean(systemVisibility[part.system]) && !hiddenSet.has(part.id);

      mesh.visible = isVisible;
      if (!isVisible) return;

      if (selectedPartId === part.id) {
        mesh.material = SELECTED_HIGHLIGHT_MATERIAL;
        return;
      }
      if (hoveredPartId === part.id) {
        mesh.material = HOVER_HIGHLIGHT_MATERIAL;
        return;
      }

      // Unified Anatomy Rendering:
      // - External mode: opaque smooth medical mannequin
      // - All Layers: internal organs vibrant at `opacity`, mannequin shell softly translucent
      // - Focused System: activeSystem vibrant at `opacity`, ALL other systems kept visible as soft background context
      let effectiveOpacity = opacity;
      let isBackground = false;
      const isThinMembrane = THIN_MEMBRANE_PART_IDS.has(part.id);

      if (visualizationMode === 'external') {
        effectiveOpacity = part.system === 'integumentary' ? 1.0 : opacity;
      } else if (activeSystem) {
        if (part.system !== activeSystem) {
          isBackground = true;
          effectiveOpacity =
            part.system === 'integumentary'
              ? Math.min(0.06, backgroundOpacity * 0.45)
              : backgroundOpacity;
        } else if (isThinMembrane) {
          effectiveOpacity = Math.min(opacity * 0.55, 0.55);
        }
      } else if (part.system === 'integumentary') {
        isBackground = true;
        effectiveOpacity = Math.min(0.10, opacity * 0.12);
      } else if (isThinMembrane) {
        effectiveOpacity = Math.min(opacity * 0.55, 0.55);
      }

      mesh.material = getAnatomicalMaterial(
        part.system,
        part.color,
        effectiveOpacity,
        isBackground,
        isThinMembrane,
      );
    });
  }
}

function computePartFocusTarget(
  loadedModels: Record<string, THREE.Group>,
  activeModelKeys: string[],
  partId: string,
): FocusTarget | null {
  const box = new THREE.Box3();
  let found = false;

  for (const key of activeModelKeys) {
    const group = loadedModels[key];
    if (!group) continue;
    group.updateMatrixWorld(true);
    group.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const matchedId =
        mesh.userData?.partId === partId ||
        mesh.name === partId ||
        mesh.parent?.name === partId;
      if (matchedId) {
        box.expandByObject(mesh);
        found = true;
      }
    });
  }

  if (!found || box.isEmpty()) return null;
  const center = new THREE.Vector3();
  const sphere = new THREE.Sphere();
  box.getCenter(center);
  box.getBoundingSphere(sphere);

  return {
    position: [center.x, center.y, center.z],
    radius: sphere.radius,
    nonce: Date.now(),
  };
}

export default function RealHumanBodyModel() {
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const visualizationMode = useAnatomyStore((s) => s.visualizationMode);
  const activeSystem = useAnatomyStore((s) => s.activeSystem);
  const systemVisibility = useAnatomyStore((s) => s.systemVisibility);
  const selectedPart = useAnatomyStore((s) => s.selectedPart);
  const hoveredStructure = useAnatomyStore((s) => s.hoveredStructure);
  const showLabels = useAnatomyStore((s) => s.showLabels);
  const opacity = useAnatomyStore((s) => s.opacity);
  const backgroundOpacity = useAnatomyStore((s) => s.backgroundOpacity);
  const isolatedPartIds = useAnatomyStore((s) => s.isolatedPartIds);
  const hiddenPartIds = useAnatomyStore((s) => s.hiddenPartIds);
  const pendingFocusPartId = useAnatomyStore((s) => s.pendingFocusPartId);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const setHoveredStructure = useAnatomyStore((s) => s.setHoveredStructure);
  const setLoadingSystems = useAnatomyStore((s) => s.setLoadingSystems);
  const setFocusTarget = useAnatomyStore((s) => s.setFocusTarget);
  const requestFocusPart = useAnatomyStore((s) => s.requestFocusPart);

  const [catalog, setCatalog] = useState<AnatomyCatalog | null>(null);
  const [loadedModels, setLoadedModels] = useState<Record<string, THREE.Group>>({});
  const [hoverPoint, setHoverPoint] = useState<[number, number, number] | null>(
    null,
  );

  // Load catalog once
  useEffect(() => {
    let active = true;
    loadAnatomyCatalog()
      .then((cat) => {
        if (active) setCatalog(cat);
      })
      .catch((err) => {
        console.error('Failed to load anatomy catalog:', err);
      });
    return () => {
      active = false;
      document.body.style.cursor = 'auto';
    };
  }, []);

  // Determine exact GLB file keys required for current sex configuration + visibility
  const activeModelKeys = useMemo(() => {
    const sexKeys = getModelKeysForSex(sexConfig);
    const neededSystems = new Set<AnatomySystem>();
    for (const [sys, vis] of Object.entries(systemVisibility) as [
      AnatomySystem,
      boolean,
    ][]) {
      if (vis) neededSystems.add(sys);
    }
    if (selectedPart) neededSystems.add(selectedPart.system);
    if (isolatedPartIds && catalog) {
      for (const id of isolatedPartIds) {
        const part = catalog.parts.find((p) => p.id === id);
        if (part) neededSystems.add(part.system);
      }
    }

    return sexKeys.filter((key) => {
      if (key === 'integumentary' || key === 'integumentary_female') {
        return neededSystems.has('integumentary');
      }
      if (key === 'female_pelvis') return neededSystems.has('skeletal');
      if (key === 'female_reproductive' || key === 'reproductive') {
        return neededSystems.has('reproductive');
      }
      if (key === 'female_bladder') return neededSystems.has('urinary');
      if (key === 'female_spinal_cord' || key === 'male_spinal_cord') {
        return neededSystems.has('nervous');
      }
      if (key === 'lymph_nodes_female' || key === 'lymph_nodes_male') {
        return neededSystems.has('lymphatic');
      }
      return neededSystems.has(key as AnatomySystem);
    });
  }, [sexConfig, systemVisibility, selectedPart, isolatedPartIds, catalog]);

  // Lazy-load any required GLB model files not yet cached in state
  useEffect(() => {
    if (!catalog) return;
    const missing = activeModelKeys.filter((key) => !loadedModels[key]);
    if (missing.length === 0) return;

    let cancelled = false;
    setLoadingSystems(['skeletal']); // Triggers clean loading pill indicator

    Promise.all(
      missing.map(async (key) => {
        const scene = await loadModelFile(key);
        return [key, scene] as const;
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        setLoadedModels((prev) => {
          const next = { ...prev };
          for (const [key, scene] of entries) {
            next[key] = scene;
          }
          return next;
        });
      })
      .catch((err) => {
        console.error('Error loading anatomical GLB:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingSystems([]);
      });

    return () => {
      cancelled = true;
    };
  }, [catalog, activeModelKeys, loadedModels, setLoadingSystems]);

  // Index parts filtered for active sex
  const partsById = useMemo(() => {
    if (!catalog) return new Map<string, CatalogPart>();
    return new Map(catalog.parts.map((p) => [p.id, p]));
  }, [catalog]);

  // Sync visibility, sex-replacement, and unified active/background materials
  useEffect(() => {
    if (!catalog) return;
    syncLoadedModels(
      loadedModels,
      activeModelKeys,
      sexConfig,
      partsById,
      systemVisibility,
      activeSystem,
      visualizationMode,
      opacity,
      backgroundOpacity,
      selectedPart?.id ?? null,
      hoveredStructure,
      isolatedPartIds,
      hiddenPartIds,
    );
  }, [
    loadedModels,
    activeModelKeys,
    sexConfig,
    catalog,
    partsById,
    systemVisibility,
    activeSystem,
    visualizationMode,
    opacity,
    backgroundOpacity,
    selectedPart,
    hoveredStructure,
    isolatedPartIds,
    hiddenPartIds,
  ]);

  // Resolve smooth camera focus when user picks a search result or sidebar part
  useEffect(() => {
    if (!pendingFocusPartId) return;
    const target = computePartFocusTarget(
      loadedModels,
      activeModelKeys,
      pendingFocusPartId,
    );
    if (target) {
      setFocusTarget(target);
      requestFocusPart(null);
    }
  }, [
    pendingFocusPartId,
    loadedModels,
    activeModelKeys,
    setFocusTarget,
    requestFocusPart,
  ]);

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const partId = e.object.userData?.partId as string | undefined;
    if (!partId) return;
    document.body.style.cursor = 'pointer';
    setHoveredStructure(partId);
    setHoverPoint([e.point.x, e.point.y + 0.04, e.point.z]);
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = 'auto';
    setHoveredStructure(null);
    setHoverPoint(null);
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!catalog) return;
    const partId = e.object.userData?.partId as string | undefined;
    if (!partId) return;
    const part = partsById.get(partId);
    if (!part || !isPartActiveForSex(part, sexConfig)) return;
    selectPart(buildSelectedPartInfo(part, catalog, sexConfig));
  };

  const hoveredPart = hoveredStructure ? partsById.get(hoveredStructure) : null;

  return (
    <group>
      {/* Unified Dual-Sex Coordinate Root (feet at y ≈ -0.82, crown at y ≈ +0.84) */}
      <group
        position={BODY_ROOT_OFFSET}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        {activeModelKeys.map((key) => {
          const sceneGroup = loadedModels[key];
          if (!sceneGroup) return null;
          return <primitive key={key} object={sceneGroup} />;
        })}
      </group>

      {/* Studio orientation reference ring */}
      <mesh position={[0, -0.835, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[0.38, 0.39, 64]} />
        <meshBasicMaterial color="#00d4aa" transparent opacity={0.22} side={THREE.DoubleSide} />
      </mesh>

      {/* Floating hover anatomical label */}
      {showLabels && hoveredPart && hoverPoint && (
        <Html position={hoverPoint} center style={{ pointerEvents: 'none' }}>
          <div className="px-2.5 py-1 rounded-md bg-[#0a0e1a]/95 border border-[#00d4aa]/70 text-white text-[11px] font-medium whitespace-nowrap shadow-xl">
            {hoveredPart.name}
            {hoveredPart.side ? ` (${hoveredPart.side})` : ''}
          </div>
        </Html>
      )}
    </group>
  );
}
