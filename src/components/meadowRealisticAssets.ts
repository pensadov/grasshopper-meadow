import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createTextureFromCanvas, IS_MOBILE_DEVICE } from '../utils/device';
import {
  isInsidePond,
  getDistanceToFootpath,
  getDistanceToSnowTrail,
  isInsideAlpineLake,
  isOnWoodStructure,
  isInsideDarkForest,
  isInsideSnowRegion,
} from './terrainUtils';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MeadowTextures {
  groundColor: THREE.Texture;
  groundBump: THREE.Texture;
  rockColor: THREE.Texture;
  rockBump: THREE.Texture;
  dispose: () => void;
}

export function createMeadowTextures(lowMem = false): MeadowTextures {
  const rng = mulberry32(42071);

  // 1. Fine seamless meadow turf & thatch micro-texture (no high-contrast blotches that reveal tiling)
  const gSize = 512;
  const gColorCanvas = document.createElement('canvas');
  gColorCanvas.width = gSize;
  gColorCanvas.height = gSize;
  const gCtx = gColorCanvas.getContext('2d')!;

  const gBumpCanvas = document.createElement('canvas');
  gBumpCanvas.width = gSize;
  gBumpCanvas.height = gSize;
  const gbCtx = gBumpCanvas.getContext('2d')!;

  // Sunlit organic meadow turf base
  gCtx.fillStyle = '#87ab52';
  gCtx.fillRect(0, 0, gSize, gSize);
  gbCtx.fillStyle = '#808080';
  gbCtx.fillRect(0, 0, gSize, gSize);

  // Very subtle, large, low-contrast turf tone washes (no dark circular spots)
  const softWashes = [
    'rgba(154, 184, 88, 0.08)',  // warm sunlit grass
    'rgba(116, 152, 64, 0.08)',  // lush green turf
    'rgba(168, 174, 102, 0.07)', // dry meadow straw
    'rgba(128, 134, 84, 0.06)',  // soft soil undertone
  ];
  const washCount = lowMem ? 55 : 90;
  for (let i = 0; i < washCount; i++) {
    const x = rng() * gSize;
    const y = rng() * gSize;
    const r = 48 + rng() * 72;
    const col = softWashes[Math.floor(rng() * softWashes.length)];
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * gSize;
        const py = y + oy * gSize;
        if (px + r < 0 || px - r > gSize || py + r < 0 || py - r > gSize) continue;
        const grad = gCtx.createRadialGradient(px, py, 0, px, py, r);
        grad.addColorStop(0, col);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        gCtx.fillStyle = grad;
        gCtx.beginPath();
        gCtx.arc(px, py, r, 0, Math.PI * 2);
        gCtx.fill();
      }
    }
  }

  // Dense criss-crossing micro grass blades, thatch strands & fine clover/soil grain (tile-wrapped)
  const fiberCount = lowMem ? 3400 : 6200;
  for (let i = 0; i < fiberCount; i++) {
    const x = rng() * gSize;
    const y = rng() * gSize;
    const len = 4 + rng() * 11;
    const ang = rng() * Math.PI * 2;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const tone = rng();
    gCtx.strokeStyle =
      tone < 0.22
        ? 'rgba(188, 198, 114, 0.34)' // sunlit blade tip / dry straw
        : tone < 0.56
        ? 'rgba(116, 158, 56, 0.36)'  // mid green grass
        : tone < 0.84
        ? 'rgba(148, 184, 74, 0.34)'  // bright spring blade
        : 'rgba(98, 112, 62, 0.28)';  // shaded root / humus
    gCtx.lineWidth = 0.75 + rng() * 1.15;

    // Wrap strokes that cross tile borders for seamless tiling
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const sx = x + ox * gSize;
        const sy = y + oy * gSize;
        const ex = sx + dx;
        const ey = sy + dy;
        if (
          Math.max(sx, ex) < 0 ||
          Math.min(sx, ex) > gSize ||
          Math.max(sy, ey) < 0 ||
          Math.min(sy, ey) > gSize
        ) {
          continue;
        }
        gCtx.beginPath();
        gCtx.moveTo(sx, sy);
        gCtx.lineTo(ex, ey);
        gCtx.stroke();
      }
    }

    const bv = Math.floor(88 + rng() * 90);
    gbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    gbCtx.fillRect(x, y, 2, 2);
  }

  // Subtle fine organic soil/clover specks
  const speckCount = lowMem ? 700 : 1400;
  for (let i = 0; i < speckCount; i++) {
    const x = rng() * gSize;
    const y = rng() * gSize;
    const r = 0.8 + rng() * 1.8;
    const t = rng();
    gCtx.fillStyle =
      t < 0.45
        ? 'rgba(164, 194, 88, 0.28)'
        : t < 0.8
        ? 'rgba(104, 136, 54, 0.25)'
        : 'rgba(136, 124, 84, 0.22)';
    gCtx.beginPath();
    gCtx.arc(x, y, r, 0, Math.PI * 2);
    gCtx.fill();
  }

  const groundColor = createTextureFromCanvas(
    gColorCanvas,
    THREE.SRGBColorSpace,
    lowMem ? 1 : 4,
    16,
    16
  );
  const groundBump = createTextureFromCanvas(
    gBumpCanvas,
    THREE.NoColorSpace,
    lowMem ? 1 : 4,
    16,
    16
  );

  // 2. Mossy Limestone / Granite Rock Texture
  const rSize = 256;
  const rScale = 1;
  const rColorCanvas = document.createElement('canvas');
  rColorCanvas.width = rSize;
  rColorCanvas.height = rSize;
  const rCtx = rColorCanvas.getContext('2d')!;

  const rBumpCanvas = document.createElement('canvas');
  rBumpCanvas.width = rSize;
  rBumpCanvas.height = rSize;
  const rbCtx = rBumpCanvas.getContext('2d')!;

  rCtx.fillStyle = '#73766e';
  rCtx.fillRect(0, 0, rSize, rSize);
  rbCtx.fillStyle = '#808080';
  rbCtx.fillRect(0, 0, rSize, rSize);

  const rockBlotches = lowMem ? 220 : 650;
  for (let i = 0; i < rockBlotches; i++) {
    const x = rng() * rSize;
    const y = rng() * rSize;
    const rad = (2 + rng() * 14) * rScale;
    const isMoss = rng() > 0.72;
    rCtx.fillStyle = isMoss
      ? `rgba(${68 + Math.floor(rng() * 35)}, ${94 + Math.floor(rng() * 40)}, ${42 + Math.floor(rng() * 20)}, ${0.28 + rng() * 0.3})`
      : `rgba(${85 + Math.floor(rng() * 65)}, ${85 + Math.floor(rng() * 62)}, ${80 + Math.floor(rng() * 58)}, 0.35)`;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();

    const bv = Math.floor(55 + rng() * 150);
    rbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    rbCtx.beginPath();
    rbCtx.arc(x, y, rad * 0.85, 0, Math.PI * 2);
    rbCtx.fill();
  }

  // Fine mineral grain
  const rockGrains = lowMem ? 450 : 1800;
  for (let i = 0; i < rockGrains; i++) {
    const x = rng() * rSize;
    const y = rng() * rSize;
    const v = 70 + Math.floor(rng() * 120);
    rCtx.fillStyle = `rgba(${v},${v},${v - 4},0.3)`;
    rCtx.fillRect(x, y, 1.5, 1.5);
  }

  const rockColor = createTextureFromCanvas(rColorCanvas, THREE.SRGBColorSpace, 1, 2, 2);
  const rockBump = createTextureFromCanvas(rBumpCanvas, THREE.NoColorSpace, 1, 2, 2);

  return {
    groundColor,
    groundBump,
    rockColor,
    rockBump,
    dispose: () => {
      groundColor.dispose();
      groundBump.dispose();
      rockColor.dispose();
      rockBump.dispose();
    },
  };
}

