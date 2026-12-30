import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getTerrainHeight,
  ALPINE_LAKE_WATER_Y,
  isInsideWaterfallPool,
  WATERFALL_POOL_WATER_Y,
  isInsideFrozenLake,
  FROZEN_LAKE_ICE_Y,
  getSnowFactor,
} from './terrainUtils';
import { mulberry32 } from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface MeadowWildlifeProps {
  timeOfDay: TimeOfDay;
  playerFocusRef: React.MutableRefObject<THREE.Vector3>;
  paused?: boolean;
}

const BUTTERFLY_COUNT = IS_MOBILE_DEVICE ? 7 : 14;
const BUTTERFLY_PATCH = 74;
const BUTTERFLY_HALF = BUTTERFLY_PATCH * 0.5;

const POLLEN_COUNT = IS_MOBILE_DEVICE ? 75 : 170;
const POLLEN_PATCH = 64;
const POLLEN_HALF = POLLEN_PATCH * 0.5;

const BIRD_COUNT = IS_MOBILE_DEVICE ? 4 : 7;

/**
 * Builds a single left or right butterfly wing (forewing + hindwing silhouette)
 * with subtle vertex color shading from wing root to outer edge.
 */
function createButterflyWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Start at thorax hinge (0, 0)
  shape.moveTo(0, 0.04);
  // Forewing upper sweep
  shape.bezierCurveTo(0.14 * side, 0.28, 0.38 * side, 0.25, 0.34 * side, 0.05);
  shape.bezierCurveTo(0.32 * side, -0.02, 0.21 * side, -0.04, 0.14 * side, -0.03);
  // Hindwing lower lobe
  shape.bezierCurveTo(0.24 * side, -0.1, 0.2 * side, -0.25, 0.08 * side, -0.23);
  shape.bezierCurveTo(0.02 * side, -0.21, 0, -0.11, 0, -0.05);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 5);
  // Lay wing flat in XZ plane (hinge along Z axis, wing extending along ±X)
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const dist = Math.hypot(pos.getX(i), pos.getZ(i));
    // Subtle darker trim near outer edge for natural monarch/swallowtail contrast
    const edgeShade = dist > 0.28 ? 0.62 : 0.92 + 0.12 * (1 - dist / 0.28);
    cols[i * 3] = edgeShade;
    cols[i * 3 + 1] = edgeShade;
    cols[i * 3 + 2] = edgeShade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek swept left or right gliding bird wing silhouette.
 */
function createBirdWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.14);
  shape.quadraticCurveTo(0.55 * side, 0.24, 1.35 * side, -0.08);
  shape.quadraticCurveTo(0.75 * side, -0.14, 0.32 * side, -0.05);
  shape.lineTo(0, -0.16);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 4);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const POLLEN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  attribute float aPhase;
  attribute float aScale;
  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mvPos.z);
    float twinkle = 0.48 + 0.52 * sin(uTime * 1.6 + aPhase);
    float distFade = 1.0 - smoothstep(26.0, 48.0, dist);
    vAlpha = twinkle * distFade;
    gl_PointSize = clamp((uSize * aScale * 68.0 * uPixelRatio) / dist, 1.5, 11.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const POLLEN_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlow;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    if (r > 0.5) discard;
    float soft = pow(1.0 - r * 2.0, 2.0);
    gl_FragColor = vec4(uColor, soft * vAlpha * uGlow);
  }
