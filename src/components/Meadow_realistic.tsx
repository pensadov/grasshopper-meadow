import React, { useMemo, useRef, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getTerrainHeight,
  getTerrainMeshHeight,
  getTerrainNormal,
  WORLD_TERRAIN_SIZE,
  TERRAIN_SEGMENTS,
  getPondNormalizedDist,
  isInsidePond,
  getDistanceToFootpath,
  getAlpineLakeShoreX,
  isInsideAlpineLake,
  isOnWoodStructure,
  ALPINE_LAKE_WATER_Y,
  isInsideDarkForest,
  isInsideWaterfallPool,
  getDarkForestCanopyFactor,
  getWaterfallPoolNormDist,
  WATERFALL_Z,
  FROZEN_LAKE_ICE_Y,
  getSnowFactor,
  getDistanceToSnowTrail,
  getFrozenLakeNormDist,
  isInsideFrozenLake,
} from './terrainUtils';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';
import { MeadowSky } from './MeadowSky';
import {
  mulberry32,
  createMeadowTextures,
  createMeadowEnvTexture,
  createGrassBladeGeometry,
  createSeedStalkGeometry,
  createFlowerGeometries,
  createSculptedRockGeometry,
  createFernClusterGeometry,
  createBroadleafTreeGeometries,
  createConiferTreeGeometries,
  createLeafClusterTexture,
  createContactShadowTexture,
  generateMeadowTrees,
  applyMeadowWind,
  applyAntiTileTerrain,
  MeadowWindUniforms,
} from './meadowRealisticAssets';

interface MeadowRealisticProps {
  shadeSpots?: { pos: number[]; radius: number; type: string }[];
  paused?: boolean;
  playerFocusRef?: React.MutableRefObject<THREE.Vector3>;
  playerPosRef?: React.MutableRefObject<THREE.Vector3>;
  bugPositionsRef?: React.MutableRefObject<Map<number, THREE.Vector3>>;
  timeOfDay?: TimeOfDay;
}

const GRASS_COUNT = IS_MOBILE_DEVICE ? 2600 : 6800;
const STALK_COUNT = IS_MOBILE_DEVICE ? 180 : 380;
const DAISY_COUNT = IS_MOBILE_DEVICE ? 75 : 155;
const BUTTERCUP_COUNT = IS_MOBILE_DEVICE ? 75 : 150;
const CLOVER_COUNT = IS_MOBILE_DEVICE ? 65 : 135;
const PEBBLE_COUNT = IS_MOBILE_DEVICE ? 55 : 100;
const LEAF_COUNT = IS_MOBILE_DEVICE ? 35 : 70;
const TREE_COUNT = IS_MOBILE_DEVICE ? 44 : 96;

// Toroidal streaming patch centered around the player so every hill and valley stays lush
const FOLIAGE_PATCH_SIZE = 204;
const FOLIAGE_HALF_PATCH = FOLIAGE_PATCH_SIZE * 0.5;
const DETAIL_PATCH_SIZE = 152;
const DETAIL_HALF_PATCH = DETAIL_PATCH_SIZE * 0.5;

const UP_VEC = new THREE.Vector3(0, 1, 0);
const FOREST_HEMI_SKY = new THREE.Color('#3b5954');
const FOREST_HEMI_GROUND = new THREE.Color('#141f18');
const FOREST_FOG_COLOR = new THREE.Color('#182422');
const SNOW_HEMI_SKY = new THREE.Color('#cde6ff');
const SNOW_HEMI_GROUND = new THREE.Color('#8da9c4');
const SNOW_FOG_COLOR = new THREE.Color('#d6e7f7');
const SNOW_FOG_DUSK = new THREE.Color('#5e7699');
const _tmpLightColor = new THREE.Color();

const CONTACT_SHADOW_OPACITY: Record<TimeOfDay, number> = {
  morning: 0.56,
  afternoon: 0.62,
  golden: 0.5,
  dusk: 0.36,
};

interface StreamingLayerData {
  count: number;
  patchSize: number;
  halfPatch: number;
  x: Float32Array;
  z: Float32Array;
  yaw: Float32Array;
  sx: Float32Array;
  sy: Float32Array;
  sz: Float32Array;
  slopeBlend: Float32Array;
  yOffset: Float32Array;
}

function createLayerData(count: number, patchSize: number): StreamingLayerData {
  return {
    count,
    patchSize,
    halfPatch: patchSize * 0.5,
    x: new Float32Array(count),
    z: new Float32Array(count),
    yaw: new Float32Array(count),
    sx: new Float32Array(count),
    sy: new Float32Array(count),
    sz: new Float32Array(count),
    slopeBlend: new Float32Array(count),
    yOffset: new Float32Array(count),
  };
}

