/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, Suspense, useRef, useEffect, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import { XR, createXRStore } from '@react-three/xr';
import * as THREE from 'three';
import { Grasshopper } from './components/Grasshopper';
import { MeadowRealistic } from './components/Meadow_realistic';
import { MeadowWildlife } from './components/MeadowWildlife';
import { MeadowLandmarks } from './components/MeadowLandmarks';
import { AlpineLakeWorld } from './components/AlpineLakeWorld';
import {
  AlpineLakeCanoe,
  CanoeState,
  DEFAULT_MOORED_CANOE,
  CANOE_EYE_HEIGHT_ABOVE_WATER,
  CANOE_SEAT_LOCAL_Z,
  getAlpineLakeWaveOffset,
  clampCanoeXZ,
} from './components/AlpineLakeCanoe';
import { DarkForestWaterfallWorld } from './components/DarkForestWaterfallWorld';
import { SnowyHighlandsWorld } from './components/SnowyHighlandsWorld';
import { AnalyzeScene, AnalyzeOverlay, AnalyzeModelId } from './components/AnalyzeMode';
import {
  getTerrainHeight,
  getTerrainMeshHeight,
  WORLD_WALK_BOUND,
  LANDMARK_LOCATIONS,
  POND_CENTER,
  POND_WATER_Y,
  getPondRadiusAtAngle,
  isInsidePond,
  getDistanceToFootpath,
  STAIR_Z,
  STAIR_TOP_DECK_START_X,
  STAIR_TOP_DECK_END_X,
  STAIR_MID_LANDING_START_X,
  STAIR_MID_LANDING_END_X,
  STAIR_BOTTOM_DECK_START_X,
  STAIR_BOTTOM_DECK_END_X,
  STAIR_HALF_WIDTH,
  STAIR_MID_HALF_WIDTH,
  PIER_START_X,
  PIER_TERRACE_START_X,
  PIER_END_X,
  PIER_HALF_WIDTH,
  PIER_TERRACE_HALF_WIDTH,
  ALPINE_LAKE_WATER_Y,
  ALPINE_LAKE_PLAYABLE_MIN_Z,
  ALPINE_LAKE_PLAYABLE_MAX_Z,
  getAlpineLakeShoreX,
  getWoodStructureHeight,
  FOREST_ENTRANCE_X,
  FOREST_ENTRANCE_Z,
  WATERFALL_POOL_CENTER,
  WATERFALL_POOL_RX,
  WATERFALL_POOL_RZ,
  WATERFALL_Z,
  EAST_GROTTO_MAX_X,
  getDarkForestPathZ,
  isInsideWaterfallPool,
  SNOW_TRAIL_FORK,
  FROZEN_LAKE_CENTER,
  FROZEN_LAKE_ICE_Y,
  SNOW_PLAYABLE_MAX_X,
  SNOW_PLAYABLE_MIN_Z,
  isInsideFrozenLake,
  getSnowFactor,
} from './components/terrainUtils';
import { mulberry32 } from './components/meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from './utils/device';
import { TimeOfDay, TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS } from './utils/atmosphere';
import { MeadowAudioEngine, FootstepSurface } from './utils/meadowAudio';
import { 
  ZoomIn, Zap, ZapOff,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Glasses,
  ChevronUp, ChevronDown, LocateFixed, Move, Microscope,
  Volume2, VolumeX, Sun, Sunrise, Sunset, Moon, Compass, Waves, Home, Mountain, TreePine, Snowflake
} from 'lucide-react';

const EYE_HEIGHT = 2.15;
const WALK_SPEED = 14.0;
const SPRINT_SPEED = 20.5;
const ICE_ACCEL_RATE = 3.8;
const ICE_SLIDE_DRAG = 1.25;
const ICE_SLIDE_FRICTION = 0.72;
const LAND_SLIDE_BRAKE = 11.5;
const CANOE_CRUISE_SPEED = 14.0;
const CANOE_SPRINT_SPEED = 22.0;
const CANOE_REVERSE_SPEED = 7.5;
const CANOE_TURN_SPEED = 1.55;
const CANOE_GAZE_STEER_RATE = 1.85;
const CANOE_LAUNCH_COOLDOWN = 1.0;
const CANOE_REBOARD_COOLDOWN = 1.0;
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

// Right at the west end of the footpath looking straight down the 28 wooden steps to the mountain lake
const LAKE_STAIRS_OVERLOOK_POSE: PlayerPose = {
  x: -249.5,
  z: STAIR_Z,
  yaw: Math.PI * 0.5,
  pitch: -0.16,
};

// Standing at the end of the wooden lakeside viewing pier surrounded by mountains
const LAKE_PIER_POSE: PlayerPose = {
  x: PIER_END_X + 1.8,
  z: STAIR_Z,
  yaw: Math.PI * 0.5,
  pitch: 0.04,
};

// Standing on the Alpine Lake pebble beach right at the water's edge
const LAKE_BEACH_POSE: PlayerPose = {
  x: getAlpineLakeShoreX(-24) + 1.4,
  z: -24,
  yaw: Math.PI * 0.5,
  pitch: -0.02,
};

// Seated in the cedar canoe gliding out across the heart of Alpine Lake toward the glacial fjord peaks
const LAKE_CANOE_START = {
  x: -418,
  z: -32,
  yaw: Math.PI * 0.53,
};

const LAKE_CANOE_POSE: PlayerPose = {
  x: LAKE_CANOE_START.x + Math.sin(LAKE_CANOE_START.yaw) * CANOE_SEAT_LOCAL_Z,
  z: LAKE_CANOE_START.z + Math.cos(LAKE_CANOE_START.yaw) * CANOE_SEAT_LOCAL_Z,
  yaw: LAKE_CANOE_START.yaw,
  pitch: -0.03,
};

// Right on the eastern dirt footpath gazing into the looming shadowed Dark Forest entrance
const FOREST_ENTRANCE_POSE: PlayerPose = {
  x: FOREST_ENTRANCE_X - 10.5,
  z: FOREST_ENTRANCE_Z - 2.5,
  yaw: Math.atan2(-14, -2.5),
  pitch: -0.02,
};

// Deep inside the eerie mist-shrouded Dark Forest corridor looking east toward the hidden grotto
const DEEP_FOREST_POSE: PlayerPose = {
  x: 286,
  z: getDarkForestPathZ(286),
  yaw: -Math.PI * 0.48,
  pitch: -0.02,
};

// Emerging onto the mossy western viewing ledge overlooking the luminous jade pool and basalt waterfall
const WATERFALL_GROTTO_POSE: PlayerPose = {
  x: 321.5,
  z: WATERFALL_Z,
  yaw: -Math.PI * 0.5,
  pitch: 0.09,
};

// Right at the fork just left of the Dark Forest entrance looking north along the snow-dusted pine trail
const SNOW_TRAIL_FORK_POSE: PlayerPose = {
  x: SNOW_TRAIL_FORK.x - 1.8,
  z: SNOW_TRAIL_FORK.z + 5.5,
  yaw: 0.08,
  pitch: -0.02,
};

// Standing on the cozy southern snowy shore overlook beside the bench & stone lantern looking across the Frozen Lake
const FROZEN_LAKE_POSE: PlayerPose = {
  x: 247.0,
  z: -190.8,
  yaw: -0.15,
  pitch: -0.02,
};

// Standing out on the glassy walkable Frozen Lake ice surface looking north-northeast across the winter basin
const FROZEN_LAKE_ICE_POSE: PlayerPose = {
  x: FROZEN_LAKE_CENTER.x - 6,
  z: FROZEN_LAKE_CENTER.z + 12,
  yaw: -0.22,
  pitch: -0.01,
};

