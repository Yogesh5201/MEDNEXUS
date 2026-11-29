'use client';

import * as THREE from 'three';
import type { AnatomySystem } from '@/types/anatomy';

const materialCache = new Map<string, THREE.MeshPhysicalMaterial>();

const SYSTEM_ROUGHNESS: Record<AnatomySystem, number> = {
  skeletal: 0.62,
  integumentary: 0.66,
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

const BACKGROUND_NEUTRAL_COLOR = new THREE.Color('#8394ab');

/**
 * Returns a cached PBR material tuned to the tissue's anatomical category, color,
 * opacity, and whether it is serving as a softly faded background context system.
 */
export function getAnatomicalMaterial(
  system: AnatomySystem,
  hexColor: string,
  opacity: number,
  isBackground = false,
  doubleSide = false,
): THREE.MeshPhysicalMaterial {
  const clampedOpacity = Math.max(0.03, Math.min(1, Number(opacity.toFixed(2))));
  const key = `${system}|${hexColor}|${clampedOpacity}|${isBackground ? 'bg' : 'fg'}|${doubleSide ? '2s' : '1s'}`;
  const cached = materialCache.get(key);
  if (cached) return cached;

  const isTransparent = clampedOpacity < 0.99;
  const isMannequin = system === 'integumentary';
  const baseColor = new THREE.Color(isMannequin ? '#cfd6df' : hexColor);
  if (isBackground && !isMannequin) {
    baseColor.lerp(BACKGROUND_NEUTRAL_COLOR, 0.58);
  }

  const mat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    roughness: isBackground ? 0.72 : SYSTEM_ROUGHNESS[system] ?? 0.48,
    metalness: isMannequin ? 0.04 : 0.0,
    clearcoat:
      isBackground
        ? 0.0
        : CLEARCOAT_SYSTEMS.has(system)
          ? 0.3
          : system === 'muscular'
            ? 0.14
            : 0.0,
    clearcoatRoughness: 0.42,
    sheen: !isBackground && system === 'muscular' ? 0.35 : 0.0,
    sheenColor: new THREE.Color('#ff9a8a'),
    sheenRoughness: 0.6,
    transparent: isTransparent,
    opacity: clampedOpacity,
    depthWrite: !isTransparent,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  materialCache.set(key, mat);
  return mat;
}

export const SELECTED_HIGHLIGHT_MATERIAL = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color('#00f5cc'),
  emissive: new THREE.Color('#00b894'),
  emissiveIntensity: 0.65,
  roughness: 0.28,
  clearcoat: 0.45,
  side: THREE.DoubleSide,
});

export const HOVER_HIGHLIGHT_MATERIAL = new THREE.MeshPhysicalMaterial({
  color: new THREE.Color('#47f5d5'),
  emissive: new THREE.Color('#00b894'),
  emissiveIntensity: 0.28,
  roughness: 0.38,
  clearcoat: 0.3,
});
