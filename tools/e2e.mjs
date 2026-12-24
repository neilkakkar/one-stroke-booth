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
process.on('exit', () => server.kill());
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
  let fieldOne = null;
  for (;;) {
    const now = await state();
    if (!now) break;
    if (fieldOne === null && now.level > 1 && now.fields[0] !== undefined) fieldOne = now.fields[0];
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
  return { seconds, fieldOne, text: await game.locator('.result').innerText() };
}

// 1. The start screen, empty.
await game.waitForSelector('[data-go]');
assert.deepEqual(await game.locator('.how div').evaluateAll((cards) => cards.map((card) => card.childNodes[1].textContent.trim())), [
  'Draw one line',
  'Skulls cut the line',
  'Clear gold early: ×2',
]);
const rulePage = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await rulePage.goto(BASE + '/');
await rulePage.waitForSelector('.start');
const ruleLineCounts = await rulePage.locator('.how div').evaluateAll((rules) => rules.map((rule) => {
  const range = document.createRange();
  range.selectNodeContents(rule.childNodes[1]);
  return range.getClientRects().length;
}));
assert.deepEqual(ruleLineCounts, [1, 1, 1], `rules wrap at 1920 x 1080: ${ruleLineCounts}`);
await rulePage.close();
const attractStarted = Date.now();
await shot(game, 'start-empty');
await until(async () => (await state())?.mode === 'replay', 20000);
const attractDelay = (Date.now() - attractStarted) / 1000;
assert.ok(attractDelay > 14.5 && attractDelay < 18, `attract mode started after ${attractDelay} s`);
console.log(`attract mode: started after ${attractDelay.toFixed(1)} s`);
await game.mouse.click(640, 400);
await game.waitForSelector('.start');
await wait(100);
assert.equal(await state(), null, 'a click exits the attract replay');
console.log('attract mode: click returns to start');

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
const saved = await game.evaluate(() => {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return JSON.parse(localStorage.getItem(`booth:scores:${day}`) || '[]')[0];
});
assert.ok(saved.lines?.length && saved.lines.every((line) => line.every((point) => Number.isInteger(point.x) && Number.isInteger(point.y))));
assert.ok(Number.isInteger(saved.spare) && saved.spare >= 0, 'saved spare lines are not a whole number');
console.log(`saved field 1 replay lines: ${saved.lines.length}`);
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
const best = await game.evaluate(() => {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return JSON.parse(localStorage.getItem(`booth:scores:${day}`) || '[]')[0];
});
const fieldOne = { ACE: first.fieldOne, BOB: second.fieldOne }[best.name];
assert.ok(Number.isFinite(fieldOne), `best entry belongs to an unexpected player: ${best.name}`);
await until(async () => (await state())?.mode === 'replay', 20000);
const replayCaption = await game.locator('[data-replay-caption]').innerText();
assert.ok(replayCaption.includes(`Today's best: ${best.name}`), replayCaption);
assert.equal(await game.locator('.replay-prompt').innerText(), 'TOUCH TO PLAY');
const replayFieldOne = replayCaption.match(/Replay of field 1: ([\d,]+) points/);
assert.ok(replayFieldOne, replayCaption);
assert.equal(Number(replayFieldOne[1].replaceAll(',', '')), fieldOne);
console.log(`attract replay: ${best.name} field 1 · ${fieldOne} points`);
await shot(game, 'attract');
await game.mouse.click(640, 400);
await game.waitForSelector('.start');

// 6. Same day, same fields: a fresh page draws the same first field.
const fieldA = await game.evaluate(async () => { document.querySelector('[data-go]').click(); await new Promise((r) => setTimeout(r, 100)); return JSON.stringify(window.booth.targets()); });
await game.reload();
const fieldB = await game.evaluate(async () => { document.querySelector('[data-go]').click(); await new Promise((r) => setTimeout(r, 100)); return JSON.stringify(window.booth.targets()); });
assert.equal(fieldA, fieldB);
console.log('same field after a reload: yes');

