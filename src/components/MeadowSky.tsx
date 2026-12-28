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
const STAR_COUNT = IS_MOBILE_DEVICE ? 110 : 180;

/**
 * Generates a seamless 256x256 tileable cloud noise DataTexture on the CPU:
 * - R: broad smooth FBM cloud deck
 * - G: finer wispy cloud detail
 * - B: subtle uniform dither noise (prevents 8-bit gradient banding)
 * Uses hardware bilinear filtering (LinearFilter, no mipmaps) so the sky fragment
 * shader needs zero procedural hash/floor/fract math on mobile Mali GPUs.
 */
function createSeamlessCloudTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rng = mulberry32(91371);

  const samplePeriodicFbm = (
    octaves: { freq: number; weight: number }[]
  ): Float32Array => {
    const grids = octaves.map(({ freq }) => {
      const g = new Float32Array(freq * freq);
      for (let i = 0; i < g.length; i++) g[i] = rng();
      return g;
    });

    const out = new Float32Array(size * size);
    const totalWeight = octaves.reduce((acc, o) => acc + o.weight, 0);

    for (let y = 0; y < size; y++) {
      const ny = y / size;
      for (let x = 0; x < size; x++) {
        const nx = x / size;
        let sum = 0;
        for (let o = 0; o < octaves.length; o++) {
          const { freq, weight } = octaves[o];
          const grid = grids[o];
          const fx = nx * freq;
          const fy = ny * freq;
          const ix0 = Math.floor(fx) % freq;
          const iy0 = Math.floor(fy) % freq;
          const ix1 = (ix0 + 1) % freq;
          const iy1 = (iy0 + 1) % freq;
          const tx = fx - Math.floor(fx);
          const ty = fy - Math.floor(fy);
          // Quintic C2 smoothstep for ridge-free seamless clouds
          const ux = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
          const uy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);

          const v00 = grid[iy0 * freq + ix0];
          const v10 = grid[iy0 * freq + ix1];
          const v01 = grid[iy1 * freq + ix0];
          const v11 = grid[iy1 * freq + ix1];
          const a = v00 + (v10 - v00) * ux;
          const b = v01 + (v11 - v01) * ux;
          sum += (a + (b - a) * uy) * weight;
        }
        out[y * size + x] = sum / totalWeight;
      }
    }
    return out;
  };

  const broad = samplePeriodicFbm([
    { freq: 3, weight: 0.5 },
    { freq: 6, weight: 0.28 },
    { freq: 12, weight: 0.14 },
    { freq: 24, weight: 0.08 },
  ]);
  const wispy = samplePeriodicFbm([
    { freq: 5, weight: 0.44 },
    { freq: 10, weight: 0.28 },
    { freq: 20, weight: 0.18 },
    { freq: 40, weight: 0.1 },
  ]);

  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    data[o] = Math.round(THREE.MathUtils.clamp(broad[i], 0, 1) * 255);
    data[o + 1] = Math.round(THREE.MathUtils.clamp(wispy[i], 0, 1) * 255);
    data[o + 2] = Math.round(rng() * 255);
    data[o + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single clip-space full-screen triangle covering NDC [-1, 1] x [-1, 1] with ZERO
 * internal triangle seams inside the viewport.
 */
function createFullScreenTriangleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    -1, -1, 0,
     3, -1, 0,
    -1,  3, 0,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  return geo;
}

