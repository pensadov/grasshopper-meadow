import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface GrasshopperMorphPalette {
  name: string;
  cranium: string;
  pronotum: string;
  pronotumStripe: string;
  dorsalCarina: string;
  tergite: string;
  belly: string;
  femurTop: string;
  femurSide: string;
  tibiaBase: string;
  tibiaTip: string;
  tegmenBase: string;
  tegmenSpot: string;
  eyeBase: string;
}

export const MORPH_PALETTES: GrasshopperMorphPalette[] = [
  {
    // Classic Meadow Grasshopper (Green-Olive dorsal, warm straw flanks, coral-amber hind tibiae)
    name: 'Meadow Olive',
    cranium: '#5f7e22',
    pronotum: '#53721b',
    pronotumStripe: '#d4cc8e',
    dorsalCarina: '#33460e',
    tergite: '#698229',
    belly: '#b5b874',
    femurTop: '#5c7c20',
    femurSide: '#9ba94e',
    tibiaBase: '#7c8f32',
    tibiaTip: '#a9512d',
    tegmenBase: '#6b7e34',
    tegmenSpot: '#2d3315',
    eyeBase: '#4c381a',
  },
  {
    // Vibrant Spring Green Morph (Omocestus / Chorthippus viridulus)
    name: 'Emerald Meadow',
    cranium: '#4d7c1e',
    pronotum: '#436e17',
    pronotumStripe: '#dce0a4',
    dorsalCarina: '#2b470c',
    tergite: '#5d8428',
    belly: '#c2c886',
    femurTop: '#4e791c',
    femurSide: '#8ea848',
    tibiaBase: '#6e8a2e',
    tibiaTip: '#995f2c',
    tegmenBase: '#617a32',
    tegmenSpot: '#2a3314',
    eyeBase: '#3c2e16',
  },
  {
    // Dry Grass / Straw Ochre Morph (Acridid autumn camouflage)
    name: 'Ochre Straw',
    cranium: '#8c7d3c',
    pronotum: '#7d6e30',
    pronotumStripe: '#e5d9a8',
    dorsalCarina: '#4a3d16',
    tergite: '#8f7d3c',
    belly: '#cfc28f',
    femurTop: '#877836',
    femurSide: '#b8a863',
    tibiaBase: '#9e8c45',
    tibiaTip: '#b84928',
    tegmenBase: '#8c7a45',
    tegmenSpot: '#382c16',
    eyeBase: '#573a18',
  },
  {
    // Russet Sage Morph (Mixed woodland/grassland)
    name: 'Russet Sage',
    cranium: '#697434',
    pronotum: '#5b6629',
    pronotumStripe: '#d9caa0',
    dorsalCarina: '#3a3c16',
    tergite: '#727538',
    belly: '#bdb784',
    femurTop: '#667131',
    femurSide: '#a59e5a',
    tibiaBase: '#877d3d',
    tibiaTip: '#b04224',
    tegmenBase: '#786e3c',
    tegmenSpot: '#2f2614',
    eyeBase: '#453019',
  },
];

// Deterministic PRNG so procedural textures are consistent & sharp
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GrasshopperTextureSet {
  chitinBump?: THREE.CanvasTexture;
  chitinRoughness?: THREE.CanvasTexture;
  pronotumMap: THREE.CanvasTexture;
  craniumMap: THREE.CanvasTexture;
  abdomenMap: THREE.CanvasTexture;
  eyeMap: THREE.CanvasTexture;
  eyeBump?: THREE.CanvasTexture;
  tegmenMap: THREE.CanvasTexture;
  tegmenBump?: THREE.CanvasTexture;
  femurMap: THREE.CanvasTexture;
  femurBump?: THREE.CanvasTexture;
  tibiaMap: THREE.CanvasTexture;
}

interface ExtraHardSharedBumpMaps {
  chitinBump: THREE.CanvasTexture;
  chitinRoughness: THREE.CanvasTexture;
  eyeBump: THREE.CanvasTexture;
}

const textureCache = new Map<string, GrasshopperTextureSet>();
let sharedBumpCache: ExtraHardSharedBumpMaps | null = null;

function createTiledHexPatternCanvas(size: number, drawCell: (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => void): HTMLCanvasElement {
  const hexR = 3.2;
  const hexH = hexR * Math.sqrt(3);
  const tileW = Math.round(hexR * 3);
  const tileH = Math.round(hexH);
  const tile = document.createElement('canvas');
  tile.width = tileW;
  tile.height = tileH;
  const tCtx = tile.getContext('2d')!;
  const centers: [number, number][] = [
    [0, 0],
    [tileW, 0],
    [0, tileH],
    [tileW, tileH],
    [tileW * 0.5, tileH * 0.5],
  ];
  centers.forEach(([cx, cy]) => drawCell(tCtx, cx, cy, hexR));
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  return out;
}

function getSharedExtraHardBumpMaps(maxAnisotropy: number): ExtraHardSharedBumpMaps {
  if (sharedBumpCache) return sharedBumpCache;
  const rand = mulberry32(99173);

  const prepDataTex = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (repeatX > 1 || repeatY > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  };

  // Shared chitin bump & roughness (128x128)
  const chitinBumpCanvas = document.createElement('canvas');
  chitinBumpCanvas.width = 128;
  chitinBumpCanvas.height = 128;
  const cbCtx = chitinBumpCanvas.getContext('2d')!;
  cbCtx.scale(0.5, 0.5);
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);

  const chitinRoughCanvas = document.createElement('canvas');
  chitinRoughCanvas.width = 128;
  chitinRoughCanvas.height = 128;
  const crCtx = chitinRoughCanvas.getContext('2d')!;
  crCtx.scale(0.5, 0.5);
  crCtx.fillStyle = '#707070';
  crCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 650; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.7 + rand() * 1.4;
    const v = Math.floor(85 + rand() * 85);
    cbCtx.fillStyle = `rgb(${v},${v},${v})`;
    cbCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const rv = Math.floor(75 + rand() * 95);
    crCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    crCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }
  cbCtx.strokeStyle = 'rgba(55,55,55,0.18)';
  cbCtx.lineWidth = 0.7;
  for (let i = 0; i < 40; i++) {
    const y = rand() * 256;
    cbCtx.beginPath();
    cbCtx.moveTo(0, y);
    cbCtx.lineTo(256, y + (rand() - 0.5) * 6);
    cbCtx.stroke();
  }

  // Shared hexagonal ommatidia bump map using fast tiled pattern
  const hexR = 3.2;
  const hexH = hexR * Math.sqrt(3);
  const tileW = Math.max(6, Math.round(hexR * 3));
  const tileH = Math.max(4, Math.round(hexH));
  const tile = document.createElement('canvas');
  tile.width = tileW;
  tile.height = tileH;
  const tileCtx = tile.getContext('2d')!;
  tileCtx.fillStyle = '#505050';
  tileCtx.fillRect(0, 0, tileW, tileH);
  [
    [0, 0],
    [tileW, 0],
    [0, tileH],
    [tileW, tileH],
    [tileW * 0.5, tileH * 0.5],
  ].forEach(([cx, cy]) => {
    const g = tileCtx.createRadialGradient(cx, cy, 0, cx, cy, hexR * 0.9);
    g.addColorStop(0, '#f2f2f2');
    g.addColorStop(0.75, '#999999');
    g.addColorStop(1, '#303030');
    tileCtx.fillStyle = g;
    tileCtx.beginPath();
    tileCtx.arc(cx, cy, hexR * 0.88, 0, Math.PI * 2);
    tileCtx.fill();
  });

  const eyeBumpCanvas = createTiledHexPatternCanvas(256, () => {});
  const ebCtx = eyeBumpCanvas.getContext('2d')!;
  const pat = ebCtx.createPattern(tile, 'repeat');
  if (pat) {
    ebCtx.fillStyle = pat;
    ebCtx.fillRect(0, 0, 256, 256);
  }

  sharedBumpCache = {
    chitinBump: prepDataTex(chitinBumpCanvas, 3, 3),
    chitinRoughness: prepDataTex(chitinRoughCanvas, 3, 3),
    eyeBump: prepDataTex(eyeBumpCanvas),
  };
  return sharedBumpCache;
}