const emptyTallContext = await browser.newContext({ viewport: { width: 1080, height: 1920 }, hasTouch: true });
const emptyTallPage = await emptyTallContext.newPage();
await emptyTallPage.goto(BASE + '/');
await emptyTallPage.waitForSelector('.start');
const emptyTallGroup = await emptyTallPage.locator('.start').evaluate((screen) => {
  const visible = [...screen.children].filter((element) => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
  return { height: visible.at(-1).getBoundingClientRect().bottom - visible[0].getBoundingClientRect().top, viewportHeight: innerHeight };
});
assert.ok(emptyTallGroup.height >= emptyTallGroup.viewportHeight * 0.55, `empty tall start group uses ${emptyTallGroup.height}px of ${emptyTallGroup.viewportHeight}px`);
await emptyTallContext.close();

const smallTouchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await smallTouchContext.addInitScript(() => {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const scores = Array.from({ length: 10 }, (_, index) => ({ name: `P${String(index + 1).padStart(2, '0')}`, score: 900 - index, at: Date.now() - index }));
  localStorage.setItem(`booth:scores:${day}`, JSON.stringify(scores));
});
const smallTouchGame = await smallTouchContext.newPage();
await smallTouchGame.goto(BASE + '/');
await smallTouchGame.waitForSelector('.start .board li');
assert.equal(await smallTouchGame.locator('.start .board li').count(), 10);
assert.ok(await smallTouchGame.evaluate(() => document.documentElement.scrollHeight > innerHeight), '390 x 844 start screen with ten scores should be scrollable');
const smallTouchCdp = await smallTouchContext.newCDPSession(smallTouchGame);
let smallTouchId = 1;
async function smallTouchSwipe(from, to) {
  const id = smallTouchId++;
  const dispatch = (type, x, y) => smallTouchCdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ id, x, y, radiusX: 2, radiusY: 2, force: 1 }],
  });
  await dispatch('touchStart', from.x, from.y);
  for (let step = 1; step <= 16; step += 1) {
    const progress = step / 16;
    await dispatch('touchMove', from.x + (to.x - from.x) * progress, from.y + (to.y - from.y) * progress);
    await wait(12);
  }
  await dispatch('touchEnd');
}
const startBox = await smallTouchGame.locator('.start').boundingBox();
await smallTouchSwipe({ x: 195, y: Math.min(800, startBox.y + startBox.height - 20) }, { x: 195, y: 180 });
await until(async () => smallTouchGame.evaluate(() => scrollY > 0), 3000);
console.log('390 x 844 touch swipe: start screen scrolls');
await smallTouchGame.evaluate(() => window.scrollTo(0, 0));
await smallTouchGame.locator('[data-go]').click();
await smallTouchGame.waitForSelector('.game');
const smallCanvas = await smallTouchGame.locator('canvas').boundingBox();
await smallTouchSwipe({ x: smallCanvas.x + smallCanvas.width / 2, y: smallCanvas.y + smallCanvas.height * .85 }, { x: smallCanvas.x + smallCanvas.width / 2, y: smallCanvas.y + smallCanvas.height * .15 });
assert.equal(await smallTouchGame.evaluate(() => scrollY), 0, '390 x 844 touch swipe on canvas scrolled during play');
assert.equal(await smallTouchGame.locator('.game').evaluate((game) => getComputedStyle(game).touchAction), 'none');
console.log('390 x 844 touch swipe: canvas does not scroll during play');
await smallTouchContext.close();

