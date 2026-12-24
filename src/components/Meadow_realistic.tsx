import React, { useMemo, useRef, useEffect } from 'react';
import { Sky } from '@react-three/drei';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getTerrainHeight, getTerrainNormal } from './terrainUtils';
import { IS_MOBILE_DEVICE } from '../utils/device';
import {
  mulberry32,
  createMeadowTextures,
  createMeadowEnvTexture,
  createGrassBladeGeometry,
  createSeedStalkGeometry,
  createFlowerGeometries,
  createSculptedRockGeometry,
  createFernClusterGeometry,
  applyMeadowWind,
} from './meadowRealisticAssets';

interface MeadowRealisticProps {
  shadeSpots?: { pos: number[]; radius: number; type: string }[];
  paused?: boolean;
}

const GRASS_COUNT = IS_MOBILE_DEVICE ? 900 : 3800;
const STALK_COUNT = IS_MOBILE_DEVICE ? 60 : 220;
const DAISY_COUNT = IS_MOBILE_DEVICE ? 25 : 85;
const BUTTERCUP_COUNT = IS_MOBILE_DEVICE ? 25 : 80;
const CLOVER_COUNT = IS_MOBILE_DEVICE ? 25 : 75;
const PEBBLE_COUNT = IS_MOBILE_DEVICE ? 25 : 70;
const LEAF_COUNT = IS_MOBILE_DEVICE ? 15 : 40;

const UP_VEC = new THREE.Vector3(0, 1, 0);

