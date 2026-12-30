import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FOREST_ENTRANCE_X,
  FOREST_ENTRANCE_Z,
  WATERFALL_POOL_CENTER,
  WATERFALL_POOL_WATER_Y,
  WATERFALL_POOL_RX,
  WATERFALL_POOL_RZ,
  WATERFALL_CLIFF_X,
  WATERFALL_CLIFF_TOP_Y,
  WATERFALL_Z,
  getDarkForestPathZ,
  getWaterfallPoolNormDist,
  isInsideWaterfallPool,
  getTerrainMeshHeight,
  getDistanceToFootpath,
  getDistanceToSnowTrail,
  getSnowFactor,
} from './terrainUtils';
import {
  mulberry32,
  createConiferTreeGeometries,
  createFernClusterGeometry,
  createLeafClusterTexture,
  applyMeadowWind,
} from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface DarkForestWaterfallWorldProps {
  timeOfDay: TimeOfDay;
  paused?: boolean;
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
  return nonIdx;
}

/**
 * Builds a tapered curved bark limb segment with organic radial fluting and vertex shading.
 */
function buildGnarledLimb(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  radialSegs: number,
  lengthSegs: number,
  baseHex: string,
  tipHex: string,
  seed: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(lengthSegs, false);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const cBase = new THREE.Color(baseHex);
  const cTip = new THREE.Color(tipHex);
  const tmp = new THREE.Color();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
    tmp.lerpColors(cBase, cTip, t);

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const flute = 1 + 0.14 * Math.sin(ang * 4 + t * 5.2 + seed) + 0.08 * Math.cos(ang * 3 - t * 3.1);
      const rad = r * flute;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const vx = pt.x + (N.x * cosA + B.x * sinA) * rad;
      const vy = pt.y + (N.y * cosA + B.y * sinA) * rad;
      const vz = pt.z + (N.z * cosA + B.z * sinA) * rad;
      positions.push(vx, vy, vz);
      const barkShade = 0.82 + 0.28 * (0.5 + 0.5 * Math.cos(ang * 2 + seed));
      colors.push(tmp.r * barkShade, tmp.g * barkShade, tmp.b * barkShade);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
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
 * Builds a gnarled ancient woodland tree (flared buttress roots, twisted charcoal-bark trunk,
 * wide reaching arching boughs, crooked lower limbs, and dense painterly canopy leaf cards).
 * Instanced with gloomy dark tints inside the Dark Forest and sunlit tropical-emerald tints
 * crowning the Waterfall Grotto cliff rim.
 */
function createAncientForestTreeGeometries(): {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
  dispose: () => void;
} {
  const rng = mulberry32(819257);
  const trunkParts: THREE.BufferGeometry[] = [];

  // Twisted ancient dark trunk rising ~9.5m before branching high overhead
  trunkParts.push(
    buildGnarledLimb(
      [
        new THREE.Vector3(0, -0.8, 0),
        new THREE.Vector3(0.24, 1.8, -0.16),
        new THREE.Vector3(-0.18, 4.6, 0.22),
        new THREE.Vector3(0.14, 7.6, -0.12),
        new THREE.Vector3(-0.08, 10.2, 0.08),
      ],
      0.66,
      0.22,
      7,
      8,
      '#1a1410',
      '#332920',
      0.7
    )
  );

  // 4 gnarled surface buttress roots gripping the dark forest floor
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2 + 0.4 + (rng() - 0.5) * 0.4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    trunkParts.push(
      buildGnarledLimb(
        [
          new THREE.Vector3(ca * 0.25, 1.1, sa * 0.25),
          new THREE.Vector3(ca * 0.95, 0.22, sa * 0.95),
          new THREE.Vector3(ca * 1.85, -0.55, sa * 1.85),
        ],
        0.24,
        0.07,
        5,
        4,
        '#191410',
        '#252218',
        r * 2.1
      )
    );
  }

  // 2 spooky crooked bare lower branches reaching outward around mid-trunk height
  for (let lb = 0; lb < 2; lb++) {
    const a = lb * 3.1 + 0.85;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const startY = 3.8 + lb * 1.3;
    trunkParts.push(
      buildGnarledLimb(
        [
          new THREE.Vector3(0, startY, 0),
          new THREE.Vector3(ca * 1.45, startY + 0.35, sa * 1.45),
          new THREE.Vector3(ca * 2.7, startY - 0.15, sa * 2.7),
        ],
        0.13,
        0.032,
        4,
        4,
        '#241d17',
        '#342a21',
        lb * 4.3
      )
    );
  }

  // 5 broad, sweeping overarching primary boughs forming an interlocking canopy tunnel overhead
  const boughSpecs = [
    { ang: 0.15, len: 4.5, startY: 7.4, endY: 11.4 },
    { ang: 1.42, len: 4.2, startY: 7.8, endY: 11.9 },
    { ang: 2.68, len: 4.8, startY: 7.1, endY: 10.9 },
    { ang: 3.92, len: 4.3, startY: 8.1, endY: 12.2 },
    { ang: 5.18, len: 4.6, startY: 7.6, endY: 11.5 },
  ];

  const boughTips: THREE.Vector3[] = [];
  for (let i = 0; i < boughSpecs.length; i++) {
    const s = boughSpecs[i];
    const cx = Math.cos(s.ang);
    const cz = Math.sin(s.ang);
    const mid = new THREE.Vector3(
      cx * s.len * 0.56,
      (s.startY + s.endY) * 0.54,
      cz * s.len * 0.56
    );
    const tip = new THREE.Vector3(cx * s.len, s.endY, cz * s.len);
    boughTips.push(tip);

    trunkParts.push(
      buildGnarledLimb(
        [new THREE.Vector3(0, s.startY, 0), mid, tip],
        0.24,
        0.075,
        5,
        5,
        '#251e18',
        '#392e24',
        i * 1.7 + 3.0
      )
    );
  }

  const trunk = mergeGeometries(trunkParts, false);
  trunkParts.forEach((p) => p.dispose());
  trunk.computeVertexNormals();

  // Dense canopy leaf-card clusters (neutral bright olive-white vertex tint so instance color drives dark vs sunlit!)
  const clusterCenters: { pos: THREE.Vector3; rad: number }[] = [
    { pos: new THREE.Vector3(0, 12.6, 0), rad: 3.4 },
    { pos: new THREE.Vector3(0.7, 13.7, -0.5), rad: 2.7 },
    { pos: new THREE.Vector3(-0.9, 13.2, 0.7), rad: 2.6 },
    { pos: new THREE.Vector3(0, 10.8, 0), rad: 2.8 },
  ];

  for (let i = 0; i < boughTips.length; i++) {
    const tip = boughTips[i];
    clusterCenters.push({
      pos: tip.clone().add(new THREE.Vector3(0, 0.6, 0)),
      rad: 2.65 + rng() * 0.45,
    });
    clusterCenters.push({
      pos: tip.clone().multiplyScalar(1.22).setY(tip.y - 0.25 + rng() * 0.5),
      rad: 2.25 + rng() * 0.4,
    });
    clusterCenters.push({
      pos: tip.clone().multiplyScalar(0.68).setY(tip.y + 1.45 + rng() * 0.4),
      rad: 2.2 + rng() * 0.35,
    });
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const shadowLeaf = new THREE.Color('#47623e');
  const midLeaf = new THREE.Color('#6f9452');
  const tipLeaf = new THREE.Color('#9ec46a');
  const crownCenter = new THREE.Vector3(0, 11.4, 0);
  const tmpCol = new THREE.Color();
  const qRot = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const cornerVec = new THREE.Vector3();
  const normVec = new THREE.Vector3();

  const cardsPerCluster = IS_MOBILE_DEVICE ? 3 : 4;
  const quadCorners: [number, number][] = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const quadUvs: [number, number][] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];

  let vOffset = 0;
  for (let c = 0; c < clusterCenters.length; c++) {
    const cl = clusterCenters[c];
    for (let k = 0; k < cardsPerCluster; k++) {
      const cardSize = cl.rad * (1.75 + rng() * 0.38);
      euler.set(
        (rng() - 0.5) * 1.15,
        (k / cardsPerCluster) * Math.PI + (rng() - 0.5) * 0.65,
        (rng() - 0.5) * 0.85
      );
      qRot.setFromEuler(euler);

      const cx = cl.pos.x + (rng() - 0.5) * cl.rad * 0.45;
      const cy = cl.pos.y + (rng() - 0.5) * cl.rad * 0.35;
      const cz = cl.pos.z + (rng() - 0.5) * cl.rad * 0.45;

      for (let q = 0; q < 4; q++) {
        cornerVec.set(quadCorners[q][0] * cardSize, quadCorners[q][1] * cardSize, 0).applyQuaternion(qRot);
        const vx = cx + cornerVec.x;
        const vy = cy + cornerVec.y;
        const vz = cz + cornerVec.z;
        positions.push(vx, vy, vz);

        normVec.set(vx - crownCenter.x, (vy - crownCenter.y) * 1.25 + 1.4, vz - crownCenter.z).normalize();
        normals.push(normVec.x, normVec.y, normVec.z);
        uvs.push(quadUvs[q][0], quadUvs[q][1]);

        const heightFrac = THREE.MathUtils.clamp((vy - 8.5) / 7.5, 0, 1);
        if (heightFrac < 0.5) {
          tmpCol.lerpColors(shadowLeaf, midLeaf, heightFrac * 2);
        } else {
          tmpCol.lerpColors(midLeaf, tipLeaf, (heightFrac - 0.5) * 2);
        }
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }

      indices.push(vOffset, vOffset + 1, vOffset + 2, vOffset, vOffset + 2, vOffset + 3);
      vOffset += 4;
    }
  }

  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  foliage.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  foliage.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  foliage.setIndex(indices);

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
 * Sculpted Columnar Basalt Waterfall Cliff Amphitheater closely matching the reference photo:
 * - Vertical hexagonal/fluted dark volcanic basalt rock columns along the upper cliff rim
 * - Deep shadowed dark undercut grotto overhang behind the falling water and on both flanks
 * - Carved wet rocky spillway notch at center (z = WATERFALL_Z, y = WATERFALL_CLIFF_TOP_Y)
 * - Cascading dark mossy basalt boulders tumbling down both flanks into the jade plunge pool
 */
function createBasaltCliffAmphitheaterGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(552109);
  const parts: THREE.BufferGeometry[] = [];

  const darkShadowCol = new THREE.Color('#232824');
  const wetBasaltCol = new THREE.Color('#384038');
  const midBasaltCol = new THREE.Color('#535b50');
  const mossyTopCol = new THREE.Color('#476430');
  const tmpCol = new THREE.Color();

  const paintRock = (
    geo: THREE.BufferGeometry,
    baseY: number,
    height: number,
    shadeMul: number,
    mossBias: number
  ) => {
    const nonIdx = normalizeForMerge(geo);
    const pos = nonIdx.attributes.position;
    const norm = nonIdx.attributes.normal;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = THREE.MathUtils.clamp(norm.getY(i), 0, 1);
      const hFrac = THREE.MathUtils.clamp((y - baseY) / Math.max(0.5, height), 0, 1);
      if (hFrac < 0.45) {
        tmpCol.lerpColors(darkShadowCol, wetBasaltCol, hFrac / 0.45);
      } else {
        tmpCol.lerpColors(wetBasaltCol, midBasaltCol, (hFrac - 0.45) / 0.55);
      }
      // Lush dark woodland moss clinging onto upper horizontal rock ledges
      const mossMask = THREE.MathUtils.smoothstep(ny, 0.45, 0.85) * mossBias * THREE.MathUtils.smoothstep(hFrac, 0.45, 0.9);
      tmpCol.lerp(mossyTopCol, mossMask);
      tmpCol.multiplyScalar(shadeMul);
      cols[i * 3] = tmpCol.r;
      cols[i * 3 + 1] = tmpCol.g;
      cols[i * 3 + 2] = tmpCol.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return nonIdx;
  };

  // 1. Semicircular Basalt Cliff Amphitheater wrapping east, NE, and SE around the plunge pool
  const arcCount = IS_MOBILE_DEVICE ? 44 : 68;
  for (let i = 0; i < arcCount; i++) {
    const t = i / (arcCount - 1);
    const theta = THREE.MathUtils.lerp(-1.38, 1.38, t); // 0 = directly behind waterfall (+X)
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const baseRx = WATERFALL_POOL_RX + 0.6 + (rng() - 0.5) * 1.3;
    const baseRz = WATERFALL_POOL_RZ + 0.8 + (rng() - 0.5) * 1.5;
    const cx = WATERFALL_POOL_CENTER.x + cosT * baseRx;
    const cz = WATERFALL_POOL_CENTER.z + sinT * baseRz;
    const distFromFallZ = Math.abs(cz - WATERFALL_Z);
    const inWaterfallNotch = distFromFallZ < 3.05 && cosT > 0.82;

    // Asymmetric natural cliff rim: taller lush shoulders rising on right (south) and left (north) of the notch
    const wingTaper = 1 - THREE.MathUtils.smoothstep(Math.abs(theta), 0.96, 1.38);
    const shoulderLift =
      theta > 0.16 && theta < 0.95
        ? 2.2 * Math.sin(((theta - 0.16) / 0.79) * Math.PI)
        : theta < -0.16 && theta > -0.95
        ? 1.5 * Math.sin(((-theta - 0.16) / 0.79) * Math.PI)
        : 0;
    const cliffTop = inWaterfallNotch
      ? WATERFALL_CLIFF_TOP_Y - 0.55 + (rng() - 0.5) * 0.25
      : WATERFALL_POOL_WATER_Y +
        (3.6 + wingTaper * 6.9 + shoulderLift + (rng() - 0.5) * 1.35);

    // A) Recessed dark shadowed lower undercut grotto wall (set ~2.1m deeper back under the overhang!)
    const backX = cx + cosT * 2.15;
    const backZ = cz + sinT * 2.15;
    const backH = cliffTop - (WATERFALL_POOL_WATER_Y - 2.6);
    const backR = 1.65 + rng() * 0.9;
    const backCol = new THREE.CylinderGeometry(backR * 0.94, backR * 1.15, backH, 6, 1);
    backCol.rotateY(rng() * Math.PI);
    backCol.translate(backX, WATERFALL_POOL_WATER_Y - 2.6 + backH * 0.5, backZ);
    parts.push(paintRock(backCol, WATERFALL_POOL_WATER_Y - 2.6, backH, 0.58 + rng() * 0.14, 0.2));

    // B) Iconic overhanging vertical hexagonal basalt columns along the upper half of the cliff face!
    if (!inWaterfallNotch && wingTaper > 0.22) {
      const colBottomY = WATERFALL_POOL_WATER_Y + 3.2 + (rng() - 0.5) * 0.75;
      const colH = Math.max(2.6, cliffTop - colBottomY);
      const colR = 0.82 + rng() * 0.62;
      const colGeo = new THREE.CylinderGeometry(colR * 0.95, colR * 1.04, colH, 6, 1);
      const cp = colGeo.attributes.position;
      for (let v = 0; v < cp.count; v++) {
        const vx = cp.getX(v);
        const vy = cp.getY(v);
        const vz = cp.getZ(v);
        const n = 1 + 0.1 * Math.sin(vy * 0.9 + i * 1.7);
        cp.setXYZ(v, vx * n, vy, vz * n);
      }
      colGeo.rotateY(rng() * Math.PI);
      colGeo.translate(cx - cosT * 0.35, colBottomY + colH * 0.5, cz - sinT * 0.35);
      parts.push(paintRock(colGeo, colBottomY, colH, 0.88 + rng() * 0.24, 0.78));

      if (i % 2 === 0) {
        const col2H = colH * (0.72 + rng() * 0.38);
        const col2R = 0.72 + rng() * 0.55;
        const col2Geo = new THREE.CylinderGeometry(col2R, col2R * 1.08, col2H, 6, 1);
        col2Geo.rotateY(rng() * Math.PI);
        col2Geo.translate(
          cx + cosT * 0.85,
          colBottomY + 0.8 + col2H * 0.5,
          cz + sinT * 0.85
        );
        parts.push(paintRock(col2Geo, colBottomY + 0.8, col2H, 0.82 + rng() * 0.2, 0.88));
      }
    }

    // C) Wet dark lower basalt talus boulders & mossy ledge stones right along the waterline
    if (!inWaterfallNotch || rng() < 0.3) {
      const boulderR = 1.05 + rng() * 1.35;
      const bGeo = new THREE.IcosahedronGeometry(boulderR, 1);
      const bp = bGeo.attributes.position;
      const sx = 0.95 + rng() * 0.55;
      const sy = 0.62 + rng() * 0.45;
      const sz = 0.95 + rng() * 0.55;
      for (let v = 0; v < bp.count; v++) {
        const vx = bp.getX(v) * sx;
        const vy = bp.getY(v) * sy;
        const vz = bp.getZ(v) * sz;
        const crag = 1 + 0.14 * Math.sin(vx * 2.1 + vz * 1.8 + i);
        bp.setXYZ(v, vx * crag, vy, vz * crag);
      }
      const bx = cx + cosT * (inWaterfallNotch ? 2.6 : 0.3 + (rng() - 0.5) * 1.4);
      const bz = cz + sinT * (inWaterfallNotch ? 2.6 : 0.3 + (rng() - 0.5) * 1.4);
      const by = WATERFALL_POOL_WATER_Y + 0.15 + rng() * 1.65;
      bGeo.translate(bx, by, bz);
      parts.push(paintRock(bGeo, WATERFALL_POOL_WATER_Y - 1.0, 4.0, 0.72 + rng() * 0.22, 0.62));
    }
  }

  // 2. Natural spillway flank stones tucked cleanly into the left & right sides of the basalt waterfall notch
  const lipCoords: [number, number, number, number][] = [
    [WATERFALL_CLIFF_X + 1.15, WATERFALL_CLIFF_TOP_Y + 0.15, WATERFALL_Z - 3.35, 1.35],
    [WATERFALL_CLIFF_X + 1.15, WATERFALL_CLIFF_TOP_Y + 0.2, WATERFALL_Z + 3.4, 1.45],
    [WATERFALL_CLIFF_X + 2.65, WATERFALL_CLIFF_TOP_Y + 0.45, WATERFALL_Z - 2.1, 1.45],
    [WATERFALL_CLIFF_X + 2.75, WATERFALL_CLIFF_TOP_Y + 0.5, WATERFALL_Z + 2.0, 1.5],
  ];
  for (let i = 0; i < lipCoords.length; i++) {
    const [lx, ly, lz, lr] = lipCoords[i];
    const rock = new THREE.IcosahedronGeometry(lr, 1);
    rock.scale(1.15, 0.58, 1.1);
    rock.translate(lx, ly, lz);
    parts.push(paintRock(rock, ly - lr, lr * 2, 0.78, 0.8));
  }

  // 3. Natural mossy viewing boulders & flat river-stones along the western/southern/northern pool shore
  const shoreRockCount = IS_MOBILE_DEVICE ? 24 : 44;
  for (let i = 0; i < shoreRockCount; i++) {
    const theta = THREE.MathUtils.lerp(1.42, Math.PI * 2 - 1.42, i / shoreRockCount) + (rng() - 0.5) * 0.08;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const rx = WATERFALL_POOL_RX + 0.4 + rng() * 3.8;
    const rz = WATERFALL_POOL_RZ + 0.4 + rng() * 3.8;
    const bx = WATERFALL_POOL_CENTER.x + cosT * rx;
    const bz = WATERFALL_POOL_CENTER.z + sinT * rz;
    // Keep the direct western viewing footpath entrance wide open!
    if (bx < WATERFALL_POOL_CENTER.x - 12 && Math.abs(bz - WATERFALL_Z) < 4.5) continue;

    const by = getTerrainMeshHeight(bx, bz);
    const rad = 0.45 + Math.pow(rng(), 1.4) * 1.15;
    const rock = new THREE.IcosahedronGeometry(rad, 1);
    rock.scale(1.1 + rng() * 0.5, 0.42 + rng() * 0.32, 0.95 + rng() * 0.55);
    rock.rotateY(rng() * Math.PI * 2);
    rock.translate(bx, by + rad * 0.18, bz);
    parts.push(paintRock(rock, by - 0.4, rad * 1.4, 0.82 + rng() * 0.22, 0.82));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Adds aperiodic dark volcanic basalt texture, wet glistening cliff crevices, subtle pool-bounce
 * illumination, and mossy ledges to the Waterfall Grotto cliff amphitheater (Mali-G715 safe).
 */
function applyBasaltCliffShader(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'basalt-waterfall-cliff-v2';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCliffWorldPos;
        varying vec3 vCliffWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCliffWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vCliffWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCliffWorldPos;
        varying vec3 vCliffWorldNormal;
        float basaltHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float basaltNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(basaltHash(i), basaltHash(i + vec2(1.0, 0.0)), u.x),
            mix(basaltHash(i + vec2(0.0, 1.0)), basaltHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wp = vCliffWorldPos;
        vec3 wn = normalize(vCliffWorldNormal);
        float n1 = basaltNoise(vec2((wp.x + wp.z) * 0.65, wp.y * 0.28));
        float n2 = basaltNoise(vec2((wp.x - wp.z) * 1.9, wp.y * 0.95));
        float vertFlute = basaltNoise(vec2((wp.z * 1.55 + wp.x * 0.8), wp.y * 0.12));
        float grain = 0.74 + 0.36 * n1 + 0.20 * (n2 - 0.5) - 0.18 * smoothstep(0.52, 0.86, vertFlute);
        diffuseColor.rgb *= grain;

        // Subtle crisp mineral facet edge lift on outward pool-facing basalt columns
        float facePool = max(0.0, -wn.x) * smoothstep(6.2, 10.5, wp.y);
        diffuseColor.rgb += vec3(0.045, 0.052, 0.044) * facePool * (0.5 + 0.5 * n1);

        // Dark glossy wet zone around the waterfall spray & lower undercut shadow
        float fallDist = length(wp.xz - vec2(355.5, -54.0));
        float wetSpray = (1.0 - smoothstep(2.5, 9.5, fallDist)) * 0.55 + (1.0 - smoothstep(3.0, 5.4, wp.y)) * 0.45;
        diffuseColor.rgb *= mix(1.0, 0.66, clamp(wetSpray, 0.0, 1.0));

        // Rich damp woodland moss on upward-facing rock shelves
        float mossPatch = smoothstep(0.38, 0.80, wn.y) * smoothstep(0.28, 0.70, n1);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.31, 0.13) * (0.82 + 0.35 * n2), mossPatch * 0.72);`
      );
  };
  material.needsUpdate = true;
}

/**
 * Builds creepy forest props (hanging moss vines along the dark corridor & draping over the
 * waterfall cliff rim, mossy fallen logs, and trailside dark lichen boulders).
 */
function createDarkForestPropsGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(319847);
  const parts: THREE.BufferGeometry[] = [];

  const paintPart = (geo: THREE.BufferGeometry, topHex: string, botHex: string) => {
    const nonIdx = normalizeForMerge(geo);
    const pos = nonIdx.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cTop = new THREE.Color(topHex);
    const cBot = new THREE.Color(botHex);
    const tmp = new THREE.Color();
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const span = Math.max(0.01, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / span, 0, 1);
      tmp.lerpColors(cBot, cTop, t);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return nonIdx;
  };

  // 1. Hanging dark moss vines & tangled tendrils along the shadowy forest corridor overhead
  const vineCount = IS_MOBILE_DEVICE ? 28 : 58;
  for (let i = 0; i < vineCount; i++) {
    const x = 252 + rng() * 64;
    const pathZ = getDarkForestPathZ(x);
    const side = rng() < 0.5 ? -1 : 1;
    const z = pathZ + side * (2.2 + rng() * 8.5);
    const floorY = getTerrainMeshHeight(x, z);
    const topY = floorY + 7.2 + rng() * 3.8;
    const len = 2.6 + rng() * 3.2;
    const swayX = (rng() - 0.5) * 0.4;
    const swayZ = (rng() - 0.5) * 0.4;

    const vine = buildGnarledLimb(
      [
        new THREE.Vector3(x, topY, z),
        new THREE.Vector3(x + swayX * 0.6, topY - len * 0.5, z + swayZ * 0.6),
        new THREE.Vector3(x + swayX, topY - len, z + swayZ),
      ],
      0.065,
      0.018,
      4,
      4,
      '#283820',
      '#1a2617',
      i * 1.9
    );
    parts.push(vine);
  }

  // 2. Draped hanging jungle/woodland vines hanging right over the basalt waterfall cliff lip (matching photo!)
  const cliffVineCount = IS_MOBILE_DEVICE ? 18 : 34;
  for (let i = 0; i < cliffVineCount; i++) {
    const t = i / (cliffVineCount - 1);
    const theta = THREE.MathUtils.lerp(-1.12, 1.12, t);
    const cx = WATERFALL_POOL_CENTER.x + Math.cos(theta) * (WATERFALL_POOL_RX - 0.3);
    const cz = WATERFALL_POOL_CENTER.z + Math.sin(theta) * (WATERFALL_POOL_RZ - 0.3);
    if (Math.abs(cz - WATERFALL_Z) < 2.8 && Math.cos(theta) > 0.78) continue; // keep waterfall stream clear
    const topY = WATERFALL_CLIFF_TOP_Y + 0.6 + rng() * 2.2;
    const len = 2.4 + rng() * 4.4;
    const vine = buildGnarledLimb(
      [
        new THREE.Vector3(cx, topY, cz),
        new THREE.Vector3(cx - 0.22, topY - len * 0.5, cz + (rng() - 0.5) * 0.3),
        new THREE.Vector3(cx - 0.35, topY - len, cz + (rng() - 0.5) * 0.45),
      ],
      0.055,
      0.016,
      4,
      4,
      '#395428',
      '#22341a',
      i * 2.7
    );
    parts.push(vine);
  }

  // 3. Mossy fallen logs & dark rotting timber along the brooding forest corridor
  const logSpecs: [number, number, number, number][] = [
    [258, getDarkForestPathZ(258) - 5.2, 5.2, 0.35],
    [269, getDarkForestPathZ(269) + 5.6, 5.8, -0.45],
    [284, getDarkForestPathZ(284) - 4.9, 4.9, 0.25],
    [297, getDarkForestPathZ(297) + 5.4, 5.4, 0.55],
    [309, getDarkForestPathZ(309) - 5.3, 4.6, -0.32],
    [318, getDarkForestPathZ(318) + 6.4, 4.2, 0.4],
  ];
  for (let i = 0; i < logSpecs.length; i++) {
    const [lx, lz, len, rotY] = logSpecs[i];
    const ly = getTerrainMeshHeight(lx, lz);
    const log = new THREE.CylinderGeometry(0.32, 0.42, len, 7, 1);
    log.rotateZ(Math.PI * 0.5);
    log.rotateY(rotY);
    log.translate(lx, ly + 0.24, lz);
    parts.push(paintPart(log, '#324224', '#1d1610'));
  }

  // 4. Moss-covered dark trailhead & forest boulders framing the shadowy path entrance
  const trailRockCount = IS_MOBILE_DEVICE ? 18 : 34;
  for (let i = 0; i < trailRockCount; i++) {
    const x = 247 + rng() * 72;
    const pathZ = getDarkForestPathZ(x);
    const side = rng() < 0.5 ? -1 : 1;
    const z = pathZ + side * (3.6 + rng() * 7.8);
    const y = getTerrainMeshHeight(x, z);
    const rad = 0.48 + Math.pow(rng(), 1.5) * 1.1;
    const rock = new THREE.IcosahedronGeometry(rad, 1);
    rock.scale(1.15 + rng() * 0.45, 0.52 + rng() * 0.38, 0.95 + rng() * 0.45);
    rock.rotateY(rng() * Math.PI * 2);
    rock.translate(x, y + rad * 0.24, z);
    parts.push(paintPart(rock, '#334526', '#1e211e'));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds the curved multi-layered 3D waterfall cascade sheet (graceful crest roll widening
 * naturally down to a frothy splash curtain, plus an inner spray layer for rich volumetric depth).
 */
function createWaterfallCascadeGeometry(): THREE.BufferGeometry {
  const buildSheet = (
    topWidth: number,
    botWidth: number,
    xOffset: number,
    segX: number,
    segY: number
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const topY = WATERFALL_CLIFF_TOP_Y + 0.12;
    const botY = WATERFALL_POOL_WATER_Y - 0.12;
    const drop = topY - botY;

    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY; // 0 = crest lip, 1 = splash base
      // Smooth rounded crest lip arching cleanly forward before dropping steeply into the pool
      const y = topY - drop * Math.pow(v, 1.18);
      const forwardArc =
        v < 0.16
          ? THREE.MathUtils.lerp(1.5, 0.0, v / 0.16)
          : -Math.sin(Math.min(1, (v - 0.16) / 0.84) * Math.PI * 0.5) * 1.45;
      const halfW = THREE.MathUtils.lerp(topWidth * 0.5, botWidth * 0.5, Math.pow(v, 0.72));

      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX; // 0..1 across width
        const zLocal = (u - 0.5) * 2 * halfW;
        // Subtle organic billowing curtain ripples across width so cascade looks sculptural, not flat
        const bow = Math.cos((u - 0.5) * Math.PI) * 0.32 + Math.sin(u * Math.PI * 3.0) * 0.14 * v;
        const wx = WATERFALL_CLIFF_X + xOffset + forwardArc - bow;
        const wz = WATERFALL_Z + zLocal;
        positions.push(wx, y, wz);
        uvs.push(u, v);
      }
    }

    const stride = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iy * stride + ix;
        const b = (iy + 1) * stride + ix;
        const c = (iy + 1) * stride + ix + 1;
        const d = iy * stride + ix + 1;
        indices.push(a, d, b, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const outerSheet = buildSheet(4.9, 7.4, 0.0, 22, 26);
  const innerSheet = buildSheet(4.3, 6.4, 0.48, 14, 18);
  const merged = mergeGeometries([outerSheet, innerSheet], false);
  outerSheet.dispose();
  innerSheet.dispose();
  return merged;
}

/**
 * Animated aerated white-water waterfall shader inspired by the reference photo:
 * - Fast downward streaming foam plumes & lacy falling droplets
 * - Subtle dark center rock-rib split between two roaring white plumes
 * - Thick frothy white crest roll & impact splash collar (Mali-G715 safe)
 */
const WATERFALL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float pulse = sin(uv.y * 12.0 - uTime * 7.5 + uv.x * 6.0) * 0.09 * smoothstep(0.08, 0.9, uv.y);
    pos.x += pulse;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATERFALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float wfHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float wfNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), u.x),
      mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    float u = vUv.x;
    float v = vUv.y; // 0 = crest, 1 = pool splash

    // Fast rushing vertical white-water foam ribbons & fine lacy spray droplets
    float tFast = uTime * 2.45;
    float tMed = uTime * 1.7;
    float warp = wfNoise(vec2(u * 5.8, v * 3.2 - tMed * 0.72)) * 0.42;
    float streakA = wfNoise(vec2(u * 14.0 + warp, v * 5.4 - tFast));
    float streakB = wfNoise(vec2(u * 28.0 - warp * 1.3, v * 12.0 - tFast * 1.48));
    float mistBeads = wfNoise(vec2(u * 48.0, v * 26.0 - tFast * 1.9));

    float foam = streakA * 0.48 + streakB * 0.34 + mistBeads * 0.18;

    // Organic lacy feathered left/right spray edges
    float edgeJitter = (streakB - 0.5) * 0.09;
    float edgeFade = smoothstep(0.0, 0.14, u + edgeJitter) * (1.0 - smoothstep(0.86, 1.0, u + edgeJitter));

    // Delicate organic twin-plume thinning down the upper-middle cascade (just like the photo!)
    float centerDist = abs(u - 0.52 + sin(v * 6.5) * 0.025);
    float centerPart = (1.0 - smoothstep(0.02, 0.13, centerDist)) * smoothstep(0.14, 0.40, v) * (1.0 - smoothstep(0.70, 0.92, v));

    float crestFoam = 1.0 - smoothstep(0.0, 0.15, v);
    float baseSplash = smoothstep(0.82, 1.0, v);

    float density = clamp(
      smoothstep(0.20, 0.72, foam) * 0.94 + crestFoam * 0.72 + baseSplash * 0.76 - centerPart * 0.34,
      0.0,
      1.0
    ) * edgeFade;

    if (density < 0.04) discard;

    vec3 aeratedShadow = mix(vec3(0.45, 0.62, 0.59), uSkyHorizon * 0.76, 0.35);
    vec3 brightFoam = mix(vec3(0.95, 0.99, 1.0), uSunColor * 0.32 + vec3(0.76), 0.32);
    float highlight = smoothstep(0.32, 0.80, foam + crestFoam * 0.38 + baseSplash * 0.38);
    vec3 col = mix(aeratedShadow, brightFoam, highlight);

    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    col = mix(col, uFogColor, fogFactor);

    gl_FragColor = vec4(col, clamp(density * 0.96, 0.0, 0.98));
  }
`;

/**
 * Builds the organic turquoise plunge pool water geometry covering the Waterfall Grotto bowl.
 */
function createWaterfallPoolGeometry(): THREE.BufferGeometry {
  const seg = IS_MOBILE_DEVICE ? 36 : 60;
  const geo = new THREE.PlaneGeometry(WATERFALL_POOL_RX * 2.35, WATERFALL_POOL_RZ * 2.35, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.translate(WATERFALL_POOL_CENTER.x, 0, WATERFALL_POOL_CENTER.z);

  const pos = geo.attributes.position;
  const normDist = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    normDist[i] = getWaterfallPoolNormDist(pos.getX(i), pos.getZ(i));
  }
  geo.setAttribute('aPoolNorm', new THREE.BufferAttribute(normDist, 1));
  return geo;
}

const WATERFALL_POOL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  attribute float aPoolNorm;
  varying vec3 vWorldPos;
  varying float vPoolNorm;

  void main() {
    vPoolNorm = aPoolNorm;
    vec3 pos = position;
    float dFall = length(pos.xz - vec2(354.6, -54.0));
    float rippleMask = (1.0 - smoothstep(0.85, 1.05, aPoolNorm));
    float wave =
      sin(dFall * 2.4 - uTime * 3.6) * 0.032 * exp(-dFall * 0.08) +
      sin(pos.x * 0.62 + uTime * 1.35) * cos(pos.z * 0.56 - uTime * 1.1) * 0.016;
    pos.y += wave * rippleMask;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Luminous milky-jade / turquoise waterfall plunge pool shader closely matching the reference photo:
 * - Aperiodic domain-warped FBM choppy ripples (zero polka-dot or periodic grid artifacts!)
 * - Sunlit foreground milky-jade water (#85bfa8) with crisp natural sunlit wavelet glints
 * - Deep shadowed forest-emerald (#173226) beneath the dark undercut basalt cliff overhang
 * - Radiating concentric splash ripples & churning white foam collar right at the waterfall foot
 */
const WATERFALL_POOL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uPoolJade;
  uniform vec3 uPoolShadow;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying float vPoolNorm;

  float wpHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float wpNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(wpHash(i), wpHash(i + vec2(1.0, 0.0)), u.x),
      mix(wpHash(i + vec2(0.0, 1.0)), wpHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Multi-angle domain-warped ripple height field (completely aperiodic, zero polka dots!)
  float wpWaveHeight(vec2 p, float t) {
    mat2 rotA = mat2(0.82, -0.57, 0.57, 0.82);
    mat2 rotB = mat2(-0.48, -0.88, 0.88, -0.48);
    vec2 q1 = vec2(p.x * 1.45, p.y * 0.72) + vec2(-t * 0.55, t * 0.22);
    vec2 q2 = rotA * (p * 1.95) + vec2(t * 0.62, -t * 0.44);
    vec2 q3 = rotB * (p * 3.45) + vec2(-t * 0.95, -t * 0.72);
    float n1 = wpNoise(q1);
    float n2 = wpNoise(q2 + vec2(n1 * 1.15, -n1 * 0.85));
    float n3 = wpNoise(q3 + vec2(n2 * 0.9, n1 * 0.7));
    return n1 * 0.46 + n2 * 0.34 + n3 * 0.20;
  }

  void main() {
    if (vPoolNorm > 1.04) discard;

    vec2 p = vWorldPos.xz;
    vec2 fallImpact = vec2(354.6, -54.0);
    vec2 fromFall = p - fallImpact;
    float dFall = length(fromFall);

    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 viewDir = viewVec / max(camDist, 0.0001);

    // Finite-difference organic choppy ripple normals (no periodic sine dots!)
    float eps = 0.24;
    float hC = wpWaveHeight(p, uTime);
    float hX = wpWaveHeight(p + vec2(eps, 0.0), uTime);
    float hZ = wpWaveHeight(p + vec2(0.0, eps), uTime);

    float ringWave = sin(dFall * 3.1 - uTime * 4.2 + hC * 2.2) * exp(-dFall * 0.065);
    vec2 radDir = fromFall / max(dFall, 0.01);

    float nx = (hC - hX) * 0.78 + radDir.x * ringWave * 0.14;
    float nz = (hC - hZ) * 0.78 + radDir.y * ringWave * 0.14;
    vec3 normal = normalize(vec3(nx, 1.0, nz));

    // Deep overhang cliff shadow on the eastern back water vs. bright sunlit milky-jade foreground (like photo!)
    float shadowWarp = (hC - 0.5) * 2.8;
    float cliffShadow = smoothstep(344.0, 352.5, p.x + shadowWarp);
    float sideBankShadow = smoothstep(0.70, 0.98, vPoolNorm) * smoothstep(334.0, 348.0, p.x);
    float shadowMask = clamp(max(cliffShadow * 0.92, sideBankShadow * 0.76), 0.0, 1.0);

    // Milky luminous jade-turquoise body with organic sunlit ripple crests & pale mint caustics
    float crestShade = 0.86 + 0.28 * hC;
    vec3 waterCol = mix(uPoolJade * crestShade, uPoolShadow * (0.85 + 0.3 * hC), shadowMask);
    // Subtle translucent milky-sage caustic shimmer across sunlit foreground ripples
    float caustic = smoothstep(0.56, 0.84, hC) * (1.0 - shadowMask * 0.88);
    waterCol = mix(waterCol, uPoolJade * 1.24 + vec3(0.06, 0.09, 0.07), caustic * 0.34);

    // Natural sky & overhanging canopy Fresnel reflection
    float ndotv = max(dot(viewDir, normal), 0.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.1);
    vec3 skyRefl = mix(uSkyHorizon, uPoolJade * 1.16, 0.48);
    vec3 envCol = mix(uPoolShadow * 0.82, skyRefl, 1.0 - shadowMask * 0.88);
    waterCol = mix(waterCol, envCol, clamp(0.14 + fresnel * 0.42, 0.0, 0.62));

    // Crisp organic sun & sky-opening glint streaks across choppy wave facets (irregular, sparkling like photo!)
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0001);
    float sunSparkle = pow(ndoth, 110.0) * 1.55 + pow(ndoth, 24.0) * 0.20;
    // Fine irregular micro-glints on steep facing ripple facets
    float microSpec = smoothstep(0.16, 0.36, -nx * 0.75 + nz * 0.45) * smoothstep(0.58, 0.86, hC) * (1.0 - shadowMask * 0.78);
    waterCol += uSunColor * sunSparkle * (1.0 - shadowMask * 0.65);
    waterCol += mix(vec3(0.95, 1.0, 0.97), uSunColor, 0.35) * microSpec * 0.58;

    // Churning white foam collar & aerated bubble streaks radiating out from the waterfall plunge base
    float splashRing = 1.0 - smoothstep(1.8, 5.8, dFall);
    float splashNoise = wpNoise(vec2(dFall * 1.8 - uTime * 2.2, atan(fromFall.y, fromFall.x) * 3.5));
    float foamMask = clamp(
      (1.0 - smoothstep(1.4, 4.1, dFall)) * 0.94 +
      splashRing * smoothstep(0.42, 0.82, splashNoise) * 0.68,
      0.0,
      1.0
    );
    vec3 foamCol = mix(vec3(0.93, 0.98, 0.98), uSunColor * 0.28 + vec3(0.75), 0.3);
    waterCol = mix(waterCol, foamCol, foamMask * 0.92);

    // Subtle foaming water-line edge right against mossy shore boulders
    float shoreRim = smoothstep(0.90, 0.99, vPoolNorm) * smoothstep(0.35, 0.78, hC);
    waterCol = mix(waterCol, foamCol, shoreRim * 0.24);

    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    waterCol = mix(waterCol, uFogColor, fogFactor);

    // Translucent rocky shallow shore -> rich luminous pool body
    float edgeAlpha = 1.0 - smoothstep(0.92, 1.03, vPoolNorm);
    float alpha = edgeAlpha * mix(0.93, 0.62, smoothstep(0.76, 0.98, vPoolNorm));
    gl_FragColor = vec4(waterCol, clamp(alpha + foamMask * 0.25, 0.0, 0.97));
  }
`;

const WATERFALL_POOL_PALETTES: Record<TimeOfDay, { jade: string; shadow: string }> = {
  morning: { jade: '#86bfa8', shadow: '#19372a' },
  afternoon: { jade: '#88c2ac', shadow: '#183629' },
  golden: { jade: '#80b097', shadow: '#172e24' },
  dusk: { jade: '#3c6864', shadow: '#0e1e1c' },
};

/**
 * Soft rising waterfall spray mist billboards & eerie low drifting Dark Forest ground mist shader.
 */
const FOREST_MIST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FOREST_MIST_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uMistColor;
  uniform float uOpacity;
  uniform float uRiseSpeed;
  varying vec2 vUv;

  void main() {
    vec2 c = vUv - vec2(0.5);
    float radial = 1.0 - smoothstep(0.12, 0.5, length(c));
    float w1 = sin(vUv.x * 6.5 + uTime * 0.42 + vUv.y * 3.0) * 0.5 + 0.5;
    float w2 = cos(vUv.y * 5.2 - uTime * uRiseSpeed - vUv.x * 4.2) * 0.5 + 0.5;
    float wisp = radial * (0.45 + 0.55 * w1 * w2);
    if (wisp < 0.02) discard;
    gl_FragColor = vec4(uMistColor, wisp * uOpacity);
  }
`;

interface ForestTreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  leanX: number;
  leanZ: number;
  tint: string;
}

interface ForestFernInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  pitch: number;
  tint: string;
}

/**
 * Deterministically places:
 * 1. Dense ancient gnarled broadleaf trees & gloomy dark conifers along the eerie 72m Dark Forest tunnel
 *    (including leaning archway portal trees at x ≈ 251 and arching canopy tunnels overhead)
 * 2. Lush sunlit overhanging rainforest/woodland trees crowning the Waterfall Grotto cliff rim
 *    while leaving a clear open sky window right above the waterfall crest (matching reference photo!)
 * 3. Shadowy understory ferns lining the dark trail AND damp wet cliff-ledge ferns flanking the waterfall
 */
function generateDarkForestAndGrottoFoliage(): {
  gnarledTrees: ForestTreeInstance[];
  darkConifers: ForestTreeInstance[];
  ferns: ForestFernInstance[];
} {
  const rng = mulberry32(991731);
  const gnarledTrees: ForestTreeInstance[] = [];
  const darkConifers: ForestTreeInstance[] = [];
  const ferns: ForestFernInstance[] = [];

  const maxGnarled = IS_MOBILE_DEVICE ? 54 : 112;
  const maxConifers = IS_MOBILE_DEVICE ? 46 : 96;
  const maxFerns = IS_MOBILE_DEVICE ? 64 : 135;

  // Brooding deep twilight tints inside the dark old-growth woods
  const darkGnarledTints = ['#48594a', '#3d4d42', '#52624c', '#36453c', '#455442'];
  const darkConiferTints = ['#3b4d40', '#314237', '#445746', '#2c3b33'];
  // Sunlit bright emerald/olive tints crowning the Waterfall Grotto cliff rim (like reference photo!)
  const grottoSunlitTints = ['#c7e49e', '#b6d88b', '#d4ecad', '#a9cf7e', '#cfe59a'];

  const allTreeCoords: { x: number; z: number }[] = [];

  const canPlaceTree = (x: number, z: number, minGap: number, allowCloseToPath = false): boolean => {
    if (isInsideWaterfallPool(x, z, 2.2)) return false;
    const minPathClear = allowCloseToPath ? 3.5 : 4.2;
    if (x >= 244 && x <= 324 && Math.abs(z - getDarkForestPathZ(x)) < minPathClear) return false;
    if (x < 252 && getDistanceToFootpath(x, z) < 4.4) return false;
    if (getSnowFactor(x, z) > 0.42 || getDistanceToSnowTrail(x, z) < 4.5) return false;
    // Keep the western waterfall viewing clearing unobstructed so the pool & cliff vista pops cleanly!
    if (x >= 319 && x <= 332 && Math.abs(z - WATERFALL_Z) < 11.5) return false;
    for (let i = 0; i < allTreeCoords.length; i++) {
      if (Math.hypot(x - allTreeCoords[i].x, z - allTreeCoords[i].z) < minGap) return false;
    }
    return true;
  };

  const pushGnarled = (
    x: number,
    z: number,
    scale: number,
    leanX: number,
    leanZ: number,
    tint: string,
    yOverride?: number
  ) => {
    const y = (yOverride ?? getTerrainMeshHeight(x, z)) - 0.35;
    gnarledTrees.push({ x, y, z, scale, rotY: rng() * Math.PI * 2, leanX, leanZ, tint });
    allTreeCoords.push({ x, z });
  };

  const pushConifer = (
    x: number,
    z: number,
    scale: number,
    leanX: number,
    leanZ: number,
    tint: string,
    yOverride?: number
  ) => {
    const y = (yOverride ?? getTerrainMeshHeight(x, z)) - 0.35;
    darkConifers.push({ x, y, z, scale, rotY: rng() * Math.PI * 2, leanX, leanZ, tint });
    allTreeCoords.push({ x, z });
  };

  // 1. Hero Dark Forest Portal Archway Trees right at the eastern path entrance (x ≈ 251, z = -56)
  //    Leaning dramatically inward over the dirt trail to signal entering the dense dark woods!
  pushGnarled(FOREST_ENTRANCE_X - 1.2, FOREST_ENTRANCE_Z - 4.5, 1.32, 0.04, 0.16, '#3e4e42');
  pushGnarled(FOREST_ENTRANCE_X - 0.8, FOREST_ENTRANCE_Z + 4.6, 1.28, -0.03, -0.17, '#38483d');
  pushConifer(FOREST_ENTRANCE_X + 2.5, FOREST_ENTRANCE_Z - 8.2, 1.65, 0, 0.06, '#2f4036');
  pushConifer(FOREST_ENTRANCE_X + 2.8, FOREST_ENTRANCE_Z + 8.5, 1.58, 0, -0.06, '#34463a');

  // 2. Interlocking Dark Tunnel Canopy Trees lining BOTH sides of the winding 72m Dark Forest trail
  const tunnelSamples = IS_MOBILE_DEVICE ? 12 : 20;
  for (let i = 0; i < tunnelSamples; i++) {
    const x = 256 + (i / (tunnelSamples - 1)) * 58 + (rng() - 0.5) * 2.2;
    const pz = getDarkForestPathZ(x);
    for (const side of [-1, 1]) {
      const z = pz + side * (4.1 + rng() * 2.2);
      if (!canPlaceTree(x, z, 4.4, true)) continue;
      // Lean gently inward over the path to form a dense eerie overhanging branch ceiling!
      const leanZ = -side * (0.09 + rng() * 0.09);
      const leanX = (rng() - 0.5) * 0.08;
      const scale = 1.08 + rng() * 0.42;
      const tint = darkGnarledTints[Math.floor(rng() * darkGnarledTints.length)];
      if (gnarledTrees.length < maxGnarled) {
        pushGnarled(x, z, scale, leanX, leanZ, tint);
      }
    }
  }

  // 3. Lush Sunlit Canopy Trees Framing Left & Right Cliff Shoulders with a Clear Sky Window Above the Waterfall!
  const cliffTreeSpecs: [number, number, number, number][] = [
    // Left (North) cliff rim towering lush trees leaning subtly toward the open sky window
    [-0.36, 2.8, 1.46, 0.16],
    [-0.58, 2.1, 1.32, 0.12],
    [-0.82, 3.6, 1.45, 0.08],
    [-1.06, 2.4, 1.32, 0.06],
    [-1.28, 3.4, 1.2, 0.05],
    [-0.48, 7.6, 1.35, 0.08],
    // Right (South) cliff rim towering lush trees leaning subtly toward the open sky window
    [0.36, 2.7, 1.52, -0.16],
    [0.58, 2.2, 1.38, -0.13],
    [0.82, 3.5, 1.42, -0.09],
    [1.06, 2.5, 1.28, -0.07],
    [1.26, 3.2, 1.2, -0.05],
    [0.48, 7.4, 1.38, -0.08],
  ];
  for (let i = 0; i < cliffTreeSpecs.length; i++) {
    const [theta, extraR, scale, leanZ] = cliffTreeSpecs[i];
    const tx = WATERFALL_POOL_CENTER.x + Math.cos(theta) * (WATERFALL_POOL_RX + extraR);
    const tz = WATERFALL_POOL_CENTER.z + Math.sin(theta) * (WATERFALL_POOL_RZ + extraR);
    const tint = grottoSunlitTints[i % grottoSunlitTints.length];
    const baseY = Math.max(getTerrainMeshHeight(tx, tz), WATERFALL_CLIFF_TOP_Y - 0.5);
    pushGnarled(tx, tz, scale, -0.06, leanZ, tint, baseY);
  }

  // 4. Dense Surrounding Dark Old-Growth Forest Wall (deep multi-layered gnarled trees + towering dark conifers
  //    making the entire eastern woods feel genuinely thick, impenetrable, and atmospheric from outside & inside!)
  let guard = 0;
  while (gnarledTrees.length < maxGnarled && guard < maxGnarled * 14) {
    guard++;
    const x = 247 + rng() * 102;
    const z = WATERFALL_Z + (rng() - 0.5) * 124;
    if (!canPlaceTree(x, z, 6.2)) continue;
    // Preserve the open sky patch directly behind the waterfall notch
    if (x > 346 && Math.abs(z - WATERFALL_Z) < 10) continue;
    const nearGrotto = Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) < 34;
    const tint = nearGrotto
      ? grottoSunlitTints[Math.floor(rng() * grottoSunlitTints.length)]
      : darkGnarledTints[Math.floor(rng() * darkGnarledTints.length)];
    pushGnarled(x, z, 0.95 + rng() * 0.62, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1, tint);
  }

  guard = 0;
  while (darkConifers.length < maxConifers && guard < maxConifers * 14) {
    guard++;
    const x = 245 + rng() * 118;
    const z = WATERFALL_Z + (rng() - 0.5) * 136;
    if (!canPlaceTree(x, z, 5.4)) continue;
    // Keep conifers back from the immediate grotto rim so sunlit broadleaf canopies & open sky frame the waterfall
    if (x > 328 && Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) < 34) continue;
    const tint = darkConiferTints[Math.floor(rng() * darkConiferTints.length)];
    pushConifer(x, z, 1.15 + rng() * 0.95, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.06, tint);
  }

  // 5. Lush Dark-Green Damp Ferns & Mossy Cliff-Edge Foliage:
  //    A) Hanging thick & visibly along the shadowed lower basalt ledges on BOTH sides of the waterfall
  const cliffFernTints = ['#38612b', '#487635', '#2e5225', '#52803a'];
  const lowerFernCount = Math.floor(maxFerns * 0.34);
  for (let i = 0; i < lowerFernCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const theta = side * (0.21 + rng() * 0.96);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const rScale = 0.89 + rng() * 0.07;
    const fx = WATERFALL_POOL_CENTER.x + cosT * WATERFALL_POOL_RX * rScale;
    const fz = WATERFALL_POOL_CENTER.z + sinT * WATERFALL_POOL_RZ * rScale;
    const fy = WATERFALL_POOL_WATER_Y + 1.0 + rng() * 3.6;
    const rotY = Math.atan2(-cosT, -sinT) + (rng() - 0.5) * 0.5;
    ferns.push({
      x: fx,
      y: fy,
      z: fz,
      scale: 1.15 + rng() * 0.95,
      rotY,
      pitch: 0.34 + rng() * 0.3,
      tint: cliffFernTints[Math.floor(rng() * cliffFernTints.length)],
    });
  }

  //    B) Lush sunlit shrubs & fern garlands spilling over the upper basalt cliff rim on left & right of waterfall!
  const rimFernTints = ['#6ea145', '#5a8c38', '#83b551', '#4b7a30'];
  const rimFernCount = Math.floor(maxFerns * 0.24);
  for (let i = 0; i < rimFernCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const theta = side * (0.22 + rng() * 0.94);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const fx = WATERFALL_POOL_CENTER.x + cosT * (WATERFALL_POOL_RX + 0.15 + rng() * 1.1);
    const fz = WATERFALL_POOL_CENTER.z + sinT * (WATERFALL_POOL_RZ + 0.15 + rng() * 1.1);
    const fy = WATERFALL_CLIFF_TOP_Y - 0.9 + rng() * 2.1;
    const rotY = Math.atan2(-cosT, -sinT) + (rng() - 0.5) * 0.6;
    ferns.push({
      x: fx,
      y: fy,
      z: fz,
      scale: 1.35 + rng() * 1.05,
      rotY,
      pitch: 0.22 + rng() * 0.26,
      tint: rimFernTints[Math.floor(rng() * rimFernTints.length)],
    });
  }

  //    C) Dense woodland shadow ferns lining both edges of the Dark Forest corridor & grotto banks
  const trailFernTints = ['#2c4223', '#23361d', '#364d29', '#3f572d'];
  guard = 0;
  while (ferns.length < maxFerns && guard < maxFerns * 8) {
    guard++;
    const x = 247 + rng() * 88;
    const pathZ = getDarkForestPathZ(x);
    const side = rng() < 0.5 ? -1 : 1;
    const z = x < 322 ? pathZ + side * (2.3 + rng() * 9.5) : WATERFALL_Z + (rng() - 0.5) * 46;
    if (isInsideWaterfallPool(x, z, 0.8)) continue;
    if (x < 324 && Math.abs(z - pathZ) < 2.2) continue;
    const y = getTerrainMeshHeight(x, z);
    ferns.push({
      x,
      y: y - 0.04,
      z,
      scale: 0.68 + rng() * 0.9,
      rotY: rng() * Math.PI * 2,
      pitch: (rng() - 0.5) * 0.14,
      tint: trailFernTints[Math.floor(rng() * trailFernTints.length)],
    });
  }

  return { gnarledTrees, darkConifers, ferns };
}

export const DarkForestWaterfallWorld: React.FC<DarkForestWaterfallWorldProps> = React.memo(
  ({ timeOfDay, paused = false }) => {
    const gnarledTrunkRef = useRef<THREE.InstancedMesh>(null);
    const gnarledFoliageRef = useRef<THREE.InstancedMesh>(null);
    const coniferTrunkRef = useRef<THREE.InstancedMesh>(null);
    const coniferFoliageRef = useRef<THREE.InstancedMesh>(null);
    const fernRef = useRef<THREE.InstancedMesh>(null);
    const windUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

    const assets = useMemo(() => {
      const leafTex = createLeafClusterTexture();
      const ancientTree = createAncientForestTreeGeometries();
      const coniferTree = createConiferTreeGeometries();
      const fernGeo = createFernClusterGeometry();
      const cliffGeo = createBasaltCliffAmphitheaterGeometry();
      const propsGeo = createDarkForestPropsGeometry();
      const waterfallGeo = createWaterfallCascadeGeometry();
      const poolGeo = createWaterfallPoolGeometry();

      const gnarledTrunkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.01,
        envMapIntensity: 0,
      });

      const gnarledFoliageMat = new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: 0.38,
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.01,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      applyMeadowWind(gnarledFoliageMat, windUniforms, 0.035, 'dark-forest-canopy', 0, false);

      const coniferTrunkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.93,
        metalness: 0.01,
        envMapIntensity: 0,
      });

      const coniferFoliageMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.01,
        envMapIntensity: 0,
      });
      applyMeadowWind(coniferFoliageMat, windUniforms, 0.025, 'dark-forest-conifer', 0, false);

      const fernMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.74,
        metalness: 0.02,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      applyMeadowWind(fernMat, windUniforms, 0.04, 'dark-forest-fern', 0, false);

      const cliffMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.04,
        envMapIntensity: 0,
      });
      applyBasaltCliffShader(cliffMat);

      const propsMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.02,
        envMapIntensity: 0,
      });

      const initPreset = TIME_OF_DAY_PRESETS[timeOfDay];
      const initPool = WATERFALL_POOL_PALETTES[timeOfDay];

      const waterfallUniforms = {
        uTime: { value: 0 },
        uSunColor: { value: new THREE.Color(initPreset.sunColor) },
        uSkyHorizon: { value: new THREE.Color(initPreset.skyHorizon) },
        uFogColor: { value: new THREE.Color(initPreset.fogColor) },
        uFogNear: { value: 180.0 },
        uFogFar: { value: 950.0 },
      };

      const waterfallMat = new THREE.ShaderMaterial({
        uniforms: waterfallUniforms,
        vertexShader: WATERFALL_VERTEX_SHADER,
        fragmentShader: WATERFALL_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const poolUniforms = {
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
        uPoolJade: { value: new THREE.Color(initPool.jade) },
        uPoolShadow: { value: new THREE.Color(initPool.shadow) },
        uFogColor: { value: new THREE.Color(initPreset.fogColor) },
        uFogNear: { value: 180.0 },
        uFogFar: { value: 950.0 },
      };

      const poolMat = new THREE.ShaderMaterial({
        uniforms: poolUniforms,
        vertexShader: WATERFALL_POOL_VERTEX_SHADER,
        fragmentShader: WATERFALL_POOL_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
      });

      // Eerie ghostly ground mist planes inside the Dark Forest tunnel
      const forestMistUniforms = {
        uTime: { value: 0 },
        uMistColor: { value: new THREE.Color('#8ea59f') },
        uOpacity: { value: 0.16 },
        uRiseSpeed: { value: 0.35 },
      };
      const forestMistMat = new THREE.ShaderMaterial({
        uniforms: forestMistUniforms,
        vertexShader: FOREST_MIST_VERTEX_SHADER,
        fragmentShader: FOREST_MIST_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      // Rising white spray mist billows right at the waterfall splash base
      const sprayMistUniforms = {
        uTime: { value: 0 },
        uMistColor: { value: new THREE.Color('#eef7f6') },
        uOpacity: { value: 0.34 },
        uRiseSpeed: { value: 1.55 },
      };
      const sprayMistMat = new THREE.ShaderMaterial({
        uniforms: sprayMistUniforms,
        vertexShader: FOREST_MIST_VERTEX_SHADER,
        fragmentShader: FOREST_MIST_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const mistPlaneGeo = new THREE.PlaneGeometry(1, 1);

      return {
        leafTex,
        ancientTree,
        coniferTree,
        fernGeo,
        cliffGeo,
        propsGeo,
        waterfallGeo,
        poolGeo,
        mistPlaneGeo,
        gnarledTrunkMat,
        gnarledFoliageMat,
        coniferTrunkMat,
        coniferFoliageMat,
        fernMat,
        cliffMat,
        propsMat,
        waterfallMat,
        waterfallUniforms,
        poolMat,
        poolUniforms,
        forestMistMat,
        forestMistUniforms,
        sprayMistMat,
        sprayMistUniforms,
        dispose: () => {
          leafTex.dispose();
          ancientTree.dispose();
          coniferTree.dispose();
          fernGeo.dispose();
          cliffGeo.dispose();
          propsGeo.dispose();
          waterfallGeo.dispose();
          poolGeo.dispose();
          mistPlaneGeo.dispose();
          gnarledTrunkMat.dispose();
          gnarledFoliageMat.dispose();
          coniferTrunkMat.dispose();
          coniferFoliageMat.dispose();
          fernMat.dispose();
          cliffMat.dispose();
          propsMat.dispose();
          waterfallMat.dispose();
          poolMat.dispose();
          forestMistMat.dispose();
          sprayMistMat.dispose();
        },
      };
    }, [windUniforms]);

    useEffect(() => {
      return () => {
        assets.dispose();
      };
    }, [assets]);

    const foliageData = useMemo(() => generateDarkForestAndGrottoFoliage(), []);

    // Populate instanced meshes for ancient gnarled trees, dark conifers, and shadow ferns
    useEffect(() => {
      const mat = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const euler = new THREE.Euler();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();

      const gTrunk = gnarledTrunkRef.current;
      const gFol = gnarledFoliageRef.current;
      if (gTrunk && gFol) {
        for (let i = 0; i < foliageData.gnarledTrees.length; i++) {
          const t = foliageData.gnarledTrees[i];
          pos.set(t.x, t.y, t.z);
          euler.set(t.leanX, t.rotY, t.leanZ, 'YXZ');
          quat.setFromEuler(euler);
          scl.set(t.scale, t.scale * (0.94 + (i % 5) * 0.03), t.scale);
          mat.compose(pos, quat, scl);
          gTrunk.setMatrixAt(i, mat);
          gFol.setMatrixAt(i, mat);
          gFol.setColorAt(i, col.set(t.tint));
        }
        gTrunk.instanceMatrix.needsUpdate = true;
        gFol.instanceMatrix.needsUpdate = true;
        if (gFol.instanceColor) gFol.instanceColor.needsUpdate = true;
      }

      const cTrunk = coniferTrunkRef.current;
      const cFol = coniferFoliageRef.current;
      if (cTrunk && cFol) {
        for (let i = 0; i < foliageData.darkConifers.length; i++) {
          const t = foliageData.darkConifers[i];
          pos.set(t.x, t.y, t.z);
          euler.set(t.leanX, t.rotY, t.leanZ, 'YXZ');
          quat.setFromEuler(euler);
          scl.set(t.scale, t.scale * (0.96 + (i % 4) * 0.04), t.scale);
          mat.compose(pos, quat, scl);
          cTrunk.setMatrixAt(i, mat);
          cFol.setMatrixAt(i, mat);
          cFol.setColorAt(i, col.set(t.tint));
        }
        cTrunk.instanceMatrix.needsUpdate = true;
        cFol.instanceMatrix.needsUpdate = true;
        if (cFol.instanceColor) cFol.instanceColor.needsUpdate = true;
      }

      const fMesh = fernRef.current;
      if (fMesh) {
        for (let i = 0; i < foliageData.ferns.length; i++) {
          const f = foliageData.ferns[i];
          pos.set(f.x, f.y, f.z);
          euler.set(f.pitch, f.rotY, 0, 'YXZ');
          quat.setFromEuler(euler);
          scl.set(f.scale, f.scale * 0.92, f.scale);
          mat.compose(pos, quat, scl);
          fMesh.setMatrixAt(i, mat);
          fMesh.setColorAt(i, col.set(f.tint));
        }
        fMesh.instanceMatrix.needsUpdate = true;
        if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
      }
    }, [foliageData]);

    // Precompute eerie drifting mist cloud placements along the Dark Forest corridor
    const forestMistPlanes = useMemo(() => {
      const list: { pos: [number, number, number]; scale: [number, number, number]; rotY: number }[] = [];
      const count = IS_MOBILE_DEVICE ? 7 : 13;
      for (let i = 0; i < count; i++) {
        const x = 257 + (i / (count - 1)) * 55;
        const pz = getDarkForestPathZ(x) + ((i % 3) - 1) * 3.8;
        const py = getTerrainMeshHeight(x, pz) + 1.35 + (i % 2) * 0.55;
        list.push({
          pos: [x, py, pz],
          scale: [16 + (i % 3) * 4, 4.4 + (i % 2) * 1.2, 1],
          rotY: (i % 2 === 0 ? 1 : -1) * (0.35 + (i % 3) * 0.25) + Math.PI * 0.5,
        });
      }
      return list;
    }, []);

    // Rising frothy spray mist billows right at the base of the crashing waterfall
    const sprayBillows = useMemo(
      () => [
        { pos: [353.8, WATERFALL_POOL_WATER_Y + 1.4, WATERFALL_Z] as [number, number, number], scale: [6.8, 3.4, 1] as [number, number, number], rotY: Math.PI * 0.5 },
        { pos: [353.4, WATERFALL_POOL_WATER_Y + 2.1, WATERFALL_Z - 1.9] as [number, number, number], scale: [5.4, 3.8, 1] as [number, number, number], rotY: Math.PI * 0.42 },
        { pos: [353.4, WATERFALL_POOL_WATER_Y + 2.0, WATERFALL_Z + 1.9] as [number, number, number], scale: [5.4, 3.6, 1] as [number, number, number], rotY: Math.PI * 0.58 },
        { pos: [352.6, WATERFALL_POOL_WATER_Y + 1.1, WATERFALL_Z] as [number, number, number], scale: [7.6, 2.5, 1] as [number, number, number], rotY: Math.PI * 0.5 },
      ],
      []
    );

    const targets = useMemo(() => {
      const p = TIME_OF_DAY_PRESETS[timeOfDay];
      const pool = WATERFALL_POOL_PALETTES[timeOfDay];
      return {
        sunDir: new THREE.Vector3(p.sunDirection[0], p.sunDirection[1], p.sunDirection[2]).normalize(),
        sunColor: new THREE.Color(p.sunColor),
        skyHorizon: new THREE.Color(p.skyHorizon),
        fogColor: new THREE.Color(p.fogColor),
        poolJade: new THREE.Color(pool.jade),
        poolShadow: new THREE.Color(pool.shadow),
      };
    }, [timeOfDay]);

    useFrame((state, delta) => {
      if (paused) return;
      const t = state.clock.getElapsedTime();
      const dt = Math.min(delta, 0.1);
      const blend = 1 - Math.exp(-3.2 * dt);

      windUniforms.uTime.value = t;
      assets.forestMistUniforms.uTime.value = t;
      assets.sprayMistUniforms.uTime.value = t;

      const wf = assets.waterfallUniforms;
      wf.uTime.value = t;
      wf.uSunColor.value.lerp(targets.sunColor, blend);
      wf.uSkyHorizon.value.lerp(targets.skyHorizon, blend);
      wf.uFogColor.value.lerp(targets.fogColor, blend);

      const pu = assets.poolUniforms;
      pu.uTime.value = t;
      pu.uSunDir.value.lerp(targets.sunDir, blend).normalize();
      pu.uSunColor.value.lerp(targets.sunColor, blend);
      pu.uSkyHorizon.value.lerp(targets.skyHorizon, blend);
      pu.uPoolJade.value.lerp(targets.poolJade, blend);
      pu.uPoolShadow.value.lerp(targets.poolShadow, blend);
      pu.uFogColor.value.lerp(targets.fogColor, blend);
    });

    if (paused) return null;

    return (
      <group>
        {/* Subtle Turquoise Pool & Sky-Opening Bounce Fill Illuminating the West-Facing Basalt Columns & Ferns */}
        <pointLight
          position={[343, 8.6, WATERFALL_Z]}
          color={timeOfDay === 'golden' ? '#e2f0df' : timeOfDay === 'dusk' ? '#7ba7a8' : '#c8efe0'}
          intensity={timeOfDay === 'dusk' ? 16 : 42}
          distance={40}
          decay={1.8}
        />

        {/* Sculpted Columnar Basalt Waterfall Cliff Amphitheater & Grotto Shore Boulders */}
        <mesh
          geometry={assets.cliffGeo}
          material={assets.cliffMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
          frustumCulled={false}
        />

        {/* Creepy Dark Forest Props: Hanging Moss Vines, Fallen Mossy Logs, & Trailside Boulders */}
        <mesh
          geometry={assets.propsGeo}
          material={assets.propsMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
          frustumCulled={false}
        />

        {/* Luminous Milky-Jade / Turquoise Waterfall Plunge Pool */}
        <mesh
          position={[0, WATERFALL_POOL_WATER_Y, 0]}
          geometry={assets.poolGeo}
          material={assets.poolMat}
          renderOrder={2}
          frustumCulled={false}
        />

        {/* Animated Foaming Multi-Layered Waterfall Cascade */}
        <mesh
          geometry={assets.waterfallGeo}
          material={assets.waterfallMat}
          renderOrder={3}
          frustumCulled={false}
        />

        {/* Rising White Waterfall Spray Mist Billows */}
        {sprayBillows.map((m, idx) => (
          <mesh
            key={`spray-${idx}`}
            position={m.pos}
            rotation={[0, m.rotY, 0]}
            scale={m.scale}
            geometry={assets.mistPlaneGeo}
            material={assets.sprayMistMat}
            renderOrder={4}
            frustumCulled={false}
          />
        ))}

        {/* Eerie Low Drifting Mist Ribbons Inside the Shadowy Dark Forest Corridor */}
        {forestMistPlanes.map((m, idx) => (
          <mesh
            key={`fmist-${idx}`}
            position={m.pos}
            rotation={[0, m.rotY, 0]}
            scale={m.scale}
            geometry={assets.mistPlaneGeo}
            material={assets.forestMistMat}
            renderOrder={4}
            frustumCulled={false}
          />
        ))}

        {/* Ancient Gnarled Dark Forest Trees & Sunlit Waterfall Cliff-Rim Canopy Trees */}
        {foliageData.gnarledTrees.length > 0 && (
          <>
            <instancedMesh
              ref={gnarledTrunkRef}
              args={[assets.ancientTree.trunk, assets.gnarledTrunkMat, foliageData.gnarledTrees.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
            <instancedMesh
              ref={gnarledFoliageRef}
              args={[assets.ancientTree.foliage, assets.gnarledFoliageMat, foliageData.gnarledTrees.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
          </>
        )}

        {/* Dense Dark Old-Growth Conifers Enclosing the Eastern Forest Trail */}
        {foliageData.darkConifers.length > 0 && (
          <>
            <instancedMesh
              ref={coniferTrunkRef}
              args={[assets.coniferTree.trunk, assets.coniferTrunkMat, foliageData.darkConifers.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
            <instancedMesh
              ref={coniferFoliageRef}
              args={[assets.coniferTree.foliage, assets.coniferFoliageMat, foliageData.darkConifers.length]}
              castShadow={!IS_MOBILE_DEVICE}
              receiveShadow
              frustumCulled={false}
            />
          </>
        )}

        {/* Damp Dark-Green Shadow Ferns Lining the Dark Trail & Hanging Along the Basalt Waterfall Ledges */}
        {foliageData.ferns.length > 0 && (
          <instancedMesh
            ref={fernRef}
            args={[assets.fernGeo, assets.fernMat, foliageData.ferns.length]}
            receiveShadow
            frustumCulled={false}
          />
        )}
      </group>
    );
  }
);
