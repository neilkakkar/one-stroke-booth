// One Stroke: the rules, with no drawing code. The player draws one line; a spark runs along it and sets off what it passes.
import { pick } from './kit.js';

export const FIELD = { w: 360, h: 520 };
export const STEP = 3;

export const baseStats = () => ({ ink: 520, reach: 13, blast: 46, strokes: 3, gold: 5, shield: 0, fork: 0, combo: 0, multPower: 2 });

export const UPGRADES = [
  { id: 'ink', name: 'Long Ink', text: 'Your line is 25% longer.', apply: (stats) => { stats.ink *= 1.25; } },
  { id: 'reach', name: 'Wide Spark', text: 'The spark reaches 30% further.', apply: (stats) => { stats.reach *= 1.3; } },
  { id: 'blast', name: 'Big Bang', text: 'Bombs blast 40% wider.', apply: (stats) => { stats.blast *= 1.4; } },
  { id: 'stroke', name: 'Fourth Line', text: 'One more line each level.', apply: (stats) => { stats.strokes += 1; }, once: true },
  { id: 'gold', name: 'Gold Rush', text: 'Gold is worth double.', apply: (stats) => { stats.gold *= 2; } },
  { id: 'shield', name: 'Thick Skin', text: 'Each line survives one more skull.', apply: (stats) => { stats.shield += 1; } },
  { id: 'fork', name: 'Fork', text: 'The end of your line splits in three.', apply: (stats) => { stats.fork += 1; } },
  { id: 'combo', name: 'Tenth Hit', text: 'Every 10th hit in a line gives +15.', apply: (stats) => { stats.combo += 15; } },
  { id: 'mult', name: 'Triple Ring', text: 'Rings multiply by one more.', apply: (stats) => { stats.multPower += 1; } },
];

/** The points that a level asks for. Set with tools/tune.mjs so that a careful player needs the upgrades. */
// The first two levels are easy, so that a new player sees the shop.
export const quota = (level) => (level === 1 ? 30 : level === 2 ? 60 : Math.round(45 * 1.5 ** (level - 1)));

