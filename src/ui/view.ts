import type { Card, Engine, Prompt } from '../game/engine';
import { ACTIONS, CAPTURE, COMMANDS, HELP_AFFINITY } from '../data/rules';
import { CARD_TEXT, CREDITS, DEBUFF_NAME, HELP, LABEL, escapeHtml, fill, lineHtml, type CardId } from '../data/texts';
import { LARGE_SCALE, placeCards } from './layout';
import { createSteam } from './steam';

export type Tone = 'good' | 'bad' | 'plain';
export type Effect = 'approach' | 'rush' | 'tempt' | 'capture' | 'stun' | 'hit';

const IMAGES = `${import.meta.env.BASE_URL}assets/images/`;
export const icon = (name: string) => `${IMAGES}icons/${name}.png`;
/** コマンド名に使える幅。長い名前は文字を小さくして収める */
const NAME_WIDTH = 204;
/** 残り時間のリング。コマンドが出る範囲の中央に置き、この半径から0まで縮む */
const RING = { y: 774, r: 460 };
/** 誘惑が効いたときの演出の長さと、最も強くなる精神の減少量 */
const DAZE_MS = 1300;
const DAZE_FULL = 50;

/** 相性表。記号の意味は、あえて画面に書かない */
function helpHtml(): string {
  const head = ACTIONS.map((a) => `<th scope="col">${escapeHtml(HELP.行動[a])}</th>`).join('');
  const rows = COMMANDS.map((c) => {
    const cells = ACTIONS.map((a) => {
      const affinity = HELP_AFFINITY[c][a];
      return `<td class="${affinity}">${escapeHtml(HELP.記号[affinity])}</td>`;
    }).join('');
    const name = escapeHtml(CARD_TEXT[c].名前);
    return `<tr><th scope="row"><button type="button" class="pick" data-id="${c}" aria-pressed="false"><img src="${icon(c)}" alt="">${name}</button></th>${cells}</tr>`;
  }).join('');
  return `
    <h2>${escapeHtml(HELP.見出し)}</h2>
    <table><thead><tr><td></td>${head}</tr></thead><tbody>${rows}</tbody></table>
    <div class="detail" aria-live="polite"></div>
    <button type="button" class="panel close">${escapeHtml(HELP.閉じる)}</button>`;
}

function creditsHtml(): string {
  const items = CREDITS.項目.map((item) => `
    <dt>${escapeHtml(item.見出し)}</dt>${item.内容.map((line) => `<dd>${escapeHtml(line)}</dd>`).join('')}`).join('');
  return `
    <h2>${escapeHtml(CREDITS.見出し)}</h2>
    <dl>${items}</dl>
    <button type="button" class="panel close">${escapeHtml(CREDITS.ボタン)}</button>`;
}

