// The booth machine: start screen → run → initials → score screen → start screen. No network: the scores stay in this browser.
import { big, escape, sound, store } from './kit.js';
import { mount } from './game.js';
import { addScore, BOOTH, cleanInitials, dayKey, scoresKey } from './booth.js';

const app = document.getElementById('app');
let game = null;
let idle = 0; // The id of the clock that sends an empty machine back to the start screen.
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
  disarm();
  const day = dayKey();
  app.innerHTML = `<div class="screen start">
    <p class="label">Booth run · ${BOOTH.levels} fields · about 2 minutes</p>
    <h1>One Stroke</h1>
    <p class="lede">Plan one line. Let go. A spark runs it and sets off all that it passes.</p>
    <div class="how"><div><b>1</b>Draw through the dots</div><div><b>2</b>Purple rings multiply</div><div><b>3</b>Skulls cut the line</div></div>
    <button class="primary huge" data-go>Play</button>
    <h2>Today's best</h2>
    ${topList(day)}
    <p class="soft small">Every player today gets the same three fields. Watch the player before you.</p>
  </div>`;
  app.querySelector('[data-go]').addEventListener('click', () => { sound.click(); play(); });
}

function play() {
  const day = dayKey();
  app.innerHTML = '<div class="play"></div>';
  const walkedAway = () => start();
  arm(BOOTH.idleSeconds, walkedAway);
  game = mount(app.firstElementChild, {
    day,
    onActivity: () => arm(BOOTH.idleSeconds, walkedAway),
    onDone: (total) => { setTimeout(() => initials(day, total), 700); },
  });
}

function initials(day, total) {
  game?.unmount();
  game = null;
  let name = '';
  // A fan who leaves at this screen keeps the score, under "???".
  arm(BOOTH.idleSeconds, () => save(day, total, '???'));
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
  const type = (letter) => { arm(BOOTH.idleSeconds, () => save(day, total, name || '???')); name = cleanInitials(name + letter); sound.click(); show(); };
  const back = () => { name = name.slice(0, -1); show(); };
  const ok = () => save(day, total, name || '???');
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

function save(day, total, name) {
  disarm();
  const entry = { name, score: total, at: Date.now() };
  const { list, rank } = addScore(store.get(scoresKey(day), []), entry);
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

start();
// A test can read the state of the run.
window.booth = { state: () => game?.state() ?? null, targets: () => game?.targets() ?? [] };
