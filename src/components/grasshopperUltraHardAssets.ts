import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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

export interface UltraHardTextureSet {
  chitinBump?: THREE.CanvasTexture;
  chitinRoughness?: THREE.CanvasTexture;
  pronotumMap: THREE.CanvasTexture;
  pronotumBump?: THREE.CanvasTexture;
  craniumMap: THREE.CanvasTexture;
  abdomenMap: THREE.CanvasTexture;
  pleuraMap: THREE.CanvasTexture;
  eyeMap: THREE.CanvasTexture;
  eyeBump?: THREE.CanvasTexture;
  tegmenMap: THREE.CanvasTexture;
  tegmenBump?: THREE.CanvasTexture;
  femurMap: THREE.CanvasTexture;
  femurBump?: THREE.CanvasTexture;
  tibiaMap: THREE.CanvasTexture;
  antennaMap: THREE.CanvasTexture;
  limbMap: THREE.CanvasTexture;
}

interface UltraHardSharedBumpMaps {
  chitinBump: THREE.CanvasTexture;
  chitinRoughness: THREE.CanvasTexture;
  eyeBump: THREE.CanvasTexture;
}

const ultraTextureCache = new Map<string, UltraHardTextureSet>();
let ultraSharedBumpCache: UltraHardSharedBumpMaps | null = null;

function getSharedUltraHardBumpMaps(maxAnisotropy: number): UltraHardSharedBumpMaps {
  if (ultraSharedBumpCache) return ultraSharedBumpCache;
  const rand = mulberry32(44921);

  const prepData = (canvas: HTMLCanvasElement, rx = 1, ry = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (rx > 1 || ry > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
    }
    return tex;
  };

  // Shared micro-chitin cuticle pitting & roughness (128x128)
  const cbCanvas = document.createElement('canvas');
  cbCanvas.width = 128;
  cbCanvas.height = 128;
  const cbCtx = cbCanvas.getContext('2d')!;
  cbCtx.scale(0.25, 0.25);
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 512, 512);

  const crCanvas = document.createElement('canvas');
  crCanvas.width = 128;
  crCanvas.height = 128;
  const crCtx = crCanvas.getContext('2d')!;
  crCtx.scale(0.25, 0.25);
  crCtx.fillStyle = '#686868';
  crCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 850; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 0.8 + rand() * 1.8;
    const v = Math.floor(65 + rand() * 125);
    cbCtx.fillStyle = `rgb(${v},${v},${v})`;
    cbCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const rv = Math.floor(60 + rand() * 110);
    crCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    crCtx.fillRect(x, y, r * 1.5, r * 1.5);
  }

  // Fast tiled hexagonal ommatidia eye bump map
  const hexR = 3.0;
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
    const bg = tileCtx.createRadialGradient(cx, cy, 0, cx, cy, hexR * 0.9);
    bg.addColorStop(0, '#f4f4f4');
    bg.addColorStop(0.75, '#929292');
    bg.addColorStop(1, '#282828');
    tileCtx.fillStyle = bg;
    tileCtx.beginPath();
    tileCtx.arc(cx, cy, hexR * 0.88, 0, Math.PI * 2);
    tileCtx.fill();
  });

  const ebCanvas = document.createElement('canvas');
  ebCanvas.width = 256;
  ebCanvas.height = 256;
  const ebCtx = ebCanvas.getContext('2d')!;
  const pat = ebCtx.createPattern(tile, 'repeat');
  if (pat) {
    ebCtx.fillStyle = pat;
    ebCtx.fillRect(0, 0, 256, 256);
  }

  ultraSharedBumpCache = {
    chitinBump: prepData(cbCanvas, 3, 3),
    chitinRoughness: prepData(crCanvas, 3, 3),
    eyeBump: prepData(ebCanvas),
  };
  return ultraSharedBumpCache;
}

/**
 * Generates ultra-high-detail procedural textures modeled directly on
 * Romalea microptera (Eastern Lubber Grasshopper) photography.
 */
