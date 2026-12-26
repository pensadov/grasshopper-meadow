/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, Suspense, useRef, useEffect, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { PerspectiveCamera, Environment, ContactShadows } from '@react-three/drei';
import { XR, createXRStore } from '@react-three/xr';
import * as THREE from 'three';
import { Grasshopper } from './components/Grasshopper';
import { Meadow } from './components/Meadow';
import { MeadowRealistic } from './components/Meadow_realistic';
import { MeadowWildlife } from './components/MeadowWildlife';
import { MeadowLandmarks } from './components/MeadowLandmarks';
import { AnalyzeScene, AnalyzeOverlay, AnalyzeModelId } from './components/AnalyzeMode';
import {
  EnvironmentMode,
  getTerrainHeight,
  getTerrainMeshHeight,
  WORLD_WALK_BOUND,
  LANDMARK_LOCATIONS,
  POND_CENTER,
  POND_WATER_Y,
  getPondRadiusAtAngle,
  isInsidePond,
  getDistanceToFootpath,
} from './components/terrainUtils';
import { mulberry32 } from './components/meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from './utils/device';
import { TimeOfDay, TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS } from './utils/atmosphere';
import { MeadowAudioEngine, FootstepSurface } from './utils/meadowAudio';
import { 
  ZoomIn, ZoomOut, RotateCcw, Bug, Zap, ZapOff, Leaf, Eye,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Glasses, Flame, Trees, Box,
  ChevronUp, ChevronDown, LocateFixed, Shuffle, Move, Microscope,
  Volume2, VolumeX, Sun, Sunrise, Sunset, Moon, Compass, Waves, Home
} from 'lucide-react';

const EYE_HEIGHT = 2.15;
const WALK_SPEED = 11.5;
const SPRINT_SPEED = 20.5;
const MIN_FOV = 20;
const MAX_FOV = 64;
const DEFAULT_FOV = 56;
const MIN_PITCH = -1.08;
const MAX_PITCH = 1.05;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDelta = new THREE.Vector3();

type CameraGlideGoal = {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
};

type PlayerPose = {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
};

type NavStatus = {
  x: number;
  z: number;
  headingRad: number;
};

const CLEARING_POSE: PlayerPose = {
  x: 12,
  z: 12,
  yaw: Math.atan2(36, 38),
  pitch: -0.11,
};

const POND_OVERLOOK_POSE: PlayerPose = {
  x: -47,
  z: -71,
  yaw: Math.atan2(-POND_CENTER.x - 47, -POND_CENTER.z - 71),
  pitch: -0.15,
};

function clampPlayerXZ(x: number, z: number): [number, number] {
  let cx = THREE.MathUtils.clamp(x, -WORLD_WALK_BOUND, WORLD_WALK_BOUND);
  let cz = THREE.MathUtils.clamp(z, -WORLD_WALK_BOUND, WORLD_WALK_BOUND);
  // Keep player grounded on the shallow shore instead of walking into deep pond water
  if (isInsidePond(cx, cz, -1.2)) {
    const dx = cx - POND_CENTER.x;
    const dz = cz - POND_CENTER.z;
    const theta = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dz, dx) : 0.6;
    const shoreR = Math.max(2, getPondRadiusAtAngle(theta) - 1.1);
    cx = POND_CENTER.x + Math.cos(theta) * shoreR;
    cz = POND_CENTER.z + Math.sin(theta) * shoreR;
  }
  return [cx, cz];
}

function getStandingHeight(x: number, z: number, envMode: EnvironmentMode): number {
  const terrainY = getTerrainMeshHeight(x, z, envMode);
  if (envMode === 'realistic' && isInsidePond(x, z, 0.5)) {
    return Math.max(terrainY, POND_WATER_Y - 0.12) + EYE_HEIGHT;
  }
  return terrainY + EYE_HEIGHT;
}

