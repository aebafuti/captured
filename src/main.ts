import './styles/main.css';
import { playSe, playVoice, setSoundOn, startAudio } from './audio/player';
import { resultLines } from './data/lines';
import { RESULT, TITLE, escapeHtml, fill, lineHtml } from './data/texts';
import { pick, playSession } from './game/session';
import { View, icon } from './ui/view';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app が見つかりません');

const view = new View(app);
view.onSoundToggle(setSoundOn);

/** タイトルや結果の画面を出す */
function showScreen(kind: 'title' | 'result', html: string): Promise<void> {
  const closed = view.showOverlay(kind, `${html}
    <button type="button" class="panel help-open">${escapeHtml(TITLE.ヘルプのボタン)}</button>`);
  const help = app!.querySelector<HTMLButtonElement>('.help-open')!;
  help.addEventListener('click', () => view.openHelp(help));
  return closed;
}

const titleClosed = showScreen('title', `
  <h1>${escapeHtml(TITLE.題名)}</h1>
  <ol>${TITLE.説明.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ol>
  <button type="button" class="panel">${escapeHtml(TITLE.ボタン)}</button>
  <button type="button" class="panel credits-open">${escapeHtml(TITLE.クレジットのボタン)}</button>
`);
const credits = app.querySelector<HTMLButtonElement>('.credits-open')!;
credits.addEventListener('click', () => view.openCredits(credits));
await titleClosed;
startAudio();
playSe('start');

for (;;) {
  const { turns, gaveUp } = await playSession(view);
  const heading = gaveUp ? RESULT['見出し（諦めた）'] : RESULT['見出し（捕縛）'];
  const { voice, text } = pick(resultLines(turns, gaveUp));
  const line = fill(text, { ターン: turns });
  void playVoice(voice);
  await showScreen('result', `
    <h2>${escapeHtml(heading)}</h2>
    <p>${escapeHtml(RESULT.生存ターン)}</p>
    <strong>${turns}</strong>
    <blockquote class="panel"><img src="${icon('voice')}" alt=""><span>${lineHtml(line)}</span></blockquote>
    <button type="button" class="panel">${escapeHtml(RESULT.ボタン)}</button>
  `);
  playSe('start');
}
