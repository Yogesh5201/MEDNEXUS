'use client';

import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  buildSelectedPartInfo,
  loadAnatomyCatalog,
  loadSystemModel,
} from './anatomy-loader';
import {
  getAnatomicalMaterial,
  HOVER_HIGHLIGHT_MATERIAL,
  SELECTED_HIGHLIGHT_MATERIAL,
} from './anatomy-materials';
import { ALL_SYSTEMS, useAnatomyStore } from '@/store/anatomy-store';
import type {
  AnatomyCatalog,
  AnatomySystem,
  CatalogPart,
} from '@/types/anatomy';

function syncLoadedScenes(
  loadedScenes: Partial<Record<AnatomySystem, THREE.Group>>,
  partsById: Map<string, CatalogPart>,
  systemVisibility: Record<AnatomySystem, boolean>,
  visualizationMode: string,
  opacity: number,
  selectedPartId: string | null,
  hoveredPartId: string | null,
  isolatedPartIds: string[] | null,
  hiddenPartIds: string[],
) {
  const isolatedSet = isolatedPartIds ? new Set(isolatedPartIds) : null;
  const hiddenSet = new Set(hiddenPartIds);

  for (const sys of ALL_SYSTEMS) {
    const group = loadedScenes[sys];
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

      const effectiveOpacity =
        visualizationMode === 'all' && part.system === 'integumentary'
          ? Math.min(0.24, opacity * 0.28)
          : opacity;

      mesh.material = getAnatomicalMaterial(
        part.system,
        part.color,
        effectiveOpacity,
      );
    });
  }
}

export default function RealHumanBodyModel() {
  const visualizationMode = useAnatomyStore((s) => s.visualizationMode);
  const systemVisibility = useAnatomyStore((s) => s.systemVisibility);
  const selectedPart = useAnatomyStore((s) => s.selectedPart);
  const hoveredStructure = useAnatomyStore((s) => s.hoveredStructure);
  const showLabels = useAnatomyStore((s) => s.showLabels);
  const opacity = useAnatomyStore((s) => s.opacity);
  const isolatedPartIds = useAnatomyStore((s) => s.isolatedPartIds);
  const hiddenPartIds = useAnatomyStore((s) => s.hiddenPartIds);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const setHoveredStructure = useAnatomyStore((s) => s.setHoveredStructure);
  const setLoadingSystems = useAnatomyStore((s) => s.setLoadingSystems);

  const [catalog, setCatalog] = useState<AnatomyCatalog | null>(null);
  const [loadedScenes, setLoadedScenes] = useState<
    Partial<Record<AnatomySystem, THREE.Group>>
  >({});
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

  // Determine which systems should be loaded based on visibility + isolated/selected parts
  const requiredSystems = useMemo(() => {
    const needed = new Set<AnatomySystem>();
    for (const sys of ALL_SYSTEMS) {
      if (systemVisibility[sys]) needed.add(sys);
    }
    if (selectedPart) needed.add(selectedPart.system);
    if (isolatedPartIds && catalog) {
      for (const id of isolatedPartIds) {
        const part = catalog.parts.find((p) => p.id === id);
        if (part) needed.add(part.system);
      }
    }
    return Array.from(needed);
  }, [systemVisibility, selectedPart, isolatedPartIds, catalog]);

  // Lazy-load any required systems not yet cached in state
  useEffect(() => {
    if (!catalog) return;
    const missing = requiredSystems.filter((sys) => !loadedScenes[sys]);
    if (missing.length === 0) return;

    let cancelled = false;
    setLoadingSystems(missing);

    Promise.all(
      missing.map(async (sys) => {
        const scene = await loadSystemModel(sys);
        return [sys, scene] as const;
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        setLoadedScenes((prev) => {
          const next = { ...prev };
          for (const [sys, scene] of entries) {
            next[sys] = scene;
          }
          return next;
        });
      })
      .catch((err) => {
        console.error('Error loading system GLB:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingSystems([]);
      });

    return () => {
      cancelled = true;
    };
  }, [catalog, requiredSystems, loadedScenes, setLoadingSystems]);

  // Index meshes and synchronize visibility & tissue materials across all loaded systems
  const partsById = useMemo(() => {
    if (!catalog) return new Map<string, CatalogPart>();
    return new Map(catalog.parts.map((p) => [p.id, p]));
  }, [catalog]);

  useEffect(() => {
    if (!catalog) return;
    syncLoadedScenes(
      loadedScenes,
      partsById,
      systemVisibility,
      visualizationMode,
      opacity,
      selectedPart?.id ?? null,
      hoveredStructure,
      isolatedPartIds,
      hiddenPartIds,
    );
  }, [
    loadedScenes,
    catalog,
    partsById,
    systemVisibility,
    visualizationMode,
    opacity,
    selectedPart,
    hoveredStructure,
    isolatedPartIds,
    hiddenPartIds,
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
    if (!part) return;
    selectPart(buildSelectedPartInfo(part, catalog));
  };

  const hoveredPart = hoveredStructure ? partsById.get(hoveredStructure) : null;

  return (
    <group>
      {/* Centered BodyParts3D coordinate root (feet at y ≈ -0.82, crown at y ≈ +0.84) */}
      <group
        position={[-0.0006, -0.82, -0.0965]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        {ALL_SYSTEMS.map((sys) => {
          const sceneGroup = loadedScenes[sys];
          if (!sceneGroup) return null;
          return <primitive key={sys} object={sceneGroup} />;
        })}
      </group>

      {/* Subtle studio floor reference ring */}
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
