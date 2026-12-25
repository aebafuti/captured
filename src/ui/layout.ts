// コマンドの出現位置を決める。座標はUIイメージと同じ 1080x1920

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const CARD_W = 330;
export const CARD_H = 150;
export const LARGE_SCALE = 1.5;

const AREA: Rect = { x: 44, y: 104, w: 992, h: 1340 };
const TURN_PANEL: Rect = { x: 0, y: 0, w: 350, h: 150 };
const SOUND_BUTTON: Rect = { x: 949, y: 44, w: 96, h: 96 };
const GAUGE_PANEL: Rect = { x: 0, y: 1080, w: 215, h: 840 };
const CHIP_H = 54;

const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** 他のコマンドやパネルに重ならない位置をランダムに選ぶ */
export function placeCards(large: readonly boolean[], chips: number): Rect[] {
  const blocked = [TURN_PANEL, SOUND_BUTTON, GAUGE_PANEL, { x: 0, y: 150, w: 350, h: chips * CHIP_H }];
  const order = large.map((_, i) => i).sort((a, b) => Number(large[b]) - Number(large[a]));

  for (let attempt = 0; ; attempt++) {
    // 置けないときは間隔を少しずつ詰める
    const gap = Math.max(0, 30 - Math.floor(attempt / 20) * 5);
    const placed: Rect[] = [];
    const result: Rect[] = [];
    for (const i of order) {
      const scale = large[i] ? LARGE_SCALE : 1;
      const w = CARD_W * scale;
      const h = CARD_H * scale;
      for (let n = 0; n < 80; n++) {
        const rect = {
          x: AREA.x + Math.random() * (AREA.w - w),
          y: AREA.y + Math.random() * (AREA.h - h),
          w,
          h,
        };
        if (blocked.some((b) => overlaps(rect, b, 12))) continue;
        if (placed.some((p) => overlaps(rect, p, gap))) continue;
        placed.push(rect);
        result[i] = rect;
        break;
      }
      if (!result[i]) break;
    }
    if (placed.length === large.length) return result;
  }
}
