import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  STAIR_Z,
  STAIR_TOP_DECK_START_X,
  STAIR_TOP_DECK_END_X,
  STAIR_TOP_Y,
  STAIR_UPPER_STEPS,
  STAIR_LOWER_STEPS,
  STAIR_STEP_DROP,
  STAIR_STEP_RUN,
  STAIR_MID_LANDING_START_X,
  STAIR_MID_LANDING_END_X,
  STAIR_MID_LANDING_Y,
  STAIR_BOTTOM_DECK_START_X,
  STAIR_BOTTOM_DECK_END_X,
  STAIR_BOTTOM_Y,
  STAIR_HALF_WIDTH,
  STAIR_MID_HALF_WIDTH,
  PIER_START_X,
  PIER_TERRACE_START_X,
  PIER_END_X,
  PIER_Y,
  PIER_HALF_WIDTH,
  PIER_TERRACE_HALF_WIDTH,
  ALPINE_LAKE_CENTER_Z,
  ALPINE_LAKE_WATER_Y,
  getAlpineLakeShoreX,
  getTerrainHeight,
  getTerrainMeshHeight,
  isOnWoodStructure,
} from './terrainUtils';
import {
  mulberry32,
  createConiferTreeGeometries,
  applyMeadowWind,
} from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface AlpineLakeWorldProps {
  timeOfDay: TimeOfDay;
  paused?: boolean;
}

const MOUNTAIN_MIN_X = -1020;
const MOUNTAIN_MAX_X = -245;
const MOUNTAIN_MIN_Z = -480;
const MOUNTAIN_MAX_Z = 400;

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
  return nonIdx;
}

function paintBox(
  w: number,
  h: number,
  d: number,
  topHex: string,
  botHex: string
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(w, h, d);
  const nonIdx = normalizeForMerge(box);
  const pos = nonIdx.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(topHex);
  const cBot = new THREE.Color(botHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) + h * 0.5) / Math.max(0.001, h), 0, 1);
    tmp.lerpColors(cBot, cTop, t);
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return nonIdx;
}

/**
 * Deterministic multi-octave ridged alpine noise for sharp mountain crests,
 * craggy limestone buttresses, and glacial couloirs.
 */
function ridgedAlpineNoise(x: number, z: number): number {
  const w1 =
    Math.sin(x * 0.0095 + z * 0.0062 + 0.8) * 0.55 +
    Math.cos(x * 0.0078 - z * 0.0105 - 0.4) * 0.45;
  const wx = x + w1 * 48;
  const wz = z - w1 * 42;

  const r1 = 1 - Math.abs(Math.sin(wx * 0.0145 + 0.5) * Math.cos(wz * 0.0138 - 0.7));
  const r2 = 1 - Math.abs(Math.sin((wx * 0.029 - wz * 0.026) + 1.35));
  const r3 = 1 - Math.abs(Math.cos((wx * 0.054 + wz * 0.049) - 2.1));
  const r4 = 1 - Math.abs(Math.sin((wx * 0.105 - wz * 0.092) + 0.6));

  return (r1 * r1) * 0.48 + (r2 * r2) * 0.28 + (r3 * r3) * 0.16 + r4 * 0.08;
}

/**
 * Evaluates the sculpted elevation of the alpine fjord mountains surrounding the lake.
 * Composed to recreate a dramatic U-shaped glacial fjord vista:
 * - Towering steep wooded north (right) mountainside with a pale limestone waterline cliff
 * - Wooded south (left) mountainside framing the left shore
 * - Open sky framing a distant, serrated snow-dusted alpine range closing the valley
 * - Smoothly tapered eastern foothills so the range rises organically from the rolling meadow
 */
export function getAlpineMountainHeight(x: number, z: number): number {
  const dz = z - ALPINE_LAKE_CENTER_Z;
  const absDz = Math.abs(dz);
  const shoreX = getAlpineLakeShoreX(z);

  // Smooth organic eastern ramp so foothills rise naturally from the meadow (zero vertical cliff cutoff!)
  const eastRamp = Math.pow(THREE.MathUtils.smoothstep(-x, 272, 455), 1.35);
  // Gently taper far outer mesh edges (north, south, far west) so no boundary edge ever clips sharply
  const outerEdgeTaper =
    THREE.MathUtils.smoothstep(z, MOUNTAIN_MIN_Z + 8, MOUNTAIN_MIN_Z + 92) *
    (1 - THREE.MathUtils.smoothstep(z, MOUNTAIN_MAX_Z - 92, MOUNTAIN_MAX_Z - 8)) *
    THREE.MathUtils.smoothstep(x, MOUNTAIN_MIN_X + 8, MOUNTAIN_MIN_X + 78);

  if (eastRamp < 0.001 || outerEdgeTaper < 0.001) {
    return -24;
  }

  // Keep the playable eastern stair bluff & pebble beach completely clear
  const eastPlayableClear =
    THREE.MathUtils.smoothstep(x, -322, -296) *
    (1 - THREE.MathUtils.smoothstep(absDz, 104, 138));
  if (eastPlayableClear > 0.995) {
    return -26;
  }

  // Fjord channel narrows gracefully into a distant glacial valley
  const fjordProgress = THREE.MathUtils.clamp((-315 - x) / 435, 0, 1);
  const fjordHalfWidth =
    THREE.MathUtils.lerp(112, 54, fjordProgress) +
    Math.sin(x * 0.017 + 0.4) * 10.0 +
    Math.cos(x * 0.032 - 0.7) * 5.0;

  const fjordCenterZ = ALPINE_LAKE_CENTER_Z - fjordProgress * 12 + Math.sin(x * 0.011) * 7.5;
  const localDz = z - fjordCenterZ;
  const absLocalDz = Math.abs(localDz);

  const wallDist = absLocalDz - fjordHalfWidth;
  const farWallDist = -732 - x + Math.cos(localDz * 0.021) * 22;

  const ridge = ridgedAlpineNoise(x, z);
  const fineCrest =
    0.5 +
    0.3 * Math.sin(x * 0.047 + z * 0.039) +
    0.2 * Math.cos(x * 0.093 - z * 0.079);

  // 1. North (Right) & South (Left) steep fjord flanking mountains
  let flankHeight = -18;
  if (wallDist > -16) {
    const riseT = THREE.MathUtils.clamp((wallDist + 10) / 145, 0, 1);
    const steepProfile = Math.pow(riseT, 0.84);
    const isNorthWall = localDz < 0;
    // Right/North wall climbs tall & commanding up the right viewport edge; Left/South frames the left
    const basePeak = isNorthWall ? 142 : 98;
    const ridgeBoost = (isNorthWall ? 38 : 28) * ridge;

    // Prominent lower-right pale limestone cliff buttress right along the northern waterline
    const cliffButtress =
      isNorthWall && x < -350 && x > -635
        ? Math.exp(-Math.pow((wallDist - 14) / 24, 2)) *
          (22 + 10 * fineCrest) *
          THREE.MathUtils.smoothstep(-345, -395, x)
        : 0;

    flankHeight = -18 + (steepProfile * (basePeak + ridgeBoost) + cliffButtress) * eastRamp;
  }

  // 2. Far Western Glacial Cirque & Serrated Alpine Wall closing the valley with generous open sky above
  let farHeight = -18;
  if (farWallDist > -26) {
    const cirqueT = THREE.MathUtils.clamp((farWallDist + 18) / 195, 0, 1);
    const cirqueProfile = Math.pow(cirqueT, 0.82);
    // Graceful U-shaped glacial valley dip at center so distant snow-dusted peaks sit naturally under open sky
    const valleyDip = 1 - 0.24 * Math.exp(-Math.pow((localDz + 6) / 74, 2));
    farHeight = -18 + cirqueProfile * (102 * valleyDip + 38 * ridge);
  }

  // 3. Anisotropic Rotated Alpine Ridge Massifs (elongated serrated crests, never smooth cones)
  const heroRidges: {
    px: number;
    pz: number;
    rx: number;
    rz: number;
    rot: number;
    h: number;
    useEastRamp?: boolean;
  }[] = [
    // Massive right-hand (North) wooded alpine mountain rising high along the right frame
    { px: -545, pz: -265, rx: 190, rz: 125, rot: -0.22, h: 174, useEastRamp: true },
    // Mid-right dramatic forested shoulder plunging toward the fjord bend
    { px: -670, pz: -212, rx: 145, rz: 96, rot: -0.15, h: 148, useEastRamp: true },
    // Center-right jagged rocky ridge crest peeking past the north wooded flank
    { px: -810, pz: -138, rx: 118, rz: 66, rot: 0.42, h: 124 },
    // Sweeping distant center glacial headwall ridge (low enough for open sky & clouds above!)
    { px: -890, pz: -24, rx: 115, rz: 130, rot: 0.14, h: 100 },
    // Tall snow-dusted distant alpine massif rising behind the left shore (matching left-back peak of photo)
    { px: -880, pz: 96, rx: 148, rz: 108, rot: -0.34, h: 134 },
    // Left-hand (South) forested fjord flank framing the left shoreline
    { px: -545, pz: 192, rx: 180, rz: 115, rot: 0.24, h: 126, useEastRamp: true },
    // Gentle wooded foothill shoulders transitioning down toward the meadow on north & south
    { px: -415, pz: -255, rx: 135, rz: 105, rot: -0.3, h: 86, useEastRamp: true },
    { px: -420, pz: 195, rx: 135, rz: 105, rot: 0.28, h: 78, useEastRamp: true },
  ];

  let heroContrib = -18;
  for (let i = 0; i < heroRidges.length; i++) {
    const p = heroRidges[i];
    const cosR = Math.cos(p.rot);
    const sinR = Math.sin(p.rot);
    const rxLocal = (x - p.px) * cosR - (z - p.pz) * sinR;
    const rzLocal = (x - p.px) * sinR + (z - p.pz) * cosR;
    const ndx = rxLocal / p.rx;
    const ndz = rzLocal / p.rz;
    const d2 = ndx * ndx + ndz * ndz;
    if (d2 < 3.6) {
      const radial = Math.max(0, 1 - Math.sqrt(d2) * 0.54);
      const ridgeShape = Math.pow(radial, 1.32) * p.h * (0.74 + 0.36 * ridge);
      const ramped = p.useEastRamp ? ridgeShape * eastRamp : ridgeShape;
      heroContrib = Math.max(heroContrib, -16 + ramped);
    }
  }

  let h = Math.max(flankHeight, farHeight, heroContrib);

  // Carve the open water basin cleanly so mountain skirts never block the fjord channel
  const inOpenFjordWater = x < shoreX - 4 && x > -736 && wallDist < -4;
  if (inOpenFjordWater) {
    const channelKeep =
      THREE.MathUtils.smoothstep(-wallDist, 4, 24) * THREE.MathUtils.smoothstep(x, -736, -698);
    h = THREE.MathUtils.lerp(h, -18, channelKeep);
  }

  // Apply gentle outer edge taper so foothills sink seamlessly into the earth
  h = THREE.MathUtils.lerp(-22, h, outerEdgeTaper);

  // Smoothly taper eastern skirts underground so foothills emerge organically from rolling meadow hills
  if (x > -330) {
    const eastEdgeFade = THREE.MathUtils.smoothstep(x, -305, MOUNTAIN_MAX_X);
    const meadowY = getTerrainHeight(x, z);
    h = THREE.MathUtils.lerp(h, meadowY - 7.0, eastEdgeFade);
  }

  // Keep playable eastern beach/stairs clear
  if (eastPlayableClear > 0) {
    h = THREE.MathUtils.lerp(h, -26, eastPlayableClear);
  }

  return h;
}

