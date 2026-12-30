import * as THREE from 'three';
import { IS_MOBILE_DEVICE } from '../utils/device';

export const WORLD_WALK_BOUND = 260;
export const WORLD_TERRAIN_SIZE = 760;
export const TERRAIN_SEGMENTS = IS_MOBILE_DEVICE ? 104 : 160;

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
export const PIER_Y = -1.36;
export const PIER_HALF_WIDTH = 1.9;
export const PIER_TERRACE_HALF_WIDTH = 2.9;

export const ALPINE_LAKE_CENTER_Z = -40;
export const ALPINE_LAKE_WATER_Y = -2.2;
export const ALPINE_LAKE_PLAYABLE_MIN_Z = -126;
export const ALPINE_LAKE_PLAYABLE_MAX_Z = 46;

// Eastern Dark Forest Trail & Hidden Basalt Waterfall Grotto (opposite end of the footpath)
export const FOREST_ENTRANCE_X = 252;
export const FOREST_ENTRANCE_Z = -56;
export const WATERFALL_POOL_CENTER = { x: 340, z: -54 };
export const WATERFALL_POOL_WATER_Y = 3.2;
export const WATERFALL_POOL_RX = 17.5;
export const WATERFALL_POOL_RZ = 21.5;
export const WATERFALL_CLIFF_X = 356.2;
export const WATERFALL_CLIFF_TOP_Y = 12.6;
export const WATERFALL_Z = -54;
export const EAST_GROTTO_MAX_X = 342;

// Northern Snowy Highlands & Walkable Frozen Lake (branching left/north just before the Dark Forest entrance)
export const SNOW_TRAIL_FORK = { x: 234, z: -63 };
export const FROZEN_LAKE_CENTER = { x: 256, z: -234 };
export const FROZEN_LAKE_ICE_Y = 7.4;
export const FROZEN_LAKE_RX = 48;
export const FROZEN_LAKE_RZ = 36;
export const SNOW_PLAYABLE_MAX_X = 324;
export const SNOW_PLAYABLE_MIN_Z = -290;

