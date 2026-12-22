// Plays the booth like fans do, in a real browser, and checks the booth rules. Also saves the pictures for the entry.
// Run: node tools/e2e.mjs   (needs Playwright; set PLAYWRIGHT to its folder if it is not installed here)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const PORT = 8899;
const BASE = `http://localhost:${PORT}`;
const OUT = new URL('../media/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const root = new URL('..', import.meta.url).pathname;

const server = spawn(process.execPath, ['tools/serve.mjs', String(PORT)], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const errors = [];
const open = async (path) => {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(BASE + path);
  return page;
};
const game = await open('/');
const board = await open('/board.html');
const state = () => game.evaluate(() => window.booth.state());
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, ms = 20000) {
  const started = Date.now();
  for (;;) { const value = await check(); if (value) return value; if (Date.now() - started > ms) throw new Error(`timed out: ${check}`); await wait(50); }
}
// Waits for the fade-in of a panel or a row (0.4 s at most) before the picture.
const shot = async (page, name) => { await wait(500); await page.screenshot({ path: `${OUT}${name}.png` }); };

// A line through the gold of the field, as a careful fan draws it: nearest gold next, with real mouse moves.
async function drawGoodLine() {
  const points = await game.evaluate(() => window.booth.targets());
  const box = await game.locator('canvas').boundingBox();
  const at = (point) => [box.x + point.x * box.width, box.y + point.y * box.height];
  await game.mouse.move(...at(points[0]));
  await game.mouse.down();
  for (const point of points.slice(1)) await game.mouse.move(...at(point), { steps: 10 });
  await game.mouse.up();
}

async function playRun({ initials, pick = 0, pictures = false }) {
  const started = Date.now();
  await game.click('[data-go]');
  let pictured = new Set();
  for (;;) {
    const now = await state();
    if (!now) break;
    if (now.mode === 'aim') {
      await drawGoodLine();
      if (pictures && !pictured.has(`run${now.level}`)) { pictured.add(`run${now.level}`); await wait(650); await shot(game, `play-field-${now.level}`); }
    } else if (now.mode === 'shop') {
      if (pictures && !pictured.has('shop')) { pictured.add('shop'); await shot(game, 'upgrade'); }
      const cards = game.locator('[data-up]');
      if (await cards.count()) await cards.nth(pick).click();
    } else if (now.mode === 'done') break;
    await wait(80);
  }
  await game.waitForSelector('.initials');
  const seconds = (Date.now() - started) / 1000;
  if (pictures) await shot(game, 'initials');
  for (const letter of initials) await game.keyboard.press(letter);
  await game.keyboard.press('Enter');
  await game.waitForSelector('.result');
  return { seconds, text: await game.locator('.result').innerText() };
}

// 1. The start screen, empty.
await game.waitForSelector('[data-go]');
await shot(game, 'start-empty');

// 2. The aim clock: no touch for 12 s loses the line, by the wall clock.
await game.click('[data-go]');
const t0 = Date.now();
await until(async () => (await state()).strokesLeft === 2, 15000);
const clock = (Date.now() - t0) / 1000;
assert.ok(clock > 11.5 && clock < 13, `aim clock ${clock} s`);
console.log(`aim clock: ${clock.toFixed(1)} s`);

// 3. The idle reset: a fan who walks away. The run ends and the start screen comes back, with no score saved.
await game.waitForSelector('.start', { timeout: 30000 });
console.log(`walked away: back to the start screen ${((Date.now() - t0) / 1000).toFixed(1)} s after the last touch`);
assert.equal(await game.evaluate(() => window.booth.state()), null);

// 4. Two full runs. The second fan takes other upgrades. The board in the other tab updates with no reload.
const first = await playRun({ initials: 'ACE', pictures: true });
console.log(`run 1: ${first.seconds.toFixed(0)} s · ${first.text.split('\n')[0]}`);
assert.ok(first.seconds < 180, `run took ${first.seconds} s`);
await shot(game, 'result-first');
await game.click('[data-next]');
const second = await playRun({ initials: 'BOB', pick: 2 });
console.log(`run 2: ${second.seconds.toFixed(0)} s · ${second.text.split('\n')[0]}`);
await shot(game, 'result-second');
const rows = await until(async () => { const list = await board.locator('.board li').allInnerTexts(); return list.length === 2 && list; }, 5000);
console.log(`board: ${rows.map((row) => row.replace(/\s+/g, ' ')).join(' | ')}`);
await shot(board, 'board');

// 5. The score screen goes back to the start screen by itself after 20 s, and the start screen shows today's best.
const t2 = Date.now();
await game.waitForSelector('.start', { timeout: 25000 });
const back = (Date.now() - t2) / 1000;
assert.ok(back > 16 && back < 22, `score screen held ${back} s`);
console.log(`score screen: back to start after ${back.toFixed(1)} s`);
await shot(game, 'start-board');

// 6. Same day, same fields: a fresh page draws the same first field.
const fieldA = await game.evaluate(async () => { document.querySelector('[data-go]').click(); await new Promise((r) => setTimeout(r, 100)); return JSON.stringify(window.booth.targets()); });
await game.reload();
const fieldB = await game.evaluate(async () => { document.querySelector('[data-go]').click(); await new Promise((r) => setTimeout(r, 100)); return JSON.stringify(window.booth.targets()); });
assert.equal(fieldA, fieldB);
console.log('same field after a reload: yes');

assert.deepEqual(errors, []);
console.log('no page errors');
await browser.close();
server.kill();
