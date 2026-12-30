import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FROZEN_LAKE_CENTER,
  FROZEN_LAKE_ICE_Y,
  FROZEN_LAKE_RX,
  FROZEN_LAKE_RZ,
  SNOW_TRAIL_FORK,
  getFrozenLakeNormDist,
  isInsideFrozenLake,
  getDistanceToSnowTrail,
  getDistanceToFootpath,
  getSnowFactor,
  getTerrainMeshHeight,
  isInsideDarkForest,
} from './terrainUtils';
import { mulberry32, applyMeadowWind } from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface SnowyHighlandsWorldProps {
  timeOfDay: TimeOfDay;
  playerPosRef?: React.MutableRefObject<THREE.Vector3>;
  paused?: boolean;
}

const LANTERN_POS = { x: 247.3, z: -196.2 };
const BENCH_POS = { x: 249.8, z: -196.2 };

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
 * Builds a tapered curving wood limb/trunk with vertex colors and optional birch lenticel streaks.
 */
function buildBranch(
  points: THREE.Vector3[],
  baseR: number,
  tipR: number,
  radSegs: number,
  tubSegs: number,
  botHex: string,
  topHex: string,
  isBirch = false
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubSegs, false);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cBot = new THREE.Color(botHex);
  const cTop = new THREE.Color(topHex);
  const darkMark = new THREE.Color('#2c2e33');
  const tmp = new THREE.Color();
  const pt = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  for (let i = 0; i <= tubSegs; i++) {
    const t = i / tubSegs;
    curve.getPointAt(t, pt);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    const flare = t < 0.16 ? 1 + Math.pow(1 - t / 0.16, 2) * 0.32 : 1;
    const rBase = THREE.MathUtils.lerp(baseR, tipR, Math.pow(t, 0.85)) * flare;

    for (let j = 0; j <= radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const r = rBase * (1 + 0.06 * Math.sin(ang * 3 + t * 5));
      positions.push(
        pt.x + r * (cosA * N.x + sinA * B.x),
        pt.y + r * (cosA * N.y + sinA * B.y),
        pt.z + r * (cosA * N.z + sinA * B.z)
      );

      tmp.lerpColors(cBot, cTop, t);
      if (isBirch) {
        // Classic horizontal dark charcoal birch bark lenticels + dark scarred base
        const knot = Math.sin(t * 27.0 + Math.sin(ang * 2.0) * 1.6);
        const streak = THREE.MathUtils.smoothstep(knot, 0.72, 0.96);
        const baseBark = 1 - THREE.MathUtils.smoothstep(t, 0.0, 0.16);
        tmp.lerp(darkMark, Math.max(streak * 0.65, baseBark * 0.68));
      } else {
        const tone = 0.88 + 0.18 * (0.5 + 0.5 * Math.sin(ang * 2 + t * 7));
        tmp.multiplyScalar(tone);
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < tubSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return normalizeForMerge(geo);
}

/**
 * Handcrafted alpine blue-spruce heavily laden with thick sculpted snow pillows draped
 * across every scalloped bough tier.
 */
function createSnowConiferGeometries(): {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
  dispose: () => void;
} {
  const trunk = buildBranch(
    [
      new THREE.Vector3(0, -0.45, 0),
      new THREE.Vector3(0.04, 2.8, -0.02),
      new THREE.Vector3(-0.02, 6.2, 0.03),
      new THREE.Vector3(0, 9.6, 0),
    ],
    0.36,
    0.06,
    6,
    5,
    '#32231a',
    '#4d382a'
  );

  const foliageParts: THREE.BufferGeometry[] = [];
  const tierCount = 7;
  const darkSpruce = new THREE.Color('#162c28');
  const midSpruce = new THREE.Color('#27473f');
  const frostNeedle = new THREE.Color('#476e66');
  const snowShadow = new THREE.Color('#cde0f2');
  const snowBright = new THREE.Color('#f7fbff');
  const tmpCol = new THREE.Color();

  for (let t = 0; t < tierCount; t++) {
    const frac = t / (tierCount - 1);
    const tierY = 2.1 + frac * 7.6;
    const radius = THREE.MathUtils.lerp(3.15, 0.68, Math.pow(frac, 0.86));
    const height = THREE.MathUtils.lerp(2.5, 1.9, frac);
    const radialSegs = t < 4 ? 10 : 8;
    const yawOffset = t * 0.72;
    const cosY = Math.cos(yawOffset);
    const sinY = Math.sin(yawOffset);

    // 1. Deep dark evergreen spruce bough skirt
    const bough = normalizeForMerge(new THREE.ConeGeometry(radius, height, radialSegs, 2, false));
    const bPos = bough.attributes.position;
    const bCols = new Float32Array(bPos.count * 3);

    for (let v = 0; v < bPos.count; v++) {
      let vx = bPos.getX(v);
      let vy = bPos.getY(v);
      let vz = bPos.getZ(v);
      const ang = Math.atan2(vz, vx);
      const r = Math.hypot(vx, vz);
      const localH = THREE.MathUtils.clamp((vy + height * 0.5) / height, 0, 1);

      if (r > 0.05) {
        const lobe = 1 + 0.19 * Math.sin(ang * 5 + yawOffset) + 0.09 * Math.cos(ang * 3 - t);
        vx *= lobe;
        vz *= lobe;
        if (localH < 0.36) {
          vy -= (1 - localH / 0.36) * 0.34 * (0.65 + 0.35 * Math.sin(ang * 5 + yawOffset));
        }
      }

      const rx = vx * cosY - vz * sinY;
      const rz = vx * sinY + vz * cosY;
      bPos.setXYZ(v, rx, vy + tierY, rz);

      const light = THREE.MathUtils.clamp(frac * 0.42 + localH * 0.58, 0, 1);
      if (light < 0.5) {
        tmpCol.lerpColors(darkSpruce, midSpruce, light / 0.5);
      } else {
        tmpCol.lerpColors(midSpruce, frostNeedle, (light - 0.5) / 0.5);
      }
      bCols[v * 3] = tmpCol.r;
      bCols[v * 3 + 1] = tmpCol.g;
      bCols[v * 3 + 2] = tmpCol.b;
    }
    bough.setAttribute('color', new THREE.BufferAttribute(bCols, 3));
    bough.computeVertexNormals();
    foliageParts.push(bough);

    // 2. Sculpted pillow of crisp white snow resting thickly atop each scalloped bough tier
    const snowCap = normalizeForMerge(
      new THREE.ConeGeometry(radius * 0.94, height * 0.74, radialSegs, 2, false)
    );
    const sPos = snowCap.attributes.position;
    const sCols = new Float32Array(sPos.count * 3);

    for (let v = 0; v < sPos.count; v++) {
      let vx = sPos.getX(v);
      let vy = sPos.getY(v);
      let vz = sPos.getZ(v);
      const ang = Math.atan2(vz, vx);
      const r = Math.hypot(vx, vz);
      const localH = THREE.MathUtils.clamp((vy + height * 0.37) / (height * 0.74), 0, 1);

      if (r > 0.05) {
        // Match scalloped evergreen lobes with soft organic snow overhang
        const lobe = 1 + 0.19 * Math.sin(ang * 5 + yawOffset) + 0.09 * Math.cos(ang * 3 - t);
        const pillow = 1 + 0.05 * Math.sin(localH * Math.PI);
        vx *= lobe * pillow;
        vz *= lobe * pillow;
        if (localH < 0.32) {
          vy -= (1 - localH / 0.32) * 0.22 * (0.6 + 0.4 * Math.sin(ang * 5 + yawOffset));
        }
      }

      const rx = vx * cosY - vz * sinY;
      const rz = vx * sinY + vz * cosY;
      sPos.setXYZ(v, rx, vy + tierY + height * 0.19, rz);

      // Luminous bright snow crest grading to pale cool blue-white shadow along bottom snow lip
      const snowLight = THREE.MathUtils.clamp(localH * 0.72 + frac * 0.28, 0, 1);
      tmpCol.lerpColors(snowShadow, snowBright, snowLight);
      sCols[v * 3] = tmpCol.r;
      sCols[v * 3 + 1] = tmpCol.g;
      sCols[v * 3 + 2] = tmpCol.b;
    }
    snowCap.setAttribute('color', new THREE.BufferAttribute(sCols, 3));
    snowCap.computeVertexNormals();
    foliageParts.push(snowCap);
  }

  const foliage = mergeGeometries(foliageParts, false);
  foliageParts.forEach((p) => p.dispose());
  foliage.computeVertexNormals();

  return {
    trunk,
    foliage,
    dispose: () => {
      trunk.dispose();
      foliage.dispose();
    },
  };
}

/**
 * Slender frost-bare winter silver birch with papery white-black bark and airy upper branches.
 */
function createWinterBirchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Primary slender curved white birch trunk
  parts.push(
    buildBranch(
      [
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(0.14, 2.2, -0.08),
        new THREE.Vector3(-0.08, 4.8, 0.12),
        new THREE.Vector3(0.12, 7.6, -0.06),
        new THREE.Vector3(-0.04, 9.8, 0.05),
      ],
      0.21,
      0.045,
      6,
      8,
      '#d8dde3',
      '#edf2f7',
      true
    )
  );

  // Delicate reaching frosted winter boughs & upper forks
  const limbs: [number, number, number, number][] = [
    [0.4, 3.6, 2.3, 6.2],
    [1.8, 4.2, 2.1, 6.9],
    [3.1, 4.9, 2.4, 7.6],
    [4.6, 5.5, 2.0, 8.2],
    [5.7, 6.4, 1.8, 9.1],
    [2.4, 7.1, 1.4, 9.7],
    [0.9, 7.8, 1.2, 10.1],
  ];

  for (const [ang, y0, reach, y1] of limbs) {
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    const mid = new THREE.Vector3(cx * reach * 0.56, THREE.MathUtils.lerp(y0, y1, 0.55), cz * reach * 0.56);
    const tip = new THREE.Vector3(cx * reach, y1, cz * reach);
    parts.push(
      buildBranch(
        [new THREE.Vector3(0, y0, 0), mid, tip],
        0.075,
        0.018,
        4,
        4,
        '#cbd5e1',
        '#e8f1f8',
        true
      )
    );
    // Secondary fine frost-dusted twig fork
    const twigAng = ang + 0.52;
    const twigTip = new THREE.Vector3(
      mid.x + Math.cos(twigAng) * reach * 0.48,
      y1 - 0.15,
      mid.z + Math.sin(twigAng) * reach * 0.48
    );
    parts.push(
      buildBranch([mid, twigTip], 0.036, 0.012, 4, 3, '#b8c4d0', '#e2ecf5', false)
    );
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds scattered snow-capped blue-gray granite boulders framing the Frozen Lake shoreline
 * and lining the snowy woods trail.
 */
function createSnowRocksGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(842109);
  const parts: THREE.BufferGeometry[] = [];
  const rockCount = IS_MOBILE_DEVICE ? 38 : 74;

  const darkSlate = new THREE.Color('#475569');
  const midGranite = new THREE.Color('#64748b');
  const snowCapCol = new THREE.Color('#eef6ff');
  const tmpCol = new THREE.Color();

  const addSnowBoulder = (x: number, z: number, rad: number) => {
    const y = getTerrainMeshHeight(x, z);
    const rock = normalizeForMerge(new THREE.IcosahedronGeometry(rad, 1));
    const p = rock.attributes.position;
    const nAttr = rock.attributes.normal;
    const cols = new Float32Array(p.count * 3);

    const sx = 0.95 + rng() * 0.72;
    const sy = 0.52 + rng() * 0.42;
    const sz = 0.9 + rng() * 0.65;
    const yaw = rng() * Math.PI * 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let v = 0; v < p.count; v++) {
      let lx = p.getX(v) * sx;
      let ly = p.getY(v) * sy;
      let lz = p.getZ(v) * sz;
      const bump = 0.9 + 0.14 * Math.sin(lx * 3.1 + lz * 2.7);
      lx *= bump;
      ly *= bump;
      lz *= bump;

      const rx = lx * cosY - lz * sinY;
      const rz = lx * sinY + lz * cosY;
      p.setXYZ(v, rx + x, ly + y + rad * sy * 0.3, rz + z);
    }
    rock.computeVertexNormals();
    const norm = rock.attributes.normal;
    for (let v = 0; v < p.count; v++) {
      const ny = THREE.MathUtils.clamp(norm.getY(v), 0, 1);
      const rockShade = 0.8 + 0.25 * ny;
      tmpCol.lerpColors(darkSlate, midGranite, THREE.MathUtils.clamp(ny * 1.2, 0, 1)).multiplyScalar(rockShade);
      // Thick crisp white snow mantle resting on upward-facing granite surfaces
      const snowCapMask = THREE.MathUtils.smoothstep(ny, 0.46, 0.74);
      tmpCol.lerp(snowCapCol, snowCapMask * 0.94);
      cols[v * 3] = tmpCol.r;
      cols[v * 3 + 1] = tmpCol.g;
      cols[v * 3 + 2] = tmpCol.b;
    }
    void nAttr;
    rock.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(rock);
  };

  // 1. Scenic snow-capped boulders ringing the Frozen Lake banks (keeping south overlook & trail entry open)
  const shoreRockCount = Math.floor(rockCount * 0.62);
  for (let i = 0; i < shoreRockCount; i++) {
    const theta = (i / shoreRockCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const organic =
      1 +
      0.11 * Math.cos(theta * 2 - 0.45) +
      0.07 * Math.sin(theta * 3 + 0.85) +
      0.04 * Math.cos(theta * 4 - 1.2);
    const rScale = (1.02 + rng() * 0.16) * organic;
    const x = FROZEN_LAKE_CENTER.x + Math.cos(theta) * FROZEN_LAKE_RX * rScale;
    const z = FROZEN_LAKE_CENTER.z + Math.sin(theta) * FROZEN_LAKE_RZ * rScale;
    // Keep the trail entrance and bench/lantern overlook inviting & clear
    if (Math.hypot(x - BENCH_POS.x, z - BENCH_POS.z) < 7.5) continue;
    if (getDistanceToSnowTrail(x, z) < 3.6) continue;
    addSnowBoulder(x, z, 0.55 + Math.pow(rng(), 1.4) * 1.55);
  }

  // 2. Trailside and woodland snowy outcrops
  let placed = 0;
  let guard = 0;
  const extraCount = rockCount - shoreRockCount;
  while (placed < extraCount && guard < extraCount * 10) {
    guard++;
    const x = 165 + rng() * 165;
    const z = -108 - rng() * 190;
    if (getSnowFactor(x, z) < 0.5) continue;
    if (isInsideFrozenLake(x, z, 4.0)) continue;
    if (getDistanceToSnowTrail(x, z) < 3.5) continue;
    if (Math.hypot(x - BENCH_POS.x, z - BENCH_POS.z) < 7.0) continue;
    addSnowBoulder(x, z, 0.45 + Math.pow(rng(), 1.5) * 1.35);
    placed++;
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds the cozy winter lakeside overlook accent at the south shore of the Frozen Lake:
 * - Snow-dusted weathered cedar bench facing north across the frozen ice & snow ridges
 * - Carved stone winter lantern housing beside the bench
 * - Pair of snow-capped weathered timber shore posts marking the ice edge
 */
function createWinterOverlookPropsGeometry(): {
  solid: THREE.BufferGeometry;
  lanternGlow: THREE.BufferGeometry;
  dispose: () => void;
} {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Snow-Dusted Cedar Overlook Bench at BENCH_POS facing North (-Z) across the Frozen Lake
  const by = getTerrainMeshHeight(BENCH_POS.x, BENCH_POS.z);
  const bx = BENCH_POS.x;
  const bz = BENCH_POS.z;

  // Heavy timber bench legs
  for (const lx of [-0.95, 0.95]) {
    const leg = paintBox(0.16, 0.56, 0.52, '#735b45', '#423326');
    leg.translate(bx + lx, by + 0.24, bz);
    parts.push(leg);
    // Backrest support uprights
    const backPost = paintBox(0.12, 0.58, 0.12, '#7c624a', '#4d3b2c');
    backPost.rotateX(0.14);
    backPost.translate(bx + lx, by + 0.72, bz + 0.24);
    parts.push(backPost);
  }
  // Bench seat planks
  for (const sz of [-0.13, 0.13]) {
    const seat = paintBox(2.45, 0.085, 0.23, '#9c7d5e', '#634d39');
    seat.translate(bx, by + 0.54, bz + sz);
    parts.push(seat);
  }
  // Backrest slats
  for (const sy of [0.78, 0.98]) {
    const slat = paintBox(2.45, 0.14, 0.075, '#96775a', '#5f4a37');
    slat.rotateX(0.14);
    slat.translate(bx, by + sy, bz + 0.26);
    parts.push(slat);
  }
  // Soft drifted snow pillows resting on the bench backrest top & seat corners
  const topSnow = paintBox(2.38, 0.07, 0.12, '#f8fbff', '#d6e6f5');
  topSnow.translate(bx, by + 1.07, bz + 0.27);
  parts.push(topSnow);
  for (const sx of [-0.88, 0.92]) {
    const cornerSnow = paintBox(0.56, 0.06, 0.36, '#f6faff', '#d3e4f4');
    cornerSnow.translate(bx + sx, by + 0.60, bz - 0.04);
    parts.push(cornerSnow);
  }

  // 2. Carved Stone Winter Lantern beside the bench (warm amber beacon across the snow!)
  const ly = getTerrainMeshHeight(LANTERN_POS.x, LANTERN_POS.z);
  const lx = LANTERN_POS.x;
  const lz = LANTERN_POS.z;

  const plinth = paintBox(0.66, 0.22, 0.66, '#7c8794', '#4e5966');
  plinth.translate(lx, ly + 0.08, lz);
  parts.push(plinth);
  const pillar = paintBox(0.32, 0.88, 0.32, '#86919e', '#586370');
  pillar.translate(lx, ly + 0.62, lz);
  parts.push(pillar);
  const platform = paintBox(0.56, 0.12, 0.56, '#94a0ad', '#626d7a');
  platform.translate(lx, ly + 1.11, lz);
  parts.push(platform);
  // Four corner lantern window mullions framing the glowing lantern fire
  for (const mx of [-0.18, 0.18]) {
    for (const mz of [-0.18, 0.18]) {
      const mullion = paintBox(0.065, 0.40, 0.065, '#64707d', '#3e4752');
      mullion.translate(lx + mx, ly + 1.36, lz + mz);
      parts.push(mullion);
    }
  }
  // Curved pagoda-style stone lantern roof cap + crisp snow cap
  const roofLower = paintBox(0.76, 0.11, 0.76, '#84909d', '#545f6b');
  roofLower.translate(lx, ly + 1.61, lz);
  parts.push(roofLower);
  const roofUpper = paintBox(0.52, 0.12, 0.52, '#919da9', '#616d7a');
  roofUpper.translate(lx, ly + 1.72, lz);
  parts.push(roofUpper);
  const roofSnow = paintBox(0.72, 0.085, 0.72, '#fafdff', '#d4e5f5');
  roofSnow.translate(lx, ly + 1.71, lz);
  parts.push(roofSnow);
  const roofTipSnow = paintBox(0.36, 0.09, 0.36, '#ffffff', '#dceaf8');
  roofTipSnow.translate(lx, ly + 1.81, lz);
  parts.push(roofTipSnow);

  // 3. Pair of frost-capped rustic timber posts flanking the trail entry onto the frozen lake ice
  const postCoords: [number, number][] = [
    [245.4, -196.4],
    [254.2, -197.2],
  ];
  for (const [px, pz] of postCoords) {
    const py = getTerrainMeshHeight(px, pz);
    const post = paintBox(0.24, 1.15, 0.24, '#7b6149', '#423326');
    post.translate(px, py + 0.46, pz);
    parts.push(post);
    const snowHat = paintBox(0.29, 0.09, 0.29, '#f9fcff', '#d5e6f5');
    snowHat.translate(px, py + 1.07, pz);
    parts.push(snowHat);
  }

  // Warm glowing amber lantern glass core (separate emissive/basic mesh)
  const glow = new THREE.BoxGeometry(0.29, 0.34, 0.29);
  glow.translate(lx, ly + 1.36, lz);

  const solid = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  solid.computeVertexNormals();

  return {
    solid,
    lanternGlow: glow,
    dispose: () => {
      solid.dispose();
      glow.dispose();
    },
  };
}

/**
 * Builds the organic multi-ring walkable Frozen Lake ice surface geometry with radial edge
 * attribute (0 = deep lake center, 1 = snow-drifted shoreline).
 */
function createFrozenLakeIceGeometry(): THREE.BufferGeometry {
  const rings = IS_MOBILE_DEVICE ? 12 : 18;
  const segs = IS_MOBILE_DEVICE ? 48 : 72;
  const positions: number[] = [];
  const edgeFactors: number[] = [];
  const indices: number[] = [];

  // Center vertex
  positions.push(0, 0, 0);
  edgeFactors.push(0);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    for (let s = 0; s < segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      const organic =
        1 +
        0.11 * Math.cos(theta * 2 - 0.45) +
        0.07 * Math.sin(theta * 3 + 0.85) +
        0.04 * Math.cos(theta * 4 - 1.2);
      // Extend 3% past shore contour so snow-feathered ice edge tucks cleanly into the snowy bank
      const dx = Math.cos(theta) * FROZEN_LAKE_RX * organic * 1.03 * frac;
      const dz = Math.sin(theta) * FROZEN_LAKE_RZ * organic * 1.03 * frac;
      positions.push(dx, 0, dz);
      edgeFactors.push(frac);
    }
  }

  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(0, 1 + next, 1 + s);
  }
  for (let r = 1; r < rings; r++) {
    const ringStart = 1 + (r - 1) * segs;
    const nextRingStart = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      indices.push(ringStart + s, ringStart + next, nextRingStart + s);
      indices.push(ringStart + next, nextRingStart + next, nextRingStart + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeFactors, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const FROZEN_ICE_VERTEX_SHADER = /* glsl */ `
  attribute float aEdge;
  varying vec3 vWorldPos;
  varying float vEdge;

  void main() {
    vEdge = aEdge;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Glassy alpine frozen lake shader (Mali-G715 mobile safe, zero dynamic loops):
 * - Deep translucent glacial blue-teal ice interior with parallax frozen bubble streaks
 * - Crisp aperiodic hairline pressure cracks catching bright sunlight
 * - Wind-swept snowdrifts & frosted rime along the shoreline and scattered gently over the ice
 * - Grazing Fresnel sky mirror reflection + sunlit ice specular sheen + scene fog integration
 */
const FROZEN_ICE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uIceDeep;
  uniform vec3 uIceShallow;
  uniform vec3 uSnowTint;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying float vEdge;

  float iceHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float iceNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = iceHash(i);
    float b = iceHash(i + vec2(1.0, 0.0));
    float c = iceHash(i + vec2(0.0, 1.0));
    float d = iceHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float iceFbm(vec2 p) {
    float v = 0.0;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    v += 0.55 * iceNoise(p);
    p = rot * p * 2.07 + vec2(11.3, -7.9);
    v += 0.30 * iceNoise(p);
    p = rot * p * 2.11 + vec2(-5.4, 15.2);
    v += 0.15 * iceNoise(p);
    return v;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 viewDir = viewVec / max(camDist, 0.0001);

    // Subtle parallax offset into the frozen lake slab for realistic clear-ice depth
    vec2 subP = p - viewDir.xz * (0.45 / max(viewDir.y, 0.28));

    // Aperiodic internal ice clouds, frozen depth variation & trapped winter air-bubble wisps
    float depthFbm = iceFbm(subP * 0.075);
    float bubbleWisps = smoothstep(0.60, 0.88, iceFbm(subP * 0.38 + vec2(depthFbm * 1.4, -depthFbm * 1.1)));
    float shoreFrost = smoothstep(0.66, 0.98, vEdge + (depthFbm - 0.5) * 0.18);

    // Crisp multi-angle aperiodic hairline ice pressure cracks (zero periodic grid!)
    vec2 warp = vec2(iceFbm(p * 0.085), iceFbm(p * 0.085 + vec2(23.1, -17.4))) - 0.5;
    vec2 cpA = p * 0.115 + warp * 1.45;
    vec2 cpB = mat2(0.68, -0.73, 0.73, 0.68) * p * 0.185 - warp * 1.15;
    vec2 cpC = mat2(0.32, 0.95, -0.95, 0.32) * p * 0.27 + warp * 0.75;
    float ridgeA = 1.0 - abs(iceNoise(cpA) * 2.0 - 1.0);
    float ridgeB = 1.0 - abs(iceNoise(cpB) * 2.0 - 1.0);
    float ridgeC = 1.0 - abs(iceNoise(cpC) * 2.0 - 1.0);
    // Razor-sharp crystalline hairline fractures + subtle translucent subsurface fissure edge
    float crackCoreA = smoothstep(0.955, 0.996, ridgeA);
    float crackSubA = smoothstep(0.89, 0.968, ridgeA) * 0.24;
    float crackCoreB = smoothstep(0.962, 0.997, ridgeB) * 0.80;
    float crackMicro = smoothstep(0.972, 0.998, ridgeC) * 0.45;
    float nearCrackFade = 1.0 - smoothstep(22.0, 115.0, camDist);
    float cracks = clamp((crackCoreA + crackSubA + crackCoreB + crackMicro) * (0.42 + 0.58 * nearCrackFade), 0.0, 1.0);

    // Wind-blown snow patches drifted lightly across the ice + thicker snow collar along shoreline
    float driftPatch = smoothstep(0.61, 0.85, iceFbm(p * 0.055 + vec2(4.2, -9.1)));
    float snowCover = clamp(max(shoreFrost * 0.92, driftPatch * 0.48), 0.0, 1.0);

    // Subtle bumpy ice micro-normal (smoother on bare glassy ice, rougher on frost/snow patches)
    float nSampleA = iceFbm(p * 0.55);
    float nSampleB = iceFbm(p * 0.55 + vec2(0.35, 0.0));
    float nSampleC = iceFbm(p * 0.55 + vec2(0.0, 0.35));
    float roughScale = mix(0.07, 0.24, snowCover);
    vec3 normal = normalize(vec3((nSampleA - nSampleB) * roughScale, 1.0, (nSampleA - nSampleC) * roughScale));

    // Grazing Fresnel sky reflection on clear glacial ice (balanced so glacial blue always reads cleanly)
    float ndotv = max(dot(viewDir, normal), 0.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.4);
    vec3 refl = reflect(-viewDir, normal);
    vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.02, 0.42, max(refl.y, 0.0)));

    // Deep glacial teal-blue ice core transitioning toward pale frosty sky-blue near shallow shoreline
    vec3 iceBody = mix(uIceDeep, uIceShallow, clamp(depthFbm * 0.46 + vEdge * 0.54, 0.0, 1.0));
    iceBody = mix(iceBody, uSnowTint * 0.95, bubbleWisps * 0.26);

    float glossRefl = clamp((0.14 + fresnel * 0.36) * (1.0 - snowCover * 0.82), 0.0, 0.52);
    vec3 col = mix(iceBody, skyRefl, glossRefl);

    // Crisp luminous white-cyan hairline pressure cracks etched into the clear ice
    vec3 crackCol = mix(vec3(0.82, 0.94, 1.0), uSunColor * 0.25 + vec3(0.76), 0.35);
    col = mix(col, crackCol, cracks * (1.0 - snowCover * 0.72) * 0.82);

    // Blend wind-swept snow patches & frosted rime over the ice
    float snowGrain = 0.92 + 0.12 * iceNoise(p * 2.2);
    col = mix(col, uSnowTint * snowGrain, snowCover * 0.88);

    // Sunlit specular sheen gliding across bare glassy ice + micro ice-crystal glint
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0001);
    float iceSpec = (pow(ndoth, 96.0) * 1.1 + pow(ndoth, 22.0) * 0.16) * (1.0 - snowCover * 0.75);
    col += uSunColor * iceSpec;

    // Match scene distance fog seamlessly
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    col = mix(col, uFogColor, fogFactor);

    // Glassy translucent ice center (showing dark blue lakebed below) -> opaque frosted shore edge
    float alpha = mix(0.86, 0.98, clamp(snowCover + vEdge * 0.35, 0.0, 1.0))
      * (1.0 - smoothstep(0.97, 1.02, vEdge));
    gl_FragColor = vec4(col, alpha);
  }
`;

const FROZEN_ICE_PALETTES: Record<
  TimeOfDay,
  { deep: string; shallow: string; snowTint: string }
> = {
  morning: { deep: '#245878', shallow: '#84bce0', snowTint: '#eff6ff' },
  afternoon: { deep: '#1e5478', shallow: '#76b8de', snowTint: '#f4f9ff' },
  golden: { deep: '#225274', shallow: '#7cb5d8', snowTint: '#edf5fc' },
  dusk: { deep: '#163048', shallow: '#4e7596', snowTint: '#ccdcf0' },
};

const SNOWFALL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uOrigin;
  uniform float uSpanXZ;
  uniform float uSpanY;
  uniform float uPointScale;

  attribute float aSeed;
  attribute float aSize;

  varying float vFade;

  void main() {
    vec3 p = position;
    // Gentle falling snow velocity + lazy sideways winter swirl
    float fallSpeed = 1.65 + aSeed * 1.35;
    p.y -= uTime * fallSpeed;
    p.x += sin(uTime * 0.55 + aSeed * 19.3) * 1.85 + uTime * 0.35;
    p.z += cos(uTime * 0.48 + aSeed * 27.1) * 1.65;

    // Wrap toroidally inside a smooth box centered on the player camera
    vec3 rel = p - uOrigin;
    rel.x = mod(rel.x + uSpanXZ * 0.5, uSpanXZ) - uSpanXZ * 0.5;
    rel.z = mod(rel.z + uSpanXZ * 0.5, uSpanXZ) - uSpanXZ * 0.5;
    rel.y = mod(rel.y + uSpanY * 0.32, uSpanY) - uSpanY * 0.32;
    vec3 worldPos = uOrigin + rel;

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    float dist = max(-mvPos.z, 0.5);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((aSize * uPointScale) / dist, 1.5, 9.5);

    // Fade gently near outer box edge & very close to camera lens so flakes never pop
    float radFade = 1.0 - smoothstep(uSpanXZ * 0.34, uSpanXZ * 0.5, length(rel.xz));
    float nearFade = smoothstep(0.9, 2.8, dist);
    vFade = radFade * nearFade;
  }
`;

const SNOWFALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uAlpha;
  uniform vec3 uColor;
  varying float vFade;

  void main() {
    if (uAlpha < 0.005 || vFade < 0.005) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d);
    if (r2 > 0.25) discard;
    float softDisc = 1.0 - smoothstep(0.06, 0.25, r2);
    gl_FragColor = vec4(uColor, softDisc * vFade * uAlpha * 0.85);
  }
`;

interface SnowTreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  leanX: number;
  leanZ: number;
  tint: string;
}

/**
 * Deterministically places snow-laden evergreens and silver winter birches framing
 * the branching snow trail, encircling the Frozen Lake, and blanketing the snowy ridges.
 */
function generateSnowForest(): {
  conifers: SnowTreeInstance[];
  birches: SnowTreeInstance[];
} {
  const rng = mulberry32(509123);
  const conifers: SnowTreeInstance[] = [];
  const birches: SnowTreeInstance[] = [];
  const maxConifers = IS_MOBILE_DEVICE ? 84 : 180;
  const maxBirches = IS_MOBILE_DEVICE ? 24 : 52;

  const coniferTints = ['#ffffff', '#f2f7fc', '#e8f1fa', '#f6faff', '#e4eef8'];
  const birchTints = ['#ffffff', '#f1f5f9', '#e8eff7'];

  const allCoords: { x: number; z: number }[] = [];

  const canPlace = (x: number, z: number, minGap: number): boolean => {
    if (x < 142 || x > 368 || z > -76 || z < -364) return false;
    if (getSnowFactor(x, z) < 0.34) return false;
    if (isInsideFrozenLake(x, z, 3.8)) return false;
    if (getDistanceToSnowTrail(x, z) < 4.0) return false;
    if (getDistanceToFootpath(x, z) < 4.6) return false;
    if (Math.hypot(x - BENCH_POS.x, z - BENCH_POS.z) < 6.8) return false;
    // Preserve clean open south-to-north sightline from the bench/overlook right out across the Frozen Lake
    if (x > 240 && x < 262 && z > -205 && z < -186) return false;
    // Avoid colliding into the Dark Forest core
    if (isInsideDarkForest(x, z, 0) && getSnowFactor(x, z) < 0.52) return false;
    for (let i = 0; i < allCoords.length; i++) {
      if (Math.hypot(x - allCoords[i].x, z - allCoords[i].z) < minGap) return false;
    }
    return true;
  };

  const pushConifer = (x: number, z: number, scale: number) => {
    const y = getTerrainMeshHeight(x, z) - 0.35;
    conifers.push({
      x,
      y,
      z,
      scale,
      rotY: rng() * Math.PI * 2,
      leanX: (rng() - 0.5) * 0.05,
      leanZ: (rng() - 0.5) * 0.05,
      tint: coniferTints[Math.floor(rng() * coniferTints.length)],
    });
    allCoords.push({ x, z });
  };

  const pushBirch = (x: number, z: number, scale: number) => {
    const y = getTerrainMeshHeight(x, z) - 0.28;
    birches.push({
      x,
      y,
      z,
      scale,
      rotY: rng() * Math.PI * 2,
      leanX: (rng() - 0.5) * 0.07,
      leanZ: (rng() - 0.5) * 0.07,
      tint: birchTints[Math.floor(rng() * birchTints.length)],
    });
    allCoords.push({ x, z });
  };

  // 1. Welcoming sentinel snow-laden pines framing the snowy trail entrance just left (North) of Dark Forest!
  const trailSentinels: [number, number, number][] = [
    [223.5, -88, 1.18],
    [236.5, -92, 1.24],
    [219.8, -108, 1.32],
    [234.0, -112, 1.28],
    [220.5, -132, 1.38],
    [237.5, -136, 1.34],
    [227.5, -158, 1.42],
    [247.5, -162, 1.36],
    [234.5, -182, 1.32],
    [258.5, -185, 1.44],
  ];
  for (const [tx, tz, sc] of trailSentinels) {
    if (canPlace(tx, tz, 4.5)) {
      pushConifer(tx, tz, sc);
    }
  }

  // 2. Scenic framing snow-laden evergreens ringing the Frozen Lake perimeter & northern snowy ridge
  const ringCount = Math.floor(maxConifers * 0.36);
  for (let i = 0; i < ringCount && conifers.length < maxConifers; i++) {
    const theta = (i / ringCount) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const organic =
      1 +
      0.11 * Math.cos(theta * 2 - 0.45) +
      0.07 * Math.sin(theta * 3 + 0.85) +
      0.04 * Math.cos(theta * 4 - 1.2);
    const rScale = (1.14 + rng() * 0.48) * organic;
    const x = FROZEN_LAKE_CENTER.x + Math.cos(theta) * FROZEN_LAKE_RX * rScale;
    const z = FROZEN_LAKE_CENTER.z + Math.sin(theta) * FROZEN_LAKE_RZ * rScale;
    if (!canPlace(x, z, 6.2)) continue;
    pushConifer(x, z, 1.05 + rng() * 0.88);
  }

  // 3. Broad Snowy Highlands winter spruce forest & distant snowy mountain ridge pines
  let guard = 0;
  while (conifers.length < maxConifers && guard < maxConifers * 14) {
    guard++;
    const x = 148 + rng() * 214;
    const z = -88 - rng() * 270;
    if (!canPlace(x, z, 6.4)) continue;
    const onHighRidge = z < -285 || x > 322;
    const scale = onHighRidge ? 1.2 + rng() * 1.05 : 0.92 + rng() * 0.82;
    pushConifer(x, z, scale);
  }

  // 4. Airy winter silver birches clustered gently near the snowline transition & Frozen Lake banks
  guard = 0;
  while (birches.length < maxBirches && guard < maxBirches * 14) {
    guard++;
    const nearLake = rng() < 0.58;
    let x: number;
    let z: number;
    if (nearLake) {
      const theta = rng() * Math.PI * 2;
      const rScale = 1.08 + rng() * 0.36;
      x = FROZEN_LAKE_CENTER.x + Math.cos(theta) * FROZEN_LAKE_RX * rScale;
      z = FROZEN_LAKE_CENTER.z + Math.sin(theta) * FROZEN_LAKE_RZ * rScale;
    } else {
      x = 165 + rng() * 155;
      z = -92 - rng() * 150;
    }
    if (!canPlace(x, z, 5.2)) continue;
    pushBirch(x, z, 0.88 + rng() * 0.52);
  }

  return { conifers, birches };
}

/**
 * Generates toroidal snowfall particle attributes.
 */
function createSnowfallGeometry(count: number, spanXZ: number, spanY: number): THREE.BufferGeometry {
  const rng = mulberry32(991247);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() - 0.5) * spanXZ;
    positions[i * 3 + 1] = rng() * spanY;
    positions[i * 3 + 2] = (rng() - 0.5) * spanXZ;
    seeds[i] = rng();
    sizes[i] = 2.8 + rng() * 3.8;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return geo;
}

export const SnowyHighlandsWorld: React.FC<SnowyHighlandsWorldProps> = React.memo(
  ({ timeOfDay, playerPosRef, paused = false }) => {
    const { camera, size } = useThree();
    const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);
    const coniferFoliageRef = useRef<THREE.InstancedMesh>(null);
    const birchRef = useRef<THREE.InstancedMesh>(null);
    const snowPointsRef = useRef<THREE.Points>(null);
    const windUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

    const snowSpanXZ = 54;
    const snowSpanY = 26;
    const snowCount = IS_MOBILE_DEVICE ? 460 : 1050;

    const assets = useMemo(() => {
      const snowConifer = createSnowConiferGeometries();
      const trunkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0,
      });
      const coniferFoliageMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.80,
        metalness: 0.02,
        envMapIntensity: 0,
      });
      applyMeadowWind(coniferFoliageMat, windUniforms, 0.024, 'snow-conifer', 0, false);

      const birchGeo = createWinterBirchGeometry();
      const birchMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.01,
        envMapIntensity: 0,
      });

      const rocksGeo = createSnowRocksGeometry();
      const rocksMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0,
      });

      const overlookProps = createWinterOverlookPropsGeometry();
      const overlookMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: 0,
      });
      const lanternGlowMat = new THREE.MeshBasicMaterial({
        color: '#ffcf78',
      });

      const iceGeo = createFrozenLakeIceGeometry();
      const initPreset = TIME_OF_DAY_PRESETS[timeOfDay];
      const initIce = FROZEN_ICE_PALETTES[timeOfDay];
      const iceUniforms = {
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
        uIceDeep: { value: new THREE.Color(initIce.deep) },
        uIceShallow: { value: new THREE.Color(initIce.shallow) },
        uSnowTint: { value: new THREE.Color(initIce.snowTint) },
        uFogColor: { value: new THREE.Color(initPreset.fogColor) },
        uFogNear: { value: 180.0 },
        uFogFar: { value: 780.0 },
      };
      const iceMat = new THREE.ShaderMaterial({
        uniforms: iceUniforms,
        vertexShader: FROZEN_ICE_VERTEX_SHADER,
        fragmentShader: FROZEN_ICE_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
      });

      const snowfallGeo = createSnowfallGeometry(snowCount, snowSpanXZ, snowSpanY);
      const snowfallUniforms = {
        uTime: { value: 0 },
        uOrigin: { value: new THREE.Vector3(FROZEN_LAKE_CENTER.x, FROZEN_LAKE_ICE_Y + 4, FROZEN_LAKE_CENTER.z) },
        uSpanXZ: { value: snowSpanXZ },
        uSpanY: { value: snowSpanY },
        uPointScale: { value: 16.0 },
        uAlpha: { value: 0.0 },
        uColor: { value: new THREE.Color('#f5faff') },
      };
      const snowfallMat = new THREE.ShaderMaterial({
        uniforms: snowfallUniforms,
        vertexShader: SNOWFALL_VERTEX_SHADER,
        fragmentShader: SNOWFALL_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
      });

      return {
        snowConifer,
        trunkMat,
        coniferFoliageMat,
        birchGeo,
        birchMat,
        rocksGeo,
        rocksMat,
        overlookProps,
        overlookMat,
        lanternGlowMat,
        iceGeo,
        iceMat,
        iceUniforms,
        snowfallGeo,
        snowfallMat,
        snowfallUniforms,
        dispose: () => {
          snowConifer.dispose();
          trunkMat.dispose();
          coniferFoliageMat.dispose();
          birchGeo.dispose();
          birchMat.dispose();
          rocksGeo.dispose();
          rocksMat.dispose();
          overlookProps.dispose();
          overlookMat.dispose();
          lanternGlowMat.dispose();
          iceGeo.dispose();
          iceMat.dispose();
          snowfallGeo.dispose();
          snowfallMat.dispose();
        },
      };
    }, [windUniforms, snowCount]);

    useEffect(() => {
      return () => {
        assets.dispose();
      };
    }, [assets]);

    const forest = useMemo(() => generateSnowForest(), []);

    useEffect(() => {
      const mat = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const euler = new THREE.Euler();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();

      const cTrunk = coniferTrunkRef.current;
      const cFoliage = coniferFoliageRef.current;
      if (cTrunk && cFoliage) {
        for (let i = 0; i < forest.conifers.length; i++) {
          const t = forest.conifers[i];
          pos.set(t.x, t.y, t.z);
          euler.set(t.leanX, t.rotY, t.leanZ);
          quat.setFromEuler(euler);
          scl.set(t.scale, t.scale * (0.94 + (i % 5) * 0.03), t.scale);
          mat.compose(pos, quat, scl);
          cTrunk.setMatrixAt(i, mat);
          cFoliage.setMatrixAt(i, mat);
          cFoliage.setColorAt(i, col.set(t.tint));
        }
        cTrunk.instanceMatrix.needsUpdate = true;
        cFoliage.instanceMatrix.needsUpdate = true;
        if (cFoliage.instanceColor) cFoliage.instanceColor.needsUpdate = true;
      }

      const bMesh = birchRef.current;
      if (bMesh) {
        for (let i = 0; i < forest.birches.length; i++) {
          const t = forest.birches[i];
          pos.set(t.x, t.y, t.z);
          euler.set(t.leanX, t.rotY, t.leanZ);
          quat.setFromEuler(euler);
          scl.set(t.scale, t.scale * (0.92 + (i % 4) * 0.05), t.scale);
          mat.compose(pos, quat, scl);
          bMesh.setMatrixAt(i, mat);
          bMesh.setColorAt(i, col.set(t.tint));
        }
        bMesh.instanceMatrix.needsUpdate = true;
        if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
      }
    }, [forest]);

    const targets = useMemo(() => {
      const p = TIME_OF_DAY_PRESETS[timeOfDay];
      const ice = FROZEN_ICE_PALETTES[timeOfDay];
      const winterFog = new THREE.Color(p.fogColor).lerp(
        new THREE.Color(timeOfDay === 'dusk' ? '#5e7699' : '#d6e7f7'),
        0.48
      );
      const iceSkyHorizon = new THREE.Color(p.skyHorizon);
      if (timeOfDay === 'golden') {
        iceSkyHorizon.lerp(new THREE.Color('#9ec4e2'), 0.56);
      }
      return {
        sunDir: new THREE.Vector3(p.sunDirection[0], p.sunDirection[1], p.sunDirection[2]).normalize(),
        sunColor: new THREE.Color(p.sunColor),
        skyHorizon: iceSkyHorizon,
        skyZenith: new THREE.Color(p.skyZenith),
        iceDeep: new THREE.Color(ice.deep),
        iceShallow: new THREE.Color(ice.shallow),
        snowTint: new THREE.Color(ice.snowTint),
        fogColor: winterFog,
        flakeColor: new THREE.Color(timeOfDay === 'golden' ? '#fff4eb' : timeOfDay === 'dusk' ? '#cfe0f5' : '#f7fbff'),
      };
    }, [timeOfDay]);

    const lanternY = useMemo(
      () => getTerrainMeshHeight(LANTERN_POS.x, LANTERN_POS.z) + 1.4,
      []
    );

    useFrame((state, delta) => {
      if (paused) return;
      const t = state.clock.getElapsedTime();
      const dt = Math.min(delta, 0.1);
      const blend = 1 - Math.exp(-3.2 * dt);

      windUniforms.uTime.value = t;

      const iu = assets.iceUniforms;
      iu.uSunDir.value.lerp(targets.sunDir, blend).normalize();
      iu.uSunColor.value.lerp(targets.sunColor, blend);
      iu.uSkyHorizon.value.lerp(targets.skyHorizon, blend);
      iu.uSkyZenith.value.lerp(targets.skyZenith, blend);
      iu.uIceDeep.value.lerp(targets.iceDeep, blend);
      iu.uIceShallow.value.lerp(targets.iceShallow, blend);
      iu.uSnowTint.value.lerp(targets.snowTint, blend);
      iu.uFogColor.value.lerp(targets.fogColor, blend);

      // Smoothly activate gentle falling snow whenever the player walks into the Snowy Highlands
      const px = playerPosRef ? playerPosRef.current.x : camera.position.x;
      const pz = playerPosRef ? playerPosRef.current.z : camera.position.z;
      const snowPresence = getSnowFactor(px, pz);
      const su = assets.snowfallUniforms;
      su.uTime.value = t;
      su.uOrigin.value.copy(camera.position);
      su.uPointScale.value = Math.max(12.0, (size.height / 720) * 16.5);
      su.uAlpha.value = THREE.MathUtils.lerp(su.uAlpha.value, snowPresence, 1 - Math.exp(-2.8 * dt));
      su.uColor.value.lerp(targets.flakeColor, blend);

      if (snowPointsRef.current) {
        snowPointsRef.current.visible = su.uAlpha.value > 0.01;
      }
    });

    if (paused) return null;

    // Ensure unused imported constant stays referenced for maintainability
    void SNOW_TRAIL_FORK;
    void getFrozenLakeNormDist;

    return (
      <group>
        {/* Glassy Walkable Frozen Lake Ice Surface */}
        <mesh
          position={[FROZEN_LAKE_CENTER.x, FROZEN_LAKE_ICE_Y, FROZEN_LAKE_CENTER.z]}
          geometry={assets.iceGeo}
          material={assets.iceMat}
          renderOrder={2}
          frustumCulled={false}
        />

        {/* Snow-Capped Granite Shoreline & Woodland Boulders */}
        <mesh
          geometry={assets.rocksGeo}
          material={assets.rocksMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
          frustumCulled={false}
        />

        {/* Cozy Winter Lakeside Overlook Bench, Carved Stone Lantern & Shore Posts */}
        <mesh
          geometry={assets.overlookProps.solid}
          material={assets.overlookMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
          frustumCulled={false}
        />
        <mesh
          geometry={assets.overlookProps.lanternGlow}
          material={assets.lanternGlowMat}
          frustumCulled={false}
        />
        <pointLight
          position={[LANTERN_POS.x, lanternY, LANTERN_POS.z]}
          color="#ffba66"
          intensity={timeOfDay === 'dusk' ? 14 : timeOfDay === 'golden' ? 9.5 : 4.5}
          distance={18}
          decay={1.8}
        />

        {/* Snow-Laden Alpine Blue Spruces */}
        {forest.conifers.length > 0 && (
          <>
            <instancedMesh
              ref={coniferTrunkRef}
              args={[assets.snowConifer.trunk, assets.trunkMat, forest.conifers.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
            <instancedMesh
              ref={coniferFoliageRef}
              args={[assets.snowConifer.foliage, assets.coniferFoliageMat, forest.conifers.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
          </>
        )}

        {/* Frost-Bare Winter Silver Birches */}
        {forest.birches.length > 0 && (
          <instancedMesh
            ref={birchRef}
            args={[assets.birchGeo, assets.birchMat, forest.birches.length]}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />
        )}

        {/* Gentle Swirling Falling Snowfall (activates smoothly inside the Snowy Highlands) */}
        <points
          ref={snowPointsRef}
          geometry={assets.snowfallGeo}
          material={assets.snowfallMat}
          renderOrder={5}
          frustumCulled={false}
        />
      </group>
    );
  }
);
