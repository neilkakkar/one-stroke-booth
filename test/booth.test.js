import assert from 'node:assert/strict';
import { test } from 'node:test';
import { big, rng } from '../src/kit.js';
import { baseStats, FIELD, forks, makeLevel, pathLength, quota, resolve, spareLineBonus, trimPath, UPGRADES } from '../src/logic.js';
import { addScore, BOOTH, cleanInitials, dayKey, hash, levelRand, offersFor } from '../src/booth.js';
import { demoLines, replayLines } from '../src/replay.js';

const item = (id, kind, x, y, r = 5, value = 1) => ({ id, kind, x, y, r, value, alive: true });
const line = (...points) => points.map(([x, y]) => ({ x, y }));

test('kit: large numbers are short, and a seed repeats', () => {
  assert.deepEqual([big(950), big(12345), big(1234567), big(2.5e9)], ['950', '12,345', '1.23M', '2.50B']);
  const a = rng(5); const b = rng(5);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test('one stroke: a level has all its parts inside the field, and level 1 has no skull', () => {
  for (let level = 1; level <= 8; level += 1) {
    const items = makeLevel(level, rng(level * 31));
    assert.ok(items.every((entry) => entry.x > 0 && entry.x < FIELD.w && entry.y > 0 && entry.y < FIELD.h));
    assert.ok(items.filter((entry) => entry.kind === 'orb').length >= 20);
    assert.equal(items.some((entry) => entry.kind === 'skull'), level > 1);
    assert.ok(quota(level + 1) > quota(level));
  }
});

test('one stroke: the ink cuts the line, and the spark takes what is in reach', () => {
  const path = trimPath(line([0, 100], [300, 100]), 100);
  assert.equal(Math.round(pathLength(path)), 100);
  const items = [item(0, 'orb', 50, 100), item(1, 'orb', 90, 110), item(2, 'orb', 90, 160), item(3, 'gold', 250, 100, 9, 5)];
  const result = resolve(items, path, baseStats());
  assert.equal(result.total, 2);
  assert.deepEqual(items.map((entry) => entry.alive), [false, false, true, true]);
});

test('one stroke: a ring multiplies what comes after it, not before', () => {
  const stats = baseStats();
  const items = [item(0, 'orb', 20, 100), item(1, 'mult', 60, 100, 11, 0), item(2, 'gold', 120, 100, 9, 5)];
  const result = resolve(items, line([0, 100], [200, 100]), stats);
  assert.equal(result.total, 1 + 5 * 2);
  assert.equal(result.mult, 2);
});

test('one stroke: a skull ends the line, a shield blocks one skull, and a bomb destroys skulls', () => {
  const field = () => [item(0, 'orb', 20, 100), item(1, 'skull', 60, 100, 9, 0), item(2, 'orb', 120, 100)];
  const path = line([0, 100], [200, 100]);
  const cut = resolve(field(), path, baseStats());
  assert.deepEqual([cut.total, cut.stopped !== null, cut.events.at(-1).type], [1, true, 'skull']);
  const shielded = resolve(field(), path, { ...baseStats(), shield: 1 });
  assert.deepEqual([shielded.total, shielded.stopped], [2, null]);
  const bombed = resolve([item(0, 'bomb', 30, 100, 8, 0), item(1, 'skull', 60, 100, 9, 0), item(2, 'orb', 62, 120), item(3, 'orb', 150, 100)], path, baseStats());
  assert.deepEqual([bombed.total, bombed.stopped, bombed.events.map((event) => event.type).join()], [2, null, 'boom,crush,collect,collect']);
});

test('one stroke: spare lines double a cleared field once, even with dots left', () => {
  const items = [item(0, 'gold', 20, 100), item(1, 'orb', 80, 100)];
  items[0].alive = false;
  assert.equal(spareLineBonus(items, 1, 25), 25);
  assert.equal(spareLineBonus(items, 2, 25), 25);
  assert.equal(spareLineBonus(items, 0, 25), 0);
  items[0].alive = true;
  assert.equal(spareLineBonus(items, 2, 25), 0);
});

test('one stroke: a Fourth Line upgrade can leave a spare line', () => {
  const stats = baseStats();
  UPGRADES.find((upgrade) => upgrade.id === 'stroke').apply(stats);
  const gold = item(0, 'gold', 20, 100);
  gold.alive = false;
  assert.equal(spareLineBonus([gold], stats.strokes - 3, 40), 40);
});

test('one stroke: the fork adds three short lines, and each upgrade changes a number', () => {
  assert.equal(forks(line([0, 0], [100, 0]), baseStats()).length, 0);
  const branches = forks(line([0, 0], [100, 0]), { ...baseStats(), fork: 1 });
  assert.deepEqual(branches.map((branch) => Math.round(branch[1].x)), [153, 160, 153]);
  for (const upgrade of UPGRADES) { const stats = baseStats(); upgrade.apply(stats); assert.notDeepEqual(stats, baseStats(), upgrade.id); }
});


test('booth: one day gives the same fields and offers to every player; another day gives others', () => {
  const day = '2026-12-08';
  const a = makeLevel(2, levelRand(day, 2)).map((entry) => [entry.kind, Math.round(entry.x), Math.round(entry.y)]);
  const b = makeLevel(2, levelRand(day, 2)).map((entry) => [entry.kind, Math.round(entry.x), Math.round(entry.y)]);
  const c = makeLevel(2, levelRand('2026-12-09', 2)).map((entry) => [entry.kind, Math.round(entry.x), Math.round(entry.y)]);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.deepEqual(offersFor(day, 1, []).map((up) => up.id), offersFor(day, 1, []).map((up) => up.id));
  assert.equal(offersFor(day, 1, []).length, 3);
  assert.notEqual(hash('a'), hash('b'));
});

test('booth: replaying a saved field line gives its original points', () => {
  const day = '2026-12-08';
  const gold = makeLevel(1, levelRand(day, 1)).find((entry) => entry.kind === 'gold');
  const path = [{ x: Math.round(gold.x - 20), y: Math.round(gold.y) }, { x: Math.round(gold.x + 20), y: Math.round(gold.y) }];
  const expected = resolve(makeLevel(1, levelRand(day, 1)), path, baseStats()).total;
  const replay = replayLines(day, [path]);
  assert.ok(expected > 0);
  assert.equal(replay.lines[0].result.total, expected);
  assert.equal(replay.total, expected);
});

test('booth: replay includes a spare-line bonus and old entries get no bonus', () => {
  const day = '2026-12-08';
  const lines = demoLines(day);
  const regular = replayLines(day, lines);
  const spare = baseStats().strokes - lines.length;
  const expectedBonus = spareLineBonus(regular.items, spare, regular.total);
  const replay = replayLines(day, lines, spare);
  assert.equal(replay.bonus, expectedBonus);
  assert.equal(replay.total, regular.total + expectedBonus);
  assert.equal(replayLines(day, lines).total, regular.total);
  assert.equal(replayLines(day, lines).bonus, 0);
});

test('booth: three saved lines replay in order on one field, removing dots between lines', () => {
  const day = '2026-12-08';
  const paths = [line([20, 100], [340, 100]), line([20, 260], [340, 260]), line([20, 420], [340, 420])];
  const realItems = makeLevel(1, levelRand(day, 1));
  const realPoints = paths.map((path) => resolve(realItems, path, baseStats()).total);
  const replay = replayLines(day, paths);
  assert.deepEqual(replay.lines.map(({ result }) => result.total), realPoints);
  assert.equal(replay.total, realPoints.reduce((sum, points) => sum + points, 0));
  assert.deepEqual(replay.items.map(({ alive }) => alive), realItems.map(({ alive }) => alive));
});

test('booth: each deterministic daily demo scores at least 15 points within the ink limit', () => {
  for (let index = 0; index < 60; index += 1) {
    const date = new Date(2026, 0, 1 + index);
    const day = dayKey(date);
    const lines = demoLines(day);
    assert.deepEqual(lines, demoLines(day));
    assert.ok(lines.length <= baseStats().strokes);
    assert.ok(lines.every((path) => pathLength(path) <= baseStats().ink));
    const spare = baseStats().strokes - lines.length;
    const replay = replayLines(day, lines, spare);
    const items = makeLevel(1, levelRand(day, 1));
    let lastGold = -1;
    lines.forEach((path, lineIndex) => { resolve(items, path, baseStats()); if (!items.some((entry) => entry.alive && entry.kind === 'gold')) lastGold = lineIndex; });
    assert.equal(lastGold, lines.length - 1, `${day} demo had a line after its last gold`);
    assert.equal(replay.items.some((entry) => entry.alive && entry.kind === 'gold'), false, `${day} demo left gold behind`);
    assert.ok(replay.total >= 15, `${day} demo scored below 15`);
  }
});

test('booth: an upgrade that can be taken once is not offered again', () => {
  for (let index = 0; index < 50; index += 1) {
    const offers = offersFor(`2026-12-${index}`, 2, ['stroke']);
    assert.ok(offers.every((up) => up.id !== 'stroke'));
  }
});

test('booth: the day changes at local midnight', () => {
  assert.equal(dayKey(new Date(2026, 11, 8, 23, 59)), '2026-12-08');
  assert.equal(dayKey(new Date(2026, 11, 9, 0, 1)), '2026-12-09');
  assert.equal(dayKey(new Date(2027, 0, 1, 12)), '2027-01-01');
});

test('booth: initials are three letters, A to Z', () => {
  assert.equal(cleanInitials('ab'), 'AB');
  assert.equal(cleanInitials('n3!ilk'), 'NIL');
  assert.equal(cleanInitials('<b>'), 'B');
  assert.equal(cleanInitials(''), '');
});

test('booth: a score goes in its place; on a tie the earlier score stays first', () => {
  let list = [];
  const first = { name: 'AAA', score: 50, at: 1 };
  ({ list } = addScore(list, first));
  const tie = { name: 'BBB', score: 50, at: 2 };
  let rank;
  ({ list, rank } = addScore(list, tie));
  assert.equal(rank, 2);
  ({ list, rank } = addScore(list, { name: 'CCC', score: 80, at: 3 }));
  assert.equal(rank, 1);
  ({ list, rank } = addScore(list, { name: 'DDD', score: 10, at: 4 }));
  assert.equal(rank, 4);
  assert.deepEqual(list.map((entry) => entry.name), ['CCC', 'AAA', 'BBB', 'DDD']);
});

test('booth: a run fits the booth (under 3 minutes at the slowest)', () => {
  const lines = BOOTH.levels * baseStats().strokes + 1; // One more line from the Fourth Line upgrade.
  const slowest = lines * (BOOTH.aimSeconds + 4) + (BOOTH.levels - 1) * BOOTH.pickSeconds;
  assert.ok(slowest < 180, `${slowest} s`);
});