/**
 * Builds the surrounding sculpted Alpine Mountain Range geometry with rich
 * elevation/slope-driven vertex colors and crisp normal lighting.
 */
function createAlpineMountainsGeometry(): THREE.BufferGeometry {
  const width = MOUNTAIN_MAX_X - MOUNTAIN_MIN_X;
  const depth = MOUNTAIN_MAX_Z - MOUNTAIN_MIN_Z;
  const segX = IS_MOBILE_DEVICE ? 96 : 176;
  const segZ = IS_MOBILE_DEVICE ? 88 : 160;

  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(
    (MOUNTAIN_MIN_X + MOUNTAIN_MAX_X) * 0.5,
    0,
    (MOUNTAIN_MIN_Z + MOUNTAIN_MAX_Z) * 0.5
  );

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getAlpineMountainHeight(x, z));
  }
  geo.computeVertexNormals();

  // Base biome vertex tint (enhanced further by aperiodic world-space limestone/forest/snow fragment detail)
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  const darkBedCol = new THREE.Color('#233133');
  const lowerForestCol = new THREE.Color('#2c3e26');
  const autumnLarchCol = new THREE.Color('#8c6f3b');
  const limestoneCliffCol = new THREE.Color('#a4acb4');
  const nearGraniteCol = new THREE.Color('#646d78');
  const distantSlateCol = new THREE.Color('#5a6a80');
  const snowCol = new THREE.Color('#dce6f2');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = THREE.MathUtils.clamp(norm.getY(i), 0, 1);
    const slope = 1 - ny;

    if (y < ALPINE_LAKE_WATER_Y + 0.5) {
      tmpCol.copy(darkBedCol);
    } else {
      // Near/mid fjord flanks vs. distant glacial cirque mountains
      const farRangeMask = THREE.MathUtils.smoothstep(-x, 665, 785);

      // Dense conifer forest streaked with warm golden autumn larches (clinging right up steep flanks!)
      const autumnPatch =
        0.5 +
        0.28 * Math.sin(x * 0.036 + z * 0.029 + 0.7) +
        0.22 * Math.cos(x * 0.071 - z * 0.058 + 1.4);
      const upperLarchBias = THREE.MathUtils.smoothstep(y, 55, 130) * 0.35;
      tmpCol.lerpColors(
        lowerForestCol,
        autumnLarchCol,
        THREE.MathUtils.clamp(
          THREE.MathUtils.smoothstep(autumnPatch, 0.44, 0.86) * 0.62 + upperLarchBias,
          0,
          0.78
        )
      );

      // Distant glacial mountain range transitions to cool blue-slate alpine granite
      const treeline = THREE.MathUtils.smoothstep(y, 118, 158);
      const rockCol = tmpCol.clone().lerp(nearGraniteCol, 1.0).lerp(distantSlateCol, farRangeMask * 0.82);
      tmpCol.lerp(rockCol, Math.max(treeline * 0.86, farRangeMask * THREE.MathUtils.smoothstep(y, 8, 52) * 0.92));

      // Steep sheer rock outcrops only on very steep faces (keeping mid forested walls lushly wooded!)
      const sheerCliffMask = THREE.MathUtils.smoothstep(slope, 0.44, 0.68);
      tmpCol.lerp(rockCol, sheerCliffMask * 0.78);

      // Iconic lower-right pale Bavarian limestone cliff wall along the lower ~25% of the northern waterline
      const rightWaterlineCliff =
        z < ALPINE_LAKE_CENTER_Z - 64 && x < -340 && x > -650
          ? THREE.MathUtils.smoothstep(slope, 0.22, 0.44) *
            (1 - THREE.MathUtils.smoothstep(y, 18, 30)) *
            THREE.MathUtils.smoothstep(y, -1.5, 2.5)
          : 0;
      tmpCol.lerp(limestoneCliffCol, rightWaterlineCliff * 0.92);

      // Delicate snow dusting on distant high alpine summits, ridges & upper saddles
      const snowNoise =
        Math.sin(x * 0.041 - z * 0.033) * 11 + Math.cos(x * 0.083 + z * 0.068) * 6;
      const farSnowAlt = THREE.MathUtils.smoothstep(y + snowNoise, 76, 116) * farRangeMask;
      const nearHighSnowAlt = THREE.MathUtils.smoothstep(y + snowNoise, 136, 174) * (1 - farRangeMask);
      const snowSlope = 1 - THREE.MathUtils.smoothstep(slope, 0.36, 0.62);
      const snowMask = Math.max(farSnowAlt * 0.84, nearHighSnowAlt * 0.55) * snowSlope;
      tmpCol.lerp(snowCol, snowMask);

      // Subtle depth shading in lower fjord hollows
      const valleyDarken = THREE.MathUtils.lerp(0.84, 1.03, THREE.MathUtils.clamp(y / 135, 0, 1));
      tmpCol.multiplyScalar(valleyDarken);
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Enhances the alpine mountain MeshStandardMaterial with aperiodic hash-FBM fractured limestone
 * cliff detail, textured conifer & golden-larch canopy stipple, delicate snow crevices, and
 * distant alpine aerial perspective (Mali-G715 safe, zero dynamic loops, zero plaid grid).
 */
function applyAlpineMountainShader(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'alpine-mountain-detail-v3';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMtnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMtnWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNormal;

        float mtnHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float mtnNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = mtnHash(i);
          float b = mtnHash(i + vec2(1.0, 0.0));
          float c = mtnHash(i + vec2(0.0, 1.0));
          float d = mtnHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float mtnFbm(vec2 p) {
          float v = 0.0;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          v += 0.55 * mtnNoise(p);
          p = rot * p * 2.07 + vec2(13.7, -9.2);
          v += 0.30 * mtnNoise(p);
          p = rot * p * 2.13 + vec2(-7.1, 17.4);
          v += 0.15 * mtnNoise(p);
          return v;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wp = vMtnWorldPos;
        vec3 wn = normalize(vMtnWorldNormal);
        float slope = 1.0 - clamp(wn.y, 0.0, 1.0);
        float alt = wp.y;
        float farRange = smoothstep(-665.0, -790.0, wp.x);

        // Aperiodic fractured limestone & alpine granite rock texture (crisp vertical crevices + angular ledges, zero grid!)
        vec2 cliffUV = vec2((wp.x * 0.72 + wp.z * 0.69) * 0.095, alt * 0.14);
        float rockMacro = mtnFbm(cliffUV);
        float vertCleft = mtnFbm(vec2(cliffUV.x * 3.8 + rockMacro * 1.2, cliffUV.y * 0.42));
        float horizLedge = mtnNoise(vec2(cliffUV.x * 0.7, cliffUV.y * 2.2 + rockMacro * 1.6));
        float fissure = smoothstep(0.54, 0.84, abs(vertCleft - 0.5) * 2.35);
        float limestoneZone = step(wp.z, -104.0) * (1.0 - smoothstep(18.0, 30.0, alt)) * (1.0 - farRange);
        float cliffMask = max(smoothstep(0.42, 0.65, slope), limestoneZone * smoothstep(0.18, 0.42, slope));
        float rockShade = 0.70 + 0.42 * (rockMacro * 0.62 + horizLedge * 0.38) - 0.28 * fissure;
        diffuseColor.rgb *= mix(1.0, rockShade, cliffMask);

        // Rich alpine spruce & golden-autumn larch canopy stipple across wooded near/mid flanks
        float forestMask = smoothstep(1.0, 8.0, alt)
          * (1.0 - smoothstep(118.0, 154.0, alt))
          * (1.0 - smoothstep(0.50, 0.72, slope))
          * (1.0 - limestoneZone * 0.90)
          * (1.0 - farRange * 0.78);
        vec2 canopyUV = vec2(wp.x * 0.21 + wp.z * 0.13, wp.z * 0.23 - alt * 0.18);
        float treeNoise = mtnFbm(canopyUV);
        float fineNeedles = mtnNoise(canopyUV * 3.4);
        float canopyShade = 0.68 + 0.44 * (treeNoise * 0.62 + fineNeedles * 0.38);
        diffuseColor.rgb *= mix(1.0, canopyShade, forestMask);

        // Warm golden-amber larch patches woven naturally through the dark evergreen slopes
        float larchPatch = smoothstep(0.46, 0.74, mtnFbm(wp.xz * 0.036 + vec2(4.2, -7.8)));
        vec3 larchTint = vec3(0.60, 0.46, 0.22) * (0.82 + 0.36 * fineNeedles);
        diffuseColor.rgb = mix(diffuseColor.rgb, larchTint, forestMask * larchPatch * 0.48);

        // Crisp snow crevices & upper alpine ridge dusting on distant peaks
        float frostFbm = mtnFbm(wp.xz * 0.038 + vec2(-5.4, 9.1));
        float snowLine = mix(138.0, 76.0, farRange) + (frostFbm - 0.5) * 26.0;
        float snowCrevice = smoothstep(snowLine, snowLine + 24.0, alt) * (1.0 - smoothstep(0.36, 0.64, slope));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.91, 0.96), snowCrevice * mix(0.42, 0.68, farRange));

        // Subtle atmospheric blue-slate aerial lift on the distant western glacial peaks
        vec3 aerialSlate = vec3(0.48, 0.54, 0.64);
        diffuseColor.rgb = mix(diffuseColor.rgb, aerialSlate, farRange * 0.22);

        // Damp dark slate rock rim right at the lake waterline
        float wetRim = 1.0 - smoothstep(-2.4, 1.3, alt);
        diffuseColor.rgb *= mix(1.0, 0.62, wetRim);`
      );
  };
  material.needsUpdate = true;
}

/**
 * Builds the 28-step weathered cedar wooden staircase (with top landing, mid-stair
 * scenic overlook + bench, bottom lakeside deck, handrails, stringers, support pilings,
 * trailhead signpost) and the lakeside wooden viewing pier extending out over the water.
 */
function createWoodenStairsAndPierGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rng = mulberry32(772419);

  const plankPalettes: [string, string][] = [
    ['#a58562', '#6d543c'],
    ['#9a7b59', '#644d37'],
    ['#ad8d68', '#755b41'],
    ['#927353', '#5c4632'],
  ];

  const pickPlankColors = (): [string, string] =>
    plankPalettes[Math.floor(rng() * plankPalettes.length)];

  const addPlankedDeck = (
    xMin: number,
    xMax: number,
    zCenter: number,
    halfWidth: number,
    topY: number,
    pilingBottomOffset = 4.2
  ) => {
    const widthZ = halfWidth * 2;
    const lenX = xMax - xMin;
    const plankCount = Math.max(4, Math.round(lenX / 0.42));
    const plankStep = lenX / plankCount;
    const plankW = plankStep - 0.04;

    for (let i = 0; i < plankCount; i++) {
      const px = xMin + (i + 0.5) * plankStep;
      const [cTop, cBot] = pickPlankColors();
      const plank = paintBox(plankW, 0.12, widthZ, cTop, cBot);
      plank.translate(px, topY - 0.06, zCenter);
      parts.push(plank);
    }

    // Twin longitudinal support stringers under deck
    for (const side of [-1, 1]) {
      const beam = paintBox(lenX + 0.1, 0.24, 0.22, '#6f553c', '#453425');
      beam.translate((xMin + xMax) * 0.5, topY - 0.22, zCenter + side * (halfWidth - 0.34));
      parts.push(beam);
    }

    // Deep vertical timber support pilings anchoring the deck into earth or lakebed
    const pilingXs = lenX > 3.6 ? [xMin + 0.45, (xMin + xMax) * 0.5, xMax - 0.45] : [xMin + 0.45, xMax - 0.45];
    for (const px of pilingXs) {
      for (const side of [-1, 1]) {
        const pz = zCenter + side * (halfWidth - 0.34);
        const h = pilingBottomOffset;
        const post = paintBox(0.22, h, 0.22, '#624b36', '#382a1e');
        post.translate(px, topY - 0.16 - h * 0.5, pz);
        parts.push(post);
      }
    }
  };

  const addRailSegment = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    z: number
  ) => {
    let dx = x1 - x0;
    let dy = y1 - y0;
    // Always orient +X toward higher-X end so top/bottom wood color gradient stays upright
    if (dx < 0) {
      dx = -dx;
      dy = -dy;
    }
    const len = Math.hypot(dx, dy);
    const pitch = Math.atan2(dy, dx);
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;

    for (const railOffsetY of [0.54, 1.02]) {
      const rail = paintBox(len + 0.08, 0.095, 0.09, '#a58765', '#69523c');
      rail.rotateZ(pitch);
      rail.translate(mx, my + railOffsetY, z);
      parts.push(rail);
    }
  };

  const addRailPost = (x: number, baseY: number, topY: number, z: number) => {
    const height = Math.max(0.4, topY - baseY);
    const post = paintBox(0.16, height, 0.16, '#876b4f', '#4e3c2b');
    post.translate(x, baseY + height * 0.5, z);
    parts.push(post);
    const cap = paintBox(0.21, 0.06, 0.21, '#ad8e6a', '#745b42');
    cap.translate(x, topY + 0.03, z);
    parts.push(cap);
  };

  // Beveled cedar entry ramp apron anchoring deck ends smoothly into dirt or beach pebbles
  const addEntryApron = (edgeX: number, topY: number, halfWidth: number, dirSign: 1 | -1) => {
    const apronLen = 0.78;
    const apron = paintBox(apronLen, 0.12, halfWidth * 2, '#9e7f5d', '#5c4632');
    // Tilt down away from the deck edge into the ground
    apron.rotateZ(-dirSign * 0.28);
    apron.translate(edgeX + dirSign * (apronLen * 0.44), topY - 0.14, STAIR_Z);
    parts.push(apron);
  };

  // Unified rail centerline shared seamlessly by top deck, flights, and bottom deck
  const mainRailOffset = STAIR_HALF_WIDTH - 0.12;

  const addStairFlight = (
    startX: number,
    startY: number,
    stepCount: number
  ) => {
    const endX = startX - stepCount * STAIR_STEP_RUN;
    const endY = startY - stepCount * STAIR_STEP_DROP;
    const treadWidthZ = STAIR_HALF_WIDTH * 2;

    // 1. Individual wooden steps (2 rustic cedar tread planks + solid dark riser per step)
    for (let s = 1; s <= stepCount; s++) {
      const stepFrontX = startX - (s - 1) * STAIR_STEP_RUN;
      const stepBackX = startX - s * STAIR_STEP_RUN;
      const stepY = startY - s * STAIR_STEP_DROP;

      // Twin tread planks with crisp shadow line between them
      for (let p = 0; p < 2; p++) {
        const px = stepFrontX - (p + 0.5) * (STAIR_STEP_RUN * 0.5);
        const [cTop, cBot] = pickPlankColors();
        const tread = paintBox(STAIR_STEP_RUN * 0.47, 0.11, treadWidthZ, cTop, cBot);
        tread.translate(px, stepY - 0.055, STAIR_Z);
        parts.push(tread);
      }

      // Solid timber riser beneath the step above so there are zero visual gaps
      const riser = paintBox(0.11, STAIR_STEP_DROP + 0.08, treadWidthZ - 0.08, '#745a41', '#473626');
      riser.translate(stepFrontX - 0.04, stepY + STAIR_STEP_DROP * 0.5 - 0.02, STAIR_Z);
      parts.push(riser);

      // Deep hillside support pilings every 4 steps
      if (s % 4 === 0 || s === stepCount) {
        const pilingH = 3.6;
        for (const side of [-1, 1]) {
          const piling = paintBox(0.22, pilingH, 0.22, '#5e4733', '#36281c');
          piling.translate(
            (stepFrontX + stepBackX) * 0.5,
            stepY - 0.25 - pilingH * 0.5,
            STAIR_Z + side * (STAIR_HALF_WIDTH - 0.28)
          );
          parts.push(piling);
        }
      }

      // Intermediate upright handrail posts cleanly meeting the continuous sloped handrail
      if (s === 4 || s === 8 || s === 12) {
        const postX = (stepFrontX + stepBackX) * 0.5;
        const slopeLineY = startY - (s - 0.5) * STAIR_STEP_DROP;
        for (const side of [-1, 1]) {
          addRailPost(postX, stepY - 0.16, slopeLineY + 1.12, STAIR_Z + side * mainRailOffset);
        }
      }
    }

    // 2. Heavy twin diagonal timber stringers supporting the entire flight
    let dx = endX - startX;
    let dy = endY - startY;
    if (dx < 0) {
      dx = -dx;
      dy = -dy;
    }
    const flightLen = Math.hypot(dx, dy);
    const flightPitch = Math.atan2(dy, dx);
    const midX = (startX + endX) * 0.5;
    const midY = (startY + endY) * 0.5 - 0.34;

    for (const side of [-1, 1]) {
      const stringer = paintBox(flightLen + 0.45, 0.34, 0.24, '#6d533b', '#3f2f21');
      stringer.rotateZ(flightPitch);
      stringer.translate(midX, midY, STAIR_Z + side * (STAIR_HALF_WIDTH - 0.2));
      parts.push(stringer);

      // Continuous sloped double cedar handrails anchored directly into the landing corner posts
      addRailSegment(startX, startY, endX, endY, STAIR_Z + side * mainRailOffset);
    }
  };

  // 1. Top Entry Overlook Deck (connects flush to west end of dirt footpath via beveled timber apron)
  const endDeckHalfW = STAIR_HALF_WIDTH + 0.14;
  addPlankedDeck(
    STAIR_TOP_DECK_END_X,
    STAIR_TOP_DECK_START_X,
    STAIR_Z,
    endDeckHalfW,
    STAIR_TOP_Y,
    3.4
  );
  addEntryApron(STAIR_TOP_DECK_START_X, STAIR_TOP_Y, endDeckHalfW, 1);
  for (const side of [-1, 1]) {
    const rz = STAIR_Z + side * mainRailOffset;
    addRailPost(STAIR_TOP_DECK_START_X - 0.22, STAIR_TOP_Y - 0.14, STAIR_TOP_Y + 1.18, rz);
    addRailPost(STAIR_TOP_DECK_END_X, STAIR_TOP_Y - 0.14, STAIR_TOP_Y + 1.14, rz);
    addRailSegment(STAIR_TOP_DECK_START_X - 0.22, STAIR_TOP_Y, STAIR_TOP_DECK_END_X, STAIR_TOP_Y, rz);
  }

  // Welcoming Trailhead Wooden Signpost cleanly framed beside the top overlook deck
  const signX = STAIR_TOP_DECK_END_X + 0.45;
  const signZ = STAIR_Z - (STAIR_HALF_WIDTH + 1.15);
  const signGroundY = getTerrainMeshHeight(signX, signZ);
  const signPost = paintBox(0.2, 2.35, 0.2, '#7d6249', '#463526');
  signPost.translate(signX, signGroundY + 1.05, signZ);
  parts.push(signPost);
  const signCap = paintBox(0.26, 0.08, 0.26, '#93775a', '#5e4937');
  signCap.translate(signX, signGroundY + 2.25, signZ);
  parts.push(signCap);
  const lakeBoard = paintBox(1.05, 0.24, 0.09, '#b99870', '#735a41');
  lakeBoard.translate(signX - 0.4, signGroundY + 1.88, signZ);
  parts.push(lakeBoard);
  const lakeTip = paintBox(0.16, 0.16, 0.1, '#7dd3fc', '#38bdf8');
  lakeTip.translate(signX - 0.92, signGroundY + 1.88, signZ);
  parts.push(lakeTip);

  // 2. Upper Flight (Steps 1..14)
  addStairFlight(STAIR_TOP_DECK_END_X, STAIR_TOP_Y, STAIR_UPPER_STEPS);

  // 3. Mid-Stair Scenic Overlook Landing Platform (wider balcony with rustic cedar bench)
  addPlankedDeck(
    STAIR_MID_LANDING_END_X,
    STAIR_MID_LANDING_START_X,
    STAIR_Z,
    STAIR_MID_HALF_WIDTH,
    STAIR_MID_LANDING_Y,
    4.2
  );
  for (const side of [-1, 1]) {
    const outerZ = STAIR_Z + side * (STAIR_MID_HALF_WIDTH - 0.12);
    const innerZ = STAIR_Z + side * mainRailOffset;
    // Inner transition posts receiving upper & lower flight rails cleanly
    addRailPost(STAIR_MID_LANDING_START_X, STAIR_MID_LANDING_Y - 0.14, STAIR_MID_LANDING_Y + 1.14, innerZ);
    addRailPost(STAIR_MID_LANDING_END_X, STAIR_MID_LANDING_Y - 0.14, STAIR_MID_LANDING_Y + 1.14, innerZ);
    // Outer balcony posts & continuous guardrail
    addRailPost(STAIR_MID_LANDING_START_X, STAIR_MID_LANDING_Y - 0.14, STAIR_MID_LANDING_Y + 1.14, outerZ);
    addRailPost(
      (STAIR_MID_LANDING_START_X + STAIR_MID_LANDING_END_X) * 0.5,
      STAIR_MID_LANDING_Y - 0.14,
      STAIR_MID_LANDING_Y + 1.14,
      outerZ
    );
    addRailPost(STAIR_MID_LANDING_END_X, STAIR_MID_LANDING_Y - 0.14, STAIR_MID_LANDING_Y + 1.14, outerZ);
    addRailSegment(
      STAIR_MID_LANDING_START_X,
      STAIR_MID_LANDING_Y,
      STAIR_MID_LANDING_END_X,
      STAIR_MID_LANDING_Y,
      outerZ
    );
    // Clean level side return rails joining inner flight posts to outer balcony posts
    for (const rx of [STAIR_MID_LANDING_START_X, STAIR_MID_LANDING_END_X]) {
      for (const railY of [0.54, 1.02]) {
        const ret = paintBox(0.09, 0.095, Math.abs(outerZ - innerZ) + 0.08, '#a58765', '#69523c');
        ret.translate(rx, STAIR_MID_LANDING_Y + railY, (outerZ + innerZ) * 0.5);
        parts.push(ret);
      }
    }
  }
  // Cozy rustic cedar bench on south side of mid-landing facing out across the fjord
  const benchX = (STAIR_MID_LANDING_START_X + STAIR_MID_LANDING_END_X) * 0.5;
  const benchZ = STAIR_Z + STAIR_MID_HALF_WIDTH - 0.62;
  const benchSeat = paintBox(2.25, 0.1, 0.56, '#b08e68', '#785e43');
  benchSeat.translate(benchX, STAIR_MID_LANDING_Y + 0.48, benchZ);
  parts.push(benchSeat);
  for (const lx of [-0.82, 0.82]) {
    const leg = paintBox(0.14, 0.46, 0.44, '#6b5139', '#423122');
    leg.translate(benchX + lx, STAIR_MID_LANDING_Y + 0.23, benchZ);
    parts.push(leg);
  }

  // 4. Lower Flight (Steps 15..28)
  addStairFlight(STAIR_MID_LANDING_END_X, STAIR_MID_LANDING_Y, STAIR_LOWER_STEPS);

  // 5. Bottom Lakeside Deck & Pebble Beach Apron
  addPlankedDeck(
    STAIR_BOTTOM_DECK_END_X,
    STAIR_BOTTOM_DECK_START_X,
    STAIR_Z,
    endDeckHalfW,
    STAIR_BOTTOM_Y,
    2.6
  );
  addEntryApron(STAIR_BOTTOM_DECK_END_X, STAIR_BOTTOM_Y, endDeckHalfW, -1);
  for (const side of [-1, 1]) {
    const rz = STAIR_Z + side * mainRailOffset;
    addRailPost(STAIR_BOTTOM_DECK_START_X, STAIR_BOTTOM_Y - 0.14, STAIR_BOTTOM_Y + 1.14, rz);
    addRailPost(STAIR_BOTTOM_DECK_END_X + 0.22, STAIR_BOTTOM_Y - 0.14, STAIR_BOTTOM_Y + 1.18, rz);
    addRailSegment(
      STAIR_BOTTOM_DECK_START_X,
      STAIR_BOTTOM_Y,
      STAIR_BOTTOM_DECK_END_X + 0.22,
      STAIR_BOTTOM_Y,
      rz
    );
  }

  // 6. Lakeside Wooden Viewing Pier & Over-Water Viewing Terrace
  addPlankedDeck(
    PIER_TERRACE_START_X,
    PIER_START_X,
    STAIR_Z,
    PIER_HALF_WIDTH,
    PIER_Y,
    5.8
  );
  addEntryApron(PIER_START_X, PIER_Y, PIER_HALF_WIDTH, 1);
  addPlankedDeck(
    PIER_END_X,
    PIER_TERRACE_START_X,
    STAIR_Z,
    PIER_TERRACE_HALF_WIDTH,
    PIER_Y,
    7.2
  );
  // Subtle low wooden wheel-guard curb timbers along the pier walkway
  for (const side of [-1, 1]) {
    const curb = paintBox(PIER_START_X - PIER_TERRACE_START_X - 0.4, 0.14, 0.16, '#8f7254', '#584432');
    curb.translate(
      (PIER_START_X + PIER_TERRACE_START_X) * 0.5,
      PIER_Y + 0.07,
      STAIR_Z + side * (PIER_HALF_WIDTH - 0.12)
    );
    parts.push(curb);
  }
  // Sturdy weathered mooring bollards at the pier viewing terrace corners & walkway midpoint
  const bollardCoords: [number, number][] = [
    [PIER_START_X - 0.4, STAIR_Z - (PIER_HALF_WIDTH - 0.16)],
    [PIER_START_X - 0.4, STAIR_Z + (PIER_HALF_WIDTH - 0.16)],
    [(PIER_START_X + PIER_TERRACE_START_X) * 0.5, STAIR_Z - (PIER_HALF_WIDTH - 0.16)],
    [(PIER_START_X + PIER_TERRACE_START_X) * 0.5, STAIR_Z + (PIER_HALF_WIDTH - 0.16)],
    [PIER_END_X + 0.35, STAIR_Z - (PIER_TERRACE_HALF_WIDTH - 0.22)],
    [PIER_END_X + 0.35, STAIR_Z + (PIER_TERRACE_HALF_WIDTH - 0.22)],
  ];
  for (const [bx, bz] of bollardCoords) {
    const bollard = paintBox(0.28, 0.92, 0.28, '#7c6248', '#3c2d20');
    bollard.translate(bx, PIER_Y + 0.36, bz);
    parts.push(bollard);
    const cap = paintBox(0.32, 0.07, 0.32, '#9c8062', '#644e39');
    cap.translate(bx, PIER_Y + 0.84, bz);
    parts.push(cap);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds scattered water-worn pale-gray granite boulders & river cobbles along the
 * Alpine Lake pebble beach (keeping the staircase exit and wooden pier completely clear).
 */
function createAlpineBeachRocksGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(619043);
  const parts: THREE.BufferGeometry[] = [];
  const palette = ['#8f9390', '#797d7c', '#a3a59f', '#686e72', '#97958b'];
  const count = IS_MOBILE_DEVICE ? 34 : 68;

  for (let i = 0; i < count; i++) {
    const z = ALPINE_LAKE_CENTER_Z + (rng() - 0.5) * 168;
    const shoreX = getAlpineLakeShoreX(z);
    const x = shoreX - 1.5 + rng() * 17.0;
    if (isOnWoodStructure(x, z, 2.2)) continue;
    // Leave an inviting open beach walkway directly between bottom of stairs and pier
    if (Math.abs(z - STAIR_Z) < 4.5 && x > PIER_START_X - 1 && x < STAIR_BOTTOM_DECK_END_X + 1) continue;

    const y = getTerrainMeshHeight(x, z);
    if (y < ALPINE_LAKE_WATER_Y - 0.55) continue;

    const rad = 0.28 + Math.pow(rng(), 1.6) * 1.15;
    const rock = normalizeForMerge(new THREE.IcosahedronGeometry(rad, 1));
    const p = rock.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const baseCol = new THREE.Color(palette[Math.floor(rng() * palette.length)]);

    const sx = 0.95 + rng() * 0.75;
    const sy = 0.38 + rng() * 0.34;
    const sz = 0.85 + rng() * 0.65;
    const yaw = rng() * Math.PI * 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let v = 0; v < p.count; v++) {
      const lx = p.getX(v) * sx;
      const ly = p.getY(v) * sy;
      const lz = p.getZ(v) * sz;
      const rx = lx * cosY - lz * sinY;
      const rz = lx * sinY + lz * cosY;
      p.setXYZ(v, rx + x, ly + y + rad * sy * 0.25, rz + z);

      const shade = 0.78 + 0.3 * THREE.MathUtils.clamp((ly + rad * sy) / (rad * sy * 2), 0, 1);
      cols[v * 3] = baseCol.r * shade;
      cols[v * 3 + 1] = baseCol.g * shade;
      cols[v * 3 + 2] = baseCol.b * shade;
    }
    rock.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    rock.computeVertexNormals();
    parts.push(rock);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds the vast Alpine Lake water plane with an eastern shoreline distance attribute
 * for crystal-clear translucent beach shallows transitioning to deep dark fjord water.
 */
function createAlpineLakeWaterGeometry(): THREE.BufferGeometry {
  const minX = -785;
  const maxX = -290;
  const minZ = -240;
  const maxZ = 165;
  const segX = IS_MOBILE_DEVICE ? 48 : 88;
  const segZ = IS_MOBILE_DEVICE ? 36 : 64;

  const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate((minX + maxX) * 0.5, 0, (minZ + maxZ) * 0.5);

  const pos = geo.attributes.position;
  const shoreDist = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Positive = deep out in the lake, 0 = right at the eastern pebble waterline
    shoreDist[i] = getAlpineLakeShoreX(z) - x;
  }
  geo.setAttribute('aShoreDist', new THREE.BufferAttribute(shoreDist, 1));
  return geo;
}

const ALPINE_WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  attribute float aShoreDist;
  varying vec3 vWorldPos;
  varying float vShoreDist;

  void main() {
    vShoreDist = aShoreDist;
    vec3 pos = position;
    float waveMask = smoothstep(0.0, 10.0, aShoreDist);
    float swell =
      sin(pos.x * 0.14 + uTime * 0.95) * cos(pos.z * 0.08 - uTime * 0.72) * 0.04 +
      sin(pos.x * 0.34 - pos.z * 0.12 + uTime * 1.6) * 0.018;
    pos.y += swell * waveMask;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Photographic alpine fjord lake water shader closely evoking the inspiration mountain lake:
 * - Fine, crisp multi-scale horizontal wind ripples with organic Z-breakup (no thick banding)
 * - Luminous silvery/golden sky-gap reflection across center-left vs. deep pine-emerald
 *   reflection cast by the towering right (north) mountainside
 * - Sparkling foreground sunlit sky-break ripple highlights near bottom-right
 * - Translucent pebble shallows right along the beach & beneath the pier (Mali-G715 safe)
 */
const ALPINE_WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uWaterDeep;
  uniform vec3 uWaterShallow;
  uniform vec3 uMountainRefl;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying float vShoreDist;

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 viewDir = viewVec / max(camDist, 0.0001);

    // Distance anti-aliasing keeps ripples crisp nearby and silky-shimmering in the far fjord
    float nearFade = 1.0 - smoothstep(10.0, 130.0, camDist);
    float midFade = 1.0 - smoothstep(45.0, 340.0, camDist);

    // Multi-scale crisp anisotropic horizontal wind ripples broken naturally across Z
    float zWarpA = sin(p.y * 0.24 + p.x * 0.08 + uTime * 0.45) * 1.8;
    float zWarpB = cos(p.y * 0.58 - p.x * 0.14 - uTime * 0.62) * 1.1;
    float rLow  = sin(p.x * 1.55 + zWarpA + uTime * 1.15);
    float rMid  = sin(p.x * 3.35 + zWarpB + p.y * 0.34 - uTime * 1.75);
    float rFine = cos(p.x * 6.40 - p.y * 0.68 + zWarpA * 0.65 + uTime * 2.45);
    float rMicro = sin(p.x * 11.5 + p.y * 1.35 - uTime * 3.1);

    // Soft wind-gust bands across the lake (some patches glassier, some crisply rippled)
    float gustPatch = 0.48 + 0.52 * sin(p.x * 0.036 + p.y * 0.025 + uTime * 0.18)
      * cos(p.x * 0.019 - p.y * 0.031);

    float nx = (
      rLow * 0.042 +
      rMid * 0.046 * midFade +
      rFine * 0.036 * nearFade +
      rMicro * 0.020 * nearFade
    ) * (0.65 + 0.55 * gustPatch);
    float nz = (
      rMid * 0.016 * midFade +
      rFine * 0.018 * nearFade -
      rLow * 0.012
    ) * (0.65 + 0.55 * gustPatch);
    vec3 normal = normalize(vec3(nx, 1.0, nz));

    // Grazing Fresnel mirror reflectivity
    float ndotv = max(dot(viewDir, normal), 0.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 2.8);

    // Analytical fjord mountain vs. open-sky mirror reflection:
    // Center & left-center reflect bright luminous sky + clouds through the glacial valley gap;
    // Right (north, z < -40) sits under the towering steep wooded mountainside shadow.
    vec3 refl = reflect(-viewDir, normal);
    float zRel = p.y - (-40.0); // negative = North (right side of lake), positive = South (left side)

    // Right-hand (North) towering mountainside casts a rich dark pine-emerald reflection on the right half
    float rightWallShadow = smoothstep(8.0, -48.0, zRel - (vShoreDist * 0.09) + rLow * 6.5);
    // Far-left (South) shore slope casts a narrower dark reflection along the extreme left waterline
    float leftWallShadow = smoothstep(42.0, 96.0, zRel + rMid * 5.0);
    float sideMountainCover = clamp(max(rightWallShadow * 0.94, leftWallShadow * 0.72), 0.0, 1.0);

    // Distant far-west cirque silhouette band right near the far lake shoreline
    float farCirqueBand = smoothstep(230.0, 410.0, vShoreDist) * (1.0 - smoothstep(0.05, 0.22, refl.y));

    // Crisp ripple wavelets tilt upward to catch bright sky glints even across rippled mid-lake water
    float rippleSkyCatch = smoothstep(-0.02, 0.16, refl.y + nx * 0.85);
    float skyVisible = clamp((1.0 - sideMountainCover) * (0.48 + 0.52 * rippleSkyCatch) * (1.0 - farCirqueBand * 0.55), 0.0, 1.0);

    // Luminous alpine sky mirror gradient (silvery-blue in afternoon, glowing peach-amber in golden hour)
    vec3 skyMirrorBase = mix(uSkyHorizon, uSkyZenith, smoothstep(0.02, 0.42, max(refl.y, 0.0)));
    // Soft overcast/sunlit cloud brightness modulation across the mirrored sky
    float cloudSheen = 0.86 + 0.18 * sin(p.x * 0.028 - p.y * 0.022 + 1.1);
    vec3 skyRefl = mix(skyMirrorBase, skyMirrorBase * 0.85 + vec3(0.22, 0.24, 0.27), 0.26) * cloudSheen;

    // Deep pine-emerald mountain reflection with subtle ripple-broken light variation
    vec3 mtnRefl = uMountainRefl * (0.85 + 0.25 * (0.5 + 0.5 * rLow));
    vec3 envRefl = mix(mtnRefl, skyRefl, skyVisible);

    // Translucent shallow pebble edge transitioning into deep alpine slate-emerald water
    float depthFrac = smoothstep(0.0, 20.0, vShoreDist);
    vec3 waterBody = mix(uWaterShallow, uWaterDeep, depthFrac);
    waterBody *= mix(1.0, 0.78, rightWallShadow * depthFrac);

    vec3 col = mix(waterBody, envRefl, clamp(0.32 + fresnel * 0.62, 0.0, 0.93));

    // Crisp shimmering horizontal ripple highlights (catching both open sky & foreground bright glints!)
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0001);
    float sunGlint = pow(ndoth, 84.0) * 1.1 + pow(ndoth, 16.0) * 0.22;

    // Fine horizontal sky-reflection shimmer across rippled mid/foreground water (matching inspiration photo!)
    float rippleCrest = smoothstep(0.28, 0.86, rMid * 0.55 + rFine * 0.45);
    float openWaterShimmer = rippleCrest * (0.35 + 0.65 * fresnel) * skyVisible * (0.35 + 0.65 * midFade);
    // Iconic bright foreground sunlit ripple breaks along lower-right edge (where ripples catch bright upper-right sky!)
    float rightEdgeSkyBreak =
      smoothstep(0.45, 0.92, rLow * 0.4 + rMid * 0.6) *
      rightWallShadow *
      (1.0 - smoothstep(6.0, 62.0, camDist)) *
      smoothstep(-58.0, -4.0, zRel);

    col += uSunColor * sunGlint * (0.35 + 0.65 * skyVisible);
    col += mix(skyRefl, uSunColor, 0.35) * openWaterShimmer * 0.28;
    col += mix(uSkyHorizon, uSunColor, 0.55) * rightEdgeSkyBreak * 0.72;

    // Delicate pale water-line lap shimmer right along the pebble beach
    float shoreLap = (1.0 - smoothstep(0.0, 2.2, abs(vShoreDist))) *
      (0.55 + 0.45 * sin(p.y * 0.95 + uTime * 1.8));
    col = mix(col, skyRefl * 0.75 + vec3(0.2), shoreLap * 0.26);

    // Match scene distance fog seamlessly
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    col = mix(col, uFogColor, fogFactor);

    // Translucent shallow beach edge -> deep opaque alpine water
    float alpha = smoothstep(-0.6, 1.8, vShoreDist) * mix(0.46, 0.97, smoothstep(0.0, 14.0, vShoreDist));
    gl_FragColor = vec4(col, alpha);
  }
`;

const ALPINE_WATER_PALETTES: Record<
  TimeOfDay,
  { deep: string; shallow: string; mountainRefl: string }
> = {
  morning: { deep: '#1e424d', shallow: '#528284', mountainRefl: '#223632' },
  afternoon: { deep: '#1c3f4c', shallow: '#4e8086', mountainRefl: '#1e332e' },
  golden: { deep: '#1a3240', shallow: '#466a6d', mountainRefl: '#1e2c2e' },
  dusk: { deep: '#122133', shallow: '#2f455c', mountainRefl: '#121c26' },
};

interface AlpineTreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tint: string;
}