export function spareLineBonus(items, linesLeft, fieldScore) {
  return linesLeft > 0 && !items.some((item) => item.alive && item.kind === 'gold') ? fieldScore : 0;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function makeLevel(level, rand) {
  const items = [];
  const margin = 22;
  const free = (x, y, gap) => x > margin && x < FIELD.w - margin && y > margin && y < FIELD.h - margin && items.every((item) => Math.hypot(item.x - x, item.y - y) > gap + item.r);
  const add = (kind, x, y, r, value = 0) => { items.push({ id: items.length, kind, x, y, r, value, alive: true }); };
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
  const clusters = Math.min(8, 5 + Math.floor(level / 2));
  const centres = [];
  for (let tries = 0; centres.length < clusters && tries < 400; tries += 1) {
    const centre = { x: 50 + rand() * (FIELD.w - 100), y: 50 + rand() * (FIELD.h - 100) };
    if (centres.every((other) => distance(centre, other) > 92)) centres.push(centre);
  }
  for (const centre of centres) {
    add('gold', centre.x, centre.y, 9, 5);
    const count = 7 + Math.floor(rand() * 4);
    for (let made = 0, tries = 0; made < count && tries < 60; tries += 1) {
      const x = centre.x + gauss() * 34;
      const y = centre.y + gauss() * 34;
      if (free(x, y, 7)) { add('orb', x, y, 5, 1); made += 1; }
    }
  }
  const scatter = (kind, count, r, gap, value = 0) => {
    for (let made = 0, tries = 0; made < count && tries < 300; tries += 1) {
      const x = margin + rand() * (FIELD.w - 2 * margin);
      const y = margin + rand() * (FIELD.h - 2 * margin);
      if (free(x, y, gap)) { add(kind, x, y, r, value); made += 1; }
    }
  };
  scatter('orb', 12, 5, 8, 1);
  // Bombs sit at the edge of a cluster, so a good line passes them.
  const bombs = Math.min(5, 1 + Math.floor(level / 2));
  for (let made = 0, tries = 0; made < bombs && tries < 200; tries += 1) {
    const centre = pick(rand, centres);
    const angle = rand() * Math.PI * 2;
    const x = centre.x + Math.cos(angle) * 30;
    const y = centre.y + Math.sin(angle) * 30;
    if (free(x, y, 6)) { add('bomb', x, y, 8); made += 1; }
  }
  scatter('mult', level < 3 ? 1 : level < 6 ? 2 : 3, 11, 26);
  // Skulls: none on the first level. Later they sit near the gold, where the player wants to go.
  const skulls = level === 1 ? 0 : Math.min(11, level + 1);
  for (let made = 0, tries = 0; made < skulls && tries < 300; tries += 1) {
    const centre = pick(rand, centres);
    const angle = rand() * Math.PI * 2;
    const far = 38 + rand() * 30;
    const x = centre.x + Math.cos(angle) * far;
    const y = centre.y + Math.sin(angle) * far;
    if (free(x, y, 12)) { add('skull', x, y, 9); made += 1; }
  }
  return items;
}

/** The start of `points` that the ink allows. */
export function trimPath(points, ink) {
  const path = [];
  let used = 0;
  for (const point of points) {
    const last = path[path.length - 1];
    if (!last) { path.push({ x: point.x, y: point.y }); continue; }
    const length = distance(last, point);
    if (used + length <= ink) { path.push({ x: point.x, y: point.y }); used += length; continue; }
    const share = (ink - used) / length;
    path.push({ x: last.x + (point.x - last.x) * share, y: last.y + (point.y - last.y) * share });
    break;
  }
  return path;
}

export const pathLength = (path) => path.reduce((sum, point, index) => (index ? sum + distance(path[index - 1], point) : 0), 0);

/** With Fork, three short lines leave the end of the path, one straight and two to the sides. */
export function forks(path, stats) {
  if (!stats.fork || path.length < 2) return [];
  const end = path[path.length - 1];
  let back = path[path.length - 2];
  for (let index = path.length - 2; index >= 0 && distance(path[index], end) < 10; index -= 1) back = path[index];
  const heading = Math.atan2(end.y - back.y, end.x - back.x);
  const length = 60 * stats.fork;
  return [-0.5, 0, 0.5].map((turn) => [end, { x: end.x + Math.cos(heading + turn) * length, y: end.y + Math.sin(heading + turn) * length }]);
}

/**
 * Runs the spark along the path. Changes `items` (what is hit is no longer alive).
 * Returns { events, total, stopped }: each event has `at`, the distance that the spark has gone, for the animation.
 */
export function resolve(items, path, stats) {
  const events = [];
  let total = 0;
  let mult = 1;
  let hits = 0;
  let shield = stats.shield;
  let stopped = null;
  const gainFor = (item) => (item.kind === 'gold' ? stats.gold : item.value) * mult;
  const hit = (item, at, byBlast) => {
    if (!item.alive) return;
    item.alive = false;
    if (item.kind === 'skull') {
      // A blast destroys a skull. A touch by the spark ends the line, if there is no shield left.
      if (byBlast) { events.push({ at, type: 'crush', id: item.id }); return; }
      if (shield > 0) { shield -= 1; events.push({ at, type: 'shield', id: item.id }); return; }
      stopped = at;
      events.push({ at, type: 'skull', id: item.id });
      return;
    }
    if (item.kind === 'mult') { mult *= stats.multPower; events.push({ at, type: 'mult', id: item.id, mult }); return; }
    if (item.kind === 'bomb') {
      events.push({ at, type: 'boom', id: item.id, radius: stats.blast });
      for (const other of items) if (other.alive && distance(other, item) <= stats.blast + other.r) hit(other, at, true);
      return;
    }
    hits += 1;
    let gain = gainFor(item);
    if (stats.combo && hits % 10 === 0) gain += stats.combo * mult;
    total += gain;
    events.push({ at, type: 'collect', id: item.id, gain, hits });
  };
  let gone = 0;
  const walk = (line) => {
    for (let index = 1; index < line.length && stopped === null; index += 1) {
      const from = line[index - 1];
      const to = line[index];
      const length = distance(from, to);
      const steps = Math.max(1, Math.ceil(length / STEP));
      for (let step = 1; step <= steps && stopped === null; step += 1) {
        const x = from.x + ((to.x - from.x) * step) / steps;
        const y = from.y + ((to.y - from.y) * step) / steps;
        const at = gone + (length * step) / steps;
        for (const item of items) if (item.alive && stopped === null && Math.hypot(item.x - x, item.y - y) <= stats.reach + item.r) hit(item, at, false);
      }
      gone += length;
    }
  };
  walk(path);
  const main = gone;
  for (const line of forks(path, stats)) { gone = main; walk(line); }
  return { events, total, stopped, mult, length: main };
}
