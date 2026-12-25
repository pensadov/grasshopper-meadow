import * as THREE from 'three';

export type EnvironmentMode = 'basic' | 'realistic';

export const WORLD_WALK_BOUND = 260;
export const WORLD_TERRAIN_SIZE = 760;

export const POND_CENTER = { x: -72, z: -92 };
export const POND_WATER_Y = 0.65;
export const POND_BASE_RADIUS = 18.5;

export interface LandmarkPoint {
  id: 'clearing' | 'pond' | 'ridge' | 'eastRise';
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
];

// Winding countryside dirt footpath running from the East Rise, past the Clearing edge,
// down to the Valley Pond overlook, and up over the West Ridge
export const FOOTPATH_CONTROL_POINTS: [number, number][] = [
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

// Pre-sampled dense polyline for fast O(N) footpath distance queries (trees, grasshoppers)
const FOOTPATH_SAMPLES: [number, number][] = (() => {
  const curve = new THREE.CatmullRomCurve3(
    FOOTPATH_CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'catmullrom',
    0.5
  );
  const pts = curve.getSpacedPoints(180);
  return pts.map((p) => [p.x, p.z] as [number, number]);
})();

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
 * Deterministic terrain elevation at world (x, z).
 * Returns 0 in 'basic' mode and expansive rolling meadow hills and valleys in 'realistic' mode,
 * including a gentle sculpted basin for the Valley Pond.
 */
export function getTerrainHeight(x: number, z: number, envMode: EnvironmentMode): number {
  if (envMode === 'basic') return 0;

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

  // Gentle distant rim rise near the far world horizon so you never see a sharp drop-off
  const rimBlend = THREE.MathUtils.smoothstep(r, 245, 365);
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

  return h;
}

/**
 * Computes approximate unit surface normal for terrain slope alignment.
 */
export function getTerrainNormal(
  x: number,
  z: number,
  envMode: EnvironmentMode,
  target = new THREE.Vector3()
): THREE.Vector3 {
  if (envMode === 'basic') {
    return target.set(0, 1, 0);
  }
  const eps = 0.25;
  const hL = getTerrainHeight(x - eps, z, envMode);
  const hR = getTerrainHeight(x + eps, z, envMode);
  const hD = getTerrainHeight(x, z - eps, envMode);
  const hU = getTerrainHeight(x, z + eps, envMode);

  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}