export function getUltraHardTextures(
  variantIndex: number,
  maxAnisotropy = 8,
  includeBump = true
): UltraHardTextureSet {
  const vIdx = ((variantIndex % 3) + 3) % 3;
  const cacheKey = `${vIdx}:${includeBump ? 1 : 0}`;
  const cached = ultraTextureCache.get(cacheKey);
  if (cached) return cached;

  const rand = mulberry32(881923 + vIdx * 4099);

  const ochreMain = vIdx === 0 ? '#cf8c32' : vIdx === 1 ? '#bf7728' : '#dba242';
  const ochreLight = vIdx === 0 ? '#e6c16c' : vIdx === 1 ? '#ddb25e' : '#eed17e';
  const rustFlank = vIdx === 0 ? '#a84d1a' : vIdx === 1 ? '#963f15' : '#b85b22';
  const crimsonWing = vIdx === 0 ? '#bd322b' : vIdx === 1 ? '#a82622' : '#cc4135';

  const prepColor = (canvas: HTMLCanvasElement, rx = 1, ry = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (rx > 1 || ry > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
    }
    return tex;
  };

  const prepData = (canvas: HTMLCanvasElement, rx = 1, ry = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    if (rx > 1 || ry > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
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

  // 2. Pronotum Armor Albedo & Optional Relief Bump
  const { canvas: proCanvas, ctx: pCtx } = createScaledCanvas(1024, 512);

  const { canvas: proBumpCanvas, ctx: pbCtx } = includeBump
    ? createScaledCanvas(1024, 512)
    : { canvas: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null };
  if (pbCtx) {
    pbCtx.fillStyle = '#808080';
    pbCtx.fillRect(0, 0, 1024, 512);
  }

  const pGrad = pCtx.createLinearGradient(0, 0, 0, 512);
  pGrad.addColorStop(0.0, ochreLight);
  pGrad.addColorStop(0.12, rustFlank);
  pGrad.addColorStop(0.32, ochreMain);
  pGrad.addColorStop(0.5, ochreMain);
  pGrad.addColorStop(0.68, ochreMain);
  pGrad.addColorStop(0.88, rustFlank);
  pGrad.addColorStop(1.0, ochreLight);
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 1024, 512);

  // Metazona (posterior triangle U > 0.62) warms into rich burnt-orange/rust with pale rim
  const metaGrad = pCtx.createLinearGradient(600, 0, 1024, 0);
  metaGrad.addColorStop(0, 'rgba(168, 77, 26, 0)');
  metaGrad.addColorStop(0.35, 'rgba(168, 77, 26, 0.78)');
  metaGrad.addColorStop(1, 'rgba(145, 62, 18, 0.9)');
  pCtx.fillStyle = metaGrad;
  pCtx.fillRect(600, 35, 424, 442);

  // Characteristic Romalea black mottled armor blotches across prozona & lateral lobes
  const drawSymmetricalBlotch = (cx: number, cyOffset: number, rx: number, ry: number, rot: number, alpha = 0.88) => {
    [256 - cyOffset, 256 + cyOffset].forEach((cy, sideIdx) => {
      pCtx.save();
      pCtx.translate(cx, cy);
      pCtx.rotate(sideIdx === 0 ? rot : -rot);
      pCtx.fillStyle = `rgba(18, 14, 10, ${alpha})`;
      pCtx.beginPath();
      pCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      pCtx.fill();
      pCtx.restore();
    });
  };

  drawSymmetricalBlotch(190, 52, 48, 22, 0.15, 0.85);
  drawSymmetricalBlotch(340, 44, 58, 28, -0.1, 0.9);
  drawSymmetricalBlotch(490, 58, 52, 24, 0.22, 0.88);
  drawSymmetricalBlotch(590, 72, 44, 20, -0.18, 0.85);
  drawSymmetricalBlotch(260, 128, 38, 18, 0.3, 0.82);
  drawSymmetricalBlotch(440, 140, 46, 22, -0.25, 0.85);
  drawSymmetricalBlotch(570, 125, 40, 16, 0.12, 0.8);

  // Fine organic dark speckles across pronotum
  for (let i = 0; i < 420; i++) {
    const sx = 40 + rand() * 920;
    const sy = 30 + rand() * 452;
    const sr = 1.2 + rand() * 3.8;
    pCtx.fillStyle = rand() > 0.25 ? 'rgba(20, 15, 10, 0.55)' : 'rgba(235, 195, 110, 0.35)';
    pCtx.beginPath();
    pCtx.ellipse(sx, sy, sr * 1.4, sr, rand() * Math.PI, 0, Math.PI * 2);
    pCtx.fill();

    if (pbCtx) {
      pbCtx.fillStyle = rand() > 0.5 ? '#585858' : '#a8a8a8';
      pbCtx.beginPath();
      pbCtx.arc(sx, sy, sr * 0.9, 0, Math.PI * 2);
      pbCtx.fill();
    }
  }

  // Carved transverse sulci grooves (dark crevice + raised ridge edge)
  [265, 430, 585].forEach((sx) => {
    pCtx.strokeStyle = 'rgba(15, 11, 8, 0.82)';
    pCtx.lineWidth = 6;
    pCtx.beginPath();
    pCtx.moveTo(sx, 36);
    pCtx.lineTo(sx + 16, 476);
    pCtx.stroke();

    if (pbCtx) {
      pbCtx.strokeStyle = '#323232';
      pbCtx.lineWidth = 8;
      pbCtx.beginPath();
      pbCtx.moveTo(sx, 36);
      pbCtx.lineTo(sx + 16, 476);
      pbCtx.stroke();
    }
  });

  // Crisp pale golden-ochre median dorsal stripe & marginal border rim
  pCtx.fillStyle = ochreLight;
  pCtx.fillRect(0, 249, 1024, 14);
  pCtx.fillRect(0, 0, 1024, 24);
  pCtx.fillRect(0, 488, 1024, 24);
  // Posterior V-rim highlight
  const rimGrad = pCtx.createLinearGradient(940, 0, 1024, 0);
  rimGrad.addColorStop(0, 'rgba(230, 193, 108, 0)');
  rimGrad.addColorStop(0.65, ochreLight);
  rimGrad.addColorStop(1, ochreLight);
  pCtx.fillStyle = rimGrad;
  pCtx.fillRect(940, 24, 84, 464);

  // Dark outline just inside the pale rim
  pCtx.fillStyle = 'rgba(22, 16, 10, 0.72)';
  pCtx.fillRect(0, 24, 1024, 6);
  pCtx.fillRect(0, 482, 1024, 6);

  // 3. Cranium Texture
  const { canvas: craniumCanvas, ctx: cCtx } = createScaledCanvas(512, 512);
  const cGrad = cCtx.createLinearGradient(0, 0, 0, 512);
  cGrad.addColorStop(0.0, ochreLight);
  cGrad.addColorStop(0.28, ochreMain);
  cGrad.addColorStop(0.5, ochreMain);
  cGrad.addColorStop(0.72, ochreMain);
  cGrad.addColorStop(1.0, ochreLight);
  cCtx.fillStyle = cGrad;
  cCtx.fillRect(0, 0, 512, 512);

  // Dark charcoal subocular & vertex streaks (visible in Image 1 & 2)
  cCtx.fillStyle = 'rgba(20, 15, 10, 0.78)';
  cCtx.fillRect(60, 128, 380, 28);
  cCtx.fillRect(60, 356, 380, 28);
  cCtx.fillRect(140, 206, 360, 26);
  cCtx.fillRect(140, 280, 360, 26);
  // Pale median crown stripe
  cCtx.fillStyle = ochreLight;
  cCtx.fillRect(0, 247, 512, 18);
  for (let i = 0; i < 240; i++) {
    cCtx.fillStyle = 'rgba(22, 16, 10, 0.35)';
    cCtx.fillRect(rand() * 512, rand() * 512, 2.5, 2.5);
  }

  // 4. Abdomen Texture: Dark mahogany-black tergites with burnt-orange lateral accents & pale edges
  const { canvas: abdCanvas, ctx: aCtx } = createScaledCanvas(1024, 512);
  const aGrad = aCtx.createLinearGradient(0, 0, 0, 512);
  aGrad.addColorStop(0.0, '#783b18');
  aGrad.addColorStop(0.18, '#b5561d');
  aGrad.addColorStop(0.28, '#2b1d14');
  aGrad.addColorStop(0.5, '#19130f');
  aGrad.addColorStop(0.72, '#2b1d14');
  aGrad.addColorStop(0.82, '#b5561d');
  aGrad.addColorStop(1.0, '#783b18');
  aCtx.fillStyle = aGrad;
  aCtx.fillRect(0, 0, 1024, 512);

  // Segment rings (9 segments): dark intersegmental seam + warm orange-amber flank flash + pale posterior rim
  for (let s = 0; s < 9; s++) {
    const sx0 = (s / 9) * 1024;
    const sw = 1024 / 9;
    // Amber-orange lateral patch on each segment (as seen in Image 1)
    aCtx.fillStyle = 'rgba(196, 94, 28, 0.68)';
    aCtx.fillRect(sx0 + 18, 92, sw - 34, 48);
    aCtx.fillRect(sx0 + 18, 372, sw - 34, 48);

    // Pale ochre-tan thin posterior border of tergite
    aCtx.fillStyle = 'rgba(218, 175, 98, 0.5)';
    aCtx.fillRect(sx0 + sw - 11, 50, 5, 412);

    // Deep jet-black intersegmental groove
    aCtx.fillStyle = '#0d0a08';
    aCtx.fillRect(sx0 + sw - 6, 0, 7, 512);

    // Spiracle pore
    if (s < 7) {
      aCtx.fillStyle = '#e5b864';
      aCtx.beginPath();
      aCtx.arc(sx0 + sw * 0.45, 148, 4.5, 0, Math.PI * 2);
      aCtx.arc(sx0 + sw * 0.45, 364, 4.5, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.fillStyle = '#090705';
      aCtx.beginPath();
      aCtx.arc(sx0 + sw * 0.45, 148, 2.5, 0, Math.PI * 2);
      aCtx.arc(sx0 + sw * 0.45, 364, 2.5, 0, Math.PI * 2);
      aCtx.fill();
    }
  }
  // Dark charcoal dorsal apex tip (Image 2)
  const tipGrad = aCtx.createLinearGradient(760, 0, 1024, 0);
  tipGrad.addColorStop(0, 'rgba(18, 14, 12, 0)');
  tipGrad.addColorStop(0.5, 'rgba(18, 14, 12, 0.85)');
  tipGrad.addColorStop(1, '#120e0c');
  aCtx.fillStyle = tipGrad;
  aCtx.fillRect(760, 0, 264, 512);

  // 5. Thoracic Pleura Texture: Sculpted burnt-orange & black lateral thorax plates
  const { canvas: pleuraCanvas, ctx: plCtx } = createScaledCanvas(512, 256);
  plCtx.fillStyle = rustFlank;
  plCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 18; i++) {
    plCtx.fillStyle = i % 3 === 0 ? ochreLight : '#17120d';
    plCtx.globalAlpha = i % 3 === 0 ? 0.55 : 0.78;
    plCtx.beginPath();
    plCtx.ellipse(
      40 + rand() * 430,
      30 + rand() * 196,
      14 + rand() * 34,
      8 + rand() * 20,
      (rand() - 0.5) * 1.2,
      0,
      Math.PI * 2
    );
    plCtx.fill();
  }
  plCtx.globalAlpha = 1.0;

  // 6. Compound Eye Texture (fast tiled hexagonal ommatidia grid)
  const { canvas: eyeCanvas, ctx: eCtx } = createScaledCanvas(256, 256);
  const eGrad = eCtx.createRadialGradient(128, 128, 18, 128, 128, 140);
  eGrad.addColorStop(0, '#5a1e13');
  eGrad.addColorStop(0.6, '#3c130c');
  eGrad.addColorStop(1, '#1c0905');
  eCtx.fillStyle = eGrad;
  eCtx.fillRect(0, 0, 256, 256);

  if (includeBump) {
    const hexR = 3.0;
    const hexH = hexR * Math.sqrt(3);
    const tileW = Math.max(6, Math.round(hexR * 3));
    const tileH = Math.max(4, Math.round(hexH));
    const hTile = document.createElement('canvas');
    hTile.width = tileW;
    hTile.height = tileH;
    const htCtx = hTile.getContext('2d')!;
    htCtx.strokeStyle = 'rgba(18, 6, 3, 0.35)';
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

  // 7. Brachypterous Romalea Tegmina Texture + Optional High-Relief Venation Bump
  const { canvas: tegCanvas, ctx: tCtx } = createScaledCanvas(1024, 512);

  const { canvas: tegBumpCanvas, ctx: tbCtx } = includeBump
    ? createScaledCanvas(1024, 512)
    : { canvas: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null };
  if (tbCtx) {
    tbCtx.fillStyle = '#383838';
    tbCtx.fillRect(0, 0, 1024, 512);
  }

  // Dark charcoal base membrane with vivid crimson-rose medial/posterior glow (Image 1 & 2!)
  tCtx.fillStyle = '#181410';
  tCtx.fillRect(0, 0, 1024, 512);

  // Crimson-rose patch inside the middle-to-posterior cells (characteristic Romalea hindwing/tegmen pigment)
  const redGlow = tCtx.createRadialGradient(640, 225, 40, 620, 225, 360);
  redGlow.addColorStop(0.0, crimsonWing);
  redGlow.addColorStop(0.55, 'rgba(165, 38, 32, 0.88)');
  redGlow.addColorStop(0.85, 'rgba(70, 22, 18, 0.45)');
  redGlow.addColorStop(1.0, 'rgba(24, 20, 16, 0)');
  tCtx.fillStyle = redGlow;
  tCtx.fillRect(180, 50, 820, 380);

  // Warm ochre-tan wash near dorsal anal field (top of canvas, V -> 1) and costal margin
  const dorsalWash = tCtx.createLinearGradient(0, 0, 0, 512);
  dorsalWash.addColorStop(0.0, 'rgba(185, 145, 76, 0.55)');
  dorsalWash.addColorStop(0.22, 'rgba(185, 145, 76, 0)');
  dorsalWash.addColorStop(0.76, 'rgba(185, 145, 76, 0)');
  dorsalWash.addColorStop(1.0, 'rgba(195, 148, 72, 0.42)');
  tCtx.fillStyle = dorsalWash;
  tCtx.fillRect(0, 0, 1024, 512);

  // Dark cell pockets scattered across the red & ochre fields so it looks like a crisp black reticulated mesh
  for (let i = 0; i < 190; i++) {
    const cx = 40 + rand() * 940;
    const cy = 24 + rand() * 464;
    const rx = 5 + rand() * 14;
    const ry = 4 + rand() * 10;
    tCtx.fillStyle = rand() > 0.25 ? 'rgba(14, 11, 9, 0.85)' : 'rgba(190, 46, 38, 0.72)';
    tCtx.beginPath();
    tCtx.ellipse(cx, cy, rx, ry, (rand() - 0.5) * 0.6, 0, Math.PI * 2);
    tCtx.fill();
  }

  // Coarse golden-ochre polygonal cross-vein network (archedictyon) raised above dark/red cells
  tCtx.strokeStyle = ochreLight;
  tCtx.lineWidth = 3.2;
  if (tbCtx) {
    tbCtx.strokeStyle = '#c8c8c8';
    tbCtx.lineWidth = 4.0;
  }
  for (let x = 20; x < 1005; x += 22) {
    for (let y = 18; y < 494; y += 34) {
      const jx = (rand() - 0.5) * 14;
      const jy = (rand() - 0.5) * 12;
      tCtx.beginPath();
      tCtx.moveTo(x, y);
      tCtx.lineTo(x + jx, y + 32 + jy);
      tCtx.stroke();

      if (tbCtx) {
        tbCtx.beginPath();
        tbCtx.moveTo(x, y);
        tbCtx.lineTo(x + jx, y + 32 + jy);
        tbCtx.stroke();
      }

      if (rand() > 0.35) {
        tCtx.beginPath();
        tCtx.moveTo(x, y + 16);
        tCtx.lineTo(x + 22 + jx * 0.5, y + 16 + jy);
        tCtx.stroke();

        if (tbCtx) {
          tbCtx.beginPath();
          tbCtx.moveTo(x, y + 16);
          tbCtx.lineTo(x + 22 + jx * 0.5, y + 16 + jy);
          tbCtx.stroke();
        }
      }
    }
  }

  // Heavy golden-ochre primary longitudinal veins (with dark shadow edges for depth!)
  const lubberVeins = [
    { y0: 448, yM: 458, y1: 350, w: 7.5 },
    { y0: 382, yM: 392, y1: 300, w: 6.5 },
    { y0: 315, yM: 320, y1: 255, w: 6.0 },
    { y0: 250, yM: 245, y1: 215, w: 5.5 },
    { y0: 185, yM: 175, y1: 175, w: 5.0 },
    { y0: 120, yM: 112, y1: 135, w: 4.5 },
    { y0: 62, yM: 58, y1: 92, w: 4.0 },
  ];
  lubberVeins.forEach((v) => {
    tCtx.strokeStyle = 'rgba(15, 11, 8, 0.85)';
    tCtx.lineWidth = v.w + 3.5;
    tCtx.beginPath();
    tCtx.moveTo(0, v.y0);
    tCtx.bezierCurveTo(340, v.yM, 680, v.yM - 8, 1024, v.y1);
    tCtx.stroke();

    tCtx.strokeStyle = ochreLight;
    tCtx.lineWidth = v.w;
    tCtx.beginPath();
    tCtx.moveTo(0, v.y0);
    tCtx.bezierCurveTo(340, v.yM, 680, v.yM - 8, 1024, v.y1);
    tCtx.stroke();

    if (tbCtx) {
      tbCtx.strokeStyle = '#ffffff';
      tbCtx.lineWidth = v.w + 1.5;
      tbCtx.beginPath();
      tbCtx.moveTo(0, v.y0);
      tbCtx.bezierCurveTo(340, v.yM, 680, v.yM - 8, 1024, v.y1);
      tbCtx.stroke();
    }
  });

  // 8. Hind Femur Texture: Golden-ochre with bold black chevron dashes & spots + glossy black knee
  const { canvas: femurCanvas, ctx: fCtx } = createScaledCanvas(1024, 512);

  const { canvas: femurBumpCanvas, ctx: fbCtx } = includeBump
    ? createScaledCanvas(1024, 512)
    : { canvas: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null };
  if (fbCtx) {
    fbCtx.fillStyle = '#707070';
    fbCtx.fillRect(0, 0, 1024, 512);
  }

  const fGrad = fCtx.createLinearGradient(0, 0, 0, 512);
  fGrad.addColorStop(0.0, ochreLight);
  fGrad.addColorStop(0.16, ochreMain);
  fGrad.addColorStop(0.45, '#b8762a');
  fGrad.addColorStop(0.55, '#b8762a');
  fGrad.addColorStop(0.84, ochreMain);
  fGrad.addColorStop(1.0, ochreLight);
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 1024, 512);

  // Dark longitudinal carina grooves bounding the outer/inner chevron field
  [64, 194, 318, 448].forEach((ly) => {
    fCtx.fillStyle = 'rgba(20, 15, 10, 0.72)';
    fCtx.fillRect(0, ly - 5, 900, 10);
    fCtx.fillStyle = ochreLight;
    fCtx.fillRect(0, ly - 2, 900, 4);
    if (fbCtx) {
      fbCtx.fillStyle = '#ececec';
      fbCtx.fillRect(0, ly - 4, 900, 8);
    }
  });

  // Bold Romalea chevron dashes & black spots inside the lateral medial field (V ≈ 0.25 and 0.75)
  for (let c = 45; c < 840; c += 30) {
    const fade = Math.max(0.25, 1 - c / 900);
    [128, 384].forEach((centerY) => {
      // Upper arm of chevron dash
      fCtx.fillStyle = `rgba(18, 14, 10, ${0.9 * fade})`;
      fCtx.save();
      fCtx.translate(c, centerY - 22);
      fCtx.rotate(-0.55);
      fCtx.beginPath();
      fCtx.ellipse(0, 0, 14 * fade + 4, 5.5, 0, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.restore();

      // Lower arm of chevron dash
      fCtx.save();
      fCtx.translate(c, centerY + 22);
      fCtx.rotate(0.55);
      fCtx.beginPath();
      fCtx.ellipse(0, 0, 14 * fade + 4, 5.5, 0, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.restore();

      if (fbCtx) {
        fbCtx.strokeStyle = '#ffffff';
        fbCtx.lineWidth = 7;
        fbCtx.beginPath();
        fbCtx.moveTo(c + 14, centerY - 48);
        fbCtx.lineTo(c - 14, centerY);
        fbCtx.lineTo(c + 14, centerY + 48);
        fbCtx.stroke();
      }
    });

    // Scattered black speckles on dorsal/ventral edges of femur (Image 1)
    if (rand() > 0.25) {
      fCtx.fillStyle = 'rgba(18, 14, 10, 0.85)';
      fCtx.beginPath();
      fCtx.ellipse(c + 8, 224 + rand() * 64, 5 + rand() * 8, 4 + rand() * 5, 0, 0, Math.PI * 2);
      fCtx.fill();
    }
  }

  // Glossy Jet-Black Knee Crescent at distal end (U > 0.87)
  const kneeGrad = fCtx.createLinearGradient(875, 0, 1024, 0);
  kneeGrad.addColorStop(0, 'rgba(16, 13, 10, 0)');
  kneeGrad.addColorStop(0.28, 'rgba(16, 13, 10, 0.88)');
  kneeGrad.addColorStop(1, '#100d0a');
  fCtx.fillStyle = kneeGrad;
  fCtx.fillRect(875, 0, 149, 512);

  // 9. Hind Tibia Texture: Dark knee condyle -> rich golden-ochre shaft with dark posterior stripe
  const { canvas: tibiaCanvas, ctx: tiCtx } = createScaledCanvas(512, 128);
  const tiGrad = tiCtx.createLinearGradient(0, 0, 512, 0);
  tiGrad.addColorStop(0.0, '#120f0b');
  tiGrad.addColorStop(0.08, ochreMain);
  tiGrad.addColorStop(0.88, ochreLight);
  tiGrad.addColorStop(1.0, '#96541e');
  tiCtx.fillStyle = tiGrad;
  tiCtx.fillRect(0, 0, 512, 128);
  tiCtx.fillStyle = 'rgba(24, 18, 12, 0.55)';
  tiCtx.fillRect(30, 56, 460, 14);

  // 10. Annulated Antennae Texture: Alternating amber-ochre & jet-black segments!
  const { canvas: antCanvas, ctx: antCtx } = createScaledCanvas(512, 64);
  antCtx.fillStyle = '#14100c';
  antCtx.fillRect(0, 0, 512, 64);
  for (let seg = 0; seg < 18; seg++) {
    const x = (seg / 18) * 512;
    const w = 512 / 18;
    antCtx.fillStyle = seg % 2 === 0 ? ochreLight : '#18130e';
    if (seg > 14) antCtx.fillStyle = '#18130e';
    antCtx.fillRect(x, 0, w * 0.72, 64);
    antCtx.fillStyle = 'rgba(15, 11, 8, 0.8)';
    antCtx.fillRect(x + w * 0.72, 0, w * 0.28, 64);
  }

  // 11. Fore/Mid Limb Spotted Amber Texture
  const { canvas: limbCanvas, ctx: lCtx } = createScaledCanvas(512, 128);
  lCtx.fillStyle = ochreMain;
  lCtx.fillRect(0, 0, 512, 128);
  lCtx.fillStyle = 'rgba(20, 15, 10, 0.65)';
  lCtx.fillRect(0, 54, 512, 16);
  for (let i = 0; i < 65; i++) {
    lCtx.fillStyle = 'rgba(18, 14, 10, 0.82)';
    lCtx.beginPath();
    lCtx.ellipse(rand() * 512, rand() * 128, 4 + rand() * 9, 3 + rand() * 6, 0, 0, Math.PI * 2);
    lCtx.fill();
  }
  lCtx.fillStyle = '#14100c';
  lCtx.fillRect(468, 0, 44, 128);

  const sharedBumps = includeBump ? getSharedUltraHardBumpMaps(maxAnisotropy) : null;

  const set: UltraHardTextureSet = {
    chitinBump: sharedBumps?.chitinBump,
    chitinRoughness: sharedBumps?.chitinRoughness,
    pronotumMap: prepColor(proCanvas),
    pronotumBump: proBumpCanvas ? prepData(proBumpCanvas) : undefined,
    craniumMap: prepColor(craniumCanvas),
    abdomenMap: prepColor(abdCanvas),
    pleuraMap: prepColor(pleuraCanvas),
    eyeMap: prepColor(eyeCanvas),
    eyeBump: sharedBumps?.eyeBump,
    tegmenMap: prepColor(tegCanvas),
    tegmenBump: tegBumpCanvas ? prepData(tegBumpCanvas) : undefined,
    femurMap: prepColor(femurCanvas),
    femurBump: femurBumpCanvas ? prepData(femurBumpCanvas) : undefined,
    tibiaMap: prepColor(tibiaCanvas),
    antennaMap: prepColor(antCanvas),
    limbMap: prepColor(limbCanvas),
  };

  ultraTextureCache.set(cacheKey, set);
  return set;
}

// ==================== LUBBER SCULPTED GEOMETRIES ====================

export interface UltraHardGeometrySet {
  cranium: THREE.BufferGeometry;
  eyeLeft: THREE.BufferGeometry;
  eyeRight: THREE.BufferGeometry;
  pronotum: THREE.BufferGeometry;
  pleuraRight: THREE.BufferGeometry;
  pleuraLeft: THREE.BufferGeometry;
  thoraxSternum: THREE.BufferGeometry;
  abdomen: THREE.BufferGeometry;
  tegmenRight: THREE.BufferGeometry;
  tegmenLeft: THREE.BufferGeometry;
  hindFemurRight: THREE.BufferGeometry;
  hindFemurLeft: THREE.BufferGeometry;
  hindTibia: THREE.BufferGeometry;
  hindSpine: THREE.BufferGeometry;
  hindSpur: THREE.BufferGeometry;
  hindTibiaSpinesDarkRight: THREE.BufferGeometry;
  hindTibiaSpinesDarkLeft: THREE.BufferGeometry;
  hindTibiaSpinesOchreRight: THREE.BufferGeometry;
  hindTibiaSpinesOchreLeft: THREE.BufferGeometry;
  tarsusSegments: THREE.BufferGeometry;
  tarsusDarkParts: THREE.BufferGeometry;
  tarsusPulvilli: THREE.BufferGeometry;
  unitSphereLow: THREE.BufferGeometry;
  kneeTorus: THREE.BufferGeometry;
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
  palpRight: THREE.BufferGeometry;
  palpLeft: THREE.BufferGeometry;
  mandibleRight: THREE.BufferGeometry;
  mandibleLeft: THREE.BufferGeometry;
  labrum: THREE.BufferGeometry;
  ovipositorUpper: THREE.BufferGeometry;
  ovipositorLower: THREE.BufferGeometry;
  meadowEyes?: THREE.BufferGeometry;
  meadowAntennae?: THREE.BufferGeometry;
  meadowPleura?: THREE.BufferGeometry;
  meadowMidLegs?: THREE.BufferGeometry;
  meadowForeLegRight?: THREE.BufferGeometry;
  meadowForeLegLeft?: THREE.BufferGeometry;
  meadowHindSpinesRight?: THREE.BufferGeometry;
  meadowHindSpinesLeft?: THREE.BufferGeometry;
  meadowTegmina?: THREE.BufferGeometry;
}

const cachedUltraGeosByDetail: Partial<Record<'meadow' | 'closeup', UltraHardGeometrySet>> = {};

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

function createLubberCraniumGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 8 : 24, isMeadow ? 8 : 24, (u, theta, out) => {
    const z = 0.095 - u * 0.175;
    const taperBack = u > 0.7 ? 1 - ((u - 0.7) / 0.3) * 0.3 : 1;
    const roundFront = u < 0.18 ? Math.sin((u / 0.18) * (Math.PI / 2)) : 1;
    const env = Math.max(0.02, roundFront * taperBack);

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const cheekFlare = cosT < 0 ? 1 + Math.abs(cosT) * 0.25 : 1 - cosT * 0.2;
    const rx = 0.092 * cheekFlare * env;
    const ry = 0.142 * env;

    const yShift = -0.02 - u * 0.012;
    const zTilt = -cosT * 0.03 * (1 - u * 0.5);
    const fronsRidge = u < 0.45 && Math.abs(cosT) < 0.6 ? Math.pow(Math.cos(theta * 2), 4) * 0.005 : 0;

    out.set(sinT * rx, cosT * ry + yShift, z + zTilt + fronsRidge);
  });
}

function createLubberEyeGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 6 : 18, isMeadow ? 6 : 20, (u, theta, out) => {
    const profile = Math.sin(u * Math.PI);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const bulge = side * sinT > 0 ? 1.0 : 0.35;
    const rx = 0.038 * profile * bulge;
    const ry = 0.038 * profile;
    const z = 0.052 - u * 0.104;
    const yCurve = Math.sin(u * Math.PI) * 0.008;
    out.set(sinT * rx, cosT * ry * 1.42 + yCurve, z * 0.88);
  });
}