export const MeadowRealistic: React.FC<MeadowRealisticProps> = React.memo(
  ({
    shadeSpots = [],
    paused = false,
    playerFocusRef,
    playerPosRef,
    bugPositionsRef,
    timeOfDay = 'golden',
  }) => {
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

    const broadleafTrunkRef = useRef<THREE.InstancedMesh>(null);
    const broadleafFoliageRef = useRef<THREE.InstancedMesh>(null);
    const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);
    const coniferFoliageRef = useRef<THREE.InstancedMesh>(null);
    const contactShadowRef = useRef<THREE.InstancedMesh>(null);

    const sunLightRef = useRef<THREE.DirectionalLight>(null);
    const hemiLightRef = useRef<THREE.HemisphereLight>(null);
    const fogRef = useRef<THREE.Fog>(null);
    const sunTargetObj = useMemo(() => new THREE.Object3D(), []);
    const lastStreamCenterRef = useRef({ x: 0, z: 0 });
    const lastLightCenterRef = useRef({ x: 0, z: 0 });
    const currentSunOffsetRef = useRef(new THREE.Vector3(...TIME_OF_DAY_PRESETS[timeOfDay].sunOffset));
    const bugLandingStateRef = useRef<Map<number, { wasAirborne: boolean; boost: number }>>(new Map());

    const lightTargets = useMemo(() => {
      const p = TIME_OF_DAY_PRESETS[timeOfDay];
      return {
        sunOffset: new THREE.Vector3(...p.sunOffset),
        sunColor: new THREE.Color(p.sunColor),
        sunIntensity: p.sunIntensity,
        hemiSky: new THREE.Color(p.hemiSky),
        hemiGround: new THREE.Color(p.hemiGround),
        hemiIntensity: p.hemiIntensity,
        fogColor: new THREE.Color(p.fogColor),
        contactShadowOpacity: CONTACT_SHADOW_OPACITY[timeOfDay],
      };
    }, [timeOfDay]);

    // Reusable scratch objects for zero-GC streaming updates
    const scratch = useMemo(
      () => ({
        matrix: new THREE.Matrix4(),
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        slopeQuat: new THREE.Quaternion(),
        yawQuat: new THREE.Quaternion(),
        scl: new THREE.Vector3(),
        normal: new THREE.Vector3(),
      }),
      []
    );

    const layersRef = useRef<{
      grass: StreamingLayerData;
      stalk: StreamingLayerData;
      daisy: StreamingLayerData;
      buttercup: StreamingLayerData;
      clover: StreamingLayerData;
      pebble: StreamingLayerData;
      leaf: StreamingLayerData;
    } | null>(null);

    // Shared wind time, player focus/footstep position, and nearest grasshopper parting spots
    const windUniforms = useMemo<MeadowWindUniforms>(
      () => ({
        uTime: { value: 0 },
        uFocus: { value: new THREE.Vector2(0, 0) },
        uPlayerPos: { value: new THREE.Vector3(9999, 0, 9999) },
        uBugSpots: {
          value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -100, 0, 1.0)),
        },
      }),
      []
    );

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

    // Build procedural textures, expansive rolling-hills terrain, geometries, and wind-animated materials
    const assets = useMemo(() => {
      const textures = createMeadowTextures(IS_MOBILE_DEVICE);
      const texRepeat = Math.round((WORLD_TERRAIN_SIZE / 280) * 22);
      textures.groundColor.repeat.set(texRepeat, texRepeat);
      textures.groundBump.repeat.set(texRepeat, texRepeat);

      // Expansive rolling hills terrain mesh (760x760)
      const terrainGeo = new THREE.PlaneGeometry(
        WORLD_TERRAIN_SIZE,
        WORLD_TERRAIN_SIZE,
        TERRAIN_SEGMENTS,
        TERRAIN_SEGMENTS
      );
      terrainGeo.rotateX(-Math.PI / 2);
      const tPos = terrainGeo.attributes.position;
      const tColors = new Float32Array(tPos.count * 3);

      const valleyCol = new THREE.Color('#b4cc90');
      const meadowCol = new THREE.Color('#dce9c4');
      const crestCol = new THREE.Color('#f4eed2');
      const warmPatchCol = new THREE.Color('#e6e2b4');
      const shoreSandCol = new THREE.Color('#c2b287');
      const pondBedCol = new THREE.Color('#74775a');
      const alpineBluffCol = new THREE.Color('#96aa82');
      const alpineGravelCol = new THREE.Color('#a6aba3');
      const alpineWetStoneCol = new THREE.Color('#64726e');
      const alpineLakeBedCol = new THREE.Color('#394b4d');
      const darkForestCol = new THREE.Color('#5a644e');
      const grottoPoolCol = new THREE.Color('#8cb5a3');
      const snowCrestCol = new THREE.Color('#f4f9ff');
      const snowHollowCol = new THREE.Color('#d2e4f6');
      const frozenBedCol = new THREE.Color('#305066');
      const tmpCol = new THREE.Color();

      for (let i = 0; i < tPos.count; i++) {
        const x = tPos.getX(i);
        const z = tPos.getZ(i);
        const y = getTerrainHeight(x, z);
        tPos.setY(i, y);

        const heightNorm = THREE.MathUtils.clamp((y + 2.0) / 10.5, 0, 1);
        if (heightNorm < 0.45) {
          tmpCol.lerpColors(valleyCol, meadowCol, heightNorm / 0.45);
        } else {
          tmpCol.lerpColors(meadowCol, crestCol, (heightNorm - 0.45) / 0.55);
        }
        // Broad sunlit meadow warmth drifts across all hills and valleys
        const drift =
          0.5 +
          0.28 * Math.sin(x * 0.032 + 0.7) * Math.cos(z * 0.028 - 0.5) +
          0.22 * Math.sin((x - z) * 0.022 + 1.4);
        if (drift > 0.52) {
          tmpCol.lerp(warmPatchCol, THREE.MathUtils.clamp((drift - 0.52) * 0.9, 0, 0.35));
        }

        // Warm sandy shore & pebbly bed around the Valley Pond
        const pondNorm = getPondNormalizedDist(x, z);
        if (pondNorm < 1.32) {
          const shoreBlend = 1 - THREE.MathUtils.smoothstep(pondNorm, 0.92, 1.32);
          tmpCol.lerp(shoreSandCol, shoreBlend * 0.72);
          if (pondNorm < 1.0) {
            const bedBlend = 1 - THREE.MathUtils.smoothstep(pondNorm, 0.2, 0.98);
            tmpCol.lerp(pondBedCol, bedBlend * 0.8);
          }
        }

        // Cool mossy alpine bluff, pale river-stone pebble beach, and dark lakebed at the Alpine Lake
        if (x < -252) {
          const shoreX = getAlpineLakeShoreX(z);
          const distFromWater = x - shoreX;
          const bluffTint = THREE.MathUtils.smoothstep(-x, 255, 294) * (1 - THREE.MathUtils.smoothstep(Math.abs(z + 40), 135, 195));
          tmpCol.lerp(alpineBluffCol, bluffTint * 0.55);

          if (distFromWater < 22) {
            const beachBlend = 1 - THREE.MathUtils.smoothstep(distFromWater, 8, 22);
            tmpCol.lerp(alpineGravelCol, beachBlend * 0.88);
            if (distFromWater < 4.5) {
              const wetBlend = 1 - THREE.MathUtils.smoothstep(distFromWater, -2.5, 4.5);
              tmpCol.lerp(alpineWetStoneCol, wetBlend * 0.82);
            }
            if (y < ALPINE_LAKE_WATER_Y - 0.4) {
              const deepBlend = THREE.MathUtils.smoothstep(ALPINE_LAKE_WATER_Y - y, 0.4, 5.5);
              tmpCol.lerp(alpineLakeBedCol, deepBlend * 0.92);
            }
          }
        }

        // Dark mossy woodland humus & sunlit turquoise waterfall pool bed on the eastern trail
        if (x > 236 && Math.abs(z - WATERFALL_Z) < 112) {
          const eastTint =
            THREE.MathUtils.smoothstep(x, 238, 260) *
            (1 - THREE.MathUtils.smoothstep(Math.abs(z - WATERFALL_Z), 68, 110));
          tmpCol.lerp(darkForestCol, eastTint * 0.76);
          const wNorm = getWaterfallPoolNormDist(x, z);
          if (wNorm < 1.25) {
            const poolTint = 1 - THREE.MathUtils.smoothstep(wNorm, 0.65, 1.25);
            tmpCol.lerp(grottoPoolCol, poolTint * 0.72);
          }
        }

        // Crisp luminous winter snow & submerged glacial lakebed in the northern Snowy Highlands
        if (x > 120 && z < -64) {
          const snowF = getSnowFactor(x, z);
          if (snowF > 0.001) {
            const crestRatio = THREE.MathUtils.clamp((y - 7.2) / 14.0, 0, 1);
            const snowTone = snowHollowCol.clone().lerp(snowCrestCol, 0.42 + 0.58 * crestRatio);
            tmpCol.lerp(snowTone, snowF * 0.96);
            const fNorm = getFrozenLakeNormDist(x, z);
            if (fNorm < 1.06 && y < FROZEN_LAKE_ICE_Y - 0.05) {
              const bedMask = 1 - THREE.MathUtils.smoothstep(fNorm, 0.65, 1.06);
              tmpCol.lerp(frozenBedCol, bedMask * 0.85);
            }
          }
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
      // Share 4 varied sculpted rock geometries across all rock shade spots for efficiency
      const shadeRockVariants = [0, 1, 2, 3].map((idx) =>
        createSculptedRockGeometry(101 + idx * 37, 1, 2)
      );

      // Wind-animated PBR materials with smooth circular distance tapering around the player
      const attachWind = (
        mat: THREE.MeshStandardMaterial,
        strength: number,
        key: string,
        fadeEnd: number,
        enableInteract = false
      ) => {
        applyMeadowWind(mat, windUniforms, strength, key, fadeEnd, enableInteract);
      };

      const foliageFadeEnd = FOLIAGE_HALF_PATCH - 4;
      const detailFadeEnd = DETAIL_HALF_PATCH - 4;

      const grassMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.02,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      attachWind(grassMat, 0.11, 'blade', foliageFadeEnd, true);

      const stalkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.76,
        metalness: 0.02,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      attachWind(stalkMat, 0.16, 'stalk', foliageFadeEnd, true);

      const flowerStemMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.8,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      attachWind(flowerStemMat, 0.12, 'fstem', detailFadeEnd, true);

      const daisyPetalMat = new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        roughness: 0.62,
        metalness: 0.02,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      attachWind(daisyPetalMat, 0.12, 'dpetal', detailFadeEnd, true);

      const daisyCenterMat = new THREE.MeshStandardMaterial({
        color: '#eab308',
        roughness: 0.88,
        envMapIntensity: 0,
      });
      attachWind(daisyCenterMat, 0.12, 'dcenter', detailFadeEnd, true);

      const buttercupMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.36,
        metalness: 0.04,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      attachWind(buttercupMat, 0.12, 'buttercup', detailFadeEnd, true);

      const cloverHeadMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        envMapIntensity: 0,
      });
      attachWind(cloverHeadMat, 0.12, 'clover', detailFadeEnd, true);

      const broadleafTree = createBroadleafTreeGeometries();
      const coniferTree = createConiferTreeGeometries();
      const leafClusterTex = createLeafClusterTexture();

      const treeTrunkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0,
      });

      const broadleafFoliageMat = new THREE.MeshStandardMaterial({
        map: leafClusterTex,
        alphaTest: 0.44,
        side: THREE.DoubleSide,
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.01,
        envMapIntensity: 0,
      });
      attachWind(broadleafFoliageMat, 0.045, 'broadleaf', 0, false);

      const coniferFoliageMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.01,
        envMapIntensity: 0,
      });
      attachWind(coniferFoliageMat, 0.035, 'conifer', 0, false);

      const contactShadowTex = createContactShadowTexture();
      const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
      contactShadowGeo.rotateX(-Math.PI / 2);
      const contactShadowMat = new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: CONTACT_SHADOW_OPACITY.golden,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        fog: true,
      });

      return {
        textures,
        terrainGeo,
        terrainMat,
        grassGeo,
        stalkGeo,
        flowers,
        pebbleGeo,
        fernGeo,
        shadeRockVariants,
        broadleafTree,
        coniferTree,
        treeTrunkMat,
        broadleafFoliageMat,
        coniferFoliageMat,
        contactShadowGeo,
        contactShadowMat,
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
          shadeRockVariants.forEach((r) => r.dispose());
          broadleafTree.dispose();
          coniferTree.dispose();
          leafClusterTex.dispose();
          treeTrunkMat.dispose();
          broadleafFoliageMat.dispose();
          coniferFoliageMat.dispose();
          contactShadowTex.dispose();
          contactShadowGeo.dispose();
          contactShadowMat.dispose();
          grassMat.dispose();
          stalkMat.dispose();
          flowerStemMat.dispose();
          daisyPetalMat.dispose();
          daisyCenterMat.dispose();
          buttercupMat.dispose();
          cloverHeadMat.dispose();
        },
      };
    }, [windUniforms]);

    useEffect(() => {
      return () => {
        assets.dispose();
      };
    }, [assets]);

    const treeGroups = useMemo(() => {
      const all = generateMeadowTrees(shadeSpots, TREE_COUNT);
      return {
        broadleaf: all.filter((t) => t.species === 'broadleaf'),
        conifer: all.filter((t) => t.species === 'conifer'),
      };
    }, [shadeSpots]);

    // Populate instanced broadleaf and conifer tree transforms grounded to the rolling hills
    useEffect(() => {
      const matrix = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const euler = new THREE.Euler();
      const scl = new THREE.Vector3();
      const tintColor = new THREE.Color();

      const populateSpecies = (
        list: typeof treeGroups.broadleaf,
        trunkMesh: THREE.InstancedMesh | null,
        foliageMesh: THREE.InstancedMesh | null
      ) => {
        if (!trunkMesh || !foliageMesh) return;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const y = getTerrainMeshHeight(t.x, t.z) - 0.18;
          pos.set(t.x, y, t.z);
          euler.set(t.leanX, t.rotY, t.leanZ);
          quat.setFromEuler(euler);
          scl.set(t.scale, t.scale * (0.94 + (i % 5) * 0.03), t.scale);
          matrix.compose(pos, quat, scl);
          trunkMesh.setMatrixAt(i, matrix);
          foliageMesh.setMatrixAt(i, matrix);
          foliageMesh.setColorAt(i, tintColor.set(t.tint));
        }
        trunkMesh.instanceMatrix.needsUpdate = true;
        foliageMesh.instanceMatrix.needsUpdate = true;
        if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
      };

      populateSpecies(treeGroups.broadleaf, broadleafTrunkRef.current, broadleafFoliageRef.current);
      populateSpecies(treeGroups.conifer, coniferTrunkRef.current, coniferFoliageRef.current);
    }, [treeGroups]);

    const contactShadowCount =
      treeGroups.broadleaf.length * 2 + treeGroups.conifer.length * 2 + shadeSpots.length;

    // Populate soft terrain-aligned ambient occlusion ground shadows under trees, boulders, and ferns
    useEffect(() => {
      const mesh = contactShadowRef.current;
      if (!mesh || contactShadowCount === 0) return;

      const matrix = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const slopeQuat = new THREE.Quaternion();
      const yawQuat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      const normal = new THREE.Vector3();
      let idx = 0;

      const placeShadow = (x: number, z: number, diameterX: number, diameterZ: number, yaw: number, lift: number) => {
        const y = getTerrainMeshHeight(x, z) + lift;
        getTerrainNormal(x, z, normal);
        slopeQuat.setFromUnitVectors(UP_VEC, normal);
        yawQuat.setFromAxisAngle(UP_VEC, yaw);
        quat.copy(slopeQuat).multiply(yawQuat);
        pos.set(x, y, z);
        scl.set(diameterX, 1, diameterZ);
        matrix.compose(pos, quat, scl);
        mesh.setMatrixAt(idx++, matrix);
      };

      // Broadleaf oaks: wide dappled canopy AO + tight trunk-root contact shadow
      for (const t of treeGroups.broadleaf) {
        placeShadow(t.x, t.z, t.scale * 7.6, t.scale * 7.2, t.rotY, 0.065);
        placeShadow(t.x, t.z, t.scale * 2.4, t.scale * 2.4, t.rotY + 1.1, 0.045);
      }

      // Evergreen conifers: soft lower-bough AO + tight base shadow
      for (const t of treeGroups.conifer) {
        placeShadow(t.x, t.z, t.scale * 5.8, t.scale * 5.8, t.rotY, 0.06);
        placeShadow(t.x, t.z, t.scale * 2.0, t.scale * 2.0, t.rotY + 0.7, 0.042);
      }

      // Shade boulders & fern clusters
      for (let i = 0; i < shadeSpots.length; i++) {
        const spot = shadeSpots[i];
        const diameter = spot.type === 'rock' ? spot.radius * 1.48 : spot.radius * 1.38;
        placeShadow(spot.pos[0], spot.pos[2], diameter, diameter * 0.94, i * 1.37, 0.042);
      }

      mesh.instanceMatrix.needsUpdate = true;
    }, [treeGroups, shadeSpots, contactShadowCount]);

    const composeTerrainAlignedMatrix = (
      x: number,
      z: number,
      yaw: number,
      sx: number,
      sy: number,
      sz: number,
      slopeBlend: number,
      yOffset: number
    ) => {
      if (
        isInsidePond(x, z, 0.35) ||
        getDistanceToFootpath(x, z) < 2.1 ||
        getDistanceToSnowTrail(x, z) < 2.1 ||
        isInsideAlpineLake(x, z, 11.5) ||
        isOnWoodStructure(x, z, 2.0) ||
        isInsideDarkForest(x, z, 2.0) ||
        isInsideWaterfallPool(x, z, 2.5) ||
        isInsideFrozenLake(x, z, 2.5) ||
        getSnowFactor(x, z) > 0.28
      ) {
        scratch.pos.set(x, -50, z);
        scratch.quat.identity();
        scratch.scl.set(0, 0, 0);
        scratch.matrix.compose(scratch.pos, scratch.quat, scratch.scl);
        return;
      }
      const y = getTerrainMeshHeight(x, z) + yOffset;
      getTerrainNormal(x, z, scratch.normal);
      scratch.slopeQuat.setFromUnitVectors(UP_VEC, scratch.normal);
      scratch.quat.identity().slerp(scratch.slopeQuat, slopeBlend);
      scratch.yawQuat.setFromAxisAngle(UP_VEC, yaw);
      scratch.quat.multiply(scratch.yawQuat);
      scratch.pos.set(x, y, z);
      scratch.scl.set(sx, sy, sz);
      scratch.matrix.compose(scratch.pos, scratch.quat, scratch.scl);
    };

    // Populate initial streaming layers & natural color palettes once
    useEffect(() => {
      const rng = mulberry32(90210);
      const color = new THREE.Color();

      const grassLayer = createLayerData(GRASS_COUNT, FOLIAGE_PATCH_SIZE);
      const stalkLayer = createLayerData(STALK_COUNT, FOLIAGE_PATCH_SIZE);
      const daisyLayer = createLayerData(DAISY_COUNT, DETAIL_PATCH_SIZE);
      const buttercupLayer = createLayerData(BUTTERCUP_COUNT, DETAIL_PATCH_SIZE);
      const cloverLayer = createLayerData(CLOVER_COUNT, DETAIL_PATCH_SIZE);
      const pebbleLayer = createLayerData(PEBBLE_COUNT, DETAIL_PATCH_SIZE);
      const leafLayer = createLayerData(LEAF_COUNT, DETAIL_PATCH_SIZE);

      // 1. Real Grass Carpet (multi-blade tufts distributed across a seamless toroidal patch)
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
          const x = (rng() - 0.5) * FOLIAGE_PATCH_SIZE;
          const z = (rng() - 0.5) * FOLIAGE_PATCH_SIZE;

          // Organic patch noise to create natural clumps & gentle openings
          const patch =
            Math.sin(x * 0.22 + 0.5) * Math.cos(z * 0.19 - 0.4) +
            Math.sin((x - z) * 0.14) * 0.6;
          if (patch < -0.78 && rng() < 0.65) continue;

          const h = 0.34 + rng() * 0.42;
          const w = 1.2 + rng() * 0.95;
          const yaw = rng() * Math.PI * 2;

          grassLayer.x[placed] = x;
          grassLayer.z[placed] = z;
          grassLayer.yaw[placed] = yaw;
          grassLayer.sx[placed] = w;
          grassLayer.sy[placed] = h;
          grassLayer.sz[placed] = w;
          grassLayer.slopeBlend[placed] = 0.45;
          grassLayer.yOffset[placed] = -0.035;

          composeTerrainAlignedMatrix(x, z, yaw, w, h, w, 0.45, -0.035);
          grassRef.current.setMatrixAt(placed, scratch.matrix);

          const pick = grassPalette[Math.floor(rng() * grassPalette.length)];
          color.set(pick);
          const lumJitter = 0.88 + rng() * 0.24;
          color.multiplyScalar(lumJitter);
          grassRef.current.setColorAt(placed, color);
          placed++;
        }
        grassLayer.count = placed;
        grassRef.current.count = placed;
        grassRef.current.instanceMatrix.needsUpdate = true;
        if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
      }

      // 2. Tall Meadow Seed-Head / Foxtail Stalks
      if (stalkRef.current) {
        for (let i = 0; i < STALK_COUNT; i++) {
          const x = (rng() - 0.5) * FOLIAGE_PATCH_SIZE;
          const z = (rng() - 0.5) * FOLIAGE_PATCH_SIZE;
          const h = 0.72 + rng() * 0.55;
          const w = 1.25 + rng() * 0.6;
          const yaw = rng() * Math.PI * 2;

          stalkLayer.x[i] = x;
          stalkLayer.z[i] = z;
          stalkLayer.yaw[i] = yaw;
          stalkLayer.sx[i] = w;
          stalkLayer.sy[i] = h;
          stalkLayer.sz[i] = w;
          stalkLayer.slopeBlend[i] = 0.25;
          stalkLayer.yOffset[i] = -0.04;

          composeTerrainAlignedMatrix(x, z, yaw, w, h, w, 0.25, -0.04);
          stalkRef.current.setMatrixAt(i, scratch.matrix);
          color.set('#ffffff').multiplyScalar(0.9 + rng() * 0.18);
          stalkRef.current.setColorAt(i, color);
        }
        stalkRef.current.instanceMatrix.needsUpdate = true;
        if (stalkRef.current.instanceColor) stalkRef.current.instanceColor.needsUpdate = true;
      }

      // Helper for organic wildflower clusters inside the toroidal detail patch
      const generateFlowerClusters = (clusterCount: number, totalFlowers: number) => {
        const centers: [number, number][] = [];
        for (let c = 0; c < clusterCount; c++) {
          centers.push([
            (rng() - 0.5) * (DETAIL_PATCH_SIZE - 8),
            (rng() - 0.5) * (DETAIL_PATCH_SIZE - 8),
          ]);
        }
        const pts: { x: number; z: number; scale: number; yaw: number }[] = [];
        for (let i = 0; i < totalFlowers; i++) {
          const [cx, cz] = centers[i % clusterCount];
          const scatterAng = rng() * Math.PI * 2;
          const scatterR = Math.pow(rng(), 0.65) * 5.2;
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
      const daisies = generateFlowerClusters(26, DAISY_COUNT);
      if (daisyFoliageRef.current && daisyPetalRef.current && daisyCenterRef.current) {
        daisies.forEach((f, i) => {
          daisyLayer.x[i] = f.x;
          daisyLayer.z[i] = f.z;
          daisyLayer.yaw[i] = f.yaw;
          daisyLayer.sx[i] = f.scale;
          daisyLayer.sy[i] = f.scale;
          daisyLayer.sz[i] = f.scale;
          daisyLayer.slopeBlend[i] = 0.35;
          daisyLayer.yOffset[i] = -0.04;

          composeTerrainAlignedMatrix(f.x, f.z, f.yaw, f.scale, f.scale, f.scale, 0.35, -0.04);
          daisyFoliageRef.current!.setMatrixAt(i, scratch.matrix);
          daisyPetalRef.current!.setMatrixAt(i, scratch.matrix);
          daisyCenterRef.current!.setMatrixAt(i, scratch.matrix);
          daisyPetalRef.current!.setColorAt(i, color.set(rng() > 0.2 ? '#ffffff' : '#fef9c3'));
        });
        daisyFoliageRef.current.instanceMatrix.needsUpdate = true;
        daisyPetalRef.current.instanceMatrix.needsUpdate = true;
        daisyCenterRef.current.instanceMatrix.needsUpdate = true;
        if (daisyPetalRef.current.instanceColor) daisyPetalRef.current.instanceColor.needsUpdate = true;
      }

      // 4. Golden Buttercups
      const buttercups = generateFlowerClusters(24, BUTTERCUP_COUNT);
      if (buttercupFoliageRef.current && buttercupBlossomRef.current) {
        buttercups.forEach((f, i) => {
          buttercupLayer.x[i] = f.x;
          buttercupLayer.z[i] = f.z;
          buttercupLayer.yaw[i] = f.yaw;
          buttercupLayer.sx[i] = f.scale;
          buttercupLayer.sy[i] = f.scale;
          buttercupLayer.sz[i] = f.scale;
          buttercupLayer.slopeBlend[i] = 0.35;
          buttercupLayer.yOffset[i] = -0.04;

          composeTerrainAlignedMatrix(f.x, f.z, f.yaw, f.scale, f.scale, f.scale, 0.35, -0.04);
          buttercupFoliageRef.current!.setMatrixAt(i, scratch.matrix);
          buttercupBlossomRef.current!.setMatrixAt(i, scratch.matrix);
        });
        buttercupFoliageRef.current.instanceMatrix.needsUpdate = true;
        buttercupBlossomRef.current.instanceMatrix.needsUpdate = true;
      }

      // 5. Wild Red/Violet Clover
      const clovers = generateFlowerClusters(22, CLOVER_COUNT);
      if (cloverFoliageRef.current && cloverHeadRef.current) {
        const cloverTints = ['#f472b6', '#e879f9', '#d946ef', '#fb7185'];
        clovers.forEach((f, i) => {
          cloverLayer.x[i] = f.x;
          cloverLayer.z[i] = f.z;
          cloverLayer.yaw[i] = f.yaw;
          cloverLayer.sx[i] = f.scale;
          cloverLayer.sy[i] = f.scale;
          cloverLayer.sz[i] = f.scale;
          cloverLayer.slopeBlend[i] = 0.38;
          cloverLayer.yOffset[i] = -0.04;

          composeTerrainAlignedMatrix(f.x, f.z, f.yaw, f.scale, f.scale, f.scale, 0.38, -0.04);
          cloverFoliageRef.current!.setMatrixAt(i, scratch.matrix);
          cloverHeadRef.current!.setMatrixAt(i, scratch.matrix);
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
          const x = (rng() - 0.5) * DETAIL_PATCH_SIZE;
          const z = (rng() - 0.5) * DETAIL_PATCH_SIZE;
          const s = 0.045 + rng() * 0.12;
          const sx = s * (0.9 + rng() * 0.4);
          const sy = s * 0.65;
          const sz = s * (0.9 + rng() * 0.4);
          const yaw = rng() * Math.PI * 2;

          pebbleLayer.x[i] = x;
          pebbleLayer.z[i] = z;
          pebbleLayer.yaw[i] = yaw;
          pebbleLayer.sx[i] = sx;
          pebbleLayer.sy[i] = sy;
          pebbleLayer.sz[i] = sz;
          pebbleLayer.slopeBlend[i] = 0.85;
          pebbleLayer.yOffset[i] = s * 0.08;

          composeTerrainAlignedMatrix(x, z, yaw, sx, sy, sz, 0.85, s * 0.08);
          pebbleRef.current.setMatrixAt(i, scratch.matrix);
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
          const x = (rng() - 0.5) * DETAIL_PATCH_SIZE;
          const z = (rng() - 0.5) * DETAIL_PATCH_SIZE;
          const s = 0.1 + rng() * 0.14;
          const yaw = rng() * Math.PI * 2;

          leafLayer.x[i] = x;
          leafLayer.z[i] = z;
          leafLayer.yaw[i] = yaw;
          leafLayer.sx[i] = s;
          leafLayer.sy[i] = 0.014;
          leafLayer.sz[i] = s * 0.55;
          leafLayer.slopeBlend[i] = 0.95;
          leafLayer.yOffset[i] = 0.008;

          composeTerrainAlignedMatrix(x, z, yaw, s, 0.014, s * 0.55, 0.95, 0.008);
          leafRef.current.setMatrixAt(i, scratch.matrix);
          leafRef.current.setColorAt(
            i,
            color.set(leafColors[Math.floor(rng() * leafColors.length)])
          );
        }
        leafRef.current.instanceMatrix.needsUpdate = true;
        if (leafRef.current.instanceColor) leafRef.current.instanceColor.needsUpdate = true;
      }

      layersRef.current = {
        grass: grassLayer,
        stalk: stalkLayer,
        daisy: daisyLayer,
        buttercup: buttercupLayer,
        clover: cloverLayer,
        pebble: pebbleLayer,
        leaf: leafLayer,
      };
      lastStreamCenterRef.current = { x: 0, z: 0 };
    }, [assets, scratch]);

    // Toroidally wrap only instances that fall behind the player's local patch
    const streamLayer = (
      layer: StreamingLayerData,
      cx: number,
      cz: number,
      meshes: (THREE.InstancedMesh | null)[]
    ) => {
      const minX = cx - layer.halfPatch;
      const maxX = cx + layer.halfPatch;
      const minZ = cz - layer.halfPatch;
      const maxZ = cz + layer.halfPatch;
      const size = layer.patchSize;
      let dirty = false;

      for (let i = 0; i < layer.count; i++) {
        let x = layer.x[i];
        let z = layer.z[i];
        let moved = false;

        if (x < minX) {
          x += Math.ceil((minX - x) / size) * size;
          moved = true;
        } else if (x > maxX) {
          x -= Math.ceil((x - maxX) / size) * size;
          moved = true;
        }

        if (z < minZ) {
          z += Math.ceil((minZ - z) / size) * size;
          moved = true;
        } else if (z > maxZ) {
          z -= Math.ceil((z - maxZ) / size) * size;
          moved = true;
        }

        if (moved) {
          layer.x[i] = x;
          layer.z[i] = z;
          composeTerrainAlignedMatrix(
            x,
            z,
            layer.yaw[i],
            layer.sx[i],
            layer.sy[i],
            layer.sz[i],
            layer.slopeBlend[i],
            layer.yOffset[i]
          );
          for (let m = 0; m < meshes.length; m++) {
            const mesh = meshes[m];
            if (mesh) mesh.setMatrixAt(i, scratch.matrix);
          }
          dirty = true;
        }
      }

      if (dirty) {
        for (let m = 0; m < meshes.length; m++) {
          const mesh = meshes[m];
          if (mesh) mesh.instanceMatrix.needsUpdate = true;
        }
      }
    };

    // Animate gentle meadow breeze, grass parting, contact shadow transitions, & streaming foliage
    useFrame((state, delta) => {
      if (paused) return;
      windUniforms.uTime.value = state.clock.getElapsedTime();

      const dt = Math.min(delta, 0.1);

      if (!playerFocusRef) return;
      const px = playerFocusRef.current.x;
      const pz = playerFocusRef.current.z;
      windUniforms.uFocus.value.set(px, pz);

      if (playerPosRef) {
        windUniforms.uPlayerPos.value.copy(playerPosRef.current);
      } else {
        windUniforms.uPlayerPos.value.copy(playerFocusRef.current);
      }

      // Feed up to 6 nearest grounded/landing grasshoppers into grass parting uniforms
      const spots = windUniforms.uBugSpots.value;
      const bugMap = bugPositionsRef?.current;
      if (bugMap && bugMap.size > 0) {
        const landState = bugLandingStateRef.current;
        const playerX = windUniforms.uPlayerPos.value.x;
        const playerZ = windUniforms.uPlayerPos.value.z;

        // Track top 6 nearest grounded/landing bugs without allocating per frame
        const bestDistSq = [Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];
        const bestX = [0, 0, 0, 0, 0, 0];
        const bestZ = [0, 0, 0, 0, 0, 0];
        const bestStr = [0, 0, 0, 0, 0, 0];
        const bestRad = [1, 1, 1, 1, 1, 1];
        let count = 0;

        bugMap.forEach((pos, id) => {
          const bdx = pos.x - playerX;
          const bdz = pos.z - playerZ;
          const dSq = bdx * bdx + bdz * bdz;
          if (dSq > 676) return; // > 26 units from player: out of local detail view

          const groundY = getTerrainMeshHeight(pos.x, pos.z);
          const airHeight = pos.y - groundY;
          let st = landState.get(id);
          if (!st) {
            st = { wasAirborne: false, boost: 0 };
            landState.set(id, st);
          }

          if (airHeight > 0.18) {
            st.wasAirborne = true;
            st.boost = Math.max(0, st.boost - dt * 2.5);
            return;
          }

          if (st.wasAirborne) {
            st.wasAirborne = false;
            st.boost = 1.0; // Fresh landing bends nearby grass slightly wider and deeper
          } else if (st.boost > 0) {
            st.boost = Math.max(0, st.boost - dt * 1.35);
          }

          const strength = 0.55 + st.boost * 0.45;
          const radius = 0.92 + st.boost * 0.38;

          if (count < 6) {
            let insertAt = count;
            while (insertAt > 0 && dSq < bestDistSq[insertAt - 1]) {
              bestDistSq[insertAt] = bestDistSq[insertAt - 1];
              bestX[insertAt] = bestX[insertAt - 1];
              bestZ[insertAt] = bestZ[insertAt - 1];
              bestStr[insertAt] = bestStr[insertAt - 1];
              bestRad[insertAt] = bestRad[insertAt - 1];
              insertAt--;
            }
            bestDistSq[insertAt] = dSq;
            bestX[insertAt] = pos.x;
            bestZ[insertAt] = pos.z;
            bestStr[insertAt] = strength;
            bestRad[insertAt] = radius;
            count++;
          } else if (dSq < bestDistSq[5]) {
            let insertAt = 5;
            while (insertAt > 0 && dSq < bestDistSq[insertAt - 1]) {
              bestDistSq[insertAt] = bestDistSq[insertAt - 1];
              bestX[insertAt] = bestX[insertAt - 1];
              bestZ[insertAt] = bestZ[insertAt - 1];
              bestStr[insertAt] = bestStr[insertAt - 1];
              bestRad[insertAt] = bestRad[insertAt - 1];
              insertAt--;
            }
            bestDistSq[insertAt] = dSq;
            bestX[insertAt] = pos.x;
            bestZ[insertAt] = pos.z;
            bestStr[insertAt] = strength;
            bestRad[insertAt] = radius;
          }
        });

        for (let i = 0; i < 6; i++) {
          if (i < count) {
            spots[i].set(bestX[i], bestZ[i], bestStr[i], bestRad[i]);
          } else {
            spots[i].set(0, -100, 0, 1.0);
          }
        }
      } else {
        for (let i = 0; i < 6; i++) {
          spots[i].set(0, -100, 0, 1.0);
        }
      }

      // Wrap foliage layers whenever player walks > 6 units from previous center
      const dx = px - lastStreamCenterRef.current.x;
      const dz = pz - lastStreamCenterRef.current.z;
      if (layersRef.current && dx * dx + dz * dz > 36) {
        lastStreamCenterRef.current.x = px;
        lastStreamCenterRef.current.z = pz;
        const l = layersRef.current;
        streamLayer(l.grass, px, pz, [grassRef.current]);
        streamLayer(l.stalk, px, pz, [stalkRef.current]);
        streamLayer(l.daisy, px, pz, [
          daisyFoliageRef.current,
          daisyPetalRef.current,
          daisyCenterRef.current,
        ]);
        streamLayer(l.buttercup, px, pz, [
          buttercupFoliageRef.current,
          buttercupBlossomRef.current,
        ]);
        streamLayer(l.clover, px, pz, [cloverFoliageRef.current, cloverHeadRef.current]);
        streamLayer(l.pebble, px, pz, [pebbleRef.current]);
        streamLayer(l.leaf, px, pz, [leafRef.current]);
      }

      // Smoothly transition sun angle, light colors, contact shadows, and fog for time of day
      // + dynamic eerie twilight mood inside the Dark Forest + crisp cool winter air in Snowy Highlands
      const playerWorldX = playerPosRef ? playerPosRef.current.x : px;
      const playerWorldZ = playerPosRef ? playerPosRef.current.z : pz;
      const forestGloom = getDarkForestCanopyFactor(playerWorldX, playerWorldZ);
      const snowPresence = getSnowFactor(playerWorldX, playerWorldZ) * (1 - forestGloom);
      const blend = 1 - Math.exp(-3.2 * dt);
      currentSunOffsetRef.current.lerp(lightTargets.sunOffset, blend);
      assets.contactShadowMat.opacity = THREE.MathUtils.lerp(
        assets.contactShadowMat.opacity,
        lightTargets.contactShadowOpacity,
        blend
      );

      if (hemiLightRef.current) {
        const targetHemiIntensity =
          lightTargets.hemiIntensity *
          THREE.MathUtils.lerp(1.0, 0.56, forestGloom) *
          THREE.MathUtils.lerp(1.0, 1.12, snowPresence);
        _tmpLightColor
          .copy(lightTargets.hemiSky)
          .lerp(FOREST_HEMI_SKY, forestGloom * 0.85)
          .lerp(SNOW_HEMI_SKY, snowPresence * 0.42);
        hemiLightRef.current.color.lerp(_tmpLightColor, blend);
        _tmpLightColor
          .copy(lightTargets.hemiGround)
          .lerp(FOREST_HEMI_GROUND, forestGloom * 0.88)
          .lerp(SNOW_HEMI_GROUND, snowPresence * 0.58);
        hemiLightRef.current.groundColor.lerp(_tmpLightColor, blend);
        hemiLightRef.current.intensity = THREE.MathUtils.lerp(
          hemiLightRef.current.intensity,
          targetHemiIntensity,
          blend
        );
      }
      if (fogRef.current) {
        const winterFogTarget = timeOfDay === 'dusk' ? SNOW_FOG_DUSK : SNOW_FOG_COLOR;
        _tmpLightColor
          .copy(lightTargets.fogColor)
          .lerp(FOREST_FOG_COLOR, forestGloom * 0.92)
          .lerp(winterFogTarget, snowPresence * 0.48);
        const baseFogNear = THREE.MathUtils.lerp(240, 180, snowPresence);
        const baseFogFar = THREE.MathUtils.lerp(1200, 780, snowPresence);
        const targetFogNear = THREE.MathUtils.lerp(baseFogNear, 14, forestGloom);
        const targetFogFar = THREE.MathUtils.lerp(baseFogFar, 84, forestGloom);
        fogRef.current.color.lerp(_tmpLightColor, blend);
        fogRef.current.near = THREE.MathUtils.lerp(fogRef.current.near, targetFogNear, blend);
        fogRef.current.far = THREE.MathUtils.lerp(fogRef.current.far, targetFogFar, blend);
      }

      // Keep directional sun shadow frustum centered near player across hills, Alpine Lake, and Frozen Lake
      if (sunLightRef.current) {
        const targetSunIntensity = lightTargets.sunIntensity * THREE.MathUtils.lerp(1.0, 0.24, forestGloom);
        sunLightRef.current.color.lerp(lightTargets.sunColor, blend);
        sunLightRef.current.intensity = THREE.MathUtils.lerp(
          sunLightRef.current.intensity,
          targetSunIntensity,
          blend
        );

        const ldx = playerWorldX - lastLightCenterRef.current.x;
        const ldz = playerWorldZ - lastLightCenterRef.current.z;
        if (ldx * ldx + ldz * ldz > 16) {
          lastLightCenterRef.current.x = Math.round(playerWorldX / 4) * 4;
          lastLightCenterRef.current.z = Math.round(playerWorldZ / 4) * 4;
        }
        const sx = lastLightCenterRef.current.x;
        const sz = lastLightCenterRef.current.z;
        const sy = Math.max(
          getTerrainHeight(sx, sz),
          isInsideAlpineLake(sx, sz, 4) ? ALPINE_LAKE_WATER_Y : -999,
          isInsideFrozenLake(sx, sz, 4) ? FROZEN_LAKE_ICE_Y : -999
        );
        sunLightRef.current.position.set(
          sx + currentSunOffsetRef.current.x,
          sy + currentSunOffsetRef.current.y,
          sz + currentSunOffsetRef.current.z
        );
        sunTargetObj.position.set(sx, sy, sz);
        sunTargetObj.updateMatrixWorld();
      }
    });

    return (
      <>
        {!paused && (
          <>
            <MeadowSky paused={paused} timeOfDay={timeOfDay} />
            <fog ref={fogRef} attach="fog" args={[TIME_OF_DAY_PRESETS.golden.fogColor, 240, 1200]} />
          </>
        )}

        <group visible={!paused}>
          {/* Expansive Rolling Meadow Hills Terrain */}
          <mesh geometry={assets.terrainGeo} material={assets.terrainMat} receiveShadow />

          {/* Soft Ambient-Occlusion Ground Contact Shadows under Trees, Boulders & Ferns */}
          {contactShadowCount > 0 && (
            <instancedMesh
              ref={contactShadowRef}
              args={[assets.contactShadowGeo, assets.contactShadowMat, contactShadowCount]}
              frustumCulled={false}
              renderOrder={-1}
            />
          )}

          {/* Procedural Broadleaf Oaks & Evergreen Conifers across the Hills */}
          {treeGroups.broadleaf.length > 0 && (
            <>
              <instancedMesh
                ref={broadleafTrunkRef}
                args={[assets.broadleafTree.trunk, assets.treeTrunkMat, treeGroups.broadleaf.length]}
                castShadow={!IS_MOBILE_DEVICE}
                receiveShadow
                frustumCulled={false}
              />
              <instancedMesh
                ref={broadleafFoliageRef}
                args={[
                  assets.broadleafTree.foliage,
                  assets.broadleafFoliageMat,
                  treeGroups.broadleaf.length,
                ]}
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
                args={[assets.coniferTree.trunk, assets.treeTrunkMat, treeGroups.conifer.length]}
                castShadow={!IS_MOBILE_DEVICE}
                receiveShadow
                frustumCulled={false}
              />
              <instancedMesh
                ref={coniferFoliageRef}
                args={[
                  assets.coniferTree.foliage,
                  assets.coniferFoliageMat,
                  treeGroups.conifer.length,
                ]}
                castShadow={!IS_MOBILE_DEVICE}
                receiveShadow
                frustumCulled={false}
              />
            </>
          )}

          {/* Real Tapered Curved 5-Blade Grass Tufts */}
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

          {/* Realistic Shade Spots grounded across the hills & valleys */}
          {shadeSpots.map((spot, i) => {
            const y = getTerrainMeshHeight(spot.pos[0], spot.pos[2]);
            return (
              <group key={i} position={[spot.pos[0], y, spot.pos[2]]}>
                {spot.type === 'rock' ? (
                  <mesh
                    geometry={assets.shadeRockVariants[i % assets.shadeRockVariants.length]}
                    scale={spot.radius * 0.42}
                    position={[0, spot.radius * 0.14, 0]}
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
                    position={[0, -0.02, 0]}
                    castShadow
                    receiveShadow
                  >
                    <meshStandardMaterial
                      vertexColors
                      roughness={0.72}
                      envMapIntensity={0}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                )}
              </group>
            );
          })}
        </group>

        {/* Warm Golden-Afternoon Sky & Sun Lighting (follows player over hills) */}
        {!paused && (
          <>
            <primitive object={sunTargetObj} />
            <hemisphereLight ref={hemiLightRef} args={['#e0f2fe', '#769e38', 1.15]} />
            <directionalLight
              ref={sunLightRef}
              target={sunTargetObj}
              position={[34, 32, 20]}
              color="#fffbeb"
              intensity={2.1}
              castShadow={!IS_MOBILE_DEVICE}
              shadow-mapSize={IS_MOBILE_DEVICE ? [512, 512] : [1024, 1024]}
              shadow-bias={-0.0005}
              shadow-normalBias={0.025}
              shadow-radius={1.5}
              shadow-camera-left={-70}
              shadow-camera-right={70}
              shadow-camera-top={70}
              shadow-camera-bottom={-70}
              shadow-camera-near={0.5}
              shadow-camera-far={165}
            />
          </>
        )}
      </>
    );
  }
);
