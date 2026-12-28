import * as THREE from 'three';
import { IS_MOBILE_DEVICE } from '../utils/device';

export const WORLD_WALK_BOUND = 260;
export const WORLD_TERRAIN_SIZE = 760;
export const TERRAIN_SEGMENTS = IS_MOBILE_DEVICE ? 72 : 160;

export const POND_CENTER = { x: -72, z: -92 };
export const POND_WATER_Y = 0.65;
export const POND_BASE_RADIUS = 18.5;

// Alpine Fjord Lake & 28-step Wooden Staircase at the west end of the footpath
export const STAIR_Z = -40;
export const STAIR_TOP_X = -255.0;
export const STAIR_TOP_DECK_START_X = -253.8;
export const STAIR_TOP_DECK_END_X = -257.2;
export const STAIR_TOP_Y = 10.0;
export const STAIR_STEP_COUNT = 28;
export const STAIR_UPPER_STEPS = 14;
export const STAIR_LOWER_STEPS = 14;
export const STAIR_STEP_DROP = 0.4; // 28 * 0.4 = 11.2m descent (+10.0 -> -1.2)
export const STAIR_STEP_RUN = 1.15;
export const STAIR_MID_LANDING_START_X = STAIR_TOP_DECK_END_X - STAIR_UPPER_STEPS * STAIR_STEP_RUN; // -273.3
export const STAIR_MID_LANDING_END_X = STAIR_MID_LANDING_START_X - 4.5; // -277.8
export const STAIR_MID_LANDING_Y = STAIR_TOP_Y - STAIR_UPPER_STEPS * STAIR_STEP_DROP; // +4.4
export const STAIR_BOTTOM_DECK_START_X = STAIR_MID_LANDING_END_X - STAIR_LOWER_STEPS * STAIR_STEP_RUN; // -293.9
export const STAIR_BOTTOM_DECK_END_X = STAIR_BOTTOM_DECK_START_X - 4.1; // -298.0
export const STAIR_BOTTOM_Y = STAIR_TOP_Y - STAIR_STEP_COUNT * STAIR_STEP_DROP; // -1.2
export const STAIR_HALF_WIDTH = 2.15;
export const STAIR_MID_HALF_WIDTH = 2.85;

// Wooden Lakeside Viewing Pier extending out over the alpine water
export const PIER_START_X = -306.0;
export const PIER_TERRACE_START_X = -326.5;
export const PIER_END_X = -332.0;
export const PIER_Y = -1.62;
export const PIER_HALF_WIDTH = 1.9;
export const PIER_TERRACE_HALF_WIDTH = 2.9;

export const ALPINE_LAKE_CENTER_Z = -40;
export const ALPINE_LAKE_WATER_Y = -2.2;
export const ALPINE_LAKE_PLAYABLE_MIN_Z = -126;
export const ALPINE_LAKE_PLAYABLE_MAX_Z = 46;

export interface LandmarkPoint {
  id: 'clearing' | 'pond' | 'ridge' | 'eastRise' | 'lake';
  label: string;
  x: number;
  z: number;
  color: string;
}

export const LANDMARK_LOCATIONS: LandmarkPoint[] = [
  { id: 'clearing', label: 'Clearing', x: 0, z: 0, color: '#65a30d' },
  { id: 'pond', label: 'Valley Pond', x: POND_CENTER.x, z: POND_CENTER.z, color: '#0ea5e9' },
  { id: 'ridge', label: 'West Ridge', x: -146, z: -132, color: '#d97706' },
  { id: 'eastRise', label: 'East Rise', x: 108, z: 18, color: '#10b981' },
  { id: 'lake', label: 'Alpine Lake', x: -316, z: STAIR_Z, color: '#2563eb' },
];

// Core winding countryside dirt footpath through East Rise, Clearing, Valley Pond overlook, and West Ridge
export const FOOTPATH_CORE_POINTS: [number, number][] = [
  [148, -22],
  [108, 18],
  [66, 36],
  [26, 22],
  [2, 12],
  [-18, -14],
  [-36, -42],
  [-48, -74],
  [-56, -106],
  [-88, -124],
  [-124, -134],
  [-160, -126],
  [-192, -88],
];

