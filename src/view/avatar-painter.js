// @ts-check
/**
 * 三家的原創動物頭像（貓、虎、兔、熊貓）：全部用圓、橢圓、弧線等幾何圖形畫成，
 * 與參考畫面的人物無關。只在瀏覽器使用；畫在牌桌之前，桌框會蓋住下半身。
 */
import { roundRectPath } from './tile-painter.js';

/** @typedef {{fur:string, furDark:string, muzzle:string, inner:string, nose:string, ink:string}} Palette */

/** @type {Readonly<Record<string, Palette>>} */
export const AVATAR_PALETTES = Object.freeze({
  cat: Object.freeze({ fur: '#aab5c3', furDark: '#7b8799', muzzle: '#f2f5f8', inner: '#f2b6c2', nose: '#e7849a', ink: '#252d38' }),
  tiger: Object.freeze({ fur: '#f3a13f', furDark: '#d2741a', muzzle: '#fff4e2', inner: '#ffe0bd', nose: '#5b3420', ink: '#2c1a10' }),
  rabbit: Object.freeze({ fur: '#f6f1ea', furDark: '#d6ccbf', muzzle: '#ffffff', inner: '#f7b9c9', nose: '#ef8fa8', ink: '#2e2a33' }),
  panda: Object.freeze({ fur: '#f7f6f1', furDark: '#d5d3c8', muzzle: '#ffffff', inner: '#26262b', nose: '#1d1d22', ink: '#1b1b20' }),
});

/**
 * 依比例調亮（amount > 0）或調暗（amount < 0）一個 #rrggbb 顏色。
 * @param {string} hex
 * @param {number} amount -1..1
 */
export function shade(hex, amount) {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const target = amount < 0 ? 0 : 255;
  const p = Math.min(1, Math.abs(amount));
  const mix = (/** @type {number} */ c) => Math.round(c + (target - c) * p);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{kind:string, outfit:string, cx:number, cy:number, r:number, mood?:string, active?:boolean, facing?:number}} a
 *   facing：1 = 臉朝右（左邊那家看向桌心）、-1 = 朝左、0 = 正面
 */
export function paintAvatar(ctx, a) {
  const P = AVATAR_PALETTES[a.kind] ?? AVATAR_PALETTES.cat;
  const { cx, cy, r } = a;
  const f = (a.facing ?? 0) * r * 0.12;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (a.active) halo(ctx, cx, cy, r);
  body(ctx, cx, cy, r, a.outfit ?? '#3d7f9e', f);
  ears(ctx, a.kind, cx, cy, r, P);
  head(ctx, cx, cy, r, P);
  markings(ctx, a.kind, cx + f, cy, r, P);
  face(ctx, a.kind, cx + f, cy, r, P, a.mood ?? 'normal');
  ctx.restore();
}

/** 輪到這家時頭部後面的光暈。 */
function halo(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r) {
  const g = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 1.55);
  g.addColorStop(0, 'rgba(111,242,200,0.55)');
  g.addColorStop(1, 'rgba(111,242,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.05);
  ctx.strokeStyle = 'rgba(111,242,200,0.9)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.1, 0, Math.PI * 2);
  ctx.stroke();
}

