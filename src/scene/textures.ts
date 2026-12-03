import { DynamicTexture, Scene } from '@babylonjs/core';

export interface ProceduralTexturePair {
  albedo: DynamicTexture;
  bump: DynamicTexture;
}

/** Deterministic pseudo-random for reproducible organic textures */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convert a grayscale height canvas into a tangent-space normal map DynamicTexture */
function heightToNormalTexture(
  name: string,
  heightCanvas: HTMLCanvasElement,
  strength: number,
  scene: Scene
): DynamicTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const normalTex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const nCtx = normalTex.getContext() as CanvasRenderingContext2D;
  const outImg = nCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst[idx + 0] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(outImg, 0, 0);
  normalTex.update(true);
  normalTex.wrapU = 1;
  normalTex.wrapV = 1;
  return normalTex;
}

function drawBranchingVeins(
  ctx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  size: number,
  color: string,
  count: number,
  seed: number
): void {
  const rand = mulberry32(seed);
  ctx.save();
  hCtx.save();
  ctx.lineCap = 'round';
  hCtx.lineCap = 'round';

  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    let angle = rand() * Math.PI * 2;
    const steps = 16 + Math.floor(rand() * 20);
    const width = 0.8 + rand() * 1.4;

    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    hCtx.strokeStyle = 'rgba(210, 210, 210, 0.45)';
    hCtx.lineWidth = width + 0.6;

    ctx.beginPath();
    hCtx.beginPath();
    ctx.moveTo(x, y);
    hCtx.moveTo(x, y);

    for (let s = 0; s < steps; s++) {
      angle += (rand() - 0.5) * 0.65;
      x += Math.cos(angle) * 6.5;
      y += Math.sin(angle) * 6.5;
      ctx.lineTo(x, y);
      hCtx.lineTo(x, y);
    }
    ctx.stroke();
    hCtx.stroke();
  }
  ctx.restore();
  hCtx.restore();
}

export type TissueStyle =
  | 'liver'
  | 'stomach'
  | 'rugae'
  | 'gallbladder'
  | 'pancreas'
  | 'intestine'
  | 'colon'
  | 'esophagus';

