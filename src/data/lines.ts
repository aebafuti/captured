// アンドロイドの台詞。文面とボイスの番号は lines.json を編集する
import json from './lines.json';
import type { ActionId, PairId, TemptId } from './rules';

export interface Line {
  /** ボイスのファイル名（拡張子なし） */
  voice: string;
  text: string;
}
type Lines = readonly Line[];

const lines = (group: object): Lines =>
  Object.entries(group as Record<string, string>).map(([voice, text]) => ({ voice, text }));

const clear = json['予告（明確）'];
const vague = json['予告（あいまい）'];
const reaction = json['反応'];

export const OPENING_LINES: Lines = lines(json['開始']);
export const STUN_LINES: Lines = lines(json['スタン中']);

export const CLEAR_LINES: Record<Exclude<ActionId, 'tempt'> | TemptId, Lines> = {
  approach: lines(clear['接近']),
  rush: lines(clear['急接近']),
  whisper: lines(clear['誘惑：囁き']),
  gaze: lines(clear['誘惑：凝視']),
  embrace: lines(clear['誘惑：密着']),
  capture: lines(clear['捕縛']),
};

export const VAGUE_LINES: Record<PairId, Lines> = {
  approachRush: lines(vague['接近／急接近']),
  temptCapture: lines(vague['誘惑／捕縛']),
  rushCapture: lines(vague['急接近／捕縛']),
  approachTempt: lines(vague['接近／誘惑']),
};

export const REACTION = {
  stunned: lines(reaction['スタンした']),
  listened: lines(reaction['話を聞かせた']),
  whisper: lines(reaction['誘惑：囁き']),
  gaze: lines(reaction['誘惑：凝視']),
  embrace: lines(reaction['誘惑：密着']),
  temptResisted: lines(reaction['誘惑に抵抗された']),
  temptAccepted: lines(reaction['誘惑が効いた']),
  capture: lines(reaction['捕縛を開始']),
  captureResisted: lines(reaction['捕縛に抵抗された']),
  captured: lines(reaction['捕縛完了']),
  giveup: lines(reaction['諦めた']),
} satisfies Record<string, Lines>;

const captured = [...json['結果画面（捕縛）']].sort((a, b) => b['ターン以上'] - a['ターン以上']);

/** 結果画面の台詞。捕縛されたときは、生き延びたターン数で変わる */
export function resultLines(turns: number, gaveUp: boolean): Lines {
  if (gaveUp) return lines(json['結果画面（諦めた）']);
  return lines((captured.find((tier) => turns >= tier['ターン以上']) ?? captured.at(-1)!)['台詞']);
}

/** ボイスの番号の一覧。台詞が1つもない項目や、重複した番号は、遊び始める前に知らせる */
const voices = new Set<string>();
export const VOICES: ReadonlySet<string> = voices;

function collect(node: unknown, path: string): void {
  if (!node || typeof node !== 'object') return;
  const entries = Object.entries(node);
  if (entries.length === 0) throw new Error(`lines.json の「${path}」に台詞がありません`);
  for (const [key, child] of entries) {
    if (typeof child !== 'string') {
      collect(child, path ? `${path} > ${key}` : key);
      continue;
    }
    if (voices.has(key)) throw new Error(`lines.json の番号「${key}」が重複しています（${path}）`);
    voices.add(key);
  }
}
const { 使い方: _usage, ...groups } = json;
collect(groups, '');
