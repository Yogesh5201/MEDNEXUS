'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { RotateCcw } from 'lucide-react';
import { cloneModelFile } from '@/components/anatomy/anatomy-loader';
import { useAnatomyStore } from '@/store/anatomy-store';
import { usePainStore } from '@/store/pain-store';
import type { PainLocation, ViewMode } from '@/types/anatomy';

const VIEW_POSITIONS: Record<ViewMode, [number, number, number]> = {
  front: [0, 0.04, 2.75],
  back: [0, 0.04, -2.75],
  left: [2.75, 0.04, 0],
  right: [-2.75, 0.04, 0],
  top: [0, 2.85, 0.35],
};

function severityColor(severity: number): string {
  if (severity >= 7) return '#ef4444';
  if (severity >= 4) return '#f59e0b';
  return '#22c55e';
}

function setupPainEnvironment(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(gl);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();
}

function PainCameraRig({
  controlsRef,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();
  const viewMode = usePainStore((s) => s.viewMode);
  const cameraResetNonce = usePainStore((s) => s.cameraResetNonce);

  const isTransitioning = useRef(false);
  const desiredPos = useRef(new THREE.Vector3(0, 0.04, 2.75));
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    const pos = VIEW_POSITIONS[viewMode];
    desiredPos.current.set(pos[0], pos[1], pos[2]);
    desiredTarget.current.set(0, 0, 0);
    isTransitioning.current = true;
  }, [viewMode, cameraResetNonce]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const stop = () => {
      isTransitioning.current = false;
    };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controlsRef]);

  useFrame((_, delta) => {
    if (!isTransitioning.current || !controlsRef.current) return;
    const lerpFactor = Math.min(1, delta * 5.5);
    camera.position.lerp(desiredPos.current, lerpFactor);
    controlsRef.current.target.lerp(desiredTarget.current, lerpFactor);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.015 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.015
    ) {
      camera.position.copy(desiredPos.current);
      controlsRef.current.target.copy(desiredTarget.current);
      controlsRef.current.update();
      isTransitioning.current = false;
    }
  });

  return null;
}

