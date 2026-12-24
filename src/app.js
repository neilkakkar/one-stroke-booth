// The booth machine: start screen → run → initials → score screen → start screen. No network: the scores stay in this browser.
import { big, escape, sound, store } from './kit.js';
import { mount } from './game.js';
import { addScore, BOOTH, cleanInitials, dayKey, scoresKey } from './booth.js';
import { baseStats } from './logic.js';
import { demoLines, replayLines } from './replay.js';

const app = document.getElementById('app');
let game = null;
let idle = 0; // The id of the clock that sends an empty machine back to the start screen.
let rollover = 0;
let suppressReplayClick = false;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function arm(seconds, then) {
  clearTimeout(idle);
  idle = setTimeout(then, seconds * 1000);
}
const disarm = () => clearTimeout(idle);

function topList(day, highlight) {
  const list = store.get(scoresKey(day), []).slice(0, BOOTH.boardSize);
  if (!list.length) return '<p class="soft">No score yet today. Be the first.</p>';
  return `<ol class="board">${list.map((entry, index) => `<li class="${entry.at === highlight ? 'me' : ''}"><span class="rank">${index + 1}</span><span class="who">${escape(entry.name)}</span><span class="pts">${big(entry.score)}</span></li>`).join('')}</ol>`;
}

function start() {
  game?.unmount();
  game = null;
  clearTimeout(rollover);
  rollover = 0;
  disarm();
  const day = dayKey();
  app.innerHTML = `<div class="screen start">
    <p class="label">Booth run · ${BOOTH.levels} fields · about 2 minutes</p>
    <h1>One Stroke</h1>
    <p class="lede">Plan one line. Let go. A spark runs it and sets off all that it passes.</p>
    <div class="how"><div><b>1</b>Draw by finger or mouse</div><div><b>2</b>Skulls cut the line</div><div><b>3</b>Clear gold early: ×2</div></div>
    <button class="primary huge" data-go>Play</button>
    <h2>Today's best</h2>
    ${topList(day)}
    <p class="soft small">Every player today gets the same three fields. Watch the player before you.</p>
  </div>`;
  app.querySelector('[data-go]').addEventListener('click', () => { sound.click(); play(); });
  arm(BOOTH.attractSeconds, attract);
}

function attract() {
  if (!app.querySelector('.start') && !app.querySelector('.replay')) return;
  disarm();
  game?.unmount();
  game = null;
  clearTimeout(rollover);
  const day = dayKey();
  const best = store.get(scoresKey(day), [])[0];
  const savedLines = Array.isArray(best?.lines) && best.lines.length ? best.lines : null;
  const lines = savedLines ?? demoLines(day);
  const spare = savedLines ? best.spare ?? 0 : Math.max(0, baseStats().strokes - lines.length);
  const replay = savedLines
    ? { name: best.name, score: best.score, lines, spare }
    : { name: 'DEMO', score: replayLines(day, lines, spare).total, lines, spare, demo: true };
  app.innerHTML = '<div class="play"></div>';
  game = mount(app.firstElementChild, { day, replay, onDone: () => {} });
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 50);
  rollover = setTimeout(() => { if (app.querySelector('.replay') && dayKey() !== day) attract(); }, midnight.getTime() - Date.now());
}

function play() {
  disarm();
  const day = dayKey();
  app.innerHTML = '<div class="play"></div>';
  const walkedAway = () => start();
  arm(BOOTH.idleSeconds, walkedAway);
  game = mount(app.firstElementChild, {
    day,
    onActivity: () => arm(BOOTH.idleSeconds, walkedAway),
    onDone: (total, detail) => { setTimeout(() => initials(day, total, detail.lines[0], detail.spare), 700); },
  });
}

function initials(day, total, lines, spare) {
  game?.unmount();
  game = null;
  let name = '';
  // A fan who leaves at this screen keeps the score, under "???".
  arm(BOOTH.idleSeconds, () => save(day, total, '???', lines, spare));
  app.innerHTML = `<div class="screen initials">
    <p class="label">Your score</p>
    <p class="final">${big(total)}</p>
    <h2>Your initials</h2>
    <div class="slots" data-slots></div>
    <div class="keys">${[...LETTERS].map((letter) => `<button data-key="${letter}">${letter}</button>`).join('')}<button class="wide" data-back>Delete</button></div>
    <button class="primary huge" data-ok>Save</button>
  </div>`;
  const slots = app.querySelector('[data-slots]');
  const show = () => { slots.innerHTML = [0, 1, 2].map((index) => `<span class="${index === name.length ? 'next' : ''}">${name[index] ?? ''}</span>`).join(''); };
  const type = (letter) => { arm(BOOTH.idleSeconds, () => save(day, total, name || '???', lines, spare)); name = cleanInitials(name + letter); sound.click(); show(); };
  const back = () => { name = name.slice(0, -1); show(); };
  const ok = () => save(day, total, name || '???', lines, spare);
  app.querySelectorAll('[data-key]').forEach((button) => button.addEventListener('click', () => type(button.dataset.key)));
  app.querySelector('[data-back]').addEventListener('click', back);
  app.querySelector('[data-ok]').addEventListener('click', ok);
  keys = (event) => {
    if (/^[a-z]$/i.test(event.key)) type(event.key);
    else if (event.key === 'Backspace') back();
    else if (event.key === 'Enter') ok();
  };
  show();
}

// The keyboard works on the initials screen only. One listener, swapped by the screen.
let keys = null;
window.addEventListener('keydown', (event) => { if (app.querySelector('.initials')) keys?.(event); });

function save(day, total, name, lines, spare) {
  disarm();
  const entry = { name, score: total, at: Date.now(), lines, spare: Math.max(0, Math.floor(spare ?? 0)) };
  const { list: ordered, rank } = addScore(store.get(scoresKey(day), []), entry);
  const list = ordered.map((score, index) => {
    if (index === 0) return score;
    const withoutLines = { ...score };
    delete withoutLines.lines;
    delete withoutLines.spare;
    return withoutLines;
  });
  store.set(scoresKey(day), list);
  app.innerHTML = `<div class="screen result">
    <p class="label">${escape(name)} · ${big(total)} points</p>
    <h1>${rank === 1 ? 'Top of the day' : `Number ${rank} today`}</h1>
    <p class="lede">${rank === 1 ? 'Everybody after you plays the same fields. Watch them try.' : `${big(list[0].score - total)} points behind ${escape(list[0].name)}.`}</p>
    ${topList(day, entry.at)}
    <button class="primary huge" data-next>Next player</button>
  </div>`;
  app.querySelector('[data-next]').addEventListener('click', start);
  arm(BOOTH.scoreSeconds, start);
}

document.addEventListener('click', (event) => {
  if (!suppressReplayClick) return;
  suppressReplayClick = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
document.addEventListener('pointerdown', (event) => {
  suppressReplayClick = false;
  if (app.querySelector('.replay')) {
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressReplayClick = event.pointerType !== 'mouse';
    start();
  } else if (app.querySelector('.start')) arm(BOOTH.attractSeconds, attract);
}, true);
document.addEventListener('keydown', (event) => {
  suppressReplayClick = false;
  if (app.querySelector('.replay')) {
    event.preventDefault();
    event.stopImmediatePropagation();
    start();
  } else if (app.querySelector('.start')) arm(BOOTH.attractSeconds, attract);
}, true);
document.addEventListener('contextmenu', (event) => { if (document.body.classList.contains('game-page')) event.preventDefault(); });

start();
// A test can read the state of the run.
window.booth = { state: () => game?.state() ?? null, targets: () => game?.targets() ?? [] };
