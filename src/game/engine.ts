import {
  ACTIONS, AFFINITY, BASE_RATE, BREATH_HEAL, CAPTURE, CAPTURE_TO_RUSH, CLOSING_WEIGHTS, COMMANDS,
  COUNTER_BONUS, DEBUFFS, DEBUFF_MAX, DEBUFF_TURNS, DULL_RATIO, FIGHT_DISTANCE, FREEZE_RATIO,
  GIVE_UP_CHANCE, HAND_SIZE, HIT_HEAL, LATE, LATE_TURN, LEARN_RATE, LEARN_WINDOW, LIMITED_HAND_SIZE,
  LISTEN_TEMPT_DAMAGE, MID, MIND_RATE, MOVE_DISTANCE, NEAR, OBSESSION_COUNT,
  PAIRS, PHASES, RATE_MAX, RATE_MIN, RESIST, RESOLVE_BONUS, STUN_HEAL, TEMPTS, THROW_DISTANCE_RATE,
  TIME_LIMIT, type ActionId, type Affinity, type CommandId, type DebuffId, type PairId, type Phase,
  type TemptId,
} from '../data/rules';
import type { CardId } from '../data/texts';

export type Rng = () => number;

export interface Card {
  id: CardId;
  /** 成功率。解決時の判定にも同じ値を使う */
  rate: number;
  learned: boolean;
  large: boolean;
}

/** 1回分のコマンド選択 */
export interface Prompt {
  cards: Card[];
  time: number;
  /** 選択できない時間（思考停止） */
  lock: number;
  /** 成功率を隠す時間（判断力低下） */
  hideRate: number;
}

export type Forecast =
  | { kind: 'stun' }
  | { kind: 'clear'; action: ActionId; tempt: TemptId | null }
  | { kind: 'vague'; pair: PairId };

export interface TurnStart {
  forecast: Forecast;
  prompt: Prompt;
}

export interface Resolution {
  command: CommandId | null;
  success: boolean;
  affinity: Affinity | null;
  action: ActionId | null;
  /** 誘惑の種類。誘惑でなければ null */
  tempt: TemptId | null;
  /** 相手の行動を無効にした */
  blocked: boolean;
  /** 戦う・投げるで、次のターンをスタンさせた */
  stunned: boolean;
  /** 相手の行動の効果を半減した */
  halved: boolean;
  cured: DebuffId | null;
  /** プレイヤーの行動だけを反映した時点の値 */
  middle: { distance: number; mind: number };
  resist: Prompt | null;
}

export interface ResistResult {
  action: 'tempt' | 'capture';
  success: boolean;
  debuff: DebuffId | null;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const gauge = (value: number) => clamp(value, 0, 100);

export class Engine {
  turn = 0;
  distance = 100;
  mind = 100;
  over = false;
  /** 残りターン数。0になったものは取り除く */
  readonly debuffs = new Map<DebuffId, number>();
  /** 覚悟による、次のターンの成功率上昇。コマンドと抵抗の両方に効く */
  bonus = 0;
  /** 急接近に対して近づいたことによる、次の戦う・投げるの成功率上昇 */
  counter = 0;

  private action: ActionId | null = null;
  private tempt: TemptId | null = null;
  private stunNext = false;
  private stunned = false;
  private stunGuard = false;
  private clearNext = false;
  private breathStreak = 0;
  /** 自分から近づいた直後か。戦う・投げるが出やすくなる */
  private closing = false;
  private history: (CommandId | null)[] = [];
  /** 捕縛を振りほどいた回数。増えるほど抵抗しにくくなる */
  private escapes = 0;
  private pending: { action: 'tempt' | 'capture'; rate: number; damage: number; pull: number } | null = null;
  private readonly rng: Rng;

  constructor(rng: Rng = Math.random) {
    this.rng = rng;
  }

  /** 21ターン目を1として数える。それより前は0 */
  private get late(): number {
    return Math.max(0, this.turn - LATE_TURN + 1);
  }

  private get phase(): Phase {
    return PHASES.find((p) => this.turn <= p.until)!;
  }

  /** 捕縛できる状態か。射程内で、精神が十分に削られている必要がある */
  get capturable(): boolean {
    return this.distance <= CAPTURE.distance && this.mind <= CAPTURE.mind;
  }

