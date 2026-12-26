import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';

import { GrasshopperHard } from './Grasshopper_hard';
import { GrasshopperExtraHard } from './Grasshopper_extra_hard';
import { GrasshopperUltraHard } from './Grasshopper_ultra_hard';
import {
  EnvironmentMode,
  getTerrainMeshHeight,
  WORLD_WALK_BOUND,
  isInsidePond,
  POND_CENTER,
  getPondRadiusAtAngle,
} from './terrainUtils';

const ROAM_WORLD_LIMIT = WORLD_WALK_BOUND - 5;
const LOCAL_ROAM_RADIUS = 40;
const RELOCATE_DISTANCE = 48;
const FOOT_CLEARANCE = 0.014;

/**
 * Computes exact rendered-triangle ground Y and local YXZ pitch/roll so all six feet
 * rest cleanly on sloped or creased terrain without clipping into the meadow floor.
 */
function getGroundedPose(
  x: number,
  z: number,
  yaw: number,
  scale: number,
  envMode: EnvironmentMode
): { y: number; pitch: number; roll: number } {
  const hCenter = getTerrainMeshHeight(x, z, envMode);
  if (envMode === 'basic') {
    return { y: hCenter + FOOT_CLEARANCE, pitch: 0, roll: 0 };
  }

  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const fwdDist = 0.42 * scale;
  const backDist = 0.56 * scale;
  const sideDist = 0.26 * scale;

  const hFwd = getTerrainMeshHeight(x + sinY * fwdDist, z + cosY * fwdDist, envMode);
  const hBack = getTerrainMeshHeight(x - sinY * backDist, z - cosY * backDist, envMode);
  const hPlusX = getTerrainMeshHeight(x + cosY * sideDist, z - sinY * sideDist, envMode);
  const hMinusX = getTerrainMeshHeight(x - cosY * sideDist, z + sinY * sideDist, envMode);

  const pitch = THREE.MathUtils.clamp(-Math.atan2(hFwd - hBack, fwdDist + backDist), -0.55, 0.55);
  const roll = THREE.MathUtils.clamp(Math.atan2(hPlusX - hMinusX, sideDist * 2), -0.55, 0.55);

  // Lift slightly if straddling a convex crease between terrain triangles so no foot dips below ground
  const planeFwd = hCenter - Math.tan(pitch) * fwdDist;
  const planeBack = hCenter + Math.tan(pitch) * backDist;
  const planePlusX = hCenter + Math.tan(roll) * sideDist;
  const planeMinusX = hCenter - Math.tan(roll) * sideDist;
  const maxDeficit = Math.max(
    0,
    hFwd - planeFwd,
    hBack - planeBack,
    hPlusX - planePlusX,
    hMinusX - planeMinusX
  );

  return {
    y: hCenter + maxDeficit + FOOT_CLEARANCE,
    pitch,
    roll,
  };
}

function nudgeOutOfPond(x: number, z: number): [number, number] {
  if (!isInsidePond(x, z, 1.6)) return [x, z];
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.z;
  const theta = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dz, dx) : Math.random() * Math.PI * 2;
  const safeR = getPondRadiusAtAngle(theta) + 2.4;
  return [
    THREE.MathUtils.clamp(POND_CENTER.x + Math.cos(theta) * safeR, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT),
    THREE.MathUtils.clamp(POND_CENTER.z + Math.sin(theta) * safeR, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT),
  ];
}

interface GrasshopperProps {
  id: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  jumpingEnabled?: boolean;
  allPositions: React.MutableRefObject<Map<number, THREE.Vector3>>;
  shadeSpots?: { pos: number[], radius: number }[];
  mode?: 'easy' | 'hard';
  hardVariant?: 'extra-hard' | 'ultra-hard';
  envMode?: EnvironmentMode;
  paused?: boolean;
  playerFocusRef?: React.MutableRefObject<THREE.Vector3>;
  playerPosRef?: React.MutableRefObject<THREE.Vector3>;
  playerMoveDirRef?: React.MutableRefObject<THREE.Vector3>;
  isFollowed?: boolean;
  onJumpSound?: (distanceToPlayer: number, isFlight: boolean) => void;
  onLandSound?: (distanceToPlayer: number, isFlight: boolean, hopHeight: number) => void;
}