// Full winding footpath extending to the east border and arriving squarely at the west stairhead deck
export const FOOTPATH_CONTROL_POINTS: [number, number][] = [
  [WORLD_WALK_BOUND + 4, -56],
  [230, -64],
  [192, -52],
  ...FOOTPATH_CORE_POINTS,
  [-218, -64],
  [-240, -45],
  [STAIR_TOP_DECK_START_X - 0.35, STAIR_Z],
];

// Pre-sampled dense polyline for fast O(N) footpath distance queries (trees, grasshoppers, footsteps)
const FOOTPATH_SAMPLES: [number, number][] = (() => {
  const curve = new THREE.CatmullRomCurve3(
    FOOTPATH_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );
  const pts = curve.getSpacedPoints(280);
  return pts.map((p) => [p.x, p.z] as [number, number]);
})();

/**
 * Eastern shoreline X coordinate of the Alpine Lake as a function of Z.
 * Curves naturally around the bay at z = -40 (shore at x ≈ -314) and bends gently
 * eastward toward the steep north/south mountain flanks.
 */
export function getAlpineLakeShoreX(z: number): number {
  const dz = z - ALPINE_LAKE_CENTER_Z;
  const coveCurve = Math.min(26, (dz * dz) / 360);
  const organic =
    Math.sin(z * 0.045 + 0.6) * 3.8 +
    Math.cos(z * 0.095 - 0.4) * 1.9;
  return -314.0 + coveCurve + organic;
}

/**
 * True if (x, z) lies inside the Alpine Lake water (plus optional margin in world units).
 */
export function isInsideAlpineLake(x: number, z: number, margin = 0): boolean {
  if (x > -280 + margin) return false;
  return x < getAlpineLakeShoreX(z) + margin;
}

/**
 * Returns the exact walkable elevation on the wooden stairhead deck, 28 steps,
 * mid-landing, bottom deck, or lakeside pier — or null if (x, z) is outside wood structures.
 */
export function getWoodStructureHeight(x: number, z: number): number | null {
  const absDz = Math.abs(z - STAIR_Z);

  // 1. Wooden Lakeside Pier & Viewing Terrace
  if (x >= PIER_END_X && x <= PIER_START_X) {
    const halfW = x <= PIER_TERRACE_START_X ? PIER_TERRACE_HALF_WIDTH : PIER_HALF_WIDTH;
    if (absDz <= halfW) {
      return PIER_Y;
    }
  }

  // 2. Wooden Staircase (top deck -> 14 steps -> mid landing -> 14 steps -> bottom deck)
  if (x >= STAIR_BOTTOM_DECK_END_X && x <= STAIR_TOP_DECK_START_X) {
    const isMidLanding = x <= STAIR_MID_LANDING_START_X && x >= STAIR_MID_LANDING_END_X;
    const isEndDeck = x >= STAIR_TOP_DECK_END_X || x <= STAIR_BOTTOM_DECK_START_X;
    const halfW = isMidLanding ? STAIR_MID_HALF_WIDTH : isEndDeck ? STAIR_HALF_WIDTH + 0.25 : STAIR_HALF_WIDTH;
    if (absDz > halfW) return null;

    if (x >= STAIR_TOP_DECK_END_X) return STAIR_TOP_Y;
    if (x >= STAIR_MID_LANDING_START_X) {
      const stepIdx = Math.min(
        STAIR_UPPER_STEPS,
        Math.max(1, Math.floor((STAIR_TOP_DECK_END_X - x) / STAIR_STEP_RUN) + 1)
      );
      return STAIR_TOP_Y - stepIdx * STAIR_STEP_DROP;
    }
    if (x >= STAIR_MID_LANDING_END_X) return STAIR_MID_LANDING_Y;
    if (x >= STAIR_BOTTOM_DECK_START_X) {
      const stepIdx = Math.min(
        STAIR_LOWER_STEPS,
        Math.max(1, Math.floor((STAIR_MID_LANDING_END_X - x) / STAIR_STEP_RUN) + 1)
      );
      return STAIR_MID_LANDING_Y - stepIdx * STAIR_STEP_DROP;
    }
    return STAIR_BOTTOM_Y;
  }

  return null;
}

