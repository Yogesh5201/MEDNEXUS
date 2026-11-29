'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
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

function computeLiveOrientationLabel(
  camera: THREE.Camera,
  target: THREE.Vector3,
): string {
  const dir = camera.position.clone().sub(target);
  if (dir.lengthSq() < 1e-6) return 'Anterior View (Front)';
  dir.normalize();
  if (dir.y > 0.78) return 'Superior View (Top)';
  if (dir.y < -0.78) return 'Inferior View (Bottom)';
  const azDeg = (Math.atan2(dir.x, dir.z) * 180) / Math.PI;
  if (Math.abs(azDeg) <= 22) return 'Anterior View (Front)';
  if (Math.abs(azDeg) >= 158) return 'Posterior View (Back)';
  if (azDeg > 68 && azDeg < 112) return 'Left Lateral View';
  if (azDeg < -68 && azDeg > -112) return 'Right Lateral View';
  if (azDeg > 0 && azDeg < 90) return 'Anterior Left Oblique';
  if (azDeg < 0 && azDeg > -90) return 'Anterior Right Oblique';
  if (azDeg >= 90) return 'Posterior Left Oblique';
  return 'Posterior Right Oblique';
}

function CameraRig({
  controlsRef,
  onOrientationChange,
}: {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  onOrientationChange: (label: string) => void;
}) {
  const { camera } = useThree();
  const viewMode = useAnatomyStore((s) => s.viewMode);
  const cameraResetNonce = useAnatomyStore((s) => s.cameraResetNonce);
  const focusTarget = useAnatomyStore((s) => s.focusTarget);

  const isTransitioning = useRef(false);
  const desiredPos = useRef(new THREE.Vector3(0, 0.04, 2.75));
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));
  const lastLabelRef = useRef('Anterior View (Front)');

  useEffect(() => {
    const pos = VIEW_POSITIONS[viewMode];
    desiredPos.current.set(pos[0], pos[1], pos[2]);
    desiredTarget.current.set(0, 0, 0);
    isTransitioning.current = true;
    const lbl = VIEW_ORIENTATION_LABELS[viewMode];
    lastLabelRef.current = lbl;
    onOrientationChange(lbl);
  }, [viewMode, cameraResetNonce, onOrientationChange]);

  // Smoothly focus/zoom onto searched or selected structure while preserving direction feel
  useEffect(() => {
    if (!focusTarget) return;
    const targetVec = new THREE.Vector3(...focusTarget.position);
    const currentDir = camera.position
      .clone()
      .sub(controlsRef.current?.target ?? new THREE.Vector3(0, 0, 0));
    if (currentDir.lengthSq() < 0.001) {
      currentDir.set(0, 0.08, 1);
    }
    currentDir.normalize();

    const dist = Math.max(0.42, Math.min(2.1, focusTarget.radius * 5.2 + 0.32));
    desiredTarget.current.copy(targetVec);
    desiredPos.current.copy(targetVec).addScaledVector(currentDir, dist);
    isTransitioning.current = true;
  }, [focusTarget, camera, controlsRef]);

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
    if (controlsRef.current) {
      const nextLabel = computeLiveOrientationLabel(
        camera,
        controlsRef.current.target,
      );
      if (nextLabel !== lastLabelRef.current) {
        lastLabelRef.current = nextLabel;
        onOrientationChange(nextLabel);
      }
    }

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
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const loadingSystems = useAnatomyStore((s) => s.loadingSystems);
  const [orientationLabel, setOrientationLabel] = useState(
    VIEW_ORIENTATION_LABELS.front,
  );

  return (
    <div className="absolute inset-0">
      <Suspense fallback={<SceneLoader />}>
        <Canvas
          shadows={{ type: THREE.PCFShadowMap }}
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
          <CameraRig
            controlsRef={controlsRef}
            onOrientationChange={setOrientationLabel}
          />

          <OrbitControls
            ref={controlsRef}
            enablePan={true}
            enableZoom={true}
            enableRotate={true}
            autoRotate={false}
            enableDamping={true}
            dampingFactor={0.08}
            minDistance={0.22}
            maxDistance={5.5}
            target={[0, 0, 0]}
          />
        </Canvas>
      </Suspense>

      {/* Top-left anatomical orientation indicator + interaction hint + lazy-load indicator */}
      <div className="absolute top-3 left-3 z-10 pointer-events-none hidden sm:flex flex-col gap-1.5">
        <div className="px-2.5 py-1 rounded-lg bg-[#131b2e]/85 border border-[#1e293b] backdrop-blur-sm text-[10px] text-[#cbd5e1] font-medium w-fit">
          {sexConfig === 'female' ? 'Female Anatomy' : 'Male Anatomy'} • {orientationLabel}
        </div>
        <span className="hidden xl:block text-[10px] text-[#64748b] pl-0.5">
          Drag to rotate • Scroll to zoom • Right-drag to pan • Click structure
        </span>
        {loadingSystems.length > 0 && (
          <div className="px-2.5 py-1 rounded-lg bg-[#00d4aa]/15 border border-[#00d4aa]/40 text-[10px] text-[#00d4aa] font-medium w-fit">
            Loading 3D anatomical layers...
          </div>
        )}
      </div>
    </div>
  );
}