/**
 * Organic 5-blade arched meadow grass tuft (merged into 1 BufferGeometry so each
 * InstancedMesh instance renders a lush natural clump instead of a single needle).
 */
export function createGrassBladeGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(7331);
  const segments = 2;
  const parts: THREE.BufferGeometry[] = [];

  const rootColor = new THREE.Color('#7c9c50');
  const midColor = new THREE.Color('#c4da88');
  const tipColor = new THREE.Color('#f2f8cc');
  const tmpColor = new THREE.Color();

  const bladeSpecs = [
    { ang: 0.1, dist: 0.02, h: 1.08, w: 0.095, arch: 0.28, tint: 1.02 },
    { ang: 1.32, dist: 0.075, h: 0.92, w: 0.088, arch: 0.34, tint: 0.96 },
    { ang: 2.55, dist: 0.085, h: 0.84, w: 0.085, arch: 0.38, tint: 1.05 },
    { ang: 3.82, dist: 0.07, h: 0.98, w: 0.09, arch: 0.31, tint: 0.93 },
    { ang: 5.08, dist: 0.08, h: 0.76, w: 0.082, arch: 0.42, tint: 1.0 },
  ];

  for (const spec of bladeSpecs) {
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const baseWidth = spec.w;
    const hScale = spec.h;
    const archScale = spec.arch;
    const jitter = (rng() - 0.5) * 0.08;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      // Extend the root slightly below y=0 so angled/outer blades stay anchored into sloped hills
      const y = i === 0 ? -0.1 : t * hScale;
      const zCurve = Math.pow(t, 1.8) * archScale;
      const halfW = baseWidth * 0.5 * Math.pow(1 - t, 0.72);
      const creaseZ = 0.011 * (1 - t);

      if (t < 0.5) {
        tmpColor.lerpColors(rootColor, midColor, t * 2);
      } else {
        tmpColor.lerpColors(midColor, tipColor, (t - 0.5) * 2);
      }
      const tr = Math.min(1, tmpColor.r * spec.tint);
      const tg = Math.min(1, tmpColor.g * spec.tint);
      const tb = Math.min(1, tmpColor.b * spec.tint);

      if (i === segments) {
        positions.push(0, y, zCurve);
        colors.push(tr, tg, tb);
        uvs.push(0.5, t);
      } else {
        positions.push(-halfW, y, zCurve);
        colors.push(tr * 0.93, tg * 0.93, tb * 0.93);
        uvs.push(0, t);

        positions.push(0, y, zCurve + creaseZ);
        colors.push(Math.min(1, tr * 1.06), Math.min(1, tg * 1.06), Math.min(1, tb * 1.06));
        uvs.push(0.5, t);

        positions.push(halfW, y, zCurve);
        colors.push(tr * 0.93, tg * 0.93, tb * 0.93);
        uvs.push(1, t);
      }
    }

    for (let i = 0; i < segments - 1; i++) {
      const row = i * 3;
      const nextRow = (i + 1) * 3;
      indices.push(row + 0, row + 1, nextRow + 0);
      indices.push(row + 1, nextRow + 1, nextRow + 0);
      indices.push(row + 1, row + 2, nextRow + 1);
      indices.push(row + 2, nextRow + 2, nextRow + 1);
    }

    const lastRow = (segments - 1) * 3;
    const tipIdx = segments * 3;
    indices.push(lastRow + 0, lastRow + 1, tipIdx);
    indices.push(lastRow + 1, lastRow + 2, tipIdx);

    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    blade.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    blade.setIndex(indices);
    blade.rotateX(0.08 + jitter);
    blade.rotateY(spec.ang);
    blade.translate(Math.cos(spec.ang) * spec.dist, 0, Math.sin(spec.ang) * spec.dist);
    parts.push(blade);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Slender arched meadow culm topped with a golden oat/foxtail seed head.
 */
export function createSeedStalkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Arched stem
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.35, 0.03),
    new THREE.Vector3(0, 0.7, 0.11),
    new THREE.Vector3(0, 1.0, 0.23),
  ]);
  const stem = new THREE.TubeGeometry(curve, 5, 0.008, 3, false);
  const sPos = stem.attributes.position;
  const sCol = new Float32Array(sPos.count * 3);
  const cBottom = new THREE.Color('#4a6b22');
  const cTop = new THREE.Color('#b8ab5c');
  const tmp = new THREE.Color();
  for (let i = 0; i < sPos.count; i++) {
    const t = THREE.MathUtils.clamp(sPos.getY(i), 0, 1);
    tmp.lerpColors(cBottom, cTop, t);
    sCol[i * 3] = tmp.r;
    sCol[i * 3 + 1] = tmp.g;
    sCol[i * 3 + 2] = tmp.b;
  }
  stem.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  parts.push(stem);

  // Foxtail spikelets along upper stem
  const spikeCount = 6;
  for (let i = 0; i < spikeCount; i++) {
    const frac = 0.72 + (i / (spikeCount - 1)) * 0.28;
    const pt = curve.getPoint(frac);
    const spike = new THREE.ConeGeometry(0.016 * (1.15 - (frac - 0.72)), 0.075, 4);
    spike.rotateX(Math.PI * 0.3 + (i % 2 === 0 ? 0.18 : -0.18));
    spike.rotateZ((i % 2 === 0 ? 1 : -1) * 0.28);
    spike.translate(pt.x + (i % 2 === 0 ? 0.008 : -0.008), pt.y, pt.z);

    const kPos = spike.attributes.position;
    const kCol = new Float32Array(kPos.count * 3);
    for (let j = 0; j < kPos.count; j++) {
      kCol[j * 3] = 0.82;
      kCol[j * 3 + 1] = 0.74;
      kCol[j * 3 + 2] = 0.44;
    }
    spike.setAttribute('color', new THREE.BufferAttribute(kCol, 3));
    parts.push(spike);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

function paintVertexColor(geo: THREE.BufferGeometry, hex: string, shadeBottom?: string): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(hex);
  const cBot = shadeBottom ? new THREE.Color(shadeBottom) : cTop;
  const tmp = new THREE.Color();

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);

  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / span;
    tmp.lerpColors(cBot, cTop, t);
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

export interface FlowerGeometrySet {
  daisyFoliage: THREE.BufferGeometry;
  daisyPetals: THREE.BufferGeometry;
  daisyCenters: THREE.BufferGeometry;
  buttercupFoliage: THREE.BufferGeometry;
  buttercupBlossoms: THREE.BufferGeometry;
  cloverFoliage: THREE.BufferGeometry;
  cloverHeads: THREE.BufferGeometry;
  dispose: () => void;
}