export function getGrasshopperTextures(
  morphIndex: number,
  maxAnisotropy = 8,
  includeBump = true
): GrasshopperTextureSet {
  const idx = ((morphIndex % MORPH_PALETTES.length) + MORPH_PALETTES.length) % MORPH_PALETTES.length;
  const cacheKey = `${idx}:${includeBump ? 1 : 0}`;
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;

  const pal = MORPH_PALETTES[idx];
  const rand = mulberry32(104729 + idx * 7919);

  const prepColorTex = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (repeatX > 1 || repeatY > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  };

  const prepDataTex = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (repeatX > 1 || repeatY > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  };

  const isMobile =
    typeof window !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth <= 1024));
  const texScale = includeBump ? (isMobile ? 0.25 : 0.5) : isMobile ? 0.125 : 0.25;
  const createScaledCanvas = (w: number, h: number, scale = texScale) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(32, Math.round(w * scale));
    canvas.height = Math.max(16, Math.round(h * scale));
    const ctx = canvas.getContext('2d')!;
    if (scale !== 1) ctx.scale(scale, scale);
    return { canvas, ctx };
  };

  // 2. Pronotum Texture (U = longitudinal front->back, V = circumferential around saddle: 0.5 = dorsal ridge, 0/1 = lower lateral lobes)
  const { canvas: pronotumCanvas, ctx: pCtx } = createScaledCanvas(512, 512);
  const pGrad = pCtx.createLinearGradient(0, 0, 0, 512);
  pGrad.addColorStop(0.0, pal.belly);
  pGrad.addColorStop(0.18, pal.pronotum);
  pGrad.addColorStop(0.5, pal.pronotum);
  pGrad.addColorStop(0.82, pal.pronotum);
  pGrad.addColorStop(1.0, pal.belly);
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 512, 512);

  // Dark post-ocular longitudinal band on both flanks (classic grasshopper lateral mark)
  pCtx.fillStyle = 'rgba(28, 32, 12, 0.58)';
  pCtx.fillRect(0, 125, 512, 46);
  pCtx.fillRect(0, 341, 512, 46);

  // Pale cream-ochre lateral carinae & lower marginal rim
  pCtx.fillStyle = pal.pronotumStripe;
  pCtx.globalAlpha = 0.65;
  pCtx.fillRect(0, 170, 512, 14);
  pCtx.fillRect(0, 328, 512, 14);
  pCtx.fillRect(0, 18, 512, 18);
  pCtx.fillRect(0, 476, 512, 18);
  pCtx.globalAlpha = 1.0;

  // Median dorsal carina highlight/shadow
  pCtx.fillStyle = pal.dorsalCarina;
  pCtx.fillRect(0, 248, 512, 16);

  // Transverse sulci dark creases
  [165, 245, 325].forEach((sx) => {
    pCtx.strokeStyle = 'rgba(20, 26, 8, 0.55)';
    pCtx.lineWidth = 4;
    pCtx.beginPath();
    pCtx.moveTo(sx, 40);
    pCtx.lineTo(sx + 10, 472);
    pCtx.stroke();
  });

  // Organic fine speckling on pronotum
  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    pCtx.fillStyle = rand() > 0.5 ? 'rgba(20, 28, 8, 0.25)' : 'rgba(220, 225, 170, 0.16)';
    pCtx.beginPath();
    pCtx.arc(x, y, 0.8 + rand() * 2.2, 0, Math.PI * 2);
    pCtx.fill();
  }

  // 3. Cranium Texture (U = front frons -> back occiput, V = 0.5 dorsal vertex, 0.25/0.75 cheeks, 0/1 throat/mouth)
  const { canvas: craniumCanvas, ctx: cCtx } = createScaledCanvas(256, 256);
  const cGrad = cCtx.createLinearGradient(0, 0, 0, 256);
  cGrad.addColorStop(0.0, pal.belly);
  cGrad.addColorStop(0.25, pal.cranium);
  cGrad.addColorStop(0.5, pal.pronotum);
  cGrad.addColorStop(0.75, pal.cranium);
  cGrad.addColorStop(1.0, pal.belly);
  cCtx.fillStyle = cGrad;
  cCtx.fillRect(0, 0, 256, 256);
  // Subtle dark post-ocular / subocular stripes matching pronotum flank stripe
  cCtx.fillStyle = 'rgba(24, 28, 10, 0.48)';
  cCtx.fillRect(90, 56, 166, 24);
  cCtx.fillRect(90, 176, 166, 24);
  // Pale frontal costa ridge highlight
  cCtx.fillStyle = pal.pronotumStripe;
  cCtx.globalAlpha = 0.3;
  cCtx.fillRect(0, 118, 90, 20);
  cCtx.globalAlpha = 1.0;
  for (let i = 0; i < 320; i++) {
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(18, 24, 8, 0.22)' : 'rgba(215, 220, 160, 0.14)';
    cCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  // 4. Abdomen Texture (U = segment length front->back, V = circumference around abdomen: 0.5 = dorsal, 0/1 = ventral)
  const { canvas: abdomenCanvas, ctx: aCtx } = createScaledCanvas(512, 256);
  const aGrad = aCtx.createLinearGradient(0, 0, 0, 256);
  aGrad.addColorStop(0.0, pal.belly);
  aGrad.addColorStop(0.24, pal.belly);
  aGrad.addColorStop(0.32, pal.tergite);
  aGrad.addColorStop(0.5, pal.dorsalCarina);
  aGrad.addColorStop(0.68, pal.tergite);
  aGrad.addColorStop(0.76, pal.belly);
  aGrad.addColorStop(1.0, pal.belly);
  aCtx.fillStyle = aGrad;
  aCtx.fillRect(0, 0, 512, 256);

  // Dark lateral pleural band + intersegmental rings (9 segments)
  aCtx.fillStyle = 'rgba(30, 35, 14, 0.48)';
  aCtx.fillRect(0, 68, 512, 14);
  aCtx.fillRect(0, 174, 512, 14);

  for (let s = 1; s < 10; s++) {
    const sx = (s / 10) * 512;
    // Intersegmental membrane shadow
    aCtx.fillStyle = 'rgba(20, 24, 8, 0.55)';
    aCtx.fillRect(sx - 3, 0, 5, 256);
    // Pale posterior margin of each tergite
    aCtx.fillStyle = 'rgba(230, 225, 170, 0.25)';
    aCtx.fillRect(sx - 7, 45, 4, 166);
    // Spiracle dot on pleural fold
    if (s <= 8) {
      aCtx.fillStyle = '#18180c';
      aCtx.beginPath();
      aCtx.arc(sx - 24, 76, 3.2, 0, Math.PI * 2);
      aCtx.arc(sx - 24, 180, 3.2, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  // 5. Compound Eye Albedo (fast tiled hexagonal ommatidia pattern)
  const { canvas: eyeCanvas, ctx: eCtx } = createScaledCanvas(256, 256);
  const eGrad = eCtx.createRadialGradient(128, 128, 20, 128, 128, 140);
  eGrad.addColorStop(0, pal.eyeBase);
  eGrad.addColorStop(0.65, '#3b2c15');
  eGrad.addColorStop(1, '#1a1409');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, 256, 256);

  for (let b = 26; b < 240; b += 34) {
    const bGrad = eCtx.createLinearGradient(b - 7, 0, b + 7, 0);
    bGrad.addColorStop(0, 'rgba(15, 11, 5, 0)');
    bGrad.addColorStop(0.5, 'rgba(12, 9, 4, 0.72)');
    bGrad.addColorStop(1, 'rgba(15, 11, 5, 0)');
    eCtx.fillStyle = bGrad;
    eCtx.fillRect(b - 7, 0, 14, 256);
  }

  if (includeBump) {
    const hexR = 3.2;
    const hexH = hexR * Math.sqrt(3);
    const tileW = Math.max(6, Math.round(hexR * 3));
    const tileH = Math.max(4, Math.round(hexH));
    const hTile = document.createElement('canvas');
    hTile.width = tileW;
    hTile.height = tileH;
    const htCtx = hTile.getContext('2d')!;
    htCtx.strokeStyle = 'rgba(20, 14, 6, 0.28)';
    htCtx.lineWidth = 0.6;
    [
      [0, 0],
      [tileW, 0],
      [0, tileH],
      [tileW, tileH],
      [tileW * 0.5, tileH * 0.5],
    ].forEach(([cx, cy]) => {
      htCtx.beginPath();
      htCtx.arc(cx, cy, hexR * 0.85, 0, Math.PI * 2);
      htCtx.stroke();
    });
    const hPat = eCtx.createPattern(hTile, 'repeat');
    if (hPat) {
      eCtx.fillStyle = hPat;
      eCtx.fillRect(0, 0, 256, 256);
    }
  }

  // 6. Forewing (Tegmen) Albedo & Optional Raised Vein Bump Map
  // U = 0 (wing base) -> 1 (wing apex); V = 1 (dorsal/anal margin) -> 0 (costal/lower margin)
  const { canvas: tegCanvas, ctx: tCtx } = createScaledCanvas(1024, 256);

  const { canvas: tegBumpCanvas, ctx: tbCtx } = includeBump
    ? createScaledCanvas(1024, 256)
    : { canvas: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null };
  if (tbCtx) {
    tbCtx.fillStyle = '#555555';
    tbCtx.fillRect(0, 0, 1024, 256);
  }

  const wGrad = tCtx.createLinearGradient(0, 0, 1024, 256);
  wGrad.addColorStop(0.0, pal.tegmenBase);
  wGrad.addColorStop(0.45, pal.femurSide);
  wGrad.addColorStop(1.0, '#9e9568');
  tCtx.fillStyle = wGrad;
  tCtx.fillRect(0, 0, 1024, 256);

  // Dorsal anal field often stays greener while costal/discoidal field has brown mottling
  const dorsalGrad = tCtx.createLinearGradient(0, 0, 0, 256);
  dorsalGrad.addColorStop(0.0, 'rgba(85, 118, 32, 0.55)');
  dorsalGrad.addColorStop(0.32, 'rgba(85, 118, 32, 0.0)');
  dorsalGrad.addColorStop(0.7, 'rgba(130, 110, 62, 0.25)');
  dorsalGrad.addColorStop(1.0, 'rgba(195, 182, 128, 0.35)');
  tCtx.fillStyle = dorsalGrad;
  tCtx.fillRect(0, 0, 1024, 256);

  // Characteristic irregular dark blotches along the discoidal/medial area
  for (let i = 0; i < 65; i++) {
    const x = 60 + rand() * 900;
    const y = 70 + rand() * 145;
    const w = 10 + rand() * 28;
    const h = 6 + rand() * 16;
    tCtx.fillStyle = pal.tegmenSpot;
    tCtx.globalAlpha = 0.16 + rand() * 0.28;
    tCtx.beginPath();
    tCtx.ellipse(x, y, w, h, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
    tCtx.fill();
  }
  tCtx.globalAlpha = 1.0;

  // Fine reticulated cross-vein cells (archedictyon)
  tCtx.strokeStyle = 'rgba(35, 38, 18, 0.36)';
  tCtx.lineWidth = 0.9;
  if (tbCtx) {
    tbCtx.strokeStyle = '#929292';
    tbCtx.lineWidth = 1.1;
  }
  for (let x = 16; x < 1010; x += 14) {
    for (let y = 12; y < 244; y += 22) {
      const jitterX = (rand() - 0.5) * 8;
      const jitterY = (rand() - 0.5) * 8;
      tCtx.beginPath();
      tCtx.moveTo(x, y);
      tCtx.lineTo(x + jitterX, y + 20 + jitterY);
      tCtx.stroke();

      if (tbCtx) {
        tbCtx.beginPath();
        tbCtx.moveTo(x, y);
        tbCtx.lineTo(x + jitterX, y + 20 + jitterY);
        tbCtx.stroke();
      }
    }
  }

  // Primary longitudinal veins (Costa, Subcosta, Radius, Media, Cubitus, Anal veins)
  const mainVeins = [
    { y0: 215, yMid: 222, y1: 185, w: 3.4 },
    { y0: 175, yMid: 185, y1: 158, w: 3.0 },
    { y0: 140, yMid: 146, y1: 132, w: 2.8 },
    { y0: 108, yMid: 105, y1: 108, w: 2.4 },
    { y0: 76, yMid: 70, y1: 86, w: 2.2 },
    { y0: 45, yMid: 42, y1: 60, w: 1.9 },
    { y0: 22, yMid: 20, y1: 36, w: 1.6 },
  ];
  mainVeins.forEach((v) => {
    tCtx.strokeStyle = 'rgba(225, 224, 175, 0.42)';
    tCtx.lineWidth = v.w + 1.5;
    tCtx.beginPath();
    tCtx.moveTo(0, v.y0 + 1);
    tCtx.bezierCurveTo(340, v.yMid + 1, 700, v.yMid - 2, 1024, v.y1 + 1);
    tCtx.stroke();

    tCtx.strokeStyle = 'rgba(32, 34, 14, 0.78)';
    tCtx.lineWidth = v.w;
    tCtx.beginPath();
    tCtx.moveTo(0, v.y0);
    tCtx.bezierCurveTo(340, v.yMid, 700, v.yMid - 3, 1024, v.y1);
    tCtx.stroke();

    if (tbCtx) {
      tbCtx.strokeStyle = '#ececec';
      tbCtx.lineWidth = v.w + 1.2;
      tbCtx.beginPath();
      tbCtx.moveTo(0, v.y0);
      tbCtx.bezierCurveTo(340, v.yMid, 700, v.yMid - 3, 1024, v.y1);
      tbCtx.stroke();
    }

    // Branching secondary veins toward wing tip
    for (let b = 0; b < 3; b++) {
      const startX = 480 + b * 150 + rand() * 60;
      const startY = v.yMid + (rand() - 0.5) * 6;
      tCtx.strokeStyle = 'rgba(34, 36, 15, 0.58)';
      tCtx.lineWidth = 1.4;
      tCtx.beginPath();
      tCtx.moveTo(startX, startY);
      tCtx.quadraticCurveTo(startX + 90, startY + 10, 1024, v.y1 + 14 + b * 4);
      tCtx.stroke();

      if (tbCtx) {
        tbCtx.strokeStyle = '#c8c8c8';
        tbCtx.lineWidth = 1.5;
        tbCtx.beginPath();
        tbCtx.moveTo(startX, startY);
        tbCtx.quadraticCurveTo(startX + 90, startY + 10, 1024, v.y1 + 14 + b * 4);
        tbCtx.stroke();
      }
    }
  });

  // 7. Hind Femur Albedo & Chevron Herringbone Bump Map
  const { canvas: femurCanvas, ctx: fCtx } = createScaledCanvas(512, 256);

  const { canvas: femurBumpCanvas, ctx: fbCtx } = includeBump
    ? createScaledCanvas(512, 256)
    : { canvas: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null };
  if (fbCtx) {
    fbCtx.fillStyle = '#707070';
    fbCtx.fillRect(0, 0, 512, 256);
  }

  const fGrad = fCtx.createLinearGradient(0, 0, 0, 256);
  fGrad.addColorStop(0.0, pal.belly);
  fGrad.addColorStop(0.18, pal.femurSide);
  fGrad.addColorStop(0.45, pal.femurTop);
  fGrad.addColorStop(0.55, pal.femurTop);
  fGrad.addColorStop(0.82, pal.femurSide);
  fGrad.addColorStop(1.0, pal.belly);
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 512, 256);

  // Characteristic 3 dark dorsal-lateral femoral bands (banding seen on Melanoplus/field grasshoppers)
  [120, 250, 360].forEach((bx) => {
    const band = fCtx.createLinearGradient(bx - 22, 0, bx + 22, 0);
    band.addColorStop(0, 'rgba(30, 32, 14, 0)');
    band.addColorStop(0.5, 'rgba(26, 28, 12, 0.34)');
    band.addColorStop(1, 'rgba(30, 32, 14, 0)');
    fCtx.fillStyle = band;
    fCtx.fillRect(bx - 22, 25, 44, 206);
  });

  // Dark sclerotized apical knee cap at U -> 1
  const kneeGrad = fCtx.createLinearGradient(445, 0, 512, 0);
  kneeGrad.addColorStop(0, 'rgba(22, 18, 10, 0)');
  kneeGrad.addColorStop(0.4, 'rgba(22, 18, 10, 0.72)');
  kneeGrad.addColorStop(1, '#14110a');
  fCtx.fillStyle = kneeGrad;
  fCtx.fillRect(445, 0, 67, 256);

  // Pinnate chevron (herringbone) muscle ridges along both lateral faces (V ≈ 0.25 & V ≈ 0.75)
  // Apices point proximally toward the coxa/body (x -> 0) just like real Acridid grasshoppers
  for (let c = 28; c < 430; c += 17) {
    const fade = Math.max(0.15, 1 - c / 460);
    // Outer/inner face 1 (around y = 64)
    fCtx.strokeStyle = `rgba(30, 38, 12, ${0.42 * fade})`;
    fCtx.lineWidth = 2.6;
    fCtx.beginPath();
    fCtx.moveTo(c + 8, 34);
    fCtx.lineTo(c - 10, 64);
    fCtx.lineTo(c + 8, 94);
    fCtx.stroke();

    // Outer/inner face 2 (around y = 192)
    fCtx.beginPath();
    fCtx.moveTo(c + 8, 162);
    fCtx.lineTo(c - 10, 192);
    fCtx.lineTo(c + 8, 222);
    fCtx.stroke();

    if (fbCtx) {
      fbCtx.strokeStyle = '#e8e8e8';
      fbCtx.lineWidth = 4.2;
      fbCtx.beginPath();
      fbCtx.moveTo(c + 8, 34);
      fbCtx.lineTo(c - 10, 64);
      fbCtx.lineTo(c + 8, 94);
      fbCtx.stroke();

      fbCtx.beginPath();
      fbCtx.moveTo(c + 8, 162);
      fbCtx.lineTo(c - 10, 192);
      fbCtx.lineTo(c + 8, 222);
      fbCtx.stroke();
    }
  }

  // Longitudinal carina ridge lines
  [32, 96, 128, 160, 224].forEach((ly) => {
    fCtx.fillStyle = 'rgba(215, 212, 165, 0.35)';
    fCtx.fillRect(0, ly - 1.5, 450, 3);
    if (fbCtx) {
      fbCtx.fillStyle = '#d8d8d8';
      fbCtx.fillRect(0, ly - 2, 460, 4);
    }
  });

  // 8. Hind Tibia Gradient Map (olive-ochre base transitioning to reddish-coral distal half!)
  const tibiaCanvas = document.createElement('canvas');
  tibiaCanvas.width = includeBump ? 256 : 128;
  tibiaCanvas.height = includeBump ? 64 : 32;
  const tiCtx = tibiaCanvas.getContext('2d')!;
  if (!includeBump) tiCtx.scale(0.5, 0.5);
  const tiGrad = tiCtx.createLinearGradient(0, 0, 256, 0);
  tiGrad.addColorStop(0.0, '#1e200e');
  tiGrad.addColorStop(0.12, pal.tibiaBase);
  tiGrad.addColorStop(0.48, pal.tibiaBase);
  tiGrad.addColorStop(0.75, pal.tibiaTip);
  tiGrad.addColorStop(1.0, pal.tibiaTip);
  tiCtx.fillStyle = tiGrad;
  tiCtx.fillRect(0, 0, 256, 64);

  const sharedBumps = includeBump ? getSharedExtraHardBumpMaps(maxAnisotropy) : null;

  const set: GrasshopperTextureSet = {
    chitinBump: sharedBumps?.chitinBump,
    chitinRoughness: sharedBumps?.chitinRoughness,
    pronotumMap: prepColorTex(pronotumCanvas),
    craniumMap: prepColorTex(craniumCanvas),
    abdomenMap: prepColorTex(abdomenCanvas),
    eyeMap: prepColorTex(eyeCanvas),
    eyeBump: sharedBumps?.eyeBump,
    tegmenMap: prepColorTex(tegCanvas),
    tegmenBump: tegBumpCanvas ? prepDataTex(tegBumpCanvas) : undefined,
    femurMap: prepColorTex(femurCanvas),
    femurBump: femurBumpCanvas ? prepDataTex(femurBumpCanvas) : undefined,
    tibiaMap: prepColorTex(tibiaCanvas),
  };

  textureCache.set(cacheKey, set);
  return set;
}

// ==================== PARAMETRIC SCULPTED GEOMETRIES ====================

export interface GrasshopperGeometrySet {
  cranium: THREE.BufferGeometry;
  eyeLeft: THREE.BufferGeometry;
  eyeRight: THREE.BufferGeometry;
  pronotum: THREE.BufferGeometry;
  thoraxSternum: THREE.BufferGeometry;
  abdomen: THREE.BufferGeometry;
  tegmenRight: THREE.BufferGeometry;
  tegmenLeft: THREE.BufferGeometry;
  hindwingRight: THREE.BufferGeometry;
  hindwingLeft: THREE.BufferGeometry;
  hindFemurRight: THREE.BufferGeometry;
  hindFemurLeft: THREE.BufferGeometry;
  hindTibia: THREE.BufferGeometry;
  hindSpine: THREE.BufferGeometry;
  hindSpur: THREE.BufferGeometry;
  hindTibiaSpinesRight: THREE.BufferGeometry;
  hindTibiaSpinesLeft: THREE.BufferGeometry;
  tarsusSegments: THREE.BufferGeometry;
  tarsusPulvilli: THREE.BufferGeometry;
  tarsusClaws: THREE.BufferGeometry;
  unitSphereLow: THREE.BufferGeometry;
  kneeTorus: THREE.BufferGeometry;
  tympanumCyl: THREE.BufferGeometry;
  tarsomere1: THREE.BufferGeometry;
  tarsomere2: THREE.BufferGeometry;
  tarsomere3: THREE.BufferGeometry;
  claw: THREE.BufferGeometry;
  midFemurRight: THREE.BufferGeometry;
  midFemurLeft: THREE.BufferGeometry;
  midTibiaRight: THREE.BufferGeometry;
  midTibiaLeft: THREE.BufferGeometry;
  foreFemurRight: THREE.BufferGeometry;
  foreFemurLeft: THREE.BufferGeometry;
  foreTibiaRight: THREE.BufferGeometry;
  foreTibiaLeft: THREE.BufferGeometry;
  antennaRight: THREE.BufferGeometry;
  antennaLeft: THREE.BufferGeometry;
  palpSegment: THREE.BufferGeometry;
  mandibleRight: THREE.BufferGeometry;
  mandibleLeft: THREE.BufferGeometry;
  labrum: THREE.BufferGeometry;
  meadowEyes?: THREE.BufferGeometry;
  meadowAntennae?: THREE.BufferGeometry;
  meadowMidLegs?: THREE.BufferGeometry;
  meadowForeLegRight?: THREE.BufferGeometry;
  meadowForeLegLeft?: THREE.BufferGeometry;
  meadowTegmina?: THREE.BufferGeometry;
}

const cachedGeometriesByDetail: Partial<Record<'meadow' | 'closeup', GrasshopperGeometrySet>> = {};

/**
 * Helper to loft an organic closed 3D mesh along a spine from u=0..1.
 * Theta runs from -PI..+PI as v runs 0..1, so v=0.5 (theta=0) is dorsal (+Y),
 * v=0/1 (theta=+-PI) is ventral (-Y), and v=0.25/0.75 are lateral flanks.
 * Winding: z decreases as u increases, so (a,d,b) and (d,c,b) face outward.
 */
function buildLoftedGeometry(
  uSegs: number,
  vSegs: number,
  sampleFn: (u: number, theta: number, out: THREE.Vector3) => void,
  uvFn?: (u: number, v: number, theta: number) => [number, number]
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tmp = new THREE.Vector3();

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const theta = (v - 0.5) * Math.PI * 2;
      sampleFn(u, theta, tmp);
      positions.push(tmp.x, tmp.y, tmp.z);
      if (uvFn) {
        const [uu, vv] = uvFn(u, v, theta);
        uvs.push(uu, vv);
      } else {
        uvs.push(u, v);
      }
    }
  }

  const stride = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// 1. Hypognathous Grasshopper Cranium (vertical wedge face, prominent cheeks, angled fastigium)
function createCraniumGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 8 : 22, isMeadow ? 8 : 24, (u, theta, out) => {
    // u=0: front face (frons/fastigium), u=1: back of head tucking into pronotum
    const z = 0.085 - u * 0.165;
    // Vertical height of head is taller at front/middle, narrower at neck
    const taperBack = u > 0.72 ? 1 - ((u - 0.72) / 0.28) * 0.35 : 1;
    const roundFront = u < 0.18 ? Math.sin((u / 0.18) * (Math.PI / 2)) : 1;
    const env = Math.max(0.02, roundFront * taperBack);

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Cross section: narrower vertex at top (cosT > 0), broader cheeks (genae) lower down (cosT < 0)
    const cheekFlare = cosT < 0 ? 1 + Math.abs(cosT) * 0.28 : 1 - cosT * 0.22;
    const rx = 0.082 * cheekFlare * env;
    const ry = 0.135 * env;

    // Hypognathous tilt: lower face sweeps slightly backward & vertex projects slightly forward
    const yShift = -0.02 - u * 0.015;
    const zTilt = -cosT * 0.032 * (1 - u * 0.5);

    // Subtle frontal costa ridge at the front center
    const fronsRidge = u < 0.45 && cosT < 0.6 && cosT > -0.6 ? Math.pow(Math.cos(theta * 2), 4) * 0.004 : 0;

    out.set(sinT * rx, cosT * ry + yShift, z + zTilt + fronsRidge);
  });
}