const SHADE_SPOTS = (() => {
  const spots = [
    { pos: [16, 0, 16], radius: 3.5, type: 'rock' },
    { pos: [-20, 0, -10], radius: 4.5, type: 'leaf' },
    { pos: [10, 0, -24], radius: 3, type: 'rock' },
    { pos: [-24, 0, 20], radius: 4, type: 'leaf' },
    { pos: [24, 0, -8], radius: 3.5, type: 'leaf' },
    { pos: [-6, 0, 26], radius: 3, type: 'rock' },
  ];

  // Deterministically scatter additional rocks and fern clusters across the outer hills & valleys
  const rng = mulberry32(42073);
  const extraCount = 32;
  for (let i = 0; i < extraCount; i++) {
    const angle = (i / extraCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const radius = 44 + Math.sqrt((i + 0.5) / extraCount) * 195 + (rng() - 0.5) * 18;
    const x = THREE.MathUtils.clamp(Math.cos(angle) * radius, -238, 238);
    const z = THREE.MathUtils.clamp(Math.sin(angle) * radius, -238, 238);
    if (isInsidePond(x, z, 4.5) || getDistanceToFootpath(x, z) < 3.8) continue;
    const spotRadius = 2.8 + rng() * 2.2;
    const type = rng() < 0.45 ? 'rock' : 'leaf';
    spots.push({ pos: [x, 0, z], radius: spotRadius, type });
  }
  return spots;
})();

type MovementState = {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  rotateLeft: boolean;
  rotateRight: boolean;
  sprint: boolean;
};

// Grounded first-person walking camera bound to the meadow floor
const FirstPersonRig = ({
  zoomFov,
  setZoomFov,
  fovTargetRef,
  glideGoalRef,
  followMode,
  followedBugId,
  onBreakFollow,
  positionsRef,
  movement,
  envMode,
  savedPoseRef,
  playerFocusRef,
  playerPosRef,
  playerMoveDirRef,
  onNavUpdate,
  onFootstep,
}: {
  zoomFov: number;
  setZoomFov: (v: number) => void;
  fovTargetRef: React.MutableRefObject<number | null>;
  glideGoalRef: React.MutableRefObject<CameraGlideGoal | null>;
  followMode: boolean;
  followedBugId: number | null;
  onBreakFollow: () => void;
  positionsRef: React.MutableRefObject<Map<number, THREE.Vector3>>;
  movement: MovementState;
  envMode: EnvironmentMode;
  savedPoseRef: React.MutableRefObject<PlayerPose>;
  playerFocusRef: React.MutableRefObject<THREE.Vector3>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerMoveDirRef: React.MutableRefObject<THREE.Vector3>;
  onNavUpdate: (nav: NavStatus) => void;
  onFootstep?: (isSprint: boolean, surface: FootstepSurface) => void;
}) => {
  const { camera, gl } = useThree();
  const posXRef = useRef(savedPoseRef.current.x);
  const posZRef = useRef(savedPoseRef.current.z);
  const currentYRef = useRef(getStandingHeight(savedPoseRef.current.x, savedPoseRef.current.z, envMode));
  const yawRef = useRef(savedPoseRef.current.yaw);
  const pitchRef = useRef(savedPoseRef.current.pitch);
  const targetYawRef = useRef(savedPoseRef.current.yaw);
  const targetPitchRef = useRef(savedPoseRef.current.pitch);
  const walkPhaseRef = useRef(0);
  const walkBobRef = useRef(0);
  const wasWalkingRef = useRef(false);
  const lastStepCycleRef = useRef(0);
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0, id: -1 });
  const lastUiSyncRef = useRef(0);
  const lastNavSyncRef = useRef(0);
  const lastReportedNavRef = useRef<NavStatus>({
    x: savedPoseRef.current.x,
    z: savedPoseRef.current.z,
    headingRad: -savedPoseRef.current.yaw,
  });

  // Sync camera immediately on mount (e.g. when returning from Analyze mode)
  useEffect(() => {
    const pose = savedPoseRef.current;
    posXRef.current = pose.x;
    posZRef.current = pose.z;
    yawRef.current = pose.yaw;
    pitchRef.current = pose.pitch;
    targetYawRef.current = pose.yaw;
    targetPitchRef.current = pose.pitch;
    const eyeY = getStandingHeight(pose.x, pose.z, envMode);
    currentYRef.current = eyeY;

    camera.rotation.order = 'YXZ';
    camera.position.set(pose.x, eyeY, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
  }, [camera, envMode, savedPoseRef]);

  // Smooth click-and-drag / touch-drag look + scroll wheel optical FOV zoom
  useEffect(() => {
    const dom = gl.domElement;
    dom.style.touchAction = 'none';
    dom.style.cursor = 'grab';

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isDraggingRef.current = true;
      lastPointerRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dom.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current || e.pointerId !== lastPointerRef.current.id) return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current.x = e.clientX;
      lastPointerRef.current.y = e.clientY;

      if (Math.abs(dx) + Math.abs(dy) > 0) {
        glideGoalRef.current = null;
      }

      const sens = e.pointerType === 'touch' ? 0.0046 : 0.0032;
      targetYawRef.current -= dx * sens;
      targetPitchRef.current = THREE.MathUtils.clamp(
        targetPitchRef.current - dy * sens,
        MIN_PITCH,
        MAX_PITCH
      );
    };

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== lastPointerRef.current.id) return;
      isDraggingRef.current = false;
      lastPointerRef.current.id = -1;
      dom.style.cursor = 'grab';
    };

    const onWheel = (e: WheelEvent) => {
      const persp = camera as THREE.PerspectiveCamera;
      if (!persp.isPerspectiveCamera) return;
      const baseFov = fovTargetRef.current ?? persp.fov;
      const step = Math.sign(e.deltaY) * 3.2;
      const next = THREE.MathUtils.clamp(baseFov + step, MIN_FOV, MAX_FOV);
      fovTargetRef.current = next;
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    dom.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      dom.style.cursor = '';
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [camera, gl, fovTargetRef, glideGoalRef]);

  useFrame((state, delta) => {
    if (gl.xr.isPresenting) return;
    const dt = Math.min(delta, 0.1);
    const now = state.clock.getElapsedTime();

    let isWalking = false;

    // 1. Grounded Landmark / Reset smooth glide (always stays bound to terrain height)
    if (glideGoalRef.current) {
      const goal = glideGoalRef.current;
      const glideAlpha = 1 - Math.exp(-4.2 * dt);
      posXRef.current = THREE.MathUtils.lerp(posXRef.current, goal.x, glideAlpha);
      posZRef.current = THREE.MathUtils.lerp(posZRef.current, goal.z, glideAlpha);

      const yawDiff = Math.atan2(
        Math.sin(goal.yaw - targetYawRef.current),
        Math.cos(goal.yaw - targetYawRef.current)
      );
      targetYawRef.current += yawDiff * glideAlpha;
      targetPitchRef.current = THREE.MathUtils.lerp(targetPitchRef.current, goal.pitch, glideAlpha);

      if (
        Math.hypot(posXRef.current - goal.x, posZRef.current - goal.z) < 0.25 &&
        Math.abs(yawDiff) < 0.02
      ) {
        posXRef.current = goal.x;
        posZRef.current = goal.z;
        targetYawRef.current = goal.yaw;
        targetPitchRef.current = goal.pitch;
        glideGoalRef.current = null;
      }
    } else {
      // 2. First-Person Arrow/Keyboard Turning
      if (movement.rotateLeft || movement.rotateRight) {
        const turnSpeed = 1.9 * dt;
        if (movement.rotateLeft) targetYawRef.current += turnSpeed;
        if (movement.rotateRight) targetYawRef.current -= turnSpeed;
      }

      // 3. First-Person Walking & Strafing (WASD / Arrows / D-Pad)
      const isMovingInput = movement.forward || movement.backward || movement.left || movement.right;
      if (isMovingInput) {
        if (followMode) {
          onBreakFollow();
        }
        const yAngle = yawRef.current;
        _forward.set(-Math.sin(yAngle), 0, -Math.cos(yAngle));
        _right.set(Math.cos(yAngle), 0, -Math.sin(yAngle));

        _moveDelta.set(0, 0, 0);
        if (movement.forward) _moveDelta.add(_forward);
        if (movement.backward) _moveDelta.sub(_forward);
        if (movement.right) _moveDelta.add(_right);
        if (movement.left) _moveDelta.sub(_right);

        if (_moveDelta.lengthSq() > 0.0001) {
          _moveDelta.normalize();
          playerMoveDirRef.current.copy(_moveDelta);
          const speed = movement.sprint ? SPRINT_SPEED : WALK_SPEED;
          const [nx, nz] = clampPlayerXZ(
            posXRef.current + _moveDelta.x * speed * dt,
            posZRef.current + _moveDelta.z * speed * dt
          );
          posXRef.current = nx;
          posZRef.current = nz;
          isWalking = true;
        }
      } else if (followMode && followedBugId !== null) {
        // 4. Grounded First-Person Follow Mode: walk calmly behind grasshopper & track with gaze
        const bugPos = positionsRef.current.get(followedBugId);
        if (bugPos) {
          const dx = bugPos.x - posXRef.current;
          const dz = bugPos.z - posZRef.current;
          const horizDist = Math.hypot(dx, dz);
          const desiredDist = 3.5;

          if (horizDist > desiredDist + 0.35) {
            const step = Math.min(horizDist - desiredDist, WALK_SPEED * 1.15 * dt);
            const [nx, nz] = clampPlayerXZ(
              posXRef.current + (dx / horizDist) * step,
              posZRef.current + (dz / horizDist) * step
            );
            posXRef.current = nx;
            posZRef.current = nz;
            isWalking = step > 0.02;
          }

          if (!isDraggingRef.current && horizDist > 0.15) {
            const lookYaw = Math.atan2(-dx, -dz);
            const yawDiff = Math.atan2(
              Math.sin(lookYaw - targetYawRef.current),
              Math.cos(lookYaw - targetYawRef.current)
            );
            const dy = bugPos.y + 0.18 - currentYRef.current;
            const lookPitch = THREE.MathUtils.clamp(
              Math.atan2(dy, Math.max(0.5, horizDist)),
              MIN_PITCH,
              MAX_PITCH
            );
            const trackAlpha = 1 - Math.exp(-5.0 * dt);
            targetYawRef.current += yawDiff * trackAlpha;
            targetPitchRef.current = THREE.MathUtils.lerp(targetPitchRef.current, lookPitch, trackAlpha);
          }
        }
      }
    }

    // Smooth look damping
    const lookAlpha = 1 - Math.exp(-18 * dt);
    const yawStep = Math.atan2(
      Math.sin(targetYawRef.current - yawRef.current),
      Math.cos(targetYawRef.current - yawRef.current)
    );
    yawRef.current += yawStep * lookAlpha;
    pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, targetPitchRef.current, lookAlpha);

    // Subtle natural footsteps head-bob + soft footstep SFX synced to each stride trough
    if (isWalking) {
      if (!wasWalkingRef.current) {
        walkPhaseRef.current = Math.PI * 1.15;
        lastStepCycleRef.current = Math.floor((walkPhaseRef.current + Math.PI * 0.5) / (Math.PI * 2));
      }
      walkPhaseRef.current += dt * (movement.sprint ? 11.5 : 8.2);
      const stepCycle = Math.floor((walkPhaseRef.current + Math.PI * 0.5) / (Math.PI * 2));
      if (stepCycle > lastStepCycleRef.current) {
        lastStepCycleRef.current = stepCycle;
        if (onFootstep) {
          const surface: FootstepSurface =
            envMode === 'realistic' && getDistanceToFootpath(posXRef.current, posZRef.current) < 2.15
              ? 'path'
              : 'grass';
          onFootstep(movement.sprint, surface);
        }
      }
      const desiredBob = Math.sin(walkPhaseRef.current) * 0.055;
      walkBobRef.current = THREE.MathUtils.lerp(walkBobRef.current, desiredBob, 1 - Math.exp(-12 * dt));
    } else {
      walkBobRef.current = THREE.MathUtils.lerp(walkBobRef.current, 0, 1 - Math.exp(-10 * dt));
    }
    wasWalkingRef.current = isWalking;

    // Bind camera height tightly to the ground surface directly underfoot
    const desiredEyeY = getStandingHeight(posXRef.current, posZRef.current, envMode);
    currentYRef.current = THREE.MathUtils.lerp(
      currentYRef.current,
      desiredEyeY,
      1 - Math.exp(-16 * dt)
    );

    camera.rotation.order = 'YXZ';
    camera.position.set(posXRef.current, currentYRef.current + walkBobRef.current, posZRef.current);
    camera.rotation.set(pitchRef.current, yawRef.current, 0);

    // 5. Smooth Optical FOV Zoom (scroll wheel & zoom slider without lifting off the ground)
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.isPerspectiveCamera && fovTargetRef.current !== null) {
      const targetFov = THREE.MathUtils.clamp(fovTargetRef.current, MIN_FOV, MAX_FOV);
      const nextFov = THREE.MathUtils.lerp(persp.fov, targetFov, 1 - Math.exp(-12 * dt));
      if (Math.abs(nextFov - persp.fov) > 0.01) {
        persp.fov = nextFov;
        persp.updateProjectionMatrix();
      }
      if (Math.abs(nextFov - targetFov) < 0.05) {
        persp.fov = targetFov;
        persp.updateProjectionMatrix();
        fovTargetRef.current = null;
      }
    }

    // Focus point slightly ahead of the player so grasshoppers & streamed grass stay richly populated in view
    const fwdX = -Math.sin(yawRef.current);
    const fwdZ = -Math.cos(yawRef.current);
    const focusX = THREE.MathUtils.clamp(posXRef.current + fwdX * 8, -WORLD_WALK_BOUND, WORLD_WALK_BOUND);
    const focusZ = THREE.MathUtils.clamp(posZRef.current + fwdZ * 8, -WORLD_WALK_BOUND, WORLD_WALK_BOUND);
    playerFocusRef.current.set(focusX, getTerrainMeshHeight(focusX, focusZ, envMode), focusZ);
    playerPosRef.current.set(posXRef.current, currentYRef.current - EYE_HEIGHT, posZRef.current);

    savedPoseRef.current = {
      x: posXRef.current,
      z: posZRef.current,
      yaw: yawRef.current,
      pitch: pitchRef.current,
    };

    // Throttled compass & location sync (~11fps)
    if (now - lastNavSyncRef.current >= 0.09) {
      const headingRad = -yawRef.current;
      const prev = lastReportedNavRef.current;
      const movedSq =
        (posXRef.current - prev.x) * (posXRef.current - prev.x) +
        (posZRef.current - prev.z) * (posZRef.current - prev.z);
      const headingDiff = Math.abs(
        Math.atan2(Math.sin(headingRad - prev.headingRad), Math.cos(headingRad - prev.headingRad))
      );
      if (movedSq > 0.45 || headingDiff > 0.02) {
        const nextNav = { x: posXRef.current, z: posZRef.current, headingRad };
        lastReportedNavRef.current = nextNav;
        lastNavSyncRef.current = now;
        onNavUpdate(nextNav);
      }
    }

    // Sync optical zoom FOV back to UI slider (~15fps)
    if (persp.isPerspectiveCamera && now - lastUiSyncRef.current > 0.065) {
      if (Math.abs(persp.fov - zoomFov) > 0.15) {
        setZoomFov(persp.fov);
        lastUiSyncRef.current = now;
      }
    }
  });

  return null;
};