export function createFlowerGeometries(): FlowerGeometrySet {
  // --- 1. OXEYE DAISY (height ~ 0.42 unit at scale 1) ---
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.01, 0.14, 0.01),
    new THREE.Vector3(0.015, 0.28, 0.025),
    new THREE.Vector3(0.02, 0.41, 0.03),
  ]);
  const dStem = paintVertexColor(new THREE.TubeGeometry(stemCurve, 4, 0.01, 4, false), '#5d8a2c', '#365314');

  const dLeaves: THREE.BufferGeometry[] = [dStem];
  for (let l = 0; l < 3; l++) {
    const leaf = new THREE.ConeGeometry(0.035, 0.14, 3);
    leaf.scale(1, 1, 0.18);
    leaf.translate(0, 0.07, 0);
    leaf.rotateX(1.05);
    leaf.rotateY((l / 3) * Math.PI * 2 + 0.4);
    leaf.translate(0, 0.04 + l * 0.035, 0);
    paintVertexColor(leaf, '#5a8729', '#365314');
    dLeaves.push(leaf);
  }
  // Receptacle calyx cup
  const calyx = new THREE.ConeGeometry(0.042, 0.035, 5);
  calyx.rotateX(Math.PI);
  calyx.translate(0.02, 0.405, 0.03);
  paintVertexColor(calyx, '#4d7c0f', '#365314');
  dLeaves.push(calyx);

  const daisyFoliage = mergeGeometries(dLeaves, false);
  dLeaves.forEach((g) => g.dispose());

  // 10 radial slightly cupped white petals (lightweight 2-tri oval blades)
  const petalParts: THREE.BufferGeometry[] = [];
  const petalCount = 10;
  for (let p = 0; p < petalCount; p++) {
    const ang = (p / petalCount) * Math.PI * 2;
    const w = 0.017;
    const len = 0.11;
    const cup = 0.012 + (p % 2 === 0 ? 0.004 : -0.003);
    const petal = new THREE.BufferGeometry();
    petal.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          0, 0, 0.025,
          -w, cup * 0.6, 0.025 + len * 0.55,
          w, cup * 0.6, 0.025 + len * 0.55,
          0, cup, 0.025 + len,
        ],
        3
      )
    );
    petal.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0.5, 0, 0, 0.55, 1, 0.55, 0.5, 1], 2)
    );
    petal.setIndex([0, 2, 1, 1, 2, 3]);
    petal.computeVertexNormals();
    petal.rotateY(ang);
    petal.translate(0.02, 0.42, 0.03);
    petalParts.push(petal);
  }
  const daisyPetals = mergeGeometries(petalParts, false);
  petalParts.forEach((g) => g.dispose());

  // Domed golden center disc
  const daisyCenters = new THREE.SphereGeometry(0.044, 6, 3);
  daisyCenters.scale(1, 0.45, 1);
  daisyCenters.translate(0.02, 0.426, 0.03);

  // --- 2. GOLDEN BUTTERCUP (height ~ 0.34 unit at scale 1) ---
  const bCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.01, 0.12, 0.01),
    new THREE.Vector3(-0.015, 0.24, 0.02),
    new THREE.Vector3(-0.01, 0.33, 0.015),
  ]);
  const bParts: THREE.BufferGeometry[] = [
    paintVertexColor(new THREE.TubeGeometry(bCurve, 4, 0.0085, 4, false), '#65a30d', '#365314'),
  ];
  for (let l = 0; l < 2; l++) {
    const lf = new THREE.ConeGeometry(0.032, 0.11, 3);
    lf.scale(1.1, 1, 0.16);
    lf.translate(0, 0.055, 0);
    lf.rotateX(0.95);
    lf.rotateY(l * Math.PI + 0.7);
    lf.translate(0, 0.03 + l * 0.03, 0);
    paintVertexColor(lf, '#4d7c0f', '#365314');
    bParts.push(lf);
  }
  const buttercupFoliage = mergeGeometries(bParts, false);
  bParts.forEach((g) => g.dispose());

  const cupParts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < 5; p++) {
    const ang = (p / 5) * Math.PI * 2;
    const cupPetal = new THREE.BufferGeometry();
    cupPetal.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          0, 0, 0.008,
          -0.028, 0.015, 0.042,
          0.028, 0.015, 0.042,
          0, 0.028, 0.068,
        ],
        3
      )
    );
    cupPetal.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([0.5, 0, 0, 0.55, 1, 0.55, 0.5, 1], 2)
    );
    cupPetal.setIndex([0, 2, 1, 1, 2, 3]);
    cupPetal.computeVertexNormals();
    cupPetal.rotateY(ang);
    cupPetal.translate(-0.01, 0.336, 0.015);
    paintVertexColor(cupPetal, '#fde047', '#ca8a04');
    cupParts.push(cupPetal);
  }
  const stamen = new THREE.SphereGeometry(0.018, 4, 2);
  stamen.scale(1, 0.65, 1);
  stamen.translate(-0.01, 0.348, 0.015);
  paintVertexColor(stamen, '#f59e0b', '#b45309');
  cupParts.push(stamen);

  const buttercupBlossoms = mergeGeometries(cupParts, false);
  cupParts.forEach((g) => g.dispose());

  // --- 3. WILD RED/VIOLET CLOVER (height ~ 0.28 unit at scale 1) ---
  const cCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.008, 0.1, -0.006),
    new THREE.Vector3(0.01, 0.24, -0.01),
  ]);
  const cParts: THREE.BufferGeometry[] = [
    paintVertexColor(new THREE.TubeGeometry(cCurve, 4, 0.008, 4, false), '#65a30d', '#365314'),
  ];
  for (let l = 0; l < 3; l++) {
    const lf = new THREE.SphereGeometry(0.032, 4, 3);
    lf.scale(0.85, 0.16, 1.15);
    lf.translate(0, 0, 0.032);
    lf.rotateX(0.18);
    lf.rotateY((l / 3) * Math.PI * 2);
    lf.translate(0, 0.075, 0);
    paintVertexColor(lf, '#4d7c0f', '#365314');
    cParts.push(lf);
  }
  const cloverFoliage = mergeGeometries(cParts, false);
  cParts.forEach((g) => g.dispose());

  // Tufted multi-floret clover head
  const floretParts: THREE.BufferGeometry[] = [];
  const core = new THREE.SphereGeometry(0.034, 5, 3);
  core.scale(1, 1.15, 1);
  core.translate(0.01, 0.255, -0.01);
  paintVertexColor(core, '#e879f9', '#9d174d');
  floretParts.push(core);

  for (let f = 0; f < 5; f++) {
    const phi = (f / 5) * Math.PI * 2;
    const ring = f < 4 ? 0.028 : 0.014;
    const h = f < 4 ? 0.245 : 0.275;
    const floret = new THREE.ConeGeometry(0.014, 0.036, 3);
    floret.translate(0, 0.018, 0);
    floret.rotateX(f < 4 ? 0.8 : 0.35);
    floret.rotateY(phi);
    floret.translate(0.01 + Math.cos(phi) * ring * 0.4, h, -0.01 + Math.sin(phi) * ring * 0.4);
    paintVertexColor(floret, '#f472b6', '#be185d');
    floretParts.push(floret);
  }
  const cloverHeads = mergeGeometries(floretParts, false);
  floretParts.forEach((g) => g.dispose());

  return {
    daisyFoliage,
    daisyPetals,
    daisyCenters,
    buttercupFoliage,
    buttercupBlossoms,
    cloverFoliage,
    cloverHeads,
    dispose: () => {
      daisyFoliage.dispose();
      daisyPetals.dispose();
      daisyCenters.dispose();
      buttercupFoliage.dispose();
      buttercupBlossoms.dispose();
      cloverFoliage.dispose();
      cloverHeads.dispose();
    },
  };
}

/**
 * Organic stratified boulder geometry for realistic meadow rocks & shade spots.
 */
export function createSculptedRockGeometry(seed = 17, radius = 1, detail = 2): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  // Random stratification planes
  const p1 = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
  const p2 = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = Math.sin(v.x * 2.9 + seed) * Math.cos(v.z * 2.5 - seed * 0.3) * 0.16;
    const n2 = Math.sin(v.dot(p1) * 4.5) * 0.08 + Math.cos(v.dot(p2) * 3.8) * 0.07;
    v.multiplyScalar(1 + n1 + n2);
    // Slightly flatten bottom so rocks sit naturally in soil
    if (v.y < 0) v.y *= 0.52;
    else v.y *= 0.78;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Arched broad fern/meadow leaf cluster for shade canopies.
 */