function clampPlayerXZ(
  x: number,
  z: number,
  prevX?: number,
  prevZ?: number
): [number, number] {
  const inEastCorridorZ = z >= WATERFALL_Z - 42 && z <= WATERFALL_Z + 42;
  const inSnowHighlandsZ = z < -95;
  const maxEastX = inEastCorridorZ
    ? EAST_GROTTO_MAX_X
    : inSnowHighlandsZ
    ? SNOW_PLAYABLE_MAX_X
    : WORLD_WALK_BOUND;
  const minNorthZ = x > 146 ? SNOW_PLAYABLE_MIN_Z : -WORLD_WALK_BOUND;
  let cx = THREE.MathUtils.clamp(x, PIER_END_X + 0.65, maxEastX);
  let cz = THREE.MathUtils.clamp(z, minNorthZ, WORLD_WALK_BOUND);

  // Keep player grounded on the shallow Valley Pond shore
  if (isInsidePond(cx, cz, -1.2)) {
    const dx = cx - POND_CENTER.x;
    const dz = cz - POND_CENTER.z;
    const theta = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dz, dx) : 0.6;
    const shoreR = Math.max(2, getPondRadiusAtAngle(theta) - 1.1);
    cx = POND_CENTER.x + Math.cos(theta) * shoreR;
    cz = POND_CENTER.z + Math.sin(theta) * shoreR;
  }

  // Western Alpine Bluff, Wooden Staircase, Pebble Beach, & Lakeside Pier bounds
  if (cx < -WORLD_WALK_BOUND) {
    cz = THREE.MathUtils.clamp(cz, ALPINE_LAKE_PLAYABLE_MIN_Z, ALPINE_LAKE_PLAYABLE_MAX_Z);
  }

  // Handrail guidance while walking on the 28-step wooden staircase flights & mid-landing
  const onStairX = cx >= STAIR_BOTTOM_DECK_START_X - 0.1 && cx <= STAIR_TOP_DECK_END_X + 0.1;
  const wasOnStairs =
    prevX !== undefined &&
    prevZ !== undefined &&
    prevX >= STAIR_BOTTOM_DECK_END_X - 0.5 &&
    prevX <= STAIR_TOP_DECK_START_X + 0.5 &&
    Math.abs(prevZ - STAIR_Z) <= STAIR_MID_HALF_WIDTH + 0.2;

  if (onStairX && (wasOnStairs || Math.abs(cz - STAIR_Z) <= STAIR_MID_HALF_WIDTH + 0.25)) {
    const isMidLanding = cx <= STAIR_MID_LANDING_START_X && cx >= STAIR_MID_LANDING_END_X;
    const railHalfW = (isMidLanding ? STAIR_MID_HALF_WIDTH : STAIR_HALF_WIDTH) - 0.42;
    if (wasOnStairs || Math.abs(cz - STAIR_Z) < railHalfW + 0.45) {
      cz = THREE.MathUtils.clamp(cz, STAIR_Z - railHalfW, STAIR_Z + railHalfW);
    }
  }

  // Wooden Lakeside Pier over the water vs. walkable eastern pebble shoreline
  const shoreX = getAlpineLakeShoreX(cz);
  const pierHalfW = cx <= PIER_TERRACE_START_X ? PIER_TERRACE_HALF_WIDTH - 0.45 : PIER_HALF_WIDTH - 0.38;
  const wasOutOnPier =
    prevX !== undefined &&
    prevZ !== undefined &&
    prevX < getAlpineLakeShoreX(prevZ) + 0.9 &&
    Math.abs(prevZ - STAIR_Z) <= PIER_TERRACE_HALF_WIDTH;

  if (cx <= PIER_START_X && (wasOutOnPier || Math.abs(cz - STAIR_Z) <= pierHalfW + 0.35)) {
    if (wasOutOnPier || cx < shoreX + 0.9) {
      // Keep safely on the wooden pier deck planks when extended over the lake
      cz = THREE.MathUtils.clamp(cz, STAIR_Z - pierHalfW, STAIR_Z + pierHalfW);
      cx = Math.max(cx, PIER_END_X + 0.65);
    }
  } else if (cx < shoreX + 0.9) {
    // Stop cleanly right at the shallow pebbly alpine water's edge
    cx = shoreX + 0.9;
  }

  // Eastern Dark Forest Corridor & Hidden Waterfall Grotto bounds (scoped south of the Snowy Highlands)
  if (cx > FOREST_ENTRANCE_X + 2 && cz > -98 && cz < 10) {
    if (cx < 316) {
      // Gently guide walkers through the dense shadowy old-growth corridor flanking the winding dirt trail
      const pathZ = getDarkForestPathZ(cx);
      cz = THREE.MathUtils.clamp(cz, pathZ - 14.5, pathZ + 14.5);
    } else {
      // Sunlit Waterfall Grotto clearing: walk around the mossy west/north/south shores without wading into deep pool
      cz = THREE.MathUtils.clamp(cz, WATERFALL_Z - 30, WATERFALL_Z + 30);
      cx = Math.min(cx, EAST_GROTTO_MAX_X);
      if (isInsideWaterfallPool(cx, cz, -0.35)) {
        const dx = (cx - WATERFALL_POOL_CENTER.x) / WATERFALL_POOL_RX;
        const dz = (cz - WATERFALL_POOL_CENTER.z) / WATERFALL_POOL_RZ;
        const theta = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dz, dx) : Math.PI;
        const organic =
          1 +
          0.075 * Math.cos(theta * 2 + 0.35) +
          0.045 * Math.sin(theta * 3 - 0.7) +
          0.025 * Math.cos(theta * 4 + 1.1);
        const safeR = organic * 0.99;
        cx = Math.min(EAST_GROTTO_MAX_X, WATERFALL_POOL_CENTER.x + Math.cos(theta) * WATERFALL_POOL_RX * safeR);
        cz = WATERFALL_POOL_CENTER.z + Math.sin(theta) * WATERFALL_POOL_RZ * safeR;
      }
    }
  }

  return [cx, cz];
}

