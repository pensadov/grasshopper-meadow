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
  applyAntiTileTerrain,
} from './meadowRealisticAssets';

interface MeadowRealisticProps {
  shadeSpots?: { pos: number[]; radius: number; type: string }[];
  paused?: boolean;
}

const GRASS_COUNT = IS_MOBILE_DEVICE ? 2600 : 4200;
const STALK_COUNT = IS_MOBILE_DEVICE ? 180 : 280;
const DAISY_COUNT = IS_MOBILE_DEVICE ? 75 : 120;
const BUTTERCUP_COUNT = IS_MOBILE_DEVICE ? 75 : 115;
const CLOVER_COUNT = IS_MOBILE_DEVICE ? 65 : 100;
const PEBBLE_COUNT = IS_MOBILE_DEVICE ? 55 : 85;
const LEAF_COUNT = IS_MOBILE_DEVICE ? 35 : 55;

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
    textures.groundColor.repeat.set(22, 22);
    textures.groundBump.repeat.set(22, 22);

    // Rolling hills terrain mesh
    const terrainSegs = IS_MOBILE_DEVICE ? 48 : 64;
    const terrainGeo = new THREE.PlaneGeometry(280, 280, terrainSegs, terrainSegs);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    const tColors = new Float32Array(tPos.count * 3);

    const valleyCol = new THREE.Color('#b8cf96');
    const meadowCol = new THREE.Color('#dce9c4');
    const crestCol = new THREE.Color('#f4eed2');
    const warmPatchCol = new THREE.Color('#e6e2b4');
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
      // Subtle broad sunlit meadow warmth drifts across the hills
      const drift =
        0.5 +
        0.28 * Math.sin(x * 0.045 + 0.7) * Math.cos(z * 0.038 - 0.5) +
        0.22 * Math.sin((x - z) * 0.032 + 1.4);
      if (drift > 0.52) {
        tmpCol.lerp(warmPatchCol, THREE.MathUtils.clamp((drift - 0.52) * 0.9, 0, 0.35));
      }
      tColors[i * 3] = tmpCol.r;
      tColors[i * 3 + 1] = tmpCol.g;
      tColors[i * 3 + 2] = tmpCol.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.groundColor,
      bumpMap: IS_MOBILE_DEVICE ? undefined : textures.groundBump,
      bumpScale: 0.06,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.01,
      envMapIntensity: 0,
    });
    applyAntiTileTerrain(terrainMat);

    const grassGeo = createGrassBladeGeometry();
    const stalkGeo = createSeedStalkGeometry();
    const flowers = createFlowerGeometries();
    const pebbleGeo = createSculptedRockGeometry(31, 1, 1);
    const fernGeo = createFernClusterGeometry();
    const shadeRocks = shadeSpots.map((_, idx) => createSculptedRockGeometry(101 + idx * 37, 1, 2));

    // Wind-animated PBR materials
    const attachWind = (mat: THREE.MeshStandardMaterial, strength: number, key: string) => {
      applyMeadowWind(mat, windUniforms, strength, key);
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
      terrainMat,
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
        terrainMat.dispose();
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

    // 1. Real Grass Carpet (multi-blade tufts clustered naturally across the meadow & hills)
    if (grassRef.current) {
      const grassPalette = [
        '#7cb82f',
        '#93ce3e',
        '#6da828',
        '#a5d64c',
        '#5d9424',
        '#b8c958', // subtle sunlit straw accent
      ];

      let placed = 0;
      let guard = 0;
      while (placed < GRASS_COUNT && guard < GRASS_COUNT * 4) {
        guard++;
        // Smooth radial falloff from the main meadow bowl up the surrounding hills (no square edge)
        const ang = rng() * Math.PI * 2;
        const radialBias = rng() < 0.78 ? Math.pow(rng(), 0.62) * 48 : 34 + rng() * 58;
        const x = Math.cos(ang) * radialBias;
        const z = Math.sin(ang) * radialBias;

        // Organic patch noise to create natural clumps & gentle openings
        const patch =
          Math.sin(x * 0.22 + 0.5) * Math.cos(z * 0.19 - 0.4) +
          Math.sin((x - z) * 0.14) * 0.6;
        if (patch < -0.72 && rng() < 0.7) continue;

        const dist = radialBias;
        const outerGrow = THREE.MathUtils.smoothstep(dist, 28, 78);
        const h = (0.30 + rng() * 0.34) + outerGrow * (0.24 + rng() * 0.34);
        const w = (1.15 + rng() * 0.85) + outerGrow * 0.5;
        const yaw = rng() * Math.PI * 2;

        setTerrainAlignedMatrix(x, z, yaw, w, h, w, 0.35, -0.02);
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
        const radius = 5 + Math.pow(rng(), 0.72) * 62;
        const x = Math.cos(angle) * radius + (rng() - 0.5) * 3;
        const z = Math.sin(angle) * radius + (rng() - 0.5) * 3;
        const h = 0.72 + rng() * 0.55;
        const w = 1.25 + rng() * 0.6;
        setTerrainAlignedMatrix(x, z, rng() * Math.PI * 2, w, h, w, 0.25, -0.01);
        stalkRef.current.setMatrixAt(i, matrix);
        color.set('#ffffff').multiplyScalar(0.9 + rng() * 0.18);
        stalkRef.current.setColorAt(i, color);
      }
      stalkRef.current.instanceMatrix.needsUpdate = true;
      if (stalkRef.current.instanceColor) stalkRef.current.instanceColor.needsUpdate = true;
    }

    // Helper for organic wildflower clusters
    const generateFlowerClusters = (clusterCount: number, totalFlowers: number, minR = 3.5, maxR = 48) => {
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
        const scatterR = Math.pow(rng(), 0.65) * 4.8;
        pts.push({
          x: cx + Math.cos(scatterAng) * scatterR,
          z: cz + Math.sin(scatterAng) * scatterR,
          scale: 1.25 + rng() * 0.85,
          yaw: rng() * Math.PI * 2,
        });
      }
      return pts;
    };

    // 3. Oxeye Daisies
    const daisies = generateFlowerClusters(24, DAISY_COUNT, 3.5, 48);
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
    const buttercups = generateFlowerClusters(22, BUTTERCUP_COUNT, 3.5, 46);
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
    const clovers = generateFlowerClusters(20, CLOVER_COUNT, 3.5, 46);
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
        const x = (rng() - 0.5) * 84;
        const z = (rng() - 0.5) * 84;
        const s = 0.045 + rng() * 0.12;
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
        const x = (rng() - 0.5) * 80;
        const z = (rng() - 0.5) * 80;
        const s = 0.1 + rng() * 0.14;
        setTerrainAlignedMatrix(x, z, rng() * Math.PI * 2, s, 0.014, s * 0.55, 0.95, 0.015);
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
            sunPosition={[32, 22, 18]}
            turbidity={2.2}
            rayleigh={1.65}
            mieCoefficient={0.0035}
            mieDirectionalG={0.8}
          />
          <fog attach="fog" args={['#d4eafc', 75, 220]} />
        </>
      )}

      <group visible={!paused}>
      {/* Rolling Meadow Hills Terrain */}
      <mesh geometry={assets.terrainGeo} material={assets.terrainMat} receiveShadow />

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
          <hemisphereLight args={['#e0f2fe', '#769e38', 1.15]} />
          <directionalLight
            position={[28, 26, 16]}
            color="#fffbeb"
            intensity={2.1}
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
