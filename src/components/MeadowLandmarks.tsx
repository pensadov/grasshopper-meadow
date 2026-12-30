import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FOOTPATH_CONTROL_POINTS,
  FOOTPATH_CORE_POINTS,
  SNOW_TRAIL_CONTROL_POINTS,
  FOREST_ENTRANCE_X,
  FOREST_ENTRANCE_Z,
  FROZEN_LAKE_CENTER,
  POND_CENTER,
  POND_WATER_Y,
  getPondRadiusAtAngle,
  getTerrainMeshHeight,
  getDistanceToFootpath,
  getSnowFactor,
} from './terrainUtils';
import { mulberry32, applyMeadowWind } from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface MeadowLandmarksProps {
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

function paintWoodBox(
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
 * Builds a terrain-hugging winding dirt footpath ribbon with feathered alpha edges
 * so it blends naturally into the surrounding meadow grass.
 */
function createFootpathGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    FOOTPATH_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );

  const lengthSteps = IS_MOBILE_DEVICE ? 240 : 380;
  const acrossOffsets = [-1.0, -0.45, 0.0, 0.45, 1.0];
  const acrossAlphas = [0.0, 0.92, 1.0, 0.92, 0.0];
  const colsPerRow = acrossOffsets.length;

  const positions: number[] = [];
  const colors: number[] = [];
  const edgeAlphas: number[] = [];
  const indices: number[] = [];

  const centerCol = new THREE.Color('#c8ab7e');
  const rutCol = new THREE.Color('#b59466');
  const edgeCol = new THREE.Color('#8e8554');
  const darkForestLoam = new THREE.Color('#473b2d');
  const darkForestMossEdge = new THREE.Color('#2d3826');
  const tmp = new THREE.Color();

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();

  for (let i = 0; i <= lengthSteps; i++) {
    const u = i / lengthSteps;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan);
    tan.y = 0;
    tan.normalize();

    const perpX = -tan.z;
    const perpZ = tan.x;

    // Taper gently at the eastern waterfall pool shore (u -> 0) while keeping west stairhead solid
    const endFade = THREE.MathUtils.smoothstep(u, 0.0, 0.018);
    const forestShade = THREE.MathUtils.smoothstep(pt.x, 244, 266);
    const halfWidth =
      (1.55 + Math.sin(u * 26.0) * 0.22 + Math.cos(u * 11.0) * 0.14) *
      THREE.MathUtils.lerp(1.0, 0.84, forestShade);

    for (let j = 0; j < colsPerRow; j++) {
      const f = acrossOffsets[j];
      const wx = pt.x + perpX * f * halfWidth;
      const wz = pt.z + perpZ * f * halfWidth;
      const groundY = getTerrainMeshHeight(wx, wz);
      const lift = Math.abs(f) >= 0.99 ? 0.012 : 0.032;

      positions.push(wx, groundY + lift, wz);

      // Subtle mottled earthen warmth along the trail, shifting to damp shadowy woodland loam in the Dark Forest
      const pebbleNoise =
        0.5 +
        0.3 * Math.sin(wx * 0.75 + wz * 0.55) +
        0.2 * Math.cos(wx * 1.4 - wz * 1.1);
      if (Math.abs(f) >= 0.95) {
        tmp.copy(edgeCol);
        if (forestShade > 0.01) tmp.lerp(darkForestMossEdge, forestShade * 0.88);
      } else if (Math.abs(f) >= 0.4) {
        tmp.lerpColors(rutCol, centerCol, pebbleNoise * 0.55);
        if (forestShade > 0.01) tmp.lerp(darkForestLoam, forestShade * 0.78);
      } else {
        tmp.lerpColors(rutCol, centerCol, 0.5 + pebbleNoise * 0.5);
        if (forestShade > 0.01) tmp.lerp(darkForestLoam, forestShade * 0.74);
      }

      colors.push(tmp.r, tmp.g, tmp.b);
      edgeAlphas.push(acrossAlphas[j] * endFade);
    }
  }

  for (let i = 0; i < lengthSteps; i++) {
    const row = i * colsPerRow;
    const next = (i + 1) * colsPerRow;
    for (let j = 0; j < colsPerRow - 1; j++) {
      indices.push(row + j, row + j + 1, next + j);
      indices.push(row + j + 1, next + j + 1, next + j);
    }
  }

  // Secondary winter trail branching left (North) before the Dark Forest up to the Frozen Lake shore
  const snowCurve = new THREE.CatmullRomCurve3(
    SNOW_TRAIL_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );
  const snowSteps = IS_MOBILE_DEVICE ? 76 : 120;
  const snowBaseVert = positions.length / 3;
  const snowPackedCenter = new THREE.Color('#c9d9e6');
  const snowPackedRut = new THREE.Color('#97aec0');
  const snowEdge = new THREE.Color('#dce9f5');

  for (let i = 0; i <= snowSteps; i++) {
    const u = i / snowSteps;
    snowCurve.getPointAt(u, pt);
    snowCurve.getTangentAt(u, tan);
    tan.y = 0;
    tan.normalize();

    const perpX = -tan.z;
    const perpZ = tan.x;

    // Feather cleanly at the fork join (u -> 0) and where the trail opens onto the snowy lakeside overlook (u -> 1)
    const startFade = THREE.MathUtils.smoothstep(u, 0.0, 0.04);
    const lakeEndFade = 1 - THREE.MathUtils.smoothstep(u, 0.90, 1.0);
    const snowMix = THREE.MathUtils.clamp(getSnowFactor(pt.x, pt.z) * 1.12, 0, 1);
    const halfWidth = 1.48 + Math.sin(u * 14.0) * 0.16;

    for (let j = 0; j < colsPerRow; j++) {
      const f = acrossOffsets[j];
      const wx = pt.x + perpX * f * halfWidth;
      const wz = pt.z + perpZ * f * halfWidth;
      const groundY = getTerrainMeshHeight(wx, wz);
      const lift = Math.abs(f) >= 0.99 ? 0.014 : 0.036;

      positions.push(wx, groundY + lift, wz);

      const pebbleNoise =
        0.5 +
        0.3 * Math.sin(wx * 0.72 + wz * 0.58) +
        0.2 * Math.cos(wx * 1.3 - wz * 1.05);
      if (Math.abs(f) >= 0.95) {
        tmp.copy(edgeCol).lerp(snowEdge, snowMix);
      } else if (Math.abs(f) >= 0.4) {
        tmp.lerpColors(rutCol, centerCol, pebbleNoise * 0.55);
        tmp.lerp(snowPackedRut, snowMix * 0.88);
      } else {
        tmp.lerpColors(rutCol, centerCol, 0.5 + pebbleNoise * 0.5);
        tmp.lerp(snowPackedCenter, snowMix * 0.85);
      }

      colors.push(tmp.r, tmp.g, tmp.b);
      edgeAlphas.push(acrossAlphas[j] * startFade * lakeEndFade * (1 - snowMix * 0.22));
    }
  }

  for (let i = 0; i < snowSteps; i++) {
    const row = snowBaseVert + i * colsPerRow;
    const next = snowBaseVert + (i + 1) * colsPerRow;
    for (let j = 0; j < colsPerRow - 1; j++) {
      indices.push(row + j, row + j + 1, next + j);
      indices.push(row + j + 1, next + j + 1, next + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aEdgeAlpha', new THREE.Float32BufferAttribute(edgeAlphas, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds scenic weathered cedar split-rail fence sections along stretches of the footpath
 * without boxing the player in.
 */
function createWoodenFencesGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    FOOTPATH_CORE_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );

  // Scenic fence runs: [startU, endU, side (-1 left / +1 right), postCount]
  const runs: [number, number, number, number][] = [
    [0.14, 0.27, 1, 12], // East Rise hillside pasture fence
    [0.37, 0.5, -1, 13], // Clearing ridge leading toward the pond
    [0.54, 0.65, 1, 11], // Pond Overlook scenic rail
    [0.76, 0.87, -1, 11], // West Ridge overlook fence
  ];

  const parts: THREE.BufferGeometry[] = [];
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const rng = mulberry32(339911);

  for (const [u0, u1, side, postCount] of runs) {
    const postPositions: THREE.Vector3[] = [];
    for (let p = 0; p < postCount; p++) {
      const u = THREE.MathUtils.lerp(u0, u1, p / (postCount - 1));
      curve.getPointAt(u, pt);
      curve.getTangentAt(u, tan);
      tan.y = 0;
      tan.normalize();

      const perpX = -tan.z;
      const perpZ = tan.x;
      const offset = (3.4 + (rng() - 0.5) * 0.25) * side;
      const px = pt.x + perpX * offset;
      const pz = pt.z + perpZ * offset;
      const py = getTerrainMeshHeight(px, pz);
      postPositions.push(new THREE.Vector3(px, py, pz));

      // Sturdy weathered cedar post
      const postH = 1.45 + (rng() - 0.5) * 0.12;
      const post = paintWoodBox(0.18, postH, 0.18, '#8c7258', '#4f3d2d');
      post.rotateX((rng() - 0.5) * 0.06);
      post.rotateZ((rng() - 0.5) * 0.06);
      post.rotateY(Math.atan2(tan.x, tan.z) + (rng() - 0.5) * 0.1);
      post.translate(px, py + postH * 0.5 - 0.18, pz);
      parts.push(post);
    }

    // Connect adjacent posts with two split horizontal cedar rails
    for (let p = 0; p < postPositions.length - 1; p++) {
      const a = postPositions[p];
      const b = postPositions[p + 1];
      const segVec = new THREE.Vector3().subVectors(b, a);
      const segLen = segVec.length();
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const yaw = Math.atan2(segVec.x, segVec.z);
      const pitch = -Math.atan2(segVec.y, Math.hypot(segVec.x, segVec.z));

      for (const railHeight of [0.56, 1.04]) {
        const rail = paintWoodBox(0.08, 0.11, segLen + 0.14, '#9b8064', '#69533f');
        rail.rotateX(pitch);
        rail.rotateY(yaw);
        rail.translate(mid.x, mid.y + railHeight, mid.z);
        parts.push(rail);
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds 4 rustic wooden trail signposts at key exploration landmarks pointing along the trail.
 */
function createTrailMarkersGeometry(): THREE.BufferGeometry {
  const markers: {
    x: number;
    z: number;
    planks: { yaw: number; y: number; tint: string; tipTop?: string; tipBot?: string }[];
  }[] = [
    // Clearing Trailhead (pointing NW to Valley Pond and SE to East Rise)
    {
      x: -14.5,
      z: -18.5,
      planks: [
        { yaw: Math.atan2(-72 - -14.5, -92 - -18.5), y: 2.02, tint: '#b5946e' },
        { yaw: Math.atan2(108 - -14.5, 18 - -18.5), y: 1.66, tint: '#a4835e' },
      ],
    },
    // Pond Overlook (pointing W to West Ridge and SE back to Clearing)
    {
      x: -49.5,
      z: -77.5,
      planks: [
        { yaw: Math.atan2(-146 - -49.5, -132 - -77.5), y: 2.05, tint: '#b5946e' },
        { yaw: Math.atan2(0 - -49.5, 0 - -77.5), y: 1.68, tint: '#a4835e' },
      ],
    },
    // West Ridge Lookout (pointing back toward Valley Pond)
    {
      x: -144,
      z: -129,
      planks: [{ yaw: Math.atan2(-72 - -144, -92 - -129), y: 1.98, tint: '#b5946e' }],
    },
    // East Rise Trailhead (pointing back toward Clearing)
    {
      x: 104,
      z: 14,
      planks: [{ yaw: Math.atan2(0 - 104, 0 - 14), y: 1.98, tint: '#b5946e' }],
    },
    // Dark Forest / Frozen Lake Fork Signpost (pointing Left/North to Frozen Lake and East to Dark Forest)
    {
      x: 237.2,
      z: -66.5,
      planks: [
        {
          yaw: Math.atan2(FROZEN_LAKE_CENTER.x - 237.2, FROZEN_LAKE_CENTER.z - -66.5),
          y: 2.04,
          tint: '#bcc7d2',
          tipTop: '#bae6fd',
          tipBot: '#38bdf8',
        },
        {
          yaw: Math.atan2(FOREST_ENTRANCE_X - 237.2, FOREST_ENTRANCE_Z - -66.5),
          y: 1.68,
          tint: '#9b7f60',
          tipTop: '#5eead4',
          tipBot: '#0f766e',
        },
      ],
    },
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (const m of markers) {
    const gy = getTerrainMeshHeight(m.x, m.z);

    // Tall cedar signpost
    const post = paintWoodBox(0.22, 2.45, 0.22, '#7d6249', '#463526');
    post.translate(m.x, gy + 1.05, m.z);
    parts.push(post);

    // Small weathered cap
    const cap = paintWoodBox(0.28, 0.08, 0.28, '#8f7458', '#5e4937');
    cap.translate(m.x, gy + 2.31, m.z);
    parts.push(cap);

    // Directional arrow sign planks
    for (const plank of m.planks) {
      const board = paintWoodBox(0.08, 0.24, 1.08, plank.tint, '#6f5741');
      board.translate(0, 0, 0.42);
      board.rotateY(plank.yaw);
      board.translate(m.x, gy + plank.y, m.z);
      parts.push(board);

      // Painted tip marker on arrow end for crisp visual contrast
      const tip = paintWoodBox(
        0.09,
        0.16,
        0.16,
        plank.tipTop ?? '#e7c98f',
        plank.tipBot ?? '#b5955a'
      );
      tip.translate(0, 0, 0.94);
      tip.rotateY(plank.yaw);
      tip.translate(m.x, gy + plank.y, m.z);
      parts.push(tip);
    }
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds the organic multi-lobed Valley Pond water surface geometry with radial edge factor.
 */
function createPondWaterGeometry(): THREE.BufferGeometry {
  const rings = 10;
  const segs = 48;
  const positions: number[] = [];
  const edgeFactors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Center vertex
  positions.push(0, 0, 0);
  edgeFactors.push(0);
  uvs.push(0.5, 0.5);

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings;
    for (let s = 0; s < segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      const maxR = getPondRadiusAtAngle(theta) * 1.02;
      const dist = maxR * frac;
      const x = Math.cos(theta) * dist;
      const z = Math.sin(theta) * dist;
      positions.push(x, 0, z);
      edgeFactors.push(frac);
      uvs.push(0.5 + x / 45, 0.5 + z / 45);
    }
  }

  // Center fan
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(0, 1 + next, 1 + s);
  }

  // Concentric rings
  for (let r = 1; r < rings; r++) {
    const rowStart = 1 + (r - 1) * segs;
    const nextStart = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      indices.push(rowStart + s, rowStart + next, nextStart + s);
      indices.push(rowStart + next, nextStart + next, nextStart + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeFactors, 1));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds shoreline river boulders, floating lily pads, and lakeside cattail/reed clusters.
 */
function createPondShoreAssets() {
  const rng = mulberry32(842901);
  const stoneParts: THREE.BufferGeometry[] = [];
  const reedParts: THREE.BufferGeometry[] = [];
  const lilyParts: THREE.BufferGeometry[] = [];

  const waterY = POND_WATER_Y;

  // 1. Smooth water-worn shoreline stones
  const stoneCount = IS_MOBILE_DEVICE ? 24 : 42;
  const stonePalette = ['#8c8c88', '#787772', '#9c9689', '#6e7275'];
  for (let i = 0; i < stoneCount; i++) {
    const theta = (i / stoneCount) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    const shoreR = getPondRadiusAtAngle(theta) * (0.94 + rng() * 0.18);
    const x = POND_CENTER.x + Math.cos(theta) * shoreR;
    const z = POND_CENTER.z + Math.sin(theta) * shoreR;
    if (getDistanceToFootpath(x, z) < 2.15) continue;
    const y = getTerrainMeshHeight(x, z);

    const rad = 0.25 + rng() * 0.65;
    const rock = normalizeForMerge(new THREE.IcosahedronGeometry(rad, 1));
    const p = rock.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const baseCol = new THREE.Color(stonePalette[Math.floor(rng() * stonePalette.length)]);

    const sx = 1.0 + rng() * 0.65;
    const sy = 0.42 + rng() * 0.28;
    const sz = 0.85 + rng() * 0.55;
    const yaw = rng() * Math.PI * 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let v = 0; v < p.count; v++) {
      const lx = p.getX(v) * sx;
      const ly = p.getY(v) * sy;
      const lz = p.getZ(v) * sz;
      const rx = lx * cosY - lz * sinY;
      const rz = lx * sinY + lz * cosY;
      p.setXYZ(v, rx + x, ly + y + rad * sy * 0.35, rz + z);

      const shade = 0.8 + 0.28 * THREE.MathUtils.clamp((ly + rad * sy) / (rad * sy * 2), 0, 1);
      cols[v * 3] = baseCol.r * shade;
      cols[v * 3 + 1] = baseCol.g * shade;
      cols[v * 3 + 2] = baseCol.b * shade;
    }
    rock.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    rock.computeVertexNormals();
    stoneParts.push(rock);
  }

  // 2. Marshy lakeside reeds & cattails grouped in natural shoreline patches
  const clusterCount = IS_MOBILE_DEVICE ? 12 : 20;
  const reedBot = new THREE.Color('#325720');
  const reedTop = new THREE.Color('#7ca33c');
  const cattailCol = new THREE.Color('#5c341d');
  const tmpCol = new THREE.Color();

  for (let c = 0; c < clusterCount; c++) {
    // Leave an open scenic viewing side near the Pond Overlook (theta around +0.55)
    const theta = (c / clusterCount) * Math.PI * 2 + (rng() - 0.5) * 0.15;
    if (Math.abs(Math.atan2(Math.sin(theta - 0.55), Math.cos(theta - 0.55))) < 0.42) continue;

    const shoreR = getPondRadiusAtAngle(theta) * (0.93 + rng() * 0.1);
    const cx = POND_CENTER.x + Math.cos(theta) * shoreR;
    const cz = POND_CENTER.z + Math.sin(theta) * shoreR;

    const stalks = 5 + Math.floor(rng() * 4);
    for (let s = 0; s < stalks; s++) {
      const sx = cx + (rng() - 0.5) * 2.2;
      const sz = cz + (rng() - 0.5) * 2.2;
      if (getDistanceToFootpath(sx, sz) < 2.3) continue;
      const sy = Math.min(getTerrainMeshHeight(sx, sz), waterY);
      const h = 1.35 + rng() * 0.95;

      const blade = normalizeForMerge(new THREE.ConeGeometry(0.045, h, 4, 2));
      const tiltX = (rng() - 0.5) * 0.28;
      const tiltZ = (rng() - 0.5) * 0.28;
      blade.translate(0, h * 0.5, 0);
      blade.rotateX(tiltX);
      blade.rotateZ(tiltZ);
      blade.translate(sx, sy - 0.1, sz);

      const bp = blade.attributes.position;
      const bCols = new Float32Array(bp.count * 3);
      for (let v = 0; v < bp.count; v++) {
        const frac = THREE.MathUtils.clamp((bp.getY(v) - sy) / h, 0, 1);
        tmpCol.lerpColors(reedBot, reedTop, frac);
        bCols[v * 3] = tmpCol.r;
        bCols[v * 3 + 1] = tmpCol.g;
        bCols[v * 3 + 2] = tmpCol.b;
      }
      blade.setAttribute('color', new THREE.BufferAttribute(bCols, 3));
      reedParts.push(blade);

      // Add a velvety brown cattail head to ~40% of stalks
      if (s < 2 && rng() < 0.7) {
        const head = normalizeForMerge(new THREE.CylinderGeometry(0.065, 0.06, 0.34, 6));
        head.translate(0, h * 0.76, 0);
        head.rotateX(tiltX);
        head.rotateZ(tiltZ);
        head.translate(sx, sy - 0.1, sz);
        const hp = head.attributes.position;
        const hCols = new Float32Array(hp.count * 3);
        for (let v = 0; v < hp.count; v++) {
          hCols[v * 3] = cattailCol.r;
          hCols[v * 3 + 1] = cattailCol.g;
          hCols[v * 3 + 2] = cattailCol.b;
        }
        head.setAttribute('color', new THREE.BufferAttribute(hCols, 3));
        reedParts.push(head);
      }
    }
  }

  // 3. Floating lily pads in calm shallow coves
  const lilyCount = IS_MOBILE_DEVICE ? 10 : 18;
  const padInner = new THREE.Color('#3c7829');
  const padOuter = new THREE.Color('#5fa33c');
  const bloomCol = new THREE.Color('#fdf2f8');
  for (let i = 0; i < lilyCount; i++) {
    const theta = rng() * Math.PI * 2;
    const dist = getPondRadiusAtAngle(theta) * (0.42 + rng() * 0.42);
    const lx = POND_CENTER.x + Math.cos(theta) * dist;
    const lz = POND_CENTER.z + Math.sin(theta) * dist;
    const rad = 0.42 + rng() * 0.34;

    const pad = normalizeForMerge(new THREE.CircleGeometry(rad, 10, 0.25, Math.PI * 2 - 0.5));
    pad.rotateX(-Math.PI / 2);
    pad.rotateY(rng() * Math.PI * 2);
    const pp = pad.attributes.position;
    const pCols = new Float32Array(pp.count * 3);
    for (let v = 0; v < pp.count; v++) {
      const rFrac = THREE.MathUtils.clamp(Math.hypot(pp.getX(v), pp.getZ(v)) / rad, 0, 1);
      tmpCol.lerpColors(padInner, padOuter, rFrac);
      pCols[v * 3] = tmpCol.r;
      pCols[v * 3 + 1] = tmpCol.g;
      pCols[v * 3 + 2] = tmpCol.b;
      pp.setXYZ(v, pp.getX(v) + lx, waterY + 0.035, pp.getZ(v) + lz);
    }
    pad.setAttribute('color', new THREE.BufferAttribute(pCols, 3));
    lilyParts.push(pad);

    // Occasional soft pale water-lily blossom
    if (i % 4 === 0) {
      const flower = normalizeForMerge(new THREE.ConeGeometry(0.16, 0.14, 6));
      flower.rotateX(Math.PI);
      flower.translate(lx, waterY + 0.11, lz);
      const fp = flower.attributes.position;
      const fCols = new Float32Array(fp.count * 3);
      for (let v = 0; v < fp.count; v++) {
        fCols[v * 3] = bloomCol.r;
        fCols[v * 3 + 1] = bloomCol.g;
        fCols[v * 3 + 2] = bloomCol.b;
      }
      flower.setAttribute('color', new THREE.BufferAttribute(fCols, 3));
      lilyParts.push(flower);
    }
  }

  const stones = mergeGeometries(stoneParts, false);
  const reeds = mergeGeometries(reedParts, false);
  const lilies = mergeGeometries(lilyParts, false);
  stoneParts.forEach((p) => p.dispose());
  reedParts.forEach((p) => p.dispose());
  lilyParts.forEach((p) => p.dispose());
  stones.computeVertexNormals();
  reeds.computeVertexNormals();
  lilies.computeVertexNormals();

  return { stones, reeds, lilies };
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  attribute float aEdge;
  varying vec3 vWorldPos;
  varying float vEdge;

  void main() {
    vEdge = aEdge;
    vec3 pos = position;
    float wave =
      sin(pos.x * 0.45 + uTime * 1.35) * cos(pos.z * 0.42 - uTime * 1.1) * 0.032 +
      sin((pos.x - pos.z) * 0.85 + uTime * 2.1) * 0.014;
    pos.y += wave * (1.0 - smoothstep(0.75, 1.0, aEdge));
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uWaterDeep;
  uniform vec3 uWaterShallow;
  varying vec3 vWorldPos;
  varying float vEdge;

  void main() {
    vec2 p = vWorldPos.xz;

    // Layered animated wind ripples + gentle expanding droplet rings
    float r1 = sin(p.x * 0.95 + uTime * 1.7 + sin(p.y * 0.55) * 1.2);
    float r2 = cos(p.y * 1.15 - uTime * 1.45 + cos(p.x * 0.65) * 1.1);
    float r3 = sin((p.x * 0.72 - p.y * 0.88) * 1.6 + uTime * 2.25);

    vec2 dropCenterA = vec2(-68.0, -88.0);
    float dA = length(p - dropCenterA);
    float ringA = sin(dA * 2.8 - uTime * 3.1) * exp(-dA * 0.14);

    vec2 dropCenterB = vec2(-77.0, -96.0);
    float dB = length(p - dropCenterB);
    float ringB = sin(dB * 3.2 - uTime * 2.6 + 2.1) * exp(-dB * 0.16);

    vec3 normal = normalize(vec3(
      (r1 * 0.06 + r3 * 0.04 + ringA * 0.07 + ringB * 0.06),
      1.0,
      (r2 * 0.06 - r3 * 0.04 + ringA * 0.06 - ringB * 0.07)
    ));

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(max(1.0 - max(dot(viewDir, normal), 0.0), 0.0001), 3.0);

    // Shallow-to-deep water tint + sky reflection
    vec3 waterBase = mix(uWaterDeep, uWaterShallow, smoothstep(0.35, 0.96, vEdge));
    vec3 col = mix(waterBase, uSkyColor, clamp(0.18 + fresnel * 0.48, 0.0, 0.72));

    // Shimmering sun glints dancing across the ripples
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0001), 54.0);
    float softGlint = pow(max(dot(normal, halfVec), 0.0001), 10.0) * 0.24;
    col += uSunColor * (spec * 0.95 + softGlint);

    // Subtle sunlit shore foam shimmer right at the water line
    float shoreShimmer = smoothstep(0.86, 0.96, vEdge) * (0.55 + 0.45 * sin(p.x * 1.4 + p.y * 1.1 + uTime * 2.0));
    col = mix(col, uSkyColor * 0.55 + vec3(0.45), shoreShimmer * 0.24);

    // Translucent shallow shore feathering
    float alpha = (1.0 - smoothstep(0.86, 1.0, vEdge)) * mix(0.9, 0.64, smoothstep(0.4, 0.9, vEdge));
    gl_FragColor = vec4(col, alpha);
  }
`;

const WATER_PALETTES: Record<TimeOfDay, { deep: string; shallow: string }> = {
  morning: { deep: '#246b82', shallow: '#5fa8a8' },
  afternoon: { deep: '#1e6a8c', shallow: '#59aab0' },
  golden: { deep: '#1d4f6e', shallow: '#4c8b8a' },
  dusk: { deep: '#1c2f4f', shallow: '#465878' },
};

export const MeadowLandmarks: React.FC<MeadowLandmarksProps> = React.memo(
  ({ timeOfDay, paused = false }) => {
    const windUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

    const assets = useMemo(() => {
      const footpathGeo = createFootpathGeometry();
      const footpathMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        envMapIntensity: 0,
      });
      footpathMat.customProgramCacheKey = () => 'meadow-footpath-alpha-v1';
      footpathMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            attribute float aEdgeAlpha;
            varying float vEdgeAlpha;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vEdgeAlpha = aEdgeAlpha;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            varying float vEdgeAlpha;`
          )
          .replace(
            '#include <opaque_fragment>',
            `diffuseColor.a *= vEdgeAlpha;
            #include <opaque_fragment>`
          );
      };

      const fenceGeo = createWoodenFencesGeometry();
      const markerGeo = createTrailMarkersGeometry();
      const woodMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0,
      });

      const pondWaterGeo = createPondWaterGeometry();
      const initPreset = TIME_OF_DAY_PRESETS[timeOfDay];
      const initWater = WATER_PALETTES[timeOfDay];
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
        uSkyColor: { value: new THREE.Color(initPreset.skyHorizon) },
        uWaterDeep: { value: new THREE.Color(initWater.deep) },
        uWaterShallow: { value: new THREE.Color(initWater.shallow) },
      };
      const pondWaterMat = new THREE.ShaderMaterial({
        uniforms: waterUniforms,
        vertexShader: WATER_VERTEX_SHADER,
        fragmentShader: WATER_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
      });

      const shore = createPondShoreAssets();
      const stoneMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.04,
        envMapIntensity: 0,
      });
      const reedMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });
      applyMeadowWind(reedMat, windUniforms, 0.075, 'reeds', 0);

      const lilyMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.62,
        envMapIntensity: 0,
        side: THREE.DoubleSide,
      });

      return {
        footpathGeo,
        footpathMat,
        fenceGeo,
        markerGeo,
        woodMat,
        pondWaterGeo,
        pondWaterMat,
        waterUniforms,
        shore,
        stoneMat,
        reedMat,
        lilyMat,
        dispose: () => {
          footpathGeo.dispose();
          footpathMat.dispose();
          fenceGeo.dispose();
          markerGeo.dispose();
          woodMat.dispose();
          pondWaterGeo.dispose();
          pondWaterMat.dispose();
          shore.stones.dispose();
          shore.reeds.dispose();
          shore.lilies.dispose();
          stoneMat.dispose();
          reedMat.dispose();
          lilyMat.dispose();
        },
      };
    }, [windUniforms]);

    useEffect(() => {
      return () => {
        assets.dispose();
      };
    }, [assets]);

    const waterTargets = useMemo(() => {
      const p = TIME_OF_DAY_PRESETS[timeOfDay];
      const w = WATER_PALETTES[timeOfDay];
      return {
        sunDir: new THREE.Vector3(p.sunDirection[0], p.sunDirection[1], p.sunDirection[2]).normalize(),
        sunColor: new THREE.Color(p.sunColor),
        skyColor: new THREE.Color(p.skyHorizon),
        deep: new THREE.Color(w.deep),
        shallow: new THREE.Color(w.shallow),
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
      u.uSkyColor.value.lerp(waterTargets.skyColor, blend);
      u.uWaterDeep.value.lerp(waterTargets.deep, blend);
      u.uWaterShallow.value.lerp(waterTargets.shallow, blend);
    });

    if (paused) return null;

    const waterY = POND_WATER_Y;

    return (
      <group>
        {/* Winding Dirt Footpath */}
        <mesh geometry={assets.footpathGeo} material={assets.footpathMat} receiveShadow />

        {/* Rustic Split-Rail Wooden Fences */}
        <mesh
          geometry={assets.fenceGeo}
          material={assets.woodMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
        />

        {/* Wooden Trail Signposts */}
        <mesh
          geometry={assets.markerGeo}
          material={assets.woodMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
        />

        {/* Shallow Valley Pond with Animated Ripples & Reflections */}
        <mesh
          position={[POND_CENTER.x, waterY, POND_CENTER.z]}
          geometry={assets.pondWaterGeo}
          material={assets.pondWaterMat}
          renderOrder={2}
        />

        {/* Shoreline River Stones, Cattails/Reeds, & Floating Lily Pads */}
        <mesh
          geometry={assets.shore.stones}
          material={assets.stoneMat}
          castShadow={!IS_MOBILE_DEVICE}
          receiveShadow
        />
        <mesh geometry={assets.shore.reeds} material={assets.reedMat} />
        <mesh geometry={assets.shore.lilies} material={assets.lilyMat} receiveShadow />
      </group>
    );
  }
);