export function createFernClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const frondCount = 7;

  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.15;
    const pitch = 0.45 + (i % 3) * 0.18;
    const frond = new THREE.SphereGeometry(0.55, 6, 4);
    frond.scale(0.32, 0.04, 1.25);
    frond.translate(0, 0, 0.65);
    frond.rotateX(-pitch);
    frond.rotateY(yaw);
    paintVertexColor(frond, '#65a30d', '#365314');
    parts.push(frond);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Injects gentle spatial wind sway and smooth circular distance tapering around the player
 * into a MeshStandardMaterial without losing PBR lighting/shadows.
 */
export interface MeadowWindUniforms {
  uTime: { value: number };
  uFocus?: { value: THREE.Vector2 };
  uPlayerPos?: { value: THREE.Vector3 };
  uBugSpots?: { value: THREE.Vector4[] };
}

export function applyMeadowWind(
  material: THREE.MeshStandardMaterial,
  windUniforms: MeadowWindUniforms,
  swayStrength = 0.13,
  _cacheSuffix = 'grass',
  fadeEnd = 0,
  enableInteract = false
): void {
  material.customProgramCacheKey = () =>
    enableInteract ? 'meadow-wind-interact-v3' : 'meadow-wind-v3';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = { value: swayStrength };
    shader.uniforms.uWindFocus = windUniforms.uFocus ?? { value: new THREE.Vector2(0, 0) };
    shader.uniforms.uFadeEnd = { value: fadeEnd };
    if (enableInteract) {
      shader.uniforms.uPlayerPos = windUniforms.uPlayerPos ?? {
        value: new THREE.Vector3(0, -100, 0),
      };
      shader.uniforms.uBugSpots = windUniforms.uBugSpots ?? {
        value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -100, 0, 1)),
      };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform vec2 uWindFocus;
        uniform float uFadeEnd;
        ${
          enableInteract
            ? `uniform vec3 uPlayerPos;
        uniform vec4 uBugSpots[6];`
            : ''
        }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 windWorldXZ = vec2(0.0);
        #ifdef USE_INSTANCING
          windWorldXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          windWorldXZ = vec2(modelMatrix[3][0], modelMatrix[3][2]);
        #endif
        float fadeScale = 1.0;
        if (uFadeEnd > 0.0) {
          float focusDist = length(windWorldXZ - uWindFocus);
          fadeScale = 1.0 - smoothstep(uFadeEnd * 0.62, uFadeEnd, focusDist);
        }
        transformed *= fadeScale;
        float clampedH = clamp(position.y, 0.0, 2.0);
        float windH = clampedH * sqrt(max(clampedH, 0.0001));
        float gustWave = sin(uWindTime * 1.45 + windWorldXZ.x * 0.24 + windWorldXZ.y * 0.18);
        float microFlutter = cos(uWindTime * 3.1 + windWorldXZ.x * 0.85 - windWorldXZ.y * 0.72) * 0.35;
        float sway = (gustWave + microFlutter) * uWindStrength * windH * fadeScale;
        transformed.x += sway;
        transformed.z += sway * 0.55;
        ${
          enableInteract
            ? `
        // Subtle grass parting around player footsteps & nearby landing/resting grasshoppers
        float bendH = smoothstep(0.02, 0.95, clampedH) * fadeScale;
        if (bendH > 0.001) {
          vec2 pushWorld = vec2(0.0);
          float flatten = 0.0;

          vec2 fromPlayer = windWorldXZ - uPlayerPos.xz;
          float pDist = length(fromPlayer);
          float pMask = 1.0 - smoothstep(0.18, 1.95, pDist);
          if (pMask > 0.001) {
            vec2 pDir = fromPlayer / max(pDist, 0.05);
            pushWorld += pDir * (pMask * 0.52);
            flatten = max(flatten, pMask * 0.42);
          }

          for (int b = 0; b < 6; b++) {
            vec4 bs = uBugSpots[b];
            if (bs.z > 0.01) {
              vec2 fromBug = windWorldXZ - bs.xy;
              float bDist = length(fromBug);
              float bMask = (1.0 - smoothstep(0.08, bs.w, bDist)) * bs.z;
              if (bMask > 0.001) {
                vec2 bDir = fromBug / max(bDist, 0.05);
                pushWorld += bDir * (bMask * 0.36);
                flatten = max(flatten, bMask * 0.34);
              }
            }
          }

          if (flatten > 0.001) {
            #ifdef USE_INSTANCING
              vec2 colX = vec2(instanceMatrix[0][0], instanceMatrix[0][2]);
              vec2 colZ = vec2(instanceMatrix[2][0], instanceMatrix[2][2]);
              float scaleX = max(length(colX), 0.15);
              float scaleZ = max(length(colZ), 0.15);
              transformed.x += (dot(pushWorld, colX / scaleX) / scaleX) * bendH;
              transformed.z += (dot(pushWorld, colZ / scaleZ) / scaleZ) * bendH;
            #else
              transformed.x += pushWorld.x * bendH;
              transformed.z += pushWorld.y * bendH;
            #endif
            transformed.y *= (1.0 - flatten * bendH);
          }
        }`
            : ''
        }`
      );
  };
  material.needsUpdate = true;
}

/**
 * Eliminates ground texture tiling by blending three rotated, incommensurate UV scales
 * of the terrain map and layering subtle aperiodic world-space meadow color drifts.
 */
export function applyAntiTileTerrain(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'meadow-terrain-antitile-v4';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        float meadowWave(vec2 p) {
          float n = sin(p.x * 0.085 + 0.4) * cos(p.y * 0.078 - 0.6);
          n += 0.55 * sin((p.x * 0.13 - p.y * 0.11) + 1.7);
          n += 0.35 * cos((p.x * 0.042 + p.y * 0.053) - 2.1);
          n += 0.25 * sin((p.x * 0.27 + p.y * 0.21) + 0.9);
          return clamp(n * 0.25 + 0.5, 0.0, 1.0);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 uvA = vMapUv;
          vec2 uvB = mat2(0.80, -0.60, 0.60, 0.80) * (vMapUv * 0.43) + vec2(0.37, 0.71);
          vec2 uvC = mat2(-0.54, -0.84, 0.84, -0.54) * (vMapUv * 0.19) + vec2(0.19, 0.53);

          vec4 texA = texture2D(map, uvA);
          vec4 texB = texture2D(map, uvB);
          vec4 texC = texture2D(map, uvC);

          float m1 = meadowWave(vTerrainWorldPos.xz);
          float m2 = meadowWave(vTerrainWorldPos.xz * 0.55 + vec2(37.4, -21.8));
          vec4 sampledDiffuseColor = mix(mix(texA, texB, smoothstep(0.22, 0.78, m1)), texC, 0.32 + 0.22 * m2);

          // Subtle organic world-space meadow tone shifts (sunlit golden grass vs lush clover hollows)
          vec3 lushTint = vec3(0.88, 1.04, 0.84);
          vec3 warmTint = vec3(1.10, 1.03, 0.82);
          vec3 earthTint = vec3(0.96, 0.94, 0.80);
          vec3 macroTint = mix(lushTint, warmTint, smoothstep(0.2, 0.8, m1));
          macroTint = mix(macroTint, earthTint, smoothstep(0.62, 0.92, m2) * 0.45);
          sampledDiffuseColor.rgb *= macroTint;

          // Transition grass smoothly into mottled alpine river pebbles & wet shoreline cobbles at the Alpine Lake beach
          float lakeDz = vTerrainWorldPos.z + 40.0;
          float shoreApproxX = -314.0 + min(26.0, (lakeDz * lakeDz) / 360.0)
            + sin(vTerrainWorldPos.z * 0.045 + 0.6) * 3.8
            + cos(vTerrainWorldPos.z * 0.095 - 0.4) * 1.9;
          float distFromShore = vTerrainWorldPos.x - shoreApproxX;
          float shoreValleyMask = 1.0 - smoothstep(118.0, 165.0, abs(lakeDz));
          float beachMask = (1.0 - smoothstep(10.5, 19.5, distFromShore)) * shoreValleyMask;
          if (beachMask > 0.001) {
            vec2 gp = vTerrainWorldPos.xz;
            float p1 = sin(gp.x * 2.9 + cos(gp.y * 2.4) * 1.6) * cos(gp.y * 3.1 - sin(gp.x * 2.2) * 1.4);
            float p2 = sin(gp.x * 7.4 - gp.y * 6.8 + 1.1) * cos(gp.x * 6.1 + gp.y * 7.9);
            float grain = clamp(0.5 + 0.28 * p1 + 0.22 * p2, 0.0, 1.0);
            vec3 dryPebble = mix(vec3(0.49, 0.48, 0.45), vec3(0.68, 0.65, 0.59), grain);
            vec3 wetStone = mix(vec3(0.24, 0.26, 0.27), vec3(0.37, 0.38, 0.36), grain);
            float wetZone = 1.0 - smoothstep(0.5, 4.5, distFromShore);
            vec3 beachCol = mix(dryPebble, wetStone, wetZone);
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, beachCol, beachMask * 0.95);
          }

          // Transition east meadow smoothly into dark shadowy woodland humus, moss, and wet grotto stone
          float eastMask = smoothstep(238.0, 260.0, vTerrainWorldPos.x)
            * (1.0 - smoothstep(66.0, 108.0, abs(vTerrainWorldPos.z + 54.0)));
          if (eastMask > 0.001) {
            vec2 fp = vTerrainWorldPos.xz;
            float mossGrain = clamp(
              0.5 + 0.3 * sin(fp.x * 1.35 + cos(fp.y * 1.1) * 1.4) * cos(fp.y * 1.45 - sin(fp.x * 0.95)),
              0.0,
              1.0
            );
            vec3 darkHumus = mix(vec3(0.13, 0.14, 0.10), vec3(0.22, 0.25, 0.15), mossGrain);
            // Lighter wet riverbed stone & pale jade sand inside the sunlit Waterfall Grotto pool
            vec2 poolRel = (fp - vec2(340.0, -54.0)) / vec2(18.5, 22.5);
            float poolR = length(poolRel);
            float grottoShore = 1.0 - smoothstep(0.95, 1.45, poolR);
            float poolBed = (1.0 - smoothstep(0.60, 1.02, poolR)) * (1.0 - smoothstep(2.95, 3.25, vTerrainWorldPos.y));
            vec3 wetBasalt = mix(vec3(0.13, 0.16, 0.13), vec3(0.24, 0.28, 0.22), mossGrain);
            vec3 palePoolSand = mix(vec3(0.32, 0.46, 0.40), vec3(0.44, 0.58, 0.50), mossGrain);
            vec3 forestFloor = mix(darkHumus, wetBasalt, grottoShore * 0.84);
            forestFloor = mix(forestFloor, palePoolSand, poolBed * 0.85);
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, forestFloor, eastMask * 0.92);
          }

          // Transition northeast highlands (left of Dark Forest) smoothly into frost-rimed grass,
          // wind-sculpted winter snowdrifts, crystalline glints, and submerged Frozen Lake slate bed
          if (vTerrainWorldPos.x > 120.0 && vTerrainWorldPos.z < -64.0) {
            vec2 sp = vTerrainWorldPos.xz;
            float sEdge = sin(sp.x * 0.042 + 0.6) * 8.5 + cos(sp.y * 0.038 - 0.5) * 7.5 + sin((sp.x + sp.y) * 0.025) * 6.0;
            float sX = smoothstep(146.0, 194.0, sp.x + sEdge * 0.55);
            float sZ = smoothstep(96.0, 138.0, -sp.y - sEdge * 0.65);
            float sTrail = (1.0 - smoothstep(10.0, 26.0, abs(sp.x - 230.0))) * smoothstep(70.0, 108.0, -sp.y) * 0.85;
            float snowRaw = clamp(max(sX * sZ, sTrail), 0.0, 1.0);
            // Micro-mottled snowline breakup so frost creeps organically into grass patches
            float frostMottle = 0.5 + 0.3 * sin(sp.x * 0.42 + cos(sp.y * 0.38) * 1.8) + 0.2 * cos(sp.x * 1.1 - sp.y * 0.95);
            float snowCov = smoothstep(0.14, 0.72, snowRaw + (frostMottle - 0.5) * 0.26 * (1.0 - snowRaw));
            if (snowCov > 0.001) {
              // Wind-carved sastrugi snowdrift waves + subtle cool alpine glacier-blue hollow tints
              float driftA = 0.5 + 0.5 * sin(sp.x * 0.22 + sp.y * 0.14 + sin(sp.y * 0.07) * 2.1);
              float driftB = 0.5 + 0.5 * cos(sp.x * 0.68 - sp.y * 0.54 + driftA * 1.4);
              float powderGrain = 0.5 + 0.5 * sin(sp.x * 3.8 + sp.y * 3.1) * cos(sp.x * 4.7 - sp.y * 4.2);
              vec3 snowCrest = vec3(0.95, 0.97, 1.00);
              vec3 snowHollow = vec3(0.76, 0.85, 0.95);
              vec3 snowCol = mix(snowHollow, snowCrest, clamp(driftA * 0.62 + driftB * 0.26 + powderGrain * 0.12, 0.0, 1.0));
              // Delicate frosty ice-crystal micro-glint
              float sparkle = smoothstep(0.92, 0.995, powderGrain * (0.65 + 0.35 * driftB));
              snowCol += vec3(0.10, 0.11, 0.13) * sparkle;

              // Submerged dark glacial slate-blue lakebed beneath the translucent Frozen Lake ice
              vec2 flRel = (sp - vec2(256.0, -234.0)) / vec2(48.0, 36.0);
              float flR = length(flRel);
              float flBed = (1.0 - smoothstep(0.68, 1.08, flR)) * (1.0 - smoothstep(7.05, 7.45, vTerrainWorldPos.y));
              vec3 frozenBedCol = mix(vec3(0.09, 0.19, 0.28), vec3(0.20, 0.34, 0.44), driftB);
              snowCol = mix(snowCol, frozenBedCol, flBed * 0.92);

              // Frosted pale-sage grass edge right along the snowline perimeter
              vec3 frostGrass = mix(sampledDiffuseColor.rgb * vec3(0.94, 1.02, 1.08), snowCol, 0.45);
              vec3 winterGround = mix(frostGrass, snowCol, smoothstep(0.22, 0.68, snowCov));
              sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, winterGround, snowCov);
            }
          }

          diffuseColor *= sampledDiffuseColor;
        #endif`
      );
  };
  material.needsUpdate = true;
}