export function createTissueTextures(
  style: TissueStyle,
  scene: Scene
): ProceduralTexturePair {
  const size = 256;
  const albedo = new DynamicTexture(`tex_${style}_albedo`, { width: size, height: size }, scene, true);
  const ctx = albedo.getContext() as CanvasRenderingContext2D;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(style.length * 19937 + style.charCodeAt(0) * 131);

  switch (style) {
    case 'liver': {
      ctx.fillStyle = '#7c2b2c';
      ctx.fillRect(0, 0, size, size);
      // Subtle hepatic lobule mottling
      for (let i = 0; i < 420; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 3 + rand() * 8;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(145, 58, 56, 0.24)' : 'rgba(84, 24, 28, 0.26)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        hCtx.fillStyle = rand() > 0.5 ? 'rgba(155,155,155,0.28)' : 'rgba(105,105,105,0.28)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(65, 18, 28, 0.42)', 26, 101);
      break;
    }

    case 'stomach': {
      ctx.fillStyle = '#c86a68';
      ctx.fillRect(0, 0, size, size);
      // Smooth longitudinal muscular sheen + fine serosal vasculature
      for (let i = 0; i < 64; i++) {
        const y = (i / 64) * size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(225, 138, 132, 0.14)' : 'rgba(155, 68, 70, 0.12)';
        ctx.fillRect(0, y, size, 3);
      }
      for (let i = 0; i < 240; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 4 + rand() * 14;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(235, 150, 145, 0.12)' : 'rgba(140, 52, 58, 0.14)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(130, 32, 46, 0.45)', 32, 202);
      break;
    }

    case 'rugae': {
      // Deep corrugated gastric mucosal folds
      ctx.fillStyle = '#a83c48';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 18; i++) {
        const baseX = (i / 18) * size;
        ctx.strokeStyle = 'rgba(232, 128, 138, 0.65)';
        ctx.lineWidth = 6.5;
        hCtx.strokeStyle = 'rgba(235, 235, 235, 0.85)';
        hCtx.lineWidth = 7;

        ctx.beginPath();
        hCtx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const wave = Math.sin((y / size) * Math.PI * 4 + i * 1.1) * 7;
          if (y === 0) {
            ctx.moveTo(baseX + wave, y);
            hCtx.moveTo(baseX + wave, y);
          } else {
            ctx.lineTo(baseX + wave, y);
            hCtx.lineTo(baseX + wave, y);
          }
        }
        ctx.stroke();
        hCtx.stroke();

        // Dark mucosal crypt beside ridge
        ctx.strokeStyle = 'rgba(92, 22, 34, 0.55)';
        ctx.lineWidth = 3.5;
        hCtx.strokeStyle = 'rgba(42, 42, 42, 0.75)';
        hCtx.lineWidth = 4;
        ctx.stroke();
        hCtx.stroke();
      }
      break;
    }

    case 'gallbladder': {
      ctx.fillStyle = '#2d7a58';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 280; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 3 + rand() * 10;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(72, 175, 118, 0.25)' : 'rgba(22, 78, 56, 0.28)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        hCtx.fillStyle = rand() > 0.5 ? 'rgba(170,170,170,0.35)' : 'rgba(90,90,90,0.35)';
        hCtx.beginPath();
        hCtx.arc(x, y, r, 0, Math.PI * 2);
        hCtx.fill();
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(16, 65, 45, 0.5)', 20, 303);
      break;
    }

    case 'pancreas': {
      // Classic cobblestone lobulated golden-ochre parenchyma
      ctx.fillStyle = '#d4a353';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 420; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 4 + rand() * 7;
        const ry = 3 + rand() * 6;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(242, 206, 128, 0.45)' : 'rgba(178, 124, 52, 0.42)';
        ctx.strokeStyle = 'rgba(135, 86, 36, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        hCtx.fillStyle = 'rgba(215, 215, 215, 0.55)';
        hCtx.strokeStyle = 'rgba(55, 55, 55, 0.65)';
        hCtx.lineWidth = 1.4;
        hCtx.beginPath();
        hCtx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        hCtx.fill();
        hCtx.stroke();
      }
      break;
    }

    case 'intestine': {
      ctx.fillStyle = '#d68879';
      ctx.fillRect(0, 0, size, size);
      // Transverse plicae circular striations + delicate mesenteric capillaries
      for (let y = 0; y < size; y += 9) {
        ctx.fillStyle = 'rgba(240, 174, 158, 0.22)';
        ctx.fillRect(0, y, size, 3);
        ctx.fillStyle = 'rgba(166, 86, 78, 0.18)';
        ctx.fillRect(0, y + 4, size, 2);

        hCtx.fillStyle = 'rgba(190, 190, 190, 0.45)';
        hCtx.fillRect(0, y, size, 3);
        hCtx.fillStyle = 'rgba(85, 85, 85, 0.45)';
        hCtx.fillRect(0, y + 4, size, 2);
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(154, 48, 56, 0.44)', 36, 505);
      break;
    }

    case 'colon': {
      ctx.fillStyle = '#b97165';
      ctx.fillRect(0, 0, size, size);
      // Haustral transverse creases + subtle epiploic sheen
      for (let y = 0; y < size; y += 22) {
        ctx.fillStyle = 'rgba(128, 62, 58, 0.34)';
        ctx.fillRect(0, y, size, 5);
        ctx.fillStyle = 'rgba(222, 152, 138, 0.22)';
        ctx.fillRect(0, y + 6, size, 10);

        hCtx.fillStyle = 'rgba(58, 58, 58, 0.65)';
        hCtx.fillRect(0, y, size, 5);
        hCtx.fillStyle = 'rgba(205, 205, 205, 0.55)';
        hCtx.fillRect(0, y + 6, size, 10);
      }
      // Taenia coli pale longitudinal ribbon stripe
      ctx.fillStyle = 'rgba(234, 190, 174, 0.32)';
      ctx.fillRect(size * 0.44, 0, size * 0.12, size);
      drawBranchingVeins(ctx, hCtx, size, 'rgba(126, 38, 46, 0.38)', 28, 606);
      break;
    }

    case 'esophagus': {
      ctx.fillStyle = '#cf7f77';
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? 'rgba(232, 158, 148, 0.22)' : 'rgba(160, 74, 72, 0.18)';
        ctx.fillRect(x, 0, 3, size);
        hCtx.fillStyle = x % 12 === 0 ? 'rgba(175,175,175,0.4)' : 'rgba(95,95,95,0.4)';
        hCtx.fillRect(x, 0, 3, size);
      }
      drawBranchingVeins(ctx, hCtx, size, 'rgba(140, 42, 52, 0.35)', 16, 707);
      break;
    }
  }

  albedo.update(true);
  albedo.wrapU = 1;
  albedo.wrapV = 1;

  const strength = style === 'rugae' || style === 'pancreas' ? 2.4 : style === 'colon' ? 2.0 : 1.5;
  const bump = heightToNormalTexture(`tex_${style}_bump`, heightCanvas, strength, scene);

  return { albedo, bump };
}
