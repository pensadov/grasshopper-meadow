import * as THREE from 'three';

export type EnvironmentMode = 'basic' | 'realistic';

/**
 * Deterministic terrain elevation at world (x, z).
 * Returns 0 in 'basic' mode and gentle rolling meadow hills in 'realistic' mode.
 */
export function getTerrainHeight(x: number, z: number, envMode: EnvironmentMode): number {
  if (envMode === 'basic') return 0;

  // Subtle rolling undulations inside the active grasshopper play area (|x|, |z| <= 36)
  const gentleHills =
    Math.sin(x * 0.085 + 0.35) * Math.cos(z * 0.075 - 0.2) * 0.44 +
    Math.sin((x + z) * 0.048 + 0.7) * 0.32 +
    Math.cos(x * 0.18 - z * 0.15) * 0.11;

  // Gradually rise into broader surrounding meadow hillsides past the play boundary
  const r = Math.hypot(x, z);
  const outerBlend = THREE.MathUtils.smoothstep(r, 36, 108);
  const outerHills =
    (Math.sin(x * 0.045 + 1.1) * Math.cos(z * 0.042 - 0.6) * 2.4 +
      Math.cos(r * 0.075) * 1.15 +
      1.6) *
    outerBlend;

  return gentleHills + outerHills;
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