function getStandingHeight(x: number, z: number): number {
  const woodY = getWoodStructureHeight(x, z);
  const terrainY = getTerrainMeshHeight(x, z);
  if (woodY !== null) {
    return Math.max(woodY, terrainY) + EYE_HEIGHT;
  }
  if (isInsideFrozenLake(x, z, 0.35)) {
    return Math.max(terrainY, FROZEN_LAKE_ICE_Y) + EYE_HEIGHT;
  }
  if (isInsidePond(x, z, 0.5)) {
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

// Grounded first-person walking camera + seamless automatic Alpine Lake canoeing
const FirstPersonRig = ({
  fovTargetRef,
  glideGoalRef,
  movement,
  savedPoseRef,
  playerFocusRef,
  playerPosRef,
  playerMoveDirRef,
  canoeStateRef,
  onNavUpdate,
  onCanoeChange,
  onFootstep,
  onIceSlide,
  onPaddleStroke,
  onCanoeSplash,
}: {
  fovTargetRef: React.MutableRefObject<number | null>;
  glideGoalRef: React.MutableRefObject<CameraGlideGoal | null>;
  movement: MovementState;
  savedPoseRef: React.MutableRefObject<PlayerPose>;
  playerFocusRef: React.MutableRefObject<THREE.Vector3>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerMoveDirRef: React.MutableRefObject<THREE.Vector3>;
  canoeStateRef: React.MutableRefObject<CanoeState>;
  onNavUpdate: (nav: NavStatus) => void;
  onCanoeChange: (occupied: boolean) => void;
  onFootstep?: (isSprint: boolean, surface: FootstepSurface) => void;
  onIceSlide?: (intensity: number) => void;
  onPaddleStroke?: (isSprint: boolean, side: number) => void;
  onCanoeSplash?: (boarding: boolean) => void;
}) => {
  const { camera, gl } = useThree();
  const posXRef = useRef(savedPoseRef.current.x);
  const posZRef = useRef(savedPoseRef.current.z);
  const velXRef = useRef(0);
  const velZRef = useRef(0);
  const wasMovingOnIceRef = useRef(false);
  const carriedIceMomentumRef = useRef(false);
  const currentYRef = useRef(
    canoeStateRef.current.occupied
      ? ALPINE_LAKE_WATER_Y + CANOE_EYE_HEIGHT_ABOVE_WATER - 0.032
      : getStandingHeight(savedPoseRef.current.x, savedPoseRef.current.z)
  );
  const yawRef = useRef(savedPoseRef.current.yaw);
  const pitchRef = useRef(savedPoseRef.current.pitch);
  const targetYawRef = useRef(savedPoseRef.current.yaw);
  const targetPitchRef = useRef(savedPoseRef.current.pitch);
  const walkPhaseRef = useRef(0);
  const walkBobRef = useRef(0);
  const wasWalkingRef = useRef(false);
  const lastStepCycleRef = useRef(0);
  const waterPushTimeRef = useRef(0);
  const dockPushTimeRef = useRef(0);
  const reboardCooldownRef = useRef(0);
  const disembarkCooldownRef = useRef(0);
  const seatTransitionRef = useRef(0);
  const prevPaddleSinRef = useRef(0);
  const straightStrokesOnSideRef = useRef(0);
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0, id: -1 });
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
    velXRef.current = 0;
    velZRef.current = 0;
    wasMovingOnIceRef.current = false;
    carriedIceMomentumRef.current = false;
    yawRef.current = pose.yaw;
    pitchRef.current = pose.pitch;
    targetYawRef.current = pose.yaw;
    targetPitchRef.current = pose.pitch;
    const eyeY = canoeStateRef.current.occupied
      ? ALPINE_LAKE_WATER_Y + CANOE_EYE_HEIGHT_ABOVE_WATER - 0.032
      : getStandingHeight(pose.x, pose.z);
    currentYRef.current = eyeY;

    camera.rotation.order = 'YXZ';
    camera.position.set(pose.x, eyeY, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
  }, [camera, savedPoseRef, canoeStateRef]);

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
    const cs = canoeStateRef.current;

    reboardCooldownRef.current = Math.max(0, reboardCooldownRef.current - dt);
    disembarkCooldownRef.current = Math.max(0, disembarkCooldownRef.current - dt);

    let isWalking = false;

    // 1. Grounded Landmark / Reset smooth glide (automatically leaves canoe if active)
    if (glideGoalRef.current) {
      velXRef.current = 0;
      velZRef.current = 0;
      wasMovingOnIceRef.current = false;
      carriedIceMomentumRef.current = false;
      if (cs.occupied) {
        cs.occupied = false;
        cs.speed = 0;
        cs.turnRate = 0;
        cs.paddleEffort = 0;
        reboardCooldownRef.current = CANOE_REBOARD_COOLDOWN;
        onCanoeChange(false);
      }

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
    } else if (cs.occupied) {
      velXRef.current = 0;
      velZRef.current = 0;
      wasMovingOnIceRef.current = false;
      carriedIceMomentumRef.current = false;
      // 2A. Seated in Alpine Lake Cedar Canoe: smooth paddling, steering & auto-docking
      const steerInput =
        (movement.left || movement.rotateLeft ? 1 : 0) -
        (movement.right || movement.rotateRight ? 1 : 0);
      const throttleInput = (movement.forward ? 1 : 0) - (movement.backward ? 1 : 0);

      if (steerInput !== 0) {
        const targetTurnRate = steerInput * CANOE_TURN_SPEED;
        cs.turnRate = THREE.MathUtils.lerp(cs.turnRate, targetTurnRate, 1 - Math.exp(-7.5 * dt));
        const dYaw = cs.turnRate * dt;
        cs.yaw += dYaw;
        targetYawRef.current += dYaw;
        yawRef.current += dYaw;
      } else if (throttleInput > 0) {
        // Gentle gaze-guided steering when holding Forward without explicit A/D turn keys
        const gazeDiff = Math.atan2(
          Math.sin(yawRef.current - cs.yaw),
          Math.cos(yawRef.current - cs.yaw)
        );
        const targetTurnRate = THREE.MathUtils.clamp(
          gazeDiff * 2.15,
          -CANOE_GAZE_STEER_RATE,
          CANOE_GAZE_STEER_RATE
        );
        cs.turnRate = THREE.MathUtils.lerp(cs.turnRate, targetTurnRate, 1 - Math.exp(-6.2 * dt));
        cs.yaw += cs.turnRate * dt;
      } else {
        cs.turnRate = THREE.MathUtils.lerp(cs.turnRate, 0, 1 - Math.exp(-5.0 * dt));
        cs.yaw += cs.turnRate * dt;
      }

      const targetSpeed =
        throttleInput > 0
          ? movement.sprint
            ? CANOE_SPRINT_SPEED
            : CANOE_CRUISE_SPEED
          : throttleInput < 0
          ? -CANOE_REVERSE_SPEED
          : 0;
      const accel = throttleInput !== 0 ? 3.8 : 1.85;
      cs.speed = THREE.MathUtils.lerp(cs.speed, targetSpeed, 1 - Math.exp(-accel * dt));
      if (throttleInput === 0 && Math.abs(cs.speed) < 0.03) {
        cs.speed = 0;
      }

      // Rhythmic beaver-tail paddle animation & water stroke audio sync
      const isPaddling = throttleInput !== 0 || steerInput !== 0;
      cs.paddleEffort = THREE.MathUtils.lerp(
        cs.paddleEffort,
        isPaddling ? 1.0 : 0.0,
        1 - Math.exp(-7.5 * dt)
      );
      if (steerInput > 0) {
        cs.paddleSide = 1; // Dip starboard to sweep bow left
        straightStrokesOnSideRef.current = 0;
      } else if (steerInput < 0) {
        cs.paddleSide = -1; // Dip port to sweep bow right
        straightStrokesOnSideRef.current = 0;
      }

      if (isPaddling) {
        const strokeRate = movement.sprint ? 5.6 : 4.2;
        const dirSign = throttleInput < 0 ? -0.85 : 1.0;
        cs.paddlePhase += dt * strokeRate * dirSign;
        const curSin = Math.sin(cs.paddlePhase);
        if (prevPaddleSinRef.current <= 0.28 && curSin > 0.28) {
          onPaddleStroke?.(movement.sprint, cs.paddleSide);
          if (steerInput === 0) {
            straightStrokesOnSideRef.current += 1;
            if (straightStrokesOnSideRef.current >= 3) {
              cs.paddleSide = -cs.paddleSide;
              straightStrokesOnSideRef.current = 0;
            }
          }
        }
        prevPaddleSinRef.current = curSin;
      } else {
        prevPaddleSinRef.current = Math.sin(cs.paddlePhase);
      }

      const bowX = -Math.sin(cs.yaw);
      const bowZ = -Math.cos(cs.yaw);
      playerMoveDirRef.current.set(bowX, 0, bowZ);

      const rawCanoeX = cs.x + bowX * cs.speed * dt;
      const rawCanoeZ = cs.z + bowZ * cs.speed * dt;
      const clamped = clampCanoeXZ(rawCanoeX, rawCanoeZ, cs.x, cs.z);
      cs.x = clamped.x;
      cs.z = clamped.z;

      if (clamped.hitMountain) {
        cs.speed *= Math.exp(-3.2 * dt);
      }

      // Automatic disembarking when gliding/steering into the wooden pier OR eastern pebble beach
      if (disembarkCooldownRef.current <= 0) {
        const intentSign = throttleInput !== 0 ? throttleInput : Math.abs(cs.speed) > 0.85 ? Math.sign(cs.speed) : 0;
        const intentX = bowX * intentSign;
        const intentZ = bowZ * intentSign;
        const lookX = -Math.sin(yawRef.current) * (throttleInput !== 0 ? throttleInput : 0);
        const lookZ = -Math.cos(yawRef.current) * (throttleInput !== 0 ? throttleInput : 0);

        const pushingPier =
          clamped.hitPier &&
          clamped.pierSide !== null &&
          ((clamped.pierSide === 'west' && (intentX > 0.12 || lookX > 0.22)) ||
            (clamped.pierSide === 'south' && (intentZ < -0.12 || lookZ < -0.22)) ||
            (clamped.pierSide === 'north' && (intentZ > 0.12 || lookZ > 0.22)));

        const pushingEastShore =
          clamped.hitEastShore && (intentX > 0.18 || lookX > 0.25);

        if (pushingPier && clamped.pierSide) {
          dockPushTimeRef.current += dt;
          if (dockPushTimeRef.current >= 0.12) {
            let landX = PIER_END_X + 1.8;
            let landZ = STAIR_Z;
            if (clamped.pierSide === 'west') {
              landX = PIER_END_X + 1.85;
              landZ = THREE.MathUtils.clamp(
                cs.z,
                STAIR_Z - (PIER_TERRACE_HALF_WIDTH - 0.85),
                STAIR_Z + (PIER_TERRACE_HALF_WIDTH - 0.85)
              );
              const parkSide = cs.z >= STAIR_Z ? 1 : -1;
              cs.x = PIER_END_X + 2.4;
              cs.z = STAIR_Z + parkSide * (PIER_TERRACE_HALF_WIDTH + 1.38);
              cs.yaw = Math.PI * (parkSide > 0 ? 0.54 : 0.46);
            } else {
              const sideSign = clamped.pierSide === 'south' ? 1 : -1;
              landX = THREE.MathUtils.clamp(cs.x, PIER_END_X + 1.4, PIER_START_X - 1.0);
              const deckHalfW =
                landX <= PIER_TERRACE_START_X ? PIER_TERRACE_HALF_WIDTH : PIER_HALF_WIDTH;
              landZ = STAIR_Z + sideSign * Math.max(0.25, deckHalfW - 0.95);
              const parkZ = STAIR_Z + sideSign * (deckHalfW + 1.36);
              cs.x = Math.min(landX, getAlpineLakeShoreX(parkZ) - 2.05);
              cs.z = parkZ;
              cs.yaw = Math.PI * (sideSign > 0 ? 0.54 : 0.46);
            }
            cs.occupied = false;
            cs.speed = 0;
            cs.turnRate = 0;
            cs.paddleEffort = 0;
            posXRef.current = landX;
            posZRef.current = landZ;
            reboardCooldownRef.current = CANOE_REBOARD_COOLDOWN;
            waterPushTimeRef.current = 0;
            dockPushTimeRef.current = 0;
            onCanoeChange(false);
            onCanoeSplash?.(false);
          }
        } else if (pushingEastShore) {
          dockPushTimeRef.current += dt;
          if (dockPushTimeRef.current >= 0.14) {
            const landZ = THREE.MathUtils.clamp(
              cs.z,
              ALPINE_LAKE_PLAYABLE_MIN_Z + 1.5,
              ALPINE_LAKE_PLAYABLE_MAX_Z - 1.5
            );
            const shoreX = getAlpineLakeShoreX(landZ);
            const landX = shoreX + 2.15;
            cs.x = shoreX - 1.85;
            cs.z = landZ;
            cs.occupied = false;
            cs.speed = 0;
            cs.turnRate = 0;
            cs.paddleEffort = 0;
            posXRef.current = landX;
            posZRef.current = landZ;
            reboardCooldownRef.current = CANOE_REBOARD_COOLDOWN;
            waterPushTimeRef.current = 0;
            dockPushTimeRef.current = 0;
            onCanoeChange(false);
            onCanoeSplash?.(false);
          }
        } else {
          dockPushTimeRef.current = 0;
        }
      }
    } else {
      // 2B. First-Person Arrow/Keyboard Turning (On Foot)
      if (movement.rotateLeft || movement.rotateRight) {
        const turnSpeed = 1.9 * dt;
        if (movement.rotateLeft) targetYawRef.current += turnSpeed;
        if (movement.rotateRight) targetYawRef.current -= turnSpeed;
      }

      // 3. First-Person Walking, Strafing & Frozen Lake Ice Sliding (WASD / Arrows / D-Pad)
      const onFrozenIce = isInsideFrozenLake(posXRef.current, posZRef.current, 0.25);
      const isMovingInput = movement.forward || movement.backward || movement.left || movement.right;
      if (isMovingInput) {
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
          const targetSpeed = movement.sprint ? SPRINT_SPEED : WALK_SPEED;
          const desiredVx = _moveDelta.x * targetSpeed;
          const desiredVz = _moveDelta.z * targetSpeed;

          if (onFrozenIce) {
            // Subtle low-traction boot-on-ice acceleration & carving momentum
            const iceAccel = 1 - Math.exp(-ICE_ACCEL_RATE * dt);
            velXRef.current = THREE.MathUtils.lerp(velXRef.current, desiredVx, iceAccel);
            velZRef.current = THREE.MathUtils.lerp(velZRef.current, desiredVz, iceAccel);
            carriedIceMomentumRef.current = true;
          } else {
            // Crisp direct ground response on meadow, stairs, pier, and snow banks
            velXRef.current = desiredVx;
            velZRef.current = desiredVz;
            carriedIceMomentumRef.current = false;
          }

          const curVelMag = Math.hypot(velXRef.current, velZRef.current);
          if (curVelMag > 0.05) {
            playerMoveDirRef.current.set(velXRef.current / curVelMag, 0, velZRef.current / curVelMag);
          } else {
            playerMoveDirRef.current.copy(_moveDelta);
          }

          const prevX = posXRef.current;
          const prevZ = posZRef.current;
          const rawNextX = prevX + velXRef.current * dt;
          const rawNextZ = prevZ + velZRef.current * dt;
          const [nx, nz] = clampPlayerXZ(rawNextX, rawNextZ, prevX, prevZ);
          posXRef.current = nx;
          posZRef.current = nz;
          isWalking = true;

          // Automatic Canoe Boarding at the Alpine Lake pier edges OR pebble beach water's edge
          if (reboardCooldownRef.current <= 0 && nx < -280) {
            const shoreX = getAlpineLakeShoreX(nz);
            const onWood = getWoodStructureHeight(nx, nz) !== null;
            let pierEdge: 'west' | 'south' | 'north' | null = null;
            let shoreEdge = false;

            if (onWood && nx <= PIER_START_X && nx < shoreX + 2.0) {
              const pierHalfW =
                nx <= PIER_TERRACE_START_X
                  ? PIER_TERRACE_HALF_WIDTH - 0.45
                  : PIER_HALF_WIDTH - 0.38;
              if (rawNextX < PIER_END_X + 0.65 && _moveDelta.x < -0.22) {
                pierEdge = 'west';
              } else if (nx < shoreX - 0.45 && rawNextZ > STAIR_Z + pierHalfW && _moveDelta.z > 0.22) {
                pierEdge = 'south';
              } else if (nx < shoreX - 0.45 && rawNextZ < STAIR_Z - pierHalfW && _moveDelta.z < -0.22) {
                pierEdge = 'north';
              }
            } else if (
              !onWood &&
              nz >= ALPINE_LAKE_PLAYABLE_MIN_Z &&
              nz <= ALPINE_LAKE_PLAYABLE_MAX_Z &&
              rawNextX < shoreX + 0.9 &&
              _moveDelta.x < -0.22
            ) {
              shoreEdge = true;
            }

            if (pierEdge || shoreEdge) {
              waterPushTimeRef.current += dt;
              const distToCanoe = Math.hypot(nx - cs.x, nz - cs.z);
              const boardThreshold = distToCanoe < 6.0 ? 0.07 : 0.22;

              if (waterPushTimeRef.current >= boardThreshold) {
                if (distToCanoe <= 3.6 && pierEdge !== 'west') {
                  // Step directly into the canoe moored right here
                  const safe = clampCanoeXZ(cs.x, cs.z);
                  cs.x = safe.x;
                  cs.z = safe.z;
                  if (-Math.sin(cs.yaw) > -0.1) {
                    cs.yaw = Math.PI * 0.5;
                  }
                } else if (pierEdge === 'west') {
                  cs.x = PIER_END_X - 2.35;
                  cs.z = nz;
                  cs.yaw = Math.PI * 0.5;
                } else if (pierEdge === 'south' || pierEdge === 'north') {
                  const sideSign = pierEdge === 'south' ? 1 : -1;
                  const deckHalfW =
                    nx <= PIER_TERRACE_START_X ? PIER_TERRACE_HALF_WIDTH : PIER_HALF_WIDTH;
                  const launchZ = STAIR_Z + sideSign * (deckHalfW + 1.55);
                  cs.x = Math.min(nx, getAlpineLakeShoreX(launchZ) - 2.2);
                  cs.z = launchZ;
                  cs.yaw = Math.PI * (sideSign > 0 ? 0.56 : 0.44);
                } else {
                  cs.x = shoreX - 2.35;
                  cs.z = nz;
                  cs.yaw = Math.PI * 0.5;
                }

                const launchSafe = clampCanoeXZ(cs.x, cs.z);
                cs.x = launchSafe.x;
                cs.z = launchSafe.z;
                cs.occupied = true;
                cs.speed = 3.2;
                cs.turnRate = 0;
                cs.paddleEffort = 0.45;
                velXRef.current = 0;
                velZRef.current = 0;
                disembarkCooldownRef.current = CANOE_LAUNCH_COOLDOWN;
                waterPushTimeRef.current = 0;
                dockPushTimeRef.current = 0;
                seatTransitionRef.current = 0.42;
                targetYawRef.current = cs.yaw;
                targetPitchRef.current = THREE.MathUtils.clamp(targetPitchRef.current, -0.08, 0.22);
                isWalking = false;
                onCanoeChange(true);
                onCanoeSplash?.(true);
              }
            } else {
              waterPushTimeRef.current = 0;
            }
          } else {
            waterPushTimeRef.current = 0;
          }
        }
      } else {
        waterPushTimeRef.current = 0;
        const speedBefore = Math.hypot(velXRef.current, velZRef.current);

        // Trigger a subtle crystalline ice-glide whisper right when releasing movement on the Frozen Lake
        if (wasMovingOnIceRef.current && onFrozenIce && speedBefore > 2.2) {
          onIceSlide?.(THREE.MathUtils.clamp(speedBefore / SPRINT_SPEED, 0.28, 1.0));
        }

        if ((onFrozenIce || carriedIceMomentumRef.current) && speedBefore > 0.08) {
          let nextSpeed: number;
          if (onFrozenIce) {
            // Smooth ~2s coasting glide on glassy frozen lake ice before coming to a clean stop
            carriedIceMomentumRef.current = true;
            nextSpeed = Math.max(
              0,
              speedBefore * Math.exp(-ICE_SLIDE_DRAG * dt) - ICE_SLIDE_FRICTION * dt
            );
          } else {
            // Sliding off the ice onto the snowy bank catches boots naturally within ~0.2s
            nextSpeed = Math.max(
              0,
              speedBefore * Math.exp(-LAND_SLIDE_BRAKE * dt) - 1.8 * dt
            );
          }

          if (nextSpeed <= 0.08) {
            velXRef.current = 0;
            velZRef.current = 0;
            carriedIceMomentumRef.current = false;
          } else {
            const ratio = nextSpeed / speedBefore;
            velXRef.current *= ratio;
            velZRef.current *= ratio;
            playerMoveDirRef.current.set(velXRef.current / nextSpeed, 0, velZRef.current / nextSpeed);

            const prevX = posXRef.current;
            const prevZ = posZRef.current;
            const rawNextX = prevX + velXRef.current * dt;
            const rawNextZ = prevZ + velZRef.current * dt;
            const [nx, nz] = clampPlayerXZ(rawNextX, rawNextZ, prevX, prevZ);
            posXRef.current = nx;
            posZRef.current = nz;

            // Damp velocity if sliding hits a world boundary
            const actualDist = Math.hypot(nx - prevX, nz - prevZ);
            const expectedDist = nextSpeed * dt;
            if (expectedDist > 0.001 && actualDist < expectedDist * 0.5) {
              velXRef.current *= 0.4;
              velZRef.current *= 0.4;
            }
          }
        } else {
          velXRef.current = 0;
          velZRef.current = 0;
          carriedIceMomentumRef.current = false;
        }
      }
      wasMovingOnIceRef.current = isMovingInput && onFrozenIce;
    }

    // Smooth look damping
    const lookAlpha = 1 - Math.exp(-18 * dt);
    const yawStep = Math.atan2(
      Math.sin(targetYawRef.current - yawRef.current),
      Math.cos(targetYawRef.current - yawRef.current)
    );
    yawRef.current += yawStep * lookAlpha;
    pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, targetPitchRef.current, lookAlpha);

    // Camera position & height binding: seated inside canoe vs. walking on ground/wood
    if (cs.occupied) {
      const seatX = cs.x + Math.sin(cs.yaw) * CANOE_SEAT_LOCAL_Z;
      const seatZ = cs.z + Math.cos(cs.yaw) * CANOE_SEAT_LOCAL_Z;
      const seatWave = getAlpineLakeWaveOffset(seatX, seatZ, now);
      const seatY = ALPINE_LAKE_WATER_Y + seatWave + CANOE_EYE_HEIGHT_ABOVE_WATER - 0.032;

      if (seatTransitionRef.current > 0) {
        seatTransitionRef.current = Math.max(0, seatTransitionRef.current - dt);
        const seatAlpha = 1 - Math.exp(-11 * dt);
        posXRef.current = THREE.MathUtils.lerp(posXRef.current, seatX, seatAlpha);
        posZRef.current = THREE.MathUtils.lerp(posZRef.current, seatZ, seatAlpha);
      } else {
        posXRef.current = seatX;
        posZRef.current = seatZ;
      }

      walkBobRef.current = THREE.MathUtils.lerp(walkBobRef.current, 0, 1 - Math.exp(-10 * dt));
      wasWalkingRef.current = false;
      currentYRef.current = THREE.MathUtils.lerp(
        currentYRef.current,
        seatY,
        1 - Math.exp(-14 * dt)
      );
    } else {
      // Subtle natural footsteps head-bob + soft footstep SFX synced to each stride trough
      if (isWalking) {
        const onIceNow = isInsideFrozenLake(posXRef.current, posZRef.current, 0.25);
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
              getWoodStructureHeight(posXRef.current, posZRef.current) !== null
                ? 'wood'
                : onIceNow
                ? 'ice'
                : getSnowFactor(posXRef.current, posZRef.current) > 0.36
                ? 'snow'
                : getDistanceToFootpath(posXRef.current, posZRef.current) < 2.15 ||
                  posXRef.current < getAlpineLakeShoreX(posZRef.current) + 18
                ? 'path'
                : 'grass';
            onFootstep(movement.sprint, surface);
          }
        }
        const desiredBob = Math.sin(walkPhaseRef.current) * (onIceNow ? 0.036 : 0.055);
        walkBobRef.current = THREE.MathUtils.lerp(walkBobRef.current, desiredBob, 1 - Math.exp(-12 * dt));
      } else {
        walkBobRef.current = THREE.MathUtils.lerp(walkBobRef.current, 0, 1 - Math.exp(-10 * dt));
      }
      wasWalkingRef.current = isWalking;

      // Bind camera height tightly to the ground surface directly underfoot
      const desiredEyeY = getStandingHeight(posXRef.current, posZRef.current);
      currentYRef.current = THREE.MathUtils.lerp(
        currentYRef.current,
        desiredEyeY,
        1 - Math.exp(-16 * dt)
      );
    }

    camera.rotation.order = 'YXZ';
    camera.position.set(posXRef.current, currentYRef.current + walkBobRef.current, posZRef.current);
    camera.rotation.set(pitchRef.current, yawRef.current, 0);

    // 4. Smooth Optical FOV Zoom (scroll wheel without lifting off the ground)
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

    // Focus point slightly ahead of the player so grasshoppers & streamed grass stay active on land
    const fwdX = -Math.sin(yawRef.current);
    const fwdZ = -Math.cos(yawRef.current);
    const focusX = THREE.MathUtils.clamp(posXRef.current + fwdX * 8, PIER_END_X - 10, EAST_GROTTO_MAX_X + 14);
    const focusZ = THREE.MathUtils.clamp(posZRef.current + fwdZ * 8, SNOW_PLAYABLE_MIN_Z - 12, WORLD_WALK_BOUND);
    playerFocusRef.current.set(focusX, getTerrainMeshHeight(focusX, focusZ), focusZ);
    playerPosRef.current.set(
      posXRef.current,
      cs.occupied ? ALPINE_LAKE_WATER_Y : currentYRef.current - EYE_HEIGHT,
      posZRef.current
    );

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
  });

  return null;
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
  const rawTimeParam = urlParams?.get('time');
  const initialTimeOfDay: TimeOfDay =
    rawTimeParam === 'morning' ||
    rawTimeParam === 'afternoon' ||
    rawTimeParam === 'golden' ||
    rawTimeParam === 'dusk'
      ? rawTimeParam
      : 'golden';

  const [bugCount, setBugCount] = useState(18);
  const [jumpingEnabled, setJumpingEnabled] = useState(true);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(initialTimeOfDay);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.45);
  const [jumpSfxEnabled, setJumpSfxEnabled] = useState(true);
  const [controlsCollapsed, setControlsCollapsed] = useState(true);
  const [travelCollapsed, setTravelCollapsed] = useState(true);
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
  const gotoParam = urlParams?.get('goto');
  const startInCanoe = gotoParam === 'canoe';
  const initialPose: PlayerPose =
    gotoParam === 'pond'
      ? POND_OVERLOOK_POSE
      : gotoParam === 'lake'
      ? LAKE_STAIRS_OVERLOOK_POSE
      : gotoParam === 'lakeshore'
      ? LAKE_PIER_POSE
      : gotoParam === 'lakebeach'
      ? LAKE_BEACH_POSE
      : gotoParam === 'canoe'
      ? LAKE_CANOE_POSE
      : gotoParam === 'forest'
      ? FOREST_ENTRANCE_POSE
      : gotoParam === 'deepforest'
      ? DEEP_FOREST_POSE
      : gotoParam === 'waterfall'
      ? WATERFALL_GROTTO_POSE
      : gotoParam === 'snowtrail'
      ? SNOW_TRAIL_FORK_POSE
      : gotoParam === 'frozenlake'
      ? FROZEN_LAKE_POSE
      : gotoParam === 'frozenice'
      ? FROZEN_LAKE_ICE_POSE
      : CLEARING_POSE;
  const savedPoseRef = useRef<PlayerPose>({ ...initialPose });
  const canoeStateRef = useRef<CanoeState>(
    startInCanoe
      ? {
          ...DEFAULT_MOORED_CANOE,
          occupied: true,
          x: LAKE_CANOE_START.x,
          z: LAKE_CANOE_START.z,
          yaw: LAKE_CANOE_START.yaw,
          speed: 5.5,
          paddleEffort: 0.6,
          paddlePhase: 0.9,
        }
      : { ...DEFAULT_MOORED_CANOE }
  );
  const [inCanoe, setInCanoe] = useState(startInCanoe);
  const initialStandingY = startInCanoe
    ? ALPINE_LAKE_WATER_Y + CANOE_EYE_HEIGHT_ABOVE_WATER - 0.032
    : getStandingHeight(initialPose.x, initialPose.z);
  const [navStatus, setNavStatus] = useState<NavStatus>({
    x: initialPose.x,
    z: initialPose.z,
    headingRad: -initialPose.yaw,
  });
  const [movement, setMovement] = useState<MovementState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
    rotateLeft: false,
    rotateRight: false,
    sprint: false,
  });
  const lastForwardTapRef = useRef(0);
  const forwardTouchSprintRef = useRef(false);

  const handleForwardDown = useCallback(() => {
    const now = performance.now();
    const isDoubleTap = now - lastForwardTapRef.current <= 360;
    lastForwardTapRef.current = isDoubleTap ? 0 : now;
    forwardTouchSprintRef.current = isDoubleTap;
    setMovement((m) => ({
      ...m,
      forward: true,
      sprint: isDoubleTap ? true : m.sprint,
    }));
  }, []);

  const handleForwardUp = useCallback(() => {
    const wasTouchSprint = forwardTouchSprintRef.current;
    forwardTouchSprintRef.current = false;
    setMovement((m) => ({
      ...m,
      forward: false,
      sprint: wasTouchSprint ? false : m.sprint,
    }));
  }, []);
  
  // Shared registry for collision detection & live player exploration focus
  const positionsRef = useRef<Map<number, THREE.Vector3>>(new Map());
  const playerFocusRef = useRef(
    new THREE.Vector3(
      initialPose.x - Math.sin(initialPose.yaw) * 8,
      getTerrainHeight(initialPose.x, initialPose.z),
      initialPose.z - Math.cos(initialPose.yaw) * 8
    )
  );
  const playerPosRef = useRef(
    new THREE.Vector3(
      initialPose.x,
      startInCanoe ? ALPINE_LAKE_WATER_Y : getTerrainMeshHeight(initialPose.x, initialPose.z),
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

  // Modulate procedural rushing waterfall audio smoothly as the player approaches the Hidden Grotto
  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    const dist = Math.hypot(navStatus.x - 355, navStatus.z - WATERFALL_Z);
    const prox = 1 - THREE.MathUtils.smoothstep(dist, 22, 108);
    engine.setWaterfallProximity(prox);
  }, [navStatus.x, navStatus.z, audioEnabled]);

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

  const handleIceSlide = useCallback((intensity: number) => {
    audioEngineRef.current?.playIceSlideSound(intensity);
  }, []);

  const handlePaddleStroke = useCallback((isSprint: boolean, side: number) => {
    audioEngineRef.current?.playPaddleStrokeSound(isSprint, side);
  }, []);

  const handleCanoeSplash = useCallback((boarding: boolean) => {
    audioEngineRef.current?.playCanoeSplashSound(boarding);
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
    setAnalyzeModel('lubber');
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

  const handleResetView = () => {
    fovTargetRef.current = DEFAULT_FOV;
    glideGoalRef.current = { ...CLEARING_POSE };
  };

  const handleVisitPond = () => {
    fovTargetRef.current = DEFAULT_FOV;
    glideGoalRef.current = { ...POND_OVERLOOK_POSE };
  };

  const handleVisitLake = () => {
    fovTargetRef.current = DEFAULT_FOV;
    glideGoalRef.current = { ...LAKE_STAIRS_OVERLOOK_POSE };
  };

  const handleVisitForest = () => {
    fovTargetRef.current = DEFAULT_FOV;
    glideGoalRef.current = { ...FOREST_ENTRANCE_POSE };
  };

  const handleVisitFrozenLake = () => {
    fovTargetRef.current = DEFAULT_FOV;
    glideGoalRef.current = { ...FROZEN_LAKE_POSE };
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
      forwardTouchSprintRef.current = false;
      lastForwardTapRef.current = 0;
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

  const handleRetryScene = () => {
    setBugCount((c) => Math.min(c, 6));
    setContextLost(false);
    setGlError(null);
    setRenderStalled(false);
    setHasRenderedFrame(false);
    setRuntimeError(null);
    setDiagStage('retrying');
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
              ? 'If this tab previously crashed WebGL, closing and reopening it in Chrome usually clears the block.'
              : 'Reload to restore the scene, or retry with fewer grasshoppers.'}
          </p>
          <div className="mb-4 max-w-xs break-words rounded-lg bg-white/80 px-3 py-2 text-left font-mono text-[10px] text-slate-600 border border-slate-200">
            <div>stage: {diagStage}</div>
            <div>mobile: {String(IS_MOBILE_DEVICE)} · bugs: {bugCount}</div>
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
              onClick={handleRetryScene}
              className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow border border-slate-200"
            >
              Retry Lighter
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
                fovTargetRef={fovTargetRef}
                glideGoalRef={glideGoalRef}
                movement={movement}
                savedPoseRef={savedPoseRef}
                playerFocusRef={playerFocusRef}
                playerPosRef={playerPosRef}
                playerMoveDirRef={playerMoveDirRef}
                canoeStateRef={canoeStateRef}
                onNavUpdate={setNavStatus}
                onCanoeChange={setInCanoe}
                onFootstep={handleFootstep}
                onIceSlide={handleIceSlide}
                onPaddleStroke={handlePaddleStroke}
                onCanoeSplash={handleCanoeSplash}
              />
              <PerspectiveCamera
                makeDefault
                position={[initialPose.x, initialStandingY, initialPose.z]}
                fov={DEFAULT_FOV}
                near={0.15}
                far={2400}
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
              <MeadowRealistic
                shadeSpots={SHADE_SPOTS}
                paused={analyzeMode}
                playerFocusRef={playerFocusRef}
                playerPosRef={playerPosRef}
                bugPositionsRef={positionsRef}
                timeOfDay={timeOfDay}
              />
              <MeadowLandmarks
                timeOfDay={timeOfDay}
                paused={analyzeMode}
              />
              <AlpineLakeWorld
                timeOfDay={timeOfDay}
                paused={analyzeMode}
              />
              <AlpineLakeCanoe
                canoeStateRef={canoeStateRef}
                timeOfDay={timeOfDay}
                paused={analyzeMode}
              />
              <DarkForestWaterfallWorld
                timeOfDay={timeOfDay}
                paused={analyzeMode}
              />
              <SnowyHighlandsWorld
                timeOfDay={timeOfDay}
                playerPosRef={playerPosRef}
                paused={analyzeMode}
              />
              <MeadowWildlife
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
                  hardVariant={gh.hardVariant}
                  paused={analyzeMode}
                  playerFocusRef={playerFocusRef}
                  playerPosRef={playerPosRef}
                  playerMoveDirRef={playerMoveDirRef}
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
            className={`bg-white/80 backdrop-blur-md rounded-2xl shadow-xl border border-white/50 flex flex-col max-h-[calc(100dvh-6.5rem)] overflow-y-auto ${
              controlsCollapsed ? 'p-1.5 gap-0' : 'p-3 gap-2.5 min-w-[216px]'
            }`}
          >
            <div className="flex items-center justify-end gap-1">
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
                onClick={() => setControlsCollapsed(prev => !prev)}
                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 transition-colors"
                title={controlsCollapsed ? "Expand Controls" : "Collapse Controls"}
                aria-expanded={!controlsCollapsed}
                aria-label={controlsCollapsed ? "Expand Controls" : "Collapse Controls"}
              >
                {controlsCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </button>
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
              </>
            )}
          </div>
        </div>

        {/* Top Right Exploration Compass & Landmark Chip */}
        {(() => {
          const distFromClearing = Math.hypot(navStatus.x, navStatus.z);
          const distFromPond = Math.hypot(navStatus.x - POND_CENTER.x, navStatus.z - POND_CENTER.z);
          const distFromLake = Math.hypot(navStatus.x - (-298), navStatus.z - STAIR_Z);
          const distFromForest = Math.hypot(navStatus.x - FOREST_ENTRANCE_X, navStatus.z - FOREST_ENTRANCE_Z);
          const distFromWaterfall = Math.hypot(navStatus.x - WATERFALL_POOL_CENTER.x, navStatus.z - WATERFALL_Z);
          const distFromFrozenLake = Math.hypot(
            navStatus.x - FROZEN_LAKE_CENTER.x,
            navStatus.z - FROZEN_LAKE_CENTER.z
          );
          const headingDeg = (navStatus.headingRad * 180) / Math.PI;
          const normDeg = ((headingDeg % 360) + 360) % 360;
          const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
          const facingLabel = cardinals[Math.round(normDeg / 45) % 8];

          // Determine current named area
          let areaLabel = 'Meadow Hills';
          if (inCanoe) {
            areaLabel = 'Alpine Lake · Canoe';
          } else if (distFromClearing < 34) {
            areaLabel = 'Clearing';
          } else if (navStatus.x < -294) {
            areaLabel = 'Alpine Lake';
          } else if (navStatus.x < -246 && Math.abs(navStatus.z - STAIR_Z) < 18) {
            areaLabel = 'Lake Stairs';
          } else if (isInsideFrozenLake(navStatus.x, navStatus.z, 18)) {
            areaLabel = 'Frozen Lake';
          } else if (getSnowFactor(navStatus.x, navStatus.z) > 0.36) {
            areaLabel = 'Snowy Woods';
          } else if (navStatus.x > 314 && Math.abs(navStatus.z - WATERFALL_Z) < 36) {
            areaLabel = 'Waterfall';
          } else if (navStatus.x > 240 && Math.abs(navStatus.z - WATERFALL_Z) < 48) {
            areaLabel = 'Dark Forest';
          } else if (distFromPond < 36) {
            areaLabel = 'Valley Pond';
          } else {
            for (const lm of LANDMARK_LOCATIONS) {
              if (
                lm.id === 'clearing' ||
                lm.id === 'pond' ||
                lm.id === 'lake' ||
                lm.id === 'waterfall' ||
                lm.id === 'frozenLake'
              ) {
                continue;
              }
              if (Math.hypot(navStatus.x - lm.x, navStatus.z - lm.z) < 38) {
                areaLabel = lm.label;
                break;
              }
            }
          }

          const showBackToClearing = distFromClearing > 36;
          const showVisitPond = distFromPond > 34;
          const showVisitLake = distFromLake > 58;
          const inDarkForestArea = navStatus.x >= 246 && Math.abs(navStatus.z - WATERFALL_Z) < 52;
          const showVisitForest = distFromForest > 32 && distFromWaterfall > 42 && !inDarkForestArea;
          const showVisitFrozenLake = distFromFrozenLake > 62;

          return (
            <div className="absolute top-4 right-4 sm:top-6 sm:right-6 pointer-events-auto flex flex-col items-end gap-1.5">
              <div
                className="bg-white/80 backdrop-blur-md px-2.5 py-2 rounded-2xl shadow-xl border border-white/50 flex items-center gap-2.5"
                title="Compass rose with landmark indicators (Lime: Clearing, Sky: Valley Pond, Amber: West Ridge, Royal Blue: Alpine Lake, Teal: Waterfall, Ice Blue: Frozen Lake)"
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

              {/* Contextual Landmark Exploration Chips (collapsible, single chip by default) */}
              {(showVisitLake || showVisitFrozenLake || showVisitForest || showVisitPond || showBackToClearing) && (
                <div className="flex flex-col items-end gap-1.5">
                  <button
                    onClick={() => setTravelCollapsed((prev) => !prev)}
                    aria-expanded={!travelCollapsed}
                    className="flex items-center gap-1.5 bg-white/80 hover:bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-white/60 text-slate-700 transition-all text-[9px] font-bold uppercase tracking-wider"
                    title={travelCollapsed ? 'Show quick-travel destinations' : 'Hide quick-travel destinations'}
                  >
                    <Compass size={11} className="text-slate-600" />
                    <span>Travel</span>
                    {travelCollapsed ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
                  </button>
                  {!travelCollapsed && (
                    <>
                      {showVisitLake && (
                        <button
                          onClick={() => {
                            handleVisitLake();
                            setTravelCollapsed(true);
                          }}
                          className="flex items-center gap-1.5 bg-white/80 hover:bg-indigo-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-indigo-200/80 text-indigo-700 transition-all text-[9px] font-bold uppercase tracking-wider"
                          title="Glide to the wooden stairs overlooking the Alpine Lake"
                        >
                          <Mountain size={11} />
                          <span>Alpine Lake</span>
                        </button>
                      )}
                      {showVisitFrozenLake && (
                        <button
                          onClick={() => {
                            handleVisitFrozenLake();
                            setTravelCollapsed(true);
                          }}
                          className="flex items-center gap-1.5 bg-white/80 hover:bg-cyan-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-cyan-200/80 text-cyan-800 transition-all text-[9px] font-bold uppercase tracking-wider"
                          title="Glide to the Snowy Highlands overlooking the Frozen Lake"
                        >
                          <Snowflake size={11} />
                          <span>Frozen Lake</span>
                        </button>
                      )}
                      {showVisitForest && (
                        <button
                          onClick={() => {
                            handleVisitForest();
                            setTravelCollapsed(true);
                          }}
                          className="flex items-center gap-1.5 bg-white/80 hover:bg-teal-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-teal-200/80 text-teal-800 transition-all text-[9px] font-bold uppercase tracking-wider"
                          title="Glide to the Dark Forest entrance leading to the hidden Waterfall"
                        >
                          <TreePine size={11} />
                          <span>Dark Forest</span>
                        </button>
                      )}
                      {showVisitPond && (
                        <button
                          onClick={() => {
                            handleVisitPond();
                            setTravelCollapsed(true);
                          }}
                          className="flex items-center gap-1.5 bg-white/80 hover:bg-sky-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-sky-200/80 text-sky-700 transition-all text-[9px] font-bold uppercase tracking-wider"
                          title="Glide over the hills to the Valley Pond"
                        >
                          <Waves size={11} />
                          <span>Valley Pond</span>
                        </button>
                      )}
                      {showBackToClearing && (
                        <button
                          onClick={() => {
                            handleResetView();
                            setTravelCollapsed(true);
                          }}
                          className="flex items-center gap-1.5 bg-white/80 hover:bg-lime-50 backdrop-blur-md px-2.5 py-1.5 rounded-xl shadow-lg border border-lime-200/80 text-lime-700 transition-all text-[9px] font-bold uppercase tracking-wider"
                          title="Glide back to the starting Clearing (R)"
                        >
                          <Home size={11} />
                          <span>Clearing</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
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
            onPointerDown={handleForwardDown}
            onPointerUp={handleForwardUp}
            onPointerLeave={handleForwardUp}
            onPointerCancel={handleForwardUp}
            onContextMenu={(e) => e.preventDefault()}
            className={`relative p-2.5 sm:p-3 rounded-2xl transition-all touch-none select-none ${
              movement.forward && movement.sprint
                ? 'bg-amber-500 text-white shadow-lg shadow-amber-200 scale-95'
                : movement.forward
                ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
            title={
              inCanoe
                ? "Paddle Forward (Double-tap & hold to paddle fast)"
                : "Move Forward (Double-tap & hold to sprint)"
            }
          >
            <ArrowUp size={20} />
            {movement.forward && movement.sprint && (
              <Zap size={9} className="absolute top-1 right-1 fill-current" />
            )}
          </button>
          <div />

          <button 
            onPointerDown={() => setMovement(m => ({ ...m, left: true }))}
            onPointerUp={() => setMovement(m => ({ ...m, left: false }))}
            onPointerLeave={() => setMovement(m => ({ ...m, left: false }))}
            onPointerCancel={() => setMovement(m => ({ ...m, left: false }))}
            className={`p-2.5 sm:p-3 rounded-2xl transition-all ${movement.left ? 'bg-lime-500 text-white shadow-lg shadow-lime-200 scale-95' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            title={inCanoe ? "Steer Left (A / Left)" : "Walk Left (A)"}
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
            title={inCanoe ? "Steer Right (D / Right)" : "Walk Right (D)"}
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
            title={inCanoe ? "Back-Paddle (S / Down)" : "Walk Backward (S / Down)"}
          >
            <ArrowDown size={20} />
          </button>
          <div />
        </div>

        <div className="hidden sm:flex items-center gap-2.5 text-slate-500 bg-white/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full border border-white/40 shadow-sm">
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider">
            <Move size={11} className="text-lime-600" />
            {inCanoe
              ? 'Drag: Look • W/S: Paddle • A/D: Steer'
              : 'Drag: Look • WASD: Walk • Shift: Fast'}
          </div>
          <div className="w-px h-3 bg-slate-300" />
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider">
            <ZoomIn size={11} className="text-lime-600" />
            {inCanoe
              ? 'Paddle to Pier or Shore to Exit'
              : 'Scroll: Zoom • Arrows: Move/Turn'}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
    </SceneErrorBoundary>
  );
}