export interface LandmarkPoint {
  id: 'clearing' | 'pond' | 'ridge' | 'eastRise' | 'lake' | 'waterfall' | 'frozenLake';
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
  { id: 'waterfall', label: 'Waterfall', x: 325, z: WATERFALL_Z, color: '#14b8a6' },
  { id: 'frozenLake', label: 'Frozen Lake', x: FROZEN_LAKE_CENTER.x, z: FROZEN_LAKE_CENTER.z, color: '#38bdf8' },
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

// Full winding footpath extending from the Hidden Waterfall Grotto through the Dark Forest
// across the meadow and arriving squarely at the west Alpine Lake stairhead deck
export const FOOTPATH_CONTROL_POINTS: [number, number][] = [
  [321.5, -54],
  [308, -59],
  [292, -62],
  [272, -48],
  [FOREST_ENTRANCE_X, FOREST_ENTRANCE_Z],
  [230, -64],
  [192, -52],
  ...FOOTPATH_CORE_POINTS,
  [-218, -64],
  [-240, -45],
  [STAIR_TOP_DECK_START_X - 0.35, STAIR_Z],
];

// Secondary winding winter trail branching left (North) just before the Dark Forest entrance up to the Frozen Lake shore
export const SNOW_TRAIL_CONTROL_POINTS: [number, number][] = [
  [SNOW_TRAIL_FORK.x, SNOW_TRAIL_FORK.z],
  [229, -86],
  [226, -114],
  [232, -144],
  [242, -172],
  [249, -194.5],
];

// Pre-sampled dense polyline for fast O(N) footpath distance queries (trees, grasshoppers, footsteps)
const FOOTPATH_SAMPLES: [number, number][] = (() => {
  const curve = new THREE.CatmullRomCurve3(
    FOOTPATH_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );
  const pts = curve.getSpacedPoints(340);
  return pts.map((p) => [p.x, p.z] as [number, number]);
})();

// Pre-sampled polyline for the branching Snowy Highlands trail
const SNOW_TRAIL_SAMPLES: [number, number][] = (() => {
  const curve = new THREE.CatmullRomCurve3(
    SNOW_TRAIL_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );
  const pts = curve.getSpacedPoints(90);
  return pts.map((p) => [p.x, p.z] as [number, number]);
})();

// Pre-sampled X-monotonic lookup table for the winding Dark Forest trail centerline (x in [246, 324])
const DARK_FOREST_PATH_MIN_X = 246;
const DARK_FOREST_PATH_MAX_X = 324;
const DARK_FOREST_PATH_STEPS = 78;
const DARK_FOREST_PATH_Z_LUT: Float32Array = (() => {
  const lut = new Float32Array(DARK_FOREST_PATH_STEPS + 1);
  const eastSamples = FOOTPATH_SAMPLES.filter(([sx]) => sx >= 240 && sx <= 326);
  for (let i = 0; i <= DARK_FOREST_PATH_STEPS; i++) {
    const tx = DARK_FOREST_PATH_MIN_X + (i / DARK_FOREST_PATH_STEPS) * (DARK_FOREST_PATH_MAX_X - DARK_FOREST_PATH_MIN_X);
    let bestZ = -55;
    let bestDist = Infinity;
    for (let j = 0; j < eastSamples.length; j++) {
      const d = Math.abs(eastSamples[j][0] - tx);
      if (d < bestDist) {
        bestDist = d;
        bestZ = eastSamples[j][1];
      }
    }
    lut[i] = bestZ;
  }
  return lut;
})();

/**
 * Centerline Z coordinate of the winding Dark Forest trail at world X (x in [246, 324]).
 */
export function getDarkForestPathZ(x: number): number {
  const t = THREE.MathUtils.clamp(
    (x - DARK_FOREST_PATH_MIN_X) / (DARK_FOREST_PATH_MAX_X - DARK_FOREST_PATH_MIN_X),
    0,
    1
  );
  const idxF = t * DARK_FOREST_PATH_STEPS;
  const i0 = Math.floor(idxF);
  const i1 = Math.min(DARK_FOREST_PATH_STEPS, i0 + 1);
  return THREE.MathUtils.lerp(DARK_FOREST_PATH_Z_LUT[i0], DARK_FOREST_PATH_Z_LUT[i1], idxF - i0);
}

/**
 * Normalized organic radial distance from the Hidden Waterfall plunge pool center (1.0 = water shoreline).
 */
export function getWaterfallPoolNormDist(x: number, z: number): number {
  const dx = x - WATERFALL_POOL_CENTER.x;
  const dz = z - WATERFALL_POOL_CENTER.z;
  const nx = dx / WATERFALL_POOL_RX;
  const nz = dz / WATERFALL_POOL_RZ;
  const r = Math.hypot(nx, nz);
  if (r < 0.001) return 0;
  const theta = Math.atan2(nz, nx);
  const organic =
    1 +
    0.075 * Math.cos(theta * 2 + 0.35) +
    0.045 * Math.sin(theta * 3 - 0.7) +
    0.025 * Math.cos(theta * 4 + 1.1);
  return r / organic;
}

/**
 * True if (x, z) lies inside the Waterfall plunge pool water (plus optional margin in world units).
 */
export function isInsideWaterfallPool(x: number, z: number, margin = 0): boolean {
  if (x < WATERFALL_POOL_CENTER.x - WATERFALL_POOL_RX - 8 - margin) return false;
  if (Math.abs(z - WATERFALL_POOL_CENTER.z) > WATERFALL_POOL_RZ + 8 + margin) return false;
  const rx = WATERFALL_POOL_RX + margin;
  const rz = WATERFALL_POOL_RZ + margin;
  const dx = x - WATERFALL_POOL_CENTER.x;
  const dz = z - WATERFALL_POOL_CENTER.z;
  const nx = dx / rx;
  const nz = dz / rz;
  const r = Math.hypot(nx, nz);
  if (r < 0.001) return true;
  const theta = Math.atan2(nz, nx);
  const organic =
    1 +
    0.075 * Math.cos(theta * 2 + 0.35) +
    0.045 * Math.sin(theta * 3 - 0.7) +
    0.025 * Math.cos(theta * 4 + 1.1);
  return r < organic;
}

/**
 * True if (x, z) lies inside the dense eastern Dark Forest / Waterfall Grotto zone.
 */
export function isInsideDarkForest(x: number, z: number, margin = 0): boolean {
  return x > FOREST_ENTRANCE_X - 8 - margin && Math.abs(z - WATERFALL_Z) < 76 + margin;
}

/**
 * Returns 0..1 canopy gloom factor:
 * - 0.0 in the open sunny meadow
 * - Ramps smoothly to 1.0 inside the dense dark old-growth forest tunnel (x in [260, 314])
 * - Opens back down to ~0.16 when emerging into the sunlit Waterfall Grotto clearing (x >= 324)
 */
export function getDarkForestCanopyFactor(x: number, z: number): number {
  if (x < 238) return 0;
  const zDist = Math.abs(z - getDarkForestPathZ(x));
  const zMask = 1 - THREE.MathUtils.smoothstep(zDist, 32, 66);
  const enter = THREE.MathUtils.smoothstep(x, 244, 264);
  const grottoOpen = THREE.MathUtils.smoothstep(x, 311, 325);
  return THREE.MathUtils.clamp(enter * zMask * (1 - grottoOpen * 0.84), 0, 1);
}

/**
 * Approximate minimum horizontal distance from (x, z) to the branching Snowy Highlands winter trail.
 */
export function getDistanceToSnowTrail(x: number, z: number): number {
  if (x < 185 || x > 285 || z > -40 || z < -220) return 999;
  let minDistSq = Infinity;
  for (let i = 0; i < SNOW_TRAIL_SAMPLES.length; i++) {
    const dx = x - SNOW_TRAIL_SAMPLES[i][0];
    const dz = z - SNOW_TRAIL_SAMPLES[i][1];
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

/**
 * Normalized organic radial distance from the Frozen Lake center (1.0 = exact snowy ice shoreline).
 */
export function getFrozenLakeNormDist(x: number, z: number): number {
  const dx = x - FROZEN_LAKE_CENTER.x;
  const dz = z - FROZEN_LAKE_CENTER.z;
  const nx = dx / FROZEN_LAKE_RX;
  const nz = dz / FROZEN_LAKE_RZ;
  const r = Math.hypot(nx, nz);
  if (r < 0.001) return 0;
  const theta = Math.atan2(nz, nx);
  const organic =
    1 +
    0.11 * Math.cos(theta * 2 - 0.45) +
    0.07 * Math.sin(theta * 3 + 0.85) +
    0.04 * Math.cos(theta * 4 - 1.2);
  return r / organic;
}

/**
 * True if (x, z) lies inside the walkable Frozen Lake ice surface (plus optional margin in world units).
 */
export function isInsideFrozenLake(x: number, z: number, margin = 0): boolean {
  if (Math.abs(x - FROZEN_LAKE_CENTER.x) > FROZEN_LAKE_RX * 1.3 + margin) return false;
  if (Math.abs(z - FROZEN_LAKE_CENTER.z) > FROZEN_LAKE_RZ * 1.3 + margin) return false;
  const rx = FROZEN_LAKE_RX + margin;
  const rz = FROZEN_LAKE_RZ + margin;
  const dx = x - FROZEN_LAKE_CENTER.x;
  const dz = z - FROZEN_LAKE_CENTER.z;
  const nx = dx / rx;
  const nz = dz / rz;
  const r = Math.hypot(nx, nz);
  if (r < 0.001) return true;
  const theta = Math.atan2(nz, nx);
  const organic =
    1 +
    0.11 * Math.cos(theta * 2 - 0.45) +
    0.07 * Math.sin(theta * 3 + 0.85) +
    0.04 * Math.cos(theta * 4 - 1.2);
  return r < organic;
}

/**
 * Smooth 0..1 seasonal snow cover factor matching the fragment shader in applyAntiTileTerrain:
 * - 0.0 across the warm sunny meadow, Valley Pond, Alpine Lake, and Dark Forest interior
 * - Transitions organically through frost-rimed grass along the northern trail branching left of Dark Forest
 * - 1.0 across the Snowy Highlands, snow-laden pine basin, and Frozen Lake
 */
export function getSnowFactor(x: number, z: number): number {
  if (x < 120 || z > -64) return 0;
  const edgeWave =
    Math.sin(x * 0.042 + 0.6) * 8.5 +
    Math.cos(z * 0.038 - 0.5) * 7.5 +
    Math.sin((x + z) * 0.025) * 6.0;
  const xIn = THREE.MathUtils.smoothstep(x + edgeWave * 0.55, 146, 194);
  const zIn = THREE.MathUtils.smoothstep(-z - edgeWave * 0.65, 96, 138);
  const trailXMask = 1 - THREE.MathUtils.smoothstep(Math.abs(x - 230), 10, 26);
  const trailZMask = THREE.MathUtils.smoothstep(-z, 70, 108);
  const trailTongue = trailXMask * trailZMask * 0.85;
  return THREE.MathUtils.clamp(Math.max(xIn * zIn, trailTongue), 0, 1);
}

/**
 * True if (x, z) lies inside the snowy highlands biome (with optional border margin in world units).
 */
export function isInsideSnowRegion(x: number, z: number, margin = 0): boolean {
  if (margin === 0) return getSnowFactor(x, z) > 0.35;
  return (
    getSnowFactor(x, z) > 0.32 ||
    getSnowFactor(x + margin, z) > 0.45 ||
    getSnowFactor(x, z - margin) > 0.45
  );
}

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

  // Gentle distant rim rise near the far north/south horizons (suppressed toward west lake & east forest valleys)
  const westValleySuppress = 1 - THREE.MathUtils.smoothstep(-x, 200, 260);
  const eastForestSuppress =
    1 -
    THREE.MathUtils.smoothstep(x, 210, 265) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(z - WATERFALL_Z), 55, 115));
  const rimBlend = THREE.MathUtils.smoothstep(r, 245, 365) * westValleySuppress * eastForestSuppress;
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