const replayTouchContext = await browser.newContext({ viewport: { width: 1080, height: 1920 }, hasTouch: true });
const replayTouchGame = await replayTouchContext.newPage();
replayTouchGame.on('pageerror', (error) => errors.push(String(error)));
replayTouchGame.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
await replayTouchGame.goto(BASE + '/');
await replayTouchGame.waitForSelector('.start');
const replayPlayBox = await replayTouchGame.locator('[data-go]').boundingBox();
assert.ok(replayPlayBox, 'start screen Play button is visible');
const replayPlayPoint = { x: replayPlayBox.x + replayPlayBox.width / 2, y: replayPlayBox.y + replayPlayBox.height / 2 };
const replayTouchCdp = await replayTouchContext.newCDPSession(replayTouchGame);
let replayTouchId = 1;
async function replayTouchTap() {
  const id = replayTouchId++;
  const point = { id, ...replayPlayPoint, radiusX: 2, radiusY: 2, force: 1 };
  await replayTouchCdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await replayTouchCdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
await until(async () => (await replayTouchGame.evaluate(() => window.booth.state()))?.mode === 'replay', 20000);
await replayTouchTap();
await wait(300);
assert.equal(await replayTouchGame.locator('.start').isVisible(), true, 'the replay-ending touch leaves the start screen shown');
assert.equal(await replayTouchGame.evaluate(() => window.booth.state()), null, 'the touch that ends the attract replay must not start a run');
await replayTouchTap();
await until(async () => (await replayTouchGame.evaluate(() => window.booth.state()))?.mode === 'aim');
console.log('attract mode: replay-ending touch does not start a run; next touch starts');
await replayTouchContext.close();

// 7. A tall touch screen: replay, game, upgrades, initials, and ten leaderboard rows all fit without scrolling.
const touchContext = await browser.newContext({ viewport: { width: 1080, height: 1920 }, hasTouch: true });
await touchContext.addInitScript(() => {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const scores = Array.from({ length: 9 }, (_, index) => ({ name: `P${String(index + 1).padStart(2, '0')}`, score: 900 - index, at: Date.now() - index }));
  localStorage.setItem(`booth:scores:${day}`, JSON.stringify(scores));
});
const touchGame = await touchContext.newPage();
touchGame.on('pageerror', (error) => errors.push(String(error)));
touchGame.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
await touchGame.goto(BASE + '/');
const touchDemo = await touchGame.evaluate(async () => {
  const [{ demoLines }, { dayKey }, { FIELD }] = await Promise.all([import('/src/replay.js'), import('/src/booth.js'), import('/src/logic.js')]);
  const day = dayKey();
  return { day, field: FIELD, lines: demoLines(day) };
});
const touchBonusExpected = touchDemo.lines.length < 3;
if (!touchBonusExpected) console.log(`touch run: spare-line bonus assertions skipped (${touchDemo.day} demo uses all three lines)`);
const touchCdp = await touchContext.newCDPSession(touchGame);
const emitTouch = (type, points = []) => touchCdp.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: points.map(({ id, x, y }) => ({ id, x, y, radiusX: 2, radiusY: 2, force: 1 })),
});
let nextTouchId = 20;
const touchState = () => touchGame.evaluate(() => window.booth.state());
async function assertTallScreen(name) {
  const layout = await touchGame.evaluate(() => {
    const app = document.querySelector('#app');
    const active = app.querySelector('.screen') ?? app.querySelector('.game');
    const rect = active.getBoundingClientRect();
    const canvas = active.querySelector('canvas');
    return {
      viewportHeight: innerHeight,
      documentHeight: document.documentElement.scrollHeight,
      bodyHeight: document.body.scrollHeight,
      scrollY,
      activeHeight: rect.height,
      activeClientHeight: active.clientHeight,
      activeScrollHeight: active.scrollHeight,
      canvasHeight: canvas?.getBoundingClientRect().height ?? 0,
      buttonHeights: [...active.querySelectorAll('button')]
        .filter((button) => button.getClientRects().length > 0)
        .map((button) => button.getBoundingClientRect().height),
      gameTouchAction: active.matches('.game') ? getComputedStyle(active).touchAction : null,
      gameChildTouchActions: [...active.querySelectorAll('*')].map((element) => getComputedStyle(element).touchAction),
      touchAction: getComputedStyle(document.body).touchAction,
      htmlOverscroll: getComputedStyle(document.documentElement).overscrollBehavior,
      userSelect: getComputedStyle(document.body).userSelect,
    };
  });
  assert.ok(layout.documentHeight <= layout.viewportHeight + 1, `${name}: document scrolls (${layout.documentHeight}/${layout.viewportHeight})`);
  assert.ok(layout.bodyHeight <= layout.viewportHeight + 1, `${name}: body scrolls (${layout.bodyHeight}/${layout.viewportHeight})`);
  assert.equal(layout.scrollY, 0, `${name}: page moved vertically`);
  assert.ok(layout.activeHeight >= layout.viewportHeight * 0.95, `${name}: screen only uses ${layout.activeHeight}px of ${layout.viewportHeight}px`);
  assert.ok(layout.activeScrollHeight <= layout.activeClientHeight + 1, `${name}: screen content overflows (${layout.activeScrollHeight}/${layout.activeClientHeight})`);
  if (layout.canvasHeight) assert.ok(layout.canvasHeight >= layout.viewportHeight * 0.7, `${name}: field is only ${layout.canvasHeight}px high`);
  assert.ok(layout.buttonHeights.every((height) => height >= 100), `${name}: a button is below the 100px touch-target minimum`);
  assert.equal(layout.touchAction, 'pan-y', `${name}: body must allow vertical scrolling`);
  assert.equal(layout.htmlOverscroll, 'none', `${name}: html overscroll is not disabled`);
  if (layout.gameTouchAction) assert.equal(layout.gameTouchAction, 'none', `${name}: game touch actions are not disabled`);
  if (layout.gameTouchAction !== null) assert.ok(layout.gameChildTouchActions.every((action) => action === 'none'), `${name}: a game element allows touch gestures`);
  assert.equal(layout.userSelect, 'none', `${name}: page text can be selected`);
  console.log(`touch layout ${name}: ${Math.round(layout.activeHeight)}px high, no scroll`);
}
async function touchTapAt(x, y) {
  const id = nextTouchId++;
  await emitTouch('touchStart', [{ id, x, y }]);
  await emitTouch('touchEnd');
}
async function touchTap(selector) {
  const box = await touchGame.locator(selector).first().boundingBox();
  assert.ok(box, `no touch target: ${selector}`);
  await touchTapAt(box.x + box.width / 2, box.y + box.height / 2);
  await wait(80);
}
async function touchTargets() {
  const points = await touchGame.evaluate(() => window.booth.targets());
  const box = await touchGame.locator('canvas').boundingBox();
  return points.map((point) => ({ x: box.x + point.x * box.width, y: box.y + point.y * box.height }));
}
async function touchLine(points) {
  const id = nextTouchId++;
  const [first, ...rest] = points;
  await emitTouch('touchStart', [{ id, ...first }]);
  let previous = first;
  for (const point of rest) {
    for (let step = 1; step <= 8; step += 1) {
      const share = step / 8;
      await emitTouch('touchMove', [{ id, x: previous.x + (point.x - previous.x) * share, y: previous.y + (point.y - previous.y) * share }]);
    }
    previous = point;
  }
  await emitTouch('touchEnd');
}
async function touchDemoLine(points) {
  const box = await touchGame.locator('canvas').boundingBox();
  await touchLine(points.map((point) => ({ x: box.x + point.x / touchDemo.field.w * box.width, y: box.y + point.y / touchDemo.field.h * box.height })));
}

