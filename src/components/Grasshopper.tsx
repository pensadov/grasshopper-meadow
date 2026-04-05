import React, { useRef, useState, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

import { GrasshopperEasy } from './Grasshopper_easy';
import { GrasshopperHard } from './Grasshopper_hard';

interface GrasshopperProps {
  id: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  jumpingEnabled?: boolean;
  allPositions: React.MutableRefObject<Map<number, THREE.Vector3>>;
  shadeSpots?: { pos: number[], radius: number }[];
  mode?: 'easy' | 'hard';
}

type BehaviorState = 'IDLE' | 'JUMPING' | 'TURNING';

export const Grasshopper: React.FC<GrasshopperProps> = ({ 
  id,
  position, 
  rotation = [0, 0, 0], 
  scale = 1,
  jumpingEnabled = true,
  allPositions,
  shadeSpots = [],
  mode = 'easy'
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const frontRightLegRef = useRef<THREE.Group>(null);
  const frontLeftLegRef = useRef<THREE.Group>(null);
  const antennaeRef = useRef<THREE.Group>(null);
  const [behavior, setBehavior] = useState<BehaviorState>('IDLE');
  const isJumping = behavior === 'JUMPING';
  const isJumpPending = useRef(false);
  const [hovered, setHovered] = useState(false);
  const jumpStartTime = useRef(0);
  const lastFrameTime = useRef(0);
  const initialPos = useRef(new THREE.Vector3(...position));
  const targetPos = useRef(new THREE.Vector3(...position));
  const targetRotation = useRef(rotation[1]);
  
  // Initialize position and rotation once
  useEffect(() => {
    if (groupRef.current) {
      groupRef.current.position.set(...position);
      groupRef.current.rotation.set(...rotation);
    }
  }, []);

  const jumpDistance = useRef(0);

  const jump = (isUserInitiated = false) => {
    console.log(`Jump called for id ${id}, userInitiated: ${isUserInitiated}, enabled: ${jumpingEnabled}`);
    if (isJumping || !groupRef.current || !jumpingEnabled) {
      isJumpPending.current = false;
      return;
    }
    
    // Capture current position as start of jump
    initialPos.current.copy(groupRef.current.position);
    initialPos.current.y = 0;
    
    // Use current rotation to determine forward direction
    const currentRot = groupRef.current.rotation.y;
    
    // Try to find a non-occupied target (up to 3 attempts)
    let finalTargetX = 0;
    let finalTargetZ = 0;
    let foundTarget = false;
    let finalForwardAngle = currentRot;

    // Occasionally seek shade if not user initiated
    let seekingShade = false;
    let targetShade = null;
    if (!isUserInitiated && shadeSpots.length > 0 && Math.random() > 0.7) {
      targetShade = shadeSpots[Math.floor(Math.random() * shadeSpots.length)];
      seekingShade = true;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      let forwardAngle;
      let distance;

      if (seekingShade && targetShade) {
        // Jump towards shade
        const dx = targetShade.pos[0] - initialPos.current.x;
        const dz = targetShade.pos[2] - initialPos.current.z;
        forwardAngle = Math.atan2(dx, dz);
        distance = Math.min(8, Math.sqrt(dx * dx + dz * dz));
      } else {
        // No spread for user initiated jumps to make them feel immediate
        // Narrower spread (+/- 20 degrees) for natural jumps
        const spread = isUserInitiated ? 0 : 0.7;
        forwardAngle = currentRot + (Math.random() - 0.5) * spread; 
        distance = 6 + Math.random() * 6;
      }
      
      const newTargetX = initialPos.current.x + Math.sin(forwardAngle) * distance;
      const newTargetZ = initialPos.current.z + Math.cos(forwardAngle) * distance;

      // Check for bounds
      if (Math.abs(newTargetX) > 18 || Math.abs(newTargetZ) > 18) {
        // Jump back towards the center to stay in bounds
        finalTargetX = (Math.random() - 0.5) * 10;
        finalTargetZ = (Math.random() - 0.5) * 10;
        finalForwardAngle = Math.atan2(finalTargetX - initialPos.current.x, finalTargetZ - initialPos.current.z);
        jumpDistance.current = Math.sqrt(Math.pow(finalTargetX - initialPos.current.x, 2) + Math.pow(finalTargetZ - initialPos.current.z, 2));
        foundTarget = true;
        break;
      }

      // Check for collisions with others
      const tempTarget = new THREE.Vector3(newTargetX, 0, newTargetZ);
      let isOccupied = false;
      for (const [otherId, otherPos] of allPositions.current.entries()) {
        if (otherId === id) continue;
        if (tempTarget.distanceTo(otherPos) < 1.5) {
          isOccupied = true;
          break;
        }
      }

      if (!isOccupied) {
        finalTargetX = newTargetX;
        finalTargetZ = newTargetZ;
        finalForwardAngle = forwardAngle;
        jumpDistance.current = distance;
        foundTarget = true;
        break;
      }
    }

    if (!foundTarget) {
      isJumpPending.current = false;
      return; // Pause jump if no clear spot found
    }

    targetPos.current.set(finalTargetX, 0, finalTargetZ);

    // Face the target exactly
    targetRotation.current = finalForwardAngle;
    groupRef.current.rotation.y = finalForwardAngle;
    
    setBehavior('JUMPING');
    isJumpPending.current = false;
    jumpStartTime.current = lastFrameTime.current;
  };

  useEffect(() => {
    // Register initial position
    allPositions.current.set(id, new THREE.Vector3(...position));
    
    const interval = setInterval(() => {
      if (behavior === 'IDLE' && jumpingEnabled) {
        const rand = Math.random();
        if (rand > 0.8) {
          // Start turning
          targetRotation.current = groupRef.current!.rotation.y + (Math.random() - 0.5) * Math.PI;
          setBehavior('TURNING');
        } else if (rand > 0.4) {
          jump(false);
        }
      }
    }, 3000 + Math.random() * 3000);

    return () => {
      clearInterval(interval);
      allPositions.current.delete(id);
    };
  }, [behavior, jumpingEnabled, id]);

  useFrame((state) => {
    if (!groupRef.current) return;
    lastFrameTime.current = state.clock.getElapsedTime();

    // Update shared position registry EVERY frame so tracking is smooth
    allPositions.current.set(id, groupRef.current.position);

    if (behavior === 'JUMPING') {
      const elapsed = state.clock.getElapsedTime() - jumpStartTime.current;
      const duration = 0.5; // Even faster
      const t = Math.max(0, Math.min(1, elapsed / duration)); // Clamp t
      
      // Parabolic jump (y = -4h(t-0.5)^2 + h)
      const height = 4.0; // Higher jump
      const y = (-4 * height * Math.pow(t - 0.5, 2) + height);
      
      // Horizontal movement
      groupRef.current.position.lerpVectors(initialPos.current, targetPos.current, t);
      
      // Vertical movement - ensure it never goes below ground
      groupRef.current.position.y = Math.max(0, y);

      // Maintain the correct Y rotation (heading) during the jump
      groupRef.current.rotation.y = targetRotation.current;

      // Squash and stretch
      const stretch = 1 + Math.sin(t * Math.PI) * 0.3;
      const squash = 1 - Math.sin(t * Math.PI) * 0.15;
      groupRef.current.scale.set(scale * squash, scale * stretch, scale * squash);

      // Pitch rotation
      const dy = -8 * height * (t - 0.5);
      const pitch = Math.atan2(dy, jumpDistance.current / duration) * 0.6;
      groupRef.current.rotation.x = -pitch;

      if (t >= 1) {
        setBehavior('IDLE');
        groupRef.current.rotation.x = 0;
        groupRef.current.position.y = 0.01;
        groupRef.current.scale.set(scale, scale, scale);
        initialPos.current.copy(groupRef.current.position);
      }
    } else if (behavior === 'TURNING') {
      // Smoothly rotate towards target rotation
      let diff = targetRotation.current - groupRef.current.rotation.y;
      
      // Normalize diff to [-PI, PI] to prevent wild spinning
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      
      groupRef.current.rotation.y += diff * 0.1;
      
      // Subtle leg movement while turning
      const turnTwitch = Math.sin(state.clock.getElapsedTime() * 15) * 0.05;
      if (rightLegRef.current) rightLegRef.current.rotation.z = 0.2 + turnTwitch;
      if (leftLegRef.current) leftLegRef.current.rotation.z = -0.2 - turnTwitch;

      if (Math.abs(diff) < 0.01) {
        setBehavior('IDLE');
      }
    } else {
      // IDLE state
      // Idle breathing/twitching - very subtle
      groupRef.current.rotation.z = Math.sin(state.clock.getElapsedTime() * 2) * 0.01;
      groupRef.current.position.y = 0.01; // Lock slightly above ground to prevent shadow z-fighting

      // React to others getting too close (startle jump)
      if (jumpingEnabled && !isJumpPending.current) {
        for (const [otherId, otherPos] of allPositions.current.entries()) {
          if (otherId === id) continue;
          if (groupRef.current.position.distanceTo(otherPos) < 1.0) {
            // Someone is too close! Jump away after a tiny delay
            isJumpPending.current = true;
            setTimeout(() => jump(false), 100 + Math.random() * 200);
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
  };

  return (
    <group 
      ref={groupRef} 
      scale={scale}
    >
      {/* Invisible hit box for easier clicking - must be visible for raycaster */}
      <mesh 
        visible={true}
        position={[0, 0.5, 0]}
        onPointerDown={() => {
          console.log("Grasshopper hit box clicked:", id);
          jump(true);
        }}
        onPointerOver={() => {
          console.log("Grasshopper hovered:", id);
          setHovered(true);
        }}
        onPointerOut={() => {
          console.log("Grasshopper unhovered:", id);
          setHovered(false);
        }}
      >
        <boxGeometry args={[0.8, 1.0, 1.5]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
      {mode === 'easy' ? (
        <GrasshopperEasy {...modelProps} />
      ) : (
        <GrasshopperHard {...modelProps} />
      )}
    </group>
  );
};