// Broad trapezoidal Romalea pronotum with pointed V-shaped posterior shield & carved sulci
function createLubberPronotumGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 12 : 42, isMeadow ? 10 : 34, (u, theta, out) => {
    // u=0 (collar behind head) -> u=1 (pointed V-tip over wing bases)
    const z = 0.19 - u * 0.42;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    const frontRound = u < 0.06 ? Math.sin((u / 0.06) * (Math.PI / 2)) : 1;
    // Trapezoidal expansion from front collar (0.78) to broad shoulders at u=0.58 (1.12), then pointed V-metazona!
    const widthCurve =
      u < 0.58
        ? 0.78 + 0.34 * Math.sin((u / 0.58) * (Math.PI / 2))
        : 1.12 * Math.pow(Math.max(0.01, 1 - (u - 0.58) / 0.42), 0.72);

    // 3 deep transverse sulci across the pronotum
    const sulcus =
      0.009 * Math.exp(-Math.pow((u - 0.26) / 0.022, 2)) +
      0.013 * Math.exp(-Math.pow((u - 0.42) / 0.024, 2)) +
      0.011 * Math.exp(-Math.pow((u - 0.56) / 0.022, 2));

    const lobeFlare = cosT < 0.15 ? 1 + Math.max(0, -cosT) * 0.16 : 1;
    const flatBottom = cosT < -0.52 ? 0.48 + 0.52 * Math.cos(((-cosT - 0.52) / 0.48) * (Math.PI / 2)) : 1;

    // Sharp dorsal keel & lateral shoulders (very prominent in Image 2)
    const dorsalKeel = cosT > 0.68 ? Math.pow((cosT - 0.68) / 0.32, 2.0) * 0.032 : 0;
    const latShoulder =
      cosT > 0.35 && Math.abs(sinT) > 0.5 && Math.abs(sinT) < 0.88
        ? 0.012 * Math.exp(-Math.pow((Math.abs(sinT) - 0.68) / 0.12, 2))
        : 0;

    // Posterior V-shield flattens onto top of wings
    const rearFlatten = u > 0.58 ? 1 - ((u - 0.58) / 0.42) * 0.78 : 1;
    const yLift = u > 0.58 ? ((u - 0.58) / 0.42) * 0.095 : 0;

    const rx = Math.max(0.003, (0.148 * widthCurve * lobeFlare - sulcus) * frontRound);
    const ry = Math.max(0.003, (0.145 * flatBottom - sulcus) * frontRound * rearFlatten);

    out.set(
      sinT * rx,
      cosT * ry + dorsalKeel * frontRound * (1 - Math.max(0, u - 0.82) * 4) + latShoulder * frontRound + yLift,
      z
    );
  });
}

function createLubberPleuraGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 6 : 16, isMeadow ? 6 : 16, (u, theta, out) => {
    const z = 0.06 - u * 0.28;
    const env = Math.sin(u * Math.PI);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const rib = Math.sin(u * Math.PI * 3) * 0.006;
    out.set(side * (0.095 + sinT * 0.038 * env + rib), -0.02 + cosT * 0.075 * env, z);
  });
}

function createLubberSternumGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 6 : 18, isMeadow ? 6 : 18, (u, theta, out) => {
    const z = 0.15 - u * 0.34;
    const env = Math.sin(u * Math.PI);
    out.set(Math.sin(theta) * 0.118 * (0.4 + 0.6 * env), Math.cos(theta) * 0.095 * (0.4 + 0.6 * env) - 0.045, z);
  });
}

// Stout, deep, heavily-armored Romalea Abdomen extending PAST the short wings
function createLubberAbdomenGeometry(isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(isMeadow ? 16 : 76, isMeadow ? 8 : 26, (u, theta, out) => {
    const z = -u * 0.86;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Stout plump belly in segments 1-4, tapering steeply at segments 7-9 to dark tip
    const env =
      u < 0.22
        ? 0.92 + (u / 0.22) * 0.12
        : 1.04 * Math.pow(Math.max(0.03, 1 - (u - 0.22) / 0.78), 0.62);
    const tipCap = u > 0.94 ? Math.cos(((u - 0.94) / 0.06) * (Math.PI / 2)) : 1;

    // Bold sawtooth overlapping tergite armor rings (9 segments)
    const segPhase = (u * 9) % 1;
    const tergiteStep = u > 0.03 && u < 0.94 ? (1 - segPhase) * 0.011 : 0;

    const dorsalKeel = cosT > 0.7 ? Math.pow((cosT - 0.7) / 0.3, 2) * 0.016 : 0;
    const ventralCurve = cosT < -0.45 ? 0.88 : 1;

    const rx = Math.max(0.003, (0.112 * env + tergiteStep * 0.75) * tipCap);
    const ry = Math.max(0.003, (0.132 * env * ventralCurve + tergiteStep) * tipCap);

    // Subtle upward scoop of abdomen tip as seen in Image 1
    const yArch = -0.048 * Math.sin(u * Math.PI * 0.88) + (u > 0.6 ? Math.pow((u - 0.6) / 0.4, 1.7) * 0.055 : 0);

    out.set(sinT * rx, cosT * ry + dorsalKeel * env + yArch, z);
  });
}

