// 仕様書の数値と相性表。バランス調整はこのファイルで行う

export type ActionId = 'approach' | 'rush' | 'tempt' | 'capture';
export type CommandId = 'fight' | 'breath' | 'advance' | 'retreat' | 'throw' | 'listen' | 'resolve';
export type Affinity = 'best' | 'good' | 'even' | 'bad';
export type TemptId = 'whisper' | 'gaze' | 'embrace';
export type DebuffId = 'dull' | 'lure' | 'obsession' | 'freeze' | 'limit';

export const ACTIONS: readonly ActionId[] = ['approach', 'rush', 'tempt', 'capture'];
export const COMMANDS: readonly CommandId[] = [
  'fight', 'breath', 'advance', 'retreat', 'throw', 'listen', 'resolve',
];
export const DEBUFFS: readonly DebuffId[] = ['dull', 'lure', 'obsession', 'freeze', 'limit'];

/** 相性表（best=◎ good=○ even=△ bad=×）。成功率には影響せず、効果だけを決める */
export const AFFINITY: Record<CommandId, Record<ActionId, Affinity>> = {
  fight:   { approach: 'even', rush: 'best', tempt: 'best', capture: 'good' },
  breath:  { approach: 'even', rush: 'bad',  tempt: 'good', capture: 'bad' },
  advance: { approach: 'bad',  rush: 'even', tempt: 'bad',  capture: 'bad' },
  retreat: { approach: 'good', rush: 'bad',  tempt: 'even', capture: 'best' },
  throw:   { approach: 'good', rush: 'best', tempt: 'even', capture: 'bad' },
  listen:  { approach: 'best', rush: 'even', tempt: 'bad',  capture: 'good' },
  resolve: { approach: 'even', rush: 'bad',  tempt: 'good', capture: 'bad' },
};

/** あいまいな台詞の候補の組 */
export const PAIRS = {
  approachRush: ['approach', 'rush'],
  temptCapture: ['tempt', 'capture'],
  rushCapture: ['rush', 'capture'],
  approachTempt: ['approach', 'tempt'],
} as const satisfies Record<string, readonly [ActionId, ActionId]>;
export type PairId = keyof typeof PAIRS;

/** ヘルプに載せる相性。急接近に近づくと次の攻撃が当たりやすくなるので、効果は△のまま◎として見せる */
export const HELP_AFFINITY: typeof AFFINITY = {
  ...AFFINITY,
  advance: { ...AFFINITY.advance, rush: 'best' },
};

export interface Phase {
  until: number;
  clear: number;
  approach: number;
  rush: number;
  tempt: number;
  weights: Record<ActionId, number>;
}

export const PHASES: readonly Phase[] = [
  { until: 5, clear: 80, approach: 25, rush: 45, tempt: 35,
    weights: { approach: 20, rush: 20, tempt: 35, capture: 25 } },
  { until: 12, clear: 60, approach: 25, rush: 50, tempt: 40,
    weights: { approach: 15, rush: 15, tempt: 30, capture: 40 } },
  { until: 20, clear: 40, approach: 30, rush: 55, tempt: 45,
    weights: { approach: 10, rush: 15, tempt: 25, capture: 50 } },
  { until: Infinity, clear: 20, approach: 30, rush: 60, tempt: 50,
    weights: { approach: 5, rush: 15, tempt: 20, capture: 60 } },
];

/** コマンド選択の制限時間（秒）。1ターン目は first で、毎ターン decay 倍になり、min で止まる */
export const TIME_LIMIT = { first: 10, decay: 0.933, min: 2.5 };

/** このターンから毎ターン厳しくなる */
export const LATE_TURN = 21;
export const LATE = { rate: 2, resist: 3 };

/** 距離と精神が両方ともこの値以下のとき、捕縛できる。ターンが進んでも変わらない */
export const CAPTURE = { distance: 30, mind: 50 };
/** 射程外で捕縛を選んだとき、接近ではなく急接近に替える割合 */
export const CAPTURE_TO_RUSH = 0.4;

/** 誘惑の種類。相性はどれも同じ */
export interface Tempt {
  /** 基本被害に掛ける倍率 */
  damage: number;
  /** この距離以下で使う */
  within: number;
  /** 遠くても被害が弱まらない */
  far: boolean;
  /** 抵抗に失敗したときに縮まる距離 */
  pull: number;
}
export const TEMPTS: Record<TemptId, Tempt> = {
  whisper: { damage: 1, within: 100, far: false, pull: 0 },
  gaze: { damage: 0.8, within: 100, far: true, pull: 0 },
  embrace: { damage: 1.25, within: 60, far: false, pull: 15 },
};

export const NEAR = 30;
export const MID = 60;

export const BASE_RATE: Record<CommandId, number> = {
  fight: 65, breath: 100, advance: 100, retreat: 75, throw: 35, listen: 90, resolve: 100,
};
export const THROW_DISTANCE_RATE = 0.4;
export const MIND_RATE = 0.4;
export const RATE_MIN = 5;
export const RATE_MAX = 95;

export const FIGHT_DISTANCE = 40;
export const MOVE_DISTANCE = 20;
export const BREATH_HEAL = [10, 15, 20] as const;
export const RESOLVE_BONUS = 25;
/** 急接近に対して近づいたときの、次のターンの戦う・投げるの成功率上昇 */
export const COUNTER_BONUS = 40;
export const HIT_HEAL = 5;
export const STUN_HEAL = 5;
export const LISTEN_TEMPT_DAMAGE = 1.5;

export const HAND_SIZE = 4;
export const LIMITED_HAND_SIZE = 2;
export const GIVE_UP_CHANCE = 0.3;
/** 自分から近づいた後の、コマンドの出やすさの倍率 */
export const CLOSING_WEIGHTS: Partial<Record<CommandId, number>> = { fight: 3, throw: 3 };

export const LEARN_WINDOW = 4;
export const LEARN_RATE = 30;

export const RESIST = {
  mind: 0.4, bad: 30, min: 5, lateMin: 1, max: 90, time: 0.6, distance: 30, mindCost: 20,
  /** 捕縛への抵抗率の上乗せ。1回目、2回目…の順。使い切ると上乗せなし */
  capture: [60, 40, 20],
};

export const DEBUFF_TURNS = 2;
export const DEBUFF_MAX = 2;
/** 判断力低下で成功率を隠す時間と、思考停止で選べない時間。どちらも制限時間に対する割合 */
export const DULL_RATIO = 0.3;
export const FREEZE_RATIO = 0.25;
export const OBSESSION_COUNT = 2;
