import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './meadowRealisticAssets';
import { IS_MOBILE_DEVICE } from '../utils/device';
import { TimeOfDay, TIME_OF_DAY_PRESETS } from '../utils/atmosphere';

interface MeadowSkyProps {
  paused?: boolean;
  sunDirection?: [number, number, number];
  timeOfDay?: TimeOfDay;
}

const CLOUD_COUNT = IS_MOBILE_DEVICE ? 20 : 38;
const CLOUD_WRAP_SPAN = 860;
const CLOUD_HALF_SPAN = CLOUD_WRAP_SPAN * 0.5;

/**
 * Builds a single natural multi-puff cumulus cloud cluster with sunlit cream tops
 * and cool sky-blue shaded undersides baked into vertex colors.
 */
function createCumulusClusterGeometry(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];

  const puffCount = 7 + Math.floor(rng() * 4);
  const topCol = new THREE.Color('#ffffff');
  const midCol = new THREE.Color('#f4f8fd');
  const underCol = new THREE.Color('#bfd6ee');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < puffCount; i++) {
    const isCore = i < 2;
    const radius = isCore ? 4.6 + rng() * 2.0 : 2.6 + rng() * 2.8;
    // Indexed SphereGeometry gives silky-smooth interpolated normals (unlike non-indexed IcosahedronGeometry)
    const widthSegs = IS_MOBILE_DEVICE ? 14 : 18;
    const heightSegs = IS_MOBILE_DEVICE ? 10 : 12;
    const puff = new THREE.SphereGeometry(radius, widthSegs, heightSegs);

    const spreadX = isCore ? (rng() - 0.5) * 4.5 : (rng() - 0.5) * 14.5;
    const spreadZ = isCore ? (rng() - 0.5) * 3.5 : (rng() - 0.5) * 9.5;
    const puffY = isCore ? 1.2 + rng() * 1.4 : -0.4 + rng() * 2.4;

    const scaleX = 1.15 + rng() * 0.45;
    const scaleY = 0.58 + rng() * 0.28;
    const scaleZ = 0.95 + rng() * 0.4;

    const pos = puff.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      let vx = pos.getX(v) * scaleX;
      let vy = pos.getY(v) * scaleY;
      let vz = pos.getZ(v) * scaleZ;

      // Slightly flatten cloud bottoms for realistic cumulus condensation bases
      if (vy < 0) vy *= 0.65;

      // Gentle billowing surface undulation without sharp polygon creases
      const bump =
        1 +
        0.055 * Math.sin(vx * 0.45 + seed) * Math.cos(vz * 0.45 - i) +
        0.035 * Math.sin((vx + vy + vz) * 0.65 + i * 1.7);
      vx *= bump;
      vy *= bump;
      vz *= bump;

      pos.setXYZ(v, vx + spreadX, vy + puffY, vz + spreadZ);
    }

    puff.computeVertexNormals();
    parts.push(puff);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();

  // Compute global vertical gradient & sunward highlight across the whole cloud cluster
  const mPos = merged.attributes.position;
  const mNorm = merged.attributes.normal;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < mPos.count; i++) {
    const y = mPos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(0.01, maxY - minY);
  const sunDir = new THREE.Vector3(32, 22, 18).normalize();
  const cols = new Float32Array(mPos.count * 3);

  for (let i = 0; i < mPos.count; i++) {
    const h = THREE.MathUtils.clamp((mPos.getY(i) - minY) / spanY, 0, 1);
    const nx = mNorm.getX(i);
    const ny = mNorm.getY(i);
    const nz = mNorm.getZ(i);
    const sunDot = THREE.MathUtils.clamp(nx * sunDir.x + ny * sunDir.y + nz * sunDir.z, -1, 1);
    const lit = THREE.MathUtils.clamp(h * 0.72 + (sunDot * 0.5 + 0.5) * 0.36, 0, 1);

    if (lit < 0.45) {
      tmpCol.lerpColors(underCol, midCol, lit / 0.45);
    } else {
      tmpCol.lerpColors(midCol, topCol, (lit - 0.45) / 0.55);
    }
    cols[i * 3] = tmpCol.r;
    cols[i * 3 + 1] = tmpCol.g;
    cols[i * 3 + 2] = tmpCol.b;
  }

  merged.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return merged;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;
  void main() {
    // Unit-radius sphere geometry keeps position in [-1, 1] so interpolation never overflows FP16 on mobile GPUs
    vLocalDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform vec3 uZenithCol;
  uniform vec3 uMidSkyCol;
  uniform vec3 uHorizonCol;
  uniform vec3 uBelowHorizonCol;
  uniform vec3 uSunHazeCol;
  uniform vec3 uSunDiscCol;
  uniform vec3 uCloudLitCol;
  uniform vec3 uCloudShadowCol;
  uniform float uStarsAlpha;
  varying vec3 vLocalDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    // Quintic C2 Hermite curve for ultra-smooth cloud gradients without grid ridges
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = rot * p * 2.03 + vec2(13.7, 7.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vLocalDir);
    float elev = clamp(dir.y, 0.0, 1.0);

    vec3 sky = mix(uHorizonCol, uMidSkyCol, smoothstep(0.0, 0.30, elev));
    sky = mix(sky, uZenithCol, smoothstep(0.22, 0.88, elev));
    if (dir.y < 0.0) {
      sky = mix(uHorizonCol, uBelowHorizonCol, smoothstep(0.0, -0.18, dir.y));
    }

    // Warm atmospheric glow around the sun + crisp solar disc
    vec3 sunDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sunDir), 0.0001);
    float warmHaze = pow(sunDot, 4.5) * (1.0 - smoothstep(0.08, 0.72, elev));
    sky += uSunHazeCol * (0.28 * warmHaze);
    float sunHalo = pow(sunDot, 56.0) * 0.52;
    float sunDisc = smoothstep(0.9985, 0.9996, sunDot) * 1.15;
    sky += uSunDiscCol * (sunHalo + sunDisc);

    // Crisp circular pinpoint twinkling stars at golden hour / dusk
    if (uStarsAlpha > 0.01 && dir.y > 0.16) {
      vec2 starCoord = (dir.xz / (dir.y + 0.34)) * 72.0;
      vec2 starCell = floor(starCoord);
      vec2 starUv = fract(starCoord);
      float sRand = hash21(starCell);
      if (sRand > 0.968) {
        vec2 starCenter = vec2(
          0.22 + 0.56 * hash21(starCell + 19.1),
          0.22 + 0.56 * hash21(starCell + 47.7)
        );
        float distToStar = length(starUv - starCenter);
        float starRadius = mix(0.055, 0.115, hash21(starCell + 83.4));
        float starDot = smoothstep(starRadius, starRadius * 0.15, distToStar);
        float twinkle = 0.68 + 0.32 * sin(uTime * 2.2 + sRand * 120.0);
        float starElev = smoothstep(0.16, 0.48, dir.y);
        sky += vec3(0.95, 0.97, 1.0) * (uStarsAlpha * starElev * twinkle * starDot * 0.9);
      }
    }

    // Soft high-altitude wispy clouds & distant cumulus deck projected onto upper sky plane
    if (dir.y > 0.01) {
      vec2 skyUV = dir.xz / (dir.y + 0.14);
      float tWrap = mod(uTime, 10000.0);
      vec2 windShift = vec2(tWrap * 0.008, tWrap * 0.003);

      float bigDeck = fbm(skyUV * 0.48 + windShift);
      float wispy = fbm(skyUV * 1.25 + windShift * 1.45 + vec2(4.2, -2.6));
      float cloudMask = smoothstep(0.41, 0.72, bigDeck * 0.70 + wispy * 0.38);

      // Fade clouds gently right at the horizon so they blend seamlessly into atmospheric haze
      float horizonFade = smoothstep(0.012, 0.12, dir.y);
      cloudMask *= horizonFade * 0.88;

      vec3 cloudLit = mix(uCloudLitCol, uSunDiscCol, 0.15 + 0.4 * pow(sunDot, 3.0));
      vec3 cloudCol = mix(uCloudShadowCol, cloudLit, smoothstep(0.28, 0.75, wispy + sunDot * 0.25));
      sky = mix(sky, cloudCol, cloudMask);
    }

    // Subtle 8-bit dither to eliminate sky gradient color banding on mobile and desktop panels
    float dither = (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(sky + dither, 1.0);
  }
