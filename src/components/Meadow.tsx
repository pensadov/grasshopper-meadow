import React, { useMemo, useRef, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createMeadowEnvTexture,
  createBroadleafTreeGeometries,
  createConiferTreeGeometries,
  generateMeadowTrees,
} from './meadowRealisticAssets';
import { MeadowSky } from './MeadowSky';
import { WORLD_TERRAIN_SIZE } from './terrainUtils';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface MeadowProps {
  shadeSpots?: { pos: number[], radius: number, type: string }[];
  paused?: boolean;
  playerFocusRef?: React.MutableRefObject<THREE.Vector3>;
  timeOfDay?: TimeOfDay;
}

const BASIC_GRASS_PATCH = 110;
const BASIC_DETAIL_PATCH = 96;
const BASIC_TREE_COUNT = IS_MOBILE_DEVICE ? 36 : 80;

function wrapBasicCoord(value: number, center: number, patchSize: number, halfPatch: number): number {
  let d = value - center;
  if (d > halfPatch) {
    d -= Math.ceil((d - halfPatch) / patchSize) * patchSize;
  } else if (d < -halfPatch) {
    d += Math.ceil((-halfPatch - d) / patchSize) * patchSize;
  }
  return center + d;
}

export const Meadow: React.FC<MeadowProps> = React.memo(({ shadeSpots = [], paused = false, playerFocusRef, timeOfDay = 'afternoon' }) => {
  const grassCount = IS_MOBILE_DEVICE ? 2600 : 8000;
  const flowerCount = IS_MOBILE_DEVICE ? 90 : 140;
  const pebbleCount = IS_MOBILE_DEVICE ? 100 : 180;
  const leafCount = IS_MOBILE_DEVICE ? 55 : 90;

  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const pebbleRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);
  const broadleafTrunkRef = useRef<THREE.InstancedMesh>(null);
  const broadleafFoliageRef = useRef<THREE.InstancedMesh>(null);
  const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);
  const coniferFoliageRef = useRef<THREE.InstancedMesh>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const sunTargetObj = useMemo(() => new THREE.Object3D(), []);
  const lastStreamCenterRef = useRef({ x: 0, z: 0 });
  const lastLightCenterRef = useRef({ x: 0, z: 0 });

  const scratch = useMemo(
    () => ({
      matrix: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      euler: new THREE.Euler(),
      scl: new THREE.Vector3(),
    }),
    []
  );

  const envData = useMemo(() => {
    const grass = [];
    const flowers = [];
    const pebbles = [];
    const leaves = [];

    for (let i = 0; i < grassCount; i++) {
      grass.push({
        pos: [(Math.random() - 0.5) * BASIC_GRASS_PATCH, 0, (Math.random() - 0.5) * BASIC_GRASS_PATCH],
        rot: Math.random() * Math.PI,
        scale: 0.12 + Math.random() * 0.12
      });
    }

    const flowerColors = ['#f87171', '#fbbf24', '#818cf8', '#f472b6', '#ffffff'];
    for (let i = 0; i < flowerCount; i++) {
      flowers.push({
        pos: [(Math.random() - 0.5) * BASIC_DETAIL_PATCH, 0, (Math.random() - 0.5) * BASIC_DETAIL_PATCH],
        rot: Math.random() * Math.PI * 2,
        color: flowerColors[Math.floor(Math.random() * flowerColors.length)],
        scale: 0.05 + Math.random() * 0.05
      });
    }

    for (let i = 0; i < pebbleCount; i++) {
      pebbles.push({
        pos: [(Math.random() - 0.5) * BASIC_DETAIL_PATCH, 0, (Math.random() - 0.5) * BASIC_DETAIL_PATCH],
        rot: [Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI],
        scale: 0.02 + Math.random() * 0.06
      });
    }

    const leafColors = ['#92400e', '#78350f', '#451a03', '#3f6212'];
    for (let i = 0; i < leafCount; i++) {
      leaves.push({
        pos: [(Math.random() - 0.5) * BASIC_DETAIL_PATCH, 0, (Math.random() - 0.5) * BASIC_DETAIL_PATCH],
        rot: [0.1, Math.random() * Math.PI * 2, 0.1],
        color: leafColors[Math.floor(Math.random() * leafColors.length)],
        scale: 0.1 + Math.random() * 0.1
      });
    }

    return { grass, flowers, pebbles, leaves };
  }, [grassCount, flowerCount, pebbleCount, leafCount]);

  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    const cx = playerFocusRef?.current.x ?? 0;
    const cz = playerFocusRef?.current.z ?? 0;
    lastStreamCenterRef.current.x = cx;
    lastStreamCenterRef.current.z = cz;

    // Grass
    if (grassRef.current) {
      const grassColors = ['#84cc16', '#a3e635', '#65a30d', '#4d7c0f'];
      envData.grass.forEach((g, i) => {
        g.pos[0] = wrapBasicCoord(g.pos[0], cx, BASIC_GRASS_PATCH, BASIC_GRASS_PATCH * 0.5);
        g.pos[2] = wrapBasicCoord(g.pos[2], cz, BASIC_GRASS_PATCH, BASIC_GRASS_PATCH * 0.5);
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
        f.pos[0] = wrapBasicCoord(f.pos[0], cx, BASIC_DETAIL_PATCH, BASIC_DETAIL_PATCH * 0.5);
        f.pos[2] = wrapBasicCoord(f.pos[2], cz, BASIC_DETAIL_PATCH, BASIC_DETAIL_PATCH * 0.5);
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
        p.pos[0] = wrapBasicCoord(p.pos[0], cx, BASIC_DETAIL_PATCH, BASIC_DETAIL_PATCH * 0.5);
        p.pos[2] = wrapBasicCoord(p.pos[2], cz, BASIC_DETAIL_PATCH, BASIC_DETAIL_PATCH * 0.5);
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
        l.pos[0] = wrapBasicCoord(l.pos[0], cx, BASIC_DETAIL_PATCH, BASIC_DETAIL_PATCH * 0.5);
        l.pos[2] = wrapBasicCoord(l.pos[2], cz, BASIC_DETAIL_PATCH, BASIC_DETAIL_PATCH * 0.5);
        const euler = new THREE.Euler(l.rot[0], l.rot[1], l.rot[2]);
        const quaternion = new THREE.Quaternion().setFromEuler(euler);
        matrix.compose(new THREE.Vector3(l.pos[0], 0.01, l.pos[2]), quaternion, new THREE.Vector3(l.scale, 0.01, l.scale * 0.6));
        leafRef.current!.setMatrixAt(i, matrix);
        leafRef.current!.setColorAt(i, color.set(l.color));
      });
      leafRef.current.instanceMatrix.needsUpdate = true;
      if (leafRef.current.instanceColor) leafRef.current.instanceColor.needsUpdate = true;
    }
  }, [envData, playerFocusRef]);

  const currentSunOffsetRef = useRef(new THREE.Vector3(...TIME_OF_DAY_PRESETS[timeOfDay].sunOffset));
  const lightTargets = useMemo(() => {
    const p = TIME_OF_DAY_PRESETS[timeOfDay];
    return {
      sunOffset: new THREE.Vector3(...p.sunOffset),
      sunColor: new THREE.Color(p.sunColor),
      sunIntensity: p.basicSunIntensity,
      hemiSky: new THREE.Color(p.hemiSky),
      hemiGround: new THREE.Color(p.hemiGround),
      hemiIntensity: p.basicHemiIntensity,
      fogColor: new THREE.Color(p.fogColor),
    };
  }, [timeOfDay]);

  useFrame((_, delta) => {
    if (paused) return;
    const dt = Math.min(delta, 0.1);
    const blend = 1 - Math.exp(-3.2 * dt);
    currentSunOffsetRef.current.lerp(lightTargets.sunOffset, blend);

    if (hemiLightRef.current) {
      hemiLightRef.current.color.lerp(lightTargets.hemiSky, blend);
      hemiLightRef.current.groundColor.lerp(lightTargets.hemiGround, blend);
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        hemiLightRef.current.intensity,
        lightTargets.hemiIntensity,
        blend
      );
    }
    if (fogRef.current) {
      fogRef.current.color.lerp(lightTargets.fogColor, blend);
    }

    const fx = playerFocusRef?.current.x ?? 0;
    const fz = playerFocusRef?.current.z ?? 0;

    // Move sun light shadow frustum along with the player
    if (sunLightRef.current) {
      sunLightRef.current.color.lerp(lightTargets.sunColor, blend);
      sunLightRef.current.intensity = THREE.MathUtils.lerp(
        sunLightRef.current.intensity,
        lightTargets.sunIntensity,
        blend
      );

      const lx = Math.round(fx / 4) * 4;
      const lz = Math.round(fz / 4) * 4;
      if (lx !== lastLightCenterRef.current.x || lz !== lastLightCenterRef.current.z) {
        lastLightCenterRef.current.x = lx;
        lastLightCenterRef.current.z = lz;
      }
      sunTargetObj.position.set(lastLightCenterRef.current.x, 0, lastLightCenterRef.current.z);
      sunTargetObj.updateMatrixWorld();
      sunLightRef.current.position.set(
        lastLightCenterRef.current.x + currentSunOffsetRef.current.x,
        currentSunOffsetRef.current.y,
        lastLightCenterRef.current.z + currentSunOffsetRef.current.z
      );
    }

    if (!playerFocusRef) return;

    const dx = fx - lastStreamCenterRef.current.x;
    const dz = fz - lastStreamCenterRef.current.z;
    if (dx * dx + dz * dz < 36) return;
    lastStreamCenterRef.current.x = fx;
    lastStreamCenterRef.current.z = fz;

    const { matrix, pos, quat, euler, scl } = scratch;
    const halfGrass = BASIC_GRASS_PATCH * 0.5;
    const halfDetail = BASIC_DETAIL_PATCH * 0.5;

    if (grassRef.current) {
      let dirty = false;
      for (let i = 0; i < envData.grass.length; i++) {
        const g = envData.grass[i];
        const nx = wrapBasicCoord(g.pos[0], fx, BASIC_GRASS_PATCH, halfGrass);
        const nz = wrapBasicCoord(g.pos[2], fz, BASIC_GRASS_PATCH, halfGrass);
        if (nx !== g.pos[0] || nz !== g.pos[2]) {
          g.pos[0] = nx;
          g.pos[2] = nz;
          euler.set(0, g.rot, 0);
          quat.setFromEuler(euler);
          pos.set(nx, g.scale / 2, nz);
          scl.set(1, g.scale / 0.1, 1);
          matrix.compose(pos, quat, scl);
          grassRef.current.setMatrixAt(i, matrix);
          dirty = true;
        }
      }
      if (dirty) grassRef.current.instanceMatrix.needsUpdate = true;
    }

    if (flowerRef.current) {
      let dirty = false;
      for (let i = 0; i < envData.flowers.length; i++) {
        const f = envData.flowers[i];
        const nx = wrapBasicCoord(f.pos[0], fx, BASIC_DETAIL_PATCH, halfDetail);
        const nz = wrapBasicCoord(f.pos[2], fz, BASIC_DETAIL_PATCH, halfDetail);
        if (nx !== f.pos[0] || nz !== f.pos[2]) {
          f.pos[0] = nx;
          f.pos[2] = nz;
          euler.set(0, f.rot, 0);
          quat.setFromEuler(euler);
          pos.set(nx, f.scale, nz);
          scl.set(f.scale, f.scale, f.scale);
          matrix.compose(pos, quat, scl);
          flowerRef.current.setMatrixAt(i, matrix);
          dirty = true;
        }
      }
      if (dirty) flowerRef.current.instanceMatrix.needsUpdate = true;
    }

    if (pebbleRef.current) {
      let dirty = false;
      for (let i = 0; i < envData.pebbles.length; i++) {
        const p = envData.pebbles[i];
        const nx = wrapBasicCoord(p.pos[0], fx, BASIC_DETAIL_PATCH, halfDetail);
        const nz = wrapBasicCoord(p.pos[2], fz, BASIC_DETAIL_PATCH, halfDetail);
        if (nx !== p.pos[0] || nz !== p.pos[2]) {
          p.pos[0] = nx;
          p.pos[2] = nz;
          euler.set(p.rot[0], p.rot[1], p.rot[2]);
          quat.setFromEuler(euler);
          pos.set(nx, p.scale * 0.5, nz);
          scl.set(p.scale, p.scale * 0.6, p.scale);
          matrix.compose(pos, quat, scl);
          pebbleRef.current.setMatrixAt(i, matrix);
          dirty = true;
        }
      }
      if (dirty) pebbleRef.current.instanceMatrix.needsUpdate = true;
    }

    if (leafRef.current) {
      let dirty = false;
      for (let i = 0; i < envData.leaves.length; i++) {
        const l = envData.leaves[i];
        const nx = wrapBasicCoord(l.pos[0], fx, BASIC_DETAIL_PATCH, halfDetail);
        const nz = wrapBasicCoord(l.pos[2], fz, BASIC_DETAIL_PATCH, halfDetail);
        if (nx !== l.pos[0] || nz !== l.pos[2]) {
          l.pos[0] = nx;
          l.pos[2] = nz;
          euler.set(l.rot[0], l.rot[1], l.rot[2]);
          quat.setFromEuler(euler);
          pos.set(nx, 0.01, nz);
          scl.set(l.scale, 0.01, l.scale * 0.6);
          matrix.compose(pos, quat, scl);
          leafRef.current.setMatrixAt(i, matrix);
          dirty = true;
        }
      }
      if (dirty) leafRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const treeAssets = useMemo(() => {
    const broadleaf = createBroadleafTreeGeometries();
    const conifer = createConiferTreeGeometries();
    const trunkMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      envMapIntensity: 0,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      envMapIntensity: 0,
    });
    return {
      broadleaf,
      conifer,
      trunkMat,
      foliageMat,
      dispose: () => {
        broadleaf.dispose();
        conifer.dispose();
        trunkMat.dispose();
        foliageMat.dispose();
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      treeAssets.dispose();
    };
  }, [treeAssets]);

  const treeGroups = useMemo(() => {
    const all = generateMeadowTrees(shadeSpots, BASIC_TREE_COUNT);
    return {
      broadleaf: all.filter((t) => t.species === 'broadleaf'),
      conifer: all.filter((t) => t.species === 'conifer'),
    };
  }, [shadeSpots]);

  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scl = new THREE.Vector3();
    const tintColor = new THREE.Color();

    const populate = (
      list: typeof treeGroups.broadleaf,
      trunkMesh: THREE.InstancedMesh | null,
      foliageMesh: THREE.InstancedMesh | null
    ) => {
      if (!trunkMesh || !foliageMesh) return;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        pos.set(t.x, -0.05, t.z);
        euler.set(t.leanX, t.rotY, t.leanZ);
        quat.setFromEuler(euler);
        scl.set(t.scale, t.scale, t.scale);
        matrix.compose(pos, quat, scl);
        trunkMesh.setMatrixAt(i, matrix);
        foliageMesh.setMatrixAt(i, matrix);
        foliageMesh.setColorAt(i, tintColor.set(t.tint));
      }
      trunkMesh.instanceMatrix.needsUpdate = true;
      foliageMesh.instanceMatrix.needsUpdate = true;
      if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
    };

    populate(treeGroups.broadleaf, broadleafTrunkRef.current, broadleafFoliageRef.current);
    populate(treeGroups.conifer, coniferTrunkRef.current, coniferFoliageRef.current);
  }, [treeGroups]);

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
      {!paused && (
        <>
          <MeadowSky paused={paused} timeOfDay={timeOfDay} />
          <fog ref={fogRef} attach="fog" args={[TIME_OF_DAY_PRESETS.afternoon.fogColor, 145, 420]} />
        </>
      )}
      
      <group visible={!paused}>
      {/* Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[WORLD_TERRAIN_SIZE, WORLD_TERRAIN_SIZE]} />
        <meshStandardMaterial color="#a3e635" roughness={0.92} />
      </mesh>

      {/* Broadleaf & Conifer Trees */}
      {treeGroups.broadleaf.length > 0 && (
        <>
          <instancedMesh
            ref={broadleafTrunkRef}
            args={[treeAssets.broadleaf.trunk, treeAssets.trunkMat, treeGroups.broadleaf.length]}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={broadleafFoliageRef}
            args={[treeAssets.broadleaf.foliage, treeAssets.foliageMat, treeGroups.broadleaf.length]}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />
        </>
      )}
      {treeGroups.conifer.length > 0 && (
        <>
          <instancedMesh
            ref={coniferTrunkRef}
            args={[treeAssets.conifer.trunk, treeAssets.trunkMat, treeGroups.conifer.length]}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={coniferFoliageRef}
            args={[treeAssets.conifer.foliage, treeAssets.foliageMat, treeGroups.conifer.length]}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />
        </>
      )}

      {/* Grass blades */}
      <instancedMesh ref={grassRef} args={[undefined, undefined, grassCount]} receiveShadow frustumCulled={false}>
        <boxGeometry args={[0.06, 0.1, 0.025]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>

      {/* Flowers */}
      <instancedMesh ref={flowerRef} args={[undefined, undefined, flowerCount]} receiveShadow frustumCulled={false}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial />
      </instancedMesh>

      {/* Pebbles */}
      <instancedMesh ref={pebbleRef} args={[undefined, undefined, pebbleCount]} castShadow receiveShadow frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#a1a1aa" roughness={0.9} />
      </instancedMesh>

      {/* Fallen Leaves */}
      <instancedMesh ref={leafRef} args={[undefined, undefined, leafCount]} castShadow receiveShadow frustumCulled={false}>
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
          <primitive object={sunTargetObj} />
          <hemisphereLight ref={hemiLightRef} args={['#bae6fd', '#4d7c0f', 0.6]} />
          <directionalLight 
            ref={sunLightRef}
            target={sunTargetObj}
            position={[20, 22, 10]} 
            color="#fffbeb"
            intensity={1.35} 
            castShadow={!IS_MOBILE_DEVICE} 
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.02}
            shadow-radius={2}
            shadow-camera-left={-55}
            shadow-camera-right={55}
            shadow-camera-top={55}
            shadow-camera-bottom={-55}
            shadow-camera-near={0.1}
            shadow-camera-far={95}
          />
        </>
      )}
    </>
  );
});