// Component to show a pulsing circle under the followed bug
const TargetIndicator = ({ 
  enabled, 
  targetId, 
  positionsRef,
  envMode
}: { 
  enabled: boolean, 
  targetId: number | null, 
  positionsRef: React.MutableRefObject<Map<number, THREE.Vector3>>,
  envMode: EnvironmentMode
}) => {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (!enabled || targetId === null || !meshRef.current) {
      if (meshRef.current) meshRef.current.visible = false;
      return;
    }

    const targetPos = positionsRef.current.get(targetId);
    if (targetPos) {
      meshRef.current.visible = true;
      const groundY = getTerrainMeshHeight(targetPos.x, targetPos.z, envMode);
      // Keep it just above the ground surface to avoid z-fighting
      meshRef.current.position.set(targetPos.x, groundY + 0.03, targetPos.z);
      
      // Fixed scale (no pulsing)
      meshRef.current.scale.set(1, 1, 1);
      
      // Slow rotation
      meshRef.current.rotation.z = state.clock.getElapsedTime() * 0.5;
    } else {
      meshRef.current.visible = false;
    }
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.42, 0.52, 32]} />
      <meshBasicMaterial color="#3b82f6" transparent opacity={0.6} side={THREE.DoubleSide} />
    </mesh>
  );
};

const store = createXRStore({ emulate: false, offerSession: false });

const FirstFrameWatcher = ({ onFirstFrame }: { onFirstFrame: () => void }) => {
  const firedRef = useRef(false);
  useFrame(() => {
    if (!firedRef.current) {
      firedRef.current = true;
      onFirstFrame();
    }
  });
  return null;
};

class SceneErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }
  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 w-full h-dvh bg-sky-100 flex flex-col items-center justify-center gap-3 p-6 text-center text-slate-700 font-sans">
          <p className="text-sm font-semibold">The 3D meadow view hit a graphics error.</p>
          {this.state.errorMessage && (
            <p className="max-w-xs break-words rounded-lg bg-white/80 px-3 py-2 font-mono text-[11px] text-rose-700 border border-rose-200">
              {this.state.errorMessage}
            </p>
          )}
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl bg-lime-600 text-white text-xs font-bold uppercase tracking-wider shadow"
          >
            Reload Scene
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const urlParams = useMemo(
    () => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null),
    []
  );
  const initialMode: 'easy' | 'hard' =
    urlParams?.get('mode') === 'easy' ? 'easy' : 'hard';
  const initialEnv: EnvironmentMode =
    urlParams?.get('env') === 'basic' ? 'basic' : 'realistic';
  const rawTimeParam = urlParams?.get('time');
  const initialTimeOfDay: TimeOfDay =
    rawTimeParam === 'morning' ||
    rawTimeParam === 'afternoon' ||
    rawTimeParam === 'golden' ||
    rawTimeParam === 'dusk'
      ? rawTimeParam
      : 'golden';

  const [bugCount, setBugCount] = useState(12);
  const [jumpingEnabled, setJumpingEnabled] = useState(true);
  const [zoomFov, setZoomFov] = useState(DEFAULT_FOV);
  const [mode, setMode] = useState<'easy' | 'hard'>(initialMode);
  const [envMode, setEnvMode] = useState<EnvironmentMode>(initialEnv);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(initialTimeOfDay);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.45);
  const [jumpSfxEnabled, setJumpSfxEnabled] = useState(true);
  const [controlsCollapsed, setControlsCollapsed] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [glError, setGlError] = useState<string | null>(null);
  const [renderStalled, setRenderStalled] = useState(false);
  const [hasRenderedFrame, setHasRenderedFrame] = useState(false);
  const [diagStage, setDiagStage] = useState('mounting');
  const [glRendererInfo, setGlRendererInfo] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const [analyzeMode, setAnalyzeMode] = useState(false);
  const [analyzeModel, setAnalyzeModel] = useState<AnalyzeModelId>('lubber');
  const [analyzeVariant, setAnalyzeVariant] = useState(0);
  const analyzeControlsRef = useRef<any>(null);
  const startAtPond = urlParams?.get('goto') === 'pond';
  const initialPose: PlayerPose = startAtPond ? POND_OVERLOOK_POSE : CLEARING_POSE;
  const savedPoseRef = useRef<PlayerPose>({ ...initialPose });
  const initialStandingY = getStandingHeight(initialPose.x, initialPose.z, initialEnv);
  const [navStatus, setNavStatus] = useState<NavStatus>({
    x: initialPose.x,
    z: initialPose.z,
    headingRad: -initialPose.yaw,
  });
  const [followMode, setFollowMode] = useState(false);
  const [followedBugId, setFollowedBugId] = useState<number | null>(null);
  const [movement, setMovement] = useState<MovementState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    rotateLeft: false,
    rotateRight: false,
    sprint: false,
  });
  
  // Shared registry for collision detection & live player exploration focus
  const positionsRef = useRef<Map<number, THREE.Vector3>>(new Map());
  const playerFocusRef = useRef(
    new THREE.Vector3(
      initialPose.x - Math.sin(initialPose.yaw) * 8,
      getTerrainHeight(initialPose.x, initialPose.z, initialEnv),
      initialPose.z - Math.cos(initialPose.yaw) * 8
    )
  );
  const playerPosRef = useRef(
    new THREE.Vector3(
      initialPose.x,
      getTerrainMeshHeight(initialPose.x, initialPose.z, initialEnv),
      initialPose.z
    )
  );
  const playerMoveDirRef = useRef(new THREE.Vector3(-Math.sin(initialPose.yaw), 0, -Math.cos(initialPose.yaw)));
  const audioEngineRef = useRef<MeadowAudioEngine | null>(null);

  const getAudioEngine = useCallback(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new MeadowAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  const toggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      const engine = getAudioEngine();
      engine.setTimeOfDay(timeOfDay);
      engine.setVolume(audioVolume);
      engine.setJumpSfxEnabled(jumpSfxEnabled);
      engine.setEnabled(next && !analyzeMode);
      return next;
    });
  }, [getAudioEngine, timeOfDay, audioVolume, jumpSfxEnabled, analyzeMode]);

  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    engine.setEnabled(audioEnabled && !analyzeMode);
  }, [audioEnabled, analyzeMode]);

  useEffect(() => {
    audioEngineRef.current?.setVolume(audioVolume);
  }, [audioVolume]);

  useEffect(() => {
    audioEngineRef.current?.setJumpSfxEnabled(jumpSfxEnabled);
  }, [jumpSfxEnabled]);

  useEffect(() => {
    audioEngineRef.current?.setTimeOfDay(timeOfDay);
  }, [timeOfDay]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  const handleJumpSound = useCallback((distanceToPlayer: number, isFlight: boolean) => {
    audioEngineRef.current?.playJumpSound(distanceToPlayer, isFlight);
  }, []);

  const handleLandSound = useCallback(
    (distanceToPlayer: number, isFlight: boolean, hopHeight: number) => {
      audioEngineRef.current?.playLandSound(distanceToPlayer, isFlight, hopHeight);
    },
    []
  );

  const handleFootstep = useCallback((isSprint: boolean, surface: FootstepSurface) => {
    audioEngineRef.current?.playFootstepSound(isSprint, surface);
  }, []);
  
  // Shared camera zoom & landmark glide refs
  const fovTargetRef = useRef<number | null>(null);
  const glideGoalRef = useRef<CameraGlideGoal | null>(null);
  const enterAnalyzeMode = () => {
    setMovement({
      forward: false,
      backward: false,
      left: false,
      right: false,
      rotateLeft: false,
      rotateRight: false,
      sprint: false,
    });
    setAnalyzeModel(mode === 'easy' ? 'classic' : 'lubber');
    setAnalyzeVariant(0);
    setAnalyzeMode(true);
  };

  const exitAnalyzeMode = () => {
    setAnalyzeMode(false);
  };

  const handleAnalyzeModelChange = (nextModel: AnalyzeModelId) => {
    setAnalyzeModel(nextModel);
    setAnalyzeVariant(0);
  };

  const applyUiZoom = (nextFov: number) => {
    const clamped = THREE.MathUtils.clamp(nextFov, MIN_FOV, MAX_FOV);
    fovTargetRef.current = clamped;
    setZoomFov(clamped);
  };

  const handleResetView = () => {
    setFollowMode(false);
    fovTargetRef.current = DEFAULT_FOV;
    setZoomFov(DEFAULT_FOV);
    glideGoalRef.current = { ...CLEARING_POSE };
  };

  const handleVisitPond = () => {
    setFollowMode(false);
    fovTargetRef.current = DEFAULT_FOV;
    setZoomFov(DEFAULT_FOV);
    glideGoalRef.current = { ...POND_OVERLOOK_POSE };
  };

  const handleNextBug = () => {
    if (bugCount <= 1) return;
    setFollowedBugId((prev) => (prev === null ? 0 : (prev + 1) % bugCount));
  };

  // Sync Escape key exit while in Analyze mode
  useEffect(() => {
    if (!analyzeMode) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitAnalyzeMode();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
    };
  }, [analyzeMode]);

  // First-person keyboard controls (WASD walk/strafe, Shift fast walk, Arrow keys move/turn, R reset)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (analyzeMode || e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key.toLowerCase()) {
        case 'w': case 'arrowup': setMovement(m => ({ ...m, forward: true })); break;
        case 's': case 'arrowdown': setMovement(m => ({ ...m, backward: true })); break;
        case 'a': setMovement(m => ({ ...m, left: true })); break;
        case 'd': setMovement(m => ({ ...m, right: true })); break;
        case 'arrowleft': setMovement(m => ({ ...m, rotateLeft: true })); break;
        case 'arrowright': setMovement(m => ({ ...m, rotateRight: true })); break;
        case 'shift': setMovement(m => ({ ...m, sprint: true })); break;
        case 'r': handleResetView(); break;
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      switch (e.key.toLowerCase()) {
        case 'w': case 'arrowup': setMovement(m => ({ ...m, forward: false })); break;
        case 's': case 'arrowdown': setMovement(m => ({ ...m, backward: false })); break;
        case 'a': setMovement(m => ({ ...m, left: false })); break;
        case 'd': setMovement(m => ({ ...m, right: false })); break;
        case 'arrowleft': setMovement(m => ({ ...m, rotateLeft: false })); break;
        case 'arrowright': setMovement(m => ({ ...m, rotateRight: false })); break;
        case 'shift': setMovement(m => ({ ...m, sprint: false })); break;
      }
    };
    const handleBlur = () => {
      setMovement({
        forward: false,
        backward: false,
        left: false,
        right: false,
        rotateLeft: false,
        rotateRight: false,
        sprint: false,
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [analyzeMode]);

  // Pick a nearby bug to follow when mode is enabled
  useEffect(() => {
    if (followMode) {
      const fx = playerFocusRef.current.x;
      const fz = playerFocusRef.current.z;
      const candidates = Array.from({ length: bugCount }, (_, i) => {
        const pos = positionsRef.current.get(i);
        const distSq = pos ? (pos.x - fx) * (pos.x - fx) + (pos.z - fz) * (pos.z - fz) : Infinity;
        return { id: i, distSq };
      }).sort((a, b) => a.distSq - b.distSq);
      const poolSize = Math.min(5, candidates.length);
      setFollowedBugId(candidates[Math.floor(Math.random() * poolSize)]?.id ?? 0);
    } else {
      setFollowedBugId(null);
    }
  }, [followMode, bugCount]);

  const grasshoppers = useMemo(() => {
    // Plastic-constant R2 2D low-discrepancy sequence keeps every prefix (1..25) evenly spread
    const g = 1.324717957244746;
    const a1 = 1 / g;
    const a2 = 1 / (g * g);
    const seedX = Math.random();
    const seedZ = Math.random();
    const spread = 60; // [-30, 30] across the doubled meadow
    const minSpacing = 8.2;

    const coords: [number, number][] = [];
    for (let i = 0; i < 25; i++) {
      const u = (seedX + (i + 0.5) * a1) % 1;
      const v = (seedZ + (i + 0.5) * a2) % 1;
      let x = (u - 0.5) * spread + (Math.random() - 0.5) * 2.4;
      let z = (v - 0.5) * spread + (Math.random() - 0.5) * 2.4;
      x = THREE.MathUtils.clamp(x, -31, 31);
      z = THREE.MathUtils.clamp(z, -31, 31);

      // Gentle relaxation nudge if jitter brought a point close to an earlier one
      for (let pass = 0; pass < 4; pass++) {
        for (let j = 0; j < coords.length; j++) {
          const dx = x - coords[j][0];
          const dz = z - coords[j][1];
          const dist = Math.hypot(dx, dz);
          if (dist < minSpacing && dist > 0.001) {
            const push = (minSpacing - dist) * 0.55;
            x = THREE.MathUtils.clamp(x + (dx / dist) * push, -31, 31);
            z = THREE.MathUtils.clamp(z + (dz / dist) * push, -31, 31);
          }
        }
      }
      coords.push([x, z]);
    }

    // Build randomly ordered balanced pairs so any count shows a random mix of extra-hard & ultra-hard
    const hardVariants: ('extra-hard' | 'ultra-hard')[] = [];
    for (let p = 0; p < 13; p++) {
      if (Math.random() < 0.5) {
        hardVariants.push('extra-hard', 'ultra-hard');
      } else {
        hardVariants.push('ultra-hard', 'extra-hard');
      }
    }

    return coords.map(([x, z], i) => ({
      id: i,
      position: [x, 0, z] as [number, number, number],
      rotation: [0, Math.random() * Math.PI * 2, 0] as [number, number, number],
      scale: 0.52 + Math.random() * 0.24,
      hardVariant: hardVariants[i],
    }));
  }, []);

  const visibleGrasshoppers = grasshoppers.slice(0, bugCount);

  // Capture uncaught runtime errors / promise rejections for graphics diagnostics
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      const msg = event.message || String(event.error || 'Unknown error');
      setRuntimeError((prev) => prev || msg);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
      setRuntimeError((prev) => prev || reason);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  // Watchdog: surface diagnostics if no 3D frame renders within 6 seconds
  useEffect(() => {
    if (hasRenderedFrame || glError || contextLost) {
      setRenderStalled(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setRenderStalled(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [hasRenderedFrame, glError, contextLost, canvasKey]);

  const handleFirstFrame = useCallback(() => {
    setHasRenderedFrame(true);
    setRenderStalled(false);
    setDiagStage('rendering');
  }, []);

  const createRenderer = useCallback((defaultProps: any) => {
    const canvas = defaultProps.canvas as HTMLCanvasElement;
    let creationStatus = '';
    queueMicrotask(() => setDiagStage('creating-webgl'));

    if (canvas && typeof canvas.addEventListener === 'function') {
      canvas.addEventListener(
        'webglcontextcreationerror',
        (e: Event) => {
          const msg = (e as WebGLContextEvent).statusMessage;
          if (msg) creationStatus = msg;
        },
        false
      );
      canvas.addEventListener(
        'webglcontextlost',
        (e: Event) => {
          e.preventDefault();
          setDiagStage('context-lost');
          setContextLost(true);
        },
        false
      );
      canvas.addEventListener(
        'webglcontextrestored',
        () => {
          setDiagStage('context-restored');
          setContextLost(false);
        },
        false
      );
    }

    const attempts: THREE.WebGLRendererParameters[] = [
      {
        canvas,
        alpha: false,
        antialias: true,
        powerPreference: IS_MOBILE_DEVICE ? 'default' : 'high-performance',
        failIfMajorPerformanceCaveat: false,
      },
      {
        canvas,
        alpha: false,
        antialias: false,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
        precision: 'mediump',
      },
    ];

    let lastErr: unknown = null;
    for (const opts of attempts) {
      try {
        const renderer = new THREE.WebGLRenderer(opts);
        const w = canvas?.clientWidth || window.innerWidth || 300;
        const h = canvas?.clientHeight || window.innerHeight || 150;
        renderer.setSize(w, h, false);
        const glCtx = renderer.getContext();
        let rendererInfo = 'WebGL';
        try {
          const dbg = glCtx.getExtension('WEBGL_debug_renderer_info');
          const rendererName = dbg
            ? glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
            : glCtx.getParameter(glCtx.RENDERER);
          rendererInfo = String(rendererName || 'WebGL');
        } catch {
          rendererInfo = 'WebGL';
        }
        queueMicrotask(() => {
          setGlRendererInfo(rendererInfo);
          setDiagStage('webgl-ready');
        });
        return renderer;
      } catch (err) {
        lastErr = err;
      }
    }

    const errMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || 'Failed to create WebGL context');
    const fullMsg = creationStatus ? `${errMsg} (${creationStatus})` : errMsg;
    setDiagStage('webgl-failed');
    setGlError(fullMsg);
    throw lastErr instanceof Error ? lastErr : new Error(fullMsg);
  }, []);

  const handleUseBasicFallback = () => {
    setEnvMode('basic');
    setMode('easy');
    setBugCount((c) => Math.min(c, 6));
    setContextLost(false);
    setGlError(null);
    setRenderStalled(false);
    setHasRenderedFrame(false);
    setRuntimeError(null);
    setDiagStage('retrying-basic');
    setCanvasKey((k) => k + 1);
  };

  const showRecoveryOverlay = contextLost || Boolean(glError) || renderStalled;

  return (
    <SceneErrorBoundary>
    <div className={`fixed inset-0 w-full h-dvh overflow-hidden font-sans ${analyzeMode ? 'bg-[#e9eee4]' : 'bg-sky-100'}`}>
      {showRecoveryOverlay && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-sky-100/95 p-6 text-center text-slate-800">
          <p className="mb-2 text-sm font-semibold">
            {glError
              ? 'Could not start 3D graphics (WebGL)'
              : contextLost
              ? '3D graphics context was reset by your device'
              : '3D scene is taking too long to render'}
          </p>
          <p className="mb-3 max-w-xs text-xs text-slate-600">
            {glError
              ? 'If this tab previously crashed WebGL, closing and reopening it in Chrome usually clears the block. You can also try Basic Mode.'
              : 'Reload to restore the scene, or switch to the lighter Basic environment.'}
          </p>
          <div className="mb-4 max-w-xs break-words rounded-lg bg-white/80 px-3 py-2 text-left font-mono text-[10px] text-slate-600 border border-slate-200">
            <div>stage: {diagStage}</div>
            <div>mobile: {String(IS_MOBILE_DEVICE)} · env: {envMode} · bugs: {bugCount}</div>
            {glRendererInfo && <div>gpu: {glRendererInfo}</div>}
            {glError && <div className="text-rose-700">webgl: {glError}</div>}
            {runtimeError && <div className="text-rose-700">err: {runtimeError}</div>}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-lime-600 px-4 py-2 text-xs font-bold text-white shadow"
            >
              Reload Scene
            </button>
            <button
              onClick={handleUseBasicFallback}
              className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow border border-slate-200"
            >
              Use Basic Mode
            </button>
          </div>
        </div>
      )}
      {/* Single Shared 3D Scene Canvas */}
      {!glError && (
      <Canvas
        key={canvasKey}
        shadows={IS_MOBILE_DEVICE ? false : { type: THREE.PCFShadowMap }}
        dpr={[1, 1.5]}
        gl={createRenderer}
      >
        <color attach="background" args={[analyzeMode ? '#e9eee4' : TIME_OF_DAY_PRESETS[timeOfDay].backgroundColor]} />
        <FirstFrameWatcher onFirstFrame={handleFirstFrame} />
        <XR store={store}>
          {!analyzeMode ? (
            <>
              <FirstPersonRig
                zoomFov={zoomFov}
                setZoomFov={setZoomFov}
                fovTargetRef={fovTargetRef}
                glideGoalRef={glideGoalRef}
                followMode={followMode}
                followedBugId={followedBugId}
                onBreakFollow={() => setFollowMode(false)}
                positionsRef={positionsRef}
                movement={movement}
                envMode={envMode}
                savedPoseRef={savedPoseRef}
                playerFocusRef={playerFocusRef}
                playerPosRef={playerPosRef}
                playerMoveDirRef={playerMoveDirRef}
                onNavUpdate={setNavStatus}
                onFootstep={handleFootstep}
              />
              <TargetIndicator 
                enabled={followMode} 
                targetId={followedBugId} 
                positionsRef={positionsRef}
                envMode={envMode}
              />
              <PerspectiveCamera
                makeDefault
                position={[initialPose.x, initialStandingY, initialPose.z]}
                fov={DEFAULT_FOV}
                near={0.15}
                far={1400}
              />
            </>
          ) : (
            <AnalyzeScene
              model={analyzeModel}
              variant={analyzeVariant}
              controlsRef={analyzeControlsRef}
            />
          )}

          <group visible={!analyzeMode}>
            <Suspense fallback={null}>
              {envMode === 'basic' ? (
                <Meadow
                  shadeSpots={SHADE_SPOTS}
                  paused={analyzeMode}
                  playerFocusRef={playerFocusRef}
                  timeOfDay={timeOfDay}
                />
              ) : (
                <MeadowRealistic
                  shadeSpots={SHADE_SPOTS}
                  paused={analyzeMode}
                  playerFocusRef={playerFocusRef}
                  playerPosRef={playerPosRef}
                  bugPositionsRef={positionsRef}
                  timeOfDay={timeOfDay}
                />
              )}
              <MeadowLandmarks
                envMode={envMode}
                timeOfDay={timeOfDay}
                paused={analyzeMode}
              />
              <MeadowWildlife
                envMode={envMode}
                timeOfDay={timeOfDay}
                playerFocusRef={playerFocusRef}
                paused={analyzeMode}
              />
              {visibleGrasshoppers.map((gh) => (
                <Grasshopper 
                  key={gh.id}
                  id={gh.id}
                  position={gh.position} 
                  rotation={gh.rotation} 
                  scale={gh.scale} 
                  jumpingEnabled={jumpingEnabled}
                  allPositions={positionsRef}
                  shadeSpots={SHADE_SPOTS}
                  mode={mode}
                  hardVariant={gh.hardVariant}
                  envMode={envMode}
                  paused={analyzeMode}
                  playerFocusRef={playerFocusRef}
                  playerPosRef={playerPosRef}
                  playerMoveDirRef={playerMoveDirRef}
                  isFollowed={followMode && followedBugId === gh.id}
                  onJumpSound={handleJumpSound}
                  onLandSound={handleLandSound}
                />
              ))}
              {/* Standard shadows from directional light are used instead of ContactShadows for better stability */}
            </Suspense>
          </group>
        </XR>
      </Canvas>
      )}

      {analyzeMode ? (
        <AnalyzeOverlay
          selectedModel={analyzeModel}
          onModelChange={handleAnalyzeModelChange}
          variant={analyzeVariant}
          onVariantChange={setAnalyzeVariant}
          controlsRef={analyzeControlsRef}
          onExit={exitAnalyzeMode}
        />
      ) : (
      <>
      {/* UI Overlay */}
      <div className="absolute top-0 left-0 w-full h-full p-6 pointer-events-none">
        {/* Top Left Controls */}
        <div className="absolute top-6 left-6 pointer-events-auto flex flex-row items-start gap-2.5">
          <div 
            className="bg-white/80 backdrop-blur-md p-3 rounded-2xl shadow-xl border border-white/50 flex flex-col gap-2.5 min-w-[216px] max-h-[calc(100dvh-6.5rem)] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bug className="text-lime-600 w-4 h-4 shrink-0" />
                <h1 className="text-xs font-bold text-slate-800 uppercase tracking-tight whitespace-nowrap">Meadow Calm</h1>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={toggleAudio}
                  className={`p-1.5 rounded-lg transition-colors ${
                    audioEnabled
                      ? 'bg-lime-100 text-lime-700 hover:bg-lime-200'
                      : 'hover:bg-slate-100 text-slate-400'
                  }`}
                  title={audioEnabled ? "Mute Meadow Audio" : "Play Ambient Meadow Audio"}
                  aria-label={audioEnabled ? "Mute Meadow Audio" : "Play Ambient Meadow Audio"}
                >
                  {audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>
                <button 
                  onClick={() => window.location.reload()}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 transition-colors"
                  title="Reset All"
                >
                  <RotateCcw size={14} />
                </button>
                <button
                  onClick={() => setControlsCollapsed(prev => !prev)}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 transition-colors"
                  title={controlsCollapsed ? "Expand Controls" : "Collapse Controls"}
                  aria-expanded={!controlsCollapsed}
                  aria-label={controlsCollapsed ? "Expand Controls" : "Collapse Controls"}
                >
                  {controlsCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                </button>
              </div>
            </div>
            
            {!controlsCollapsed && (
              <>
                <div className="flex items-center gap-3 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                  <div className="flex-1 flex flex-col">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Exposure</span>
                      <span className="text-[10px] font-bold text-lime-600">{bugCount}</span>
                    </div>
                    <input 
                      type="range" 
                      min="1" 
                      max="25" 
                      value={bugCount} 
                      onChange={(e) => setBugCount(parseInt(e.target.value))}
                      className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-lime-600"
                    />
                  </div>
                  <div className="w-px h-6 bg-slate-200" />
                  <button 
                    onClick={() => setJumpingEnabled(!jumpingEnabled)}
                    className={`p-2 rounded-lg transition-all ${
                      jumpingEnabled 
                        ? 'bg-lime-100 text-lime-700 shadow-sm shadow-lime-200' 
                        : 'bg-slate-200 text-slate-500'
                    }`}
                    title={jumpingEnabled ? "Disable Jumping" : "Enable Jumping"}
                  >
                    {jumpingEnabled ? <Zap size={16} /> : <ZapOff size={16} />}
                  </button>
                </div>

                {/* Time of Day Selector */}
                <div className="flex flex-col gap-1.5 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Time of Day</span>
                    <span className="text-[9px] font-bold uppercase text-amber-600">
                      {TIME_OF_DAY_PRESETS[timeOfDay].label}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {TIME_OF_DAY_ORDER.map((tod) => {
                      const active = timeOfDay === tod;
                      const Icon =
                        tod === 'morning'
                          ? Sunrise
                          : tod === 'afternoon'
                          ? Sun
                          : tod === 'golden'
                          ? Sunset
                          : Moon;
                      const activeClass =
                        tod === 'dusk'
                          ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                          : tod === 'golden'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-sky-100 text-sky-800 border-sky-300';
                      return (
                        <button
                          key={tod}
                          onClick={() => setTimeOfDay(tod)}
                          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg transition-all border ${
                            active
                              ? `${activeClass} shadow-sm font-bold`
                              : 'bg-white/60 text-slate-500 border-transparent hover:bg-slate-100'
                          }`}
                          title={TIME_OF_DAY_PRESETS[tod].label}
                        >
                          <Icon size={12} />
                          <span className="text-[8px] uppercase tracking-wider leading-none">
                            {tod === 'afternoon' ? 'Day' : TIME_OF_DAY_PRESETS[tod].label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ambient Meadow Audio Controls */}
                <div className="flex flex-col gap-1.5 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={toggleAudio}
                      className={`flex items-center gap-1.5 py-1 px-2 rounded-lg text-[9px] font-bold uppercase tracking-wider transition-all border ${
                        audioEnabled
                          ? 'bg-lime-100 text-lime-800 border-lime-300 shadow-sm'
                          : 'bg-white/70 text-slate-500 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {audioEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
                      <span>{audioEnabled ? 'Audio On' : 'Audio Off'}</span>
                    </button>
                    <button
                      onClick={() => setJumpSfxEnabled((v) => !v)}
                      className={`py-1 px-2 rounded-lg text-[8px] font-bold uppercase tracking-wider transition-all border ${
                        jumpSfxEnabled && audioEnabled
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-white/60 text-slate-400 border-slate-200 hover:bg-slate-100'
                      }`}
                      title="Toggle grasshopper hop and landing sounds"
                    >
                      Hop SFX {jumpSfxEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 px-0.5">
                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-wider">Vol</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.02"
                      value={audioVolume}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setAudioVolume(v);
                        if (v > 0 && !audioEnabled) {
                          toggleAudio();
                        }
                      }}
                      className="flex-1 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-lime-600"
                    />
                    <span className="text-[9px] font-bold text-slate-500 w-7 text-right">
                      {Math.round(audioVolume * 100)}%
                    </span>
                  </div>
                </div>

                {/* Difficulty Mode Selector */}
                <div className="flex flex-col gap-1.5 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Difficulty</span>
                    <span className={`text-[9px] font-bold uppercase ${
                      mode === 'easy' ? 'text-lime-700' : 'text-rose-600'
                    }`}>
                      {mode === 'easy' ? 'Easy' : 'Hard'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() => setMode('easy')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg transition-all ${
                        mode === 'easy'
                          ? 'bg-lime-100 text-lime-800 shadow-sm font-bold border border-lime-300'
                          : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                      }`}
                      title="Easy: Simplified realistic grasshoppers"
                    >
                      <Leaf size={12} />
                      <span className="text-[9px] uppercase tracking-wider">Easy</span>
                    </button>
                    <button
                      onClick={() => setMode('hard')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg transition-all ${
                        mode === 'hard'
                          ? 'bg-rose-100 text-rose-800 shadow-sm font-bold border border-rose-300'
                          : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                      }`}
                      title="Hard: Random mix of lifelike & Lubber grasshoppers"
                    >
                      <Flame size={12} />
                      <span className="text-[9px] uppercase tracking-wider">Hard</span>
                    </button>
                  </div>
                </div>

                {/* Environment Realism Selector */}
                <div className="flex flex-col gap-1.5 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Environment</span>
                    <span className={`text-[9px] font-bold uppercase ${
                      envMode === 'basic' ? 'text-slate-600' : 'text-emerald-700'
                    }`}>
                      {envMode === 'basic' ? 'Basic' : 'Realistic'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() => setEnvMode('basic')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg transition-all ${
                        envMode === 'basic'
                          ? 'bg-slate-200 text-slate-800 shadow-sm font-bold border border-slate-300'
                          : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                      }`}
                      title="Basic: Flat stylized meadow"
                    >
                      <Box size={12} />
                      <span className="text-[9px] uppercase tracking-wider">Basic</span>
                    </button>
                    <button
                      onClick={() => setEnvMode('realistic')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg transition-all ${
                        envMode === 'realistic'
                          ? 'bg-emerald-100 text-emerald-800 shadow-sm font-bold border border-emerald-300'
                          : 'bg-white/60 text-slate-500 hover:bg-slate-100'
                      }`}
                      title="Realistic: Rolling hills, real grass blades, and wildflowers"
                    >
                      <Trees size={12} />
                      <span className="text-[9px] uppercase tracking-wider">Realistic</span>
                    </button>
                  </div>
                </div>

                {/* Follow Mode Bar */}
                <div className="flex items-center justify-between gap-2 bg-slate-50/50 p-2 rounded-xl border border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <Eye size={14} className={followMode ? "text-blue-600" : "text-slate-400"} />
                    <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                      {followMode ? "Tracking" : "Follow Cam"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {followMode && bugCount > 1 && (
                      <button
                        onClick={handleNextBug}
                        className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors border border-blue-200"
                        title="Track Next Grasshopper"
                      >
                        <Shuffle size={12} />
                      </button>
                    )}
                    <button
                      onClick={() => setFollowMode(!followMode)}
                      className={`py-1 px-2.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                        followMode 
                          ? 'bg-blue-100 text-blue-700 shadow-sm shadow-blue-200 border border-blue-300' 
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                      title={followMode ? "Disable Follow Mode" : "Enable Follow Mode"}
                    >
                      {followMode ? "Active" : "Enable"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Optical FOV Zoom Bar */}
          {!controlsCollapsed && (
            <div 
              className="bg-white/80 backdrop-blur-md p-2 py-4 rounded-full shadow-xl border border-white/50 flex flex-col items-center gap-4 w-10"
            >
              <button 
                onClick={() => applyUiZoom(zoomFov - 6)}
                className="p-1.5 hover:bg-lime-100 rounded-full transition-colors text-slate-600 hover:text-lime-700"
                title="Zoom In"
              >
                <ZoomIn size={16} />
              </button>
              
              <div className="h-32 w-1 relative flex items-center justify-center">
                <input 
                  type="range" 
                  min={MIN_FOV} 
                  max={MAX_FOV} 
                  step="0.5" 
                  value={MIN_FOV + MAX_FOV - THREE.MathUtils.clamp(zoomFov, MIN_FOV, MAX_FOV)} 
                  onChange={(e) => applyUiZoom(MIN_FOV + MAX_FOV - parseFloat(e.target.value))}
                  className="absolute w-28 -rotate-90 cursor-pointer accent-lime-600 appearance-none bg-slate-200 h-1 rounded-full"
                  style={{ transformOrigin: 'center' }}
                />
              </div>

              <button 
                onClick={() => applyUiZoom(zoomFov + 6)}
                className="p-1.5 hover:bg-lime-100 rounded-full transition-colors text-slate-600 hover:text-lime-700"
                title="Zoom Out"
              >
                <ZoomOut size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Top Right Exploration Compass & Landmark Chip */}
        {(() => {
          const distFromClearing = Math.hypot(navStatus.x, navStatus.z);
          const distFromPond = Math.hypot(navStatus.x - POND_CENTER.x, navStatus.z - POND_CENTER.z);
          const headingDeg = (navStatus.headingRad * 180) / Math.PI;
          const normDeg = ((headingDeg % 360) + 360) % 360;
          const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
          const facingLabel = cardinals[Math.round(normDeg / 45) % 8];

          // Determine current named area
          let areaLabel = 'Meadow Hills';
          if (distFromClearing < 34) {
            areaLabel = 'Clearing';
          } else if (distFromPond < 36) {
            areaLabel = 'Valley Pond';
          } else {
            for (const lm of LANDMARK_LOCATIONS) {
              if (lm.id === 'clearing' || lm.id === 'pond') continue;
              if (Math.hypot(navStatus.x - lm.x, navStatus.z - lm.z) < 38) {
                areaLabel = lm.label;
                break;
              }
            }
          }

          const showBackToClearing = distFromClearing > 36;
          const showVisitPond = distFromPond > 34;

          return (
            <div className="absolute top-4 right-4 sm:top-6 sm:right-6 pointer-events-auto flex flex-col items-end gap-1.5">
              <div
                className="bg-white/80 backdrop-blur-md px-2.5 py-2 rounded-2xl shadow-xl border border-white/50 flex items-center gap-2.5"
                title="Compass rose with landmark indicators (Lime: Clearing, Blue: Valley Pond, Amber: West Ridge)"
              >
                {/* Live Rotating Compass Dial */}
                <div className="relative w-9 h-9 rounded-full bg-slate-100/90 border border-slate-200/90 flex items-center justify-center shrink-0">
                  {/* Rotating cardinal & north needle ring */}
                  <div
                    className="absolute inset-0 transition-transform duration-100 ease-out"
                    style={{ transform: `rotate(${-headingDeg}deg)` }}
                  >
                    <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[8px] font-black text-rose-500 leading-none">
                      N
                    </span>
                    <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 text-[7px] font-bold text-slate-400 leading-none">
                      S
                    </span>
                    <span className="absolute right-1 top-1/2 -translate-y-1/2 text-[7px] font-bold text-slate-400 leading-none">
                      E
                    </span>
                    <span className="absolute left-1 top-1/2 -translate-y-1/2 text-[7px] font-bold text-slate-400 leading-none">
                      W
                    </span>
                  </div>

                  {/* Landmark direction pips around compass rim */}
                  {LANDMARK_LOCATIONS.map((lm) => {
                    const dx = lm.x - navStatus.x;
                    const dz = lm.z - navStatus.z;
                    const d = Math.hypot(dx, dz);
                    if (d < 18) return null;
                    const bearing = Math.atan2(dx, -dz);
                    const rel = bearing - navStatus.headingRad;
                    const pipR = 14.5;
                    const px = Math.sin(rel) * pipR;
                    const py = -Math.cos(rel) * pipR;
                    return (
                      <span
                        key={lm.id}
                        className="absolute w-1.5 h-1.5 rounded-full shadow-sm"
                        style={{
                          backgroundColor: lm.color,
                          transform: `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`,
                        }}
                      />
                    );
                  })}

                  {/* Fixed forward pointer */}
                  <Compass size={12} className="text-slate-600 relative z-10" />
                </div>

                {/* Location & Distance Readout */}
                <div className="hidden sm:flex flex-col pr-0.5">
                  <span className="text-[10px] font-bold text-slate-800 uppercase tracking-tight leading-tight">
                    {areaLabel}
                  </span>
                  <span className="text-[9px] font-semibold text-slate-500 leading-tight mt-0.5">
                    {facingLabel} ·{' '}
                    {showBackToClearing
                      ? `${Math.round(distFromClearing)}m from start`
                      : `Pond ${Math.round(distFromPond)}m`}
                  </span>
                </div>
              </div>

              {/* Contextual Landmark Exploration Chips */}
              <div className="flex items-center gap-1.5">
                {showVisitPond && (
                  <button
                    onClick={handleVisitPond}
                    className="flex items-center gap-1.5 bg-white/80 hover:bg-sky-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-sky-200/80 text-sky-700 transition-all text-[9px] font-bold uppercase tracking-wider"
                    title="Glide over the hills to the Valley Pond"
                  >
                    <Waves size={11} />
                    <span>Valley Pond</span>
                  </button>
                )}
                {showBackToClearing && (
                  <button
                    onClick={handleResetView}
                    className="flex items-center gap-1.5 bg-white/80 hover:bg-lime-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-lime-200/80 text-lime-700 transition-all text-[9px] font-bold uppercase tracking-wider"
                    title="Glide back to the starting Clearing (R)"
                  >
                    <Home size={11} />
                    <span>Back to Clearing</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* VR & Analyze Controls */}
      <div className="absolute bottom-4 left-4 sm:bottom-6 sm:left-6 pointer-events-auto flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-2.5">
        <button 
          onClick={() => store.enterVR()}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 px-4 sm:p-3 sm:px-5 rounded-2xl shadow-xl transition-all border border-indigo-500"
          title="Enter VR Mode"
        >
          <Glasses size={18} />
          <span className="font-bold uppercase tracking-wider text-xs">Enter VR</span>
        </button>
        <button 
          onClick={enterAnalyzeMode}
          className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-4 sm:p-3 sm:px-5 rounded-2xl shadow-xl transition-all border border-emerald-500"
          title="Open Full Screen Grasshopper Inspector"
        >
          <Microscope size={18} />
          <span className="font-bold uppercase tracking-wider text-xs">Enter Analyze</span>
        </button>
      </div>

      {/* Interaction Hint & 4-Way Movement D-Pad */}
      <div className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 pointer-events-none flex flex-col items-end gap-3">
        {/* 4-Way Ground Movement Pad + Reset View */}
        <div 
          className="pointer-events-auto bg-white/80 backdrop-blur-md p-1.5 sm:p-2 rounded-3xl shadow-2xl border border-white/50 grid grid-cols-3 gap-1 sm:gap-1.5"
        >
          <div />
          <button 
            onPointerDown={() => setMovement(m => ({ ...m, forward: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, forward: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, forward: false }))}
            onPointerCancel={() => setMovement(m => ({ ...m, forward: false }))}
            className={`p-2.5 sm:p-3 rounded-2xl transition-all ${movement.forward ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title="Move Forward (W / Up)"
          >
            <ArrowUp size={20} />
          </button>
          <div />

          <button 
            onPointerDown={() => setMovement(m => ({ ...m, left: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, left: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, left: false }))}
            onPointerCancel={() => setMovement(m => ({ ...m, left: false }))}
            className={`p-2.5 sm:p-3 rounded-2xl transition-all ${movement.left ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title="Walk Left (A)"
          >
            <ArrowLeft size={20} />
          </button>
          <button 
            onClick={handleResetView}
            className="p-2.5 sm:p-3 rounded-2xl bg-slate-100 text-slate-600 hover:bg-lime-100 hover:text-lime-700 active:scale-95 transition-all"
            title="Return to Clearing (R)"
          >
            <LocateFixed size={18} />
          </button>
          <button 
            onPointerDown={() => setMovement(m => ({ ...m, right: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, right: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, right: false }))}
            onPointerCancel={() => setMovement(m => ({ ...m, right: false }))}
            className={`p-2.5 sm:p-3 rounded-2xl transition-all ${movement.right ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title="Walk Right (D)"
          >
            <ArrowRight size={20} />
          </button>

          <div />
          <button 
            onPointerDown={() => setMovement(m => ({ ...m, backward: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, backward: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, backward: false }))}
            onPointerCancel={() => setMovement(m => ({ ...m, backward: false }))}
            className={`p-2.5 sm:p-3 rounded-2xl transition-all ${movement.backward ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title="Walk Backward (S / Down)"
          >
            <ArrowDown size={20} />
          </button>
          <div />
        </div>

        <div className="hidden sm:flex items-center gap-2.5 text-slate-500 bg-white/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-white/40 shadow-sm">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider">
            <Move size={11} className="text-lime-600" />
            Drag: Look • WASD: Walk • Shift: Fast
          </div>
          <div className="w-px h-3 bg-slate-300" />
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider">
            <ZoomIn size={11} className="text-lime-600" />
            Scroll: Zoom • Arrows: Move/Turn
          </div>
        </div>
      </div>
      </>
      )}
    </div>
    </SceneErrorBoundary>
  );
}

