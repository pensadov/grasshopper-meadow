import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  STAIR_Z,
  PIER_START_X,
  PIER_TERRACE_START_X,
  PIER_END_X,
  PIER_HALF_WIDTH,
  PIER_TERRACE_HALF_WIDTH,
  ALPINE_LAKE_WATER_Y,
  ALPINE_LAKE_PLAYABLE_MIN_Z,
  ALPINE_LAKE_PLAYABLE_MAX_Z,
  getAlpineLakeShoreX,
} from './terrainUtils';
import { getAlpineMountainHeight } from './AlpineLakeWorld';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

export interface CanoeState {
  occupied: boolean;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  turnRate: number;
  paddleEffort: number;
  paddleSide: number; // +1 starboard (right), -1 port (left)
  paddlePhase: number;
  roll: number;
  pitch: number;
}

// Initially moored peacefully alongside the southwest corner of the wooden pier terrace
export const DEFAULT_MOORED_CANOE: CanoeState = {
  occupied: false,
  x: PIER_END_X + 0.4, // -331.6 (right beside SW pier bollard, bow extending ahead-left)
  z: STAIR_Z + PIER_TERRACE_HALF_WIDTH + 1.32, // -35.78
  yaw: Math.PI * 0.56, // angled invitingly out toward the open alpine fjord
  speed: 0,
  turnRate: 0,
  paddleEffort: 0,
  paddleSide: 1,
  paddlePhase: 0,
  roll: 0,
  pitch: 0,
};

// Seated paddler eye height & aft offset inside the canoe local space (bow = -Z, stern = +Z)
export const CANOE_EYE_HEIGHT_ABOVE_WATER = 1.18;
export const CANOE_SEAT_LOCAL_Z = 0.48;

export interface CanoeClampResult {
  x: number;
  z: number;
  hitEastShore: boolean;
  hitPier: boolean;
  pierSide: 'west' | 'north' | 'south' | null;
  hitMountain: boolean;
}

/**
 * Exact deterministic match of ALPINE_WATER_VERTEX_SHADER swell height at world (x, z, time)
 * so the canoe rides in lockstep with the rendered alpine lake surface waves.
 */
export function getAlpineLakeWaveOffset(x: number, z: number, time: number): number {
  const shoreDist = getAlpineLakeShoreX(z) - x;
  const waveMask = THREE.MathUtils.smoothstep(shoreDist, 0, 10);
  const swell =
    Math.sin(x * 0.14 + time * 0.95) * Math.cos(z * 0.08 - time * 0.72) * 0.04 +
    Math.sin(x * 0.34 - z * 0.12 + time * 1.6) * 0.018;
  return swell * waveMask;
}

/**
 * Evaluates whether (x, z) is safely in open navigable Alpine Lake water (away from steep
 * surrounding fjord cliffs) and smoothly slides the canoe along mountain shores, the eastern
 * pebble beach, and the wooden lakeside pier.
 */
