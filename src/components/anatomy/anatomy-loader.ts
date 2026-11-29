'use client';

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type {
  AnatomyCatalog,
  AnatomySexConfig,
  CatalogPart,
  SelectedPartInfo,
} from '@/types/anatomy';

let catalogPromise: Promise<AnatomyCatalog> | null = null;
const modelFilePromises = new Map<string, Promise<THREE.Group>>();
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
 * Loads and caches the combined BodyParts3D + HuBMAP dual-sex anatomical catalog.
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
 * Lazy-loads and caches any anatomical GLB file inside /models/anatomy/<fileKey>.glb.
 */
export async function loadModelFile(fileKey: string): Promise<THREE.Group> {
  const existing = modelFilePromises.get(fileKey);
  if (existing) return existing;

  const promise = (async () => {
    const loader = await getLoader();
    const gltf = await loader.loadAsync(`/models/anatomy/${fileKey}.glb`);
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

  modelFilePromises.set(fileKey, promise);
  return promise;
}

/**
 * Returns a clean visible clone of an anatomical GLB (safe to mutate in independent
 * viewports such as Pain Intelligence without inheriting Anatomy Studio visibility).
 */
export async function cloneModelFile(fileKey: string): Promise<THREE.Group> {
  const source = await loadModelFile(fileKey);
  const cloned = source.clone();
  cloned.visible = true;
  cloned.traverse((obj) => {
    obj.visible = true;
  });
  return cloned;
}

/** Backward-compatible system alias helper. */
export async function loadSystemModel(systemOrKey: string): Promise<THREE.Group> {
  return loadModelFile(systemOrKey);
}

/**
 * Returns the exact list of GLB file keys required for a given sex configuration
 * so both Male and Female Anatomy assemble cleanly in one unified coordinate frame.
 */
export function getModelKeysForSex(sex: AnatomySexConfig): string[] {
  const shared = [
    'skeletal',
    'muscular',
    'nervous',
    'cardiovascular',
    'respiratory',
    'digestive',
    'urinary',
    'endocrine',
    'lymphatic',
  ];

  if (sex === 'female') {
    return [
      ...shared,
      'integumentary_female',
      'female_pelvis',
      'female_reproductive',
      'female_bladder',
      'female_spinal_cord',
      'lymph_nodes_female',
    ];
  }

  return [
    ...shared,
    'integumentary',
    'reproductive',
    'male_spinal_cord',
    'lymph_nodes_male',
  ];
}

/** Filters catalog parts to those anatomically applicable to the selected sex configuration. */
export function isPartActiveForSex(
  part: CatalogPart,
  sex: AnatomySexConfig,
): boolean {
  if (!part.sex || part.sex === 'shared') return true;
  return part.sex === sex;
}

/** Resolves a CatalogPart + catalog metadata into rich SelectedPartInfo. */
export function buildSelectedPartInfo(
  part: CatalogPart,
  catalog: AnatomyCatalog,
  activeSex?: AnatomySexConfig,
): SelectedPartInfo {
  const concept = catalog.concepts[part.conceptIndex];
  const relatedPartIds = catalog.parts
    .filter(
      (p) =>
        p.conceptIndex === part.conceptIndex &&
        p.id !== part.id &&
        (!activeSex || isPartActiveForSex(p, activeSex)),
    )
    .map((p) => p.id);

  return {
    id: part.id,
    conceptIndex: part.conceptIndex,
    name: part.name || concept?.name || part.id,
    group:
      concept?.name && concept.name !== part.name
        ? `${concept.name} • ${concept?.group ?? part.group}`
        : concept?.group ?? part.group,
    system: part.system,
    side: part.side,
    color: part.color,
    sex: part.sex,
    description: concept?.description ?? '',
    facts: concept?.facts ?? [],
    relatedPartIds,
  };
}