await until(async () => (await touchState())?.mode === 'replay', 20000);
await assertTallScreen('replay');
await touchTapAt(540, 960);
await touchGame.waitForSelector('.start');
await assertTallScreen('start with nine scores');
assert.equal(await touchGame.locator('.start .board li').count(), 9);
await touchTap('[data-go]');
await assertTallScreen('game aim');

// A secondary contact may not bend the first finger's line, and cancelling the owner discards that line.
const targets = await touchTargets();
const ownerId = nextTouchId++;
const secondId = nextTouchId++;
await emitTouch('touchStart', [{ id: ownerId, ...targets[0] }]);
await emitTouch('touchMove', [{ id: ownerId, ...targets[1] }]);
const ownedPath = (await touchState()).path;
assert.ok(ownedPath.length > 1, 'first touch did not draw a line');
await emitTouch('touchStart', [{ id: secondId, ...(targets[2] ?? targets[0]) }]);
await emitTouch('touchMove', [{ id: secondId, x: targets[0].x, y: targets.at(-1).y }]);
assert.deepEqual((await touchState()).path, ownedPath, 'second finger changed the active line');
await emitTouch('touchEnd', [{ id: secondId, x: targets[0].x, y: targets.at(-1).y }]);
assert.deepEqual((await touchState()).path, ownedPath, 'lifting the second finger changed the active line');
await emitTouch('touchCancel');
assert.deepEqual((await touchState()).path, [], 'pointercancel kept the cancelled line');
assert.equal((await touchState()).mode, 'aim');