export function clampCanoeXZ(
  rawX: number,
  rawZ: number,
  prevX?: number,
  prevZ?: number
): CanoeClampResult {
  let x = THREE.MathUtils.clamp(rawX, -708, -284);
  let z = THREE.MathUtils.clamp(rawZ, -195, 118);
  let hitEastShore = false;
  let hitPier = false;
  let pierSide: 'west' | 'north' | 'south' | null = null;
  let hitMountain = false;

  // 1. Keep canoe clear of the wooden lakeside pier footprint (expanded for canoe beam/bow)
  const pierMarginX = 1.55;
  const pierMarginZ = 1.18;
  const pierBoxMinX = PIER_END_X - pierMarginX;
  const pierBoxMaxX = PIER_START_X + 0.5;
  if (x >= pierBoxMinX && x <= pierBoxMaxX) {
    const halfW = (x <= PIER_TERRACE_START_X + 0.6 ? PIER_TERRACE_HALF_WIDTH : PIER_HALF_WIDTH) + pierMarginZ;
    const dz = z - STAIR_Z;
    if (Math.abs(dz) < halfW) {
      hitPier = true;
      const penWest = x - pierBoxMinX;
      const penNorth = halfW + dz; // distance to push toward -Z
      const penSouth = halfW - dz; // distance to push toward +Z

      // Bias resolution smoothly using previous frame side so the canoe never teleports across the pier
      const prevDz = prevZ !== undefined ? prevZ - STAIR_Z : dz;
      const prevWasWest = prevX !== undefined && prevX <= pierBoxMinX + 0.25;

      if (prevWasWest || (penWest < penNorth && penWest < penSouth)) {
        x = pierBoxMinX;
        pierSide = 'west';
      } else if (prevDz < 0 || (prevDz === 0 && penNorth <= penSouth)) {
        z = STAIR_Z - halfW;
        pierSide = 'north';
      } else {
        z = STAIR_Z + halfW;
        pierSide = 'south';
      }
    }
  }

  // 2. Eastern pebble beach shoreline (walkable disembark shore)
  const shoreX = getAlpineLakeShoreX(z);
  const maxWaterX = shoreX - 1.75;
  if (x > maxWaterX) {
    x = maxWaterX;
    if (z >= ALPINE_LAKE_PLAYABLE_MIN_Z + 1.5 && z <= ALPINE_LAKE_PLAYABLE_MAX_Z - 1.5) {
      hitEastShore = true;
    }
  }

  // 3. Surrounding North, South, and Far-West Alpine Fjord Mountains
  // Require mountain terrain to remain well below waterline (-2.2 - 3.2 = -5.4) so the 5m canoe hull
  // glides smoothly right beside towering cliffs without ever poking into rock triangles.
  const safeMountainCeiling = ALPINE_LAKE_WATER_Y - 3.2;
  let mtnH = getAlpineMountainHeight(x, z);
  if (mtnH > safeMountainCeiling) {
    hitMountain = true;
    const eps = 3.2;
    for (let iter = 0; iter < 5 && mtnH > safeMountainCeiling; iter++) {
      const gx = (getAlpineMountainHeight(x + eps, z) - getAlpineMountainHeight(x - eps, z)) / (2 * eps);
      const gz = (getAlpineMountainHeight(x, z + eps) - getAlpineMountainHeight(x, z - eps)) / (2 * eps);
      const gLen = Math.hypot(gx, gz);
      if (gLen > 0.001) {
        const pushStep = Math.min(4.0, Math.max(0.45, (mtnH - safeMountainCeiling) * 0.65));
        x -= (gx / gLen) * pushStep;
        z -= (gz / gLen) * pushStep;
      } else {
        // Fallback gently toward open fjord center
        x = THREE.MathUtils.lerp(x, -440, 0.08);
        z = THREE.MathUtils.lerp(z, STAIR_Z, 0.08);
      }
      mtnH = getAlpineMountainHeight(x, z);
    }
    // Re-enforce eastern shoreline after gradient relaxation
    const reShoreX = getAlpineLakeShoreX(z) - 1.75;
    if (x > reShoreX) x = reShoreX;
  }

  return { x, z, hitEastShore, hitPier, pierSide, hitMountain };
}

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

