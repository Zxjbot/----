// 讓 canvas 依 DPR 清晰顯示，回傳 CSS 像素尺寸
export function fit(cv){
  const dpr = Math.min(window.devicePixelRatio || 1, 4);
  const r = cv.parentElement.getBoundingClientRect();
  cv.width = Math.round(r.width * dpr);
  cv.height = Math.round(r.height * dpr);
  cv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w: r.width, h: r.height };
}