/**
 * Continuous centerline height of the wooden stairs for smoothly sculpting the hillside underneath.
 */
function getStairCenterlineSlopeY(x: number): number {
  if (x >= STAIR_TOP_DECK_END_X) return STAIR_TOP_Y;
  if (x >= STAIR_MID_LANDING_START_X) {
    const t = (STAIR_TOP_DECK_END_X - x) / (STAIR_TOP_DECK_END_X - STAIR_MID_LANDING_START_X);
    return THREE.MathUtils.lerp(STAIR_TOP_Y, STAIR_MID_LANDING_Y, t);
  }
  if (x >= STAIR_MID_LANDING_END_X) return STAIR_MID_LANDING_Y;
  if (x >= STAIR_BOTTOM_DECK_START_X) {
    const t = (STAIR_MID_LANDING_END_X - x) / (STAIR_MID_LANDING_END_X - STAIR_BOTTOM_DECK_START_X);
    return THREE.MathUtils.lerp(STAIR_MID_LANDING_Y, STAIR_BOTTOM_Y, t);
  }
  return STAIR_BOTTOM_Y;
}

/**
 * True if (x, z) overlaps the wooden staircase, decks, or lakeside pier (plus optional clearance margin).
 */
export function isOnWoodStructure(x: number, z: number, margin = 0): boolean {
  const absDz = Math.abs(z - STAIR_Z);
  if (
    x >= STAIR_BOTTOM_DECK_END_X - margin &&
    x <= STAIR_TOP_DECK_START_X + margin &&
    absDz <= STAIR_MID_HALF_WIDTH + margin
  ) {
    return true;
  }
  if (
    x >= PIER_END_X - margin &&
    x <= PIER_START_X + margin &&
    absDz <= PIER_TERRACE_HALF_WIDTH + margin
  ) {
    return true;
  }
  return false;
}

/**
 * Organic radius of the Valley Pond shoreline at polar angle theta.
 */
export function getPondRadiusAtAngle(theta: number): number {
  return (
    POND_BASE_RADIUS *
    (1 +
      0.16 * Math.cos(theta * 2 - 0.65) +
      0.09 * Math.sin(theta * 3 + 0.9) +
      0.05 * Math.cos(theta * 4 + 1.2))
  );
}

/**
 * Returns normalized distance from pond center (1.0 = exact water shoreline).
 */
export function getPondNormalizedDist(x: number, z: number): number {
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.z;
  const r = Math.hypot(dx, dz);
  if (r < 0.001) return 0;
  const theta = Math.atan2(dz, dx);
  return r / getPondRadiusAtAngle(theta);
}

/**
 * True if (x, z) lies inside the valley pond water (plus optional shore margin in world units).
 */
export function isInsidePond(x: number, z: number, margin = 0): boolean {
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.z;
  const r = Math.hypot(dx, dz);
  if (r > POND_BASE_RADIUS * 1.45 + margin) return false;
  const theta = Math.atan2(dz, dx);
  return r < getPondRadiusAtAngle(theta) + margin;
}

/**
 * Approximate minimum horizontal distance from (x, z) to the winding footpath centerline.
 */
