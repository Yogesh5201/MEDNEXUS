'use client';

import * as THREE from 'three';
import type { AnatomySystem } from '@/types/anatomy';

const materialCache = new Map<string, THREE.MeshPhysicalMaterial>();

const SYSTEM_ROUGHNESS: Record<AnatomySystem, number> = {
  skeletal: 0.62,
  integumentary: 0.64,
  muscular: 0.48,
  cardiovascular: 0.36,
  digestive: 0.42,
  nervous: 0.52,
  respiratory: 0.5,
  urinary: 0.44,
  endocrine: 0.46,
  reproductive: 0.48,
  lymphatic: 0.46,
};

const CLEARCOAT_SYSTEMS = new Set<AnatomySystem>([
  'cardiovascular',
  'digestive',
  'urinary',
  'respiratory',
  'lymphatic',
  'endocrine',
  'reproductive',
]);

/**
 * Returns a cached PBR material tuned to the tissue's anatomical category and color.
 */
export function getAnatomicalMaterial(
  system: AnatomySystem,
  hexColor: string,
  opacity: number,
): THREE.MeshPhysicalMaterial {
  const clampedOpacity = Math.max(0.05, Math.min(1, Number(opacity.toFixed(2))));
  const key = `${system}|${hexColor}|${clampedOpacity}`;
  const cached = materialCache.get(key);
  if (cached) return cached;

  const isTransparent = clampedOpacity < 0.99;
  const isMannequin = system === 'integumentary';
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(isMannequin ? '#cfd6df' : hexColor),
    roughness: SYSTEM_ROUGHNESS[system] ?? 0.48,
    metalness: isMannequin ? 0.04 : 0.0,
    clearcoat: CLEARCOAT_SYSTEMS.has(system) ? 0.3 : system === 'muscular' ? 0.14 : 0.0,
    clearcoatRoughness: 0.42,
    sheen: system === 'muscular' ? 0.35 : 0.0,
    sheenColor: new THREE.Color('#ff9a8a'),
    sheenRoughness: 0.6,
    transparent: isTransparent,
    opacity: clampedOpacity,
    depthWrite: !isTransparent,
    side: THREE.FrontSide,
  });

  materialCache.set(key, mat);
  return mat;
}

export const SELECTED_HIGHLIGHT_MATERIAL = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color('#00e5bf'),
  emissive: new THREE.Color('#009e7f'),
  emissiveIntensity: 0.48,
  roughness: 0.32,
  clearcoat: 0.45,
});

export const HOVER_HIGHLIGHT_MATERIAL = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color('#47f5d5'),
  emissive: new THREE.Color('#00b894'),
  emissiveIntensity: 0.28,
  roughness: 0.38,
  clearcoat: 0.3,
});
