import React, { useMemo } from 'react';
import * as THREE from 'three';

interface GrasshopperModelProps {
  rightLegRef: React.RefObject<THREE.Group | null>;
  leftLegRef: React.RefObject<THREE.Group | null>;
  frontRightLegRef: React.RefObject<THREE.Group | null>;
  frontLeftLegRef: React.RefObject<THREE.Group | null>;
  antennaeRef: React.RefObject<THREE.Group | null>;
  legRotation: number;
}

export const GrasshopperHard: React.FC<GrasshopperModelProps> = ({
  rightLegRef,
  leftLegRef,
  frontRightLegRef,
  frontLeftLegRef,
  antennaeRef,
  legRotation,
}) => {
  const materials = useMemo(() => ({
    body: new THREE.MeshStandardMaterial({ color: '#84a940', roughness: 0.7 }),
    armor: new THREE.MeshStandardMaterial({ color: '#5d8233', roughness: 0.4 }),
    belly: new THREE.MeshStandardMaterial({ color: '#a3b18a', roughness: 0.8 }),
    eye: new THREE.MeshStandardMaterial({ color: '#0a0a0a', roughness: 0.1, metalness: 0.8 }),
    wing: new THREE.MeshStandardMaterial({ color: '#8b8b5d', roughness: 0.6, transparent: true, opacity: 0.8 }),
    leg: new THREE.MeshStandardMaterial({ color: '#84a940', roughness: 0.6 }),
    spike: new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.5 }),
  }), []);

  return (
    <group>
      {/* HEAD */}
      <group position={[0, 0.28, 0.38]} rotation={[0.3, 0, 0]}>
        {/* Main Head */}
        <mesh material={materials.body} castShadow>
          <capsuleGeometry args={[0.09, 0.15, 16, 16]} />
        </mesh>
        {/* Eyes */}
        <mesh material={materials.eye} position={[0.08, 0.06, 0.03]} rotation={[0, 0.3, -0.2]}>
          <sphereGeometry args={[0.04, 16, 16]} />
        </mesh>
        <mesh material={materials.eye} position={[-0.08, 0.06, 0.03]} rotation={[0, -0.3, 0.2]}>
          <sphereGeometry args={[0.04, 16, 16]} />
        </mesh>
        {/* Mandibles */}
        <mesh material={materials.armor} position={[0.03, -0.12, 0.02]} rotation={[0, 0, 0.3]}>
          <coneGeometry args={[0.02, 0.08, 8]} />
        </mesh>
        <mesh material={materials.armor} position={[-0.03, -0.12, 0.02]} rotation={[0, 0, -0.3]}>
          <coneGeometry args={[0.02, 0.08, 8]} />
        </mesh>
        {/* Antennae */}
        <group ref={antennaeRef} position={[0, 0.12, 0.06]}>
          <mesh material={materials.spike} position={[0.03, 0.2, 0]} rotation={[0.3, 0.2, 0]}>
            <cylinderGeometry args={[0.002, 0.004, 0.5, 8]} />
          </mesh>
          <mesh material={materials.spike} position={[-0.03, 0.2, 0]} rotation={[0.3, -0.2, 0]}>
            <cylinderGeometry args={[0.002, 0.004, 0.5, 8]} />
          </mesh>
        </group>
      </group>

      {/* THORAX (Pronotum) */}
      <group position={[0, 0.28, 0.15]}>
        <mesh material={materials.armor} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.13, 0.25, 16, 16]} />
        </mesh>
        {/* Underbelly of thorax */}
        <mesh material={materials.belly} position={[0, -0.08, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.1, 0.2, 16, 16]} />
        </mesh>
      </group>

      {/* ABDOMEN */}
      <group position={[0, 0.22, -0.15]}>
        {Array.from({ length: 7 }).map((_, i) => {
          const scale = 1 - i * 0.08;
          return (
            <group key={i} position={[0, -i * 0.005, -i * 0.08]} rotation={[0.05, 0, 0]}>
              <mesh material={materials.body} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <capsuleGeometry args={[0.1 * scale, 0.1, 16, 16]} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* WINGS */}
      <group position={[0, 0.34, -0.1]} rotation={[Math.PI / 2 - 0.05, 0, 0]}>
        <mesh material={materials.wing} position={[0.04, 0, 0]} rotation={[0, 0, 0.05]} castShadow>
          <capsuleGeometry args={[0.06, 0.9, 8, 8]} />
        </mesh>
        <mesh material={materials.wing} position={[-0.04, 0, 0]} rotation={[0, 0, -0.05]} castShadow>
          <capsuleGeometry args={[0.06, 0.9, 8, 8]} />
        </mesh>
      </group>

      {/* HIND LEGS */}
      <group ref={rightLegRef} position={[0.12, 0.2, -0.05]} rotation={[0, 0, 0.1 + legRotation]}>
        {/* Femur */}
        <mesh material={materials.leg} position={[0.06, 0.15, -0.15]} rotation={[-0.5, 0.1, 0.1]} castShadow>
          <capsuleGeometry args={[0.06, 0.35, 16, 16]} />
        </mesh>
        {/* Chevron Muscle Pattern */}
        <group position={[0.1, 0.15, -0.15]} rotation={[-0.5, 0.1, 0.1]}>
          {Array.from({ length: 5 }).map((_, i) => (
            <mesh key={i} material={materials.armor} position={[0, 0.1 - i * 0.05, 0]} rotation={[0, 0, 0.3]}>
              <boxGeometry args={[0.01, 0.08, 0.1]} />
            </mesh>
          ))}
        </group>
        {/* Tibia */}
        <group position={[0.06, -0.05, -0.35]} rotation={[0.6, 0, 0.1]}>
          <mesh material={materials.armor} castShadow>
            <capsuleGeometry args={[0.015, 0.5, 8, 8]} />
          </mesh>
          {/* Spikes */}
          {Array.from({ length: 8 }).map((_, i) => (
            <mesh key={i} material={materials.spike} position={[0, 0.2 - i * 0.06, -0.015]} rotation={[-1.2, 0, 0]}>
              <coneGeometry args={[0.004, 0.03, 4]} />
            </mesh>
          ))}
        </group>
      </group>

      <group ref={leftLegRef} position={[-0.12, 0.2, -0.05]} rotation={[0, 0, -0.1 - legRotation]}>
        {/* Femur */}
        <mesh material={materials.leg} position={[-0.06, 0.15, -0.15]} rotation={[-0.5, -0.1, -0.1]} castShadow>
          <capsuleGeometry args={[0.06, 0.35, 16, 16]} />
        </mesh>
        {/* Chevron Muscle Pattern */}
        <group position={[-0.1, 0.15, -0.15]} rotation={[-0.5, -0.1, -0.1]}>
          {Array.from({ length: 5 }).map((_, i) => (
            <mesh key={i} material={materials.armor} position={[0, 0.1 - i * 0.05, 0]} rotation={[0, 0, -0.3]}>
              <boxGeometry args={[0.01, 0.08, 0.1]} />
            </mesh>
          ))}
        </group>
        {/* Tibia */}
        <group position={[-0.06, -0.05, -0.35]} rotation={[0.6, 0, -0.1]}>
          <mesh material={materials.armor} castShadow>
            <capsuleGeometry args={[0.015, 0.5, 8, 8]} />
          </mesh>
          {/* Spikes */}
          {Array.from({ length: 8 }).map((_, i) => (
            <mesh key={i} material={materials.spike} position={[0, 0.2 - i * 0.06, -0.015]} rotation={[-1.2, 0, 0]}>
              <coneGeometry args={[0.004, 0.03, 4]} />
            </mesh>
          ))}
        </group>
      </group>

      {/* MID LEGS */}
      <group position={[0.1, 0.15, 0.1]} rotation={[0, 0.4, 0.2]}>
        <mesh material={materials.leg} position={[0.05, 0.05, 0]} rotation={[0, 0, -0.5]} castShadow>
          <capsuleGeometry args={[0.015, 0.2, 8, 8]} />
        </mesh>
        <mesh material={materials.armor} position={[0.12, -0.08, 0]} rotation={[0, 0, 0.5]} castShadow>
          <capsuleGeometry args={[0.01, 0.25, 8, 8]} />
        </mesh>
      </group>
      <group position={[-0.1, 0.15, 0.1]} rotation={[0, -0.4, -0.2]}>
        <mesh material={materials.leg} position={[-0.05, 0.05, 0]} rotation={[0, 0, 0.5]} castShadow>
          <capsuleGeometry args={[0.015, 0.2, 8, 8]} />
        </mesh>
        <mesh material={materials.armor} position={[-0.12, -0.08, 0]} rotation={[0, 0, -0.5]} castShadow>
          <capsuleGeometry args={[0.01, 0.25, 8, 8]} />
        </mesh>
      </group>

      {/* FRONT LEGS */}
      <group ref={frontRightLegRef} position={[0.08, 0.18, 0.25]} rotation={[0.3, 0.2, 0.2]}>
        <mesh material={materials.leg} position={[0.02, -0.02, 0.05]} rotation={[-0.5, 0, 0]} castShadow>
          <capsuleGeometry args={[0.015, 0.18, 8, 8]} />
        </mesh>
        <mesh material={materials.armor} position={[0.02, -0.15, 0.12]} rotation={[0.5, 0, 0]} castShadow>
          <capsuleGeometry args={[0.01, 0.2, 8, 8]} />
        </mesh>
      </group>
      <group ref={frontLeftLegRef} position={[-0.08, 0.18, 0.25]} rotation={[0.3, -0.2, -0.2]}>
        <mesh material={materials.leg} position={[-0.02, -0.02, 0.05]} rotation={[-0.5, 0, 0]} castShadow>
          <capsuleGeometry args={[0.015, 0.18, 8, 8]} />
        </mesh>
        <mesh material={materials.armor} position={[-0.02, -0.15, 0.12]} rotation={[0.5, 0, 0]} castShadow>
          <capsuleGeometry args={[0.01, 0.2, 8, 8]} />
        </mesh>
      </group>

    </group>
  );
};