      // Directly beneath the wooden stair flights & landings, carve a wide, clean bed below the stringers
      // so coarse mobile terrain triangles never poke through steps while keeping top & bottom aprons flush
      if (absLakeDz < 19.5 && x >= STAIR_BOTTOM_DECK_END_X - 8 && x <= STAIR_TOP_DECK_START_X + 8) {
        const corridorMask = 1 - THREE.MathUtils.smoothstep(absLakeDz, 10.5, 19.5);
        const stairY = getStairCenterlineSlopeY(x);
        const midDropClearance =
          THREE.MathUtils.smoothstep(STAIR_TOP_DECK_START_X - x, 0.2, 5.2) *
          (1 - THREE.MathUtils.smoothstep(STAIR_BOTTOM_DECK_END_X + 0.8 - x, -2.5, 3.2));
        const bedY = stairY - 1.28 * midDropClearance - 0.14;
        lakesideY = THREE.MathUtils.lerp(lakesideY, bedY, corridorMask);
      }

      // 3. Gentle walkable pebble beach sloping down to water level (ALPINE_LAKE_WATER_Y = -2.2)
      if (x < beachEdgeX) {
        const beachT = THREE.MathUtils.clamp((beachEdgeX - x) / 16.0, 0, 1);
        lakesideY = THREE.MathUtils.lerp(STAIR_BOTTOM_Y, ALPINE_LAKE_WATER_Y, beachT);
        // Keep beach terrain cleanly below the wooden pier planks while meeting the entry apron flush
        if (absLakeDz < 15.5 && x < PIER_START_X + 0.5 && x > shoreX - 2) {
          const pierMask =
            (1 - THREE.MathUtils.smoothstep(absLakeDz, 8.5, 15.5)) *
            THREE.MathUtils.smoothstep(PIER_START_X + 0.5 - x, 0.0, 2.8);
          lakesideY = Math.min(lakesideY, THREE.MathUtils.lerp(lakesideY, PIER_Y - 0.24, pierMask));
        }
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

  // Sculpt the Eastern Dark Forest Ravine Trail & Hidden Basalt Waterfall Grotto Pool
  if (x > 224 && Math.abs(z - WATERFALL_Z) < 118) {
    const forestEnter = THREE.MathUtils.smoothstep(x, 228, 256);
    const valleyZMask = 1 - THREE.MathUtils.smoothstep(Math.abs(z - WATERFALL_Z), 68, 114);
    const forestZone = forestEnter * valleyZMask;

    // 1. Sunken mossy forest trail gently descending from meadow entrance (+5.5m) toward grotto shore (+3.85m)
    const pathZ = getDarkForestPathZ(x);
    const distFromTrail = Math.abs(z - pathZ);
    const trailProgress = THREE.MathUtils.clamp((x - 246) / 76, 0, 1);
    const trailFloorY =
      THREE.MathUtils.lerp(5.45, 3.85, trailProgress) +
      Math.sin(x * 0.12 + z * 0.08) * 0.16;

    // Raised shadowy earthen ravine banks flanking north & south of the narrow dark trail
    const bankRise =
      THREE.MathUtils.smoothstep(distFromTrail, 7.5, 28.0) *
      (3.6 + 1.4 * Math.sin(x * 0.065 - z * 0.055));
    const ravineTargetY = trailFloorY + bankRise * (1 - THREE.MathUtils.smoothstep(x, 312, 336));
    h = THREE.MathUtils.lerp(h, ravineTargetY, forestZone * 0.92);

    // 2. Sculpt the Waterfall Grotto Plunge Pool bowl, western viewing ledge, and raised eastern cliff terrace
    const wNormR = getWaterfallPoolNormDist(x, z);
    if (wNormR < 2.35) {
      const grottoPull = 1 - THREE.MathUtils.smoothstep(wNormR, 1.05, 2.25);
      const shoreHeight =
        WATERFALL_POOL_WATER_Y +
        0.52 +
        Math.max(0, wNormR - 1.0) * 1.15 +
        Math.sin(x * 0.14 - z * 0.12) * 0.14;
      h = THREE.MathUtils.lerp(h, shoreHeight, grottoPull * 0.95);

      // Dip cleanly beneath WATERFALL_POOL_WATER_Y inside the turquoise plunge pool
      if (wNormR < 1.08) {
        const poolDepthT = 1 - THREE.MathUtils.smoothstep(wNormR, 0.18, 1.06);
        const poolBedY = WATERFALL_POOL_WATER_Y - 2.35 * Math.pow(poolDepthT, 1.15);
        const poolInnerBlend = 1 - THREE.MathUtils.smoothstep(wNormR, 0.72, 1.08);
        h = THREE.MathUtils.lerp(h, poolBedY, poolInnerBlend);
      }
    }

    // 3. Raise the earthen forest terrace behind the semicircular basalt waterfall cliff (east, NE, SE rim)
    const dxPool = x - WATERFALL_POOL_CENTER.x;
    const dzPool = z - WATERFALL_POOL_CENTER.z;
    const angleFromPool = Math.atan2(dzPool, dxPool); // 0 = due east (+X behind waterfall)
    const eastArcMask = 1 - THREE.MathUtils.smoothstep(Math.abs(angleFromPool), 1.08, 1.72);
    const cliffRimRise = THREE.MathUtils.smoothstep(wNormR, 0.96, 1.32) * eastArcMask;
    if (cliffRimRise > 0.001) {
      const upperTerraceY =
        WATERFALL_CLIFF_TOP_Y + 0.65 + Math.sin(z * 0.09) * 0.9 + Math.cos(x * 0.08) * 0.6;
      h = THREE.MathUtils.lerp(h, upperTerraceY, cliffRimRise);
    }
  }

  // Sculpt the Northern Snowy Highlands, Frozen Lake Basin, & Sheltered Winter Ridges (left of Dark Forest)
  if (x > 130 && z < -68) {
    const snowZone = getSnowFactor(x, z);
    if (snowZone > 0.001) {
      // 1. Softly sculpted snowy highland drifts gently rising above the meadow (+8.2m .. +11.4m)
      const snowDrifts =
        Math.sin(x * 0.045 - z * 0.036 + 0.8) * 1.15 +
        Math.cos(x * 0.092 + z * 0.074 - 0.4) * 0.45 +
        Math.sin(x * 0.022 + z * 0.026) * 0.85;
      const highlandY = 8.95 + snowDrifts;
      h = THREE.MathUtils.lerp(h, highlandY, snowZone * 0.86);

      // Keep the winding winter approach trail smoothly graded up from the fork into the lakeside overlook
      const trailDist = getDistanceToSnowTrail(x, z);
      if (trailDist < 12 && z < -70 && z > -202) {
        const trailMask = (1 - THREE.MathUtils.smoothstep(trailDist, 3.2, 12.0)) * snowZone;
        const trailProg = THREE.MathUtils.clamp((-70 - z) / 124, 0, 1);
        const trailTargetY = THREE.MathUtils.lerp(5.8, FROZEN_LAKE_ICE_Y + 0.72, trailProg);
        h = THREE.MathUtils.lerp(h, trailTargetY, trailMask * 0.78);
      }

      // 2. Carve the natural glacial basin & gentle snowy banks around the walkable Frozen Lake
      const fNormR = getFrozenLakeNormDist(x, z);
      if (fNormR < 2.1) {
        const basinPull = 1 - THREE.MathUtils.smoothstep(fNormR, 1.04, 2.02);
        const bankHeight =
          FROZEN_LAKE_ICE_Y +
          0.34 +
          Math.max(0, fNormR - 1.0) * 2.15 +
          Math.sin(x * 0.085 + z * 0.072) * 0.22;
        h = THREE.MathUtils.lerp(h, bankHeight, basinPull * 0.94);

        // Dip smoothly beneath FROZEN_LAKE_ICE_Y inside the lake shoreline so translucent ice shows real depth
        if (fNormR < 1.06) {
          const bedDepthT = 1 - THREE.MathUtils.smoothstep(fNormR, 0.14, 1.04);
          const lakeBedY = FROZEN_LAKE_ICE_Y - 2.65 * Math.pow(bedDepthT, 1.2);
          const innerBlend = 1 - THREE.MathUtils.smoothstep(fNormR, 0.74, 1.06);
          h = THREE.MathUtils.lerp(h, lakeBedY, innerBlend);
        }
      }

      // 3. Dramatic sheltered Snowy Alpine Ridges framing the far North, NE, and NW horizon behind the Frozen Lake
      const northRidge = THREE.MathUtils.smoothstep(-z, 272, 362);
      const eastRidge = THREE.MathUtils.smoothstep(x, 314, 374) * THREE.MathUtils.smoothstep(-z, 145, 225);
      const westShoulder =
        (1 - THREE.MathUtils.smoothstep(x, 162, 206)) * THREE.MathUtils.smoothstep(-z, 215, 295);
      const ridgeEnv = Math.max(northRidge, eastRidge * 0.88, westShoulder * 0.58);
      if (ridgeEnv > 0.001) {
        const crag =
          0.58 +
          0.26 * Math.sin(x * 0.036 - z * 0.029 + 1.1) +
          0.16 * Math.cos(x * 0.078 + z * 0.064 - 0.5);
        const ridgeHeight = 26.5 * Math.pow(ridgeEnv, 1.25) * crag;
        h += ridgeHeight * snowZone;
      }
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
