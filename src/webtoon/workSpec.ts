// 현재 작품의 목표 컷 수 (0이면 기존 방식 그대로)
let target = 0;
export const setTargetCuts = (n: number) => { target = n; };
export const targetCuts = (fallback: number) => target || fallback;