const TEMPLATE = `
  <div class="scene">
    <img class="bg" src="${IMAGES}background.png" alt="" draggable="false">
    <img class="chara" src="${IMAGES}chara.png" alt="" draggable="false">
    <img class="chara ghost" src="${IMAGES}chara.png" alt="" draggable="false">
    <canvas class="chara steam" width="540" height="960" aria-hidden="true"></canvas>
  </div>
  <div class="danger"></div>
  <div class="fx"></div>
  <div class="hud">
    <div class="panel turn"><i class="edge"></i><span class="turn-label">${escapeHtml(LABEL.turn)}</span><i class="split"></i><b class="turn-value">1</b></div>
    <ul class="chips"></ul>
    <div class="panel gauges">
      <div class="gauge distance"><div class="track"><div class="fill"></div><div class="range"></div></div><span>${escapeHtml(LABEL.distance)}</span></div>
      <div class="gauge mind"><div class="track"><div class="fill"></div><div class="range"></div></div><span>${escapeHtml(LABEL.mind)}</span></div>
    </div>
    <div class="timer" hidden>
      <img src="${icon('timer')}" alt=""><b class="timer-value"></b><small>${escapeHtml(LABEL.second)}</small>
    </div>
    <div class="panel speech"><img src="${icon('voice')}" alt=""><i class="rule"></i><p class="line" aria-live="polite"></p><i class="next" hidden></i></div>
  </div>
  <svg class="ring" viewBox="0 0 1080 1920" aria-hidden="true">
    <circle class="ring-guide" cx="540" cy="${RING.y}" r="${RING.r}"/>
    <circle class="ring-line" cx="540" cy="${RING.y}" r="${RING.r}"/>
  </svg>
  <div class="cards"></div>
  <div class="toast" role="status"></div>
  <div class="overlay" hidden></div>
  <div class="dialog help" role="dialog" aria-modal="true" aria-label="${escapeHtml(HELP.見出し)}" hidden>${helpHtml()}</div>
  <div class="dialog credits" role="dialog" aria-modal="true" aria-label="${escapeHtml(CREDITS.見出し)}" hidden>${creditsHtml()}</div>
  <button type="button" class="panel sound" aria-label="${escapeHtml(LABEL.sound)}" aria-pressed="true">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path class="speaker" d="M3 9.5v5h3.5L11 18.5v-13L6.5 9.5z"/>
      <path class="on" d="M14.5 9a4.2 4.2 0 0 1 0 6M17.3 6.2a8.2 8.2 0 0 1 0 11.6"/>
      <path class="off" d="M15 9.5l5 5M20 9.5l-5 5"/>
    </svg>
  </button>
`;

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class View {
  private readonly root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = TEMPLATE;
    createSteam(this.$('.steam'), IMAGES);
    for (const id of Object.keys(CARD_TEXT)) new Image().src = icon(id);
  }

  private $<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`${selector} が見つかりません`);
    return el;
  }

  /** サウンドのボタンが押されるたびに、切り替えた後の状態を知らせる */
  onSoundToggle(listener: (on: boolean) => void): void {
    const button = this.$('.sound');
    button.addEventListener('click', () => {
      const on = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(on));
      listener(on);
    });
  }

  /** ターン数・ゲージ・状態表示を更新する */
  update(engine: Engine, values = { distance: engine.distance, mind: engine.mind }): void {
    this.$('.turn-value').textContent = String(Math.max(1, engine.turn));
    for (const [name, value] of Object.entries(values)) {
      const el = this.$(`.gauge.${name}`);
      el.style.setProperty('--value', String(value / 100));
      const line = CAPTURE[name as keyof typeof CAPTURE];
      el.style.setProperty('--range', String(line / 100));
      el.classList.toggle('in-range', value <= line);
    }
    this.root.classList.toggle(
      'capturable', values.distance <= CAPTURE.distance && values.mind <= CAPTURE.mind,
    );
    this.root.style.setProperty('--near', String(1 - values.distance / 100));
    this.root.style.setProperty('--weary', String(Math.max(0, 1 - values.mind / 50)));

    const chips = [...engine.debuffs].map(([id, left]) => ({
      text: DEBUFF_NAME[id], value: fill(LABEL.debuffLeft, { ターン: left }), bad: true,
    }));
    if (engine.bonus > 0) chips.push({ text: LABEL.resolved, value: `+${engine.bonus}%`, bad: false });
    if (engine.counter > 0) chips.push({ text: LABEL.counter, value: `+${engine.counter}%`, bad: false });
    this.$('.chips').replaceChildren(
      ...chips.map(({ text, value, bad }) => {
        const li = document.createElement('li');
        li.className = bad ? 'bad' : 'good';
        li.append(text, Object.assign(document.createElement('b'), { textContent: value }));
        return li;
      }),
    );
  }

  /** 台詞を表示する。二行に収まるまで文字を小さくする */
  say(text: string): void {
    const el = this.$('.line');
    el.innerHTML = lineHtml(text);
    for (let size = 46; size >= 28; size -= 2) {
      el.style.setProperty('--size', String(size));
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      if (el.offsetHeight <= lineHeight * 2.2) break;
    }
    el.animate([{ opacity: 0 }, { opacity: 1 }], 200);
  }

  /** 台詞を言い終わるまで待つ。その間は▼を出し、画面かキーが押されたら切り上げる */
  waitLine(line: Promise<unknown>): Promise<void> {
    const mark = this.$('.next');
    const since = performance.now();
    return new Promise((resolve) => {
      const finish = () => {
        this.root.removeEventListener('click', skip);
        removeEventListener('keydown', skip);
        mark.hidden = true;
        resolve();
      };
      const skip = (event: Event) => {
        // 直前の画面のボタンを押した操作は数えない
        if (event.timeStamp < since || (event.target as Element).closest?.('.sound')) return;
        if (event instanceof KeyboardEvent && (event.repeat || (event.key !== 'Enter' && event.key !== ' '))) return;
        finish();
      };
      this.root.addEventListener('click', skip);
      addEventListener('keydown', skip);
      mark.hidden = false;
      void line.then(finish);
    });
  }

  async toast(title: string, sub: string, tone: Tone, ms: number): Promise<void> {
    const el = this.$('.toast');
    el.className = `toast show ${tone}`;
    el.replaceChildren(
      Object.assign(document.createElement('b'), { textContent: title }),
      Object.assign(document.createElement('span'), { textContent: sub }),
    );
    await wait(ms);
    el.classList.remove('show');
  }

  effect(kind: Effect): void {
    const fx = this.$('.fx');
    fx.dataset.kind = kind;
    fx.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], 700);
    if (reducedMotion() || (kind !== 'rush' && kind !== 'capture' && kind !== 'stun')) return;
    const px = this.root.clientWidth / 100;
    this.$('.scene').animate(
      [0, -1.4, 1.2, -0.8, 0.5, 0].map((x) => ({ transform: `translate(${x * px}px, ${-x * px * 0.5}px)` })),
      380,
    );
  }

  /** 誘惑が効いたときの演出。画面が二重にぶれて揺らぎ、精神のゲージが震える。失った精神が多いほど強い */
  daze(lost: number): void {
    const power = Math.max(0.4, Math.min(1, lost / DAZE_FULL));
    const fx = this.$('.fx');
    fx.dataset.kind = 'daze';
    // 鼓動のように2回、色が濃くなる
    fx.animate(
      [0, 1, 0.35, 0.8, 0].map((o, i) => ({ opacity: o * power, offset: [0, 0.12, 0.38, 0.52, 1][i]! })),
      { duration: DAZE_MS, easing: 'ease-out' },
    );
    const gauge = this.$('.gauge.mind');
    gauge.animate([{ filter: 'brightness(2.4)' }, { filter: 'none' }], 600);
    if (reducedMotion()) return;

    const px = (this.root.clientWidth / 100) * power;
    gauge.animate([0, -1, 1, -0.7, 0.5, 0].map((x) => ({ transform: `translateX(${x * px}px)` })), 420);
    // 揺らしたときに画像の端が見えないよう、少し拡大する
    this.$('.scene').animate(
      [
        { transform: 'none', filter: 'blur(0)' },
        { transform: `scale(${1 + 0.07 * power}) rotate(${-0.9 * power}deg)`, filter: `blur(${0.7 * px}px)`, offset: 0.2 },
        { transform: `scale(${1 + 0.05 * power}) rotate(${0.7 * power}deg)`, filter: `blur(${0.25 * px}px)`, offset: 0.55 },
        { transform: 'none', filter: 'blur(0)' },
      ],
      { duration: DAZE_MS, easing: 'ease-in-out' },
    );
    this.$('.ghost').animate(
      [
        { opacity: 0, translate: '0' },
        { opacity: 0.6, translate: `${5 * px}px ${-px}px`, offset: 0.2 },
        { opacity: 0.45, translate: `${-4 * px}px ${px}px`, offset: 0.55 },
        { opacity: 0, translate: '0' },
      ],
      { duration: DAZE_MS, easing: 'ease-in-out' },
    );
  }

  setStunned(stunned: boolean): void {
    this.root.classList.toggle('stunned', stunned);
  }

  /** コマンドを出して選択を待つ。時間切れなら null。残り時間の割合が hurryRatio になったら onHurry を1度呼ぶ */
  choose(prompt: Prompt, hurryRatio: number, onHurry: () => void): Promise<CardId | null> {
    const layer = this.$('.cards');
    const timer = this.$('.timer');
    const ring = this.$('.ring');
    const ringLine = this.$('.ring-line');
    const chips = this.root.querySelectorAll('.chips li').length;
    const places = placeCards(prompt.cards.map((c) => c.large), chips);
    const total = prompt.time * 1000;
    const lock = prompt.lock * 1000;
    const hide = prompt.hideRate * 1000;

    return new Promise((resolve) => {
      let elapsed = 0;
      let hurried = false;
      let last = performance.now();
      let frame = 0;
      const finish = (id: CardId | null) => {
        cancelAnimationFrame(frame);
        layer.replaceChildren();
        timer.hidden = true;
        ring.classList.remove('show', 'hurry');
        resolve(id);
      };

      const buttons = prompt.cards.map((card, i) => {
        const button = this.createCard(card, places[i]!);
        button.disabled = lock > 0;
        button.addEventListener('click', () => finish(card.id));
        return button;
      });
      layer.replaceChildren(...buttons.map((b) => b.parentElement!));
      layer.classList.toggle('locked', lock > 0);
      layer.classList.toggle('dull', hide > 0);
      timer.hidden = false;
      ring.classList.add('show');

      const tick = (now: number) => {
        // 画面が裏に回っている間は時間を進めない
        elapsed += Math.min(100, now - last);
        last = now;
        if (elapsed >= lock && layer.classList.contains('locked')) {
          layer.classList.remove('locked');
          for (const button of buttons) button.disabled = false;
        }
        if (elapsed >= hide) layer.classList.remove('dull');
        const left = Math.max(0, total - elapsed);
        this.$('.timer-value').textContent = (Math.ceil(left / 100) / 10).toFixed(1);
        ringLine.setAttribute('r', String((left / total) * RING.r));
        if (!hurried && left <= total * hurryRatio) {
          hurried = true;
          ring.classList.add('hurry');
          onHurry();
        }
        if (left <= 0) finish(null);
        else frame = requestAnimationFrame(tick);
      };
      tick(last);
    });
  }

  /** タイトルや結果の画面を出し、ボタンが押されるまで待つ */
  showOverlay(kind: 'title' | 'result', html: string): Promise<void> {
    const overlay = this.$('.overlay');
    overlay.className = `overlay ${kind}`;
    overlay.innerHTML = html;
    overlay.hidden = false;
    const button = this.$<HTMLButtonElement>('.overlay button');
    button.focus({ preventScroll: true });
    return new Promise((resolve) => {
      button.addEventListener('click', () => {
        overlay.hidden = true;
        resolve();
      }, { once: true });
    });
  }

  /** 相性表を開く。コマンドを押すと説明を出す */
  openHelp(opener: HTMLElement): void {
    const help = this.$('.help');
    const picks = [...help.querySelectorAll<HTMLButtonElement>('.pick')];
    const detail = this.$('.help .detail');
    const paragraph = (textContent: string, className = '') =>
      Object.assign(document.createElement('p'), { textContent, className });
    const show = (picked: HTMLButtonElement | null) => {
      for (const b of picks) b.setAttribute('aria-pressed', String(b === picked));
      const text = picked && CARD_TEXT[picked.dataset.id as CardId];
      detail.replaceChildren(
        ...(text ? [paragraph(text.効果), paragraph(text.傾向, 'tip')] : [paragraph(HELP.案内, 'guide')]),
      );
    };
    show(null);
    for (const b of picks) b.onclick = () => show(b);
    this.openDialog(help, opener);
  }

  openCredits(opener: HTMLElement): void {
    this.openDialog(this.$('.credits'), opener);
  }

  /** 画面に重ねるダイアログを開く。閉じたら、開いたボタンに戻る */
  private openDialog(dialog: HTMLElement, opener: HTMLElement): void {
    const buttons = [...dialog.querySelectorAll('button')];
    const closeButton = dialog.querySelector<HTMLButtonElement>('.close')!;
    const close = () => {
      removeEventListener('keydown', onKey);
      dialog.hidden = true;
      opener.focus({ preventScroll: true });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key !== 'Tab') return;
      // 裏にあるボタンへ移らないように、ダイアログの中だけで巡回する
      event.preventDefault();
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = at < 0 ? 0 : at + (event.shiftKey ? -1 : 1);
      buttons.at(next % buttons.length)!.focus();
    };
    dialog.hidden = false;
    closeButton.onclick = close;
    closeButton.focus({ preventScroll: true });
    addEventListener('keydown', onKey);
  }

  private createCard(card: Card, place: { x: number; y: number }): HTMLButtonElement {
    const text = CARD_TEXT[card.id];
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.style.setProperty('--x', String(place.x));
    slot.style.setProperty('--y', String(place.y));
    slot.style.setProperty('--scale', String(card.large ? LARGE_SCALE : 1));
    slot.style.setProperty('--sway', `${2.6 + Math.random() * 1.6}s`);
    slot.style.setProperty('--delay', `${-Math.random() * 4}s`);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card panel';
    button.dataset.id = card.id;
    button.style.setProperty('--name-size', String(Math.min(52, NAME_WIDTH / text.名前.length)));
    button.innerHTML = `
      <i class="edge"></i>
      <span class="name">${escapeHtml(text.名前)}</span>
      <img src="${icon(card.id)}" alt="">
      <span class="rate">${escapeHtml(LABEL.rate)} <b class="shown${card.rate >= 100 ? ' sure' : ''}">${card.rate}%</b><b class="hidden">${escapeHtml(LABEL.rateHidden)}</b></span>
      ${card.learned ? `<em>${escapeHtml(LABEL.learned)}</em>` : ''}`;
    slot.append(button);
    return button;
  }
}