// Brachypterous short Lubber Tegmen (stops before abdominal tip, broad oval blade tapering to pointed tip)
function createLubberTegmenGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  return buildLoftedGeometry(
    isMeadow ? 10 : 36,
    isMeadow ? 6 : 18,
    (u, theta, out) => {
      const length = 0.68; // Short brachypterous wings exposing abdomen tip!
      const z = -u * length;

      // Broad at shoulder/mid-wing, curving down to an almond-pointed tip
      const baseExpand = u < 0.16 ? 0.52 + 0.48 * Math.sin((u / 0.16) * (Math.PI / 2)) : 1;
      const tipTaper = u > 0.45 ? Math.pow(Math.cos(((u - 0.45) / 0.55) * (Math.PI / 2)), 0.78) : 1;
      const widthProfile = Math.max(0.012, baseExpand * tipTaper);

      const halfChord = 0.125 * widthProfile;
      const halfThick = 0.0055 * (1 - u * 0.45);

      const chordPos = Math.sin(theta);
      const thickPos = Math.cos(theta);

      // Gentle tent roof angle that meets cleanly along dorsal midline and hugs abdomen flanks
      const roofAngle = 0.98;
      const archCamber = (1 - chordPos * chordPos) * 0.022 * widthProfile;
      const localSpan = (chordPos + 1) * 0.5;

      const x =
        side *
        (0.004 +
          localSpan * halfChord * 1.18 * Math.sin(roofAngle) +
          thickPos * halfThick * Math.cos(roofAngle) +
          archCamber);

      const y =
        0.042 -
        localSpan * halfChord * 1.38 * Math.cos(roofAngle) +
        thickPos * halfThick * Math.sin(roofAngle) +
        archCamber * 0.45 -
        u * 0.068;

      out.set(x, y, z);
    },
    (u, _v, theta) => [u, 1 - (Math.sin(theta) + 1) * 0.5]
  );
}

