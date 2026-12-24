import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createTextureFromCanvas } from '../utils/device';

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
      const y = t * hScale;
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
export function applyMeadowWind(
  material: THREE.MeshStandardMaterial,
  windUniforms: { uTime: { value: number }; uFocus?: { value: THREE.Vector2 } },
  swayStrength = 0.13,
  _cacheSuffix = 'grass',
  fadeEnd = 0
): void {
  material.customProgramCacheKey = () => 'meadow-wind-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = { value: swayStrength };
    shader.uniforms.uWindFocus = windUniforms.uFocus ?? { value: new THREE.Vector2(0, 0) };
    shader.uniforms.uFadeEnd = { value: fadeEnd };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform vec2 uWindFocus;
        uniform float uFadeEnd;`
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
        float windH = pow(max(clamp(position.y, 0.0, 2.0), 0.0001), 1.55);
        float gustWave = sin(uWindTime * 1.45 + windWorldXZ.x * 0.24 + windWorldXZ.y * 0.18);
        float microFlutter = cos(uWindTime * 3.1 + windWorldXZ.x * 0.85 - windWorldXZ.y * 0.72) * 0.35;
        float sway = (gustWave + microFlutter) * uWindStrength * windH * fadeScale;
        transformed.x += sway;
        transformed.z += sway * 0.55;`
      );
  };
  material.needsUpdate = true;
}

/**
 * Eliminates ground texture tiling by blending three rotated, incommensurate UV scales
 * of the terrain map and layering subtle aperiodic world-space meadow color drifts.
 */
export function applyAntiTileTerrain(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'meadow-terrain-antitile-v1';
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