/**
 * Builds a single natural multi-puff cumulus cloud cluster with sunlit cream tops
 * and cool sky-blue shaded undersides baked into smooth indexed vertex colors.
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

      if (vy < 0) vy *= 0.65;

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
  uniform mat4 uInvProj;
  uniform mat3 uCamRot;
  varying vec3 vRayDir;

  void main() {
    // Unproject NDC clip-space triangle corners onto the view-space z = -1 plane
    vec4 viewPos = uInvProj * vec4(position.xy, 1.0, 1.0);
    vec3 viewDir = viewPos.xyz / max(abs(viewPos.z), 0.0001);
    vRayDir = uCamRot * viewDir;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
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
  uniform sampler2D uCloudTex;
  varying vec3 vRayDir;

  void main() {
    vec3 dir = normalize(vRayDir);
    float elev = clamp(dir.y, 0.0, 1.0);

    vec3 sky = mix(uHorizonCol, uMidSkyCol, smoothstep(0.0, 0.30, elev));
    sky = mix(sky, uZenithCol, smoothstep(0.22, 0.88, elev));
    if (dir.y < 0.0) {
      sky = mix(uHorizonCol, uBelowHorizonCol, smoothstep(0.0, -0.18, dir.y));
    }

    // Pure-multiplication atmospheric sun glow & disc (zero pow() calls for mobile GPU stability)
    vec3 sunDir = normalize(uSunDir);
    float s1 = max(dot(dir, sunDir), 0.0);
    float s2 = s1 * s1;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float s16 = s8 * s8;
    float s32 = s16 * s16;
    float s64 = s32 * s32;

    float warmHaze = s4 * (1.0 - smoothstep(0.08, 0.72, elev));
    sky += uSunHazeCol * (0.30 * warmHaze);
    float sunHalo = s32 * 0.20 + s64 * 0.36;
    float sunDisc = smoothstep(0.9985, 0.9996, s1) * 1.15;
    sky += uSunDiscCol * (sunHalo + sunDisc);

    // Smooth hardware-bilinear high-altitude cloud deck sampled from seamless tileable texture
    float horizonFade = smoothstep(0.014, 0.13, dir.y);
    if (horizonFade > 0.001) {
      vec2 skyUV = dir.xz / (max(dir.y, 0.0) + 0.16);
      float tWrap = mod(uTime, 10000.0);
      vec2 driftA = vec2(tWrap * 0.0012, tWrap * 0.00045);
      vec2 driftB = vec2(-tWrap * 0.0007, tWrap * 0.0009);

      vec2 sampleA = texture2D(uCloudTex, skyUV * 0.085 + driftA).rg;
      vec2 sampleB = texture2D(uCloudTex, skyUV * 0.195 + driftB + vec2(0.37, 0.61)).rg;

      float density = sampleA.r * 0.56 + sampleB.r * 0.24 + sampleA.g * 0.12 + sampleB.g * 0.08;
      float cloudMask = smoothstep(0.45, 0.76, density) * horizonFade * 0.86;

      float s3 = s2 * s1;
      vec3 cloudLit = mix(uCloudLitCol, uSunDiscCol, 0.15 + 0.38 * s3);
      float lightFactor = smoothstep(0.30, 0.74, sampleB.g * 0.75 + sampleA.g * 0.25 + s1 * 0.22);
      vec3 cloudCol = mix(uCloudShadowCol, cloudLit, lightFactor);
      sky = mix(sky, cloudCol, cloudMask);
    }

    // Subtle 8-bit dither from precomputed blue/uniform noise channel to eliminate gradient banding
    float dither = (texture2D(uCloudTex, gl_FragCoord.xy * (1.0 / 256.0)).b - 0.5) / 255.0;
    gl_FragColor = vec4(sky + dither, 1.0);
  }
`;

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aSize;
  uniform float uTime;
  uniform float uAlpha;
  uniform float uPixelRatio;
  varying float vBrightness;

  void main() {
    float twinkle = 0.66 + 0.34 * sin(uTime * 2.1 + aPhase);
    vBrightness = uAlpha * twinkle;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying float vBrightness;

  void main() {
    if (vBrightness < 0.01) discard;
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    if (r > 0.5) discard;
    float dotGlow = smoothstep(0.5, 0.08, r);
    gl_FragColor = vec4(0.95, 0.97, 1.0, dotGlow * vBrightness);
  }
`;

export const MeadowSky: React.FC<MeadowSkyProps> = React.memo(
  ({ paused = false, sunDirection, timeOfDay = 'golden' }) => {
    const { camera } = useThree();
    const skyQuadRef = useRef<THREE.Mesh>(null);
    const starsRef = useRef<THREE.Points>(null);
    const cloudVariantRefs = useRef<(THREE.InstancedMesh | null)[]>([null, null, null]);

    const skyResources = useMemo(() => {
      const initial = TIME_OF_DAY_PRESETS[timeOfDay];
      const initSun = sunDirection ?? initial.sunDirection;
      const skyGeo = createFullScreenTriangleGeometry();
      const cloudTex = createSeamlessCloudTexture();

      const uniforms = {
        uInvProj: { value: new THREE.Matrix4() },
        uCamRot: { value: new THREE.Matrix3() },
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
        uCloudTex: { value: cloudTex },
      };

      const skyMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        precision: 'highp',
        side: THREE.FrontSide,
        depthTest: false,
        depthWrite: false,
        fog: false,
      });

      // Soft circular twinkling star points for golden hour / dusk
      const starRng = mulberry32(314159);
      const starPos = new Float32Array(STAR_COUNT * 3);
      const starPhase = new Float32Array(STAR_COUNT);
      const starSize = new Float32Array(STAR_COUNT);
      const starRadius = 1300;
      for (let i = 0; i < STAR_COUNT; i++) {
        const theta = starRng() * Math.PI * 2;
        // Distribute across upper dome (elevation 14° to 86°)
        const sinElev = 0.24 + starRng() * 0.75;
        const cosElev = Math.sqrt(Math.max(0, 1 - sinElev * sinElev));
        starPos[i * 3] = Math.cos(theta) * cosElev * starRadius;
        starPos[i * 3 + 1] = sinElev * starRadius;
        starPos[i * 3 + 2] = Math.sin(theta) * cosElev * starRadius;
        starPhase[i] = starRng() * Math.PI * 2;
        starSize[i] = 2.0 + starRng() * 2.4;
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
      starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
      starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));

      const starUniforms = {
        uTime: { value: 0 },
        uAlpha: { value: initial.starsAlpha },
        uPixelRatio: {
          value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1,
        },
      };
      const starMat = new THREE.ShaderMaterial({
        uniforms: starUniforms,
        vertexShader: STAR_VERTEX_SHADER,
        fragmentShader: STAR_FRAGMENT_SHADER,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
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

      return {
        skyGeo,
        skyMat,
        cloudTex,
        uniforms,
        starGeo,
        starMat,
        starUniforms,
        cloudGeos,
        cloudMat,
      };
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

    // Sync exact active camera matrices (including stereo WebXR eyes) right before drawing the sky
    useEffect(() => {
      if (paused) return;
      const mesh = skyQuadRef.current;
      if (!mesh) return;
      mesh.onBeforeRender = (_renderer, _scene, activeCam) => {
        skyResources.uniforms.uInvProj.value.copy(activeCam.projectionMatrixInverse);
        skyResources.uniforms.uCamRot.value.setFromMatrix4(activeCam.matrixWorld);
      };
      return () => {
        mesh.onBeforeRender = () => {};
      };
    }, [skyResources, paused]);

    // Dispose GPU resources on unmount
    useEffect(() => {
      return () => {
        skyResources.skyGeo.dispose();
        skyResources.skyMat.dispose();
        skyResources.cloudTex.dispose();
        skyResources.starGeo.dispose();
        skyResources.starMat.dispose();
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
      const elapsed = state.clock.getElapsedTime();
      const u = skyResources.uniforms;
      u.uTime.value = elapsed;
      u.uInvProj.value.copy(camera.projectionMatrixInverse);
      u.uCamRot.value.setFromMatrix4(camera.matrixWorld);
      skyResources.starUniforms.uTime.value = elapsed;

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
      skyResources.starUniforms.uAlpha.value = THREE.MathUtils.lerp(
        skyResources.starUniforms.uAlpha.value,
        targetPalette.starsAlpha,
        blend
      );
      skyResources.cloudMat.color.lerp(targetPalette.cloudMeshTint, blend);

      if (starsRef.current) {
        starsRef.current.position.copy(camera.position);
        starsRef.current.visible = skyResources.starUniforms.uAlpha.value > 0.01;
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

          let dx = c.x - cx;
          if (dx > CLOUD_HALF_SPAN) c.x -= CLOUD_WRAP_SPAN;
          else if (dx < -CLOUD_HALF_SPAN) c.x += CLOUD_WRAP_SPAN;

          let dz = c.z - cz;
          if (dz > CLOUD_HALF_SPAN) c.z -= CLOUD_WRAP_SPAN;
          else if (dz < -CLOUD_HALF_SPAN) c.z += CLOUD_WRAP_SPAN;

          dx = c.x - cx;
          dz = c.z - cz;
          const dist = Math.hypot(dx, dz);
          const edgeFade = 1 - THREE.MathUtils.smoothstep(dist, CLOUD_HALF_SPAN * 0.72, CLOUD_HALF_SPAN * 0.98);

          const alpineLift = THREE.MathUtils.smoothstep(-c.x, 235, 390) * 185;
          pos.set(c.x, c.y + alpineLift, c.z);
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
        {/* Single full-screen triangle sky background (zero interior triangle seams on any GPU) */}
        <mesh
          ref={skyQuadRef}
          geometry={skyResources.skyGeo}
          material={skyResources.skyMat}
          renderOrder={-1000}
          frustumCulled={false}
        />

        {/* Soft circular twinkling starfield for dusk / golden hour */}
        <points
          ref={starsRef}
          geometry={skyResources.starGeo}
          material={skyResources.starMat}
          renderOrder={-999}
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