export const MeadowRealistic: React.FC<MeadowRealisticProps> = React.memo(({ shadeSpots = [], paused = false }) => {
  const { scene } = useThree();

  const grassRef = useRef<THREE.InstancedMesh>(null);
  const stalkRef = useRef<THREE.InstancedMesh>(null);

  const daisyFoliageRef = useRef<THREE.InstancedMesh>(null);
  const daisyPetalRef = useRef<THREE.InstancedMesh>(null);
  const daisyCenterRef = useRef<THREE.InstancedMesh>(null);

  const buttercupFoliageRef = useRef<THREE.InstancedMesh>(null);
  const buttercupBlossomRef = useRef<THREE.InstancedMesh>(null);

  const cloverFoliageRef = useRef<THREE.InstancedMesh>(null);
  const cloverHeadRef = useRef<THREE.InstancedMesh>(null);

  const pebbleRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);

  // Shared wind time uniform updated in useFrame
  const windUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  // Lightweight procedural equirectangular IBL (skipped on mobile to avoid PMREM shader/render-target spike)
  useEffect(() => {
    if (paused || IS_MOBILE_DEVICE) return;
    const envTex = createMeadowEnvTexture();
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    scene.environment = envTex;
    scene.environmentIntensity = 0.65;

    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevIntensity;
      envTex.dispose();
    };
  }, [scene, paused]);

  // Build procedural textures, terrain mesh, geometries, and wind-animated materials
  const assets = useMemo(() => {
    const textures = createMeadowTextures(IS_MOBILE_DEVICE);
    textures.groundColor.repeat.set(30, 30);
    textures.groundBump.repeat.set(30, 30);

    // Rolling hills terrain mesh
    const terrainSegs = IS_MOBILE_DEVICE ? 32 : 64;
    const terrainGeo = new THREE.PlaneGeometry(280, 280, terrainSegs, terrainSegs);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    const tColors = new Float32Array(tPos.count * 3);

    const valleyCol = new THREE.Color('#4a6627');
    const meadowCol = new THREE.Color('#6f9637');
    const crestCol = new THREE.Color('#95a846');
    const tmpCol = new THREE.Color();

    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const z = tPos.getZ(i);
      const y = getTerrainHeight(x, z, 'realistic');
      tPos.setY(i, y);

      const heightNorm = THREE.MathUtils.clamp((y + 0.7) / 2.2, 0, 1);
      if (heightNorm < 0.45) {
        tmpCol.lerpColors(valleyCol, meadowCol, heightNorm / 0.45);
      } else {
        tmpCol.lerpColors(meadowCol, crestCol, (heightNorm - 0.45) / 0.55);
      }
      tColors[i * 3] = tmpCol.r;
      tColors[i * 3 + 1] = tmpCol.g;
      tColors[i * 3 + 2] = tmpCol.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
    terrainGeo.computeVertexNormals();

    const grassGeo = createGrassBladeGeometry();
    const stalkGeo = createSeedStalkGeometry();
    const flowers = createFlowerGeometries();
    const pebbleGeo = createSculptedRockGeometry(31, 1, 1);
    const fernGeo = createFernClusterGeometry();
    const shadeRocks = shadeSpots.map((_, idx) => createSculptedRockGeometry(101 + idx * 37, 1, 2));

    // Wind-animated PBR materials (skip custom vertex shaders on mobile for faster, safer shader compilation)
    const attachWind = (mat: THREE.MeshStandardMaterial, strength: number, key: string) => {
      if (!IS_MOBILE_DEVICE) {
        applyMeadowWind(mat, windUniforms, strength, key);
      }
    };

    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0,
      side: THREE.DoubleSide,
    });
    attachWind(grassMat, 0.11, 'blade');

    const stalkMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.02,
      envMapIntensity: 0,
      side: THREE.DoubleSide,
    });
    attachWind(stalkMat, 0.16, 'stalk');

    const flowerStemMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      envMapIntensity: 0,
      side: THREE.DoubleSide,
    });
    attachWind(flowerStemMat, 0.12, 'fstem');

    const daisyPetalMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0,
      side: THREE.DoubleSide,
    });
    attachWind(daisyPetalMat, 0.12, 'dpetal');

    const daisyCenterMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.88,
      envMapIntensity: 0,
    });
    attachWind(daisyCenterMat, 0.12, 'dcenter');

    const buttercupMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.04,
      envMapIntensity: 0,
      side: THREE.DoubleSide,
    });
    attachWind(buttercupMat, 0.12, 'buttercup');

    const cloverHeadMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      envMapIntensity: 0,
    });
    attachWind(cloverHeadMat, 0.12, 'clover');

    return {
      textures,
      terrainGeo,
      grassGeo,
      stalkGeo,
      flowers,
      pebbleGeo,
      fernGeo,
      shadeRocks,
      grassMat,
      stalkMat,
      flowerStemMat,
      daisyPetalMat,
      daisyCenterMat,
      buttercupMat,
      cloverHeadMat,
      dispose: () => {
        textures.dispose();
        terrainGeo.dispose();
        grassGeo.dispose();
        stalkGeo.dispose();
        flowers.dispose();
        pebbleGeo.dispose();
        fernGeo.dispose();
        shadeRocks.forEach((r) => r.dispose());
        grassMat.dispose();
        stalkMat.dispose();
        flowerStemMat.dispose();
        daisyPetalMat.dispose();
        daisyCenterMat.dispose();
        buttercupMat.dispose();
        cloverHeadMat.dispose();
      },
    };
  }, [shadeSpots, windUniforms]);

  useEffect(() => {
    return () => {
      assets.dispose();
    };
  }, [assets]);

  // Populate instanced matrices & natural color palettes once
  useEffect(() => {
    const rng = mulberry32(90210);
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const slopeQuat = new THREE.Quaternion();
    const yawQuat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const color = new THREE.Color();

    const setTerrainAlignedMatrix = (
      x: number,
      z: number,
      yaw: number,
      sx: number,
      sy: number,
      sz: number,
      slopeBlend = 0.45,
      yOffset = 0
    ) => {
      const y = getTerrainHeight(x, z, 'realistic') + yOffset;
      getTerrainNormal(x, z, 'realistic', normal);
      slopeQuat.setFromUnitVectors(UP_VEC, normal);
      // Soften slope tilt so plants still reach predominantly skyward
      quat.identity().slerp(slopeQuat, slopeBlend);
      yawQuat.setFromAxisAngle(UP_VEC, yaw);
      quat.multiply(yawQuat);
      pos.set(x, y, z);
      scl.set(sx, sy, sz);
      matrix.compose(pos, quat, scl);
    };

    // 1. Real Grass Carpet
    if (grassRef.current) {
      const grassPalette = [
        '#84cc16',
        '#9ee63e',
        '#74b822',
        '#a8d64c',
        '#5d941c',
        '#c2cc58', // subtle warm straw accent
      ];

      let placed = 0;
      let guard = 0;
      while (placed < GRASS_COUNT && guard < GRASS_COUNT * 4) {
        guard++;
        // Concentrate more densely in visible foreground/midground meadow
        const inCore = placed < GRASS_COUNT * 0.72;
        const spread = inCore ? 92 : 168;
        const x = (rng() - 0.5) * spread;
        const z = (rng() - 0.5) * spread;

        // Organic patch noise to create subtle natural thinings/soil pockets
        const patch =
          Math.sin(x * 0.34 + 0.5) * Math.cos(z * 0.31 - 0.4) +
          Math.sin((x - z) * 0.19) * 0.6;
        if (patch < -0.92 && rng() < 0.75) continue;

        const dist = Math.hypot(x, z);
        const outerGrow = THREE.MathUtils.smoothstep(dist, 32, 78);
        const h = (0.14 + rng() * 0.21) + outerGrow * (0.12 + rng() * 0.22);
        const w = 0.75 + rng() * 0.75;
        const yaw = rng() * Math.PI * 2;

        setTerrainAlignedMatrix(x, z, yaw, w, h, w, 0.35, -0.015);
        grassRef.current.setMatrixAt(placed, matrix);

        // Slight warmth boost on hill crests
        const terrainY = getTerrainHeight(x, z, 'realistic');
        const pick = grassPalette[Math.floor(rng() * grassPalette.length)];
        color.set(pick);
        const lumJitter = 0.88 + rng() * 0.24 + THREE.MathUtils.clamp(terrainY * 0.08, -0.06, 0.1);
        color.multiplyScalar(lumJitter);
        grassRef.current.setColorAt(placed, color);
        placed++;
      }
      grassRef.current.count = placed;
      grassRef.current.instanceMatrix.needsUpdate = true;
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }

    // 2. Tall Meadow Seed-Head / Foxtail Stalks
    if (stalkRef.current) {
      for (let i = 0; i < STALK_COUNT; i++) {
        // Favor hill rims, shade spot borders, and mid-to-outer meadow
        const angle = rng() * Math.PI * 2;
        const radius = 8 + Math.pow(rng(), 0.72) * 66;
        const x = Math.cos(angle) * radius + (rng() - 0.5) * 3;
        const z = Math.sin(angle) * radius + (rng() - 0.5) * 3;
        const h = 0.42 + rng() * 0.36;
        const w = 0.85 + rng() * 0.45;
        setTerrainAlignedMatrix(x, z, rng() * Math.PI * 2, w, h, w, 0.25, -0.01);
        stalkRef.current.setMatrixAt(i, matrix);
        color.set('#ffffff').multiplyScalar(0.88 + rng() * 0.2);
        stalkRef.current.setColorAt(i, color);
      }
      stalkRef.current.instanceMatrix.needsUpdate = true;
      if (stalkRef.current.instanceColor) stalkRef.current.instanceColor.needsUpdate = true;
    }

    // Helper for organic wildflower clusters
    const generateFlowerClusters = (clusterCount: number, totalFlowers: number, minR = 3.5, maxR = 54) => {
      const centers: [number, number][] = [];
      for (let c = 0; c < clusterCount; c++) {
        const ang = rng() * Math.PI * 2;
        const rad = minR + rng() * (maxR - minR);
        centers.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
      }
      const pts: { x: number; z: number; scale: number; yaw: number }[] = [];
      for (let i = 0; i < totalFlowers; i++) {
        const [cx, cz] = centers[i % clusterCount];
        const scatterAng = rng() * Math.PI * 2;
        const scatterR = Math.pow(rng(), 0.65) * 4.5;
        pts.push({
          x: cx + Math.cos(scatterAng) * scatterR,
          z: cz + Math.sin(scatterAng) * scatterR,
          scale: 0.75 + rng() * 0.65,
          yaw: rng() * Math.PI * 2,
        });
      }
      return pts;
    };

    // 3. Oxeye Daisies
    const daisies = generateFlowerClusters(32, DAISY_COUNT, 3.5, 54);
    if (daisyFoliageRef.current && daisyPetalRef.current && daisyCenterRef.current) {
      daisies.forEach((f, i) => {
        setTerrainAlignedMatrix(f.x, f.z, f.yaw, f.scale, f.scale, f.scale, 0.35, -0.01);
        daisyFoliageRef.current!.setMatrixAt(i, matrix);
        daisyPetalRef.current!.setMatrixAt(i, matrix);
        daisyCenterRef.current!.setMatrixAt(i, matrix);
        daisyPetalRef.current!.setColorAt(
          i,
          color.set(rng() > 0.2 ? '#ffffff' : '#fef9c3')
        );
      });
      daisyFoliageRef.current.instanceMatrix.needsUpdate = true;
      daisyPetalRef.current.instanceMatrix.needsUpdate = true;
      daisyCenterRef.current.instanceMatrix.needsUpdate = true;
      if (daisyPetalRef.current.instanceColor) daisyPetalRef.current.instanceColor.needsUpdate = true;
    }

    // 4. Golden Buttercups
    const buttercups = generateFlowerClusters(28, BUTTERCUP_COUNT, 3.5, 52);
    if (buttercupFoliageRef.current && buttercupBlossomRef.current) {
      buttercups.forEach((f, i) => {
        setTerrainAlignedMatrix(f.x, f.z, f.yaw, f.scale, f.scale, f.scale, 0.35, -0.01);
        buttercupFoliageRef.current!.setMatrixAt(i, matrix);
        buttercupBlossomRef.current!.setMatrixAt(i, matrix);
      });
      buttercupFoliageRef.current.instanceMatrix.needsUpdate = true;
      buttercupBlossomRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Wild Red/Violet Clover
    const clovers = generateFlowerClusters(26, CLOVER_COUNT, 3.5, 52);
    if (cloverFoliageRef.current && cloverHeadRef.current) {
      const cloverTints = ['#f472b6', '#e879f9', '#d946ef', '#fb7185'];
      clovers.forEach((f, i) => {
        setTerrainAlignedMatrix(f.x, f.z, f.yaw, f.scale, f.scale, f.scale, 0.38, -0.01);
        cloverFoliageRef.current!.setMatrixAt(i, matrix);
        cloverHeadRef.current!.setMatrixAt(i, matrix);
        cloverHeadRef.current!.setColorAt(
          i,
          color.set(cloverTints[Math.floor(rng() * cloverTints.length)])
        );
      });
      cloverFoliageRef.current.instanceMatrix.needsUpdate = true;
      cloverHeadRef.current.instanceMatrix.needsUpdate = true;
      if (cloverHeadRef.current.instanceColor) cloverHeadRef.current.instanceColor.needsUpdate = true;
    }

    // 6. Natural Pebbles & Stones seated on hill contours
    if (pebbleRef.current) {
      for (let i = 0; i < PEBBLE_COUNT; i++) {
        const x = (rng() - 0.5) * 88;
        const z = (rng() - 0.5) * 88;
        const s = 0.028 + rng() * 0.075;
        setTerrainAlignedMatrix(x, z, rng() * Math.PI * 2, s * (0.9 + rng() * 0.4), s * 0.65, s * (0.9 + rng() * 0.4), 0.85, s * 0.12);
        pebbleRef.current.setMatrixAt(i, matrix);
        const shade = 0.72 + rng() * 0.32;
        pebbleRef.current.setColorAt(i, color.setRGB(shade, shade * 0.99, shade * 0.94));
      }
      pebbleRef.current.instanceMatrix.needsUpdate = true;
      if (pebbleRef.current.instanceColor) pebbleRef.current.instanceColor.needsUpdate = true;
    }

    // 7. Fallen Leaves & Organic Litter
    if (leafRef.current) {
      const leafColors = ['#92400e', '#78350f', '#654321', '#4d7c0f', '#a16207'];
      for (let i = 0; i < LEAF_COUNT; i++) {
        const x = (rng() - 0.5) * 84;
        const z = (rng() - 0.5) * 84;
        const s = 0.08 + rng() * 0.11;
        setTerrainAlignedMatrix(x, z, rng() * Math.PI * 2, s, 0.012, s * 0.55, 0.95, 0.015);
        leafRef.current.setMatrixAt(i, matrix);
        leafRef.current.setColorAt(
          i,
          color.set(leafColors[Math.floor(rng() * leafColors.length)])
        );
      }
      leafRef.current.instanceMatrix.needsUpdate = true;
      if (leafRef.current.instanceColor) leafRef.current.instanceColor.needsUpdate = true;
    }
  }, [assets]);

  // Animate gentle meadow breeze
  useFrame((state) => {
    if (paused) return;
    windUniforms.uTime.value = state.clock.getElapsedTime();
  });

  return (
    <>
      {!paused && (
        <>
          <Sky
            distance={450000}
            sunPosition={[18, 13, 10]}
            turbidity={4.2}
            rayleigh={1.1}
            mieCoefficient={0.005}
            mieDirectionalG={0.82}
          />
          <fog attach="fog" args={['#dbeafe', 88, 210]} />
        </>
      )}

      <group visible={!paused}>
      {/* Rolling Meadow Hills Terrain */}
      <mesh geometry={assets.terrainGeo} receiveShadow>
        <meshStandardMaterial
          map={assets.textures.groundColor}
          bumpMap={IS_MOBILE_DEVICE ? undefined : assets.textures.groundBump}
          bumpScale={0.08}
          vertexColors
          roughness={0.94}
          metalness={0.01}
          envMapIntensity={0}
        />
      </mesh>

      {/* Real Tapered Curved Grass Blades */}
      <instancedMesh
        ref={grassRef}
        args={[assets.grassGeo, assets.grassMat, GRASS_COUNT]}
        frustumCulled={false}
      />

      {/* Tall Foxtail / Oat Seed Stalks */}
      <instancedMesh
        ref={stalkRef}
        args={[assets.stalkGeo, assets.stalkMat, STALK_COUNT]}
        frustumCulled={false}
      />

      {/* Wildflowers: Oxeye Daisies */}
      <instancedMesh
        ref={daisyFoliageRef}
        args={[assets.flowers.daisyFoliage, assets.flowerStemMat, DAISY_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={daisyPetalRef}
        args={[assets.flowers.daisyPetals, assets.daisyPetalMat, DAISY_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={daisyCenterRef}
        args={[assets.flowers.daisyCenters, assets.daisyCenterMat, DAISY_COUNT]}
        frustumCulled={false}
      />

      {/* Wildflowers: Golden Buttercups */}
      <instancedMesh
        ref={buttercupFoliageRef}
        args={[assets.flowers.buttercupFoliage, assets.flowerStemMat, BUTTERCUP_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={buttercupBlossomRef}
        args={[assets.flowers.buttercupBlossoms, assets.buttercupMat, BUTTERCUP_COUNT]}
        frustumCulled={false}
      />

      {/* Wildflowers: Violet/Pink Clover */}
      <instancedMesh
        ref={cloverFoliageRef}
        args={[assets.flowers.cloverFoliage, assets.flowerStemMat, CLOVER_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cloverHeadRef}
        args={[assets.flowers.cloverHeads, assets.cloverHeadMat, CLOVER_COUNT]}
        frustumCulled={false}
      />

      {/* Natural Stones & Fallen Leaves */}
      <instancedMesh
        ref={pebbleRef}
        args={[assets.pebbleGeo, undefined, PEBBLE_COUNT]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          map={assets.textures.rockColor}
          bumpMap={IS_MOBILE_DEVICE ? undefined : assets.textures.rockBump}
          bumpScale={0.04}
          roughness={0.88}
          envMapIntensity={0}
        />
      </instancedMesh>

      <instancedMesh
        ref={leafRef}
        args={[undefined, undefined, LEAF_COUNT]}
        frustumCulled={false}
      >
        <capsuleGeometry args={[0.5, 0.12, 3, 6]} />
        <meshStandardMaterial roughness={0.85} envMapIntensity={0} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Realistic Shade Spots grounded on hills */}
      {shadeSpots.map((spot, i) => {
        const y = getTerrainHeight(spot.pos[0], spot.pos[2], 'realistic');
        return (
          <group key={i} position={[spot.pos[0], y, spot.pos[2]]}>
            {spot.type === 'rock' ? (
              <mesh
                geometry={assets.shadeRocks[i]}
                scale={spot.radius * 0.42}
                position={[0, spot.radius * 0.16, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  map={assets.textures.rockColor}
                  bumpMap={IS_MOBILE_DEVICE ? undefined : assets.textures.rockBump}
                  bumpScale={0.06}
                  roughness={0.86}
                  envMapIntensity={0}
                />
              </mesh>
            ) : (
              <mesh
                geometry={assets.fernGeo}
                scale={spot.radius * 0.48}
                position={[0, 0.08, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial vertexColors roughness={0.72} envMapIntensity={0} side={THREE.DoubleSide} />
              </mesh>
            )}
          </group>
        );
      })}

      </group>

      {/* Warm Golden-Afternoon Sky & Sun Lighting */}
      {!paused && (
        <>
          <hemisphereLight args={['#bae6fd', '#3f6212', 0.65]} />
          <directionalLight
            position={[28, 26, 16]}
            color="#fffbeb"
            intensity={1.5}
            castShadow={!IS_MOBILE_DEVICE}
            shadow-mapSize={[512, 512]}
            shadow-bias={-0.0005}
            shadow-normalBias={0.025}
            shadow-radius={1.5}
            shadow-camera-left={-45}
            shadow-camera-right={45}
            shadow-camera-top={45}
            shadow-camera-bottom={-45}
            shadow-camera-near={0.5}
            shadow-camera-far={105}
          />
        </>
      )}
    </>
  );
});
