// The leaderboard for a second monitor. It reads the scores that the game writes in the same browser, so it needs no network.
import { big, escape, store } from './kit.js';
import { BOOTH, dayKey, scoresKey } from './booth.js';

const app = document.getElementById('app');
let shown = '';

function draw() {
  const day = dayKey();
  const list = store.get(scoresKey(day), []);
  const top = list.slice(0, BOOTH.boardSize);
  const newest = list.reduce((latest, entry) => (!latest || entry.at > latest.at ? entry : latest), null);
  const html = `<div class="screen wall">
    <p class="label">One Stroke · ${escape(day)}</p>
    <h1>Today's best</h1>
    ${top.length ? `<ol class="board big">${top.map((entry, index) => `<li class="${entry === newest ? 'me' : ''}"><span class="rank">${index + 1}</span><span class="who">${escape(entry.name)}</span><span class="pts">${big(entry.score)}</span></li>`).join('')}</ol>` : '<p class="lede">No score yet today. Be the first.</p>'}
    <p class="soft">${list.length} ${list.length === 1 ? 'run' : 'runs'} today${newest ? ` · last: ${escape(newest.name)}, ${big(newest.score)}` : ''}</p>
    <details class="staff"><summary>Staff</summary><button data-clear>Clear today's scores</button></details>
  </div>`;
  if (html === shown) return;
  shown = html;
  app.innerHTML = html;
  app.querySelector('[data-clear]').addEventListener('click', () => {
    if (!confirm(`Delete all ${list.length} scores of ${day}? This cannot be undone.`)) return;
    store.set(scoresKey(day), []);
    draw();
  });
}

// Another window of the same browser saved a score: the "storage" event fires here at once.
window.addEventListener('storage', draw);
// At midnight the day changes, so the board also checks each 30 seconds.
setInterval(draw, 30000);
draw();