/**
 * Generates a tiny equirectangular sky/meadow IBL texture in <1ms on CPU,
 * giving realistic specular highlights on chitin and eyes without RoomEnvironment cubemap overhead.
 */
export function createMeadowEnvTexture(): THREE.DataTexture {
  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);

  const zenith = new THREE.Color('#7dd3fc');
  const horizon = new THREE.Color('#fef3c7');
  const ground = new THREE.Color('#4d7c0f');
  const sun = new THREE.Color('#fffbeb');
  const tmp = new THREE.Color();

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 = bottom, 1 = top (DataTexture flipY default false)
    const dirY = (v - 0.5) * 2;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      if (dirY >= 0) {
        tmp.lerpColors(horizon, zenith, Math.pow(dirY, 0.55));
        // Soft warm sun lobe in upper sky
        const sunDist = Math.hypot((u - 0.35) * 2.2, (dirY - 0.55) * 2.0);
        if (sunDist < 0.45) {
          tmp.lerp(sun, Math.pow(1 - sunDist / 0.45, 2) * 0.85);
        }
      } else {
        tmp.lerpColors(horizon, ground, Math.pow(-dirY, 0.5));
      }
      const idx = (y * width + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.clamp(tmp.r * 255, 0, 255));
      data[idx + 1] = Math.round(THREE.MathUtils.clamp(tmp.g * 255, 0, 255));
      data[idx + 2] = Math.round(THREE.MathUtils.clamp(tmp.b * 255, 0, 255));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface TreeGeometrySet {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
  dispose: () => void;
}

function prepareForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (nonIndexed !== geo) geo.dispose();
  if (nonIndexed.attributes.uv) {
    nonIndexed.deleteAttribute('uv');
  }
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  return nonIndexed;
}

/**
 * Builds a tapered, gently curving wood limb with bark fluting and vertex color shading.
 */
function buildTaperedBranch(
  points: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  radialSegs: number,
  tubularSegs: number,
  colorBottom: string,
  colorTop: string
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cBot = new THREE.Color(colorBottom);
  const cTop = new THREE.Color(colorTop);
  const tmpCol = new THREE.Color();
  const pt = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    // Gentle root flare near base (t < 0.18)
    const flare = t < 0.18 ? 1 + Math.pow(1 - t / 0.18, 2) * 0.38 : 1;
    const radius = THREE.MathUtils.lerp(baseRadius, tipRadius, Math.pow(t, 0.85)) * flare;
    tmpCol.lerpColors(cBot, cTop, t);

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const flute = 1 + 0.08 * Math.sin(ang * 3 + t * 5.0);
      const r = radius * flute;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      const vx = pt.x + r * (cosA * N.x + sinA * B.x);
      const vy = pt.y + r * (cosA * N.y + sinA * B.y);
      const vz = pt.z + r * (cosA * N.z + sinA * B.z);
      positions.push(vx, vy, vz);

      const barkTone = 0.88 + 0.18 * (0.5 + 0.5 * Math.sin(ang * 2 + t * 8.0));
      colors.push(tmpCol.r * barkTone, tmpCol.g * barkTone, tmpCol.b * barkTone);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return prepareForMerge(geo);
}

/**
 * Paints a lush, painterly cluster of overlapping broadleaf oak/meadow leaves onto
 * an alpha-tested 256x256 texture with crisp leafy perimeter silhouettes and sunlit gaps.
 */
