import settings from '../data/steam.json';

type Source = typeof settings.胸元;
const motion = settings.動き;
const emit = Math.max(0.1, settings['発生時間（秒）']);
const pause = Math.max(0, settings['休止時間（秒）']);
const fade = Math.max(0, Math.min(0.99, motion.消え始め / 100));

const random = () => Math.random() * 2 - 1;

function puff(born: number, image: number) {
  return {
    born, image, x: random(), y: random(), size: 1 + random() * 0.22,
    angle: random() * Math.PI, spin: random(), wave: random() * Math.PI,
  };
}

/** 発生時刻と寿命を分け、休止中もすでに出た湯気は最後まで描く。 */
function plume(source: Source, side: number, speed: number) {
  const count = Math.min(64, Math.floor(source.量));
  if (count <= 0 || source.濃さ <= 0) return () => {};
  const opacity = Math.min(1, source.濃さ / 100);
  const lifetime = Math.max(0.1, motion.寿命) / speed;
  const interval = lifetime / count;
  const puffs: ReturnType<typeof puff>[] = [];
  // 連続時は過去の分も用意する。断続時は最初の一吹きから始める。
  const offset = side > 0 ? Math.min(interval, emit) / 2 : 0;
  let next = pause > 0 ? offset : -lifetime + interval * (side > 0 ? 0.75 : 0.25);
  let end = emit;
  let variant = side > 0 ? 1 : 0;
  return (ctx: CanvasRenderingContext2D, images: HTMLImageElement[], time: number) => {
    while (next <= time) {
      puffs.push(puff(next, variant));
      variant = 1 - variant;
      next += interval;
      if (pause > 0 && next >= end) {
        next = end + pause + offset;
        end += pause + emit;
      }
    }
    while (puffs.length && time - puffs[0]!.born >= lifetime) puffs.shift();
    for (const p of puffs) {
      const image = images[p.image]!;
      if (!image.naturalWidth) continue;

      const t = (time - p.born) / lifetime;
      const alpha = Math.min(1, t / 0.18, (1 - t) / (1 - fade));
      const sway = motion.横揺れ * Math.sin(p.wave + t * Math.PI * 2) * Math.sqrt(t);
      const x = 540 + side * (source.左右の間隔 / 2 + motion.外への流れ * t)
        + p.x * source.発生幅 / 2 + sway;
      const y = source.発生位置Y + p.y * source.大きさ * 0.16 - motion.上昇距離 * t;
      const size = source.大きさ * p.size * (1 + (motion.拡大率 / 100 - 1) * t);

      ctx.save();
      ctx.globalAlpha = opacity * alpha * alpha * (3 - 2 * alpha);
      ctx.translate(x, y);
      ctx.rotate(p.angle + t * p.spin);
      ctx.drawImage(image, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  };
}

/** 位置と大きさはキャラの等倍時（1080×1920）が基準。柔らかい湯気だけ半解像度で描く。 */
export function createSteam(canvas: HTMLCanvasElement, imageDir: string) {
  if (!settings.有効) return;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / 1080, canvas.height / 1920);
  const images = ['steam1.png', 'steam2.png'].map((name) => {
    const img = new Image();
    img.src = imageDir + name;
    return img;
  });
  const plumes = [
    plume(settings.胴体, -1, 0.86), plume(settings.胴体, 1, 0.91),
    plume(settings.胸元, -1, 1), plume(settings.胸元, 1, 1.04),
  ];
  let last = 0;
  let time = 0;
  let frame = 0;
  const draw = (now: number) => {
    time += Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    ctx.clearRect(0, 0, 1080, 1920);
    for (const drawPlume of plumes) drawPlume(ctx, images, time);
    frame = requestAnimationFrame(draw);
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => {
    cancelAnimationFrame(frame);
    canvas.hidden = reduced.matches;
    if (!canvas.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
  };
  reduced.addEventListener('change', update);
  update();
}