  private get timeLimit(): number {
    return Math.max(TIME_LIMIT.min, TIME_LIMIT.first * TIME_LIMIT.decay ** (this.turn - 1));
  }

  /** 予告：次の行動を決め、選択肢を配る */
  beginTurn(): TurnStart {
    this.turn++;
    this.stunGuard = this.stunned;
    this.stunned = this.stunNext;
    this.stunNext = false;

    const learned = COMMANDS.filter((c) => this.uses(c) >= 2);
    let forecast: Forecast;
    let candidates: readonly ActionId[] = [];
    if (this.stunned) {
      this.action = null;
      this.tempt = null;
      this.mind = gauge(this.mind + STUN_HEAL);
      forecast = { kind: 'stun' };
    } else {
      this.action = this.pickAction(learned);
      this.tempt = this.action === 'tempt' ? this.pickTempt() : null;
      forecast = this.makeForecast(this.action);
      candidates = forecast.kind === 'vague' ? PAIRS[forecast.pair] : [this.action];
    }
    this.clearNext = false;

    const cards = this.deal(candidates).map((id) => this.card(id));
    return { forecast, prompt: this.makePrompt(cards, this.timeLimit) };
  }

  /** 解決：null は時間切れ（棒立ち） */
  resolveCommand(command: CommandId | null): Resolution {
    const action = this.action;
    const affinity = action && (command ? AFFINITY[command][action] : 'bad');
    // 捕縛に対して投げると腕を取られ、必ず失敗する
    const grabbed = command === 'throw' && affinity === 'bad';
    const success = command !== null && !grabbed && this.roll(this.rate(command));

    const { bonus } = this;
    this.bonus = 0;
    this.counter = 0;
    for (const [id, left] of this.debuffs) {
      if (left <= 1) this.debuffs.delete(id);
      else this.debuffs.set(id, left - 1);
    }
    this.history.push(command);
    if (this.history.length > LEARN_WINDOW) this.history.shift();
    this.breathStreak = command === 'breath' ? this.breathStreak + 1 : 0;
    // スタン明けは戦う・投げるが出ないので、離れない限り次のターンへ持ち越す
    if (command === 'advance' && success) this.closing = true;
    else if (command === 'retreat' || !this.stunGuard) this.closing = false;

    let blocked = success && affinity === 'best';
    let halved = success && affinity === 'good';
    let cured: DebuffId | null = null;
    // 戦う・投げるは、成功すれば必ず相手の行動を無効にする。スタンは相性が◎か○のときだけ
    const attacked = success && (command === 'fight' || command === 'throw');
    const stunned = attacked && (affinity === 'best' || affinity === 'good');
    if (attacked) blocked = true;
    if (stunned) this.stunNext = true;

    switch (command) {
      case 'fight':
        if (success) this.move(FIGHT_DISTANCE);
        break;
      case 'breath':
        if (success) {
          this.heal(BREATH_HEAL[Math.min(this.breathStreak, BREATH_HEAL.length) - 1]!);
          cured = this.debuffs.keys().next().value ?? null;
          if (cured) this.debuffs.delete(cured);
        }
        break;
      case 'advance':
        if (success) {
          this.move(-MOVE_DISTANCE);
          if (action === 'rush') this.counter = COUNTER_BONUS;
        }
        break;
      case 'retreat':
        if (success) this.move(MOVE_DISTANCE);
        break;
      case 'resolve':
        if (success) {
          this.bonus = RESOLVE_BONUS;
          this.clearNext = true;
        }
        break;
    }
    if (halved && action === 'capture') blocked = true;
    if (blocked) halved = false;
    if (success && affinity === 'best') this.heal(HIT_HEAL);

    const middle = { distance: this.distance, mind: this.mind };
    let resist: Prompt | null = null;
    if (action && !blocked) {
      const scale = halved ? 0.5 : 1;
      if (action === 'approach' || action === 'rush') {
        this.move(-this.phase[action] * scale);
      } else {
        const tempt = this.tempt && TEMPTS[this.tempt];
        const zone = this.distance > MID ? (tempt?.far ? 1 : 0.5) : this.distance > NEAR ? 1 : 1.5;
        const listening = command === 'listen' ? LISTEN_TEMPT_DAMAGE : 1;
        this.pending = {
          action,
          rate: this.resistRate(action, affinity === 'bad', bonus),
          damage: this.phase.tempt * (tempt?.damage ?? 1) * scale * zone * listening,
          pull: tempt?.pull ?? 0,
        };
        resist = this.makeResistPrompt(this.pending.rate);
      }
    }
    return { command, success, affinity, action, tempt: this.tempt, blocked, stunned, halved, cured, middle, resist };
  }

