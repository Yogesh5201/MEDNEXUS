'use client';

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type {
  AnatomyCatalog,
  AnatomySystem,
  CatalogPart,
  SelectedPartInfo,
} from '@/types/anatomy';

let catalogPromise: Promise<AnatomyCatalog> | null = null;
const systemScenePromises = new Map<AnatomySystem, Promise<THREE.Group>>();
let gltfLoaderSingleton: GLTFLoader | null = null;

async function getLoader(): Promise<GLTFLoader> {
  if (!gltfLoaderSingleton) {
    const loader = new GLTFLoader();
    await MeshoptDecoder.ready;
    loader.setMeshoptDecoder(MeshoptDecoder);
    gltfLoaderSingleton = loader;
  } else {
    await MeshoptDecoder.ready;
  }
  return gltfLoaderSingleton;
}

/**
 * Loads and caches the English BodyParts3D anatomical catalog (11 systems,
 * 557 concepts, 934 individually addressable meshes).
 */
export async function loadAnatomyCatalog(): Promise<AnatomyCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetch('/models/anatomy/catalog.json').then((resp) => {
      if (!resp.ok) {
        throw new Error(`Failed to load anatomy catalog (${resp.status})`);
      }
      return resp.json() as Promise<AnatomyCatalog>;
    });
  }
  return catalogPromise;
}

/**
 * Lazy-loads and caches the Meshopt-compressed GLB scene for a single body system.
 */
export async function loadSystemModel(system: AnatomySystem): Promise<THREE.Group> {
  const existing = systemScenePromises.get(system);
  if (existing) return existing;

  const promise = (async () => {
    const loader = await getLoader();
    const gltf = await loader.loadAsync(`/models/anatomy/${system}.glb`);
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!mesh.geometry.attributes.normal) {
          mesh.geometry.computeVertexNormals();
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return gltf.scene;
  })();

  systemScenePromises.set(system, promise);
  return promise;
}

/** Resolves a CatalogPart + catalog metadata into rich SelectedPartInfo. */
export function buildSelectedPartInfo(
  part: CatalogPart,
  catalog: AnatomyCatalog,
): SelectedPartInfo {
  const concept = catalog.concepts[part.conceptIndex];
  const relatedPartIds = catalog.parts
    .filter((p) => p.conceptIndex === part.conceptIndex && p.id !== part.id)
    .map((p) => p.id);

  return {
    id: part.id,
    conceptIndex: part.conceptIndex,
    name: concept?.name ?? part.name,
    group: concept?.group ?? part.group,
    system: part.system,
    side: part.side,
    color: part.color,
    description: concept?.description ?? '',
    facts: concept?.facts ?? [],
    relatedPartIds,
  };
}
