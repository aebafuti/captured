import { VOICES } from '../data/lines';
import { BGM, SE, VOICE_VOLUME, type SeId } from '../data/sounds';

const AUDIO = `${import.meta.env.BASE_URL}assets/audio/`;
const context = new AudioContext();
/** すべての音が通る音量。サウンドのON/OFFに使う */
const master = new GainNode(context);
master.connect(context.destination);

/** 消している間も再生は続くので、ONに戻すと途中から聞こえる */
export function setSoundOn(on: boolean): void {
  master.gain.value = on ? 1 : 0;
}

async function read(path: string): Promise<AudioBuffer> {
  const response = await fetch(`${AUDIO}${path}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

/** 読み込めない音は鳴らさず、ゲームは続ける */
async function load(folder: 'bgm' | 'se', name: string): Promise<AudioBuffer | null> {
  if (!name) return null;
  const file = /\.(ogg|mp3|wav|m4a)$/i.test(name) ? name : `${name}.ogg`;
  try {
    return await read(`${folder}/${encodeURIComponent(file)}`);
  } catch (error) {
    console.warn(`音声を読み込めません：public/assets/audio/${folder}/${file}`, error);
    return null;
  }
}

const bgm = load('bgm', BGM.ファイル);
const buffers = new Map<SeId, AudioBuffer>();
for (const id of Object.keys(SE) as SeId[]) {
  void load('se', SE[id].ファイル).then((buffer) => buffer && buffers.set(id, buffer));
}

const voices = new Map<string, AudioBuffer>();
void Promise.all([...VOICES].map(async (id) => {
  try {
    voices.set(id, await read(`voice/${id}.ogg`));
  } catch {
    return id;
  }
})).then((results) => {
  const missing = results.filter((id) => id !== undefined);
  if (missing.length > 0) console.warn(`ボイスのない台詞（${missing.length}件）：${missing.join('、')}`);
});

function play(buffer: AudioBuffer, volume: number, loop: boolean): AudioBufferSourceNode {
  const source = new AudioBufferSourceNode(context, { buffer, loop });
  source.connect(new GainNode(context, { gain: volume })).connect(master);
  source.start();
  return source;
}

export function playSe(id: SeId): void {
  const buffer = buffers.get(id);
  if (buffer) play(buffer, SE[id].音量, false);
}

let speaking: AudioBufferSourceNode | null = null;

/** ボイスを鳴らし、言い終わる頃まで待つ。前のボイスは止める。音声がなければ、すぐに終わる */
export async function playVoice(id: string): Promise<void> {
  speaking?.stop();
  speaking = null;
  const buffer = voices.get(id);
  if (!buffer) return;
  speaking = play(buffer, VOICE_VOLUME, false);
  // 音が出せない環境でもゲームが止まらないように、再生の終了ではなく長さで待つ
  await new Promise((resolve) => setTimeout(resolve, buffer.duration * 1000));
}

/** 音を出せる状態にしてBGMを流し始める。ブラウザの制限により、最初のクリックの後に1度だけ呼ぶ */
export function startAudio(): void {
  void context.resume();
  void bgm.then((buffer) => buffer && play(buffer, BGM.音量, true));
  // 画面が裏に回っている間は音を止める
  document.addEventListener('visibilitychange', () => {
    void (document.hidden ? context.suspend() : context.resume());
  });
}