type BehaviorState = 'IDLE' | 'JUMPING' | 'TURNING';

export const Grasshopper = React.memo<GrasshopperProps>(({ 
  id,
  position, 
  rotation = [0, 0, 0], 
  scale = 1,
  jumpingEnabled = true,
  allPositions,
  shadeSpots = [],
  mode = 'hard',
  hardVariant,
  envMode = 'basic',
  paused = false,
  playerFocusRef,
  playerPosRef,
  playerMoveDirRef,
  isFollowed = false,
  onJumpSound,
  onLandSound
}) => {
  const fallbackHardVariant = useMemo<'extra-hard' | 'ultra-hard'>(
    () => (Math.random() < 0.5 ? 'extra-hard' : 'ultra-hard'),
    []
  );
  const activeHardVariant = hardVariant ?? fallbackHardVariant;

  const envModeRef = useRef<EnvironmentMode>(envMode);
  envModeRef.current = envMode;
  const isFollowedRef = useRef<boolean>(isFollowed);
  isFollowedRef.current = isFollowed;
  const onJumpSoundRef = useRef(onJumpSound);
  onJumpSoundRef.current = onJumpSound;
  const onLandSoundRef = useRef(onLandSound);
  onLandSoundRef.current = onLandSound;

  const groupRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const frontRightLegRef = useRef<THREE.Group>(null);
  const frontLeftLegRef = useRef<THREE.Group>(null);
  const antennaeRef = useRef<THREE.Group>(null);
  const [behavior, setBehavior] = useState<BehaviorState>('IDLE');
  const [isFlying, setIsFlying] = useState(false);
  const isJumping = behavior === 'JUMPING';
  const isJumpingRef = useRef(false);
  const isJumpPending = useRef(false);
  const [hovered, setHovered] = useState(false);
  const jumpStartTime = useRef(0);
  const lastFrameTime = useRef(0);
  const lastRelocateCheckRef = useRef(-0.4 + (id % 10) * 0.04);
  const initialPos = useRef(new THREE.Vector3(...position));
  const targetPos = useRef(new THREE.Vector3(...position));
  const targetRotation = useRef(rotation[1]);
  const isFlightActive = useRef(false);
  const flightDuration = useRef(0.42);
  const flightHeight = useRef(2.2);
  const flightLateralCurve = useRef(0);
  
  // Initialize position and rotation once (centered around current player location)
  useEffect(() => {
    if (groupRef.current) {
      groupRef.current.rotation.order = 'YXZ';
      const focusX = playerFocusRef?.current.x ?? 0;
      const focusZ = playerFocusRef?.current.z ?? 0;
      const [startX, startZ] = nudgeOutOfPond(
        THREE.MathUtils.clamp(focusX + position[0], -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT),
        THREE.MathUtils.clamp(focusZ + position[2], -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT)
      );
      const startPose = getGroundedPose(startX, startZ, rotation[1], scale, envModeRef.current);
      groupRef.current.position.set(startX, startPose.y, startZ);
      groupRef.current.rotation.set(startPose.pitch, rotation[1], startPose.roll);
      initialPos.current.set(startX, startPose.y, startZ);
      targetPos.current.set(startX, startPose.y, startZ);
      allPositions.current.set(id, groupRef.current.position);
    }
  }, []);

  const jumpDistance = useRef(0);

  const jump = (
    isUserInitiated = false,
    triggerFlight = false,
    evadeFrom?: { x: number; z: number }
  ) => {
    if (isJumping || isJumpingRef.current || !groupRef.current || !jumpingEnabled) {
      isJumpPending.current = false;
      return;
    }
    
    const activeEnv = envModeRef.current;
    const centerX = playerFocusRef?.current.x ?? 0;
    const centerZ = playerFocusRef?.current.z ?? 0;
    const followed = isFollowedRef.current;

    // Capture current position as start of jump or flight
    initialPos.current.copy(groupRef.current.position);
    initialPos.current.y = getTerrainMeshHeight(initialPos.current.x, initialPos.current.z, activeEnv) + FOOT_CLEARANCE;
    
    // Use current rotation to determine forward direction
    const currentRot = groupRef.current.rotation.y;
    
    // Try to find a well-spaced target across candidates
    let finalTargetX = 0;
    let finalTargetZ = 0;
    let foundTarget = false;
    let finalForwardAngle = currentRot;

    // Occasionally drift toward a nearby shade perimeter during regular hops
    let seekingShade = false;
    let targetShade: { pos: number[]; radius: number } | null = null;
    if (!isUserInitiated && !triggerFlight && !evadeFrom && shadeSpots.length > 0 && Math.random() > 0.9) {
      const nearbySpots = shadeSpots.filter((spot) => {
        const dx = spot.pos[0] - initialPos.current.x;
        const dz = spot.pos[2] - initialPos.current.z;
        return dx * dx + dz * dz <= 42 * 42;
      });
      if (nearbySpots.length > 0) {
        targetShade = nearbySpots[Math.floor(Math.random() * nearbySpots.length)];
        seekingShade = true;
      }
    }

    const attempts = isUserInitiated ? 3 : 6;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < attempts; attempt++) {
      let forwardAngle;
      let distance;
      let candX: number;
      let candZ: number;

      if (evadeFrom) {
        // Spring briskly away from the player's footsteps with a natural sideward scatter
        const dxAway = initialPos.current.x - evadeFrom.x;
        const dzAway = initialPos.current.z - evadeFrom.z;
        const baseAway =
          Math.hypot(dxAway, dzAway) > 0.05
            ? Math.atan2(dxAway, dzAway)
            : currentRot + (Math.random() - 0.5) * 1.2;
        const scatter = (Math.random() - 0.5) * 1.3 + (attempt > 2 ? (attempt % 2 === 0 ? 0.65 : -0.65) : 0);
        forwardAngle = baseAway + scatter;
        distance = triggerFlight ? 8.5 + Math.random() * 5.5 : 3.4 + Math.random() * 2.6;
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      } else if (triggerFlight) {
        // Longer, sweeping aerial flight across the meadow
        const spread = 2.6;
        forwardAngle = currentRot + (Math.random() - 0.5) * spread + attempt * 0.7;
        distance = 8.5 + Math.random() * 6.5;
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      } else if (seekingShade && targetShade && attempt === 0) {
        const dx = targetShade.pos[0] + (Math.random() - 0.5) * 2.4 - initialPos.current.x;
        const dz = targetShade.pos[2] + (Math.random() - 0.5) * 2.4 - initialPos.current.z;
        forwardAngle = Math.atan2(dx, dz);
        distance = Math.min(5.2, Math.hypot(dx, dz));
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      } else {
        // Moderate regular hops
        const spread = isUserInitiated ? (attempt === 0 ? 0 : 0.6) : 1.4;
        forwardAngle = currentRot + (Math.random() - 0.5) * spread + (attempt > 2 ? Math.PI * 0.5 : 0);
        distance = 2.6 + Math.random() * 2.8;
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      }

      // Enforce outer world bounds and keep non-followed grasshoppers roaming around the player
      const outOfWorld = Math.abs(candX) > ROAM_WORLD_LIMIT || Math.abs(candZ) > ROAM_WORLD_LIMIT;
      const distFromPlayer = Math.hypot(candX - centerX, candZ - centerZ);
      const outOfLocalArea = !followed && distFromPlayer > LOCAL_ROAM_RADIUS;

      if (outOfWorld || outOfLocalArea) {
        if (followed || outOfWorld) {
          // Turn inward from world edge while allowing free roaming across the hills
          const inwardAngle = Math.atan2(centerX - initialPos.current.x, centerZ - initialPos.current.z) + (Math.random() - 0.5) * 1.4;
          const stepDist = triggerFlight ? 8.5 + Math.random() * 6 : 3.0 + Math.random() * 2.8;
          candX = THREE.MathUtils.clamp(initialPos.current.x + Math.sin(inwardAngle) * stepDist, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT);
          candZ = THREE.MathUtils.clamp(initialPos.current.z + Math.cos(inwardAngle) * stepDist, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT);
        } else {
          // Gently steer back toward the player's current neighborhood without funneling to the exact center
          const ringAngle = Math.random() * Math.PI * 2;
          const ringRadius = triggerFlight ? 10 + Math.random() * 24 : 8 + Math.random() * 26;
          candX = THREE.MathUtils.clamp(centerX + Math.cos(ringAngle) * ringRadius, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT);
          candZ = THREE.MathUtils.clamp(centerZ + Math.sin(ringAngle) * ringRadius, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT);
        }
        forwardAngle = Math.atan2(candX - initialPos.current.x, candZ - initialPos.current.z);
        distance = Math.hypot(candX - initialPos.current.x, candZ - initialPos.current.z);
      }

      // Keep landing spots on dry shoreline instead of the middle of the Valley Pond
      if (isInsidePond(candX, candZ, 1.6)) {
        [candX, candZ] = nudgeOutOfPond(candX, candZ);
        forwardAngle = Math.atan2(candX - initialPos.current.x, candZ - initialPos.current.z);
        distance = Math.hypot(candX - initialPos.current.x, candZ - initialPos.current.z);
      }

      // Evaluate horizontal distance to nearest neighbor to preserve even meadow spacing
      let nearestDist = Infinity;
      for (const [otherId, otherPos] of allPositions.current.entries()) {
        if (otherId === id) continue;
        const d = Math.hypot(candX - otherPos.x, candZ - otherPos.z);
        if (d < nearestDist) nearestDist = d;
      }

      if (isUserInitiated) {
        if (nearestDist >= 1.2 || attempt === attempts - 1) {
          finalTargetX = candX;
          finalTargetZ = candZ;
          finalForwardAngle = forwardAngle;
          jumpDistance.current = distance;
          foundTarget = true;
          break;
        }
      } else {
        const flightBonus = triggerFlight ? Math.min(distance * 0.35, 5.5) : 0;
        const evadeBonus = evadeFrom
          ? Math.min(Math.hypot(candX - evadeFrom.x, candZ - evadeFrom.z), 8.0) * 1.4
          : 0;
        const score = Math.min(nearestDist, 7.5) + flightBonus + evadeBonus + Math.random() * 1.4;
        if (score > bestScore) {
          bestScore = score;
          finalTargetX = candX;
          finalTargetZ = candZ;
          finalForwardAngle = forwardAngle;
          jumpDistance.current = distance;
          foundTarget = true;
        }
      }
    }

    if (!foundTarget) {
      isJumpPending.current = false;
      return; // Pause jump if no clear spot found
    }

    const landingPose = getGroundedPose(finalTargetX, finalTargetZ, finalForwardAngle, scale, activeEnv);
    targetPos.current.set(finalTargetX, landingPose.y, finalTargetZ);

    // Configure trajectory parameters for hop vs. sustained flight
    isFlightActive.current = triggerFlight;
    if (triggerFlight) {
      flightDuration.current = 1.25 + Math.random() * 0.4;
      flightHeight.current = 2.7 + Math.random() * 1.1;
      flightLateralCurve.current = (Math.random() - 0.5) * 2.6;
    } else {
      flightDuration.current = 0.42;
      flightHeight.current = 1.45 + Math.random() * 0.65;
      flightLateralCurve.current = 0;
    }
    setIsFlying(triggerFlight);

    // Face the target
    targetRotation.current = finalForwardAngle;
    groupRef.current.rotation.y = finalForwardAngle;
    
    isJumpingRef.current = true;
    setBehavior('JUMPING');
    isJumpPending.current = false;
    jumpStartTime.current = lastFrameTime.current;

    if (onJumpSoundRef.current) {
      const soundRefX = playerPosRef?.current.x ?? centerX;
      const soundRefZ = playerPosRef?.current.z ?? centerZ;
      const distToPlayer = Math.hypot(
        initialPos.current.x - soundRefX,
        initialPos.current.z - soundRefZ
      );
      onJumpSoundRef.current(distToPlayer, triggerFlight);
    }
  };

  useEffect(() => {
    // Register current position
    allPositions.current.set(id, groupRef.current ? groupRef.current.position : new THREE.Vector3(...position));
    if (paused) {
      return () => {
        allPositions.current.delete(id);
      };
    }
    
    const interval = setInterval(() => {
      if (behavior === 'IDLE' && jumpingEnabled && !paused) {
        const rand = Math.random();
        if (rand > 0.82) {
          // Start turning
          targetRotation.current = groupRef.current!.rotation.y + (Math.random() - 0.5) * Math.PI;
          setBehavior('TURNING');
        } else if (rand > 0.66) {
          // Random long-distance flight across the meadow
          jump(false, true);
        } else if (rand > 0.36) {
          // Regular shorter hop
          jump(false, false);
        }
      }
    }, 3000 + Math.random() * 3000);

    return () => {
      clearInterval(interval);
      allPositions.current.delete(id);
    };
  }, [behavior, jumpingEnabled, id, paused]);

  useFrame((state) => {
    if (paused || !groupRef.current) return;
    lastFrameTime.current = state.clock.getElapsedTime();

    // Update shared position registry EVERY frame so tracking is smooth
    allPositions.current.set(id, groupRef.current.position);

    const activeEnv = envModeRef.current;

    // Jump briskly out of the way if the player walks right up to / on top of this grasshopper
    if (behavior !== 'JUMPING' && !isJumpingRef.current && jumpingEnabled && !isJumpPending.current && playerPosRef) {
      const playerX = playerPosRef.current.x;
      const playerZ = playerPosRef.current.z;
      const distSqToFeet =
        (groupRef.current.position.x - playerX) * (groupRef.current.position.x - playerX) +
        (groupRef.current.position.z - playerZ) * (groupRef.current.position.z - playerZ);
      if (distSqToFeet < 2.25 * 2.25) {
        const startledFlight = Math.random() < 0.22;
        jump(false, startledFlight, { x: playerX, z: playerZ });
        return;
      }
    }

    if (behavior === 'JUMPING') {
      const elapsed = state.clock.getElapsedTime() - jumpStartTime.current;
      const duration = flightDuration.current;
      const t = Math.max(0, Math.min(1, elapsed / duration));
      const height = flightHeight.current;

      // Horizontal + linear ground-height movement
      groupRef.current.position.lerpVectors(initialPos.current, targetPos.current, t);

      if (isFlightActive.current) {
        // Curved aerial glide arc + sustained cruising altitude with gentle wing-beat lift
        const dx = targetPos.current.x - initialPos.current.x;
        const dz = targetPos.current.z - initialPos.current.z;
        const len = Math.max(0.001, Math.hypot(dx, dz));
        const perpX = dz / len;
        const perpZ = -dx / len;
        const lateralShift = Math.sin(t * Math.PI) * flightLateralCurve.current;
        groupRef.current.position.x += perpX * lateralShift;
        groupRef.current.position.z += perpZ * lateralShift;

        const cruiseArc = Math.sin(Math.pow(t, 0.78) * Math.PI);
        const wingBob = Math.sin(t * Math.PI * 5) * 0.12 * Math.sin(t * Math.PI);
        const arcY = cruiseArc * height + wingBob;
        const groundAtCurrent = getTerrainMeshHeight(groupRef.current.position.x, groupRef.current.position.z, activeEnv);
        groupRef.current.position.y = Math.max(groundAtCurrent + FOOT_CLEARANCE, groupRef.current.position.y + arcY);

        // Steer nose gently along instantaneous flight tangent & bank into turn
        const tangentLat = Math.PI * Math.cos(t * Math.PI) * flightLateralCurve.current;
        const vx = dx + perpX * tangentLat;
        const vz = dz + perpZ * tangentLat;
        groupRef.current.rotation.y = Math.atan2(vx, vz);
        groupRef.current.rotation.z =
          flightLateralCurve.current * 0.14 * Math.sin(t * Math.PI) +
          Math.sin(state.clock.getElapsedTime() * 44) * 0.03;

        // Climb pitch at launch -> level soar -> gentle flare on landing
        const climbSlope = Math.cos(Math.pow(t, 0.78) * Math.PI) * 0.55;
        groupRef.current.rotation.x = -climbSlope;
        groupRef.current.scale.set(scale, scale, scale);
      } else {
        // Parabolic hop arc (y = -4h(t-0.5)^2 + h)
        const arcY = -4 * height * Math.pow(t - 0.5, 2) + height;
        const groundAtCurrent = getTerrainMeshHeight(groupRef.current.position.x, groupRef.current.position.z, activeEnv);
        groupRef.current.position.y = Math.max(groundAtCurrent + FOOT_CLEARANCE, groupRef.current.position.y + arcY);

        groupRef.current.rotation.y = targetRotation.current;
        groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, 0, 0.25);

        // Squash and stretch
        const stretch = 1 + Math.sin(t * Math.PI) * 0.25;
        const squash = 1 - Math.sin(t * Math.PI) * 0.12;
        groupRef.current.scale.set(scale * squash, scale * stretch, scale * squash);

        // Pitch rotation
        const dy = -8 * height * (t - 0.5);
        const pitch = Math.atan2(dy, Math.max(0.5, jumpDistance.current) / duration) * 0.55;
        groupRef.current.rotation.x = -pitch;
      }

      if (t >= 1) {
        const landedWasFlight = isFlightActive.current;
        const landedPose = getGroundedPose(
          groupRef.current.position.x,
          groupRef.current.position.z,
          groupRef.current.rotation.y,
          scale,
          activeEnv
        );
        isJumpingRef.current = false;
        setBehavior('IDLE');
        setIsFlying(false);
        isFlightActive.current = false;
        groupRef.current.rotation.x = landedPose.pitch;
        groupRef.current.rotation.z = landedPose.roll;
        groupRef.current.position.y = landedPose.y;
        groupRef.current.scale.set(scale, scale, scale);
        initialPos.current.copy(groupRef.current.position);

        if (onLandSoundRef.current) {
          const soundRefX = playerPosRef?.current.x ?? playerFocusRef?.current.x ?? 0;
          const soundRefZ = playerPosRef?.current.z ?? playerFocusRef?.current.z ?? 0;
          const distToPlayer = Math.hypot(
            groupRef.current.position.x - soundRefX,
            groupRef.current.position.z - soundRefZ
          );
          onLandSoundRef.current(distToPlayer, landedWasFlight, height);
        }
      }
    } else if (behavior === 'TURNING') {
      // Smoothly rotate towards target rotation
      let diff = targetRotation.current - groupRef.current.rotation.y;
      
      // Normalize diff to [-PI, PI] to prevent wild spinning
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      
      groupRef.current.rotation.y += diff * 0.1;
      const turnPose = getGroundedPose(
        groupRef.current.position.x,
        groupRef.current.position.z,
        groupRef.current.rotation.y,
        scale,
        activeEnv
      );
      groupRef.current.position.y = turnPose.y;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, turnPose.pitch, 0.2);
      groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, turnPose.roll, 0.2);
      
      // Subtle leg movement while turning
      const turnTwitch = Math.sin(state.clock.getElapsedTime() * 15) * 0.05;
      if (rightLegRef.current) rightLegRef.current.rotation.z = 0.2 + turnTwitch;
      if (leftLegRef.current) leftLegRef.current.rotation.z = -0.2 - turnTwitch;

      if (Math.abs(diff) < 0.01) {
        setBehavior('IDLE');
      }
    } else {
      // IDLE state
      let px = groupRef.current.position.x;
      let pz = groupRef.current.position.z;

      // Seamlessly respawn far-behind grasshoppers around the player so meadow life stays nearby
      const now = state.clock.getElapsedTime();
      if (!isFollowedRef.current && playerFocusRef && now - lastRelocateCheckRef.current > 0.35) {
        lastRelocateCheckRef.current = now;
        const cx = playerFocusRef.current.x;
        const cz = playerFocusRef.current.z;
        const distToPlayer = Math.hypot(px - cx, pz - cz);

        if (distToPlayer > RELOCATE_DISTANCE) {
          const hasMoveDir = Boolean(playerMoveDirRef && playerMoveDirRef.current.lengthSq() > 0.01);
          const moveAngle = hasMoveDir
            ? Math.atan2(playerMoveDirRef!.current.z, playerMoveDirRef!.current.x)
            : 0;

          let bestX = cx;
          let bestZ = cz;
          let bestNearest = -1;

          for (let attempt = 0; attempt < 8; attempt++) {
            const angle =
              hasMoveDir && Math.random() < 0.65
                ? moveAngle + (Math.random() - 0.5) * Math.PI * 1.15
                : Math.random() * Math.PI * 2;
            const radius = 14 + Math.random() * 24;
            const [candX, candZ] = nudgeOutOfPond(
              THREE.MathUtils.clamp(cx + Math.cos(angle) * radius, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT),
              THREE.MathUtils.clamp(cz + Math.sin(angle) * radius, -ROAM_WORLD_LIMIT, ROAM_WORLD_LIMIT)
            );

            let nearestDist = Infinity;
            for (const [otherId, otherPos] of allPositions.current.entries()) {
              if (otherId === id) continue;
              const d = Math.hypot(candX - otherPos.x, candZ - otherPos.z);
              if (d < nearestDist) nearestDist = d;
            }

            if (nearestDist > bestNearest) {
              bestNearest = nearestDist;
              bestX = candX;
              bestZ = candZ;
            }
            if (nearestDist >= 7.5) break;
          }

          px = bestX;
          pz = bestZ;
          const nextYaw = Math.random() * Math.PI * 2;
          const nextPose = getGroundedPose(px, pz, nextYaw, scale, activeEnv);
          groupRef.current.position.set(px, nextPose.y, pz);
          groupRef.current.rotation.set(nextPose.pitch, nextYaw, nextPose.roll);
          initialPos.current.set(px, nextPose.y, pz);
          targetPos.current.set(px, nextPose.y, pz);
          targetRotation.current = nextYaw;
          allPositions.current.set(id, groupRef.current.position);
        }
      }

      const idleBreath = Math.sin(now * 2) * 0.008;
      const grounded = getGroundedPose(px, pz, groupRef.current.rotation.y, scale, activeEnv);
      groupRef.current.position.y = grounded.y;
      if (activeEnv === 'realistic') {
        groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, grounded.pitch, 0.2);
        groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, grounded.roll + idleBreath, 0.2);
      } else {
        groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, 0, 0.2);
        groupRef.current.rotation.z = idleBreath;
      }

      // React to others getting too close (startle jump to maintain personal space)
      if (jumpingEnabled && !isJumpPending.current) {
        for (const [otherId, otherPos] of allPositions.current.entries()) {
          if (otherId === id) continue;
          if (groupRef.current.position.distanceTo(otherPos) < 1.15) {
            // Someone is too close! Jump away after a tiny delay
            isJumpPending.current = true;
            setTimeout(() => jump(false), 120 + Math.random() * 240);
            break;
          }
        }
      }

      // Subtle leg twitch
      const legTwitch = Math.sin(state.clock.getElapsedTime() * 5) * 0.02;
      if (rightLegRef.current) rightLegRef.current.rotation.z = 0.2 + legTwitch;
      if (leftLegRef.current) leftLegRef.current.rotation.z = -0.2 - legTwitch;

      // Reset front legs
      if (frontRightLegRef.current) {
        frontRightLegRef.current.rotation.x = THREE.MathUtils.lerp(frontRightLegRef.current.rotation.x, 0.4, 0.1);
        frontRightLegRef.current.rotation.y = THREE.MathUtils.lerp(frontRightLegRef.current.rotation.y, 0.2, 0.1);
      }
      if (frontLeftLegRef.current) {
        frontLeftLegRef.current.rotation.x = THREE.MathUtils.lerp(frontLeftLegRef.current.rotation.x, 0.4, 0.1);
        frontLeftLegRef.current.rotation.y = THREE.MathUtils.lerp(frontLeftLegRef.current.rotation.y, -0.2, 0.1);
      }
    }
  });

  const legRotation = isJumping ? -0.5 : 0;

  const modelProps = {
    rightLegRef,
    leftLegRef,
    frontRightLegRef,
    frontLeftLegRef,
    antennaeRef,
    legRotation,
    highlighted: hovered,
    isFlying,
    paused,
  };

  useCursor(hovered);

  return (
    <group 
      ref={groupRef} 
      scale={scale}
    >
      {/* Invisible hit box for easier clicking - must be visible for raycaster */}
      <mesh 
        visible={true}
        position={[0, 0.5, 0]}
        onPointerDown={(e) => {
          e.stopPropagation();
          jump(true);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
        onPointerCancel={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
        onPointerLeave={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
      >
        <boxGeometry args={[1.05, 1.15, 1.75]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {mode === 'easy' ? (
        <GrasshopperHard {...modelProps} />
      ) : activeHardVariant === 'extra-hard' ? (
        <GrasshopperExtraHard {...modelProps} variant={id} />
      ) : (
        <GrasshopperUltraHard {...modelProps} variant={id} />
      )}
    </group>
  );
});