// 2. Almond/Kidney-Shaped Compound Eye
function createEyeGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 6 : 18, isMeadow ? 6 : 20, (u, theta, out) => {
    // u runs along eye height/length (anterior-dorsal to ventral)
    const t = u;
    const profile = Math.sin(t * Math.PI);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Asymmetric almond bulge outward on `side`
    const bulge = side * sinT > 0 ? 1.0 : 0.35;
    const rx = 0.036 * profile * bulge;
    const ry = 0.036 * profile;
    const z = 0.056 - t * 0.112;

    // Slight dorsal curve
    const yCurve = Math.sin(t * Math.PI) * 0.008;
    out.set(sinT * rx, cosT * ry * 1.45 + yCurve, z * 0.88);
  });
}

// 3. Sculpted Pronotum Saddle Shield (hooded collar, flaring lateral lobes, sulci grooves, dorsal keel, pointed metazona)
function createPronotumGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 10 : 36, isMeadow ? 10 : 32, (u, theta, out) => {
    // u=0: anterior collar over head; u=1: posterior pointed metazona over wing base
    const z = 0.16 - u * 0.34;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Longitudinal envelope: slight waist pinch at u≈0.42, flared lobes around u≈0.25..0.7, pointed rear tip
    const frontRound = u < 0.06 ? Math.sin((u / 0.06) * (Math.PI / 2)) : 1;
    const rearTaper = u > 0.62 ? Math.cos(((u - 0.62) / 0.38) * (Math.PI / 2)) : 1;
    const waist = 1 - 0.08 * Math.exp(-Math.pow((u - 0.42) / 0.14, 2));

    // Transverse sulci grooves carved into the armor at u=0.33, 0.48, 0.60
    const sulcus =
      0.008 * Math.exp(-Math.pow((u - 0.33) / 0.025, 2)) +
      0.011 * Math.exp(-Math.pow((u - 0.48) / 0.025, 2)) +
      0.007 * Math.exp(-Math.pow((u - 0.6) / 0.025, 2));

    // Cross-section shape: saddle wraps around top & sides (flaring down), tucked under at belly
    const lobeFlare = cosT < 0.1 ? 1 + Math.max(0, -cosT) * 0.12 : 1;
    const flatBottom = cosT < -0.55 ? 0.52 + 0.48 * Math.cos(((-cosT - 0.55) / 0.45) * (Math.PI / 2)) : 1;

    // Median dorsal carina keel along the very top (cosT -> 1)
    const dorsalKeel = cosT > 0.72 ? Math.pow((cosT - 0.72) / 0.28, 2.2) * 0.026 : 0;
    // Lateral carinae subtle shoulders at |sinT| ≈ 0.65, cosT ≈ 0.7
    const latCarina =
      cosT > 0.4 && Math.abs(sinT) > 0.45 && Math.abs(sinT) < 0.85
        ? 0.008 * Math.exp(-Math.pow((Math.abs(sinT) - 0.65) / 0.12, 2))
        : 0;

    // Posterior metazona flattens vertically into a dorsal shield over the wings
    const rearFlatten = u > 0.62 ? 1 - ((u - 0.62) / 0.38) * 0.65 : 1;

    const rx = Math.max(0.003, (0.126 * waist * lobeFlare - sulcus) * frontRound * rearTaper);
    const ry = Math.max(0.003, (0.132 * flatBottom - sulcus) * frontRound * rearTaper * rearFlatten);

    const yLift = u > 0.62 ? ((u - 0.62) / 0.38) * 0.065 : 0;
    const x = sinT * rx;
    const y = cosT * ry + dorsalKeel * frontRound * rearTaper + latCarina * frontRound + yLift;

    out.set(x, y, z);
  });
}