// Massive Lubber Saltatorial Hind Femur (length = 0.564 to reach high knee)
function createLubberHindFemurGeometry(side: 1 | -1, isMeadow: boolean): THREE.BufferGeometry {
  const length = 0.564;
  const uSegs = isMeadow ? 10 : 36;
  const vSegs = isMeadow ? 8 : 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const y = u * length;

    const baseSwell = u < 0.16 ? 0.52 + 0.48 * Math.sin((u / 0.16) * (Math.PI / 2)) : 1;
    const bellyCurve = Math.pow(Math.max(0.18, 1 - Math.max(0, u - 0.18) / 0.82), 1.08);
    const kneeFlare = u > 0.86 ? Math.sin(((u - 0.86) / 0.14) * Math.PI) * 0.22 : 0;

    const ryDepth = 0.094 * baseSwell * bellyCurve + kneeFlare * 0.065;
    const rxWidth = 0.04 * baseSwell * (0.45 + 0.55 * bellyCurve) + kneeFlare * 0.055;

    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const theta = (v - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      const isInner = side * sinT < 0;
      const sideFactor = isInner ? 0.5 : 1.18;
      const carina = Math.abs(cosT) > 0.86 ? 0.006 * Math.pow((Math.abs(cosT) - 0.86) / 0.14, 2) : 0;
      const bowX = side * Math.sin(u * Math.PI) * 0.012;
      const bowZ = Math.sin(u * Math.PI) * 0.02;

      positions.push(
        sinT * rxWidth * sideFactor + bowX,
        y,
        cosT * (ryDepth + carina) + bowZ
      );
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

    let r = rStart + (rEnd - rStart) * u;
    if (fluteRatio > 0) {
      r *= 1 + Math.sin(u * Math.PI * 36) * fluteRatio;
    }

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);

      positions.push(
        P.x + r * (cos * N.x + sin * B.x),
        P.y + r * (cos * N.y + sin * B.y),
        P.z + r * (cos * N.z + sin * B.z)
      );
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

export function getUltraHardGeometries(detail: 'meadow' | 'closeup' = 'closeup'): UltraHardGeometrySet {
  const cached = cachedUltraGeosByDetail[detail];
  if (cached) return cached;
  const isMeadow = detail === 'meadow';

  // Hind Tibia (length = 0.555 from knee down to ankle)
  const hindTibiaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.18, -0.01),
    new THREE.Vector3(0, -0.38, -0.006),
    new THREE.Vector3(0, -0.555, 0),
  ]);

  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.02, -0.005),
    new THREE.Vector3(0, 0.04, -0.015),
  ]);

  const spurCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.025, 0.007),
    new THREE.Vector3(0, -0.048, 0.02),
  ]);

  const clawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.004, 0.014),
    new THREE.Vector3(0, -0.018, 0.024),
  ]);

  // Prominent forward-extending banded antennae (Image 1 & Image 2)
  const antennaCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.025, 0.06, 0.1),
    new THREE.Vector3(0.075, 0.085, 0.24),
    new THREE.Vector3(0.145, 0.075, 0.39),
    new THREE.Vector3(0.21, 0.045, 0.51),
  ]);
  const antennaCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.025, 0.06, 0.1),
    new THREE.Vector3(-0.075, 0.085, 0.24),
    new THREE.Vector3(-0.145, 0.075, 0.39),
    new THREE.Vector3(-0.21, 0.045, 0.51),
  ]);

  // Curved banded sensory palps curving forward-downward under face (Image 1)
  const palpCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.012, -0.018, 0.024),
    new THREE.Vector3(0.006, -0.042, 0.032),
    new THREE.Vector3(-0.006, -0.056, 0.018),
  ]);
  const palpCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.012, -0.018, 0.024),
    new THREE.Vector3(-0.006, -0.042, 0.032),
    new THREE.Vector3(0.006, -0.056, 0.018),
  ]);

  const mandibleCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.007, -0.026, 0.004),
    new THREE.Vector3(-0.014, -0.044, 0.002),
  ]);
  const mandibleCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.007, -0.026, 0.004),
    new THREE.Vector3(0.014, -0.044, 0.002),
  ]);

  // Mid leg splayed wide & slightly backward (Image 2!) from [±0.105, 0.175, 0.06]
  const midFemurCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.075, 0.028, -0.008),
    new THREE.Vector3(0.145, 0.035, -0.02),
  ]);
  const midFemurCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.075, 0.028, -0.008),
    new THREE.Vector3(-0.145, 0.035, -0.02),
  ]);

  const midTibiaCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.04, -0.095, -0.022),
    new THREE.Vector3(0.075, -0.195, -0.04),
  ]);
  const midTibiaCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.04, -0.095, -0.022),
    new THREE.Vector3(-0.075, -0.195, -0.04),
  ]);

  // Fore leg inside frontRight/LeftLegRef at [±0.09, 0.19, 0.25] (which has rx=0.4, ry=±0.2 in IDLE)
  const foreFemurCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.035, 0.015, 0.065),
    new THREE.Vector3(0.048, -0.005, 0.135),
  ]);
  const foreFemurCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.035, 0.015, 0.065),
    new THREE.Vector3(-0.048, -0.005, 0.135),
  ]);

  const foreTibiaCurveRight = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.005, -0.055, 0.055),
    new THREE.Vector3(-0.008, -0.102, 0.105),
  ]);
  const foreTibiaCurveLeft = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.005, -0.055, 0.055),
    new THREE.Vector3(0.008, -0.102, 0.105),
  ]);

  // Prominent curved ovipositor valves (Image 1 tail!)
  const oviUpperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.008, -0.035),
    new THREE.Vector3(0, 0.028, -0.062),
  ]);
  const oviLowerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.006, -0.032),
    new THREE.Vector3(0, -0.022, -0.056),
  ]);

  const tarsomere1 = new THREE.CapsuleGeometry(0.0105, 0.048, isMeadow ? 1 : 6, isMeadow ? 4 : 10);
  tarsomere1.rotateX(Math.PI / 2);

  const tarsomere2 = new THREE.CapsuleGeometry(0.009, 0.03, isMeadow ? 1 : 6, isMeadow ? 4 : 10);
  tarsomere2.rotateX(Math.PI / 2);

  const tarsomere3 = new THREE.CapsuleGeometry(0.008, 0.038, isMeadow ? 1 : 6, isMeadow ? 4 : 10);
  tarsomere3.rotateX(Math.PI / 2);

  const labrumGeo = new THREE.SphereGeometry(0.04, 14, 12);
  labrumGeo.scale(1.12, 0.86, 0.56);

  const hindSpineGeo = createTaperedCurveGeometry(spineCurve, 0.0052, 0.0007, isMeadow ? 2 : 6, isMeadow ? 3 : 5);
  const hindSpurGeo = createTaperedCurveGeometry(spurCurve, 0.006, 0.0008, isMeadow ? 2 : 6, isMeadow ? 3 : 5);
  const clawGeo = createTaperedCurveGeometry(clawCurve, 0.0036, 0.0005, isMeadow ? 2 : 6, isMeadow ? 3 : 5);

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

  const buildLubberSpines = (side: 1 | -1, wantDark: boolean) => {
    const parts: THREE.BufferGeometry[] = [];
    const count = isMeadow ? 6 : 9;
    for (let spIdx = 0; spIdx < count; spIdx++) {
      const frac = spIdx / (count - 1);
      const yPos = -0.075 - frac * 0.384;
      const sc = 0.78 + Math.sin(frac * Math.PI) * 0.35;
      const outerIsDark = spIdx % 2 === 0;
      if (outerIsDark === wantDark) {
        parts.push(
          bakeTransformed(hindSpineGeo, [side * 0.01, yPos, -0.014], [-1.92, side * 0.15, -side * 0.28], sc)
        );
      }
      if (!outerIsDark === wantDark) {
        parts.push(
          bakeTransformed(
            hindSpineGeo,
            [-side * 0.01, yPos - 0.022, -0.014],
            [-1.92, -side * 0.15, side * 0.28],
            sc * 0.92
          )
        );
      }
    }
    if (wantDark) {
      // 4 apical calcars at ankle y = -0.555
      parts.push(
        bakeTransformed(hindSpurGeo, [side * 0.009, -0.547, -0.004], [-0.55, 0, -side * 0.35], 1),
        bakeTransformed(hindSpurGeo, [-side * 0.009, -0.547, -0.004], [-0.55, 0, side * 0.35], 1),
        bakeTransformed(hindSpurGeo, [side * 0.007, -0.549, 0.005], [0.25, 0, -side * 0.25], 0.85),
        bakeTransformed(hindSpurGeo, [-side * 0.007, -0.549, 0.005], [0.25, 0, side * 0.25], 0.85)
      );
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const buildLubberTarsusSegments = () => {
    const parts = [
      bakeTransformed(tarsomere1, [0, 0, 0.026]),
      bakeTransformed(tarsomere2, [0, 0.001, 0.064], [0.05, 0, 0]),
      bakeTransformed(tarsomere3, [0, 0.004, 0.1], [0.14, 0, 0]),
    ];
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const buildLubberTarsusDarkParts = () => {
    const baseSphere = new THREE.SphereGeometry(1, 6, 6);
    const parts = [
      bakeTransformed(baseSphere, [0, 0, 0.046], [0, 0, 0], 0.0085),
      bakeTransformed(baseSphere, [0, 0.002, 0.078], [0, 0, 0], 0.008),
      bakeTransformed(clawGeo, [0.0045, 0.005, 0.12], [0, 0.22, 0]),
      bakeTransformed(clawGeo, [-0.0045, 0.005, 0.12], [0, -0.22, 0]),
    ];
    baseSphere.dispose();
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const buildLubberTarsusPulvilli = () => {
    const baseSphere = new THREE.SphereGeometry(1, 7, 5);
    const parts = [
      bakeTransformed(baseSphere, [0, -0.0055, 0.024], [0, 0, 0], [0.0075 * 0.85, 0.0075 * 0.45, 0.0075 * 1.4]),
      bakeTransformed(baseSphere, [0, 0.004, 0.122], [0, 0, 0], 0.005),
    ];
    baseSphere.dispose();
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const eyeLeft = createLubberEyeGeometry(-1, isMeadow);
  const eyeRight = createLubberEyeGeometry(1, isMeadow);
  const pleuraRight = createLubberPleuraGeometry(1, isMeadow);
  const pleuraLeft = createLubberPleuraGeometry(-1, isMeadow);
  const hindTibiaSpinesDarkRight = buildLubberSpines(1, true);
  const hindTibiaSpinesDarkLeft = buildLubberSpines(-1, true);
  const hindTibiaSpinesOchreRight = buildLubberSpines(1, false);
  const hindTibiaSpinesOchreLeft = buildLubberSpines(-1, false);
  const tarsusSegments = buildLubberTarsusSegments();
  const midFemurRight = createTaperedCurveGeometry(midFemurCurveRight, 0.026, 0.016, isMeadow ? 4 : 14, isMeadow ? 4 : 10);
  const midFemurLeft = createTaperedCurveGeometry(midFemurCurveLeft, 0.026, 0.016, isMeadow ? 4 : 14, isMeadow ? 4 : 10);
  const midTibiaRight = createTaperedCurveGeometry(midTibiaCurveRight, 0.016, 0.01, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const midTibiaLeft = createTaperedCurveGeometry(midTibiaCurveLeft, 0.016, 0.01, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const foreFemurRight = createTaperedCurveGeometry(foreFemurCurveRight, 0.023, 0.015, isMeadow ? 4 : 14, isMeadow ? 4 : 10);
  const foreFemurLeft = createTaperedCurveGeometry(foreFemurCurveLeft, 0.023, 0.015, isMeadow ? 4 : 14, isMeadow ? 4 : 10);
  const foreTibiaRight = createTaperedCurveGeometry(foreTibiaCurveRight, 0.015, 0.0095, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const foreTibiaLeft = createTaperedCurveGeometry(foreTibiaCurveLeft, 0.015, 0.0095, isMeadow ? 5 : 14, isMeadow ? 4 : 10);
  const antennaRight = createTaperedCurveGeometry(antennaCurveRight, 0.008, 0.0024, isMeadow ? 8 : 30, isMeadow ? 4 : 8, isMeadow ? 0 : 0.09);
  const antennaLeft = createTaperedCurveGeometry(antennaCurveLeft, 0.008, 0.0024, isMeadow ? 8 : 30, isMeadow ? 4 : 8, isMeadow ? 0 : 0.09);

  const tegmenRight = createLubberTegmenGeometry(1, isMeadow);
  const tegmenLeft = createLubberTegmenGeometry(-1, isMeadow);

  let meadowEyes: THREE.BufferGeometry | undefined;
  let meadowAntennae: THREE.BufferGeometry | undefined;
  let meadowPleura: THREE.BufferGeometry | undefined;
  let meadowMidLegs: THREE.BufferGeometry | undefined;
  let meadowForeLegRight: THREE.BufferGeometry | undefined;
  let meadowForeLegLeft: THREE.BufferGeometry | undefined;
  let meadowHindSpinesRight: THREE.BufferGeometry | undefined;
  let meadowHindSpinesLeft: THREE.BufferGeometry | undefined;
  let meadowTegmina: THREE.BufferGeometry | undefined;

  if (isMeadow) {
    const eyeParts = [
      bakeTransformed(eyeRight, [0.072, 0.064, 0.025], [0.16, 0.25, -0.18]),
      bakeTransformed(eyeLeft, [-0.072, 0.064, 0.025], [0.16, -0.25, 0.18]),
    ];
    meadowEyes = mergeGeometries(eyeParts, false);
    eyeParts.forEach((p) => p.dispose());

    const antParts = [
      bakeTransformed(antennaRight, [0.028, 0, 0]),
      bakeTransformed(antennaLeft, [-0.028, 0, 0]),
    ];
    meadowAntennae = mergeGeometries(antParts, false);
    antParts.forEach((p) => p.dispose());

    meadowPleura = mergeGeometries([pleuraRight, pleuraLeft], false);

    const buildMidSide = (side: 1 | -1) => [
      bakeTransformed(side === 1 ? midFemurRight : midFemurLeft, [side * 0.105, 0.175, 0.06]),
      bakeTransformed(side === 1 ? midTibiaRight : midTibiaLeft, [side * 0.105 + side * 0.145, 0.175 + 0.035, 0.06 - 0.02]),
      bakeTransformed(tarsusSegments, [side * 0.105 + side * 0.22, 0.175 - 0.16, 0.06 - 0.06], [0, side * 0.72, 0], 0.8),
    ];
    const midAll = [...buildMidSide(1), ...buildMidSide(-1)];
    meadowMidLegs = mergeGeometries(midAll, false);
    midAll.forEach((p) => p.dispose());

    const buildForeSide = (side: 1 | -1) => {
      const fParts = [
        bakeTransformed(side === 1 ? foreFemurRight : foreFemurLeft, [0, 0, 0]),
        bakeTransformed(side === 1 ? foreTibiaRight : foreTibiaLeft, [side * 0.048, -0.005, 0.135]),
        bakeTransformed(tarsusSegments, [side * 0.04, -0.107, 0.24], [-0.4, side * 0.15, 0], 0.75),
      ];
      const m = mergeGeometries(fParts, false);
      fParts.forEach((p) => p.dispose());
      return m;
    };
    meadowForeLegRight = buildForeSide(1);
    meadowForeLegLeft = buildForeSide(-1);

    meadowHindSpinesRight = mergeGeometries([hindTibiaSpinesDarkRight, hindTibiaSpinesOchreRight], false);
    meadowHindSpinesLeft = mergeGeometries([hindTibiaSpinesDarkLeft, hindTibiaSpinesOchreLeft], false);
    meadowTegmina = mergeGeometries([tegmenRight, tegmenLeft], false);
  }

  const result: UltraHardGeometrySet = {
    cranium: createLubberCraniumGeometry(isMeadow),
    eyeLeft,
    eyeRight,
    pronotum: createLubberPronotumGeometry(isMeadow),
    pleuraRight,
    pleuraLeft,
    thoraxSternum: createLubberSternumGeometry(isMeadow),
    abdomen: createLubberAbdomenGeometry(isMeadow),
    tegmenRight,
    tegmenLeft,
    hindFemurRight: createLubberHindFemurGeometry(1, isMeadow),
    hindFemurLeft: createLubberHindFemurGeometry(-1, isMeadow),
    hindTibia: createTaperedCurveGeometry(hindTibiaCurve, 0.02, 0.012, isMeadow ? 8 : 22, isMeadow ? 5 : 10),
    hindSpine: hindSpineGeo,
    hindSpur: hindSpurGeo,
    hindTibiaSpinesDarkRight,
    hindTibiaSpinesDarkLeft,
    hindTibiaSpinesOchreRight,
    hindTibiaSpinesOchreLeft,
    tarsusSegments,
    tarsusDarkParts: buildLubberTarsusDarkParts(),
    tarsusPulvilli: buildLubberTarsusPulvilli(),
    unitSphereLow: new THREE.SphereGeometry(1, isMeadow ? 6 : 8, isMeadow ? 4 : 6),
    kneeTorus: new THREE.TorusGeometry(0.02, 0.006, 8, 14, Math.PI * 1.25),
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
    palpRight: createTaperedCurveGeometry(palpCurveRight, 0.006, 0.0042, 14, 8, 0.12),
    palpLeft: createTaperedCurveGeometry(palpCurveLeft, 0.006, 0.0042, 14, 8, 0.12),
    mandibleRight: createTaperedCurveGeometry(mandibleCurveRight, 0.015, 0.002, 8, 8),
    mandibleLeft: createTaperedCurveGeometry(mandibleCurveLeft, 0.015, 0.002, 8, 8),
    labrum: labrumGeo,
    ovipositorUpper: createTaperedCurveGeometry(oviUpperCurve, 0.014, 0.003, 10, 8),
    ovipositorLower: createTaperedCurveGeometry(oviLowerCurve, 0.013, 0.003, 10, 8),
    meadowEyes,
    meadowAntennae,
    meadowPleura,
    meadowMidLegs,
    meadowForeLegRight,
    meadowForeLegLeft,
    meadowHindSpinesRight,
    meadowHindSpinesLeft,
    meadowTegmina,
  };

  cachedUltraGeosByDetail[detail] = result;
  return result;
}