  /** 抵抗：tried が false なら時間切れ */
  resolveResist(tried: boolean): ResistResult {
    const pending = this.pending;
    if (!pending) throw new Error('抵抗する対象がありません');
    this.pending = null;

    const success = tried && this.roll(pending.rate);
    let debuff: DebuffId | null = null;
    if (pending.action === 'tempt') {
      this.heal(-pending.damage * (success ? 0.5 : 1));
      if (!success) {
        this.move(-pending.pull);
        debuff = this.addDebuff();
      }
    } else if (success) {
      this.escapes++;
      this.move(RESIST.distance);
      this.heal(-RESIST.mindCost);
      this.stunNext = true;
    } else {
      this.distance = 0;
      this.over = true;
    }
    return { action: pending.action, success, debuff };
  }

  giveUp(): void {
    this.pending = null;
    this.distance = 0;
    this.over = true;
  }

  private uses(command: CommandId): number {
    return this.history.filter((c) => c === command).length;
  }

  private pickAction(learned: CommandId[]): ActionId {
    const weights = ACTIONS.map((action) =>
      learned.reduce(
        (w, c) => (AFFINITY[c][action] === 'bad' ? w * Math.min(3, this.uses(c)) : w),
        this.phase.weights[action],
      ),
    );
    let r = this.rng() * weights.reduce((a, b) => a + b, 0);
    let picked = ACTIONS.find((_, i) => (r -= weights[i]!) < 0) ?? 'capture';
    if (picked === 'capture' && !this.capturable) {
      // 射程内なら先に精神を削り、射程外なら距離を詰める
      if (this.distance <= CAPTURE.distance) return 'tempt';
      picked = this.rng() < CAPTURE_TO_RUSH ? 'rush' : 'approach';
    }
    // スタン明けは戦う・投げるが出ず、急接近を防げないため使わない
    return picked === 'rush' && this.stunGuard ? 'approach' : picked;
  }

  private pickTempt(): TemptId {
    const ids = Object.keys(TEMPTS) as TemptId[];
    return this.pick(ids.filter((id) => this.distance <= TEMPTS[id].within));
  }

  private makeForecast(action: ActionId): Forecast {
    const zone = this.distance > MID ? -20 : this.distance > NEAR ? 0 : 20;
    if (this.clearNext || this.roll(this.phase.clear + zone)) return { kind: 'clear', action, tempt: this.tempt };
    const pairs = (Object.keys(PAIRS) as PairId[]).filter((id) => {
      const pair: readonly ActionId[] = PAIRS[id];
      return pair.includes(action) && (this.capturable || !pair.includes('capture'));
    });
    return { kind: 'vague', pair: this.pick(pairs) };
  }

  private available(command: CommandId): boolean {
    if (command === 'fight') return !this.stunned && !this.stunGuard && this.distance <= NEAR;
    if (command === 'throw') return !this.stunned && !this.stunGuard;
    if (command === 'listen') return !this.stunned;
    if (command === 'advance') return this.distance > 0;
    if (command === 'retreat') return this.distance < 100;
    if (command === 'breath') return this.mind < 100;
    return true;
  }

  /** 最低保証を満たすように選択肢を配る */
  private deal(candidates: readonly ActionId[]): CardId[] {
    const usable = COMMANDS.filter((c) => this.available(c));
    const works = (c: CommandId, a: ActionId) =>
      AFFINITY[c][a] === 'best' || AFFINITY[c][a] === 'good';
    const hand: CommandId[] = [];
    for (const action of candidates) {
      if (!hand.some((c) => works(c, action))) {
        // 有効なコマンドがどれも使えないときは保証しない
        const effective = usable.filter((c) => works(c, action));
        if (effective.length > 0) hand.push(this.draw(effective));
      }
    }

    const limited = this.debuffs.has('limit');
    const size = limited ? LIMITED_HAND_SIZE : HAND_SIZE;
    const giveUp = !limited && this.rng() < GIVE_UP_CHANCE;
    const rest = usable.filter((c) => !hand.includes(c));
    while (hand.length < size - (giveUp ? 1 : 0) && rest.length > 0) {
      hand.push(this.draw(rest));
    }
    return this.addTraps(giveUp ? [...hand, 'giveup'] : hand);
  }

