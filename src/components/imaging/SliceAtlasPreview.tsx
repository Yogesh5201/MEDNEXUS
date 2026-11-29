'use client';

import { Suspense, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadModelFile } from '@/components/anatomy/anatomy-loader';
import type { AnatomySexConfig } from '@/types/anatomy';

function setupEnv(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(gl);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();
}

function CrossSectionBody({
  normalizedY,
  sexConfig,
}: {
  normalizedY: number;
  sexConfig: AnatomySexConfig;
}) {
  const [models, setModels] = useState<Record<string, THREE.Group>>({});

  useEffect(() => {
    let active = true;
    const keys = [
      'skeletal',
      'cardiovascular',
      'respiratory',
      'digestive',
      'nervous',
      'urinary',
      sexConfig === 'female' ? 'female_pelvis' : 'integumentary',
      sexConfig === 'female' ? 'female_reproductive' : 'reproductive',
    ];
    Promise.all(keys.map(async (k) => [k, (await loadModelFile(k)).clone()] as const))
      .then((entries) => {
        if (!active) return;
        const map: Record<string, THREE.Group> = {};
        for (const [k, g] of entries) {
          g.visible = true;
          g.traverse((o) => {
            o.visible = true;
            if ((o as THREE.Mesh).isMesh) {
              const m = o as THREE.Mesh;
              const isBone = k === 'skeletal' || k === 'female_pelvis';
              const isSkin = k === 'integumentary';
              m.material = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color(
                  isBone
                    ? '#e2dac8'
                    : k === 'cardiovascular'
                      ? '#ef4444'
                      : k === 'respiratory'
                        ? '#60a5fa'
                        : k === 'digestive'
                          ? '#f59e0b'
                          : k === 'nervous'
                            ? '#eab308'
                            : isSkin
                              ? '#94a3b8'
                              : '#ec4899',
                ),
                roughness: 0.55,
                transparent: true,
                opacity: isSkin ? 0.14 : isBone ? 0.42 : 0.85,
                depthWrite: !isSkin,
              });
            }
          });
          map[k] = g;
        }
        setModels(map);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [sexConfig]);

  // Body extends vertically from y = -0.82 (feet) to y = +0.84 (crown)
  const sliceY = -0.82 + normalizedY * 1.66;

  return (
    <group>
      <group position={[-0.0006, -0.82, -0.0965]}>
        {Object.entries(models).map(([k, grp]) => (
          <primitive key={k} object={grp} />
        ))}
      </group>

      {/* Active Axial Slice Plane Marker */}
      <group position={[0, sliceY, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.72, 0.44]} />
          <meshBasicMaterial
            color="#00d4aa"
            transparent
            opacity={0.22}
            side={THREE.DoubleSide}
          />
        </mesh>
        <lineLoop rotation={[-Math.PI / 2, 0, 0]}>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              args={[
                new Float32Array([
                  -0.36, -0.22, 0,
                  0.36, -0.22, 0,
                  0.36, 0.22, 0,
                  -0.36, 0.22, 0,
                ]),
                3,
              ]}
            />
          </bufferGeometry>
          <lineBasicMaterial color="#00f5cc" />
        </lineLoop>
      </group>
    </group>
  );
}

export default function SliceAtlasPreview({
  normalizedY,
  sexConfig,
}: {
  normalizedY: number;
  sexConfig: AnatomySexConfig;
}) {
  return (
    <div className="relative w-full h-[360px] lg:h-[420px] rounded-xl bg-[#070b14] border border-[#1e293b] overflow-hidden">
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center text-xs text-[#64748b]">
            Loading 3D slice plane...
          </div>
        }
      >
        <Canvas
          camera={{ position: [0.65, 0.35, 2.2], fov: 36, near: 0.05, far: 20 }}
          gl={{ alpha: true, antialias: true }}
          onCreated={({ gl, scene }) => setupEnv(gl, scene)}
        >
          <hemisphereLight args={['#dfe9f2', '#1a1410', 0.5]} />
          <directionalLight position={[1.5, 2.5, 2.2]} intensity={1.3} />
          <CrossSectionBody normalizedY={normalizedY} sexConfig={sexConfig} />
          <OrbitControls
            enableDamping
            dampingFactor={0.08}
            minDistance={0.6}
            maxDistance={4.2}
            target={[0, 0.08, 0]}
          />
        </Canvas>
      </Suspense>
      <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#0f1629]/90 border border-[#1e293b] text-[10px] text-[#00d4aa] font-medium pointer-events-none">
        3D Axial Plane Locator • Drag to Orbit
      </div>
    </div>
  );
}