/** 上半身：圓肩上衣、V 領，胸前一枚小麻將牌徽章。 */
function body(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {string} */ outfit, /** @type {number} */ f) {
  const top = cy + r * 0.74;
  const bottom = cy + r * 3.6;
  const w = r * 1.22;
  const nx = cx + f * 0.5;
  ctx.beginPath();
  ctx.moveTo(nx - r * 0.42, top - r * 0.06);
  ctx.quadraticCurveTo(cx - w, top, cx - w * 1.1, top + r * 0.8);
  ctx.lineTo(cx - w * 1.2, bottom);
  ctx.lineTo(cx + w * 1.2, bottom);
  ctx.lineTo(cx + w * 1.1, top + r * 0.8);
  ctx.quadraticCurveTo(cx + w, top, nx + r * 0.42, top - r * 0.06);
  ctx.closePath();
  const g = ctx.createLinearGradient(cx - w, top, cx + w, bottom);
  g.addColorStop(0, shade(outfit, 0.2));
  g.addColorStop(1, shade(outfit, -0.4));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.035);
  ctx.strokeStyle = 'rgba(8,12,18,0.6)';
  ctx.stroke();
  // V 領
  ctx.beginPath();
  ctx.moveTo(nx - r * 0.4, top - r * 0.02);
  ctx.lineTo(nx, top + r * 0.5);
  ctx.lineTo(nx + r * 0.4, top - r * 0.02);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fill();
  // 胸前徽章：一張小牌
  const bw = r * 0.3;
  const bh = r * 0.4;
  const bx = nx + r * 0.55 - bw / 2;
  const by = top + r * 0.75;
  roundRectPath(ctx, bx, by, bw, bh, r * 0.06);
  ctx.fillStyle = '#fbf6e9';
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.025);
  ctx.strokeStyle = 'rgba(40,30,20,0.6)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(bx + bw / 2, by + bh / 2, bw * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#c62828';
  ctx.fill();
}

/** 耳朵（畫在頭後面）。 */
function ears(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {string} */ kind, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {Palette} */ P) {
  const outline = () => {
    ctx.lineWidth = Math.max(1.5, r * 0.035);
    ctx.strokeStyle = P.ink;
    ctx.stroke();
  };
  for (const side of [-1, 1]) {
    if (kind === 'rabbit') {
      ctx.save();
      ctx.translate(cx + side * r * 0.36, cy - r * 1.25);
      ctx.rotate(side * 0.16);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.22, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = P.fur;
      ctx.fill();
      outline();
      ctx.beginPath();
      ctx.ellipse(0, r * 0.06, r * 0.11, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fillStyle = P.inner;
      ctx.fill();
      ctx.restore();
    } else if (kind === 'cat') {
      const a0 = -Math.PI / 2 + side * 0.42;
      const a1 = -Math.PI / 2 + side * 1.08;
      const tip = [cx + side * r * 0.9, cy - r * 1.18];
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * r * 0.92, cy + Math.sin(a0) * r * 0.92);
      ctx.lineTo(tip[0], tip[1]);
      ctx.lineTo(cx + Math.cos(a1) * r * 0.92, cy + Math.sin(a1) * r * 0.92);
      ctx.closePath();
      ctx.fillStyle = P.fur;
      ctx.fill();
      outline();
      ctx.beginPath();
      ctx.moveTo(cx + side * r * 0.5, cy - r * 0.74);
      ctx.lineTo(cx + side * r * 0.82, cy - r * 1.02);
      ctx.lineTo(cx + side * r * 0.8, cy - r * 0.58);
      ctx.closePath();
      ctx.fillStyle = P.inner;
      ctx.fill();
    } else {
      // 虎、熊貓：圓耳
      const ex = cx + side * r * 0.74;
      const ey = cy - r * 0.7;
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = kind === 'panda' ? P.inner : P.fur;
      ctx.fill();
      outline();
      ctx.beginPath();
      ctx.arc(ex + side * r * 0.02, ey + r * 0.03, r * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = kind === 'panda' ? '#3a3a40' : P.inner;
      ctx.fill();
    }
  }
}

function head(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {Palette} */ P) {
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  g.addColorStop(0, shade(P.fur, 0.25));
  g.addColorStop(0.7, P.fur);
  g.addColorStop(1, P.furDark);
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.94, 0, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.035);
  ctx.strokeStyle = P.ink;
  ctx.stroke();
}

