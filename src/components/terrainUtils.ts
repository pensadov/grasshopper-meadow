import * as THREE from 'three';

export type EnvironmentMode = 'basic' | 'realistic';

export const WORLD_WALK_BOUND = 260;
export const WORLD_TERRAIN_SIZE = 760;

/**
 * Deterministic terrain elevation at world (x, z).
 * Returns 0 in 'basic' mode and expansive rolling meadow hills and valleys in 'realistic' mode.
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

  return gentleHills + broadHills * hillBlend + rimRise;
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