`;

export const MeadowWildlife: React.FC<MeadowWildlifeProps> = React.memo(
  ({ timeOfDay, playerFocusRef, paused = false }) => {
    const bLeftRef = useRef<THREE.InstancedMesh>(null);
    const bRightRef = useRef<THREE.InstancedMesh>(null);
    const birdLeftRef = useRef<THREE.InstancedMesh>(null);
    const birdRightRef = useRef<THREE.InstancedMesh>(null);

    const resources = useMemo(() => {
      const bLeftGeo = createButterflyWingGeometry(-1);
      const bRightGeo = createButterflyWingGeometry(1);
      const bMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.02,
        side: THREE.DoubleSide,
        envMapIntensity: 0,
      });

      const birdLeftGeo = createBirdWingGeometry(-1);
      const birdRightGeo = createBirdWingGeometry(1);
      const birdMat = new THREE.MeshBasicMaterial({
        color: '#2c3a4d',
        side: THREE.DoubleSide,
        fog: true,
      });

      const rng = mulberry32(551923);
      const positions = new Float32Array(POLLEN_COUNT * 3);
      const phases = new Float32Array(POLLEN_COUNT);
      const scales = new Float32Array(POLLEN_COUNT);
      const speeds = new Float32Array(POLLEN_COUNT);
      const baseHeights = new Float32Array(POLLEN_COUNT);

      for (let i = 0; i < POLLEN_COUNT; i++) {
        positions[i * 3] = (rng() - 0.5) * POLLEN_PATCH;
        positions[i * 3 + 1] = 0.5 + rng() * 5.2;
        positions[i * 3 + 2] = (rng() - 0.5) * POLLEN_PATCH;
        phases[i] = rng() * Math.PI * 2;
        scales[i] = 0.65 + rng() * 0.9;
        speeds[i] = 0.25 + rng() * 0.45;
        baseHeights[i] = 0.45 + rng() * 5.2;
      }

      const pollenGeo = new THREE.BufferGeometry();
      pollenGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      pollenGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      pollenGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

      const initialPreset = TIME_OF_DAY_PRESETS[timeOfDay];
      const pollenUniforms = {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(initialPreset.pollenColor) },
        uSize: { value: initialPreset.pollenSize },
        uGlow: { value: initialPreset.pollenGlow },
        uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1 },
      };

      const pollenMat = new THREE.ShaderMaterial({
        uniforms: pollenUniforms,
        vertexShader: POLLEN_VERTEX_SHADER,
        fragmentShader: POLLEN_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      return {
        bLeftGeo,
        bRightGeo,
        bMat,
        birdLeftGeo,
        birdRightGeo,
        birdMat,
        pollenGeo,
        pollenMat,
        pollenUniforms,
        pollenMeta: { phases, speeds, baseHeights },
        dispose: () => {
          bLeftGeo.dispose();
          bRightGeo.dispose();
          bMat.dispose();
          birdLeftGeo.dispose();
          birdRightGeo.dispose();
          birdMat.dispose();
          pollenGeo.dispose();
          pollenMat.dispose();
        },
      };
    }, []);

    useEffect(() => {
      return () => {
        resources.dispose();
      };
    }, [resources]);

    const pollenTarget = useMemo(() => {
      const p = TIME_OF_DAY_PRESETS[timeOfDay];
      return {
        color: new THREE.Color(p.pollenColor),
        size: p.pollenSize,
        glow: p.pollenGlow,
      };
    }, [timeOfDay]);

    // Deterministic butterfly & bird flight states
    const butterflies = useMemo(() => {
      const rng = mulberry32(202612);
      const palettes = [
        '#fb923c', // Monarch orange
        '#facc15', // Swallowtail yellow
        '#f8fafc', // Cabbage white
        '#60a5fa', // Common blue
        '#fde047', // Sulphur yellow
        '#fb7185', // Meadow fritillary rose-orange
      ];
      return Array.from({ length: BUTTERFLY_COUNT }, (_, i) => ({
        anchorX: (rng() - 0.5) * BUTTERFLY_PATCH,
        anchorZ: (rng() - 0.5) * BUTTERFLY_PATCH,
        orbitRx: 2.5 + rng() * 4.5,
        orbitRz: 2.5 + rng() * 4.5,
        height: 0.75 + rng() * 2.15,
        speed: 0.38 + rng() * 0.35,
        phase: rng() * Math.PI * 2,
        flapSpeed: 11.5 + rng() * 5.0,
        scale: 0.75 + rng() * 0.45,
        color: palettes[i % palettes.length],
      }));
    }, []);

    const birds = useMemo(() => {
      const rng = mulberry32(773311);
      return Array.from({ length: BIRD_COUNT }, (_, i) => ({
        radius: 52 + rng() * 95,
        centerOffsetX: (rng() - 0.5) * 70,
        centerOffsetZ: (rng() - 0.5) * 70,
        altitude: 28 + rng() * 26,
        speed: (0.065 + rng() * 0.045) * (i % 2 === 0 ? 1 : -1),
        phase: rng() * Math.PI * 2,
        flapPhase: rng() * Math.PI * 2,
        scale: 0.75 + rng() * 0.45,
      }));
    }, []);

    // Apply butterfly species colors once
    useEffect(() => {
      const c = new THREE.Color();
      if (bLeftRef.current && bRightRef.current) {
        for (let i = 0; i < butterflies.length; i++) {
          c.set(butterflies[i].color);
          bLeftRef.current.setColorAt(i, c);
          bRightRef.current.setColorAt(i, c);
        }
        if (bLeftRef.current.instanceColor) bLeftRef.current.instanceColor.needsUpdate = true;
        if (bRightRef.current.instanceColor) bRightRef.current.instanceColor.needsUpdate = true;
      }
    }, [butterflies]);

    // Zero-GC scratch transforms
    const scratch = useMemo(
      () => ({
        mat: new THREE.Matrix4(),
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        wingQuat: new THREE.Quaternion(),
        scl: new THREE.Vector3(),
        euler: new THREE.Euler(),
        wingEuler: new THREE.Euler(),
      }),
      []
    );

    useFrame((state, delta) => {
      if (paused) return;
      const dt = Math.min(delta, 0.1);
      const t = state.clock.getElapsedTime();
      const fx = playerFocusRef.current.x;
      const fz = playerFocusRef.current.z;
      const { mat, pos, quat, wingQuat, scl, euler, wingEuler } = scratch;

      // 1. Update Butterflies (wrap anchors toroidally around player)
      if (bLeftRef.current && bRightRef.current) {
        for (let i = 0; i < butterflies.length; i++) {
          const b = butterflies[i];
          if (b.anchorX - fx > BUTTERFLY_HALF) b.anchorX -= BUTTERFLY_PATCH;
          else if (b.anchorX - fx < -BUTTERFLY_HALF) b.anchorX += BUTTERFLY_PATCH;
          if (b.anchorZ - fz > BUTTERFLY_HALF) b.anchorZ -= BUTTERFLY_PATCH;
          else if (b.anchorZ - fz < -BUTTERFLY_HALF) b.anchorZ += BUTTERFLY_PATCH;

          const a = t * b.speed + b.phase;
          const x = b.anchorX + Math.sin(a) * b.orbitRx;
          const z = b.anchorZ + Math.sin(a * 0.7 + 1.1) * Math.cos(a * 0.5) * b.orbitRz;
          const vx = Math.cos(a) * b.orbitRx * b.speed;
          const vz =
            (Math.cos(a * 0.7 + 1.1) * 0.7 * Math.cos(a * 0.5) -
              Math.sin(a * 0.7 + 1.1) * Math.sin(a * 0.5) * 0.5) *
            b.orbitRz *
            b.speed;

          const wfFloor = isInsideWaterfallPool(x, z, 2.5) ? WATERFALL_POOL_WATER_Y + 0.65 : -99;
          const iceFloor = isInsideFrozenLake(x, z, 2.5) ? FROZEN_LAKE_ICE_Y + 0.55 : -99;
          const groundY = Math.max(getTerrainHeight(x, z), ALPINE_LAKE_WATER_Y + 0.5, wfFloor, iceFloor);
          const bob = Math.sin(t * 2.4 + b.phase) * 0.35 + Math.sin(t * 5.2 + b.phase) * 0.08;
          const y = groundY + b.height + bob;
          const heading = Math.atan2(vx, vz);

          // Fluttering flap with brief glides
          const glideWave = Math.sin(t * 0.9 + b.phase);
          const flapAmp = glideWave > 0.65 ? 0.25 : 0.92;
          const flap = Math.sin(t * b.flapSpeed + b.phase) * flapAmp + 0.15;

          const snowHide = 1 - THREE.MathUtils.smoothstep(getSnowFactor(x, z), 0.38, 0.72);
          const sFinal = b.scale * snowHide;
          pos.set(x, y, z);
          euler.set(0.12, heading, 0);
          quat.setFromEuler(euler);
          scl.set(sFinal, sFinal, sFinal);

          // Left wing
          wingEuler.set(0, 0, -flap);
          wingQuat.setFromEuler(wingEuler).premultiply(quat);
          mat.compose(pos, wingQuat, scl);
          bLeftRef.current.setMatrixAt(i, mat);

          // Right wing
          wingEuler.set(0, 0, flap);
          wingQuat.setFromEuler(wingEuler).premultiply(quat);
          mat.compose(pos, wingQuat, scl);
          bRightRef.current.setMatrixAt(i, mat);
        }
        bLeftRef.current.instanceMatrix.needsUpdate = true;
        bRightRef.current.instanceMatrix.needsUpdate = true;
      }

      // 2. Update Floating Sunlit Pollen / Twilight Fireflies
      const u = resources.pollenUniforms;
      const blend = 1 - Math.exp(-3.2 * dt);
      u.uTime.value = t;
      u.uColor.value.lerp(pollenTarget.color, blend);
      u.uSize.value = THREE.MathUtils.lerp(u.uSize.value, pollenTarget.size, blend);
      u.uGlow.value = THREE.MathUtils.lerp(u.uGlow.value, pollenTarget.glow, blend);

      const pAttr = resources.pollenGeo.attributes.position as THREE.BufferAttribute;
      const pArr = pAttr.array as Float32Array;
      const { phases, speeds, baseHeights } = resources.pollenMeta;

      for (let i = 0; i < POLLEN_COUNT; i++) {
        const idx = i * 3;
        let x = pArr[idx] + speeds[i] * dt + Math.sin(t * 0.55 + phases[i]) * 0.18 * dt;
        let z = pArr[idx + 2] + speeds[i] * 0.35 * dt + Math.cos(t * 0.45 + phases[i]) * 0.15 * dt;

        if (x - fx > POLLEN_HALF) x -= POLLEN_PATCH;
        else if (x - fx < -POLLEN_HALF) x += POLLEN_PATCH;
        if (z - fz > POLLEN_HALF) z -= POLLEN_PATCH;
        else if (z - fz < -POLLEN_HALF) z += POLLEN_PATCH;

        const wfFloor = isInsideWaterfallPool(x, z, 2.5) ? WATERFALL_POOL_WATER_Y + 0.55 : -99;
        const iceFloor = isInsideFrozenLake(x, z, 2.5) ? FROZEN_LAKE_ICE_Y + 0.45 : -99;
        const gY = Math.max(getTerrainHeight(x, z), ALPINE_LAKE_WATER_Y + 0.5, wfFloor, iceFloor);
        const y = gY + baseHeights[i] + Math.sin(t * 0.9 + phases[i]) * 0.45;
        pArr[idx] = x;
        pArr[idx + 1] = y;
        pArr[idx + 2] = z;
      }
      pAttr.needsUpdate = true;

      // 3. Update Distant Gliding Meadow Birds
      if (birdLeftRef.current && birdRightRef.current) {
        for (let i = 0; i < birds.length; i++) {
          const bird = birds[i];
          const ang = t * bird.speed + bird.phase;
          const cx = fx + bird.centerOffsetX;
          const cz = fz + bird.centerOffsetZ;
          const x = cx + Math.cos(ang) * bird.radius;
          const z = cz + Math.sin(ang) * bird.radius;
          const y = bird.altitude + Math.sin(t * 0.4 + bird.phase) * 2.5;

          const vx = -Math.sin(ang) * bird.radius * bird.speed;
          const vz = Math.cos(ang) * bird.radius * bird.speed;
          const heading = Math.atan2(vx, vz);
          const bank = bird.speed > 0 ? -0.18 : 0.18;

          // Lazy flap-and-glide cycle (mostly soaring with occasional slow wingbeats)
          const cycle = Math.sin(t * 0.55 + bird.flapPhase);
          const flap = cycle > 0.35 ? Math.sin(t * 5.2 + bird.flapPhase) * 0.48 : 0.14;

          pos.set(x, y, z);
          euler.set(0, heading, bank);
          quat.setFromEuler(euler);
          scl.set(bird.scale, bird.scale, bird.scale);

          wingEuler.set(0, 0, -flap);
          wingQuat.setFromEuler(wingEuler).premultiply(quat);
          mat.compose(pos, wingQuat, scl);
          birdLeftRef.current.setMatrixAt(i, mat);

          wingEuler.set(0, 0, flap);
          wingQuat.setFromEuler(wingEuler).premultiply(quat);
          mat.compose(pos, wingQuat, scl);
          birdRightRef.current.setMatrixAt(i, mat);
        }
        birdLeftRef.current.instanceMatrix.needsUpdate = true;
        birdRightRef.current.instanceMatrix.needsUpdate = true;
      }
    });

    if (paused) return null;

    return (
      <group>
        {/* Fluttering Butterflies */}
        <instancedMesh
          ref={bLeftRef}
          args={[resources.bLeftGeo, resources.bMat, BUTTERFLY_COUNT]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={bRightRef}
          args={[resources.bRightGeo, resources.bMat, BUTTERFLY_COUNT]}
          frustumCulled={false}
        />

        {/* Floating Sunlit Pollen Motes / Twilight Fireflies */}
        <points geometry={resources.pollenGeo} material={resources.pollenMat} frustumCulled={false} />

        {/* Distant Soaring Meadow Birds */}
        <instancedMesh
          ref={birdLeftRef}
          args={[resources.birdLeftGeo, resources.birdMat, BIRD_COUNT]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={birdRightRef}
          args={[resources.birdRightGeo, resources.birdMat, BIRD_COUNT]}
          frustumCulled={false}
        />
      </group>
    );
  }
);