/** 斑紋、眼圈、口鼻部。 */
function markings(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {string} */ kind, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {Palette} */ P) {
  if (kind === 'tiger' || kind === 'cat') {
    ctx.strokeStyle = kind === 'tiger' ? '#3b2312' : P.furDark;
    ctx.lineWidth = Math.max(1.5, r * (kind === 'tiger' ? 0.07 : 0.05));
    // 額頭三道
    for (const dx of [-0.16, 0, 0.16]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * r, cy - r * 0.86);
      ctx.lineTo(cx + dx * r * 0.8, cy - r * (dx === 0 ? 0.56 : 0.64));
      ctx.stroke();
    }
    if (kind === 'tiger') {
      // 兩頰各兩道
      for (const side of [-1, 1]) {
        for (const dy of [0.02, 0.22]) {
          ctx.beginPath();
          ctx.moveTo(cx + side * r * 0.97, cy + dy * r);
          ctx.lineTo(cx + side * r * 0.7, cy + (dy + 0.05) * r);
          ctx.stroke();
        }
      }
    }
  }
  if (kind === 'panda') {
    ctx.fillStyle = P.inner;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + side * r * 0.36, cy + r * 0.02, r * 0.2, r * 0.27, side * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 口鼻部
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.4, r * (kind === 'rabbit' ? 0.3 : 0.4), r * 0.27, 0, 0, Math.PI * 2);
  ctx.fillStyle = P.muzzle;
  ctx.fill();
  // 腮紅
  ctx.fillStyle = 'rgba(255,128,150,0.38)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.58, cy + r * 0.3, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 眼、鼻、嘴與鬍鬚；mood：happy 胡牌、sad 放槍、normal。 */
function face(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {string} */ kind, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {Palette} */ P, /** @type {string} */ mood) {
  const ink = P.ink;
  const lw = Math.max(1.5, r * 0.045);
  for (const side of [-1, 1]) {
    const ex = cx + side * r * 0.36;
    const ey = cy + r * 0.02;
    if (mood === 'happy') {
      ctx.beginPath();
      ctx.arc(ex, ey + r * 0.05, r * 0.1, Math.PI * 1.1, Math.PI * 1.9);
      ctx.lineWidth = lw * 1.2;
      ctx.strokeStyle = kind === 'panda' ? '#ffffff' : ink;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 0.085, r * 0.115, 0, 0, Math.PI * 2);
      ctx.fillStyle = kind === 'panda' ? '#ffffff' : ink;
      ctx.fill();
      if (kind === 'panda') {
        ctx.beginPath();
        ctx.arc(ex, ey + r * 0.01, r * 0.055, 0, Math.PI * 2);
        ctx.fillStyle = ink;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(ex - r * 0.03, ey - r * 0.045, r * 0.03, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (mood === 'sad') {
        // 八字眉（內側高）
        ctx.beginPath();
        ctx.moveTo(ex - side * r * 0.13, ey - r * 0.27);
        ctx.lineTo(ex + side * r * 0.12, ey - r * 0.18);
        ctx.lineWidth = lw;
        ctx.strokeStyle = kind === 'panda' ? '#ffffff' : ink;
        ctx.stroke();
      }
    }
  }
  // 鼻子
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.08, cy + r * 0.24);
  ctx.lineTo(cx + r * 0.08, cy + r * 0.24);
  ctx.lineTo(cx, cy + r * 0.33);
  ctx.closePath();
  ctx.fillStyle = P.nose;
  ctx.fill();
  // 嘴
  ctx.lineWidth = Math.max(1.2, r * 0.035);
  ctx.strokeStyle = ink;
  if (mood === 'happy') {
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.39, r * 0.15, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = '#9c2b3a';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.5, r * 0.07, Math.PI, 0);
    ctx.fillStyle = '#f07c8e';
    ctx.fill();
  } else if (mood === 'sad') {
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.56, r * 0.12, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
  } else {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + side * r * 0.07, cy + r * 0.35, r * 0.07, 0, Math.PI);
      ctx.stroke();
    }
  }
  if (kind === 'rabbit' && mood !== 'happy') {
    // 兔牙
    ctx.beginPath();
    ctx.rect(cx - r * 0.06, cy + r * 0.42, r * 0.12, r * 0.1);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.02);
    ctx.stroke();
  }
  if (kind === 'cat' || kind === 'tiger') {
    ctx.lineWidth = Math.max(1, r * 0.02);
    ctx.strokeStyle = 'rgba(40,30,20,0.7)';
    for (const side of [-1, 1]) {
      for (const dy of [-0.06, 0.04, 0.14]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * r * 0.3, cy + r * (0.36 + dy * 0.4));
        ctx.lineTo(cx + side * r * 0.78, cy + r * (0.3 + dy));
        ctx.stroke();
      }
    }
  }
}
