import React, { useMemo, useRef, useEffect } from 'react';
import { Sky } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createMeadowEnvTexture } from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';

interface MeadowProps {
  shadeSpots?: { pos: number[], radius: number, type: string }[];
  paused?: boolean;
}

export const Meadow: React.FC<MeadowProps> = React.memo(({ shadeSpots = [], paused = false }) => {
  const grassCount = IS_MOBILE_DEVICE ? 2600 : 8000;
  const flowerCount = IS_MOBILE_DEVICE ? 90 : 140;
  const pebbleCount = IS_MOBILE_DEVICE ? 100 : 180;
  const leafCount = IS_MOBILE_DEVICE ? 55 : 90;

  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const pebbleRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);

  const envData = useMemo(() => {
    const grass = [];
    const flowers = [];
    const pebbles = [];
    const leaves = [];

    for (let i = 0; i < grassCount; i++) {
      grass.push({
        pos: [(Math.random() - 0.5) * 90, 0, (Math.random() - 0.5) * 90],
        rot: Math.random() * Math.PI,
        scale: 0.12 + Math.random() * 0.12
      });
    }

    const flowerColors = ['#f87171', '#fbbf24', '#818cf8', '#f472b6', '#ffffff'];
    for (let i = 0; i < flowerCount; i++) {
      flowers.push({
        pos: [(Math.random() - 0.5) * 80, 0, (Math.random() - 0.5) * 80],
        rot: Math.random() * Math.PI * 2,
        color: flowerColors[Math.floor(Math.random() * flowerColors.length)],
        scale: 0.05 + Math.random() * 0.05
      });
    }

    for (let i = 0; i < pebbleCount; i++) {
      pebbles.push({
        pos: [(Math.random() - 0.5) * 84, 0, (Math.random() - 0.5) * 84],
        rot: [Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI],
        scale: 0.02 + Math.random() * 0.06
      });
    }

    const leafColors = ['#92400e', '#78350f', '#451a03', '#3f6212'];
    for (let i = 0; i < leafCount; i++) {
      leaves.push({
        pos: [(Math.random() - 0.5) * 80, 0, (Math.random() - 0.5) * 80],
        rot: [0.1, Math.random() * Math.PI * 2, 0.1],
        color: leafColors[Math.floor(Math.random() * leafColors.length)],
        scale: 0.1 + Math.random() * 0.1
      });
    }

    return { grass, flowers, pebbles, leaves };
  }, []);

  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();

    // Grass
    if (grassRef.current) {
      const grassColors = ['#84cc16', '#a3e635', '#65a30d', '#4d7c0f'];
      envData.grass.forEach((g, i) => {
        matrix.makeRotationY(g.rot);
        matrix.setPosition(g.pos[0], g.scale / 2, g.pos[2]);
        matrix.scale(new THREE.Vector3(1, g.scale / 0.1, 1));
        grassRef.current!.setMatrixAt(i, matrix);
        grassRef.current!.setColorAt(i, color.set(grassColors[Math.floor(Math.random() * grassColors.length)]));
      });
      grassRef.current.instanceMatrix.needsUpdate = true;
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }

    // Flowers
    if (flowerRef.current) {
      envData.flowers.forEach((f, i) => {
        matrix.makeRotationY(f.rot);
        matrix.setPosition(f.pos[0], f.scale, f.pos[2]);
        matrix.scale(new THREE.Vector3(f.scale, f.scale, f.scale));
        flowerRef.current!.setMatrixAt(i, matrix);
        flowerRef.current!.setColorAt(i, color.set(f.color));
      });
      flowerRef.current.instanceMatrix.needsUpdate = true;
      if (flowerRef.current.instanceColor) flowerRef.current.instanceColor.needsUpdate = true;
    }

    // Pebbles
    if (pebbleRef.current) {
      envData.pebbles.forEach((p, i) => {
        const euler = new THREE.Euler(p.rot[0], p.rot[1], p.rot[2]);
        const quaternion = new THREE.Quaternion().setFromEuler(euler);
        matrix.compose(new THREE.Vector3(p.pos[0], p.scale * 0.5, p.pos[2]), quaternion, new THREE.Vector3(p.scale, p.scale * 0.6, p.scale));
        pebbleRef.current!.setMatrixAt(i, matrix);
      });
      pebbleRef.current.instanceMatrix.needsUpdate = true;
    }

    // Leaves
    if (leafRef.current) {
      envData.leaves.forEach((l, i) => {
        const euler = new THREE.Euler(l.rot[0], l.rot[1], l.rot[2]);
        const quaternion = new THREE.Quaternion().setFromEuler(euler);
        matrix.compose(new THREE.Vector3(l.pos[0], 0.01, l.pos[2]), quaternion, new THREE.Vector3(l.scale, 0.01, l.scale * 0.6));
        leafRef.current!.setMatrixAt(i, matrix);
        leafRef.current!.setColorAt(i, color.set(l.color));
      });
      leafRef.current.instanceMatrix.needsUpdate = true;
      if (leafRef.current.instanceColor) leafRef.current.instanceColor.needsUpdate = true;
    }
  }, [envData]);

  const { scene } = useThree();

  useEffect(() => {
    if (paused || IS_MOBILE_DEVICE) return;
    const envTex = createMeadowEnvTexture();
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    scene.environment = envTex;
    scene.environmentIntensity = 0.6;

    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevIntensity;
      envTex.dispose();
    };
  }, [scene, paused]);

  return (
    <>
      {!paused && <Sky distance={450000} sunPosition={[10, 12, 5]} inclination={0} azimuth={0.25} />}
      
      <group visible={!paused}>
      {/* Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#a3e635" roughness={0.92} />
      </mesh>

      {/* Grass blades */}
      <instancedMesh ref={grassRef} args={[undefined, undefined, grassCount]} receiveShadow>
        <boxGeometry args={[0.06, 0.1, 0.025]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>

      {/* Flowers */}
      <instancedMesh ref={flowerRef} args={[undefined, undefined, flowerCount]} receiveShadow>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial />
      </instancedMesh>

      {/* Pebbles */}
      <instancedMesh ref={pebbleRef} args={[undefined, undefined, pebbleCount]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#a1a1aa" roughness={0.9} />
      </instancedMesh>

      {/* Fallen Leaves */}
      <instancedMesh ref={leafRef} args={[undefined, undefined, leafCount]} castShadow receiveShadow>
        <capsuleGeometry args={[0.5, 0.1, 4, 8]} />
        <meshStandardMaterial side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Shade Objects */}
      {shadeSpots.map((spot, i) => (
        <group key={i} position={[spot.pos[0], spot.pos[1], spot.pos[2]]}>
          {spot.type === 'rock' ? (
            <mesh castShadow receiveShadow position={[0, 0.4, 0]}>
              <dodecahedronGeometry args={[spot.radius * 0.4, 0]} />
              <meshStandardMaterial color="#71717a" roughness={0.8} />
            </mesh>
          ) : (
            <mesh castShadow receiveShadow rotation={[0.2, 0, 0.1]} position={[0, 0.1, 0]}>
              <capsuleGeometry args={[spot.radius * 0.5, 0.1, 4, 8]} />
              <meshStandardMaterial color="#3f6212" side={THREE.DoubleSide} />
            </mesh>
          )}
        </group>
      ))}

      </group>

      {/* Sky/Ground Fill + Warm Sunlight */}
      {!paused && (
        <>
          <hemisphereLight args={['#bae6fd', '#4d7c0f', 0.6]} />
          <directionalLight 
            position={[20, 22, 10]} 
            color="#fffbeb"
            intensity={1.35} 
            castShadow={!IS_MOBILE_DEVICE} 
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.02}
            shadow-radius={2}
            shadow-camera-left={-45}
            shadow-camera-right={45}
            shadow-camera-top={45}
            shadow-camera-bottom={-45}
            shadow-camera-near={0.1}
            shadow-camera-far={80}
          />
        </>
      )}
    </>
  );
});