export function createLeafClusterTexture(): THREE.Texture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(77813);

  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  const drawLeaf = (
    x: number,
    y: number,
    ang: number,
    len: number,
    wid: number,
    fill: string,
    highlight: string
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.52);
    ctx.bezierCurveTo(wid * 0.95, -len * 0.3, wid * 0.9, len * 0.28, 0, len * 0.52);
    ctx.bezierCurveTo(-wid * 0.9, len * 0.28, -wid * 0.95, -len * 0.3, 0, -len * 0.52);
    ctx.closePath();
    ctx.fill();

    // Subtle sunlit upper-half sheen / midrib accent
    ctx.strokeStyle = highlight;
    ctx.lineWidth = Math.max(1.2, wid * 0.1);
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.36);
    ctx.lineTo(0, len * 0.34);
    ctx.stroke();

    ctx.restore();
  };

  // 1. Soft dense inner foliage core (high-value neutral-sage so vertexColors + instance tints carry the hue cleanly)
  const coreLeaves = 22;
  for (let i = 0; i < coreLeaves; i++) {
    const a = (i / coreLeaves) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const r = rng() * size * 0.16;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const len = 46 + rng() * 24;
    const wid = 24 + rng() * 14;
    const shade = 0.8 + rng() * 0.14;
    const rC = Math.round(212 * shade);
    const gC = Math.round(224 * shade);
    const bC = Math.round(196 * shade);
    drawLeaf(x, y, a + (rng() - 0.5) * 0.8, len, wid, `rgb(${rC},${gC},${bC})`, 'rgba(242,250,232,0.22)');
  }

  // 2. Mid-ring overlapping painterly leaves
  const midLeaves = 30;
  for (let i = 0; i < midLeaves; i++) {
    const a = (i / midLeaves) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const r = size * (0.14 + rng() * 0.15);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const len = 40 + rng() * 22;
    const wid = 20 + rng() * 11;
    const shade = 0.88 + rng() * 0.12;
    const rC = Math.min(255, Math.round(234 * shade));
    const gC = Math.min(255, Math.round(244 * shade));
    const bC = Math.min(255, Math.round(220 * shade));
    drawLeaf(x, y, a + Math.PI * 0.5 + (rng() - 0.5) * 0.7, len, wid, `rgb(${rC},${gC},${bC})`, 'rgba(250,255,240,0.28)');
  }

  // 3. Outer silhouetted crown leaves radiating cleanly outward with natural dappled gaps
  const outerLeaves = 24;
  for (let i = 0; i < outerLeaves; i++) {
    const a = (i / outerLeaves) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const r = size * (0.24 + rng() * 0.11);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const len = 34 + rng() * 18;
    const wid = 16 + rng() * 9;
    const shade = 0.94 + rng() * 0.08;
    const rC = Math.min(255, Math.round(246 * shade));
    const gC = Math.min(255, Math.round(252 * shade));
    const bC = Math.min(255, Math.round(234 * shade));
    drawLeaf(x, y, a + Math.PI * 0.5 + (rng() - 0.5) * 0.45, len, wid, `rgb(${rC},${gC},${bC})`, 'rgba(255,255,246,0.34)');
  }

  const tex = createTextureFromCanvas(canvas, THREE.SRGBColorSpace, IS_MOBILE_DEVICE ? 1 : 2, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates a soft, organically feathered ambient-occlusion ground contact shadow texture
 * for trees, boulders, and fern clusters (works identically on desktop and shadowless mobile).
 */
export function createContactShadowTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Primary soft radial ambient occlusion pool
  const mainGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.47);
  mainGrad.addColorStop(0.0, 'rgba(18, 30, 12, 0.72)');
  mainGrad.addColorStop(0.28, 'rgba(22, 35, 15, 0.52)');
  mainGrad.addColorStop(0.58, 'rgba(26, 40, 18, 0.24)');
  mainGrad.addColorStop(0.84, 'rgba(28, 42, 20, 0.06)');
  mainGrad.addColorStop(1.0, 'rgba(28, 42, 20, 0.0)');
  ctx.fillStyle = mainGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle organic canopy-dapple lobes so wide tree shadows feel natural rather than geometric circles
  const rng = mulberry32(55109);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    const dist = size * (0.12 + rng() * 0.12);
    const lx = cx + Math.cos(ang) * dist;
    const ly = cy + Math.sin(ang) * dist;
    const lr = size * (0.16 + rng() * 0.08);
    const lobeGrad = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
    lobeGrad.addColorStop(0, 'rgba(18, 30, 12, 0.14)');
    lobeGrad.addColorStop(1, 'rgba(18, 30, 12, 0.0)');
    ctx.fillStyle = lobeGrad;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = createTextureFromCanvas(canvas, THREE.SRGBColorSpace, 1, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Natural meadow broadleaf oak/maple tree (curved trunk+boughs + lush clustered leaf cards
 * shaded with smooth spherical canopy normals so crowns blend softly into the sky and meadow).
 */
export function createBroadleafTreeGeometries(): TreeGeometrySet {
  const rng = mulberry32(314159);
  const trunkParts: THREE.BufferGeometry[] = [];

  // Main gently curving trunk
  trunkParts.push(
    buildTaperedBranch(
      [
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(0.08, 1.4, -0.05),
        new THREE.Vector3(-0.04, 3.1, 0.08),
        new THREE.Vector3(0.05, 4.9, -0.04),
      ],
      0.44,
      0.16,
      7,
      6,
      '#3c2a1d',
      '#614934'
    )
  );

  // 5 spreading primary boughs reaching out into the crown
  const boughSpecs = [
    { ang: 0.25, len: 2.65, startY: 2.9, endY: 5.5 },
    { ang: 1.55, len: 2.45, startY: 3.15, endY: 5.8 },
    { ang: 2.75, len: 2.75, startY: 2.85, endY: 5.3 },
    { ang: 4.05, len: 2.5, startY: 3.3, endY: 6.1 },
    { ang: 5.25, len: 2.35, startY: 3.05, endY: 5.65 },
  ];

  const boughTips: THREE.Vector3[] = [];
  for (const spec of boughSpecs) {
    const cx = Math.cos(spec.ang);
    const cz = Math.sin(spec.ang);
    const mid = new THREE.Vector3(cx * spec.len * 0.55, (spec.startY + spec.endY) * 0.52, cz * spec.len * 0.55);
    const tip = new THREE.Vector3(cx * spec.len, spec.endY, cz * spec.len);
    boughTips.push(tip);

    trunkParts.push(
      buildTaperedBranch(
        [new THREE.Vector3(0, spec.startY, 0), mid, tip],
        0.19,
        0.06,
        5,
        4,
        '#4f3a29',
        '#6e543d'
      )
    );
  }

  // Layered canopy cluster centers around bough tips + upper crown dome
  const clusterCenters: { pos: THREE.Vector3; rad: number }[] = [
    { pos: new THREE.Vector3(0, 6.75, 0), rad: 2.35 },
    { pos: new THREE.Vector3(0.4, 7.75, -0.3), rad: 1.9 },
    { pos: new THREE.Vector3(-0.75, 7.35, 0.55), rad: 1.8 },
    { pos: new THREE.Vector3(0.0, 5.75, 0.0), rad: 1.95 }, // lush inner core
  ];

  for (let i = 0; i < boughTips.length; i++) {
    const tip = boughTips[i];
    clusterCenters.push({
      pos: tip.clone().add(new THREE.Vector3(0, 0.45, 0)),
      rad: 1.85 + rng() * 0.35,
    });
    clusterCenters.push({
      pos: tip.clone().multiplyScalar(1.24).setY(tip.y - 0.1 + rng() * 0.55),
      rad: 1.48 + rng() * 0.32,
    });
    clusterCenters.push({
      pos: tip.clone().multiplyScalar(0.64).setY(tip.y + 1.2 + rng() * 0.45),
      rad: 1.55 + rng() * 0.3,
    });
  }

  // Build crossed, tilted painterly leaf cards with unified spherical canopy normals
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const deepShadowCol = new THREE.Color('#2c581c');
  const midLeafCol = new THREE.Color('#4f8a2a');
  const sunlitTipCol = new THREE.Color('#86be40');
  const warmHighlightCol = new THREE.Color('#a7d454');
  const sunDir = new THREE.Vector3(32, 22, 18).normalize();
  const crownCenter = new THREE.Vector3(0, 6.05, 0);
  const tmpCol = new THREE.Color();
  const qRot = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const cornerVec = new THREE.Vector3();
  const normVec = new THREE.Vector3();

  const cardsPerCluster = IS_MOBILE_DEVICE ? 3 : 5;
  const quadCorners: [number, number][] = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const uvVariants: [number, number][][] = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
    [
      [1, 1],
      [0, 1],
      [0, 0],
      [1, 0],
    ],
    [
      [0, 1],
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  ];

  let vertCursor = 0;

  for (let c = 0; c < clusterCenters.length; c++) {
    const { pos: center, rad } = clusterCenters[c];
    for (let k = 0; k < cardsPerCluster; k++) {
      // Spread crossed cards cleanly at ~60°/72° yaw intervals plus varied organic pitch/roll
      const yaw = (k / cardsPerCluster) * Math.PI + (rng() - 0.5) * 0.42 + c * 0.55;
      const pitch = k === cardsPerCluster - 1 ? Math.PI * 0.38 + (rng() - 0.5) * 0.25 : (rng() - 0.5) * 0.65;
      const roll = (rng() - 0.5) * 0.48;
      euler.set(pitch, yaw, roll, 'YXZ');
      qRot.setFromEuler(euler);

      const jitterR = k === 0 ? 0.12 : rad * 0.46;
      const ox = center.x + (rng() - 0.5) * jitterR;
      const oy = center.y + (rng() - 0.5) * jitterR * 0.68;
      const oz = center.z + (rng() - 0.5) * jitterR;

      const cardW = rad * (1.42 + rng() * 0.36);
      const cardH = rad * (1.26 + rng() * 0.32);
      const cardTintJitter = 0.92 + rng() * 0.16;
      const uvSet = uvVariants[(c + k) % uvVariants.length];

      for (let q = 0; q < 4; q++) {
        cornerVec.set(quadCorners[q][0] * cardW, quadCorners[q][1] * cardH, 0).applyQuaternion(qRot);
        const wx = ox + cornerVec.x;
        const wy = oy + cornerVec.y;
        const wz = oz + cornerVec.z;
        positions.push(wx, wy, wz);
        uvs.push(uvSet[q][0], uvSet[q][1]);

        // Smooth outward spherical canopy normal (biased gently skyward for lush soft shading)
        normVec
          .set(wx - crownCenter.x, (wy - crownCenter.y) * 1.15 + 0.9, wz - crownCenter.z)
          .normalize();
        normals.push(normVec.x, normVec.y, normVec.z);

        const crownHeight = THREE.MathUtils.clamp((wy - 4.1) / 4.9, 0, 1);
        const radialOut = THREE.MathUtils.clamp(Math.hypot(wx, wz) / 4.3, 0, 1);
        const sunBias = normVec.dot(sunDir);
        const lightFactor = THREE.MathUtils.clamp(
          crownHeight * 0.56 + radialOut * 0.16 + (sunBias * 0.5 + 0.5) * 0.34,
          0,
          1
        );

        if (lightFactor < 0.4) {
          tmpCol.lerpColors(deepShadowCol, midLeafCol, lightFactor / 0.4);
        } else if (lightFactor < 0.78) {
          tmpCol.lerpColors(midLeafCol, sunlitTipCol, (lightFactor - 0.4) / 0.38);
        } else {
          tmpCol.lerpColors(sunlitTipCol, warmHighlightCol, (lightFactor - 0.78) / 0.22);
        }
        colors.push(
          Math.min(1, tmpCol.r * cardTintJitter),
          Math.min(1, tmpCol.g * cardTintJitter),
          Math.min(1, tmpCol.b * cardTintJitter)
        );
      }

      indices.push(
        vertCursor + 0,
        vertCursor + 1,
        vertCursor + 2,
        vertCursor + 0,
        vertCursor + 2,
        vertCursor + 3
      );
      vertCursor += 4;
    }
  }

  const trunk = mergeGeometries(trunkParts, false);
  trunkParts.forEach((p) => p.dispose());
  trunk.computeVertexNormals();

  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  foliage.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  foliage.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  foliage.setIndex(indices);

  return {
    trunk,
    foliage,
    dispose: () => {
      trunk.dispose();
      foliage.dispose();
    },
  };
}

/**
 * Natural hillside spruce/pine conifer tree with layered scalloped needle bough tiers.
 */
export function createConiferTreeGeometries(): TreeGeometrySet {
  const trunk = buildTaperedBranch(
    [
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0.03, 2.5, -0.02),
      new THREE.Vector3(-0.02, 5.8, 0.02),
      new THREE.Vector3(0, 8.8, 0),
    ],
    0.34,
    0.06,
    6,
    5,
    '#382519',
    '#573d2b'
  );

  const foliageParts: THREE.BufferGeometry[] = [];
  const tierCount = 7;
  const darkPine = new THREE.Color('#1c3c21');
  const midPine = new THREE.Color('#356330');
  const sunlitPine = new THREE.Color('#5a8c43');
  const tmpCol = new THREE.Color();

  for (let t = 0; t < tierCount; t++) {
    const frac = t / (tierCount - 1);
    const tierY = 2.25 + frac * 7.15;
    const radius = THREE.MathUtils.lerp(2.95, 0.72, Math.pow(frac, 0.88));
    const height = THREE.MathUtils.lerp(2.45, 1.85, frac);
    const radialSegs = t < 4 ? 10 : 8;

    const cone = new THREE.ConeGeometry(radius, height, radialSegs, 2, false);
    const nonIdx = prepareForMerge(cone);
    const pAttr = nonIdx.attributes.position;
    const cols = new Float32Array(pAttr.count * 3);
    const yawOffset = t * 0.68;

    for (let v = 0; v < pAttr.count; v++) {
      let vx = pAttr.getX(v);
      let vy = pAttr.getY(v);
      let vz = pAttr.getZ(v);

      const ang = Math.atan2(vz, vx);
      const r = Math.hypot(vx, vz);
      const localH = THREE.MathUtils.clamp((vy + height * 0.5) / height, 0, 1);

      // Scalloped bough branches + natural downward tip droop around rim
      if (r > 0.05) {
        const lobe = 1 + 0.19 * Math.sin(ang * 5 + yawOffset) + 0.09 * Math.cos(ang * 3 - t);
        vx *= lobe;
        vz *= lobe;
        if (localH < 0.35) {
          vy -= (1 - localH / 0.35) * 0.28 * (0.65 + 0.35 * Math.sin(ang * 5 + yawOffset));
        }
      }

      // Apply tier rotation
      const cosY = Math.cos(yawOffset);
      const sinY = Math.sin(yawOffset);
      const rx = vx * cosY - vz * sinY;
      const rz = vx * sinY + vz * cosY;
      pAttr.setXYZ(v, rx, vy + tierY, rz);

      const light = THREE.MathUtils.clamp(frac * 0.45 + localH * 0.55, 0, 1);
      if (light < 0.45) {
        tmpCol.lerpColors(darkPine, midPine, light / 0.45);
      } else {
        tmpCol.lerpColors(midPine, sunlitPine, (light - 0.45) / 0.55);
      }
      cols[v * 3] = tmpCol.r;
      cols[v * 3 + 1] = tmpCol.g;
      cols[v * 3 + 2] = tmpCol.b;
    }

    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    nonIdx.computeVertexNormals();
    foliageParts.push(nonIdx);
  }

  const foliage = mergeGeometries(foliageParts, false);
  foliageParts.forEach((p) => p.dispose());
  foliage.computeVertexNormals();

  return {
    trunk,
    foliage,
    dispose: () => {
      trunk.dispose();
      foliage.dispose();
    },
  };
}