export function getDistanceToFootpath(x: number, z: number): number {
  let minDistSq = Infinity;
  for (let i = 0; i < FOOTPATH_SAMPLES.length; i++) {
    const dx = x - FOOTPATH_SAMPLES[i][0];
    const dz = z - FOOTPATH_SAMPLES[i][1];
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

/**
 * Deterministic terrain elevation at world (x, z) across the rolling meadow hills,
 * Valley Pond basin, western lakeside bluff, and Alpine Lake shoreline/bed.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Fine local undulations across the meadow floor
  const gentleHills =
    Math.sin(x * 0.085 + 0.35) * Math.cos(z * 0.075 - 0.2) * 0.44 +
    Math.sin((x + z) * 0.048 + 0.7) * 0.32 +
    Math.cos(x * 0.18 - z * 0.15) * 0.11;

  // Expansive, climbable rolling hills and valleys extending far past the starting clearing
  const r = Math.hypot(x, z);
  const hillBlend = THREE.MathUtils.smoothstep(r, 24, 68);
  const broadHills =
    Math.sin(x * 0.028 + 0.45) * Math.cos(z * 0.025 - 0.35) * 4.4 +
    Math.sin((x * 0.019 - z * 0.021) + 1.1) * 2.8 +
    Math.cos((x * 0.042 + z * 0.038) - 0.75) * 1.25 +
    1.8;

  // Gentle distant rim rise near the far east/north/south world horizons (suppressed toward west lake valley)
  const westValleySuppress = 1 - THREE.MathUtils.smoothstep(-x, 200, 260);
  const rimBlend = THREE.MathUtils.smoothstep(r, 245, 365) * westValleySuppress;
  const rimRise = rimBlend * (4.5 + Math.sin(x * 0.03 - z * 0.025) * 1.8);

  let h = gentleHills + broadHills * hillBlend + rimRise;

  // Carve a natural shallow valley bowl & shoreline shelf for the Valley Pond
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.z;
  const rawDist = Math.hypot(dx, dz);
  if (rawDist < 54) {
    const normR = getPondNormalizedDist(x, z);
    // Smoothly guide surrounding slopes down to a grassy bank around normR = 1.0..1.25
    const valleyPull = 1 - THREE.MathUtils.smoothstep(normR, 1.05, 2.35);
    const bankElevation = POND_WATER_Y + 0.42 + (normR - 1.0) * 0.45;
    h = THREE.MathUtils.lerp(h, bankElevation, valleyPull * 0.92);

    // Dip gently below POND_WATER_Y inside the shoreline (normR < 1.08)
    if (normR < 1.12) {
      const basinDepth = 1 - THREE.MathUtils.smoothstep(normR, 0.12, 1.08);
      const bedElevation = POND_WATER_Y - 1.35 * Math.pow(basinDepth, 1.25);
      const innerBlend = 1 - THREE.MathUtils.smoothstep(normR, 0.72, 1.12);
      h = THREE.MathUtils.lerp(h, bedElevation, innerBlend);
    }
  }

  // Sculpt the scenic Western Overlook Bluff, Staircase Slope, Pebble Beach & Alpine Lake Basin
  if (x < -202) {
    const absLakeDz = Math.abs(z - ALPINE_LAKE_CENTER_Z);
    const shoreX = getAlpineLakeShoreX(z);
    const bluffTopX = shoreX + 60.0; // ~ -254 near z = -40

    // 1. Gently lift the western approach along the footpath up to the STAIR_TOP_Y (+10.0) overlook crest
    const approachBlend = THREE.MathUtils.smoothstep(-x, 204, 245);
    const stairZInfluence = 1 - THREE.MathUtils.smoothstep(absLakeDz, 8, 56);
    const crestRipple = Math.sin(z * 0.05) * 1.6 * (1 - stairZInfluence);
    const overlookTargetY = STAIR_TOP_Y - 0.06 + crestRipple;
    const bluffCrestBlend = approachBlend * (1 - THREE.MathUtils.smoothstep(absLakeDz, 130, 210));
    h = THREE.MathUtils.lerp(h, overlookTargetY, Math.min(1, bluffCrestBlend * (0.96 + 0.04 * stairZInfluence)));

    // 2. Smoothly descend from the bluff rim down to the gravelly alpine lakeside beach (y = -1.2)
    if (x < bluffTopX + 4) {
      const beachEdgeX = shoreX + 16.0; // ~ -298 near z = -40
      const slopeSpan = Math.max(24, bluffTopX - beachEdgeX);
      const dropT = THREE.MathUtils.clamp((bluffTopX - x) / slopeSpan, 0, 1);
      const smoothDrop = dropT * dropT * (3 - 2 * dropT);

      // Slight organic bluff variation away from the stair centerline
      const sideNoise =
        (Math.sin(z * 0.11 + x * 0.07) * 0.95 + Math.cos(z * 0.055) * 0.65) *
        Math.sin(dropT * Math.PI) *
        (1 - stairZInfluence);
      let lakesideY = THREE.MathUtils.lerp(overlookTargetY, STAIR_BOTTOM_Y, smoothDrop) + sideNoise;

      // Directly beneath the wooden stair flights, carve a clean bed slightly below the stringers
      // while meeting flush at the top entry deck and bottom beach deck
      if (absLakeDz < 9.0 && x >= STAIR_BOTTOM_DECK_END_X - 4 && x <= STAIR_TOP_DECK_START_X + 6) {
        const corridorMask = 1 - THREE.MathUtils.smoothstep(absLakeDz, 3.6, 9.0);
        const stairY = getStairCenterlineSlopeY(x);
        const midDropClearance =
          THREE.MathUtils.smoothstep(STAIR_TOP_DECK_END_X - x, -0.5, 3.5) *
          (1 - THREE.MathUtils.smoothstep(STAIR_BOTTOM_DECK_START_X - x, 0.2, 4.0));
        const bedY = stairY - 0.72 * midDropClearance - 0.07;
        lakesideY = THREE.MathUtils.lerp(lakesideY, bedY, corridorMask);
      }

      // 3. Gentle walkable pebble beach sloping down to water level (ALPINE_LAKE_WATER_Y = -2.2)
      if (x < beachEdgeX) {
        const beachT = THREE.MathUtils.clamp((beachEdgeX - x) / 16.0, 0, 1);
        lakesideY = THREE.MathUtils.lerp(STAIR_BOTTOM_Y, ALPINE_LAKE_WATER_Y, beachT);
      }

      // 4. Submerged alpine lakebed sloping steeply down into the deep glacial fjord basin
      if (x < shoreX) {
        const lakeDepthT = THREE.MathUtils.clamp((shoreX - x) / 48.0, 0, 1);
        const bedDrop = 14.5 * Math.pow(lakeDepthT, 1.18);
        lakesideY = ALPINE_LAKE_WATER_Y - bedDrop;
      }

      // Blend cleanly into the surrounding outer meadow edges beyond the alpine valley flanks
      const valleyWidthMask = 1 - THREE.MathUtils.smoothstep(absLakeDz, 150, 225);
      const dropBlend = THREE.MathUtils.smoothstep(bluffTopX + 5 - x, 0, 10) * valleyWidthMask;
      h = THREE.MathUtils.lerp(h, lakesideY, dropBlend);
    }
  }

  return h;
}

/**
 * Exact elevation of the rendered terrain PlaneGeometry triangle at world (x, z).
 * Matches the GPU mesh surface to float precision so ground-dwelling entities never sink
 * into tessellated valleys or ridges between vertices.
 */
export function getTerrainMeshHeight(x: number, z: number): number {
  const half = WORLD_TERRAIN_SIZE * 0.5;
  const segs = TERRAIN_SEGMENTS;
  const cell = WORLD_TERRAIN_SIZE / segs;

  const gx = THREE.MathUtils.clamp((x + half) / cell, 0, segs);
  const gz = THREE.MathUtils.clamp((z + half) / cell, 0, segs);
  const col = Math.min(segs - 1, Math.floor(gx));
  const row = Math.min(segs - 1, Math.floor(gz));
  const u = gx - col;
  const v = gz - row;

  const x0 = -half + col * cell;
  const x1 = x0 + cell;
  const z0 = -half + row * cell;
  const z1 = z0 + cell;

  const h10 = getTerrainHeight(x1, z0);
  const h01 = getTerrainHeight(x0, z1);
  if (u + v <= 1) {
    const h00 = getTerrainHeight(x0, z0);
    return h00 + u * (h10 - h00) + v * (h01 - h00);
  }
  const h11 = getTerrainHeight(x1, z1);
  return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
}

/**
 * Computes approximate unit surface normal for terrain slope alignment.
 */
export function getTerrainNormal(
  x: number,
  z: number,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const eps = 0.25;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}