// 4. Thoracic Sternum / Mesothorax-Metathorax Underbody
function createThoraxSternumGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 6 : 20, isMeadow ? 6 : 20, (u, theta, out) => {
    const z = 0.14 - u * 0.32;
    const env = Math.sin(u * Math.PI);
    const rx = 0.105 * (0.35 + 0.65 * env);
    const ry = 0.088 * (0.35 + 0.65 * env);
    out.set(Math.sin(theta) * rx, Math.cos(theta) * ry - 0.04, z);
  });
}

// 5. Sculpted 10-Segment Telescoping Abdomen (sawtooth cuticular tergite rings, laterally compressed)
function createAbdomenGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 16 : 72, isMeadow ? 8 : 24, (u, theta, out) => {
    // u=0 (base under thorax) -> u=1 (tapered apex)
    const z = -u * 0.78;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Natural taper: full at segments 1-3, tapering smoothly to apex
    const taper = u < 0.15 ? 0.9 + (u / 0.15) * 0.1 : Math.pow(Math.max(0.02, 1 - (u - 0.15) / 0.85), 0.72);
    const tipCap = u > 0.94 ? Math.cos(((u - 0.94) / 0.06) * (Math.PI / 2)) : 1;

    // 9 sawtooth overlapping tergite segments (anterior edge steps out slightly, tapers smoothly back)
    const segPhase = (u * 9) % 1;
    const tergiteStep = u > 0.04 && u < 0.94 ? (1 - segPhase) * 0.0085 : 0;

    // Laterally compressed cross-section with dorsal ridge
    const dorsalKeel = cosT > 0.7 ? Math.pow((cosT - 0.7) / 0.3, 2) * 0.012 : 0;
    const ventralFlat = cosT < -0.5 ? 0.82 : 1;

    const rx = Math.max(0.002, (0.088 * taper + tergiteStep * 0.7) * tipCap);
    const ry = Math.max(0.002, (0.106 * taper * ventralFlat + tergiteStep) * tipCap);

    // Gentle upward curve near the tip of the abdomen
    const yArch = -0.025 * Math.sin(u * Math.PI * 0.85) + (u > 0.65 ? Math.pow((u - 0.65) / 0.35, 1.8) * 0.032 : 0);

    out.set(sinT * rx, cosT * ry + dorsalKeel * taper + yArch, z);
  });
}