`;

export const MeadowSky: React.FC<MeadowSkyProps> = React.memo(
  ({ paused = false, sunDirection, timeOfDay = 'golden' }) => {
    const { camera } = useThree();
    const skyDomeRef = useRef<THREE.Mesh>(null);
    const cloudVariantRefs = useRef<(THREE.InstancedMesh | null)[]>([null, null, null]);

    const skyResources = useMemo(() => {
      const initial = TIME_OF_DAY_PRESETS[timeOfDay];
      const initSun = sunDirection ?? initial.sunDirection;
      // Unit sphere scaled to 620 on the mesh so vertex positions stay in [-1, 1] for FP16 safety
      const domeGeo = new THREE.SphereGeometry(1, 48, 32);
      const uniforms = {
        uSunDir: { value: new THREE.Vector3(initSun[0], initSun[1], initSun[2]).normalize() },
        uTime: { value: 0 },
        uZenithCol: { value: new THREE.Color(initial.skyZenith) },
        uMidSkyCol: { value: new THREE.Color(initial.skyMid) },
        uHorizonCol: { value: new THREE.Color(initial.skyHorizon) },
        uBelowHorizonCol: { value: new THREE.Color(initial.skyBelowHorizon) },
        uSunHazeCol: { value: new THREE.Color(initial.skySunHaze) },
        uSunDiscCol: { value: new THREE.Color(initial.skySunDisc) },
        uCloudLitCol: { value: new THREE.Color(initial.cloudLit) },
        uCloudShadowCol: { value: new THREE.Color(initial.cloudShadow) },
        uStarsAlpha: { value: initial.starsAlpha },
      };
      const domeMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        precision: 'highp',
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });

      const cloudGeos = [
        createCumulusClusterGeometry(701),
        createCumulusClusterGeometry(919),
        createCumulusClusterGeometry(1217),
      ];

      const cloudMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(initial.cloudMeshTint),
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: true,
        fog: false,
      });

      return { domeGeo, domeMat, uniforms, cloudGeos, cloudMat };
    }, []);

    const targetPalette = useMemo(() => {
      const preset = TIME_OF_DAY_PRESETS[timeOfDay];
      const dir = sunDirection ?? preset.sunDirection;
      return {
        sunDir: new THREE.Vector3(dir[0], dir[1], dir[2]).normalize(),
        zenith: new THREE.Color(preset.skyZenith),
        mid: new THREE.Color(preset.skyMid),
        horizon: new THREE.Color(preset.skyHorizon),
        belowHorizon: new THREE.Color(preset.skyBelowHorizon),
        sunHaze: new THREE.Color(preset.skySunHaze),
        sunDisc: new THREE.Color(preset.skySunDisc),
        cloudLit: new THREE.Color(preset.cloudLit),
        cloudShadow: new THREE.Color(preset.cloudShadow),
        cloudMeshTint: new THREE.Color(preset.cloudMeshTint),
        starsAlpha: preset.starsAlpha,
      };
    }, [timeOfDay, sunDirection]);

    // Dispose GPU resources on unmount
    useEffect(() => {
      return () => {
        skyResources.domeGeo.dispose();
        skyResources.domeMat.dispose();
        skyResources.cloudGeos.forEach((g) => g.dispose());
        skyResources.cloudMat.dispose();
      };
    }, [skyResources]);

    // Deterministic drifting cumulus cloud layout split across 3 geometry variants
    const cloudInstances = useMemo(() => {
      const rng = mulberry32(88421);
      const buckets: {
        x: number;
        y: number;
        z: number;
        rotY: number;
        sx: number;
        sy: number;
        sz: number;
        speed: number;
      }[][] = [[], [], []];

      for (let i = 0; i < CLOUD_COUNT; i++) {
        const variant = i % 3;
        const angle = (i / CLOUD_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.42;
        const dist = 110 + Math.sqrt((i + 0.45) / CLOUD_COUNT) * (CLOUD_HALF_SPAN - 135);
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        const y = 36 + rng() * 38;
        const baseScale = 1.9 + rng() * 1.9;
        buckets[variant].push({
          x,
          y,
          z,
          rotY: rng() * Math.PI * 2,
          sx: baseScale * (1.1 + rng() * 0.45),
          sy: baseScale * (0.68 + rng() * 0.28),
          sz: baseScale * (0.95 + rng() * 0.4),
          speed: 0.9 + rng() * 0.85,
        });
      }
      return buckets;
    }, []);

    const scratch = useMemo(
      () => ({
        matrix: new THREE.Matrix4(),
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        euler: new THREE.Euler(),
        scl: new THREE.Vector3(),
      }),
      []
    );

    useFrame((state, delta) => {
      if (paused) return;
      const dt = Math.min(delta, 0.1);
      const u = skyResources.uniforms;
      u.uTime.value = state.clock.getElapsedTime();

      // Smoothly transition sky palette, sun angle, stars, and 3D cloud tint
      const blend = 1 - Math.exp(-3.2 * dt);
      u.uSunDir.value.lerp(targetPalette.sunDir, blend).normalize();
      u.uZenithCol.value.lerp(targetPalette.zenith, blend);
      u.uMidSkyCol.value.lerp(targetPalette.mid, blend);
      u.uHorizonCol.value.lerp(targetPalette.horizon, blend);
      u.uBelowHorizonCol.value.lerp(targetPalette.belowHorizon, blend);
      u.uSunHazeCol.value.lerp(targetPalette.sunHaze, blend);
      u.uSunDiscCol.value.lerp(targetPalette.sunDisc, blend);
      u.uCloudLitCol.value.lerp(targetPalette.cloudLit, blend);
      u.uCloudShadowCol.value.lerp(targetPalette.cloudShadow, blend);
      u.uStarsAlpha.value = THREE.MathUtils.lerp(u.uStarsAlpha.value, targetPalette.starsAlpha, blend);
      skyResources.cloudMat.color.lerp(targetPalette.cloudMeshTint, blend);

      // Keep sky dome centered on camera so you can walk endlessly without nearing the dome wall
      if (skyDomeRef.current) {
        skyDomeRef.current.position.copy(camera.position);
      }

      const cx = camera.position.x;
      const cz = camera.position.z;
      const { matrix, pos, quat, euler, scl } = scratch;

      for (let v = 0; v < 3; v++) {
        const mesh = cloudVariantRefs.current[v];
        if (!mesh) continue;
        const list = cloudInstances[v];
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          c.x += c.speed * dt;
          c.z += c.speed * 0.25 * dt;

          // Wrap clouds smoothly around camera position
          let dx = c.x - cx;
          if (dx > CLOUD_HALF_SPAN) c.x -= CLOUD_WRAP_SPAN;
          else if (dx < -CLOUD_HALF_SPAN) c.x += CLOUD_WRAP_SPAN;

          let dz = c.z - cz;
          if (dz > CLOUD_HALF_SPAN) c.z -= CLOUD_WRAP_SPAN;
          else if (dz < -CLOUD_HALF_SPAN) c.z += CLOUD_WRAP_SPAN;

          dx = c.x - cx;
          dz = c.z - cz;
          const dist = Math.hypot(dx, dz);
          // Smoothly scale clouds down near the outer rim so wrapping is completely invisible
          const edgeFade = 1 - THREE.MathUtils.smoothstep(dist, CLOUD_HALF_SPAN * 0.72, CLOUD_HALF_SPAN * 0.98);

          pos.set(c.x, c.y, c.z);
          euler.set(0, c.rotY, 0);
          quat.setFromEuler(euler);
          scl.set(c.sx * edgeFade, c.sy * edgeFade, c.sz * edgeFade);
          matrix.compose(pos, quat, scl);
          mesh.setMatrixAt(i, matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    });

    if (paused) return null;

    return (
      <group>
        {/* Atmospheric Sky Dome with Sun Glow & Wispy Cloud Deck */}
        <mesh
          ref={skyDomeRef}
          geometry={skyResources.domeGeo}
          material={skyResources.domeMat}
          scale={620}
          renderOrder={-10}
          frustumCulled={false}
        />

        {/* 3D Drifting Fluffy Cumulus Cloud Clusters */}
        {cloudInstances.map((bucket, idx) => (
          <instancedMesh
            key={idx}
            ref={(el) => {
              cloudVariantRefs.current[idx] = el;
            }}
            args={[skyResources.cloudGeos[idx], skyResources.cloudMat, bucket.length]}
            frustumCulled={false}
          />
        ))}
      </group>
    );
  }
);
