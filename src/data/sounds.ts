// BGMとSEの割り当てと、ボイスの音量。ファイル名と音量は sounds.json を編集する
import json from './sounds.json';

export interface Sound {
  ファイル: string;
  音量: number;
}

const se = json['SE'];

export const BGM: Sound = json['BGM'];
export const VOICE_VOLUME: number = json['ボイス'].音量;

export const SE = {
  command: se['コマンドが表示された'],
  retreat: se['距離を取る'],
  fight: se['戦う成功'],
  idle: se['時間切れ（棒立ち）'],
  close: se['距離を詰める'],
  tempt: se['誘惑'],
  hurry: se['残り時間わずか'],
  start: se['開始・もう一度ボタン'],
  select: se['コマンドを選んだ'],
  throw: se['投げる成功'],
  breath: se['深呼吸成功'],
  listen: se['話を聞く成功'],
  resolve: se['覚悟する'],
  failure: se['コマンド失敗'],
  hit: se['読み的中'],
  blocked: se['相手の行動を防いだ'],
  capture: se['捕縛を仕掛けられた'],
  resisted: se['抵抗成功'],
  resistFailed: se['抵抗失敗'],
  captured: se['捕縛された（敗北）'],
  gaveUp: se['諦めた（敗北）'],
} satisfies Record<string, Sound>;
export type SeId = keyof typeof SE;

/** 制限時間の残りがこの割合になったら警告音を鳴らす */
export const HURRY_RATIO = se['残り時間わずか'].残り;
