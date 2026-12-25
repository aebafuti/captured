import { playSe, playVoice } from '../audio/player';
import { CLEAR_LINES, OPENING_LINES, REACTION, STUN_LINES, VAGUE_LINES, type Line } from '../data/lines';
import { HURRY_RATIO, type SeId } from '../data/sounds';
import { ACTION_NAME, CARD_TEXT, DEBUFF_NAME, MESSAGE, fill, type CardId } from '../data/texts';
import { wait, type Tone, type View } from '../ui/view';
import { Engine, type Prompt, type Resolution, type TurnStart } from './engine';

/** 台詞を見せてからコマンドが出るまでの間 */
const FORECAST_MS = 900;
const RESULT_MS = 1000;

export const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

/** 台詞を表示し、ボイスを鳴らす。言い終わるまで待てる */
function say(view: View, lines: readonly Line[]): Promise<void> {
  const { voice, text } = pick(lines);
  view.say(text);
  return playVoice(voice);
}

function forecastLines({ forecast }: TurnStart): readonly Line[] {
  if (forecast.kind === 'stun') return STUN_LINES;
  return forecast.kind === 'vague'
    ? VAGUE_LINES[forecast.pair]
    : CLEAR_LINES[forecast.action === 'tempt' ? forecast.tempt! : forecast.action];
}

/** プレイヤーの行動の結果を表す見出し */
function commandToast(r: Resolution): { title: string; sub: string; tone: Tone } {
  if (!r.command) return { title: MESSAGE.idle, sub: MESSAGE.timeout, tone: 'bad' };

  if (r.command === 'throw' && r.affinity === 'bad') return { title: MESSAGE.grabbed, sub: '', tone: 'bad' };

  const message = r.success ? MESSAGE.success : MESSAGE.failure;
  const cured = r.cured ? fill(MESSAGE.cured, { デバフ: DEBUFF_NAME[r.cured] }) : '';
  const sub = fill(message, { コマンド: CARD_TEXT[r.command].名前 }) + cured;
  if (r.command === 'advance' && r.action === 'rush' && r.success) return { title: sub, sub: MESSAGE.counter, tone: 'good' };
  if (r.affinity === 'best' && r.success) return { title: MESSAGE.hit, sub, tone: 'good' };
  return { title: sub, sub: '', tone: r.success ? 'plain' : 'bad' };
}

/** プレイヤーの行動の結果を表すSE */
function commandSe({ command, success }: Resolution): SeId {
  if (!command) return 'idle';
  if (!success) return 'failure';
  return command === 'advance' ? 'close' : command;
}

async function choose(view: View, prompt: Prompt): Promise<CardId | null> {
  playSe('command');
  const chosen = await view.choose(prompt, HURRY_RATIO, () => playSe('hurry'));
  if (chosen) playSe('select');
  return chosen;
}

/** 1回のゲーム。捕縛されるまで続け、最後のターン数を返す */
export async function playSession(view: View): Promise<{ turns: number; gaveUp: boolean }> {
  const engine = new Engine();
  view.setStunned(false);
  view.update(engine);
  await view.waitLine(Promise.all([say(view, OPENING_LINES), wait(1600)]));
  /** 反応の台詞。言い終わるか、スキップされるまで、アンドロイドは次の台詞に移らない */
  let reaction = Promise.resolve();
  const finishReaction = () => {
    const speaking = reaction;
    // スキップした台詞を、後でもう一度待たないようにする
    reaction = Promise.resolve();
    return view.waitLine(speaking);
  };

  while (!engine.over) {
    await finishReaction();
    const start = engine.beginTurn();
    view.update(engine);
    view.setStunned(start.forecast.kind === 'stun');
    void say(view, forecastLines(start));
    await wait(FORECAST_MS);

    const chosen = await choose(view, start.prompt);
    if (chosen === 'giveup') return giveUp(view, engine);
    if (chosen === 'resist') throw new Error('選択時に「抵抗する」は選べません');

    const result = engine.resolveCommand(chosen);
    view.update(engine, result.middle);
    playSe(commandSe(result));
    if (result.affinity === 'best' && result.success) playSe('hit');
    if (result.stunned) {
      view.effect('stun');
      reaction = say(view, REACTION.stunned);
    } else if (result.affinity === 'best' && result.success) {
      view.effect('hit');
    }
    if (chosen === 'listen' && result.success) reaction = say(view, REACTION.listened);
    const { title, sub, tone } = commandToast(result);
    await view.toast(title, sub, tone, RESULT_MS);

    if (!result.action) continue;
    const name = ACTION_NAME[result.action === 'tempt' ? result.tempt! : result.action];
    if (result.blocked) {
      playSe('blocked');
      await view.toast(fill(MESSAGE.blocked, { 行動: name }), '', 'good', RESULT_MS);
      continue;
    }
    if (result.resist) await finishReaction();
    view.effect(result.action);
    playSe(result.action === 'approach' || result.action === 'rush' ? 'close' : result.action);

    if (!result.resist) {
      view.update(engine);
      await view.toast(name, result.halved ? MESSAGE.halved : '', 'bad', RESULT_MS);
      continue;
    }

    void say(view, REACTION[result.tempt ?? 'capture']);
    await view.toast(name, result.halved ? MESSAGE.halved : '', 'bad', 700);
    const answer = await choose(view, result.resist);
    if (answer === 'giveup') return giveUp(view, engine);

    const mind = engine.mind;
    const resisted = engine.resolveResist(answer === 'resist');
    view.update(engine);
    if (engine.over) {
      playSe('captured');
      view.effect('capture');
      reaction = say(view, REACTION.captured);
      await view.toast(MESSAGE.captured, answer ? MESSAGE.resistFailed : MESSAGE.timeout, 'bad', 1800);
      await finishReaction();
      break;
    }
    playSe(resisted.success ? 'resisted' : 'resistFailed');
    if (resisted.action === 'capture') {
      view.effect('stun');
      reaction = say(view, REACTION.captureResisted);
    } else {
      if (!resisted.success) view.daze(mind - engine.mind);
      reaction = say(view, resisted.success ? REACTION.temptResisted : REACTION.temptAccepted);
    }
    await view.toast(
      resisted.success ? MESSAGE.resisted : answer ? MESSAGE.resistFailed : MESSAGE.timeout,
      resisted.debuff ? fill(MESSAGE.debuffed, { デバフ: DEBUFF_NAME[resisted.debuff] }) : '',
      resisted.success ? 'good' : 'bad',
      RESULT_MS,
    );
  }
  return { turns: engine.turn, gaveUp: false };
}

async function giveUp(view: View, engine: Engine) {
  engine.giveUp();
  view.update(engine);
  view.effect('capture');
  const reaction = say(view, REACTION.giveup);
  playSe('gaveUp');
  await view.toast(MESSAGE.captured, MESSAGE.gaveUp, 'bad', 1800);
  await view.waitLine(reaction);
  return { turns: engine.turn, gaveUp: true };
}
