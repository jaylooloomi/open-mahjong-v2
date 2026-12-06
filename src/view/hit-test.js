// @ts-check
/**
 * 點擊判定：在場景的點擊區域裡由上往下找第一個包含該點的區域。
 * 面板會先放一塊不回傳目標的遮罩（target = null），擋住面板下方的元素。
 */

/** @typedef {import('./scene.js').Scene} Scene */
/** @typedef {import('../core/contracts.js').HitTarget} HitTarget */

/**
 * @param {Scene|null|undefined} scene
 * @param {number} x 邏輯座標
 * @param {number} y 邏輯座標
 * @returns {HitTarget}
 */
export function hitTest(scene, x, y) {
  if (!scene) return null;
  for (let i = scene.hits.length - 1; i >= 0; i--) {
    const h = scene.hits[i];
    const inside = h.shape === 'circle'
      ? (x - h.cx) ** 2 + (y - h.cy) ** 2 <= h.r ** 2
      : x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h;
    if (inside) return h.target ?? null;
  }
  return null;
}

/** 比較兩個點擊目標是否相同（懸停事件去重用）。 */
export function hitKey(/** @type {HitTarget|undefined} */ target) {
  return JSON.stringify(target ?? null);
}