// 6. Sculpted Cambered Blade-Like Tegmen (Forewing)
function createTegmenGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(
    isMeadow ? 10 : 34,
    isMeadow ? 6 : 16,
    (u, theta, out) => {
      const length = 1.02;
      const z = -u * length;

      // Width profile of real grasshopper tegmen: narrow base -> broad mid-blade -> rounded asymmetric tip
      const baseExpand = u < 0.14 ? 0.45 + 0.55 * Math.sin((u / 0.14) * (Math.PI / 2)) : 1;
      const tipTaper = u > 0.65 ? Math.cos(((u - 0.65) / 0.35) * (Math.PI / 2)) : 1;
      const widthProfile = Math.max(0.015, baseExpand * tipTaper);

      const halfChord = 0.092 * widthProfile; // wing vertical/roof span
      const halfThick = 0.0045 * (1 - u * 0.5); // wafer-thin leathery membrane

      // Parameterize cross section: sinT spans width (costal margin -> dorsal margin), cosT spans thickness
      const chordPos = Math.sin(theta); // -1 to +1 across wing blade
      const thickPos = Math.cos(theta);

      // Arch/camber across the blade so it hugs the body flanks roof-like
      // Dorsal edge (chordPos = -1) sits near spine x=0, y=+high; costal edge (chordPos = +1) drapes down side
      const roofAngle = 0.92; // steep roof drape (~52 deg)
      const archCamber = (1 - chordPos * chordPos) * 0.018 * widthProfile;

      const localSpan = (chordPos + 1) * 0.5; // 0 (dorsal edge) -> 1 (costal edge)
      const x =
        side *
        (0.008 +
          localSpan * halfChord * 1.15 * Math.sin(roofAngle) +
          thickPos * halfThick * Math.cos(roofAngle) +
          archCamber);

      const y =
        0.035 -
        localSpan * halfChord * 1.45 * Math.cos(roofAngle) +
        thickPos * halfThick * Math.sin(roofAngle) +
        archCamber * 0.5 -
        u * 0.045; // slight downward slope toward rear

      out.set(x, y, z);
    },
    (u, _v, theta) => [u, 1 - (Math.sin(theta) + 1) * 0.5]
  );
}

