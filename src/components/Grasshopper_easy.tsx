import React from 'react';
import * as THREE from 'three';

interface GrasshopperModelProps {
  rightLegRef: React.RefObject<THREE.Group | null>;
  leftLegRef: React.RefObject<THREE.Group | null>;
  frontRightLegRef: React.RefObject<THREE.Group | null>;
  frontLeftLegRef: React.RefObject<THREE.Group | null>;
  antennaeRef: React.RefObject<THREE.Group | null>;
  legRotation: number;
}

export const GrasshopperEasy: React.FC<GrasshopperModelProps> = ({
  rightLegRef,
  leftLegRef,
  frontRightLegRef,
  frontLeftLegRef,
  antennaeRef,
  legRotation,
}) => {
  return (
    <>
      {/* Thorax (Front body) */}
      <mesh position={[0, 0.22, 0.15]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.12, 0.3, 4, 8]} />
        <meshStandardMaterial color="#4d7c0f" />
      </mesh>

      {/* Abdomen (Back body) */}
      <mesh position={[0, 0.18, -0.25]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.1, 0.6, 4, 8]} />
        <meshStandardMaterial color="#3f6212" />
      </mesh>

      {/* Wings/Top Shell */}
      <mesh position={[0, 0.28, -0.15]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.11, 0.8, 4, 8]} />
        <meshStandardMaterial color="#65a30d" transparent opacity={0.7} />
      </mesh>

      {/* Head */}
      <group position={[0, 0.3, 0.4]} rotation={[0.1, 0, 0]}>
        {/* Main head shape - more vertical and tapered */}
        <mesh castShadow scale={[0.9, 1.3, 1]}>
          <capsuleGeometry args={[0.12, 0.05, 4, 8]} />
          <meshStandardMaterial color="#84cc16" />
        </mesh>
        
        {/* Eyes - large, oval, and on the sides */}
        <mesh position={[0.1, 0.05, 0.02]} scale={[0.6, 1.2, 1.4]}>
          <sphereGeometry args={[0.07, 16, 16]} />
          <meshStandardMaterial color="#1a1a1a" roughness={0.1} />
        </mesh>
        <mesh position={[-0.1, 0.05, 0.02]} scale={[0.6, 1.2, 1.4]}>
          <sphereGeometry args={[0.07, 16, 16]} />
          <meshStandardMaterial color="#1a1a1a" roughness={0.1} />
        </mesh>

        {/* Antennae - Fixed direction (pointing forward and up) */}
        <group ref={antennaeRef}>
          <mesh position={[0.04, 0.15, 0.05]} rotation={[0.7, 0.3, 0]}>
            <cylinderGeometry args={[0.003, 0.003, 0.6]} />
            <meshStandardMaterial color="#365314" />
          </mesh>
          <mesh position={[-0.04, 0.15, 0.05]} rotation={[0.7, -0.3, 0]}>
            <cylinderGeometry args={[0.003, 0.003, 0.6]} />
            <meshStandardMaterial color="#365314" />
          </mesh>
        </group>
      </group>

      {/* Back Hopping Legs (Large & Distinctive) */}
      {/* Right Back Leg */}
      <group ref={rightLegRef} position={[0.12, 0.2, -0.1]} rotation={[0, 0, 0.2 + legRotation]}>
        {/* Femur - thick and powerful */}
        <mesh position={[0.1, 0.18, -0.05]} rotation={[-0.6, 0, 0.1]} castShadow>
          <capsuleGeometry args={[0.07, 0.4, 4, 8]} />
          <meshStandardMaterial color="#4d7c0f" />
        </mesh>
        {/* Tibia - long and thin */}
        <mesh position={[0.1, -0.05, -0.3]} rotation={[0.8, 0, 0.1]} castShadow>
          <capsuleGeometry args={[0.015, 0.6, 4, 8]} />
          <meshStandardMaterial color="#365314" />
        </mesh>
      </group>

      {/* Left Back Leg */}
      <group ref={leftLegRef} position={[-0.12, 0.2, -0.1]} rotation={[0, 0, -0.2 - legRotation]}>
        {/* Femur */}
        <mesh position={[-0.1, 0.18, -0.05]} rotation={[-0.6, 0, -0.1]} castShadow>
          <capsuleGeometry args={[0.07, 0.4, 4, 8]} />
          <meshStandardMaterial color="#4d7c0f" />
        </mesh>
        {/* Tibia */}
        <mesh position={[-0.1, -0.05, -0.3]} rotation={[0.8, 0, -0.1]} castShadow>
          <capsuleGeometry args={[0.015, 0.6, 4, 8]} />
          <meshStandardMaterial color="#365314" />
        </mesh>
      </group>

      {/* Middle Legs (Sideways) */}
      <group position={[0.1, 0.18, 0.1]} rotation={[0, 0.8, 0.4]}>
        {/* Upper segment */}
        <mesh position={[0.05, 0.02, 0]} rotation={[0, 0, -0.6]} castShadow>
          <capsuleGeometry args={[0.015, 0.2, 4, 8]} />
          <meshStandardMaterial color="#365314" />
        </mesh>
        {/* Lower segment */}
        <mesh position={[0.12, -0.08, 0]} rotation={[0, 0, 0.6]} castShadow>
          <capsuleGeometry args={[0.008, 0.25, 4, 8]} />
          <meshStandardMaterial color="#1a2e05" />
        </mesh>
      </group>
      <group position={[-0.1, 0.18, 0.1]} rotation={[0, -0.8, -0.4]}>
        {/* Upper segment */}
        <mesh position={[-0.05, 0.02, 0]} rotation={[0, 0, 0.6]} castShadow>
          <capsuleGeometry args={[0.015, 0.2, 4, 8]} />
          <meshStandardMaterial color="#365314" />
        </mesh>
        {/* Lower segment */}
        <mesh position={[-0.12, -0.08, 0]} rotation={[0, 0, -0.6]} castShadow>
          <capsuleGeometry args={[0.008, 0.25, 4, 8]} />
          <meshStandardMaterial color="#1a2e05" />
        </mesh>
      </group>

      {/* Front Legs (Facing Forward & Attached to Thorax) */}
      <group ref={frontRightLegRef} position={[0.08, 0.2, 0.25]} rotation={[0.4, 0.2, 0.3]}>
        {/* Upper segment */}
        <mesh position={[0, 0, 0.05]} rotation={[-0.6, 0, 0]} castShadow>
          <capsuleGeometry args={[0.015, 0.15, 4, 8]} />
          <meshStandardMaterial color="#365314" />
        </mesh>
        {/* Lower segment */}
        <mesh position={[0, -0.1, 0.12]} rotation={[0.6, 0, 0]} castShadow>
          <capsuleGeometry args={[0.008, 0.2, 4, 8]} />
          <meshStandardMaterial color="#1a2e05" />
        </mesh>
      </group>
      <group ref={frontLeftLegRef} position={[-0.08, 0.2, 0.25]} rotation={[0.4, -0.2, -0.3]}>
        {/* Upper segment */}
        <mesh position={[0, 0, 0.05]} rotation={[-0.6, 0, 0]} castShadow>
          <capsuleGeometry args={[0.015, 0.15, 4, 8]} />
          <meshStandardMaterial color="#365314" />
        </mesh>
        {/* Lower segment */}
        <mesh position={[0, -0.1, 0.12]} rotation={[0.6, 0, 0]} castShadow>
          <capsuleGeometry args={[0.008, 0.2, 4, 8]} />
          <meshStandardMaterial color="#1a2e05" />
        </mesh>
      </group>
    </>
  );
};