function paintCylinder(
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  topHex: string,
  botHex: string
): THREE.BufferGeometry {
  const cyl = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  const nonIdx = normalizeForMerge(cyl);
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

// Parametric canoe hull shape functions (local bow at -Z, stern at +Z, water at y = 0)
const CANOE_HALF_LENGTH = 2.55;
const CANOE_MAX_HALF_BEAM = 0.53;

function canoeHalfBeamAt(u: number): number {
  const clamped = Math.min(0.999, Math.abs(u));
  return Math.max(0.016, CANOE_MAX_HALF_BEAM * Math.pow(1 - clamped * clamped, 0.62));
}

function canoeSheerYAt(u: number): number {
  const a = Math.abs(u);
  return 0.37 + 0.27 * Math.pow(a, 2.35);
}

function canoeOuterKeelYAt(u: number): number {
  const a = Math.abs(u);
  return -0.11 + 0.21 * Math.pow(a, 3.1);
}

// Inner dry floor sits cleanly above wave height (+0.072m) so lake water plane never pokes through the bilge
function canoeInnerFloorYAt(u: number): number {
  const a = Math.abs(u);
  return 0.072 + 0.14 * Math.pow(a, 2.7);
}

function sampleOuterHull(u: number, v: number): [number, number, number] {
  const a = Math.abs(v);
  const s = v < 0 ? -1 : 1;
  const hb = canoeHalfBeamAt(u);
  const flare = 1.0 + 0.05 * Math.sin(a * Math.PI);
  const x = s * hb * Math.sin(a * Math.PI * 0.5) * flare;
  const kY = canoeOuterKeelYAt(u);
  const sY = canoeSheerYAt(u);
  const y = kY + (sY - kY) * Math.pow(a, 1.72);
  const z = u * CANOE_HALF_LENGTH;
  return [x, y, z];
}

function sampleInnerHull(u: number, v: number): [number, number, number] {
  const a = Math.abs(v);
  const s = v < 0 ? -1 : 1;
  const hb = Math.max(0.008, canoeHalfBeamAt(u) - 0.042);
  const flare = 1.0 + 0.04 * Math.sin(a * Math.PI);
  const x = s * hb * Math.sin(a * Math.PI * 0.5) * flare;
  const fY = canoeInnerFloorYAt(u);
  const sY = canoeSheerYAt(u) - 0.012;
  const y = fY + (sY - fY) * Math.pow(a, 1.85);
  const z = u * (CANOE_HALF_LENGTH - 0.018);
  return [x, y, z];
}

/**
 * Builds an indexed lofted hull shell with silky-smooth shared-vertex normals
 * before converting to non-indexed for merging with wooden trim parts.
 */
function buildSmoothHullShell(
  uSteps: number,
  vSteps: number,
  sampler: (u: number, v: number) => [number, number, number],
  colorFn: (u: number, v: number, y: number) => THREE.Color,
  flipWinding: boolean
): THREE.BufferGeometry {
  const colsU = uSteps + 1;
  const rowsV = vSteps + 1;
  const positions = new Float32Array(colsU * rowsV * 3);
  const colors = new Float32Array(colsU * rowsV * 3);

  for (let iu = 0; iu <= uSteps; iu++) {
    const u = -1 + (iu / uSteps) * 2;
    for (let iv = 0; iv <= vSteps; iv++) {
      const v = -1 + (iv / vSteps) * 2;
      const idx = iu * rowsV + iv;
      const [px, py, pz] = sampler(u, v);
      positions[idx * 3] = px;
      positions[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = pz;

      const c = colorFn(u, v, py);
      colors[idx * 3] = c.r;
      colors[idx * 3 + 1] = c.g;
      colors[idx * 3 + 2] = c.b;
    }
  }

  const indices: number[] = [];
  for (let iu = 0; iu < uSteps; iu++) {
    for (let iv = 0; iv < vSteps; iv++) {
      const i00 = iu * rowsV + iv;
      const i10 = (iu + 1) * rowsV + iv;
      const i11 = (iu + 1) * rowsV + (iv + 1);
      const i01 = iu * rowsV + (iv + 1);
      if (!flipWinding) {
        indices.push(i00, i01, i11, i00, i11, i10);
      } else {
        indices.push(i00, i11, i01, i00, i10, i11);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  return nonIdx;
}

/**
 * Builds a handcrafted double-walled western red cedar-strip alpine canoe:
 * - Smoothly curved outer cedar-strip planking with mahogany accent rail & dark wet waterline
 * - Smooth honey-ash interior hull lining, 11 curved bent-wood floor ribs, and floorboard slats
 * - Curved dark walnut gunwales, bow & stern cherry decks, brass mooring ring + coiled hemp rope,
 *   center portage yoke, bow/stern thwarts, and twin woven-cane wooden seats.
 */
function createCedarCanoeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const uSteps = IS_MOBILE_DEVICE ? 22 : 30;
  const vSteps = IS_MOBILE_DEVICE ? 14 : 18;

  const outerPlankPalette = [
    new THREE.Color('#9e4c26'),
    new THREE.Color('#8e401e'),
    new THREE.Color('#ae5930'),
    new THREE.Color('#833a1b'),
    new THREE.Color('#b66237'),
  ];
  const accentStripCol = new THREE.Color('#5a2614');
  const keelCol = new THREE.Color('#472013');
  const tmpCol = new THREE.Color();

  // 1. Silky-smooth Lofted Outer Cedar-Strip Hull Shell
  parts.push(
    buildSmoothHullShell(
      uSteps,
      vSteps,
      sampleOuterHull,
      (u, v, y) => {
        const a = Math.abs(v);
        if (a < 0.08) {
          tmpCol.copy(keelCol);
        } else if (a > 0.85 && a < 0.94) {
          tmpCol.copy(accentStripCol);
        } else {
          const stripIdx = Math.floor(a * 12) % outerPlankPalette.length;
          tmpCol.copy(outerPlankPalette[stripIdx]);
          const grain = 0.94 + 0.1 * Math.sin(u * 9.5 + a * 6.0);
          tmpCol.multiplyScalar(grain);
        }
        const wet = 1 - THREE.MathUtils.smoothstep(y, -0.02, 0.08);
        tmpCol.multiplyScalar(1 - wet * 0.28);
        return tmpCol;
      },
      false
    )
  );

  // 2. Silky-smooth Lofted Inner Honey-Cedar Hull Shell
  const innerFloorCol = new THREE.Color('#b68754');
  const innerWallCol = new THREE.Color('#d7ad76');
  parts.push(
    buildSmoothHullShell(
      uSteps,
      vSteps,
      sampleInnerHull,
      (u, v) => {
        const a = Math.abs(v);
        tmpCol.lerpColors(innerFloorCol, innerWallCol, THREE.MathUtils.smoothstep(a, 0.12, 0.92));
        const plank = 0.94 + 0.09 * Math.sin(a * 28.0 + u * 2.2);
        tmpCol.multiplyScalar(plank);
        return tmpCol;
      },
      true
    )
  );

  // 3. Curved Dark Walnut Gunwale Rails (capping port & starboard outer-to-inner rim cleanly)
  const gunwaleStep = uSteps;
  for (const side of [-1, 1]) {
    for (let iu = 0; iu < gunwaleStep; iu++) {
      const u0 = -1 + (iu / gunwaleStep) * 2;
      const u1 = -1 + ((iu + 1) / gunwaleStep) * 2;
      const o0 = sampleOuterHull(u0, side);
      const o1 = sampleOuterHull(u1, side);
      const i0 = sampleInnerHull(u0, side);
      const i1 = sampleInnerHull(u1, side);

      const mx0 = (o0[0] + i0[0]) * 0.5;
      const my0 = (o0[1] + i0[1]) * 0.5 + 0.01;
      const mz0 = (o0[2] + i0[2]) * 0.5;

      const mx1 = (o1[0] + i1[0]) * 0.5;
      const my1 = (o1[1] + i1[1]) * 0.5 + 0.01;
      const mz1 = (o1[2] + i1[2]) * 0.5;

      const dx = mx1 - mx0;
      const dy = my1 - my0;
      const dz = mz1 - mz0;
      const segLen = Math.hypot(dx, dy, dz);
      if (segLen < 0.005) continue;

      const rail = paintBox(0.056, 0.044, segLen + 0.018, '#5f3b22', '#3a2212');
      const dir = new THREE.Vector3(dx, dy, dz).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3((mx0 + mx1) * 0.5, (my0 + my1) * 0.5, (mz0 + mz1) * 0.5),
        quat,
        new THREE.Vector3(1, 1, 1)
      );
      rail.applyMatrix4(m);
      parts.push(rail);
    }
  }

  // 4. Sculpted Varnished Cherry Bow & Stern Deck Plates + Brass Mooring Ring + Coiled Hemp Line
  for (const endSign of [-1, 1]) {
    const deckSegs = 6;
    const uStart = endSign * 0.78;
    const uEnd = endSign * 0.995;
    for (let i = 0; i < deckSegs; i++) {
      const ua = THREE.MathUtils.lerp(uStart, uEnd, i / deckSegs);
      const ub = THREE.MathUtils.lerp(uStart, uEnd, (i + 1) / deckSegs);
      const um = (ua + ub) * 0.5;
      const w = canoeHalfBeamAt(um) * 1.94;
      const len = Math.abs(ub - ua) * CANOE_HALF_LENGTH + 0.018;
      const y = canoeSheerYAt(um) - 0.006;
      const slope = (canoeSheerYAt(ub) - canoeSheerYAt(ua)) / ((ub - ua) * CANOE_HALF_LENGTH);

      const deckPiece = paintBox(w, 0.028, len, '#6f3e22', '#472512');
      deckPiece.rotateX(-Math.atan(slope));
      deckPiece.translate(0, y, um * CANOE_HALF_LENGTH);
      parts.push(deckPiece);
    }

    // Solid internal mahogany stem post closing the extreme bow/stern interior peak
    const stemPost = paintBox(0.045, 0.34, 0.09, '#5e321a', '#3c1e0e');
    stemPost.translate(0, 0.34, endSign * (CANOE_HALF_LENGTH - 0.07));
    parts.push(stemPost);
  }

  // Brass bow mooring eye + authentic double-loop coiled hemp tie-off rope resting on bow deck
  const bowDeckY = canoeSheerYAt(-0.91) + 0.018;
  const bowDeckZ = -0.91 * CANOE_HALF_LENGTH;
  const brassPlate = paintCylinder(0.028, 0.032, 0.012, 10, '#dfba6a', '#8c6928');
  brassPlate.translate(0, bowDeckY, bowDeckZ);
  parts.push(brassPlate);

  const addRopeLoop = (majorR: number, tubeR: number, yOff: number, zPos: number, tiltZ: number) => {
    const torus = new THREE.TorusGeometry(majorR, tubeR, 8, 18);
    torus.rotateX(Math.PI * 0.5);
    torus.rotateZ(tiltZ);
    const nonIdx = normalizeForMerge(torus);
    const p = nonIdx.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const cLight = new THREE.Color('#d2bd94');
    const cDark = new THREE.Color('#977f56');
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const shade = 0.5 + 0.5 * Math.sin(p.getX(i) * 48 + p.getZ(i) * 48);
      tmp.lerpColors(cDark, cLight, shade);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    nonIdx.translate(0, yOff, zPos);
    parts.push(nonIdx);
  };
  const ropeBaseY = canoeSheerYAt(-0.83) + 0.024;
  const ropeBaseZ = -0.83 * CANOE_HALF_LENGTH;
  addRopeLoop(0.076, 0.014, ropeBaseY, ropeBaseZ, 0.04);
  addRopeLoop(0.056, 0.013, ropeBaseY + 0.018, ropeBaseZ - 0.008, -0.05);

  // 5. Bent-Wood Curved Interior Cedar Ribs (11 evenly spaced along the hull)
  const ribCount = 11;
  const ribSubSegs = 10;
  for (let r = 0; r < ribCount; r++) {
    const u = -0.68 + (r / (ribCount - 1)) * 1.36;
    for (let s = 0; s < ribSubSegs; s++) {
      const v0 = -0.92 + (s / ribSubSegs) * 1.84;
      const v1 = -0.92 + ((s + 1) / ribSubSegs) * 1.84;
      const p0 = sampleInnerHull(u, v0);
      const p1 = sampleInnerHull(u, v1);

      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const segLen = Math.hypot(dx, dy);
      if (segLen < 0.005) continue;

      const rib = paintBox(segLen + 0.012, 0.016, 0.048, '#d5a86d', '#9b703f');
      rib.rotateZ(Math.atan2(dy, dx));
      rib.translate((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5 + 0.006, p0[2]);
      parts.push(rib);
    }
  }

  // 6. Longitudinal Interior Cedar Floorboard Slats (center duckboard strip over the dry bilge)
  for (const fx of [-0.14, -0.05, 0.05, 0.14]) {
    const slat = paintBox(0.068, 0.018, 2.75, '#cfa066', '#9b713f');
    slat.translate(fx, 0.096, 0.0);
    parts.push(slat);
  }

  // 7. Center Sculpted Portage Yoke, Front Thwart, & Rear Carry Thwart
  const addThwart = (zPos: number, thicknessZ: number, topCol: string, botCol: string) => {
    const u = zPos / CANOE_HALF_LENGTH;
    const width = (canoeHalfBeamAt(u) - 0.03) * 2.0;
    const y = canoeSheerYAt(u) - 0.042;
    const bar = paintBox(width, 0.032, thicknessZ, topCol, botCol);
    bar.translate(0, y, zPos);
    parts.push(bar);
  };
  addThwart(-1.86, 0.055, '#8f5d34', '#5c391d'); // bow carry thwart
  addThwart(-0.76, 0.062, '#a37142', '#6a4626'); // forward thwart
  addThwart(-0.14, 0.095, '#9d6b3d', '#624022'); // center portage yoke
  addThwart(1.86, 0.055, '#8f5d34', '#5c391d'); // stern carry thwart

  // 8. Bow & Stern Wooden-Framed Woven Cane Seats
  const addCaneSeat = (zPos: number) => {
    const u = zPos / CANOE_HALF_LENGTH;
    const seatHalfW = canoeHalfBeamAt(u) - 0.055;
    const seatW = seatHalfW * 2;
    const seatY = 0.255;

    for (const rz of [-0.135, 0.135]) {
      const rail = paintBox(seatW, 0.032, 0.045, '#b8854f', '#78522d');
      rail.translate(0, seatY, zPos + rz);
      parts.push(rail);
    }
    for (const side of [-1, 1]) {
      const hanger = paintBox(0.036, 0.12, 0.28, '#8a5d34', '#56371c');
      hanger.translate(side * (seatHalfW - 0.02), seatY + 0.06, zPos);
      parts.push(hanger);
    }
    const cane = paintBox(seatW - 0.1, 0.018, 0.23, '#d7b579', '#a6834c');
    cane.translate(0, seatY + 0.005, zPos);
    parts.push(cane);
  };
  addCaneSeat(-1.26);
  addCaneSeat(0.56);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Builds a sleek, smoothly lofted varnished ash & cherry-walnut beaver-tail canoe paddle
 * (pivot at mid-lower shaft y = 0; curved teardrop blade along -Y, grip along +Y).
 */
function createCanoePaddleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tapered smooth round ash shaft
  const shaft = paintCylinder(0.016, 0.0185, 1.04, 10, '#ddb47a', '#b3864f');
  shaft.translate(0, 0.25, 0);
  parts.push(shaft);

  // Sculpted rounded cherry-ash ergonomic pear/T-grip handle at top (+Y)
  const gripBar = paintCylinder(0.017, 0.017, 0.125, 10, '#8d4d29', '#5a2e16');
  gripBar.rotateZ(Math.PI * 0.5);
  gripBar.translate(0, 0.785, 0);
  parts.push(gripBar);

  // Smoothly lofted laminated beaver-tail blade (-0.21 -> -0.84) with oval cross-section & cherry center inlay
  const bRows = 14;
  const bRing = 12;
  const bladePositions = new Float32Array((bRows + 1) * (bRing + 1) * 3);
  const bladeColors = new Float32Array((bRows + 1) * (bRing + 1) * 3);
  const ashLight = new THREE.Color('#e2bc84');
  const ashMid = new THREE.Color('#c79960');
  const walnutInlay = new THREE.Color('#6a351c');
  const cherryAccent = new THREE.Color('#98502b');
  const tmpC = new THREE.Color();

  for (let r = 0; r <= bRows; r++) {
    const t = r / bRows; // 0 = throat (-0.21), 1 = rounded tip (-0.84)
    const y = THREE.MathUtils.lerp(-0.21, -0.84, t);
    // Classic beaver-tail teardrop silhouette: slender throat widening smoothly to full lower belly then rounded tip
    const halfW =
      0.017 +
      0.074 * Math.pow(Math.sin(Math.pow(t, 0.76) * Math.PI), 0.78);
    // Gently tapered airfoil thickness (thick at throat & center spine, wafer-thin at tip)
    const halfThick = THREE.MathUtils.lerp(0.014, 0.0045, Math.pow(t, 0.65));

    for (let s = 0; s <= bRing; s++) {
      const ang = (s / bRing) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const x = cosA * halfW;
      const z = sinA * halfThick;

      const idx = r * (bRing + 1) + s;
      bladePositions[idx * 3] = x;
      bladePositions[idx * 3 + 1] = y;
      bladePositions[idx * 3 + 2] = z;

      // Laminated vertical wood stripes: dark walnut center spine, cherry inner bands, honey ash outer wings
      const normX = Math.abs(cosA);
      if (normX < 0.24) {
        tmpC.copy(walnutInlay);
      } else if (normX < 0.44) {
        tmpC.copy(cherryAccent);
      } else {
        tmpC.lerpColors(ashMid, ashLight, THREE.MathUtils.smoothstep(normX, 0.44, 0.95));
      }
      // Subtle shading along tip
      tmpC.multiplyScalar(0.92 + 0.1 * (1 - t));
      bladeColors[idx * 3] = tmpC.r;
      bladeColors[idx * 3 + 1] = tmpC.g;
      bladeColors[idx * 3 + 2] = tmpC.b;
    }
  }

  const bladeIndices: number[] = [];
  for (let r = 0; r < bRows; r++) {
    for (let s = 0; s < bRing; s++) {
      const i00 = r * (bRing + 1) + s;
      const i10 = (r + 1) * (bRing + 1) + s;
      const i11 = (r + 1) * (bRing + 1) + (s + 1);
      const i01 = r * (bRing + 1) + (s + 1);
      bladeIndices.push(i00, i11, i10, i00, i01, i11);
    }
  }
  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(bladePositions, 3));
  bladeGeo.setAttribute('color', new THREE.BufferAttribute(bladeColors, 3));
  bladeGeo.setIndex(bladeIndices);
  bladeGeo.computeVertexNormals();
  const nonIdxBlade = bladeGeo.toNonIndexed();
  bladeGeo.dispose();
  parts.push(nonIdxBlade);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Builds the flat V-shaped water wake ribbon trailing behind the canoe stern.
 */
function createCanoeWakeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(7.2, 14.5, 10, 18);
  geo.rotateX(-Math.PI / 2);
  // Bow starts at z = -2.35, wake trails back to z = +12.15
  geo.translate(0, 0.035, 4.9);
  return geo;
}

const CANOE_WAKE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CANOE_WAKE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWakeStrength;
  uniform vec3 uFoamColor;
  varying vec2 vUv;

  void main() {
    if (uWakeStrength < 0.005) discard;

    // vUv.y = 1 near bow, 0 at far trailing stern edge -> convert to 0..1 aft distance
    float aft = 1.0 - vUv.y;
    float side = abs(vUv.x - 0.5) * 2.0; // 0 along centerline, 1 at outer wing edges

    // Classic Kelvin V-wake arm angle widening naturally aft of bow
    float armPos = 0.08 + aft * 0.72;
    float armDist = abs(side - armPos);
    float armBand = exp(-armDist * armDist * 55.0);

    // Secondary delicate ripple crest just inside the main V-arm
    float innerArmPos = 0.05 + aft * 0.48;
    float innerDist = abs(side - innerArmPos);
    float innerBand = exp(-innerDist * innerDist * 90.0) * 0.55;

    // Soft turbulent stern churn right behind the canoe tail (aft in 0.25..0.55)
    float sternChurn = exp(-side * side * 18.0) * smoothstep(0.18, 0.34, aft) * (1.0 - smoothstep(0.42, 0.92, aft));

    // Scrolling water ripples along the V-arms
    float rippleA = 0.55 + 0.45 * sin(aft * 34.0 - uTime * 9.5 + side * 8.0);
    float rippleB = 0.60 + 0.40 * cos(aft * 52.0 - uTime * 12.2 - side * 11.0);

    float fadeEnds = smoothstep(0.02, 0.14, aft) * (1.0 - smoothstep(0.55, 1.0, aft));
    float fadeOuter = 1.0 - smoothstep(0.84, 1.0, side);

    float alpha = (armBand * rippleA + innerBand * rippleB + sternChurn * 0.42 * rippleB)
      * fadeEnds * fadeOuter * uWakeStrength * 0.58;

    gl_FragColor = vec4(uFoamColor, clamp(alpha, 0.0, 0.72));
  }
`;

interface AlpineLakeCanoeProps {
  canoeStateRef: React.MutableRefObject<CanoeState>;
  timeOfDay: TimeOfDay;
  paused?: boolean;
}

export const AlpineLakeCanoe: React.FC<AlpineLakeCanoeProps> = React.memo(
  ({ canoeStateRef, timeOfDay, paused = false }) => {
    const groupRef = useRef<THREE.Group>(null);
    const paddleRef = useRef<THREE.Mesh>(null);
    const wakeRef = useRef<THREE.Mesh>(null);
    const occupiedBlendRef = useRef(canoeStateRef.current.occupied ? 1 : 0);

    const assets = useMemo(() => {
      const hullGeo = createCedarCanoeGeometry();
      const hullMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.44, // warm satin marine spar varnish sheen
        metalness: 0.04,
        envMapIntensity: 0,
      });

      const paddleGeo = createCanoePaddleGeometry();
      const paddleMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.48,
        metalness: 0.03,
        envMapIntensity: 0,
      });

      const wakeGeo = createCanoeWakeGeometry();
      const initPreset = TIME_OF_DAY_PRESETS[timeOfDay];
      const wakeUniforms = {
        uTime: { value: 0 },
        uWakeStrength: { value: 0 },
        uFoamColor: {
          value: new THREE.Color(initPreset.skyHorizon).lerp(new THREE.Color('#ffffff'), 0.65),
        },
      };
      const wakeMat = new THREE.ShaderMaterial({
        uniforms: wakeUniforms,
        vertexShader: CANOE_WAKE_VERTEX_SHADER,
        fragmentShader: CANOE_WAKE_FRAGMENT_SHADER,
        precision: 'highp',
        transparent: true,
        depthWrite: false,
      });

      return {
        hullGeo,
        hullMat,
        paddleGeo,
        paddleMat,
        wakeGeo,
        wakeMat,
        wakeUniforms,
        dispose: () => {
          hullGeo.dispose();
          hullMat.dispose();
          paddleGeo.dispose();
          paddleMat.dispose();
          wakeGeo.dispose();
          wakeMat.dispose();
        },
      };
    }, []);

    useEffect(() => {
      return () => {
        assets.dispose();
      };
    }, [assets]);

    const targetFoamCol = useMemo(
      () => new THREE.Color(TIME_OF_DAY_PRESETS[timeOfDay].skyHorizon).lerp(new THREE.Color('#ffffff'), 0.65),
      [timeOfDay]
    );

    useFrame((state, delta) => {
      if (paused || !groupRef.current) return;
      const dt = Math.min(delta, 0.1);
      const t = state.clock.getElapsedTime();
      const cs = canoeStateRef.current;

      // Sync canoe buoyancy and natural bow/stern pitch + port/starboard roll to exact lake waves
      const waveCenter = getAlpineLakeWaveOffset(cs.x, cs.z, t);
      const fwdX = -Math.sin(cs.yaw);
      const fwdZ = -Math.cos(cs.yaw);
      const rightX = Math.cos(cs.yaw);
      const rightZ = -Math.sin(cs.yaw);

      const waveBow = getAlpineLakeWaveOffset(cs.x + fwdX * 1.8, cs.z + fwdZ * 1.8, t);
      const waveStern = getAlpineLakeWaveOffset(cs.x - fwdX * 1.8, cs.z - fwdZ * 1.8, t);
      const waveRight = getAlpineLakeWaveOffset(cs.x + rightX * 0.55, cs.z + rightZ * 0.55, t);
      const waveLeft = getAlpineLakeWaveOffset(cs.x - rightX * 0.55, cs.z - rightZ * 0.55, t);

      const wavePitch = Math.atan2(waveBow - waveStern, 3.6) * 0.85;
      const waveRoll = Math.atan2(waveLeft - waveRight, 1.1) * 0.65;
      const gentleRock =
        Math.sin(t * 1.35 + cs.x * 0.05) * 0.016 + Math.cos(t * 0.92 + cs.z * 0.04) * 0.011;

      const targetPitch = wavePitch + THREE.MathUtils.clamp(cs.speed * 0.0022, -0.025, 0.04);
      const targetRoll =
        waveRoll +
        gentleRock +
        THREE.MathUtils.clamp(-cs.turnRate * 0.032, -0.065, 0.065) +
        Math.sin(cs.paddlePhase) * 0.014 * cs.paddleEffort * cs.paddleSide;

      const rotBlend = 1 - Math.exp(-8.5 * dt);
      cs.pitch = THREE.MathUtils.lerp(cs.pitch, targetPitch, rotBlend);
      cs.roll = THREE.MathUtils.lerp(cs.roll, targetRoll, rotBlend);

      // Slightly lower draft (~3.2 cm) when occupied by the paddler
      occupiedBlendRef.current = THREE.MathUtils.lerp(
        occupiedBlendRef.current,
        cs.occupied ? 1 : 0,
        1 - Math.exp(-6.5 * dt)
      );
      const occ = occupiedBlendRef.current;

      groupRef.current.rotation.order = 'YXZ';
      groupRef.current.position.set(
        cs.x,
        ALPINE_LAKE_WATER_Y + waveCenter - occ * 0.032,
        cs.z
      );
      groupRef.current.rotation.set(cs.pitch, cs.yaw, cs.roll);

      // Keep V-wake flat on the lake water surface independent of canoe pitch & roll
      if (wakeRef.current) {
        wakeRef.current.position.set(cs.x, ALPINE_LAKE_WATER_Y + waveCenter + 0.03, cs.z);
        wakeRef.current.rotation.set(0, cs.yaw, 0);
      }

      // Animate wooden beaver-tail paddle (stowed inside hull -> resting across gunwales -> rhythmic stroke!)
      if (paddleRef.current) {
        const effort = cs.paddleEffort;
        const side = cs.paddleSide >= 0 ? 1 : -1;
        const ph = cs.paddlePhase;

        // 1. Stowed inside empty canoe (diagonally resting cleanly atop front thwart & yoke)
        const stowedX = 0.04;
        const stowedY = 0.39;
        const stowedZ = -0.64;
        const stowedRx = Math.PI * 0.5;
        const stowedRy = 0.14;
        const stowedRz = 0.16;

        // 2. Occupied idle pose (resting peacefully across forward gunwales, clear of center view)
        const idleX = 0.06 * side;
        const idleY = 0.44;
        const idleZ = -0.68;
        const idleRx = 0.04;
        const idleRy = 0.12 * side;
        const idleRz = Math.PI * 0.49 * side;

        // 3. Active graceful dipping stroke alongside forward starboard/port gunwale (clearly visible in 1P!)
        const reachZ = Math.cos(ph);
        const dipY = Math.sin(ph);
        const strokeX = side * (0.57 + Math.max(0, dipY) * 0.05);
        const strokeY = 0.62 - dipY * 0.21;
        const strokeZ = -0.62 - reachZ * 0.36;
        const strokeRx = -reachZ * 0.42;
        const strokeRy = side * (0.16 + Math.max(0, -dipY) * 0.32);
        const strokeRz = side * (0.24 + Math.max(0, dipY) * 0.10);

        const activeX = THREE.MathUtils.lerp(idleX, strokeX, effort);
        const activeY = THREE.MathUtils.lerp(idleY, strokeY, effort);
        const activeZ = THREE.MathUtils.lerp(idleZ, strokeZ, effort);
        const activeRx = THREE.MathUtils.lerp(idleRx, strokeRx, effort);
        const activeRy = THREE.MathUtils.lerp(idleRy, strokeRy, effort);
        const activeRz = THREE.MathUtils.lerp(idleRz, strokeRz, effort);

        paddleRef.current.position.set(
          THREE.MathUtils.lerp(stowedX, activeX, occ),
          THREE.MathUtils.lerp(stowedY, activeY, occ),
          THREE.MathUtils.lerp(stowedZ, activeZ, occ)
        );
        paddleRef.current.rotation.set(
          THREE.MathUtils.lerp(stowedRx, activeRx, occ),
          THREE.MathUtils.lerp(stowedRy, activeRy, occ),
          THREE.MathUtils.lerp(stowedRz, activeRz, occ)
        );
      }

      // Animate shimmering V-wake ribbon behind the moving canoe
      const absSpeed = Math.abs(cs.speed);
      const targetWake = THREE.MathUtils.clamp((absSpeed - 0.6) / 9.5, 0, 1);
      assets.wakeUniforms.uTime.value = t;
      assets.wakeUniforms.uWakeStrength.value = THREE.MathUtils.lerp(
        assets.wakeUniforms.uWakeStrength.value,
        targetWake,
        1 - Math.exp(-5.0 * dt)
      );
      assets.wakeUniforms.uFoamColor.value.lerp(targetFoamCol, 1 - Math.exp(-3.2 * dt));
    });

    if (paused) return null;

    return (
      <group>
        <group
          ref={groupRef}
          position={[DEFAULT_MOORED_CANOE.x, ALPINE_LAKE_WATER_Y, DEFAULT_MOORED_CANOE.z]}
          rotation={[0, DEFAULT_MOORED_CANOE.yaw, 0]}
        >
          {/* Handcrafted Cedar-Strip Canoe Hull, Ribs, Yoke, Thwarts & Cane Seats */}
          <mesh
            geometry={assets.hullGeo}
            material={assets.hullMat}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />

          {/* Animated Varnished Ash Beaver-Tail Wooden Canoe Paddle */}
          <mesh
            ref={paddleRef}
            geometry={assets.paddleGeo}
            material={assets.paddleMat}
            castShadow={!IS_MOBILE_DEVICE}
            receiveShadow
            frustumCulled={false}
          />
        </group>

        {/* Delicate Translucent V-Wake Shimmer Flat on the Lake Surface */}
        <mesh
          ref={wakeRef}
          position={[DEFAULT_MOORED_CANOE.x, ALPINE_LAKE_WATER_Y + 0.03, DEFAULT_MOORED_CANOE.z]}
          rotation={[0, DEFAULT_MOORED_CANOE.yaw, 0]}
          geometry={assets.wakeGeo}
          material={assets.wakeMat}
          renderOrder={3}
          frustumCulled={false}
        />
      </group>
    );
  }
);