function PainMarker({
  entry,
  selected,
  onSelect,
}: {
  entry: PainLocation;
  selected: boolean;
  onSelect: () => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const color = severityColor(entry.severity);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const scale = selected
      ? 1.35 + Math.sin(clock.getElapsedTime() * 4.5) * 0.15
      : 1.0;
    meshRef.current.scale.setScalar(scale);
  });

  return (
    <group position={entry.position}>
      <mesh
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <sphereGeometry args={[0.022, 16, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={selected ? 0.9 : 0.45}
        />
      </mesh>
      {selected && (
        <Html position={[0, 0.055, 0]} center style={{ pointerEvents: 'none' }}>
          <div className="px-2 py-0.5 rounded-md bg-[#0a0e1a]/95 border border-white/30 text-[10px] text-white whitespace-nowrap shadow-lg">
            {entry.bodyRegion} • {entry.severity}/10
          </div>
        </Html>
      )}
    </group>
  );
}

function InteractivePainBody() {
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const entries = usePainStore((s) => s.entries);
  const selectedEntryId = usePainStore((s) => s.selectedEntryId);
  const draftPosition = usePainStore((s) => s.draftPosition);
  const draftRegion = usePainStore((s) => s.draftRegion);
  const setDraftPoint = usePainStore((s) => s.setDraftPoint);
  const selectEntry = usePainStore((s) => s.selectEntry);

  const [skinGroup, setSkinGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    const modelKey =
      sexConfig === 'female' ? 'integumentary_female' : 'integumentary';
    cloneModelFile(modelKey)
      .then((cloned) => {
        if (!active) return;
        cloned.traverse((obj) => {
          obj.visible = true;
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.material = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color('#cbd5e1'),
              roughness: 0.64,
              metalness: 0.04,
            });
          }
        });
        setSkinGroup(cloned);
      })
      .catch(() => null);
    return () => {
      active = false;
      document.body.style.cursor = 'auto';
    };
  }, [sexConfig]);

  const handleSurfaceClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const p = e.point;
    setDraftPoint([
      Number(p.x.toFixed(3)),
      Number(p.y.toFixed(3)),
      Number(p.z.toFixed(3)),
    ]);
  };

  return (
    <group>
      {skinGroup && (
        <group
          position={[-0.0006, -0.82, -0.0965]}
          onClick={handleSurfaceClick}
          onPointerOver={() => {
            document.body.style.cursor = 'crosshair';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <primitive object={skinGroup} />
        </group>
      )}

      {entries.map((entry) => (
        <PainMarker
          key={entry.id}
          entry={entry}
          selected={selectedEntryId === entry.id}
          onSelect={() => selectEntry(entry.id)}
        />
      ))}

      {draftPosition && (
        <group position={draftPosition}>
          <mesh>
            <sphereGeometry args={[0.024, 18, 18]} />
            <meshStandardMaterial
              color="#00d4aa"
              emissive="#00d4aa"
              emissiveIntensity={0.85}
            />
          </mesh>
          <Html position={[0, 0.06, 0]} center style={{ pointerEvents: 'none' }}>
            <div className="px-2.5 py-1 rounded-md bg-[#0a0e1a]/95 border border-[#00d4aa] text-[10px] text-[#00d4aa] font-medium whitespace-nowrap shadow-lg">
              New Pin: {draftRegion}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
];

export default function PainBodyScene() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const setSexConfig = useAnatomyStore((s) => s.setSexConfig);
  const viewMode = usePainStore((s) => s.viewMode);
  const setViewMode = usePainStore((s) => s.setViewMode);
  const resetCamera = usePainStore((s) => s.resetCamera);

  return (
    <div className="absolute inset-0 bg-[#0a0e1a]">
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center text-xs text-[#64748b]">
            Loading 3D pain map...
          </div>
        }
      >
        <Canvas
          shadows={{ type: THREE.PCFShadowMap }}
          camera={{ position: [0, 0.04, 2.75], fov: 38, near: 0.02, far: 40 }}
          gl={{
            alpha: true,
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
          }}
          style={{ background: 'transparent' }}
          onCreated={({ gl, scene }) => setupPainEnvironment(gl, scene)}
        >
          <hemisphereLight args={['#dfe9f2', '#1a1410', 0.35]} />
          <directionalLight position={[1.8, 3.2, 2.6]} intensity={1.5} color="#fff6eb" />
          <directionalLight position={[-2.2, 1.6, -2.5]} intensity={1.0} color="#9fd0ff" />
          <InteractivePainBody />
          <PainCameraRig controlsRef={controlsRef} />
          <OrbitControls
            ref={controlsRef}
            enablePan
            enableZoom
            enableRotate
            enableDamping
            dampingFactor={0.08}
            minDistance={0.35}
            maxDistance={5.5}
            target={[0, 0, 0]}
          />
        </Canvas>
      </Suspense>

      {/* Top instruction overlay + Male/Female body selector */}
      <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center gap-2 pointer-events-none">
        <div
          role="group"
          aria-label="Pain body sex configuration"
          className="pointer-events-auto inline-flex items-center p-0.5 rounded-lg bg-[#131b2e]/95 border border-[#2d3a52]"
        >
          {(['male', 'female'] as const).map((sex) => (
            <button
              key={sex}
              type="button"
              onClick={() => setSexConfig(sex)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                sexConfig === sex
                  ? 'bg-[#00d4aa] text-[#0a0e1a]'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              {sex === 'male' ? 'Male' : 'Female'}
            </button>
          ))}
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-[#131b2e]/90 border border-[#1e293b] backdrop-blur-sm">
          <span className="text-[11px] text-[#cbd5e1]">
            Click directly on the 3D body to place a pain marker • Drag to rotate
          </span>
        </div>
      </div>

      {/* Bottom camera controls */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10">
        <div className="glass-card px-2.5 py-1.5 flex items-center gap-1.5 shadow-xl">
          {VIEW_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                viewMode === m.id
                  ? 'bg-[#00d4aa] text-[#0a0e1a]'
                  : 'text-[#94a3b8] hover:text-white hover:bg-[#1a2342]'
              }`}
            >
              {m.label}
            </button>
          ))}
          <button
            type="button"
            onClick={resetCamera}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[#94a3b8] hover:text-white hover:bg-[#1a2342] transition-colors"
            title="Reset camera"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}