/**
 * Generates scenic 3D alpine conifers and autumn-gold larches framing both sides of the
 * wooden staircase bluff and climbing the wooded north/south lakeside mountain slopes.
 */
function generateAlpineConifers(): AlpineTreeInstance[] {
  const rng = mulberry32(441982);
  const trees: AlpineTreeInstance[] = [];
  const maxTrees = IS_MOBILE_DEVICE ? 76 : 185;

  const alpineTints = [
    '#d9ead3', // deep spruce
    '#cde0cc', // dark alpine pine
    '#e4ecd8', // classic fir
    '#ebd696', // warm golden autumn larch (matching inspiration photo!)
    '#d9bc7a', // russet-gold larch
    '#c7d8c2', // shaded pine
  ];

  const tryPlace = (
    x: number,
    y: number,
    z: number,
    scale: number,
    minGap: number,
    sinkOffset: number
  ) => {
    if (trees.length >= maxTrees) return;
    if (isOnWoodStructure(x, z, 4.2)) return;
    if (y < ALPINE_LAKE_WATER_Y + 1.0) return;
    for (let i = 0; i < trees.length; i++) {
      if (Math.hypot(x - trees[i].x, z - trees[i].z) < minGap) return;
    }
    trees.push({
      x,
      y: y - sinkOffset,
      z,
      scale,
      rotY: rng() * Math.PI * 2,
      tint: alpineTints[Math.floor(rng() * alpineTints.length)],
    });
  };

  // 1. Framing alpine pines flanking both sides of the wooden staircase bluff (leaving a wide clear vista down the stairs)
  const bluffCount = Math.floor(maxTrees * 0.32);
  let guard = 0;
  while (trees.length < bluffCount && guard < bluffCount * 8) {
    guard++;
    const x = -250 - rng() * 52;
    const side = rng() < 0.5 ? -1 : 1;
    const z = STAIR_Z + side * (7.8 + rng() * 98);
    if (x < getAlpineLakeShoreX(z) + 3.8) continue;
    const y = getTerrainMeshHeight(x, z);
    tryPlace(x, y, z, 0.92 + rng() * 0.68, 7.2, 0.32);
  }

  // 2. Lush alpine spruce & golden-larch forest climbing the steep North & South fjord mountainsides
  guard = 0;
  while (trees.length < maxTrees && guard < maxTrees * 14) {
    guard++;
    const x = -330 - rng() * 315;
    const isNorth = rng() < 0.62;
    const z = isNorth
      ? ALPINE_LAKE_CENTER_Z - (96 + rng() * 155)
      : ALPINE_LAKE_CENTER_Z + (98 + rng() * 135);
    const y = getAlpineMountainHeight(x, z);
    // Cascade conifers down right to the top edge of the lower-right pale limestone cliff band (y >= 21)
    const minY = isNorth && x > -635 ? 21.0 : 5.0;
    if (y < minY || y > 122.0) continue;
    tryPlace(x, y, z, 1.2 + rng() * 1.1, 8.2, 1.2);
  }

  return trees;
}

