import * as THREE from 'three';

export const IS_MOBILE_DEVICE =
  typeof window !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth <= 1024));

/**
 * Converts a 2D canvas into a Three.js texture.
 * On mobile devices, copies pixel bytes into a DataTexture and immediately releases
 * the 2D canvas backing surface so Chromium's GPU process does not keep dozens of
 * Skia canvas surfaces alive alongside WebGL textures.
 */
export function createTextureFromCanvas(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  anisotropy = 1,
  repeatX = 1,
  repeatY = 1
): THREE.Texture {
  let tex: THREE.Texture;

  if (IS_MOBILE_DEVICE) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    if (ctx && w > 0 && h > 0) {
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = new Uint8Array(imgData.data.buffer);
      const dataTex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
      dataTex.flipY = true;
      dataTex.generateMipmaps = true;
      dataTex.minFilter = THREE.LinearMipmapLinearFilter;
      dataTex.magFilter = THREE.LinearFilter;
      dataTex.needsUpdate = true;
      // Release 2D canvas GPU surface immediately
      canvas.width = 0;
      canvas.height = 0;
      tex = dataTex;
    } else {
      tex = new THREE.CanvasTexture(canvas);
    }
  } else {
    tex = new THREE.CanvasTexture(canvas);
  }

  tex.colorSpace = colorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}