const checkedGameModes = new Set(['aim']);
let lastGameMode = 'aim';
const touchRunStarted = Date.now();
let touchGoldTargets = false;
let touchBonus = false;
let touchBonusShop = false;
let lastFieldOneScore = 0;
const touchHintAimFields = new Set();
const touchGoldHintFields = new Set();
const isGoldHint = (hint) => /^\d+ gold left\. Finish with a line to spare: field ×2$/.test(hint);
for (;;) {
  const now = await touchState();
  if (!now) break;
  if (now.level === 1 && now.mode !== 'bonus') lastFieldOneScore = now.fields[0] ?? 0;
  if (now.mode !== lastGameMode) {
    lastGameMode = now.mode;
    if (!checkedGameModes.has(now.mode)) { await assertTallScreen(`game ${now.mode}`); checkedGameModes.add(now.mode); }
  }
  if (now.mode === 'bonus' && now.level === 1) {
    if (touchBonusExpected) {
      assert.ok(touchGoldTargets, 'window.booth.targets() did not provide the field gold');
      assert.ok(lastFieldOneScore > 0, 'field 1 had no points before its bonus');
      assert.equal(now.fields[0], lastFieldOneScore * 2, 'field 1 score did not double during the bonus');
      assert.equal(await touchGame.locator('[data-hint]').innerText(), '', 'hint was not empty during the bonus');
    }
    touchBonus = true;
  }
  if (touchBonus && now.mode === 'shop') touchBonusShop = true;
  if (now.mode === 'shop' || now.mode === 'done') assert.equal(await touchGame.locator('[data-hint]').innerText(), '', `hint was not empty in ${now.mode}`);
  if (now.mode === 'aim') {
    touchHintAimFields.add(now.level);
    const hint = await touchGame.locator('[data-hint]').innerText();
    if (now.linesUsed === 0) assert.equal(isGoldHint(hint), false, `field ${now.level} showed the gold hint before its first line`);
    if (now.linesUsed > 0 && now.strokesLeft >= 2 && now.goldLeft > 0) {
      assert.equal(hint, `${now.goldLeft} gold left. Finish with a line to spare: field ×2`, `field ${now.level} gold hint did not match the live gold count`);
      touchGoldHintFields.add(now.level);
    }
    if (now.strokesLeft === 1) assert.equal(isGoldHint(hint), false, `field ${now.level} showed the gold hint with one line left`);
    const points = await touchTargets();
    if (now.level === 1 && !touchGoldTargets) { assert.ok(points.length >= 5, 'window.booth.targets() did not provide the field gold'); touchGoldTargets = true; }
    if (now.level === 1) await touchDemoLine(touchDemo.lines.shift());
    else if (now.level === 2 && now.linesUsed === 0) await touchDemoLine([{ x: 25, y: 0.5 }, { x: 0.5, y: 0.5 }]);
    else await touchLine(points);
  } else if (now.mode === 'shop') await touchTap('[data-up]');
  else if (now.mode === 'done') break;
  if (Date.now() - touchRunStarted > 180000) throw new Error('touch run took longer than 180 seconds');
  await wait(60);
}
assert.deepEqual([...touchHintAimFields].sort((a, b) => a - b), [1, 2, 3], 'touch run did not check aim hints in all three fields');
const goldHintFields = [...touchGoldHintFields].sort((a, b) => a - b);
console.log(`touch gold hint: seen in fields ${goldHintFields.join(', ')}`);
assert.ok(touchGoldHintFields.has(2) || touchGoldHintFields.has(3), 'touch run never showed the gold hint in field 2 or 3');
if (touchBonusExpected) {
  assert.ok(touchBonus, 'the touch run never showed the spare-line bonus');
  assert.ok(touchBonusShop, 'the touch run did not continue to the upgrade after the bonus');
}
await touchGame.waitForSelector('.initials', { timeout: 30000 });
await assertTallScreen('initials');
for (const letter of 'TOU') await touchTap(`[data-key="${letter}"]`);
await touchTap('[data-ok]');
await touchGame.waitForSelector('.result');
await assertTallScreen('result with ten scores');
assert.equal(await touchGame.locator('.result .board li').count(), 10);
console.log(`touch-only full run and initials saved in ${((Date.now() - touchRunStarted) / 1000).toFixed(1)} s`);
await touchTap('[data-next]');
await touchGame.waitForSelector('.start');
await assertTallScreen('start with ten scores');
assert.equal(await touchGame.locator('.start .board li').count(), 10);
await touchContext.close();

assert.deepEqual(errors, []);
console.log('no page errors');
await browser.close();
server.kill();
