// 台詞以外の表示テキスト。文面は system.json を編集する（{ } の部分はゲーム中の値に置き換わる）
import type { ActionId, Affinity, CommandId, DebuffId, TemptId } from './rules';
import json from './system.json';

export type CardId = CommandId | 'resist' | 'giveup';

const command = json['コマンド'];
const action = json['アンドロイドの行動'];
const debuff = json['デバフ'];
const screen = json['画面の表示'];
const result = json['結果の表示'];

export const TITLE = json['タイトル画面'];
export const RESULT = json['結果画面'];
export const CREDITS = json['クレジット画面'];

const help = json['ヘルプ画面'];
export const HELP = {
  見出し: help['見出し'],
  閉じる: help['ボタン'],
  案内: help['案内'],
  行動: {
    approach: action['接近'],
    rush: action['急接近'],
    tempt: help['誘惑'],
    capture: action['捕縛'],
  } satisfies Record<ActionId, string>,
  記号: {
    best: help['記号'][0]!,
    good: help['記号'][1]!,
    even: help['記号'][2]!,
    bad: help['記号'][3]!,
  } satisfies Record<Affinity, string>,
};

export const CARD_TEXT: Record<CardId, { 名前: string; 効果: string; 傾向: string }> = {
  fight: command['戦う'],
  breath: command['深呼吸'],
  advance: command['近づく'],
  retreat: command['離れる'],
  throw: command['投げる'],
  listen: command['話を聞く'],
  resolve: command['覚悟する'],
  resist: command['抵抗する'],
  giveup: command['諦める'],
};

export const ACTION_NAME: Record<Exclude<ActionId, 'tempt'> | TemptId, string> = {
  approach: action['接近'],
  rush: action['急接近'],
  whisper: action['誘惑：囁き'],
  gaze: action['誘惑：凝視'],
  embrace: action['誘惑：密着'],
  capture: action['捕縛'],
};

export const DEBUFF_NAME: Record<DebuffId, string> = {
  dull: debuff['判断力低下'],
  lure: debuff['誘導'],
  obsession: debuff['強迫観念'],
  freeze: debuff['思考停止'],
  limit: debuff['制限'],
};

export const LABEL = {
  turn: screen['ターン'],
  distance: screen['距離'],
  mind: screen['精神'],
  second: screen['秒'],
  rate: screen['成功率'],
  rateHidden: screen['成功率（隠れている間）'],
  learned: screen['学習の印'],
  debuffLeft: screen['デバフの残り'],
  resolved: screen['覚悟の効果'],
  counter: screen['迎撃の効果'],
  sound: screen['サウンドのボタン（読み上げ用）'],
};

export const MESSAGE = {
  hit: result['読み的中'],
  idle: result['棒立ち'],
  timeout: result['時間切れ'],
  success: result['成功'],
  grabbed: result['捕縛に投げた'],
  failure: result['失敗'],
  cured: result['デバフ解除（成功の後に付く）'],
  blocked: result['防いだ'],
  halved: result['半減'],
  resisted: result['抵抗成功'],
  resistFailed: result['抵抗失敗'],
  debuffed: result['デバフが付いた'],
  captured: result['敗北'],
  gaveUp: result['諦めた'],
  counter: result['急接近に近づいた'],
};

/** 文中の {名前} を値に置き換える */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(.+?)\}/g, (whole, key: string) => String(values[key] ?? whole));

/** HTMLに埋め込む文字列をエスケープする */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** 台詞のHTML。一文ずつまとめ、行に収まらないときは「。」の後で折り返す。改行（\n）があれば、その位置だけに従う */
export function lineHtml(text: string): string {
  if (text.includes('\n')) return escapeHtml(text);
  const sentences = text.match(/[^。]*。[」』）]*|[^。]+$/g) ?? [];
  return sentences.map((s) => `<span class="sentence">${escapeHtml(s)}</span>`).join('');
}
