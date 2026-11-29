'use client';

import { Suspense, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import RealHumanBodyModel from './RealHumanBodyModel';
import { useAnatomyStore } from '@/store/anatomy-store';
import type { ViewMode } from '@/types/anatomy';

const VIEW_POSITIONS: Record<ViewMode, [number, number, number]> = {
  front: [0, 0.04, 2.75],
  back: [0, 0.04, -2.75],
  left: [2.75, 0.04, 0],
  right: [-2.75, 0.04, 0],
  top: [0, 2.85, 0.35],
};

const VIEW_ORIENTATION_LABELS: Record<ViewMode, string> = {
  front: 'Anterior View (Front)',
  back: 'Posterior View (Back)',
  left: 'Left Lateral View',
  right: 'Right Lateral View',
  top: 'Superior View (Top)',
};

function setupStudioEnvironment(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(gl);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  scene.environmentIntensity = 0.52;
  pmrem.dispose();
}

function CameraRig({
  controlsRef,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();
  const viewMode = useAnatomyStore((s) => s.viewMode);
  const cameraResetNonce = useAnatomyStore((s) => s.cameraResetNonce);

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
    const stopTransition = () => {
      isTransitioning.current = false;
    };
    controls.addEventListener('start', stopTransition);
    return () => {
      controls.removeEventListener('start', stopTransition);
    };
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

function SceneLoader() {
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-[#00d4aa] border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-[#64748b]">Loading anatomical 3D viewport...</span>
      </div>
    </div>
  );
}

export default function AnatomyScene() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const viewMode = useAnatomyStore((s) => s.viewMode);
  const loadingSystems = useAnatomyStore((s) => s.loadingSystems);

  return (
    <div className="absolute inset-0">
      <Suspense fallback={<SceneLoader />}>
        <Canvas
          shadows
          camera={{ position: [0, 0.04, 2.75], fov: 38, near: 0.02, far: 40 }}
          gl={{
            alpha: true,
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          dpr={[1, 2]}
          style={{ background: 'transparent' }}
          onCreated={({ gl, scene }) => setupStudioEnvironment(gl, scene)}
          onPointerMissed={() => selectPart(null)}
        >
          {/* Studio Medical Lighting */}
          <hemisphereLight args={['#dfe9f2', '#1a1410', 0.35]} />
          <directionalLight
            position={[1.8, 3.2, 2.6]}
            intensity={1.55}
            color="#fff6eb"
            castShadow
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
          />
          <directionalLight position={[-2.2, 1.6, -2.5]} intensity={1.0} color="#9fd0ff" />

          <RealHumanBodyModel />
          <CameraRig controlsRef={controlsRef} />

          <OrbitControls
            ref={controlsRef}
            enablePan={true}
            enableZoom={true}
            enableRotate={true}
            autoRotate={false}
            enableDamping={true}
            dampingFactor={0.08}
            minDistance={0.25}
            maxDistance={5.5}
            target={[0, 0, 0]}
          />
        </Canvas>
      </Suspense>

      {/* Top-left anatomical orientation indicator + lazy-load indicator */}
      <div className="absolute top-3 left-3 z-10 pointer-events-none hidden sm:flex flex-col gap-1.5">
        <div className="px-2.5 py-1 rounded-lg bg-[#131b2e]/85 border border-[#1e293b] backdrop-blur-sm text-[10px] text-[#cbd5e1] font-medium">
          {VIEW_ORIENTATION_LABELS[viewMode]}
        </div>
        {loadingSystems.length > 0 && (
          <div className="px-2.5 py-1 rounded-lg bg-[#131b2e]/90 border border-[#00d4aa]/40 text-[10px] text-[#00d4aa] flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00d4aa] animate-ping" />
            <span>Loading {loadingSystems.join(', ')}...</span>
          </div>
        )}
      </div>
    </div>
  );
}