export interface MeadowTreePlacement {
  x: number;
  z: number;
  species: 'broadleaf' | 'conifer';
  scale: number;
  rotY: number;
  leanX: number;
  leanZ: number;
  tint: string;
}

/**
 * Deterministically places scenic framing trees near the clearing ridges and natural
 * copses/groves across the expanded rolling hills and valleys.
 */
export function generateMeadowTrees(
  shadeSpots: { pos: number[]; radius: number }[],
  maxTrees: number
): MeadowTreePlacement[] {
  const rng = mulberry32(902107);
  const placements: MeadowTreePlacement[] = [];

  const broadleafTints = ['#ffffff', '#f5fadf', '#e8f5da', '#faf4d8', '#dff0d5'];
  const coniferTints = ['#ffffff', '#eef6ea', '#e2f0e4', '#f2f7e8'];

  const canPlace = (x: number, z: number, minTreeGap: number): boolean => {
    if (Math.abs(x) > 282 || Math.abs(z) > 282) return false;
    if (Math.hypot(x, z) < 35) return false;
    if (isInsidePond(x, z, 4.5)) return false;
    if (isInsideAlpineLake(x, z, 18.0)) return false;
    if (isOnWoodStructure(x, z, 5.5)) return false;
    if (isInsideDarkForest(x, z, 8.0)) return false;
    if (isInsideSnowRegion(x, z, 8.0)) return false;
    if (getDistanceToFootpath(x, z) < 4.6) return false;
    if (getDistanceToSnowTrail(x, z) < 4.6) return false;
    for (let i = 0; i < shadeSpots.length; i++) {
      const s = shadeSpots[i];
      if (Math.hypot(x - s.pos[0], z - s.pos[2]) < s.radius + 4.8) return false;
    }
    for (let i = 0; i < placements.length; i++) {
      if (Math.hypot(x - placements[i].x, z - placements[i].z) < minTreeGap) return false;
    }
    return true;
  };

  const addTree = (x: number, z: number, species: 'broadleaf' | 'conifer', scale: number, minGap: number) => {
    if (placements.length >= maxTrees) return false;
    if (!canPlace(x, z, minGap)) return false;
    const palette = species === 'broadleaf' ? broadleafTints : coniferTints;
    placements.push({
      x,
      z,
      species,
      scale,
      rotY: rng() * Math.PI * 2,
      leanX: (rng() - 0.5) * 0.055,
      leanZ: (rng() - 0.5) * 0.055,
      tint: palette[Math.floor(rng() * palette.length)],
    });
    return true;
  };

  // Scenic framing ridge trees visible right from the starting meadow clearing (camera looks toward -X, -Z)
  const framingTrees: [number, number, 'broadleaf' | 'conifer', number][] = [
    [-48, -56, 'broadleaf', 1.25],
    [-64, -44, 'conifer', 1.18],
    [-34, -74, 'broadleaf', 1.1],
    [-82, -88, 'conifer', 1.32],
    [-92, -62, 'broadleaf', 1.28],
    [-16, -62, 'conifer', 1.05],
    [-68, -14, 'broadleaf', 1.15],
    [42, -52, 'broadleaf', 1.18],
    [-54, 46, 'conifer', 1.22],
    [52, 42, 'broadleaf', 1.15],
  ];
  for (const [fx, fz, sp, sc] of framingTrees) {
    addTree(fx, fz, sp, sc, 8.5);
  }

  // Natural hilltop groves & valley copses spread across the entire playable meadow & distant ridges
  const groveCount = Math.max(12, Math.floor(maxTrees / 3.2));
  for (let g = 0; g < groveCount && placements.length < maxTrees; g++) {
    const angle = (g / groveCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const dist = 58 + Math.sqrt((g + 0.4) / groveCount) * 218 + (rng() - 0.5) * 22;
    const gx = Math.cos(angle) * dist;
    const gz = Math.sin(angle) * dist;
    const groveSpeciesBias = rng();
    const members = 2 + Math.floor(rng() * 4);

    for (let m = 0; m < members && placements.length < maxTrees; m++) {
      const mAng = rng() * Math.PI * 2;
      const mDist = m === 0 ? 0 : 7.5 + rng() * 16;
      const tx = gx + Math.cos(mAng) * mDist;
      const tz = gz + Math.sin(mAng) * mDist;
      const species: 'broadleaf' | 'conifer' =
        groveSpeciesBias < 0.35
          ? 'conifer'
          : groveSpeciesBias > 0.72
          ? 'broadleaf'
          : rng() < 0.52
          ? 'broadleaf'
          : 'conifer';
      const scale = 0.88 + rng() * 0.68;
      addTree(tx, tz, species, scale, 7.5);
    }
  }

  // Fill any remaining slots with solitary meadow trees
  let safety = 0;
  while (placements.length < maxTrees && safety < maxTrees * 6) {
    safety++;
    const ang = rng() * Math.PI * 2;
    const dist = 48 + Math.sqrt(rng()) * 225;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const species: 'broadleaf' | 'conifer' = rng() < 0.58 ? 'broadleaf' : 'conifer';
    addTree(x, z, species, 0.85 + rng() * 0.65, 9.5);
  }

  return placements;
}