// 7. Folded Membranous Hindwing tucked beneath tegmen
function createHindwingGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 8 : 22, isMeadow ? 5 : 12, (u, theta, out) => {
    const z = -u * 0.92;
    const taper = u > 0.6 ? Math.cos(((u - 0.6) / 0.4) * (Math.PI / 2)) : 1;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const pleat = Math.sin(sinT * Math.PI * 3) * 0.003;
    out.set(
      side * (0.02 + ((sinT + 1) * 0.5) * 0.055 * taper + pleat),
      0.015 - ((sinT + 1) * 0.5) * 0.055 * taper + cosT * 0.003 - u * 0.04,
      z
    );
  });
}

// 8. Sculpted Saltatorial Hind Femur (thick muscular proximal belly, laterally flattened, slender knee neck!)
// Built along local +Y (or along vector from coxa (0,0,0) -> knee (0, L, 0)) so easy to aim at knee!
function createHindFemurGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  const length = 0.50;
  // Use custom loft along +Y from 0 to length:
  const uSegs = isMeadow ? 10 : 34;
  const vSegs = isMeadow ? 8 : 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs; // 0 = coxa base, 1 = knee condyle
    const y = u * length;

    // Characteristic grasshopper femur silhouette:
    // Swells rapidly from base (u=0..0.22), deep muscular belly (u=0.2..0.45), tapers steeply to slender neck (u=0.82), slight flare at knee!
    const baseSwell = u < 0.16 ? 0.55 + 0.45 * Math.sin((u / 0.16) * (Math.PI / 2)) : 1;
    const bellyCurve = Math.pow(Math.max(0.18, 1 - Math.max(0, u - 0.18) / 0.82), 1.15);
    const kneeFlare = u > 0.85 ? Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.18 : 0;

    const ryDepth = 0.088 * baseSwell * bellyCurve + kneeFlare * 0.06; // tall dorsal-ventral blade
    const rxWidth = 0.036 * baseSwell * (0.45 + 0.55 * bellyCurve) + kneeFlare * 0.05; // laterally compressed

    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const theta = (v - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Outer face is more convex, inner face (facing abdomen) is flatter!
      const isInner = side * sinT < 0;
      const sideFactor = isInner ? 0.52 : 1.15;

      // Subtle dorsal & ventral longitudinal carinae ridges
      const carina = Math.abs(cosT) > 0.88 ? 0.005 * Math.pow((Math.abs(cosT) - 0.88) / 0.12, 2) : 0;

      // Slight graceful outward/dorsal bow along femur
      const bowX = side * Math.sin(u * Math.PI) * 0.012;
      const bowZ = Math.sin(u * Math.PI) * 0.022;

      const x = sinT * rxWidth * sideFactor + bowX;
      const z = cosT * (ryDepth + carina) + bowZ;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      // Since y increases with i (+Y) and x=sinT, z=cosT:
      // dP/di = +Y, dP/dj at theta=0 = +X -> (+Y) x (+X) = -Z (inward!), (+X) x (+Y) = +Z (outward!)
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// 9. Smooth Tapered Curve Tube (for tibiae, antennae, palps, fore/mid femora, curved spines)
function createTaperedCurveGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  rStart: number,
  rEnd: number,
  tubularSegs: number,
  radialSegs: number,
  fluteRatio = 0
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    // Smooth taper with optional subtle joint nodal rings (for antennae)
    let r = rStart + (rEnd - rStart) * u;
    if (fluteRatio > 0) {
      r *= 1 + Math.sin(u * Math.PI * 36) * fluteRatio;
    }

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);

      const vx = P.x + r * (cos * N.x + sin * B.x);
      const vy = P.y + r * (cos * N.y + sin * B.y);
      const vz = P.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function getGrasshopperGeometries(detail: 'meadow' | 'closeup' = 'closeup'): GrasshopperGeometrySet {
  const cached = cachedGeometriesByDetail[detail];
  if (cached) return cached;
  const isMeadow = detail === 'meadow';

  // Hind tibia: curves slightly from knee (0, 0, 0) down along -Y to ankle (0, -0.49, 0)
  const hindTibiaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.15, -0.012),
    new THREE.Vector3(0, -0.34, -0.008),
    new THREE.Vector3(0, -0.49, 0),
  ]);

  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.018, -0.004),
    new THREE.Vector3(0, 0.036, -0.014),
  ]);

  const spurCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.022, 0.006),
    new THREE.Vector3(0, -0.044, 0.018),
  ]);

  const clawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.004, 0.012),
    new THREE.Vector3(0, -0.015, 0.02),
  ]);

  const antennaCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, 0.1, 0.08),
    new THREE.Vector3(0.055, 0.19, 0.2),
    new THREE.Vector3(0.115, 0.23, 0.34),
    new THREE.Vector3(0.165, 0.22, 0.45),
  ]);

  const antennaCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.015, 0.1, 0.08),
    new THREE.Vector3(-0.055, 0.19, 0.2),
    new THREE.Vector3(-0.115, 0.23, 0.34),
    new THREE.Vector3(-0.165, 0.22, 0.45),
  ]);

  const mandibleCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.006, -0.025, 0.004),
    new THREE.Vector3(-0.012, -0.042, 0.002),
  ]);

  const mandibleCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.006, -0.025, 0.004),
    new THREE.Vector3(0.012, -0.042, 0.002),
  ]);

  // Mid leg curves (in local mid-leg group at [±0.095, 0.17, 0.09])
  const midFemurCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.055, 0.032, 0.018),
    new THREE.Vector3(0.105, 0.045, 0.028),
  ]);
  const midFemurCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.055, 0.032, 0.018),
    new THREE.Vector3(-0.105, 0.045, 0.028),
  ]);

  const midTibiaCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.035, -0.095, -0.025),
    new THREE.Vector3(0.062, -0.202, -0.05),
  ]);
  const midTibiaCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.035, -0.095, -0.025),
    new THREE.Vector3(-0.062, -0.202, -0.05),
  ]);

  // Fore leg curves (inside frontRight/LeftLegRef at [±0.085, 0.18, 0.25], which has rx=0.4, ry=±0.2 in IDLE)
  const foreFemurCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.015, 0.065),
    new THREE.Vector3(0.025, -0.005, 0.13),
  ]);
  const foreFemurCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.02, 0.015, 0.065),
    new THREE.Vector3(-0.025, -0.005, 0.13),
  ]);

  const foreTibiaCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.002, -0.05, 0.055),
    new THREE.Vector3(0, -0.096, 0.098),
  ]);
  const foreTibiaCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.002, -0.05, 0.055),
    new THREE.Vector3(0, -0.096, 0.098),
  ]);

  const tarsomere1 = new THREE.CapsuleGeometry(0.009, 0.042, isMeadow ? 1 : 6, isMeadow ? 4 : 10);
  tarsomere1.rotateX(Math.PI / 2);

  const tarsomere2 = new THREE.CapsuleGeometry(0.008, 0.026, isMeadow ? 1 : 6, isMeadow ? 4 : 10);
  tarsomere2.rotateX(Math.PI / 2);

  const tarsomere3 = new THREE.CapsuleGeometry(0.007, 0.034, isMeadow ? 1 : 6, isMeadow ? 4 : 10);
  tarsomere3.rotateX(Math.PI / 2);

  const labrumGeo = new THREE.SphereGeometry(0.036, 14, 12);
  labrumGeo.scale(1.1, 0.85, 0.55);

  const hindSpineGeo = createTaperedCurveGeometry(spineCurve, 0.0048, 0.0006, isMeadow ? 2 : 6, isMeadow ? 3 : 5);
  const hindSpurGeo = createTaperedCurveGeometry(spurCurve, 0.0055, 0.0008, isMeadow ? 2 : 6, isMeadow ? 3 : 5);
  const clawGeo = createTaperedCurveGeometry(clawCurve, 0.0032, 0.0004, isMeadow ? 2 : 6, isMeadow ? 3 : 5);

  const bakeTransformed = (
    src: THREE.BufferGeometry,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    scl: [number, number, number] | number = 1
  ) => {
    const g = src.clone();
    const sVec = typeof scl === 'number' ? new THREE.Vector3(scl, scl, scl) : new THREE.Vector3(...scl);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, sVec);
    g.applyMatrix4(m);
    return g;
  };

  const buildHindSpinesAndSpurs = (side: 1 | -1) => {
    const parts: THREE.BufferGeometry[] = [];
    const count = isMeadow ? 6 : 10;
    for (let spIdx = 0; spIdx < count; spIdx++) {
      const frac = spIdx / (count - 1);
      const yPos = -0.06 - frac * 0.37;
      const sizeScale = 0.72 + Math.sin(frac * Math.PI) * 0.38;
      parts.push(
        bakeTransformed(hindSpineGeo, [side * 0.009, yPos, -0.013], [-1.92, side * 0.15, -side * 0.28], sizeScale),
        bakeTransformed(
          hindSpineGeo,
          [-side * 0.009, yPos - 0.018, -0.013],
          [-1.92, -side * 0.15, side * 0.28],
          sizeScale * 0.92
        )
      );
    }
    // 4 apical spurs at ankle y = -0.49
    parts.push(
      bakeTransformed(hindSpurGeo, [side * 0.008, -0.482, -0.004], [-0.55, 0, -side * 0.35], 1),
      bakeTransformed(hindSpurGeo, [-side * 0.008, -0.482, -0.004], [-0.55, 0, side * 0.35], 1),
      bakeTransformed(hindSpurGeo, [side * 0.006, -0.484, 0.005], [0.25, 0, -side * 0.25], 0.85),
      bakeTransformed(hindSpurGeo, [-side * 0.006, -0.484, 0.005], [0.25, 0, side * 0.25], 0.85)
    );
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const buildTarsusSegments = () => {
    const parts = [
      bakeTransformed(tarsomere1, [0, 0, 0.024]),
      bakeTransformed(tarsomere2, [0, 0.001, 0.058], [0.05, 0, 0]),
      bakeTransformed(tarsomere3, [0, 0.004, 0.09], [0.14, 0, 0]),
    ];
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const buildTarsusPulvilli = () => {
    const baseSphere = new THREE.SphereGeometry(1, 7, 5);
    const parts = [
      bakeTransformed(baseSphere, [0, -0.005, 0.022], [0, 0, 0], [0.007 * 0.85, 0.007 * 0.45, 0.007 * 1.4]),
      bakeTransformed(baseSphere, [0, -0.004, 0.058], [0, 0, 0], [0.0065 * 0.8, 0.0065 * 0.4, 0.0065 * 1.1]),
      bakeTransformed(baseSphere, [0, 0.004, 0.112], [0, 0, 0], 0.0045),
    ];
    baseSphere.dispose();
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const buildTarsusClaws = () => {
    const parts = [
      bakeTransformed(clawGeo, [0.004, 0.005, 0.11], [0, 0.22, 0]),
      bakeTransformed(clawGeo, [-0.004, 0.005, 0.11], [0, -0.22, 0]),
    ];
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const eyeLeft = createEyeGeometry(-1, isMeadow);
  const eyeRight = createEyeGeometry(1, isMeadow);
  const tarsusSegments = buildTarsusSegments();
  const midFemurRight = createTaperedCurveGeometry(midFemurCurveRight, 0.022, 0.014, isMeadow ? 4 : 12, isMeadow ? 4 : 10);
  const midFemurLeft = createTaperedCurveGeometry(midFemurCurveLeft, 0.022, 0.014, isMeadow ? 4 : 12, isMeadow ? 4 : 10);
  const midTibiaRight = createTaperedCurveGeometry(midTibiaCurveRight, 0.014, 0.009, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const midTibiaLeft = createTaperedCurveGeometry(midTibiaCurveLeft, 0.014, 0.009, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const foreFemurRight = createTaperedCurveGeometry(foreFemurCurveRight, 0.02, 0.013, isMeadow ? 4 : 12, isMeadow ? 4 : 10);
  const foreFemurLeft = createTaperedCurveGeometry(foreFemurCurveLeft, 0.02, 0.013, isMeadow ? 4 : 12, isMeadow ? 4 : 10);
  const foreTibiaRight = createTaperedCurveGeometry(foreTibiaCurveRight, 0.013, 0.0085, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const foreTibiaLeft = createTaperedCurveGeometry(foreTibiaCurveLeft, 0.013, 0.0085, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const antennaRight = createTaperedCurveGeometry(antennaCurveRight, 0.0065, 0.0014, isMeadow ? 8 : 28, isMeadow ? 4 : 8, isMeadow ? 0 : 0.08);
  const antennaLeft = createTaperedCurveGeometry(antennaCurveLeft, 0.0065, 0.0014, isMeadow ? 8 : 28, isMeadow ? 4 : 8, isMeadow ? 0 : 0.08);

  const tegmenRight = createTegmenGeometry(1, isMeadow);
  const tegmenLeft = createTegmenGeometry(-1, isMeadow);

  let meadowEyes: THREE.BufferGeometry | undefined;
  let meadowAntennae: THREE.BufferGeometry | undefined;
  let meadowMidLegs: THREE.BufferGeometry | undefined;
  let meadowForeLegRight: THREE.BufferGeometry | undefined;
  let meadowForeLegLeft: THREE.BufferGeometry | undefined;
  let meadowTegmina: THREE.BufferGeometry | undefined;

  if (isMeadow) {
    const eyeParts = [
      bakeTransformed(eyeRight, [0.064, 0.062, 0.02], [0.18, 0.24, -0.18]),
      bakeTransformed(eyeLeft, [-0.064, 0.062, 0.02], [0.18, -0.24, 0.18]),
    ];
    meadowEyes = mergeGeometries(eyeParts, false);
    eyeParts.forEach((p) => p.dispose());

    const antParts = [
      bakeTransformed(antennaRight, [0.026, 0, 0]),
      bakeTransformed(antennaLeft, [-0.026, 0, 0]),
    ];
    meadowAntennae = mergeGeometries(antParts, false);
    antParts.forEach((p) => p.dispose());

    const buildMidSide = (side: 1 | -1) => {
      const mParts = [
        bakeTransformed(side === 1 ? midFemurRight : midFemurLeft, [side * 0.095, 0.17, 0.09]),
        bakeTransformed(side === 1 ? midTibiaRight : midTibiaLeft, [side * 0.095 + side * 0.105, 0.17 + 0.045, 0.09 + 0.028]),
        bakeTransformed(tarsusSegments, [side * 0.095 + side * 0.167, 0.17 - 0.157, 0.09 - 0.022], [0, side * 0.55, 0], 0.72),
      ];
      return mParts;
    };
    const midAll = [...buildMidSide(1), ...buildMidSide(-1)];
    meadowMidLegs = mergeGeometries(midAll, false);
    midAll.forEach((p) => p.dispose());

    const buildForeSide = (side: 1 | -1) => {
      const fParts = [
        bakeTransformed(side === 1 ? foreFemurRight : foreFemurLeft, [0, 0, 0]),
        bakeTransformed(side === 1 ? foreTibiaRight : foreTibiaLeft, [side * 0.025, -0.005, 0.13]),
        bakeTransformed(tarsusSegments, [side * 0.025, -0.101, 0.228], [-0.4, side * 0.15, 0], 0.65),
      ];
      const m = mergeGeometries(fParts, false);
      fParts.forEach((p) => p.dispose());
      return m;
    };
    meadowForeLegRight = buildForeSide(1);
    meadowForeLegLeft = buildForeSide(-1);
    meadowTegmina = mergeGeometries([tegmenRight, tegmenLeft], false);
  }

  const result: GrasshopperGeometrySet = {
    cranium: createCraniumGeometry(isMeadow),
    eyeLeft,
    eyeRight,
    pronotum: createPronotumGeometry(isMeadow),
    thoraxSternum: createThoraxSternumGeometry(isMeadow),
    abdomen: createAbdomenGeometry(isMeadow),
    tegmenRight,
    tegmenLeft,
    hindwingRight: createHindwingGeometry(1, isMeadow),
    hindwingLeft: createHindwingGeometry(-1, isMeadow),
    hindFemurRight: createHindFemurGeometry(1, isMeadow),
    hindFemurLeft: createHindFemurGeometry(-1, isMeadow),
    hindTibia: createTaperedCurveGeometry(hindTibiaCurve, 0.019, 0.011, isMeadow ? 8 : 20, isMeadow ? 5 : 10),
    hindSpine: hindSpineGeo,
    hindSpur: hindSpurGeo,
    hindTibiaSpinesRight: buildHindSpinesAndSpurs(1),
    hindTibiaSpinesLeft: buildHindSpinesAndSpurs(-1),
    tarsusSegments,
    tarsusPulvilli: buildTarsusPulvilli(),
    tarsusClaws: buildTarsusClaws(),
    unitSphereLow: new THREE.SphereGeometry(1, isMeadow ? 6 : 8, isMeadow ? 4 : 6),
    kneeTorus: new THREE.TorusGeometry(0.018, 0.0055, 8, 14, Math.PI * 1.2),
    tympanumCyl: new THREE.CylinderGeometry(0.018, 0.018, 0.006, 12),
    tarsomere1,
    tarsomere2,
    tarsomere3,
    claw: clawGeo,
    midFemurRight,
    midFemurLeft,
    midTibiaRight,
    midTibiaLeft,
    foreFemurRight,
    foreFemurLeft,
    foreTibiaRight,
    foreTibiaLeft,
    antennaRight,
    antennaLeft,
    palpSegment: new THREE.CapsuleGeometry(0.0038, 0.024, 6, 8),
    mandibleRight: createTaperedCurveGeometry(mandibleCurveRight, 0.014, 0.002, 8, 8),
    mandibleLeft: createTaperedCurveGeometry(mandibleCurveLeft, 0.014, 0.002, 8, 8),
    labrum: labrumGeo,
    meadowEyes,
    meadowAntennae,
    meadowMidLegs,
    meadowForeLegRight,
    meadowForeLegLeft,
    meadowTegmina,
  };

  cachedGeometriesByDetail[detail] = result;
  return result;
}