  /** 出やすさに応じて1つ選び、渡した配列から取り除く */
  private draw(commands: CommandId[]): CommandId {
    const weights = commands.map((c) => (this.closing ? CLOSING_WEIGHTS[c] ?? 1 : 1));
    let r = this.rng() * weights.reduce((a, b) => a + b, 0);
    const index = weights.findIndex((w) => (r -= w) < 0);
    return commands.splice(index, 1)[0]!;
  }

  /** 誘導・強迫観念による「諦める」を足す */
  private addTraps(ids: CardId[]): CardId[] {
    const traps: CardId[] = [];
    if (this.debuffs.has('lure') && !ids.includes('giveup')) traps.push('giveup');
    if (this.debuffs.has('obsession')) {
      for (let i = 0; i < OBSESSION_COUNT; i++) traps.push('giveup');
    }
    return [...ids, ...traps];
  }

  private card(id: CardId): Card {
    const isCommand = id !== 'giveup' && id !== 'resist';
    return {
      id,
      rate: isCommand ? this.rate(id) : 100,
      learned: isCommand && !this.stunned && this.uses(id) >= 2,
      large: false,
    };
  }

  private makePrompt(cards: Card[], time: number): Prompt {
    if (this.debuffs.has('lure')) {
      const trap = cards.find((c) => c.id === 'giveup');
      if (trap) trap.large = true;
    }
    return {
      cards,
      time,
      lock: this.debuffs.has('freeze') ? time * FREEZE_RATIO : 0,
      hideRate: this.debuffs.has('dull') ? time * DULL_RATIO : 0,
    };
  }

  private makeResistPrompt(rate: number): Prompt {
    const cards = this.addTraps(['resist', 'giveup']).map((id) => this.card(id));
    cards[0]!.rate = Math.round(rate);
    return this.makePrompt(cards, this.timeLimit * RESIST.time);
  }

  /** 成功率。表示と判定の両方に使う。相性は影響しない */
  private rate(command: CommandId): number {
    if (this.stunned) return 100;
    let rate = BASE_RATE[command];
    if (command === 'throw') rate += (100 - this.distance) * THROW_DISTANCE_RATE;
    if (command === 'fight' || command === 'retreat' || command === 'throw') {
      rate += (this.mind - 50) * MIND_RATE;
    }
    const uses = this.uses(command);
    if (uses >= 2) rate -= LEARN_RATE * (uses - 1);
    // 覚悟するは、自分の効果で学習による低下を打ち消さないようにする
    if (command === 'resolve') return Math.max(RATE_MIN, rate);
    if (command === 'advance') return clamp(rate + this.bonus, RATE_MIN, 100);
    if (command === 'fight' || command === 'throw') rate += this.counter;
    rate += this.bonus - this.late * LATE.rate;
    return Math.round(clamp(rate, RATE_MIN, command === 'breath' ? 100 : RATE_MAX));
  }

  private resistRate(action: 'tempt' | 'capture', bad: boolean, bonus: number): number {
    let rate = this.mind * RESIST.mind + bonus;
    // 捕縛は、振りほどいた回数で決まる。相性は影響せず、上乗せがある間は終盤の低下も付かない
    const extra = action === 'capture' ? RESIST.capture[this.escapes] : undefined;
    if (extra !== undefined) rate += extra;
    else rate -= this.late * LATE.resist;
    if (action === 'tempt' && bad) rate -= RESIST.bad;
    return clamp(rate, this.late > 0 ? RESIST.lateMin : RESIST.min, RESIST.max);
  }

  private addDebuff(): DebuffId | null {
    if (this.debuffs.size >= DEBUFF_MAX) return null;
    const id = this.pick(DEBUFFS.filter((d) => !this.debuffs.has(d)));
    this.debuffs.set(id, DEBUFF_TURNS);
    return id;
  }

  private move(amount: number): void {
    this.distance = gauge(this.distance + amount);
  }

  private heal(amount: number): void {
    this.mind = gauge(this.mind + amount);
  }

  private roll(percent: number): boolean {
    return this.rng() * 100 < percent;
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.rng() * items.length)]!;
  }
}
