import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';

import { GrasshopperHard } from './Grasshopper_hard';
import { GrasshopperExtraHard } from './Grasshopper_extra_hard';
import { GrasshopperUltraHard } from './Grasshopper_ultra_hard';
import { EnvironmentMode, getTerrainHeight } from './terrainUtils';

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
  paused = false
}) => {
  const fallbackHardVariant = useMemo<'extra-hard' | 'ultra-hard'>(
    () => (Math.random() < 0.5 ? 'extra-hard' : 'ultra-hard'),
    []
  );
  const activeHardVariant = hardVariant ?? fallbackHardVariant;

  const envModeRef = useRef<EnvironmentMode>(envMode);
  envModeRef.current = envMode;

  const groupRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const frontRightLegRef = useRef<THREE.Group>(null);
  const frontLeftLegRef = useRef<THREE.Group>(null);
  const antennaeRef = useRef<THREE.Group>(null);
  const clickRingRef = useRef<THREE.Mesh>(null);
  const [behavior, setBehavior] = useState<BehaviorState>('IDLE');
  const [isFlying, setIsFlying] = useState(false);
  const isJumping = behavior === 'JUMPING';
  const isJumpPending = useRef(false);
  const [hovered, setHovered] = useState(false);
  const [clickScale, setClickScale] = useState(0);
  const jumpStartTime = useRef(0);
  const lastFrameTime = useRef(0);
  const initialPos = useRef(new THREE.Vector3(...position));
  const targetPos = useRef(new THREE.Vector3(...position));
  const targetRotation = useRef(rotation[1]);
  const isFlightActive = useRef(false);
  const flightDuration = useRef(0.42);
  const flightHeight = useRef(2.2);
  const flightLateralCurve = useRef(0);
  
  // Initialize position and rotation once
  useEffect(() => {
    if (groupRef.current) {
      const startY = getTerrainHeight(position[0], position[2], envModeRef.current) + 0.01;
      groupRef.current.position.set(position[0], startY, position[2]);
      groupRef.current.rotation.set(...rotation);
    }
  }, []);

  const jumpDistance = useRef(0);

  const jump = (isUserInitiated = false, triggerFlight = false) => {
    if (isJumping || !groupRef.current || !jumpingEnabled) {
      isJumpPending.current = false;
      return;
    }
    
    const activeEnv = envModeRef.current;

    // Capture current position as start of jump or flight
    initialPos.current.copy(groupRef.current.position);
    initialPos.current.y = getTerrainHeight(initialPos.current.x, initialPos.current.z, activeEnv);
    
    // Use current rotation to determine forward direction
    const currentRot = groupRef.current.rotation.y;
    
    // Try to find a well-spaced target across candidates
    let finalTargetX = 0;
    let finalTargetZ = 0;
    let foundTarget = false;
    let finalForwardAngle = currentRot;

    // Occasionally drift toward a shade perimeter during regular hops
    let seekingShade = false;
    let targetShade = null;
    if (!isUserInitiated && !triggerFlight && shadeSpots.length > 0 && Math.random() > 0.9) {
      targetShade = shadeSpots[Math.floor(Math.random() * shadeSpots.length)];
      seekingShade = true;
    }

    const attempts = isUserInitiated ? 3 : 6;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < attempts; attempt++) {
      let forwardAngle;
      let distance;
      let candX: number;
      let candZ: number;

      if (triggerFlight) {
        // Longer, sweeping aerial flight across the meadow
        const spread = 2.6;
        forwardAngle = currentRot + (Math.random() - 0.5) * spread + attempt * 0.7;
        distance = 10.5 + Math.random() * 7.5;
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      } else if (seekingShade && targetShade && attempt === 0) {
        const dx = targetShade.pos[0] + (Math.random() - 0.5) * 2.4 - initialPos.current.x;
        const dz = targetShade.pos[2] + (Math.random() - 0.5) * 2.4 - initialPos.current.z;
        forwardAngle = Math.atan2(dx, dz);
        distance = Math.min(6.4, Math.hypot(dx, dz));
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      } else {
        // Moderate regular hops
        const spread = isUserInitiated ? (attempt === 0 ? 0 : 0.6) : 1.4;
        forwardAngle = currentRot + (Math.random() - 0.5) * spread + (attempt > 2 ? Math.PI * 0.5 : 0);
        distance = 3.8 + Math.random() * 4.0;
        candX = initialPos.current.x + Math.sin(forwardAngle) * distance;
        candZ = initialPos.current.z + Math.cos(forwardAngle) * distance;
      }

      // Keep inside the doubled meadow bounds without funneling everyone to the exact center
      if (Math.abs(candX) > 33 || Math.abs(candZ) > 33) {
        if (triggerFlight) {
          // Pick a distant spot across the opposite side of the meadow for long flights
          candX = THREE.MathUtils.clamp(-initialPos.current.x * 0.75 + (Math.random() - 0.5) * 20, -31, 31);
          candZ = THREE.MathUtils.clamp(-initialPos.current.z * 0.75 + (Math.random() - 0.5) * 20, -31, 31);
        } else {
          candX = THREE.MathUtils.clamp(-candX * 0.55 + (Math.random() - 0.5) * 26, -30, 30);
          candZ = THREE.MathUtils.clamp(-candZ * 0.55 + (Math.random() - 0.5) * 26, -30, 30);
        }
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
        if (nearestDist >= 1.5 || attempt === attempts - 1) {
          finalTargetX = candX;
          finalTargetZ = candZ;
          finalForwardAngle = forwardAngle;
          jumpDistance.current = distance;
          foundTarget = true;
          break;
        }
      } else {
        const flightBonus = triggerFlight ? Math.min(distance * 0.35, 5.5) : 0;
        const score = Math.min(nearestDist, 7.5) + flightBonus + Math.random() * 1.4;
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

    const landingY = getTerrainHeight(finalTargetX, finalTargetZ, activeEnv);
    targetPos.current.set(finalTargetX, landingY, finalTargetZ);

    // Configure trajectory parameters for hop vs. sustained flight
    isFlightActive.current = triggerFlight;
    if (triggerFlight) {
      flightDuration.current = 1.35 + Math.random() * 0.45;
      flightHeight.current = 3.6 + Math.random() * 1.4;
      flightLateralCurve.current = (Math.random() - 0.5) * 3.0;
    } else {
      flightDuration.current = 0.46;
      flightHeight.current = 2.3 + Math.random() * 0.9;
      flightLateralCurve.current = 0;
    }
    setIsFlying(triggerFlight);

    // Face the target
    targetRotation.current = finalForwardAngle;
    groupRef.current.rotation.y = finalForwardAngle;
    
    setBehavior('JUMPING');
    isJumpPending.current = false;
    jumpStartTime.current = lastFrameTime.current;
  };

  useEffect(() => {
    // Register initial position
    allPositions.current.set(id, new THREE.Vector3(...position));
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

    // Handle click ring animation
    if (clickRingRef.current && clickScale > 0) {
      setClickScale(prev => Math.max(0, prev - 0.05));
      clickRingRef.current.scale.set(1 + (1 - clickScale) * 3, 1 + (1 - clickScale) * 3, 1);
      if (clickRingRef.current.material instanceof THREE.MeshBasicMaterial) {
        clickRingRef.current.material.opacity = clickScale * 0.5;
      }
      clickRingRef.current.visible = clickScale > 0;
    }

    const activeEnv = envModeRef.current;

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
        const groundAtCurrent = getTerrainHeight(groupRef.current.position.x, groupRef.current.position.z, activeEnv);
        groupRef.current.position.y = Math.max(groundAtCurrent + 0.01, groupRef.current.position.y + arcY);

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
        const groundAtCurrent = getTerrainHeight(groupRef.current.position.x, groupRef.current.position.z, activeEnv);
        groupRef.current.position.y = Math.max(groundAtCurrent + 0.01, groupRef.current.position.y + arcY);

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
        const finalGroundY = getTerrainHeight(groupRef.current.position.x, groupRef.current.position.z, activeEnv);
        setBehavior('IDLE');
        setIsFlying(false);
        isFlightActive.current = false;
        groupRef.current.rotation.x = 0;
        groupRef.current.rotation.z = 0;
        groupRef.current.position.y = finalGroundY + 0.01;
        groupRef.current.scale.set(scale, scale, scale);
        initialPos.current.copy(groupRef.current.position);
      }
    } else if (behavior === 'TURNING') {
      // Smoothly rotate towards target rotation
      let diff = targetRotation.current - groupRef.current.rotation.y;
      
      // Normalize diff to [-PI, PI] to prevent wild spinning
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      
      groupRef.current.rotation.y += diff * 0.1;
      groupRef.current.position.y = getTerrainHeight(groupRef.current.position.x, groupRef.current.position.z, activeEnv) + 0.01;
      
      // Subtle leg movement while turning
      const turnTwitch = Math.sin(state.clock.getElapsedTime() * 15) * 0.05;
      if (rightLegRef.current) rightLegRef.current.rotation.z = 0.2 + turnTwitch;
      if (leftLegRef.current) leftLegRef.current.rotation.z = -0.2 - turnTwitch;

      if (Math.abs(diff) < 0.01) {
        setBehavior('IDLE');
      }
    } else {
      // IDLE state
      const px = groupRef.current.position.x;
      const pz = groupRef.current.position.z;
      const groundY = getTerrainHeight(px, pz, activeEnv);
      groupRef.current.position.y = groundY + 0.01; // Lock slightly above ground to prevent shadow z-fighting

      const idleBreath = Math.sin(state.clock.getElapsedTime() * 2) * 0.01;
      if (activeEnv === 'realistic') {
        const yaw = groupRef.current.rotation.y;
        const fx = Math.sin(yaw) * 0.35;
        const fz = Math.cos(yaw) * 0.35;
        const rx = Math.cos(yaw) * 0.25;
        const rz = -Math.sin(yaw) * 0.25;
        const hFwd = getTerrainHeight(px + fx, pz + fz, activeEnv);
        const hBack = getTerrainHeight(px - fx, pz - fz, activeEnv);
        const hPlusX = getTerrainHeight(px + rx, pz + rz, activeEnv);
        const hMinusX = getTerrainHeight(px - rx, pz - rz, activeEnv);
        const slopePitch = -Math.atan2(hFwd - hBack, 0.7);
        const slopeRoll = Math.atan2(hPlusX - hMinusX, 0.5);
        groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, slopePitch, 0.15);
        groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, slopeRoll + idleBreath, 0.15);
      } else {
        groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, 0, 0.2);
        groupRef.current.rotation.z = idleBreath;
      }

      // React to others getting too close (startle jump to maintain personal space)
      if (jumpingEnabled && !isJumpPending.current) {
        for (const [otherId, otherPos] of allPositions.current.entries()) {
          if (otherId === id) continue;
          if (groupRef.current.position.distanceTo(otherPos) < 1.8) {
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
      {/* Click Feedback Ring */}
      <mesh 
        ref={clickRingRef}
        rotation={[-Math.PI / 2, 0, 0]} 
        position={[0, 0.05, 0]}
        visible={false}
      >
        <ringGeometry args={[0.4, 0.5, 32]} />
        <meshBasicMaterial color="#84cc16" transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>

      {/* Invisible hit box for easier clicking - must be visible for raycaster */}
      <mesh 
        visible={true}
        position={[0, 0.5, 0]}
        onPointerDown={(e) => {
          e.stopPropagation();
          setClickScale(1);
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
        <boxGeometry args={[0.8, 1.0, 1.5]} />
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