export const AlpineLakeWorld: React.FC<AlpineLakeWorldProps> = React.memo(
  ({ timeOfDay, paused = false }) => {
    const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);
    const coniferFoliageRef = useRef<THREE.InstancedMesh>(null);
    const windUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

    const assets = useMemo(() => {
      const mountainsGeo = createAlpineMountainsGeometry();
      const mountainsMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.93,
        metalness: 0.02,
        envMapIntensity: 0,
      });
      applyAlpineMountainShader(mountainsMat);

      const stairsAndPierGeo = createWoodenStairsAndPierGeometry();
      const woodMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0,
      });

      const beachRocksGeo = createAlpineBeachRocksGeometry();
      const rockMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.03,
        envMapIntensity: 0,
      });

      const lakeWaterGeo = createAlpineLakeWaterGeometry();
      const initPreset = TIME_OF_DAY_PRESETS[timeOfDay];
      const initWater = ALPINE_WATER_PALETTES[timeOfDay];
      const waterUniforms = {
        uTime: { value: 0 },
        uSunDir: {
          value: new THREE.Vector3(
            initPreset.sunDirection[0],
            initPreset.sunDirection[1],
            initPreset.sunDirection[2]
          ).normalize(),
        },
        uSunColor: { value: new THREE.Color(initPreset.sunColor) },
        uSkyHorizon: { value: new THREE.Color(initPreset.skyHorizon) },
        uSkyZenith: { value: new THREE.Color(initPreset.skyZenith) },
        uWaterDeep: { value: new THREE.Color(initWater.deep) },
        uWaterShallow: { value: new THREE.Color(initWater.shallow) },
        uMountainRefl: { value: new THREE.Color(initWater.mountainRefl) },
        uFogColor: { value: new THREE.Color(initPreset.fogColor) },
        uFogNear: { value: 240.0 },
        uFogFar: { value: 1200.0 },
      };

      const lakeWaterMat = new THREE.ShaderMaterial({
        uniforms: waterUniforms,
        vertexShader: ALPINE_WATER_VERTEX_SHADER,
        fragmentShader: ALPINE_WATER_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
      });

      const coniferTree = createConiferTreeGeometries();
      const coniferTrunkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0,
      });
      const coniferFoliageMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.01,
        envMapIntensity: 0,
      });
      applyMeadowWind(coniferFoliageMat, windUniforms, 0.03, 'alpine-conifer', 0, false);

      return {
        mountainsGeo,
        mountainsMat,
        stairsAndPierGeo,
        woodMat,
        beachRocksGeo,
        rockMat,
        lakeWaterGeo,
        lakeWaterMat,
        waterUniforms,
        coniferTree,
        coniferTrunkMat,
        coniferFoliageMat,
        dispose: () => {
          mountainsGeo.dispose();
          mountainsMat.dispose();
          stairsAndPierGeo.dispose();
          woodMat.dispose();
          beachRocksGeo.dispose();
          rockMat.dispose();
          lakeWaterGeo.dispose();
          lakeWaterMat.dispose();
          coniferTree.dispose();
          coniferTrunkMat.dispose();
          coniferFoliageMat.dispose();
        },
      };
    }, [windUniforms]);

    useEffect(() => {
      return () => {
        assets.dispose();
      };
    }, [assets]);

    const alpineConifers = useMemo(() => generateAlpineConifers(), []);

    useEffect(() => {
      const trunkMesh = coniferTrunkRef.current;
      const foliageMesh = coniferFoliageRef.current;
      if (!trunkMesh || !foliageMesh) return;

      const mat = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const euler = new THREE.Euler();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();

      for (let i = 0; i < alpineConifers.length; i++) {
        const t = alpineConifers[i];
        pos.set(t.x, t.y, t.z);
        euler.set(0, t.rotY, 0);
        quat.setFromEuler(euler);
        scl.set(t.scale, t.scale * (0.95 + (i % 4) * 0.04), t.scale);
        mat.compose(pos, quat, scl);
        trunkMesh.setMatrixAt(i, mat);
        foliageMesh.setMatrixAt(i, mat);
        foliageMesh.setColorAt(i, col.set(t.tint));
      }
      trunkMesh.instanceMatrix.needsUpdate = true;
      foliageMesh.instanceMatrix.needsUpdate = true;
      if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
    }, [alpineConifers]);

    const waterTargets = useMemo(() => {
      const p = TIME_OF_DAY_PRESETS[timeOfDay];
      const w = ALPINE_WATER_PALETTES[timeOfDay];
      return {
        sunDir: new THREE.Vector3(p.sunDirection[0], p.sunDirection[1], p.sunDirection[2]).normalize(),
        sunColor: new THREE.Color(p.sunColor),
        skyHorizon: new THREE.Color(p.skyHorizon),
        skyZenith: new THREE.Color(p.skyZenith),
        deep: new THREE.Color(w.deep),
        shallow: new THREE.Color(w.shallow),
        mountainRefl: new THREE.Color(w.mountainRefl),
        fogColor: new THREE.Color(p.fogColor),
      };
    }, [timeOfDay]);

    useFrame((state, delta) => {
      if (paused) return;
      const t = state.clock.getElapsedTime();
      const dt = Math.min(delta, 0.1);
      const blend = 1 - Math.exp(-3.2 * dt);

      windUniforms.uTime.value = t;
      const u = assets.waterUniforms;
      u.uTime.value = t;
      u.uSunDir.value.lerp(waterTargets.sunDir, blend).normalize();
      u.uSunColor.value.lerp(waterTargets.sunColor, blend);
      u.uSkyHorizon.value.lerp(waterTargets.skyHorizon, blend);
      u.uSkyZenith.value.lerp(waterTargets.skyZenith, blend);
      u.uWaterDeep.value.lerp(waterTargets.deep, blend);
      u.uWaterShallow.value.lerp(waterTargets.shallow, blend);
      u.uMountainRefl.value.lerp(waterTargets.mountainRefl, blend);
      u.uFogColor.value.lerp(waterTargets.fogColor, blend);
    });

    if (paused) return null;

    return (
      <group>
        {/* Surrounding Sculpted Alpine Mountains (Limestone Cliffs, Pine/Larch Slopes, Snow-Dusted Peaks) */}
        <mesh
          geometry={assets.mountainsGeo}
          material={assets.mountainsMat}
          receiveShadow
          frustumCulled={false}
        />

        {/* 28-Step Weathered Cedar Wooden Staircase, Mid-Landing Bench, & Lakeside Viewing Pier */}
        <mesh
          geometry={assets.stairsAndPierGeo}
          material={assets.woodMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
          frustumCulled={false}
        />

        {/* Alpine Pebble-Shore Granite Boulders & Cobbles */}
        <mesh
          geometry={assets.beachRocksGeo}
          material={assets.rockMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
          frustumCulled={false}
        />

        {/* Mirror-Like Alpine Fjord Lake Water Surface */}
        <mesh
          position={[0, ALPINE_LAKE_WATER_Y, 0]}
          geometry={assets.lakeWaterGeo}
          material={assets.lakeWaterMat}
          renderOrder={2}
          frustumCulled={false}
        />

        {/* Alpine Spruce & Golden Autumn Larch Trees Framing the Bluff & Lower Mountain Flanks */}
        {alpineConifers.length > 0 && (
          <>
            <instancedMesh
              ref={coniferTrunkRef}
              args={[assets.coniferTree.trunk, assets.coniferTrunkMat, alpineConifers.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
            <instancedMesh
              ref={coniferFoliageRef}
              args={[assets.coniferTree.foliage, assets.coniferFoliageMat, alpineConifers.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
          </>
        )}
      </group>
    );
  }
);
